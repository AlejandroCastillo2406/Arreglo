from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session
from sqlalchemy import func, and_, or_
from loguru import logger

from app.core.database import SessionLocal
from app.models.tenant import Tenant
from app.models.tenant_proveedor import TenantProveedor
from app.models.usuario import Usuario
from app.models.conciliacion_historial import ConciliacionHistorial
from app.models.plan import Plan
from app.services.email_service import email_service
from app.core.config import settings


def cron_recordatorio_cargar_rfcs():
    """
    Job que envía correos recordatorios a usuarios con plan activo
    que no han cargado RFCs y hay conciliación disponible (últimos 7 días)
    """
    db: Session = SessionLocal()
    try:
        hoy = datetime.now(timezone.utc).replace(tzinfo=None)
        fecha_limite_conciliacion = hoy - timedelta(days=7)
        
        logger.info(
            f"[CRON][RECORDATORIO_RFCS] Iniciando búsqueda de tenants. "
            f"Fecha límite conciliación: {fecha_limite_conciliacion.date()}"
        )

        # Buscar tenants con:
        # 1. Plan activo (no plan gratuito, plan_id != 5)
        # 2. Plan vigente (fecha_fin_plan > hoy o NULL)
        # 3. Sin RFCs activos (count de TenantProveedor con archivado=False = 0)
        # 4. Con conciliación reciente (últimos 7 días)
        
        tenants_candidatos = (
            db.query(Tenant)
            .join(Plan, Tenant.plan_id == Plan.id)
            .filter(
                # Plan no gratuito (asumiendo plan_id 5 es gratuito)
                Tenant.plan_id != 5,
                # Plan vigente
                or_(
                    Tenant.fecha_fin_plan.is_(None),
                    Tenant.fecha_fin_plan > hoy
                ),
                # Tenant activo
                Tenant.activo == True,
                Tenant.estado == "active"
            )
            .all()
        )

        logger.info(
            f"[CRON][RECORDATORIO_RFCS] Tenants con plan activo encontrados: {len(tenants_candidatos)}"
        )

        tenants_sin_rfcs = []
        
        for tenant in tenants_candidatos:
            # Contar RFCs activos (no archivados)
            count_rfcs_activos = (
                db.query(func.count(TenantProveedor.rfc))
                .filter(
                    TenantProveedor.tenant_id == tenant.id,
                    TenantProveedor.archivado == False
                )
                .scalar() or 0
            )
            
            if count_rfcs_activos > 0:
                # Tiene RFCs activos, no necesita recordatorio
                continue
            
            # Verificar si hay conciliación reciente disponible en el sistema (últimos 7 días)
            # No verificamos por tenant porque si no tiene RFCs, no tendrá conciliaciones propias
            # Verificamos si hay alguna conciliación reciente en el sistema
            hay_conciliacion_disponible = (
                db.query(ConciliacionHistorial)
                .filter(
                    ConciliacionHistorial.fecha_conciliacion >= fecha_limite_conciliacion,
                    ConciliacionHistorial.estado == "completado"
                )
                .first()
            ) is not None
            
            if hay_conciliacion_disponible:
                tenants_sin_rfcs.append(tenant)

        logger.info(
            f"[CRON][RECORDATORIO_RFCS] Tenants sin RFCs y con conciliación reciente: {len(tenants_sin_rfcs)}"
        )

        emails_enviados = 0
        emails_fallidos = 0

        for tenant in tenants_sin_rfcs:
            # Obtener usuarios owner activos con email verificado
            usuarios = (
                db.query(Usuario)
                .filter(
                    Usuario.tenant_id == tenant.id,
                    Usuario.activo == True,
                    Usuario.estado == "active"
                )
                .all()
            )

            usuarios_owner = [
                u for u in usuarios 
                if u.es_owner_del_tenant() and u.email and u.email_verificado
            ]

            if not usuarios_owner:
                logger.warning(
                    f"[CRON][RECORDATORIO_RFCS] Tenant {tenant.id} ({tenant.nombre_comercial}) "
                    f"sin owner activo con email verificado"
                )
                continue

            # Enviar correo a cada owner
            for user in usuarios_owner:
                plan_nombre = tenant.plan.nombre if tenant.plan else "Plan activo"
                
                ok = email_service.enviar_correo_recordatorio_cargar_rfcs(
                    email=user.email,
                    nombre=user.get_full_name(),
                    plan_nombre=plan_nombre,
                    frontend_url=settings.FRONTEND_URL
                )

                if ok:
                    emails_enviados += 1
                    logger.info(
                        f"[CRON][RECORDATORIO_RFCS] Email enviado a {user.email} "
                        f"(tenant={tenant.id}, plan={plan_nombre})"
                    )
                else:
                    emails_fallidos += 1
                    logger.warning(
                        f"[CRON][RECORDATORIO_RFCS] Falló envío a {user.email} "
                        f"(tenant={tenant.id}, plan={plan_nombre})"
                    )

        logger.info(
            f"[CRON][RECORDATORIO_RFCS] Completado. "
            f"Emails enviados: {emails_enviados}, Fallidos: {emails_fallidos}"
        )

    except Exception as e:
        logger.error(f"[CRON][RECORDATORIO_RFCS] Error inesperado: {e}")
        import traceback
        logger.error(traceback.format_exc())
    finally:
        db.close()


if __name__ == "__main__":
    cron_recordatorio_cargar_rfcs()
