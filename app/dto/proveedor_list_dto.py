"""
DTOs para listado de proveedores
"""
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime



class ProveedorItemDTO(BaseModel):
    """DTO para un item de proveedor en el listado"""
    rfc: str = Field(..., description="RFC del proveedor")
    estatus: str = Field(..., description="Estatus del proveedor en el SAT")
    fecha_agregado: str = Field(..., description="Fecha cuando se agregó el proveedor")
    fecha_sat: Optional[str] = Field(None, description="Fecha de la última actualización del SAT")
    grupos: List[str] = []



class ProveedorListResponseDTO(BaseModel):
    """DTO de respuesta para listado de proveedores"""
    proveedores: List[ProveedorItemDTO] = Field(..., description="Lista de proveedores")
    total: int = Field(..., description="Total de proveedores")
    pagina: Optional[int] = Field(None, description="Página actual")
    por_pagina:Optional[int]= Field(None, description="Elementos por página")
    total_paginas: Optional[int]= Field(None, description="Total de páginas")
    version_sat: Optional[datetime] = Field(None, description="Fecha de la última versión del SAT")


class ProveedorSinGrupoDTO(BaseModel):
    """DTO de respuesta para listado de proveedores"""
    proveedores: List[ProveedorItemDTO] = Field(..., description="Lista de proveedores")
    total: int = Field(..., description="Total de proveedores")
    version_sat: Optional[datetime] = Field(None, description="Fecha de la última versión del SAT")
