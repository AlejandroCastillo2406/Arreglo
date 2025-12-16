import {Route, Routes} from "react-router-dom";
import "../dashboard/styles/main-dashboard.css";
import Layout from '../dashboard/layout/Layout'
import DashboardPage from "../dashboard/pages/DashboardPage";
import ConciliacionesPage from "../dashboard/pages/ConciliacionesPage";
import ConciliacionDetallePage from "../dashboard/pages/ConciliacionDetalle";
import UsuariosPage from "../dashboard/pages/UsuariosPage";
import RfcsGestionPage from '../dashboard/pages/RfcsGestionPage'
import ProtectedRoute from "./components/ProtectedRoute";
import { AppDataProvider } from "./context/AppDataContext";
import ExcedentesSuccess from "./pages/ExcedentesSuccessPage";
import MiPerfilPage from "./pages/MiPerfilPage";

export default function DashboardShell() {
  return (
    <AppDataProvider>
      <Routes>
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route index element={<DashboardPage />} />
              <Route path="conciliaciones" element={<ConciliacionesPage />} />
              <Route path="conciliaciones/:id" element={<ConciliacionDetallePage />} />
              <Route path="usuarios" element={<UsuariosPage />} />
              <Route path="rfcs" element={<RfcsGestionPage />} />
              <Route path="reportes" element={<ReportesPage />} />
              <Route path="plan" element={<PlanPage />} />
              <Route path="mi-perfil" element={<MiPerfilPage />} />
              <Route path="soporte" element={<SoporteFaqPage />} />
              <Route path="success" element={<ExcedentesSuccess />} />
              {/* 404 */}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
        </Route>  
        </Routes>  
    </AppDataProvider>
        
  );
}




function ReportesPage(){
  return (
    <div className="ax-card">
      <h2 className="ax-card-title">Reportes</h2>
      <p className="ax-meta">Descarga de reportes y métricas históricas.</p>
    </div>
  );
}

function PlanPage(){
  return (
    <div className="ax-card">
      <h2 className="ax-card-title">Plan</h2>
      <p className="ax-meta">Uso del plan, límites y facturación.</p>
    </div>
  );
}

function ConfiguracionPage(){
  return (
    <div className="ax-card">
      <h2 className="ax-card-title">Configuración</h2>
      <p className="ax-meta">Preferencias generales de la cuenta y la organización.</p>
    </div>
  );
}

function SoporteFaqPage(){
  return (
    <div className="ax-card">
      <h2 className="ax-card-title">Soporte / FAQ</h2>
      <p className="ax-meta">Encuentra respuestas rápidas y abre tickets.</p>
    </div>
  );
}

function NotFoundPage(){
  return (
    <div className="ax-card">
      <h2 className="ax-card-title">Página no encontrada</h2>
      <p className="ax-meta">La ruta solicitada no existe.</p>
    </div>
  );
}
