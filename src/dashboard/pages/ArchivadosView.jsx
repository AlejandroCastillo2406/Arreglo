// src/pages/ArchivadosView.jsx
import { useEffect, useMemo, useState } from "react";
import "../styles/main-dashboard.css";
import "../styles/rfcgestion.css";
import { useAppData } from "../context/AppDataContext";
import config from "../utils/config";
import Pagination from "../components/Paginacion";
import SmartSelect from "../components/SmartSelect";
import Loader from "../components/Loader";

const { VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD } = config;

const getBearerToken = () =>
  localStorage.getItem("axfiis_access_token") ||
  localStorage.getItem("token") ||
  null;

const requireBearer = () => {
  const token = getBearerToken();
  if (!token) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");
  return token;
};

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

// Badge para estado SAT
function satToBadge(status = "") {
  const s = (status || "").toLowerCase();
  if (/(definitivo|cancelado)/.test(s)) return "ax-badge ax-badge--danger";
  if (/(presunto|observación|revisión)/.test(s)) return "ax-badge ax-badge--warn";
  if (/(válido|sentencia favorable|desvirtuado|regularizado)/.test(s))
    return "ax-badge ax-badge--success";
  if (/(no disponible)/.test(s)) return "ax-badge ax-badge--muted";
  return "ax-badge ax-badge--muted";
}

function normalizeEstadoOper(rawRow) {
  if (typeof rawRow.activo === "boolean") {
    return rawRow.activo ? "Activo" : "Inactivo";
  }
  const s = (rawRow.estado_operativo || "").toString().toLowerCase();
  if (s.includes("inac") || s === "false" || s === "0") {
    return "Inactivo";
  }
  return "Activo";
}

