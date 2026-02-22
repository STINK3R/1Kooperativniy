import { useEffect, lazy, Suspense } from 'react';
import { useAppStore, useAuthStore, useMusicStore } from './store';
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import JoinBar from './components/layout/JoinBar';
import Hero from './components/sections/Hero';
import Forums from './components/sections/Forums';
import Products from './components/sections/Products';
import Features from './components/sections/Features';
import Reviews from './components/sections/Reviews';
import LoadingOverlay from './components/ui/LoadingOverlay';
import Notification from './components/ui/Notification';

const AuthModal = lazy(() => import('./components/auth/AuthModal'));
const ForgotPassword = lazy(() => import('./components/auth/ForgotPassword'));
const CartSidebar = lazy(() => import('./components/cart/CartSidebar'));
const OrderModal = lazy(() => import('./components/order/OrderModal'));
const ProfileModal = lazy(() => import('./components/profile/ProfileModal'));

function App() {
  const { loading, loadData, loadTurnover, musicTracks } = useAppStore();
  const { refreshUser } = useAuthStore();
  const initMusic = useMusicStore((s) => s.init);

  useEffect(() => {
    const init = async () => {
      await loadData();
      loadTurnover();
      refreshUser();
    };
    init();
  }, [loadData, loadTurnover, refreshUser]);

  useEffect(() => {
    if (musicTracks.length > 0) {
      initMusic(musicTracks);
    }
  }, [musicTracks, initMusic]);

  return (
    <>
      <LoadingOverlay visible={loading} />
      <Header />
      <main className="w-full pt-[68px] max-sm:pt-14">
        <Hero />
        <Forums />
        <Products />
        <Features />
        <Reviews />
      </main>
      <Footer />
      <JoinBar />
      <Suspense fallback={null}>
        <AuthModal />
        <ForgotPassword />
        <CartSidebar />
        <OrderModal />
        <ProfileModal />
      </Suspense>
      <Notification />
    </>
  );
}

export default App;
