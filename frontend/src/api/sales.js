import apiClient from './client';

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

export async function getCashSales(params = {}) {
  const { data } = await apiClient.get('/sales/cash-sales/', { params });
  return normalizePaginated(data);
}

export async function getCashSale(id) {
  const { data } = await apiClient.get(`/sales/cash-sales/${id}/`);
  return data;
}

export async function createCashSale(payload) {
  const { data } = await apiClient.post('/sales/cash-sales/', payload);
  return data;
}

export async function approveCashSaleDiscount(id, payload = {}) {
  const { data } = await apiClient.post(`/sales/cash-sales/${id}/approve-discount/`, payload);
  return data;
}

export async function rejectCashSaleDiscount(id, payload) {
  const { data } = await apiClient.post(`/sales/cash-sales/${id}/reject-discount/`, payload);
  return data;
}

export async function returnCashSale(id, payload) {
  const { data } = await apiClient.post(`/sales/cash-sales/${id}/return/`, payload);
  return data;
}

export async function getPosWarehouses() {
  const { data } = await apiClient.get('/sales/pos-warehouses/');
  return Array.isArray(data) ? data : data?.results ?? [];
}

export async function getPosProducts(params = {}) {
  const { data } = await apiClient.get('/sales/pos-products/', { params });
  return Array.isArray(data) ? data : data?.results ?? [];
}

export async function getPosSerials(params = {}) {
  const { data } = await apiClient.get('/sales/pos-serials/', { params });
  return Array.isArray(data) ? data : data?.results ?? [];
}
