import { useCallback, useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Info, Scale, Wallet } from 'lucide-react';
import { getPnlReport } from '../../../api/reports';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, formatNumber, parseApiError } from '../../../utils/format';

function StatementRow({ label, value, tone = 'default', bold = false, highlight = false, badge = null }) {
  const valueColor =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'negative'
      ? 'text-rose-700'
      : tone === 'muted'
      ? 'text-slate-600'
      : 'text-slate-900';

  return (
    <div
      className={`flex items-center justify-between gap-3 px-4 py-2.5 text-sm ${
        highlight
          ? 'bg-slate-900 text-white font-bold rounded-md mx-2 my-1.5'
          : bold
          ? 'bg-slate-50 font-semibold text-slate-900'
          : 'text-slate-700'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="truncate">{label}</span>
        {badge && (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              highlight
                ? 'bg-white/15 text-white'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            {badge}
          </span>
        )}
      </div>
      <span
        className={`shrink-0 tabular-nums ${
          highlight
            ? Number(value || 0) < 0
              ? 'text-rose-300'
              : 'text-emerald-300'
            : valueColor
        }`}
      >
        {formatMoney(value ?? 0)}
      </span>
    </div>
  );
}

export default function PnlTab({ dateFrom, dateTo, branchId, refreshTick }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = { date_from: dateFrom, date_to: dateTo };
      if (branchId) params.branch = branchId;
      const res = await getPnlReport(params);
      setData(res);
    } catch (err) {
      toast.error(parseApiError(err, "Foyda va Zarar hisobotini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, branchId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  if (loading && !data) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        Hisobot yuklanmoqda...
      </div>
    );
  }

  const accrual = data?.accrual;
  const cf = data?.cash_flow;
  const categories = data?.expenses_by_category || [];
  const totalCategoryExpenses = categories.reduce(
    (sum, item) => sum + Number(item.amount || 0),
    0
  );
  const totalCategoryCount = categories.reduce((sum, item) => sum + Number(item.count || 0), 0);

  return (
    <div className="space-y-4">
      {/* Side-by-side Accrual vs Cash Flow cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: Accrual */}
        <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 bg-blue-50/60 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Scale className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Hisoblangan foyda (Accrual)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Shartnoma tuzilgan kunda tan olingan daromad va tan narx
                </p>
              </div>
            </div>
            {loading && <span className="text-xs text-slate-400">Yangilanmoqda...</span>}
          </div>

          <div className="divide-y divide-slate-100 py-1">
            <StatementRow
              label="Naqd savdo tushumi (vozvratlarsiz)"
              value={accrual?.cash_sales_revenue}
            />
            <StatementRow
              label="Nasiya shartnomalar tushumi"
              value={accrual?.contracts_revenue}
            />
            <StatementRow
              label="Jami tushum (Daromad)"
              value={accrual?.total_revenue}
              bold
              tone="positive"
            />
            <StatementRow
              label="Sotilgan tovarlar tan narxi (COGS)"
              value={accrual?.total_cogs}
              tone="negative"
            />
            <StatementRow
              label="Yalpi foyda (Gross Profit)"
              value={accrual?.gross_profit}
              bold
              badge={`Marja: ${formatNumber(accrual?.gross_margin_percent ?? 0)}%`}
              tone={Number(accrual?.gross_profit || 0) >= 0 ? 'positive' : 'negative'}
            />
            <StatementRow
              label="Operatsion xarajatlar"
              value={accrual?.total_expenses}
              tone="negative"
            />
            <StatementRow
              label="SOF FOYDA (Net Profit)"
              value={accrual?.net_profit}
              highlight
            />
          </div>
        </div>

        {/* Right: Cash Flow */}
        <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 bg-emerald-50/60 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Real kassa oqimi (Cash Flow)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Kassaga amalda tushgan va chiqqan naqd/karta/o&apos;tkazma pullar
                </p>
              </div>
            </div>
            {loading && <span className="text-xs text-slate-400">Yangilanmoqda...</span>}
          </div>

          <div className="divide-y divide-slate-100 py-1">
            <StatementRow label="Naqd savdo tushumlari" value={cf?.cash_sales_in} />
            <StatementRow
              label="Shartnoma boshlang'ich to'lovlari"
              value={cf?.contract_down_payments_in}
            />
            <StatementRow
              label="Shartnoma oylik to'lovlari"
              value={cf?.contract_installments_in}
            />
            <StatementRow
              label="Yalpi kassa kirimi"
              value={cf?.gross_inflow}
              bold
              tone="positive"
            />
            <StatementRow
              label="Qaytarishlar (Vozvrat / Bekor qilish)"
              value={cf?.refunds_out}
              tone="negative"
            />
            <StatementRow
              label="Sof kassa kirimi (Net Inflow)"
              value={cf?.net_inflow}
              bold
              tone="positive"
            />
            <StatementRow
              label="Xarajatlar (bekor qilinganlarsiz)"
              value={cf?.expenses_out}
              tone="negative"
            />
            <StatementRow
              label="SOF OPERATSION PUL OQIMI"
              value={cf?.net_operating_cash_flow}
              highlight
            />
            <div className="flex items-center justify-between gap-3 bg-amber-50/70 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2 text-amber-900">
                <Info className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span className="font-medium">
                  Tasdiqlangan inkassatsiyalar (xarajatga qo&apos;shilmaydi)
                </span>
              </div>
              <span className="font-bold text-amber-900 tabular-nums shrink-0">
                {formatMoney(cf?.encashments_out ?? 0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Expenses by Category Table */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Xarajatlar kategoriyalar bo&apos;yicha
            </h3>
            <p className="text-xs text-slate-500">
              Tanlangan davrdagi faol xarajatlar taqsimoti
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            {Number(accrual?.net_profit || 0) >= 0 ? (
              <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            ) : (
              <ArrowDownRight className="h-4 w-4 text-rose-600" />
            )}
            <span>Jami xarajat: {formatMoney(totalCategoryExpenses)}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Kategoriya</th>
                <th className="px-4 py-2.5 text-right">Soni</th>
                <th className="px-4 py-2.5 text-right">Summa</th>
                <th className="px-4 py-2.5 text-right w-56">Ulushi (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-slate-500">
                    Ushbu davrda faol xarajatlar mavjud emas
                  </td>
                </tr>
              ) : (
                categories.map((cat) => {
                  const pct = Math.min(Math.max(Number(cat.share_percent || 0), 0), 100);
                  return (
                    <tr key={cat.category_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-medium text-slate-800">
                        {cat.category_name}
                      </td>
                      <td className="px-4 py-2.5 text-right text-slate-600 tabular-nums">
                        {cat.count}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                        {formatMoney(cat.amount)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                            <div
                              style={{ width: `${pct}%` }}
                              className="h-full rounded-full bg-rose-500"
                            />
                          </div>
                          <span className="w-12 text-right text-xs font-semibold text-slate-700 tabular-nums">
                            {formatNumber(cat.share_percent)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {categories.length > 0 && (
              <tfoot className="bg-slate-100 font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-2.5">JAMI</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{totalCategoryCount}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatMoney(totalCategoryExpenses)}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">100%</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
