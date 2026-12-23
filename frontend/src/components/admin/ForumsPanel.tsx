import { useState } from 'react';
import { ArrowLeft, MessageSquare, RefreshCw, Trash2 } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Alert, Empty, Loading } from './ui';
import { btnDanger, btnLine, card, dateLabel, iconBtn, num, plural, unescapeHtml } from './uiStyles';
import { useLoad } from './useLoad';

/** Эти форумы есть всегда: сервер создаёт их заново. */
const PERMANENT = new Set(['general', 'social', 'vip_general', 'vip_social', 'vip_local']);
const posts = (n: number) => `${num(n)} ${plural(n, 'сообщение', 'сообщения', 'сообщений')}`;

export default function ForumsPanel({ api }: { api: AdminApi }) {
  const { data, error, reload } = useLoad<Row[]>(api, '/api/admin/forums');
  const [openId, setOpenId] = useState<number | null>(null);
  const forums = Array.isArray(data) ? data : [];
  const active = forums.find((f) => f.id === openId);
  if (active) return <Forum key={active.id} api={api} forum={active} onBack={() => { setOpenId(null); void reload(); }} />;
  return <section className="space-y-4">
    <div className="flex items-center gap-3"><p className="min-w-0 flex-1 text-sm leading-snug text-slate-500">Местные форумы появляются сами, когда участник заходит со своим адресом.</p>
      <button type="button" onClick={() => void reload()} className={`${iconBtn} border border-[#C5D4EB] bg-white`} aria-label="Обновить"><RefreshCw size={16} /></button></div>
    {error && <Alert>{error}</Alert>}
    {!data ? !error && <Loading /> : <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{forums.map((f) => <button key={f.id} type="button" onClick={() => setOpenId(f.id)} className={`${card} flex min-h-16 items-center gap-3 p-4 text-left transition hover:border-[#9FBCE0] hover:shadow-sm`}>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-[#4A86BC]"><MessageSquare size={18} /></span>
      <span className="min-w-0"><b className="block truncate">{unescapeHtml(f.name)}</b><span className="text-[13px] text-slate-500">{Number(f.post_count) ? posts(Number(f.post_count)) : 'пока пусто'}</span></span></button>)}</div>}
  </section>;
}

function Forum({ api, forum, onBack }: { api: AdminApi; forum: Row; onBack: () => void }) {
  const { confirm, toast } = useDialogs();
  const { data, setData, error, reload } = useLoad<Row[]>(api, `/api/admin/forums/${forum.id}/posts`);
  const rows = Array.isArray(data) ? data : [];
  const removePost = async (post: Row) => {
    if (!await confirm({ title: 'Удалить сообщение?', text: 'Вернуть его не получится.', ok: 'Удалить', danger: true })) return;
    try { await api(`/api/admin/forums/posts/${post.id}`, { method: 'DELETE' }); setData((all) => (all || []).filter((p) => p.id !== post.id)); toast('Сообщение удалено'); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };
  const removeForum = async () => {
    if (!await confirm({ title: `Удалить форум «${unescapeHtml(forum.name)}»?`, text: rows.length ? 'Вместе с ним удалятся все сообщения.' : undefined, ok: 'Удалить форум', danger: true })) return;
    try { await api(`/api/admin/forums/${forum.id}`, { method: 'DELETE' }); toast('Форум удалён'); onBack(); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={onBack} className={btnLine}><ArrowLeft size={16} /> Все форумы</button><span className="flex-1" />
      {!PERMANENT.has(String(forum.address_key)) && <button type="button" onClick={() => void removeForum()} className={btnDanger}><Trash2 size={15} /> Удалить форум</button>}
      <button type="button" onClick={() => void reload()} className={`${iconBtn} border border-[#C5D4EB] bg-white`} aria-label="Обновить"><RefreshCw size={16} /></button></div>
    <div><h2 className="text-lg font-extrabold">{unescapeHtml(forum.name)}</h2><p className="text-sm text-slate-500">{rows.length ? `${posts(rows.length)}${rows.length === 200 ? ', показаны последние' : ''}` : unescapeHtml(forum.description)}</p></div>
    {error && <Alert>{error}</Alert>}
    {!data ? !error && <Loading /> : <div className={`${card} divide-y divide-[#EEF3FA]`}>{rows.length ? rows.map((p) => <article key={p.id} className="flex gap-3 p-4">
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline gap-x-2"><b>{unescapeHtml(p.user_name || p.author_name) || 'Участник'}</b><time className="text-xs text-slate-500">{dateLabel(p.created_at)}</time></div>
        <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">{unescapeHtml(p.text || p.content)}</p>
        {Array.isArray(p.images) && p.images.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{p.images.map((url: string) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Вложение" loading="lazy" className="h-28 rounded-xl border border-[#E5EDF7] object-cover" /></a>)}</div>}</div>
      <button type="button" onClick={() => void removePost(p)} className={`${iconBtn} hover:bg-red-50 hover:text-red-700`} aria-label="Удалить сообщение"><Trash2 size={16} /></button></article>)
      : <Empty icon={<MessageSquare size={22} />} title="Сообщений пока нет" />}</div>}
  </section>;
}
