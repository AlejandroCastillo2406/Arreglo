import React, { useMemo } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAppData } from "../context/AppDataContext";
import { useAuth } from "../context/AuthContext";
export default function Sidebar({ mobileOpen, setMobileOpen }) {
  const navCls = ({ isActive }) =>
    `ax-nav-item ${isActive ? "ax-nav-item--active" : ""}`.trim();

  const { logout } = useAuth();
  const { me: user, clearCache } = useAppData();
  const navigate = useNavigate();

  const allowed = useMemo(() => {
    return new Set((user?.pantallas || []).map((s) => String(s).trim().toUpperCase()));
  }, [user?.pantallas]);

  const can = (screen) => allowed.has(String(screen).toUpperCase());

  const handleLogout = () => {
    clearCache?.();
    logout();
    setMobileOpen(false);
    navigate("/", { replace: true });
  };

  return (
    <>
      <aside className={`ax-sidebar ${mobileOpen ? "ax-sidebar--open" : ""}`}>
        <div className="ax-brand">
          <NavLink to="/" className="ax-logo" aria-hidden>●</NavLink>
          <NavLink to="/" className="ax-brand-name">Axfiis</NavLink>
          <button
            className="ax-btn-close ax-hide-desktop"
            onClick={() => setMobileOpen(false)}
            aria-label="Cerrar menú"
          >
            ✕
          </button>
        </div>

        <nav className="ax-nav">
          {can("DASHBOARD") && <NavLink end to="/app" className={navCls} style={{display:'flex',gap:'10px'}}><span>🏠</span>  Dashboard</NavLink>}
          {can("CONCILIACION") && <NavLink to="/app/conciliaciones" className={navCls} style={{display:'flex',gap:'10px'}}><span>📊</span>  Conciliaciones</NavLink>}
          {can("RFC Y GESTION") && <NavLink to="/app/rfcs" className={navCls} style={{display:'flex',gap:'10px'}}><span>📄</span>  RFCs y gestión</NavLink>}
          {/*{can("REPORTES") && <NavLink to="/app/reportes" className={navCls} style={{display:'flex',gap:'10px'}}><span>📈</span>  Reportes</NavLink>}*/}
          {can("PERFIL") && <NavLink to="/app/mi-perfil" className={navCls} style={{display:'flex',gap:'10px'}}><span>👤</span>  Mi Perfil</NavLink>}
          {can("PLAN") && <NavLink to="/app/plan" className={navCls} style={{display:'flex',gap:'10px'}}><span>📝</span>  Plan</NavLink>}
          {can("USUARIOS") && <NavLink to="/app/usuarios" className={navCls} style={{display:'flex',gap:'10px'}}><span>👥</span>  Usuarios</NavLink>}
        </nav>

        <div className="ax-sidebar-footer">
          <NavLink to="/app/soporte" className="ax-help">Soporte / FAQ</NavLink>
          <button className="ax-help ax-linklike" onClick={handleLogout}>Cerrar sesión</button>
          <small className="ax-muted">© {new Date().getFullYear()} Axfiis</small>
        </div>
      </aside>

      {mobileOpen && <div className="ax-backdrop" onClick={() => setMobileOpen(false)} />}
    </>
  );
}
