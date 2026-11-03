import { create } from 'zustand';
import type { Category, Subcategory, Product, Supplier, MusicTrack, User, CartItem, Order, Review } from '../types';
import { loadAllData, fetchSettings, fetchMe, fetchUserOrders, fetchReviews, fetchStats } from '../api/client';
import { getToken, clearToken } from '../api/authToken';

// ==================== APP STORE ====================
interface AppState {
  categories: Category[];
  subcategories: Subcategory[];
  products: Product[];
  suppliers: Supplier[];
  musicTracks: MusicTrack[];
  reviews: Review[];
  turnover: number;
  members: number;
  settings: Record<string, string>;
  loading: boolean;
  loadData: () => Promise<void>;
  loadReviews: () => Promise<void>;
  loadStats: () => Promise<void>;
}

export const useAppStore = create<AppState>((set) => ({
  categories: [],
  subcategories: [],
  products: [],
  suppliers: [],
  musicTracks: [],
  reviews: [],
  turnover: 0,
  members: 0,
  settings: {},
  loading: true,
  loadData: async () => {
    set({ loading: true });
    try {
      const [data, settings] = await Promise.all([loadAllData(), fetchSettings()]);
      set({
        categories: data.categories,
        subcategories: data.subcategories,
        products: data.products,
        suppliers: data.suppliers,
        musicTracks: data.music,
        settings,
        loading: false,
      });
    } catch {
      set({ loading: false });
    }
  },
  loadReviews: async () => {
    const reviews = await fetchReviews();
    set({ reviews });
  },
  loadStats: async () => {
    const { turnover, members } = await fetchStats();
    set({ turnover, members });
  },
}));

// ==================== AUTH STORE ====================
interface AuthState {
  user: User | null;
  authModalOpen: boolean;
  authTab: 'login' | 'register';
  setAuthTab: (tab: 'login' | 'register') => void;
  profileModalOpen: boolean;
  forgotPasswordOpen: boolean;
  setUser: (user: User | null) => void;
  openAuth: (tab?: 'login' | 'register') => void;
  closeAuth: () => void;
  openProfile: () => void;
  closeProfile: () => void;
  openForgotPassword: () => void;
  closeForgotPassword: () => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
  /** Signed in on RefSale, not an approved member yet */
  applicant: User | null;
  joinOpen: boolean;
  setApplicant: (u: User | null) => void;
  closeJoin: () => void;
}

const savedUser = localStorage.getItem('coop_user');

