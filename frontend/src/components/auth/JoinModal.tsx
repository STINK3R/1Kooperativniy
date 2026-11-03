import { useState } from 'react';
import { Clock, Loader2, MapPin, Send } from 'lucide-react';
import Modal from '../ui/Modal';
import AddressFields from '../ui/AddressFields';
import { useAuthStore, useNotificationStore } from '../../store';
import { joinCooperative } from '../../api/client';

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
  if (!applicant) return null;

  const waiting = !!applicant.address;

  const submit = async () => {
    setError('');
    if (!address || address.split(',').filter(Boolean).length < 3) { setError('Укажите город, улицу и дом'); return; }
    setBusy(true);
    const res = await joinCooperative({ address, phone: phone.trim(), telegram_username: telegram.trim(), referral_code: referral.trim() });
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
          {error && <div className="mt-3 text-[13px] text-red-500">{error}</div>}
          <button onClick={submit} disabled={busy} className="mt-5 w-full py-3 rounded-xl bg-primary text-white font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60">
            {busy ? <Loader2 size={18} className="animate-spin" /> : <><Send size={16} /> Отправить заявку</>}
          </button>
        </div>
      )}
    </Modal>
  );
}
