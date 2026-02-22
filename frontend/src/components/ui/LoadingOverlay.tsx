import { motion, AnimatePresence } from 'framer-motion';

interface Props {
  visible: boolean;
}

export default function LoadingOverlay({ visible }: Props) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
          className="fixed inset-0 z-[10000] bg-white flex flex-col items-center justify-center gap-5"
        >
          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="logo"
              className="w-10 h-10 animate-pulse"
            />
            <span className="text-2xl font-extrabold text-primary">1Кооперативный</span>
          </div>
          <div className="w-56 h-1 bg-green-100 rounded overflow-hidden">
            <div className="h-full bg-gradient-to-r from-primary to-primary-light rounded animate-loading-bar" />
          </div>
          <p className="text-sm text-muted -mt-2">Загружаем данные...</p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
