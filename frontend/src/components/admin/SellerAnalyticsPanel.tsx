import { useCallback, useEffect, useState } from 'react';
import { Activity, AlertCircle, Loader2, RefreshCw, ShoppingBag, Store, TrendingUp } from 'lucide-react';
import type { Row, AdminApi } from './types';

type Api = AdminApi;
const money = (value: unknown) => `${Math.round(Number(value || 0)).toLocaleString('ru-RU')} ₽`;
const day = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });

export default function SellerAnalyticsPanel({ api }: { api: Api }) {
  const [stats, setStats] = useState<Row | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true); setError('');
    try { setStats(await api('/api/admin/seller/stats')); }
    catch (e) { setError((e as Error).message || 'Не удалось загрузить аналитику'); }
    finally { setBusy(false); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  const cards = [
    ['Поставщики', stats?.total_sellers, Store], ['Товары', stats?.total_products, Activity],
    ['На проверке', stats?.pending_products, AlertCircle], ['Заказы', stats?.total_orders, ShoppingBag],
    ['Оборот', money(stats?.total_revenue), TrendingUp],
  ] as const;
  const daily: Row[] = stats?.daily_revenue || [];
  const max = Math.max(1, ...daily.map((x) => Number(x.revenue || 0)));
  return <section className="space-y-4">
    <div className="flex justify-end"><button onClick={() => void load()} disabled={busy} className="flex items-center gap-2 rounded-xl border border-[#C5D4EB] bg-white px-4 py-2 text-sm font-semibold text-[#42688B] hover:bg-[#EDF3FA] disabled:opacity-50"><RefreshCw size={16} className={busy ? 'animate-spin' : ''}/>Обновить</button></div>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {busy && !stats ? <div className="grid min-h-40 place-items-center text-[#6BA5D7]"><Loader2 className="animate-spin"/></div> : stats && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{cards.map(([label, value, Icon]) => <div key={label} className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#C5D4EB] bg-white p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-[#42688B]"><Icon size={19}/></span><div className="min-w-0"><div className="truncate text-xl font-black">{value ?? '—'}</div><div className="text-xs text-slate-500">{label}</div></div></div>)}</div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="rounded-2xl border border-[#C5D4EB] bg-white p-5"><h2 className="font-extrabold">Оборот за 30 дней</h2>{daily.length ? <div className="mt-5 flex h-52 items-end gap-1 overflow-x-auto border-b border-slate-200 pb-1">{daily.map((item) => <div key={item.day} className="group flex h-full min-w-5 flex-1 flex-col justify-end" title={`${day(item.day)} · ${money(item.revenue)} · ${item.orders} заказов`}><div className="rounded-t-md bg-[#6BA5D7] transition-colors group-hover:bg-[#42688B]" style={{ height: `${Math.max(3, Number(item.revenue || 0) / max * 88)}%` }}/><span className="mt-1 truncate text-center text-[9px] text-slate-400">{day(item.day)}</span></div>)}</div> : <p className="py-12 text-center text-sm text-slate-500">За последние 30 дней заказов нет</p>}</div>
        <div className="overflow-hidden rounded-2xl border border-[#C5D4EB] bg-white"><h2 className="border-b border-[#E5EDF7] p-5 font-extrabold">Поставщики по обороту</h2>{(stats.top_sellers || []).length ? <div className="divide-y divide-slate-100">{(stats.top_sellers as Row[]).map((seller, i) => <div key={seller.id} className="flex items-center gap-3 p-4"><span className="grid h-9 w-9 place-items-center rounded-full bg-[#EDF3FA] text-sm font-black text-[#42688B]">{i + 1}</span><div className="min-w-0 flex-1"><div className="truncate font-bold">{seller.full_name || 'Поставщик'}</div><div className="text-xs text-slate-500">{seller.orders_count || 0} заказов · {seller.phone || 'без телефона'}</div></div><b className="text-sm text-[#42688B]">{money(seller.revenue)}</b></div>)}</div> : <p className="p-8 text-center text-sm text-slate-500">Пока нет данных</p>}</div>
      </div>
    </>}
  </section>;
}
