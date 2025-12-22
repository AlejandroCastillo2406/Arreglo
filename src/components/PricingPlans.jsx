// PricingPlans.jsx
import React, { useEffect, useMemo, useState } from "react";
import "../styles/pricing-plans.css";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../dashboard/context/AuthContext";
import config from "../dashboard/utils/config";

// ✅ Base URL
const { VITE_APP_BACKEND } = config;

// Helper joinUrl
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

// 🔧 Config UI extra (porque el back no trae estos campos)
const UI_BY_PLAN_NAME = {
  starter: {
    tagline: "Ideal para PyMEs y despachos pequeños.",
    cta: "Elegir Plan Starter",
    popular: false,
    features: ["Monitoreo mensual básico", "Alertas por correo"],
  },
  pro: {
    tagline: "Para empresas en crecimiento que requieren trazabilidad.",
    cta: "Elegir Plan Pro",
    popular: true,
    features: [
      "Conciliación automática SAT",
      "Histórico fiscal 6 meses",
      "Reportes CSV/PDF descargables",
    ],
  },
  enterprise: {
    tagline: "Poder total con API y monitoreo en tiempo real.",
    cta: "Elegir Plan Enterprise",
    popular: false,
    features: ["Monitoreo federal diario", "API básica + Webhooks", "Histórico 12 meses"],
  },
};

// Normaliza nombre del back → key UI
function planKeyFromNombre(nombre = "") {
  const n = (nombre || "").toLowerCase().trim();
  if (n.includes("starter")) return "starter";
  if (n.includes("pro")) return "pro";
  if (n.includes("enterprise") || n.includes("empres")) return "enterprise";
  return null;
}

