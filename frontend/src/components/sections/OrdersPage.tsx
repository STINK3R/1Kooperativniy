import { useEffect, useRef, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Clock, Package, CheckCircle, X, ShoppingBag, Loader2, Send, ArrowLeft, MessageCircle, LogIn } from 'lucide-react';
import { useOrderStore, useAuthStore, useNotificationStore } from '../../store';
import { fetchOrderMessages, sendOrderMessage } from '../../api/client';
import { formatPrice, formatDate } from '../../utils/format';
import type { Order, OrderChatMessage } from '../../types';

const STATUS_MAP: Record<string, { label: string; color: string; bg: string; icon: typeof Clock }> = {
  new: { label: 'Новый', color: 'text-blue-600', bg: 'bg-blue-50', icon: Clock },
  processing: { label: 'В обработке', color: 'text-amber-600', bg: 'bg-amber-50', icon: Package },
  collecting: { label: 'Сборка', color: 'text-purple-600', bg: 'bg-purple-50', icon: Package },
  ready: { label: 'Готов к выдаче', color: 'text-teal-600', bg: 'bg-teal-50', icon: CheckCircle },
  done: { label: 'Выполнен', color: 'text-primary', bg: 'bg-primary/10', icon: CheckCircle },
  cancelled: { label: 'Отменён', color: 'text-danger', bg: 'bg-red-50', icon: X },
};

const CLOSED = new Set(['done', 'cancelled']);

function parseItems(order: Order): { name: string; qty: number; price: number }[] {
  try { return typeof order.items === 'string' ? JSON.parse(order.items) : (order.items || []); } catch { return []; }
}

