import { MessageCircle, Headphones } from 'lucide-react';
import { useSupportStore } from '../../store/support';

export default function SupportSection() {
  const openSupport = useSupportStore((s) => s.open);

  return (
    <section className="py-16 max-sm:py-10">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary-light/30 via-white to-surface border border-primary/20 p-8 md:p-12">
          {/* Decorative glow */}
          <div className="absolute -top-20 -right-20 w-60 h-60 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-primary/5 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 flex items-center gap-8 max-md:flex-col max-md:text-center">
            <div className="flex-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary/15 border border-primary/25 rounded-full text-primary text-[12px] font-semibold mb-4">
                <Headphones size={13} />
                <span>Чат для запросов</span>
              </div>
              <h3 className="text-[28px] font-extrabold text-text leading-tight mb-3 max-md:text-2xl max-sm:text-xl">
                Нужна помощь?{' '}
                <span className="text-primary">Мы на связи</span>
              </h3>
              <p className="text-[15px] text-muted leading-relaxed max-w-[420px] max-md:mx-auto max-sm:text-[13px]">
                Напишите нам — администрация кооператива ответит в кратчайшие сроки. Вопросы по заказам, доставке или ассортименту.
              </p>
            </div>

            <div className="shrink-0 flex flex-col gap-3">
              <button
                onClick={() => openSupport({ startInNew: true })}
                className="flex items-center gap-3 px-8 py-4 bg-gradient-to-r from-primary to-primary-dark text-white rounded-2xl text-[16px] font-bold cursor-pointer shadow-[0_4px_30px_rgba(107,165,215,0.35)] hover:-translate-y-1 hover:shadow-[0_8px_40px_rgba(107,165,215,0.5)] transition-all"
              >
                <MessageCircle size={22} />
                Написать запрос
              </button>
              <p className="text-[11px] text-muted/50 text-center">Среднее время ответа — 15 минут</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
