// src/components/Hero.jsx
import { useState, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Eye,
  EyeOff,
  Building2,
  UserRound,
  BadgeCheck,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../dashboard/context/AuthContext";
import config from "../dashboard/utils/config";
import Loader from "../../src/dashboard/components/Loader"

const { VITE_APP_BACKEND, VITE_REGISTRAR_USUARIO, VITE_SEND_FORGOT_PASSWORD } =
  config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}

const MIN_PASSWORD_LENGTH = 10;

const PLAN_ID_MAP = {
  starter: 2,
  pro: 3,
  enterprise: 4,
  basic: 1,
};

const DEFAULT_PLAN_ID = 5;

function isStrongPassword(password = "") {
  if (!password || password.length < MIN_PASSWORD_LENGTH) return false;
  if (!/[A-Z]/.test(password)) return false;
  if (!/[a-z]/.test(password)) return false;
  if (!/\d/.test(password)) return false;
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) return false;
  return true;
}

function passwordRules(pw = "") {
  return {
    len: pw.length >= MIN_PASSWORD_LENGTH,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /\d/.test(pw),
    special: /[!@#$%^&*(),.?":{}|<>]/.test(pw),
  };
}

function getFriendlyErrorMessage(error) {
  if (!error) return "Ocurrió un error inesperado.";
  const raw =
    typeof error === "string"
      ? error
      : error.message || "Ocurrió un error inesperado.";

  let msg = raw;
  const jsonMatch = raw.match(/\{.*\}$/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (typeof parsed === "string") msg = parsed;
      else if (parsed.detail) msg = parsed.detail;
      else if (parsed.message) msg = parsed.message;
    } catch {}
  }
  return msg.replace(/^Error:\s*/i, "").trim();
}

/** ✅ Circulitos verdes premium */
function RuleDot({ ok, label }) {
  return (
    <div className="ax-pw-rule">
      <span className={"ax-pw-dot " + (ok ? "is-ok" : "")} />
      <span className={"ax-pw-text " + (ok ? "is-ok" : "")}>{label}</span>
    </div>
  );
}

/** ✅ RFC helpers */
function normalizeRfc(rfc = "") {
  return (rfc || "").toUpperCase().replace(/\s+/g, "").trim();
}

function rfcRules(tipoPersona, rfcRaw) {
  const rfc = normalizeRfc(rfcRaw);
  const isMoral = tipoPersona === "moral";
  const isFisica = tipoPersona === "fisica";

  const lenOk = isMoral
    ? rfc.length === 12
    : isFisica
    ? rfc.length === 13
    : false;

  const moralPattern = /^[A-Z&Ñ]{3}\d{6}[A-Z0-9]{3}$/;
  const fisicaPattern = /^[A-Z&Ñ]{4}\d{6}[A-Z0-9]{3}$/;

  const patternOk = isMoral
    ? moralPattern.test(rfc)
    : isFisica
    ? fisicaPattern.test(rfc)
    : false;

  const datePartOk = (() => {
    if (!lenOk) return false;
    const yymmdd = isMoral ? rfc.slice(3, 9) : rfc.slice(4, 10);
    if (!/^\d{6}$/.test(yymmdd)) return false;
    const mm = parseInt(yymmdd.slice(2, 4), 10);
    const dd = parseInt(yymmdd.slice(4, 6), 10);
    if (!(mm >= 1 && mm <= 12)) return false;
    if (!(dd >= 1 && dd <= 31)) return false;
    return true;
  })();

  const ok = !!tipoPersona && lenOk && patternOk && datePartOk;
  return { normalized: rfc, lenOk, patternOk, datePartOk, ok };
}

const PLAN_LABEL_BY_ID = {
  1: "basic",
  2: "starter",
  3: "pro",
  4: "enterprise",
  5: "trial",
};


