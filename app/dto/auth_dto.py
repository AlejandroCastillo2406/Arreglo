"""
DTOs para autenticación de usuarios
"""
from pydantic import BaseModel, ConfigDict, EmailStr, Field, validator
from typing import Optional, Dict, Any, List
from datetime import datetime
import uuid
from uuid import UUID
from app.dto.plan_dto import PlanResponseDTO


class RegisterRequest(BaseModel):
    """
    Request para registro de usuario + creación automática de tenant
    """
    
    # -------- Datos del usuario --------
    email: EmailStr = Field(..., description="Email del usuario")
    password: str = Field(..., min_length=8, description="Password del usuario")
    nombre: str = Field(..., min_length=1, max_length=255, description="Nombre del usuario")
    apellidos: Optional[str] = Field(None, max_length=255, description="Apellidos del usuario")
    telefono: Optional[str] = Field(None, max_length=20, description="Teléfono del usuario")
    
    # -------- Datos del Tenant --------
    rfc: Optional[str] = Field(None, min_length=12, max_length=13, description="RFC del tenant")
    nombre_comercial: Optional[str] = Field(None, min_length=1, max_length=255, description="Nombre comercial del tenant")
    razon_social: Optional[str] = Field(None, min_length=1, max_length=255, description="Razón social del tenant")
    plan_id: int = Field(1, description="ID del plan seleccionado (por defecto 1)")
    tipo_persona: Optional[str] = Field(None, description="Tipo de persona: física o moral")

    class Config:
        json_schema_extra = {
            "example": {
                "email": "usuario@ejemplo.com",
                "password": "MiPassword123!",
                "nombre": "Juan",
                "apellidos": "Pérez López",
                "telefono": "+52 555 1234567",

                "rfc": "XAXX010101000",
                "nombre_comercial": "Mi Empresa Demo",
                "razon_social": "Mi Empresa Demo S.A. de C.V.",
                "plan_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
                "tipo_persona": "moral o fisica"
            }
        }


class LoginRequest(BaseModel):
    """Request para login de usuario"""
    email: EmailStr = Field(..., description="Email del usuario")
    password: str = Field(..., description="Password del usuario")
    
    class Config:
        json_schema_extra = {
            "example": {
                "email": "usuario@ejemplo.com",
                "password": "MiPassword123!"
            }
        }


class RefreshTokenRequest(BaseModel):
    """Request para renovar access token"""
    refresh_token: str = Field(..., description="Refresh token válido")
    
    class Config:
        json_schema_extra = {
            "example": {
                "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
            }
        }


class CreateUserRequest(BaseModel):
    """Request para crear un usuario por administrador del tenant"""
    email: EmailStr = Field(..., description="Email único del usuario")
    password: str = Field(..., min_length=8, description="Password del usuario")
    nombre: str = Field(..., min_length=1, max_length=255, description="Nombre del usuario")
    apellidos: Optional[str] = Field(None, max_length=255, description="Apellidos del usuario")
    telefono: Optional[str] = Field(None, max_length=20, description="Teléfono del usuario")
    rol_id: Optional[uuid.UUID] = Field(None, description="ID del rol a asignar (opcional, por defecto 'viewer')")
    tipo_persona: Optional[str] = Field(None, description="Tipo de persona: física o moral")
    grupos: Optional[List[str]] = Field(None, description="Lista de nombres de grupos a asignar al usuario")
    
    class Config:
        json_schema_extra = {
            "example": {
                "email": "empleado@ejemplo.com",
                "password": "MiPassword123!",
                "nombre": "Juan",
                "apellidos": "Pérez López",
                "telefono": "+52 555 1234567",
                "rol_id": "550e8400-e29b-41d4-a716-446655440000",
                "grupos": ["VIP", "Clientes"]
            }
        }
#agregue esto
class UpdateProfileRequest(BaseModel):
    """Request para actualizar el perfil del usuario"""
    nombre: Optional[str] = Field(None, max_length=255)
    apellidos: Optional[str] = Field(None, max_length=255)
    telefono: Optional[str] = Field(None, max_length=20)

    class Config:
        json_schema_extra = {
            "example": {
                "nombre": "Juan",
                "apellidos": "Pérez López",
                "telefono": "+52 555 9876543"
            }
        }

#agregue este 
class ForgotPasswordRequest(BaseModel):
    email: EmailStr = Field(..., description="Email del usuario para recuperación")

    class Config:
        json_schema_extra = {
            "example": {
                "email": "usuario@ejemplo.com"
            }
        }

#agregue este 
class ResetPasswordRequest(BaseModel):
    token: str = Field(..., description="Token recibido por email")
    new_password: str = Field(..., min_length=8, description="Nueva contraseña")

    class Config:
        json_schema_extra = {
            "example": {
                "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "new_password": "NuevaPassword123!"
            }
        }


