"""
Rutas para conciliación
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query, UploadFile, File, Form, Request
from sqlalchemy.orm import Session
from typing import List, Optional
from loguru import logger
import stripe
from app.models.plan import Plan
from app.models.tenant_proveedor import TenantProveedor
from app.models.orden_pago_excedente import OrdenPagoExcedente
from sqlalchemy import func, and_, exists, select
from sqlalchemy import literal_column
from app.models.conciliacion_historial import ConciliacionHistorial
from app.core.permissions import protect
from app.core.database import get_db
from app.core.auth import get_current_tenant, get_current_active_user, verify_internal_api_key
from app.models.tenant import Tenant
from app.models.usuario import Usuario
from app.dto.conciliacion_dto import (
    ConsultarRFCRequestDTO,
    AgregarProveedorRequestDTO,
    AgregarProveedorResponseDTO,
    AgregarProveedorItemResponseDTO,
    CrearGrupoResponseDTO,
    CrearGrupoRequestDTO,
    EliminarGrupoRequestDTO,
    EditarGrupoRequestDTO
)
from app.dto.conciliacion_response_dto import ConciliacionResponseDTO
from app.dto.conciliacion_detalle_dto import ConciliacionDetalleResponseDTO
from app.dto.conciliacion_automatica_dto import ConciliacionAutomaticaResponseDTO
from app.jobs.archivar_rfcs_inactivos import archivar_rfcs_inactivos_90_dias
from app.core.auth import verify_internal_api_key
from app.dto.orden_pago_dto import (
    ExcedentesDisponiblesResponseDTO,
    CrearOrdenExcedenteRequestDTO,
    CrearOrdenExcedenteResponseDTO,
    OrdenPagoExcedenteResponseDTO
)
from app.dto.rfc_dto import (
    RFCDashboardResponseDTO,
    RFCUpdateResponseDTO,
    ActivarRFCRequestDTO,
    AsignarGrupoRequestDTO,
    GruposListResponseDTO
)
from app.dto.correo_dto import (
    CorreosTenantResponseDTO,
    CorreoItemDTO,
    EnviarReporteRequestDTO,
    EnviarReporteResponseDTO,
    EnviarReporteItemResultadoDTO
)
from app.factories.service_factory import service_factory
from app.repositories.orden_pago_repository import OrdenPagoRepository
from app.services.stripe_service import StripeService
from app.services.reporte_service import ReporteService
from app.services.email_service import email_service
from app.repositories.usuario_repository import UsuarioRepository
from app.core.config import settings
from fastapi.responses import StreamingResponse
from uuid import UUID


router = APIRouter()


@router.post("/consultar-rfc")
async def consultar_rfc_en_sat(
    request: ConsultarRFCRequestDTO,
    current_tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db)
):
    """
    Consulta un RFC en la base de datos del SAT.
    
    Requiere autenticación con API Key en el header X-API-Key.
    
    Devuelve: rfc, nombre_contribuyente, estatus, fecha_archivo_sat
    """
    try:
        # Consulta directa en la base de datos del SAT
        from app.factories.service_factory import service_factory
        proveedor_service = service_factory.create_sat_service()
        proveedor = proveedor_service.get_proveedor_by_rfc(db, request.rfc)
        
        if proveedor:
            return {
                "rfc": request.rfc,
                "nombre_contribuyente": proveedor.razon_social,
                "estatus": proveedor.situacion_contribuyente,
                "fecha_archivo_sat": proveedor.fecha_lista.date() if proveedor.fecha_lista else None
            }
        else:
            return {
                "rfc": request.rfc,
                "nombre_contribuyente": None,
                "estatus": None,
                "fecha_archivo_sat": None
            }
        
    except Exception as e:
        logger.error(f"Error consultando RFC: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error consultando RFC: {str(e)}"
        )


@router.post(
    "/agregar-proveedor",
    response_model=AgregarProveedorResponseDTO,
    dependencies=protect("proveedores:create")
)
async def agregar_proveedor(
    request: AgregarProveedorRequestDTO,
    user=Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant

    try:
        proveedores_validos = []

        for proveedor in request.proveedores:
            rfc_limpio = str(proveedor.rfc).upper().strip()
            if len(rfc_limpio) not in [12, 13] or not rfc_limpio.isalnum():
                continue

            grupos = [
                g.strip().upper()
                for g in (proveedor.grupos or [])
                if g and g.strip()
            ]

            proveedor_data = {
                "rfc": rfc_limpio,
                "razon_social": proveedor.razon_social.strip() if proveedor.razon_social else None,
                "grupos": grupos
            }

            proveedores_validos.append(proveedor_data)

        if not proveedores_validos:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Debe proporcionar al menos un RFC válido"
            )

        tenant_service = service_factory.create_tenant_service()
        usage_stats = tenant_service.get_tenant_usage(db, current_tenant.id)
        limite_rfcs = usage_stats.get("limite_rfcs", 0)

        service = service_factory.create_conciliacion_service()
        resultados_batch = service.agregar_proveedores_batch(
            db,
            current_tenant.id,
            proveedores_validos,
            limite_rfcs
        )

        db.commit()

        return AgregarProveedorResponseDTO(
            resultados=[
                AgregarProveedorItemResponseDTO(
                    rfc=r["rfc"],
                    proveedor_id=r.get("proveedor_id", ""),
                    error=r.get("error")
                )
                for r in resultados_batch
            ]
        )

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"Error agregando proveedores: {str(e)}"
        )




@router.post("/agregar-proveedor-archivo", response_model=AgregarProveedorResponseDTO)
async def agregar_proveedor_archivo(
    archivo: UploadFile = File(..., description="Archivo CSV o Excel (.csv, .xlsx, .xls)"),
    current_tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db)
):
    """
    Agrega proveedores desde un archivo CSV o Excel.
    
    **Template exacto requerido:**
    - El archivo debe tener exactamente estas columnas: `RFC`, `Razón Social`, `Fecha Inicio`, `Fecha Baja`
    - Si falta alguna columna o hay columnas extras, retorna error "Template inválido"
    
    **Formatos de archivo soportados:**
    - CSV (.csv)
    - Excel (.xlsx, .xls)
    
    **Ejemplo de contenido:**
    ```
    RFC,Razón Social,Fecha Inicio,Fecha Baja
    ABC123456789,EMPRESA EJEMPLO SA,2024-01-15,
    XYZ987654321,COMERCIALIZADORA SC,2023-06-01,2025-12-31
    ```
    
    **Formatos de fecha aceptados:**
    - YYYY-MM-DD (2025-01-15)
    - DD/MM/YYYY (15/01/2025)
    - DD-MM-YYYY (15-01-2025)
    - Dejar vacío si no aplica
    """
    try:

        filename_lower = archivo.filename.lower() if archivo.filename else ""
        if not filename_lower.endswith(('.csv', '.xlsx', '.xls')):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Formato de archivo no soportado. Solo se aceptan CSV (.csv) y Excel (.xlsx, .xls)"
            )
        
        file_content = await archivo.read()
        
        if not file_content:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="El archivo está vacío"
            )
        
        logger.info(f"Procesando archivo {archivo.filename} ({len(file_content)} bytes)")
        from app.services.file_processor_service import FileProcessorService
        file_processor = FileProcessorService()
        
        try:
            datos_extraidos, metadatos = file_processor.process_file(file_content, archivo.filename)
        except ValueError as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(e)
            )
        
        if not datos_extraidos:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No se encontraron RFCs válidos en el archivo"
            )
        
        logger.info(f"Se encontraron {len(datos_extraidos)} RFC(s) válidos en el archivo")
        tenant_service = service_factory.create_tenant_service()
        usage_stats = tenant_service.get_tenant_usage(db, current_tenant.id)
        limite_rfcs = usage_stats.get('limite_rfcs', 0)
        service = service_factory.create_conciliacion_service()
        resultados_batch = service.agregar_proveedores_batch_con_datos(
            db, 
            current_tenant.id, 
            datos_extraidos, 
            limite_rfcs
        )
        
        db.commit()
        resultados = []
        for resultado in resultados_batch:
            resultados.append(AgregarProveedorItemResponseDTO(
                rfc=resultado["rfc"],
                proveedor_id=resultado.get("proveedor_id", ""),
                error=resultado.get("error")
            ))
        
        return AgregarProveedorResponseDTO(resultados=resultados)
        
    except HTTPException:
        db.rollback()
        raise
    except ValueError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        db.rollback()
        logger.error(f"Error procesando archivo: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error procesando archivo: {str(e)}"
        )
@router.post(
    "/realizar-conciliacion-dof-proveedores",
    response_model=ConciliacionAutomaticaResponseDTO,
    summary="Ejecutar conciliación DOF+SAT para todos los tenants",
    description="Ejecuta conciliación DOF+SAT para todos los tenants activos. Requiere Internal API Key."
)
async def realizar_conciliacion_dof_proveedores(
    _: bool = Depends(verify_internal_api_key),
    db: Session = Depends(get_db)
):
    """
    Ejecuta conciliación DOF+SAT para todos los tenants activos.
    PRIORIZA DOF sobre Proveedores (SAT):
    1. Primero busca en DOF (dof_contribuyentes)
    2. Los RFCs no encontrados en DOF se buscan en Proveedores (SAT)
    3. Si existe en DOF, se le da prioridad (no se busca en proveedores)
    
    **Requiere:** Internal API Key en el header `X-Internal-API-Key`
    
    **Retorna:**
    - Total de tenants procesados
    - Total exitosos
    - Total fallidos
    - Lista de resultados por tenant con:
      - tenant_id
      - fecha_conciliacion
      - tipo_conciliacion (Federal Diaria)
      - version_sat
      - rfcs_procesados
      - coincidencias
      - estado
      - historial_id
    """
    try:
        logger.info("Iniciando conciliación DOF+SAT para todos los tenants")
        
        service = service_factory.create_conciliacion_service()
        resultado = service.realizar_conciliacion_dof_todos_tenants(db)
        
        return ConciliacionAutomaticaResponseDTO(
            total_tenants=resultado["total_tenants"],
            total_procesados=resultado["total_procesados"],
            total_exitosos=resultado["total_exitosos"],
            total_fallidos=resultado["total_fallidos"],
            resultados=resultado["resultados"]
        )
        
    except Exception as e:
        logger.error(f"Error ejecutando conciliación DOF+SAT para todos los tenants: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error ejecutando conciliación DOF+SAT: {str(e)}"
        )


@router.post(
    "/realizar-conciliacion",
    dependencies=protect("conciliacion:create"),
    response_model=ConciliacionResponseDTO,
    summary="Realizar conciliación manual",
    description="Ejecuta la conciliación manual de todos los proveedores del tenant autenticado"
)
async def realizar_conciliacion(
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Realiza la conciliación de todos los proveedores del tenant.

    **Requiere:**
    - JWT válido (Authorization: Bearer <token>)
    - Permiso: conciliacion:create

    **Retorna:**
    - Fecha de conciliación
    - Tipo de conciliación (Manual)
    - Versión del SAT utilizada
    - RFCs procesados
    - Coincidencias
    - Estado
    """
    try:
        service = service_factory.create_conciliacion_service()
        resultado = service.realizar_conciliacion(
            db,
            current_tenant.id,
            "Manual"
        )

        db.commit()

        return ConciliacionResponseDTO(
            fecha_conciliacion=resultado["fecha_conciliacion"],
            tipo_conciliacion=resultado["tipo_conciliacion"],
            version_sat=resultado["version_sat"],
            rfcs_procesados=resultado["rfcs_procesados"],
            coincidencias=resultado["coincidencias"],
            estado=resultado["estado"],
            historial_id=resultado["historial_id"]
        )

    except Exception as e:
        db.rollback()
        logger.error(f"Error realizando conciliación: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error realizando conciliación: {str(e)}"
        )



