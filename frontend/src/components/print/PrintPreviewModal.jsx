import { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { buildPrintableHtml, printHtmlDocument } from '../../utils/printDocument';

/**
 * Yagona Print Preview va Chop etish modali.
 * - Termocheklar ('80mm' / '58mm') uchun qog'oz kengligini almashtirish tugmalari
 * - Shartnoma ('A4') uchun '2 nusxada chop etish' checkboxi (page-break-before: always)
 * - Har doim oq fon (#ffffff), qora matn (#000000) izolyatsiya qilingan iframe preview
 */
export default function PrintPreviewModal({
  isOpen,
  onClose,
  title = 'Chop etish',
  defaultPageSize = '80mm',
  allowDuplicate = false,
  bodyHtml = '',
  renderBodyHtml = null,
}) {
  const isThermal = defaultPageSize === '80mm' || defaultPageSize === '58mm';
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [twoCopies, setTwoCopies] = useState(false);
  const iframeRef = useRef(null);
  const [frameHeight, setFrameHeight] = useState(isThermal ? 520 : 860);

  useEffect(() => {
    if (!isOpen) return;
    setPageSize(defaultPageSize);
    setTwoCopies(false);
  }, [isOpen, defaultPageSize]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, onClose]);

  const finalBodyHtml = useMemo(() => {
    if (!isOpen) return '';
    const totalCopies = allowDuplicate && twoCopies ? 2 : 1;

    if (typeof renderBodyHtml === 'function') {
      if (totalCopies === 2) {
        const first = renderBodyHtml({ pageSize, copyNumber: 1, totalCopies: 2 });
        const second = renderBodyHtml({ pageSize, copyNumber: 2, totalCopies: 2 });
        return `${first}<div class="page-break"></div>${second}`;
      }
      return renderBodyHtml({ pageSize, copyNumber: 1, totalCopies: 1 });
    }

    if (totalCopies === 2) {
      return `${bodyHtml}<div class="page-break"></div>${bodyHtml}`;
    }
    return bodyHtml;
  }, [isOpen, allowDuplicate, twoCopies, renderBodyHtml, bodyHtml, pageSize]);

  const previewHtml = useMemo(() => {
    if (!isOpen) return '';
    return buildPrintableHtml({
      title,
      bodyHtml: finalBodyHtml,
      pageSize,
    });
  }, [isOpen, title, finalBodyHtml, pageSize]);

  const handleIframeLoad = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    const h = Math.max(
      doc.body?.scrollHeight || 0,
      doc.documentElement?.scrollHeight || 0,
      isThermal ? 320 : 820
    );
    setFrameHeight(h + 24);
  };

  const handlePrint = () => {
    printHtmlDocument({
      title,
      bodyHtml: finalBodyHtml,
      pageSize,
    });
  };

  if (!isOpen) return null;

  const previewPaperWidth =
    pageSize === '58mm'
      ? 'w-[240px]'
      : pageSize === '80mm'
        ? 'w-[325px]'
        : 'w-full max-w-[820px]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className={`flex max-h-[94vh] w-full flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl ${
          pageSize === 'A4' ? 'max-w-5xl' : 'max-w-2xl'
        }`}
      >
        {/* Top control bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="h-4 w-4 shrink-0 text-blue-600" />
            <h3 className="truncate text-sm font-semibold text-slate-900">{title}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isThermal && (
              <div
                className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5 text-xs"
                role="group"
                aria-label="Chek kengligi"
              >
                <button
                  type="button"
                  onClick={() => setPageSize('80mm')}
                  className={`rounded px-2.5 py-1 font-semibold transition ${
                    pageSize === '80mm'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  80 mm
                </button>
                <button
                  type="button"
                  onClick={() => setPageSize('58mm')}
                  className={`rounded px-2.5 py-1 font-semibold transition ${
                    pageSize === '58mm'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  58 mm
                </button>
              </div>
            )}

            {allowDuplicate && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 select-none">
                <input
                  type="checkbox"
                  checked={twoCopies}
                  onChange={(e) => setTwoCopies(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>2 nusxada chop etish</span>
              </label>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Chop etish</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              <span>Yopish</span>
            </button>
          </div>
        </div>

        {/* Live isolated white-paper preview */}
        <div className="flex-1 overflow-auto bg-slate-200/80 p-4 sm:p-6">
          <div
            className={`mx-auto rounded-sm bg-white shadow-lg ring-1 ring-slate-300 ${previewPaperWidth}`}
            style={{ backgroundColor: '#ffffff', color: '#000000' }}
          >
            <iframe
              ref={iframeRef}
              title={title}
              srcDoc={previewHtml}
              onLoad={handleIframeLoad}
              style={{
                width: '100%',
                height: `${frameHeight}px`,
                border: 'none',
                display: 'block',
                backgroundColor: '#ffffff',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
