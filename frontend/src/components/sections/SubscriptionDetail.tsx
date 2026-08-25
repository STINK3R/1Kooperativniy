import { CreditCard, Clock, Calendar, Star, Sparkles, X, Lock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatPrice } from '../../utils/format';
import { useAuthStore } from '../../store';
import type { Subscription } from '../../types';
import useScrollLock from '../../hooks/useScrollLock';

interface Props {
  sub: Subscription | null;
  open: boolean;
  onClose: () => void;
}

export default function SubscriptionDetailModal({ sub, open, onClose }: Props) {
  useScrollLock(open);
  const user = useAuthStore((s) => s.user);
  if (!sub) return null;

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
            {/* Close button */}
            <button onClick={onClose} className="absolute top-3 right-3 z-10 w-8 h-8 bg-black/20 backdrop-blur-sm rounded-full flex items-center justify-center text-white hover:bg-black/40 transition-colors cursor-pointer">
              <X size={16} />
            </button>

            {/* Image or Header gradient */}
            {sub.image_url ? (
              <div className="relative shrink-0 bg-purple-50">
                <img src={sub.image_url} alt={sub.name} className="w-full h-[220px] object-contain" />
                <div className="px-5 py-3 bg-white border-b border-border">
                  <h2 className="text-xl font-extrabold text-text">{sub.name}</h2>
                  <div className="mt-1 flex items-center gap-2 text-purple-500 text-sm font-medium">
                    <CreditCard size={13} />
                    <span>Подписка</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative h-[140px] bg-gradient-to-br from-purple-500 via-violet-500 to-indigo-600 flex flex-col items-center justify-center text-white px-6 shrink-0">
                <div className="absolute inset-0 opacity-10">
                  <div className="absolute top-4 left-8 w-20 h-20 bg-white rounded-full blur-2xl" />
                  <div className="absolute bottom-4 right-12 w-28 h-28 bg-white rounded-full blur-3xl" />
                </div>
                <Sparkles size={32} className="mb-2 drop-shadow-lg" />
                <h2 className="text-xl font-extrabold text-center drop-shadow-sm">{sub.name}</h2>
                <div className="mt-1.5 flex items-center gap-2 text-white/80 text-sm font-medium">
                  <CreditCard size={13} />
                  <span>Подписка</span>
                </div>
              </div>
            )}

            {/* Scrollable content */}
            <div className="flex-1 overflow-y-auto p-6" style={{ overscrollBehavior: 'contain' }}>
              {/* Price & duration */}
              <div className="flex items-center justify-between mb-5 pb-4 border-b border-border">
                <div>
                  <div className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Стоимость</div>
                  {user ? (
                    <div className="text-2xl font-extrabold text-primary">{formatPrice(sub.price)}</div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-muted">
                      <Lock size={13} className="text-purple-500 opacity-70" />
                      Цена для участников
                    </div>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Срок действия</div>
                  <div className="flex items-center gap-1.5 text-lg font-bold text-text">
                    <Calendar size={16} className="text-purple-500" />
                    {sub.duration_days} {sub.duration_days === 1 ? 'день' : sub.duration_days < 5 ? 'дня' : 'дней'}
                  </div>
                </div>
              </div>

              {/* Description */}
              {sub.description && (
                <div className="mb-5">
                  <h3 className="text-sm font-bold text-text mb-2 flex items-center gap-1.5">
                    <Star size={14} className="text-purple-500" /> Описание
                  </h3>
                  <p className="text-sm text-muted leading-relaxed whitespace-pre-line">{sub.description}</p>
                </div>
              )}

              {/* Features */}
              <div className="bg-purple-50 rounded-xl p-4 mb-5">
                <h3 className="text-sm font-bold text-purple-700 mb-3 flex items-center gap-1.5">
                  <Sparkles size={14} /> Преимущества подписки
                </h3>
                <div className="space-y-2">
                  <div className="flex items-start gap-2 text-sm text-purple-900/80">
                    <div className="w-5 h-5 rounded-full bg-purple-200 flex items-center justify-center shrink-0 mt-0.5">
                      <Clock size={10} className="text-purple-700" />
                    </div>
                    <span>Действует {sub.duration_days} {sub.duration_days === 1 ? 'день' : sub.duration_days < 5 ? 'дня' : 'дней'} с момента активации</span>
                  </div>
                  <div className="flex items-start gap-2 text-sm text-purple-900/80">
                    <div className="w-5 h-5 rounded-full bg-purple-200 flex items-center justify-center shrink-0 mt-0.5">
                      <CreditCard size={10} className="text-purple-700" />
                    </div>
                    <span>Доступ к эксклюзивным товарам категории</span>
                  </div>
                  <div className="flex items-start gap-2 text-sm text-purple-900/80">
                    <div className="w-5 h-5 rounded-full bg-purple-200 flex items-center justify-center shrink-0 mt-0.5">
                      <Star size={10} className="text-purple-700" />
                    </div>
                    <span>Автоматическая активация после оплаты</span>
                  </div>
                </div>
              </div>

              {/* Status badge */}
              <div className="flex items-center justify-center">
                <div className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-semibold ${sub.is_active ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-gray-50 text-gray-500 border border-gray-200'}`}>
                  <div className={`w-2 h-2 rounded-full ${sub.is_active ? 'bg-green-500' : 'bg-gray-400'}`} />
                  {sub.is_active ? 'Доступна для покупки' : 'Недоступна'}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
