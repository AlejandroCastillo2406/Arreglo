"""
Rutas de autenticación de usuarios
"""
from loguru import logger
from fastapi import APIRouter, Depends, HTTPException, status, Query
from typing import List
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.auth import get_current_user, get_current_active_user
from app.core.permissions import protect
from app.models.usuario import Usuario
from app.services.auth_service import AuthService
from app.models.tenant_proveedor import TenantProveedor
from app.dto.conciliacion_dto import GrupoSimpleResponse
from app.models.grupo import Grupo
from app.dto.plan_dto import PlanResponseDTO
from uuid import UUID
from fastapi import Path
from app.dto.auth_dto import (
    RegisterRequest,
    LoginRequest,
    LoginResponse,
    RefreshTokenRequest,
    TokenResponse,
    UserResponse,
    ChangePasswordRequest,
    CreateUserRequest,
    UpdateProfileRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,UpdateUserRequest,UserWithGroupsResponse,UserWithPantallasResponse, AsignarGruposUsuarioDTO
)

router = APIRouter(
    prefix="/auth",
    tags=["Autenticación"]
)


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar nuevo usuario",
    description="Crea una cuenta de usuario nueva. Simple y directo."
)
async def register(
    request: RegisterRequest,
    db: Session = Depends(get_db)
):
    """
    Registra un nuevo usuario en el sistema
    
    - **email**: Email único del usuario
    - **password**: Password (mínimo 8 caracteres, debe incluir mayúsculas, minúsculas, números y caracteres especiales)
    - **nombre**: Nombre del usuario
    - **apellidos**: Apellidos (opcional)
    - **telefono**: Teléfono (opcional)
    
    **Retorna:**
    - Datos del usuario creado
    
    Después del registro, usa `/auth/login` para obtener tus tokens de autenticación.
    """
    try:
        auth_service = AuthService(db)
        return auth_service.register_user(request)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al registrar usuario: {str(e)}"
        )


@router.post(
    "/login",
    response_model=LoginResponse,
    summary="Iniciar sesión",
    description="Autentica un usuario y devuelve tokens JWT (access y refresh)"
)
async def login(
    request: LoginRequest,
    db: Session = Depends(get_db)
):
    """
    Inicia sesión de un usuario
    
    - **email**: Email del usuario
    - **password**: Password del usuario
    
    Retorna:
    - **user**: Datos del usuario autenticado
    - **access_token**: Token JWT para acceder a recursos protegidos (válido 30 minutos)
    - **refresh_token**: Token para renovar el access token (válido 7 días)
    - **token_type**: Tipo de token (bearer)
    - **expires_in**: Segundos hasta expiración del access token
    """
    try:
        auth_service = AuthService(db)
        login_response = auth_service.login(request)
        # Commit explícito al final (más eficiente)
        db.commit()
        return login_response
    except ValueError as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(e)
        )
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al iniciar sesión: {str(e)}"
        )


@router.post(
    "/refresh",
    response_model=TokenResponse,
    summary="Renovar access token",
    description="Genera un nuevo access token usando un refresh token válido"
)
async def refresh_token(
    request: RefreshTokenRequest,
    db: Session = Depends(get_db)
):
    """
    Renueva el access token
    
    - **refresh_token**: Refresh token válido obtenido en el login
    
    Retorna un nuevo access token. El refresh token se mantiene igual.
    """
    try:
        auth_service = AuthService(db)
        token_response = auth_service.refresh_access_token(request.refresh_token)
        return token_response
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al renovar token: {str(e)}"
        )


