import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Crown, ShoppingCart, Lock, ArrowLeft, Check, X, Minus, Plus, Trash2, Sparkles, Heart, TrendingDown, Gem, Search, Star, Globe, MapPin, ArrowRight } from 'lucide-react';
import { useAuthStore, useNotificationStore } from '../../store';
import { API_BASE } from '../../api/client';
import { formatPrice } from '../../utils/format';
import { Link } from 'react-router-dom';

interface VipProduct {
  id: number;
  name: string;
  price: number | null;
  description?: string;
  image_url?: string | null;
  is_available: boolean;
  category_id?: number | null;
  subcategory_id?: number | null;
  badge?: string | null;
}
interface Category { id: number; name: string; }
interface Subcategory { id: number; category_id: number; name: string; }

const vipBadges: Record<string, { label: string; icon: typeof Crown; colors: string }> = {
  tasty: { label: 'Вкусно', icon: Sparkles, colors: 'bg-orange-500 text-white' },
  profitable: { label: 'Выгодно', icon: TrendingDown, colors: 'bg-emerald-500 text-white' },
  healthy: { label: 'Полезно', icon: Heart, colors: 'bg-pink-500 text-white' },
  rare: { label: 'Редкое', icon: Gem, colors: 'bg-purple-500 text-white' },
};

