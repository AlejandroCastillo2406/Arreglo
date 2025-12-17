import React, { useEffect, useMemo, useState } from "react";
import "../styles/plans.css";
import { useAppData } from "../context/AppDataContext";

function moneyMXN(n) {
  const num = Number(n ?? 0);
  return num.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
}

function fmtDate(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString("es-MX", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function PricingPlans() {
  const {
    // planes
    plans,
    plansLoading,
    plansError,
    plansLoaded,
    loadPlans,

    // mi plan
    myPlan,
    myPlanLoading,
    myPlanError,
    myPlanLoaded,
    loadMyPlan,
  } = useAppData();

  const [msg, setMsg] = useState("");

  // ✅ carga una sola vez (cacheado en context)
  useEffect(() => {
    // planes públicos
    if (!plansLoaded && !plansLoading) loadPlans();

    // mi plan (requiere api key; el context internamente regresa null si no hay)
    if (!myPlanLoaded && !myPlanLoading) loadMyPlan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const err = plansError || myPlanError || "";

  const myPlanId = myPlan?.id ?? null;

  const sortedPlans = useMemo(() => {
    const arr = Array.isArray(plans) ? [...plans] : [];
    arr.sort((a, b) => {
      const aa = a?.activo ? 0 : 1;
      const bb = b?.activo ? 0 : 1;
      if (aa !== bb) return aa - bb;
      return Number(a?.precio ?? 0) - Number(b?.precio ?? 0);
    });
    return arr;
  }, [plans]);

  async function handleCancelPlan() {
    setMsg("");
    setMsg("Cancelación pendiente: conecta el endpoint de cancelación cuando esté listo.");
  }

  async function handleUpgradePlan(plan) {
    setMsg("");
    setMsg(`Actualización pendiente: conecta el endpoint para cambiar al plan "${plan?.nombre}".`);
  }

  const myPlanSummary = useMemo(() => {
    if (!myPlan) return null;
    return [
      { k: "Precio", v: moneyMXN(myPlan.precio) + " / mes" },
      { k: "Usuarios", v: myPlan.limite_usuarios ?? "—" },
      { k: "Proveedores", v: myPlan.limite_proveedores ?? "—" },
      { k: "Conciliación automática", v: myPlan.conciliacion_automatica ? "Incluida" : "No incluida" },
      { k: "Inicio", v: fmtDate(myPlan.fecha_inicio_plan) },
      { k: "Fin", v: fmtDate(myPlan.fecha_fin_plan) },
    ];
  }, [myPlan]);

  return (
    <section className="pp-wrap pp-wrap--dash">
      {/* HEADER */}
      <header className="pp-header pp-header--dash">
        <div className="pp-kicker">Tu suscripción</div>
        <h2 className="pp-title">Plan</h2>
        <p className="pp-sub">
          Administra tu plan actual y cambia de nivel cuando tu operación crezca.
        </p>
      </header>

      {/* ALERTS */}
      {!!err && <div className="pp-alert pp-alert--err">{err}</div>}
      {!!msg && <div className="pp-alert pp-alert--ok">{msg}</div>}

      {/* MI PLAN */}
      <section className="pp-myplan">
        <div className="pp-myplan-card">
          <div className="pp-myplan-top">
            <div>
              <div className="pp-myplan-label">Plan actual</div>
              <div className="pp-myplan-name">
                {myPlanLoading ? "Cargando…" : myPlan?.nombre || "—"}
              </div>
              <div className="pp-myplan-desc">
                {myPlanLoading ? " " : myPlan?.descripcion || " "}
              </div>
            </div>

            <div className="pp-myplan-price">
              {myPlanLoading ? "—" : moneyMXN(myPlan?.precio)}
              <span>/mes</span>
            </div>
          </div>

          <div className="pp-myplan-grid">
            {(myPlanSummary || []).map((it) => (
              <div key={it.k} className="pp-kv">
                <div className="pp-k">{it.k}</div>
                <div className="pp-v">{it.v}</div>
              </div>
            ))}
          </div>

          <div className="pp-myplan-actions">
            <button
              className="pp-btn pp-btn--ghost"
              type="button"
              disabled={!myPlanId || myPlanLoading}
              onClick={handleCancelPlan}
            >
              Cancelar plan
            </button>

            <div className="pp-note">
              *Próximamente: historial de pagos y auto-renovación.
            </div>
          </div>
        </div>
      </section>

      {/* PLANES DISPONIBLES */}
      <section className="dp-wrap">
        <div className="dp-section-head">
          <div>
            <h3>Planes disponibles</h3>
            <p>Cambia de plan cuando lo necesites. Se aplicará en tu siguiente ciclo.</p>
          </div>

          {/* opcional: refresh manual */}
          <button
            type="button"
            className="pp-btn pp-btn--ghost"
            style={{ height: 40 }}
            onClick={async () => {
              setMsg("");
              // fuerza recarga en context
              await loadPlans({ force: true });
              await loadMyPlan({ force: true });
              setMsg("Planes actualizados.");
            }}
            disabled={plansLoading || myPlanLoading}
          >
            {plansLoading || myPlanLoading ? "Actualizando…" : "Refrescar"}
          </button>
        </div>

        {plansLoading && (
          <div className="pp-alert" style={{ marginTop: 12 }}>
            Cargando planes…
          </div>
        )}

        {!plansLoading && sortedPlans.length === 0 && (
          <div className="pp-alert" style={{ marginTop: 12 }}>
            No hay planes disponibles.
          </div>
        )}

        <div className="dp-grid">
          {sortedPlans.map((plan) => {
            const isCurrent = myPlanId != null && plan?.id === myPlanId;
            const inactive = plan?.activo === false;

            return (
              <article
                key={plan.id}
                className={[
                  "dp-card",
                  isCurrent ? "is-current" : "",
                  inactive ? "is-inactive" : "",
                ].filter(Boolean).join(" ")}
              >
                <div className="dp-top">
                  <div>
                    <div className="dp-name">
                      {plan?.nombre || "—"}
                      {isCurrent && <span className="dp-pill dp-pill--green">Actual</span>}
                      {inactive && <span className="dp-pill dp-pill--muted">No disponible</span>}
                    </div>
                    <div className="dp-desc">{plan?.descripcion || " "}</div>
                  </div>

                  <div className="dp-price">
                    {moneyMXN(plan?.precio)} <span>/mes</span>
                  </div>
                </div>

                <div className="dp-metrics">
                  <div className="dp-metric">
                    <div className="dp-mk">Usuarios</div>
                    <div className="dp-mv">{plan?.limite_usuarios ?? "—"}</div>
                  </div>
                  <div className="dp-metric">
                    <div className="dp-mk">Proveedores</div>
                    <div className="dp-mv">{plan?.limite_proveedores ?? "—"}</div>
                  </div>
                  <div className="dp-metric">
                    <div className="dp-mk">Conciliación</div>
                    <div className="dp-mv">{plan?.conciliacion_automatica ? "Incluida" : "No"}</div>
                  </div>
                </div>

                <div className="dp-actions">
                  {isCurrent ? (
                    <button
                      className="dp-btn dp-btn--danger"
                      type="button"
                      onClick={handleCancelPlan}
                      disabled={myPlanLoading}
                    >
                      Cancelar plan
                    </button>
                  ) : (
                    <button
                      className="dp-btn dp-btn--primary"
                      type="button"
                      disabled={inactive || myPlanLoading}
                      onClick={() => handleUpgradePlan(plan)}
                    >
                      Actualizar plan
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}
