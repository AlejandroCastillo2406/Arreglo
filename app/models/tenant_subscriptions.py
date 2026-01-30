from sqlalchemy import Column, String, DateTime, Integer, ForeignKey, JSON,Boolean
from sqlalchemy.dialects.postgresql import UUID
from datetime import datetime
from app.core.database import Base
import uuid

from sqlalchemy.orm import relationship

class TenantSubscription(Base):
    __tablename__ = "tenant_subscriptions"
    __table_args__ = {"schema": "test"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    tenant_id = Column(UUID(as_uuid=True), ForeignKey("test.tenants.id"), nullable=False)
    plan_id = Column(Integer, ForeignKey("test.planes.id"), nullable=False)

    stripe_customer_id = Column(String, nullable=True)
    stripe_subscription_id = Column(String, unique=True, index=True, nullable=True)
    stripe_price_id = Column(String, nullable=True)

    status = Column(String(20), nullable=False)

    current_period_start = Column(DateTime, nullable=True)
    current_period_end = Column(DateTime, nullable=True)

    cancel_at_period_end = Column(Boolean, default=False)

    stripe_metadata = Column(JSON)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # ✅ RELACIÓN CORRECTA
    tenant = relationship("Tenant", backref="subscriptions")
