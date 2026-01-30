from sqlalchemy import Column, Integer, String
from app.core.database import Base

class Faq(Base):
    __tablename__ = "faqs"
    __table_args__ = {"schema": "test"}

    id = Column(Integer, primary_key=True)
    pregunta = Column(String)
    respuesta = Column(String)
    grupo = Column(String)  