export default function Hero() {
  const {
    login,
    isAuthenticated,
    loading: loginLoading,
    accessToken,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [isRedirectionActive, setIsRedirectionActive] = useState(false);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [registerStep, setRegisterStep] = useState(1); // 1 cuenta, 2 persona, 3 datos
  const [selectedPlan, setSelectedPlan] = useState(null); // "starter" | "pro" | "enterprise" | null
  const [selectedPlanId, setSelectedPlanId] = useState(null); // number | null
  

  // --- Login state ---
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // --- Registro: usuario ---
  const [regNombre, setRegNombre] = useState("");
  const [regApellidos, setRegApellidos] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regTelefono, setRegTelefono] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regPassword2, setRegPassword2] = useState("");

  // --- Registro: persona/empresa ---
  const [tipoPersona, setTipoPersona] = useState(""); // "moral" | "fisica"
  const [tenantRfc, setTenantRfc] = useState("");
  const [tenantNombreComercial, setTenantNombreComercial] = useState("");
  const [tenantRazonSocial, setTenantRazonSocial] = useState("");

  // UI
  const [showPass, setShowPass] = useState(false);
  const [err, setErr] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [registerLoading, setRegisterLoading] = useState(false);
  // Login Loading Local (para no depender del loading global lento)
  const [localLoginLoading, setLocalLoginLoading] = useState(false);

  // Forgot-password modal
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotMsg, setForgotMsg] = useState("");
  const [forgotErr, setForgotErr] = useState("");

  const goToStripeCheckout = async (planId, tokenOverride) => {
  setStripeLoading(true); // ✅ bloquea UI antes de pedir checkout

  try {
    const tokenToUse = tokenOverride || accessToken;
    const url = joinUrl(VITE_APP_BACKEND, `/api/v1/planes/${planId}/checkout`);

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokenToUse}`,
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

    // ✅ aquí ya redirige y no verás la landing porque el overlay está activo
    window.location.href = checkoutUrl;
  } catch (err) {
    setStripeLoading(false); // ✅ si falla, quita overlay y muestra error
    throw err;
  }
};



 


  // ✅ 1. NUEVA FUNCIÓN PARA MANEJAR EL CLIC DEL BOTÓN PRINCIPAL
  const handleMainAction = () => {
    if (isAuthenticated) {
      // Si está autenticado -> Dashboard
      navigate("/app");
    } else {
      // Si NO está autenticado -> Vista del PDF
      // Asegúrate de crear esta ruta "/ver-demo" en tu App.jsx o router
      navigate("/doc/demo");
    }
  };

  //if (isAuthenticated) return <Navigate to="/app" replace />;

  // ⏱️ Autocerrar errores a los 5 segundos
  // ⏱️ Autocerrar errores
  useEffect(() => {
    if (!err) return;
    const t = setTimeout(() => setErr(""), 4000);
    return () => clearTimeout(t);
  }, [err]);

  useEffect(() => {
  if (!stripeLoading) return;
  const prev = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  return () => {
    document.body.style.overflow = prev;
  };
}, [stripeLoading]);

 useEffect(() => {
  const params = new URLSearchParams(location.search);

  const planIdParam = params.get("planId"); // numérico
  const m = params.get("mode"); // login/register

  if (planIdParam) {
    const n = Number(planIdParam);
    if (!Number.isNaN(n)) {
      setSelectedPlanId(n);

      // ✅ Para que vuelva a aparecer en el UI
      const label = PLAN_LABEL_BY_ID[n] || `plan-${n}`;
      setSelectedPlan(label);

      setMode("register");
      setRegisterStep(1);
      setErr("");
      setSuccessMsg("");
      return;
    }
  }

  // ✅ si no viene planId, limpia selección
  setSelectedPlanId(null);
  setSelectedPlan(null);

  if (m === "register") {
    setMode("register");
    setRegisterStep(1);
  } else if (m === "login") {
    setMode("login");
    setRegisterStep(1);
  }
}, [location.search]);


  /* ========= Step 1: reglas password con dots ========= */
  const pwRules = useMemo(() => passwordRules(regPassword), [regPassword]);
  const pwMatch =
    regPassword.trim().length > 0 &&
    regPassword2.trim().length > 0 &&
    regPassword === regPassword2;

  /* =============== LOGIN =============== */
 const onLoginSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setSuccessMsg("");
    setLocalLoginLoading(true); // Usamos loading local para feedback visual inmediato

    try {
      // 1. Activamos la intención de redirigir ANTES de login
      // Si el planId existe, no activamos redirección a /app, sino a stripe
      if (!selectedPlanId) {
        setIsRedirectionActive(true); 
      }

      // 2. Llamamos a login. En cuanto Context haga persistSession,
      // el useEffect de arriba detectará (auth=true && redirect=true) y navegará.
      // NO esperamos a que termine la promesa (await) para navegar.
      const loginPromise = login({ email, password });
      
      // Solo esperamos si hay plan seleccionado para hacer el checkout manual
      if (selectedPlanId) {
        await loginPromise; // Aquí sí esperamos para asegurar token
        await goToStripeCheckout(selectedPlanId);
      } else {
        // Si no hay plan, el useEffect se encarga.
        // Capturamos error de la promesa "en segundo plano" por si falla credenciales
        loginPromise.catch(error => {
           setIsRedirectionActive(false); // Cancelamos redirección si falla
           setLocalLoginLoading(false);
           setErr(getFriendlyErrorMessage(error));
        });
      }

    } catch (error) {
      // Catch sincrónico (raro aquí, pero por seguridad)
      setIsRedirectionActive(false);
      setLocalLoginLoading(false);
      setErr(getFriendlyErrorMessage(error));
    }
  };

  /* =============== REGISTRO: STEP 1 -> STEP 2 =============== */
  const handleNextRegisterStep = (e) => {
    e.preventDefault();
    setErr("");
    setSuccessMsg("");

    const passwordsMatch =
      regPassword && regPassword2 && regPassword === regPassword2;
    const strong = isStrongPassword(regPassword);

    if (!regNombre || !regApellidos || !regEmail || !regTelefono) {
      setErr("Por favor completa todos los datos de tu cuenta.");
      return;
    }

    if (!passwordsMatch) {
      setErr("Las contraseñas no coinciden.");
      return;
    }

    if (!strong) {
      setErr(
        `Tu contraseña no cumple los requisitos mínimos (longitud ${MIN_PASSWORD_LENGTH}, mayúscula, minúscula, número y carácter especial).`
      );
      return;
    }

    setRegisterStep(2);
  };

  /* =============== REGISTRO: STEP 2 -> STEP 3 =============== */
  const handleNextPersonaStep = (e) => {
    e.preventDefault();
    setErr("");
    setSuccessMsg("");

    if (!tipoPersona) {
      setErr("Selecciona si eres Persona Física o Persona Moral.");
      return;
    }

    if (tipoPersona === "fisica") {
      setTenantRazonSocial("");
    }
    const emailOk = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(
      (regEmail || "").trim()
    );
    if (!emailOk) {
      setErr("Ingresa un correo válido (ej: usuario@dominio.com).");
      return;
    }

    setRegisterStep(3);
  };

  /* =============== REGISTRO FINAL (STEP 3) =============== */
  const rfcCheck = useMemo(
    () => rfcRules(tipoPersona, tenantRfc),
    [tipoPersona, tenantRfc]
  );

  const onRegisterSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setSuccessMsg("");

    if (!tipoPersona) {
      setErr("Selecciona tipo de persona.");
      return;
    }

    if (!tenantRfc) {
      setErr("El RFC es obligatorio.");
      return;
    }

    if (!rfcCheck.ok) {
      setErr(
        tipoPersona === "moral"
          ? "RFC inválido: Persona Moral debe ser de 12 caracteres y formato correcto."
          : "RFC inválido: Persona Física debe ser de 13 caracteres y formato correcto."
      );
      return;
    }

    if (tipoPersona === "moral" && !tenantRazonSocial) {
      setErr("La razón social es obligatoria para Persona Moral.");
      return;
    }

    try {
      setRegisterLoading(true);
      if(!selectedPlanId) setIsRedirectionActive(true);

      const registerUrl = joinUrl(VITE_APP_BACKEND, VITE_REGISTRAR_USUARIO);
      const fullName = `${regNombre} ${regApellidos}`.trim();

      const planIdToSend =
        selectedPlan && PLAN_ID_MAP[selectedPlan]
          ? PLAN_ID_MAP[selectedPlan]
          : DEFAULT_PLAN_ID;

      const registerBody = {
        nombre: regNombre,
        apellidos: regApellidos,
        email: regEmail,
        password: regPassword,
        telefono: regTelefono,

        tipo_persona: tipoPersona,
        rfc: rfcCheck.normalized,
        razon_social: tipoPersona === "moral" ? tenantRazonSocial : fullName,
        nombre_comercial:
          tipoPersona === "moral"
            ? tenantNombreComercial || tenantRazonSocial
            : tenantNombreComercial || fullName,

        // plan_id: planIdToSend, // ✅ antes: DEFAULT_PLAN_ID
      };

      const regRes = await fetch(registerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(registerBody),
      });

      if (!regRes.ok) {
        const txt = await regRes.text().catch(() => "");
        throw new Error(txt || `Error al registrar (HTTP ${regRes.status})`);
      }

      // ✅ 1) login y guardamos response (trae access_token)
      const loginRes = await login({ email: regEmail, password: regPassword });

      setSuccessMsg("Cuenta creada. Redirigiendo a pago…");

      // ✅ 2) si venías desde Pricing con planId -> checkout Stripe
      if (selectedPlanId) {
        await goToStripeCheckout(selectedPlanId, loginRes?.access_token);
        return; // 👈 importantísimo para que NO haga navigate("/app")
      }

      // ✅ 3) si no hay plan, entra normal al dashboard
      navigate("/app/plan", { replace: true });

      setRegPassword("");
      setRegPassword2("");
    } catch (error) {
      console.error(error);
      setErr(getFriendlyErrorMessage(error));
    } finally {
      setRegisterLoading(false);
    }
  };

  /* =============== FORGOT PASSWORD =============== */
  async function handleForgotSubmit(e) {
    e.preventDefault();
    if (!forgotEmail || forgotSending) return;

    try {
      setForgotSending(true);
      setForgotErr("");
      setForgotMsg("");

      const url = joinUrl(VITE_APP_BACKEND, VITE_SEND_FORGOT_PASSWORD);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(
          txt || `No se pudo enviar el correo (HTTP ${res.status})`
        );
      }

      setForgotMsg(
        "Si el correo existe en Cumplia, te enviaremos un enlace para restablecer tu contraseña."
      );
    } catch (err2) {
      setForgotErr(err2.message || "Error al enviar el correo.");
    } finally {
      setForgotSending(false);
    }
  }

  /* ========= Cálculos UI ========= */
  const isPasswordSecure = isStrongPassword(regPassword);
  const passwordsDontMatch =
    regPassword && regPassword2 && regPassword !== regPassword2;
  const hasUserData = regNombre && regApellidos && regEmail && regTelefono;
  const emailOk = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(
    (regEmail || "").trim()
  );

  const canGoNext =
    hasUserData &&
    regPassword &&
    regPassword2 &&
    regPassword === regPassword2 &&
    isPasswordSecure &&
    !registerLoading &&
    emailOk;

    useEffect(() => {
    if (isAuthenticated && isRedirectionActive) {
      navigate("/app", { replace: true });
    }
  }, [isAuthenticated, isRedirectionActive, navigate]);

  /* =============== UI: LOGIN FORM =============== */
  const renderLoginForm = () => (
    <form onSubmit={onLoginSubmit}>
      <p className="login-subtitle">Inicia sesión para continuar</p>

      <label>Correo electrónico</label>
      <input
        type="email"
        placeholder="tu@empresa.com"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />

      <label>Contraseña</label>
      <div className="password-wrapper">
        <input
          type={showPass ? "text" : "password"}
          placeholder="••••••••"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <span className="toggle-eye" onClick={() => setShowPass((v) => !v)}>
          {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
        </span>
      </div>

      <div className="row">
        <label className="checkbox">
          <input type="checkbox" /> Recordarme
        </label>

        <button
          type="button"
          className="small"
          style={{
            color: "#6b7280",
            textDecoration: "underline",
            background: "transparent",
            border: "none",
            padding: 0,
            cursor: "pointer",
          }}
          onClick={() => {
            setShowForgotModal(true);
            setForgotErr("");
            setForgotMsg("");
            setForgotEmail(email || "");
          }}
        >
          ¿Olvidaste tu contraseña?
        </button>
      </div>

      <button className="btn block dark" disabled={loginLoading}>
        {loginLoading ? "Ingresando..." : "Iniciar sesión"}
      </button>

      <p className="small center" style={{ marginTop: "15px" }}>
        ¿Nuevo en Cumplia?{" "}
        <button
          type="button"
          className="ax-link"
          style={{
            border: "none",
            background: "transparent",
            padding: 0,
            color: "#7fbf3a",
            textDecoration: "underline",
            cursor: "pointer",
          }}
          onClick={() => {
            setMode("register");
            setRegisterStep(1);
            setErr("");
            setSuccessMsg("");
          }}
        >
          Crear cuenta
        </button>
      </p>
    </form>
  );

  /* =============== UI: REGISTRO FORM (3 PASOS) =============== */
  const renderRegisterForm = () => (
    <form
      onSubmit={
        registerStep === 1
          ? handleNextRegisterStep
          : registerStep === 2
          ? handleNextPersonaStep
          : onRegisterSubmit
      }
    >
      {selectedPlan && (
        <div
          style={{
            marginBottom: 10,
            padding: "8px 10px",
            borderRadius: 12,
            background: "rgba(34,197,94,.12)",
            border: "1px solid rgba(34,197,94,.25)",
            fontSize: 12,
            fontWeight: 800,
            color: "#14532d",
          }}
        >
          Plan seleccionado:{" "}
          <span style={{ textTransform: "capitalize" }}>{selectedPlan}</span>
        </div>
      )}
      <p className="login-subtitle">
        {registerStep === 1
          ? "Crea tu cuenta"
          : registerStep === 2
          ? "Selecciona tu tipo de persona"
          : "Configura tus datos fiscales"}
      </p>

      {/* Stepper suave */}
      <div className="register-steps">
        <div
          className={`step ${registerStep === 1 ? "is-active" : ""} ${
            registerStep > 1 ? "is-done" : ""
          }`}
        >
          <div className="step-circle">1</div>
          <div className="step-label">Cuenta</div>
        </div>
        <div
          className={`step ${registerStep === 2 ? "is-active" : ""} ${
            registerStep > 2 ? "is-done" : ""
          }`}
        >
          <div className="step-circle">2</div>
          <div className="step-label">Persona</div>
        </div>
        <div className={`step ${registerStep === 3 ? "is-active" : ""}`}>
          <div className="step-circle">3</div>
          <div className="step-label">Datos</div>
        </div>
      </div>

      {/* STEP 1 */}
      {registerStep === 1 && (
        <>
          <label>Nombre</label>
          <input
            type="text"
            placeholder="Juan"
            required
            value={regNombre}
            onChange={(e) => setRegNombre(e.target.value)}
          />

          <label>Apellidos</label>
          <input
            type="text"
            placeholder="Pérez López"
            required
            value={regApellidos}
            onChange={(e) => setRegApellidos(e.target.value)}
          />

          <label>Teléfono</label>
          <input
            type="tel"
            placeholder="+52 55 5123 4567"
            required
            value={regTelefono}
            onChange={(e) => setRegTelefono(e.target.value)}
          />

          <label>Correo electrónico</label>
          <input
            type="email"
            placeholder="usuario@ejemplo.com"
            required
            value={regEmail}
            onChange={(e) => setRegEmail(e.target.value)}
          />

          {/* CONTRASEÑA */}
          <label>Contraseña</label>
          <div className="password-wrapper">
            <input
              type={showPass ? "text" : "password"}
              placeholder="••••••••"
              required
              value={regPassword}
              onChange={(e) => setRegPassword(e.target.value)}
              style={{
                borderColor:
                  regPassword.length > 0 && !isPasswordSecure
                    ? "#ef4444"
                    : undefined,
              }}
            />
            <span className="toggle-eye" onClick={() => setShowPass((v) => !v)}>
              {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
            </span>
          </div>

          <label>Repetir contraseña</label>
          <input
            type={showPass ? "text" : "password"}
            placeholder="••••••••"
            required
            value={regPassword2}
            onChange={(e) => setRegPassword2(e.target.value)}
            style={{
              borderColor:
                passwordsDontMatch && regPassword2.length > 0
                  ? "#ef4444"
                  : undefined,
            }}
          />

          {/* ✅ Caja premium con dots */}
          <div className="ax-pw-box">
            <div className="ax-pw-title">
              <span className="ax-pw-title-ic">
                <ShieldCheck size={16} />
              </span>
              Requisitos de contraseña
            </div>
            <div className="ax-pw-rules">
              <RuleDot
                ok={pwRules.len}
                label={`Mínimo ${MIN_PASSWORD_LENGTH} caracteres`}
              />
              <RuleDot ok={pwRules.upper} label="Una mayúscula" />
              <RuleDot ok={pwRules.lower} label="Una minúscula" />
              <RuleDot ok={pwRules.number} label="Un número" />
              <RuleDot ok={pwRules.special} label="Un carácter especial" />
              <RuleDot ok={pwMatch} label="Coinciden" />
            </div>
          </div>

          <button
            style={{
              marginTop: "15px",
              background: canGoNext ? "var(--dark)" : "#9ca3af",
              cursor: canGoNext ? "pointer" : "not-allowed",
            }}
            className="btn block dark"
            type="submit"
            disabled={!canGoNext}
          >
            {registerLoading ? "Validando..." : "Continuar"}
          </button>
        </>
      )}

      {/* STEP 2: SELECTOR PREMIUM (CLARITO) */}
      {registerStep === 2 && (
        <>
          <div className="ax-persona-head">
            <div className="ax-persona-title">Tipo de persona</div>
            <div className="ax-persona-sub">
              Elige una opción para configurar tus datos fiscales.
            </div>
          </div>

          <div className="ax-persona-grid ax-persona-grid--light">
            <button
              type="button"
              className={
                "ax-persona-card ax-persona-card--light " +
                (tipoPersona === "moral" ? "is-selected" : "")
              }
              onClick={() => setTipoPersona("moral")}
            >
              <div className="ax-persona-top">
                <div className="ax-persona-ic ax-persona-ic--light ax-persona-ic--moral">
                  <Building2 size={18} />
                </div>
                <div className="ax-persona-badge ax-persona-badge--light">
                  {tipoPersona === "moral" ? <BadgeCheck size={16} /> : null}
                </div>
              </div>

              <div className="ax-persona-kicker ax-persona-kicker--dark">
                Persona
              </div>
              <div className="ax-persona-name ax-persona-name--dark">Moral</div>

              <div className="ax-persona-rules">
                <RuleDot
                  ok={tipoPersona === "moral"}
                  label="Empresa / organización"
                />
                <RuleDot
                  ok={tipoPersona === "moral"}
                  label="RFC 12 caracteres"
                />
                <RuleDot
                  ok={tipoPersona === "moral"}
                  label="Razón social obligatoria"
                />
              </div>
            </button>

            <button
              type="button"
              className={
                "ax-persona-card ax-persona-card--light " +
                (tipoPersona === "fisica" ? "is-selected" : "")
              }
              onClick={() => setTipoPersona("fisica")}
            >
              <div className="ax-persona-top">
                <div className="ax-persona-ic ax-persona-ic--light ax-persona-ic--fisica">
                  <UserRound size={18} />
                </div>
                <div className="ax-persona-badge ax-persona-badge--light">
                  {tipoPersona === "fisica" ? <BadgeCheck size={16} /> : null}
                </div>
              </div>

              <div className="ax-persona-kicker ax-persona-kicker--dark">
                Persona
              </div>
              <div className="ax-persona-name ax-persona-name--dark">
                Física
              </div>

              <div className="ax-persona-rules">
                <RuleDot
                  ok={tipoPersona === "fisica"}
                  label="Cuenta personal"
                />
                <RuleDot
                  ok={tipoPersona === "fisica"}
                  label="RFC 13 caracteres"
                />
                <RuleDot
                  ok={tipoPersona === "fisica"}
                  label="Nombre fiscal automático"
                />
              </div>
            </button>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", marginTop: "15px" }}>
            <button
              type="button"
              className="btn"
              style={{ flex: 1, background: "#f3f4f6", color: "#111827" }}
              onClick={() => setRegisterStep(1)}
              disabled={registerLoading}
            >
              ← Atrás
            </button>

            <button
              className="btn dark"
              style={{ flex: 1 }}
              type="submit"
              disabled={!tipoPersona || registerLoading}
            >
              Continuar
            </button>
          </div>
        </>
      )}

      {/* STEP 3 */}
      {registerStep === 3 && (
        <>
          {/* ✅ Arriba: tipo de persona elegido */}
          <div className="ax-step3-pill">
            <span className="ax-step3-pill-ic">
              {tipoPersona === "moral" ? (
                <Building2 size={16} />
              ) : (
                <UserRound size={16} />
              )}
            </span>
            {tipoPersona === "moral" ? "Persona Moral" : "Persona Física"}
          </div>

          <label>RFC</label>
          <input
            type="text"
            placeholder={
              tipoPersona === "moral" ? "EMP800101XXX" : "GARC900101ABC"
            }
            required
            value={tenantRfc}
            onChange={(e) => setTenantRfc(normalizeRfc(e.target.value))}
            style={{
              borderColor:
                tenantRfc.length > 0 && !rfcCheck.ok ? "#ef4444" : undefined,
            }}
          />

          {/* ✅ Caja RFC CLARA / HOMOGÉNEA */}
          <div className="ax-pw-box ax-rfc-box--light">
            <div className="ax-pw-title">
              <span className="ax-pw-title-ic">
                <BadgeCheck size={16} />
              </span>
              Validación RFC
            </div>
            <div className="ax-pw-rules">
              <RuleDot
                ok={rfcCheck.lenOk}
                label={
                  tipoPersona === "moral"
                    ? "12 caracteres (Moral)"
                    : "13 caracteres (Física)"
                }
              />
              <RuleDot ok={rfcCheck.patternOk} label="Formato correcto" />
              <RuleDot ok={rfcCheck.datePartOk} label="Fecha válida (YYMMDD)" />
            </div>
          </div>

          {tipoPersona === "moral" ? (
            <>
              <label>Razón social</label>
              <input
                type="text"
                placeholder="Mi Empresa Demo S.A. de C.V."
                required
                value={tenantRazonSocial}
                onChange={(e) => setTenantRazonSocial(e.target.value)}
              />

              <label>Nombre comercial (opcional)</label>
              <input
                type="text"
                placeholder="Mi Empresa Demo"
                value={tenantNombreComercial}
                onChange={(e) => setTenantNombreComercial(e.target.value)}
              />
            </>
          ) : (
            <>
              <div className="ax-fiscal-hint">
                <strong>Nombre fiscal:</strong>{" "}
                {(regNombre + " " + regApellidos).trim() || "—"} <br />
                <span>(Se toma automáticamente de tu cuenta)</span>
              </div>

              <label style={{ marginTop: 12 }}>
                Nombre comercial (opcional)
              </label>
              <input
                type="text"
                placeholder="Tu marca / alias (opcional)"
                value={tenantNombreComercial}
                onChange={(e) => setTenantNombreComercial(e.target.value)}
              />
            </>
          )}

          <div style={{ display: "flex", gap: "0.5rem", marginTop: "15px" }}>
            <button
              type="button"
              className="btn"
              style={{ flex: 1, background: "#f3f4f6", color: "#111827" }}
              onClick={() => setRegisterStep(2)}
              disabled={registerLoading}
            >
              ← Atrás
            </button>
            <button
              className="btn dark"
              style={{ flex: 1 }}
              type="submit"
              disabled={
                registerLoading ||
                !rfcCheck.ok ||
                (tipoPersona === "moral" && !tenantRazonSocial)
              }
            >
              {registerLoading ? "Creando cuenta..." : "Crear cuenta"}
            </button>
          </div>
        </>
      )}

      <p className="small center" style={{ marginTop: "15px" }}>
        ¿Ya tienes cuenta?{" "}
        <button
          type="button"
          className="ax-link"
          style={{
            border: "none",
            background: "transparent",
            padding: 0,
            color: "#7fbf3a",
            textDecoration: "underline",
            cursor: "pointer",
          }}
          onClick={() => {
            setMode("login");
            setRegisterStep(1);
            setErr("");
            setSuccessMsg("");
            navigate({ pathname: location.pathname, search: "" }, { replace: true });
          }}
        >
          Inicia sesión
        </button>
      </p>

      {/* ✅ Estilos premium homogéneos */}
      <style>{`
        /* ========== Dots + boxes (homogéneo) ========== */
        .ax-pw-box{
          margin-top:12px;
          border:1px solid rgba(34,197,94,.28);
          background: linear-gradient(180deg, rgba(34,197,94,.10), rgba(255,255,255,.92));
          border-radius:16px;
          padding:12px;
        }
        .ax-pw-title{
          display:flex;
          align-items:center;
          gap:8px;
          font-weight:900;
          font-size:13px;
          margin-bottom:8px;
          color:#111827;
        }
        .ax-pw-title-ic{
          width:26px; height:26px;
          border-radius:10px;
          display:grid;
          place-items:center;
          border:1px solid rgba(34,197,94,.25);
          background: rgba(34,197,94,.10);
          color:#14532d;
        }
        .ax-pw-rules{
          display:grid;
          grid-template-columns: 1fr 1fr;
          gap:8px 12px;
        }
        .ax-pw-rule{ display:flex; align-items:center; gap:10px; }
        .ax-pw-dot{
          width:12px; height:12px; border-radius:999px;
          background:#e5e7eb;
          box-shadow: inset 0 0 0 1px rgba(31,41,55,.10);
          transition: transform .18s ease, background .18s ease, box-shadow .18s ease;
        }
        .ax-pw-dot.is-ok{
          background: #22c55e;
          box-shadow: 0 10px 24px rgba(34,197,94,.22);
          transform: scale(1.08);
        }
        .ax-pw-text{
          font-size:12px;
          color:#6b7280;
          transition: color .18s ease;
          font-weight:650;
        }
        .ax-pw-text.is-ok{
          color:#14532d;
          font-weight:900;
        }
        @media (max-width:520px){
          .ax-pw-rules{ grid-template-columns: 1fr; }
        }

        /* ========== Step 2 (cards claras) ========== */
        .ax-persona-head{ margin: 8px 0 10px; }
        .ax-persona-title{
          font-weight: 950;
          color: #111827; /* 👈 más oscuro */
          font-size: 1rem;
        }
        .ax-persona-sub{
          font-size: .85rem;
          color: #6b7280;
          margin-top: 2px;
        }
        .ax-persona-grid{
          display:grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
          margin-top: 10px;
        }
        .ax-persona-card--light{
          text-align:left;
          border: 1px solid rgba(17,24,39,.10);
          background: #ffffff;
          border-radius: 18px;
          padding: 14px;
          cursor:pointer;
          color: #111827;
          position:relative;
          overflow:hidden;
          box-shadow: 0 18px 40px rgba(17,24,39,.06);
          transition: transform .15s ease, border-color .15s ease, box-shadow .15s ease;
        }
        .ax-persona-card--light:hover{
          transform: translateY(-2px);
          border-color: rgba(34,197,94,.35);
          box-shadow: 0 22px 54px rgba(34,197,94,.10);
        }
        .ax-persona-card--light.is-selected{
          border-color: rgba(34,197,94,.65);
          box-shadow: 0 26px 70px rgba(34,197,94,.14);
        }
        .ax-persona-card--light::before{
          content:"";
          position:absolute;
          right:-120px;
          top:-120px;
          width: 260px;
          height: 260px;
          border-radius: 999px;
          background: radial-gradient(circle at 30% 30%, rgba(34,197,94,.18), rgba(34,197,94,0));
          pointer-events:none;
        }

        .ax-persona-top{
          display:flex;
          align-items:flex-start;
          justify-content:space-between;
          margin-bottom: 10px;
        }
        .ax-persona-ic--light{
          width: 42px;
          height: 42px;
          border-radius: 14px;
          display:grid;
          place-items:center;
          border: 1px solid rgba(17,24,39,.10);
          background: linear-gradient(180deg, rgba(34,197,94,.10), rgba(255,255,255,.92));
          color:#14532d;
        }
        .ax-persona-ic--fisica{
          background: linear-gradient(180deg, rgba(59,130,246,.10), rgba(255,255,255,.92));
          color:#1e3a8a;
        }
        .ax-persona-badge--light{
          color: rgba(34,197,94,.95);
        }

        .ax-persona-kicker--dark{
          font-size: .78rem;
          color: #6b7280;
          font-weight: 800;
        }
        .ax-persona-name--dark{
          font-size: 1.1rem;
          font-weight: 950;
          margin-top: 2px;
          color: #111827;
        }

        @media (max-width: 860px){
          .ax-persona-grid{ grid-template-columns: 1fr; }
        }

        /* ========== Step 3 pill (tipo persona) ========== */
        .ax-step3-pill{
          display:flex;
          align-items:center;
          gap:10px;
          padding:10px 12px;
          border-radius:999px;
          border:1px solid rgba(34,197,94,.25);
          background: linear-gradient(180deg, rgba(34,197,94,.10), rgba(255,255,255,.92));
          color:#111827;
          font-weight:950;
          margin: 4px 0 12px;
        }
        .ax-step3-pill-ic{
          width:28px; height:28px;
          border-radius:999px;
          display:grid;
          place-items:center;
          border:1px solid rgba(34,197,94,.22);
          background: rgba(34,197,94,.10);
          color:#14532d;
        }

        /* Step 3: fiscal hint */
        .ax-fiscal-hint{
          margin-top:10px;
          border-radius:12px;
          padding:10px 12px;
          background: rgba(34,197,94,.08);
          border:1px solid rgba(34,197,94,.22);
          color:#111827;
          font-size:.85rem;
        }
        .ax-fiscal-hint span{ color:#6b7280; }

        /* Ajuste específico: la caja RFC usa mismo look */
        .ax-rfc-box--light{
          border-color: rgba(34,197,94,.28);
        }
          
      `}</style>
    </form>
  );

  const scrollToPlans = (e) => {
    e.preventDefault(); // Evita que la URL cambie bruscamente
    const element = document.getElementById("planes");
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };


  return (
    <section
      className="hero"
      // 🟢 CAMBIO CLAVE 1: Forzamos display flex y column para anular cualquier Grid CSS
      style={
        isAuthenticated
          ? {
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              marginTop: "0",
              marginBottom: "0",
              alignItems: "center",
              textAlign: "center",
              minHeight: "60vh", // Asegura que tenga buena altura vertical
            }
          : {}
      }
    >
      <div
        className="hero-copy"
        // 🟢 CAMBIO CLAVE 2: Forzamos width 100% para que deje de ocupar solo la mitad
        style={
          isAuthenticated
            ? {
                width: "100%", // Rompe la restricción de ancho del CSS
                maxWidth: "900px", // Un ancho máximo cómodo para leer
                margin: "0 auto",
                marginTop: "0",
                marginBottom: "0",
                textAlign: "center",
                padding: "0 20px", // Un poco de aire a los lados
                flex: "none", // Evita que flexbox lo encoja
              }
            : {}
        }
      >
        <h1>
          Cumple con el SAT <span className="highlight">sin exponer</span> tus
          datos
        </h1>
        <p>
          Alertas tempranas antes de que salgan las listas. Conciliación
          automática con cada versión del SAT y tokenización por tenant.
        </p>

        <div
          className="hero-cta"
          // 🟢 CAMBIO CLAVE 3: Centramos los botones
          style={
            isAuthenticated
              ? { justifyContent: "center", margin: "2rem auto" }
              : {}
          }
        >
          <button
            className="btn demo-btn"
            style={{
              background: "#a6d37a",
              color: "white",
              border: "none",
              cursor: "pointer",
              fontSize: "1rem",
              fontFamily: "inherit",
            }}
            onClick={handleMainAction}
          >
            {isAuthenticated ? "Ir al Dashboard" : "Ver demo del reporte"}
          </button>

          <a
            className="btn explor-plans"
            href="#planes"
            onClick={scrollToPlans}
            style={{ cursor: "pointer" }}
          >
            Explorar planes
          </a>
        </div>

        <p className="muted small">
          Última sincronización SAT: 1 Nov 2025 · Monitoreo federal diario ·
          Validado por expertos.
        </p>
      </div>

      {!isAuthenticated && (
        <aside className="login-card">
          {err && (
            <div
              className="ax-login-error"
              style={{
                marginBottom: 8,
                color: "white",
                background: "red",
                padding: "10px",
                borderRadius: "8px",
                fontSize: "0.9rem",
              }}
            >
              {err}
            </div>
          )}
          {successMsg && (
            <div
              className="ax-login-success"
              style={{
                marginBottom: 8,
                background: "#ecfdf3",
                border: "1px solid #bbf7d0",
                padding: "0.5rem 0.75rem",
                borderRadius: "0.5rem",
                fontSize: "0.85rem",
              }}
            >
              {successMsg}
            </div>
          )}

          {mode === "login" ? renderLoginForm() : renderRegisterForm()}
        </aside>
      )}

      {stripeLoading && (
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


      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="fpd-backdrop">
          <style>{`
            .fpd-backdrop{
              position:fixed;
              inset:0;
              background:rgba(15,23,42,.76);
              backdrop-filter:blur(10px);
              display:flex;
              align-items:center;
              justify-content:center;
              z-index:2000;
            }
            .fpd-modal{
              width:100%;
              max-width:420px;
              background:rgba(15,23,42,.98);
              border-radius:1.25rem;
              border:1px solid rgba(148,163,184,.6);
              box-shadow:0 24px 70px rgba(15,23,42,.95);
              padding:1.6rem 1.6rem 1.5rem;
              color:#e5e7eb;
            }
            .fpd-header{
              display:flex;
              justify-content:space-between;
              align-items:flex-start;
              gap:.5rem;
              margin-bottom:.9rem;
            }
            .fpd-title{ font-size:1.1rem; font-weight:600; }
            .fpd-sub{ font-size:.82rem; color:#9ca3af; }
            .fpd-close{
              border:none;
              background:transparent;
              color:#9ca3af;
              cursor:pointer;
              font-size:1.1rem;
              border-radius:999px;
              width:26px; height:26px;
              display:flex; align-items:center; justify-content:center;
            }
            .fpd-close:hover{ background:rgba(148,163,184,.18); color:#e5e7eb; }
            .fpd-label{ font-size:.8rem; margin-bottom:.18rem; display:block; }
            .fpd-input{
              width:100%;
              border-radius:.8rem;
              border:1px solid rgba(148,163,184,.6);
              background:rgba(15,23,42,.9);
              padding:.5rem .75rem;
              font-size:.9rem;
              color:#e5e7eb;
              outline:none;
            }
            .fpd-input:focus{
              border-color:#a3e635;
              box-shadow:0 0 0 1px rgba(190,242,100,.4);
            }
            .fpd-btn{
              margin-top:1rem;
              width:100%;
              border-radius:.9rem;
              border:none;
              padding:.6rem .9rem;
              font-size:.9rem;
              font-weight:600;
              cursor:pointer;
              background:linear-gradient(135deg,#a3e635,#4ade80);
              color:#022c22;
            }
            .fpd-btn:disabled{
              cursor:not-allowed;
              filter:grayscale(.3) brightness(.85);
              box-shadow:none;
            }
            .fpd-msg{ margin-top:.5rem; font-size:.78rem; color:#9ca3af; }
            .fpd-msg--err{ color:#fecaca; }
          `}</style>

          <div className="fpd-modal">
            <div className="fpd-header">
              <div>
                <div className="fpd-title">Recuperar contraseña</div>
                <div className="fpd-sub">
                  Ingresa el correo con el que te registraste. Te enviaremos un
                  enlace seguro para restablecer tu contraseña.
                </div>
              </div>
              <button
                type="button"
                className="fpd-close"
                onClick={() => setShowForgotModal(false)}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleForgotSubmit}>
              <label className="fpd-label">Correo electrónico</label>
              <input
                type="email"
                className="fpd-input"
                placeholder="tu@empresa.com"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                required
              />

              <button
                type="submit"
                className="fpd-btn"
                disabled={!forgotEmail || forgotSending}
              >
                {forgotSending
                  ? "Enviando enlace…"
                  : "Enviar enlace de recuperación"}
              </button>

              {forgotMsg && <div className="fpd-msg">{forgotMsg}</div>}
              {forgotErr && (
                <div className="fpd-msg fpd-msg--err">{forgotErr}</div>
              )}
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
