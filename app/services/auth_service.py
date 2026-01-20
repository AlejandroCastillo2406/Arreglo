"""
Servicio de autenticación de usuarios
"""
from typing import Optional, Dict, Any, Tuple
from sqlalchemy.orm import Session
from sqlalchemy.orm import joinedload
from app.models.rol_pantalla import RolPantalla
from app.models.rol_funcion import RolFuncion
from datetime import datetime, timedelta
import uuid
import app.factories.service_factory as service_factory
from app.models.usuario import Usuario
from app.models.tenant import Tenant
from app.models.plan import Plan
from app.models.rol import Rol
from datetime import timedelta
from app.core.security import create_access_token
from app.core.timezone import get_mexico_time_naive
from app.repositories.usuario_repository import UsuarioRepository
from app.dto.auth_dto import (
    RegisterRequest, 
    LoginRequest, 
    LoginResponse, 
    TokenResponse,
    UserResponse,
    ChangePasswordRequest,
    CreateUserRequest,
    UpdateProfileRequest
)
from app.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    validate_password_strength,
    SecurityUtils
)
from app.core.config import settings
from app.core.logging import logger
from app.services.email_service import email_service


class AuthService:
    """Servicio para gestión de autenticación"""
    
    def __init__(self, db: Session):
        self.db = db
        self.usuario_repo = UsuarioRepository(db)
