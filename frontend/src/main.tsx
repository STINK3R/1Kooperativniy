import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'
import AdminApp from './components/admin/AdminApp'
import PokerAdminApp from './components/admin/PokerAdminApp'
import { registerServiceWorker } from './utils/registerSW'
import { installAuthFetch } from './api/authToken'

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
// The game's admin is a page of its own (refsale.ru/poker/admin), next to
// RefSale's panel; it is built here because it shares the components.
const POKER_ADMIN = '/poker/admin';
const isPokerAdmin = window.location.pathname === POKER_ADMIN;
const isCoopAdmin = window.location.pathname === `${basePath}/admin` || window.location.pathname === '/admin';
const isAdminPage = isPokerAdmin || isCoopAdmin;
// Public/member pages use the cooperative member token. The admin app uses
// only its HttpOnly SSO cookie; attaching coop_token there would override the
// admin cookie and make an authenticated administrator look like a member.
if (!isAdminPage) installAuthFetch()

const root = createRoot(document.getElementById('root')!);
const query = new URLSearchParams(window.location.search);
if (isCoopAdmin && query.get('tab') === 'poker') {
  // Links from when the game was a section of the cooperative's panel
  window.location.replace(POKER_ADMIN + (query.get('sec') ? `?sec=${encodeURIComponent(query.get('sec') || '')}` : ''));
} else if (isPokerAdmin) {
  document.documentElement.dataset.admin = 'poker';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#FFD60A');
  root.render(<StrictMode><PokerAdminApp /></StrictMode>);
} else if (isCoopAdmin) {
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
