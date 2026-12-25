import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ArrowLeftRight,
  Banknote,
  Building2,
  Clock,
  CreditCard,
  Landmark,
  Send,
  Wallet,
} from 'lucide-react';
import { getCashboxes, getEncashments } from '../../api/finance';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatMoney, parseApiError } from '../../utils/format';
import EncashmentModal from './components/EncashmentModal';
import EncashmentsTab from './components/EncashmentsTab';
import ManualCashModal from './components/ManualCashModal';
import TransactionsTab from './components/TransactionsTab';

export default function FinancePage() {
  const toast = useToast();
  const { user, hasPermission } = useAuth();
  const canViewAllBranches = Boolean(user?.can_view_all_branches);
  const canManageCash = hasPermission('finance.manage_cash');
  const canConfirmEncashment = hasPermission('finance.confirm_encashment');

  const [activeTab, setActiveTab] = useState('transactions');
  const [selectedBranch, setSelectedBranch] = useState('');
  const [cashboxes, setCashboxes] = useState([]);
  const [cashboxesLoading, setCashboxesLoading] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshTick, setRefreshTick] = useState(0);

  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [encashmentModalOpen, setEncashmentModalOpen] = useState(false);

  const loadCashboxes = useCallback(async () => {
    setCashboxesLoading(true);
    try {
      const list = await getCashboxes();
      setCashboxes(list);
    } catch (err) {
      toast.error(parseApiError(err, "Kassa qoldiqlarini yuklashda xatolik"));
    } finally {
      setCashboxesLoading(false);
    }
  }, [toast]);

  const loadPendingCount = useCallback(async () => {
    try {
      const params = { status: 'PENDING', page: 1 };
      if (selectedBranch) params.branch = selectedBranch;
      const res = await getEncashments(params);
      setPendingCount(res.count || 0);
    } catch {
      // ignore silently
    }
  }, [selectedBranch]);

  useEffect(() => {
    loadCashboxes();
  }, [loadCashboxes]);

  useEffect(() => {
    loadPendingCount();
  }, [loadPendingCount, refreshTick]);

  const handleDataChanged = useCallback(() => {
    loadCashboxes();
    loadPendingCount();
    setRefreshTick((t) => t + 1);
  }, [loadCashboxes, loadPendingCount]);

  const visibleCashboxes = useMemo(() => {
    if (!selectedBranch) return cashboxes;
    return cashboxes.filter((cb) => String(cb.branch) === String(selectedBranch));
  }, [cashboxes, selectedBranch]);

  const totals = useMemo(() => {
    return visibleCashboxes.reduce(
      (acc, cb) => ({
        cash: acc.cash + Number(cb.cash_balance || 0),
        card: acc.card + Number(cb.card_balance || 0),
        transfer: acc.transfer + Number(cb.transfer_balance || 0),
        total: acc.total + Number(cb.total_balance || 0),
        pendingCash: acc.pendingCash + Number(cb.pending_encashment_cash || 0),
        pendingCard: acc.pendingCard + Number(cb.pending_encashment_card || 0),
        pendingTransfer:
          acc.pendingTransfer + Number(cb.pending_encashment_transfer || 0),
        pendingTotal: acc.pendingTotal + Number(cb.pending_encashment_total || 0),
      }),
      {
        cash: 0,
        card: 0,
        transfer: 0,
        total: 0,
        pendingCash: 0,
        pendingCard: 0,
        pendingTransfer: 0,
        pendingTotal: 0,
      }
    );
  }, [visibleCashboxes]);

  const balanceCards = [
    {
      key: 'cash',
      label: 'Naqd',
      value: totals.cash,
      pending: totals.pendingCash,
      icon: Banknote,
      iconBg: 'bg-emerald-50 text-emerald-600',
      valueClass: 'text-slate-900',
    },
    {
      key: 'card',
      label: 'Karta / Terminal',
      value: totals.card,
      pending: totals.pendingCard,
      icon: CreditCard,
      iconBg: 'bg-blue-50 text-blue-600',
      valueClass: 'text-slate-900',
    },
    {
      key: 'transfer',
      label: "O'tkazma",
      value: totals.transfer,
      pending: totals.pendingTransfer,
      icon: Landmark,
      iconBg: 'bg-violet-50 text-violet-600',
      valueClass: 'text-slate-900',
    },
    {
      key: 'total',
      label: "Jami kassa qoldig'i",
      value: totals.total,
      pending: totals.pendingTotal,
      icon: Wallet,
      iconBg: 'bg-slate-900 text-white',
      valueClass: 'text-slate-900',
      highlight: true,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Top Filter & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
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
              {cashboxes.map((cb) => (
                <option key={cb.branch} value={cb.branch}>
                  {cb.branch_name}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-md bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">
              {user?.branch_name || cashboxes[0]?.branch_name || '—'}
            </span>
          )}
        </div>

        {canManageCash && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEncashmentModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Inkassatsiya yuborish</span>
            </button>
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span>Qo&apos;lda kirim / chiqim</span>
            </button>
          </div>
        )}
      </div>

      {/* 4 Balance Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {balanceCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.key}
              className={`rounded-lg border p-4 shadow-sm ${
                card.highlight
                  ? 'border-blue-200 bg-gradient-to-br from-white to-blue-50/40'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <p className={`mt-1.5 text-xl font-bold tracking-tight ${card.valueClass}`}>
                    {cashboxesLoading ? '...' : formatMoney(card.value)}
                  </p>
                </div>
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${card.iconBg}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              {card.pending > 0 && (
                <div className="mt-3 flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span className="truncate">
                    Tasdiq kutilmoqda: {formatMoney(card.pending)}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Tabs Header */}
      <div className="rounded-t-lg border-b border-slate-200 bg-white px-2 pt-2">
        <nav className="flex flex-wrap gap-1" aria-label="Kassa amaliyotlari bo'limlari">
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              activeTab === 'transactions'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>Kassa harakatlari</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('encashments')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
              activeTab === 'encashments'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <Send className="h-4 w-4" />
            <span>Inkassatsiyalar</span>
            {pendingCount > 0 && (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                {pendingCount}
              </span>
            )}
          </button>
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'transactions' && (
        <TransactionsTab
          selectedBranch={selectedBranch}
          refreshTrigger={refreshTick}
          canManageCash={canManageCash}
          onOpenManual={() => setManualModalOpen(true)}
          onOpenEncashment={() => setEncashmentModalOpen(true)}
        />
      )}

      {activeTab === 'encashments' && (
        <EncashmentsTab
          selectedBranch={selectedBranch}
          refreshTrigger={refreshTick}
          canManageCash={canManageCash}
          canConfirmEncashment={canConfirmEncashment}
          onOpenEncashment={() => setEncashmentModalOpen(true)}
          onDataChanged={handleDataChanged}
        />
      )}

      {/* Modals */}
      <ManualCashModal
        isOpen={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        cashboxes={cashboxes}
        defaultBranchId={selectedBranch || user?.branch || ''}
        canViewAllBranches={canViewAllBranches}
        onSuccess={handleDataChanged}
      />

      <EncashmentModal
        isOpen={encashmentModalOpen}
        onClose={() => setEncashmentModalOpen(false)}
        cashboxes={cashboxes}
        defaultBranchId={selectedBranch || user?.branch || ''}
        canViewAllBranches={canViewAllBranches}
        onSuccess={handleDataChanged}
      />
    </div>
  );
}
