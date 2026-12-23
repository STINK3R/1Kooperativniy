import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Ban, CalendarClock, Check, CircleAlert, ExternalLink, Gavel, Loader2, Lock, Play, Plus,
  RefreshCw, RotateCcw, Send, Settings2, Trash2, TriangleAlert, Trophy, UserMinus,
} from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Alert, Empty, Loading, Pill, Tabs, Toggle } from './ui';
import { btnDanger, btnLine, btnMain, card as box, iconBtn, input, num as n, type Tone } from './uiStyles';
import { Deliveries, SpecialPrizesEditor } from './PokerPrizes';
import { REGIONS, prizesPayload, type SpecialPrize } from './pokerPrizeData';

/* Турниры покера. Вся логика (деньги, сетка, судейство) — на стороне игры:
 * бэкенд передаёт запросы ей по подписанному мосту, здесь только интерфейс. */

const GAME = `${import.meta.env.BASE_URL}poker`;
const when = (iso?: string | null) => iso ? new Date(iso).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
const STATUS_TONE: Record<string, Tone> = { draft: 'mute', announced: 'violet', registration: 'ok', checkin: 'warn', running: 'bad', finished: 'info', cancelled: 'mute' };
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

function Badge({ status, label }: { status: string; label: string }) {
  return <Pill tone={STATUS_TONE[status] || 'mute'}>{label}</Pill>;
}

