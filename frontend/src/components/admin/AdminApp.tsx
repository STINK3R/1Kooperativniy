import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Box, Boxes, CreditCard, Menu, Dices, FileText, Headset, History, LayoutGrid, Link2, LogOut, MessageCircle, MessagesSquare, Music2, Package, RefreshCw, Repeat, Settings2, ShieldCheck, ShoppingBag, Star, Store, Tag, Ticket, Truck, Users, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import ResourcePanel from './ResourcePanel';
import { RESOURCE_KEYS } from './resources';
import ShopSettings from './ShopSettings';
import ForumsPanel from './ForumsPanel';
import PokerPanel from './PokerPanel';
import SellerAnalyticsPanel from './SellerAnalyticsPanel';
import CharterPanel from './CharterPanel';
import OverviewPanel from './OverviewPanel';
import OrdersPanel from './OrdersPanel';
import UsersPanel from './UsersPanel';
import SupportPanel from './SupportPanel';
import ChatDrawer from './ChatDrawer';
import { DialogsProvider } from './dialogs';
import { useDialogs } from './dialogsContext';
import { Alert, Empty, Loading, Modal, SearchBox } from './ui';
import { btnMain, iconBtn } from './uiStyles';
import cooperativeLogo from './kokonkoop-logo.png';
import type { Row } from './types';

const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.BASE_URL.replace(/\/$/, '');

type NavItem = { id: string; label: string; icon: LucideIcon; hint?: string };
const NAV: Array<{ title: string; items: NavItem[] }> = [
  { title: 'Работа', items: [
    { id: 'overview', label: 'Обзор', icon: LayoutGrid }, { id: 'orders', label: 'Заказы', icon: ShoppingBag }, { id: 'support', label: 'Обращения', icon: Headset },
    { id: 'users', label: 'Участники', icon: Users }, { id: 'quickOrders', label: 'Быстрые заказы', icon: Zap, hint: 'Заказы без регистрации' }] },
  { title: 'Игра', items: [{ id: 'poker', label: 'Покер на костях', icon: Dices, hint: 'Игроки, турниры, карточки, магазин, настройки' }] },
  { title: 'Каталог', items: [
    { id: 'products', label: 'Товары', icon: Package }, { id: 'categories', label: 'Категории', icon: Box }, { id: 'subcategories', label: 'Подкатегории', icon: Boxes },
    { id: 'suppliers', label: 'Поставщики', icon: Truck }, { id: 'reviews', label: 'Отзывы', icon: Star }] },
  { title: 'Продажи', items: [
    { id: 'promos', label: 'Промокоды', icon: Tag }, { id: 'quickCodes', label: 'Коды быстрых заказов', icon: Ticket }, { id: 'subscriptions', label: 'Подписки', icon: Repeat },
    { id: 'subscriptionOrders', label: 'Заказы подписок', icon: ShoppingBag }, { id: 'subscriptionHistory', label: 'История подписок', icon: History },
    { id: 'paymentTemplates', label: 'Реквизиты для оплаты', icon: CreditCard }, { id: 'referralStats', label: 'Рефералы', icon: Link2 }] },
  { title: 'Сообщество', items: [{ id: 'forums', label: 'Форум', icon: MessagesSquare }, { id: 'publicChat', label: 'Общий чат', icon: MessageCircle }, { id: 'music', label: 'Музыка', icon: Music2 }, { id: 'charter', label: 'Устав', icon: FileText }] },
  { title: 'Продавцы', items: [{ id: 'sellers', label: 'Продавцы', icon: Store }, { id: 'sellerProducts', label: 'Товары продавцов', icon: Package }, { id: 'sellerOrders', label: 'Заказы продавцов', icon: ShoppingBag }, { id: 'sellerAnalytics', label: 'Аналитика продавцов', icon: BarChart3 }] },
  { title: 'VIP', items: [
    { id: 'vipOrders', label: 'VIP заказы', icon: ShoppingBag }, { id: 'vipProducts', label: 'VIP товары', icon: Package },
    { id: 'vipUsers', label: 'VIP участники', icon: Users }, { id: 'vipSubscriptions', label: 'VIP подписки', icon: Repeat }, { id: 'vipPromos', label: 'VIP промокоды', icon: Tag }, { id: 'vipPaymentTemplates', label: 'VIP реквизиты', icon: CreditCard }] },
  { title: 'Настройка', items: [{ id: 'shopSettings', label: 'Настройки сайта', icon: Settings2, hint: 'Сбор, приглашения, видео на главной, Telegram, администраторы' }] },
];
const ITEMS = NAV.flatMap((g) => g.items);

function sourceAdminToken(): string {
  try {
    const value = JSON.parse(localStorage.getItem('admin_session') || 'null');
    return typeof value?.token === 'string' ? value.token : '';
  } catch { return ''; }
}

