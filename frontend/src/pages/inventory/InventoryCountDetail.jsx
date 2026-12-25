import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Barcode,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  RefreshCw,
  Save,
  X,
  XCircle,
} from 'lucide-react';
import {
  cancelInventoryCount,
  completeInventoryCount,
  getAllCategories,
  getAllWarehouses,
  getInventoryCount,
  recordCountItem,
  startInventoryCount,
} from '../../api/inventory';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import Modal from '../../components/Modal';
import FormattedNumberInput from '../../components/FormattedNumberInput';
import { COUNT_STATUS_META } from './InventoryCountList';
import { formatDateTime, formatNumber, parseApiError } from '../../utils/format';

const MATCH_STATUS_META = {
  PENDING: { label: 'Kutilmoqda', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
  MATCHED: { label: 'Mos keldi', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  MISSING: { label: "Yo'qolgan", cls: 'bg-red-50 text-red-700 border-red-200' },
  SURPLUS: { label: 'Ortiqcha', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  SOLD_AFTER_SCAN: {
    label: 'Skanerdan keyin sotilgan',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
  },
};

export default function InventoryCountDetail() {
  const { id } = useParams();
  const { permissions } = useAuth();
  const toast = useToast();
  const canCompleteCount = permissions.includes('inventory.complete_count');

  const [count, setCount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  // Fallback lookup maps
  const [warehouses, setWarehouses] = useState([]);
  const [categories, setCategories] = useState([]);

  // Per-row actual_quantity draft inputs for non-serialized products
  const [qtyInputs, setQtyInputs] = useState({});
  const [savingItemId, setSavingItemId] = useState(null);

  // Expanded serial details in COMPLETED state
  const [expandedItems, setExpandedItems] = useState({});

  // IMEI Scan Modal state
  const [scanItem, setScanItem] = useState(null);
  const [scanInput, setScanInput] = useState('');
  const [scannedList, setScannedList] = useState([]);
  const [scanWarning, setScanWarning] = useState('');
  const [scanError, setScanError] = useState('');
  const [scanSaving, setScanSaving] = useState(false);
  const scanInputRef = useRef(null);

  // Confirmation dialogs
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  const warehouseMap = useMemo(
    () => Object.fromEntries(warehouses.map((w) => [w.id, w])),
    [warehouses]
  );
  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories]
  );

  const syncQtyInputs = (items = []) => {
    const next = {};
    for (const item of items) {
      if (!item.is_serialized) {
        next[item.product] =
          item.actual_quantity !== null && item.actual_quantity !== undefined
            ? String(Number(item.actual_quantity))
            : '';
      }
    }
    setQtyInputs(next);
  };

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getInventoryCount(id);
      setCount(data);
      syncQtyInputs(data.items || []);
    } catch (err) {
      toast.error(parseApiError(err, "Sanoq ma'lumotlarini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  useEffect(() => {
    Promise.all([getAllWarehouses(), getAllCategories()])
      .then(([whs, cats]) => {
        setWarehouses(whs);
        setCategories(cats);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (scanItem && scanInputRef.current) {
      setTimeout(() => scanInputRef.current?.focus(), 50);
    }
  }, [scanItem]);

  const handleStart = async () => {
    setActionLoading(true);
    try {
      const updated = await startInventoryCount(id);
      setCount(updated);
      syncQtyInputs(updated.items || []);
      toast.success('Sanoq boshlandi');
    } catch (err) {
      toast.error(parseApiError(err, 'Sanoqni boshlashda xatolik'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleComplete = async () => {
    setActionLoading(true);
    try {
      const updated = await completeInventoryCount(id);
      setCount(updated);
      syncQtyInputs(updated.items || []);
      setConfirmCompleteOpen(false);
      toast.success('Sanoq muvaffaqiyatli yakunlandi va qoldiqlar yangilandi');
    } catch (err) {
      toast.error(parseApiError(err, 'Sanoqni yakunlashda xatolik'));
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancel = async () => {
    setActionLoading(true);
    try {
      const updated = await cancelInventoryCount(id);
      setCount(updated);
      setConfirmCancelOpen(false);
      toast.warning('Sanoq bekor qilindi');
    } catch (err) {
      toast.error(parseApiError(err, 'Sanoqni bekor qilishda xatolik'));
    } finally {
      setActionLoading(false);
    }
  };

  // Record non-serialized item
  const handleSaveNonSerialized = async (item) => {
    const rawVal = qtyInputs[item.product];
    if (rawVal === '' || rawVal === undefined || rawVal === null) {
      toast.error('Sanalgan miqdorni kiriting');
      return;
    }

    setSavingItemId(item.product);
    try {
      const updatedItem = await recordCountItem(id, {
        product_id: item.product,
        actual_quantity: String(rawVal).trim(),
      });
      setCount((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((it) =>
            it.product === updatedItem.product ? updatedItem : it
          ),
        };
      });
      setQtyInputs((prev) => ({
        ...prev,
        [updatedItem.product]: String(Number(updatedItem.actual_quantity)),
      }));
      toast.success(`${item.product_name}: saqlandi`);
    } catch (err) {
      toast.error(parseApiError(err, 'Saqlashda xatolik'));
    } finally {
      setSavingItemId(null);
    }
  };

  // IMEI Scan Modal handlers
  const openScanModal = (item) => {
    setScanItem(item);
    setScannedList((item.scanned_serials || []).map((s) => s.serial_number));
    setScanInput('');
    setScanWarning('');
    setScanError('');
  };

  const closeScanModal = () => {
    setScanItem(null);
    setScanInput('');
    setScanWarning('');
    setScanError('');
  };

  const addScannedSerials = (rawText) => {
    setScanWarning('');
    setScanError('');
    const parts = rawText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (parts.length === 0) return;

    const existing = new Set(scannedList);
    const added = [];
    const duplicates = [];

    for (const part of parts) {
      if (existing.has(part)) {
        duplicates.push(part);
      } else {
        existing.add(part);
        added.push(part);
      }
    }

    if (added.length > 0) {
      setScannedList((prev) => [...prev, ...added]);
    }
    if (duplicates.length > 0) {
      const warnMsg = `Dublikat IMEI aniqlandi va qo'shilmadi: ${duplicates.join(', ')}`;
      setScanWarning(warnMsg);
      toast.warning(warnMsg);
    }
    setScanInput('');
    scanInputRef.current?.focus();
  };

  const handleScanKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addScannedSerials(scanInput);
    }
  };

  const handleScanPaste = (e) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && /[\n,;]/.test(pasted)) {
      e.preventDefault();
      addScannedSerials(pasted);
    }
  };

  const removeScannedSerial = (sn) => {
    setScannedList((prev) => prev.filter((item) => item !== sn));
    setScanWarning('');
  };

  const handleSaveScannedSerials = async () => {
    if (!scanItem) return;
    setScanError('');

    // Include any pending text in the input box if user forgot to press Enter
    let finalList = scannedList;
    if (scanInput.trim()) {
      const parts = scanInput
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const existing = new Set(scannedList);
      const merged = [...scannedList];
      for (const p of parts) {
        if (!existing.has(p)) {
          existing.add(p);
          merged.push(p);
        }
      }
      finalList = merged;
      setScannedList(merged);
      setScanInput('');
    }

    setScanSaving(true);
    try {
      const updatedItem = await recordCountItem(id, {
        product_id: scanItem.product,
        serial_numbers: finalList,
      });
      setCount((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((it) =>
            it.product === updatedItem.product ? updatedItem : it
          ),
        };
      });
      toast.success(
        `${scanItem.product_name}: ${finalList.length} ta IMEI saqlandi`
      );
      closeScanModal();
    } catch (err) {
      const msg = parseApiError(err, 'IMEI larni saqlashda xatolik');
      setScanError(msg);
      toast.error(msg);
    } finally {
      setScanSaving(false);
    }
  };

  if (loading && !count) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
        Yuklanmoqda...
      </div>
    );
  }

  if (!count) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Sanoq topilmadi.</p>
        <Link
          to="/inventory/counts"
          className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Ro&apos;yxatga qaytish
        </Link>
      </div>
    );
  }

  const statusMeta = COUNT_STATUS_META[count.status] || {
    label: count.status,
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  const items = count.items || [];
  const countedItemsCount = items.filter((it) => it.actual_quantity !== null).length;
  const uncountedItemsCount = items.length - countedItemsCount;
  const isCompleted = count.status === 'COMPLETED';
  const isInProgress = count.status === 'IN_PROGRESS';
  const isDraft = count.status === 'DRAFT';

  const warehouseName =
    count.warehouse_name || warehouseMap[count.warehouse]?.name || `#${count.warehouse}`;
  const categoryName = count.category
    ? count.category_name || categoryMap[count.category]?.name || `#${count.category}`
    : 'Barcha kategoriyalar';

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/inventory/counts"
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Orqaga
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                Sanoq #{count.id}
              </h2>
              <span
                className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${statusMeta.cls}`}
              >
                {statusMeta.label}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchDetail}
            disabled={actionLoading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Yangilash
          </button>

          {isDraft && (
            <>
              <button
                type="button"
                onClick={handleStart}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Sanoqni boshlash
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(true)}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Bekor qilish
              </button>
            </>
          )}

          {isInProgress && (
            <>
              {canCompleteCount && (
                <button
                  type="button"
                  onClick={() => setConfirmCompleteOpen(true)}
                  disabled={actionLoading}
                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Sanoqni yakunlash
                </button>
              )}
              <button
                type="button"
                onClick={() => setConfirmCancelOpen(true)}
                disabled={actionLoading}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Bekor qilish
              </button>
            </>
          )}
        </div>
      </div>

      {/* Metadata Card */}
      <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4 lg:grid-cols-5 text-xs">
        <div>
          <div className="text-slate-500">Ombor</div>
          <div className="mt-0.5 font-semibold text-slate-900">{warehouseName}</div>
        </div>
        <div>
          <div className="text-slate-500">Kategoriya</div>
          <div className="mt-0.5 font-medium text-slate-900">{categoryName}</div>
        </div>
        <div>
          <div className="text-slate-500">Boshlangan vaqt</div>
          <div className="mt-0.5 font-medium text-slate-900 tabular-nums">
            {formatDateTime(count.started_at)}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Yakunlangan vaqt</div>
          <div className="mt-0.5 font-medium text-slate-900 tabular-nums">
            {formatDateTime(count.completed_at)}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Jarayon</div>
          <div className="mt-0.5 font-semibold text-slate-900">
            {countedItemsCount} / {items.length} ta sanaldi
          </div>
        </div>
        {count.note && (
          <div className="col-span-2 sm:col-span-4 lg:col-span-5 border-t border-slate-100 pt-2.5">
            <span className="text-slate-500">Izoh: </span>
            <span className="text-slate-800">{count.note}</span>
          </div>
        )}
      </div>

      {/* Draft Notice */}
      {isDraft && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
          Sanoq qoralama (DRAFT) holatida. <strong>&quot;Sanoqni boshlash&quot;</strong> tugmasini
          bosganingizda ushbu ombordagi joriy qoldiqlar qayd qilinadi va sanoq kiritish
          boshlanadi.
        </div>
      )}

      {/* Items Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Mahsulot</th>
                <th className="px-4 py-3 text-right">Boshlang&apos;ich qoldiq</th>
                <th className="px-4 py-3 text-right">Sanalgan son</th>
                {isCompleted && (
                  <>
                    <th className="px-4 py-3 text-right">Sanoq paytidagi harakat</th>
                    <th className="px-4 py-3 text-right">Kutilgan qoldiq</th>
                    <th className="px-4 py-3 text-right">Farq</th>
                  </>
                )}
                {isInProgress && <th className="px-4 py-3 text-right">Kiritish</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={isCompleted ? 6 : isInProgress ? 4 : 3}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    {isDraft
                      ? 'Sanoq boshlangandan so‘ng mahsulotlar ro‘yxati shakllanadi'
                      : 'Ushbu sanoqda mahsulotlar topilmadi'}
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const diffNum = Number(item.difference) || 0;
                  const deltaNum = Number(item.delta_quantity) || 0;
                  const isCounted = item.actual_quantity !== null;
                  const hasSerialDetails =
                    isCompleted &&
                    item.is_serialized &&
                    item.scanned_serials &&
                    item.scanned_serials.length > 0;
                  const isExpanded = Boolean(expandedItems[item.id]);

                  const diffColorClass =
                    diffNum < 0
                      ? 'text-red-600 font-semibold'
                      : diffNum > 0
                        ? 'text-emerald-600 font-semibold'
                        : 'text-slate-500';

                  return (
                    <Fragment key={item.id}>
                      <tr className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-900">
                              {item.product_name || `#${item.product}`}
                            </span>
                            {item.is_serialized && (
                              <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                IMEI
                              </span>
                            )}
                            {hasSerialDetails && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedItems((prev) => ({
                                    ...prev,
                                    [item.id]: !prev[item.id],
                                  }))
                                }
                                className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                              >
                                <span>IMEI natijalari ({item.scanned_serials.length})</span>
                                {isExpanded ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                          {item.counted_at && (
                            <div className="text-[11px] text-slate-400">
                              Sanalgan vaqt: {formatDateTime(item.counted_at)}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                          {formatNumber(item.system_quantity)}
                        </td>

                        <td className="px-4 py-3 text-right tabular-nums">
                          {isCounted ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              {formatNumber(item.actual_quantity)}
                            </span>
                          ) : (
                            <span className="text-xs text-amber-600">Sanalmagan</span>
                          )}
                        </td>

                        {isCompleted && (
                          <>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                              {deltaNum > 0
                                ? `+${formatNumber(item.delta_quantity)}`
                                : formatNumber(item.delta_quantity)}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                              {formatNumber(item.expected_quantity)}
                            </td>
                            <td className={`px-4 py-3 text-right tabular-nums ${diffColorClass}`}>
                              {diffNum > 0
                                ? `+${formatNumber(item.difference)}`
                                : formatNumber(item.difference)}
                            </td>
                          </>
                        )}

                        {isInProgress && (
                          <td className="px-4 py-3 text-right">
                            {item.is_serialized ? (
                              <button
                                type="button"
                                onClick={() => openScanModal(item)}
                                className="inline-flex items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                              >
                                <Barcode className="h-3.5 w-3.5" />
                                <span>
                                  IMEI skanerlash
                                  {item.scanned_serials?.length
                                    ? ` (${item.scanned_serials.length})`
                                    : ''}
                                </span>
                              </button>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-2">
                                <FormattedNumberInput
                                  allowDecimal={true}
                                  min={0}
                                  value={qtyInputs[item.product] ?? ''}
                                  onChange={(val) =>
                                    setQtyInputs((prev) => ({
                                      ...prev,
                                      [item.product]: val,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveNonSerialized(item);
                                    }
                                  }}
                                  placeholder="Miqdor"
                                  className="w-28 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={savingItemId === item.product}
                                  onClick={() => handleSaveNonSerialized(item)}
                                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                                >
                                  <Save className="h-3.5 w-3.5" />
                                  <span>
                                    {savingItemId === item.product ? '...' : 'Saqlash'}
                                  </span>
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>

                      {hasSerialDetails && isExpanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="flex flex-wrap gap-2">
                              {item.scanned_serials.map((s) => {
                                const meta = MATCH_STATUS_META[s.match_status] || {
                                  label: s.match_status,
                                  cls: 'bg-slate-100 text-slate-700 border-slate-200',
                                };
                                return (
                                  <span
                                    key={s.id}
                                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-xs ${meta.cls}`}
                                  >
                                    <span className="font-mono font-medium">
                                      {s.serial_number}
                                    </span>
                                    <span className="opacity-75">· {meta.label}</span>
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* IMEI Scan Modal */}
      <Modal
        isOpen={Boolean(scanItem)}
        onClose={closeScanModal}
        title={scanItem ? `IMEI skanerlash — ${scanItem.product_name}` : 'IMEI skanerlash'}
        maxWidth="max-w-xl"
      >
        <div className="space-y-4">
          {scanError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}

          {scanWarning && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>{scanWarning}</span>
            </div>
          )}

          <div className="flex items-center justify-between rounded-md bg-slate-50 border border-slate-200 px-3 py-2 text-xs">
            <span className="text-slate-600">
              Boshlang&apos;ich qoldiq:{' '}
              <strong className="text-slate-900">
                {formatNumber(scanItem?.system_quantity)}
              </strong>
            </span>
            <span className="rounded bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
              Skanerlangan jami: {scannedList.length} ta
            </span>
          </div>

          <div className="flex gap-2">
            <input
              ref={scanInputRef}
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={handleScanKeyDown}
              onPaste={handleScanPaste}
              placeholder="IMEI ni skanerlang yoki yozib Enter bosing..."
              className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => addScannedSerials(scanInput)}
              className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Qo&apos;shish
            </button>
          </div>

          <div className="rounded-md border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
              <span>Skanerlangan IMEI ro&apos;yxati</span>
              {scannedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setScannedList([]);
                    setScanWarning('');
                  }}
                  className="text-red-600 hover:underline"
                >
                  Hammasini tozalash
                </button>
              )}
            </div>
            {scannedList.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-400">
                Hali IMEI kiritilmagan. Skanerlang yoki qo&apos;lda kiriting.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {scannedList.map((sn, idx) => (
                  <li
                    key={sn}
                    className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 text-slate-400 tabular-nums">{idx + 1}.</span>
                      <span className="font-mono font-medium text-slate-900">{sn}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeScannedSerial(sn)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`${sn} o'chirish`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={closeScanModal}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              disabled={scanSaving}
              onClick={handleSaveScannedSerials}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {scanSaving ? 'Saqlanmoqda...' : `Saqlash (${scannedList.length})`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Complete Confirmation Modal */}
      {canCompleteCount && (
        <Modal
          isOpen={confirmCompleteOpen}
          onClose={() => setConfirmCompleteOpen(false)}
          title="Sanoqni yakunlashni tasdiqlang"
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              Sanoq <strong>#{count.id}</strong> ni yakunlamoqchimisiz? Yakunlangandan so&apos;ng
              farqlar bo&apos;yicha ombor qoldiqlariga avtomatik tuzatish harakatlari yaratiladi va
              sanoqni qayta tahrirlab bo&apos;lmaydi.
            </p>

            {uncountedItemsCount > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  Diqqat: <strong>{uncountedItemsCount} ta</strong> mahsulot hali sanalmagan.
                  Barcha mahsulotlar sanalmasdan sanoq yakunlanmaydi.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setConfirmCompleteOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Orqaga
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleComplete}
                className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {actionLoading ? 'Yakunlanmoqda...' : 'Ha, yakunlash'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Cancel Confirmation Modal */}
      <Modal
        isOpen={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        title="Sanoqni bekor qilish"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Sanoq <strong>#{count.id}</strong> ni bekor qilmoqchimisiz? Ombor qoldiqlariga
            hech qanday o&apos;zgartirish kiritilmaydi.
          </p>
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setConfirmCancelOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Orqaga
            </button>
            <button
              type="button"
              disabled={actionLoading}
              onClick={handleCancel}
              className="rounded-md bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {actionLoading ? 'Bekor qilinmoqda...' : 'Ha, bekor qilish'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
