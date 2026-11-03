// Service worker registration using workbox-window.
// Wires to window events so the SWUpdateToast UI can prompt user to refresh.
// The actual SW file path is provided by vite-plugin-pwa virtual module at build time.
import { Workbox } from 'workbox-window';

const EVENT_UPDATE = 'pwa:update-available';
const EVENT_APPLY = 'pwa:apply-update';

export function registerServiceWorker() {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator)) return;
  // Under refsale.ru/kokonkoop the origin's service worker is RefSale's
  if (import.meta.env.BASE_URL !== '/') return;
  // Only register on secure origins (https or localhost). On http production it would no-op.
  const isSecure =
    window.isSecureContext ||
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1';
  if (!isSecure) return;

  const wb = new Workbox('/sw.js', { scope: '/' });

  wb.addEventListener('waiting', () => {
    // A new SW is waiting to activate — ask user via toast
    window.dispatchEvent(new CustomEvent(EVENT_UPDATE));
  });

  wb.addEventListener('controlling', () => {
    // SW took control — reload to pick up new assets
    window.location.reload();
  });

  // User clicked "Обновить" in the toast
  window.addEventListener(EVENT_APPLY, () => {
    wb.messageSkipWaiting();
  });

  wb.register().catch((err: unknown) => {
    // SW registration failure shouldn't break the app
    console.warn('[PWA] SW registration failed:', err);
  });
}