function Field({ label, hint, locked, children, wide }: { label: string; hint?: string; locked?: boolean; children: ReactNode; wide?: boolean }) {
  return <label className={`block min-w-0 ${wide ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
    <span className="mb-1.5 flex items-center gap-1 text-[13px] font-semibold text-slate-600">{label}{locked && <Lock size={12} aria-label="Заблокировано" />}</span>
    {children}
    {hint && <span className="mt-1 block text-xs leading-snug text-slate-500">{hint}</span>}
  </label>;
}

/** Часть длинной формы: заголовок и сетка полей. */
function Part({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return <section className={`${box} p-4 sm:p-5`}><h3 className="font-extrabold">{title}</h3>{text && <p className="mt-0.5 text-sm leading-snug text-slate-500">{text}</p>}
    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div></section>;
}

function ColorField({ value, disabled, onChange }: { value: string; disabled?: boolean; onChange: (e: { target: { value: string } }) => void }) {
  return <Field label="Цвет"><span className="flex gap-2"><input type="color" aria-label="Выбрать цвет" className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-[#C5D4EB] bg-white p-1" value={value} onChange={onChange} disabled={disabled} />
    <input aria-label="Код цвета" className={input} value={value} maxLength={7} onChange={onChange} disabled={disabled} /></span></Field>;
}

type Props = { api: AdminApi };

export default function PokerTournaments({ api }: Props) {
  const [list, setList] = useState<Row | null>(null);
  const [view, setView] = useState<'active' | 'archive' | 'templates' | 'delivery' | 'settings'>('active');
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [allAlerts, setAllAlerts] = useState(false);
  const { confirm, toast } = useDialogs();

  const load = useCallback(() => api('/api/admin/poker/tournaments').then(
    (d: Row) => { setList(d); setError(''); }, (e: Error) => setError(e.message)), [api]);
  useEffect(() => { void load(); }, [load]);

  const run = useCallback(async (payload: Row, confirmText?: string) => {
    if (confirmText && !await confirm({ title: confirmText, ok: 'Удалить', danger: true })) return null;
    setBusy(true);
    try {
      const result = await api('/api/admin/poker/tournaments/action', { method: 'POST', body: JSON.stringify(payload) });
      toast(result.message || 'Готово');
      await load();
      return result;
    } catch (e) { toast((e as Error).message, 'bad'); return null; }
    finally { setBusy(false); }
  }, [api, load, confirm, toast]);

  if (openId !== null || creating) {
    return <TournamentDetail api={api} id={openId} onBack={() => { setOpenId(null); setCreating(false); void load(); }} onCreated={(id) => { setCreating(false); setOpenId(id); }} />;
  }

  const attention: Row[] = list?.attention || [];
  return <section className="space-y-4">
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="min-w-0 flex-1"><Tabs label="Что показать" value={view} onChange={setView} items={[
        { id: 'active', label: 'Активные', count: list?.active?.length }, { id: 'archive', label: 'Архив', count: list?.archive?.length }, { id: 'templates', label: 'Шаблоны', count: list?.templates?.length },
        { id: 'delivery', label: 'Доставка призов', count: Number(list?.claims_open || 0) }, { id: 'settings', label: 'Правила' }]} /></div>
      <div className={view === 'active' || view === 'archive' ? 'flex gap-2' : 'hidden gap-2 lg:flex'}>
        {(view === 'active' || view === 'archive') && <button type="button" onClick={() => setCreating(true)} className={`${btnMain} flex-1 lg:flex-none`}><Plus size={16} /> Новый Кубок</button>}
        <button type="button" onClick={() => { void load(); setRefresh((r) => r + 1); }} className={`${iconBtn} border border-[#C5D4EB] bg-white`} aria-label="Обновить"><RefreshCw size={16} /></button></div>
    </div>
    {error && <Alert onClose={() => setError('')}>{error}</Alert>}
    {!list ? !error && <Loading /> : <>
      {view === 'active' && attention.length > 0 && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <div className="mb-2 flex items-center gap-2 font-bold text-amber-900"><TriangleAlert size={17} /> Требует внимания · {attention.length}</div>
        <div className="grid gap-2 md:grid-cols-2">{(allAlerts ? attention : attention.slice(0, 4)).map((a, i) => <button key={i} type="button" disabled={!a.tournament_id} onClick={() => a.claim_id ? setView('delivery') : a.tournament_id && setOpenId(Number(a.tournament_id))} className="min-h-14 rounded-xl bg-white/70 p-3 text-left text-sm transition hover:bg-white disabled:cursor-default">
          <div className="font-semibold text-amber-950">{a.title}</div><div className="text-xs text-amber-900/80">{a.text}</div></button>)}</div>
        {attention.length > 4 && <button type="button" onClick={() => setAllAlerts((v) => !v)} className="mt-2 min-h-10 w-full rounded-xl text-sm font-semibold text-amber-900 transition hover:bg-white/60">{allAlerts ? 'Свернуть' : `Показать все: ${attention.length}`}</button>}
      </div>}
      {(view === 'active' || view === 'archive') && <TournamentList rows={view === 'active' ? list.active : list.archive} onOpen={setOpenId} empty={view === 'active' ? 'Активных турниров нет. Создайте Кубок или включите шаблон.' : 'Архив пуст'} />}
      {view === 'templates' && <Templates api={api} rows={list.templates || []} busy={busy} run={run} />}
      {view === 'delivery' && <Deliveries api={api} refresh={refresh} onChanged={() => void load()} />}
      {view === 'settings' && <TournamentSettings settings={list.settings || {}} serverTime={list.server_time} busy={busy} run={run} />}
    </>}
  </section>;
}

function TournamentList({ rows, onOpen, empty }: { rows: Row[]; onOpen: (id: number) => void; empty: string }) {
  if (!rows?.length) return <div className={box}><Empty icon={<Trophy size={22} />} title={empty} /></div>;
  return <div className={`${box} divide-y divide-[#EEF3FA] overflow-hidden`}>{rows.map((t) => <button type="button" key={t.id} onClick={() => onOpen(Number(t.id))} className="flex w-full items-center gap-3 p-4 text-left hover:bg-[#F7FAFD]">
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: t.accent_color }}><Trophy size={19} /></span>
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2 font-bold">{t.title}<Badge status={t.status} label={t.status_label} />{t.template_id && <span className="text-[11px] font-semibold text-slate-500">по шаблону</span>}</span>
      <span className="block truncate text-xs text-slate-500">{t.format_label}{t.format === 'cup' ? ` · старт ${when(t.starts_at)}` : ''}{t.stage ? ` · ${t.stage}` : ''}{t.champion ? ` · чемпион ${t.champion}` : ''}{t.cancel_reason ? ` · ${t.cancel_reason}` : ''}</span>
      {t.special_label && <span className="mt-0.5 block truncate text-xs font-semibold text-[#B7791F]">🎁 {t.special_label}{t.prize_region ? ` · ${REGIONS[t.prize_region] || ''}` : ''}</span>}
    </span>
    <span className="shrink-0 text-right text-sm leading-tight"><b>{n(t.pool)}</b><span className="block text-[11px] text-slate-500">{t.taken} / {t.max_players} игроков{t.status === 'checkin' ? ` · отм. ${t.checked_in}` : ''}</span></span>
  </button>)}</div>;
}

