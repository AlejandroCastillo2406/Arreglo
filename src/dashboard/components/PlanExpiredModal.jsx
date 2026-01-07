import React from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight } from "lucide-react";

export default function PlanExpiredModal({ open, planData, onCloseSession, onClose }) {
  const navigate = useNavigate();

  if (!open) return null;

  const handleRenovar = () => {
    navigate("/app/plan");
  };

  
  const handleClose = () => {
    
    if (onClose) {
      onClose();
    }
  };

  const fechaVencimiento = planData?.fecha_fin_plan 
    ? new Date(planData.fecha_fin_plan).toLocaleDateString("es-MX", {
        year: 'numeric', month: 'long', day: 'numeric'
      })
    : "la fecha límite";

  return (
    <div className="ax-modal-overlay" role="dialog" aria-modal="true">
      <div className="ax-modal-card">
        
        
        <button 
          className="ax-modal-close-btn"
          onClick={handleClose}
          aria-label="Cerrar modal"
        >
          <svg 
            xmlns="http://www.w3.org/2000/svg" 
            width="24" 
            height="24" 
            viewBox="0 0 24 24" 
            fill="none" 
            stroke="currentColor" 
            strokeWidth="2" 
            strokeLinecap="round" 
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>

        
        <div className="ax-modal-icon-wrapper">
          <div className="ax-modal-icon-bg">
            <AlertTriangle size={32} className="ax-icon-alert" />
          </div>
        </div>

        <h2 className="ax-modal-title">Tu plan ha expirado</h2>
        
        <p className="ax-modal-text">
          Tu suscripción al plan <strong className="ax-highlight">{planData?.nombre || "Actual"}</strong> finalizó el <strong>{fechaVencimiento}</strong>.
        </p>
        
        <p className="ax-modal-subtext">
          Para seguir conciliando tus CFDI automáticamente y evitar interrupciones en el servicio, por favor actualiza tu plan.
        </p>

        <div className="ax-modal-actions">
          <button 
            onClick={handleRenovar} 
            className="ax-btn-primary"
          >
            <span>Renovar plan ahora</span>
            <ArrowRight size={18} />
          </button>

         
          {/* {onCloseSession && (
            <button 
              onClick={onCloseSession} 
              className="ax-btn-secondary"
            >
              <svg 
                xmlns="http://www.w3.org/2000/svg" 
                width="16" 
                height="16" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="currentColor" 
                strokeWidth="2" 
                strokeLinecap="round" 
                strokeLinejoin="round"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
              <span>Cerrar sesión</span>
            </button>
          )} */}
        </div>
      </div>

      <style>{`
        .ax-modal-overlay {
          position: fixed;
          inset: 0;
          z-index: 9999;
          background: rgba(15, 23, 42, 0.85);
          backdrop-filter: blur(8px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          animation: axFadeIn 0.3s ease-out;
        }

        .ax-modal-card {
          background: #ffffff;
          width: 100%;
          max-width: 480px;
          border-radius: 24px;
          padding: 32px 24px;
          text-align: center;
          box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
          border: 1px solid rgba(226, 232, 240, 0.8);
          position: relative;
          animation: axSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1);
        }

        /* Botón de cierre */
        .ax-modal-close-btn {
          position: absolute;
          top: 16px;
          right: 16px;
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: none;
          background: #f1f5f9;
          color: #64748b;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.2s ease;
          padding: 0;
        }

        .ax-modal-close-btn:hover {
          background: #e2e8f0;
          color: #0f172a;
          transform: rotate(90deg);
        }

        .ax-modal-close-btn:focus {
          outline: 2px solid #3b82f6;
          outline-offset: 2px;
        }

        /* Modo Oscuro */
        @media (prefers-color-scheme: dark) {
          .ax-modal-card {
            background: rgba(15, 23, 42, 0.98);
            border-color: rgba(30, 41, 59, 1);
            color: #f8fafc;
          }

          .ax-modal-close-btn {
            background: #1e293b;
            color: #94a3b8;
          }

          .ax-modal-close-btn:hover {
            background: #334155;
            color: #e2e8f0;
          }
        }

        .ax-modal-icon-wrapper {
          display: flex;
          justify-content: center;
          margin-bottom: 20px;
        }

        .ax-modal-icon-bg {
          width: 64px;
          height: 64px;
          background: rgba(239, 68, 68, 0.1);
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          border: 1px solid rgba(239, 68, 68, 0.2);
        }

        .ax-icon-alert {
          color: #ef4444;
          animation: axPulse 2s infinite;
        }

        .ax-modal-title {
          font-size: 1.5rem;
          font-weight: 800;
          color: #1e293b;
          margin-bottom: 12px;
          padding-right: 20px;
          padding-left: 20px;
        }
        
        @media (prefers-color-scheme: dark) {
          .ax-modal-title { color: #f1f5f9; }
        }

        .ax-modal-text {
          font-size: 1rem;
          color: #475569;
          line-height: 1.5;
          margin-bottom: 8px;
          padding: 0 10px;
        }

        .ax-modal-subtext {
          font-size: 0.875rem;
          color: #94a3b8;
          margin-bottom: 28px;
          padding: 0 10px;
        }

        .ax-highlight {
          color: #0f172a;
          font-weight: 700;
        }
        @media (prefers-color-scheme: dark) {
          .ax-highlight { color: #e2e8f0; }
        }

        .ax-modal-actions {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .ax-btn-primary {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          width: 100%;
          padding: 14px;
          border-radius: 12px;
          background: #111827;
          color: #fff;
          font-weight: 600;
          font-size: 1rem;
          border: none;
          cursor: pointer;
          transition: transform 0.1s, background 0.2s;
        }
        .ax-btn-primary:hover {
          background: #000;
          transform: translateY(-1px);
        }

        .ax-btn-secondary {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          width: 100%;
          padding: 10px;
          background: transparent;
          color: #64748b;
          font-size: 0.9rem;
          font-weight: 500;
          border: none;
          cursor: pointer;
          transition: color 0.2s;
        }
        .ax-btn-secondary:hover {
          color: #ef4444;
          text-decoration: underline;
        }

        @keyframes axFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes axSlideUp { from { opacity: 0; transform: translateY(20px) scale(0.95); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes axPulse { 0% { opacity: 1; } 50% { opacity: 0.6; } 100% { opacity: 1; } }
      `}</style>
    </div>
  );
}