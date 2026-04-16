import { useState, useEffect, useRef, useCallback } from 'react';
import { ShoppingCart } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCartStore } from '../../store';

interface Particle {
  id: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
}

let _pid = 0;

export default function CartFAB() {
  const { totalItems, openSidebar } = useCartStore();
  const count = totalItems();
  const fabRef = useRef<HTMLButtonElement>(null);
  const [particles, setParticles] = useState<Particle[]>([]);
  const [bounce, setBounce] = useState(false);
  const prevCount = useRef(count);

  const spawnParticle = useCallback((sourceX?: number, sourceY?: number) => {
    const fab = fabRef.current;
    if (!fab) return;
    const rect = fab.getBoundingClientRect();
    const tx = rect.left + rect.width / 2;
    const ty = rect.top + rect.height / 2;
    const sx = sourceX ?? tx + (Math.random() - 0.5) * 200;
    const sy = sourceY ?? ty + 200;
    const id = ++_pid;
    setParticles(prev => [...prev, { id, startX: sx, startY: sy, targetX: tx, targetY: ty }]);
    setTimeout(() => setParticles(prev => prev.filter(p => p.id !== id)), 1000);
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail;
      const sx = d?.x as number | undefined;
      const sy = d?.y as number | undefined;
      spawnParticle(sx, sy);
    };
    window.addEventListener('cart-item-added', handler);
    return () => window.removeEventListener('cart-item-added', handler);
  }, [spawnParticle]);

  useEffect(() => {
    if (count > prevCount.current) {
      setBounce(true);
      const t = setTimeout(() => setBounce(false), 500);
      return () => clearTimeout(t);
    }
    prevCount.current = count;
  }, [count]);

  return (
    <>
      <AnimatePresence>
        {particles.map(p => {
          const dx = p.targetX - p.startX;
          // Smooth arc: rise up then curve into cart
          const midX = p.startX + dx * 0.4;
          const midY = Math.min(p.startY, p.targetY) - 80;
          return (
            <motion.div
              key={p.id}
              className="fixed z-[1100] pointer-events-none"
              style={{ width: 16, height: 16, marginLeft: -8, marginTop: -8 }}
              initial={{ left: p.startX, top: p.startY, scale: 1.2, opacity: 1 }}
              animate={{
                left: [p.startX, midX, p.targetX],
                top: [p.startY, midY, p.targetY],
                scale: [1.2, 0.8, 0],
                opacity: [1, 1, 0],
              }}
              transition={{ duration: 0.65, ease: 'easeInOut', times: [0, 0.45, 1] }}
            >
              <div className="w-4 h-4 rounded-full bg-gradient-to-br from-primary to-primary-light shadow-[0_0_14px_rgba(107,165,215,0.9),0_0_6px_rgba(107,165,215,0.6)]" />
            </motion.div>
          );
        })}
      </AnimatePresence>

      <button
        ref={fabRef}
        onClick={openSidebar}
        className={`fixed top-[78px] max-sm:top-[62px] right-5 max-sm:right-3 z-[999] w-[60px] h-[60px] max-sm:w-[48px] max-sm:h-[48px] bg-gradient-to-br from-primary to-primary-dark text-white border-none rounded-full flex items-center justify-center shadow-[0_4px_24px_rgba(107,165,215,0.5)] hover:shadow-[0_6px_32px_rgba(107,165,215,0.65)] hover:-translate-y-0.5 active:scale-95 transition-all duration-200 ease-out cursor-pointer transform-gpu ${bounce ? 'animate-cartBounce' : ''}`}
      >
        <ShoppingCart size={24} className="max-sm:w-[19px] max-sm:h-[19px]" />
        {count > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] bg-danger text-white rounded-full text-[11px] font-bold flex items-center justify-center border-2 border-white px-[5px] leading-none box-border">
            {count}
          </span>
        )}
      </button>

      <style>{`
        @keyframes cartBounce {
          0% { transform: scale(1); }
          25% { transform: scale(1.3); }
          50% { transform: scale(0.85); }
          75% { transform: scale(1.15); }
          100% { transform: scale(1); }
        }
        .animate-cartBounce { animation: cartBounce 0.5s ease-out; }
      `}</style>
    </>
  );
}
