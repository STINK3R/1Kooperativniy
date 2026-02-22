import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Globe, MapPin, MessageSquare, Send, X, ArrowLeft, Loader2, Users, Lock } from 'lucide-react';
import { useAuthStore } from '../../store';

import { API_BASE } from '../../api/client';

interface Forum { id: number; name: string; address_key?: string; description?: string; }
interface ForumPost { id: number; forum_id: number; user_id?: number; user_name: string; text: string; created_at: string; }

// Simple normalize for client-side matching: lowercase, strip common prefixes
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

// ── Unread count helpers ──
function getReadKey(forumId: number) { return `forum_read_${forumId}`; }
function getLastReadId(forumId: number): number {
  return parseInt(localStorage.getItem(getReadKey(forumId)) || '0', 10);
}
function markRead(forumId: number, latestId: number) {
  if (latestId > 0) localStorage.setItem(getReadKey(forumId), String(latestId));
}

export default function Forums() {
  const { user, openAuth } = useAuthStore();
  const [generalForum, setGeneralForum] = useState<Forum | null>(null);
  const [userForum, setUserForum] = useState<Forum | null>(null);
  const [activeForum, setActiveForum] = useState<Forum | null>(null);
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [newMsg, setNewMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [unreadCounts, setUnreadCounts] = useState<Record<number, number>>({});
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const forumsRef = useRef<Forum[]>([]);

  // Fetch unread counts for all known forums
  const refreshUnreadCounts = useCallback(async (forums: Forum[]) => {
    const counts: Record<number, number> = {};
    for (const f of forums) {
      try {
        const r = await fetch(`${API_BASE}/api/forums/${f.id}/posts`);
        const data = await r.json();
        const arr: ForumPost[] = Array.isArray(data) ? data : [];
        const lastRead = getLastReadId(f.id);
        const unread = arr.filter(p => p.id > lastRead).length;
        counts[f.id] = unread;
      } catch { counts[f.id] = 0; }
    }
    setUnreadCounts(counts);
  }, []);

  // Only READ existing forums — never create
  useEffect(() => {
    if (!user) return;
    fetch(`${API_BASE}/api/forums`)
      .then(r => r.json())
      .then((data: Forum[]) => {
        const list = Array.isArray(data) ? data : [];
        const general = list.find(f => f.address_key === 'general');
        if (general) setGeneralForum(general);
        let local: Forum | undefined;
        if (user?.address) {
          const userKey = normalizeAddressKey(user.address);
          local = list.find(f => f.address_key && f.address_key !== 'general' && normalizeAddressKey(f.address_key) === userKey);
          if (local) setUserForum(local);
        }
        const known = [general, local].filter(Boolean) as Forum[];
        forumsRef.current = known;
        refreshUnreadCounts(known);
      })
      .catch(() => {});
  }, [user, refreshUnreadCounts]);

  // Real-time polling when chat modal is open (every 5s)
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
    try {
      const r = await fetch(`${API_BASE}/api/forums/${forum.id}/posts`);
      const data = await r.json();
      const arr = Array.isArray(data) ? data : [];
      setPosts(arr);
      // Mark as read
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
    // Refresh unread counts for all forums
    if (forumsRef.current.length) refreshUnreadCounts(forumsRef.current);
  }, [activeForum, posts, refreshUnreadCounts]);

  const sendMessage = async () => {
    if (!newMsg.trim() || !activeForum || !user) return;
    setSending(true);
    try {
      const r = await fetch(`${API_BASE}/api/forums/posts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forum_id: activeForum.id, user_id: user.id, user_name: user.full_name, text: newMsg.trim() }),
      });
      const post = await r.json();
      if (post?.id) { setPosts(prev => [post, ...prev]); setNewMsg(''); }
    } catch { /* silent */ }
    setSending(false);
  };

  // Unread badge component
  const UnreadBadge = ({ forumId }: { forumId: number }) => {
    const count = unreadCounts[forumId] || 0;
    if (count <= 0) return null;
    return (
      <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] bg-danger text-white rounded-full text-[10px] font-bold grid place-items-center border-2 border-white shadow-sm z-10 px-[4px] leading-[1] box-border">
        {count > 99 ? '99+' : count}
      </span>
    );
  };

  return (
    <section id="forums" className="py-14 bg-white border-b border-border max-sm:py-10">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="text-center mb-9">
          <span className="inline-block px-3.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold tracking-wider uppercase mb-2.5">
            Сообщество
          </span>
          <h3 className="text-[30px] font-extrabold text-text tracking-tight max-md:text-2xl max-sm:text-[22px]">
            Форум кооператива
          </h3>
          <p className="text-[15px] text-muted mt-2 max-sm:text-[13px]">
            Общайтесь с соседями, обсуждайте закупки и делитесь опытом
          </p>
        </div>

        {/* Not logged in — show lock */}
        {!user ? (
          <div className="flex flex-col items-center gap-4 max-w-md mx-auto py-10">
            <div className="w-16 h-16 bg-bg rounded-full flex items-center justify-center border-2 border-border">
              <Lock size={28} className="text-muted" />
            </div>
            <div className="text-center">
              <div className="text-base font-bold text-text mb-1">Форум доступен участникам</div>
              <div className="text-sm text-muted mb-4">Войдите или зарегистрируйтесь, чтобы читать и писать сообщения</div>
              <button onClick={() => openAuth('login')} className="px-6 py-2.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-sm font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all">
                Войти
              </button>
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-5 max-w-2xl mx-auto max-sm:grid-cols-1">
          {/* General forum */}
          {generalForum ? (
            <div
              onClick={() => openForum(generalForum)}
              role="button"
              tabIndex={0}
              onKeyDown={e => { if (e.key === 'Enter') openForum(generalForum); }}
              className="relative flex flex-col items-center gap-4 p-8 bg-bg border-[1.5px] border-border rounded-xl cursor-pointer hover:border-primary hover:shadow-[0_4px_20px_rgba(46,125,50,0.15)] hover:-translate-y-1 transition-all max-sm:p-6 w-full"
            >
              <div className="relative">
                <div className="w-16 h-16 bg-gradient-to-br from-primary to-primary-light rounded-[14px] flex items-center justify-center text-white">
                  <Globe size={28} />
                </div>
                <UnreadBadge forumId={generalForum.id} />
              </div>
              <div className="text-center">
                <div className="text-base font-bold text-text mb-1">Общий форум</div>
                <div className="text-xs text-muted leading-relaxed mb-2">
                  Общий форум для всех участников кооператива
                </div>
                <div className="flex items-center justify-center gap-1.5 text-primary text-xs font-semibold">
                  <MessageSquare size={13} /> Обсуждения
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 p-8 bg-bg border-[1.5px] border-border rounded-xl max-sm:p-6 opacity-60">
              <div className="w-16 h-16 bg-gradient-to-br from-primary to-primary-light rounded-[14px] flex items-center justify-center text-white">
                <Globe size={28} />
              </div>
              <div className="text-center">
                <div className="text-base font-bold text-text mb-1">Общий форум</div>
                <div className="text-xs text-muted leading-relaxed">
                  Форум будет создан администратором
                </div>
              </div>
            </div>
          )}

          {/* Local forum */}
          {userForum ? (
            <div
              onClick={() => openForum(userForum)}
              role="button"
              tabIndex={0}
              onKeyDown={e => { if (e.key === 'Enter') openForum(userForum); }}
              className="relative flex flex-col items-center gap-4 p-8 bg-bg border-[1.5px] border-border rounded-xl cursor-pointer hover:border-secondary hover:shadow-[0_4px_20px_rgba(21,101,192,0.15)] hover:-translate-y-1 transition-all max-sm:p-6 w-full"
            >
              <div className="relative">
                <div className="w-16 h-16 bg-gradient-to-br from-secondary to-blue-400 rounded-[14px] flex items-center justify-center text-white">
                  <MapPin size={28} />
                </div>
                <UnreadBadge forumId={userForum.id} />
              </div>
              <div className="text-center">
                <div className="text-base font-bold text-text mb-1">Ваш локальный форум</div>
                <div className="text-xs text-muted leading-relaxed mb-2">
                  {userForum.description || `Форум для адреса: ${userForum.name}`}
                </div>
                <div className="flex items-center justify-center gap-1.5 text-secondary text-xs font-semibold">
                  <Users size={13} /> Соседи
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-4 p-8 bg-bg border-[1.5px] border-border rounded-xl max-sm:p-6">
              <div className="w-16 h-16 bg-gradient-to-br from-secondary to-blue-400 rounded-[14px] flex items-center justify-center text-white">
                <MapPin size={28} />
              </div>
              <div className="text-center">
                <div className="text-base font-bold text-text mb-1">Локальный форум</div>
                <div className="text-xs text-muted leading-relaxed">
                  Форум по вашему адресу не найден
                </div>
              </div>
            </div>
          )}
        </div>
        )}

        {/* Forum Chat Modal */}
        <AnimatePresence>
          {activeForum && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/55 p-4"
              onClick={closeForum}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
                className="bg-white rounded-2xl max-w-lg w-full max-h-[80vh] overflow-hidden shadow-2xl flex flex-col"
                onClick={e => e.stopPropagation()}
              >
                {/* Header */}
                <div className="flex items-center gap-3 px-5 py-4 border-b border-border bg-gradient-to-r from-primary/5 to-transparent shrink-0">
                  <button onClick={closeForum} className="w-8 h-8 bg-bg rounded-full flex items-center justify-center text-muted hover:text-text transition-colors cursor-pointer">
                    <ArrowLeft size={16} />
                  </button>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-[15px] font-bold text-text truncate">{activeForum.name}</h4>
                    <p className="text-[11px] text-muted truncate">{activeForum.description}</p>
                  </div>
                  <button onClick={closeForum} className="w-8 h-8 bg-bg rounded-full flex items-center justify-center text-muted hover:bg-red-50 hover:text-danger transition-colors cursor-pointer">
                    <X size={14} />
                  </button>
                </div>

                {/* Messages — Telegram-style bubbles */}
                <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 flex flex-col-reverse gap-1.5 min-h-[200px]" style={{ overscrollBehavior: 'contain' }}>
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
                    const isMe = user && p.user_id === user.id;
                    const initials = (p.user_name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
                    const timeStr = p.created_at ? new Date(p.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                    return (
                      <div key={p.id} className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : ''}`}>
                        <div className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-[9px] font-bold shrink-0 ${isMe ? 'bg-primary' : 'bg-secondary'}`}>
                          {initials}
                        </div>
                        <div className={`flex flex-col min-w-0 ${isMe ? 'items-end' : 'items-start'}`} style={{ maxWidth: '75%' }}>
                          <div className={`text-[10px] text-muted mb-0.5 font-semibold px-1 ${isMe ? 'text-right' : ''}`}>{p.user_name}</div>
                          <div className={`inline-block px-3 py-1.5 rounded-2xl text-[13px] leading-snug ${isMe ? 'bg-primary/10 text-text rounded-br-md' : 'bg-[#F0F0F0] text-text rounded-bl-md'}`} style={{ overflowWrap: 'break-word', wordBreak: 'break-word', maxWidth: '100%' }}>
                            {p.text}
                            <span className="inline-block text-[9px] text-muted/70 ml-2 -mb-0.5 align-bottom whitespace-nowrap">{timeStr}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Input */}
                <div className="border-t border-border p-3 flex gap-2.5 shrink-0">
                  <input
                    type="text"
                    value={newMsg}
                    onChange={e => setNewMsg(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                    placeholder="Написать сообщение..."
                    className="flex-1 px-3.5 py-2.5 border-[1.5px] border-border rounded-xl text-sm bg-bg focus:outline-none focus:border-primary transition-all font-[inherit]"
                  />
                  <button
                    onClick={sendMessage}
                    disabled={!newMsg.trim() || sending}
                    className="w-10 h-10 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl flex items-center justify-center border-none cursor-pointer hover:shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                  >
                    {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
