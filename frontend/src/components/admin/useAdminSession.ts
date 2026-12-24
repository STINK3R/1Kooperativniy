import { useCallback, useEffect, useState } from 'react';
import type { AdminApi, Row } from './types';

export const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.BASE_URL.replace(/\/$/, '');

/**
 * Вход в админку: сессия администратора RefSale открывает и эту. Обе лежат в
 * cookie, которые скрипты прочитать не могут, и сервер верит им только вместе
 * с заголовком ниже: чужой сайт добавить его не может. Выход или смена пароля
 * в RefSale закрывают и эту админку.
 */
export function useAdminSession() {
  const [state, setState] = useState<'loading' | 'ready' | 'denied'>('loading');
  const [error, setError] = useState('');
  const [admin, setAdmin] = useState<Row | null>(null);

  const api = useCallback<AdminApi>(async (path, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set('X-Admin-Request', '1');
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    let response: Response;
    try { response = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'same-origin' }); }
    catch { throw new Error('Нет связи с сервером. Проверьте интернет и повторите.'); }
    const body = await response.json().catch(() => ({}));
    if (response.status === 401 && !path.startsWith('/api/admin/sso/')) throw new Error('Вход закончился. Обновите страницу.');
    if (!response.ok) throw new Error(body.error || 'Ошибка сервера');
    return body;
  }, []);

  useEffect(() => {
    let alive = true;
    // Раньше вход хранился там, где его видели скрипты
    localStorage.removeItem('admin_session');
    sessionStorage.removeItem('kokonkoop_admin');
    sessionStorage.removeItem('kokonkoop_admin_token');
    api('/api/admin/sso/exchange', { method: 'POST' })
      .then((result: Row) => { if (alive) { setAdmin(result.admin || null); setState('ready'); } })
      .catch((e: Error) => { if (alive) { setError(e.message); setState('denied'); } });
    return () => { alive = false; };
  }, [api]);

  /** Выход закрывает всё сразу: и эту админку, и админку RefSale. */
  const logout = useCallback(async () => {
    await api('/api/admin/sso/logout', { method: 'POST' });
    window.location.href = '/admin';
  }, [api]);

  return { api, state, error, name: String(admin?.display_name || admin?.username || ''), logout };
}
