from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session
from sqlalchemy import func
from loguru import logger

from app.core.database import SessionLocal
from app.models.tenant_subscriptions import TenantSubscription
from app.models.tenant import Tenant
from app.models.usuario import Usuario
from app.services.email_service import email_service
from app.core.config import settings


def cron_aviso_3_dias():
    db: Session = SessionLocal()
    try:
        
        hoy = datetime.now(timezone.utc).replace(tzinfo=None).date()
        dia_objetivo = hoy + timedelta(days=3)

        subs = db.query(TenantSubscription).filter(
            TenantSubscription.status == "active",
            TenantSubscription.current_period_end.isnot(None),
            func.date(TenantSubscription.current_period_end) == dia_objetivo
        ).all()

        logger.info(
            f"[CRON][AVISO] Fecha objetivo={dia_objetivo} "
            f"suscripciones_encontradas={len(subs)}"
        )

        for ts in subs:
            tenant = db.get(Tenant, ts.tenant_id)
            if not tenant:
                logger.warning(
                    f"[CRON][AVISO] Tenant no encontrado subscription_id={ts.id}"
                )
                continue

            usuarios = (
                db.query(Usuario)
                .filter(
                    Usuario.tenant_id == tenant.id,
                    Usuario.activo == True,
                    Usuario.estado == "active"
                )
                .all()
            )

            usuarios_owner = [u for u in usuarios if u.es_owner_del_tenant()]

            if not usuarios_owner:
                logger.warning(
                    f"[CRON][AVISO] Tenant {tenant.id} sin owner activo"
                )
                continue

            for user in usuarios_owner:
                ok = email_service.enviar_correo_aviso_vencimiento_plan(
                    email=user.email,
                    nombre=user.get_full_name(),
                    plan_nombre=tenant.plan.nombre,
                    fecha_vencimiento=ts.current_period_end.strftime("%d/%m/%Y"),
                    frontend_url=settings.FRONTEND_URL
                )

                if ok:
                    logger.info(
                        f"[CRON][AVISO] Email enviado a {user.email} "
                        f"tenant={tenant.id} vence={ts.current_period_end.date()}"
                    )
                else:
                    logger.warning(
                        f"[CRON][AVISO] Falló envío a {user.email} "
                        f"tenant={tenant.id} vence={ts.current_period_end.date()}"
                    )

    except Exception as e:
        logger.error(f"[CRON][AVISO] Error inesperado: {e}")
    finally:
        db.close()


if __name__ == "__main__":
    cron_aviso_3_dias()
