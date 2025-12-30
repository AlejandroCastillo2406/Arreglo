// src/context/AuthContext.jsx
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import config from "../utils/config";

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

const { VITE_APP_BACKEND, VITE_ME } = config;

const LS_KEYS = {
  access: "axfiis_access_token",
  refresh: "axfiis_refresh_token",
  expires: "axfiis_expires_at", // epoch ms
  user: "axfiis_user",
};

// Limpieza agresiva de keys legacy / viejas migraciones
const LEGACY_LS_KEYS = [
  "tenant_api_key",
  "tenantApiKey",
  "axfiis_tenant_api_key",
  "axfiis_tenant_id",
  "tenant_id",
  "axfiis_plan_id",
  "plan_id",
  "token",
  "user",
];

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

async function safeText(res) {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

// ✅ Solo usuario mínimo. Nada de grupos/rol/pantallas/tenant/api key/plan_id/tenant_id.
function sanitizeUser(raw) {
  if (!raw || typeof raw !== "object") return null;

  return {
    id: raw.id ?? raw.user_id ?? raw.uuid ?? null,
    email: raw.email ?? null,
    nombre: raw.nombre ?? raw.name ?? null,
    apellidos: raw.apellidos ?? null,
    telefono: raw.telefono ?? null,
  };
}

export default function AuthProvider({ children }) {
  const [accessToken, setAccessToken] = useState(() => localStorage.getItem(LS_KEYS.access) || "");
  const [refreshToken, setRefreshToken] = useState(() => localStorage.getItem(LS_KEYS.refresh) || "");
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem(LS_KEYS.user);
    try {
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const [loading, setLoading] = useState(false);
  const [meLoading, setMeLoading] = useState(false);

  const isAuthenticated = !!accessToken;

  const persistSession = ({ access_token, refresh_token, expires_in, user: u } = {}) => {
    // expires_in seguro
    const safeExpiresIn = Number(expires_in);
    const fallbackSeconds = 55 * 60;
    const seconds = Number.isFinite(safeExpiresIn) && safeExpiresIn > 0 ? safeExpiresIn : fallbackSeconds;
    const expiresAt = Date.now() + seconds * 1000;

    const at = access_token || "";
    const rt = refresh_token || "";

    setAccessToken(at);
    setRefreshToken(rt);

    if (at) localStorage.setItem(LS_KEYS.access, at);
    if (rt) localStorage.setItem(LS_KEYS.refresh, rt);
    localStorage.setItem(LS_KEYS.expires, String(expiresAt));

    // ✅ Guardar user mínimo SI viene, sin campos extra
    if (u) {
      const clean = sanitizeUser(u);
      setUser(clean);
      localStorage.setItem(LS_KEYS.user, JSON.stringify(clean));
    }
  };

  const clearSession = () => {
    setAccessToken("");
    setRefreshToken("");
    setUser(null);
    setMeLoading(false);

    // limpia keys actuales
    Object.values(LS_KEYS).forEach((k) => localStorage.removeItem(k));
    // limpia legacy
    LEGACY_LS_KEYS.forEach((k) => localStorage.removeItem(k));
  };

  async function fetchMe({ signal, token } = {}) {
  const t = token || accessToken;
  if (!t) {
    const err = new Error("No hay token.");
    err.status = 0;
    throw err;
  }

  const url = joinUrl(VITE_APP_BACKEND, VITE_ME);
  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${t}` },
    signal,
  });

  if (!res.ok) {
    const txt = await safeText(res);
    const err = new Error(txt || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }

  return res.json();
}


  // ✅ hidrata /me y REEMPLAZA user (sin merge), siempre sanitizado
  const refreshMe = async ({ signal, token } = {}) => {
    const t = token || accessToken;
    if (!t) return null;

    setMeLoading(true);
    try {
      const me = await fetchMe({ signal, token: t });
      const clean = sanitizeUser(me);

      setUser(clean);
      localStorage.setItem(LS_KEYS.user, JSON.stringify(clean));
      return clean;
    } finally {
      setMeLoading(false);
    }
  };

  const login = async ({ email, password }) => {
    setLoading(true);
    try {
      const url = joinUrl(VITE_APP_BACKEND, "/api/v1/auth/login");
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (!res.ok) {
        const msg = await safeText(res);
        throw new Error(msg || `Error de autenticación (${res.status})`);
      }

      const data = await res.json(); // { access_token, refresh_token, expires_in, user? }
      persistSession(data);

      // ✅ /me es la fuente de verdad
      try {
        await refreshMe({ token: data.access_token });
      } catch {
        // si falla /me, ProtectedRoute o tus vistas manejarán el estado
      }

      return data;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => clearSession();

  // Expiración por expires_at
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

  // Si recargas y hay token, hidrata user mínimo desde /me
  useEffect(() => {
    if (!accessToken) return;

    const ctrl = new AbortController();
    refreshMe({ signal: ctrl.signal }).catch((e) => {
      if (e?.status === 401 || e?.status === 403) clearSession();
      // si es otro error, NO borres sesión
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
      clearSession, // por si lo ocupas desde fuera
    }),
    [accessToken, refreshToken, user, isAuthenticated, loading, meLoading]
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
