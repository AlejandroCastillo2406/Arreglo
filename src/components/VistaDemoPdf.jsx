import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react'; // O el ícono que uses

export default function VistaDemoPdf() {
  const navigate = useNavigate();

  // Nombre exacto del archivo que pusiste en la carpeta /public
  const pdfUrl = "../../public/Reporte.pdf"; // ajustar a /Reporte.pdf para desplegar

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', background: '#f3f4f6' }}>
      
      {/* Barra superior simple para poder regresar */}
      <div style={{ 
        padding: '1rem 2rem', 
        background: 'white', 
        borderBottom: '1px solid #e5e7eb',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <button 
          onClick={() => navigate("/")} // O navigate(-1) para ir atrás
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '0.5rem',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            fontSize: '0.9rem',
            fontWeight: 500,
            color: '#374151'
          }}
        >
          <ArrowLeft size={20} />
          Volver al inicio
        </button>
        <span style={{ fontWeight: 'bold', color: '#111827' }}>Vista Previa del Reporte</span>
        <div style={{ width: 80 }}></div> {/* Espaciador para centrar título */}
      </div>

      {/* Contenedor del PDF */}
      <div style={{ flex: 1, position: 'relative' }}>
        <iframe
          src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0`}
          title="Visor PDF"
          width="100%"
          height="100%"
          style={{ border: 'none' }}
        >
          {/* Mensaje de respaldo si el navegador no soporta iframes */}
          <p style={{ padding: '20px', textAlign: 'center' }}>
            Tu navegador no puede mostrar este PDF directamente. 
            <a href={pdfUrl} download className="text-blue-600 underline">
              Click aquí para descargarlo.
            </a>
          </p>
        </iframe>
      </div>
    </div>
  );
}