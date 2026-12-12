import axios from 'axios';

const api = axios.create({
  baseURL: (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, ''),
  timeout: 15000,
});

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

export default api;
