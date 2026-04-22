import { useState, useEffect } from 'react';
import { Save, Loader2, Clock, Package, Phone, Gift, Copy, Check, Users } from 'lucide-react';
import Modal from '../ui/Modal';
import AddressFields from '../ui/AddressFields';
import { formatPhoneDisplay, handlePhoneChange, getPhoneDigits } from '../../utils/phone';
import { useAuthStore, useNotificationStore } from '../../store';
import { updateUser, fetchUserOrders, cancelOrder, generateReferralCode, fetchReferralStats } from '../../api/client';
import type { ReferralStats } from '../../api/client';
import { getInitials, formatPrice, formatDate } from '../../utils/format';
import type { Order, User } from '../../types';

export default function ProfileModal() {
  const { user, profileModalOpen, closeProfile, setUser } = useAuthStore();
  if (!profileModalOpen || !user) return null;

  return (
    <ProfileModalContent
      user={user}
      onClose={closeProfile}
      setUser={setUser}
    />
  );
}

interface ProfileModalContentProps {
  user: User;
  onClose: () => void;
  setUser: (user: User | null) => void;
}

function ProfileModalContent({ user, onClose, setUser }: ProfileModalContentProps) {
  const show = useNotificationStore((s) => s.show);

  const initialParts = (user.full_name || '').split(' ');

  const [surname, setSurname] = useState(initialParts[0] || '');
  const [fname, setFname] = useState(initialParts[1] || '');
  const [patronymic, setPatronymic] = useState(initialParts[2] || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [email, setEmail] = useState(user.email || '');
  const [address, setAddress] = useState(user.address || '');
  const [editingAddress, setEditingAddress] = useState(false);
  const [telegram, setTelegram] = useState(user.telegram_username || '');
  const [aboutMe, setAboutMe] = useState(user.about_me || '');
  const [newPass, setNewPass] = useState('');
  const [newPass2, setNewPass2] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [tab, setTab] = useState<'profile' | 'orders' | 'referral'>('profile');

  // Referral state
  const [referralStats, setReferralStats] = useState<ReferralStats | null>(null);
  const [referralLoading, setReferralLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (user.id) {
      fetchUserOrders(user.id).then((data) => {
        if (!cancelled) setOrders(data);
      });
      fetchReferralStats(user.id).then((data) => {
        if (!cancelled) setReferralStats(data);
      });
    }
    return () => { cancelled = true; };
  }, [user.id]);

  const handleGenerateReferralCode = async () => {
    setReferralLoading(true);
    const result = await generateReferralCode(user.id);
    setReferralLoading(false);
    if (result.referral_code) {
      setReferralStats(prev => prev ? { ...prev, referral_code: result.referral_code! } : { referral_code: result.referral_code!, referral_count: 0, purchased_count: 0, milestone: 5, invited_users: [], rewards: [] });
      show('Реферальный код создан!', 'success');
    }
  };

  const handleCopyReferralCode = () => {
    if (referralStats?.referral_code) {
      navigator.clipboard.writeText(referralStats.referral_code);
      setCopied(true);
      show('Код скопирован!', 'success');
      setTimeout(() => setCopied(false), 2000);
    }
  };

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
    if (user.is_vip) updates.about_me = aboutMe;

    const result = await updateUser(user.id, updates);
    setLoading(false);

    if (result.error) { setError(result.error); return; }
    if (result.user) {
      setUser({ ...user, ...result.user });
      show('Профиль успешно обновлён!', 'success');
      onClose();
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
    ready: '📬 Готов к выдаче',
    done: '✅ Выполнен',
    cancelled: '❌ Отменён',
  };

  return (
    <Modal open={true} onClose={onClose} maxWidth="max-w-lg">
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
          Заказы ({orders.length})
        </button>
        <button
          data-tab-referral
          onClick={() => setTab('referral')}
          className={`flex items-center gap-1.5 px-5 py-2.5 bg-transparent border-none text-sm font-semibold cursor-pointer border-b-2 -mb-[2px] transition-all ${
            tab === 'referral' ? 'text-primary border-primary' : 'text-muted border-transparent'
          }`}
        >
          <Gift size={13} /> Рефералы
        </button>
      </div>

      {error && <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-4">{error}</div>}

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
            <div className="relative">
              <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <div className="absolute left-9 top-0 bottom-0 flex items-center text-sm text-text pointer-events-none select-none font-[inherit]">+7</div>
              <input type="tel" value={formatPhoneDisplay(getPhoneDigits(phone))} onChange={e => handlePhoneChange(e.target.value, setPhone)} placeholder=" (999) 000-00-00" className="w-full pl-14 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Email</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Адрес доставки *</label>
            {editingAddress ? (
              <>
                <AddressFields value={address} onChange={setAddress} />
                <div className="flex items-center gap-2 mt-2">
                  <p className="text-[11px] text-amber-600 flex-1">При смене адреса вы будете подключены к локальному форуму по новому адресу</p>
                  <button type="button" onClick={() => { setEditingAddress(false); setAddress(user.address || ''); }} className="text-[12px] text-muted hover:text-text bg-transparent border-none cursor-pointer underline shrink-0">Отмена</button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3">
                <div className="flex-1 px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-gray-50 truncate">{address || 'Не указан'}</div>
                <button type="button" onClick={() => { setAddress(''); setEditingAddress(true); }} className="px-3.5 py-2.5 bg-primary/10 text-primary border-[1.5px] border-primary/20 rounded-lg text-[13px] font-semibold cursor-pointer hover:bg-primary/15 transition-all whitespace-nowrap shrink-0">
                  Сменить адрес
                </button>
              </div>
            )}
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Telegram username</label>
            <input value={telegram} onChange={e => setTelegram(e.target.value)} className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit]" />
          </div>
          {user.is_vip && (
            <div className="mb-4 p-3 rounded-lg border border-amber-200 bg-amber-50/40">
              <label className="block text-[13px] font-semibold text-amber-800 mb-1.5">
                👑 О себе — заметка для администратора
              </label>
              <textarea
                value={aboutMe}
                onChange={e => setAboutMe(e.target.value)}
                placeholder="Напишите коротко о себе: кто вы, чем занимаетесь, чем можете быть полезны для нашего кооператива..."
                className="w-full px-3.5 py-2.5 border-[1.5px] border-amber-200 rounded-lg text-sm text-text bg-white resize-y min-h-[80px] focus:outline-none focus:border-amber-500 transition-all font-[inherit]"
              />
              <p className="text-[11px] text-amber-700 mt-1.5">Эту заметку видит только администратор. Она не отображается другим участникам.</p>
            </div>
          )}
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
      ) : tab === 'orders' ? (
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
      ) : tab === 'referral' ? (
        <div>
          {/* Referral Code Section */}
          <div className="bg-gradient-to-br from-primary/5 to-primary/10 border border-primary/20 rounded-2xl p-5 mb-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 bg-gradient-to-br from-primary to-primary-light rounded-xl flex items-center justify-center text-white shrink-0">
                <Gift size={18} />
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-text">Приглашайте друзей</h3>
                <p className="text-[12px] text-muted">Пригласите {referralStats?.milestone || 5} друзей, которые сделают покупку — получите промокод на 200 ₽</p>
              </div>
            </div>
            {referralStats?.referral_code ? (
              <div className="flex items-center gap-2">
                <div className="flex-1 px-4 py-3 bg-white border-[1.5px] border-primary/30 rounded-lg text-center font-mono text-lg font-bold text-primary tracking-wider select-all">
                  {referralStats.referral_code}
                </div>
                <button
                  onClick={handleCopyReferralCode}
                  className="px-4 py-3 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg font-bold border-none cursor-pointer hover:opacity-90 transition-all flex items-center gap-1.5 shrink-0"
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  <span className="max-sm:hidden">{copied ? 'Скопировано' : 'Копировать'}</span>
                </button>
              </div>
            ) : (
              <button
                onClick={handleGenerateReferralCode}
                disabled={referralLoading}
                className="w-full py-3 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-sm font-bold border-none cursor-pointer hover:opacity-90 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {referralLoading ? <Loader2 size={16} className="animate-spin" /> : <Gift size={16} />}
                Создать реферальный код
              </button>
            )}
          </div>

          {/* Progress bar toward milestone */}
          {(() => {
            const purchased = referralStats?.purchased_count || 0;
            const milestone = referralStats?.milestone || 5;
            const pct = Math.min(100, Math.round((purchased / milestone) * 100));
            const reached = purchased >= milestone;
            return (
              <div className="mb-5">
                <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                  <span className="text-text">Прогресс до награды</span>
                  <span className={reached ? 'text-green-600' : 'text-primary'}>{purchased}/{milestone} купивших</span>
                </div>
                <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
                  <div className={`h-full rounded-full transition-all duration-500 ${reached ? 'bg-gradient-to-r from-green-400 to-green-600' : 'bg-gradient-to-r from-primary to-primary-light'}`} style={{ width: `${pct}%` }} />
                </div>
                {reached && referralStats?.rewards && referralStats.rewards.length > 0 && (
                  <div className="mt-2 text-xs font-bold text-green-600 flex items-center gap-1.5">
                    <Check size={13} /> Награда получена! Используйте промокод при заказе.
                  </div>
                )}
              </div>
            );
          })()}

          {/* Stats */}
          <div className="grid grid-cols-2 gap-3 mb-5">
            <div className="bg-bg border border-border rounded-xl p-4 text-center">
              <Users size={20} className="mx-auto mb-2 text-primary opacity-60" />
              <div className="text-2xl font-extrabold text-text">{referralStats?.referral_count || 0}</div>
              <div className="text-xs text-muted mt-1">Приглашённых</div>
            </div>
            <div className="bg-bg border border-border rounded-xl p-4 text-center">
              <Package size={20} className="mx-auto mb-2 text-green-600 opacity-60" />
              <div className="text-2xl font-extrabold text-text">{referralStats?.purchased_count || 0}</div>
              <div className="text-xs text-muted mt-1">Купивших</div>
            </div>
          </div>

          {/* Rewards / Promo codes */}
          {referralStats?.rewards && referralStats.rewards.length > 0 && (
            <div className="mb-5">
              <h4 className="text-sm font-bold text-text mb-3">Ваш промокод-награда</h4>
              <div className="space-y-2">
                {referralStats.rewards.map(reward => (
                  <div key={reward.id} className="flex items-center justify-between bg-green-50 border border-green-200 rounded-lg px-4 py-3">
                    <div>
                      <div className="text-sm font-bold text-green-700 font-mono tracking-wider">{reward.promo_code || '—'}</div>
                      <div className="text-[11px] text-green-600">Введите при оформлении заказа</div>
                    </div>
                    <div className="text-sm font-extrabold text-green-700">{formatPrice(reward.reward_amount)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Invited users list */}
          {referralStats?.invited_users && referralStats.invited_users.length > 0 && (
            <div className="mb-5">
              <h4 className="text-sm font-bold text-text mb-3">Приглашённые друзья</h4>
              <div className="space-y-2">
                {referralStats.invited_users.map(u => (
                  <div key={u.id} className="flex items-center justify-between bg-bg border border-border rounded-lg px-4 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 bg-gray-200 rounded-full flex items-center justify-center text-[11px] font-bold text-muted shrink-0">
                        {(u.full_name || '?').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-text truncate">{u.full_name}</div>
                        <div className="text-[10px] text-muted">{formatDate(u.created_at)}</div>
                      </div>
                    </div>
                    {u.has_purchased ? (
                      <span className="text-[11px] font-bold text-green-600 bg-green-50 px-2.5 py-1 rounded-full border border-green-200 flex items-center gap-1 shrink-0">
                        <Check size={11} /> Купил
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-muted bg-gray-100 px-2.5 py-1 rounded-full shrink-0">
                        Ожидание
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* How it works */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <h4 className="text-sm font-bold text-amber-800 mb-2">Как это работает?</h4>
            <ol className="text-xs text-amber-700 space-y-1.5 list-decimal list-inside">
              <li>Создайте реферальный код и поделитесь с друзьями</li>
              <li>Друг вводит код при регистрации на сайте</li>
              <li>Когда {referralStats?.milestone || 5} приглашённых друзей сделают покупку — вы получите промокод на 200 ₽</li>
              <li>Промокод можно ввести при оформлении заказа</li>
            </ol>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
