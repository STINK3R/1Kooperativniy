import { Globe, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function ForumsTeaser() {
  return (
    <section id="forums" className="py-10 max-sm:py-7">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="text-center mb-6">
          <span className="inline-block px-3.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold tracking-wider uppercase mb-2.5">
            Сообщество
          </span>
          <h3 className="text-[26px] font-extrabold text-text tracking-tight max-md:text-xl max-sm:text-lg">
            Форум кооператива
          </h3>
          <p className="text-[14px] text-muted mt-1.5 max-sm:text-[12px]">
            Общайтесь с соседями, обсуждайте закупки и делитесь опытом
          </p>
        </div>

        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center gap-4 p-5 bg-card border-[1.5px] border-border rounded-xl max-w-md w-full max-sm:p-3 max-sm:gap-3">
            <div className="w-12 h-12 max-sm:w-10 max-sm:h-10 bg-gradient-to-br from-primary to-primary-light rounded-[12px] max-sm:rounded-[10px] flex items-center justify-center text-white shrink-0">
              <Globe className="w-6 h-6 max-sm:w-5 max-sm:h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-bold text-text max-sm:text-[14px]">Общий форум</div>
              <div className="text-[12px] text-muted mt-0.5 max-sm:text-[11px]">Открыт для всех — без регистрации</div>
            </div>
          </div>
          <Link
            to="/forums"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-br from-primary to-primary-dark text-white rounded-xl text-sm font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(107,165,215,0.3)] transition-all"
          >
            Перейти к форумам
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </section>
  );
}