/* ───────────── Карточка турнира ───────────── */

function TournamentDetail({ api, id, onBack, onCreated }: { api: AdminApi; id: number | null; onBack: () => void; onCreated: (id: number) => void }) {
  const [data, setData] = useState<Row | null>(null);
  const [tab, setTab] = useState<'bracket' | 'players' | 'report' | 'log' | 'edit'>(id ? 'bracket' : 'edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { confirm, prompt, toast } = useDialogs();

  const load = useCallback(() => (id ? api(`/api/admin/poker/tournaments/${id}`).then(
    (d: Row) => { setData(d); setError(''); }, (e: Error) => setError(e.message)) : Promise.resolve()), [api, id]);
  useEffect(() => { void load(); }, [load]);
  // Идущий турнир обновляется сам, чтобы сетка и столы были живыми
  useEffect(() => {
    if (!id || !data || !['running', 'checkin'].includes(data.tournament?.status)) return;
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 8000);
    return () => window.clearInterval(timer);
  }, [id, data, load]);

  const act = async (payload: Row, question?: { title: string; text?: string; ok?: string }) => {
    if (question && !await confirm(question)) return;
    setBusy(true);
    try {
      const result = await api('/api/admin/poker/tournaments/action', { method: 'POST', body: JSON.stringify({ id, ...payload }) });
      toast(result.message || 'Готово');
      await load();
    } catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };
  const withReason = async (payload: Row, title: string, text: string, ok: string, danger = true) => {
    const reason = await prompt({ title, text, ok, danger, input: { label: 'Причина', required: true, max: 200, long: true } });
    if (reason !== null) await act({ ...payload, reason: reason.trim() });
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
      {actions.publish && <button disabled={busy} onClick={() => void act({ action: 'publish' }, { title: 'Опубликовать турнир?', text: 'Игроки увидят его в списке и смогут записаться.', ok: 'Опубликовать' })} className={btnMain}><Send size={15} /> Опубликовать</button>}
      {actions.start_now && <button disabled={busy || !actions.start_now.allowed} title={actions.start_now.allowed ? '' : `Отметились ${actions.start_now.checked}, нужно ${actions.start_now.min}`} onClick={() => void act({ action: 'start_now' }, { title: 'Начать сейчас?', text: `Отметились: ${actions.start_now.checked}. Остальные выбывают, их взносы вернутся.`, ok: 'Начать' })} className={btnMain}><Play size={15} /> Начать сейчас ({actions.start_now.checked}/{actions.start_now.min})</button>}
      {actions.cancel && <button disabled={busy} onClick={() => void withReason({ action: 'cancel' }, 'Отменить турнир?', 'Взносы вернутся игрокам, причину получат все участники.', 'Отменить турнир')} className={btnDanger}><Ban size={15} /> Отменить с возвратом</button>}
    </div>}
    {error && <Alert onClose={() => setError('')}>{error}</Alert>}
    {id && !data ? !error && <Loading /> : <>
      {id && <Tabs label="Раздел турнира" value={tab} onChange={setTab} items={[
        { id: 'bracket', label: 'Сетка' }, { id: 'players', label: 'Участники', count: data?.entries?.length || 0 }, { id: 'report', label: 'Отчёт' }, { id: 'log', label: 'Журнал' }, { id: 'edit', label: 'Настройки' }]} />}
      {tab === 'bracket' && data && <Bracket data={data} busy={busy} judge={!!actions.judge}
        onAward={(m, winner) => void withReason({ action: 'award', match_id: m.id, winner_id: winner.id }, `Присудить победу: ${winner.name}?`, 'Причина попадёт в журнал и придёт проигравшему.', 'Присудить')}
        onReplay={(m) => void withReason({ action: 'replay', match_id: m.id }, 'Переиграть матч?', 'Стол закроется, игрокам придёт новое приглашение.', 'Переиграть', false)} />}
      {tab === 'players' && data && <Entries rows={data.entries} busy={busy} judge={!!actions.judge} kick={!!actions.kick}
        onDisqualify={(e) => void withReason({ action: 'disqualify', user_id: e.user_id }, `Дисквалифицировать ${e.name}?`, 'Игрок выбывает без приза.', 'Дисквалифицировать')}
        onKick={(e) => void withReason({ action: 'kick', user_id: e.user_id }, `Снять ${e.name} с турнира?`, 'Взнос вернётся игроку.', 'Снять')} />}
      {tab === 'report' && data && <Report report={data.report} />}
      {tab === 'log' && data && <Log rows={data.log} />}
      {tab === 'edit' && <TournamentForm key={data?.tournament?.id ?? 'new'} api={api} data={data} onSaved={(newId, message) => { toast(message); if (!id) onCreated(newId); else void load(); }} onError={(m) => toast(m, 'bad')} />}
    </>}
  </section>;
}

