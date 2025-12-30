import React, { useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

export default function PdfViewer() {
  const navigate = useNavigate();
  const { doc } = useParams();

  
  const config = useMemo(() => {
    const map = {
      demo: {
        title: "Vista Previa del Reporte",
        file: "/Reporte.pdf",
        backTo: "/",
        backLabel: "Volver al inicio",
      },
      privacidad: {
        title: "Aviso de Privacidad",
        file: "/Privacidad.pdf",
        backTo: "/",
        backLabel: "Volver al inicio",
      },
      terminos: {
        title: "Términos y Condiciones",
        file: "/Terminos.pdf",
        backTo: "/",
        backLabel: "Volver al inicio",
      },
    };

   
    return (
      map[doc] || {
        title: "Documento",
        file: "/Reporte.pdf",
        backTo: "/",
        backLabel: "Volver al inicio",
      }
    );
  }, [doc]);

  const pdfUrl = config.file;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: "#f3f4f6" }}>
      
      <div
        style={{
          padding: "1rem 2rem",
          background: "white",
          borderBottom: "1px solid #e5e7eb",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <button
          onClick={() => navigate(config.backTo)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            fontSize: "0.9rem",
            fontWeight: 500,
            color: "#374151",
          }}
        >
          <ArrowLeft size={20} />
          {config.backLabel}
        </button>

        <span style={{ fontWeight: "bold", color: "#111827" }}>{config.title}</span>

        <div style={{ width: 80 }} />
      </div>

     
      <div style={{ flex: 1, position: "relative" }}>
        <iframe
          src={`${pdfUrl}#toolbar=0&navpanes=0&scrollbar=0`}
          title={config.title}
          width="100%"
          height="100%"
          style={{ border: "none" }}
        >
          <p style={{ padding: "20px", textAlign: "center" }}>
            Tu navegador no puede mostrar este PDF directamente.{" "}
            <a href={pdfUrl} download>
              Click aquí para descargarlo.
            </a>
          </p>
        </iframe>
      </div>
    </div>
  );
}
