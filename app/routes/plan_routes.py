"""
Rutas para planes de suscripción
"""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List
from app.core.auth import get_current_active_user
from loguru import logger
from app.services.tenant_plan_validator import validar_cambio_de_plan
from app.models.usuario import Usuario
from app.core.config import settings
from app.core.database import get_db
from app.core.auth import get_current_tenant
from app.models.tenant import Tenant
from app.dto.plan_dto import PlanResponseDTO, PlanesListResponseDTO,SuscripcionUXDTO,PlanCatalogoResponseDTO,DetalleSuscripcionEnriquecidoDTO,SuscripcionPlanInfoDTO,SuscripcionStripeInfoDTO,TenantPlanEstadoDTO
from app.models.plan import Plan
from app.services.stripe_service import StripeService
from app.models.tenant_subscriptions import TenantSubscription
import stripe


router = APIRouter()


@router.get(
    "/planes",
    response_model=PlanesListResponseDTO,
    summary="Listar planes activos disponibles",
    description="Obtiene la lista de planes activos de suscripción con sus características y precios"
)
async def listar_planes(
    db: Session = Depends(get_db)
):
    """
    Lista todos los planes activos disponibles.
    
    **Retorna:**
    - Lista de planes activos con todas sus características
    - Total de planes encontrados
    
    **No requiere autenticación** (endpoint público para mostrar en landing/registro)
    """
    try:
        query = db.query(Plan).filter(Plan.activo == True)
        query = query.order_by(Plan.precio.asc())
        planes = query.all()
        planes_dto = [
            PlanCatalogoResponseDTO(
                id=plan.id,
                nombre=plan.nombre,
                descripcion=plan.descripcion,
                limite_proveedores=plan.limite_proveedores,
                limite_usuarios=plan.limite_usuarios,
                conciliacion_automatica=plan.conciliacion_automatica,
                precio=float(plan.precio),
                activo=plan.activo
            )
            for plan in planes
        ]
        
        return PlanesListResponseDTO(
            planes=planes_dto,
            total=len(planes_dto)
        )
        
    except Exception as e:
        logger.error(f"Error listando planes: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo planes: {str(e)}"
        )

@router.get(
    "/mi-plan/suscripcion",
    response_model=DetalleSuscripcionEnriquecidoDTO,
    summary="Detalle enriquecido de la suscripción actual"
)
async def detalle_suscripcion_enriquecido(
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    tenant = current_user.tenant

    if not tenant:
        raise HTTPException(404, "Tenant no encontrado")

    ts = db.query(TenantSubscription).filter_by(
        tenant_id=tenant.id
    ).order_by(TenantSubscription.created_at.desc()).first()

    if not ts:
        raise HTTPException(404, "No existe una suscripción para este tenant")

    plan_actual = db.query(Plan).get(ts.plan_id)

    plan_actual_dto = SuscripcionPlanInfoDTO(
        id=plan_actual.id if plan_actual else None,
        nombre=plan_actual.nombre if plan_actual else None,
        precio=float(plan_actual.precio) if plan_actual else None
    )

    plan_futuro_dto = None
    ux = None
    if ts.status in ("past_due", "unpaid"):
        ux = SuscripcionUXDTO(
            tipo_evento="payment_failed",
            mensaje=(
                "No pudimos procesar tu pago. "
                "Actualiza tu método de pago para evitar la suspensión."
            ),
            efectivo_desde=None,
            efectivo_hasta=None
        )
    elif ts.cancel_at_period_end:
        ux = SuscripcionUXDTO(
            tipo_evento="cancel_pending",
            mensaje=(
                f"Tu suscripción finalizará el "
                f"{ts.current_period_end.date() if ts.current_period_end else 'fin del periodo'}. "
                "Seguirás teniendo acceso hasta esa fecha."
            ),
            efectivo_desde=ts.current_period_end,
            efectivo_hasta=None
        )

    elif ts.status == "canceled":
        ux = SuscripcionUXDTO(
            tipo_evento="canceled",
            mensaje="Tu suscripción fue cancelada. Actualmente estás en el plan gratuito.",
            efectivo_desde=None,
            efectivo_hasta=None
        )
    elif (
        ts.stripe_price_id
        and plan_actual
        and ts.stripe_price_id != plan_actual.stripe_price_id
        and ts.status == "active"
    ):
        plan_futuro = db.query(Plan).filter(
            Plan.stripe_price_id == ts.stripe_price_id
        ).first()

        if plan_futuro:
            plan_futuro_dto = SuscripcionPlanInfoDTO(
                id=plan_futuro.id,
                nombre=plan_futuro.nombre,
                precio=float(plan_futuro.precio)
            )

            ux = SuscripcionUXDTO(
                tipo_evento="downgrade",
                mensaje=(
                    f"Cambiaste a {plan_futuro.nombre}. "
                    f"El cambio se aplicará el "
                    f"{ts.current_period_end.date() if ts.current_period_end else 'próximo periodo'}."
                ),
                efectivo_desde=ts.current_period_end,
                efectivo_hasta=None
            )
    else:
        ux = SuscripcionUXDTO(
            tipo_evento="active",
            mensaje="Tu plan está activo y al día.",
            efectivo_desde=ts.current_period_start,
            efectivo_hasta=ts.current_period_end
        )


    return DetalleSuscripcionEnriquecidoDTO(
        plan_actual=plan_actual_dto,
        plan_futuro=plan_futuro_dto,
        suscripcion=SuscripcionStripeInfoDTO(
            stripe_subscription_id=ts.stripe_subscription_id,
            status=ts.status,
            cancel_at_period_end=ts.cancel_at_period_end,
            current_period_start=ts.current_period_start,
            current_period_end=ts.current_period_end
        ),
        tenant=TenantPlanEstadoDTO(
            estado=tenant.estado,
            fecha_inicio_plan=tenant.fecha_inicio_plan,
            fecha_fin_plan=tenant.fecha_fin_plan
        ),
        ux=ux
    )


@router.get(
    "/mi-plan",
    response_model=PlanResponseDTO,
    summary="Obtener el plan del tenant",
    description="Devuelve el plan actualmente asociado al tenant autenticado vía API Key"
)
async def get_my_plan(
    current_tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db)
):
    """
    Obtiene el plan del tenant autenticado.

    Flujo:
    API Key → Tenant → Plan

    Requiere:
    - Header X-API-Key
    """
    try:
        plan = current_tenant.plan

        if not plan:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="El tenant no tiene un plan asignado"
            )

        if not plan.activo:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="El plan del tenant está inactivo"
            )

        return PlanResponseDTO(
            id=plan.id,
            nombre=plan.nombre,
            descripcion=plan.descripcion,
            limite_proveedores=plan.limite_proveedores,
            limite_usuarios=plan.limite_usuarios,
            conciliacion_automatica=plan.conciliacion_automatica,
            precio=float(plan.precio),
            activo=plan.activo,
            fecha_inicio_plan=current_tenant.fecha_inicio_plan,
            fecha_fin_plan=current_tenant.fecha_fin_plan
        )

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo el plan del tenant: {str(e)}"
        )
    
