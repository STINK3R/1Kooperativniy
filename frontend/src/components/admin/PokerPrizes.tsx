import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, Clock, Gift, ImagePlus, Layers, Loader2, MapPin, Package, Phone, Trash2, TriangleAlert, X } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { PLACES, PRIZE_DAYS, daysLabel, type SpecialPrize } from './pokerPrizeData';

/* Призы турниров кроме монет: вещи (с доставкой) и паки карт героев.
 * Редактор для формы турнира и шаблона + раздел «Доставка» для заявок победителей. */

const box = 'rounded-2xl border border-[#C5D4EB] bg-white';
const input = 'h-10 w-full rounded-xl border border-[#C5D4EB] bg-white px-3 text-sm outline-none focus:border-[#6BA5D7] disabled:bg-slate-50 disabled:text-slate-400';
const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const btnLine = `${btn} border border-[#C5D4EB] text-[#42688B] hover:bg-[#EDF3FA]`;
const btnMain = `${btn} bg-[#6BA5D7] text-white hover:bg-[#5894c7]`;


type EditorProps = {
  api: AdminApi;
  rows: SpecialPrize[];
  region: string;
  entryFee: number;
  disabled?: boolean;
  onChange: (rows: SpecialPrize[], region: string) => void;
};

/** Призы по местам: вещь с картинкой или N паков. Вещь требует регион вручения. */
export function SpecialPrizesEditor({ api, rows, region, entryFee, disabled, onChange }: EditorProps) {
  const [uploading, setUploading] = useState<number | null>(null);
  const [error, setError] = useState('');
  const files = useRef<Record<number, HTMLInputElement | null>>({});
  const hasItem = rows.some((r) => r.kind === 'item');
  const set = (i: number, patch: Partial<SpecialPrize>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)), region);
  const add = (kind: SpecialPrize['kind']) => {
    const taken = (list: SpecialPrize[]) => new Set(list.map((r) => r.place));
    const free = (used: Set<number>) => PLACES.map(([p]) => p).find((p) => !used.has(p));
    const place = free(taken(rows)) ?? free(taken(rows.filter((r) => r.kind === kind))) ?? 1;
    onChange([...rows, { place, kind, title: '', image: null, image_url: null, packs: kind === 'packs' ? 3 : 0, days: PRIZE_DAYS[kind] }], kind === 'item' && !region ? 'moscow' : region);
  };
  const remove = (i: number) => {
    const next = rows.filter((_, j) => j !== i);
    onChange(next, next.some((r) => r.kind === 'item') ? region : '');
  };
  const upload = (i: number, file: File) => {
    setError('');
    if (file.size > 3 * 1024 * 1024) { setError('Картинка больше 3 МБ.'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      setUploading(i);
      try {
        const result = await api('/api/admin/poker/tournaments/action', { method: 'POST', body: JSON.stringify({ action: 'prize_image', image: reader.result }) });
        set(i, { image: result.image, image_url: result.url });
      } catch (e) { setError((e as Error).message); }
      finally { setUploading(null); }
    };
    reader.readAsDataURL(file);
  };

  return <div className="space-y-3 rounded-xl border border-slate-200 p-4">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="flex items-center gap-2 text-sm font-bold"><Gift size={16} className="text-[#6BA5D7]" /> Особые призы</h3>
      <span className="text-xs text-slate-500">кроме монет: вещь или паки карт героев</span>
    </div>
    {rows.length === 0 && <p className="text-sm text-slate-500">Нет. Добавьте вещь (ящик мандаринов, парфюм) или паки карт — их получат игроки на выбранных местах.</p>}
    {rows.map((r, i) => <div key={i} className="relative grid gap-3 rounded-xl bg-[#F7FAFD] p-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_7.5rem_auto]">
      <label className="block min-w-0 pr-10 sm:pr-0"><span className="mb-1 block text-xs font-semibold text-slate-500">Место</span>
        <select className={input} value={r.place} disabled={disabled} onChange={(e) => set(i, { place: Number(e.target.value) })}>{PLACES.map(([p, l]) => <option key={p} value={p}>{l}</option>)}</select></label>
      {r.kind === 'item' ? <div className="flex min-w-0 gap-3">
        <button type="button" disabled={disabled || uploading === i} onClick={() => files.current[i]?.click()} aria-label="Загрузить картинку"
          className="relative grid h-[4.5rem] w-[4.5rem] shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-[#9FBCE0] bg-white text-[#6BA5D7] hover:bg-[#EDF3FA] disabled:opacity-60">
          {uploading === i ? <Loader2 size={18} className="animate-spin" /> : r.image_url ? <img src={r.image_url} alt="" className="h-full w-full object-cover" /> : <ImagePlus size={20} />}
        </button>
        <input ref={(el) => { files.current[i] = el; }} type="file" accept="image/webp,image/png,image/jpeg" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(i, f); e.target.value = ''; }} />
        <label className="block min-w-0 flex-1"><span className="mb-1 block text-xs font-semibold text-slate-500">Вещь</span>
          <input className={input} maxLength={120} value={r.title} disabled={disabled} placeholder="Ящик мандаринов" onChange={(e) => set(i, { title: e.target.value })} />
          <span className="mt-1 block text-[11px] text-slate-400">{r.image ? 'Картинка загружена · нажмите, чтобы заменить' : 'Картинка: WEBP, PNG или JPG, от 160×160, до 3 МБ'}</span></label>
      </div> : <label className="block min-w-0"><span className="mb-1 block text-xs font-semibold text-slate-500">Паков карт героев</span>
        <input type="number" min={1} max={10} className={input} value={r.packs} disabled={disabled} onChange={(e) => set(i, { packs: Number(e.target.value) })} />
        <span className="mt-1 block text-[11px] text-slate-400">Придут в коллекцию сразу после места, вне недельной очереди</span></label>}
      <label className="block min-w-0"><span className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-500"><Clock size={12} /> Срок, дней</span>
        <input type="number" min={1} max={365} className={input} value={r.days || ''} placeholder={String(PRIZE_DAYS[r.kind])} disabled={disabled} onChange={(e) => set(i, { days: Number(e.target.value) })} />
        <span className="mt-1 block text-[11px] leading-snug text-slate-400">{r.kind === 'item' ? 'чтобы указать адрес' : 'чтобы открыть паки'}, потом сгорит</span></label>
      <button type="button" disabled={disabled} onClick={() => remove(i)} className="absolute right-2 top-2 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 sm:static sm:mt-5 sm:self-start" aria-label="Убрать приз"><Trash2 size={16} /></button>
    </div>)}
    {!disabled && <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => add('item')} className={btnLine}><Package size={15} /> Вещь</button>
      <button type="button" onClick={() => add('packs')} className={btnLine}><Layers size={15} /> Паки карт</button>
    </div>}
    {hasItem && <div className="grid gap-2 sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] sm:items-start">
      <label className="block"><span className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-500"><MapPin size={12} /> Где вручают вещь</span>
        <select className={input} value={region} disabled={disabled} onChange={(e) => onChange(rows, e.target.value)}>
          <option value="moscow">Москва (локально)</option><option value="rubel">Россия и Беларусь (доставка)</option></select></label>
      <p className="text-xs text-slate-500 sm:pt-6">При записи игрок подтверждает, что сможет получить приз{region === 'moscow' ? ' в Москве' : ' в России или Беларуси'}. Победитель укажет адрес, заявка появится во вкладке «Доставка».</p>
    </div>}
    {hasItem && entryFee > 0 && <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900"><TriangleAlert size={15} className="mt-0.5 shrink-0" />
      Вход платный, а приз — вещь. Платное участие ради вещевого приза может попасть под правила об азартных играх и налоге на призы. Безопаснее бесплатный вход; при платном — уточните у юриста.</div>}
    {rows.length > 0 && <p className="flex items-start gap-1.5 text-xs text-slate-500"><Clock size={13} className="mt-0.5 shrink-0" />
      Срок считается с момента, когда игрок занял место. Его видно при записи на турнир, на странице турнира, в инвентаре игрока и в RefSale во вкладке «Бонусы». За 2 дня до конца придёт напоминание.</p>}
    {error && <div role="alert" className="flex items-center gap-2 text-sm text-red-700"><CircleAlert size={15} />{error}</div>}
  </div>;
}


