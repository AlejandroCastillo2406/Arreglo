// src/pages/ConciliacionDetallePage.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useParams, Link, useLocation } from "react-router-dom";
import "../styles/conciliacion-detalle.css";
import config from "../utils/config";
import { useAuth } from "../context/AuthContext";
import { downloadEndpoint } from "../utils/download";

const {
  VITE_APP_BACKEND,
  VITE_CONCILIACION_DETALLE,
  VITE_GET_CORREO,
  VITE_SEND_CONCILIACION,
  VITE_RESEND_VERIFICATION,
  VITE_DOWNLOAD_VERSION
} = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + path;
  return base + path;
}

const estadoToBadge = (estado = "") => {
  const e = (estado || "").toLowerCase();
  if (/definitivo|cancelado/.test(e)) return "ax-badge ax-badge--danger";
  if (/presunto|observaci|revisi/.test(e)) return "ax-badge ax-badge--warn";
  if (
    /v[áa]lido|sentencia favorable|desvirtuado|regularizado|completad/.test(e)
  )
    return "ax-badge ax-badge--success";
  return "ax-badge ax-badge--muted";
};

const msToHuman = (ms) => {
  if (ms == null) return "—";
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  const m = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return `${m}m ${rem}s`;
};
function getBearerToken() {
  return (
    localStorage.getItem("axfiis_access_token") ||
    localStorage.getItem("token") ||
    null
  );
}
function tipoToFuente(tipo = "") {
  const t = (tipo || "").toLowerCase();

  // Automática / Excedentes pago => SAT
  if (t.includes("autom")) return "SAT";
  if (t.includes("exced")) return "SAT";

  // Federal Diaria => DOF
  if (t.includes("federal") || t.includes("diaria") || t.includes("dof")) return "DOF";

  // fallback seguro
  return "SAT";
}

function extFromContentType(ct = "") {
  const v = (ct || "").toLowerCase();
  if (v.includes("csv")) return "csv";
  if (v.includes("zip")) return "zip";
  if (v.includes("json")) return "json";
  return "csv";
}

