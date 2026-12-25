import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, FolderKanban, Receipt, TrendingUp, Wallet } from 'lucide-react';
import {
  getAllExpenseCategories,
  getCashboxes,
  getExpensesSummary,
  getFinanceBranches,
} from '../../api/finance';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatMoney, parseApiError } from '../../utils/format';
import ExpenseCategoriesTab from './components/ExpenseCategoriesTab';
import ExpensesListTab from './components/ExpensesListTab';

export default function ExpensesPage() {
  const toast = useToast();
  const { user, hasPermission } = useAuth();
  const canViewAllBranches = Boolean(user?.can_view_all_branches);
  const canViewExpenses = hasPermission('expenses.view');
  const canCreateExpense = hasPermission('expenses.create');
  const canCancelExpense = hasPermission('expenses.cancel');
  const canManageCategories = hasPermission('expenses.manage_categories');
  const canViewCash = hasPermission('finance.view_cash');

  const [activeTab, setActiveTab] = useState('list');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [branches, setBranches] = useState([]);
  const [cashboxes, setCashboxes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [summary, setSummary] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const loadBranchesAndCashboxes = useCallback(async () => {
    try {
      const branchList = await getFinanceBranches();
      setBranches(branchList);
    } catch {
      // fallback to cashboxes
    }

    if (canViewCash) {
      try {
        const cbList = await getCashboxes();
        setCashboxes(cbList);
      } catch {
        // ignore if user has no cash view perm
      }
    }
  }, [canViewCash]);

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    try {
      const list = await getAllExpenseCategories();
      setCategories(list);
    } catch (err) {
      toast.error(parseApiError(err, 'Xarajat kategoriyalarini yuklashda xatolik'));
    } finally {
      setCategoriesLoading(false);
    }
  }, [toast]);

  const loadSummary = useCallback(async () => {
    if (!canViewExpenses) return;
    try {
      const params = {};
      if (selectedBranch) params.branch = selectedBranch;
      const data = await getExpensesSummary(params);
      setSummary(data);
    } catch {
      // ignore silently
    }
  }, [canViewExpenses, selectedBranch]);

  useEffect(() => {
    loadBranchesAndCashboxes();
    loadCategories();
  }, [loadBranchesAndCashboxes, loadCategories]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary, refreshTick]);

  const handleDataChanged = useCallback(() => {
    loadSummary();
    loadBranchesAndCashboxes();
    setRefreshTick((t) => t + 1);
  }, [loadSummary, loadBranchesAndCashboxes]);

  const topCategory = summary?.by_category?.[0] || null;

  return (
    <div className="space-y-4">
      {/* 3 Statistics Cards */}
      {canViewExpenses && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-500">Bugungi xarajatlar</p>
                <p className="mt-1.5 text-xl font-bold text-slate-900">
                  {summary ? formatMoney(summary.today_total) : '...'}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
                <CalendarDays className="h-4 w-4" />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-500">Shu oylik xarajatlar</p>
                <p className="mt-1.5 text-xl font-bold text-slate-900">
                  {summary ? formatMoney(summary.month_total) : '...'}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Wallet className="h-4 w-4" />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">Top kategoriya (oylik)</p>
                {topCategory ? (
                  <>
                    <p className="mt-1.5 truncate text-base font-bold text-slate-900">
                      {topCategory.category_name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatMoney(topCategory.total)} ({topCategory.count} ta)
                    </p>
                  </>
                ) : (
                  <p className="mt-1.5 text-sm font-medium text-slate-400">
                    Shu oyda xarajat yo&apos;q
                  </p>
                )}
              </div>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabs Header */}
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-2 pt-2">
        <nav className="flex flex-wrap gap-1" aria-label="Xarajat bo'limlari">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              activeTab === 'list'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Receipt className="h-4 w-4" />
            <span>Xarajatlar</span>
          </button>

          {canManageCategories && (
            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === 'categories'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <FolderKanban className="h-4 w-4" />
              <span>Kategoriyalar</span>
            </button>
          )}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'list' && (
        <ExpensesListTab
          branches={branches}
          cashboxes={cashboxes}
          categories={categories}
          selectedBranch={selectedBranch}
          onBranchChange={setSelectedBranch}
          canViewAllBranches={canViewAllBranches}
          canViewExpenses={canViewExpenses}
          canCreateExpense={canCreateExpense}
          canCancelExpense={canCancelExpense}
          defaultBranchId={selectedBranch || user?.branch || ''}
          refreshTrigger={refreshTick}
          onDataChanged={handleDataChanged}
        />
      )}

      {activeTab === 'categories' && canManageCategories && (
        <ExpenseCategoriesTab
          categories={categories}
          loading={categoriesLoading}
          onRefresh={loadCategories}
        />
      )}
    </div>
  );
}
