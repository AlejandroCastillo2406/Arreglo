"""
Rutas para webhooks externos (Stripe)
"""
from fastapi import APIRouter, Request, HTTPException, Depends
from sqlalchemy.orm import Session
from loguru import logger

from app.core.database import get_db
from app.services.stripe_service import StripeService
from app.services.orden_pago_service import OrdenPagoService
from app.services.tenant_subscription_service import TenantSubscriptionService

router = APIRouter()


@router.post("/stripe", summary="Webhook de Stripe")
async def stripe_webhook(
    request: Request,
    db: Session = Depends(get_db)
):
    payload = await request.body()
    sig_header = request.headers.get("stripe-signature")

    if not sig_header:
        raise HTTPException(status_code=400, detail="Missing stripe-signature")

    stripe_service = StripeService()

    try:
        event = stripe_service.verificar_webhook_signature(payload, sig_header)
    except Exception as e:
        logger.warning(f"Firma Stripe inválida: {e}")
        raise HTTPException(status_code=400, detail="Invalid signature")

    event_type = event["type"]
    data = event["data"]["object"]

    logger.info(f"Stripe webhook recibido: {event_type}")

    orden_service = OrdenPagoService()
    subscription_service = TenantSubscriptionService(db)

    try:
        if event_type == "checkout.session.completed":

            mode = data.get("mode")
            checkout_id = data.get("id")
            payment_intent = data.get("payment_intent")
            customer_id = data.get("customer")

            logger.info(f"Checkout completado: mode={mode}, id={checkout_id}, pi={payment_intent}")
            if mode == "payment":
                orden_service.procesar_pago_exitoso(
                    session=db,
                    checkout_session_id=checkout_id,
                    payment_intent_id=payment_intent,
                    customer_id=customer_id
                )
                return {"status": "payment_ok"}
            if mode == "subscription":
                subscription_service.procesar_alta_plan({
                    "subscription": data.get("subscription"),
                    "customer": customer_id,
                    "metadata": data.get("metadata")
                })
                return {"status": "subscription_initialized"}
        elif event_type in (
            "customer.subscription.created",
            "customer.subscription.updated"
        ):
            subscription_service.procesar_actualizacion_suscripcion(data)
            return {"status": "subscription_synced"}
        elif event_type == "customer.subscription.deleted":
            subscription_service.procesar_cancelacion_suscripcion(data)
            return {"status": "subscription_cancelled"}
        elif event_type == "invoice.payment_failed":
            subscription_service.procesar_pago_fallido(
                stripe_subscription_id=data.subscription
            )
            return {"status": "subscription_payment_failed"}
        
        elif event_type == "invoice.payment_succeeded":
            subscription_service.procesar_periodo_desde_invoice(data)
            return {"status": "period_updated"}
        else:
            logger.info(f"Evento ignorado: {event_type}")
            return {"status": "ignored"}

    except Exception as e:
        logger.error(f"Error procesando webhook Stripe: {e}")
        db.rollback()
        return {"status": "error"}
    
