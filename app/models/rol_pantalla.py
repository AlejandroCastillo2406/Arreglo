# app/models/rol_pantalla.py
from sqlalchemy import Column, Integer, ForeignKey, Boolean
from app.core.database import Base
from sqlalchemy.orm import relationship

class RolPantalla(Base):
    __tablename__ = "rol_pantalla"
    __table_args__ = {"schema": "test"}

    id = Column(Integer, primary_key=True)
    rol_id = Column(Integer, ForeignKey("test.roles.id"))
    pantalla_id = Column(Integer, ForeignKey("test.pantallas.id"))
    rol = relationship("Rol", back_populates="pantallas")
    pantalla = relationship("Pantalla", back_populates="roles")
