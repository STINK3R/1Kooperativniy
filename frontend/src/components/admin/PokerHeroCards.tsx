import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Gift, ImageOff, ImagePlus, Loader2, Minus, Package, Plus, RefreshCw, Save, Sparkles } from 'lucide-react';
import { newRequestId } from './requestId';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Alert, Empty, Field, Loading, Modal, Pill, SearchBox, Tabs, Toggle } from './ui';
import { area, btnDanger, btnLine, btnMain, card as box, iconBtn, input, num as count, type Tone } from './uiStyles';

/* Карточки героев покера: баланс, справочник карт, арт и инструменты по игроку.
 * Всё проверяет и хранит игра; бэкенд передаёт запросы ей по подписанному мосту. */

const RARITY_TONE: Record<string, Tone> = { common: 'mute', rare: 'info', epic: 'violet', legendary: 'warn' };
const RARITY_RING: Record<string, string> = {
  common: 'ring-slate-200', rare: 'ring-sky-300', epic: 'ring-violet-300', legendary: 'ring-amber-300',
};
const STATS: [string, string][] = [
  ['owned', 'Карт у игроков'], ['players', 'Коллекционеров'], ['packs_opened', 'Паков открыто'], ['packs_waiting', 'Паков ждут'],
  ['games', 'Партий на карты'], ['stakes_active', 'Ставок сейчас'], ['burned', 'Сгорело дублей'], ['collectors', 'Полных коллекций'],
];
const MAX_ART = 3 * 1024 * 1024;

function Rarity({ rarity, name }: { rarity: string; name: string }) {
  return <Pill tone={RARITY_TONE[rarity] || 'mute'}>{name}</Pill>;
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
  const { confirm, toast } = useDialogs();

  const load = useCallback(() => api('/api/admin/poker/hero').then(
    (d: Row) => { setData(d); setError(''); }, (e: Error) => setError(e.message)), [api]);
  useEffect(() => { void load(); }, [load]);

  /** Действие над картами; после успеха данные перечитываются. */
  const run = useCallback<RunFn>(async (payload, question) => {
    if (question && !await confirm(question)) return null;
    setBusy(true);
    try {
      const result = await api('/api/admin/poker/hero/action', { method: 'POST', body: JSON.stringify(payload) });
      toast(result.message || 'Готово');
      await load();
      return result;
    } catch (e) { toast((e as Error).message, 'bad'); return null; }
    finally { setBusy(false); }
  }, [api, load, confirm, toast]);
  const onError = useCallback((text: string) => toast(text, 'bad'), [toast]);

  const enabled = Number(data?.settings?.hero_cards_enabled) === 1;
  return <section className="flex flex-col gap-4">
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1"><Tabs beside label="Раздел карточек" value={view} onChange={setView} items={[{ id: 'cards', label: 'Карты' }, { id: 'balance', label: 'Баланс' }, { id: 'player', label: 'Коллекция игрока' }]} /></div>
      <button type="button" onClick={() => void load()} className={`${iconBtn} border border-adm-border bg-white`} aria-label="Обновить"><RefreshCw size={16} /></button>
    </div>
    {error && <Alert onClose={() => setError('')}>{error}</Alert>}
    {!data ? !error && <Loading /> : <>
      {!enabled && <Alert tone="warn">Карточки выключены: паки не выдаются, столы на карты создать нельзя. Идущие партии доигрываются, карты у игроков сохраняются.</Alert>}
      {view === 'cards' && <dl className={`${box} order-last grid grid-cols-2 gap-x-3 gap-y-3 p-4 sm:order-none sm:grid-cols-4 xl:grid-cols-8`}>
        {STATS.map(([key, label]) => <div key={key} className="flex min-w-0 flex-col-reverse">
          <dt className="text-xs leading-tight text-slate-500">{label}</dt>
          <dd className="text-lg font-extrabold tabular-nums text-slate-800">{count(data.stats?.[key])}</dd>
        </div>)}
      </dl>}
      {view === 'cards' && <Catalog api={api} data={data} busy={busy} run={run} onError={onError} />}
      {view === 'balance' && <Balance key={JSON.stringify(data.settings)} data={data} busy={busy} run={run} />}
      {view === 'player' && <Player api={api} data={data} busy={busy} run={run} />}
    </>}
  </section>;
}

