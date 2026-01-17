from datetime import datetime
import stripe
from sqlalchemy.orm import Session
from app.jobs.procesar_suscripciones_vencidas import recortar_proveedores_activos,recortar_usuarios_activos
from app.models.tenant import Tenant
from app.models.tenant_subscriptions import TenantSubscription
from app.models.plan import Plan


class TenantSubscriptionService:

    def __init__(self, db: Session):
        self.db = db
    def procesar_alta_plan(self, checkout_session: dict) -> None:
        subscription_id = checkout_session.get("subscription")
        if not subscription_id:
            return
        existente = self.db.query(TenantSubscription).filter_by(
            stripe_subscription_id=subscription_id
        ).first()
        if existente:
            return

        tenant_id = checkout_session["metadata"]["tenant_id"]
        plan_id = checkout_session["metadata"]["plan_id"]
        customer_id = checkout_session["customer"]

        subscription = stripe.Subscription.retrieve(subscription_id)

        price_id = subscription["items"]["data"][0]["price"]["id"]

        ts = TenantSubscription(
            tenant_id=tenant_id,
            plan_id=plan_id,
            stripe_customer_id=customer_id,
            stripe_subscription_id=subscription["id"],
            stripe_price_id=price_id,
            status=subscription["status"],
            stripe_metadata=subscription, 
            current_period_start=None,
            current_period_end=None
        )

        self.db.add(ts)
        self.db.commit()

    def procesar_actualizacion_suscripcion(self, stripe_subscription: dict) -> None:
        ts = self.db.query(TenantSubscription).filter_by(
            stripe_subscription_id=stripe_subscription["id"]
        ).first()

        if not ts:
            return
        
        if ts.status == "canceled":
            return

        items = stripe_subscription["items"]["data"]
        if not items:
            return

        new_price_id = items[0]["price"]["id"]

        plan_nuevo = self.db.query(Plan).filter(
            Plan.stripe_price_id == new_price_id
        ).first()

        if not plan_nuevo:
            raise ValueError(
                f"No existe plan con stripe_price_id={new_price_id}"
            )
        plan_actual = self.db.query(Plan).get(ts.plan_id)

        is_upgrade = (
            plan_actual is None or
            plan_nuevo.precio > plan_actual.precio
        )
        ts.stripe_price_id = new_price_id
        ts.status = stripe_subscription["status"]
        ts.cancel_at_period_end = stripe_subscription.get(
            "cancel_at_period_end", False
        )
        ts.stripe_metadata = stripe_subscription
        if is_upgrade:
            period_start = datetime.fromtimestamp(
                stripe_subscription["current_period_start"]
            )
            period_end = datetime.fromtimestamp(
                stripe_subscription["current_period_end"]
            )

            ts.plan_id = plan_nuevo.id
            ts.current_period_start = period_start
            ts.current_period_end = period_end

            tenant = self.db.query(Tenant).get(ts.tenant_id)
            if tenant:
                tenant.plan_id = plan_nuevo.id
                tenant.estado = "active"
                tenant.fecha_inicio_plan = period_start
                tenant.fecha_fin_plan = period_end

        # DOWNGRADE → NO cambiar plan todavía
        # El cambio real ocurrirá en procesar_periodo_desde_invoice

        self.db.commit()


    def procesar_cancelacion_suscripcion(self, stripe_subscription: dict) -> None:
        ts = self.db.query(TenantSubscription).filter_by(
            stripe_subscription_id=stripe_subscription["id"]
        ).first()

        if not ts:
            return
        
        if ts.status == "canceled":
            return

        ts.status = "canceled"

        tenant = self.db.query(Tenant).get(ts.tenant_id)
        if tenant:
            tenant.estado = "cancelled"

        self.db.commit()

    def procesar_pago_fallido(self, stripe_subscription_id: str) -> None:
        ts = self.db.query(TenantSubscription).filter_by(
            stripe_subscription_id=stripe_subscription_id
        ).first()

        if not ts:
            return

        if ts.status == "canceled":
            return

        ts.status = "past_due"

        tenant = self.db.query(Tenant).get(ts.tenant_id)
        if tenant:
            tenant.estado = "suspended"

        self.db.commit()

    def procesar_periodo_desde_invoice(self, invoice: dict) -> None:
        subscription_id = invoice.get("subscription")
        if not subscription_id:
            return

        ts = self.db.query(TenantSubscription).filter_by(
            stripe_subscription_id=subscription_id
        ).first()
        if not ts:
            return

        if ts.status == "canceled":
            return

        period_start = datetime.fromtimestamp(
            invoice["lines"]["data"][0]["period"]["start"]
        )
        period_end = datetime.fromtimestamp(
            invoice["lines"]["data"][0]["period"]["end"]
        )

        tenant = self.db.query(Tenant).get(ts.tenant_id)
        if not tenant:
            return

        tenant.estado = "active"
        tenant.fecha_inicio_plan = period_start
        if ts.plan_id == 5:
            tenant.plan_id = 5
            tenant.fecha_fin_plan = None

            stripe.Subscription.delete(ts.stripe_subscription_id)

            ts.status = "canceled"
            ts.current_period_start = period_start
            ts.current_period_end = period_end
            plan_free = self.db.query(Plan).get(5)
            if plan_free:
                recortar_proveedores_activos(
                    self.db,
                    tenant.id,
                    plan_free.limite_proveedores
                )
                recortar_usuarios_activos(
                    self.db,
                    tenant.id,
                    plan_free.limite_usuarios
                )

            self.db.commit()
            return

        plan_nuevo = self.db.query(Plan).get(ts.plan_id)
        if not plan_nuevo:
            return

        tenant.plan_id = plan_nuevo.id
        tenant.fecha_fin_plan = period_end

        ts.status = "active"
        ts.current_period_start = period_start
        ts.current_period_end = period_end
        recortar_proveedores_activos(
            self.db,
            tenant.id,
            plan_nuevo.limite_proveedores
        )

        recortar_usuarios_activos(
            self.db,
            tenant.id,
            plan_nuevo.limite_usuarios
        )

        self.db.commit()

