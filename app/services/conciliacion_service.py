"""
Servicio de conciliación con inyección de dependencias
"""
from typing import List, Dict, Any, Optional
from uuid import UUID
from datetime import datetime, timedelta, timezone
import time
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, load_only
from loguru import logger
from sqlalchemy import exists, select, func, literal_column
from app.repositories.grupo_repository import GrupoRepository
from app.models.dof_articulo import DOFArticulo 
from app.interfaces.conciliacion_service_interface import IConciliacionService
from app.interfaces.tenant_repository_interface import ITenantRepository
from app.interfaces.proveedor_repository_interface import IProveedorRepository
from app.interfaces.tenant_proveedor_repository_interface import ITenantProveedorRepository
from app.interfaces.conciliacion_historial_repository_interface import IConciliacionHistorialRepository
from app.interfaces.conciliacion_detalle_repository_interface import IConciliacionDetalleRepository
from app.models.tenant_proveedor import TenantProveedor
from app.models.proveedor import Proveedor
from app.models.plan import Plan
from app.models.tenant import Tenant
from app.models.grupo import Grupo
from app.models.conciliacion_historial import ConciliacionHistorial
from app.models.conciliacion_detalle import ConciliacionDetalle
from app.models.dof_contribuyente import DOFContribuyente
from sqlalchemy import desc,or_
from app.core.timezone import get_mexico_time_naive, formatear_fecha_es, MEXICO_TZ
from app.services.email_service import email_service
from app.services.reporte_service import ReporteService
from app.repositories.usuario_repository import UsuarioRepository
from app.models.usuario import Usuario


