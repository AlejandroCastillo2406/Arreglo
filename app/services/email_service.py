"""
Servicio para envío de correos electrónicos usando AWS SES
"""
import boto3
from typing import List, Optional
from io import BytesIO
from botocore.exceptions import ClientError
from loguru import logger

from app.core.config import settings


class EmailService:
    """Servicio para envío de correos electrónicos con AWS SES"""
    
    def __init__(self):
        """Inicializa el cliente SES"""
        self.ses_client = boto3.client(
            'ses',
            aws_access_key_id=settings.AWS_ACCESS_KEY_ID,
            aws_secret_access_key=settings.AWS_SECRET_ACCESS_KEY,
            region_name=settings.AWS_REGION
        )
        self.sender_email = settings.SES_SENDER_EMAIL
    
    def enviar_correo_conciliacion(
        self,
        destinatarios: List[str],
        tenant_nombre: str,
        tipo_conciliacion: str,
        fecha_conciliacion: str,
        rfcs_procesados: int,
        coincidencias: int,
        pdf_buffer: BytesIO,
        historial_id: str
    ) -> bool:
        """
        Envía correo con reporte PDF de conciliación a todos los destinatarios en una sola petición.
        
        Args:
            destinatarios: Lista de emails de destinatarios (todos se envían juntos)
            tenant_nombre: Nombre del tenant
            tipo_conciliacion: Tipo de conciliación (Federal Diaria, Automatica, etc.)
            fecha_conciliacion: Fecha de la conciliación
            rfcs_procesados: Total de RFCs procesados
            coincidencias: Total de coincidencias
            pdf_buffer: Buffer con el contenido del PDF
            historial_id: ID del historial de conciliación
            
        Returns:
            True si el correo se envió correctamente, False si falló
        """
        if not destinatarios:
            logger.warning("No hay destinatarios para enviar correo")
            return False
        
        fecha_str = fecha_conciliacion.replace("-", "").replace(" ", "_").replace(":", "")[:8]
        filename = f"conciliacion_{tipo_conciliacion.replace(' ', '_')}_{fecha_str}_{historial_id[:8]}.pdf"
        
        pdf_buffer.seek(0)
        attachment = pdf_buffer.read()
        
        html_body = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <style>
                body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
                .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
                .header {{ background-color: #1a1a1a; color: white; padding: 20px; text-align: center; }}
                .content {{ padding: 20px; background-color: #f9f9f9; }}
                .metrics {{ display: flex; justify-content: space-around; margin: 20px 0; }}
                .metric {{ text-align: center; padding: 15px; background-color: white; border-radius: 5px; }}
                .metric-value {{ font-size: 24px; font-weight: bold; color: #1a1a1a; }}
                .metric-label {{ font-size: 12px; color: #666; margin-top: 5px; }}
                .footer {{ text-align: center; padding: 20px; color: #666; font-size: 12px; }}
            </style>
        </head>
        <body>
            <div class="container">
                <div class="header">
                    <h1>Reporte de Conciliación</h1>
                </div>
                <div class="content">
                    <p>Estimado/a,</p>
                    <p>Se ha completado una conciliación automática para <strong>{tenant_nombre}</strong>.</p>
                    
                    <div class="metrics">
                        <div class="metric">
                            <div class="metric-value">{rfcs_procesados}</div>
                            <div class="metric-label">RFCs Procesados</div>
                        </div>
                        <div class="metric">
                            <div class="metric-value">{coincidencias}</div>
                            <div class="metric-label">Coincidencias</div>
                        </div>
                    </div>
                    
                    <p><strong>Tipo de Conciliación:</strong> {tipo_conciliacion}</p>
                    <p><strong>Fecha:</strong> {fecha_conciliacion}</p>
                    
                    <p>El reporte completo en PDF se adjunta a este correo.</p>
                    
                    <p>Saludos,<br>Equipo AxFiiS</p>
                </div>
                <div class="footer">
                    <p>Este es un correo automático, por favor no responder.</p>
                </div>
            </div>
        </body>
        </html>
        """
        text_body = f"""
Reporte de Conciliación

Se ha completado una conciliación automática para {tenant_nombre}.

RFCs Procesados: {rfcs_procesados}
Coincidencias: {coincidencias}
Tipo de Conciliación: {tipo_conciliacion}
Fecha: {fecha_conciliacion}

El reporte completo en PDF se adjunta a este correo.

Saludos,
Equipo AxFiiS
        """

        try:
            raw_message = self._crear_mensaje_raw(
                from_email=self.sender_email,
                to_emails=destinatarios, 
                subject=f"Reporte de Conciliación - {tenant_nombre}",
                html_body=html_body,
                text_body=text_body,
                attachment=attachment,
                filename=filename
            )
            response = self.ses_client.send_raw_email(
                Source=self.sender_email,
                Destinations=destinatarios, 
                RawMessage={'Data': raw_message}
            )
            
            logger.success(f"Correo enviado a {len(destinatarios)} destinatarios. MessageId: {response.get('MessageId')}")
            logger.info(f"Destinatarios: {', '.join(destinatarios)}")
            return True
            
        except ClientError as e:
            error_code = e.response.get('Error', {}).get('Code', 'Unknown')
            logger.error(f" Error enviando correo a {len(destinatarios)} destinatarios: {error_code} - {str(e)}")
            return False
            
        except Exception as e:
            logger.error(f" Error inesperado enviando correo a {len(destinatarios)} destinatarios: {str(e)}")
            return False
    
    def _crear_mensaje_raw(
        self,
        from_email: str,
        to_emails: List[str],
        subject: str,
        html_body: str,
        text_body: str,
        attachment: bytes,
        filename: str
    ) -> bytes:
        """
        Crea un mensaje raw para SES con HTML, texto plano y adjunto
        
        Args:
            from_email: Email del remitente
            to_emails: Lista de emails destinatarios
            subject: Asunto del correo
            html_body: Cuerpo HTML
            text_body: Cuerpo en texto plano
            attachment: Contenido del adjunto (bytes)
            filename: Nombre del archivo adjunto
            
        Returns:
            Mensaje raw en formato bytes
        """
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        from email.mime.application import MIMEApplication
        from email.header import Header
        
        msg = MIMEMultipart('mixed')
        msg['From'] = from_email
        msg['To'] = ', '.join(to_emails)
        msg['Subject'] = subject

        msg_alternative = MIMEMultipart('alternative')
        msg.attach(msg_alternative)
        
        part_text = MIMEText(text_body, 'plain', 'utf-8')
        msg_alternative.attach(part_text)

        part_html = MIMEText(html_body, 'html', 'utf-8')
        msg_alternative.attach(part_html)
        part_attachment = MIMEApplication(attachment, 'pdf')
        part_attachment.add_header(
            'Content-Disposition',
            'attachment',
            filename=Header(filename, 'utf-8').encode()
        )
        part_attachment.add_header('Content-Type', 'application/pdf')
        msg.attach(part_attachment)
        return msg.as_string().encode('utf-8')
    def enviar_correo_recuperacion_password(
        self,
        email: str,
        nombre: str,
        token_recuperacion: str,
        frontend_url: str
    ) -> bool:
        """
        Envía correo para recuperación de contraseña con un token temporal.

        Args:
            email: Email del destinatario
            nombre: Nombre del usuario
            token_recuperacion: Token JWT para reset de password (expira en minutos)
            frontend_url: URL del frontend donde el usuario restablecerá la contraseña

        Returns:
            True si el correo se envió correctamente, False si falló
        """

        try:
            reset_url = f"{frontend_url}/?token={token_recuperacion}"

            html_body = f"""
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
                    .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
                    .header {{ background-color: #1a1a1a; color: white; padding: 20px; text-align: center; }}
                    .content {{ padding: 20px; background-color: #f9f9f9; }}
                    .button {{ display: inline-block; padding: 12px 30px; background-color: #1a1a1a; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }}
                    .button:hover {{ background-color: #333; }}
                    .footer {{ text-align: center; padding: 20px; color: #666; font-size: 12px; }}
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>Recuperación de Contraseña</h1>
                    </div>
                    <div class="content">
                        <p>Hola {nombre},</p>
                        <p>Hemos recibido una solicitud para restablecer tu contraseña.</p>

                        <div style="text-align: center;">
                            <a href="{reset_url}" class="button">Restablecer Contraseña</a>
                        </div>

                        <p>O copia este enlace en tu navegador:</p>
                        <p style="word-break: break-all; color: #0066cc;">{reset_url}</p>

                        <p>Si tú no solicitaste este cambio, puedes ignorar este mensaje.</p>

                        <p>Saludos,<br>Equipo AxFiiS</p>
                    </div>
                    <div class="footer">
                        <p>Este enlace expirará en 15 minutos.</p>
                    </div>
                </div>
            </body>
            </html>
            """

            text_body = f"""
    Recuperación de Contraseña - AxFiiS

    Hola {nombre},

    Hemos recibido una solicitud para restablecer tu contraseña.

    Haz clic en este enlace:
    {reset_url}

    Si tú no solicitaste este cambio, simplemente ignora este correo.

    Este enlace expirará en 15 minutos.

    Saludos,
    Equipo AxFiiS
            """

            raw_message = self._crear_mensaje_simple(
                from_email=self.sender_email,
                to_email=email,
                subject="Restablecer tu contraseña - AxFiiS",
                html_body=html_body,
                text_body=text_body
            )

            response = self.ses_client.send_raw_email(
                Source=self.sender_email,
                Destinations=[email],
                RawMessage={'Data': raw_message}
            )

            logger.success(f"📨 Email de recuperación enviado a {email}. MessageId: {response.get('MessageId')}")
            return True

        except Exception as e:
            logger.error(f"❌ Error enviando correo de recuperación a {email}: {str(e)}")
            return False
    
    def enviar_correo_verificacion(
        self,
        email: str,
        nombre: str,
        token_verificacion: str,
        frontend_url: str
    ) -> bool:
        """
        Envía correo de verificación de email a un usuario
        
        Args:
            email: Email del destinatario
            nombre: Nombre del usuario
            token_verificacion: Token JWT para verificación
            frontend_url: URL base del frontend (el link apunta al frontend)
            
        Returns:
            True si el correo se envió correctamente, False si falló
        """
        try:
            verification_url = f"{frontend_url}?token={token_verificacion}"
            html_body = f"""
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
                    .container {{ max-width: 600px; margin: 0 auto; padding: 20px; }}
                    .header {{ background-color: #1a1a1a; color: white; padding: 20px; text-align: center; }}
                    .content {{ padding: 20px; background-color: #f9f9f9; }}
                    .button {{ display: inline-block; padding: 12px 30px; background-color: #1a1a1a; color: white; text-decoration: none; border-radius: 5px; margin: 20px 0; }}
                    .button:hover {{ background-color: #333; }}
                    .warning {{ background-color: #fff3cd; border-left: 4px solid #ffc107; padding: 15px; margin: 20px 0; }}
                    .footer {{ text-align: center; padding: 20px; color: #666; font-size: 12px; }}
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>Verificación de Email</h1>
                    </div>
                    <div class="content">
                        <p>Hola {nombre},</p>
                        <p>Gracias por registrarte en AxFiiS. Para completar tu registro y poder recibir reportes y notificaciones, necesitas verificar tu dirección de correo electrónico.</p>
                        
                        <div style="text-align: center;">
                            <a href="{verification_url}" class="button">Verificar Email</a>
                        </div>
                        
                        <p>O copia y pega este enlace en tu navegador:</p>
                        <p style="word-break: break-all; color: #0066cc;">{verification_url}</p>
                        
                        <div class="warning">
                            <strong>⚠️ Importante:</strong> Sin verificar tu email, no podrás recibir reportes de conciliación ni otras notificaciones importantes.
                        </div>
                        
                        <p>Si no creaste esta cuenta, puedes ignorar este correo.</p>
                        
                        <p>Saludos,<br>Equipo AxFiiS</p>
                    </div>
                    <div class="footer">
                        <p>Este es un correo automático, por favor no responder.</p>
                        <p>El enlace de verificación expirará en 24 horas.</p>
                    </div>
                </div>
            </body>
            </html>
            """
            
            text_body = f"""
Verificación de Email - AxFiiS

Hola {nombre},

Gracias por registrarte en AxFiiS. Para completar tu registro y poder recibir reportes y notificaciones, necesitas verificar tu dirección de correo electrónico.

Haz clic en el siguiente enlace para verificar tu email:
{verification_url}

⚠️ IMPORTANTE: Sin verificar tu email, no podrás recibir reportes de conciliación ni otras notificaciones importantes.

Si no creaste esta cuenta, puedes ignorar este correo.

Saludos,
Equipo AxFiiS

---
Este es un correo automático, por favor no responder.
El enlace de verificación expirará en 24 horas.
            """
            
            raw_message = self._crear_mensaje_simple(
                from_email=self.sender_email,
                to_email=email,
                subject="Verifica tu email - AxFiiS",
                html_body=html_body,
                text_body=text_body
            )
            
            response = self.ses_client.send_raw_email(
                Source=self.sender_email,
                Destinations=[email],
                RawMessage={'Data': raw_message}
            )
            
            logger.success(f"Correo de verificación enviado a {email}. MessageId: {response.get('MessageId')}")
            return True
            
        except ClientError as e:
            error_code = e.response.get('Error', {}).get('Code', 'Unknown')
            logger.error(f" Error enviando correo de verificación a {email}: {error_code} - {str(e)}")
            return False
        except Exception as e:
            logger.error(f"Error inesperado enviando correo de verificación a {email}: {str(e)}")
            return False
        
    def enviar_correo_aviso_vencimiento_plan(
        self,
        email: str,
        nombre: str,
        plan_nombre: str,
        fecha_vencimiento: str,
        stripe_cancel_url: str
    ) -> bool:
        """
        Envía correo avisando que el plan vence en 3 días
        """

        try:
            renovar_url = f"{stripe_cancel_url}"

            html_body = f"""
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {{ font-family: Arial, sans-serif; color: #333; }}
                    .container {{ max-width: 600px; margin: auto; }}
                    .header {{ background: #1a1a1a; color: white; padding: 20px; text-align: center; }}
                    .content {{ padding: 20px; background: #f9f9f9; }}
                    .button {{
                        display: inline-block;
                        padding: 12px 24px;
                        background-color: #1a1a1a;
                        color: white;
                        text-decoration: none;
                        border-radius: 4px;
                        margin-top: 20px;
                    }}
                    .warning {{
                        background-color: #fff3cd;
                        border-left: 4px solid #ffc107;
                        padding: 15px;
                        margin: 20px 0;
                    }}
                    .footer {{ font-size: 12px; color: #666; text-align: center; padding: 20px; }}
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>Tu plan está por vencer</h1>
                    </div>
                    <div class="content">
                        <p>Hola {nombre},</p>

                        <p>Tu plan <strong>{plan_nombre}</strong> vencerá el <strong>{fecha_vencimiento}</strong>.</p>

                        <div class="warning">
                            <strong>⚠️ Importante:</strong><br>
                            Si no se realiza el pago, tu cuenta pasará automáticamente al plan Free.
                        </div>

                        <div style="text-align: center;">
                            <a href="{renovar_url}" class="button">
                                Ir AxFiiS
                            </a>
                        </div>

                        <p>Saludos,<br>Equipo AxFiiS</p>
                    </div>
                    <div class="footer">
                        Este es un correo automático, por favor no responder.
                    </div>
                </div>
            </body>
            </html>
            """

            text_body = f"""
    Hola {nombre},

    Tu plan {plan_nombre} vencerá el {fecha_vencimiento}.

    Si no se realiza el pago, tu cuenta pasará automáticamente al plan gratuito.

    Ir a Axfiis:
    {renovar_url}

    Saludos,
    Equipo AxFiiS
            """

            raw_message = self._crear_mensaje_simple(
                from_email=self.sender_email,
                to_email=email,
                subject="Tu plan vence en 3 días",
                html_body=html_body,
                text_body=text_body
            )

            self.ses_client.send_raw_email(
                Source=self.sender_email,
                Destinations=[email],
                RawMessage={"Data": raw_message}
            )

            logger.success(f"Aviso de vencimiento enviado a {email}")
            return True

        except Exception as e:
            logger.error(f" Error enviando aviso de vencimiento a {email}: {e}")
            return False
    
    def enviar_correo_recordatorio_cargar_rfcs(
        self,
        email: str,
        nombre: str,
        plan_nombre: str,
        frontend_url: str
    ) -> bool:
        """
        Envía correo recordando al usuario cargar RFCs cuando tiene plan activo
        pero no ha cargado ningún RFC y hay conciliación disponible
        """
        try:
            cargar_rfcs_url = f"{frontend_url}/app/rfcs"

            html_body = f"""
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {{ font-family: Arial, sans-serif; color: #333; }}
                    .container {{ max-width: 600px; margin: auto; }}
                    .header {{ background: #1a1a1a; color: white; padding: 20px; text-align: center; }}
                    .content {{ padding: 20px; background: #f9f9f9; }}
                    .button {{
                        display: inline-block;
                        padding: 12px 24px;
                        background-color: #1a1a1a;
                        color: white;
                        text-decoration: none;
                        border-radius: 4px;
                        margin-top: 20px;
                    }}
                    .info {{
                        background-color: #e7f3ff;
                        border-left: 4px solid #2196F3;
                        padding: 15px;
                        margin: 20px 0;
                    }}
                    .footer {{ font-size: 12px; color: #666; text-align: center; padding: 20px; }}
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>Recuerda cargar tus RFCs</h1>
                    </div>
                    <div class="content">
                        <p>Hola {nombre},</p>

                        <p>Te recordamos que tienes un plan activo <strong>{plan_nombre}</strong> en AxFiiS pero aún no has cargado ningún RFC en tu cuenta.</p>

                        <div class="info">
                            <strong>Hay una nueva conciliación disponible</strong> con información actualizada del SAT y DOF que podrías estar aprovechando.
                        </div>

                        <div style="text-align: center;">
                            <a href="{cargar_rfcs_url}" class="button">
                                Cargar mis RFCs ahora
                            </a>
                        </div>

                        <p>Saludos,<br>Equipo AxFiiS</p>
                    </div>
                    <div class="footer">
                        Este es un correo automático, por favor no responder.
                    </div>
                </div>
            </body>
            </html>
            """

            text_body = f"""
Hola {nombre},

Te recordamos que tienes un plan activo {plan_nombre} en AxFiiS pero aún no has cargado ningún RFC en tu cuenta.

Hay una nueva conciliación disponible con información actualizada del SAT y DOF que podrías estar aprovechando.

Cargar mis RFCs ahora: {cargar_rfcs_url}

Saludos,
Equipo AxFiiS
            """

            raw_message = self._crear_mensaje_simple(
                from_email=self.sender_email,
                to_email=email,
                subject="Recuerda cargar tus RFCs - Nueva conciliación disponible",
                html_body=html_body,
                text_body=text_body
            )

            self.ses_client.send_raw_email(
                Source=self.sender_email,
                Destinations=[email],
                RawMessage={"Data": raw_message}
            )

            logger.success(f"Recordatorio de cargar RFCs enviado a {email}")
            return True

        except Exception as e:
            logger.error(f" Error enviando recordatorio de cargar RFCs a {email}: {e}")
            return False
    
    def enviar_correo_plan_expirado(
        self,
        email: str,
        nombre: str,
        plan_anterior_nombre: str,
        rfcs_desactivados: int,
        usuarios_desactivados: int,
        frontend_url: str
    ) -> bool:
        """
        Envía correo notificando que el plan ha expirado y se cambió a plan Free
        """
        try:
            ir_axfiis_url = f"{frontend_url}/app/plan"

            # Construir mensaje de recursos desactivados
            mensaje_recursos = ""
            if rfcs_desactivados > 0 and usuarios_desactivados > 0:
                mensaje_recursos = f"Se han desactivado {rfcs_desactivados} RFCs y {usuarios_desactivados} usuarios para ajustarse a los límites del plan Free."
            elif rfcs_desactivados > 0:
                mensaje_recursos = f"Se han desactivado {rfcs_desactivados} RFCs para ajustarse a los límites del plan Free."
            elif usuarios_desactivados > 0:
                mensaje_recursos = f"Se han desactivado {usuarios_desactivados} usuarios para ajustarse a los límites del plan Free."
            else:
                mensaje_recursos = "No se desactivaron recursos adicionales."

            html_body = f"""
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <style>
                    body {{ font-family: Arial, sans-serif; color: #333; }}
                    .container {{ max-width: 600px; margin: auto; }}
                    .header {{ background: #1a1a1a; color: white; padding: 20px; text-align: center; }}
                    .content {{ padding: 20px; background: #f9f9f9; }}
                    .button {{
                        display: inline-block;
                        padding: 12px 24px;
                        background-color: #1a1a1a;
                        color: white;
                        text-decoration: none;
                        border-radius: 4px;
                        margin-top: 20px;
                    }}
                    .warning {{
                        background-color: #fff3cd;
                        border-left: 4px solid #ffc107;
                        padding: 15px;
                        margin: 20px 0;
                    }}
                    .footer {{ font-size: 12px; color: #666; text-align: center; padding: 20px; }}
                </style>
            </head>
            <body>
                <div class="container">
                    <div class="header">
                        <h1>Tu plan ha expirado</h1>
                    </div>
                    <div class="content">
                        <p>Hola {nombre},</p>

                        <p>Tu plan <strong>{plan_anterior_nombre}</strong> ha expirado y tu cuenta ha sido cambiada automáticamente al plan Free.</p>

                        <div class="warning">
                            <strong>Importante:</strong><br>
                            {mensaje_recursos}
                        </div>

                        <div style="text-align: center;">
                            <a href="{ir_axfiis_url}" class="button">
                                Ver mi plan
                            </a>
                        </div>

                        <p>Saludos,<br>Equipo AxFiiS</p>
                    </div>
                    <div class="footer">
                        Este es un correo automático, por favor no responder.
                    </div>
                </div>
            </body>
            </html>
            """

            text_body = f"""
Hola {nombre},

Tu plan {plan_anterior_nombre} ha expirado y tu cuenta ha sido cambiada automáticamente al plan Free.

{mensaje_recursos}

Ver mi plan: {ir_axfiis_url}

Saludos,
Equipo AxFiiS
            """

            raw_message = self._crear_mensaje_simple(
                from_email=self.sender_email,
                to_email=email,
                subject="Tu plan ha expirado - Cambio a plan Free",
                html_body=html_body,
                text_body=text_body
            )

            self.ses_client.send_raw_email(
                Source=self.sender_email,
                Destinations=[email],
                RawMessage={"Data": raw_message}
            )

            logger.success(f"Notificación de plan expirado enviada a {email}")
            return True

        except Exception as e:
            logger.error(f" Error enviando notificación de plan expirado a {email}: {e}")
            return False
    
    def _crear_mensaje_simple(
        self,
        from_email: str,
        to_email: str,
        subject: str,
        html_body: str,
        text_body: str
    ) -> bytes:
        """
        Crea un mensaje raw para SES con HTML y texto plano (sin adjuntos)
        
        Args:
            from_email: Email del remitente
            to_email: Email destinatario
            subject: Asunto del correo
            html_body: Cuerpo HTML
            text_body: Cuerpo en texto plano
            
        Returns:
            Mensaje raw en formato bytes
        """
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        msg = MIMEMultipart('alternative')
        msg['From'] = from_email
        msg['To'] = to_email
        msg['Subject'] = subject
        part_text = MIMEText(text_body, 'plain', 'utf-8')
        msg.attach(part_text)
        part_html = MIMEText(html_body, 'html', 'utf-8')
        msg.attach(part_html)
        return msg.as_string().encode('utf-8')
email_service = EmailService()

