import { useState } from 'react';
import { ExternalLink, Film, Loader2, ShieldCheck } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { uploadFile } from './upload';
import { Alert, Field, Loading, Toggle } from './ui';
import { btnLine, btnMain, card, input } from './uiStyles';
import { useLoad } from './useLoad';

type Item = { key: string; label: string; hint?: string; kind: 'switch' | 'money' | 'text' | 'video'; fallback: string };
const GROUPS: Array<{ title: string; hint: string; items: Item[] }> = [
  { title: 'Заказ без регистрации', hint: 'Гость вводит код из раздела «Коды быстрых заказов».', items: [{ key: 'quick_orders_enabled', label: 'Быстрые заказы включены', kind: 'switch', fallback: 'true' }] },
  { title: 'Приглашения', hint: 'Скидки приходят промокодом. Ноль выключает подарок.', items: [{ key: 'referral_referred_bonus', label: 'Новичку, ₽', kind: 'money', fallback: '100' }, { key: 'referral_reward_amount', label: 'За 5 друзей с заказом, ₽', kind: 'money', fallback: '200' }] },
  { title: 'Видео на главной', hint: 'Файл MP4 до 50 МБ.', items: [{ key: 'hero_video_url', label: 'Видео', kind: 'video', fallback: '' }] },
  { title: 'Telegram-бот', hint: 'Кому бот пишет о заказах и кого слушается.', items: [{ key: 'telegram_admin_chat_ids', label: 'Номера чатов через запятую', kind: 'text', fallback: '' }] },
];

export default function ShopSettings({ api }: { api: AdminApi }) {
  const { data, error, reload } = useLoad<Row>(api, '/api/admin/settings');
  if (!data) return error ? <Alert>{error}</Alert> : <Loading />;
  return <div className="grid items-start gap-4 xl:grid-cols-2">{GROUPS.map((g) => <Group key={g.title} api={api} group={g} saved={data} onSaved={reload} />)}
    <section className={`${card} p-5`}><h2 className="flex items-center gap-2 font-extrabold"><ShieldCheck size={18} className="text-adm-accent" />Кто может войти сюда</h2><p className="mt-1 text-sm leading-relaxed text-slate-500">Вход общий с РефСейл: администраторов добавляют и убирают в его админке.</p><a href="/admin" className={`${btnLine} mt-4`}>Открыть админку РефСейл<ExternalLink size={15} /></a></section></div>;
}

function Group({ api, group, saved, onSaved }: { api: AdminApi; group: (typeof GROUPS)[number]; saved: Row; onSaved: () => Promise<void> }) {
  const { toast } = useDialogs();
  const [edits, setEdits] = useState<Row>({});
  const [busy, setBusy] = useState('');
  const base = (i: Item) => String(saved[i.key] ?? i.fallback);
  const value = (i: Item) => String(edits[i.key] ?? base(i));
  const changed = group.items.filter((i) => value(i) !== base(i));
  const set = (key: string, v: string) => setEdits((e) => ({ ...e, [key]: v }));
  const save = async () => {
    setBusy('save');
    try { await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(Object.fromEntries(changed.map((i) => [i.key, i.kind === 'money' ? value(i).trim().replace(',', '.') || '0' : value(i).trim()]))) }); await onSaved(); setEdits({}); toast('Сохранено.'); }
    catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(''); }
  };
  const upload = async (key: string, el: HTMLInputElement) => {
    const file = el.files?.[0]; el.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) { toast('Видео больше 50 МБ.', 'bad'); return; }
    setBusy(key);
    try { set(key, await uploadFile(api, file, 'hero_video')); } catch (e) { toast((e as Error).message, 'bad'); } finally { setBusy(''); }
  };
  return <section className={`${card} p-5`}><h2 className="font-extrabold">{group.title}</h2><p className="mt-0.5 text-sm leading-snug text-slate-500">{group.hint}</p>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">{group.items.map((i) => i.kind === 'switch' ? <div key={i.key} className="sm:col-span-2"><Toggle label={i.label} checked={value(i) === 'true'} onChange={(v) => set(i.key, String(v))} /></div>
      : i.kind === 'video' ? <div key={i.key} className="space-y-3 sm:col-span-2">{value(i) && <video src={value(i)} controls muted playsInline className="max-h-56 w-full rounded-xl bg-black" />}<div className="flex flex-wrap gap-2"><label className={`${btnLine} cursor-pointer`}>{busy === i.key ? <Loader2 size={16} className="animate-spin" /> : <Film size={16} />}{value(i) ? 'Заменить видео' : 'Загрузить видео'}<input type="file" accept="video/mp4,video/webm" className="sr-only" disabled={Boolean(busy)} onChange={(e) => void upload(i.key, e.currentTarget)} /></label>{value(i) && <button className={btnLine} disabled={Boolean(busy)} onClick={() => set(i.key, '')}>Убрать</button>}</div></div>
        : <Field key={i.key} label={i.label} wide={i.kind === 'text' && group.items.length === 1}><input className={input} inputMode={i.kind === 'money' ? 'decimal' : undefined} value={value(i)} onChange={(e) => set(i.key, e.target.value)} /></Field>)}</div>
    {changed.length > 0 && <div className="mt-4 flex justify-end gap-2"><button className={btnLine} disabled={Boolean(busy)} onClick={() => setEdits({})}>Вернуть</button><button className={btnMain} disabled={Boolean(busy)} onClick={() => void save()}>Сохранить</button></div>}</section>;
}
