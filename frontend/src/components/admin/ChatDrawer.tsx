import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, MessageCircle, Paperclip, SendHorizontal, Trash2, X } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Empty, Loading } from './ui';
import { dateLabel, iconBtn, input, unescapeHtml } from './uiStyles';

type Props = { api: AdminApi; kind: 'order' | 'ticket'; thread: Row; onClose: () => void; onChanged: () => void };

function safeImages(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((x): x is string => typeof x === 'string' && x.startsWith('/uploads/'));
  if (typeof value !== 'string') return [];
  try { return safeImages(JSON.parse(value)); } catch { return []; }
}

/** Переписка по заказу или обращению: на телефоне во весь экран, на компьютере справа. */
export default function ChatDrawer({ api, kind, thread, onClose, onChanged }: Props) {
  const { confirm, toast } = useDialogs();
  const id = Number(kind === 'order' ? thread.order_id ?? thread.id : thread.id);
  const [messages, setMessages] = useState<Row[] | null>(null);
  const [status, setStatus] = useState<string>(thread.status || 'open');
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement | null>(null);
  const read = kind === 'order' ? `/api/admin/orders/${id}/messages` : `/api/support/tickets/${id}/messages`;

  const load = useCallback(async () => {
    const result = await api(read);
    const rows: Row[] = kind === 'order' ? result.messages || [] : Array.isArray(result) ? result : [];
    setMessages((old) => (old && old.length === rows.length ? old : rows));
  }, [api, kind, read]);
  useEffect(() => {
    let live = true;
    const pull = (first: boolean) => { load().then(() => { if (live && first) onChanged(); }).catch((e: Error) => { if (live && first) { setMessages([]); toast(e.message, 'bad'); } }); };
    pull(true);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') pull(false); }, 10000);
    return () => { live = false; window.clearInterval(timer); };
    // Переписка открывается один раз на заказ или обращение
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages]);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-admin-modal]')) onClose(); };
    document.addEventListener('keydown', key);
    return () => { document.body.style.overflow = overflow; document.removeEventListener('keydown', key); };
  }, [onClose]);

  const send = async () => {
    const body = text.trim();
    if ((!body && !files.length) || busy) return;
    setBusy(true);
    try {
      const item = await api(read, { method: 'POST', body: JSON.stringify({ text: body, images: files, sender_name: 'Администратор' }) });
      setMessages((all) => [...(all || []), item]); setText(''); setFiles([]); onChanged();
    } catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };
  const attach = async (el: HTMLInputElement) => {
    const picked = Array.from(el.files || []).slice(0, Math.max(0, 4 - files.length));
    el.value = '';
    for (const file of picked) {
      const video = file.type.startsWith('video/');
      if (!file.type.startsWith('image/') && !video) { toast('Можно прикрепить фото или видео.', 'bad'); continue; }
      if (file.size > (video ? 50 : 10) * 1024 * 1024) { toast(video ? 'Видео больше 50 МБ.' : 'Фото больше 10 МБ.', 'bad'); continue; }
      const form = new FormData(); form.append('file', file); form.append('prefix', 'order_chat');
      setBusy(true);
      try { const r = await api('/api/admin/upload', { method: 'POST', body: form }); if (typeof r.url === 'string' && r.url.startsWith('/uploads/')) setFiles((all) => [...all, r.url].slice(0, 4)); }
      catch (e) { toast((e as Error).message || `Не удалось загрузить ${file.name}`, 'bad'); }
      finally { setBusy(false); }
    }
  };
  const remove = async (message: Row) => {
    if (!await confirm({ title: 'Удалить сообщение?', text: 'Оно пропадёт и у покупателя.', ok: 'Удалить', danger: true })) return;
    try { await api(kind === 'order' ? `/api/admin/order-messages/${message.id}` : `/api/admin/support/messages/${message.id}`, { method: 'DELETE' }); setMessages((all) => (all || []).filter((m) => m.id !== message.id)); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };
  const move = async (next: string) => {
    const before = status; setStatus(next);
    try { await api(`/api/admin/support/tickets/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) }); onChanged(); toast(next === 'closed' ? 'Обращение закрыто.' : 'Статус сохранён.'); }
    catch (e) { setStatus(before); toast((e as Error).message, 'bad'); }
  };

  return <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 motion-safe:animate-[adminFade_.18s_ease-out]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label={kind === 'order' ? `Чат по заказу ${id}` : 'Обращение'} className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
      <header className="flex items-center gap-2 border-b border-[#E5EDF7] p-3"><button onClick={onClose} className={iconBtn} aria-label="Назад"><ArrowLeft size={19} /></button>
        <div className="min-w-0 flex-1"><div className="truncate font-extrabold">{kind === 'order' ? `Заказ №${id}` : unescapeHtml(thread.subject)}</div><div className="truncate text-xs text-slate-500">{unescapeHtml(thread.full_name || thread.user_name)}</div></div>
        {kind === 'ticket' && <select aria-label="Статус обращения" value={status} onChange={(e) => void move(e.target.value)} className={`${input} h-10 !w-auto`}><option value="open">Открыто</option><option value="in_progress">В работе</option><option value="closed">Закрыто</option></select>}</header>
      <div className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-[#F4F7FB] p-4">{messages === null ? <Loading /> : messages.length ? messages.map((m) => { const mine = m.sender_type === 'admin'; return <div key={m.id} className={`group flex items-end gap-1 ${mine ? 'justify-end' : ''}`}>
        {mine && <button onClick={() => void remove(m)} aria-label="Удалить сообщение" className="rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>}
        <div className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-sm ${mine ? 'rounded-br-md bg-[#3D6E9C] text-white' : 'rounded-bl-md bg-white'}`}>
          <div className={`mb-0.5 text-[11px] font-bold ${mine ? 'text-white/75' : 'text-slate-500'}`}>{unescapeHtml(m.sender_name) || (mine ? 'Администратор' : 'Покупатель')} · {dateLabel(m.created_at)}</div>
          <div className="whitespace-pre-wrap break-words text-[15px] leading-snug">{unescapeHtml(m.text)}</div>
          {safeImages(m.images).map((url) => /\.(mp4|webm|mov)$/i.test(url) ? <video key={url} src={url} controls playsInline className="mt-2 max-h-64 rounded-lg" /> : <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Вложение" className="mt-2 max-h-56 rounded-lg object-contain" /></a>)}</div></div>; })
        : <Empty icon={<MessageCircle size={22} />} title="Сообщений пока нет" />}<div ref={end} /></div>
      {status === 'closed' && kind === 'ticket' ? <div className="border-t border-[#E5EDF7] p-4 text-center text-sm text-slate-500">Обращение закрыто. Чтобы ответить, смените статус.</div>
        : <form className="border-t border-[#E5EDF7] p-3 pb-[max(.75rem,env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          {files.length > 0 && <div className="mb-2 flex flex-wrap gap-2">{files.map((url) => <span key={url} className="flex items-center gap-1.5 rounded-lg bg-[#EDF3FA] py-1 pl-2 pr-1 text-xs"><span className="max-w-36 truncate">{url.split('/').pop()}</span><button type="button" onClick={() => setFiles((all) => all.filter((f) => f !== url))} aria-label="Убрать вложение" className="rounded p-1 hover:bg-white"><X size={13} /></button></span>)}</div>}
          <div className="flex items-end gap-2"><label className={`${iconBtn} h-11 w-11 cursor-pointer border border-[#C5D4EB]`} title="Фото или видео"><Paperclip size={18} /><input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple className="sr-only" aria-label="Прикрепить фото или видео" onChange={(e) => void attach(e.currentTarget)} /></label>
            <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(hover:hover)').matches) { e.preventDefault(); void send(); } }} className={`${input} max-h-32 min-h-11 resize-none py-2.5 [field-sizing:content]`} placeholder="Ответить…" aria-label="Ответ" />
            <button disabled={busy || (!text.trim() && !files.length)} aria-label="Отправить" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#3D6E9C] text-white transition hover:bg-[#335E86] disabled:opacity-40">{busy ? <Loader2 size={18} className="animate-spin" /> : <SendHorizontal size={18} />}</button></div></form>}
    </section></div>;
}
