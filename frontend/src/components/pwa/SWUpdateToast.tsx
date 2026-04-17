import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

// Event dispatched from main.tsx when workbox detects a waiting SW
const EVENT_UPDATE = 'pwa:update-available';

// Called from SWUpdateToast to ask main.tsx to skipWaiting → reload
const EVENT_APPLY = 'pwa:apply-update';

export default function SWUpdateToast() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onUpdate = () => setVisible(true);
    window.addEventListener(EVENT_UPDATE, onUpdate as EventListener);
    return () => window.removeEventListener(EVENT_UPDATE, onUpdate as EventListener);
  }, []);

  const apply = () => {
    window.dispatchEvent(new CustomEvent(EVENT_APPLY));
    setVisible(false);
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -16 }}
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[9999] rounded-full border border-border bg-card shadow-xl px-3 py-2 flex items-center gap-2"
          role="status"
          aria-live="polite"
        >
          <RefreshCw className="w-4 h-4 text-primary" />
          <span className="text-[13px] text-text">Доступно обновление</span>
          <button
            onClick={apply}
            className="ml-1 px-3 py-1.5 rounded-full bg-primary text-white text-[12.5px] font-semibold active:scale-95 transition"
          >
            Обновить
          </button>
          <button
            onClick={() => setVisible(false)}
            aria-label="Закрыть"
            className="p-1 rounded-full text-text-secondary hover:bg-black/5 active:scale-95 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
