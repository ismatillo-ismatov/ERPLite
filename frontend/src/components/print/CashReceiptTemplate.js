import { formatDateTime, formatMoney, formatNumber } from '../../utils/format';
import { escapeHtml, escapeHtmlWithBreaks } from '../../utils/printDocument';

const PAYMENT_METHOD_LABELS = {
  CASH: 'Naqd',
  CARD: 'Karta',
  TRANSFER: "O‘tkazma",
};

function getItemSerials(item) {
  if (Array.isArray(item?.serial_numbers) && item.serial_numbers.length > 0) {
    return item.serial_numbers;
  }
  if (Array.isArray(item?.item_serials) && item.item_serials.length > 0) {
    return item.item_serials
      .map((s) => s?.serial_number)
      .filter(Boolean);
  }
  return [];
}

/**
 * Naqd savdo kassa cheki (80mm / 58mm) uchun HTML body yaratadi.
 */
export function buildCashReceiptHtml(sale, company = {}) {
  if (!sale) return '';

  const companyName = company?.company_name?.trim() || 'ERPLite';
  const receiptHeader = company?.receipt_header?.trim() || '';
  const address = company?.address?.trim() || '';
  const phone = company?.phone?.trim() || '';
  const inn = company?.inn?.trim() || '';
  const receiptFooter = company?.receipt_footer?.trim() || '';

  const isReturned = sale.status === 'RETURNED';
  const isPartiallyReturned = sale.status === 'PARTIALLY_RETURNED';
  const statusBannerText = isReturned
    ? 'QAYTARILGAN'
    : isPartiallyReturned
      ? 'QISMAN QAYTARILGAN'
      : '';

  const saleDateStr = formatDateTime(sale.completed_at || sale.created_at);
  const customerLabel = sale.customer_name?.trim() || 'Chakana mijoz';
  const discountNum = Number(sale.discount_amount || 0);

  const itemsHtml = (sale.items || [])
    .map((item) => {
      const serials = getItemSerials(item);
      const qtyStr = formatNumber(item.quantity);
      const unitStr = item.unit_short_name ? ` ${escapeHtml(item.unit_short_name)}` : '';
      const unitPriceStr = formatMoney(item.unit_price);
      const lineTotalStr = formatMoney(item.line_total);

      const imeiHtml = serials
        .map((sn) => `<div class="receipt-imei">IMEI: ${escapeHtml(sn)}</div>`)
        .join('');

      return `
        <div class="receipt-item">
          <div class="receipt-item-name">${escapeHtml(item.product_name || '—')}</div>
          <div class="receipt-item-calc small">
            <span>${escapeHtml(qtyStr)}${unitStr} &times; ${escapeHtml(unitPriceStr)}</span>
            <span class="font-semibold">= ${escapeHtml(lineTotalStr)}</span>
          </div>
          ${imeiHtml}
        </div>
      `;
    })
    .join('');

  const paymentsHtml = (sale.payments || [])
    .map((p) => {
      const label = PAYMENT_METHOD_LABELS[p.method] || p.method_display || p.method;
      const refPart = p.reference ? ` (${escapeHtml(p.reference)})` : '';
      return `
        <div class="receipt-row small">
          <span class="receipt-row-label">${escapeHtml(label)}:${refPart}</span>
          <span class="receipt-row-value font-semibold">${escapeHtml(formatMoney(p.amount))}</span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="cash-receipt">
      <div class="text-center">
        <div class="receipt-header-title">${escapeHtml(companyName)}</div>
        ${receiptHeader ? `<div class="small">${escapeHtmlWithBreaks(receiptHeader)}</div>` : ''}
        ${address ? `<div class="small">${escapeHtml(address)}</div>` : ''}
        ${phone ? `<div class="small">Tel: ${escapeHtml(phone)}</div>` : ''}
        ${inn ? `<div class="small">STIR: ${escapeHtml(inn)}</div>` : ''}
      </div>

      ${statusBannerText ? `<div class="receipt-stamp">${escapeHtml(statusBannerText)}</div>` : ''}

      <hr class="receipt-divider" />

      <div class="small">
        <div class="receipt-row">
          <span class="receipt-row-label">Chek №:</span>
          <span class="receipt-row-value mono font-bold">${escapeHtml(sale.sale_number || '—')}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Sana:</span>
          <span class="receipt-row-value">${escapeHtml(saleDateStr)}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Filial:</span>
          <span class="receipt-row-value">${escapeHtml(sale.branch_name || '—')}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Kassir:</span>
          <span class="receipt-row-value">${escapeHtml(sale.created_by_name || '—')}</span>
        </div>
        <div class="receipt-row">
          <span class="receipt-row-label">Mijoz:</span>
          <span class="receipt-row-value">${escapeHtml(customerLabel)}</span>
        </div>
        ${
          sale.customer_phone
            ? `<div class="receipt-row">
                <span class="receipt-row-label">Tel:</span>
                <span class="receipt-row-value mono">${escapeHtml(sale.customer_phone)}</span>
              </div>`
            : ''
        }
      </div>

      <hr class="receipt-divider" />

      <div>
        ${itemsHtml || '<div class="small text-center">Tovarlar mavjud emas</div>'}
      </div>

      <hr class="receipt-divider" />

      <div class="avoid-break">
        <div class="receipt-row small">
          <span class="receipt-row-label">Oraliq summa:</span>
          <span class="receipt-row-value">${escapeHtml(formatMoney(sale.subtotal_amount))}</span>
        </div>
        ${
          discountNum > 0
            ? `<div class="receipt-row small">
                <span class="receipt-row-label">Chegirma:</span>
                <span class="receipt-row-value">-${escapeHtml(formatMoney(sale.discount_amount))}</span>
              </div>`
            : ''
        }
        <hr class="receipt-divider-solid" />
        <div class="receipt-total-row">
          <span>JAMI TO‘LOV:</span>
          <span>${escapeHtml(formatMoney(sale.total_amount))}</span>
        </div>
      </div>

      ${
        paymentsHtml
          ? `<hr class="receipt-divider" />
             <div class="avoid-break">${paymentsHtml}</div>`
          : ''
      }

      ${statusBannerText ? `<div class="receipt-stamp">${escapeHtml(statusBannerText)}</div>` : ''}

      ${
        receiptFooter
          ? `<hr class="receipt-divider" />
             <div class="receipt-footer">${escapeHtmlWithBreaks(receiptFooter)}</div>`
          : ''
      }
    </div>
  `;
}
