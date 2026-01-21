// PricingPlans.jsx
import React, { useEffect, useMemo, useState } from "react";
import "../styles/pricing-plans.css";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../dashboard/context/AuthContext";
import config from "../dashboard/utils/config";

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

const UI_BY_PLAN_NAME = {
  free: {
    tagline: "Perfecto para empezar y probar el sistema.",
    cta: "Elegir Plan Free",
    popular: false,
    features: ["Acceso básico", "Soporte estándar"],
  },
  basic: {
    tagline: "Para individuos o pequeños negocios.",
    cta: "Elegir Plan Basic",
    popular: false,
    features: ["Monitoreo básico", "Alertas por correo"],
  },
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

function planKeyFromNombre(nombre = "") {
  const n = (nombre || "").toLowerCase().trim();
  if (n === "free" || n.includes("free")) return "free";
  if (n === "basic" || n.includes("basic")) return "basic";
  if (n.includes("starter")) return "starter";
  
  if (n === "pro" || n.includes(" pro") || n.startsWith("pro")) return "pro";
  if (n.includes("enterprise") || n.includes("empres")) return "enterprise";
  return null;
}

const FALLBACK_PLANS_RAW = [
  {
    id: 5,
    nombre: "Free",
    descripcion: "Plan Free pensado para tener una prueba de nuestro sistema",
    limite_proveedores: 5,
    limite_usuarios: 1,
    conciliacion_automatica: true,
    precio: 0.0,
    activo: true,
  },
  {
    id: 1,
    nombre: "Basic",
    descripcion:
      "Plan básico pensado para usuarios individuales o pequeños negocios que desean probar la plataforma o gestionar operaciones simples sin una inversión alta.",
    limite_proveedores: 200,
    limite_usuarios: 10,
    conciliacion_automatica: true,
    precio: 99.0,
    activo: true,
  },
  {
    id: 2,
    nombre: "Starter",
    descripcion:
      "Plan inicial para equipos pequeños que necesitan mayor control y capacidad que el plan básico.",
    limite_proveedores: 500,
    limite_usuarios: 10,
    conciliacion_automatica: true,
    precio: 490.0,
    activo: true,
  },
  {
    id: 3,
    nombre: "Pro",
    descripcion:
      "Plan intermedio diseñado para empresas en crecimiento que requieren mayor capacidad operativa.",
    limite_proveedores: 2000,
    limite_usuarios: 10,
    conciliacion_automatica: true,
    precio: 990.0,
    activo: true,
  },
  {
    id: 4,
    nombre: "Enterprise",
    descripcion:
      "Plan avanzado orientado a empresas grandes o con operaciones complejas.",
    limite_proveedores: 10000,
    limite_usuarios: 10,
    conciliacion_automatica: true,
    precio: 2900.0,
    activo: true,
  },
];

function mapBackendPlansToUI(rawPlans = []) {
  const arr = Array.isArray(rawPlans) ? rawPlans : [];
  const active = arr.filter((p) => p?.activo);

  const mapped = active
    .map((p) => {
      const key = planKeyFromNombre(p?.nombre);
      const ui = key ? UI_BY_PLAN_NAME[key] : null;

      const limite = Number(p?.limite_proveedores ?? 0);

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
        limit: limite,
        capacityLabel: `${limite.toLocaleString("es-MX")} RFCs`,
        tagline: safeTagline,
        popular: Boolean(ui?.popular),
        cta: safeCta,
        features: safeFeatures,

        limite_usuarios: p?.limite_usuarios,
        limite_proveedores: p?.limite_proveedores,
        conciliacion_automatica: p?.conciliacion_automatica,
        api_webhooks: p?.api_webhooks,
        historico_meses: p?.historico_meses,
        descripcion: p?.descripcion,
        activo: p?.activo,
      };
    })
    .sort(
      (a, b) =>
        (a.limit ?? 0) - (b.limit ?? 0) || (a.price ?? 0) - (b.price ?? 0)
    );

  return mapped;
}

