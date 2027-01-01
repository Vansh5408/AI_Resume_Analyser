import axios from 'axios';
import { getStoredToken, removeStoredToken } from '../utils/storage';

export const AI_REQUEST_TIMEOUT = 65000;

const CONTROL_CHAR_REGEX = /[\u0000-\u001f\u007f]/;
const SCHEME_PREFIX_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function resolveApiBaseUrl(rawValue) {
  const raw = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!raw) return '/api';

  if (CONTROL_CHAR_REGEX.test(raw) || raw.includes('\\') || raw.startsWith('//')) {
    console.error('[api] Invalid VITE_API_URL rejected; falling back to /api.');
    return '/api';
  }

  if (raw.startsWith('/')) {
    return raw.length > 1 ? raw.replace(/\/+$/, '') : raw;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) {
      throw new Error('Credentials are not allowed in VITE_API_URL.');
    }
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttpDev =
      import.meta.env.DEV &&
      parsed.protocol === 'http:' &&
      LOCAL_DEV_HOSTS.has(parsed.hostname.toLowerCase());

    if (!isHttps && !isLocalHttpDev) {
      throw new Error('Disallowed API URL protocol.');
    }
    const normalized = parsed.href.replace(/\/+$/, '');
    if (!parsed.search && !parsed.hash && parsed.pathname === '/') {
      return `${normalized}/api`;
    }
    return normalized;
  } catch {
    console.error('[api] Invalid VITE_API_URL rejected; falling back to /api.');
    return '/api';
  }
}

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_URL);

if (import.meta.env.DEV) {
  console.info('[api] Base URL:', API_BASE_URL);
}

function getExpectedApiOrigin(baseUrl) {
  if (typeof window === 'undefined') return null;
  try {
    return new URL(baseUrl, window.location.origin).origin;
  } catch {
    return null;
  }
}

function getRelativeApiPathname(requestUrl, baseUrl) {
  const raw = String(requestUrl || '').trim();
  if (!raw) return '';
  try {
    const originFallback = typeof window !== 'undefined' ? window.location.origin : 'https://localhost';
    const resolvedBase = new URL(baseUrl, originFallback);
    const baseWithSlash = `${resolvedBase.origin}${resolvedBase.pathname.replace(/\/+$/, '')}/`;
    const isAbsolute = SCHEME_PREFIX_REGEX.test(raw) || raw.startsWith('//');
    const target = !isAbsolute && raw.startsWith('/') ? raw.replace(/^\/+/, '') : raw;
    const resolvedUrl = new URL(target, baseWithSlash);
    if (resolvedUrl.origin !== resolvedBase.origin) {
      return '';
    }
    const basePath = resolvedBase.pathname.replace(/\/+$/, '');
    const fullPath = resolvedUrl.pathname.replace(/\/+$/, '');
    if (basePath) {
      if (fullPath === basePath) return '/';
      if (fullPath.startsWith(`${basePath}/`)) {
        return fullPath.slice(basePath.length) || '/';
      }
      return '';
    }
    return fullPath || '/';
  } catch {
    return '';
  }
}

function isAllowedAuthTarget(requestUrl, baseUrl) {
  const raw = String(requestUrl || '').trim();
  if (!raw || CONTROL_CHAR_REGEX.test(raw) || raw.includes('\\') || raw.startsWith('//')) {
    return false;
  }
  if (!SCHEME_PREFIX_REGEX.test(raw)) {
    return true;
  }
  const expectedOrigin = getExpectedApiOrigin(baseUrl);
  if (!expectedOrigin) return false;
  try {
    const parsed = new URL(raw);
    return parsed.origin === expectedOrigin;
  } catch {
    return false;
  }
}

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: { 'Content-Type': 'application/json' },
});

const AUTH_NO_REDIRECT_PATHS = new Set(['/auth/login', '/auth/register', '/auth/password']);

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  const targetBase = config.baseURL || API_BASE_URL;
  if (token && isAllowedAuthTarget(config.url, targetBase)) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (import.meta.env.DEV && config.url) {
    const method = String(config.method || 'GET').toUpperCase();
    try {
      const originFallback = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
      const combined = api.getUri({ baseURL: targetBase, url: config.url });
      const resolvedTarget = new URL(combined, originFallback);
      console.info(`[api] ${method} ${resolvedTarget.origin}${resolvedTarget.pathname}`);
    } catch {
      // Ignore malformed URL logging in development
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestPath = getRelativeApiPathname(error.config?.url, error.config?.baseURL || API_BASE_URL);
    const isAuthAttempt = AUTH_NO_REDIRECT_PATHS.has(requestPath);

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
    return 'Request timed out. The server may be waking up or busy — please try again.';
  }
  if (!err?.response) {
    return 'Unable to reach the server. Check your connection and try again.';
  }
  if (err.response.status >= 500) {
    return fallback;
  }
  const msg = err.response?.data?.message;
  if (typeof msg === 'string' && msg.trim()) {
    return msg.trim().slice(0, 300);
  }
  switch (err.response.status) {
    case 400:
      return 'Invalid request data (HTTP 400). Please check your inputs and try again.';
    case 403:
      return 'Request blocked by server policy (HTTP 403). Verify CORS / FRONTEND_URL configuration.';
    case 404:
      return 'API endpoint not found (HTTP 404). Verify the backend is live and VITE_API_URL is configured.';
    case 405:
      return 'API endpoint rejected this request (HTTP 405). Verify VITE_API_URL points to the backend API.';
    case 429:
      return 'Too many requests. Please wait a few minutes and try again.';
    default:
      return fallback;
  }
}

export default api;
