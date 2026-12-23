export const SALE_STATUS_META = {
  PENDING_DISCOUNT: {
    label: 'Tasdiq kutilmoqda',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  COMPLETED: {
    label: 'Yakunlangan',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  REJECTED: {
    label: 'Rad etilgan',
    className: 'border-red-200 bg-red-50 text-red-700',
  },
  PARTIALLY_RETURNED: {
    label: 'Qisman qaytarilgan',
    className: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  },
  RETURNED: {
    label: 'Qaytarilgan',
    className: 'border-slate-300 bg-slate-100 text-slate-700',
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

/**
 * Pul qiymatini aniq tiyin (integer) ko'rinishiga o'tkazish.
 */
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
