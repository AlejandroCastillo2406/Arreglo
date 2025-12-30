import React from 'react'
import { Routes, Route } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import Home from './pages/Home.jsx'
import Features from './pages/Features.jsx'
import Plans from './pages/Plans.jsx'
import Security from './pages/Security.jsx'
import Resources from './pages/Resources.jsx'
import VerifyEmailPage from './pages/VerifyEmailPage.jsx'
import ForgotPasswordPage from './pages/ForgotPassword.jsx'
import VistaDemoPdf from './components/VistaDemoPdf.jsx'
import Contact from './components/Contact.jsx'
import UsuariosPage from './dashboard/pages/UsuariosPage.jsx'
import FaqsWidget from './dashboard/components/FaqsWidget.jsx'
import PdfViewer from './components/PdfViewer.jsx'
// import UpgradePlanModule from './dashboard/components/UpgradePlan.jsx'
import {lazy , Suspense} from "react";
import { AppDataProvider } from './dashboard/context/AppDataContext.jsx';
const DashboardShell = lazy(() => import('./dashboard/DashboardShell.jsx'));

export default function App() {
  return (
    <AppDataProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Home />} />
          <Route path="/caracteristicas" element={<Features />} />
          <Route path="/planes" element={<Plans />} />
        <Route path="/seguridad" element={<Security />} />
        <Route path="/recursos" element={<Resources />} />
        <Route path="/verificar-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/Contact" element={<Contact />} />
        <Route path="/faqs" element={<FaqsWidget />} />
      </Route>
      <Route path='/app/*' element={
          <Suspense fallback={<div style={{ padding: 24 }}>Cargando panel…</div>}>
            <DashboardShell />
          </Suspense>
        } />
      <Route path="/ver-demo" element={<VistaDemoPdf />} />
      <Route path="/doc/:doc" element={<PdfViewer />} />
      {/* <Route path="/upgrade-plan" element={<UpgradePlanModule />} /> */}
    </Routes>
    </AppDataProvider>
  )
}
