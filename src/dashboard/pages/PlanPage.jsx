// axfiis-front/src/dashboard/pages/PlanPage.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import "../styles/plans.css";
import { useAppData } from "../context/AppDataContext";
import FullPageLoader from "../components/Loader";
import ConfirmModal from "../components/ConfirmModal";
import { useAuth } from "../context/AuthContext";
import config from "../utils/config";

const {
  VITE_APP_BACKEND,
  VITE_CAMBIAR_PLAN,
  VITE_CANCELAR_PLAN,
  VITE_DETALLE_SUSCRIPCION_ACTUAL,

  // ✅ nuevos
  VITE_ESTADO_SUSCRIPCION,
  VITE_REACTIVAR_SUSCRIPCION,
} = config;

const FREE_PLAN_ID = 5;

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
    return d.toLocaleString("es-MX", { year: "numeric", month: "short", day: "2-digit" });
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

function toDateSafe(iso) {
  if (!iso) return null;
  const raw = String(iso).trim();
  const fixed = raw.includes(" ") && !raw.includes("T") ? raw.replace(" ", "T") : raw;

  let d = new Date(fixed);
  if (!Number.isNaN(d.getTime())) return d;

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

function badgeStatusLabel(statusRaw) {
  const s = String(statusRaw ?? "").toLowerCase().trim();
  if (s === "active") return { label: "Activa", tone: "ok" };
  if (s === "trialing") return { label: "Prueba", tone: "info" };
  if (s === "past_due") return { label: "Pago pendiente", tone: "warn" };
  if (s === "canceled") return { label: "Cancelada", tone: "danger" };
  if (s === "unpaid") return { label: "Impaga", tone: "danger" };
  if (s === "incomplete" || s === "incomplete_expired") return { label: "Incompleta", tone: "warn" };
  return { label: statusRaw ? String(statusRaw) : "—", tone: "muted" };
}

function pillToneClass(tone) {
  if (tone === "ok") return "pp-pill pp-pill--green";
  if (tone === "danger") return "pp-pill pp-pill--danger";
  if (tone === "warn") return "pp-pill pp-pill--warn";
  if (tone === "info") return "pp-pill pp-pill--info";
  return "pp-pill";
}

function SubscriptionDetailModal({ open, onClose, detail, title = "Detalle de suscripción" }) {
  if (!open) return null;

  const status = badgeStatusLabel(detail?.suscripcion?.status);

  return (
    <div className="ax-modal ax-modal--open" aria-modal="true" role="dialog">
      <div className="ax-modal-backdrop" onClick={onClose} />

      <div
        className="ax-modal-dialog"
        style={{
          maxWidth: 780,
          borderRadius: 22,
          border: "1px solid rgba(148,163,184,.35)",
          background: "rgba(255,255,255,.92)",
          boxShadow: "0 28px 90px rgba(0,0,0,.28)",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="ax-modal-head"
          style={{
            alignItems: "center",
            background: "linear-gradient(180deg, rgba(255,255,255,.95) 0%, rgba(255,255,255,.90) 100%)",
            borderBottom: "1px solid rgba(15,23,42,.08)",
          }}
        >
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div
              aria-hidden
              style={{
                width: 38,
                height: 38,
                borderRadius: 14,
                display: "grid",
                placeItems: "center",
                background: "rgba(59,130,246,.12)",
                color: "#2563eb",
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" stroke="currentColor" strokeWidth="2" />
                <path d="M12 10v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M12 8h.01" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>

            <div>
              <div className="ax-modal-title" style={{ lineHeight: 1.1, color: "#0f172a" }}>
                {title}
              </div>
              <div style={{ marginTop: 5, color: "rgba(15,23,42,.65)", fontSize: 13 }}>
                Datos de Stripe + reglas del tenant.
              </div>
            </div>
          </div>

          <button
            className="ax-modal-close"
            onClick={onClose}
            aria-label="Cerrar"
            type="button"
            style={{ color: "#0f172a" }}
          >
            ×
          </button>
        </div>

        <div style={{ padding: 14 }}>
          {detail?.ux?.mensaje ? (
            <div
              style={{
                borderRadius: 16,
                border: "1px solid rgba(59,130,246,.18)",
                background: "rgba(59,130,246,.08)",
                padding: "10px 12px",
                color: "#0f172a",
                marginBottom: 12,
              }}
            >
              <b style={{ color: "#1d4ed8" }}>
                {detail?.ux?.tipo_evento === "CAMBIO_PLAN"
                  ? "Cambio de plan"
                  : detail?.ux?.tipo_evento === "CANCELACION"
                  ? "Cancelación"
                  : "Aviso"}
                :
              </b>{" "}
              {detail.ux.mensaje}
              {detail?.ux?.efectivo_desde ? (
                <span style={{ marginLeft: 6, color: "rgba(15,23,42,.65)" }}>
                  (Efectivo desde {fmtDateTime(detail.ux.efectivo_desde)})
                </span>
              ) : null}
            </div>
          ) : null}

          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 10 }}>
            <div style={{ color: "#0f172a", fontWeight: 900 }}>
              Estado:{" "}
              <span
                className={pillToneClass(status.tone)}
                style={{
                  marginLeft: 8,
                  background: "rgba(15,23,42,.06)",
                  border: "1px solid rgba(15,23,42,.10)",
                  color: "#0f172a",
                }}
              >
                {status.label}
              </span>
            </div>

            {detail?.suscripcion?.stripe_subscription_id ? (
              <div style={{ fontSize: 12, color: "rgba(15,23,42,.65)" }}>
                Stripe: <b style={{ color: "#0f172a" }}>{detail.suscripcion.stripe_subscription_id}</b>
              </div>
            ) : null}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            {[
              {
                k: "Plan actual",
                v: detail?.plan_actual?.nombre ?? "—",
                hint: detail?.plan_actual?.precio != null ? `${moneyMXN(detail.plan_actual.precio)}/mes` : "—",
              },
              {
                k: "Plan futuro",
                v: detail?.plan_futuro?.nombre ?? "—",
                hint: detail?.plan_futuro?.precio != null ? `${moneyMXN(detail.plan_futuro.precio)}/mes` : "—",
              },
              {
                k: "Periodo actual",
                v: `Inicio: ${fmtDateTime(detail?.suscripcion?.current_period_start)}\nFin: ${fmtDateTime(
                  detail?.suscripcion?.current_period_end
                )}`,
                hint: "Periodo reportado por Stripe",
                pre: true,
              },
              {
                k: "Configuración",
                v: `Cancelar al fin del ciclo: ${detail?.suscripcion?.cancel_at_period_end ? "Sí" : "No"}\nTenant: ${
                  detail?.tenant?.estado ?? "—"
                }`,
                hint: `Inicio tenant: ${fmtDateTime(detail?.tenant?.fecha_inicio_plan)}`,
                pre: true,
              },
            ].map((box, idx) => (
              <div
                key={idx}
                style={{
                  borderRadius: 18,
                  border: "1px solid rgba(15,23,42,.10)",
                  background: "rgba(255,255,255,.82)",
                  padding: 12,
                  whiteSpace: box.pre ? "pre-line" : "normal",
                }}
              >
                <div style={{ fontSize: 12, color: "rgba(15,23,42,.60)", fontWeight: 800 }}>{box.k}</div>
                <div style={{ marginTop: 6, fontSize: 14, color: "#0f172a", lineHeight: 1.35 }}>
                  <b>{box.v}</b>
                </div>
                <div style={{ marginTop: 6, fontSize: 12, color: "rgba(15,23,42,.65)" }}>{box.hint}</div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
            <button className="ax-btn ax-btn--primary" type="button" onClick={onClose} style={{ width: "auto" }}>
              Listo
            </button>
          </div>
        </div>

        <style>{`
          .pp-pill--danger{ background: rgba(239,68,68,.14); border: 1px solid rgba(239,68,68,.25); color: #7f1d1d; }
          .pp-pill--warn{ background: rgba(245,158,11,.14); border: 1px solid rgba(245,158,11,.25); color: #78350f; }
          .pp-pill--info{ background: rgba(59,130,246,.14); border: 1px solid rgba(59,130,246,.25); color: #1e3a8a; }
        `}</style>
      </div>
    </div>
  );
}

/** Overlay premium tipo "creando sesión" reutilizable */
function ActionOverlay({ open, title = "Procesando…", subtitle = "No cierres esta ventana." }) {
  if (!open) return null;
  return (
    <div className="ax-stripe-overlay" role="alert" aria-live="polite">
      <div className="ax-stripe-card">
        <div className="ax-spinner" />
        <div className="ax-stripe-title">{title}</div>
        <div className="ax-stripe-sub">{subtitle}</div>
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
  );
}

export default function PlanPage() {
  const [searchParams, setSearchParams] = useSearchParams();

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

  const { accessToken } = useAuth();

  const [msg, setMsg] = useState("");

  // ✅ estado de suscripción (cancel_at_period_end / fechas)
  const [estadoSub, setEstadoSub] = useState(null);
  const [estadoSubLoading, setEstadoSubLoading] = useState(false);
  const [estadoSubError, setEstadoSubError] = useState("");

  // overlays
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionTitle, setActionTitle] = useState("Procesando…");
  const [actionSub, setActionSub] = useState("No cierres esta ventana.");

  // confirm modals
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);

  const [intentOpen, setIntentOpen] = useState(false);
  const [intentLoading, setIntentLoading] = useState(false);
  const [intentTone, setIntentTone] = useState("default"); // "default" | "danger"
  const [intentTitle, setIntentTitle] = useState("Confirmar");
  const [intentDesc, setIntentDesc] = useState(null);
  const [intentConfirmText, setIntentConfirmText] = useState("Continuar");
  const [pendingAction, setPendingAction] = useState(null); // () => Promise<void>

  // modal detalle suscripción
  const [subModalOpen, setSubModalOpen] = useState(false);
  const [subModalTitle, setSubModalTitle] = useState("Detalle de suscripción");
  const [subModalLoading, setSubModalLoading] = useState(false);
  const [subModalError, setSubModalError] = useState("");
  const [subModalDetail, setSubModalDetail] = useState(null);

  useEffect(() => {
    if (!plansLoaded && !plansLoading) loadPlans();
    if (!myPlanLoaded && !myPlanLoading) loadMyPlan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // bloquear scroll si overlay
  useEffect(() => {
    const anyOverlay = checkoutLoading || actionLoading;
    if (!anyOverlay) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => (document.body.style.overflow = prev);
  }, [checkoutLoading, actionLoading]);

  const err = plansError || myPlanError || estadoSubError || "";

  const myPlanId = myPlan?.id ?? null;
  const myPlanPlanId = myPlan?.plan_id ?? myPlanId;

  const isFreePlan = Number(myPlanPlanId) === FREE_PLAN_ID;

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

  const popularPlanId = useMemo(() => {
    const pro = pickPlanByName(sortedPlans, ["pro"]);
    if (pro?.id) return pro.id;
    const flagged = sortedPlans.find((p) => p?.popular === true);
    return flagged?.id ?? null;
  }, [sortedPlans]);

  const activeCompareId = useMemo(() => {
    if (myPlanId) return myPlanId;
    if (popularPlanId) return popularPlanId;
    return sortedPlans?.[0]?.id ?? null;
  }, [myPlanId, popularPlanId, sortedPlans]);

  const comparePlans = useMemo(() => {
    return (Array.isArray(sortedPlans) ? sortedPlans : []).filter(Boolean).slice(0, 6);
  }, [sortedPlans]);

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

  const isExpired = cycle?.status === "Vencido";

  // =========================
  // ✅ Estado (cancel_at_period_end)
  // =========================
  const cancelAtPeriodEnd = !!estadoSub?.cancel_at_period_end;
  const estadoEndDate = toDateSafe(estadoSub?.fecha_fin) || toDateSafe(myPlan?.fecha_fin_plan) || null;
  const withinPeriod = estadoEndDate ? new Date().getTime() < estadoEndDate.getTime() : false;

  // ✅ si está cancelado al final del periodo y aún no vence => se debe reactivar (modal confirm + endpoint)
  const shouldReactivate = cancelAtPeriodEnd && withinPeriod;

  // =========================
  // Textos / labels
  // =========================
  const cycleRightText = useMemo(() => {
    if (shouldReactivate && estadoSub?.fecha_fin) return `Cancelación programada: vence el ${fmtDate(estadoSub.fecha_fin)}`;
    if (!cycle) return "—";
    if (cycle.status === "Vencido") return `Venció el ${fmtDate(myPlan?.fecha_fin_plan)}`;
    return `Renueva el ${fmtDate(myPlan?.fecha_fin_plan)}`;
  }, [shouldReactivate, estadoSub?.fecha_fin, cycle, myPlan?.fecha_fin_plan]);

  const isInitialLoading =
    (plansLoading && !plansLoaded) ||
    (myPlanLoading && !myPlanLoaded) ||
    (estadoSubLoading && !estadoSub);

  // =========================
  // API helpers
  // =========================
  async function authFetch(url, { method = "GET", headers = {}, body, signal } = {}) {
    if (!accessToken) throw new Error("Sesión no válida. Inicia sesión nuevamente.");
    return fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...headers,
      },
      body,
      signal,
    });
  }

  async function parseApiError(res) {
    const ct = res.headers.get("content-type") || "";
    if (ct.includes("application/json")) {
      const j = await res.json().catch(() => null);
      const detail = j?.detail || j?.message;
      if (detail) return String(detail);
      if (j) return JSON.stringify(j);
    }
    return (await res.text().catch(() => "")) || `HTTP ${res.status}`;
  }

  function isActiveSubscriptionErrorMessage(msgRaw) {
    const s = String(msgRaw || "").toLowerCase();
    return s.includes("suscripción activa") || s.includes("suscripcion activa");
  }

  async function fetchSubscriptionDetail() {
    const url = joinUrl(VITE_APP_BACKEND, VITE_DETALLE_SUSCRIPCION_ACTUAL);
    const res = await authFetch(url, { method: "GET" });
    if (!res.ok) throw new Error(await parseApiError(res));
    return res.json().catch(() => null);
  }

  async function openSubscriptionModal({ title }) {
    setSubModalTitle(title || "Detalle de suscripción");
    setSubModalError("");
    setSubModalDetail(null);
    setSubModalLoading(true);
    setSubModalOpen(true);

    try {
      const data = await fetchSubscriptionDetail();
      setSubModalDetail(data);
    } catch (e) {
      setSubModalError(e?.message || "Error al cargar detalle.");
    } finally {
      setSubModalLoading(false);
    }
  }

  // ✅ traer estado de suscripción (para cancel_at_period_end)
  async function fetchEstadoSuscripcion() {
    if (!VITE_ESTADO_SUSCRIPCION) return null;
    const url = joinUrl(VITE_APP_BACKEND, VITE_ESTADO_SUSCRIPCION);
    const res = await authFetch(url, { method: "GET" });
    if (!res.ok) throw new Error(await parseApiError(res));
    return res.json().catch(() => null);
  }

  async function loadEstadoSuscripcion({ force = false } = {}) {
    if (!VITE_ESTADO_SUSCRIPCION) return;
    if (estadoSubLoading) return;
    if (!force && estadoSub) return;

    setEstadoSubError("");
    setEstadoSubLoading(true);
    try {
      const data = await fetchEstadoSuscripcion();
      setEstadoSub(data || null);
    } catch (e) {
      // no rompas UX si falla, pero muestra error
      setEstadoSubError(e?.message || "No se pudo cargar el estado de suscripción.");
    } finally {
      setEstadoSubLoading(false);
    }
  }

  // cargar estado al montar o cuando exista token
  useEffect(() => {
    if (!accessToken) return;
    loadEstadoSuscripcion({ force: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Stripe return (?stripe=success|cancel)
  useEffect(() => {
    const stripe = searchParams.get("stripe");
    if (!stripe) return;

    (async () => {
      setMsg("");
      await loadPlans({ force: true });
      await loadMyPlan({ force: true });
      await loadEstadoSuscripcion({ force: true });

      if (stripe === "success") {
        await openSubscriptionModal({ title: "Pago completado" });
        setMsg("Pago completado. Suscripción actualizada.");
      } else if (stripe === "cancel") {
        await openSubscriptionModal({ title: "Pago cancelado" });
        setMsg("Pago cancelado. No se hicieron cambios.");
      }

      const next = new URLSearchParams(searchParams);
      next.delete("stripe");
      setSearchParams(next, { replace: true });
    })();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // =========================
  // Actions
  // =========================
  async function goToStripeCheckout(plan) {
    const planId = Number(plan?.id);
    setCheckoutLoading(true);
    setMsg("");

    try {
      const url = joinUrl(VITE_APP_BACKEND, `/api/v1/planes/${planId}/checkout`);
      const res = await authFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      if (!res.ok) {
        const apiMsg = await parseApiError(res);

        if (res.status === 409 || isActiveSubscriptionErrorMessage(apiMsg)) {
          setCheckoutLoading(false);
          setMsg("Ya tienes una suscripción activa en Stripe. Para cambiar de plan usa ‘Cambiar plan’.");
          await openSubscriptionModal({ title: "Suscripción activa" });
          return;
        }

        throw new Error(apiMsg);
      }

      const data = await res.json().catch(() => ({}));
      const checkoutUrl = data?.checkout_url;
      if (!checkoutUrl) throw new Error("El backend no devolvió checkout_url.");

      window.location.href = checkoutUrl;
    } catch (e) {
      setCheckoutLoading(false);
      setMsg(e?.message || "Error al crear la sesión de pago.");
    }
  }

  async function changePlan(plan) {
    const nuevoPlanId = Number(plan?.id);

    setActionTitle("Aplicando cambio de plan…");
    setActionSub("Estamos actualizando tu suscripción. No cierres esta ventana.");
    setActionLoading(true);

    setMsg("");
    try {
      const url = joinUrl(
        VITE_APP_BACKEND,
        `${VITE_CAMBIAR_PLAN}?nuevo_plan_id=${encodeURIComponent(nuevoPlanId)}`
      );

      const res = await authFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nuevo_plan_id: nuevoPlanId }),
      });

      if (!res.ok) throw new Error(await parseApiError(res));

      await loadMyPlan({ force: true });
      await loadPlans({ force: true });
      await loadEstadoSuscripcion({ force: true });

      await openSubscriptionModal({ title: "Plan actualizado" });
      setMsg("Plan actualizado correctamente.");
    } catch (e) {
      setMsg(e?.message || "Error al cambiar plan.");
    } finally {
      setActionLoading(false);
    }
  }

  async function cancelPlan() {
    setCancelLoading(true);
    setMsg("");

    try {
      const url = joinUrl(VITE_APP_BACKEND, VITE_CANCELAR_PLAN);
      const res = await authFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      if (!res.ok) throw new Error(await parseApiError(res));

      setCancelOpen(false);

      await loadMyPlan({ force: true });
      await loadPlans({ force: true });
      await loadEstadoSuscripcion({ force: true });

      await openSubscriptionModal({ title: "Plan cancelado" });
      setMsg("Cancelación procesada.");
    } catch (e) {
      setMsg(e?.message || "Error al cancelar plan.");
    } finally {
      setCancelLoading(false);
    }
  }

  // ✅ reactivar suscripción (cancel_at_period_end=true y aún dentro del periodo)
  async function reactivateSubscription() {
    if (!VITE_REACTIVAR_SUSCRIPCION) {
      setMsg("Falta configurar VITE_REACTIVAR_SUSCRIPCION.");
      return;
    }

    setActionTitle("Reactivando suscripción…");
    setActionSub("Estamos reactivando tu plan. No cierres esta ventana.");
    setActionLoading(true);
    setMsg("");

    try {
      const url = joinUrl(VITE_APP_BACKEND, VITE_REACTIVAR_SUSCRIPCION);
      const res = await authFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      if (!res.ok) throw new Error(await parseApiError(res));

      await loadMyPlan({ force: true });
      await loadPlans({ force: true });
      await loadEstadoSuscripcion({ force: true });

      await openSubscriptionModal({ title: "Suscripción reactivada" });
      setMsg("Listo: tu suscripción fue reactivada.");
    } catch (e) {
      setMsg(e?.message || "Error al reactivar suscripción.");
    } finally {
      setActionLoading(false);
    }
  }

  // =========================
  // Confirm workflow (contratar / cambiar / renovar / reactivar)
  // =========================
  function openIntentConfirm({ tone = "default", title, description, confirmText, action }) {
    setIntentTone(tone);
    setIntentTitle(title);
    setIntentDesc(description);
    setIntentConfirmText(confirmText || "Continuar");
    setPendingAction(() => action);
    setIntentOpen(true);
  }

  async function handleIntentConfirm() {
    if (!pendingAction) return;
    setIntentLoading(true);
    try {
      await pendingAction();
      setIntentOpen(false);
    } finally {
      setIntentLoading(false);
    }
  }

  // =========================
  // UI actions
  // =========================
  async function handleChoosePlan(plan) {
    if (!plan?.id) return;
    if (plan?.activo === false) return;

    const chosenId = Number(plan.id);
    const currentId = myPlanPlanId != null ? Number(myPlanPlanId) : null;

    const chosenIsFree = chosenId === FREE_PLAN_ID;
    const chosenIsCurrent = currentId != null && chosenId === currentId;

    // ✅ si está cancelado al final del periodo y sigue vigente:
    // - si toca el plan actual => REACTIVAR
    // - si toca otro plan => CHECKOUT (nueva suscripción)
    if (shouldReactivate) {
      if (chosenIsCurrent) {
        openIntentConfirm({
          title: "Reactivar suscripción",
          description: (
            <div>
              Tu suscripción está programada para cancelarse al final del periodo.
              <div style={{ marginTop: 8 }}>
                <b>Vence:</b> {fmtDate(estadoSub?.fecha_fin)}
              </div>
              <div style={{ marginTop: 8, color: "var(--muted)" }}>
                Al reactivar, tu plan seguirá renovando automáticamente.
              </div>
            </div>
          ),
          confirmText: "Reactivar",
          action: async () => reactivateSubscription(),
        });
        return;
      }

      openIntentConfirm({
        title: "Contratar otro plan",
        description: (
          <div>
            Tienes una cancelación programada al final del periodo actual (vence{" "}
            <b>{fmtDate(estadoSub?.fecha_fin)}</b>).
            <div style={{ marginTop: 8 }}>
              Si continúas, iniciarás una <b>nueva suscripción</b> con el plan <b>{plan?.nombre}</b> por{" "}
              <b>{moneyMXN(plan?.precio)}</b>/mes.
            </div>
            <div style={{ marginTop: 8, color: "var(--muted)" }}>
              Serás redirigido a Stripe para completar el pago.
            </div>
          </div>
        ),
        confirmText: "Ir a pago",
        action: async () => goToStripeCheckout(plan),
      });
      return;
    }

    // click plan actual
    if (chosenIsCurrent) {
      if (isExpired && currentId != null && !isFreePlan) {
        openIntentConfirm({
          title: "Renovar plan",
          description: (
            <div>
              Se generará un cobro mensual para el plan <b>{plan?.nombre || "seleccionado"}</b> por{" "}
              <b>{moneyMXN(plan?.precio)}</b>.
              <div style={{ marginTop: 8, color: "var(--muted)" }}>
                Serás redirigido a Stripe para completar el pago.
              </div>
            </div>
          ),
          confirmText: "Renovar",
          action: async () => goToStripeCheckout(plan),
        });
      } else if (isExpired && isFreePlan) {
        setMsg("Estás en Free. Elige un plan de pago para contratar.");
      } else {
        await openSubscriptionModal({ title: "Tu suscripción" });
      }
      return;
    }

    // si estoy en free y elijo pago => checkout
    if (isFreePlan && !chosenIsFree) {
      openIntentConfirm({
        title: "Confirmar contratación",
        description: (
          <div>
            Contratarás el plan <b>{plan?.nombre}</b> con cobro mensual de{" "}
            <b>{moneyMXN(plan?.precio)}</b>.
            <div style={{ marginTop: 8, color: "var(--muted)" }}>
              Serás redirigido a Stripe para completar el pago.
            </div>
          </div>
        ),
        confirmText: "Ir a pago",
        action: async () => goToStripeCheckout(plan),
      });
      return;
    }

    // si ya pago y elijo otro => cambiar plan (confirm)
    openIntentConfirm({
      title: "Confirmar cambio de plan",
      description: (
        <div>
          Cambiarás al plan <b>{plan?.nombre}</b> por <b>{moneyMXN(plan?.precio)}</b>/mes.
          <div style={{ marginTop: 8, color: "var(--muted)" }}>
            El cambio se aplicará en el ciclo actual. Te mostraremos el detalle al finalizar.
          </div>
        </div>
      ),
      confirmText: "Cambiar plan",
      action: async () => changePlan(plan),
    });
  }

  async function handleRenewFromHero() {
    if (!myPlanPlanId) {
      setMsg("No se pudo detectar tu plan actual para renovar.");
      return;
    }
    if (isFreePlan) {
      setMsg("Estás en Free. Elige un plan de pago para contratar.");
      return;
    }

    const current = (Array.isArray(sortedPlans) ? sortedPlans : []).find(
      (p) => Number(p?.id) === Number(myPlanPlanId)
    );

    openIntentConfirm({
      title: "Renovar plan",
      description: (
        <div>
          Se generará un cobro mensual para el plan <b>{current?.nombre || myPlan?.nombre || "actual"}</b>{" "}
          por <b>{moneyMXN(current?.precio ?? myPlan?.precio)}</b>.
          <div style={{ marginTop: 8, color: "var(--muted)" }}>
            Serás redirigido a Stripe para completar el pago.
          </div>
        </div>
      ),
      confirmText: "Renovar",
      action: async () =>
        goToStripeCheckout(current || { id: myPlanPlanId, nombre: myPlan?.nombre, precio: myPlan?.precio }),
    });
  }

  async function handleOpenSubscription() {
    await openSubscriptionModal({ title: "Tu suscripción" });
  }

  async function handleReactivateFromHero() {
    openIntentConfirm({
      title: "Reactivar suscripción",
      description: (
        <div>
          Tu suscripción está programada para cancelarse al final del periodo.
          <div style={{ marginTop: 8 }}>
            <b>Vence:</b> {fmtDate(estadoSub?.fecha_fin)}
          </div>
          <div style={{ marginTop: 8, color: "var(--muted)" }}>
            Al reactivar, tu plan seguirá renovando automáticamente.
          </div>
        </div>
      ),
      confirmText: "Reactivar",
      action: async () => reactivateSubscription(),
    });
  }

  const anyOverlay = checkoutLoading || actionLoading;

  return (
    <section className="pp-wrap pp-wrap--dash pp-premium">
      {isInitialLoading && <FullPageLoader text="Cargando información de planes…" />}

      {/* Confirm cancelar */}
      <ConfirmModal
        open={cancelOpen}
        tone="danger"
        title="Cancelar plan"
        description={
          <div>
            Vas a cancelar tu suscripción.
            <div style={{ marginTop: 8 }}>
              <b>¿Deseas continuar?</b>
            </div>
          </div>
        }
        confirmText="Sí, cancelar"
        cancelText="No, volver"
        loading={cancelLoading}
        disabled={anyOverlay || intentLoading}
        onClose={() => (cancelLoading ? null : setCancelOpen(false))}
        onConfirm={cancelPlan}
      />

      {/* Confirm contratar / cambiar / renovar / reactivar */}
      <ConfirmModal
        open={intentOpen}
        tone={intentTone}
        title={intentTitle}
        description={intentDesc}
        confirmText={intentConfirmText}
        cancelText="Cancelar"
        loading={intentLoading}
        disabled={anyOverlay}
        onClose={() => (intentLoading ? null : setIntentOpen(false))}
        onConfirm={handleIntentConfirm}
      />

      {/* Modal detalle */}
      <SubscriptionDetailModal
        open={subModalOpen}
        onClose={() => setSubModalOpen(false)}
        detail={subModalDetail}
        title={subModalTitle}
      />

      {/* Overlay para checkout */}
      <ActionOverlay
        open={checkoutLoading}
        title="Preparando tu pago…"
        subtitle="Estamos creando tu sesión segura en Stripe. No cierres esta ventana."
      />

      {/* Overlay para cambiar/acciones */}
      <ActionOverlay open={actionLoading} title={actionTitle} subtitle={actionSub} />

      {/* toast error del modal */}
      {subModalOpen && subModalError ? (
        <div
          style={{
            position: "fixed",
            left: "50%",
            transform: "translateX(-50%)",
            bottom: 18,
            zIndex: 99999,
            maxWidth: 780,
            width: "calc(100% - 24px)",
            background: "rgba(255,255,255,.90)",
            border: "1px solid rgba(239,68,68,.25)",
            color: "#7f1d1d",
            borderRadius: 16,
            padding: "10px 12px",
            boxShadow: "0 20px 60px rgba(0,0,0,.18)",
            fontWeight: 800,
          }}
          role="alert"
        >
          {subModalError}
        </div>
      ) : null}

      {/* HEADER */}
      <header className="pp-header pp-header--dash" style={{ display: "flex", justifyContent: "space-between" }}>
        <div>
          <h2 className="pp-title">Planes</h2>
          <p className="pp-sub">Administra tu plan actual y cambia de nivel cuando tu operación crezca.</p>
        </div>

        <div className="pp-top-actions">
          <button
            type="button"
            className="pp-btn pp-btn--ghost"
            onClick={async () => {
              setMsg("");
              await loadPlans({ force: true });
              await loadMyPlan({ force: true });
              await loadEstadoSuscripcion({ force: true });
              setMsg("Planes actualizados.");
            }}
            disabled={plansLoading || myPlanLoading || estadoSubLoading || anyOverlay || cancelLoading || intentLoading}
            title="Recargar"
          >
            ↻
          </button>
        </div>
      </header>

      {!!err && <div className="pp-alert pp-alert--err">{err}</div>}
      {!!msg && <div className="pp-alert pp-alert--ok">{msg}</div>}

      {/* MI PLAN */}
      <section className="pp-myplan">
        <div className="pp-myhero">
          <div className="pp-myhero-top">
            <div className="pp-myhero-left">
              <div className="pp-myhero-badges">
                <span className="pp-pill pp-pill--green">
                  {myPlanLoading ? "Cargando…" : isExpired ? "Vencido" : "Activo"}
                </span>
                {!!myPlanPlanId && <span className="pp-pill">Plan actual</span>}

                {/* ✅ badge extra si está cancelado al fin del periodo */}
                {shouldReactivate ? <span className="pp-pill pp-pill--warn">Cancelación programada</span> : null}
              </div>

              <div className="pp-myhero-name">{myPlanLoading ? "Cargando…" : myPlan?.nombre || "—"}</div>
              <div className="pp-myhero-desc">{myPlanLoading ? " " : myPlan?.descripcion || " "}</div>

              {!!cycle && (
                <div className="pp-cycle">
                  <div className="pp-cycle-row">
                    <div className="pp-cycle-left">
                      <div className="pp-cycle-title">Estado de ciclo</div>
                      <div className="pp-cycle-sub">
                        {shouldReactivate ? "Cancelado al final del periodo" : cycle?.status || "—"}
                        {cycle && cycle.status !== "Vencido" ? <span className="pp-cycle-dot" aria-hidden /> : null}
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
                    <div className="pp-progress-bar" style={{ width: `${cycle?.pctVisual ?? 0}%` }} />
                  </div>

                  <div className="pp-cycle-foot">
                    <span>Inicio: {myPlan?.fecha_inicio_plan ? fmtDate(myPlan?.fecha_inicio_plan) : "estimado"}</span>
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
                  disabled={myPlanLoading || anyOverlay || cancelLoading || intentLoading}
                  onClick={handleOpenSubscription}
                >
                  Ver suscripción
                </button>

                {/* ✅ si está cancelado al final del periodo y sigue vigente => REACTIVAR */}
                {shouldReactivate ? (
                  <button
                    className="pp-btn pp-btn--primary"
                    type="button"
                    disabled={myPlanLoading || anyOverlay || cancelLoading || intentLoading}
                    onClick={handleReactivateFromHero}
                  >
                    Reactivar suscripción
                  </button>
                ) : null}

                {/* renovar sólo si vencido y NO free */}
                {isExpired && !isFreePlan ? (
                  <button
                    className="pp-btn pp-btn--primary"
                    type="button"
                    disabled={!myPlanPlanId || myPlanLoading || anyOverlay || cancelLoading || intentLoading}
                    onClick={handleRenewFromHero}
                  >
                    Renovar plan
                  </button>
                ) : null}

                {/* cancelar: si ya está cancelado al fin de ciclo, mejor no mostrar botón peligro */}
                {Number(myPlanPlanId) !== FREE_PLAN_ID && !shouldReactivate ? (
                  <button
                    className="pp-btn pp-btn--danger"
                    type="button"
                    disabled={!myPlanPlanId || myPlanLoading || anyOverlay || cancelLoading || intentLoading}
                    onClick={() => setCancelOpen(true)}
                  >
                    Cancelar plan
                  </button>
                ) : null}
              </div>

              {/* ✅ mini hint premium cuando hay cancelación programada */}
              {shouldReactivate ? (
                <div style={{ marginTop: 10, fontSize: 12, color: "var(--muted)", lineHeight: 1.35 }}>
                  Tu plan seguirá activo hasta <b>{fmtDate(estadoSub?.fecha_fin)}</b>. Reactiva para evitar que se cancele.
                </div>
              ) : null}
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
              <div className="pp-v">{myPlan?.conciliacion_automatica ? "Incluida" : "No incluida"}</div>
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
            <p>
              Free → Checkout. Si ya pagas → Cambiar plan. Si tienes cancelación programada → Reactivar (plan actual) o
              Contratar otro (checkout).
            </p>
          </div>
        </div>

        {plansLoading && <div className="pp-alert" style={{ marginTop: 12 }}>Cargando planes…</div>}

        {!plansLoading && sortedPlans.length === 0 && (
          <div className="pp-alert" style={{ marginTop: 12 }}>No hay planes disponibles.</div>
        )}

        <div className="pp-plans">
          {sortedPlans.map((plan) => {
            const isCurrent = myPlanPlanId != null && Number(plan?.id) === Number(myPlanPlanId);
            const inactive = plan?.activo === false;
            const isPopular = popularPlanId != null && plan?.id === popularPlanId;

            // ✅ CTA actualizado: reactivar vs contratar otro vs lógica normal
            const ctaLabel = isCurrent
              ? shouldReactivate
                ? "Reactivar"
                : isExpired && !isFreePlan
                ? "Renovar plan"
                : "Plan actual"
              : shouldReactivate
              ? "Contratar otro"
              : isFreePlan
              ? Number(plan?.id) === FREE_PLAN_ID
                ? "Plan actual"
                : "Contratar"
              : "Cambiar a este plan";

            return (
              <article
                key={plan?.id}
                className={[
                  "pp-card",
                  isPopular ? "pp-card--popular" : "",
                  isCurrent ? "is-current" : "",
                  inactive ? "is-inactive" : "",
                ].filter(Boolean).join(" ")}
              >
                <div className="pp-badges">
                  {isPopular && <div className="pp-badge">Más popular</div>}
                  {isCurrent && <div className="pp-badge pp-badge--green">Actual</div>}
                  {inactive && <div className="pp-badge pp-badge--muted">No disponible</div>}
                  {isCurrent && shouldReactivate ? <div className="pp-badge pp-badge--warn">Reactivar</div> : null}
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
                  <span className="pp-capacity-number">{plan?.limite_proveedores ?? "—"} proveedores</span>
                  <span className="pp-capacity-label">Capacidad</span>
                </div>

                <ul className="pp-features">
                  <li><span className="pp-check">✓</span> <span><b>{plan?.limite_usuarios ?? "—"}</b> usuarios</span></li>
                  <li><span className="pp-check">✓</span> <span>Conciliación automática <b>{plan?.conciliacion_automatica ? "incluida" : "no incluida"}</b></span></li>
                  <li><span className="pp-check">✓</span> <span>Estado: <b>{inactive ? "No disponible" : "Disponible"}</b></span></li>
                </ul>

                <div className="pp-card-foot">
                  <button
                    className={["pp-cta", isPopular ? "pp-cta--primary" : ""].filter(Boolean).join(" ")}
                    type="button"
                    disabled={inactive || myPlanLoading || anyOverlay || cancelLoading || intentLoading}
                    onClick={() => handleChoosePlan(plan)}
                    style={isCurrent && !(isExpired && !isFreePlan) && !shouldReactivate ? { background: "var(--dark)", color: "#fff" } : undefined}
                  >
                    {anyOverlay ? "Procesando…" : ctaLabel}
                  </button>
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
                      <th key={p?.id} scope="col" className={activeCompareId === p?.id ? "is-active" : ""}>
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
                            {isBool ? (
                              value ? <span className="pp-comp-check">✓</span> : <span className="pp-comp-dash">—</span>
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
