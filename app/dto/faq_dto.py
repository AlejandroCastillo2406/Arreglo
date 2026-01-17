from pydantic import BaseModel

class FaqBaseDTO(BaseModel):
    pregunta: str
    respuesta: str
    grupo: str | None = None

class FaqCreateDTO(FaqBaseDTO):
    pass

class FaqUpdateDTO(FaqBaseDTO):
    pass

class FaqResponseDTO(FaqBaseDTO):
    id: int

    class Config:
        from_attributes = True
