// src/pages/ForgotPasswordPage.jsx
import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import config from "../dashboard/utils/config";

const { VITE_APP_BACKEND, VITE_RESET_PASSWORD } = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

// Reglas de recuperación: 8+ caracteres, 1 mayús, 1 caracter especial
const MIN_LEN = 8;
function isRecoveryPasswordValid(pwd = "") {
  if (!pwd || pwd.length < MIN_LEN) return false;
  if (!/[A-Z]/.test(pwd)) return false;
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(pwd)) return false;
  return true;
}

export default function ForgotPasswordPage() {
  const location = useLocation();
  const navigate = useNavigate();

  const searchParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search]
  );
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const validPassword = isRecoveryPasswordValid(password);
  const passwordsMatch =
    password && password2 && password === password2 && validPassword;
  const canSubmit = !!token && passwordsMatch && !submitting;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;

    try {
      setSubmitting(true);
      setErrorMsg("");
      setSuccessMsg("");

      const url = joinUrl(VITE_APP_BACKEND, VITE_RESET_PASSWORD);

      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          new_password: password,
          token, // por si tu back también lo espera en el body
        }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(
          txt || `Error al restablecer la contraseña (HTTP ${res.status})`
        );
      }

      setSuccessMsg("Tu contraseña ha sido actualizada correctamente.");
      setTimeout(() => {
        navigate("/", { replace: true });
      }, 1800);
    } catch (err) {
      setErrorMsg(err.message || "No se pudo restablecer la contraseña.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fp-shell">
      <style>{`
        .fp-shell{
          min-height:100vh;
          display:flex;
          align-items:center;
          justify-content:center;
          background: radial-gradient(circle at top, #020617 0, #020617 45%, #020617 48%, #020617 100%), 
                      radial-gradient(circle at top left, rgba(56,189,248,.18), transparent 55%),
                      radial-gradient(circle at bottom right, rgba(129,140,248,.22), transparent 55%);
          color:#e5e7eb;
          padding:1.5rem;
        }
        .fp-card{
          width:100%;
          max-width:480px;
          border-radius:1.5rem;
          border:1px solid rgba(148,163,184,.55);
          background:rgba(15,23,42,.92);
          backdrop-filter:blur(24px);
          padding:1.9rem 1.9rem 2rem;
          box-shadow:0 30px 80px rgba(15,23,42,.9);
        }
        .fp-logo{
          font-weight:600;
          letter-spacing:.18em;
          font-size:.7rem;
          text-transform:uppercase;
          color:#9ca3af;
          margin-bottom:.25rem;
        }
        .fp-title{
          font-size:1.6rem;
          font-weight:700;
          margin-bottom:.25rem;
        }
        .fp-sub{
          font-size:.9rem;
          color:#9ca3af;
          margin-bottom:1.5rem;
        }
        .fp-input-label{
          font-size:.8rem;
          margin-bottom:.15rem;
          display:block;
        }
        .fp-input{
          width:100%;
          border-radius:.75rem;
          border:1px solid rgba(148,163,184,.6);
          background:rgba(15,23,42,.85);
          padding:.55rem .75rem;
          font-size:.9rem;
          color:#e5e7eb;
          outline:none;
        }
        .fp-input:focus{
          border-color:#a3e635;
          box-shadow:0 0 0 1px rgba(190,242,100,.4);
        }
        .fp-helper{
          margin-top:.35rem;
          font-size:.75rem;
          color:#9ca3af;
        }
        .fp-helper strong{
          color:#e5e7eb;
        }
        .fp-pill-row{
          display:flex;
          gap:.4rem;
          margin-top:.4rem;
          flex-wrap:wrap;
        }
        .fp-pill{
          font-size:.7rem;
          padding:.18rem .45rem;
          border-radius:999px;
          border:1px solid rgba(148,163,184,.4);
          color:#9ca3af;
          display:flex;
          align-items:center;
          gap:.25rem;
        }
        .fp-dot{
          width:7px;
          height:7px;
          border-radius:999px;
          background:rgba(148,163,184,.5);
        }
        .fp-pill.is-ok{
          border-color:rgba(132,204,22,.9);
          color:#bbf7d0;
        }
        .fp-pill.is-ok .fp-dot{
          background:#84cc16;
        }
        .fp-error{
          margin-top:.7rem;
          font-size:.8rem;
          color:#fecaca;
          background:rgba(127,29,29,.6);
          border-radius:.75rem;
          padding:.45rem .6rem;
          border:1px solid rgba(248,113,113,.8);
        }
        .fp-success{
          margin-top:.7rem;
          font-size:.8rem;
          color:#bbf7d0;
          background:rgba(21,128,61,.7);
          border-radius:.75rem;
          padding:.45rem .6rem;
          border:1px solid rgba(74,222,128,.9);
        }
        .fp-btn{
          width:100%;
          margin-top:1.2rem;
          border-radius:.9rem;
          border:none;
          padding:.65rem .9rem;
          font-size:.95rem;
          font-weight:600;
          cursor:pointer;
          background:linear-gradient(135deg,#a3e635,#4ade80);
          color:#022c22;
          box-shadow:0 18px 40px rgba(22,163,74,.7);
          transition:transform .12s ease, box-shadow .12s ease, filter .12s ease;
        }
        .fp-btn:disabled{
          cursor:not-allowed;
          filter:grayscale(.3) brightness(.85);
          box-shadow:none;
        }
        .fp-btn:not(:disabled):hover{
          transform:translateY(-1px);
          filter:brightness(1.02);
        }
        .fp-footer{
          margin-top:1.1rem;
          font-size:.78rem;
          color:#6b7280;
          text-align:center;
        }
        .fp-footer a{
          color:#a3e635;
          text-decoration:underline;
        }
      `}</style>

      <div className="fp-card">
        <div className="fp-logo">CUMPLIA</div>
        <h1 className="fp-title">Restablecer contraseña</h1>
        <p className="fp-sub">
          Crea una nueva contraseña para tu cuenta. Por seguridad, el enlace
          de recuperación caduca después de un tiempo.
        </p>

        {!token && (
          <div className="fp-error" style={{ marginTop: 0, marginBottom: 12 }}>
            El enlace de recuperación no es válido o le falta el token.
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <label className="fp-input-label">Nueva contraseña</label>
          <input
            type="password"
            className="fp-input"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <label className="fp-input-label" style={{ marginTop: "0.8rem" }}>
            Confirmar nueva contraseña
          </label>
          <input
            type="password"
            className="fp-input"
            placeholder="••••••••"
            value={password2}
            onChange={(e) => setPassword2(e.target.value)}
          />

          <div className="fp-helper">
            Debe tener al menos <strong>{MIN_LEN}</strong> caracteres,{" "}
            <strong>una mayúscula</strong> y{" "}
            <strong>un carácter especial</strong> como <code>?</code>,{" "}
            <code>.</code>, <code>!</code>, etc.
          </div>

          {/* chips de requisitos */}
          <div className="fp-pill-row">
            <div
              className={
                "fp-pill " + (password.length >= MIN_LEN ? "is-ok" : "")
              }
            >
              <span className="fp-dot" />
              8+ caracteres
            </div>
            <div
              className={
                "fp-pill " + (/[A-Z]/.test(password) ? "is-ok" : "")
              }
            >
              <span className="fp-dot" />
              1 mayúscula
            </div>
            <div
              className={
                "fp-pill " +
                (/[!@#$%^&*(),.?":{}|<>]/.test(password) ? "is-ok" : "")
              }
            >
              <span className="fp-dot" />
              1 carácter especial
            </div>
            <div
              className={
                "fp-pill " + (passwordsMatch ? "is-ok" : "")
              }
            >
              <span className="fp-dot" />
              Coinciden
            </div>
          </div>

          {errorMsg && <div className="fp-error">{errorMsg}</div>}
          {successMsg && <div className="fp-success">{successMsg}</div>}

          <button
            type="submit"
            className="fp-btn"
            disabled={!canSubmit}
          >
            {submitting ? "Actualizando…" : "Actualizar contraseña"}
          </button>
        </form>

        <div className="fp-footer">
          ¿Recordaste tu contraseña?{" "}
          <a href="/">Volver al inicio de sesión</a>
        </div>
      </div>
    </div>
  );
}
