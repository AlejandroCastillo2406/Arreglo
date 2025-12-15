//Pagina de conciliaciones: muestra el historial de conciliaciones automáticas y manuales
import React, { useMemo, useState, useEffect } from "react";
import "../styles/conciliacion.css";
import "../styles/conciliationDrawer.css";
import ConciliacionDrawer from "../components/ConciliationDrawer";
import Pagination from "../components/Paginacion";
import { useAppData } from "../context/AppDataContext";
import { useAuth } from "../context/AuthContext";
import SmartSelect from "../components/SmartSelect";
import Loader from "../components/Loader";
export default function ConciliacionesPage() {
  const { user } = useAuth();
  const tenant_api_key = user?.tenant_api_key;

  const {
    conciliacionesByPage,
    conciliacionesLoading,
    conciliacionesError,
    loadConciliaciones,
  } = useAppData();

  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);

  const [filterTipo, setFilterTipo] = useState("Todos");
  const [filterVersion, setFilterVersion] = useState("Todas");

  useEffect(() => {
    loadConciliaciones({ page }).catch(() => {});
  }, [page, loadConciliaciones]);

  const current = conciliacionesByPage[page] || {
    rows: [],
    totalPages: 1,
    availableTipos: [],
    availableVersions: [],
    footer: { conciliaciones_totales: 0, rfc_mes: 0, tiempo_promedio_ms: 0 },
  };

  const rows = current.rows;
  const selected = useMemo(
    () => rows.find((r) => r.id === openId) || null,
    [rows, openId]
  );

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (filterTipo !== "Todos" && row.tipoConciliacion !== filterTipo)
        return false;
      if (filterVersion !== "Todas" && row.version !== filterVersion)
        return false;
      return true;
    });
  }, [rows, filterTipo, filterVersion]);

  const dataFooter = current.footer;
  const isInitialLoading = conciliacionesLoading && !conciliacionesByPage[page];


  const handleRefresh = async () => {
    if (!tenant_api_key) return;
    try {
      await loadConciliaciones({ page, force: true });
    } catch {
      // errores ya se guardan en conciliacionesError
    }
  };

  // Opciones para SmartSelect
  const tipoOptions = [
    { value: "Todos", label: "Todos" },
    ...current.availableTipos.map((t) => ({
      value: t,
      label: t,
    })),
  ];

  const versionOptions = [
    { value: "Todas", label: "Todas" },
    ...current.availableVersions.map((v) => ({
      value: v,
      label: v,
    })),
  ];

  return (
    <>
        {isInitialLoading && <Loader text="Cargando tus conciliaciones.." />}

      <div className="ax-card ax-card--row ax-card--flush">
        <div>
          <h2 className="ax-page-title">Conciliaciones</h2>
          <p className="ax-subtitle">
            Consulta el historial de conciliaciones automáticas y manuales.
          </p>
        </div>
        {/* Botón para refrescar manualmente */}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            className="ax-btn ax-btn--ghost ax-btn-dr"
            onClick={handleRefresh}
            style={{ width: "40px", height: "40px", fontSize: "18px" }}
          >
            ↻
          </button>
        </div>
      </div>

      {/* Filtros con SmartSelect */}
      <div className="ax-card">
        <div className="ax-toolbar">
          <div className="ax-control">
            <label className="ax-label">Tipo</label>
            <SmartSelect
              size="sm"
              value={filterTipo}
              onChange={(val) => {
                setFilterTipo(val);
                setPage(1);
              }}
              options={tipoOptions}
              allowSearch={false}
            />
          </div>

          <div className="ax-control">
            <label className="ax-label">Versión SAT</label>
            <SmartSelect
              size="sm"
              value={filterVersion}
              onChange={(val) => {
                setFilterVersion(val);
                setPage(1);
              }}
              options={versionOptions}
              allowSearch
            />
          </div>
        </div>
      </div>

      {/* Tabla principal */}
      <div className="ax-card">
        <div className="ax-table-wrap">
          <table className="ax-table">
            <thead>
              <tr>
                <th>Fecha ejecución</th>
                <th>Tipo</th>
                <th>Versión SAT</th>
                <th>RFCs</th>
                <th>Coincidencias</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>

            <tbody>
  {conciliacionesLoading && (
    <tr>
      <td colSpan="7">Cargando…</td>
    </tr>
  )}

  {!conciliacionesLoading && filteredRows.length === 0 && (
    <tr>
      <td colSpan="7">Sin resultados</td>
    </tr>
  )}

  {!conciliacionesLoading &&
    filteredRows.map((row) => (
      <tr key={row.id}>
        <td data-label="Fecha ejecución">{row.fecha}</td>

        <td data-label="Tipo">
          {row.tipo.map((t, i) => (
            <span
              key={i}
              className={`ax-chip ${
                /auto/i.test(t) ? "ax-chip--auto" : "ax-chip--burst"
              }`}
            >
              {t}
            </span>
          ))}
        </td>

        <td data-label="Versión SAT">{row.version}</td>
        <td data-label="RFCs">{row.procesados}</td>
        <td data-label="Coincidencias">{row.coincidencias}</td>

        <td data-label="Estado">
          {/^completada$/i.test(row.estado) && (
            <span className="ax-badge ax-badge--success">Completada</span>
          )}
          {/parcial/i.test(row.estado) && (
            <span className="ax-badge ax-badge--warn">Parcial</span>
          )}
          {/error|fall/i.test(row.estado) && (
            <span className="ax-badge ax-badge--danger">Error</span>
          )}
        </td>

        <td data-label="Acción">
          <button
            className="ax-link"
            onClick={() => setOpenId(row.id)}
          >
            Ver detalle
          </button>
        </td>
      </tr>
    ))}
</tbody>

          </table>
        </div>

        <Pagination
          page={page}
          totalPages={current.totalPages}
          onChange={setPage}
        />
      </div>

      {/* KPIs footer */}
      <div className="ax-grid ax-grid--three">
        <div className="ax-card ax-kpi">
          <div className="ax-kpi-label">Conciliaciones este mes</div>
          <div className="ax-kpi-value">
            {dataFooter.conciliaciones_totales}
          </div>
        </div>

        <div className="ax-card ax-kpi">
          <div className="ax-kpi-label">RFCs conciliados</div>
          <div className="ax-kpi-value">{dataFooter.rfc_mes}</div>
        </div>

        <div className="ax-card ax-kpi">
          <div className="ax-kpi-label">Tiempo promedio</div>
          <div className="ax-kpi-value">
            {dataFooter.tiempo_promedio_ms / 1000 || 0} seg
          </div>
        </div>
      </div>

      <ConciliacionDrawer
        open={!!openId}
        onClose={() => setOpenId(null)}
        row={selected}
        tenantApiKey={tenant_api_key}
      />

      {conciliacionesError && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {conciliacionesError}
        </div>
      )}
    </>
  );
}
