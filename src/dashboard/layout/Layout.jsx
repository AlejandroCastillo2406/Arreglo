import { Outlet, useLocation } from "react-router-dom";
import RightAside from "../components/RightAside";
import Sidebar from "../components/Sidebar";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";

export default function Layout() {
  const { user } = useAuth();
  const name = user?.nombre || "Usuario";
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const [mobileOpen, setMobileOpen] = useState(false);

  // Detectar dashboard
  const isDashboard = pathname === "/app";

  // Detectar páginas donde NO habrá header
  const hideHeader =
    pathname.startsWith("/app/success") ||
    pathname.startsWith("/app/excedentes/orden");

  return (
    <div className="ax-app">
      <Sidebar mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

      <main className="ax-content">
    
        {/* Ocultar header si hideHeader === true */}
        {!hideHeader && (
          <header className="ax-header">
            <div className="ax-header-left">
              <button
                className="ax-btn-hamburger ax-hide-desktop"
                onClick={() => setMobileOpen(true)}
                aria-label="Abrir menú"
              >
                ☰
              </button>
              <div> {/* Envolvemos en div para ordenar */}
                  <h1 className="ax-title">Bienvenido, {name}</h1>
                  <p className="ax-subtitle">Resumen de tu plataforma</p>
              </div>
            </div>

            {/* 🟢 AGREGAR ESTO: Botón para ir al Home a la derecha del header */}
            <div className="ax-header-right" style={{ marginLeft: 'auto' }}>
    {/* <button 
        onClick={() => navigate('/')}
        style={{
            // Estilos de diseño (NUEVO)
            display: 'flex',            // Convierte el contenido en caja flexible
            alignItems: 'center',       // Centra verticalmente (eje Y)
            justifyContent: 'center',   // Centra horizontalmente (eje X)
            gap: '8px',                 // Espacio entre el texto y el icono
            
            // Tus estilos visuales anteriores
            padding: '8px 16px',
            background: 'white',
            border: '1px solid #e5e7eb',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '0.875rem',
            fontWeight: 500,
            color: '#374151' // Agregué un color de texto gris oscuro para que combine mejor
        }}
    >
        Ir a Axfiis
        <img 
            src="https://img.icons8.com/?size=20&id=86527&format=png&color=000000" 
            alt="Inicio" 
            style={{ display: 'block' }} // Asegura que la imagen no tenga margenes extraños
        />
    </button> */}
</div>
          </header>
        )}

        <div
          className="ax-grid"
          style={{ gridTemplateColumns: isDashboard ? "" : "1fr" }}
        >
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
