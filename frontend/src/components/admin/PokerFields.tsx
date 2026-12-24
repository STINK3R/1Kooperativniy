import type { Row } from './types';
import { Field, Toggle } from './ui';
import { area, input } from './uiStyles';

/** Поле по описанию, которое присылает игра: она же и проверяет значения. */
export default function PokerField({ field, value, onChange, disabled }: { field: Row; value: unknown; onChange: (value: unknown) => void; disabled?: boolean }) {
  if (field.type === 'bool') return <div className="sm:col-span-2"><Toggle label={field.label} hint={field.hint} disabled={disabled} checked={Boolean(value)} onChange={onChange} /></div>;
  const text = String(value ?? '');
  const range = field.type === 'number' && field.min !== undefined && field.max !== undefined && Number(field.max) <= 1000 ? `От ${field.min} до ${field.max}` : '';
  const hint = [field.hint, range].filter(Boolean).join('. ');
  return <Field label={`${field.label}${field.required ? ' *' : ''}`} hint={hint} wide={field.type === 'textarea' || Boolean(field.required)}>
    {field.type === 'textarea' ? <textarea className={area} maxLength={field.max} disabled={disabled} value={text} onChange={(e) => onChange(e.target.value)} />
      : field.type === 'select' ? <select className={input} disabled={disabled} value={text} onChange={(e) => onChange(e.target.value)}>{field.options.map((o: Row) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        : field.type === 'color' ? <span className="flex gap-2"><input type="color" aria-label={field.label} disabled={disabled} value={/^#[0-9a-f]{6}$/i.test(text) ? text : '#000000'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-adm-border bg-white p-1" /><input className={`${input} font-mono uppercase`} maxLength={7} disabled={disabled} value={text} onChange={(e) => onChange(e.target.value)} /></span>
          : field.type === 'number' ? <input className={input} type="number" inputMode="numeric" min={field.min} max={field.max} disabled={disabled} value={text} onChange={(e) => onChange(e.target.value)} />
            : <input className={input} maxLength={field.max} disabled={disabled} value={text} onChange={(e) => onChange(e.target.value)} />}
  </Field>;
}
