import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Check, CircleAlert, Gift, ImageOff, ImagePlus, Loader2, Minus, Package, Plus, RefreshCw, Save, Search, Sparkles, X,
} from 'lucide-react';
import type { AdminApi, Row } from './types';

/* Карточки героев покера: баланс, справочник карт, арт и инструменты по игроку.
 * Всё проверяет и хранит игра; бэкенд передаёт запросы ей по подписанному мосту. */

const box = 'rounded-2xl border border-[#C5D4EB] bg-white';
const input = 'h-10 w-full rounded-xl border border-[#C5D4EB] bg-white px-3 text-sm outline-none focus:border-[#6BA5D7] disabled:bg-slate-50 disabled:text-slate-400';
const btn = 'inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50';
const btnLine = `${btn} border border-[#C5D4EB] text-[#42688B] hover:bg-[#EDF3FA]`;
const btnMain = `${btn} bg-[#6BA5D7] text-white hover:bg-[#5894c7]`;
const btnDanger = `${btn} bg-red-50 text-red-700 hover:bg-red-100`;

const RARITY_TONE: Record<string, string> = {
  common: 'bg-slate-100 text-slate-600', rare: 'bg-sky-100 text-sky-800', epic: 'bg-violet-100 text-violet-800', legendary: 'bg-amber-100 text-amber-800',
};
const RARITY_RING: Record<string, string> = {
  common: 'ring-slate-200', rare: 'ring-sky-300', epic: 'ring-violet-300', legendary: 'ring-amber-300',
};
const STATS: [string, string][] = [
  ['owned', 'Карт у игроков'], ['players', 'Коллекционеров'], ['packs_opened', 'Паков открыто'], ['packs_waiting', 'Паков ждут'],
  ['games', 'Партий на карты'], ['stakes_active', 'Ставок сейчас'], ['burned', 'Сгорело дублей'], ['collectors', 'Полных коллекций'],
];
const MAX_ART = 3 * 1024 * 1024;

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block min-w-0">
    <span className="mb-1 block text-xs font-semibold text-slate-500">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>}
  </label>;
}

