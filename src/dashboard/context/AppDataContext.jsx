// src/context/AppDataContext.jsx
import React, {
  createContext,
  useContext,
  useCallback,
  useState,
  useEffect,
  useRef,
} from "react";
import config from "../utils/config";

const {
  VITE_APP_BACKEND,
  VITE_ME,
  VITE_TENANT_ME,
  VITE_TENANT_STATS,
  VITE_TENANT_PROVEEDORES,
  VITE_TENANT_PROVEEDORES_TODOS,
  VITE_CONCILIACION_HISTORIAL,
  VITE_TENANT_PROVEEDORES_DASHBOARD,
  VITE_DELETE_PROVEEDOR,
  VITE_AGREGAR_PROVEEDOR,
  VITE_LISTAR_GRUPOS,
  VITE_CREAR_GRUPO,
  VITE_PROVEEDORES_EDIT,
  VITE_GET_PLANS,
  VITE_GET_MY_PLAN,
  VITE_GET_FAQS,
  VITE_AUTH_USERS,
  VITE_CREATE_USER,
} = config;

const RFCS_BASE_PATH = (VITE_PROVEEDORES_EDIT || "api/v1/conciliacion/rfcs").toString().trim().replace(/^\/+/, "") || "api/v1/conciliacion/rfcs";



function friendlyApiError(raw = "") {
  let msg = (raw || "").toString().trim();

  const jsonMatch = msg.match(/\{[\s\S]*\}$/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      msg =
        (typeof parsed === "string" && parsed) ||
        parsed?.detail ||
        parsed?.message ||
        parsed?.error ||
        msg;
    } catch {}
  }

  msg = msg.replace(/^detail\s*:\s*/i, "").replace(/^Error:\s*/i, "").trim();
  return msg || "Ocurrió un error. Intenta de nuevo.";
}

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

function normalizeGroupsParam(grupos) {
  if (!Array.isArray(grupos)) return [];
  return grupos
    .map((g) => (g ?? "").toString().trim())
    .filter(Boolean);
}

function makeGruposKey(gruposArr = []) {
  const sorted = [...(gruposArr || [])].sort((a, b) => a.localeCompare(b));
  return sorted.join(",");
}

const AppDataContext = createContext(null);
export const useAppData = () => useContext(AppDataContext);

