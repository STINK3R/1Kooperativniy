/* Общий вид админки: один набор классов и помощников на все разделы. */

export const card = 'rounded-2xl border border-[#D9E4F2] bg-white shadow-[0_1px_2px_rgba(38,70,104,.04)]';
export const input = 'adm-input h-11 w-full min-w-0 rounded-xl border border-[#C5D4EB] bg-white px-3 text-[15px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#4A86BC] focus:ring-4 focus:ring-[#4A86BC]/15 disabled:bg-slate-50 disabled:text-slate-400 sm:text-sm';
export const area = `${input} h-auto min-h-24 py-2.5 leading-relaxed`;

const btn = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3.5 text-sm font-semibold transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-50';
export const btnMain = `${btn} bg-[#3D6E9C] text-white shadow-sm hover:bg-[#335E86]`;
export const btnLine = `${btn} border border-[#C5D4EB] bg-white text-[#3A6288] hover:border-[#9FBCE0] hover:bg-[#F1F6FC]`;
export const btnSoft = `${btn} bg-[#EDF3FA] text-[#3A6288] hover:bg-[#E0EBF7]`;
export const btnDanger = `${btn} bg-red-50 text-red-700 hover:bg-red-100`;
export const btnGood = `${btn} bg-emerald-100 text-emerald-800 hover:bg-emerald-200`;
export const iconBtn = 'grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-500 transition hover:bg-[#EDF3FA] hover:text-[#3A6288] disabled:pointer-events-none disabled:opacity-40';

export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'mute' | 'violet';
export const TONES: Record<Tone, string> = {
  ok: 'bg-emerald-100 text-emerald-800', warn: 'bg-amber-100 text-amber-900', bad: 'bg-red-100 text-red-700',
  info: 'bg-sky-100 text-sky-800', mute: 'bg-slate-100 text-slate-600', violet: 'bg-violet-100 text-violet-800',
};

export const num = (value: unknown) => Number(value || 0).toLocaleString('ru-RU');
export const money = (value: unknown) => `${Number(value || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ₽`;

export function dateLabel(value?: string | null, withTime = true): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }) });
}

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
}

/** Тексты в базе хранятся с HTML-экранированием, а React экранирует сам. */
export function unescapeHtml(value: unknown): string {
  return String(value ?? '').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

export const ORDER_STATUS: Array<[string, string, Tone]> = [
  ['new', 'Новый', 'info'], ['processing', 'В обработке', 'warn'], ['collecting', 'Сборка', 'warn'],
  ['ready', 'Готов к выдаче', 'violet'], ['done', 'Выполнен', 'ok'], ['cancelled', 'Отменён', 'mute'],
];

/** Состав заказа приходит то списком, то строкой JSON. */
export function orderItems(value: unknown): Array<Record<string, any>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];
  try { return orderItems(JSON.parse(value)); } catch { return []; }
}

/** Строка сбора в заказе: в списке не считается товаром. */
export const isFee = (item: Record<string, any>) => String(item.name || '').startsWith('На развитие'); // eslint-disable-line @typescript-eslint/no-explicit-any
