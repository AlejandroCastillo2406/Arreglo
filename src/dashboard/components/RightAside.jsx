// src/components/RightAside.jsx
import React, { useEffect, useMemo, useState } from "react";
import { useAppData } from "../context/AppDataContext";
import { useAuth } from "../context/AuthContext";

// --- helpers ---
function hashStr(str) {
  // hash simple y estable (no cripto) para fallback de id
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function pickRandomN(list, n) {
  const arr = Array.isArray(list) ? list.slice() : [];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, n);
}

export default function RightAside() {
  const { faqs, faqsLoading, faqsError, loadFaqs } = useAppData();
  const { isAuthenticated, user } = useAuth();

  const [openId, setOpenId] = useState(null);

  // ✅ llave de cache por usuario (cambia al cerrar sesión / cambiar de usuario)
  const cacheKey = useMemo(() => {
    const uid =
      user?.id ||
      user?.user_id ||
      user?.email ||
      user?.correo ||
      "anon";
    return `axfiis:rightaside:faqs3:${uid}`;
  }, [user]);

  // ✅ si cierras sesión, borra selección cacheada
  useEffect(() => {
    if (isAuthenticated === false) {
      try {
        sessionStorage.removeItem(cacheKey);
      } catch {}
    }
  }, [isAuthenticated, cacheKey]);

  useEffect(() => {
    loadFaqs?.().catch(() => {});
  }, [loadFaqs]);

  // normalizamos FAQs una sola vez por cambio real de faqs
  const cleanedFaqs = useMemo(() => {
    const list = Array.isArray(faqs) ? faqs : [];
    return list
      .map((item, idx) => {
        const pregunta = (item?.pregunta || "").toString().trim();
        const respuesta = (item?.respuesta || "").toString();

        // ✅ id estable: preferimos item.id; si no existe, usamos hash por pregunta+idx
        const rawId = item?.id ?? item?.faq_id ?? null;
        const stableId = rawId != null ? String(rawId) : `faq_${hashStr(pregunta)}_${idx}`;

        return {
          id: stableId,
          pregunta,
          respuesta,
        };
      })
      .filter((x) => x.pregunta);
  }, [faqs]);

  // ✅ guardamos solo los IDs seleccionados (cache)
  const [selectedIds, setSelectedIds] = useState(() => {
    try {
      const raw = sessionStorage.getItem(cacheKey);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // ✅ cuando llegan las faqs, si no hay selección cacheada, la creamos UNA vez
  useEffect(() => {
    if (!cleanedFaqs.length) return;

    // ya hay cache
    if (Array.isArray(selectedIds) && selectedIds.length > 0) return;

    const picked = pickRandomN(cleanedFaqs, 3).map((x) => x.id);

    setSelectedIds(picked);
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify(picked));
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanedFaqs]);

  // ✅ si hay selección pero ya no existen esos ids (cambió el catálogo), re-selecciona
  useEffect(() => {
    if (!cleanedFaqs.length) return;
    if (!selectedIds?.length) return;

    const set = new Set(cleanedFaqs.map((x) => x.id));
    const stillValid = selectedIds.filter((id) => set.has(id));

    if (stillValid.length === 3) return;

    const missing = 3 - stillValid.length;
    const pool = cleanedFaqs.filter((x) => !stillValid.includes(x.id));
    const refill = pickRandomN(pool, missing).map((x) => x.id);

    const next = [...stillValid, ...refill].slice(0, 3);
    setSelectedIds(next);
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify(next));
    } catch {}
  }, [cleanedFaqs, selectedIds, cacheKey]);

  const selectedFaqs = useMemo(() => {
    if (!cleanedFaqs.length) return [];
    if (!selectedIds?.length) return [];

    const map = new Map(cleanedFaqs.map((x) => [x.id, x]));
    return selectedIds.map((id) => map.get(id)).filter(Boolean);
  }, [cleanedFaqs, selectedIds]);

  const toggle = (faqId) => setOpenId((prev) => (prev === faqId ? null : faqId));

  return (
    <>
      <div className="ax-card">
        <div className="ax-card-header ax-card-header--tight">
          <h3 className="ax-card-title">Preguntas frecuentes</h3>
        </div>

        {faqsError ? (
          <div className="ax-empty ax-empty--danger">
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
          <div className="ax-skel">
            <div className="ax-skel-line" />
            <div className="ax-skel-line" />
            <div className="ax-skel-line" />
          </div>
        ) : selectedFaqs.length === 0 ? (
          <div className="ax-empty">
            <div className="ax-empty-title">Aún no hay preguntas</div>
            <div className="ax-empty-sub">Cuando existan, se mostrarán aquí.</div>
          </div>
        ) : (
          <div className="ax-faq">
            <ul className="ax-faq-list">
              {selectedFaqs.map((f) => {
                const isOpen = openId === f.id;
                const answerId = `faq-answer-${f.id}`;
                return (
                  <li className={`ax-faq-item ${isOpen ? "is-open" : ""}`} key={f.id}>
                    <button
                      className="ax-faq-q"
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={answerId}
                      onClick={() => toggle(f.id)}
                    >
                      <span className="ax-faq-q-text">{f.pregunta}</span>
                      <span className="ax-faq-chev" aria-hidden="true">
                        ▾
                      </span>
                    </button>

                    <div
                      id={answerId}
                      className="ax-faq-a"
                      role="region"
                      aria-label={`Respuesta: ${f.pregunta}`}
                    >
                      <div className="ax-faq-a-inner">
                        {f.respuesta?.trim() ? f.respuesta : "Sin respuesta disponible."}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <div className="ax-card">
        <h3 className="ax-card-title">Información fiscal</h3>
        <div className="ax-kv">
          <div className="ax-kv-row">
            <span className="ax-k">Última versión SAT:</span>
            <span className="ax-v">2025.10.11</span>
          </div>
          <div className="ax-kv-row">
            <span className="ax-k">Próxima revisión:</span>
            <span className="ax-v">15 Oct 2025</span>
          </div>
        </div>
        <button className="ax-btn ax-btn--ghost" type="button">
          Ver historial SAT
        </button>
      </div>
    </>
  );
}
