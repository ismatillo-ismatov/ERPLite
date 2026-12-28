import { useCallback, useEffect, useState } from 'react';
import { Award, Building2 } from 'lucide-react';
import { getSalesPerformanceReport } from '../../../api/reports';
import { useToast } from '../../../context/ToastContext';
import { formatMoney, parseApiError } from '../../../utils/format';

export default function SalesPerformanceTab({ dateFrom, dateTo, branchId, refreshTick }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = { date_from: dateFrom, date_to: dateTo };
      if (branchId) params.branch = branchId;
      const res = await getSalesPerformanceReport(params);
      setData(res);
    } catch (err) {
      toast.error(parseApiError(err, "Filiallar va xodimlar hisobotini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, branchId, toast]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  const byBranch = data?.by_branch || [];
  const byEmployee = data?.by_employee || [];
  const totals = data?.totals;

  const empTotals = byEmployee.reduce(
    (acc, row) => ({
      cashCount: acc.cashCount + Number(row.cash_sales_count || 0),
      cashAmount: acc.cashAmount + Number(row.cash_sales_amount || 0),
      contractCount: acc.contractCount + Number(row.contracts_count || 0),
      contractAmount: acc.contractAmount + Number(row.contracts_amount || 0),
      totalSales: acc.totalSales + Number(row.total_sales_amount || 0),
    }),
    { cashCount: 0, cashAmount: 0, contractCount: 0, contractAmount: 0, totalSales: 0 }
  );

  return (
    <div className="space-y-4">
      {/* Table 1: By Branch */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900">Filiallar kesimi</h3>
          </div>
          {loading && <span className="text-xs text-slate-400">Yangilanmoqda...</span>}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left">Filial</th>
                <th className="px-4 py-2.5 text-right">Naqd savdo</th>
                <th className="px-4 py-2.5 text-right">Shartnomalar</th>
                <th className="px-4 py-2.5 text-right">Jami savdo</th>
                <th className="px-4 py-2.5 text-right">Kassaga tushum</th>
                <th className="px-4 py-2.5 text-right">Xarajatlar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : byBranch.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                    Ma&apos;lumot topilmadi
                  </td>
                </tr>
              ) : (
                byBranch.map((row) => (
                  <tr key={row.branch_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {row.branch_name}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-800">
                        {formatMoney(row.cash_sales_amount)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.cash_sales_count} ta
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-800">
                        {formatMoney(row.contracts_amount)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.contracts_count} ta
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-blue-700 tabular-nums whitespace-nowrap">
                      {formatMoney(row.total_sales_amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatMoney(row.collected_cash_amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-medium text-rose-700 tabular-nums whitespace-nowrap">
                      {formatMoney(row.expenses_amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {byBranch.length > 0 && totals && (
              <tfoot className="bg-slate-100 font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-2.5">JAMI</td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    <div>{formatMoney(totals.cash_sales_amount)}</div>
                    <div className="text-[11px] font-medium text-slate-500">
                      {totals.cash_sales_count} ta
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    <div>{formatMoney(totals.contracts_amount)}</div>
                    <div className="text-[11px] font-medium text-slate-500">
                      {totals.contracts_count} ta
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right text-blue-800 tabular-nums whitespace-nowrap">
                    {formatMoney(totals.total_sales_amount)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-emerald-800 tabular-nums whitespace-nowrap">
                    {formatMoney(totals.collected_cash_amount)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-rose-800 tabular-nums whitespace-nowrap">
                    {formatMoney(totals.expenses_amount)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Table 2: By Employee */}
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-slate-900">Xodimlar reytingi</h3>
          </div>
          <span className="text-xs text-slate-500">
            Jami savdo bo&apos;yicha kamayish tartibida
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-left w-12">#</th>
                <th className="px-4 py-2.5 text-left">Xodim</th>
                <th className="px-4 py-2.5 text-left">Lavozim</th>
                <th className="px-4 py-2.5 text-left">Filial</th>
                <th className="px-4 py-2.5 text-right">Naqd savdo</th>
                <th className="px-4 py-2.5 text-right">Shartnomalar</th>
                <th className="px-4 py-2.5 text-right">Jami savdo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !data ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : byEmployee.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                    Tanlangan davrda xodimlar savdosi qayd etilmagan
                  </td>
                </tr>
              ) : (
                byEmployee.map((row, idx) => (
                  <tr key={row.employee_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                          idx === 0
                            ? 'bg-amber-100 text-amber-800'
                            : idx === 1
                            ? 'bg-slate-200 text-slate-700'
                            : idx === 2
                            ? 'bg-orange-100 text-orange-800'
                            : 'text-slate-500'
                        }`}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {row.employee_name}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{row.role_name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{row.branch_name}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-800">
                        {formatMoney(row.cash_sales_amount)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.cash_sales_count} ta
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-800">
                        {formatMoney(row.contracts_amount)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.contracts_count} ta
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatMoney(row.total_sales_amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {byEmployee.length > 0 && (
              <tfoot className="bg-slate-100 font-bold text-slate-900">
                <tr>
                  <td colSpan={4} className="px-4 py-2.5">
                    JAMI ({byEmployee.length} nafar xodim)
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    <div>{formatMoney(empTotals.cashAmount)}</div>
                    <div className="text-[11px] font-medium text-slate-500">
                      {empTotals.cashCount} ta
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    <div>{formatMoney(empTotals.contractAmount)}</div>
                    <div className="text-[11px] font-medium text-slate-500">
                      {empTotals.contractCount} ta
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums whitespace-nowrap">
                    {formatMoney(empTotals.totalSales)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
