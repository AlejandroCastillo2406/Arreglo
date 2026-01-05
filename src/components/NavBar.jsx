// axfiis-front/src/components/NavBar.jsx
import React, { useMemo, useState } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";

import "../styles/navbar.css";
import { useAuth } from "../dashboard/context/AuthContext";

export default function NavBar() {
  const [open, setOpen] = useState(false);
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // ✅ Detecta cuando estás dentro de /faqs
  const isFaqRoute = useMemo(() => {
    // Puedes usar exacto "/faqs" o permitir subrutas "/faqs/..."
    return location.pathname === "/faqs" || location.pathname.startsWith("/faqs/");
  }, [location.pathname]);

  const toggleMenu = () => setOpen((v) => !v);
  const closeMenu = () => setOpen(false);

  const handleBackdropClick = (e) => {
    if (e.target === e.currentTarget) closeMenu();
  };

  const handleCtaClick = () => {
    closeMenu();

    if (isAuthenticated) {
      navigate("/app");
      return;
    }

    navigate("/?mode=register", { replace: false });

    setTimeout(() => {
      const el = document.getElementById("auth-card");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }, 80);
  };

  const handleContactClick = () => {
    closeMenu();
    navigate("/Contact");
  };

  // ⚠️ Estos scrolls solo tienen sentido en Home.
  // En /faqs los ocultaremos y no se ejecutan.
  const scrollToPlans = (e) => {
    e.preventDefault();
    const element = document.getElementById("planes");
    if (element) element.scrollIntoView({ behavior: "smooth" });
  };

  const scrollToReportes = (e) => {
    e.preventDefault();
    const element = document.getElementById("reporte");
    if (element) element.scrollIntoView({ behavior: "smooth" });
  };

  const scrollToCumplimiento = (e) => {
    e.preventDefault();
    const element = document.getElementById("cumplimiento");
    if (element) element.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <header className="navbar sticky">
      <div className="nav-inner">
        <a href="/" className="brand" onClick={closeMenu}>
          <span className="logo-dot" /> Cumplia
        </a>

        {/* Desktop links */}
        <nav className="links">
          {!isFaqRoute ? (
            <>
              <a
                className="#"
                href="#reportes"
                onClick={scrollToReportes}
                style={{ cursor: "pointer" }}
              >
                Reportes
              </a>

              <a
                className="#"
                href="#planes"
                onClick={scrollToPlans}
                style={{ cursor: "pointer" }}
              >
                Planes
              </a>

              <a
                className="#"
                href="#cumplimiento"
                onClick={scrollToCumplimiento}
                style={{ cursor: "pointer" }}
              >
                Cumplimiento
              </a>
            </>
          ) : null}
        </nav>

        {/* Desktop actions */}
        <div className="actions">
          <button className="link" onClick={handleContactClick}>
            Contacto
          </button>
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
            {!isFaqRoute ? (
              <>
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
              </>
            ) : null}
          </nav>

          {!isFaqRoute ? <div className="nav-mobile-divider" /> : null}

          <div className="nav-mobile-actions">
            <button className="link" onClick={handleContactClick}>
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