@router.post(
    "/planes/{plan_id}/checkout",
    summary="Contratar un plan",
    description="Crea una sesión de pago en Stripe para contratar un plan mensual"
)
async def contratar_plan(
    plan_id: int,
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    tenant = current_user.tenant

    if not tenant:
        raise HTTPException(404, "Tenant no encontrado")
    plan = db.query(Plan).filter(
        Plan.id == plan_id,
        Plan.activo == True
    ).first()

    if not plan:
        raise HTTPException(404, "Plan no válido")

    ts = db.query(TenantSubscription).filter_by(
        tenant_id=tenant.id
    ).order_by(TenantSubscription.created_at.desc()).first()

    if ts and ts.status in ("active", "trialing"):
        if tenant.plan_id == plan_id:
            raise HTTPException(
                status_code=409,
                detail="Ya tienes contratado este plan"
            )

        raise HTTPException(
            status_code=409,
            detail="Ya tienes una suscripción activa. Usa el endpoint de cambio de plan."
        )

    stripe_service = StripeService()
    checkout_url = stripe_service.crear_checkout_suscripcion(
        email=current_user.email,
        tenant_id=tenant.id,
        plan_id=plan.id,
        stripe_price_id=plan.stripe_price_id
    )

    return {"checkout_url": checkout_url}

    

@router.post("/mi-plan/cambiar")
async def cambiar_plan(
    nuevo_plan_id: int,
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    tenant = current_user.tenant

    if not tenant:
        raise HTTPException(status_code=404, detail="Tenant no encontrado")

    plan_actual = db.query(Plan).get(tenant.plan_id)

    nuevo_plan = db.query(Plan).filter(
        Plan.id == nuevo_plan_id,
        Plan.activo.is_(True)
    ).first()

    if not nuevo_plan:
        raise HTTPException(status_code=404, detail="Plan no válido")
    if nuevo_plan.id == settings.PLAN_VARIABLE_ID:
        raise HTTPException(
            status_code=400,
            detail="Este plan requiere configuración especial y no puede cambiarse desde aquí"
        )

    validar_cambio_de_plan(
        db=db,
        tenant=tenant,
        plan_actual=plan_actual,
        plan_nuevo=nuevo_plan
    )

    ts = db.query(TenantSubscription).filter_by(
        tenant_id=tenant.id
    ).order_by(TenantSubscription.created_at.desc()).first()

    stripe_service = StripeService()
    if not ts or ts.status not in ("active", "trialing"):
        checkout_url = stripe_service.crear_checkout_suscripcion(
            email=current_user.email,
            tenant_id=tenant.id,
            plan_id=nuevo_plan.id,
            stripe_price_id=nuevo_plan.stripe_price_id
        )
        return {
            "status": "no_subscription_found",
            "message": "No tenías una suscripción activa, redirigiendo a checkout.",
            "checkout_url": checkout_url
        }
    stripe_service.cambiar_plan(
        stripe_subscription_id=ts.stripe_subscription_id,
        new_price_id=nuevo_plan.stripe_price_id
    )

    return {
        "status": "change_requested",
        "plan_id": nuevo_plan.id
    }

@router.post("/mi-plan/cancelar")
async def cancelar_plan(
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    ts = db.query(TenantSubscription).filter_by(
        tenant_id=current_user.tenant_id,
        status="active"
    ).first()

    if not ts:
        raise HTTPException(404, "No active subscription")

    stripe_service = StripeService()
    stripe_service.cancelar_suscripcion(ts.stripe_subscription_id)

    return {"status": "cancel_scheduled"}



@router.get("/mi-plan/estado")
async def estado_plan(
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    tenant = current_user.tenant

    subscription = db.query(TenantSubscription).filter_by(
        tenant_id=tenant.id
    ).order_by(TenantSubscription.created_at.desc()).first()

    return {
        "plan_id": tenant.plan_id,
        "estado": tenant.estado,
        "fecha_inicio": tenant.fecha_inicio_plan,
        "fecha_fin": tenant.fecha_fin_plan,
        "stripe_status": subscription.status if subscription else None,
        "cancel_at_period_end": subscription.cancel_at_period_end if subscription else None,
        "activo": tenant.fecha_fin_plan and tenant.fecha_fin_plan > datetime.utcnow()
    }
@router.post(
    "/mi-plan/reactivar",
    summary="Reactivar suscripción programada para cancelación"
)
async def reactivar_suscripcion(
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """
    Reactiva una suscripción que estaba programada para cancelarse
    (cancel_at_period_end = true).

    Solo es posible si el periodo actual NO ha terminado.
    """

    ts = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == current_user.tenant_id)
        .order_by(TenantSubscription.created_at.desc())
        .first()
    )

    if not ts:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No existe una suscripción para este tenant"
        )

    if ts.status == "canceled":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La suscripción ya finalizó. Debes contratar un nuevo plan."
        )

    if not ts.cancel_at_period_end:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La suscripción no está programada para cancelarse"
        )

    now = datetime.utcnow()
    if ts.current_period_end and ts.current_period_end < now:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "El periodo de la suscripción ya terminó. "
                "Debes contratar un nuevo plan."
            )
        )

    stripe_service = StripeService()
    stripe_service.reactivar_suscripcion(ts.stripe_subscription_id)

    sub = stripe.Subscription.retrieve(ts.stripe_subscription_id)

    logger.info(
        "[Stripe][Reactivate] "
        f"sub={sub.id} "
        f"status={sub.status} "
        f"cancel_at_period_end={sub.cancel_at_period_end}"
    )

    current_period_start = sub.get("current_period_start")
    current_period_end = sub.get("current_period_end")

    return {
        "status": "reactivated",
        "stripe_subscription_id": sub.id,
        "stripe_status": sub.status,
        "cancel_at_period_end": sub.cancel_at_period_end,
        "current_period_start": (
            datetime.fromtimestamp(current_period_start).isoformat()
            if current_period_start
            else None
        ),
        "current_period_end": (
            datetime.fromtimestamp(current_period_end).isoformat()
            if current_period_end
            else None
        ),
        "mensaje": (
            "La suscripción fue reactivada correctamente. "
            "Se mantiene el periodo actual y no se realizó ningún cobro."
        )
    }

@router.post(
    "/mi-plan/metodo-pago",
    summary="Actualizar método de pago"
)
async def cambiar_metodo_pago(
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    stripe.api_key = settings.STRIPE_SECRET_KEY

    tenant = current_user.tenant

    ts = (
        db.query(TenantSubscription)
        .filter(TenantSubscription.tenant_id == tenant.id)
        .order_by(TenantSubscription.created_at.desc())
        .first()
    )

    if not ts or not ts.stripe_customer_id:
        raise HTTPException(
            status_code=404,
            detail="No existe un cliente de Stripe asociado a este tenant"
        )

    session = stripe.billing_portal.Session.create(
        customer=ts.stripe_customer_id,
        return_url=settings.FRONTEND_URL
    )

    return {"url": session.url}
