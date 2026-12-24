import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, ImageOff, Inbox, Plus, Trash2 } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import ResourceForm from './ResourceForm';
import { RESOURCES, type ResourceDef } from './resources';
import { Alert, Empty, Loading, Pill, SearchBox, Tabs } from './ui';
import { btnDanger, btnGood, btnLine, btnMain, card, iconBtn } from './uiStyles';

type Props = { kind: string; data: Row; api: AdminApi; onRefresh: () => Promise<void>; onChanged?: () => void };
const PAGE = 50;

export default function ResourcePanel({ kind, data, api, onRefresh, onChanged }: Props) {
  const resource: ResourceDef = RESOURCES[kind];
  const { confirm, toast } = useDialogs();
  const [remote, setRemote] = useState<Row | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [shown, setShown] = useState(PAGE);
  const [edit, setEdit] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);

  const pull = useCallback(() => {
    if (!resource.list) return Promise.resolve();
    return api(resource.list).then((r) => { setRemote({ rows: resource.resultKey ? r?.[resource.resultKey] : r }); setError(''); }, (e: Error) => setError(e.message));
  }, [api, resource]);
  useEffect(() => { void pull(); }, [pull]);
  const reload = async () => { await (resource.list ? pull() : onRefresh()); onChanged?.(); };

  const refs = useMemo<Row>(() => ({ categories: data.categories || [], subcategories: data.subcategories || [], suppliers: data.suppliers || [] }), [data]);
  const rows = useMemo<Row[]>(() => {
    const source: Row[] = resource.list ? (Array.isArray(remote?.rows) ? remote.rows : []) : data[resource.dataKey || ''] || [];
    const list = resource.filter ? source.filter(resource.filter) : source;
    if (kind !== 'vipProducts') return list;
    // У VIP-товаров те же категории и поставщики, что в обычном каталоге
    const names = (key: string) => new Map((refs[key] as Row[]).map((r) => [Number(r.id), r.name]));
    const c = names('categories'), s = names('subcategories'), p = names('suppliers');
    return list.map((r) => ({ ...r, category_name: [c.get(Number(r.category_id)), s.get(Number(r.subcategory_id))].filter(Boolean).join(' · '), supplier_name: p.get(Number(r.supplier_id)) || '' }));
  }, [resource, remote, data, kind, refs]);

  const ready = resource.list ? remote !== null : data[resource.dataKey || ''] !== undefined;
  const test = resource.filters?.find((f) => f.id === filter)?.test;
  const q = query.trim().toLowerCase();
  const list = rows.filter((r) => (!test || test(r)) && (!q || [resource.title(r), resource.text?.(r), ...(resource.meta?.(r) || [])].filter(Boolean).join(' ').toLowerCase().includes(q)));
  const opens = resource.items || (resource.fields.length > 0 && Boolean(resource.update) && resource.fields.some((f) => f.only !== 'create') && kind !== 'vipUsers');

  const patch = async (row: Row, body: Row, done: string) => {
    if (!resource.update) return;
    setBusy(true);
    // Ключ говорит серверу, какую версию товара видел админ: одобряется только она
    try { await api(resource.update(Number(row.id)), { method: 'PATCH', body: JSON.stringify(row.review_key ? { ...body, review_key: row.review_key } : body) }); await reload(); toast(done); }
    catch (e) { toast((e as Error).message, 'bad'); if (row.review_key) await reload(); }
    finally { setBusy(false); }
  };
  const toggle = async (row: Row) => {
    const rule = resource.toggle;
    if (!rule) return;
    const on = Boolean(row[rule.key]);
    const warning = on ? rule.ask?.(row) : null;
    if (warning && !await confirm({ title: `${rule.off}: ${resource.title(row)}?`, text: warning, ok: rule.off, danger: true })) return;
    await patch(row, { [rule.key]: !on }, on ? 'Готово, покупатели этого больше не видят.' : 'Готово, снова доступно.');
  };
  const remove = async (row: Row) => {
    if (!resource.remove || !await confirm({ title: `Удалить «${resource.title(row)}»?`, text: resource.removeText || resource.text?.(row) || 'Отменить удаление нельзя.', ok: 'Удалить', danger: true })) return;
    setBusy(true);
    try { await api(resource.remove(Number(row.id)), { method: 'DELETE' }); setEdit(null); await reload(); toast('Удалено.'); }
    catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };

  return <div className="space-y-4">
    {resource.hint && <p className="text-sm leading-snug text-slate-500">{resource.hint}</p>}
    <div className="flex gap-2">{(rows.length > 6 || !resource.create) && <SearchBox value={query} onChange={(v) => { setQuery(v); setShown(PAGE); }} placeholder="Найти" />}
      {resource.create && <button className={`${btnMain} ml-auto h-11 shrink-0`} onClick={() => setEdit({})} aria-label={`Добавить ${resource.one}`}><Plus size={17} /><span className={rows.length > 6 ? 'hidden sm:inline' : ''}>Добавить {resource.one}</span></button>}</div>
    {resource.filters && rows.length > 0 && <Tabs label="Показать" value={filter} onChange={(v) => { setFilter(v); setShown(PAGE); }} items={[{ id: 'all', label: 'Все', count: rows.length }, ...resource.filters.map((f) => ({ id: f.id, label: f.label, count: rows.filter(f.test).length }))]} />}
    {error && <Alert>{error}</Alert>}
    {!ready ? !error && <Loading /> : <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-adm-soft">{list.slice(0, shown).map((r) => {
      const pills = (resource.pills?.(r) || []).filter((p): p is Exclude<typeof p, false> => Boolean(p));
      const meta = (resource.meta?.(r) || []).filter(Boolean).join(' · ');
      const body = <>{resource.image && <Thumb url={r.image_url} />}
        <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><b className="min-w-0 break-words">{resource.title(r)}</b>{pills.map(([label, tone]) => <Pill key={label} tone={tone}>{label}</Pill>)}</span>
          {resource.text && <span className="mt-0.5 block whitespace-pre-wrap break-words text-[15px] leading-snug text-slate-700">{resource.text(r)}</span>}
          {meta && <span className={`mt-0.5 text-[13px] leading-snug text-slate-500 ${resource.text ? 'block' : 'line-clamp-2'}`}>{meta}</span>}
          {resource.price && <b className="mt-1 block tabular-nums sm:hidden">{resource.price(r)}</b>}</span>
        {resource.price && <b className="hidden shrink-0 tabular-nums sm:block">{resource.price(r)}</b>}</>;
      return <li key={r.id} className={`flex flex-wrap items-center gap-1 pr-2 sm:flex-nowrap ${resource.toggle && !r[resource.toggle.key] ? 'bg-slate-50' : ''}`}>
        {opens ? <button onClick={() => setEdit(r)} className="flex min-w-0 flex-1 items-center gap-3 p-3.5 text-left hover:bg-adm-pale sm:p-4">{body}</button> : <div className="flex min-w-0 flex-1 items-center gap-3 p-3.5 sm:p-4">{body}</div>}
        {resource.quick?.filter((x) => x.show(r)).map((x) => <button key={x.label} disabled={busy} className={x.tone === 'good' ? btnGood : btnDanger} onClick={() => void (async () => { if (!x.reason || await confirm({ title: `${x.label}: ${resource.title(r)}?`, text: x.reason, ok: x.label, danger: x.tone === 'danger' })) await patch(r, x.body, x.done); })()}>{x.label}</button>)}
        {resource.toggle && <button disabled={busy} onClick={() => void toggle(r)} className={iconBtn} title={r[resource.toggle.key] ? resource.toggle.off : resource.toggle.on} aria-label={`${r[resource.toggle.key] ? resource.toggle.off : resource.toggle.on}: ${resource.title(r)}`}>{r[resource.toggle.key] ? <Eye size={18} /> : <EyeOff size={18} />}</button>}
        {resource.remove && !opens && <button disabled={busy} onClick={() => void remove(r)} className={iconBtn} title="Удалить" aria-label={`Удалить: ${resource.title(r)}`}><Trash2 size={17} /></button>}</li>;
    })}</ul> : <Empty icon={<Inbox size={22} />} title={rows.length ? 'Ничего не найдено' : resource.empty || 'Пока пусто'} />}
      {list.length > shown && <div className="border-t border-adm-soft p-3 text-center"><button className={btnLine} onClick={() => setShown((v) => v + PAGE)}>Показать ещё</button></div>}</div>}
    {edit && <ResourceForm key={edit.id || 'new'} api={api} resource={resource} row={edit} refs={refs} onClose={() => setEdit(null)} onDelete={resource.remove && edit.id ? () => void remove(edit) : undefined} onSaved={async (message) => { setEdit(null); await reload(); toast(message); }} onPhotos={() => void reload()} />}
  </div>;
}

function Thumb({ url }: { url?: string | null }) {
  const [broken, setBroken] = useState(false);
  return url && !broken ? <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} className="h-14 w-14 shrink-0 rounded-xl border border-adm-soft bg-white object-contain" /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-adm-hover text-slate-300"><ImageOff size={18} /></span>;
}
