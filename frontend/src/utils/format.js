/**
 * Raqamlarni ortiqcha nollarsiz va minglik ajratkich bilan formatlash.
 * Masalan: "1250000.0000" -> "1 250 000", "12.5000" -> "12.5"
 */
export function formatNumber(value) {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);

  const isNeg = num < 0;
  const abs = Math.abs(num);
  // Up to 4 decimals, stripping trailing zeros
  const fixed = abs.toFixed(4).replace(/\.?0+$/, '');
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const result = decPart ? `${formattedInt}.${decPart}` : formattedInt;
  return isNeg && result !== '0' ? `-${result}` : result;
}

/**
 * Pul qiymatlarini o'qishga qulay formatda ko'rsatish: "1 250 000 so'm"
 */
export function formatMoney(value) {
  if (value === null || value === undefined || value === '') return '—';
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);

  const isNeg = num < 0;
  const abs = Math.abs(num);
  const fixed = abs.toFixed(2).replace(/\.?0+$/, '');
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const result = decPart ? `${formattedInt}.${decPart}` : formattedInt;
  const signed = isNeg && result !== '0' ? `-${result}` : result;
  return `${signed} so'm`;
}

/**
 * ISO sana/vaqtni DD.MM.YYYY HH:mm formatiga o'tkazish.
 */
export function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);

  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

/**
 * YYYY-MM-DD sanani DD.MM.YYYY formatiga o'tkazish.
 */
export function formatDate(value) {
  if (!value) return '—';
  const str = String(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (match) {
    return `${match[3]}.${match[2]}.${match[1]}`;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return str;
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/**
 * Tan narx va ustama foizi bo'yicha sotish narxini exact integer (BigInt) arifmetika bilan
 * hisoblaydi va har doim 1 000 so'mgacha yuqoriga (ROUND_CEILING) yaxlitlaydi.
 * Masalan: (1234500, 5) -> 1297000, (1000000, 10) -> 1100000.
 */
export function calculateMarkupPrice(costPrice, percentage) {
  if (costPrice === null || costPrice === undefined || costPrice === '') return null;
  if (percentage === null || percentage === undefined || percentage === '') return null;

  const parseScaled = (val) => {
    const str = String(val).trim();
    if (!/^\d+(\.\d+)?$/.test(str)) return null;
    const [intPart, decPart = ''] = str.split('.');
    return {
      intVal: BigInt(intPart + decPart),
      scale: decPart.length,
    };
  };

  const c = parseScaled(costPrice);
  const p = parseScaled(percentage);
  if (!c || !p || c.intVal <= 0n) return null;

  const pow10 = (n) => 10n ** BigInt(n);
  const pctFactor = 100n * pow10(p.scale) + p.intVal;
  const numerator = c.intVal * pctFactor;
  const denominator = 100n * pow10(c.scale + p.scale);
  const divisor = denominator * 1000n;

  const thousands = (numerator + divisor - 1n) / divisor;
  return Number(thousands * 1000n);
}

const FIELD_LABELS = {
  warehouse: 'Ombor',
  product: 'Mahsulot',
  product_id: 'Mahsulot',
  category: 'Kategoriya',
  unit: "O'lchov birligi",
  base_unit: "Asosiy o'lchov birligi",
  quantity: 'Miqdor',
  actual_quantity: 'Sanalgan miqdor',
  unit_cost: 'Tan narx',
  movement_type: 'Harakat turi',
  reason: 'Sabab',
  serial_numbers: 'IMEI / Seriya raqamlari',
  sku: 'SKU',
  name: 'Nomi',
  min_stock: 'Min. qoldiq',
  status: 'Holat',
  items: 'Mahsulotlar',
  username: 'Foydalanuvchi nomi',
  password: 'Parol',
  new_password: 'Yangi parol',
  first_name: 'Ism',
  last_name: 'Familiya',
  phone: 'Telefon',
  role: 'Lavozim',
  branch: 'Filial',
  permissions: 'Ruxsatlar',
  extra_permissions: "Qo'shimcha ruxsatlar",
  revoked_permissions: 'Cheklangan ruxsatlar',
  is_active: 'Holati',
  price: 'Narx',
  price_type: 'Narx turi',
  price_type_id: 'Narx turi',
  markup_category: 'Ustama toifasi',
  markup_category_id: 'Ustama toifasi',
  percentage: 'Ustama foizi',
  code: 'Kod',
  description: 'Tavsif',
  note: 'Izoh',
  full_name: 'F.I.Sh',
  extra_phone: "Qo'shimcha telefon",
  passport_series_number: 'Pasport',
  pinfl: 'JSHSHIR (PINFL)',
  address: 'Manzil',
  workplace: 'Ish joyi',
  notes: 'Izohlar',
  customer: 'Mijoz',
  discount_amount: 'Chegirma',
  discount_reason: 'Chegirma sababi',
  payments: "To'lovlar",
  refund_method: "Qaytarish usuli",
  refund_amount: 'Qaytarish summasi',
  tariff: 'Tarif',
  months: 'Muddat (oy)',
  markup_percentage: 'Ustama foizi',
  down_payment: "Boshlang'ich to'lov",
  down_payments: "Boshlang'ich to'lovlar",
  contract_date: 'Shartnoma sanasi',
  guarantor_name: 'Kafil ismi',
  guarantor_phone: 'Kafil telefoni',
  cancel_reason: 'Bekor qilish sababi',
  amount: 'Summa',
  method: "To'lov usuli",
  direction: "Yo'nalish",
  source_type: 'Manba turi',
  expense_date: 'Xarajat sanasi',
  rejection_reason: 'Rad etish sababi',
  reference: 'Hujjat / Izoh raqami',
  company_name: 'Kompaniya nomi',
  legal_name: 'Yuridik nomi',
  inn: 'STIR (INN)',
  receipt_header: 'Chek sarlavhasi',
  receipt_footer: 'Chek pastki matni',
  contract_terms: 'Shartnoma shartlari',
  short_name: 'Qisqa nomi',
  warehouse_type: 'Ombor turi',
  detail: '',
  non_field_errors: '',
};

/**
 * DRF ValidationError va umumiy API xatoliklarini foydalanuvchiga tushunarli matnga aylantirish.
 */
export function parseApiError(error, fallback = "So'rovni bajarishda xatolik yuz berdi") {
  if (!error) return fallback;
  if (typeof error === 'string') return error;

  const data = error?.response?.data;
  if (!data) {
    if (error?.message === 'Network Error') {
      return "Server bilan aloqa o'rnatilmadi. Backend ishlayotganini tekshiring.";
    }
    return error?.message || fallback;
  }

  if (typeof data === 'string') {
    return data.length > 300 ? fallback : data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join('; ');
  }

  if (typeof data === 'object') {
    const messages = [];
    for (const [key, val] of Object.entries(data)) {
      const label = FIELD_LABELS[key] ?? key;
      const flatten = (v) => {
        if (Array.isArray(v)) return v.map(flatten).join(', ');
        if (v && typeof v === 'object') return Object.values(v).map(flatten).join(', ');
        return String(v);
      };
      const text = flatten(val);
      if (!text) continue;
      messages.push(label ? `${label}: ${text}` : text);
    }
    if (messages.length > 0) return messages.join(' | ');
  }

  return fallback;
}
