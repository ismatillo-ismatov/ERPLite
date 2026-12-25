import { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import Modal from '../../../components/Modal';
import { getContractSerials } from '../../../api/contracts';
import { useToast } from '../../../context/ToastContext';
import { parseApiError } from '../../../utils/format';

export default function ContractSerialPickerModal({
  isOpen,
  onClose,
  warehouseId,
  product,
  initialSelectedSerials = [],
  onConfirm,
}) {
  const toast = useToast();
  const [serials, setSerials] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedMap, setSelectedMap] = useState({});

  useEffect(() => {
    if (!isOpen || !warehouseId || !product) return;
    setSearch('');
    const init = {};
    for (const s of initialSelectedSerials) {
      init[s.id] = s;
    }
    setSelectedMap(init);

    let active = true;
    setLoading(true);
    getContractSerials({ warehouse: warehouseId, product: product.product_id })
      .then((list) => {
        if (active) setSerials(list);
      })
      .catch((err) => {
        if (active) {
          toast.error(parseApiError(err, "IMEI ro'yxatini yuklashda xatolik"));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, warehouseId, product, initialSelectedSerials, toast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return serials;
    return serials.filter((sn) => sn.serial_number.toLowerCase().includes(q));
  }, [serials, search]);

  const toggle = (sn) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[sn.id]) {
        delete next[sn.id];
      } else {
        next[sn.id] = sn;
      }
      return next;
    });
  };

  const selectedList = Object.values(selectedMap);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={product ? `IMEI tanlash: ${product.name}` : 'IMEI tanlash'}
      maxWidth="max-w-lg"
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="IMEI / seriya raqami bo'yicha qidirish..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>
            Omborda mavjud: <strong className="text-slate-900">{serials.length}</strong> ta
          </span>
          <span>
            Tanlangan: <strong className="text-blue-700">{selectedList.length}</strong> ta
          </span>
        </div>

        <div className="max-h-72 overflow-y-auto rounded-md border border-slate-200 divide-y divide-slate-100">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-500">Yuklanmoqda...</div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Ushbu omborda sotuvga tayyor IMEI topilmadi.
            </div>
          ) : (
            filtered.map((sn) => {
              const checked = Boolean(selectedMap[sn.id]);
              return (
                <button
                  key={sn.id}
                  type="button"
                  onClick={() => toggle(sn)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                    checked ? 'bg-blue-50 text-blue-900' : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <span className="font-mono font-medium">{sn.serial_number}</span>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded border ${
                      checked
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {checked && <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm?.(selectedList);
              onClose?.();
            }}
            className="rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Tanlash ({selectedList.length})
          </button>
        </div>
      </div>
    </Modal>
  );
}