function Rarity({ rarity, name }: { rarity: string; name: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${RARITY_TONE[rarity] || RARITY_TONE.common}`}>{name}</span>;
}

/** Мини-карта: арт или значок на цветах фракции. */
function CardFace({ card, faction, size = 'md' }: { card: Row; faction?: Row; size?: 'sm' | 'md' }) {
  const [a, b] = faction?.colors || ['#6BA5D7', '#42688B'];
  const dim = size === 'sm' ? 'h-14 w-11 text-xl' : 'h-24 w-[72px] text-3xl';
  return <span className={`relative grid shrink-0 place-items-center overflow-hidden rounded-xl ring-2 ${RARITY_RING[card.rarity] || ''} ${dim}`}
    style={{ background: `linear-gradient(160deg, ${a}, ${b})` }}>
    {card.art ? <img src={card.art} alt="" className="h-full w-full object-cover" loading="lazy" /> : <span aria-hidden="true">{card.icon}</span>}
    {!card.is_active && <span className="absolute inset-0 grid place-items-center bg-white/60 text-[10px] font-bold uppercase text-slate-600">выкл</span>}
  </span>;
}

export default function PokerHeroCards({ api }: { api: AdminApi }) {
  const [data, setData] = useState<Row | null>(null);
  const [view, setView] = useState<'cards' | 'balance' | 'player'>('cards');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try { setData(await api('/api/admin/poker/hero')); } catch (e) { setError((e as Error).message); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  /** Действие над картами; после успеха данные перечитываются. */
  const run = useCallback(async (payload: Row, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return null;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api('/api/admin/poker/hero/action', { method: 'POST', body: JSON.stringify(payload) });
      setNotice(result.message || 'Готово');
      await load();
      return result;
    } catch (e) { setError((e as Error).message); return null; }
    finally { setBusy(false); }
  }, [api, load]);

  const enabled = Number(data?.settings?.hero_cards_enabled) === 1;
  return <section className="space-y-4">
    <div className="flex items-center gap-2">
      <div className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1">
        {([['cards', 'Карты'], ['balance', 'Баланс'], ['player', 'Коллекция игрока']] as const).map(([id, label]) =>
          <button key={id} onClick={() => setView(id)} className={`${btn} shrink-0 whitespace-nowrap ${view === id ? 'bg-[#42688B] text-white' : 'border border-[#C5D4EB] bg-white text-slate-600'}`}>{label}</button>)}
      </div>
      <button onClick={() => void load()} className={`${btnLine} shrink-0`} aria-label="Обновить"><RefreshCw size={15} /></button>
    </div>
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><CircleAlert size={17} />{error}</div>}
    {notice && <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={17} />{notice}</div>}
    {!data ? <div className={`${box} grid min-h-40 place-items-center text-[#6BA5D7]`}><Loader2 className="animate-spin" /></div> : <>
      {!enabled && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Карточки выключены: паки не выдаются, столы на карту создать нельзя. Идущие партии доигрываются, карты у игроков сохраняются.</div>}
      <div className={`${box} grid grid-cols-4 gap-x-2 gap-y-3 p-3 lg:grid-cols-8`}>
        {STATS.map(([key, label]) => <div key={key} className="min-w-0">
          <div className="text-base font-extrabold text-slate-800 sm:text-lg">{Number(data.stats?.[key] || 0).toLocaleString('ru-RU')}</div>
          <div className="text-[10px] leading-tight text-slate-500 sm:text-[11px]">{label}</div>
        </div>)}
      </div>
      {view === 'cards' && <Catalog api={api} data={data} busy={busy} run={run} onError={setError} />}
      {view === 'balance' && <Balance key={JSON.stringify(data.settings)} data={data} busy={busy} run={run} />}
      {view === 'player' && <Player api={api} data={data} busy={busy} run={run} />}
    </>}
  </section>;
}

type RunFn = (payload: Row, confirmText?: string) => Promise<Row | null>;

function Catalog({ api, data, busy, run, onError }: { api: AdminApi; data: Row; busy: boolean; run: RunFn; onError: (text: string) => void }) {
  const factions: Row[] = useMemo(() => data.factions || [], [data.factions]);
  const cards: Row[] = useMemo(() => data.cards || [], [data.cards]);
  const [faction, setFaction] = useState<string>(factions[0]?.key || '');
  const [editId, setEditId] = useState<number | 'new' | null>(null);
  const byFaction = useMemo(() => {
    const out: Record<string, Row[]> = {};
    for (const c of cards) (out[c.faction] ||= []).push(c);
    return out;
  }, [cards]);
  const current = factions.find((f) => f.key === faction);
  const list = byFaction[faction] || [];
  const editing = typeof editId === 'number' ? cards.find((c) => c.id === editId) : null;

  return <div className="space-y-3">
    <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
      {factions.map((f) => <button key={f.key} onClick={() => { setFaction(f.key); setEditId(null); }}
        className={`${btn} shrink-0 whitespace-nowrap ${faction === f.key ? 'bg-[#EDF3FA] text-[#42688B] ring-1 ring-[#6BA5D7]' : 'border border-[#C5D4EB] bg-white text-slate-600'}`}>
        <span aria-hidden="true">{f.icon}</span>{f.name}<span className="opacity-60">{byFaction[f.key]?.length || 0}</span></button>)}
    </div>
    {current && <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
      <span>Усиливает: <b className="text-slate-700">{current.combo}</b></span>
      <span className="flex-1" />
      <button onClick={() => setEditId('new')} className={btnMain}><Plus size={16} /> Новая карта</button>
    </div>}
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className={`${box} min-w-0 divide-y divide-slate-100 overflow-hidden`}>
        {list.length === 0 && <div className="p-8 text-center text-slate-500">Карт во фракции нет</div>}
        {list.map((c) => <button key={c.id} onClick={() => setEditId(c.id)}
          className={`flex w-full items-center gap-3 p-3 text-left hover:bg-[#F7FAFD] ${editId === c.id ? 'bg-[#F2F7FC]' : ''}`}>
          <CardFace card={c} faction={current} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 font-bold text-slate-800">{c.name}<Rarity rarity={c.rarity} name={data.rarities?.find((r: Row) => r.key === c.rarity)?.name || c.rarity} />
              {c.perk && <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${c.perk.expired ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'}`}><Gift size={11} />{c.perk.expired ? 'Бонус истёк' : 'Бонус'}</span>}</span>
            <span className="block truncate text-xs text-slate-500">{c.description || 'Без описания'}</span>
          </span>
          <span className="shrink-0 text-right text-xs leading-tight text-slate-500"><b className="text-sm text-slate-700">{c.owners}</b><span className="block">у игроков</span></span>
        </button>)}
      </div>
      {editId !== null && <div className="order-first min-w-0 lg:order-none"><CardEditor key={String(editId)} api={api} card={editing || null} faction={current} data={data} busy={busy} run={run}
        onError={onError} onClose={() => setEditId(null)} onCreated={() => setEditId(null)} /></div>}
      {editId === null && <div className={`${box} hidden place-items-center p-6 text-center text-sm text-slate-400 lg:grid`}>Выберите карту, чтобы изменить её или загрузить арт</div>}
    </div>
  </div>;
}

function CardEditor({ api, card, faction, data, busy, run, onError, onClose, onCreated }: {
  api: AdminApi;
  card: Row | null; faction?: Row; data: Row; busy: boolean; run: RunFn;
  onError: (text: string) => void; onClose: () => void; onCreated: () => void;
}) {
  const legend = faction?.key === 'legend';
  const [form, setForm] = useState<Row>(() => card
    ? { name: card.name, description: card.description, icon: card.icon, rarity: card.rarity, sort_order: card.sort_order, is_active: card.is_active }
    : { code: '', name: '', description: '', icon: '', rarity: legend ? 'legendary' : 'common', sort_order: 0, is_active: true });
  const set = (key: string, value: unknown) => setForm((f) => ({ ...f, [key]: value }));
  const rarities: Row[] = (data.rarities || []).filter((r: Row) => legend ? r.key === 'legendary' : r.key !== 'legendary');

  const save = async () => {
    const payload: Row = { action: 'card_save', ...form, is_active: form.is_active ? 1 : 0 };
    if (card) payload.card_id = card.id; else payload.faction = faction?.key;
    const result = await run(payload);
    if (result && !card) onCreated();
  };

  const upload = (file: File | undefined) => {
    if (!file || !card) return;
    if (file.size > MAX_ART) { onError('Картинка больше 3 МБ. Сожмите её или сохраните в WebP.'); return; }
    const reader = new FileReader();
    reader.onload = () => { void run({ action: 'art_upload', card_id: card.id, image: String(reader.result || '') }); };
    reader.onerror = () => onError('Не удалось прочитать файл.');
    reader.readAsDataURL(file);
  };

  return <div className={`${box} space-y-3 p-4`}>
    <div className="flex items-center gap-2">
      <h3 className="flex-1 text-base font-extrabold text-slate-800">{card ? card.name : 'Новая карта'}</h3>
      <button onClick={onClose} className={btnLine} aria-label="Закрыть"><X size={15} /></button>
    </div>
    {card && <div className="flex items-center gap-3 rounded-xl bg-[#F7FAFD] p-3">
      <CardFace card={card} faction={faction} />
      <div className="min-w-0 flex-1 space-y-2 text-xs text-slate-500">
        <div>Код: <b className="text-slate-700">{card.code}</b></div>
        <div className="flex flex-wrap gap-2">
          <label className={`${btnLine} cursor-pointer bg-white ${busy ? 'pointer-events-none opacity-50' : ''}`}>
            <ImagePlus size={15} /> {card.art ? 'Заменить арт' : 'Загрузить арт'}
            <input type="file" accept="image/webp,image/png,image/jpeg" className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {card.art && <button disabled={busy} onClick={() => void run({ action: 'art_delete', card_id: card.id }, `Удалить арт «${card.name}»? На карте снова будет значок.`)} className={btnDanger}><ImageOff size={15} /> Удалить</button>}
        </div>
        <div className="text-[11px] text-slate-400">WebP, PNG или JPEG, от 200×200, до 3 МБ. Лучше вертикальный, 3:4.</div>
      </div>
    </div>}
    {!card && <Field label="Код карты" hint="Латиница, цифры и «_». Потом не меняется: по нему ищется арт."><input className={input} value={form.code} maxLength={48} onChange={(e) => set('code', e.target.value.toLowerCase())} placeholder={`${faction?.key || 'faction'}_hero`} /></Field>}
    <Field label="Имя героя"><input className={input} value={form.name} maxLength={60} onChange={(e) => set('name', e.target.value)} /></Field>
    <Field label="Описание"><textarea className={`${input} h-20 py-2`} value={form.description} maxLength={180} onChange={(e) => set('description', e.target.value)} /></Field>
    <div className="grid grid-cols-3 gap-2">
      <Field label="Значок"><input className={input} value={form.icon} maxLength={4} onChange={(e) => set('icon', e.target.value)} placeholder={faction?.icon} /></Field>
      <Field label="Редкость"><select className={input} value={form.rarity} onChange={(e) => set('rarity', e.target.value)}>{rarities.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></Field>
      <Field label="Порядок"><input type="number" className={input} value={form.sort_order} min={0} max={100000} onChange={(e) => set('sort_order', Number(e.target.value))} /></Field>
    </div>
    <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={Boolean(form.is_active)} onChange={(e) => set('is_active', e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#6BA5D7]" />
      <span>Карта в игре<span className="block text-xs text-slate-400">Выключенная не выпадает в паках и не ставится на стол</span></span></label>
    <div className="flex justify-end"><button disabled={busy} onClick={() => void save()} className={btnMain}><Save size={15} /> {card ? 'Сохранить' : 'Добавить карту'}</button></div>
    {card && <PerkEditor key={card.perk?.id || 'none'} api={api} card={card} busy={busy} run={run} onError={onError} />}
  </div>;
}

const EMPTY_PERK = { title: '', shop: '', description: '', code: '', valid_until: '' };

/** Бонус на обороте карты. «Сохранить правки» — тот же бонус, «Заменить новым» — прежний пропадёт у всех, кто его получил. */
function PerkEditor({ api, card, busy, run, onError }: { api: AdminApi; card: Row; busy: boolean; run: RunFn; onError: (text: string) => void }) {
  const perk: Row | null = card.perk || null;
  const [mode, setMode] = useState<'closed' | 'edit' | 'new'>(perk ? 'edit' : 'closed');
  const [form, setForm] = useState<Row>(() => perk
    ? { title: perk.title, shop: perk.shop, description: perk.description, code: perk.code, valid_until: perk.valid_until } : { ...EMPTY_PERK });
  const [image, setImage] = useState('');
  const [saved, setSaved] = useState('');
  const [removeImage, setRemoveImage] = useState(false);
  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  // Картинка с кодом закрыта для всех, кроме владельцев карты, поэтому приходит отдельным запросом
  useEffect(() => {
    if (!perk?.has_image) return;
    let alive = true;
    api('/api/admin/poker/hero/action', { method: 'POST', body: JSON.stringify({ action: 'perk_image', card_id: card.id }) })
      .then((r: Row) => { if (alive) setSaved(r.image || ''); }).catch(() => { /* видно по подписи «Картинка загружена» */ });
    return () => { alive = false; };
  }, [api, card.id, perk?.has_image]);

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_ART) { onError('Картинка больше 3 МБ. Сожмите её или сохраните в WebP.'); return; }
    const reader = new FileReader();
    reader.onload = () => { setImage(String(reader.result || '')); setRemoveImage(false); };
    reader.onerror = () => onError('Не удалось прочитать файл.');
    reader.readAsDataURL(file);
  };
  const save = async () => {
    const result = await run({ action: 'perk_save', card_id: card.id, perk_id: perk?.id || 0, mode: mode === 'edit' ? 'edit' : 'new', ...form, image, remove_image: removeImage ? 1 : 0 },
      mode === 'new' && perk ? `Заменить бонус на карте «${card.name}»? У всех, кто получал прежний, карта останется без бонуса.` : undefined);
    if (result) { setImage(''); setRemoveImage(false); }
  };

  const shown = image || (mode === 'edit' && !removeImage ? saved : '');
  const hasImage = Boolean(image) || (mode === 'edit' && Boolean(perk?.has_image) && !removeImage);
  if (mode === 'closed') return <div className="border-t border-slate-100 pt-3">
    <button onClick={() => setMode('new')} className={`${btnLine} w-full`}><Gift size={15} /> Положить бонус на оборот</button>
  </div>;
  return <div className="space-y-3 border-t border-slate-100 pt-3">
    <div className="flex flex-wrap items-center gap-2">
      <h4 className="flex-1 text-sm font-extrabold text-slate-800">{mode === 'new' && perk ? 'Новый бонус вместо прежнего' : 'Бонус на обороте'}</h4>
      {perk && mode === 'edit' && <button onClick={() => { setMode('new'); setForm({ ...EMPTY_PERK }); setImage(''); }} className={btnLine}><RefreshCw size={14} /> Заменить новым</button>}
      {perk && mode === 'new' && <button onClick={() => { setMode('edit'); setImage(''); setForm({ title: perk.title, shop: perk.shop, description: perk.description, code: perk.code, valid_until: perk.valid_until }); }} className={btnLine}>Отмена</button>}
    </div>
    {perk && mode === 'edit' && <div className={`rounded-xl p-2.5 text-xs ${perk.expired ? 'bg-red-50 text-red-700' : 'bg-[#F7FAFD] text-slate-500'}`}>
      {perk.expired ? 'Срок вышел: игроки бонус не видят. Продлите дату или замените новым.' : <>Получили: <b className="text-slate-700">{perk.got}</b> · код открывали: <b className="text-slate-700">{perk.opened}</b> · карта ещё у них: <b className="text-slate-700">{perk.holding}</b></>}</div>}
    {perk && mode === 'new' && <div className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900">У тех, кто получал прежний бонус, карта останется пустой. Новый достанется тем, у кого бонуса с этой карты ещё не было.</div>}
    <Field label="Что даёт"><input className={input} value={form.title} maxLength={60} onChange={(e) => set('title', e.target.value)} placeholder="Скидка 15%" /></Field>
    <Field label="Где действует"><input className={input} value={form.shop} maxLength={60} onChange={(e) => set('shop', e.target.value)} placeholder="Магазин или мероприятие" /></Field>
    <Field label="Как использовать" hint="Видно под картой, когда она перевёрнута"><textarea className={`${input} h-20 py-2`} value={form.description} maxLength={300} onChange={(e) => set('description', e.target.value)} placeholder="Покажите код на кассе до оплаты" /></Field>
    <div className="flex items-center gap-3 rounded-xl bg-[#F7FAFD] p-3">
      <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#C5D4EB] bg-white text-slate-300">{shown ? <img src={shown} alt="Код" className="h-full w-full object-contain" /> : <ImagePlus size={22} />}</span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap gap-2">
          <label className={`${btnLine} cursor-pointer bg-white ${busy ? 'pointer-events-none opacity-50' : ''}`}><ImagePlus size={15} /> {hasImage ? 'Другая картинка' : 'Картинка с кодом'}
            <input type="file" accept="image/webp,image/png,image/jpeg" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {hasImage && <button onClick={() => { setImage(''); setRemoveImage(true); }} className={btnDanger} aria-label="Убрать картинку"><ImageOff size={15} /></button>}
        </div>
        <div className="text-[11px] text-slate-400">QR или штрихкод. WebP, PNG или JPEG, до 3 МБ.</div>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <Field label="Код текстом" hint="Если картинки нет"><input className={input} value={form.code} maxLength={64} onChange={(e) => set('code', e.target.value)} /></Field>
      <Field label="Действует до" hint="Пусто — без срока"><input type="date" className={input} value={form.valid_until} onChange={(e) => set('valid_until', e.target.value)} /></Field>
    </div>
    <p className="text-[11px] leading-snug text-slate-400">Размещайте свои скидки и коды, которые магазин разрешил раздавать. Игрок может сфотографировать код, поэтому ограничивайте число применений на стороне магазина.</p>
    <div className="flex flex-wrap justify-end gap-2">
      {perk && mode === 'edit' && <button disabled={busy} onClick={() => void run({ action: 'perk_remove', card_id: card.id }, `Снять бонус с карты «${card.name}»? Он пропадёт у всех.`)} className={btnDanger}>Снять бонус</button>}
      {!perk && <button onClick={() => setMode('closed')} className={btnLine}>Отмена</button>}
      <button disabled={busy || form.title.trim().length < 2 || (!hasImage && !form.code.trim())} onClick={() => void save()} className={btnMain}><Save size={15} /> {mode === 'edit' ? 'Сохранить правки' : perk ? 'Заменить' : 'Положить бонус'}</button>
    </div>
  </div>;
}

function Balance({ data, busy, run }: { data: Row; busy: boolean; run: RunFn }) {
  const [form, setForm] = useState<Row>(() => ({ ...data.settings }));
  const limits: Row = data.limits || {};
  const set = (key: string, value: number) => setForm((f) => ({ ...f, [key]: value }));
  const num = (key: string) => <input type="number" className={input} value={form[key] ?? 0} min={limits[key]?.[0]} max={limits[key]?.[1]} onChange={(e) => set(key, Number(e.target.value))} />;
  const rarities: Row[] = data.rarities || [];
  const weightSum = rarities.reduce((s, r) => s + Number(form[`hero_weight_${r.key}`] || 0), 0);

  return <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
    <div className={`${box} min-w-0 space-y-4 p-4`}>
      <label className="flex items-center gap-2 text-sm font-semibold text-slate-800"><input type="checkbox" className="h-4 w-4 accent-[#6BA5D7]" checked={Number(form.hero_cards_enabled) === 1} onChange={(e) => set('hero_cards_enabled', e.target.checked ? 1 : 0)} /> Карточки включены</label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Карт в паке">{num('hero_pack_size')}</Field>
        <Field label="Пак раз в, дней">{num('hero_pack_interval_days')}</Field>
        <Field label="Редкая каждый N-й пак" hint="0 — без гарантии">{num('hero_pack_pity')}</Field>
        <Field label="Потолок удачи, %">{num('hero_luck_cap')}</Field>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="text-left text-xs text-slate-500">
            <th className="pb-2 font-semibold">Редкость</th><th className="pb-2 font-semibold">Шанс в паке, вес</th>
            <th className="pb-2 font-semibold">Удача, если поставлена, %</th><th className="pb-2 font-semibold">Вклад из коллекции, %</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">{rarities.map((r) => <tr key={r.key}>
            <td className="py-2 pr-2"><Rarity rarity={r.key} name={r.name} /><span className="mt-1 block text-[11px] text-slate-400">{weightSum > 0 ? (Number(form[`hero_weight_${r.key}`] || 0) * 100 / weightSum).toFixed(1) : 0}% карт</span></td>
            <td className="py-2 pr-2">{num(`hero_weight_${r.key}`)}</td>
            <td className="py-2 pr-2">{num(`hero_base_${r.key}`)}</td>
            <td className="py-2">{r.key === 'legendary' ? num('hero_legend_bonus') : num(`hero_support_${r.key}`)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="flex justify-end"><button disabled={busy || weightSum <= 0} onClick={() => void run({ action: 'settings_save', ...form })} className={btnMain}><Save size={15} /> Сохранить баланс</button></div>
    </div>
    <div className={`${box} space-y-2 p-4 text-sm text-slate-600`}>
      <div className="flex items-center gap-2 font-bold text-slate-800"><Sparkles size={16} className="text-amber-500" /> Как считается удача</div>
      <p>Удача = поставленная карта + до трёх лучших карт той же фракции из коллекции + каждая легендарная в коллекции (последний столбец строки «Легендарная»).</p>
      <p>Итог не выше потолка. Изменения действуют на новые паки и ставки; уже поставленные карты доигрывают со своим шансом.</p>
    </div>
  </div>;
}

function Player({ api, data, busy, run }: { api: AdminApi; data: Row; busy: boolean; run: RunFn }) {
  const [query, setQuery] = useState('');
  const [player, setPlayer] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [giveId, setGiveId] = useState('');
  const cards: Row[] = useMemo(() => data.cards || [], [data.cards]);
  const factions: Row[] = useMemo(() => data.factions || [], [data.factions]);
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const factionByKey = useMemo(() => new Map(factions.map((f) => [f.key, f])), [factions]);

  const find = useCallback(async (q: string) => {
    if (!q.trim()) return;
    setLoading(true); setError('');
    try { setPlayer(await api(`/api/admin/poker/hero/player?user=${encodeURIComponent(q.trim())}`)); }
    catch (e) { setPlayer(null); setError((e as Error).message); }
    finally { setLoading(false); }
  }, [api]);

  const act = async (payload: Row, confirmText?: string) => {
    if (!player) return;
    const result = await run({ ...payload, user: String(player.user.id) }, confirmText);
    if (result) await find(String(player.user.id));
  };

  const owned: Row[] = player?.owned || [];
  const ownedIds = new Set(owned.map((o) => o.card_id));
  const activeCards = cards.filter((c) => c.is_active);
  const missing = activeCards.filter((c) => !ownedIds.has(c.id));

  return <div className="space-y-3">
    <form onSubmit={(e) => { e.preventDefault(); void find(query); }} className="flex gap-2">
      <div className="relative flex-1"><Search size={16} className="absolute left-3 top-3 text-slate-400" />
        <input className={`${input} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ник или ID игрока" /></div>
      <button className={btnMain} disabled={loading}>{loading ? <Loader2 size={15} className="animate-spin" /> : 'Найти'}</button>
    </form>
    {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"><CircleAlert size={17} />{error}</div>}
    {player && <>
      <div className={`${box} flex flex-wrap items-center gap-3 p-4`}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-slate-800">{player.user.username}
            <span className="text-xs font-semibold text-slate-400">ID {player.user.id}</span>
            {player.user.collector && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Коллекционер</span>}
            {player.user.banned && <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">Заблокирован</span>}</div>
          <div className="text-xs text-slate-500">{owned.filter((o) => cardById.get(o.card_id)?.is_active).length} из {activeCards.length} карт · Пак: {player.pack.text}</div>
        </div>
        <button disabled={busy || player.pack.state === 'waiting'} onClick={() => void act({ action: 'give_pack' }, `Выдать пак игроку ${player.user.username}?`)} className={btnLine}><Package size={15} /> Выдать пак</button>
      </div>
      <div className={`${box} flex flex-wrap items-end gap-2 p-4`}>
        <div className="min-w-0 flex-1 sm:flex-none"><Field label="Выдать карту, которой нет у игрока">
          <select className={`${input} sm:min-w-[260px]`} value={giveId} onChange={(e) => setGiveId(e.target.value)}>
            <option value="">Выберите карту…</option>
            {factions.map((f) => {
              const items = missing.filter((c) => c.faction === f.key);
              return items.length ? <optgroup key={f.key} label={f.name}>{items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup> : null;
            })}
          </select>
        </Field></div>
        <button disabled={busy || !giveId} onClick={() => { void act({ action: 'give_card', card_id: Number(giveId) }); setGiveId(''); }} className={btnMain}><Plus size={15} /> Выдать</button>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className={`${box} min-w-0 p-4`}>
          <div className="mb-3 text-sm font-bold text-slate-800">Коллекция · {owned.length}</div>
          {owned.length === 0 ? <div className="py-6 text-center text-sm text-slate-500">Карт пока нет</div> :
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{owned.map((o) => {
              const c = cardById.get(o.card_id);
              if (!c) return null;
              return <div key={o.card_id} className="flex items-center gap-2 rounded-xl border border-slate-100 p-2">
                <CardFace card={c} faction={factionByKey.get(c.faction)} size="sm" />
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-slate-800">{c.name}</div>
                  <div className="text-[11px] text-slate-500">{o.staked_room_id ? `на столе #${o.staked_room_id}` : factionByKey.get(c.faction)?.name}</div></div>
                <button disabled={busy || Boolean(o.staked_room_id)} title={o.staked_room_id ? 'Карта стоит на столе' : 'Забрать карту'}
                  onClick={() => void act({ action: 'take_card', card_id: c.id }, `Забрать «${c.name}» у ${player.user.username}?`)} className={btnDanger} aria-label={`Забрать ${c.name}`}><Minus size={14} /></button>
              </div>;
            })}</div>}
        </div>
        <div className={`${box} p-4`}>
          <div className="mb-2 text-sm font-bold text-slate-800">Журнал карт</div>
          {player.log.length === 0 ? <div className="py-6 text-center text-sm text-slate-500">Пока пусто</div> :
            <ul className="max-h-[420px] space-y-1.5 overflow-y-auto text-xs">{player.log.map((l: Row, i: number) => <li key={i} className="flex gap-2">
              <span className="shrink-0 text-slate-400">{l.at}</span>
              <span className="min-w-0 text-slate-600"><b className="text-slate-700">{l.action}</b>{l.card ? ` · ${l.card}` : ''}{l.other ? ` · ${l.other}` : ''}{l.room_id ? ` · стол #${l.room_id}` : ''}</span>
            </li>)}</ul>}
        </div>
      </div>
    </>}
  </div>;
}
