// src/utils/tenantHeaders.js
export function tenantHeaders(tenant_api_key, extra = {}) {
  if (!tenant_api_key) throw new Error("tenant_api_key faltante");
  return { "x-api-key": tenant_api_key, ...extra };
}
