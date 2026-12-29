/**
 * HTML maxsus belgilarini xavfsiz escape qilish (HTML injection oldini olish).
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Satr tashlashlarini <br /> ga aylantirib escape qiladi.
 */
export function escapeHtmlWithBreaks(value) {
  return escapeHtml(value).replace(/\r?\n/g, '<br />');
}

function getPageConfig(pageSize) {
  if (pageSize === '58mm') {
    return {
      atPage: 'size: 58mm auto; margin: 2mm;',
      screenWidth: '58mm',
      screenPadding: '2.5mm',
      fontSize: '10px',
      lineHeight: '1.32',
      isThermal: true,
    };
  }
  if (pageSize === 'A4') {
    return {
      atPage: 'size: A4 portrait; margin: 12mm;',
      screenWidth: '210mm',
      screenPadding: '12mm',
      fontSize: '11px',
      lineHeight: '1.4',
      isThermal: false,
    };
  }
  return {
    atPage: 'size: 80mm auto; margin: 3mm;',
    screenWidth: '80mm',
    screenPadding: '3.5mm',
    fontSize: '11.5px',
    lineHeight: '1.35',
    isThermal: true,
  };
}

/**
 * Chop etish va Print Preview uchun to'liq mustaqil HTML hujjat yaratadi.
 * Tizim dark-mode bo'lsa ham har doim oq fon (#ffffff) va qora matn (#000000).
 */
