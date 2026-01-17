"""
Servicio para integración con Stripe
"""
import stripe
from typing import Dict, Any
from uuid import UUID
from loguru import logger

from app.core.config import settings


class StripeService:
    """Servicio para gestionar pagos con Stripe"""
    def __init__(self):
        stripe.api_key = settings.STRIPE_SECRET_KEY
    def crear_checkout_session(
        self,
        orden_id: UUID,
        cantidad_rfcs: int,
        monto_total: float,
        tenant_email: str = None
    ) -> Dict[str, Any]:
        try:
            session = stripe.checkout.Session.create(
                payment_method_types=['card'],
                line_items=[{
                    'price': settings.STRIPE_PRICE_ID,
                    'quantity': cantidad_rfcs,
                }],
                mode='payment',
                success_url=f'{settings.STRIPE_SUCCESS_URL}?orden_id={orden_id}',
                cancel_url=f'{settings.STRIPE_CANCEL_URL}?orden_id={orden_id}',
                client_reference_id=str(orden_id),
                metadata={
                    'orden_id': str(orden_id),
                    'cantidad_rfcs': cantidad_rfcs,
                    'tipo': 'excedentes'
                },
                customer_email=tenant_email
            )

            return {
                'session_id': session.id,
                'url': session.url,
                'payment_intent': session.payment_intent
            }

        except stripe.error.StripeError as e:
            logger.error(f"Error creando checkout session: {e}")
            raise Exception(str(e))
        
    def get_or_create_customer(self, email: str, tenant_id: UUID) -> str:
        """
        Crea o reutiliza un customer en Stripe
        """
        customer = stripe.Customer.create(
            email=email,
            metadata={"tenant_id": str(tenant_id)}
        )
        return customer.id

    def crear_checkout_suscripcion(
        self,
        *,
        email: str,
        tenant_id: UUID,
        plan_id: int,
        stripe_price_id: str
    ) -> str:
        """
        Crea una sesión de checkout para suscripción
        """
        customer_id = self.get_or_create_customer(email, tenant_id)

        session = stripe.checkout.Session.create(
            mode="subscription",
            customer=customer_id,
            line_items=[{
                "price": stripe_price_id,
                "quantity": 1
            }],
            success_url=settings.STRIPE_SUCCESS_URL_CHECKOUT,
            cancel_url=settings.STRIPE_CANCEL_URL,
            metadata={
                "tenant_id": str(tenant_id),
                "plan_id": plan_id,
                "tipo": "plan"
            }
        )

        return session.url

    def cancelar_suscripcion(self, stripe_subscription_id: str) -> None:
        """
        Cancela una suscripción al final del periodo
        """
        stripe.Subscription.modify(
            stripe_subscription_id,
            cancel_at_period_end=True
        )


    def cambiar_plan(
        self,
        stripe_subscription_id: str,
        new_price_id: str
    ) -> None:
        """
        Cambia el plan de una suscripción:
        - Upgrade: se cobra inmediatamente
        - Downgrade: aplica en el siguiente ciclo
        - Sin prorrateos
        """
        subscription = stripe.Subscription.retrieve(stripe_subscription_id)

        current_item = subscription["items"]["data"][0]
        current_price = current_item["price"]

        current_price_id = current_price["id"]
        current_amount = current_price["unit_amount"]
        status = subscription["status"]
        canceling = subscription.get("cancel_at_period_end", False)

        logger.info(
            f"[Stripe][ChangePlan][BEFORE] "
            f"sub={stripe_subscription_id} "
            f"status={status} "
            f"cancel_at_period_end={canceling} "
            f"current_price={current_price_id} "
            f"current_amount={current_amount}"
        )
        new_price = stripe.Price.retrieve(new_price_id)
        new_amount = new_price["unit_amount"]

        logger.info(
            f"[Stripe][ChangePlan][REQUEST] "
            f"new_price={new_price_id} "
            f"new_amount={new_amount}"
        )

        if current_price_id == new_price_id:
            logger.warning(
                f"[Stripe][ChangePlan][SKIP] "
                f"sub={stripe_subscription_id} "
                f"reason=same_price"
            )
            return

        if canceling:
            logger.warning(
                f"[Stripe][ChangePlan][BLOCKED] "
                f"sub={stripe_subscription_id} "
                f"reason=cancel_at_period_end"
            )
            return

        if status not in ("active", "trialing"):
            logger.warning(
                f"[Stripe][ChangePlan][BLOCKED] "
                f"sub={stripe_subscription_id} "
                f"reason=invalid_status "
                f"status={status}"
            )
            return

        is_upgrade = new_amount > current_amount

        logger.info(
            f"[Stripe][ChangePlan][DECISION] "
            f"sub={stripe_subscription_id} "
            f"is_upgrade={is_upgrade}"
        )

        stripe.Subscription.modify(
            stripe_subscription_id,
            items=[{
                "id": current_item["id"],
                "price": new_price_id
            }],
            proration_behavior="none",
            billing_cycle_anchor="unchanged"
        )
        updated = stripe.Subscription.retrieve(stripe_subscription_id)
        updated_price_id = updated["items"]["data"][0]["price"]["id"]

        logger.info(
            f"[Stripe][ChangePlan][AFTER] "
            f"sub={stripe_subscription_id} "
            f"updated_price={updated_price_id} "
            f"status={updated.status}"
        )



    def obtener_suscripcion(self, stripe_subscription_id: str) -> Dict[str, Any]:
        sub = stripe.Subscription.retrieve(stripe_subscription_id)

        return {
            "id": sub.id,
            "status": sub.status,
            "current_period_start": getattr(sub, "current_period_start", None),
            "current_period_end": getattr(sub, "current_period_end", None),
            "price_id": sub.items.data[0].price.id if sub.items.data else None
        }

    def verificar_webhook_signature(self, payload: bytes, sig_header: str) -> Any:
        try:
            return stripe.Webhook.construct_event(
                payload,
                sig_header,
                settings.STRIPE_WEBHOOK_SECRET
            )
        except Exception as e:
            logger.error(f"Webhook inválido: {e}")
            raise

    def reactivar_suscripcion(self, stripe_subscription_id: str) -> None:
        stripe.Subscription.modify(
            stripe_subscription_id,
            cancel_at_period_end=False
        )

