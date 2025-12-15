import '../styles/usuarios-page.css'
import React from "react";

export default function UsuariosPage(){
  return (
    <>
      {/* Header */}
      <div className="ax-card ax-card--row ax-card--flush">
        <div>
          <h2 className="ax-page-title">Usuarios y accesos</h2>
          <p className="ax-subtitle">Administra los miembros de tu organización, sus roles y permisos.</p>
        </div>
        <div className="ax-actions">
          <button className="ax-btn ax-btn--primary ax-btn-concil">Agregar usuario</button>
          <button className="ax-btn ax-btn--ghost ax-btn-dr">Configurar roles</button>
        </div>
      </div>

      {/* Tiles de gestión rápida */}
      <div className="ax-tiles">
        <Tile icon="👥" title="Usuarios activos" desc="Ver y editar usuarios actuales." />
        <Tile icon="🔑" title="Roles y permisos" desc="Configura los niveles de acceso." />
        <Tile icon="🔔" title="Alertas y notificaciones" desc="Personaliza las alertas de cada usuario." />
        <Tile icon="📊" title="Subgrupos de RFCs" desc="Asigna conjuntos de RFCs a analistas." />
        <Tile icon="🧾" title="Auditoría de accesos" desc="Consulta registros de actividad y accesos." />
        <Tile icon="✉️" title="Invitaciones pendientes" desc="Gestiona invitaciones y estados de ingreso." />
      </div>

      {/* Tabla de usuarios actuales */}
      <div className="ax-card">
        <div className="ax-card-header">
          <h3 className="ax-card-title">Usuarios actuales</h3>
          <button className="ax-link">Ver todo</button>
        </div>
        <div className="ax-table-wrap">
          <table className="ax-table ax-table--users">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Correo</th>
                <th>Rol</th>
                <th>Subgrupos</th>
                <th>Estado</th>
                <th>Último acceso</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>María López</td>
                <td>maria@empresa.mx</td>
                <td>Admin</td>
                <td>Todos</td>
                <td><span className="ax-badge ax-badge--success">Activo</span></td>
                <td>11 Oct 2025</td>
                <td><button className="ax-link">Editar</button></td>
              </tr>
              <tr>
                <td>Carlos Ruiz</td>
                <td>carlos@empresa.mx</td>
                <td>Analista</td>
                <td>SAT 2025</td>
                <td><span className="ax-badge ax-badge--success">Activo</span></td>
                <td>10 Oct 2025</td>
                <td><button className="ax-link">Editar</button></td>
              </tr>
              <tr>
                <td>Ana Pérez</td>
                <td>ana@empresa.mx</td>
                <td>Auditor</td>
                <td>Desvirtuadas</td>
                <td><span className="ax-badge ax-badge--warn">Pendiente</span></td>
                <td>—</td>
                <td><button className="ax-link">Editar</button></td>
              </tr>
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
            Se agregaron nuevos permisos para conciliaciones automáticas y asignación de roles personalizados. Los cambios entrarán en vigor el 15 Oct 2025.
          </p>
        </div>
      </div>
    </>
  );
}

function Tile({ icon, title, desc }){
  return (
    <div className="ax-tile">
      <div className="ax-tile-icon" aria-hidden>{icon}</div>
      <div className="ax-tile-text">
        <div className="ax-tile-title">{title}</div>
        <div className="ax-tile-desc">{desc}</div>
      </div>
    </div>
  );
}
