import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageCircle, X, Send, ChevronLeft, Plus } from 'lucide-react';
import { useAuthStore } from '../../store';
import {
  createSupportTicket,
  fetchUserTickets,
  fetchTicketMessages,
  sendTicketMessage,
  fetchSupportUnreadCount,
} from '../../api/client';
import type { SupportTicket, SupportMessage } from '../../types';

export default function SupportWidget() {
  const { user } = useAuthStore();
  const [open, setOpen] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(false);

  // New ticket form
  const [showNew, setShowNew] = useState(false);
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');

  // Message input
  const [msgText, setMsgText] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  // Poll for unread support replies (works even when chat is closed)
  useEffect(() => {
    if (!user?.id) return;
    const check = () => {
      fetchSupportUnreadCount(user.id).then(count => {
        if (!open) setUnreadCount(count);
      }).catch(() => {});
      fetchUserTickets(user.id).then(t => {
        if (!open) setTickets(t);
      }).catch(() => {});
    };
    check();
    const interval = setInterval(check, 15000);
    return () => clearInterval(interval);
  }, [user, open]);

  useEffect(() => {
    if (open && user?.id) {
      fetchUserTickets(user.id).then(t => { setTickets(t); setUnreadCount(0); }).catch(() => {});
    }
  }, [open, user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Lock body scroll when support chat is open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
      document.body.style.touchAction = 'none';
    }
    return () => { document.body.style.overflow = ''; document.body.style.touchAction = ''; };
  }, [open]);

  const openTicket = async (ticket: SupportTicket) => {
    setActiveTicket(ticket);
    setLoading(true);
    try {
      const msgs = await fetchTicketMessages(ticket.id);
      setMessages(msgs);
    } catch {
      setMessages([]);
    }
    setLoading(false);
  };

  const handleCreateTicket = async () => {
    if (!user || !subject.trim() || !text.trim()) return;
    setLoading(true);
    try {
      await createSupportTicket({
        user_id: user.id,
        user_name: user.full_name,
        subject: subject.trim(),
        text: text.trim(),
      });
      setSubject('');
      setText('');
      setShowNew(false);
      const updated = await fetchUserTickets(user.id);
      setTickets(updated);
    } catch { /* ignore */ }
    setLoading(false);
  };

  const handleSendMessage = async () => {
    if (!user || !activeTicket || !msgText.trim()) return;
    try {
      const msg = await sendTicketMessage(activeTicket.id, {
        sender_type: 'user',
        sender_name: user.full_name,
        text: msgText.trim(),
      }) as SupportMessage;
      setMessages(prev => [...prev, msg]);
      setMsgText('');
    } catch { /* ignore */ }
  };

  const statusLabel: Record<string, { text: string; color: string }> = {
    open: { text: 'Открыт', color: 'bg-blue-100 text-blue-700' },
    in_progress: { text: 'В работе', color: 'bg-yellow-100 text-yellow-700' },
    closed: { text: 'Закрыт', color: 'bg-gray-100 text-gray-500' },
  };

  if (!user) return null;

  return (
    <>
      {/* Floating button — smaller (like cart FAB), positioned higher */}
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-20 right-5 max-sm:right-3 max-sm:bottom-24 z-[1500] w-[48px] h-[48px] max-sm:w-[42px] max-sm:h-[42px] rounded-full bg-gradient-to-br from-primary to-primary-light text-white shadow-[0_4px_20px_rgba(46,125,50,0.4)] hover:shadow-[0_6px_28px_rgba(46,125,50,0.55)] hover:scale-105 transition-all flex items-center justify-center cursor-pointer"
      >
        <MessageCircle size={20} className="max-sm:w-[17px] max-sm:h-[17px]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] flex items-center justify-center px-1 rounded-full bg-red-500 text-white text-[11px] font-bold leading-none">{unreadCount}</span>
        )}
      </button>

      {/* Chat panel */}
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/30 z-[1600] backdrop-blur-sm"
              onClick={() => { setOpen(false); setActiveTicket(null); setShowNew(false); }}
            />
            <motion.div
              initial={{ opacity: 0, y: 30, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 30, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="fixed bottom-[120px] right-5 z-[1700] w-[380px] max-sm:w-[calc(100%-2rem)] max-sm:right-4 max-sm:left-4 max-sm:bottom-4 max-sm:top-auto bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
              style={{ maxHeight: 'min(520px, 75vh)' }}
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center gap-3 px-5 py-3.5 bg-gradient-to-r from-primary to-primary-light text-white shrink-0">
                {activeTicket && (
                  <button onClick={() => { setActiveTicket(null); setMessages([]); }} className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition cursor-pointer">
                    <ChevronLeft size={16} />
                  </button>
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-[15px] truncate">
                    {activeTicket ? activeTicket.subject : 'Поддержка'}
                  </div>
                  {!activeTicket && <div className="text-[11px] opacity-80">Мы всегда на связи</div>}
                </div>
                <button onClick={() => { setOpen(false); setActiveTicket(null); setShowNew(false); }} className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition cursor-pointer">
                  <X size={16} />
                </button>
              </div>

              {/* Content */}
              <div className="flex-1 min-h-0 overflow-y-auto" style={{ overscrollBehavior: 'contain' }}>
                {activeTicket ? (
                  /* Messages view */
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
                              : 'bg-gray-100 text-text rounded-bl-sm'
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
                  /* New ticket form */
                  <div className="p-4 space-y-3">
                    <input
                      type="text"
                      placeholder="Тема обращения"
                      value={subject}
                      onChange={e => setSubject(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:border-primary"
                    />
                    <textarea
                      placeholder="Опишите вашу проблему..."
                      value={text}
                      onChange={e => setText(e.target.value)}
                      rows={4}
                      className="w-full px-3.5 py-2.5 border border-border rounded-lg text-sm resize-none focus:outline-none focus:border-primary"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleCreateTicket}
                        disabled={loading || !subject.trim() || !text.trim()}
                        className="flex-1 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold cursor-pointer hover:bg-primary-light transition disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {loading ? 'Отправка...' : 'Отправить'}
                      </button>
                      <button
                        onClick={() => setShowNew(false)}
                        className="px-4 py-2.5 bg-gray-100 text-muted rounded-lg text-sm font-semibold cursor-pointer hover:bg-gray-200 transition"
                      >
                        Назад
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Tickets list */
                  <div className="p-4">
                    <button
                      onClick={() => setShowNew(true)}
                      className="w-full flex items-center justify-center gap-2 py-3 mb-3 bg-primary/5 text-primary border border-primary/20 rounded-xl text-sm font-semibold cursor-pointer hover:bg-primary/10 transition"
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
                              className="w-full text-left p-3 rounded-xl border border-border hover:border-primary/30 hover:bg-primary/3 transition cursor-pointer"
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
                <div className="flex items-center gap-2 px-4 py-3 border-t border-border bg-white">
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
                    className="w-9 h-9 rounded-full bg-primary text-white flex items-center justify-center cursor-pointer hover:bg-primary-light transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                  >
                    <Send size={16} />
                  </button>
                </div>
              )}
              {activeTicket && activeTicket.status === 'closed' && (
                <div className="px-4 py-3 border-t border-border bg-gray-50 text-center text-[12px] text-muted font-semibold">
                  Обращение закрыто
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
