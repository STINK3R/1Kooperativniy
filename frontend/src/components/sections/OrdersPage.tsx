import { useEffect, useRef, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Clock, Package, CheckCircle, X, ShoppingBag, Loader2, Send, ArrowLeft, MessageCircle, LogIn, ChevronDown } from 'lucide-react';
import { useAuthStore, useNotificationStore } from '../../store';
import { fetchUserOrderChats, fetchOrderMessages, sendOrderMessage } from '../../api/client';
import ImageUploader from '../ui/ImageUploader';
import AttachedImages from '../ui/AttachedImages';
import { formatPrice } from '../../utils/format';
import type { OrderChatSummary, OrderChatMessage } from '../../types';

const STATUS_MAP: Record<string, { label: string; color: string; bg: string; icon: typeof Clock }> = {
  new: { label: 'Новый', color: 'text-blue-600', bg: 'bg-blue-50', icon: Clock },
  processing: { label: 'В обработке', color: 'text-amber-600', bg: 'bg-amber-50', icon: Package },
  collecting: { label: 'Сборка', color: 'text-purple-600', bg: 'bg-purple-50', icon: Package },
  ready: { label: 'Готов к выдаче', color: 'text-teal-600', bg: 'bg-teal-50', icon: CheckCircle },
  done: { label: 'Выполнен', color: 'text-primary', bg: 'bg-primary/10', icon: CheckCircle },
  cancelled: { label: 'Отменён', color: 'text-danger', bg: 'bg-red-50', icon: X },
};

const CLOSED = new Set(['done', 'cancelled']);

function parseItems(itemsStr: string): { name: string; qty: number; price: number }[] {
  try { return typeof itemsStr === 'string' ? JSON.parse(itemsStr) : (itemsStr || []); } catch { return []; }
}

function chatTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
}

