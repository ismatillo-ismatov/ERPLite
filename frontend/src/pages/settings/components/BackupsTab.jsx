import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  DatabaseBackup,
  Download,
  HardDrive,
  Loader2,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import { createBackup, downloadBackup, getBackups } from '../../../api/audit';
import Pagination from '../../../components/Pagination';
import { useToast } from '../../../context/ToastContext';
import { formatDateTime, parseApiError } from '../../../utils/format';

function formatFileSize(bytes) {
  const num = Number(bytes || 0);
  if (num <= 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(2)} MB`;
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function BackupsTab() {
  const { showError, showSuccess } = useToast();

  const [records, setRecords] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [retentionDays, setRetentionDays] = useState(30);
  const [lastSuccess, setLastSuccess] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [downloadingId, setDownloadingId] = useState(null);

  const loadBackups = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getBackups({ page });
      setRecords(Array.isArray(data?.results) ? data.results : []);
      setCount(Number(data?.count || 0));
      if (data?.retention_days) {
        setRetentionDays(Number(data.retention_days));
      }
      setLastSuccess(data?.last_successful_backup || null);
    } catch (err) {
      showError(parseApiError(err, "Zaxira nusxalar ro'yxatini yuklab bo'lmadi"));
    } finally {
      setLoading(false);
    }
  }, [page, showError]);

  useEffect(() => {
    loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      const rec = await createBackup();
      showSuccess(
        `Zaxira nusxa yaratildi: ${rec.filename} (${formatFileSize(rec.file_size_bytes)})`
      );
      if (page === 1) {
        await loadBackups();
      } else {
        setPage(1);
      }
    } catch (err) {
      showError(parseApiError(err, "Backup yaratishda xatolik yuz berdi"));
      await loadBackups();
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (rec) => {
    setDownloadingId(rec.id);
    try {
      await downloadBackup(rec.id, rec.filename);
    } catch (err) {
      showError(parseApiError(err, "Backup faylini yuklab olishda xatolik"));
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Status Card */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <HardDrive className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Oxirgi muvaffaqiyatli backup
                </div>
                {lastSuccess ? (
                  <>
                    <div className="mt-0.5 text-sm font-semibold text-slate-900">
                      {formatDateTime(lastSuccess.created_at)}
                    </div>
                    <div className="text-xs text-slate-500">
                      Hajmi: {formatFileSize(lastSuccess.file_size_bytes)}
                    </div>
                  </>
                ) : (
                  <div className="mt-0.5 text-sm font-medium text-slate-600">
                    Hali backup olinmagan
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Avtomatik saqlash muddati
                </div>
                <div className="mt-0.5 text-sm font-semibold text-slate-900">
                  {retentionDays} kun
                </div>
                <div className="text-xs text-slate-500">
                  Eski fayllar avtomatik tozalanadi
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadBackups}
              disabled={loading || creating}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Yangilash
            </button>
            <button
              type="button"
              onClick={handleCreateBackup}
              disabled={creating}
              className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Backup olinmoqda...</span>
                </>
              ) : (
                <>
                  <DatabaseBackup className="h-4 w-4" />
                  <span>Hozir backup olish</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Fayl nomi</th>
                <th className="px-4 py-3">Sana / Vaqt</th>
                <th className="px-4 py-3">Turi</th>
                <th className="px-4 py-3">Hajmi</th>
                <th className="px-4 py-3">Holat</th>
                <th className="px-4 py-3">Yaratdi</th>
                <th className="px-4 py-3 text-right">Yuklab olish</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Yuklanmoqda...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Zaxira nusxalar hali mavjud emas
                  </td>
                </tr>
              ) : (
                records.map((rec) => {
                  const canDownload =
                    rec.is_available && rec.status === 'SUCCESS';
                  const isDownloading = downloadingId === rec.id;

                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-medium text-slate-800">
                          {rec.filename}
                        </div>
                        {rec.status === 'FAILED' && rec.error_message && (
                          <div className="mt-0.5 max-w-md truncate text-[11px] text-red-600">
                            {rec.error_message}
                          </div>
                        )}
                        {rec.status === 'SUCCESS' && !rec.is_available && (
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            Saqlash muddati tugagan (fayl diskdan o&apos;chirilgan)
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        {formatDateTime(rec.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                            rec.trigger_type === 'SCHEDULED'
                              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                              : 'border-slate-200 bg-slate-100 text-slate-700'
                          }`}
                        >
                          {rec.trigger_type_display || rec.trigger_type}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-700">
                        {formatFileSize(rec.file_size_bytes)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {rec.status === 'SUCCESS' ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            Muvaffaqiyatli
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                            <AlertCircle className="h-3 w-3" />
                            Xatolik
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                        {rec.created_by_name || 'Tizim'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={!canDownload || isDownloading}
                          onClick={() => handleDownload(rec)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {isDownloading ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          Yuklab olish
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          count={count}
          pageSize={30}
          onPageChange={setPage}
        />
      </div>

      {/* Cron Reminder */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
        <div className="flex items-start gap-2.5">
          <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <div className="space-y-1">
            <div className="font-semibold text-slate-800">
              Kunlik avtomatik zaxira nusxa (Cron) ulash eslatmasi
            </div>
            <p className="text-slate-600">
              Serverda har kuni soat 02:00 da avtomatik backup olish uchun{' '}
              <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[11px]">
                crontab -e
              </code>{' '}
              ichiga quyidagi qatorni qo&apos;shing:
            </p>
            <pre className="mt-1 overflow-x-auto rounded bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-100">
              0 2 * * * /path/to/ERPLite/scripts/daily_backup.sh
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
