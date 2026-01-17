# app/models/funcion.py
from sqlalchemy import Column, Integer, String
from app.core.database import Base
from sqlalchemy.orm import relationship

class Funcion(Base):
    __tablename__ = "funciones"
    __table_args__ = {"schema": "test"}

    id = Column(Integer, primary_key=True)
    codigo = Column(String, unique=True)
    nombre = Column(String)
