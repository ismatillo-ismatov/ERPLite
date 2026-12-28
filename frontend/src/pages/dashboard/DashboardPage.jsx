import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  Clock,
  CreditCard,
  FileWarning,
  Landmark,
  PackageX,
  Percent,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { getDashboardData, getReportFilters } from '../../api/reports';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDate, formatMoney, formatNumber, parseApiError } from '../../utils/format';

function formatShortDate(iso) {
  if (!iso || iso.length < 10) return iso || '';
  return `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
}

function DailyBarChart({ series, days }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const maxVal = useMemo(() => {
    let max = 0;
    for (const item of series) {
      const inf = Number(item.inflow || 0);
      const exp = Number(item.expense || 0);
      if (inf > max) max = inf;
      if (exp > max) max = exp;
    }
    return max;
  }, [series]);

  const yTicks = useMemo(() => {
    if (maxVal <= 0) return [0, 0, 0, 0];
    return [maxVal, maxVal * 0.66, maxVal * 0.33, 0];
  }, [maxVal]);

  const hoveredItem = hoveredIdx !== null ? series[hoveredIdx] : null;
  const stepLabel = days === 30 ? 5 : 1;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Kirim vs Xarajat (oxirgi {days} kun)
          </h2>
          <p className="text-xs text-slate-500">
            Kunlik kassa tushumlari va faol xarajatlar taqqoslamasi
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            Kirim
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
            Xarajat
          </span>
        </div>
      </div>

      {/* Hover summary bar */}
      <div className="mb-3 flex min-h-[28px] flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-1.5 text-xs">
        {hoveredItem ? (
          <>
            <span className="font-semibold text-slate-800">
              {formatDate(hoveredItem.date)}
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-emerald-700 font-medium">
                Kirim: {formatMoney(hoveredItem.inflow)}
              </span>
              <span className="text-rose-700 font-medium">
                Xarajat: {formatMoney(hoveredItem.expense)}
              </span>
              <span className="text-slate-700 font-semibold">
                Farq: {formatMoney(Number(hoveredItem.inflow || 0) - Number(hoveredItem.expense || 0))}
              </span>
            </div>
          </>
        ) : (
          <span className="text-slate-400">
            Aniq summalarni ko&apos;rish uchun ustun ustiga kursorni olib boring
          </span>
        )}
      </div>

      {maxVal <= 0 ? (
        <div className="flex h-52 items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
          Tanlangan davrda kirim yoki xarajat qayd etilmagan
        </div>
      ) : (
        <div className="relative flex gap-2 pt-2">
          {/* Y-axis ticks */}
          <div className="hidden sm:flex h-52 w-24 shrink-0 flex-col justify-between pb-6 text-right text-[11px] text-slate-400">
            {yTicks.map((tick, i) => (
              <span key={i} className="truncate">
                {formatNumber(Math.round(tick))}
              </span>
            ))}
          </div>

          {/* Bars container */}
          <div className="relative flex-1 min-w-0">
            {/* Horizontal grid lines */}
            <div className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="border-t border-slate-100 w-full" />
              ))}
            </div>

            <div className="relative flex h-52 items-end gap-1 pb-6">
              {series.map((item, idx) => {
                const inflow = Number(item.inflow || 0);
                const expense = Number(item.expense || 0);
                const inflowPct = maxVal > 0 ? Math.max((inflow / maxVal) * 100, inflow > 0 ? 2 : 0) : 0;
                const expensePct = maxVal > 0 ? Math.max((expense / maxVal) * 100, expense > 0 ? 2 : 0) : 0;
                const isHovered = hoveredIdx === idx;
                const showLabel =
                  days === 7 || idx === 0 || idx === series.length - 1 || idx % stepLabel === 0;

                return (
                  <div
                    key={item.date}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className={`group relative flex h-full flex-1 flex-col items-center justify-end rounded-t transition-colors ${
                      isHovered ? 'bg-blue-50/70' : ''
                    }`}
                  >
                    {/* Floating tooltip */}
                    {isHovered && (
                      <div className="pointer-events-none absolute -top-2 z-20 -translate-y-full whitespace-nowrap rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] text-white shadow-lg">
                        <div className="font-semibold text-slate-200">{formatDate(item.date)}</div>
                        <div className="text-emerald-300">Kirim: {formatMoney(inflow)}</div>
                        <div className="text-rose-300">Xarajat: {formatMoney(expense)}</div>
                      </div>
                    )}

                    <div className="flex h-full w-full items-end justify-center gap-0.5 px-0.5">
                      <div
                        style={{ height: `${inflowPct}%` }}
                        className={`w-1/2 max-w-[18px] rounded-t transition-all ${
                          isHovered ? 'bg-emerald-600' : 'bg-emerald-500'
                        }`}
                      />
                      <div
                        style={{ height: `${expensePct}%` }}
                        className={`w-1/2 max-w-[18px] rounded-t transition-all ${
                          isHovered ? 'bg-rose-600' : 'bg-rose-500'
                        }`}
                      />
                    </div>

                    <span
                      className={`absolute -bottom-5 text-[10px] leading-none whitespace-nowrap ${
                        isHovered ? 'font-semibold text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {showLabel ? formatShortDate(item.date) : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const METHOD_META = {
  CASH: {
    label: 'Naqd',
    icon: Banknote,
    barColor: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700',
  },
  CARD: {
    label: 'Karta / Terminal',
    icon: CreditCard,
    barColor: 'bg-blue-500',
    badgeClass: 'bg-blue-50 text-blue-700',
  },
  TRANSFER: {
    label: "O'tkazma",
    icon: Landmark,
    barColor: 'bg-violet-500',
    badgeClass: 'bg-violet-50 text-violet-700',
  },
};

export default function DashboardPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canViewAllBranches = Boolean(user?.can_view_all_branches);

  const [days, setDays] = useState(7);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [branches, setBranches] = useState([]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!canViewAllBranches) return;
    let active = true;
    getReportFilters()
      .then((res) => {
        if (!active) return;
        setBranches(res?.branches || []);
      })
      .catch(() => {
        // ignore silently
      });
    return () => {
      active = false;
    };
  }, [canViewAllBranches]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const params = { days };
      if (canViewAllBranches && selectedBranch) {
        params.branch = selectedBranch;
      }
      const res = await getDashboardData(params);
      setData(res);
    } catch (err) {
      toast.error(parseApiError(err, "Dashboard ma'lumotlarini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [days, selectedBranch, canViewAllBranches, toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = data?.kpis;
  const actionCenter = data?.action_center;
  const paymentMethods = data?.payment_methods || [];
  const totalMethodsAmount = useMemo(
    () => paymentMethods.reduce((sum, item) => sum + Number(item.amount || 0), 0),
    [paymentMethods]
  );

  const actionItems = [
    {
      key: 'pending_discounts',
      label: 'Tasdiq kutilayotgan chegirmalar',
      count: actionCenter?.pending_discounts_count ?? 0,
      to: '/sales',
      icon: Percent,
      tone: 'amber',
    },
    {
      key: 'pending_encashments',
      label: 'Tasdiq kutilayotgan inkassatsiyalar',
      count: actionCenter?.pending_encashments_count ?? 0,
      to: '/finance',
      icon: Clock,
      tone: 'amber',
    },
    {
      key: 'low_stock',
      label: 'Kam qolgan mahsulotlar',
      count: actionCenter?.low_stock_count ?? 0,
      to: '/inventory',
      icon: PackageX,
      tone: 'red',
    },
    {
      key: 'overdue_contracts',
      label: 'Kechikkan shartnomalar',
      count: actionCenter?.overdue_contracts_count ?? 0,
      to: '/contracts',
      icon: FileWarning,
      tone: 'red',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Building2 className="h-4 w-4 text-slate-500" />
            <span>Filial:</span>
          </div>
          {canViewAllBranches ? (
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              <option value="">Barcha filiallar</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-md bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
              {user?.branch_name || data?.branch?.name || '—'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5">
            {[7, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`rounded px-3 py-1 text-xs font-semibold transition ${
                  days === d
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {d} kun
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Yangilash</span>
          </button>
        </div>
      </div>

      {/* 4 Main KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Today / Month Inflow */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Bugungi tushum</p>
              <p className="mt-1.5 text-xl font-bold tracking-tight text-emerald-700">
                {loading && !data ? '...' : formatMoney(kpis?.today_inflow ?? 0)}
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-500">Oylik tushum:</span>
            <span className="font-semibold text-slate-800">
              {formatMoney(kpis?.month_inflow ?? 0)}
            </span>
          </div>
        </div>

        {/* Card 2: Total Cashbox */}
        <div className="rounded-lg border border-blue-200 bg-gradient-to-br from-white to-blue-50/40 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Jami kassa qoldig&apos;i</p>
              <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
                {loading && !data ? '...' : formatMoney(kpis?.cashbox?.total_balance ?? 0)}
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-blue-100 pt-2.5 grid grid-cols-3 gap-1 text-[11px]">
            <div>
              <div className="text-slate-400">Naqd</div>
              <div className="font-semibold text-slate-700 truncate">
                {formatNumber(kpis?.cashbox?.cash_balance ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Karta</div>
              <div className="font-semibold text-slate-700 truncate">
                {formatNumber(kpis?.cashbox?.card_balance ?? 0)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">O&apos;tkazma</div>
              <div className="font-semibold text-slate-700 truncate">
                {formatNumber(kpis?.cashbox?.transfer_balance ?? 0)}
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Active Contracts & Overdue */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">
                Faol nasiya qarz ({kpis?.contracts?.active_count ?? 0} ta)
              </p>
              <p className="mt-1.5 text-xl font-bold tracking-tight text-slate-900">
                {loading && !data
                  ? '...'
                  : formatMoney(kpis?.contracts?.total_remaining_amount ?? 0)}
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-500">
              Kechikkan ({kpis?.contracts?.overdue_count ?? 0} ta):
            </span>
            <span
              className={`font-semibold ${
                Number(kpis?.contracts?.total_overdue_amount || 0) > 0
                  ? 'text-red-600'
                  : 'text-slate-700'
              }`}
            >
              {formatMoney(kpis?.contracts?.total_overdue_amount ?? 0)}
            </span>
          </div>
        </div>

        {/* Card 4: Monthly Expenses */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">Oylik xarajatlar</p>
              <p className="mt-1.5 text-xl font-bold tracking-tight text-rose-700">
                {loading && !data ? '...' : formatMoney(kpis?.month_expenses ?? 0)}
              </p>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <Receipt className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-2.5 flex items-center justify-between text-xs text-slate-500">
            <span>Joriy oy (faol)</span>
            <span className="font-medium text-slate-700">
              {data?.as_of ? formatDate(data.as_of) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Action Center */}
      <div>
        <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Diqqat talab qiladiganlar
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {actionItems.map((item) => {
            const Icon = item.icon;
            const hasAlert = item.count > 0;
            const cardStyle = hasAlert
              ? item.tone === 'red'
                ? 'border-red-200 bg-red-50/70 hover:bg-red-50'
                : 'border-amber-200 bg-amber-50/70 hover:bg-amber-50'
              : 'border-slate-200 bg-white hover:bg-slate-50';
            const badgeStyle = hasAlert
              ? item.tone === 'red'
                ? 'bg-red-600 text-white'
                : 'bg-amber-500 text-white'
              : 'bg-slate-100 text-slate-600';
            const iconStyle = hasAlert
              ? item.tone === 'red'
                ? 'text-red-600'
                : 'text-amber-600'
              : 'text-slate-400';

            return (
              <Link
                key={item.key}
                to={item.to}
                className={`group flex items-center justify-between gap-3 rounded-lg border px-4 py-3 transition ${cardStyle}`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className={`h-5 w-5 shrink-0 ${iconStyle}`} />
                  <span className="text-xs font-semibold text-slate-800 leading-snug">
                    {item.label}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`inline-flex min-w-[28px] items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold ${badgeStyle}`}
                  >
                    {item.count}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DailyBarChart series={data?.daily_series || []} days={days} />
        </div>

        {/* Payment Methods Share Card */}
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              To&apos;lov usullari ulushi
            </h2>
            <p className="text-xs text-slate-500">
              Oxirgi {days} kundagi savdo va shartnoma tushumlari
            </p>

            <div className="mt-5 space-y-4">
              {paymentMethods.map((item) => {
                const meta = METHOD_META[item.method] || METHOD_META.CASH;
                const Icon = meta.icon;
                const pct = Math.min(Math.max(Number(item.share_percent || 0), 0), 100);
                return (
                  <div key={item.method} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <Icon className="h-3.5 w-3.5 text-slate-500" />
                        {meta.label}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {formatMoney(item.amount)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        style={{ width: `${pct}%` }}
                        className={`h-full rounded-full transition-all ${meta.barColor}`}
                      />
                    </div>
                    <div className="flex justify-end">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                      >
                        {formatNumber(item.share_percent)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-3 flex items-center justify-between text-xs">
            <span className="font-medium text-slate-500">Jami tushum ({days} kun):</span>
            <span className="text-sm font-bold text-slate-900">
              {formatMoney(totalMethodsAmount)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