@router.post(
    "/realizar-conciliacion-automatica-todos",
    response_model=ConciliacionAutomaticaResponseDTO,
    summary="Ejecutar conciliación automática para todos los tenants",
    description="Ejecuta conciliación automática para todos los tenants activos. Requiere Internal API Key."
)
async def realizar_conciliacion_automatica_todos(
    _: bool = Depends(verify_internal_api_key),
    db: Session = Depends(get_db)
):
    """
    Ejecuta conciliación automática para todos los tenants activos.
    
    **Requiere:** Internal API Key en el header `X-Internal-API-Key`
    
    **Retorna:**
    - Total de tenants procesados
    - Total exitosos
    - Total fallidos
    - Lista de resultados por tenant con:
      - tenant_id
      - fecha_conciliacion
      - tipo_conciliacion (Automatica)
      - version_sat
      - rfcs_procesados
      - coincidencias
      - estado
      - historial_id
    """
    try:
        logger.info("Iniciando conciliación automática para todos los tenants")
        
        service = service_factory.create_conciliacion_service()
        resultado = service.realizar_conciliacion_todos_tenants(db)
        
        return ConciliacionAutomaticaResponseDTO(
            total_tenants=resultado["total_tenants"],
            total_procesados=resultado["total_procesados"],
            total_exitosos=resultado["total_exitosos"],
            total_fallidos=resultado["total_fallidos"],
            resultados=resultado["resultados"]
        )
        
    except Exception as e:
        logger.error(f"Error ejecutando conciliación automática para todos los tenants: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error ejecutando conciliación automática: {str(e)}"
        )