export default function PricingPlans() {
  const [rfc, setRfc] = useState(25);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plans, setPlans] = useState([]); // viene del back (mapeado para cards)
  const [plansError, setPlansError] = useState("");
  const navigate = useNavigate();
  const { isAuthenticated, accessToken } = useAuth();

  const goToStripeCheckout = async (planId) => {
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

    if (!checkoutUrl) throw new Error("El backend no devolvió checkout_url.");

    window.location.href = checkoutUrl;
  };

  // ✅ Fetch planes
  useEffect(() => {
    let mounted = true;

    async function loadPlans() {
      try {
        setLoadingPlans(true);
        setPlansError("");

        const url = joinUrl(VITE_APP_BACKEND, "/api/v1/planes");
        const res = await fetch(url, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(`Error ${res.status} al cargar planes. ${txt}`);
        }

        const data = await res.json();
        const rawPlans = Array.isArray(data?.planes) ? data.planes : [];

        // ✅ Solo activos
        const active = rawPlans.filter((p) => p?.activo);

        // ✅ Mapea a tu UI (cards)
        const mapped = active
          .map((p) => {
            const key = planKeyFromNombre(p?.nombre);
            const ui = key ? UI_BY_PLAN_NAME[key] : null;

            const safeFeatures =
              ui?.features ??
              (p?.conciliacion_automatica ? ["Conciliación automática"] : ["Acceso al plan"]);
            const safeTagline = ui?.tagline ?? (p?.descripcion || "Plan disponible.");
            const safeCta = ui?.cta ?? "Elegir plan";

            return {
              backendId: p.id,
              id: key ?? `plan-${p.id}`,
              name: p?.nombre ?? "Plan",
              price: Number(p?.precio ?? 0),
              limit: Number(p?.limite_proveedores ?? 0),
              capacityLabel: `${Number(p?.limite_proveedores ?? 0).toLocaleString()} RFCs`,
              tagline: safeTagline,
              popular: Boolean(ui?.popular),
              cta: safeCta,
              features: safeFeatures,

              // extras del back (para comparativa dinámica)
              limite_usuarios: p?.limite_usuarios,
              limite_proveedores: p?.limite_proveedores,
              conciliacion_automatica: p?.conciliacion_automatica,
              api_webhooks: p?.api_webhooks,
              historico_meses: p?.historico_meses,
              descripcion: p?.descripcion,
              activo: p?.activo,
            };
          })
          .sort((a, b) => (a.price ?? 0) - (b.price ?? 0));

        if (mounted) setPlans(mapped);
      } catch (e) {
        if (mounted) setPlansError(e?.message || "No se pudieron cargar los planes.");
      } finally {
        if (mounted) setLoadingPlans(false);
      }
    }

    loadPlans();
    return () => {
      mounted = false;
    };
  }, []);

  // Determina plan por cantidad de RFCs
  const activePlan = useMemo(() => {
    if (!plans.length) return null;

    const hasStarter = plans.some((p) => p.id === "starter");
    const hasPro = plans.some((p) => p.id === "pro");
    const hasEnt = plans.some((p) => p.id === "enterprise");

    if (hasStarter && hasPro && hasEnt) {
      if (rfc <= 500) return plans.find((p) => p.id === "starter") || plans[0];
      if (rfc <= 2000) return plans.find((p) => p.id === "pro") || plans[0];
      return plans.find((p) => p.id === "enterprise") || plans[plans.length - 1];
    }

    const sorted = [...plans].sort((a, b) => (a.limit ?? 0) - (b.limit ?? 0));
    return sorted.find((p) => (p.limit ?? 0) >= rfc) || sorted[sorted.length - 1];
  }, [plans, rfc]);

  const activePlanId = activePlan?.id;

  const helper = useMemo(() => {
    if (rfc <= 500) return "Ideal para PyMEs y despachos pequeños.";
    if (rfc <= 2000) return "Para equipos en crecimiento.";
    return "Para operaciones con alto volumen.";
  }, [rfc]);

  const snapToPlan = (planId) => {
    if (planId === "starter") setRfc(500);
    else if (planId === "pro") setRfc(2000);
    else if (planId === "enterprise") setRfc(10000);
  };

  const onChoosePlan = (plan) => {
    if (!plan) return;

    if (!isAuthenticated) {
      navigate(`/?mode=register&planId=${encodeURIComponent(plan.backendId)}`);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    goToStripeCheckout(plan.backendId).catch((e) => {
      console.error(e);
      alert(e?.message || "Error creando checkout.");
    });
  };

  /* =========================================================
     ✅ COMPARATIVA: dinámica como dashboard (hasta 6 planes)
     - Usa los campos reales del back
     - Resalta columna activa según slider (activePlanId)
  ========================================================= */
  const comparePlans = useMemo(() => {
    return (Array.isArray(plans) ? plans : []).filter(Boolean).slice(0, 6);
  }, [plans]);

  const activeCompareKey = useMemo(() => {
    // en landing, activePlanId es el id "lógico" (starter/pro/plan-XX)
    // por eso comparamos contra comparePlans[i].id
    if (activePlanId) return activePlanId;
    return comparePlans?.[0]?.id ?? null;
  }, [activePlanId, comparePlans]);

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
      makeRow("Precio / mes", (p) => moneyMXN(p?.price ?? p?.precio)),
      makeRow("Usuarios", (p) => val(p, "limite_usuarios")),
      makeRow("RFCs / Proveedores", (p) => val(p, "limite_proveedores", p?.limit ?? "—")),
      makeRow("Conciliación automática", (p) => !!p?.conciliacion_automatica),
      makeRow("API & Webhooks", (p) => {
        const raw = p?.api_webhooks;
        if (typeof raw === "boolean") return raw;
        // si back manda string/number: intentamos inferir
        if (raw === "true" || raw === "1") return true;
        if (raw === "false" || raw === "0") return false;
        return raw ?? false;
      }),
      makeRow("Histórico fiscal (meses)", (p) => val(p, "historico_meses", "—")),
    ];
  }, [comparePlans]);

  const showCompare = comparePlans.length >= 2;

  return (
    <section className="pp-wrap" id="planes">
      {/* HEADER */}
      <header className="pp-header">
        <div className="pp-kicker">Precios transparentes</div>
        <h2 className="pp-title">Planes simples, valor real</h2>
        <p className="pp-sub">
          Empieza con lo esencial y agrega monitoreo diario, API o mayor volumen cuando tu empresa lo necesite.
        </p>
      </header>

      {/* CALCULADORA / SLIDER */}
      <section className="pp-calc">
        <div className="pp-calc-left">
          <div className="pp-calc-label">Calcula tu precio</div>

          <label className="pp-range-wrap" htmlFor="rfc-range">
            <input
              id="rfc-range"
              type="range"
              min={25}
              max={10000}
              step={25}
              value={rfc}
              onChange={(e) => setRfc(Number(e.target.value))}
              disabled={loadingPlans}
            />
            <div className="pp-range-track" aria-hidden />
          </label>

          <div className="pp-ticks">
            <span>25 RFCs</span>
            <span>5,000 RFCs</span>
            <span>10,000 RFCs</span>
          </div>
        </div>

        <div className="pp-calc-right">
          <div className="pp-calc-caption">Hasta</div>
          <div className="pp-rfc-hero">
            <span>{rfc.toLocaleString()}</span>
            <span>RFCs</span>
          </div>
          <div className="pp-calc-helper">{helper}</div>
        </div>
      </section>

      {/* ESTADO CARGA / ERROR */}
      {loadingPlans && (
        <div style={{ textAlign: "center", marginTop: 10, opacity: 0.8 }}>
          Cargando planes…
        </div>
      )}
      {plansError && !loadingPlans && (
        <div style={{ textAlign: "center", marginTop: 10, color: "#b00020" }}>
          {plansError}
        </div>
      )}

      {/* CARDS DE PLANES (no tocadas) */}
      {!loadingPlans && !plansError && (
        <section className="pp-plans">
          {plans.map((plan) => {
            const isActive = plan.id === activePlanId;
            const isPopular = plan.popular;

            return (
              <article
                key={plan.backendId}
                className={[
                  "pp-card",
                  isPopular ? "pp-card--popular" : "",
                  isActive ? "is-active" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => snapToPlan(plan.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && snapToPlan(plan.id)}
              >
                {isPopular && <div className="pp-badge">Más popular</div>}

                <header className="pp-card-hd">
                  <div>
                    <h4>{plan.name}</h4>
                    <p className="pp-tagline">{plan.tagline}</p>
                  </div>
                  <div className="pp-price">
                    ${plan.price.toLocaleString("es-MX")}
                    <span>/mes</span>
                  </div>
                </header>

                <div className="pp-capacity-pill">
                  <span className="pp-capacity-number">{plan.capacityLabel}</span>
                  <span className="pp-capacity-label">Capacidad</span>
                </div>

                <ul className="pp-features">
                  {plan.features.map((f) => (
                    <li key={f}>
                      <span className="pp-check">✓</span>
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  className={["pp-cta", isPopular ? "pp-cta--primary" : ""].filter(Boolean).join(" ")}
                  style={isActive ? { background: "var(--dark)", color: "#fff" } : {}}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChoosePlan(plan);
                  }}
                >
                  {plan.cta}
                </button>
              </article>
            );
          })}
        </section>
      )}

      {/* RESUMEN */}
      <p className="pp-summary">
        Plan seleccionado: <b>{activePlan?.name ?? "—"}</b> · {rfc.toLocaleString()} RFCs
      </p>

      {/* ✅ COMPARATIVA (dinámica) */}
      {showCompare && (
        <section className="pp-compare">
          <header className="pp-compare-header">
            <h3>Comparativa de características</h3>
            <p>Detalle técnico para equipos de finanzas y desarrollo.</p>
          </header>

          <div className="pp-compare-card">
            <div className="pp-compare-scroll">
              <table className="pp-compare-table">
                <thead>
                  <tr>
                    <th scope="col">Característica</th>
                    {comparePlans.map((p) => (
                      <th
                        key={p?.id}
                        scope="col"
                        className={activeCompareKey === p?.id ? "is-active" : ""}
                      >
                        {p?.name || "—"}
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
                        const isActiveCol = activeCompareKey === p?.id;

                        return (
                          <td key={p?.id} className={isActiveCol ? "is-active" : ""}>
                            {isBool ? (
                              value ? (
                                <span className="pp-comp-check">✓</span>
                              ) : (
                                <span className="pp-comp-dash">—</span>
                              )
                            ) : (
                              value ?? "—"
                            )}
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
