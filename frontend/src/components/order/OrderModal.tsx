import { API_BASE } from '../../api/client';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Loader2, AlertTriangle, Sparkles, Phone, Tag, X, MessageCircle } from 'lucide-react';
import Modal from '../ui/Modal';
import AddressFields from '../ui/AddressFields';
import { formatPhoneDisplay, handlePhoneChange, getPhoneDigits } from '../../utils/phone';
import { useOrderStore, useCartStore, useAuthStore, useNotificationStore } from '../../store';
import { createOrder, fetchUserById, validatePromoCode } from '../../api/client';
import { formatPrice } from '../../utils/format';

const TG_BOT_USERNAME = 'Kooperativ1_bot';
const DEVELOPMENT_FEE = 200;

export default function OrderModal() {
  const { orderModalOpen, closeOrderModal } = useOrderStore();
  const { items, total, clearCart } = useCartStore();
  const { user, setUser } = useAuthStore();
  const show = useNotificationStore((s) => s.show);

  if (!orderModalOpen) return null;

  return (
    <OrderModalContent
      user={user}
      setUser={setUser}
      items={items}
      total={total}
      clearCart={clearCart}
      closeOrderModal={closeOrderModal}
      show={show}
    />
  );
}

interface OrderModalContentProps {
  user: ReturnType<typeof useAuthStore.getState>['user'];
  setUser: ReturnType<typeof useAuthStore.getState>['setUser'];
  items: ReturnType<typeof useCartStore.getState>['items'];
  total: ReturnType<typeof useCartStore.getState>['total'];
  clearCart: ReturnType<typeof useCartStore.getState>['clearCart'];
  closeOrderModal: () => void;
  show: (text: string, type?: 'success' | 'error') => void;
}

