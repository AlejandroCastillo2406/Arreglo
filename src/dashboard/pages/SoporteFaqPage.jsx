import React, { useMemo, useState } from "react";

export default function SoporteFaqPage() {
  const SUPPORT_EMAIL = "contacto@axfiis.com"; // cámbialo
  const SUPPORT_PHONE_E164 = "5215512345678"; // WhatsApp en formato internacional (MX: 52 + número)
  const SUPPORT_PHONE_PRETTY = "+52 55 1234 5678"; // para mostrar

  const subject = encodeURIComponent("Soporte - Dashboard");
  const body = encodeURIComponent(
    `Hola equipo de soporte,\n\nNecesito ayuda con:\n\n- Problema:\n- Pantalla/Sección:\n- RFC/Tenant (si aplica):\n- Evidencia (captura/archivo):\n\nGracias.`
  );

  const mailtoHref = useMemo(
    () => `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`,
    [SUPPORT_EMAIL]
  );

  const gmailHref = useMemo(() => {
    // abre compose en Gmail web (si el usuario está logueado)
    const su = encodeURIComponent("Soporte - Dashboard");
    const b = encodeURIComponent(
      `Hola equipo de soporte,\n\nNecesito ayuda con:\n\n- Problema:\n- Pantalla/Sección:\n- RFC/Tenant (si aplica):\n- Evidencia (captura/archivo):\n\nGracias.`
    );
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      SUPPORT_EMAIL
    )}&su=${su}&body=${b}`;
  }, [SUPPORT_EMAIL]);

  const waText = encodeURIComponent(
    "Hola, necesito soporte con el Dashboard. ¿Me pueden ayudar?"
  );
  const whatsappHref = useMemo(
    () => `https://wa.me/${SUPPORT_PHONE_E164}?text=${waText}`,
    [SUPPORT_PHONE_E164]
  );

  const faqs = useMemo(
    () => [
      {
        q: "¿Cómo recupero mi contraseña?",
        a: "En tu perfil, entra a **Cambiar contraseña**. Si no recuerdas la actual, contáctanos por WhatsApp o correo para validar tu cuenta y ayudarte a restablecerla.",
      },
      {
        q: "¿Por qué veo pantalla en blanco o errores al navegar?",
        a: "Normalmente es un error de JavaScript. Abre la consola del navegador (F12) y compártenos el mensaje exacto. Si puedes, incluye captura y el paso a paso para reproducirlo.",
      },
      {
        q: "No puedo iniciar sesión, ¿qué hago?",
        a: "Verifica correo/usuario y contraseña. Si el problema persiste, intenta en modo incógnito. Si sigue fallando, envíanos el correo de tu cuenta y la hora aproximada del intento para revisar logs.",
      },
      {
        q: "¿Cómo actualizo mis datos fiscales (RFC / Razón social)?",
        a: "Ve a tu sección de **Perfil / Configuración** (según tu menú). Si necesitas cambiar tipo de persona (física/moral) o datos que afecten facturación, te recomendamos solicitarlo por soporte para evitar inconsistencias.",
      },
      {
        q: "¿Cómo reporto un bug de conciliaciones o resultados incorrectos?",
        a: "Envíanos: (1) RFC/tenant, (2) periodo/fecha, (3) tipo de conciliación, (4) evidencia (captura/CSV/PDF si aplica) y (5) qué esperabas vs qué obtuviste.",
      },
      {
        q: "¿Tiempos de respuesta y horarios de soporte?",
        a: "Respondemos lo antes posible en horario laboral. Para temas críticos, usa WhatsApp e incluye la palabra **URGENTE** y un resumen de 1 línea.",
      },
    ],
    []
  );

  const [openIdx, setOpenIdx] = useState(0);

  const toggle = (i) => setOpenIdx((cur) => (cur === i ? -1 : i));

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copiado al portapapeles");
    } catch {
      // fallback
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      toast("Copiado al portapapeles");
    }
  };

  const [toastMsg, setToastMsg] = useState("");
  const toast = (m) => {
    setToastMsg(m);
    window.clearTimeout(window.__ax_toast);
    window.__ax_toast = window.setTimeout(() => setToastMsg(""), 1600);
  };

  return (
    <div className="ax-card">
      <div className="ax-support-head">
        <div>
          <h2 className="ax-card-title">Soporte / FAQ</h2>
          <p className="ax-meta">Encuentra respuestas rápidas y abre tickets.</p>
        </div>

        <div className="ax-support-pill">
          <span className="ax-dot" />
          <span>Soporte activo</span>
        </div>
      </div>

      {/* contact cards */}
      <div className="ax-support-grid">
        <div className="ax-support-box ax-support-box--mail">
          <div className="ax-support-top">
            <div className="ax-ic">✉️</div>
            <div>
              <div className="ax-support-title">Mandar correo</div>
              <div className="ax-support-sub">
                Abre un ticket con el detalle del problema.
              </div>
            </div>
          </div>

          <div className="ax-support-kv">
            <div className="ax-kv-row">
              <span className="ax-kv-label">Email</span>
              <span className="ax-kv-value">{SUPPORT_EMAIL}</span>
            </div>
          </div>

          <div className="ax-support-actions">
            <a className="ax-btn ax-btn--primary" href={gmailHref} target="_blank" rel="noreferrer">
              Abrir en Gmail
            </a>
            <a className="ax-btn ax-btn--ghost" href={mailtoHref}>
              Mail app
            </a>
            <button
              type="button"
              className="ax-btn ax-btn--ghost"
              onClick={() => copy(SUPPORT_EMAIL)}
            >
              Copiar Correo
            </button>
          </div>

          <div className="ax-support-hint">
            Tip: incluye capturas y el paso a paso para reproducir el problema.
          </div>
        </div>

        <div className="ax-support-box ax-support-box--wa">
          <div className="ax-support-top">
            <div className="ax-ic">💬</div>
            <div>
              <div className="ax-support-title">Soporte por WhatsApp</div>
              <div className="ax-support-sub">
                Para dudas rápidas o temas urgentes.
              </div>
            </div>
          </div>

          <div className="ax-support-kv">
            <div className="ax-kv-row">
              <span className="ax-kv-label">Teléfono</span>
              <span className="ax-kv-value">{SUPPORT_PHONE_PRETTY}</span>
            </div>
          </div>

          <div className="ax-support-actions">
            <a className="ax-btn ax-btn--primary" href={whatsappHref} target="_blank" rel="noreferrer">
              Abrir WhatsApp
            </a>
            <button
              type="button"
              className="ax-btn ax-btn--ghost"
              onClick={() => copy(SUPPORT_PHONE_PRETTY)}
            >
              Copiar Teléfono
            </button>
          </div>

          <div className="ax-support-hint">
            Tip: manda “URGENTE” + 1 línea con el problema + tu RFC/tenant.
          </div>
        </div>
      </div>

      {/* FAQ */}
      <div className="ax-faq-wrap">
        <div className="ax-faq-head">
          <div className="ax-faq-title">Preguntas frecuentes</div>
          <div className="ax-faq-sub">Da click para desplegar la respuesta.</div>
        </div>

        <div className="ax-faq-list">
          {faqs.map((f, i) => {
            const open = openIdx === i;
            return (
              <div key={i} className={"ax-faq-item " + (open ? "is-open" : "")}>
                <button
                  type="button"
                  className="ax-faq-q"
                  onClick={() => toggle(i)}
                  aria-expanded={open}
                >
                  <span className="ax-faq-qtext">{f.q}</span>
                  <span className="ax-faq-chev">{open ? "–" : "+"}</span>
                </button>

                <div
                  className="ax-faq-a"
                  style={{
                    maxHeight: open ? 220 : 0,
                    opacity: open ? 1 : 0,
                  }}
                >
                  <div
                    className="ax-faq-ainner"
                    dangerouslySetInnerHTML={{
                      __html: (f.a || "")
                        .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
                        .replace(/\n/g, "<br/>"),
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* toast */}
      {toastMsg && <div className="ax-toast">{toastMsg}</div>}

      <style>{`
        .ax-support-head{
          display:flex;
          align-items:flex-start;
          justify-content:space-between;
          gap:12px;
          margin-bottom: 12px;
        }
        .ax-support-pill{
          display:flex;
          align-items:center;
          gap:10px;
          padding:8px 12px;
          border:1px solid var(--panel-border);
          border-radius:999px;
          background: linear-gradient(180deg, rgba(164,209,101,.10), rgba(255,255,255,.9));
          color: var(--text);
          font-weight:800;
          font-size:12px;
          white-space:nowrap;
        }
        .ax-dot{
          width:10px; height:10px; border-radius:999px;
          background: var(--success);
          box-shadow: 0 10px 24px rgba(23,178,106,.25);
        }

        .ax-support-grid{
          display:grid;
          grid-template-columns: 1fr 1fr;
          gap:12px;
          margin-top: 10px;
        }
        .ax-support-box{
          border:1px solid var(--panel-border);
          border-radius:18px;
          background:#fff;
          padding:14px;
          box-shadow: 0 18px 40px rgba(17,24,39,.06);
          position:relative;
          overflow:hidden;
        }
        .ax-support-box::before{
          content:"";
          position:absolute;
          inset:-80px -120px auto auto;
          width:220px;
          height:220px;
          border-radius:999px;
          background: radial-gradient(circle at 30% 30%, rgba(164,209,101,.24), rgba(164,209,101,0));
          pointer-events:none;
        }
        .ax-support-box--wa::before{
          background: radial-gradient(circle at 30% 30%, rgba(59,130,246,.20), rgba(59,130,246,0));
        }

        .ax-support-top{
          display:flex;
          gap:12px;
          align-items:flex-start;
        }
        .ax-ic{
          width:44px;
          height:44px;
          border-radius:14px;
          display:grid;
          place-items:center;
          border:1px solid var(--panel-border);
          background: linear-gradient(180deg, rgba(255,255,255,.95), rgba(164,209,101,.10));
          font-size:20px;
          box-shadow: 0 14px 28px rgba(17,24,39,.06);
          flex: 0 0 auto;
        }
        .ax-support-box--wa .ax-ic{
          background: linear-gradient(180deg, rgba(255,255,255,.95), rgba(59,130,246,.10));
        }

        .ax-support-title{
          font-weight:900;
          color: var(--text);
          font-size:14px;
        }
        .ax-support-sub{
          margin-top:2px;
          font-size:12px;
          color: var(--muted);
          line-height:1.35;
        }

        .ax-support-kv{
          margin-top: 12px;
          border:1px solid var(--panel-border);
          border-radius:14px;
          background: rgba(243,244,246,.55);
          padding:10px 12px;
        }
        .ax-kv-row{
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:10px;
        }
        .ax-kv-label{
          font-size:12px;
          color: var(--muted);
          font-weight:800;
        }
        .ax-kv-value{
          font-size:12px;
          color: var(--text);
          font-weight:900;
        }

        .ax-support-actions{
          display:flex;
          flex-wrap:wrap;
          gap:8px;
          margin-top: 12px;
        }
        .ax-support-hint{
          margin-top: 10px;
          font-size:12px;
          color: var(--muted);
        }

        .ax-faq-wrap{
          margin-top: 14px;
          border:1px solid var(--panel-border);
          border-radius:18px;
          background: linear-gradient(180deg, rgba(164,209,101,.08), rgba(255,255,255,.92));
          padding: 12px;
        }
        .ax-faq-head{
          display:flex;
          align-items:flex-end;
          justify-content:space-between;
          gap:10px;
          margin-bottom: 10px;
        }
        .ax-faq-title{
          font-weight:900;
          color: var(--text);
        }
        .ax-faq-sub{
          font-size:12px;
          color: var(--muted);
          font-weight:700;
        }

        .ax-faq-list{
          display:grid;
          gap:10px;
        }
        .ax-faq-item{
          border:1px solid var(--panel-border);
          border-radius:16px;
          background:#fff;
          overflow:hidden;
          box-shadow: 0 16px 34px rgba(17,24,39,.05);
        }
        .ax-faq-q{
          width:100%;
          text-align:left;
          padding: 12px 12px;
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:10px;
          border:none;
          background: transparent;
          cursor:pointer;
          color: var(--text);
          font-weight:900;
        }
        .ax-faq-q:hover{
          background: rgba(164,209,101,.08);
        }
        .ax-faq-qtext{
          font-size:13px;
          line-height:1.35;
        }
        .ax-faq-chev{
          width:28px;
          height:28px;
          border-radius:12px;
          display:grid;
          place-items:center;
          border:1px solid var(--panel-border);
          background: rgba(243,244,246,.6);
          font-weight:900;
          flex:0 0 auto;
        }
        .ax-faq-a{
          overflow:hidden;
          transition: max-height .22s ease, opacity .22s ease;
          border-top: 1px solid rgba(17,24,39,.06);
        }
        .ax-faq-ainner{
          padding: 12px 12px 14px 12px;
          font-size:12px;
          color: var(--muted);
          line-height:1.55;
          font-weight:650;
        }
        .ax-faq-item.is-open .ax-faq-chev{
          background: rgba(164,209,101,.12);
        }

        .ax-toast{
          position: fixed;
          right: 16px;
          bottom: 16px;
          z-index: 9999;
          padding: 10px 12px;
          border-radius: 14px;
          border:1px solid var(--panel-border);
          background: rgba(255,255,255,.92);
          box-shadow: 0 18px 40px rgba(17,24,39,.14);
          font-weight:900;
          color: var(--text);
          font-size:12px;
          backdrop-filter: blur(10px);
        }

        @media (max-width: 860px){
          .ax-support-grid{ grid-template-columns: 1fr; }
          .ax-support-head{ flex-direction:column; align-items:flex-start; }
          .ax-support-pill{ align-self:flex-start; }
        }
      `}</style>
    </div>
  );
}
