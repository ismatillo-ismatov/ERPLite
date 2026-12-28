import apiClient from './client';

export async function getReportFilters() {
  const { data } = await apiClient.get('/reports/filters/');
  return data;
}

export async function getDashboardData(params = {}) {
  const { data } = await apiClient.get('/reports/dashboard/', { params });
  return data;
}

export async function getPnlReport(params = {}) {
  const { data } = await apiClient.get('/reports/pnl/', { params });
  return data;
}

export async function getDebtorsReport(params = {}) {
  const { data } = await apiClient.get('/reports/debtors/', { params });
  return data;
}

export async function getInventoryValuationReport(params = {}) {
  const { data } = await apiClient.get('/reports/inventory-valuation/', { params });
  return data;
}

export async function getSalesPerformanceReport(params = {}) {
  const { data } = await apiClient.get('/reports/sales-performance/', { params });
  return data;
}

/**
 * JWT token bilan .xlsx faylni blob sifatida yuklab oladi.
 */
export async function downloadReportExcel(endpoint, params = {}, fallbackFilename = 'hisobot.xlsx') {
  const response = await apiClient.get(endpoint, {
    params: { ...params, export: 'xlsx' },
    responseType: 'blob',
  });

  const contentDisposition = response.headers?.['content-disposition'] || '';
  const match = /filename="?([^";\n]+)"?/i.exec(contentDisposition);
  const filename = match ? match[1] : fallbackFilename;

  const blob = new Blob([response.data], {
    type:
      response.headers?.['content-type'] ||
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
