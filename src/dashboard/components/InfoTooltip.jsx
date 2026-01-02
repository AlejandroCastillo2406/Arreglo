import React, { useEffect, useMemo, useRef, useState } from "react";
import "../styles/info-tooltip.css";

/**
 * InfoTooltip (reutilizable)
 *
 * Props:
 * - content: string | JSX   (contenido del tooltip)
 * - label?: string          (aria-label)
 * - placement?: "top" | "bottom" | "left" | "right"
 * - maxWidth?: number
 * - children?: ReactNode    (si lo pasas, el tooltip se ancla a ese contenido)
 *
 * Si NO pasas children, renderiza un icono "?".
 */
export default function InfoTooltip({
  content,
  label = "Más información",
  placement = "top",
  maxWidth = 320,
  children,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const placementClass = useMemo(() => {
    switch (placement) {
      case "bottom":
        return "it--bottom";
      case "left":
        return "it--left";
      case "right":
        return "it--right";
      default:
        return "it--top";
    }
  }, [placement]);

  // cerrar al click afuera / ESC
  useEffect(() => {
    if (!open) return;

    const onDown = (e) => {
      if (!wrapRef.current) return;
      if (!wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span
      className="it-wrap"
      ref={wrapRef}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className={children ? "it-anchor it-anchor--custom" : "it-anchor"}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        {children ? children : <span className="it-qmark">?</span>}
      </button>

      {open ? (
        <span
          role="tooltip"
          className={`it-pop ${placementClass}`}
          style={{ maxWidth }}
        >
          <span className="it-pop-inner">{content}</span>
          <span className="it-arrow" />
        </span>
      ) : null}
    </span>
  );
}
