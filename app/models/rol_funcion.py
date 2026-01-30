from sqlalchemy import Column, Boolean, ForeignKey
from sqlalchemy.dialects.postgresql import UUID
from app.core.database import Base
import uuid


class RolFuncion(Base):
    __tablename__ = "rol_funcion"
    __table_args__ = {"schema": "test"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    rol_id = Column(UUID(as_uuid=True), ForeignKey("test.roles.id"), nullable=False)
    funcion_id = Column(UUID(as_uuid=True), ForeignKey("test.funciones.id"), nullable=False)
