import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Smile, Paperclip, Mic, ArrowRight, MessageCircle, Lock, Zap, Sparkles } from 'lucide-react';
import { useSupportStore } from '../../store/support';
import { useQuickOrderStore } from '../../store';

/**
 * Three blocks above Hero on the home page:
 *   1) Chat-bubble tile — styled like a messenger conversation with "Владелец" (blue theme).
 *   2) Numbered chat list — links to public forum + location-based chat (styled as cards).
 *   3) Quick-order tile — opens the quick-order code entry modal.
 */
export default function HeroTopTiles() {
  const openSupport = useSupportStore((s) => s.open);
  const openQuickCode = useQuickOrderStore((s) => s.openCodeModal);

  return (
    <div className="relative w-full">
      {/* ── Group wrapper ── */}
      <div className="relative rounded-[24px] bg-gradient-to-b from-white/70 via-[#f6f9fd]/60 to-white/50 backdrop-blur-sm border-2 border-orange-300/50 shadow-[0_8px_40px_-12px_rgba(249,115,22,0.12)] p-4 max-sm:p-3">
        {/* Floating group label */}
        <div className="absolute -top-3 left-6 max-sm:left-4 z-10">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white border border-primary/20 text-[11px] font-bold text-primary uppercase tracking-wider shadow-sm">
            <Sparkles size={11} strokeWidth={2.5} />
            Сервисы
          </span>
        </div>

        <div className="flex flex-col gap-3.5 max-sm:gap-3 pt-2">

        {/* ─────────────────── Tile 1 — Messenger-style chat bubble (blue) ─────────────────── */}
        <motion.button
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.99 }}
          onClick={() => openSupport({ startInNew: true, showProductPicker: true })}
          className="relative w-full text-left rounded-[18px] overflow-hidden cursor-pointer
                     bg-gradient-to-b from-[#e3f0fb] via-[#eaf4fd] to-[#ddeaf7]
                     border border-primary/30 shadow-[0_6px_25px_-6px_rgba(107,165,215,0.3)]
                     hover:shadow-[0_10px_35px_-6px_rgba(107,165,215,0.45)] transition-shadow"
        >
          {/* Chat area */}
          <div className="p-4 pb-2 max-sm:p-3 max-sm:pb-1.5">
            {/* Message bubble */}
            <div className="relative bg-white rounded-2xl rounded-tl-sm px-4 py-3 max-w-[85%] shadow-sm border border-primary/15">
              <div className="text-[11px] font-bold text-primary mb-1">Владелец</div>
              <p className="text-[14px] max-sm:text-[13px] text-text leading-snug font-medium">
                Привет! Не нашёл какой-то продукт или услугу?
                <br />Напиши мне запрос
              </p>
              {/* Tail */}
              <div className="absolute -left-1.5 top-0 w-3 h-3 bg-white border-l border-t border-primary/15 rounded-tl-sm" style={{ clipPath: 'polygon(100% 0, 0 0, 100% 100%)' }} />
            </div>
          </div>

          {/* Fake input bar */}
          <div className="flex items-center gap-2 px-3 py-2.5 max-sm:py-2 bg-primary/5 border-t border-primary/10">
            <Smile size={20} className="text-[#8a8a8a] shrink-0" />
            <div className="flex-1 bg-white rounded-full px-3.5 py-2 text-[13px] text-[#999] border border-primary/15">
              Сообщение
            </div>
            <Paperclip size={19} className="text-[#8a8a8a] shrink-0 rotate-[-30deg]" />
            <Mic size={20} className="text-[#8a8a8a] shrink-0" />
          </div>
        </motion.button>

        <div className="h-[2px] bg-gradient-to-r from-transparent via-orange-400/60 to-transparent" />

        {/* ─────────────────── Tile 2 — Chat list (styled cards) ─────────────────── */}
        <div
          className="relative rounded-[18px] overflow-hidden
                     bg-gradient-to-br from-[#eef4fb] via-white to-[#e5eef8]
                     border border-primary/20 shadow-[0_4px_20px_-6px_rgba(79,143,195,0.2)]
                     px-5 py-4 max-sm:px-4 max-sm:py-3.5"
        >
          <h4 className="text-[16px] max-sm:text-[14.5px] font-black text-text mb-3.5 leading-tight">
            Чаты для обсуждения покупок:
          </h4>

          <div className="flex flex-col gap-2.5">
            {/* 1 — Public chat */}
            <Link
              to="/forums"
              className="flex items-center gap-3.5 p-3 rounded-xl bg-white/80 border border-primary/12
                         hover:border-primary/30 hover:bg-primary/5 hover:shadow-[0_4px_16px_-4px_rgba(107,165,215,0.25)]
                         transition-all group"
            >
              <div className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-primary to-[#4f8fc3] flex items-center justify-center text-white shadow-[0_3px_10px_rgba(107,165,215,0.35)]">
                <MessageCircle size={18} strokeWidth={2.2} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[14px] max-sm:text-[13px] font-bold text-text group-hover:text-primary transition leading-tight">
                  Общий чат
                </div>
                <div className="text-[11.5px] text-muted mt-0.5">без регистрации</div>
              </div>
              <div className="shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-white transition-all">
                <ArrowRight size={15} strokeWidth={2.5} />
              </div>
            </Link>

            {/* 2 — Location chat */}
            <Link
              to="/forums"
              className="flex items-center gap-3.5 p-3 rounded-xl bg-white/80 border border-primary/12
                         hover:border-primary/30 hover:bg-primary/5 hover:shadow-[0_4px_16px_-4px_rgba(107,165,215,0.25)]
                         transition-all group"
            >
              <div className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-[#7AB5DB] to-[#5f9bc3] flex items-center justify-center text-white shadow-[0_3px_10px_rgba(122,181,219,0.35)]">
                <Lock size={17} strokeWidth={2.2} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[14px] max-sm:text-[13px] font-bold text-text group-hover:text-primary transition leading-tight">
                  Закрытый чат по локации
                </div>
                <div className="text-[11.5px] text-muted mt-0.5">нужна регистрация</div>
              </div>
              <div className="shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-white transition-all">
                <ArrowRight size={15} strokeWidth={2.5} />
              </div>
            </Link>
          </div>
        </div>

        <div className="h-[2px] bg-gradient-to-r from-transparent via-orange-400/60 to-transparent" />

        {/* ─────────────────── Tile 3 — Quick order ─────────────────── */}
        <motion.button
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.99 }}
          onClick={openQuickCode}
          className="relative w-full text-left rounded-[18px] overflow-hidden cursor-pointer
                     bg-gradient-to-br from-[#fff7ed] via-white to-[#fff1e0]
                     border border-orange-300/40 shadow-[0_6px_25px_-6px_rgba(249,115,22,0.2)]
                     hover:shadow-[0_10px_35px_-6px_rgba(249,115,22,0.35)] transition-shadow
                     p-5 max-sm:p-4"
        >
          {/* Corner ribbon */}
          <div className="pointer-events-none absolute top-[22px] -right-[46px] rotate-[40deg] bg-orange-500 text-white text-[10px] font-black uppercase tracking-[0.08em] px-14 py-[4px] shadow-[0_2px_8px_rgba(0,0,0,0.15)] flex items-center justify-center gap-1 whitespace-nowrap min-w-[190px]">
            <Sparkles size={10} strokeWidth={3} />
            Жми скорее
          </div>

          <h4 className="text-[16px] max-sm:text-[14.5px] font-black text-text mb-3 leading-tight">
            Быстрый заказ{' '}
            <span className="font-bold text-[13px] max-sm:text-[12px] text-muted">(без регистрации)</span>
          </h4>

          {/* Fake code input */}
          <div className="flex items-center gap-2 mb-3">
            <div className="flex-1 flex items-center gap-2 bg-white rounded-lg border border-orange-200 px-3 py-2.5">
              <Zap size={16} className="text-orange-400 shrink-0" />
              <span className="text-[13px] max-sm:text-[12px] text-[#999]">введите код (от организатора):</span>
            </div>
          </div>

          {/* Mini cart preview */}
          <div className="flex items-center justify-between text-[13px] max-sm:text-[12px] text-muted mb-3 px-0.5">
            <span>Товары, 0 шт.</span>
            <span className="font-bold text-text">Итого <span className="ml-3">0 ₽</span></span>
          </div>

          {/* Fake order button */}
          <div className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-center text-[15px] max-sm:text-[14px] font-bold shadow-[0_4px_16px_rgba(249,115,22,0.4)]">
            Заказать
          </div>
        </motion.button>

        </div>
      </div>
    </div>
  );
}
