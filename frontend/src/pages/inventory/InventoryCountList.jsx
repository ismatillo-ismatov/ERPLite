import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Plus, RefreshCw } from 'lucide-react';
import {
  createInventoryCount,
  getAllCategories,
  getAllWarehouses,
  getInventoryCounts,
} from '../../api/inventory';
import { useToast } from '../../context/ToastContext';
import Modal from '../../components/Modal';
import Pagination from '../../components/Pagination';
import { formatDateTime, parseApiError } from '../../utils/format';

export const COUNT_STATUS_META = {
  DRAFT: {
    label: 'Qoralama (DRAFT)',
    cls: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  IN_PROGRESS: {
    label: 'Jarayonda (IN_PROGRESS)',
    cls: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  COMPLETED: {
    label: 'Yakunlangan (COMPLETED)',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  },
  CANCELLED: {
    label: 'Bekor qilingan (CANCELLED)',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
};

export default function InventoryCountList() {
  const toast = useToast();
  const navigate = useNavigate();

  const [countsData, setCountsData] = useState({ count: 0, results: [] });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);

  const [warehouses, setWarehouses] = useState([]);
  const [categories, setCategories] = useState([]);

  const warehouseMap = useMemo(
    () => Object.fromEntries(warehouses.map((w) => [w.id, w])),
    [warehouses]
  );
  const categoryMap = useMemo(
    () => Object.fromEntries(categories.map((c) => [c.id, c])),
    [categories]
  );

  // New count modal
  const [modalOpen, setModalOpen] = useState(false);
  const [warehouse, setWarehouse] = useState('');
  const [category, setCategory] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchCounts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getInventoryCounts({ page });
      setCountsData(data);
    } catch (err) {
      toast.error(parseApiError(err, "Sanoqlar ro'yxatini yuklashda xatolik"));
    } finally {
      setLoading(false);
    }
  }, [page, toast]);

  useEffect(() => {
    fetchCounts();
  }, [fetchCounts]);

  useEffect(() => {
    Promise.all([getAllWarehouses(), getAllCategories()])
      .then(([whs, cats]) => {
        setWarehouses(whs);
        setCategories(cats);
      })
      .catch((err) => {
        toast.error(parseApiError(err, "Ombor va kategoriyalarni yuklashda xatolik"));
      });
  }, [toast]);

  const openCreateModal = () => {
    setWarehouse(warehouses[0] ? String(warehouses[0].id) : '');
    setCategory('');
    setNote('');
    setFormError('');
    setModalOpen(true);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!warehouse) {
      setFormError('Ombor tanlanishi majburiy');
      return;
    }

    const payload = {
      warehouse: Number(warehouse),
      category: category ? Number(category) : null,
      note: note.trim(),
    };

    setSubmitting(true);
    try {
      const created = await createInventoryCount(payload);
      toast.success(`Sanoq #${created.id} yaratildi`);
      setModalOpen(false);
      navigate(`/inventory/counts/${created.id}`);
    } catch (err) {
      const msg = parseApiError(err, 'Sanoq yaratishda xatolik yuz berdi');
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Inventarizatsiya (Sanoqlar)
          </h2>
          <p className="text-xs text-slate-500">
            Ombor qoldiqlarini tekshirish va tuzatish hujjatlari
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchCounts}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Yangilash</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Yangi sanoq ochish</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Ombor</th>
                <th className="px-4 py-3">Kategoriya</th>
                <th className="px-4 py-3">Holati</th>
                <th className="px-4 py-3">Boshlangan vaqt</th>
                <th className="px-4 py-3">Yakunlangan vaqt</th>
                <th className="px-4 py-3 text-right">Amal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : countsData.results.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Hozircha sanoqlar mavjud emas
                  </td>
                </tr>
              ) : (
                countsData.results.map((item) => {
                  const statusMeta = COUNT_STATUS_META[item.status] || {
                    label: item.status,
                    cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                        #{item.id}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {item.warehouse_name ||
                          warehouseMap[item.warehouse]?.name ||
                          `#${item.warehouse}`}
                        {item.note && (
                          <div className="text-xs font-normal text-slate-400 truncate max-w-xs">
                            {item.note}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {item.category
                          ? item.category_name ||
                            categoryMap[item.category]?.name ||
                            `#${item.category}`
                          : 'Barchasi'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-xs font-medium ${statusMeta.cls}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 tabular-nums">
                        {formatDateTime(item.started_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 tabular-nums">
                        {formatDateTime(item.completed_at)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/inventory/counts/${item.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700"
                        >
                          <span>Ochish</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination page={page} count={countsData.count} onPageChange={setPage} />
      </div>

      {/* Create Count Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Yangi sanoq ochish"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Ombor *
            </label>
            <select
              value={warehouse}
              onChange={(e) => setWarehouse(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Omborni tanlang</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Kategoriya (ixtiyoriy)
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Barcha kategoriyalar</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              Bo&apos;sh qoldirilsa, tanlangan ombordagi barcha mahsulotlar sanoqqa kiritiladi.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Izoh
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Masalan: Oylik rejaviy inventarizatsiya"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting ? 'Yaratilmoqda...' : 'Sanoq ochish'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
