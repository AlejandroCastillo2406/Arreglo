import React, { useMemo, useState } from "react";
import "../styles/pricing-plans.css";

export default function PricingPlans() {
  const [rfc, setRfc] = useState(25);

  const plans = [
    {
      id: "starter",
      name: "Starter",
      price: 490,
      limit: 500,
      capacityLabel: "500 RFCs",
      tagline: "Ideal para PyMEs y despachos pequeños.",
      cta: "Elegir Plan Starter",
      features: ["Monitoreo mensual básico", "Alertas por correo"],
    },
    {
      id: "pro",
      name: "Pro",
      price: 990,
      limit: 2000,
      capacityLabel: "2000 RFCs",
      tagline: "Para empresas en crecimiento que requieren trazabilidad.",
      popular: true,
      cta: "Elegir Plan Pro",
      features: [
        "Conciliación automática SAT",
        "Histórico fiscal 6 meses",
        "Reportes CSV/PDF descargables",
      ],
    },
    {
      id: "enterprise",
      name: "Enterprise",
      price: 2900,
      limit: Infinity,
      capacityLabel: "5000 RFCs",
      tagline: "Poder total con API y monitoreo en tiempo real.",
      cta: "Elegir Plan Enterprise",
      features: [
        "Monitoreo federal diario",
        "API básica + Webhooks",
        "Histórico 12 meses",
      ],
    },
  ];

  // --- COMPARATIVA DE CARACTERÍSTICAS ---
  const comparisonRows = [
    {
      label: "Frecuencia de monitoreo",
      starter: "Mensual",
      pro: "Carga SAT",
      enterprise: "Diario (Federal)",
    },
    {
      label: "Historial fiscal disponible",
      starter: "Mes actual",
      pro: "6 meses",
      enterprise: "12 meses",
    },
    {
      label: "API & Webhooks",
      starter: false,
      pro: true,
      enterprise: true,
    },
    {
      label: "Descarga de evidencia (PDF/CSV)",
      starter: true,
      pro: true,
      enterprise: true,
    },
    {
      label: "Conciliación automática SAT",
      starter: true,
      pro: true,
      enterprise: true,
    },
  ];

  // Determina plan por cantidad de RFCs
  const activePlanId = useMemo(() => {
    if (rfc <= 500) return "starter";
    if (rfc <= 2000) return "pro";
    return "enterprise";
  }, [rfc]);

  const activePlan = plans.find((p) => p.id === activePlanId);

  const helper = useMemo(() => {
    if (rfc <= 500) return "Ideal para PyMEs y despachos pequeños.";
    if (rfc <= 2000) return "Para equipos en crecimiento.";
    return "Para operaciones con alto volumen.";
  }, [rfc]);

  const snapToPlan = (planId) => {
    if (planId === "starter") {
      setRfc(500);
    } else if (planId === "pro") {
      setRfc(2000);
    } else {
      setRfc(10000);
    }
  };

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
              min={25}
              max={10000}
              step={25}
              value={rfc}
              onChange={(e) => setRfc(Number(e.target.value))}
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

      {/* CARDS DE PLANES */}
      <section className="pp-plans">
        {plans.map((plan) => {
          const isActive = plan.id === activePlanId;
          const isPopular = plan.popular;

          return (
            <article
              key={plan.id}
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
                <span className="pp-capacity-number">
                  {plan.capacityLabel}
                </span>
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
                className={[
                  "pp-cta",
                  isPopular ? "pp-cta--primary" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                  style={isActive ? { background: "var(--dark)", color: "#fff" } : {}}
              >
                {plan.cta}
              </button>
            </article>
          );
        })}
      </section>

      {/* RESUMEN */}
      <p className="pp-summary">
        Plan seleccionado: <b>{activePlan.name}</b> · {rfc.toLocaleString()} RFCs
      </p>

      {/* COMPARATIVA DE CARACTERÍSTICAS */}
      <section className="pp-compare">
        <header className="pp-compare-header">
          <h3>Comparativa de características</h3>
          <p>
            Detalle técnico para equipos de finanzas y desarrollo.
          </p>
        </header>

        <div className="pp-compare-card">
          <table className="pp-compare-table">
            <thead>
              <tr>
                <th scope="col">Característica</th>
                <th
                  scope="col"
                  className={activePlanId === "starter" ? "is-active" : ""}
                >
                  Starter
                </th>
                <th
                  scope="col"
                  className={activePlanId === "pro" ? "is-active" : ""}
                >
                  Pro
                </th>
                <th
                  scope="col"
                  className={activePlanId === "enterprise" ? "is-active" : ""}
                >
                  Enterprise
                </th>
              </tr>
            </thead>
            <tbody>
              {comparisonRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>

                  {["starter", "pro", "enterprise"].map((colId) => {
                    const value = row[colId];
                    const isBool = typeof value === "boolean";
                    const isActiveCol = activePlanId === colId;

                    return (
                      <td
                        key={colId}
                        className={isActiveCol ? "is-active" : ""}
                      >
                        {isBool ? (
                          value ? (
                            <span className="pp-comp-check">✓</span>
                          ) : (
                            <span className="pp-comp-dash">—</span>
                          )
                        ) : (
                          value
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
