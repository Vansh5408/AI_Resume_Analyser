import axios from 'axios';
import { getStoredToken, removeStoredToken } from '../utils/storage';

export const AI_REQUEST_TIMEOUT = 65000;

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

const AUTH_NO_REDIRECT_PATHS = ['/auth/login', '/auth/register', '/auth/password'];

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = String(error.config?.url || '');
    const isAuthAttempt = AUTH_NO_REDIRECT_PATHS.some((path) => requestUrl.includes(path));

    if (status === 401 && !isAuthAttempt) {
      const hadToken = Boolean(getStoredToken());
      removeStoredToken();

      // Emit event so AuthContext clears state and ProtectedRoute redirects via React Router
      // without hard-reloading the page or losing toast/UI context.
      if (hadToken) {
        window.dispatchEvent(new CustomEvent('auth:unauthorized'));
      }
    }

    return Promise.reject(error);
  }
);

export function getApiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.code === 'ECONNABORTED') {
    return 'Request timed out. The server may be busy — please try again.';
  }
  if (!err?.response) {
    return 'Unable to reach the server. Check your connection and try again.';
  }
  return err.response?.data?.message || fallback;
}

export default api;
