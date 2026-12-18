import apiClient from './client';

/**
 * DRF paginated ro'yxatdan barcha sahifalarni yig'ib olish (dropdownlar uchun).
 */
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

function normalizePaginated(data) {
  if (Array.isArray(data)) {
    return { count: data.length, next: null, previous: null, results: data };
  }
  return {
    count: data?.count ?? 0,
    next: data?.next ?? null,
    previous: data?.previous ?? null,
    results: data?.results ?? [],
  };
}

// Auth
export async function loginRequest(username, password) {
  const { data } = await apiClient.post('/token/', { username, password });
  return data;
}

export async function getCurrentUser() {
  const { data } = await apiClient.get('/accounts/me/');
  return data;
}

// Reference lists (for filters & modals)
export const getAllWarehouses = () => fetchAllPages('/warehouses/');
export const getAllCategories = () => fetchAllPages('/categories/');
export const getAllUnits = () => fetchAllPages('/units/');
export const getAllProducts = () => fetchAllPages('/products/');

// Stocks
export async function getStocks(params = {}) {
  const { data } = await apiClient.get('/stocks/', { params });
  return normalizePaginated(data);
}

// Products
export async function getProducts(params = {}) {
  const { data } = await apiClient.get('/products/', { params });
  return normalizePaginated(data);
}

export async function createProduct(payload) {
  const { data } = await apiClient.post('/products/', payload);
  return data;
}

// Stock Movements
export async function getMovements(params = {}) {
  const { data } = await apiClient.get('/movements/', { params });
  return normalizePaginated(data);
}

export async function createMovement(payload) {
  const { data } = await apiClient.post('/movements/', payload);
  return data;
}

// Serial Numbers (IMEI)
export async function getSerialNumbers(params = {}) {
  const { data } = await apiClient.get('/serial-numbers/', { params });
  return normalizePaginated(data);
}

// Inventory Counts (Sanoq)
export async function getInventoryCounts(params = {}) {
  const { data } = await apiClient.get('/inventory/counts/', { params });
  return normalizePaginated(data);
}

export async function getInventoryCount(id) {
  const { data } = await apiClient.get(`/inventory/counts/${id}/`);
  return data;
}

export async function createInventoryCount(payload) {
  const { data } = await apiClient.post('/inventory/counts/', payload);
  return data;
}

export async function startInventoryCount(id) {
  const { data } = await apiClient.post(`/inventory/counts/${id}/start/`);
  return data;
}

export async function recordCountItem(id, payload) {
  const { data } = await apiClient.post(`/inventory/counts/${id}/record-item/`, payload);
  return data;
}

export async function completeInventoryCount(id) {
  const { data } = await apiClient.post(`/inventory/counts/${id}/complete/`);
  return data;
}

export async function cancelInventoryCount(id) {
  const { data } = await apiClient.post(`/inventory/counts/${id}/cancel/`);
  return data;
}
