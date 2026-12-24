import { useCallback, useEffect, useState } from 'react';
import type { AdminApi, Row } from './types';

export const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.BASE_URL.replace(/\/$/, '');
const WHO = 'kokonkoop_admin';

function sourceAdminToken(): string {
  try {
    const value = JSON.parse(localStorage.getItem('admin_session') || 'null');
    return typeof value?.token === 'string' ? value.token : '';
  } catch { return ''; }
}

/**
 * Вход в админку: сессия администратора RefSale меняется на защищённую cookie,
 * которую скрипты прочитать не могут. Один вход на админку кооператива и игры.
 */
export function useAdminSession() {
  const [state, setState] = useState<'loading' | 'ready' | 'denied'>('loading');
  const [error, setError] = useState('');
  const [admin, setAdmin] = useState<Row | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(WHO) || 'null'); } catch { return null; }
  });

  const api = useCallback<AdminApi>(async (path, init = {}) => {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    let response: Response;
    try { response = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'same-origin' }); }
    catch { throw new Error('Нет связи с сервером. Проверьте интернет и повторите.'); }
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error('Вход устарел. Обновите страницу.');
    if (!response.ok) throw new Error(body.error || 'Ошибка сервера');
    return body;
  }, []);

  useEffect(() => {
    let alive = true;
    // Старый токен, который был виден скриптам, больше не нужен
    sessionStorage.removeItem('kokonkoop_admin_token');
    const start = async () => {
      try {
        const token = sourceAdminToken();
        if (!token) throw new Error('Сначала войдите в админку RefSale в этом браузере.');
        const result = await api('/api/admin/sso/exchange', { method: 'POST', body: JSON.stringify({ source_token: token }) })
          .catch((e: Error) => { throw new Error(e.message.startsWith('Вход устарел') ? 'Войдите в админку RefSale заново.' : e.message); });
        sessionStorage.setItem(WHO, JSON.stringify(result.admin || null));
        if (!alive) return;
        setAdmin(result.admin || null); setState('ready');
      } catch (e) { if (alive) { setError((e as Error).message); setState('denied'); } }
    };
    void start();
    return () => { alive = false; };
  }, [api]);

  /** Выход закрывает всё сразу: и эту админку, и админку RefSale в этом браузере. */
  const logout = useCallback(async () => {
    try { await fetch(`${API_BASE}/api/admin/sso/logout`, { method: 'POST', credentials: 'same-origin' }); } catch { /* Cookie истечёт сама */ }
    sessionStorage.removeItem(WHO);
    localStorage.removeItem('admin_session');
    window.location.href = '/admin';
  }, []);

  return { api, state, error, name: String(admin?.display_name || admin?.username || ''), logout };
}
