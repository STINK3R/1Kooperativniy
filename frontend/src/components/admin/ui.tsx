import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, CircleAlert, Info, Loader2, Search, X } from 'lucide-react';
import { TONES, card, iconBtn, input, num, type Tone } from './uiStyles';

export function Loading({ className = 'min-h-40' }: { className?: string }) {
  return <div className={`grid place-items-center text-[#6BA5D7] ${className}`} role="status" aria-label="Загрузка"><Loader2 className="animate-spin" /></div>;
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return <div className="grid justify-items-center gap-2 px-6 py-12 text-center">
    {icon && <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#EDF3FA] text-[#6BA5D7]">{icon}</span>}
    <div className="font-bold text-slate-700">{title}</div>
    {text && <p className="max-w-sm text-sm leading-relaxed text-slate-500">{text}</p>}
    {action && <div className="mt-2">{action}</div>}
  </div>;
}

export function Alert({ tone = 'bad', children, onClose }: { tone?: 'bad' | 'ok' | 'warn' | 'info'; children: ReactNode; onClose?: () => void }) {
  const look = { bad: 'border-red-200 bg-red-50 text-red-800', ok: 'border-emerald-200 bg-emerald-50 text-emerald-800', warn: 'border-amber-200 bg-amber-50 text-amber-900', info: 'border-[#D9E4F2] bg-[#F1F6FC] text-slate-600' }[tone];
  const Icon = tone === 'ok' ? Check : tone === 'info' ? Info : CircleAlert;
  return <div role={tone === 'bad' ? 'alert' : undefined} className={`flex items-start gap-2.5 rounded-xl border p-3 text-sm leading-snug ${look}`}>
    <Icon size={17} className="mt-px shrink-0" /><div className="min-w-0 flex-1">{children}</div>
    {onClose && <button type="button" onClick={onClose} aria-label="Закрыть" className="-m-1 rounded-lg p-1 hover:bg-black/5"><X size={16} /></button>}
  </div>;
}

export function Pill({ tone = 'mute', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${TONES[tone]}`}>{children}</span>;
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={`block min-w-0 ${wide ? 'sm:col-span-2' : ''}`}>
    <span className="mb-1.5 block text-[13px] font-semibold text-slate-600">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-xs leading-snug text-slate-500">{hint}</span>}
  </label>;
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return <label className={`flex min-h-11 items-center gap-3 rounded-xl border border-[#D9E4F2] bg-white px-3 py-2 ${disabled ? 'opacity-60' : 'cursor-pointer hover:border-[#9FBCE0]'}`}>
    <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-700">{label}</span>{hint && <span className="block text-xs leading-snug text-slate-500">{hint}</span>}</span>
    <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span aria-hidden="true" className="relative h-6 w-10 shrink-0 rounded-full bg-slate-300 transition after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:bg-[#3D6E9C] peer-checked:after:translate-x-4 peer-focus-visible:ring-4 peer-focus-visible:ring-[#4A86BC]/30" />
  </label>;
}

export function SearchBox({ value, onChange, placeholder, onSubmit }: { value: string; onChange: (value: string) => void; placeholder: string; onSubmit?: () => void }) {
  return <div className="relative min-w-0 flex-1">
    <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
    <input type="search" enterKeyHint="search" aria-label={placeholder} className={`${input} pl-10 [&::-webkit-search-cancel-button]:hidden ${value ? 'pr-10' : ''}`} value={value} placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onSubmit?.(); }} />
    {value && <button type="button" onClick={() => onChange('')} aria-label="Очистить поиск" className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X size={15} /></button>}
  </div>;
}

/** Переключатель видов: на телефоне листается вбок. */
export function Tabs<T extends string>({ items, value, onChange, label, beside }: { items: Array<{ id: T; label: string; count?: number }>; value: T; onChange: (id: T) => void; label?: string; /** справа стоит кнопка: ряд не заходит под неё */ beside?: boolean }) {
  const row = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && row.current) row.current.scrollTo({ left: el.offsetLeft - row.current.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' });
  }, [value]);
  return <div ref={row} role="group" aria-label={label} className={`relative flex gap-1.5 overflow-x-auto pb-1 ${beside ? '-ml-4 pl-4 sm:ml-0 sm:pl-0' : '-mx-4 px-4'} [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0`}>
    {items.map((item) => <button key={item.id} type="button" aria-pressed={item.id === value} onClick={() => onChange(item.id)}
      className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition ${item.id === value ? 'bg-[#33597F] text-white shadow-sm' : 'border border-[#D9E4F2] bg-white text-slate-600 hover:border-[#9FBCE0]'}`}>
      {item.label}{item.count ? <span className={`rounded-full px-1.5 text-[11px] ${item.id === value ? 'bg-white/20' : 'bg-[#EDF3FA] text-[#3A6288]'}`}>{num(item.count)}</span> : null}</button>)}
  </div>;
}

export function Stat({ label, value, icon, hint, onClick, tone }: { label: string; value: ReactNode; icon?: ReactNode; hint?: string; onClick?: () => void; tone?: 'attention' }) {
  const body = <>
    {icon && <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone ? 'bg-red-50 text-red-600' : 'bg-[#EDF3FA] text-[#4A86BC]'}`}>{icon}</span>}
    <span className="min-w-0"><span className="block truncate text-xl font-extrabold leading-tight tabular-nums text-slate-800 sm:text-2xl">{value}</span>
      <span className="block text-xs leading-tight text-slate-500 sm:text-[13px]">{label}</span>{hint && <span className="block text-[11px] text-slate-400">{hint}</span>}</span>
  </>;
  const look = `${card} flex min-w-0 items-center gap-3 p-3.5 text-left sm:p-4`;
  return onClick ? <button type="button" onClick={onClick} className={`${look} transition hover:-translate-y-0.5 hover:border-[#9FBCE0] hover:shadow-md ${tone ? 'border-red-200' : ''}`}>{body}</button> : <div className={look}>{body}</div>;
}

/** Окно: на телефоне выезжает снизу, на компьютере по центру. */
export function Modal({ title, subtitle, onClose, children, footer, wide, busy }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; busy?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = busy ? () => {} : onClose; }, [onClose, busy]);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      // Закрывается только верхнее окно
      const all = document.querySelectorAll('[data-admin-modal]');
      if (all[all.length - 1] !== box.current) return;
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])')].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; before?.focus?.(); };
  }, []);
  return createPortal(<div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 text-slate-800 backdrop-blur-[2px] motion-safe:animate-[adminFade_.18s_ease-out] sm:items-center sm:p-6"
    onMouseDown={(e) => { if (e.target === e.currentTarget) close.current(); }}>
    <div ref={box} data-admin-modal tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
      className={`flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none motion-safe:animate-[adminRise_.26s_cubic-bezier(.2,.8,.3,1)] sm:max-h-[88dvh] sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'}`}>
      <header className="flex items-start gap-3 border-b border-[#E5EDF7] px-5 py-4"><div className="min-w-0 flex-1"><h2 id={id} className="text-lg font-extrabold leading-snug">{title}</h2>{subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}</div>
        <button type="button" onClick={onClose} disabled={busy} className={`${iconBtn} -mr-2 -mt-1`} aria-label="Закрыть"><X size={19} /></button></header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
      {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5EDF7] bg-[#FAFCFF] px-5 pb-[max(.875rem,env(safe-area-inset-bottom))] pt-3.5">{footer}</footer>}
    </div></div>, document.body);
}