export default function ConciliacionDetallePage() {
  const token = getBearerToken();
  const { id } = useParams();
  const { state } = useLocation(); // { estado, fecha, tipo, version } desde el drawer
  const [downloading, setDownloading] = useState(null); // null | "pdf" | "csv"

  const [detalle, setDetalle] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  // --- Notificación de usuarios ---
  const [showNotificar, setShowNotificar] = useState(false);
  const [resendBusyEmail, setResendBusyEmail] = useState(""); 
  const [correos, setCorreos] = useState([]);
  const [correosLoading, setCorreosLoading] = useState(false);
  const [correosError, setCorreosError] = useState("");
  const [selectedCorreos, setSelectedCorreos] = useState([]);
  const [sending, setSending] = useState(false);
  const [sendMsg, setSendMsg] = useState("");

  async function handleDownload(kind) {
  if (!id) return;

  // ✅ bloquea si ya hay una descarga en curso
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
    const path = `${VITE_CONCILIACION_DETALLE}/${id}/${suffix}`;

    await downloadEndpoint({
      baseUrl: VITE_APP_BACKEND,
      path,
      headers: {
        Authorization: `Bearer ${token}`,
      },
      fallbackName: `conciliacion-${id}.${kind}`,
    });
  } catch (e) {
    setErr(e?.message || "No se pudo descargar el archivo");
  } finally {
    setDownloading(null);
  }
}


  const header = {
    estado: state?.estado || "—",
    fecha: state?.fecha || "—",
    tipo: state?.tipo || "Automática",
    version: state?.version || "—",
  };

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      setErr("");
      try {
        if (!token ) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");
        const url = joinUrl(
          VITE_APP_BACKEND,
          `${VITE_CONCILIACION_DETALLE}/${encodeURIComponent(id)}`
        );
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
        if (alive) setErr(e.message || "Error al cargar el detalle");
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    return () => {
      alive = false;
    };
  }, [id]);
  useEffect(() => {
    setDownloading(null);
  }, [id]);
  // KPIs desde el detalle
  const stats = useMemo(() => {
    const proc = detalle?.rfcs_procesados ?? "—";
    const match = detalle?.coincidencias ?? "—";
    const sin =
      detalle?.sin_coincidencias ??
      (Number.isFinite(proc) && Number.isFinite(match)
        ? Math.max(0, proc - match)
        : "—");
    const dur = msToHuman(detalle?.duracion_ms);
    return [
      { label: "RFCs procesados", value: proc },
      { label: "Coincidencias detectadas", value: match },
      { label: "Sin coincidencias", value: sin },
      { label: "Duración", value: dur },
    ];
  }, [detalle]);

  const rfcs = detalle?.rfcs || [];
  const datosTec = detalle?.datos_tecnicos || null;
  const statusBadge = estadoToBadge(header.estado);

  // ---------- LÓGICA NOTIFICAR CORREOS ----------

  async function loadCorreos() {
    try {
      setCorreosLoading(true);
      setCorreosError("");
      setSendMsg("");
      if(!token) throw new Error("")

      const base = joinUrl(VITE_APP_BACKEND, VITE_GET_CORREO);
      const res = await fetch(base, {
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt || ""}`);
      }

      const data = await res.json();
      const lista = Array.isArray(data?.correos) ? data.correos : [];

      setCorreos(lista);

      // Por defecto seleccionar solo verificados + activos
      const defaults = lista
        .filter((c) => c.email_verificado && c.activo)
        .map((c) => c.email);
      setSelectedCorreos(defaults);
    } catch (e) {
      console.error(e);
      setCorreosError(e.message || "Error al cargar correos");
    } finally {
      setCorreosLoading(false);
    }
  }

  async function handleOpenNotificar() {
    setShowNotificar((prev) => {
      const next = !prev;
      return next;
    });
    if (!showNotificar && correos.length === 0) {
      await loadCorreos();
    }
  }

  function toggleCorreo(email, disabled) {
    if (disabled) return;
    setSelectedCorreos((prev) => {
      if (prev.includes(email)) {
        return prev.filter((e) => e !== email);
      }
      return [...prev, email];
    });
  }

  async function handleEnviarCorreos() {
    if (!id) return;
    if (!selectedCorreos.length) return;

    try {
      setSending(true);
      setSendMsg("");
      setCorreosError("");
      const token = getBearerToken();
      if (!token) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");

      const base = joinUrl(VITE_APP_BACKEND, VITE_SEND_CONCILIACION);
      const res = await fetch(base, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        body: JSON.stringify({
          historial_id: id,
          correos: selectedCorreos,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg =
          data.message ||
          data.detail ||
          `Error al enviar correos (HTTP ${res.status})`;
        throw new Error(msg);
      }

      setSendMsg(
        data.message ||
          "Notificación enviada correctamente a los correos seleccionados."
      );
    } catch (e) {
      console.error(e);
      setCorreosError(e.message || "No se pudo enviar la notificación.");
    } finally {
      setSending(false);
    }
  }
async function handleResendVerification(email) {

  if (!email) return;

  try {
    setResendBusyEmail(email);
    setCorreosError("");
    setSendMsg("");

    const qs = new URLSearchParams({
      email: String(email),
    }).toString();

    const url = joinUrl(VITE_APP_BACKEND, `${VITE_RESEND_VERIFICATION}?${qs}`);
        if (!token ) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: "", // body vacío como Swagger
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || data?.detail || `Error al reenviar (HTTP ${res.status})`);
    }

    setSendMsg(data?.message || `Se reenvió el correo de verificación a ${email}.`);
  } catch (e) {
    setCorreosError(e.message || "No se pudo reenviar la verificación.");
  } finally {
    setResendBusyEmail("");
  }
}
async function handleDownloadSatFullCsv() {
  if (downloading) return;

  const token = getBearerToken();
  if (!token) {
    setErr("No hay sesión activa. Inicia sesión de nuevo.");
    return;
  }

  const version = header?.version;
  if (!version || version === "—") {
    setErr("No hay versión disponible para descargar.");
    return;
  }

  setErr("");
  setDownloading("sat_full"); // ✅ nuevo estado

  try {
    const fuente = tipoToFuente(header?.tipo);
    const url = joinUrl(VITE_APP_BACKEND, VITE_DOWNLOAD_VERSION);

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ fuente, version }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(txt || `No se pudo descargar (HTTP ${res.status})`);
    }

    // Descargar binario
    const blob = await res.blob();

    // Nombre de archivo sugerido
    const ct = res.headers.get("content-type") || "";
    const ext = extFromContentType(ct);
    const safeVersion = String(version).replace(/[^\w.-]+/g, "_");
    const filename = `${fuente}-version-${safeVersion}.${ext}`;

    const a = document.createElement("a");
    const href = URL.createObjectURL(blob);
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
  } catch (e) {
    setErr(e?.message || "No se pudo descargar el CSV SAT completo");
  } finally {
    setDownloading(null);
  }
}



  return (
    <>
      <div className="ax-detail-head">
        <nav className="ax-breadcrumbs">
          <Link to="/app">Dashboard</Link>
          <span>/</span>
          <Link to="/app/conciliaciones">Conciliaciones</Link>
          <span>/</span>
          <span>Detalle</span>
        </nav>

        <div className="ax-detail-title">
          <h2>
            Conciliación {header.tipo} — {header.fecha}
          </h2>
          <div className="ax-detail-sub">
            Versión SAT: {header.version} · Estado:
            <span className={statusBadge} style={{ marginLeft: 8 }}>
              {header.estado}
            </span>
          </div>
        </div>

        <div className="ax-detail-actions">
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
        </div>

      </div>

      {/* KPIs */}
      <div className="ax-grid ax-grid--four">
        {stats.map((s, i) => (
          <div key={i} className="ax-card ax-kpi">
            <div className="ax-kpi-label">{s.label}</div>
            <div className="ax-kpi-value">{s.value}</div>
          </div>
        ))}
      </div>

      {/* Resultados de conciliación */}
      <div className="ax-card">
        <div className="ax-card-header">
          <h3 className="ax-card-title">Resultados de conciliación</h3>
        </div>
        <div className="ax-table-wrap">
          <table className="ax-table">
            <thead>
              <tr>
                <th>RFC</th>
                <th>Estado SAT</th>
                <th>Resultado</th>
                <th>Última actualización</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={4}>Cargando…</td>
                </tr>
              )}
              {!loading && rfcs.length === 0 && (
                <tr>
                  <td colSpan={4}>Sin registros</td>
                </tr>
              )}
              {!loading &&
                rfcs.map((r, idx) => (
                  <tr key={idx}>
                    <td>{r.rfc}</td>
                    <td>
                      <span className={estadoToBadge(r.estado)}>
                        {r.estado}
                      </span>
                    </td>
                    <td>
                      {r.resultado ||
                        ((r.estado || "").toLowerCase() === "no encontrado"
                          ? "Sin coincidencia"
                          : "Coincidencia")}
                    </td>
                    <td>—</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2 columnas: Historial SAT y Datos técnicos */}
      <div className="ax-grid ax-grid--two">
        <div className="ax-card" style={{maxWidth:'84%'}}>
          <h3 className="ax-card-title">Historial SAT relacionado</h3>
          <div className="ax-kv" style={{ marginTop: 8 }}>
            <div className="ax-kv-row">
              <span className="ax-k">Versión {header.version}</span>
              <span className="ax-v">Usada</span>
            </div>
          </div>
          <button
            className="ax-btn ax-btn--ghost"
            style={{ marginTop: 12 }}
            onClick={handleDownloadSatFullCsv}
            disabled={!!downloading}
            aria-busy={downloading === "sat_full"}
          >
            {downloading === "sat_full" ? "Descargando…" : "Descargar CSV SAT completo"}
          </button>

        </div>

        <div className="ax-card" style={{maxWidth:'84%'}}>
          <h3 className="ax-card-title">Datos técnicos</h3>
          <pre className="ax-codebox" style={{ marginTop: 8 }}>
            {JSON.stringify(
              datosTec
                ? datosTec
                : {
                    execution_id: id,
                    status: "—",
                    processed: detalle?.coincidencias ?? 0,
                    matched: detalle?.rfcs_procesados ?? 0,
                    sat_version: header.version || "—",
                    duration_ms: detalle?.duracion_ms ?? null,
                  },
              null,
              2
            )}
          </pre>
        </div>
      </div>

      {/* Nota inferior + botón notificar */}
      <div className="ax-note">
        <div>
          Esta conciliación muestra la información disponible desde el servicio
          de detalle.
          <div className="ax-note-sub">
            Última modificación: {header?.fecha || "-"}
          </div>
        </div>
        <button
          className="ax-btn ax-btn--primary"
          type="button"
          onClick={handleOpenNotificar}
        >
          {showNotificar ? "Cerrar panel de notificación" : "Notificar usuarios asignados"}
        </button>
      </div>

      {/* Panel de notificación de correos */}
      {showNotificar && (
        <div className="ax-card" style={{ marginTop: 16 }}>
          <div className="ax-card-header">
            <h3 className="ax-card-title">Notificar por correo electrónico</h3>
            <p className="ax-subtitle">
              Solo se pueden seleccionar usuarios con email verificado.
            </p>
          </div>

          {correosLoading && (
            <div className="ax-banner" style={{ marginBottom: 12 }}>
              Cargando correos…
            </div>
          )}

          {correosError && (
            <div className="ax-error" style={{ marginBottom: 12 }}>
              {correosError}
            </div>
          )}

          {sendMsg && (
            <div
              className="ax-banner"
              style={{
                marginBottom: 12,
                borderLeft: "3px solid #16a34a",
              }}
            >
              {sendMsg}
            </div>
          )}

          <div className="ax-table-wrap">
            <table className="ax-table">
              <thead>
                <tr>
                  <th style={{ width: 40 }}>Enviar</th>
                  <th>Nombre</th>
                  <th>Email</th>
                  <th>Verificado</th>
                  <th>Activo</th>
                </tr>
              </thead>
              <tbody>
                {!correosLoading && correos.length === 0 && (
                  <tr>
                    <td colSpan={5}>No hay correos configurados.</td>
                  </tr>
                )}

                {correos.map((c, idx) => {
                  const disabled =
                    !c.email_verificado || c.activo === false;
                  const checked = selectedCorreos.includes(c.email);
                  return (
                    <tr key={idx}>
                      <td>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled || sending}
                          onChange={() => toggleCorreo(c.email, disabled)}
                        />
                      </td>
                      <td>{c.nombre_completo || "—"}</td>
                      <td>{c.email}</td>
                      <td>
                        {c.email_verificado ? (
                          <span className="ax-badge ax-badge--success">Verificado</span>
                        ) : (
                          <div style={{ display: "flex", gap: 8,  flexDirection:"column", justifyContent:"center" }}>
                            <span className="ax-badge ax-badge--muted" style={{width:"fit-content"}}>No verificado</span>

                            <button
                              type="button"
                              className="ax-btn ax-btn--ghost"
                              style={{ padding: "6px 10px", width:"170px" }}
                              disabled={sending || correosLoading || resendBusyEmail === c.email}
                              onClick={() => handleResendVerification(c.email)}
                              title="Reenviar correo de confirmación"
                            >
                              {resendBusyEmail === c.email ? "Reenviando…" : "Reenviar verificación"}
                            </button>
                          </div>
                        )}
                      </td>
                      <td>
                        {c.activo ? (
                          <span className="ax-badge ax-badge--success">
                            Activo
                          </span>
                        ) : (
                          <span className="ax-badge ax-badge--danger">
                            Inactivo
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div
            style={{
              marginTop: 16,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
            }}
          >
            <div style={{ fontSize: 13, color: "#64748b" }}>
              Seleccionados:{" "}
              <strong>{selectedCorreos.length}</strong>
            </div>
            <button
              type="button"
              className="ax-btn ax-btn--primary"
              disabled={
                sending || correosLoading || selectedCorreos.length === 0
              }
              onClick={handleEnviarCorreos}
            >
              {sending ? "Enviando…" : "Enviar conciliación por correo"}
            </button>
          </div>
        </div>
      )}

      {err && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {err}
        </div>
      )}
    </>
  );
}