@router.get(
    "/conciliacion-detalles/{historial_id}",dependencies=protect("conciliacion:view"),
    response_model=ConciliacionDetalleResponseDTO,
    summary="Obtener detalles de conciliación (requiere API Key)",
    description="Obtiene los detalles completos de una conciliación específica con todos los RFCs procesados"
)
async def obtener_detalles_conciliacion(
    historial_id: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Obtiene detalles completos de una conciliación.
    
    **Retorna:**
    - Información del historial (fecha, tipo, RFCs procesados, coincidencias, duración)
    - Lista completa de RFCs con sus estados
    - Resumen técnico con execution_id, status, processed y matched
    - Datos técnicos con execution_id, tenant_id, start_time, end_time, trigger_source, sat_version, rfc_processed, matched y status
    

    """
    try:
        try:
            historial_uuid = UUID(historial_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="historial_id debe ser un UUID válido"
            )
        
        service = service_factory.create_conciliacion_service()
        resultado = service.obtener_detalles_conciliacion(db, current_tenant.id, historial_uuid)
        
        return ConciliacionDetalleResponseDTO(**resultado)
        
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
    except Exception as e:
        logger.error(f"Error obteniendo detalles de conciliación: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo detalles de conciliación: {str(e)}"
        )


@router.get(
    "/conciliacion-detalles/{historial_id}/descargar-pdf",dependencies=protect("conciliacion:view"),
    summary="Descargar PDF de conciliación (requiere API Key)",
    description="Genera y descarga un PDF con el reporte completo de la conciliación",
    response_class=StreamingResponse
)
async def descargar_pdf_conciliacion(
    historial_id: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Descarga un PDF con el reporte completo de la conciliación.
    
    **Incluye:**
    - Métricas (RFCs procesados, coincidencias, sin coincidencias, duración)
    - Resultados destacados (RFCs con coincidencias)
    - Resumen técnico
    """
    try:
        try:
            historial_uuid = UUID(historial_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="historial_id debe ser un UUID válido"
            )
        reporte_service = ReporteService()
        datos = reporte_service.obtener_datos_reporte(db, current_tenant.id, historial_uuid)
        pdf_buffer = reporte_service.generar_pdf(datos)
        fecha_str = datos["historial"]["fecha_conciliacion"].strftime("%Y%m%d")
        filename = f"conciliacion_{fecha_str}_{historial_id[:8]}.pdf"
        from fastapi import Response
        headers = {
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Type": "application/pdf",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-cache"
        }
        
        pdf_content = pdf_buffer.read()
        pdf_buffer.close()
        
        return Response(
            content=pdf_content,
            media_type="application/pdf",
            headers=headers
        )
        
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
    except Exception as e:
        logger.error(f"Error generando PDF de conciliación: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generando PDF: {str(e)}"
        )


@router.get(
    "/conciliacion-detalles/{historial_id}/descargar-csv",dependencies=protect("conciliacion:view"),
    summary="Descargar CSV de conciliación (requiere API Key)",
    description="Genera y descarga un CSV con el reporte completo de la conciliación",
    response_class=StreamingResponse
)
async def descargar_csv_conciliacion(
    historial_id: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Descarga un CSV con el reporte completo de la conciliación.
    
    **Incluye:**
    - Métricas (RFCs procesados, coincidencias, sin coincidencias, duración)
    - Lista completa de RFCs con sus estados y resultados
    - Resumen técnico
    """
    try:
        try:
            historial_uuid = UUID(historial_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="historial_id debe ser un UUID válido"
            )
        reporte_service = ReporteService()
        datos = reporte_service.obtener_datos_reporte(db, current_tenant.id, historial_uuid)
        csv_buffer = reporte_service.generar_csv(datos)
        fecha_str = datos["historial"]["fecha_conciliacion"].strftime("%Y%m%d")
        filename = f"conciliacion_{fecha_str}_{historial_id[:8]}.csv"

        from fastapi import Response
        headers = {
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Content-Type": "application/octet-stream",
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-cache"
        }
        
        csv_content = csv_buffer.read()
        csv_buffer.close()
        
        return Response(
            content=csv_content,
            media_type="application/octet-stream",
            headers=headers
        )
        
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
    except Exception as e:
        logger.error(f"Error generando CSV de conciliación: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generando CSV: {str(e)}"
        )


@router.get("/historial",dependencies=protect("conciliacion:view"))
async def obtener_historial_conciliaciones(
    pagina: int = Query(1, ge=1, description="Número de página"),
    tipo: str = Query("Todos", description="Tipo de conciliación"),
    fecha: str = Query("Todas", description="Fecha de conciliación (YYYY-MM-DD o 'Todas')"),
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Obtiene el historial de conciliaciones del tenant (paginado + filtros).
    """

    try:
        service = service_factory.create_conciliacion_service()

        filtros = {
            "tipo": tipo,
            "fecha": fecha
        }

        resultado = service.obtener_historial_conciliaciones_paginado(
            session=db,
            tenant_id=current_tenant.id,
            pagina=pagina,
            por_pagina=20,
            filtros=filtros
        )

        return {
            "historial": resultado["historial"],
            "total": resultado["total"],
            "pagina": resultado["pagina"],
            "por_pagina": resultado["por_pagina"],
            "total_paginas": resultado["total_paginas"],
            "conciliaciones_mes": resultado["conciliaciones_mes"],
            "rfcs_mes": resultado["rfcs_mes"],
            "tiempo_promedio_ms": resultado["tiempo_promedio_ms"]
        }

    except Exception as e:
        logger.error(f"Error obteniendo historial de conciliaciones: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo historial: {str(e)}"
        )



@router.get("/ultima-conciliacion")
async def obtener_ultima_conciliacion_power_query(
    current_tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db)
):
    """
    Obtiene la última conciliación en formato para Power Query.
    
    **Formato:**
    - Resultado general con: conciliacion_id, fecha_conciliacion, tipo_conciliacion, version_sat
    - Subrama "rfcs" con array de RFCs: rfc, estado, resultado
    - Compatible con Power Query / Power BI
    
    **Retorna:**
    - Objeto con resultado general y subrama de RFCs
    """
    try:
        service = service_factory.create_conciliacion_service()
        datos = service.obtener_ultima_conciliacion_power_query(db, current_tenant.id)
        
        if not datos:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="No se encontró ninguna conciliación para este tenant"
            )
        
        return datos
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error obteniendo última conciliación para Power Query: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo última conciliación: {str(e)}"
        )