export function AppDataProvider({ children }) {
  // ---------- ME (usuario) ----------
  const [me, setMe] = useState(null);
  const [meLoading, setMeLoading] = useState(false);
  const [meError, setMeError] = useState("");

  const getBearerToken = () =>
    localStorage.getItem("axfiis_access_token") ||
    localStorage.getItem("token") ||
    null;

  const getBearerHeaders = () => {
    const token = getBearerToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const requireBearer = () => {
    const token = getBearerToken();
    if (!token) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");
    return token;
  };

  const loadMe = useCallback(
    async ({ force = false } = {}) => {
      const token = getBearerToken();
      if (!token) return null;
      if (me && !force) return me;

      try {
        setMeLoading(true);
        setMeError("");

        const url = joinUrl(VITE_APP_BACKEND, VITE_ME);
        const res = await fetch(url, {
          method: "GET",
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json();
        setMe(data);
        return data;
      } catch (e) {
        setMeError(friendlyApiError(e?.message || "Error cargando tu perfil"));
        throw e;
      } finally {
        setMeLoading(false);
      }
    },
    [VITE_APP_BACKEND, VITE_ME, me]
  );

  // Cargar /me automáticamente cuando haya token
  useEffect(() => {
    const token = getBearerToken();
    if (!token) {
      setMe(null);
      return;
    }
    loadMe({}).catch(() => {});
  }, [loadMe]);

  const updateMe = useCallback(
    async ({ nombre, apellidos, telefono } = {}) => {
      const token = getBearerToken();
      if (!token) return null;

      const body = {
        nombre: (nombre || "").trim(),
        apellidos: (apellidos || "").trim(),
        telefono: (telefono || "").trim(),
      };

      try {
        setMeLoading(true);
        setMeError("");

        const url = joinUrl(VITE_APP_BACKEND, VITE_ME);
        const res = await fetch(url, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const updated = await res.json().catch(() => null);

        if (updated && typeof updated === "object") {
          setMe((prev) => ({ ...(prev || {}), ...updated }));
          return updated;
        } else {
          setMe((prev) => ({ ...(prev || {}), ...body }));
          return body;
        }
      } catch (e) {
        setMeError(
          friendlyApiError(e?.message || "No se pudo actualizar tu perfil")
        );
        throw e;
      } finally {
        setMeLoading(false);
      }
    },
    [VITE_APP_BACKEND, VITE_ME]
  );

  // ---------- TENANT ME ----------
  const [tenantMe, setTenantMe] = useState(null);
  const [tenantMeLoading, setTenantMeLoading] = useState(false);
  const [tenantMeError, setTenantMeError] = useState("");

  const loadTenantMe = useCallback(
    async ({ force = false } = {}) => {
      if (tenantMe && !force) return tenantMe;

      try {
        setTenantMeLoading(true);
        setTenantMeError("");
        const token = requireBearer();
        const url = joinUrl(VITE_APP_BACKEND, VITE_TENANT_ME);
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(txt || `HTTP ${res.status}`);
        }

        const data = await res.json();
        setTenantMe(data);
        return data;
      } catch (e) {
        setTenantMeError(
          (e?.message || "Error cargando empresa")
            .replace(/^detail\s*:\s*/i, "")
            .trim()
        );
        throw e;
      } finally {
        setTenantMeLoading(false);
      }
    },
    [VITE_APP_BACKEND, VITE_TENANT_ME, tenantMe]
  );

  const updateTenantMe = useCallback(
    async ({ nombre_comercial, razon_social } = {}) => {
      const body = {
        nombre_comercial: (nombre_comercial || "").trim(),
        razon_social: (razon_social || "").trim(),
      };

      try {
        setTenantMeLoading(true);
        setTenantMeError("");
        const token = requireBearer();
        const url = joinUrl(VITE_APP_BACKEND, VITE_TENANT_ME);
        const res = await fetch(url, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(txt || `HTTP ${res.status}`);
        }

        const updated = await res.json().catch(() => null);
        if (updated && typeof updated === "object") setTenantMe(updated);
        else await loadTenantMe({ force: true });
      } catch (e) {
        setTenantMeError(
          (e?.message || "No se pudo actualizar la empresa")
            .replace(/^detail\s*:\s*/i, "")
            .trim()
        );
        throw e;
      } finally {
        setTenantMeLoading(false);
      }
    },
    [VITE_APP_BACKEND, VITE_TENANT_ME, loadTenantMe]
  );

  /** ---------- STATS ---------- */
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState("");

  const loadStats = useCallback(
    async ({ force = false } = {}) => {
      const token = requireBearer();
      if (stats && !force) return stats;

      try {
        setStatsLoading(true);
        setStatsError("");

        const url = joinUrl(VITE_APP_BACKEND, VITE_TENANT_STATS);
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json();

        setStats({
          total_rfcs: data?.total_rfcs ?? 0,
          limite_rfcs: data?.limite_rfcs ?? 0,
          alertas: data?.alertas ?? 0,
          porcentaje_uso: data?.porcentaje_uso ?? 0,
          fecha_ultima_conciliacion:
            data?.ultima_conciliacion_fecha || "No hay fecha disponible",
        });

        return data;
      } catch (e) {
        setStatsError(friendlyApiError(e?.message || "Error al cargar estadísticas"));
        throw e;
      } finally {
        setStatsLoading(false);
      }
    },
    [stats, VITE_APP_BACKEND, VITE_TENANT_STATS]
  );

  /** ---------- ALERTAS (proveedores) PAGINADO (usuario SIN grupos) ---------- */
  const [alertasByPage, setAlertasByPage] = useState({});
  const [alertasLoading, setAlertasLoading] = useState(false);
  const [alertasError, setAlertasError] = useState("");

  const loadAlertas = useCallback(
    async ({ page = 1, force = false, grupos } = {}) => {
      const token = requireBearer();
      if (alertasByPage[page] && !force) return alertasByPage[page];

      try {
        setAlertasLoading(true);
        setAlertasError("");

        const gruposFinal = normalizeGroupsParam(grupos ?? []);

        const base = joinUrl(VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES);

        const params = new URLSearchParams();
        params.set("pagina", String(page));

        if (gruposFinal.length > 0) {
          gruposFinal.forEach((g) => params.append("grupo_nombre", g));
        }

        const url = `${base}?${params.toString()}`;

        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json();

        const pageInfo = {
          proveedores: Array.isArray(data?.proveedores) ? data.proveedores : [],
          totalPages: data?.total_paginas ?? 1,
          version_sat: data?.version_sat || null,
          total: data?.total ?? 0,
          pagina: data?.pagina ?? page,
          por_pagina: data?.por_pagina ?? null,
        };

        setAlertasByPage((prev) => ({ ...prev, [page]: pageInfo }));
        return pageInfo;
      } catch (e) {
        setAlertasError(friendlyApiError(e?.message || "Error cargando alertas"));
        throw e;
      } finally {
        setAlertasLoading(false);
      }
    },
    [alertasByPage, VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES]
  );

  /** ---------- ALERTAS (proveedores) TODOS (sin paginación / por grupos) ---------- */
  const [alertasTodosProjected, setAlertasTodosProjected] = useState({});
  const [alertasTodosLoading, setAlertasTodosLoading] = useState(false);
  const [alertasTodosError, setAlertasTodosError] = useState("");

  const loadAlertasTodos = useCallback(
    async ({ force = false, grupos } = {}) => {
      const token = requireBearer();

      const gruposFromMe = normalizeGroupsParam(me?.grupos);
      const gruposFinal = normalizeGroupsParam(grupos ?? gruposFromMe);

      // si el usuario no tiene grupos, este endpoint no aplica
      if (gruposFinal.length === 0) {
        return {
          proveedores: [],
          total: 0,
          version_sat: null,
          _grupos: [],
        };
      }

      // key estable para cache
      const key = makeGruposKey(gruposFinal);
      if (alertasTodosProjected[key] && !force) return alertasTodosProjected[key];

      try {
        setAlertasTodosLoading(true);
        setAlertasTodosError("");

        const base = joinUrl(VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_TODOS);

        // backend: grupo_nombre por comas
        const params = new URLSearchParams();
        params.set("grupo_nombre", key);

        const url = `${base}?${params.toString()}`;

        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json();

        const info = {
          proveedores: Array.isArray(data?.proveedores) ? data.proveedores : [],
          total:
            data?.total ??
            (Array.isArray(data?.proveedores) ? data.proveedores.length : 0),
          version_sat: data?.version_sat || null,
          _grupos: gruposFinal,
        };

        setAlertasTodosProjected((prev) => ({ ...prev, [key]: info }));
        return info;
      } catch (e) {
        setAlertasTodosError(
          friendlyApiError(e?.message || "Error cargando alertas por grupos")
        );
        throw e;
      } finally {
        setAlertasTodosLoading(false);
      }
    },
    [
      VITE_APP_BACKEND,
      VITE_TENANT_PROVEEDORES_TODOS,
      me,
      alertasTodosProjected,
    ]
  );

  /** ---------- CONCILIACIONES (historial) ---------- */
  const [conciliacionesByPage, setConciliacionesByPage] = useState({});
  const [conciliacionesLoading, setConciliacionesLoading] = useState(false);
  const [conciliacionesError, setConciliacionesError] = useState("");

  const loadConciliaciones = useCallback(
    async ({ page = 1, force = false } = {}) => {
      if (conciliacionesByPage[page] && !force) return conciliacionesByPage[page];

      try {
        const token = getBearerToken();
        setConciliacionesLoading(true);
        setConciliacionesError("");

        const base = joinUrl(VITE_APP_BACKEND, VITE_CONCILIACION_HISTORIAL);
        const url = `${base}?pagina=${encodeURIComponent(page)}`;

        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        const mapped = (data?.historial || []).map((h) => ({
          id: h.id,
          fecha: h.fecha_conciliacion,
          tipo: [h.tipo_conciliacion],
          tipoConciliacion: h.tipo_conciliacion,
          version: h.version_sat,
          procesados: h.rfcs_procesados,
          coincidencias: h.coincidencias,
          estado:
            (h.estado || "").toLowerCase() === "completado"
              ? "Completada"
              : h.estado,
        }));

        const footer = {
          rfc_mes: data?.rfcs_mes || 0,
          tiempo_promedio_ms: data?.tiempo_promedio_ms || 0,
          conciliaciones_totales: data?.conciliaciones_mes || 0,
        };

        const pageInfo = {
          rows: mapped,
          availableVersions: Array.from(
            new Set(
              (data?.historial || [])
                .map((h) => h.version_sat)
                .filter(Boolean)
            )
          ),
          availableTipos: Array.from(
            new Set(
              (data?.historial || [])
                .map((h) => h.tipo_conciliacion)
                .filter(Boolean)
            )
          ),
          totalPages: data?.total_paginas ?? 1,
          footer,
        };

        setConciliacionesByPage((prev) => ({ ...prev, [page]: pageInfo }));
        return pageInfo;
      } catch (e) {
        setConciliacionesError(e.message || "Error cargando conciliaciones");
        throw e;
      } finally {
        setConciliacionesLoading(false);
      }
    },
    [conciliacionesByPage, VITE_APP_BACKEND, VITE_CONCILIACION_HISTORIAL]
  );

  /** ---------- RFCs (vista "Tus RFCs") ---------- */
  const [rfcsByKey, setRfcsByKey] = useState({});
  const [rfcsLoading, setRfcsLoading] = useState(false);
  const [rfcsError, setRfcsError] = useState("");

  /** ---------- RFCs Archivados ---------- */
  const [archivadosByPage, setArchivadosByPage] = useState({});
  const archivadosByPageRef = useRef(archivadosByPage);
  archivadosByPageRef.current = archivadosByPage;
  const [archivadosLoading, setArchivadosLoading] = useState(false);
  const [archivadosError, setArchivadosError] = useState("");

  function makeRfcsCacheKey(page, gruposArr) {
    const sorted = [...(gruposArr || [])].sort((a, b) => a.localeCompare(b));
    return `${page}|${sorted.join(",")}`;
  }

  const loadRfcs = useCallback(
    async ({ page = 1, force = false, grupos } = {}) => {
      // Si no te pasan grupos, usa los de /me
      const gruposFromMe = normalizeGroupsParam(me?.grupos);
      const gruposFinal = normalizeGroupsParam(grupos ?? gruposFromMe);

      const key = makeRfcsCacheKey(page, gruposFinal);
      if (rfcsByKey[key] && !force) return rfcsByKey[key];

      try {
        setRfcsLoading(true);
        setRfcsError("");

        const token = requireBearer();
        const base = joinUrl(VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD);

        const params = new URLSearchParams();
        params.set("pagina", String(page));

        // Si hay grupos => grupos=G1&grupos=G2...
        if (gruposFinal.length > 0) {
          gruposFinal.forEach((g) => params.append("grupos", g));
        }

        const url = `${base}?${params.toString()}`;

        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json();

        const rows = Array.isArray(data?.rfcs) ? data.rfcs : [];

        const statsRfc = {
          total_rfcs: data?.total_rfcs ?? 0,
          rfcs_activos: data?.rfcs_activos ?? 0,
          rfcs_inactivos: data?.rfcs_inactivos ?? 0,
          rfcs_con_alerta: data?.rfcs_con_alerta ?? 0,
          fecha_ultima_conciliacion: data?.fecha_ultima_conciliacion || null,
        };

        const pageInfo = {
          rows,
          totalPages: data?.total_paginas ?? 1,
          stats: statsRfc,
          _cacheKey: key,
          _gruposQuery: gruposFinal,
        };

        setRfcsByKey((prev) => ({ ...prev, [key]: pageInfo }));
        return pageInfo;
      } catch (e) {
        setRfcsError(friendlyApiError(e?.message || "Error cargando RFCs"));
        throw e;
      } finally {
        setRfcsLoading(false);
      }
    },
    [rfcsByKey, VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD, me]
  );

  /** ---------- DELETE PROVEEDOR GLOBAL ---------- */
  const deleteProveedorGlobal = useCallback(
    async (rfc, { wasActive = false } = {}) => {
      const base = joinUrl(VITE_APP_BACKEND, VITE_DELETE_PROVEEDOR);
      const url = `${base}/${encodeURIComponent(rfc)}`;
      const token = requireBearer();

      const res = await fetch(url, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt}`);
      }

      setRfcsByKey((prev) => {
        const next = {};
        for (const [pageKey, pageInfo] of Object.entries(prev)) {
          const rows = Array.isArray(pageInfo.rows) ? pageInfo.rows : [];
          const existed = rows.some((row) => row.rfc === rfc);
          const newRows = rows.filter((row) => row.rfc !== rfc);

          let newStats = pageInfo.stats;
          if (existed && pageInfo.stats) {
            newStats = {
              ...pageInfo.stats,
              total_rfcs: Math.max(
                0,
                (pageInfo.stats.total_rfcs || 0) - 1
              ),
              rfcs_activos: Math.max(
                0,
                (pageInfo.stats.rfcs_activos || 0) - (wasActive ? 1 : 0)
              ),
              rfcs_inactivos: Math.max(
                0,
                (pageInfo.stats.rfcs_inactivos || 0) - (!wasActive ? 1 : 0)
              ),
            };
          }

          next[pageKey] = { ...pageInfo, rows: newRows, stats: newStats };
        }
        return next;
      });

      try {
        await loadStats({ force: true });
        await loadAlertas({ page: 1, force: true });
      } catch (e) {
        console.error("Error refrescando stats/alertas tras delete:", e);
      }
    },
    [VITE_APP_BACKEND, VITE_DELETE_PROVEEDOR, loadStats, loadAlertas]
  );

  /** ---------- ADD PROVEEDORES GLOBAL ---------- */
  const addProveedoresGlobal = useCallback(
    async (proveedores = []) => {
      if (!Array.isArray(proveedores) || proveedores.length === 0) return [];
      const token = requireBearer();
      const base = joinUrl(VITE_APP_BACKEND, VITE_AGREGAR_PROVEEDOR);

      const res = await fetch(base, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ proveedores }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt || ""}`);
      }

      let resultados = [];
      try {
        const data = await res.json();
        if (Array.isArray(data?.resultados)) resultados = data.resultados;
      } catch {
        resultados = [];
      }

      try {
        await Promise.all([
          loadStats({ force: true }),
          loadAlertas({ page: 1, force: true }),
          loadRfcs({ page: 1, force: true }),
        ]);
      } catch (e) {
        console.error("Error refrescando datos tras agregar proveedores:", e);
      }

      return resultados;
    },
    [VITE_APP_BACKEND, VITE_AGREGAR_PROVEEDOR, loadStats, loadAlertas, loadRfcs]
  );

  /** ---------- CARGAR RFCs ARCHIVADOS ---------- */
  const loadArchivados = useCallback(
    async ({ page = 1, force = false } = {}) => {
      const cache = archivadosByPageRef.current;
      if (cache[page] && !force) return cache[page];

      try {
        setArchivadosLoading(true);
        setArchivadosError("");

        const token = requireBearer();
        const base = joinUrl(VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD);
        const params = new URLSearchParams();
        params.set("pagina", String(page));
        params.set("incluir_archivados", "true");

        const url = `${base}?${params.toString()}`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json();
        const rows = Array.isArray(data?.rfcs) ? data.rfcs : [];

        const pageInfo = {
          rows,
          totalPages: data?.total_paginas ?? 1,
          stats: {
            total_rfcs: data?.total_rfcs ?? rows.length,
            rfcs_activos: 0,
            rfcs_inactivos: 0,
            rfcs_con_alerta: 0,
            fecha_ultima_conciliacion: null,
          },
        };

        setArchivadosByPage((prev) => ({ ...prev, [page]: pageInfo }));
        return pageInfo;
      } catch (e) {
        setArchivadosError(friendlyApiError(e?.message || "Error cargando RFCs archivados"));
        throw e;
      } finally {
        setArchivadosLoading(false);
      }
    },
    [VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD]
  );

  /** ---------- ARCHIVAR/DESARCHIVAR RFC ---------- */
  const archivarRfc = useCallback(
    async (rfc) => {
      const token = requireBearer();
      const base = joinUrl(VITE_APP_BACKEND, "/api/v1/conciliacion/rfcs");
      const url = `${base}/${encodeURIComponent(rfc)}/archivar`;

      const res = await fetch(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        const msg = friendlyApiError(txt || `HTTP ${res.status}`);
        throw new Error(msg || (res.status === 404 ? "Ruta no encontrada. ¿El backend tiene desplegado el endpoint PUT .../rfcs/{rfc}/archivar?" : `Error ${res.status}`));
      }

      const data = await res.json();

      // Actualizar estado local: remover de RFCs activos y agregar a archivados
      setRfcsByKey((prev) => {
        const next = {};
        for (const [key, pageInfo] of Object.entries(prev)) {
          const rows = Array.isArray(pageInfo.rows) ? pageInfo.rows : [];
          const newRows = rows.filter((row) => row.rfc !== rfc);
          
          // Actualizar stats si el RFC estaba en esta página
          let newStats = pageInfo.stats;
          const existed = rows.some((row) => row.rfc === rfc);
          if (existed && pageInfo.stats) {
            newStats = {
              ...pageInfo.stats,
              total_rfcs: Math.max(0, (pageInfo.stats.total_rfcs || 0) - 1),
              rfcs_activos: Math.max(0, (pageInfo.stats.rfcs_activos || 0) - 1),
            };
          }

          next[key] = { ...pageInfo, rows: newRows, stats: newStats };
        }
        return next;
      });

      // Agregar a archivados (si tenemos datos del RFC, los agregamos)
      // Buscar el RFC en todas las páginas de activos para obtener sus datos
      let rfcData = null;
      for (const pageInfo of Object.values(rfcsByKey)) {
        const found = pageInfo.rows?.find((row) => row.rfc === rfc);
        if (found) {
          rfcData = found;
          break;
        }
      }

      // Si encontramos el RFC, agregarlo a la primera página de archivados
      if (rfcData) {
        setArchivadosByPage((prev) => {
          const firstPage = prev[1] || { rows: [], totalPages: 1, stats: {} };
          const newRows = [rfcData, ...firstPage.rows];
          return {
            ...prev,
            1: {
              ...firstPage,
              rows: newRows,
              stats: {
                ...firstPage.stats,
                total_rfcs: newRows.length,
              },
            },
          };
        });
      } else {
        // Si no lo encontramos, recargar la primera página de archivados
        loadArchivados({ page: 1, force: true }).catch(() => {});
      }

      // Actualizar stats y alertas (solo estas llamadas, no recargar RFCs)
      try {
        await Promise.all([
          loadStats({ force: true }),
          loadAlertas({ page: 1, force: true }),
        ]);
      } catch (e) {
        console.error("Error refrescando stats/alertas tras archivar:", e);
      }

      return data;
    },
    [VITE_APP_BACKEND, loadStats, loadAlertas, rfcsByKey, loadArchivados]
  );

  const desarchivarRfc = useCallback(
    async (rfc) => {
      const token = requireBearer();
      const base = joinUrl(VITE_APP_BACKEND, RFCS_BASE_PATH);
      const url = `${base}/${encodeURIComponent(rfc)}/desarchivar`;

      const res = await fetch(url, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
      }

      const data = await res.json();

      // Actualizar estado local: remover de archivados
      setArchivadosByPage((prev) => {
        const next = {};
        for (const [page, pageInfo] of Object.entries(prev)) {
          const rows = Array.isArray(pageInfo.rows) ? pageInfo.rows : [];
          const newRows = rows.filter((row) => row.rfc !== rfc);
          
          let newStats = pageInfo.stats;
          const existed = rows.some((row) => row.rfc === rfc);
          if (existed && pageInfo.stats) {
            newStats = {
              ...pageInfo.stats,
              total_rfcs: Math.max(0, (pageInfo.stats.total_rfcs || 0) - 1),
            };
          }

          next[page] = { ...pageInfo, rows: newRows, stats: newStats };
        }
        return next;
      });

      // El RFC desarchivado volverá a aparecer en la próxima carga de RFCs activos
      // No lo agregamos manualmente porque necesitaríamos recargar desde el backend
      // para tener los datos actualizados

      // Actualizar stats y alertas (solo estas llamadas)
      try {
        await Promise.all([
          loadStats({ force: true }),
          loadAlertas({ page: 1, force: true }),
        ]);
      } catch (e) {
        console.error("Error refrescando stats/alertas tras desarchivar:", e);
      }

      return data;
    },
    [VITE_APP_BACKEND, loadStats, loadAlertas]
  );

  /** ---------- GRUPOS RFC ---------- */
  const [grupos, setGrupos] = useState([]);
  const [gruposLoading, setGruposLoading] = useState(false);
  const [gruposError, setGruposError] = useState("");
  const [gruposLoaded, setGruposLoaded] = useState(false);

  const loadGrupos = useCallback(
    async ({ force = false } = {}) => {
      if (gruposLoaded && !force) return grupos;

      try {
        setGruposLoading(true);
        setGruposError("");
        const token = requireBearer();
        const base = joinUrl(VITE_APP_BACKEND, VITE_LISTAR_GRUPOS);
        const res = await fetch(base, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        const raw = Array.isArray(data?.grupos)
          ? data.grupos
          : Array.isArray(data)
          ? data
          : [];

        const normalized = raw
          .map((g, idx) => {
            if (typeof g === "string") {
              const name = g.trim();
              if (!name) return null;
              return { id: idx, nombre_grupo: name };
            }

            const name = (g.nombre_grupo ?? g.nombre ?? g.name ?? "")
              .toString()
              .trim();
            if (!name) return null;

            return {
              id: g.id ?? g.grupo_id ?? g.uuid ?? name,
              nombre_grupo: name,
            };
          })
          .filter(Boolean);

        setGrupos(normalized);
        setGruposLoaded(true);
        return normalized;
      } catch (e) {
        setGruposError(e.message || "Error al cargar grupos");
        throw e;
      } finally {
        setGruposLoading(false);
      }
    },
    [gruposLoaded, grupos, VITE_APP_BACKEND, VITE_LISTAR_GRUPOS]
  );

  const createGrupo = useCallback(
    async (nombre_grupo) => {
      const trimmed = (nombre_grupo || "").trim();
      if (!trimmed) return null;
      const token = requireBearer();
      const base = joinUrl(VITE_APP_BACKEND, VITE_CREAR_GRUPO);

      const res = await fetch(base, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nombre_grupo: trimmed }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt || ""}`);
      }

      const created = await res.json();

      let nuevo;
      if (typeof created === "string") {
        const name = created.trim() || trimmed;
        nuevo = { id: name, nombre_grupo: name };
      } else {
        const name =
          (created.nombre_grupo ?? created.nombre ?? "").toString().trim() ||
          trimmed;
        nuevo = {
          id: created.id ?? created.grupo_id ?? created.uuid ?? name,
          nombre_grupo: name,
        };
      }

      setGrupos((prev) => {
        const exists = prev.some(
          (g) => g.nombre_grupo.toLowerCase() === nuevo.nombre_grupo.toLowerCase()
        );
        if (exists) return prev;
        return [...prev, nuevo];
      });

      return nuevo;
    },
    [VITE_APP_BACKEND, VITE_CREAR_GRUPO]
  );

  const assignGrupoToRfc = useCallback(
  async (rfc, nombre_grupo) => {
    const base = joinUrl(VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT);
    const url = `${base}/${encodeURIComponent(rfc)}/grupo`;
    const token = requireBearer();

    const payload = Array.isArray(nombre_grupo) ? nombre_grupo : [nombre_grupo];

    const res = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ grupos: payload }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${txt || ""}`);
    }

    //  1) Actualización optimista de RFCS (ya lo tenías)
    setRfcsByKey((prev) => {
      const next = {};
      for (const [pageKey, pageInfo] of Object.entries(prev)) {
        const rows = Array.isArray(pageInfo.rows) ? pageInfo.rows : [];
        const newRows = rows.map((row) =>
          row.rfc === rfc ? { ...row, grupo: payload.join(", "), grupos: payload } : row
        );
        next[pageKey] = { ...pageInfo, rows: newRows };
      }
      return next;
    });

    // 2) Actualización optimista de ALERTAS paginadas (modo sin grupos)
    setAlertasByPage((prev) => {
      const next = { ...(prev || {}) };

      for (const [p, info] of Object.entries(next)) {
        const proveedores = Array.isArray(info?.proveedores) ? info.proveedores : [];
        if (proveedores.length === 0) continue;

        const updated = proveedores.map((row) =>
          row?.rfc === rfc ? { ...row, grupos: payload } : row
        );

        next[p] = { ...info, proveedores: updated };
      }

      return next;
    });

    //  3) Actualización optimista de ALERTAS todos (modo con grupos)
    setAlertasTodosProjected((prev) => {
      const next = { ...(prev || {}) };

      for (const [key, info] of Object.entries(next)) {
        const proveedores = Array.isArray(info?.proveedores) ? info.proveedores : [];
        if (proveedores.length === 0) continue;

        const updated = proveedores.map((row) =>
          row?.rfc === rfc ? { ...row, grupos: payload } : row
        );

        next[key] = { ...info, proveedores: updated };
      }

      return next;
    });

    //  4) (Opcional pero recomendado) revalidar desde API para quedar 100% consistente
    // - si el usuario tiene grupos => refresca /proveedores/todos
    // - si no tiene grupos => refresca la primera página (o la que uses)
    try {
      const myGroups = normalizeGroupsParam(me?.grupos);
      if (myGroups.length > 0) {
        await loadAlertasTodos({ force: true, grupos: myGroups });
      } else {
        await loadAlertas({ page: 1, force: true });
      }
    } catch {
      // si falla el refetch, al menos ya hicimos update optimista (UI se ve bien)
    }
  },
  [
    VITE_APP_BACKEND,
    VITE_PROVEEDORES_EDIT,
    me,
    loadAlertas,
    loadAlertasTodos,
  ]
);


  // =========================
  // PLANES
  // =========================
  const [plans, setPlans] = useState([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [plansError, setPlansError] = useState("");
  const [plansLoaded, setPlansLoaded] = useState(false);

  const loadPlans = useCallback(
    async ({ force = false } = {}) => {
      if (plansLoaded && !force) return plans;

      try {
        setPlansLoading(true);
        setPlansError("");

        const url = joinUrl(VITE_APP_BACKEND, VITE_GET_PLANS);
        const res = await fetch(url);
        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json().catch(() => ({}));
        const list = Array.isArray(data?.planes) ? data.planes : [];

        setPlans(list);
        setPlansLoaded(true);
        return list;
      } catch (e) {
        setPlansError(friendlyApiError(e?.message || "Error al cargar planes"));
        throw e;
      } finally {
        setPlansLoading(false);
      }
    },
    [plansLoaded, plans, VITE_APP_BACKEND, VITE_GET_PLANS]
  );

  const [myPlan, setMyPlan] = useState(null);
  const [myPlanLoading, setMyPlanLoading] = useState(false);
  const [myPlanError, setMyPlanError] = useState("");
  const [myPlanLoaded, setMyPlanLoaded] = useState(false);

  useEffect(() => {
    setMyPlan(null);
    setMyPlanLoaded(false);
    setMyPlanError("");
  }, []);

  const loadMyPlan = useCallback(
    async ({ force = false } = {}) => {
      if (myPlanLoaded && !force) return myPlan;

      try {
        setMyPlanLoading(true);
        setMyPlanError("");
        const token = requireBearer();
        const url = joinUrl(VITE_APP_BACKEND, VITE_GET_MY_PLAN);
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json().catch(() => null);
        setMyPlan(data || null);
        setMyPlanLoaded(true);
        return data || null;
      } catch (e) {
        setMyPlanError(friendlyApiError(e?.message || "Error al cargar tu plan"));
        throw e;
      } finally {
        setMyPlanLoading(false);
      }
    },
    [myPlanLoaded, myPlan, VITE_APP_BACKEND, VITE_GET_MY_PLAN]
  );

  // =========================
  // FAQS
  // =========================
  const [faqs, setFaqs] = useState([]);
  const [faqsLoading, setFaqsLoading] = useState(false);
  const [faqsError, setFaqsError] = useState("");
  const [faqsLoaded, setFaqsLoaded] = useState(false);

 const loadFaqs = useCallback(
    async ({ force = false } = {}) => {
      if (faqsLoaded && !force) return faqs;

      try {
        setFaqsLoading(true);
        setFaqsError("");

        // USA LA NUEVA VARIABLE AQUÍ
        const url = joinUrl(VITE_APP_BACKEND, VITE_GET_FAQS);
        const res = await fetch(url, { method: "GET" });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json().catch(() => []);
        const list = Array.isArray(data) ? data : [];

        setFaqs(list);
        setFaqsLoaded(true);
        return list;
      } catch (e) {
        setFaqs([]);
        setFaqsLoaded(false);
        setFaqsError(friendlyApiError(e?.message || "Error cargando FAQs"));
        throw e;
      } finally {
        setFaqsLoading(false);
      }
    },
    [VITE_APP_BACKEND, VITE_GET_FAQS, faqsLoaded, faqs]
  );

  // =========================
  // USUARIOS
  // =========================
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");
  const [usersLoaded, setUsersLoaded] = useState(false);

  const loadUsers = useCallback(
    async ({ force = false } = {}) => {
      const token = getBearerToken();
      if (!token) {
        setUsers([]);
        setUsersLoaded(false);
        setUsersError("No hay sesión activa. Inicia sesión para ver usuarios.");
        return [];
      }

      if (usersLoaded && !force) return users;

      try {
        setUsersLoading(true);
        setUsersError("");

        const url = joinUrl(VITE_APP_BACKEND, VITE_AUTH_USERS);
        const res = await fetch(url, {
          method: "GET",
          headers: {
            accept: "application/json",
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
        }

        const data = await res.json().catch(() => []);
        const list = Array.isArray(data) ? data : [];
        setUsers(list);
        setUsersLoaded(true);
        return list;
      } catch (e) {
        setUsers([]);
        setUsersLoaded(false);
        setUsersError(friendlyApiError(e?.message || "Error cargando usuarios"));
        throw e;
      } finally {
        setUsersLoading(false);
      }
    },
    [VITE_APP_BACKEND, usersLoaded, users]
  );

  const createUser = useCallback(
    async (payload) => {
      const token = getBearerToken();
      if (!token) throw new Error("No hay sesión activa.");

      const url = joinUrl(VITE_APP_BACKEND, VITE_CREATE_USER);

      const res = await fetch(url, {
        method: "POST",
        headers: {
          accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload || {}),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        let detailMessage = "";
        try {
          const data = txt ? JSON.parse(txt) : null;
          if (data?.detail) {
            if (Array.isArray(data.detail)) {
              detailMessage = data.detail.map((e) => e.msg || JSON.stringify(e)).join(". ");
            } else {
              detailMessage = typeof data.detail === "string" ? data.detail : String(data.detail);
            }
          }
        } catch {
          detailMessage = friendlyApiError(txt || `HTTP ${res.status}`);
        }
        throw new Error(detailMessage || `Error al crear usuario (${res.status})`);
      }

      const created = await res.json().catch(() => null);

      await loadUsers({ force: true });
      return created;
    },
    [VITE_APP_BACKEND, loadUsers]
  );

  const updateUser = useCallback(
    async (userId, payload) => {
      const token = getBearerToken();
      if (!token) throw new Error("No hay sesión activa.");
      if (!userId) throw new Error("Falta userId.");

      const url = joinUrl(
        VITE_APP_BACKEND,
        `${VITE_AUTH_USERS}/${encodeURIComponent(userId)}`
      );

      const res = await fetch(url, {
        method: "PUT",
        headers: {
          accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload || {}),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
      }

      const updated = await res.json().catch(() => null);

      if (updated && typeof updated === "object") {
        setUsers((prev) =>
          prev.map((u) => (u?.id === userId ? { ...u, ...updated } : u))
        );
      } else {
        await loadUsers({ force: true });
      }

      return updated;
    },
    [VITE_APP_BACKEND, loadUsers]
  );

  const assignGroupsToUser = useCallback(
    async (userId, gruposArray = []) => {
      const token = getBearerToken();
      if (!token) throw new Error("No hay sesión activa.");
      if (!userId) throw new Error("Falta userId.");

      const url = joinUrl(
        VITE_APP_BACKEND,
        `/api/v1/auth/users/${encodeURIComponent(userId)}/grupos`
      );

      const res = await fetch(url, {
        method: "PUT",
        headers: {
          accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          grupos: Array.isArray(gruposArray) ? gruposArray : [],
        }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
      }

      setUsers((prev) =>
        prev.map((u) => (u?.id === userId ? { ...u, grupos: gruposArray } : u))
      );

      return true;
    },
    [VITE_APP_BACKEND]
  );

  // ---------- ACTUALIZACIÓN AUTOMÁTICA DESACTIVADA (Opción C) ----------
  // El usuario actualiza manualmente con el botón de refresh del dashboard.
  // Polling y visibilitychange desactivados; modal de inactividad opcional en DashboardPage.

  // Limpiar caché del context al cerrar sesión (cambiar de cuenta)
  const clearCache = useCallback(() => {
    setMe(null);
    setMeError("");
    setTenantMe(null);
    setTenantMeError("");
    setStats(null);
    setStatsError("");
    setAlertasByPage({});
    setAlertasError("");
    setAlertasTodosProjected({});
    setAlertasTodosError("");
    setConciliacionesByPage({});
    setConciliacionesError("");
    setRfcsByKey({});
    setRfcsError("");
    setArchivadosByPage({});
    setArchivadosError("");
    setGrupos([]);
    setGruposError("");
    setGruposLoaded(false);
    setPlans([]);
    setPlansError("");
    setPlansLoaded(false);
    setMyPlan(null);
    setMyPlanError("");
    setMyPlanLoaded(false);
    setFaqs([]);
    setFaqsError("");
    setFaqsLoaded(false);
    setUsers([]);
    setUsersError("");
    setUsersLoaded(false);
  }, []);

  const value = {
    // stats
    stats: stats || {
      total_rfcs: 0,
      limite_rfcs: 0,
      alertas: 0,
      porcentaje_uso: 0,
      fecha_ultima_conciliacion: null,
    },
    statsLoading,
    statsError,
    loadStats,

    // alertas paginadas (sin grupos)
    alertasByPage,
    alertasLoading,
    alertasError,
    loadAlertas,

    // alertas todos (con grupos)
    alertasTodosProjected,
    alertasTodosLoading,
    alertasTodosError,
    loadAlertasTodos,

    // conciliaciones
    conciliacionesByPage,
    conciliacionesLoading,
    conciliacionesError,
    loadConciliaciones,

    // rfcs
    rfcsByPage: rfcsByKey,
    rfcsLoading,
    rfcsError,
    loadRfcs,

    // archivados
    archivadosByPage,
    archivadosLoading,
    archivadosError,
    loadArchivados,

    // proveedores
    deleteProveedorGlobal,
    addProveedoresGlobal,
    archivarRfc,
    desarchivarRfc,

    // grupos
    grupos,
    gruposLoading,
    gruposError,
    loadGrupos,
    createGrupo,
    assignGrupoToRfc,

    // tenant me
    tenantMe,
    tenantMeLoading,
    tenantMeError,
    loadTenantMe,
    updateTenantMe,

    // me (usuario)
    me,
    meLoading,
    meError,
    loadMe,
    updateMe,

    // planes
    plans,
    plansLoading,
    plansError,
    plansLoaded,
    loadPlans,

    myPlan,
    myPlanLoading,
    myPlanError,
    myPlanLoaded,
    loadMyPlan,

    users,
    usersLoading,
    usersError,
    usersLoaded,
    loadUsers,
    createUser,
    updateUser,
    assignGroupsToUser,

    faqs,
    faqsLoading,
    faqsError,
    faqsLoaded,
    loadFaqs,

    // helpers (si los ocupas en UI)
    getBearerHeaders,
    clearCache,
  };

  return (
    <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
  );
}
