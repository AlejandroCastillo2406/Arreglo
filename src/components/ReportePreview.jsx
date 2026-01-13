// src/components/ReporteCumpliaPreview.jsx
import React, { useState, useEffect, useRef } from "react";

export default function ReporteCumpliaPreview() {

  const [isVisible, setIsVisible] = useState(false);
  const sectionRef = useRef(null);


  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setIsVisible(true);
          observer.disconnect(); // Solo animar una vez
        }
      },
      { threshold: 0.2 } // Se activa al ver el 20% del componente
    );
    if (sectionRef.current) observer.observe(sectionRef.current);
    return () => observer.disconnect();
  }, []);
  return (
   <section className="rc-wrap" id="reporte" ref={sectionRef}>
      <style>{`
        .rc-wrap{
          background:var(--dark);
          padding:4rem 1rem 4.5rem;
        }
        .rc-inner{
          max-width:1100px;
          margin:0 auto;
          text-align:center;
        }

        .rc-eyebrow{
          font-size:.75rem;
          letter-spacing:.16em;
          text-transform:uppercase;
          color:#a5b4fc;
          font-weight:600;
          margin-bottom:.4rem;
        }
        .rc-main-title{
          font-size:2rem;
          line-height:1.2;
          font-weight:800;
          color:#ffffff;
          margin:0 0 .5rem 0;
        }
        .rc-subtitle{
          margin:0 auto 2rem;
          max-width:48rem;
          color:#cbd5f5;
          font-size:.97rem;
          line-height:1.6;
        }

        /* PREVIEW DEL REPORTE (tipo navegador) */
        .rc-preview-shell{
          background:var(--card);
          border-radius:1.25rem;
          border:1px solid var(--ring);
          padding:0;
          box-shadow:0 18px 60px rgba(15,23,42,.55);
          overflow:hidden;
          margin:0 auto 2.5rem;
          max-width:860px;
        }
        .rc-browser-bar{
          display:flex;
          align-items:center;
          justify-content:space-between;
          padding:.6rem 1rem;
          background:#f9fafb;
          border-bottom:1px solid #e5e7eb;
        }
        .rc-dots{
          display:flex;
          gap:.35rem;
        }
        .rc-dot{
          width:9px;height:9px;border-radius:999px;
        }
        .rc-dot--red{background:#f97373;}
        .rc-dot--amber{background:#facc15;}
        .rc-dot--green{background:#22c55e;}
        .rc-browser-title{
          font-size:.75rem;
          color:#6b7280;
        }

        .rc-preview-body{
          background:#ffffff;
          padding:1.5rem 1.75rem 1.6rem;
          text-align:left;
          font-size:.8rem;
        }

        .rc-report-headline{
          font-weight:700;
          font-size:1.05rem;
          color:#111827;
          margin-bottom:.2rem;
        }
        .rc-report-meta{
          font-size:.75rem;
          color:#6b7280;
          margin-bottom:1.1rem;
        }

        .rc-summary-table{
          width:100%;
          border-collapse:collapse;
          margin-bottom:1.4rem;
          font-size:.75rem;
        }
        .rc-summary-table th,
        .rc-summary-table td{
          border:1px solid #e5e7eb;
          padding:.4rem .5rem;
          text-align:left;
        }
        .rc-summary-table th{
          background:#f9fafb;
          font-weight:600;
          color:#374151;
        }
        .rc-summary-table td{
          color:#111827;
        }
        .rc-summary-table td.rc-number{
          text-align:center;
          font-weight:600;
        }

        .rc-section-title{
          margin-top:.5rem;
          margin-bottom:.5rem;
          font-size:.8rem;
          font-weight:700;
          color:#111827;
        }

        .rc-detail-table{
          width:100%;
          border-collapse:collapse;
          font-size:.74rem;
        }
        .rc-detail-table th,
        .rc-detail-table td{
          border:1px solid #eef0f4;
          padding:.35rem .45rem;
          text-align:left;
        }
        .rc-detail-table th{
          background:#f3f4f6;
          font-weight:600;
          color:#374151;
        }
        .rc-detail-table td{
          color:#111827;
        }
        .rc-pill{
          display:inline-flex;
          align-items:center;
          padding:.06rem .4rem;
          border-radius:999px;
          font-size:.7rem;
          font-weight:600;
        }
        .rc-pill--danger{
          background:#fee2e2;
          color:#b91c1c;
        }
        .rc-pill--warn{
          background:#fef3c7;
          color:#92400e;
        }
        .rc-pill--ok{
          background:#dcfce7;
          color:#166534;
        }

        /* FEATURES */
        .rc-features{
          display:grid;
          grid-template-columns:repeat(3, minmax(0,1fr));
          gap:1.5rem;
          margin-top:2rem;
        }
        .rc-feature{
          background:rgba(15,23,42,.8);
          border-radius:1rem;
          padding:1.2rem 1.1rem;
          border:1px solid rgba(148,163,184,.26);
          text-align:left;
        }
        .rc-feature:hover{
          background:rgba(15,23,42,.9);
          border-color:var(--brand);
          cursor:pointer;
          transition:all 300ms ease;

        }
        .rc-feature-icon{
          width:32px;
          height:32px;
          border-radius:.9rem;
          background:rgba(148,163,184,.14);
          display:flex;
          align-items:center;
          justify-content:center;
          margin-bottom:.6rem;
          font-size:1rem;
        }
        .rc-feature-title{
          font-weight:600;
          margin-bottom:.25rem;
          color:#e5e7eb;
        }
        .rc-feature-text{
          font-size:.8rem;
          color:#cbd5e1;
          line-height:1.7;
        }



        /* 1. CLASES DE ANIMACIÓN GENERAL */
        .rc-hidden { opacity: 0; transform: translateY(30px); transition: all 0.8s cubic-bezier(0.2, 0.8, 0.2, 1); }
        .rc-visible { opacity: 1; transform: translateY(0); }
        
        /* Delay escalonado para textos */
        .delay-100 { transition-delay: 100ms; }
        .delay-200 { transition-delay: 200ms; }
        
        /* 2. ANIMACIÓN DE LA TABLA "LIVE DATA" */
        /* Las filas estarán ocultas por defecto y entrarán deslizándose */
        .rc-detail-table tbody tr {
           opacity: 0;
           transform: translateX(-10px);
           transition: all 0.5s ease;
        }
        /* Cuando el padre tiene .rc-visible, las filas entran en cascada */
        .rc-visible .rc-detail-table tbody tr:nth-child(1) { opacity: 1; transform: translateX(0); transition-delay: 400ms; }
        .rc-visible .rc-detail-table tbody tr:nth-child(2) { opacity: 1; transform: translateX(0); transition-delay: 550ms; }
        .rc-visible .rc-detail-table tbody tr:nth-child(3) { opacity: 1; transform: translateX(0); transition-delay: 700ms; }
        .rc-visible .rc-detail-table tbody tr:nth-child(4) { opacity: 1; transform: translateX(0); transition-delay: 850ms; }

        /* 3. MEJORAS EN EL PREVIEW SHELL (SOMBRA Y GLOW) */
        .rc-preview-shell {
          /* ... tus estilos previos ... */
          transition: transform 0.8s ease, box-shadow 0.8s ease;
        }
        /* Efecto 3D sutil al aparecer */
        .rc-hidden.rc-preview-shell {
           transform: perspective(1000px) rotateX(10deg) translateY(40px);
           opacity: 0;
        }
        .rc-visible.rc-preview-shell {
           transform: perspective(1000px) rotateX(0deg) translateY(0);
           opacity: 1;
           box-shadow: 0 25px 80px -20px rgba(34, 197, 94, 0.15); /* Glow verde sutil */
        }

        /* 4. FEATURES CARDS INTERACTIVAS */
        .rc-feature {
           /* ... tus estilos previos ... */
           transition: all 0.3s ease;
           top: 0;
           position: relative;
        }
        .rc-feature:hover {
           transform: translateY(-8px);
           background: rgba(30, 41, 59, 0.95);
           border-color: rgba(99, 102, 241, 0.5); /* Color índigo suave */
           box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.5);
        }
        .rc-feature:hover .rc-feature-icon {
           background: rgba(99, 102, 241, 0.2);
           color: #a5b4fc;
           transform: scale(1.1) rotate(5deg);
           transition: all 0.3s ease;
        }
        
        /* Animación de entrada para features */
        .rc-visible .rc-feature:nth-child(1) { transition-delay: 600ms; }
        .rc-visible .rc-feature:nth-child(2) { transition-delay: 700ms; }
        .rc-visible .rc-feature:nth-child(3) { transition-delay: 800ms; }



        @media (max-width:900px){
          .rc-preview-shell{margin-bottom:2rem;}
          .rc-features{grid-template-columns:1fr;}
        }
      `}</style>

      <div className="rc-inner">
        {/* Encabezado */}
        <div style={{ marginBottom: "2rem" }}>
          <div className={`rc-eyebrow rc-hidden ${isVisible ? 'rc-visible' : ''}`}>
        Visibilidad total
      </div>
          <h2 className={`rc-main-title rc-hidden delay-100 ${isVisible ? 'rc-visible' : ''}`}>
        Así luce tu reporte Cumplia
      </h2>
         <p className={`rc-subtitle rc-hidden delay-200 ${isVisible ? 'rc-visible' : ''}`}>
        Monitorea señales federales a diario, visualiza el historial completo y
        descarga evidencia con trazabilidad ante el SAT.
      </p>
        </div>

        {/* Preview tipo navegador */}
       <div className={`rc-preview-shell rc-hidden ${isVisible ? 'rc-visible' : ''}`}>
          <div className="rc-browser-bar">
            <div className="rc-dots">
              <span className="rc-dot rc-dot--red" />
              <span className="rc-dot rc-dot--amber" />
              <span className="rc-dot rc-dot--green" />
            </div>
            <div className="rc-browser-title">Reporte_Procesamiento_SAT.pdf</div>
            <div />
          </div>

          <div className="rc-preview-body">
            <div className="rc-report-headline">Automática</div>
            <div className="rc-report-meta">
              22 de noviembre de 2025 · Versión SAT: 2025-09-30
            </div>

            <table className="rc-summary-table">
              <thead>
                <tr>
                  <th>RFCs procesados</th>
                  <th>Coincidencias</th>
                  <th>Sin coincidencias</th>
                  <th>Duración</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="rc-number">9</td>
                  <td className="rc-number">9</td>
                  <td className="rc-number">0</td>
                  <td className="rc-number">0.5 seg</td>
                </tr>
              </tbody>
            </table>

            <div className="rc-section-title">Resultados destacados</div>

            <table className="rc-detail-table">
              <thead>
                <tr>
                  <th>RFC</th>
                  <th>Estado SAT</th>
                  <th>Resultado</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>AAA0910483S</td>
                  <td>
                    <span className="rc-pill rc-pill--ok">Desvirtuado</span>
                  </td>
                  <td>Regularizado</td>
                </tr>
                <tr>
                  <td>AAAJ80204PA9</td>
                  <td>
                    <span className="rc-pill rc-pill--danger">Definitivo</span>
                  </td>
                  <td>Coincidencia</td>
                </tr>
                <tr>
                  <td>AAT930326EY6</td>
                  <td>
                    <span className="rc-pill rc-pill--danger">Definitivo</span>
                  </td>
                  <td>Coincidencia</td>
                </tr>
                <tr>
                  <td>ACD210302PVA</td>
                  <td>
                    <span className="rc-pill rc-pill--warn">Presunto</span>
                  </td>
                  <td>Coincidencia</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Features debajo del preview */}
        <div className="rc-features">
         <div className={`rc-feature rc-hidden ${isVisible ? 'rc-visible' : ''}`}>
            <div className="rc-feature-icon">🔍</div>
            <div className="rc-feature-title">Resultados claros</div>
            <div className="rc-feature-text">
              Identifica rápidamente coincidencias y estatus (Presunto, Definitivo,
              Desvirtuado) tal como se muestran en el reporte descargable.
            </div>
          </div>

          <div className={`rc-feature rc-hidden ${isVisible ? 'rc-visible' : ''}`}>
            <div className="rc-feature-icon">⚡</div>
            <div className="rc-feature-title">Velocidad y precisión</div>
            <div className="rc-feature-text">
              Procesamiento masivo en milisegundos y conciliación automática con la
              versión exacta del SAT para cada corrida.
            </div>
          </div>

          <div className={`rc-feature rc-hidden ${isVisible ? 'rc-visible' : ''}`}>
            <div className="rc-feature-icon">📄</div>
            <div className="rc-feature-title">Evidencia de auditoría</div>
            <div className="rc-feature-text">
              Cada ejecución genera un PDF listo para compartir como evidencia de
              monitoreo constante ante auditorías internas o externas.
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
