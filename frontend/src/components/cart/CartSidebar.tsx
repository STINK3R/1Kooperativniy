import { API_BASE } from '../../api/client';
import { useState, useEffect } from 'react';
import { X, ShoppingCart, Minus, Plus, Trash2, AlertTriangle, CreditCard, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCartStore, useOrderStore, useNotificationStore, useAuthStore, useQuickOrderStore, useAppStore } from '../../store';
import { formatPrice } from '../../utils/format';

export default function CartSidebar() {
  const { items, sidebarOpen, closeSidebar, changeQty, removeItem, total } = useCartStore();

  // Prevent background scrolling when sidebar is open
  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [sidebarOpen]);
  const { openOrderModal } = useOrderStore();
  const { user, openAuth } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  const { isQuickSession, openQuickCheckout } = useQuickOrderStore();
  const settings = useAppStore((s) => s.settings);
  const commissionEnabled = settings.commission_enabled === 'true';
  const commissionPercent = parseFloat(settings.commission_percent || '0');
  const cartTotal = total();
  const commissionAmount = commissionEnabled && commissionPercent > 0 ? Math.round(cartTotal * commissionPercent / 100) : 0;
  const [orderCounts, setOrderCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    if (sidebarOpen) {
      fetch(`${API_BASE}/api/product-order-counts`)
        .then(r => r.json())
        .then(data => { if (data && typeof data === 'object') setOrderCounts(data); })
        .catch(() => {});
    }
  }, [sidebarOpen]);
  const handleCheckout = () => {
    if (items.length === 0) { show('Корзина пуста', 'error'); return; }
    if (!user && isQuickSession) {
      closeSidebar();
      openQuickCheckout();
      return;
    }
    if (!user) { closeSidebar(); openAuth('login'); return; }
    if (user.is_approved === false) { show('Ваш аккаунт ожидает одобрения администратором', 'error'); return; }
    closeSidebar();
    openOrderModal();
  };

  return (
    <>
      <AnimatePresence>
        {sidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 z-[2000] backdrop-blur-sm"
            onClick={closeSidebar}
          />
        )}
      </AnimatePresence>

      <div className={`fixed top-0 right-0 w-[420px] max-sm:w-full h-full bg-card z-[2100] flex flex-col shadow-[-8px_0_40px_rgba(107,165,215,0.15)] border-l border-border transition-transform duration-350 ease-[cubic-bezier(0.16,1,0.3,1)] ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-border max-sm:px-4 max-sm:py-4">
          <div className="flex items-center gap-2.5 text-xl font-bold text-text">
            <ShoppingCart size={22} />
            Корзина
          </div>
          <button onClick={closeSidebar} className="w-9 h-9 bg-bg border-none rounded-full flex items-center justify-center text-muted hover:bg-red-50 hover:text-danger transition-all cursor-pointer">
            <X size={18} />
          </button>
        </div>


        {/* Items */}
        <div className="flex-1 overflow-y-auto px-6 py-4 max-sm:px-4">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <div className="w-[100px] h-[100px] bg-surface rounded-full flex items-center justify-center mb-6">
                <ShoppingCart size={44} className="text-muted" />
              </div>
              <h3 className="text-[22px] font-bold text-text mb-3">Корзина пуста</h3>
              <p className="text-[15px] text-muted leading-snug mb-8 max-w-[240px] mx-auto">
                Добавьте свежие фермерские продукты из каталога
              </p>
              <button 
                onClick={closeSidebar} 
                className="px-8 py-3.5 bg-primary/15 text-primary font-bold text-[16px] rounded-2xl hover:bg-primary/25 transition-colors cursor-pointer w-full max-w-[280px]"
              >
                Перейти к покупкам
              </button>
            </div>
          ) : (
            items.map(item => {
              const isSubscription = item.product_type === 'subscription' || !!item.subscription_id;

              if (isSubscription) {
                return (
                  <div key={item.id} className="py-3.5 border-b border-border last:border-b-0">
                    <div className="relative rounded-xl overflow-hidden border border-purple-200 bg-gradient-to-r from-purple-50 via-violet-50 to-indigo-50 p-3.5">
                      <div className="absolute top-0 right-0 w-20 h-20 bg-gradient-to-bl from-purple-200/40 to-transparent rounded-bl-full pointer-events-none" />
                      <div className="flex items-start gap-3">
                        {item.image_url ? (
                          <img src={item.image_url} alt={item.name} className="w-[52px] h-[52px] rounded-xl object-cover shrink-0 shadow-md border border-purple-200" />
                        ) : (
                          <div className="w-[52px] h-[52px] rounded-xl bg-gradient-to-br from-purple-500 via-violet-500 to-indigo-600 flex items-center justify-center shrink-0 shadow-md">
                            <Sparkles size={22} className="text-white" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span className="inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded-full font-bold uppercase bg-purple-100 text-purple-700 border border-purple-200">
                              <CreditCard size={9} /> Подписка
                            </span>
                          </div>
                          <div className="text-sm font-bold text-text leading-snug mb-1">{item.name}</div>
                          <div className="text-sm font-extrabold text-purple-600">{formatPrice(item.price)}</div>
                        </div>
                        <button onClick={() => removeItem(item.id)} className="w-7 h-7 bg-red-50 border-none rounded-md flex items-center justify-center text-danger hover:bg-red-100 transition-all cursor-pointer shrink-0">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={item.id} className="flex gap-3.5 py-3.5 border-b border-border last:border-b-0 items-start">
                  {item.image_url ? (
                    <img src={item.image_url} alt={item.name} className="w-[72px] h-[72px] rounded-[10px] object-cover bg-bg shrink-0 border border-border" />
                  ) : (
                    <div className="w-[72px] h-[72px] rounded-[10px] bg-bg shrink-0 border border-border flex items-center justify-center text-2xl text-border">📷</div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-text leading-snug mb-1">{item.name}</div>
                    {item.product_type === 'box' && (
                      <span className="inline-block text-[9px] px-1.5 py-0.5 rounded font-bold uppercase mb-1 bg-blue-100 text-blue-700">
                        📦 Коробочный
                      </span>
                    )}
                    <div className="text-sm font-bold text-primary mb-2.5">{formatPrice(item.price)}</div>
                    <div className="flex items-center gap-2.5">
                      <button onClick={() => changeQty(item.id, -1)} className="w-7 h-7 border-[1.5px] border-border rounded-md bg-white flex items-center justify-center text-text hover:border-primary hover:text-primary transition-all cursor-pointer">
                        <Minus size={14} />
                      </button>
                      <span className="text-[15px] font-bold min-w-6 text-center">{item.qty}</span>
                      <button onClick={() => changeQty(item.id, 1)} className="w-7 h-7 border-[1.5px] border-border rounded-md bg-white flex items-center justify-center text-text hover:border-primary hover:text-primary transition-all cursor-pointer">
                        <Plus size={14} />
                      </button>
                      <button onClick={() => removeItem(item.id)} className="w-7 h-7 bg-red-50 border-none rounded-md flex items-center justify-center text-danger hover:bg-red-100 transition-all cursor-pointer ml-auto">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    {item.product_type === 'box' && item.box_size && (() => {
                      const oc = orderCounts[item.id] || 0;
                      const cur = oc % item.box_size;
                      if (cur >= item.box_size / 2) return null;
                      return (
                        <div className="flex flex-col gap-0.5 mt-1.5 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1">
                          <div className="flex items-center gap-1.5">
                            <AlertTriangle size={12} className="shrink-0" />
                            <span>{cur} из {item.box_size} шт. — менее половины коробки</span>
                          </div>
                          <div className="text-[10px] text-amber-600/80 pl-[18px]">Посмотрите похожие товары в этой категории</div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-5 border-t border-border bg-bg max-sm:px-4">
          {items.length > 0 && (
            <div className="flex justify-between items-center mb-1.5 text-[12px] text-muted gap-3">
              <span className="italic">На развитие, поддержание сайта и продвижение проекта</span>
              <span className="whitespace-nowrap shrink-0">{`200\u00A0₽`}</span>
            </div>
          )}
          {items.length > 0 && commissionAmount > 0 && (
            <div className="flex justify-between items-center mb-1.5 text-[12px] text-muted gap-3">
              <span className="italic">Комиссия ({commissionPercent}%)</span>
              <span className="whitespace-nowrap shrink-0">{formatPrice(commissionAmount)}</span>
            </div>
          )}
          <div className="flex justify-between items-center mb-4">
            <span className="text-[15px] font-semibold text-muted">Итого:</span>
            <span className="text-[22px] font-extrabold text-text whitespace-nowrap">{formatPrice(items.length > 0 ? cartTotal + 200 + commissionAmount : 0)}</span>
          </div>
          <button
            onClick={handleCheckout}
            className="w-full py-3.5 bg-gradient-to-br from-primary to-primary-dark text-white border-none rounded-lg text-[15px] font-bold cursor-pointer shadow-[0_4px_20px_rgba(107,165,215,0.3)] hover:-translate-y-0.5 hover:shadow-[0_6px_24px_rgba(107,165,215,0.45)] transition-all"
          >
            Оформить заказ
          </button>
        </div>
      </div>
    </>
  );
}
