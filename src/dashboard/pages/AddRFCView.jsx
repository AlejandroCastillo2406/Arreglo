// src/pages/AddRFCView.jsx (UploadView)
import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import "../styles/main-dashboard.css";
import "../styles/rfcgestion.css";
import BulkUploadCard from "../components/BulkUploadRFC";
import { useAppData } from "../context/AppDataContext";

// Validador simple: 12 o 13 caracteres alfanuméricos (RFC persona moral/física)
const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{2,3}$/i;
const cleanRFC = (s = "") => s.trim().toUpperCase();

export default function UploadView() {
  const {
    stats: globalStats,
    statsLoading,
    statsError,
    loadStats,
    addProveedoresGlobal,
  } = useAppData();

  // Preview local de RFCs a subir
  const [preview, setPreview] = useState([]); // [{ rfc, razon_social?, valido, motivo }]
  const [inputRFC, setInputRFC] = useState("");
  const [inputRazon, setInputRazon] = useState("");
  const [busy, setBusy] = useState(false);
  const [postMsg, setPostMsg] = useState("");

  const [rfcAlerts, setRfcAlerts] = useState([]); // [{id,rfc,status,message}]

  // tener stats cargadas
  useEffect(() => {
    loadStats?.();
  }, [loadStats]);

  // ---- Derivados de stats del contexto ----
  const total_rfcs = globalStats.total_rfcs || 0;
  const limite_rfcs = globalStats.limite_rfcs || 0;
  const porcentaje_uso =
    typeof globalStats.porcentaje_uso === "number"
      ? globalStats.porcentaje_uso
      : limite_rfcs > 0
      ? (total_rfcs / limite_rfcs) * 100
      : 0;

  const usagePct = Math.max(0, Math.min(100, Number(porcentaje_uso) || 0));
  const progressStyle = { width: `${usagePct}%` };
  const exceeded = Math.max(0, total_rfcs - limite_rfcs);
  const overLimit = exceeded > 0;
  const remaining = Math.max(0, limite_rfcs - total_rfcs);
  const nearLimit = !overLimit && remaining <= 20;

  // ---- Helpers preview ----
  function pushRFC(rfcRaw, razonRaw) {
    const rfc = cleanRFC(rfcRaw);
    const razon_social = (razonRaw || "").trim();
    if (!rfc) return;

    // Evitar duplicados por RFC en el preview
    if (preview.some((p) => p.rfc === rfc)) return;

    const valido = RFC_RE.test(rfc);
    const motivo = valido ? "" : "Formato inválido";

    setPreview((prev) =>
      prev.concat([{ rfc, razon_social, valido, motivo }])
    );
  }

  function handleAddManual() {
    pushRFC(inputRFC, inputRazon);
    setInputRFC("");
    setInputRazon("");
  }

  function removeRFC(rfc) {
    setPreview((prev) => prev.filter((p) => p.rfc !== rfc));
  }

  function clearPreview() {
    setPreview([]);
    setPostMsg("");
  }

  // Carga masiva desde archivo (BulkUploadCard)
  function addManyFromFile(proveedores = []) {
    if (!Array.isArray(proveedores)) return;
    proveedores.forEach((p) => pushRFC(p.rfc, p.razon_social));
  }

  const validItems = useMemo(
    () => preview.filter((p) => p.valido),
    [preview]
  );

  const validRFCsPayload = useMemo(
    () =>
      validItems.map((p) => ({
        rfc: p.rfc,
        razon_social: p.razon_social ?? "",
      })),
    [validItems]
  );

  const invalidCount = preview.length - validItems.length;

  const simulation = useMemo(() => {
    if (!preview.length) return { activos: 0, inactivos: 0 };
    const activos = Math.min(preview.length, remaining);
    const inactivos = Math.max(0, preview.length - activos);
    return { activos, inactivos };
  }, [preview.length, remaining]);

  // ---- Guardar (usa el contexto) ----
  async function handleSave() {
    if (!validRFCsPayload.length) {
      setPostMsg("No hay RFCs válidos para enviar.");
      return;
    }

    try {
      setBusy(true);
      setPostMsg("");

      // se obtienen los resultados por RFC
      const resultados = await addProveedoresGlobal(validRFCsPayload);

      
      const now = Date.now();
      const newAlerts =
        (resultados || [])
          .filter((r) => r?.ya_existia || r?.error) // solo duplicados o errores
          .map((r, idx) => {
            let status = "info";
            let message = "";

            if (r.error) {
              status = "error";
              message = r.error;
            } else if (r.ya_existia) {
              status = "warning";
              message = "Este RFC ya existía en tu tenant.";
            }

            return {
              id: `${now}-${idx}-${r.rfc}`,
              rfc: r.rfc,
              ya_existia: !!r.ya_existia,
              status,
              message,
            };
          }) || [];

      if (newAlerts.length) {
        setRfcAlerts((prev) =>
          [...newAlerts, ...prev].slice(0, 6)
        );
      }

      setPostMsg(
        `Se enviaron ${validRFCsPayload.length} proveedor(es) al servidor.`
      );
      setPreview([]);
    } catch (e) {
      setPostMsg(e.message || "Error al guardar.");
    } finally {
      setBusy(false);
    }
  }

  const closeAlert = (id) => {
    setRfcAlerts((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <>
      {/* 🧃 TOASTS RFC (arriba derecha) */}
      <div className="rfc-toast-stack">
        {rfcAlerts.map((a) => (
          <div
            key={a.id}
            className={`rfc-toast rfc-toast--${a.status}`}
          >
            <div className="rfc-toast-main">
              <div className="rfc-toast-tag">
                {a.status === "error"
                  ? "Error al agregar RFC"
                  : a.status === "warning"
                  ? "RFC ya existía"
                  : "Aviso RFC"}
              </div>
              <div className="rfc-toast-rfc">{a.rfc}</div>
              {a.message && (
                <div className="rfc-toast-msg">{a.message}</div>
              )}
            </div>
            <button
              type="button"
              className="rfc-toast-close"
              onClick={() => closeAlert(a.id)}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {/* estilos de los toasts */}
      <style>{`
        .rfc-toast-stack{
          position:fixed;
          top:1.25rem;
          right:1.25rem;
          display:flex;
          flex-direction:column;
          gap:.6rem;
          z-index:2000;
          pointer-events:none;
        }
        .rfc-toast{
          pointer-events:auto;
          min-width:260px;
          max-width:320px;
          background:#020617;
          border-radius:1rem;
          padding:.75rem .85rem .8rem 0.9rem;
          border:1px solid rgba(148,163,184,.45);
          box-shadow:0 18px 45px rgba(15,23,42,.75);
          display:flex;
          align-items:flex-start;
          gap:.6rem;
          color:#e5e7eb;
          font-size:.82rem;
          animation:rfcToastIn .22s ease-out;
        }
        .rfc-toast--warning{
          border-color:rgba(234,179,8,.8);
          box-shadow:0 18px 45px rgba(180,83,9,.65);
        }
        .rfc-toast--error{
          border-color:rgba(239,68,68,.9);
          box-shadow:0 18px 45px rgba(127,29,29,.75);
        }
        .rfc-toast-main{
          flex:1;
        }
        .rfc-toast-tag{
          font-size:.7rem;
          text-transform:uppercase;
          letter-spacing:.06em;
          color:#a5b4fc;
          margin-bottom:.1rem;
        }
        .rfc-toast--warning .rfc-toast-tag{
          color:#facc15;
        }
        .rfc-toast--error .rfc-toast-tag{
          color:#fecaca;
        }
        .rfc-toast-rfc{
          font-weight:600;
          font-size:.86rem;
          margin-bottom:.15rem;
        }
        .rfc-toast-msg{
          color:#cbd5e1;
          line-height:1.4;
        }
        .rfc-toast-meta{
          margin-top:.35rem;
          font-size:.72rem;
          color:#9ca3af;
        }
        .rfc-toast-meta span{
          font-family:ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
          font-size:.7rem;
          background:rgba(15,23,42,.7);
          padding:.08rem .35rem;
          border-radius:.4rem;
        }
        .rfc-toast-close{
          border:none;
          background:transparent;
          color:#9ca3af;
          cursor:pointer;
          padding:0;
          margin-top:.15rem;
          font-size:1.05rem;
          line-height:1;
          border-radius:999px;
          width:22px;
          height:22px;
          display:flex;
          align-items:center;
          justify-content:center;
          transition:background .15s ease, color .15s ease, transform .12s ease;
        }
        .rfc-toast-close:hover{
          background:rgba(148,163,184,.2);
          color:#e5e7eb;
          transform:scale(1.05);
        }

        @keyframes rfcToastIn{
          from{
            opacity:0;
            transform:translateX(14px) translateY(4px);
          }
          to{
            opacity:1;
            transform:translateX(0) translateY(0);
          }
        }

        @media (max-width:768px){
          .rfc-toast-stack{
            top:.75rem;
            right:.75rem;
            left:.75rem;
            align-items:flex-end;
          }
          .rfc-toast{
            max-width:100%;
          }
        }
      `}</style>

      {/* Capacidad del plan con stats del CONTEXTO */}
      <div className="ax-card rf-capacity">
        <div className="rf-capacity-row">
          <div>
            <div className="ax-card-title">Capacidad de tu plan</div>
            <div className="ax-meta">
              Límite: {limite_rfcs?.toLocaleString?.() ?? limite_rfcs} RFCs
            </div>
          </div>
          <div className="rf-capacity-meta">
            <span
              className={`rf-badge ${nearLimit ? "rf-badge--warn" : ""} ${
                overLimit ? "rf-badge--danger" : ""
              }`}
            >
              Disponibles: {remaining}
            </span>
            <Link
              to="/app/plan"
              className="ax-btn ax-btn--ghost"
              style={{
                marginTop: 0,
                textAlign: "center",
                textDecoration: "none",
              }}
            >
              Actualizar plan
            </Link>
          </div>
        </div>

        <div className={`ax-progress ${overLimit ? "ax-progress--over" : ""}`}>
          <div className="ax-progress-bar" style={progressStyle} />
        </div>

        {statsLoading && <div className="ax-meta">Calculando…</div>}

        {!statsLoading && (
          <>
            {overLimit && (
              <div className="rf-alert rf-alert--danger">
                ⚠️ Has excedido tu plan. Los RFCs que subas se darán de alta
                como <strong>inactivos</strong> hasta aumentar tu límite.
              </div>
            )}
            {!overLimit && nearLimit && (
              <div className="rf-alert rf-alert--warn">
                ⚠️ Estás cerca del límite. Te quedan{" "}
                <strong>{remaining}</strong> RFCs disponibles.
              </div>
            )}
            {!overLimit && !nearLimit && (
              <div className="rf-alert">
                Los RFCs activos consumen tu cuota. Puedes
                activar/desactivar después.
              </div>
            )}
            {statsError && (
              <div className="ax-error" style={{ marginTop: 8 }}>
                {statsError}
              </div>
            )}
          </>
        )}
      </div>

      {/* Card de carga + preview (manual) */}
      <div className="ax-card rf-card">
        <div className="rf-add-inline">
          <div className="rf-add-title">+ Agregar RFC</div>
          <div className="rf-row" style={{ marginTop: 10 }}>
            <div className="rf-col">
              <label className="ax-label">RFC</label>
              <input
                className="ax-input"
                placeholder="ABCD800101XXX"
                value={inputRFC}
                onChange={(e) => setInputRFC(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddManual();
                }}
              />
            </div>
            <div className="rf-col">
              <label className="ax-label">Razón social (opcional)</label>
              <input
                className="ax-input"
                placeholder="Proveedor Ejemplo SA de CV"
                value={inputRazon}
                onChange={(e) => setInputRazon(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleAddManual();
                }}
              />
            </div>
            <div className="rf-col rf-actions">
              <button
                className="ax-btn ax-btn--primary ax-btn-concil"
                onClick={handleAddManual}
              >
                Agregar
              </button>
            </div>
          </div>

          {/* Preview */}
          <div className="ax-table-wrap" style={{ marginTop: 12 }}>
            <table className="ax-table ax-table--compact">
              <thead>
                <tr>
                  <th>RFC</th>
                  <th>Razón social</th>
                  <th>Estado</th>
                  <th>Observaciones</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {preview.length === 0 && (
                  <tr>
                    <td colSpan={5}>Sin RFCs en el preview.</td>
                  </tr>
                )}
                {preview.map((row) => (
                  <tr key={row.rfc}>
                    <td>{row.rfc}</td>
                    <td>{row.razon_social || "—"}</td>
                    <td>
                      {row.valido ? (
                        <span className="ax-badge ax-badge--success">
                          Válido
                        </span>
                      ) : (
                        <span className="ax-badge ax-badge--danger">
                          Inválido
                        </span>
                      )}
                    </td>
                    <td>{row.motivo || "—"}</td>
                    <td>
                      <button
                        className="ax-link rf-danger"
                        onClick={() => removeRFC(row.rfc)}
                      >
                        Quitar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Resumen + acciones */}
          <div className="rf-summary">
            <div className="rf-summary-left">
              <div className="ax-meta">
                En cola: <strong>{preview.length}</strong> · Válidos:{" "}
                <strong>{validItems.length}</strong> · Inválidos:{" "}
                <strong className="rf-danger">{invalidCount}</strong>
              </div>
              <div className="ax-meta">
                Si guardas ahora: <strong>{simulation.activos}</strong> activos y{" "}
                <strong>{simulation.inactivos}</strong> inactivos (según
                disponibilidad).
              </div>
            </div>
            <div className="rf-summary-right">
              <button
                className="ax-btn"
                onClick={clearPreview}
                disabled={!preview.length}
              >
                Limpiar
              </button>
              <button
                className="ax-btn ax-btn--primary"
                onClick={handleSave}
                disabled={!validItems.length || busy}
              >
                {busy ? "Guardando…" : "Guardar y procesar"}
              </button>
            </div>
          </div>

          {postMsg && (
            <div className="ax-meta" style={{ marginTop: 8 }}>
              {postMsg}
            </div>
          )}

          <p className="rf-footnote">
            Los RFCs cargados se cifran automáticamente con HMAC y quedan
            listos para conciliación. Solo los <strong>activos</strong> consumen
            tu cuota.
          </p>
        </div>
      </div>

      {/* Carga masiva */}
      <BulkUploadCard remaining={remaining} onAddFromFile={addManyFromFile} />

      <div className="rf-legal">

        © {new Date().getFullYear()} Axfiis — Cumple con NOM-151 y tokenización HMAC
      </div>
    </>
  );
}
