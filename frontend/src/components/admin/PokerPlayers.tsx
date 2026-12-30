import Avatar from '../ui/Avatar';
import { useEffect, useState } from 'react';
import { Ban, Coins, Dices, Mail, MessageSquareOff, MessageSquareText, ShieldCheck, TriangleAlert, UserRound, Users } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Alert, Empty, Field, Loading, Modal, Pill, SearchBox, Tabs, Toggle } from './ui';
import { btnDanger, btnGood, btnLine, btnMain, card, input, num, plural } from './uiStyles';
import { useLoad } from './useLoad';
import { newRequestId } from './requestId';

const ACTION = '/api/admin/poker/club/action';

export default function PokerPlayers({ api, openId, onOpen }: { api: AdminApi; openId: number; onOpen: (id: number) => void }) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => {
    const timer = window.setTimeout(() => { setQuery(draft.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const { data, error, reload } = useLoad<Row>(api, `/api/admin/poker/players?${new URLSearchParams({ q: query, filter, sort, page: String(page) })}`);
  return <div className="space-y-4">
    <div className="flex flex-col gap-2 sm:flex-row"><SearchBox value={draft} onChange={setDraft} placeholder="Ник или номер игрока" />
      <select aria-label="Порядок" className={`${input} sm:!w-52`} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="">Недавно заходили</option><option value="new">Сначала новые</option><option value="rating">По рейтингу</option><option value="coins">По монетам</option></select></div>
    <Tabs label="Кого показать" value={filter} onChange={(v) => { setFilter(v); setPage(1); }} items={[{ id: '', label: 'Все' }, { id: 'online', label: 'Сейчас в игре' }, { id: 'banned', label: 'Заблокированы' }, { id: 'muted', label: 'Без чата' }]} />
    {error && <Alert>{error}</Alert>}
    {!data ? !error && <Loading /> : <div className={`${card} overflow-hidden`}>
      <div className="border-b border-adm-soft px-4 py-2.5 text-sm text-slate-500">{num(data.total)} {plural(data.total, 'игрок', 'игрока', 'игроков')}</div>
      {data.players.length ? <ul className="divide-y divide-adm-soft">{data.players.map((p: Row) => <li key={p.id}><button onClick={() => onOpen(p.id)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-adm-pale">
        <span className="relative shrink-0"><Avatar url={p.avatar} className="grid h-11 w-11 place-items-center rounded-full bg-adm-soft font-bold text-adm-text">{String(p.username).slice(0, 1).toUpperCase()}</Avatar>{p.online && <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" title="В игре" />}</span>
        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="truncate">{p.username}</b>{p.banned && <Pill tone="bad">Заблокирован</Pill>}{p.muted && <Pill tone="warn">Без чата</Pill>}</span>
          <span className="block truncate text-xs text-slate-500">Рейтинг {num(p.rating)} · побед {num(p.wins)} из {num(Number(p.wins) + Number(p.losses))} · {p.online ? 'сейчас в игре' : p.last_seen || 'ещё не заходил'}</span></span>
        <span className="shrink-0 text-right text-sm font-semibold tabular-nums"><span className="flex items-center justify-end gap-1.5">{num(p.coins)}<Coins size={14} className="text-amber-600" /></span><span className="flex items-center justify-end gap-1.5 text-slate-500">{num(p.dice)}<Dices size={14} className="text-adm-accent" /></span></span></button></li>)}</ul>
        : <Empty icon={<Users size={22} />} title={query || filter ? 'Никого не нашлось' : 'Игроков пока нет'} />}
      {data.pages > 1 && <div className="flex items-center justify-between gap-2 border-t border-adm-soft p-3"><button className={btnLine} disabled={page <= 1} onClick={() => setPage(page - 1)}>Назад</button><span className="text-sm text-slate-500">{data.page} из {data.pages}</span><button className={btnLine} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Дальше</button></div>}
    </div>}
    {openId > 0 && <PlayerCard key={openId} api={api} id={openId} onClose={() => onOpen(0)} onChanged={() => void reload()} />}
  </div>;
}

const RESULT: Record<string, [string, 'ok' | 'bad' | 'info']> = { win: ['Победа', 'ok'], loss: ['Поражение', 'bad'], playing: ['Играет', 'info'] };

function PlayerCard({ api, id, onClose, onChanged }: { api: AdminApi; id: number; onClose: () => void; onChanged: () => void }) {
  const { data, error, reload } = useLoad<Row>(api, `/api/admin/poker/players/${id}`);
  const { prompt, confirm, toast } = useDialogs();
  const [busy, setBusy] = useState(false);
  const [money, setMoney] = useState<{ field: 'coins' | 'dice'; sign: 1 | -1 } | null>(null);
  const [mute, setMute] = useState(false);
  const act = async (body: Row) => {
    setBusy(true);
    try { const r = await api(ACTION, { method: 'POST', body: JSON.stringify({ id, ...body }) }); toast(r.message || 'Готово.'); await reload(); onChanged(); return true; }
    catch (e) { toast((e as Error).message, 'bad'); return false; }
    finally { setBusy(false); }
  };
  const p: Row | undefined = data?.player;
  const ban = async () => {
    if (p?.banned) { if (await confirm({ title: `Разблокировать ${p.username}?`, ok: 'Разблокировать' })) await act({ action: 'player_unban' }); return; }
    const reason = await prompt({ title: `Заблокировать ${p?.username}?`, text: 'Игрок не сможет войти в игру. Магазин и кооператив останутся доступны.', ok: 'Заблокировать', danger: true, input: { label: 'Причина (её увидит игрок)', placeholder: 'Например: оскорбления в чате', max: 200 } });
    if (reason !== null) await act({ action: 'player_ban', reason });
  };
  const write = async (action: 'player_warn' | 'player_message') => {
    const warn = action === 'player_warn';
    const reason = await prompt({ title: warn ? `Предупредить ${p?.username}` : `Написать ${p?.username}`, text: 'Придёт в колокольчик в игре.', ok: 'Отправить', input: { label: warn ? 'За что' : 'Текст', required: true, long: true, max: 300 } });
    if (reason) await act({ action, reason });
  };
  return <Modal wide title={p?.username || 'Игрок'} subtitle={p ? `Номер ${p.id}${p.online ? ' · сейчас в игре' : p.last_seen ? ` · последний вход ${p.last_seen}` : ''}` : undefined} onClose={onClose}>
    {!p ? error ? <Alert>{error}</Alert> : <Loading /> : <div className="space-y-5">
      {p.banned && <Alert tone="bad">Игра для этого игрока закрыта{p.ban_reason ? `: ${p.ban_reason}` : ''}.</Alert>}
      {p.muted && <Alert tone="warn">Чат закрыт до {p.muted}.</Alert>}
      <div className="grid gap-3 sm:grid-cols-2">{([['coins', 'Монеты', Coins, 'bg-amber-50 text-amber-700'], ['dice', 'Кости', Dices, 'bg-adm-soft text-adm-accent']] as const).map(([field, label, Icon, look]) => <div key={field} className={`${card} p-4`}>
        <div className="flex items-center gap-3"><span className={`grid h-10 w-10 place-items-center rounded-xl ${look}`}><Icon size={19} /></span><div><div className="text-xl font-extrabold tabular-nums">{num(p[field])}</div><div className="text-xs text-slate-500">{label}</div></div></div>
        <div className="mt-3 grid grid-cols-2 gap-2"><button className={btnLine} disabled={busy} onClick={() => setMoney({ field, sign: 1 })}>Начислить</button><button className={btnLine} disabled={busy} onClick={() => setMoney({ field, sign: -1 })}>Списать</button></div></div>)}</div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-adm-pale p-4 text-sm sm:grid-cols-4">{([['Рейтинг', num(p.rating)], ['Лига', p.league || '—'], ['Уровень', num(p.level)], ['Победы', `${num(p.wins)} из ${num(Number(p.wins) + Number(p.losses))}`], ['Карточек', `${num(p.cards)}${p.collector ? ' · вся коллекция' : ''}`], ['В игре с', p.created || '—'], ['Предупреждений', num(p.warnings)], ['Аккаунт магазина', p.coop_user_id ? `№${p.coop_user_id}` : 'не связан'], ['Пришёл от', p.invited_by || 'сам'], ['Привёл друзей', p.invited ? `${num(p.invited)}, паков: ${num(p.invited_packs)}` : '0']] as Array<[string, string]>).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-slate-500">{k}</dt><dd className="truncate font-bold">{v}</dd></div>)}</dl>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button className={btnLine} disabled={busy} onClick={() => void write('player_message')}><Mail size={16} />Написать</button>
        <button className={btnLine} disabled={busy} onClick={() => void write('player_warn')}><TriangleAlert size={16} />Предупредить</button>
        {p.muted ? <button className={btnGood} disabled={busy} onClick={() => void act({ action: 'player_unmute' })}><MessageSquareText size={16} />Вернуть чат</button> : <button className={btnLine} disabled={busy} onClick={() => setMute(true)}><MessageSquareOff size={16} />Закрыть чат</button>}
        <button className={p.banned ? btnGood : btnDanger} disabled={busy} onClick={() => void ban()}>{p.banned ? <ShieldCheck size={16} /> : <Ban size={16} />}{p.banned ? 'Разблокировать' : 'Заблокировать'}</button></div>
      <section><h3 className="mb-2 font-extrabold">Последние партии</h3>{data?.games.length ? <ul className={`${card} divide-y divide-adm-soft`}>{data.games.map((g: Row) => <li key={g.id} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{g.rivals || g.name}</span><span className="text-xs text-slate-500">{g.at} · {g.training ? 'тренировка на карточках' : g.cards ? 'на карточки' : g.fee ? `ставка ${num(g.fee)}` : 'без ставки'}</span></span><span className="font-bold tabular-nums">{num(g.score)}</span><Pill tone={RESULT[g.result]?.[1]}>{RESULT[g.result]?.[0] || g.result}</Pill></li>)}</ul> : <div className={card}><Empty icon={<UserRound size={22} />} title="Партий пока нет" /></div>}</section>
    </div>}
    {money && p && <BalanceDialog field={money.field} sign={money.sign} player={p} onClose={() => setMoney(null)} onSave={async (body) => { if (await act({ action: 'player_balance', ...body })) setMoney(null); }} />}
    {mute && p && <MuteDialog name={p.username} onClose={() => setMute(false)} onSave={async (body) => { if (await act({ action: 'player_mute', ...body })) setMute(false); }} />}
  </Modal>;
}

function BalanceDialog({ field, sign, player, onClose, onSave }: { field: 'coins' | 'dice'; sign: 1 | -1; player: Row; onClose: () => void; onSave: (body: Row) => Promise<void> }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [notify, setNotify] = useState(sign > 0);
  const [busy, setBusy] = useState(false);
  // Один номер на одно окно: повтор после обрыва связи не начислит второй раз
  const [requestId] = useState(newRequestId);
  const value = Number(amount), have = Number(player[field]);
  const word = field === 'coins' ? 'монеты' : 'кости';
  const wrong = amount !== '' && (!Number.isSafeInteger(value) || value <= 0) ? 'Нужно целое число больше нуля' : sign < 0 && value > have ? `У игрока только ${num(have)}` : '';
  const save = async () => { setBusy(true); await onSave({ request_id: requestId, field, amount: value * sign, reason: reason.trim(), notify: notify ? 1 : 0 }); setBusy(false); };
  return <Modal title={`${sign > 0 ? 'Начислить' : 'Списать'} ${word}`} subtitle={player.username} onClose={onClose} busy={busy} footer={<><button className={btnLine} onClick={onClose}>Отмена</button><button className={btnMain} disabled={busy || !amount || Boolean(wrong)} onClick={() => void save()}>{sign > 0 ? 'Начислить' : 'Списать'}{amount && !wrong ? ` ${num(value)}` : ''}</button></>}>
    <div className="space-y-4"><Field label="Сколько" hint={wrong || (amount ? `Станет: ${num(have + value * sign)}` : `Сейчас: ${num(have)}`)}><input autoFocus inputMode="numeric" className={input} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 9))} /></Field>
      <div className="flex flex-wrap gap-2">{(field === 'coins' ? [500, 1000, 5000, 10000] : [10, 50, 100, 500]).map((v) => <button key={v} type="button" className={btnLine} onClick={() => setAmount(String(v))}>{num(v)}</button>)}</div>
      <Field label="Причина" hint="Останется в истории игрока"><input className={input} maxLength={160} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Например: приз за конкурс" /></Field>
      <Toggle label="Сообщить игроку" checked={notify} onChange={setNotify} /></div></Modal>;
}

function MuteDialog({ name, onClose, onSave }: { name: string; onClose: () => void; onSave: (body: Row) => Promise<void> }) {
  const [minutes, setMinutes] = useState(60);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return <Modal title={`Закрыть чат: ${name}`} subtitle="Играть игрок сможет" onClose={onClose} busy={busy} footer={<><button className={btnLine} onClick={onClose}>Отмена</button><button className={btnMain} disabled={busy} onClick={() => { setBusy(true); void onSave({ minutes, reason: reason.trim() }).finally(() => setBusy(false)); }}>Закрыть чат</button></>}>
    <div className="space-y-4"><Field label="На сколько"><select className={input} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}><option value={15}>15 минут</option><option value={60}>1 час</option><option value={360}>6 часов</option><option value={1440}>Сутки</option><option value={10080}>Неделя</option><option value={43200}>30 дней</option></select></Field>
      <Field label="Причина (её увидит игрок)"><input className={input} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div></Modal>;
}
