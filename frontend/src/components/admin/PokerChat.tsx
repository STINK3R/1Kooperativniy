import { MessageCircle, Trash2, UserX } from 'lucide-react';
import { useState } from 'react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Alert, Empty, Loading, Pill, SearchBox } from './ui';
import { card, iconBtn } from './uiStyles';
import { useLoad } from './useLoad';

export default function PokerChat({ api, onPlayer }: { api: AdminApi; onPlayer: (id: number) => void }) {
  const { data, error, reload } = useLoad<Row>(api, '/api/admin/poker/chat');
  const { confirm, toast } = useDialogs();
  const [query, setQuery] = useState('');
  const act = async (body: Row) => {
    try { const r = await api('/api/admin/poker/club/action', { method: 'POST', body: JSON.stringify(body) }); toast(r.message); await reload(); }
    catch (e) { toast((e as Error).message, 'bad'); }
  };
  if (!data) return error ? <Alert>{error}</Alert> : <Loading />;
  const q = query.trim().toLowerCase();
  const list: Row[] = data.messages.filter((m: Row) => !q || `${m.user} ${m.text}`.toLowerCase().includes(q));
  return <div className="space-y-4">
    {!data.enabled && <Alert tone="warn">Общий чат выключен. Включить его можно в «Настройках», в блоке «Чат и друзья».</Alert>}
    <SearchBox value={query} onChange={setQuery} placeholder="Ник или слово" />
    <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-[#EDF3FA]">{list.map((m) => <li key={m.id} className="flex items-start gap-2 px-4 py-3">
      <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><button onClick={() => onPlayer(m.user_id)} className="-my-1.5 py-1.5 font-bold text-[#3A6288] hover:underline">{m.user}</button><span className="text-xs text-slate-400">{m.at}</span>{m.banned && <Pill tone="bad">Заблокирован</Pill>}{m.muted && <Pill tone="warn">Без чата</Pill>}</div><p className="mt-0.5 break-words text-[15px] leading-snug">{m.text}</p></div>
      <button className={iconBtn} title="Удалить сообщение" aria-label="Удалить сообщение" onClick={() => void confirm({ title: 'Удалить сообщение?', text: m.text, ok: 'Удалить', danger: true }).then((ok) => { if (ok) void act({ action: 'chat_delete', id: m.id }); })}><Trash2 size={17} /></button>
      <button className={iconBtn} title="Удалить все сообщения игрока" aria-label={`Удалить все сообщения: ${m.user}`} onClick={() => void confirm({ title: `Удалить все сообщения: ${m.user}?`, text: 'Из общего чата пропадёт всё, что игрок написал.', ok: 'Удалить все', danger: true }).then((ok) => { if (ok) void act({ action: 'chat_clear_user', id: m.user_id }); })}><UserX size={17} /></button></li>)}</ul>
      : <Empty icon={<MessageCircle size={22} />} title={q ? 'Ничего не найдено' : 'В чате пока тихо'} />}</div>
  </div>;
}
