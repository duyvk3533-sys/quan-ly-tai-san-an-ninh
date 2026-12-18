import axios from 'axios';
import { clearAuth, getToken } from './auth';

const api = axios.create({
  baseURL: (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, ''),
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = 'Bearer ' + token;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const url = error.config?.url || '';
    if (error.response?.status === 401 && !url.includes('/auth/login')) {
      clearAuth();
    }
    return Promise.reject(error);
  },
);

export function getApiError(error) {
  const data = error.response?.data;
  const details = data?.errors && Object.entries(data.errors)
    .map(([field, message]) => field + ': ' + message).join('; ');
  return [data?.message, details].filter(Boolean).join(' ') ||
    'Không thể kết nối máy chủ. Vui lòng thử lại.';
}

export function apiUrl(path) {
  return api.defaults.baseURL + path.replace(/^\/api(?=\/|$)/, '');
}

export function authedUrl(path, query = '') {
  const base = apiUrl(path);
  const token = getToken();
  const params = new URLSearchParams(query.replace(/^\?/, ''));
  if (token) params.set('token', token);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export default api;
