import { useEffect, useState } from 'react';
import { FileText, Loader2, Save } from 'lucide-react';
import type { Row } from './types';

type Api = (path: string, init?: RequestInit) => Promise<Row>;

/**
 * The cooperative's charter (устав): the text an applicant reads and accepts
 * before the application goes to the admin, an optional link to the full
 * document, and its version — every member's acceptance is stored with it.
 */
export default function CharterPanel({ api }: { api: Api }) {
  const [form, setForm] = useState({ text: '', url: '', version: '1' });
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;
    api('/api/charter').then((c) => { if (alive) { setForm({ text: String(c.text || ''), url: String(c.url || ''), version: String(c.version || '1') }); setLoaded(true); } })
      .catch(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [api]);

  const save = async () => {
    setBusy(true); setMessage('');
    try {
      await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ coop_charter_text: form.text, coop_charter_url: form.url.trim(), coop_charter_version: form.version.trim() || '1' }) });
      setMessage('Устав сохранён');
    } catch (e) { setMessage((e as Error).message || 'Не удалось сохранить'); }
    setBusy(false);
  };

  if (!loaded) return <div className="grid place-items-center py-16"><Loader2 className="animate-spin text-[#6BA5D7]" /></div>;
  return (
    <div className="rounded-2xl border border-[#C5D4EB] bg-white p-5 space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EDF3FA] text-[#6BA5D7]"><FileText size={20} /></span>
        <p className="text-sm text-slate-600">Этот текст видит каждый, кто подаёт заявку в кооператив. Без отметки «Принимаю устав» заявка не отправляется. Если устав изменился — поднимите версию: в карточке участника видно, какую версию он принял.</p>
      </div>
      <label className="block text-sm font-semibold text-slate-700">Текст устава
        <textarea value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} rows={16} className="mt-1.5 w-full rounded-xl border border-[#C5D4EB] p-3 text-sm font-normal leading-relaxed outline-none focus:border-[#6BA5D7]" />
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
        <label className="block text-sm font-semibold text-slate-700">Ссылка на полный документ (PDF), необязательно
          <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://… или /kokonkoop/uploads/…" className="mt-1.5 h-11 w-full rounded-xl border border-[#C5D4EB] px-3 text-sm font-normal outline-none focus:border-[#6BA5D7]" />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Версия
          <input value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-[#C5D4EB] px-3 text-sm font-normal outline-none focus:border-[#6BA5D7]" />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button onClick={() => void save()} disabled={busy} className="flex items-center gap-2 rounded-xl bg-[#6BA5D7] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}Сохранить</button>
        {message && <span className="text-sm text-slate-600">{message}</span>}
      </div>
    </div>
  );
}