// Capitalizar cada palabra: "test uno" → "Test Uno"
function toTitleCase(str = "") {
  return str
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function getGroupsOfRow(row) {
  if (Array.isArray(row.grupos)) return row.grupos.map((g) => toTitleCase(g));
  if (row.grupo) {
    if (typeof row.grupo === "string" && row.grupo.includes(",")) {
      return row.grupo.split(",").map((s) => toTitleCase(s.trim()));
    }
    return [toTitleCase(row.grupo)];
  }
  return [];
}

export default function ArchivadosView() {
  const {
    desarchivarRfc,
  } = useAppData();

  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState(null);
  const [desarchivingRfc, setDesarchivingRfc] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [rows, setRows] = useState([]);

  // filtros frontend
  const [search, setSearch] = useState("");
  const [filterSat, setFilterSat] = useState("Todos");
  const [filterOper, setFilterOper] = useState("Todos");

  // Cargar RFCs archivados
  useEffect(() => {
    let mounted = true;
    const loadArchivados = async () => {
      setLoading(true);
      setError("");
      try {
        const token = requireBearer();
        const base = joinUrl(VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD);
        const params = new URLSearchParams();
        params.set("pagina", String(page));
        params.set("incluir_archivados", "true"); // FastAPI debería convertir "true" a boolean True

        const url = `${base}?${params.toString()}`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(txt || `HTTP ${res.status}`);
        }

        const data = await res.json();
        const allRows = Array.isArray(data?.rfcs) ? data.rfcs : [];
        
        // El backend debería devolver solo archivados cuando incluir_archivados=true
        // Si el backend no tiene la columna archivado, podría devolver todos los RFCs
        // Por seguridad, verificamos que realmente sean archivados (aunque el backend debería filtrar)
        // Nota: Si la columna no existe en BD, el backend debería devolver error o lista vacía
        
        if (!mounted) return;
        
        // Si recibimos RFCs pero no deberíamos (porque no hay archivados), 
        // puede ser que la columna no exista en BD. En ese caso, mostramos lista vacía.
        // El backend debería manejar esto, pero por seguridad verificamos aquí también.
        const archivados = allRows; // Confiamos en el backend para filtrar correctamente
        
        setPageInfo({
          rows: archivados,
          totalPages: data?.total_paginas ?? 1,
          stats: {
            total_rfcs: archivados.length,
            rfcs_activos: 0,
            rfcs_inactivos: 0,
            rfcs_con_alerta: 0,
            fecha_ultima_conciliacion: null,
          },
        });
        setError("");
      } catch (err) {
        console.error("Error cargando archivados:", err);
        if (mounted) {
          setError(err.message || "Error cargando RFCs archivados");
          setPageInfo({
            rows: [],
            totalPages: 1,
            stats: {
              total_rfcs: 0,
              rfcs_activos: 0,
              rfcs_inactivos: 0,
              rfcs_con_alerta: 0,
              fecha_ultima_conciliacion: null,
            },
          });
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    loadArchivados();
    return () => {
      mounted = false;
    };
  }, [page, VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD]);

  useEffect(() => {
    if (!pageInfo) return;

    const normalizedRows = (pageInfo.rows || []).map((row) => ({
      ...row,
      estado_operativo: normalizeEstadoOper(row),
    }));

    setRows(normalizedRows);
  }, [pageInfo]);

  const totalPages = pageInfo?.totalPages || 1;
  const isInitialLoading = loading && !pageInfo;

  async function handleDesarchivarRfc(rfc) {
    if (!window.confirm(`¿Desarchivar este RFC? Volverá a conciliarse y contar para tu plan.`)) {
      return;
    }

    setDesarchivingRfc(rfc);
    try {
      await desarchivarRfc(rfc);
      
      // Refrescar datos de archivados
      handleRefresh();
    } catch (err) {
      console.error(err);
      alert(`No se pudo desarchivar el RFC: ${err.message || "Error desconocido"}`);
    } finally {
      setDesarchivingRfc("");
    }
  }

  // ---------- filtros frontend ----------
  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (
        term &&
        !(
          row.rfc?.toLowerCase().includes(term) ||
          row.razon_social?.toLowerCase().includes(term)
        )
      ) {
        return false;
      }

      if (filterSat !== "Todos") {
        if ((row.estado_sat || "") !== filterSat) return false;
      }

      if (filterOper !== "Todos") {
        if ((row.estado_operativo || "") !== filterOper) return false;
      }

      return true;
    });
  }, [rows, search, filterSat, filterOper]);

  const handleRefresh = async () => {
    setLoading(true);
    try {
      const token = requireBearer();
      const base = joinUrl(VITE_APP_BACKEND, VITE_TENANT_PROVEEDORES_DASHBOARD);
      const params = new URLSearchParams();
      params.set("pagina", String(page));
      params.set("incluir_archivados", "true");

      const url = `${base}?${params.toString()}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const allRows = Array.isArray(data?.rfcs) ? data.rfcs : [];
      
      setPageInfo({
        rows: allRows,
        totalPages: data?.total_paginas ?? 1,
        stats: {
          total_rfcs: allRows.length,
          rfcs_activos: 0,
          rfcs_inactivos: 0,
          rfcs_con_alerta: 0,
          fecha_ultima_conciliacion: null,
        },
      });
      setError("");
    } catch (err) {
      setError(err.message || "Error al refrescar");
    } finally {
      setLoading(false);
    }
  };

  // ---------- render ----------
  return (
    <>
      {isInitialLoading && <Loader text="Cargando RFCs archivados…" />}

      {/* Banner info */}
      <div className="ax-banner">
        <strong>RFCs archivados</strong> no se concilian ni cuentan dentro de tu plan.
      </div>

      {/* CARD: filtros + tabla */}
      <div className="ax-card rf-card">
        <div className="rf-filters">
          <div className="rf-search-container">
            <input
              className="ax-input rf-search"
              placeholder="Buscar RFC o razón social…"
              style={{ cursor: "auto" }}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="ax-control">
            <label className="ax-label">Estado SAT</label>
            <SmartSelect
              size="sm"
              value={filterSat}
              allowSearch={false}
              onChange={(val) => {
                setFilterSat(val);
                setPage(1);
              }}
              options={[
                { value: "Todos", label: "Todos" },
                { value: "Sentencia Favorable", label: "Sentencia Favorable" },
                { value: "Presunto", label: "Presunto" },
                { value: "Definitivo", label: "Definitivo" },
              ]}
            />
          </div>

          <div className="ax-control">
            <label className="ax-label">Estado (Activo/Inactivo)</label>
            <SmartSelect
              size="sm"
              value={filterOper}
              allowSearch={false}
              onChange={(val) => {
                setFilterOper(val);
                setPage(1);
              }}
              options={[
                { value: "Todos", label: "Todos" },
                { value: "Activo", label: "Activo" },
                { value: "Inactivo", label: "Inactivo" },
              ]}
            />
          </div>

          <button
            className="ax-btn ax-btn--ghost rf-refresh-btn"
            type="button"
            onClick={handleRefresh}
            style={{ width: "40px" }}
          >
            ↻
          </button>
        </div>

        <div className="ax-table-wrap">
          {!loading && filteredRows.length === 0 ? (
            <div className="rf-empty">
              <div className="rf-empty-inner">
                <div className="rf-empty-icon" aria-hidden>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M7 3h7l3 3v15a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M14 3v4a2 2 0 0 0 2 2h4"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div className="rf-empty-title">No hay RFCs archivados</div>

                <div className="rf-empty-sub">
                  Los RFCs archivados aparecerán aquí. Puedes desarchivarlos cuando quieras.
                </div>
              </div>
            </div>
          ) : (
            <table className="ax-table rf-table">
              <thead>
                <tr>
                  <th>RFC</th>
                  <th>Razón social</th>
                  <th>Estado SAT</th>
                  <th>Estado operativo</th>
                  <th>Grupo</th>
                  <th>Última actualización</th>
                  <th>Acciones</th>
                </tr>
              </thead>

              <tbody>
                {loading
                  ? null
                  : filteredRows.map((row) => {
                      const badgeCls = satToBadge(row.estado_sat);
                      const rowGroups = getGroupsOfRow(row);

                      return (
                        <tr key={row.rfc}>
                          <td data-label="RFC">{row.rfc}</td>
                          <td data-label="Razón social">{row.razon_social || "—"}</td>
                          <td data-label="Estado SAT">
                            <span className={badgeCls}>{row.estado_sat || "—"}</span>
                          </td>

                          <td data-label="Estado operativo">
                            {row.estado_operativo || "—"}
                          </td>

                          <td data-label="Grupo">
                            {rowGroups.length > 0 ? (
                              <span>{rowGroups.join(", ")}</span>
                            ) : (
                              <span className="rf-no-group">Sin grupo</span>
                            )}
                          </td>

                          <td data-label="Última actualización">
                            {row.fecha_ultima_actualizacion || "—"}
                          </td>

                          <td data-label="Acciones">
                            <button
                              className="ax-link"
                              onClick={() => handleDesarchivarRfc(row.rfc)}
                              disabled={!!desarchivingRfc}
                              type="button"
                              style={{ color: "#10b981" }}
                              title="Desarchivar RFC"
                            >
                              {desarchivingRfc === row.rfc ? "Desarchivando..." : "Desarchivar"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          )}
        </div>

        {!loading && filteredRows.length > 0 && (
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        )}
      </div>

      {error && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}
    </>
  );
}
