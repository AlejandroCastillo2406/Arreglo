import React, { useEffect, useMemo, useState } from "react";
import config from "../utils/config";

const { VITE_APP_BACKEND, VITE_HISTORICO_RFC } = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}
function estadoToBadge(estado = "") {
  const e = (estado || "").toLowerCase();
  if (/definitivo|cancelado/.test(e)) return "ax-badge ax-badge--danger";
  if (/presunto|observaci|revisi/.test(e)) return "ax-badge ax-badge--warn";
  if (/v[áa]lido|sentencia favorable|desvirtuado|regularizado/.test(e)) return "ax-badge ax-badge--success";
  if (/no disponible/.test(e)) return "ax-badge ax-badge--muted";
  return "ax-badge ax-badge--muted";
}
function getBearerToken() {
  return (
    localStorage.getItem("axfiis_access_token") ||
    localStorage.getItem("token") ||
    null
  );
}
export default function RFCHistoricoModal({ open, rfc, onClose }) {

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [items, setItems] = useState([]);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!open || !rfc) return;
      setLoading(true);
      setErr("");
      try {
        const token = getBearerToken();
        if (!token) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");

        const url = joinUrl(VITE_APP_BACKEND, `${VITE_HISTORICO_RFC}/${encodeURIComponent(rfc)}`);
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!alive) return;

        // Ajuste al shape real: data.historial
        const arr = Array.isArray(data?.historial) ? data.historial : [];
        setItems(arr);
      } catch (e) {
        if (alive) setErr(e.message || "Error al cargar histórico");
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    return () => { alive = false; };
  }, [open, rfc]);

  const normalized = useMemo(() => {
    // Normalizamos al esquema de la tabla del modal:
    // Fecha -> version (p. ej. "2025-08-31")
    // Estado -> situacion_contribuyente
    // Detalle -> nombre_contribuyente
    return items.map((it) => ({
      fecha: it.version || "—",
      estado: it.situacion_contribuyente || "—",
      detalle: it.nombre_contribuyente || "—",
      rfc: it.rfc || rfc || "—",
      raw: it,
    }));
  }, [items, rfc]);

  return (
    <div className={`ax-modal ${open ? "ax-modal--open" : ""}`} aria-hidden={!open}>
      <div className="ax-modal-dialog">
        <div className="ax-modal-head">
          <div>
            <div className="ax-modal-title">Histórico SAT — {rfc || "—"}</div>
            <div className="ax-modal-sub">Movimientos y estatus registrados para este RFC.</div>
          </div>
          <button className="ax-modal-close" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>

        {err && <div className="ax-error" style={{ margin: "0 16px 12px" }}>{err}</div>}

        <div className="ax-table-wrap">
          <table className="ax-table">
            <thead>
              <tr>
                <th>Versión SAT</th>              {/* mostrando 'version' */}
                <th>Estado SAT</th>         {/* situacion_contribuyente */}
                <th>Nombre Contribuyente</th>   {/* nombre_contribuyente */}
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={3}>Cargando…</td></tr>}
              {!loading && normalized.length === 0 && <tr><td colSpan={3}>Sin registros</td></tr>}
              {!loading && normalized.map((row, idx) => (
                <tr key={idx}>
                  <td>{row.fecha}</td>
                  <td><span className={estadoToBadge(row.estado)}>{row.estado}</span></td>
                  <td>{row.detalle}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="ax-modal-foot">
          <button className="ax-btn" onClick={onClose}>Cerrar</button>
        </div>
      </div>

      <div className="ax-modal-backdrop" onClick={onClose} />
    </div>
  );
}