export default function PricingPlans() {
  const [rfc, setRfc] = useState(0);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [plans, setPlans] = useState([]);
  const [plansError, setPlansError] = useState("");
  const [usingFallback, setUsingFallback] = useState(false);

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

  useEffect(() => {
    let mounted = true;

    async function loadPlans() {
      try {
        setLoadingPlans(true);
        setPlansError("");
        setUsingFallback(false);

        const url = joinUrl(VITE_APP_BACKEND, "/api/v1/planes");
        const res = await fetch(url, {
          method: "GET",
          headers: { "Content-Type": "application/json" },
        });

        if (!res.ok) {
          const txt = await res.text().catch(() => "");
          throw new Error(`Error ${res.status} al cargar planes. ${txt}`);
        }

        const data = await res.json().catch(() => ({}));
        const rawPlans = Array.isArray(data?.planes) ? data.planes : [];

        const mapped = mapBackendPlansToUI(rawPlans);

        const finalPlans = mapped.length ? mapped : mapBackendPlansToUI(FALLBACK_PLANS_RAW);
        const isFallback = mapped.length === 0;

        if (mounted) {
          setPlans(finalPlans);
          setUsingFallback(isFallback);
          if (isFallback) {
            setPlansError("");
          }

          const minLimit = finalPlans?.[0]?.limit ?? 0;
          const maxLimit = finalPlans?.[finalPlans.length - 1]?.limit ?? 10000;

          setRfc((prev) => {
            const p = Number(prev ?? 0);
            if (!p || p < 0) return minLimit;
            if (p > maxLimit) return maxLimit;
            return p;
          });
        }
      } catch (e) {
        const fallback = mapBackendPlansToUI(FALLBACK_PLANS_RAW);

        if (mounted) {
          setPlans(fallback);
          setUsingFallback(true);
          setPlansError(""); 
          
        }
       
        console.warn("No se pudieron cargar planes del backend. Usando fallback.", e);
      } finally {
        if (mounted) setLoadingPlans(false);
      }
    }

    loadPlans();
    return () => {
      mounted = false;
    };
  }, []);

  const plansByLimit = useMemo(() => {
    return [...(Array.isArray(plans) ? plans : [])].sort(
      (a, b) =>
        (a.limit ?? 0) - (b.limit ?? 0) || (a.price ?? 0) - (b.price ?? 0)
    );
  }, [plans]);

  const activePlan = useMemo(() => {
    if (!plansByLimit.length) return null;
    const found = plansByLimit.find(
      (p) => Number(p?.limit ?? 0) >= Number(rfc ?? 0)
    );
    return found || plansByLimit[plansByLimit.length - 1];
  }, [plansByLimit, rfc]);

  const activePlanId = activePlan?.id;

  const helper = useMemo(() => {
    if (!activePlan) return "Selecciona tu volumen para ver el plan ideal.";
    return (
      activePlan.tagline ||
      activePlan.descripcion ||
      "Plan disponible para tu volumen."
    );
  }, [activePlan]);

 const sliderCfg = useMemo(() => {
    // 1. CAMBIO IMPORTANTE: Forzamos min a 0 para que la escala esté limpia (0, 100, 200...)
    // en lugar de arrastrar el "5" del plan Free (5, 105, 205...).
    const min = 0; 
    
    const max = plansByLimit?.[plansByLimit.length - 1]?.limit ?? 10000;

    // Lógica de cálculo de gaps (se mantiene para detectar diferencias pequeñas)
    const limits = plansByLimit
      .map((p) => Number(p.limit ?? 0))
      .filter((n) => Number.isFinite(n));

    let minGap = Infinity;
    for (let i = 1; i < limits.length; i++) {
      minGap = Math.min(minGap, Math.abs(limits[i] - limits[i - 1]));
    }

    // 2. AJUSTE DE STEPS: Priorizamos números redondos para el paso
    let step = 50; // Empezar con un paso base más limpio que 25

    if (Number.isFinite(minGap) && minGap > 0) {
      // Si hay planes muy pegados, reducimos el paso, pero intentamos mantenerlo limpio
      if (minGap < 50) step = 10; 
      else step = Math.min(step, minGap); 
    }

    // Ajustes para escalas grandes
    if (max >= 10000) step = 100; // Pasos de 100 en 100 para Enterprise
    if (max >= 50000) step = 500;

    return { min, max, step };
  }, [plansByLimit]);

  const snapToPlan = (planId) => {
    const p = plansByLimit.find((x) => x.id === planId);
    if (!p) return;
    const target = Number(p.limit ?? 0);
    if (!Number.isFinite(target)) return;
    setRfc(target);
  };

  const onChoosePlan = (plan) => {
    if (!plan) return;

    if (!isAuthenticated) {
      navigate(`/?mode=register`);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    goToStripeCheckout(plan.backendId).catch((e) => {
      console.error(e);
      alert(e?.message || "Error creando checkout.");
    });
  };

  const comparePlans = useMemo(() => {
    return (Array.isArray(plans) ? plans : []).filter(Boolean).slice(0, 6);
  }, [plans]);

  const activeCompareKey = useMemo(() => {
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
      makeRow("RFCs / Proveedores", (p) =>
        val(p, "limite_proveedores", p?.limit ?? "—")
      ),
      makeRow("Conciliación automática", (p) => !!p?.conciliacion_automatica),
      makeRow("API & Webhooks", (p) => {
        const raw = p?.api_webhooks;
        if (typeof raw === "boolean") return raw;
        if (raw === "true" || raw === "1") return true;
        if (raw === "false" || raw === "0") return false;
        return raw ?? false;
      }),
      makeRow("Histórico fiscal (meses)", (p) =>
        val(p, "historico_meses", "—")
      ),
    ];
  }, [comparePlans]);

  const showCompare = comparePlans.length >= 2;

 const ticks = useMemo(() => {
    // VISUAL: Tomamos el límite real del primer plan (5)
    // Si no hay planes cargados, usamos 0 como fallback.
    const visualMin = plansByLimit?.[0]?.limit ?? 0;
    
    const max = sliderCfg.max ?? 10000;
    // El punto medio lo calculamos matemático para que esté centrado
    const mid = Math.round((sliderCfg.min + max) / 2);

    return { min: visualMin, mid, max };
  }, [sliderCfg, plansByLimit]);

  return (
    <section className="pp-wrap" id="planes">
      {/* HEADER */}
      <header className="pp-header">
        <div className="pp-kicker">Precios transparentes</div>
        <h2 className="pp-title">Planes simples, valor real</h2>
        <p className="pp-sub">
          Empieza con lo esencial y agrega monitoreo diario, API o mayor volumen
          cuando tu empresa lo necesite.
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
              min={sliderCfg.min}
              max={sliderCfg.max}
              step={sliderCfg.step}
              value={rfc}
              onChange={(e) => setRfc(Number(e.target.value))}
              disabled={loadingPlans}
            />
            <div className="pp-range-track" aria-hidden />
          </label>

          <div className="pp-ticks">
            <span>{ticks.min.toLocaleString("es-MX")} RFCs</span>
            <span>{ticks.mid.toLocaleString("es-MX")} RFCs</span>
            <span>{ticks.max.toLocaleString("es-MX")} RFCs</span>
          </div>
        </div>

        <div className="pp-calc-right">
          <div className="pp-calc-caption">Hasta</div>
          <div className="pp-rfc-hero">
            <span>{Number(rfc ?? 0).toLocaleString("es-MX")}</span>
            <span>RFCs</span>
          </div>

          {activePlan && <div className="pp-plan-name">Plan {activePlan.name}</div>}
          <div className="pp-calc-helper">{helper}</div>

          {!loadingPlans && usingFallback && (
            <div style={{ marginTop: 8, fontSize: 12, opacity: 0.75 }}>
              Mostrando planes.
            </div>
          )}
        </div>
      </section>

      {/* ESTADO CARGA */}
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

      {/* CARDS DE PLANES */}
      {!loadingPlans && (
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
                {isPopular && <div className="pp-badge pp-badge--green">Más popular</div>}

                <header className="pp-card-hd">
                  <div>
                    <h4>{plan.name}</h4>
                    <p className="pp-tagline">{plan.tagline}</p>
                  </div>
                  <div className="pp-price">
                    ${Number(plan.price ?? 0).toLocaleString("es-MX")}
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
                  className={["pp-cta", isPopular ? "pp-cta--primary" : ""]
                    .filter(Boolean)
                    .join(" ")}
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
        Plan seleccionado: <b>{activePlan?.name ?? "—"}</b> ·{" "}
        {Number(rfc ?? 0).toLocaleString("es-MX")} RFCs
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
