// src/pages/DashboardPage.jsx
// Página principal del dashboard: muestra métricas y alertas recientes
import React, { useEffect, useState, useMemo, useRef, useCallback } from "react";
import "../styles/main-dashboard.css";
import Pagination from "../components/Paginacion";
import RFCHistoricoModal from "../components/RFCHistoricoModal";
import ExcedentesModal from "../components/ExcedentesModal";
import PlanExpiredModal from "../components/PlanExpiredModal";
import ConfirmModal from "../components/ConfirmModal";
import { useAuth } from "../context/AuthContext";
import { useAppData } from "../context/AppDataContext";
import Loader from "../components/Loader";
import { Link } from "react-router-dom";
import InfoTooltip from "../components/InfoTooltip";
import { RefreshCw } from "lucide-react";
import TusRfcsView from "./RFCSView";

function statusToBadge(status = "") {
  const s = (status || "").toLowerCase();
  if (/(definitivo|cancelado)/.test(s))
    return { cls: "ax-badge ax-badge--danger", text: status };
  if (/(presunto|observación|revisión)/.test(s))
    return { cls: "ax-badge ax-badge--warn", text: status };
  if (/(válido|sentencia favorable|desvirtuado|regularizado)/.test(s))
    return { cls: "ax-badge ax-badge--success", text: status };
  if (/(no disponible)/.test(s))
    return { cls: "ax-badge ax-badge--muted", text: status };
  return { cls: "ax-badge ax-badge--muted", text: status || "Desconocido" };
}

