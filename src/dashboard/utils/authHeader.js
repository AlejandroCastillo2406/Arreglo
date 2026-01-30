// src/utils/authHeaders.js
export function getAccessToken() {
  return localStorage.getItem("axfiis_access_token");
}

export function authHeaders(extra = {}) {
  const token = getAccessToken();
  if (!token) throw new Error("Sin sesión (axfiis_access_token faltante)");
  return { Authorization: `Bearer ${token}`, ...extra };
}