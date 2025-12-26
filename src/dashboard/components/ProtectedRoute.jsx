// src/routes/ProtectedRoute.jsx
import React, { useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAppData } from "../context/AppDataContext";
import Loader from "../components/Loader";

export default function ProtectedRoute() {
  const { isAuthenticated } = useAuth();
  const { me, meLoading, loadMe } = useAppData();
  const loc = useLocation();

  // si no hay token -> fuera
  if (!isAuthenticated) return <Navigate to="/" replace state={{ from: loc }} />;

  // al entrar, hidrata /me desde AppData
  useEffect(() => {
    loadMe({ force: false }).catch(() => {
      // si /me falla, AuthContext normalmente limpia sesión por su lado
      // aquí no forzamos nada para evitar loops
    });
  }, [loadMe]);

  const hasScreens = Array.isArray(me?.pantallas) && me.pantallas.length > 0;

  // mientras carga /me o todavía no hay pantallas
  if (meLoading || !hasScreens) {
    return <Loader text="Cargando tu acceso…" />;
  }

  return <Outlet />;
}
