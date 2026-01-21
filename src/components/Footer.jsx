import React from 'react'
import '../styles/footer.css'
import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <span className="logo-dot" /> Cumplia
          <p className="muted">Hecho en México con datos seguros y cumplimiento inteligente.</p>
        </div>

        <div className="cols">
          <div>
            {/* <h4>Producto</h4> */}
            <ul>
              {/* <li><a href="#">Core</a></li>
              <li><a href="#">Insights</a></li> */}
              {/* <li><a href="#">API</a></li> */}
            </ul>
          </div>
          <div>
            <h4>Recursos</h4>
            <ul>
              {/* <li><a href="#">Blog</a></li>
              <li><a href="#">Guías SAT</a></li> */}
              <li><a href="/faqs">FAQ</a></li>
            </ul>
          </div>
          <div>
            <h4>Legal</h4>
            <ul>
              <Link to="/doc/privacidad"><li>Privacidad</li></Link>
              <Link to="/doc/terminos"><li>Términos</li></Link>
              {/* <li><a href="#">Privacidad</a></li> */}
              {/* <li><a href="#">Términos</a></li> */}
              <Link to="/contact"><li>Contacto</li></Link>
              {/* <li><a href="#">Contacto</a></li> */}
            </ul>
          </div>
        </div>
      </div>
      <div className="subfooter">© 2025 Cumplia</div>
    </footer>
  )
}
