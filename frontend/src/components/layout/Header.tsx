import { useState, useEffect, useCallback } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, Menu, X, ChevronDown, UserPen, LogOut, Share2, ShoppingBag, ArrowLeft, Crown, CreditCard, Zap, Store, Download, Phone, MessageCircle } from 'lucide-react';
import { useAppStore, useAuthStore, useNotificationStore, useQuickOrderStore } from '../../store';
import { getInitials, getFirstName } from '../../utils/format';
import Avatar from '../ui/Avatar';
import { fetchUserSubscriptions, fetchSubscriptions, fetchOrderChatsUnread } from '../../api/client';
import SubscriptionDetailModal from '../sections/SubscriptionDetail';
import type { Subscription } from '../../types';
import MusicPlayer from '../music/MusicPlayer';
import OrdersHistoryModal from '../order/OrdersHistoryModal';
import InstallGuideModal from '../pwa/InstallGuideModal';

export default function Header() {
  const { user, applicant, openAuth, openProfile, logout } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  const quickOrdersEnabled = useAppStore((s) => s.settings.quick_orders_enabled !== 'false');
  const { isQuickSession, openCodeModal, endQuickSession } = useQuickOrderStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userDropdown, setUserDropdown] = useState(false);
  const [ordersModalOpen, setOrdersModalOpen] = useState(false);
  const [activeSubs, setActiveSubs] = useState<{name: string; daysLeft: number; subscriptionId: number}[]>([]);
  const [subDetailOpen, setSubDetailOpen] = useState(false);
  const [subDetailData, setSubDetailData] = useState<Subscription | null>(null);
  const [allSubPlans, setAllSubPlans] = useState<Subscription[]>([]);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [orderUnread, setOrderUnread] = useState(0);

  // Poll unread order-chat replies for the badge on "Мои заказы".
  useEffect(() => {
    if (!user?.id) { setOrderUnread(0); return; }
    const check = () => { fetchOrderChatsUnread(user.id).then(setOrderUnread).catch(() => {}); };
    check();
    const t = setInterval(check, 20000);
    return () => clearInterval(t);
  }, [user]);

  // Capture PWA install prompt for burger menu button
  useEffect(() => {
    const handler = (e: Event) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener('beforeinstallprompt', handler);
    window.addEventListener('appinstalled', () => setInstallPrompt(null));
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    fetchSubscriptions().then(setAllSubPlans).catch(() => {});
  }, []);
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === '/';
  const isVip = location.pathname === '/vip';

  const scrollToSection = useCallback((hash: string) => {
    if (isHome) {
      const el = document.querySelector(hash);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/');
      setTimeout(() => {
        const el = document.querySelector(hash);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    }
  }, [isHome, navigate]);

  useEffect(() => {
    if (!user?.id) { setActiveSubs([]); return; }
    fetchUserSubscriptions(user.id).then(data => {
      const subs: {name: string; daysLeft: number; subscriptionId: number}[] = [];
      for (const s of (data.plan_subscriptions || [])) {
        const days = Math.max(0, Math.ceil((new Date(s.expires_at).getTime() - Date.now()) / 86400000));
        subs.push({ name: s.name || `Подписка #${s.subscription_id}`, daysLeft: days, subscriptionId: s.subscription_id });
      }
      for (const s of (data.product_subscriptions || [])) {
        const days = Math.max(0, Math.ceil((new Date(s.expires_at).getTime() - Date.now()) / 86400000));
        subs.push({ name: s.name || `Подписка #${s.product_id}`, daysLeft: days, subscriptionId: s.product_id });
      }
      setActiveSubs(subs);
    }).catch(() => {});
  }, [user]);

  const handleInvite = () => {
    const url = window.location.origin;
    navigator.clipboard.writeText(url).then(() => {
      show('Ссылка скопирована! Отправьте другу', 'success');
    }).catch(() => {
      show('Поделитесь ссылкой: ' + url, 'success');
    });
  };

  return (
    <>
      <header className={`fixed top-0 left-0 right-0 z-[1000] backdrop-blur-xl shadow-[0_1px_20px_rgba(0,0,0,0.08)] ${isVip ? 'bg-gradient-to-r from-amber-50/97 via-amber-100/97 to-amber-50/97' : 'bg-white/95'}`}>
        <div className="max-w-[1200px] mx-auto px-5">
          <div className="flex items-center justify-between h-[68px] gap-4 max-sm:h-14 max-sm:gap-1.5">
            {/* Logo — transforms on VIP page */}
            {isVip ? (
              <div className="flex items-center gap-2.5 shrink min-w-0">
                <Link to="/" className="flex items-center gap-1.5 text-amber-700 hover:text-amber-900 transition shrink-0 mr-1">
                  <ArrowLeft size={18} />
                </Link>
                <img src={`${import.meta.env.BASE_URL}logo-vip.png`} alt="VIP" className="w-9 h-9 shrink-0" />
                <div className="min-w-0">
                  <h1 className="text-[17px] font-extrabold leading-none max-sm:text-[13px] truncate" style={{ background: 'linear-gradient(135deg, #B8860B, #D4A017, #F5C842, #D4A017)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Кооператив Кокон</h1>
                  <p className="text-[10px] text-amber-700/70 font-medium tracking-wide uppercase max-sm:text-[9px] max-sm:hidden">Премиальный закрытый кооператив</p>
                </div>
              </div>
            ) : (
              /* Two sibling links, not one wrapping the other: the tel: link
                 used to sit inside the logo <Link>, which is invalid HTML —
                 React flagged it and browsers reparent the nodes.
                 shrink-0 because the brand was the only flexible item in the
                 row, so every extra pill (VIP, Продавец, …) squeezed the title
                 and wrapped the phone number character by character. */
              <div className="flex items-center gap-2 shrink-0 max-sm:shrink max-sm:min-w-0">
                <Link to="/" className="shrink-0" aria-label="На главную">
                  <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Кооператив Кокон" className="w-9 h-9" />
                </Link>
                <div className="max-sm:min-w-0">
                  <Link to="/" className="block">
                    <h1 className="text-[17px] font-extrabold text-primary leading-none max-sm:text-[14px] whitespace-nowrap max-sm:truncate">Кооператив Кокон</h1>
                  </Link>
                  <a href="tel:+79361231230" className="flex items-center gap-1 mt-0.5 text-[11px] max-sm:text-[10px] font-semibold text-orange-500 hover:text-orange-600 transition-colors whitespace-nowrap overflow-hidden">
                    <Phone size={10} strokeWidth={2.5} className="shrink-0" />
                    +7 936 123-123-0
                  </a>
                </div>
              </div>
            )}

            {/* Desktop nav — compact pills, no wrapping.
                xl, not lg: measured at 1024px the full row (brand 206 + nav 500 +
                actions 406) overflows the 978px container by ~166px in every
                signed-in state. Below xl the burger carries the same links. */}
            <nav className="hidden xl:flex items-center bg-surface border border-border rounded-full p-1 shrink-0">
              <button onClick={() => scrollToSection('#products')} className="px-3 xl:px-4 py-1.5 text-muted text-[13px] xl:text-[14px] font-semibold rounded-full whitespace-nowrap hover:bg-primary/10 hover:shadow-sm hover:text-primary transition-all cursor-pointer">Каталог</button>
              <button onClick={() => scrollToSection('#features')} className="px-3 xl:px-4 py-1.5 text-muted text-[13px] xl:text-[14px] font-semibold rounded-full whitespace-nowrap hover:bg-primary/10 hover:shadow-sm hover:text-primary transition-all cursor-pointer">О нас</button>
              <Link to="/forums" className="px-3 xl:px-4 py-1.5 text-muted text-[13px] xl:text-[14px] font-semibold rounded-full whitespace-nowrap hover:bg-primary/10 hover:shadow-sm hover:text-primary transition-all">Форумы</Link>
              <button onClick={() => scrollToSection('#reviews')} className="px-3 xl:px-4 py-1.5 text-muted text-[13px] xl:text-[14px] font-semibold rounded-full whitespace-nowrap hover:bg-primary/10 hover:shadow-sm hover:text-primary transition-all cursor-pointer">Отзывы</button>
              {user && (
                <Link to="/orders" title="Сообщения по заказам" aria-label="Сообщения по заказам" className="relative px-3 xl:px-3.5 py-1.5 text-muted text-[13px] xl:text-[14px] font-semibold rounded-full whitespace-nowrap hover:bg-primary/10 hover:shadow-sm hover:text-primary transition-all flex items-center gap-1.5">
                  <MessageCircle size={15} className="shrink-0" />
                  {orderUnread > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] flex items-center justify-center px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">{orderUnread}</span>
                  )}
                </Link>
              )}
              {user?.is_vip && (
                <Link to="/vip" title="VIP Каталог" className="px-3 py-1.5 text-[13px] xl:text-[14px] font-bold rounded-full whitespace-nowrap bg-[#F3E5C8] text-[#9A7314] hover:bg-[#ebd4aa] transition-all flex items-center gap-1.5 shadow-sm ml-0.5"><Crown size={15} className="shrink-0" /> VIP</Link>
              )}
              {user?.is_seller && (
                /* Icon-only: the labelled entry lives in the avatar dropdown,
                   so the pill only needs to be a visible shortcut. */
                <Link to="/seller" title="Кабинет продавца" aria-label="Кабинет продавца" className="px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-all flex items-center shadow-sm ml-0.5"><Store size={15} className="shrink-0" /></Link>
              )}
            </nav>

            {/* Right Actions */}
            <div className="flex items-center gap-2 shrink-0 max-sm:gap-1">
              <MusicPlayer />

              {user && (
                <button
                  onClick={handleInvite}
                  title="Позвать друга"
                  aria-label="Позвать друга"
                  className="hidden xl:flex items-center px-2.5 py-2 bg-primary/10 text-primary border border-primary/20 rounded-full hover:bg-primary/15 transition-all cursor-pointer"
                >
                  <Share2 size={14} />
                </button>
              )}

              {user ? (
                <div className="relative">
                  <button
                    onClick={() => setUserDropdown(!userDropdown)}
                    className="flex items-center gap-2 px-3.5 py-1.5 bg-surface border-[1.5px] border-border rounded-full text-sm font-medium text-text hover:border-primary transition-all cursor-pointer max-sm:px-2.5 max-sm:gap-1.5"
                  >
                    <Avatar url={user.avatar_url} className="w-7 h-7 shrink-0 bg-gradient-to-br from-primary to-primary-light rounded-full flex items-center justify-center text-white text-xs font-bold">
                      {getInitials(user.full_name)}
                    </Avatar>
                    <span className="max-w-[80px] truncate text-sm font-semibold max-md:hidden">
                      {getFirstName(user.full_name)}
                    </span>
                    <ChevronDown size={10} className="opacity-60" />
                  </button>
                  {userDropdown && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setUserDropdown(false)} />
                      <div className="absolute top-full right-0 mt-2 bg-white border border-border rounded-xl shadow-xl min-w-[280px] z-50 overflow-hidden">
                        <div className="px-4 py-3 border-b border-border bg-bg/50">
                          <div className="font-bold text-[13px] text-text">{user.full_name}</div>
                          {user.telegram_username && (
                            <div className="text-[11px] text-muted">@{user.telegram_username}</div>
                          )}
                          {user.is_approved === false && (
                            <div className="mt-1.5 text-[10px] font-semibold text-amber-600 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 inline-block">
                              ⏳ Ожидание одобрения
                            </div>
                          )}
                        </div>

                        {activeSubs.length > 0 && (
                          <div className="px-4 py-2.5 border-b border-border">
                            {activeSubs.map((sub, idx) => (
                              <div key={idx} className="flex items-center gap-2 text-[12px] py-1.5">
                                <div className="w-6 h-6 rounded-full bg-gradient-to-br from-purple-400 to-indigo-500 flex items-center justify-center shrink-0">
                                  <CreditCard size={11} className="text-white" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <span className="font-semibold text-text truncate block text-[12px]">{sub.name}</span>
                                  <span className="text-[10px] text-primary font-bold">
                                    Активна {sub.daysLeft} {sub.daysLeft === 1 ? 'день' : sub.daysLeft < 5 ? 'дня' : 'дней'}
                                  </span>
                                </div>
                                <button
                                  onClick={() => {
                                    const plan = allSubPlans.find(p => p.id === sub.subscriptionId);
                                    if (plan) { setSubDetailData(plan); setSubDetailOpen(true); }
                                    setUserDropdown(false);
                                  }}
                                  className="text-[10px] text-purple-600 font-semibold hover:text-purple-800 whitespace-nowrap px-2 py-1 rounded-md hover:bg-purple-500/10 transition-colors cursor-pointer bg-transparent border-none"
                                >
                                  Подробнее
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="p-2">
                          <button
                            onClick={() => { setUserDropdown(false); setOrdersModalOpen(true); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all cursor-pointer whitespace-nowrap"
                          >
                            <ShoppingBag size={14} /> Мои заказы
                          </button>
                          <button
                            onClick={() => { setUserDropdown(false); navigate('/orders'); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all cursor-pointer whitespace-nowrap"
                          >
                            <MessageCircle size={14} /> Сообщения
                            {orderUnread > 0 && (
                              <span className="ml-auto min-w-[18px] h-[18px] flex items-center justify-center px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-none">{orderUnread}</span>
                            )}
                          </button>
                          <button
                            onClick={() => { setUserDropdown(false); openProfile(); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all cursor-pointer whitespace-nowrap"
                          >
                            <UserPen size={14} /> Профиль
                          </button>
                          <button
                            onClick={() => { setUserDropdown(false); handleInvite(); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all cursor-pointer whitespace-nowrap"
                          >
                            <Share2 size={14} /> Позвать друга
                          </button>
                          <button
                            onClick={() => { setUserDropdown(false); openProfile(); setTimeout(() => { document.querySelector<HTMLButtonElement>('[data-tab-referral]')?.click(); }, 100); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all cursor-pointer whitespace-nowrap"
                          >
                            <Share2 size={14} /> Рефералы
                          </button>
                          {user?.is_seller && (
                            <Link
                              to="/seller"
                              onClick={() => setUserDropdown(false)}
                              className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all whitespace-nowrap"
                            >
                              <Store size={14} /> Кабинет продавца
                            </Link>
                          )}
                          <button
                            onClick={() => { setUserDropdown(false); logout(); show('Вы вышли из аккаунта', 'success'); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-danger rounded-lg hover:bg-red-500/10 transition-all cursor-pointer whitespace-nowrap"
                          >
                            <LogOut size={14} /> Выйти
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : isQuickSession && quickOrdersEnabled ? (
                <div className="flex items-center gap-1.5">
                  <div className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 border border-amber-500/20 rounded-full text-[12px] font-bold text-amber-400 max-sm:px-2 max-sm:text-[10px]">
                    <Zap size={13} className="text-amber-500" />
                    <span className="max-sm:hidden">Быстрый заказ</span>
                  </div>
                  <button
                    onClick={() => { endQuickSession(); show('Сессия быстрого заказа завершена', 'success'); }}
                    className="flex items-center gap-1 px-2.5 py-1.5 bg-red-500/10 border border-red-500/20 rounded-full text-[11px] font-semibold text-danger hover:bg-red-500/20 transition-all cursor-pointer max-sm:px-2"
                    title="Завершить сессию"
                  >
                    <LogOut size={12} />
                    <span className="max-sm:hidden">Выйти</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 max-sm:gap-1">
                  {quickOrdersEnabled && (
                    <button
                      onClick={openCodeModal}
                      /* Hidden on phones — the burger menu carries the same
                         action, and the header needs the room for the brand. */
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-amber-50 border border-amber-200 text-amber-700 rounded-full text-[13px] font-semibold hover:bg-amber-100 transition-all cursor-pointer max-sm:hidden"
                    >
                      <Zap size={14} />
                      <span className="max-sm:hidden">Быстрый заказ</span>
                    </button>
                  )}
                  <button
                    onClick={() => openAuth('login')}
                    className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-br from-primary to-primary-dark text-white border-none rounded-full text-sm font-semibold shadow-[0_4px_20px_rgba(107,165,215,0.3)] hover:-translate-y-0.5 hover:shadow-[0_6px_24px_rgba(107,165,215,0.45)] transition-all cursor-pointer max-sm:px-3 max-sm:py-1.5 max-sm:text-xs"
                  >
                    <LogIn size={16} />
                    <span>{applicant ? 'Вступить' : 'Войти через RefSale'}</span>
                  </button>
                </div>
              )}

              {/* Mobile menu btn */}
              <button
                className="xl:hidden flex items-center justify-center w-9 h-9 min-w-[36px] bg-transparent border-none cursor-pointer p-0 shrink-0"
                onClick={() => setMenuOpen(!menuOpen)}
              >
                {menuOpen ? <X size={22} /> : <Menu size={22} />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Menu */}
      {menuOpen && (
        <div className="fixed top-[68px] max-sm:top-14 left-0 right-0 bg-card border-b border-border shadow-lg z-[1010] flex flex-col gap-2 p-4 xl:hidden">
          <button onClick={() => { setMenuOpen(false); scrollToSection('#products'); }} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all text-left cursor-pointer w-full">Каталог</button>
          <button onClick={() => { setMenuOpen(false); scrollToSection('#features'); }} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all text-left cursor-pointer w-full">О нас</button>
          <Link to="/forums" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all">Форумы</Link>
          {user && (
            <Link to="/orders" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all">
              <MessageCircle size={16} /> Сообщения
              {orderUnread > 0 && (
                <span className="ml-auto min-w-[20px] h-[20px] flex items-center justify-center px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold leading-none">{orderUnread}</span>
              )}
            </Link>
          )}
          {user?.is_vip && (
            <Link to="/vip" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-4 py-3 text-[15px] font-bold rounded-lg bg-gradient-to-r from-amber-500/10 to-amber-700/10 text-amber-600 hover:from-amber-500/20 hover:to-amber-700/20 transition-all"><Crown size={16} /> VIP Каталог</Link>
          )}
          {user?.is_seller && (
            <Link to="/seller" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-4 py-3 text-[15px] font-bold rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-all"><Store size={16} /> Кабинет продавца</Link>
          )}
          <button onClick={() => { setMenuOpen(false); scrollToSection('#reviews'); }} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all text-left cursor-pointer w-full">Отзывы</button>
          <button
            onClick={async () => {
              setMenuOpen(false);
              if (installPrompt) {
                try {
                  await installPrompt.prompt();
                  const choice = await installPrompt.userChoice;
                  if (choice.outcome === 'accepted') setInstallPrompt(null);
                } catch {}
              } else {
                setInstallGuideOpen(true);
              }
            }}
            className="flex items-center gap-2 px-4 py-3 text-[15px] font-semibold rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-all cursor-pointer w-full"
          >
            <Download size={16} /> Установить приложение
          </button>
          {user && (
            <button
              onClick={() => { setMenuOpen(false); handleInvite(); }}
              className="flex items-center gap-2 px-4 py-3 text-primary text-[15px] font-semibold rounded-lg hover:bg-primary/8 transition-all cursor-pointer w-full"
            >
              <Share2 size={16} /> Позвать друга в кооператив
            </button>
          )}
          {user && activeSubs.length > 0 && (
            <div className="border-t border-border pt-2 mt-1 space-y-1.5">
              <div className="px-4 text-[11px] font-bold text-muted uppercase tracking-wider">Мои подписки</div>
              {activeSubs.map((sub, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    const plan = allSubPlans.find(p => p.id === sub.subscriptionId);
                    if (plan) { setSubDetailData(plan); setSubDetailOpen(true); }
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 rounded-lg hover:bg-purple-50 transition-all cursor-pointer bg-transparent border-none text-left"
                >
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-purple-400 to-indigo-500 flex items-center justify-center shrink-0">
                    <CreditCard size={13} className="text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-text truncate">{sub.name}</div>
                    <div className="text-[11px] text-primary font-bold">
                      Активна {sub.daysLeft} {sub.daysLeft === 1 ? 'день' : sub.daysLeft < 5 ? 'дня' : 'дней'}
                    </div>
                  </div>
                  <span className="text-[11px] text-purple-600 font-semibold">Подробнее</span>
                </button>
              ))}
            </div>
          )}
          <div className="border-t border-border pt-2 mt-1">
            {user ? (
              <>
                <button onClick={() => { setMenuOpen(false); openProfile(); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium bg-bg text-primary border border-primary/25 rounded-lg mb-2 cursor-pointer">
                  <UserPen size={16} /> Профиль
                </button>
                <button onClick={() => { setMenuOpen(false); logout(); show('Вы вышли из аккаунта', 'success'); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium bg-red-500/10 text-danger border border-danger/20 rounded-lg cursor-pointer">
                  <LogOut size={16} /> Выйти
                </button>
              </>
            ) : isQuickSession && quickOrdersEnabled ? (
              <button onClick={() => { setMenuOpen(false); endQuickSession(); show('Сессия быстрого заказа завершена', 'success'); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-semibold bg-red-500/10 text-danger border border-danger/20 rounded-lg cursor-pointer">
                <LogOut size={16} /> Завершить быстрый заказ
              </button>
            ) : (
              <>
                {quickOrdersEnabled && (
                  <button onClick={() => { setMenuOpen(false); openCodeModal(); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded-lg mb-2 cursor-pointer">
                    <Zap size={16} /> Быстрый заказ
                  </button>
                )}
                <button onClick={() => { setMenuOpen(false); openAuth('register'); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-semibold bg-gradient-to-br from-primary to-primary-light text-white rounded-lg cursor-pointer">
                  <LogIn size={16} /> {applicant ? 'Вступить в кооператив' : 'Войти через RefSale'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Orders History Modal */}
      <OrdersHistoryModal open={ordersModalOpen} onClose={() => setOrdersModalOpen(false)} />

      {/* Subscription Detail Modal */}
      <SubscriptionDetailModal sub={subDetailData} open={subDetailOpen} onClose={() => setSubDetailOpen(false)} />

      {/* Install Guide Modal */}
      <InstallGuideModal open={installGuideOpen} onClose={() => setInstallGuideOpen(false)} />
    </>
  );
}
