import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Pencil, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import type { Row, AdminApi } from './types';

type Field = { key: string; label: string; type?: 'text' | 'number' | 'textarea' | 'boolean' | 'select' | 'date'; required?: boolean; options?: Array<{ value: string | number; label: string }> };
type Resource = {
  title: string; dataKey?: string; listEndpoint?: string; resultKey?: string; createEndpoint?: string;
  updateEndpoint?: (id: number) => string; deleteEndpoint?: (id: number) => string;
  filter?: (row: Row) => boolean;
  fields: Field[]; columns: Array<{ key: string; label: string }>;
};
type Props = { kind: string; data: Row; api: AdminApi; onRefresh: () => Promise<void> };

const resources: Record<string, Resource> = {
  categories: {
    title: 'Категории', dataKey: 'categories', createEndpoint: '/api/admin/categories',
    updateEndpoint: (id) => `/api/admin/categories/${id}`, deleteEndpoint: (id) => `/api/admin/categories/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'description', label: 'Описание', type: 'textarea' }],
    columns: [{ key: 'name', label: 'Категория' }, { key: 'description', label: 'Описание' }],
  },
  subcategories: {
    title: 'Подкатегории', listEndpoint: '/api/admin/subcategories', createEndpoint: '/api/admin/subcategories',
    updateEndpoint: (id) => `/api/admin/subcategories/${id}`, deleteEndpoint: (id) => `/api/admin/subcategories/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'category_id', label: 'Категория', type: 'select', required: true }, { key: 'description', label: 'Описание', type: 'textarea' }],
    columns: [{ key: 'name', label: 'Подкатегория' }, { key: 'category_name', label: 'Категория' }, { key: 'description', label: 'Описание' }],
  },
  products: {
    title: 'Товары', dataKey: 'products', createEndpoint: '/api/admin/products',
    updateEndpoint: (id) => `/api/admin/products/${id}`, deleteEndpoint: (id) => `/api/admin/products/${id}`,
    fields: [
      { key: 'name', label: 'Название', required: true }, { key: 'price', label: 'Цена', type: 'number', required: true },
      { key: 'category_id', label: 'Категория', type: 'select', required: true }, { key: 'subcategory_id', label: 'Подкатегория', type: 'select' },
      { key: 'description', label: 'Описание', type: 'textarea' }, { key: 'image_url', label: 'Ссылка на фото' },
      { key: 'badge', label: 'Значок' }, { key: 'is_available', label: 'В продаже', type: 'boolean' },
    ],
    columns: [{ key: 'name', label: 'Товар' }, { key: 'price', label: 'Цена' }, { key: 'category_name', label: 'Категория' }, { key: 'is_available', label: 'Доступен' }],
  },
  suppliers: {
    title: 'Поставщики', dataKey: 'suppliers', createEndpoint: '/api/admin/suppliers',
    updateEndpoint: (id) => `/api/admin/suppliers/${id}`, deleteEndpoint: (id) => `/api/admin/suppliers/${id}`,
    fields: [
      { key: 'name', label: 'Название', required: true }, { key: 'delivery_day', label: 'День доставки' },
      { key: 'delivery_note', label: 'Условия доставки', type: 'textarea' }, { key: 'assembly_date', label: 'Дата сборки' },
      { key: 'contact_phone', label: 'Телефон' }, { key: 'contact_telegram', label: 'Telegram' },
    ], columns: [{ key: 'name', label: 'Поставщик' }, { key: 'delivery_day', label: 'Доставка' }, { key: 'contact_phone', label: 'Телефон' }, { key: 'contact_telegram', label: 'Telegram' }],
  },
  music: {
    title: 'Музыка', dataKey: 'music', createEndpoint: '/api/admin/music', deleteEndpoint: (id) => `/api/admin/music/${id}`,
    fields: [{ key: 'title', label: 'Название', required: true }, { key: 'artist', label: 'Исполнитель' }, { key: 'url', label: 'Ссылка на аудио', required: true }, { key: 'sort_order', label: 'Порядок', type: 'number' }, { key: 'duration', label: 'Длительность' }],
    columns: [{ key: 'title', label: 'Трек' }, { key: 'artist', label: 'Исполнитель' }, { key: 'duration', label: 'Длительность' }],
  },
  admins: {
    title: 'Администраторы', dataKey: 'admins', createEndpoint: '/api/admin/admins', deleteEndpoint: (id) => `/api/admin/admins/${id}`,
    fields: [{ key: 'username', label: 'Логин', required: true }, { key: 'display_name', label: 'Имя в панели' }, { key: 'password', label: 'Пароль', type: 'text', required: true }],
    columns: [{ key: 'username', label: 'Логин' }, { key: 'display_name', label: 'Имя' }],
  },
  subscriptions: {
    title: 'Подписки', listEndpoint: '/api/admin/subscriptions', createEndpoint: '/api/admin/subscriptions',
    updateEndpoint: (id) => `/api/admin/subscriptions/${id}`, deleteEndpoint: (id) => `/api/admin/subscriptions/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'category_id', label: 'Категория', type: 'select' }, { key: 'price', label: 'Цена', type: 'number', required: true }, { key: 'duration_days', label: 'Дней', type: 'number' }, { key: 'description', label: 'Описание', type: 'textarea' }, { key: 'image_url', label: 'Ссылка на фото' }, { key: 'is_vip', label: 'VIP', type: 'boolean' }, { key: 'is_active', label: 'Активна', type: 'boolean' }],
    columns: [{ key: 'name', label: 'Подписка' }, { key: 'price', label: 'Цена' }, { key: 'duration_days', label: 'Дней' }, { key: 'is_active', label: 'Активна' }],
  },
  promos: {
    title: 'Промокоды', listEndpoint: '/api/admin/promo-codes', createEndpoint: '/api/admin/promo-codes',
    updateEndpoint: (id) => `/api/admin/promo-codes/${id}`, deleteEndpoint: (id) => `/api/admin/promo-codes/${id}`,
    fields: [{ key: 'code', label: 'Код', required: true }, { key: 'discount_amount', label: 'Скидка', type: 'number', required: true }, { key: 'min_order_amount', label: 'Минимальный заказ', type: 'number' }, { key: 'max_activations', label: 'Лимит активаций', type: 'number' }, { key: 'expires_at', label: 'Действует до', type: 'date' }, { key: 'is_vip', label: 'VIP-код', type: 'boolean' }, { key: 'is_active', label: 'Активен', type: 'boolean' }],
    columns: [{ key: 'code', label: 'Код' }, { key: 'discount_amount', label: 'Скидка' }, { key: 'current_activations', label: 'Использовано' }, { key: 'is_active', label: 'Активен' }, { key: 'expires_at', label: 'Истекает' }],
  },
  quickCodes: {
    title: 'Коды быстрых заказов', listEndpoint: '/api/admin/quick-codes', createEndpoint: '/api/admin/quick-codes',
    updateEndpoint: (id) => `/api/admin/quick-codes/${id}`, deleteEndpoint: (id) => `/api/admin/quick-codes/${id}`,
    fields: [{ key: 'code', label: 'Код', required: true }, { key: 'label', label: 'Подпись' }, { key: 'max_uses', label: 'Лимит использований', type: 'number' }, { key: 'expires_at', label: 'Действует до', type: 'date' }, { key: 'is_active', label: 'Активен', type: 'boolean' }],
    columns: [{ key: 'code', label: 'Код' }, { key: 'label', label: 'Подпись' }, { key: 'current_uses', label: 'Использовано' }, { key: 'is_active', label: 'Активен' }, { key: 'expires_at', label: 'Истекает' }],
  },
  reviews: {
    title: 'Отзывы', listEndpoint: '/api/reviews', deleteEndpoint: (id) => `/api/admin/reviews/${id}`,
    fields: [], columns: [{ key: 'user_name', label: 'Автор' }, { key: 'rating', label: 'Оценка' }, { key: 'text', label: 'Отзыв' }, { key: 'created_at', label: 'Дата' }],
  },
  publicChat: {
    title: 'Общий чат', listEndpoint: '/api/admin/public-chat', deleteEndpoint: (id) => `/api/admin/public-chat/${id}`,
    fields: [], columns: [{ key: 'user_name', label: 'Участник' }, { key: 'text', label: 'Сообщение' }, { key: 'created_at', label: 'Дата' }],
  },
  vipProducts: {
    title: 'VIP товары', listEndpoint: '/api/admin/vip/data', resultKey: 'products', createEndpoint: '/api/admin/vip/products',
    updateEndpoint: (id) => `/api/admin/vip/products/${id}`, deleteEndpoint: (id) => `/api/admin/vip/products/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'price', label: 'Цена', type: 'number', required: true }, { key: 'category_id', label: 'ID категории', type: 'number' }, { key: 'description', label: 'Описание', type: 'textarea' }, { key: 'image_url', label: 'Фото' }, { key: 'is_available', label: 'В продаже', type: 'boolean' }],
    columns: [{ key: 'name', label: 'Товар' }, { key: 'price', label: 'Цена' }, { key: 'category_id', label: 'Категория' }, { key: 'is_available', label: 'Доступен' }],
  },
  vipCategories: {
    title: 'VIP категории', listEndpoint: '/api/admin/vip/data', resultKey: 'categories', createEndpoint: '/api/admin/vip/categories',
    updateEndpoint: (id) => `/api/admin/vip/categories/${id}`, deleteEndpoint: (id) => `/api/admin/vip/categories/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'description', label: 'Описание', type: 'textarea' }],
    columns: [{ key: 'name', label: 'Категория' }, { key: 'description', label: 'Описание' }],
  },
  vipSuppliers: {
    title: 'VIP поставщики', listEndpoint: '/api/admin/vip/data', resultKey: 'suppliers', createEndpoint: '/api/admin/vip/suppliers',
    updateEndpoint: (id) => `/api/admin/vip/suppliers/${id}`, deleteEndpoint: (id) => `/api/admin/vip/suppliers/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'delivery_day', label: 'День доставки' }, { key: 'assembly_day', label: 'День сборки' }, { key: 'delivery_note', label: 'Условия доставки', type: 'textarea' }, { key: 'contact_phone', label: 'Телефон' }, { key: 'contact_telegram', label: 'Telegram' }],
    columns: [{ key: 'name', label: 'Поставщик' }, { key: 'delivery_day', label: 'Доставка' }, { key: 'contact_phone', label: 'Телефон' }, { key: 'contact_telegram', label: 'Telegram' }],
  },
  vipOrders: {
    title: 'VIP заказы', listEndpoint: '/api/admin/vip/orders', updateEndpoint: (id) => `/api/admin/vip/orders/${id}`, deleteEndpoint: (id) => `/api/admin/vip/orders/${id}`,
    fields: [{ key: 'status', label: 'Статус', type: 'select', required: true, options: [{ value: 'new', label: 'Новый' }, { value: 'processing', label: 'В обработке' }, { value: 'ready', label: 'Готов к выдаче' }, { value: 'done', label: 'Выполнен' }, { value: 'cancelled', label: 'Отменён' }] }, { key: 'comment', label: 'Комментарий', type: 'textarea' }],
    columns: [{ key: 'full_name', label: 'Покупатель' }, { key: 'phone', label: 'Телефон' }, { key: 'total', label: 'Сумма' }, { key: 'status', label: 'Статус' }, { key: 'created_at', label: 'Дата' }],
  },
  sellerProducts: {
    title: 'Товары продавцов', listEndpoint: '/api/admin/seller/products', updateEndpoint: (id) => `/api/admin/seller/products/${id}`, deleteEndpoint: (id) => `/api/admin/seller/products/${id}`,
    fields: [{ key: 'approval_status', label: 'Модерация', type: 'select', options: [{ value: 'pending', label: 'На проверке' }, { value: 'approved', label: 'Одобрен' }, { value: 'rejected', label: 'Отклонён' }] }, { key: 'moderation_note', label: 'Причина', type: 'textarea' }, { key: 'is_available', label: 'В продаже', type: 'boolean' }],
    columns: [{ key: 'name', label: 'Товар' }, { key: 'seller_name', label: 'Продавец' }, { key: 'price', label: 'Цена' }, { key: 'approval_status', label: 'Модерация' }, { key: 'is_available', label: 'Доступен' }],
  },
  sellerOrders: {
    title: 'Заказы продавцов', listEndpoint: '/api/admin/seller/orders', updateEndpoint: (id) => `/api/admin/seller/orders/${id}`,
    fields: [{ key: 'status', label: 'Статус', type: 'select', required: true, options: [{ value: 'new', label: 'Новый' }, { value: 'processing', label: 'В обработке' }, { value: 'ready', label: 'Готов' }, { value: 'delivered', label: 'Доставлен' }, { value: 'done', label: 'Завершён' }, { value: 'cancelled', label: 'Отменён' }] }],
    columns: [{ key: 'seller_name', label: 'Продавец' }, { key: 'full_name', label: 'Покупатель' }, { key: 'total', label: 'Сумма' }, { key: 'status', label: 'Статус' }, { key: 'created_at', label: 'Дата' }],
  },
  sellers: {
    title: 'Продавцы', listEndpoint: '/api/admin/sellers', updateEndpoint: (id) => `/api/admin/users/${id}/seller`,
    fields: [{ key: 'is_seller', label: 'Статус продавца', type: 'boolean' }],
    columns: [{ key: 'full_name', label: 'Продавец' }, { key: 'phone', label: 'Телефон' }, { key: 'products_count', label: 'Товары' }, { key: 'orders_count', label: 'Заказы' }, { key: 'revenue', label: 'Оборот' }],
  },
  vipSubcategories: {
    title: 'VIP подкатегории', listEndpoint: '/api/admin/vip/data', resultKey: 'subcategories', createEndpoint: '/api/admin/vip/subcategories', deleteEndpoint: (id) => `/api/admin/vip/subcategories/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'category_id', label: 'ID категории', type: 'number', required: true }],
    columns: [{ key: 'name', label: 'Подкатегория' }, { key: 'category_id', label: 'Категория' }],
  },
  vipSubscriptions: {
    title: 'VIP подписки', listEndpoint: '/api/admin/subscriptions?vip=1', updateEndpoint: (id) => `/api/admin/subscriptions/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'price', label: 'Цена', type: 'number', required: true }, { key: 'duration_days', label: 'Дней', type: 'number' }, { key: 'description', label: 'Описание', type: 'textarea' }, { key: 'is_active', label: 'Активна', type: 'boolean' }],
    columns: [{ key: 'name', label: 'Подписка' }, { key: 'price', label: 'Цена' }, { key: 'duration_days', label: 'Дней' }, { key: 'is_active', label: 'Активна' }],
  },
  paymentTemplates: {
    title: 'Шаблоны оплаты', listEndpoint: '/api/admin/payment-templates', createEndpoint: '/api/admin/payment-templates', updateEndpoint: (id) => `/api/admin/payment-templates/${id}`, deleteEndpoint: (id) => `/api/admin/payment-templates/${id}`,
    fields: [{ key: 'name', label: 'Название', required: true }, { key: 'bank_name', label: 'Банк' }, { key: 'recipient_name', label: 'Получатель' }, { key: 'card_number', label: 'Номер карты' }, { key: 'phone_number', label: 'Телефон' }, { key: 'account_number', label: 'Счёт' }, { key: 'bik', label: 'БИК' }, { key: 'inn', label: 'ИНН' }, { key: 'extra_info', label: 'Дополнительно', type: 'textarea' }, { key: 'is_default', label: 'По умолчанию', type: 'boolean' }],
    columns: [{ key: 'name', label: 'Шаблон' }, { key: 'bank_name', label: 'Банк' }, { key: 'recipient_name', label: 'Получатель' }, { key: 'is_default', label: 'По умолчанию' }],
  },
  subscriptionOrders: {
    title: 'Заказы подписок', listEndpoint: '/api/admin/subscription-orders', fields: [],
    columns: [{ key: 'id', label: 'Заказ' }, { key: 'user_name', label: 'Участник' }, { key: 'total', label: 'Сумма' }, { key: 'status', label: 'Статус' }, { key: 'created_at', label: 'Дата' }],
  },
  subscriptionHistory: {
    title: 'История подписок', listEndpoint: '/api/admin/subscription-history', fields: [],
    columns: [{ key: 'user_name', label: 'Участник' }, { key: 'subscription_name', label: 'Подписка' }, { key: 'purchased_at', label: 'Покупка' }, { key: 'expires_at', label: 'Истекает' }, { key: 'is_active', label: 'Активна' }],
  },
  quickOrders: {
    title: 'Быстрые заказы', listEndpoint: '/api/admin/quick-orders', updateEndpoint: (id) => `/api/admin/quick-orders/${id}`, deleteEndpoint: (id) => `/api/admin/quick-orders/${id}`,
    fields: [{ key: 'status', label: 'Статус', type: 'select', options: [{ value: 'new', label: 'Новый' }, { value: 'processing', label: 'В работе' }, { value: 'done', label: 'Завершён' }, { value: 'cancelled', label: 'Отменён' }] }],
    columns: [{ key: 'guest_name', label: 'Покупатель' }, { key: 'contact_value', label: 'Контакт' }, { key: 'total', label: 'Сумма' }, { key: 'status', label: 'Статус' }, { key: 'created_at', label: 'Дата' }],
  },
  referralStats: {
    title: 'Реферальная статистика', listEndpoint: '/api/admin/referral-stats', fields: [],
    columns: [{ key: 'full_name', label: 'Участник' }, { key: 'referral_code', label: 'Код' }, { key: 'referral_count', label: 'Приглашено' }, { key: 'rewards_claimed', label: 'Награды' }],
  },
  vipUsers: {
    title: 'VIP участники', dataKey: 'users', createEndpoint: '/api/admin/users/create-vip',
    updateEndpoint: (id) => `/api/admin/users/${id}/vip`, filter: (row) => Boolean(row.is_vip),
    fields: [{ key: 'full_name', label: 'Имя', required: true }, { key: 'email', label: 'Email', required: true }, { key: 'password', label: 'Пароль', required: true }, { key: 'phone', label: 'Телефон' }, { key: 'address', label: 'Адрес' }, { key: 'is_vip', label: 'VIP', type: 'boolean' }],
    columns: [{ key: 'full_name', label: 'Участник' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Телефон' }, { key: 'is_vip', label: 'VIP' }],
  },
  vipPromos: {
    title: 'VIP промокоды', listEndpoint: '/api/admin/promo-codes', createEndpoint: '/api/admin/promo-codes',
    updateEndpoint: (id) => `/api/admin/promo-codes/${id}`, deleteEndpoint: (id) => `/api/admin/promo-codes/${id}`,
    filter: (row) => Boolean(row.is_vip),
    fields: [{ key: 'code', label: 'Код', required: true }, { key: 'discount_amount', label: 'Скидка, ₽', type: 'number', required: true }, { key: 'min_order_amount', label: 'Минимальный заказ, ₽', type: 'number' }, { key: 'max_activations', label: 'Лимит активаций', type: 'number' }, { key: 'expires_at', label: 'Действует до', type: 'date' }, { key: 'is_active', label: 'Активен', type: 'boolean' }, { key: 'is_vip', label: 'VIP промокод', type: 'boolean' }],
    columns: [{ key: 'code', label: 'Код' }, { key: 'discount_amount', label: 'Скидка' }, { key: 'current_activations', label: 'Использовано' }, { key: 'max_activations', label: 'Лимит' }, { key: 'expires_at', label: 'Истекает' }, { key: 'is_active', label: 'Активен' }],
  },
};

const emptyForm = (resource: Resource): Row => Object.fromEntries(resource.fields.map((field) => [field.key, field.type === 'boolean' ? false : '']));

export default function ResourcePanel({ kind, data, api, onRefresh }: Props) {
  const resource = resources[kind];
  const [remoteRows, setRemoteRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Row | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<Row>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!resource?.listEndpoint) return;
    setLoading(true);
    try { const result = await api(resource.listEndpoint); const value = resource.resultKey ? result?.[resource.resultKey] : result; setRemoteRows(Array.isArray(value) ? value : []); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, [api, resource]);
  useEffect(() => { void load(); }, [load]);

  const rows: Row[] = (resource?.dataKey ? (data[resource.dataKey] || []) : remoteRows).filter((row: Row) => !resource?.filter || resource.filter(row));
  const filtered = useMemo(() => rows.filter((row) => resource.columns.some((column) => String(row[column.key] ?? '').toLowerCase().includes(search.toLowerCase()))), [rows, resource, search]);
  const categories = (data.categories || []).map((category: Row) => ({ value: category.id, label: category.name }));
  const subcategories = (data.subcategories || []).map((subcategory: Row) => ({ value: subcategory.id, label: subcategory.name }));

  if (!resource) return null;
  const begin = (row?: Row) => {
    setEditing(row || null);
    setModalOpen(true);
    const initial = row ? { ...emptyForm(resource), ...row } : emptyForm(resource);
    if (row && resource.fields.some((field) => field.key === 'password')) initial.password = '';
    setForm(initial);
    setError('');
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const payload: Row = {};
      for (const field of resource.fields) {
        const value = form[field.key];
        payload[field.key] = field.type === 'boolean' ? Boolean(value)
          : field.type === 'number' ? (value === '' ? null : Number(value))
          : value === '' ? null : value;
      }
      const endpoint = editing && resource.updateEndpoint ? resource.updateEndpoint(Number(editing.id)) : resource.createEndpoint;
      if (!endpoint) throw new Error('Редактирование этой записи недоступно');
      await api(endpoint, { method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      setEditing(null); setModalOpen(false);
      if (resource.listEndpoint) await load(); else await onRefresh();
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };
  const remove = async (row: Row) => {
    if (!resource.deleteEndpoint || !window.confirm(`Удалить «${row.name || row.title || row.code || row.id}»?`)) return;
    try { await api(resource.deleteEndpoint(Number(row.id)), { method: 'DELETE' }); if (resource.listEndpoint) await load(); else await onRefresh(); }
    catch (e) { setError((e as Error).message); }
  };
  const display = (key: string, value: unknown) => {
    if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
    if (key.endsWith('_at') && value) return new Date(String(value)).toLocaleDateString('ru-RU');
    return value == null || value === '' ? '—' : String(value);
  };
  const uploadImage = async (file?: File) => {
    if (!file) return;
    const body = new FormData(); body.append('file', file); body.append('prefix', 'admin_product');
    try {
      const result = await api('/api/admin/upload', { method: 'POST', body });
      if (typeof result.url === 'string' && result.url.startsWith('/uploads/')) setForm((value) => ({ ...value, image_url: result.url }));
    } catch (e) { setError((e as Error).message); }
  };

  return <section className="overflow-hidden rounded-2xl border border-[#C5D4EB] bg-white shadow-sm">
    <div className="flex flex-wrap items-center gap-3 border-b border-[#E5EDF7] p-4">
      <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-[#C5D4EB] px-3"><Search size={16} className="text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} className="h-10 w-full outline-none" placeholder={`Найти: ${resource.title.toLowerCase()}`} /></label>
      <button onClick={() => void (resource.listEndpoint ? load() : onRefresh())} className="grid h-10 w-10 place-items-center rounded-xl border border-[#C5D4EB] text-[#42688B] hover:bg-[#EDF3FA]" title="Обновить"><RefreshCw size={16} /></button>
      {resource.createEndpoint && <button onClick={() => begin()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#6BA5D7] px-4 text-sm font-bold text-white hover:bg-[#5993C5]"><Plus size={16} /> Добавить</button>}
    </div>
    {error && !editing && <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {loading ? <div className="grid min-h-40 place-items-center text-[#6BA5D7]"><Loader2 className="animate-spin" /></div> : <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-[#EDF3FA] text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">ID</th>{resource.columns.map((column) => <th key={column.key} className="px-4 py-3">{column.label}</th>)}<th className="sticky right-0 bg-[#EDF3FA] px-4 py-3 text-right">Действия</th></tr></thead>
        <tbody className="divide-y divide-[#EDF3FA]">{filtered.map((row) => <tr key={row.id} className="hover:bg-[#F8FBFF]"><td className="px-4 py-3 text-slate-400">#{row.id}</td>{resource.columns.map((column) => <td key={column.key} className="max-w-64 truncate px-4 py-3">{display(column.key, row[column.key])}</td>)}<td className="sticky right-0 whitespace-nowrap bg-white px-4 py-3 text-right"><div className="flex justify-end gap-1">{resource.updateEndpoint && <button onClick={() => begin(row)} className="grid h-9 w-9 place-items-center rounded-lg text-[#42688B] hover:bg-[#EDF3FA]" title="Изменить"><Pencil size={15} /></button>}{resource.deleteEndpoint && <button onClick={() => void remove(row)} className="grid h-9 w-9 place-items-center rounded-lg text-red-500 hover:bg-red-50" title="Удалить"><Trash2 size={15} /></button>}</div></td></tr>)}
          {!filtered.length && <tr><td colSpan={resource.columns.length + 2} className="px-4 py-14 text-center text-slate-400">{rows.length ? 'Ничего не найдено' : 'Записей пока нет'}</td></tr>}
        </tbody>
      </table>
    </div>}
    {modalOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4" onClick={() => setModalOpen(false)}><form onSubmit={(e) => void save(e)} onClick={(e) => e.stopPropagation()} className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#C5D4EB] bg-white p-5 shadow-2xl sm:p-7">
      <div className="mb-5 flex items-center justify-between"><div><h2 className="text-xl font-extrabold">{editing ? 'Изменить запись' : 'Новая запись'}</h2><p className="text-sm text-slate-500">{resource.title}</p></div><button type="button" onClick={() => setModalOpen(false)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-slate-100"><X size={18} /></button></div>
      <div className="grid gap-4 sm:grid-cols-2">{resource.fields.map((field) => <label key={field.key} className={`grid gap-1.5 text-sm font-semibold text-slate-700 ${field.type === 'textarea' ? 'sm:col-span-2' : ''}`}>{field.label}
        {field.type === 'boolean' ? <span className="flex h-11 items-center gap-3 rounded-xl border border-[#C5D4EB] px-3"><input type="checkbox" checked={Boolean(form[field.key])} onChange={(e) => setForm((value) => ({ ...value, [field.key]: e.target.checked }))} className="h-4 w-4 accent-[#6BA5D7]" /> <span className="text-sm font-normal">{form[field.key] ? 'Включено' : 'Выключено'}</span></span>
          : field.type === 'select' ? <select required={field.required} value={form[field.key] ?? ''} onChange={(e) => setForm((value) => ({ ...value, [field.key]: e.target.value }))} className="h-11 rounded-xl border border-[#C5D4EB] bg-white px-3 outline-none focus:border-[#6BA5D7]">{[{ value: '', label: '— Выберите —' }, ...(field.key === 'category_id' ? categories : field.key === 'subcategory_id' ? subcategories : field.options || [])].map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
            : field.type === 'textarea' ? <textarea required={field.required} value={form[field.key] ?? ''} onChange={(e) => setForm((value) => ({ ...value, [field.key]: e.target.value }))} rows={4} className="rounded-xl border border-[#C5D4EB] p-3 outline-none focus:border-[#6BA5D7]" />
              : field.key === 'image_url' ? <div className="flex gap-2"><input type="text" value={form[field.key] ?? ''} onChange={(e) => setForm((value) => ({ ...value, [field.key]: e.target.value }))} className="h-11 min-w-0 flex-1 rounded-xl border border-[#C5D4EB] px-3 outline-none focus:border-[#6BA5D7]" placeholder="/uploads/…" /><label className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-[#C5D4EB] text-[#42688B] hover:bg-[#EDF3FA]" title="Загрузить изображение"><Upload size={16} /><input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={(e) => { void uploadImage(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label></div>
                : <input type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.key === 'password' ? 'password' : 'text'} autoComplete={field.key === 'password' ? 'new-password' : undefined} required={field.required && !(editing && field.key === 'password')} value={form[field.key] ?? ''} onChange={(e) => setForm((value) => ({ ...value, [field.key]: e.target.value }))} className="h-11 min-w-0 rounded-xl border border-[#C5D4EB] px-3 outline-none focus:border-[#6BA5D7]" />}
      </label>)}</div>
      {editing && resource.fields.some((field) => field.key === 'password') && <p className="mt-2 text-xs text-slate-500">Оставьте пустым, чтобы не менять пароль.</p>}
      {error && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-[#C5D4EB] px-4 py-2.5 text-sm font-semibold">Отмена</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#6BA5D7] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving && <Loader2 size={15} className="animate-spin" />}Сохранить</button></div>
    </form></div>}
  </section>;
}

export const RESOURCE_KEYS = Object.keys(resources);
