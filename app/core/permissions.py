from fastapi import Depends
from app.core.plan_guard import require_plan_vigente
from app.core.role_guard import require_role_permission
from app.core.feature_guard import require_function

def protect(funcion: str):
    return [
        #Depends(require_plan_vigente()),
        Depends(require_function(funcion))
    ]
