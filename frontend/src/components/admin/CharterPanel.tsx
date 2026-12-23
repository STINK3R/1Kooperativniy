import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import { Alert, Field, Loading } from './ui';
import { area, btnMain, card, input } from './uiStyles';
import { useLoad } from './useLoad';

/**
 * Устав кооператива: текст, который принимает заявитель, ссылка на полный
 * документ и версия. Согласие каждого участника хранится с её номером.
 */
export default function CharterPanel({ api }: { api: AdminApi }) {
  const { data, error, reload } = useLoad<Row>(api, '/api/charter');
  if (!data) return error ? <Alert>{error}</Alert> : <Loading />;
  const start = { text: String(data.text || ''), url: String(data.url || ''), version: String(data.version || '1') };
  return <CharterForm key={JSON.stringify(start)} api={api} start={start} onSaved={reload} />;
}

function CharterForm({ api, start, onSaved }: { api: AdminApi; start: { text: string; url: string; version: string }; onSaved: () => Promise<void> }) {
  const { confirm, toast } = useDialogs();
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const dirty = form.text !== start.text || form.url !== start.url || form.version !== start.version;
  const save = async () => {
    if (form.text !== start.text && form.version.trim() === start.version
      && !await confirm({ title: 'Версия осталась прежней', text: 'Текст изменился, а номер версии нет. Тогда не будет видно, кто принял старый текст, а кто новый. Сохранить так?', ok: 'Сохранить так' })) return;
    setBusy(true);
    try {
      await api('/api/admin/settings', { method: 'PATCH', body: JSON.stringify({ coop_charter_text: form.text, coop_charter_url: form.url.trim(), coop_charter_version: form.version.trim() || '1' }) });
      toast('Устав сохранён'); await onSaved();
    } catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };
  return <form className={`${card} space-y-5 p-4 sm:p-5`} onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <Alert tone="info">Этот текст видит каждый, кто подаёт заявку в кооператив. Без отметки «Принимаю устав» заявка не отправляется. Изменили устав — поднимите версию: в карточке участника видно, какую он принял.</Alert>
    <Field label="Текст устава"><textarea value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} rows={16} className={area} /></Field>
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
      <Field label="Ссылка на полный документ" hint="Необязательно. Например, PDF в облаке"><input type="url" inputMode="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://" className={input} /></Field>
      <Field label="Версия"><input value={form.version} maxLength={40} onChange={(e) => setForm({ ...form, version: e.target.value })} className={input} /></Field></div>
    <button disabled={busy || !dirty} className={`${btnMain} w-full sm:w-auto`}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Сохранить</button>
  </form>;
}
