-- 1Кооперативный — PostgreSQL Schema
-- All tables previously in Supabase

CREATE TABLE IF NOT EXISTS coop_categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_subcategories (
    id SERIAL PRIMARY KEY,
    category_id INTEGER REFERENCES coop_categories(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_suppliers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    delivery_day VARCHAR(100) DEFAULT '',
    delivery_note TEXT DEFAULT '',
    assembly_date VARCHAR(100) DEFAULT '',
    contact_phone VARCHAR(50) DEFAULT '',
    contact_telegram VARCHAR(100) DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    price NUMERIC(12,2),
    description TEXT DEFAULT '',
    category_id INTEGER REFERENCES coop_categories(id) ON DELETE SET NULL,
    subcategory_id INTEGER REFERENCES coop_subcategories(id) ON DELETE SET NULL,
    supplier_id INTEGER REFERENCES coop_suppliers(id) ON DELETE SET NULL,
    badge VARCHAR(20) DEFAULT NULL,
    image_url TEXT DEFAULT NULL,
    is_available BOOLEAN DEFAULT TRUE,
    product_type VARCHAR(20) DEFAULT 'piece',
    box_size INTEGER DEFAULT NULL,
    pack_quantity INTEGER DEFAULT NULL,
    pack_weight_kg NUMERIC(8,3) DEFAULT NULL,
    counter_reset_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_product_images (
    id SERIAL PRIMARY KEY,
    product_id INTEGER REFERENCES coop_products(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    is_main BOOLEAN DEFAULT FALSE,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_users (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) DEFAULT NULL,
    email VARCHAR(255) DEFAULT '',
    address TEXT DEFAULT '',
    password VARCHAR(255) NOT NULL,
    telegram_username VARCHAR(100) DEFAULT '',
    telegram_chat_id VARCHAR(50) DEFAULT NULL,
    is_approved BOOLEAN DEFAULT FALSE,
    is_blocked BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
-- Phone is optional. Uniqueness is enforced only when a value is provided,
-- so multiple phone-less users can coexist.
CREATE UNIQUE INDEX IF NOT EXISTS idx_coop_users_phone_unique
    ON coop_users(phone)
    WHERE phone IS NOT NULL AND phone <> '';

CREATE TABLE IF NOT EXISTS coop_orders (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    address TEXT DEFAULT '',
    comment TEXT DEFAULT '',
    items JSONB DEFAULT '[]',
    total NUMERIC(12,2) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'new',
    user_id INTEGER REFERENCES coop_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_reviews (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES coop_users(id) ON DELETE SET NULL,
    user_name VARCHAR(255) DEFAULT '',
    text TEXT DEFAULT '',
    rating INTEGER DEFAULT 5,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_music (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    artist VARCHAR(255) DEFAULT '',
    url TEXT NOT NULL,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_admins (
    id SERIAL PRIMARY KEY,
    username VARCHAR(100) NOT NULL,
    display_name VARCHAR(255) DEFAULT '',
    password VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_settings (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_forums (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    address_key VARCHAR(500) DEFAULT '',
    description TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_forum_posts (
    id SERIAL PRIMARY KEY,
    forum_id INTEGER REFERENCES coop_forums(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES coop_users(id) ON DELETE SET NULL,
    user_name VARCHAR(255) DEFAULT '',
    text TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Default settings
-- Admin password is NOT seeded here on purpose: a default committed to the
-- repository is a public credential. The backend creates it on first boot
-- (from ADMIN_PASSWORD, or a random one printed to the log once).

-- Default general forum
INSERT INTO coop_forums (name, address_key, description) VALUES ('Общий форум', 'general', 'Общий форум для всех участников кооператива') ON CONFLICT DO NOTHING;
INSERT INTO coop_forums (name, address_key, description) VALUES ('Социальный форум', 'social', 'Обсуждения, новости, свободные темы') ON CONFLICT DO NOTHING;

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_products_category ON coop_products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_supplier ON coop_products(supplier_id);
CREATE INDEX IF NOT EXISTS idx_products_available ON coop_products(is_available);
CREATE INDEX IF NOT EXISTS idx_orders_user ON coop_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON coop_orders(status);
CREATE INDEX IF NOT EXISTS idx_forum_posts_forum ON coop_forum_posts(forum_id);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON coop_product_images(product_id);
CREATE INDEX IF NOT EXISTS idx_users_phone ON coop_users(phone);
CREATE INDEX IF NOT EXISTS idx_users_email ON coop_users(email);
CREATE INDEX IF NOT EXISTS idx_users_telegram ON coop_users(telegram_username);

-- ==========================================
-- DUMMY DATA FOR TESTING
-- ==========================================

-- 1. Test Categories
INSERT INTO coop_categories (id, name, description) VALUES 
(1, 'Овощи и Фрукты', 'Свежие фермерские овощи и фрукты напрямую с грядок'),
(2, 'Мясо и Птица', 'Парное мясо и домашняя птица без антибиотиков'),
(3, 'Молочная продукция', 'Натуральное молоко, сыры и масло от проверенных фермеров')
ON CONFLICT (id) DO NOTHING;
SELECT setval('coop_categories_id_seq', (SELECT MAX(id) FROM coop_categories));

-- 2. Test Subcategories
INSERT INTO coop_subcategories (id, category_id, name) VALUES 
(1, 1, 'Помидоры и огурцы'),
(2, 1, 'Яблоки и груши'),
(3, 2, 'Говядина'),
(4, 2, 'Курица'),
(5, 3, 'Сыры твердые')
ON CONFLICT (id) DO NOTHING;
SELECT setval('coop_subcategories_id_seq', (SELECT MAX(id) FROM coop_subcategories));

-- 3. Test Suppliers
INSERT INTO coop_suppliers (id, name, delivery_day, delivery_note, assembly_date) VALUES 
(1, 'Фермерское хозяйство "Родные просторы"', 'Вторник, Пятница', 'Доставка в первой половине дня', 'пн-чт'),
(2, 'Сыроварня "Масловка"', 'Среда', 'Только свежие партии под заказ', 'вт-ср')
ON CONFLICT (id) DO NOTHING;
SELECT setval('coop_suppliers_id_seq', (SELECT MAX(id) FROM coop_suppliers));

-- 4. Test Products
INSERT INTO coop_products (id, name, price, description, category_id, subcategory_id, supplier_id, badge, product_type, box_size) VALUES 
(1, 'Помидоры "Бычье сердце" (Ростов)', 250.00, 'Сладкие, мясистые помидоры, выращенные в открытом грунте.', 1, 1, 1, 'Хит продаж', 'box', 10),
(2, 'Огурцы пупырчатые хрустящие', 180.00, 'Идеальны для засолки и салатов.', 1, 1, 1, NULL, 'piece', NULL),
(3, 'Сыр "Гауда" фермерский (1 кг)', 1200.00, 'Выдержка 6 месяцев. Натуральный состав без заменителей молочного жира.', 3, 5, 2, 'Новинка', 'piece', NULL),
(4, 'Курица домашняя (тушка ~2 кг)', 450.00, 'Зерновой откорм, свободный выгул.', 2, 4, 1, NULL, 'piece', NULL),
(5, 'Яблоки "Голден" сладкие', 150.00, 'Сочные и хрустящие яблоки нового урожая.', 1, 2, 1, NULL, 'box', 15)
ON CONFLICT (id) DO NOTHING;
SELECT setval('coop_products_id_seq', (SELECT MAX(id) FROM coop_products));

-- Migration: add counter_reset_at to existing coop_products tables
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='coop_products' AND column_name='counter_reset_at') THEN
    ALTER TABLE coop_products ADD COLUMN counter_reset_at TIMESTAMPTZ DEFAULT NULL;
  END IF;
END $$;

-- ==========================================
-- V3 TABLES: Subscriptions, VIP, Support
-- ==========================================

-- Subscriptions
CREATE TABLE IF NOT EXISTS coop_subscriptions (
    id SERIAL PRIMARY KEY,
    category_id INTEGER REFERENCES coop_categories(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    price NUMERIC(12,2) NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 30,
    description TEXT DEFAULT '',
    image_url TEXT DEFAULT NULL,
    is_vip BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coop_user_subscriptions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES coop_users(id) ON DELETE CASCADE,
    subscription_id INTEGER REFERENCES coop_subscriptions(id) ON DELETE CASCADE,
    purchased_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_user_subs_user ON coop_user_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_subs_expires ON coop_user_subscriptions(expires_at);

-- VIP products
CREATE TABLE IF NOT EXISTS coop_vip_products (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    price NUMERIC(12,2),
    description TEXT DEFAULT '',
    category_id INTEGER REFERENCES coop_categories(id) ON DELETE SET NULL,
    subcategory_id INTEGER REFERENCES coop_subcategories(id) ON DELETE SET NULL,
    supplier_id INTEGER REFERENCES coop_suppliers(id) ON DELETE SET NULL,
    badge VARCHAR(20) DEFAULT NULL,
    image_url TEXT DEFAULT NULL,
    is_available BOOLEAN DEFAULT TRUE,
    product_type VARCHAR(20) DEFAULT 'piece',
    box_size INTEGER DEFAULT NULL,
    requires_subscription BOOLEAN DEFAULT FALSE,
    subscription_id INTEGER DEFAULT NULL,
    is_adult BOOLEAN DEFAULT FALSE,
    pack_quantity INTEGER DEFAULT NULL,
    pack_weight_kg NUMERIC(8,3) DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vip_products_category ON coop_vip_products(category_id);
CREATE INDEX IF NOT EXISTS idx_vip_products_available ON coop_vip_products(is_available);

-- VIP orders
CREATE TABLE IF NOT EXISTS coop_vip_orders (
    id SERIAL PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    address TEXT DEFAULT '',
    comment TEXT DEFAULT '',
    items JSONB DEFAULT '[]',
    total NUMERIC(12,2) DEFAULT 0,
    status VARCHAR(30) DEFAULT 'new',
    user_id INTEGER REFERENCES coop_users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vip_orders_user ON coop_vip_orders(user_id);
CREATE INDEX IF NOT EXISTS idx_vip_orders_status ON coop_vip_orders(status);

-- Support tickets
CREATE TABLE IF NOT EXISTS coop_support_tickets (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES coop_users(id) ON DELETE SET NULL,
    user_name VARCHAR(255) DEFAULT '',
    subject VARCHAR(500) DEFAULT '',
    status VARCHAR(30) DEFAULT 'open',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON coop_support_tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON coop_support_tickets(status);

-- Support messages
CREATE TABLE IF NOT EXISTS coop_support_messages (
    id SERIAL PRIMARY KEY,
    ticket_id INTEGER REFERENCES coop_support_tickets(id) ON DELETE CASCADE,
    sender_type VARCHAR(20) DEFAULT 'user',
    sender_name VARCHAR(255) DEFAULT '',
    text TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON coop_support_messages(ticket_id);

-- Order chat messages (buyer↔admin, anchored on the order itself)
CREATE TABLE IF NOT EXISTS coop_order_messages (
    id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES coop_orders(id) ON DELETE CASCADE,
    sender_type VARCHAR(10) DEFAULT 'user',
    sender_name VARCHAR(255) DEFAULT '',
    text TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_order_messages_order ON coop_order_messages(order_id);

-- Add requires_subscription column to products
DO $$ BEGIN
    ALTER TABLE coop_products ADD COLUMN requires_subscription BOOLEAN DEFAULT FALSE;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Add is_vip column to users
DO $$ BEGIN
    ALTER TABLE coop_users ADD COLUMN is_vip BOOLEAN DEFAULT FALSE;
EXCEPTION WHEN duplicate_column THEN NULL;
END $$;

-- Password reset tokens
CREATE TABLE IF NOT EXISTS coop_password_reset_tokens (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES coop_users(id) ON DELETE CASCADE,
    token VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reset_token ON coop_password_reset_tokens(token);

-- 5. Test Reviews
INSERT INTO coop_reviews (user_name, text, rating) VALUES 
('Мария К.', 'Отличные помидоры, заказываем уже третий раз! Вся семья в восторге.', 5),
('Алексей', 'Сыр просто бесподобен. Спасибо за качество!', 5),
('Елена В.', 'Курица варится быстро, бульон получается очень наваристым, как в детстве у бабушки.', 4);

