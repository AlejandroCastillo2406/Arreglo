import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";


/** -------------------- Sidebar con menú deslizable -------------------- */
export default function Sidebar({ mobileOpen, setMobileOpen }) {
  const navCls = ({ isActive }) =>
    `ax-nav-item ${isActive ? "ax-nav-item--active" : ""}`.trim();
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();                 // limpia tokens + usuario (AuthContext)
    setMobileOpen(false);     // cierra el menú si está abierto
    navigate("/", { replace: true });
  };

  return (
    <>
      <aside className={`ax-sidebar ${mobileOpen ? "ax-sidebar--open" : ""}`}>
        <div className="ax-brand">
          <span className="ax-logo" aria-hidden>●</span>
          <span className="ax-brand-name">Axfiis</span>
          <button
            className="ax-btn-close ax-hide-desktop"
            onClick={() => setMobileOpen(false)}
            aria-label="Cerrar menú"
          >
            ✕
          </button>
        </div>

        <nav className="ax-nav">
          <NavLink end to="/app" className={navCls}>Dashboard</NavLink>
          <NavLink to="/app/conciliaciones" className={navCls}>Conciliaciones</NavLink>
         {/** <NavLink to="/usuarios" className={navCls}>Usuarios</NavLink> */}
          <NavLink to="/app/rfcs" className={navCls}>RFCs y gestión</NavLink>
          {/*<NavLink to="/reportes" className={navCls}>Reportes</NavLink>*/}
          <NavLink to="/app/mi-perfil" className={navCls}>Mi Perfil</NavLink>
          <NavLink to="/app/plan" className={navCls}>Plan</NavLink>
          <NavLink to="/" className={navCls}>Ir a Axfiis</NavLink>
          <NavLink to="/app/usuarios" className={navCls}>Usuarios</NavLink>
        </nav>

        <div className="ax-sidebar-footer">
          <NavLink to="/app/soporte" className="ax-help">Soporte / FAQ</NavLink>
          <button className="ax-help ax-linklike" onClick={handleLogout}>Cerrar sesión</button>
          <small className="ax-muted">© 2025 Axfiis</small>
        </div>
      </aside>

      {/* Backdrop para cerrar al tocar fuera */}
      {mobileOpen && <div className="ax-backdrop" onClick={() => setMobileOpen(false)} />}
    </>
  );
}
