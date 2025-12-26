import { useEffect, useRef } from "react";

/**
 * Modal de confirmación
 *
 * Props:
 * - open: boolean
 * - tone: "danger" | "default" (por defecto: "default")
 * - title: string
 * - description?: string (puede ser JSX)
 * - confirmText?: string
 * - cancelText?: string
 * - loading?: boolean
 * - disabled?: boolean
 * - onConfirm: () => void | Promise<void>
 * - onClose: () => void
 */
export default function ConfirmModal({
  open,
  tone = "default",
  title,
  description,
  confirmText = "Confirmar",
  cancelText = "Cancelar",
  loading = false,
  disabled = false,
  onConfirm,
  onClose,
}) {
  const dialogRef = useRef(null);
  const confirmBtnRef = useRef(null);

  // Escape para cerrar + prevenir scroll de fondo
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };

    window.addEventListener("keydown", onKeyDown);

    // foco “inteligente”
    setTimeout(() => confirmBtnRef.current?.focus(), 0);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const isDanger = tone === "danger";

  return (
    <div className={`ax-modal ax-modal--open`} aria-modal="true" role="dialog">
      <div className="ax-modal-backdrop" onClick={loading ? undefined : onClose} />

      <div
        ref={dialogRef}
        className="ax-modal-dialog"
        style={{ maxWidth: 520 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ax-modal-head" style={{ alignItems: "center" }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            {/* Icono premium */}
            <div
              aria-hidden
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                display: "grid",
                placeItems: "center",
                background: isDanger ? "rgba(239,68,68,.10)" : "rgba(59,130,246,.10)",
                color: isDanger ? "#ef4444" : "#3b82f6",
              }}
            >
              {isDanger ? (
                // warning
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 9v5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M12 17h.01"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M10.3 4.3 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0Z"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : (
                // info
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <path
                    d="M12 10v6"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M12 8h.01"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>

            <div>
              <div className="ax-modal-title" style={{ lineHeight: 1.15 }}>
                {title}
              </div>
              {description ? (
                <div style={{ marginTop: 6, color: "var(--muted)", fontSize: 13, lineHeight: 1.4 }}>
                  {description}
                </div>
              ) : null}
            </div>
          </div>

          <button
            className="ax-modal-close"
            onClick={loading ? undefined : onClose}
            aria-label="Cerrar"
            type="button"
          >
            ×
          </button>
        </div>

        <div className="ax-modal-foot" style={{ gap: 10 }}>
          <button
            className="ax-btn ax-btn--ghost"
            onClick={onClose}
            disabled={loading}
            style={{ width: "auto" }}
            type="button"
          >
            {cancelText}
          </button>

          <button
            ref={confirmBtnRef}
            className={`ax-btn ${isDanger ? "ax-btn--danger" : "ax-btn--primary"}`}
            onClick={onConfirm}
            disabled={loading || disabled}
            style={{ width: "auto", minWidth: 140 }}
            type="button"
          >
            {loading ? "Procesando..." : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
