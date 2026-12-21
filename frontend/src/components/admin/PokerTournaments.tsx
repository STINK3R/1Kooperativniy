import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Ban, CalendarClock, Check, CircleAlert, ExternalLink, Gavel, Loader2, Lock, Play, Plus, Power,
  RefreshCw, RotateCcw, Send, Settings2, Trash2, TriangleAlert, Trophy, UserMinus, X,
} from 'lucide-react';
import type { AdminApi, Row } from './types';
import { Deliveries, SpecialPrizesEditor } from './PokerPrizes';
import { REGIONS, prizesPayload, type SpecialPrize } from './pokerPrizeData';

/* Турниры покера. Вся логика (деньги, сетка, судейство) — на стороне игры:
 * бэкенд передаёт запросы ей по подписанному мосту, здесь только интерфейс. */

const GAME = `${import.meta.env.BASE_URL}poker`;
const n = (v: unknown) => Number(v || 0).toLocaleString('ru-RU');
const when = (iso?: string | null) => iso ? new Date(iso).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const STATUS_TONE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-600', announced: 'bg-violet-100 text-violet-800', registration: 'bg-emerald-100 text-emerald-800',
  checkin: 'bg-amber-100 text-amber-800', running: 'bg-red-100 text-red-700', finished: 'bg-sky-100 text-sky-800', cancelled: 'bg-slate-100 text-slate-500',
};
const ENTRY_LABEL: Record<string, string> = {
  registered: 'Записан', checked_in: 'Отметился', playing: 'Играет', eliminated: 'Выбыл', champion: 'Чемпион',
  withdrawn: 'Снят', no_checkin: 'Не отметился', disqualified: 'Дисквалифицирован', refunded: 'Возврат',
};
const LOG_LABEL: Record<string, string> = {
  register: 'Запись', unregister: 'Отмена записи', checkin: 'Отметка', refund: 'Возврат', start: 'Старт', match_ready: 'Стол готов',
  match_finished: 'Матч сыгран', prize: 'Приз', no_prize: 'Без приза: не сделал ни одного хода', finish: 'Турнир завершён', cancel: 'Отмена турнира', judge: 'Судья: тех. поражение',
  replay: 'Переигровка', disqualify: 'Дисквалификация', admin_kick: 'Снят админом', admin_create: 'Создан', admin_edit: 'Изменён',
  admin_publish: 'Опубликован', admin_start: 'Досрочный старт', stuck: 'Матч завис', no_show: 'Неявка', forfeit: 'Сдача',
  prize_delivery: 'Доставка приза',
};
const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const box = 'rounded-2xl border border-[#C5D4EB] bg-white';
const input = 'h-10 w-full rounded-xl border border-[#C5D4EB] bg-white px-3 text-sm outline-none focus:border-[#6BA5D7] disabled:bg-slate-50 disabled:text-slate-400';
const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const btnLine = `${btn} border border-[#C5D4EB] text-[#42688B] hover:bg-[#EDF3FA]`;
const btnMain = `${btn} bg-[#6BA5D7] text-white hover:bg-[#5894c7]`;
const btnDanger = `${btn} bg-red-50 text-red-700 hover:bg-red-100`;

