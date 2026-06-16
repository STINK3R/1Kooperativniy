import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { LogIn, UserPlus, Loader2, Mail, Lock, User, Eye, EyeOff, CheckCircle2, Gift, ShieldCheck, ArrowLeft, ArrowRight, MapPin } from 'lucide-react';
import Modal from '../ui/Modal';
import AddressFields from '../ui/AddressFields';
import { useAuthStore, useNotificationStore, useAppStore, useMusicStore } from '../../store';
import { registerUser, loginUser, sendEmailVerificationCode, verifyEmailCode } from '../../api/client';

// Ordered registration steps. `pending` is the terminal success screen and is
// not part of the progress indicator.
type RegStep = 'name' | 'address' | 'email' | 'verify_email' | 'password' | 'pending';
const REG_STEPS: RegStep[] = ['name', 'address', 'email', 'verify_email', 'password'];

export default function AuthModal() {
  const { authModalOpen, authTab, setAuthTab, closeAuth, setUser, openForgotPassword } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  const musicTracks = useAppStore((s) => s.musicTracks);
  const musicPlaying = useMusicStore((s) => s.playing);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regReferral, setRegReferral] = useState('');

  // Wizard step + slide direction (1 = forward, -1 = back) for animations
  const [regStep, setRegStep] = useState<RegStep>('name');
  const [dir, setDir] = useState(1);

  // Email verification state
  const [emailCode, setEmailCode] = useState('');
  const [stepLoading, setStepLoading] = useState(false);

  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);

  const emailValid = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  // Focus the active step's primary input without scrolling the modal — plain
  // autoFocus scrolls the field into view and makes the modal jump on each step.
  const focusRef = useCallback((el: HTMLInputElement | null) => {
    if (el) el.focus({ preventScroll: true });
  }, []);

  const goTo = (step: RegStep, direction: 1 | -1 = 1) => {
    setError('');
    setDir(direction);
    setRegStep(step);
  };

  // ── Step transitions ──────────────────────────────────────────────
  const submitName = () => {
    if (!regName.trim()) { setError('Укажите имя'); return; }
    goTo('address');
  };

  const submitEmail = async () => {
    const email = regEmail.trim();
    if (!email) { setError('Укажите email'); return; }
    if (!emailValid(email)) { setError('Введите корректный email'); return; }
    goTo('verify_email');
    setStepLoading(true);
    const sendResult = await sendEmailVerificationCode(email);
    setStepLoading(false);
    if (sendResult.error) setError(sendResult.error);
  };

  const resendCode = async () => {
    setStepLoading(true);
    setError('');
    const result = await sendEmailVerificationCode(regEmail.trim());
    setStepLoading(false);
    if (result.error) { setError(result.error); return; }
    show('Код подтверждения отправлен на ' + regEmail.trim(), 'success');
  };

  const submitCode = async () => {
    if (!emailCode.trim() || emailCode.length < 6) { setError('Введите 6-значный код'); return; }
    setStepLoading(true);
    setError('');
    const verifyResult = await verifyEmailCode(regEmail.trim(), emailCode.trim());
    setStepLoading(false);
    if (verifyResult.error) { setError(verifyResult.error); return; }
    if (!verifyResult.verified) { setError('Не удалось подтвердить код'); return; }
    goTo('password');
  };

  const submitAddress = () => {
    if (!regAddress || regAddress.split(',').filter(Boolean).length < 3) {
      setError('Укажите полный адрес (город, улица, дом)');
      return;
    }
    goTo('email');
  };

  const submitPassword = async () => {
    if (regPassword.length < 6) { setError('Пароль минимум 6 символов'); return; }
    setStepLoading(true);
    setError('');
    // Phone is collected later at first order — empty string here is intentional.
    const result = await registerUser(
      regName.trim(), '', regEmail.trim(),
      regAddress, regPassword, '',
      true, regReferral
    );
    setStepLoading(false);
    if (result.error) { setError(result.error); return; }
    if (result.user) goTo('pending');
  };

  const handleLogin = async () => {
    const email = loginEmail.trim();
    if (!email || !loginPassword) { setError('Заполните все поля'); return; }
    if (!emailValid(email)) { setError('Введите корректный email'); return; }
    setError('');
    setLoading(true);
    const result = await loginUser(email, loginPassword);
    setLoading(false);
    if (result.error) { setError(result.error); return; }
    if (result.user) onAuthSuccess(result.user);
  };

  const onAuthSuccess = (user: NonNullable<Awaited<ReturnType<typeof loginUser>>['user']>) => {
    setUser(user);
    closeAuth();
    const firstName = user.full_name?.split(' ')[1] || user.full_name?.split(' ')[0] || '';
    show(`Добро пожаловать, ${firstName}!`, 'success');
    if (musicTracks.length > 0 && !musicPlaying) {
      // Could show music consent here
    }
    resetForm();
  };

  const resetForm = () => {
    setLoginEmail(''); setLoginPassword('');
    setRegName('');
    setRegEmail(''); setRegAddress('');
    setRegPassword('');
    setRegReferral(''); setError(''); setSuccess('');
    setRegStep('name'); setEmailCode(''); setDir(1);
  };

  const switchTab = (tab: 'login' | 'register') => {
    setAuthTab(tab);
    setError('');
    if (tab === 'register') { setRegStep('name'); setDir(1); }
  };

  // Slide animation variants for wizard steps
  const variants = {
    enter: (d: number) => ({ x: d > 0 ? 24 : -24, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: d > 0 ? -24 : 24, opacity: 0 }),
  };

  const stepIndex = REG_STEPS.indexOf(regStep);
  const isWizard = authTab === 'register' && regStep !== 'pending';

  return (
    <Modal open={authModalOpen} onClose={() => { closeAuth(); resetForm(); }}>
      {/* ─────────── Registration success ─────────── */}
      {authTab === 'register' && regStep === 'pending' ? (
        <div className="text-center py-6">
          <div className="w-16 h-16 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-4 animate-bounce-in">
            <CheckCircle2 size={32} className="text-green-500" />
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
            onClick={() => { closeAuth(); resetForm(); }}
            className="w-full py-3 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 transition-all"
          >
            Понятно
          </button>
        </div>
      ) : isWizard ? (
        /* ─────────── Registration wizard ─────────── */
        <div>
          {/* Header: back / step counter / progress */}
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3 min-h-[20px] pr-9">
              {stepIndex > 0 ? (
                <button
                  onClick={() => goTo(REG_STEPS[stepIndex - 1], -1)}
                  className="flex items-center gap-1 text-[13px] text-muted hover:text-text transition-colors cursor-pointer bg-transparent border-none p-0"
                >
                  <ArrowLeft size={15} /> Назад
                </button>
              ) : (
                <button
                  onClick={() => switchTab('login')}
                  className="flex items-center gap-1 text-[13px] text-muted hover:text-text transition-colors cursor-pointer bg-transparent border-none p-0"
                >
                  <ArrowLeft size={15} /> Вход
                </button>
              )}
              <span className="text-[12px] font-semibold text-muted">Шаг {stepIndex + 1} из {REG_STEPS.length}</span>
            </div>
            {/* Segmented progress bar */}
            <div className="flex gap-1.5">
              {REG_STEPS.map((_, i) => (
                <div key={i} className="flex-1 h-1.5 rounded-full bg-border overflow-hidden">
                  <motion.div
                    className="h-full bg-gradient-to-r from-primary to-primary-light rounded-full"
                    initial={false}
                    animate={{ width: i <= stepIndex ? '100%' : '0%' }}
                    transition={{ duration: 0.3, ease: 'easeOut' }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="min-h-[300px]">
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div
              key={regStep}
              custom={dir}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.22, ease: 'easeOut' }}
            >
              {/* ── Step: Name ── */}
              {regStep === 'name' && (
                <div>
                  <StepHead icon={<User size={26} className="text-primary" />} title="Как к вам обращаться?" subtitle="Укажите ваше имя — так мы будем приветствовать вас" />
                  <div className="relative mb-2">
                    <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      ref={focusRef}
                      value={regName}
                      onChange={e => { setRegName(e.target.value); setError(''); }}
                      onKeyDown={e => { if (e.key === 'Enter') submitName(); }}
                      placeholder="Ваше имя"
                      className="w-full pl-10 pr-3.5 py-3.5 border-[1.5px] border-border rounded-xl text-[16px] text-text bg-bg focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]"
                    />
                  </div>
                  {error && <ErrorBox msg={error} />}
                  <NextButton onClick={submitName} label="Продолжить" />
                </div>
              )}

              {/* ── Step: Email ── */}
              {regStep === 'email' && (
                <div>
                  <StepHead icon={<Mail size={26} className="text-primary" />} title="Ваш email" subtitle="Понадобится для входа и уведомлений. Мы отправим код подтверждения" />
                  <div className="relative mb-2">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      ref={focusRef}
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      value={regEmail}
                      onChange={e => { setRegEmail(e.target.value); setError(''); }}
                      onKeyDown={e => { if (e.key === 'Enter') submitEmail(); }}
                      placeholder="email@example.com"
                      className="w-full pl-10 pr-3.5 py-3.5 border-[1.5px] border-border rounded-xl text-[16px] text-text bg-bg focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]"
                    />
                  </div>
                  <p className="text-[11px] text-muted mb-2">Номер телефона попросим на этапе оформления первого заказа.</p>
                  {error && <ErrorBox msg={error} />}
                  <NextButton onClick={submitEmail} label="Отправить код" loading={stepLoading} />
                </div>
              )}

              {/* ── Step: Verify email ── */}
              {regStep === 'verify_email' && (
                <div>
                  <StepHead icon={<ShieldCheck size={26} className="text-primary" />} title="Подтвердите email" subtitle={`Мы отправили 6-значный код на ${regEmail}`} />
                  <input
                    ref={focusRef}
                    value={emailCode}
                    onChange={e => { setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }}
                    onKeyDown={e => { if (e.key === 'Enter') submitCode(); }}
                    placeholder="000000"
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    className="w-full px-4 py-4 border-[2px] border-border rounded-xl text-2xl text-text bg-white focus:outline-none focus:border-primary transition-all font-[inherit] text-center tracking-[0.5em] font-extrabold placeholder:text-border placeholder:tracking-[0.5em] mb-3"
                  />
                  {error && <ErrorBox msg={error} />}
                  <NextButton onClick={submitCode} label="Подтвердить код" loading={stepLoading} disabled={emailCode.length < 6} icon={<ShieldCheck size={18} />} />
                  <div className="text-center mt-3">
                    <button onClick={resendCode} disabled={stepLoading} className="text-sm text-primary font-semibold bg-transparent border-none cursor-pointer hover:underline disabled:opacity-50">
                      Отправить код повторно
                    </button>
                  </div>
                  <div className="mt-4 bg-gray-50 rounded-xl p-3 text-center">
                    <p className="text-[12px] text-muted leading-relaxed">Код действителен 10 минут. Проверьте папку «Спам», если письмо не пришло.</p>
                  </div>
                </div>
              )}

              {/* ── Step: Address ── */}
              {regStep === 'address' && (
                <div>
                  <StepHead icon={<MapPin size={26} className="text-primary" />} title="Адрес доставки" subtitle="Город, улица, дом — выбирайте из подсказок" />
                  <div className="mb-2">
                    <AddressFields value={regAddress} onChange={(v) => { setRegAddress(v); setError(''); }} />
                  </div>
                  {error && <ErrorBox msg={error} />}
                  <NextButton onClick={submitAddress} label="Продолжить" />
                </div>
              )}

              {/* ── Step: Password + referral ── */}
              {regStep === 'password' && (
                <div>
                  <StepHead icon={<Lock size={26} className="text-primary" />} title="Придумайте пароль" subtitle="Минимум 6 символов — он понадобится для входа" />
                  <div className="relative mb-4">
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      ref={focusRef}
                      type={showRegPw ? 'text' : 'password'}
                      value={regPassword}
                      onChange={e => { setRegPassword(e.target.value); setError(''); }}
                      onKeyDown={e => { if (e.key === 'Enter') submitPassword(); }}
                      placeholder="••••••"
                      className="w-full pl-10 pr-11 py-3.5 border-[1.5px] border-border rounded-xl text-[16px] text-text bg-bg focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]"
                    />
                    <button type="button" onClick={() => setShowRegPw(!showRegPw)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted hover:text-text transition-colors cursor-pointer bg-transparent border-none p-0">
                      {showRegPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>

                  <label className="block text-[13px] font-semibold text-text mb-1.5">Реферальный код <span className="text-muted font-normal">(необязательно)</span></label>
                  <div className="relative mb-2">
                    <Gift size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      value={regReferral}
                      onChange={e => setRegReferral(e.target.value.toUpperCase())}
                      onKeyDown={e => { if (e.key === 'Enter') submitPassword(); }}
                      placeholder="Код друга"
                      className="w-full pl-10 pr-3.5 py-3 border-[1.5px] border-border rounded-xl text-sm text-text bg-bg focus:outline-none focus:border-primary transition-all font-[inherit] uppercase"
                    />
                  </div>
                  <p className="text-[11px] text-muted mb-4">Введите код друга и получите скидку на следующий заказ</p>

                  <div className="bg-primary/5 border border-primary/15 rounded-xl p-3 mb-4 flex items-start gap-2.5">
                    <CheckCircle2 size={16} className="text-primary shrink-0 mt-0.5" />
                    <p className="text-[12px] text-muted leading-relaxed">
                      После регистрации ваша заявка будет рассмотрена администратором. Уведомление об одобрении придёт на email.
                    </p>
                  </div>

                  {error && <ErrorBox msg={error} />}
                  <NextButton onClick={submitPassword} label="Подать заявку" loading={stepLoading} icon={<UserPlus size={18} />} />
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          </div>
        </div>
      ) : (
        /* ─────────── Login ─────────── */
        <>
          {/* Tabs */}
          <div className="flex gap-0 border-b-2 border-border mb-0">
            <button
              onClick={() => switchTab('login')}
              className={`flex-1 flex items-center justify-center gap-1.5 px-5 py-3 bg-transparent border-none text-sm font-semibold cursor-pointer border-b-2 -mb-[2px] transition-all ${
                authTab === 'login' ? 'text-primary border-primary' : 'text-muted border-transparent'
              }`}
            >
              <LogIn size={15} /> Вход
            </button>
            <button
              onClick={() => switchTab('register')}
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

          <div className="pt-5">
            <div className="mb-4">
              <label className="block text-[13px] font-semibold text-text mb-1.5">Email</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={loginEmail}
                  onChange={e => setLoginEmail(e.target.value)}
                  placeholder="email@example.com"
                  className="w-full pl-9 pr-3 py-2.5 border-[1.5px] border-border rounded-lg text-[16px] text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]"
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
                  className="w-full pl-9 pr-10 py-2.5 border-[1.5px] border-border rounded-lg text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]"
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
              className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(107,165,215,0.25)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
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
              <button onClick={() => switchTab('register')} className="text-primary font-semibold bg-transparent border-none cursor-pointer hover:underline">
                Зарегистрироваться
              </button>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

// ── Small presentational helpers used across wizard steps ──────────────
function StepHead({ icon, title, subtitle }: { icon: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="text-center mb-5">
      <div className="w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-3">{icon}</div>
      <h3 className="text-xl font-extrabold text-text mb-1">{title}</h3>
      <p className="text-sm text-muted leading-relaxed max-w-[320px] mx-auto">{subtitle}</p>
    </div>
  );
}

function ErrorBox({ msg }: { msg: string }) {
  return <div className="text-[13px] text-danger bg-red-50 px-3.5 py-2.5 rounded-lg mb-3">{msg}</div>;
}

function NextButton({ onClick, label, loading, disabled, icon }: { onClick: () => void; label: string; loading?: boolean; disabled?: boolean; icon?: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={loading || disabled}
      className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-xl text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(107,165,215,0.25)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
    >
      {loading ? <Loader2 size={18} className="animate-spin" /> : (icon ?? <ArrowRight size={18} />)}
      {loading ? 'Подождите...' : label}
    </button>
  );
}
