import { formatDate, formatDateTime, formatMoney } from '../../utils/format';
import { escapeHtml, escapeHtmlWithBreaks } from '../../utils/printDocument';

const PAYMENT_KIND_LABELS = {
  DOWN_PAYMENT: "Boshlang‘ich to‘lov",
  INSTALLMENT: "Oylik to‘lov",
  REFUND: "Qaytarish",
};

const PAYMENT_METHOD_LABELS = {
  CASH: 'Naqd',
  CARD: 'Karta',
  TRANSFER: "O‘tkazma",
};

function toTiyin(value) {
  if (value === null || value === undefined || value === '') return 0;
  const cleaned = String(value).replace(/\s+/g, '').replace(',', '.').trim();
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return 0;
  const neg = cleaned.startsWith('-');
  const unsigned = neg ? cleaned.slice(1) : cleaned;
  const [intPart, decPart = ''] = unsigned.split('.');
  const decPadded = (decPart + '00').slice(0, 2);
  const tiyin = Number(intPart) * 100 + Number(decPadded);
  return neg ? -tiyin : tiyin;
}

/**
 * Shartnoma to'lov kvitansiyasi (80mm / 58mm) uchun HTML body yaratadi.
 * Bitta to'lov (object) yoki aralash to'lovlar massivini (array) qo'llab-quvvatlaydi.
 */
