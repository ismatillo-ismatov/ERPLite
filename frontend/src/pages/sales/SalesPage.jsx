import { useCallback, useEffect, useState } from 'react';
import { History, ShoppingCart } from 'lucide-react';
import { getCashSales, getPosWarehouses } from '../../api/sales';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { parseApiError } from '../../utils/format';
import PosTab from './components/PosTab';
import SalesHistoryTab from './components/SalesHistoryTab';

export default function SalesPage() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('sales.create');
  const canView = hasPermission('sales.view');

  const [activeTab, setActiveTab] = useState(() => (canCreate ? 'pos' : 'history'));
  const [warehouses, setWarehouses] = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const loadWarehouses = useCallback(async () => {
    try {
      const list = await getPosWarehouses();
      setWarehouses(list);
    } catch (err) {
      toast.error(parseApiError(err, "Omborlar ro'yxatini yuklashda xatolik"));
    }
  }, [toast]);

  const loadPendingCount = useCallback(async () => {
    if (!canView) return;
    try {
      const res = await getCashSales({ status: 'PENDING_DISCOUNT', page: 1 });
      setPendingCount(res.count || 0);
    } catch {
      // ignore badge fetch errors silently
    }
  }, [canView]);

  useEffect(() => {
    loadWarehouses();
    loadPendingCount();
  }, [loadWarehouses, loadPendingCount]);

  const handleSaleCreated = () => {
    loadPendingCount();
    setHistoryRefreshKey((k) => k + 1);
  };

  return (
    <div className="space-y-4">
      {/* Tabs header */}
      <div className="border-b border-slate-200 bg-white rounded-t-lg px-2 pt-2">
        <nav className="flex gap-1" aria-label="Naqd savdo bo'limlari">
          {canCreate && (
            <button
              type="button"
              onClick={() => setActiveTab('pos')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === 'pos'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <ShoppingCart className="h-4 w-4" />
              <span>Yangi savdo (Kassa)</span>
            </button>
          )}
          {canView && (
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === 'history'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <History className="h-4 w-4" />
              <span>Savdolar tarixi</span>
              {pendingCount > 0 && (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white">
                  {pendingCount}
                </span>
              )}
            </button>
          )}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'pos' && canCreate && (
        <PosTab warehouses={warehouses} onSaleCreated={handleSaleCreated} />
      )}

      {activeTab === 'history' && canView && (
        <SalesHistoryTab
          warehouses={warehouses}
          pendingCount={pendingCount}
          refreshTrigger={historyRefreshKey}
          onDataChanged={loadPendingCount}
        />
      )}
    </div>
  );
}
