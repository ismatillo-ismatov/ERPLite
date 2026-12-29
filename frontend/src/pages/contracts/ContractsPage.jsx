import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FilePlus2, FileText, Percent, Printer, X } from 'lucide-react';
import {
  getContract,
  getContractsSummary,
  getContractWarehouses,
  getInstallmentTariffs,
} from '../../api/contracts';
import PrintPreviewModal from '../../components/print/PrintPreviewModal';
import { buildContractPrintHtml } from '../../components/print/ContractPrintTemplate';
import { useAuth } from '../../context/AuthContext';
import { useCompany } from '../../context/CompanyContext';
import { useToast } from '../../context/ToastContext';
import { formatMoney, parseApiError } from '../../utils/format';
import ContractsListTab from './components/ContractsListTab';
import NewContractTab from './components/NewContractTab';
import TariffsTab from './components/TariffsTab';

export default function ContractsPage() {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const { company, refreshCompany } = useCompany();
  const canView = hasPermission('contracts.view');
  const canManage = hasPermission('contracts.manage');
  const canManageTariffs = hasPermission('contracts.manage_tariffs');

  const [activeTab, setActiveTab] = useState('list');
  const [summary, setSummary] = useState(null);
  const [warehouses, setWarehouses] = useState([]);
  const [tariffs, setTariffs] = useState([]);
  const [tariffsLoading, setTariffsLoading] = useState(false);
  const [listRefreshKey, setListRefreshKey] = useState(0);
  const [recentContract, setRecentContract] = useState(null);
  const [printContractData, setPrintContractData] = useState(null);
  const [loadingPrintContract, setLoadingPrintContract] = useState(false);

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

  const handleContractCreated = (created) => {
    loadSummary();
    setListRefreshKey((k) => k + 1);
    if (created) {
      setRecentContract(created);
    }
    setActiveTab('list');
  };

  const handleQuickPrintContract = async (contractSummary) => {
    if (!contractSummary?.id) return;
    setLoadingPrintContract(true);
    try {
      const [detail] = await Promise.all([
        getContract(contractSummary.id),
        company ? Promise.resolve(company) : refreshCompany(),
      ]);
      setPrintContractData(detail);
    } catch (err) {
      toast.error(parseApiError(err, 'Shartnoma tafsilotlarini yuklashda xatolik'));
    } finally {
      setLoadingPrintContract(false);
    }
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

      {/* Quick print banner right after creating a new contract */}
      {recentContract && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <div className="font-semibold">
                Shartnoma{' '}
                <span className="font-mono">{recentContract.contract_number}</span>{' '}
                muvaffaqiyatli yaratildi!
              </div>
              <div className="text-xs text-emerald-800">
                Mijoz: <strong>{recentContract.customer_name}</strong> · Jami:{' '}
                <strong>{formatMoney(recentContract.total_amount)}</strong>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadingPrintContract}
              onClick={() => handleQuickPrintContract(recentContract)}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>
                {loadingPrintContract ? 'Yuklanmoqda...' : 'Shartnomani chop etish (A4)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setRecentContract(null)}
              className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
              aria-label="Yopish"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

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

      <PrintPreviewModal
        isOpen={Boolean(printContractData)}
        onClose={() => setPrintContractData(null)}
        title={
          printContractData
            ? `Nasiya shartnomasi — ${printContractData.contract_number}`
            : 'Nasiya shartnomasi'
        }
        defaultPageSize="A4"
        allowDuplicate={true}
        renderBodyHtml={({ copyNumber, totalCopies }) =>
          buildContractPrintHtml(printContractData, company, {
            copyNumber,
            totalCopies,
          })
        }
      />
    </div>
  );
}
