import React from "react";
import DashboardPage from "../pages/DashboardPage";
import ConciliacionesPage from "../pages/ConciliacionesPage";
import ConciliacionDetallePage from "../pages/ConciliacionDetalle";
import UsuariosPage from "../pages/UsuariosPage";
import RfcsGestionPage from "../pages/RfcsGestionPage";
import PlanPage from "../pages/PlanPage";
import MiPerfilPage from "../pages/MiPerfilPage";

function ReportesPage(){
  return (
    <div className="ax-card">
      <h2 className="ax-card-title">Reportes</h2>
      <p className="ax-meta">Descarga de reportes y métricas históricas.</p>
    </div>
  );
}

export const ROUTE_REGISTRY = {
  DASHBOARD: [
    { index: true, element: <DashboardPage /> },
  ],
  CONCILIACION: [
    { path: "conciliaciones", element: <ConciliacionesPage /> },
    { path: "conciliaciones/:id", element: <ConciliacionDetallePage /> },
  ],
  USUARIOS: [
    { path: "usuarios", element: <UsuariosPage /> },
  ],
  "RFC Y GESTION": [
    { path: "rfcs", element: <RfcsGestionPage /> },
  ],
  REPORTES: [
    { path: "reportes", element: <ReportesPage /> },
  ],
  PLAN: [
    { path: "plan", element: <PlanPage /> },
  ],
  PERFIL: [
    { path: "mi-perfil", element: <MiPerfilPage /> },
  ],
};
