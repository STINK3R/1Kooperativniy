import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import InstallGuideModal from './InstallGuideModal';

// Chrome/Edge/Android beforeinstallprompt event shape
interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

const DISMISS_KEY = 'pwa_install_dismissed_at';
const DISMISS_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function isStandalone() {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const displayStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches === true;
  return iosStandalone || displayStandalone;
}

function isIos() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) && !/Windows/.test(ua);
}

function wasDismissedRecently() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    if (wasDismissedRecently()) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      // Show after short delay so we don't overlap initial load
      window.setTimeout(() => setVisible(true), 1500);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    // iOS Safari has no beforeinstallprompt — show a manual hint instead
    if (isIos()) {
      const t = window.setTimeout(() => {
        if (!isStandalone() && !wasDismissedRecently()) {
          setIosHint(true);
          setVisible(true);
        }
      }, 3500);
      return () => {
        window.clearTimeout(t);
        window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      };
    }

    const onInstalled = () => {
      setVisible(false);
      setDeferred(null);
    };
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const close = () => {
    setVisible(false);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* noop */ }
  };

  const install = async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'accepted') {
        setVisible(false);
      } else {
        close();
      }
    } catch {
      close();
    } finally {
      setDeferred(null);
    }
  };

  return (
    <>
      <AnimatePresence>
        {visible && (
          <motion.div
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="fixed left-3 right-3 bottom-3 z-[9998] mx-auto max-w-md rounded-2xl border border-border bg-card shadow-2xl"
            role="dialog"
            aria-label="Установить приложение"
          >
            <div className="flex items-start gap-3 p-4">
              <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 bg-white border border-border flex items-center justify-center">
                <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" className="w-10 h-10 object-contain" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[14px] font-semibold text-text leading-tight">
                  Установить Кооператив Кокон
                </div>
                <div className="mt-1 text-[12.5px] text-text-secondary leading-snug">
                  Откройте по иконке с рабочего стола — без браузерной строки, как обычное приложение.
                </div>
                <div className="mt-2.5 flex items-center gap-2">
                  {iosHint ? (
                    <button
                      onClick={() => { close(); setGuideOpen(true); }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-white text-[13px] font-semibold shadow-sm active:scale-[.98] transition"
                    >
                      <Download className="w-4 h-4" /> Как установить
                    </button>
                  ) : (
                    <button
                      onClick={install}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-white text-[13px] font-semibold shadow-sm active:scale-[.98] transition"
                    >
                      <Download className="w-4 h-4" /> Установить
                    </button>
                  )}
                </div>
              </div>
              <button
                onClick={close}
                aria-label="Закрыть"
                className="p-1.5 rounded-lg text-text-secondary hover:bg-black/5 active:scale-95 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <InstallGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </>
  );
}
