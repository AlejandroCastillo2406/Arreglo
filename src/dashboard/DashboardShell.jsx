// DashboardShell.jsx
import { Route, Routes, Navigate } from "react-router-dom";
import "../dashboard/styles/main-dashboard.css";
import Layout from "../dashboard/layout/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import { AppDataProvider } from "./context/AppDataContext";
import ExcedentesSuccess from "./pages/ExcedentesSuccessPage";
import SoporteFaqPage from "./pages/SoporteFaqPage.jsx";
import { ROUTE_REGISTRY } from "./utils/routeRegistry.jsx";
import { useAuth } from "./context/AuthContext"; // OJO: ajusta path real

function NotFoundPage() {
  return (
    <div className="ax-card">
      <h2 className="ax-card-title">Página no encontrada</h2>
      <p className="ax-meta">La ruta solicitada no existe.</p>
    </div>
  );
}

function DefaultRedirect() {
  return <Navigate to="/app" replace />;
}

export default function DashboardShell() {
  const { user } = useAuth();
  const allowed = new Set((user?.pantallas || []).map((s) => String(s).trim().toUpperCase()));

  // arma defs permitidas
  const routeDefs = [];
  for (const [screen, defs] of Object.entries(ROUTE_REGISTRY)) {
    if (!allowed.has(String(screen).toUpperCase())) continue;
    routeDefs.push(...defs);
  }

  return (
    <AppDataProvider>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <>
              {routeDefs.map((r, i) => (
                <Route
                  key={r.path || (r.index ? "index" : `r-${i}`)}
                  index={r.index}
                  path={r.path}
                  element={r.element}
                />
              ))}

              {/* siempre */}
              <Route path="success" element={<ExcedentesSuccess />} />
              <Route
                path="soporte"
                element={<SoporteFaqPage />}
              />

              {/* fallback dentro del layout */}
              <Route path="*" element={<DefaultRedirect />} />
            </>
          </Route>
        </Route>

        {/* fallback global */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppDataProvider>
  );
}