function fmtSatVersion(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso; // fallback si viene raro

  // Formato corto, bonito y consistente para MX
  return d.toLocaleString("es-MX", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DashboardPage() {
  const {
    me,
    meLoading,
    loadMe,

    stats,
    statsLoading,
    statsError,
    loadStats,

    alertasByPage,
    alertasLoading,
    alertasError,
    loadAlertas,

    alertasTodosProjected,
    alertasTodosLoading,
    alertasTodosError,
    loadAlertasTodos,

    tenantMe,
    loadTenantMe,

    loadGrupos,
  } = useAppData();

  const { logout } = useAuth();

  // pagination (solo sin grupos)
  const [page, setPage] = useState(1);

  // modals
  const [rfcOpen, setRfcOpen] = useState("");
  const [excedentesOpen, setExcedentesOpen] = useState(false);
  const [planExpiredOpen, setPlanExpiredOpen] = useState(false);
  const [inactivityModalOpen, setInactivityModalOpen] = useState(false);
  const [refreshLoading, setRefreshLoading] = useState(false);
  const lastActivityRef = useRef(Date.now());

  // sorting
  const [sortField, setSortField] = useState("fecha"); // 'rfc' | 'estatus' | 'fecha'
  const [sortDir, setSortDir] = useState("desc"); // 'asc' | 'desc'

  // groups UI (solo con grupos)
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [openGroups, setOpenGroups] = useState({});
  const [groupsDropdownOpen, setGroupsDropdownOpen] = useState(false);

  useEffect(() => {
    loadMe?.().catch(() => {});
  }, [loadMe]);

  const myGroups = Array.isArray(me?.grupos) ? me.grupos : [];
  const hasGroups = myGroups.length > 0;

  // Función para obtener nombre del rol
  const rolIdToName = (rolId) => {
    switch (rolId) {
      case "5412add3-0078-45fb-a1cd-5b85fdd9b3e3":
        return "Admin";
      case "211fd472-faa1-423e-b309-9e8fd6ee8c93":
        return "Editor";
      case "5113b807-e6ff-4c09-806a-e24c5df418a5":
        return "Viewer";
      default:
        return "—";
    }
  };

  // Verificar si es Viewer o Editor
  const roleName = useMemo(() => rolIdToName(me?.rol_id), [me?.rol_id]);
  const isViewerOrEditor = ["Viewer", "Editor"].includes(roleName);
  const isEditor = roleName === "Editor";
  // Ocultar excedentes si tiene grupos O si es Viewer/Editor (sin grupos)
  const shouldHideExcedentes = hasGroups || isViewerOrEditor;

  // Editor sin grupos: cargar grupos del tenant para que aparezcan en la tabla (RFCSView)
  useEffect(() => {
    if (isEditor && !hasGroups && loadGrupos) {
      loadGrupos({ force: true }).catch(() => {});
    }
  }, [isEditor, hasGroups, loadGrupos]);

  const gruposKey = useMemo(() => {
    return [...myGroups].sort((a, b) => a.localeCompare(b)).join(",");
  }, [myGroups]);

  // TenantMe (para plan expired banner) 
  useEffect(() => {
    loadTenantMe().catch(() => {});
  }, [loadTenantMe]);

  // plan expired check
  useEffect(() => {
    if (hasGroups) {
      setPlanExpiredOpen(false);
      return;
    }

    if (tenantMe && tenantMe.fecha_fin_plan) {
      const fechaFin = new Date(tenantMe.fecha_fin_plan);
      const hoy = new Date();
      setPlanExpiredOpen(hoy > fechaFin);
    }
  }, [tenantMe, hasGroups]);


  const isFreePlan = Number(tenantMe?.plan_id) === 5;

  // stats SOLO si NO tiene grupos
  useEffect(() => {
    if (hasGroups) return;
    loadStats().catch(() => {});
  }, [loadStats, hasGroups]);

  // cargar alertas según modo
  useEffect(() => {
    // si todavía está cargando me, espera (opcional)
    if (!me && meLoading) return;

    if (hasGroups) {
      loadAlertasTodos({ grupos: myGroups }).catch(() => {});
    } else {
      loadAlertas({ page }).catch(() => {});
    }
  }, [
    hasGroups,
    gruposKey,
    me,
    meLoading,
    page,
    loadAlertas,
    loadAlertasTodos,
    myGroups,
  ]);

  // init UI de grupos: seleccionados + abiertos por default
  useEffect(() => {
    if (!hasGroups) return;

    setSelectedGroups(myGroups);

    const openMap = {};
    myGroups.forEach((g) => (openMap[g] = true));
    setOpenGroups(openMap);

  }, [hasGroups, gruposKey]);

  // ----------------- DATA SEGÚN MODO -----------------
  const currentPageData = alertasByPage?.[page] || {
    proveedores: [],
    totalPages: 1,
  };

  const todosData = gruposKey ? alertasTodosProjected?.[gruposKey] : null;

  const prov = hasGroups
    ? todosData?.proveedores || []
    : currentPageData?.proveedores || [];

  const totalPages = hasGroups ? 1 : currentPageData?.totalPages || 1;

  const isInitialLoading = hasGroups
    ? alertasTodosLoading && !todosData
    : alertasLoading && !alertasByPage?.[page];

  const versionSatRaw = hasGroups
    ? todosData?.version_sat || null
    : currentPageData.version_sat ||
      currentPageData.versionSat ||
      currentPageData?.meta?.version_sat ||
      null;

  const versionSatLabel = fmtSatVersion(versionSatRaw);

  // -------- ORDENAMIENTO DE LA TABLA --------
  const sortedProv = useMemo(() => {
    const copy = [...(prov || [])];
    const dirFactor = sortDir === "asc" ? 1 : -1;

    return copy.sort((a, b) => {
      let va, vb;

      if (sortField === "rfc") {
        va = (a.rfc || "").toString();
        vb = (b.rfc || "").toString();
        return va.localeCompare(vb, "es") * dirFactor;
      }

      if (sortField === "estatus") {
        // Usar estado_final si está disponible, sino estatus (compatibilidad)
        va = ((a.estado_final || a.estatus) || "").toString();
        vb = ((b.estado_final || b.estatus) || "").toString();
        return va.localeCompare(vb, "es") * dirFactor;
      }

      // sortField === 'fecha'
      va = a.fecha_agregado || "";
      vb = b.fecha_agregado || "";

      const da = va ? new Date(va) : null;
      const db = vb ? new Date(vb) : null;

      if (da && !isNaN(da) && db && !isNaN(db)) {
        return (da.getTime() - db.getTime()) * dirFactor;
      }
      return va.toString().localeCompare(vb.toString(), "es") * dirFactor;
    });
  }, [prov, sortField, sortDir]);

  const handleSort = (field) => {
    setSortField((prevField) => {
      if (prevField === field) {
        setSortDir((prevDir) => (prevDir === "asc" ? "desc" : "asc"));
        return prevField;
      }
      setSortDir("desc");
      return field;
    });
  };

  const renderSortIcon = (field) => {
    if (field !== sortField) return <span className="ax-th-sort-icon">↕</span>;
    return (
      <span className="ax-th-sort-icon">{sortDir === "asc" ? "↑" : "↓"}</span>
    );
  };

  // ----------------- STATS / EXCEDENTES (solo sin grupos) -----------------
  const usagePct = Math.max(
    0,
    Math.min(100, Number(stats?.porcentaje_uso) || 0)
  );
  const progressStyle = { width: `${usagePct}%` };
  const exceeded = Math.max(
    0,
    (stats?.total_rfcs || 0) - (stats?.limite_rfcs || 0)
  );
  const overLimit = exceeded > 0;
  const excedenteCostoUnit = 10;
  const feeEstimate =
    excedenteCostoUnit > 0 ? exceeded * excedenteCostoUnit : null;

  // ----------------- GROUPS UI HELPERS -----------------
  const toggleGroupOpen = (g) => {
    setOpenGroups((prev) => ({ ...(prev || {}), [g]: !prev?.[g] }));
  };

  const toggleSelectedGroup = (g) => {
    setSelectedGroups((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      if (list.includes(g)) return list.filter((x) => x !== g);
      return [...list, g];
    });
  };

  const selectAllGroups = () => setSelectedGroups(myGroups);
  const clearAllGroups = () => setSelectedGroups([]);

  const groupedProv = useMemo(() => {
    if (!hasGroups) return null;

    const map = new Map(); // groupName -> rows[]
    myGroups.forEach((g) => map.set(g, []));

    for (const row of prov || []) {
      const gs = Array.isArray(row?.grupos) ? row.grupos : [];
      for (const g of gs) {
        if (map.has(g)) map.get(g).push(row);
      }
    }

    const out = [];
    for (const g of myGroups) {
      if (!selectedGroups.includes(g)) continue;
      out.push([g, map.get(g) || []]);
    }
    return out;
  }, [hasGroups, prov, selectedGroups, gruposKey]);

  // Botón: fuerza recarga (según modo)
  const handleRefreshAll = useCallback(async () => {
    setRefreshLoading(true);
    try {
      if (hasGroups) {
        await loadAlertasTodos({ force: true, grupos: myGroups });
      } else {
        await Promise.all([
          loadStats({ force: true }),
          loadAlertas({ page, force: true }),
        ]);
      }
      lastActivityRef.current = Date.now();
    } catch {
      // errores ya se guardan en statsError/alertasError/alertasTodosError
    } finally {
      setRefreshLoading(false);
    }
  }, [hasGroups, myGroups, page, loadStats, loadAlertas, loadAlertasTodos]);

  // Actividad del usuario (para modal de inactividad)
  useEffect(() => {
    const updateActivity = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener("mousemove", updateActivity);
    window.addEventListener("keydown", updateActivity);
    window.addEventListener("click", updateActivity);
    return () => {
      window.removeEventListener("mousemove", updateActivity);
      window.removeEventListener("keydown", updateActivity);
      window.removeEventListener("click", updateActivity);
    };
  }, []);

  // Modal de inactividad: después de 5 min sin actividad (solo si la pestaña está visible)
  const INACTIVITY_MS = 5 * 60 * 1000;
  const CHECK_INTERVAL_MS = 60 * 1000;
  useEffect(() => {
    const id = setInterval(() => {
      if (document.hidden || inactivityModalOpen) return;
      if (Date.now() - lastActivityRef.current >= INACTIVITY_MS) {
        setInactivityModalOpen(true);
        lastActivityRef.current = Date.now();
      }
    }, CHECK_INTERVAL_MS);
    return () => clearInterval(id);
  }, [inactivityModalOpen]);

  return (
    <>
      {isInitialLoading && !(isEditor && !hasGroups) && (
        <Loader text="Cargando tu información.." />
      )}

      {/* Editor sin grupos: GET grupos del tenant y tabla de RFCs (editar/modificar) */}
      {isEditor && !hasGroups && (
        <TusRfcsView setTab={undefined} />
      )}

      {/* ============================
           MODO SIN GRUPOS: TODO IGUAL + columna "Grupos"
         ============================ */}
      {!shouldHideExcedentes && (
        <>
          {!overLimit && isFreePlan && (
            <div className="ax-alert ax-alert--info">
              <div className="ax-alert-content">
                <div className="ax-alert-title">
                  Estás en plan <strong>Free</strong>.
                </div>
                <div className="ax-alert-sub">
                  Actualiza tu plan para desbloquear más RFCs, conciliación
                  automática y mejores reportes.
                </div>
              </div>

              <div className="ax-alert-actions">
                <Link
                  to="/app/plan"
                  className="ax-btn ax-btn--dark ax-btn-concil"
                  style={{
                    textAlign: "center",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    textDecoration: "none",
                  }}
                >
                  Ver planes
                </Link>
              </div>
            </div>
          )}

          {overLimit && (
            <div className="ax-alert ax-alert--warn">
              <div className="ax-alert-content">
                <div className="ax-alert-title">
                  Has superado tu límite de RFCs:{" "}
                  <strong>
                    {stats.total_rfcs} / {stats.limite_rfcs}
                  </strong>
                </div>
                <div className="ax-alert-sub">
                  Solo los primeros {stats.limite_rfcs} se conciliarán
                  automáticamente. Tienes <strong>{exceeded}</strong> excedentes
                  pendientes de conciliación.
                </div>
              </div>
              <div className="ax-alert-actions">
                <Link
                  to="/app/plan"
                  className="ax-btn ax-btn--dark ax-btn-concil"
                  style={{
                    textAlign: "center",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    textDecoration: "none",
                  }}
                >
                  Actualizar plan
                </Link>
                <button
                  className="ax-btn ax-btn--ghost ax-btn-dr"
                  onClick={() => {
                    if (!shouldHideExcedentes) setExcedentesOpen(true);
                  }}
                >
                  Pagar excedentes
                  {feeEstimate != null
                    ? ` ($${feeEstimate.toLocaleString()})`
                    : ""}
                </button>
              </div>
            </div>
          )}

          {/* Métrica + CTA */}
          <div className="ax-card ax-card--row">
            <div>
              <p className="ax-card-label">
                {overLimit
                  ? "RFCs activos (plan excedido)"
                  : "Conciliaciones activas"}
              </p>
              <h2 className={`ax-metric ${overLimit ? "ax-metric--danger" : ""}`}>
                {statsLoading ? "—" : `${stats.total_rfcs ?? 0} RFCs`}
              </h2>
              <p className="ax-meta">
                Última conciliación:{" "}
                {stats.fecha_ultima_conciliacion
                  ? stats.fecha_ultima_conciliacion
                  : "—"}
              </p>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="ax-btn ax-btn--ghost ax-btn-dr"
                onClick={handleRefreshAll}
                disabled={refreshLoading}
                title="Actualizar datos del dashboard"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 14,
                }}
              >
                <RefreshCw
                  size={18}
                  style={{ flexShrink: 0 }}
                  className={refreshLoading ? "ax-spin" : undefined}
                />
                <span>Actualizar datos</span>
              </button>
            </div>
          </div>

          {/* Uso + Alertas */}
          <div className="ax-grid ax-grid--two">
            <div className="ax-card">
              <p className="ax-card-label">Uso de plan</p>
              <div
                className={`ax-stat-line ${overLimit ? "ax-metric--danger" : ""}`}
              >
                <strong>
                  {stats.total_rfcs ?? 0} / {stats.limite_rfcs ?? 0}
                </strong>
              </div>
              <div
                className={`ax-progress ${overLimit ? "ax-progress--over" : ""}`}
              >
                <div className="ax-progress-bar" style={progressStyle} />
              </div>
              {overLimit ? (
                <p className="ax-meta ax-meta--danger">
                  Has excedido tu plan por <strong>{exceeded}</strong> RFCs.
                </p>
              ) : (
                <p className="ax-meta">{usagePct}% del plan utilizado</p>
              )}
            </div>

            <div className="ax-card">
              <p className="ax-card-label">Alertas detectadas</p>
              <div
                className="ax-alert-count"
                style={{ color: stats.alertas > 0 ? "#dc2626" : "green" }}
              >
                {statsLoading ? "—" : stats.alertas ?? 0}
              </div>
              <p className="ax-meta">
                Proveedores en lista SAT (69-B / Definitivo)
              </p>
            </div>
          </div>

          {/* Tabla de alertas recientes (paginada) */}
          <div className="ax-card">
            <div
              className="ax-card-header"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <h3 className="ax-card-title" style={{ margin: 0 }}>
                Alertas recientes
              </h3>

              {/* versión SAT */}
              {versionSatLabel && (
                <span
                  className="ax-badge ax-badge--muted"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 10px",
                    fontSize: 12,
                    whiteSpace: "nowrap",
                  }}
                  title={versionSatRaw}
                >
                  Versión SAT: {versionSatLabel}
                </span>
              )}
            </div>

            <div className="ax-table-wrap">
              <table className="ax-table ax-table--dashboard">
                <thead>
                  <tr>
                    <th>
                      <button
                        type="button"
                        className="ax-th-sort"
                        onClick={() => handleSort("rfc")}
                      >
                        <span>RFC</span>
                        {renderSortIcon("rfc")}
                      </button>
                    </th>
                    <th>
                      <button
                        type="button"
                        className="ax-th-sort"
                        onClick={() => handleSort("estatus")}
                      >
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          Estatus
                          {/*  Solo desktop */}
                          <span className="ax-only-desktop">
                            <InfoTooltip
                              placement="bottom"
                              content={
                                <div>
                                  <div style={{ fontWeight: 800, marginBottom: 6 }}>
                                    ¿Qué significa?
                                  </div>
                                  <div>
                                    <strong>Definitivo:</strong> el SAT confirma el
                                    supuesto definitivo.
                                  </div>
                                  <div>
                                    <strong>Presunto:</strong> aparece como presunto
                                    hasta aclaración/desvirtuación.
                                  </div>
                                  <div>
                                    <strong>Desvirtuado:</strong> se aclaró y ya no
                                    aplica el supuesto.
                                  </div>
                                  <div>
                                    <strong>Sentencia favorable:</strong>{" "}
                                    resolución/judicial favorable al contribuyente.
                                  </div>
                                  <div>
                                    <strong>No disponible:</strong> No se encontró en
                                    la versión o no está disponible.
                                  </div>
                                </div>
                              }
                            />
                          </span>
                        </span>
                        {renderSortIcon("estatus")}
                      </button>
                    </th>

                    <th>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        Fuente
                        <span className="ax-only-desktop">
                          <InfoTooltip
                            placement="bottom"
                            content={
                              <div>
                                <div style={{ fontWeight: 800, marginBottom: 6 }}>
                                  Priorización de fuentes
                                </div>
                                <div>
                                  <strong>DOF:</strong> Diario Oficial de la Federación (tiene prioridad sobre SAT)
                                </div>
                                <div>
                                  <strong>SAT:</strong> Lista del SAT (Artículo 69-B)
                                </div>
                              </div>
                            }
                          />
                        </span>
                      </span>
                    </th>

                    <th>
                      <button
                        type="button"
                        className="ax-th-sort"
                        onClick={() => handleSort("fecha")}
                      >
                        <span>Fecha de ingreso</span>
                        {renderSortIcon("fecha")}
                      </button>
                    </th>

                    {/*  NUEVO: columna grupos */}
                    <th>Grupos</th>

                    <th>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {alertasLoading && (
                    <tr>
                      <td colSpan={6}>Cargando…</td>
                    </tr>
                  )}

                  {!alertasLoading && sortedProv.length === 0 && (
                    <tr>
                      <td colSpan={6}>Sin resultados</td>
                    </tr>
                  )}

                  {!alertasLoading &&
                    sortedProv.map((row, i) => {
                      // Usar estado_final si está disponible, sino estatus (compatibilidad)
                      const estadoMostrar = row.estado_final || row.estatus || "";
                      const fuenteMostrar = row.fuente_final || (row.estatus && row.estatus !== "No listado" ? "SAT" : null);
                      const badge = statusToBadge(estadoMostrar);
                      return (
                        <tr key={i}>
                          <td data-label="RFC">{row.rfc}</td>

                          <td data-label="Estatus">
                            <span className="ax-cell-inline">
                              <span className={badge.cls}>{badge.text}</span>

                              {/*  Solo móvil */}
                              <span className="ax-only-mobile">
                                <InfoTooltip
                                  ariaLabel="Qué significa este estatus"
                                  placement="top"
                                  content={(() => {
                                    const s = String(badge.text || "").toLowerCase();

                                    if (s.includes("definitivo"))
                                      return "Definitivo: el contribuyente está en la lista (69-B). Alto riesgo.";
                                    if (s.includes("presunto"))
                                      return "Presunto: está señalado, pero aún puede aclarar / desvirtuar en el proceso.";
                                    if (s.includes("desvirtuado"))
                                      return "Desvirtuado: el contribuyente acreditó operaciones; sale del supuesto.";
                                    if (s.includes("sentencia favorable"))
                                      return "Sentencia favorable: resolución/juez a favor del contribuyente.";
                                    if (s.includes("no disponible"))
                                      return "No disponible: no se encontró en la versión o no está disponible.";

                                    return "No se encontró en la versión o no está disponible";
                                  })()}
                                />
                              </span>
                            </span>
                          </td>

                          <td data-label="Fuente">
                            {fuenteMostrar ? (
                              <span 
                                style={{ 
                                  fontSize: "12px", 
                                  color: fuenteMostrar === "DOF" ? "#059669" : "#6b7280",
                                  fontWeight: 700,
                                  textTransform: "uppercase",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px"
                                }}
                                title={fuenteMostrar === "DOF" ? "Diario Oficial de la Federación (prioridad sobre SAT)" : "SAT - Lista del SAT (Artículo 69-B)"}
                              >
                                {fuenteMostrar}
                              </span>
                            ) : (
                              <span style={{ color: "#9ca3af" }}>—</span>
                            )}
                          </td>

                          <td data-label="Fecha de ingreso">
                            {row.fecha_agregado || "—"}
                          </td>

                          <td data-label="Grupos">
                            {Array.isArray(row.grupos) && row.grupos.length > 0
                              ? row.grupos.join(", ")
                              : "—"}
                          </td>

                          <td data-label="Acción">
                            <button
                              className="ax-link"
                              onClick={() => setRfcOpen(row.rfc)}
                            >
                              Ver detalle
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            <Pagination page={page} totalPages={totalPages} onChange={setPage} />
          </div>
        </>
      )}

      {/* ============================
          MODO CON GRUPOS: SOLO TABLAS POR GRUPO + UI premium
         ============================ */}
      {hasGroups && (
        <>
          <div className="ax-card" style={{ marginBottom: 12 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
                alignItems: "center",
              }}
            >
              <div>
                <h3 className="ax-card-title" style={{ margin: 0 }}>
                  Alertas por grupos
                </h3>
                <p className="ax-meta" style={{ marginTop: 6 }}>
                  Estás encargado de los grupos de RFC:{" "}
                  <strong>{myGroups.join(", ")}</strong>
                </p>
              </div>

              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {versionSatLabel && (
                  <span
                    className="ax-badge ax-badge--muted"
                    title={versionSatRaw}
                  >
                    Versión SAT: {versionSatLabel}
                  </span>
                )}

                <button
                  type="button"
                  className="ax-btn ax-btn--ghost ax-btn-dr"
                  onClick={handleRefreshAll}
                  disabled={refreshLoading}
                  title="Actualizar datos del dashboard"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 14,
                  }}
                >
                  <RefreshCw
                    size={18}
                    style={{ flexShrink: 0 }}
                    className={refreshLoading ? "ax-spin" : undefined}
                  />
                  <span>Actualizar datos</span>
                </button>
              </div>
            </div>

            {/* Multi-select (Premium) */}
            <div style={{ marginTop: 14 }}>
              <button
                type="button"
                className={`ax-gfilter-btn ${groupsDropdownOpen ? "is-open" : ""}`}
                onClick={() => setGroupsDropdownOpen((s) => !s)}
                aria-expanded={groupsDropdownOpen}
              >
                <span className="ax-gfilter-btn__left">
                  <span className="ax-gfilter-btn__chev">{groupsDropdownOpen ? "▾" : "▸"}</span>
                  <span className="ax-gfilter-btn__label">Filtrar grupos</span>
                  <span className="ax-gfilter-pill">
                    {selectedGroups.length}/{myGroups.length}
                  </span>
                </span>

                <span className="ax-gfilter-btn__hint">
                  {selectedGroups.length === myGroups.length
                    ? "Mostrando todos"
                    : selectedGroups.length === 0
                    ? "Ninguno seleccionado"
                    : "Personalizado"}
                </span>
              </button>

              <div className={`ax-gfilter-panel ${groupsDropdownOpen ? "is-open" : ""}`}>
                <div className="ax-gfilter-panel__inner">
                  <div className="ax-gfilter-actions">
                    {(() => {
                      const total = myGroups.length;
                      const selected = selectedGroups.length;

                      const allSelected = total > 0 && selected === total;
                      const noneSelected = selected === 0;
                      const partialSelected = selected > 0 && selected < total;

                      let label = "Seleccionar todos";
                      let sub = `Agregar ${total}`;
                      let action = selectAllGroups;
                      let tone = "light"; // light | neutral

                      if (partialSelected) {
                        label = "Completar selección";
                        sub = `Agregar ${total - selected}`;
                        action = selectAllGroups;
                        tone = "light";
                      } else if (allSelected) {
                        label = "Limpiar selección";
                        sub = `Quitar ${selected}`;
                        action = clearAllGroups;
                        tone = "neutral";
                      }

                      return (
                        <button
                          type="button"
                          className={`ax-gfilter-primary ax-gfilter-primary--${tone}`}
                          onClick={action}
                          title={label}
                        >
                          <span className="ax-gfilter-primary__icon">
                            {allSelected ? "✕" : "✓"}
                          </span>

                          <span className="ax-gfilter-primary__text">
                            <span className="ax-gfilter-primary__label">{label}</span>
                            <span className="ax-gfilter-primary__sub">{sub}</span>
                          </span>

                          <span className="ax-gfilter-primary__pill">
                            {selected}/{total}
                          </span>
                        </button>
                      );
                    })()}
                  </div>



                  <div className="ax-gfilter-chips">
                    {myGroups.map((g) => {
                      const active = selectedGroups.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          className={`ax-gchip ${active ? "is-active" : ""}`}
                          onClick={() => toggleSelectedGroup(g)}
                          aria-pressed={active}
                          title={g}
                        >
                          <span className="ax-gchip__dot" />
                          <span className="ax-gchip__text">{g}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Secciones por grupo */}
          {alertasTodosLoading && (
            <div className="ax-card">Cargando…</div>
          )}

          {!alertasTodosLoading && groupedProv?.length === 0 && (
            <div className="ax-card">Sin resultados</div>
          )}

          {!alertasTodosLoading &&
            groupedProv?.map(([groupName, rows]) => {
              const open = !!openGroups?.[groupName];

              // ordenado por settings globales
              const sortedRows = [...(rows || [])].sort((a, b) => {
                const dirFactor = sortDir === "asc" ? 1 : -1;

                if (sortField === "rfc") {
                  return (a.rfc || "").localeCompare(b.rfc || "", "es") * dirFactor;
                }
                if (sortField === "estatus") {
                  // Usar estado_final si está disponible, sino estatus (compatibilidad)
                  const va = ((a.estado_final || a.estatus) || "").toString();
                  const vb = ((b.estado_final || b.estatus) || "").toString();
                  return va.localeCompare(vb, "es") * dirFactor;
                }
                const da = a.fecha_agregado ? new Date(a.fecha_agregado) : null;
                const db = b.fecha_agregado ? new Date(b.fecha_agregado) : null;
                if (da && !isNaN(da) && db && !isNaN(db)) {
                  return (da.getTime() - db.getTime()) * dirFactor;
                }
                return (a.fecha_agregado || "").localeCompare(
                  b.fecha_agregado || "",
                  "es"
                ) * dirFactor;
              });

              return (
                <div key={groupName} className="ax-card" style={{ marginBottom: 12 }}>
                  <div className="ax-acc">
                    <button
                      type="button"
                      className={`ax-acc__btn ${open ? "is-open" : ""}`}
                      onClick={() => toggleGroupOpen(groupName)}
                      aria-expanded={open}
                    >
                      <span className="ax-acc__left">
                        <span className="ax-acc__chev">{open ? "▾" : "▸"}</span>
                        <span className="ax-acc__title">{groupName}</span>
                        <span className="ax-acc__count">{sortedRows.length}</span>
                      </span>

                      <span className="ax-acc__right">
                        <span className="ax-acc__meta">
                          {sortedRows.length === 0 ? "Sin alertas" : "Ver alertas"}
                        </span>
                      </span>
                    </button>

                    <div className={`ax-acc__panel ${open ? "is-open" : ""}`}>
                      <div className="ax-acc__panelInner">

                  <div className="ax-table-wrap">
                            <table className="ax-table ax-table--dashboard">
                        <thead>
                          <tr>
                            <th>
                              <button
                                type="button"
                                className="ax-th-sort"
                                onClick={() => handleSort("rfc")}
                              >
                                <span>RFC</span>
                                {renderSortIcon("rfc")}
                              </button>
                            </th>
                         <th>
  <button
    type="button"
    className="ax-th-sort"
    onClick={() => handleSort("estatus")}
  >
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
      }}
    >
      Estatus SAT
      {/*  Solo desktop */}
      <span className="ax-only-desktop">
        <InfoTooltip
          placement="bottom"
          content={
            <div>
              <div style={{ fontWeight: 800, marginBottom: 6 }}>
                ¿Qué significa?
              </div>
              <div>
                <strong>Definitivo:</strong> el SAT confirma el
                supuesto definitivo.
              </div>
              <div>
                <strong>Presunto:</strong> aparece como presunto
                hasta aclaración/desvirtuación.
              </div>
              <div>
                <strong>Desvirtuado:</strong> se aclaró y ya no
                aplica el supuesto.
              </div>
              <div>
                <strong>Sentencia favorable:</strong>{" "}
                resolución/judicial favorable al contribuyente.
              </div>
              <div>
                <strong>No disponible:</strong> No se encontró en
                la versión o no está disponible.
              </div>
            </div>
          }
        />
      </span>
    </span>
    {renderSortIcon("estatus")}
  </button>
</th>
                            <th>
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 8,
                                }}
                              >
                                Fuente
                                <span className="ax-only-desktop">
                                  <InfoTooltip
                                    placement="bottom"
                                    content={
                                      <div>
                                        <div style={{ fontWeight: 800, marginBottom: 6 }}>
                                          Priorización de fuentes
                                        </div>
                                        <div>
                                          <strong>DOF:</strong> Diario Oficial de la Federación (tiene prioridad sobre SAT)
                                        </div>
                                        <div>
                                          <strong>SAT:</strong> Lista del SAT (Artículo 69-B)
                                        </div>
                                      </div>
                                    }
                                  />
                                </span>
                              </span>
                            </th>
                            <th>
                              <button
                                type="button"
                                className="ax-th-sort"
                                onClick={() => handleSort("fecha")}
                              >
                                <span>Fecha de ingreso</span>
                                {renderSortIcon("fecha")}
                              </button>
                            </th>
                            <th>Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sortedRows.length === 0 && (
                            <tr>
                              <td colSpan={5}>Sin resultados</td>
                            </tr>
                          )}

                          {sortedRows.map((row, i) => {
                            // Usar estado_final si está disponible, sino estatus (compatibilidad)
                            const estadoMostrar = row.estado_final || row.estatus || "";
                            const fuenteMostrar = row.fuente_final || (row.estatus && row.estatus !== "No listado" ? "SAT" : null);
                            const badge = statusToBadge(estadoMostrar);
                            return (
                              <tr key={`${groupName}-${row.rfc}-${i}`}>
                                <td data-label="RFC">{row.rfc}</td>

                                <td data-label="Estatus">
                                  <span className="ax-cell-inline">
                                    <span className={badge.cls}>{badge.text}</span>

                                    {/*  Tooltips: reusamos los mismos del modo sin grupos */}
                                    <span className="ax-only-mobile">
                                      <InfoTooltip
                                        ariaLabel="Qué significa este estatus"
                                        placement="top"
                                        content={(() => {
                                          const s = String(badge.text || "").toLowerCase();

                                          if (s.includes("definitivo"))
                                            return "Definitivo: el contribuyente está en la lista (69-B). Alto riesgo.";
                                          if (s.includes("presunto"))
                                            return "Presunto: está señalado, pero aún puede aclarar / desvirtuar en el proceso.";
                                          if (s.includes("desvirtuado"))
                                            return "Desvirtuado: el contribuyente acreditó operaciones; sale del supuesto.";
                                          if (s.includes("sentencia favorable"))
                                            return "Sentencia favorable: resolución/juez a favor del contribuyente.";
                                          if (s.includes("no disponible"))
                                            return "No disponible: no se encontró en la versión o no está disponible.";

                                          return "No se encontró en la versión o no está disponible";
                                        })()}
                                      />
                                    </span>
                                  </span>
                                </td>

                                <td data-label="Fuente">
                                  {fuenteMostrar ? (
                                    <span 
                                      style={{ 
                                        fontSize: "12px", 
                                        color: fuenteMostrar === "DOF" ? "#059669" : "#6b7280",
                                        fontWeight: 700,
                                        textTransform: "uppercase",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: "4px"
                                      }}
                                      title={fuenteMostrar === "DOF" ? "Diario Oficial de la Federación (prioridad sobre SAT)" : "SAT - Lista del SAT (Artículo 69-B)"}
                                    >
                                      {fuenteMostrar}
                                    </span>
                                  ) : (
                                    <span style={{ color: "#9ca3af" }}>—</span>
                                  )}
                                </td>

                                <td data-label="Fecha de ingreso">
                                  {row.fecha_agregado || "—"}
                                </td>

                                <td data-label="Acción">
                                  <button
                                    className="ax-link"
                                    onClick={() => setRfcOpen(row.rfc)}
                                  >
                                    Ver detalle
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
        </>
      )}

      {/* Modals */}
      {!shouldHideExcedentes && (
        <ExcedentesModal
          open={excedentesOpen}
          onClose={() => setExcedentesOpen(false)}
        />
      )}

      <RFCHistoricoModal
        open={!!rfcOpen}
        rfc={rfcOpen}
        onClose={() => setRfcOpen("")}
      />

      <PlanExpiredModal
        open={planExpiredOpen}
        planData={tenantMe}
        onClose={() => setPlanExpiredOpen(false)}
        //onCloseSession={logout}
      />

      {/* Modal de inactividad: ofrecer actualizar datos después de 5 min sin actividad */}
      <ConfirmModal
        open={inactivityModalOpen}
        title="Actualizar datos"
        description="Llevas un rato sin actividad. ¿Deseas actualizar la información del dashboard?"
        confirmText="Actualizar ahora"
        cancelText="Más tarde"
        loading={refreshLoading}
        onConfirm={async () => {
          await handleRefreshAll();
          setInactivityModalOpen(false);
        }}
        onClose={() => {
          setInactivityModalOpen(false);
          lastActivityRef.current = Date.now();
        }}
      />

      {/* errors */}
      {(statsError || alertasError || alertasTodosError) && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {statsError || alertasError || alertasTodosError}
        </div>
      )}
    </>
  );
}
