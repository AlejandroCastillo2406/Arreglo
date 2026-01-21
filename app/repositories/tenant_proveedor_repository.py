"""
Repositorio para TenantProveedor con gestión correcta de sesiones
"""
from typing import List, Optional, Dict, Any
from uuid import UUID
from datetime import datetime
from sqlalchemy.orm import Session
from sqlalchemy.exc import SQLAlchemyError
from loguru import logger
from sqlalchemy import func, case, cast, Date, nullslast, any_, or_, and_

from app.models.proveedor import Proveedor
from app.models.grupo import Grupo
from app.models.tenant_proveedor import TenantProveedor
from app.models.dof_contribuyente import DOFContribuyente
from app.models.dof_articulo import DOFArticulo
from app.repositories.base_repository import BaseRepository
from app.interfaces.tenant_proveedor_repository_interface import ITenantProveedorRepository


class TenantProveedorRepository(BaseRepository, ITenantProveedorRepository):
    """Repositorio para operaciones de TenantProveedor"""
    
    def __init__(self):
        super().__init__(TenantProveedor)
    
    def get_by_tenant_within_limit(self, session: Session, tenant_id: UUID, limite: int) -> List[TenantProveedor]:
        """
        Obtiene proveedores de un tenant dentro del límite del plan (ordenados por fecha de agregado)
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            limite: Límite de RFCs del plan
            
        Returns:
            Lista de relaciones tenant-proveedor (solo las primeras N, ordenadas por created_at)
        """
        try:
            return session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id
            ).order_by(
                TenantProveedor.created_at.asc()  
            ).limit(limite).all()
        except SQLAlchemyError as e:
            logger.error(f"Error obteniendo proveedores del tenant {tenant_id} dentro del límite {limite}: {e}")
            return []
    
    def get_by_tenant_excedentes(self, session: Session, tenant_id: UUID, limite: int) -> List[TenantProveedor]:
        """
        Obtiene proveedores EXCEDENTES ACTIVOS de un tenant (fuera del límite del plan)
        
        El límite se aplica sobre los RFCs ACTIVOS ordenados por fecha.
        Los primeros N RFCs activos están dentro del plan.
        Los RFCs activos restantes son los excedentes.
        
        Ejemplo: Si límite=3 y hay RFC1(activo), RFC2(inactivo), RFC3(activo), RFC4(activo), RFC5(activo)
        - RFCs dentro del plan: RFC1, RFC3, RFC4 (primeros 3 activos)
        - Excedentes: RFC5 (siguiente activo después de los primeros 3)
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            limite: Límite de RFCs ACTIVOS del plan
            
        Returns:
            Lista de relaciones tenant-proveedor ACTIVAS que exceden el límite
        """
        try:
            from sqlalchemy.orm import load_only
            
            return session.query(TenantProveedor).options(
                load_only(TenantProveedor.rfc)
            ).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.activo == True  
            ).order_by(
                TenantProveedor.created_at.asc() 
            ).offset(limite).all()  
        except SQLAlchemyError as e:
            logger.error(f"Error obteniendo proveedores excedentes del tenant {tenant_id}: {e}")
            return []
    
    def get_by_tenant_and_rfc(self, session: Session, tenant_id: UUID, rfc: str) -> Optional[TenantProveedor]:
        """
        Obtiene relación por tenant y RFC
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfc: RFC del proveedor
            
        Returns:
            Relación si existe, None si no
        """
        try:
            rfc_norm = rfc.upper().strip()
            return session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.rfc == rfc_norm
            ).first()
        except SQLAlchemyError as e:
            logger.error(f"Error obteniendo relación tenant-proveedor: {e}")
            return None
    
    def delete_by_tenant_and_rfc(self, session: Session, tenant_id: UUID, rfc: str) -> bool:
        """
        Elimina relación por tenant y RFC
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfc: RFC del proveedor
            
        Returns:
            True si exitoso, False si error
        """
        try:
            rfc_norm = rfc.upper().strip()
            relation = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.rfc == rfc_norm
            ).first()
            
            if not relation:
                return False
            
            session.delete(relation)
            session.commit()
            return True
        except SQLAlchemyError as e:
            logger.error(f"Error eliminando relación tenant-proveedor: {e}")
            session.rollback()
            return False
    
    def get_tenant_proveedores_count(self, session: Session, tenant_id: UUID) -> int:
        """
        Obtiene cantidad de proveedores de un tenant
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            
        Returns:
            Cantidad de proveedores
        """
        try:
            return session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id
            ).count()
        except SQLAlchemyError as e:
            logger.error(f"Error contando proveedores del tenant {tenant_id}: {e}")
            return 0
    
    def create_relation(self, session: Session, tenant_id: UUID, rfc: str) -> Optional[TenantProveedor]:
        """
        Crea una nueva relación tenant-proveedor
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfc: RFC del proveedor
            
        Returns:
            Relación creada si exitoso, None si error
        """
        try:
            rfc_norm = rfc.upper().strip()
            logger.info(f"Creando relación: tenant_id={tenant_id}, rfc={rfc_norm}")
            
            relation = TenantProveedor(
                tenant_id=tenant_id,
                rfc=rfc_norm,
                activo=True,  
                grupo_id=None    
            )
            session.add(relation)
            session.commit()
            session.refresh(relation)
            
            logger.info(f"Relación creada exitosamente: {relation.id}")
            return relation
        except SQLAlchemyError as e:
            logger.error(f"Error creando relación tenant-proveedor: {e}")
            logger.error(f"Tipo de error SQLAlchemy: {type(e).__name__}")
            session.rollback()
            return None
    
    def get_by_tenant_and_rfcs_batch(self, session: Session, tenant_id: UUID, rfcs: List[str]) -> Dict[str, TenantProveedor]:
        """
        Obtiene múltiples relaciones por tenant y RFCs 
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfcs: Lista de RFCs a consultar
            
        Returns:
            Diccionario con RFC como clave y TenantProveedor como valor
        """
        try:
            if not rfcs:
                return {}
            
            rfcs_norm = [rfc.upper().strip() for rfc in rfcs]
            relaciones = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.rfc.in_(rfcs_norm)
            ).all()
            return {rel.rfc: rel for rel in relaciones}
        except SQLAlchemyError as e:
            logger.error(f"Error obteniendo relaciones batch: {e}")
            return {}
    
    def create_relations_batch(self, session: Session, tenant_id: UUID, proveedores: List[Dict[str, Any]]) -> List[TenantProveedor]:
        """
        Crea múltiples relaciones tenant-proveedor de una vez (bulk insert)
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            proveedores: Lista de diccionarios con 'rfc' y opcionalmente 'razon_social'
            
        Returns:
            Lista de relaciones creadas
        """
        try:
            relaciones = []
            for proveedor in proveedores:
                rfc = proveedor.get("rfc", "").upper().strip()
                razon_social = proveedor.get("razon_social")
                
                relacion = TenantProveedor(
                    tenant_id=tenant_id,
                    rfc=rfc,
                    razon_social=razon_social if razon_social else None,
                    activo=True,
                    grupo_id=None
                )
                relaciones.append(relacion)
            
            session.add_all(relaciones)
            session.flush()
            
            return relaciones
        except SQLAlchemyError as e:
            logger.error(f"Error creando relaciones batch: {e}")
            session.rollback()
            return []
    
    def create_relations_batch_with_status(
        self,
        session: Session,
        tenant_id: UUID,
        proveedores: List[Dict[str, Any]]
    ) -> List[TenantProveedor]:
        """
        Crea múltiples relaciones tenant-proveedor con estado (activo/inactivo) especificado.
        Soporta campo opcional 'grupos'.
        """
        try:
            relaciones = []

            for proveedor in proveedores:
                rfc = proveedor.get("rfc", "").upper().strip()
                razon_social = proveedor.get("razon_social")
                activo = proveedor.get("activo", True)
                grupos = proveedor.get("grupos") or [] 

                relacion = TenantProveedor(
                    tenant_id=tenant_id,
                    rfc=rfc,
                    razon_social=razon_social if razon_social else None,
                    activo=activo,
                    grupos=grupos,       
                    grupo_id=None         
                )

                relaciones.append(relacion)

            session.add_all(relaciones)
            session.flush()

            return relaciones

        except SQLAlchemyError as e:
            logger.error(f"Error creando relaciones batch con status: {e}")
            session.rollback()
            return []

    
    def get_tenant_proveedores_with_sat_info(self, session: Session, tenant_id: UUID) -> List[Dict[str, Any]]:
        """
        Obtiene proveedores del tenant con información del SAT
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            
        Returns:
            Lista de proveedores con información del SAT
        """
        try:
            from app.models.proveedor import Proveedor
            results = session.query(
                TenantProveedor,
                Proveedor
            ).outerjoin(
                Proveedor, TenantProveedor.rfc == Proveedor.rfc
            ).filter(
                TenantProveedor.tenant_id == tenant_id
            ).all()
            
            proveedores = []
            for tenant_prov, sat_prov in results:
                proveedor_info = {
                    "id": str(tenant_prov.id),
                    "rfc": tenant_prov.rfc,
                    "en_sat": sat_prov is not None,
                    "estatus_sat": sat_prov.situacion_contribuyente if sat_prov else None,
                    "razon_social_sat": sat_prov.razon_social if sat_prov else None,
                    "fecha_lista_sat": sat_prov.fecha_lista if sat_prov else None,
                    "created_at": tenant_prov.created_at
                }
                proveedores.append(proveedor_info)
            
            return proveedores
        except SQLAlchemyError as e:
            logger.error(f"Error obteniendo proveedores con info SAT del tenant {tenant_id}: {e}")
            return []
    
    def update_estado_operativo(self, session: Session, tenant_id: UUID, rfc: str, activo: bool, commit: bool = False) -> Optional[TenantProveedor]:
        """
        Actualiza el estado operativo (activo/inactivo) de un RFC 
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfc: RFC del proveedor
            activo: True para activar, False para desactivar
            commit: Si True, hace commit. Si False, solo actualiza (más rápido)
            
        Returns:
            TenantProveedor actualizado o None si no existe
        """
        try:
            rfc_norm = rfc.upper().strip()
            relation = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.rfc == rfc_norm
            ).first()
            
            if not relation:
                return None
            
            relation.activo = activo
            
            if commit:
                session.commit()
                session.refresh(relation)
            else:
                session.flush() 
            
            return relation
        except SQLAlchemyError as e:
            logger.error(f"Error actualizando estado operativo del RFC {rfc}: {e}")
            if commit:
                session.rollback()
            return None
    
    def update_grupo(self, session: Session, tenant_id: UUID, rfc: str, grupo_id: Optional[UUID], commit: bool = False) -> Optional[TenantProveedor]:
        """
        Actualiza el grupo de un RFC usando grupo_id 
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            rfc: RFC del proveedor
            grupo_id: ID del grupo (None para eliminar grupo)
            commit: Si True, hace commit. Si False, solo actualiza (más rápido)
            
        Returns:
            TenantProveedor actualizado o None si no existe
        """
        try:
            rfc_norm = rfc.upper().strip()
            relation = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id,
                TenantProveedor.rfc == rfc_norm
            ).first()
            
            if not relation:
                return None
            
            relation.grupo_id = grupo_id
            
            if commit:
                session.commit()
                session.refresh(relation)
            else:
                session.flush()  
            
            return relation
        except SQLAlchemyError as e:
            logger.error(f"Error actualizando grupo del RFC {rfc}: {e}")
            if commit:
                session.rollback()
            return None
    
    def get_count_by_estado(self, session: Session, tenant_id: UUID, activo: Optional[bool] = None) -> int:
        """
        Obtiene la cantidad de RFCs por estado operativo
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            activo: True para activos, False para inactivos, None para todos
            
        Returns:
            Cantidad de RFCs
        """
        try:
            query = session.query(TenantProveedor).filter(
                TenantProveedor.tenant_id == tenant_id
            )
            
            if activo is not None:
                query = query.filter(TenantProveedor.activo == activo)
            
            return query.count()
        except SQLAlchemyError as e:
            logger.error(f"Error contando RFCs por estado del tenant {tenant_id}: {e}")
            return 0
    
    def get_count_con_alerta(self, session: Session, tenant_id: UUID) -> int:
        """
        Obtiene la cantidad de RFCs con alerta (estado SAT = "Definitivo")
        
        Args:
            session: Sesión de base de datos
            tenant_id: ID del tenant
            
        Returns:
            Cantidad de RFCs con alerta
        """
        try:
            from app.models.proveedor import Proveedor
            
            return session.query(TenantProveedor).join(
                Proveedor, TenantProveedor.rfc == Proveedor.rfc
            ).filter(
                TenantProveedor.tenant_id == tenant_id,
                Proveedor.situacion_contribuyente == "Definitivo"
            ).count()
        except SQLAlchemyError as e:
            logger.error(f"Error contando RFCs con alerta del tenant {tenant_id}: {e}")
            return 0
    def get_all_rfcs_with_details_paginado(
        self,
        session: Session,
        tenant_id: UUID,
        pagina: int = 1,
        por_pagina: int = 20,
        filtros: Dict[str, Any] = None
    ) -> Dict[str, Any]:

        try:
            filtros = filtros or {}
            offset = (pagina - 1) * por_pagina

            fecha_ultima_actualizacion_expr = cast(TenantProveedor.updated_at, Date)

            # Query con información de SAT y DOF
            # Priorizamos DOF si existe y es más reciente que SAT
            base_query = session.query(
                TenantProveedor.rfc,
                TenantProveedor.updated_at,
                case(
                    (TenantProveedor.activo == True, 'Activo'),
                    else_='Inactivo'
                ).label('estado_operativo'),
                func.coalesce(
                    Proveedor.razon_social,
                    TenantProveedor.razon_social
                ).label('razon_social'),
                Proveedor.situacion_contribuyente.label('estado_sat'),
                Proveedor.fecha_lista.label('fecha_sat'),
                DOFContribuyente.situacion_contribuyente.label('estado_dof'),
                DOFArticulo.fecha_publicacion.label('fecha_dof'),
                TenantProveedor.grupos.label('grupos'),
                fecha_ultima_actualizacion_expr.label('fecha_ultima_actualizacion')
            ).outerjoin(
                Proveedor, TenantProveedor.rfc == Proveedor.rfc
            ).outerjoin(
                DOFContribuyente, TenantProveedor.rfc == DOFContribuyente.rfc
            ).outerjoin(
                DOFArticulo, DOFArticulo.id == DOFContribuyente.dof_articulo_id
            ).filter(
                TenantProveedor.tenant_id == tenant_id
            )

            # Filtrar archivados: por defecto excluir, pero si incluir_archivados=True, mostrar SOLO archivados
            incluir_archivados = filtros.get("incluir_archivados", False)
            # Asegurar que sea booleano (por si viene como string desde query params)
            if isinstance(incluir_archivados, str):
                incluir_archivados = incluir_archivados.lower() in ("true", "1", "yes")
            elif incluir_archivados is None:
                incluir_archivados = False
            
            # Convertir a booleano explícitamente
            incluir_archivados = bool(incluir_archivados) if incluir_archivados else False
            
            logger.info(f"[ARCHIVADOS] Filtro: incluir_archivados={incluir_archivados}, tipo={type(incluir_archivados)}, valor_raw={filtros.get('incluir_archivados')}")
            
            if incluir_archivados:
                base_query = base_query.filter(TenantProveedor.archivado == True)
                logger.info("[ARCHIVADOS] Aplicando filtro: SOLO archivados (archivado == True)")
            else:
                base_query = base_query.filter(TenantProveedor.archivado == False)
                logger.info("[ARCHIVADOS] Aplicando filtro: excluyendo archivados (archivado == False)")

            estado_sat = filtros.get("estado_sat")
            if estado_sat and estado_sat != "Todos":
                # Filtrar por estado_sat, pero considerar tanto DOF como SAT
                # Si hay DOF más reciente, usar DOF; si no, usar SAT
                base_query = base_query.filter(
                    or_(
                        # Si hay DOF y es más reciente que SAT, filtrar por DOF
                        and_(
                            DOFContribuyente.situacion_contribuyente.isnot(None),
                            or_(
                                Proveedor.fecha_lista.is_(None),
                                DOFArticulo.fecha_publicacion > Proveedor.fecha_lista
                            ),
                            DOFContribuyente.situacion_contribuyente == estado_sat
                        ),
                        # Si no hay DOF o SAT es más reciente, filtrar por SAT
                        and_(
                            or_(
                                DOFContribuyente.situacion_contribuyente.is_(None),
                                and_(
                                    Proveedor.fecha_lista.isnot(None),
                                    or_(
                                        DOFArticulo.fecha_publicacion.is_(None),
                                        Proveedor.fecha_lista >= DOFArticulo.fecha_publicacion
                                    )
                                )
                            ),
                            Proveedor.situacion_contribuyente == estado_sat
                        )
                    )
                )

            estado_operativo = filtros.get("estado_operativo")
            if estado_operativo and estado_operativo != "Todos":
                if estado_operativo == "Activo":
                    base_query = base_query.filter(TenantProveedor.activo == True)
                elif estado_operativo == "Inactivo":
                    base_query = base_query.filter(TenantProveedor.activo == False)

            grupos = filtros.get("grupos")
            if grupos:
                base_query = base_query.filter(
                    or_(*[
                        grupo == any_(TenantProveedor.grupos)
                        for grupo in grupos
                    ])
                )

            total_registros = base_query.count()
            logger.info(f"[ARCHIVADOS] Total registros encontrados después de filtros: {total_registros}, incluir_archivados={incluir_archivados}")

            results = base_query.order_by(
                nullslast(fecha_ultima_actualizacion_expr.desc()),
                TenantProveedor.rfc.asc()
            ).offset(offset).limit(por_pagina).all()
            
            logger.info(f"[ARCHIVADOS] Registros devueltos en página {pagina}: {len(results)}")

            # Procesar resultados y determinar qué estado mostrar (DOF o SAT)
            rfcs_list = []
            for row in results:
                estado_dof = row.estado_dof
                fecha_dof = row.fecha_dof
                estado_sat = row.estado_sat
                fecha_sat = row.fecha_sat
                
                # Determinar qué estado mostrar: priorizar DOF si es más reciente
                estado_final = None
                fuente_final = None
                
                if estado_dof and fecha_dof:
                    if not fecha_sat or fecha_dof > fecha_sat:
                        # DOF es más reciente o SAT no existe
                        estado_final = estado_dof
                        fuente_final = "DOF"
                    elif fecha_sat and fecha_sat >= fecha_dof:
                        # SAT es más reciente o igual
                        estado_final = estado_sat
                        fuente_final = "SAT"
                    else:
                        # Si hay DOF pero no hay fecha de SAT, usar DOF
                        estado_final = estado_dof
                        fuente_final = "DOF"
                elif estado_sat:
                    # Solo hay SAT
                    estado_final = estado_sat
                    fuente_final = "SAT"
                
                rfcs_list.append({
                    "rfc": row.rfc,
                    "estado_operativo": row.estado_operativo,
                    "razon_social": row.razon_social,
                    "estado_sat": estado_sat,  # Mantener para compatibilidad
                    "estado_dof": estado_dof,
                    "estado_final": estado_final,  # El estado que se debe mostrar
                    "fuente_final": fuente_final,  # "DOF" o "SAT"
                    "fecha_dof": fecha_dof.date() if fecha_dof else None,
                    "fecha_sat": fecha_sat.date() if fecha_sat else None,
                    "grupos": row.grupos or [],
                    "fecha_ultima_actualizacion": row.fecha_ultima_actualizacion
                })

            total_paginas = (
                (total_registros + por_pagina - 1) // por_pagina
                if total_registros > 0 else 0
            )

            return {
                "rfcs": rfcs_list,
                "total": total_registros,
                "pagina": pagina,
                "por_pagina": por_pagina,
                "total_paginas": total_paginas
            }

        except Exception as e:
            logger.error(f"Error obteniendo RFCs paginados del tenant {tenant_id}: {e}")
            return {
                "rfcs": [],
                "total": 0,
                "pagina": pagina,
                "por_pagina": por_pagina,
                "total_paginas": 0
            }
