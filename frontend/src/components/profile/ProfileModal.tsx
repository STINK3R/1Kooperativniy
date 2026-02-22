import { useState, useEffect } from 'react';
import { Save, Loader2, Clock, Package } from 'lucide-react';
import Modal from '../ui/Modal';
import { useAuthStore, useNotificationStore } from '../../store';
import { updateUser, fetchUserOrders, cancelOrder } from '../../api/client';
import { getInitials, formatPrice, formatDate } from '../../utils/format';
import type { Order } from '../../types';

export default function ProfileModal() {
  const { user, profileModalOpen, closeProfile, setUser } = useAuthStore();
  const show = useNotificationStore((s) => s.show);

  const [surname, setSurname] = useState('');
  const [fname, setFname] = useState('');
  const [patronymic, setPatronymic] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [telegram, setTelegram] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newPass2, setNewPass2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [tab, setTab] = useState<'profile' | 'orders'>('profile');

  useEffect(() => {
    if (profileModalOpen && user) {
      const parts = (user.full_name || '').split(' ');
      setSurname(parts[0] || '');
      setFname(parts[1] || '');
      setPatronymic(parts[2] || '');
      setPhone(user.phone || '');
      setEmail(user.email || '');
      setAddress(user.address || '');
      setTelegram(user.telegram_username || '');
      setNewPass('');
      setNewPass2('');
      setError('');
      setSuccess('');
      // Load orders
      if (user.id) {
        fetchUserOrders(user.id).then(setOrders);
      }
    }
  }, [profileModalOpen, user]);

  const handleSave = async () => {
    if (!user) return;
    if (!surname || !fname || !phone || !address) {
      setError('Фамилия, имя, телефон и адрес обязательны');
      return;
    }
    if (newPass && newPass.length < 6) { setError('Пароль минимум 6 символов'); return; }
    if (newPass && newPass !== newPass2) { setError('Пароли не совпадают'); return; }

    setError('');
    setLoading(true);
    const fullName = [surname, fname, patronymic].filter(Boolean).join(' ');
    const updates: Record<string, string> = { full_name: fullName, phone, address, telegram_username: telegram };
    if (email) updates.email = email;
    if (newPass) updates.password = newPass;

    const result = await updateUser(user.id, updates);
    setLoading(false);

    if (result.error) { setError(result.error); return; }
    if (result.user) {
      setUser({ ...user, ...result.user });
      setSuccess('Профиль успешно обновлён!');
      setTimeout(() => setSuccess(''), 3000);
    }
  };

  const handleCancelOrder = async (orderId: number) => {
    if (!confirm('Отменить заказ?')) return;
    const result = await cancelOrder(orderId);
    if (result.error) { show(result.error, 'error'); return; }
    show('Заказ отменён', 'success');
    if (user?.id) fetchUserOrders(user.id).then(setOrders);
  };

  const STATUS_MAP: Record<string, string> = {
    new: '🆕 Новый',
    processing: '⏳ В обработке',
    collecting: '📦 Сбор',
    done: '✅ Выполнен',
    cancelled: '❌ Отменён',
  };

  if (!user) return null;

  return (
    <Modal open={profileModalOpen} onClose={closeProfile} maxWidth="max-w-lg">
      {/* Profile Header */}
      <div className="flex items-center gap-4 mb-6 pb-5 border-b border-border">
        <div className="w-[60px] h-[60px] bg-gradient-to-br from-primary to-primary-light rounded-full flex items-center justify-center text-white text-[22px] font-bold shrink-0">
          {getInitials(user.full_name)}
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-text mb-0.5">{user.full_name || 'Профиль'}</h2>
          <p className="text-[13px] text-muted">Управление аккаунтом</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-0 border-b-2 border-border mb-5">
        <button
          onClick={() => setTab('profile')}
          className={`px-5 py-2.5 bg-transparent border-none text-sm font-semibold cursor-pointer border-b-2 -mb-[2px] transition-all ${
            tab === 'profile' ? 'text-primary border-primary' : 'text-muted border-transparent'
          }`}
        >
          Профиль
        </button>
        <button
          onClick={() => setTab('orders')}
          className={`px-5 py-2.5 bg-transparent border-none text-sm font-semibold cursor-pointer border-b-2 -mb-[2px] transition-all ${
            tab === 'orders' ? 'text-primary border-primary' : 'text-muted border-transparent'
          }`}
        >
          Мои заказы ({orders.length})
        </button>
      </div>

      {error && <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-4">{error}</div>}
      {success && <div className="text-[13px] text-primary bg-primary/10 px-3.5 py-2.5 rounded-lg mb-4">{success}</div>}

      {tab === 'profile' ? (
        <>
          <div className="grid grid-cols-2 gap-3 mb-4 max-sm:grid-cols-1">
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Фамилия *</label>
              <input value={surname} onChange={e => setSurname(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Имя *</label>
              <input value={fname} onChange={e => setFname(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Отчество</label>
            <input value={patronymic} onChange={e => setPatronymic(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Телефон *</label>
            <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Адрес доставки *</label>
            <input value={address} onChange={e => setAddress(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Telegram username</label>
            <input value={telegram} onChange={e => setTelegram(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          <div className="grid grid-cols-2 gap-3 mb-4 max-sm:grid-cols-1">
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Новый пароль</label>
              <input type="password" value={newPass} onChange={e => setNewPass(e.target.value)} placeholder="Оставьте пустым" className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Повторите пароль</label>
              <input type="password" value={newPass2} onChange={e => setNewPass2(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
            </div>
          </div>

          <button
            onClick={handleSave}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
            {loading ? 'Сохраняем...' : 'Сохранить изменения'}
          </button>
        </>
      ) : (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="text-center py-8 text-muted">
              <Package size={40} className="mx-auto mb-3 opacity-30" />
              <p className="text-sm">У вас пока нет заказов</p>
            </div>
          ) : (
            orders.map(order => {
              let items: { name: string; qty: number; price: number }[] = [];
              try { items = JSON.parse(order.items || '[]'); } catch { /* ignore */ }
              const canCancel = order.status === 'new' || order.status === 'collecting';

              return (
                <div key={order.id} className="border border-border rounded-xl p-4 bg-bg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-text">Заказ #{order.id}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white border border-border">
                        {STATUS_MAP[order.status] || order.status}
                      </span>
                    </div>
                    <span className="text-xs text-muted flex items-center gap-1">
                      <Clock size={12} /> {formatDate(order.created_at)}
                    </span>
                  </div>
                  <div className="text-xs text-muted space-y-0.5 mb-2">
                    {items.map((item, i) => (
                      <div key={i}>{item.name} × {item.qty} — {formatPrice(item.price * item.qty)}</div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-primary">{formatPrice(order.total)}</span>
                    {canCancel && (
                      <button
                        onClick={() => handleCancelOrder(order.id)}
                        className="text-xs text-danger bg-red-50 px-3 py-1.5 rounded-lg border border-danger/20 hover:bg-red-100 transition-all cursor-pointer"
                      >
                        Отменить
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </Modal>
  );
}