/* ───────────── Доставка ───────────── */

const STATUS_TONE: Record<string, string> = {
  contacts: 'bg-amber-100 text-amber-800', ready: 'bg-emerald-100 text-emerald-800', sent: 'bg-sky-100 text-sky-800',
  delivered: 'bg-slate-100 text-slate-600', refused: 'bg-red-100 text-red-700', expired: 'bg-red-100 text-red-700',
};
const FILTERS: [string, string][] = [['', 'В работе'], ['ready', 'Адрес получен'], ['contacts', 'Ждём адрес'], ['sent', 'Отправлены'], ['delivered', 'Вручены'], ['expired', 'Срок истёк'], ['refused', 'Отказ']];
const when = (iso?: string | null) => iso ? new Date(iso).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

export function Deliveries({ api, refresh = 0, onChanged }: { api: AdminApi; refresh?: number; onChanged?: () => void }) {
  const [filter, setFilter] = useState('');
  const [data, setData] = useState<Row | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const load = useCallback(() => setReload((r) => r + 1), []);
  useEffect(() => {
    let live = true;
    api(`/api/admin/poker/tournaments/claims?status=${encodeURIComponent(filter)}`)
      .then((d: Row) => { if (live) { setData(d); setError(''); } })
      .catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [api, filter, reload, refresh]);
  const counts: Row = data?.counts || {};

  return <div className="space-y-3">
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {FILTERS.map(([key, label]) => {
        const count = key === '' ? (counts.contacts || 0) + (counts.ready || 0) + (counts.sent || 0) : counts[key] || 0;
        return <button key={key} onClick={() => { if (key !== filter) { setData(null); setFilter(key); } }} className={`${btn} shrink-0 whitespace-nowrap ${filter === key ? 'bg-[#42688B] text-white' : 'border border-[#C5D4EB] bg-white text-slate-600'}`}>{label}{count ? <span className="opacity-70">{count}</span> : null}</button>;
      })}
    </div>
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><CircleAlert size={17} />{error}</div>}
    {notice && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={17} />{notice}<button className="ml-auto" onClick={() => setNotice('')}><X size={15} /></button></div>}
    {!data ? <div className={`${box} grid min-h-40 place-items-center text-[#6BA5D7]`}><Loader2 className="animate-spin" /></div>
      : !data.claims?.length ? <div className={`${box} p-10 text-center text-slate-500`}>{filter === '' ? 'Нечего отправлять. Заявки появятся, когда кто-то выиграет вещь.' : 'Пусто'}</div>
        : <div className="grid gap-3 lg:grid-cols-2">{data.claims.map((c: Row) => <Claim key={c.id} api={api} claim={c} statuses={data.statuses} onSaved={(m) => { setNotice(m); load(); onChanged?.(); }} onError={setError} />)}</div>}
    <p className="text-xs text-slate-400">Контакты победителей стираются через 90 дней после вручения или отказа.</p>
  </div>;
}

