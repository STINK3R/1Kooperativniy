import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MessageSquareHeart, Users, Zap, ArrowRight, Sparkles } from 'lucide-react';
import { useSupportStore } from '../../store/support';
import { useQuickOrderStore } from '../../store';

/**
 * Three tiles above Hero on the home page:
 *   1) Big tile — opens support chat with the product-topic picker expanded.
 *   2) Medium tile — links to the open community forum.
 *   3) Small centered tile — opens the quick-order code entry modal.
 * Labels float above each tile and slightly overlap the top edge of the card.
 */
export default function HeroTopTiles() {
  const openSupport = useSupportStore((s) => s.open);
  const openQuickCode = useQuickOrderStore((s) => s.openCodeModal);

  return (
    <div className="relative w-full">
      <div className="flex flex-col gap-7 max-sm:gap-6">
        {/* ─────────────────── Tile 1 — Admin chat (biggest) ─────────────────── */}
        <div className="relative">
          {/* Floating label slightly overlapping the top of the card */}
          <div className="absolute -top-3 left-5 z-20 max-sm:left-4">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-primary to-[#4f8fc3] text-white text-[11.5px] font-black uppercase tracking-[0.04em] shadow-[0_6px_18px_rgba(79,143,195,0.45)] ring-2 ring-white">
              <MessageSquareHeart size={13} strokeWidth={2.5} />
              Чат с админом
            </div>
          </div>

          <motion.button
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.99 }}
            onClick={() => openSupport({ startInNew: true, showProductPicker: true })}
            className="relative w-full text-left rounded-[22px] overflow-hidden cursor-pointer
                       bg-gradient-to-br from-[#e8f2fb] via-white to-[#dfeaf6]
                       border-2 border-primary/25 shadow-[0_10px_40px_-8px_rgba(79,143,195,0.35)]
                       hover:shadow-[0_14px_50px_-8px_rgba(79,143,195,0.45)] transition-shadow
                       p-6 pt-8 pb-6 max-sm:p-5 max-sm:pt-7"
          >
            {/* Decorative glow */}
            <div className="pointer-events-none absolute -top-10 -right-10 w-60 h-60 rounded-full bg-primary/12 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-12 -left-8 w-52 h-52 rounded-full bg-[#BBD2EC]/25 blur-2xl" />

            <div className="relative flex items-start gap-5 max-sm:gap-4">
              <div className="shrink-0 w-16 h-16 max-sm:w-12 max-sm:h-12 rounded-2xl bg-gradient-to-br from-primary to-[#4f8fc3] flex items-center justify-center text-white shadow-[0_6px_22px_rgba(79,143,195,0.4)]">
                <MessageSquareHeart size={28} className="max-sm:hidden" strokeWidth={2.2} />
                <MessageSquareHeart size={22} className="hidden max-sm:block" strokeWidth={2.2} />
              </div>

              <div className="flex-1 min-w-0">
                <h3 className="text-[22px] leading-[1.2] font-black text-text tracking-tight max-md:text-[19px] max-sm:text-[17px]">
                  Напишите ваши пожелания.
                  <br className="max-sm:hidden" />{' '}
                  <span className="bg-gradient-to-r from-primary to-[#4f8fc3] bg-clip-text text-transparent">
                    Любой каприз.
                  </span>{' '}
                  Вам ответит организатор.
                </h3>
                <p className="mt-2.5 text-[13.5px] text-muted leading-snug max-sm:text-[12.5px] max-sm:mt-2">
                  При отправке запроса можно выбрать тему — карточки товаров, либо написать без указания. Мы ответим в кратчайшие сроки.
                </p>

                <div className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary text-white text-[13px] font-bold shadow-[0_4px_14px_rgba(79,143,195,0.4)]">
                  Написать в чат <ArrowRight size={15} strokeWidth={2.5} />
                </div>
              </div>
            </div>
          </motion.button>
        </div>

        {/* ─────────────────── Tile 2 — Community chat ─────────────────── */}
        <div className="relative">
          <div className="absolute -top-3 left-5 z-20 max-sm:left-4">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#7AB5DB] to-[#5f9bc3] text-white text-[11.5px] font-black uppercase tracking-[0.04em] shadow-[0_6px_18px_rgba(95,155,195,0.4)] ring-2 ring-white">
              <Users size={13} strokeWidth={2.5} />
              Открытый чат
            </div>
          </div>

          <motion.div whileHover={{ y: -3 }} whileTap={{ scale: 0.99 }}>
            <Link
              to="/forums"
              className="relative block w-full rounded-[22px] overflow-hidden
                         bg-gradient-to-br from-[#eff6fc] via-white to-[#e2edf8]
                         border-2 border-[#7AB5DB]/25 shadow-[0_8px_30px_-8px_rgba(95,155,195,0.3)]
                         hover:shadow-[0_12px_40px_-8px_rgba(95,155,195,0.4)] transition-shadow
                         p-5 pt-6 pb-5 max-sm:p-4 max-sm:pt-6"
            >
              <div className="pointer-events-none absolute -top-8 -right-8 w-44 h-44 rounded-full bg-[#7AB5DB]/12 blur-3xl" />

              <div className="relative flex items-center gap-4 max-sm:gap-3">
                <div className="shrink-0 w-14 h-14 max-sm:w-11 max-sm:h-11 rounded-2xl bg-gradient-to-br from-[#7AB5DB] to-[#5f9bc3] flex items-center justify-center text-white shadow-[0_5px_18px_rgba(95,155,195,0.35)]">
                  <Users size={24} className="max-sm:hidden" strokeWidth={2.2} />
                  <Users size={20} className="hidden max-sm:block" strokeWidth={2.2} />
                </div>

                <div className="flex-1 min-w-0">
                  <h3 className="text-[18px] leading-[1.25] font-black text-text tracking-tight max-md:text-[16.5px] max-sm:text-[15px]">
                    Общий чат для обсуждения{' '}
                    <span className="bg-gradient-to-r from-[#5f9bc3] to-[#4f8fc3] bg-clip-text text-transparent">
                      совместных покупок
                    </span>
                  </h3>
                  <p className="mt-1 text-[12.5px] text-muted max-sm:text-[11.5px]">
                    Общайтесь с соседями, договаривайтесь о закупках, делитесь опытом.
                  </p>
                </div>

                <div className="shrink-0 w-9 h-9 max-sm:w-8 max-sm:h-8 rounded-full bg-[#7AB5DB]/15 text-primary flex items-center justify-center">
                  <ArrowRight size={17} strokeWidth={2.5} />
                </div>
              </div>
            </Link>
          </motion.div>
        </div>

        {/* ─────────────────── Tile 3 — Quick order (half-width, centered) ─────────────────── */}
        <div className="flex justify-center">
          <div className="relative w-[clamp(260px,52%,460px)] max-sm:w-[88%]">
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 whitespace-nowrap">
              <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[11.5px] font-black uppercase tracking-[0.04em] shadow-[0_6px_18px_rgba(251,146,60,0.5)] ring-2 ring-white">
                <Zap size={13} strokeWidth={2.5} />
                Без регистрации
              </div>
            </div>

            <motion.button
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.98 }}
              onClick={openQuickCode}
              className="relative w-full text-center rounded-[22px] overflow-hidden cursor-pointer
                         bg-gradient-to-br from-amber-400 via-orange-400 to-orange-500
                         border-2 border-orange-500/30
                         shadow-[0_10px_35px_-6px_rgba(251,146,60,0.55)]
                         hover:shadow-[0_14px_45px_-6px_rgba(251,146,60,0.7)] transition-shadow
                         p-5 pt-7 max-sm:p-4 max-sm:pt-6"
            >
              {/* Corner ribbon — "жми скорее" at an angle in the top-right corner.
                  Clipped by the card's own rounded-[22px] overflow-hidden so the
                  strip visually stretches edge-to-edge without being cut mid-word. */}
              <div className="pointer-events-none absolute top-[26px] -right-[46px] rotate-[40deg] bg-white text-orange-600 text-[10.5px] font-black uppercase tracking-[0.08em] px-14 py-[5px] shadow-[0_2px_8px_rgba(0,0,0,0.18)] flex items-center justify-center gap-1 whitespace-nowrap min-w-[190px]">
                <Sparkles size={11} strokeWidth={3} />
                Жми скорее
              </div>

              {/* Decorative shine */}
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(255,255,255,0.5),transparent_55%)]" />

              <div className="relative flex flex-col items-center text-white">
                <div className="w-14 h-14 max-sm:w-12 max-sm:h-12 rounded-2xl bg-white/20 backdrop-blur-sm border border-white/40 flex items-center justify-center mb-2 shadow-inner">
                  <Zap size={26} fill="white" strokeWidth={2} className="max-sm:hidden" />
                  <Zap size={22} fill="white" strokeWidth={2} className="hidden max-sm:block" />
                </div>
                <div className="text-[17px] max-sm:text-[15.5px] font-black leading-tight drop-shadow-sm">
                  Быстрый заказ
                </div>
                <div className="mt-0.5 text-[11.5px] max-sm:text-[11px] font-semibold text-white/90">
                  (без регистрации)
                </div>
              </div>
            </motion.button>
          </div>
        </div>
      </div>
    </div>
  );
}
