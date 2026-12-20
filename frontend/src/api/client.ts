import type { Category, Subcategory, Product, Supplier, MusicTrack, User, Order, Review, Admin } from '../types';
import { setToken } from './authToken';

// Under refsale.ru/kokonkoop the API is /kokonkoop/api/…
export const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.BASE_URL.replace(/\/$/, '');

async function _api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(API_BASE + path, options);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Ошибка сервера');
  }
  return res.json();
}

function _post<T = unknown>(path: string, body: unknown): Promise<T> {
  return _api<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function _patch<T = unknown>(path: string, body: unknown): Promise<T> {
  return _api<T>(path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function _del(path: string): Promise<unknown> {
  return _api(path, { method: 'DELETE' });
}

// ==================== PUBLIC DATA ====================
interface AllData {
  categories: Category[];
  products: Product[];
  suppliers: Supplier[];
  music: MusicTrack[];
  subcategories: Subcategory[];
}

function quickCodeHeader(): RequestInit {
  let code = '';
  try { code = sessionStorage.getItem('coop_quick_code') || ''; } catch { /* private mode */ }
  return code ? { headers: { 'X-Quick-Code': code } } : {};
}

export async function loadAllData(): Promise<AllData> {
  const [data, subcategories] = await Promise.all([
    // Prices come only to members, or to a guest with a working quick-order code
    _api<AllData>('/api/data', quickCodeHeader()),
    _api<Subcategory[]>('/api/subcategories').catch(() => []),
  ]);
  return {
    categories: data.categories || [],
    products: data.products || [],
    suppliers: data.suppliers || [],
    music: data.music || [],
    subcategories: subcategories || [],
  };
}

// ==================== SETTINGS ====================
export async function fetchSettings(): Promise<Record<string, string>> {
  return _api<Record<string, string>>('/api/settings').catch(() => ({}));
}

// ==================== AUTH ====================
export async function registerUser(
  full_name: string, phone: string, email: string, address: string,
  password: string, telegram_username: string,
  email_verified?: boolean, referral_code?: string
): Promise<{ user?: User; error?: string }> {
  try {
    const res = await _post<{ user?: User; token?: string }>('/api/register', { full_name, phone, email, address, password, telegram_username, email_verified: !!email_verified, referral_code: referral_code || '' });
    if (res.token) setToken(res.token);
    return res;
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

export async function loginUser(email: string, password: string): Promise<{ user?: User; error?: string }> {
  try {
    const res = await _post<{ user?: User; token?: string }>('/api/login', { email, password });
    if (res.token) setToken(res.token);
    return res;
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

export async function updateUser(id: number, updates: Partial<User & { password?: string }>): Promise<{ user?: User; error?: string }> {
  try {
    // Changing the password invalidates every older token, so the server hands
    // back a fresh one to keep this session alive.
    const res = await _patch<{ user?: User; token?: string }>(`/api/user/${id}`, updates);
    if (res.token) setToken(res.token);
    return res;
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

/** The member behind the RefSale token (made on the first visit). */
export async function fetchMe(): Promise<User | null> {
  try {
    const d = await _api<{ user: User }>('/api/me');
    return d.user || null;
  } catch {
    return null;
  }
}

export interface Charter { text: string; url: string; version: string }

/** The cooperative's charter an applicant accepts. */
export async function fetchCharter(): Promise<Charter | null> {
  try { return await _api<Charter>('/api/charter'); } catch { return null; }
}

export async function joinCooperative(data: { address: string; phone: string; telegram_username: string; referral_code: string; charter_accepted: boolean }): Promise<{ user?: User; error?: string }> {
  try {
    return await _post<{ user: User }>('/api/join', data);
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** A token of ours for the dice game (it checks our signature). */
export async function fetchPokerToken(): Promise<{ token: string; name: string } | null> {
  try {
    return await _post<{ token: string; name: string }>('/api/poker/token', {});
  } catch {
    return null;
  }
}

export async function fetchUserById(id: number): Promise<User | null> {
  try {
    const d = await _api<{ user: User }>(`/api/user/${id}`);
    return d.user || null;
  } catch {
    return null;
  }
}

export async function forgotPassword(email: string): Promise<{ success?: boolean; error?: string }> {
  try {
    return await _post('/api/forgot-password', { email });
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

export async function resetPassword(token: string, new_password: string): Promise<{ success?: boolean; error?: string }> {
  try {
    return await _post('/api/reset-password', { token, new_password });
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

// ==================== ORDERS ====================
export async function createOrder(order: Partial<Order>): Promise<Order | { error: string }> {
  try {
    return await _post('/api/orders', order);
  } catch (e) {
    // The server says why (promo code, stock, subscription); a network failure gets the general text
    const message = e instanceof Error && !(e instanceof TypeError) ? e.message : '';
    return { error: message || 'Ошибка при оформлении. Попробуйте ещё раз.' };
  }
}

export async function fetchUserOrders(userId: number): Promise<Order[]> {
  try {
    return await _api(`/api/user/${userId}/orders`);
  } catch {
    return [];
  }
}

export async function cancelOrder(orderId: number): Promise<{ ok?: boolean; error?: string }> {
  try {
    return await _patch(`/api/orders/${orderId}/cancel`, {});
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

export async function modifyOrder(orderId: number, items: string, total: number): Promise<{ ok?: boolean; error?: string }> {
  try {
    return await _patch(`/api/orders/${orderId}/modify`, { items, total });
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

// ==================== REVIEWS ====================
export async function fetchReviews(): Promise<Review[]> {
  try {
    return await _api('/api/reviews');
  } catch {
    return [];
  }
}

export async function addReview(review: { user_id: number; text: string; rating: number; images?: string[] }): Promise<Review | null> {
  try {
    return await _post('/api/reviews', review);
  } catch {
    return null;
  }
}

// ==================== ADMIN ====================
export async function loginAdmin(username: string, password: string): Promise<Admin | null> {
  try {
    const d = await _post<{ admin: Admin }>('/api/admin/login', { username, password });
    return d.admin || null;
  } catch {
    return null;
  }
}

interface AdminData {
  categories: Category[];
  products: Product[];
  orders: Order[];
  suppliers: Supplier[];
  music: MusicTrack[];
  admins: Admin[];
  users: User[];
}

export async function fetchAdminData(): Promise<AdminData> {
  return _api('/api/admin/data');
}

export async function addCategory(cat: Partial<Category>): Promise<Category | null> {
  try { return await _post('/api/admin/categories', cat); } catch { return null; }
}
export async function updateCategory(id: number, updates: Partial<Category>): Promise<Category | null> {
  try { return await _patch(`/api/admin/categories/${id}`, updates); } catch { return null; }
}
export async function deleteCategory(id: number): Promise<boolean> {
  try { await _del(`/api/admin/categories/${id}`); return true; } catch { return false; }
}

export async function addProduct(product: Partial<Product>): Promise<Product | null> {
  try { return await _post('/api/admin/products', product); } catch { return null; }
}
export async function updateProduct(id: number, updates: Partial<Product>): Promise<Product | null> {
  try { return await _patch(`/api/admin/products/${id}`, updates); } catch { return null; }
}
export async function deleteProduct(id: number): Promise<boolean> {
  try { await _del(`/api/admin/products/${id}`); return true; } catch { return false; }
}

export async function fetchOrders(): Promise<Order[]> {
  try { return await _api('/api/admin/orders'); } catch { return []; }
}
export async function updateOrderStatus(id: number, status: string): Promise<Order | null> {
  try { return await _patch(`/api/admin/orders/${id}`, { status }); } catch { return null; }
}
export async function deleteOrder(id: number): Promise<boolean> {
  try { await _del(`/api/admin/orders/${id}`); return true; } catch { return false; }
}

export async function addSupplier(supplier: Partial<Supplier>): Promise<Supplier | null> {
  try { return await _post('/api/admin/suppliers', supplier); } catch { return null; }
}
export async function updateSupplier(id: number, updates: Partial<Supplier>): Promise<Supplier | null> {
  try { return await _patch(`/api/admin/suppliers/${id}`, updates); } catch { return null; }
}
export async function deleteSupplier(id: number): Promise<boolean> {
  try { await _del(`/api/admin/suppliers/${id}`); return true; } catch { return false; }
}

export async function addMusic(track: Partial<MusicTrack>): Promise<MusicTrack | null> {
  try { return await _post('/api/admin/music', track); } catch { return null; }
}
export async function deleteMusic(id: number): Promise<boolean> {
  try { await _del(`/api/admin/music/${id}`); return true; } catch { return false; }
}

export async function addAdmin(admin: Partial<Admin>): Promise<Admin | null> {
  try { return await _post('/api/admin/admins', admin); } catch { return null; }
}
export async function deleteAdmin(id: number): Promise<boolean> {
  try { await _del(`/api/admin/admins/${id}`); return true; } catch { return false; }
}

export async function approveUser(id: number): Promise<boolean> {
  try { await _patch(`/api/admin/users/${id}/approve`, {}); return true; } catch { return false; }
}
export async function deleteUser(id: number): Promise<boolean> {
  try { await _del(`/api/admin/users/${id}`); return true; } catch { return false; }
}

export async function uploadFile(file: File, prefix: string, userId?: number): Promise<string | null> {
  const form = new FormData();
  form.append('file', file);
  form.append('prefix', prefix);
  // If userId provided, use the public authenticated endpoint (for sellers, etc.);
  // otherwise fall back to the admin endpoint.
  const endpoint = userId ? '/api/upload' : '/api/admin/upload';
  if (userId) form.append('user_id', String(userId));
  try {
    const d = await _api<{ url: string }>(endpoint, { method: 'POST', body: form });
    return d.url || null;
  } catch {
    return null;
  }
}

// ==================== SUBSCRIPTIONS ====================
export async function fetchSubscriptions(): Promise<import('../types').Subscription[]> {
  try { return await _api('/api/subscriptions'); } catch { return []; }
}

export interface ProductSubscription {
  id: number;
  user_id: number;
  product_id: number;
  category_id: number | null;
  purchased_at: string;
  expires_at: string;
  name?: string;
  description?: string;
  image_url?: string | null;
}

export interface UserSubscriptionsResponse {
  plan_subscriptions: import('../types').UserSubscription[];
  product_subscriptions: ProductSubscription[];
}

export async function fetchUserSubscriptions(userId: number): Promise<UserSubscriptionsResponse> {
  try {
    const data = await _api(`/api/user/${userId}/subscriptions`);
    // Handle both old (array) and new (object) response formats
    if (Array.isArray(data)) return { plan_subscriptions: data, product_subscriptions: [] };
    return data as UserSubscriptionsResponse;
  } catch { return { plan_subscriptions: [], product_subscriptions: [] }; }
}

export async function purchaseSubscription(userId: number, subscriptionId: number): Promise<unknown> {
  return _post('/api/subscriptions/purchase', { user_id: userId, subscription_id: subscriptionId });
}

// ==================== SUPPORT ====================
export async function createSupportTicket(data: { user_id: number; user_name: string; subject: string; text: string; product_id?: number | null; images?: string[] }): Promise<unknown> {
  return _post('/api/support/tickets', data);
}

export async function fetchUserTickets(userId: number): Promise<import('../types').SupportTicket[]> {
  try { return await _api(`/api/support/tickets/${userId}`); } catch { return []; }
}

export async function fetchTicketMessages(ticketId: number): Promise<import('../types').SupportMessage[]> {
  try { return await _api(`/api/support/tickets/${ticketId}/messages`); } catch { return []; }
}

export async function sendTicketMessage(ticketId: number, data: { sender_type: string; sender_name: string; text: string; images?: string[] }): Promise<unknown> {
  return _post(`/api/support/tickets/${ticketId}/messages`, data);
}

export async function fetchSupportUnreadCount(userId: number): Promise<number> {
  try { const d = await _api<{ count: number }>(`/api/support/unread-count/${userId}`); return d.count || 0; } catch { return 0; }
}

// ==================== ORDER CHAT ====================
export async function fetchUserOrderChats(userId: number): Promise<import('../types').OrderChatSummary[]> {
  try { return await _api(`/api/user/${userId}/order-chats`); } catch { return []; }
}

export async function fetchOrderMessages(orderId: number, userId: number): Promise<{ messages: import('../types').OrderChatMessage[]; status: string | null }> {
  try { return await _api(`/api/orders/${orderId}/messages?user_id=${userId}`); } catch { return { messages: [], status: null }; }
}

export async function sendOrderMessage(orderId: number, data: { user_id: number; sender_name: string; text: string; images?: string[] }): Promise<import('../types').OrderChatMessage> {
  return _post(`/api/orders/${orderId}/messages`, data);
}

export async function fetchOrderChatsUnread(userId: number): Promise<number> {
  try { const d = await _api<{ count: number }>(`/api/user/${userId}/order-chats/unread-count`); return d.count || 0; } catch { return 0; }
}

export async function fetchStats(): Promise<{ turnover: number; members: number }> {
  try {
    const d = await _api<{ turnover: number; members: number }>('/api/turnover');
    return { turnover: d.turnover || 0, members: d.members || 0 };
  } catch {
    return { turnover: 0, members: 0 };
  }
}

export async function fetchMembers(): Promise<{ name: string }[]> {
  try {
    return await _api('/api/members');
  } catch {
    return [];
  }
}

// ==================== PROMO CODES ====================
export async function validatePromoCode(code: string, userId?: number): Promise<{ valid?: boolean; discount_amount?: number; min_order_amount?: number; code?: string; promo_id?: number; error?: string }> {
  try {
    return await _post('/api/promo/validate', { code, user_id: userId });
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

// ==================== EMAIL VERIFICATION ====================
export async function sendEmailVerificationCode(email: string): Promise<{ success?: boolean; error?: string }> {
  try {
    return await _post('/api/email/send-code', { email });
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

export async function verifyEmailCode(email: string, code: string): Promise<{ verified?: boolean; error?: string }> {
  try {
    return await _post('/api/email/verify-code', { email, code });
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

// ==================== REFERRALS ====================
export async function generateReferralCode(userId: number): Promise<{ referral_code?: string; error?: string }> {
  try {
    return await _post(`/api/user/${userId}/referral-code`, {});
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

export interface ReferralReward {
  id: number;
  referrer_id: number;
  referred_id: number;
  promo_id: number | null;
  promo_code?: string;
  discount_amount?: number;
  reward_amount: number;
  is_claimed: boolean;
  created_at: string;
}

export interface InvitedUser {
  id: number;
  full_name: string;
  created_at: string;
  has_purchased: boolean;
}

export interface ReferralStats {
  referral_code: string | null;
  referral_count: number;
  purchased_count: number;
  milestone: number;
  invited_users: InvitedUser[];
  rewards: ReferralReward[];
}

export async function fetchReferralStats(userId: number): Promise<ReferralStats> {
  try {
    return await _api(`/api/user/${userId}/referral-stats`);
  } catch {
    return { referral_code: null, referral_count: 0, purchased_count: 0, milestone: 5, invited_users: [], rewards: [] };
  }
}

// ==================== QUICK ORDER ====================
export async function validateQuickOrderCode(code: string): Promise<{ valid?: boolean; code?: string; error?: string }> {
  try {
    return await _post('/api/quick-order/validate', { code });
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}

export async function submitQuickOrder(data: {
  code: string;
  guest_name: string;
  contact_type: 'phone' | 'telegram';
  contact_value: string;
  items: { id: number; name: string; qty: number; price: number }[];
  total: number;
}): Promise<{ id?: number; error?: string }> {
  try {
    return await _post('/api/quick-order/submit', data);
  } catch (e: unknown) {
    return { error: (e as Error).message };
  }
}