function Claim({ api, claim: c, statuses, onSaved, onError }: { api: AdminApi; claim: Row; statuses: Record<string, string>; onSaved: (m: string) => void; onError: (m: string) => void }) {
  const [status, setStatus] = useState<string>(c.status);
  const [track, setTrack] = useState<string>(c.track || '');
  const [note, setNote] = useState<string>(c.note || '');
  const [saving, setSaving] = useState(false);
  const dirty = status !== c.status || track !== (c.track || '') || note !== (c.note || '');
  const save = async () => {
    setSaving(true); onError('');
    try {
      const r = await api('/api/admin/poker/tournaments/action', { method: 'POST', body: JSON.stringify({ action: 'claim_update', claim_id: c.id, status, track, note }) });
      onSaved(r.message || 'Сохранено');
    } catch (e) { onError((e as Error).message); }
    finally { setSaving(false); }
  };
  const hasContacts = !!(c.recipient || c.phone || c.address);
  const [extendDays, setExtendDays] = useState(7);
  const [extending, setExtending] = useState(false);
  const canExtend = c.status === 'contacts' || c.status === 'expired';
  const extend = async () => {
    setExtending(true); onError('');
    try {
      const r = await api('/api/admin/poker/tournaments/action', { method: 'POST', body: JSON.stringify({ action: 'claim_extend', claim_id: c.id, days: extendDays }) });
      onSaved(r.message || 'Срок продлён');
    } catch (e) { onError((e as Error).message); }
    finally { setExtending(false); }
  };
  return <article className={`${box} space-y-3 p-4`}>
    <div className="flex gap-3">
      <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#EDF3FA] text-[#6BA5D7]">{c.image ? <img src={c.image} alt="" className="h-full w-full object-cover" /> : <Package size={22} />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 font-bold leading-tight">{c.title}<span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[c.status] || ''}`}>{c.status_label}</span></div>
        <div className="mt-0.5 truncate text-xs text-slate-500">{c.user} · {c.place} · {c.tournament}</div>
        <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><MapPin size={11} />{c.region_label} · выигран {when(c.created_at)}</div>
      </div>
    </div>
    {c.wiped ? <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-400">Контакты стёрты по сроку хранения.</div>
      : hasContacts ? <div className="space-y-1 rounded-xl bg-[#F7FAFD] p-3 text-sm">
        <div><b>{c.recipient}</b> · <a className="inline-flex items-center gap-1 text-[#42688B] hover:underline" href={`tel:${c.phone}`}><Phone size={12} />{c.phone}</a></div>
        <div className="text-slate-600">{[c.country, c.city, c.address].filter(Boolean).join(', ')}</div>
        {c.comment && <div className="text-xs text-slate-500">Комментарий: {c.comment}</div>}
        {c.contacts_at && <div className="text-[11px] text-slate-400">Указано {when(c.contacts_at)}</div>}
      </div>
        : c.status === 'expired' || c.overdue ? <div className="rounded-xl bg-red-50 p-3 text-xs text-red-800">Победитель не указал адрес до {when(c.expires_at)} — приз сгорел. Можно продлить срок, если он попросит.</div>
          : <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">Победитель ещё не указал адрес. Ему пришло уведомление, форма — на странице турнира.</div>}
    {canExtend && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-[#C5D4EB] p-2.5 text-xs text-slate-600">
      <Clock size={14} className="shrink-0 text-[#6BA5D7]" />
      <span className="min-w-0 flex-1">{c.expires_at ? <>Указать адрес до <b>{when(c.expires_at)}</b>{c.overdue || c.status === 'expired' ? ' · истёк' : ''}</> : 'Срок не задан'}</span>
      <select className="rounded-lg border border-[#C5D4EB] bg-white px-2 py-1.5 text-xs" value={extendDays} onChange={(e) => setExtendDays(Number(e.target.value))} aria-label="На сколько продлить">
        {[1, 3, 7, 14, 30].map((d) => <option key={d} value={d}>+{daysLabel(d)}</option>)}</select>
      <button disabled={extending} onClick={() => void extend()} className="inline-flex items-center gap-1 rounded-lg border border-[#C5D4EB] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#42688B] hover:bg-[#EDF3FA] disabled:opacity-50">{extending ? <Loader2 size={13} className="animate-spin" /> : null}Продлить</button>
    </div>}
    <div className="grid gap-2 sm:grid-cols-3">
      <select className={input} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Статус">{Object.entries(statuses).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <input className={input} value={track} maxLength={80} onChange={(e) => setTrack(e.target.value)} placeholder={c.region === 'moscow' ? 'Курьер / встреча' : 'Трек-номер'} aria-label="Трек-номер или способ" />
      <input className={input} value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="Заметка для игрока" aria-label="Заметка" />
    </div>
    {dirty && <div className="flex gap-2"><button disabled={saving} onClick={() => void save()} className={btnMain}>{saving ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Сохранить</button>
      <button onClick={() => { setStatus(c.status); setTrack(c.track || ''); setNote(c.note || ''); }} className={btnLine}>Отмена</button></div>}
  </article>;
}

