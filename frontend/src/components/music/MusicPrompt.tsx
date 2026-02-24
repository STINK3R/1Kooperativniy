import { useState, useEffect } from 'react';
import { Music, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppStore, useMusicStore } from '../../store';

export default function MusicPrompt() {
  const tracks = useAppStore((s) => s.musicTracks);
  const { playing, toggle } = useMusicStore();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!tracks.length) return;
    // Don't show if already playing or if user dismissed this session
    const dismissed = sessionStorage.getItem('music_prompt_dismissed');
    const enabled = localStorage.getItem('coop_music_enabled');
    if (dismissed || enabled === '1' || playing) return;
    const timer = setTimeout(() => setVisible(true), 2500);
    return () => clearTimeout(timer);
  }, [tracks, playing]);

  const handleEnable = () => {
    toggle();
    setVisible(false);
    sessionStorage.setItem('music_prompt_dismissed', '1');
  };

  const handleDismiss = () => {
    setVisible(false);
    sessionStorage.setItem('music_prompt_dismissed', '1');
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 60, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 40, scale: 0.95 }}
          className="fixed bottom-6 left-4 z-[9998] bg-white border border-primary/20 rounded-2xl shadow-2xl p-4 max-w-[280px] flex flex-col gap-3"
        >
          <button onClick={handleDismiss} className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center text-muted hover:text-text bg-transparent border-none cursor-pointer rounded-full hover:bg-bg transition-all">
            <X size={14} />
          </button>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center shrink-0">
              <Music size={20} className="text-primary" />
            </div>
            <div>
              <div className="text-sm font-bold text-text">Включить музыку?</div>
              <div className="text-[11px] text-muted">Приятная атмосфера для покупок</div>
            </div>
          </div>
          <button
            onClick={handleEnable}
            className="w-full py-2.5 bg-gradient-to-br from-primary to-primary-light text-white border-none rounded-lg text-sm font-bold cursor-pointer hover:-translate-y-0.5 transition-all"
          >
            🎵 Включить
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
