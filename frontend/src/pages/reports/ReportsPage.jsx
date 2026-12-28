import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  FileSpreadsheet,
  Package,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { downloadReportExcel, getReportFilters } from '../../api/reports';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { parseApiError } from '../../utils/format';
import DebtorsTab from './components/DebtorsTab';
import InventoryValuationTab from './components/InventoryValuationTab';
import PnlTab from './components/PnlTab';
import SalesPerformanceTab from './components/SalesPerformanceTab';

function getTodayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function getMonthStartIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
}

const ALL_TABS = [
  {
    key: 'pnl',
    label: 'Foyda va Zarar (P&L)',
    permission: 'reports.view_pnl',
    icon: TrendingUp,
    endpoint: '/reports/pnl/',
    filename: 'pnl_report.xlsx',
  },
  {
    key: 'debtors',
    label: 'Qarzdorlar tahlili',
    permission: 'reports.view_debtors',
    icon: AlertTriangle,
    endpoint: '/reports/debtors/',
    filename: 'debtors_report.xlsx',
  },
  {
    key: 'inventory',
    label: 'Ombor qiymati',
    permission: 'reports.view_inventory',
    icon: Package,
    endpoint: '/reports/inventory-valuation/',
    filename: 'inventory_valuation.xlsx',
  },
  {
    key: 'sales_performance',
    label: 'Filiallar va Xodimlar',
    permission: 'reports.view_sales_performance',
    icon: Users,
    endpoint: '/reports/sales-performance/',
    filename: 'sales_performance.xlsx',
  },
];

export default function ReportsPage() {
  const toast = useToast();
  const { user, hasPermission } = useAuth();
  const canViewAllBranches = Boolean(user?.can_view_all_branches);
  const canExportExcel = hasPermission('reports.export_excel');

  const visibleTabs = useMemo(
    () => ALL_TABS.filter((tab) => hasPermission(tab.permission)),
    [hasPermission]
  );

  const [activeTab, setActiveTab] = useState(() => visibleTabs[0]?.key || '');
  const [dateFrom, setDateFrom] = useState(getMonthStartIso);
  const [dateTo, setDateTo] = useState(getTodayIso);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [exporting, setExporting] = useState(false);

  // Filter options from backend
  const [branches, setBranches] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [categories, setCategories] = useState([]);

  // Sub-tab specific filters (lifted so Excel export uses exact active filters!)
  const [debtorBucket, setDebtorBucket] = useState('');
  const [debtorSearch, setDebtorSearch] = useState('');
  const [invWarehouse, setInvWarehouse] = useState('');
  const [invCategory, setInvCategory] = useState('');
  const [invLowStockOnly, setInvLowStockOnly] = useState(false);
  const [invSearch, setInvSearch] = useState('');

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((t) => t.key === activeTab)) {
      setActiveTab(visibleTabs[0].key);
    }
  }, [visibleTabs, activeTab]);

  useEffect(() => {
    let active = true;
    getReportFilters()
      .then((res) => {
        if (!active) return;
        setBranches(res?.branches || []);
        setWarehouses(res?.warehouses || []);
        setCategories(res?.categories || []);
      })
      .catch(() => {
        // ignore silently
      });
    return () => {
      active = false;
    };
  }, []);

  const handleBranchChange = (val) => {
    setSelectedBranch(val);
    setInvWarehouse('');
  };

  const handleExportExcel = async () => {
    const currentTab = visibleTabs.find((t) => t.key === activeTab);
    if (!currentTab) return;

    const params = {};
    if (canViewAllBranches && selectedBranch) {
      params.branch = selectedBranch;
    }

    if (currentTab.key === 'pnl' || currentTab.key === 'sales_performance') {
      params.date_from = dateFrom;
      params.date_to = dateTo;
    } else if (currentTab.key === 'debtors') {
      if (debtorBucket) params.bucket = debtorBucket;
      if (debtorSearch.trim()) params.search = debtorSearch.trim();
    } else if (currentTab.key === 'inventory') {
      if (invWarehouse) params.warehouse = invWarehouse;
      if (invCategory) params.category = invCategory;
      if (invLowStockOnly) params.low_stock_only = 'true';
      if (invSearch.trim()) params.search = invSearch.trim();
    }

    setExporting(true);
    try {
      await downloadReportExcel(currentTab.endpoint, params, currentTab.filename);
      toast.success('Excel (.xlsx) fayl yuklab olindi');
    } catch (err) {
      toast.error(parseApiError(err, 'Excel eksport qilishda xatolik yuz berdi'));
    } finally {
      setExporting(false);
    }
  };

  if (visibleTabs.length === 0) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center">
        <h3 className="text-sm font-semibold text-red-800">Ruxsat yo&apos;q</h3>
        <p className="mt-1 text-xs text-red-700">
          Sizda birorta ham hisobotni ko&apos;rish uchun ruxsat mavjud emas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Shared Top Filter Bar */}
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Calendar className="h-3 w-3" />
              <span>Dan</span>
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Calendar className="h-3 w-3" />
              <span>Gacha</span>
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Building2 className="h-3 w-3" />
              <span>Filial</span>
            </label>
            {canViewAllBranches ? (
              <select
                value={selectedBranch}
                onChange={(e) => handleBranchChange(e.target.value)}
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
              <div className="rounded-md bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700">
                {user?.branch_name || branches[0]?.name || '—'}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Yangilash</span>
          </button>

          {canExportExcel && (
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 shadow-xs"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>{exporting ? 'Yuklanmoqda...' : 'Excel yuklab olish (.xlsx)'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-2 pt-2 shadow-xs">
        <nav className="flex flex-wrap gap-1" aria-label="Hisobotlar bo'limlari">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Active Tab Content */}
      <div>
        {activeTab === 'pnl' && (
          <PnlTab
            dateFrom={dateFrom}
            dateTo={dateTo}
            branchId={canViewAllBranches ? selectedBranch : ''}
            refreshTick={refreshTick}
          />
        )}

        {activeTab === 'debtors' && (
          <DebtorsTab
            branchId={canViewAllBranches ? selectedBranch : ''}
            selectedBucket={debtorBucket}
            onBucketChange={setDebtorBucket}
            search={debtorSearch}
            onSearchChange={setDebtorSearch}
            refreshTick={refreshTick}
          />
        )}

        {activeTab === 'inventory' && (
          <InventoryValuationTab
            branchId={canViewAllBranches ? selectedBranch : ''}
            warehouses={warehouses}
            categories={categories}
            warehouseId={invWarehouse}
            onWarehouseChange={setInvWarehouse}
            categoryId={invCategory}
            onCategoryChange={setInvCategory}
            lowStockOnly={invLowStockOnly}
            onLowStockOnlyChange={setInvLowStockOnly}
            search={invSearch}
            onSearchChange={setInvSearch}
            refreshTick={refreshTick}
          />
        )}

        {activeTab === 'sales_performance' && (
          <SalesPerformanceTab
            dateFrom={dateFrom}
            dateTo={dateTo}
            branchId={canViewAllBranches ? selectedBranch : ''}
            refreshTick={refreshTick}
          />
        )}
      </div>
    </div>
  );
}
