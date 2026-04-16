import { Users, LogIn } from 'lucide-react';
import { useAuthStore } from '../../store';

export default function JoinBar() {
  const { user, openAuth } = useAuthStore();

  if (user) return null;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[2000] bg-gradient-to-r from-[#DFE9F5] to-[#EDF3FA] text-text px-5 py-3 pb-[calc(12px+env(safe-area-inset-bottom,0px))] flex items-center justify-between gap-3 shadow-[0_-4px_24px_rgba(107,165,215,0.12)] border-t border-border">
      <div className="flex items-center gap-2.5 text-sm font-medium flex-1 min-w-0">
        <Users size={16} className="text-primary shrink-0" />
        <span className="whitespace-nowrap overflow-hidden text-ellipsis max-sm:text-xs">
          Вступите в кооператив для доступа к ценам
        </span>
      </div>
      <div className="flex gap-2 shrink-0">
        <button
          onClick={() => openAuth('register')}
          className="px-4 py-2 bg-gradient-to-r from-primary to-primary-dark text-white border-none rounded-lg text-[13px] font-bold cursor-pointer hover:shadow-[0_0_20px_rgba(107,165,215,0.3)] transition-all whitespace-nowrap"
        >
          Вступить
        </button>
        <button
          onClick={() => openAuth('login')}
          className="px-3.5 py-2 bg-white/70 text-text border border-border rounded-lg text-[13px] font-semibold cursor-pointer hover:bg-white transition-all whitespace-nowrap flex items-center gap-1.5 max-[360px]:hidden"
        >
          <LogIn size={14} /> Войти
        </button>
      </div>
    </div>
  );
}
