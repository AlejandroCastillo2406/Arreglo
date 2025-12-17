// src/components/FeatureGridPrivacidad.jsx
import React, { useRef, useState, useEffect, useMemo } from "react";

function FeatureCard({ title, desc, icon }) {
  return (
    <article className="fgp-card">
      <div className="fgp-card-icon">{icon}</div>
      <h4>{title}</h4>
      <p>{desc}</p>
    </article>
  );
}

export default function FeatureGridPrivacidad({ items }) {
  const trackRef = useRef(null);

  const [isHovering, setIsHovering] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [mouseX, setMouseX] = useState(0);

  const dragStartX = useRef(0);
  const dragStartScroll = useRef(0);

  const baseIcons = ["🧬", "📡", "⚙️", "📊", "🔔", "📁", "🔗"];

  const data = useMemo(
    () =>
      items?.length
        ? items.map((it, idx) => ({
            ...it,
            icon: it.icon || baseIcons[idx % baseIcons.length],
          }))
        : [
            {
              icon: "🧬",
              title: "Tokenización fiscal segura",
              desc: "HMAC único por tenant. Nunca guardamos RFCs en texto claro.",
            },
            {
              icon: "📡",
              title: "Monitoreo diario federal",
              desc: "Señales de fuentes públicas y judiciales para alertas anticipadas.",
            },
            {
              icon: "⚙️",
              title: "Conciliación automática",
              desc: "Cada nueva versión del SAT dispara una ejecución segura.",
            },
            {
              icon: "🧑‍⚖️",
              title: "Diseñado con fiscalistas",
              desc: "Consejo asesor con expertos en contabilidad, auditoría y cumplimiento.",
            },
            {
              icon: "🔔",
              title: "Alertas inteligentes",
              desc: "Notificaciones por cambio de estatus y reglas por equipo.",
            },
            {
              icon: "📁",
              title: "Historial fiscal",
              desc: "Evolución completa por RFC y descarga de evidencia.",
            },
            {
              icon: "🔗",
              title: "Integraciones",
              desc: "API, Webhooks, Sheets y Excel.",
            },
          ],
    [items]
  );

  const loopData = useMemo(() => [...data, ...data], [data]);

  /* ========= Auto-scroll según posición del mouse (izq/der) ========= */
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const BASE_SPEED = 0.05; // px/ms
    const MAX_SPEED = 0.22;  // px/ms

    let rafId;
    let lastTs = performance.now();

    const step = (ts) => {
      const dt = ts - lastTs;
      lastTs = ts;

      const totalWidth = el.scrollWidth;
      const halfWidth = totalWidth / 2;

      if (isHovering && !isDragging && totalWidth > el.clientWidth) {
        const rect = el.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const diff = mouseX - centerX; // <0 = izq, >0 = der

        const deadZone = rect.width * 0.12; 
        if (Math.abs(diff) > deadZone) {
          const dir = diff > 0 ? 1 : -1;
          const maxDist = rect.width / 2;
          const ratio = Math.min(1, Math.abs(diff) / maxDist); // 0..1
          const speed = BASE_SPEED + ratio * (MAX_SPEED - BASE_SPEED);

          let next = el.scrollLeft + dir * speed * dt;

          if (next >= halfWidth) next -= halfWidth;
          if (next < 0) next += halfWidth;

          el.scrollLeft = next;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isHovering, isDragging, mouseX, loopData.length]);

  /* ========= Drag para mover manualmente (mouse / touch) ========= */

  const startDrag = (clientX) => {
    const el = trackRef.current;
    if (!el) return;
    setIsDragging(true);
    setIsHovering(false); 
    dragStartX.current = clientX;
    dragStartScroll.current = el.scrollLeft;
  };

  const moveDrag = (clientX) => {
    if (!isDragging) return;
    const el = trackRef.current;
    if (!el) return;

    const delta = clientX - dragStartX.current;
    let next = dragStartScroll.current - delta;

    const totalWidth = el.scrollWidth;
    const halfWidth = totalWidth / 2;

    if (next >= halfWidth) next -= halfWidth;
    if (next < 0) next += halfWidth;

    el.scrollLeft = next;
  };

  const endDrag = () => {
    if (!isDragging) return;
    setIsDragging(false);
    setIsHovering(true); 
  };

  const handleMouseDown = (e) => {
    e.preventDefault();
    startDrag(e.clientX);
  };

  const handleMouseMove = (e) => {
    if (isDragging) {
      e.preventDefault();
      moveDrag(e.clientX);
    } else {
      setMouseX(e.clientX);
    }
  };

  const handleMouseEnter = (e) => {
    setIsHovering(true);
    setMouseX(e.clientX);
  };

  const handleMouseLeave = () => {
    setIsHovering(false);
    setIsDragging(false);
  };

  const handleTouchStart = (e) => {
    const t = e.touches[0];
    startDrag(t.clientX);
  };

  const handleTouchMove = (e) => {
    const t = e.touches[0];
    moveDrag(t.clientX);
  };

  const handleTouchEnd = () => {
    endDrag();
  };

  return (
    <section className="fgp-wrap" id="cumplimiento">
      <style>{`
        .fgp-wrap{
          max-width:1100px;
          margin:0 auto;
          padding:2.5rem 1rem 3rem;
          margin-bottom:0;
          padding-bottom:0;
        }
        .fgp-header{
          display:flex;
          flex-direction:column;
          gap:.75rem;
          align-items:center;
          text-align:center;
        }
        .fgp-title{
          font-size:2rem;
          font-weight:800;
          color:var(--ink);
        }
        .fgp-sub{
          font-size:.97rem;
          color:var(--muted);
          max-width:36rem;
        }

        .fgp-rail{
          position:relative;
          margin-top:1.5rem;
        }

        .fgp-track{
          display:flex;
          gap:1rem;
          overflow-x:hidden; /* ocultamos la cinta infinita */
          padding:.25rem .25rem .5rem;
          height:260px;
          align-items:center;
          cursor:grab;
          user-select:none;
        }
        .fgp-track--dragging{
          cursor:grabbing;
        }

        .fgp-card{
          min-width:330px;
          max-width:350px;
          background:var(--dark);
          border-radius:1rem;
          border:1px solid rgba(148,163,184,.55);
          padding:1rem 1rem 1.05rem;
          display:flex;
          flex-direction:column;
          justify-content:center;
          color:#e5e7eb;
          position:relative;
          overflow:hidden;
          backdrop-filter:blur(14px);
          transition:transform .18s ease-out,
                     box-shadow .18s ease-out,
                     border-color .18s ease-out,
                     background .18s ease-out;
          height:150px;
          cursor:pointer;
        }
        .fgp-card::before{
          content:"";
          position:absolute;
          inset:-40%;
          background:radial-gradient(circle at top left, rgba(96,165,250,.18), transparent 55%);
          opacity:.8;
          pointer-events:none;
        }
        .fgp-card-icon{
          width:40px;
          height:40px;
          border-radius:999px;
          display:flex;
          align-items:center;
          justify-content:center;
          background:rgba(15,23,42,.9);
          border:1px solid rgba(148,163,184,.6);
          box-shadow:0 6px 18px rgba(15,23,42,.7);
          font-size:1.25rem;
          margin-bottom:.7rem;
          position:relative;
          z-index:1;
        }
        .fgp-card h4{
          position:relative;
          z-index:1;
          margin:0 0 .35rem 0;
          font-size:1rem;
          font-weight:600;
        }
        .fgp-card p{
          position:relative;
          z-index:1;
          margin:0;
          color:#cbd5e1;
          font-size:.87rem;
          line-height:1.6;
        }
        .fgp-card:hover{
          transform:translateY(-4px);
          border:2px solid var(--brand);
          background:#0e3052;
        }

        @media (max-width:768px){
          .fgp-sub{max-width:none;}
          .fgp-track{
            height:auto;
            padding-bottom:1rem;
          }
        }
      `}</style>

      <div className="fgp-header">
        <h3 className="fgp-title">
          Cumplimiento y monitoreo, con privacidad por diseño
        </h3>
        <p className="fgp-sub">
          Mantén la trazabilidad fiscal sin exponer los RFCs de tus clientes.
          Todo se procesa con tokenización HMAC y controles pensados para equipos de riesgo.
        </p>
      </div>

      <div className="fgp-rail">
        <div
          className={`fgp-track ${isDragging ? "fgp-track--dragging" : ""}`}
          ref={trackRef}
          onMouseEnter={handleMouseEnter}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          onMouseDown={handleMouseDown}
          onMouseUp={endDrag}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          {loopData.map((it, idx) => (
            <FeatureCard
              key={`${it.title}-${idx}`}
              title={it.title}
              desc={it.desc}
              icon={it.icon}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
