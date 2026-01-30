from sqlalchemy.orm import Session
from app.models.versiones_fuentes import VersionesFuentes
from app.dto.versiones_fuentes_dto import VersionFuenteCreateDTO

class VersionesFuentesRepository:

    def __init__(self, db: Session):
        self.db = db

    def get_all(self):
        return (
            self.db.query(VersionesFuentes)
            .order_by(VersionesFuentes.fecha_detectada.desc())
            .all()
        )

    def get_by_id(self, version_id: int):
        return (
            self.db.query(VersionesFuentes)
            .filter(VersionesFuentes.id == version_id)
            .first()
        )

    def get_by_fuente(self, fuente: str):
        return (
            self.db.query(VersionesFuentes)
            .filter(VersionesFuentes.fuente == fuente)
            .order_by(VersionesFuentes.fecha_detectada.desc())
            .all()
        )

    def create(self, data: VersionFuenteCreateDTO):
        item = VersionesFuentes(**data.dict())
        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)
        return item
    def get_by_fuente_version(self, fuente: str, version: str):
        return self.db.query(VersionesFuentes).filter(
            VersionesFuentes.fuente == fuente,
            VersionesFuentes.version == version
        ).first()

