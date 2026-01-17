"""
DTOs para gestión de correos y envío de reportes
"""
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
from uuid import UUID


class CorreoItemDTO(BaseModel):
    """DTO para un correo individual"""
    email: str = Field(..., description="Dirección de correo electrónico")
    nombre_completo: str = Field(..., description="Nombre completo del usuario")
    email_verificado: bool = Field(..., description="Si el email está verificado")
    activo: bool = Field(..., description="Si el usuario está activo")
    
    class Config:
        from_attributes = True


class CorreosTenantResponseDTO(BaseModel):
    """DTO para respuesta de correos del tenant"""
    total_correos: int = Field(..., description="Total de correos encontrados")
    correos: List[CorreoItemDTO] = Field(..., description="Lista de correos del tenant")


class EnviarReporteRequestDTO(BaseModel):
    """DTO para solicitar envío de reporte de conciliación"""
    historial_id: UUID = Field(..., description="ID del historial de conciliación")
    correos: List[EmailStr] = Field(..., description="Lista de correos a los que enviar el reporte", min_items=1)
    grupo: str | None = None


class EnviarReporteItemResultadoDTO(BaseModel):
    """DTO para resultado de envío a un correo individual"""
    email: str = Field(..., description="Correo al que se intentó enviar")
    enviado: bool = Field(..., description="Si el correo se envió exitosamente")
    error: Optional[str] = Field(None, description="Mensaje de error si falló")


class EnviarReporteResponseDTO(BaseModel):
    """DTO para respuesta de envío de reporte"""
    historial_id: UUID = Field(..., description="ID del historial de conciliación")
    total_correos: int = Field(..., description="Total de correos a los que se intentó enviar")
    exitosos: int = Field(..., description="Cantidad de correos enviados exitosamente")
    fallidos: int = Field(..., description="Cantidad de correos que fallaron")
    resultados: List[EnviarReporteItemResultadoDTO] = Field(..., description="Resultado detallado por cada correo")

