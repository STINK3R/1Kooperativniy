import { useState, useMemo, useRef, useEffect, useCallback, memo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, Star, ChevronDown, ChevronRight, Lock, UserPlus, ShoppingCart, Check, Clock, Truck, Package, X, AlertTriangle, CreditCard, MessageCircle, Maximize2 } from 'lucide-react';
import Lightbox from '../ui/Lightbox';
import SubscriptionDetailModal from './SubscriptionDetail';
import { useAppStore, useAuthStore, useCartStore, useNotificationStore, useQuickOrderStore } from '../../store';
import { useSupportStore } from '../../store/support';
import { formatPrice, getBadgePriority } from '../../utils/format';
import { API_BASE, fetchUserSubscriptions, uploadFile } from '../../api/client';
import type { ProductSubscription } from '../../api/client';
import type { Product, Supplier, UserSubscription } from '../../types';
import useScrollLock from '../../hooks/useScrollLock';

const PRODUCTS_PER_LOAD = 8;

export default function Products() {
  const { products, categories, subcategories, suppliers, loading: appLoading } = useAppStore();
  const { user, openAuth } = useAuthStore();
  const { items: cartItems, addItem, removeItem } = useCartStore();
  const show = useNotificationStore((s) => s.show);
  const isQuickSession = useQuickOrderStore((s) => s.isQuickSession);
  const [activeCategory, setActiveCategory] = useState<string>('__aktual__');
  const [activeSubcategory, setActiveSubcategory] = useState<number | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Debounce search input by 250ms
  const handleSearch = useCallback((value: string) => {
    setSearchInput(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setSearchQuery(value), 250);
  }, []);
  const [shownCount, setShownCount] = useState<Record<string, number>>({});
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [orderCounts, setOrderCounts] = useState<Record<number, number>>({});
  const [userPlanSubs, setUserPlanSubs] = useState<UserSubscription[]>([]);
  const [userProductSubs, setUserProductSubs] = useState<ProductSubscription[]>([]);
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [adultPromptProduct, setAdultPromptProduct] = useState<Product | null>(null);

  // "Specify details" modal state — used for both the legacy "под заказ"
  // (badge='custom') flow and the new "уточнить вариант" flow which is now a dedicated
  // product-type flag (product.requires_variant). The `kind` drives wording,
  // placeholder and validation requirements for the same modal.
  const [customOrderProduct, setCustomOrderProduct] = useState<Product | null>(null);
  const [customOrderKind, setCustomOrderKind] = useState<'custom' | 'variant'>('custom');
  const [customOrderDesc, setCustomOrderDesc] = useState('');
  const [customOrderPhoto, setCustomOrderPhoto] = useState<File | null>(null);
  const [customOrderPhotoPreview, setCustomOrderPhotoPreview] = useState<string | null>(null);
  const [customOrderUploading, setCustomOrderUploading] = useState(false);

  // Subscription plans from coop_subscriptions
  interface SubscriptionPlan { id: number; name: string; price: number; duration_days: number; description?: string; is_active?: boolean; }
  const [subscriptionPlans, setSubscriptionPlans] = useState<SubscriptionPlan[]>([]);
  const [selectedSubPlan, setSelectedSubPlan] = useState<SubscriptionPlan | null>(null);
  useEffect(() => {
    fetch(`${API_BASE}/api/subscriptions`)
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setSubscriptionPlans(data); })
      .catch(() => {});
  }, []);

  // Load user subscriptions
  useEffect(() => {
    if (user?.id) {
      fetchUserSubscriptions(user.id).then(data => {
        setUserPlanSubs(data.plan_subscriptions || []);
        setUserProductSubs(data.product_subscriptions || []);
      }).catch(() => {});
    } else {
      setUserPlanSubs([]);
      setUserProductSubs([]);
    }
  }, [user]);

  const hasSubscriptionAccess = useCallback((product: Product) => {
    if (!product.requires_subscription) return true;
    // Any active subscription grants access to ALL subscription products
    if (userPlanSubs.length > 0) return true;
    if (userProductSubs.length > 0) return true;
    return false;
  }, [userPlanSubs, userProductSubs]);

  // Fetch order counts for box aggregation display
  const refreshOrderCounts = useCallback(() => {
    fetch(`${API_BASE}/api/product-order-counts`)
      .then(r => r.json())
      .then(data => { if (data && typeof data === 'object') setOrderCounts(data); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshOrderCounts();
    // Listen for silent refresh after order is placed
    const handler = () => refreshOrderCounts();
    window.addEventListener('order-placed', handler);
    return () => window.removeEventListener('order-placed', handler);
  }, [refreshOrderCounts]);

  // Subcategories for active category
  const activeSubs = useMemo(() => {
    if (activeCategory === '__aktual__') {
      // Auto-generate subcategory pills from categories that have available products
      const availProducts = products.filter(p => p.is_available !== false);
      const subPills: { id: number; category_id: number; name: string }[] = [];
      // Подписки first (actual subscription plans)
      if (subscriptionPlans.length > 0) {
        subPills.push({ id: -999, category_id: -999, name: `Подписки` });
      }
      // Then real categories
      for (const cat of categories) {
        const catCount = availProducts.filter(p => String(p.category_id) === String(cat.id)).length;
        if (catCount > 0) {
          subPills.push({ id: -cat.id, category_id: cat.id, name: cat.name });
        }
      }
      return subPills;
    }
    if (!activeCategory || activeCategory === '__subscriptions__') return [];
    return subcategories.filter(sc => String(sc.category_id) === activeCategory);
  }, [subcategories, activeCategory, products, categories, subscriptionPlans]);

  const filtered = useMemo(() => {
    // Global search: when user types a query, search across ALL products
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const list = products.filter(p =>
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
      return [...list].sort((a, b) => getBadgePriority(a.badge) - getBadgePriority(b.badge));
    }
    let list: Product[];
    if (activeCategory === '__aktual__') {
      if (activeSubcategory === -999) {
        // Подписки subcategory in Актуальное
        list = products.filter(p => p.requires_subscription && p.is_available !== false);
      } else if (activeSubcategory && activeSubcategory < 0) {
        // Category subcategory in Актуальное — show ALL products from that category
        const catId = String(-activeSubcategory);
        list = products.filter(p => String(p.category_id) === catId);
      } else {
        list = products.filter(p => p.is_available !== false);
      }
    } else if (activeCategory === '__subscriptions__') {
      list = products.filter(p => p.requires_subscription);
    } else if (activeCategory) {
      list = products.filter(p => String(p.category_id) === activeCategory);
    } else {
      list = products;
    }
    if (activeSubcategory && activeSubcategory > 0) {
      list = list.filter(p => p.subcategory_id === activeSubcategory);
    }
    return [...list].sort((a, b) => getBadgePriority(a.badge) - getBadgePriority(b.badge));
  }, [products, activeCategory, activeSubcategory, searchQuery]);

  const availCount = products.filter(p => p.is_available !== false).length;
  const key = `cat_${activeCategory || 'all'}_sub_${activeSubcategory || ''}`;
  const shown = shownCount[key] || PRODUCTS_PER_LOAD;
  const visible = filtered.slice(0, shown);
  const remaining = filtered.length - shown;

  const loadMore = () => {
    setShownCount(prev => ({ ...prev, [key]: (prev[key] || PRODUCTS_PER_LOAD) + PRODUCTS_PER_LOAD }));
  };

  // Draggable category pills — track drag distance to prevent click on swipe
  const pillsRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const dragMoved = useRef(false);
  const startX = useRef(0);
  const scrollLeft = useRef(0);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    const el = pillsRef.current;
    if (!el) return;
    dragging.current = true;
    dragMoved.current = false;
    startX.current = e.pageX - el.offsetLeft;
    scrollLeft.current = el.scrollLeft;
    el.style.cursor = 'grabbing';
    el.style.userSelect = 'none';
  }, []);

  const onMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragging.current) return;
    const el = pillsRef.current;
    if (!el) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    const distance = Math.abs(x - startX.current);
    if (distance > 5) dragMoved.current = true;
    el.scrollLeft = scrollLeft.current - (x - startX.current);
  }, []);

  const onMouseUp = useCallback(() => {
    dragging.current = false;
    const el = pillsRef.current;
    if (el) { el.style.cursor = 'grab'; el.style.userSelect = ''; }
  }, []);

  const onPillClick = useCallback((cb: () => void) => {
    if (dragMoved.current) return; // Ignore click if was dragging
    cb();
  }, []);

  return (
    <section id="products" className="py-16 max-sm:py-10">
      <div className="max-w-[1200px] mx-auto px-5">
        <div className="text-center mb-9">
          <span className="inline-block px-3.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold tracking-wider uppercase mb-2.5">
            Каталог
          </span>
          <h3 className="text-[30px] font-extrabold text-text tracking-tight max-md:text-2xl max-sm:text-[22px]">
            Наши товары
          </h3>
          <p className="text-[15px] text-muted mt-2 max-sm:text-[13px]">
            Свежие продукты от проверенных поставщиков
          </p>
        </div>

        {/* Search */}
        <div className="relative mb-6 max-w-md mx-auto">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={searchInput}
            onChange={e => handleSearch(e.target.value)}
            placeholder="Поиск товаров..."
            className="w-full pl-11 pr-4 py-3 border-[1.5px] border-border rounded-full text-sm text-text bg-white focus:outline-none focus:border-primary focus:shadow-[0_0_0_3px_rgba(107,165,215,0.1)] transition-all font-[inherit]"
          />
        </div>

        {/* Category Tabs — draggable */}
        <div
          ref={pillsRef}
          className="overflow-x-auto mb-7 scrollbar-hide cursor-grab select-none"
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
        >
          <div className="flex gap-2 pb-1 min-w-max">
            <button
              onClick={() => onPillClick(() => { setActiveCategory('__aktual__'); setActiveSubcategory(null); setShownCount({}); })}
              className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                activeCategory === '__aktual__'
                  ? 'bg-gradient-to-br from-primary to-primary-light text-white border-transparent shadow-[0_4px_20px_rgba(107,165,215,0.25)]'
                  : 'bg-gradient-to-br from-primary/10 to-primary-light/15 text-primary border-primary/30 hover:border-primary'
              }`}
            >
              <Star size={11} />
              Актуальное
              <span className={`text-[11px] px-1.5 rounded-[10px] ${activeCategory === '__aktual__' ? 'bg-white/25' : 'bg-primary/8 text-primary'}`}>
                {availCount}
              </span>
            </button>
            {/* Подписки virtual category */}
            {subscriptionPlans.length > 0 && (
              <button
                onClick={() => onPillClick(() => { setActiveCategory('__subscriptions__'); setActiveSubcategory(null); setShownCount({}); })}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                  activeCategory === '__subscriptions__'
                    ? 'bg-gradient-to-br from-purple-500 to-purple-600 text-white border-transparent shadow-[0_4px_20px_rgba(139,92,246,0.25)]'
                    : 'bg-purple-50 text-purple-600 border-purple-200 hover:border-purple-400'
                }`}
              >
                🔑 Подписки
                <span className={`text-[11px] px-1.5 rounded-[10px] ${activeCategory === '__subscriptions__' ? 'bg-white/25' : 'bg-purple-100 text-purple-600'}`}>
                  {subscriptionPlans.length}
                </span>
              </button>
            )}
            {categories.map(cat => {
              const count = products.filter(p => String(p.category_id) === String(cat.id)).length;
              return (
                <button
                  key={cat.id}
                  onClick={() => onPillClick(() => { setActiveCategory(String(cat.id)); setActiveSubcategory(null); setShownCount({}); })}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                    activeCategory === String(cat.id)
                      ? 'bg-gradient-to-br from-primary to-primary-light text-white border-transparent shadow-[0_4px_20px_rgba(107,165,215,0.25)]'
                      : 'bg-white text-muted border-border hover:border-primary hover:text-primary'
                  }`}
                >
                  {cat.name}
                  <span className={`text-[11px] px-1.5 rounded-[10px] ${activeCategory === String(cat.id) ? 'bg-white/25' : 'bg-primary/8 text-primary'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Subcategory pills */}
        {activeSubs.length > 0 && (
          <div className="flex gap-2 mb-5 overflow-x-auto scrollbar-hide pb-1">
            <button
              onClick={() => { setActiveSubcategory(null); setShownCount({}); }}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                !activeSubcategory
                  ? 'bg-primary text-white border-primary shadow-[0_2px_8px_rgba(107,165,215,0.35)]'
                  : 'bg-white text-muted border-border hover:border-primary hover:text-primary'
              }`}
            >
              Все
            </button>
            {activeSubs.map(sc => {
              // For Актуальное subcategories, show count
              let pillCount = 0;
              if (activeCategory === '__aktual__' && sc.id === -999) {
                pillCount = subscriptionPlans.length;
              } else if (activeCategory === '__aktual__' && sc.id < 0) {
                pillCount = products.filter(p => p.is_available && String(p.category_id) === String(-sc.id)).length;
              }
              return (
                <button
                  key={sc.id}
                  onClick={() => { setActiveSubcategory(sc.id); setShownCount({}); }}
                  className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border-[1.5px] transition-all cursor-pointer shrink-0 ${
                    activeSubcategory === sc.id
                      ? 'bg-primary text-white border-primary shadow-[0_2px_8px_rgba(107,165,215,0.35)]'
                      : 'bg-white text-muted border-border hover:border-primary hover:text-primary'
                  }`}
                >
                  {sc.name}
                  {pillCount > 0 && (
                    <span className={`text-[10px] px-1.5 rounded-[10px] ${activeSubcategory === sc.id ? 'bg-white/25 text-white' : 'bg-gray-100'}`}>{pillCount}</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Subscription Plans Grid — shown when Подписки category or subcategory is active */}
        {(activeCategory === '__subscriptions__' || (activeCategory === '__aktual__' && activeSubcategory === -999)) && subscriptionPlans.length > 0 ? (
          <div className="grid grid-cols-3 gap-5 max-md:grid-cols-2 max-sm:grid-cols-1 max-sm:gap-3 mb-8">
            {subscriptionPlans.map(plan => (
              <div key={plan.id} onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) setSelectedSubPlan(plan); }} className="bg-white border-[1.5px] border-purple-200 rounded-2xl overflow-hidden flex flex-col gap-0 hover:border-purple-400 hover:shadow-[0_4px_20px_rgba(139,92,246,0.12)] transition-all cursor-pointer">
                {(plan as any).image_url && (
                  <div className="w-full h-56 bg-purple-50 overflow-hidden">
                    <img src={(plan as any).image_url} alt={plan.name} className="w-full h-full object-contain" />
                  </div>
                )}
                <div className="p-5 flex flex-col gap-3">
                <div className="flex items-center gap-3">
                  {!(plan as any).image_url && (
                    <div className="w-11 h-11 bg-gradient-to-br from-purple-500 to-purple-600 rounded-xl flex items-center justify-center text-white shrink-0">
                      <CreditCard size={20} />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-bold text-text truncate">{plan.name}</div>
                    <div className="text-xs text-muted">{plan.duration_days} дней</div>
                  </div>
                </div>
                {/* "Подробнее" link */}
                <button
                  onClick={() => setSelectedSubPlan(plan)}
                  className="flex items-center gap-1 text-[13px] text-purple-500 font-semibold hover:text-purple-700 transition-colors cursor-pointer bg-transparent border-none p-0 self-start"
                >
                  Подробнее <ChevronRight size={14} />
                </button>
                <div className="flex items-center justify-between mt-auto pt-3 border-t border-purple-100">
                  {user ? (
                    <div className="text-lg font-extrabold text-purple-600">{formatPrice(plan.price)}</div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-muted bg-purple-50 px-2.5 py-1.5 rounded-lg">
                      <Lock size={11} className="text-purple-500 opacity-70" />
                      Цена для участников
                    </div>
                  )}
                  {(() => {
                    const alreadyHas = userPlanSubs.some(s => s.subscription_id === plan.id) || userProductSubs.some(s => s.product_id === plan.id);
                    const inCart = cartItems.some(ci => ci.id === -plan.id);
                    if (alreadyHas) {
                      const sub = userPlanSubs.find(s => s.subscription_id === plan.id) || userProductSubs.find(s => s.product_id === plan.id);
                      const daysLeft = sub ? Math.max(0, Math.ceil((new Date(sub.expires_at).getTime() - Date.now()) / 86400000)) : 0;
                      return (
                        <span className="px-4 py-2 bg-green-50 text-green-600 rounded-lg text-[13px] font-bold flex items-center gap-1.5">
                          <Check size={14} /> Активна · {daysLeft} {daysLeft === 1 ? 'день' : daysLeft < 5 ? 'дня' : 'дней'}
                        </span>
                      );
                    }
                    if (inCart) {
                      return (
                        <button
                          onClick={() => { removeItem(-plan.id); show(`"${plan.name}" убрана из корзины`, 'success'); }}
                          className="px-4 py-2 bg-purple-50 text-purple-600 border-[1.5px] border-purple-300 rounded-lg text-[13px] font-bold cursor-pointer hover:bg-purple-100 transition-all flex items-center gap-1.5"
                        >
                          <Check size={14} /> В корзине
                        </button>
                      );
                    }
                    return user ? (
                      <button
                        onClick={() => {
                          addItem({
                            id: -plan.id,
                            name: `Подписка: ${plan.name}`,
                            price: plan.price,
                            description: plan.description || `${plan.duration_days} дней`,
                            image_url: (plan as any).image_url || null,
                            is_available: true,
                            category_id: null,
                            subcategory_id: null,
                            supplier_id: null,
                            badge: null,
                            product_type: 'subscription',
                            subscription_id: plan.id,
                          } as any);
                          show(`"${plan.name}" добавлена в корзину`, 'success');
                          window.dispatchEvent(new CustomEvent('cart-item-added', { detail: {} }));
                        }}
                        className="px-4 py-2 bg-gradient-to-br from-purple-500 to-purple-600 text-white rounded-lg text-[13px] font-bold border-none cursor-pointer hover:opacity-90 hover:-translate-y-0.5 transition-all flex items-center gap-1.5"
                      >
                        <ShoppingCart size={14} /> В корзину
                      </button>
                    ) : (
                      <button
                        onClick={() => openAuth('register')}
                        className="px-4 py-2 bg-purple-100 text-purple-600 rounded-lg text-[13px] font-bold border-none cursor-pointer hover:bg-purple-200 transition-all"
                      >
                        Вступить
                      </button>
                    );
                  })()}
                </div>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {/* Products Grid — hide when showing subscription plans */}
        {!(activeCategory === '__subscriptions__' || (activeCategory === '__aktual__' && activeSubcategory === -999)) && (appLoading ? (
          <div className="grid grid-cols-4 gap-5 max-lg:grid-cols-3 max-md:grid-cols-2 max-md:gap-3 max-sm:gap-2.5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border-[1.5px] border-border overflow-hidden animate-pulse">
                <div className="w-full pt-[70%] bg-gray-100" />
                <div className="p-4 space-y-3">
                  <div className="h-4 bg-gray-100 rounded w-3/4" />
                  <div className="h-3 bg-gray-100 rounded w-full" />
                  <div className="h-3 bg-gray-100 rounded w-1/2" />
                  <div className="flex justify-between items-center pt-3 border-t border-border">
                    <div className="h-5 bg-gray-100 rounded w-16" />
                    <div className="h-9 bg-gray-100 rounded w-24" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="text-center py-16 text-light">
            <div className="text-4xl opacity-30 mb-3">{activeCategory === '__aktual__' ? '⭐' : '📦'}</div>
            <p className="text-[15px]">
              {searchQuery ? 'Ничего не найдено' : activeCategory === '__aktual__' ? 'Сейчас нет актуальных товаров' : 'Товаров в этой категории пока нет'}
            </p>
            {activeCategory === '__aktual__' && !searchQuery && (
              <p className="text-[13px] text-muted mt-1">Загляните в другие категории</p>
            )}
          </div>
        ) : (
          <>
            <div key={activeCategory} className="grid grid-cols-4 gap-5 max-lg:grid-cols-3 max-md:grid-cols-2 max-md:gap-3 max-sm:gap-2.5">
              {visible.map((product, i) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  index={i}
                  user={user}
                  isQuickSession={isQuickSession}
                  inCart={cartItems.some(ci => ci.id === product.id)}
                  supplier={suppliers.find(s => s.id === product.supplier_id)}
                  orderCount={orderCounts[product.id] || 0}
                  onAdd={(e?: React.MouseEvent) => {
                    if (product.requires_subscription && !hasSubscriptionAccess(product)) {
                      show('Купите подписку для этих товаров — они хранятся на нашем складе', 'error');
                      return;
                    }
                    if (product.requires_variant || product.badge === 'custom') {
                      setCustomOrderKind(product.requires_variant ? 'variant' : 'custom');
                      setCustomOrderProduct(product);
                      setCustomOrderDesc('');
                      setCustomOrderPhoto(null);
                      setCustomOrderPhotoPreview(null);
                      return;
                    }
                    addItem(product);
                    show(`"${product.name}" в корзине`, 'success');
                    window.dispatchEvent(new CustomEvent('product-added-cart', { detail: { id: product.id, name: product.name } }));
                    if (e) {
                      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      window.dispatchEvent(new CustomEvent('cart-item-added', { detail: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } }));
                    } else {
                      window.dispatchEvent(new CustomEvent('cart-item-added', { detail: {} }));
                    }
                    if (product.product_type === 'box' && product.box_size) {
                      const oc = orderCounts[product.id] || 0;
                      if (oc < product.box_size / 2) {
                        setTimeout(() => show(`Внимание: набрано ${oc} из ${product.box_size} шт. — менее половины коробки`, 'error'), 400);
                      }
                    }
                  }}
                  onRemove={() => removeItem(product.id)}
                  onJoin={() => openAuth('register')}
                  onDetail={() => {
                    if (product.is_adult && !adultConfirmed) {
                      setAdultPromptProduct(product);
                      return;
                    }
                    setSelectedProduct(product);
                  }}
                />
              ))}
            </div>
            {remaining > 0 && (
              <button
                onClick={loadMore}
                className="flex items-center justify-center gap-2 w-full py-3 mt-4 bg-white text-primary border-[1.5px] border-primary/30 rounded-lg text-sm font-semibold cursor-pointer hover:bg-primary/5 hover:border-primary transition-all"
              >
                <ChevronDown size={16} />
                Ещё {Math.min(remaining, PRODUCTS_PER_LOAD)} товаров
              </button>
            )}
          </>
        ))}
        {/* 18+ Age Confirmation Modal */}
        <AnimatePresence>
          {adultPromptProduct && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/60 p-4"
              onClick={() => setAdultPromptProduct(null)}
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-2xl max-w-sm w-full p-6 text-center shadow-2xl"
                onClick={e => e.stopPropagation()}
              >
                <div className="text-4xl mb-3">🔞</div>
                <h3 className="text-lg font-bold text-text mb-2">Подтверждение возраста</h3>
                <p className="text-sm text-muted mb-5">Этот товар предназначен для лиц старше 18 лет. Подтвердите, что вам есть 18 лет.</p>
                <div className="flex gap-3">
                  <button
                    onClick={() => setAdultPromptProduct(null)}
                    className="flex-1 py-2.5 bg-gray-100 text-muted rounded-lg text-sm font-semibold cursor-pointer hover:bg-gray-200 transition"
                  >
                    Нет, мне нет 18
                  </button>
                  <button
                    onClick={() => {
                      setAdultConfirmed(true);
                      setSelectedProduct(adultPromptProduct);
                      setAdultPromptProduct(null);
                    }}
                    className="flex-1 py-2.5 bg-red-600 text-white rounded-lg text-sm font-bold cursor-pointer hover:bg-red-700 transition"
                  >
                    Да, мне есть 18
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Product Detail Modal */}
        <AnimatePresence>
          {selectedProduct && (
            <ProductDetailModal
              product={selectedProduct}
              supplier={suppliers.find(s => s.id === selectedProduct.supplier_id)}
              user={user}
              inCart={cartItems.some(ci => ci.id === selectedProduct.id)}
              orderCount={orderCounts[selectedProduct.id] || 0}
              onAdd={() => {
                if (selectedProduct.requires_subscription && !hasSubscriptionAccess(selectedProduct)) {
                  show('Купите подписку для этих товаров — они хранятся на нашем складе', 'error');
                  return;
                }
                if (selectedProduct.requires_variant || selectedProduct.badge === 'custom') {
                  setCustomOrderKind(selectedProduct.requires_variant ? 'variant' : 'custom');
                  setCustomOrderProduct(selectedProduct);
                  setCustomOrderDesc('');
                  setCustomOrderPhoto(null);
                  setCustomOrderPhotoPreview(null);
                  setSelectedProduct(null);
                  return;
                }
                addItem(selectedProduct);
                show(`"${selectedProduct.name}" в корзине`, 'success');
                window.dispatchEvent(new CustomEvent('product-added-cart', { detail: { id: selectedProduct.id, name: selectedProduct.name } }));
              }}
              onRemove={() => removeItem(selectedProduct.id)}
              onJoin={() => openAuth('register')}
              onClose={() => setSelectedProduct(null)}
            />
          )}
        </AnimatePresence>

        {/* Custom Order Modal */}
        <AnimatePresence>
          {customOrderProduct && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/60 p-4"
              onClick={() => setCustomOrderProduct(null)}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-card rounded-2xl max-w-md w-full p-6 shadow-2xl border border-border relative"
                onClick={e => e.stopPropagation()}
              >
                <button onClick={() => setCustomOrderProduct(null)} className="absolute top-4 right-4 w-8 h-8 bg-bg rounded-full flex items-center justify-center text-muted hover:bg-red-50 hover:text-danger transition-colors cursor-pointer">
                  <X size={16} />
                </button>
                <h3 className="text-lg font-extrabold text-text mb-1">
                  {customOrderKind === 'variant' ? 'Уточните вариант' : 'Заказ'}: {customOrderProduct.name}
                </h3>
                <p className="text-sm text-muted mb-5">
                  {customOrderKind === 'variant'
                    ? 'Укажите, какой именно вариант вам нужен — например, аромат, объём, модель. Без этого мы не сможем принять заказ.'
                    : 'Опишите, что именно вы хотите, или прикрепите фото/референс'}
                </p>
                <div className="mb-4">
                  <label className="block text-[13px] font-semibold text-text mb-1.5">
                    {customOrderKind === 'variant' ? 'Ваш вариант *' : 'Описание заказа *'}
                  </label>
                  <textarea
                    value={customOrderDesc}
                    onChange={e => setCustomOrderDesc(e.target.value)}
                    placeholder={customOrderKind === 'variant'
                      ? 'Например: Chanel №5, 100 мл'
                      : 'Опишите ваши пожелания: размер, цвет, материал, количество...'}
                    className="w-full px-3.5 py-2.5 border-[1.5px] border-border rounded-lg text-sm resize-y min-h-[80px] focus:outline-none focus:border-primary transition-all font-[inherit]"
                  />
                </div>
                <div className="mb-4">
                  <label className="block text-[13px] font-semibold text-text mb-1.5">Фото / референс <span className="text-muted font-normal">(необязательно)</span></label>
                  <label className="flex items-center justify-center gap-2 w-full py-3 border-[1.5px] border-dashed border-border rounded-lg text-sm text-muted cursor-pointer hover:border-primary hover:text-primary transition-all">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setCustomOrderPhoto(file);
                          setCustomOrderPhotoPreview(URL.createObjectURL(file));
                        }
                      }}
                    />
                    📎 {customOrderPhoto ? customOrderPhoto.name : 'Прикрепить изображение'}
                  </label>
                  {customOrderPhotoPreview && (
                    <div className="mt-2 relative inline-block">
                      <img src={customOrderPhotoPreview} alt="preview" className="w-20 h-20 object-cover rounded-lg border border-border" />
                      <button onClick={() => { setCustomOrderPhoto(null); setCustomOrderPhotoPreview(null); }} className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-danger text-white rounded-full flex items-center justify-center text-[10px] cursor-pointer">✕</button>
                    </div>
                  )}
                </div>
                <button
                  disabled={customOrderUploading}
                  onClick={async () => {
                    if (customOrderKind === 'variant') {
                      if (!customOrderDesc.trim()) {
                        show('Обязательно укажите вариант (например, какой именно парфюм)', 'error');
                        return;
                      }
                    } else if (!customOrderDesc.trim() && !customOrderPhoto) {
                      show('Опишите заказ или прикрепите фото', 'error');
                      return;
                    }
                    // Upload the reference photo so admin can actually see it
                    // in the order details (previously it was only used as a
                    // "[+ фото]" marker in description and lost).
                    let photoUrl: string | null = null;
                    if (customOrderPhoto) {
                      if (!user?.id) {
                        show('Войдите, чтобы прикрепить изображение', 'error');
                        return;
                      }
                      setCustomOrderUploading(true);
                      photoUrl = await uploadFile(customOrderPhoto, 'variant', user.id);
                      setCustomOrderUploading(false);
                      if (!photoUrl) {
                        show('Не удалось загрузить изображение', 'error');
                        return;
                      }
                    }
                    const tag = customOrderKind === 'variant' ? '[УТОЧНЕНО]' : '[ПОД ЗАКАЗ]';
                    const desc = customOrderDesc.trim();
                    addItem({
                      ...customOrderProduct,
                      description: `${tag} ${desc}${photoUrl ? ' [+ референс]' : ''}`,
                      // Structured fields preserved through the whole order flow
                      // so admin sees them cleanly in order details:
                      variant_comment: desc,
                      variant_photo_url: photoUrl || undefined,
                      variant_kind: customOrderKind,
                    } as any);
                    const toastSuffix = customOrderKind === 'variant' ? ' (уточнено)' : ' (под заказ)';
                    show(`"${customOrderProduct.name}" добавлен в корзину${toastSuffix}`, 'success');
                    window.dispatchEvent(new CustomEvent('cart-item-added', { detail: {} }));
                    setCustomOrderProduct(null);
                  }}
                  className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-dark text-white rounded-xl text-[15px] font-bold border-none cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(107,165,215,0.3)] transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {customOrderUploading ? (
                    <>Загружаем изображение…</>
                  ) : (
                    <><ShoppingCart size={18} /> Добавить в корзину</>
                  )}
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Subscription Detail Modal */}
        <SubscriptionDetailModal
          sub={selectedSubPlan as any}
          open={!!selectedSubPlan}
          onClose={() => setSelectedSubPlan(null)}
        />
      </div>
    </section>
  );
}

