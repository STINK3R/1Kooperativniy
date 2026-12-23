import { useState } from 'react';
import { Headset } from 'lucide-react';
import type { Row } from './types';
import { Empty, Pill, SearchBox, Tabs } from './ui';
import { card, dateLabel, unescapeHtml, type Tone } from './uiStyles';

const STATUS: Record<string, [string, Tone]> = { open: ['Открыто', 'info'], in_progress: ['В работе', 'warn'], closed: ['Закрыто', 'mute'] };

export default function SupportPanel({ tickets, onOpen }: { tickets: Row[]; onOpen: (ticket: Row) => void }) {
  const [filter, setFilter] = useState('active');
  const [query, setQuery] = useState('');
  const active = tickets.filter((t) => t.status !== 'closed');
  const q = query.trim().toLowerCase();
  const list = (filter === 'active' ? active : filter === 'unread' ? tickets.filter((t) => t.admin_unread) : tickets.filter((t) => t.status === 'closed'))
    .filter((t) => !q || `${unescapeHtml(t.subject)} ${unescapeHtml(t.user_name)}`.toLowerCase().includes(q));
  return <div className="space-y-4">
    <SearchBox value={query} onChange={setQuery} placeholder="Тема или имя" />
    <Tabs label="Обращения" value={filter} onChange={setFilter} items={[{ id: 'active', label: 'Открытые', count: active.length }, { id: 'unread', label: 'Без ответа', count: tickets.filter((t) => t.admin_unread).length }, { id: 'closed', label: 'Закрытые', count: tickets.length - active.length }]} />
    <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-[#EDF3FA]">{list.map((t) => <li key={t.id}><button onClick={() => onOpen(t)} className="flex w-full items-center gap-3 p-4 text-left hover:bg-[#F7FAFD]">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${t.admin_unread ? 'bg-red-50 text-red-600' : 'bg-[#EDF3FA] text-[#4A86BC]'}`}><Headset size={18} /></span>
      <span className="min-w-0 flex-1"><span className="block truncate font-bold">{unescapeHtml(t.subject)}</span><span className="block truncate text-sm text-slate-500">{unescapeHtml(t.user_name) || 'Покупатель'} · {dateLabel(t.updated_at)}</span></span>
      {t.admin_unread ? <Pill tone="bad">Ждёт ответа</Pill> : <Pill tone={STATUS[t.status]?.[1]}>{STATUS[t.status]?.[0] || t.status}</Pill>}</button></li>)}</ul>
      : <Empty icon={<Headset size={22} />} title={q ? 'Ничего не найдено' : filter === 'closed' ? 'Закрытых обращений нет' : 'Всё разобрано'} text={q || filter === 'closed' ? undefined : 'Новые обращения появятся здесь сами.'} />}</div>
  </div>;
}
