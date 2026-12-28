import apiClient from './client';

async function fetchAllPages(url, params = {}) {
  const results = [];
  let page = 1;
  while (page <= 50) {
    const { data } = await apiClient.get(url, { params: { ...params, page } });
    if (Array.isArray(data)) {
      return data;
    }
    if (Array.isArray(data?.results)) {
      results.push(...data.results);
    }
    if (!data?.next) break;
    page += 1;
  }
  return results;
}

// Company & Receipt Settings
export async function getCompanySettings() {
  const { data } = await apiClient.get('/settings/company/');
  return data;
}

export async function updateCompanySettings(payload) {
  const { data } = await apiClient.patch('/settings/company/', payload);
  return data;
}

// Branches
export const getSettingsBranches = (params = {}) =>
  fetchAllPages('/inventory/branches/', { include_inactive: 'true', ...params });

export async function createBranch(payload) {
  const { data } = await apiClient.post('/inventory/branches/', payload);
  return data;
}

export async function updateBranch(id, payload) {
  const { data } = await apiClient.patch(`/inventory/branches/${id}/`, payload);
  return data;
}

// Warehouses
export const getSettingsWarehouses = (params = {}) =>
  fetchAllPages('/inventory/warehouses/', { include_inactive: 'true', ...params });

export async function createWarehouse(payload) {
  const { data } = await apiClient.post('/inventory/warehouses/', payload);
  return data;
}

export async function updateWarehouse(id, payload) {
  const { data } = await apiClient.patch(`/inventory/warehouses/${id}/`, payload);
  return data;
}

// Units of Measure
export const getSettingsUnits = (params = {}) =>
  fetchAllPages('/inventory/units/', { include_inactive: 'true', ...params });

export async function createUnit(payload) {
  const { data } = await apiClient.post('/inventory/units/', payload);
  return data;
}

export async function updateUnit(id, payload) {
  const { data } = await apiClient.patch(`/inventory/units/${id}/`, payload);
  return data;
}

// Categories
export const getSettingsCategories = (params = {}) =>
  fetchAllPages('/inventory/categories/', { include_inactive: 'true', ...params });

export async function createCategory(payload) {
  const { data } = await apiClient.post('/inventory/categories/', payload);
  return data;
}

export async function updateCategory(id, payload) {
  const { data } = await apiClient.patch(`/inventory/categories/${id}/`, payload);
  return data;
}
