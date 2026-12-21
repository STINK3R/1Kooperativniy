import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeft, Box, Check, CircleAlert, Coins, CreditCard, FileText, Headset, Loader2, LogOut, MessageCircle, Music2, Package, Paperclip, RefreshCw, Search, ShieldCheck, ShoppingBag, Tag, Ticket, Truck, Users, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import ResourcePanel, { RESOURCE_KEYS } from './ResourcePanel';
import ForumsPanel from './ForumsPanel';
import PokerPanel from './PokerPanel';
import SellerAnalyticsPanel from './SellerAnalyticsPanel';
import CharterPanel from './CharterPanel';
import cooperativeLogo from './kokonkoop-logo.png';
import type { Row } from './types';

const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.BASE_URL.replace(/\/$/, '');

function sourceAdminToken(): string {
  try {
    const value = JSON.parse(localStorage.getItem('admin_session') || 'null');
    return typeof value?.token === 'string' ? value.token : '';
  } catch { return ''; }
}

function safeImages(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((x): x is string => typeof x === 'string' && x.startsWith('/uploads/'));
  if (typeof value !== 'string') return [];
  try { return safeImages(JSON.parse(value)); } catch { return []; }
}

/** Texts are stored HTML-escaped by the API; React escapes again on render. */
function unescapeHtml(value: unknown): string {
  return String(value ?? '').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

const TICKET_STATUS: Record<string, string> = { open: 'Открыто', in_progress: 'В работе', closed: 'Закрыто' };

function dateLabel(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function AdminApp() {
  const [authorized, setAuthorized] = useState(false);
  const [admin, setAdmin] = useState<Row | null>(() => {
    try { return JSON.parse(sessionStorage.getItem('kokonkoop_admin') || 'null'); } catch { return null; }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // RefSale's admin links straight to the game's section: /kokonkoop/admin?tab=poker
  const [tab, setTab] = useState(() => (new URLSearchParams(window.location.search).get('tab') === 'poker' ? 'poker' : 'overview'));
  const [data, setData] = useState<Row>({});
  const [tickets, setTickets] = useState<Row[]>([]);
  const [orderChats, setOrderChats] = useState<Row[]>([]);
  const [activeOrder, setActiveOrder] = useState<Row | null>(null);
  const [activeTicket, setActiveTicket] = useState<Row | null>(null);
  const [messages, setMessages] = useState<Row[]>([]);
  const [reply, setReply] = useState('');
  const [replyFiles, setReplyFiles] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    const response = await fetch(`${API_BASE}${path}`, { ...init, headers, credentials: 'same-origin' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'Ошибка сервера');
    return body;
  }, []);

  // The inboxes are cheap and drive the red counters; the full data set
  // (every product, order and member) is fetched only on demand.
  const loadInbox = useCallback(async () => {
    if (!authorized) return;
    const [support, orders] = await Promise.all([api('/api/admin/support/tickets'), api('/api/admin/order-chats')]);
    setTickets(Array.isArray(support) ? support : []);
    setOrderChats(Array.isArray(orders) ? orders : []);
  }, [api, authorized]);

  const load = useCallback(async () => {
    if (!authorized) return;
    const [summary] = await Promise.all([api('/api/admin/data'), loadInbox()]);
    setData(summary || {});
  }, [api, authorized, loadInbox]);

  useEffect(() => {
    let alive = true;
    // Drop the earlier JavaScript-readable coop token after the cookie-session migration.
    sessionStorage.removeItem('kokonkoop_admin_token');
    const start = async () => {
      try {
        const refToken = sourceAdminToken();
        if (!refToken) throw new Error('Сначала войдите в админку RefSale в этой вкладке браузера.');
        const response = await fetch(`${API_BASE}/api/admin/sso/exchange`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ source_token: refToken }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Не удалось подтвердить доступ RefSale.');
        sessionStorage.setItem('kokonkoop_admin', JSON.stringify(result.admin || null));
        if (alive) setAdmin(result.admin || null);
        if (alive) setAuthorized(true);
        const [summary, support, orders] = await Promise.all([
          api('/api/admin/data'),
          api('/api/admin/support/tickets'),
          api('/api/admin/order-chats'),
        ]);
        if (!alive) return;
        setData(summary || {});
        setTickets(Array.isArray(support) ? support : []);
        setOrderChats(Array.isArray(orders) ? orders : []);
        setError('');
      } catch (e) {
        if (alive) setError((e as Error).message);
      } finally { if (alive) setLoading(false); }
    };
    void start();
    return () => { alive = false; };
    // Initial SSO is exchanged for an HttpOnly, same-site admin session cookie.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authorized) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void loadInbox().catch(() => {}); }, 20000);
    return () => window.clearInterval(timer);
  }, [loadInbox, authorized]);

  const openOrder = async (order: Row) => {
    const orderId = order.order_id ?? order.id;
    setActiveOrder(order); setActiveTicket(null); setMessages([]); setBusy(true);
    try {
      const result = await api(`/api/admin/orders/${orderId}/messages`);
      setMessages(result.messages || []);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const openTicket = async (ticket: Row) => {
    setActiveTicket(ticket); setActiveOrder(null); setMessages([]); setBusy(true);
    try {
      const result = await api(`/api/support/tickets/${ticket.id}/messages`);
      setMessages(Array.isArray(result) ? result : []);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const sendReply = async () => {
    const text = reply.trim();
    if ((!text && !replyFiles.length) || busy) return;
    setBusy(true);
    try {
      const path = activeOrder
        ? `/api/admin/orders/${activeOrder.order_id ?? activeOrder.id}/messages`
        : `/api/support/tickets/${activeTicket?.id}/messages`;
      const item = await api(path, { method: 'POST', body: JSON.stringify({ text, images: replyFiles, sender_name: 'Администратор' }) });
      setMessages((all) => [...all, item]); setReply(''); setReplyFiles([]);
      void loadInbox().catch(() => {});
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const attachFiles = async (input: HTMLInputElement) => {
    const files = Array.from(input.files || []).slice(0, Math.max(0, 4 - replyFiles.length));
    input.value = '';
    for (const file of files) {
      const isVideo = file.type.startsWith('video/');
      if (!file.type.startsWith('image/') && !isVideo) { setError('Можно прикрепить изображение или видео.'); continue; }
      if (file.size > (isVideo ? 50 : 10) * 1024 * 1024) { setError(isVideo ? 'Видео больше 50 МБ.' : 'Изображение больше 10 МБ.'); continue; }
      const form = new FormData(); form.append('file', file); form.append('prefix', 'order_chat');
      try {
        const result = await api('/api/admin/upload', { method: 'POST', body: form });
        if (typeof result.url === 'string' && result.url.startsWith('/uploads/')) setReplyFiles((all) => [...all, result.url].slice(0, 4));
      } catch (e) { setError((e as Error).message || `Не удалось загрузить ${file.name}`); }
    }
  };

  const changeUser = async (user: Row, action: 'approve' | 'block' | 'unblock') => {
    setBusy(true);
    try {
      await api(`/api/admin/users/${user.id}/${action}`, { method: 'PATCH', body: '{}' });
      const result = await api('/api/admin/data'); setData(result || {});
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const logout = async () => {
    try { await fetch(`${API_BASE}/api/admin/sso/logout`, { method: 'POST', credentials: 'same-origin' }); } catch { /* The cookie expires on its own. */ }
    sessionStorage.removeItem('kokonkoop_admin');
    window.location.href = '/admin';
  };

  const filteredProducts = useMemo(() => (data.products || []).filter((p: Row) => `${p.name || ''} ${p.category_name || ''}`.toLowerCase().includes(search.toLowerCase())), [data.products, search]);
  const unreadCount = tickets.filter((t) => t.admin_unread).length + orderChats.filter((c) => c.needs_reply).length;

  if (loading) return <div className="min-h-screen bg-[#F5F8FD] grid place-items-center text-[#42688B]"><Loader2 className="animate-spin" /></div>;
  if (error && !authorized) return <div className="min-h-screen bg-[#F5F8FD] grid place-items-center p-5"><div className="max-w-md rounded-3xl border border-[#C5D4EB] bg-white p-7 text-center shadow-xl"><ShieldCheck className="mx-auto mb-4 text-[#6BA5D7]" size={40} /><h1 className="text-xl font-bold text-slate-800">Админка кооператива</h1><p className="mt-3 text-sm text-slate-600">{error}</p><a className="mt-5 inline-flex rounded-xl bg-[#6BA5D7] px-5 py-3 font-semibold text-white" href="/admin">Открыть админку RefSale</a></div></div>;

  type NavItem = [string, string, LucideIcon, number];
  const groups: Array<[string, NavItem[]]> = [
    ['Работа', [['overview', 'Обзор', Activity, 0], ['orders', 'Заказы', ShoppingBag, orderChats.filter((c) => c.needs_reply).length],
      ['support', 'Обращения', Headset, tickets.filter((t) => t.admin_unread).length], ['users', 'Участники', Users, (data.users || []).filter((u: Row) => !u.is_approved && !u.is_blocked && u.address).length], ['charter', 'Устав', FileText, 0]]],
    ['Каталог', [['categories', 'Категории', Box, 0], ['subcategories', 'Подкатегории', Box, 0], ['products', 'Товары', Package, 0],
      ['suppliers', 'Поставщики', Truck, 0], ['reviews', 'Отзывы', MessageCircle, 0]]],
    ['Сообщество', [['forums', 'Форум', MessageCircle, 0], ['publicChat', 'Общий чат', MessageCircle, 0], ['music', 'Музыка', Music2, 0]]],
    ['Продажи', [['promos', 'Промокоды', Tag, 0], ['quickOrders', 'Быстрые заказы', Ticket, 0], ['quickCodes', 'Коды быстрых заказов', Ticket, 0],
      ['subscriptions', 'Подписки', CreditCard, 0], ['subscriptionOrders', 'Заказы подписок', ShoppingBag, 0], ['subscriptionHistory', 'История подписок', CreditCard, 0],
      ['paymentTemplates', 'Шаблоны оплаты', CreditCard, 0], ['referralStats', 'Рефералы', Users, 0]]],
    ['VIP', [['vipProducts', 'VIP товары', Package, 0], ['vipCategories', 'VIP категории', Box, 0], ['vipSubcategories', 'VIP подкатегории', Box, 0],
      ['vipOrders', 'VIP заказы', ShoppingBag, 0], ['vipSuppliers', 'VIP поставщики', Truck, 0], ['vipSubscriptions', 'VIP подписки', CreditCard, 0],
      ['vipUsers', 'VIP участники', Users, 0], ['vipPromos', 'VIP промокоды', Tag, 0]]],
    ['Продавцы', [['sellers', 'Продавцы', Users, 0], ['sellerProducts', 'Товары продавцов', Package, 0], ['sellerOrders', 'Заказы продавцов', ShoppingBag, 0],
      ['sellerAnalytics', 'Аналитика продавцов', Activity, 0]]],
    ['Система', [['admins', 'Администраторы', ShieldCheck, 0], ['poker', 'Покер на костях', Coins, 0]]],
  ];
  const nav: NavItem[] = groups.flatMap(([, items]) => items);
  const go = (id: string) => { setTab(id); setActiveOrder(null); setActiveTicket(null); setError(''); };

  return (
    <div className="min-h-screen bg-[#F5F8FD] text-slate-800">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#C5D4EB] bg-white/95 px-4 shadow-sm backdrop-blur sm:px-7">
        <div className="flex items-center gap-3"><img src={cooperativeLogo} className="h-9 w-9 rounded-lg object-cover" alt="Логотип кооператива Кокон" /><div><div className="font-extrabold text-[#42688B]">Кооператив Кокон</div><div className="text-[11px] text-slate-500">Администрирование через RefSale</div></div></div>
        <div className="flex items-center gap-3"><span className="hidden text-sm text-slate-500 sm:block">{admin?.display_name || 'Вход подтверждён RefSale'}</span><button onClick={() => void logout()} className="flex items-center gap-2 rounded-xl border border-[#C5D4EB] px-3 py-2 text-sm font-semibold hover:bg-[#EDF3FA]"><LogOut size={16} /> Выйти</button></div>
      </header>
      <div className="mx-auto grid max-w-[1500px] gap-5 p-4 sm:p-6 lg:grid-cols-[220px_1fr]">
        {/* Phones and tablets: the three working tabs with counters, the rest in a grouped list */}
        <div className="space-y-2 lg:hidden">
          <div className="grid grid-cols-3 gap-2">{groups[0][1].slice(0, 3).map(([id, label, Icon, count]) => <button key={id} onClick={() => go(id)} className={`relative flex min-w-0 items-center justify-center gap-1.5 rounded-xl border px-1.5 py-2.5 text-[12px] font-semibold ${tab === id ? 'border-[#6BA5D7] bg-[#6BA5D7] text-white' : 'border-[#C5D4EB] bg-white text-slate-600'}`}><Icon size={16} className="shrink-0" /><span className="truncate">{label}</span>{count > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{count}</span>}</button>)}</div>
          <label className="block"><span className="sr-only">Раздел</span><select value={tab} onChange={(e) => go(e.target.value)} className="h-11 w-full rounded-xl border border-[#C5D4EB] bg-white px-3 text-sm font-semibold text-slate-700">{groups.map(([group, items]) => <optgroup key={group} label={group}>{items.map(([id, label, , count]) => <option key={id} value={id}>{label}{count > 0 ? ` (${count})` : ''}</option>)}</optgroup>)}</select></label>
        </div>
        <aside className="hidden rounded-2xl border border-[#C5D4EB] bg-white p-2 lg:sticky lg:top-[84px] lg:block lg:max-h-[calc(100vh-104px)] lg:self-start lg:overflow-y-auto">
          {groups.map(([group, items]) => <div key={group} className="mb-2 last:mb-0">
            <div className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{group}</div>
            {items.map(([id, label, Icon, count]) => <button key={id} onClick={() => go(id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${tab === id ? 'bg-[#6BA5D7] text-white shadow' : 'text-slate-600 hover:bg-[#EDF3FA]'}`}><Icon size={17} className="shrink-0" /><span className="min-w-0 truncate">{label}</span>{count > 0 && <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] ${tab === id ? 'bg-white/25' : 'bg-red-100 text-red-700'}`}>{count}</span>}</button>)}
          </div>)}
        </aside>

        <main className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-extrabold">{nav.find(([id]) => id === tab)?.[1]}</h1><p className="mt-1 text-sm text-slate-500">Данные обновляются автоматически</p></div><button onClick={() => void load().catch((e) => setError(e.message))} className="flex items-center gap-2 rounded-xl border border-[#C5D4EB] bg-white px-4 py-2.5 text-sm font-semibold hover:bg-[#EDF3FA]"><RefreshCw size={16} /> Обновить</button></div>
          {error && <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><CircleAlert size={17} />{error}<button className="ml-auto" onClick={() => setError('')}><X size={16} /></button></div>}
          {tab === 'overview' && <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{([
            ['Товары', data.products?.length || 0, Package], ['Заказы', data.orders?.length || 0, ShoppingBag], ['Участники', data.users?.length || 0, Users], ['Нужен ответ', unreadCount, MessageCircle],
          ] as Array<[string, number, LucideIcon]>).map(([label, value, Icon]) => <div key={label} className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#C5D4EB] bg-white p-4 shadow-sm sm:gap-4 sm:p-5"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-[#6BA5D7] sm:h-12 sm:w-12"><Icon size={21} /></span><div><div className="text-2xl font-black">{value}</div><div className="text-sm text-slate-500">{label}</div></div></div>)}
            <div className="col-span-2 rounded-2xl border border-[#C5D4EB] bg-white p-5 xl:col-span-4"><h2 className="font-bold">Требуют внимания</h2><div className="mt-3 flex flex-wrap gap-3"><button onClick={() => go('orders')} className={`rounded-xl px-4 py-3 text-sm font-semibold ${orderChats.some((c) => c.needs_reply) ? 'bg-[#FFF1F0] text-red-700' : 'bg-[#EDF3FA] text-slate-600'}`}>Заказы с новыми сообщениями: {orderChats.filter((c) => c.needs_reply).length}</button><button onClick={() => go('support')} className={`rounded-xl px-4 py-3 text-sm font-semibold ${tickets.some((t) => t.admin_unread) ? 'bg-[#FFF1F0] text-red-700' : 'bg-[#EDF3FA] text-slate-600'}`}>Непрочитанные обращения: {tickets.filter((t) => t.admin_unread).length}</button></div></div>
          </div>}

          {tab === 'orders' && <div className="overflow-hidden rounded-2xl border border-[#C5D4EB] bg-white"><div className="divide-y divide-slate-100">{(data.orders || []).length ? (data.orders as Row[]).map((order) => { const thread = orderChats.find((chat) => Number(chat.order_id) === Number(order.id)); return <div key={order.id} className="flex flex-wrap items-center gap-3 p-4 hover:bg-[#F7FAFD]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-[#6BA5D7]"><ShoppingBag size={18} /></span><div className="min-w-0 flex-1"><div className="flex items-center gap-2 font-bold">Заказ №{order.id}{thread?.needs_reply && <i className="h-2.5 w-2.5 rounded-full bg-red-500" aria-label="Нужно ответить" />}</div><div className="truncate text-sm text-slate-500">{order.full_name || 'Покупатель'} · {dateLabel(order.created_at)} · {Number(order.total || 0).toLocaleString('ru-RU')} ₽</div></div><select aria-label={`Статус заказа ${order.id}`} value={order.status || 'new'} onChange={(e) => { const status = e.target.value; void api(`/api/admin/orders/${order.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }).then(() => load()).catch((error) => setError(error.message)); }} className="h-10 rounded-xl border border-[#C5D4EB] bg-white px-3 text-sm font-semibold"><option value="new">Новый</option><option value="processing">В обработке</option><option value="collecting">Сборка</option><option value="ready">Готов к выдаче</option><option value="done">Выполнен</option><option value="cancelled">Отменён</option></select><button disabled={!thread} onClick={() => thread && void openOrder({ ...thread, id: order.id })} className="rounded-xl border border-[#C5D4EB] px-3 py-2 text-sm font-semibold text-[#42688B] disabled:opacity-40">Открыть чат</button></div>; }) : <div className="p-10 text-center text-slate-500">Заказов пока нет</div>}</div></div>}

          {tab === 'support' && <div className="overflow-hidden rounded-2xl border border-[#C5D4EB] bg-white"><div className="divide-y divide-slate-100">{tickets.length ? tickets.map((ticket) => <button key={ticket.id} onClick={() => void openTicket(ticket)} className={`flex w-full items-center gap-3 p-4 text-left hover:bg-[#F7FAFD] ${ticket.admin_unread ? 'bg-red-50' : ''}`}><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-[#6BA5D7]"><Headset size={18} /></span><span className="min-w-0 flex-1"><span className="flex min-w-0 items-center gap-2 font-bold"><span className="truncate">{unescapeHtml(ticket.subject)}</span>{ticket.admin_unread && <i className="h-2.5 w-2.5 rounded-full bg-red-500" />}</span><span className="block text-sm text-slate-500">{ticket.user_name || 'Покупатель'} · {TICKET_STATUS[ticket.status] || ticket.status}</span></span><span className="text-xs text-slate-400">{dateLabel(ticket.updated_at)}</span></button>) : <div className="p-10 text-center text-slate-500">Обращений пока нет</div>}</div></div>}

          {tab === 'users' && <div className="overflow-hidden rounded-2xl border border-[#C5D4EB] bg-white"><div className="divide-y divide-slate-100">{(data.users || []).map((user: Row) => <div key={user.id} className="flex flex-wrap items-center gap-3 p-4"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#EDF3FA] font-bold text-[#42688B]">{(user.full_name || '?').slice(0, 1)}</span><div className="min-w-0 flex-1"><div className="font-bold">{user.full_name}</div><div className="text-sm text-slate-500">{user.email || user.phone || '—'} · {user.is_approved ? 'Участник' : user.address ? 'Заявка на рассмотрении' : 'Не подавал заявку'}</div>{user.address && <div className="text-xs text-slate-500 mt-0.5">{user.address}</div>}<div className={`text-xs mt-0.5 ${user.charter_accepted_at ? 'text-emerald-700' : 'text-amber-700'}`}>{user.charter_accepted_at ? `Устав принят ${dateLabel(user.charter_accepted_at)}${user.charter_version ? ` · версия ${user.charter_version}` : ''}` : 'Устав не принят'}</div></div>{!user.is_approved && <button disabled={busy} onClick={() => void changeUser(user, 'approve')} className="rounded-lg bg-emerald-100 px-3 py-2 text-sm font-bold text-emerald-800">Одобрить</button>}<button disabled={busy} onClick={() => void changeUser(user, user.is_blocked ? 'unblock' : 'block')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold">{user.is_blocked ? 'Разблокировать' : 'Заблокировать'}</button></div>)}</div></div>}

          {tab === 'catalog' && <div className="overflow-hidden rounded-2xl border border-[#C5D4EB] bg-white"><div className="border-b border-slate-100 p-3"><label className="flex items-center gap-2 rounded-xl border border-[#C5D4EB] px-3"><Search size={17} className="text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 w-full outline-none" placeholder="Найти товар" /></label></div><div className="divide-y divide-slate-100">{filteredProducts.map((product: Row) => <div key={product.id} className="flex items-center gap-3 p-4"><img src={product.image_url || cooperativeLogo} className="h-12 w-12 rounded-xl border border-slate-100 object-cover" alt="" /><div className="min-w-0 flex-1"><div className="truncate font-bold">{product.name}</div><div className="text-sm text-slate-500">{product.category_name || 'Без категории'} · {product.price}</div></div><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${product.is_available ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{product.is_available ? 'В каталоге' : 'Скрыт'}</span></div>)}</div></div>}
          {RESOURCE_KEYS.includes(tab) && <ResourcePanel kind={tab} data={data} api={api} onRefresh={load} />}
          {tab === 'forums' && <ForumsPanel api={api} />}
          {tab === 'poker' && <PokerPanel api={api} />}
          {tab === 'sellerAnalytics' && <SellerAnalyticsPanel api={api} />}
          {tab === 'charter' && <CharterPanel api={api} />}
        </main>
      </div>

      {(activeOrder || activeTicket) && <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40" onClick={() => { setActiveOrder(null); setActiveTicket(null); setReplyFiles([]); }}><section className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}><header className="flex items-center gap-3 border-b border-slate-200 p-4"><button onClick={() => { setActiveOrder(null); setActiveTicket(null); setReplyFiles([]); }} className="rounded-lg p-2 hover:bg-slate-100"><ArrowLeft size={18} /></button><div className="min-w-0 flex-1"><div className="font-extrabold">{activeOrder ? `Заказ №${activeOrder.order_id ?? activeOrder.id}` : `Обращение: ${unescapeHtml(activeTicket?.subject)}`}</div><div className="text-xs text-slate-500">{activeOrder?.full_name || activeTicket?.user_name || ''}</div></div><button onClick={() => { setActiveOrder(null); setActiveTicket(null); setReplyFiles([]); }}><X size={18} /></button></header><div className="flex-1 space-y-3 overflow-y-auto bg-[#F4F7FB] p-4">{busy && !messages.length ? <Loader2 className="mx-auto mt-10 animate-spin text-[#6BA5D7]" /> : messages.map((message) => <div key={message.id} className={`max-w-[85%] rounded-2xl p-3 shadow-sm ${message.sender_type === 'admin' ? 'ml-auto bg-[#6BA5D7] text-white' : 'bg-white text-slate-800'}`}><div className="mb-1 text-xs font-bold opacity-70">{message.sender_name || (message.sender_type === 'admin' ? 'Администратор' : 'Покупатель')}</div><div className="whitespace-pre-wrap break-words">{unescapeHtml(message.text)}</div>{safeImages(message.images).map((url) => /\.(mp4|webm|mov)$/i.test(url) ? <video key={url} src={url} controls playsInline className="mt-2 max-h-64 rounded-lg" /> : <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Вложение" className="mt-2 max-h-56 rounded-lg object-contain" /></a>)}</div>)}</div>{(activeOrder || activeTicket?.status !== 'closed') && <form className="border-t border-slate-200 p-3" onSubmit={(e) => { e.preventDefault(); void sendReply(); }}>{replyFiles.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{replyFiles.map((url) => <span key={url} className="flex items-center gap-2 rounded-lg bg-[#EDF3FA] px-2 py-1 text-xs"><a href={url} target="_blank" rel="noreferrer" className="max-w-36 truncate underline">{url.split('/').pop()}</a><button type="button" onClick={() => setReplyFiles((all) => all.filter((item) => item !== url))} aria-label="Удалить вложение"><X size={13} /></button></span>)}</div>}<div className="flex gap-2"><label className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-[#C5D4EB] text-[#42688B] hover:bg-[#EDF3FA]" title="Прикрепить фото или видео"><Paperclip size={17} /><input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple className="hidden" onChange={(e) => void attachFiles(e.currentTarget)} /></label><input value={reply} onChange={(e) => setReply(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 px-3 outline-none focus:border-[#6BA5D7]" placeholder="Ответить…" /><button disabled={busy || (!reply.trim() && !replyFiles.length)} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#6BA5D7] text-white disabled:opacity-50">{busy ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}</button></div></form>}</section></div>}
    </div>
  );
}
