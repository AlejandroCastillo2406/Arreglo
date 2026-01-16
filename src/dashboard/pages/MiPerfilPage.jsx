// src/pages/ProfileView.jsx
import React, { useEffect, useMemo, useState } from "react";
import "../styles/main-dashboard.css";
import ChangePasswordModal from "../components/ChangePasswordModal";
import { useAppData } from "../context/AppDataContext";
import Loader from "../components/Loader";

function fmtDate(iso) {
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

function badgeClass(ok) {
  return ok ? "ax-badge ax-badge--success" : "ax-badge ax-badge--muted";
}

// Rol id -> nombre para UI
function rolIdToName(rolId) {
  switch (rolId) {
    case "5412add3-0078-45fb-a1cd-5b85fdd9b3e3":
      return "Admin";
    case "211fd472-faa1-423e-b309-9e8fd6ee8c93":
      return "Editor";
    case "5113b807-e6ff-4c09-806a-e24c5df418a5":
      return "Viewer";
    default:
      return "—";
  }
}

export default function ProfileView() {
  const {
    me,
    meLoading,
    meError,
    loadMe,
    updateMe,

    tenantMe,
    tenantMeLoading,
    tenantMeError,
    loadTenantMe,
    updateTenantMe,
  } = useAppData();

  // ------- UI states -------
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const [openPw, setOpenPw] = useState(false);

  // drafts user
  const [nombre, setNombre] = useState("");
  const [apellidos, setApellidos] = useState("");
  const [telefono, setTelefono] = useState("");

  // empresa states
  const [tenantEditing, setTenantEditing] = useState(false);
  const [tenantSaving, setTenantSaving] = useState(false);
  const [tenantMsg, setTenantMsg] = useState("");

  // drafts tenant
  const [tNombreComercial, setTNombreComercial] = useState("");
  const [tRazonSocial, setTRazonSocial] = useState("");

  // ------- Load data from context -------
  useEffect(() => {
    loadMe?.({ force: false }).catch(() => {});
  }, [loadMe]);

  useEffect(() => {
    // El context ya corta si no hay api-key aún
    loadTenantMe?.({ force: false }).catch(() => {});
  }, [loadTenantMe]);

  // ------- Sync drafts when data arrives -------
  useEffect(() => {
    if (!me) return;
    setNombre(me?.nombre || "");
    setApellidos(me?.apellidos || "");
    setTelefono(me?.telefono || "");
  }, [me]);

  useEffect(() => {
    if (!tenantMe) return;
    setTNombreComercial(tenantMe?.nombre_comercial || "");
    setTRazonSocial(tenantMe?.razon_social || "");
  }, [tenantMe]);

  // ✅ Rol UI + permiso de editar tenant (solo se bloquea Editor/Viewer)
  const roleName = useMemo(() => rolIdToName(me?.rol_id), [me?.rol_id]);
  const canEditTenant = !["Editor", "Viewer"].includes(roleName);

  // Si cambia permiso mientras editaba tenant, salir de edición
  useEffect(() => {
    if (!canEditTenant && tenantEditing) setTenantEditing(false);
  }, [canEditTenant, tenantEditing]);

  // ------- Persona labels (física / moral) -------
  const personaMeta = useMemo(() => {
    const tipo = (tenantMe?.tipo_persona || "").toString().toLowerCase();
    const isFisica = tipo.includes("fis") || tipo.includes("física"); // "fisica" / "física"
    return {
      isFisica,
      title: isFisica ? "Mi información fiscal" : "Mi empresa",
      sub: isFisica
        ? "Actualiza tus datos. RFC y API Key son solo lectura."
        : "Edita el nombre comercial y razón social. RFC y API Key son solo lectura.",
      razonLabel: isFisica ? "Nombre completo / Razón social" : "Razón social",
      comercialLabel: isFisica ? "Nombre preferido (opcional)" : "Nombre comercial",
    };
  }, [tenantMe?.tipo_persona]);

  // ------- Save handlers -------
  async function handleSave() {
    try {
      setSaving(true);
      await updateMe?.({ nombre, apellidos, telefono });
      setEditing(false);
      setMsg("Perfil actualizado.");
      setTimeout(() => setMsg(""), 2500);
    } catch {
      // meError lo maneja el context
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    setEditing(false);
    setNombre(me?.nombre || "");
    setApellidos(me?.apellidos || "");
    setTelefono(me?.telefono || "");
    setMsg("");
  }

  async function handleSaveTenant() {
    try {
      setTenantSaving(true);
      await updateTenantMe?.({
        nombre_comercial: tNombreComercial,
        razon_social: tRazonSocial,
      });
      setTenantEditing(false);
      setTenantMsg("Actualizado.");
      setTimeout(() => setTenantMsg(""), 2500);
    } catch {
      // tenantMeError lo maneja el context
    } finally {
      setTenantSaving(false);
    }
  }

  function handleCancelTenant() {
    setTenantEditing(false);
    setTNombreComercial(tenantMe?.nombre_comercial || "");
    setTRazonSocial(tenantMe?.razon_social || "");
    setTenantMsg("");
  }

  const loading = !!meLoading;
  const tenantLoading = !!tenantMeLoading;
  const isInitialLoading = loading || tenantLoading;

  return (
    <div className="ax-content" style={{ paddingLeft: 0, paddingTop: 0 }}>
      {isInitialLoading && <Loader text="Cargando tu perfil.." />}

      <style>{`
        .pf-header{
          display:flex;
          align-items:flex-end;
          justify-content:space-between;
          gap:12px;
          margin-bottom:16px;
        }
        .pf-title{ margin:0; font-size:18px; }
        .pf-sub{ margin:4px 0 0; color:var(--muted); font-size:12px; }

        .pf-grid{
          display:grid;
          grid-template-columns: 1.2fr .8fr;
          gap:16px;
        }
        @media (max-width: 980px){
          .pf-grid{ grid-template-columns: 1fr; }
        }

        .pf-hero{
          padding:18px;
          border-radius:18px;
          border:1px solid var(--panel-border);
          background:
            radial-gradient(circle at top left, rgba(164,209,101,.18), transparent 55%),
            radial-gradient(circle at bottom right, rgba(10,37,64,.10), transparent 55%),
            #ffffff;
          box-shadow: var(--shadow);
        }

        .pf-row{
          display:grid;
          grid-template-columns: 1fr 1fr;
          gap:12px;
          margin-top:14px;
        }
        @media (max-width: 680px){
          .pf-row{ grid-template-columns: 1fr; }
        }

        .pf-field label{
          display:block;
          font-size:12px;
          color:var(--muted);
          margin-bottom:6px;
        }
        .pf-value{
          font-size:14px;
          font-weight:700;
          color:var(--text);
          word-break: break-word;
        }
        .pf-input{
          width:100%;
          border-radius:12px;
          border:1px solid var(--panel-border);
          background:#fbfcff;
          padding:10px 12px;
          font-size:14px;
          outline:none;
          transition:border-color .15s ease, box-shadow .15s ease, background .15s ease;
        }
        .pf-input:focus{
          border-color: rgba(164,209,101,.95);
          box-shadow: 0 0 0 4px rgba(164,209,101,.18);
          background:#fff;
        }
        .pf-input:disabled{
          color:#111827;
          background: transparent;
          border-color: transparent;
          padding:0;
          box-shadow:none;
          border-radius: 0;
        }

        .pf-actions{ display:flex; gap:10px; align-items:center; }
        .pf-btn{
          appearance:none;
          border:0;
          padding:10px 14px;
          border-radius:12px;
          font-weight:700;
          font-size:14px;
          cursor:pointer;
          transition: transform .12s ease, filter .12s ease;
        }
        .pf-btn:disabled{ opacity:.65; cursor:not-allowed; }
        .pf-btn--primary{
          background: linear-gradient(135deg, var(--brand), var(--brand-600));
          color:#fff;
          box-shadow:0 1px 0 rgba(0,0,0,.06), 0 14px 35px rgba(164,209,101,.28);
        }
        .pf-btn--primary:hover{ filter:brightness(1.02); transform: translateY(-1px); }
        .pf-btn--ghost{ background:#f3f4f6; color:#111827; }
        .pf-btn--ghost:hover{ filter:brightness(0.98); }

        .pf-side{
          background: var(--panel);
          border:1px solid var(--panel-border);
          border-radius:16px;
          padding:16px;
          box-shadow: var(--shadow);
        }
        .pf-side h3{ margin:0 0 10px 0; font-size:14px; font-weight:800; }

        .pf-kv{ display:flex; flex-direction:column; gap:10px; }
        .pf-kv-row{
          display:flex;
          justify-content:space-between;
          gap:10px;
          font-size:13px;
        }
        .pf-k{ color:var(--muted); }
        .pf-v{
          font-weight:700;
          color:var(--text);
          max-width:60%;
          text-align:right;
          overflow:hidden;
          text-overflow:ellipsis;
          white-space:nowrap;
        }

        .pf-toast{
          position: fixed;
          top: 18px;
          right: 18px;
          z-index: 80;
          display:flex;
          flex-direction:column;
          gap:8px;
          pointer-events:none;
        }
        .pf-pill{
          pointer-events:auto;
          background:#fff;
          border:1px solid var(--panel-border);
          border-radius:14px;
          padding:10px 12px;
          box-shadow: 0 18px 50px rgba(16,24,40,.12);
          min-width: 280px;
          animation: pfIn .18s ease-out both;
        }
        @keyframes pfIn{
          from{ transform: translateY(-6px); opacity:0; }
          to{ transform: translateY(0); opacity:1; }
        }
        .pf-pill--err{ border-color: rgba(239,68,68,.35); background: rgba(239,68,68,.06); }
        .pf-pill--ok{ border-color: rgba(23,178,106,.28); background: rgba(23,178,106,.08); }
        .pf-pill-title{ font-weight:800; font-size:13px; margin-bottom:2px; }
        .pf-pill-sub{ font-size:12px; color: var(--muted); }

        .pf-skel{
          height: 14px;
          border-radius: 999px;
          background: linear-gradient(90deg, #eef2f7, #f8fafc, #eef2f7);
          background-size: 200% 100%;
          animation: pfShimmer 1.1s infinite linear;
        }
        @keyframes pfShimmer{
          0%{ background-position: 200% 0; }
          100%{ background-position: -200% 0; }
        }

        .pf-company-card{
          margin-top: 16px;
          border-radius: 18px;
          overflow: hidden;
        }

        .pf-company-head{
          display:flex;
          justify-content:space-between;
          align-items:flex-start;
          gap:12px;
        }

        .pf-company-muted{
          color: var(--muted);
          font-size: 12px;
          margin-top: 2px;
        }
      `}</style>

      {/* Header card */}
      <div className="ax-card ax-card--row" style={{ marginBottom: 16 }}>
        <div>
          <h1 className="pf-title">Mi perfil</h1>
          <p className="pf-sub">Administra tu información personal y preferencias.</p>
        </div>

        <div className="pf-actions">
          {!editing ? (
            <button
              className="pf-btn pf-btn--primary"
              type="button"
              onClick={() => {
                setEditing(true);
                setMsg("");
              }}
              disabled={loading}
            >
              Editar perfil
            </button>
          ) : (
            <>
              <button
                className="pf-btn pf-btn--ghost"
                type="button"
                onClick={handleCancel}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                className="pf-btn pf-btn--primary"
                type="button"
                onClick={handleSave}
                disabled={saving || loading || !nombre.trim() || !apellidos.trim()}
              >
                {saving ? "Guardando…" : "Guardar cambios"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Toasts */}
      <div className="pf-toast" aria-live="polite">
        {meError && (
          <div className="pf-pill pf-pill--err">
            <div className="pf-pill-title">No se pudo guardar</div>
            <div className="pf-pill-sub">{meError}</div>
          </div>
        )}
        {msg && (
          <div className="pf-pill pf-pill--ok">
            <div className="pf-pill-title">Listo</div>
            <div className="pf-pill-sub">{msg}</div>
          </div>
        )}
      </div>

      {/* Top grid */}
      <div className="pf-grid">
        {/* Main */}
        <section className="pf-hero">
          <div className="ax-card-title" style={{ marginBottom: 4 }}>
            Información de cuenta
          </div>
          <div className="ax-meta" style={{ marginTop: 0 }}>
            Mantén tus datos actualizados. El correo es solo lectura.
          </div>

          <div className="pf-row">
            <div className="pf-field">
              <label>Nombre</label>
              {loading ? (
                <div className="pf-skel" style={{ width: "60%" }} />
              ) : (
                <input
                  className="pf-input"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  disabled={!editing}
                />
              )}
            </div>

            <div className="pf-field">
              <label>Apellidos</label>
              {loading ? (
                <div className="pf-skel" style={{ width: "70%" }} />
              ) : (
                <input
                  className="pf-input"
                  value={apellidos}
                  onChange={(e) => setApellidos(e.target.value)}
                  disabled={!editing}
                />
              )}
            </div>

            <div className="pf-field">
              <label>Teléfono</label>
              {loading ? (
                <div className="pf-skel" style={{ width: "55%" }} />
              ) : (
                <input
                  className="pf-input"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  disabled={!editing}
                  placeholder="+52 55 0000 0000"
                />
              )}
            </div>

            <div className="pf-field">
              <label>Correo</label>
              {loading ? (
                <div className="pf-skel" style={{ width: "85%" }} />
              ) : (
                <input className="pf-input" value={me?.email || ""} disabled />
              )}

              {!loading && (
                <div style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center" }}>
                  <span className={badgeClass(!!me?.email_verificado)}>
                    {me?.email_verificado ? "Email verificado" : "Email no verificado"}
                  </span>
                </div>
              )}

              <button
                className="ax-btn ax-btn--ghost"
                onClick={() => setOpenPw(true)}
                type="button"
                style={{ width: "auto", marginTop: 15 }}
              >
                Cambiar contraseña
              </button>

              <ChangePasswordModal
                open={openPw}
                onClose={() => setOpenPw(false)}
                onSuccess={() => {
                  setOpenPw(false);
                }}
              />
            </div>
          </div>
        </section>

        {/* Side */}
        <aside className="pf-side">
          <h3>Detalles</h3>

          {loading ? (
            <div className="pf-kv" style={{ gap: 12 }}>
              <div className="pf-skel" style={{ width: "100%" }} />
              <div className="pf-skel" style={{ width: "92%" }} />
              <div className="pf-skel" style={{ width: "88%" }} />
              <div className="pf-skel" style={{ width: "70%" }} />
            </div>
          ) : (
            <div className="pf-kv">
              <div className="pf-kv-row">
                <div className="pf-k">Estado</div>
                <div className="pf-v">
                  <span className={badgeClass((me?.estado || "").toLowerCase() === "active")}>
                    {me?.estado || "—"}
                  </span>
                </div>
              </div>

              <div className="pf-kv-row">
                <div className="pf-k">Creado</div>
                <div className="pf-v">{fmtDate(me?.created_at)}</div>
              </div>

              <div className="pf-kv-row">
                <div className="pf-k">Último acceso</div>
                <div className="pf-v">{fmtDate(me?.ultimo_acceso)}</div>
              </div>

              <div className="pf-kv-row">
                <div className="pf-k">ID</div>
                <div className="pf-v" title={me?.id || ""}>
                  {me?.id || "—"}
                </div>
              </div>

              <div className="pf-kv-row">
                <div className="pf-k">Rol</div>
                <div className="pf-v" title={me?.rol_id || ""}>
                  {roleName}
                </div>
              </div>

              <div className="ax-meta" style={{ marginTop: 10 }}>
                Si cambiaste tu correo, vuelve a verificarlo desde el link que te enviamos.
              </div>

              <button
                className="ax-btn ax-btn--ghost"
                type="button"
                onClick={() => loadMe?.({ force: true })}
              >
                Recargar perfil
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* -------- Mi empresa (abajo) -------- */}
      <div className="ax-card pf-company-card">
        <div className="pf-company-head">
          <div>
            <div className="ax-card-title" style={{ marginBottom: 2 }}>
              {personaMeta.title}
            </div>
            <div className="pf-company-muted">{personaMeta.sub}</div>
          </div>

          <div className="pf-actions">
            {/* ✅ Botón Editar DESAPARECE para Editor/Viewer */}
            {!tenantEditing && canEditTenant && (
              <button
                className="pf-btn pf-btn--primary"
                type="button"
                onClick={() => {
                  setTenantEditing(true);
                  setTenantMsg("");
                }}
                disabled={tenantLoading}
              >
                Editar
              </button>
            )}

            {tenantEditing && (
              <>
                <button
                  className="pf-btn pf-btn--ghost"
                  type="button"
                  onClick={handleCancelTenant}
                  disabled={tenantSaving}
                >
                  Cancelar
                </button>
                <button
                  className="pf-btn pf-btn--primary"
                  type="button"
                  onClick={handleSaveTenant}
                  disabled={
                    tenantSaving ||
                    !tRazonSocial.trim() ||
                    // nombre_comercial puede ser opcional si es física:
                    (!personaMeta.isFisica && !tNombreComercial.trim())
                  }
                >
                  {tenantSaving ? "Guardando…" : "Guardar"}
                </button>
              </>
            )}
          </div>
        </div>

        <div style={{ marginTop: 10 }}>
          {tenantMeError && (
            <div className="ax-alert ax-alert--warn" style={{ marginBottom: 10 }}>
              <div className="ax-alert-content">
                <div className="ax-alert-title">No se pudo actualizar</div>
                <div className="ax-alert-sub">{tenantMeError}</div>
              </div>
            </div>
          )}
          {tenantMsg && (
            <div className="ax-alert" style={{ marginBottom: 10 }}>
              <div className="ax-alert-content">
                <div className="ax-alert-title">Listo</div>
                <div className="ax-alert-sub">{tenantMsg}</div>
              </div>
            </div>
          )}
        </div>

        <div className="pf-row" style={{ marginTop: 12 }}>
          <div className="pf-field">
            <label>Tipo de persona</label>
            {tenantLoading ? (
              <div className="pf-skel" style={{ width: "40%" }} />
            ) : (
              <div className="pf-value">{tenantMe?.tipo_persona || "—"}</div>
            )}
          </div>

          <div className="pf-field">
            <label>Estado</label>
            {tenantLoading ? (
              <div className="pf-skel" style={{ width: "35%" }} />
            ) : (
              <div className="pf-value">
                <span className="ax-badge ax-badge--success">{tenantMe?.estado || "—"}</span>
              </div>
            )}
          </div>

          <div className="pf-field">
            <label>RFC</label>
            {tenantLoading ? (
              <div className="pf-skel" style={{ width: "60%" }} />
            ) : (
              <input className="pf-input" value={tenantMe?.rfc || ""} disabled />
            )}
          </div>

          <div className="pf-field">
            <label>{personaMeta.comercialLabel}</label>
            {tenantLoading ? (
              <div className="pf-skel" style={{ width: "80%" }} />
            ) : (
              <input
                className="pf-input"
                value={tNombreComercial}
                onChange={(e) => setTNombreComercial(e.target.value)}
                disabled={!tenantEditing || !canEditTenant}
                placeholder={personaMeta.isFisica ? "Ej. Marco" : "Ej. Axfiis"}
              />
            )}
          </div>

          <div className="pf-field">
            <label>{personaMeta.razonLabel}</label>
            {tenantLoading ? (
              <div className="pf-skel" style={{ width: "90%" }} />
            ) : (
              <input
                className="pf-input"
                value={tRazonSocial}
                onChange={(e) => setTRazonSocial(e.target.value)}
                disabled={!tenantEditing || !canEditTenant}
                placeholder={personaMeta.isFisica ? "Ej. Marco Navez" : "Ej. Axfiis SA de CV"}
              />
            )}
          </div>

          <div className="pf-field">
            <label>API Key (solo lectura)</label>
            {tenantLoading ? (
              <div className="pf-skel" style={{ width: "95%" }} />
            ) : (
              <input className="pf-input" value={tenantMe?.api_key || ""} disabled />
            )}
          </div>

          <div className="pf-field">
            <label>Creado</label>
            {tenantLoading ? (
              <div className="pf-skel" style={{ width: "55%" }} />
            ) : (
              <div className="pf-value">{fmtDate(tenantMe?.created_at)}</div>
            )}

            <button
              className="ax-btn ax-btn--ghost"
              type="button"
              onClick={() => loadTenantMe?.({ force: true })}
              disabled={tenantLoading}
              style={{ width: "auto", marginTop: 10 }}
            >
              {tenantLoading ? "Cargando…" : "Recargar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
