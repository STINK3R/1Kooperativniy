import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import AdminApp from './components/admin/AdminApp'
import { registerServiceWorker } from './utils/registerSW'
import { installAuthFetch } from './api/authToken'

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const isAdminPage = window.location.pathname === `${basePath}/admin` || window.location.pathname === '/admin';
// Public/member pages use the cooperative member token. The admin app uses
// only its HttpOnly SSO cookie; attaching coop_token there would override the
// admin cookie and make an authenticated administrator look like a member.
if (!isAdminPage) installAuthFetch()

const root = createRoot(document.getElementById('root')!);
if (isAdminPage) {
  root.render(<StrictMode><AdminApp /></StrictMode>);
} else {
  root.render(
    <StrictMode>
      <BrowserRouter basename={basePath || '/'}>
        <App />
      </BrowserRouter>
    </StrictMode>,
  );
}

// Register the PWA service worker after the app has mounted so it never blocks first paint.
if (typeof window !== 'undefined' && !isAdminPage) {
  if (document.readyState === 'complete') {
    registerServiceWorker()
  } else {
    window.addEventListener('load', () => registerServiceWorker(), { once: true })
  }
}
