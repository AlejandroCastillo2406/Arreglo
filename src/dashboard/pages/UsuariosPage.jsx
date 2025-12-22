import "../styles/usuarios-page.css";
import "../styles/rfcgestion.css";

import React, { useEffect, useMemo, useState } from "react";
import config from "../utils/config";
import { useAppData } from "../context/AppDataContext";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";

// helpers
function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}


function formatDate(value) {
  if (value === null) return "Sin acceso aún";
  if (!value) return "—";

  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";

  return d.toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function estadoToBadge(estado) {
  const s = (estado || "").toLowerCase();
  if (s === "active" || s === "activo") return "ax-badge ax-badge--success";
  if (s === "pending" || s === "pendiente") return "ax-badge ax-badge--warn";
  if (s === "inactive" || s === "inactivo") return "ax-badge ax-badge--muted";
  return "ax-badge ax-badge--muted";
}

function prettyEstado(estado) {
  const s = (estado || "").toLowerCase();
  if (s === "active") return "Activo";
  if (s === "pending") return "Pendiente";
  if (s === "inactive") return "Inactivo";
  return estado || "—";
}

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

// token helper (igual que en AppDataContext)
function getBearerToken() {
  return (
    localStorage.getItem("axfiis_access_token") ||
    localStorage.getItem("token") ||
    null
  );
}

function toTitleCase(str = "") {
  return str
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function getGroupsOfUser(user) {
  // backend nuevo: puede venir como user.grupos (array) o user.grupo (string)
  if (Array.isArray(user?.grupos))
    return user.grupos.map((g) => toTitleCase(String(g)));
  if (user?.grupo) {
    if (typeof user.grupo === "string" && user.grupo.includes(",")) {
      return user.grupo.split(",").map((s) => toTitleCase(s.trim()));
    }
    return [toTitleCase(String(user.grupo))];
  }
  return [];
}

// ✅ Roles (Label -> ID) para el SELECT y payload
const ROLE_IDS = {
  ADMIN: "5412add3-0078-45fb-a1cd-5b85fdd9b3e3",
  EDITOR: "211fd472-faa1-423e-b309-9e8fd6ee8c93",
  VIEWER: "5113b807-e6ff-4c09-806a-e24c5df418a5",
};



const { VITE_APP_BACKEND } = config;
const USERS_PATH = "/api/v1/auth/users";
const CREATE_USER_PATH = "/api/v1/auth/create-user";
const UPDATE_USER_PATH = "/api/v1/auth/users"; // + /{user_id}

const MIN_USER_PASSWORD_LENGTH = 10;

function userPasswordRules(pw = "") {
  return {
    len: pw.length >= MIN_USER_PASSWORD_LENGTH,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    number: /\d/.test(pw),
    special: /[!@#$%^&*(),.?":{}|<>]/.test(pw),
  };
}





function RuleDot({ ok, label }) {
  return (
    <div className="ax-pw-rule">
      <span className={"ax-pw-dot " + (ok ? "is-ok" : "")} />
      <span className={"ax-pw-text " + (ok ? "is-ok" : "")}>{label}</span>
    </div>
  );
}



export default function UsuariosPage() {

  const [modalMode, setModalMode] = useState("create"); // "create" | "edit"
const [editingUser, setEditingUser] = useState(null); // usuario seleccionado
const [updating, setUpdating] = useState(false);
const [updateError, setUpdateError] = useState("");

 const { grupos, gruposLoading, gruposError, loadGrupos, createGrupo } = useAppData();

 const [newGroupName, setNewGroupName] = useState("");
const [creatingGroup, setCreatingGroup] = useState(false);
const [createGroupError, setCreateGroupError] = useState("");



  const [showPassword, setShowPassword] = useState(false);

  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState("");

  // ✅ Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Carrusel de grupos por usuario (por id o email)
  const [groupIndices, setGroupIndices] = useState({});

  // Modal asignar grupos a usuario
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [targetUser, setTargetUser] = useState(null); // { id, nombre, email }
  const [assignSelection, setAssignSelection] = useState([]);
  const [savingAssignment, setSavingAssignment] = useState(false);

  const [form, setForm] = useState({
    nombre: "",
    apellidos: "",
    email: "",
    telefono: "",
    password: "",
    password2: "",
    roleKey: "VIEWER", // default
  });

  const openEditModal = (u) => {
  setModalMode("edit");
  setEditingUser(u);
  setCreateError("");
  setUpdateError("");
  setFormErrors({});
  setShowPassword(false);

  // precargar SOLO lo editable
  const roleKey =
    u?.rol_id === ROLE_IDS.ADMIN ? "ADMIN"
    : u?.rol_id === ROLE_IDS.EDITOR ? "EDITOR"
    : "VIEWER";

  setForm({
    nombre: (u?.nombre || "").trim(),
    apellidos: "",  // no se usa en edición
    email: "",      // no se usa en edición
    telefono: (u?.telefono || "").trim(),
    password: "",   // no se usa en edición
    password2: "",  // no se usa en edición
    roleKey,
  });

  setIsCreateOpen(true);
};




  const [formErrors, setFormErrors] = useState({});

  const usersUrl = useMemo(() => joinUrl(VITE_APP_BACKEND, USERS_PATH), []);
  const createUserUrl = useMemo(
    () => joinUrl(VITE_APP_BACKEND, CREATE_USER_PATH),
    []
  );

  const loadUsers = async () => {
    const token = getBearerToken();
    if (!token) {
      setUsers([]);
      setUsersError("No hay sesión activa. Inicia sesión para ver usuarios.");
      return;
    }

    try {
      setLoadingUsers(true);
      setUsersError("");

      const res = await fetch(usersUrl, {
        method: "GET",
        headers: {
          accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        if (res.status === 401) {
          throw new Error(
            "No autorizado. Tu sesión pudo expirar. Vuelve a iniciar sesión."
          );
        }
        throw new Error(txt || `HTTP ${res.status}`);
      }

      const data = await res.json().catch(() => []);
      const list = Array.isArray(data) ? data : [];
      setUsers(list);
    } catch (e) {
      setUsers([]);
      setUsersError((e?.message || "Error cargando usuarios").toString());
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!grupos || grupos.length === 0) {
      loadGrupos?.({}).catch(() => {});
    }
  }, [grupos, loadGrupos]);

  const handleNextGroup = (key, totalGroups) => {
    setGroupIndices((prev) => {
      const current = prev[key] || 0;
      const next = (current + 1) % totalGroups;
      return { ...prev, [key]: next };
    });
  };

  const openAssignModal = (u) => {
    const currentGroups = getGroupsOfUser(u);
    setTargetUser({
      id: u.id,
      name: [u.nombre, u.apellidos].filter(Boolean).join(" ").trim() || "—",
      email: u.email || "—",
    });
    setAssignSelection(currentGroups);
    setIsAssignModalOpen(true);
    setNewGroupName("");
setCreateGroupError("");

  };

  const toggleAssignSelection = (groupName) => {
    setAssignSelection((prev) => {
      if (prev.includes(groupName)) return prev.filter((g) => g !== groupName);
      return [...prev, groupName];
    });
  };

  const ASSIGN_GROUPS_TO_USER_PATH = "/api/v1/auth/users";
  // ejemplo final: `${ASSIGN_GROUPS_TO_USER_PATH}/${id}/grupos`

  const handleSaveAssignments = async () => {
    if (!targetUser?.id) return;

    const token = getBearerToken();
    if (!token) {
      alert("No hay sesión activa.");
      return;
    }

    setSavingAssignment(true);
    try {
      // ✅ ajusta esta URL según backend:
     const url = joinUrl(
  VITE_APP_BACKEND,
  `/api/v1/auth/users/${encodeURIComponent(targetUser.id)}/grupos`
);


      const res = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ grupos: assignSelection }),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(txt || `HTTP ${res.status}`);
      }

      // Actualiza UI local (sin recargar)
      setUsers((prev) =>
        prev.map((u) =>
          u.id === targetUser.id ? { ...u, grupos: assignSelection } : u
        )
      );

      setIsAssignModalOpen(false);
    } catch (e) {
      console.error(e);
      alert(`Error al asignar grupos: ${e.message}`);
    } finally {
      setSavingAssignment(false);
    }
  };

  // ========= Modal helpers =========
  const openCreateModal = () => {
  setModalMode("create");
  setEditingUser(null);
  setCreateError("");
  setUpdateError("");
  setFormErrors({});
  setShowPassword(false);
  setForm({
    nombre: "",
    apellidos: "",
    email: "",
    telefono: "",
    password: "",
    password2: "",
    roleKey: "VIEWER",
  });
  setIsCreateOpen(true);
};

const validateEdit = () => {
  const e = {};
  const nombre = (form.nombre || "").trim();
  const telefono = (form.telefono || "").trim();
  const roleKey = form.roleKey;

  // En el backend son Optional, pero UX: que al menos no manden vacío accidentalmente
  if (!nombre) e.nombre = "El nombre es obligatorio.";
  if (!telefono) e.telefono = "El teléfono es obligatorio.";
  else if (!/^[+0-9()\-\s]{7,20}$/.test(telefono))
    e.telefono = "Teléfono inválido (usa números, espacios y +).";

  if (!roleKey || !ROLE_IDS[roleKey]) e.roleKey = "Selecciona un rol válido.";

  setFormErrors(e);
  return Object.keys(e).length === 0;
};


const handleCreateGroupInline = async () => {
  const name = (newGroupName || "").trim();
  if (!name) {
    setCreateGroupError("El nombre del grupo es obligatorio.");
    return;
  }
  if (!createGrupo) return;

  try {
    setCreatingGroup(true);
    setCreateGroupError("");
    const created = await createGrupo(name);

    // deja seleccionado el nuevo grupo automáticamente
    if (created?.nombre_grupo) {
      const gName = toTitleCase(created.nombre_grupo);
      setAssignSelection((prev) => (prev.includes(gName) ? prev : [...prev, gName]));
    }

    setNewGroupName("");
    // opcional: refrescar lista de grupos por si backend normaliza algo
    await loadGrupos?.({ force: true });
  } catch (e) {
    setCreateGroupError((e?.message || "No se pudo crear el grupo").toString());
  } finally {
    setCreatingGroup(false);
  }
};



const handleUpdateUser = async (ev) => {
  ev?.preventDefault?.();

  const token = getBearerToken();
  if (!token) {
    setUpdateError("No hay sesión activa. Inicia sesión para editar usuarios.");
    return;
  }
  if (!editingUser?.id) {
    setUpdateError("No se encontró el usuario a editar.");
    return;
  }
  if (!validateEdit()) return;

  setUpdating(true);
  setUpdateError("");

  try {
    const url = joinUrl(
      VITE_APP_BACKEND,
      `${UPDATE_USER_PATH}/${encodeURIComponent(editingUser.id)}`
    );

    const payload = {
      nombre: (form.nombre || "").trim() || null,
      telefono: (form.telefono || "").trim() || null,
      rol_id: ROLE_IDS[form.roleKey],
    };

    const res = await fetch(url, {
      method: "PUT",
      headers: {
        accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      if (res.status === 401) throw new Error("No autorizado. Tu sesión pudo expirar.");
      throw new Error(txt || `HTTP ${res.status}`);
    }

    // refresca tabla
    setIsCreateOpen(false);
    await loadUsers();
  } catch (err) {
    setUpdateError((err?.message || "No se pudo actualizar el usuario.").toString());
  } finally {
    setUpdating(false);
  }
};


  const closeCreateModal = () => {
    if (creating) return;
    setIsCreateOpen(false);
  };

  const setField = (key, val) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setFormErrors((prev) => ({ ...prev, [key]: "" }));
    setCreateError("");
  };

  const validateCreate = () => {
    const e = {};
    const nombre = (form.nombre || "").trim();
    const apellidos = (form.apellidos || "").trim();
    const email = (form.email || "").trim();
    const telefono = (form.telefono || "").trim();
    const password = form.password || "";
    const password2 = form.password2 || "";
    const roleKey = form.roleKey;

    if (!nombre) e.nombre = "El nombre es obligatorio.";
    if (!apellidos) e.apellidos = "Los apellidos son obligatorios.";

    if (!email) e.email = "El correo es obligatorio.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      e.email = "Correo inválido.";

    if (!telefono) e.telefono = "El teléfono es obligatorio.";
    else if (!/^[+0-9()\-\s]{7,20}$/.test(telefono))
      e.telefono = "Teléfono inválido (usa números, espacios y +).";

   const rules = userPasswordRules(password);

if (!password) e.password = "La contraseña es obligatoria.";
else if (!rules.len) e.password = `Mínimo ${MIN_USER_PASSWORD_LENGTH} caracteres.`;
else if (!rules.upper) e.password = "Incluye al menos 1 mayúscula.";
else if (!rules.lower) e.password = "Incluye al menos 1 minúscula.";
else if (!rules.number) e.password = "Incluye al menos 1 número.";
else if (!rules.special) e.password = "Incluye al menos 1 carácter especial.";

if (!password2) e.password2 = "Confirma tu contraseña.";
else if (password !== password2) e.password2 = "Las contraseñas no coinciden.";




    if (!roleKey || !ROLE_IDS[roleKey]) e.roleKey = "Selecciona un rol válido.";

    setFormErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleCreateUser = async (ev) => {
    ev?.preventDefault?.();

    const token = getBearerToken();
    if (!token) {
      setCreateError(
        "No hay sesión activa. Inicia sesión para crear usuarios."
      );
      return;
    }

    if (!validateCreate()) return;

    setCreating(true);
    setCreateError("");

    try {
      const payload = {
        nombre: form.nombre.trim(),
        apellidos: form.apellidos.trim(),
        email: form.email.trim(),
        telefono: form.telefono.trim(),
        password: form.password,
        rol_id: ROLE_IDS[form.roleKey],
      };

      const res = await fetch(createUserUrl, {
        method: "POST",
        headers: {
          accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        if (res.status === 401)
          throw new Error("No autorizado. Tu sesión pudo expirar.");
        throw new Error(txt || `HTTP ${res.status}`);
      }

      // success
      setIsCreateOpen(false);
      await loadUsers();
    } catch (err) {
      setCreateError(
        (err?.message || "No se pudo crear el usuario.").toString()
      );
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      {/* Header */}
      <div className="ax-card ax-card--row ax-card--flush">
        <div>
          <h2 className="ax-page-title">Usuarios y accesos</h2>
          <p className="ax-subtitle">
            Administra los miembros de tu organización, sus roles y permisos.
          </p>
        </div>
        <div className="ax-actions">
          {/* ✅ abre modal */}
          <button
            className="ax-btn ax-btn--primary ax-btn-concil"
            onClick={openCreateModal}
            type="button"
          >
            Agregar usuario
          </button>
          <button className="ax-btn ax-btn--ghost ax-btn-dr" type="button">
            Configurar roles
          </button>
        </div>
      </div>

      {/* Tiles de gestión rápida */}
      <div className="ax-tiles">
        <Tile
          icon="👥"
          title="Usuarios activos"
          desc="Ver y editar usuarios actuales."
        />
        <Tile
          icon="🔑"
          title="Roles y permisos"
          desc="Configura los niveles de acceso."
        />
        <Tile
          icon="🔔"
          title="Alertas y notificaciones"
          desc="Personaliza las alertas de cada usuario."
        />
        <Tile
          icon="📊"
          title="Subgrupos de RFCs"
          desc="Asigna conjuntos de RFCs a analistas."
        />
        <Tile
          icon="🧾"
          title="Auditoría de accesos"
          desc="Consulta registros de actividad y accesos."
        />
        <Tile
          icon="✉️"
          title="Invitaciones pendientes"
          desc="Gestiona invitaciones y estados de ingreso."
        />
      </div>

      {/* Tabla de usuarios actuales */}
      <div className="ax-card">
        <div className="ax-card-header">
          <h3 className="ax-card-title">Usuarios actuales</h3>

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              className="ax-btn ax-btn--ghost"
              type="button"
              onClick={loadUsers}
              disabled={loadingUsers}
              title="Recargar"
            >
              {loadingUsers ? "Actualizando..." : "↻"}
            </button>
            {/* <button className="ax-link" type="button">
              Ver todo
            </button> */}
          </div>
        </div>

        {usersError ? (
          <div className="ax-error" style={{ marginTop: 8 }}>
            {usersError}
          </div>
        ) : null}

        <div className="ax-table-wrap">
          <table className="ax-table ax-table--users">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Apellidos</th>
                <th>Correo</th>
                <th>Teléfono</th>
                <th>Rol</th>
                <th>Subgrupos</th>
                <th>Estado</th>
                <th>Último acceso</th>
                <th>Acción</th>
              </tr>
            </thead>

            <tbody>
              {loadingUsers ? (
                <tr>
                  <td
                    colSpan={9}
                    style={{ padding: 16, color: "var(--muted)" }}
                  >
                    Cargando usuarios…
                  </td>
                </tr>
              ) : null}

              {!loadingUsers && Array.isArray(users) && users.length === 0 ? (
                <tr>
                  {/* ✅ colSpan correcto */}
                  <td
                    colSpan={9}
                    style={{ padding: 16, color: "var(--muted)" }}
                  >
                    Sin usuarios.
                  </td>
                </tr>
              ) : null}

              {!loadingUsers &&
                Array.isArray(users) &&
                users.map((u) => {
                  const nombre = (u?.nombre || "").trim() || "—";
                  const apellidos = (u?.apellidos || "").trim() || "—";
                  const email = (u?.email || "").trim() || "—";
                  const telefono = (u?.telefono || "").trim() || "—";

                  const rol = rolIdToName(u?.rol_id);
                  const subgrupos = "Sin grupos";

                  const estadoText = prettyEstado(u?.estado);
                  const badgeCls = estadoToBadge(u?.estado);

                  return (
                    <tr key={u.id || u.email}>
  <td data-label="Nombre">{nombre}</td>
  <td data-label="Apellidos">{apellidos}</td>
  <td data-label="Correo">{email}</td>
  <td data-label="Teléfono">{telefono}</td>
  <td data-label="Rol">{rol}</td>

  <td data-label="Subgrupos">
    <div className="rf-group-cell">
      <div className="rf-carousel-top">
        {(() => {
          const userGroups = getGroupsOfUser(u);
          const key = u.id || u.email;
          const currentIndex = groupIndices[key] || 0;
          const safeIndex = currentIndex < userGroups.length ? currentIndex : 0;
          const currentGroupView = userGroups.length > 0 ? userGroups[safeIndex] : null;

          return (
            <>
              {currentGroupView ? (
                <span className="rf-carousel-text">{currentGroupView}</span>
              ) : (
                <span className="rf-no-group">Sin grupos</span>
              )}

              <button
                className="rf-carousel-arrow"
                disabled={userGroups.length <= 1}
                onClick={() => handleNextGroup(key, userGroups.length)}
                title="Ver siguiente grupo"
                type="button"
              >
                ›
              </button>
            </>
          );
        })()}
      </div>

      <button
        className="rf-assign-trigger"
        onClick={() => openAssignModal(u)}
        type="button"
      >
        Asignar grupos
      </button>
    </div>
  </td>

  <td data-label="Estado">
    <span className={badgeCls}>{estadoText}</span>
  </td>

  <td data-label="Último acceso">{formatDate(u?.ultimo_acceso)}</td>

  <td data-label="Acción">
    <button className="ax-link" type="button" onClick={() => openEditModal(u)}>
  Editar
</button>
  </td>
</tr>

                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Configuraciones rápidas + Notas */}
      <div className="ax-grid ax-grid--two">
        <div className="ax-card">
          <h3 className="ax-card-title">Configuraciones rápidas</h3>
          <ul className="ax-bullets">
            <li>⚙️ Configurar alertas globales</li>
            <li>📜 Ver política de roles</li>
            <li>✅ Revisar invitaciones recientes</li>
          </ul>
        </div>

        <div className="ax-card">
          <h3 className="ax-card-title">Notas del sistema</h3>
          <p className="ax-meta" style={{ marginTop: 8 }}>
            Se agregaron nuevos permisos para conciliaciones automáticas y
            asignación de roles personalizados. Los cambios entrarán en vigor el
            15 Oct 2025.
          </p>
        </div>
      </div>

      {/* ✅ MODAL: Crear usuario (estilo como tus otros modales) */}
      <div className={`ax-modal ${isCreateOpen ? "ax-modal--open" : ""}`}>
        <div className="ax-modal-backdrop" onClick={closeCreateModal}></div>

        <div className="ax-modal-dialog" style={{ maxWidth: 560 }}>
          <div className="ax-modal-head">
            <div className="ax-modal-title">
  {modalMode === "edit" ? "Editar usuario" : "Nuevo usuario"}
</div>

            <button
              className="ax-modal-close"
              onClick={closeCreateModal}
              type="button"
            >
              ×
            </button>
          </div>

          <form onSubmit={modalMode === "edit" ? handleUpdateUser : handleCreateUser}>
      <div className="rf-modal-body">
        {modalMode === "edit" ? (
          updateError ? <div className="ax-error" style={{ marginBottom: 10 }}>{updateError}</div> : null
        ) : (
          createError ? <div className="ax-error" style={{ marginBottom: 10 }}>{createError}</div> : null
        )}

        <div className="ax-control">
          <label className="ax-label">Nombre</label>
          <input
            className="ax-input"
            placeholder="Ej. Juan"
            value={form.nombre}
            onChange={(e) => setField("nombre", e.target.value)}
            autoFocus
          />
          {formErrors.nombre ? (
            <div className="ax-help ax-help--error">
              {formErrors.nombre}
            </div>
          ) : null}
        </div>

        {modalMode === "create" ? (
          <>
            {/* Apellidos */}
            <div className="ax-control">
              <label className="ax-label">Apellidos</label>
              <input
                className="ax-input"
                placeholder="Ej. Pérez López"
                value={form.apellidos}
                onChange={(e) => setField("apellidos", e.target.value)}
              />
              {formErrors.apellidos ? (
                <div className="ax-help ax-help--error">{formErrors.apellidos}</div>
              ) : null}
            </div>

            {/* Correo */}
            <div className="ax-control">
              <label className="ax-label">Correo</label>
              <input
                className="ax-input"
                placeholder="empleado@empresa.com"
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
              />
              {formErrors.email ? (
                <div className="ax-help ax-help--error">{formErrors.email}</div>
              ) : null}
            </div>
          </>
        ) : null}

        <div className="ax-control">
          <label className="ax-label">Teléfono</label>
          <input
            className="ax-input"
            placeholder="+52 555 1234567"
            value={form.telefono}
            onChange={(e) => setField("telefono", e.target.value)}
          />
          {formErrors.telefono ? (
            <div className="ax-help ax-help--error">
              {formErrors.telefono}
            </div>
          ) : null}
        </div>

       {modalMode === "create" ? (
  <>
    {/* Contraseña */}
    <div className="ax-control">
      <label className="ax-label">Contraseña</label>
      <div className="ax-input-wrap">
        <input
          className={`ax-input ${formErrors.password ? "ax-input--error" : ""}`}
          type={showPassword ? "text" : "password"}
          placeholder={`Mín. ${MIN_USER_PASSWORD_LENGTH} caracteres`}
          value={form.password}
          onChange={(e) => setField("password", e.target.value)}
        />
        <button
          type="button"
          className="ax-pass-toggle"
          onClick={() => setShowPassword((p) => !p)}
          aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          title={showPassword ? "Ocultar" : "Mostrar"}
        >
          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {formErrors.password ? (
        <div className="ax-help ax-help--error">{formErrors.password}</div>
      ) : null}
    </div>

    {/* Confirmar contraseña */}
    <div className="ax-control">
      <label className="ax-label">Confirmar contraseña</label>
      <div className="ax-input-wrap">
        <input
          className={`ax-input ${formErrors.password2 ? "ax-input--error" : ""}`}
          type={showPassword ? "text" : "password"}
          placeholder="Repite la contraseña"
          value={form.password2}
          onChange={(e) => setField("password2", e.target.value)}
        />
      </div>
      {formErrors.password2 ? (
        <div className="ax-help ax-help--error">{formErrors.password2}</div>
      ) : null}
    </div>

    {/* ✅ Caja premium con dots (como Hero) */}
    {(() => {
      const rules = userPasswordRules(form.password || "");
      const pwMatch =
        (form.password || "").trim().length > 0 &&
        (form.password2 || "").trim().length > 0 &&
        form.password === form.password2;

      return (
        <div className="ax-pw-box" style={{ marginTop: 10 }}>
          <div className="ax-pw-title">
            <span className="ax-pw-title-ic">
              <ShieldCheck size={16} />
            </span>
            Requisitos de contraseña
          </div>

         <div className="ax-pw-rules">
  <RuleDot ok={rules.len} label={`Mínimo ${MIN_USER_PASSWORD_LENGTH} caracteres`} />
  <RuleDot ok={rules.upper} label="Una mayúscula" />
  <RuleDot ok={rules.lower} label="Una minúscula" />
  <RuleDot ok={rules.number} label="Un número" />
  <RuleDot ok={rules.special} label="Un carácter especial" />
  <RuleDot ok={pwMatch} label="Coinciden" />
</div>

        </div>
      );
    })()}
  </>
) : null}



  


        <div className="ax-control">
          <label className="ax-label">Rol</label>
          <select
            className="ax-input"
            value={form.roleKey}
            onChange={(e) => setField("roleKey", e.target.value)}
          >
            <option value="ADMIN">ADMIN</option>
            <option value="EDITOR">EDITOR</option>
            <option value="VIEWER">VIEWER</option>
          </select>
          {formErrors.roleKey ? (
            <div className="ax-help ax-help--error">
              {formErrors.roleKey}
            </div>
          ) : null}
        </div>
      </div>

      <div className="ax-modal-foot">
        <button
          className="ax-btn ax-btn--ghost"
          type="button"
          onClick={closeCreateModal}
          disabled={modalMode === "edit" ? updating : creating}
        >
          Cancelar
        </button>
        <button
          className="ax-btn ax-btn--primary"
          type="submit"
          disabled={modalMode === "edit" ? updating : creating}
        >
          {modalMode === "edit"
            ? (updating ? "Guardando..." : "Guardar cambios")
            : (creating ? "Creando..." : "Crear usuario")}
        </button>
      </div>
    </form>
  </div>
</div>

      {/* MODAL: ASIGNAR GRUPOS A USUARIO */}
<div className={`ax-modal ${isAssignModalOpen ? "ax-modal--open" : ""}`}>
  <div className="ax-modal-backdrop" onClick={() => setIsAssignModalOpen(false)}></div>

  <div className="ax-modal-dialog" style={{ maxWidth: "500px" }}>
    <div className="ax-modal-head">
      <div className="ax-modal-title">Asignar Grupos</div>
      <button className="ax-modal-close" onClick={() => setIsAssignModalOpen(false)} type="button">
        ×
      </button>
    </div>

    <div className="rf-modal-body">
      {targetUser && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12, color: "var(--muted)" }}>Editando grupos para:</div>
          <div style={{ fontWeight: 700 }}>{targetUser.name}</div>
          <div style={{ fontSize: 12, color: "var(--brand)" }}>{targetUser.email}</div>
        </div>
      )}

      {gruposError ? (
        <div className="ax-error" style={{ marginBottom: 10 }}>
          {gruposError}
        </div>
      ) : null}

      <div className="ax-control" style={{ marginBottom: 12 }}>
  <label className="ax-label">Crear nuevo grupo aquí</label>

  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
    <input
      className="ax-input"
      placeholder="Ej. Arquitectura, Proveedores VIP..."
      value={newGroupName}
      onChange={(e) => {
        setNewGroupName(e.target.value);
        setCreateGroupError("");
      }}
      disabled={creatingGroup}
    />

    <button
      type="button"
      className="ax-btn ax-btn--primary"
      onClick={handleCreateGroupInline}
      disabled={creatingGroup}
      style={{ whiteSpace: "nowrap" }}
    >
      {creatingGroup ? "Creando..." : "+"}
    </button>
  </div>

  {createGroupError ? (
    <div className="ax-help ax-help--error">{createGroupError}</div>
  ) : null}

  {/* <div className="ax-meta" style={{ marginTop: 6 }}>
    * El grupo se creará y podrás seleccionarlo aquí mismo.
  </div> */}
</div>


      <label className="ax-label">Selecciona los grupos:</label>

      <div className="rf-checkbox-list-container">
        {gruposLoading ? (
          <div style={{ padding: 12, color: "var(--muted)" }}>Cargando grupos…</div>
        ) : null}

        {!gruposLoading && (!grupos || grupos.length === 0) ? (
          <div style={{ padding: 12, fontStyle: "italic" }}>No hay grupos creados.</div>
        ) : null}

        {!gruposLoading &&
          Array.isArray(grupos) &&
          grupos.map((g) => {
            const gName = toTitleCase(g.nombre_grupo || g.nombre || g.name || "");
            if (!gName) return null;

            return (
              <div
                key={g.id || gName}
                className="rf-checkbox-item"
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingRight: "8px" }}
              >
                <label style={{ display: "flex", alignItems: "center", flex: 1, cursor: "pointer", margin: 0, padding: 0 }}>
                  <input
                    type="checkbox"
                    checked={assignSelection.includes(gName)}
                    onChange={() => toggleAssignSelection(gName)}
                  />
                  <div className="rf-checkbox-label">
                    <span>{gName}</span>
                  </div>
                </label>
              </div>
            );
          })}
      </div>

      {/* <div className="ax-meta" style={{ marginTop: 8 }}>
        Seleccionados: <b>{assignSelection.length}</b>
      </div> */}
    </div>

    <div className="ax-modal-foot">
      <button
        className="ax-btn ax-btn--ghost"
        type="button"
        onClick={() => setIsAssignModalOpen(false)}
        style={{ width: "auto" }}
        disabled={savingAssignment}
      >
        Cancelar
      </button>

      <button
        className="ax-btn ax-btn--primary"
        type="button"
        onClick={handleSaveAssignments}
        disabled={savingAssignment}
      >
        {savingAssignment ? "Guardando..." : "Guardar Cambios"}
      </button>
    </div>
  </div>
</div>

    </>
  );
}

function Tile({ icon, title, desc }) {
  return (
    <div className="ax-tile">
      <div className="ax-tile-icon" aria-hidden>
        {icon}
      </div>
      <div className="ax-tile-text">
        <div className="ax-tile-title">{title}</div>
        <div className="ax-tile-desc">{desc}</div>
      </div>
    </div>
  );
}
