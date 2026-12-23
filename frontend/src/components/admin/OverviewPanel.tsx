import { ArrowRight, Crown, Dices, Headset, MessageCircle, Package, ShoppingBag, Store, UserPlus, Users, Wallet, Zap } from 'lucide-react';
import type { Row } from './types';
import { Empty, Pill, Stat } from './ui';
import { ORDER_STATUS, btnSoft, card, dateLabel, money, num } from './uiStyles';

type Props = { data: Row; badges: Record<string, number>; tickets: Row[]; orderChats: Row[]; name: string; onGo: (tab: string, section?: string) => void };

const DAY = 86400000;

/** Главный экран: сначала то, что ждёт ответа, потом цифры и свежие заказы. */
export default function OverviewPanel({ data, badges, tickets, orderChats, name, onGo }: Props) {
  const orders: Row[] = data.orders || [];
  const users: Row[] = data.users || [];
  const since = (days: number) => { const from = new Date(); from.setHours(0, 0, 0, 0); return from.getTime() - (days - 1) * DAY; };
  const inPeriod = (days: number) => orders.filter((o) => new Date(o.created_at).getTime() >= since(days) && o.status !== 'cancelled');
  const today = inPeriod(1), week = inPeriod(7);
  const todo = [
    { count: orders.filter((o) => (o.status || 'new') === 'new').length, label: 'Новые заказы', icon: <ShoppingBag size={20} />, tab: 'orders' },
    { count: orderChats.filter((c) => c.needs_reply).length, label: 'Сообщения по заказам', icon: <MessageCircle size={20} />, tab: 'orders' },
    { count: tickets.filter((t) => t.admin_unread).length, label: 'Обращения без ответа', icon: <Headset size={20} />, tab: 'support' },
    { count: badges.users, label: 'Заявки в кооператив', icon: <UserPlus size={20} />, tab: 'users' },
    { count: badges.quickOrders, label: 'Быстрые заказы', icon: <Zap size={20} />, tab: 'quickOrders' },
    { count: badges.vipOrders, label: 'VIP заказы', icon: <Crown size={20} />, tab: 'vipOrders' },
    { count: badges.sellerProducts, label: 'Товары на проверку', icon: <Store size={20} />, tab: 'sellerProducts' },
  ];
  const waiting = todo.filter((t) => t.count > 0);

  return <div className="space-y-6">
    <section>
      <h2 className="mb-3 text-base font-extrabold">{waiting.length ? 'Ждёт вас' : `Всё разобрано${name ? `, ${name}` : ''}`}</h2>
      {waiting.length ? <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{waiting.map((t) => <Stat key={t.label} label={t.label} value={num(t.count)} icon={t.icon} tone="attention" onClick={() => onGo(t.tab)} />)}</div>
        : <div className={`${card} p-4 text-sm text-slate-500`}>Новых заказов, сообщений и заявок нет.</div>}
    </section>
    <section>
      <h2 className="mb-3 text-base font-extrabold">Магазин</h2>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Заказов сегодня" value={num(today.length)} icon={<ShoppingBag size={20} />} onClick={() => onGo('orders')} />
        <Stat label="Сумма за 7 дней" value={money(week.reduce((sum, o) => sum + Number(o.total || 0), 0))} icon={<Wallet size={20} />} hint={`заказов: ${num(week.length)}`} onClick={() => onGo('orders')} />
        <Stat label="Участники" value={num(users.filter((u) => u.is_approved).length)} icon={<Users size={20} />} onClick={() => onGo('users')} />
        <Stat label="Товаров в продаже" value={num((data.products || []).filter((p: Row) => p.is_available).length)} icon={<Package size={20} />} onClick={() => onGo('products')} />
      </div>
    </section>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className={`${card} overflow-hidden`}>
        <div className="flex items-center justify-between px-4 pb-2 pt-4"><h2 className="font-extrabold">Последние заказы</h2><button onClick={() => onGo('orders')} className="flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-[#3A6288] hover:bg-[#EDF3FA]">Все <ArrowRight size={15} /></button></div>
        {orders.length ? <ul className="divide-y divide-[#EDF3FA]">{orders.slice(0, 6).map((o) => { const status = ORDER_STATUS.find(([key]) => key === (o.status || 'new')); return <li key={o.id}><button onClick={() => onGo('orders')} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#F7FAFD]">
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">№{o.id} · {o.full_name || 'Покупатель'}</span><span className="text-xs text-slate-500">{dateLabel(o.created_at)}</span></span>
          <span className="text-sm font-bold tabular-nums">{money(o.total)}</span><Pill tone={status?.[2]}>{status?.[1] || o.status}</Pill></button></li>; })}</ul>
          : <Empty icon={<ShoppingBag size={22} />} title="Заказов пока нет" />}
      </section>
      <section className={`${card} flex flex-col gap-4 self-start bg-gradient-to-br from-[#F4F9FF] to-[#E6F0FB] p-5`}>
        <div><span className="grid h-11 w-11 place-items-center rounded-2xl bg-white text-[#3D6E9C] shadow-sm"><Dices size={22} /></span><h2 className="mt-3 font-extrabold">Покер на костях</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">Игроки, столы, турниры, карточки героев, магазин игры и настройки.</p></div>
        <div className="flex flex-wrap gap-2"><button className={btnSoft.replace('bg-[#EDF3FA]', 'bg-white')} onClick={() => onGo('poker')}>Открыть</button><button className={btnSoft.replace('bg-[#EDF3FA]', 'bg-white')} onClick={() => onGo('poker', 'tournaments')}>Турниры</button></div>
      </section>
    </div>
  </div>;
}
