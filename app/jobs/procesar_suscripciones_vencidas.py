from datetime import datetime, timezone, timedelta
import stripe
from sqlalchemy.orm import Session
from app.core.database import SessionLocal
from app.core.config import settings
from app.models.tenant import Tenant
from app.models.plan import Plan
from app.models.tenant_subscriptions import TenantSubscription
from app.models.tenant_proveedor import TenantProveedor
from app.models.usuario import Usuario
from app.models.rol import Rol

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
    """
    now = datetime.now(timezone.utc)

    stripe.api_key = settings.STRIPE_SECRET_KEY

    plan_free = db.get(Plan, settings.PLAN_VARIABLE_ID)
    if not plan_free:
        raise RuntimeError("PLAN_FREE_ID no existe en la tabla Plan")

    suscripciones = (
        db.query(TenantSubscription)
        .filter(
            TenantSubscription.current_period_end.isnot(None),
            TenantSubscription.current_period_end < now - timedelta(days=1),
            TenantSubscription.status.in_(["active", "past_due", "unpaid"])
        )
        .all()
    )

    for ts in suscripciones:
        tenant = db.get(Tenant, ts.tenant_id)
        if not tenant:
            continue
        if tenant.plan_id == settings.PLAN_VARIABLE_ID:
            continue
        if ts.stripe_subscription_id:
            try:
                stripe.Subscription.delete(ts.stripe_subscription_id)
            except stripe.error.InvalidRequestError:
                pass
            except Exception as e:
                print(
                    f"[Stripe][Cancel][ERROR] "
                    f"sub={ts.stripe_subscription_id} err={e}"
                )
        tenant.plan_id = settings.PLAN_VARIABLE_ID
        tenant.estado = "active"
        tenant.fecha_inicio_plan = now
        tenant.fecha_fin_plan = None

        ts.status = "canceled"
        ts.cancel_at_period_end = False
        ts.current_period_start = now
        ts.current_period_end = None
        recortar_proveedores_activos(
            db,
            tenant.id,
            plan_free.limite_proveedores
        )

        recortar_usuarios_activos(
            db,
            tenant.id,
            plan_free.limite_usuarios
        )

    db.commit()


def main():
    db = SessionLocal()
    try:
        procesar_suscripciones_vencidas(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
