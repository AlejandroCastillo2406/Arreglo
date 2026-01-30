from sqlalchemy import Column, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
import uuid
from app.core.database import Base


class Pantalla(Base):
    __tablename__ = "pantallas"
    __table_args__ = {"schema": "test"}

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    codigo = Column(String(50), unique=True, nullable=False)
    nombre = Column(String(255), nullable=False)

    roles = relationship(
        "RolPantalla",
        back_populates="pantalla"
    )
