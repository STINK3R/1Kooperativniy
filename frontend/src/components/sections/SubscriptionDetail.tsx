import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, CreditCard, Clock, Calendar, Star, Sparkles } from 'lucide-react';
import { fetchSubscriptions } from '../../api/client';
import { formatPrice } from '../../utils/format';
import type { Subscription } from '../../types';

export default function SubscriptionDetail() {
  const { id } = useParams<{ id: string }>();
  const [sub, setSub] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchSubscriptions().then(subs => {
      const found = subs.find(s => s.id === Number(id));
      setSub(found || null);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <main className="w-full pt-[68px] max-sm:pt-14 min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
      </main>
    );
  }

  if (!sub) {
    return (
      <main className="w-full pt-[68px] max-sm:pt-14 min-h-screen flex flex-col items-center justify-center gap-4">
        <p className="text-lg text-muted">Подписка не найдена</p>
        <Link to="/" className="text-primary font-semibold hover:underline flex items-center gap-1">
          <ArrowLeft size={16} /> На главную
        </Link>
      </main>
    );
  }

  return (
    <main className="w-full pt-[68px] max-sm:pt-14 min-h-screen bg-gradient-to-b from-purple-50/50 to-white">
      <div className="max-w-[640px] mx-auto px-5 py-10">
        {/* Back link */}
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary transition mb-6">
          <ArrowLeft size={16} /> На главную
        </Link>

        {/* Subscription card */}
        <div className="relative overflow-hidden rounded-2xl border border-purple-200 bg-white shadow-lg">
          {/* Header gradient — replaces photo */}
          <div className="relative h-[180px] bg-gradient-to-br from-purple-500 via-violet-500 to-indigo-600 flex flex-col items-center justify-center text-white px-6">
            <div className="absolute inset-0 opacity-10">
              <div className="absolute top-4 left-8 w-20 h-20 bg-white rounded-full blur-2xl" />
              <div className="absolute bottom-4 right-12 w-28 h-28 bg-white rounded-full blur-3xl" />
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 bg-white rounded-full blur-3xl" />
            </div>
            <Sparkles size={40} className="mb-3 drop-shadow-lg" />
            <h1 className="text-2xl font-extrabold text-center drop-shadow-sm">{sub.name}</h1>
            <div className="mt-2 flex items-center gap-2 text-white/80 text-sm font-medium">
              <CreditCard size={14} />
              <span>Подписка</span>
            </div>
          </div>

          {/* Content */}
          <div className="p-6">
            {/* Price & duration */}
            <div className="flex items-center justify-between mb-6 pb-5 border-b border-border">
              <div>
                <div className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Стоимость</div>
                <div className="text-3xl font-extrabold text-primary">{formatPrice(sub.price)}</div>
              </div>
              <div className="text-right">
                <div className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Срок действия</div>
                <div className="flex items-center gap-1.5 text-lg font-bold text-text">
                  <Calendar size={18} className="text-purple-500" />
                  {sub.duration_days} {sub.duration_days === 1 ? 'день' : sub.duration_days < 5 ? 'дня' : 'дней'}
                </div>
              </div>
            </div>

            {/* Description */}
            {sub.description && (
              <div className="mb-6">
                <h3 className="text-sm font-bold text-text mb-2 flex items-center gap-1.5">
                  <Star size={14} className="text-purple-500" /> Описание
                </h3>
                <p className="text-sm text-muted leading-relaxed whitespace-pre-line">{sub.description}</p>
              </div>
            )}

            {/* Features */}
            <div className="bg-purple-50 rounded-xl p-4 mb-6">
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
        </div>
      </div>
    </main>
  );
}
