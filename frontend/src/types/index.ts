export interface Category {
  id: number;
  name: string;
  description?: string;
  created_at?: string;
}

export interface ProductImage {
  id: number;
  product_id: number;
  url: string;
  is_main: boolean;
  sort_order: number;
}

export interface Product {
  id: number;
  name: string;
  price: number | null;
  description?: string;
  category_id: number | null;
  subcategory_id?: number | null;
  supplier_id: number | null;
  badge?: string | null;
  image_url?: string | null;
  images?: ProductImage[];
  is_available: boolean;
  product_type?: 'piece' | 'box';
  box_size?: number | null;
  created_at?: string;
}

export interface Subcategory {
  id: number;
  category_id: number;
  name: string;
  description?: string;
  created_at?: string;
}

export interface Supplier {
  id: number;
  name: string;
  delivery_day?: string;
  delivery_note?: string;
  assembly_date?: string;
  contact_phone?: string;
  contact_telegram?: string;
}

export interface MusicTrack {
  id: number;
  title: string;
  artist?: string;
  url: string;
  sort_order: number;
}

export interface User {
  id: number;
  full_name: string;
  phone: string;
  email?: string;
  address: string;
  telegram_username?: string;
  telegram_chat_id?: string;
  is_approved?: boolean;
  created_at?: string;
}

export interface CartItem {
  id: number;
  name: string;
  price: number | null;
  image_url?: string | null;
  qty: number;
  product_type?: 'piece' | 'box';
  box_size?: number | null;
}

export interface Order {
  id: number;
  full_name: string;
  phone: string;
  address: string;
  comment?: string;
  items: string;
  total: number;
  status: 'new' | 'processing' | 'collecting' | 'done' | 'cancelled';
  user_id: number | null;
  created_at?: string;
  can_modify?: boolean;
}

export interface Review {
  id: number;
  user_id: number;
  user_name: string;
  text: string;
  rating: number;
  created_at: string;
}

export interface Admin {
  id: number;
  username: string;
  display_name?: string;
  password?: string;
  created_at?: string;
}
