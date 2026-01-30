// src/pages/ExcedentesSuccess.jsx
import React, { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import "../styles/main-dashboard.css";
import "../styles/conciliationDrawer.css";
import config from "../utils/config";

const { VITE_APP_BACKEND, VITE_DETALLE_COMPRA } = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + path;
  return base + path;
}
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
export default function ExcedentesSuccess() {
  const [searchParams] = useSearchParams();
  const ordenId = searchParams.get("orden_id");
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!ordenId) return;
    let alive = true;

    async function load() {
      setLoading(true);
      setErr("");
      try {
        const base = joinUrl(VITE_APP_BACKEND, VITE_DETALLE_COMPRA);
        const url = `${base}/${encodeURIComponent(ordenId)}`;
        const token = requireBearer()
        const res = await fetch(url, {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
        }});

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(`HTTP ${res.status} ${txt || ""}`);
        }

        const data = await res.json();
        if (!alive) return;
        setOrder(data);
      } catch (e) {
        if (!alive) return;
        setErr(e.message || "Error al cargar detalles de la orden.");
      } finally {
        if (alive) setLoading(false);
      }
    }

    load();
    return () => {
      alive = false;
    };
  }, [ordenId]);

  const isPaid = !!order?.pagado_at;
  const isConciliated = !!order?.conciliado;

  // Ahora rfcs es array de objetos: { rfc, estado_sat, version_sat }
  const rfcs = Array.isArray(order?.rfcs) ? order.rfcs : [];
  const cantRfcs = order?.cantidad_rfcs || rfcs.length || 0;
  const montoTotal = order?.monto_total || 0;

  const versionSatGlobal =
    rfcs.length > 0 ? rfcs[0].version_sat || "—" : "—";

  return (
    <div
      className="ex-thankyou-wrapper"
      style={{ maxWidth: 800, margin: "0rem auto" }}
    >
      <div className="ax-card" style={{ padding: "2rem" }}>
        <div style={{ textAlign: "center", marginBottom: "1.5rem" }}>
          {isPaid ? (
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "999px",
                margin: "0 auto 0.75rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#dcfce7",
              }}
            >
              <span style={{ fontSize: 28 }}>✅</span>
            </div>
          ) : (
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: "999px",
                margin: "0 auto 0.75rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#fef3c7",
              }}
            >
              <span style={{ fontSize: 28 }}>⏳</span>
            </div>
          )}

          <h1 className="ax-page-title" style={{ marginBottom: 4 }}>
            {isPaid ? "¡Pago recibido!" : "Estamos procesando tu orden"}
          </h1>
          <p className="ax-subtitle">
            {isPaid
              ? "Tu pago de excedentes se registró correctamente. A continuación verás el comprobante y el detalle de los RFCs incluidos."
              : "Si ya completaste el pago, esta orden se actualizará automáticamente en cuanto Stripe lo confirme."}
          </p>
        </div>

        {/* Resumen principal */}
        <div
          className="ax-grid ax-grid--three"
          style={{ marginBottom: "1.5rem" }}
        >
          <div className="ax-card ax-kpi">
            <div className="ax-kpi-label">Orden</div>
            <div className="ax-kpi-value" style={{ fontSize: "1rem" }}>
              {ordenId || "—"}
            </div>
          </div>
          <div className="ax-card ax-kpi">
            <div className="ax-kpi-label">RFCs incluidos</div>
            <div className="ax-kpi-value">{cantRfcs}</div>
          </div>
          <div className="ax-card ax-kpi">
            <div className="ax-kpi-label">Monto total</div>
            <div className="ax-kpi-value">
              ${montoTotal.toLocaleString("es-MX")}
            </div>
          </div>
        </div>

        {/* Estado y fechas */}
        <div
          className="ax-grid ax-grid--two"
          style={{ marginBottom: "1.5rem" }}
        >
          <div className="ax-card">
            <div className="ax-card-header">
              <h3 className="ax-card-title">Estado</h3>
            </div>
            <div className="ax-meta">
              <p>
                <strong>Pago:</strong>{" "}
                {isPaid ? "Confirmado" : "Pendiente de confirmación"}
              </p>
              <p>
                <strong>Conciliación:</strong>{" "}
                {isConciliated
                  ? "Los RFCs ya fueron conciliados."
                  : "Se conciliarán en la siguiente ejecución automática."}
              </p>
              <p>
                <strong>Creada:</strong>{" "}
                {order?.created_at || "Fecha no disponible"}
              </p>
              <p>
                <strong>Pagada:</strong>{" "}
                {order?.pagado_at || "En espera de confirmación"}
              </p>
              {order?.expira_at && (
                <p>
                  <strong>Expira:</strong> {order.expira_at}
                </p>
              )}
              {/* Versión SAT usada (tomada del primer RFC) */}
              <p>
                <strong>Versión SAT:</strong> {versionSatGlobal}
              </p>
            </div>
          </div>

          <div className="ax-card">
            <div className="ax-card-header">
              <h3 className="ax-card-title">¿Qué sigue?</h3>
            </div>
            <div className="ax-meta">
              <ul
                style={{
                  paddingLeft: "1.25rem",
                  margin: 0,
                  lineHeight: 1.7,
                }}
              >
                <li>
                  Podrás ver el impacto en tu plan y conciliaciones dentro del
                  dashboard.
                </li>
                <li>
                  Si esta orden se asocia a una conciliación automática, verás
                  el detalle en la sección de{" "}
                  <strong>Conciliaciones</strong>.
                </li>
                <li>
                  Puedes descargar o imprimir esta pantalla como comprobante
                  interno.
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Tabla de RFCs con estado_sat y version_sat */}
        <div className="ax-card" style={{ marginBottom: "1.5rem" }}>
          <div className="ax-card-header">
            <h3 className="ax-card-title">RFCs incluidos</h3>
          </div>
          <div
            className="ax-table-wrap"
            style={{ maxHeight: 260, overflowY: "auto" }}
          >
            <table className="ax-table ax-table--compact">
              <thead>
                <tr>
                  <th>#</th>
                  <th>RFC</th>
                  <th>Estado SAT</th>
                  <th>Versión SAT</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={4}>Cargando detalles…</td>
                  </tr>
                )}
                {!loading && rfcs.length === 0 && (
                  <tr>
                    <td colSpan={4}>
                      No se encontraron RFCs en esta orden.
                    </td>
                  </tr>
                )}
                {!loading &&
                  rfcs.map((item, idx) => (
                    <tr key={item.rfc ?? idx}>
                      <td>{idx + 1}</td>
                      <td>{item.rfc}</td>
                      <td>{item.estado_sat || "—"}</td>
                      <td>{item.version_sat || "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Acciones */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <button
            className="ax-btn ax-btn--ghost"
            type="button"
            onClick={() => navigate("/app")}
            style={{ width: "200px" }}
          >
            ← Ir al dashboard
          </button>
          <button
            className="ax-btn ax-btn--ghost"
            type="button"
            onClick={() => window.print()}
            style={{ width: "200px" }}
          >
            Imprimir comprobante
          </button>
        </div>

        {err && (
          <div className="ax-error" style={{ marginTop: 12 }}>
            {err}
          </div>
        )}
      </div>
    </div>
  );
}
