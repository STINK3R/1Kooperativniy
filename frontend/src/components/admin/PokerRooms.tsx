import { useEffect, useState } from 'react';
import { Bot, Eye, Gamepad2, Layers, RefreshCw, Trophy } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Alert, Empty, Loading, Pill, Tabs } from './ui';
import { btnDanger, card, iconBtn, num, type Tone } from './uiStyles';
import { useLoad } from './useLoad';

const TONE: Record<string, Tone> = { waiting: 'info', playing: 'ok', finished: 'mute', cancelled: 'mute' };

export default function PokerRooms({ api, onPlayer }: { api: AdminApi; onPlayer: (id: number) => void }) {
  const [status, setStatus] = useState('live');
  const { data, error, reload } = useLoad<Row>(api, `/api/admin/poker/rooms?status=${status}`);
  const { confirm, toast } = useDialogs();
  const [busy, setBusy] = useState(0);
  useEffect(() => {
    if (status !== 'live') return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void reload(); }, 15000);
    return () => window.clearInterval(timer);
  }, [status, reload]);
  const cancel = async (room: Row) => {
    if (!await confirm({ title: `Закрыть стол «${room.name}»?`, text: `Партия остановится.${room.entry_fee ? ' Ставки вернутся игрокам.' : ''}${room.cards ? ' Карточки вернутся владельцам.' : ''}`, ok: 'Закрыть стол', danger: true })) return;
    setBusy(room.id);
    try { const r = await api('/api/admin/poker/club/action', { method: 'POST', body: JSON.stringify({ action: 'room_cancel', id: room.id }) }); toast(r.message); await reload(); }
    catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(0); }
  };
  return <div className="space-y-4">
    <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><Tabs beside label="Столы" value={status} onChange={setStatus} items={[{ id: 'live', label: 'Сейчас' }, { id: 'finished', label: 'Сыгранные' }, { id: 'cancelled', label: 'Отменённые' }]} /></div><button className={iconBtn} aria-label="Обновить" onClick={() => void reload()}><RefreshCw size={18} /></button></div>
    {error && <Alert>{error}</Alert>}
    {!data ? !error && <Loading /> : data.rooms.length ? <div className="grid gap-3 lg:grid-cols-2">{data.rooms.map((r: Row) => <article key={r.id} className={`${card} flex flex-col gap-3 p-4`}>
      <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><h3 className="truncate font-bold">{r.name}</h3><p className="text-xs text-slate-500">№{r.id} · {r.at}{r.status === 'playing' ? ` · раунд ${r.round} из ${r.rounds}` : ''}</p></div><Pill tone={TONE[r.status]}>{r.status_name}</Pill></div>
      <div className="flex flex-wrap gap-1.5"><Pill tone={r.entry_fee ? 'warn' : 'mute'}>{r.entry_fee ? `Ставка ${num(r.entry_fee)}` : 'Без ставки'}</Pill>{r.cards && <Pill tone="violet"><Layers size={11} />{r.training ? 'Тренировка на карточках' : 'На карточки'}</Pill>}{r.viewers > 0 && <Pill tone="mute"><Eye size={11} />Смотрят: {r.viewers}</Pill>}{r.tournament && <Pill tone="info"><Trophy size={11} />Турнир</Pill>}</div>
      <ul className="space-y-1">{r.players.map((p: Row) => <li key={p.id} className="flex items-center gap-2 text-sm">{p.bot ? <span className="flex items-center gap-1.5 text-slate-500"><Bot size={15} />{p.name}</span> : <button onClick={() => onPlayer(p.id)} className="truncate font-semibold text-adm-text hover:underline">{p.name}</button>}{p.left && <span className="text-xs text-red-600">вышел</span>}{r.winner && r.winner === p.name && <Trophy size={14} className="text-amber-600" aria-label="Победитель" />}<b className="ml-auto tabular-nums">{num(p.score)}</b></li>)}</ul>
      {status === 'live' && <div className="mt-auto flex justify-end">{r.tournament ? <span className="text-xs text-slate-500">Управление во вкладке «Турниры»</span> : <button className={btnDanger} disabled={busy === r.id} onClick={() => void cancel(r)}>Закрыть стол</button>}</div>}
    </article>)}</div> : <div className={card}><Empty icon={<Gamepad2 size={22} />} title={status === 'live' ? 'Сейчас никто не играет' : 'Пусто'} text={status === 'live' ? 'Столы появятся здесь, как только игроки сядут.' : undefined} /></div>}
  </div>;
}
