import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import ReactDOM from "react-dom";

function normalizeOptions(options = []) {
  return options.map((opt) =>
    typeof opt === "string"
      ? { value: opt, label: opt }
      : { value: opt.value, label: opt.label ?? opt.value }
  );
}

export default function SmartSelect({
  value,
  onChange,
  options = [],
  placeholder = "Selecciona…",
  searchable,
  allowSearch,
  allowCreate = false,
  onCreate,
  size = "md",
  className = "",
  disabled = false,
  forceDown = false,
}) {
  const triggerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null); // {top,left,width,placement}
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);

  const normalized = useMemo(() => normalizeOptions(options), [options]);
  const selected = normalized.find((o) => o.value === value) || null;

  const isSearchable = allowSearch != null ? allowSearch : searchable ?? true;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return normalized;
    return normalized.filter((o) => o.label.toLowerCase().includes(q));
  }, [normalized, search]);

  const canCreate =
    allowCreate &&
    typeof onCreate === "function" &&
    search.trim().length > 0 &&
    !normalized.some(
      (o) => o.label.toLowerCase() === search.trim().toLowerCase()
    );

  // ---- posicionamiento del dropdown ----
  useLayoutEffect(() => {
    if (!open) return;

    function updatePosition() {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();

      // Estimar altura real del menú 
      const visibleOptions = Math.min(
        (filtered.length || normalized.length || 1),
        6
      );
      const ITEM_H = 30;         // alto aprox por opción
      const SEARCH_H = isSearchable ? 30 : 0;
      const CREATE_H = canCreate ? 32 : 0;
      const PADDING_H = 20;      // padding interno

      const menuHeightGuess =
        PADDING_H + SEARCH_H + visibleOptions * ITEM_H + CREATE_H;

      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;

      let placement = "bottom";
      let top = rect.bottom + 4;

      if (!forceDown) {
        if (spaceBelow < menuHeightGuess && spaceAbove > spaceBelow) {
          placement = "top";
          top = Math.max(8, rect.top - menuHeightGuess - 6);
        }
      }

      setCoords({
        top,
        left: rect.left,
        width: rect.width,
        placement,
      });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, filtered.length, canCreate, forceDown, isSearchable, normalized.length]);

  useEffect(() => {
    if (!open) return;

    function handleClick(e) {
      if (!triggerRef.current) return;
      if (triggerRef.current.contains(e.target)) return;
      if (e.target.closest(".ss-menu")) return;
      setOpen(false);
    }

    function handleKey(e) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("click", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("click", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const handleSelect = (val) => {
    if (!onChange) return;
    onChange(val);
    setOpen(false);
    setSearch("");
  };

  async function handleCreateClick() {
    if (!canCreate || creating || !onCreate) return;
    try {
      setCreating(true);
      const label = search.trim();
      const createdValue = await onCreate(label);
      if (createdValue != null && onChange) {
        onChange(createdValue);
      }
      setOpen(false);
      setSearch("");
    } catch (e) {
      console.error(e);
      alert("No se pudo crear el grupo.");
    } finally {
      setCreating(false);
    }
  }

  const caret = open ? "▴" : "▾";

  const triggerClasses = [
    "ss-trigger",
    size === "sm" ? "ss-trigger--sm" : "ss-trigger--md",
    disabled ? "is-disabled" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const menu =
    open && coords
      ? ReactDOM.createPortal(
          <div
            className={
              "ss-menu " +
              (coords.placement === "top" ? "ss-menu--up" : "ss-menu--down")
            }
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              zIndex: 1000,
            }}
          >
            {isSearchable && (
              <input
                className="ax-input ax-input--sm ss-search"
                placeholder="Buscar o añadir…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canCreate) {
                    e.preventDefault();
                    handleCreateClick();
                  }
                }}
              />
            )}

            <div className="ss-list">
              {filtered.map((opt) => (
                <button
                  key={opt.value ?? opt.label}
                  type="button"
                  className={
                    "ss-item" + (opt.value === value ? " is-active" : "")
                  }
                  onClick={() => handleSelect(opt.value)}
                >
                  <span>{opt.label}</span>
                </button>
              ))}

              {canCreate && (
                <button
                  type="button"
                  className="ss-item ss-item--create"
                  onClick={handleCreateClick}
                  disabled={creating}
                >
                  {creating ? "Creando…" : `+ Crear “${search.trim()}”`}
                </button>
              )}

              {filtered.length === 0 && !canCreate && (
                <div className="ss-empty">Sin resultados.</div>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className={triggerClasses}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          setOpen((o) => !o);
        }}
      >
        <span className="ss-label">
          {selected ? selected.label : placeholder}
        </span>
        <span className="ss-caret" aria-hidden>
          {caret}
        </span>
      </button>
      {menu}

      <style>{`
        .ss-trigger{
          border-radius:999px;
          border:1px solid rgba(148,163,184,.6);
          background:rgba(15,23,42,.02);
          display:inline-flex;
          align-items:center;
          justify-content:space-between;
          gap:.4rem;
          font-size:.8rem;
          color:#0f172a;
          padding-inline:.9rem;
          transition:background .18s ease, box-shadow .18s ease, border-color .18s ease, transform .12s ease;
          box-shadow:0 1px 2px rgba(15,23,42,.08);
          cursor:pointer;
          min-width:150px;
        }
        .ss-trigger--sm{height:32px;padding-block:.15rem;}
        .ss-trigger--md{height:36px;padding-block:.2rem;}
        .ss-trigger:hover{
          background:rgba(255,255,255,.95);
          border-color:#7fbf3a;
          box-shadow:0 10px 25px rgba(15,23,42,.12);
          transform:translateY(-0.5px);
        }
        .ss-trigger:focus-visible{
          outline:2px solid #7fbf3a;
          outline-offset:2px;
        }
        .ss-trigger.is-disabled{
          opacity:.6;
          cursor:not-allowed;
          box-shadow:none;
        }
        .ss-label{
          flex:1;
          text-align:left;
          white-space:nowrap;
          overflow:hidden;
          text-overflow:ellipsis;
        }
        .ss-caret{
          font-size:.65rem;
          opacity:.8;
        }
        .ss-menu{
          background:#020617;
          border-radius:1rem;
          border:1px solid rgba(148,163,184,.4);
          padding:.45rem;
          box-shadow:0 16px 40px rgba(15,23,42,.55);
        }
        .ss-menu--down{ transform-origin:top center; }
        .ss-menu--up{ transform-origin:bottom center; }

        .ss-search{
          margin-bottom:.25rem;
          font-size:.72rem;
          padding:.18rem .45rem;
          height:26px;
          background:rgba(15,23,42,.75);
          border-color:rgba(148,163,184,.5);
          color:#e5e7eb;
              max-width: 95%;
        }
        .ss-search::placeholder{
          color:rgba(148,163,184,.8);
        }
        .ss-list{
          max-height:180px;
          overflow-y:auto;
          padding:.15rem 0;
          scrollbar-width:none;
        }
        .ss-list::-webkit-scrollbar{display:none;}

        .ss-item{
          width:100%;
          border:0;
          background:transparent;
          color:#e5e7eb;
          text-align:left;
          font-size:.8rem;
          padding:.33rem .6rem;
          border-radius:.55rem;
          display:flex;
          align-items:center;
          cursor:pointer;
        }
        .ss-item:hover{
          background:rgba(148,163,184,.22);
        }
        .ss-item.is-active{
          background:#022c22;
          color:#bbf7d0;
          font-weight:600;
        }
        .ss-item--create{
          border-top:1px solid rgba(148,163,184,.35);
          margin-top:.25rem;
          padding-top:.45rem;
          color:#4ade80;
          font-weight:500;
        }
        .ss-empty{
          font-size:.75rem;
          color:rgba(148,163,184,.9);
          padding:.35rem .6rem;
        }
      `}</style>
    </>
  );
}
