import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import api from '../services/api';
import { getStoredToken, setStoredToken, removeStoredToken, TOKEN_KEY } from '../utils/storage';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => getStoredToken());
  const [loading, setLoading] = useState(() => Boolean(getStoredToken()));
  const skipNextVerifyRef = useRef(false);

  const clearSession = useCallback(() => {
    removeStoredToken();
    setToken(null);
    setUser(null);
    setLoading(false);
  }, []);

  // Verify stored token on mount / external token change (skips duplicate fetch right after login/register)
  useEffect(() => {
    if (!token) {
      setUser(null);
      setLoading(false);
      return undefined;
    }

    if (skipNextVerifyRef.current) {
      skipNextVerifyRef.current = false;
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setLoading(true);

    api
      .get('/auth/me', { signal: controller.signal })
      .then((res) => {
        if (!active) return;
        if (res.data?.user) {
          setUser(res.data.user);
        } else {
          clearSession();
        }
      })
      .catch((err) => {
        if (!active || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        // Clear stale session only when unauthorized or user lookup fails cleanly
        if (err?.response?.status === 401 || err?.response?.status === 404) {
          clearSession();
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [token, clearSession]);

  // Listen for 401 unauthorized events from axios interceptor
  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
    };
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, [clearSession]);

  // Sync login/logout across browser tabs
  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key !== null && event.key !== TOKEN_KEY) return;
      const nextToken = getStoredToken();
      if (!nextToken) {
        setToken(null);
        setUser(null);
        setLoading(false);
      } else if (nextToken !== token) {
        setUser(null);
        setLoading(true);
        setToken(nextToken);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [token]);

  const applySession = useCallback((newToken, userData) => {
    if (!newToken || !userData) {
      throw new Error('Invalid authentication response from server.');
    }
    skipNextVerifyRef.current = true;
    setStoredToken(newToken);
    setToken(newToken);
    setUser(userData);
    setLoading(false);
    return userData;
  }, []);

  const login = useCallback(
    async (email, password) => {
      const res = await api.post('/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      });
      return applySession(res.data.token, res.data.user);
    },
    [applySession]
  );

  const register = useCallback(
    async ({ name, email, password, targetRole, experienceLevel }) => {
      const payload = {
        name: name.trim().replace(/\s+/g, ' '),
        email: email.trim().toLowerCase(),
        password,
      };
      if (targetRole) payload.targetRole = targetRole;
      if (experienceLevel) payload.experienceLevel = experienceLevel;

      const res = await api.post('/auth/register', payload);
      return applySession(res.data.token, res.data.user);
    },
    [applySession]
  );

  const logout = useCallback(async () => {
    const activeToken = getStoredToken();
    clearSession();
    if (activeToken) {
      try {
        await api.post(
          '/auth/logout',
          {},
          { headers: { Authorization: `Bearer ${activeToken}` } }
        );
      } catch (err) {
        // Session is already cleared locally
        if (import.meta.env.DEV) {
          console.warn('Server logout revocation failed:', err?.message || err);
        }
      }
    }
  }, [clearSession]);

  const updateProfile = useCallback(async (updates) => {
    const res = await api.patch('/auth/profile', updates);
    if (res.data?.user) {
      setUser(res.data.user);
      return res.data.user;
    }
    throw new Error('Invalid profile response from server.');
  }, []);

  const changePassword = useCallback(
    async ({ currentPassword, newPassword }) => {
      const res = await api.patch('/auth/password', { currentPassword, newPassword });
      return applySession(res.data.token, res.data.user);
    },
    [applySession]
  );

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      updateProfile,
      changePassword,
    }),
    [user, token, loading, login, register, logout, updateProfile, changePassword]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
