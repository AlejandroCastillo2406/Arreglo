// src/pages/SoporteFaqPage.jsx (o donde lo tengas)
import React, { useEffect, useMemo, useState } from "react";
import { useAppData } from "../context/AppDataContext";

function normalizeGroupName(name) {
  const s = (name || "").toString().trim();
  return s || "General";
}

function escapeHtml(str = "") {
  return (str || "")
    .toString()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Resalta coincidencias (case-insensitive) envolviendo con <mark>.
 * Devuelve HTML seguro (escapa texto).
 */
function highlightHtml(text = "", query = "") {
  const raw = (text || "").toString();
  const q = (query || "").toString().trim();
  if (!q) return escapeHtml(raw).replace(/\n/g, "<br/>");

  // escapamos primero, pero para resaltar necesitamos trabajar sobre el raw
  const parts = raw.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));

  const html = parts
    .map((p) => {
      if (!p) return "";
      const isMatch = p.toLowerCase() === q.toLowerCase();
      const safe = escapeHtml(p);
      return isMatch ? `<mark class="ax-mark">${safe}</mark>` : safe;
    })
    .join("");

  return html.replace(/\n/g, "<br/>");
}

export default function SoporteFaqPage() {
  const SUPPORT_EMAIL = "contacto@axfiis.com";
  const SUPPORT_PHONE_E164 = "5215512345678";
  const SUPPORT_PHONE_PRETTY = "+52 55 1234 5678";

  const {
    faqs,
    faqsLoading,
    faqsError,
    faqsLoaded,
    loadFaqs,
  } = useAppData();

  // cargar con cache del context (solo 1 vez)
  useEffect(() => {
    loadFaqs?.().catch(() => {});
  }, [loadFaqs]);

  const subject = encodeURIComponent("Soporte - Dashboard");
  const body = encodeURIComponent(
    `Hola equipo de soporte,\n\nNecesito ayuda con:\n\n- Problema:\n- Pantalla/Sección:\n- RFC/Tenant (si aplica):\n- Evidencia (captura/archivo):\n\nGracias.`
  );

  const mailtoHref = useMemo(
    () => `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`,
    [SUPPORT_EMAIL, subject, body]
  );

  const gmailHref = useMemo(() => {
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
    [SUPPORT_PHONE_E164, waText]
  );

  // toast simple
  const [toastMsg, setToastMsg] = useState("");
  const toast = (m) => {
    setToastMsg(m);
    window.clearTimeout(window.__ax_toast);
    window.__ax_toast = window.setTimeout(() => setToastMsg(""), 1600);
  };

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copiado al portapapeles");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      toast("Copiado al portapapeles");
    }
  };

  // buscador
  const [q, setQ] = useState("");

  // acordeón: grupos cerrados por defecto
  const [openGroups, setOpenGroups] = useState({}); // { [grupo]: boolean }
  const [openByGroup, setOpenByGroup] = useState({}); // { [grupo]: faqId }

  const toggleGroup = (grupo) => {
    setOpenGroups((prev) => ({ ...(prev || {}), [grupo]: !prev?.[grupo] }));
  };

  const toggleFaq = (grupo, faqId) => {
    setOpenByGroup((prev) => {
      const current = prev?.[grupo];
      const nextId = current === faqId ? null : faqId;
      return { ...(prev || {}), [grupo]: nextId };
    });
  };

  const grouped = useMemo(() => {
    const list = Array.isArray(faqs) ? faqs : [];

    const query = (q || "").trim().toLowerCase();
    const matches = (item) => {
      if (!query) return true;
      const pregunta = (item?.pregunta || "").toString().toLowerCase();
      const respuesta = (item?.respuesta || "").toString().toLowerCase();
      const grupo = (item?.grupo || "").toString().toLowerCase();
      return (
        pregunta.includes(query) ||
        respuesta.includes(query) ||
        grupo.includes(query)
      );
    };

    const map = new Map();

    for (const item of list) {
      if (!item) continue;
      if (!matches(item)) continue;

      const grupo = normalizeGroupName(item?.grupo);
      if (!map.has(grupo)) map.set(grupo, []);

      map.get(grupo).push({
        id: item?.id ?? `${grupo}-${(item?.pregunta || "").slice(0, 24)}`,
        pregunta: (item?.pregunta || "").toString(),
        respuesta: (item?.respuesta || "").toString(),
        grupo,
      });
    }

    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0], "es"))
      .map(([grupo, items]) => ({
        grupo,
        items: items
          .filter((x) => x.pregunta.trim())
          .sort((a, b) => {
            const ai = typeof a.id === "number" ? a.id : 0;
            const bi = typeof b.id === "number" ? b.id : 0;
            return ai - bi;
          }),
      }));
  }, [faqs, q]);

  const totalShown = useMemo(() => {
    return grouped.reduce((acc, g) => acc + (g.items?.length || 0), 0);
  }, [grouped]);

  const clearSearch = () => setQ("");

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
            <a
              className="ax-btn ax-btn--primary"
              href={gmailHref}
              target="_blank"
              rel="noreferrer"
            >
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
            <a
              className="ax-btn ax-btn--primary"
              href={whatsappHref}
              target="_blank"
              rel="noreferrer"
            >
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
          <div>
            <div className="ax-faq-title">Preguntas frecuentes</div>
            <div className="ax-faq-sub">
              Busca y da click para desplegar la respuesta.
            </div>
          </div>

          {/* mini estado */}
          <div className="ax-faq-pill">
            {faqsLoading ? (
              <span className="ax-pill ax-pill--muted">Cargando…</span>
            ) : faqsLoaded ? (
              <span className="ax-pill ax-pill--muted">
                {totalShown}/{Array.isArray(faqs) ? faqs.length : 0}
              </span>
            ) : null}
          </div>
        </div>

        {/* buscador */}
        <div className="ax-faq-search">
          <div className="ax-faq-search-ic">⌕</div>
          <input
            className="ax-faq-search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar en preguntas y respuestas…"
            aria-label="Buscar preguntas frecuentes"
          />
          {q.trim() ? (
            <button
              type="button"
              className="ax-faq-search-clear"
              onClick={clearSearch}
              aria-label="Limpiar búsqueda"
              title="Limpiar"
            >
              ✕
            </button>
          ) : null}
        </div>

        {/* estados */}
        {faqsError ? (
          <div className="ax-empty ax-empty--danger" style={{ marginTop: 10 }}>
            <div className="ax-empty-title">No se pudieron cargar las FAQs</div>
            <div className="ax-empty-sub">{faqsError}</div>
            <button
              className="ax-btn ax-btn--ghost"
              type="button"
              onClick={() => loadFaqs?.({ force: true }).catch(() => {})}
            >
              Reintentar
            </button>
          </div>
        ) : faqsLoading && (!faqs || faqs.length === 0) ? (
          <div className="ax-skel" style={{ marginTop: 10 }}>
            <div className="ax-skel-line" />
            <div className="ax-skel-line" />
            <div className="ax-skel-line" />
          </div>
        ) : grouped.length === 0 ? (
          <div className="ax-empty" style={{ marginTop: 10 }}>
            <div className="ax-empty-title">
              {q.trim() ? "Sin resultados" : "Aún no hay preguntas"}
            </div>
            <div className="ax-empty-sub">
              {q.trim()
                ? "Prueba con otras palabras o revisa la ortografía."
                : "Cuando existan, se mostrarán aquí."}
            </div>
          </div>
        ) : (
          <div className="ax-faq-groups" style={{ marginTop: 10 }}>
            {grouped.map(({ grupo, items }) => {
              const isGroupOpen = !!openGroups?.[grupo]; // por defecto false
              const count = items?.length || 0;

              return (
                <div className={"ax-faq-groupCard " + (isGroupOpen ? "is-open" : "")} key={grupo}>
                  {/* Header del grupo (colapsable) */}
                  <button
                    type="button"
                    className="ax-faq-groupBtn"
                    onClick={() => toggleGroup(grupo)}
                    aria-expanded={isGroupOpen}
                  >
                    <div className="ax-faq-groupLeft">
                      <div className="ax-faq-groupTitle">{grupo}</div>
                      <div className="ax-faq-groupMeta">{count} pregunta{count === 1 ? "" : "s"}</div>
                    </div>

                    <div className="ax-faq-groupRight">
                      <span className="ax-faq-groupBadge">{count}</span>
                      <span className="ax-faq-groupChev" aria-hidden="true">
                        ▾
                      </span>
                    </div>
                  </button>

                  {/* Contenido del grupo */}
                  <div className="ax-faq-groupBody" style={{ maxHeight: isGroupOpen ? 999 : 0, opacity: isGroupOpen ? 1 : 0 }}>
                    <div className="ax-faq-list">
                      {items.map((f) => {
                        const isOpen = openByGroup?.[grupo] === f.id;
                        const answerId = `faq-answer-${grupo}-${f.id}`;

                        return (
                          <div key={f.id} className={"ax-faq-item " + (isOpen ? "is-open" : "")}>
                            <button
                              type="button"
                              className="ax-faq-q"
                              onClick={() => toggleFaq(grupo, f.id)}
                              aria-expanded={isOpen}
                              aria-controls={answerId}
                            >
                              <span
                                className="ax-faq-qtext"
                                dangerouslySetInnerHTML={{
                                  __html: highlightHtml(f.pregunta, q),
                                }}
                              />
                              <span className="ax-faq-chev">{isOpen ? "–" : "+"}</span>
                            </button>

                            <div
                              id={answerId}
                              className="ax-faq-a"
                              style={{
                                maxHeight: isOpen ? 260 : 0,
                                opacity: isOpen ? 1 : 0,
                              }}
                            >
                              <div
                                className="ax-faq-ainner"
                                dangerouslySetInnerHTML={{
                                  __html: highlightHtml(
                                    f.respuesta?.trim()
                                      ? f.respuesta
                                      : "Sin respuesta disponible.",
                                    q
                                  ),
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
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

        /* FAQ */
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
          margin-top:2px;
        }
        .ax-faq-pill{
          display:flex;
          gap:8px;
          align-items:center;
        }

        /* Search */
        .ax-faq-search{
          display:flex;
          align-items:center;
          gap:10px;
          border:1px solid var(--panel-border);
          border-radius:14px;
          background: rgba(255,255,255,.95);
          padding: 10px 12px;
          box-shadow: 0 18px 40px rgba(17,24,39,.06);
        }
        .ax-faq-search-ic{
          width:28px;height:28px;border-radius:10px;
          display:grid;place-items:center;
          border:1px solid rgba(17,24,39,.08);
          background: rgba(243,244,246,.75);
          font-weight:900;
          flex:0 0 auto;
        }
        .ax-faq-search-input{
          width:100%;
          border:none;
          outline:none;
          background: transparent;
          color: var(--text);
          font-weight:800;
          font-size:13px;
        }
        .ax-faq-search-input::placeholder{
          color: rgba(107,114,128,.9);
          font-weight:700;
        }
        .ax-faq-search-clear{
          width:32px;height:32px;border-radius:12px;
          border:1px solid rgba(17,24,39,.10);
          background: rgba(243,244,246,.8);
          cursor:pointer;
          font-weight:900;
        }
        .ax-faq-search-clear:hover{
          transform: translateY(-1px);
        }

        /* Groups */
        .ax-faq-groups{
          display:grid;
          gap:10px;
        }
        .ax-faq-groupCard{
          border:1px solid var(--panel-border);
          border-radius:16px;
          background:#fff;
          overflow:hidden;
          box-shadow: 0 16px 34px rgba(17,24,39,.05);
        }
        .ax-faq-groupBtn{
          width:100%;
          border:none;
          background: transparent;
          cursor:pointer;
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
          padding: 12px 12px;
          text-align:left;
        }
        .ax-faq-groupBtn:hover{
          background: rgba(164,209,101,.08);
        }
        .ax-faq-groupLeft{
          display:flex;
          flex-direction:column;
          gap:2px;
          min-width:0;
        }
        .ax-faq-groupTitle{
          font-weight:950;
          color: var(--text);
          font-size:13px;
          line-height:1.2;
          white-space:nowrap;
          overflow:hidden;
          text-overflow:ellipsis;
        }
        .ax-faq-groupMeta{
          font-size:12px;
          color: var(--muted);
          font-weight:750;
        }
        .ax-faq-groupRight{
          display:flex;
          align-items:center;
          gap:10px;
          flex: 0 0 auto;
        }
        .ax-faq-groupBadge{
          min-width:28px;
          height:28px;
          border-radius:12px;
          display:grid;
          place-items:center;
          border:1px solid var(--panel-border);
          background: rgba(243,244,246,.6);
          font-weight:950;
          color: var(--text);
          font-size:12px;
        }
        .ax-faq-groupChev{
          width:28px;
          height:28px;
          border-radius:12px;
          display:grid;
          place-items:center;
          border:1px solid var(--panel-border);
          background: rgba(243,244,246,.6);
          font-weight:950;
          transition: transform .18s ease;
        }
        .ax-faq-groupCard.is-open .ax-faq-groupChev{
          transform: rotate(180deg);
          background: rgba(164,209,101,.12);
        }
        .ax-faq-groupBody{
          overflow:hidden;
          transition: max-height .22s ease, opacity .22s ease;
          border-top: 1px solid rgba(17,24,39,.06);
          padding: 10px 10px 12px 10px;
        }

        /* FAQ items (dentro de grupo) */
        .ax-faq-list{
          display:grid;
          gap:10px;
        }
        .ax-faq-item{
          border:1px solid var(--panel-border);
          border-radius:14px;
          background:#fff;
          overflow:hidden;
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

        /* Highlight */
        .ax-mark{
          padding: 0 3px;
          border-radius: 6px;
          background: rgba(250, 204, 21, .35);
          border: 1px solid rgba(250, 204, 21, .50);
          font-weight: 900;
          color: inherit;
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
