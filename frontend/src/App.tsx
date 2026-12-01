import { useEffect, useRef, lazy, Suspense } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import { useAppStore, useAuthStore, useMusicStore, useQuickOrderStore } from './store';
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import Hero from './components/sections/Hero';
import Products from './components/sections/Products';
import Reviews from './components/sections/Reviews';
import DiceGameBanner from './components/sections/DiceGameBanner';
import LoadingOverlay from './components/ui/LoadingOverlay';
import Notification from './components/ui/Notification';
import CartFAB from './components/cart/CartFAB';
import MusicPrompt from './components/music/MusicPrompt';
import SupportWidget from './components/support/SupportWidget';
import SupportChatModal from './components/support/SupportChatModal';
import ContactSellerSnackbar from './components/ui/ContactSellerSnackbar';
import InstallPrompt from './components/pwa/InstallPrompt';
import SWUpdateToast from './components/pwa/SWUpdateToast';

const JoinModal = lazy(() => import('./components/auth/JoinModal'));
const ForgotPassword = lazy(() => import('./components/auth/ForgotPassword'));
const CartSidebar = lazy(() => import('./components/cart/CartSidebar'));
const OrderModal = lazy(() => import('./components/order/OrderModal'));
const ProfileModal = lazy(() => import('./components/profile/ProfileModal'));
const ForumsPage = lazy(() => import('./components/sections/ForumsPage'));
const VipCatalog = lazy(() => import('./components/sections/VipCatalog'));
const VipForumsPage = lazy(() => import('./components/sections/VipForumsPage'));
const NotFound = lazy(() => import('./components/sections/NotFound'));
const SellerDashboard = lazy(() => import('./components/sections/SellerDashboard'));
const OrdersPage = lazy(() => import('./components/sections/OrdersPage'));
const QuickOrderCodeModal = lazy(() => import('./components/quickorder/QuickOrderCodeModal'));
const QuickOrderCheckoutModal = lazy(() => import('./components/quickorder/QuickOrderCheckoutModal'));

function App() {
  const { loading, loadData, loadStats, musicTracks } = useAppStore();
  const { refreshUser } = useAuthStore();
  const initMusic = useMusicStore((s) => s.init);
  const location = useLocation();
  const isVipPage = location.pathname === '/vip' || location.pathname === '/vip_forums';

  useEffect(() => {
    const init = async () => {
      await loadData();
      loadStats();
      await refreshUser();
      // ?join=1 (from the game's «Подать заявку»): straight to the application,
      // or to RefSale's sign-in first and back here
      const params = new URLSearchParams(window.location.search);
      if (params.get('join') === '1') {
        params.delete('join');
        const rest = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : ''));
        if (!useAuthStore.getState().user) useAuthStore.getState().openAuth('register');
      }
    };
    init();
  }, [loadData, loadStats, refreshUser]);

  // A quick-order code opens the prices (and closing the session hides them):
  // the catalog is fetched again with or without it
  const isQuickSession = useQuickOrderStore((s) => s.isQuickSession);
  const quickSeen = useRef(isQuickSession);
  useEffect(() => {
    if (quickSeen.current === isQuickSession) return;
    quickSeen.current = isQuickSession;
    void loadData();
  }, [isQuickSession, loadData]);

  useEffect(() => {
    if (musicTracks.length > 0) {
      initMusic(musicTracks);
    }
  }, [musicTracks, initMusic]);

  return (
    <>
      <LoadingOverlay visible={loading} />
      {/* Subtle decorative background blobs */}
      <div className="bg-blob" style={{ width: 600, height: 600, top: '10%', left: '-5%', background: '#A3CEEF', animationDelay: '0s' }} />
      <div className="bg-blob" style={{ width: 500, height: 500, top: '60%', right: '-8%', background: '#BBD2EC', animationDelay: '-7s' }} />
      <div className="bg-blob" style={{ width: 400, height: 400, bottom: '5%', left: '30%', background: '#DFE9F5', animationDelay: '-14s' }} />
      <Header />
      {!isVipPage && <CartFAB />}
      <Routes>
        <Route path="/" element={
          <main className="w-full pt-[68px] max-sm:pt-14">
            <Hero />
            <DiceGameBanner />
            <Products />
            <Reviews />
          </main>
        } />
        <Route path="/forums" element={
          <Suspense fallback={<div className="pt-[68px] max-sm:pt-14 min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
            <main className="w-full pt-[68px] max-sm:pt-14">
              <ForumsPage />
            </main>
          </Suspense>
        } />
        <Route path="/vip" element={
          <Suspense fallback={<div className="pt-[68px] max-sm:pt-14 min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
            <VipCatalog />
          </Suspense>
        } />
        <Route path="/vip_forums" element={
          <Suspense fallback={<div className="pt-[68px] max-sm:pt-14 min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
            <main className="w-full pt-[68px] max-sm:pt-14">
              <VipForumsPage />
            </main>
          </Suspense>
        } />
        <Route path="/seller" element={
          <Suspense fallback={<div className="pt-[68px] max-sm:pt-14 min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
            <main className="w-full pt-[68px] max-sm:pt-14">
              <SellerDashboard />
            </main>
          </Suspense>
        } />
        <Route path="/orders" element={
          <Suspense fallback={<div className="pt-[68px] max-sm:pt-14 min-h-screen flex items-center justify-center"><div className="w-8 h-8 border-3 border-primary/30 border-t-primary rounded-full animate-spin" /></div>}>
            <main className="w-full pt-[68px] max-sm:pt-14">
              <OrdersPage />
            </main>
          </Suspense>
        } />
        <Route path="*" element={
          <Suspense fallback={null}>
            <NotFound />
          </Suspense>
        } />
      </Routes>
      <Footer />
      <Suspense fallback={null}>
        <JoinModal />
        <ForgotPassword />
        <CartSidebar />
        <OrderModal />
        <ProfileModal />
        <QuickOrderCodeModal />
        <QuickOrderCheckoutModal />
      </Suspense>
      <Notification />
      <MusicPrompt />
      <SupportWidget />
      <SupportChatModal />
      <ContactSellerSnackbar />
      {/* Under refsale.ru/kokonkoop the installable app is RefSale's */}
      {import.meta.env.BASE_URL === '/' && <><InstallPrompt /><SWUpdateToast /></>}
    </>
  );
}

export default App;