function Badge({ status, label }: { status: string; label: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[status] || 'bg-slate-100 text-slate-600'}`}>{label}</span>;
}

function Field({ label, hint, locked, children, wide }: { label: string; hint?: string; locked?: boolean; children: ReactNode; wide?: boolean }) {
  return <label className={`block min-w-0 ${wide ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
    <span className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-500">{label}{locked && <Lock size={11} aria-label="Заблокировано" />}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
  </label>;
}

const ask = (text: string) => {
  const value = window.prompt(text, '');
  if (value === null) return null;
  return value.trim();
};

type Props = { api: AdminApi };

export default function PokerTournaments({ api }: Props) {
  const [list, setList] = useState<Row | null>(null);
  const [view, setView] = useState<'active' | 'archive' | 'templates' | 'delivery' | 'settings'>('active');
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refresh, setRefresh] = useState(0);

  const load = useCallback(async () => {
    setError('');
    try { setList(await api('/api/admin/poker/tournaments')); } catch (e) { setError((e as Error).message); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const run = useCallback(async (payload: Row, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return null;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api('/api/admin/poker/tournaments/action', { method: 'POST', body: JSON.stringify(payload) });
      setNotice(result.message || 'Готово');
      await load();
      return result;
    } catch (e) { setError((e as Error).message); return null; }
    finally { setBusy(false); }
  }, [api, load]);

  if (openId !== null || creating) {
    return <TournamentDetail api={api} id={openId} onBack={() => { setOpenId(null); setCreating(false); void load(); }} onCreated={(id) => { setCreating(false); setOpenId(id); }} />;
  }

  const attention: Row[] = list?.attention || [];
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      {([['active', 'Активные', list?.active?.length], ['archive', 'Архив', list?.archive?.length], ['templates', 'Шаблоны', list?.templates?.length], ['delivery', 'Доставка', list?.claims_open], ['settings', 'Настройки', 0]] as const).map(([id, label, count]) =>
        <button key={id} onClick={() => setView(id)} className={`${btn} ${view === id ? 'bg-[#42688B] text-white' : 'border border-[#C5D4EB] bg-white text-slate-600'}`}>{label}{count ? <span className="opacity-70">{count}</span> : null}</button>)}
      <span className="flex-1" />
      <button onClick={() => { void load(); setRefresh((r) => r + 1); }} className={btnLine} aria-label="Обновить"><RefreshCw size={15} /></button>
      <button onClick={() => setCreating(true)} className={btnMain}><Plus size={16} /> Новый Кубок</button>
    </div>
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><CircleAlert size={17} />{error}</div>}
    {notice && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={17} />{notice}</div>}
    {!list ? <div className={`${box} grid min-h-40 place-items-center text-[#6BA5D7]`}><Loader2 className="animate-spin" /></div> : <>
      {view !== 'settings' && view !== 'delivery' && attention.length > 0 && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <div className="mb-2 flex items-center gap-2 font-bold text-amber-900"><TriangleAlert size={17} /> Требует внимания · {attention.length}</div>
        <div className="grid gap-2 md:grid-cols-2">{attention.map((a, i) => <button key={i} disabled={!a.tournament_id} onClick={() => a.claim_id ? setView('delivery') : a.tournament_id && setOpenId(Number(a.tournament_id))} className="rounded-xl bg-white/70 p-3 text-left text-sm hover:bg-white disabled:cursor-default">
          <div className="font-semibold text-amber-950">{a.title}</div><div className="text-xs text-amber-800/80">{a.text}</div></button>)}</div>
      </div>}
      {(view === 'active' || view === 'archive') && <TournamentList rows={view === 'active' ? list.active : list.archive} onOpen={setOpenId} empty={view === 'active' ? 'Активных турниров нет. Создайте Кубок или включите шаблон.' : 'Архив пуст'} />}
      {view === 'templates' && <Templates api={api} rows={list.templates || []} busy={busy} run={run} />}
      {view === 'delivery' && <Deliveries api={api} refresh={refresh} onChanged={() => void load()} />}
      {view === 'settings' && <TournamentSettings settings={list.settings || {}} serverTime={list.server_time} busy={busy} run={run} />}
    </>}
  </section>;
}

function TournamentList({ rows, onOpen, empty }: { rows: Row[]; onOpen: (id: number) => void; empty: string }) {
  if (!rows?.length) return <div className={`${box} p-10 text-center text-slate-500`}>{empty}</div>;
  return <div className={`${box} divide-y divide-slate-100 overflow-hidden`}>{rows.map((t) => <button key={t.id} onClick={() => onOpen(Number(t.id))} className="flex w-full items-center gap-3 p-4 text-left hover:bg-[#F7FAFD]">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: t.accent_color }}><Trophy size={19} /></span>
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2 font-bold">{t.title}<Badge status={t.status} label={t.status_label} />{t.template_id && <span className="text-[11px] font-semibold text-slate-400">по шаблону</span>}</span>
      <span className="block truncate text-xs text-slate-500">{t.format_label}{t.format === 'cup' ? ` · старт ${when(t.starts_at)}` : ''}{t.stage ? ` · ${t.stage}` : ''}{t.champion ? ` · чемпион ${t.champion}` : ''}{t.cancel_reason ? ` · ${t.cancel_reason}` : ''}</span>
      {t.special_label && <span className="mt-0.5 block truncate text-xs font-semibold text-[#B7791F]">🎁 {t.special_label}{t.prize_region ? ` · ${REGIONS[t.prize_region] || ''}` : ''}</span>}
    </span>
    <span className="shrink-0 text-right text-sm leading-tight"><b>{n(t.pool)}</b><span className="block text-[11px] text-slate-400">{t.taken} / {t.max_players} игроков{t.status === 'checkin' ? ` · отм. ${t.checked_in}` : ''}</span></span>
  </button>)}</div>;
}

/* ───────────── Карточка турнира ───────────── */

