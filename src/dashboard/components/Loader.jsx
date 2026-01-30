// src/components/Loader.jsx
import React from "react";

export default function FullPageLoader({ text = "Cargando información…", noBackground = false }) {
  if (noBackground) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.75rem", padding: "2rem" }}>
        <div className="ax-loader-spinner-simple" />
        <div className="ax-loader-text-simple">{text}</div>
        <style>{`
          .ax-loader-spinner-simple {
            width: 34px;
            height: 34px;
            border-radius: 999px;
            border: 3px solid rgba(148, 163, 184, 0.35);
            border-top-color: #7fbf3a;
            animation: ax-spin 0.7s linear infinite;
          }

          .ax-loader-text-simple {
            font-size: 0.9rem;
            color: #0f172a;
          }

          @keyframes ax-spin {
            from { transform: rotate(0deg); }
            to   { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  return (
    <div className="ax-loader-overlay">
      <div className="ax-loader-card">
        <div className="ax-loader-spinner" />
        <div className="ax-loader-text">{text}</div>
      </div>

      <style>{`
        .ax-loader-overlay {
          position: fixed;
          inset: 0;
          z-index: 9999;
          background: rgba(15, 23, 42, 0.45); /* atenúa el dashboard */
          backdrop-filter: blur(2px);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        .ax-loader-card {
          background: rgba(255, 255, 255, 0.97);
          border-radius: 1rem;
          padding: 1.5rem 2rem;
          box-shadow: 0 18px 45px rgba(15, 23, 42, 0.35);
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.75rem;
          min-width: 220px;
        }

        .ax-loader-spinner {
          width: 34px;
          height: 34px;
          border-radius: 999px;
          border: 3px solid rgba(148, 163, 184, 0.35);
          border-top-color: #7fbf3a;
          animation: ax-spin 0.7s linear infinite;
        }

        .ax-loader-text {
          font-size: 0.9rem;
          color: #0f172a;
        }

        @keyframes ax-spin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
