from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session
from loguru import logger
from app.core.database import get_db
from app.core.auth import get_current_active_user
from app.models.rol_funcion import RolFuncion
from app.models.funcion import Funcion


def require_function(required_function: str):
    def checker(
        user = Depends(get_current_active_user),
        db: Session = Depends(get_db)
    ):
        rows = (
            db.query(Funcion.codigo)
            .join(RolFuncion, RolFuncion.funcion_id == Funcion.id)
            .filter(RolFuncion.rol_id == user.rol_id)
            .all()
        )

        funciones_rol = [codigo for (codigo,) in rows]
        if required_function not in funciones_rol:
            raise HTTPException(
                status_code=403,
                detail=f"Tu rol no incluye la función: {required_function}"
            )

        return user

    return checker
