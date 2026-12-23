import { useEffect, useMemo, useState } from 'react';
import { MapPin, MessageCircle, Phone, ShoppingBag, Trash2 } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Empty, Field, Modal, Pill, SearchBox, Tabs } from './ui';
import { ORDER_STATUS, btnDanger, btnLine, btnMain, card, dateLabel, input, isFee, money, orderItems, plural, unescapeHtml } from './uiStyles';

type Props = { api: AdminApi; orders: Row[]; chats: Row[]; onChat: (order: Row) => void; onChanged: () => Promise<void> };
const PAGE = 40;

export default function OrdersPanel({ api, orders, chats, onChat, onChanged }: Props) {
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(null);
  const chatOf = useMemo(() => new Map(chats.map((c) => [Number(c.order_id), c])), [chats]);
  const count = (key: string) => orders.filter((o) => (o.status || 'new') === key).length;
  const needReply = orders.filter((o) => chatOf.get(Number(o.id))?.needs_reply).length;
  const q = query.trim().toLowerCase();
  const list = orders.filter((o) => (filter === 'all' || (filter === 'reply' ? chatOf.get(Number(o.id))?.needs_reply : (o.status || 'new') === filter))
    && (!q || `${o.id} ${unescapeHtml(o.full_name)} ${o.phone || ''} ${unescapeHtml(o.address)} ${orderItems(o.items).map((i) => i.name).join(' ')}`.toLowerCase().includes(q)));
  const opened = openId === null ? null : orders.find((o) => o.id === openId) || null;

  return <div className="space-y-4">
    <SearchBox value={query} onChange={(v) => { setQuery(v); setShown(PAGE); }} placeholder="Номер, имя, телефон или товар" />
    <Tabs label="Статус" value={filter} onChange={(v) => { setFilter(v); setShown(PAGE); }} items={[{ id: 'all', label: 'Все', count: orders.length }, ...(needReply ? [{ id: 'reply', label: 'Ждут ответа', count: needReply }] : []), ...ORDER_STATUS.map(([id, label]) => ({ id: id as string, label, count: count(id) }))]} />
    <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-[#EDF3FA]">{list.slice(0, shown).map((o) => {
      const status = ORDER_STATUS.find(([key]) => key === (o.status || 'new'));
      const items = orderItems(o.items).filter((i) => !isFee(i));
      const reply = chatOf.get(Number(o.id))?.needs_reply;
      return <li key={o.id}><button onClick={() => setOpenId(o.id)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-[#F7FAFD]">
        <span className="relative hidden h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-[#4A86BC] sm:grid"><ShoppingBag size={18} /></span>
        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b>№{o.id}</b><Pill tone={status?.[2]}>{status?.[1] || o.status}</Pill>{reply && <Pill tone="bad"><MessageCircle size={11} />Ждёт ответа</Pill>}</span>
          <span className="mt-0.5 block truncate text-sm text-slate-600">{unescapeHtml(o.full_name) || 'Покупатель'} · {dateLabel(o.created_at)}</span>
          <span className="block truncate text-xs text-slate-400">{items.map((i) => unescapeHtml(i.name)).join(', ') || 'Состав не указан'}</span></span>
        <span className="shrink-0 text-right"><b className="block tabular-nums">{money(o.total)}</b><span className="text-xs text-slate-400">{items.length} {plural(items.length, 'позиция', 'позиции', 'позиций')}</span></span>
      </button></li>; })}</ul>
      : <Empty icon={<ShoppingBag size={22} />} title={orders.length ? 'Ничего не найдено' : 'Заказов пока нет'} text={orders.length ? 'Измените поиск или статус.' : 'Новый заказ появится здесь сам.'} />}
      {list.length > shown && <div className="border-t border-[#EDF3FA] p-3 text-center"><button className={btnLine} onClick={() => setShown((v) => v + PAGE)}>Показать ещё {Math.min(PAGE, list.length - shown)}</button></div>}
    </div>
    {opened && <OrderCard key={opened.id} api={api} order={opened} chat={chatOf.get(Number(opened.id))} onClose={() => setOpenId(null)} onChat={(c) => { setOpenId(null); onChat(c); }} onChanged={onChanged} />}
  </div>;
}

