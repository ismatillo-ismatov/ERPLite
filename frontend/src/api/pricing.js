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

// Price Types
export async function getPriceTypes(params = {}) {
  const { data } = await apiClient.get('/pricing/price-types/', { params });
  return normalizePaginated(data);
}

export const getAllPriceTypes = (params = {}) =>
  fetchAllPages('/pricing/price-types/', params);

export async function createPriceType(payload) {
  const { data } = await apiClient.post('/pricing/price-types/', payload);
  return data;
}

export async function updatePriceType(id, payload) {
  const { data } = await apiClient.patch(`/pricing/price-types/${id}/`, payload);
  return data;
}

// Markup Categories
export async function getMarkupCategories(params = {}) {
  const { data } = await apiClient.get('/pricing/markup-categories/', { params });
  return normalizePaginated(data);
}

export const getAllMarkupCategories = (params = {}) =>
  fetchAllPages('/pricing/markup-categories/', params);

export async function createMarkupCategory(payload) {
  const { data } = await apiClient.post('/pricing/markup-categories/', payload);
  return data;
}

export async function updateMarkupCategory(id, payload) {
  const { data } = await apiClient.patch(`/pricing/markup-categories/${id}/`, payload);
  return data;
}

// Current Product Prices
export async function getCurrentPrices(params = {}) {
  const { data } = await apiClient.get('/pricing/current/', { params });
  return normalizePaginated(data);
}

// Set Product Price
export async function setProductPrice(payload) {
  const { data } = await apiClient.post('/pricing/set-price/', payload);
  return data;
}

// Product Price History
export async function getPriceHistory(params = {}) {
  const { data } = await apiClient.get('/pricing/history/', { params });
  return normalizePaginated(data);
}