class ConciliacionService(IConciliacionService):
    """Servicio de conciliación con inyección de dependencias"""
    
    def __init__(
        self,
        tenant_repository: ITenantRepository,
        proveedor_repository: IProveedorRepository,
        tenant_proveedor_repository: ITenantProveedorRepository,
        conciliacion_historial_repository: IConciliacionHistorialRepository,
        conciliacion_detalle_repository: IConciliacionDetalleRepository
    ):
        self.tenant_repository = tenant_repository
        self.proveedor_repository = proveedor_repository
        self.tenant_proveedor_repository = tenant_proveedor_repository
        self.conciliacion_historial_repository = conciliacion_historial_repository
        self.conciliacion_detalle_repository = conciliacion_detalle_repository
    
    def agregar_proveedores_batch(
        self,
        session: Session,
        tenant_id: UUID,
        proveedores: List[Dict[str, Any]],
        limite_rfcs: int
    ) -> List[Dict[str, Any]]:
        """
        Agrega múltiples proveedores al tenant de una vez.
        Soporta campo opcional 'grupos'.
        Si sobrepasa el límite de burst, agrega como INACTIVO.
        """
        try:
            rfcs_norm: List[str] = []
            razon_social_map: Dict[str, str] = {}
            grupos_map: Dict[str, List[str]] = {} 

            for proveedor in proveedores:
                rfc = proveedor.get("rfc", "").upper().strip()
                if len(rfc) in [12, 13]:
                    rfcs_norm.append(rfc)

                    if proveedor.get("razon_social"):
                        razon_social_map[rfc] = proveedor["razon_social"]
                    grupos_map[rfc] = proveedor.get("grupos") or []

            if not rfcs_norm:
                return []

            tenant = self.tenant_repository.get_by_id(session, tenant_id)
            if not tenant:
                raise ValueError(f"Tenant {tenant_id} no encontrado")

            total_activos = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.activo == True
            ).count()

            limite_burst = limite_rfcs + int(limite_rfcs * 0.15)

            relaciones_existentes = self.tenant_proveedor_repository.get_by_tenant_and_rfcs_batch(
                session, tenant_id, rfcs_norm
            )

            proveedores_nuevos_activos: List[Dict[str, Any]] = []
            proveedores_nuevos_inactivos: List[Dict[str, Any]] = []
            resultados: List[Dict[str, Any]] = []

            for rfc in rfcs_norm:
                if rfc in relaciones_existentes:
                    resultados.append({
                        "rfc": rfc,
                        "proveedor_id": str(relaciones_existentes[rfc].id),
                        "error": f"El RFC {rfc} ya existe"
                    })
                else:
                    proveedor_base = {
                        "rfc": rfc,
                        "razon_social": razon_social_map.get(rfc),
                        "grupos": grupos_map.get(rfc, []) 
                    }

                    if total_activos < limite_burst:
                        proveedor_base["activo"] = True
                        proveedores_nuevos_activos.append(proveedor_base)
                        total_activos += 1
                    else:
                        proveedor_base["activo"] = False
                        proveedores_nuevos_inactivos.append(proveedor_base)

            proveedores_nuevos = proveedores_nuevos_activos + proveedores_nuevos_inactivos

            if proveedores_nuevos:
                relaciones_creadas = self.tenant_proveedor_repository.create_relations_batch_with_status(
                    session, tenant_id, proveedores_nuevos
                )

                relaciones_dict = {rel.rfc: rel for rel in relaciones_creadas}

                for proveedor in proveedores_nuevos:
                    rfc = proveedor["rfc"]
                    relacion = relaciones_dict.get(rfc)

                    if relacion:
                        error_msg = None
                        if not proveedor.get("activo", True):
                            error_msg = "RFC agregado como INACTIVO (límite de burst alcanzado)"

                        resultados.append({
                            "rfc": rfc,
                            "proveedor_id": str(relacion.id),
                            "error": error_msg
                        })
                    else:
                        resultados.append({
                            "rfc": rfc,
                            "proveedor_id": "",
                            "error": "Error creando relación"
                        })

            resultados_dict = {r["rfc"]: r for r in resultados}
            resultados_ordenados = [
                resultados_dict.get(rfc, {
                    "rfc": rfc,
                    "proveedor_id": "",
                    "error": "RFC no procesado"
                })
                for rfc in rfcs_norm
            ]

            return resultados_ordenados

        except Exception as e:
            logger.error(f"Error agregando proveedores batch para tenant {tenant_id}: {e}")
            raise

    
    def agregar_proveedores_batch_con_datos(
        self,
        session: Session,
        tenant_id: UUID,
        datos: List[Dict[str, Any]],
        limite_rfcs: int
    ) -> List[Dict[str, Any]]:
        """
        Agrega múltiples proveedores con datos completos desde archivo
        Soporta columna opcional 'grupos'
        Si sobrepasa el límite de burst, agrega como INACTIVO
        """
        try:
            tenant = self.tenant_repository.get_by_id(session, tenant_id)
            if not tenant:
                raise ValueError(f"Tenant {tenant_id} no encontrado")

            total_activos = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.activo == True
            ).count()

            limite_burst = limite_rfcs + int(limite_rfcs * 0.15)

            rfcs = [dato["rfc"] for dato in datos]

            relaciones_existentes = self.tenant_proveedor_repository.get_by_tenant_and_rfcs_batch(
                session, tenant_id, rfcs
            )

            resultados: List[Dict[str, Any]] = []
            rfcs_a_crear: List[Dict[str, Any]] = []

            for dato in datos:
                rfc = dato["rfc"]
                grupos = dato.get("grupos") or []

                if rfc in relaciones_existentes:
                    relacion = relaciones_existentes[rfc]

                    if dato.get("razon_social"):
                        relacion.razon_social = dato["razon_social"]
                    if dato.get("fecha_inicio"):
                        relacion.fecha_inicio = dato["fecha_inicio"]
                    if dato.get("fecha_baja"):
                        relacion.fecha_baja = dato["fecha_baja"]
                    if grupos:
                        relacion.grupos = list(
                            set((relacion.grupos or []) + grupos)
                        )

                    resultados.append({
                        "rfc": rfc,
                        "proveedor_id": str(relacion.id),
                        "error": f"El RFC {rfc} ya existe"
                    })

                else:
                    if total_activos < limite_burst:
                        dato["activo"] = True
                        total_activos += 1
                    else:
                        dato["activo"] = False

                    rfcs_a_crear.append(dato)

            if rfcs_a_crear:
                for dato in rfcs_a_crear:
                    try:
                        grupos = dato.get("grupos") or []

                        nueva_relacion = TenantProveedor(
                            tenant_id=tenant_id,
                            rfc=dato["rfc"],
                            razon_social=dato.get("razon_social"),
                            fecha_inicio=dato.get("fecha_inicio"),
                            fecha_baja=dato.get("fecha_baja"),
                            activo=dato.get("activo", True),
                            grupos=grupos,       
                            grupo_id=None         
                        )

                        session.add(nueva_relacion)
                        session.flush() 

                        error_msg = None
                        if not dato.get("activo", True):
                            error_msg = "RFC agregado como INACTIVO (límite de burst alcanzado)"

                        resultados.append({
                            "rfc": dato["rfc"],
                            "proveedor_id": str(nueva_relacion.id),
                            "error": error_msg
                        })

                    except Exception as e:
                        logger.error(f"Error creando relación para RFC {dato['rfc']}: {e}")
                        resultados.append({
                            "rfc": dato["rfc"],
                            "proveedor_id": "",
                            "error": f"Error creando relación: {str(e)}"
                        })

            session.commit()
            return resultados

        except Exception as e:
            logger.error(f"Error agregando proveedores con datos para tenant {tenant_id}: {e}")
            session.rollback()
            raise

    
    def realizar_conciliacion(self, session: Session, tenant_id: UUID, tipo_conciliacion: str = "Manual") -> Dict[str, Any]:
        """
        Realiza la conciliación de todos los proveedores del tenant
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            tipo_conciliacion: Tipo de conciliación ("Automatica" o "Manual")
            
        Returns:
            Diccionario con estadísticas de la conciliación
        """
        try:
            
            
            start_time = time.time()
            timings = {}
            step_start = time.time()
            tenant = session.query(Tenant).options(
                joinedload(Tenant.plan).load_only(Plan.limite_proveedores)
            ).filter(Tenant.id == tenant_id).first()
            
            if not tenant:
                raise ValueError(f"Tenant {tenant_id} no encontrado")
            
            limite_rfcs = tenant.plan.limite_proveedores if tenant.plan else 0
            timings['get_tenant_and_plan'] = round((time.time() - step_start) * 1000, 2)
            step_start = time.time()
            resultados = session.query(
                TenantProveedor.rfc,
                Proveedor.situacion_contribuyente
            ).outerjoin(
                Proveedor, TenantProveedor.rfc == Proveedor.rfc
            ).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.activo == True,
                TenantProveedor.archivado == False,
            ).order_by(
                TenantProveedor.created_at.asc()
            ).limit(limite_rfcs).all()
            
            total_proveedores = len(resultados)
            sat_dict = {}
            rfcs_tenant = []
            for rfc, situacion in resultados:
                rfcs_tenant.append(rfc)
                sat_dict[rfc] = situacion if situacion else "No encontrado"
            
            timings['query_rfcs_and_sat'] = round((time.time() - step_start) * 1000, 2)
            step_start = time.time()
            version_sat = self._obtener_version_sat(session)
            timings['get_version_sat'] = round((time.time() - step_start) * 1000, 2)
            step_start = time.time()
            fecha_conciliacion = get_mexico_time_naive()
            detalles_dict = []  
            proveedores_encontrados = 0
            for rfc in rfcs_tenant:
                estado = sat_dict.get(rfc, "No encontrado")
                if estado != "No encontrado":
                    proveedores_encontrados += 1
                detalles_dict.append({
                    "rfc": rfc,
                    "estado": estado
                })
            
            proveedores_no_encontrados = total_proveedores - proveedores_encontrados
            porcentaje_exito = (proveedores_encontrados / total_proveedores * 100) if total_proveedores > 0 else 0
            timings['process_matches'] = round((time.time() - step_start) * 1000, 2)
            step_start = time.time()
            historial = ConciliacionHistorial(
                tenant_id=tenant_id,
                tipo_conciliacion=tipo_conciliacion,
                version_sat=version_sat,
                rfcs_procesados=total_proveedores,
                coincidencias=proveedores_encontrados,
                estado="completado",
                fecha_conciliacion=fecha_conciliacion,
                duracion_ms=0
            )
            session.add(historial)
            session.flush()
            
            historial_id = historial.id
            for detalle in detalles_dict:
                detalle["conciliacion_id"] = historial_id
            
            timings['create_historial'] = round((time.time() - step_start) * 1000, 2)
            step_start = time.time()
            if detalles_dict:
                session.bulk_insert_mappings(ConciliacionDetalle, detalles_dict)
                session.flush()
            timings['create_detalles'] = round((time.time() - step_start) * 1000, 2)
            
            # Calcular tiempo total
            total_time = time.time() - start_time
            timings['total'] = round(total_time * 1000, 2)
            
            logger.info(f"Conciliación completada para historial {historial.id} | Timings: {timings}")

            try:
                historial.duracion_ms = int(round(total_time * 1000.0))
            except Exception:
                pass

            return {
                "fecha_conciliacion": fecha_conciliacion.strftime("%Y-%m-%d %H:%M:%S"),
                "tipo_conciliacion": tipo_conciliacion,
                "version_sat": version_sat,
                "rfcs_procesados": total_proveedores,
                "coincidencias": proveedores_encontrados,
                "estado": "completado",
                "total_proveedores": total_proveedores,
                "proveedores_encontrados": proveedores_encontrados,
                "proveedores_no_encontrados": proveedores_no_encontrados,
                "porcentaje_exito": round(porcentaje_exito, 2),
                "historial_id": str(historial.id)
            }
            
        except Exception as e:
            logger.error(f"Error realizando conciliación para tenant {tenant_id}: {e}")
            raise

    def realizar_conciliacion_dof_proveedores(self, session: Session, tenant_id: UUID, tipo_conciliacion: str = "Federal diaria") -> Dict[str, Any]:
        """
        Realiza la conciliación de todos los proveedores del tenant
        SOLO CONSULTA DOF:
        - Si el RFC está en DOF, se registra su estado y fecha DOF
        - Si NO está en DOF, se marca como "No encontrado"
        """

        try:
            start_time = time.time()
            timings = {}
            step_start = time.time()
            tenant = session.query(Tenant).options(
                joinedload(Tenant.plan).load_only(Plan.limite_proveedores)
            ).filter(Tenant.id == tenant_id).first()

            if not tenant:
                raise ValueError(f"Tenant {tenant_id} no encontrado")

            limite_rfcs = tenant.plan.limite_proveedores if tenant.plan else 0
            timings['get_tenant_and_plan'] = round((time.time() - step_start) * 1000, 2)

            step_start = time.time()
            rfcs_tenant = session.query(
                TenantProveedor.rfc
            ).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.activo == True,
                TenantProveedor.archivado == False,
            ).order_by(
                TenantProveedor.created_at.asc()
            ).limit(limite_rfcs).all()

            rfcs_list = [rfc[0] for rfc in rfcs_tenant]
            total_proveedores = len(rfcs_list)

            if total_proveedores == 0:
                raise ValueError("No hay proveedores para conciliar")

            timings['query_rfcs_tenant'] = round((time.time() - step_start) * 1000, 2)
            step_start = time.time()

            dof_results = session.query(
                DOFContribuyente.rfc,
                DOFContribuyente.situacion_contribuyente,
                DOFArticulo.fecha_publicacion
            ).join(
                DOFArticulo, DOFArticulo.id == DOFContribuyente.dof_articulo_id
            ).filter(
                or_(
                    DOFContribuyente.rfc.in_(rfcs_list),
                    func.substr(DOFContribuyente.rfc, 1, 10).in_(
                        [rfc[:10] for rfc in rfcs_list]
                    )
                )
            ).all()
            dof_dict = {
                rfc: {
                    "situacion": situacion,
                    "fecha_publicacion": fecha_pub
                }
                for rfc, situacion, fecha_pub in dof_results
            }

            rfcs_en_dof = set(dof_dict.keys())
            timings['query_dof'] = round((time.time() - step_start) * 1000, 2)

            logger.info(f"RFCs encontrados en DOF: {len(rfcs_en_dof)}, RFCs no en DOF: {total_proveedores - len(rfcs_en_dof)}")
            step_start = time.time()
            fecha_conciliacion = get_mexico_time_naive()
            detalles_dict = []

            proveedores_encontrados = len(rfcs_en_dof)
            proveedores_no_encontrados = total_proveedores - proveedores_encontrados
            proveedores_en_dof = proveedores_encontrados
            fecha_dof_global = session.query(func.max(DOFArticulo.fecha_publicacion)).scalar()

            if fecha_dof_global:
                version_dof = fecha_dof_global.strftime("%Y-%m-%d")
            else:
                version_dof = "---"
            for rfc in rfcs_list:
                if rfc in dof_dict:
                    estado = dof_dict[rfc]["situacion"]
                else:
                    estado = "No encontrado"

                detalles_dict.append({
                    "rfc": rfc,
                    "estado": estado
                })

            porcentaje_exito = (proveedores_encontrados / total_proveedores * 100) if total_proveedores > 0 else 0
            timings['process_matches'] = round((time.time() - step_start) * 1000, 2)

            step_start = time.time()
            historial = ConciliacionHistorial(
                tenant_id=tenant_id,
                tipo_conciliacion=tipo_conciliacion,
                version_sat=version_dof,
                rfcs_procesados=total_proveedores,
                coincidencias=proveedores_encontrados,
                estado="completado",
                fecha_conciliacion=fecha_conciliacion,
                duracion_ms=0
            )

            session.add(historial)
            session.flush()

            historial_id = historial.id
            for detalle in detalles_dict:
                detalle["conciliacion_id"] = historial_id

            timings['create_historial'] = round((time.time() - step_start) * 1000, 2)
            step_start = time.time()
            if detalles_dict:
                session.bulk_insert_mappings(ConciliacionDetalle, detalles_dict)
                session.flush()
            timings['create_detalles'] = round((time.time() - step_start) * 1000, 2)

            total_time = time.time() - start_time
            timings['total'] = round(total_time * 1000, 2)

            logger.info(f"Conciliación SOLO DOF completada para historial {historial.id} | Timings: {timings}")

            historial.duracion_ms = int(round(total_time * 1000.0))

            return {
                "fecha_conciliacion": fecha_conciliacion.strftime("%Y-%m-%d %H:%M:%S"),
                "tipo_conciliacion": tipo_conciliacion,
                "version_sat": version_dof, 
                "rfcs_procesados": total_proveedores,
                "coincidencias": proveedores_encontrados,
                "estado": "completado",
                "total_proveedores": total_proveedores,
                "proveedores_encontrados": proveedores_encontrados,
                "proveedores_no_encontrados": proveedores_no_encontrados,
                "proveedores_en_dof": proveedores_en_dof,
                "porcentaje_exito": round(porcentaje_exito, 2),
                "historial_id": str(historial.id)
            }

        except Exception as e:
            logger.error(f"Error realizando conciliación SOLO DOF para tenant {tenant_id}: {e}")
            raise

    def _obtener_version_sat(self, session: Session) -> str:
        """
        Obtiene la versión del SAT consultando directamente la fecha_lista 
        
        Args:
            session: Sesión de base de datos
            
        Returns:
            Versión del SAT en formato string
        """
        try:
            fecha = session.query(Proveedor.fecha_lista).limit(1).scalar()
            
            if fecha:
                return fecha.strftime("%Y-%m-%d")
            else:
                return "No disponible"
                
        except Exception as e:
            logger.warning(f"Error obteniendo versión del SAT: {e}")
            return "No disponible"
    
    def obtener_historial_conciliaciones_paginado(
        self,
        session: Session,
        tenant_id: UUID,
        pagina: int = 1,
        por_pagina: int = 10,
        filtros: Dict[str, Any] = None
    ) -> Dict[str, Any]:

        try:
            filtros = filtros or {}
            offset = (pagina - 1) * por_pagina
            fecha_actual = get_mexico_time_naive()
            inicio_mes = fecha_actual.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

            base_query = session.query(
                ConciliacionHistorial.id,
                ConciliacionHistorial.fecha_conciliacion,
                ConciliacionHistorial.tipo_conciliacion,
                ConciliacionHistorial.version_sat,
                ConciliacionHistorial.rfcs_procesados,
                ConciliacionHistorial.coincidencias,
                ConciliacionHistorial.estado
            ).filter(
                ConciliacionHistorial.tenant_id == tenant_id
            )
            tipo = filtros.get("tipo")
            if tipo and tipo != "Todos":
                base_query = base_query.filter(
                    ConciliacionHistorial.tipo_conciliacion == tipo
                )
            fecha = filtros.get("fecha")
            if fecha and fecha != "Todas":
                base_query = base_query.filter(
                    ConciliacionHistorial.version_sat.like(f"{fecha}%")
                )
            total_registros = base_query.count()
            historial_records = base_query.order_by(
                ConciliacionHistorial.fecha_conciliacion.desc()
            ).offset(offset).limit(por_pagina).all()
            historial = []
            for row in historial_records:
                if hasattr(row[1], "strftime"):
                    fecha_str = row[1].strftime("%Y-%m-%d %H:%M:%S")
                else:
                    fecha_str = str(row[1])

                historial.append({
                    "id": str(row[0]),
                    "fecha_conciliacion": fecha_str,
                    "tipo_conciliacion": row[2],
                    "version_sat": row[3] or "No disponible",
                    "rfcs_procesados": row[4],
                    "coincidencias": row[5],
                    "estado": row[6]
                })

            total_paginas = (total_registros + por_pagina - 1) // por_pagina
            metricas_mes = session.query(
                func.count(ConciliacionHistorial.id),
                func.coalesce(func.sum(ConciliacionHistorial.rfcs_procesados), 0),
                func.coalesce(func.avg(ConciliacionHistorial.duracion_ms), 0.0)
            ).filter(
                ConciliacionHistorial.tenant_id == tenant_id,
                ConciliacionHistorial.fecha_conciliacion >= inicio_mes,
                ConciliacionHistorial.duracion_ms > 0
            ).one()

            conciliaciones_mes = int(metricas_mes[0]) if metricas_mes[0] else 0
            rfcs_mes = int(metricas_mes[1]) if metricas_mes[1] else 0
            tiempo_promedio_ms = float(round(metricas_mes[2], 2)) if metricas_mes[2] else 0.0

            return {
                "historial": historial,
                "total": total_registros,
                "pagina": pagina,
                "por_pagina": por_pagina,
                "total_paginas": total_paginas,
                "conciliaciones_mes": conciliaciones_mes,
                "rfcs_mes": rfcs_mes,
                "tiempo_promedio_ms": tiempo_promedio_ms
            }

        except Exception as e:
            logger.error(f"Error obteniendo historial paginado para tenant {tenant_id}: {e}")
            raise

    def eliminar_proveedor(self, session: Session, tenant_id: UUID, rfc: str) -> bool:
        """
        Elimina un proveedor del tenant
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfc: RFC del proveedor a eliminar
            
        Returns:
            True si se eliminó correctamente
        """
        try:
            tenant = self.tenant_repository.get_by_id(session, tenant_id)
            if not tenant:
                raise ValueError(f"Tenant {tenant_id} no encontrado")
            eliminado = self.tenant_proveedor_repository.delete_by_tenant_and_rfc(session, tenant_id, rfc)
            
            if eliminado:
                logger.info(f"Proveedor {rfc} eliminado del tenant {tenant_id}")
            else:
                logger.warning(f"Proveedor {rfc} no encontrado en tenant {tenant_id}")
            
            return eliminado
            
        except Exception as e:
            logger.error(f"Error eliminando proveedor {rfc} del tenant {tenant_id}: {e}")
            raise
    
    def listar_proveedores_paginado(
        self,
        session: Session,
        tenant_id: UUID,
        pagina: Optional[int] = None,
        por_pagina: Optional[int] = None,
        grupo_nombre: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Lista los proveedores del tenant
        - Con paginación si pagina y por_pagina vienen definidos
        - Sin paginación si ambos vienen como None
        - Filtro opcional por uno o varios grupos usando SOLO el ARRAY `grupos`
        """
        try:
            grupo_list: List[str] = []
            if grupo_nombre:
                grupo_list = [
                    g.strip().lower()
                    for g in grupo_nombre.split(",")
                    if g.strip()
                ]
            total_query = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.activo.is_(True)
            )

            if grupo_list:
                total_query = total_query.filter(
                    exists(
                        select(1)
                        .select_from(
                            func.unnest(TenantProveedor.grupos).alias("g")
                        )
                        .where(
                            func.lower(literal_column("g")).in_(grupo_list)
                        )
                    )
                )

            total = total_query.count()
            # Query con información de SAT y DOF
            from app.models.dof_contribuyente import DOFContribuyente
            from app.models.dof_articulo import DOFArticulo
            
            proveedores_query = (
                session.query(
                    TenantProveedor,
                    Proveedor,
                    DOFContribuyente,
                    DOFArticulo
                )
                .outerjoin(
                    Proveedor,
                    TenantProveedor.rfc == Proveedor.rfc
                )
                .outerjoin(
                    DOFContribuyente,
                    TenantProveedor.rfc == DOFContribuyente.rfc
                )
                .outerjoin(
                    DOFArticulo,
                    DOFArticulo.id == DOFContribuyente.dof_articulo_id
                )
                .filter(
                    TenantProveedor.tenant_id == tenant_id,
                    TenantProveedor.activo.is_(True)
                )
            )

            if grupo_list:
                proveedores_query = proveedores_query.filter(
                    exists(
                        select(1)
                        .select_from(
                            func.unnest(TenantProveedor.grupos).alias("g")
                        )
                        .where(
                            func.lower(literal_column("g")).in_(grupo_list)
                        )
                    )
                )
            if pagina is not None and por_pagina is not None:
                offset = (pagina - 1) * por_pagina
                proveedores = (
                    proveedores_query
                    .offset(offset)
                    .limit(por_pagina)
                    .all()
                )
                total_paginas = (total + por_pagina - 1) // por_pagina
            else:
                proveedores = proveedores_query.all()
                total_paginas = None
            version_sat = session.query(
                func.max(Proveedor.fecha_lista)
            ).scalar()
            proveedores_data = []
            for tenant_proveedor, proveedor, dof_contribuyente, dof_articulo in proveedores:
                # Determinar qué estado mostrar: priorizar DOF si es más reciente o igual
                # DOF tiene prioridad sobre SAT cuando es igual o más reciente
                estado_dof = dof_contribuyente.situacion_contribuyente if dof_contribuyente else None
                fecha_dof = dof_articulo.fecha_publicacion if dof_articulo else None
                estado_sat = proveedor.situacion_contribuyente if proveedor else None
                fecha_sat = proveedor.fecha_lista if proveedor else None
                
                estado_final = None
                fuente_final = None
                
                if estado_dof and fecha_dof:
                    if not fecha_sat or fecha_dof >= fecha_sat:
                        # DOF es más reciente o igual, o SAT no existe - priorizar DOF
                        estado_final = estado_dof
                        fuente_final = "DOF"
                    elif fecha_sat and fecha_sat > fecha_dof:
                        # SAT es estrictamente más reciente que DOF
                        estado_final = estado_sat
                        fuente_final = "SAT"
                elif estado_sat:
                    # Solo hay SAT (no hay DOF)
                    estado_final = estado_sat
                    fuente_final = "SAT"
                else:
                    # No hay información
                    estado_final = "No listado"
                    fuente_final = None
                
                proveedores_data.append({
                    "rfc": tenant_proveedor.rfc,
                    "estatus": estado_final,  # Estado final (prioriza DOF si es más reciente)
                    "estado_sat": estado_sat,  # Mantener para compatibilidad
                    "estado_dof": estado_dof,  # Estado del DOF
                    "fuente_final": fuente_final,  # "DOF" o "SAT"
                    "fecha_agregado": formatear_fecha_es(
                        tenant_proveedor.created_at
                    ),
                    "fecha_sat": (
                        formatear_fecha_es(
                            proveedor.fecha_lista
                            if proveedor and proveedor.fecha_lista
                            else version_sat
                        )
                        if version_sat
                        else None
                    ),
                    "fecha_dof": (
                        formatear_fecha_es(dof_articulo.fecha_publicacion)
                        if dof_articulo and dof_articulo.fecha_publicacion
                        else None
                    ),
                    "grupos": tenant_proveedor.grupos or []
                })

            return {
                "proveedores": proveedores_data,
                "total": total,
                "pagina": pagina,
                "por_pagina": por_pagina,
                "total_paginas": total_paginas,
                "version_sat": version_sat
            }

        except Exception as e:
            logger.error(
                f"Error listando proveedores del tenant {tenant_id}: {e}"
            )
            return {
                "proveedores": [],
                "total": 0,
                "pagina": pagina,
                "por_pagina": por_pagina,
                "total_paginas": None,
                "version_sat": None
            }

        
    def get_tenant_stats_within_limit(self, session: Session, tenant_id: UUID, limite_rfcs: int) -> Dict[str, Any]:
        """
        Obtiene estadísticas del tenant: total real de RFCs activos + alertas solo dentro del límite
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            limite_rfcs: Límite de RFCs del plan
            
        Returns:
            Diccionario con estadísticas
        """
        try:
            # Excluir RFCs archivados: no cuentan para el plan ni para alertas
            todos_proveedores = session.query(
                TenantProveedor, Proveedor
            ).outerjoin(
                Proveedor, TenantProveedor.rfc == Proveedor.rfc
            ).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.archivado == False,
            ).order_by(
                TenantProveedor.created_at.asc()
            ).all()
            total_rfcs_reales = len(todos_proveedores)
            proveedores_dentro_limite = todos_proveedores[:limite_rfcs]
            alertas = 0
            for tenant_proveedor, proveedor in proveedores_dentro_limite:
                if proveedor and proveedor.situacion_contribuyente == "Definitivo":
                    alertas += 1
            
            return {
                "total_rfcs": total_rfcs_reales, 
                "alertas": alertas,              
                "proveedores_dentro_limite": proveedores_dentro_limite
            }
            
        except Exception as e:
            logger.error(f"Error obteniendo estadísticas dentro del límite del tenant {tenant_id}: {e}")
            return {
                "total_rfcs": 0,
                "alertas": 0,
                "proveedores_dentro_limite": []
            }
    
    def obtener_ultima_conciliacion_power_query(self, session: Session, tenant_id: UUID) -> Dict[str, Any]:
        """
        Obtiene la última conciliación en formato para Power Query 
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            
        Returns:
            Diccionario con resultado general y subrama de RFCs
        """
        try:
            historial = session.query(
                ConciliacionHistorial.id,
                ConciliacionHistorial.fecha_conciliacion,
                ConciliacionHistorial.tipo_conciliacion,
                ConciliacionHistorial.version_sat
            ).filter(
                ConciliacionHistorial.tenant_id == tenant_id
            ).order_by(
                desc(ConciliacionHistorial.fecha_conciliacion)
            ).first()
            
            if not historial:
                return {}
            
            historial_id, fecha_conciliacion, tipo_conciliacion, version_sat = historial
            fecha_str = fecha_conciliacion.strftime("%Y-%m-%d %H:%M:%S") if fecha_conciliacion else ""
            version_sat = version_sat or "No disponible"
            detalles = session.query(
                ConciliacionDetalle.rfc,
                ConciliacionDetalle.estado
            ).filter(
                ConciliacionDetalle.conciliacion_id == historial_id
            ).all()
            rfcs = []
            for rfc, estado in detalles:
                if estado == "No encontrado":
                    resultado = "Sin coincidencia"
                elif estado and ("desvirtuado" in estado.lower() or "sentencia" in estado.lower()):
                    resultado = "Regularizado"
                else:
                    resultado = "Coincidencia"
                
                rfcs.append({
                    "rfc": rfc,
                    "estado": estado,
                    "resultado": resultado
                })
            return {
                "conciliacion_id": str(historial_id),
                "fecha_conciliacion": fecha_str,
                "tipo_conciliacion": tipo_conciliacion,
                "version_sat": version_sat,
                "rfcs": rfcs
            }
            
        except Exception as e:
            logger.error(f"Error obteniendo última conciliación para Power Query del tenant {tenant_id}: {e}")
            raise
    
    def obtener_detalles_conciliacion(self, session: Session, tenant_id: UUID, historial_id: UUID) -> Dict[str, Any]:
        """
        Obtiene detalles completos de una conciliación 
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant (para validar ownership)
            historial_id: ID del historial de conciliación
            
        Returns:
            Diccionario con historial, detalles y resumen técnico
        """
        try:
            historial = session.query(ConciliacionHistorial).filter(
                ConciliacionHistorial.id == historial_id,
                ConciliacionHistorial.tenant_id == tenant_id
            ).first()
            
            if not historial:
                raise ValueError(f"Conciliación {historial_id} no encontrada para tenant {tenant_id}")
            detalles = session.query(ConciliacionDetalle).filter(
                ConciliacionDetalle.conciliacion_id == historial_id
            ).all()
            rfcs_list = []
            for detalle in detalles:
                if detalle.estado == "No encontrado":
                    resultado = "Sin coincidencia"
                elif "desvirtuado" in detalle.estado.lower() or "sentencia" in detalle.estado.lower():
                    resultado = "Regularizado"
                else:
                    resultado = "Coincidencia"
                
                rfcs_list.append({
                    "rfc": detalle.rfc,
                    "estado": detalle.estado,
                    "resultado": resultado
                })
            sin_coincidencias = historial.rfcs_procesados - historial.coincidencias
            start_time = historial.fecha_conciliacion
            end_time = start_time + timedelta(milliseconds=historial.duracion_ms)
            trigger_source = "manual" if historial.tipo_conciliacion == "Manual" else "automatic"
            if start_time:
                if start_time.tzinfo is None:
                 
                    start_time_mexico = start_time.replace(tzinfo=MEXICO_TZ)
                    start_time_str = start_time_mexico.strftime("%Y-%m-%dT%H:%M:%S%z")
                    if len(start_time_str) == 25:
                        start_time_str = start_time_str[:-2] + ":" + start_time_str[-2:]
                else:
                    start_time_mexico = start_time.astimezone(MEXICO_TZ)
                    start_time_str = start_time_mexico.strftime("%Y-%m-%dT%H:%M:%S%z")
                    if len(start_time_str) == 25:
                        start_time_str = start_time_str[:-2] + ":" + start_time_str[-2:]
            else:
                start_time_str = ""
                
            if end_time:
                if end_time.tzinfo is None:
                    # Fecha naive, asumir hora de México y formatear
                    end_time_mexico = end_time.replace(tzinfo=MEXICO_TZ)
                    end_time_str = end_time_mexico.strftime("%Y-%m-%dT%H:%M:%S%z")
                    # Formatear offset como -06:00 en lugar de -0600
                    if len(end_time_str) == 25:
                        end_time_str = end_time_str[:-2] + ":" + end_time_str[-2:]
                else:
                    # Fecha con timezone, convertir a hora de México
                    end_time_mexico = end_time.astimezone(MEXICO_TZ)
                    end_time_str = end_time_mexico.strftime("%Y-%m-%dT%H:%M:%S%z")
                    if len(end_time_str) == 25:
                        end_time_str = end_time_str[:-2] + ":" + end_time_str[-2:]
            else:
                end_time_str = ""
            
            # Obtener sat_version o usar "No disponible"
            sat_version = historial.version_sat if historial.version_sat else "No disponible"
            
            return {
                "rfcs_procesados": historial.rfcs_procesados,
                "coincidencias": historial.coincidencias,
                "sin_coincidencias": sin_coincidencias,
                "duracion_ms": historial.duracion_ms,
                "rfcs": rfcs_list,
                "resumen_tecnico": {
                    "execution_id": str(historial.id),
                    "status": historial.estado,
                    "processed": historial.rfcs_procesados,
                    "matched": historial.coincidencias
                },
                "datos_tecnicos": {
                    "execution_id": str(historial.id),
                    "tenant_id": str(historial.tenant_id),
                    "start_time": start_time_str,
                    "end_time": end_time_str,
                    "trigger_source": trigger_source,
                    "sat_version": sat_version,
                    "rfc_processed": historial.rfcs_procesados,
                    "matched": historial.coincidencias,
                    "status": historial.estado
                }
            }
            
        except ValueError as e:
            logger.warning(f"Conciliación no encontrada: {e}")
            raise
        except Exception as e:
            logger.error(f"Error obteniendo detalles de conciliación {historial_id}: {e}")
            raise

    def conciliar_rfcs_especificos(self, session: Session, tenant_id: UUID, rfcs: List[str], tipo_conciliacion: str = "Excedentes - Pago") -> UUID:
        """
        Crea una conciliación para una lista específica de RFCs (usado para excedentes pagados)
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfcs: Lista de RFCs a conciliar
            tipo_conciliacion: Tipo de conciliación (default: "Excedentes - Pago")
            
        Returns:
            UUID del historial de conciliación creado
        """
        try:
            start_time = time.time()
            rfcs_norm = sorted(set(rfc.upper().strip() for rfc in rfcs))
            
            if not rfcs_norm:
                raise ValueError("La lista de RFCs no puede estar vacía")
            proveedores_sat = session.query(Proveedor).options(
                load_only(Proveedor.rfc, Proveedor.situacion_contribuyente)
            ).filter(Proveedor.rfc.in_(rfcs_norm)).all()
            sat_dict = {proveedor.rfc: proveedor for proveedor in proveedores_sat}
            coincidencias = len(proveedores_sat)
            version_sat = self._obtener_version_sat(session)
            fecha_conciliacion = get_mexico_time_naive()
            historial = self.conciliacion_historial_repository.create_historial(
                session=session,
                tenant_id=tenant_id,
                tipo_conciliacion=tipo_conciliacion,
                version_sat=version_sat,
                rfcs_procesados=len(rfcs_norm),
                coincidencias=coincidencias,
                fecha_conciliacion=fecha_conciliacion
            )
            total_time = time.time() - start_time
            try:
                historial.duracion_ms = int(round(total_time * 1000.0))
                session.flush()
            except Exception:
                pass
            detalles_conciliacion = []
            for rfc in rfcs_norm:
                proveedor = sat_dict.get(rfc)
                estado = proveedor.situacion_contribuyente if proveedor else "No encontrado"
                
                detalle = ConciliacionDetalle(
                    conciliacion_id=historial.id,
                    rfc=rfc,
                    estado=estado
                )
                detalles_conciliacion.append(detalle)
            if detalles_conciliacion:
                self.conciliacion_detalle_repository.create_bulk(session, detalles_conciliacion)
            
            logger.info(f"Conciliación de RFCs específicos completada para historial {historial.id} - {len(rfcs_norm)} RFCs, {coincidencias} coincidencias")
            
            return historial.id
            
        except Exception as e:
            logger.error(f"Error conciliando RFCs específicos para tenant {tenant_id}: {e}")
            raise
    
    def realizar_conciliacion_dof_todos_tenants(self, session: Session) -> Dict[str, Any]:
        """
        Ejecuta conciliación DOF+SAT para todos los tenants activos
        
        Args:
            session: Sesión de base de datos
            
        Returns:
            Diccionario con resultados de todas las conciliaciones
        """
        try:
            logger.info(" Iniciando conciliación DOF+SAT para todos los tenants")
            tenants = self.tenant_repository.get_active_tenants(session)
            total_tenants = len(tenants)
            
            logger.info(f" Total de tenants activos: {total_tenants}")
            
            if total_tenants == 0:
                logger.warning(" No hay tenants activos para procesar")
                return {
                    "total_tenants": 0,
                    "total_procesados": 0,
                    "total_exitosos": 0,
                    "total_fallidos": 0,
                    "resultados": []
                }
            
            resultados = []
            total_exitosos = 0
            total_fallidos = 0
            for tenant in tenants:
                try:
                    logger.info(f"🔄 Procesando tenant: {tenant.id} ({tenant.nombre_comercial})")
                    
                    resultado = self.realizar_conciliacion_dof_proveedores(
                        session=session,
                        tenant_id=tenant.id,
                        tipo_conciliacion="Federal Diaria"
                    )
                    session.commit()
                    try:
                        self._enviar_correo_conciliacion(
                            session=session,
                            tenant=tenant,
                            historial_id=resultado["historial_id"],
                            tipo_conciliacion=resultado["tipo_conciliacion"],
                            fecha_conciliacion=resultado["fecha_conciliacion"],
                            rfcs_procesados=resultado["rfcs_procesados"],
                            coincidencias=resultado["coincidencias"]
                        )
                    except Exception as email_error:
                        logger.error(f" Error enviando correo para tenant {tenant.id}: {str(email_error)}")
                    resultado_item = {
                        "tenant_id": str(tenant.id),
                        "fecha_conciliacion": resultado["fecha_conciliacion"],
                        "tipo_conciliacion": resultado["tipo_conciliacion"],
                        "version_sat": resultado.get("version_sat"),
                        "rfcs_procesados": resultado["rfcs_procesados"],
                        "coincidencias": resultado["coincidencias"],
                        "estado": resultado["estado"],
                        "historial_id": resultado["historial_id"]
                    }
                    
                    resultados.append(resultado_item)
                    total_exitosos += 1
                    
                    logger.success(
                        f"✅ Tenant {tenant.id}: {resultado['rfcs_procesados']} RFCs procesados, "
                        f"{resultado['coincidencias']} coincidencias"
                    )
                    
                except Exception as e:
                    session.rollback()
                    total_fallidos += 1
                    logger.error(f"❌ Error procesando tenant {tenant.id}: {str(e)}")
                    resultados.append({
                        "tenant_id": str(tenant.id),
                        "fecha_conciliacion": get_mexico_time_naive().strftime("%Y-%m-%d %H:%M:%S"),
                        "tipo_conciliacion": "Federal Diaria",
                        "version_sat": None,
                        "rfcs_procesados": 0,
                        "coincidencias": 0,
                        "estado": f"error: {str(e)}",
                        "historial_id": None
                    })
            
            logger.success(
                f" Conciliación DOF+SAT completada: "
                f"{total_exitosos} exitosos, {total_fallidos} fallidos de {total_tenants} tenants"
            )
            
            return {
                "total_tenants": total_tenants,
                "total_procesados": len(resultados),
                "total_exitosos": total_exitosos,
                "total_fallidos": total_fallidos,
                "resultados": resultados
            }
            
        except Exception as e:
            logger.error(f" Error ejecutando conciliación DOF+SAT para todos los tenants: {e}")
            raise
    
    def realizar_conciliacion_todos_tenants(self, session: Session) -> Dict[str, Any]:
        """
        Ejecuta conciliación automática para todos los tenants activos
        
        Args:
            session: Sesión de base de datos
            
        Returns:
            Diccionario con resultados de todas las conciliaciones
        """
        try:
            logger.info(" Iniciando conciliación automática para todos los tenants")
            tenants = self.tenant_repository.get_active_tenants(session)
            total_tenants = len(tenants)
            
            logger.info(f" Total de tenants activos: {total_tenants}")
            
            if total_tenants == 0:
                logger.warning(" No hay tenants activos para procesar")
                return {
                    "total_tenants": 0,
                    "total_procesados": 0,
                    "total_exitosos": 0,
                    "total_fallidos": 0,
                    "resultados": []
                }
            
            resultados = []
            total_exitosos = 0
            total_fallidos = 0
            
            for tenant in tenants:
                try:
                    logger.info(f"Procesando tenant: {tenant.id} ({tenant.nombre_comercial})")
                    resultado = self.realizar_conciliacion(
                        session=session,
                        tenant_id=tenant.id,
                        tipo_conciliacion="Automática"
                    )
                    session.commit()
                    try:
                        self._enviar_correo_conciliacion(
                            session=session,
                            tenant=tenant,
                            historial_id=resultado["historial_id"],
                            tipo_conciliacion=resultado["tipo_conciliacion"],
                            fecha_conciliacion=resultado["fecha_conciliacion"],
                            rfcs_procesados=resultado["rfcs_procesados"],
                            coincidencias=resultado["coincidencias"]
                        )
                    except Exception as email_error:
                        logger.error(f" Error enviando correo para tenant {tenant.id}: {str(email_error)}")
                    resultado_item = {
                        "tenant_id": str(tenant.id),
                        "fecha_conciliacion": resultado["fecha_conciliacion"],
                        "tipo_conciliacion": resultado["tipo_conciliacion"],
                        "version_sat": resultado.get("version_sat"),
                        "rfcs_procesados": resultado["rfcs_procesados"],
                        "coincidencias": resultado["coincidencias"],
                        "estado": resultado["estado"],
                        "historial_id": resultado["historial_id"]
                    }
                    
                    resultados.append(resultado_item)
                    total_exitosos += 1
                    
                    logger.success(
                        f"Tenant {tenant.id}: {resultado['rfcs_procesados']} RFCs procesados, "
                        f"{resultado['coincidencias']} coincidencias"
                    )
                    
                except Exception as e:
                    session.rollback()
                    total_fallidos += 1
                    logger.error(f"❌ Error procesando tenant {tenant.id}: {str(e)}")
                    resultados.append({
                        "tenant_id": str(tenant.id),
                        "fecha_conciliacion": get_mexico_time_naive().strftime("%Y-%m-%d %H:%M:%S"),
                        "tipo_conciliacion": "Automática",
                        "version_sat": None,
                        "rfcs_procesados": 0,
                        "coincidencias": 0,
                        "estado": f"error: {str(e)}",
                        "historial_id": None
                    })
            
            logger.success(
                f"Conciliación automática completada: "
                f"{total_exitosos} exitosos, {total_fallidos} fallidos de {total_tenants} tenants"
            )
            
            return {
                "total_tenants": total_tenants,
                "total_procesados": len(resultados),
                "total_exitosos": total_exitosos,
                "total_fallidos": total_fallidos,
                "resultados": resultados
            }
            
        except Exception as e:
            logger.error(f"Error ejecutando conciliación automática para todos los tenants: {e}")
            raise
    def editar_grupo(self, session, tenant_id: UUID, nombre_actual: str, nombre_nuevo: str):
        from app.repositories.grupo_repository import GrupoRepository
        from app.models.tenant_proveedor import TenantProveedor
        from sqlalchemy import func

        repo = GrupoRepository()
        grupo = repo.get_by_name(session, tenant_id, nombre_actual)
        if not grupo:
            return None
        existente = repo.get_by_name(session, tenant_id, nombre_nuevo)
        if existente:
            raise ValueError(f"Ya existe un grupo con el nombre '{nombre_nuevo}'")
        grupo.nombre = nombre_nuevo
        session.flush()
        session.query(TenantProveedor).filter(
            TenantProveedor.tenant_id == tenant_id
        ).update({
            TenantProveedor.grupos: func.array_replace(
                TenantProveedor.grupos,
                nombre_actual,
                nombre_nuevo
            )
        }, synchronize_session=False)

        session.commit()

        return {
            "grupo_id": str(grupo.id),
            "nombre_grupo": nombre_nuevo,
            "mensaje": "Grupo actualizado correctamente"
        }
    def obtener_dashboard_rfcs(
        self,
        session: Session,
        tenant_id: UUID,
        pagina: int = 1,
        por_pagina: int = 20,
        filtros: Dict[str, Any] = None
    ) -> Dict[str, Any]:

        try:
            from app.models.tenant_proveedor import TenantProveedor
            from app.models.proveedor import Proveedor
            from app.models.tenant import Tenant
            from sqlalchemy import func
            filtros = filtros or {}
            incluir_archivados = filtros.get("incluir_archivados", False)
            
            # Si incluir_archivados=True, mostrar SOLO archivados en estadísticas
            # Si incluir_archivados=False, excluir archivados (comportamiento normal)
            filtro_archivado = TenantProveedor.archivado == True if incluir_archivados else TenantProveedor.archivado == False
            
            total_rfcs = session.query(func.count(TenantProveedor.rfc)).filter(
                TenantProveedor.tenant_id == tenant_id,
                filtro_archivado
            ).scalar() or 0

            rfcs_activos = session.query(func.count(TenantProveedor.rfc)).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.activo == True,
                filtro_archivado
            ).scalar() or 0

            rfcs_inactivos = total_rfcs - rfcs_activos

            # Contar RFCs con alerta (Definitivo) considerando DOF y SAT
            # Priorizar DOF si es más reciente
            from app.models.dof_contribuyente import DOFContribuyente
            from app.models.dof_articulo import DOFArticulo
            from sqlalchemy import or_, and_
            
            rfcs_con_alerta = session.query(func.count(TenantProveedor.rfc)) \
                .outerjoin(Proveedor, TenantProveedor.rfc == Proveedor.rfc) \
                .outerjoin(DOFContribuyente, TenantProveedor.rfc == DOFContribuyente.rfc) \
                .outerjoin(DOFArticulo, DOFArticulo.id == DOFContribuyente.dof_articulo_id) \
                .filter(
                    TenantProveedor.tenant_id == tenant_id,
                    filtro_archivado,
                    or_(
                        # DOF es más reciente y tiene "Definitivo"
                        and_(
                            DOFContribuyente.situacion_contribuyente == 'Definitivo',
                            or_(
                                Proveedor.fecha_lista.is_(None),
                                DOFArticulo.fecha_publicacion > Proveedor.fecha_lista
                            )
                        ),
                        # SAT es más reciente o igual y tiene "Definitivo"
                        and_(
                            Proveedor.situacion_contribuyente == 'Definitivo',
                            or_(
                                DOFContribuyente.situacion_contribuyente.is_(None),
                                and_(
                                    Proveedor.fecha_lista.isnot(None),
                                    or_(
                                        DOFArticulo.fecha_publicacion.is_(None),
                                        Proveedor.fecha_lista >= DOFArticulo.fecha_publicacion
                                    )
                                )
                            )
                        )
                    )
                ).scalar() or 0


            ultima_conciliacion = self.conciliacion_historial_repository.get_ultima_conciliacion(session, tenant_id)
            fecha_ultima_conciliacion = (
                ultima_conciliacion.fecha_conciliacion.date()
                if ultima_conciliacion and ultima_conciliacion.fecha_conciliacion
                else None
            )
            resultado_paginado = self.tenant_proveedor_repository.get_all_rfcs_with_details_paginado(
                session=session,
                tenant_id=tenant_id,
                pagina=pagina,
                por_pagina=por_pagina,
                filtros=filtros
            )

            rfcs = resultado_paginado["rfcs"]
            todas_fechas = session.query(
                TenantProveedor.rfc,
                TenantProveedor.updated_at
            ).filter(
                TenantProveedor.tenant_id == tenant_id,
                filtro_archivado
            ).order_by(TenantProveedor.updated_at.asc()).all()

            tenant = session.query(Tenant).filter(Tenant.id == tenant_id).first()
            limite_plan = tenant.plan.limite_proveedores if tenant and tenant.plan else None

            excedentes_set = set()

            if limite_plan and total_rfcs > limite_plan:
                excedentes = total_rfcs - limite_plan
                rfc_excedentes = todas_fechas[-excedentes:]
                excedentes_set = set([r[0] for r in rfc_excedentes])

            for rfc in rfcs:
                if rfc["rfc"] in excedentes_set:
                    # Para excedentes, ocultar información de estado
                    rfc.pop("estado_sat", None)
                    rfc.pop("estado_dof", None)
                    rfc.pop("estado_final", None)
                    rfc.pop("fuente_final", None)
                    rfc.pop("fecha_dof", None)
                    rfc.pop("fecha_sat", None)
            return {
                "total_rfcs": total_rfcs,
                "rfcs_activos": rfcs_activos,
                "rfcs_inactivos": rfcs_inactivos,
                "rfcs_con_alerta": rfcs_con_alerta,
                "fecha_ultima_conciliacion": fecha_ultima_conciliacion,
                "rfcs": rfcs,
                "total": resultado_paginado["total"],
                "pagina": resultado_paginado["pagina"],
                "por_pagina": resultado_paginado["por_pagina"],
                "total_paginas": resultado_paginado["total_paginas"]
            }

        except Exception as e:
            logger.error(f"Error obteniendo dashboard de RFCs del tenant {tenant_id}: {e}")
            return {
                "total_rfcs": 0,
                "rfcs_activos": 0,
                "rfcs_inactivos": 0,
                "rfcs_con_alerta": 0,
                "fecha_ultima_conciliacion": None,
                "rfcs": [],
                "total": 0,
                "pagina": pagina,
                "por_pagina": por_pagina,
                "total_paginas": 0
            }
    


    def actualizar_estado_operativo_rfc(
        self,
        session: Session,
        tenant_id: UUID,
        rfc: str,
        activo: bool
    ) -> Optional[Dict[str, Any]]:
        """
        Actualiza el estado operativo (activo/inactivo) de un RFC

        Reglas:
        - Solo se puede DESACTIVAR un RFC si:
            - Actualmente está activo
            - Han pasado al menos 30 días desde:
                - fecha_ultima_activacion (si existe)
                - created_at (fallback)
        - Al ACTIVAR:
            - Verifica límite de burst
            - Registra fecha_ultima_activacion
        """
        try:
            relation = self.tenant_proveedor_repository.get_by_tenant_and_rfc(
                session, tenant_id, rfc
            )

            if not relation:
                return None

            if relation.activo is True and activo is False:
                fecha_base = relation.fecha_ultima_activacion or relation.created_at

                if fecha_base and datetime.utcnow() - fecha_base < timedelta(days=30):
                    raise ValueError(
                        "Este RFC debe permanecer activo al menos 30 días antes de poder desactivarse"
                    )
            if relation.activo is False and activo is True:
                from app.models.tenant import Tenant
                from app.models.plan import Plan
                from sqlalchemy.orm import joinedload

                tenant = session.query(Tenant).options(
                    joinedload(Tenant.plan).load_only(Plan.limite_proveedores)
                ).filter(Tenant.id == tenant_id).first()

                if tenant and tenant.plan:
                    limite_rfcs = tenant.plan.limite_proveedores
                    limite_burst = limite_rfcs + int(limite_rfcs * 0.15)

                    total_activos = session.query(TenantProveedor).filter(
                        TenantProveedor.tenant_id == tenant_id,
                        TenantProveedor.activo == True
                    ).count()

                    if total_activos >= limite_burst:
                        raise ValueError(
                            "No se puede activar: sobrepasará el límite de burst permitido"
                        )

                relation.fecha_ultima_activacion = datetime.utcnow()
            relation.activo = activo
            nombre_grupo = None
            if relation.grupo_id:
                from app.models.grupo import Grupo

                nombre_grupo = session.query(Grupo.nombre).filter(
                    Grupo.id == relation.grupo_id,
                    Grupo.tenant_id == tenant_id
                ).scalar()

            session.commit()
            session.refresh(relation)

            return {
                "rfc": relation.rfc,
                "activo": relation.activo,
                "grupo": nombre_grupo,
                "mensaje": f"RFC {'activado' if activo else 'desactivado'} exitosamente"
            }

        except ValueError as ve:
            session.rollback()
            logger.warning(f"Validación fallida al actualizar RFC {rfc}: {ve}")
            raise

        except Exception as e:
            session.rollback()
            logger.error(f"Error actualizando estado operativo del RFC {rfc}: {e}")
            return None

    def archivar_rfc(
        self,
        session: Session,
        tenant_id: UUID,
        rfc: str
    ) -> Optional[Dict[str, Any]]:
        """
        Archiva un RFC. Los RFCs archivados no se concilian ni cuentan para el plan.
        """
        try:
            # Normalizar RFC
            rfc_normalizado = rfc.upper().strip() if rfc else None
            if not rfc_normalizado:
                raise ValueError("RFC no válido")
            
            relation = self.tenant_proveedor_repository.get_by_tenant_and_rfc(
                session, tenant_id, rfc_normalizado
            )

            if not relation:
                logger.warning(f"RFC {rfc_normalizado} no encontrado para tenant {tenant_id}")
                return None

            if relation.archivado:
                raise ValueError("Este RFC ya está archivado")

            relation.archivado = True
            relation.activo = False  # Al archivar, también se desactiva
            relation.updated_at = datetime.utcnow()
            session.commit()

            logger.info(f"RFC {rfc_normalizado} archivado para tenant {tenant_id}")

            return {
                "rfc": relation.rfc,
                "archivado": True,
                "activo": False,
                "mensaje": "RFC archivado exitosamente. No se conciliará ni contará para tu plan."
            }

        except ValueError as ve:
            session.rollback()
            logger.warning(f"Validación fallida al archivar RFC {rfc}: {ve}")
            raise

        except Exception as e:
            session.rollback()
            logger.error(f"Error archivando RFC {rfc}: {e}", exc_info=True)
            raise ValueError(f"Error al archivar RFC: {str(e)}")

    def desarchivar_rfc(
        self,
        session: Session,
        tenant_id: UUID,
        rfc: str
    ) -> Optional[Dict[str, Any]]:
        """
        Desarchiva un RFC. El RFC volverá a conciliarse y contar para el plan.
        """
        try:
            # Normalizar RFC
            rfc_normalizado = rfc.upper().strip() if rfc else None
            if not rfc_normalizado:
                raise ValueError("RFC no válido")
            
            relation = self.tenant_proveedor_repository.get_by_tenant_and_rfc(
                session, tenant_id, rfc_normalizado
            )

            if not relation:
                logger.warning(f"RFC {rfc_normalizado} no encontrado para tenant {tenant_id}")
                return None

            if not relation.archivado:
                raise ValueError("Este RFC no está archivado")

            relation.archivado = False
            relation.activo = True  # Al desarchivar, se activa
            relation.fecha_ultima_activacion = datetime.utcnow()
            relation.updated_at = datetime.utcnow()
            session.commit()

            logger.info(f"RFC {rfc_normalizado} desarchivado para tenant {tenant_id}")

            return {
                "rfc": relation.rfc,
                "archivado": False,
                "activo": True,
                "mensaje": "RFC desarchivado exitosamente. Volverá a conciliarse y contar para tu plan."
            }

        except ValueError as ve:
            session.rollback()
            logger.warning(f"Validación fallida al desarchivar RFC {rfc}: {ve}")
            raise

        except Exception as e:
            session.rollback()
            logger.error(f"Error desarchivando RFC {rfc}: {e}", exc_info=True)
            raise ValueError(f"Error al desarchivar RFC: {str(e)}")

    
    def _enviar_correo_conciliacion(
        self,
        session: Session,
        tenant: Tenant,
        historial_id: str,
        tipo_conciliacion: str,
        fecha_conciliacion: str,
        rfcs_procesados: int,
        coincidencias: int
    ) -> None:
        """
        Envía correo con reporte PDF de conciliación.
        - Usuarios normales: por grupo
        - OWNER: reporte completo (todos los RFC + grupos)
        """
        try:
            from uuid import UUID as UUIDType
            
            usuario_repo = UsuarioRepository(session)
            usuarios_activos = usuario_repo.get_active_users(tenant.id)

            if not usuarios_activos:
                logger.warning(
                    f" No hay usuarios activos para tenant {tenant.nombre_comercial}"
                )
                return
            owner = next(
                (
                    u for u in usuarios_activos
                    if u.es_owner_del_tenant()
                    and u.email
                    and u.email_verificado
                ),
                None
            )
            grupos_existentes = set()
            for u in usuarios_activos:
                if u.grupos:
                    grupos_existentes.update(u.grupos)

            historial_uuid = UUIDType(historial_id)
            reporte_service = ReporteService()

            if not grupos_existentes:
                emails_destinatarios = [
                    u.email for u in usuarios_activos
                    if u.email and u.email_verificado
                ]

                if not emails_destinatarios:
                    logger.warning(
                        f"No hay emails verificados para tenant {tenant.nombre_comercial}"
                    )
                    return

                datos_reporte = reporte_service.obtener_datos_reporte(
                    session, tenant.id, historial_uuid
                )
                pdf_buffer = reporte_service.generar_pdf(datos_reporte)

                email_service.enviar_correo_conciliacion(
                    destinatarios=emails_destinatarios,
                    tenant_nombre=tenant.nombre_comercial,
                    tipo_conciliacion=tipo_conciliacion,
                    fecha_conciliacion=fecha_conciliacion,
                    rfcs_procesados=rfcs_procesados,
                    coincidencias=coincidencias,
                    pdf_buffer=pdf_buffer,
                    historial_id=historial_id
                )
                return
            if owner:
                datos_owner = reporte_service.obtener_datos_reporte(
                    session,
                    tenant.id,
                    historial_uuid
                )

                pdf_owner = reporte_service.generar_pdf(datos_owner)

                email_service.enviar_correo_conciliacion(
                    destinatarios=[owner.email],
                    tenant_nombre=f"{tenant.nombre_comercial} - Reporte Completo",
                    tipo_conciliacion=tipo_conciliacion,
                    fecha_conciliacion=fecha_conciliacion,
                    rfcs_procesados=datos_owner["historial"]["rfcs_procesados"],
                    coincidencias=datos_owner["historial"]["coincidencias"],
                    pdf_buffer=pdf_owner,
                    historial_id=historial_id
                )
            for grupo in grupos_existentes:
                usuarios_grupo = [
                    u for u in usuarios_activos
                    if not u.es_owner_del_tenant()
                    and u.grupos
                    and grupo in u.grupos
                    and u.email
                    and u.email_verificado
                ]

                if not usuarios_grupo:
                    continue

                emails_grupo = [u.email for u in usuarios_grupo]

                datos_reporte = reporte_service.obtener_datos_reporte(
                    session,
                    tenant.id,
                    historial_uuid,
                    grupo=grupo
                )

                if not datos_reporte["detalles"]:
                    logger.info(
                        f"Grupo '{grupo}' sin datos, no se envía correo"
                    )
                    continue

                pdf_buffer = reporte_service.generar_pdf(datos_reporte)

                email_service.enviar_correo_conciliacion(
                    destinatarios=emails_grupo,
                    tenant_nombre=f"{tenant.nombre_comercial} - {grupo}",
                    tipo_conciliacion=tipo_conciliacion,
                    fecha_conciliacion=fecha_conciliacion,
                    rfcs_procesados=datos_reporte["historial"]["rfcs_procesados"],
                    coincidencias=datos_reporte["historial"]["coincidencias"],
                    pdf_buffer=pdf_buffer,
                    historial_id=historial_id
                )

        except Exception as e:
            logger.error(
                f"Error enviando correo de conciliación para tenant {tenant.id}: {e}"
            )
            raise

    
    def actualizar_grupo_rfc(
        self,
        session: Session,
        tenant_id: UUID,
        rfc: str,
        nombre_grupo: Optional[str] = None,
        grupos: Optional[list[str]] = None
    ) -> Optional[Dict[str, Any]]:
        """
        Actualiza los grupos de un RFC.
        - Si viene `grupos`: asigna múltiples
        - Si viene `nombre_grupo`: modo legacy (1 solo)
        """
        try:
            from app.repositories.grupo_repository import GrupoRepository
            grupo_repo = GrupoRepository()

            proveedor = self.tenant_proveedor_repository.get_by_tenant_and_rfc(
                session, tenant_id, rfc
            )

            if not proveedor:
                return None
            if grupos is not None:
                grupos_limpios = list({
                    g.strip()
                    for g in grupos
                    if g and g.strip()
                })

                if not grupos_limpios:
                    proveedor.grupos = []
                    session.commit()
                    return {
                        "rfc": proveedor.rfc,
                        "activo": proveedor.activo,
                        "grupos": [],
                        "mensaje": "Grupos eliminados"
                    }
                nombres_finales = []
                for nombre in grupos_limpios:
                    grupo = grupo_repo.create_or_get(
                        session, tenant_id, nombre, commit=False
                    )
                    if not grupo:
                        raise ValueError(f"No se pudo crear/obtener grupo {nombre}")
                    nombres_finales.append(grupo.nombre)

                proveedor.grupos = nombres_finales
                session.commit()
                session.refresh(proveedor)

                return {
                    "rfc": proveedor.rfc,
                    "activo": proveedor.activo,
                    "grupos": proveedor.grupos,
                    "mensaje": "Grupos asignados exitosamente"
                }
            grupo_id = None
            nombre_grupo_final = None

            if nombre_grupo and nombre_grupo.strip():
                grupo = grupo_repo.create_or_get(
                    session, tenant_id, nombre_grupo, commit=False
                )
                if not grupo:
                    return None

                grupo_id = grupo.id
                nombre_grupo_final = grupo.nombre
                proveedor.grupos = [nombre_grupo_final]

            else:
                proveedor.grupos = []

            self.tenant_proveedor_repository.update_grupo(
                session, tenant_id, rfc, grupo_id, commit=False
            )

            session.commit()
            session.refresh(proveedor)

            return {
                "rfc": proveedor.rfc,
                "activo": proveedor.activo,
                "grupo": nombre_grupo_final,
                "grupos": proveedor.grupos,
                "mensaje": f"Grupo {'asignado' if nombre_grupo else 'eliminado'} exitosamente"
            }

        except Exception as e:
            logger.error(f"Error actualizando grupo del RFC {rfc}: {e}")
            session.rollback()
            return None

        
    def crear_grupo(self, session: Session, tenant_id: UUID, nombre_grupo: str) -> Optional[Dict[str, Any]]:
        """
        Crea un nuevo grupo para el tenant
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            nombre_grupo: Nombre del grupo a crear
            
        Returns:
            Diccionario con información del grupo creado o None si no se pudo crear
        """
        try:
            grupo_repo = GrupoRepository()
            
            grupo = grupo_repo.create_or_get(session, tenant_id, nombre_grupo, commit=True)
            
            if not grupo:
                logger.warning(f"No se pudo crear el grupo: {nombre_grupo}")
                return None
            
            return {
                "grupo_id": str(grupo.id),
                "nombre_grupo": grupo.nombre,
                "mensaje": "Grupo creado exitosamente"
            }
            
        except Exception as e:
            logger.error(f"Error creando grupo {nombre_grupo} para tenant {tenant_id}: {e}")
            session.rollback()
            return None

    def eliminar_grupo(self, session: Session, tenant_id: UUID, nombre_grupo: str) -> Optional[Dict[str, Any]]:
        """
        Elimina un grupo del tenant si no está asignado a proveedores ni usuarios.

        Mantiene compatibilidad con:
        - grupo_id (FK)
        - grupos (ARRAY)
        """
        try:
            grupo_repo = GrupoRepository()
            nombre_grupo_normalizado = nombre_grupo.strip()
            grupo = grupo_repo.get_by_name(session, tenant_id, nombre_grupo_normalizado)
            if not grupo:
                logger.warning(f"Grupo '{nombre_grupo_normalizado}' no existe para tenant {tenant_id}")
                return None
            usado_por_fk = session.query(
                exists().where(
                    TenantProveedor.tenant_id == tenant_id,
                    TenantProveedor.grupo_id == grupo.id
                )
            ).scalar()
            usado_por_proveedor_array = session.query(
                exists().where(
                    TenantProveedor.tenant_id == tenant_id,
                    TenantProveedor.grupos.any(nombre_grupo_normalizado)
                )
            ).scalar()
            usado_por_usuario = session.query(
                exists().where(
                    Usuario.tenant_id == tenant_id,
                    Usuario.grupos.any(nombre_grupo_normalizado)
                )
            ).scalar()

            if usado_por_fk or usado_por_proveedor_array or usado_por_usuario:
                logger.warning(
                    f"No se puede eliminar el grupo '{nombre_grupo_normalizado}' "
                    f"(fk={usado_por_fk}, proveedor_array={usado_por_proveedor_array}, usuario={usado_por_usuario})"
                )
                raise ValueError(
                    f"No se puede eliminar el grupo '{nombre_grupo_normalizado}' "
                    "porque está asignado a proveedores o usuarios"
                )

            session.delete(grupo)
            session.commit()

            return {
                "grupo_id": str(grupo.id),
                "nombre_grupo": nombre_grupo_normalizado,
                "mensaje": f"Grupo '{nombre_grupo_normalizado}' eliminado correctamente"
            }

        except ValueError as ve:
            session.rollback()
            logger.warning(str(ve))
            raise
        except Exception as e:
            session.rollback()
            logger.error(f"Error eliminando grupo '{nombre_grupo}' del tenant {tenant_id}: {e}")
            return None

        


    def obtener_detalles_conciliacion_por_grupo(
        self,
        session: Session,
        tenant_id: UUID,
        historial_id: UUID,
        nombre_grupo: str
    ) -> Dict[str, Any]:
        """
        Obtiene los detalles de una conciliación filtrados por grupo de RFCs.
        Usa tenant_proveedor.grupos (ARRAY VARCHAR).

        Returns:
            Dict compatible con ReporteService (PDF / CSV)
        """
        try:
            historial = session.query(ConciliacionHistorial).filter(
                ConciliacionHistorial.id == historial_id,
                ConciliacionHistorial.tenant_id == tenant_id
            ).first()

            if not historial:
                raise ValueError("Conciliación no encontrada para este tenant")
            rfcs_grupo_subq = (
                session.query(TenantProveedor.rfc)
                .filter(
                    TenantProveedor.tenant_id == tenant_id,
                    TenantProveedor.grupos.any(nombre_grupo)
                )
                .subquery()
            )
            detalles = session.query(ConciliacionDetalle).filter(
                ConciliacionDetalle.conciliacion_id == historial_id,
                ConciliacionDetalle.rfc.in_(rfcs_grupo_subq)
            ).all()

            if not detalles:
                return {
                    "historial": {
                        "id": str(historial.id),
                        "fecha_conciliacion": historial.fecha_conciliacion,
                        "tipo_conciliacion": historial.tipo_conciliacion,
                        "version_sat": historial.version_sat,
                        "grupo": nombre_grupo
                    },
                    "rfcs": [],
                    "rfcs_procesados": 0,
                    "coincidencias": 0,
                    "sin_coincidencias": 0
                }
            rfcs_list = []
            coincidencias = 0

            for detalle in detalles:
                if detalle.estado == "No encontrado":
                    resultado = "Sin coincidencia"
                elif detalle.estado and (
                    "desvirtuado" in detalle.estado.lower()
                    or "sentencia" in detalle.estado.lower()
                ):
                    resultado = "Regularizado"
                    coincidencias += 1
                else:
                    resultado = "Coincidencia"
                    coincidencias += 1

                rfcs_list.append({
                    "rfc": detalle.rfc,
                    "estado": detalle.estado,
                    "resultado": resultado
                })

            total_rfcs = len(rfcs_list)
            return {
                "historial": {
                    "id": str(historial.id),
                    "fecha_conciliacion": historial.fecha_conciliacion,
                    "tipo_conciliacion": historial.tipo_conciliacion,
                    "version_sat": historial.version_sat,
                    "grupo": nombre_grupo
                },
                "rfcs": rfcs_list,
                "rfcs_procesados": total_rfcs,
                "coincidencias": coincidencias,
                "sin_coincidencias": total_rfcs - coincidencias
            }

        except Exception as e:
            logger.error(
                f"Error obteniendo detalles de conciliación {historial_id} "
                f"por grupo '{nombre_grupo}': {e}"
            )
            raise