// src/pages/RFCSView.jsx
import { useEffect, useMemo, useState } from "react";
import "../styles/main-dashboard.css";
import "../styles/rfcgestion.css";
import { useAuth } from "../context/AuthContext";
import { useAppData } from "../context/AppDataContext";
import config from "../utils/config";
import Pagination from "../components/Paginacion";
import SmartSelect from "../components/SmartSelect";
import Loader from "../components/Loader";

const { VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT } = config;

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
  if (/(presunto|observación|revisión)/.test(s))
    return "ax-badge ax-badge--warn";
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

/** ================== PÁGINA PRINCIPAL ================== */

export default function TusRfcsView({ setTab }) {
  const { user } = useAuth();
  const tenant_api_key = user?.tenant_api_key || null;

  const {
    rfcsByPage,
    rfcsLoading,
    rfcsError,
    loadRfcs,
    deleteProveedorGlobal,
    // grupos desde el contexto (cacheados)
    grupos,
    gruposLoading,
    gruposError,
    loadGrupos,
    createGrupo,
    assignGrupoToRfc,
  } = useAppData();

  const [page, setPage] = useState(1);
  const [removingRfc, setRemovingRfc] = useState("");

  const [stats, setStats] = useState({
    total_rfcs: 0,
    rfcs_activos: 0,
    rfcs_inactivos: 0,
    rfcs_con_alerta: 0,
    fecha_ultima_conciliacion: null,
  });
  const [rows, setRows] = useState([]);

  // filtros frontend (persisten entre páginas)
  const [search, setSearch] = useState("");
  const [filterSat, setFilterSat] = useState("Todos");
  const [filterOper, setFilterOper] = useState("Todos");

  // Cargar página actual (usa cache del contexto)
  useEffect(() => {
    loadRfcs({ page }).catch(() => {});
  }, [loadRfcs, page]);

  useEffect(() => {
    // Solo pedimos grupos si aún no hay nada en memoria
    if (!grupos || grupos.length === 0) {
      loadGrupos?.({}).catch(() => {});
    }
  }, [grupos, loadGrupos]);


  // Cuando cambia el cache de esa página → actualizar rows + stats locales
  useEffect(() => {
    const pageData = rfcsByPage[page];
    if (!pageData) return;

    const normalizedRows = (pageData.rows || []).map((row) => ({
      ...row,
      estado_operativo: normalizeEstadoOper(row),
    }));

    setRows(normalizedRows);
    setStats(
      pageData.stats || {
        total_rfcs: 0,
        rfcs_activos: 0,
        rfcs_inactivos: 0,
        rfcs_con_alerta: 0,
        fecha_ultima_conciliacion: null,
      }
    );
  }, [rfcsByPage, page]);

  const totalPages = rfcsByPage[page]?.totalPages || 1;
  const isInitialLoading = rfcsLoading && !rfcsByPage[page];

  // ---------- helpers backend ----------

  async function updateEstado(rfc, nuevoEstadoTexto) {
    const activo = nuevoEstadoTexto === "Activo";

    const prevRow = rows.find((r) => r.rfc === rfc);
    const prevActivo = prevRow ? prevRow.estado_operativo === "Activo" : null;

    try {
      const base = joinUrl(VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT);
      const url = `${base}/${encodeURIComponent(rfc)}/estado`;

      const res = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(tenant_api_key ? { "x-api-key": tenant_api_key } : {}),
        },
        body: JSON.stringify({ activo }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      setRows((prev) =>
        prev.map((row) =>
          row.rfc === rfc
            ? { ...row, estado_operativo: nuevoEstadoTexto, activo }
            : row
        )
      );

      if (prevActivo !== null && prevActivo !== activo) {
        setStats((prev) => ({
          ...prev,
          rfcs_activos: (prev.rfcs_activos || 0) + (activo ? 1 : -1),
          rfcs_inactivos: (prev.rfcs_inactivos || 0) + (activo ? -1 : 1),
        }));
      }
    } catch (e) {
      console.error(e);
      alert("No se pudo actualizar el estado operativo.");
    }
  }

  async function deleteProveedor(rfc) {
    if (
      !window.confirm(
        `¿Eliminar el proveedor ${rfc}? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }

    const row = rows.find((r) => r.rfc === rfc);
    const esActivo = row ? row.estado_operativo === "Activo" : false;

    setRemovingRfc(rfc);

    setTimeout(async () => {
      try {
        await deleteProveedorGlobal(rfc, { wasActive: esActivo });
      } catch (err) {
        console.error(err);
        alert("No se pudo eliminar el proveedor.");
      } finally {
        setRemovingRfc("");
      }
    }, 250);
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
    try {
      const pageInfo = await loadRfcs({ page, force: true });
      if (pageInfo?.stats) setStats(pageInfo.stats);
      if (pageInfo?.rows) {
        setRows(
          pageInfo.rows.map((row) => ({
            ...row,
            estado_operativo: normalizeEstadoOper(row),
          }))
        );
      }
      // refrescar grupos:
      // await loadGrupos({ force: true });
    } catch {
    }
  };

  // ---------- render ----------

  return (
    <>
      {isInitialLoading && <Loader text="Cargando tus RFCs…" />}

      {/* Banner info */}
      <div className="ax-banner">
        <strong>Solo los RFCs activos</strong> se concilian y cuentan dentro
        de tu plan.
      </div>

      {/* KPIs */}
      <div className="ax-grid ax-grid--four">
        <div className="ax-card ax-kpi">
          <div>
            <div className="ax-kpi-label">RFCs totales</div>
            <div className="ax-kpi-value">{stats.total_rfcs}</div>
          </div>
        </div>
        <div className="ax-card ax-kpi">
          <div>
            <div className="ax-kpi-label">Activos</div>
            <div className="ax-kpi-value">{stats.rfcs_activos}</div>
          </div>
        </div>
        <div className="ax-card ax-kpi">
          <div>
            <div className="ax-kpi-label">Con alerta</div>
            <div className="ax-kpi-value">{stats.rfcs_con_alerta}</div>
          </div>
        </div>
        <div className="ax-card ax-kpi">
          <div>
            <div className="ax-kpi-label">Última conciliación</div>
            <div className="ax-kpi-value">
              {stats.fecha_ultima_conciliacion || "—"}
            </div>
          </div>
        </div>
      </div>

      {/* CARD: filtros + tabla */}
      <div className="ax-card rf-card">
        {/* Filtros + botón refresh */}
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

        {/* Tabla principal */}
        <div className="ax-table-wrap">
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
              {rfcsLoading && (
                <tr>
                  <td colSpan={7}>Cargando…</td>
                </tr>
              )}

              {!rfcsLoading && filteredRows.length === 0 && (
                <tr>
                  <td colSpan={7}>Sin RFCs que coincidan con el filtro.</td>
                </tr>
              )}

                            {!rfcsLoading &&
                filteredRows.map((row) => {
                  const badgeCls = satToBadge(row.estado_sat);
                  return (
                    <tr
                      key={row.rfc}
                      className={
                        row.rfc === removingRfc ? "rf-row-removing" : ""
                      }
                    >
                      <td data-label="RFC">{row.rfc}</td>

                      <td data-label="Razón social">
                        {row.razon_social || "—"}
                      </td>

                      <td data-label="Estado SAT">
                        <span className={badgeCls}>
                          {row.estado_sat || "—"}
                        </span>
                      </td>

                      {/* Estado operativo con SmartSelect */}
                      <td data-label="Estado operativo">
                        <SmartSelect
                          size="sm"
                          value={row.estado_operativo || "Activo"}
                          allowSearch={false}
                          forceDown
                          onChange={(nuevoEstado) =>
                            updateEstado(row.rfc, nuevoEstado)
                          }
                          options={[
                            { value: "Activo", label: "Activo" },
                            { value: "Inactivo", label: "Inactivo" },
                          ]}
                        />
                      </td>

                      {/* Grupo con SmartSelect (buscar + crear) */}
                      <td data-label="Grupo">
                        <SmartSelect
                          size="sm"
                          value={toTitleCase(row.grupo || "")}
                          placeholder="Sin grupo"
                          options={[
                            { value: "", label: "Sin grupo" },
                            ...(Array.isArray(grupos)
                              ? grupos.map((g) => {
                                  const name = toTitleCase(
                                    g.nombre_grupo || g.nombre || ""
                                  );
                                  return {
                                    value: name,
                                    label: name,
                                  };
                                })
                              : []),
                          ]}
                          allowSearch
                          allowCreate
                          disabled={gruposLoading || !tenant_api_key}
                          onCreate={async (label) => {
                            const nombre = toTitleCase(label);
                            const nuevo = await createGrupo(nombre);
                            const finalName = toTitleCase(
                              (nuevo &&
                                (nuevo.nombre_grupo ||
                                  nuevo.nombre ||
                                  nuevo.name)) ||
                                nombre
                            );
                            await assignGrupoToRfc(row.rfc, finalName);
                            return finalName;
                          }}
                          onChange={async (val) => {
                            const nombre = toTitleCase(val || "");
                            try {
                              await assignGrupoToRfc(row.rfc, nombre);
                            } catch (e) {
                              console.error(e);
                              alert("No se pudo actualizar el grupo.");
                            }
                          }}
                        />
                      </td>

                      <td data-label="Última actualización">
                        {row.fecha_ultima_actualizacion || "—"}
                      </td>

                      <td data-label="Acciones">
                        <button
                          className="ax-link rf-danger"
                          onClick={() => deleteProveedor(row.rfc)}
                        >
                          Eliminar
                        </button>
                      </td>
                    </tr>
                  );
                })}

            </tbody>
          </table>
        </div>

        {/* Paginación */}
        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </div>

      {rfcsError && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {rfcsError}
        </div>
      )}

      {gruposError && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {gruposError}
        </div>
      )}

      <div className="rf-legal">
        © 2025 Axfiis — Cumple con NOM-151 y tokenización HMAC
      </div>
    </>
  );
}