function Bracket({ data, busy, judge, onAward, onReplay }: { data: Row; busy: boolean; judge: boolean; onAward: (m: Row, p: Row) => void; onReplay: (m: Row) => void }) {
  const rounds: Row[] = data.rounds || [];
  if (!rounds.length) return <div className={box}><Empty icon={<Trophy size={22} />} title="Сетка появится в момент старта" text={`Записано ${data.tournament.taken} из ${data.tournament.max_players}.`} /></div>;
  return <div className="grid gap-4 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(240px, 1fr))` }}>
    {rounds.map((r) => <div key={r.name} className="flex flex-col gap-3">
      <div className="text-center text-xs font-bold uppercase tracking-wide text-slate-500">{r.name}</div>
      <div className="flex flex-1 flex-col justify-around gap-3">{r.matches.map((m: Row) => {
        const live = m.status === 'ready' || m.status === 'playing';
        return <article key={m.id} className={`${box} overflow-hidden ${m.stuck ? 'ring-2 ring-amber-300' : ''} ${live ? 'border-red-200' : ''}`}>
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
            <span>Матч {m.id}{m.best_of === 3 ? ` · до 2 побед (${m.wins1}:${m.wins2})` : ''}</span>
            <span className={live ? 'font-bold text-red-600' : ''}>{m.status === 'playing' ? `идёт · раунд ${m.room_round}/${m.room_rounds}` : m.status === 'ready' ? `сбор до ${when(m.ready_deadline).split(', ').pop()}` : m.status === 'pending' ? 'ждёт' : (m.reason_label || 'сыгран')}</span>
          </div>
          {[m.p1, m.p2].map((p: Row | null, i: number) => <div key={i} className={`flex items-center gap-2 px-3 py-2 text-sm ${p && m.winner_id === p.id ? 'bg-emerald-50 font-bold' : ''} ${p && m.status === 'finished' && m.winner_id !== p.id ? 'text-slate-500' : ''}`}>
            <span className="w-5 text-center text-xs text-slate-500">{p?.seed ?? ''}</span>
            <span className="min-w-0 flex-1 truncate">{p?.name || <span className="text-slate-300">—</span>}</span>
            {(i === 0 ? m.score1 : m.score2) !== null && <b className="tabular-nums">{i === 0 ? m.score1 : m.score2}</b>}
            {judge && live && p && m.p1 && m.p2 && <button disabled={busy} onClick={() => onAward(m, p)} title="Присудить победу" aria-label={`Присудить победу: ${p.name}`} className="-my-1 grid h-9 w-9 place-items-center rounded-lg text-[#42688B] hover:bg-[#EDF3FA]"><Gavel size={16} /></button>}
          </div>)}
          {(m.room_id || (judge && live)) && <div className="flex items-center gap-2 border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500">
            {m.room_id && <span>стол {m.room_id}{m.room_status ? ` · ${m.room_status === 'playing' ? 'идёт' : m.room_status === 'waiting' ? 'ожидание' : 'закрыт'}` : ''}</span>}
            <span className="flex-1" />
            {judge && live && <button disabled={busy} onClick={() => onReplay(m)} className="-my-1 inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#42688B] hover:underline"><RotateCcw size={13} /> Переиграть</button>}
          </div>}
        </article>;
      })}</div>
    </div>)}
  </div>;
}

