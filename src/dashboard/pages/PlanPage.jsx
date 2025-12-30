// axfiis-front/src/dashboard/pages/PlanPage.jsx
import React, { useEffect, useMemo, useState } from "react";
import "../styles/plans.css";
import { useAppData } from "../context/AppDataContext";
import FullPageLoader from "../components/Loader";

// ✅ AUTH + CONFIG (ajusta ruta si tu AuthContext está en otro lado)
import { useAuth } from "../context/AuthContext";
import config from "../utils/config";

const { VITE_APP_BACKEND } = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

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
    });
  } catch {
    return iso;
  }
}

function fmtDateTime(iso) {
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

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function norm(s) {
  return String(s ?? "").toLowerCase().trim();
}

function pickPlanByName(plans, needles) {
  const arr = Array.isArray(plans) ? plans : [];
  const found = arr.find((p) => needles.some((n) => norm(p?.nombre).includes(n)));
  return found || null;
}

/** ✅ Parser robusto para fechas tipo:
 * - "2026-01-28T00:00:00"
 * - "2026-01-28 00:00:00"
 * - "2026-01-28"
 */
function toDateSafe(iso) {
  if (!iso) return null;
  const raw = String(iso).trim();

  // "YYYY-MM-DD HH:mm:ss" -> "YYYY-MM-DDTHH:mm:ss"
  const fixed = raw.includes(" ") && !raw.includes("T") ? raw.replace(" ", "T") : raw;

  let d = new Date(fixed);
  if (!Number.isNaN(d.getTime())) return d;

  // fallback: asumir UTC si venía sin zona
  d = new Date(fixed + "Z");
  if (!Number.isNaN(d.getTime())) return d;

  return null;
}

function cycleMeta({ startISO, endISO }) {
  const end = toDateSafe(endISO);
  if (!end) return null;

  const now = new Date();

  let start = toDateSafe(startISO);
  if (!start) start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);

  const totalMs = Math.max(1, end.getTime() - start.getTime());
  const elapsedMs = clamp(now.getTime() - start.getTime(), 0, totalMs);
  const pct = clamp((elapsedMs / totalMs) * 100, 0, 100);

  const msLeft = end.getTime() - now.getTime();
  const daysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));

  const status = msLeft <= 0 ? "Vencido" : daysLeft <= 3 ? "Por vencer" : "Activo";

  // ✅ para que SIEMPRE se vea la barra aunque vaya iniciando
  const pctVisual = status === "Vencido" ? 100 : Math.max(3, Math.round(pct));

  return {
    start,
    end,
    pct,
    pctVisual,
    daysLeft: msLeft <= 0 ? 0 : daysLeft,
    status,
  };
}

