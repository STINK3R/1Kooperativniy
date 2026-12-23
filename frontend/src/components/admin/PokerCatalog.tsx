import { useState } from 'react';
import { ArrowDown, ArrowUp, Coins, Dices, Eye, EyeOff, ImagePlus, Loader2, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import PokerField from './PokerFields';
import { Alert, Empty, Loading, Modal, Pill, SearchBox, Tabs } from './ui';
import { btnDanger, btnLine, btnMain, card, iconBtn, num, type Tone } from './uiStyles';
import { useLoad } from './useLoad';

const ACTION = '/api/admin/poker/club/action';
const RARITY: Record<string, Tone> = { common: 'mute', rare: 'info', epic: 'violet', legendary: 'warn' };

/** Любой справочник игры: поля, подсказки и ограничения присылает сама игра. */
export default function PokerCatalog({ api, entity }: { api: AdminApi; entity: string }) {
  const { data, setData, error, reload } = useLoad<Row>(api, `/api/admin/poker/catalog/${entity}`);
  const { confirm, toast } = useDialogs();
  const [edit, setEdit] = useState<Row | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  if (!data) return error ? <Alert>{error}</Alert> : <Loading />;
  const rows: Row[] = data.rows;
  const hidden = rows.filter((r) => !r.is_active).length;
  const q = query.trim().toLowerCase();
  const view = filter === 'hidden' && !hidden ? 'all' : filter;
  const list = rows.filter((r) => (view === 'all' || (view === 'hidden') === !r.is_active) && (!q || `${r[data.name]} ${r.description || ''}`.toLowerCase().includes(q)));
  const whole = view === 'all' && !q;

  const act = async (body: Row) => {
    setBusy(true);
    try { const r = await api(ACTION, { method: 'POST', body: JSON.stringify({ entity, ...body }) }); toast(r.message); await reload(); return true; }
    catch (e) { toast((e as Error).message, 'bad'); await reload(); return false; }
    finally { setBusy(false); }
  };
  const move = async (row: Row, step: -1 | 1) => {
    const ids = rows.map((r) => r.id), from = ids.indexOf(row.id), to = from + step;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    // Порядок на экране меняется сразу, сервер подтверждает его следом
    setData({ ...data, rows: ids.map((id) => rows.find((r) => r.id === id)) });
    await act({ action: 'catalog_sort', ids });
  };
  const remove = async (row: Row) => {
    if (await confirm({ title: `Удалить «${row[data.name]}»?`, text: row.owners ? `Уже ${data.owners_word}: ${num(row.owners)}. Чтобы убрать из магазина и ничего не забрать у игроков, лучше скрыть.` : 'Отменить удаление нельзя.', ok: 'Удалить', danger: true }) && await act({ action: 'catalog_delete', id: row.id })) setEdit(null);
  };

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-64 text-sm leading-snug text-slate-500">{data.hint}</p><button className={btnMain} onClick={() => setEdit({})}><Plus size={17} />Добавить {data.one}</button></div>
    {rows.length > 8 && <SearchBox value={query} onChange={setQuery} placeholder="Найти по названию" />}
    {hidden > 0 && <Tabs label="Показать" value={view} onChange={setFilter} items={[{ id: 'all', label: 'Все', count: rows.length }, { id: 'active', label: 'Видны игрокам', count: rows.length - hidden }, { id: 'hidden', label: 'Скрыты', count: hidden }]} />}
    {error && <Alert>{error}</Alert>}
    {list.length ? <ul className={`${card} divide-y divide-[#EDF3FA] overflow-hidden`}>{list.map((r) => { const index = rows.indexOf(r); return <li key={r.id} className={`flex items-center gap-1 pr-2 ${r.is_active ? '' : 'bg-slate-50'}`}>
      <button onClick={() => setEdit(r)} className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left hover:bg-[#F7FAFD] sm:p-4">
        <span className={r.is_active ? '' : 'opacity-50'}><Preview entity={entity} row={r} /></span>
        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="min-w-0 break-words">{r[data.name]}</b>{r.rarity && r.rarity !== 'common' && <Pill tone={RARITY[r.rarity]}>{label(data, 'rarity', r.rarity)}</Pill>}{!r.is_active && <Pill><EyeOff size={11} />Скрыт</Pill>}</span>
          <span className="mt-0.5 block text-[13px] leading-snug text-slate-500"><Summary data={data} row={r} /></span></span></button>
      {data.sortable && whole && <span className="hidden flex-col sm:flex"><button disabled={busy || index === 0} aria-label="Выше" onClick={() => void move(r, -1)} className="grid h-8 w-9 place-items-center rounded-lg text-slate-500 hover:bg-[#EDF3FA] hover:text-[#3A6288] disabled:opacity-25"><ArrowUp size={15} /></button><button disabled={busy || index === rows.length - 1} aria-label="Ниже" onClick={() => void move(r, 1)} className="grid h-8 w-9 place-items-center rounded-lg text-slate-500 hover:bg-[#EDF3FA] hover:text-[#3A6288] disabled:opacity-25"><ArrowDown size={15} /></button></span>}
      <button disabled={busy || Boolean(r.system)} onClick={() => void act({ action: 'catalog_toggle', id: r.id })} className={iconBtn} title={r.system || (r.is_active ? 'Скрыть от игроков' : 'Показать игрокам')} aria-label={r.is_active ? 'Скрыть от игроков' : 'Показать игрокам'}>{r.system ? <Lock size={16} /> : r.is_active ? <Eye size={18} /> : <EyeOff size={18} />}</button>
      <button onClick={() => setEdit(r)} className={`${iconBtn} hidden sm:grid`} aria-label={`Изменить ${r[data.name]}`}><Pencil size={17} /></button></li>; })}</ul>
      : <div className={card}><Empty icon={<Dices size={22} />} title={rows.length ? 'Ничего не найдено' : 'Пока пусто'} /></div>}
    {edit && <CatalogEditor key={edit.id || 'new'} api={api} data={data} row={edit} position={data.sortable && whole && edit.id ? rows.findIndex((r) => r.id === edit.id) : -1} total={rows.length} onMove={(step) => { const row = rows.find((r) => r.id === edit.id); if (row) void move(row, step); }} onClose={() => setEdit(null)} onDelete={() => void remove(edit)} onSaved={async (message) => { setEdit(null); toast(message); await reload(); }} />}
  </div>;
}

const label = (data: Row, key: string, value: unknown) => data.fields.find((f: Row) => f.key === key)?.options?.find((o: Row) => String(o.value) === String(value))?.label || String(value);

function Summary({ data, row }: { data: Row; row: Row }) {
  const parts: string[] = [];
  if (data.price) parts.push(Number(row[data.price]) ? `${num(row[data.price])} костей` : 'бесплатно');
  if (row.coins_amount) parts.push(`${num(row.coins_amount)} монет${row.bonus_percent ? ` +${row.bonus_percent}%` : ''}`);
  if (row.task_type) parts.push(`${label(data, 'task_type', row.task_type)}: ${num(row.target_value)}`);
  if (row.min_rating !== undefined) parts.push(`рейтинг от ${num(row.min_rating)}`);
  const reward = [[row.reward_coins, 'монет'], [row.reward_dice, 'костей'], [row.reward_xp, 'опыта']].filter(([v]) => Number(v)).map(([v, word]) => `${num(v)} ${word}`).join(' и ');
  if (reward) parts.push(`${row.price_dice !== undefined ? 'друг получит' : 'награда'} ${reward}`);
  if (data.has_owners && row.owners) parts.push(`${data.owners_word}: ${num(row.owners)}`);
  return <>{parts.join(' · ')}</>;
}

const PIPS = [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]];
function Preview({ entity, row, big }: { entity: string; row: Row; big?: boolean }) {
  const size = big ? 'h-24 w-24' : 'h-12 w-12';
  if (entity === 'dice_skins') return <span className={`grid ${size} shrink-0 grid-cols-3 grid-rows-3 place-items-center rounded-[24%] border-2 ${big ? 'p-3.5' : 'p-1.5'}`} style={{ background: `linear-gradient(145deg, color-mix(in srgb, ${row.face_color} 82%, white), ${row.face_color} 55%, color-mix(in srgb, ${row.face_color} 82%, black))`, borderColor: row.edge_color, boxShadow: `0 ${big ? 8 : 3}px ${big ? 26 : 10}px color-mix(in srgb, ${row.glow_color} 45%, transparent)` }}>{PIPS.map(([y, x]) => <i key={`${y}${x}`} className="block aspect-square w-3/4 rounded-full" style={{ gridRow: y, gridColumn: x, background: row.pip_color }} />)}</span>;
  if (entity === 'nickname_colors') return <span className={`grid ${big ? 'h-20 w-56' : 'h-12 w-16 sm:w-24'} shrink-0 place-items-center overflow-hidden rounded-xl bg-[#1B1712]`}><b className={big ? 'text-2xl' : 'text-sm'} style={row.effect === 'solid' ? { color: row.hex_color } : { backgroundImage: `linear-gradient(100deg, ${row.hex_color}, ${row.secondary_color}, ${row.tertiary_color})`, backgroundClip: 'text', WebkitBackgroundClip: 'text', color: 'transparent' }}>Игрок</b></span>;
  if (entity === 'combo_gif_sets') return row.gifs?.[0] ? <img onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} src={row.gifs[0]} alt="" loading="lazy" className={`${size} shrink-0 rounded-xl bg-slate-100 object-cover`} /> : <span className={`grid ${size} shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-400`}><ImagePlus size={18} /></span>;
  if (entity === 'league_definitions') return <span className={`grid ${size} shrink-0 place-items-center rounded-2xl text-lg font-extrabold ${{ bronze: 'bg-orange-100 text-orange-800', silver: 'bg-slate-200 text-slate-700', gold: 'bg-amber-100 text-amber-800', elite: 'bg-sky-100 text-sky-800' }[row.css_class as string] || 'bg-violet-100 text-violet-800'}`}>{row.icon}</span>;
  return <span className={`grid ${size} shrink-0 place-items-center rounded-2xl bg-amber-50 text-amber-700`}><Coins size={big ? 32 : 20} /></span>;
}

