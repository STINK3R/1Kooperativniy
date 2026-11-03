import { useRef } from 'react';
import { motion } from 'framer-motion';
import { Dices, ArrowRight, Lock, Trophy, Users } from 'lucide-react';
import { useAuthStore } from '../../store';
import { fetchPokerToken } from '../../api/client';

/**
 * Entry point to the dice game, which runs as a separate PHP app at /poker.
 *
 * Members are signed in with the same account: we POST the site's member token
 * to the game's SSO bridge, which starts a game session. A hidden form is used
 * rather than a link with ?token= — a query string ends up in nginx logs and in
 * the Referer of every asset the next page loads.
 */
export default function DiceGameBanner() {
  const { user, openAuth } = useAuthStore();
  const formRef = useRef<HTMLFormElement>(null);
  const tokenRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const play = async () => {
    if (!user) { openAuth('register'); return; }
    const t = await fetchPokerToken();
    if (!t || !tokenRef.current || !nameRef.current) { openAuth('register'); return; }
    // Set straight on the form: it is posted right away, before any re-render
    tokenRef.current.value = t.token;
    nameRef.current.value = t.name || user.full_name || '';
    formRef.current?.submit();
  };

  return (
    <section className="max-w-[1200px] mx-auto px-5 max-sm:px-4 -mt-2 mb-2">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-60px' }}
        transition={{ duration: 0.4 }}
        onClick={() => void play()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void play(); } }}
        className="group relative overflow-hidden rounded-2xl cursor-pointer border-[1.5px] border-primary/25 bg-gradient-to-br from-[#1E3050] via-[#27436B] to-[#33587F] shadow-[0_8px_30px_rgba(30,48,80,0.25)] hover:shadow-[0_12px_40px_rgba(30,48,80,0.35)] hover:-translate-y-0.5 transition-all duration-300"
      >
        {/* Decorative pips */}
        <div className="pointer-events-none absolute -right-6 -top-8 w-40 h-40 rounded-full bg-white/5 blur-2xl" />
        <div className="pointer-events-none absolute right-10 bottom-[-30px] w-28 h-28 rounded-full bg-primary/20 blur-2xl" />

        <div className="relative flex items-center gap-5 p-5 max-sm:p-4 max-sm:gap-3.5">
          <div className="shrink-0 w-14 h-14 max-sm:w-12 max-sm:h-12 rounded-2xl bg-gradient-to-br from-primary to-primary-light flex items-center justify-center shadow-[0_6px_20px_rgba(107,165,215,0.45)] group-hover:rotate-[-8deg] transition-transform duration-300">
            <Dices size={28} className="text-white max-sm:w-6 max-sm:h-6" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-[19px] max-sm:text-[16px] font-extrabold text-white leading-tight">
                Покер на костях
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-amber-400/90 text-[10px] font-bold text-gray-900 uppercase tracking-wide">
                Новое
              </span>
            </div>
            <p className="text-[13px] max-sm:text-[12px] text-white/70 mt-1 leading-snug">
              Играйте с другими участниками кооператива — турниры, лиги и рейтинг.
            </p>
            <div className="flex items-center gap-4 mt-2 text-[11px] text-white/55 max-sm:hidden">
              <span className="flex items-center gap-1.5"><Users size={12} /> Игра с участниками</span>
              <span className="flex items-center gap-1.5"><Trophy size={12} /> Турниры и рейтинг</span>
            </div>
          </div>

          <div className="shrink-0 flex items-center gap-2 px-5 py-2.5 max-sm:px-3.5 max-sm:py-2 rounded-full bg-white text-[#27436B] text-sm max-sm:text-[13px] font-bold whitespace-nowrap group-hover:gap-3 transition-all">
            {user ? (
              <>Играть <ArrowRight size={16} /></>
            ) : (
              <><Lock size={14} className="opacity-70" /> Вступить</>
            )}
          </div>
        </div>
      </motion.div>

      {/* Token travels in the body, not the URL. */}
      <form ref={formRef} action={`${import.meta.env.BASE_URL}poker/sso.php`} method="POST" className="hidden">
        <input ref={tokenRef} type="hidden" name="token" defaultValue="" />
        <input ref={nameRef} type="hidden" name="name" defaultValue="" />
      </form>
    </section>
  );
}
