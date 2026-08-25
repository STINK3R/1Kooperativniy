import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, Package, Plus, Trash2, Edit3, BarChart3, DollarSign, ShoppingCart,
  TrendingUp, Loader2, X, Upload, Eye, EyeOff, Layers, AlertCircle, CheckCircle2,
  Clock, Ban, Image as ImageIcon, Activity,
} from 'lucide-react';
import { useAuthStore, useNotificationStore } from '../../store';
import { API_BASE } from '../../api/client';
import { uploadFile } from '../../api/client';
import useScrollLock from '../../hooks/useScrollLock';

// ──────────────── Types ────────────────
interface SellerProduct {
  id: number;
  seller_id?: number;
  is_vip?: boolean;
  name: string;
  price: number | null;
  description?: string;
  category_id?: number | null;
  subcategory_id?: number | null;
  badge?: string | null;
  image_url?: string | null;
  gallery_urls?: string;
  is_available: boolean;
  is_adult?: boolean;
  requires_variant?: boolean;
  pack_quantity?: number | null;
  pack_weight_kg?: number | null;
  stock_quantity?: number | null;
  approval_status?: string;
  moderation_note?: string;
  views_count?: number;
  created_at?: string;
}

interface Category { id: number; name: string }
interface Subcategory { id: number; category_id: number; name: string }

interface SellerOrder {
  id: number;
  full_name: string;
  phone: string;
  address: string;
  comment?: string;
  items: string;
  total: number;
  status: string;
  created_at?: string;
}

interface SellerStatsResp {
  total_products?: number;
  active_products?: number;
  pending_products?: number;
  rejected_products?: number;
  total_views?: number;
  total_orders?: number;
  new_orders?: number;
  done_orders?: number;
  total_revenue?: number;
  paid_revenue?: number;
  avg_order_value?: number;
  daily_revenue?: { day: string; orders: number; revenue: number }[];
  top_products?: { id: number; name: string; price: number; image_url?: string; views_count: number; is_available: boolean }[];
  by_category?: { category: string; count: number }[];
}

const BADGE_OPTIONS = [
  { v: '', l: 'Без значка' },
  { v: 'new', l: 'Новинка' },
  { v: 'hit', l: 'Хит' },
  { v: 'sale', l: 'Скидка' },
  { v: 'tasty', l: 'Вкусно' },
  { v: 'profitable', l: 'Выгодно' },
  { v: 'healthy', l: 'Полезно' },
  { v: 'rare', l: 'Редкое' },
  { v: 'custom', l: 'Под заказ' },
];

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  new: { label: 'Новый', color: 'bg-blue-100 text-blue-700' },
  processing: { label: 'В обработке', color: 'bg-amber-100 text-amber-700' },
  ready: { label: 'Готов', color: 'bg-purple-100 text-purple-700' },
  delivered: { label: 'Доставлен', color: 'bg-green-100 text-green-700' },
  done: { label: 'Завершён', color: 'bg-green-100 text-green-700' },
  cancelled: { label: 'Отменён', color: 'bg-red-100 text-red-700' },
};

