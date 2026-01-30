"""
Validaciones para cambio de plan de un Tenant.
Garantiza que el usuario no pueda bajar a un plan cuyos límites no soporta.
"""

from sqlalchemy.orm import Session
from sqlalchemy import text

from fastapi import HTTPException

from app.models.tenant import Tenant
from app.models.plan import Plan


def validar_cambio_de_plan(
    *,
    db: Session,
    tenant: Tenant,
    plan_actual: Plan,
    plan_nuevo: Plan
) -> None:
    """
    Valida si un tenant tiene permitido cambiar de plan considerando:
    - Límite de proveedores activos
    - Límite de usuarios activos
    - Evitar downgrade si excede límites

    Levanta HTTPException si el cambio NO es válido.
    """

    if plan_actual.id == plan_nuevo.id:
        raise HTTPException(
            status_code=409,
            detail="Ya tienes este plan contratado."
        )

    if plan_nuevo.limite_proveedores == 0 and plan_nuevo.limite_usuarios == 0:
        return
    proveedores_activos = db.execute(
        text("""
            SELECT COUNT(*)
            FROM test.tenant_proveedores
            WHERE tenant_id = :tenant_id
              AND activo = TRUE
        """),
        {"tenant_id": str(tenant.id)}
    ).scalar()

    usuarios_activos = db.execute(
        text("""
            SELECT COUNT(*)
            FROM test.usuarios
            WHERE tenant_id = :tenant_id
              AND activo = TRUE
        """),
        {"tenant_id": str(tenant.id)}
    ).scalar()
    if (
        plan_nuevo.limite_proveedores > 0 and
        proveedores_activos > plan_nuevo.limite_proveedores
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                f"No puedes cambiar al plan '{plan_nuevo.nombre}'. "
                f"Tienes {proveedores_activos} proveedores activos y el límite del plan es "
                f"{plan_nuevo.limite_proveedores}."
            )
        )
    if (
        plan_nuevo.limite_usuarios > 0 and
        usuarios_activos > plan_nuevo.limite_usuarios
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                f"No puedes cambiar al plan '{plan_nuevo.nombre}'. "
                f"Tienes {usuarios_activos} usuarios activos y el límite del plan es "
                f"{plan_nuevo.limite_usuarios}."
            )
        )

    if not tenant.activo:
        raise HTTPException(
            status_code=403,
            detail="Tu cuenta no está activa. No puedes cambiar de plan."
        )

    return