@router.get(
    "/me",
    response_model=UserWithPantallasResponse
)
async def get_me(
    current_user: Usuario = Depends(get_current_active_user)
):

    tenant_api_key = (
        current_user.tenant.api_key
        if current_user.tenant_id and current_user.tenant
        else None
    )
    pantallas = (
        [rp.pantalla.nombre for rp in current_user.rol.pantallas]
        if current_user.rol
        else []
    )

    if current_user.rol and (current_user.rol.nombre or "").strip().lower() == "editor":
        pantallas = [
            p
            for p in pantallas
            if str(p).strip().upper() != "RFC Y GESTION"
        ]
    grupos = []
    if (
        current_user.rol
        and current_user.rol.nombre != "admin"
        and current_user.tenant
        and current_user.grupos
    ):
        grupos = [
            g.nombre
            for g in current_user.tenant.grupos
            if g.nombre in current_user.grupos
        ]

    plan = None
    if current_user.tenant and current_user.tenant.plan:
        tenant = current_user.tenant
        plan_model = tenant.plan

        plan = PlanResponseDTO(
            id=plan_model.id,
            nombre=plan_model.nombre,
            descripcion=plan_model.descripcion,
            limite_proveedores=plan_model.limite_proveedores,
            limite_usuarios=plan_model.limite_usuarios,
            conciliacion_automatica=plan_model.conciliacion_automatica,
            precio=float(plan_model.precio),
            activo=plan_model.activo,
            fecha_inicio_plan=tenant.fecha_inicio_plan,
            fecha_fin_plan=tenant.fecha_fin_plan
        )

    return UserWithPantallasResponse(
        id=current_user.id,
        email=current_user.email,
        nombre=current_user.nombre,
        apellidos=current_user.apellidos,
        telefono=current_user.telefono,
        tenant_api_key=tenant_api_key,
        rol_id=current_user.rol_id,
        estado=current_user.estado,
        email_verificado=current_user.email_verificado,
        ultimo_acceso=current_user.ultimo_acceso,
        created_at=current_user.created_at,
        pantallas=pantallas,
        grupos=grupos,
        plan=plan
    )





@router.post(
    "/change-password",
    status_code=status.HTTP_200_OK,
    summary="Cambiar password",
    description="Permite al usuario cambiar su password"
)
async def change_password(
    request: ChangePasswordRequest,
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """
    Cambia el password del usuario actual
    
    - **old_password**: Password actual
    - **new_password**: Nuevo password (debe cumplir políticas de seguridad)
    
    Requiere autenticación con Bearer token.
    """
    try:
        auth_service = AuthService(db)
        auth_service.change_password(current_user.id, request)
        return {
            "message": "Password cambiado exitosamente",
            "success": True
        }
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al cambiar password: {str(e)}"
        )


@router.post(
    "/logout",
    status_code=status.HTTP_200_OK,
    summary="Cerrar sesión",
    description="Invalida el token actual "
)
async def logout(
    current_user: Usuario = Depends(get_current_user)
):
    """
    Cierra la sesión del usuario actual
    
    Nota: En una implementación JWT básica, el cierre de sesión se maneja en el cliente
    eliminando los tokens. Para una invalidación real, se requeriría una blacklist de tokens.
    
    Requiere autenticación con Bearer token.
    """
    return {
        "message": "Sesión cerrada exitosamente",
        "success": True,
        "user_id": str(current_user.id)
    }

@router.put(
    "/users/{user_id}",
    response_model=UserResponse,
    summary="Editar usuario del tenant",
    description="Solo administradores y owners pueden editar usuarios dentro de su tenant"
)
async def update_user(
    request: UpdateUserRequest,  
    user_id: UUID = Path(..., description="UUID del usuario a editar"),
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    if current_user.rol.nombre not in ["owner", "admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo owners y administradores pueden editar usuarios"
        )
    user = db.query(Usuario).filter(Usuario.id == str(user_id)).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado"
        )
    if user.tenant_id != current_user.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No puedes editar usuarios de otro tenant"
        )

    for field, value in request.model_dump(exclude_none=True).items():
        setattr(user, field, value)

    db.commit()
    db.refresh(user)

    return user

@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Eliminar usuario del tenant",
    description="Solo owners pueden eliminar admins. Los admins solo pueden eliminar usuarios comunes."
)
async def delete_user(
    user_id: UUID = Path(..., description="UUID del usuario a eliminar"),
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):

    if current_user.rol.nombre not in ["owner", "admin"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Solo owners y administradores pueden eliminar usuarios"
        )

    if str(user_id) == str(current_user.id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No puedes eliminar tu propio usuario"
        )
    user = db.query(Usuario).filter(Usuario.id == str(user_id)).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Usuario no encontrado"
        )

    if user.tenant_id != current_user.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="No puedes eliminar usuarios de otro tenant"
        )
    if current_user.rol.nombre == "admin" and user.rol.nombre in ["admin", "owner"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Un administrador no puede eliminar a otro administrador ni a un owner"
        )

    try:
        db.delete(user)
        db.commit()
        return

    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Error interno al eliminar el usuario"
        )

    