// ──────────────── Component ────────────────
export default function SellerDashboard() {
  const { user, openAuth } = useAuthStore();
  const show = useNotificationStore(s => s.show);

  const [tab, setTab] = useState<'products' | 'orders' | 'analytics'>('products');
  const [products, setProducts] = useState<SellerProduct[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [stats, setStats] = useState<SellerStatsResp>({});
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [loading, setLoading] = useState(true);

  // Product form state
  const [showForm, setShowForm] = useState(false);
  useScrollLock(showForm);
  const [editingProduct, setEditingProduct] = useState<SellerProduct | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<{
    name: string; price: string; description: string;
    category_id: string; subcategory_id: string;
    badge: string;
    is_available: boolean; is_adult: boolean; is_vip: boolean; requires_variant: boolean;
    pack_quantity: string; pack_weight_kg: string; stock_quantity: string;
    image_url: string; gallery_urls: string[];
  }>({
    name: '', price: '', description: '',
    category_id: '', subcategory_id: '',
    badge: '',
    is_available: true, is_adult: false, is_vip: false, requires_variant: false,
    pack_quantity: '', pack_weight_kg: '', stock_quantity: '',
    image_url: '', gallery_urls: [],
  });
  const [uploading, setUploading] = useState(false);

  // Product list filter
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive' | 'pending'>('all');
  const [search, setSearch] = useState('');

  // ──────────────── Loaders ────────────────
  const loadProducts = useCallback(async () => {
    if (!user?.is_seller) return;
    try {
      const res = await fetch(`${API_BASE}/api/seller/products?user_id=${user.id}`);
      if (res.ok) setProducts(await res.json());
    } catch { /* ignore */ }
  }, [user]);

  const loadOrders = useCallback(async () => {
    if (!user?.is_seller) return;
    try {
      const res = await fetch(`${API_BASE}/api/seller/orders?user_id=${user.id}`);
      if (res.ok) setOrders(await res.json());
    } catch { /* ignore */ }
  }, [user]);

  const loadStats = useCallback(async () => {
    if (!user?.is_seller) return;
    try {
      const res = await fetch(`${API_BASE}/api/seller/stats?user_id=${user.id}`);
      if (res.ok) setStats(await res.json());
    } catch { /* ignore */ }
  }, [user]);

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/seller/categories`);
      if (res.ok) {
        const d = await res.json();
        setCategories(d.categories || []);
        setSubcategories(d.subcategories || []);
      }
    } catch { /* ignore */ }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadProducts(), loadOrders(), loadStats(), loadCategories()]);
    setLoading(false);
  }, [loadProducts, loadOrders, loadStats, loadCategories]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // ──────────────── Form handlers ────────────────
  const resetForm = () => {
    setForm({
      name: '', price: '', description: '',
      category_id: '', subcategory_id: '',
      badge: '',
      is_available: true, is_adult: false, is_vip: false, requires_variant: false,
      pack_quantity: '', pack_weight_kg: '', stock_quantity: '',
      image_url: '', gallery_urls: [],
    });
    setEditingProduct(null);
  };

  const openNew = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (p: SellerProduct) => {
    setEditingProduct(p);
    let gallery: string[] = [];
    try {
      if (p.gallery_urls) gallery = typeof p.gallery_urls === 'string' ? JSON.parse(p.gallery_urls) : p.gallery_urls;
    } catch { gallery = []; }
    setForm({
      name: p.name || '',
      price: String(p.price ?? ''),
      description: p.description || '',
      category_id: p.category_id ? String(p.category_id) : '',
      subcategory_id: p.subcategory_id ? String(p.subcategory_id) : '',
      badge: p.badge || '',
      is_available: p.is_available !== false,
      is_adult: !!p.is_adult,
      is_vip: !!p.is_vip,
      requires_variant: !!p.requires_variant,
      pack_quantity: p.pack_quantity ? String(p.pack_quantity) : '',
      pack_weight_kg: p.pack_weight_kg ? String(p.pack_weight_kg) : '',
      stock_quantity: p.stock_quantity ? String(p.stock_quantity) : '',
      image_url: p.image_url || '',
      gallery_urls: gallery,
    });
    setShowForm(true);
  };

  const handleImageUpload = async (file: File, asCover: boolean) => {
    if (!file || !user) return;
    setUploading(true);
    const url = await uploadFile(file, 'seller', user.id);
    setUploading(false);
    if (!url) { show('Ошибка загрузки фото', 'error'); return; }
    if (asCover || !form.image_url) {
      setForm(f => ({ ...f, image_url: url }));
    } else {
      setForm(f => ({ ...f, gallery_urls: [...f.gallery_urls, url].slice(0, 7) }));
    }
  };

  const removeGalleryImage = (i: number) => {
    setForm(f => ({ ...f, gallery_urls: f.gallery_urls.filter((_, idx) => idx !== i) }));
  };

  const handleSave = async () => {
    if (!user || !form.name.trim()) { show('Введите название', 'error'); return; }
    setSaving(true);
    const payload = {
      user_id: user.id,
      name: form.name.trim(),
      price: parseFloat(form.price) || 0,
      description: form.description.trim(),
      category_id: form.category_id || null,
      subcategory_id: form.subcategory_id || null,
      badge: form.badge || null,
      is_available: form.is_available,
      is_adult: form.is_adult,
      is_vip: !!(user?.is_vip_seller && form.is_vip),
      requires_variant: !!form.requires_variant,
      pack_quantity: form.pack_quantity || null,
      pack_weight_kg: form.pack_weight_kg || null,
      stock_quantity: form.stock_quantity || null,
      image_url: form.image_url || null,
      gallery_urls: form.gallery_urls,
    };
    try {
      const url = editingProduct
        ? `${API_BASE}/api/seller/products/${editingProduct.id}`
        : `${API_BASE}/api/seller/products`;
      const method = editingProduct ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setShowForm(false);
        resetForm();
        await Promise.all([loadProducts(), loadStats()]);
        show(editingProduct ? 'Товар обновлён' : 'Товар добавлен', 'success');
      } else {
        const err = await res.json().catch(() => ({}));
        show(err.error || 'Ошибка сохранения', 'error');
      }
    } catch {
      show('Ошибка сохранения', 'error');
    }
    setSaving(false);
  };

  const handleDelete = async (id: number) => {
    if (!user || !confirm('Удалить товар?')) return;
    try {
      await fetch(`${API_BASE}/api/seller/products/${id}?user_id=${user.id}`, { method: 'DELETE' });
      await Promise.all([loadProducts(), loadStats()]);
      show('Товар удалён', 'success');
    } catch { show('Ошибка удаления', 'error'); }
  };

  const toggleAvailable = async (p: SellerProduct) => {
    if (!user) return;
    try {
      await fetch(`${API_BASE}/api/seller/products/${p.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user.id, is_available: !p.is_available }),
      });
      await loadProducts();
    } catch { /* ignore */ }
  };

  const updateOrderStatus = async (oid: number, status: string) => {
    if (!user) return;
    try {
      await fetch(`${API_BASE}/api/seller/orders/${oid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user.id, status }),
      });
      await Promise.all([loadOrders(), loadStats()]);
      show('Статус обновлён', 'success');
    } catch { show('Ошибка', 'error'); }
  };

  // ──────────────── Derived ────────────────
  const filteredSubcategories = useMemo(
    () => subcategories.filter(s => !form.category_id || s.category_id === Number(form.category_id)),
    [subcategories, form.category_id]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter(p => {
      if (filter === 'active' && !p.is_available) return false;
      if (filter === 'inactive' && p.is_available) return false;
      if (filter === 'pending' && p.approval_status !== 'pending') return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, filter, search]);

  const fmtMoney = (n: number) => `${Math.round(n).toLocaleString('ru-RU')} ₽`;

  // ──────────────── Guards ────────────────
  if (!user?.is_seller) {
    return (
      <section className="py-10 min-h-[60vh]">
        <div className="max-w-[800px] mx-auto px-5 text-center">
          <div className="mb-6">
            <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary transition-colors">
              <ArrowLeft size={16} /> На главную
            </Link>
          </div>
          <Package size={48} className="mx-auto text-border mb-4" />
          <h2 className="text-xl font-bold text-text mb-2">Кабинет продавца</h2>
          <p className="text-muted text-sm mb-4">
            {user ? 'Ваш аккаунт не имеет статуса продавца. Обратитесь к администратору.' : 'Войдите, чтобы получить доступ к кабинету продавца.'}
          </p>
          {!user && (
            <button onClick={() => openAuth('login')} className="px-6 py-2.5 bg-primary text-white rounded-xl text-sm font-bold cursor-pointer hover:bg-primary-dark transition">
              Войти
            </button>
          )}
        </div>
      </section>
    );
  }

  // ──────────────── Render ────────────────
  return (
    <section className="py-8 min-h-[60vh]">
      <div className="max-w-[1100px] mx-auto px-5">
        <div className="mb-4 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted hover:text-primary transition-colors">
            <ArrowLeft size={16} /> На главную
          </Link>
          <button onClick={loadAll} className="text-xs text-muted hover:text-primary flex items-center gap-1.5">
            <Activity size={14} /> Обновить
          </button>
        </div>

        <div className="mb-6">
          <span className="inline-block px-3.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold tracking-wider uppercase mb-2.5">
            Продавец
          </span>
          <h2 className="text-[28px] font-extrabold text-text max-sm:text-xl">Кабинет продавца</h2>
          <p className="text-sm text-muted mt-1.5">Управляйте товарами, заказами и следите за аналитикой</p>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-4 gap-3 mb-6 max-md:grid-cols-2">
          <StatCard icon={<Package size={18} />} label="Всего товаров" value={stats.total_products ?? 0} tone="primary" />
          <StatCard icon={<CheckCircle2 size={18} />} label="Активных" value={stats.active_products ?? 0} tone="green" />
          <StatCard icon={<ShoppingCart size={18} />} label="Заказов" value={stats.total_orders ?? 0} sub={stats.new_orders ? `${stats.new_orders} новых` : ''} tone="blue" />
          <StatCard icon={<DollarSign size={18} />} label="Выручка" value={fmtMoney(stats.total_revenue || 0)} sub={stats.avg_order_value ? `Средний чек ${fmtMoney(stats.avg_order_value)}` : ''} tone="amber" />
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 mb-5 border-b border-border">
          <TabBtn active={tab === 'products'} onClick={() => setTab('products')} icon={<Package size={15} />} label="Товары" count={products.length} />
          <TabBtn active={tab === 'orders'} onClick={() => setTab('orders')} icon={<ShoppingCart size={15} />} label="Заказы" count={orders.length} badge={stats.new_orders} />
          <TabBtn active={tab === 'analytics'} onClick={() => setTab('analytics')} icon={<BarChart3 size={15} />} label="Аналитика" />
        </div>

        {loading && tab === 'products' && !products.length ? (
          <div className="text-center py-12 text-muted">
            <Loader2 size={24} className="mx-auto animate-spin mb-2" />
            Загрузка...
          </div>
        ) : (
          <>
            {tab === 'products' && (
              <ProductsTab
                products={filteredProducts}
                allCount={products.length}
                filter={filter}
                setFilter={setFilter}
                search={search}
                setSearch={setSearch}
                categories={categories}
                onNew={openNew}
                onEdit={openEdit}
                onDelete={handleDelete}
                onToggle={toggleAvailable}
              />
            )}
            {tab === 'orders' && (
              <OrdersTab orders={orders} onUpdate={updateOrderStatus} fmtMoney={fmtMoney} />
            )}
            {tab === 'analytics' && (
              <AnalyticsTab stats={stats} fmtMoney={fmtMoney} />
            )}
          </>
        )}

        {/* Product form modal */}
        {showForm && (
          <ProductFormModal
            form={form}
            setForm={setForm}
            categories={categories}
            filteredSubcategories={filteredSubcategories}
            editingProduct={editingProduct}
            saving={saving}
            uploading={uploading}
            isVipSeller={!!user?.is_vip_seller}
            onSave={handleSave}
            onClose={() => { setShowForm(false); resetForm(); }}
            onImageUpload={handleImageUpload}
            onRemoveGalleryImage={removeGalleryImage}
          />
        )}
      </div>
    </section>
  );
}

// ═══════════════════ Sub-components ═══════════════════

function StatCard({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string | number; sub?: string; tone: 'primary' | 'green' | 'blue' | 'amber' }) {
  const tones = {
    primary: 'bg-primary/10 text-primary',
    green: 'bg-green-100 text-green-600',
    blue: 'bg-blue-100 text-blue-600',
    amber: 'bg-amber-100 text-amber-600',
  };
  return (
    <div className="bg-card border border-border rounded-xl p-3.5 flex items-center gap-3">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tones[tone]}`}>{icon}</div>
      <div className="min-w-0">
        <div className="text-[17px] font-extrabold text-text leading-tight truncate">{value}</div>
        <div className="text-[11px] text-muted font-medium">{label}</div>
        {sub && <div className="text-[10px] text-muted/80 mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

function TabBtn({ active, onClick, icon, label, count, badge }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; count?: number; badge?: number }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 px-4 py-2.5 text-[13px] font-semibold border-b-2 transition-all cursor-pointer ${
        active ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-text'
      }`}
    >
      {icon} {label}
      {count !== undefined && <span className="text-[10px] text-muted/70">({count})</span>}
      {badge ? (
        <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-danger text-white text-[10px] font-bold flex items-center justify-center">{badge}</span>
      ) : null}
    </button>
  );
}

function ProductsTab({ products, allCount, filter, setFilter, search, setSearch, categories, onNew, onEdit, onDelete, onToggle }: {
  products: SellerProduct[]; allCount: number;
  filter: 'all' | 'active' | 'inactive' | 'pending';
  setFilter: (f: 'all' | 'active' | 'inactive' | 'pending') => void;
  search: string; setSearch: (v: string) => void;
  categories: Category[];
  onNew: () => void;
  onEdit: (p: SellerProduct) => void;
  onDelete: (id: number) => void;
  onToggle: (p: SellerProduct) => void;
}) {
  const catName = (id?: number | null) => categories.find(c => c.id === id)?.name || '';
  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-4 max-sm:flex-col max-sm:items-stretch">
        <div className="flex items-center gap-2 flex-wrap">
          <FilterBtn active={filter === 'all'} onClick={() => setFilter('all')} label={`Все (${allCount})`} />
          <FilterBtn active={filter === 'active'} onClick={() => setFilter('active')} label="Активные" />
          <FilterBtn active={filter === 'inactive'} onClick={() => setFilter('inactive')} label="Скрытые" />
          <FilterBtn active={filter === 'pending'} onClick={() => setFilter('pending')} label="На модерации" />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Поиск..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="px-3 py-2 border border-border rounded-lg text-sm bg-white focus:outline-none focus:border-primary w-[180px]"
          />
          <button onClick={onNew} className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-lg text-sm font-bold cursor-pointer hover:bg-primary-dark transition whitespace-nowrap">
            <Plus size={15} /> Добавить
          </button>
        </div>
      </div>

      {products.length === 0 ? (
        <div className="text-center py-12 bg-card border border-border rounded-xl">
          <Package size={40} className="mx-auto text-border mb-3" />
          <p className="text-muted text-sm">{allCount === 0 ? 'У вас пока нет товаров. Добавьте первый!' : 'По фильтру ничего не найдено.'}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {products.map(p => (
            <div key={p.id} className="flex items-center gap-4 bg-card border border-border rounded-xl p-3.5 max-sm:flex-col max-sm:items-start hover:border-primary/40 transition-colors">
              <div className="w-14 h-14 rounded-lg overflow-hidden bg-surface flex items-center justify-center shrink-0">
                {p.image_url ? (
                  <img src={p.image_url} alt={p.name} className="w-full h-full object-cover" />
                ) : (
                  <ImageIcon size={22} className="text-border" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="text-[15px] font-bold text-text">{p.name}</div>
                  {p.badge && <BadgeChip badge={p.badge} />}
                  {p.is_adult && <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-600 text-[10px] font-bold">18+</span>}
                  {p.approval_status === 'pending' && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[10px] font-bold">На модерации</span>}
                  {p.approval_status === 'rejected' && <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">Отклонён</span>}
                </div>
                <div className="text-xs text-muted mt-0.5 line-clamp-1">{p.description || 'Без описания'}</div>
                <div className="flex items-center gap-3 mt-1 text-xs">
                  <span className="font-semibold text-primary">{p.price ? `${Number(p.price).toLocaleString('ru-RU')} ₽` : 'Цена не указана'}</span>
                  {catName(p.category_id) && <span className="text-muted">{catName(p.category_id)}</span>}
                  {p.stock_quantity !== null && p.stock_quantity !== undefined && (
                    <span className="text-muted">На складе: {p.stock_quantity}</span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => onToggle(p)}
                  title={p.is_available ? 'Скрыть' : 'Показать'}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition ${
                    p.is_available ? 'bg-green-100 text-green-600 hover:bg-green-200' : 'bg-gray-100 text-muted hover:bg-gray-200'
                  }`}
                >
                  {p.is_available ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                <button onClick={() => onEdit(p)} className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center cursor-pointer hover:bg-primary/20 transition">
                  <Edit3 size={15} />
                </button>
                <button onClick={() => onDelete(p.id)} className="w-9 h-9 rounded-lg bg-danger/10 text-danger flex items-center justify-center cursor-pointer hover:bg-danger/20 transition">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FilterBtn({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition ${
        active ? 'bg-primary text-white' : 'bg-surface text-muted hover:bg-border/40'
      }`}
    >
      {label}
    </button>
  );
}

function BadgeChip({ badge }: { badge: string }) {
  const labels: Record<string, string> = { new: 'Новинка', hit: 'Хит', sale: 'Скидка', tasty: 'Вкусно', profitable: 'Выгодно', healthy: 'Полезно', rare: 'Редкое' };
  const colors: Record<string, string> = {
    new: 'bg-blue-100 text-blue-700', hit: 'bg-red-100 text-red-700', sale: 'bg-green-100 text-green-700',
    tasty: 'bg-orange-100 text-orange-700', profitable: 'bg-emerald-100 text-emerald-700',
    healthy: 'bg-teal-100 text-teal-700', rare: 'bg-purple-100 text-purple-700',
  };
  return <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${colors[badge] || 'bg-gray-100 text-gray-700'}`}>{labels[badge] || badge}</span>;
}

function OrdersTab({ orders, onUpdate, fmtMoney }: { orders: SellerOrder[]; onUpdate: (id: number, status: string) => void; fmtMoney: (n: number) => string }) {
  if (orders.length === 0) {
    return (
      <div className="text-center py-12 bg-card border border-border rounded-xl">
        <ShoppingCart size={40} className="mx-auto text-border mb-3" />
        <p className="text-muted text-sm">У вас пока нет заказов.</p>
        <p className="text-muted text-xs mt-1.5">Когда покупатели начнут заказывать ваши товары, они появятся здесь.</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {orders.map(o => {
        let items: { name?: string; quantity?: number; price?: number }[] = [];
        try { items = JSON.parse(o.items || '[]'); } catch { items = []; }
        const stat = STATUS_LABELS[o.status] || { label: o.status, color: 'bg-gray-100 text-gray-700' };
        return (
          <div key={o.id} className="bg-card border border-border rounded-xl p-4">
            <div className="flex items-start justify-between mb-3 gap-3 flex-wrap">
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-[15px] font-bold text-text">Заказ #{o.id}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${stat.color}`}>{stat.label}</span>
                </div>
                <div className="text-xs text-muted">
                  {o.created_at ? new Date(o.created_at).toLocaleString('ru-RU') : ''}
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-extrabold text-primary">{fmtMoney(Number(o.total) || 0)}</div>
                <div className="text-[10px] text-muted">{items.length} позиций</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs max-sm:grid-cols-1">
              <div>
                <div className="text-muted mb-0.5">Покупатель</div>
                <div className="font-semibold text-text">{o.full_name}</div>
                <div className="text-muted">{o.phone}</div>
                {o.address && <div className="text-muted mt-0.5">{o.address}</div>}
              </div>
              <div>
                <div className="text-muted mb-0.5">Товары</div>
                <div className="space-y-0.5">
                  {items.slice(0, 5).map((it, i) => (
                    <div key={i} className="text-text">• {it.name || '—'} × {it.quantity || 1}</div>
                  ))}
                  {items.length > 5 && <div className="text-muted">и ещё {items.length - 5}</div>}
                </div>
              </div>
            </div>
            {o.comment && (
              <div className="mt-2 text-xs text-muted italic border-l-2 border-border pl-2">{o.comment}</div>
            )}
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              {(['processing', 'ready', 'delivered', 'cancelled'] as const).map(s => (
                <button
                  key={s}
                  onClick={() => onUpdate(o.id, s)}
                  disabled={o.status === s}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition disabled:opacity-40 disabled:cursor-not-allowed ${
                    s === 'cancelled' ? 'bg-red-100 text-red-700 hover:bg-red-200' : 'bg-primary/10 text-primary hover:bg-primary/20'
                  }`}
                >
                  {STATUS_LABELS[s]?.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AnalyticsTab({ stats, fmtMoney }: { stats: SellerStatsResp; fmtMoney: (n: number) => string }) {
  const daily = stats.daily_revenue || [];
  const maxRev = Math.max(1, ...daily.map(d => d.revenue));
  const top = stats.top_products || [];
  const byCat = stats.by_category || [];
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  return (
    <div className="space-y-6">
      {/* KPI detail row */}
      <div className="grid grid-cols-4 gap-3 max-md:grid-cols-2">
        <KpiBox label="Паушальная выручка" value={fmtMoney(stats.total_revenue || 0)} icon={<DollarSign size={16} />} tone="amber" />
        <KpiBox label="Оплаченная выручка" value={fmtMoney(stats.paid_revenue || 0)} icon={<CheckCircle2 size={16} />} tone="green" />
        <KpiBox label="Средний чек" value={fmtMoney(stats.avg_order_value || 0)} icon={<TrendingUp size={16} />} tone="blue" />
        <KpiBox label="Показы товаров" value={(stats.total_views || 0).toLocaleString('ru-RU')} icon={<Eye size={16} />} tone="primary" />
      </div>

      {/* Revenue chart (last 30 days) */}
      <div className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-[15px] font-bold text-text flex items-center gap-2">
            <BarChart3 size={16} className="text-primary" /> Выручка за 30 дней
          </h3>
          <span className="text-xs text-muted">
            {daily.length} {daily.length === 1 ? 'день' : daily.length < 5 ? 'дня' : 'дней'}
          </span>
        </div>
        {daily.length === 0 ? (
          <div className="text-center py-10 text-muted text-sm">
            Нет данных за последние 30 дней
          </div>
        ) : (
          <div className="relative pt-10">
            <div className="flex items-end gap-1 h-36 overflow-x-auto pb-2">
              {daily.map((d, i) => {
                const h = Math.max(6, (d.revenue / maxRev) * 120);
                const isActive = hoverIdx === i;
                const prettyDate = (() => {
                  try {
                    const dt = new Date(d.day);
                    if (!isNaN(dt.getTime())) {
                      return dt.toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', weekday: 'short' });
                    }
                  } catch { /* fallthrough */ }
                  return d.day;
                })();
                return (
                  <div
                    key={i}
                    className="flex flex-col items-center gap-1 min-w-[28px] relative cursor-pointer"
                    onMouseEnter={() => setHoverIdx(i)}
                    onMouseLeave={() => setHoverIdx(v => (v === i ? null : v))}
                  >
                    <div className="relative flex-1 flex items-end w-full">
                      <div
                        className={`w-full rounded-t-md transition-all ${isActive ? 'bg-gradient-to-t from-primary-dark to-primary shadow-[0_0_16px_rgba(107,165,215,0.45)]' : 'bg-gradient-to-t from-primary to-primary-light'}`}
                        style={{ height: h }}
                      />
                    </div>
                    <div className={`text-[9px] whitespace-nowrap transition-colors ${isActive ? 'text-primary font-bold' : 'text-muted'}`}>{d.day.slice(5)}</div>
                    {isActive && (
                      <div
                        className="absolute bottom-full mb-2 z-20 left-1/2 -translate-x-1/2 pointer-events-none"
                        style={{ minWidth: 160 }}
                      >
                        <div className="bg-white border border-primary/25 shadow-[0_8px_24px_rgba(107,165,215,0.25)] rounded-xl px-3 py-2.5 text-left">
                          <div className="text-[10px] font-bold text-muted uppercase tracking-wider mb-1">{prettyDate}</div>
                          <div className="flex items-center justify-between gap-4 mb-0.5">
                            <span className="text-[11px] text-muted">Выручка</span>
                            <span className="text-[13px] font-extrabold text-primary whitespace-nowrap">{fmtMoney(d.revenue)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-[11px] text-muted">Заказов</span>
                            <span className="text-[12px] font-bold text-text">{d.orders ?? 0}</span>
                          </div>
                        </div>
                        {/* Tooltip arrow */}
                        <div className="w-0 h-0 mx-auto -mt-px" style={{ borderLeft: '6px solid transparent', borderRight: '6px solid transparent', borderTop: '6px solid rgba(107,165,215,0.25)' }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Top products + categories */}
      <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-[15px] font-bold text-text flex items-center gap-2 mb-3">
            <TrendingUp size={16} className="text-primary" /> Популярные товары
          </h3>
          {top.length === 0 ? (
            <div className="text-center py-6 text-muted text-sm">Пока нет данных</div>
          ) : (
            <div className="space-y-2">
              {top.map((p, i) => (
                <div key={p.id} className="flex items-center gap-3 p-2 rounded-lg bg-surface">
                  <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">{i + 1}</div>
                  <div className="w-9 h-9 rounded bg-white border border-border overflow-hidden shrink-0 flex items-center justify-center">
                    {p.image_url ? <img src={p.image_url} alt="" className="w-full h-full object-cover" /> : <ImageIcon size={14} className="text-border" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-text truncate">{p.name}</div>
                    <div className="text-[10px] text-muted">{Number(p.price).toLocaleString('ru-RU')} ₽ · {p.views_count} показов</div>
                  </div>
                  {!p.is_available && <EyeOff size={13} className="text-muted shrink-0" />}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-card border border-border rounded-xl p-5">
          <h3 className="text-[15px] font-bold text-text flex items-center gap-2 mb-3">
            <Layers size={16} className="text-primary" /> По категориям
          </h3>
          {byCat.length === 0 ? (
            <div className="text-center py-6 text-muted text-sm">Нет товаров</div>
          ) : (
            <div className="space-y-2">
              {byCat.map((c, i) => {
                const total = byCat.reduce((s, x) => s + x.count, 0) || 1;
                const pct = (c.count / total) * 100;
                return (
                  <div key={i}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-text font-semibold truncate">{c.category}</span>
                      <span className="text-muted">{c.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface overflow-hidden">
                      <div className="h-full bg-gradient-to-r from-primary to-primary-light" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Status breakdown */}
      <div className="grid grid-cols-4 gap-3 max-md:grid-cols-2">
        <MiniStat icon={<Clock size={14} />} label="Новых заказов" value={stats.new_orders || 0} color="text-blue-600" />
        <MiniStat icon={<CheckCircle2 size={14} />} label="Выполнено" value={stats.done_orders || 0} color="text-green-600" />
        <MiniStat icon={<AlertCircle size={14} />} label="На модерации" value={stats.pending_products || 0} color="text-amber-600" />
        <MiniStat icon={<Ban size={14} />} label="Отклонено" value={stats.rejected_products || 0} color="text-red-600" />
      </div>
    </div>
  );
}

function KpiBox({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: 'primary' | 'green' | 'blue' | 'amber' }) {
  const tones = {
    primary: { border: 'border-primary/15', text: 'text-primary', from: 'rgba(107,165,215,0.14)', via: 'rgba(107,165,215,0.06)', to: 'rgba(255,255,255,0)' },
    green: { border: 'border-green-500/15', text: 'text-green-600', from: 'rgba(34,197,94,0.14)', via: 'rgba(34,197,94,0.05)', to: 'rgba(255,255,255,0)' },
    blue: { border: 'border-blue-500/15', text: 'text-blue-600', from: 'rgba(59,130,246,0.14)', via: 'rgba(59,130,246,0.05)', to: 'rgba(255,255,255,0)' },
    amber: { border: 'border-amber-500/15', text: 'text-amber-600', from: 'rgba(245,158,11,0.16)', via: 'rgba(245,158,11,0.06)', to: 'rgba(255,255,255,0)' },
  };
  const t = tones[tone];
  // Layered gradient: subtle colored highlight in top-left fades smoothly to card background through a middle stop,
  // preventing the hard edge at the bottom of the block.
  const style: React.CSSProperties = {
    backgroundImage: `radial-gradient(120% 100% at 0% 0%, ${t.from} 0%, ${t.via} 45%, ${t.to} 85%)`,
    backgroundColor: '#FFFFFF',
  };
  return (
    <div className={`rounded-xl border p-4 ${t.border} ${t.text}`} style={style}>
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider mb-1.5">
        {icon} {label}
      </div>
      <div className="text-[20px] font-extrabold text-text">{value}</div>
    </div>
  );
}

function MiniStat({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
  return (
    <div className="bg-card border border-border rounded-xl p-3 flex items-center gap-2">
      <div className={`shrink-0 ${color}`}>{icon}</div>
      <div className="min-w-0">
        <div className="text-[15px] font-bold text-text">{value}</div>
        <div className="text-[10px] text-muted truncate">{label}</div>
      </div>
    </div>
  );
}

// ═══════════════════ Product form modal ═══════════════════
function ProductFormModal({
  form, setForm, categories, filteredSubcategories, editingProduct,
  saving, uploading, isVipSeller, onSave, onClose, onImageUpload, onRemoveGalleryImage,
}: {
  form: {
    name: string; price: string; description: string;
    category_id: string; subcategory_id: string; badge: string;
    is_available: boolean; is_adult: boolean; is_vip: boolean; requires_variant: boolean;
    pack_quantity: string; pack_weight_kg: string; stock_quantity: string;
    image_url: string; gallery_urls: string[];
  };
  setForm: React.Dispatch<React.SetStateAction<{
    name: string; price: string; description: string;
    category_id: string; subcategory_id: string; badge: string;
    is_available: boolean; is_adult: boolean; is_vip: boolean; requires_variant: boolean;
    pack_quantity: string; pack_weight_kg: string; stock_quantity: string;
    image_url: string; gallery_urls: string[];
  }>>;
  isVipSeller: boolean;
  categories: Category[];
  filteredSubcategories: Subcategory[];
  editingProduct: SellerProduct | null;
  saving: boolean; uploading: boolean;
  onSave: () => void;
  onClose: () => void;
  onImageUpload: (file: File, asCover: boolean) => void;
  onRemoveGalleryImage: (i: number) => void;
}) {
  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/50 p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-2xl shadow-xl my-4 max-h-[92vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-bold text-text">{editingProduct ? 'Редактировать товар' : 'Новый товар'}</h3>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-surface flex items-center justify-center text-muted hover:text-text cursor-pointer">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-4">
          {/* Name + Price */}
          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <Field label="Название *">
              <input type="text" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} placeholder="Например: Мёд цветочный, 500г" className={inputCls} />
            </Field>
            <Field label="Цена (₽) *">
              <input type="number" value={form.price} onChange={e => setForm(p => ({ ...p, price: e.target.value }))} placeholder="350" className={inputCls} />
            </Field>
          </div>

          {/* Description */}
          <Field label="Описание">
            <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} rows={3} placeholder="Подробное описание товара..." className={`${inputCls} resize-y`} />
          </Field>

          {/* Category/Subcategory */}
          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <Field label="Категория">
              <select value={form.category_id} onChange={e => setForm(p => ({ ...p, category_id: e.target.value, subcategory_id: '' }))} className={selectCls} style={selectStyle}>
                <option value="">Без категории</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Подкатегория">
              <select value={form.subcategory_id} onChange={e => setForm(p => ({ ...p, subcategory_id: e.target.value }))} disabled={!form.category_id} className={selectCls} style={selectStyle}>
                <option value="">Без подкатегории</option>
                {filteredSubcategories.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          </div>

          {/* Badge + Stock */}
          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <Field label="Значок">
              <select value={form.badge} onChange={e => setForm(p => ({ ...p, badge: e.target.value }))} className={selectCls} style={selectStyle}>
                {BADGE_OPTIONS.map(b => <option key={b.v} value={b.v}>{b.l}</option>)}
              </select>
            </Field>
            <Field label="Количество на складе">
              <input type="number" value={form.stock_quantity} onChange={e => setForm(p => ({ ...p, stock_quantity: e.target.value }))} placeholder="Напр. 50" className={inputCls} />
            </Field>
          </div>

          {/* Pack qty + weight */}
          <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            <Field label="Кол-во в упаковке">
              <input type="number" value={form.pack_quantity} onChange={e => setForm(p => ({ ...p, pack_quantity: e.target.value }))} placeholder="Напр. 4" className={inputCls} />
            </Field>
            <Field label="Вес (кг)">
              <input type="number" step="0.001" value={form.pack_weight_kg} onChange={e => setForm(p => ({ ...p, pack_weight_kg: e.target.value }))} placeholder="Напр. 1.145" className={inputCls} />
            </Field>
          </div>

          {/* Checkboxes */}
          <div className="flex items-center gap-3 flex-wrap p-3.5 bg-white border border-border rounded-lg">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-text cursor-pointer px-3 py-2 rounded-md hover:bg-surface transition-colors">
              <input type="checkbox" checked={form.is_available} onChange={e => setForm(p => ({ ...p, is_available: e.target.checked }))} className={checkboxCls} />
              Доступен для заказа
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-text cursor-pointer px-3 py-2 rounded-md hover:bg-surface transition-colors">
              <input type="checkbox" checked={form.is_adult} onChange={e => setForm(p => ({ ...p, is_adult: e.target.checked }))} className={checkboxAdultCls} />
              <span className="text-red-600">🔞 18+</span>
            </label>
            {isVipSeller && (
              <label
                className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer px-3 py-2 rounded-md hover:bg-amber-50 transition-colors border border-amber-200 bg-amber-50/40"
                title="Товар появится в VIP-каталоге и будет виден только участникам с VIP-доступом."
              >
                <input
                  type="checkbox"
                  checked={form.is_vip}
                  onChange={e => setForm(p => ({ ...p, is_vip: e.target.checked }))}
                  className={checkboxCls}
                />
                <span className="text-amber-700">👑 В VIP-каталог</span>
              </label>
            )}
          </div>
          {isVipSeller && form.is_vip && (
            <p className="text-[11px] text-amber-700 mt-1 ml-1">Этот товар появится только в VIP-каталоге и НЕ будет виден на главной.</p>
          )}

          {/* Product type: variant-specification — NOT a badge */}
          <div className="mt-3 p-3.5 bg-fuchsia-50/40 border border-fuchsia-200 rounded-lg">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requires_variant}
                onChange={e => setForm(p => ({ ...p, requires_variant: e.target.checked }))}
                className={checkboxCls + ' mt-0.5'}
              />
              <span className="flex-1">
                <span className="block text-sm font-bold text-fuchsia-800">🎯 Товар с уточнением варианта</span>
                <span className="block text-[11px] text-fuchsia-700 mt-0.5 leading-snug">
                  Отдельный тип товара. При заказе покупатель <b>обязательно</b> пишет, какой именно вариант ему нужен (например: какой аромат парфюма, какая модель, какой цвет), и может прикрепить фото/референс. Админ увидит это в деталях заказа.
                </span>
              </span>
            </label>
          </div>


          {/* Images */}
          <div>
            <div className="text-xs font-semibold text-muted mb-2">Фотографии</div>
            <div className="flex items-center gap-2 flex-wrap">
              {form.image_url && (
                <div className="relative w-20 h-20 rounded-lg overflow-hidden border-2 border-primary">
                  <img src={form.image_url} alt="" className="w-full h-full object-cover" />
                  <button type="button" onClick={() => setForm(p => ({ ...p, image_url: '' }))} className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-danger text-white flex items-center justify-center cursor-pointer">
                    <X size={11} />
                  </button>
                  <div className="absolute bottom-0 left-0 right-0 bg-primary/90 text-white text-[9px] font-bold text-center py-0.5">ОБЛОЖКА</div>
                </div>
              )}
              {form.gallery_urls.map((url, i) => (
                <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-border">
                  <img src={url} alt="" className="w-full h-full object-cover" />
                  <button type="button" onClick={() => onRemoveGalleryImage(i)} className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-danger text-white flex items-center justify-center cursor-pointer">
                    <X size={11} />
                  </button>
                </div>
              ))}
              {(form.gallery_urls.length + (form.image_url ? 1 : 0)) < 7 && (
                <label className="w-20 h-20 rounded-lg border-2 border-dashed border-border flex flex-col items-center justify-center cursor-pointer hover:border-primary hover:bg-primary/5 transition">
                  {uploading ? (
                    <Loader2 size={18} className="animate-spin text-muted" />
                  ) : (
                    <>
                      <Upload size={18} className="text-muted" />
                      <span className="text-[9px] text-muted mt-0.5">До 7 фото</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) onImageUpload(f, !form.image_url);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          {/* Moderation note (if rejected) */}
          {editingProduct?.moderation_note && editingProduct.approval_status === 'rejected' && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3">
              <div className="text-xs font-bold text-red-700 mb-1">Комментарий модератора</div>
              <div className="text-xs text-red-900">{editingProduct.moderation_note}</div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 pt-2">
            <button
              onClick={onSave}
              disabled={saving || !form.name.trim()}
              className="flex-1 py-2.5 bg-primary text-white rounded-lg text-sm font-bold cursor-pointer hover:bg-primary-dark transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {saving && <Loader2 size={15} className="animate-spin" />}
              {saving ? 'Сохранение...' : editingProduct ? 'Сохранить' : 'Добавить товар'}
            </button>
            <button onClick={onClose} className="px-5 py-2.5 bg-surface text-muted rounded-lg text-sm font-semibold cursor-pointer hover:bg-border/50 transition">
              Отмена
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const inputCls = 'w-full px-3 py-2 border border-border rounded-lg text-sm bg-white focus:outline-none focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed';

// Select styling: uses appearance-none + inline chevron SVG, with left padding for the icon indicator
const selectCls = 'w-full pl-3 pr-9 py-2 border border-border rounded-lg text-sm bg-white focus:outline-none focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed appearance-none bg-no-repeat cursor-pointer [background-position:right_10px_center] [background-size:14px]';

// Chevron SVG encoded for the select dropdowns (uses primary color stroke)
const selectStyle: React.CSSProperties = {
  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%236BA5D7' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
};

// Visible custom checkbox styling
const checkboxCls = 'w-5 h-5 rounded border-[1.5px] border-border bg-white checked:bg-primary checked:border-primary appearance-none cursor-pointer relative shrink-0 transition-colors checked:after:content-["✓"] checked:after:absolute checked:after:inset-0 checked:after:flex checked:after:items-center checked:after:justify-center checked:after:text-white checked:after:text-[13px] checked:after:font-bold';
const checkboxAdultCls = 'w-5 h-5 rounded border-[1.5px] border-border bg-white checked:bg-red-500 checked:border-red-500 appearance-none cursor-pointer relative shrink-0 transition-colors checked:after:content-["✓"] checked:after:absolute checked:after:inset-0 checked:after:flex checked:after:items-center checked:after:justify-center checked:after:text-white checked:after:text-[13px] checked:after:font-bold';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-muted mb-1.5">{label}</label>
      {children}
    </div>
  );
}
