// src/pages/DashboardPage.jsx
// Página principal del dashboard: muestra métricas y alertas recientes
import React, { useEffect, useState, useMemo } from "react";
import "../styles/main-dashboard.css";
import "../styles/rfcgestion.css";
import Pagination from "../components/Paginacion";
import RFCHistoricoModal from "../components/RFCHistoricoModal";
import ExcedentesModal from "../components/ExcedentesModal";
import PlanExpiredModal from "../components/PlanExpiredModal";
import { useAuth } from "../context/AuthContext";
import { useAppData } from "../context/AppDataContext";
import Loader from "../components/Loader";
import { Link } from "react-router-dom";
import InfoTooltip from "../components/InfoTooltip";
import SmartSelect from "../components/SmartSelect";
import config from "../utils/config";

const { VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT } = config;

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

// IDs de roles
const ROLE_IDS = {
  VIEWER: "5113b807-e6ff-4c09-806a-e24c5df418a5",
  EDITOR: "211fd472-faa1-423e-b309-9e8fd6ee8c93",
};

// Helper para verificar si el usuario es viewer o editor
function isViewerOrEditor(rolId) {
  if (!rolId) return false;
  return rolId === ROLE_IDS.VIEWER || rolId === ROLE_IDS.EDITOR;
}

// Helper para verificar si el usuario es EDITOR específicamente
function isEditor(rolId) {
  if (!rolId) return false;
  return rolId === ROLE_IDS.EDITOR;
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

    rfcsLoading,
    rfcsError,
    loadRfcs,
    assignGrupoToRfc,
    grupos,
    gruposLoading,
    loadGrupos,
  } = useAppData();

  const { logout } = useAuth();

  // pagination (solo sin grupos)
  const [page, setPage] = useState(1);

  // modals
  const [rfcOpen, setRfcOpen] = useState("");
  const [excedentesOpen, setExcedentesOpen] = useState(false);
  const [planExpiredOpen, setPlanExpiredOpen] = useState(false);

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

  // Verificar si es viewer o editor sin grupos (debe ocultar acciones de plan/excedentes)
  const isViewerOrEditorRole = isViewerOrEditor(me?.rol_id);
  const shouldHidePlanActions = !hasGroups && isViewerOrEditorRole;
  const isEditorRole = isEditor(me?.rol_id);

  // Estados para tabla de RFCs (solo para EDITOR)
  const [rfcsPage, setRfcsPage] = useState(1);
  const [rfcsPageInfo, setRfcsPageInfo] = useState(null);
  const [rfcsRows, setRfcsRows] = useState([]);
  const [groupIndices, setGroupIndices] = useState({});
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [targetRfcData, setTargetRfcData] = useState(null);
  const [assignSelection, setAssignSelection] = useState([]);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [rfcsOpenGroups, setRfcsOpenGroups] = useState({});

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

  // Si EDITOR no tiene grupos asignados, debe ver TODOS los grupos del tenant.
  const editorGroups = useMemo(() => {
    if (!isEditorRole) return [];
    if (myGroups.length > 0) return myGroups.map((g) => toTitleCase(g));
    return (Array.isArray(grupos) ? grupos : [])
      .map((g) => toTitleCase(g?.nombre_grupo || g?.nombre || g?.name || ""))
      .filter(Boolean);
  }, [isEditorRole, myGroups, grupos]);

  // Cargar RFCs si es EDITOR (filtrar por grupos del usuario)
  useEffect(() => {
    if (!isEditorRole) return;
    let mounted = true;
    // Si no tiene grupos asignados, NO filtramos (trae todo) y luego agrupamos por `editorGroups`.
    const gruposParaCargar = myGroups.length > 0 ? myGroups : undefined;
    loadRfcs({ page: rfcsPage, grupos: gruposParaCargar })
      .then((info) => {
        if (!mounted) return;
        setRfcsPageInfo(info || null);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isEditorRole, loadRfcs, rfcsPage, myGroups]);

  // Procesar RFCs cuando cambia pageInfo
  useEffect(() => {
    if (!rfcsPageInfo || !isEditorRole) return;
    const normalizedRows = (rfcsPageInfo.rows || []).map((row) => ({
      ...row,
      estado_operativo: normalizeEstadoOper(row),
    }));
    setRfcsRows(normalizedRows);
  }, [rfcsPageInfo, isEditorRole]);

  // Inicializar grupos abiertos para RFCs cuando cambian los grupos del usuario
  useEffect(() => {
    if (!isEditorRole) return;
    if (!editorGroups.length) return;
    const openMap = {};
    editorGroups.forEach((g) => (openMap[g] = true));
    setRfcsOpenGroups(openMap);
  }, [isEditorRole, editorGroups, gruposKey]);

  // Cargar grupos si es EDITOR
  useEffect(() => {
    if (!isEditorRole) return;
    if (!grupos || grupos.length === 0) {
      loadGrupos?.({}).catch(() => {});
    }
  }, [isEditorRole, grupos, loadGrupos]);

  // Grupos únicos para el modal
  const uniqueGrupos = useMemo(() => {
    if (!Array.isArray(grupos)) return [];
    const seen = new Set();
    return grupos.filter((g) => {
      const name = toTitleCase(g.nombre_grupo || g.nombre || g.name || "");
      if (!name || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  }, [grupos]);

  // Agrupar RFCs por grupos para EDITOR
  const rfcsGroupedByGroup = useMemo(() => {
    if (!isEditorRole || !rfcsRows.length) return [];

    const gruposParaUsar = editorGroups;
    if (!gruposParaUsar.length) return [];

    const grouped = new Map();

    rfcsRows.forEach((row) => {
      const grupos = getGroupsOfRow(row);

      const gruposValidos = grupos.filter((g) => gruposParaUsar.includes(g));
      if (gruposValidos.length === 0) return;

      gruposValidos.forEach((grupo) => {
        if (!grouped.has(grupo)) grouped.set(grupo, []);
        if (!grouped.get(grupo).some((r) => r.rfc === row.rfc)) {
          grouped.get(grupo).push(row);
        }
      });
    });
    
    const result = Array.from(grouped.entries()).map(([grupo, rows]) => ({
      grupo,
      rows: Array.from(new Map(rows.map(r => [r.rfc, r])).values()),
    }));
    
    // Ordenar por nombre de grupo
    return result.sort((a, b) => a.grupo.localeCompare(b.grupo));
  }, [rfcsRows, isEditorRole, editorGroups]);

  // Funciones para editar RFCs
  async function updateEstado(rfc, nuevoEstadoTexto) {
    const activo = nuevoEstadoTexto === "Activo";
    try {
      const base = joinUrl(VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT);
      const url = `${base}/${encodeURIComponent(rfc)}/estado`;
      const token = requireBearer();

      const res = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ activo }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      setRfcsRows((prev) =>
        prev.map((row) =>
          row.rfc === rfc ? { ...row, estado_operativo: nuevoEstadoTexto, activo } : row
        )
      );
    } catch (e) {
      console.error(e);
      alert("No se pudo actualizar el estado operativo.");
    }
  }

  const handleNextGroup = (rfc, totalGroups) => {
    setGroupIndices((prev) => {
      const current = prev[rfc] || 0;
      const next = (current + 1) % totalGroups;
      return { ...prev, [rfc]: next };
    });
  };

  const openAssignModal = (row) => {
    const allCurrentGroups = getGroupsOfRow(row);
    // Filtrar solo grupos visibles para el editor (sus grupos o todos si no tiene asignados)
    const currentGroups = allCurrentGroups.filter((g) => editorGroups.includes(g));
    setTargetRfcData({ rfc: row.rfc, name: row.razon_social });
    setAssignSelection(currentGroups);
    setIsAssignModalOpen(true);
  };

  const toggleAssignSelection = (groupName) => {
    setAssignSelection((prev) => {
      if (prev.includes(groupName)) return prev.filter((g) => g !== groupName);
      return [...prev, groupName];
    });
  };

  const handleSaveAssignments = async () => {
    if (!targetRfcData) return;
    setSavingAssignment(true);

    try {
      const rfc = targetRfcData.rfc;
      await assignGrupoToRfc(rfc, assignSelection);
      setRfcsRows((prev) =>
        prev.map((row) => {
          if (row.rfc === rfc) {
            return { ...row, grupos: assignSelection, grupo: assignSelection.join(", ") };
          }
          return row;
        })
      );
      // Refrescar filtrando por grupos del usuario, o sin filtro si no tiene grupos asignados
      const gruposParaCargar = myGroups.length > 0 ? myGroups : undefined;
      await loadRfcs({ page: rfcsPage, force: true, grupos: gruposParaCargar });
      setIsAssignModalOpen(false);
    } catch (error) {
      console.error(error);
      alert("Error al asignar grupos.");
    } finally {
      setSavingAssignment(false);
    }
  };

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
        va = (a.estatus || "").toString();
        vb = (b.estatus || "").toString();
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
  const handleRefreshAll = async () => {
    try {
      if (hasGroups) {
        await loadAlertasTodos({ force: true, grupos: myGroups });
        return;
      }
      await Promise.all([
        loadStats({ force: true }),
        loadAlertas({ page, force: true }),
      ]);
    } catch {
      // errores ya se guardan en statsError/alertasError/alertasTodosError
    }
  };

  return (
    <>
      {isInitialLoading && <Loader text="Cargando tu información.." />}

      {/* ============================
           MODO SIN GRUPOS: TODO IGUAL + columna "Grupos"
         ============================ */}
      {!hasGroups && !isEditorRole && (
        <>
          {!overLimit && isFreePlan && !shouldHidePlanActions && (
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

          {overLimit && !shouldHidePlanActions && (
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
                    if (!hasGroups) setExcedentesOpen(true);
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
                className="ax-btn ax-btn--ghost ax-btn-dr"
                onClick={handleRefreshAll}
                style={{
                  width: "40px",
                  height: "40px",
                  fontSize: "18px",
                  marginRight: "5px",
                }}
                title="Actualizar"
              >
                ↻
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
                      <td colSpan={5}>Cargando…</td>
                    </tr>
                  )}

                  {!alertasLoading && sortedProv.length === 0 && (
                    <tr>
                      <td colSpan={5}>Sin resultados</td>
                    </tr>
                  )}

                  {!alertasLoading &&
                    sortedProv.map((row, i) => {
                      const badge = statusToBadge(row.estatus);
                      return (
                        <tr key={i}>
                          <td data-label="RFC">{row.rfc}</td>

                          <td data-label="Estatus SAT">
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
      {hasGroups && !isEditorRole && (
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
                  className="ax-btn ax-btn--ghost ax-btn-dr"
                  onClick={handleRefreshAll}
                  style={{ width: 40, height: 40, fontSize: 18 }}
                  title="Actualizar"
                >
                  ↻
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
                  return (a.estatus || "").localeCompare(b.estatus || "", "es") * dirFactor;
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
                              <td colSpan={4}>Sin resultados</td>
                            </tr>
                          )}

                          {sortedRows.map((row, i) => {
                            const badge = statusToBadge(row.estatus);
                            return (
                              <tr key={`${groupName}-${row.rfc}-${i}`}>
                                <td data-label="RFC">{row.rfc}</td>

                                <td data-label="Estatus SAT">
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

      {/* ============================
          TABLA DE RFCs PARA EDITOR (ordenada por grupos)
         ============================ */}
      {isEditorRole && (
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
                  Gestión de RFCs
                </h3>
                <p className="ax-meta" style={{ marginTop: 6 }}>
                  Estás encargado de los grupos de RFC:{" "}
                  <strong>{myGroups.join(", ")}</strong>
                </p>
              </div>
            </div>
          </div>

            {rfcsLoading && !rfcsPageInfo && (
              <div style={{ padding: "40px", textAlign: "center" }}>
                Cargando RFCs...
              </div>
            )}

            {!rfcsLoading && rfcsGroupedByGroup.length === 0 && (
              <div style={{ padding: "40px", textAlign: "center", color: "#9ca3af" }}>
                No hay RFCs disponibles
              </div>
            )}

            {!rfcsLoading && rfcsGroupedByGroup.length > 0 && (
              <>
                {rfcsGroupedByGroup.map(({ grupo, rows }) => {
                  const open = !!rfcsOpenGroups?.[grupo];
                  
                  return (
                    <div key={grupo} className="ax-card" style={{ marginBottom: 12 }}>
                      <div className="ax-acc">
                        <button
                          type="button"
                          className={`ax-acc__btn ${open ? "is-open" : ""}`}
                          onClick={() => setRfcsOpenGroups((prev) => ({ ...prev, [grupo]: !prev?.[grupo] }))}
                          aria-expanded={open}
                        >
                          <span className="ax-acc__left">
                            <span className="ax-acc__chev">{open ? "▾" : "▸"}</span>
                            <span className="ax-acc__title">{grupo}</span>
                            <span className="ax-acc__count">{rows.length}</span>
                          </span>

                          <span className="ax-acc__right">
                            <span className="ax-acc__meta">
                              {rows.length === 0 ? "Sin RFCs" : "Ver RFCs"}
                            </span>
                          </span>
                        </button>

                        <div className={`ax-acc__panel ${open ? "is-open" : ""}`}>
                          <div className="ax-acc__panelInner">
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
                                  </tr>
                                </thead>
                                <tbody>
                                  {rows.map((row) => {
                                    const badgeCls = satToBadge(row.estado_sat);
                                    const allRowGroups = getGroupsOfRow(row);
                                    // Filtrar solo grupos del usuario
                                    const userGroupsNormalized = myGroups.map(g => toTitleCase(g));
                                    const rowGroups = allRowGroups.filter(g => userGroupsNormalized.includes(g));
                                    const currentIndex = groupIndices[row.rfc] || 0;
                                    const safeIndex = currentIndex < rowGroups.length ? currentIndex : 0;
                                    const currentGroupView =
                                      rowGroups.length > 0 ? rowGroups[safeIndex] : null;

                                    return (
                                      <tr key={row.rfc}>
                                        <td data-label="RFC">{row.rfc}</td>
                                        <td data-label="Razón social">{row.razon_social || "—"}</td>
                                        <td data-label="Estado SAT">
                                          <span className={badgeCls}>{row.estado_sat || "—"}</span>
                                        </td>
                                        <td data-label="Estado operativo">
                                          <SmartSelect
                                            size="sm"
                                            value={row.estado_operativo || "Activo"}
                                            allowSearch={false}
                                            forceDown
                                            onChange={(v) => updateEstado(row.rfc, v)}
                                            options={[
                                              { value: "Activo", label: "Activo" },
                                              { value: "Inactivo", label: "Inactivo" },
                                            ]}
                                          />
                                        </td>
                                        <td data-label="Grupo">
                                          <div className="rf-group-cell">
                                            <div className="rf-carousel-top">
                                              {currentGroupView ? (
                                                <span className="rf-carousel-text">{currentGroupView}</span>
                                              ) : (
                                                <span className="rf-no-group">Sin grupo</span>
                                              )}
                                              {rowGroups.length > 1 && (
                                                <button
                                                  className="rf-carousel-arrow"
                                                  onClick={() => handleNextGroup(row.rfc, rowGroups.length)}
                                                  title="Ver siguiente grupo"
                                                  type="button"
                                                >
                                                  ›
                                                </button>
                                              )}
                                            </div>
                                            <button
                                              className="rf-assign-trigger"
                                              onClick={() => openAssignModal(row)}
                                              type="button"
                                            >
                                              Asignar grupos
                                            </button>
                                          </div>
                                        </td>
                                        <td data-label="Última actualización">
                                          {row.fecha_ultima_actualizacion || "—"}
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

            {rfcsPageInfo && rfcsPageInfo.totalPages > 1 && (
              <div className="ax-card" style={{ marginTop: 16 }}>
                <Pagination
                  page={rfcsPage}
                  totalPages={rfcsPageInfo.totalPages}
                  onChange={setRfcsPage}
                />
              </div>
            )}

          {/* Modal asignar grupos */}
          {isAssignModalOpen && targetRfcData && (
            <div className="ax-modal ax-modal--open">
              <div className="ax-modal-backdrop" onClick={() => setIsAssignModalOpen(false)}></div>
              <div className="ax-modal-dialog" style={{ maxWidth: "500px" }}>
                <div className="ax-modal-head">
                  <div className="ax-modal-title">
                    Asignar grupos a {targetRfcData.name}
                  </div>
                  <button
                    className="ax-modal-close"
                    onClick={() => setIsAssignModalOpen(false)}
                  >
                    ×
                  </button>
                </div>
                <div className="ax-modal-body">
                  {targetRfcData && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>Editando grupos para:</div>
                      <div style={{ fontWeight: 700 }}>{targetRfcData.name}</div>
                      <div style={{ fontSize: 12, color: "var(--brand)" }}>{targetRfcData.rfc}</div>
                    </div>
                  )}

                  <label className="ax-label">Selecciona los grupos:</label>
                  <div className="rf-checkbox-list-container">
                    {myGroups.length === 0 && (
                      <div style={{ padding: 12, fontStyle: "italic" }}>No tienes grupos asignados.</div>
                    )}

                    {myGroups.map((grupo) => {
                      const gName = toTitleCase(grupo);
                      const isSelected = assignSelection.includes(gName);
                      return (
                        <label
                          key={gName}
                          className="rf-checkbox-item"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleAssignSelection(gName)}
                          />
                          <div className="rf-checkbox-label">
                            <span>{gName}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div className="ax-modal-foot">
                  <button
                    className="ax-btn ax-btn--ghost"
                    onClick={() => setIsAssignModalOpen(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    className="ax-btn ax-btn--primary"
                    onClick={handleSaveAssignments}
                    disabled={savingAssignment}
                  >
                    {savingAssignment ? "Guardando..." : "Guardar"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modals */}
      {!hasGroups && !shouldHidePlanActions && !isEditorRole && (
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

      {!isEditorRole && (
        <PlanExpiredModal
          open={planExpiredOpen}
          planData={tenantMe}
          onClose={() => setPlanExpiredOpen(false)}
          //onCloseSession={logout}
        />
      )}

      {/* errors */}
      {!isEditorRole && (statsError || alertasError || alertasTodosError) && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {statsError || alertasError || alertasTodosError}
        </div>
      )}
    </>
  );
}