/** Раздел живёт в адресе: ссылка из RefSale ведёт сразу в игру, работает кнопка «Назад». */
function readPlace(): { tab: string; sec: string } {
  const q = new URLSearchParams(window.location.search);
  const tab = q.get('tab') || '';
  return { tab: ITEMS.some((i) => i.id === tab) ? tab : 'overview', sec: (q.get('sec') || '').slice(0, 40) };
}

export default function AdminApp() {
  return <DialogsProvider><AdminShell /></DialogsProvider>;
}

function AdminShell() {
  const { confirm } = useDialogs();
  const [authorized, setAuthorized] = useState(false);
  const [admin, setAdmin] = useState<Row | null>(() => {
    try { return JSON.parse(sessionStorage.getItem('kokonkoop_admin') || 'null'); } catch { return null; }
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [place, setPlace] = useState(readPlace);
  const { tab, sec } = place;
  const [raw, setRaw] = useState<Row>({});
  const [tickets, setTickets] = useState<Row[]>([]);
  const [orderChats, setOrderChats] = useState<Row[]>([]);
  const [inbox, setInbox] = useState<Row>({});
  const [chat, setChat] = useState<{ kind: 'order' | 'ticket'; thread: Row } | null>(null);
  const [menu, setMenu] = useState(false);
  const [find, setFind] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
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

  // Списки сообщений лёгкие и держат красные счётчики; полный набор данных
  // (товары, заказы, участники) перечитывается только по делу.
  const loadInbox = useCallback(async () => {
    const [support, orders, counts] = await Promise.all([api('/api/admin/support/tickets'), api('/api/admin/order-chats'), api('/api/admin/inbox').catch(() => ({}))]);
    setTickets(Array.isArray(support) ? support : []);
    setOrderChats(Array.isArray(orders) ? orders : []);
    setInbox(counts || {});
  }, [api]);
  const loadData = useCallback(async () => {
    const [summary, subcategories] = await Promise.all([api('/api/admin/data'), api('/api/admin/subcategories').catch(() => [])]);
    setRaw({ ...summary, subcategories: Array.isArray(subcategories) ? subcategories : [] });
  }, [api]);
  const load = useCallback(async () => { await Promise.all([loadData(), loadInbox()]); }, [loadData, loadInbox]);

  // В товарах лежат только номера категорий и поставщиков — подставляем имена
  const data = useMemo<Row>(() => {
    const names = (rows?: Row[]) => new Map((rows || []).map((r) => [Number(r.id), r.name]));
    const categories = names(raw.categories), subcategories = names(raw.subcategories), suppliers = names(raw.suppliers);
    return { ...raw, products: (raw.products || []).map((p: Row) => ({ ...p, category_name: [categories.get(Number(p.category_id)), subcategories.get(Number(p.subcategory_id))].filter(Boolean).join(' · '), supplier_name: suppliers.get(Number(p.supplier_id)) || '' })) };
  }, [raw]);

  useEffect(() => {
    let alive = true;
    // Старый токен, который был виден скриптам, больше не нужен
    sessionStorage.removeItem('kokonkoop_admin_token');
    const start = async () => {
      try {
        const refToken = sourceAdminToken();
        if (!refToken) throw new Error('Сначала войдите в админку RefSale в этом браузере.');
        const result = await api('/api/admin/sso/exchange', { method: 'POST', body: JSON.stringify({ source_token: refToken }) })
          .catch((e: Error) => { throw new Error(e.message.startsWith('Вход устарел') ? 'Войдите в админку RefSale заново.' : e.message); });
        sessionStorage.setItem('kokonkoop_admin', JSON.stringify(result.admin || null));
        if (!alive) return;
        setAdmin(result.admin || null); setAuthorized(true); setLoading(false);
        await load();
      } catch (e) { if (alive) setError((e as Error).message); }
      finally { if (alive) setLoading(false); }
    };
    void start();
    return () => { alive = false; };
    // Вход выполняется один раз: дальше работает защищённая cookie
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authorized) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void loadInbox().catch(() => {}); }, 20000);
    return () => window.clearInterval(timer);
  }, [loadInbox, authorized]);
  // Открытый раздел всегда виден в боковом меню, даже если список длиннее экрана
  const side = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = side.current, item = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !item) return;
    const top = item.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop || top + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top - box.clientHeight / 2;
  }, [tab, authorized]);
  useEffect(() => {
    const back = () => { setPlace(readPlace()); setChat(null); setMenu(false); };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  const go = useCallback((nextTab: string, nextSec = '') => {
    const before = readPlace();
    const q = new URLSearchParams();
    if (nextTab !== 'overview') q.set('tab', nextTab);
    if (nextSec) q.set('sec', nextSec);
    const url = `${window.location.pathname}${q.size ? `?${q}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.pushState(null, '', url);
    setPlace({ tab: nextTab, sec: nextSec }); setChat(null); setError(''); setMenu(false); setFind('');
    // Открытая поверх списка карточка не должна сбрасывать прокрутку
    if (nextTab !== before.tab || nextSec.split('/')[0] !== before.sec.split('/')[0]) window.scrollTo({ top: 0 });
  }, []);

  const refresh = async () => {
    setRefreshing(true); setError('');
    try { await load(); } catch (e) { setError((e as Error).message); }
    finally { setRefreshing(false); }
  };
  const logout = async () => {
    if (!await confirm({ title: 'Выйти из админки?', ok: 'Выйти' })) return;
    try { await fetch(`${API_BASE}/api/admin/sso/logout`, { method: 'POST', credentials: 'same-origin' }); } catch { /* Cookie истечёт сама */ }
    sessionStorage.removeItem('kokonkoop_admin');
    window.location.href = '/admin';
  };

  if (loading) return <Loading className="min-h-dvh bg-[#F5F8FD]" />;
  if (!authorized) return <div className="grid min-h-dvh place-items-center bg-[#F5F8FD] p-5"><div className="max-w-md rounded-3xl border border-[#D9E4F2] bg-white p-8 text-center shadow-xl"><ShieldCheck className="mx-auto mb-4 text-[#4A86BC]" size={40} /><h1 className="text-xl font-extrabold text-slate-800">Админка кооператива</h1><p className="mt-3 text-slate-600">{error}</p><a className={`${btnMain} mt-6`} href="/admin">Открыть админку RefSale</a></div></div>;

  const badges: Record<string, number> = {
    orders: orderChats.filter((c) => c.needs_reply).length + (data.orders || []).filter((o: Row) => (o.status || 'new') === 'new').length,
    support: tickets.filter((t) => t.admin_unread).length,
    users: (data.users || []).filter((u: Row) => !u.is_approved && !u.is_blocked && u.address).length,
    quickOrders: Number(inbox.quick_orders || 0), vipOrders: Number(inbox.vip_orders || 0), sellerProducts: Number(inbox.seller_products || 0),
  };
  const current = ITEMS.find((i) => i.id === tab) || ITEMS[0];
  const adminName = String(admin?.display_name || admin?.username || '');
  const isMain = ['overview', 'orders', 'support', 'poker'].includes(tab);
  const wanted = find.trim().toLowerCase();
  const shownNav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => !wanted || `${i.label} ${i.hint || ''} ${g.title}`.toLowerCase().includes(wanted)) })).filter((g) => g.items.length);
  const nav = (big: boolean) => <nav aria-label="Разделы">{shownNav.length ? shownNav.map((g) => <div key={g.title} className="mb-3 last:mb-0">
    <div className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[.1em] text-slate-400">{g.title}</div>
    <div className={big ? 'grid grid-cols-2 gap-2' : ''}>{g.items.map(({ id, label, icon: Icon }) => { const on = tab === id; return <button key={id} onClick={() => go(id)} aria-current={on ? 'page' : undefined}
      className={`flex w-full min-w-0 items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold transition ${big ? `min-h-14 border ${on ? 'border-transparent' : 'border-[#E5EDF7]'}` : 'min-h-10'} ${on ? 'bg-[#33597F] text-white shadow-sm' : 'text-slate-600 hover:bg-[#EDF3FA]'}`}>
      <Icon size={17} className={`shrink-0 ${on ? '' : 'text-[#4A86BC]'}`} /><span className={`min-w-0 leading-tight ${big ? '' : 'truncate'}`}>{label}</span>{badges[id] > 0 && <span className={`ml-auto rounded-full px-1.5 py-0.5 text-[11px] font-bold ${on ? 'bg-white/20' : 'bg-red-100 text-red-700'}`}>{badges[id]}</span>}</button>; })}</div>
  </div>) : <Empty title="Такого раздела нет" text="Попробуйте другое слово." />}</nav>;

  return <div className="min-h-dvh bg-[#F5F8FD] text-slate-800">
    <header className="sticky top-0 z-20 border-b border-[#D9E4F2] bg-white/90 backdrop-blur"><div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-4 sm:px-6">
      <button onClick={() => go('overview')} className="flex min-w-0 items-center gap-3 text-left"><img src={cooperativeLogo} className="h-9 w-9 rounded-xl object-cover" alt="" /><span className="min-w-0"><span className="block truncate font-extrabold leading-tight text-[#33597F] max-[359px]:text-[13px]">Кооператив Кокон</span><span className="block text-[11px] text-slate-500">Админка</span></span></button>
      <span className="flex-1" />
      <button onClick={() => void refresh()} disabled={refreshing} className={iconBtn} aria-label="Обновить данные" title="Обновить данные"><RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} /></button>
      {adminName && <span className="hidden max-w-44 truncate text-sm font-semibold text-slate-600 sm:block">{adminName}</span>}
      <button onClick={() => void logout()} className={iconBtn} aria-label="Выйти" title="Выйти"><LogOut size={18} /></button></div></header>
    <div className="mx-auto grid max-w-[1500px] gap-6 px-4 pb-28 pt-5 sm:px-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:pb-10">
      <aside className="hidden lg:sticky lg:top-[84px] lg:flex lg:max-h-[calc(100dvh-104px)] lg:flex-col lg:gap-3 lg:self-start"><SearchBox value={find} onChange={setFind} placeholder="Найти раздел" onSubmit={() => { const first = shownNav[0]?.items[0]; if (first && wanted) go(first.id); }} /><div ref={side} className="relative -mr-2 overflow-y-auto pr-2 [scrollbar-width:thin]">{nav(false)}</div></aside>
      <main className="min-w-0">
        <div className="mb-5"><h1 className="text-2xl font-extrabold leading-tight sm:text-[28px]">{current.label}</h1></div>
        {error && <div className="mb-4"><Alert onClose={() => setError('')}>{error}</Alert></div>}
        {tab === 'overview' && <OverviewPanel data={data} badges={badges} tickets={tickets} orderChats={orderChats} name={adminName} onGo={go} />}
        {tab === 'orders' && <OrdersPanel api={api} orders={data.orders || []} chats={orderChats} onChat={(thread) => setChat({ kind: 'order', thread })} onChanged={loadData} />}
        {tab === 'support' && <SupportPanel tickets={tickets} onOpen={(thread) => setChat({ kind: 'ticket', thread })} />}
        {tab === 'users' && <UsersPanel key={raw.users ? 'ready' : 'wait'} api={api} users={data.users || []} onChanged={loadData} />}
        {RESOURCE_KEYS.includes(tab) && <ResourcePanel key={tab} kind={tab} data={data} api={api} onRefresh={loadData} onChanged={() => void loadInbox().catch(() => {})} />}
        {tab === 'forums' && <ForumsPanel api={api} />}
        {tab === 'poker' && <PokerPanel api={api} section={sec} onSection={(next) => go('poker', next)} />}
        {tab === 'sellerAnalytics' && <SellerAnalyticsPanel api={api} />}
        {tab === 'charter' && <CharterPanel api={api} />}
        {tab === 'shopSettings' && <ShopSettings api={api} />}
      </main>
    </div>
    <nav aria-label="Главное меню" className="fixed inset-x-0 bottom-0 z-20 border-t border-[#D9E4F2] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"><div className="mx-auto grid max-w-lg grid-cols-5">
      {([['overview', 'Обзор', LayoutGrid], ['orders', 'Заказы', ShoppingBag], ['support', 'Обращения', Headset], ['poker', 'Покер', Dices]] as Array<[string, string, LucideIcon]>).map(([id, label, Icon]) => <BottomTab key={id} label={label} icon={Icon} on={tab === id && !menu} badge={badges[id]} onClick={() => go(id)} />)}
      <BottomTab label="Меню" icon={Menu} on={menu || !isMain} badge={badges.users + badges.quickOrders + badges.vipOrders + badges.sellerProducts} onClick={() => setMenu(true)} menu /></div></nav>
    {menu && <Modal title="Все разделы" subtitle={adminName || undefined} onClose={() => { setMenu(false); setFind(''); }}><div className="space-y-4"><SearchBox value={find} onChange={setFind} placeholder="Найти раздел" />{nav(true)}</div></Modal>}
    {chat && <ChatDrawer key={`${chat.kind}-${chat.thread.id}`} api={api} kind={chat.kind} thread={chat.thread} onClose={() => setChat(null)} onChanged={() => void loadInbox().catch(() => {})} />}
  </div>;
}

function BottomTab({ label, icon: Icon, on, badge = 0, onClick, menu }: { label: string; icon: LucideIcon; on: boolean; badge?: number; onClick: () => void; menu?: boolean }) {
  return <button onClick={onClick} aria-current={on ? 'page' : undefined} aria-haspopup={menu ? 'dialog' : undefined} className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${on ? 'text-[#33597F]' : 'text-slate-500'}`}>
    <span className={`grid h-7 w-12 place-items-center rounded-full transition ${on ? 'bg-[#DCE9F7]' : ''}`}><Icon size={20} /></span>{label}
    {badge > 0 && <span className="absolute left-1/2 top-1 ml-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{badge > 99 ? '99+' : badge}</span>}</button>;
}
