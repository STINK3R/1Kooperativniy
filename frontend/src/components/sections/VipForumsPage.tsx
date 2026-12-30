import Avatar from '../ui/Avatar';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Crown, Globe, Heart, MapPin, MessageSquare, Send, ArrowLeft, Loader2, Lock } from 'lucide-react';
import { useAuthStore } from '../../store';
import { Link } from 'react-router-dom';
import { API_BASE } from '../../api/client';

function normalizeAddressPart(part: string): string {
  let s = part.trim().toLowerCase().replace(/[.,]/g, ' ');
  const prefixes = [/^дом\s*/,/^д\s*/,/^улица\s*/,/^ул\s*/,/^город\s*/,/^гор\s*/,/^г\s*/,/^проспект\s*/,/^пр-кт\s*/,/^пр\s*/,/^переулок\s*/,/^пер\s*/,/^бульвар\s*/,/^б-р\s*/,/^шоссе\s*/,/^ш\s*/];
  for (const p of prefixes) s = s.replace(p, '');
  return s.trim();
}
function normalizeAddressKey(address: string): string {
  return address.split(',').map(p => p.trim()).filter(Boolean).slice(0, 3).map(normalizeAddressPart).join(', ');
}

const VIP_SYSTEM_KEYS = ['vip_general', 'vip_social', 'general', 'social'];

interface Forum { id: number; name: string; address_key?: string; description?: string; }
interface ForumPost { id: number; forum_id: number; user_id?: number; user_name: string; text: string; created_at: string; avatar_url?: string; }

interface ForumCardProps {
  forum: Forum;
  icon: React.ReactNode;
  label: string;
  sublabel: string;
  gradient: string;
  size: 'big' | 'small';
  unreadCount: number;
  onOpen: (forum: Forum) => void;
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="min-w-[20px] h-[20px] bg-danger text-white rounded-full text-[10px] font-bold grid place-items-center border-2 border-white shadow-sm px-[4px] leading-[1] box-border">
      {count > 99 ? '99+' : count}
    </span>
  );
}

function ForumCard({ forum, icon, label, sublabel, gradient, size, unreadCount, onOpen }: ForumCardProps) {
  return (
    <button
      onClick={() => onOpen(forum)}
      className={`flex ${size === 'big' ? 'flex-col items-center text-center gap-3 p-6 max-sm:p-4' : 'items-center gap-3 p-4 max-sm:p-3'} bg-white border-[1.5px] border-border rounded-xl cursor-pointer hover:border-yellow-400 hover:shadow-[0_4px_20px_rgba(180,130,0,0.12)] hover:-translate-y-0.5 transition-all w-full`}
    >
      <div className={`${size === 'big' ? 'w-14 h-14' : 'w-11 h-11'} rounded-[12px] flex items-center justify-center text-white shrink-0 ${gradient}`}>
        {icon}
      </div>
      <div className={`${size === 'big' ? '' : 'flex-1'} min-w-0`}>
        <div className={`${size === 'big' ? 'text-[17px]' : 'text-[14px]'} font-bold text-text mb-0.5`}>{label}</div>
        <div className="text-xs text-muted truncate">{sublabel}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <UnreadBadge count={unreadCount} />
      </div>
    </button>
  );
}

function getReadKey(forumId: number) { return `vip_forum_read_${forumId}`; }
function getLastReadId(forumId: number): number {
  return parseInt(localStorage.getItem(getReadKey(forumId)) || '0', 10);
}
function markRead(forumId: number, latestId: number) {
  if (latestId > 0) localStorage.setItem(getReadKey(forumId), String(latestId));
}

