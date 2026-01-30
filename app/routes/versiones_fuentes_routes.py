from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.dto.versiones_fuentes_dto import VersionFuenteDownloadDTO
from app.services.versiones_fuentes_service import VersionesFuentesService
from app.core.database import get_db
from app.services.versiones_fuentes_service import VersionesFuentesService
from app.dto.versiones_fuentes_dto import (
    VersionFuenteCreateDTO,
    VersionFuenteResponseDTO
)
from fastapi.responses import StreamingResponse

router = APIRouter(
    prefix="/versiones-fuentes",
    tags=["Versiones Fuentes"]
)

@router.get("/", response_model=list[VersionFuenteResponseDTO])
def get_versiones(db: Session = Depends(get_db)):
    service = VersionesFuentesService(db)
    return service.get_all()


@router.post("/download")
def download_version(
    payload: VersionFuenteDownloadDTO,
    db: Session = Depends(get_db)
):
    service = VersionesFuentesService(db)
    result = service.download_by_fuente_version(
        payload.fuente,
        payload.version
    )

    return StreamingResponse(
        result["stream"],
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{result["filename"]}"'
        }
    )
