import { Crown, Gem, Zap, Star, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuthStore } from '../../store';
import { Link } from 'react-router-dom';

export default function VipBanner() {
  const { user, openAuth } = useAuthStore();

  const perks = [
    { icon: <Crown size={20} />, title: 'Эксклюзивный каталог', desc: 'Товары недоступные обычным участникам' },
    { icon: <Zap size={20} />, title: 'Приоритетная доставка', desc: 'Ваши заказы собираются и доставляются первыми' },
    { icon: <Gem size={20} />, title: 'Персональные скидки', desc: 'Дополнительная выгода на весь ассортимент' },
    { icon: <Star size={20} />, title: 'VIP поддержка', desc: 'Выделенный менеджер и приоритет в чате' },
  ];

  return (
    <section className="py-16 max-sm:py-10">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FDF8EE] via-[#FEF5E0] to-[#FFF9F0] border border-amber-200/50 p-1">
          {/* Animated border glow */}
          <div className="absolute inset-0 bg-gradient-to-r from-amber-400/0 via-amber-400/8 to-amber-400/0 animate-pulse pointer-events-none" style={{ animationDuration: '3s' }} />

          <div className="relative rounded-[20px] bg-gradient-to-br from-[#FFFDF8] via-[#FEF9EE] to-[#FFF8E8] p-8 md:p-12">
            {/* Decorative elements */}
            <div className="absolute top-0 right-0 w-80 h-80 bg-gradient-to-bl from-amber-400/8 to-transparent rounded-bl-full pointer-events-none" />
            <div className="absolute bottom-0 left-0 w-40 h-40 bg-gradient-to-tr from-amber-400/5 to-transparent rounded-tr-full pointer-events-none" />

            <div className="relative z-10">
              <div className="text-center mb-10">
                <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-yellow-500/10 border border-yellow-500/25 rounded-full mb-4">
                  <Crown size={14} className="text-yellow-400" />
                  <span className="text-[12px] font-bold text-yellow-400 uppercase tracking-wider">VIP Привилегии</span>
                </div>
                <h3 className="text-[32px] font-extrabold leading-tight max-md:text-2xl max-sm:text-xl mb-3">
                  <span className="text-text">Станьте </span>
                  <span className="bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500 bg-clip-text text-transparent">VIP участником</span>
                </h3>
                <p className="text-[15px] text-muted max-w-[480px] mx-auto max-sm:text-[13px]">
                  Получите доступ к эксклюзивным товарам, приоритетной доставке и персональным скидкам
                </p>
              </div>

              <div className="grid grid-cols-4 gap-5 mb-10 max-lg:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3">
                {perks.map((perk, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, y: 20 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.3, delay: i * 0.08 }}
                    className="text-center p-5 rounded-xl bg-white/60 border border-amber-200/30 hover:border-amber-400/40 hover:bg-amber-50/50 transition-all"
                  >
                    <div className="w-12 h-12 bg-gradient-to-br from-amber-400/20 to-amber-600/10 rounded-xl flex items-center justify-center text-amber-500 mx-auto mb-3">
                      {perk.icon}
                    </div>
                    <div className="text-[14px] font-bold text-text mb-1">{perk.title}</div>
                    <div className="text-[12px] text-muted leading-relaxed">{perk.desc}</div>
                  </motion.div>
                ))}
              </div>

              <div className="flex justify-center gap-3 max-sm:flex-col max-sm:items-stretch">
                {user?.is_vip ? (
                  <Link
                    to="/vip"
                    className="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-gradient-to-r from-yellow-400 to-amber-500 text-gray-900 rounded-2xl text-[15px] font-bold shadow-[0_4px_30px_rgba(234,179,8,0.3)] hover:-translate-y-1 hover:shadow-[0_8px_40px_rgba(234,179,8,0.45)] transition-all"
                  >
                    <Crown size={18} />
                    Перейти в VIP каталог
                    <ArrowRight size={16} />
                  </Link>
                ) : user ? (
                  <button
                    onClick={() => window.open('https://t.me/coop1', '_blank')}
                    className="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-gradient-to-r from-yellow-400 to-amber-500 text-gray-900 rounded-2xl text-[15px] font-bold shadow-[0_4px_30px_rgba(234,179,8,0.3)] hover:-translate-y-1 hover:shadow-[0_8px_40px_rgba(234,179,8,0.45)] transition-all cursor-pointer"
                  >
                    <Crown size={18} />
                    Узнать о VIP статусе
                    <ArrowRight size={16} />
                  </button>
                ) : (
                  <button
                    onClick={() => openAuth('register')}
                    className="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-gradient-to-r from-yellow-400 to-amber-500 text-gray-900 rounded-2xl text-[15px] font-bold shadow-[0_4px_30px_rgba(234,179,8,0.3)] hover:-translate-y-1 hover:shadow-[0_8px_40px_rgba(234,179,8,0.45)] transition-all cursor-pointer"
                  >
                    <Crown size={18} />
                    Вступить и получить VIP
                    <ArrowRight size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
