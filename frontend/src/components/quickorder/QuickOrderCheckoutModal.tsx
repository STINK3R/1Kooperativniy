import { useState } from 'react';
import { X, Send, Loader2, Phone, MessageCircle, User, ShoppingBag } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuickOrderStore, useCartStore, useNotificationStore } from '../../store';
import { submitQuickOrder } from '../../api/client';
import { formatPrice } from '../../utils/format';
import { formatPhoneDisplay, handlePhoneChange, getPhoneDigits } from '../../utils/phone';
import useScrollLock from '../../hooks/useScrollLock';

export default function QuickOrderCheckoutModal() {
  const { checkoutModalOpen, closeQuickCheckout, quickCode, endQuickSession } = useQuickOrderStore();
  useScrollLock(checkoutModalOpen);
  const { items, total } = useCartStore();
  const show = useNotificationStore((s) => s.show);

  const [guestName, setGuestName] = useState('');
  const [contactType, setContactType] = useState<'phone' | 'telegram'>('phone');
  const [contactValue, setContactValue] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const cartTotal = total();

  if (!checkoutModalOpen) return null;

  const handleSubmit = async () => {
    if (!guestName.trim()) { setError('Укажите ваше имя'); return; }
    if (!contactValue.trim()) { setError('Укажите контактные данные'); return; }
    if (items.length === 0) { setError('Корзина пуста'); return; }
    if (!quickCode) { setError('Код быстрого заказа не найден'); return; }

    setError('');
    setSubmitting(true);

    const result = await submitQuickOrder({
      code: quickCode,
      guest_name: guestName.trim(),
      contact_type: contactType,
      contact_value: contactValue.trim(),
      items: items.map(i => ({ id: i.id, name: i.name, qty: i.qty, price: Number(i.price) || 0 })),
      total: cartTotal,
    });

    setSubmitting(false);

    if (result.error) {
      setError(result.error);
    } else {
      setSuccess(true);
      show('Заказ успешно оформлен!', 'success');
    }
  };

  const handleClose = () => {
    if (success) {
      endQuickSession();
    }
    closeQuickCheckout();
    setGuestName('');
    setContactValue('');
    setError('');
    setSuccess(false);
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 z-[3000] flex items-center justify-center backdrop-blur-sm p-4"
        onClick={handleClose}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ type: 'spring', damping: 20 }}
          className="bg-white rounded-2xl shadow-2xl w-full max-w-[460px] max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-border sticky top-0 bg-white z-10">
            <div className="flex items-center gap-2.5 text-lg font-bold text-text">
              <div className="w-9 h-9 bg-primary/10 rounded-full flex items-center justify-center">
                <ShoppingBag size={18} className="text-primary" />
              </div>
              Оформление заказа
            </div>
            <button onClick={handleClose} className="w-8 h-8 bg-bg rounded-full flex items-center justify-center text-muted hover:text-danger transition-colors cursor-pointer">
              <X size={16} />
            </button>
          </div>

          {success ? (
            <div className="px-6 py-10 text-center">
              <div className="w-16 h-16 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <Send size={28} className="text-primary" />
              </div>
              <h3 className="text-xl font-bold text-text mb-2">Заказ оформлен!</h3>
              <p className="text-[14px] text-muted mb-1">
                Вам придёт сформированный список заказа с ценой.
              </p>
              <p className="text-[14px] text-muted mb-6">
                Мы свяжемся с вами для подтверждения.
              </p>
              <button
                onClick={handleClose}
                className="px-8 py-3 bg-primary text-white rounded-xl text-[15px] font-bold cursor-pointer hover:bg-primary-light transition-colors"
              >
                Закрыть
              </button>
            </div>
          ) : (
            <div className="px-6 py-5">
              {/* Order Summary */}
              <div className="bg-bg rounded-xl p-4 mb-5">
                <div className="text-[13px] font-semibold text-muted mb-2">Ваш заказ</div>
                <div className="space-y-1.5 mb-3">
                  {items.map(item => (
                    <div key={item.id} className="flex justify-between text-[13px]">
                      <span className="text-text truncate mr-2">{item.name} × {item.qty}</span>
                      <span className="font-semibold text-text whitespace-nowrap">{formatPrice((Number(item.price) || 0) * item.qty)}</span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between text-[15px] font-bold pt-2 border-t border-border">
                  <span>Итого</span>
                  <span className="text-primary">{formatPrice(cartTotal)}</span>
                </div>
              </div>

              {/* Name */}
              <div className="mb-4">
                <label className="block text-[13px] font-semibold text-text mb-1.5">Ваше имя *</label>
                <div className="relative">
                  <User size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => { setGuestName(e.target.value); setError(''); }}
                    placeholder="Как к вам обращаться?"
                    className="w-full pl-10 pr-4 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]"
                  />
                </div>
              </div>

              {/* Contact Type Toggle */}
              <div className="mb-4">
                <label className="block text-[13px] font-semibold text-text mb-2">Для обратной связи укажите *</label>
                <div className="flex gap-2 mb-3">
                  <button
                    onClick={() => { setContactType('phone'); setContactValue(''); setError(''); }}
                    className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-[13px] font-semibold border-[1.5px] transition-all cursor-pointer ${
                      contactType === 'phone'
                        ? 'bg-primary/10 text-primary border-primary/40'
                        : 'bg-white text-muted border-border hover:border-primary/30'
                    }`}
                  >
                    <Phone size={14} /> Номер телефона
                  </button>
                  <button
                    onClick={() => { setContactType('telegram'); setContactValue(''); setError(''); }}
                    className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-[13px] font-semibold border-[1.5px] transition-all cursor-pointer ${
                      contactType === 'telegram'
                        ? 'bg-blue-50 text-blue-600 border-blue-300'
                        : 'bg-white text-muted border-border hover:border-blue-300'
                    }`}
                  >
                    <MessageCircle size={14} /> Ник в Телеграм
                  </button>
                </div>

                <div className="relative">
                  {contactType === 'phone' ? (
                    <>
                      <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                      <div className="absolute left-9 top-0 bottom-0 flex items-center text-sm text-text pointer-events-none select-none font-[inherit]">+7</div>
                      <input
                        type="tel"
                        value={formatPhoneDisplay(getPhoneDigits(contactValue))}
                        onChange={(e) => { handlePhoneChange(e.target.value, setContactValue); setError(''); }}
                        placeholder=" (999) 000-00-00"
                        className="w-full pl-14 pr-4 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]"
                      />
                    </>
                  ) : (
                    <>
                      <MessageCircle size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                      <div className="absolute left-10 top-0 bottom-0 flex items-center text-sm text-muted pointer-events-none">@</div>
                      <input
                        type="text"
                        value={contactValue}
                        onChange={(e) => { setContactValue(e.target.value.replace(/^@/, '')); setError(''); }}
                        placeholder="username"
                        className="w-full pl-14 pr-4 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-blue-400 transition-all font-[inherit]"
                      />
                    </>
                  )}
                </div>
              </div>

              <p className="text-[12px] text-muted mb-4 leading-relaxed">
                Вам придёт сформированный список заказа с ценой. Мы свяжемся с вами для подтверждения.
              </p>

              {error && (
                <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-4">
                  {error}
                </div>
              )}

              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="w-full py-3.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold cursor-pointer hover:-translate-y-0.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {submitting ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                {submitting ? 'Отправка...' : 'Оформить заказ'}
              </button>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
