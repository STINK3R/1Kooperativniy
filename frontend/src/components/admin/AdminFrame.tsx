import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu, ShieldCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Empty, Loading, Modal, SearchBox } from './ui';
import { btnMain } from './uiStyles';

export type NavItem = { id: string; label: string; icon: LucideIcon; hint?: string };
export type NavGroup = { title: string; items: NavItem[] };

type Props = {
  header: ReactNode;
  title: string;
  nav: NavGroup[];
  current: string;
  badges: Record<string, number>;
  /** Нижнее меню телефона: короткая подпись для каждого раздела. */
  quick: Array<[string, string]>;
  onGo: (id: string) => void;
  person?: string;
  /** Поиск по разделам — когда их много. */
  search?: boolean;
  children: ReactNode;
};

/** Каркас админки: шапка, меню сбоку на компьютере и снизу на телефоне. */
export default function AdminFrame({ header, title, nav, current, badges, quick, onGo, person, search, children }: Props) {
  const [menu, setMenu] = useState(false);
  const [find, setFind] = useState('');
  const go = (id: string) => { setMenu(false); setFind(''); onGo(id); };

  // Открытый раздел всегда виден в боковом меню, даже если список длиннее экрана
  const side = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = side.current, item = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !item) return;
    const top = item.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop || top + item.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top - box.clientHeight / 2;
  }, [current]);

  const wanted = find.trim().toLowerCase();
  const shown = nav.map((g) => ({ ...g, items: g.items.filter((i) => !wanted || `${i.label} ${i.hint || ''} ${g.title}`.toLowerCase().includes(wanted)) })).filter((g) => g.items.length);
  const finder = (submit: boolean) => <SearchBox value={find} onChange={setFind} placeholder="Найти раздел" onSubmit={submit ? () => { const first = shown[0]?.items[0]; if (first && wanted) go(first.id); } : undefined} />;
  const list = (big: boolean) => <nav aria-label="Разделы">{shown.length ? shown.map((g) => <div key={g.title} className="mb-3 last:mb-0">
    <div className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[.1em] text-slate-400">{g.title}</div>
    <div className={big ? 'grid grid-cols-2 gap-2' : ''}>{g.items.map(({ id, label, icon: Icon }) => { const on = current === id; return <button key={id} onClick={() => go(id)} aria-current={on ? 'page' : undefined}
      className={`flex w-full min-w-0 items-center gap-2.5 rounded-xl px-3 text-left text-sm font-semibold transition ${big ? `min-h-14 border ${on ? 'border-transparent' : 'border-adm-tint'}` : 'min-h-10'} ${on ? 'bg-adm-ink text-white shadow-sm' : 'text-slate-600 hover:bg-adm-soft'}`}>
      <Icon size={17} className={`shrink-0 ${on ? '' : 'text-adm-accent'}`} /><span className={`min-w-0 leading-tight ${big ? '' : 'truncate'}`}>{label}</span>{badges[id] > 0 && <span className={`ml-auto rounded-full px-1.5 py-0.5 text-[11px] font-bold ${on ? 'bg-white/20' : 'bg-red-100 text-red-700'}`}>{badges[id]}</span>}</button>; })}</div>
  </div>) : <Empty title="Такого раздела нет" text="Попробуйте другое слово." />}</nav>;

  const icons = new Map(nav.flatMap((g) => g.items).map((i) => [i.id, i.icon]));
  const main = quick.map(([id]) => id);
  const rest = Object.entries(badges).reduce((sum, [id, n]) => sum + (main.includes(id) ? 0 : n), 0);

  return <div className="min-h-dvh bg-adm-page text-slate-800">
    {header}
    <div className="mx-auto grid max-w-[1500px] gap-6 px-4 pb-28 pt-5 sm:px-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:pb-10">
      <aside className="hidden lg:sticky lg:top-[84px] lg:flex lg:max-h-[calc(100dvh-104px)] lg:flex-col lg:gap-3 lg:self-start">{search && finder(true)}<div ref={side} className="relative -mr-2 overflow-y-auto pr-2 [scrollbar-width:thin]">{list(false)}</div></aside>
      <main className="min-w-0">
        <div className="mb-5"><h1 className="text-2xl font-extrabold leading-tight sm:text-[28px]">{title}</h1></div>
        {children}
      </main>
    </div>
    <nav aria-label="Главное меню" className="fixed inset-x-0 bottom-0 z-20 border-t border-adm-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"><div className="mx-auto grid max-w-lg grid-cols-5">
      {quick.map(([id, label]) => <BottomTab key={id} label={label} icon={icons.get(id) || Menu} on={current === id && !menu} badge={badges[id]} onClick={() => go(id)} />)}
      <BottomTab label="Меню" icon={Menu} on={menu || !main.includes(current)} badge={rest} onClick={() => setMenu(true)} menu /></div></nav>
    {menu && <Modal title="Все разделы" subtitle={person || undefined} onClose={() => { setMenu(false); setFind(''); }}><div className="space-y-4">{search && finder(false)}{list(true)}</div></Modal>}
  </div>;
}

/** Пока вход проверяется или его нет. */
export function AdminGate({ name, error }: { name: string; error?: string }) {
  if (!error) return <Loading className="min-h-dvh bg-adm-page" />;
  return <div className="grid min-h-dvh place-items-center bg-adm-page p-5"><div className="max-w-md rounded-3xl border border-adm-line bg-white p-8 text-center shadow-xl"><ShieldCheck className="mx-auto mb-4 text-adm-accent" size={40} /><h1 className="text-xl font-extrabold text-slate-800">{name}</h1><p className="mt-3 text-slate-600">{error}</p><a className={`${btnMain} mt-6`} href="/admin">Открыть админку RefSale</a></div></div>;
}

function BottomTab({ label, icon: Icon, on, badge = 0, onClick, menu }: { label: string; icon: LucideIcon; on: boolean; badge?: number; onClick: () => void; menu?: boolean }) {
  return <button onClick={onClick} aria-current={on ? 'page' : undefined} aria-haspopup={menu ? 'dialog' : undefined} className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${on ? 'text-adm-ink' : 'text-slate-500'}`}>
    <span className={`grid h-7 w-12 place-items-center rounded-full transition ${on ? 'bg-adm-tint' : ''}`}><Icon size={20} /></span>{label}
    {badge > 0 && <span className="absolute left-1/2 top-1 ml-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{badge > 99 ? '99+' : badge}</span>}</button>;
}