function OrderCard({ api, order, chat, onClose, onChat, onChanged }: { api: AdminApi; order: Row; chat?: Row; onClose: () => void; onChat: (order: Row) => void; onChanged: () => Promise<void> }) {
  const { confirm, toast } = useDialogs();
  const [status, setStatus] = useState<string>(order.status || 'new');
  const [templates, setTemplates] = useState<Row[]>([]);
  const [template, setTemplate] = useState('');
  const [busy, setBusy] = useState(false);
  const items = orderItems(order.items);
  const changed = status !== (order.status || 'new');
  const askPayment = changed && status === 'ready';
  useEffect(() => {
    if (!askPayment) return;
    let live = true;
    api('/api/admin/payment-templates').then((rows: Row[]) => { if (live && Array.isArray(rows)) { setTemplates(rows); setTemplate((v) => v || String(rows.find((r) => r.is_default)?.id || '')); } }).catch(() => {});
    return () => { live = false; };
  }, [api, askPayment]);

  const save = async () => {
    setBusy(true);
    try {
      await api(`/api/admin/orders/${order.id}`, { method: 'PATCH', body: JSON.stringify({ status, ...(askPayment && template ? { payment_template_id: Number(template) } : {}) }) });
      await onChanged(); toast(`Заказ №${order.id}: ${ORDER_STATUS.find(([key]) => key === status)?.[1].toLowerCase()}.`); onClose();
    } catch (e) { toast((e as Error).message, 'bad'); setBusy(false); }
  };
  const remove = async () => {
    if (!await confirm({ title: `Удалить заказ №${order.id}?`, text: 'Заказ и переписка пропадут насовсем. Если покупатель передумал, лучше поставьте статус «Отменён».', ok: 'Удалить', danger: true })) return;
    setBusy(true);
    try { await api(`/api/admin/orders/${order.id}`, { method: 'DELETE' }); await onChanged(); toast(`Заказ №${order.id} удалён.`); onClose(); }
    catch (e) { toast((e as Error).message, 'bad'); setBusy(false); }
  };

  return <Modal title={`Заказ №${order.id}`} subtitle={dateLabel(order.created_at)} onClose={onClose} busy={busy} footer={<>
    <button disabled={busy} onClick={() => void remove()} className={`${btnDanger} mr-auto`} aria-label="Удалить заказ"><Trash2 size={16} /></button>
    <button disabled={!chat} title={chat ? undefined : 'Чат появится, когда покупатель напишет'} onClick={() => chat && onChat({ ...chat, id: order.id })} className={btnLine}><MessageCircle size={16} />Чат</button>
    <button disabled={busy || !changed} onClick={() => void save()} className={btnMain}>Сохранить</button></>}>
    <div className="space-y-5">
      <div className="space-y-1.5 text-sm"><div className="text-base font-bold">{unescapeHtml(order.full_name) || 'Покупатель'}</div>
        {order.phone && <a href={`tel:${order.phone}`} className="flex items-center gap-2 font-semibold text-[#3A6288]"><Phone size={15} />{order.phone}</a>}
        {order.address && <div className="flex items-start gap-2 text-slate-600"><MapPin size={15} className="mt-0.5 shrink-0" />{unescapeHtml(order.address)}</div>}
        {order.comment && <div className="rounded-xl bg-amber-50 p-3 text-amber-950">{unescapeHtml(order.comment)}</div>}</div>
      <ul className="divide-y divide-[#EDF3FA] rounded-2xl border border-[#D9E4F2]">
        {items.map((i, n) => <li key={n} className="flex items-baseline gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 flex-1">{unescapeHtml(i.name)}{i.variant_comment ? <span className="block text-[13px] text-slate-500">Уточнение: {unescapeHtml(i.variant_comment)}</span> : null}{typeof i.variant_photo_url === 'string' && i.variant_photo_url.startsWith('/uploads/') ? <a className="text-[13px] font-semibold text-[#3A6288] underline" href={i.variant_photo_url} target="_blank" rel="noreferrer">Фото от покупателя</a> : null}</span><span className="shrink-0 text-slate-500">{i.qty || 1} ×</span><span className="shrink-0 font-semibold tabular-nums">{money(i.price)}</span></li>)}
        {Number(order.discount_amount) > 0 && <li className="flex justify-between px-4 py-2.5 text-sm text-emerald-700"><span>Скидка{order.promo_code ? ` · ${order.promo_code}` : ''}</span><b>−{money(order.discount_amount)}</b></li>}
        <li className="flex justify-between bg-[#F7FAFD] px-4 py-3 font-extrabold"><span>Итого</span><span className="tabular-nums">{money(order.total)}</span></li></ul>
      <Field label="Статус" hint="Покупатель получит письмо о новом статусе"><select className={input} value={status} onChange={(e) => setStatus(e.target.value)}>{ORDER_STATUS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
      {askPayment && <Field label="Реквизиты для оплаты" hint={templates.length ? 'Уйдут покупателю в письме' : 'Добавьте их в разделе «Шаблоны оплаты»'}><select className={input} value={template} onChange={(e) => setTemplate(e.target.value)}><option value="">По умолчанию</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
    </div>
  </Modal>;
}