export default function VipCatalog() {
  const { user } = useAuthStore();
  const show = useNotificationStore((s) => s.show);
  const [products, setProducts] = useState<VipProduct[]>([]);
  const [loading, setLoading] = useState(true);
  // Persist VIP cart in localStorage
  const [cart, setCart] = useState<Record<number, number>>(() => {
    try { const s = localStorage.getItem('vip_cart'); return s ? JSON.parse(s) : {}; } catch { return {}; }
  });
  useEffect(() => { localStorage.setItem('vip_cart', JSON.stringify(cart)); }, [cart]);
  const [selectedProduct, setSelectedProduct] = useState<VipProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'form'>('cart');
  const [orderForm, setOrderForm] = useState({ address: '', comment: '' });
  const [submitting, setSubmitting] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>('__aktual__');
  const [activeSubcategory, setActiveSubcategory] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => { window.scrollTo(0, 0); }, []);

  useEffect(() => {
    Promise.all([
      fetch(`${API_BASE}/api/vip/products`).then(r => r.json()),
      fetch(`${API_BASE}/api/data`).then(r => r.json()),
    ]).then(([prods, data]) => {
      setProducts(Array.isArray(prods) ? prods : []);
      if (data) {
        setCategories(data.categories || []);
        setSubcategories(data.subcategories || []);
      }
    }).catch(() => {}).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (user?.address) setOrderForm(prev => ({ ...prev, address: user.address || '' }));
  }, [user]);

  const addToCart = useCallback((product: VipProduct) => {
    setCart(prev => ({ ...prev, [product.id]: (prev[product.id] || 0) + 1 }));
    show(`"${product.name}" добавлен в корзину`, 'success');
  }, [show]);

  const removeFromCart = useCallback((id: number) => {
    setCart(prev => {
      const next = { ...prev };
      if (next[id] > 1) next[id]--;
      else delete next[id];
      return next;
    });
  }, []);

  const deleteFromCart = useCallback((id: number) => {
    setCart(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const cartTotal = Object.entries(cart).reduce((sum, [id, qty]) => {
    const p = products.find(x => x.id === Number(id));
    return sum + (p?.price || 0) * qty;
  }, 0);

  const cartCount = Object.values(cart).reduce((s, q) => s + q, 0);

  const cartItems = Object.entries(cart).map(([id, qty]) => {
    const p = products.find(x => x.id === Number(id));
    return { id: Number(id), name: p?.name || '', price: p?.price || 0, qty, image_url: p?.image_url };
  });

  const handleCheckout = async () => {
    if (!user || cartCount === 0 || !orderForm.address.trim()) return;
    setSubmitting(true);
    const items = cartItems.map(({ id, name, price, qty }) => ({ id, name, price, qty }));
    try {
      const res = await fetch(`${API_BASE}/api/vip/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: user.full_name,
          phone: user.phone,
          address: orderForm.address.trim(),
          comment: orderForm.comment.trim(),
          items,
          total: cartTotal,
          user_id: user.id,
        }),
      });
      if (res.ok) {
        show('VIP заказ оформлен!', 'success');
        setCart({});
        setCartOpen(false);
        setCheckoutStep('cart');
        setOrderForm(prev => ({ ...prev, comment: '' }));
      } else {
        const err = await res.json().catch(() => ({}));
        show((err as { error?: string }).error || 'Ошибка оформления заказа', 'error');
      }
    } catch {
      show('Ошибка сети', 'error');
    }
    setSubmitting(false);
  };

  useEffect(() => {
    document.body.style.overflow = (cartOpen || selectedProduct) ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [cartOpen, selectedProduct]);

  const availCount = products.filter(p => p.is_available !== false).length;

  // Filtered products by category/subcategory/search
  const filtered = useMemo(() => {
    let list = products.filter(p => p.is_available !== false);
    if (activeCategory && activeCategory !== '__aktual__') {
      list = list.filter(p => String(p.category_id) === activeCategory);
    }
    if (activeSubcategory) {
      list = list.filter(p => p.subcategory_id === activeSubcategory);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(p => p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
    }
    return list;
  }, [products, activeCategory, activeSubcategory, searchQuery]);

  const activeSubs = useMemo(() => {
    if (!activeCategory || activeCategory === '__aktual__') return [];
    return subcategories.filter(sc => String(sc.category_id) === activeCategory);
  }, [subcategories, activeCategory]);

  if (!user?.is_vip) {
    return (
      <div className="min-h-screen pt-[68px] max-sm:pt-14 flex items-center justify-center">
        <div className="text-center px-6 py-16">
          <Lock size={48} className="mx-auto mb-4 text-muted opacity-40" />
          <h2 className="text-xl font-bold text-text mb-2">VIP каталог</h2>
          <p className="text-muted mb-6">Доступен только для VIP участников кооператива</p>
          <Link to="/" className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-white rounded-lg text-sm font-semibold hover:bg-primary-light transition">
            <ArrowLeft size={16} /> На главную
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pt-[68px] max-sm:pt-14">
      <section className="max-w-[1280px] mx-auto px-5 py-8 max-sm:px-3 max-sm:py-5">

        {/* VIP Forums teaser — like regular ForumsTeaser with VIP gold styling */}
        <div className="mb-6">
          <div className="text-center mb-5">
            <span className="inline-block px-3.5 py-1 bg-yellow-100 text-yellow-700 rounded-full text-xs font-semibold tracking-wider uppercase mb-2">
              Сообщество
            </span>
            <h3 className="text-xl font-extrabold text-text max-sm:text-lg">Форум VIP кооператива</h3>
            <p className="text-xs text-muted mt-1">Общайтесь с VIP участниками, обсуждайте закупки и делитесь опытом</p>
          </div>

          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-col gap-3 max-w-md w-full max-sm:max-w-full">
              {/* Local forum — big top card */}
              <div className="flex flex-col items-center text-center gap-2 p-5 bg-white border-[1.5px] border-yellow-200 rounded-xl max-sm:p-3">
                <div className="w-11 h-11 bg-gradient-to-br from-amber-500 to-yellow-600 rounded-[10px] flex items-center justify-center text-white shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-text">Локальный VIP форум</div>
                  <div className="text-[11px] text-muted mt-0.5">Общайтесь с VIP соседями по адресу</div>
                </div>
              </div>
              {/* Bottom row: general + social */}
              <div className="grid grid-cols-2 gap-3 max-sm:gap-2">
                <div className="flex items-center gap-3 p-4 bg-white border-[1.5px] border-yellow-200 rounded-xl max-sm:p-2.5 max-sm:gap-2">
                  <div className="w-10 h-10 max-sm:w-8 max-sm:h-8 bg-gradient-to-br from-yellow-400 to-yellow-600 rounded-[10px] max-sm:rounded-lg flex items-center justify-center text-white shrink-0">
                    <Globe className="w-5 h-5 max-sm:w-4 max-sm:h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-text max-sm:text-[13px] max-sm:leading-tight">Общий</div>
                    <div className="text-[11px] text-muted max-sm:text-[10px] max-sm:leading-tight mt-0.5">Все VIP участники</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 bg-white border-[1.5px] border-yellow-200 rounded-xl max-sm:p-2.5 max-sm:gap-2">
                  <div className="w-10 h-10 max-sm:w-8 max-sm:h-8 bg-gradient-to-br from-amber-400 to-rose-400 rounded-[10px] max-sm:rounded-lg flex items-center justify-center text-white shrink-0">
                    <Heart className="w-5 h-5 max-sm:w-4 max-sm:h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-text max-sm:text-[13px] max-sm:leading-tight">Социальный</div>
                    <div className="text-[11px] text-muted max-sm:text-[10px] max-sm:leading-tight mt-0.5">Свободные темы</div>
                  </div>
                </div>
              </div>
            </div>
            <Link
              to="/vip_forums"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-xl text-sm font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(180,130,0,0.25)] transition-all"
            >
              Перейти к форумам
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>

        {/* Search bar */}
        <div className="relative mb-5">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Поиск VIP товаров..."
            className="w-full pl-11 pr-4 py-3 rounded-xl border-[1.5px] border-yellow-200 bg-white text-sm focus:outline-none focus:border-yellow-400 transition"
          />
        </div>

        {/* Category pills */}
        {(categories.length > 0 || availCount > 0) && (
          <div className="flex gap-2.5 mb-4 overflow-x-auto scrollbar-hide pb-1">
            <button
              onClick={() => { setActiveCategory('__aktual__'); setActiveSubcategory(null); }}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                activeCategory === '__aktual__'
                  ? 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 border-transparent shadow-[0_4px_20px_rgba(180,130,0,0.25)]'
                  : 'bg-white text-muted border-border hover:border-yellow-400 hover:text-yellow-700'
              }`}
            >
              <Star size={11} /> Актуальное
              <span className={`text-[11px] px-1.5 rounded-[10px] ${activeCategory === '__aktual__' ? 'bg-white/25' : 'bg-yellow-50 text-yellow-700'}`}>
                {availCount}
              </span>
            </button>
            {categories.filter(cat => products.some(p => p.is_available !== false && String(p.category_id) === String(cat.id))).length > 0 && (
            <button
              onClick={() => { setActiveCategory(null); setActiveSubcategory(null); }}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                !activeCategory
                  ? 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 border-transparent shadow-[0_4px_20px_rgba(180,130,0,0.25)]'
                  : 'bg-white text-muted border-border hover:border-yellow-400 hover:text-yellow-700'
              }`}
            >
              Все товары
              <span className={`text-[11px] px-1.5 rounded-[10px] ${!activeCategory ? 'bg-white/25' : 'bg-yellow-50 text-yellow-700'}`}>
                {products.length}
              </span>
            </button>
            )}
            {categories.filter(cat => products.some(p => p.is_available !== false && String(p.category_id) === String(cat.id))).map(cat => (
              <button
                key={cat.id}
                onClick={() => { setActiveCategory(String(cat.id)); setActiveSubcategory(null); }}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                  activeCategory === String(cat.id)
                    ? 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 border-transparent shadow-[0_4px_20px_rgba(180,130,0,0.25)]'
                    : 'bg-white text-muted border-border hover:border-yellow-400 hover:text-yellow-700'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        )}

        {/* Subcategory pills */}
        {activeSubs.length > 0 && (
          <div className="flex gap-2 mb-5 overflow-x-auto scrollbar-hide pb-1">
            <button
              onClick={() => setActiveSubcategory(null)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                !activeSubcategory ? 'bg-yellow-100 text-yellow-800 border-yellow-300' : 'bg-white text-muted border-border hover:border-yellow-300'
              }`}
            >
              Все
            </button>
            {activeSubs.map(sc => (
              <button
                key={sc.id}
                onClick={() => setActiveSubcategory(sc.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                  activeSubcategory === sc.id ? 'bg-yellow-100 text-yellow-800 border-yellow-300' : 'bg-white text-muted border-border hover:border-yellow-300'
                }`}
              >
                {sc.name}
              </button>
            ))}
          </div>
        )}

        {/* Products grid */}
        {loading ? (
          <div className="grid grid-cols-4 gap-5 max-xl:grid-cols-3 max-md:grid-cols-2 max-[480px]:grid-cols-2 max-sm:gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-border overflow-hidden animate-pulse">
                <div className="w-full pt-[70%] bg-gray-100" />
                <div className="p-4 space-y-3 max-sm:p-3">
                  <div className="h-4 bg-gray-100 rounded w-3/4" />
                  <div className="h-3 bg-gray-100 rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-muted">
            <Crown size={48} className="mx-auto mb-3 opacity-30" />
            <p className="text-[15px]">{searchQuery ? 'Ничего не найдено' : 'VIP каталог пока пуст'}</p>
            <p className="text-[13px] mt-1">{searchQuery ? 'Попробуйте изменить запрос' : 'Скоро здесь появятся эксклюзивные товары'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-5 max-xl:grid-cols-3 max-md:grid-cols-2 max-[480px]:grid-cols-2 max-sm:gap-3">
            {filtered.map((product, i) => {
              const inCart = (cart[product.id] || 0) > 0;
              const badge = product.badge ? vipBadges[product.badge] : null;
              return (
                <motion.div
                  key={product.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: Math.min(i * 0.03, 0.15), ease: 'easeOut' }}
                  onClick={() => setSelectedProduct(product)}
                  className="bg-white rounded-xl border-[1.5px] border-border overflow-hidden flex flex-col relative shadow-sm hover:-translate-y-1.5 hover:shadow-xl hover:border-yellow-300/60 transition-all duration-300 cursor-pointer"
                >
                  {/* VIP badge with icon */}
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase z-[2] bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 shadow-sm flex items-center gap-1">
                    <Crown size={11} /> VIP
                  </span>

                  {/* Product badge */}
                  {badge && (
                    <span className={`absolute top-3 right-3 px-2 py-0.5 rounded-full text-[10px] font-bold z-[2] flex items-center gap-1 ${badge.colors}`}>
                      <badge.icon size={10} /> {badge.label}
                    </span>
                  )}

                  {/* Image — same ratio as regular cards */}
                  <div className="w-full pt-[70%] relative bg-bg overflow-hidden">
                    {product.image_url ? (
                      <img src={product.image_url} alt={product.name} className="absolute inset-0 w-full h-full object-cover" loading="lazy" />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-5xl text-border">📷</div>
                    )}
                  </div>

                  {/* Body — matches regular card structure */}
                  <div className="p-4 flex-1 flex flex-col gap-2 max-sm:p-3">
                    <div className="text-[15px] font-bold text-text leading-snug max-sm:text-[13px] hover:text-amber-700 transition-colors line-clamp-2">{product.name}</div>
                    {product.description && (
                      <div className="text-[13px] text-muted leading-relaxed line-clamp-2">{product.description}</div>
                    )}
                    <div className="flex-1" />
                    <div className="flex items-center justify-between gap-2.5 mt-auto pt-3 border-t border-border max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
                      <div className="text-lg font-extrabold text-primary max-sm:text-base">{formatPrice(product.price)}</div>
                      {inCart ? (
                        <button onClick={e => { e.stopPropagation(); removeFromCart(product.id); }} className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-gradient-to-br from-amber-500 to-amber-700 text-white border-none rounded-lg text-[13px] font-bold cursor-pointer transition-all whitespace-nowrap max-sm:w-full">
                          <Check size={14} /> В корзине
                        </button>
                      ) : (
                        <button onClick={e => { e.stopPropagation(); addToCart(product); }} className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 border-none rounded-lg text-[13px] font-bold cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(180,130,0,0.25)] transition-all whitespace-nowrap max-sm:w-full">
                          <ShoppingCart size={14} /> В корзину
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Floating bottom bar when cart has items (no FAB cart button) */}
        {cartCount > 0 && !cartOpen && (
          <motion.div
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[1200] bg-white rounded-2xl shadow-2xl border border-yellow-200 px-5 py-3.5 flex items-center gap-4 max-sm:w-[calc(100%-1.5rem)] max-sm:px-4 max-sm:gap-3"
          >
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center text-white shrink-0">
                <Crown size={16} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-text">{cartCount} товар(ов)</div>
                <div className="text-base font-extrabold text-primary">{formatPrice(cartTotal)}</div>
              </div>
            </div>
            <button
              onClick={() => { setCartOpen(true); setCheckoutStep('cart'); }}
              className="px-5 py-2.5 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-xl text-sm font-bold cursor-pointer hover:shadow-lg transition-all shrink-0 max-sm:px-4 max-sm:text-xs"
            >
              Оформить
            </button>
          </motion.div>
        )}

        {/* Cart sidebar / checkout modal */}
        <AnimatePresence>
          {cartOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/40 z-[2000] backdrop-blur-sm"
                onClick={() => { setCartOpen(false); setCheckoutStep('cart'); }}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-[2001] flex items-center justify-center p-4"
                onClick={() => { setCartOpen(false); setCheckoutStep('cart'); }}
              >
              <div className="bg-white rounded-2xl w-full max-w-[520px] max-h-[90vh] shadow-2xl flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-gradient-to-r from-yellow-50 to-yellow-100/50">
                  <div className="flex items-center gap-2">
                    <Crown size={18} className="text-yellow-600" />
                    <span className="font-bold text-[15px] text-text">
                      {checkoutStep === 'cart' ? 'VIP Корзина' : 'Оформление заказа'}
                    </span>
                  </div>
                  <button onClick={() => { setCartOpen(false); setCheckoutStep('cart'); }} className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-muted hover:text-text transition cursor-pointer">
                    <X size={16} />
                  </button>
                </div>

                {checkoutStep === 'cart' ? (
                  <>
                    <div className="flex-1 overflow-y-auto p-4 space-y-3">
                      {cartItems.length === 0 ? (
                        <div className="text-center py-12 text-muted">
                          <ShoppingCart size={40} className="mx-auto mb-3 opacity-30" />
                          <p className="text-sm">Корзина пуста</p>
                        </div>
                      ) : (
                        cartItems.map(item => (
                          <div key={item.id} className="flex gap-3 p-3 rounded-xl bg-gray-50 border border-border">
                            <div className="w-16 h-16 rounded-lg overflow-hidden bg-white shrink-0">
                              {item.image_url ? (
                                <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-2xl text-border">📷</div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <h4 className="text-[13px] font-semibold text-text leading-snug line-clamp-2">{item.name}</h4>
                              <div className="text-[13px] font-bold text-primary mt-1">{formatPrice(item.price * item.qty)}</div>
                              <div className="flex items-center gap-2 mt-1.5">
                                <button onClick={() => removeFromCart(item.id)} className="w-6 h-6 rounded-full bg-white border border-border flex items-center justify-center text-muted hover:text-text cursor-pointer"><Minus size={12} /></button>
                                <span className="text-sm font-bold min-w-[20px] text-center">{item.qty}</span>
                                <button onClick={() => addToCart(products.find(p => p.id === item.id)!)} className="w-6 h-6 rounded-full bg-white border border-border flex items-center justify-center text-muted hover:text-text cursor-pointer"><Plus size={12} /></button>
                                <button onClick={() => deleteFromCart(item.id)} className="ml-auto w-6 h-6 rounded-full flex items-center justify-center text-muted hover:text-red-500 cursor-pointer"><Trash2 size={12} /></button>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    {cartItems.length > 0 && (
                      <div className="border-t border-border p-4 space-y-3 bg-white">
                        <div className="flex justify-between items-center">
                          <span className="text-sm text-muted">Итого:</span>
                          <span className="text-xl font-extrabold text-primary">{formatPrice(cartTotal)}</span>
                        </div>
                        <button
                          onClick={() => setCheckoutStep('form')}
                          className="w-full py-3 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-xl text-sm font-bold cursor-pointer hover:shadow-lg transition-all"
                        >
                          Перейти к оформлению
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex-1 overflow-y-auto p-5 space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-muted mb-1.5">Имя</label>
                        <div className="px-3.5 py-2.5 bg-gray-50 border border-border rounded-lg text-sm text-text">{user?.full_name}</div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-muted mb-1.5">Телефон</label>
                        <div className="px-3.5 py-2.5 bg-gray-50 border border-border rounded-lg text-sm text-text">{user?.phone}</div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-muted mb-1.5">Адрес доставки *</label>
                        <input
                          type="text"
                          value={orderForm.address}
                          onChange={e => setOrderForm(prev => ({ ...prev, address: e.target.value }))}
                          placeholder="Введите адрес"
                          className="w-full px-3.5 py-2.5 border border-border rounded-lg text-sm focus:outline-none focus:border-yellow-500"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-muted mb-1.5">Комментарий</label>
                        <textarea
                          value={orderForm.comment}
                          onChange={e => setOrderForm(prev => ({ ...prev, comment: e.target.value }))}
                          placeholder="Пожелания к заказу..."
                          rows={3}
                          className="w-full px-3.5 py-2.5 border border-border rounded-lg text-sm resize-none focus:outline-none focus:border-yellow-500"
                        />
                      </div>
                      <div className="bg-yellow-50 rounded-xl p-4 border border-yellow-200">
                        <div className="text-xs font-bold text-yellow-700 mb-2">Состав заказа:</div>
                        {cartItems.map(item => (
                          <div key={item.id} className="flex justify-between text-[12px] text-text py-0.5">
                            <span className="truncate mr-2">{item.name} x{item.qty}</span>
                            <span className="font-semibold shrink-0">{formatPrice(item.price * item.qty)}</span>
                          </div>
                        ))}
                        <div className="flex justify-between text-sm font-bold text-text mt-2 pt-2 border-t border-yellow-200">
                          <span>Итого:</span>
                          <span className="text-primary">{formatPrice(cartTotal)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="border-t border-border p-4 space-y-2 bg-white">
                      <button
                        onClick={handleCheckout}
                        disabled={submitting || !orderForm.address.trim()}
                        className="w-full py-3 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-xl text-sm font-bold cursor-pointer hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {submitting ? 'Оформляем...' : 'Оформить VIP заказ'}
                      </button>
                      <button
                        onClick={() => setCheckoutStep('cart')}
                        className="w-full py-2.5 bg-gray-100 text-muted rounded-xl text-sm font-semibold cursor-pointer hover:bg-gray-200 transition"
                      >
                        Назад к корзине
                      </button>
                    </div>
                  </>
                )}
              </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Product detail modal */}
        <AnimatePresence>
          {selectedProduct && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/55 p-4"
              onClick={() => setSelectedProduct(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl relative"
                onClick={e => e.stopPropagation()}
              >
                <button onClick={() => setSelectedProduct(null)} className="absolute top-4 right-4 w-8 h-8 bg-white/80 backdrop-blur rounded-full flex items-center justify-center text-muted hover:text-danger transition z-10 cursor-pointer">
                  <X size={16} />
                </button>
                {selectedProduct.image_url ? (
                  <img src={selectedProduct.image_url} alt={selectedProduct.name} className="w-full h-64 max-sm:h-48 object-cover rounded-t-2xl" />
                ) : (
                  <div className="w-full h-48 bg-bg flex items-center justify-center text-6xl text-border rounded-t-2xl">📷</div>
                )}
                <div className="p-6 max-sm:p-4">
                  <div className="flex items-center gap-2 flex-wrap mb-3">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800">
                      <Crown size={12} /> VIP
                    </span>
                    {selectedProduct.badge && vipBadges[selectedProduct.badge] && (() => {
                      const b = vipBadges[selectedProduct.badge!];
                      return (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${b.colors}`}>
                          <b.icon size={11} /> {b.label}
                        </span>
                      );
                    })()}
                  </div>
                  <h2 className="text-xl font-bold text-text mb-2 max-sm:text-lg">{selectedProduct.name}</h2>
                  {selectedProduct.description && (
                    <p className="text-[13px] text-muted leading-relaxed mb-4">{selectedProduct.description}</p>
                  )}
                  <div className="flex items-center justify-between gap-3 pt-4 border-t border-border">
                    <div className="text-2xl font-extrabold text-primary max-sm:text-xl">{formatPrice(selectedProduct.price)}</div>
                    <button
                      onClick={() => { addToCart(selectedProduct); setSelectedProduct(null); }}
                      className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-lg text-sm font-bold cursor-pointer hover:-translate-y-0.5 transition-all max-sm:px-4 max-sm:text-xs"
                    >
                      <ShoppingCart size={15} /> В корзину
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </section>
    </div>
  );
}
