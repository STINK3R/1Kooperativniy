import { useEffect, useState } from 'react';
import { Clock, Package, CheckCircle, X, ShoppingBag, Loader2, Crown, ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useOrderStore, useAuthStore } from '../../store';
import { formatPrice, formatDate } from '../../utils/format';

const STATUS_MAP: Record<string, { label: string; color: string; bg: string; icon: typeof Clock }> = {
  new: { label: 'Новый', color: 'text-blue-600', bg: 'bg-blue-50', icon: Clock },
  processing: { label: 'В обработке', color: 'text-amber-600', bg: 'bg-amber-50', icon: Package },
  collecting: { label: 'Сборка', color: 'text-purple-600', bg: 'bg-purple-50', icon: Package },
  ready: { label: 'Готов к выдаче', color: 'text-teal-600', bg: 'bg-teal-50', icon: CheckCircle },
  done: { label: 'Выполнен', color: 'text-primary', bg: 'bg-primary/10', icon: CheckCircle },
  cancelled: { label: 'Отменён', color: 'text-danger', bg: 'bg-red-50', icon: X },
};

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function OrdersHistoryModal({ open, onClose }: Props) {
  const { orders, ordersLoading, loadOrders } = useOrderStore();
  const { user } = useAuthStore();
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());

  const toggleOrder = (key: string) => {
    setExpandedOrders(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  useEffect(() => {
    if (open && user) {
      void loadOrders();
    }
  }, [open, user, loadOrders]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/55 p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.95, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[85vh] overflow-hidden shadow-2xl relative flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border">
              <div className="flex items-center gap-2.5">
                <ShoppingBag size={20} className="text-primary" />
                <h3 className="text-lg font-extrabold text-text">Мои заказы</h3>
              </div>
              <button onClick={onClose} className="w-8 h-8 bg-bg rounded-full flex items-center justify-center text-muted hover:bg-red-50 hover:text-danger transition-colors cursor-pointer">
                <X size={16} />
              </button>
            </div>

            {/* Orders list */}
            <div className="flex-1 overflow-y-auto px-6 py-4" style={{ overscrollBehavior: 'contain' }}>
              {ordersLoading ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3">
                  <Loader2 size={28} className="animate-spin text-primary" />
                  <p className="text-sm text-muted">Загрузка заказов...</p>
                </div>
              ) : orders.length === 0 ? (
                <div className="text-center py-12">
                  <ShoppingBag size={48} className="mx-auto text-border mb-3" />
                  <p className="text-sm text-muted">У вас пока нет заказов</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {orders.map(order => {
                    const st = STATUS_MAP[order.status] || STATUS_MAP.new;
                    const Icon = st.icon;
                    let items: { name: string; qty: number; price: number }[] = [];
                    try { items = typeof order.items === 'string' ? JSON.parse(order.items) : (order.items || []); } catch { /* empty */ }
                    const orderKey = `${order.is_vip ? 'vip' : 'ord'}-${order.id}`;
                    const isExpanded = expandedOrders.has(orderKey);

                    return (
                      <div key={orderKey} className="border border-border rounded-xl overflow-hidden hover:border-primary/20 transition-colors">
                        {/* Clickable header — always visible */}
                        <button
                          onClick={() => toggleOrder(orderKey)}
                          className="w-full flex items-center justify-between p-4 bg-transparent border-none cursor-pointer text-left hover:bg-bg/50 transition-colors"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[15px] font-bold text-text">
                              {order.is_vip && <Crown size={14} className="inline text-amber-500 mr-1" />}
                              Заказ #{order.id}
                            </span>
                            {order.is_vip && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">VIP</span>
                            )}
                            <span className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${st.color} ${st.bg}`}>
                              <Icon size={11} /> {st.label}
                            </span>
                            <span className="text-[15px] font-extrabold text-primary ml-1">{formatPrice(order.total)}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[12px] text-muted">{formatDate(order.created_at)}</span>
                            <ChevronDown size={16} className={`text-muted transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
                          </div>
                        </button>

                        {/* Collapsible content */}
                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.2, ease: 'easeInOut' }}
                              className="overflow-hidden"
                            >
                              <div className="px-4 pb-4 pt-0">
                                {items.length > 0 && (
                                  <div className="space-y-1 mb-2.5">
                                    {items.map((it, i) => (
                                      <div key={i} className="flex items-center justify-between text-[13px]">
                                        <span className="text-muted truncate flex-1 mr-2">{it.name} × {it.qty}</span>
                                        <span className="text-text font-medium whitespace-nowrap">{formatPrice(it.price * it.qty)}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                <div className="flex items-center justify-between pt-2.5 border-t border-border">
                                  <span className="text-[12px] text-muted">{order.address}</span>
                                  <span className="text-[15px] font-extrabold text-primary">{formatPrice(order.total)}</span>
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
