import Avatar from '../ui/Avatar';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Globe, MapPin, MessageSquare, Send, ArrowLeft, Loader2, Lock, Heart, User } from 'lucide-react';
import { useAuthStore } from '../../store';
import { Link } from 'react-router-dom';
import { API_BASE } from '../../api/client';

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
    <span className="min-w-[20px] h-[20px] bg-danger text-white rounded-full text-[10px] font-bold grid place-items-center border-2 border-card shadow-sm px-[4px] leading-[1] box-border">
      {count > 99 ? '99+' : count}
    </span>
  );
}

function ForumCard({ forum, icon, label, sublabel, gradient, size, unreadCount, onOpen }: ForumCardProps) {
  return (
    <button
      onClick={() => onOpen(forum)}
      className={`flex ${size === 'big' ? 'flex-col items-center text-center gap-3 p-6 max-sm:p-4' : 'items-center gap-3 p-4 max-sm:p-3'} bg-card border-[1.5px] border-border rounded-xl cursor-pointer hover:border-primary hover:shadow-[0_4px_20px_rgba(107,165,215,0.12)] hover:-translate-y-0.5 transition-all w-full`}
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

function normalizeAddressPart(part: string): string {
  let s = part.trim().toLowerCase().replace(/\./g, ' ').replace(/,/g, ' ');
  const prefixes = [/^дом\s*/, /^д\s*/, /^улица\s*/, /^ул\s*/, /^город\s*/, /^гор\s*/, /^г\s*/];
  for (const p of prefixes) s = s.replace(p, '');
  return s.trim();
}

function normalizeAddressKey(address: string): string {
  return address.split(',').map(p => p.trim()).filter(Boolean).slice(0, 3)
    .map(normalizeAddressPart).join(', ');
}

function getReadKey(forumId: number) { return `forum_read_${forumId}`; }
function getLastReadId(forumId: number): number {
  return parseInt(localStorage.getItem(getReadKey(forumId)) || '0', 10);
}
function markRead(forumId: number, latestId: number) {
  if (latestId > 0) localStorage.setItem(getReadKey(forumId), String(latestId));
}

export default function ForumsPage() {
  const { user } = useAuthStore();
  const [forums, setForums] = useState<Forum[]>([]);
  const [activeForum, setActiveForum] = useState<Forum | null>(null);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [newMsg, setNewMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<Record<number, number>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Guest nickname for posting in general forum without auth.
  // Auto-generate a friendly "Гость-NNNN" default so guests can post immediately
  // without going through a manual nickname gate (they can change it anytime).
  const [guestNick, setGuestNick] = useState(() => {
    try {
      const saved = localStorage.getItem('forum_guest_nick');
      if (saved) return saved;
      const generated = `Гость-${Math.floor(1000 + Math.random() * 9000)}`;
      localStorage.setItem('forum_guest_nick', generated);
      return generated;
    } catch {
      return `Гость-${Math.floor(1000 + Math.random() * 9000)}`;
    }
  });
  const [editingGuestNick, setEditingGuestNick] = useState(false);

  const refreshUnreadCounts = useCallback(async (forumList: Forum[]) => {
    const counts: Record<number, number> = {};
    for (const f of forumList) {
      try {
        const r = await fetch(`${API_BASE}/api/forums/${f.id}/posts`);
        const data = await r.json();
        const arr: ForumPost[] = Array.isArray(data) ? data : [];
        const lastRead = getLastReadId(f.id);
        counts[f.id] = arr.filter(p => p.id > lastRead && (!user || p.user_id !== user.id)).length;
      } catch { counts[f.id] = 0; }
    }
    setUnreadCounts(counts);
  }, [user]);

  // Scroll to top on mount
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/api/forums`)
      .then(r => r.json())
      .then((data: Forum[]) => {
        const list = Array.isArray(data) ? data : [];
        const general = list.find(f => f.address_key === 'general');
        const social = list.find(f => f.address_key === 'social');
        let local: Forum | undefined;
        if (user?.address) {
          const userKey = normalizeAddressKey(user.address);
          local = list.find(f => f.address_key && f.address_key !== 'general' && f.address_key !== 'social' && normalizeAddressKey(f.address_key) === userKey);
        }
        // Guests only see general; authenticated see all
        const visible = user
          ? [local, general, social].filter(Boolean) as Forum[]
          : [general].filter(Boolean) as Forum[];
        setForums(visible);
        refreshUnreadCounts(visible);
      })
      .catch(() => {});
  }, [user, refreshUnreadCounts]);

  // Polling when chat is open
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
    // Push state so browser back goes to forum list, not main page
    window.history.pushState({ forumOpen: true, forumId: forum.id }, '', '/forums');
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

  // Handle browser back button — close forum chat instead of leaving page
  useEffect(() => {
    const handlePopState = () => {
      if (activeForum) {
        closeForum();
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeForum, closeForum]);

  const sendMessage = async () => {
    if (!newMsg.trim() || !activeForum) return;
    const senderName = user ? user.full_name : guestNick.trim();
    const senderId = user ? user.id : undefined;
    if (!senderName) return;
    setSending(true);
    try {
      const r = await fetch(`${API_BASE}/api/forums/posts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forum_id: activeForum.id, user_id: senderId, user_name: senderName, text: newMsg.trim() }),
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

  // Chat view — fixed to viewport so the input is always visible on mobile
  if (activeForum) {
    return (
      <section className="fixed inset-0 top-[68px] max-sm:top-14 z-[50] bg-gradient-to-br from-[#E8F0FA] via-[#DFE9F5] to-[#F0F5FB] flex flex-col overflow-hidden">
        <div className="max-w-[800px] mx-auto px-5 w-full flex-1 flex flex-col py-4 min-h-0">
          {/* Header */}
          <div className="flex items-center gap-3 mb-4 shrink-0">
            <button onClick={closeForum} className="w-9 h-9 bg-bg rounded-full flex items-center justify-center text-muted hover:text-text transition-colors cursor-pointer shrink-0">
              <ArrowLeft size={18} />
            </button>
            <div className="flex-1 min-w-0">
              <h3 className="text-lg font-bold text-text truncate">{activeForum.name}</h3>
              <p className="text-xs text-muted truncate">{activeForum.description}</p>
            </div>
          </div>

          {/* Messages — fixed area, only this scrolls */}
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-card border border-border rounded-2xl p-4 flex flex-col-reverse gap-1.5" style={{ overscrollBehavior: 'contain' }}>
            {loading ? (
              <div className="flex items-center justify-center py-12 text-muted">
                <Loader2 size={20} className="animate-spin" />
              </div>
            ) : posts.length === 0 ? (
              <div className="text-center py-12">
                <MessageSquare size={36} className="mx-auto text-border mb-2" />
                <p className="text-sm text-muted">Пока нет сообщений. Начните обсуждение!</p>
              </div>
            ) : posts.map(p => {
              const isMe = user ? p.user_id === user.id : (guestNick && !p.user_id && (p.user_name === guestNick || p.user_name === `${guestNick.trim()} (гость)`));
              const initials = (p.user_name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
              const timeStr = p.created_at ? new Date(p.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
              return (
                <div key={p.id} className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                  <Avatar url={p.avatar_url} className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[9px] font-bold shrink-0 ${isMe ? 'bg-primary' : 'bg-secondary'}`}>
                    {initials}
                  </Avatar>
                  <div className={`flex flex-col min-w-0 ${isMe ? 'items-end' : 'items-start'}`} style={{ maxWidth: '75%' }}>
                    <div className={`text-[10px] text-muted mb-0.5 font-semibold px-1 ${isMe ? 'text-right' : ''}`}>{p.user_name}</div>
                    <div className={`inline-block px-3 py-1.5 rounded-2xl text-[13px] leading-snug ${isMe ? 'bg-primary/10 text-text rounded-br-md' : 'bg-surface text-text rounded-bl-md'}`} style={{ overflowWrap: 'break-word', wordBreak: 'break-word', maxWidth: '100%' }}>
                      {p.text}
                      <span className="inline-block text-[9px] text-muted/70 ml-2 -mb-0.5 align-bottom whitespace-nowrap">{timeStr}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Guest-mode banner: shows the current nickname and lets the user rename it inline */}
          {!user && (
            <div className="mt-2 mb-1 flex items-center gap-2 px-3 py-2 bg-primary/5 border border-primary/15 rounded-lg text-[12px] text-muted">
              <User size={13} className="text-primary shrink-0" />
              {editingGuestNick ? (
                <>
                  <input
                    type="text"
                    value={guestNick}
                    onChange={e => setGuestNick(e.target.value.slice(0, 20))}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        const trimmed = guestNick.trim() || `Гость-${Math.floor(1000 + Math.random() * 9000)}`;
                        try { localStorage.setItem('forum_guest_nick', trimmed); } catch {}
                        setGuestNick(trimmed);
                        setEditingGuestNick(false);
                      } else if (e.key === 'Escape') {
                        setEditingGuestNick(false);
                      }
                    }}
                    autoFocus
                    maxLength={20}
                    placeholder="Ваш ник"
                    className="flex-1 px-2 py-1 border border-border rounded text-[12px] bg-card focus:outline-none focus:border-primary font-[inherit]"
                  />
                  <button
                    onClick={() => {
                      const trimmed = guestNick.trim() || `Гость-${Math.floor(1000 + Math.random() * 9000)}`;
                      try { localStorage.setItem('forum_guest_nick', trimmed); } catch {}
                      setGuestNick(trimmed);
                      setEditingGuestNick(false);
                    }}
                    className="text-primary text-[11px] font-bold bg-transparent border-none cursor-pointer px-1.5 hover:underline"
                  >
                    Сохранить
                  </button>
                </>
              ) : (
                <>
                  <span>Вы в режиме гостя — <strong className="text-text font-semibold">{guestNick}</strong></span>
                  <button
                    onClick={() => setEditingGuestNick(true)}
                    className="ml-auto text-primary text-[11px] font-bold bg-transparent border-none cursor-pointer hover:underline"
                  >
                    Сменить ник
                  </button>
                </>
              )}
            </div>
          )}

          {/* Input — always available, even for guests (they have an auto-nick) */}
          <div className="mt-2">
            <div className="flex gap-2.5">
              <input
                type="text"
                value={newMsg}
                onChange={e => setNewMsg(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                placeholder={user ? 'Написать сообщение...' : 'Написать от имени ' + guestNick + '...'}
                className="flex-1 px-3.5 py-2.5 border-[1.5px] border-border rounded-xl text-sm bg-card focus:outline-none focus:border-primary transition-all font-[inherit]"
              />
              <button
                onClick={sendMessage}
                disabled={!newMsg.trim() || sending}
                className="w-10 h-10 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl flex items-center justify-center border-none cursor-pointer hover:shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
              >
                {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Forum list
  const localForum = forums.find(f => f.address_key !== 'general' && f.address_key !== 'social');
  const generalForum = forums.find(f => f.address_key === 'general');
  const socialForum = forums.find(f => f.address_key === 'social');

  return (
    <section className="py-10 min-h-[60vh]">
      <div className="max-w-[800px] mx-auto px-5">
        <div className="mb-6">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary transition-colors">
            <ArrowLeft size={16} /> На главную
          </Link>
        </div>
        <div className="text-center mb-8">
          <span className="inline-block px-3.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold tracking-wider uppercase mb-2.5">
            Сообщество
          </span>
          <h2 className="text-[28px] font-extrabold text-text max-sm:text-xl">Форум кооператива</h2>
          <p className="text-sm text-muted mt-1.5">Общайтесь с соседями, обсуждайте закупки и делитесь опытом</p>
        </div>

        {forums.length === 0 ? (
          <div className="text-center py-10 text-muted text-sm">Загрузка форумов...</div>
        ) : (
          <div className="flex flex-col gap-3 max-w-lg mx-auto">
            {/* Top — Local forum (big) — only for auth users */}
            {localForum && user && (
              <ForumCard
                forum={localForum}
                icon={<MapPin size={24} />}
                label="Ваш локальный форум"
                sublabel={localForum.description || localForum.name}
                gradient="bg-gradient-to-br from-secondary to-blue-400"
                size="big"
                unreadCount={unreadCounts[localForum.id] || 0}
                onOpen={openForum}
              />
            )}
            {/* Locked local forum placeholder for guests */}
            {!user && (
              <div className="flex flex-col items-center text-center gap-2 p-5 bg-card border-[1.5px] border-border rounded-xl opacity-50">
                <div className="w-12 h-12 bg-gradient-to-br from-secondary to-blue-400 rounded-[12px] flex items-center justify-center text-white relative">
                  <MapPin size={22} />
                  <Lock size={10} className="absolute -bottom-0.5 -right-0.5 text-white bg-muted rounded-full p-[1px]" />
                </div>
                <div className="text-sm font-bold text-text">Локальный форум</div>
                <div className="text-[11px] text-muted">Доступен после регистрации</div>
              </div>
            )}
            {/* Bottom row — General + Social */}
            <div className="grid grid-cols-2 gap-3 max-sm:gap-2">
              {generalForum && (
                <ForumCard
                  forum={generalForum}
                  icon={<Globe size={20} />}
                  label="Общий"
                  sublabel="Открыт для всех"
                  gradient="bg-gradient-to-br from-primary to-primary-light"
                  size="small"
                  unreadCount={unreadCounts[generalForum.id] || 0}
                  onOpen={openForum}
                />
              )}
              {/* Social forum: real card for users, locked placeholder for guests */}
              {user && socialForum ? (
                <ForumCard
                  forum={socialForum}
                  icon={<Heart size={20} />}
                  label="Социальный"
                  sublabel="Свободные темы"
                  gradient="bg-gradient-to-br from-pink-500 to-rose-400"
                  size="small"
                  unreadCount={unreadCounts[socialForum.id] || 0}
                  onOpen={openForum}
                />
              ) : !user && (
                <div className="flex items-center gap-3 p-4 max-sm:p-3 bg-card border-[1.5px] border-border rounded-xl opacity-50">
                  <div className="w-11 h-11 rounded-[12px] flex items-center justify-center text-white shrink-0 bg-gradient-to-br from-pink-500 to-rose-400 relative">
                    <Heart size={20} />
                    <Lock size={10} className="absolute -bottom-0.5 -right-0.5 text-white bg-muted rounded-full p-[1px]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[14px] font-bold text-text">Социальный</div>
                    <div className="text-xs text-muted">После регистрации</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
