import { Music, Pause, SkipBack, SkipForward } from 'lucide-react';
import { useAppStore, useMusicStore } from '../../store';

export default function MusicPlayer() {
  const tracks = useAppStore((s) => s.musicTracks);
  const { playing, currentIndex, toggle, next, prev } = useMusicStore();

  if (!tracks.length) return null;

  const track = tracks[currentIndex];

  return (
    <div className="flex items-center gap-1 bg-primary/8 border-[1.5px] border-primary/20 rounded-3xl px-2.5 py-1 max-w-[220px] max-[900px]:max-w-none max-[900px]:px-1.5 max-[600px]:gap-0.5 max-[600px]:px-1 max-[480px]:border-none max-[480px]:bg-transparent max-[480px]:p-0">
      {/* Prev/next drop out on phones: the header only has ~350px there and the
          brand was losing the fight for it. Play/pause stays. */}
      <button onClick={prev} className="w-7 h-7 border-none bg-transparent cursor-pointer text-primary rounded-full flex items-center justify-center text-xs hover:bg-primary/15 transition-all max-sm:hidden">
        <SkipBack size={12} />
      </button>
      <button
        onClick={toggle}
        className={`w-[30px] h-[30px] bg-gradient-to-br from-primary to-primary-light text-white rounded-full flex items-center justify-center text-[13px] border-none cursor-pointer hover:shadow-[0_4px_20px_rgba(107,165,215,0.25)] hover:scale-110 transition-all max-[600px]:w-[26px] max-[600px]:h-[26px] max-[480px]:w-6 max-[480px]:h-6 ${playing ? 'animate-pulse' : ''}`}
      >
        {playing ? <Pause size={13} /> : <Music size={13} />}
      </button>
      <button onClick={next} className="w-7 h-7 border-none bg-transparent cursor-pointer text-primary rounded-full flex items-center justify-center text-xs hover:bg-primary/15 transition-all max-sm:hidden">
        <SkipForward size={12} />
      </button>
      {track && (
        <span className="text-[11px] font-semibold text-primary whitespace-nowrap overflow-hidden text-ellipsis max-w-[100px] flex-1 max-[900px]:hidden">
          {track.artist ? `${track.artist} — ${track.title}` : track.title}
        </span>
      )}
    </div>
  );
}
