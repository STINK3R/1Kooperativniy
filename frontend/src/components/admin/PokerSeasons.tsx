import { useState } from 'react';
import { CalendarClock, Flag } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import PokerCatalog from './PokerCatalog';
import { SettingsGroup } from './PokerSettings';
import { Alert, Field, Loading } from './ui';
import { btnDanger, btnMain, card, input, num } from './uiStyles';
import { useLoad } from './useLoad';

const day = (value?: string) => (value ? value.split('-').reverse().join('.') : '—');

export default function PokerSeasons({ api }: { api: AdminApi }) {
  const { data, error, reload } = useLoad<Row>(api, '/api/admin/poker/settings');
  const group = data?.groups.find((g: Row) => g.key === 'season');
  return <div className="space-y-6">
    {!data ? error ? <Alert>{error}</Alert> : <Loading /> : <div className="grid items-start gap-4 xl:grid-cols-2">
      <SeasonNow key={data.season?.ends || 'none'} api={api} data={data} onChanged={reload} />
      {group && <SettingsGroup api={api} group={group} onSaved={reload} />}</div>}
    <section><h2 className="mb-3 text-lg font-extrabold">Лиги</h2><PokerCatalog api={api} entity="league_definitions" /></section>
  </div>;
}

function SeasonNow({ api, data, onChanged }: { api: AdminApi; data: Row; onChanged: () => Promise<void> }) {
  const { confirm, toast } = useDialogs();
  const season: Row | null = data.season;
  const [ends, setEnds] = useState<string>(season?.ends || '');
  const [busy, setBusy] = useState(false);
  const act = async (body: Row) => {
    setBusy(true);
    try { const r = await api('/api/admin/poker/club/action', { method: 'POST', body: JSON.stringify(body) }); toast(r.message); await onChanged(); }
    catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };
  const saveEnd = () => { const group = data.groups.find((g: Row) => g.key === 'season'); void act({ action: 'settings_save', group: 'season', values: { ...Object.fromEntries((group?.fields || []).map((f: Row) => [f.key, f.value])), season_ends: ends } }); };
  const reset = async () => { if (await confirm({ title: 'Завершить сезон сейчас?', text: 'Рейтинг всех игроков сбросится, итоги попадут в историю, начнётся новый сезон. Отменить это нельзя.', ok: 'Завершить сезон', danger: true })) await act({ action: 'season_reset' }); };
  return <section className={`${card} p-5`}><h2 className="flex items-center gap-2 font-extrabold"><CalendarClock size={18} className="text-adm-accent" />{season ? season.name : 'Сезон не идёт'}</h2>
    {season ? <div className="mt-3 space-y-4"><p className="text-sm text-slate-500">Начался {day(season.starts)}, закончится {day(season.ends)}. Потом рейтинг сбросится и начнётся новый.</p>
      <div className="flex flex-wrap items-end gap-2"><div className="min-w-44 flex-1"><Field label="Последний день"><input type="date" className={input} value={ends} onChange={(e) => setEnds(e.target.value)} /></Field></div>{ends !== season.ends && ends && <button className={`${btnMain} h-11`} disabled={busy} onClick={saveEnd}>Сохранить</button>}</div>
      <button className={btnDanger} disabled={busy} onClick={() => void reset()}><Flag size={16} />Завершить сейчас</button></div> : <p className="mt-2 text-sm text-slate-500">Включите сезоны в настройках на этой странице: рейтинг будет обнуляться по расписанию, а лучшие игроки попадут в историю.</p>}
    {data.season_history.length > 0 && <div className="mt-5 border-t border-adm-soft pt-4"><h3 className="mb-2 text-sm font-bold text-slate-600">Прошлые сезоны</h3><ul className="space-y-1.5 text-sm">{data.season_history.map((h: Row, i: number) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0 truncate"><b>{h.name}</b> · {h.finished}</span><span className="shrink-0 text-slate-500">{h.winner ? `первое место: ${h.winner}` : `игроков: ${num(h.players)}`}</span></li>)}</ul></div>}
  </section>;
}