@router.delete("/proveedores/{rfc}",dependencies=protect("proveedores:delete"))
async def eliminar_proveedor(
    rfc: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    
    """
    Elimina un proveedor del tenant por RFC.
    
    **Parámetros:**
    - **rfc**: RFC del proveedor a eliminar (12 o 13 caracteres)
    """
    try:
        rfc = rfc.upper().strip()
        if len(rfc) not in [12, 13]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="RFC inválido. Debe tener 12 o 13 caracteres"
            )
        
        service = service_factory.create_conciliacion_service()
        eliminado = service.eliminar_proveedor(db, current_tenant.id, rfc)
        
        if not eliminado:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Proveedor con RFC {rfc} no encontrado"
            )
        
        return {"message": f"Proveedor {rfc} eliminado correctamente"}
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error eliminando proveedor {rfc}: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error eliminando proveedor: {str(e)}"
        )


@router.get(  
    "/excedentes-disponibles",dependencies=protect("excedentes:view"),
    response_model=ExcedentesDisponiblesResponseDTO,
    summary="Listar RFCs no activos",
    description="Obtiene solo los RFCs no activos, incluyendo si están pagados o no"
)
async def listar_excedentes_disponibles(
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Muestra SOLO los RFCs NO ACTIVOS.
    Mantiene la estructura {rfc, orden, pagado}.
    NO incluye excedentes (no usa límite ni offset).
    """

    try:

        # RFCs pagados (subquery)
        rfcs_pagados_subq = (
            select(func.unnest(OrdenPagoExcedente.rfcs).label("rfc_pagado"))
            .filter(
                OrdenPagoExcedente.tenant_id == current_tenant.id,
                OrdenPagoExcedente.estado == "pagado"
            )
        ).subquery()

        # SOLO NO ACTIVOS (no excedentes)
        query_no_activos = (
            db.query(
                TenantProveedor.rfc,
                func.row_number().over(order_by=TenantProveedor.created_at.asc()).label("orden"),
                func.coalesce(
                    TenantProveedor.rfc.in_(select(rfcs_pagados_subq.c.rfc_pagado)),
                    False
                ).label("pagado"),
            )
            .filter(
                TenantProveedor.tenant_id == current_tenant.id,
                TenantProveedor.activo == False  # <<--- SOLO NO ACTIVOS
            )
            .order_by(TenantProveedor.created_at.asc())
            .all()
        )

        # Mantener estructura EXACTA solicitada
        resultado = [
            {"rfc": rfc, "orden": orden, "pagado": pagado}
            for (rfc, orden, pagado) in query_no_activos
        ]

        precio_unitario = 10.0  
        cantidad = len(resultado)
        monto_total_si_todos_pagan = precio_unitario * cantidad

        return ExcedentesDisponiblesResponseDTO(
            excedentes=resultado,
            precio_unitario=precio_unitario,
            monto_total_si_todos_pagan=monto_total_si_todos_pagan
        )

    except Exception as e:
        logger.error(f"Error listando RFCs no activos: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo RFCs no activos: {str(e)}"
        )


#agregue este 
@router.post(
    "/grupos/crear",dependencies=protect("grupos:create"),
    response_model=CrearGrupoResponseDTO,
    summary="Crear un grupo",
    description="Crea un nuevo grupo para el tenant autenticado"
)
async def crear_grupo(
    request: CrearGrupoRequestDTO,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Crea un nuevo grupo para el tenant autenticado.

    Retorna:
    - grupo_id
    - nombre_grupo
    - mensaje
    """
    try:
        service = service_factory.create_conciliacion_service()
        
        resultado = service.crear_grupo(
            session=db,
            tenant_id=current_tenant.id,
            nombre_grupo=request.nombre_grupo.strip()
        )

        if not resultado:
            raise HTTPException(
                status_code=400,
                detail="No se pudo crear el grupo"
            )

        return CrearGrupoResponseDTO(**resultado)

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error creando grupo: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Error creando grupo: {str(e)}"
        )
#agregue esto nuevo
@router.get(
    "/plan/estado",dependencies=protect("rfc:view"),
    summary="Estado del plan del tenant",
    description="Indica si el tenant ha superado su límite y muestra los excedentes (RFCs inactivos)"
)
async def obtener_estado_plan(
    current_tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db)
):

    # Obtener límite del plan
    tenant_service = service_factory.create_tenant_service()
    usage_stats = tenant_service.get_tenant_usage(db, current_tenant.id)
    limite = usage_stats.get("limite_rfcs", 0)

    # RFCs ACTIVOS (los que cuentan contra el plan)
    activos = db.query(TenantProveedor).filter(
        TenantProveedor.tenant_id == current_tenant.id,
        TenantProveedor.activo == True
    ).count()

    # RFCs INACTIVOS = Excedentes
    excedentes = db.query(TenantProveedor).filter(
        TenantProveedor.tenant_id == current_tenant.id,
        TenantProveedor.activo == False
    ).count()

    # Superado cuando activos > límite
    superado = activos > limite

    return {
        "superado": superado,
        "limite": limite,
        "activos": activos,
        "excedentes": excedentes
    }