export default function VipForumsPage() {
  const { user, openAuth } = useAuthStore();
  const [forums, setForums] = useState<Forum[]>([]);
  const [activeForum, setActiveForum] = useState<Forum | null>(null);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [newMsg, setNewMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<Record<number, number>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refreshUnreadCounts = useCallback(async (forumList: Forum[]) => {
    if (!user) return;
    const counts: Record<number, number> = {};
    for (const f of forumList) {
      try {
        const r = await fetch(`${API_BASE}/api/forums/${f.id}/posts`);
        const data = await r.json();
        const arr: ForumPost[] = Array.isArray(data) ? data : [];
        const lastRead = getLastReadId(f.id);
        counts[f.id] = arr.filter(p => p.id > lastRead && p.user_id !== user.id).length;
      } catch { counts[f.id] = 0; }
    }
    setUnreadCounts(counts);
  }, [user]);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  useEffect(() => {
    if (!user) return;
    fetch(`${API_BASE}/api/forums`)
      .then(r => r.json())
      .then((data: Forum[]) => {
        const list = Array.isArray(data) ? data : [];
        const vipGeneral = list.find(f => f.address_key === 'vip_general');
        const vipSocial = list.find(f => f.address_key === 'vip_social');
        // Find local forum by user's address (same logic as base forums)
        let vipLocal: Forum | undefined;
        if (user?.address) {
          const userKey = normalizeAddressKey(user.address);
          vipLocal = list.find(f => f.address_key && !VIP_SYSTEM_KEYS.includes(f.address_key) && normalizeAddressKey(f.address_key) === userKey);
        }
        const visible = [vipLocal, vipGeneral, vipSocial].filter(Boolean) as Forum[];
        setForums(visible);
        refreshUnreadCounts(visible);
      })
      .catch(() => {});
  }, [user, refreshUnreadCounts]);

  useEffect(() => {
    if (!activeForum) {
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      return;
    }
    const poll = async () => {
      try {
        const r = await fetch(`${API_BASE}/api/forums/${activeForum.id}/posts`);
        const data = await r.json();
        if (Array.isArray(data)) setPosts(data);
      } catch { /* silent */ }
    };
    pollRef.current = setInterval(poll, 5000);
    return () => { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; } };
  }, [activeForum]);

  const openForum = useCallback(async (forum: Forum) => {
    setActiveForum(forum);
    setLoading(true);
    window.history.pushState({ forumOpen: true, forumId: forum.id }, '', '/vip_forums');
    try {
      const r = await fetch(`${API_BASE}/api/forums/${forum.id}/posts`);
      const data = await r.json();
      const arr = Array.isArray(data) ? data : [];
      setPosts(arr);
      if (arr.length > 0) markRead(forum.id, Math.max(...arr.map((p: ForumPost) => p.id)));
      setUnreadCounts(prev => ({ ...prev, [forum.id]: 0 }));
    } catch { setPosts([]); }
    setLoading(false);
  }, []);

  const closeForum = useCallback(() => {
    if (activeForum && posts.length > 0) {
      markRead(activeForum.id, Math.max(...posts.map(p => p.id)));
      setUnreadCounts(prev => ({ ...prev, [activeForum.id]: 0 }));
    }
    setActiveForum(null);
    if (forums.length) refreshUnreadCounts(forums);
  }, [activeForum, posts, forums, refreshUnreadCounts]);

  useEffect(() => {
    const handlePopState = () => { if (activeForum) closeForum(); };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeForum, closeForum]);

  const sendMessage = async () => {
    if (!newMsg.trim() || !activeForum || !user) return;
    setSending(true);
    try {
      const r = await fetch(`${API_BASE}/api/forums/posts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forum_id: activeForum.id, user_id: user.id, user_name: user.full_name, text: newMsg.trim() }),
      });
      const post = await r.json();
      if (post?.id) {
        setPosts(prev => [post, ...prev]);
        setNewMsg('');
        markRead(activeForum.id, post.id);
      }
    } catch { /* silent */ }
    setSending(false);
  };

  if (!user || !user.is_vip) {
    return (
      <section className="py-16 min-h-[60vh]">
        <div className="max-w-[800px] mx-auto px-5">
          <div className="mb-6">
            <Link to="/vip" className="inline-flex items-center gap-2 text-sm text-amber-700 hover:text-amber-900 transition-colors">
              <ArrowLeft size={16} /> VIP Каталог
            </Link>
          </div>
          <div className="flex flex-col items-center gap-4 max-w-md mx-auto py-10">
            <div className="w-16 h-16 bg-yellow-50 rounded-full flex items-center justify-center border-2 border-yellow-200">
              <Lock size={28} className="text-yellow-600" />
            </div>
            <div className="text-center">
              <div className="text-base font-bold text-text mb-1">VIP Форумы</div>
              <div className="text-sm text-muted mb-4">Доступно только VIP участникам</div>
              {!user ? (
                <button onClick={() => openAuth('login')} className="px-6 py-2.5 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-xl text-sm font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all">
                  Войти
                </button>
              ) : (
                <Link to="/vip" className="px-6 py-2.5 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-xl text-sm font-bold inline-block">
                  VIP Каталог
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Chat view
  if (activeForum) {
    return (
      <section className="fixed inset-0 top-[68px] max-sm:top-14 z-[50] bg-gradient-to-br from-amber-50 via-white to-amber-50/50 flex flex-col overflow-hidden">
        <div className="max-w-[800px] mx-auto px-5 w-full flex-1 flex flex-col py-4 min-h-0">
          <div className="flex items-center gap-3 mb-4 shrink-0">
            <button onClick={closeForum} className="w-9 h-9 bg-yellow-100 rounded-full flex items-center justify-center text-yellow-700 hover:bg-yellow-200 transition-colors cursor-pointer shrink-0">
              <ArrowLeft size={18} />
            </button>
            <div className="flex-1 min-w-0">
              <h3 className="text-lg font-bold text-text truncate">{activeForum.name}</h3>
              <p className="text-xs text-muted truncate">{activeForum.description}</p>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-white border border-yellow-200 rounded-2xl p-4 flex flex-col-reverse gap-1.5" style={{ overscrollBehavior: 'contain' }}>
            {loading ? (
              <div className="flex items-center justify-center py-12 text-muted">
                <Loader2 size={20} className="animate-spin" />
              </div>
            ) : posts.length === 0 ? (
              <div className="text-center py-12">
                <MessageSquare size={36} className="mx-auto text-yellow-300 mb-2" />
                <p className="text-sm text-muted">Пока нет сообщений. Начните обсуждение!</p>
              </div>
            ) : posts.map(p => {
              const isMe = user && p.user_id === user.id;
              const initials = (p.user_name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
              const timeStr = p.created_at ? new Date(p.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
              return (
                <div key={p.id} className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                  <Avatar url={p.avatar_url} className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[9px] font-bold shrink-0 ${isMe ? 'bg-yellow-500' : 'bg-gray-400'}`}>
                    {initials}
                  </Avatar>
                  <div className={`flex flex-col min-w-0 ${isMe ? 'items-end' : 'items-start'}`} style={{ maxWidth: '75%' }}>
                    <div className={`text-[10px] text-muted mb-0.5 font-semibold px-1 ${isMe ? 'text-right' : ''}`}>{p.user_name}</div>
                    <div className={`inline-block px-3 py-1.5 rounded-2xl text-[13px] leading-snug ${isMe ? 'bg-yellow-500/15 text-text rounded-br-md' : 'bg-surface text-text rounded-bl-md'}`} style={{ overflowWrap: 'break-word', wordBreak: 'break-word', maxWidth: '100%' }}>
                      {p.text}
                      <span className="inline-block text-[9px] text-muted/70 ml-2 -mb-0.5 align-bottom whitespace-nowrap">{timeStr}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex gap-2.5">
            <input
              type="text"
              value={newMsg}
              onChange={e => setNewMsg(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
              placeholder="Написать сообщение..."
              className="flex-1 px-3.5 py-2.5 border-[1.5px] border-yellow-200 rounded-xl text-sm bg-white focus:outline-none focus:border-yellow-400 transition-all font-[inherit]"
            />
            <button
              onClick={sendMessage}
              disabled={!newMsg.trim() || sending}
              className="w-10 h-10 bg-gradient-to-br from-yellow-400 to-yellow-600 text-white rounded-xl flex items-center justify-center border-none cursor-pointer hover:shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
            >
              {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            </button>
          </div>
        </div>
      </section>
    );
  }

  // Forum list — layout: local big top, general bottom-left, social bottom-right
  const generalForum = forums.find(f => f.address_key === 'vip_general');
  const socialForum = forums.find(f => f.address_key === 'vip_social');
  const localForum = forums.find(f => f.address_key && !VIP_SYSTEM_KEYS.includes(f.address_key));

  return (
    <section className="py-10 min-h-[60vh]">
      <div className="max-w-[800px] mx-auto px-5">
        <div className="mb-6">
          <Link to="/vip" className="inline-flex items-center gap-2 text-sm text-amber-700 hover:text-amber-900 transition-colors">
            <ArrowLeft size={16} /> VIP Каталог
          </Link>
        </div>
        <div className="text-center mb-8">
          <span className="inline-block px-3.5 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-semibold tracking-wider uppercase mb-2.5">
            Сообщество
          </span>
          <h2 className="text-[28px] font-extrabold text-text max-sm:text-xl flex items-center justify-center gap-2">
            <Crown size={24} className="text-yellow-600" /> VIP Форумы
          </h2>
          <p className="text-sm text-muted mt-1.5">Общайтесь с VIP участниками кооператива</p>
        </div>

        {forums.length === 0 ? (
          <div className="text-center py-10 text-muted text-sm">Загрузка форумов...</div>
        ) : (
          <div className="flex flex-col gap-3 max-w-lg mx-auto">
            {/* Top — VIP Local forum (big) */}
            {localForum && (
              <ForumCard
                forum={localForum}
                icon={<MapPin size={24} />}
                label="Ваш VIP локальный форум"
                sublabel={user?.address ? `Форум для адреса: ${user.address}` : (localForum.description || localForum.name)}
                gradient="bg-gradient-to-br from-amber-500 to-yellow-600"
                size="big"
                unreadCount={unreadCounts[localForum.id] || 0}
                onOpen={openForum}
              />
            )}
            {/* Bottom row — General left, Social right */}
            <div className="grid grid-cols-2 gap-3 max-sm:gap-2">
              {generalForum && (
                <ForumCard
                  forum={generalForum}
                  icon={<Globe size={20} />}
                  label="Общий"
                  sublabel="Все VIP участники"
                  gradient="bg-gradient-to-br from-yellow-400 to-yellow-600"
                  size="small"
                  unreadCount={unreadCounts[generalForum.id] || 0}
                  onOpen={openForum}
                />
              )}
              {socialForum && (
                <ForumCard
                  forum={socialForum}
                  icon={<Heart size={20} />}
                  label="Социальный"
                  sublabel="Свободные темы"
                  gradient="bg-gradient-to-br from-amber-400 to-rose-400"
                  size="small"
                  unreadCount={unreadCounts[socialForum.id] || 0}
                  onOpen={openForum}
                />
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
