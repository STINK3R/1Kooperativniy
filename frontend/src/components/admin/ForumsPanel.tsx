import { useCallback, useEffect, useState } from 'react';
import { Loader2, MessageSquare, RefreshCw, Trash2 } from 'lucide-react';
import type { Row, AdminApi } from './types';

type Props = { api: AdminApi };

export default function ForumsPanel({ api }: Props) {
  const [forums, setForums] = useState<Row[]>([]);
  const [posts, setPosts] = useState<Row[]>([]);
  const [active, setActive] = useState<Row | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const loadForums = useCallback(async () => {
    setLoading(true); setError('');
    try { const rows = await api('/api/admin/forums'); setForums(Array.isArray(rows) ? rows : []); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [api]);
  useEffect(() => { void loadForums(); }, [loadForums]);
  const open = async (forum: Row) => {
    setActive(forum); setLoading(true); setError('');
    try { const rows = await api(`/api/admin/forums/${forum.id}/posts`); setPosts(Array.isArray(rows) ? rows : []); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  };
  const removePost = async (post: Row) => {
    if (!window.confirm('Удалить это сообщение форума?')) return;
    try { await api(`/api/admin/forums/posts/${post.id}`, { method: 'DELETE' }); setPosts((all) => all.filter((item) => item.id !== post.id)); setForums((all) => all.map((f) => f.id === active?.id ? { ...f, post_count: Math.max(0, Number(f.post_count || 0) - 1) } : f)); }
    catch (e) { setError((e as Error).message); }
  };
  return <section className="rounded-2xl border border-[#C5D4EB] bg-white shadow-sm">
    <div className="flex items-center justify-between border-b border-[#E5EDF7] p-4"><div><h2 className="font-extrabold">Модерация форума</h2><p className="text-sm text-slate-500">Откройте форум, чтобы проверить и при необходимости удалить публикацию.</p></div><button onClick={() => void (active ? open(active) : loadForums())} className="grid h-10 w-10 place-items-center rounded-xl border border-[#C5D4EB] text-[#42688B] hover:bg-[#EDF3FA]" title="Обновить"><RefreshCw size={16} /></button></div>
    {error && <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {active ? <><div className="flex items-center gap-3 border-b border-[#E5EDF7] px-4 py-3"><button onClick={() => { setActive(null); setPosts([]); }} className="rounded-lg border border-[#C5D4EB] px-3 py-2 text-sm font-semibold text-[#42688B]">Все форумы</button><h3 className="font-bold">{active.name}</h3><span className="text-sm text-slate-500">{posts.length} публикаций</span></div>
      {loading ? <div className="grid min-h-32 place-items-center text-[#6BA5D7]"><Loader2 className="animate-spin" /></div> : <div className="divide-y divide-slate-100">{posts.length ? posts.map((post) => <article key={post.id} className="flex gap-3 p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#EDF3FA] text-[#42688B]"><MessageSquare size={17} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><b>{post.user_name || post.author_name || 'Участник'}</b><time className="text-xs text-slate-400">{post.created_at ? new Date(post.created_at).toLocaleString('ru-RU') : ''}</time></div><p className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-700">{post.text || post.content || ''}</p>{Array.isArray(post.images) && post.images.map((url: string) => <img key={url} src={url} alt="Вложение" className="mt-2 max-h-48 rounded-xl border border-slate-100 object-contain" />)}</div><button onClick={() => void removePost(post)} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-red-500 hover:bg-red-50" title="Удалить публикацию"><Trash2 size={16} /></button></article>) : <div className="p-10 text-center text-slate-500">Публикаций нет</div>}</div>}</>
      : loading ? <div className="grid min-h-32 place-items-center text-[#6BA5D7]"><Loader2 className="animate-spin" /></div> : <div className="grid gap-3 p-4 sm:grid-cols-2">{forums.map((forum) => <button key={forum.id} onClick={() => void open(forum)} className="flex items-center gap-3 rounded-2xl border border-[#C5D4EB] p-4 text-left transition hover:border-[#6BA5D7] hover:bg-[#F7FAFD]"><span className="grid h-11 w-11 place-items-center rounded-xl bg-[#EDF3FA] text-[#42688B]"><MessageSquare size={18} /></span><span className="min-w-0 flex-1"><b className="block truncate">{forum.name}</b><small className="text-slate-500">{Number(forum.post_count || 0)} публикаций</small></span></button>)}</div>}
  </section>;
}
