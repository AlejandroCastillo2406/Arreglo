import React, { useState } from 'react';
import '../styles/contact.css'; // Asegúrate de crear este archivo (paso 2)
import { Send, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';

export default function Contact() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '', // Motivo
    message: ''  // Comentarios
  });

  const [status, setStatus] = useState('idle'); // idle | loading | success | error
  const [responseMsg, setResponseMsg] = useState('');

  // Manejo de cambios en los inputs
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // Validación simple
  const validateForm = () => {
    if (!formData.name.trim()) return "El nombre es obligatorio.";
    if (!formData.email.includes('@')) return "Ingresa un correo válido.";
    if (!formData.subject) return "Selecciona un motivo.";
    if (formData.message.length < 10) return "El mensaje es muy corto.";
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const error = validateForm();
    if (error) {
      setStatus('error');
      setResponseMsg(error);
      return;
    }

    setStatus('loading');
    setResponseMsg('');

    try {
      // Usamos el endpoint AJAX de FormSubmit
      const res = await fetch("https://formsubmit.co/ajax/marco.navez@raukeit.com", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          _subject: `Nuevo contacto web: ${formData.subject}`, // Asunto del correo
          _template: "table", // Formato bonito en tu inbox
          _captcha: "false",  // Desactiva captcha si quieres (opcional)
          nombre: formData.name,
          email: formData.email,
          motivo: formData.subject,
          mensaje: formData.message
        })
      });

      const data = await res.json();

      if (res.ok) {
        setStatus('success');
        setResponseMsg("¡Mensaje enviado! Nos pondremos en contacto contigo pronto.");
        setFormData({ name: '', email: '', subject: '', message: '' }); // Limpiar form
      } else {
        throw new Error(data.message || "Error al enviar");
      }
    } catch (err) {
      setStatus('error');
      setResponseMsg("Hubo un problema al enviar el mensaje. Intenta de nuevo.");
    }
  };

  return (
    <section className="contact-page">
      <div className="contact-container">
        
        {/* Cabecera visual similar al PDF */}
        <div className="contact-header">
          <h1>Hablemos de tu <span className="highlight">Cumplimiento</span></h1>
          <p>
            ¿Tienes dudas sobre los planes o necesitas una solución a medida? 
            Completa el formulario y nuestro equipo te responderá en breve.
          </p>
        </div>

        {/* Tarjeta del Formulario */}
        <div className="contact-card">
          <form onSubmit={handleSubmit}>
            
            {/* Mensajes de Estado */}
            {status === 'error' && (
              <div className="msg-box error">
                <AlertCircle size={18} /> {responseMsg}
              </div>
            )}
            {status === 'success' && (
              <div className="msg-box success">
                <CheckCircle size={18} /> {responseMsg}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="name">Nombre completo</label>
              <input
                type="text"
                name="name"
                id="name"
                placeholder="Juan Pérez"
                value={formData.name}
                onChange={handleChange}
                disabled={status === 'loading'}
              />
            </div>

            <div className="form-group">
              <label htmlFor="email">Correo electrónico</label>
              <input
                type="email"
                name="email"
                id="email"
                placeholder="tu@empresa.com"
                value={formData.email}
                onChange={handleChange}
                disabled={status === 'loading'}
              />
            </div>

            <div className="form-group">
              <label htmlFor="subject">Motivo de contacto</label>
              <select
                name="subject"
                id="subject"
                value={formData.subject}
                onChange={handleChange}
                disabled={status === 'loading'}
                className={!formData.subject ? "placeholder-option" : ""}
              >
                <option value="" disabled>Selecciona una opción</option>
                <option value="Ventas">Información sobre planes</option>
                <option value="Soporte">Soporte técnico</option>
                <option value="Demo">Agendar una demo</option>
                <option value="Otro">Otro asunto</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="message">Comentarios</label>
              <textarea
                name="message"
                id="message"
                rows="4"
                placeholder="Cuéntanos cómo podemos ayudarte..."
                value={formData.message}
                onChange={handleChange}
                disabled={status === 'loading'}
              ></textarea>
            </div>

            <button type="submit" className="btn-submit" disabled={status === 'loading'}>
              {status === 'loading' ? (
                <>Enviando <Loader2 className="spin" size={18}/></>
              ) : (
                <>Enviar mensaje <Send size={18}/></>
              )}
            </button>

          </form>
        </div>
      </div>
    </section>
  );
}