#agregue esto
    def register_user(self, request: RegisterRequest) -> UserResponse:
        if self.usuario_repo.email_exists(request.email):
            raise ValueError(f"El email {request.email} ya está registrado")

        is_valid, error_msg = validate_password_strength(request.password)
        if not is_valid:
            raise ValueError(error_msg)

        try:
            password_hash = hash_password(request.password)

            usuario = Usuario(
                tenant_id=None,
                email=request.email.lower(),
                nombre=request.nombre,
                apellidos=request.apellidos,
                telefono=request.telefono,
                password_hash=password_hash,
                rol_id=None,
                estado="active",
                email_verificado=False,
                activo=True
            )

            self.db.add(usuario)
            self.db.flush() 
            self.db.refresh(usuario)
            tenant_service = service_factory.create_tenant_service()

            tenant_data = {
                "tipo_persona": request.tipo_persona, 
                "rfc": request.rfc,
                "nombre_comercial": request.nombre_comercial,
                "razon_social": request.razon_social,
                "plan_id": request.plan_id
            }

            tenant = tenant_service.create_tenant_for_user(
                session=self.db,
                user_id=usuario.id,
                tenant_data=tenant_data
            )

            if not tenant:
                raise ValueError("Error creando el tenant para el usuario")

            self.db.refresh(usuario)
            verification_token = self._generar_token_verificacion_email(
                user_id=usuario.id,
                email=usuario.email
            )
            email_service.enviar_correo_verificacion(
                email=usuario.email,
                nombre=usuario.nombre,
                token_verificacion=verification_token,
                frontend_url=settings.FRONTEND_URL
            )
            self.db.commit()

            return UserResponse(
                id=usuario.id,
                tenant_id=tenant.id,
                tenant_api_key=tenant.api_key,
                email=usuario.email,
                nombre=usuario.nombre,
                apellidos=usuario.apellidos,
                telefono=usuario.telefono,
                rol_id=usuario.rol_id,
                estado=usuario.estado,
                email_verificado=usuario.email_verificado,
                ultimo_acceso=usuario.ultimo_acceso,
                created_at=usuario.created_at
            )

        except Exception as e:
            self.db.rollback()
            logger.error(f"Error en register + tenant: {e}")
            raise ValueError(f"Ocurrió un error durante el registro: {e}")

    def login(self, request: LoginRequest) -> LoginResponse:
        resultado = self.db.query(
            Usuario.id,
            Usuario.email,
            Usuario.nombre,
            Usuario.apellidos,
            Usuario.telefono,
            Usuario.password_hash,
            Usuario.activo,
            Usuario.estado,
            Usuario.tenant_id,
            Usuario.rol_id,
            Usuario.email_verificado,
            Usuario.ultimo_acceso,
            Usuario.created_at,
            Tenant.api_key,
            Tenant.plan_id
        ).outerjoin(
            Tenant, Usuario.tenant_id == Tenant.id
        ).filter(
            Usuario.email == request.email.lower()
        ).first()

        if not resultado:
            raise ValueError("Email o password incorrectos")

        (
            user_id,
            email,
            nombre,
            apellidos,
            telefono,
            password_hash,
            activo,
            estado,
            tenant_id,
            rol_id,
            email_verificado,
            ultimo_acceso,
            created_at,
            tenant_api_key,
            plan_id
        ) = resultado

        if not activo or estado != "active":
            raise ValueError("Usuario bloqueado o inactivo. Contacte al administrador")

        if not verify_password(request.password, password_hash):
            raise ValueError("Email o password incorrectos")
        fecha_acceso = get_mexico_time_naive()

        access_token = create_access_token({
            "sub": str(user_id),
            "email": email,
            "tenant_id": str(tenant_id),
            "plan_id": plan_id,
            "type": "access"
        })

        refresh_token = create_refresh_token({
            "sub": str(user_id),
            "type": "refresh"
        })
        self.db.query(Usuario).filter(
            Usuario.id == user_id
        ).update(
            {"ultimo_acceso": fecha_acceso},
            synchronize_session=False
        )
        user_response = UserResponse(
            id=user_id,
            tenant_api_key=tenant_api_key,
            email=email,
            nombre=nombre,
            apellidos=apellidos,
            telefono=telefono,
            rol_id=rol_id,
            estado=estado,
            email_verificado=email_verificado,
            ultimo_acceso=fecha_acceso,
            created_at=created_at
        )

        return LoginResponse(
            user=user_response,
            tenant_id=tenant_id,
            plan_id=plan_id,
            access_token=access_token,
            refresh_token=refresh_token,
            token_type="bearer",
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        )

    
    def refresh_access_token(self, refresh_token: str) -> TokenResponse:
        """
        Renueva el access token usando un refresh token válido
        
        Args:
            refresh_token: Refresh token JWT
            
        Returns:
            Nuevo access token
            
        Raises:
            ValueError: Si el refresh token es inválido
        """
        payload = decode_token(refresh_token)
        
        if not payload or payload.get("type") != "refresh":
            raise ValueError("Refresh token inválido")
        
        user_id = payload.get("sub")
        if not user_id:
            raise ValueError("Refresh token inválido")
        usuario = self.usuario_repo.get(uuid.UUID(user_id))
        if not usuario or not usuario.activo or usuario.estado != "active":
            raise ValueError("Usuario no encontrado o bloqueado")
        token_data = {
            "sub": str(usuario.id),
            "email": usuario.email,
            "tenant_id": str(usuario.tenant_id) if usuario.tenant_id else None
        }
        
        access_token = create_access_token(token_data)
        
        logger.info(f"Access token renovado para usuario: {usuario.email}")
        
        return TokenResponse(
            access_token=access_token,
            refresh_token=refresh_token, 
            token_type="bearer",
            expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
        )
    
    def change_password(self, user_id: uuid.UUID, request: ChangePasswordRequest) -> bool:
        """
        Cambia el password de un usuario
        
        Args:
            user_id: ID del usuario
            request: Datos del cambio de password
            
        Returns:
            True si se cambió exitosamente
            
        Raises:
            ValueError: Si el password actual es incorrecto o el nuevo es débil
        """
        usuario = self.usuario_repo.get(user_id)
        if not usuario:
            raise ValueError("Usuario no encontrado")
        if not verify_password(request.old_password, usuario.password_hash):
            logger.warning(f"Intento de cambio de password con password actual incorrecto: {usuario.email}")
            raise ValueError("Password actual incorrecto")
        is_valid, error_msg = validate_password_strength(request.new_password)
        if not is_valid:
            raise ValueError(error_msg)
        if verify_password(request.new_password, usuario.password_hash):
            raise ValueError("El nuevo password debe ser diferente al actual")
        new_password_hash = hash_password(request.new_password)
        self.usuario_repo.update_password(user_id, new_password_hash)
        
        logger.info(f"Password cambiado exitosamente para usuario: {usuario.email}")
        
        return True
    
    def create_user_for_tenant(self, request: CreateUserRequest, tenant_id: uuid.UUID, created_by: uuid.UUID) -> UserResponse:
        """
        Crea un nuevo usuario para un tenant (solo administradores)
        
        Args:
            request: Datos del usuario a crear
            tenant_id: ID del tenant al que se vinculará el usuario
            created_by: ID del usuario administrador que crea el usuario (auditoría)
            
        Returns:
            UserResponse con datos del usuario creado
            
        Raises:
            ValueError: Si el email ya existe, límite de usuarios alcanzado, o rol inválido
        """
        if self.usuario_repo.email_exists(request.email):
            raise ValueError(f"El email {request.email} ya está registrado")
        is_valid, error_msg = validate_password_strength(request.password)
        if not is_valid:
            raise ValueError(error_msg) 
        from sqlalchemy.orm import joinedload
        tenant = self.db.query(Tenant).options(
            joinedload(Tenant.plan)
        ).filter(Tenant.id == tenant_id).first()
        if not tenant:
            raise ValueError("Tenant no encontrado")
        if tenant.plan:
            usuarios_count = self.db.query(Usuario).filter(
                Usuario.tenant_id == tenant_id,
                Usuario.activo == True
            ).count()
            if not tenant.plan.puede_agregar_usuario(usuarios_count):
                limite_usuarios = tenant.plan.limite_usuarios if tenant.plan.limite_usuarios else "ilimitado"
                raise ValueError(
                    f"Límite de usuarios alcanzado. El plan permite {limite_usuarios} usuarios "
                    f"y ya tienes {usuarios_count} usuarios activos."
                )
        rol_id = request.rol_id
        if rol_id:
            rol = self.db.query(Rol).filter(Rol.id == rol_id).first()
            if not rol:
                raise ValueError("El rol especificado no existe")
        else:
            rol_viewer = self.db.query(Rol).filter(Rol.nombre == "viewer").first()
            if not rol_viewer:
                raise ValueError("Rol 'viewer' no encontrado. Ejecuta: python crear_roles.py")
            rol_id = rol_viewer.id
        
        try:
            password_hash = hash_password(request.password)
            usuario = Usuario(
                tenant_id=tenant_id,
                email=request.email.lower(),
                nombre=request.nombre,
                apellidos=request.apellidos,
                telefono=request.telefono,
                password_hash=password_hash,
                rol_id=rol_id,
                estado="active",
                email_verificado=False,
                activo=True,
                created_by=created_by  
            )
            
            self.db.add(usuario)
            self.db.flush()  # Flush para obtener el ID del usuario
            self.db.refresh(usuario)
            
            # Asignar grupos si se proporcionaron
            if request.grupos and len(request.grupos) > 0:
                from app.models.grupo import Grupo
                grupos_validos = {
                    g.nombre for g in self.db.query(Grupo).filter(
                        Grupo.tenant_id == tenant_id
                    ).all()
                }
                grupos_normalizados = []
                for g in request.grupos:
                    g_norm = g.strip()
                    if g_norm not in grupos_validos:
                        logger.warning(
                            f"Grupo '{g_norm}' no existe en tenant {tenant_id}, "
                            f"ignorándolo al crear usuario {usuario.email}"
                        )
                        continue
                    grupos_normalizados.append(g_norm)
                usuario.grupos = sorted(set(grupos_normalizados))
            
            self.db.commit()
            self.db.refresh(usuario)
            
            logger.info(
                f"Usuario {usuario.email} creado exitosamente para tenant {tenant_id} "
                f"por usuario {created_by} (rol_id: {rol_id}, grupos: {usuario.grupos})"
            )
            try:
                token_verificacion = self._generar_token_verificacion_email(usuario.id, usuario.email)
                nombre_completo = f"{usuario.nombre} {usuario.apellidos or ''}".strip() or usuario.nombre
                email_enviado = email_service.enviar_correo_verificacion(
                    email=usuario.email,
                    nombre=nombre_completo,
                    token_verificacion=token_verificacion,
                    frontend_url=settings.FRONTEND_URL
                )
                
                if email_enviado:
                    logger.info(f"✅ Correo de verificación enviado a {usuario.email}")
                else:
                    logger.warning(f"⚠️ No se pudo enviar correo de verificación a {usuario.email}")
            except Exception as e:
                logger.error(f"Error enviando correo de verificación a {usuario.email}: {str(e)}")
            tenant_api_key = tenant.api_key if tenant else None
            return UserResponse(
                id=usuario.id,
                tenant_api_key=tenant_api_key,
                email=usuario.email,
                nombre=usuario.nombre,
                apellidos=usuario.apellidos,
                telefono=usuario.telefono,
                rol_id=usuario.rol_id,
                estado=usuario.estado,
                email_verificado=usuario.email_verificado,
                ultimo_acceso=usuario.ultimo_acceso,
                created_at=usuario.created_at
            )
            
        except Exception as e:
            self.db.rollback()
            logger.error(f"Error al crear usuario para tenant: {e}")
            raise ValueError(f"Error al crear el usuario: {str(e)}")
    
    def _generar_token_verificacion_email(self, user_id: uuid.UUID, email: str) -> str:
        """
        Genera un token JWT para verificación de email (expira en 24 horas)
        
        Args:
            user_id: ID del usuario
            email: Email del usuario
            
        Returns:
            Token JWT codificado
        """
        token_data = {
            "sub": str(user_id),
            "email": email,
            "type": "email_verification"
        }
        expires_delta = timedelta(hours=24)
        return create_access_token(token_data, expires_delta=expires_delta)
    
    def verificar_email(self, token: str) -> Tuple[bool, str]:
        """
        Verifica el email de un usuario usando un token JWT
        
        Args:
            token: Token JWT de verificación
            
        Returns:
            Tupla (exitoso, mensaje)
        """
        try:
            payload = decode_token(token)
            
            if not payload:
                return False, "Token inválido o expirado"
            if payload.get("type") != "email_verification":
                return False, "Token no es válido para verificación de email"
            user_id_str = payload.get("sub")
            email_token = payload.get("email")
            
            if not user_id_str:
                return False, "Token inválido: no contiene información de usuario"
            
            try:
                user_id = uuid.UUID(user_id_str)
            except ValueError:
                return False, "Token inválido: ID de usuario no válido"
            usuario = self.usuario_repo.get(user_id)
            
            if not usuario:
                return False, "Usuario no encontrado"
            if usuario.email.lower() != email_token.lower():
                return False, "El email del token no coincide con el del usuario"
            if usuario.email_verificado:
                return True, "El email ya estaba verificado"
            self.usuario_repo.verify_email(user_id)
            
            logger.info(f"✅ Email verificado para usuario {usuario.email} (ID: {user_id})")
            return True, "Email verificado exitosamente"
            
        except Exception as e:
            logger.error(f"Error verificando email: {str(e)}")
            return False, f"Error al verificar el email: {str(e)}"
    
     
    def get_current_user(self, token: str) -> Optional[Usuario]:
        """
        Obtiene el usuario actual desde un access token
        
        Args:
            token: JWT access token
            
        Returns:
            Usuario o None si el token es inválido
        """
        payload = decode_token(token)
        
        if not payload or payload.get("type") != "access":
            return None
        
        user_id = payload.get("sub")
        if not user_id:
            return None
        
        usuario = self.usuario_repo.get_with_permissions(uuid.UUID(user_id))
        
        if not usuario or not usuario.activo or usuario.estado != "active":
            return None
        
        return usuario
    
    def update_profile(self, user_id: uuid.UUID, data: UpdateProfileRequest) -> Usuario:
        user = self.db.query(Usuario).filter(Usuario.id == user_id).first()

        if not user:
            raise ValueError("Usuario no encontrado")
        if data.nombre is not None:
            user.nombre = data.nombre
        if data.apellidos is not None:
            user.apellidos = data.apellidos
        if data.telefono is not None:
            user.telefono = data.telefono

        self.db.commit()
        self.db.refresh(user)
        return user
    
    def send_password_reset_email(self, email: str):
        user = self.db.query(Usuario).filter(Usuario.email == email).first()
        if not user:
            return 
        reset_token = SecurityUtils.create_access_token(
            data={
                "sub": str(user.id),
                "type": "password_reset"
            },
            expires_delta=timedelta(minutes=15)
        )
        frontend_reset_url = settings.FRONTEND_RESET_PASSWORD_URL.rstrip("/")
        email_service.enviar_correo_recuperacion_password(
            email=email,
            nombre=user.nombre,
            token_recuperacion=reset_token,
            frontend_url=frontend_reset_url
        )

    def reset_password(self, token: str, new_password: str):
        payload = decode_token(token)

        if not payload or payload.get("type") != "password_reset":
            raise ValueError("Token inválido o expirado")

        user_id = payload.get("sub")
        if not user_id:
            raise ValueError("Token inválido")

        user = self.db.query(Usuario).filter(
            Usuario.id == uuid.UUID(user_id)
        ).first()

        if not user:
            raise ValueError("Usuario no encontrado")

        is_valid, error_msg = validate_password_strength(new_password)
        if not is_valid:
            raise ValueError(error_msg)

        user.password_hash = hash_password(new_password)
        self.db.commit()

    def resend_verification_email(self, tenant_id: str, email: str) -> bool:
            try:
                tenant_uuid = uuid.UUID(str(tenant_id))
            except ValueError:
                raise ValueError("tenant_id inválido")

            usuario = (
                self.db.query(Usuario)
                .filter(
                    Usuario.tenant_id == tenant_uuid,
                    Usuario.email == email.lower()
                )
                .first()
            )

            if not usuario:
                raise ValueError("Usuario no encontrado para ese tenant")

            if usuario.email_verificado:
                raise ValueError("El email ya está verificado")

            token = self._generar_token_verificacion_email(
                user_id=usuario.id,
                email=usuario.email
            )

            email_service.enviar_correo_verificacion(
                email=usuario.email,
                nombre=usuario.nombre,
                token_verificacion=token,
                frontend_url=settings.FRONTEND_URL
            )

            return True