// AuthContext.jsx
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import config from "../utils/config";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

const { VITE_APP_BACKEND } = config;

// Claves de almacenamiento
const LS_KEYS = {
  access: "axfiis_access_token",
  refresh: "axfiis_refresh_token",
  expires: "axfiis_expires_at",   // epoch ms
  user: "axfiis_user",
  tenant: "tenant_id",
  plan_id: "plan_id"
};

export default function AuthProvider({ children }) {
  const [accessToken, setAccessToken] = useState(() => localStorage.getItem(LS_KEYS.access) || "");
  const [refreshToken, setRefreshToken] = useState(() => localStorage.getItem(LS_KEYS.refresh) || "");
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem(LS_KEYS.user);
    return raw ? JSON.parse(raw) : null;
  });
  const [loading, setLoading] = useState(false);

  const isAuthenticated = !!accessToken;

  // Guarda sesión en LS
  const persistSession = ({ access_token, refresh_token, expires_in, user: u, tenant_id, plan_id }) => {
    const expiresAt = Date.now() + (Number(expires_in || 0) * 1000);
    setAccessToken(access_token);
    setRefreshToken(refresh_token || "");
    if (u) {
      setUser(u);
      localStorage.setItem(LS_KEYS.user, JSON.stringify(u));
    }
    localStorage.setItem(LS_KEYS.access, access_token);
    if (refresh_token) localStorage.setItem(LS_KEYS.refresh, refresh_token);
    localStorage.setItem(LS_KEYS.expires, String(expiresAt));
    localStorage.setItem(LS_KEYS.tenant, tenant_id);
    localStorage.setItem(LS_KEYS.plan_id, plan_id);
  };

  const clearSession = () => {
    setAccessToken("");
    setRefreshToken("");
    setUser(null);
    Object.values(LS_KEYS).forEach(k => localStorage.removeItem(k));
  };

  // Cargar /auth/me para refrescar datos del usuario (opcional)
  const fetchMe = async (token = accessToken) => {
    if (!token) return null;
    try {
      setLoading(true);
      const res = await fetch(joinUrl(VITE_APP_BACKEND, "/api/v1/auth/me"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setUser(data);
      localStorage.setItem(LS_KEYS.user, JSON.stringify(data));
      return data;
    } finally {
      setLoading(false);
    }
  };

  // Login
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
      const data = await res.json(); // { user, access_token, refresh_token, token_type, expires_in }
      persistSession(data);
      // await fetchMe(data.access_token);
      return data;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => clearSession();

  useEffect(() => {
    const exp = Number(localStorage.getItem(LS_KEYS.expires) || 0);
    if (!exp) return;
    const ms = exp - Date.now();
    if (ms <= 0) return clearSession();
    const t = setTimeout(clearSession, ms);
    return () => clearTimeout(t);
  }, [accessToken]);

  const value = useMemo(() => ({
    accessToken, refreshToken, user, isAuthenticated, loading,
    login, logout, fetchMe,
  }), [accessToken, refreshToken, user, isAuthenticated, loading]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

// Helpers
function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}
async function safeText(res) { try { return await res.text(); } catch { return ""; } }
