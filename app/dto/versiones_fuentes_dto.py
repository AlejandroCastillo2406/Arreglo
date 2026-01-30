from pydantic import BaseModel
from datetime import datetime
from typing import Any, Optional

class VersionFuenteBaseDTO(BaseModel):
    fuente: str
    version: str
    registros_nuevos: Optional[int] = None
    lambda_name: Optional[str] = None
    payload: Optional[Any] = None

class VersionFuenteCreateDTO(VersionFuenteBaseDTO):
    pass

class VersionFuenteDownloadDTO(BaseModel):
    fuente: str
    version: str


class VersionFuenteResponseDTO(VersionFuenteBaseDTO):
    id: int
    fecha_detectada: datetime

    class Config:
        from_attributes = True