@router.post(
    "/crear-orden-excedentes",dependencies=protect("excedentes:create"),
    response_model=CrearOrdenExcedenteResponseDTO,
    summary="Crear orden de pago para RFCs excedentes",
    description="Crea una orden de pago en Stripe para conciliar RFCs específicos"
)
async def crear_orden_excedentes(
    request: CrearOrdenExcedenteRequestDTO,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Crea una orden de pago SOLO para RFCs excedentes (inactivos).
    Los RFCs activos NO son válidos para pago.
    """

    try:
        if not request.rfcs or len(request.rfcs) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Debe seleccionar al menos un RFC"
            )
        rfcs_solicitados = [rfc.upper().strip() for rfc in request.rfcs]
        proveedores_inactivos = db.query(TenantProveedor).filter(
            TenantProveedor.tenant_id == current_tenant.id,
            TenantProveedor.activo == False
        ).all()
        rfcs_excedentes_disponibles = [p.rfc for p in proveedores_inactivos]
        rfcs_invalidos = [rfc for rfc in rfcs_solicitados if rfc not in rfcs_excedentes_disponibles]

        if rfcs_invalidos:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Los siguientes RFCs no están en excedentes (inactivos): {', '.join(rfcs_invalidos)}"
            )
        orden_repo = OrdenPagoRepository()
        rfcs_pagados = orden_repo.obtener_rfcs_pagados(db, current_tenant.id)

        rfcs_ya_pagados = [rfc for rfc in rfcs_solicitados if rfc in rfcs_pagados]

        if rfcs_ya_pagados:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Los siguientes RFCs ya fueron pagados: {', '.join(rfcs_ya_pagados)}"
            )
        stripe_service = StripeService()

        cantidad_rfcs = len(rfcs_solicitados)

        try:
            precio_obj = stripe.Price.retrieve(settings.STRIPE_PRICE_ID)
            precio_unitario = precio_obj.unit_amount / 100
        except Exception as e:
            logger.warning(f"Error obteniendo precio de Stripe, usando default: {e}")
            precio_unitario = 10.00

        monto_total = cantidad_rfcs * precio_unitario
        orden = orden_repo.crear_orden(
            session=db,
            tenant_id=current_tenant.id,
            rfcs=rfcs_solicitados,
            monto_total=monto_total,
            precio_unitario=precio_unitario
        )
        checkout_info = stripe_service.crear_checkout_session(
            orden_id=orden.id,
            cantidad_rfcs=cantidad_rfcs,
            monto_total=monto_total,
            tenant_email=None
        )
        orden_repo.actualizar_stripe_info(
            session=db,
            orden_id=orden.id,
            checkout_session_id=checkout_info['session_id'],
            payment_intent_id=checkout_info.get('payment_intent')
        )

        db.commit()
        return CrearOrdenExcedenteResponseDTO(
            orden_id=str(orden.id),
            cantidad_rfcs=cantidad_rfcs,
            monto_total=float(monto_total),
            precio_unitario=float(precio_unitario),
            stripe_checkout_url=checkout_info["url"],
            expira_at=orden.expira_at.strftime("%Y-%m-%d %H:%M:%S")
        )

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        logger.error(f"Error creando orden de pago: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error creando orden de pago: {str(e)}"
        )

#agregue este nuevo este fue modificado 
@router.get(
    "/orden-excedentes/{orden_id}",dependencies=protect("excedentes:view"),
    response_model=OrdenPagoExcedenteResponseDTO,
    summary="Consultar estado de orden de pago",
    description="Obtiene el estado actual de una orden de pago de excedentes"
)
async def consultar_orden_excedentes(
    orden_id: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    try:
        try:
            orden_uuid = UUID(orden_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="orden_id debe ser un UUID válido"
            )
        
        orden_repo = OrdenPagoRepository()
        orden = orden_repo.obtener_por_id(db, orden_uuid, current_tenant.id)
        
        if not orden:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Orden {orden_id} no encontrada"
            )
        
        ultima_conciliacion = (
            db.query(ConciliacionHistorial.version_sat)
            .filter(ConciliacionHistorial.tenant_id == current_tenant.id)
            .order_by(ConciliacionHistorial.fecha_conciliacion.desc())
            .first()
        )

        version_sat = ultima_conciliacion[0] if ultima_conciliacion else None
        proveedor_service = service_factory.create_sat_service()
        rfcs_enriquecidos = []

        for r in orden.rfcs:
            proveedor = proveedor_service.get_proveedor_by_rfc(db, r)

            estado_sat = proveedor.situacion_contribuyente if proveedor else None

            rfcs_enriquecidos.append({
                "rfc": r,
                "estado_sat": estado_sat,
                "version_sat": version_sat
            })

        return OrdenPagoExcedenteResponseDTO(
            orden_id=str(orden.id),
            estado=orden.estado,
            rfcs=rfcs_enriquecidos,
            cantidad_rfcs=orden.cantidad_rfcs,
            monto_total=float(orden.monto_total),
            precio_unitario=float(orden.precio_unitario),
            conciliado=orden.conciliado,
            conciliacion_id=str(orden.conciliacion_id) if orden.conciliacion_id else None,
            created_at=orden.created_at.strftime("%Y-%m-%d %H:%M:%S"),
            pagado_at=orden.pagado_at.strftime("%Y-%m-%d %H:%M:%S") if orden.pagado_at else None,
            expira_at=orden.expira_at.strftime("%Y-%m-%d %H:%M:%S")
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error consultando orden: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error consultando orden: {str(e)}"
        )

@router.get(
    "/rfcs/dashboard",dependencies=protect("rfc:view"),
    response_model=RFCDashboardResponseDTO,
    summary="Dashboard de RFCs",
    description="Obtiene estadísticas completas y lista detallada de RFCs del tenant (paginado, 20 por página). Por defecto excluye RFCs archivados."
)
async def obtener_dashboard_rfcs(
    pagina: int = Query(1, ge=1, description="Número de página"),
    estado_sat: str = Query("Todos", description="Estado SAT (Todos, Definitivo, Presunto, Sentencia Favorable)"),
    estado_operativo: str = Query("Todos", description="Estado operativo (Todos, Activo, Inactivo)"),
    grupos: Optional[List[str]] = Query(None,description="Nombre o nombres de grupos a filtrar (OR)"),
    incluir_archivados: bool = Query(False, description="Incluir RFCs archivados en los resultados"),
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Obtiene el dashboard completo de RFCs del tenant (paginado + filtros).
    """

    try:
        service = service_factory.create_conciliacion_service()
        # Asegurar que incluir_archivados sea booleano (FastAPI debería hacerlo, pero por seguridad)
        incluir_archivados_bool = bool(incluir_archivados) if incluir_archivados else False
        logger.info(f"[ENDPOINT] recibió incluir_archivados={incluir_archivados} (tipo={type(incluir_archivados)}), convertido a {incluir_archivados_bool}")
        filtros = {
            "estado_sat": estado_sat,
            "estado_operativo": estado_operativo,
            "grupos": grupos,
            "incluir_archivados": incluir_archivados_bool
        }

        resultado = service.obtener_dashboard_rfcs(
            session=db,
            tenant_id=current_tenant.id,
            pagina=pagina,
            por_pagina=20,
            filtros=filtros
        )

        from app.dto.rfc_dto import RFCItemDTO
        rfcs_dto = [RFCItemDTO(**rfc_data) for rfc_data in resultado["rfcs"]]

        return RFCDashboardResponseDTO(
            total_rfcs=resultado["total_rfcs"],
            rfcs_activos=resultado["rfcs_activos"],
            rfcs_inactivos=resultado["rfcs_inactivos"],
            rfcs_con_alerta=resultado["rfcs_con_alerta"],
            fecha_ultima_conciliacion=resultado["fecha_ultima_conciliacion"],
            rfcs=rfcs_dto,
            total=resultado["total"],
            pagina=resultado["pagina"],
            por_pagina=resultado["por_pagina"],
            total_paginas=resultado["total_paginas"]
        )

    except Exception as e:
        logger.error(f"Error obteniendo dashboard de RFCs: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo dashboard de RFCs: {str(e)}"
        )


@router.put(
    "/rfcs/{rfc}/archivar",
    dependencies=protect("rfc:update"),
    response_model=RFCUpdateResponseDTO,
    summary="Archivar RFC",
    description="Archiva un RFC. Los RFCs archivados no se concilian ni cuentan para el plan."
)
async def archivar_rfc(
    rfc: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    try:
        # Normalizar RFC antes de pasarlo al servicio
        rfc_normalizado = rfc.upper().strip() if rfc else None
        if not rfc_normalizado:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="RFC no válido"
            )
        
        service = service_factory.create_conciliacion_service()
        resultado = service.archivar_rfc(
            db, current_tenant.id, rfc_normalizado
        )
        
        if not resultado:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"RFC {rfc_normalizado} no encontrado para este tenant"
            )
        
        return RFCUpdateResponseDTO(
            rfc=resultado["rfc"],
            activo=resultado.get("activo"),
            grupos=[],
            mensaje=resultado["mensaje"]
        )
        
    except HTTPException:
        raise
    except ValueError as ve:
        logger.warning(f"Validación fallida al archivar RFC {rfc}: {ve}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(f"Error archivando RFC {rfc}: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error archivando RFC: {str(e)}"
        )


