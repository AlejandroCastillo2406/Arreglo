// src/pages/UsuariosPage.jsx
import "../styles/usuarios-page.css";
import "../styles/rfcgestion.css";
import Loader from "../components/Loader";

import React, { useEffect, useState, useRef } from "react";
import { Eye, EyeOff, ShieldCheck, Trash2 } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import config from "../utils/config";
import ConfirmModal from "../components/ConfirmModal";
const { VITE_APP_BACKEND, VITE_AUTH_USERS } = config;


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

function toTitleCase(str = "") {
  return str
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function getGroupsOfUser(user) {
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

function getUserId(u) {
  return u?.id || u?.user_id || u?._id || null;
}

const getBearerToken = () =>
  localStorage.getItem("axfiis_access_token") ||
  localStorage.getItem("token") ||
  null;

// Roles (Label -> ID) para el SELECT y payload
const ROLE_IDS = {
  ADMIN: "5412add3-0078-45fb-a1cd-5b85fdd9b3e3",
  EDITOR: "211fd472-faa1-423e-b309-9e8fd6ee8c93",
  VIEWER: "5113b807-e6ff-4c09-806a-e24c5df418a5",
};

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


function isLimitUsersError(msg = "") {
  const s = String(msg || "").toLowerCase();
  return (
    s.includes("límite de usuarios") ||
    s.includes("limite de usuarios") ||
    (s.includes("límite") && s.includes("usuarios")) ||
    (s.includes("limit") && s.includes("users"))
  );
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
  const [editingUser, setEditingUser] = useState(null);

 
  const {
    users,
    usersLoading,
    usersError,
    loadUsers,
    createUser,
    updateUser,
    assignGroupsToUser,

    grupos,
    gruposLoading,
    gruposError,
    loadGrupos,
    createGrupo,
  } = useAppData();

  // UI states
  const [showPassword, setShowPassword] = useState(false);

  // Modal crear/editar
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  const [updating, setUpdating] = useState(false);
  const [updateError, setUpdateError] = useState("");

  const [formErrors, setFormErrors] = useState({});

  const [form, setForm] = useState({
    nombre: "",
    apellidos: "",
    email: "",
    telefono: "",
    password: "",
    password2: "",
    roleKey: "VIEWER",
    estado: "activo",
    grupos: [], // Array de nombres de grupos seleccionados
  });

  // Wizard states (solo para crear usuario)
  const [wizardStep, setWizardStep] = useState(1); // 1: Info básica, 2: Credenciales, 3: Rol y grupos
  const totalWizardSteps = 3;

  // Carrusel de grupos por usuario (por id o email)
  const [groupIndices, setGroupIndices] = useState({});

  // Modal asignar grupos
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [targetUser, setTargetUser] = useState(null);
  const [assignSelection, setAssignSelection] = useState([]);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [isAssignModalForNewUser, setIsAssignModalForNewUser] = useState(false); // Para saber si es desde el wizard

  // Crear grupo inline dentro del modal asignar
  const [newGroupName, setNewGroupName] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [createGroupError, setCreateGroupError] = useState("");

  const isInitialLoading = usersLoading && (!users || users.length === 0);

  const loadGruposRef = useRef(loadGrupos);
  loadGruposRef.current = loadGrupos;

  // ConfirmModal eliminar
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [locallyDeletedIds, setLocallyDeletedIds] = useState([]);

  // carga inicial (usa cache del context)
  useEffect(() => {
    loadUsers?.({}).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cargar grupos si aún no hay nada (evitar bucle: no depender de loadGrupos)
  useEffect(() => {
    if (grupos != null && grupos.length > 0) return;
    loadGruposRef.current?.({}).catch(() => {});
  }, [grupos]);

  const setField = (key, val) => {
    setForm((prev) => ({ ...prev, [key]: val }));
    setFormErrors((prev) => ({ ...prev, [key]: "" }));
    setCreateError("");
    setUpdateError("");
  };

  const openCreateModal = () => {
    setModalMode("create");
    setEditingUser(null);
    setCreateError("");
    setUpdateError("");
    setFormErrors({});
    setShowPassword(false);
    setWizardStep(1); // Resetear al paso 1
    setForm({
      nombre: "",
      apellidos: "",
      email: "",
      telefono: "",
      password: "",
      password2: "",
      roleKey: "VIEWER",
      estado: "activo",
      grupos: [],
    });
    setIsCreateOpen(true);
  };

 


  const openEditModal = (u) => {
    setModalMode("edit");
    setEditingUser(u);
    setCreateError("");
    setUpdateError("");
    setFormErrors({});
    setShowPassword(false);

    //Se comenta el editor porque estará deshabilitado
    {{/*const roleKey =
      u?.rol_id === ROLE_IDS.ADMIN
        ? "ADMIN"
        : u?.rol_id === ROLE_IDS.EDITOR
        ? "EDITOR"
        : "VIEWER";*/}}
    const roleKey =
      u?.rol_id === ROLE_IDS.ADMIN
        ? "ADMIN"
        : u?.rol_id === ROLE_IDS.VIEWER
        ? "VIEWER"
        : "VIEWER";

         const estadoValue =
  String(u?.estado || "").toLowerCase() === "inactive" ||
  String(u?.estado || "").toLowerCase() === "inactivo"
    ? "inactivo"
    : "activo";

    setForm({
      nombre: (u?.nombre || "").trim(),
      apellidos: "",
      email: "",
      telefono: (u?.telefono || "").trim(),
      password: "",
      password2: "",
      roleKey,
      estado: estadoValue,
    });

    setIsCreateOpen(true);
  };

  const closeCreateModal = () => {
    if (creating || updating) return;
    setIsCreateOpen(false);
    setWizardStep(1); // Resetear wizard al cerrar
    setIsAssignModalForNewUser(false); // Resetear estado del modal de grupos
  };

  // Validaciones por paso del wizard
  const validateStep1 = () => {
    const e = {};
    const nombre = (form.nombre || "").trim();
    const apellidos = (form.apellidos || "").trim();
    const telefono = (form.telefono || "").trim();

    if (!nombre) e.nombre = "El nombre es obligatorio.";
    if (!apellidos) e.apellidos = "Los apellidos son obligatorios.";
    
    if (!telefono) {
      e.telefono = "El teléfono es obligatorio.";
    } else {
      // Remover espacios, guiones, paréntesis y otros caracteres especiales para contar solo dígitos
      const telefonoLimpio = telefono.replace(/\D/g, "");
      if (telefonoLimpio.length !== 10) {
        e.telefono = "El teléfono debe tener exactamente 10 dígitos.";
      } else if (!/^\d{10}$/.test(telefonoLimpio)) {
        e.telefono = "El teléfono solo debe contener números.";
      }
    }

    setFormErrors(e);
    return Object.keys(e).length === 0;
  };

  const validateStep2 = () => {
    const e = {};
    const email = (form.email || "").trim();
    const password = form.password || "";
    const password2 = form.password2 || "";
    const rules = userPasswordRules(password);

    if (!email) {
      e.email = "El correo es obligatorio.";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      e.email = "Correo inválido.";
    }

    if (!password) e.password = "La contraseña es obligatoria.";
    else if (!rules.len)
      e.password = `Mínimo ${MIN_USER_PASSWORD_LENGTH} caracteres.`;
    else if (!rules.upper) e.password = "Incluye al menos 1 mayúscula.";
    else if (!rules.lower) e.password = "Incluye al menos 1 minúscula.";
    else if (!rules.number) e.password = "Incluye al menos 1 número.";
    else if (!rules.special)
      e.password = "Incluye al menos 1 carácter especial.";

    if (!password2) e.password2 = "Confirma tu contraseña.";
    else if (password !== password2)
      e.password2 = "Las contraseñas no coinciden.";

    setFormErrors(e);
    return Object.keys(e).length === 0;
  };

  const validateStep3 = () => {
    const e = {};
    const roleKey = form.roleKey;

    if (!roleKey || !ROLE_IDS[roleKey]) e.roleKey = "Selecciona un rol válido.";

    setFormErrors(e);
    return Object.keys(e).length === 0;
  };

  const validateCreate = () => {
    return validateStep1() && validateStep2() && validateStep3();
  };

  const validateEdit = () => {
    const e = {};
    const nombre = (form.nombre || "").trim();
    const telefono = (form.telefono || "").trim();
    const roleKey = form.roleKey;
   

    if (!nombre) e.nombre = "El nombre es obligatorio.";
    
    if (!telefono) {
      e.telefono = "El teléfono es obligatorio.";
    } else {
      // Remover espacios, guiones, paréntesis y otros caracteres especiales para contar solo dígitos
      const telefonoLimpio = telefono.replace(/\D/g, "");
      if (telefonoLimpio.length !== 10) {
        e.telefono = "El teléfono debe tener exactamente 10 dígitos.";
      } else if (!/^\d{10}$/.test(telefonoLimpio)) {
        e.telefono = "El teléfono solo debe contener números.";
      }
    }

    if (!roleKey || !ROLE_IDS[roleKey]) e.roleKey = "Selecciona un rol válido.";
    const estado = (form.estado || "").toLowerCase();
    if (!["activo", "inactivo"].includes(estado)) e.estado = "Selecciona un estado válido.";

    setFormErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleNextStep = () => {
    if (wizardStep === 1) {
      if (!validateStep1()) return;
      setWizardStep(2);
    } else if (wizardStep === 2) {
      if (!validateStep2()) return;
      setWizardStep(3);
    }
  };

  const handlePreviousStep = () => {
    if (wizardStep > 1) {
      setWizardStep(wizardStep - 1);
    }
  };

  const handleCreateUser = async (ev) => {
    ev?.preventDefault?.();
    if (wizardStep < totalWizardSteps) {
      // Si no estamos en el último paso, avanzar
      handleNextStep();
      return;
    }

    // Validar paso 3 antes de crear
    if (!validateStep3()) return;

    setCreating(true);
    setCreateError("");

    try {
      // Limpiar teléfono (solo números) antes de enviar
      const telefonoLimpio = (form.telefono || "").replace(/\D/g, "");

      const rolId = form.roleKey && ROLE_IDS[form.roleKey] ? ROLE_IDS[form.roleKey] : null;
      const payload = {
        nombre: form.nombre.trim(),
        apellidos: (form.apellidos || "").trim() || null,
        email: form.email.trim().toLowerCase(),
        telefono: telefonoLimpio || null,
        password: form.password,
        rol_id: rolId,
        grupos: Array.isArray(form.grupos) ? form.grupos : [],
      };

      await createUser(payload);
      setIsCreateOpen(false);
      setWizardStep(1); // Resetear wizard
    } catch (err) {
      setCreateError(
        (err?.message || "No se pudo crear el usuario.").toString()
      );
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateUser = async (ev) => {
    ev?.preventDefault?.();
    const userId = getUserId(editingUser);
    if (!userId) {
      setUpdateError("No se encontró el usuario a editar.");
      return;
    }
    if (!validateEdit()) return;

    setUpdating(true);
    setUpdateError("");

    try {
      const payload = {
        nombre: (form.nombre || "").trim() || null,
        telefono: (form.telefono || "").trim() || null,
        rol_id: ROLE_IDS[form.roleKey],
        estado: (form.estado || "").toLowerCase() === "inactivo" ? "inactive" : "active",
      };

      await updateUser(userId, payload);
      setIsCreateOpen(false);
    } catch (err) {
      setUpdateError(
        (err?.message || "No se pudo actualizar el usuario.").toString()
      );
    } finally {
      setUpdating(false);
    }
  };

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
      id: getUserId(u),
      name: [u.nombre, u.apellidos].filter(Boolean).join(" ").trim() || "—",
      email: u.email || "—",
    });
    setAssignSelection(currentGroups);
    setIsAssignModalForNewUser(false); // No es para nuevo usuario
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

  // Para el wizard de crear usuario
  const toggleGrupoForNewUser = (groupName) => {
    setForm((prev) => {
      const currentGrupos = prev.grupos || [];
      const newGrupos = currentGrupos.includes(groupName)
        ? currentGrupos.filter((g) => g !== groupName)
        : [...currentGrupos, groupName];
      return { ...prev, grupos: newGrupos };
    });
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

      // auto-select
      if (created?.nombre_grupo) {
        const gName = toTitleCase(created.nombre_grupo);
        setAssignSelection((prev) =>
          prev.includes(gName) ? prev : [...prev, gName]
        );
      }

      setNewGroupName("");
      await loadGrupos?.({ force: true });
    } catch (e) {
      setCreateGroupError((e?.message || "No se pudo crear el grupo").toString());
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleSaveAssignments = async () => {
    setSavingAssignment(true);
    try {
      if (isAssignModalForNewUser) {
        // Si es para un nuevo usuario (desde el wizard), solo actualizar el estado del formulario
        setForm((prev) => ({ ...prev, grupos: assignSelection }));
        setIsAssignModalOpen(false);
        setIsAssignModalForNewUser(false);
      } else {
        // Si es para un usuario existente, hacer el PUT al servidor
        if (!targetUser?.id) return;
        await assignGroupsToUser(targetUser.id, assignSelection);
        setIsAssignModalOpen(false);
      }
    } catch (e) {
      console.error(e);
      alert(`Error al asignar grupos: ${e.message}`);
    } finally {
      setSavingAssignment(false);
    }
  };


  const openDelete = (u) => {
    const id = getUserId(u);
    if (!id) return;

    setDeleteError("");
    setDeleteTarget({
      id,
      nombre: (u?.nombre || "").trim() || "—",
      apellidos: (u?.apellidos || "").trim() || "—",
      email: (u?.email || "").trim() || "—",
    });
    setDeleteOpen(true);
  };

  const closeDelete = () => {
    if (deleting) return;
    setDeleteOpen(false);
    setDeleteTarget(null);
    setDeleteError("");
  };

  const handleConfirmDelete = async () => {
    const userId = deleteTarget?.id;
    if (!userId) return;

    const token = getBearerToken();
    if (!token) {
      setDeleteError("No hay sesión activa. Inicia sesión para eliminar usuarios.");
      return;
    }

    setDeleting(true);
    setDeleteError("");

    
    setLocallyDeletedIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));

   try {
  const baseUsers = joinUrl(VITE_APP_BACKEND, VITE_AUTH_USERS);
  const url = `${baseUsers}/${encodeURIComponent(userId)}`;

  const res = await fetch(url, {
    method: "DELETE",
    headers: {
      accept: "application/json",
      Authorization: `Bearer ${token}`,
    },
  });

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error((txt || `HTTP ${res.status}`).toString());
      }

      setDeleteOpen(false);
      setDeleteTarget(null);

      // sincroniza cache del context
      await loadUsers?.({ force: true });
    } catch (e) {
      // rollback
      setLocallyDeletedIds((prev) => prev.filter((x) => x !== userId));
      setDeleteError((e?.message || "No se pudo eliminar el usuario.").toString());
    } finally {
      setDeleting(false);
    }
  };

  const visibleUsers = Array.isArray(users)
    ? users.filter((u) => {
        const id = getUserId(u);
        return id ? !locallyDeletedIds.includes(id) : true;
      })
    : users;

  return (
    <>
      {isInitialLoading && <Loader text="Cargando usuarios..." />}
      {/* Header */}
      <div className="ax-card ax-card--row ax-card--flush">
        
        <div>
          <h2 className="ax-page-title">Usuarios y accesos</h2>
          <p className="ax-subtitle">
            Administra los miembros de tu organización, sus roles y permisos.
          </p>
        </div>
        <div className="ax-actions">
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

      {/* Tiles */}
      <div className="ax-tiles">
        <Tile icon="👥" title="Usuarios activos" desc="Ver y editar usuarios actuales." />
        <Tile icon="🔑" title="Roles y permisos" desc="Configura los niveles de acceso." />
        <Tile icon="🔔" title="Alertas y notificaciones" desc="Personaliza las alertas de cada usuario." />
        <Tile icon="📊" title="Subgrupos de RFCs" desc="Asigna conjuntos de RFCs a analistas." />
        <Tile icon="🧾" title="Auditoría de accesos" desc="Consulta registros de actividad y accesos." />
        <Tile icon="✉️" title="Invitaciones pendientes" desc="Gestiona invitaciones y estados de ingreso." />
      </div>

      {/* Tabla */}
      <div className="ax-card">
        <div className="ax-card-header">
          <h3 className="ax-card-title">Usuarios actuales</h3>

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              className="ax-btn ax-btn--ghost"
              type="button"
              onClick={() => loadUsers?.({ force: true })}
              disabled={usersLoading}
              title="Recargar"
            >
              {usersLoading ? "Actualizando..." : "↻"}
            </button>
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
              {usersLoading ? (
                <tr>
                  <td colSpan={9} style={{ padding: 16, color: "var(--muted)" }}>
                    Cargando usuarios…
                  </td>
                </tr>
              ) : null}

              {!usersLoading && Array.isArray(visibleUsers) && visibleUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: 16, color: "var(--muted)" }}>
                    Sin usuarios.
                  </td>
                </tr>
              ) : null}

              {!usersLoading &&
                Array.isArray(visibleUsers) &&
                visibleUsers.map((u) => {
                  const userId = getUserId(u);

                  const nombre = (u?.nombre || "").trim() || "—";
                  const apellidos = (u?.apellidos || "").trim() || "—";
                  const email = (u?.email || "").trim() || "—";
                  const telefono = (u?.telefono || "").trim() || "—";

                  const rol = rolIdToName(u?.rol_id);

                  const estadoText = prettyEstado(u?.estado);
                  const badgeCls = estadoToBadge(u?.estado);

                  const key = userId || u.email;

                  return (
                    <tr key={key}>
                      <td data-label="Nombre">{nombre}</td>
                      <td data-label="Apellidos">{apellidos}</td>
                      <td data-label="Correo">{email}</td>
                      <td data-label="Teléfono">{telefono}</td>
                      <td data-label="Rol">{rol}</td>

                      <td data-label="Subgrupos">
  {/* LÓGICA AGREGADA: Si es ADMIN, mostrar "No disponible" */}
  {u?.rol_id === ROLE_IDS.ADMIN ? (
    <div className="rf-group-cell">
      <span className="rf-no-group" style={{ fontStyle: "italic", opacity: 0.7 }}>
        No disponible
      </span>
    </div>
  ) : (
    /* LÓGICA ORIGINAL: Para los demás roles, mostrar el selector y botón */
    <div className="rf-group-cell">
      <div className="rf-carousel-top">
        {(() => {
          const userGroups = getGroupsOfUser(u);
          const currentIndex = groupIndices[key] || 0;
          const safeIndex =
            currentIndex < userGroups.length ? currentIndex : 0;
          const currentGroupView =
            userGroups.length > 0 ? userGroups[safeIndex] : null;

          return (
            <>
              {currentGroupView ? (
                <span className="rf-carousel-text">
                  {currentGroupView}
                </span>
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
  )}
</td>

                      <td data-label="Estado">
                        <span className={badgeCls}>{estadoText}</span>
                      </td>

                      <td data-label="Último acceso">{formatDate(u?.ultimo_acceso)}</td>

                      <td data-label="Acción">
                        <div
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 10,
                            flexWrap: "wrap",
                            justifyContent: "flex-end",
                          }}
                        >
                          <button
                            className="ax-link"
                            type="button"
                            onClick={() => openEditModal(u)}
                            disabled={deleting}
                          >
                            Editar
                          </button>

                          <span style={{ opacity: 0.4 }}>•</span>

                          <button
                            className="ax-link"
                            type="button"
                            onClick={() => openDelete(u)}
                            disabled={!userId || deleting}
                            style={{
                              color: "var(--danger, #d64545)",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                            }}
                            title="Eliminar usuario"
                          >
                            <Trash2 size={16} />
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Configs + Notas */}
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
            Se agregaron nuevos permisos para conciliaciones automáticas y asignación
            de roles personalizados. Los cambios entrarán en vigor el 15 Oct 2025.
          </p>
        </div>
      </div>

      {/* MODAL: Crear/Editar usuario */}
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
              {/* Errores */}
              {modalMode === "edit" ? (
                updateError ? (
                  <div className="ax-error" style={{ marginBottom: 10 }}>
                    {updateError}
                  </div>
                ) : null
              ) : createError ? (
                <div
                  className={
                    isLimitUsersError(createError)
                      ? "ax-limit-banner"
                      : "ax-error"
                  }
                  style={{ marginBottom: 10 }}
                >
                  {createError}
                </div>
              ) : null}

              {/* Wizard para crear usuario */}
              {modalMode === "create" ? (
                <>
                  {/* Indicador de pasos */}
                  <div className="rf-wizard-steps" style={{ marginBottom: 24 }}>
                    {[1, 2, 3].map((step) => (
                      <div
                        key={step}
                        className={`rf-wizard-step ${wizardStep >= step ? "rf-wizard-step--active" : ""} ${wizardStep === step ? "rf-wizard-step--current" : ""}`}
                      >
                        <div className="rf-wizard-step-number">{step}</div>
                        <div className="rf-wizard-step-label">
                          {step === 1 ? "Información" : step === 2 ? "Credenciales" : "Rol y Grupos"}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Paso 1: Información básica */}
                  {wizardStep === 1 && (
                    <>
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
                          <div className="ax-help ax-help--error">{formErrors.nombre}</div>
                        ) : null}
                      </div>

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

                      <div className="ax-control">
                        <label className="ax-label">Teléfono</label>
                        <input
                          className="ax-input"
                          placeholder="+52 555 1234567"
                          value={form.telefono}
                          onChange={(e) => setField("telefono", e.target.value)}
                        />
                        {formErrors.telefono ? (
                          <div className="ax-help ax-help--error">{formErrors.telefono}</div>
                        ) : null}
                      </div>
                    </>
                  )}

                  {/* Paso 2: Credenciales (Correo y Contraseña) */}
                  {wizardStep === 2 && (
                    <>
                      <div className="ax-control">
                        <label className="ax-label">Correo</label>
                        <input
                          className="ax-input"
                          placeholder="empleado@empresa.com"
                          value={form.email}
                          onChange={(e) => setField("email", e.target.value)}
                          autoFocus
                        />
                        {formErrors.email ? (
                          <div className="ax-help ax-help--error">{formErrors.email}</div>
                        ) : null}
                      </div>

                      <div className="ax-control">
                        <label className="ax-label">Contraseña</label>
                        <div className="ax-input-wrap">
                          <input
                            className={`ax-input ${formErrors.password ? "ax-input--error" : ""}`}
                            type={showPassword ? "text" : "password"}
                            placeholder={`Mín. ${MIN_USER_PASSWORD_LENGTH} caracteres`}
                            value={form.password}
                            onChange={(e) => setField("password", e.target.value)}
                            autoFocus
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
                  )}

                  {/* Paso 3: Rol y Grupos */}
                  {wizardStep === 3 && (
                    <>
                      <div className="ax-control">
                        <label className="ax-label">Rol</label>
                        <select
                          className="ax-input"
                          value={form.roleKey}
                          onChange={(e) => setField("roleKey", e.target.value)}
                          autoFocus
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="EDITOR">EDITOR</option>
                          <option value="VIEWER">VIEWER</option>
                        </select>
                        {formErrors.roleKey ? (
                          <div className="ax-help ax-help--error">{formErrors.roleKey}</div>
                        ) : null}
                      </div>

                      <div className="ax-control">
                        <label className="ax-label">Grupos (opcional)</label>
                        <div className="rf-group-cell rf-group-cell--modal">
                          <div className="rf-carousel-top">
                            {form.grupos && form.grupos.length > 0 ? (
                              <span className="rf-carousel-text">
                                {(() => {
                                  const currentIndex = groupIndices["__new_user__"] || 0;
                                  const safeIndex = currentIndex < form.grupos.length ? currentIndex : 0;
                                  return form.grupos[safeIndex];
                                })()}
                              </span>
                            ) : (
                              <span className="rf-no-group">Sin grupo</span>
                            )}

                            {form.grupos && form.grupos.length > 1 && (
                              <button
                                className="rf-carousel-arrow"
                                disabled={form.grupos.length <= 1}
                                onClick={() => {
                                  const currentIndex = groupIndices["__new_user__"] || 0;
                                  const nextIndex = (currentIndex + 1) % form.grupos.length;
                                  setGroupIndices((prev) => ({ ...prev, "__new_user__": nextIndex }));
                                }}
                                title="Ver siguiente grupo"
                                type="button"
                              >
                                ›
                              </button>
                            )}
                          </div>

                          <button
                            className="rf-assign-trigger"
                            onClick={() => {
                              // Inicializar con los grupos ya seleccionados
                              setAssignSelection(form.grupos || []);
                              setTargetUser({
                                id: null, // No hay ID aún porque el usuario no existe
                                name: `${form.nombre} ${form.apellidos}`.trim() || form.nombre || "Nuevo usuario",
                                email: form.email || "—",
                              });
                              setIsAssignModalForNewUser(true);
                              setIsAssignModalOpen(true);
                            }}
                            type="button"
                          >
                            Asignar grupos
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </>
              ) : (
                /* Formulario de edición (sin wizard) */
                <>
                  <div className="ax-control">
                    <label className="ax-label">Estado</label>
                    <select
                      className="ax-input"
                      value={form.estado}
                      onChange={(e) => setField("estado", e.target.value)}
                    >
                      <option value="activo">Activo</option>
                      <option value="inactivo">Inactivo</option>
                    </select>

                    {formErrors.estado ? (
                      <div className="ax-help ax-help--error">{formErrors.estado}</div>
                    ) : null}
                  </div>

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
                      <div className="ax-help ax-help--error">{formErrors.nombre}</div>
                    ) : null}
                  </div>

                  <div className="ax-control">
                    <label className="ax-label">Teléfono</label>
                    <input
                      className="ax-input"
                      placeholder="+52 555 1234567"
                      value={form.telefono}
                      onChange={(e) => setField("telefono", e.target.value)}
                    />
                    {formErrors.telefono ? (
                      <div className="ax-help ax-help--error">{formErrors.telefono}</div>
                    ) : null}
                  </div>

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
                      <div className="ax-help ax-help--error">{formErrors.roleKey}</div>
                    ) : null}
                  </div>
                </>
              )}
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

              {modalMode === "create" && wizardStep > 1 && (
                <button
                  className="ax-btn ax-btn--ghost"
                  type="button"
                  onClick={handlePreviousStep}
                  disabled={creating}
                >
                  Anterior
                </button>
              )}

              <button
                className="ax-btn ax-btn--primary"
                type="submit"
                disabled={modalMode === "edit" ? updating : creating}
              >
                {modalMode === "edit"
                  ? updating
                    ? "Guardando..."
                    : "Guardar cambios"
                  : wizardStep < totalWizardSteps
                  ? "Siguiente"
                  : creating
                  ? "Creando..."
                  : "Crear usuario"}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* MODAL: ASIGNAR GRUPOS */}
      <div className={`ax-modal ${isAssignModalOpen ? "ax-modal--open" : ""}`} style={{ zIndex: isAssignModalForNewUser ? 10001 : 9999 }}>
        <div
          className="ax-modal-backdrop"
          onClick={() => {
            if (!savingAssignment) {
              setIsAssignModalOpen(false);
              setIsAssignModalForNewUser(false);
            }
          }}
        ></div>

        <div className="ax-modal-dialog" style={{ maxWidth: "500px", zIndex: isAssignModalForNewUser ? 10002 : 10000 }}>
          <div className="ax-modal-head">
            <div className="ax-modal-title">Asignar Grupos</div>
            <button
              className="ax-modal-close"
              onClick={() => {
                if (!savingAssignment) {
                  setIsAssignModalOpen(false);
                  setIsAssignModalForNewUser(false);
                }
              }}
              type="button"
            >
              ×
            </button>
          </div>

          <div className="rf-modal-body">
            {targetUser ? (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {isAssignModalForNewUser ? "Grupos para el nuevo usuario:" : "Editando grupos para:"}
                </div>
                <div style={{ fontWeight: 700 }}>{targetUser.name}</div>
                <div style={{ fontSize: 12, color: "var(--brand)" }}>
                  {targetUser.email}
                </div>
              </div>
            ) : null}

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
            </div>

            <label className="ax-label">Selecciona los grupos:</label>

            <div className="rf-checkbox-list-container">
              {gruposLoading ? (
                <div style={{ padding: 12, color: "var(--muted)" }}>
                  Cargando grupos…
                </div>
              ) : null}

              {!gruposLoading && (!grupos || grupos.length === 0) ? (
                <div style={{ padding: 12, fontStyle: "italic" }}>
                  No hay grupos creados.
                </div>
              ) : null}

              {!gruposLoading &&
                Array.isArray(grupos) &&
                grupos.map((g) => {
                  const gName = toTitleCase(
                    g.nombre_grupo || g.nombre || g.name || ""
                  );
                  if (!gName) return null;

                  return (
                    <div
                      key={g.id || gName}
                      className="rf-checkbox-item"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingRight: "8px",
                      }}
                    >
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          flex: 1,
                          cursor: "pointer",
                          margin: 0,
                          padding: 0,
                        }}
                      >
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
          </div>

          <div className="ax-modal-foot">
            <button
              className="ax-btn ax-btn--ghost"
              type="button"
              onClick={() => {
                setIsAssignModalOpen(false);
                setIsAssignModalForNewUser(false);
              }}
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
              {savingAssignment ? "Guardando..." : isAssignModalForNewUser ? "Guardar" : "Guardar Cambios"}
            </button>
          </div>
        </div>
      </div>

      {/*  ConfirmModal eliminar */}
      <ConfirmModal
        open={deleteOpen}
        tone="danger"
        title="Eliminar usuario"
        description={
          <>
            {deleteError ? (
              <div className="ax-error" style={{ marginBottom: 10 }}>
                {deleteError}
              </div>
            ) : null}
            <div style={{ marginTop: 2 }}>
              Esta acción no se puede deshacer.
            </div>
            {deleteTarget ? (
              <div
                style={{
                  marginTop: 10,
                  padding: 12,
                  borderRadius: 12,
                  background: "rgba(0,0,0,0.03)",
                }}
              >
                <div style={{ fontWeight: 800, display: "flex", gap: 8, alignItems: "center" }}>
                  <Trash2 size={16} />
                  {[deleteTarget.nombre, deleteTarget.apellidos].filter(Boolean).join(" ")}
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                  {deleteTarget.email}
                </div>
              </div>
            ) : null}
          </>
        }
        confirmText="Eliminar"
        cancelText="Cancelar"
        loading={deleting}
        disabled={!deleteTarget?.id}
        onConfirm={handleConfirmDelete}
        onClose={closeDelete}
      />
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
