// Layout.jsx (solo lo relevante)
import { useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import RightAside from "../components/RightAside";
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
        {/* ...tu header igual... */}

        <div className="ax-grid" style={{ gridTemplateColumns: isDashboard ? "" : "1fr" }}>
          <section className="ax-col">
            <Outlet />
          </section>

          {isDashboard && !hideHeader && (
            <aside className="ax-col ax-col--right">
              <RightAside />
            </aside>
          )}
        </div>
      </main>
    </div>
  );
}