@router.put(
    "/users/{user_id}/grupos",
    summary="Asignar grupos a un usuario",
)
async def asignar_grupos_usuario(
    user_id: UUID,
    request: AsignarGruposUsuarioDTO,
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    if current_user.rol.nombre not in ["owner", "admin"]:
        raise HTTPException(403, "Solo owner y admin pueden asignar grupos")
    usuario = db.query(Usuario).filter(
        Usuario.id == str(user_id),
        Usuario.tenant_id == current_user.tenant_id
    ).first()

    if not usuario:
        raise HTTPException(404, "Usuario no encontrado")
    grupos_validos = {
        g.nombre for g in db.query(Grupo).filter(
            Grupo.tenant_id == current_user.tenant_id
        ).all()
    }
    grupos_normalizados = []
    for g in request.grupos:
        g_norm = g.strip()
        if g_norm not in grupos_validos:
            raise HTTPException(400, f"El grupo '{g_norm}' no existe")
        grupos_normalizados.append(g_norm)
    usuario.grupos = sorted(set(grupos_normalizados))

    db.commit()
    db.refresh(usuario)

    return {
        "message": "Grupos asignados correctamente",
        "grupos": usuario.grupos
    }

@router.delete(
    "/users/{user_id}/grupos/{grupo}",
    summary="Eliminar un grupo del usuario",
    description="Quita solo un grupo asignado al usuario sin afectar los demás."
)
async def eliminar_grupo_usuario(
    user_id: UUID,
    grupo: str,
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    if current_user.rol.nombre not in ["owner", "admin"]:
        raise HTTPException(
            status_code=403,
            detail="Solo owners y administradores pueden modificar grupos de usuarios"
        )
    usuario = db.query(Usuario).filter(
        Usuario.id == str(user_id),
        Usuario.tenant_id == current_user.tenant_id
    ).first()

    if not usuario:
        raise HTTPException(
            status_code=404,
            detail="Usuario no encontrado"
        )
    grupo = grupo.strip()
    grupos_actuales = usuario.grupos or []

    if grupo not in grupos_actuales:
        raise HTTPException(
            status_code=400,
            detail=f"El usuario no tiene asignado el grupo '{grupo}'"
        )
    usuario.grupos = [g for g in grupos_actuales if g != grupo]

    db.commit()
    db.refresh(usuario)

    return {
        "message": f"Grupo '{grupo}' eliminado del usuario",
        "grupos_restantes": usuario.grupos
    }

@router.get(
    "/users",
    response_model=List[UserWithGroupsResponse],dependencies=protect("user:view"),
    summary="Listar usuarios del tenant con sus grupos asignados",
    description="Devuelve los usuarios del tenant con los grupos que tienen asignados."
)
async def list_users_with_groups(
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    if not current_user.tenant_id:
        raise HTTPException(
            status_code=400,
            detail="No tienes un tenant asignado."
        )

    users = (
        db.query(Usuario)
        .filter(
            Usuario.tenant_id == current_user.tenant_id,
            Usuario.id != current_user.id,
            ~Usuario.rol.has(nombre="owner")
        )
        .all()
    )

    return [
        UserWithGroupsResponse(
            id=str(u.id),
            email=u.email,
            nombre=u.nombre,
            apellidos=u.apellidos,
            telefono=u.telefono,
            rol_id=u.rol_id,
            estado=u.estado,
            ultimo_acceso=u.ultimo_acceso,
            grupos=u.grupos or []
        )
        for u in users
    ]

@router.post(
    "/create-user",dependencies=protect("user:create"),
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear usuario para el tenant",
    description="Crea un nuevo usuario vinculado directamente al tenant del administrador con auditoría completa"
)
async def create_user(
    request: CreateUserRequest,
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """
    Crea un nuevo usuario para el tenant del administrador
    
    **Solo administradores y owners pueden crear usuarios.**
    El usuario se crea directamente vinculado al tenant del administrador.
    
    - **email**: Email único del usuario
    - **password**: Password del usuario (mínimo 8 caracteres, debe cumplir políticas de seguridad)
    - **nombre**: Nombre del usuario
    - **apellidos**: Apellidos (opcional)
    - **telefono**: Teléfono (opcional)
    - **rol_id**: ID del rol a asignar (opcional, por defecto 'viewer')
    
    **Validaciones:**
    - El administrador debe tener permisos para crear usuarios (admin/owner)
    - El tenant debe tener capacidad disponible según su plan
    - El email no debe estar en uso
    - Se registra auditoría (quién lo creó, cuándo)
    
    **Retorna:**
    - Datos del usuario creado con información de auditoría
    
    Requiere autenticación con Bearer token.
    """
    try:
        if not current_user.tenant_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Debes tener un tenant para crear usuarios"
            )
        
        if not current_user.puede_invitar_usuarios():
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="No tienes permisos para crear usuarios. Solo administradores y owners pueden hacerlo."
            )
        
        auth_service = AuthService(db)
        return auth_service.create_user_for_tenant(
            request=request,
            tenant_id=current_user.tenant_id,
            created_by=current_user.id
        )
    except HTTPException:
        raise
    except ValueError as e:
        logger.warning(f"create-user 400: {e}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al crear usuario: {str(e)}"
        )


@router.get(
    "/verificar-email",
    status_code=status.HTTP_200_OK,
    summary="Verificar email",
    description="Verifica el email de un usuario usando un token de verificación (retorna JSON para el frontend)"
)
async def verificar_email(
    token: str = Query(..., description="Token de verificación de email"),
    db: Session = Depends(get_db)
):
    """
    Verifica el email de un usuario usando un token de verificación.
    
    Este endpoint es llamado por el frontend cuando el usuario hace clic en el link
    de verificación que se envía por correo electrónico.
    
    **Parámetros:**
    - token: Token JWT de verificación recibido por correo
    
    **Retorna JSON:**
    - success: True si se verificó exitosamente
    - message: Mensaje de éxito o error
    - verified: True si el email está verificado
    """
    try:
        auth_service = AuthService(db)
        exitoso, mensaje = auth_service.verificar_email(token)
        
        if exitoso:
            return {
                "success": True,
                "message": mensaje,
                "verified": True
            }
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=mensaje
            )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al verificar email: {str(e)}"
        )
