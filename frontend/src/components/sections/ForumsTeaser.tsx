import { Globe, MapPin, ArrowRight, Lock, Heart } from 'lucide-react';
import { useAuthStore } from '../../store';
import { Link } from 'react-router-dom';

export default function ForumsTeaser() {
  const { user, openAuth } = useAuthStore();

  return (
    <section id="forums" className="py-10 bg-white border-b border-border max-sm:py-7">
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

        {!user ? (
          <div className="flex flex-col items-center gap-3 max-w-sm mx-auto py-6">
            <div className="w-12 h-12 bg-bg rounded-full flex items-center justify-center border-2 border-border">
              <Lock size={22} className="text-muted" />
            </div>
            <div className="text-center">
              <div className="text-sm font-bold text-text mb-1">Форум доступен участникам</div>
              <div className="text-xs text-muted mb-3">Войдите или зарегистрируйтесь, чтобы читать и писать сообщения</div>
              <button onClick={() => openAuth('login')} className="px-5 py-2 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-sm font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all">
                Войти
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-col gap-3 max-w-md w-full max-sm:max-w-full">
              {/* Local forum — big top */}
              <div className="flex flex-col items-center text-center gap-2 p-5 bg-bg border-[1.5px] border-border rounded-xl max-sm:p-3">
                <div className="w-11 h-11 bg-gradient-to-br from-secondary to-blue-400 rounded-[10px] flex items-center justify-center text-white shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-text">Локальный форум</div>
                  <div className="text-[11px] text-muted mt-0.5">Общайтесь с соседями по адресу</div>
                </div>
              </div>
              {/* Bottom row: general + social */}
              <div className="grid grid-cols-2 gap-3 max-sm:gap-2">
                <div className="flex items-center gap-3 p-4 bg-bg border-[1.5px] border-border rounded-xl max-sm:p-2.5 max-sm:gap-2">
                  <div className="w-10 h-10 max-sm:w-8 max-sm:h-8 bg-gradient-to-br from-primary to-primary-light rounded-[10px] max-sm:rounded-lg flex items-center justify-center text-white shrink-0">
                    <Globe className="w-5 h-5 max-sm:w-4 max-sm:h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-text max-sm:text-[13px] max-sm:leading-tight">Общий</div>
                    <div className="text-[11px] text-muted max-sm:text-[10px] max-sm:leading-tight mt-0.5">Все участники</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 bg-bg border-[1.5px] border-border rounded-xl max-sm:p-2.5 max-sm:gap-2">
                  <div className="w-10 h-10 max-sm:w-8 max-sm:h-8 bg-gradient-to-br from-pink-500 to-rose-400 rounded-[10px] max-sm:rounded-lg flex items-center justify-center text-white shrink-0">
                    <Heart className="w-5 h-5 max-sm:w-4 max-sm:h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-text max-sm:text-[13px] max-sm:leading-tight">Социальный</div>
                    <div className="text-[11px] text-muted max-sm:text-[10px] max-sm:leading-tight mt-0.5">Свободные темы</div>
                  </div>
                </div>
              </div>
            </div>
            <Link
              to="/forums"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-sm font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(46,125,50,0.25)] transition-all"
            >
              Перейти к форумам
              <ArrowRight size={16} />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
