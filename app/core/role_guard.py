from fastapi import Depends, HTTPException
from loguru import logger
from app.core.auth import get_current_active_user


def require_role_permission(pantalla: str, accion: str):
    """
    Valida que el rol del usuario tenga acceso a la pantalla requerida.
    IMPORTANTE:
    - pantalla se valida por el código de pantalla (string)
    - accion se ignora porque ya NO manejas permisos CRUD por pantalla
      (solo "puede_ver" se usaba antes)
    """

    def checker(user = Depends(get_current_active_user)):
        if pantalla not in user.pantallas:
            raise HTTPException(
                status_code=403,
                detail=f"No tienes acceso a la pantalla: {pantalla}"
            )
        return user

    return checker
