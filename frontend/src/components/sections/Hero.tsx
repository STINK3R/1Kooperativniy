import { motion } from 'framer-motion';
import { Users, ShieldCheck, ArrowRight } from 'lucide-react';
import { useAppStore, useAuthStore } from '../../store';
import { useNotificationStore } from '../../store';
import { API_BASE } from '../../api/client';
import { useEffect, useState, useCallback } from 'react';

export default function Hero() {
  const { products, categories, turnover } = useAppStore();
  const { user, openAuth } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  // Use cached URL for instant first paint, then refresh from API
  const [videoUrl, setVideoUrl] = useState(() => {
    try { return sessionStorage.getItem('hero_video_url') || '/intro.mp4'; } catch { return '/intro.mp4'; }
  });
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE}/api/settings`)
      .then(r => r.json())
      .then(data => {
        if (data.hero_video_url) {
          setVideoUrl(data.hero_video_url);
          try { sessionStorage.setItem('hero_video_url', data.hero_video_url); } catch {}
        }
      })
      .catch(() => {});
  }, []);

  const handleVideoReady = useCallback(() => setVideoLoaded(true), []);
  const handleVideoError = useCallback(() => { setVideoError(true); setVideoLoaded(true); }, []);

  const handleJoin = () => {
    if (user) {
      show('Вы уже участник кооператива!', 'success');
    } else {
      openAuth('register');
    }
  };

  return (
    <section className="bg-gradient-to-br from-primary-dark via-primary to-secondary py-20 pb-16 relative overflow-hidden max-md:py-16 max-md:pb-12 max-sm:py-12 max-sm:pb-8">
      <div className="absolute -top-1/2 -left-1/5 w-[70%] h-[200%] bg-[radial-gradient(ellipse,rgba(255,255,255,0.06)_0%,transparent_70%)] pointer-events-none" />

      <div className="max-w-[1200px] mx-auto px-5 flex items-center gap-12 max-[900px]:block">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="flex-1 min-w-0 relative z-[1] max-w-[640px] max-[900px]:max-w-full"
        >
          <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-white/15 border border-white/25 rounded-full text-white/90 text-[13px] font-medium mb-5">
            <ShieldCheck size={14} />
            <span>Закрытый потребительский кооператив</span>
          </div>

          <h2 className="text-[44px] font-extrabold text-white leading-[1.2] mb-4 tracking-tight max-md:text-[34px] max-sm:text-[26px] max-[480px]:text-[22px]">
            Качественные продукты по{' '}
            <span className="bg-gradient-to-br from-yellow-200 to-amber-300 bg-clip-text text-transparent">
              выгодным ценам
            </span>
          </h2>

          <p className="text-base text-white/80 mb-8 max-w-[480px] leading-relaxed max-md:text-sm max-sm:text-[13px]">
            Объединяем участников для совместных закупок. Проверенные поставщики, честные цены, доставка по адресу.
          </p>

          <div className="flex gap-3 flex-wrap max-md:flex-col max-md:gap-2.5">
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={handleJoin}
              className="px-7 py-3.5 bg-white text-primary border-none rounded-full text-[15px] font-bold cursor-pointer shadow-[0_4px_20px_rgba(0,0,0,0.15)] max-md:w-full max-md:text-center flex items-center justify-center gap-2"
            >
              {user ? 'Перейти к каталогу' : 'Вступить в кооператив'}
              <ArrowRight size={18} />
            </motion.button>
            <a
              href="#features"
              className="px-7 py-3.5 bg-white/15 text-white border-[1.5px] border-white/40 rounded-full text-[15px] font-semibold hover:bg-white/25 transition-all max-md:w-full text-center"
            >
              Узнать больше
            </a>
          </div>

          <div className="flex gap-8 mt-12 flex-wrap max-md:mt-8 max-md:grid max-md:grid-cols-3 max-md:gap-0">
            <div className="relative pr-8 max-md:pr-0 max-md:text-center">
              <div className="text-[28px] font-extrabold text-white max-md:text-2xl max-sm:text-[22px]">{products.length}</div>
              <div className="text-[13px] text-white/65 mt-1 max-sm:text-xs">Товаров</div>
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-px h-8 bg-white/20 max-md:hidden" />
            </div>
            <div className="relative pr-8 max-md:pr-0 max-md:text-center">
              <div className="text-[28px] font-extrabold text-white max-md:text-2xl max-sm:text-[22px]">{categories.length}</div>
              <div className="text-[13px] text-white/65 mt-1 max-sm:text-xs">Категорий</div>
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-px h-8 bg-white/20 max-md:hidden" />
            </div>
            <div className="max-md:text-center">
              <div className="text-[28px] font-extrabold text-white max-md:text-2xl max-sm:text-[22px] flex items-center gap-1 max-md:justify-center">
                <Users size={20} className="opacity-70" />
                {turnover > 0 ? `${Math.round(turnover / 1000)}K` : '—'}
              </div>
              <div className="text-[13px] text-white/65 mt-1 max-sm:text-xs">Оборот ₽</div>
            </div>
          </div>
        </motion.div>

        {/* Video instead of mascot */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.2 }}
          className="shrink-0 flex items-center justify-center max-[900px]:hidden"
        >
          <div className="w-80 h-64 rounded-2xl overflow-hidden shadow-2xl bg-black/20 relative">
            {!videoLoaded && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 z-[1]">
                <div className="w-10 h-10 border-3 border-white/30 border-t-white rounded-full animate-spin" />
              </div>
            )}
            {videoError ? (
              <img src="/logo.png" alt="1Кооперативный" className="w-full h-full object-contain p-8 bg-white/10" />
            ) : (
              <video
                key={videoUrl}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                className={`w-full h-full object-cover transition-opacity duration-300 ${videoLoaded ? 'opacity-100' : 'opacity-0'}`}
                poster="/logo.png"
                onCanPlayThrough={handleVideoReady}
                onPlaying={handleVideoReady}
                onError={handleVideoError}
              >
                <source src={videoUrl} type="video/mp4" />
              </video>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
