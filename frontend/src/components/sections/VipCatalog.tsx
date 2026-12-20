import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Crown, ShoppingCart, Lock, ArrowLeft, Check, X, Minus, Plus, Trash2, Sparkles, Heart, TrendingDown, Gem, Search, Star, Globe, MapPin, ArrowRight, CreditCard, ChevronRight, Truck, Clock, Package, MessageCircle, Maximize2 } from 'lucide-react';
import Lightbox from '../ui/Lightbox';
import { useSupportStore } from '../../store/support';
import { useAuthStore, useNotificationStore } from '../../store';
import { API_BASE } from '../../api/client';
import { formatPrice } from '../../utils/format';
import { Link } from 'react-router-dom';
import useScrollLock from '../../hooks/useScrollLock';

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
  supplier_id?: number | null;
  is_adult?: boolean;
  product_type?: string;
  box_size?: number | null;
  pack_quantity?: number | null;
  pack_weight_kg?: number | null;
  gallery_urls?: string | string[] | null;
  is_seller_product?: boolean;
  seller_name?: string | null;
}
interface Category { id: number; name: string; }
interface Supplier { id: number; name: string; delivery_day?: string; assembly_date?: string; }

/** Main image plus any gallery photos, deduplicated. */
function productImages(p: VipProduct): string[] {
  const urls: string[] = [];
  if (p.image_url) urls.push(p.image_url);
  let gallery: unknown = p.gallery_urls;
  if (typeof gallery === 'string') {
    try { gallery = JSON.parse(gallery); } catch { gallery = []; }
  }
  if (Array.isArray(gallery)) {
    for (const g of gallery) if (typeof g === 'string' && g && !urls.includes(g)) urls.push(g);
  }
  return urls;
}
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
  const [vipSubscriptions, setVipSubscriptions] = useState<any[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>('__aktual__');
  const [activeSubcategory, setActiveSubcategory] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [zoomImages, setZoomImages] = useState<string[] | null>(null);
  const openSupport = useSupportStore((s) => s.open);

  useEffect(() => { window.scrollTo(0, 0); }, []);

  useEffect(() => {
    Promise.all([
      fetch(`${API_BASE}/api/vip/products`).then(r => r.json()),
      fetch(`${API_BASE}/api/data`).then(r => r.json()),
      fetch(`${API_BASE}/api/vip/subscriptions`).then(r => r.json()).catch(() => []),
    ]).then(([prods, data, vipSubs]) => {
      setProducts(Array.isArray(prods) ? prods : []);
      if (data) {
        setCategories(data.categories || []);
        setSubcategories(data.subcategories || []);
        setSuppliers(data.suppliers || []);
      }
      setVipSubscriptions(Array.isArray(vipSubs) ? vipSubs : []);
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

  // Map to store subscription metadata for cart items with negative IDs
  const subMetaMap = useMemo(() => {
    const map: Record<number, { name: string; price: number; image_url?: string }> = {};
    vipSubscriptions.forEach((s: any) => {
      map[-s.id] = { name: `VIP Подписка: ${s.name}`, price: s.price || 0, image_url: s.image_url };
    });
    return map;
  }, [vipSubscriptions]);

  const cartTotal = Object.entries(cart).reduce((sum, [id, qty]) => {
    const numId = Number(id);
    // Products array can now contain negative IDs (VIP-seller items) as well,
    // so we look it up unconditionally and only fall back to the subscription
    // meta map if we can't find a matching product.
    const p = products.find(x => x.id === numId);
    const price = p?.price || subMetaMap[numId]?.price || 0;
    return sum + price * qty;
  }, 0);

  const cartCount = Object.values(cart).reduce((s, q) => s + q, 0);

  const cartItems = Object.entries(cart).map(([id, qty]) => {
    const numId = Number(id);
    const p = products.find(x => x.id === numId);
    const sub = subMetaMap[numId];
    return { id: numId, name: p?.name || sub?.name || '', price: p?.price || sub?.price || 0, qty, image_url: p?.image_url || sub?.image_url };
  });

  const handleCheckout = async () => {
    if (!user || cartCount === 0 || !orderForm.address.trim()) return;
    setSubmitting(true);
    // A subscription plan sits in the cart as -plan.id, like seller goods: mark it so the server
    // prices it as a subscription and puts it in the VIP order.
    const items = cartItems.map(({ id, name, price, qty }) => (
      id < 0 && subMetaMap[id] && !products.some(p => p.id === id)
        ? { id, name, price, qty: 1, subscription_id: -id }
        : { id, name, price, qty }
    ));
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

  useScrollLock(cartOpen || !!selectedProduct);

  const [selectedSubPlan, setSelectedSubPlan] = useState<any>(null);
  const availCount = products.filter(p => p.is_available !== false).length;

  // Filtered products by category/subcategory/search
  const filtered = useMemo(() => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return products.filter(p => p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
    }
    if (activeCategory === '__subscriptions__') return [];
    if (activeCategory === '__aktual__' && activeSubcategory === -999) return [];
    let list = products.filter(p => p.is_available !== false);
    if (activeCategory && activeCategory !== '__aktual__') {
      list = list.filter(p => String(p.category_id) === activeCategory);
    }
    if (activeSubcategory && activeSubcategory > 0) {
      list = list.filter(p => p.subcategory_id === activeSubcategory);
    }
    return list;
  }, [products, activeCategory, activeSubcategory, searchQuery]);

  const showVipSubPlans = activeCategory === '__subscriptions__' || (activeCategory === '__aktual__' && activeSubcategory === -999);

  const activeSubs = useMemo(() => {
    if (activeCategory === '__aktual__') {
      const availProducts = products.filter(p => p.is_available !== false);
      const subPills: { id: number; category_id: number; name: string }[] = [];
      if (vipSubscriptions.length > 0) {
        subPills.push({ id: -999, category_id: -999, name: 'Подписки' });
      }
      for (const cat of categories) {
        if (availProducts.some(p => String(p.category_id) === String(cat.id))) {
          subPills.push({ id: -cat.id, category_id: cat.id, name: cat.name });
        }
      }
      return subPills;
    }
    if (!activeCategory || activeCategory === '__subscriptions__') return [];
    return subcategories.filter(sc => String(sc.category_id) === activeCategory);
  }, [subcategories, activeCategory, products, categories, vipSubscriptions]);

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
            {vipSubscriptions.length > 0 && (
              <button
                onClick={() => { setActiveCategory('__subscriptions__'); setActiveSubcategory(null); }}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                  activeCategory === '__subscriptions__'
                    ? 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 border-transparent shadow-[0_4px_20px_rgba(180,130,0,0.25)]'
                    : 'bg-white text-muted border-border hover:border-yellow-400 hover:text-yellow-700'
                }`}
              >
                <CreditCard size={11} /> Подписки
                <span className={`text-[11px] px-1.5 rounded-[10px] ${activeCategory === '__subscriptions__' ? 'bg-white/25' : 'bg-yellow-50 text-yellow-700'}`}>
                  {vipSubscriptions.length}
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

        {/* VIP Subscription Plans — shown when Подписки category/subcategory is active */}
        {showVipSubPlans && vipSubscriptions.length > 0 && (
          <div className="grid grid-cols-3 gap-5 max-md:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3 mb-8">
            {vipSubscriptions.map((plan: any) => (
              <div key={plan.id} onClick={() => setSelectedSubPlan(plan)} className="bg-white border-[1.5px] border-yellow-200 rounded-2xl overflow-hidden flex flex-col hover:border-yellow-400 hover:shadow-[0_4px_20px_rgba(180,130,0,0.12)] transition-all cursor-pointer">
                {plan.image_url && (
                  <div className="w-full h-56 bg-yellow-50 overflow-hidden">
                    <img src={plan.image_url} alt={plan.name} className="w-full h-full object-contain" />
                  </div>
                )}
                <div className="p-5 flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    {!plan.image_url && (
                      <div className="w-11 h-11 bg-gradient-to-br from-yellow-400 to-yellow-600 rounded-xl flex items-center justify-center text-white shrink-0">
                        <CreditCard size={20} />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[15px] font-bold text-text truncate">{plan.name}</div>
                      <div className="text-xs text-muted">{plan.duration_days} дней</div>
                    </div>
                  </div>
                  <button onClick={() => setSelectedSubPlan(plan)} className="flex items-center gap-1 text-[13px] text-yellow-600 font-semibold hover:text-yellow-800 transition-colors cursor-pointer bg-transparent border-none p-0 self-start">
                    Подробнее <ChevronRight size={14} />
                  </button>
                  <div className="flex items-center justify-between mt-auto pt-3 border-t border-yellow-100">
                    <div className="text-lg font-extrabold text-yellow-700">{formatPrice(plan.price)}</div>
                    {(cart[-plan.id] || 0) > 0 ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); removeFromCart(-plan.id); }}
                        className="px-4 py-2 bg-gradient-to-br from-amber-500 to-amber-700 text-white rounded-lg text-[13px] font-bold border-none cursor-pointer transition-all flex items-center gap-1.5"
                      >
                        <Check size={14} /> В корзине
                      </button>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart({ id: -plan.id, name: `VIP Подписка: ${plan.name}`, price: plan.price, description: plan.description || `${plan.duration_days} дней`, image_url: plan.image_url, is_available: true } as any);
                        }}
                        className="px-4 py-2 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-lg text-[13px] font-bold border-none cursor-pointer hover:shadow-md transition-all flex items-center gap-1.5"
                      >
                        <ShoppingCart size={14} /> В корзину
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Products grid — hidden when subscription plans are showing */}
        {!showVipSubPlans && (loading ? (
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
                      <img src={product.image_url} alt={product.name} className={`absolute inset-0 w-full h-full object-contain ${product.is_adult ? 'blur-lg' : ''}`} loading="lazy" />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-5xl text-border">📷</div>
                    )}
                    {product.is_adult && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                        <span className="text-white text-sm font-bold bg-red-600/80 px-3 py-1 rounded-full">18+</span>
                      </div>
                    )}
                  </div>

                  {/* Body — matches regular card structure */}
                  <div className="p-4 flex-1 flex flex-col gap-1 max-sm:p-3">
                    <div className="text-[15px] font-bold text-text leading-snug max-sm:text-[13px] hover:text-amber-700 transition-colors line-clamp-2">{product.name}</div>
                    <div className="flex-1" />
                    {(() => {
                      const sup = suppliers.find(x => x.id === product.supplier_id);
                      if (!sup) return null;
                      return (
                        <div className="flex flex-col gap-0.5 mt-0.5">
                          {sup.delivery_day && (
                            <div className="flex items-center gap-1.5 text-[11px] max-sm:text-[9px] text-muted">
                              <Truck size={10} className="text-amber-600" /> Доставка: {sup.delivery_day}
                            </div>
                          )}
                          {sup.assembly_date && (
                            <div className="flex items-center gap-1.5 text-[11px] max-sm:text-[9px] font-semibold text-secondary">
                              <Clock size={10} /> Сборка: {sup.assembly_date}!
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {product.product_type === 'box' && product.box_size && (
                      <div className="flex items-center gap-1.5 text-[11px] max-sm:text-[9px] font-semibold text-blue-700 bg-blue-50 rounded-md px-2 py-1 mt-1">
                        <Package size={10} /> Коробка — {product.box_size} шт.
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2.5 mt-auto pt-3 border-t border-border max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
                      <div>
                        <div className="text-base font-extrabold text-primary leading-tight">
                          {formatPrice(product.price)}
                          {(product as any).pack_quantity && (
                            <span className="text-[10px] max-sm:text-[9px] text-muted font-medium ml-1">/ {(product as any).pack_quantity} уп{(product as any).pack_weight_kg ? ` — ${String((product as any).pack_weight_kg).replace('.', ',')} кг` : ''}</span>
                          )}
                        </div>
                      </div>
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
        ))}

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
                {(() => {
                  const imgs = productImages(selectedProduct);
                  if (!imgs.length) {
                    return <div className="w-full h-48 bg-bg flex items-center justify-center text-6xl text-border rounded-t-2xl">📷</div>;
                  }
                  return (
                    <div className="relative w-full h-64 max-sm:h-48 bg-bg rounded-t-2xl overflow-hidden">
                      {/* object-contain so tall photos aren't cropped; click zooms */}
                      <img
                        src={imgs[0]}
                        alt={selectedProduct.name}
                        onClick={() => setZoomImages(imgs)}
                        className={`w-full h-full object-contain cursor-zoom-in ${selectedProduct.is_adult ? 'blur-lg' : ''}`}
                      />
                      <button
                        onClick={() => setZoomImages(imgs)}
                        aria-label="Открыть фото"
                        className="absolute top-2 left-2 w-8 h-8 rounded-full bg-white/85 backdrop-blur flex items-center justify-center text-text hover:bg-white transition-all cursor-pointer shadow-md border-none"
                      >
                        <Maximize2 size={15} />
                      </button>
                      {imgs.length > 1 && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/55 text-white text-[11px] font-semibold">
                          {imgs.length} фото
                        </span>
                      )}
                    </div>
                  );
                })()}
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
                  {(() => {
                    const sup = suppliers.find(x => x.id === selectedProduct.supplier_id);
                    if (!sup) return null;
                    return (
                      <div className="flex flex-col gap-1.5 text-sm text-muted mb-4 bg-bg rounded-lg p-3">
                        <div className="flex items-center gap-2">
                          <Truck size={14} className="text-amber-600" />
                          <span className="font-medium text-text">{sup.name}</span>
                        </div>
                        {sup.delivery_day && <div className="pl-[22px]">Доставка: {sup.delivery_day}</div>}
                        {sup.assembly_date && <div className="pl-[22px] font-semibold text-secondary">Сборка: {sup.assembly_date}!</div>}
                      </div>
                    );
                  })()}
                  {selectedProduct.product_type === 'box' && selectedProduct.box_size && (
                    <div className="text-xs font-semibold px-3 py-2 rounded-lg mb-3 bg-blue-50 text-blue-700 flex items-center gap-2">
                      <Package size={14} /> Коробочный товар — {selectedProduct.box_size} шт. в коробке
                    </div>
                  )}
                  {selectedProduct.seller_name && (
                    <div className="text-[12px] text-muted mb-3">Продавец: <span className="font-semibold text-text">{selectedProduct.seller_name}</span></div>
                  )}
                  <div className="flex items-center justify-between gap-3 pt-4 border-t border-border">
                    <div className="text-2xl font-extrabold text-primary max-sm:text-xl">
                      {formatPrice(selectedProduct.price)}
                      {selectedProduct.pack_quantity && (
                        <span className="text-[11px] text-muted font-medium ml-1.5">/ {selectedProduct.pack_quantity} уп{selectedProduct.pack_weight_kg ? ` — ${String(selectedProduct.pack_weight_kg).replace('.', ',')} кг` : ''}</span>
                      )}
                    </div>
                    <button
                      onClick={() => { addToCart(selectedProduct); setSelectedProduct(null); }}
                      className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-lg text-sm font-bold cursor-pointer hover:-translate-y-0.5 transition-all max-sm:px-4 max-sm:text-xs"
                    >
                      <ShoppingCart size={15} /> В корзину
                    </button>
                  </div>
                  {/* Members-only, same rule as the main catalog */}
                  {user && (
                    <button
                      onClick={() => { setSelectedProduct(null); openSupport({ startInNew: true }); }}
                      className="w-full mt-3 flex items-center justify-center gap-1.5 py-2.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg text-[13px] font-semibold cursor-pointer hover:bg-amber-100 transition-all"
                    >
                      <MessageCircle size={15} /> Связаться с продавцом
                    </button>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {zoomImages && (
          <Lightbox images={zoomImages} onClose={() => setZoomImages(null)} />
        )}

        {/* VIP Subscription detail modal */}
        <AnimatePresence>
          {selectedSubPlan && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/55 p-4"
              onClick={() => setSelectedSubPlan(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                className="bg-white rounded-2xl max-w-lg w-full max-h-[85vh] overflow-hidden shadow-2xl relative flex flex-col"
                onClick={e => e.stopPropagation()}
              >
                <button onClick={() => setSelectedSubPlan(null)} className="absolute top-3 right-3 z-10 w-8 h-8 bg-black/20 backdrop-blur-sm rounded-full flex items-center justify-center text-white hover:bg-black/40 transition-colors cursor-pointer">
                  <X size={16} />
                </button>
                {selectedSubPlan.image_url ? (
                  <div className="relative shrink-0 bg-yellow-50">
                    <img src={selectedSubPlan.image_url} alt={selectedSubPlan.name} className="w-full h-[220px] object-contain" />
                    <div className="px-5 py-3 bg-white border-b border-border">
                      <h2 className="text-xl font-extrabold text-text">{selectedSubPlan.name}</h2>
                      <div className="mt-1 flex items-center gap-2 text-yellow-600 text-sm font-medium">
                        <CreditCard size={13} /> VIP Подписка
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative h-[140px] bg-gradient-to-br from-yellow-400 via-yellow-500 to-amber-600 flex flex-col items-center justify-center text-white px-6 shrink-0">
                    <Crown size={32} className="mb-2 drop-shadow-lg" />
                    <h2 className="text-xl font-extrabold text-center drop-shadow-sm">{selectedSubPlan.name}</h2>
                    <div className="mt-1.5 flex items-center gap-2 text-white/80 text-sm font-medium">
                      <CreditCard size={13} /> VIP Подписка
                    </div>
                  </div>
                )}
                <div className="flex-1 overflow-y-auto p-6" style={{ overscrollBehavior: 'contain' }}>
                  <div className="flex items-center justify-between mb-5 pb-4 border-b border-border">
                    <div>
                      <div className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Стоимость</div>
                      <div className="text-2xl font-extrabold text-yellow-700">{formatPrice(selectedSubPlan.price)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs text-muted font-semibold uppercase tracking-wider mb-1">Длительность</div>
                      <div className="text-lg font-bold text-text">{selectedSubPlan.duration_days} дней</div>
                    </div>
                  </div>
                  {selectedSubPlan.description && (
                    <div className="mb-5">
                      <div className="text-xs font-semibold text-muted uppercase tracking-wider mb-2">Описание</div>
                      <p className="text-[14px] text-text leading-relaxed">{selectedSubPlan.description}</p>
                    </div>
                  )}
                </div>
                <div className="p-5 border-t border-border bg-gray-50/50">
                  <button
                    onClick={() => {
                      addToCart({ id: -selectedSubPlan.id, name: `VIP Подписка: ${selectedSubPlan.name}`, price: selectedSubPlan.price, description: selectedSubPlan.description || `${selectedSubPlan.duration_days} дней`, image_url: selectedSubPlan.image_url, is_available: true } as any);
                      setSelectedSubPlan(null);
                    }}
                    className="w-full py-3 bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800 rounded-xl text-sm font-bold cursor-pointer hover:shadow-lg transition-all flex items-center justify-center gap-2"
                  >
                    <ShoppingCart size={16} /> Добавить в корзину
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

      </section>
    </div>
  );
}
