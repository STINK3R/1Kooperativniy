import { useState } from 'react';
import { X, Zap, Loader2, KeyRound } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuickOrderStore, useNotificationStore } from '../../store';
import { validateQuickOrderCode } from '../../api/client';
import useScrollLock from '../../hooks/useScrollLock';

export default function QuickOrderCodeModal() {
  const { codeModalOpen, closeCodeModal, activateQuickSession } = useQuickOrderStore();
  useScrollLock(codeModalOpen);
  const show = useNotificationStore((s) => s.show);
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!codeModalOpen) return null;

  const handleSubmit = async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) { setError('Введите код'); return; }
    setLoading(true);
    setError('');
    const result = await validateQuickOrderCode(trimmed);
    setLoading(false);
    if (result.valid && result.code) {
      activateQuickSession(result.code);
      show('Код принят! Теперь вы можете делать заказ', 'success');
      setCode('');
    } else {
      setError(result.error || 'Неверный код');
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/50 z-[3000] flex items-center justify-center backdrop-blur-sm p-4"
        onClick={closeCodeModal}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.9, opacity: 0 }}
          transition={{ type: 'spring', damping: 20 }}
          className="bg-white rounded-2xl shadow-2xl w-full max-w-[400px] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-border">
            <div className="flex items-center gap-2.5 text-lg font-bold text-text">
              <div className="w-9 h-9 bg-primary/10 rounded-full flex items-center justify-center">
                <Zap size={18} className="text-primary" />
              </div>
              Быстрый заказ
            </div>
            <button onClick={closeCodeModal} className="w-8 h-8 bg-bg rounded-full flex items-center justify-center text-muted hover:text-danger transition-colors cursor-pointer">
              <X size={16} />
            </button>
          </div>

          {/* Body */}
          <div className="px-6 py-5">
            <p className="text-[14px] text-muted mb-4 leading-relaxed">
              Введите специальный код для быстрого заказа без регистрации. Код можно получить у организатора.
            </p>

            <div className="relative mb-4">
              <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={code}
                onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
                placeholder="Введите код"
                className="w-full pl-10 pr-4 py-3 border-[1.5px] border-border rounded-xl text-[15px] text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit] uppercase tracking-wider text-center font-bold"
                autoFocus
                maxLength={20}
              />
            </div>

            {error && (
              <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-4">
                {error}
              </div>
            )}

            <button
              onClick={handleSubmit}
              disabled={loading || !code.trim()}
              className="w-full py-3 bg-gradient-to-r from-orange-500 to-amber-500 text-white rounded-xl text-[15px] font-bold cursor-pointer hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(249,115,22,0.4)]"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
              {loading ? 'Проверка...' : 'Активировать'}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
