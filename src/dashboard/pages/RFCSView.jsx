// src/pages/RFCSView.jsx
import { useEffect, useMemo, useState } from "react";
import "../styles/main-dashboard.css";
import "../styles/rfcgestion.css";
import { useAppData } from "../context/AppDataContext";
import config from "../utils/config";
import Pagination from "../components/Paginacion";
import SmartSelect from "../components/SmartSelect";
import Loader from "../components/Loader";
import ConfirmModal from "../components/ConfirmModal";

const { VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT } = config;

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

/**
 * Helper para normalizar los grupos de una fila en un Array.
 * Asume que el backend devuelve un string único o quizas separado por comas.
 * Ajusta esto si tu backend ya devuelve un array real en row.grupos.
 */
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

/** ================== PÁGINA PRINCIPAL ================== */

export default function TusRfcsView({ setTab }) {
  const {
    rfcsLoading,
    rfcsError,
    loadRfcs,
    deleteProveedorGlobal,
    archivarRfc,

    // grupos desde el contexto (cacheados)
    grupos,
    gruposLoading,
    gruposError,
    loadGrupos,
    createGrupo,
    assignGrupoToRfc,
  } = useAppData();

  const [page, setPage] = useState(1);

  const [pageInfo, setPageInfo] = useState(null);

  const [removingRfc, setRemovingRfc] = useState("");
  const [archivingRfc, setArchivingRfc] = useState("");

  // --- Modal premium eliminar proveedor ---
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null); // { rfc, razon_social, wasActive }

  // --- Modal eliminar GRUPO (NUEVO) ---
  const [isDeleteGroupModalOpen, setIsDeleteGroupModalOpen] = useState(false);
  const [groupToDelete, setGroupToDelete] = useState(null);
  const [deleteGroupError, setDeleteGroupError] = useState("");

  // --- ESTADOS PARA MODALES ---
  // 1. Crear nuevo grupo
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedRfcsForGroup, setSelectedRfcsForGroup] = useState([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // 2. Asignar grupos (Modal de la tabla)
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [targetRfcData, setTargetRfcData] = useState(null); // { rfc, name }
  const [assignSelection, setAssignSelection] = useState([]); // Array de strings (nombres de grupos)
  const [savingAssignment, setSavingAssignment] = useState(false);

  // --- Gestión inline en modal asignar ---
  const [inlineNewGroupName, setInlineNewGroupName] = useState("");
  const [inlineCreating, setInlineCreating] = useState(false);
  const [deletingGroup, setDeletingGroup] = useState(null);

  // --- Carrusel visual por RFC ---
  const [groupIndices, setGroupIndices] = useState({});

  const [stats, setStats] = useState({
    total_rfcs: 0,
    rfcs_activos: 0,
    rfcs_inactivos: 0,
    rfcs_con_alerta: 0,
    fecha_ultima_conciliacion: null,
  });

  const [rows, setRows] = useState([]);

  // filtros frontend
  const [search, setSearch] = useState("");
  const [filterSat, setFilterSat] = useState("Todos");
  const [filterOper, setFilterOper] = useState("Todos");
  const [filterGrupo, setFilterGrupo] = useState("Todos");

  // --- dedupe grupos para selects/lista ---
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

  useEffect(() => {
    let mounted = true;
    loadRfcs({ page })
      .then((info) => {
        if (!mounted) return;
        setPageInfo(info || null);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [loadRfcs, page]);

  // Cargar grupos si aún no hay nada en memoria
  useEffect(() => {
    if (!grupos || grupos.length === 0) {
      loadGrupos?.({}).catch(() => {});
    }
  }, [grupos, loadGrupos]);

  useEffect(() => {
    if (!pageInfo) return;

    const normalizedRows = (pageInfo.rows || []).map((row) => ({
      ...row,
      estado_operativo: normalizeEstadoOper(row),
    }));

    setRows(normalizedRows);

    setStats(
      pageInfo.stats || {
        total_rfcs: 0,
        rfcs_activos: 0,
        rfcs_inactivos: 0,
        rfcs_con_alerta: 0,
        fecha_ultima_conciliacion: null,
      }
    );
  }, [pageInfo]);

  const totalPages = pageInfo?.totalPages || 1;
  const isInitialLoading = rfcsLoading && !pageInfo;

  // --- carrusel ---
  const handleNextGroup = (rfc, totalGroups) => {
    setGroupIndices((prev) => {
      const current = prev[rfc] || 0;
      const next = (current + 1) % totalGroups;
      return { ...prev, [rfc]: next };
    });
  };

  // --- modal asignación ---
  const openAssignModal = (row) => {
    const currentGroups = getGroupsOfRow(row);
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
      const base = joinUrl(VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT);
      const url = `${base}/${encodeURIComponent(rfc)}/grupo`;

      const token = requireBearer();
      const res = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ grupos: assignSelection }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      // Actualizar UI localmente
      setRows((prev) =>
        prev.map((row) => {
          if (row.rfc === rfc) {
            return { ...row, grupos: assignSelection, grupo: assignSelection.join(", ") };
          }
          return row;
        })
      );

      setIsAssignModalOpen(false);
    } catch (error) {
      console.error(error);
      alert("Error al asignar grupos.");
    } finally {
      setSavingAssignment(false);
    }
  };

  // checkboxes modal crear grupo
  const toggleRfcSelection = (rfc) => {
    setSelectedRfcsForGroup((prev) =>
      prev.includes(rfc) ? prev.filter((r) => r !== rfc) : [...prev, rfc]
    );
  };

const handleCreateGroupSubmit = async () => {
    if (!newGroupName.trim()) return alert("El nombre del grupo es obligatorio.");
    setCreatingGroup(true);

    try {
      const nombreFinal = toTitleCase(newGroupName);
      const nuevoGrupo = await createGrupo(nombreFinal);
      const realName =
        (nuevoGrupo && (nuevoGrupo.nombre_grupo || nuevoGrupo.nombre || nuevoGrupo.name)) ||
        nombreFinal;

      if (selectedRfcsForGroup.length > 0) {
        // Iteramos sobre los RFCs seleccionados para calcular sus grupos ACTUALES + el NUEVO
        const updatePromises = selectedRfcsForGroup.map((rfc) => {
          // 1. Buscamos la fila actual para ver qué grupos ya tiene
          const currentRow = rows.find((r) => r.rfc === rfc);
          const currentGroups = currentRow ? getGroupsOfRow(currentRow) : [];

          // 2. Creamos la lista completa (Anteriores + Nuevo), sin duplicados
          const combinedGroups = [...new Set([...currentGroups, realName])];

          // 3. Enviamos la LISTA COMPLETA al backend para que no borre los anteriores
          return assignGrupoToRfc(rfc, combinedGroups);
        });

        await Promise.all(updatePromises);

        // Actualizamos la vista localmente
        setRows((prev) =>
          prev.map((row) => {
            if (selectedRfcsForGroup.includes(row.rfc)) {
              const currentGroups = getGroupsOfRow(row);
              const updatedGroups = [...new Set([...currentGroups, realName])];
              
              return { 
                ...row, 
                grupos: updatedGroups, 
                grupo: updatedGroups.join(", ") 
              };
            }
            return row;
          })
        );
      }

      setNewGroupName("");
      setSelectedRfcsForGroup([]);
      setIsGroupModalOpen(false);
      loadGrupos({ force: true });
    } catch (error) {
      console.error(error);
      alert("Error al crear el grupo.");
    } finally {
      setCreatingGroup(false);
    }
  };


  // crear grupo inline
  const handleInlineCreateGroup = async (e) => {
    e.preventDefault();
    if (!inlineNewGroupName.trim()) return;

    setInlineCreating(true);
    try {
      const nombreFinal = toTitleCase(inlineNewGroupName);
      const nuevoGrupo = await createGrupo(nombreFinal);
      const realName =
        (nuevoGrupo && (nuevoGrupo.nombre_grupo || nuevoGrupo.nombre || nuevoGrupo.name)) ||
        nombreFinal;

      await loadGrupos({ force: true });
      setAssignSelection((prev) => [...prev, realName]);
      setInlineNewGroupName("");
    } catch (error) {
      console.error("Error creating inline group:", error);
      alert("No se pudo crear el grupo.");
    } finally {
      setInlineCreating(false);
    }
  };

  // eliminar grupo
  const handleDeleteGroup = async (groupName) => {
    if (
      !window.confirm(
        `¿Estás seguro de eliminar el grupo "${groupName}"? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }

    setDeletingGroup(groupName);
    try {
      const url = joinUrl(VITE_APP_BACKEND, "/api/v1/conciliacion/grupos/eliminar");
      const token = requireBearer();

      const res = await fetch(url, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nombre_grupo: groupName }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        const backendMessage = errorData.detail || `Error HTTP: ${res.status}`;
        throw new Error(backendMessage);
      }

      setAssignSelection((prev) => prev.filter((g) => g !== groupName));
      await loadGrupos({ force: true });
    } catch (error) {
      console.error("Error eliminando grupo:", error);
      alert(`No se pudo eliminar el grupo: ${error.message}`);
    } finally {
      setDeletingGroup(null);
    }
  };

  // --- Eliminar grupo desde la Barra Superior (NUEVO) ---
  const openDeleteGroupFromBar = (groupName) => {
    setGroupToDelete(groupName);
    setDeleteGroupError("");
    setIsDeleteGroupModalOpen(true);
  };

  const confirmDeleteGroupFromBar = async () => {
    if (!groupToDelete) return;
    setDeletingGroup(groupToDelete);
    setDeleteGroupError(""); 

    try {
      const url = joinUrl(VITE_APP_BACKEND, "/api/v1/conciliacion/grupos/eliminar");
      const token = requireBearer();
      const res = await fetch(url, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nombre_grupo: groupToDelete }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.detail || `Error HTTP: ${res.status}`);
      }

      await loadGrupos({ force: true });
      // Si el filtro actual es el grupo borrado, resetear filtro
      if (filterGrupo === groupToDelete) {
          setFilterGrupo("Todos");
      }
      setIsDeleteGroupModalOpen(false);
      setGroupToDelete(null);
    } catch (error) {
      console.error("Error eliminando grupo:", error);
      setDeleteGroupError(error.message || "No se pudo eliminar el grupo.");
    } finally {
      setDeletingGroup(null);
    }
    
  };


  // ---------- helpers backend ----------
  async function updateEstado(rfc, nuevoEstadoTexto) {
    const activo = nuevoEstadoTexto === "Activo";
    const prevRow = rows.find((r) => r.rfc === rfc);
    const prevActivo = prevRow ? prevRow.estado_operativo === "Activo" : null;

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

      setRows((prev) =>
        prev.map((row) =>
          row.rfc === rfc ? { ...row, estado_operativo: nuevoEstadoTexto, activo } : row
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

  function openDeleteProveedorModal(row) {
    if (!row?.rfc) return;
    const wasActive = (row.estado_operativo || "") === "Activo";
    setDeleteTarget({
      rfc: row.rfc,
      razon_social: row.razon_social || "",
      wasActive,
    });
    setIsDeleteModalOpen(true);
  }

  async function confirmDeleteProveedor() {
    if (!deleteTarget?.rfc) return;

    const rfc = deleteTarget.rfc;
    setRemovingRfc(rfc);

    try {
      await deleteProveedorGlobal(rfc, { wasActive: deleteTarget.wasActive });

      // (si el backend cambia paginación después de borrar)
      const info = await loadRfcs({ page, force: true }).catch(() => null);
      if (info) setPageInfo(info);

      setIsDeleteModalOpen(false);
      setDeleteTarget(null);
    } catch (err) {
      console.error(err);
      alert("No se pudo eliminar el proveedor.");
    } finally {
      setRemovingRfc("");
    }
  }

  async function handleArchivarRfc(rfc) {
    if (!window.confirm(`¿Archivar este RFC? No se conciliará ni contará para tu plan. Podrás desarchivarlo después.`)) {
      return;
    }

    setArchivingRfc(rfc);
    try {
      await archivarRfc(rfc);
      
      // Refrescar datos
      const info = await loadRfcs({ page, force: true }).catch(() => null);
      if (info) setPageInfo(info);
    } catch (err) {
      console.error(err);
      alert(`No se pudo archivar el RFC: ${err.message || "Error desconocido"}`);
    } finally {
      setArchivingRfc("");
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
        // Usar estado_final si está disponible, sino estado_sat (compatibilidad)
        const estadoMostrar = row.estado_final || row.estado_sat || "";
        if (estadoMostrar !== filterSat) return false;
      }

      if (filterOper !== "Todos") {
        if ((row.estado_operativo || "") !== filterOper) return false;
      }

      if (filterGrupo !== "Todos") {
        const rowGroups = getGroupsOfRow(row);
        if (!rowGroups.includes(filterGrupo)) return false;
      }

      return true;
    });
  }, [rows, search, filterSat, filterOper, filterGrupo]);

  const handleRefresh = async () => {
    try {
      const info = await loadRfcs({ page, force: true });
      setPageInfo(info || null);

      if (info?.stats) setStats(info.stats);
      if (info?.rows) {
        setRows(
          info.rows.map((row) => ({
            ...row,
            estado_operativo: normalizeEstadoOper(row),
          }))
        );
      }
    } catch {}
  };

  // ---------- render ----------
  return (
    <>
      {isInitialLoading && <Loader text="Cargando tus RFCs…" />}

      {/* Banner info */}
      <div className="ax-banner">
        <strong>Solo los RFCs activos</strong> se concilian y cuentan dentro de tu plan.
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
            <div className="ax-kpi-value">{stats.fecha_ultima_conciliacion || "—"}</div>
          </div>
        </div>
      </div>

      {/* Barra de grupos */}
      <div className="rf-group-bar">
        <button className="rf-group-add-btn" onClick={() => setIsGroupModalOpen(true)}>
          <span>+</span> Nuevo grupo
        </button>

       {Array.isArray(grupos) &&
          grupos.map((g, idx) => {
            const groupName = toTitleCase(g.nombre_grupo || g.nombre || g.name || "Grupo");
            return (
              <div key={idx} className="rf-group-chip" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span className="rf-group-chip-dot"></span>
                {groupName}
                
                {/* ❌ NUEVO BOTÓN PARA BORRAR GRUPO DESDE LA BARRA */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openDeleteGroupFromBar(groupName);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#9ca3af',
                    fontSize: '16px',
                    lineHeight: '1',
                    padding: '0 2px',
                    display: 'flex',
                    alignItems: 'center',
                    transition: 'color 0.2s',
                  }}
                  onMouseEnter={(e) => e.target.style.color = '#ef4444'}
                  onMouseLeave={(e) => e.target.style.color = '#9ca3af'}
                  title="Eliminar grupo"
                >
                  &times;
                </button>
              </div>
            );
          })}

        {(!grupos || grupos.length === 0) && !gruposLoading && (
          <div style={{ fontSize: 12, color: "#9ca3af", fontStyle: "italic", paddingLeft: 8 }}>
            No hay grupos creados
          </div>
        )}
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
            <label className="ax-label">Estado</label>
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

          <div className="ax-control">
            <label className="ax-label">Grupo</label>
            <SmartSelect
              size="sm"
              value={filterGrupo}
              allowSearch={true}
              onChange={(val) => {
                setFilterGrupo(val);
                setPage(1);
              }}
              options={[
                { value: "Todos", label: "Todos" },
                ...uniqueGrupos.map((g) => {
                  const name = toTitleCase(g.nombre_grupo || g.nombre || g.name || "");
                  return { value: name, label: name };
                }),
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
          {!rfcsLoading && filteredRows.length === 0 ? (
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
                    <path
                      d="M8.5 12h7M8.5 15h7"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                <div className="rf-empty-title">No tienes RFCs disponibles</div>

                <div className="rf-empty-sub">
                  Para comenzar, carga tus RFCs. Los RFCs activos se concilian y cuentan dentro de tu
                  plan.
                </div>

                <div className="rf-empty-actions">
                  <button
                    type="button"
                    className="rf-empty-btn rf-empty-btn--primary"
                    onClick={() => setTab?.("cargar")}
                  >
                    Cargar nuevos RFCs
                  </button>
                </div>

                <div className="rf-empty-tip">
                  Tip: puedes organizar RFCs por grupos para filtrar y asignar alertas más rápido.
                </div>
              </div>
            </div>
          ) : (
            <table className="ax-table rf-table">
              <thead>
                <tr>
                  <th>RFC</th>
                  <th>Razón social</th>
                  <th>Estado</th>
                  <th>Fuente</th>
                  <th>Estado operativo</th>
                  <th>Grupo</th>
                  <th>Última actualización</th>
                  <th>Acciones</th>
                </tr>
              </thead>

              <tbody>
                {rfcsLoading
                  ? null
                  : filteredRows.map((row) => {
                      // Usar estado_final si está disponible, sino estado_sat (compatibilidad)
                      const estadoMostrar = row.estado_final || row.estado_sat || "";
                      const fuenteMostrar = row.fuente_final || (row.estado_sat ? "SAT" : null);
                      const badgeCls = satToBadge(estadoMostrar);

                      const rowGroups = getGroupsOfRow(row);
                      const currentIndex = groupIndices[row.rfc] || 0;
                      const safeIndex = currentIndex < rowGroups.length ? currentIndex : 0;
                      const currentGroupView =
                        rowGroups.length > 0 ? rowGroups[safeIndex] : null;

                      return (
                        <tr key={row.rfc}>
                          <td data-label="RFC">{row.rfc}</td>
                          <td data-label="Razón social">{row.razon_social || "—"}</td>
                          <td data-label="Estado">
                            <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                              <span className={badgeCls}>{estadoMostrar || "—"}</span>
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
                                {fuenteMostrar === "DOF" && (
                                  <span style={{ fontSize: "14px" }}>📄</span>
                                )}
                                {fuenteMostrar}
                              </span>
                            ) : (
                              <span style={{ color: "#9ca3af" }}>—</span>
                            )}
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

                                <button
                                  className="rf-carousel-arrow"
                                  disabled={rowGroups.length <= 1}
                                  onClick={() => handleNextGroup(row.rfc, rowGroups.length)}
                                  title="Ver siguiente grupo"
                                  type="button"
                                >
                                  ›
                                </button>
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

                          <td data-label="Acciones">
                            <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                              <button
                                className="ax-link"
                                onClick={() => handleArchivarRfc(row.rfc)}
                                disabled={!!archivingRfc}
                                type="button"
                                style={{ color: "#6b7280" }}
                                title="Archivar RFC"
                              >
                                {archivingRfc === row.rfc ? "Archivando..." : "Archivar"}
                              </button>
                              <button
                                className="ax-link rf-danger"
                                onClick={() => openDeleteProveedorModal(row)}
                                type="button"
                              >
                                Eliminar
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          )}
        </div>

        {!rfcsLoading && filteredRows.length > 0 && (
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        )}
      </div>

      {/* MODAL CREAR GRUPO */}
      <div className={`ax-modal ${isGroupModalOpen ? "ax-modal--open" : ""}`}>
        <div className="ax-modal-backdrop" onClick={() => setIsGroupModalOpen(false)}></div>
        <div className="ax-modal-dialog" style={{ maxWidth: "500px" }}>
          <div className="ax-modal-head">
            <div className="ax-modal-title">Nuevo Grupo</div>
            <button className="ax-modal-close" onClick={() => setIsGroupModalOpen(false)}>
              ×
            </button>
          </div>

          <div className="rf-modal-body">
            <div className="ax-control">
              <label className="ax-label">Nombre del grupo</label>
              <input
                className="ax-input"
                placeholder="Ej. Arquitectura, Proveedores VIP..."
                autoFocus
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
              />
            </div>

            <div>
              <label className="ax-label" style={{ marginBottom: 8, display: "block" }}>
                Agregar RFCs visibles a este grupo (Opcional):
              </label>
              <div className="rf-checkbox-list-container">
                {rows.length === 0 ? (
                  <div style={{ padding: 12, color: "#9ca3af", fontSize: 13 }}>
                    No hay RFCs en esta página para seleccionar.
                  </div>
                ) : (
                  rows.map((row) => (
                    <label key={row.rfc} className="rf-checkbox-item">
                      <input
                        type="checkbox"
                        checked={selectedRfcsForGroup.includes(row.rfc)}
                        onChange={() => toggleRfcSelection(row.rfc)}
                      />
                      <div className="rf-checkbox-label">
                        <span>{row.razon_social || row.rfc}</span>
                        <span className="rf-checkbox-sub">{row.rfc}</span>
                      </div>
                    </label>
                  ))
                )}
              </div>
              <div style={{ fontSize: 11, color: "#6b7280", marginTop: 4 }}>
                * Mostrando solo los RFCs de la página actual.
              </div>
            </div>
          </div>

          <div className="ax-modal-foot">
            <button
              className="ax-btn ax-btn--ghost"
              onClick={() => setIsGroupModalOpen(false)}
              style={{ width: "auto" }}
            >
              Cancelar
            </button>
            <button
              className="ax-btn ax-btn--primary"
              onClick={handleCreateGroupSubmit}
              disabled={creatingGroup || !newGroupName.trim()}
            >
              {creatingGroup ? "Creando..." : "Crear Grupo"}
            </button>
          </div>
        </div>
      </div>

      {/* MODAL ASIGNAR GRUPOS */}
      <div className={`ax-modal ${isAssignModalOpen ? "ax-modal--open" : ""}`}>
        <div className="ax-modal-backdrop" onClick={() => setIsAssignModalOpen(false)}></div>
        <div className="ax-modal-dialog" style={{ maxWidth: "500px" }}>
          <div className="ax-modal-head">
            <div className="ax-modal-title">Asignar Grupos</div>
            <button className="ax-modal-close" onClick={() => setIsAssignModalOpen(false)}>
              ×
            </button>
          </div>

          <div className="rf-modal-body">
            {targetRfcData && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>Editando grupos para:</div>
                <div style={{ fontWeight: 700 }}>{targetRfcData.name}</div>
                <div style={{ fontSize: 12, color: "var(--brand)" }}>{targetRfcData.rfc}</div>
              </div>
            )}

            <div
              style={{
                marginBottom: "1rem",
                paddingBottom: "1rem",
                borderBottom: "1px solid #e5e7eb",
              }}
            >
              <label className="ax-label" style={{ fontSize: "0.8rem" }}>
                Crear nuevo grupo aquí:
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  className="ax-input"
                  placeholder="Ej. VIP"
                  value={inlineNewGroupName}
                  onChange={(e) => setInlineNewGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleInlineCreateGroup(e);
                  }}
                  style={{ fontSize: "0.9rem", padding: "6px 10px" }}
                />
                <button
                  className="ax-btn ax-btn--primary"
                  onClick={handleInlineCreateGroup}
                  disabled={inlineCreating || !inlineNewGroupName.trim()}
                  style={{ padding: "0 12px", fontSize: "0.9rem" }}
                >
                  {inlineCreating ? "..." : "+"}
                </button>
              </div>
            </div>

            <label className="ax-label">Selecciona los grupos:</label>
            <div className="rf-checkbox-list-container">
              {uniqueGrupos.length === 0 && (
                <div style={{ padding: 12, fontStyle: "italic" }}>No hay grupos creados.</div>
              )}

              {uniqueGrupos.map((g) => {
                const gName = toTitleCase(g.nombre_grupo || g.nombre || g.name || "");
                const isDeleting = deletingGroup === gName;

                return (
                  <div
                    key={gName}
                    className="rf-checkbox-item"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingRight: "8px",
                    }}
                  >
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        flex: 1,
                        cursor: "pointer",
                        margin: 0,
                        padding: 0,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={assignSelection.includes(gName)}
                        onChange={() => toggleAssignSelection(gName)}
                      />
                      <div className="rf-checkbox-label">
                        <span>{gName}</span>
                      </div>
                    </label>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteGroup(gName);
                      }}
                      disabled={isDeleting}
                      title="Eliminar grupo permanentemente"
                      style={{
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                        color: "#ef4444",
                        padding: "4px",
                        display: "flex",
                        alignItems: "center",
                        opacity: isDeleting ? 0.5 : 1,
                      }}
                    >
                      {isDeleting ? (
                        <span style={{ fontSize: 10 }}>...</span>
                      ) : (
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="3 6 5 6 21 6"></polyline>
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                        </svg>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="ax-modal-foot">
            <button
              className="ax-btn ax-btn--ghost"
              onClick={() => setIsAssignModalOpen(false)}
              style={{ width: "auto" }}
            >
              Cancelar
            </button>

            <button
              className="ax-btn ax-btn--primary"
              onClick={handleSaveAssignments}
              disabled={savingAssignment}
            >
              {savingAssignment ? "Guardando..." : "Guardar Cambios"}
            </button>
          </div>
        </div>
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

      <div className="rf-legal">        © {new Date().getFullYear()} Axfiis — Cumple con NOM-151 y tokenización HMAC
</div>

      <ConfirmModal
        open={isDeleteModalOpen}
        tone="danger"
        title="Eliminar proveedor"
        description={
          <div>
            <div style={{ marginBottom: 6 }}>Vas a eliminar este proveedor de forma permanente:</div>
            <div style={{ fontWeight: 800 }}>
              {deleteTarget?.razon_social ? deleteTarget.razon_social : "—"}
            </div>
            <div style={{ fontSize: 12, marginTop: 2, color: "var(--muted)" }}>
              RFC: <span style={{ fontWeight: 700 }}>{deleteTarget?.rfc}</span>
            </div>
            <div style={{ marginTop: 10, fontSize: 12 }}>
              Esta acción <strong>no se puede deshacer</strong>.
            </div>
          </div>
        }
        confirmText="Sí, eliminar"
        cancelText="Cancelar"
        loading={!!removingRfc}
        disabled={!deleteTarget?.rfc}
        onClose={() => {
          if (removingRfc) return;
          setIsDeleteModalOpen(false);
          setDeleteTarget(null);
        }}
        onConfirm={confirmDeleteProveedor}

        
      />
     <ConfirmModal
        open={isDeleteGroupModalOpen}
        tone="danger"
        title={deleteGroupError ? "Error al eliminar" : "Eliminar grupo"}
        
        description={
          deleteGroupError ? (
            // VISTA 1: Solo el mensaje de error
            <div className="ax-error">
              {deleteGroupError}
            </div>
          ) : (
            // VISTA 2: La pregunta de confirmación original
            <div>
              <div style={{ marginBottom: 6 }}>¿Estás seguro de eliminar este grupo?</div>
              <div style={{ fontWeight: 800, fontSize: "1.1rem" }}>{groupToDelete}</div>
              <div style={{ marginTop: 10, fontSize: 12, color: "var(--muted)" }}>
                Esta acción no se puede deshacer. Los RFCs asignados a este grupo dejarán de estarlo.
              </div>
            </div>
          )
        }
        
        confirmText={deleteGroupError ? null : "Sí, eliminar grupo"}
        cancelText={deleteGroupError ? "Cerrar" : "Cancelar"}
        
        loading={!!deletingGroup}
        disabled={!groupToDelete}
        onClose={() => {
          if (deletingGroup) return;
          setIsDeleteGroupModalOpen(false);
          setGroupToDelete(null);
          setDeleteGroupError("");
        }}
        onConfirm={confirmDeleteGroupFromBar}
      />
    </>
  );
}