export function buildPaymentReceiptHtml(contract, paymentOrPayments, company = {}) {
  if (!contract || !paymentOrPayments) return '';

  const paymentsList = Array.isArray(paymentOrPayments)
    ? paymentOrPayments.filter(Boolean)
    : [paymentOrPayments];

  if (paymentsList.length === 0) return '';

  const primary = paymentsList[0];
  const companyName = company?.company_name?.trim() || 'ERPLite';
  const address = company?.address?.trim() || '';
  const phone = company?.phone?.trim() || '';
  const receiptFooter = company?.receipt_footer?.trim() || '';

  const kindLabel =
    PAYMENT_KIND_LABELS[primary.kind] || primary.kind_display || primary.kind || '—';
  const isRefund = primary.kind === 'REFUND';
  const dateStr = formatDateTime(primary.created_at);
  const receivedBy = primary.created_by_name || contract.created_by_name || '—';

  const totalBatchTiyin = paymentsList.reduce((acc, p) => acc + toTiyin(p.amount), 0);
  const remainingNum = Number(contract.remaining_amount || 0);
  const isFullyPaid = remainingNum <= 0 || contract.status === 'COMPLETED';

  let paymentDetailsHtml = '';
  if (paymentsList.length === 1) {
    const p = paymentsList[0];
    const methodLabel = PAYMENT_METHOD_LABELS[p.method] || p.method_display || p.method;
    paymentDetailsHtml = `
      <div class="small">
        <div class="receipt-row">
          <span class="receipt-row-label">To‘lov usuli:</span>
          <span class="receipt-row-value font-semibold">${escapeHtml(methodLabel)}</span>
        </div>
        ${
          p.reference
            ? `<div class="receipt-row">
                <span class="receipt-row-label">Ref:</span>
                <span class="receipt-row-value mono">${escapeHtml(p.reference)}</span>
              </div>`
            : ''
        }
        ${
          p.note
            ? `<div class="receipt-row">
                <span class="receipt-row-label">Izoh:</span>
                <span class="receipt-row-value">${escapeHtml(p.note)}</span>
              </div>`
            : ''
        }
      </div>
    `;
  } else {
    const rowsHtml = paymentsList
      .map((p) => {
        const methodLabel = PAYMENT_METHOD_LABELS[p.method] || p.method_display || p.method;
        const refPart = p.reference ? ` (Ref: ${escapeHtml(p.reference)})` : '';
        return `
          <div class="receipt-row small">
            <span class="receipt-row-label">${escapeHtml(methodLabel)}:${refPart}</span>
            <span class="receipt-row-value font-semibold">${escapeHtml(formatMoney(p.amount))}</span>
          </div>
        `;
      })
      .join('');
    const noteText = paymentsList.find((p) => p.note)?.note || '';
    paymentDetailsHtml = `
      <div>
        ${rowsHtml}
        ${
          noteText
            ? `<div class="receipt-row small mt-1">
                <span class="receipt-row-label">Izoh:</span>
                <span class="receipt-row-value">${escapeHtml(noteText)}</span>
              </div>`
            : ''
        }
      </div>
    `;
  }

  return `
    <div class="payment-receipt">
      <div class="text-center">
        <div class="receipt-header-title">${escapeHtml(companyName)}</div>
        ${address ? `<div class="small">${escapeHtml(address)}</div>` : ''}
        ${phone ? `<div class="small">Tel: ${escapeHtml(phone)}</div>` : ''}
        <div class="receipt-doc-title">TO‘LOV KVITANSIYASI</div>
      </div>

      <hr class="receipt-divider" />

      <div class="small">
        <div class="receipt-row">
          <span class="receipt-row-label">Shartnoma №:</span>
          <span class="receipt-row-value mono font-bold">${escapeHtml(contract.contract_number || '—')}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">To‘lov turi:</span>
          <span class="receipt-row-value font-semibold">${escapeHtml(kindLabel)}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Sana:</span>
          <span class="receipt-row-value">${escapeHtml(dateStr)}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Qabul qildi:</span>
          <span class="receipt-row-value">${escapeHtml(receivedBy)}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Mijoz:</span>
          <span class="receipt-row-value font-semibold">${escapeHtml(contract.customer_name || '—')}</span>
        </div>
        ${
          contract.customer_phone
            ? `<div class="receipt-row">
                <span class="receipt-row-label">Tel:</span>
                <span class="receipt-row-value mono">${escapeHtml(contract.customer_phone)}</span>
              </div>`
            : ''
        }
      </div>

      <hr class="receipt-divider" />

      <div class="avoid-break">
        ${paymentDetailsHtml}
        <hr class="receipt-divider-solid" />
        <div class="receipt-total-row">
          <span>${isRefund ? 'QAYTARILDI:' : 'TO‘LANDI:'}</span>
          <span>${escapeHtml(formatMoney(totalBatchTiyin / 100))}</span>
        </div>
      </div>

      <hr class="receipt-divider" />

      <div class="avoid-break small">
        <div class="receipt-row">
          <span class="receipt-row-label">Shartnoma jami:</span>
          <span class="receipt-row-value">${escapeHtml(formatMoney(contract.total_amount))}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Jami to‘langan:</span>
          <span class="receipt-row-value font-semibold">${escapeHtml(formatMoney(contract.paid_amount))}</span>
        </div>
        ${
          isFullyPaid
            ? `<div class="receipt-stamp">SHARTNOMA TO‘LIQ YOPILDI</div>`
            : `<div class="receipt-row font-bold mt-1" style="font-size: 1.08em;">
                <span class="receipt-row-label">QOLGAN QARZ:</span>
                <span class="receipt-row-value">${escapeHtml(formatMoney(contract.remaining_amount))}</span>
              </div>
              ${
                contract.next_due_date
                  ? `<div class="receipt-row mt-1">
                      <span class="receipt-row-label">Keyingi to‘lov:</span>
                      <span class="receipt-row-value font-semibold">${escapeHtml(
                        formatDate(contract.next_due_date)
                      )}${
                        contract.next_due_amount
                          ? ` (${escapeHtml(formatMoney(contract.next_due_amount))})`
                          : ''
                      }</span>
                    </div>`
                  : ''
              }`
        }
      </div>

      ${
        receiptFooter
          ? `<hr class="receipt-divider" />
             <div class="receipt-footer">${escapeHtmlWithBreaks(receiptFooter)}</div>`
          : ''
      }
    </div>
  `;
}
