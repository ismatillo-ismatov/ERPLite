export const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Naqd', shortLabel: 'Naqd' },
  { value: 'CARD', label: 'Karta / Terminal', shortLabel: 'Karta' },
  { value: 'TRANSFER', label: "O'tkazma (Click/Payme/Bank)", shortLabel: "O'tkazma" },
];

export const PAYMENT_METHOD_LABELS = {
  CASH: 'Naqd',
  CARD: 'Karta / Terminal',
  TRANSFER: "O'tkazma",
};

export const PAYMENT_METHOD_BADGE_CLASSES = {
  CASH: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  CARD: 'border-blue-200 bg-blue-50 text-blue-700',
  TRANSFER: 'border-violet-200 bg-violet-50 text-violet-700',
};

export const DIRECTION_OPTIONS = [
  { value: 'IN', label: 'Kirim' },
  { value: 'OUT', label: 'Chiqim' },
];

export const SOURCE_TYPE_OPTIONS = [
  { value: 'CASH_SALE', label: 'Naqd savdo' },
  { value: 'CASH_SALE_RETURN', label: 'Naqd savdo qaytarish' },
  { value: 'CONTRACT_DOWN_PAYMENT', label: "Shartnoma boshlang'ich to'lovi" },
  { value: 'CONTRACT_INSTALLMENT', label: "Shartnoma oylik to'lovi" },
  { value: 'CONTRACT_REFUND', label: 'Shartnoma bekor qilish / qaytarish' },
  { value: 'EXPENSE', label: 'Xarajat' },
  { value: 'EXPENSE_CANCEL', label: 'Xarajat bekor qilindi' },
  { value: 'ENCASHMENT', label: 'Inkassatsiya' },
  { value: 'MANUAL_IN', label: "Qo'lda kirim" },
  { value: 'MANUAL_OUT', label: "Qo'lda chiqim" },
];

export const ENCASHMENT_STATUS_META = {
  PENDING: {
    label: 'Tasdiq kutilmoqda',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  CONFIRMED: {
    label: 'Qabul qilindi',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  REJECTED: {
    label: 'Rad etildi',
    badgeClass: 'border-red-200 bg-red-50 text-red-700',
  },
};

export const EXPENSE_STATUS_META = {
  ACTIVE: {
    label: 'Faol',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  CANCELLED: {
    label: 'Bekor qilingan',
    badgeClass: 'border-red-200 bg-red-50 text-red-700',
  },
};

export function getCashboxBalanceByMethod(cashbox, method) {
  if (!cashbox) return 0;
  if (method === 'CASH') return Number(cashbox.cash_balance || 0);
  if (method === 'CARD') return Number(cashbox.card_balance || 0);
  if (method === 'TRANSFER') return Number(cashbox.transfer_balance || 0);
  return 0;
}

export function getPendingEncashmentByMethod(cashbox, method) {
  if (!cashbox) return 0;
  if (method === 'CASH') return Number(cashbox.pending_encashment_cash || 0);
  if (method === 'CARD') return Number(cashbox.pending_encashment_card || 0);
  if (method === 'TRANSFER') return Number(cashbox.pending_encashment_transfer || 0);
  return 0;
}
