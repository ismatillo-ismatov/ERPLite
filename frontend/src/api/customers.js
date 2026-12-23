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

export async function getCustomers(params = {}) {
  const { data } = await apiClient.get('/customers/', { params });
  return normalizePaginated(data);
}

export async function getCustomer(id) {
  const { data } = await apiClient.get(`/customers/${id}/`);
  return data;
}

export async function createCustomer(payload) {
  const { data } = await apiClient.post('/customers/', payload);
  return data;
}

export async function updateCustomer(id, payload) {
  const { data } = await apiClient.patch(`/customers/${id}/`, payload);
  return data;
}

export async function toggleCustomerBlacklist(id, payload) {
  const { data } = await apiClient.post(`/customers/${id}/toggle-blacklist/`, payload);
  return data;
}