function Entries({ rows, busy, judge, kick, onDisqualify, onKick }: { rows: Row[]; busy: boolean; judge: boolean; kick: boolean; onDisqualify: (e: Row) => void; onKick: (e: Row) => void }) {
  if (!rows?.length) return <div className={box}><Empty icon={<Trophy size={22} />} title="Пока никто не записался" /></div>;
  return <ul className={`${box} divide-y divide-[#EEF3FA]`}>{rows.map((e) => <li key={e.user_id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-sm font-bold tabular-nums text-[#3A6288]" title="Посев">{e.seed ?? '·'}</span>
    <div className="min-w-0 flex-1 basis-40"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="truncate">{e.name}</b><span className="text-xs text-slate-500">рейтинг {n(e.rating)}</span>{e.banned && <Pill tone="bad">бан</Pill>}</div>
      <div className="mt-0.5 text-[13px] text-slate-500">{ENTRY_LABEL[e.status] || e.status}{e.place_label ? ` · ${e.place_label}` : ''}{e.fee_paid ? ` · взнос ${n(e.fee_paid)}` : ''}{e.refund ? ` · возврат ${n(e.refund)}` : ''}</div></div>
    {(e.prize || e.prize_dice || e.prize_packs || e.prize_item) ? <div className="text-right text-sm leading-tight"><b className="tabular-nums">{[e.prize ? `${n(e.prize)} монет` : '', e.prize_dice ? `${e.prize_dice} костей` : '', e.prize_packs ? `паков: ${e.prize_packs}` : ''].filter(Boolean).join(' · ')}</b>
      {e.prize_item && <span className="block text-xs font-semibold text-[#9A6412]">{e.prize_item}</span>}</div> : null}
    {judge && e.status === 'playing' && <button type="button" disabled={busy} onClick={() => onDisqualify(e)} className={btnDanger}><Ban size={14} /> Дисквалифицировать</button>}
    {kick && ['registered', 'checked_in'].includes(e.status) && <button type="button" disabled={busy} onClick={() => onKick(e)} className={btnDanger}><UserMinus size={14} /> Снять</button>}
  </li>)}</ul>;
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
      {r.places?.length ? r.places.map((p: Row) => <div key={p.place} className="flex items-center justify-between py-1.5"><span>{p.label}{p.players > 1 ? <span className="text-xs text-slate-500"> · {p.players} игр.</span> : null}</span><b className="tabular-nums">{n(p.total)}</b></div>) : <p className="text-sm text-slate-500">Мест пока нет.</p>}
      <div className="mt-3 border-t border-slate-100 pt-2 text-sm text-slate-500">Призовой фонд: <b className="text-slate-700">{n(r.pool)}</b>{r.dice ? <> · кости победителю: <b className="text-slate-700">{n(r.dice)}</b></> : null}</div>
    </div>
  </div>;
}

function Log({ rows }: { rows: Row[] }) {
  if (!rows?.length) return <div className={box}><Empty title="Журнал пуст" /></div>;
  return <div className={`${box} divide-y divide-[#EEF3FA]`}>{rows.map((l) => <div key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-sm">
    <span className="w-28 shrink-0 text-xs text-slate-500">{when(l.at)}</span>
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

  const flag = (k: string) => (value: boolean) => setForm((f) => ({ ...f, [k]: value }));
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
    {locked.length > 1 && !closed && <Alert tone="info">{data?.tournament?.status === 'running' || data?.tournament?.status === 'checkin' ? 'Турнир уже стартовал: менять можно только название, описание, цвет и показ в лобби.' : 'Есть записавшиеся: взнос, комиссия, порог рейтинга и особые призы заблокированы.'}</Alert>}
    <Part title="О турнире">
      <Field label="Название" wide><input className={input} maxLength={100} value={form.title} onChange={set('title')} disabled={!!closed} required /></Field>
      <Field label="Описание" wide><input className={input} maxLength={255} value={form.description} onChange={set('description')} disabled={!!closed} placeholder="Коротко: для кого и что на кону" /></Field>
      <ColorField value={form.accent_color} onChange={set('accent_color')} disabled={!!closed} />
      <div className="sm:self-end lg:col-span-2"><Toggle label="Показывать в лобби" checked={!!form.is_featured} onChange={flag('is_featured')} disabled={!!closed} /></div>
    </Part>
    <Part title="Когда" text="Время московское.">
      <Field label="Старт" locked={isLocked('starts_at')}><input type="datetime-local" className={input} value={form.starts_at || ''} onChange={set('starts_at')} disabled={isLocked('starts_at') || !!closed} required /></Field>
      <Field label="Запись открывается" hint="Пусто: сразу после публикации" locked={isLocked('registration_opens_at')}><input type="datetime-local" className={input} value={form.registration_opens_at || ''} onChange={set('registration_opens_at')} disabled={isLocked('registration_opens_at') || !!closed} /></Field>
      {num('checkin_minutes', 'Отметка перед стартом, минут', 'От 5 до 60. Кто не отметился, не играет', 5)}
    </Part>
    <Part title="Игроки и матчи">
      {num('min_players', 'Минимум игроков', 'Наберётся меньше: отмена с возвратом', 2)}
      {num('max_players', 'Максимум игроков', 'До 64', 2)}
      {num('min_rating', 'Порог рейтинга', '0: пускаем всех')}
      <Field label="Длина матча" locked={isLocked('match_rounds')}><select className={input} value={form.match_rounds} onChange={set('match_rounds')} disabled={isLocked('match_rounds') || !!closed}><option value={12}>12 раундов</option><option value={6}>6 раундов (только школа)</option></select></Field>
      <Field label="Финал" locked={isLocked('final_best_of')}><select className={input} value={form.final_best_of} onChange={set('final_best_of')} disabled={isLocked('final_best_of') || !!closed}><option value={1}>Одна партия</option><option value={3}>До 2 побед</option></select></Field>
      {num('turn_seconds', 'Время на ход, секунд', 'От 15 до 120', 15)}
    </Part>
    <Part title="Взнос и призовой фонд" text="Фонд = взносы игроков без комиссии + гарантия клуба.">
      {num('entry_fee', 'Взнос, монет', '0: вход бесплатный')}
      {num('prize_coins', 'Гарантия клуба, монет', 'Добавляется к взносам')}
      {num('rake_percent', 'Комиссия, %', 'Удерживается из взносов, до 50')}
      {num('reward_dice', 'Кости чемпиону')}
      <div className="space-y-3 sm:col-span-2 lg:col-span-3">
        <Toggle label="Своя схема призов" hint="Без неё фонд делится по стандартной таблице, она зависит от числа игроков" checked={custom} onChange={setCustom} disabled={isLocked('prize_scheme') || !!closed} />
        {custom && <div className="rounded-xl bg-[#F7FAFD] p-4"><p className="mb-3 text-sm text-slate-500">Доля указывается на одного игрока. Вместе с учётом числа мест должно быть 100%.</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">{([['1', '1 место'], ['2', '2 место'], ['3', '3–4, каждому'], ['5', '5–8, каждому'], ['9', '9–16, каждому']] as const).map(([k, label]) =>
            <Field key={k} label={`${label}, %`}><input type="number" step="0.25" min={0} className={input} value={scheme[k] ?? ''} disabled={isLocked('prize_scheme') || !!closed} onChange={(e) => setScheme((s) => ({ ...s, [k]: e.target.value }))} /></Field>)}</div>
          <div className={`mt-3 text-sm font-semibold ${Math.abs(schemeTotal - 100) < 0.01 ? 'text-emerald-700' : 'text-red-700'}`}>Сумма: {schemeTotal.toLocaleString('ru-RU')}%</div></div>}
      </div>
    </Part>
    <SpecialPrizesEditor api={api} rows={(form.special_prizes || []) as SpecialPrize[]} region={form.prize_region || ''} entryFee={Number(form.entry_fee || 0)}
      disabled={isLocked('special_prizes') || !!closed} onChange={(rows, region) => setForm((f) => ({ ...f, special_prizes: rows, prize_region: region }))} />
    {!closed && <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex gap-2 rounded-2xl border border-[#D9E4F2] bg-white/95 p-2.5 shadow-lg sm:p-3 backdrop-blur lg:bottom-4">
      <button disabled={saving} className={`${btnMain} min-w-0 flex-1 px-2 sm:flex-none sm:px-4`}>{saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} {data ? 'Сохранить' : 'Черновик'}</button>
      {!data && <button type="button" disabled={saving} onClick={(e) => { if (e.currentTarget.form?.reportValidity()) void save(true); }} className={`${btnLine} min-w-0 flex-1 px-2 sm:flex-none sm:px-4`}><Send size={15} /> Опубликовать</button>}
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
    {!rows.length ? <div className={box}><Empty icon={<CalendarClock size={22} />} title="Шаблонов пока нет" /></div> : <div className={`${box} divide-y divide-[#EEF3FA]`}>{rows.map((tpl) => <div key={tpl.id} className="flex flex-wrap items-center gap-3 p-4">
      <span className="grid h-10 w-10 place-items-center rounded-xl text-white" style={{ background: tpl.accent_color }}>{tpl.format === 'sitgo' ? <Play size={17} /> : <CalendarClock size={17} />}</span>
      <div className="min-w-0 flex-1 basis-56"><div className="flex flex-wrap items-center gap-2 font-bold">{tpl.title}{!tpl.is_active && <Pill>Выключен</Pill>}</div>
        <div className="text-xs text-slate-500">{tpl.format === 'sitgo' ? `Быстрый · ${tpl.max_players} игроков` : `Кубок · ${tpl.schedule_days.map((d: number) => DAYS[d - 1]).join(', ')} в ${tpl.schedule_time} · публикация за ${tpl.publish_hours} ч`} · взнос {n(tpl.entry_fee)}{tpl.prize_coins ? ` · гарантия ${n(tpl.prize_coins)}` : ''} · турниров: {tpl.used}</div>
        {tpl.special_label && <div className="text-xs font-semibold text-[#B7791F]">🎁 {tpl.special_label}{tpl.prize_region ? ` · ${REGIONS[tpl.prize_region] || ''}` : ''}</div>}</div>
      <button disabled={busy} onClick={() => setEdit({ ...tpl, template_id: tpl.id })} className={btnLine}><Settings2 size={14} /> Изменить</button>
      <button disabled={busy} onClick={() => void run({ action: 'template_toggle', template_id: tpl.id })} className={btnLine}><Play size={14} /> {tpl.is_active ? 'Выключить' : 'Включить'}</button>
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
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
    <h2 className="text-lg font-extrabold">{f.template_id ? 'Шаблон' : 'Новый шаблон'}: {sitgo ? 'быстрый турнир' : 'Кубок по расписанию'}</h2>
    <Part title="О турнире">
      <Field label="Название" wide><input className={input} value={f.title} onChange={set('title')} maxLength={100} required /></Field>
      <Field label="Описание" wide><input className={input} value={f.description} onChange={set('description')} maxLength={255} /></Field>
      <ColorField value={f.accent_color} onChange={set('accent_color')} />
      {!sitgo && <div className="sm:self-end lg:col-span-2"><Toggle label="Показывать в лобби" checked={!!f.is_featured} onChange={(v) => setF((s) => ({ ...s, is_featured: v }))} /></div>}
    </Part>
    {!sitgo && <Part title="Расписание" text="Время московское.">
      <div className="sm:col-span-2 lg:col-span-3"><span className="mb-1.5 block text-[13px] font-semibold text-slate-600">Дни недели</span><div className="flex flex-wrap gap-1.5">{DAYS.map((d, i) => <button type="button" key={d} aria-pressed={f.schedule_days.includes(i + 1)} onClick={() => toggleDay(i + 1)} className={`h-11 w-11 rounded-xl text-sm font-semibold transition ${f.schedule_days.includes(i + 1) ? 'bg-[#3D6E9C] text-white' : 'border border-[#C5D4EB] bg-white text-slate-500'}`}>{d}</button>)}</div></div>
      <Field label="Старт"><input type="time" className={input} value={f.schedule_time} onChange={set('schedule_time')} /></Field>
      {num('publish_hours', 'Публиковать за, часов', 'Когда Кубок появится в списке')}
      {num('checkin_minutes', 'Отметка перед стартом, минут', 'От 5 до 60')}
    </Part>}
    <Part title="Игроки и матчи">
      {sitgo ? <Field label="Игроков"><select className={input} value={f.max_players} onChange={set('max_players')}><option value={4}>4</option><option value={8}>8</option><option value={16}>16</option></select></Field>
        : <>{num('min_players', 'Минимум игроков')}{num('max_players', 'Максимум игроков', 'До 64')}</>}
      {num('min_rating', 'Порог рейтинга', '0: пускаем всех')}
      <Field label="Длина матча"><select className={input} value={f.match_rounds} onChange={set('match_rounds')}><option value={6}>6 раундов</option><option value={12}>12 раундов</option></select></Field>
      <Field label="Финал"><select className={input} value={f.final_best_of} onChange={set('final_best_of')}><option value={1}>Одна партия</option><option value={3}>До 2 побед</option></select></Field>
      {num('turn_seconds', 'Время на ход, секунд', 'От 15 до 120')}
    </Part>
    <Part title="Взнос и призовой фонд" text="Фонд = взносы игроков без комиссии + гарантия клуба.">
      {num('entry_fee', 'Взнос, монет')}{num('prize_coins', 'Гарантия клуба, монет')}{num('rake_percent', 'Комиссия, %')}{num('reward_dice', 'Кости чемпиону')}
    </Part>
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
      <h3 className="font-extrabold">Правила для всех турниров</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {field('tournament_ready_seconds', 'Время на сбор к матчу, сек', 'Кто не пришёл — поражение неявкой. 60–600')}
        <span className="hidden sm:block" />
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
