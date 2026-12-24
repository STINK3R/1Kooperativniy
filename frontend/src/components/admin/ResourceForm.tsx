import { useEffect, useState } from 'react';
import { FileAudio, ImagePlus, Loader2, Star, Trash2, X } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import type { ResourceDef, ResourceField } from './resources';
import { Alert, Field, Modal, Pill, Toggle } from './ui';
import { uploadFile } from './upload';
import { area, btnDanger, btnLine, btnMain, dateLabel, input, money, orderItems, unescapeHtml } from './uiStyles';

type Props = { api: AdminApi; resource: ResourceDef; row: Row; refs: Row; onClose: () => void; onDelete?: () => void; onSaved: (message: string) => Promise<void>; onPhotos: () => void };

const pad = (n: number) => String(n).padStart(2, '0');
const dayOf = (value: unknown) => { const d = new Date(String(value || '')); return value && !Number.isNaN(d.getTime()) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : ''; };

function startValue(field: ResourceField, row: Row): unknown {
  if (!row.id) return field.initial ?? (field.type === 'boolean' ? false : '');
  const value = row[field.key];
  if (field.type === 'boolean') return Boolean(value);
  if (field.type === 'date') return dayOf(value);
  if (field.type === 'number') return value === null || value === undefined ? '' : String(Number(value));
  return value === null || value === undefined ? '' : String(value);
}

function toServer(field: ResourceField, value: unknown): unknown {
  if (field.type === 'boolean') return Boolean(value);
  const text = String(value ?? '').trim();
  if (text === '') return null;
  // «Последний день» действует до полуночи, а не до его начала
  if (field.type === 'date') return new Date(`${text}T23:59:59`).toISOString();
  if (field.type === 'number' || field.from) return Number(text.replace(',', '.'));
  return text;
}

