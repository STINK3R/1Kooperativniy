import { useState } from 'react';
import { CalendarDays, CircleAlert, Package, ShoppingBag, Store, TrendingUp } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { Alert, Empty, Loading, Stat } from './ui';
import { card, num, plural } from './uiStyles';
import { useLoad } from './useLoad';

const rub = (value: unknown) => `${Math.round(Number(value || 0)).toLocaleString('ru-RU')} ₽`;
const dayLabel = (value: string) => new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const orders = (n: unknown) => `${num(n)} ${plural(Number(n || 0), 'заказ', 'заказа', 'заказов')}`;

export default function SellerAnalyticsPanel({ api }: { api: AdminApi }) {
  const { data, error } = useLoad<Row>(api, '/api/admin/seller/stats');
  if (!data) return error ? <Alert>{error}</Alert> : <Loading />;
  const sellers: Row[] = data.top_sellers || [];
  const top = Math.max(1, ...sellers.map((s) => Number(s.revenue || 0)));
  return <div className="space-y-4">
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Stat label="Продавцов" value={num(data.total_sellers)} icon={<Store size={20} />} />
      <Stat label="Товаров" value={num(data.total_products)} icon={<Package size={20} />} />
      <Stat label="На проверке" value={num(data.pending_products)} icon={<CircleAlert size={20} />} tone={Number(data.pending_products) ? 'attention' : undefined} />
      <Stat label="Заказов" value={num(data.total_orders)} icon={<ShoppingBag size={20} />} />
      <Stat label="Оборот" value={rub(data.total_revenue)} icon={<TrendingUp size={20} />} />
    </section>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <RevenueChart rows={data.daily_revenue || []} />
      <section className={`${card} p-4 sm:p-5`}><h2 className="font-extrabold">Продавцы по обороту</h2>
        {sellers.length ? <ol className="mt-4 space-y-4">{sellers.map((s) => <li key={s.id}>
          <div className="flex items-baseline justify-between gap-3 text-sm"><b className="truncate">{s.full_name || 'Продавец'}</b><span className="shrink-0 font-bold tabular-nums">{rub(s.revenue)}</span></div>
          <div className="mt-1.5 h-2 rounded bg-[#EDF3FA]"><div className="h-full rounded bg-[#4A86BC]" style={{ width: `${Number(s.revenue || 0) / top * 100}%` }} /></div>
          <div className="mt-1 text-xs text-slate-500">{orders(s.orders_count)}{s.phone ? ` · ${s.phone}` : ''}</div></li>)}</ol> : <Empty icon={<Store size={22} />} title="Продаж пока нет" />}</section>
    </div>
  </div>;
}

/** Оборот за 30 дней: дни без продаж показаны пустыми, один ряд. */
function RevenueChart({ rows }: { rows: Row[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [days] = useState(() => {
    const byDay = new Map(rows.map((r) => [String(r.day).slice(0, 10), r]));
    return Array.from({ length: 30 }, (_, i) => {
      const d = new Date(); d.setDate(d.getDate() - (29 - i));
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { key, revenue: Number(byDay.get(key)?.revenue || 0), orders: Number(byDay.get(key)?.orders || 0) };
    });
  });
  const top = Math.max(1, ...days.map((d) => d.revenue));
  const total = days.reduce((sum, d) => sum + d.revenue, 0);
  const best = days.findIndex((d) => d.revenue === top);
  const shown = days[picked ?? 29];
  return <section className={`${card} p-4 sm:p-5`}>
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-extrabold">Оборот за 30 дней</h2><p className="text-sm text-slate-500">Всего {rub(total)}</p></div>
      <div aria-live="polite" className="flex items-center gap-2 rounded-xl bg-[#F1F6FC] px-3 py-1.5 text-sm"><CalendarDays size={15} className="text-[#4A86BC]" /><span className="text-slate-500">{dayLabel(shown.key)}</span><b className="tabular-nums">{rub(shown.revenue)}</b>{shown.orders > 0 && <span className="text-slate-500">{orders(shown.orders)}</span>}</div></div>
    {total === 0 ? <p className="py-14 text-center text-sm text-slate-500">За это время продаж не было</p> : <div className="mt-7" onMouseLeave={() => setPicked(null)}>
      <div className="flex h-40 items-end gap-[2px] border-b border-[#D9E4F2]">{days.map((d, i) => <button key={d.key} type="button" onMouseEnter={() => setPicked(i)} onFocus={() => setPicked(i)} onBlur={() => setPicked(null)} onClick={() => setPicked(i)} aria-label={`${dayLabel(d.key)}: ${rub(d.revenue)}, ${orders(d.orders)}`}
        className="group relative flex h-full min-w-0 flex-1 items-end justify-center outline-none">
        {i === best && <span className={`absolute whitespace-nowrap text-[11px] font-bold tabular-nums text-slate-600 ${i < 4 ? 'left-0' : i > 25 ? 'right-0' : ''}`} style={{ bottom: `calc(${d.revenue / top * 100}% + 4px)` }}>{rub(d.revenue)}</span>}
        <span className={`w-full max-w-5 rounded-t transition-colors ${i === picked ? 'bg-[#33597F]' : 'bg-[#4A86BC] group-focus-visible:bg-[#33597F]'}`} style={{ height: d.revenue ? `max(3px, ${d.revenue / top * 100}%)` : 0 }} /></button>)}</div>
      <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-slate-500"><span>{dayLabel(days[0].key)}</span><span>{dayLabel(days[15].key)}</span><span>{dayLabel(days[29].key)}</span></div></div>}
  </section>;
}
