from fastapi import Depends, HTTPException
from sqlalchemy.orm import Session
from app.core.auth import get_current_active_user
from app.core.database import get_db
from app.core.timezone import get_mexico_time_naive
from app.models.tenant import Tenant
from datetime import datetime
from loguru import logger


def parse_pg_timestamp(value):
    """
    Convierte string -> datetime si es necesario.
    """
    if value is None:
        return None
    
    if isinstance(value, datetime):
        return value

    try:
        return datetime.fromisoformat(str(value))
    except Exception:
        try:
            return datetime.strptime(str(value), "%Y-%m-%d %H:%M:%S.%f")
        except:
            return datetime.strptime(str(value), "%Y-%m-%d %H:%M:%S")


def require_plan_vigente():
    def checker(
        user = Depends(get_current_active_user),
        db: Session = Depends(get_db)
    ):

        tenant = db.query(Tenant).filter(Tenant.id == user.tenant_id).first()

        if not tenant:
            raise HTTPException(403, "Tenant no encontrado")

        now = get_mexico_time_naive()
        if tenant.plan_id == 5:
            return user

        if tenant.fecha_inicio_plan and tenant.fecha_inicio_plan > now:
            raise HTTPException(
                status_code=403,
                detail="Tu plan aún no inicia"
            )
        if not tenant.fecha_fin_plan:
            raise HTTPException(
                status_code=403,
                detail="Plan inválido: falta fecha_fin_plan"
            )
        if tenant.fecha_fin_plan < now:
            raise HTTPException(
                status_code=403,
                detail="Tu plan ha expirado"
            )

        return user

    return checker