type Question = { title: string; text?: string; ok?: string; danger?: boolean };
type RunFn = (payload: Row, question?: Question) => Promise<Row | null>;

function Catalog({ api, data, busy, run, onError }: { api: AdminApi; data: Row; busy: boolean; run: RunFn; onError: (text: string) => void }) {
  const factions: Row[] = useMemo(() => data.factions || [], [data.factions]);
  const cards: Row[] = useMemo(() => data.cards || [], [data.cards]);
  const [faction, setFaction] = useState<string>(factions[0]?.key || '');
  const [editId, setEditId] = useState<number | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const byFaction = useMemo(() => {
    const out: Record<string, Row[]> = {};
    for (const c of cards) (out[c.faction] ||= []).push(c);
    return out;
  }, [cards]);
  const factionOf = (key: string) => factions.find((f) => f.key === key);
  const rarityName = (key: string) => data.rarities?.find((r: Row) => r.key === key)?.name || key;
  const wanted = query.trim().toLowerCase();
  const list = wanted ? cards.filter((c) => `${c.name} ${c.description} ${c.code} ${c.perk?.title || ''} ${c.perk?.shop || ''}`.toLowerCase().includes(wanted)) : byFaction[faction] || [];
  const current = factionOf(faction);
  const editing = typeof editId === 'number' ? cards.find((c) => c.id === editId) || null : null;
  const noArt = cards.filter((c) => !c.art).length;

  return <div className="space-y-3">
    <div className="flex flex-col gap-2 sm:flex-row">
      <SearchBox value={query} onChange={setQuery} placeholder="Герой или бонус" />
      <button type="button" onClick={() => setEditId('new')} className={btnMain}><Plus size={16} /> Новая карта</button>
    </div>
    {!wanted && <Tabs label="Фракция" value={faction} onChange={setFaction} items={factions.map((f) => ({ id: String(f.key), label: `${f.icon} ${f.name}`, count: byFaction[f.key]?.length || 0 }))} />}
    <p className="text-sm text-slate-500">{wanted ? `Найдено карт: ${list.length}` : <>Фракция усиливает: <b className="text-slate-700">{current?.combo}</b></>}{noArt ? ` · без рисунка: ${noArt}` : ''}</p>
    <div className={`${box} min-w-0 divide-y divide-adm-soft overflow-hidden`}>
      {list.length === 0 && <Empty icon={<Sparkles size={22} />} title={wanted ? 'Ничего не нашлось' : 'Карт во фракции нет'} />}
      {list.map((c) => <button key={c.id} type="button" onClick={() => setEditId(c.id)} className="flex w-full items-center gap-3 p-3 text-left transition hover:bg-adm-pale sm:px-4">
        <CardFace card={c} faction={factionOf(c.faction)} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold text-slate-800">{c.name}<Rarity rarity={c.rarity} name={rarityName(c.rarity)} />
            {c.perk && <Pill tone={c.perk.expired ? 'bad' : 'ok'}><Gift size={11} />{c.perk.expired ? 'Бонус истёк' : 'Бонус'}</Pill>}</span>
          <span className="mt-0.5 line-clamp-1 text-[13px] text-slate-500">{wanted ? `${factionOf(c.faction)?.name}. ` : ''}{c.description || 'Без описания'}</span>
        </span>
        <span className="shrink-0 text-right text-xs leading-tight text-slate-500"><b className="block text-sm tabular-nums text-slate-700">{c.owners}</b>у игроков</span>
      </button>)}
    </div>
    {(editId === 'new' || editing) && <CardEditor key={String(editId)} api={api} card={editing} faction={editing ? factionOf(editing.faction) : current} data={data} busy={busy} run={run} onError={onError} onClose={() => setEditId(null)} />}
  </div>;
}

