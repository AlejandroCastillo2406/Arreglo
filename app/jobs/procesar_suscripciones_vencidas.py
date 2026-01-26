from datetime import datetime, timezone, timedelta
import stripe
from sqlalchemy.orm import Session
from loguru import logger
from app.core.database import SessionLocal
from app.core.config import settings
from app.models.tenant import Tenant
from app.models.plan import Plan
from app.models.tenant_subscriptions import TenantSubscription
from app.models.tenant_proveedor import TenantProveedor
from app.models.usuario import Usuario
from app.models.rol import Rol
from app.services.email_service import email_service

def recortar_proveedores_activos(
    db: Session,
    tenant_id,
    limite: int
) -> int:
    """
    Deja activos solo los 'limite' RFCs más recientes.
    Retorna cuántos RFCs fueron desactivados.
    """
    if limite <= 0:
        return 0

    proveedores_activos = (
        db.query(TenantProveedor)
        .filter(
            TenantProveedor.tenant_id == tenant_id,
            TenantProveedor.activo.is_(True)
        )
        .order_by(TenantProveedor.created_at.desc())
        .all()
    )

    excedentes = proveedores_activos[limite:]

    for proveedor in excedentes:
        proveedor.activo = False
        proveedor.fecha_baja = datetime.utcnow()

    return len(excedentes)


def recortar_usuarios_activos(
    db: Session,
    tenant_id,
    limite: int
) -> int:
    """
    Desactiva usuarios excedentes (excepto owner)
    """
    if limite <= 0:
        return 0

    total_activos = (
        db.query(Usuario)
        .filter(
            Usuario.tenant_id == tenant_id,
            Usuario.activo.is_(True)
        )
        .count()
    )

    exceso = max(0, total_activos - limite)
    if exceso == 0:
        return 0

    usuarios_a_recortar = (
        db.query(Usuario)
        .filter(
            Usuario.tenant_id == tenant_id,
            Usuario.activo.is_(True),
            Usuario.rol.has(Rol.nombre != "owner")
        )
        .order_by(Usuario.created_at.desc())
        .limit(exceso)
        .all()
    )

    for usuario in usuarios_a_recortar:
        usuario.activo = False

    return len(usuarios_a_recortar)

