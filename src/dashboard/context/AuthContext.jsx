// AuthContext.jsx
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import config from "../utils/config";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

const { VITE_APP_BACKEND } = config;

const LS_KEYS = {
  access: "axfiis_access_token",
  refresh: "axfiis_refresh_token",
  expires: "axfiis_expires_at", // epoch ms
  user: "axfiis_user",
  tenant: "tenant_id",
  plan_id: "plan_id",
};

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}
async function safeText(res) { try { return await res.text(); } catch { return ""; } }

export default function AuthProvider({ children }) {
  const [accessToken, setAccessToken] = useState(() => localStorage.getItem(LS_KEYS.access) || "");
  const [refreshToken, setRefreshToken] = useState(() => localStorage.getItem(LS_KEYS.refresh) || "");
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem(LS_KEYS.user);
    try { return raw ? JSON.parse(raw) : null; } catch { return null; }
  });

  const [loading, setLoading] = useState(false);
  const [meLoading, setMeLoading] = useState(false);

  const isAuthenticated = !!accessToken;

  const persistSession = ({ access_token, refresh_token, expires_in, user: u, tenant_id, plan_id }) => {
    // ✅ FIX: si expires_in no viene, NO lo pongas en 0
    const safeExpiresIn = Number(expires_in);
    const fallbackSeconds = 55 * 60; // 55 min
    const seconds = Number.isFinite(safeExpiresIn) && safeExpiresIn > 0 ? safeExpiresIn : fallbackSeconds;

    const expiresAt = Date.now() + seconds * 1000;

    setAccessToken(access_token || "");
    setRefreshToken(refresh_token || "");

    if (u) {
      setUser(u); // ✅ como antes
      localStorage.setItem(LS_KEYS.user, JSON.stringify(u));
    }

    if (access_token) localStorage.setItem(LS_KEYS.access, access_token);
    if (refresh_token) localStorage.setItem(LS_KEYS.refresh, refresh_token);

    localStorage.setItem(LS_KEYS.expires, String(expiresAt));

    if (tenant_id) localStorage.setItem(LS_KEYS.tenant, tenant_id);
    if (plan_id) localStorage.setItem(LS_KEYS.plan_id, plan_id);
  };

  const clearSession = () => {
    setAccessToken("");
    setRefreshToken("");
    setUser(null);
    setMeLoading(false);
    Object.values(LS_KEYS).forEach((k) => localStorage.removeItem(k));
  };

  async function fetchMe({ signal, token } = {}) {
    const t = token || accessToken;
    const res = await fetch(`${VITE_APP_BACKEND}api/v1/auth/me`, {
      method: "GET",
      headers: { Authorization: `Bearer ${t}` },
      signal,
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(txt || `No autorizado (HTTP ${res.status})`);
    }
    return res.json();
  }

  // ✅ hidrata /me y mergea dentro de user (sin romper tenant_api_key)
  const refreshMe = async ({ signal, token } = {}) => {
    const t = token || accessToken;
    if (!t) return null;

    setMeLoading(true);
    try {
      const me = await fetchMe({ signal, token: t });
      const merged = { ...(user || {}), ...(me || {}) };

      setUser(merged);
      localStorage.setItem(LS_KEYS.user, JSON.stringify(merged));
      return merged;
    } finally {
      setMeLoading(false);
    }
  };

  const login = async ({ email, password }) => {
    setLoading(true);
    try {
      const res = await fetch(joinUrl(VITE_APP_BACKEND, "/api/v1/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        const msg = await safeText(res);
        throw new Error(msg || `Error de autenticación (${res.status})`);
      }

      const data = await res.json(); // { user, access_token, refresh_token, expires_in, ... }
      persistSession(data);

      // ✅ IMPORTANTÍSIMO: hidrata pantallas inmediatamente con el token nuevo
      // (esto evita que /app se quede sin rutas y caiga en 404)
      try {
        await refreshMe({ token: data.access_token });
      } catch {
        // no rompas login si /me falla; protectedroute lo manejará
      }

      return data;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => clearSession();

  // ✅ expiración: solo si hay exp válido
  useEffect(() => {
    const exp = Number(localStorage.getItem(LS_KEYS.expires) || 0);
    if (!exp || !Number.isFinite(exp)) return;

    const ms = exp - Date.now();
    if (ms <= 0) {
      clearSession();
      return;
    }
    const t = setTimeout(clearSession, ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // ✅ si recargas y tienes token pero user sin pantallas, hidrata
  useEffect(() => {
    if (!accessToken) return;
    const hasScreens = Array.isArray(user?.pantallas) && user.pantallas.length > 0;
    if (hasScreens) return;

    const ctrl = new AbortController();
    refreshMe({ signal: ctrl.signal }).catch(() => {
      // token inválido
      clearSession();
    });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  const value = useMemo(
    () => ({
      accessToken,
      refreshToken,
      user,
      isAuthenticated,
      loading,
      meLoading,
      login,
      logout,
      fetchMe,
      refreshMe,
    }),
    [accessToken, refreshToken, user, isAuthenticated, loading, meLoading]
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
