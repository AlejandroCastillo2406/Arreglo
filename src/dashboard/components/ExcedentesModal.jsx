// src/components/ExcedentesModal.jsx
import React, { useEffect, useMemo, useState } from "react";
import config from "../utils/config";
import "../styles/conciliationDrawer.css";

const {
  VITE_APP_BACKEND,
  VITE_VER_EXCEDENTES,
  VITE_CREAR_ORDEN_EXCEDENTES,
} = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

function getBearerToken() {
  return (
    localStorage.getItem("axfiis_access_token") ||
    localStorage.getItem("token") ||
    null
  );
}

export default function ExcedentesModal({ open, onClose }) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState([]);
  const [precioUnitario, setPrecioUnitario] = useState(0);
  const [totalDisponibles, setTotalDisponibles] = useState(0);
  const [totalSiTodos, setTotalSiTodos] = useState(0);
  const [selected, setSelected] = useState(new Set());
  const [err, setErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    let alive = true;

    async function load() {
      setLoading(true);
      setErr("");
      setMsg("");
      setSelected(new Set());

      try {
        const token = getBearerToken();
        if (!token) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");

        const url = joinUrl(VITE_APP_BACKEND, VITE_VER_EXCEDENTES);
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(`HTTP ${res.status} ${txt || ""}`);
        }

        const data = await res.json();
        if (!alive) return;

        const excedentes = Array.isArray(data?.excedentes) ? data.excedentes : [];
        setItems(excedentes);
        setTotalDisponibles(data?.total_disponibles ?? excedentes.length);
        setPrecioUnitario(data?.precio_unitario ?? 0);

        // OJO: aquí tenías un typo (data?.precioUnitario). Lo corregí.
        setTotalSiTodos(
          (data?.precio_unitario ?? 0) * (excedentes.length || 0)
        );

        const s = new Set(excedentes.filter((e) => !e.pagado).map((e) => e.rfc));
        setSelected(s);
      } catch (e) {
        if (!alive) return;
        setErr(e.message || "Error al cargar excedentes");
      } finally {
        if (alive) setLoading(false);
      }
    }

    load();
    return () => {
      alive = false;
    };
  }, [open]);

  const unpaidItems = useMemo(() => items.filter((i) => !i.pagado), [items]);

  const selectedCount = useMemo(
    () => unpaidItems.filter((i) => selected.has(i.rfc)).length,
    [unpaidItems, selected]
  );

  const totalPagar = useMemo(
    () => selectedCount * (precioUnitario || 0),
    [selectedCount, precioUnitario]
  );

  function toggleOne(rfc) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(rfc)) next.delete(rfc);
      else next.add(rfc);
      return next;
    });
  }

  function toggleAll() {
    const allUnpaidRfcs = unpaidItems.map((i) => i.rfc);
    const allSelected = allUnpaidRfcs.every((r) => selected.has(r));
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(allUnpaidRfcs));
  }

  async function handlePagar() {
    if (!selectedCount) {
      setMsg("No hay RFCs seleccionados para pagar.");
      return;
    }

    try {
      setCreating(true);
      setMsg("");
      setErr("");

      const token = getBearerToken();
      if (!token) throw new Error("No hay sesión activa. Inicia sesión de nuevo.");

      const rfcs = unpaidItems
        .filter((i) => selected.has(i.rfc))
        .map((i) => i.rfc);

      const url = joinUrl(VITE_APP_BACKEND, VITE_CREAR_ORDEN_EXCEDENTES);
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ rfcs }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} ${txt || ""}`);
      }

      const data = await res.json();
      const checkoutUrl = data?.stripe_checkout_url;

      if (checkoutUrl) {
        window.location.href = checkoutUrl;
        return;
      }

      setMsg(
        "La orden se creó correctamente, pero no se recibió la URL de Stripe (stripe_checkout_url)."
      );
    } catch (e) {
      setErr(e.message || "Error al crear la orden de pago.");
    } finally {
      setCreating(false);
    }
  }

  if (!open) return null;

  return (
    <div className="ax-exc-backdrop">
      <div className="ax-exc-modal">
        <div className="ax-exc-head">
          <div>
            <div className="ax-exc-title">Pagar excedentes</div>
            <div className="ax-exc-sub">
              RFCs que exceden tu plan actual y pueden pagarse de forma adicional.
            </div>
          </div>
          <button className="ax-drawer-close" onClick={onClose} aria-label="Cerrar">
            ✕
          </button>
        </div>

        <div className="ax-grid ax-grid--three" style={{ marginBottom: 16 }}>
          <div className="ax-card ax-kpi">
            <div className="ax-kpi-label">Excedentes disponibles</div>
            <div className="ax-kpi-value">{totalDisponibles}</div>
          </div>
          <div className="ax-card ax-kpi">
            <div className="ax-kpi-label">Precio unitario</div>
            <div className="ax-kpi-value">${precioUnitario}</div>
          </div>
          <div className="ax-card ax-kpi">
            <div className="ax-kpi-label">Si pagas todos</div>
            <div className="ax-kpi-value">
              ${totalSiTodos ?? totalDisponibles * (precioUnitario || 0)}
            </div>
          </div>
        </div>

        <div className="ax-card" style={{ marginBottom: 12 }}>
          <div className="ax-card-header">
            <h3 className="ax-card-title">Selecciona los RFCs a pagar</h3>
            <button
              className="ax-btn ax-btn--ghost"
              type="button"
              onClick={toggleAll}
              disabled={loading || !unpaidItems.length}
            >
              Seleccionar todos
            </button>
          </div>

          <div className="ax-table-wrap" style={{ maxHeight: 250, overflowY: "scroll" }}>
            <table className="ax-table ax-table--compact">
              <thead>
                <tr>
                  <th>RFC</th>
                  <th>Orden</th>
                  <th>Pagado</th>
                  <th>Seleccionar</th>
                </tr>
              </thead>
              <tbody>
                {loading && (
                  <tr>
                    <td colSpan={5}>Cargando excedentes…</td>
                  </tr>
                )}

                {!loading && items.length === 0 && (
                  <tr>
                    <td colSpan={5}>No hay excedentes disponibles.</td>
                  </tr>
                )}

                {!loading &&
                  items.map((item) => {
                    const isSelected = selected.has(item.rfc);
                    return (
                      <tr key={item.rfc}>
                        <td>{item.rfc}</td>
                        <td>{item.orden}</td>
                        <td>
                          {item.pagado ? (
                            <span className="ax-badge ax-badge--success">Pagado</span>
                          ) : (
                            <span className="ax-badge ax-badge--warn">Pendiente</span>
                          )}
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            disabled={item.pagado}
                            checked={item.pagado ? false : isSelected}
                            onChange={() => toggleOne(item.rfc)}
                          />
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="ax-exc-footer">
          <div>
            <div className="ax-meta">
              Seleccionados: <strong>{selectedCount}</strong> de{" "}
              <strong>{unpaidItems.length}</strong> excedentes no pagados.
            </div>
            <div className="ax-meta">
              Total a pagar: <strong>${totalPagar.toLocaleString()}</strong>
            </div>

            {err && (
              <div className="ax-error" style={{ marginTop: 4 }}>
                {err}
              </div>
            )}
            {msg && (
              <div className="ax-meta" style={{ marginTop: 4 }}>
                {msg}
              </div>
            )}
          </div>

          <div className="ax-exc-actions" style={{ marginTop: 0 }}>
            <button
              className="ax-btn ax-btn--ghost ax-btn--concil ax-btn-dr"
              onClick={onClose}
              disabled={creating}
            >
              Cancelar
            </button>
            <button
              className="ax-btn ax-btn--primary ax-btn-concil"
              onClick={handlePagar}
              disabled={!selectedCount || creating}
            >
              {creating ? "Creando orden…" : "Pagar seleccionados"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