class ChangePasswordRequest(BaseModel):
    """Request para cambiar password"""
    old_password: str = Field(..., description="Password actual")
    new_password: str = Field(..., min_length=8, description="Nuevo password")
    
    class Config:
        json_schema_extra = {
            "example": {
                "old_password": "MiPasswordViejo123!",
                "new_password": "MiPasswordNuevo456!"
            }
        }


class TokenResponse(BaseModel):
    """Response con tokens de autenticación"""
    access_token: str = Field(..., description="JWT access token")
    refresh_token: str = Field(..., description="JWT refresh token")
    token_type: str = Field(default="bearer", description="Tipo de token")
    expires_in: int = Field(..., description="Segundos hasta expiración del access token")
    
    class Config:
        json_schema_extra = {
            "example": {
                "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "token_type": "bearer",
                "expires_in": 1800
            }
        }


class UserResponse(BaseModel):
    """Response con datos del usuario"""
    id: uuid.UUID
    tenant_api_key: Optional[str] = Field(None, description="API Key del tenant")
    email: str
    nombre: str
    apellidos: Optional[str]
    telefono: Optional[str]
    rol_id: Optional[uuid.UUID]
    estado: str
    email_verificado: bool
    ultimo_acceso: Optional[datetime]
    created_at: datetime
    
    
    class Config:
        from_attributes = True
        json_schema_extra = {
            "example": {
                "id": "550e8400-e29b-41d4-a716-446655440000",
                "tenant_api_key": "abc123def456ghi789jkl012mno345pqr678stu901vwx234yz567890abcd",
                "email": "usuario@ejemplo.com",
                "nombre": "Juan",
                "apellidos": "Pérez López",
                "telefono": "+52 555 1234567",
                "rol_id": "770e8400-e29b-41d4-a716-446655440000",
                "estado": "active",
                "email_verificado": True,
                "ultimo_acceso": "2025-10-27T10:30:00",
                "created_at": "2025-10-01T08:00:00"
            }
        }


class UserWithGroupsResponse(BaseModel):
    id: UUID
    email: EmailStr
    nombre: str
    apellidos: Optional[str] = None
    telefono: Optional[str]= None
    rol_id: Optional[UUID]= None
    estado: Optional[str]= None
    ultimo_acceso: Optional[datetime]= None
    grupos: list[str] = []
    
    



class UpdateUserRequest(BaseModel):
    nombre: Optional[str] = None
    telefono: Optional[str] = None
    rol_id: Optional[UUID] = None
    estado: Optional[str] = None 

class AsignarGruposUsuarioDTO(BaseModel):
    grupos: List[str]

class UserWithPantallasResponse(BaseModel):
    """Response con datos del usuario + pantallas del rol"""

    id: uuid.UUID
    tenant_api_key: Optional[str] = Field(None, description="API Key del tenant")
    email: str
    nombre: str
    apellidos: Optional[str]
    telefono: Optional[str]
    rol_id: Optional[uuid.UUID]
    estado: str
    email_verificado: bool
    ultimo_acceso: Optional[datetime]
    created_at: datetime
    pantallas: list[str] = []
    grupos: list[str] = []
    plan: PlanResponseDTO | None

    class Config:
        from_attributes = True

class UserWithGruposResponse(BaseModel):
    id: str
    email: str
    nombre: str
    estado: str
    ultimo_acceso: datetime | None

    grupos: List[str] = []   # ← solo los asignados

    class Config:
        from_attributes = True


class LoginResponse(BaseModel):
    user: UserResponse
    tenant_id: uuid.UUID = Field(..., description="ID del tenant")
    plan_id: int = Field(..., description="ID del plan del tenant")
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    
    class Config:
        json_schema_extra = {
            "example": {
                "user": {
                    "id": "550e8400-e29b-41d4-a716-446655440000",
                    "tenant_api_key": "abc123def456ghi789jkl012mno345pqr678stu901vwx234yz567890abcd",
                    "email": "usuario@ejemplo.com",
                    "nombre": "Juan",
                    "apellidos": "Pérez López",
                    "rol_id": "770e8400-e29b-41d4-a716-446655440000",
                    "estado": "active",
                    "email_verificado": True
                },
                "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "refresh_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
                "token_type": "bearer",
                "expires_in": 1800
            }
        }


class TokenPayload(BaseModel):
    """Payload decodificado del JWT token"""
    sub: str = Field(..., description="Subject (user_id)")
    email: str = Field(..., description="Email del usuario")
    tenant_id: str = Field(..., description="ID del tenant")
    plan_id: int = Field(..., description="ID del plan del tenant") 
    type: str = Field(..., description="Tipo de token: access o refresh")
    exp: int = Field(..., description="Timestamp de expiración")
    iat: int = Field(..., description="Timestamp de emisión")

