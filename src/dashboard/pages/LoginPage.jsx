import React, { useState } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import "../styles/login.css";

export default function LoginPage() {
  const { login, isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");

  if (isAuthenticated) return <Navigate to="/" replace />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    try {
      await login({ email, password });
      navigate("/", { replace: true });
    } catch (error) {
      setErr(error.message || "Error de autenticación");
    }
  };

  return (
    <div className="ax-login">
      <div className="ax-login-card">
        <div className="ax-login-brand">
          <span className="ax-logo" aria-hidden>●</span>
          <span className="ax-brand-name">Axfiis</span>
        </div>
        <h1 className="ax-login-title">Inicia sesión</h1>
        <p className="ax-login-sub">Accede al panel para conciliar y gestionar tus RFCs.</p>

        {err && <div className="ax-login-error">Hubo un error</div>}

        <form className="ax-form" onSubmit={onSubmit}>
          <label className="ax-label">Correo electrónico</label>
          <input
            className="ax-input ax-input--lg"
            type="email"
            required
            placeholder="usuario@ejemplo.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
          />

          <label className="ax-label">Contraseña</label>
          <input
            className="ax-input ax-input--lg"
            type="password"
            required
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />

          <button className="ax-btn ax-btn--primary ax-login-btn" disabled={loading}>
            {loading ? "Ingresando..." : "Entrar"}
          </button>
        </form>

        <div className="ax-login-foot">
          © {new Date().getFullYear()} Axfiis — Cumple con NOM-151
        </div>
      </div>
      <div className="ax-login-hero" />
    </div>
  );
}
