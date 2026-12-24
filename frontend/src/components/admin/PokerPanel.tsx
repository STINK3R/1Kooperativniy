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
import { SHOP } from './pokerSections';
import { Tabs } from './ui';

/** Разделы игры. «players/15» открывает игрока, «shop/dice_skins» — полку магазина. */
export default function PokerPanel({ api, section, onSection }: { api: AdminApi; section: string; onSection: (section: string) => void }) {
  const [current, detail = ''] = section.split('/');
  const shop = SHOP.find((s) => s.id === detail)?.id || SHOP[0].id;
  return <>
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
  </>;
}
