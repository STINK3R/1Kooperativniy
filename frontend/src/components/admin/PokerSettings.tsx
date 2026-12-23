import { useState } from 'react';
import type { AdminApi, Row } from './types';
import { useDialogs } from './dialogsContext';
import PokerField from './PokerFields';
import { Alert, Loading } from './ui';
import { btnLine, btnMain, card } from './uiStyles';
import { useLoad } from './useLoad';

export default function PokerSettings({ api }: { api: AdminApi }) {
  const { data, error, reload } = useLoad<Row>(api, '/api/admin/poker/settings');
  if (!data) return error ? <Alert>{error}</Alert> : <Loading />;
  return <div className="grid items-start gap-4 xl:grid-cols-2">{data.groups.filter((g: Row) => g.key !== 'season').map((g: Row) => <SettingsGroup key={g.key} api={api} group={g} onSaved={reload} />)}</div>;
}

export function SettingsGroup({ api, group, onSaved }: { api: AdminApi; group: Row; onSaved: () => Promise<void> }) {
  const { confirm, toast } = useDialogs();
  const [edits, setEdits] = useState<Row>({});
  const [busy, setBusy] = useState(false);
  const value = (f: Row) => (f.key in edits ? edits[f.key] : f.value);
  const dirty = group.fields.some((f: Row) => f.key in edits && String(edits[f.key]) !== String(f.value));
  const save = async () => {
    if (edits.maintenance_mode === true && !await confirm({ title: 'Закрыть игру?', text: 'Никто не сможет играть, пока вы не выключите обслуживание. Идущие партии прервутся, а время на ход продолжит идти, поэтому лучше закрывать, когда столы пусты.', ok: 'Закрыть игру', danger: true })) return;
    setBusy(true);
    try {
      const values = Object.fromEntries(group.fields.map((f: Row) => [f.key, value(f)]));
      const r = await api('/api/admin/poker/club/action', { method: 'POST', body: JSON.stringify({ action: 'settings_save', group: group.key, values }) });
      await onSaved(); setEdits({}); toast(r.message || 'Сохранено.');
    } catch (e) { toast((e as Error).message, 'bad'); }
    finally { setBusy(false); }
  };
  return <section className={`${card} p-5`}><h2 className="font-extrabold">{group.title}</h2>{group.hint && <p className="mt-0.5 text-sm leading-snug text-slate-500">{group.hint}</p>}
    <div className="mt-4 grid gap-4 sm:grid-cols-2">{group.fields.map((f: Row) => <PokerField key={f.key} field={f} value={value(f)} onChange={(v) => setEdits((e) => ({ ...e, [f.key]: v }))} />)}</div>
    {dirty && <div className="mt-4 flex justify-end gap-2"><button className={btnLine} disabled={busy} onClick={() => setEdits({})}>Вернуть</button><button className={btnMain} disabled={busy} onClick={() => void save()}>Сохранить</button></div>}
  </section>;
}
