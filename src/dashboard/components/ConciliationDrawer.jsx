// src/components/ConciliationDrawer.jsx
import React, { useEffect, useMemo, useState } from "react";
import "../styles/conciliationDrawer.css";
import { Link } from "react-router-dom";
import config from "../utils/config";
import { downloadEndpoint } from "../utils/download";
const { VITE_APP_BACKEND, VITE_CONCILIACION_DETALLE } = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

function msToHuman(ms) {
  if (!ms && ms !== 0) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  const rem = (s % 60).toFixed(0);
  return `${m}m ${rem}s`;
}


function estadoToBadge(estado = "") {
  const e = (estado || "").toLowerCase();
  if (/definitivo|cancelado/.test(e)) return "ax-badge ax-badge--danger";
  if (/presunto|observación|revisión/.test(e)) return "ax-badge ax-badge--warn";
  if (/válido|sentencia favorable|desvirtuado|regularizado/.test(e)) return "ax-badge ax-badge--success";
  return "ax-badge ax-badge--muted";
}
function getBearerToken() {
  return (
    localStorage.getItem("axfiis_access_token") ||
    localStorage.getItem("token") ||
    null
  );
}
export default function ConciliacionDrawer({ open, onClose, row }) {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [detalle, setDetalle] = useState(null);
  const [downloading, setDownloading] = useState(null); // null | "pdf" | "csv"

  async function handleDownload(kind) {
  if (!row?.id) return;

  // ✅ bloquea si ya hay una descarga corriendo
  if (downloading) return;

  const token = getBearerToken();
  if (!token) {
    setErr("No hay sesión activa. Inicia sesión de nuevo.");
    return;
  }

  setErr("");
  setDownloading(kind);

  try {
    const suffix = kind === "pdf" ? "descargar-pdf" : "descargar-csv";
    const path = `${VITE_CONCILIACION_DETALLE}/${row.id}/${suffix}`;

    await downloadEndpoint({
      baseUrl: VITE_APP_BACKEND,
      path,
      headers: {
        Authorization: `Bearer ${token}`,
      },
      fallbackName: `conciliacion-${row.id}.${kind}`,
    });
  } catch (e) {
    setErr(e?.message || "No se pudo descargar el archivo");
  } finally {
    setDownloading(null);
  }
}

  // Cargar detalle al abrir con id
  useEffect(() => {
    let alive = true;
    async function load() {
      if (!open || !row?.id) return;
      setLoading(true);
      setErr("");
      try {
        const token = getBearerToken();
        if (!token) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");
        const url = joinUrl(VITE_APP_BACKEND, `${VITE_CONCILIACION_DETALLE}/${row.id}`);
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!alive) return;
        setDetalle(data);
      } catch (e) {
        if (alive) setErr(e.message || "Error al cargar detalle");
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    return () => { alive = false; };
  }, [open, row?.id]);

  // KPIs (si hay detalle usa los reales, si no toma los del row como fallback)
  const stats = useMemo(() => {
    if (!row) return null;
    const rfcs_procesados = detalle?.rfcs_procesados ?? row.procesados ?? 0;
    const coincidencias = detalle?.coincidencias ?? row.coincidencias ?? 0;
    const sin_coinc = detalle?.sin_coincidencias ?? Math.max(0, rfcs_procesados - coincidencias);
    const dur = detalle?.duracion_ms;

    return [
      { label: "RFCs procesados", value: rfcs_procesados },
      { label: "Coincidencias", value: coincidencias },
      { label: "Sin coincidencias", value: sin_coinc },
      { label: "Duración", value: msToHuman(dur) },
    ];
  }, [detalle, row]);

  const rfcs = detalle?.rfcs || [];

  return (
    <div className={`ax-drawer ${open ? "ax-drawer--open" : ""}`} aria-hidden={!open}>
      <div className="ax-drawer-head">
        <div>
          <div className="ax-drawer-title">
            { row?.tipo?.[0] || row?.tipo || "Conciliación" } · {row?.estado || "—"}
          </div>
          <div className="ax-drawer-sub">
            {row?.fecha} · Versión SAT: {row?.version}
          </div>
        </div>
        <button className="ax-drawer-close" onClick={onClose} aria-label="Cerrar">✕</button>
      </div>

      {/* Errores */}
      {err && <div className="ax-error" style={{ margin: "0 16px 10px" }}>{err}</div>}

      {/* Stats */}
      <div className="ax-drawer-stats">
        {stats && stats.map((s, i) => (
          <div key={i} className="ax-dstat">
            <div className="ax-dstat-label">{s.label}</div>
            <div className="ax-dstat-value">{s.value}</div>
          </div>
        ))}
      </div>

      {/* Resultados destacados (primeros 3 con coincidencia si hay) */}
      <div className="ax-drawer-block">
        <div className="ax-drawer-block-title">Resultados destacados</div>
        <div className="ax-table-wrap">
          <table className="ax-table ax-table--compact">
            <thead>
              <tr>
                <th>RFC</th>
                <th>Estado SAT</th>
                <th>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={3}>Cargando…</td></tr>}
              {!loading && rfcs.length === 0 && (
                <tr><td colSpan={3}>Sin registros</td></tr>
              )}
              {!loading && rfcs.slice(0, 3).map((r, idx) => {
                const coincide = (r.estado || "").toLowerCase() !== "no encontrado";
                return (
                  <tr key={idx}>
                    <td>{r.rfc}</td>
                    <td><span className={estadoToBadge(r.estado)}>{r.estado}</span></td>
                    <td>{coincide ? "Coincidencia" : "Sin coincidencia"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Resumen técnico */}
      <div className="ax-drawer-block">
        <div className="ax-drawer-block-title">Resumen técnico</div>
        <pre className="ax-codebox">{
          JSON.stringify({
            execution_id: detalle?.resumen_tecnico?.execution_id || row?.id || "-",
            status: detalle?.resumen_tecnico?.status || "—",
            processed: detalle?.resumen_tecnico?.processed ?? (row?.procesados ?? 0),
            matched: detalle?.resumen_tecnico?.matched ?? (row?.coincidencias ?? 0),
          }, null, 2)
        }</pre>
      </div>

      {/* Footer */}
      <div className="ax-drawer-footer">
        <button
          onClick={() => handleDownload("pdf")}
          className="ax-btn ax-btn--primary ax-btn-concil"
          disabled={!!downloading}
          aria-busy={downloading === "pdf"}
          style={{
            opacity: downloading ? 0.75 : 1,
            cursor: downloading ? "not-allowed" : "pointer",
          }}
        >
          {downloading === "pdf" ? "Descargando…" : "Descargar PDF"}
        </button>

        <button
          onClick={() => handleDownload("csv")}
          className="ax-btn ax-btn--ghost ax-btn-dr"
          disabled={!!downloading}
          aria-busy={downloading === "csv"}
          style={{
            opacity: downloading ? 0.75 : 1,
            cursor: downloading ? "not-allowed" : "pointer",
          }}
        >
          {downloading === "csv" ? "Descargando…" : "Exportar CSV"}
        </button>

        <Link
          to={row ? `/app/conciliaciones/${row.id}` : "#"}
          state={{
            estado: row?.estado,
            fecha: row?.fecha,
            tipo: Array.isArray(row?.tipo) ? row.tipo[0] : row?.tipo,
            version: row?.version,
          }}
          style={{ textAlign: "center", fontSize: 12, textDecoration: "underline" }}
        >
          Ver más detalles
        </Link>
      </div>

    </div>
  );
}
