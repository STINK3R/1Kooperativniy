import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, CircleAlert, X } from 'lucide-react';
import { DialogsContext, type Ask, type Dialogs } from './dialogsContext';
import { Field, Modal } from './ui';
import { area, btnLine, btnMain, input } from './uiStyles';

type Pending = { ask: Ask; resolve: (value: string | null) => void };
type Toast = { id: number; text: string; tone: 'ok' | 'bad' };

/** Вопросы и короткие ответы админки вместо системных окон браузера. */
export function DialogsProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const open = useCallback((ask: Ask) => new Promise<string | null>((resolve) => { setValue(ask.input?.value || ''); setPending({ ask, resolve }); }), []);
  const finish = (result: string | null) => { pending?.resolve(result); setPending(null); };
  const drop = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const toast = useCallback((text: string, tone: 'ok' | 'bad' = 'ok') => {
    const id = next.current++;
    setToasts((all) => [...all.slice(-2), { id, text, tone }]);
  }, []);
  const dialogs = useMemo<Dialogs>(() => ({
    confirm: async (ask) => (await open(typeof ask === 'string' ? { title: ask } : ask)) !== null,
    prompt: open, toast,
  }), [open, toast]);

  const ask = pending?.ask;
  const blocked = Boolean(ask?.input?.required && !value.trim());
  return <DialogsContext.Provider value={dialogs}>
    {children}
    {ask && <Modal title={ask.title} onClose={() => finish(null)} footer={<>
      <button type="button" className={btnLine} onClick={() => finish(null)}>Отмена</button>
      <button type="button" disabled={blocked} onClick={() => finish(ask.input ? value.trim() : 'yes')} className={ask.danger ? btnMain.replace('bg-adm-main', 'bg-red-600').replace('hover:bg-adm-main-deep', 'hover:bg-red-700') : btnMain}>{ask.ok || 'Да'}</button></>}>
      <div className="space-y-4">
        {ask.text && <p className="whitespace-pre-line text-[15px] leading-relaxed text-slate-600">{ask.text}</p>}
        {ask.input && <Field label={ask.input.label}>{ask.input.long
          ? <textarea autoFocus className={area} maxLength={ask.input.max || 300} value={value} placeholder={ask.input.placeholder} onChange={(e) => setValue(e.target.value)} />
          : <input autoFocus className={input} maxLength={ask.input.max || 200} value={value} placeholder={ask.input.placeholder} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !blocked) finish(value.trim()); }} />}</Field>}
      </div>
    </Modal>}
    {createPortal(<div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {toasts.map((t) => <ToastView key={t.id} toast={t} onDone={drop} />)}</div>, document.body)}
  </DialogsContext.Provider>;
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: (id: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDone(toast.id), toast.tone === 'bad' ? 8000 : 4500);
    return () => window.clearTimeout(timer);
  }, [toast, onDone]);
  return <div className={`pointer-events-auto flex max-w-lg items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-xl motion-safe:animate-[adminRise_.24s_ease-out] ${toast.tone === 'bad' ? 'bg-red-700' : 'bg-slate-800'}`}>
    {toast.tone === 'bad' ? <CircleAlert size={18} className="mt-px shrink-0" /> : <Check size={18} className="mt-px shrink-0 text-emerald-300" />}
    <span className="min-w-0">{toast.text}</span>
    <button type="button" aria-label="Скрыть" onClick={() => onDone(toast.id)} className="-mr-1 rounded-lg p-0.5 opacity-70 hover:opacity-100"><X size={16} /></button></div>;
}
