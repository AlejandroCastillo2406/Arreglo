from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime


class CambiarPlanRequestDTO(BaseModel):
    """
    Request para solicitar un cambio de plan.
    """
    plan_id: int = Field(
        description="ID del nuevo plan a contratar",
        example=2
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "plan_id": 2
            }
        }
    }


class CancelarSuscripcionRequestDTO(BaseModel):
    """
    Request para cancelar una suscripción.
    """
    cancelar_al_final_periodo: bool = Field(
        description="Indica si se cancela al final del periodo actual",
        example=True
    )

    model_config = {
        "json_schema_extra": {
            "example": {
                "cancelar_al_final_periodo": True
            }
        }
    }


class PlanResponseDTO(BaseModel):
    """
    Respuesta detallada de un plan.
    """
    id: int
    nombre: str
    descripcion: Optional[str]
    limite_proveedores: Optional[int]
    limite_usuarios: Optional[int]
    conciliacion_automatica: bool
    precio: float
    activo: bool
    fecha_inicio_plan: Optional[datetime]
    fecha_fin_plan: Optional[datetime]

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": 1,
                "nombre": "Plan Profesional",
                "descripcion": "Ideal para empresas medianas",
                "limite_proveedores": 50,
                "limite_usuarios": 10,
                "conciliacion_automatica": True,
                "precio": 49.99,
                "activo": True,
                "fecha_inicio_plan": "2024-01-01T00:00:00Z",
                "fecha_fin_plan": None
            }
        }
    }


class PlanCatalogoResponseDTO(BaseModel):
    """
    Plan disponible en el catálogo.
    """
    id: int
    nombre: str
    descripcion: Optional[str]
    limite_proveedores: Optional[int]
    limite_usuarios: Optional[int]
    conciliacion_automatica: bool
    precio: float
    activo: bool

    model_config = {
        "from_attributes": True,
        "json_schema_extra": {
            "example": {
                "id": 2,
                "nombre": "Plan Básico",
                "descripcion": "Para pequeños negocios",
                "limite_proveedores": 10,
                "limite_usuarios": 3,
                "conciliacion_automatica": False,
                "precio": 19.99,
                "activo": True
            }
        }
    }


class PlanesListResponseDTO(BaseModel):
    """
    Respuesta para listado de planes.
    """
    planes: List[PlanCatalogoResponseDTO]
    total: int

    model_config = {
        "json_schema_extra": {
            "example": {
                "planes": [
                    {
                        "id": 1,
                        "nombre": "Plan Básico",
                        "descripcion": "Para pequeños negocios",
                        "limite_proveedores": 10,
                        "limite_usuarios": 3,
                        "conciliacion_automatica": False,
                        "precio": 19.99,
                        "activo": True
                    }
                ],
                "total": 1
            }
        }
    }


class SuscripcionPlanInfoDTO(BaseModel):
    """
    Información resumida de un plan.
    """
    id: Optional[int]
    nombre: Optional[str]
    precio: Optional[float]


class SuscripcionStripeInfoDTO(BaseModel):
    """
    Información de Stripe.
    """
    stripe_subscription_id: str
    status: str
    cancel_at_period_end: bool
    current_period_start: Optional[datetime]
    current_period_end: Optional[datetime]


class TenantPlanEstadoDTO(BaseModel):
    """
    Estado del plan del tenant.
    """
    estado: str
    fecha_inicio_plan: Optional[datetime]
    fecha_fin_plan: Optional[datetime]


class DetalleSuscripcionResponseDTO(BaseModel):
    """
    Detalle estándar de suscripción.
    """
    plan: SuscripcionPlanInfoDTO
    suscripcion: SuscripcionStripeInfoDTO
    tenant: TenantPlanEstadoDTO

    model_config = {
        "json_schema_extra": {
            "example": {
                "plan": {
                    "id": 1,
                    "nombre": "Plan Básico",
                    "precio": 19.99
                },
                "suscripcion": {
                    "stripe_subscription_id": "sub_123",
                    "status": "active",
                    "cancel_at_period_end": False,
                    "current_period_start": "2024-05-01T00:00:00Z",
                    "current_period_end": "2024-06-01T00:00:00Z"
                },
                "tenant": {
                    "estado": "activo",
                    "fecha_inicio_plan": "2024-05-01T00:00:00Z",
                    "fecha_fin_plan": None
                }
            }
        }
    }


class SuscripcionUXDTO(BaseModel):
    """
    Información UX para frontend.
    """
    tipo_evento: str
    mensaje: str
    efectivo_desde: Optional[datetime]
    efectivo_hasta: Optional[datetime]


class DetalleSuscripcionEnriquecidoDTO(BaseModel):
    """
    Detalle completo de suscripción con UX.
    """
    plan_actual: SuscripcionPlanInfoDTO
    plan_futuro: Optional[SuscripcionPlanInfoDTO]
    suscripcion: SuscripcionStripeInfoDTO
    tenant: TenantPlanEstadoDTO
    ux: SuscripcionUXDTO

    model_config = {
        "json_schema_extra": {
            "example": {
                "plan_actual": {
                    "id": 1,
                    "nombre": "Plan Básico",
                    "precio": 19.99
                },
                "plan_futuro": {
                    "id": 2,
                    "nombre": "Plan Profesional",
                    "precio": 49.99
                },
                "suscripcion": {
                    "stripe_subscription_id": "sub_123",
                    "status": "active",
                    "cancel_at_period_end": False,
                    "current_period_start": "2024-05-01T00:00:00Z",
                    "current_period_end": "2024-06-01T00:00:00Z"
                },
                "tenant": {
                    "estado": "activo",
                    "fecha_inicio_plan": "2024-05-01T00:00:00Z",
                    "fecha_fin_plan": None
                },
                "ux": {
                    "tipo_evento": "CAMBIO_PLAN",
                    "mensaje": "Tu nuevo plan será efectivo a partir del próximo ciclo",
                    "efectivo_desde": "2024-06-01T00:00:00Z",
                    "efectivo_hasta": None
                }
            }
        }
    }
