from sqlalchemy import Column, Integer, String, DateTime
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func
from app.core.database import Base


class VersionesFuentes(Base):
    __tablename__ = "versiones_fuentes"
    __table_args__ = (
        {"schema": "test"},
    )

    id = Column(Integer, primary_key=True, index=True)
    fuente = Column(String(10), nullable=False)
    version = Column(String(100), nullable=False)
    fecha_detectada = Column(DateTime, nullable=False, server_default=func.now())
    registros_nuevos = Column(Integer, nullable=True)
    lambda_name = Column(String(100), nullable=True)
    payload = Column(JSONB, nullable=True)