export function buildPrintableHtml({ title = 'Hujjat', bodyHtml = '', pageSize = '80mm' }) {
  const cfg = getPageConfig(pageSize);
  const safeTitle = escapeHtml(title);

  const baseCss = `
    @page {
      ${cfg.atPage}
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff !important;
      color: #000000 !important;
      color-scheme: light !important;
      font-family: Arial, "Liberation Sans", "DejaVu Sans", system-ui, -apple-system, sans-serif;
      font-size: ${cfg.fontSize};
      line-height: ${cfg.lineHeight};
    }
    @media screen {
      body {
        width: ${cfg.screenWidth};
        min-height: ${cfg.isThermal ? 'auto' : '297mm'};
        margin: 0 auto;
        padding: ${cfg.screenPadding};
        background: #ffffff !important;
        color: #000000 !important;
      }
    }
    @media print {
      body {
        width: 100%;
        margin: 0;
        padding: 0;
        background: #ffffff !important;
        color: #000000 !important;
      }
    }

    /* Shared helpers */
    .text-center { text-align: center; }
    .text-right { text-align: right; }
    .text-left { text-align: left; }
    .font-bold { font-weight: 700; }
    .font-semibold { font-weight: 600; }
    .mono { font-family: "Courier New", "DejaVu Sans Mono", ui-monospace, monospace; }
    .small { font-size: 0.88em; }
    .xs { font-size: 0.8em; }
    .mt-1 { margin-top: 4px; }
    .mt-2 { margin-top: 8px; }
    .mt-3 { margin-top: 12px; }
    .mb-1 { margin-bottom: 4px; }
    .mb-2 { margin-bottom: 8px; }
    .avoid-break {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .page-break {
      page-break-before: always;
      break-before: page;
    }

    /* Thermal Receipt Styles */
    .receipt-header-title {
      font-size: ${pageSize === '58mm' ? '13.5px' : '15.5px'};
      font-weight: 700;
      letter-spacing: 0.2px;
      margin-bottom: 2px;
      word-break: break-word;
    }
    .receipt-doc-title {
      font-size: ${pageSize === '58mm' ? '12px' : '13.5px'};
      font-weight: 700;
      text-transform: uppercase;
      margin-top: 4px;
      letter-spacing: 0.4px;
    }
    .receipt-divider {
      border: 0;
      border-top: 1px dashed #000000;
      margin: 6px 0;
    }
    .receipt-divider-solid {
      border: 0;
      border-top: 1.5px solid #000000;
      margin: 6px 0;
    }
    .receipt-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      margin: 2px 0;
    }
    .receipt-row-label {
      flex: 0 1 auto;
    }
    .receipt-row-value {
      flex: 0 0 auto;
      text-align: right;
      word-break: break-word;
    }
    .receipt-item {
      margin: 4px 0;
      padding-bottom: 3px;
      border-bottom: 1px dotted #888888;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .receipt-item:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }
    .receipt-item-name {
      font-weight: 600;
      word-break: break-word;
    }
    .receipt-item-calc {
      display: flex;
      justify-content: space-between;
      gap: 4px;
      margin-top: 1px;
    }
    .receipt-imei {
      font-family: "Courier New", "DejaVu Sans Mono", monospace;
      font-size: 0.85em;
      margin-top: 1px;
      padding-left: 4px;
      word-break: break-all;
    }
    .receipt-total-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 6px;
      font-size: ${pageSize === '58mm' ? '12.5px' : '14px'};
      font-weight: 700;
      margin: 4px 0;
    }
    .receipt-stamp {
      border: 1.5px solid #000000;
      padding: 3px 5px;
      text-align: center;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin: 5px 0;
    }
    .receipt-footer {
      text-align: center;
      margin-top: 6px;
      font-size: 0.92em;
      word-break: break-word;
    }

    /* A4 Contract Styles */
    .contract-doc {
      color: #000000;
      background: #ffffff;
    }
    .contract-copy-tag {
      text-align: right;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin-bottom: 4px;
    }
    .contract-cancelled-banner {
      border: 2px solid #000000;
      padding: 6px 10px;
      text-align: center;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 1px;
      text-transform: uppercase;
      margin-bottom: 10px;
    }
    .contract-title {
      text-align: center;
      font-size: 14.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      margin: 0 0 6px 0;
    }
    .contract-meta-bar {
      display: flex;
      justify-content: space-between;
      font-size: 11px;
      border-bottom: 1.5px solid #000000;
      padding-bottom: 5px;
      margin-bottom: 10px;
    }
    .contract-section-title {
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      margin: 10px 0 5px 0;
      letter-spacing: 0.2px;
    }
    table.doc-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      font-size: 10.5px;
    }
    table.doc-table th,
    table.doc-table td {
      border: 1px solid #000000;
      padding: 4px 6px;
      vertical-align: top;
      text-align: left;
      word-break: break-word;
    }
    table.doc-table th {
      background: #f2f2f2 !important;
      font-weight: 700;
    }
    table.doc-table th.num,
    table.doc-table td.num {
      text-align: right;
      white-space: nowrap;
    }
    table.doc-table th.center,
    table.doc-table td.center {
      text-align: center;
      white-space: nowrap;
    }
    table.doc-table tfoot td {
      background: #f2f2f2 !important;
      font-weight: 700;
    }
    .party-line {
      margin: 2px 0;
    }
    .party-label {
      font-weight: 700;
    }
    .summary-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      font-size: 11px;
    }
    .summary-table td {
      border: 1px solid #000000;
      padding: 4px 8px;
    }
    .summary-table tr.highlight td {
      background: #f2f2f2 !important;
      font-weight: 700;
    }
    .terms-box {
      border: 1px solid #000000;
      padding: 7px 9px;
      font-size: 10px;
      line-height: 1.45;
      margin-bottom: 12px;
    }
    .signatures-grid {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      margin-top: 14px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .signature-box {
      flex: 1 1 0;
      border: 1px solid #000000;
      padding: 8px 10px;
      min-height: 92px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .signature-role {
      font-weight: 700;
      font-size: 10.5px;
      text-transform: uppercase;
      margin-bottom: 3px;
    }
    .signature-name {
      font-size: 10px;
      margin-bottom: 18px;
    }
    .signature-line {
      border-top: 1px solid #000000;
      padding-top: 2px;
      font-size: 9px;
      display: flex;
      justify-content: space-between;
    }
  `;

  return `<!DOCTYPE html>
<html lang="uz">
<head>
  <meta charset="UTF-8" />
  <meta name="color-scheme" content="light" />
  <title>${safeTitle}</title>
  <style>${baseCss}</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

/**
 * Yashirin <iframe> orqali HTML hujjatni brauzer chop etish oynasiga yuboradi
 * va yakunlangach iframe ni DOM dan tozalaydi.
 */
export function printHtmlDocument({ title = 'Hujjat', bodyHtml = '', pageSize = '80mm' }) {
  const fullHtml = buildPrintableHtml({ title, bodyHtml, pageSize });

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    try {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    } catch {
      // ignore cleanup errors
    }
  };

  const fallbackTimer = window.setTimeout(cleanup, 60000);

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc) {
    window.clearTimeout(fallbackTimer);
    cleanup();
    return;
  }

  iframeDoc.open();
  iframeDoc.write(fullHtml);
  iframeDoc.close();

  const win = iframe.contentWindow;
  if (!win) {
    window.clearTimeout(fallbackTimer);
    cleanup();
    return;
  }

  const handleAfterPrint = () => {
    window.clearTimeout(fallbackTimer);
    window.setTimeout(cleanup, 250);
  };

  try {
    win.addEventListener('afterprint', handleAfterPrint, { once: true });
  } catch {
    // ignore if browser doesn't support afterprint on iframe
  }

  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } catch {
      window.clearTimeout(fallbackTimer);
      cleanup();
    }
  }, 80);
}
