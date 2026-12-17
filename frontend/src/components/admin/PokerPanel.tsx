import { useCallback, useEffect, useState } from 'react';
import { Ban, CircleAlert, Coins, Layers, Loader2, RefreshCw, Search, ShieldCheck, Trophy, Users } from 'lucide-react';
import type { AdminApi } from './types';
import PokerTournaments from './PokerTournaments';
import PokerHeroCards from './PokerHeroCards';

type Player = {
  id: number; username: string; email?: string; coop_user_id?: number | null;
  coins: number; dice_currency: number; level: number; rating: number;
  wins: number; losses: number; is_banned: number | boolean; last_seen?: string | null;
};
type Api = AdminApi;

const number = (value: unknown) => Number(value || 0).toLocaleString('ru-RU');

export default function PokerPanel({ api }: { api: Api }) {
  const [section, setSection] = useState<'players' | 'tournaments' | 'cards'>('players');
  return <div className="space-y-4">
    <div className="inline-flex rounded-2xl border border-[#C5D4EB] bg-white p-1">
      {([['players', 'Игроки', Users], ['tournaments', 'Турниры', Trophy], ['cards', 'Карточки', Layers]] as const).map(([id, label, Icon]) =>
        <button key={id} onClick={() => setSection(id)} className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold ${section === id ? 'bg-[#6BA5D7] text-white' : 'text-slate-600 hover:bg-[#EDF3FA]'}`}><Icon size={16} />{label}</button>)}
    </div>
    {section === 'players' && <PokerPlayers api={api} />}
    {section === 'tournaments' && <PokerTournaments api={api} />}
    {section === 'cards' && <PokerHeroCards api={api} />}
  </div>;
}

function PokerPlayers({ api }: { api: Api }) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [total, setTotal] = useState(0);
  const [coins, setCoins] = useState(0);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async (q: string) => {
    setBusy(true); setError('');
    try {
      const result = await api(`/api/admin/poker/players${q ? `?q=${encodeURIComponent(q)}` : ''}`);
      setPlayers(Array.isArray(result.players) ? result.players : []);
      setTotal(Number(result.total_players || 0)); setCoins(Number(result.total_coins || 0));
    } catch (e) { setError((e as Error).message || 'База игры недоступна'); }
    finally { setBusy(false); }
  }, [api]);
  useEffect(() => { void load(''); }, [load]);
  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(draft.trim()); void load(draft.trim()); }, 250);
    return () => window.clearTimeout(timer);
  }, [draft, load]);

  const adjust = async (player: Player, field: 'coins' | 'dice', direction: 1 | -1) => {
    const label = field === 'coins' ? 'монет' : 'кубиков';
    const raw = window.prompt(`Изменить баланс ${label} для ${player.username}. Введите число (можно отрицательное):`, '100');
    if (raw === null) return;
    const amount = Number(raw);
    if (!Number.isSafeInteger(amount) || amount === 0) { setError('Введите целое ненулевое число.'); return; }
    setBusy(true); setError('');
    try {
      await api(`/api/admin/poker/players/${player.id}`, { method: 'PATCH', body: JSON.stringify({ [`add_${field}`]: amount * direction }) });
      await load(query);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const toggleBan = async (player: Player) => {
    setBusy(true); setError('');
    try {
      await api(`/api/admin/poker/players/${player.id}`, { method: 'PATCH', body: JSON.stringify({ is_banned: !player.is_banned }) });
      await load(query);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  return <section className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex items-center gap-3 rounded-2xl border border-[#C5D4EB] bg-white p-4"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#EDF3FA] text-[#42688B]"><ShieldCheck size={20} /></span><div><div className="text-xl font-black">{number(total)}</div><div className="text-sm text-slate-500">Игроков</div></div></div>
      <div className="flex items-center gap-3 rounded-2xl border border-[#C5D4EB] bg-white p-4"><span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-50 text-amber-700"><Coins size={20} /></span><div><div className="text-xl font-black">{number(coins)}</div><div className="text-sm text-slate-500">Монет в игре</div></div></div>
    </div>
    <div className="rounded-2xl border border-[#C5D4EB] bg-white p-3">
      <label className="flex items-center gap-2 rounded-xl border border-[#C5D4EB] px-3"><Search size={17} className="text-slate-400"/><input value={draft} onChange={(e) => setDraft(e.target.value)} className="h-11 min-w-0 flex-1 outline-none" placeholder="Найти игрока по нику"/><button onClick={() => void load(query)} className="rounded-lg p-2 text-[#42688B] hover:bg-[#EDF3FA]" aria-label="Обновить список"><RefreshCw size={16}/></button></label>
    </div>
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><CircleAlert size={17}/>{error}</div>}
    <div className="overflow-hidden rounded-2xl border border-[#C5D4EB] bg-white">
      {busy && !players.length ? <div className="grid min-h-32 place-items-center text-[#6BA5D7]"><Loader2 className="animate-spin"/></div> : players.length ? <div className="divide-y divide-slate-100">{players.map((player) => <article key={player.id} className="flex flex-wrap items-center gap-3 p-4 hover:bg-[#F7FAFD]">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#EDF3FA] font-bold text-[#42688B]">{player.username.slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2 font-bold">{player.username}<span className={`rounded-full px-2 py-0.5 text-[11px] ${player.is_banned ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'}`}>{player.is_banned ? 'Заблокирован' : 'Активен'}</span></div><div className="truncate text-xs text-slate-500">ID {player.id} · {player.email || 'без email'} · уровень {number(player.level)} · рейтинг {number(player.rating)} · победы/поражения {number(player.wins)}/{number(player.losses)}</div><div className="mt-1 text-sm text-slate-600">Монеты: <b>{number(player.coins)}</b> · Кубики: <b>{number(player.dice_currency)}</b></div></div>
        <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={() => void adjust(player, 'coins', 1)} className="rounded-lg border border-[#C5D4EB] px-3 py-2 text-xs font-bold text-[#42688B] disabled:opacity-50">+ монеты</button><button disabled={busy} onClick={() => void adjust(player, 'dice', 1)} className="rounded-lg border border-[#C5D4EB] px-3 py-2 text-xs font-bold text-[#42688B] disabled:opacity-50">+ кубики</button><button disabled={busy} onClick={() => void toggleBan(player)} className={`flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-50 ${player.is_banned ? 'bg-emerald-100 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{player.is_banned ? <ShieldCheck size={14}/> : <Ban size={14}/>} {player.is_banned ? 'Разблокировать' : 'Заблокировать'}</button></div>
      </article>)}</div> : <div className="p-10 text-center text-slate-500">{query ? 'Игроки не найдены' : 'Список игроков пуст'}</div>}
      {players.length > 0 && <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Показаны последние {players.length} игроков из выборки (до 300). Баланс можно уменьшать отрицательным значением.</div>}
    </div>
  </section>;
}
