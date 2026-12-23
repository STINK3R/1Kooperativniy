import type { AdminApi } from './types';
import PokerOverview from './PokerOverview';
import PokerPlayers from './PokerPlayers';
import PokerRooms from './PokerRooms';
import PokerTournaments from './PokerTournaments';
import PokerHeroCards from './PokerHeroCards';
import PokerCatalog from './PokerCatalog';
import PokerSeasons from './PokerSeasons';
import PokerChat from './PokerChat';
import PokerSettings from './PokerSettings';
import { POKER_SECTIONS, SHOP } from './pokerSections';
import { Tabs } from './ui';

/** Рабочее место игры. Раздел хранится в адресе: «players/15» открывает игрока. */
export default function PokerPanel({ api, section, onSection }: { api: AdminApi; section: string; onSection: (section: string) => void }) {
  const [head, detail = ''] = section.split('/');
  const current = POKER_SECTIONS.find((s) => s.id === head)?.id || 'overview';
  const shop = SHOP.find((s) => s.id === detail)?.id || SHOP[0].id;
  return <div className="space-y-5">
    <Tabs label="Раздел игры" value={current} onChange={(id) => onSection(id === 'overview' ? '' : id)} items={POKER_SECTIONS} />
    {current === 'overview' && <PokerOverview api={api} onGo={onSection} />}
    {current === 'players' && <PokerPlayers api={api} openId={Number(detail) || 0} onOpen={(id) => onSection(id ? `players/${id}` : 'players')} />}
    {current === 'rooms' && <PokerRooms api={api} onPlayer={(id) => onSection(`players/${id}`)} />}
    {current === 'tournaments' && <PokerTournaments api={api} />}
    {current === 'cards' && <PokerHeroCards api={api} />}
    {current === 'shop' && <div className="space-y-4"><Tabs label="Что продаём" value={shop} onChange={(id) => onSection(`shop/${id}`)} items={SHOP} /><PokerCatalog key={shop} api={api} entity={shop} /></div>}
    {current === 'tasks' && <PokerCatalog api={api} entity="daily_tasks" />}
    {current === 'leagues' && <PokerSeasons api={api} />}
    {current === 'chat' && <PokerChat api={api} onPlayer={(id) => onSection(`players/${id}`)} />}
    {current === 'settings' && <PokerSettings api={api} />}
  </div>;
}