export const useAuthStore = create<AuthState>((set, get) => ({
  user: savedUser ? JSON.parse(savedUser) : null,
  authModalOpen: false,
  authTab: 'login',
  setAuthTab: (tab) => set({ authTab: tab }),
  profileModalOpen: false,
  forgotPasswordOpen: false,
  setUser: (user) => {
    if (user) {
      localStorage.setItem('coop_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('coop_user');
    }
    set({ user });
  },
  // No account here: RefSale's sign-in, then back to this page. Signed in
  // but not a member: the application.
  openAuth: (tab = 'login') => {
    if (getToken()) { set({ joinOpen: true }); return; }
    const next = window.location.pathname + window.location.search;
    window.location.assign(`/?auth=${tab}&next=${encodeURIComponent(next)}`);
  },
  applicant: null,
  joinOpen: false,
  setApplicant: (u) => {
    if (u?.is_approved) { get().setUser(u); set({ applicant: null, joinOpen: false }); return; }
    set({ applicant: u });
  },
  closeJoin: () => set({ joinOpen: false }),
  closeAuth: () => set({ authModalOpen: false }),
  openProfile: () => set({ profileModalOpen: true }),
  closeProfile: () => set({ profileModalOpen: false }),
  openForgotPassword: () => set({ forgotPasswordOpen: true, authModalOpen: false }),
  closeForgotPassword: () => set({ forgotPasswordOpen: false }),
  logout: () => {
    localStorage.removeItem('coop_user');
    clearToken();
    set({ user: null });
    useCartStore.getState().clearCart();
  },
  // The member behind RefSale's token: approved — signed in; not yet — an
  // applicant; no token — a guest
  refreshUser: async () => {
    if (!getToken()) {
      localStorage.removeItem('coop_user');
      set({ user: null, applicant: null });
      return;
    }
    const me = await fetchMe();
    if (!me) {
      localStorage.removeItem('coop_user');
      set({ user: null, applicant: null });
      return;
    }
    if (me.is_approved) {
      localStorage.setItem('coop_user', JSON.stringify(me));
      set({ user: me, applicant: null });
    } else {
      localStorage.removeItem('coop_user');
      set({ user: null, applicant: me });
    }
  },
}));

// ==================== CART STORE ====================
interface CartState {
  items: CartItem[];
  sidebarOpen: boolean;
  addItem: (product: Product) => void;
  removeItem: (productId: number) => void;
  changeQty: (productId: number, delta: number) => void;
  clearCart: () => void;
  openSidebar: () => void;
  closeSidebar: () => void;
  total: () => number;
  totalItems: () => number;
}

const savedCart: CartItem[] = JSON.parse(localStorage.getItem('coop_cart') || '[]');

export const useCartStore = create<CartState>((set, get) => ({
  items: savedCart,
  sidebarOpen: false,
  addItem: (product) => {
    const { items } = get();
    const existing = items.find((i) => i.id === product.id);
    let newItems: CartItem[];
    // Subscriptions: only allow qty=1, don't increment
    const isSub = (product as any).product_type === 'subscription' || !!(product as any).subscription_id;
    if (existing) {
      if (isSub) return; // already in cart
      newItems = items.map((i) => i.id === product.id ? { ...i, qty: i.qty + 1 } : i);
    } else {
      newItems = [...items, {
        id: product.id,
        name: product.name,
        price: product.price,
        image_url: product.image_url,
        qty: 1,
        product_type: product.product_type,
        box_size: product.box_size,
        subscription_id: (product as any).subscription_id || null,
      }];
    }
    localStorage.setItem('coop_cart', JSON.stringify(newItems));
    set({ items: newItems });
  },
  removeItem: (productId) => {
    const newItems = get().items.filter((i) => i.id !== productId);
    localStorage.setItem('coop_cart', JSON.stringify(newItems));
    set({ items: newItems });
  },
  changeQty: (productId, delta) => {
    const { items } = get();
    const item = items.find((i) => i.id === productId);
    if (!item) return;
    const newQty = item.qty + delta;
    if (newQty <= 0) {
      get().removeItem(productId);
    } else {
      const newItems = items.map((i) => i.id === productId ? { ...i, qty: newQty } : i);
      localStorage.setItem('coop_cart', JSON.stringify(newItems));
      set({ items: newItems });
    }
  },
  clearCart: () => {
    localStorage.setItem('coop_cart', '[]');
    set({ items: [] });
  },
  openSidebar: () => set({ sidebarOpen: true }),
  closeSidebar: () => set({ sidebarOpen: false }),
  total: () => get().items.reduce((s, i) => s + (Number(i.price) || 0) * i.qty, 0),
  totalItems: () => get().items.reduce((s, i) => s + i.qty, 0),
}));

// ==================== ORDER STORE ====================
interface OrderState {
  orders: Order[];
  ordersLoading: boolean;
  orderModalOpen: boolean;
  loadOrders: () => Promise<void>;
  openOrderModal: () => void;
  closeOrderModal: () => void;
}

export const useOrderStore = create<OrderState>((set) => ({
  orders: [],
  ordersLoading: false,
  orderModalOpen: false,
  loadOrders: async () => {
    const user = useAuthStore.getState().user;
    if (!user?.id) {
      set({ orders: [], ordersLoading: false });
      return;
    }
    set({ ordersLoading: true });
    try {
      const orders = await fetchUserOrders(user.id);
      set({ orders, ordersLoading: false });
    } catch {
      set({ ordersLoading: false });
    }
  },
  openOrderModal: () => set({ orderModalOpen: true }),
  closeOrderModal: () => set({ orderModalOpen: false }),
}));

// ==================== MUSIC STORE ====================
interface MusicState {
  playing: boolean;
  currentIndex: number;
  audio: HTMLAudioElement | null;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  init: (tracks: MusicTrack[]) => void;
}

export const useMusicStore = create<MusicState>((set, get) => ({
  playing: false,
  currentIndex: 0,
  audio: null,
  init: (tracks) => {
    if (!tracks.length) return;
    const index = Math.floor(Math.random() * tracks.length);
    set({ currentIndex: index });
    const saved = localStorage.getItem('coop_music_enabled');
    if (saved === '1') {
      get().toggle();
    }
  },
  toggle: () => {
    const { playing, audio, currentIndex } = get();
    const tracks = useAppStore.getState().musicTracks;
    if (!tracks.length) return;

    if (!audio) {
      const newAudio = new Audio();
      newAudio.addEventListener('ended', () => {
        const nextIdx = (get().currentIndex + 1) % tracks.length;
        set({ currentIndex: nextIdx });
        newAudio.src = tracks[nextIdx].url;
        newAudio.play().catch(() => {});
      });
      newAudio.src = tracks[currentIndex].url;
      newAudio.play().then(() => {
        set({ playing: true });
        localStorage.setItem('coop_music_enabled', '1');
      }).catch(() => {});
      set({ audio: newAudio });
    } else if (playing) {
      audio.pause();
      set({ playing: false });
      localStorage.setItem('coop_music_enabled', '0');
    } else {
      audio.play().then(() => {
        set({ playing: true });
        localStorage.setItem('coop_music_enabled', '1');
      }).catch(() => {});
    }
  },
  next: () => {
    const { audio, currentIndex } = get();
    const tracks = useAppStore.getState().musicTracks;
    if (!tracks.length || !audio) return;
    const nextIdx = (currentIndex + 1) % tracks.length;
    set({ currentIndex: nextIdx });
    audio.src = tracks[nextIdx].url;
    audio.play().catch(() => {});
  },
  prev: () => {
    const { audio, currentIndex } = get();
    const tracks = useAppStore.getState().musicTracks;
    if (!tracks.length || !audio) return;
    const prevIdx = (currentIndex - 1 + tracks.length) % tracks.length;
    set({ currentIndex: prevIdx });
    audio.src = tracks[prevIdx].url;
    audio.play().catch(() => {});
  },
}));

// ==================== NOTIFICATION STORE ====================
interface Notification {
  id: number;
  text: string;
  type: 'success' | 'error';
}

interface NotificationState {
  notifications: Notification[];
  show: (text: string, type?: 'success' | 'error') => void;
  remove: (id: number) => void;
}

let _notifId = 0;

// ==================== QUICK ORDER STORE ====================
interface QuickOrderState {
  quickCode: string | null;
  isQuickSession: boolean;
  codeModalOpen: boolean;
  checkoutModalOpen: boolean;
  activateQuickSession: (code: string) => void;
  endQuickSession: () => void;
  openCodeModal: () => void;
  closeCodeModal: () => void;
  openQuickCheckout: () => void;
  closeQuickCheckout: () => void;
}

const savedQuickCode = sessionStorage.getItem('coop_quick_code');

export const useQuickOrderStore = create<QuickOrderState>((set) => ({
  quickCode: savedQuickCode || null,
  isQuickSession: !!savedQuickCode,
  codeModalOpen: false,
  checkoutModalOpen: false,
  activateQuickSession: (code) => {
    sessionStorage.setItem('coop_quick_code', code);
    set({ quickCode: code, isQuickSession: true, codeModalOpen: false });
  },
  endQuickSession: () => {
    sessionStorage.removeItem('coop_quick_code');
    set({ quickCode: null, isQuickSession: false, checkoutModalOpen: false });
    useCartStore.getState().clearCart();
  },
  openCodeModal: () => set({ codeModalOpen: true }),
  closeCodeModal: () => set({ codeModalOpen: false }),
  openQuickCheckout: () => set({ checkoutModalOpen: true }),
  closeQuickCheckout: () => set({ checkoutModalOpen: false }),
}));

export const useNotificationStore = create<NotificationState>((set, get) => ({
  notifications: [],
  show: (text, type = 'success') => {
    const id = ++_notifId;
    set({ notifications: [...get().notifications, { id, text, type }] });
    setTimeout(() => get().remove(id), 3500);
  },
  remove: (id) => {
    set({ notifications: get().notifications.filter((n) => n.id !== id) });
  },
}));
