import { useState, useEffect, useRef, useCallback } from 'react';
import { Send, MessageSquare, User, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { API_BASE } from '../../api/client';
import useScrollLock from '../../hooks/useScrollLock';

interface ChatMessage {
  id: number;
  nickname: string;
  text: string;
  created_at: string;
}

export default function PublicChat() {
  const [open, setOpen] = useState(false);
  useScrollLock(open);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [nickname, setNickname] = useState(() => {
    try { return localStorage.getItem('public_chat_nick') || ''; } catch { return ''; }
  });
  const [text, setText] = useState('');
  const [nickSaved, setNickSaved] = useState(() => !!nickname);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/public-chat?limit=50`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) setMessages(data);
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    if (!open) return;
    loadMessages();
    const interval = setInterval(loadMessages, 8000);
    return () => clearInterval(interval);
  }, [loadMessages, open]);

  useEffect(() => {
    if (open) messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const handleSaveNick = () => {
    if (!nickname.trim()) return;
    try { localStorage.setItem('public_chat_nick', nickname.trim()); } catch { /* */ }
    setNickSaved(true);
  };

  const handleSend = async () => {
    if (!text.trim() || !nickname.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch(`${API_BASE}/api/public-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: nickname.trim(), text: text.trim() }),
      });
      if (res.ok) {
        setText('');
        await loadMessages();
      }
    } catch { /* ignore */ }
    setSending(false);
  };

  return (
    <>
      {/* Floating button — left side, above SupportWidget */}
      <button
        onClick={() => setOpen(true)}
        className="fixed right-5 bottom-24 z-[1000] w-14 h-14 bg-gradient-to-br from-primary to-primary-dark text-white rounded-full flex items-center justify-center shadow-[0_4px_25px_rgba(107,165,215,0.4)] hover:scale-110 hover:shadow-[0_6px_35px_rgba(107,165,215,0.5)] transition-all cursor-pointer"
        title="Чат кооператива"
      >
        <MessageSquare size={22} />
      </button>

      {/* Modal overlay */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/60 p-4"
            onClick={() => setOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              transition={{ duration: 0.2 }}
              className="w-full max-w-lg bg-card border border-border rounded-2xl overflow-hidden shadow-[0_8px_60px_rgba(107,165,215,0.2)] flex flex-col max-h-[80vh]"
              onClick={e => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-surface">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-primary/15 flex items-center justify-center">
                    <MessageSquare size={18} className="text-primary" />
                  </div>
                  <div>
                    <h3 className="text-[15px] font-bold text-text">Чат кооператива</h3>
                    <p className="text-[11px] text-muted">Общайтесь без регистрации</p>
                  </div>
                </div>
                <button
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-muted hover:text-text hover:bg-white/10 transition cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Messages */}
              <div
                ref={containerRef}
                className="flex-1 overflow-y-auto px-5 py-4 space-y-3 scrollbar-hide min-h-[200px]"
                style={{ overscrollBehavior: 'contain' }}
              >
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center text-muted py-10">
                    <MessageSquare size={36} className="opacity-20 mb-2" />
                    <p className="text-sm">Пока нет сообщений. Напишите первым!</p>
                  </div>
                ) : (
                  messages.map(msg => (
                    <div key={msg.id} className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center text-primary text-xs font-bold shrink-0 mt-0.5">
                        {msg.nickname.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="text-[13px] font-bold text-primary">{msg.nickname}</span>
                          <span className="text-[10px] text-muted">
                            {new Date(msg.created_at).toLocaleString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="text-[13px] text-text leading-relaxed mt-0.5 break-words">{msg.text}</p>
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input area */}
              <div className="border-t border-border px-4 py-3 bg-surface">
                {!nickSaved ? (
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                      <input
                        type="text"
                        value={nickname}
                        onChange={e => setNickname(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') handleSaveNick(); }}
                        placeholder="Ваш никнейм"
                        maxLength={20}
                        className="w-full pl-9 pr-3 py-2.5 rounded-full text-sm focus:outline-none"
                      />
                    </div>
                    <button
                      onClick={handleSaveNick}
                      disabled={!nickname.trim()}
                      className="px-5 py-2.5 bg-gradient-to-r from-primary to-primary-dark text-white rounded-full text-sm font-bold cursor-pointer hover:shadow-[0_0_20px_rgba(107,165,215,0.3)] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Войти
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setNickSaved(false)}
                      className="w-8 h-8 rounded-full bg-primary/15 flex items-center justify-center text-primary text-xs font-bold shrink-0 cursor-pointer hover:bg-primary/25 transition"
                      title={`Сменить ник (${nickname})`}
                    >
                      {nickname.charAt(0).toUpperCase()}
                    </button>
                    <input
                      type="text"
                      value={text}
                      onChange={e => setText(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                      placeholder="Написать сообщение..."
                      maxLength={500}
                      className="flex-1 px-3.5 py-2.5 rounded-full text-sm focus:outline-none"
                    />
                    <button
                      onClick={handleSend}
                      disabled={!text.trim() || sending}
                      className="w-9 h-9 rounded-full bg-primary text-white flex items-center justify-center cursor-pointer hover:bg-primary-dark transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                    >
                      <Send size={16} />
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
