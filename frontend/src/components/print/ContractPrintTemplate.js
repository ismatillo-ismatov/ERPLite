import { formatDate, formatMoney, formatNumber } from '../../utils/format';
import { escapeHtml, escapeHtmlWithBreaks } from '../../utils/printDocument';

const DEFAULT_CONTRACT_TERMS =
  "1. Ushbu shartnoma bo‘yicha tovarlar muddatli to‘lov (nasiya) asosida, tasdiqlangan to‘lov jadvaliga muvofiq sotiladi.\n" +
  "2. Shartnoma summasi muhrlangan bo‘lib, to‘lov muddati kechiktirilgan taqdirda hech qanday penya yoki jarima hisoblanmaydi.\n" +
  "3. Xaridor har oylik to‘lovlarni jadvalda belgilangan sanadan kechiktirmasdan to‘lash majburiyatini oladi.\n" +
  "4. Shartnoma bekor qilinganda o‘zaro hisob-kitob tovar holati va amaldagi qonunchilik asosida amalga oshiriladi.";

const SCHEDULE_STATUS_LABELS = {
  PENDING: 'Kutilmoqda',
  PARTIAL: 'Qisman to‘langan',
  PAID: 'To‘langan',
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

function getItemSerials(item) {
  if (Array.isArray(item?.serial_numbers) && item.serial_numbers.length > 0) {
    return item.serial_numbers;
  }
  if (Array.isArray(item?.item_serials) && item.item_serials.length > 0) {
    return item.item_serials.map((s) => s?.serial_number).filter(Boolean);
  }
  return [];
}

/**
 * Nasiya shartnomasi va to'lov grafigi (A4) uchun HTML body yaratadi.
 */
export function buildContractPrintHtml(
  contract,
  company = {},
  { copyNumber = 1, totalCopies = 1 } = {}
) {
  if (!contract) return '';

  const companyName = company?.company_name?.trim() || 'ERPLite';
  const sellerLegalName = company?.legal_name?.trim() || companyName;
  const sellerInn = company?.inn?.trim() || '';
  const sellerAddress = company?.address?.trim() || '';
  const sellerPhone = company?.phone?.trim() || '';
  const contractTerms = company?.contract_terms?.trim() || DEFAULT_CONTRACT_TERMS;

  const hasGuarantor = Boolean(
    (contract.guarantor_name && contract.guarantor_name.trim()) ||
      (contract.guarantor_phone && contract.guarantor_phone.trim())
  );

  const buyerPhones = [contract.customer_phone, contract.customer_extra_phone]
    .map((p) => (p || '').trim())
    .filter(Boolean)
    .join(', ');

  const itemsRowsHtml = (contract.items || [])
    .map((item, idx) => {
      const serials = getItemSerials(item);
      const imeiLines = serials
        .map(
          (sn) =>
            `<div class="mono xs" style="margin-top:2px;">IMEI: ${escapeHtml(sn)}</div>`
        )
        .join('');
      return `
        <tr>
          <td class="center">${idx + 1}</td>
          <td>
            <div class="font-semibold">${escapeHtml(item.product_name || '—')}</div>
            ${imeiLines}
          </td>
          <td class="center">${escapeHtml(item.unit_short_name || '—')}</td>
          <td class="num">${escapeHtml(formatNumber(item.quantity))}</td>
          <td class="num">${escapeHtml(formatMoney(item.unit_cash_price))}</td>
          <td class="num font-semibold">${escapeHtml(formatMoney(item.line_cash_total))}</td>
        </tr>
      `;
    })
    .join('');

  const schedules = contract.schedules || [];
  let sumPlannedTiyin = 0;
  let sumPaidTiyin = 0;
  let sumRemainingTiyin = 0;

  const scheduleRowsHtml = schedules
    .map((sched) => {
      const plannedT = toTiyin(sched.planned_amount);
      const paidT = toTiyin(sched.paid_amount);
      const remT =
        sched.remaining_amount !== undefined && sched.remaining_amount !== null
          ? toTiyin(sched.remaining_amount)
          : Math.max(0, plannedT - paidT);
      sumPlannedTiyin += plannedT;
      sumPaidTiyin += paidT;
      sumRemainingTiyin += remT;

      const statusLabel =
        SCHEDULE_STATUS_LABELS[sched.status] || sched.status_display || sched.status || '—';

      return `
        <tr>
          <td class="center font-semibold">${escapeHtml(sched.installment_number)}-oy</td>
          <td class="center">${escapeHtml(formatDate(sched.due_date))}</td>
          <td class="num">${escapeHtml(formatMoney(sched.planned_amount))}</td>
          <td class="num">${escapeHtml(formatMoney(sched.paid_amount))}</td>
          <td class="num font-semibold">${escapeHtml(formatMoney(remT / 100))}</td>
          <td class="center">${escapeHtml(statusLabel)}</td>
        </tr>
      `;
    })
    .join('');

  const copyTagHtml =
    totalCopies > 1
      ? `<div class="contract-copy-tag">${
          copyNumber === 1
            ? '1-nusxa (Sotuvchi nusxasi)'
            : `${copyNumber}-nusxa (Xaridor nusxasi)`
        }</div>`
      : '';

  const cancelledBannerHtml =
    contract.status === 'CANCELLED'
      ? `<div class="contract-cancelled-banner">BEKOR QILINGAN</div>`
      : '';

  const tariffSummary = `${contract.tariff_name || ''} (${contract.months_snapshot} oylik, +${formatNumber(
    contract.markup_percentage_snapshot
  )}%)`;

  return `
    <div class="contract-doc">
      ${copyTagHtml}
      ${cancelledBannerHtml}

      <h1 class="contract-title">
        MUDDATLI TO‘LOV (NASIYA) SHARTNOMASI № ${escapeHtml(contract.contract_number || '—')}
      </h1>
      <div class="contract-meta-bar">
        <div><strong>Sana:</strong> ${escapeHtml(formatDate(contract.contract_date))}</div>
        <div><strong>Filial:</strong> ${escapeHtml(contract.branch_name || '—')}${
          contract.warehouse_name ? ` (${escapeHtml(contract.warehouse_name)})` : ''
        }</div>
      </div>

      <!-- 1. Tomonlar rekvizitlari -->
      <div class="contract-section-title">1. Tomonlar rekvizitlari</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th style="width: 50%;">Sotuvchi</th>
            <th style="width: 50%;">Xaridor</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <div class="party-line"><span class="party-label">Tashkilot:</span> ${escapeHtml(sellerLegalName)}</div>
              ${
                sellerLegalName !== companyName
                  ? `<div class="party-line"><span class="party-label">Do‘kon nomi:</span> ${escapeHtml(companyName)}</div>`
                  : ''
              }
              <div class="party-line"><span class="party-label">STIR:</span> <span class="mono">${escapeHtml(sellerInn || '—')}</span></div>
              <div class="party-line"><span class="party-label">Manzil:</span> ${escapeHtml(sellerAddress || '—')}</div>
              <div class="party-line"><span class="party-label">Telefon:</span> <span class="mono">${escapeHtml(sellerPhone || '—')}</span></div>
              <div class="party-line"><span class="party-label">Mas'ul xodim:</span> ${escapeHtml(contract.created_by_name || '—')}</div>
            </td>
            <td>
              <div class="party-line"><span class="party-label">F.I.Sh:</span> ${escapeHtml(contract.customer_name || '—')}</div>
              <div class="party-line"><span class="party-label">Telefon:</span> <span class="mono">${escapeHtml(buyerPhones || '—')}</span></div>
              <div class="party-line"><span class="party-label">Pasport:</span> <span class="mono">${escapeHtml(contract.customer_passport || '—')}</span></div>
              <div class="party-line"><span class="party-label">JSHSHIR:</span> <span class="mono">${escapeHtml(contract.customer_pinfl || '—')}</span></div>
              <div class="party-line"><span class="party-label">Manzil:</span> ${escapeHtml(contract.customer_address || '—')}</div>
              <div class="party-line"><span class="party-label">Ish joyi:</span> ${escapeHtml(contract.customer_workplace || '—')}</div>
            </td>
          </tr>
          ${
            hasGuarantor
              ? `<tr>
                  <td colspan="2">
                    <span class="party-label">Kafil:</span> ${escapeHtml(
                      contract.guarantor_name || '—'
                    )} &nbsp;|&nbsp; <span class="party-label">Telefon:</span> <span class="mono">${escapeHtml(
                      contract.guarantor_phone || '—'
                    )}</span>
                  </td>
                </tr>`
              : ''
          }
        </tbody>
      </table>

      <!-- 2. Sotilgan tovarlar jadvali -->
      <div class="contract-section-title">2. Sotilgan tovarlar ro‘yxati</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="center" style="width: 30px;">№</th>
            <th>Mahsulot nomi / IMEI</th>
            <th class="center" style="width: 55px;">Birlik</th>
            <th class="num" style="width: 60px;">Miqdor</th>
            <th class="num" style="width: 110px;">Naqd narxi</th>
            <th class="num" style="width: 115px;">Summa</th>
          </tr>
        </thead>
        <tbody>
          ${
            itemsRowsHtml ||
            '<tr><td colspan="6" class="center">Tovarlar kiritilmagan</td></tr>'
          }
        </tbody>
      </table>

      <!-- 3. Shartnoma summasi -->
      <div class="avoid-break">
        <div class="contract-section-title">3. Shartnoma summasi (qat'iy muhrlangan, penyasiz)</div>
        <table class="summary-table">
          <tbody>
            <tr>
              <td style="width: 60%;">Asosiy naqd qiymati</td>
              <td class="num">${escapeHtml(formatMoney(contract.base_cash_amount))}</td>
            </tr>
            <tr>
              <td>Muddatli tarif: ${escapeHtml(tariffSummary)} (Ustama)</td>
              <td class="num">${escapeHtml(formatMoney(contract.markup_amount))}</td>
            </tr>
            <tr class="highlight">
              <td>Jami shartnoma summasi</td>
              <td class="num">${escapeHtml(formatMoney(contract.total_amount))}</td>
            </tr>
            <tr>
              <td>Boshlang‘ich to‘lov</td>
              <td class="num">${escapeHtml(formatMoney(contract.down_payment))}</td>
            </tr>
            <tr class="highlight">
              <td>Grafik bo‘yicha to‘lanadigan qoldiq</td>
              <td class="num">${escapeHtml(formatMoney(contract.financed_amount))}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 4. Oylik to'lov grafigi -->
      <div class="contract-section-title">4. Oylik to‘lov grafigi</div>
      <table class="doc-table">
        <thead>
          <tr>
            <th class="center" style="width: 55px;">Oy</th>
            <th class="center" style="width: 95px;">To‘lov sanasi</th>
            <th class="num">Reja summasi</th>
            <th class="num">To‘langan</th>
            <th class="num">Qoldiq</th>
            <th class="center" style="width: 105px;">Holat</th>
          </tr>
        </thead>
        <tbody>
          ${
            scheduleRowsHtml ||
            '<tr><td colspan="6" class="center">To‘lov grafigi mavjud emas</td></tr>'
          }
        </tbody>
        <tfoot class="avoid-break">
          <tr class="avoid-break">
            <td colspan="2" class="text-right">JAMI:</td>
            <td class="num">${escapeHtml(formatMoney(sumPlannedTiyin / 100))}</td>
            <td class="num">${escapeHtml(formatMoney(sumPaidTiyin / 100))}</td>
            <td class="num">${escapeHtml(formatMoney(sumRemainingTiyin / 100))}</td>
            <td class="center">—</td>
          </tr>
        </tfoot>
      </table>

      <!-- 5. Shartnoma shartlari -->
      <div class="avoid-break">
        <div class="contract-section-title">5. Shartnoma shartlari</div>
        <div class="terms-box">${escapeHtmlWithBreaks(contractTerms)}</div>
      </div>

      <!-- 6. Tomonlar imzolari -->
      <div class="avoid-break">
        <div class="contract-section-title">6. Tomonlar imzolari</div>
        <div class="signatures-grid">
          <div class="signature-box">
            <div>
              <div class="signature-role">Sotuvchi</div>
              <div class="signature-name">
                ${escapeHtml(sellerLegalName)}<br />
                Mas'ul: ${escapeHtml(contract.created_by_name || '—')}
              </div>
            </div>
            <div class="signature-line">
              <span>Imzo</span>
              <span>M.O‘. (Muhr)</span>
            </div>
          </div>

          <div class="signature-box">
            <div>
              <div class="signature-role">Xaridor</div>
              <div class="signature-name">
                ${escapeHtml(contract.customer_name || '—')}<br />
                Pasport: <span class="mono">${escapeHtml(contract.customer_passport || '—')}</span>
              </div>
            </div>
            <div class="signature-line">
              <span>Imzo</span>
              <span>Sana: ${escapeHtml(formatDate(contract.contract_date))}</span>
            </div>
          </div>

          ${
            hasGuarantor
              ? `<div class="signature-box">
                  <div>
                    <div class="signature-role">Kafil</div>
                    <div class="signature-name">
                      ${escapeHtml(contract.guarantor_name || '—')}<br />
                      Tel: <span class="mono">${escapeHtml(contract.guarantor_phone || '—')}</span>
                    </div>
                  </div>
                  <div class="signature-line">
                    <span>Imzo</span>
                    <span>Sana: ${escapeHtml(formatDate(contract.contract_date))}</span>
                  </div>
                </div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}