export default function OrdersPage() {
  const { orders, ordersLoading, loadOrders } = useOrderStore();
  const { user, openAuth } = useAuthStore();
  const [selected, setSelected] = useState<Order | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (user) void loadOrders();
  }, [user, loadOrders]);

  // Auto-open a thread when navigated with ?order=<id>
  useEffect(() => {
    const oid = searchParams.get('order');
    if (oid && orders.length) {
      const found = orders.find(o => String(o.id) === oid && !o.is_vip);
      if (found) setSelected(found);
    }
  }, [searchParams, orders]);

  if (!user) {
    return (
      <div className="max-w-lg mx-auto px-4 py-24 text-center">
        <ShoppingBag size={48} className="mx-auto text-border mb-4" />
        <h1 className="text-xl font-extrabold text-text mb-2">Мои заказы</h1>
        <p className="text-sm text-muted mb-6">Войдите в аккаунт, чтобы видеть заказы и общаться с администрацией по каждому из них.</p>
        <button onClick={() => openAuth('login')} className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold cursor-pointer hover:-translate-y-0.5 transition-all">
          <LogIn size={18} /> Войти
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-8">
      {selected ? (
        <OrderChat
          order={selected}
          userId={user.id}
          userName={user.full_name}
          onBack={() => { setSelected(null); if (searchParams.get('order')) setSearchParams({}); }}
        />
      ) : (
        <>
          <div className="flex items-center gap-2.5 mb-5">
            <ShoppingBag size={22} className="text-primary" />
            <h1 className="text-xl sm:text-2xl font-extrabold text-text">Мои заказы</h1>
          </div>
          {ordersLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 size={28} className="animate-spin text-primary" />
              <p className="text-sm text-muted">Загрузка заказов...</p>
            </div>
          ) : orders.length === 0 ? (
            <div className="text-center py-20">
              <ShoppingBag size={48} className="mx-auto text-border mb-3" />
              <p className="text-sm text-muted">У вас пока нет заказов</p>
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map(order => {
                const st = STATUS_MAP[order.status] || STATUS_MAP.new;
                const Icon = st.icon;
                const items = parseItems(order);
                return (
                  <button
                    key={`${order.is_vip ? 'vip' : 'ord'}-${order.id}`}
                    onClick={() => setSelected(order)}
                    className="w-full text-left border border-border rounded-xl p-4 bg-white hover:border-primary/40 hover:shadow-[0_2px_12px_rgba(107,165,215,0.1)] transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-[15px] font-bold text-text">Заказ #{order.id}</span>
                      <span className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${st.color} ${st.bg}`}>
                        <Icon size={11} /> {st.label}
                      </span>
                    </div>
                    <div className="text-[13px] text-muted truncate mb-2">
                      {items.map(i => `${i.name} × ${i.qty}`).join(', ') || '—'}
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] text-muted">{formatDate(order.created_at)}</span>
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-primary">
                        <MessageCircle size={13} /> Открыть чат · {formatPrice(order.total)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function OrderChat({ order, userId, userName, onBack }: { order: Order; userId: number; userName: string; onBack: () => void }) {
  const show = useNotificationStore(s => s.show);
  const [messages, setMessages] = useState<OrderChatMessage[]>([]);
  const [status, setStatus] = useState<string>(order.status);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showItems, setShowItems] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const items = parseItems(order);
  const closed = CLOSED.has(status);
  const st = STATUS_MAP[status] || STATUS_MAP.new;

  const load = useCallback(async (silent?: boolean) => {
    if (!silent) setLoading(true);
    const res = await fetchOrderMessages(order.id, userId);
    setMessages(res.messages);
    if (res.status) setStatus(res.status);
    setLoading(false);
  }, [order.id, userId]);

  useEffect(() => {
    void load();
    const t = setInterval(() => load(true), 15000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const msg = await sendOrderMessage(order.id, { user_id: userId, sender_name: userName, text: text.trim() });
      setMessages(prev => [...prev, msg]);
      setText('');
    } catch (e) {
      show((e as Error).message || 'Не удалось отправить сообщение', 'error');
    }
    setSending(false);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-140px)] min-h-[420px] border border-border rounded-2xl bg-white overflow-hidden shadow-sm">
      {/* Header */}
      <div className="shrink-0 border-b border-border">
        <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-primary to-primary-dark text-white">
          <button onClick={onBack} className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center hover:bg-white/30 transition cursor-pointer shrink-0">
            <ArrowLeft size={16} />
          </button>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[15px]">Заказ #{order.id}</div>
            <div className="text-[11px] opacity-85">Чат с администрацией</div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white/20 shrink-0">{st.label}</span>
        </div>
        {/* Order items summary (chat covers all items in the order) */}
        <button onClick={() => setShowItems(v => !v)} className="w-full flex items-center justify-between px-4 py-2 text-[12px] text-muted bg-bg/60 hover:bg-bg cursor-pointer border-none">
          <span className="inline-flex items-center gap-1.5"><Package size={13} /> Товары в заказе ({items.length}) · {formatPrice(order.total)}</span>
          <span className="text-primary font-semibold">{showItems ? 'скрыть' : 'показать'}</span>
        </button>
        <AnimatePresence initial={false}>
          {showItems && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
              <div className="px-4 py-2 space-y-1 bg-bg/40 border-t border-border">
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
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3" style={{ overscrollBehavior: 'contain' }}>
        {loading ? (
          <div className="text-center text-muted py-8 text-sm">Загрузка...</div>
        ) : messages.length === 0 ? (
          <div className="text-center text-muted py-10 text-sm">
            <MessageCircle size={32} className="mx-auto mb-2 opacity-30" />
            <p>Задайте вопрос по заказу — администрация ответит здесь.</p>
          </div>
        ) : (
          messages.map(msg => (
            <div key={msg.id} className={`flex ${msg.sender_type === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-[13px] leading-relaxed ${
                msg.sender_type === 'user' ? 'bg-primary text-white rounded-br-sm' : 'bg-surface text-text rounded-bl-sm'
              }`}>
                {msg.sender_type === 'admin' && <div className="text-[10px] font-bold mb-0.5 opacity-70">Администрация</div>}
                {msg.text}
                <div className={`text-[9px] mt-1 ${msg.sender_type === 'user' ? 'text-white/60' : 'text-muted'}`}>
                  {new Date(msg.created_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      {closed ? (
        <div className="shrink-0 px-4 py-3 border-t border-border bg-surface text-center text-[12px] text-muted font-semibold">
          Заказ {st.label.toLowerCase()} — чат закрыт
        </div>
      ) : (
        <div className="shrink-0 flex items-center gap-2 px-4 py-3 border-t border-border bg-white">
          <input
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder="Сообщение администрации..."
            className="flex-1 px-3.5 py-2 border border-border rounded-full text-sm focus:outline-none focus:border-primary"
          />
          <button
            onClick={send}
            disabled={!text.trim() || sending}
            className="w-9 h-9 rounded-full bg-primary text-white flex items-center justify-center cursor-pointer hover:bg-primary-dark transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          >
            {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
          </button>
        </div>
      )}
    </div>
  );
}