function TournamentDetail({ api, id, onBack, onCreated }: { api: AdminApi; id: number | null; onBack: () => void; onCreated: (id: number) => void }) {
  const [data, setData] = useState<Row | null>(null);
  const [tab, setTab] = useState<'bracket' | 'players' | 'report' | 'log' | 'edit'>(id ? 'bracket' : 'edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    try { setData(await api(`/api/admin/poker/tournaments/${id}`)); } catch (e) { setError((e as Error).message); }
  }, [api, id]);
  useEffect(() => { void load(); }, [load]);
  // Идущий турнир обновляется сам, чтобы сетка и столы были живыми
  useEffect(() => {
    if (!id || !data || !['running', 'checkin'].includes(data.tournament?.status)) return;
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 8000);
    return () => window.clearInterval(timer);
  }, [id, data, load]);

  const act = async (payload: Row, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api('/api/admin/poker/tournaments/action', { method: 'POST', body: JSON.stringify({ id, ...payload }) });
      setNotice(result.message || 'Готово');
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const withReason = (payload: Row, question: string) => {
    const reason = ask(question);
    if (reason === null) return;
    void act({ ...payload, reason });
  };

  const t = data?.tournament;
  const actions = data?.actions || {};
  return <section className="space-y-4">
    <div className="flex items-center gap-2">
      <button onClick={onBack} className={btnLine}><ArrowLeft size={16} /> К списку</button>
      <span className="flex-1" />
      {t && <a href={`${GAME}${data.public_url}`} target="_blank" rel="noreferrer" className={btnLine}><ExternalLink size={15} /> <span className="hidden sm:inline">Страница в игре</span><span className="sm:hidden">В игре</span></a>}
    </div>
    {t && <div className="flex items-center gap-3">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: t.accent_color }}><Trophy size={19} /></span>
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-extrabold leading-tight">{t.title}<Badge status={t.status} label={t.status_label} /></div>
        <div className="mt-0.5 text-xs text-slate-500">{t.format_label} · старт {when(t.starts_at)} · {t.taken} из {t.max_players}{t.stage ? ` · ${t.stage}` : ''}</div></div>
    </div>}
    {!id && <div className="text-lg font-extrabold">Новый Кубок</div>}
    {t && <div className="flex flex-wrap gap-2">
      {actions.publish && <button disabled={busy} onClick={() => void act({ action: 'publish' }, 'Опубликовать турнир? Игроки увидят его в списке.')} className={btnMain}><Send size={15} /> Опубликовать</button>}
      {actions.start_now && <button disabled={busy || !actions.start_now.allowed} title={actions.start_now.allowed ? '' : `Отметились ${actions.start_now.checked}, нужно ${actions.start_now.min}`} onClick={() => void act({ action: 'start_now' }, `Начать сейчас? Отметились ${actions.start_now.checked}. Неотметившимся вернутся взносы.`)} className={btnMain}><Play size={15} /> Начать сейчас ({actions.start_now.checked}/{actions.start_now.min})</button>}
      {actions.cancel && <button disabled={busy} onClick={() => withReason({ action: 'cancel' }, 'Причина отмены — её получат все участники. Взносы активных игроков вернутся.')} className={btnDanger}><Ban size={15} /> Отменить с возвратом</button>}
    </div>}
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><CircleAlert size={17} />{error}<button className="ml-auto" onClick={() => setError('')}><X size={15} /></button></div>}
    {notice && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={17} />{notice}</div>}
    {id && !data ? <div className={`${box} grid min-h-40 place-items-center text-[#6BA5D7]`}><Loader2 className="animate-spin" /></div> : <>
      {id && <div className="flex gap-1 overflow-x-auto rounded-2xl border border-[#C5D4EB] bg-white p-1">
        {([['bracket', 'Сетка'], ['players', `Участники ${data?.entries?.length || 0}`], ['report', 'Отчёт'], ['log', 'Журнал'], ['edit', 'Настройки']] as const).map(([key, label]) =>
          <button key={key} onClick={() => setTab(key)} className={`flex-1 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold ${tab === key ? 'bg-[#EDF3FA] text-[#42688B]' : 'text-slate-500'}`}>{label}</button>)}
      </div>}
      {tab === 'bracket' && data && <Bracket data={data} busy={busy} judge={!!actions.judge}
        onAward={(m, winner) => withReason({ action: 'award', match_id: m.id, winner_id: winner.id }, `Присудить победу: ${winner.name}. Причина (попадёт в журнал и проигравшему):`)}
        onReplay={(m) => withReason({ action: 'replay', match_id: m.id }, 'Переиграть матч: стол закроется, игрокам придёт новое приглашение. Причина:')} />}
      {tab === 'players' && data && <Entries rows={data.entries} busy={busy} judge={!!actions.judge} kick={!!actions.kick}
        onDisqualify={(e) => withReason({ action: 'disqualify', user_id: e.user_id }, `Дисквалифицировать ${e.name}? Он выбывает без приза. Причина:`)}
        onKick={(e) => withReason({ action: 'kick', user_id: e.user_id }, `Снять ${e.name} с турнира с возвратом взноса. Причина:`)} />}
      {tab === 'report' && data && <Report report={data.report} />}
      {tab === 'log' && data && <Log rows={data.log} />}
      {tab === 'edit' && <TournamentForm key={data?.tournament?.id ?? 'new'} api={api} data={data} onSaved={(newId, message) => { setNotice(message); if (!id) onCreated(newId); else void load(); }} onError={setError} />}
    </>}
  </section>;
}