def procesar_suscripciones_vencidas(db: Session) -> None:
    """
    - Detecta suscripciones vencidas
    - Cancela en Stripe (NO vuelve a cobrar)
    - Baja tenant a FREE
    - Recorta recursos
    - Envía correo de notificación
    """
    now = datetime.now(timezone.utc)

    logger.info(
        f"[CRON][PROCESAR_VENCIDAS] Iniciando procesamiento de suscripciones vencidas. "
        f"Fecha actual: {now.date()}"
    )

    stripe.api_key = settings.STRIPE_SECRET_KEY

    plan_free = db.get(Plan, settings.PLAN_VARIABLE_ID)
    if not plan_free:
        raise RuntimeError("PLAN_FREE_ID no existe en la tabla Plan")

    # Buscar suscripciones vencidas (verificando tanto current_period_end como fecha_fin_plan del tenant)
    suscripciones = (
        db.query(TenantSubscription)
        .join(Tenant, TenantSubscription.tenant_id == Tenant.id)
        .filter(
            TenantSubscription.current_period_end.isnot(None),
            TenantSubscription.current_period_end < now - timedelta(days=1),
            TenantSubscription.status.in_(["active", "past_due", "unpaid"]),
            # Verificar también que el tenant tenga fecha_fin_plan vencida o que no tenga fecha_fin_plan
            # (para cubrir casos donde la suscripción está vencida pero el tenant no se actualizó)
            (
                (Tenant.fecha_fin_plan.is_(None)) |
                (Tenant.fecha_fin_plan < now)
            )
        )
        .all()
    )

    logger.info(
        f"[CRON][PROCESAR_VENCIDAS] Suscripciones vencidas encontradas: {len(suscripciones)}"
    )

    tenants_procesados = 0
    tenants_fallidos = 0

    for ts in suscripciones:
        tenant = db.get(Tenant, ts.tenant_id)
        if not tenant:
            logger.warning(
                f"[CRON][PROCESAR_VENCIDAS] Tenant no encontrado para subscription_id={ts.id}"
            )
            continue
        
        if tenant.plan_id == settings.PLAN_VARIABLE_ID:
            logger.debug(
                f"[CRON][PROCESAR_VENCIDAS] Tenant {tenant.id} ya está en plan free, saltando"
            )
            continue

        try:
            plan_anterior = tenant.plan
            plan_anterior_nombre = plan_anterior.nombre if plan_anterior else "Plan anterior"

            # Cancelar suscripción en Stripe
            if ts.stripe_subscription_id:
                try:
                    stripe.Subscription.delete(ts.stripe_subscription_id)
                    logger.info(
                        f"[CRON][PROCESAR_VENCIDAS] Suscripción Stripe cancelada: {ts.stripe_subscription_id}"
                    )
                except stripe.error.InvalidRequestError:
                    logger.warning(
                        f"[CRON][PROCESAR_VENCIDAS] Suscripción Stripe ya cancelada o no existe: {ts.stripe_subscription_id}"
                    )
                except Exception as e:
                    logger.error(
                        f"[CRON][PROCESAR_VENCIDAS] Error cancelando suscripción Stripe {ts.stripe_subscription_id}: {e}"
                    )

            # Cambiar tenant a plan free
            tenant.plan_id = settings.PLAN_VARIABLE_ID
            tenant.estado = "active"
            tenant.fecha_inicio_plan = now
            tenant.fecha_fin_plan = None

            # Actualizar suscripción
            ts.status = "canceled"
            ts.cancel_at_period_end = False
            ts.current_period_start = now
            ts.current_period_end = None

            # Recortar recursos y obtener conteos
            rfcs_desactivados = recortar_proveedores_activos(
                db,
                tenant.id,
                plan_free.limite_proveedores
            )

            usuarios_desactivados = recortar_usuarios_activos(
                db,
                tenant.id,
                plan_free.limite_usuarios
            )

            logger.info(
                f"[CRON][PROCESAR_VENCIDAS] Tenant {tenant.id} ({tenant.nombre_comercial}) "
                f"cambiado a plan Free. RFCs desactivados: {rfcs_desactivados}, "
                f"Usuarios desactivados: {usuarios_desactivados}"
            )

            # Enviar correo de notificación a owners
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

            for user in usuarios_owner:
                ok = email_service.enviar_correo_plan_expirado(
                    email=user.email,
                    nombre=user.get_full_name(),
                    plan_anterior_nombre=plan_anterior_nombre,
                    rfcs_desactivados=rfcs_desactivados,
                    usuarios_desactivados=usuarios_desactivados,
                    frontend_url=settings.FRONTEND_URL
                )

                if ok:
                    logger.info(
                        f"[CRON][PROCESAR_VENCIDAS] Notificación de plan expirado enviada a {user.email} "
                        f"(tenant={tenant.id})"
                    )
                else:
                    logger.warning(
                        f"[CRON][PROCESAR_VENCIDAS] Falló envío de notificación a {user.email} "
                        f"(tenant={tenant.id})"
                    )

            tenants_procesados += 1

        except Exception as e:
            tenants_fallidos += 1
            logger.error(
                f"[CRON][PROCESAR_VENCIDAS] Error procesando tenant {tenant.id if tenant else 'unknown'}: {e}"
            )
            import traceback
            logger.error(traceback.format_exc())
            continue

    db.commit()

    logger.info(
        f"[CRON][PROCESAR_VENCIDAS] Completado. "
        f"Tenants procesados: {tenants_procesados}, Fallidos: {tenants_fallidos}"
    )


def main():
    db = SessionLocal()
    try:
        procesar_suscripciones_vencidas(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
