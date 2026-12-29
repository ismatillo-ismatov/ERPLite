import apiClient from './client';

export async function getAuditLogs(params = {}) {
  const cleaned = {};
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) {
      cleaned[key] = value;
    }
  });
  const { data } = await apiClient.get('/audit/logs/', { params: cleaned });
  return data;
}

export async function getAuditBranches() {
  const results = [];
  let page = 1;
  while (page <= 20) {
    const { data } = await apiClient.get('/inventory/branches/', { params: { page } });
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.results)) {
      results.push(...data.results);
    }
    if (!data?.next) break;
    page += 1;
  }
  return results;
}

export async function getBackups(params = {}) {
  const { data } = await apiClient.get('/audit/backups/', { params });
  return data;
}

export async function createBackup() {
  const { data } = await apiClient.post('/audit/backups/create/');
  return data;
}

/**
 * JWT token bilan .sql.gz backup faylini blob sifatida yuklab oladi.
 */
export async function downloadBackup(id, fallbackFilename = 'erplite_backup.sql.gz') {
  const response = await apiClient.get(`/audit/backups/${id}/download/`, {
    responseType: 'blob',
  });

  const contentDisposition = response.headers?.['content-disposition'] || '';
  const match = /filename="?([^";\n]+)"?/i.exec(contentDisposition);
  const filename = match ? match[1] : fallbackFilename;

  const blob = new Blob([response.data], {
    type: response.headers?.['content-type'] || 'application/gzip',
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
