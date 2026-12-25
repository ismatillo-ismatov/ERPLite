export const CONTRACT_STATUS_META = {
  ACTIVE: {
    label: 'Faol',
    className: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  COMPLETED: {
    label: 'Yopilgan',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  CANCELLED: {
    label: 'Bekor qilingan',
    className: 'border-slate-300 bg-slate-100 text-slate-700',
  },
};

export const SCHEDULE_STATUS_META = {
  PENDING: {
    label: 'Kutilmoqda',
    className: 'border-slate-200 bg-slate-50 text-slate-700',
  },
  PARTIAL: {
    label: "Qisman to'langan",
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  PAID: {
    label: "To'langan",
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
};

export const PAYMENT_KIND_META = {
  DOWN_PAYMENT: {
    label: "Boshlang'ich to'lov",
    className: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  INSTALLMENT: {
    label: "Oylik to'lov",
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  REFUND: {
    label: 'Qaytarish / Bekor qilish',
    className: 'border-red-200 bg-red-50 text-red-700',
  },
};

export const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Naqd' },
  { value: 'CARD', label: 'Karta / Terminal' },
  { value: 'TRANSFER', label: "O'tkazma (Click/Payme/Bank)" },
];

export const PAYMENT_METHOD_LABEL = {
  CASH: 'Naqd',
  CARD: 'Karta',
  TRANSFER: "O'tkazma",
};

export function toTiyin(value) {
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

export function fromTiyinToDecimalString(tiyin) {
  const neg = tiyin < 0;
  const abs = Math.abs(Math.round(tiyin));
  const intPart = Math.floor(abs / 100);
  const decPart = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}${intPart}.${decPart}`;
}

export function fromTiyinToInputString(tiyin) {
  const abs = Math.max(0, Math.round(tiyin));
  const intPart = Math.floor(abs / 100);
  const decPart = abs % 100;
  return decPart === 0 ? String(intPart) : `${intPart}.${String(decPart).padStart(2, '0')}`;
}

export function getTodayIsoDate() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Backenddagi add_months bilan bir xil: 2026-01-31 + 1 -> 2026-02-28, + 2 -> 2026-03-31.
 */
export function addMonthsIso(baseDateStr, monthsToAdd) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(baseDateStr || ''));
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const totalMonths = year * 12 + (month - 1) + Number(monthsToAdd);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(day, maxDay);

  const pad = (n) => String(n).padStart(2, '0');
  return `${targetYear}-${pad(targetMonth)}-${pad(targetDay)}`;
}

/**
 * Backenddagi calculate_schedule_amounts bilan 100% mos grafik preview hisobi (tiyin asosida).
 */
export function buildSchedulePreview(financedTiyin, months, contractDateStr) {
  const m = Number(months || 0);
  if (!financedTiyin || financedTiyin <= 0 || m <= 0) return [];

  let amounts = [];
  if (m === 1) {
    amounts = [financedTiyin];
  } else {
    const unit1000 = 100000; // 1 000 so'm = 100 000 tiyin
    let baseMonthly = Math.floor(financedTiyin / (unit1000 * m)) * unit1000;
    if (baseMonthly <= 0) {
      baseMonthly = Math.floor(financedTiyin / (100 * m)) * 100;
    }
    if (baseMonthly <= 0) {
      baseMonthly = Math.floor(financedTiyin / m);
    }
    const lastMonthly = financedTiyin - baseMonthly * (m - 1);
    amounts = [...Array(m - 1).fill(baseMonthly), lastMonthly];
  }

  return amounts.map((plannedTiyin, idx) => ({
    installment_number: idx + 1,
    due_date: addMonthsIso(contractDateStr, idx + 1),
    planned_tiyin: plannedTiyin,
  }));
}