function Bracket({ data, busy, judge, onAward, onReplay }: { data: Row; busy: boolean; judge: boolean; onAward: (m: Row, p: Row) => void; onReplay: (m: Row) => void }) {
  const rounds: Row[] = data.rounds || [];
  if (!rounds.length) return <div className={`${box} p-10 text-center text-slate-500`}>Сетка появится в момент старта. Записано {data.tournament.taken} из {data.tournament.max_players}.</div>;
  return <div className="grid gap-4 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(240px, 1fr))` }}>
    {rounds.map((r) => <div key={r.name} className="flex flex-col gap-3">
      <div className="text-center text-xs font-bold uppercase tracking-wide text-slate-400">{r.name}</div>
      <div className="flex flex-1 flex-col justify-around gap-3">{r.matches.map((m: Row) => {
        const live = m.status === 'ready' || m.status === 'playing';
        return <article key={m.id} className={`${box} overflow-hidden ${m.stuck ? 'ring-2 ring-amber-300' : ''} ${live ? 'border-red-200' : ''}`}>
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
            <span>Матч {m.id}{m.best_of === 3 ? ` · до 2 побед (${m.wins1}:${m.wins2})` : ''}</span>
            <span className={live ? 'font-bold text-red-600' : ''}>{m.status === 'playing' ? `идёт · раунд ${m.room_round}/${m.room_rounds}` : m.status === 'ready' ? `сбор до ${when(m.ready_deadline).split(', ').pop()}` : m.status === 'pending' ? 'ждёт' : (m.reason_label || 'сыгран')}</span>
          </div>
          {[m.p1, m.p2].map((p: Row | null, i: number) => <div key={i} className={`flex items-center gap-2 px-3 py-2 text-sm ${p && m.winner_id === p.id ? 'bg-emerald-50 font-bold' : ''} ${p && m.status === 'finished' && m.winner_id !== p.id ? 'text-slate-400' : ''}`}>
            <span className="w-5 text-center text-xs text-slate-400">{p?.seed ?? ''}</span>
            <span className="min-w-0 flex-1 truncate">{p?.name || <span className="text-slate-300">—</span>}</span>
            {(i === 0 ? m.score1 : m.score2) !== null && <b className="tabular-nums">{i === 0 ? m.score1 : m.score2}</b>}
            {judge && live && p && m.p1 && m.p2 && <button disabled={busy} onClick={() => onAward(m, p)} title="Присудить победу" className="rounded-lg p-1 text-[#42688B] hover:bg-[#EDF3FA]"><Gavel size={14} /></button>}
          </div>)}
          {(m.room_id || (judge && live)) && <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
            {m.room_id && <span>стол {m.room_id}{m.room_status ? ` · ${m.room_status === 'playing' ? 'идёт' : m.room_status === 'waiting' ? 'ожидание' : 'закрыт'}` : ''}</span>}
            <span className="flex-1" />
            {judge && live && <button disabled={busy} onClick={() => onReplay(m)} className="inline-flex items-center gap-1 font-semibold text-[#42688B] hover:underline"><RotateCcw size={12} /> Переиграть</button>}
          </div>}
        </article>;
      })}</div>
    </div>)}
  </div>;
}

