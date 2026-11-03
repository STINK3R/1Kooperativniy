import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import { registerServiceWorker } from './utils/registerSW'
import { installAuthFetch } from './api/authToken'

// Must run before the first API call so authenticated requests carry the token.
installAuthFetch()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || '/'}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

// Register the PWA service worker after the app has mounted so it never blocks first paint.
if (typeof window !== 'undefined') {
  if (document.readyState === 'complete') {
    registerServiceWorker()
  } else {
    window.addEventListener('load', () => registerServiceWorker(), { once: true })
  }
}