function CatalogEditor({ api, data, row, position, total, onMove, onClose, onDelete, onSaved }: { api: AdminApi; data: Row; row: Row; position: number; total: number; onMove: (step: -1 | 1) => void; onClose: () => void; onDelete: () => void; onSaved: (message: string) => Promise<void> }) {
  const { toast, confirm } = useDialogs();
  const start: Row = Object.fromEntries(data.fields.map((f: Row) => [f.key, row.id ? row[f.key] : f.default ?? (f.type === 'bool' ? true : f.type === 'select' ? f.options[0]?.value : '')]));
  const [form, setForm] = useState<Row>(start);
  const [gifs, setGifs] = useState<string[]>(row.gifs || []);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const dirty = JSON.stringify(form) !== JSON.stringify(start) || JSON.stringify(gifs) !== JSON.stringify(row.gifs || []);
  const ownGifs = data.gifs && (!row.id || row.uploaded);
  const close = async () => { if (!dirty || await confirm({ title: 'Закрыть без сохранения?', text: 'Изменения пропадут.', ok: 'Закрыть' })) onClose(); };
  const save = async () => {
    const empty = data.fields.find((f: Row) => f.required && !String(form[f.key] ?? '').trim());
    if (empty) { setError(`Заполните поле «${empty.label}».`); return; }
    if (ownGifs && !gifs.length && (!row.id || form.is_active)) { setError('Добавьте хотя бы одну гифку.'); return; }
    setBusy('save'); setError('');
    try { const r = await api(ACTION, { method: 'POST', body: JSON.stringify({ action: 'catalog_save', entity: data.key, ...(row.id ? { id: row.id } : {}), row: form, ...(ownGifs && gifs.length ? { gifs } : {}) }) }); await onSaved(r.message); }
    catch (e) { setError((e as Error).message); setBusy(''); }
  };
  const upload = async (el: HTMLInputElement) => {
    const files = Array.from(el.files || []).slice(0, 3 - gifs.length); el.value = '';
    for (const file of files) {
      if (file.type !== 'image/gif') { setError('Нужен файл GIF.'); continue; }
      if (file.size > 5 * 1024 * 1024) { setError(`«${file.name}» больше 5 МБ.`); continue; }
      setBusy('gif'); setError('');
      try {
        const image = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Файл не читается')); reader.readAsDataURL(file); });
        const r = await api(ACTION, { method: 'POST', body: JSON.stringify({ action: 'gif_upload', image }) });
        setGifs((all) => (all.includes(r.url) ? all : [...all, r.url].slice(0, 3)));
      } catch (e) { setError((e as Error).message); toast('Гифка не загрузилась.', 'bad'); }
      finally { setBusy(''); }
    }
  };
  const looks = ['dice_skins', 'nickname_colors', 'league_definitions'].includes(data.key);
  return <Modal title={row.id ? row[data.name] : `Добавить ${data.one}`} subtitle={data.title} onClose={() => void close()} busy={busy === 'save'} footer={<>
    {row.id && !row.system && (!data.gifs || row.own) && <button aria-label="Удалить" className={`${btnDanger} mr-auto`} disabled={Boolean(busy)} onClick={onDelete}><Trash2 size={16} /><span className="hidden sm:inline">Удалить</span></button>}
    <button className={btnLine} disabled={Boolean(busy)} onClick={() => void close()}>Отмена</button><button className={btnMain} disabled={Boolean(busy) || (Boolean(row.id) && !dirty)} onClick={() => void save()}>{busy === 'save' && <Loader2 size={16} className="animate-spin" />}{row.id ? 'Сохранить' : 'Добавить'}</button></>}>
    <div className="space-y-4">
      {row.system && <Alert tone="info">{row.system} Удалить или скрыть его нельзя.</Alert>}
      {looks && <div className="grid min-h-32 place-items-center rounded-2xl bg-[#F1F6FC] p-4"><Preview entity={data.key} row={form} big /></div>}
      {data.gifs && <div><div className="mb-1.5 text-[13px] font-semibold text-slate-600">Гифки, от одной до трёх</div><div className="grid grid-cols-3 gap-2">{gifs.map((url) => <div key={url} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100"><img src={url} alt="" className="h-full w-full object-cover" />{ownGifs && <button type="button" aria-label="Убрать гифку" onClick={() => setGifs((all) => all.filter((g) => g !== url))} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-lg bg-white/90 text-red-600 shadow"><X size={16} /></button>}</div>)}
        {ownGifs && gifs.length < 3 && <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-[#C5D4EB] text-center text-xs font-semibold text-[#3A6288] hover:bg-[#F1F6FC]"><span className="grid justify-items-center gap-1">{busy === 'gif' ? <Loader2 className="animate-spin" /> : <ImagePlus />}GIF до 5 МБ</span><input type="file" accept="image/gif" multiple className="sr-only" disabled={Boolean(busy)} onChange={(e) => void upload(e.currentTarget)} /></label>}</div>
        {!ownGifs && <p className="mt-1.5 text-xs text-slate-500">Гифки готового набора не меняются. Чтобы поставить свои, добавьте новый набор.</p>}</div>}
      <div className="grid gap-4 sm:grid-cols-2">{data.fields.map((f: Row) => <PokerField key={f.key} field={f} value={form[f.key]} disabled={f.key === 'is_active' && Boolean(row.system)} onChange={(v) => setForm((x) => ({ ...x, [f.key]: v }))} />)}</div>
      {position >= 0 && <div className="flex items-center gap-2 rounded-xl bg-[#F7FAFD] p-2 pl-3 text-sm sm:hidden"><span className="flex-1">Место в списке: <b>{position + 1}</b></span><button type="button" className={iconBtn} disabled={position === 0} aria-label="Выше" onClick={() => onMove(-1)}><ArrowUp size={18} /></button><button type="button" className={iconBtn} disabled={position === total - 1} aria-label="Ниже" onClick={() => onMove(1)}><ArrowDown size={18} /></button></div>}
      {error && <Alert>{error}</Alert>}
    </div></Modal>;
}