function CardEditor({ api, card, faction, data, busy, run, onError, onClose }: {
  api: AdminApi;
  card: Row | null; faction?: Row; data: Row; busy: boolean; run: RunFn;
  onError: (text: string) => void; onClose: () => void;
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
    if (result && !card) onClose();
  };

  const upload = (file: File | undefined) => {
    if (!file || !card) return;
    if (file.size > MAX_ART) { onError('Картинка больше 3 МБ. Сожмите её или сохраните в WebP.'); return; }
    const reader = new FileReader();
    reader.onload = () => { void run({ action: 'art_upload', card_id: card.id, image: String(reader.result || '') }); };
    reader.onerror = () => onError('Не удалось прочитать файл.');
    reader.readAsDataURL(file);
  };

  return <Modal title={card ? card.name : 'Новая карта'} subtitle={faction ? `${faction.name}${faction.combo ? ` · усиливает: ${faction.combo}` : ''}` : undefined} onClose={onClose} busy={busy}
    footer={<><button type="button" onClick={onClose} disabled={busy} className={btnLine}>Закрыть</button><button type="button" disabled={busy || String(form.name).trim().length < 2} onClick={() => void save()} className={btnMain}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} {card ? 'Сохранить карту' : 'Добавить карту'}</button></>}>
    <div className="space-y-4">
    {card && <div className="flex items-center gap-3 rounded-xl bg-adm-pale p-3">
      <CardFace card={card} faction={faction} />
      <div className="min-w-0 flex-1 space-y-2 text-xs text-slate-500">
        <div>Код: <b className="text-slate-700">{card.code}</b></div>
        <div className="flex flex-wrap gap-2">
          <label className={`${btnLine} cursor-pointer bg-white ${busy ? 'pointer-events-none opacity-50' : ''}`}>
            <ImagePlus size={15} /> {card.art ? 'Заменить рисунок' : 'Загрузить рисунок'}
            <input type="file" accept="image/webp,image/png,image/jpeg" className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {card.art && <button disabled={busy} onClick={() => void run({ action: 'art_delete', card_id: card.id }, { title: `Удалить рисунок «${card.name}»?`, text: 'На карте снова будет значок.', ok: 'Удалить', danger: true })} className={btnDanger}><ImageOff size={15} /> Удалить</button>}
        </div>
        <div className="text-xs text-slate-500">WebP, PNG или JPEG, от 200×200, до 3 МБ. Лучше вертикальный, 3:4.</div>
      </div>
    </div>}
    {!card && <Field label="Код карты" hint="Латиница, цифры и «_». Потом не меняется: по нему ищется рисунок."><input className={input} value={form.code} maxLength={48} onChange={(e) => set('code', e.target.value.toLowerCase())} placeholder={`${faction?.key || 'faction'}_hero`} /></Field>}
    <Field label="Имя героя"><input className={input} value={form.name} maxLength={60} onChange={(e) => set('name', e.target.value)} /></Field>
    <Field label="Описание"><textarea className={area} value={form.description} maxLength={180} onChange={(e) => set('description', e.target.value)} /></Field>
    <div className="grid grid-cols-3 gap-2">
      <Field label="Значок"><input className={input} value={form.icon} maxLength={4} onChange={(e) => set('icon', e.target.value)} placeholder={faction?.icon} /></Field>
      <Field label="Редкость"><select className={input} value={form.rarity} onChange={(e) => set('rarity', e.target.value)}>{rarities.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></Field>
      <Field label="Порядок"><input type="number" className={input} value={form.sort_order} min={0} max={100000} onChange={(e) => set('sort_order', Number(e.target.value))} /></Field>
    </div>
    <Toggle label="Карта в игре" hint="Выключенная не выпадает в паках и не ставится на стол" checked={Boolean(form.is_active)} onChange={(v) => set('is_active', v)} />
    {card && <PerkEditor key={card.perk?.id || 'none'} api={api} card={card} busy={busy} run={run} onError={onError} />}
  </div></Modal>;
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
      mode === 'new' && perk ? { title: `Заменить бонус на карте «${card.name}»?`, text: 'У всех, кто получал прежний, карта останется без бонуса.', ok: 'Заменить', danger: true } : undefined);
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
    {perk && mode === 'edit' && <div className={`rounded-xl p-2.5 text-xs ${perk.expired ? 'bg-red-50 text-red-700' : 'bg-adm-pale text-slate-500'}`}>
      {perk.expired ? 'Срок вышел: игроки бонус не видят. Продлите дату или замените новым.' : <>Получили: <b className="text-slate-700">{perk.got}</b> · код открывали: <b className="text-slate-700">{perk.opened}</b> · карта ещё у них: <b className="text-slate-700">{perk.holding}</b></>}</div>}
    {perk && mode === 'new' && <div className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900">У тех, кто получал прежний бонус, карта останется пустой. Новый достанется тем, у кого бонуса с этой карты ещё не было.</div>}
    <Field label="Что даёт"><input className={input} value={form.title} maxLength={60} onChange={(e) => set('title', e.target.value)} placeholder="Скидка 15%" /></Field>
    <Field label="Где действует"><input className={input} value={form.shop} maxLength={60} onChange={(e) => set('shop', e.target.value)} placeholder="Магазин или мероприятие" /></Field>
    <Field label="Как использовать" hint="Видно под картой, когда она перевёрнута"><textarea className={area} value={form.description} maxLength={300} onChange={(e) => set('description', e.target.value)} placeholder="Покажите код на кассе до оплаты" /></Field>
    <div className="flex items-center gap-3 rounded-xl bg-adm-pale p-3">
      <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-adm-border bg-white text-slate-300">{shown ? <img src={shown} alt="Код" className="h-full w-full object-contain" /> : <ImagePlus size={22} />}</span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap gap-2">
          <label className={`${btnLine} cursor-pointer bg-white ${busy ? 'pointer-events-none opacity-50' : ''}`}><ImagePlus size={15} /> {hasImage ? 'Другая картинка' : 'Картинка с кодом'}
            <input type="file" accept="image/webp,image/png,image/jpeg" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
          {hasImage && <button onClick={() => { setImage(''); setRemoveImage(true); }} className={btnDanger} aria-label="Убрать картинку"><ImageOff size={15} /></button>}
        </div>
        <div className="text-xs text-slate-500">QR или штрихкод. WebP, PNG или JPEG, до 3 МБ.</div>
      </div>
    </div>
    <div className="grid grid-cols-2 gap-2">
      <Field label="Код текстом" hint="Если картинки нет"><input className={input} value={form.code} maxLength={64} onChange={(e) => set('code', e.target.value)} /></Field>
      <Field label="Действует до" hint="Пусто — без срока"><input type="date" className={input} value={form.valid_until} onChange={(e) => set('valid_until', e.target.value)} /></Field>
    </div>
    <p className="text-xs leading-snug text-slate-500">Размещайте свои скидки и коды, которые магазин разрешил раздавать. Игрок может сфотографировать код, поэтому ограничивайте число применений на стороне магазина.</p>
    <div className="flex flex-wrap justify-end gap-2">
      {perk && mode === 'edit' && <button disabled={busy} onClick={() => void run({ action: 'perk_remove', card_id: card.id }, { title: `Снять бонус с карты «${card.name}»?`, text: 'Он пропадёт у всех игроков.', ok: 'Снять бонус', danger: true })} className={btnDanger}>Снять бонус</button>}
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

  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void run({ action: 'settings_save', ...form }); }}>
    <Toggle label="Карточки включены" hint="Паки, коллекции и столы на карты" checked={Number(form.hero_cards_enabled) === 1} onChange={(v) => set('hero_cards_enabled', v ? 1 : 0)} />
    <section className={`${box} p-4 sm:p-5`}><h3 className="font-extrabold">Паки</h3><div className="mt-4 grid gap-4 sm:grid-cols-3">
      <Field label="Карт в паке">{num('hero_pack_size')}</Field>
      <Field label="Новый пак раз в столько дней">{num('hero_pack_interval_days')}</Field>
      <Field label="Редкая или лучше в каждом N-м паке" hint="0: без гарантии">{num('hero_pack_pity')}</Field></div></section>
    <section className={`${box} p-4 sm:p-5`}><h3 className="font-extrabold">Боевая колода</h3><div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Карт в колоде, не больше">{num('hero_deck_max')}</Field>
      <Field label="Проигравший отдаёт карт" hint="Сначала те, которых нет у победителя">{num('hero_loss_cards')}</Field>
      <Field label="Потолок силы, %" hint="Выше не поднимется даже лучшая колода">{num('hero_luck_cap')}</Field>
      <Field label="Когда карта помогла, попыток" hint="Столько раз перебрасываются кости, остаётся лучшее">{num('hero_help_rolls')}</Field>
      <Field label="Кнопка «Удача», раз" hint="За школу и столько же за основную часть">{num('hero_luck_uses')}</Field>
      <Field label="Кнопка «Удача», бросков" hint="Срабатывает всегда, остаётся лучший">{num('hero_luck_rolls')}</Field></div></section>
    <section className={`${box} p-4 sm:p-5`}><h3 className="font-extrabold">Редкости</h3>
      <div className="mt-4 divide-y divide-adm-soft">{rarities.map((r) => <div key={r.key} className="grid grid-cols-2 gap-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[8rem_repeat(4,minmax(0,1fr))] lg:items-end">
        <div className="col-span-2 flex items-center gap-2 lg:col-span-1 lg:mb-2 lg:block"><Rarity rarity={r.key} name={r.name} /><span className="text-xs text-slate-500 lg:mt-1 lg:block">{weightSum > 0 ? (Number(form[`hero_weight_${r.key}`] || 0) * 100 / weightSum).toFixed(1).replace('.', ',') : 0}% карт в паках</span></div>
        <Field label="Вес в паке">{num(`hero_weight_${r.key}`)}</Field>
        <Field label="Главная карта, %">{num(`hero_base_${r.key}`)}</Field>
        <Field label="Ещё одна в колоде, %">{num(`hero_deck_${r.key}`)}</Field>
        <Field label="Из коллекции, %">{r.key === 'legendary' ? num('hero_legend_bonus') : num(`hero_support_${r.key}`)}</Field>
      </div>)}</div></section>
    <section className={`${box} space-y-2 p-4 text-sm leading-relaxed text-slate-600 sm:p-5`}>
      <h3 className="flex items-center gap-2 font-extrabold text-slate-800"><Sparkles size={17} className="text-amber-500" /> Как работает сила карт</h3>
      <p>Сила — шанс, что карта поможет броску: кости перебросятся, и останется лучший вариант для её комбинации. Действует на каждом броске, пока строка не записана.</p>
      <p>Сила считается для каждой комбинации отдельно: самая сильная карта колоды на эту комбинацию даёт процент «Главная карта», остальные карты колоды на неё же дают «Ещё одна в колоде». Плюс до трёх лучших карт той же фракции, оставшихся в коллекции, плюс каждая легендарная, которая в колоду не вошла. Итог не выше потолка.</p>
      <p>Изменения действуют на новые паки и новые ставки. Уже поставленные колоды доигрывают со своей силой.</p>
    </section>
    <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 flex justify-end rounded-2xl border border-adm-line bg-white/95 p-3 shadow-lg backdrop-blur lg:bottom-4"><button disabled={busy || weightSum <= 0} className={`${btnMain} w-full sm:w-auto`}><Save size={15} /> Сохранить баланс</button></div>
  </form>;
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

  const grant = useRef<{ what: string; id: string } | null>(null);
  const act = async (payload: Row, question?: Question) => {
    if (!player) return;
    // Тот же номер, пока выдача не подтвердилась: повтор после обрыва не выдаст второй раз
    const what = `${payload.action}:${payload.card_id || ''}:${player.user.id}`;
    if (grant.current?.what !== what) grant.current = { what, id: newRequestId() };
    const result = await run({ ...payload, request_id: grant.current.id, user: String(player.user.id) }, question);
    if (result) { grant.current = null; await find(String(player.user.id)); }
  };

  const owned: Row[] = player?.owned || [];
  const ownedIds = new Set(owned.map((o) => o.card_id));
  const activeCards = cards.filter((c) => c.is_active);
  const missing = activeCards.filter((c) => !ownedIds.has(c.id));

  return <div className="space-y-3">
    <form onSubmit={(e) => { e.preventDefault(); void find(query); }} className="flex gap-2">
      <SearchBox value={query} onChange={setQuery} placeholder="Ник или ID игрока" />
      <button className={btnMain} disabled={loading || !query.trim()}>{loading ? <Loader2 size={15} className="animate-spin" /> : 'Найти'}</button>
    </form>
    {error && <Alert onClose={() => setError('')}>{error}</Alert>}
    {!player && !error && <div className={box}><Empty icon={<Package size={22} />} title="Найдите игрока" text="Здесь видно его коллекцию и журнал карт, можно выдать пак или карту и забрать лишнее." /></div>}
    {player && <>
      <div className={`${box} flex flex-wrap items-center gap-3 p-4`}>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-slate-800">{player.user.username}
            <span className="text-xs font-semibold text-slate-400">ID {player.user.id}</span>
            {player.user.collector && <Pill tone="warn">Коллекционер</Pill>}
            {player.user.banned && <Pill tone="bad">Заблокирован</Pill>}</div>
          <div className="text-xs text-slate-500">{owned.filter((o) => cardById.get(o.card_id)?.is_active).length} из {activeCards.length} карт · Пак: {player.pack.text}</div>
        </div>
        <button disabled={busy || player.pack.state === 'waiting'} onClick={() => void act({ action: 'give_pack' }, { title: `Выдать пак игроку ${player.user.username}?`, ok: 'Выдать' })} className={btnLine}><Package size={15} /> Выдать пак</button>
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
                  <div className="text-xs text-slate-500">{o.staked_room_id ? `на столе #${o.staked_room_id}` : factionByKey.get(c.faction)?.name}</div></div>
                <button disabled={busy || Boolean(o.staked_room_id)} title={o.staked_room_id ? 'Карта стоит на столе' : 'Забрать карту'}
                  onClick={() => void act({ action: 'take_card', card_id: c.id }, { title: `Забрать «${c.name}» у ${player.user.username}?`, ok: 'Забрать', danger: true })} className={`${iconBtn} hover:bg-red-50 hover:text-red-700`} aria-label={`Забрать ${c.name}`}><Minus size={16} /></button>
              </div>;
            })}</div>}
        </div>
        <div className={`${box} p-4`}>
          <div className="mb-2 text-sm font-bold text-slate-800">Журнал карт</div>
          {player.log.length === 0 ? <div className="py-6 text-center text-sm text-slate-500">Пока пусто</div> :
            <ul className="max-h-[420px] space-y-1.5 overflow-y-auto text-xs">{player.log.map((l: Row, i: number) => <li key={i} className="flex gap-2">
              <span className="shrink-0 text-slate-500">{l.at}</span>
              <span className="min-w-0 text-slate-600"><b className="text-slate-700">{l.action}</b>{l.card ? ` · ${l.card}` : ''}{l.other ? ` · ${l.other}` : ''}{l.room_id ? ` · стол #${l.room_id}` : ''}</span>
            </li>)}</ul>}
        </div>
      </div>
    </>}
  </div>;
}