@router.put(
    "/me",
    response_model=UserResponse,
    summary="Actualizar perfil del usuario",
    description="Permite al usuario autenticado actualizar su nombre, apellidos o teléfono"
)
async def update_profile(
    request: UpdateProfileRequest,
    current_user: Usuario = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    """
    Actualiza el perfil del usuario autenticado.

    Requiere:
    - Bearer Token (JWT de acceso)
    """

    try:
        auth_service = AuthService(db)
        updated_user = auth_service.update_profile(current_user.id, request)

        tenant_api_key = (
            updated_user.tenant.api_key 
            if updated_user.tenant_id and updated_user.tenant 
            else None
        )

        return UserResponse(
            id=updated_user.id,
            tenant_api_key=tenant_api_key,
            email=updated_user.email,
            nombre=updated_user.nombre,
            apellidos=updated_user.apellidos,
            telefono=updated_user.telefono,
            rol_id=updated_user.rol_id,
            estado=updated_user.estado,
            email_verificado=updated_user.email_verificado,
            ultimo_acceso=updated_user.ultimo_acceso,
            created_at=updated_user.created_at
        )
    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error al actualizar perfil: {str(e)}"
        )

@router.post(
    "/reset-password",
    status_code=status.HTTP_200_OK,
    summary="Restablecer contraseña",
    description="Permite al usuario establecer una nueva contraseña usando un token válido"
)
async def reset_password(
    request: ResetPasswordRequest,
    db: Session = Depends(get_db)
):
    try:
        auth_service = AuthService(db)
        auth_service.reset_password(request.token, request.new_password)

        return {
            "message": "Contraseña actualizada exitosamente",
            "success": True
        }
    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error al restablecer contraseña: {str(e)}"
        )
@router.post(
    "/forgot-password",
    status_code=status.HTTP_200_OK,
    summary="Solicitar recuperación de contraseña",
    description="Envía un email con un token para restablecer la contraseña"
)
async def forgot_password(
    request: ForgotPasswordRequest,
    db: Session = Depends(get_db)
):
    try:
        auth_service = AuthService(db)
        auth_service.send_password_reset_email(request.email)
        return {
            "message": "Si el email existe, se ha enviado un enlace de recuperación",
            "success": True
        }
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error al procesar la solicitud: {str(e)}"
        )
    
@router.post(
    "/resend-verification",
    status_code=status.HTTP_200_OK,
    summary="Reenviar correo de verificación",
    description="Envía nuevamente el correo de verificación para un usuario del tenant actual."
)
async def resend_verification_email(
    email: str,
    user = Depends(get_current_active_user),
    db: Session = Depends(get_db)
):
    try:
        tenant_id = user.tenant_id   

        auth_service = AuthService(db)
        auth_service.resend_verification_email(tenant_id, email)

        return {"message": "Correo de verificación reenviado correctamente."}

    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error al reenviar correo: {str(e)}"
        )
