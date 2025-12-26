// ProtectedRoute.jsx
import React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Loader from "../components/Loader";

export default function ProtectedRoute() {
  const { isAuthenticated, meLoading, user } = useAuth();
  const loc = useLocation();

  if (!isAuthenticated) return <Navigate to="/" replace state={{ from: loc }} />;

  const hasScreens = Array.isArray(user?.pantallas) && user.pantallas.length > 0;

  if (meLoading || !hasScreens) {
    return <Loader text="Cargando tu acceso…" />;
  }

  return <Outlet />;
}
