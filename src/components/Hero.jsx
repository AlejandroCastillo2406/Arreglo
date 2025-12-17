// src/components/Hero.jsx
import { useState, useEffect } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "../dashboard/context/AuthContext";
import config from "../dashboard/utils/config";

const {
  VITE_APP_BACKEND,
  VITE_REGISTRAR_USUARIO,
  VITE_CREAR_TENANT,
  VITE_SEND_FORGOT_PASSWORD
} = config;

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}
const MIN_PASSWORD_LENGTH = 10; 

function isStrongPassword(password = "") {
  if (!password || password.length < MIN_PASSWORD_LENGTH) return false;
  if (!/[A-Z]/.test(password)) return false; // mayúscula
  if (!/[a-z]/.test(password)) return false; // minúscula
  if (!/\d/.test(password)) return false;    // número
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) return false; // especial
  return true;
}
// Helper para mostrar un mensaje limpio sin { "detail": ... }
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
      if (typeof parsed === "string") {
        msg = parsed;
      } else if (parsed.detail) {
        msg = parsed.detail;
      } else if (parsed.message) {
        msg = parsed.message;
      }
    } catch {
    }
  }

  return msg.replace(/^Error:\s*/i, "").trim();
}

  


export default function Hero() {
  const { login, isAuthenticated, loading: loginLoading } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState("login"); // "login" | "register"
  const [registerStep, setRegisterStep] = useState(1); // 1 = usuario, 2 = empresa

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

  // --- Registro: tenant ---
  const [tenantRfc, setTenantRfc] = useState("");
  const [tenantNombreComercial, setTenantNombreComercial] = useState("");
  const [tenantRazonSocial, setTenantRazonSocial] = useState("");

  // UI
  const [showPass, setShowPass] = useState(false);
  const [err, setErr] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [registerLoading, setRegisterLoading] = useState(false);

    // Forgot-password modal
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotSending, setForgotSending] = useState(false);
  const [forgotMsg, setForgotMsg] = useState("");
  const [forgotErr, setForgotErr] = useState("");


  // ✅ 1. NUEVA FUNCIÓN PARA MANEJAR EL CLIC DEL BOTÓN PRINCIPAL
  const handleMainAction = () => {
    if (isAuthenticated) {
      // Si está autenticado -> Dashboard
      navigate("/app");
    } else {
      // Si NO está autenticado -> Vista del PDF
      // Asegúrate de crear esta ruta "/ver-demo" en tu App.jsx o router
      navigate("/ver-demo"); 
    }
  };


  //if (isAuthenticated) return <Navigate to="/app" replace />;

  // ⏱️ Autocerrar errores a los 5 segundos
  useEffect(() => {
    if (!err) return;
    const t = setTimeout(() => setErr(""), 4000);
    return () => clearTimeout(t);
  }, [err]);

  /* =============== LOGIN =============== */

  const onLoginSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setSuccessMsg("");

    try {
      await login({ email, password });
      navigate("/app", { replace: true });
    } catch (error) {
      setErr(getFriendlyErrorMessage(error));
    }
  };

  /* =============== REGISTRO (PASO 1 → PASO 2) =============== */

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


  /* =============== REGISTRO (SUBMIT FINAL) =============== */

  const onRegisterSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setSuccessMsg("");

    if (!tenantRfc || !tenantRazonSocial) {
      setErr("El RFC y la razón social de la empresa son obligatorios.");
      return;
    }

    try {
      setRegisterLoading(true);

      /* 1) Registrar usuario */
      const registerUrl = joinUrl(VITE_APP_BACKEND, VITE_REGISTRAR_USUARIO);
      const registerBody = {
        nombre: regNombre,
        apellidos: regApellidos,
        email: regEmail,
        password: regPassword,
        telefono: regTelefono,
      };

      const regRes = await fetch(registerUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(registerBody),
      });

      if (!regRes.ok) {
        const txt = await regRes.text().catch(() => "");
        throw new Error(
          `Error al registrar usuario (HTTP ${regRes.status}) ${txt || ""}`
        );
      }

      /* 2) Login “manual” SOLO para obtener el token */
      const rawLoginUrl = joinUrl(VITE_APP_BACKEND, "/api/v1/auth/login");
      const rawLoginRes = await fetch(rawLoginUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: regEmail, password: regPassword }),
      });

      if (!rawLoginRes.ok) {
        const txt = await rawLoginRes.text().catch(() => "");
        throw new Error(
          `Usuario creado, pero hubo un error al obtener el token (HTTP ${rawLoginRes.status}) ${txt || ""}`
        );
      }

      const rawAuth = await rawLoginRes.json();
      const token =
        rawAuth?.access_token ||
        rawAuth?.token ||
        rawAuth?.jwt ||
        rawAuth?.id_token;

      if (!token) {
        throw new Error(
          "No se pudo obtener el access token después de registrar al usuario."
        );
      }

      /* 3) Crear tenant con ese token, plan_id = 1 */
      const tenantUrl = joinUrl(VITE_APP_BACKEND, VITE_CREAR_TENANT);
      const tenantBody = {
        rfc: tenantRfc,
        nombre_comercial: tenantNombreComercial || tenantRazonSocial,
        razon_social: tenantRazonSocial,
        plan_id: 1,
      };

      const tenantRes = await fetch(tenantUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(tenantBody),
      });

      if (!tenantRes.ok) {
        const txt = await tenantRes.text().catch(() => "");
        throw new Error(
          `Usuario creado, pero error al crear el tenant (HTTP ${tenantRes.status}) ${txt || ""}`
        );
      }

      /* 4) Login "real" para guardar sesión en LS */
      await login({ email: regEmail, password: regPassword });

      setSuccessMsg("Cuenta y empresa creadas. Configurando tu espacio…");
      navigate("/app", { replace: true });

      setRegPassword("");
      setRegPassword2("");
    } catch (error) {
      console.error(error);
      setErr(getFriendlyErrorMessage(error));
    } finally {
      setRegisterLoading(false);
    }
  };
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
    } catch (err) {
      setForgotErr(err.message || "Error al enviar el correo.");
    } finally {
      setForgotSending(false);
    }
  }
      /* ========= Cálculo de si se puede avanzar de paso ========= */

  const isPasswordSecure = isStrongPassword(regPassword);
  const passwordsMatch =
    regPassword && regPassword2 && regPassword === regPassword2;

  const passwordsDontMatch =
    regPassword && regPassword2 && regPassword !== regPassword2;

  const hasUserData = regNombre && regApellidos && regEmail && regTelefono;

  const canGoNext =
    hasUserData && passwordsMatch && isPasswordSecure && !registerLoading;

  /* =============== UI: LOGIN FORM =============== */


  const renderWelcomeBack = () => (
    <div style={{ textAlign: "center", padding: "2rem 1rem" }}>
      <h3 style={{ color: "blue", marginBottom: "1rem" }}>¡Hola de nuevo!</h3>
      <p style={{ color: "green", marginBottom: "2rem" }}>
        Ya tienes una sesión activa en Cumplia.
      </p>
      <button 
        className="btn block dark" 
        onClick={() => navigate("/app")}
        style={{ marginBottom: "1rem" }}
      >
        Ir a mi Dashboard
      </button>
      {/* <button 
        className="btn block" 
        style={{ background: "transparent", border: "1px solid #4b5563", color: "white" }}
        onClick={() => {
           // Opcional: Si quieres permitir cerrar sesión desde aquí
           // logout(); 
           // navigate(0);
           navigate("/app"); // O simplemente llevar al dashboard
        }}
      >
        Continuar trabajando
      </button> */}
    </div>
  );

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

  /* =============== UI: REGISTRO FORM (2 PASOS) =============== */

 const renderRegisterForm = () => (
    <form
      onSubmit={registerStep === 1 ? handleNextRegisterStep : onRegisterSubmit}
    >
      <p className="login-subtitle">
        {registerStep === 1
          ? "Crea tu cuenta"
          : "Configura tu empresa para empezar"}
      </p>

      {/* Stepper suave */}
      <div className="register-steps">
        <div className={`step ${registerStep === 1 ? "is-active" : ""}`}>
          <div className="step-circle">1</div>
          <div className="step-label">Cuenta</div>
        </div>
        <div className={`step ${registerStep === 2 ? "is-active" : ""}`}>
          <div className="step-circle">2</div>
          <div className="step-label">Empresa</div>
        </div>
      </div>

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
                    ? "#ef4444" // rojo si es débil
                    : undefined,
              }}
            />
            <span
              className="toggle-eye"
              onClick={() => setShowPass((v) => !v)}
            >
              {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
            </span>
          </div>

          {/* Mensaje de requisitos */}
          <p
            style={{
              fontSize: "0.75rem",
              marginTop: 4,
              color:
                regPassword.length > 0 && !isPasswordSecure
                  ? "#ef4444" // rojo si no cumple
                  : isPasswordSecure
                  ? "#16a34a" // verde si todo OK
                  : "#9ca3af", // gris neutro
            }}
          >
            Debe tener al menos {MIN_PASSWORD_LENGTH} caracteres, una mayúscula,
            una minúscula, un número y un carácter especial.
          </p>

          {/* REPETIR CONTRASEÑA */}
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
                  ? "#ef4444" // rojo si no coinciden
                  : undefined,
            }}
          />

          {passwordsDontMatch && regPassword2.length > 0 && (
            <p
              style={{
                fontSize: "0.75rem",
                marginTop: 4,
                color: "#ef4444",
              }}
            >
              Las contraseñas no coinciden. Asegúrate de que sean idénticas.
            </p>
          )}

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



      {registerStep === 2 && (
        <>
          <label>RFC</label>
          <input
            type="text"
            placeholder="EMP800101XXX"
            required
            value={tenantRfc}
            onChange={(e) => setTenantRfc(e.target.value.toUpperCase())}
          />

          <label>Razón social</label>
          <input
            type="text"
            placeholder="Empresa Ejemplo SA de CV"
            required
            value={tenantRazonSocial}
            onChange={(e) => setTenantRazonSocial(e.target.value)}
          />

          <label>Nombre comercial (opcional)</label>
          <input
            type="text"
            placeholder="Nombre comercial"
            value={tenantNombreComercial}
            onChange={(e) => setTenantNombreComercial(e.target.value)}
          />

          <div
            style={{
              display: "flex",
              gap: "0.5rem",
              marginTop: "15px",
            }}
          >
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
              disabled={registerLoading}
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
          }}
        >
          Inicia sesión
        </button>
      </p>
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
      style={isAuthenticated ? { 
        display: 'flex', 
        flexDirection: 'column', 
        justifyContent: 'center',
        marginTop: '0', 
        marginBottom: '0', 
        alignItems: 'center', 
        textAlign: 'center',
        minHeight: '60vh' // Asegura que tenga buena altura vertical
      } : {}}
    >
      <div 
        className="hero-copy"
        // 🟢 CAMBIO CLAVE 2: Forzamos width 100% para que deje de ocupar solo la mitad
        style={isAuthenticated ? { 
            width: '100%',          // Rompe la restricción de ancho del CSS
            maxWidth: '900px',      // Un ancho máximo cómodo para leer
            margin: '0 auto',
            marginTop: '0',
            marginBottom: '0',
            textAlign: 'center', 
            padding: '0 20px',      // Un poco de aire a los lados
            flex: 'none'            // Evita que flexbox lo encoja
        } : {}}
      >
        <h1>
          Cumple con el SAT <span className="highlight">sin exponer</span> tus datos
        </h1>
        <p>
          Alertas tempranas antes de que salgan las listas. Conciliación
          automática con cada versión del SAT y tokenización por tenant.
        </p>
        
        <div 
          className="hero-cta"
          // 🟢 CAMBIO CLAVE 3: Centramos los botones
          style={isAuthenticated ? { justifyContent: 'center', margin: '2rem auto' } : {}}
        >
         <button
            className="btn demo-btn"
            style={{ 
              background: "#a6d37a", 
              color: "white", 
              border: "none", 
              cursor: "pointer",
              fontSize: "1rem", // Asegura que se vea igual que el enlace
              fontFamily: "inherit"
            }}
            onClick={handleMainAction}
          >
            {isAuthenticated ? "Ir al Dashboard" : "Ver demo del reporte"}
          </button>

         <a 
            className="btn explor-plans" 
            href="#planes" // Fallback por accesibilidad
            onClick={scrollToPlans} // Ejecuta el scroll suave
            style={{ cursor: 'pointer' }}
          >
            Explorar planes
          </a>
        </div>
        
        <p className="muted small">
          Última sincronización SAT: 1 Nov 2025 · Monitoreo federal diario ·
          Validado por expertos.
        </p>
      </div>

      {/* 🟢 CONDICIÓN: Solo mostramos el login si NO está autenticado */}
      {!isAuthenticated && (
        <aside className="login-card">
          {err && <div className="ax-login-error" style={{ marginBottom: 8, color: "white", background: "red", padding: "10px", borderRadius: "8px", fontSize: "0.9rem" }}>{err}</div>}
          {successMsg && <div className="ax-login-success" style={{ marginBottom: 8, background: "#ecfdf3", border: "1px solid #bbf7d0", padding: "0.5rem 0.75rem", borderRadius: "0.5rem", fontSize: "0.85rem" }}>{successMsg}</div>}
          
          {mode === "login" ? renderLoginForm() : renderRegisterForm()}
        </aside>
      )}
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
            .fpd-title{
              font-size:1.1rem;
              font-weight:600;
            }
            .fpd-sub{
              font-size:.82rem;
              color:#9ca3af;
            }
            .fpd-close{
              border:none;
              background:transparent;
              color:#9ca3af;
              cursor:pointer;
              font-size:1.1rem;
              border-radius:999px;
              width:26px;
              height:26px;
              display:flex;
              align-items:center;
              justify-content:center;
            }
            .fpd-close:hover{
              background:rgba(148,163,184,.18);
              color:#e5e7eb;
            }
            .fpd-label{
              font-size:.8rem;
              margin-bottom:.18rem;
              display:block;
            }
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
            .fpd-msg{
              margin-top:.5rem;
              font-size:.78rem;
              color:#9ca3af;
            }
            .fpd-msg--err{
              color:#fecaca;
            }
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
                {forgotSending ? "Enviando enlace…" : "Enviar enlace de recuperación"}
              </button>

              {forgotMsg && (
                <div className="fpd-msg">{forgotMsg}</div>
              )}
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
