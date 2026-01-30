"""
Servicio para scraping y procesamiento del DOF (Diario Oficial de la Federación)
Artículos relacionados con el artículo 69-B del Código Fiscal de la Federación
"""
import requests
from bs4 import BeautifulSoup
from datetime import datetime, date, timedelta
from typing import List, Dict, Any, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func
from loguru import logger
import re
import PyPDF2
import io
import csv
from io import StringIO
from collections import OrderedDict
import boto3
from app.models.dof_articulo import DOFArticulo
from app.models.dof_contribuyente import DOFContribuyente
from app.core.config import settings
from app.services.sqs_service import sqs_service


class DOFService:
    """Servicio para extraer y procesar artículos del DOF"""
    
    def __init__(self):
        self.base_url = settings.DOF_URL
        self.headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
        self.s3_client = boto3.client(
            "s3",
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
            region_name=settings.AWS_REGION,
        )
        self.s3_bucket = settings.S3_BUCKET_NAME
    

    def procesar_dof_fecha(self, db: Session, fecha: Optional[date] = None) -> Dict[str, Any]:
        """
        Procesa el DOF de una fecha específica buscando artículos 69-B.
        - Detecta la fecha real de publicación desde el HTML.
        - Usa la fecha de publicación de los artículos (DOFArticulo.fecha_publicacion)
        como "fecha de versión DOF".
        - Vacía tablas solo si hay una versión nueva (fecha de versión > última en BD)
        y además hay artículos nuevos.
        - Publica mensaje a SQS HASTA EL FINAL y solo si hubo nueva versión.
        """
        try:
            if fecha is None:
                fecha = date.today()
            fecha_str = fecha.strftime("%d-%m-%Y")
            url = f"{self.base_url}/welcome/{fecha_str}"

            logger.info(f"Descargando DOF desde URL: {url}")

            response = requests.get(url, headers=self.headers, timeout=30)
            response.raise_for_status()

            soup = BeautifulSoup(response.content, "html.parser")
            fecha_publicacion_real = self._extraer_fecha_publicacion_dof(soup, fecha)

            if fecha_publicacion_real != fecha:
                logger.info(
                    f"Fecha en URL: {fecha}, Fecha real de publicación DOF: {fecha_publicacion_real}"
                )
                fecha_procesar = fecha_publicacion_real
            else:
                fecha_procesar = fecha

            if isinstance(fecha_procesar, datetime):
                fecha_procesar_date = fecha_procesar.date()
            else:
                fecha_procesar_date = fecha_procesar
            articulos_69b = self._encontrar_articulos_69b(soup, fecha_procesar_date)
            logger.info(f"Encontrados {len(articulos_69b)} artículos relacionados con 69-B")
            if not articulos_69b:
                resultado = {
                    "fecha": fecha_procesar_date.strftime("%d-%m-%Y"),
                    "articulos_encontrados": 0,
                    "articulos_nuevos": 0,
                    "articulos_existentes": 0,
                    "articulos_procesados": 0,
                    "errores": [],
                    "nueva_version": False,
                    "fecha_version": None,
                }
                logger.info(f"Procesamiento completado (sin artículos 69-B): {resultado}")
                return resultado
            try:
                fechas_articulos = [a["fecha_publicacion"].date() for a in articulos_69b]
                fecha_version_dof_date: date = max(fechas_articulos)
                logger.info(
                    f"Fecha de versión DOF (desde artículos): {fecha_version_dof_date}"
                )
            except Exception as e:
                logger.warning(
                    f"No se pudo calcular fecha de versión desde artículos: {str(e)}"
                )
                fecha_version_dof_date = fecha_procesar_date
            articulo_mas_reciente = (
                db.query(DOFArticulo)
                .order_by(DOFArticulo.fecha_publicacion.desc())
                .first()
            )

            if articulo_mas_reciente:
                fecha_existente = articulo_mas_reciente.fecha_publicacion.date()
                logger.info(
                    f"Última fecha de publicación en BD: {fecha_existente} "
                    f"(artículo id={articulo_mas_reciente.id})"
                )
            else:
                fecha_existente = None
                logger.info("No hay artículos previos en la BD.")
            hay_articulos_nuevos = False
            articulos_nuevos_lista = []
            for articulo_data in articulos_69b:
                existe = (
                    db.query(DOFArticulo)
                    .filter(
                        DOFArticulo.numero_oficio == articulo_data["numero_oficio"],
                        DOFArticulo.fecha_publicacion == articulo_data["fecha_publicacion"],
                    )
                    .first()
                )
                articulo_data["es_nuevo"] = not bool(existe)
                if not existe:
                    hay_articulos_nuevos = True
                    articulos_nuevos_lista.append(articulo_data)
            nueva_version = False

            if fecha_existente is None:
                if hay_articulos_nuevos:
                    nueva_version = True
                    logger.info(
                        "Primera versión DOF con artículos 69-B. "
                        "No se vacían tablas porque están vacías."
                    )
            else:
                if fecha_version_dof_date > fecha_existente and hay_articulos_nuevos:
                    nueva_version = True
                    total_articulos_nuevos = len(articulos_nuevos_lista)
                    logger.warning(
                        "⚠️ DETECTADA VERSIÓN DISPONIBLE DEL DOF (más reciente con artículos nuevos)"
                    )
                    logger.warning(f"   Fecha existente en BD: {fecha_existente}")
                    logger.warning(
                        f"   Nueva fecha de versión DOF: {fecha_version_dof_date}"
                    )
                    logger.warning(
                        f"   Artículos nuevos detectados (previo a insert): {total_articulos_nuevos}"
                    )
                    logger.warning(
                        "   Vaciando tablas dof_articulos y dof_contribuyentes..."
                    )
                    contribuyentes_eliminados = db.query(DOFContribuyente).delete()
                    logger.info(
                        f"   Eliminados {contribuyentes_eliminados} contribuyentes del DOF"
                    )
                    articulos_eliminados = db.query(DOFArticulo).delete()
                    logger.info(f"   Eliminados {articulos_eliminados} artículos del DOF")

                    db.commit()
                    logger.info("Tablas DOF vaciadas. Procesando nueva versión disponible...")
                else:
                    if fecha_version_dof_date <= fecha_existente:
                        logger.info(
                            "Fecha de versión DOF (%s) no es más reciente que la existente (%s). "
                            "No se vacían tablas ni se considera nueva versión.",
                            fecha_version_dof_date,
                            fecha_existente,
                        )
                    elif not hay_articulos_nuevos:
                        logger.info(
                            "No hay artículos nuevos del 69-B en esta fecha. "
                            "No se vacían tablas ni se considera nueva versión."
                        )
            rfcs_globales = OrderedDict()
            articulos_nuevos = 0
            articulos_existentes = 0
            articulos_procesados = 0
            errores = []

            for articulo_data in articulos_69b:
                try:
                    existe = (
                        db.query(DOFArticulo)
                        .filter(
                            DOFArticulo.numero_oficio == articulo_data["numero_oficio"],
                            DOFArticulo.fecha_publicacion
                            == articulo_data["fecha_publicacion"],
                        )
                        .first()
                    )

                    if existe:
                        if existe.procesado == 1:
                            logger.info(
                                f"Artículo {articulo_data['numero_oficio']} ya existe y fue procesado anteriormente"
                            )
                            articulos_procesados += 1
                        else:
                            logger.info(
                                f"Artículo {articulo_data['numero_oficio']} ya existe pero no está procesado (estado: {existe.procesado})"
                            )
                            articulos_existentes += 1
                        continue
                    nuevo_articulo = DOFArticulo(
                        numero_oficio=articulo_data["numero_oficio"],
                        fecha_publicacion=articulo_data["fecha_publicacion"],
                        titulo=articulo_data["titulo"],
                        tipo_lista=articulo_data["tipo_lista"],
                        url_pdf=articulo_data.get("url_pdf"),
                        procesado=0,
                    )

                    db.add(nuevo_articulo)
                    db.flush()  

                    articulos_nuevos += 1
                    if articulo_data.get("url_pdf"):
                        try:
                            contribuyentes = self._procesar_pdf_articulo(
                                db, nuevo_articulo, articulo_data["url_pdf"]
                            )
                            for c in contribuyentes:
                                rfcs_globales[c["rfc"]] = {
                                    "rfc": c["rfc"],
                                    "nombre_contribuyente": c["razon_social"],
                                    "situacion_contribuyente": c["situacion"],
                                    "version": fecha_version_dof_date.isoformat(),
                                }

                            articulos_procesados += 1

                        except Exception as e_pdf:
                            logger.error(
                                f"Error procesando PDF {articulo_data['url_pdf']}: {str(e_pdf)}"
                            )

                            nuevo_articulo.procesado = 2  
                            nuevo_articulo.error_mensaje = str(e_pdf)

                            errores.append(
                                {
                                    "oficio": articulo_data["numero_oficio"],
                                    "error": str(e_pdf),
                                }
                            )

                except Exception as e_art:
                    logger.error(
                        f"Error procesando artículo {articulo_data.get('numero_oficio', 'desconocido')}: {str(e_art)}"
                    )
                    errores.append(
                        {
                            "oficio": articulo_data.get("numero_oficio", "desconocido"),
                            "error": str(e_art),
                        }
                    )

            db.commit()
            csv_s3_key = None
            csv_s3_uri = None

            if nueva_version and rfcs_globales:
                buffer = StringIO()
                writer = csv.DictWriter(
                    buffer,
                    fieldnames=[
                        "rfc",
                        "nombre_contribuyente",
                        "situacion_contribuyente",
                        "version",
                    ],
                    quoting=csv.QUOTE_ALL,
                )
                writer.writeheader()
                writer.writerows(rfcs_globales.values())

                fecha_folder = fecha_version_dof_date.strftime("%Y-%m-%d")
                nombre_csv = f"rfcs_{fecha_folder}.csv"
                csv_s3_key = f"Versiones_DOF/{fecha_folder}/{nombre_csv}"

                self.s3_client.put_object(
                    Bucket=self.s3_bucket,
                    Key=csv_s3_key,
                    Body=buffer.getvalue().encode("utf-8"),
                    ContentType="text/csv",
                )

                csv_s3_uri = f"s3://{self.s3_bucket}/{csv_s3_key}"
                logger.success(f"📄 CSV generado: {csv_s3_uri}")

            sqs_message_sent = False
            if nueva_version and articulos_nuevos > 0:
                try:
                    fecha_version_str = fecha_version_dof_date.strftime("%Y-%m-%d")
                    logger.info(
                        "Enviando mensaje a SQS para versión DOF %s con %s artículos nuevos...",
                        fecha_version_str,
                        articulos_nuevos,
                    )
                    sqs_success = sqs_service.publish_nueva_version_dof(
                        fecha_version=fecha_version_str,
                        total_articulos=articulos_nuevos,
                    )
                    sqs_message_sent = bool(sqs_success)
                    if sqs_success:
                        logger.success("Mensaje SQS publicado exitosamente para nueva versión DOF")
                    else:
                        logger.warning(
                            "No se pudo publicar mensaje a SQS, pero el procesamiento de BD fue exitoso"
                        )
                except Exception as e_sqs:
                    logger.error(f"Error enviando mensaje a SQS: {str(e_sqs)}")
                    logger.warning("Se mantiene el procesamiento de BD, solo falló la notificación SQS")
            resultado = {
                "fecha": fecha_procesar_date.strftime("%d-%m-%Y"),
                "articulos_encontrados": len(articulos_69b),
                "articulos_nuevos": articulos_nuevos,
                "articulos_existentes": articulos_existentes,
                "articulos_procesados": articulos_procesados,
                "errores": errores,
                "nueva_version": nueva_version,
                "fecha_version": fecha_version_dof_date.isoformat(),
                "csv_s3_key": csv_s3_key,
                "csv_s3_uri": csv_s3_uri
                if fecha_version_dof_date
                else None,
                "sqs_message_sent": sqs_message_sent,
            }

            logger.info(f"Procesamiento completado: {resultado}")
            return resultado

        except Exception as e:
            logger.error(f"Error en procesar_dof_fecha: {str(e)}")
            db.rollback()
            raise

    
    def _extraer_fecha_publicacion_dof(self, soup: BeautifulSoup, fecha_fallback: date) -> date:
        """
        Extrae la fecha real de publicación del DOF desde el HTML de la página principal
        ANTES de abrir cualquier artículo.
        
        El DOF muestra la fecha en el encabezado/título de la página principal
        
        Args:
            soup: BeautifulSoup object con el HTML de la página principal
            fecha_fallback: Fecha a usar si no se puede extraer la fecha real
            
        Returns:
            Fecha real de publicación del DOF
        """
        try:
            meses_es = {
                'enero': 1, 'febrero': 2, 'marzo': 3, 'abril': 4,
                'mayo': 5, 'junio': 6, 'julio': 7, 'agosto': 8,
                'septiembre': 9, 'octubre': 10, 'noviembre': 11, 'diciembre': 12
            }
            title_tag = soup.find('title')
            if title_tag:
                texto_title = title_tag.get_text()
                logger.debug(f"Buscando fecha en <title>: {texto_title[:100]}")
                for mes_es, mes_num in meses_es.items():
                    patrones = [
                        rf'del\s+(\d{{1,2}})\s+de\s+{mes_es}\s+de\s+(\d{{4}})',
                        rf'(\d{{1,2}})\s+de\s+{mes_es}\s+de\s+(\d{{4}})',
                        rf'(\d{{1,2}})\s+de\s+{mes_es}\s+de\s+(\d{{4}})'
                    ]
                    for patron in patrones:
                        match = re.search(patron, texto_title, re.IGNORECASE)
                        if match:
                            dia = int(match.group(1))
                            año = int(match.group(2))
                            try:
                                fecha_encontrada = date(año, mes_num, dia)
                                logger.info(f"✅ Fecha de publicación DOF extraída del <title>: {fecha_encontrada}")
                                return fecha_encontrada
                            except ValueError:
                                continue
            for tag in ['h1', 'h2']:
                titulos = soup.find_all(tag, limit=5) 
                for titulo in titulos:
                    texto_titulo = titulo.get_text(strip=True)
                    if not texto_titulo or len(texto_titulo) > 200:
                        continue
                    
                    logger.debug(f"Buscando fecha en <{tag}>: {texto_titulo[:80]}")
                    for mes_es, mes_num in meses_es.items():
                        patrones = [
                            rf'del\s+(\d{{1,2}})\s+de\s+{mes_es}\s+de\s+(\d{{4}})',
                            rf'(\d{{1,2}})\s+de\s+{mes_es}\s+de\s+(\d{{4}})'
                        ]
                        for patron in patrones:
                            match = re.search(patron, texto_titulo, re.IGNORECASE)
                            if match:
                                dia = int(match.group(1))
                                año = int(match.group(2))
                                try:
                                    fecha_encontrada = date(año, mes_num, dia)
                                    logger.info(f"Fecha de publicación DOF extraída del <{tag}>: {fecha_encontrada}")
                                    return fecha_encontrada
                                except ValueError:
                                    continue
            elementos_header = []
            header_tag = soup.find('header')
            if header_tag:
                elementos_header.append(header_tag)
            divs_header = soup.find_all('div', class_=lambda x: x and any(
                palabra in str(x).lower() 
                for palabra in ['header', 'cabecera', 'encabezado', 'title', 'fecha', 'edicion', 'matutina', 'vespertina']
            ), limit=10)
            elementos_header.extend(divs_header)
            for elem in elementos_header:
                texto_elem = elem.get_text(strip=True)
                if not texto_elem or len(texto_elem) > 300: 
                    continue
                logger.debug(f"Buscando fecha en header: {texto_elem[:80]}")
                
                for mes_es, mes_num in meses_es.items():
                    patron = rf'(\d{{1,2}})\s+de\s+{mes_es}\s+de\s+(\d{{4}})'
                    match = re.search(patron, texto_elem, re.IGNORECASE)
                    if match:
                        dia = int(match.group(1))
                        año = int(match.group(2))
                        try:
                            fecha_encontrada = date(año, mes_num, dia)
                            logger.info(f"✅ Fecha de publicación DOF extraída del header: {fecha_encontrada}")
                            return fecha_encontrada
                        except ValueError:
                            continue
        
            texto_completo = soup.get_text()
            texto_inicial = texto_completo[:3000]
            
            logger.debug(f"Buscando fecha en los primeros 3000 caracteres del texto...")
            
            fechas_encontradas = []
            for mes_es, mes_num in meses_es.items():
                patron = rf'(\d{{1,2}})\s+de\s+{mes_es}\s+de\s+(\d{{4}})'
                matches = re.findall(patron, texto_inicial, re.IGNORECASE)
                for match in matches:
                    dia = int(match[0])
                    año = int(match[1])
                    try:
                        fecha_candidata = date(año, mes_num, dia)
                        fechas_encontradas.append(fecha_candidata)
                    except ValueError:
                        continue
            
            if fechas_encontradas:
                fecha_encontrada = fechas_encontradas[0]
                logger.info(f"Fecha de publicación DOF extraída del texto inicial: {fecha_encontrada}")
                return fecha_encontrada
            logger.warning(f"No se pudo extraer fecha del HTML del DOF, usando fecha de fallback: {fecha_fallback}")
            return fecha_fallback
            
        except Exception as e:
            logger.warning(f"Error extrayendo fecha de publicación DOF: {str(e)}")
            import traceback
            logger.debug(traceback.format_exc())
            return fecha_fallback
    
    def _encontrar_articulos_69b(self, soup: BeautifulSoup, fecha: date) -> List[Dict[str, Any]]:
        """
        Busca artículos relacionados con el artículo 69-B en el HTML del DOF
        
        Args:
            soup: BeautifulSoup object con el HTML
            fecha: Fecha de publicación
            
        Returns:
            Lista de artículos encontrados
        """
        articulos = []
        links = soup.find_all('a', href=True)
        
        for link in links:
            texto = link.get_text(strip=True)
            if '69-B' in texto or '69 - B' in texto.upper():
                match_oficio = re.search(r'(\d{3}-\d{2}-\d{4}-\d+)', texto)
                
                if match_oficio:
                    numero_oficio = match_oficio.group(1)
                    tipo_lista = self._determinar_tipo_lista(texto)
                    
                    href = link.get('href', '')
                    url_pdf = None
                    if href:
                        if href.startswith('http'):
                            url_pdf = href
                        elif href.startswith('/'):
                            url_pdf = f"{self.base_url}{href}"
                    
                    articulo = {
                        'numero_oficio': numero_oficio,
                        'fecha_publicacion': datetime.combine(fecha, datetime.min.time()),
                        'titulo': texto,
                        'tipo_lista': tipo_lista,
                        'url_pdf': url_pdf
                    }
                    
                    articulos.append(articulo)
                    logger.info(f"Encontrado artículo: {numero_oficio} - {tipo_lista}")
        
        return articulos
    
    def _determinar_tipo_lista(self, texto: str) -> str:
        """Determina el tipo de lista según el texto del título"""
        texto_lower = texto.lower()
        
        if 'sentencia favorable' in texto_lower or 'sentencia' in texto_lower:
            return 'sentencia_favorable'
        elif 'definitivo' in texto_lower:
            return 'definitivo'
        elif 'desvirtu' in texto_lower:
            return 'desvirtuado'
        elif 'presun' in texto_lower:
            return 'presuncion'
        else:
            return 'otro'
    
    def _procesar_pdf_articulo(
        self,
        db: Session,
        articulo: DOFArticulo,
        url_pdf: str,
    ) -> List[Dict[str, str]]:
        """
        Descarga y procesa el contenido del DOF para extraer contribuyentes
        y los REGRESA para uso externo (CSV).
        """
        try:
            logger.info(f"Descargando contenido: {url_pdf}")

            response = requests.get(url_pdf, headers=self.headers, timeout=60)
            response.raise_for_status()

            soup_principal = BeautifulSoup(response.content, "html.parser")

            iframe = soup_principal.find("iframe")
            if not iframe:
                raise ValueError("No se encontró iframe en la página principal")

            iframe_src = iframe.get("src", "").strip()
            if not iframe_src:
                raise ValueError("El iframe no tiene atributo src")

            from urllib.parse import urlparse, urljoin

            if iframe_src.startswith("http"):
                url_iframe = iframe_src
            elif iframe_src.startswith("//"):
                parsed = urlparse(url_pdf)
                url_iframe = f"{parsed.scheme}:{iframe_src}"
            elif iframe_src.startswith("/"):
                parsed = urlparse(url_pdf)
                url_iframe = f"{parsed.scheme}://{parsed.netloc}{iframe_src}"
            else:
                url_iframe = urljoin(url_pdf, iframe_src)

            logger.info(f"Descargando contenido del iframe: {url_iframe}")

            response_iframe = requests.get(url_iframe, headers=self.headers, timeout=60)
            response_iframe.raise_for_status()

            soup_iframe = BeautifulSoup(response_iframe.content, "html.parser")

            contribuyentes = self._extraer_contribuyentes_de_tablas_html(
                soup_iframe, articulo.tipo_lista
            )

            if not contribuyentes:
                raise ValueError("No se encontraron contribuyentes en las tablas HTML")
            for contrib in contribuyentes:
                db.add(
                    DOFContribuyente(
                        dof_articulo_id=articulo.id,
                        rfc=contrib["rfc"],
                        razon_social=contrib["razon_social"],
                        situacion_contribuyente=contrib["situacion"],
                    )
                )

            articulo.total_rfcs = len(contribuyentes)
            articulo.procesado = 1
            db.flush()

            logger.info(
                f"Extraídos {len(contribuyentes)} contribuyentes del artículo {articulo.numero_oficio}"
            )
            return contribuyentes

        except Exception as e:
            articulo.procesado = 2
            articulo.error_mensaje = str(e)
            logger.error(f"Error procesando artículo: {str(e)}")
            raise


    def _extraer_url_pdf_de_html(self, html_content: bytes, base_url: str) -> Optional[str]:
        """
        Extrae la URL del PDF desde un HTML que contiene un iframe
        El DOF usa URLs como: https://sidof.segob.gob.mx/notas/XXXXX
        que contienen un iframe con el PDF real
        
        Args:
            html_content: Contenido HTML
            base_url: URL base para resolver URLs relativas
            
        Returns:
            URL del PDF o None si no se encuentra
        """
        try:
            from urllib.parse import urlparse, urljoin
            
            soup = BeautifulSoup(html_content, 'html.parser')
            iframes = soup.find_all('iframe')
            for iframe in iframes:
                src = iframe.get('src', '').strip()
                if src:
                    src = src.replace('\\', '').strip('"\'')
                    if src.startswith('http'):
                        logger.info(f"Encontrado iframe con URL absoluta: {src}")
                        return src
                    elif src.startswith('//'):
                        parsed = urlparse(base_url)
                        return f"{parsed.scheme}:{src}"
                    elif src.startswith('/'):
                        parsed = urlparse(base_url)
                        return f"{parsed.scheme}://{parsed.netloc}{src}"
                    else:
                        return urljoin(base_url, src)
            for tag_name in ['object', 'embed']:
                tags = soup.find_all(tag_name)
                for tag in tags:
                    data = tag.get('data', '') or tag.get('src', '')
                    if data and (data.endswith('.pdf') or 'pdf' in data.lower()):
                        if data.startswith('http'):
                            return data
                        else:
                            return urljoin(base_url, data)
            links = soup.find_all('a', href=True)
            for link in links:
                href = link.get('href', '').strip()
                if href and (href.endswith('.pdf') or 'pdf' in href.lower() or '/pdf/' in href):
                    if href.startswith('http'):
                        logger.info(f"Encontrado link PDF: {href}")
                        return href
                    else:
                        full_url = urljoin(base_url, href)
                        logger.info(f"Encontrado link PDF relativo: {full_url}")
                        return full_url
            for tag in soup.find_all(True):
                for attr_name, attr_value in tag.attrs.items():
                    if isinstance(attr_value, str) and ('pdf' in attr_value.lower() or '.pdf' in attr_value):
                        if attr_value.startswith('http'):
                            return attr_value
                        elif attr_value.startswith('/'):
                            parsed = urlparse(base_url)
                            return f"{parsed.scheme}://{parsed.netloc}{attr_value}"
            scripts = soup.find_all('script')
            for script in scripts:
                script_content = script.string or ''
                patterns = [
                    r'["\']([^"\']*\.pdf[^"\']*)["\']',
                    r'src\s*[:=]\s*["\']([^"\']+)["\']',
                    r'url\s*[:=]\s*["\']([^"\']+\.pdf[^"\']*)["\']',
                    r'["\']([^"\']*\/pdf\/[^"\']*)["\']'
                ]
                
                for pattern in patterns:
                    matches = re.findall(pattern, script_content, re.IGNORECASE)
                    for match in matches:
                        if 'pdf' in match.lower() or match.endswith('.pdf'):
                            if match.startswith('http'):
                                return match
                            elif match.startswith('/'):
                                parsed = urlparse(base_url)
                                return f"{parsed.scheme}://{parsed.netloc}{match}"
                            else:
                                return urljoin(base_url, match)

            logger.warning(f"No se encontró PDF en HTML, intentando construir URL...")
            parsed = urlparse(base_url)
            nota_id = base_url.split('/')[-1]
            posibles_urls = [
                f"{parsed.scheme}://{parsed.netloc}/documentos/{nota_id}.pdf",
                f"{parsed.scheme}://{parsed.netloc}/notas/{nota_id}/documento.pdf",
                f"{parsed.scheme}://{parsed.netloc}/pdf/{nota_id}.pdf",
                f"{parsed.scheme}://{parsed.netloc}/notas/{nota_id}.pdf",
            ]
            for url_candidata in posibles_urls:
                try:
                    test_response = requests.head(url_candidata, headers=self.headers, timeout=5)
                    if test_response.status_code == 200:
                        content_type = test_response.headers.get('content-type', '').lower()
                        if 'pdf' in content_type:
                            logger.info(f"URL de PDF encontrada por prueba: {url_candidata}")
                            return url_candidata
                except:
                    continue
            
            return None
            
        except Exception as e:
            logger.error(f"Error extrayendo URL de PDF del HTML: {str(e)}")
            import traceback
            logger.error(traceback.format_exc())
            return None
    
    def _extraer_contribuyentes_de_tablas_html(self, soup: BeautifulSoup, tipo_lista: str) -> List[Dict[str, str]]:
        """
        Extrae RFCs y razones sociales de las tablas HTML dentro del iframe
        Agrupa todas las tablas del mismo apartado y las procesa juntas
        Si no encuentra apartados, solo toma la última tabla
        
        Args:
            soup: BeautifulSoup object con el HTML del iframe
            tipo_lista: Tipo de lista (para determinar la situación)
            
        Returns:
            Lista de contribuyentes extraídos
        """
        contribuyentes = []
        situacion_map = {
            'presuncion': 'Presunto',
            'desvirtuado': 'Desvirtuado',
            'definitivo': 'Definitivo',
            'sentencia_favorable': 'Sentencia favorable'
        }
        situacion = situacion_map.get(tipo_lista, 'Otro')
        tablas = soup.find_all('table')
        
        if not tablas:
            logger.warning("No se encontraron tablas en el HTML del iframe")
            return contribuyentes
        
        logger.info(f"Encontradas {len(tablas)} tablas en el HTML")
        apartados_encontrados = []
        texto_completo = soup.get_text()
        patron_apartado = re.compile(r'Apartado\s+([A-Z])', re.IGNORECASE)
        matches = patron_apartado.findall(texto_completo)
        
        if matches:
            apartados_encontrados = [m.upper() for m in matches]
            logger.info(f"Encontrados apartados: {apartados_encontrados}")
        if apartados_encontrados:
            ultimo_apartado = apartados_encontrados[-1]
            logger.info(f"Usando último apartado encontrado: {ultimo_apartado}")
            tablas_apartado = []
            current_apartado = None
            for tabla in tablas:
                apartado_encontrado = self._find_apartado_for_table(tabla, soup)
                
                if apartado_encontrado:
                    current_apartado = apartado_encontrado['letra']
                if current_apartado == ultimo_apartado:
                    tablas_apartado.append(tabla)
            
            if not tablas_apartado:
                logger.warning(f"No se encontraron tablas específicas para el apartado {ultimo_apartado}, buscando todas las tablas después del último apartado")
                encontrado_ultimo_apartado = False
                for tabla in tablas:
                    apartado_tabla = self._find_apartado_for_table(tabla, soup)
                    if apartado_tabla and apartado_tabla['letra'] == ultimo_apartado:
                        encontrado_ultimo_apartado = True
                    if encontrado_ultimo_apartado:
                        apartado_siguiente = self._find_apartado_for_table(tabla, soup)
                        if apartado_siguiente and apartado_siguiente['letra'] != ultimo_apartado:
                            break
                        tablas_apartado.append(tabla)
                if not tablas_apartado:
                    logger.warning("No se pudieron encontrar tablas del último apartado, usando todas las tablas")
                    tablas_apartado = tablas
        else:
            logger.info("No se encontraron apartados, usando solo la última tabla")
            tablas_apartado = [tablas[-1]] if tablas else []
        logger.info(f"Procesando {len(tablas_apartado)} tabla(s) del apartado")
        
        for tabla_idx, tabla in enumerate(tablas_apartado):
            try:
                contribuyentes_tabla = self._extraer_rfcs_de_tabla(tabla, situacion)
                for contrib in contribuyentes_tabla:
                    if not any(c['rfc'] == contrib['rfc'] for c in contribuyentes):
                        contribuyentes.append(contrib)
                
                logger.info(f"Tabla {tabla_idx + 1}: Extraídos {len(contribuyentes_tabla)} contribuyentes")
                        
            except Exception as e:
                logger.error(f"Error extrayendo datos de tabla {tabla_idx + 1}: {str(e)}")
                continue
        
        logger.info(f"Total extraídos: {len(contribuyentes)} contribuyentes de {len(tablas_apartado)} tabla(s)")
        return contribuyentes
    
    def _find_apartado_for_table(self, table, soup: BeautifulSoup) -> Optional[Dict[str, str]]:
        """
        Encuentra el apartado al que pertenece una tabla.
        Busca el apartado más cercano ANTES de esta tabla.
        
        Args:
            table: Elemento de tabla HTML
            soup: BeautifulSoup object del documento completo
            
        Returns:
            Diccionario con 'letra' (A, B, C, etc.) y 'text' (texto completo del apartado), o None
        """
        prev_elements = table.find_all_previous(['h1', 'h2', 'h3', 'h4', 'h5', 'p', 'div', 'strong', 'b'], limit=300)
        for elem in prev_elements:
            text = elem.get_text(strip=True)
            if not text:
                continue
            apartado_match = re.search(r'Apartado\s+([A-Z])', text, re.IGNORECASE)
            if apartado_match:
                apartado_letra = apartado_match.group(1).upper()
                apartado_text = re.sub(r'\s+', ' ', text).strip()
                return {
                    'letra': apartado_letra,
                    'text': apartado_text
                }
        return None
    
    def _extraer_rfcs_de_tabla(self, tabla, situacion: str) -> List[Dict[str, str]]:
        """
        Extrae RFCs y razones sociales de una tabla HTML específica
        Basado en el script de referencia que busca RFCs y razones sociales en las celdas
        
        Args:
            tabla: BeautifulSoup table object
            situacion: Situación del contribuyente
            
        Returns:
            Lista de contribuyentes extraídos de la tabla
        """
        contribuyentes = []
        
        try:
            filas = tabla.find_all('tr')
            
            for fila in filas:
                celdas = fila.find_all(['td', 'th'])
                
                if len(celdas) < 1:
                    continue

                valores = []
                for celda in celdas:
                    texto = celda.get_text(separator=' ', strip=True)
                    texto = re.sub(r'\s+', ' ', texto).strip()
                    if texto:
                        valores.append(texto)
                
                if not valores:
                    continue

                rfc = None
                razon_social = None
                
                for i, valor in enumerate(valores):
                    texto = str(valor).strip().upper()
                    if not texto:
                        continue
                    if re.match(r'^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{2,3}$', texto):
                        rfc = texto.strip()
                        for j in range(i + 1, min(i + 3, len(valores))):
                            texto_razon = valores[j].strip()
                            if (texto_razon and 
                                len(texto_razon) > 5 and 
                                not re.match(r'^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{2,3}$', texto_razon.upper()) and
                                'APARTADO' not in texto_razon.upper() and
                                'RFC' not in texto_razon.upper() and
                                'INFORMACIÓN' not in texto_razon.upper() and
                                'LISTADO' not in texto_razon.upper() and
                                'NO' not in texto_razon.upper()[:2]):
                                razon_social = texto_razon
                                break
                        if not razon_social:
                            texto_completo = valor
                            match_rfc = re.search(r'([A-ZÑ&]{3,4}\d{6}[A-Z0-9]{2,3})', texto_completo, re.IGNORECASE)
                            if match_rfc:
                                texto_restante = texto_completo.replace(match_rfc.group(1), '').strip()
                                if texto_restante and len(texto_restante) > 5:
                                    razon_social = texto_restante
                        
                        break
                
                if rfc:
                    if not razon_social:
                        for valor in valores:
                            texto_razon = str(valor).strip()
                            if (texto_razon and 
                                len(texto_razon) > 5 and 
                                not re.match(r'^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{2,3}$', texto_razon.upper()) and
                                texto_razon.upper() != rfc and
                                'APARTADO' not in texto_razon.upper() and
                                'RFC' not in texto_razon.upper() and
                                'INFORMACIÓN' not in texto_razon.upper() and
                                'LISTADO' not in texto_razon.upper()):
                                razon_social = texto_razon
                                break
                    if razon_social:
                        razon_social_limpia = re.sub(r'\s+', ' ', razon_social).strip()
                        razon_social_limpia = razon_social_limpia[:500]
                    else:
                        razon_social_limpia = ''
                    contribuyentes.append({
                        'rfc': rfc,
                        'razon_social': razon_social_limpia,
                        'situacion': situacion
                    })
                    logger.debug(f"Extraído: RFC={rfc}, Razón Social={razon_social_limpia or 'N/A'}")
        
        except Exception as e:
            logger.error(f"Error extrayendo RFCs de tabla: {str(e)}")
            import traceback
            logger.debug(traceback.format_exc())
        
        return contribuyentes

