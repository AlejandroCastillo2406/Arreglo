import React, { useMemo, useState } from "react";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import config from "../utils/config";
import { authHeaders } from "../utils/authHeader";

const { VITE_APP_BACKEND, VITE_CHANGE_PASSWORD } = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

const MIN_PASSWORD_LENGTH = 8;

function passwordRules(pw = "") {
  return {
    len: pw.length >= MIN_PASSWORD_LENGTH,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /\d/.test(pw),
    special: /[!@#$%^&*(),.?":{}|<>]/.test(pw),
  };
}

function RuleDot({ ok, label }) {
  return (
    <div className="ax-pw-rule">
      <span className={"ax-pw-dot " + (ok ? "is-ok" : "")} />
      <span className={"ax-pw-text " + (ok ? "is-ok" : "")}>{label}</span>
    </div>
  );
}

export default function ChangePasswordModal({ open, onClose, onSuccess }) {
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showNew2, setShowNew2] = useState(false);

  const rules = useMemo(() => passwordRules(newPw), [newPw]);

  const oldOk = oldPw.trim().length > 0;
  const newOk = newPw.trim().length > 0;
  const new2Ok = newPw2.trim().length > 0;

  const match = newOk && new2Ok && newPw === newPw2;
  const strong =
    rules.len && rules.upper && rules.lower && rules.number && rules.special;

  const differentFromOld = oldOk && newOk ? oldPw !== newPw : false;

  const canSubmit =
    !busy && oldOk && newOk && new2Ok && match && strong && differentFromOld;

  const resetLocal = () => {
    setOldPw("");
    setNewPw("");
    setNewPw2("");
    setErr("");
    setOkMsg("");
    setBusy(false);
    setShowOld(false);
    setShowNew(false);
    setShowNew2(false);
  };

  const handleClose = () => {
    if (busy) return;
    resetLocal();
    onClose?.();
  };

  function friendlyApiError(raw = "") {
    let msg = (raw || "").toString().trim();

    const jsonMatch = msg.match(/\{[\s\S]*\}$/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        msg =
          (typeof parsed === "string" && parsed) ||
          parsed?.detail ||
          parsed?.message ||
          parsed?.error ||
          msg;
      } catch {
        // ignore
      }
    }

    msg = msg.replace(/^detail\s*:\s*/i, "").replace(/^Error:\s*/i, "").trim();

    if (!msg || /<\/?[a-z][\s\S]*>/i.test(msg)) {
      return "Ocurrió un error. Intenta de nuevo.";
    }
    return msg;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErr("");
    setOkMsg("");
    if (!canSubmit) return;

    try {
      setBusy(true);
      const url = joinUrl(VITE_APP_BACKEND, VITE_CHANGE_PASSWORD);

      const res = await fetch(url, {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ old_password: oldPw, new_password: newPw }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(friendlyApiError(txt || `HTTP ${res.status}`));
      }

      setOkMsg("Contraseña actualizada.");
      onSuccess?.();
      setTimeout(() => handleClose(), 700);
    } catch (e2) {
      setErr(friendlyApiError(e2?.message || "No se pudo cambiar la contraseña."));
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="ax-modal ax-modal--open">
      <div className="ax-modal-backdrop" onClick={handleClose} />
      <div className="ax-modal-dialog" style={{ width: "min(560px, 94vw)" }}>
        <div className="ax-modal-head">
          <div>
            <div className="ax-modal-title">Cambiar contraseña</div>
            <div className="ax-modal-sub">
              Protege tu cuenta con una contraseña fuerte.
            </div>
          </div>
          <button className="ax-modal-close" onClick={handleClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div style={{ padding: 16 }}>
          {err ? (
            <div className="ax-alert ax-alert--warn" style={{ marginBottom: 12 }}>
              <div className="ax-alert-content">
                <div className="ax-alert-title">No se pudo actualizar</div>
                <div className="ax-alert-sub">{err}</div>
              </div>
            </div>
          ) : null}

          {okMsg ? (
            <div className="ax-alert" style={{ marginBottom: 12 }}>
              <div className="ax-alert-content">
                <div className="ax-alert-title">Listo</div>
                <div className="ax-alert-sub">{okMsg}</div>
              </div>
            </div>
          ) : null}

          <form onSubmit={handleSubmit}>
            <div className="ax-form-grid">
              <div className="ax-control">
                <label className="ax-label">Contraseña actual</label>
                <div className="ax-input-wrap">
                  <input
                    className="ax-input"
                    type={showOld ? "text" : "password"}
                    value={oldPw}
                    onChange={(e) => setOldPw(e.target.value)}
                    placeholder="••••••••"
                    autoFocus
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="ax-pass-toggle"
                    onClick={() => setShowOld((v) => !v)}
                    aria-label={showOld ? "Ocultar contraseña" : "Mostrar contraseña"}
                    title={showOld ? "Ocultar" : "Mostrar"}
                    disabled={busy}
                  >
                    {showOld ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="ax-control">
                <label className="ax-label">Nueva contraseña</label>
                <div className="ax-input-wrap">
                  <input
                    className="ax-input"
                    type={showNew ? "text" : "password"}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="••••••••"
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="ax-pass-toggle"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? "Ocultar contraseña" : "Mostrar contraseña"}
                    title={showNew ? "Ocultar" : "Mostrar"}
                    disabled={busy}
                  >
                    {showNew ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="ax-control">
                <label className="ax-label">Repetir nueva contraseña</label>
                <div className="ax-input-wrap">
                  <input
                    className="ax-input"
                    type={showNew2 ? "text" : "password"}
                    value={newPw2}
                    onChange={(e) => setNewPw2(e.target.value)}
                    placeholder="••••••••"
                    disabled={busy}
                  />
                  <button
                    type="button"
                    className="ax-pass-toggle"
                    onClick={() => setShowNew2((v) => !v)}
                    aria-label={showNew2 ? "Ocultar contraseña" : "Mostrar contraseña"}
                    title={showNew2 ? "Ocultar" : "Mostrar"}
                    disabled={busy}
                  >
                    {showNew2 ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            </div>

           
            <div className="ax-pw-box" style={{ marginTop: 12 }}>
              <div className="ax-pw-title">
                <span className="ax-pw-title-ic">
                  <ShieldCheck size={16} />
                </span>
                Requisitos de contraseña
              </div>

              <div className="ax-pw-rules">
                <RuleDot ok={rules.len} label={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`} />
                <RuleDot ok={rules.upper} label="Una mayúscula" />
                <RuleDot ok={rules.lower} label="Una minúscula" />
                <RuleDot ok={rules.number} label="Un número" />
                <RuleDot ok={rules.special} label="Un carácter especial" />
                <RuleDot ok={match} label="Coinciden" />
                <RuleDot ok={differentFromOld} label="Diferente a la actual" />
              </div>
            </div>

            <div className="ax-actions" style={{ justifyContent: "flex-end", marginTop: 14 }}>
              <button
                type="button"
                className="ax-btn ax-btn--ghost"
                onClick={handleClose}
                style={{ width: "auto" }}
                disabled={busy}
              >
                Cancelar
              </button>
              <button type="submit" className="ax-btn ax-btn--primary" disabled={!canSubmit}>
                {busy ? "Guardando…" : "Actualizar"}
              </button>
            </div>
          </form>
        </div>
      </div>

      
      <style>{`
        /* Input con botón ojo (igual que UsuariosPage) */
        .ax-input-wrap{
          position: relative;
          width: 100%;
          display: block;
        }
        .ax-input-wrap .ax-input{
          width: 100%;
          padding-right: 44px; /* espacio para el ojo */
          box-sizing: border-box;
        }
        .ax-pass-toggle{
          position:absolute;
          right:10px;
          top:50%;
          transform: translateY(-50%);
          border:0;
          background:transparent;
          padding:6px;
          display:grid;
          place-items:center;
          cursor:pointer;
          z-index:2;
          color:#6b7280;
        }
        .ax-pass-toggle:hover{ color:#111827; }
        .ax-pass-toggle:disabled{ opacity:.55; cursor:not-allowed; }

        /* Requisitos (igual que UsuariosPage) */
        .ax-pw-box{
          border:1px solid rgba(34,197,94,.28);
          background: linear-gradient(180deg, rgba(34,197,94,.10), rgba(255,255,255,.92));
          border-radius:16px;
          padding:12px;
        }
        .ax-pw-title{
          display:flex;
          align-items:center;
          gap:8px;
          font-weight:900;
          font-size:13px;
          margin-bottom:8px;
          color:#111827;
        }
        .ax-pw-title-ic{
          width:26px; height:26px;
          border-radius:10px;
          display:grid;
          place-items:center;
          border:1px solid rgba(34,197,94,.25);
          background: rgba(34,197,94,.10);
          color:#14532d;
          font-weight:900;
        }
        .ax-pw-rules{
          display:grid;
          grid-template-columns: 1fr 1fr;
          gap:8px 12px;
        }
        .ax-pw-rule{ display:flex; align-items:center; gap:10px; }
        .ax-pw-dot{
          width:12px; height:12px; border-radius:999px;
          background:#e5e7eb;
          box-shadow: inset 0 0 0 1px rgba(31,41,55,.10);
          transition: transform .18s ease, background .18s ease, box-shadow .18s ease;
        }
        .ax-pw-dot.is-ok{
          background: #22c55e;
          box-shadow: 0 10px 24px rgba(34,197,94,.22);
          transform: scale(1.08);
        }
        .ax-pw-text{
          font-size:12px;
          color:#6b7280;
          transition: color .18s ease;
          font-weight:650;
        }
        .ax-pw-text.is-ok{
          color:#14532d;
          font-weight:900;
        }
        @media (max-width:520px){
          .ax-pw-rules{ grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
