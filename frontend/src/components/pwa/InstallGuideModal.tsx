import { X, Share, MoreVertical, Plus, ArrowUp } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import useScrollLock from '../../hooks/useScrollLock';

interface Props {
  open: boolean;
  onClose: () => void;
}

function isIos() {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) && !/Windows/.test(ua);
}

function isAndroid() {
  if (typeof window === 'undefined') return false;
  return /Android/i.test(window.navigator.userAgent || '');
}

export default function InstallGuideModal({ open, onClose }: Props) {
  useScrollLock(open);
  const ios = isIos();
  const android = isAndroid();

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 z-[9999]"
          />
          <motion.div
            initial={{ opacity: 0, y: 100, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 60, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            className="fixed inset-x-3 bottom-3 z-[10000] mx-auto max-w-md rounded-2xl bg-card border border-border shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center gap-3 p-4 pb-2 border-b border-border">
              <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 bg-white border border-border flex items-center justify-center">
                <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" className="w-9 h-9 object-contain" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-bold text-text">Установить приложение</div>
                <div className="text-[12px] text-muted">Кооператив Кокон</div>
              </div>
              <button onClick={onClose} className="p-1.5 rounded-lg text-muted hover:bg-black/5 transition cursor-pointer">
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-4 max-h-[60vh] overflow-y-auto">
              <p className="text-[13px] text-muted leading-relaxed">
                Приложение работает прямо из браузера — без скачивания из магазина. Установите за пару нажатий:
              </p>

              {ios ? (
                /* ── iOS Safari ── */
                <div className="space-y-3">
                  <Step num={1}
                    icon={<ArrowUp size={16} className="text-primary" />}
                    title="Нажмите кнопку «Поделиться»"
                    desc={<>Внизу экрана в Safari — ..., внутри квадрат со стрелкой вверх <Share className="inline w-4 h-4 align-[-3px] text-primary" /></>}
                  />
                  <Step num={2}
                    icon={<span className="text-[14px]">👆</span>}
                    title="Пролистайте список вниз"
                    desc="В появившемся меню прокрутите вниз до конца списка действий."
                  />
                  <Step num={3}
                    icon={<Plus size={16} className="text-primary" />}
                    title="«На экран ‹Домой›»"
                    desc="Нажмите эту кнопку — на рабочем столе появится иконка приложения."
                  />
                  <Step num={4}
                    icon={<span className="text-[14px]">✅</span>}
                    title="Нажмите «Добавить»"
                    desc="В правом верхнем углу. Готово — приложение на рабочем столе!"
                  />
                </div>
              ) : android ? (
                /* ── Android Chrome ── */
                <div className="space-y-3">
                  <Step num={1}
                    icon={<MoreVertical size={16} className="text-primary" />}
                    title="Нажмите ⋮ (три точки)"
                    desc="В правом верхнем углу браузера Chrome."
                  />
                  <Step num={2}
                    icon={<Plus size={16} className="text-primary" />}
                    title="«Добавить на главный экран»"
                    desc="Или «Установить приложение» — формулировка зависит от версии Chrome."
                  />
                  <Step num={3}
                    icon={<span className="text-[14px]">✅</span>}
                    title="Подтвердите установку"
                    desc="Нажмите «Установить» или «Добавить». Иконка появится на рабочем столе."
                  />
                </div>
              ) : (
                /* ── Desktop / other ── */
                <div className="space-y-3">
                  <p className="text-[13px] font-semibold text-text">В Chrome / Edge / Яндекс Браузере:</p>
                  <Step num={1}
                    icon={<MoreVertical size={16} className="text-primary" />}
                    title="Откройте меню браузера"
                    desc="Три точки (⋮) в правом верхнем углу."
                  />
                  <Step num={2}
                    icon={<Plus size={16} className="text-primary" />}
                    title="«Установить приложение»"
                    desc="Или «Добавить на главный экран» — зависит от браузера."
                  />
                  <Step num={3}
                    icon={<span className="text-[14px]">✅</span>}
                    title="Подтвердите"
                    desc="Приложение откроется в отдельном окне без адресной строки."
                  />
                </div>
              )}

              <div className="bg-primary/8 rounded-xl p-3 text-[12px] text-muted leading-relaxed">
                💡 После установки приложение будет открываться с рабочего стола — без адресной строки, как обычное приложение.
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 pt-2 border-t border-border">
              <button
                onClick={onClose}
                className="w-full py-3 rounded-xl bg-primary text-white text-[14px] font-bold cursor-pointer hover:opacity-90 transition"
              >
                Понятно
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function Step({ num, icon, title, desc }: { num: number; icon: React.ReactNode; title: string; desc: React.ReactNode }) {
  return (
    <div className="flex gap-3 items-start">
      <div className="w-7 h-7 rounded-full bg-primary/12 flex items-center justify-center shrink-0 text-[12px] font-bold text-primary">
        {num}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-text">
          {icon} {title}
        </div>
        <div className="text-[12px] text-muted mt-0.5 leading-relaxed">{desc}</div>
      </div>
    </div>
  );
}
