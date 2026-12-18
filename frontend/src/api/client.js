import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:8000/api';

const TOKEN_KEYS = {
  ACCESS: 'erplite_access_token',
  REFRESH: 'erplite_refresh_token',
  USERNAME: 'erplite_username',
  USER: 'erplite_user',
};

export function getAccessToken() {
  return localStorage.getItem(TOKEN_KEYS.ACCESS);
}

export function getRefreshToken() {
  return localStorage.getItem(TOKEN_KEYS.REFRESH);
}

export function getStoredUsername() {
  return localStorage.getItem(TOKEN_KEYS.USERNAME) || '';
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(TOKEN_KEYS.USER);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  if (user) {
    localStorage.setItem(TOKEN_KEYS.USER, JSON.stringify(user));
    if (user.username) {
      localStorage.setItem(TOKEN_KEYS.USERNAME, user.username);
    }
  } else {
    localStorage.removeItem(TOKEN_KEYS.USER);
  }
}

export function setAuthStorage({ access, refresh, username, user }) {
  if (access) localStorage.setItem(TOKEN_KEYS.ACCESS, access);
  if (refresh) localStorage.setItem(TOKEN_KEYS.REFRESH, refresh);
  if (username) localStorage.setItem(TOKEN_KEYS.USERNAME, username);
  if (user) setStoredUser(user);
}

export function clearAuthStorage() {
  localStorage.removeItem(TOKEN_KEYS.ACCESS);
  localStorage.removeItem(TOKEN_KEYS.REFRESH);
  localStorage.removeItem(TOKEN_KEYS.USERNAME);
  localStorage.removeItem(TOKEN_KEYS.USER);
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = getAccessToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let failedQueue = [];

function processQueue(error, token = null) {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
}

function redirectToLogin() {
  clearAuthStorage();
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error?.response?.status;

    const isAuthEndpoint =
      originalRequest?.url?.includes('/token/') ||
      originalRequest?.url?.includes('/refresh/');

    if (status === 401 && !originalRequest?._retry && !isAuthEndpoint) {
      const refresh = getRefreshToken();
      if (!refresh) {
        redirectToLogin();
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((newToken) => {
            originalRequest.headers.Authorization = `Bearer ${newToken}`;
            return apiClient(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const res = await axios.post(`${API_BASE_URL}/refresh/`, { refresh });
        const newAccess = res.data?.access;
        if (!newAccess) {
          throw new Error('Refresh token response missing access token');
        }
        setAuthStorage({ access: newAccess });
        processQueue(null, newAccess);
        originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        redirectToLogin();
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    if (status === 401 && !isAuthEndpoint) {
      redirectToLogin();
    }

    return Promise.reject(error);
  }
);

export default apiClient;
