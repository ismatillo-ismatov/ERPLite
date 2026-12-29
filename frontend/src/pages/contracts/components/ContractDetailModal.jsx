import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Calendar,
  CheckCircle2,
  CreditCard,
  FileText,
  Package,
  Printer,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import Modal from '../../../components/Modal';
import PrintPreviewModal from '../../../components/print/PrintPreviewModal';
import { buildContractPrintHtml } from '../../../components/print/ContractPrintTemplate';
import { buildPaymentReceiptHtml } from '../../../components/print/PaymentReceiptTemplate';
import { getContract } from '../../../api/contracts';
import { useAuth } from '../../../context/AuthContext';
import { useCompany } from '../../../context/CompanyContext';
import { useToast } from '../../../context/ToastContext';
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../../utils/format';
import AcceptPaymentModal from './AcceptPaymentModal';
import CancelContractModal from './CancelContractModal';
import {
  CONTRACT_STATUS_META,
  PAYMENT_KIND_META,
  PAYMENT_METHOD_LABEL,
  SCHEDULE_STATUS_META,
} from './contractConstants';

export default function ContractDetailModal({
  isOpen,
  onClose,
  contractId,
  onContractUpdated,
}) {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const { company, refreshCompany } = useCompany();
  const canAcceptPayment = hasPermission('contracts.accept_payment');
  const canCancel = hasPermission('contracts.cancel');

  const [contract, setContract] = useState(null);
  const [loading, setLoading] = useState(false);
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [recentPayments, setRecentPayments] = useState(null);
  const [printContractOpen, setPrintContractOpen] = useState(false);
  const [printReceiptPayments, setPrintReceiptPayments] = useState(null);

  const loadDetail = useCallback(async () => {
    if (!contractId) return;
    setLoading(true);
    try {
      const data = await getContract(contractId);
      setContract(data);
    } catch (err) {
      toast.error(parseApiError(err, 'Shartnoma tafsilotlarini yuklashda xatolik'));
    } finally {
      setLoading(false);
    }
  }, [contractId, toast]);

  useEffect(() => {
    if (!isOpen || !contractId) {
      setContract(null);
      setRecentPayments(null);
      setPrintContractOpen(false);
      setPrintReceiptPayments(null);
      return;
    }
    setRecentPayments(null);
    loadDetail();
  }, [isOpen, contractId, loadDetail]);

  const handleActionSuccess = (updated, addedPayments = null) => {
    setContract(updated);
    if (Array.isArray(addedPayments) && addedPayments.length > 0) {
      setRecentPayments(addedPayments);
    }
    onContractUpdated?.(updated);
  };

  const openContractPrint = () => {
    if (!company) refreshCompany();
    setPrintContractOpen(true);
  };

  const openReceiptPrint = (paymentOrList) => {
    if (!company) refreshCompany();
    setPrintReceiptPayments(paymentOrList);
  };

  const statusMeta = contract
    ? CONTRACT_STATUS_META[contract.status] || {
        label: contract.status_display || contract.status,
        className: 'border-slate-200 bg-slate-50 text-slate-700',
      }
    : null;

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={
          contract
            ? `Shartnoma ${contract.contract_number}`
            : 'Shartnoma tafsilotlari'
        }
        maxWidth="max-w-4xl"
      >
        {loading || !contract ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Ma&apos;lumotlar yuklanmoqda...
          </div>
        ) : (
          <div className="space-y-5">
            {/* Header strip with status & actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono text-sm font-bold text-slate-900">
                  {contract.contract_number}
                </span>
                {contract.status === 'ACTIVE' && contract.is_overdue ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Kechikkan ({contract.overdue_days} kun)
                  </span>
                ) : (
                  <span
                    className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.className}`}
                  >
                    {statusMeta.label}
                  </span>
                )}
                <span className="text-xs text-slate-500">
                  Sana: <strong className="text-slate-700">{formatDate(contract.contract_date)}</strong>
                </span>
                <span className="text-xs text-slate-500">
                  Tarif:{' '}
                  <strong className="text-slate-700">
                    {contract.tariff_name} ({contract.months_snapshot} oy, +
                    {formatNumber(contract.markup_percentage_snapshot)}%)
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openContractPrint}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Shartnoma (A4)</span>
                </button>
                {contract.status === 'ACTIVE' && canAcceptPayment && (
                  <button
                    type="button"
                    onClick={() => setPayModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>To&apos;lov qabul qilish</span>
                  </button>
                )}
                {contract.status === 'ACTIVE' && canCancel && (
                  <button
                    type="button"
                    onClick={() => setCancelModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>Bekor qilish</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick print receipt banner right after accepting payment */}
            {recentPayments && recentPayments.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>To&apos;lov qabul qilindi!</strong> Mijozga kvitansiya chop etishingiz
                    mumkin.
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openReceiptPrint(recentPayments)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>Kvitansiya chop etish</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecentPayments(null)}
                    className="rounded p-1 text-emerald-700 hover:bg-emerald-100"
                    aria-label="Yopish"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Overdue notice (explicitly noting zero penalty) */}
            {contract.status === 'ACTIVE' && contract.is_overdue && (
              <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <div>
                  <strong>
                    To&apos;lov {contract.overdue_days} kunga kechikkan — kechikkan qarz:{' '}
                    {formatMoney(contract.overdue_amount)}.
                  </strong>{' '}
                  Shartnoma summasi o&apos;zgarmaydi (penya/jarima hisoblanmaydi).
                </div>
              </div>
            )}

            {/* Cancel reason banner */}
            {contract.status === 'CANCELLED' && (
              <div className="rounded-md border border-slate-300 bg-slate-100 px-3.5 py-2.5 text-xs text-slate-800 space-y-0.5">
                <div className="font-semibold">
                  Bekor qilingan: {formatDateTime(contract.cancelled_at)}{' '}
                  {contract.cancelled_by_name ? `(${contract.cancelled_by_name})` : ''}
                </div>
                {contract.cancel_reason && <div>Sabab: {contract.cancel_reason}</div>}
              </div>
            )}

            {/* Customer, Guarantor & Branch Info */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-slate-500 uppercase text-[11px]">
                  <User className="h-3.5 w-3.5" />
                  <span>Mijoz</span>
                </div>
                <div className="text-sm font-semibold text-slate-900">
                  {contract.customer_name}
                </div>
                <div className="font-mono text-slate-600">{contract.customer_phone}</div>
                <div className="text-slate-600">
                  Pasport:{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {contract.customer_passport || '—'}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-slate-500 uppercase text-[11px]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Kafil</span>
                </div>
                {contract.guarantor_name || contract.guarantor_phone ? (
                  <>
                    <div className="text-sm font-semibold text-slate-900">
                      {contract.guarantor_name || '—'}
                    </div>
                    <div className="font-mono text-slate-600">
                      {contract.guarantor_phone || '—'}
                    </div>
                  </>
                ) : (
                  <div className="text-slate-400">Kiritilmagan</div>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-slate-500 uppercase text-[11px]">
                  <FileText className="h-3.5 w-3.5" />
                  <span>Filial va Mas&apos;ul</span>
                </div>
                <div className="font-medium text-slate-900">
                  {contract.branch_name} — {contract.warehouse_name}
                </div>
                <div className="text-slate-600">
                  Tuzdi: <span className="font-medium">{contract.created_by_name || '—'}</span>
                </div>
                <div className="text-slate-500">{formatDateTime(contract.created_at)}</div>
              </div>
            </div>

            {/* Financial Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Asosiy naqd</div>
                <div className="text-xs font-semibold text-slate-900 mt-0.5">
                  {formatMoney(contract.base_cash_amount)}
                </div>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">
                  Ustama (+{formatNumber(contract.markup_percentage_snapshot)}%)
                </div>
                <div className="text-xs font-semibold text-indigo-700 mt-0.5">
                  {formatMoney(contract.markup_amount)}
                </div>
              </div>
              <div className="rounded-md border border-blue-200 bg-blue-50/70 p-2.5">
                <div className="text-[11px] text-blue-700">Jami summa</div>
                <div className="text-xs font-bold text-blue-900 mt-0.5">
                  {formatMoney(contract.total_amount)}
                </div>
              </div>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Boshlang&apos;ich</div>
                <div className="text-xs font-semibold text-slate-900 mt-0.5">
                  {formatMoney(contract.down_payment)}
                </div>
              </div>
              <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-2.5">
                <div className="text-[11px] text-emerald-700">Jami to&apos;langan</div>
                <div className="text-xs font-bold text-emerald-800 mt-0.5">
                  {formatMoney(contract.paid_amount)}
                </div>
              </div>
              <div className="rounded-md border border-amber-200 bg-amber-50/70 p-2.5">
                <div className="text-[11px] text-amber-800">Qolgan qarz</div>
                <div className="text-xs font-bold text-amber-900 mt-0.5">
                  {formatMoney(contract.remaining_amount)}
                </div>
              </div>
            </div>

            {contract.total_cost !== undefined && (
              <div className="flex items-center justify-end text-xs text-slate-500">
                Tan narxi (snapshot):{' '}
                <strong className="ml-1 text-slate-700">
                  {formatMoney(contract.total_cost)}
                </strong>
              </div>
            )}

            {contract.note && (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <span className="font-semibold">Izoh:</span> {contract.note}
              </div>
            )}

            {/* Products & IMEIs */}
            <div className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <Package className="h-3.5 w-3.5" />
                <span>Mahsulotlar va IMEI lar ({contract.items?.length || 0})</span>
              </h4>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Mahsulot</th>
                      <th className="px-3 py-2 text-right">Miqdor</th>
                      <th className="px-3 py-2 text-right">Naqd narxi</th>
                      <th className="px-3 py-2 text-right">Jami (naqd)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {contract.items?.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">{item.product_name}</div>
                          {item.product_sku && (
                            <div className="font-mono text-[11px] text-slate-500">
                              {item.product_sku}
                            </div>
                          )}
                          {item.item_serials?.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {item.item_serials.map((sn) => (
                                <span
                                  key={sn.id}
                                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                    sn.is_returned
                                      ? 'bg-slate-100 text-slate-500 line-through'
                                      : 'bg-blue-50 text-blue-800 border border-blue-200'
                                  }`}
                                >
                                  {sn.serial_number}
                                  {sn.is_returned && <span>(qaytarilgan)</span>}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700 whitespace-nowrap">
                          {formatNumber(item.quantity)} {item.unit_short_name}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700 whitespace-nowrap">
                          {formatMoney(item.unit_cash_price)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                          {formatMoney(item.line_cash_total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payment Schedule Table (NO PENALTY COLUMN) */}
            <div className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <Calendar className="h-3.5 w-3.5" />
                <span>To&apos;lov grafigi ({contract.schedules?.length || 0} oy)</span>
              </h4>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Oy</th>
                      <th className="px-3 py-2">Sana</th>
                      <th className="px-3 py-2 text-right">Reja</th>
                      <th className="px-3 py-2 text-right">To&apos;langan</th>
                      <th className="px-3 py-2 text-right">Qoldiq</th>
                      <th className="px-3 py-2">Holat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {contract.schedules?.map((sched) => {
                      const sMeta = SCHEDULE_STATUS_META[sched.status] || {
                        label: sched.status_display || sched.status,
                        className: 'border-slate-200 bg-slate-50 text-slate-700',
                      };
                      const rowOverdue = Boolean(sched.is_overdue);
                      return (
                        <tr
                          key={sched.id}
                          className={rowOverdue ? 'bg-red-50/70' : undefined}
                        >
                          <td className="px-3 py-2 font-semibold text-slate-800">
                            {sched.installment_number}-oy
                          </td>
                          <td
                            className={`px-3 py-2 whitespace-nowrap ${
                              rowOverdue ? 'font-semibold text-red-700' : 'text-slate-700'
                            }`}
                          >
                            {formatDate(sched.due_date)}
                          </td>
                          <td className="px-3 py-2 text-right font-medium text-slate-900 whitespace-nowrap">
                            {formatMoney(sched.planned_amount)}
                          </td>
                          <td className="px-3 py-2 text-right text-emerald-700 font-medium whitespace-nowrap">
                            {formatMoney(sched.paid_amount)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${
                              rowOverdue ? 'text-red-700' : 'text-slate-900'
                            }`}
                          >
                            {formatMoney(sched.remaining_amount)}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${sMeta.className}`}
                              >
                                {sMeta.label}
                              </span>
                              {rowOverdue && (
                                <span className="inline-flex rounded-full border border-red-300 bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                                  {sched.overdue_days} kun kechikkan
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payment History */}
            <div className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <CreditCard className="h-3.5 w-3.5" />
                <span>To&apos;lovlar tarixi ({contract.payments?.length || 0})</span>
              </h4>
              {!contract.payments?.length ? (
                <div className="rounded-md border border-dashed border-slate-200 py-5 text-center text-xs text-slate-400">
                  Hozircha to&apos;lovlar mavjud emas.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Sana</th>
                        <th className="px-3 py-2">Turi</th>
                        <th className="px-3 py-2">Usul</th>
                        <th className="px-3 py-2 text-right">Summa</th>
                        <th className="px-3 py-2">Taqsimot / Izoh</th>
                        <th className="px-3 py-2">Qabul qildi</th>
                        <th className="px-3 py-2 text-right">Kvitansiya</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {contract.payments.map((p) => {
                        const kMeta = PAYMENT_KIND_META[p.kind] || {
                          label: p.kind_display || p.kind,
                          className: 'border-slate-200 bg-slate-50 text-slate-700',
                        };
                        return (
                          <tr key={p.id}>
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                              {formatDateTime(p.created_at)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${kMeta.className}`}
                              >
                                {kMeta.label}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                              {PAYMENT_METHOD_LABEL[p.method] || p.method_display}
                              {p.reference && (
                                <span className="ml-1 font-mono text-[10px] text-slate-500">
                                  ({p.reference})
                                </span>
                              )}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold whitespace-nowrap ${
                                p.kind === 'REFUND' ? 'text-red-700' : 'text-emerald-700'
                              }`}
                            >
                              {p.kind === 'REFUND' ? '-' : '+'}
                              {formatMoney(p.amount)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {p.allocations?.length > 0 && (
                                <div className="flex flex-wrap gap-1 mb-0.5">
                                  {p.allocations.map((a) => (
                                    <span
                                      key={a.id}
                                      className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700"
                                    >
                                      {a.installment_number}-oy: {formatMoney(a.amount)}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {p.note && <div className="text-[11px]">{p.note}</div>}
                            </td>
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                              {p.created_by_name || '—'}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openReceiptPrint(p)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                title="To'lov kvitansiyasini chop etish"
                              >
                                <Printer className="h-3 w-3" />
                                <span>Kvitansiya</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <AcceptPaymentModal
        isOpen={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        contract={contract}
        onSuccess={handleActionSuccess}
      />

      <CancelContractModal
        isOpen={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        contract={contract}
        onSuccess={handleActionSuccess}
      />

      <PrintPreviewModal
        isOpen={printContractOpen && Boolean(contract)}
        onClose={() => setPrintContractOpen(false)}
        title={
          contract
            ? `Nasiya shartnomasi — ${contract.contract_number}`
            : 'Nasiya shartnomasi'
        }
        defaultPageSize="A4"
        allowDuplicate={true}
        renderBodyHtml={({ copyNumber, totalCopies }) =>
          buildContractPrintHtml(contract, company, {
            copyNumber,
            totalCopies,
          })
        }
      />

      <PrintPreviewModal
        isOpen={Boolean(printReceiptPayments) && Boolean(contract)}
        onClose={() => setPrintReceiptPayments(null)}
        title={
          contract
            ? `To‘lov kvitansiyasi — ${contract.contract_number}`
            : 'To‘lov kvitansiyasi'
        }
        defaultPageSize="80mm"
        renderBodyHtml={() =>
          buildPaymentReceiptHtml(contract, printReceiptPayments, company)
        }
      />
    </>
  );
}
