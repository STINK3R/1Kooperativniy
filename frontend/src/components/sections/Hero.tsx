import { motion } from 'framer-motion';
import { Users, ArrowRight, Play, Pause, Phone } from 'lucide-react';
import { useAppStore, useAuthStore } from '../../store';
import { useNotificationStore } from '../../store';
import { API_BASE } from '../../api/client';
import { useEffect, useState, useCallback, useRef } from 'react';
import HeroTopTiles from './HeroTopTiles';

export default function Hero() {
  const { products, categories, turnover } = useAppStore();
  const { user, openAuth } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  const mobileVideoRef = useRef<HTMLVideoElement>(null);
  const desktopVideoRef = useRef<HTMLVideoElement>(null);
  const [videoUrl, setVideoUrl] = useState(() => {
    try { return sessionStorage.getItem('hero_video_url') || '/intro.mp4'; } catch { return '/intro.mp4'; }
  });
  const [videoLoaded, setVideoLoaded] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 900);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    fetch(`${API_BASE}/api/settings`)
      .then(r => r.json())
      .then(data => {
        if (data.hero_video_url) {
          setVideoUrl(data.hero_video_url);
          try { sessionStorage.setItem('hero_video_url', data.hero_video_url); } catch { return; }
        }
      })
      .catch(() => {});
  }, []);

  const retryCount = useRef(0);
  const handleVideoReady = useCallback(() => setVideoLoaded(true), []);
  const handleVideoError = useCallback(() => {
    if (retryCount.current < 3) {
      retryCount.current++;
      const delay = retryCount.current * 1500;
      setTimeout(() => {
        const video = isMobile ? mobileVideoRef.current : desktopVideoRef.current;
        if (video) {
          video.load();
        }
      }, delay);
    } else {
      setVideoError(true);
      setVideoLoaded(true);
    }
  }, [isMobile]);

  const getActiveVideo = useCallback(() => {
    return isMobile ? mobileVideoRef.current : desktopVideoRef.current;
  }, [isMobile]);

  const togglePlay = useCallback(() => {
    const video = getActiveVideo();
    if (!video) return;
    if (video.paused) {
      video.muted = false;
      video.play().then(() => setIsPlaying(true)).catch(() => {
        // iOS fallback: try muted first
        video.muted = true;
        video.play().then(() => setIsPlaying(true)).catch(() => {});
      });
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, [getActiveVideo]);

  const handleJoin = () => {
    if (user) {
      show('Вы уже участник кооператива!', 'success');
    } else {
      openAuth('register');
    }
  };

  return (
    <section className="bg-gradient-to-br from-[#E8F0FA] via-[#DFE9F5] to-[#F0F5FB] py-20 pb-16 relative overflow-hidden max-md:py-16 max-md:pb-12 max-sm:py-12 max-sm:pb-8">
      <div className="absolute -top-1/2 -left-1/5 w-[70%] h-[200%] bg-[radial-gradient(ellipse,rgba(163,206,239,0.15)_0%,transparent_70%)] pointer-events-none" />

      <div className="max-w-[1200px] mx-auto px-5 flex items-center gap-12 max-[900px]:block">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="flex-1 min-w-0 relative z-[1] max-w-[640px] max-[900px]:max-w-full"
        >
          {/* Phone number badge */}
          <a
            href="tel:+79361231230"
            className="inline-flex items-center gap-2 mb-4 px-4 py-2 rounded-full bg-gradient-to-r from-orange-500 to-amber-500 text-white text-[14px] max-sm:text-[13px] font-bold shadow-[0_4px_16px_rgba(249,115,22,0.35)] hover:shadow-[0_6px_20px_rgba(249,115,22,0.5)] hover:-translate-y-0.5 transition-all w-fit"
          >
            <Phone size={16} strokeWidth={2.5} />
            +7 936 123-123-0
          </a>

          {/* Stats row moved above the heading (replaces the old badge). */}
          <div className="flex gap-8 mb-6 flex-wrap max-md:grid max-md:grid-cols-3 max-md:gap-0 max-md:mb-5">
            <div className="relative pr-8 max-md:pr-0 max-md:text-center">
              <div className="text-[28px] font-extrabold text-text max-md:text-2xl max-sm:text-[22px]">{products.length}</div>
              <div className="text-[13px] text-muted mt-1 max-sm:text-xs">Товаров</div>
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-px h-8 bg-border max-md:hidden" />
            </div>
            <div className="relative pr-8 max-md:pr-0 max-md:text-center">
              <div className="text-[28px] font-extrabold text-text max-md:text-2xl max-sm:text-[22px]">{categories.length}</div>
              <div className="text-[13px] text-muted mt-1 max-sm:text-xs">Категорий</div>
              <div className="absolute right-0 top-1/2 -translate-y-1/2 w-px h-8 bg-border max-md:hidden" />
            </div>
            <div className="max-md:text-center">
              <div className="text-[28px] font-extrabold text-text max-md:text-2xl max-sm:text-[22px] flex items-center gap-1 max-md:justify-center">
                <Users size={20} className="opacity-70" />
                {turnover > 0 ? `${Math.round(turnover / 1000)}K` : '—'}
              </div>
              <div className="text-[13px] text-muted mt-1 max-sm:text-xs">Оборот ₽</div>
            </div>
          </div>

          <h2 className="text-[44px] font-extrabold text-text leading-[1.2] mb-4 tracking-tight max-md:text-[34px] max-sm:text-[26px] max-[480px]:text-[22px]">
            Качественные продукты по{' '}
            <span className="bg-gradient-to-br from-primary to-primary-light bg-clip-text text-transparent">
              выгодным ценам
            </span>
          </h2>

          {/* Mobile-only join button — between heading and video */}
          {!user && (
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={handleJoin}
              className="hidden max-[900px]:flex px-7 py-3.5 mb-4 bg-gradient-to-r from-primary to-primary-dark text-white border-none rounded-full text-[15px] font-bold cursor-pointer shadow-[0_4px_20px_rgba(107,165,215,0.35)] w-full text-center items-center justify-center gap-2"
            >
              Вступить в кооператив
              <ArrowRight size={18} />
            </motion.button>
          )}

          {/* Video for mobile (moved here for DOM order, hidden on desktop) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="hidden max-[900px]:flex items-center justify-center w-full mb-6"
          >
            <div className="relative w-full max-w-[400px]">
              {/* Decorative glow */}
              <div className="absolute -inset-2 bg-gradient-to-br from-primary/20 via-primary/5 to-[#BBD2EC]/30 rounded-[22px] blur-lg" />
              {/* Gradient border */}
              <div className="relative p-[2px] rounded-[18px] bg-gradient-to-br from-primary/50 via-[#BBD2EC]/30 to-primary/20 shadow-[0_4px_30px_rgba(107,165,215,0.15)]">
                <div className="h-56 max-sm:h-48 rounded-[16px] overflow-hidden bg-white/60 relative">
                  {!videoLoaded && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/50 z-[1]">
                      <div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
                    </div>
                  )}
                  {videoError ? (
                    <img src="/logo.png" alt="Кооператив Кокон" className="w-full h-full object-contain p-8 bg-primary/5" />
                  ) : (
                    <>
                      <video
                        ref={mobileVideoRef}
                        key={`mobile-${videoUrl}`}
                        loop
                        muted
                        playsInline
                        preload="metadata"
                        className={`w-full h-full object-cover transition-opacity duration-300 ${videoLoaded ? 'opacity-100' : 'opacity-0'}`}
                        onCanPlayThrough={handleVideoReady}
                        onLoadedData={handleVideoReady}
                        onPlaying={() => { handleVideoReady(); setIsPlaying(true); }}
                        onPause={() => setIsPlaying(false)}
                        onError={handleVideoError}
                      >
                        <source src={`${videoUrl}#t=0.001`} type="video/mp4" />
                      </video>
                      <button
                        onClick={togglePlay}
                        className="absolute inset-0 z-[2] flex items-center justify-center bg-transparent border-none cursor-pointer group"
                        aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
                      >
                        <div className={`w-14 h-14 rounded-full flex items-center justify-center transition-all duration-300 ${isPlaying ? 'opacity-0 group-hover:opacity-100 group-hover:bg-black/30 group-hover:backdrop-blur-sm' : 'bg-black/30 backdrop-blur-sm border-2 border-white/40 group-hover:bg-black/40 group-hover:scale-110'}`}>
                          {isPlaying ? (
                            <Pause size={24} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                          ) : (
                            <Play size={24} className="text-white ml-1 drop-shadow-lg" />
                          )}
                        </div>
                      </button>
                      {/* Bottom label — hidden when playing */}
                      <div className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/40 to-transparent h-12 flex items-end justify-center pb-2 pointer-events-none z-[1] transition-opacity duration-300 ${isPlaying ? 'opacity-0' : 'opacity-100'}`}>
                        <span className="text-[10px] text-white/80 font-medium tracking-wide uppercase">Смотреть видео</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </motion.div>

          <p className="text-base text-muted mb-8 max-w-[480px] leading-relaxed max-md:text-sm max-sm:text-[13px]">
            Объединяем участников для совместных закупок. Проверенные поставщики, честные цены, доставка по адресу.
          </p>

          <div className="flex gap-3 flex-wrap max-md:flex-col max-md:gap-2.5">
            {user ? (
              <a
                href="#products"
                className="px-7 py-3.5 bg-gradient-to-r from-primary to-primary-dark text-white border-none rounded-full text-[15px] font-bold cursor-pointer shadow-[0_4px_20px_rgba(107,165,215,0.35)] max-md:w-full max-md:text-center flex items-center justify-center gap-2 hover:-translate-y-0.5 transition-all"
              >
                Перейти к каталогу
                <ArrowRight size={18} />
              </a>
            ) : (
              <motion.button
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={handleJoin}
                className="px-7 py-3.5 bg-gradient-to-r from-primary to-primary-dark text-white border-none rounded-full text-[15px] font-bold cursor-pointer shadow-[0_4px_20px_rgba(107,165,215,0.35)] max-md:w-full max-md:text-center flex items-center justify-center gap-2 max-[900px]:hidden"
              >
                Вступить в кооператив
                <ArrowRight size={18} />
              </motion.button>
            )}
            <a
              href="#products"
              className="px-7 py-3.5 bg-white/60 text-text border-[1.5px] border-border rounded-full text-[15px] font-semibold hover:bg-white/80 transition-all max-md:w-full text-center"
            >
              Посмотреть товары
            </a>
          </div>

        </motion.div>

        {/* Video with play button — desktop only (mobile version is above between title and text) */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, delay: 0.2 }}
          className="shrink-0 flex items-center justify-center max-[900px]:hidden"
        >
          <div className="relative">
            {/* Decorative glow ring */}
            <div className="absolute -inset-3 bg-gradient-to-br from-primary/20 via-primary/5 to-[#BBD2EC]/25 rounded-[28px] blur-xl animate-pulse" style={{ animationDuration: '3s' }} />
            {/* Gradient border frame */}
            <div className="relative p-[2px] rounded-[22px] bg-gradient-to-br from-primary/50 via-[#BBD2EC]/30 to-primary/20 shadow-[0_8px_60px_rgba(107,165,215,0.15),0_0_40px_rgba(107,165,215,0.1)]">
              <div className="w-80 h-64 rounded-[20px] overflow-hidden bg-white/60 relative">
                {!videoLoaded && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/50 z-[1]">
                    <div className="w-10 h-10 border-3 border-primary/30 border-t-primary rounded-full animate-spin" />
                  </div>
                )}
                {videoError ? (
                  <img src="/logo.png" alt="Кооператив Кокон" className="w-full h-full object-contain p-8 bg-primary/5" />
                ) : (
                  <>
                    <video
                      ref={desktopVideoRef}
                      key={`desktop-${videoUrl}`}
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      className={`w-full h-full object-cover transition-opacity duration-300 ${videoLoaded ? 'opacity-100' : 'opacity-0'}`}
                      onCanPlayThrough={handleVideoReady}
                      onLoadedData={handleVideoReady}
                      onPlaying={() => { handleVideoReady(); setIsPlaying(true); }}
                      onPause={() => setIsPlaying(false)}
                      onError={handleVideoError}
                    >
                      <source src={`${videoUrl}#t=0.001`} type="video/mp4" />
                    </video>
                    {/* Play/Pause overlay button */}
                    <button
                      onClick={togglePlay}
                      className="absolute inset-0 z-[2] flex items-center justify-center bg-transparent border-none cursor-pointer group"
                      aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
                    >
                      <div className={`w-16 h-16 rounded-full flex items-center justify-center transition-all duration-300 ${isPlaying ? 'opacity-0 group-hover:opacity-100 group-hover:bg-black/30 group-hover:backdrop-blur-sm' : 'bg-black/30 backdrop-blur-sm border-2 border-white/40 group-hover:bg-black/40 group-hover:scale-110'}`}>
                        {isPlaying ? (
                          <Pause size={28} className="text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        ) : (
                          <Play size={28} className="text-white ml-1 drop-shadow-lg" />
                        )}
                      </div>
                    </button>
                    {/* Bottom label — hidden when playing */}
                    <div className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/40 to-transparent h-14 flex items-end justify-center pb-2.5 pointer-events-none z-[1] transition-opacity duration-300 ${isPlaying ? 'opacity-0' : 'opacity-100'}`}>
                      <span className="text-[11px] text-white/80 font-medium tracking-wide uppercase">Смотреть видео</span>
                    </div>
                  </>
                )}
              </div>
            </div>
            {/* Corner accent dots */}
            <div className="absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-primary/60 blur-[1px]" />
            <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-[#BBD2EC]/60 blur-[1px]" />
          </div>
        </motion.div>
      </div>

      {/* Hero action tiles — sit inside the hero section, sharing its background
          and flowing below the main hero row. */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.25 }}
        className="relative z-[1] max-w-[1200px] mx-auto px-5 max-sm:px-4 mt-14 max-md:mt-10 max-sm:mt-8"
      >
        <HeroTopTiles />
      </motion.div>
    </section>
  );
}
