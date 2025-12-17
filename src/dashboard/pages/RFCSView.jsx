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

/** * Helper para normalizar los grupos de una fila en un Array.
 * Asume que el backend devuelve un string único o quizas separado por comas.
 * Ajusta esto si tu backend ya devuelve un array real en row.grupos.
 */
function getGroupsOfRow(row) {
  if (Array.isArray(row.grupos)) return row.grupos.map(g => toTitleCase(g));
  if (row.grupo) {
    // Si viene como string "Grupo A, Grupo B"
    if (typeof row.grupo === 'string' && row.grupo.includes(',')) {
      return row.grupo.split(',').map(s => toTitleCase(s.trim()));
    }
    // Si es un solo string
    return [toTitleCase(row.grupo)];
  }
  return [];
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

  // --- ESTADOS PARA MODALES ---
  // 1. Crear nuevo grupo
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [selectedRfcsForGroup, setSelectedRfcsForGroup] = useState([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // 2. Asignar grupos (Modal de la tabla)
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [targetRfcData, setTargetRfcData] = useState(null); // { rfc, currentGroups: [] }
  const [assignSelection, setAssignSelection] = useState([]); // Array de strings (nombres de grupos)
  const [savingAssignment, setSavingAssignment] = useState(false);

  // --- ESTADO PARA CARRUSEL VISUAL ---
  // Guarda el índice actual visible para cada RFC: { "RFC123": 0, "RFC456": 1 }
  const [groupIndices, setGroupIndices] = useState({});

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
  const [filterGrupo, setFilterGrupo] = useState("Todos");

  // --- 1. SOLUCIÓN ERROR DUPLICATE KEYS ---
  // Filtramos los grupos para asegurar que sean únicos por nombre antes de renderizar
  const uniqueGrupos = useMemo(() => {
    if (!Array.isArray(grupos)) return [];
    const seen = new Set();
    return grupos.filter(g => {
      const name = toTitleCase(g.nombre_grupo || g.nombre || g.name || "");
      if (!name || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  }, [grupos]);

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

  // --- LÓGICA CARRUSEL ---
  const handleNextGroup = (rfc, totalGroups) => {
    setGroupIndices(prev => {
      const current = prev[rfc] || 0;
      const next = (current + 1) % totalGroups;
      return { ...prev, [rfc]: next };
    });
  };

  // --- 2. SOLUCIÓN REFERENCE ERROR: DEFINICIÓN DE OPENASSIGNMODAL ---
  const openAssignModal = (row) => {
    const currentGroups = getGroupsOfRow(row);
    setTargetRfcData({ rfc: row.rfc, name: row.razon_social });
    setAssignSelection(currentGroups); // Pre-seleccionar los existentes
    setIsAssignModalOpen(true);
  };

  const toggleAssignSelection = (groupName) => {
    setAssignSelection(prev => {
      if (prev.includes(groupName)) return prev.filter(g => g !== groupName);
      return [...prev, groupName];
    });
  };

  // --- 3. SOLUCIÓN PUT ARRAY (CORREGIDO: endpoint termina en /grupo) ---
  const handleSaveAssignments = async () => {
    if (!targetRfcData) return;
    setSavingAssignment(true);
    try {
      const rfc = targetRfcData.rfc;
      
      const base = joinUrl(VITE_APP_BACKEND, VITE_PROVEEDORES_EDIT);
      
      // AQUÍ ESTÁ EL CAMBIO: La URL debe terminar en "/grupo" (singular)
      // Basado en tu CURL: http://.../rfcs/ALV081202S79/grupo
      const url = `${base}/${encodeURIComponent(rfc)}/grupo`;

      const res = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(tenant_api_key ? { "x-api-key": tenant_api_key } : {}),
        },
        // El body está correcto, enviando el objeto con el array "grupos"
        body: JSON.stringify({ grupos: assignSelection }),
      });

      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      // Actualizamos UI localmente
      setRows(prev => prev.map(row => {
        if (row.rfc === rfc) {
            return { ...row, grupos: assignSelection, grupo: assignSelection.join(", ") };
        }
        return row;
      }));

      setIsAssignModalOpen(false);

    } catch (error) {
      console.error(error);
      alert("Error al asignar grupos.");
    } finally {
      setSavingAssignment(false);
    }
  };


  // Manejar checkboxes del modal
  const toggleRfcSelection = (rfc) => {
    setSelectedRfcsForGroup(prev => 
      prev.includes(rfc) ? prev.filter(r => r !== rfc) : [...prev, rfc]
    );
  };


  const handleCreateGroupSubmit = async () => {
    if (!newGroupName.trim()) return alert("El nombre del grupo es obligatorio.");
    setCreatingGroup(true);
    try {
      const nombreFinal = toTitleCase(newGroupName);
      const nuevoGrupo = await createGrupo(nombreFinal);
      const realName = (nuevoGrupo && (nuevoGrupo.nombre_grupo || nuevoGrupo.nombre || nuevoGrupo.name)) || nombreFinal;

      // Si seleccionaste RFCs al crear, los asignamos también
      if (selectedRfcsForGroup.length > 0) {
        // Nota: Si quieres usar el PUT Array aquí también, tendrías que iterar y hacer PUT
        // Pero usaremos el context assignGrupoToRfc para mantener compatibilidad simple
        await Promise.all(selectedRfcsForGroup.map(rfc => assignGrupoToRfc(rfc, realName)));
        
        setRows(prev => prev.map(row => 
          selectedRfcsForGroup.includes(row.rfc) ? { ...row, grupo: realName } : row
        ));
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
      // 1. Filtro de texto (Search)
      if (
        term &&
        !(
          row.rfc?.toLowerCase().includes(term) ||
          row.razon_social?.toLowerCase().includes(term)
        )
      ) {
        return false;
      }
      // 2. Filtro SAT
      if (filterSat !== "Todos") {
        if ((row.estado_sat || "") !== filterSat) return false;
      }
      // 3. Filtro Operativo
      if (filterOper !== "Todos") {
        if ((row.estado_operativo || "") !== filterOper) return false;
      }
      // 4. NUEVO: Filtro por Grupo
      if (filterGrupo !== "Todos") {
        const rowGroups = getGroupsOfRow(row); // Usamos tu función helper existente
        if (!rowGroups.includes(filterGrupo)) return false;
      }

      return true;
    });
  }, [rows, search, filterSat, filterOper, filterGrupo]); // <--- No olvides agregar filterGrupo aquí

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

      {/* --- NUEVA BARRA DE GRUPOS --- */}
      {/* Esta sección muestra los grupos disponibles visualmente */}
      <div className="rf-group-bar">
        <button className="rf-group-add-btn" onClick={() => setIsGroupModalOpen(true)}>
          <span>+</span> Nuevo grupo
        </button>
        
        {Array.isArray(grupos) && grupos.map((g, idx) => (
          <div key={idx} className="rf-group-chip">
            <span className="rf-group-chip-dot"></span>
            {toTitleCase(g.nombre_grupo || g.nombre || g.name || "Grupo")}
          </div>
        ))}
        
        {(!grupos || grupos.length === 0) && !gruposLoading && (
          <div style={{fontSize: 12, color: '#9ca3af', fontStyle:'italic', paddingLeft: 8}}>
            No hay grupos creados
          </div>
        )}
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

          <div className="ax-control">
            <label className="ax-label">Grupo</label>
            <SmartSelect
              size="sm"
              value={filterGrupo}
              allowSearch={true} // Permitimos búsqueda porque pueden ser muchos grupos
              onChange={(val) => {
                setFilterGrupo(val);
                setPage(1);
              }}
              options={[
                { value: "Todos", label: "Todos" },
                // Mapeamos los uniqueGrupos que ya calculaste arriba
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

       {/* TABLA PRINCIPAL */}
        <div className="ax-table-wrap">
          <table className="ax-table rf-table">
            <thead>
              <tr><th>RFC</th><th>Razón social</th><th>Estado SAT</th><th>Estado operativo</th><th>Grupo</th><th>Última actualización</th><th>Acciones</th></tr>
            </thead>
            <tbody>
              {!rfcsLoading && filteredRows.map((row) => {
                const badgeCls = satToBadge(row.estado_sat);
                
                // --- Lógica de visualización del CARRUSEL ---
                const rowGroups = getGroupsOfRow(row); // Array de grupos
                const currentIndex = groupIndices[row.rfc] || 0;
                // Nos aseguramos de que el índice sea válido
                const safeIndex = currentIndex < rowGroups.length ? currentIndex : 0;
                const currentGroupView = rowGroups.length > 0 ? rowGroups[safeIndex] : null;

                return (
                  <tr key={row.rfc}>
                    <td data-label="RFC">{row.rfc}</td>
                    <td data-label="Razón social">{row.razon_social || "—"}</td>
                    <td data-label="Estado SAT"><span className={badgeCls}>{row.estado_sat || "—"}</span></td>
                    <td data-label="Estado operativo">
                       <SmartSelect size="sm" value={row.estado_operativo || "Activo"} allowSearch={false} forceDown onChange={(v) => updateEstado(row.rfc, v)} options={[{ value: "Activo", label: "Activo" }, { value: "Inactivo", label: "Inactivo" }]} />
                    </td>
                    
                    {/* --- CELDA DE GRUPOS (CARRUSEL) --- */}
                    <td data-label="Grupo">
                      <div className="rf-group-cell">
                        <div className="rf-carousel-top">
                            {currentGroupView ? (
                               <span className="rf-carousel-text">
    {currentGroupView}
</span>
                            ) : (
                                <span className="rf-no-group">Sin grupo</span>
                            )}
                            
                            {/* Botón flecha solo si hay más de 1 grupo */}
                            <button 
                                className="rf-carousel-arrow" 
                                disabled={rowGroups.length <= 1}
                                onClick={() => handleNextGroup(row.rfc, rowGroups.length)}
                                title="Ver siguiente grupo"
                            >
                                ›
                            </button>
                        </div>
                        <button className="rf-assign-trigger" onClick={() => openAssignModal(row)}>
                            Asignar grupos
                        </button>
                      </div>
                    </td>

                    <td data-label="Última actualización">{row.fecha_ultima_actualizacion || "—"}</td>
                    <td data-label="Acciones"><button className="ax-link rf-danger" onClick={() => deleteProveedor(row.rfc)}>Eliminar</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </div>

      {/* --- MODAL PARA CREAR GRUPO --- */}
      <div className={`ax-modal ${isGroupModalOpen ? "ax-modal--open" : ""}`}>
        <div className="ax-modal-backdrop" onClick={() => setIsGroupModalOpen(false)}></div>
        <div className="ax-modal-dialog" style={{ maxWidth: '500px' }}>
          <div className="ax-modal-head">
            <div className="ax-modal-title">Nuevo Grupo</div>
            <button className="ax-modal-close" onClick={() => setIsGroupModalOpen(false)}>×</button>
          </div>
          
          <div className="rf-modal-body">
            {/* Input del Nombre */}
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

            {/* Checkboxes para agregar RFCs inmediatamente */}
            <div>
              <label className="ax-label" style={{marginBottom: 8, display:'block'}}>
                Agregar RFCs visibles a este grupo (Opcional):
              </label>
              <div className="rf-checkbox-list-container">
                {rows.length === 0 ? (
                  <div style={{padding: 12, color: '#9ca3af', fontSize: 13}}>No hay RFCs en esta página para seleccionar.</div>
                ) : (
                  rows.map(row => (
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
              <div style={{fontSize: 11, color: '#6b7280', marginTop: 4}}>
                * Mostrando solo los RFCs de la página actual.
              </div>
            </div>
          </div>

          <div className="ax-modal-foot">
            <button className="ax-btn ax-btn--ghost" onClick={() => setIsGroupModalOpen(false)} style={{width:'auto'}}>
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

    {/* MODAL 2: ASIGNAR GRUPOS (PUT ARRAY) */}
      <div className={`ax-modal ${isAssignModalOpen ? "ax-modal--open" : ""}`}>
        <div className="ax-modal-backdrop" onClick={() => setIsAssignModalOpen(false)}></div>
        <div className="ax-modal-dialog" style={{ maxWidth: '500px' }}>
          <div className="ax-modal-head">
            <div className="ax-modal-title">Asignar Grupos</div>
            <button className="ax-modal-close" onClick={() => setIsAssignModalOpen(false)}>×</button>
          </div>
          <div className="rf-modal-body">
             {targetRfcData && (
                 <div style={{marginBottom:12}}>
                     <div style={{fontSize:12, color:'var(--muted)'}}>Editando grupos para:</div>
                     <div style={{fontWeight:700}}>{targetRfcData.name}</div>
                     <div style={{fontSize:12, color:'var(--brand)'}}>{targetRfcData.rfc}</div>
                 </div>
             )}
             <label className="ax-label">Selecciona los grupos:</label>
             <div className="rf-checkbox-list-container">
                {uniqueGrupos.length === 0 && <div style={{padding:12, fontStyle:'italic'}}>No hay grupos creados.</div>}
                {uniqueGrupos.map((g, idx) => {
                    const gName = toTitleCase(g.nombre_grupo || g.nombre || g.name || "");
                    return (
                        <label key={gName} className="rf-checkbox-item"> {/* Key única */}
                            <input type="checkbox" checked={assignSelection.includes(gName)} onChange={() => toggleAssignSelection(gName)} />
                            <div className="rf-checkbox-label"><span>{gName}</span></div>
                        </label>
                    );
                })}
             </div>
          </div>
          <div className="ax-modal-foot">
            <button 
              className="ax-btn ax-btn--ghost" 
              onClick={() => setIsAssignModalOpen(false)} 
              style={{ width: 'auto' }} 
            >
              Cancelar
              
            </button>
            <button className="ax-btn ax-btn--primary" onClick={handleSaveAssignments} disabled={savingAssignment}>{savingAssignment ? "Guardando..." : "Guardar Cambios"}</button>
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

      <div className="rf-legal">
        © 2025 Axfiis — Cumple con NOM-151 y tokenización HMAC
      </div>
    </>
  );
}
