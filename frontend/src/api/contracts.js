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

export async function getContracts(params = {}) {
  const { data } = await apiClient.get('/contracts/', { params });
  return normalizePaginated(data);
}

export async function getContractsSummary() {
  const { data } = await apiClient.get('/contracts/summary/');
  return data;
}

export async function getContract(id) {
  const { data } = await apiClient.get(`/contracts/${id}/`);
  return data;
}

export async function createContract(payload) {
  const { data } = await apiClient.post('/contracts/', payload);
  return data;
}

export async function acceptContractPayment(id, payload) {
  const { data } = await apiClient.post(`/contracts/${id}/pay/`, payload);
  return data;
}

export async function cancelContract(id, payload) {
  const { data } = await apiClient.post(`/contracts/${id}/cancel/`, payload);
  return data;
}

export async function getInstallmentTariffs(params = {}) {
  const { data } = await apiClient.get('/contracts/tariffs/', { params });
  return normalizePaginated(data);
}

export async function createInstallmentTariff(payload) {
  const { data } = await apiClient.post('/contracts/tariffs/', payload);
  return data;
}

export async function updateInstallmentTariff(id, payload) {
  const { data } = await apiClient.patch(`/contracts/tariffs/${id}/`, payload);
  return data;
}

export async function getContractWarehouses() {
  const { data } = await apiClient.get('/contracts/warehouses/');
  return Array.isArray(data) ? data : data?.results ?? [];
}

export async function getContractProducts(params = {}) {
  const { data } = await apiClient.get('/contracts/products/', { params });
  return Array.isArray(data) ? data : data?.results ?? [];
}

export async function getContractSerials(params = {}) {
  const { data } = await apiClient.get('/contracts/serials/', { params });
  return Array.isArray(data) ? data : data?.results ?? [];
}
