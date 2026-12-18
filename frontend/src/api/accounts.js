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

// Permissions Catalog
export async function getPermissionsCatalog() {
  const { data } = await apiClient.get('/accounts/permissions/');
  return Array.isArray(data) ? data : [];
}

// Roles CRUD
export async function getRoles(params = {}) {
  const { data } = await apiClient.get('/accounts/roles/', { params });
  return normalizePaginated(data);
}

export async function createRole(payload) {
  const { data } = await apiClient.post('/accounts/roles/', payload);
  return data;
}

export async function updateRole(id, payload) {
  const { data } = await apiClient.patch(`/accounts/roles/${id}/`, payload);
  return data;
}

export async function deleteRole(id) {
  await apiClient.delete(`/accounts/roles/${id}/`);
}

// Users CRUD (no DELETE)
export async function getUsers(params = {}) {
  const { data } = await apiClient.get('/accounts/users/', { params });
  return normalizePaginated(data);
}

export async function createUser(payload) {
  const { data } = await apiClient.post('/accounts/users/', payload);
  return data;
}

export async function updateUser(id, payload) {
  const { data } = await apiClient.patch(`/accounts/users/${id}/`, payload);
  return data;
}

export async function toggleUserActive(id) {
  const { data } = await apiClient.post(`/accounts/users/${id}/toggle-active/`);
  return data;
}

export async function resetUserPassword(id, newPassword) {
  const { data } = await apiClient.post(`/accounts/users/${id}/reset-password/`, {
    new_password: newPassword,
  });
  return data;
}

export async function getUserFormOptions() {
  const { data } = await apiClient.get('/accounts/users/options/');
  return {
    roles: Array.isArray(data?.roles) ? data.roles : [],
    branches: Array.isArray(data?.branches) ? data.branches : [],
  };
}