export default function PlanPage() {
  const {
    plans,
    plansLoading,
    plansError,
    plansLoaded,
    loadPlans,

    myPlan,
    myPlanLoading,
    myPlanError,
    myPlanLoaded,
    loadMyPlan,
  } = useAppData();

  // ✅ token para Stripe checkout
  const { accessToken } = useAuth();

  const [msg, setMsg] = useState("");
  const [checkoutLoading, setCheckoutLoading] = useState(false);

  useEffect(() => {
    if (!plansLoaded && !plansLoading) loadPlans();
    if (!myPlanLoaded && !myPlanLoading) loadMyPlan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ✅ bloquear scroll cuando checkoutLoading (como en tu Hero)
  useEffect(() => {
    if (!checkoutLoading) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [checkoutLoading]);

  const err = plansError || myPlanError || "";
 const myPlanId = myPlan?.id ?? null;

// ✅ si el backend manda plan_id (ej: 5 = Free), úsalo como fuente principal
const myPlanPlanId = myPlan?.plan_id ?? myPlanId;

// ✅ ocultar “Cancelar plan” cuando sea Free (plan_id = 5)
const isFreePlan = Number(myPlanPlanId) === 5;


  const sortedPlans = useMemo(() => {
    const arr = Array.isArray(plans) ? [...plans] : [];
    arr.sort((a, b) => {
      const aa = a?.activo === false ? 1 : 0;
      const bb = b?.activo === false ? 1 : 0;
      if (aa !== bb) return aa - bb;
      return Number(a?.precio ?? 0) - Number(b?.precio ?? 0);
    });
    return arr;
  }, [plans]);

  // ✅ Resalta Pro (si existe) como popular
  const popularPlanId = useMemo(() => {
    const pro = pickPlanByName(sortedPlans, ["pro"]);
    if (pro?.id) return pro.id;
    const flagged = sortedPlans.find((p) => p?.popular === true);
    return flagged?.id ?? null;
  }, [sortedPlans]);

  // ✅ columna activa: mi plan si existe, si no pro, si no primero
  const activeCompareId = useMemo(() => {
    if (myPlanId) return myPlanId;
    if (popularPlanId) return popularPlanId;
    return sortedPlans?.[0]?.id ?? null;
  }, [myPlanId, popularPlanId, sortedPlans]);

  async function handleCancelPlan() {
    setMsg("");
    setMsg("Cancelación pendiente: conecta el endpoint de cancelación cuando esté listo.");
  }

  // ✅ STRIPE CHECKOUT: POST /api/v1/planes/{plan_id}/checkout
  async function goToStripeCheckout(planId) {
    setCheckoutLoading(true);
    setMsg("");

    try {
      if (!accessToken) {
        throw new Error("Sesión no válida. Inicia sesión nuevamente.");
      }

      const url = joinUrl(VITE_APP_BACKEND, `/api/v1/planes/${planId}/checkout`);
      
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({}),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(txt || `No se pudo crear checkout (HTTP ${res.status})`);
      }

      const data = await res.json().catch(() => ({}));
      const checkoutUrl = data?.checkout_url;

      if (!checkoutUrl) {
        throw new Error("El backend no devolvió checkout_url.");
      }

      // ✅ redirige a Stripe
      window.location.href = checkoutUrl;
    } catch (e) {
      setCheckoutLoading(false);
      setMsg(e?.message || "Error al crear la sesión de pago.");
    }
  }

  async function handleUpgradePlan(plan) {
    if (!plan?.id) return;
    await goToStripeCheckout(plan.id);
  }

  // ✅ TABLA: mostrar TODOS los planes (o limita a 6 si quieres)
  const comparePlans = useMemo(() => {
    return (Array.isArray(sortedPlans) ? sortedPlans : []).filter(Boolean).slice(0, 6);
  }, [sortedPlans]);

  // ✅ Filas dinámicas basadas en comparePlans
  const comparisonRows = useMemo(() => {
    const val = (p, key, fallback = "—") => {
      const v = p?.[key];
      return v === null || v === undefined || v === "" ? fallback : v;
    };

    const makeRow = (label, getter) => {
      const row = { label };
      for (const p of comparePlans) row[p.id] = getter(p);
      return row;
    };

    return [
      makeRow("Precio / mes", (p) => moneyMXN(p?.precio)),
      makeRow("Usuarios", (p) => val(p, "limite_usuarios")),
      makeRow("Proveedores", (p) => val(p, "limite_proveedores")),
      makeRow("Conciliación automática", (p) => !!p?.conciliacion_automatica),
      makeRow("API & Webhooks", (p) => val(p, "api_webhooks", false)),
      makeRow("Histórico fiscal", (p) => val(p, "historico_meses", "—")),
    ];
  }, [comparePlans]);

  const showCompare = comparePlans.length >= 2;

  const cycle = useMemo(() => {
    return cycleMeta({
      startISO: myPlan?.fecha_inicio_plan,
      endISO: myPlan?.fecha_fin_plan,
    });
  }, [myPlan?.fecha_inicio_plan, myPlan?.fecha_fin_plan]);

  const cycleRightText = useMemo(() => {
    if (!cycle) return "—";
    if (cycle.status === "Vencido") return `Venció el ${fmtDate(myPlan?.fecha_fin_plan)}`;
    return `Renueva el ${fmtDate(myPlan?.fecha_fin_plan)}`;
  }, [cycle, myPlan?.fecha_fin_plan]);

  const isInitialLoading =
    (plansLoading && !plansLoaded) || (myPlanLoading && !myPlanLoaded);

  return (
    <section className="pp-wrap pp-wrap--dash pp-premium">
      {isInitialLoading && <FullPageLoader text="Cargando información de planes…" />}

      {/* ✅ overlay cuando creando checkout Stripe */}
      {checkoutLoading && (
        <div className="ax-stripe-overlay" role="alert" aria-live="polite">
          <div className="ax-stripe-card">
            <div className="ax-spinner" />
            <div className="ax-stripe-title">Preparando tu pago…</div>
            <div className="ax-stripe-sub">
              Estamos creando tu sesión segura en Stripe. No cierres esta ventana.
            </div>
          </div>

          <style>{`
            .ax-stripe-overlay{
              position:fixed;
              inset:0;
              z-index:9999;
              background: rgba(15,23,42,.78);
              backdrop-filter: blur(10px);
              display:flex;
              align-items:center;
              justify-content:center;
              padding: 24px;
            }
            .ax-stripe-card{
              width:100%;
              max-width: 420px;
              border-radius: 18px;
              border: 1px solid rgba(148,163,184,.45);
              background: rgba(15,23,42,.96);
              box-shadow: 0 28px 90px rgba(0,0,0,.45);
              padding: 18px 18px 16px;
              text-align:center;
              color:#e5e7eb;
            }
            .ax-stripe-title{
              font-weight: 900;
              margin-top: 12px;
              font-size: 1.05rem;
            }
            .ax-stripe-sub{
              margin-top: 6px;
              font-size: .85rem;
              color:#9ca3af;
              line-height: 1.35;
            }
            .ax-spinner{
              width: 44px;
              height: 44px;
              border-radius: 999px;
              border: 4px solid rgba(148,163,184,.35);
              border-top-color: rgba(163,230,53,.95);
              margin: 0 auto;
              animation: axspin .9s linear infinite;
            }
            @keyframes axspin { to { transform: rotate(360deg); } }
          `}</style>
        </div>
      )}

      {/* HEADER */}
      <header
        className="pp-header pp-header--dash"
        style={{ display: "flex", justifyContent: "space-between" }}
      >
        <div>
          <h2 className="pp-title">Planes</h2>
          <p className="pp-sub">
            Administra tu plan actual y cambia de nivel cuando tu operación crezca.
          </p>
        </div>

        <div className="pp-top-actions">
          <button
            type="button"
            className="pp-btn pp-btn--ghost"
            onClick={async () => {
              setMsg("");
              await loadPlans({ force: true });
              await loadMyPlan({ force: true });
              setMsg("Planes actualizados.");
            }}
            disabled={plansLoading || myPlanLoading || checkoutLoading}
            title="Recargar"
          >
            ↻
          </button>
        </div>
      </header>

      {/* ALERTS */}
      {!!err && <div className="pp-alert pp-alert--err">{err}</div>}
      {!!msg && <div className="pp-alert pp-alert--ok">{msg}</div>}

      {/* MI PLAN - premium hero */}
      <section className="pp-myplan">
        <div className="pp-myhero">
          <div className="pp-myhero-top">
            <div className="pp-myhero-left">
              <div className="pp-myhero-badges">
                <span className="pp-pill pp-pill--green">
                  {myPlanLoading ? "Cargando…" : "Activo"}
                </span>
                {!!myPlanId && <span className="pp-pill">Plan actual</span>}
              </div>

              <div className="pp-myhero-name">
                {myPlanLoading ? "Cargando…" : myPlan?.nombre || "—"}
              </div>

              <div className="pp-myhero-desc">
                {myPlanLoading ? " " : myPlan?.descripcion || " "}
              </div>

              {!!cycle && (
                <div className="pp-cycle">
                  <div className="pp-cycle-row">
                    <div className="pp-cycle-left">
                      <div className="pp-cycle-title">Estado de ciclo</div>
                      <div className="pp-cycle-sub">
                        {cycle?.status || "—"}
                        {cycle && cycle.status !== "Vencido" ? (
                          <span className="pp-cycle-dot" aria-hidden />
                        ) : null}
                        {cycle && cycle.status !== "Vencido" ? (
                          <span className="pp-cycle-sub2">
                            {cycle.daysLeft} día{cycle.daysLeft === 1 ? "" : "s"} restantes
                          </span>
                        ) : (
                          <span className="pp-cycle-sub2">Requiere renovación</span>
                        )}
                      </div>
                    </div>

                    <div className="pp-cycle-right">
                      <div className="pp-cycle-rightTop">Facturación</div>
                      <div className="pp-cycle-rightVal">{cycleRightText}</div>
                    </div>
                  </div>

                  <div
                    className="pp-progress"
                    role="progressbar"
                    aria-valuenow={Math.round(cycle?.pct ?? 0)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="pp-progress-bar"
                      style={{ width: `${cycle?.pctVisual ?? 0}%` }}
                    />
                  </div>

                  <div className="pp-cycle-foot">
                    <span>
                      Inicio:{" "}
                      {myPlan?.fecha_inicio_plan ? fmtDate(myPlan?.fecha_inicio_plan) : "estimado"}
                    </span>
                    <span>Fin: {fmtDate(myPlan?.fecha_fin_plan)}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="pp-myhero-right">
              <div className="pp-myhero-price">
                {myPlanLoading ? "—" : moneyMXN(myPlan?.precio)}
                <span>/mes</span>
              </div>

              <div className="pp-myhero-actions">
                <button
                  className="pp-btn pp-btn--ghost"
                  type="button"
                  disabled={!myPlanId || myPlanLoading || checkoutLoading}
                  onClick={() => setMsg(`Plan activo hasta ${fmtDateTime(myPlan?.fecha_fin_plan)}.`)}
                >
                  Ver detalles
                </button>

               {!isFreePlan && (
  <button
    className="pp-btn pp-btn--danger"
    type="button"
    disabled={!myPlanPlanId || myPlanLoading || checkoutLoading}
    onClick={handleCancelPlan}
  >
    Cancelar plan
  </button>
)}

              </div>
            </div>
          </div>

          <div className="pp-myhero-grid">
            <div className="pp-kv">
              <div className="pp-k">Usuarios</div>
              <div className="pp-v">{myPlan?.limite_usuarios ?? "—"}</div>
            </div>
            <div className="pp-kv">
              <div className="pp-k">Proveedores</div>
              <div className="pp-v">{myPlan?.limite_proveedores ?? "—"}</div>
            </div>
            <div className="pp-kv">
              <div className="pp-k">Conciliación</div>
              <div className="pp-v">
                {myPlan?.conciliacion_automatica ? "Incluida" : "No incluida"}
              </div>
            </div>
            <div className="pp-kv">
              <div className="pp-k">Inicio</div>
              <div className="pp-v">{fmtDate(myPlan?.fecha_inicio_plan)}</div>
            </div>
            <div className="pp-kv">
              <div className="pp-k">Fin</div>
              <div className="pp-v">{fmtDate(myPlan?.fecha_fin_plan)}</div>
            </div>
          </div>
        </div>
      </section>

      {/* PLANES DISPONIBLES */}
      <section className="pp-section">
        <div className="pp-section-head">
          <div>
            <h3>Planes disponibles</h3>
            <p>Selecciona el plan para continuar a pago en Stripe.</p>
          </div>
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

        <div className="pp-plans">
          {sortedPlans.map((plan) => {
            const isCurrent = myPlanId != null && plan?.id === myPlanId;
            const inactive = plan?.activo === false;
            const isPopular = popularPlanId != null && plan?.id === popularPlanId;

            return (
              <article
                key={plan?.id}
                className={[
                  "pp-card",
                  isPopular ? "pp-card--popular" : "",
                  isCurrent ? "is-current" : "",
                  inactive ? "is-inactive" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <div className="pp-badges">
                  {isPopular && <div className="pp-badge">Más popular</div>}
                  {isCurrent && <div className="pp-badge pp-badge--green">Actual</div>}
                  {inactive && <div className="pp-badge pp-badge--muted">No disponible</div>}
                </div>

                <header className="pp-card-hd">
                  <div>
                    <h4>{plan?.nombre || "—"}</h4>
                    <p className="pp-tagline">{plan?.descripcion || " "}</p>
                  </div>

                  <div className="pp-price">
                    {moneyMXN(plan?.precio)}
                    <span>/mes</span>
                  </div>
                </header>

                <div className="pp-capacity-pill">
                  <span className="pp-capacity-number">
                    {plan?.limite_proveedores ?? "—"} proveedores
                  </span>
                  <span className="pp-capacity-label">Capacidad</span>
                </div>

                <ul className="pp-features">
                  <li>
                    <span className="pp-check">✓</span>
                    <span>
                      <b>{plan?.limite_usuarios ?? "—"}</b> usuarios
                    </span>
                  </li>
                  <li>
                    <span className="pp-check">✓</span>
                    <span>
                      Conciliación automática{" "}
                      <b>{plan?.conciliacion_automatica ? "incluida" : "no incluida"}</b>
                    </span>
                  </li>
                  <li>
                    <span className="pp-check">✓</span>
                    <span>
                      Estado: <b>{inactive ? "No disponible" : "Disponible"}</b>
                    </span>
                  </li>
                </ul>

                <div className="pp-card-foot">
                  {isCurrent ? (
                    <button
                      className="pp-cta"
                      type="button"
                      onClick={() =>
                        setMsg(`Este es tu plan actual. Vigencia: ${fmtDateTime(myPlan?.fecha_fin_plan)}.`)
                      }
                      disabled={myPlanLoading || checkoutLoading}
                      style={{ background: "var(--dark)", color: "#fff" }}
                    >
                      Plan actual
                    </button>
                  ) : (
                    <button
                      className={[
                        "pp-cta",
                        isPopular ? "pp-cta--primary" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      type="button"
                      disabled={inactive || myPlanLoading || checkoutLoading}
                      onClick={() => handleUpgradePlan(plan)}
                    >
                      {checkoutLoading ? "Preparando…" : "Elegir plan"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* COMPARATIVA */}
      {showCompare && (
        <section className="pp-compare">
          <header className="pp-compare-header">
            <h3>Comparativa de características</h3>
            <p>Detalle técnico para equipos de finanzas y desarrollo.</p>
          </header>

          <div className="pp-compare-card pp-compare-card--premium">
            <div className="pp-compare-scroll">
              <table className="pp-compare-table">
                <thead>
                  <tr>
                    <th scope="col">Característica</th>
                    {comparePlans.map((p) => (
                      <th
                        key={p?.id}
                        scope="col"
                        className={activeCompareId === p?.id ? "is-active" : ""}
                      >
                        {p?.nombre || "—"}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows.map((row) => (
                    <tr key={row.label}>
                      <th scope="row">{row.label}</th>

                      {comparePlans.map((p) => {
                        const value = row[p?.id];
                        const isBool = typeof value === "boolean";
                        const isActiveCol = activeCompareId === p?.id;

                        return (
                          <td key={p?.id} className={isActiveCol ? "is-active" : ""}>
                            {isBool ? (value ? <span className="pp-comp-check">✓</span> : <span className="pp-comp-dash">—</span>) : (value ?? "—")}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pp-compare-hint">Desliza para ver todas las columnas.</div>
          </div>
        </section>
      )}
    </section>
  );
}
