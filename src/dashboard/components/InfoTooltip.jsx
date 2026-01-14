// src/components/InfoTooltip.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../styles/info-tooltip.css";

export default function InfoTooltip({
  content,
  label = "Más información",
  placement = "top",
  maxWidth = 320,
  children,
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const wrapRef = useRef(null);
  
  // ✅ 1. Referencia para detectar si es interacción táctil
  const isTouch = useRef(false);

  const updatePosition = () => {
    if (!wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const scrollX = window.scrollX || window.pageXOffset;
    const scrollY = window.scrollY || window.pageYOffset;

    setCoords({
      top: rect.top + scrollY,
      left: rect.left + scrollX,
      width: rect.width,
      height: rect.height,
    });
  };

  // ✅ 2. Modificamos el MouseEnter
  const handleMouseEnter = () => {
    // Si la interacción viene de un toque, ignoramos el hover
    // para evitar que se abra y luego el click lo cierre inmediatamente.
    if (isTouch.current) return;
    
    updatePosition();
    setOpen(true);
  };

  const handleMouseLeave = () => {
     // Opcional: Si quieres que en móvil no se cierre al quitar el dedo
     // pero usualmente está bien dejarlo así o manejarlo con click fuera.
     if (isTouch.current) return; 
     setOpen(false);
  };

  const handleClick = () => {
    // En click siempre recalculamos si vamos a abrir
    if (!open) {
        updatePosition();
    }
    // Toggle simple
    setOpen((v) => !v);
  };

  // ✅ 3. Handler para detectar inicio de toque
  const handleTouchStart = () => {
    isTouch.current = true;
  };

  const placementClass = useMemo(() => {
    switch (placement) {
      case "bottom": return "it--bottom";
      case "left":   return "it--left";
      case "right":  return "it--right";
      default:       return "it--top";
    }
  }, [placement]);

  useEffect(() => {
    if (!open) return;

    const handleResize = () => updatePosition();
    
    // Agregamos listener para cerrar al hacer scroll (ayuda al UX móvil)
    const handleScroll = () => {
       // Opcional: cerrar al hacer scroll para evitar que el tooltip flote solo
       // setOpen(false); 
       updatePosition(); // O recalcular posición
    };

    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    // Click outside para cerrar en móvil
    const onClickOutside = (e) => {
        // Si el click no fue en el wrapper (el botón de ?), cerramos
        if (wrapRef.current && !wrapRef.current.contains(e.target)) {
            setOpen(false);
        }
    }

    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll); // Para que se mueva con el scroll
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("touchstart", onClickOutside);

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("touchstart", onClickOutside);
    };
  }, [open]);

  return (
    <>
      <span
        className="it-wrap"
        ref={wrapRef}
        /* ✅ Agregamos el listener de touch */
        onTouchStart={handleTouchStart}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <button
          type="button"
          className={children ? "it-anchor it-anchor--custom" : "it-anchor"}
          aria-label={label}
          onClick={handleClick}
        >
          {children ? children : <span className="it-qmark">?</span>}
        </button>
      </span>

      {open && createPortal(
        <div 
          className="it-portal-container"
          style={{ 
            position: 'absolute', 
            top: coords.top, 
            left: coords.left, 
            width: coords.width, 
            height: coords.height,
            pointerEvents: 'none'
          }}
        >
           <span
             role="tooltip"
             className={`it-pop ${placementClass}`}
             style={{ maxWidth }}
           >
             <span className="it-pop-inner">{content}</span>
             <span className="it-arrow" />
           </span>
        </div>,
        document.body
      )}
    </>
  );
}