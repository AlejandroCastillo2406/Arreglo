// src/pages/VerifyEmailPage.jsx
import { useEffect, useState } from "react";
import "../dashboard/styles/main-dashboard.css";
import "../dashboard/styles/rfcgestion.css";
import config from "../dashboard/utils/config";

const { VITE_APP_BACKEND } = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + path;
  return base + path;
}

export default function VerifyEmailPage() {
  const [status, setStatus] = useState("loading"); // loading | success | error | config | no-token
  const [message, setMessage] = useState("");
  const [detail, setDetail] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get("token");

    // Sin token en la URL
    if (!token) {
      setStatus("no-token");
      setMessage("No se encontró el token de verificación en la URL.");
      setDetail(
        'El link de verificación debe incluir un parámetro "token". Por favor verifica que el link del correo esté completo.'
      );
      return;
    }

    // Backend no configurado
    if (!VITE_APP_BACKEND) {
      setStatus("config");
      setMessage("La URL del backend no está configurada correctamente.");
      setDetail(
        "Configura la variable VITE_APP_BACKEND en tu archivo de entorno (.env) con la URL del backend de Axfiis."
      );
      return;
    }

    async function verifyEmail() {
      try {
        setStatus("loading");
        setMessage("");
        setDetail("");

        const base = joinUrl(VITE_APP_BACKEND, "/api/v1/auth/verificar-email");
        const apiUrl = `${base}?token=${encodeURIComponent(token)}`;

        console.log("Verificando email en:", apiUrl);

        const res = await fetch(apiUrl, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
          },
        });

        const data = await res.json().catch(() => ({}));

        if (res.ok && data.success) {
          setStatus("success");
          setMessage(
            data.message || "Tu email ha sido verificado exitosamente."
          );
        } else {
          setStatus("error");
          setMessage(
            data.message ||
              data.detail ||
              "Ocurrió un error al verificar tu email."
          );
          if (data.detail) {
            setDetail(data.detail);
          }
        }
      } catch (err) {
        console.error("Error verificando email:", err);
        setStatus("error");
        setMessage(
          "Error de conexión. Por favor verifica tu conexión e intenta nuevamente."
        );
        setDetail(`Error técnico: ${err.message}`);
      }
    }

    verifyEmail();
  }, []);

  const isLoading = status === "loading";

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        background: "var(--page-bg, #0f172a)",
      }}
    >
      <div
        className="ax-card"
        style={{
          maxWidth: 520,
          width: "100%",
          padding: 32,
        }}
      >
        {/* Logo / avatar */}
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: "999px",
            background:
              "radial-gradient(circle at 0 0, #7fbf3a, #4b5563 60%, #020617)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "white",
            fontWeight: 700,
            fontSize: 28,
            marginBottom: 20,
          }}
        >
          A
        </div>

        <h1 className="ax-page-title" style={{ marginBottom: 4 }}>
          Verificar email
        </h1>
        <p className="ax-subtitle" style={{ marginBottom: 24 }}>
          Confirmando tu dirección de correo electrónico.
        </p>

        {/* Estados */}
        {isLoading && (
          <div
            className="ax-banner"
            style={{
              marginTop: 4,
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <span
              className="ax-spinner"
              style={{
                width: 20,
                height: 20,
                borderRadius: "999px",
                border: "2px solid rgba(148,163,184,.4)",
                borderTopColor: "#7fbf3a",
                animation: "spin 0.8s linear infinite",
              }}
            />
            <span>Verificando tu email, por favor espera…</span>
          </div>
        )}

        {status === "success" && (
          <div
            className="ax-alert ax-alert--success"
            style={{
              borderRadius: 12,
              padding: 16,
              marginTop: 4,
              marginBottom: 16,
              background: "rgba(22,163,74,.08)",
              border: "1px solid rgba(22,163,74,.55)",
            }}
          >
            <div
              style={{
                fontSize: 24,
                marginBottom: 4,
              }}
            >
              ✅
            </div>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              ¡Email verificado!
            </div>
            <div style={{ fontSize: 14 }}>{message}</div>
          </div>
        )}

        {(status === "error" ||
          status === "config" ||
          status === "no-token") && (
          <div
            className="ax-alert ax-alert--danger"
            style={{
              borderRadius: 12,
              padding: 16,
              marginTop: 4,
              marginBottom: 16,
              background: "rgba(220,38,38,.06)",
              border: "1px solid rgba(220,38,38,.5)",
            }}
          >
            <div style={{ fontSize: 24, marginBottom: 4 }}>⚠️</div>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              {status === "no-token"
                ? "Token de verificación faltante"
                : "No se pudo verificar el email"}
            </div>
            <div style={{ fontSize: 14, marginBottom: detail ? 8 : 0 }}>
              {message}
            </div>
            {detail && (
              <div
                style={{
                  marginTop: 4,
                  padding: 10,
                  borderRadius: 8,
                  background: "rgba(248,250,252,.8)",
                  fontSize: 13,
                  color: "#475569",
                  borderLeft: "3px solid #facc15",
                }}
              >
                {detail}
              </div>
            )}
          </div>
        )}

        {/* Botones de acción */}
        <div style={{ marginTop: 16, display: "flex", gap: 12 }}>
          {status === "success" && (
            <a
              href="/"
              className="ax-btn ax-btn--primary"
              style={{ flexShrink: 0 }}
            >
              Ir a iniciar sesión
            </a>
          )}

          {(status === "error" || status === "no-token") && (
            <button
              type="button"
              className="ax-btn ax-btn--ghost"
              onClick={() => window.location.reload()}
              style={{ flexShrink: 0 }}
            >
              Reintentar
            </button>
          )}
        </div>

        {/* Nota de config si falta backend */}
        {status === "config" && (
          <div
            style={{
              marginTop: 20,
              padding: 12,
              borderRadius: 8,
              background: "rgba(59,130,246,.06)",
              borderLeft: "3px solid rgba(59,130,246,.9)",
              fontSize: 13,
              color: "#1d4ed8",
            }}
          >
            <strong style={{ display: "block", marginBottom: 4 }}>
              ⚙️ Configuración requerida
            </strong>
            Asegúrate de definir <code>VITE_APP_BACKEND</code> en tu archivo
            de entorno con la URL de tu backend.
          </div>
        )}
      </div>

      {/* spinner keyframes mínimos */}
      <style>
        {`@keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }`}
      </style>
    </div>
  );
}