/* ── Box aggregation helpers ── */
function BoxAggBadge({ product, orderCount, user }: { product: Product; orderCount: number; user: unknown }) {
  if (!user) return null;
  if (product.product_type === 'box' && product.box_size) {
    const boxSize = product.box_size;
    const currentBoxItems = orderCount % boxSize;
    const completedBoxes = Math.floor(orderCount / boxSize);
    
    return (
      <div className="flex flex-col gap-1 text-[11px] max-sm:text-[9px] font-semibold px-2.5 py-1.5 rounded-lg mt-1 bg-blue-500/15 text-blue-400">
        <div className="flex items-center gap-1.5">
          <Package size={11} />
          <span>Заказано: {completedBoxes} {completedBoxes === 1 ? 'коробка' : completedBoxes > 1 && completedBoxes < 5 ? 'коробки' : 'коробок'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Package size={11} className="opacity-0" />
          <span>Текущая коробка: {currentBoxItems}/{boxSize}</span>
        </div>
      </div>
    );
  }
  
  if (product.product_type === 'piece') {
    return (
      <div className="flex items-center gap-1.5 text-[11px] max-sm:text-[9px] font-semibold px-2.5 py-1.5 rounded-lg mt-1 bg-green-500/15 text-green-400">
        <Package size={11} />
        <span>Заказано: {orderCount} шт.</span>
      </div>
    );
  }

  return null;
}

function BoxWarningBanner({ product, orderCount, user, compact = false }: { product: Product; orderCount: number; user: unknown; compact?: boolean }) {
  if (!user) return null;
  if (product.product_type !== 'box' || !product.box_size) return null;
  const boxSize = product.box_size;
  const currentBoxItems = orderCount % boxSize;
  if (currentBoxItems >= boxSize / 2) return null;

  if (compact) {
    return (
      <div className="flex items-center gap-1.5 mt-1 text-[11px] max-sm:text-[9px] font-semibold text-amber-600" title={currentBoxItems === 0 ? 'Ещё никто не заказал' : `Набрано ${currentBoxItems} из ${boxSize}`}>
        <AlertTriangle size={13} className="text-amber-500 shrink-0" />
        <span>Мало заказано</span>
      </div>
    );
  }

  const msg = currentBoxItems === 0
    ? `Ещё никто не заказал — нужно собрать полную коробку (заказы складываются с другими пользователями)`
    : `Набрано ${currentBoxItems} из ${boxSize} шт. — менее половины коробки`;
  return (
    <div className="flex flex-col gap-1 text-[11px] max-sm:text-[9px] font-semibold px-2.5 py-1.5 rounded-lg mt-1 bg-amber-500/10 text-amber-400 border border-amber-500/20">
      <div className="flex items-center gap-1.5">
        <AlertTriangle size={12} className="shrink-0" />
        <span>{msg}</span>
      </div>
      <div className="text-[10px] text-amber-600/80 pl-[18px]">Посмотрите похожие товары в этой категории</div>
    </div>
  );
}

/* ── Image Slider for Product Modal ── */
function ImageSlider({ images, mainUrl, name }: { images?: { url: string; is_main?: boolean }[]; mainUrl?: string | null; name: string }) {
  const [idx, setIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const allImages = useMemo(() => {
    const imgs: string[] = [];
    if (images && images.length > 0) {
      // Main first, then others
      const sorted = [...images].sort((a, b) => (b.is_main ? 1 : 0) - (a.is_main ? 1 : 0));
      sorted.forEach(i => { if (i.url) imgs.push(i.url); });
    }
    if (imgs.length === 0 && mainUrl) imgs.push(mainUrl);
    return imgs;
  }, [images, mainUrl]);

  if (allImages.length === 0) {
    return <div className="w-full h-48 bg-bg flex items-center justify-center text-6xl text-border rounded-t-2xl">📷</div>;
  }

  return (
    <div className="relative w-full h-64 bg-bg rounded-t-2xl overflow-hidden">
      {/* object-contain, not cover: cropping the photo cut off the top and
          bottom of tall product shots. Click opens the zoomable viewer. */}
      <img
        src={allImages[idx]}
        alt={name}
        onClick={(e) => { e.stopPropagation(); setZoomOpen(true); }}
        title="Открыть фото"
        className="w-full h-full object-contain transition-opacity duration-300 cursor-zoom-in"
      />
      <button
        onClick={(e) => { e.stopPropagation(); setZoomOpen(true); }}
        aria-label="Открыть фото"
        className="absolute top-2 left-2 w-8 h-8 rounded-full bg-white/85 backdrop-blur flex items-center justify-center text-text hover:bg-white transition-all cursor-pointer z-10 shadow-md border-none"
      >
        <Maximize2 size={15} />
      </button>
      {zoomOpen && (
        <Lightbox images={allImages} startIndex={idx} alt={name} onClose={() => setZoomOpen(false)} />
      )}
      {allImages.length > 1 && (
        <>
          <button onClick={(e) => { e.stopPropagation(); setIdx(i => (i - 1 + allImages.length) % allImages.length); }} className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-white/80 backdrop-blur rounded-full flex items-center justify-center text-text hover:bg-white transition-all cursor-pointer z-10 shadow-md">
            <ChevronDown size={16} className="rotate-90" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); setIdx(i => (i + 1) % allImages.length); }} className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 bg-white/80 backdrop-blur rounded-full flex items-center justify-center text-text hover:bg-white transition-all cursor-pointer z-10 shadow-md">
            <ChevronDown size={16} className="-rotate-90" />
          </button>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5 z-10">
            {allImages.map((_, i) => (
              <button key={i} onClick={(e) => { e.stopPropagation(); setIdx(i); }} className={`w-2 h-2 rounded-full transition-all cursor-pointer ${i === idx ? 'bg-white scale-125 shadow-md' : 'bg-white/50'}`} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ── Product Detail Modal ── */
function ProductDetailModal({ product, supplier, user, inCart, orderCount, onAdd, onRemove, onJoin, onClose }: {
  product: Product; supplier?: Supplier; user: unknown; inCart: boolean; orderCount: number;
  onAdd: () => void; onRemove: () => void; onJoin: () => void; onClose: () => void;
}) {
  const unavailable = product.is_available === false;

  useScrollLock(true);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-[3000] flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.15, ease: 'easeOut' }}
        className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl relative"
        onClick={e => e.stopPropagation()}
      >
        <button onClick={onClose} className="absolute top-4 right-4 w-8 h-8 bg-white/80 backdrop-blur rounded-full flex items-center justify-center text-muted hover:bg-red-50 hover:text-danger transition-colors cursor-pointer z-10">
          <X size={16} />
        </button>
        <ImageSlider images={product.images} mainUrl={product.image_url} name={product.name} />
        <div className="p-6">
          <div className="flex items-start justify-between gap-3 mb-3">
            <h3 className="text-xl font-extrabold text-text">{product.name}</h3>
            {product.badge && (
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold text-white shrink-0 ${
                ({ new: 'bg-blue-500', hit: 'bg-danger', sale: 'bg-success', vip: 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800', tasty: 'bg-orange-500', profitable: 'bg-emerald-500', healthy: 'bg-teal-500', rare: 'bg-indigo-500' } as Record<string,string>)[product.badge] || 'bg-muted'
              }`}>{{ new: 'Новинка', hit: 'Хит', sale: 'Скидка', vip: 'VIP', tasty: 'Вкусно', profitable: 'Выгодно', healthy: 'Полезно', rare: 'Редкое' }[product.badge] || product.badge}</span>
            )}
          </div>
          {product.description && (
            <p className="text-sm text-muted leading-relaxed mb-4">{product.description}</p>
          )}
          {supplier && (
            <div className="flex flex-col gap-1.5 text-sm text-muted mb-4 bg-bg rounded-lg p-3">
              <div className="flex items-center gap-2">
                <Truck size={14} className="text-primary" />
                <span className="font-medium text-text">{supplier.name}</span>
              </div>
              {supplier.delivery_day && (
                <div className="flex items-center gap-2 pl-[22px]">
                  <span>Доставка: {supplier.delivery_day}</span>
                </div>
              )}
              {supplier.assembly_date && (
                <div className="flex items-center gap-2 pl-[22px]">
                  <span className="font-semibold text-secondary">Сборка: {supplier.assembly_date}!</span>
                </div>
              )}
            </div>
          )}
          {/* Box type info */}
          {product.product_type === 'box' && product.box_size && (
            <div className="text-xs font-semibold px-3 py-2 rounded-lg mb-2 bg-blue-50 text-blue-700 flex items-center gap-2">
              <Package size={14} />
              Коробочный товар — {product.box_size} шт. в коробке
            </div>
          )}
          {/* Order counts */}
          <div className="mb-4 text-base">
            <BoxAggBadge product={product} orderCount={orderCount} user={user} />
          </div>
          <BoxWarningBanner product={product} orderCount={orderCount} user={user} />
          <div className="flex items-center justify-between gap-3 pt-4 border-t border-border">
            {user ? (
              <div className="text-2xl font-extrabold text-primary">
                {formatPrice(product.price)}
                {product.pack_quantity && (
                  <span className="text-[11px] text-muted font-medium ml-1.5">/ {product.pack_quantity} уп{product.pack_weight_kg ? ` — ${String(product.pack_weight_kg).replace('.', ',')} кг` : ''}</span>
                )}
              </div>
            ) : (
              <div className="text-sm font-semibold text-muted">Цена для участников</div>
            )}
            {!user ? (
              <button onClick={onJoin} className="flex items-center gap-1.5 px-5 py-2.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-sm font-bold cursor-pointer hover:-translate-y-0.5 transition-all">
                <UserPlus size={15} /> Вступить
              </button>
            ) : unavailable ? (
              <button disabled className="flex items-center gap-1.5 px-5 py-2.5 bg-light text-white rounded-lg text-sm font-bold cursor-not-allowed opacity-80">
                <Clock size={15} /> Недоступно
              </button>
            ) : inCart ? (
              <button onClick={onRemove} className="flex items-center gap-1.5 px-5 py-2.5 bg-danger text-white rounded-lg text-sm font-bold cursor-pointer hover:scale-[0.97] transition-all">
                <Check size={15} /> В корзине
              </button>
            ) : (
              <button onClick={onAdd} className="flex items-center gap-1.5 px-5 py-2.5 bg-gradient-to-br from-primary to-primary-light text-white rounded-lg text-sm font-bold cursor-pointer hover:-translate-y-0.5 transition-all">
                <ShoppingCart size={15} /> В корзину
              </button>
            )}
          </div>
          {/* Contact seller about this product — opens the support chat with the
              product preselected as the topic. Members only, same as the card. */}
          <button
            onClick={() => {
              if (!user) { onJoin(); return; }
              useSupportStore.getState().open({ startInNew: true, prefillProductId: product.id });
            }}
            title={user ? undefined : 'Доступно участникам кооператива'}
            className="w-full mt-3 flex items-center justify-center gap-1.5 py-2.5 bg-primary/5 text-primary border border-primary/25 rounded-lg text-[13px] font-semibold cursor-pointer hover:bg-primary/10 transition-all"
          >
            {user ? <MessageCircle size={15} /> : <Lock size={14} className="opacity-70" />}
            Связаться с продавцом
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

interface ProductCardProps {
  product: Product;
  index: number;
  user: unknown;
  isQuickSession: boolean;
  inCart: boolean;
  supplier?: { name: string; delivery_day?: string; assembly_date?: string };
  orderCount: number;
  onAdd: (e?: React.MouseEvent) => void;
  onRemove: () => void;
  onJoin: () => void;
  onDetail: () => void;
}

const ProductCard = memo(function ProductCard({ product, index, user, isQuickSession, inCart, supplier, orderCount, onAdd, onRemove, onJoin, onDetail }: ProductCardProps) {
  const canAccess = !!user || isQuickSession;
  const unavailable = product.is_available === false;

  const badgeColors: Record<string, string> = {
    new: 'bg-blue-500',
    hit: 'bg-danger',
    sale: 'bg-success',
    vip: 'bg-gradient-to-br from-yellow-400 to-yellow-600 text-gray-800',
    tasty: 'bg-orange-500',
    profitable: 'bg-emerald-500',
    healthy: 'bg-teal-500',
    rare: 'bg-indigo-500',
    custom: 'bg-gradient-to-br from-primary to-primary-dark',
  };

  const badgeLabels: Record<string, string> = {
    new: 'Новинка',
    hit: 'Хит',
    sale: 'Скидка',
    vip: 'VIP',
    tasty: 'Вкусно',
    profitable: 'Выгодно',
    healthy: 'Полезно',
    rare: 'Редкое',
    custom: 'Под заказ',
  };

  const handleCardClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    onDetail();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.03, 0.15), ease: 'easeOut' }}
      onClick={handleCardClick}
      className={`bg-card rounded-xl border-[1.5px] border-border overflow-hidden flex flex-col relative shadow-sm transition-all duration-300 ease-out cursor-pointer ${unavailable ? 'opacity-75' : 'hover:-translate-y-1.5 hover:shadow-xl hover:border-primary/25'}`}
    >
      {/* Badges row — top-left */}
      <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 z-[2] max-w-[calc(100%-20px)]">
        {unavailable && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-light text-white leading-tight">Недоступно</span>
        )}
        {!unavailable && product.badge && (
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold text-white leading-tight ${badgeColors[product.badge] || 'bg-muted'}`}>
            {badgeLabels[product.badge] || product.badge}
          </span>
        )}
        {product.requires_subscription && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500 text-white leading-tight">🔑 Подписка</span>
        )}
        {product.product_type === 'box' && (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500 text-white leading-tight">📦 Коробка</span>
        )}
        {product.requires_variant && (
          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white leading-tight bg-gradient-to-br from-fuchsia-500 to-pink-600"
            title="При заказе нужно указать конкретный вариант"
          >
            🎯 С уточнением
          </span>
        )}
      </div>

      {/* Image */}
      <div className="w-full pt-[70%] relative bg-bg overflow-hidden">
        {product.image_url ? (
          <img
            src={product.image_url}
            alt={product.name}
            loading="lazy"
            className={`absolute inset-0 w-full h-full object-contain ${product.is_adult ? 'blur-lg' : ''}`}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-5xl text-border">📷</div>
        )}
        {product.is_adult && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/30">
            <span className="text-white text-sm font-bold bg-red-600/80 px-3 py-1 rounded-full">18+</span>
          </div>
        )}
        {!canAccess && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/18">
            <Lock size={22} className="text-white drop-shadow-md" />
          </div>
        )}
      </div>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col gap-1 max-sm:p-3">
        <div className="text-[15px] font-bold text-text leading-snug max-sm:text-[13px] hover:text-primary transition-colors">{product.name}</div>
        <div className="flex-1" />
        {supplier && (
          <div className="flex flex-col gap-0.5 mt-0.5">
            {supplier.delivery_day && (
              <div className="flex items-center gap-1.5 text-[11px] max-sm:text-[9px] text-muted">
                <Truck size={10} className="text-primary" />
                Доставка: {supplier.delivery_day}
              </div>
            )}
            {supplier.assembly_date && (
              <div className="flex items-center gap-1.5 text-[11px] max-sm:text-[9px] font-semibold text-secondary">
                <Clock size={10} />
                Сборка: {supplier.assembly_date}!
              </div>
            )}
          </div>
        )}
        {/* Box order aggregation on card */}
        <BoxAggBadge product={product} orderCount={orderCount} user={user} />
        <BoxWarningBanner product={product} orderCount={orderCount} user={user} compact />
        <div className="flex items-center justify-between gap-2.5 mt-auto pt-3 border-t border-border max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
          {canAccess ? (
            <div>
              <div className="text-base font-extrabold text-primary leading-tight">
                {formatPrice(product.price)}
                {product.pack_quantity && (
                  <span className="text-[10px] max-sm:text-[9px] text-muted font-medium ml-1">/ {product.pack_quantity} уп{product.pack_weight_kg ? ` — ${String(product.pack_weight_kg).replace('.', ',')} кг` : ''}</span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-muted bg-bg px-2.5 py-1.5 rounded-lg max-sm:text-center max-sm:justify-center">
              <Lock size={11} className="text-primary opacity-70" />
              Цена для участников
            </div>
          )}

          {!canAccess ? (
            <button onClick={onJoin} className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-gradient-to-br from-primary to-primary-light text-white border-none rounded-lg text-[13px] font-bold cursor-pointer hover:opacity-90 hover:-translate-y-0.5 transition-all whitespace-nowrap max-sm:w-full">
              <UserPlus size={14} /> Вступить
            </button>
          ) : unavailable ? (
            <button disabled className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-gradient-to-br from-light to-muted text-white border-none rounded-lg text-[13px] font-bold cursor-not-allowed opacity-80 whitespace-nowrap max-sm:w-full">
              <Clock size={14} /> Недоступно
            </button>
          ) : inCart ? (
            <button onClick={onRemove} className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-gradient-to-br from-danger to-red-700 text-white border-none rounded-lg text-[13px] font-bold cursor-pointer hover:scale-[0.97] transition-all whitespace-nowrap max-sm:w-full">
              <Check size={14} /> В корзине
            </button>
          ) : (
            <button onClick={(e) => onAdd(e)} className="flex items-center justify-center gap-1.5 px-3.5 py-2 bg-gradient-to-br from-primary to-primary-light text-white border-none rounded-lg text-[13px] font-bold cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_4px_20px_rgba(107,165,215,0.25)] transition-all whitespace-nowrap max-sm:w-full">
              <ShoppingCart size={14} /> В корзину
            </button>
          )}
        </div>
        {/* Contact seller — kept on the card itself (not only in the detail
            modal), otherwise most users never discover it. Members only: the
            thread is tied to an account, so guests are sent to register. */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (!user) { onJoin(); return; }
            useSupportStore.getState().open({ startInNew: true, prefillProductId: product.id });
          }}
          title={user ? undefined : 'Доступно участникам кооператива'}
          className="w-full mt-2 flex items-center justify-center gap-1.5 py-2 bg-primary/5 text-primary border border-primary/20 rounded-lg text-[12px] max-sm:text-[11px] font-semibold cursor-pointer hover:bg-primary/10 hover:border-primary/35 transition-all"
        >
          {user ? (
            <><MessageCircle size={13} className="shrink-0" /> Связь с продавцом</>
          ) : (
            <><Lock size={12} className="shrink-0 opacity-70" /> Связь с продавцом</>
          )}
        </button>
      </div>
    </motion.div>
  );
});
