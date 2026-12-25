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

export async function getFinanceBranches() {
  const { data } = await apiClient.get('/finance/branches/');
  return Array.isArray(data) ? data : data?.results ?? [];
}

export async function getCashboxes(params = {}) {
  const { data } = await apiClient.get('/finance/cashboxes/', { params });
  return Array.isArray(data) ? data : data?.results ?? [];
}

export async function getCashTransactions(params = {}) {
  const { data } = await apiClient.get('/finance/transactions/', { params });
  return normalizePaginated(data);
}

export async function createManualCashTransaction(payload) {
  const { data } = await apiClient.post('/finance/transactions/manual/', payload);
  return data;
}

export async function getEncashments(params = {}) {
  const { data } = await apiClient.get('/finance/encashments/', { params });
  return normalizePaginated(data);
}

export async function createEncashment(payload) {
  const { data } = await apiClient.post('/finance/encashments/', payload);
  return data;
}

export async function confirmEncashment(id) {
  const { data } = await apiClient.post(`/finance/encashments/${id}/confirm/`);
  return data;
}

export async function rejectEncashment(id, payload) {
  const { data } = await apiClient.post(`/finance/encashments/${id}/reject/`, payload);
  return data;
}

export async function getExpenseCategories(params = {}) {
  const { data } = await apiClient.get('/finance/expense-categories/', { params });
  return normalizePaginated(data);
}

export const getAllExpenseCategories = (params = {}) =>
  fetchAllPages('/finance/expense-categories/', params);

export async function createExpenseCategory(payload) {
  const { data } = await apiClient.post('/finance/expense-categories/', payload);
  return data;
}

export async function updateExpenseCategory(id, payload) {
  const { data } = await apiClient.patch(`/finance/expense-categories/${id}/`, payload);
  return data;
}

export async function getExpenses(params = {}) {
  const { data } = await apiClient.get('/finance/expenses/', { params });
  return normalizePaginated(data);
}

export async function getExpensesSummary(params = {}) {
  const { data } = await apiClient.get('/finance/expenses/summary/', { params });
  return data;
}

export async function createExpense(payload) {
  const { data } = await apiClient.post('/finance/expenses/', payload);
  return data;
}

export async function cancelExpense(id, payload) {
  const { data } = await apiClient.post(`/finance/expenses/${id}/cancel/`, payload);
  return data;
}
