import Avatar from '../ui/Avatar';
import { useState } from 'react';
import { Check, Lock, LockOpen, Mail, MapPin, Phone, Trash2, Users } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Empty, Field, Modal, Pill, SearchBox, Tabs, Toggle } from './ui';
import { area, btnDanger, btnGood, btnLine, card, dateLabel, unescapeHtml } from './uiStyles';

type Props = { api: AdminApi; users: Row[]; onChanged: () => Promise<void> };
const PAGE = 50;
const isApplicant = (u: Row) => !u.is_approved && !u.is_blocked && Boolean(u.address);

export default function UsersPanel({ api, users, onChanged }: Props) {
  const applicants = users.filter(isApplicant).length;
  const [filter, setFilter] = useState(() => (applicants ? 'applicants' : 'all'));
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, toast } = useDialogs();
  const test: Record<string, (u: Row) => boolean> = { all: () => true, applicants: isApplicant, members: (u) => Boolean(u.is_approved), vip: (u) => Boolean(u.is_vip), blocked: (u) => Boolean(u.is_blocked) };
  const q = query.trim().toLowerCase();
  const list = users.filter((u) => test[filter](u) && (!q || `${u.id} ${unescapeHtml(u.full_name)} ${u.email || ''} ${u.phone || ''} ${unescapeHtml(u.address)}`.toLowerCase().includes(q)));
  const opened = openId === null ? null : users.find((u) => u.id === openId) || null;

  const act = async (user: Row, path: string, body: Row, done: string) => {
    setBusy(true);
    try { await api(`/api/admin/users/${user.id}/${path}`, { method: 'PATCH', body: JSON.stringify(body) }); await onChanged(); toast(done); return true; }
    catch (e) { toast((e as Error).message, 'bad'); return false; }
    finally { setBusy(false); }
  };
  const approve = (u: Row) => act(u, 'approve', {}, `${unescapeHtml(u.full_name)} теперь участник.`);
  const block = async (u: Row) => {
    if (!u.is_blocked && !await confirm({ title: `Заблокировать: ${unescapeHtml(u.full_name)}?`, text: 'Вход в кооператив и в игру закроется сразу. Разблокировать можно в любой момент.', ok: 'Заблокировать', danger: true })) return;
    await act(u, u.is_blocked ? 'unblock' : 'block', {}, u.is_blocked ? 'Доступ открыт.' : 'Доступ закрыт.');
  };
  const remove = async (u: Row) => {
    if (!await confirm({ title: `Удалить: ${unescapeHtml(u.full_name)}?`, text: 'Аккаунт пропадёт насовсем. Чтобы просто закрыть доступ, выберите «Заблокировать».', ok: 'Удалить', danger: true })) return;
    setBusy(true);
    try { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); setOpenId(null); await onChanged(); toast('Аккаунт удалён.'); }
    catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };

  return <div className="space-y-4">
    <SearchBox value={query} onChange={(v) => { setQuery(v); setShown(PAGE); }} placeholder="Имя, телефон, почта или адрес" />
    <Tabs label="Кого показать" value={filter} onChange={(v) => { setFilter(v); setShown(PAGE); }} items={[{ id: 'applicants', label: 'Заявки', count: applicants }, { id: 'members', label: 'Участники', count: users.filter(test.members).length }, { id: 'vip', label: 'VIP', count: users.filter(test.vip).length }, { id: 'blocked', label: 'Закрыт доступ', count: users.filter(test.blocked).length }, { id: 'all', label: 'Все', count: users.length }]} />
    <div className={`${card} overflow-hidden`}>{list.length ? <ul className="divide-y divide-adm-soft">{list.slice(0, shown).map((u) => <li key={u.id} className="flex items-center gap-2 pr-3 hover:bg-adm-pale">
      <button onClick={() => setOpenId(u.id)} className="flex min-w-0 flex-1 items-center gap-3 p-4 pr-1 text-left"><Avatar url={u.avatar_url} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-adm-soft font-bold text-adm-text">{(unescapeHtml(u.full_name) || '?').slice(0, 1).toUpperCase()}</Avatar>
        <span className="min-w-0"><span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">{unescapeHtml(u.full_name) || 'Без имени'}<UserPills user={u} /></span><span className="block truncate text-sm text-slate-500">{u.phone || u.email || '—'}</span></span></button>
      {isApplicant(u) && <button disabled={busy} onClick={() => void approve(u)} className={btnGood}><Check size={16} />Принять</button>}</li>)}</ul>
      : <Empty icon={<Users size={22} />} title={users.length ? 'Никого не нашлось' : 'Участников пока нет'} text={filter === 'applicants' && !q ? 'Новых заявок нет.' : undefined} />}
      {list.length > shown && <div className="border-t border-adm-soft p-3 text-center"><button className={btnLine} onClick={() => setShown((v) => v + PAGE)}>Показать ещё</button></div>}</div>
    {opened && <Modal title={unescapeHtml(opened.full_name) || 'Без имени'} subtitle={`ID ${opened.id} · с нами с ${dateLabel(opened.created_at, false)}`} busy={busy} onClose={() => setOpenId(null)} footer={<>
      <button disabled={busy} onClick={() => void remove(opened)} className={`${btnDanger} mr-auto`} aria-label="Удалить аккаунт"><Trash2 size={16} /></button>
      <button disabled={busy} onClick={() => void block(opened)} className={btnLine}>{opened.is_blocked ? <LockOpen size={16} /> : <Lock size={16} />}{opened.is_blocked ? 'Открыть доступ' : 'Заблокировать'}</button>
      {!opened.is_approved && <button disabled={busy} onClick={() => void approve(opened)} className={btnGood}><Check size={16} />Принять</button>}</>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5"><UserPills user={opened} /></div>
        <div className="space-y-2 text-sm">
          {opened.phone && <a href={`tel:${opened.phone}`} className="flex items-center gap-2 font-semibold text-adm-text"><Phone size={15} />{opened.phone}</a>}
          {opened.email && <a href={`mailto:${opened.email}`} className="flex items-center gap-2 break-all font-semibold text-adm-text"><Mail size={15} className="shrink-0" />{opened.email}</a>}
          {opened.address && <div className="flex items-start gap-2 text-slate-600"><MapPin size={15} className="mt-0.5 shrink-0" />{unescapeHtml(opened.address)}</div>}</div>
        <div className={`rounded-xl p-3 text-sm ${opened.charter_accepted_at ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-950'}`}>{opened.charter_accepted_at ? `Устав принят ${dateLabel(opened.charter_accepted_at)}${opened.charter_version ? `, версия ${opened.charter_version}` : ''}` : 'Устав ещё не принят'}</div>
        <Toggle label="VIP" hint="Открывает VIP-каталог" disabled={busy} checked={Boolean(opened.is_vip)} onChange={(v) => void act(opened, 'vip', { is_vip: v }, v ? 'VIP включён.' : 'VIP снят.')} />
        <Toggle label="Продавец" hint="Может добавлять свои товары, они проходят проверку" disabled={busy} checked={Boolean(opened.is_seller)} onChange={(v) => void act(opened, 'seller', { is_seller: v }, v ? 'Кабинет продавца открыт.' : 'Кабинет продавца закрыт.')} />
        {(opened.is_seller || opened.is_vip_seller) && <Toggle label="VIP-продавец" hint="Его товары могут попадать в VIP-каталог" disabled={busy} checked={Boolean(opened.is_vip_seller)} onChange={(v) => void act(opened, 'vip-seller', { is_vip_seller: v }, v ? 'VIP-продавец включён.' : 'VIP-продавец снят.')} />}
        {opened.is_vip && <Note key={opened.id} user={opened} busy={busy} onSave={(note) => act(opened, 'admin-note', { admin_note: note }, 'Заметка сохранена.')} />}
      </div></Modal>}
  </div>;
}

function UserPills({ user: u }: { user: Row }) {
  return <>{u.is_blocked ? <Pill tone="bad">Доступ закрыт</Pill> : u.is_approved ? <Pill tone="ok">Участник</Pill> : u.address ? <Pill tone="warn">Заявка</Pill> : <Pill>Не подавал заявку</Pill>}{u.is_vip && <Pill tone="violet">VIP</Pill>}{u.is_seller && <Pill tone="info">Продавец</Pill>}</>;
}

function Note({ user, busy, onSave }: { user: Row; busy: boolean; onSave: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState<string>(user.admin_note || '');
  return <div className="space-y-2"><Field label="Заметка для администраторов" hint="Участник её не видит"><textarea className={area} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></Field>
    {note !== (user.admin_note || '') && <button disabled={busy} className={btnLine} onClick={() => void onSave(note)}>Сохранить заметку</button>}</div>;
}
