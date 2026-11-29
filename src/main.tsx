import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { DesktopLogin } from './screens/DesktopLogin'
import { Capacitor } from '@capacitor/core'

if (!Capacitor.isNativePlatform()) {
  void import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }))
}

// Opened by the Windows app for Google sign-in in the normal browser.
const params = new URLSearchParams(location.search)
const desktopPort = Number(params.get('desktop-login'))
const desktopState = params.get('state') ?? ''
const desktopLogin = Number.isInteger(desktopPort) && desktopPort > 1024 && desktopPort < 65536 && /^[0-9a-f]{32}$/.test(desktopState)

createRoot(document.getElementById('root')!).render(
  <StrictMode>{desktopLogin ? <DesktopLogin port={desktopPort} state={desktopState} /> : <App />}</StrictMode>,
)
