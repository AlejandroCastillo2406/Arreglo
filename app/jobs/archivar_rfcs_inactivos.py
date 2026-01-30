"""
Job para archivar automáticamente RFCs inactivos después de 90 días.

Este job se ejecuta periódicamente y archiva RFCs que:
- Están inactivos (activo=False)
- No están archivados (archivado=False)
- Han estado inactivos por más de 90 días
"""
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from loguru import logger

from app.core.database import SessionLocal
from app.models.tenant_proveedor import TenantProveedor
from app.factories.service_factory import service_factory


def archivar_rfcs_inactivos_90_dias():
    """
    Archiva automáticamente RFCs inactivos que han estado inactivos por más de 90 días.
    
    Lógica:
    - Busca RFCs con activo=False y archivado=False
    - Usa fecha_baja si existe, sino updated_at como referencia
    - Si han pasado más de 90 días desde la desactivación, los archiva
    
    Returns:
        dict: Estadísticas del proceso con:
            - total_candidatos: Total de RFCs inactivos no archivados
            - total_cumplen_criterio: RFCs que cumplen el criterio de 90 días
            - archivados_exitosos: RFCs archivados exitosamente
            - archivados_fallidos: RFCs que fallaron al archivar
    """
    db: Session = SessionLocal()
    stats = {
        "total_candidatos": 0,
        "total_cumplen_criterio": 0,
        "archivados_exitosos": 0,
        "archivados_fallidos": 0
    }
    
    try:
        # Calcular fecha límite (90 días atrás)
        fecha_limite = datetime.utcnow() - timedelta(days=90)
        
        logger.info(
            f"[CRON][ARCHIVAR_INACTIVOS] Iniciando archivado automático. "
            f"Fecha límite: {fecha_limite.date()}"
        )
        
        # Buscar RFCs inactivos no archivados
        # Usamos fecha_baja si existe, sino updated_at como referencia
        rfcs_candidatos = (
            db.query(TenantProveedor)
            .filter(
                TenantProveedor.activo == False,
                TenantProveedor.archivado == False
            )
            .all()
        )
        
        stats["total_candidatos"] = len(rfcs_candidatos)
        
        logger.info(
            f"[CRON][ARCHIVAR_INACTIVOS] Encontrados {len(rfcs_candidatos)} RFCs inactivos no archivados"
        )
        
        # Filtrar los que tienen más de 90 días inactivos
        rfcs_a_archivar = []
        for rfc in rfcs_candidatos:
            # Usar fecha_baja si existe, sino updated_at
            fecha_referencia = rfc.fecha_baja or rfc.updated_at
            
            if fecha_referencia and fecha_referencia < fecha_limite:
                rfcs_a_archivar.append(rfc)
        
        stats["total_cumplen_criterio"] = len(rfcs_a_archivar)
        
        logger.info(
            f"[CRON][ARCHIVAR_INACTIVOS] {len(rfcs_a_archivar)} RFCs cumplen criterio de 90 días"
        )
        
        if not rfcs_a_archivar:
            logger.info("[CRON][ARCHIVAR_INACTIVOS] No hay RFCs para archivar")
            return stats
        
        # Archivar cada RFC usando el servicio
        service = service_factory.create_conciliacion_service()
        
        for rfc in rfcs_a_archivar:
            try:
                resultado = service.archivar_rfc(
                    db,
                    rfc.tenant_id,
                    rfc.rfc
                )
                
                if resultado:
                    stats["archivados_exitosos"] += 1
                    logger.info(
                        f"[CRON][ARCHIVAR_INACTIVOS] RFC {rfc.rfc} archivado exitosamente "
                        f"(tenant: {rfc.tenant_id})"
                    )
                else:
                    stats["archivados_fallidos"] += 1
                    logger.warning(
                        f"[CRON][ARCHIVAR_INACTIVOS] No se pudo archivar RFC {rfc.rfc} "
                        f"(tenant: {rfc.tenant_id})"
                    )
                    
            except Exception as e:
                stats["archivados_fallidos"] += 1
                logger.error(
                    f"[CRON][ARCHIVAR_INACTIVOS] Error archivando RFC {rfc.rfc} "
                    f"(tenant: {rfc.tenant_id}): {e}",
                    exc_info=True
                )
                # Continuar con el siguiente RFC aunque falle uno
                continue
        
        logger.info(
            f"[CRON][ARCHIVAR_INACTIVOS] Proceso completado. "
            f"Exitosos: {stats['archivados_exitosos']}, Fallidos: {stats['archivados_fallidos']}"
        )
        
    except Exception as e:
        logger.error(
            f"[CRON][ARCHIVAR_INACTIVOS] Error inesperado en el proceso: {e}",
            exc_info=True
        )
        raise
    finally:
        db.close()
    
    return stats


if __name__ == "__main__":
    archivar_rfcs_inactivos_90_dias()
