import { useEffect, lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { useAppStore, useAuthStore, useMusicStore } from './store';
import Header from './components/layout/Header';
import Footer from './components/layout/Footer';
import JoinBar from './components/layout/JoinBar';
import Hero from './components/sections/Hero';
import ForumsTeaser from './components/sections/ForumsTeaser';
import Products from './components/sections/Products';
import Features from './components/sections/Features';
import Reviews from './components/sections/Reviews';
import LoadingOverlay from './components/ui/LoadingOverlay';
import Notification from './components/ui/Notification';
import CartFAB from './components/cart/CartFAB';
import MusicPrompt from './components/music/MusicPrompt';

const AuthModal = lazy(() => import('./components/auth/AuthModal'));
const ForgotPassword = lazy(() => import('./components/auth/ForgotPassword'));
const CartSidebar = lazy(() => import('./components/cart/CartSidebar'));
const OrderModal = lazy(() => import('./components/order/OrderModal'));
const ProfileModal = lazy(() => import('./components/profile/ProfileModal'));
const ForumsPage = lazy(() => import('./components/sections/ForumsPage'));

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
      {/* Subtle decorative background blobs */}
      <div className="bg-blob" style={{ width: 600, height: 600, top: '10%', left: '-5%', background: '#2E7D32', animationDelay: '0s' }} />
      <div className="bg-blob" style={{ width: 500, height: 500, top: '60%', right: '-8%', background: '#1565C0', animationDelay: '-7s' }} />
      <div className="bg-blob" style={{ width: 400, height: 400, bottom: '5%', left: '30%', background: '#43A047', animationDelay: '-14s' }} />
      <Header />
      <CartFAB />
      <Routes>
        <Route path="/" element={
          <main className="w-full pt-[68px] max-sm:pt-14">
            <Hero />
            <ForumsTeaser />
            <Products />
            <Features />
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
      </Routes>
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
      <MusicPrompt />
    </>
  );
}

export default App;
