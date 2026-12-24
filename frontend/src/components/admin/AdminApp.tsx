import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BarChart3, Box, Boxes, CreditCard, FileText, Headset, History, LayoutGrid, Link2, LogOut, MessageCircle, MessagesSquare, Music2, Package, RefreshCw, Repeat, Settings2, ShoppingBag, Star, Store, Tag, Ticket, Truck, Users, Zap } from 'lucide-react';
import AdminFrame, { AdminGate, type NavGroup } from './AdminFrame';
import { useAdminSession } from './useAdminSession';
import ResourcePanel from './ResourcePanel';
import { RESOURCE_KEYS } from './resources';
import ShopSettings from './ShopSettings';
import ForumsPanel from './ForumsPanel';
import SellerAnalyticsPanel from './SellerAnalyticsPanel';
import CharterPanel from './CharterPanel';
import OverviewPanel from './OverviewPanel';
import OrdersPanel from './OrdersPanel';
import UsersPanel from './UsersPanel';
import SupportPanel from './SupportPanel';
import ChatDrawer from './ChatDrawer';
import { DialogsProvider } from './dialogs';
import { useDialogs } from './dialogsContext';
import { Alert } from './ui';
import { iconBtn } from './uiStyles';
import cooperativeLogo from './kokonkoop-logo.png';
import type { Row } from './types';

const NAV: NavGroup[] = [
  { title: 'Работа', items: [
    { id: 'overview', label: 'Обзор', icon: LayoutGrid }, { id: 'orders', label: 'Заказы', icon: ShoppingBag }, { id: 'support', label: 'Обращения', icon: Headset },
    { id: 'users', label: 'Участники', icon: Users }, { id: 'quickOrders', label: 'Быстрые заказы', icon: Zap, hint: 'Заказы без регистрации' }] },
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

/** Раздел живёт в адресе: работают ссылки и кнопка «Назад». */
function readTab(): string {
  const tab = new URLSearchParams(window.location.search).get('tab') || '';
  return ITEMS.some((i) => i.id === tab) ? tab : 'overview';
}

export default function AdminApp() {
  return <DialogsProvider><AdminShell /></DialogsProvider>;
}

function AdminShell() {
  const { confirm, toast } = useDialogs();
  const { api, state, error: denied, name: adminName, logout } = useAdminSession();
  const authorized = state === 'ready';
  const [error, setError] = useState('');
  const [tab, setTab] = useState(readTab);
  const [raw, setRaw] = useState<Row>({});
  const [tickets, setTickets] = useState<Row[]>([]);
  const [orderChats, setOrderChats] = useState<Row[]>([]);
  const [inbox, setInbox] = useState<Row>({});
  const [chat, setChat] = useState<{ kind: 'order' | 'ticket'; thread: Row } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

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
    if (!authorized) return;
    let alive = true;
    const start = async () => { try { await load(); } catch (e) { if (alive) setError((e as Error).message); } };
    void start();
    return () => { alive = false; };
  }, [authorized, load]);

  useEffect(() => {
    if (!authorized) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void loadInbox().catch(() => {}); }, 20000);
    return () => window.clearInterval(timer);
  }, [loadInbox, authorized]);
  useEffect(() => {
    const back = () => { setTab(readTab()); setChat(null); };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  const go = useCallback((next: string) => {
    const url = `${window.location.pathname}${next === 'overview' ? '' : `?tab=${next}`}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.pushState(null, '', url);
    setTab(next); setChat(null); setError('');
    window.scrollTo({ top: 0 });
  }, []);

  const refresh = async () => {
    setRefreshing(true); setError('');
    try { await load(); } catch (e) { setError((e as Error).message); }
    finally { setRefreshing(false); }
  };

  if (!authorized) return <AdminGate name="Админка кооператива" error={denied} />;

  const badges: Record<string, number> = {
    orders: orderChats.filter((c) => c.needs_reply).length + (data.orders || []).filter((o: Row) => (o.status || 'new') === 'new').length,
    support: tickets.filter((t) => t.admin_unread).length,
    users: (data.users || []).filter((u: Row) => !u.is_approved && !u.is_blocked && u.address).length,
    quickOrders: Number(inbox.quick_orders || 0), vipOrders: Number(inbox.vip_orders || 0), sellerProducts: Number(inbox.seller_products || 0),
  };
  const current = ITEMS.find((i) => i.id === tab) || ITEMS[0];
  const header = <header className="sticky top-0 z-20 border-b border-adm-line bg-white/90 backdrop-blur"><div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-4 sm:px-6">
      <button onClick={() => go('overview')} className="flex min-w-0 items-center gap-3 text-left"><img src={cooperativeLogo} className="h-9 w-9 rounded-xl object-cover" alt="" /><span className="min-w-0"><span className="block truncate font-extrabold leading-tight text-adm-ink max-[359px]:text-[13px]">Кооператив Кокон</span><span className="block text-[11px] text-slate-500">Админка</span></span></button>
      <span className="flex-1" />
      <button onClick={() => void refresh()} disabled={refreshing} className={iconBtn} aria-label="Обновить данные" title="Обновить данные"><RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} /></button>
      <a href="/admin" className={iconBtn} aria-label="Все разделы админки RefSale" title="Все разделы админки RefSale"><ArrowLeft size={18} /></a>
      {adminName && <span className="hidden max-w-44 truncate text-sm font-semibold text-slate-600 sm:block">{adminName}</span>}
      <button onClick={() => void confirm({ title: 'Выйти из админки?', text: 'Закроется и админка RefSale в этом браузере.', ok: 'Выйти' }).then((yes) => { if (yes) logout().catch((e: Error) => toast(e.message, 'bad')); })} className={iconBtn} aria-label="Выйти" title="Выйти"><LogOut size={18} /></button></div></header>;

  return <>
    <AdminFrame header={header} title={current.label} nav={NAV} current={tab} badges={badges} onGo={go} person={adminName} search
      quick={[['overview', 'Обзор'], ['orders', 'Заказы'], ['support', 'Обращения'], ['users', 'Участники']]}>
      {error && <div className="mb-4"><Alert onClose={() => setError('')}>{error}</Alert></div>}
      {tab === 'overview' && <OverviewPanel data={data} badges={badges} tickets={tickets} orderChats={orderChats} name={adminName} onGo={go} />}
      {tab === 'orders' && <OrdersPanel api={api} orders={data.orders || []} chats={orderChats} onChat={(thread) => setChat({ kind: 'order', thread })} onChanged={loadData} />}
      {tab === 'support' && <SupportPanel tickets={tickets} onOpen={(thread) => setChat({ kind: 'ticket', thread })} />}
      {tab === 'users' && <UsersPanel key={raw.users ? 'ready' : 'wait'} api={api} users={data.users || []} onChanged={loadData} />}
      {RESOURCE_KEYS.includes(tab) && <ResourcePanel key={tab} kind={tab} data={data} api={api} onRefresh={loadData} onChanged={() => void loadInbox().catch(() => {})} />}
      {tab === 'forums' && <ForumsPanel api={api} />}
      {tab === 'sellerAnalytics' && <SellerAnalyticsPanel api={api} />}
      {tab === 'charter' && <CharterPanel api={api} />}
      {tab === 'shopSettings' && <ShopSettings api={api} />}
    </AdminFrame>
    {chat && <ChatDrawer key={`${chat.kind}-${chat.thread.id}`} api={api} kind={chat.kind} thread={chat.thread} onClose={() => setChat(null)} onChanged={() => void loadInbox().catch(() => {})} />}
  </>;
}
