import React from 'react'
import '../styles/home.css'
import ReporteCumpliaPreview from '../components/ReportePreview'
import FeatureGridPrivacidad from '../components/FeatureGridPrivacidad'
import PricingPlans from '../components/PricingPlans.jsx'
import Hero from '../components/Hero.jsx'
import { useNavigate, Navigate } from 'react-router-dom'
export default function Home() {
  
  return (
    <div className="home">
      <Hero></Hero>
      <ReporteCumpliaPreview></ReporteCumpliaPreview>
      <FeatureGridPrivacidad></FeatureGridPrivacidad>
      <PricingPlans></PricingPlans>
    </div>
  )
}
