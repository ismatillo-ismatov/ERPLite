import { AlertTriangle } from 'lucide-react';
import Modal from '../../../components/Modal';
import { formatMoney } from '../../../utils/format';

export default function BelowCostConfirmModal({
  isOpen,
  onClose,
  info,
  submitting,
  onConfirm,
  confirmLabel = 'Zararga sotishni tasdiqlash',
}) {
  if (!info) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Tan narxdan past savdo — Tasdiqlash"
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-red-300 bg-red-50 p-3.5 text-red-900">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
          <div className="space-y-1.5 text-xs">
            <div className="font-semibold text-sm text-red-800">
              Diqqat! Chegirmadan keyingi summa tan narxdan past
            </div>
            <p className="text-red-700">{info.detail}</p>
            <div className="mt-2 grid grid-cols-2 gap-2 rounded bg-white/80 p-2 border border-red-200">
              <div>
                <div className="text-[11px] text-slate-500">Jami tan narx</div>
                <div className="font-semibold text-slate-900">
                  {formatMoney(info.total_cost)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Sotuv summasi</div>
                <div className="font-semibold text-red-700">
                  {formatMoney(info.total_amount)}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? 'Tasdiqlanmoqda...' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