function OrderModalContent({ user, setUser, items, total, clearCart, closeOrderModal, show }: OrderModalContentProps) {
  const [orderCounts, setOrderCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    fetch(`${API_BASE}/api/product-order-counts`)
      .then(r => r.json())
      .then(data => { if (data && typeof data === 'object') setOrderCounts(data); })
      .catch(() => {});
  }, []);

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(user?.address || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showTgLink, setShowTgLink] = useState(false);
  const [placedOrderId, setPlacedOrderId] = useState<number | null>(null);
  const navigate = useNavigate();

  // Promo code state
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discount_amount: number } | null>(null);

  const cartTotal = total();
  // The promo applies to the cooperative's goods: seller goods (id < 0) become separate seller orders
  const coopTotal = items.reduce((sum, it) => (it.id < 0 && !it.subscription_id ? sum : sum + (it.price || 0) * it.qty), 0);

  const handleSubmit = async () => {
    if (submitting) return;
    if (!fullName.trim() || !phone.trim() || !address.trim()) {
      setError('Заполните ФИО, телефон и адрес');
      return;
    }


    // Refresh user to check TG link
    if (user?.id) {
      try {
        const fresh = await fetchUserById(user.id);
        if (fresh) { setUser(fresh); }
      } catch { /* ignore */ }
    }

    // Check TG bot link
    if (user && !user.telegram_chat_id && TG_BOT_USERNAME && !showTgLink) {
      setShowTgLink(true);
      return;
    }

    setError('');
    setSubmitting(true);

    const order = {
      full_name: fullName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      items: JSON.stringify(items.map(i => {
        const item: Record<string, unknown> = { id: i.id, name: i.name, qty: i.qty, price: i.price };
        if (i.subscription_id) item.subscription_id = i.subscription_id;
        if (i.product_type) item.product_type = i.product_type;
        return item;
      })),
      total: cartTotal,
      status: 'new' as const,
      user_id: user?.id || null,
      promo_code: appliedPromo?.code || '',
    };

    const result = await createOrder(order);
    setSubmitting(false);

    if ('error' in result) {
      setError(result.error);
      return;
    }

    setSuccess(`✅ Заказ #${result.id} принят! Уведомление о статусе заказа придёт на вашу электронную почту.`);
    setPlacedOrderId(result.id);
    clearCart();
    show('Заказ оформлен!', 'success');
    window.dispatchEvent(new Event('order-placed'));
  };

  return (
    <Modal
      open={true}
      onClose={closeOrderModal}
      title="Оформление заказа"
      subtitle="Проверьте данные и подтвердите"
    >
      {success && (
        <div>
          <div className="text-[13px] text-primary bg-primary/10 px-3.5 py-2.5 rounded-lg mb-4">{success}</div>
          <div className="bg-bg border border-border rounded-xl p-3.5 mb-4 flex items-start gap-2.5">
            <MessageCircle size={18} className="text-primary shrink-0 mt-0.5" />
            <p className="text-[12px] text-muted leading-relaxed">
              Есть вопросы по заказу? Общайтесь с администрацией в чате заказа — там же отслеживайте статус.
            </p>
          </div>
          <button
            onClick={() => { closeOrderModal(); setSuccess(''); setShowTgLink(false); navigate(`/orders?order=${placedOrderId}`); }}
            className="w-full flex items-center justify-center gap-2 py-3 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all mb-2"
          >
            <MessageCircle size={17} /> Открыть чат по заказу
          </button>
          <button
            onClick={() => { closeOrderModal(); setSuccess(''); setShowTgLink(false); }}
            className="w-full py-2.5 bg-gray-100 text-muted rounded-lg text-sm font-semibold cursor-pointer hover:bg-gray-200 transition border-none"
          >
            Закрыть
          </button>
        </div>
      )}

      {/* TG Link Prompt — styled like the reference screenshot */}
      {showTgLink && !success && (
        <div className="text-center mb-4">
          <div className="w-14 h-14 bg-[#2CA5E0] rounded-full flex items-center justify-center mx-auto mb-4">
            <svg width={28} height={28} viewBox="0 0 24 24" fill="white">
              <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
            </svg>
          </div>
          <h4 className="text-lg font-extrabold text-text mb-2">Привяжите Telegram-бота</h4>
          <p className="text-sm text-muted mb-5 leading-relaxed">
            Чтобы получать уведомления о заказах, привяжите аккаунт к боту. Нажмите кнопку ниже и отправьте боту /start
          </p>
          <a
            href={`https://t.me/${TG_BOT_USERNAME}?start=link`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-center gap-2 w-full py-3.5 bg-[#2CA5E0] text-white rounded-xl text-[15px] font-bold hover:bg-[#1a96d4] transition-all mb-3"
          >
            <svg width={18} height={18} viewBox="0 0 24 24" fill="white">
              <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
            </svg>
            Открыть бота
          </a>
          <button
            onClick={() => { setShowTgLink(false); handleSubmit(); }}
            className="w-full py-3 bg-white text-muted border-[1.5px] border-border rounded-xl text-sm font-semibold hover:bg-bg transition-all cursor-pointer"
          >
            Пропустить и оформить заказ
          </button>
        </div>
      )}

      {!success && !showTgLink && (
        <>
          {/* Order Summary */}
          <div className="bg-bg rounded-lg p-3.5 mb-4">
            <div className="text-xs font-bold text-muted uppercase tracking-wider mb-2.5">Ваш заказ</div>
            {items.map(i => {
              const oc = orderCounts[i.id] || 0;
              const isRisky = i.product_type === 'box' && i.box_size && (oc % i.box_size) < i.box_size / 2;
              const isSub = i.product_type === 'subscription' || !!i.subscription_id;
              return (
                <div key={i.id} className={`flex items-center justify-between text-[13px] py-1 text-text gap-1.5 ${isSub ? 'bg-purple-50 -mx-1 px-1 rounded' : ''}`}>
                  <span className="flex items-center gap-1.5 min-w-0">
                    {isSub && <Sparkles size={13} className="shrink-0 text-purple-500" />}
                    {isRisky && <AlertTriangle size={13} className="shrink-0 text-amber-500" />}
                    <span className={`truncate ${isSub ? 'font-semibold text-purple-700' : ''}`}>{i.name} × {i.qty}</span>
                  </span>
                  <span className={`whitespace-nowrap ${isSub ? 'font-semibold text-purple-600' : ''}`}>{formatPrice((Number(i.price) || 0) * i.qty)}</span>
                </div>
              );
            })}
            <div className="flex items-center justify-between text-[13px] py-1 text-text gap-1.5">
              <span className="truncate text-muted italic">На развитие, поддержание сайта и продвижение проекта</span>
              <span className="whitespace-nowrap">{formatPrice(DEVELOPMENT_FEE)}</span>
            </div>
            {appliedPromo && (
              <div className="flex justify-between text-[13px] py-1 text-green-600 font-semibold">
                <span className="flex items-center gap-1.5"><Tag size={12} /> Скидка ({appliedPromo.code})</span>
                <span>−{formatPrice(appliedPromo.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[15px] font-bold pt-2.5 mt-1.5 border-t border-border text-text">
              <span>Итого</span>
              <span>{formatPrice(Math.max(0, cartTotal + DEVELOPMENT_FEE - (appliedPromo?.discount_amount || 0)))}</span>
            </div>
          </div>


          {/* Form */}
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Имя *</label>
            <input value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Ваше имя" className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-bg focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Телефон *</label>
            <div className="relative">
              <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <div className="absolute left-9 top-0 bottom-0 flex items-center text-sm text-text pointer-events-none select-none font-[inherit]">+7</div>
              <input type="tel" value={formatPhoneDisplay(getPhoneDigits(phone))} onChange={e => handlePhoneChange(e.target.value, setPhone)} placeholder=" (999) 000-00-00" className="w-full pl-14 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Адрес доставки *</label>
            <AddressFields value={address} onChange={setAddress} />
          </div>
          {/* Promo Code */}
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Промокод</label>
            {appliedPromo ? (
              <div className="flex items-center gap-2 px-3.5 py-2.5 bg-green-50 border-[1.5px] border-green-300 rounded-lg">
                <Tag size={14} className="text-green-600 shrink-0" />
                <span className="text-sm font-semibold text-green-700 flex-1">{appliedPromo.code}</span>
                <span className="text-sm font-bold text-green-600">−{formatPrice(appliedPromo.discount_amount)}</span>
                <button onClick={() => { setAppliedPromo(null); setPromoInput(''); setPromoError(''); }} className="w-6 h-6 flex items-center justify-center text-green-600 hover:text-red-500 transition-colors cursor-pointer bg-transparent border-none p-0">
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Tag size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                  <input
                    value={promoInput}
                    onChange={e => { setPromoInput(e.target.value.toUpperCase()); setPromoError(''); }}
                    placeholder="Введите промокод"
                    className="w-full pl-9 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit] uppercase"
                  />
                </div>
                <button
                  onClick={async () => {
                    if (!promoInput.trim()) return;
                    setPromoLoading(true);
                    setPromoError('');
                    const result = await validatePromoCode(promoInput.trim(), user?.id);
                    setPromoLoading(false);
                    if (result.error) {
                      setPromoError(result.error);
                    } else if (result.valid && result.discount_amount && result.code) {
                      const minOrder = result.min_order_amount || 0;
                      if (minOrder > 0 && coopTotal < minOrder) {
                        setPromoError(`Минимальная сумма товаров кооператива для промокода: ${minOrder} ₽ (сейчас: ${coopTotal} ₽)`);
                      } else {
                        setAppliedPromo({ code: result.code, discount_amount: result.discount_amount });
                        show(`Промокод применён: скидка ${result.discount_amount} ₽`, 'success');
                      }
                    }
                  }}
                  disabled={promoLoading || !promoInput.trim()}
                  className="px-4 py-2.5 bg-gradient-to-br from-primary to-primary-dark text-white rounded-lg text-sm font-bold border-none cursor-pointer hover:opacity-90 transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {promoLoading ? <Loader2 size={14} className="animate-spin" /> : 'Применить'}
                </button>
              </div>
            )}
            {promoError && (
              <div className="text-[12px] text-danger mt-1.5">{promoError}</div>
            )}
          </div>

          {error && (
            <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-4">{error}</div>
          )}

          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-dark text-white rounded-lg text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(107,165,215,0.3)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitting ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}
            {submitting ? 'Обработка...' : 'Подтвердить заказ'}
          </button>
          <button
            onClick={closeOrderModal}
            className="w-full py-2.5 mt-2 bg-gray-100 text-muted rounded-lg text-sm font-semibold cursor-pointer hover:bg-gray-200 transition"
          >
            Вернуться к корзине
          </button>
        </>
      )}
    </Modal>
  );
}
