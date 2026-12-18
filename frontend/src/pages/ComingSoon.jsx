import { Link, useParams } from 'react-router-dom';
import { Clock, ArrowLeft } from 'lucide-react';
import { UPCOMING_MENU_ITEMS } from '../layouts/MainLayout';

export default function ComingSoon() {
  const { section } = useParams();
  const item = UPCOMING_MENU_ITEMS.find((m) => m.slug === section);

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center shadow-xs">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Clock className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          {item ? item.label : "Bo'lim"} — Tez kunda
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          Ushbu bo&apos;lim hozirda ishlab chiqilmoqda va keyingi bosqichlarda ishga tushiriladi.
        </p>
        <Link
          to="/inventory"
          className="mt-6 inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Omborlarga qaytish
        </Link>
      </div>
    </div>
  );
}
