import React from "react";

/** Paginação simple y reutilizable */
export default function Pagination({ page, totalPages, onChange }) {
  if (!totalPages || totalPages <= 1) return null;

  const prev = () => page > 1 && onChange(page - 1);
  const next = () => page < totalPages && onChange(page + 1);

  const items = [];
  const max = Math.min(totalPages, 7);
  let start = Math.max(1, page - 3);
  let end = Math.min(totalPages, start + max - 1);
  start = Math.max(1, end - max + 1);
  for (let p = start; p <= end; p++) items.push(p);

  return (
    <div className="ax-pagination">
      <button className="ax-page-btn" onClick={prev} disabled={page === 1}>
        ← Anterior
      </button>

      {start > 1 && (
        <>
          <button className="ax-page-btn" onClick={() => onChange(1)}>1</button>
          {start > 2 && <span className="ax-page-ellipsis">…</span>}
        </>
      )}

      {items.map((p) => (
        <button
          key={p}
          className={`ax-page-btn ${p === page ? "is-active" : ""}`}
          onClick={() => onChange(p)}
          disabled={p === page}
        >
          {p}
        </button>
      ))}

      {end < totalPages && (
        <>
          {end < totalPages - 1 && <span className="ax-page-ellipsis">…</span>}
          <button className="ax-page-btn" onClick={() => onChange(totalPages)}>{totalPages}</button>
        </>
      )}

      <button className="ax-page-btn" onClick={next} disabled={page === totalPages}>
        Siguiente →
      </button>
    </div>
  );
}
