import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Printer, RotateCcw, XCircle } from 'lucide-react';
import Modal from '../../../components/Modal';
import PrintPreviewModal from '../../../components/print/PrintPreviewModal';
import { buildCashReceiptHtml } from '../../../components/print/CashReceiptTemplate';
import { getCashSale } from '../../../api/sales';
import { useAuth } from '../../../context/AuthContext';
import { useCompany } from '../../../context/CompanyContext';
import { useToast } from '../../../context/ToastContext';
import {
  formatDateTime,
  formatMoney,
  formatNumber,
  parseApiError,
} from '../../../utils/format';
import { SALE_STATUS_META } from './salesConstants';

export default function SaleDetailModal({
  isOpen,
  onClose,
  saleId,
  onApprove,
  onReject,
  onOpenReturn,
}) {
  const toast = useToast();
  const { hasPermission } = useAuth();
  const { company, refreshCompany } = useCompany();
  const canApproveDiscount = hasPermission('sales.approve_discount');
  const canRefund = hasPermission('sales.refund');

  const [sale, setSale] = useState(null);
  const [loading, setLoading] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);

  useEffect(() => {
    if (!isOpen || !saleId) return;
    let active = true;
    setLoading(true);
    getCashSale(saleId)
      .then((detail) => {
        if (active) setSale(detail);
      })
      .catch((err) => {
        if (active) toast.error(parseApiError(err, 'Savdo tafsilotlarini yuklashda xatolik'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, saleId, toast]);

  const statusMeta = sale
    ? SALE_STATUS_META[sale.status] || {
        label: sale.status_display || sale.status,
        className: 'border-slate-200 bg-slate-100 text-slate-700',
      }
    : null;

  const hasCostVisibility = sale && sale.total_cost !== undefined;
  const canPrintReceipt =
    sale && ['COMPLETED', 'PARTIALLY_RETURNED', 'RETURNED'].includes(sale.status);

  return (
    <>
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={sale ? `Savdo tafsilotlari — ${sale.sale_number}` : 'Savdo tafsilotlari'}
      maxWidth="max-w-3xl"
    >
      {loading || !sale ? (
        <div className="py-10 text-center text-sm text-slate-500">Yuklanmoqda...</div>
      ) : (
        <div className="space-y-4 text-sm">
          {/* Meta summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <div>
              <div className="text-slate-500">Holat</div>
              <div className="mt-1">
                <span
                  className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                >
                  {statusMeta.label}
                </span>
              </div>
            </div>
            <div>
              <div className="text-slate-500">Filial / Ombor</div>
              <div className="mt-1 font-medium text-slate-900">
                {sale.branch_name} — {sale.warehouse_name}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Mijoz</div>
              <div className="mt-1 font-medium text-slate-900">
                {sale.customer_name}
                {sale.customer_is_blacklisted && (
                  <span className="ml-1.5 inline-flex items-center rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    Qora ro&apos;yxat
                  </span>
                )}
              </div>
              {sale.customer_phone && (
                <div className="font-mono text-[11px] text-slate-500">
                  {sale.customer_phone}
                </div>
              )}
            </div>
            <div>
              <div className="text-slate-500">Sotuvchi / Sana</div>
              <div className="mt-1 font-medium text-slate-900">{sale.created_by_name}</div>
              <div className="text-[11px] text-slate-500">
                {formatDateTime(sale.created_at)}
              </div>
            </div>
          </div>

          {/* Discount / Rejection banner */}
          {Number(sale.discount_amount) > 0 && (
            <div
              className={`rounded-md border p-3 text-xs ${
                sale.status === 'REJECTED'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : sale.is_below_cost
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  {sale.is_below_cost && <AlertTriangle className="h-4 w-4 text-red-600" />}
                  Chegirma: {formatMoney(sale.discount_amount)}
                  {sale.is_below_cost && ' (Tan narxdan past!)'}
                </span>
                {sale.discount_approved_by_name && (
                  <span>
                    {sale.status === 'REJECTED' ? 'Rad etgan' : 'Tasdiqlagan'}:{' '}
                    {sale.discount_approved_by_name} ({formatDateTime(sale.discount_approved_at)})
                  </span>
                )}
              </div>
              {sale.discount_reason && (
                <div className="mt-1">Chegirma sababi: {sale.discount_reason}</div>
              )}
              {sale.rejection_reason && (
                <div className="mt-1 font-medium text-red-700">
                  Rad etish sababi: {sale.rejection_reason}
                </div>
              )}
            </div>
          )}

          {/* Items table */}
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Mahsulotlar
            </h4>
            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2 text-left">Mahsulot</th>
                    <th className="px-3 py-2 text-right">Miqdor</th>
                    <th className="px-3 py-2 text-right">Narx</th>
                    <th className="px-3 py-2 text-right">Jami</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(sale.items || []).map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{item.product_name}</div>
                        {item.item_serials?.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {item.item_serials.map((s) => (
                              <span
                                key={s.id}
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                  s.is_returned
                                    ? 'border-slate-200 bg-slate-100 text-slate-400 line-through'
                                    : 'border-slate-200 bg-slate-50 text-slate-700'
                                }`}
                              >
                                {s.serial_number}
                                {s.is_returned && ' (qaytarilgan)'}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <div>
                          {formatNumber(item.quantity)} {item.unit_short_name}
                        </div>
                        {Number(item.returned_quantity) > 0 && (
                          <div className="text-[11px] text-indigo-600">
                            Qaytarilgan: {formatNumber(item.returned_quantity)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {formatMoney(item.unit_price)}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap font-semibold text-slate-900">
                        {formatMoney(item.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Totals & Payments */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-md border border-slate-200 p-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                To&apos;lovlar taqsimoti
              </div>
              {sale.payments?.length > 0 ? (
                <ul className="space-y-1.5 text-xs">
                  {sale.payments.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between border-b border-slate-100 pb-1 last:border-0 last:pb-0"
                    >
                      <div>
                        <span className="font-medium text-slate-800">
                          {p.method_display}
                        </span>
                        {p.reference && (
                          <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                            ({p.reference})
                          </span>
                        )}
                      </div>
                      <span className="font-semibold text-slate-900">
                        {formatMoney(p.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-slate-500">To&apos;lov qatorlari yo&apos;q</div>
              )}
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Oraliq summa:</span>
                <span className="font-medium text-slate-900">
                  {formatMoney(sale.subtotal_amount)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Chegirma:</span>
                <span className="font-medium text-amber-700">
                  -{formatMoney(sale.discount_amount)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold">
                <span className="text-slate-900">Jami to&apos;lov:</span>
                <span className="text-blue-700">{formatMoney(sale.total_amount)}</span>
              </div>
              {hasCostVisibility && (
                <>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5">
                    <span className="text-slate-500">Jami tan narx:</span>
                    <span className="font-medium text-slate-700">
                      {formatMoney(sale.total_cost)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Foyda:</span>
                    <span
                      className={`font-semibold ${
                        Number(sale.profit) < 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatMoney(sale.profit)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          {sale.note && (
            <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span className="font-medium">Izoh:</span> {sale.note}
            </div>
          )}

          {/* Returns history */}
          {sale.returns?.length > 0 && (
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Qaytarishlar (Vozvrat) tarixi
              </h4>
              <div className="space-y-1.5">
                {sale.returns.map((ret) => (
                  <div
                    key={ret.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-indigo-900">
                        {formatMoney(ret.refund_amount)}
                      </span>{' '}
                      <span className="text-indigo-700">({ret.refund_method_display})</span>
                      <div className="text-slate-700 mt-0.5">Sabab: {ret.reason}</div>
                    </div>
                    <div className="text-right text-[11px] text-slate-500">
                      <div>{ret.created_by_name}</div>
                      <div>{formatDateTime(ret.created_at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions footer */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
            {sale.status === 'PENDING_DISCOUNT' && canApproveDiscount && (
              <>
                <button
                  type="button"
                  onClick={() => onReject?.(sale)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  <XCircle className="h-4 w-4" />
                  <span>Rad etish</span>
                </button>
                <button
                  type="button"
                  onClick={() => onApprove?.(sale)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Tasdiqlash</span>
                </button>
              </>
            )}

            {(sale.status === 'COMPLETED' || sale.status === 'PARTIALLY_RETURNED') &&
              canRefund && (
                <button
                  type="button"
                  onClick={() => onOpenReturn?.(sale)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Qaytarish (Vozvrat)</span>
                </button>
              )}

            {canPrintReceipt && (
              <button
                type="button"
                onClick={() => {
                  if (!company) refreshCompany();
                  setPrintOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-4 w-4" />
                <span>Chekni chop etish</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Yopish
            </button>
          </div>
        </div>
      )}
    </Modal>

    <PrintPreviewModal
      isOpen={printOpen && Boolean(sale)}
      onClose={() => setPrintOpen(false)}
      title={sale ? `Kassa cheki — ${sale.sale_number}` : 'Kassa cheki'}
      defaultPageSize="80mm"
      renderBodyHtml={() => buildCashReceiptHtml(sale, company)}
    />
    </>
  );
}
