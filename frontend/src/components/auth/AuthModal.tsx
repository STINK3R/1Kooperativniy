import { useState } from 'react';
import { LogIn, UserPlus, Loader2, Mail, Phone, Lock, User, AtSign, Eye, EyeOff, Clock, CheckCircle2 } from 'lucide-react';
import Modal from '../ui/Modal';
import AddressFields from '../ui/AddressFields';
import { useAuthStore, useNotificationStore, useAppStore, useMusicStore } from '../../store';
import { registerUser, loginUser } from '../../api/client';

export default function AuthModal() {
  const { authModalOpen, authTab, setAuthTab, closeAuth, setUser, openForgotPassword } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  const musicTracks = useAppStore((s) => s.musicTracks);
  const musicPlaying = useMusicStore((s) => s.playing);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Login form
  const [loginPhone, setLoginPhone] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form
  const [regSurname, setRegSurname] = useState('');
  const [regName, setRegName] = useState('');
  const [regPatronymic, setRegPatronymic] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regTelegram, setRegTelegram] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regCharter, setRegCharter] = useState(false);

  const handleLogin = async () => {
    if (!loginPhone || !loginPassword) { setError('Заполните все поля'); return; }
    setError('');
    setLoading(true);
    const result = await loginUser(loginPhone, loginPassword);
    setLoading(false);
    if (result.error) { setError(result.error); return; }
    if (result.user) {
      onAuthSuccess(result.user);
    }
  };

  const [regPending, setRegPending] = useState(false);
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);

  const handleRegister = async () => {
    const fullName = [regSurname, regName, regPatronymic].filter(Boolean).join(' ');
    const tg = regTelegram.startsWith('@') ? regTelegram.slice(1) : regTelegram;
    if (!regSurname || !regName || !regPhone || !regAddress || !regPassword) {
      setError('Заполните все обязательные поля'); return;
    }
    if (!regEmail) { setError('Укажите email для уведомлений'); return; }
    if (regPassword.length < 6) { setError('Пароль минимум 6 символов'); return; }
    if (!regCharter) { setError('Необходимо ознакомиться с уставом'); return; }
    setError('');
    setLoading(true);
    const result = await registerUser(fullName, regPhone, regEmail, regAddress, regPassword, tg);
    setLoading(false);
    if (result.error) { setError(result.error); return; }
    if (result.user) {
      setRegPending(true);
    }
  };

  const onAuthSuccess = (user: NonNullable<Awaited<ReturnType<typeof loginUser>>['user']>) => {
    setUser(user);
    closeAuth();
    const firstName = user.full_name?.split(' ')[1] || user.full_name?.split(' ')[0] || '';
    show(`Добро пожаловать, ${firstName}!`, 'success');
    if (musicTracks.length > 0 && !musicPlaying) {
      // Could show music consent here
    }
    // Reset form
    setLoginPhone(''); setLoginPassword('');
    setRegSurname(''); setRegName(''); setRegPatronymic('');
    setRegPhone(''); setRegEmail(''); setRegAddress('');
    setRegTelegram(''); setRegPassword(''); setRegCharter(false);
    setError(''); setSuccess('');
  };

  return (
    <Modal open={authModalOpen} onClose={() => { closeAuth(); setRegPending(false); }}>
      {/* Registration pending screen */}
      {regPending ? (
        <div className="text-center py-6">
          <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <Clock size={32} className="text-amber-500" />
          </div>
          <h3 className="text-xl font-extrabold text-text mb-2">Заявка отправлена!</h3>
          <p className="text-sm text-muted leading-relaxed mb-4 max-w-[320px] mx-auto">
            Ваша заявка на вступление в кооператив отправлена. Администратор рассмотрит её и одобрит ваш аккаунт.
          </p>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-5">
            <div className="flex items-center gap-2 text-amber-700 text-sm font-semibold mb-1">
              <Mail size={15} />
              Уведомление придёт на email
            </div>
            <p className="text-xs text-amber-600">После одобрения вы получите письмо и сможете войти</p>
          </div>
          <button
            onClick={() => { closeAuth(); setRegPending(false); }}
            className="w-full py-3 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all"
          >
            Понятно
          </button>
        </div>
      ) : (
      <>
      {/* Tabs */}
      <div className="flex gap-0 border-b-2 border-border mb-0">
        <button
          onClick={() => { setAuthTab('login'); setError(''); }}
          className={`flex-1 flex items-center justify-center gap-1.5 px-5 py-3 bg-transparent border-none text-sm font-semibold cursor-pointer border-b-2 -mb-[2px] transition-all ${
            authTab === 'login' ? 'text-primary border-primary' : 'text-muted border-transparent'
          }`}
        >
          <LogIn size={15} /> Вход
        </button>
        <button
          onClick={() => { setAuthTab('register'); setError(''); }}
          className={`flex-1 flex items-center justify-center gap-1.5 px-5 py-3 bg-transparent border-none text-sm font-semibold cursor-pointer border-b-2 -mb-[2px] transition-all ${
            authTab === 'register' ? 'text-primary border-primary' : 'text-muted border-transparent'
          }`}
        >
          <UserPlus size={15} /> Регистрация
        </button>
      </div>

      {success && (
        <div className="text-[13px] text-primary bg-primary/10 px-3.5 py-2.5 rounded-lg mt-4 mb-2">{success}</div>
      )}

      {authTab === 'login' ? (
        <div className="pt-5">
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Телефон</label>
            <div className="relative">
              <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <div className="absolute left-9 top-0 bottom-0 flex items-center text-sm text-text pointer-events-none select-none font-[inherit]">+7</div>
              <input
                type="tel"
                value={loginPhone.startsWith('+7') ? loginPhone.slice(2) : loginPhone}
                onChange={e => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                  setLoginPhone(`+7${val}`);
                }}
                placeholder=" (999) 000-00-00"
                className="w-full pl-14 pr-3 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]"
                onKeyDown={e => { if (e.key === 'Enter') handleLogin(); }}
              />
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Пароль</label>
            <div className="relative">
              <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                type={showLoginPw ? 'text' : 'password'}
                value={loginPassword}
                onChange={e => setLoginPassword(e.target.value)}
                placeholder="Ваш пароль"
                className="w-full pl-9 pr-10 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]"
                onKeyDown={e => { if (e.key === 'Enter') handleLogin(); }}
              />
              <button type="button" onClick={() => setShowLoginPw(!showLoginPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-text transition-colors cursor-pointer bg-transparent border-none p-0">
                {showLoginPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>
          {error && (
            <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-3">{error}</div>
          )}
          <button
            onClick={handleLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(46,125,50,0.25)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <LogIn size={18} />}
            {loading ? 'Входим...' : 'Войти'}
          </button>
          <div className="text-center mt-4">
            <button onClick={openForgotPassword} className="text-sm text-primary font-semibold bg-transparent border-none cursor-pointer hover:underline">
              Забыли пароль?
            </button>
          </div>
          <div className="text-center mt-4 text-[13px] text-muted">
            Нет аккаунта?{' '}
            <button onClick={() => setAuthTab('register')} className="text-primary font-semibold bg-transparent border-none cursor-pointer hover:underline">
              Зарегистрироваться
            </button>
          </div>
        </div>
      ) : (
        <div className="pt-5">
          

          <div className="grid grid-cols-2 gap-3 mb-4 max-sm:grid-cols-1">
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Фамилия *</label>
              <div className="relative">
                <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input value={regSurname} onChange={e => setRegSurname(e.target.value)} placeholder="Иванов" className="w-full pl-9 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]" />
              </div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Имя *</label>
              <div className="relative">
                <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input value={regName} onChange={e => setRegName(e.target.value)} placeholder="Иван" className="w-full pl-9 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]" />
              </div>
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Отчество</label>
            <input value={regPatronymic} onChange={e => setRegPatronymic(e.target.value)} placeholder="Иванович" className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]" />
          </div>
          <div className="grid grid-cols-2 gap-3 mb-4 max-sm:grid-cols-1">
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Телефон *</label>
              <div className="relative">
                <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <div className="absolute left-9 top-0 bottom-0 flex items-center text-sm text-text pointer-events-none select-none font-[inherit]">+7</div>
                <input
                  type="tel"
                  value={regPhone.startsWith('+7') ? regPhone.slice(2) : regPhone}
                  onChange={e => {
                    const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setRegPhone(`+7${val}`);
                  }}
                  placeholder=" (999) 000-00-00"
                  className="w-full pl-14 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[13px] font-semibold text-text mb-1.5">Email *</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input type="email" value={regEmail} onChange={e => setRegEmail(e.target.value)} placeholder="email@example.com" className="w-full pl-9 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]" />
              </div>
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Адрес доставки *</label>
            <AddressFields value={regAddress} onChange={setRegAddress} />
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Telegram <span className="text-muted font-normal">(необязательно)</span></label>
            <div className="relative">
              <AtSign size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input value={regTelegram} onChange={e => setRegTelegram(e.target.value)} placeholder="username" className="w-full pl-9 pr-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]" />
            </div>
          </div>
          <div className="mb-4">
            <label className="block text-[13px] font-semibold text-text mb-1.5">Пароль * <span className="text-muted font-normal">(мин. 6 символов)</span></label>
            <div className="relative">
              <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input type={showRegPw ? 'text' : 'password'} value={regPassword} onChange={e => setRegPassword(e.target.value)} placeholder="••••••" className="w-full pl-9 pr-10 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(46,125,50,0.1)] transition-all font-[inherit]" />
              <button type="button" onClick={() => setShowRegPw(!showRegPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-text transition-colors cursor-pointer bg-transparent border-none p-0">
                {showRegPw ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

{/* Info banner */}
          <div className="bg-primary/5 border border-primary/15 rounded-xl p-3 mb-4 flex items-start gap-2.5">
            <CheckCircle2 size={16} className="text-primary shrink-0 mt-0.5" />
            <p className="text-[12px] text-muted leading-relaxed">
              После регистрации ваша заявка будет рассмотрена администратором. Уведомление об одобрении придёт на email.
            </p>
          </div>

          {/* Charter */}
          <div className="border-[1.5px] border-border rounded-[10px] max-h-[130px] overflow-y-auto p-3 mb-3 bg-[#FAFAFA] text-xs leading-relaxed text-muted">
            <p><strong className="text-text">Устав кооператива «1Кооперативный»</strong></p>
            <p className="mt-1">1. Кооператив создан для совместных закупок качественных продуктов.</p>
            <p>2. Участники обязуются соблюдать правила кооператива.</p>
            <p>3. Администрация одобряет новых участников.</p>
            <p>4. Заказы оформляются через сайт или бот.</p>
            <p>5. Минимальные требования для заморозки: 1 коробка (10-15 штук).</p>
            <p>6. Для фруктов/овощей: минимум 20 штук на адрес за период.</p>
          </div>
          <div
            onClick={() => setRegCharter(!regCharter)}
            className="flex items-start gap-2.5 mb-4 text-[13px] text-text cursor-pointer select-none"
          >
            <span
              className={`w-[20px] h-[20px] shrink-0 mt-0.5 rounded border-[1.5px] flex items-center justify-center transition-all cursor-pointer ${
                regCharter ? 'bg-primary border-primary' : 'bg-white border-border'
              }`}
            >
              {regCharter && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </span>
            <span>Я ознакомился(ась) с уставом кооператива и согласен(на) с его условиями</span>
          </div>

          {error && (
            <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-3">{error}</div>
          )}
          <button
            onClick={handleRegister}
            disabled={loading || !regCharter}
            className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(46,125,50,0.25)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : <UserPlus size={18} />}
            {loading ? 'Регистрируем...' : 'Подать заявку'}
          </button>
          <div className="text-center mt-4 text-[13px] text-muted">
            Уже есть аккаунт?{' '}
            <button onClick={() => setAuthTab('login')} className="text-primary font-semibold bg-transparent border-none cursor-pointer hover:underline">
              Войти
            </button>
          </div>
        </div>
      )}
      </>
      )}
    </Modal>
  );
}
