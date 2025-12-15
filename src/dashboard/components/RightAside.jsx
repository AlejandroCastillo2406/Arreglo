/** -------------------- Aside derecho reutilizable -------------------- */
export default function RightAside() {
  return (
    <>
      <div className="ax-card">
        <h3 className="ax-card-title">Preguntas frecuentes</h3>
        <ul className="ax-list">
          <li><button className="ax-list-item">¿Qué significa “Definitivo”?</button></li>
          <li><button className="ax-list-item">¿Cuándo se actualizan las listas del SAT?</button></li>
          <li><button className="ax-list-item">¿Qué hago si tengo coincidencias?</button></li>
        </ul>
      </div>

      <div className="ax-card">
        <h3 className="ax-card-title">Información fiscal</h3>
        <div className="ax-kv">
          <div className="ax-kv-row">
            <span className="ax-k">Última versión SAT:</span>
            <span className="ax-v">2025.10.11</span>
          </div>
          <div className="ax-kv-row">
            <span className="ax-k">Próxima revisión:</span>
            <span className="ax-v">15 Oct 2025</span>
          </div>
        </div>
        <button className="ax-btn ax-btn--ghost">Ver historial SAT</button>
      </div>
    </>
  );
}