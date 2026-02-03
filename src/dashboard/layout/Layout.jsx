// Layout.jsx (solo lo relevante)
import { useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import { useAuth } from "../context/AuthContext";

export default function Layout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const allowedScreens = useMemo(() => {
    return new Set((user?.pantallas || []).map((s) => String(s).trim().toUpperCase()));
  }, [user?.pantallas]);

  const isDashboard = pathname === "/app";
  const hideHeader =
    pathname.startsWith("/app/success") ||
    pathname.startsWith("/app/excedentes/orden");

  return (
    <div className="ax-app">
      <Sidebar
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
        allowedScreens={allowedScreens}
      />

      <main className="ax-content">
        {!hideHeader && (
          <header className="ax-header ax-header--app">
            <button
              className="ax-btn ax-btn--icon ax-btn--hamburger ax-hide-desktop"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Abrir menú"
            >
              <span className="ax-ico" />
            </button>
            {isDashboard && (
              <div className="ax-header__titles">
                <h3 className="ax-title">Hola, {user?.nombre || "—"}</h3>
                <p className="ax-subtitle">Esta es tu plataforma de conciliación fiscal.</p>
              </div>
            )}

            <div className="ax-header__actions">
              {/* Aquí puedes poner acciones a la derecha si luego quieres */}
            </div>
          </header>
        )}

        {/* Una sola columna: contenido usa todo el ancho (sin aside de frecuentes a la derecha) */}
        <div className="ax-grid" style={{ gridTemplateColumns: "1fr" }}>
          <section className="ax-col">
            <Outlet />
          </section>
        </div>
      </main>
    </div>
  );
}
