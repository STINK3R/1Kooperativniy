import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, FileText, Loader2, MapPin, Send, X } from 'lucide-react';
import Modal from '../ui/Modal';
import AddressFields from '../ui/AddressFields';
import { useAuthStore, useNotificationStore } from '../../store';
import { fetchCharter, joinCooperative, type Charter } from '../../api/client';

/**
 * Joining with a RefSale account. The account is already there (signed in
 * on RefSale); the cooperative asks what it always asked — the address, for
 * the local forum and the nearest pick-up — and the admin approves.
 */
export default function JoinModal() {
  const { applicant, joinOpen, closeJoin, setApplicant } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [telegram, setTelegram] = useState('');
  const [referral, setReferral] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Joining is joining under the charter: it has to be read and accepted
  const [charter, setCharter] = useState<Charter | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [charterOpen, setCharterOpen] = useState(false);
  useEffect(() => { if (joinOpen && !charter) fetchCharter().then(setCharter); }, [joinOpen, charter]);
  if (!applicant) return null;

  const waiting = !!applicant.address;

  const submit = async () => {
    setError('');
    if (!address || address.split(',').filter(Boolean).length < 3) { setError('Укажите город, улицу и дом'); return; }
    if (!accepted) { setError('Чтобы вступить, примите устав кооператива'); return; }
    setBusy(true);
    const res = await joinCooperative({ address, phone: phone.trim(), telegram_username: telegram.trim(), referral_code: referral.trim(), charter_accepted: true });
    setBusy(false);
    if (!res.user) { setError(res.error || 'Не удалось отправить заявку'); return; }
    setApplicant(res.user);
    show('Заявка отправлена — администратор рассмотрит её в ближайшее время');
  };

  return (
    <Modal open={joinOpen} onClose={closeJoin}>
      {waiting ? (
        <div className="text-center py-4">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto"><Clock size={26} /></div>
          <h2 className="text-[22px] font-extrabold text-text mt-4">Заявка на рассмотрении</h2>
          <p className="text-[14px] text-muted mt-2 leading-relaxed">
            {applicant.full_name}, ваша заявка в кооператив отправлена. Как только администратор её одобрит, здесь откроются заказы, форумы и игра.
          </p>
          <button onClick={closeJoin} className="mt-6 px-6 py-2.5 rounded-xl bg-primary text-white font-semibold cursor-pointer">Хорошо</button>
        </div>
      ) : (
        <div>
          <h2 className="text-[22px] font-extrabold text-text">Вступить в кооператив</h2>
          <p className="text-[14px] text-muted mt-2 leading-relaxed">
            Вы вошли аккаунтом RefSale как <b className="text-text">{applicant.full_name}</b>. Осталось указать адрес — по нему подберём ближайший пункт и форум соседей. Заявку одобряет администратор.
          </p>
          <div className="mt-5 space-y-3">
            <div>
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-muted mb-1.5"><MapPin size={13} /> Адрес</div>
              <AddressFields value={address} onChange={(v) => { setAddress(v); setError(''); }} />
            </div>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" placeholder="Телефон (по желанию)" className="w-full px-4 py-3 rounded-xl border border-border text-[14px] bg-white focus:outline-none focus:border-primary" />
            <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="Telegram (по желанию)" className="w-full px-4 py-3 rounded-xl border border-border text-[14px] bg-white focus:outline-none focus:border-primary" />
            <input value={referral} onChange={(e) => setReferral(e.target.value.toUpperCase())} placeholder="Код пригласившего (если есть)" className="w-full px-4 py-3 rounded-xl border border-border text-[14px] bg-white focus:outline-none focus:border-primary uppercase" />
          </div>
          <label className="mt-4 flex items-start gap-2.5 rounded-xl border border-border bg-[#F5F8FD] p-3 cursor-pointer">
            <input type="checkbox" checked={accepted} onChange={(e) => { setAccepted(e.target.checked); setError(''); }} className="mt-0.5 w-4 h-4 accent-[#6BA5D7] shrink-0" />
            <span className="text-[13px] leading-snug text-text">
              Я ознакомился(-лась) и принимаю{' '}
              <button type="button" onClick={(e) => { e.preventDefault(); setCharterOpen(true); }} className="font-semibold text-primary underline underline-offset-2 cursor-pointer">устав кооператива</button>
            </span>
          </label>
          {error && <div className="mt-3 text-[13px] text-red-500">{error}</div>}
          <button onClick={submit} disabled={busy || !accepted} className="mt-5 w-full py-3 rounded-xl bg-primary text-white font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
            {busy ? <Loader2 size={18} className="animate-spin" /> : <><Send size={16} /> Отправить заявку</>}
          </button>
        </div>
      )}
      {/* Over the form, outside its animated box (a transform would trap a fixed layer) */}
      {charterOpen && createPortal(
        <div className="fixed inset-0 z-[4000] bg-slate-900/50 flex items-end sm:items-center justify-center sm:p-6" onClick={() => setCharterOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label="Устав кооператива" onClick={(e) => e.stopPropagation()} className="w-full max-w-2xl max-h-[88dvh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col">
            <header className="flex items-center gap-3 px-6 py-4 border-b border-border">
              <FileText size={18} className="text-primary" />
              <h3 className="text-[17px] font-extrabold flex-1">Устав кооператива</h3>
              <button onClick={() => setCharterOpen(false)} className="w-9 h-9 rounded-full grid place-items-center hover:bg-[#EDF3FA] cursor-pointer" aria-label="Закрыть"><X size={18} /></button>
            </header>
            <div className="flex-1 overflow-y-auto px-6 py-5 text-[14px] leading-relaxed whitespace-pre-line text-text">
              {charter ? charter.text : <Loader2 className="animate-spin mx-auto" />}
              {charter?.url && <a href={charter.url} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 font-semibold text-primary underline">Открыть полный текст устава</a>}
            </div>
            <footer className="px-6 py-4 border-t border-border flex gap-2 justify-end">
              <button onClick={() => setCharterOpen(false)} className="px-4 py-2.5 rounded-xl border border-border font-semibold cursor-pointer">Закрыть</button>
              <button onClick={() => { setAccepted(true); setError(''); setCharterOpen(false); }} className="px-4 py-2.5 rounded-xl bg-primary text-white font-bold cursor-pointer">Принимаю устав</button>
            </footer>
          </div>
        </div>,
        document.body,
      )}
    </Modal>
  );
}