function Entries({ rows, busy, judge, kick, onDisqualify, onKick }: { rows: Row[]; busy: boolean; judge: boolean; kick: boolean; onDisqualify: (e: Row) => void; onKick: (e: Row) => void }) {
  if (!rows?.length) return <div className={`${box} p-10 text-center text-slate-500`}>Пока никто не записался</div>;
  return <div className={`${box} overflow-x-auto`}><table className="w-full min-w-[720px] text-sm">
    <thead className="text-left text-xs text-slate-400"><tr className="border-b border-slate-100"><th className="px-4 py-2">Посев</th><th>Игрок</th><th>Статус</th><th>Место</th><th className="text-right">Взнос</th><th className="text-right">Приз</th><th className="text-right">Возврат</th><th className="px-4" /></tr></thead>
    <tbody className="divide-y divide-slate-100">{rows.map((e) => <tr key={e.user_id} className="hover:bg-[#F7FAFD]">
      <td className="px-4 py-2 text-slate-400">{e.seed ?? '—'}</td>
      <td><b>{e.name}</b> <span className="text-xs text-slate-400">· {n(e.rating)}</span>{e.banned && <span className="ml-1 rounded bg-red-100 px-1.5 text-[10px] font-bold text-red-700">бан</span>}</td>
      <td>{ENTRY_LABEL[e.status] || e.status}</td>
      <td>{e.place_label || '—'}</td>
      <td className="text-right tabular-nums">{n(e.fee_paid)}</td>
      <td className="text-right tabular-nums">{e.prize ? n(e.prize) : '—'}{e.prize_dice ? <span className="text-xs text-violet-600"> +{e.prize_dice} к.</span> : null}{e.prize_packs ? <span className="text-xs text-sky-700"> +{e.prize_packs} пак.</span> : null}{e.prize_item ? <span className="block text-xs font-semibold text-[#B7791F]">🎁 {e.prize_item}</span> : null}</td>
      <td className="text-right tabular-nums">{e.refund ? n(e.refund) : '—'}</td>
      <td className="px-4 text-right">
        {judge && e.status === 'playing' && <button disabled={busy} onClick={() => onDisqualify(e)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"><Ban size={12} /> Дисквалифицировать</button>}
        {kick && ['registered', 'checked_in'].includes(e.status) && <button disabled={busy} onClick={() => onKick(e)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"><UserMinus size={12} /> Снять</button>}
      </td>
    </tr>)}</tbody>
  </table></div>;
}

function Report({ report: r }: { report: Row }) {
  const line = (label: string, value: number, tone = '') => <div className="flex items-center justify-between gap-3 py-1.5"><span className="text-slate-500">{label}</span><b className={`tabular-nums ${tone}`}>{n(value)}</b></div>;
  return <div className="grid gap-4 lg:grid-cols-2">
    <div className={`${box} p-5`}>
      <h3 className="mb-2 font-bold">Пришло</h3>
      {line('Взносы', r.fees)}{line('Гарантия клуба', r.guarantee)}
      <div className="mt-1 border-t border-slate-100 pt-1">{line('Итого', r.in, 'text-[#42688B]')}</div>
      <h3 className="mb-2 mt-5 font-bold">Ушло</h3>
      {line('Призы игрокам', r.payouts)}{line('Комиссия клуба', r.rake)}{line('Возвраты взносов', r.refunds)}
      {r.unpaid !== null && r.unpaid > 0 && line('Не выплачено (осталось у клуба)', r.unpaid)}
      <div className="mt-1 border-t border-slate-100 pt-1">{line('Итого', r.out + (r.unpaid > 0 ? r.unpaid : 0), 'text-[#42688B]')}</div>
      <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-sm ${r.balanced ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{r.balanced ? <Check size={16} className="mt-0.5 shrink-0" /> : <CircleAlert size={16} className="mt-0.5 shrink-0" />}{r.note}</div>
    </div>
    <div className={`${box} p-5`}>
      <h3 className="mb-2 font-bold">Выплаты по местам</h3>
      {r.places?.length ? r.places.map((p: Row) => <div key={p.place} className="flex items-center justify-between py-1.5"><span>{p.label}{p.players > 1 ? <span className="text-xs text-slate-400"> · {p.players} игр.</span> : null}</span><b className="tabular-nums">{n(p.total)}</b></div>) : <p className="text-sm text-slate-400">Мест пока нет.</p>}
      <div className="mt-3 border-t border-slate-100 pt-2 text-sm text-slate-500">Призовой фонд: <b className="text-slate-700">{n(r.pool)}</b>{r.dice ? <> · кости победителю: <b className="text-slate-700">{n(r.dice)}</b></> : null}</div>
    </div>
  </div>;
}

function Log({ rows }: { rows: Row[] }) {
  if (!rows?.length) return <div className={`${box} p-10 text-center text-slate-500`}>Журнал пуст</div>;
  return <div className={`${box} divide-y divide-slate-100`}>{rows.map((l) => <div key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-sm">
    <span className="w-28 shrink-0 text-xs text-slate-400">{when(l.at)}</span>
    <b className={l.admin ? 'text-[#42688B]' : ''}>{LOG_LABEL[l.event] || l.event}</b>
    {l.user && <span>{l.user}</span>}
    {l.amount ? <span className="tabular-nums text-slate-500">{n(l.amount)}</span> : null}
    {l.details && <span className="min-w-0 text-slate-500">{l.details}</span>}
    {l.admin && <span className="ml-auto text-xs text-[#42688B]">админ: {l.admin}</span>}
  </div>)}</div>;
}

/* ───────────── Форма Кубка ───────────── */

const EMPTY_CUP: Row = {
  title: '', description: '', min_players: 4, max_players: 32, checkin_minutes: 15, match_rounds: 12, final_best_of: 1, turn_seconds: 45,
  entry_fee: 250, prize_coins: 15000, reward_dice: 10, rake_percent: 10, min_rating: 0, accent_color: '#E6BE68', is_featured: true,
  starts_at: '', registration_opens_at: '', prize_scheme: null, special_prizes: [], prize_region: '',
};

function TournamentForm({ api, data, onSaved, onError }: { api: AdminApi; data: Row | null; onSaved: (id: number, message: string) => void; onError: (m: string) => void }) {
  const [form, setForm] = useState<Row>(() => data?.form ? { ...data.form } : { ...EMPTY_CUP });
  const [custom, setCustom] = useState<boolean>(() => !!data?.form?.prize_scheme);
  const [scheme, setScheme] = useState<Row>(() => data?.form?.prize_scheme || { 1: 50, 2: 30, 3: 10 });
  const [saving, setSaving] = useState(false);
  const locked: string[] = data?.locked || [];
  const isLocked = (k: string) => locked.includes(k);
  const closed = data && ['finished', 'cancelled'].includes(data.tournament?.status);
  const set = (k: string) => (e: { target: { value: string; type?: string; checked?: boolean } }) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const schemeTotal = useMemo(() => Object.entries(scheme).reduce((s, [place, pct]) => s + Number(pct || 0) * (Number(place) <= 2 ? 1 : Number(place) - 1), 0), [scheme]);

  const save = async (publish: boolean) => {
    setSaving(true); onError('');
    try {
      const body = { ...form, id: data?.tournament?.id || 0, publish, prize_scheme: custom ? scheme : null, special_prizes: prizesPayload(form.special_prizes || []) };
      const result = await api('/api/admin/poker/tournaments', { method: 'POST', body: JSON.stringify(body) });
      onSaved(Number(result.id), result.message || 'Сохранено');
    } catch (e) { onError((e as Error).message); }
    finally { setSaving(false); }
  };
  const num = (k: string, label: string, hint?: string, min = 0) => <Field label={label} hint={hint} locked={isLocked(k)}><input type="number" min={min} className={input} value={form[k] ?? ''} disabled={isLocked(k) || !!closed} onChange={set(k)} /></Field>;

  return <form className={`${box} space-y-5 p-5`} onSubmit={(e) => { e.preventDefault(); void save(false); }}>
    {locked.length > 1 && !closed && <div className="flex items-start gap-2 rounded-xl bg-[#EDF3FA] p-3 text-sm text-[#42688B]"><Lock size={15} className="mt-0.5 shrink-0" />{data?.tournament?.status === 'running' || data?.tournament?.status === 'checkin' ? 'Турнир уже стартовал: менять можно только название, описание, цвет и подсветку.' : 'Есть записавшиеся: взнос, комиссия, порог рейтинга и особые призы заблокированы.'}</div>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Название" wide><input className={input} maxLength={100} value={form.title} onChange={set('title')} disabled={!!closed} required /></Field>
      <Field label="Описание" wide><input className={input} maxLength={255} value={form.description} onChange={set('description')} disabled={!!closed} placeholder="Коротко: для кого и что на кону" /></Field>
      <Field label="Старт (МСК)" locked={isLocked('starts_at')}><input type="datetime-local" className={input} value={form.starts_at || ''} onChange={set('starts_at')} disabled={isLocked('starts_at') || !!closed} required /></Field>
      <Field label="Регистрация с (МСК)" hint="Пусто — сразу после публикации" locked={isLocked('registration_opens_at')}><input type="datetime-local" className={input} value={form.registration_opens_at || ''} onChange={set('registration_opens_at')} disabled={isLocked('registration_opens_at') || !!closed} /></Field>
      {num('checkin_minutes', 'Отметка за, минут', '5–60', 5)}
      {num('min_players', 'Минимум игроков', 'Меньше — отмена с возвратом', 2)}
      {num('max_players', 'Максимум игроков', 'до 64', 2)}
      {num('min_rating', 'Порог рейтинга', '0 — для всех')}
      <Field label="Длина матча" locked={isLocked('match_rounds')}><select className={input} value={form.match_rounds} onChange={set('match_rounds')} disabled={isLocked('match_rounds') || !!closed}><option value={12}>12 раундов</option><option value={6}>6 раундов (только школа)</option></select></Field>
      <Field label="Финал" locked={isLocked('final_best_of')}><select className={input} value={form.final_best_of} onChange={set('final_best_of')} disabled={isLocked('final_best_of') || !!closed}><option value={1}>Одна партия</option><option value={3}>До 2 побед</option></select></Field>
      {num('turn_seconds', 'Время на ход, сек', '15–120', 15)}
      {num('entry_fee', 'Взнос, монет')}
      {num('prize_coins', 'Гарантия клуба, монет', 'Добавляется к взносам')}
      {num('rake_percent', 'Комиссия, %', 'Удерживается из взносов, 0–50')}
      {num('reward_dice', 'Кости чемпиону')}
      <Field label="Цвет"><div className="flex gap-2"><input type="color" className="h-10 w-12 rounded-lg border border-[#C5D4EB]" value={form.accent_color} onChange={set('accent_color')} disabled={!!closed} /><input className={input} value={form.accent_color} onChange={set('accent_color')} disabled={!!closed} /></div></Field>
      <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold"><input type="checkbox" checked={!!form.is_featured} onChange={set('is_featured')} disabled={!!closed} /> Показывать в лобби</label>
    </div>
    <div className="rounded-xl border border-slate-200 p-4">
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} disabled={isLocked('prize_scheme') || !!closed} /> Своя схема призов {isLocked('prize_scheme') && <Lock size={12} />}</label>
      <p className="mt-1 text-xs text-slate-500">Без своей схемы фонд делится по стандартной таблице в зависимости от числа игроков. Доля указывается на одного игрока группы; сумма с учётом числа мест — 100%.</p>
      {custom && <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">{([['1', '1 место'], ['2', '2 место'], ['3', '3–4 (каждому)'], ['5', '5–8 (каждому)'], ['9', '9–16 (каждому)']] as const).map(([k, label]) =>
        <Field key={k} label={`${label}, %`}><input type="number" step="0.25" min={0} className={input} value={scheme[k] ?? ''} disabled={isLocked('prize_scheme') || !!closed} onChange={(e) => setScheme((s) => ({ ...s, [k]: e.target.value }))} /></Field>)}
        <div className={`col-span-2 self-center text-sm font-semibold sm:col-span-5 ${Math.abs(schemeTotal - 100) < 0.01 ? 'text-emerald-700' : 'text-red-600'}`}>Сумма: {schemeTotal.toLocaleString('ru-RU')}%</div></div>}
    </div>
    <SpecialPrizesEditor api={api} rows={(form.special_prizes || []) as SpecialPrize[]} region={form.prize_region || ''} entryFee={Number(form.entry_fee || 0)}
      disabled={isLocked('special_prizes') || !!closed} onChange={(rows, region) => setForm((f) => ({ ...f, special_prizes: rows, prize_region: region }))} />
    {!closed && <div className="flex flex-wrap gap-2">
      <button disabled={saving} className={btnMain}>{saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} {data ? 'Сохранить' : 'Сохранить черновик'}</button>
      {!data && <button type="button" disabled={saving} onClick={() => void save(true)} className={btnLine}><Send size={15} /> Создать и опубликовать</button>}
    </div>}
  </form>;
}

/* ───────────── Шаблоны ───────────── */

const EMPTY_TEMPLATE: Row = {
  template_id: 0, format: 'sitgo', title: '', description: '', max_players: 4, min_players: 4, entry_fee: 100, prize_coins: 0, reward_dice: 0,
  rake_percent: 10, match_rounds: 6, final_best_of: 1, turn_seconds: 45, checkin_minutes: 15, min_rating: 0, accent_color: '#3CE0A0',
  is_featured: false, schedule_days: [1, 2, 3, 4, 5, 6, 7], schedule_time: '21:00', publish_hours: 24, special_prizes: [], prize_region: '',
};

function Templates({ api, rows, busy, run }: { api: AdminApi; rows: Row[]; busy: boolean; run: (p: Row, c?: string) => Promise<Row | null> }) {
  const [edit, setEdit] = useState<Row | null>(null);
  if (edit) return <TemplateForm api={api} value={edit} busy={busy} onCancel={() => setEdit(null)} onSave={async (v) => { const r = await run({ action: 'template_save', ...v, special_prizes: prizesPayload(v.special_prizes || []) }); if (r) setEdit(null); }} />;
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <button onClick={() => setEdit({ ...EMPTY_TEMPLATE })} className={btnMain}><Plus size={15} /> Быстрый турнир</button>
      <button onClick={() => setEdit({ ...EMPTY_TEMPLATE, format: 'cup', max_players: 32, min_players: 4, entry_fee: 250, prize_coins: 10000, match_rounds: 12, accent_color: '#7FB2FF', is_featured: true })} className={btnLine}><CalendarClock size={15} /> Кубок по расписанию</button>
    </div>
    <p className="text-sm text-slate-500">Быстрый турнир открыт всегда: как только наберутся все места, он стартует, а следующий открывается сам. Кубок по расписанию публикуется заранее в выбранные дни.</p>
    {!rows.length ? <div className={`${box} p-10 text-center text-slate-500`}>Шаблонов пока нет</div> : <div className={`${box} divide-y divide-slate-100`}>{rows.map((tpl) => <div key={tpl.id} className="flex flex-wrap items-center gap-3 p-4">
      <span className="grid h-10 w-10 place-items-center rounded-xl text-white" style={{ background: tpl.accent_color }}>{tpl.format === 'sitgo' ? <Play size={17} /> : <CalendarClock size={17} />}</span>
      <div className="min-w-0 flex-1 basis-56"><div className="flex flex-wrap items-center gap-2 font-bold">{tpl.title}<span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tpl.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{tpl.is_active ? 'Включён' : 'Выключен'}</span></div>
        <div className="text-xs text-slate-500">{tpl.format === 'sitgo' ? `Быстрый · ${tpl.max_players} игроков` : `Кубок · ${tpl.schedule_days.map((d: number) => DAYS[d - 1]).join(', ')} в ${tpl.schedule_time} · публикация за ${tpl.publish_hours} ч`} · взнос {n(tpl.entry_fee)}{tpl.prize_coins ? ` · гарантия ${n(tpl.prize_coins)}` : ''} · турниров: {tpl.used}</div>
        {tpl.special_label && <div className="text-xs font-semibold text-[#B7791F]">🎁 {tpl.special_label}{tpl.prize_region ? ` · ${REGIONS[tpl.prize_region] || ''}` : ''}</div>}</div>
      <button disabled={busy} onClick={() => setEdit({ ...tpl, template_id: tpl.id })} className={btnLine}><Settings2 size={14} /> Изменить</button>
      <button disabled={busy} onClick={() => void run({ action: 'template_toggle', template_id: tpl.id })} className={btnLine}><Power size={14} /> {tpl.is_active ? 'Выключить' : 'Включить'}</button>
      {!tpl.used && <button disabled={busy} onClick={() => void run({ action: 'template_delete', template_id: tpl.id }, `Удалить шаблон «${tpl.title}»?`)} className={btnDanger} aria-label="Удалить"><Trash2 size={14} /></button>}
    </div>)}</div>}
  </div>;
}

function TemplateForm({ api, value, busy, onCancel, onSave }: { api: AdminApi; value: Row; busy: boolean; onCancel: () => void; onSave: (v: Row) => void }) {
  const [f, setF] = useState<Row>(value);
  const sitgo = f.format === 'sitgo';
  const set = (k: string) => (e: { target: { value: string; type?: string; checked?: boolean } }) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const toggleDay = (d: number) => setF((s) => ({ ...s, schedule_days: s.schedule_days.includes(d) ? s.schedule_days.filter((x: number) => x !== d) : [...s.schedule_days, d].sort() }));
  const num = (k: string, label: string, hint?: string) => <Field label={label} hint={hint}><input type="number" min={0} className={input} value={f[k] ?? ''} onChange={set(k)} /></Field>;
  return <form className={`${box} space-y-5 p-5`} onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
    <div className="flex items-center gap-2 text-lg font-extrabold">{f.template_id ? 'Шаблон' : 'Новый шаблон'}: {sitgo ? 'быстрый турнир' : 'Кубок по расписанию'}</div>
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Название" wide><input className={input} value={f.title} onChange={set('title')} maxLength={100} required /></Field>
      <Field label="Описание" wide><input className={input} value={f.description} onChange={set('description')} maxLength={255} /></Field>
      {sitgo ? <Field label="Игроков"><select className={input} value={f.max_players} onChange={set('max_players')}><option value={4}>4</option><option value={8}>8</option><option value={16}>16</option></select></Field>
        : <>{num('min_players', 'Минимум игроков')}{num('max_players', 'Максимум игроков', 'до 64')}{num('checkin_minutes', 'Отметка за, минут')}</>}
      <Field label="Длина матча"><select className={input} value={f.match_rounds} onChange={set('match_rounds')}><option value={6}>6 раундов</option><option value={12}>12 раундов</option></select></Field>
      <Field label="Финал"><select className={input} value={f.final_best_of} onChange={set('final_best_of')}><option value={1}>Одна партия</option><option value={3}>До 2 побед</option></select></Field>
      {num('turn_seconds', 'Время на ход, сек', '15–120')}
      {num('entry_fee', 'Взнос')}{num('prize_coins', 'Гарантия клуба')}{num('rake_percent', 'Комиссия, %')}{num('reward_dice', 'Кости чемпиону')}{num('min_rating', 'Порог рейтинга')}
      <Field label="Цвет"><div className="flex gap-2"><input type="color" className="h-10 w-12 rounded-lg border border-[#C5D4EB]" value={f.accent_color} onChange={set('accent_color')} /><input className={input} value={f.accent_color} onChange={set('accent_color')} /></div></Field>
      {!sitgo && <>
        <Field label="Дни недели" wide><div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => <button type="button" key={d} onClick={() => toggleDay(i + 1)} className={`h-9 w-11 rounded-lg text-sm font-semibold ${f.schedule_days.includes(i + 1) ? 'bg-[#6BA5D7] text-white' : 'border border-[#C5D4EB] text-slate-500'}`}>{d}</button>)}</div></Field>
        <Field label="Время старта (МСК)"><input type="time" className={input} value={f.schedule_time} onChange={set('schedule_time')} /></Field>
        {num('publish_hours', 'Публиковать за, часов', 'Когда Кубок появится в списке')}
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-semibold"><input type="checkbox" checked={!!f.is_featured} onChange={set('is_featured')} /> Показывать в лобби</label>
      </>}
    </div>
    <SpecialPrizesEditor api={api} rows={(f.special_prizes || []) as SpecialPrize[]} region={f.prize_region || ''} entryFee={Number(f.entry_fee || 0)}
      onChange={(rows, region) => setF((s) => ({ ...s, special_prizes: rows, prize_region: region }))} />
    {(f.special_prizes || []).some((r: Row) => r.kind === 'item') && <p className="-mt-2 text-xs text-slate-500">Каждый турнир по шаблону разыграет свою вещь — проверьте, что их хватит на все дни расписания.</p>}
    <div className="flex flex-wrap gap-2"><button disabled={busy} className={btnMain}><Check size={15} /> Сохранить</button><button type="button" onClick={onCancel} className={btnLine}>Отмена</button></div>
  </form>;
}

function TournamentSettings({ settings, serverTime, busy, run }: { settings: Row; serverTime?: string; busy: boolean; run: (p: Row) => Promise<Row | null> }) {
  const [f, setF] = useState<Row>(settings);
  const lastTick = settings.last_tick ? new Date(Number(settings.last_tick) * 1000) : null;
  const cronAge = settings.last_cron && serverTime ? (new Date(serverTime).getTime() - new Date(settings.last_cron).getTime()) / 60000 : null;
  const field = (k: string, label: string, hint: string) => <Field label={label} hint={hint}><input type="number" className={input} value={f[k] ?? ''} onChange={(e) => setF((s) => ({ ...s, [k]: e.target.value }))} /></Field>;
  return <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
    <form className={`${box} space-y-4 p-5`} onSubmit={(e) => { e.preventDefault(); void run({ action: 'settings_save', ...f }); }}>
      <h3 className="font-bold">Правила для всех турниров</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {field('tournament_ready_seconds', 'Время на сбор к матчу, сек', 'Кто не пришёл — поражение неявкой. 60–600')}
        <span />
        {field('tournament_bonus_1', 'Рейтинг за 1 место', '')}{field('tournament_bonus_2', 'Рейтинг за 2 место', '')}
        {field('tournament_bonus_3', 'Рейтинг за 3–4 место', '')}{field('tournament_bonus_5', 'Рейтинг за 5–8 место', '')}
        {field('sitgo_prize_daily_limit', 'Быстрых турниров с призами клуба в день', 'На одного игрока. Защита от сбора призов вторыми аккаунтами')}
        {field('sitgo_rated_daily_limit', 'Быстрых турниров с рейтингом за место в день', 'Дальше места рейтинг не дают. 0 — никогда')}
      </div>
      <button disabled={busy} className={btnMain}><Check size={15} /> Сохранить</button>
    </form>
    <div className={`${box} space-y-2 p-5 text-sm`}>
      <h3 className="font-bold">Планировщик</h3>
      <p className="text-slate-500">Турниры двигаются сами, пока на сайте кто-то есть. Чтобы старт, неявки и повторы срабатывали и ночью, раз в минуту их двигает сервис poker-cron (он есть в docker-compose).</p>
      <div>Последний шаг движка: <b>{lastTick ? lastTick.toLocaleTimeString('ru-RU', { timeZone: 'Europe/Moscow' }) : '—'}</b></div>
      <div className={cronAge !== null && cronAge < 5 ? 'text-emerald-700' : 'text-amber-700'}>Cron: <b>{settings.last_cron ? `${when(settings.last_cron)}${cronAge !== null && cronAge >= 5 ? ' — давно не запускался' : ''}` : 'ни разу не запускался'}</b></div>
    </div>
  </div>;
}
