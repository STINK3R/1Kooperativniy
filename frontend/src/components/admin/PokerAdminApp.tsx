import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, CalendarCheck, ChevronRight, Dices, Gamepad2, LayoutGrid, LogOut, Medal, MessageCircle, Settings2, ShoppingBag, Trophy, Users, WalletCards } from 'lucide-react';
import AdminFrame, { AdminGate, type NavGroup } from './AdminFrame';
import PokerPanel from './PokerPanel';
import { DialogsProvider } from './dialogs';
import { useDialogs } from './dialogsContext';
import { useAdminSession } from './useAdminSession';
import type { Row } from './types';

const NAV: NavGroup[] = [
  { title: 'Игра', items: [
    { id: 'overview', label: 'Обзор', icon: LayoutGrid }, { id: 'players', label: 'Игроки', icon: Users }, { id: 'rooms', label: 'Столы', icon: Gamepad2 },
    { id: 'tournaments', label: 'Турниры', icon: Trophy }, { id: 'chat', label: 'Чат', icon: MessageCircle }] },
  { title: 'Наполнение', items: [
    { id: 'cards', label: 'Карточки героев', icon: WalletCards }, { id: 'shop', label: 'Магазин', icon: ShoppingBag }, { id: 'tasks', label: 'Задания', icon: CalendarCheck }, { id: 'leagues', label: 'Лиги и сезоны', icon: Medal }] },
  { title: 'Управление', items: [{ id: 'settings', label: 'Настройки игры', icon: Settings2 }] },
];
const ITEMS = NAV.flatMap((g) => g.items);

/** Раздел живёт в адресе: /poker/admin?sec=players/15 открывает игрока, работает «Назад». */
function readSection(): string {
  const sec = (new URLSearchParams(window.location.search).get('sec') || '').slice(0, 40);
  return ITEMS.some((i) => i.id === sec.split('/')[0]) ? sec : 'overview';
}

/** Админка покера — отдельная вкладка админки RefSale. */
export default function PokerAdminApp() {
  return <DialogsProvider><PokerShell /></DialogsProvider>;
}

function PokerShell() {
  const { confirm, toast } = useDialogs();
  const { api, state, error, name, logout } = useAdminSession();
  const [section, setSection] = useState(readSection);
  const [badges, setBadges] = useState<Record<string, number>>({});
  const current = ITEMS.find((i) => i.id === section.split('/')[0]) || ITEMS[0];

  useEffect(() => {
    const back = () => setSection(readSection());
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  useEffect(() => { document.title = `${current.label} · Покер — админка RefSale`; }, [current]);

  // Что ждёт владельца: призы к отправке и матчи турнира без решения
  const ready = state === 'ready';
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const load = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const data: Row = await api('/api/admin/poker/club');
        const next: Record<string, number> = {};
        (data.todo || []).forEach((t: Row) => { if (t.count) next[t.go] = (next[t.go] || 0) + Number(t.count); });
        if (alive) setBadges(next);
      } catch { /* раздел сам покажет ошибку */ }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [api, ready, current]);

  const go = useCallback((next: string) => {
    const to = next || 'overview', from = readSection();
    const url = `${window.location.pathname}${to === 'overview' ? '' : `?sec=${encodeURIComponent(to).replace(/%2F/g, '/')}`}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.pushState(null, '', url);
    setSection(to);
    // Открытая поверх списка карточка игрока не сбрасывает прокрутку
    if (to.split('/')[0] !== from.split('/')[0]) window.scrollTo({ top: 0 });
  }, []);

  if (state !== 'ready') return <AdminGate name="Админка покера" error={error} />;

  const top = 'inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-xl border-2 border-[#111]/70 bg-white/60 px-2.5 text-xs font-bold text-[#111] transition hover:bg-white';
  const header = <header className="sticky top-0 z-20 border-b-2 border-[#111] bg-[#FFD60A] text-[#111]"><div className="mx-auto flex h-16 max-w-[1500px] items-center gap-2.5 px-4 sm:px-6">
    <a href="/admin" className="flex shrink-0 items-center gap-2 text-[#111]" title="Все разделы админки RefSale"><img src="/img/logo-meerkat.webp" alt="" className="h-9 w-auto" /><span className="font-black tracking-wide max-sm:hidden">REFSALE</span></a>
    <ChevronRight size={16} className="shrink-0 opacity-40 max-sm:hidden" />
    <button onClick={() => go('overview')} className="flex min-w-0 items-center gap-2 font-extrabold"><Dices size={19} className="shrink-0" /><span className="truncate">Покер</span></button>
    <span className="flex-1" />
    {name && <span className="hidden max-w-44 truncate text-sm font-semibold opacity-70 md:block">{name}</span>}
    <a href="/admin" className={top} aria-label="Все разделы админки RefSale"><ArrowLeft size={16} /><span className="max-sm:hidden">Разделы</span></a>
    <a href="/poker/" className={top} target="_blank" rel="noopener" aria-label="Открыть игру"><ArrowUpRight size={16} /><span className="max-sm:hidden">В игру</span></a>
    <button onClick={() => void confirm({ title: 'Выйти из админки?', text: 'Закроется и админка RefSale в этом браузере.', ok: 'Выйти' }).then((yes) => { if (yes) logout().catch((e: Error) => toast(e.message, 'bad')); })} className={top} aria-label="Выйти"><LogOut size={16} /></button>
  </div></header>;

  return <AdminFrame header={header} title={current.label} nav={NAV} current={current.id} badges={badges} onGo={go} person={name}
    quick={[['overview', 'Обзор'], ['players', 'Игроки'], ['tournaments', 'Турниры'], ['cards', 'Карточки']]}>
    <PokerPanel api={api} section={section} onSection={go} />
  </AdminFrame>;
}
