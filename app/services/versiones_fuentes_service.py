import boto3
from typing import Optional, Dict, Any
from fastapi import HTTPException
from app.core.config import settings
from app.repositories.versiones_fuentes_repository import VersionesFuentesRepository


class VersionesFuentesService:

    def __init__(self, db):
        self.repo = VersionesFuentesRepository(db)

        self.s3_client = boto3.client(
            "s3",
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
            region_name=settings.AWS_REGION,
        )
    def get_all(self):
        return self.repo.get_all()

    def get_by_id(self, version_id: int):
        return self.repo.get_by_id(version_id)

    def get_by_fuente(self, fuente: str):
        return self.repo.get_by_fuente(fuente)

    def create(self, data):
        return self.repo.create(data)

    def download_by_fuente_version(self, fuente: str, version: str):
        """
        Resuelve automáticamente cualquier URI S3 presente en el payload
        y devuelve el archivo en streaming
        """
        vf = self.repo.get_by_fuente_version(fuente, version)

        if not vf:
            raise HTTPException(404, "No existe registro")

        if not vf.payload:
            raise HTTPException(400, "Registro sin payload")

        s3_uri = self._find_s3_uri(vf.payload)

        if not s3_uri:
            raise HTTPException(
                400,
                "No se encontró ninguna ruta S3 en el payload"
            )

        filename = (
            vf.payload.get("archivo")
            or s3_uri.split("/")[-1]
        )

        bucket, key = self._parse_s3_uri(s3_uri)

        try:
            obj = self.s3_client.get_object(
                Bucket=bucket,
                Key=key
            )
        except Exception as e:
            raise HTTPException(
                500,
                f"Error accediendo a S3: {e}"
            )

        return {
            "stream": obj["Body"],
            "filename": filename
        }

    def _parse_s3_uri(self, s3_uri: str):
        if not s3_uri.startswith("s3://"):
            raise HTTPException(
                400,
                f"URI inválida: {s3_uri}"
            )

        s3_uri = s3_uri.replace("s3://", "")
        bucket, key = s3_uri.split("/", 1)
        return bucket, key

    def _find_s3_uri(self, payload: Dict[str, Any]) -> Optional[str]:
        """
        Busca recursivamente cualquier valor que empiece con s3://
        """
        for value in payload.values():

            if isinstance(value, str) and value.startswith("s3://"):
                return value

            if isinstance(value, dict):
                found = self._find_s3_uri(value)
                if found:
                    return found

            if isinstance(value, list):
                for item in value:
                    if isinstance(item, dict):
                        found = self._find_s3_uri(item)
                        if found:
                            return found

        return None
