// src/dashboard/utils/api.js
import config from "./config";
import { useAuth } from "../context/AuthContext"; // para componentes
// Para módulos no-React, exporta createClient(baseURL, token)

const { VITE_APP_BACKEND } = config;

export function createClient(token, extraHeaders = {}) {
  const base = VITE_APP_BACKEND;

  const joinUrl = (path) => {
    if (!base) return path;
    if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
    if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
    return base + path;
  };

  return async function api(path, opts = {}) {
    const headers = {
      ...(opts.headers || {}),
      Authorization: token ? `Bearer ${token}` : undefined,
      "Content-Type": opts.body ? "application/json" : undefined,
    };
    const res = await fetch(joinUrl(path), { ...opts, headers });
    if (!res.ok) {
      const data = await res.text();
      throw new Error(data || `HTTP ${res.status}`);
    }
    const ct = res.headers.get("content-type") || "";
    return ct.includes("application/json") ? res.json() : res.text();
  };
}

// Hook práctico dentro de componentes
export function useApi() {
  const { accessToken } = useAuth();
  return createClient(accessToken);
}