export default function ResourceForm({ api, resource, row, refs, onClose, onDelete, onSaved, onPhotos }: Props) {
  const { confirm } = useDialogs();
  const fields = resource.fields.filter((f) => (row.id ? f.only !== 'create' : f.only !== 'edit') && !(resource.photos && row.id && f.type === 'image'));
  const [start] = useState<Row>(() => Object.fromEntries(fields.map((f) => [f.key, startValue(f, row)])));
  const [form, setForm] = useState<Row>(start);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const set = (key: string, value: unknown) => setForm((f) => ({ ...f, [key]: value, ...(key === 'category_id' && 'subcategory_id' in f ? { subcategory_id: '' } : {}) }));
  const visible = fields.filter((f) => !f.when || f.when(form));
  const changed = fields.filter((f) => String(form[f.key] ?? '') !== String(start[f.key] ?? ''));
  const dirty = changed.length > 0;
  const close = async () => { if (!dirty || await confirm({ title: 'Закрыть без сохранения?', text: 'Изменения пропадут.', ok: 'Закрыть' })) onClose(); };

  const save = async () => {
    for (const f of visible) {
      const text = String(form[f.key] ?? '').trim();
      if (f.required && f.type !== 'boolean' && !text) { setError(`Заполните поле «${f.label}».`); return; }
      if (f.type === 'number' && text) { const n = Number(text.replace(',', '.')); if (!Number.isFinite(n) || (f.min !== undefined && n < f.min)) { setError(`Поле «${f.label}»: нужно число${f.min !== undefined ? ` от ${f.min}` : ''}.`); return; } }
    }
    const rule = resource.toggle;
    if (row.id && rule && start[rule.key] && !form[rule.key]) {
      const warning = rule.ask?.(row);
      if (warning && !await confirm({ title: `${rule.off}?`, text: warning, ok: rule.off, danger: true })) return;
    }
    setBusy('save'); setError('');
    try {
      // При правке уходит только изменённое: лишние поля могли бы заново запустить письма и отмены
      const send = row.id ? changed : visible.filter((f) => f.type === 'boolean' || String(form[f.key] ?? '').trim() !== '');
      const body: Row = Object.fromEntries(send.map((f) => [f.key, toServer(f, form[f.key])]));
      if (row.review_key) body.review_key = row.review_key;
      const path = row.id ? resource.update?.(Number(row.id)) : resource.create;
      if (!path) throw new Error('Эту запись нельзя изменить');
      const result = await api(path, { method: row.id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
      if (result?.error) throw new Error(result.error);
      await onSaved(row.id ? 'Сохранено.' : 'Добавлено.');
    } catch (e) { setError((e as Error).message); setBusy(''); }
  };
  const upload = async (field: ResourceField, el: HTMLInputElement) => {
    const file = el.files?.[0]; el.value = '';
    if (!file) return;
    const audio = field.type === 'audio';
    if (file.size > (audio ? 50 : 15) * 1024 * 1024) { setError(audio ? 'Аудио больше 50 МБ.' : 'Фото больше 15 МБ.'); return; }
    setBusy(field.key); setError('');
    try {
      const url = await uploadFile(api, file, audio ? 'music' : 'admin_product');
      setForm((f) => ({ ...f, [field.key]: url }));
      if (audio) {
        const player = new Audio(URL.createObjectURL(file));
        player.onloadedmetadata = () => { const s = Math.round(player.duration); URL.revokeObjectURL(player.src); if (Number.isFinite(s)) setForm((f) => (f.duration ? f : { ...f, duration: `${Math.floor(s / 60)}:${pad(s % 60)}` })); };
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  };
  const optionsOf = (f: ResourceField): Array<[string, string]> => {
    const list: Array<[string, string]> = f.from ? ((refs[f.from] || []) as Row[]).filter((r) => f.from !== 'subcategories' || Number(r.category_id) === Number(form.category_id)).map((r) => [String(r.id), String(r.name)]) : f.options || [];
    const value = String(form[f.key] ?? '');
    // Старое значение, которого нет в списке, не должно пропасть при сохранении
    const known = !value || list.some(([key]) => key === value) ? list : [...list, [value, f.from ? `Запись №${value} (удалена)` : value] as [string, string]];
    return f.from ? [['', f.required ? 'Выберите' : 'Не выбрано'], ...known] : known;
  };

  const control = (f: ResourceField) => {
    const value = String(form[f.key] ?? '');
    if (f.type === 'boolean') return <div key={f.key} className="sm:col-span-2"><Toggle label={f.label} hint={f.hint} checked={Boolean(form[f.key])} onChange={(v) => set(f.key, v)} /></div>;
    if (f.type === 'image' || f.type === 'audio') return <div key={f.key} className="sm:col-span-2"><div className="mb-1.5 text-[13px] font-semibold text-slate-600">{f.label}{f.required ? ' *' : ''}</div><div className="flex items-center gap-3">
      {value && f.type === 'image' && <span className="relative"><img src={value} alt="" className="h-24 w-24 rounded-xl border border-adm-line object-contain" /><button type="button" aria-label="Убрать фото" onClick={() => set(f.key, '')} className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full border border-adm-line bg-white text-red-600 shadow-sm"><X size={14} /></button></span>}
      {value && f.type === 'audio' && <audio controls src={value} className="h-10 min-w-0 flex-1" />}
      <label className={`${btnLine} min-h-11 cursor-pointer`}>{busy === f.key ? <Loader2 size={17} className="animate-spin" /> : f.type === 'image' ? <ImagePlus size={17} /> : <FileAudio size={17} />}{value ? 'Заменить' : f.type === 'image' ? 'Загрузить фото' : 'Загрузить файл'}<input type="file" className="sr-only" disabled={Boolean(busy)} accept={f.type === 'image' ? 'image/jpeg,image/png,image/gif,image/webp' : '.mp3,.wav,.ogg,.flac'} onChange={(e) => void upload(f, e.currentTarget)} /></label></div></div>;
    return <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} hint={f.hint} wide={f.type === 'textarea' || (f.required && f.key === 'name')}>
      {f.type === 'select' ? <select className={input} value={value} onChange={(e) => set(f.key, e.target.value)}>{optionsOf(f).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        : f.type === 'textarea' ? <textarea className={area} rows={4} value={value} onChange={(e) => set(f.key, e.target.value)} />
          : <input className={input} type={f.type === 'date' ? 'date' : f.type === 'password' ? 'password' : 'text'} inputMode={f.type === 'number' ? 'decimal' : undefined} autoComplete={f.type === 'password' ? 'new-password' : 'off'} placeholder={f.placeholder} value={value} onChange={(e) => set(f.key, e.target.value)} />}</Field>;
  };

  return <Modal title={row.id ? resource.title(row) : `Добавить ${resource.one}`} onClose={() => void close()} busy={busy === 'save'} footer={fields.length || onDelete ? <>
    {onDelete && <button className={`${btnDanger} mr-auto`} disabled={Boolean(busy)} onClick={onDelete} aria-label="Удалить"><Trash2 size={16} /><span className="hidden sm:inline">Удалить</span></button>}
    <button className={btnLine} disabled={Boolean(busy)} onClick={() => void close()}>Отмена</button>
    {fields.length > 0 && <button className={btnMain} disabled={Boolean(busy) || (Boolean(row.id) && !dirty)} onClick={() => void save()}>{busy === 'save' && <Loader2 size={16} className="animate-spin" />}{row.id ? 'Сохранить' : 'Добавить'}</button>}</> : undefined}>
    <div className="space-y-5">
      {resource.items && row.id && <OrderBody resource={resource} row={row} />}
      {resource.pictures && row.id && <Pictures urls={resource.pictures(row)} />}
      {resource.photos && row.id && <Photos api={api} product={row} onChanged={onPhotos} />}
      {visible.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{visible.map(control)}</div>}
      {resource.usages && row.id && <Usages api={api} id={Number(row.id)} />}
      {error && <Alert>{error}</Alert>}
    </div></Modal>;
}

/** Все фото товара: одобряются вместе с текстом, поэтому видны до решения. */
function Pictures({ urls }: { urls: string[] }) {
  if (!urls.length) return <p className="text-sm text-slate-500">Фото нет.</p>;
  return <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{urls.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" title="Открыть крупно" className="aspect-square overflow-hidden rounded-xl border border-adm-line bg-white"><img src={u} alt={`Фото ${i + 1} из ${urls.length}`} loading="lazy" className="h-full w-full object-contain" /></a>)}</div>;
}

function OrderBody({ resource, row }: { resource: ResourceDef; row: Row }) {
  const items = orderItems(row.items);
  return <div className="space-y-3"><div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">{(resource.pills?.(row) || []).map((p) => p && <Pill key={p[0]} tone={p[1]}>{p[0]}</Pill>)}<span>{(resource.meta?.(row) || []).filter(Boolean).join(' · ')}</span></div>
    {row.address && <p className="text-sm text-slate-600">{unescapeHtml(row.address)}</p>}
    <ul className="divide-y divide-adm-soft rounded-2xl border border-adm-line">{items.map((i, n) => <li key={n} className="flex items-baseline gap-3 px-4 py-2.5 text-sm"><span className="min-w-0 flex-1">{unescapeHtml(i.name)}{i.variant_comment ? <span className="block text-[13px] text-slate-500">Уточнение: {unescapeHtml(i.variant_comment)}</span> : null}</span><span className="shrink-0 text-slate-500">{i.qty || 1} ×</span><span className="shrink-0 font-semibold tabular-nums">{money(i.price)}</span></li>)}
      <li className="flex justify-between bg-adm-pale px-4 py-3 font-extrabold"><span>Итого</span><span className="tabular-nums">{money(row.total)}</span></li></ul></div>;
}

function Usages({ api, id }: { api: AdminApi; id: number }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { let live = true; api(`/api/admin/promo-codes/${id}/usages`).then((r) => { if (live) setRows(Array.isArray(r) ? r : []); }).catch(() => { if (live) setRows([]); }); return () => { live = false; }; }, [api, id]);
  if (!rows?.length) return null;
  return <section><h3 className="mb-2 font-extrabold">Кто применил</h3><ul className="max-h-56 divide-y divide-adm-soft overflow-y-auto rounded-2xl border border-adm-line text-sm">{rows.map((u) => <li key={u.id} className="flex justify-between gap-3 px-4 py-2.5"><span className="min-w-0 truncate"><b>{unescapeHtml(u.user_name) || 'Участник'}</b>{u.order_id ? ` · заказ №${u.order_id}` : ''}</span><span className="shrink-0 text-slate-500">{dateLabel(u.used_at)}</span></li>)}</ul></section>;
}

/** До семи фото товара; первое или отмеченное звездой видно в каталоге. */
function Photos({ api, product, onChanged }: { api: AdminApi; product: Row; onChanged: () => void }) {
  const { toast, confirm } = useDialogs();
  const path = `/api/admin/products/${product.id}/images`;
  const [photos, setPhotos] = useState<Row[] | null>(null);
  const [cover, setCover] = useState<string>(product.image_url || '');
  const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; api(path).then((r) => { if (live) setPhotos(Array.isArray(r) ? r : []); }).catch(() => { if (live) setPhotos([]); }); return () => { live = false; }; }, [api, path]);
  const list = photos || [];
  // Обложка старых товаров записана в самом товаре и в галерею не занесена
  const legacy = Boolean(cover) && !list.some((p) => p.url === cover);
  const refresh = async (main?: string) => { const next: Row[] = await api(path); setPhotos(next); setCover(main ?? (next.find((p) => p.is_main)?.url || '')); onChanged(); };
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(false); } };
  const add = (el: HTMLInputElement) => { const files = Array.from(el.files || []).slice(0, 7 - list.length - (legacy ? 1 : 0)); el.value = ''; void run(async () => {
    let main = cover;
    if (legacy && files.length) await api(path, { method: 'POST', body: JSON.stringify({ url: cover, is_main: true }) });
    for (const file of files) {
      if (file.size > 15 * 1024 * 1024) { toast(`«${file.name}» больше 15 МБ.`, 'bad'); continue; }
      const url = await uploadFile(api, file, 'admin_product');
      await api(path, { method: 'POST', body: JSON.stringify({ url, is_main: !main }) });
      main = main || url;
    }
    await refresh(main);
  }); };
  const drop = async (photo: Row) => { if (await confirm({ title: 'Удалить фото?', ok: 'Удалить', danger: true })) await run(async () => { await api(`/api/admin/product-images/${photo.id}`, { method: 'DELETE' }); await refresh(); }); };
  const dropLegacy = async () => { if (await confirm({ title: 'Удалить фото?', ok: 'Удалить', danger: true })) await run(async () => { await api(`/api/admin/products/${product.id}`, { method: 'PATCH', body: JSON.stringify({ image_url: null }) }); await refresh(''); }); };
  const tile = 'relative aspect-square overflow-hidden rounded-xl border border-adm-line bg-white';
  const corner = 'absolute top-1 grid h-8 w-8 place-items-center rounded-lg bg-white/90 shadow-sm disabled:opacity-60';
  return <section><div className="mb-1.5 text-[13px] font-semibold text-slate-600">Фото{list.length > 1 ? ', звезда отмечает обложку' : ''}</div><div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
    {legacy && <div className={tile}><img src={cover} alt="" className="h-full w-full object-contain" /><button type="button" disabled={busy} aria-label="Удалить фото" className={`${corner} right-1 text-red-600`} onClick={() => void dropLegacy()}><X size={15} /></button></div>}
    {list.map((p) => <div key={p.id} className={tile}><img src={p.url} alt="" className="h-full w-full object-contain" />
      <button type="button" disabled={busy || p.is_main} aria-label={p.is_main ? 'Обложка' : 'Сделать обложкой'} className={`${corner} left-1 ${p.is_main ? 'text-amber-500' : 'text-slate-400'}`} onClick={() => void run(async () => { await api(`/api/admin/product-images/${p.id}/set-main`, { method: 'POST' }); await refresh(p.url); })}><Star size={15} fill={p.is_main ? 'currentColor' : 'none'} /></button>
      <button type="button" disabled={busy} aria-label="Удалить фото" className={`${corner} right-1 text-red-600`} onClick={() => void drop(p)}><X size={15} /></button></div>)}
    {photos && list.length + (legacy ? 1 : 0) < 7 && <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-adm-border text-adm-text hover:bg-adm-hover"><span className="grid justify-items-center gap-1 text-xs font-semibold">{busy ? <Loader2 className="animate-spin" /> : <ImagePlus />}Добавить</span><input type="file" accept="image/jpeg,image/png,image/gif,image/webp" multiple className="sr-only" disabled={busy} onChange={(e) => add(e.currentTarget)} /></label>}
  </div></section>;
}
