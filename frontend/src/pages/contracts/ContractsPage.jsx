import { useCallback, useEffect, useState } from 'react';
import { FilePlus2, FileText, Percent } from 'lucide-react';
import {
  getContractsSummary,
  getContractWarehouses,
  getInstallmentTariffs,
} from '../../api/contracts';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { parseApiError } from '../../utils/format';
import ContractsListTab from './components/ContractsListTab';
import NewContractTab from './components/NewContractTab';
import TariffsTab from './components/TariffsTab';

export default function ContractsPage() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const canView = hasPermission('contracts.view');
  const canManage = hasPermission('contracts.manage');
  const canManageTariffs = hasPermission('contracts.manage_tariffs');

  const [activeTab, setActiveTab] = useState('list');
  const [summary, setSummary] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  const [tariffs, setTariffs] = useState([]);
  const [tariffsLoading, setTariffsLoading] = useState(false);
  const [listRefreshKey, setListRefreshKey] = useState(0);

  const loadSummary = useCallback(async () => {
    if (!canView) return;
    try {
      const data = await getContractsSummary();
      setSummary(data);
    } catch {
      // ignore silently
    }
  }, [canView]);

  const loadWarehouses = useCallback(async () => {
    try {
      const list = await getContractWarehouses();
      setWarehouses(list);
    } catch (err) {
      toast.error(parseApiError(err, "Omborlar ro'yxatini yuklashda xatolik"));
    }
  }, [toast]);

  const loadTariffs = useCallback(async () => {
    setTariffsLoading(true);
    try {
      const res = await getInstallmentTariffs();
      setTariffs(res.results || []);
    } catch (err) {
      toast.error(parseApiError(err, "Tariflar ro'yxatini yuklashda xatolik"));
    } finally {
      setTariffsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadSummary();
    loadWarehouses();
    loadTariffs();
  }, [loadSummary, loadWarehouses, loadTariffs]);

  const handleContractCreated = () => {
    loadSummary();
    setListRefreshKey((k) => k + 1);
    setActiveTab('list');
  };

  return (
    <div className="space-y-4">
      {/* Tabs Header */}
      <div className="border-b border-slate-200 bg-white rounded-t-lg px-2 pt-2">
        <nav className="flex flex-wrap gap-1" aria-label="Shartnomalar bo'limlari">
          {canView && (
            <button
              type="button"
              onClick={() => setActiveTab('list')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === 'list'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <FileText className="h-4 w-4" />
              <span>Shartnomalar ro&apos;yxati</span>
              {(summary?.overdue_count ?? 0) > 0 && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                  {summary.overdue_count}
                </span>
              )}
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => setActiveTab('new')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === 'new'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Yangi shartnoma</span>
            </button>
          )}

          {canManageTariffs && (
            <button
              type="button"
              onClick={() => setActiveTab('tariffs')}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                activeTab === 'tariffs'
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              <Percent className="h-4 w-4" />
              <span>Tariflar</span>
            </button>
          )}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'list' && canView && (
        <ContractsListTab
          summary={summary}
          refreshTrigger={listRefreshKey}
          onDataChanged={loadSummary}
        />
      )}

      {activeTab === 'new' && canManage && (
        <NewContractTab
          warehouses={warehouses}
          tariffs={tariffs}
          onContractCreated={handleContractCreated}
        />
      )}

      {activeTab === 'tariffs' && canManageTariffs && (
        <TariffsTab
          tariffs={tariffs}
          loading={tariffsLoading}
          onRefresh={loadTariffs}
        />
      )}
    </div>
  );
}
