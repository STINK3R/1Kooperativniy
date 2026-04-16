import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageCircle, X, Send, ChevronLeft, Plus } from 'lucide-react';
import { useAuthStore } from '../../store';
import { useSupportStore } from '../../store/support';
import {
  createSupportTicket,
  fetchUserTickets,
  fetchTicketMessages,
  sendTicketMessage,
} from '../../api/client';
import type { SupportTicket, SupportMessage } from '../../types';

/**
 * Unified support chat modal — single source of truth for both the main-page
 * "Написать запрос" CTA (SupportSection) and the floating bubble
 * (SupportWidget). Centered, auto-height (with a max-height cap) so the
 * new-ticket form doesn't leave a big empty strip below the Send button.
 */
export default function SupportChatModal() {
  const { user } = useAuthStore();
  const { isOpen, startInNew, close } = useSupportStore();

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(false);

  // New ticket form
  const [showNew, setShowNew] = useState(false);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [guestName, setGuestName] = useState(() => {
    try { return localStorage.getItem('support_guest_name') || ''; } catch { return ''; }
  });

  // Message input
  const [msgText, setMsgText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // On open: load the user's tickets (if logged in) or go straight to new-ticket
  // form (guests / explicit trigger).
  useEffect(() => {
    if (!isOpen) {
      setActiveTicket(null);
      setShowNew(false);
      setMessages([]);
      return;
    }
    if (!user) {
      setShowNew(true);
      return;
    }
    if (startInNew) {
      setShowNew(true);
    } else {
      setShowNew(false);
    }
    setLoading(true);
    fetchUserTickets(user.id)
      .then(t => { setTickets(t); })
      .catch(() => { /* ignore */ })
      .finally(() => setLoading(false));
  }, [isOpen, user, startInNew]);

  useEffect(() => {
    if (activeTicket) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeTicket]);

  const openTicket = async (ticket: SupportTicket) => {
    setActiveTicket(ticket);
    setLoading(true);
    try {
      const msgs = await fetchTicketMessages(ticket.id);
      setMessages(msgs);
    } catch { setMessages([]); }
    setLoading(false);
  };

  const handleCreateTicket = async () => {
    const senderName = user ? user.full_name : guestName.trim();
    if (!senderName || !subject.trim() || !text.trim()) return;
    if (!user) {
      try { localStorage.setItem('support_guest_name', guestName.trim()); } catch {
        /* ignore */
      }
    }
    setLoading(true);
    try {
      await createSupportTicket({
        user_id: user?.id || 0,
        user_name: senderName,
        subject: subject.trim(),
        text: text.trim(),
      });
      setSubject('');
      setText('');
      setShowNew(false);
      if (user) {
        const updated = await fetchUserTickets(user.id);
        setTickets(updated);
      }
    } catch { /* ignore */ }
    setLoading(false);
  };

  const handleSendMessage = async () => {
    if (!activeTicket || !msgText.trim()) return;
    const senderName = user ? user.full_name : guestName.trim();
    if (!senderName) return;
    try {
      const msg = await sendTicketMessage(activeTicket.id, {
        sender_type: 'user',
        sender_name: senderName,
        text: msgText.trim(),
      }) as SupportMessage;
      setMessages(prev => [...prev, msg]);
      setMsgText('');
    } catch { /* ignore */ }
  };

  const statusLabel: Record<string, { text: string; color: string }> = {
    open: { text: 'Открыт', color: 'bg-primary/20 text-primary' },
    in_progress: { text: 'В работе', color: 'bg-yellow-500/20 text-yellow-600' },
    closed: { text: 'Закрыт', color: 'bg-surface text-muted' },
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-[3000] backdrop-blur-sm"
            onClick={close}
          />
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            // Centered, auto-height modal — caps at 640px or 85vh so tall content
            // still scrolls, but short content (like the new-ticket form) doesn't
            // leave empty space below the Send button.
            className="fixed inset-0 z-[3100] flex items-center justify-center p-4 pointer-events-none"
          >
            <div
              className="pointer-events-auto w-full max-w-lg bg-card rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-border"
              style={{ maxHeight: 'min(640px, 85vh)' }}
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center gap-3 px-5 py-3.5 bg-gradient-to-r from-primary to-primary-dark text-white shrink-0">
                {activeTicket && (
                  <button
                    onClick={() => { setActiveTicket(null); setMessages([]); }}
                    className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition cursor-pointer"
                  >
                    <ChevronLeft size={16} />
                  </button>
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[15px] truncate">
                    {activeTicket ? activeTicket.subject : 'Чат запросов'}
                  </div>
                  {!activeTicket && (
                    <div className="text-[11px] opacity-80">Задайте вопрос — мы ответим</div>
                  )}
                </div>
                <button
                  onClick={close}
                  className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 min-h-0 overflow-y-auto" style={{ overscrollBehavior: 'contain' }}>
                {activeTicket ? (
                  <div className="p-4 space-y-3">
                    {loading ? (
                      <div className="text-center text-muted py-8 text-sm">Загрузка...</div>
                    ) : messages.length === 0 ? (
                      <div className="text-center text-muted py-8 text-sm">Нет сообщений</div>
                    ) : (
                      messages.map(msg => (
                        <div key={msg.id} className={`flex ${msg.sender_type === 'user' ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-[13px] leading-relaxed ${
                            msg.sender_type === 'user'
                              ? 'bg-primary text-white rounded-br-sm'
                              : 'bg-surface text-text rounded-bl-sm'
                          }`}>
                            {msg.sender_type === 'admin' && (
                              <div className="text-[10px] font-bold mb-0.5 opacity-70">Администратор</div>
                            )}
                            {msg.text}
                            <div className={`text-[9px] mt-1 ${msg.sender_type === 'user' ? 'text-white/60' : 'text-muted'}`}>
                              {new Date(msg.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                ) : showNew ? (
                  // Compact new-ticket form — natural height so modal doesn't
                  // stretch to fill all vertical space.
                  <div className="p-4 space-y-2.5">
                    {!user && (
                      <div>
                        <label className="text-[11px] font-semibold text-muted uppercase tracking-wider block mb-1">Ваше имя</label>
                        <input
                          type="text"
                          placeholder="Как к вам обращаться"
                          value={guestName}
                          onChange={e => setGuestName(e.target.value)}
                          maxLength={30}
                          className="w-full px-3.5 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:border-primary"
                        />
                      </div>
                    )}
                    <div>
                      <label className="text-[11px] font-semibold text-muted uppercase tracking-wider block mb-1">Тема</label>
                      <input
                        type="text"
                        placeholder="Коротко: что у вас случилось"
                        value={subject}
                        onChange={e => setSubject(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-muted uppercase tracking-wider block mb-1">Сообщение</label>
                      <textarea
                        placeholder="Опишите вопрос подробнее..."
                        value={text}
                        onChange={e => setText(e.target.value)}
                        rows={4}
                        className="w-full px-3.5 py-2.5 border border-border rounded-lg text-sm resize-none focus:outline-none focus:border-primary"
                      />
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={handleCreateTicket}
                        disabled={loading || !subject.trim() || !text.trim() || (!user && !guestName.trim())}
                        className="flex-1 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold cursor-pointer hover:bg-primary-dark transition disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {loading ? 'Отправка...' : 'Отправить'}
                      </button>
                      {user && (
                        <button
                          onClick={() => setShowNew(false)}
                          className="px-4 py-2.5 bg-surface text-muted rounded-lg text-sm font-semibold cursor-pointer hover:bg-border/50 transition"
                        >
                          Назад
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-4">
                    <button
                      onClick={() => setShowNew(true)}
                      className="w-full flex items-center justify-center gap-2 py-3 mb-3 bg-primary/10 text-primary border border-primary/25 rounded-xl text-sm font-semibold cursor-pointer hover:bg-primary/15 transition"
                    >
                      <Plus size={16} /> Новое обращение
                    </button>
                    {tickets.length === 0 ? (
                      <div className="text-center text-muted py-6 text-sm">
                        <MessageCircle size={32} className="mx-auto mb-2 opacity-30" />
                        <p>Нет обращений</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {tickets.map(t => {
                          const st = statusLabel[t.status] || statusLabel.open;
                          return (
                            <button
                              key={t.id}
                              onClick={() => openTicket(t)}
                              className="w-full text-left p-3 rounded-xl border border-border hover:border-primary/30 hover:bg-primary/5 transition cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="text-[13px] font-semibold text-text truncate">{t.subject}</span>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${st.color}`}>{st.text}</span>
                              </div>
                              <div className="text-[11px] text-muted">
                                {new Date(t.updated_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Message input (when viewing a ticket) */}
              {activeTicket && activeTicket.status !== 'closed' && (
                <div className="flex items-center gap-2 px-4 py-3 border-t border-border bg-card shrink-0">
                  <input
                    type="text"
                    value={msgText}
                    onChange={e => setMsgText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSendMessage(); } }}
                    placeholder="Сообщение..."
                    className="flex-1 px-3.5 py-2 border border-border rounded-full text-sm focus:outline-none focus:border-primary"
                  />
                  <button
                    onClick={handleSendMessage}
                    disabled={!msgText.trim()}
                    className="w-9 h-9 rounded-full bg-primary text-white flex items-center justify-center cursor-pointer hover:bg-primary-dark transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  >
                    <Send size={16} />
                  </button>
                </div>
              )}
              {activeTicket && activeTicket.status === 'closed' && (
                <div className="px-4 py-3 border-t border-border bg-surface text-center text-[12px] text-muted font-semibold shrink-0">
                  Обращение закрыто
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
