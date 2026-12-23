import { useState } from 'react';
import { ArrowRight, CalendarDays, CircleAlert, Coins, Dices, Gamepad2, Info, Trophy, Users, Wifi } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { Alert, Loading, Stat } from './ui';
import { card, num, plural } from './uiStyles';
import { useLoad } from './useLoad';

const CATALOG_PLACE: Record<string, string> = { daily_tasks: 'tasks', league_definitions: 'leagues' };

export default function PokerOverview({ api, onGo }: { api: AdminApi; onGo: (section: string) => void }) {
  const { data, error } = useLoad<Row>(api, '/api/admin/poker/club');
  if (!data) return error ? <Alert>{error}</Alert> : <Loading />;
  const s: Row = data.stats;
  return <div className="space-y-6">
    {data.todo.length > 0 && <section><h2 className="mb-3 text-base font-extrabold">Требует внимания</h2><div className="grid gap-2 lg:grid-cols-2">{data.todo.map((t: Row) => <button key={t.text} onClick={() => onGo(t.go)}
      className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition hover:shadow-sm ${t.tone === 'bad' ? 'border-red-200 bg-red-50 text-red-800' : t.tone === 'warn' ? 'border-amber-200 bg-amber-50 text-amber-950' : 'border-[#D9E4F2] bg-white text-slate-700'}`}>
      {t.tone === 'info' ? <Info size={18} className="shrink-0 text-[#4A86BC]" /> : <CircleAlert size={18} className="shrink-0" />}<span className="min-w-0 flex-1">{t.text}</span><ArrowRight size={16} className="shrink-0 opacity-60" /></button>)}</div></section>}
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Игроков" value={num(s.players)} icon={<Users size={20} />} hint={s.new_week ? `+${num(s.new_week)} за неделю` : undefined} onClick={() => onGo('players')} />
      <Stat label="Сейчас в игре" value={num(s.online)} icon={<Wifi size={20} />} hint={`за неделю: ${num(s.active_week)}`} onClick={() => onGo('players')} />
      <Stat label={plural(s.playing, 'Стол играет', 'Стола играют', 'Столов играет')} value={num(s.playing)} icon={<Gamepad2 size={20} />} hint={s.waiting ? `ждут игроков: ${num(s.waiting)}` : undefined} onClick={() => onGo('rooms')} />
      <Stat label={plural(s.tournaments, 'Открытый турнир', 'Открытых турнира', 'Открытых турниров')} value={num(s.tournaments)} icon={<Trophy size={20} />} onClick={() => onGo('tournaments')} />
    </section>
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <GamesChart days={data.days} today={Number(s.games_today)} />
      <section className={`${card} p-5`}><h2 className="font-extrabold">У игроков на руках</h2><dl className="mt-3 space-y-3">
        <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-700"><Coins size={19} /></span><div><dd className="text-xl font-extrabold tabular-nums">{num(s.coins)}</dd><dt className="text-[13px] text-slate-500">монет</dt></div></div>
        <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#EDF3FA] text-[#4A86BC]"><Dices size={19} /></span><div><dd className="text-xl font-extrabold tabular-nums">{num(s.dice)}</dd><dt className="text-[13px] text-slate-500">костей</dt></div></div></dl></section>
    </div>
    <section><h2 className="mb-3 text-base font-extrabold">Наполнение</h2><div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{data.catalogs.map((c: Row) => <button key={c.key} onClick={() => onGo(CATALOG_PLACE[c.key] || `shop/${c.key}`)} className={`${card} flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-left transition hover:border-[#9FBCE0] hover:shadow-sm`}>
      <span className="min-w-0"><span className="block truncate text-sm font-bold">{c.title}</span><span className="text-xs text-slate-500">{num(c.active)}{c.active !== c.total ? ` из ${num(c.total)}` : ''} видно игрокам</span></span><ArrowRight size={16} className="shrink-0 text-slate-400" /></button>)}</div></section>
    <p className="text-xs text-slate-400">Версия игры {data.version}</p>
  </div>;
}

/** Партии по дням: один ряд, подпись у самого большого дня и у выбранного. */
function GamesChart({ days, today }: { days: Array<{ day: string; games: number }>; today: number }) {
  const [picked, setPicked] = useState<number | null>(null);
  const top = Math.max(1, ...days.map((d) => d.games));
  const total = days.reduce((sum, d) => sum + d.games, 0);
  const best = days.findIndex((d) => d.games === top);
  const shown = picked ?? days.length - 1;
  const day = days[shown];
  return <section className={`${card} p-5`}>
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-extrabold">Партии за 14 дней</h2><p className="text-sm text-slate-500">Всего {num(total)}, сегодня {num(today)}</p></div>
      {day && <div aria-live="polite" className="flex items-center gap-2 rounded-xl bg-[#F1F6FC] px-3 py-1.5 text-sm"><CalendarDays size={15} className="text-[#4A86BC]" /><span className="text-slate-500">{day.day}</span><b className="tabular-nums">{num(day.games)}</b></div>}</div>
    {total === 0 ? <p className="py-12 text-center text-sm text-slate-500">За это время партий не было</p> : <div className="mt-6" onMouseLeave={() => setPicked(null)}>
      <div className="flex h-36 items-end gap-[2px] border-b border-[#D9E4F2]">{days.map((d, i) => <button key={d.day} type="button" onMouseEnter={() => setPicked(i)} onFocus={() => setPicked(i)} onBlur={() => setPicked(null)} onClick={() => setPicked(i)} aria-label={`${d.day}: ${d.games} ${plural(d.games, 'партия', 'партии', 'партий')}`}
        className="group relative flex h-full flex-1 items-end justify-center outline-none">
        {i === best && <span className="absolute text-[11px] font-bold tabular-nums text-slate-600" style={{ bottom: `calc(${(d.games / top) * 100}% + 4px)` }}>{num(d.games)}</span>}
        <span className={`w-full max-w-6 rounded-t transition-colors ${i === shown && picked !== null ? 'bg-[#33597F]' : 'bg-[#4A86BC] group-focus-visible:bg-[#33597F]'}`} style={{ height: d.games ? `max(3px, ${(d.games / top) * 100}%)` : 0 }} /></button>)}</div>
      <div className="mt-1.5 flex gap-[2px] text-[10px] text-slate-500">{days.map((d, i) => <span key={d.day} className="flex-1 text-center tabular-nums">{(days.length - 1 - i) % 3 === 0 ? d.day : ''}</span>)}</div></div>}
  </section>;
}
