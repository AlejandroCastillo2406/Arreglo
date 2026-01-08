// src/pages/DashboardPage.jsx
// Página principal del dashboard: muestra métricas y alertas recientes
import React, { useEffect, useState, useMemo } from "react";
import "../styles/main-dashboard.css";
import Pagination from "../components/Paginacion";
import RFCHistoricoModal from "../components/RFCHistoricoModal";
import ExcedentesModal from "../components/ExcedentesModal";
import PlanExpiredModal from "../components/PlanExpiredModal";
import { useAuth } from "../context/AuthContext";
import { useAppData } from "../context/AppDataContext";
import Loader from "../components/Loader";
import { Link } from "react-router-dom";
import InfoTooltip from "../components/InfoTooltip";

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
    stats,
    statsLoading,
    statsError,
    loadStats,
    alertasByPage,
    alertasLoading,
    alertasError,
    loadAlertas,
    tenantMe,
    loadTenantMe,
  } = useAppData();

  const { logout } = useAuth();
  const [page, setPage] = useState(1);
  const [rfcOpen, setRfcOpen] = useState("");
  const [excedentesOpen, setExcedentesOpen] = useState(false);
  const [planExpiredOpen, setPlanExpiredOpen] = useState(false);

  // estado de ordenamiento
  const [sortField, setSortField] = useState("fecha"); // 'rfc' | 'estatus' | 'fecha'
  const [sortDir, setSortDir] = useState("desc"); // 'asc' | 'desc'

  // Cargar stats 1 vez (o desde caché)
  useEffect(() => {
    loadStats().catch(() => {});
  }, [loadStats]);

  useEffect(() => {
    loadTenantMe().catch(() => {});
  }, [loadTenantMe]);

  // ✅ CORRECCIÓN: Validamos usando la propiedad directa en la raíz de tenantMe
  useEffect(() => {
    if (tenantMe && tenantMe.fecha_fin_plan) {
      const fechaFin = new Date(tenantMe.fecha_fin_plan);
      const hoy = new Date();

      if (hoy > fechaFin) {
        setPlanExpiredOpen(true);
      } else {
        setPlanExpiredOpen(false);
      }
    }
  }, [tenantMe]);

  const isFreePlan = Number(tenantMe?.plan_id) === 5;

  // Cargar alertas para la página actual (usa cache en contexto)
  useEffect(() => {
    loadAlertas({ page }).catch(() => {});
  }, [loadAlertas, page]);

  const currentPageData = alertasByPage[page] || {
    proveedores: [],
    totalPages: 1,
  };

  const prov = currentPageData.proveedores;
  const totalPages = currentPageData.totalPages;
  const isInitialLoading = alertasLoading && !alertasByPage[page];

  // ✅ NUEVO: version SAT (viene del endpoint /api/v1/tenants/proveedores)
  // Soporta varios nombres por si el contexto lo mapea distinto.
  const versionSatRaw =
    currentPageData.version_sat ||
    currentPageData.versionSat ||
    currentPageData?.meta?.version_sat ||
    null;

  const versionSatLabel = fmtSatVersion(versionSatRaw);

  // -------- ORDENAMIENTO DE LA TABLA --------
  const sortedProv = useMemo(() => {
    const copy = [...prov];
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

  // Derivados de stats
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

  // Botón: fuerza recarga de stats + alertas (ignora cache)
  const handleRefreshAll = async () => {
    try {
      await Promise.all([
        loadStats({ force: true }),
        loadAlertas({ page, force: true }),
      ]);
    } catch {
      // errores ya se guardan en statsError / alertasError
    }
  };

  return (
    <>
      {isInitialLoading && <Loader text="Cargando tu información.." />}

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
            <a
              href="/plan"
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
            </a>
            <button
              className="ax-btn ax-btn--ghost ax-btn-dr"
              onClick={() => setExcedentesOpen(true)}
            >
              Pagar excedentes
              {feeEstimate != null ? ` ($${feeEstimate.toLocaleString()})` : ""}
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

      {/* Tabla de alertas recientes */}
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

          {/* ✅ NUEVO: versión SAT */}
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
              Version SAT: {versionSatLabel}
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
                      {/* ✅ Solo desktop */}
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
              {alertasLoading && (
                <tr>
                  <td colSpan={4}>Cargando…</td>
                </tr>
              )}

              {!alertasLoading && sortedProv.length === 0 && (
                <tr>
                  <td colSpan={4}>Sin resultados</td>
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

                          {/* ✅ Solo móvil */}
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

        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </div>

      <ExcedentesModal
        open={excedentesOpen}
        onClose={() => setExcedentesOpen(false)}
      />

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

      {(statsError || alertasError) && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {statsError || alertasError}
        </div>
      )}
    </>
  );
}