@router.put(
    "/rfcs/{rfc}/desarchivar",
    dependencies=protect("rfc:update"),
    response_model=RFCUpdateResponseDTO,
    summary="Desarchivar RFC",
    description="Desarchiva un RFC. El RFC volverá a conciliarse y contar para el plan."
)
async def desarchivar_rfc(
    rfc: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    try:
        # Normalizar RFC antes de pasarlo al servicio
        rfc_normalizado = rfc.upper().strip() if rfc else None
        if not rfc_normalizado:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="RFC no válido"
            )
        
        service = service_factory.create_conciliacion_service()
        resultado = service.desarchivar_rfc(
            db, current_tenant.id, rfc_normalizado
        )
        
        if not resultado:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"RFC {rfc_normalizado} no encontrado para este tenant"
            )
        
        return RFCUpdateResponseDTO(
            rfc=resultado["rfc"],
            activo=resultado.get("activo"),
            grupos=[],
            mensaje=resultado["mensaje"]
        )
        
    except HTTPException:
        raise
    except ValueError as ve:
        logger.warning(f"Validación fallida al desarchivar RFC {rfc}: {ve}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(f"Error desarchivando RFC {rfc}: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error desarchivando RFC: {str(e)}"
        )


@router.put(
    "/rfcs/{rfc}/estado",dependencies=protect("rfc:update"),
    response_model=RFCUpdateResponseDTO,
    summary="Activar/Desactivar RFC",
    description="Activa o desactiva un RFC del tenant"
)
async def actualizar_estado_rfc(
    rfc: str,
    request: ActivarRFCRequestDTO,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Activa o desactiva un RFC del tenant.
    
    **Parámetros:**
    - rfc: RFC a actualizar
    - activo: True para activar, False para desactivar
    
    **Retorna:**
    - RFC actualizado
    - Estado operativo actualizado
    - Grupo (si existe)
    - Mensaje de confirmación
    """
    try:
        service = service_factory.create_conciliacion_service()
        resultado = service.actualizar_estado_operativo_rfc(
            db, current_tenant.id, rfc, request.activo
        )
        
        if not resultado:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"RFC {rfc} no encontrado para este tenant"
            )
        
        return RFCUpdateResponseDTO(
            rfc=resultado["rfc"],
            activo=resultado["activo"],
            grupo=resultado["grupo"],
            mensaje=resultado["mensaje"]
        )
        
    except HTTPException:
        raise
    except ValueError as ve:
        logger.warning(f"Validación fallida al actualizar RFC {rfc}: {ve}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(f"Error actualizando estado del RFC {rfc}: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error actualizando estado del RFC: {str(e)}"
        )


# @router.put(
#     "/rfcs/{rfc}/grupo",dependencies=protect("rfc:update"),
#     response_model=RFCUpdateResponseDTO,
#     summary="Asignar RFC a grupos",
#     description="Asigna uno o varios grupos a un RFC"
# )
# async def asignar_grupo_rfc(
#     rfc: str,
#     request: AsignarGrupoRequestDTO,
#     user = Depends(get_current_active_user),
#     db: Session = Depends(get_db)
# ):
#     current_tenant = user.tenant
    
#     try:
#         service = service_factory.create_conciliacion_service()

#         resultado = service.actualizar_grupo_rfc(
#             session=db,
#             tenant_id=current_tenant.id,
#             rfc=rfc,
#             grupos=request.grupos
#         )

#         if not resultado:
#             raise HTTPException(
#                 status_code=status.HTTP_404_NOT_FOUND,
#                 detail=f"RFC {rfc} no encontrado"
#             )

#         return RFCUpdateResponseDTO(
#             rfc=resultado["rfc"],
#             activo=resultado["activo"],
#             grupos=resultado["grupos"],
#             mensaje=resultado["mensaje"]
#         )

#     except HTTPException:
#         raise
#     except Exception as e:
#         logger.error(f"Error asignando grupos al RFC {rfc}: {e}")
#         raise HTTPException(
#             status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
#             detail="Error asignando grupos"
#         )

@router.put(
    "/rfcs/{rfc}/grupo",
    dependencies=protect("rfc:update"),
    response_model=RFCUpdateResponseDTO,
    summary="Asignar RFC a grupos",
    description="Asigna uno o varios grupos a un RFC"
)
async def asignar_grupo_rfc(
    rfc: str,
    request: AsignarGrupoRequestDTO,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant

    try:
        service = service_factory.create_conciliacion_service()

        resultado = service.actualizar_grupo_rfc(
            session=db,
            tenant_id=current_tenant.id,
            rfc=rfc,
            grupos=request.grupos
        )

        if not resultado:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"RFC {rfc} no encontrado"
            )

        return RFCUpdateResponseDTO(
            rfc=resultado["rfc"],
            activo=resultado["activo"],
            grupos=resultado["grupos"],
            mensaje=resultado["mensaje"]
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error asignando grupos al RFC {rfc}: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error asignando grupos"
        )

@router.get(
    "/grupos",dependencies=protect("grupos:view"),
    response_model=GruposListResponseDTO,
    summary="Listar grupos del tenant",
    description="Obtiene todos los nombres de los grupos creados por el tenant"
)
async def listar_grupos(
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Lista todos los nombres de los grupos creados por el tenant.
    
    **Retorna:**
    - Lista de nombres de grupos (solo activos)
    - Total de grupos
    """
    try:
        from app.repositories.grupo_repository import GrupoRepository
        
        grupo_repo = GrupoRepository()
        grupos = grupo_repo.get_by_tenant(db, current_tenant.id)
        
        # Extraer solo los nombres
        nombres_grupos = [grupo.nombre for grupo in grupos]
        
        return GruposListResponseDTO(
            grupos=nombres_grupos,
            total=len(nombres_grupos)
        )
        
    except Exception as e:
        logger.error(f"Error listando grupos: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo grupos: {str(e)}"
        )


@router.get(
    "/correos",dependencies=protect("reporte:view"),
    response_model=CorreosTenantResponseDTO,
    summary="Obtener correos del tenant",
    description="Obtiene la lista de correos electrónicos de los usuarios activos del tenant"
)
async def obtener_correos_tenant(
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Obtiene la lista de correos electrónicos de los usuarios activos del tenant.
    
    **Retorna:**
    - Total de correos encontrados
    - Lista de correos con información del usuario (email, nombre, activo)
    """
    try:
        usuario_repo = UsuarioRepository(db)
        usuarios_activos = usuario_repo.get_active_users(current_tenant.id)
        correos = [
            CorreoItemDTO(
                email=usuario.email,
                nombre_completo=f"{usuario.nombre} {usuario.apellidos or ''}".strip() or usuario.nombre,
                email_verificado=usuario.email_verificado or False,
                activo=usuario.activo
            )
            for usuario in usuarios_activos
            if usuario.email
        ]
        
        return CorreosTenantResponseDTO(
            total_correos=len(correos),
            correos=correos
        )
        
    except Exception as e:
        logger.error(f"Error obteniendo correos del tenant: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error obteniendo correos: {str(e)}"
        )


@router.post(
    "/enviar-reporte",
    dependencies=protect("reporte:create"),
    response_model=EnviarReporteResponseDTO,
    summary="Enviar reporte de conciliación por correo",
    description="Envía el reporte PDF de una conciliación a los correos especificados"
)
async def enviar_reporte_conciliacion(
    request: EnviarReporteRequestDTO,
    user = Depends(get_current_active_user),  # solo permisos
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant

    try:
        from app.models.conciliacion_historial import ConciliacionHistorial
        from app.models.usuario import Usuario

        historial = (
            db.query(ConciliacionHistorial)
            .filter(
                ConciliacionHistorial.id == request.historial_id,
                ConciliacionHistorial.tenant_id == current_tenant.id
            )
            .first()
        )

        if not historial:
            raise HTTPException(
                status_code=404,
                detail="Conciliación no encontrada para este tenant"
            )

        reporte_service = ReporteService()
        resultados = []
        for correo in request.correos:

            usuario_destino = (
                db.query(Usuario)
                .filter(
                    Usuario.email == correo,
                    Usuario.tenant_id == current_tenant.id,
                    Usuario.activo == True
                )
                .first()
            )

            grupo = None
            if usuario_destino and usuario_destino.grupos:
                grupo = usuario_destino.grupos[0].strip().lower()
            if grupo:
                datos_reporte = reporte_service.obtener_datos_reporte(
                    db,
                    current_tenant.id,
                    request.historial_id,
                    grupo=grupo
                )

                if not datos_reporte.get("detalles"):
                    resultados.append(
                        EnviarReporteItemResultadoDTO(
                            email=correo,
                            enviado=False,
                            error=(
                                "Este historial no contiene RFCs del grupo asignado. "
                                "Ejecute una nueva conciliación después de asignar grupos."
                            )
                        )
                    )
                    continue
            else:
                datos_reporte = reporte_service.obtener_datos_reporte(
                    db,
                    current_tenant.id,
                    request.historial_id
                )
            pdf_buffer = reporte_service.generar_pdf(datos_reporte)
            pdf_buffer.seek(0)

            fecha = datos_reporte["historial"]["fecha_conciliacion"]
            fecha_str = fecha.strftime("%Y-%m-%d %H:%M:%S")

            enviado = email_service.enviar_correo_conciliacion(
                destinatarios=[correo],
                tenant_nombre=current_tenant.nombre_comercial,
                tipo_conciliacion=historial.tipo_conciliacion,
                fecha_conciliacion=fecha_str,
                rfcs_procesados=datos_reporte["historial"]["rfcs_procesados"],
                coincidencias=datos_reporte["historial"]["coincidencias"],
                pdf_buffer=pdf_buffer,
                historial_id=str(request.historial_id)
            )

            resultados.append(
                EnviarReporteItemResultadoDTO(
                    email=correo,
                    enviado=enviado,
                    error=None if enviado else "No se pudo enviar"
                )
            )


        exitosos = sum(1 for r in resultados if r.enviado)
        fallidos = len(resultados) - exitosos

        return EnviarReporteResponseDTO(
            historial_id=request.historial_id,
            total_correos=len(resultados),
            exitosos=exitosos,
            fallidos=fallidos,
            resultados=resultados
        )

    except Exception as e:
        logger.error(f"ERROR enviar_reporte_conciliacion: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@router.put(
    "/grupos/editar",dependencies=protect("grupos:update"),
    summary="Editar nombre de un grupo",
    description="Modifica el nombre de un grupo y actualiza la columna grupos[] en tenant_proveedores"
)
async def editar_grupo(
    request: EditarGrupoRequestDTO,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    """
    Edita el nombre de un grupo.

    Cambia:
    - Nombre del grupo en tabla grupos
    - Nombre dentro del array grupos[] en tenant_proveedores

    NO modifica la columna 'grupo'.
    """
    try:
        service = service_factory.create_conciliacion_service()

        resultado = service.editar_grupo(
            session=db,
            tenant_id=current_tenant.id,
            nombre_actual=request.nombre_actual.strip(),
            nombre_nuevo=request.nombre_nuevo.strip()
        )

        if not resultado:
            raise HTTPException(
                status_code=404,
                detail=f"El grupo '{request.nombre_actual}' no existe"
            )

        return {
            "grupo_id": resultado["grupo_id"],
            "nombre_grupo": resultado["nombre_grupo"],
            "mensaje": resultado["mensaje"]
        }

    except HTTPException:
        raise
    except ValueError as ve:
        raise HTTPException(
            status_code=400,
            detail=str(ve)
        )
    except Exception as e:
        db.rollback()
        logger.error(f"Error editando grupo: {e}")
        raise HTTPException(
            status_code=500,
            detail="Error editando grupo"
        )

@router.delete(
    "/grupos/eliminar",dependencies=protect("grupos:delete"),
    summary="Eliminar grupo",
    description="Elimina un grupo del tenant si no tiene RFCs asignados"
)
async def eliminar_grupo(
    request: EliminarGrupoRequestDTO,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    current_tenant = user.tenant
    service = service_factory.create_conciliacion_service()

    try:
        resultado = service.eliminar_grupo(
            session=db,
            tenant_id=current_tenant.id,
            nombre_grupo=request.nombre_grupo
        )

        if not resultado:
            raise HTTPException(
                status_code=404,
                detail="No se pudo eliminar el grupo (no existe)"
            )

        return resultado

    except ValueError as ve:
        raise HTTPException(
            status_code=400,
            detail=str(ve)
        )
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error eliminando grupo: {str(e)}"
        )
@router.get(
    "/conciliacion-detalles/{historial_id}/reporte-por-grupo",dependencies=protect("reporte:create"),
    summary="Descargar reporte de conciliación por grupo",
    description="Genera un reporte PDF o CSV filtrado por grupo de RFCs",
    response_class=StreamingResponse
)
async def descargar_reporte_conciliacion_por_grupo(
    historial_id: str,
    grupo: str = Query(..., description="Nombre del grupo"),
    formato: str = Query("pdf", enum=["pdf", "csv"]),
    current_tenant: Tenant = Depends(get_current_tenant),
    db: Session = Depends(get_db)
):
    try:
        from uuid import UUID

        try:
            historial_uuid = UUID(historial_id)
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail="historial_id debe ser un UUID válido"
            )

        service = service_factory.create_conciliacion_service()
        reporte_service = ReporteService()

        datos = service.obtener_detalles_conciliacion_por_grupo(
            session=db,
            tenant_id=current_tenant.id,
            historial_id=historial_uuid,
            nombre_grupo=grupo
        )

        if formato == "pdf":
            buffer = reporte_service.generar_pdf(datos)
            media_type = "application/pdf"
            filename = f"conciliacion_{grupo}_{historial_id[:8]}.pdf"
        else:
            buffer = reporte_service.generar_csv(datos)
            media_type = "application/octet-stream"
            filename = f"conciliacion_{grupo}_{historial_id[:8]}.csv"

        return StreamingResponse(
            buffer,
            media_type=media_type,
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"',
                "Cache-Control": "no-cache",
                "X-Content-Type-Options": "nosniff"
            }
        )

    except ValueError as ve:
        raise HTTPException(
            status_code=404,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(f"Error generando reporte por grupo: {e}")
        raise HTTPException(
            status_code=500,
            detail="Error generando reporte por grupo"
        )


@router.post(
    "/archivar-rfcs-inactivos",
    summary="Archivar RFCs inactivos automáticamente",
    description="Archiva automáticamente RFCs inactivos que han estado inactivos por más de 90 días. Requiere Internal API Key."
)
async def ejecutar_archivado_automatico(
    _: bool = Depends(verify_internal_api_key),
    db: Session = Depends(get_db)
):
    """
    Ejecuta el job para archivar automáticamente RFCs inactivos después de 90 días.
    
    **Requiere:** Internal API Key en el header `X-Internal-API-Key`
    
    **Lógica:**
    - Busca RFCs con activo=False y archivado=False
    - Usa fecha_baja si existe, sino updated_at como referencia
    - Si han pasado más de 90 días desde la desactivación, los archiva
    
    **Retorna:**
    - Mensaje de confirmación
    - Total de RFCs procesados
    - Total archivados exitosamente
    - Total fallidos
    """
    try:
        logger.info("Iniciando archivado automático de RFCs inactivos (90 días)")
        
        # Ejecutar el job y obtener estadísticas
        stats = archivar_rfcs_inactivos_90_dias()
        
        return {
            "mensaje": "Proceso de archivado automático completado",
            "descripcion": "RFCs inactivos por más de 90 días han sido archivados automáticamente",
            "estadisticas": {
                "total_candidatos": stats.get("total_candidatos", 0),
                "total_cumplen_criterio": stats.get("total_cumplen_criterio", 0),
                "archivados_exitosos": stats.get("archivados_exitosos", 0),
                "archivados_fallidos": stats.get("archivados_fallidos", 0)
            }
        }
        
    except Exception as e:
        logger.error(f"Error ejecutando archivado automático: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error ejecutando archivado automático: {str(e)}"
        )



