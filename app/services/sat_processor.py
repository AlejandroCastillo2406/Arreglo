"""
Servicio para procesamiento del SAT
Descarga, valida y procesa archivos del SAT usando S3 como almacenamiento principal
VERSIÓN ROBUSTA + CONTROL DE VERSIONES (FECHA REAL DEL SAT)
"""

import requests
import pandas as pd
import boto3
import unicodedata
import re
from datetime import datetime, date
from typing import Optional, Dict, List, Any
from sqlalchemy.orm import Session
from botocore.exceptions import ClientError
from loguru import logger
from io import StringIO

from app.core.config import settings
from app.core.timezone import get_mexico_time_naive
from app.models.proveedor import Proveedor
from app.services.athena_service import AthenaService


def normalize_text(text: str) -> str:
    if not text:
        return ""
    text = text.lower().strip()
    text = unicodedata.normalize("NFKD", text)
    return text.encode("ascii", "ignore").decode("ascii")


def find_column(df: pd.DataFrame, *keywords: str) -> Optional[str]:
    for col in df.columns:
        norm = normalize_text(col)
        if all(k in norm for k in keywords):
            return col
    return None



class SATProcessor:
    def __init__(self):
        self.list_url = settings.SAT_LIST_URL

        self.s3_client = boto3.client(
            "s3",
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
            region_name=settings.AWS_REGION,
        )

        self.s3_bucket = settings.S3_BUCKET_NAME
        self.s3_principal = settings.S3_PRINCIPAL
        self.s3_temp = settings.S3_TEMP
        self.s3_versions_path = settings.S3_VERSIONS_PATH
        self.current_file_key = f"{self.s3_principal}/sat_list_current.csv"
        self.temp_file_key = f"{self.s3_temp}/sat_list_temp.csv"

        self._columns_logged = False

    def delete_s3_object(self, s3_key: str) -> bool:
        try:
            self.s3_client.delete_object(
                Bucket=self.s3_bucket,
                Key=s3_key
            )
            return True
        except Exception as e:
            logger.error(f"Error eliminando objeto S3 {s3_key}: {e}")
            return False

    def move_s3_object(self, source_key: str, dest_key: str) -> bool:
        try:
            self.s3_client.copy_object(
                Bucket=self.s3_bucket,
                CopySource={"Bucket": self.s3_bucket, "Key": source_key},
                Key=dest_key,
            )
            self.delete_s3_object(source_key)
            return True
        except Exception as e:
            logger.error(f"Error moviendo objeto S3: {e}")
            return False

    def download_csv_to_s3(self) -> bool:
        try:
            logger.info(f"Descargando CSV SAT desde {self.list_url}")
            resp = requests.get(self.list_url, timeout=60)
            resp.raise_for_status()

            self.s3_client.put_object(
                Bucket=self.s3_bucket,
                Key=self.temp_file_key,
                Body=resp.content,
            )

            logger.success("CSV SAT descargado correctamente")
            return True

        except Exception as e:
            logger.error(f"Error descargando CSV SAT: {e}")
            return False


    def analyze_csv_header_from_s3(self, s3_key: str) -> Optional[Dict[str, Any]]:
        """
        Analiza el encabezado del CSV del SAT en S3 y determina la fecha REAL
        de la versión del archivo (la más reciente encontrada).

        - Busca múltiples formatos de fecha
        - Selecciona la fecha más reciente
        - Usa LastModified de S3 como respaldo
        """

        try:
            response = self.s3_client.get_object(
                Bucket=self.s3_bucket,
                Key=s3_key,
                Range="bytes=0-4096"  
            )

            raw = response["Body"].read()

            for enc in ("latin-1", "utf-8", "cp1252"):
                try:
                    content = raw.decode(enc)
                    break
                except UnicodeDecodeError:
                    continue
            else:
                content = raw.decode("latin-1", errors="ignore")

            lines = content.splitlines()[:10]

            fechas_encontradas: List[date] = []

            import re

            meses_esp = {
                "enero": "01", "febrero": "02", "marzo": "03", "abril": "04",
                "mayo": "05", "junio": "06", "julio": "07", "agosto": "08",
                "septiembre": "09", "octubre": "10", "noviembre": "11", "diciembre": "12"
            }

            for line in lines:
                line_lower = line.lower()

                for mes, mes_num in meses_esp.items():
                    match = re.search(
                        rf"(\d{{1,2}})\s+de\s+{mes}\s+de\s+(\d{{4}})",
                        line_lower
                    )
                    if match:
                        dia = match.group(1).zfill(2)
                        año = match.group(2)
                        fechas_encontradas.append(
                            datetime.strptime(
                                f"{año}-{mes_num}-{dia}", "%Y-%m-%d"
                            ).date()
                        )

                for match in re.findall(r"\d{4}-\d{2}-\d{2}", line):
                    try:
                        fechas_encontradas.append(
                            datetime.strptime(match, "%Y-%m-%d").date()
                        )
                    except ValueError:
                        pass

                for match in re.findall(r"\d{1,2}/\d{1,2}/\d{4}", line):
                    try:
                        fechas_encontradas.append(
                            datetime.strptime(match, "%d/%m/%Y").date()
                        )
                    except ValueError:
                        pass
            if fechas_encontradas:
                fecha_archivo = max(fechas_encontradas)
                logger.success(
                    f"✅ Fecha SAT seleccionada (más reciente): {fecha_archivo}"
                )
            else:
                head = self.s3_client.head_object(
                    Bucket=self.s3_bucket,
                    Key=s3_key
                )
                fecha_archivo = head["LastModified"].date()
                logger.warning(
                    f"⚠️ No se encontró fecha en encabezado, usando LastModified S3: {fecha_archivo}"
                )

            return {
                "fecha_archivo": fecha_archivo,
                "archivo_s3_path": s3_key,
                "fecha_procesamiento": datetime.now(),
            }

        except Exception as e:
            logger.error(f"❌ Error analizando encabezado SAT: {e}")
            return None

    def is_file_date_newer_than_processed(self, file_date: date) -> bool:
        try:
            self.s3_client.head_object(
                Bucket=self.s3_bucket, Key=self.current_file_key
            )
        except ClientError:
            logger.info("📂 No existe SAT previo, se procesará")
            return True

        current_metadata = self.analyze_csv_header_from_s3(
            self.current_file_key
        )

        if not current_metadata:
            return True

        current_date = current_metadata["fecha_archivo"]

        logger.info(f"📅 Fecha SAT actual: {current_date}")
        logger.info(f"📅 Fecha SAT nueva: {file_date}")

        return file_date > current_date

    def process_csv_data_from_s3(
        self, db: Session, s3_key: str, file_date: date
    ) -> bool:
        try:
            obj = self.s3_client.get_object(
                Bucket=self.s3_bucket, Key=s3_key
            )
            content = obj["Body"].read().decode("latin-1", errors="ignore")

            now = get_mexico_time_naive()
            file_datetime = datetime.combine(file_date, datetime.min.time())
            seen_rfcs = set()

            for chunk in pd.read_csv(
                StringIO(content),
                chunksize=5000,
                skiprows=2,
                dtype=str,
            ):
                chunk = self._map_csv_columns(chunk)
                data = self._process_chunk(chunk, file_datetime, now, seen_rfcs)

                if data:
                    db.bulk_insert_mappings(Proveedor, data)

            db.commit()
            logger.success("Base de datos SAT actualizada correctamente")
            return True

        except Exception as e:
            logger.error(f"Error procesando CSV SAT: {e}")
            db.rollback()
            return False

    def _map_csv_columns(self, df: pd.DataFrame) -> pd.DataFrame:
        if not self._columns_logged:
            logger.info(f"Columnas SAT detectadas: {list(df.columns)}")
            self._columns_logged = True

        mapping = {
            "rfc": find_column(df, "rfc"),
            "nombre_contribuyente": find_column(df, "nombre", "contribuyente"),
            "situacion_contribuyente": find_column(df, "situaci", "contribuyente"),
        }

        if not mapping["situacion_contribuyente"]:
            raise ValueError("CSV inválido: no existe situacion_contribuyente")

        return df.rename(
            columns={v: k for k, v in mapping.items() if v}
        ).fillna("")

    def _process_chunk(
        self,
        df: pd.DataFrame,
        file_datetime: datetime,
        now: datetime,
        seen_rfcs: set,
    ) -> List[Dict[str, Any]]:

        data = []

        for _, row in df.iterrows():
            rfc = str(row.get("rfc", "")).strip().upper()

            if not rfc or rfc == "XXXXXXXXXXXX" or rfc in seen_rfcs:
                continue

            seen_rfcs.add(rfc)

            data.append(
                {
                    "rfc": rfc,
                    "razon_social": row.get("nombre_contribuyente", ""),
                    "nombre_contribuyente": row.get("nombre_contribuyente", ""),
                    "situacion_contribuyente": row.get("situacion_contribuyente", ""),
                    "fecha_lista": file_datetime,
                    "created_at": now,
                    "fecha_actualizacion": now,
                }
            )

        return data

    def process_sat_update(self, db: Session) -> Dict[str, Any]:
        logger.info("🚀 Iniciando procesamiento de actualización del SAT")
        logger.info("=" * 60)

        if not self.download_csv_to_s3():
            return {"success": False, "nueva_version": False}

        metadata = self.analyze_csv_header_from_s3(self.temp_file_key)
        if not metadata:
            self.delete_s3_object(self.temp_file_key)
            return {"success": False, "nueva_version": False}

        file_date = metadata["fecha_archivo"]

        if not self.is_file_date_newer_than_processed(file_date):
            logger.info("📋 SAT ya procesado, omitiendo")
            self.delete_s3_object(self.temp_file_key)
            return {
                "success": True,
                "nueva_version": False,
                "fecha_version": file_date.isoformat(),
            }

        logger.info("🆕 Nueva versión SAT detectada")
        s3_version_uri = self.save_version_copy(
            self.temp_file_key,
            file_date
        )

        if not self.move_s3_object(self.temp_file_key, self.current_file_key):
            return {"success": False, "nueva_version": False}

        logger.info("🧹 Limpiando tabla proveedores")
        db.query(Proveedor).delete()

        if not self.process_csv_data_from_s3(
            db, self.current_file_key, file_date
        ):
            return {"success": False, "nueva_version": False}

        return {
            "success": True,
            "nueva_version": True,
            "fecha_version": file_date.isoformat(),
            "s3_version_uri": s3_version_uri
        }

    def repair_athena_partitions(self) -> bool:
        try:
            return AthenaService().repair_partitions()
        except Exception as e:
            logger.error(f"Error reparando Athena: {e}")
            return False
        
    def save_version_copy(self, source_key: str, file_date: date) -> Optional[str]:
        """
        Guarda una copia versionada del SAT en una carpeta por fecha (YYYY-MM-DD)
        """

        date_folder = file_date.isoformat()  # 2026-01-14

        version_key = (
            f"{self.s3_versions_path}/"
            f"{date_folder}/"
            f"sat_list_{file_date.isoformat()}.csv"
        )

        try:
            self.s3_client.copy_object(
                Bucket=self.s3_bucket,
                CopySource={
                    "Bucket": self.s3_bucket,
                    "Key": source_key
                },
                Key=version_key,
            )

            logger.success(f"📦 Versión SAT guardada en {version_key}")
            return f"s3://{self.s3_bucket}/{version_key}"

        except Exception as e:
            logger.error(f"Error guardando versión SAT: {e}")
            return None


sat_processor = SATProcessor()