export default function OrdersPage() {
  const { user, openAuth } = useAuthStore();
  const [chats, setChats] = useState<OrderChatSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<OrderChatSummary | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const loadChats = useCallback(async (silent?: boolean) => {
    if (!user?.id) return;
    if (!silent) setLoading(true);
    const list = await fetchUserOrderChats(user.id);
    setChats(list);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    void loadChats();
    const t = setInterval(() => loadChats(true), 20000);
    return () => clearInterval(t);
  }, [loadChats]);

  // Auto-open a thread when navigated with ?order=<id>
  useEffect(() => {
    const oid = searchParams.get('order');
    if (oid && chats.length && !selected) {
      const found = chats.find(c => String(c.order_id) === oid);
      if (found) setSelected(found);
    }
  }, [searchParams, chats, selected]);

  const openChat = (c: OrderChatSummary) => {
    setSelected(c);
    // Optimistically clear the unread dot — the GET marks it seen server-side.
    setChats(prev => prev.map(x => x.order_id === c.order_id ? { ...x, unread: false } : x));
  };

  const closeChat = () => {
    setSelected(null);
    if (searchParams.get('order')) setSearchParams({});
    void loadChats(true);
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <MessageCircle size={28} className="text-primary" />
        </div>
        <h1 className="text-xl font-extrabold text-text mb-2">Сообщения по заказам</h1>
        <p className="text-sm text-muted mb-6">Войдите в аккаунт, чтобы видеть заказы и общаться с администрацией по каждому из них.</p>
        <button onClick={() => openAuth('login')} className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold cursor-pointer hover:-translate-y-0.5 transition-all">
          <LogIn size={18} /> Войти
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 sm:py-8">
      {/* Page header */}
      <div className="flex items-center gap-3 mb-4 sm:mb-5 px-1">
        <div className="w-10 h-10 bg-gradient-to-br from-primary to-primary-light rounded-xl flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(107,165,215,0.35)]">
          <MessageCircle size={19} className="text-white" />
        </div>
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-text leading-tight">Сообщения</h1>
          <p className="text-[12px] sm:text-[13px] text-muted">Чаты с администрацией по вашим заказам</p>
        </div>
      </div>

      {/* Messenger shell */}
      <div className="flex h-[calc(100dvh-200px)] min-h-[460px] max-h-[720px] border border-border rounded-2xl bg-white overflow-hidden shadow-[0_4px_24px_rgba(0,0,0,0.05)]">
        {/* ── Chat list ── */}
        <aside className={`w-full sm:w-[320px] sm:min-w-[320px] sm:border-r border-border flex-col ${selected ? 'hidden sm:flex' : 'flex'}`}>
          <div className="shrink-0 px-4 py-3 border-b border-border bg-bg/50">
            <span className="text-[12px] font-bold text-muted uppercase tracking-wider">Мои заказы</span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto" style={{ overscrollBehavior: 'contain' }}>
            {loading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <Loader2 size={26} className="animate-spin text-primary" />
                <p className="text-[13px] text-muted">Загрузка...</p>
              </div>
            ) : chats.length === 0 ? (
              <div className="text-center py-16 px-6">
                <ShoppingBag size={40} className="mx-auto text-border mb-3" />
                <p className="text-[13px] text-muted leading-relaxed">Пока нет заказов.<br />Оформите первый заказ — здесь появится чат с администрацией.</p>
              </div>
            ) : (
              chats.map(c => {
                const st = STATUS_MAP[c.status] || STATUS_MAP.new;
                const active = selected?.order_id === c.order_id;
                const preview = c.last_text
                  ? (c.last_sender === 'user' ? 'Вы: ' : '') + c.last_text
                  : 'Задайте вопрос по заказу';
                return (
                  <button
                    key={c.order_id}
                    onClick={() => openChat(c)}
                    className={`w-full text-left px-4 py-3 border-b border-border/60 cursor-pointer transition-colors ${active ? 'bg-primary/8' : 'hover:bg-bg/70'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`relative w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${active ? 'bg-primary text-white' : 'bg-primary/10 text-primary'}`}>
                        <Package size={17} />
                        {c.unread && <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-500 border-2 border-white" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-bold text-text">Заказ #{c.order_id}</span>
                          <span className="text-[11px] text-muted shrink-0">{chatTime(c.last_at || c.created_at)}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <span className={`text-[12px] truncate ${c.unread ? 'font-semibold text-text' : 'text-muted'}`}>{preview}</span>
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${st.color} ${st.bg}`}>{st.label}</span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* ── Thread ── */}
        <section className={`flex-1 min-w-0 flex-col ${selected ? 'flex' : 'hidden sm:flex'}`}>
          {selected ? (
            <OrderChatThread key={selected.order_id} chat={selected} userId={user.id} userName={user.full_name} onBack={closeChat} />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
              <div className="w-16 h-16 bg-bg rounded-2xl flex items-center justify-center mb-4">
                <MessageCircle size={28} className="text-border" />
              </div>
              <p className="text-[14px] font-semibold text-muted">Выберите заказ слева,</p>
              <p className="text-[13px] text-muted">чтобы открыть переписку с администрацией</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function OrderChatThread({ chat, userId, userName, onBack }: { chat: OrderChatSummary; userId: number; userName: string; onBack: () => void }) {
  const show = useNotificationStore(s => s.show);
  const [messages, setMessages] = useState<OrderChatMessage[]>([]);
  const [status, setStatus] = useState<string>(chat.status);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [showItems, setShowItems] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const items = parseItems(chat.items);
  const closed = CLOSED.has(status);
  const st = STATUS_MAP[status] || STATUS_MAP.new;

  const load = useCallback(async (silent?: boolean) => {
    if (!silent) setLoading(true);
    const res = await fetchOrderMessages(chat.order_id, userId);
    setMessages(res.messages);
    if (res.status) setStatus(res.status);
    setLoading(false);
  }, [chat.order_id, userId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => load(true), 15000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    // Scroll only the message container — scrollIntoView would also scroll
    // the page itself, yanking the viewport to the bottom.
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const send = async () => {
    if ((!text.trim() && !images.length) || sending) return;
    setSending(true);
    try {
      const msg = await sendOrderMessage(chat.order_id, { user_id: userId, sender_name: userName, text: text.trim(), images });
      setMessages(prev => [...prev, msg]);
      setText('');
      setImages([]);
    } catch (e) {
      show((e as Error).message || 'Не удалось отправить сообщение', 'error');
    }
    setSending(false);
  };

  return (
    <>
      {/* Thread header */}
      <div className="shrink-0 border-b border-border">
        <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-primary to-primary-dark text-white">
          <button onClick={onBack} className="sm:hidden w-7 h-7 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition cursor-pointer shrink-0">
            <ArrowLeft size={15} />
          </button>
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0 max-sm:hidden">
            <Package size={17} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[15px] leading-tight">Заказ #{chat.order_id}</div>
            <div className="text-[11px] opacity-85">Чат с администрацией · {formatPrice(chat.total)}</div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/20 shrink-0">{st.label}</span>
        </div>
        {/* Items strip */}
        <button onClick={() => setShowItems(v => !v)} className="w-full flex items-center justify-between px-4 py-2 text-[12px] text-muted bg-bg/60 hover:bg-bg cursor-pointer border-none">
          <span className="inline-flex items-center gap-1.5"><Package size={13} /> Товары в заказе ({items.length})</span>
          <ChevronDown size={14} className={`transition-transform ${showItems ? 'rotate-180' : ''}`} />
        </button>
        <AnimatePresence initial={false}>
          {showItems && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
              <div className="px-4 py-2 space-y-1 bg-bg/40 border-t border-border max-h-[140px] overflow-y-auto">
                {items.map((it, i) => (
                  <div key={i} className="flex items-center justify-between text-[12.5px]">
                    <span className="text-muted truncate flex-1 mr-2">{it.name} × {it.qty}</span>
                    <span className="text-text font-medium whitespace-nowrap">{formatPrice(it.price * it.qty)}</span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Messages */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[linear-gradient(180deg,rgba(107,165,215,0.03),transparent_120px)]" style={{ overscrollBehavior: 'contain' }}>
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 size={24} className="animate-spin text-primary" /></div>
        ) : messages.length === 0 ? (
          <div className="text-center text-muted py-10 text-sm">
            <MessageCircle size={32} className="mx-auto mb-2 opacity-30" />
            <p>Задайте вопрос по заказу — администрация ответит здесь.</p>
          </div>
        ) : (
          messages.map(msg => (
            <div key={msg.id} className={`flex ${msg.sender_type === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[78%] px-3.5 py-2 rounded-2xl text-[13px] leading-relaxed shadow-sm ${
                msg.sender_type === 'user'
                  ? 'bg-gradient-to-br from-primary to-primary-dark text-white rounded-br-sm'
                  : 'bg-white border border-border text-text rounded-bl-sm'
              }`}>
                {msg.sender_type === 'admin' && <div className="text-[10px] font-bold mb-0.5 text-primary">Администрация</div>}
                {msg.text}
                <AttachedImages images={msg.images} size="sm" className="mt-1.5" />
                <div className={`text-[9px] mt-1 text-right ${msg.sender_type === 'user' ? 'text-white/60' : 'text-muted'}`}>
                  {new Date(msg.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Input */}
      {closed ? (
        <div className="shrink-0 px-4 py-3.5 border-t border-border bg-bg text-center text-[12px] text-muted font-semibold">
          Заказ {st.label.toLowerCase()} — чат закрыт
        </div>
      ) : (
        <div className="shrink-0 px-3.5 py-3 border-t border-border bg-white">
          {images.length > 0 && (
            <div className="mb-2">
              <ImageUploader value={images} onChange={setImages} userId={userId} prefix="orderchat" max={4} compact />
            </div>
          )}
          <div className="flex items-center gap-2">
          {images.length === 0 && (
            <ImageUploader value={images} onChange={setImages} userId={userId} prefix="orderchat" max={4} compact />
          )}
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Написать администрации..."
            className="flex-1 px-4 py-2.5 border-[1.5px] border-border rounded-full text-sm bg-bg focus:bg-white focus:outline-none focus:border-primary transition-colors"
          />
          <button
            onClick={send}
            disabled={(!text.trim() && !images.length) || sending}
            className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-primary-dark text-white flex items-center justify-center cursor-pointer hover:shadow-[0_4px_14px_rgba(107,165,215,0.4)] transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
          </div>
        </div>
      )}
    </>
  );
}
