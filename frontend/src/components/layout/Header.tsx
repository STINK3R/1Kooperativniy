import { useState } from 'react';
import { ShoppingCart, LogIn, Menu, X, ChevronDown, UserPen, LogOut, Share2, ShoppingBag } from 'lucide-react';
import { useAuthStore, useCartStore, useNotificationStore } from '../../store';
import { getInitials, getFirstName } from '../../utils/format';
import MusicPlayer from '../music/MusicPlayer';
import OrdersHistoryModal from '../order/OrdersHistoryModal';

export default function Header() {
  const { user, openAuth, openProfile, logout } = useAuthStore();
  const { totalItems, openSidebar } = useCartStore();
  const show = useNotificationStore((s) => s.show);
  const [menuOpen, setMenuOpen] = useState(false);
  const [userDropdown, setUserDropdown] = useState(false);
  const [ordersModalOpen, setOrdersModalOpen] = useState(false);
  const count = totalItems();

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
      <header className="fixed top-0 left-0 right-0 z-[1000] bg-white/97 backdrop-blur-xl shadow-sm">
        <div className="max-w-[1200px] mx-auto px-5">
          <div className="flex items-center justify-between h-[68px] gap-4 max-sm:h-14 max-sm:gap-2">
            {/* Logo */}
            <a href="/" className="flex items-center gap-2.5 shrink-0">
              <img src="/logo.png" alt="logo" className="w-9 h-9 max-sm:w-9 max-sm:h-9" />
              <div className="min-w-0">
                <h1 className="text-[17px] font-extrabold text-primary leading-none max-sm:text-[15px] truncate">1Кооперативный</h1>
                <p className="text-[10px] text-muted tracking-wide uppercase max-sm:hidden">Закрытый потребительский кооператив</p>
              </div>
            </a>

            {/* Desktop Nav */}
            <nav className="hidden md:flex items-center gap-0.5">
              <a href="#products" className="px-3.5 py-2 text-muted text-sm font-medium rounded-lg hover:text-primary hover:bg-primary/8 transition-all">Каталог</a>
              <a href="#features" className="px-3.5 py-2 text-muted text-sm font-medium rounded-lg hover:text-primary hover:bg-primary/8 transition-all">О нас</a>
              <a href="#forums" className="px-3.5 py-2 text-muted text-sm font-medium rounded-lg hover:text-primary hover:bg-primary/8 transition-all">Форумы</a>
              <a href="#reviews" className="px-3.5 py-2 text-muted text-sm font-medium rounded-lg hover:text-primary hover:bg-primary/8 transition-all">Отзывы</a>
            </nav>

            {/* Right Actions */}
            <div className="flex items-center gap-2.5 shrink-0 max-sm:gap-1.5">
              <MusicPlayer />

              {user && (
                <button
                  onClick={handleInvite}
                  className="hidden md:flex items-center gap-1.5 px-3 py-2 bg-primary/10 text-primary border border-primary/20 rounded-full text-xs font-semibold hover:bg-primary/15 transition-all cursor-pointer"
                >
                  <Share2 size={14} />
                  <span>Позвать друга</span>
                </button>
              )}

              {user ? (
                <div className="relative">
                  <button
                    onClick={() => setUserDropdown(!userDropdown)}
                    className="flex items-center gap-2 px-3.5 py-1.5 bg-bg border-[1.5px] border-border rounded-full text-sm font-medium text-text hover:border-primary transition-all cursor-pointer max-sm:px-2.5 max-sm:gap-1.5"
                  >
                    <div className="w-7 h-7 bg-gradient-to-br from-primary to-primary-light rounded-full flex items-center justify-center text-white text-xs font-bold">
                      {getInitials(user.full_name)}
                    </div>
                    <span className="max-w-[100px] truncate text-sm font-semibold max-md:hidden">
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

                        <div className="p-2">
                          <button
                            onClick={() => { setUserDropdown(false); setOrdersModalOpen(true); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all cursor-pointer whitespace-nowrap"
                          >
                            <ShoppingBag size={14} /> Мои заказы
                          </button>
                          <button
                            onClick={() => { setUserDropdown(false); openProfile(); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-text rounded-lg hover:bg-primary/8 hover:text-primary transition-all cursor-pointer whitespace-nowrap"
                          >
                            <UserPen size={14} /> Профиль
                          </button>
                          <button
                            onClick={() => { setUserDropdown(false); logout(); show('Вы вышли из аккаунта', 'success'); }}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-[13px] text-danger rounded-lg hover:bg-red-50 transition-all cursor-pointer whitespace-nowrap"
                          >
                            <LogOut size={14} /> Выйти
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <button
                  onClick={() => openAuth('login')}
                  className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-br from-primary to-primary-light text-white border-none rounded-full text-sm font-semibold shadow-[0_4px_20px_rgba(46,125,50,0.25)] hover:-translate-y-0.5 hover:shadow-[0_6px_24px_rgba(46,125,50,0.35)] transition-all cursor-pointer max-sm:px-3 max-sm:py-1.5 max-sm:text-xs"
                >
                  <LogIn size={16} />
                  <span>Войти</span>
                </button>
              )}

              {/* Mobile menu btn */}
              <button
                className="md:hidden flex flex-col justify-center gap-[5px] w-9 h-9 bg-transparent border-none cursor-pointer p-1"
                onClick={() => setMenuOpen(!menuOpen)}
              >
                {menuOpen ? <X size={20} /> : <Menu size={20} />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Menu */}
      {menuOpen && (
        <div className="fixed top-[68px] max-sm:top-14 left-0 right-0 bg-white border-b border-border shadow-lg z-[1010] flex flex-col gap-2 p-4 md:hidden">
          <a href="#products" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all">Каталог</a>
          <a href="#features" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all">О нас</a>
          <a href="#forums" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all">Форумы</a>
          <a href="#reviews" onClick={() => setMenuOpen(false)} className="block px-4 py-3 text-text text-[15px] font-medium rounded-lg hover:bg-primary/8 hover:text-primary transition-all">Отзывы</a>
          {user && (
            <button
              onClick={() => { setMenuOpen(false); handleInvite(); }}
              className="flex items-center gap-2 px-4 py-3 text-primary text-[15px] font-semibold rounded-lg hover:bg-primary/8 transition-all cursor-pointer w-full"
            >
              <Share2 size={16} /> Позвать друга в кооператив
            </button>
          )}
          <div className="border-t border-border pt-2 mt-1">
            {user ? (
              <>
                <button onClick={() => { setMenuOpen(false); openProfile(); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium bg-bg text-primary border border-primary/25 rounded-lg mb-2 cursor-pointer">
                  <UserPen size={16} /> Профиль
                </button>
                <button onClick={() => { setMenuOpen(false); logout(); show('Вы вышли из аккаунта', 'success'); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-medium bg-red-50/50 text-danger border border-danger/20 rounded-lg cursor-pointer">
                  <LogOut size={16} /> Выйти
                </button>
              </>
            ) : (
              <button onClick={() => { setMenuOpen(false); openAuth('register'); }} className="w-full flex items-center gap-2 px-4 py-3 text-sm font-semibold bg-gradient-to-br from-primary to-primary-light text-white rounded-lg cursor-pointer">
                <LogIn size={16} /> Войти / Вступить
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cart FAB */}
      <button
        onClick={openSidebar}
        className={`fixed right-6 z-[900] w-[58px] h-[58px] bg-gradient-to-br from-primary to-primary-light text-white border-none rounded-full text-xl flex items-center justify-center shadow-[0_4px_24px_rgba(46,125,50,0.45)] hover:scale-110 active:scale-95 transition-all cursor-pointer ${!user ? 'bottom-36' : 'bottom-7'}`}
      >
        <ShoppingCart size={22} />
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] bg-danger text-white rounded-full text-[11px] font-bold flex items-center justify-center border-2 border-white px-[5px] leading-none box-border">
            {count}
          </span>
        )}
      </button>

      {/* Orders History Modal */}
      <OrdersHistoryModal open={ordersModalOpen} onClose={() => setOrdersModalOpen(false)} />
    </>
  );
}
