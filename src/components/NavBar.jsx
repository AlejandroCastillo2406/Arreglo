import React, { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";


import "../styles/navbar.css";
import { useAuth } from "../dashboard/context/AuthContext";

export default function NavBar() {
  const [open, setOpen] = useState(false);
  const { isAuthenticated } = useAuth(); 
  const navigate = useNavigate();

  const toggleMenu = () => setOpen((v) => !v);
  const closeMenu = () => setOpen(false);

  const handleBackdropClick = (e) => {
    // Solo cerrar si clickean el fondo, no el panel
    if (e.target === e.currentTarget) {
      closeMenu();
    }
  };

  
  const handleCtaClick = () => {
      closeMenu();
      if (isAuthenticated) {
          navigate("/app");
      } else {
          // Si quieres que baje al formulario de login en la landing, 
          // o puedes redirigir a una pagina de login dedicada.
          // Como tu login está en el Hero, quizás quieras hacer scroll al top.
          window.scrollTo({ top: 0, behavior: 'smooth' });
      }
  };

  return (
    <header className="navbar sticky">
      <div className="nav-inner">
        <a href="/" className="brand" onClick={closeMenu}>
          <span className="logo-dot" /> Cumplia
        </a>

        {/* Desktop links */}
        <nav className="links">
          <NavLink to="/caracteristicas">Características</NavLink>
          <NavLink to="/planes">Planes</NavLink>
          <NavLink to="/seguridad">Seguridad</NavLink>
          <NavLink to="/recursos">Recursos</NavLink>
        </nav>

        {/* Desktop actions */}
        <div className="actions">
          <button className="link">Contacto</button>
          <button className="cta" onClick={handleCtaClick}>
            {isAuthenticated ? "Ir al Dashboard" : "Comenzar gratis"}
          </button>
        </div>

        {/* Botón hamburguesa (tablet/móvil) */}
        <button
          className={`nav-toggle ${open ? "is-open" : ""}`}
          onClick={toggleMenu}
          aria-label={open ? "Cerrar menú" : "Abrir menú"}
          aria-expanded={open}
        >
          <span />
          <span />
          <span />
        </button>
      </div>

      {/* Menú móvil (backdrop + panel deslizante) */}
      <div
        className={`nav-mobile ${open ? "nav-mobile--open" : ""}`}
        onClick={handleBackdropClick}
      >
        <div className="nav-mobile-panel">
          <nav className="nav-mobile-links">
            <NavLink to="/caracteristicas" onClick={closeMenu}>
              Características
            </NavLink>
            <NavLink to="/planes" onClick={closeMenu}>
              Planes
            </NavLink>
            <NavLink to="/seguridad" onClick={closeMenu}>
              Seguridad
            </NavLink>
            <NavLink to="/recursos" onClick={closeMenu}>
              Recursos
            </NavLink>
          </nav>

          <div className="nav-mobile-divider" />

          <div className="nav-mobile-actions">
            <button className="link" onClick={closeMenu}>
              Contacto
            </button>
            <button className="cta" onClick={handleCtaClick}>
                {isAuthenticated ? "Ir al Dashboard" : "Comenzar gratis"}
             </button>
          </div>
        </div>
      </div>
    </header>
  );
}
