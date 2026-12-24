import type { Row } from './types';
import { ORDER_STATUS, dateLabel, money, num, plural, unescapeHtml, type Tone } from './uiStyles';

/* Простые списки админки: что показать в строке, какие поля дать на правку. */

export type RefKey = 'categories' | 'subcategories' | 'suppliers';
export type ResourceField = {
  key: string; label: string; type?: 'text' | 'number' | 'textarea' | 'boolean' | 'select' | 'date' | 'password' | 'image' | 'audio';
  required?: boolean; hint?: string; placeholder?: string; options?: Array<[string, string]>; from?: RefKey; initial?: unknown;
  only?: 'create' | 'edit'; when?: (form: Row) => boolean; min?: number;
};
export type ResourceDef = {
  one: string; hint?: string; dataKey?: string; list?: string; resultKey?: string; create?: string;
  update?: (id: number) => string; remove?: (id: number) => string; filter?: (row: Row) => boolean;
  fields: ResourceField[]; title: (row: Row) => string; meta?: (row: Row) => Array<string | false | null | undefined>;
  text?: (row: Row) => string; pills?: (row: Row) => Array<[string, Tone] | false>; price?: (row: Row) => string; image?: boolean;
  filters?: Array<{ id: string; label: string; test: (row: Row) => boolean }>;
  toggle?: { key: string; on: string; off: string; ask?: (row: Row) => string | null };
  quick?: Array<{ label: string; tone: 'good' | 'danger'; show: (row: Row) => boolean; body: Row; done: string; reason?: string }>;
  /** Все фото, которые увидит покупатель: показываются в карточке перед проверкой */
  pictures?: (row: Row) => string[];
  items?: boolean; photos?: boolean; usages?: boolean; removeText?: string; empty?: string;
};

const at = (path: string) => (id: number) => `${path}/${id}`;
const t = (value: unknown) => unescapeHtml(value);
const sellerPictures = (r: Row): string[] => {
  let gallery: unknown = r.gallery_urls;
  if (typeof gallery === 'string') try { gallery = JSON.parse(gallery); } catch { gallery = []; }
  return [...new Set([r.image_url, ...(Array.isArray(gallery) ? gallery : [])].filter((u): u is string => typeof u === 'string' && u !== ''))];
};
const name: ResourceField = { key: 'name', label: 'Название', required: true };
const description: ResourceField = { key: 'description', label: 'Описание', type: 'textarea' };
const image: ResourceField = { key: 'image_url', label: 'Фото', type: 'image' };
const price: ResourceField = { key: 'price', label: 'Цена, ₽', type: 'number', required: true, min: 0 };
const BADGES: Array<[string, string]> = [['', 'Без метки'], ['new', 'Новинка'], ['hit', 'Хит'], ['sale', 'Скидка'], ['tasty', 'Вкусно'], ['profitable', 'Выгодно'], ['healthy', 'Полезно'], ['rare', 'Редкое'], ['custom', 'Под заказ']];
const orderPill = (row: Row, extra: Array<[string, string, Tone]> = []): [string, Tone] => { const s = [...extra, ...ORDER_STATUS].find(([key]) => key === (row.status || 'new')); return [s?.[1] || row.status, s?.[2] || 'mute']; };
const status = (options: Array<[string, string]>): ResourceField => ({ key: 'status', label: 'Статус', type: 'select', required: true, options });
const statusFilters = [{ id: 'new', label: 'Новые', test: (r: Row) => (r.status || 'new') === 'new' }, { id: 'work', label: 'В работе', test: (r: Row) => !['new', 'done', 'cancelled', 'delivered'].includes(r.status || 'new') }, { id: 'done', label: 'Завершённые', test: (r: Row) => ['done', 'cancelled', 'delivered'].includes(r.status) }];
const activeFilters = (key: string, on: string, off: string) => [{ id: 'on', label: on, test: (r: Row) => Boolean(r[key]) }, { id: 'off', label: off, test: (r: Row) => !r[key] }];
const expired = (row: Row) => Boolean(row.expires_at && new Date(row.expires_at).getTime() < Date.now());

/** Снятие коробочного товара отменяет заказы на недобранную коробку: об этом надо спросить. */
const boxWarning = (row: Row) => (row.product_type === 'box' ? 'Это коробочный товар. Если коробка ещё не набралась, новые заказы на него отменятся, а покупатели получат письмо.' : null);

const productFields: ResourceField[] = [
  name, price, { key: 'badge', label: 'Метка на карточке', type: 'select', options: BADGES },
  { key: 'category_id', label: 'Категория', type: 'select', from: 'categories', required: true }, { key: 'subcategory_id', label: 'Подкатегория', type: 'select', from: 'subcategories' }, { key: 'supplier_id', label: 'Поставщик', type: 'select', from: 'suppliers' },
  description, image,
  { key: 'pack_quantity', label: 'Цена за сколько штук', type: 'number', min: 0, hint: 'Например 3: «за 3 уп». Можно не заполнять' }, { key: 'pack_weight_kg', label: 'Вес упаковки, кг', type: 'number', min: 0 },
  { key: 'product_type', label: 'Как продаётся', type: 'select', options: [['piece', 'Поштучно'], ['box', 'Коробкой, когда наберётся']], initial: 'piece' },
  { key: 'box_size', label: 'Штук в коробке', type: 'number', min: 1, when: (f) => f.product_type === 'box', required: true },
  { key: 'is_available', label: 'В продаже', type: 'boolean', initial: true },
  { key: 'requires_variant', label: 'Спросить уточнение у покупателя', hint: 'Цвет, размер или комментарий перед заказом', type: 'boolean', initial: false },
  { key: 'requires_subscription', label: 'Только по подписке', type: 'boolean', initial: false }, { key: 'is_adult', label: 'Только 18+', hint: 'Фото размыто, пока покупатель не подтвердит возраст', type: 'boolean', initial: false },
];
const product = (path: string): Partial<ResourceDef> & Pick<ResourceDef, 'one' | 'title' | 'fields'> => ({
  one: 'товар', create: path, update: at(path), remove: at(path), image: true, fields: productFields,
  title: (r) => t(r.name), price: (r) => money(r.price), meta: (r) => [r.category_name, r.supplier_name, r.product_type === 'box' && `коробка ${r.box_size || '?'} шт.`],
  pills: (r) => [!r.is_available && ['Не продаётся', 'mute'], r.requires_subscription && ['По подписке', 'violet'], r.is_adult && ['18+', 'warn']],
  toggle: { key: 'is_available', on: 'Вернуть в продажу', off: 'Снять с продажи', ask: boxWarning },
  filters: activeFilters('is_available', 'В продаже', 'Сняты'),
  removeText: 'Товар пропадёт из каталога насовсем. Если он временно закончился, лучше снять его с продажи.',
});
const category = (path: string): ResourceDef => ({ one: 'категорию', create: path, update: at(path), remove: at(path), fields: [name, description], title: (r) => t(r.name), meta: (r) => [t(r.description)] });
const templateFields: ResourceField[] = [{ ...name, hint: 'Видно только вам' }, { key: 'bank_name', label: 'Банк' }, { key: 'recipient_name', label: 'Получатель' }, { key: 'phone_number', label: 'Телефон для перевода' }, { key: 'card_number', label: 'Номер карты' }, { key: 'account_number', label: 'Счёт' }, { key: 'bik', label: 'БИК' }, { key: 'inn', label: 'ИНН' }, { key: 'extra_info', label: 'Что ещё написать покупателю', type: 'textarea' }, { key: 'is_default', label: 'Отправлять по умолчанию', type: 'boolean', initial: false }];
const template = (path: string): ResourceDef => ({ one: 'реквизиты', hint: 'Уходят покупателю в письме, когда заказ готов.', list: path, create: path, update: at(path), remove: at(path), fields: templateFields, title: (r) => r.name, meta: (r) => [r.bank_name, r.recipient_name, r.phone_number || r.card_number], pills: (r) => [r.is_default && ['По умолчанию', 'ok']] });
const promo = (vip: boolean): ResourceDef => ({
  one: 'промокод', list: '/api/admin/promo-codes', create: '/api/admin/promo-codes', update: at('/api/admin/promo-codes'), remove: at('/api/admin/promo-codes'), usages: true, filter: vip ? (r) => Boolean(r.is_vip) : undefined,
  fields: [{ key: 'code', label: 'Код', required: true, hint: 'Заглавными буквами, без пробелов' }, { key: 'discount_amount', label: 'Скидка, ₽', type: 'number', required: true, min: 1 }, { key: 'min_order_amount', label: 'Заказ от, ₽', type: 'number', min: 0 }, { key: 'max_activations', label: 'Сколько раз можно применить', type: 'number', min: 1, hint: 'Пусто: без ограничений' }, { key: 'expires_at', label: 'Последний день действия', type: 'date', hint: 'Пусто: бессрочно' }, { key: 'is_vip', label: 'Только для VIP', type: 'boolean', initial: vip }, { key: 'is_active', label: 'Работает', type: 'boolean', only: 'edit' }],
  title: (r) => r.code, price: (r) => `−${money(r.discount_amount)}`,
  meta: (r) => [`применили ${num(r.current_activations)}${r.max_activations ? ` из ${num(r.max_activations)}` : ''}`, Number(r.min_order_amount) > 0 && `от ${money(r.min_order_amount)}`, r.expires_at ? `до ${dateLabel(r.expires_at, false)}` : 'бессрочно'],
  pills: (r) => [!r.is_active ? ['Выключен', 'mute'] : expired(r) ? ['Истёк', 'warn'] : ['Работает', 'ok'], !vip && r.is_vip && ['VIP', 'violet']],
  toggle: { key: 'is_active', on: 'Включить', off: 'Выключить' }, filters: activeFilters('is_active', 'Включены', 'Выключены'),
});
const subscription = (vip: boolean): ResourceDef => ({
  one: 'подписку', list: `/api/admin/subscriptions${vip ? '?vip=1' : ''}`, create: '/api/admin/subscriptions', update: at('/api/admin/subscriptions'), remove: at('/api/admin/subscriptions'), image: true,
  fields: [name, price, { key: 'duration_days', label: 'На сколько дней', type: 'number', min: 1, initial: 30 }, { key: 'category_id', label: 'Категория', type: 'select', from: 'categories' }, description, image, { key: 'is_vip', label: 'Только для VIP', type: 'boolean', initial: vip }, { key: 'is_active', label: 'В продаже', type: 'boolean', initial: true }],
  title: (r) => t(r.name), price: (r) => money(r.price), meta: (r) => [r.duration_days && `${num(r.duration_days)} ${plural(r.duration_days, 'день', 'дня', 'дней')}`, t(r.description)], pills: (r) => [!r.is_active && ['Не продаётся', 'mute'], !vip && r.is_vip && ['VIP', 'violet']],
  toggle: { key: 'is_active', on: 'Вернуть в продажу', off: 'Снять с продажи' }, removeText: 'Из истории пропадут и прошлые покупки этой подписки. Чтобы просто перестать продавать, снимите её с продажи.',
});

export const RESOURCES: Record<string, ResourceDef> = {
  products: { ...product('/api/admin/products'), dataKey: 'products', photos: true },
  categories: { ...category('/api/admin/categories'), dataKey: 'categories', removeText: 'Подкатегории удалятся вместе с ней. Товары останутся, но без категории.' },
  subcategories: { ...category('/api/admin/subcategories'), one: 'подкатегорию', list: '/api/admin/subcategories', fields: [name, { key: 'category_id', label: 'Категория', type: 'select', from: 'categories', required: true }, description], meta: (r) => [r.category_name, t(r.description)] },
  suppliers: { one: 'поставщика', dataKey: 'suppliers', create: '/api/admin/suppliers', update: at('/api/admin/suppliers'), remove: at('/api/admin/suppliers'),
    fields: [name, { key: 'delivery_day', label: 'День доставки', placeholder: 'Например: четверг' }, { key: 'assembly_date', label: 'Дата сборки' }, { key: 'contact_phone', label: 'Телефон' }, { key: 'contact_telegram', label: 'Telegram' }, { key: 'delivery_note', label: 'Условия доставки', type: 'textarea' }],
    title: (r) => t(r.name), meta: (r) => [r.delivery_day && `доставка: ${r.delivery_day}`, r.contact_phone, r.contact_telegram] },
  reviews: { one: 'отзыв', list: '/api/reviews', remove: at('/api/admin/reviews'), fields: [], title: (r) => t(r.user_name) || 'Покупатель', text: (r) => t(r.text), meta: (r) => [dateLabel(r.created_at)], pills: (r) => [[`${'★'.repeat(Number(r.rating) || 0)}`, Number(r.rating) <= 2 ? 'bad' : 'warn']], filters: [{ id: 'low', label: 'Плохие', test: (r) => Number(r.rating) <= 3 }], empty: 'Отзывов пока нет' },
  promos: promo(false),
  quickCodes: { one: 'код', hint: 'По такому коду можно сделать заказ без регистрации.', list: '/api/admin/quick-codes', create: '/api/admin/quick-codes', update: at('/api/admin/quick-codes'), remove: at('/api/admin/quick-codes'),
    fields: [{ key: 'code', label: 'Код', required: true }, { key: 'label', label: 'Для кого', hint: 'Видно только вам' }, { key: 'max_uses', label: 'Сколько раз можно использовать', type: 'number', min: 1, hint: 'Пусто: без ограничений' }, { key: 'expires_at', label: 'Последний день действия', type: 'date' }, { key: 'is_active', label: 'Работает', type: 'boolean', only: 'edit' }],
    title: (r) => r.code, meta: (r) => [t(r.label), `использовали ${num(r.current_uses)}${r.max_uses ? ` из ${num(r.max_uses)}` : ''}`, r.expires_at && `до ${dateLabel(r.expires_at, false)}`], pills: (r) => [!r.is_active ? ['Выключен', 'mute'] : expired(r) ? ['Истёк', 'warn'] : ['Работает', 'ok']], toggle: { key: 'is_active', on: 'Включить', off: 'Выключить' } },
  quickOrders: { one: 'заказ', list: '/api/admin/quick-orders', update: at('/api/admin/quick-orders'), remove: at('/api/admin/quick-orders'), items: true, fields: [status([['new', 'Новый'], ['processing', 'В работе'], ['done', 'Завершён'], ['cancelled', 'Отменён']])],
    title: (r) => `№${r.id} · ${t(r.guest_name)}`, price: (r) => money(r.total), meta: (r) => [r.contact_type === 'telegram' ? `Telegram @${String(r.contact_value).replace(/^@/, '')}` : r.contact_value, dateLabel(r.created_at)], pills: (r) => [orderPill(r)], filters: statusFilters, empty: 'Быстрых заказов пока нет' },
  subscriptions: subscription(false),
  subscriptionOrders: { one: 'заказ', hint: 'Статус этих заказов меняется в разделе «Заказы».', list: '/api/admin/subscription-orders', fields: [], items: true, title: (r) => `№${r.id} · ${t(r.user_name || r.full_name) || 'Покупатель'}`, price: (r) => money(r.total), meta: (r) => [dateLabel(r.created_at)], pills: (r) => [orderPill(r)], filters: statusFilters },
  subscriptionHistory: { one: 'запись', list: '/api/admin/subscription-history', fields: [], title: (r) => t(r.user_name) || 'Участник', price: (r) => (r.subscription_price ? money(r.subscription_price) : ''), meta: (r) => [t(r.subscription_name) || 'подписка удалена', `куплена ${dateLabel(r.purchased_at, false)}`, r.expires_at && `до ${dateLabel(r.expires_at, false)}`], pills: (r) => [r.is_active && !expired(r) ? ['Действует', 'ok'] : ['Закончилась', 'mute']], filters: [{ id: 'on', label: 'Действуют', test: (r) => Boolean(r.is_active) && !expired(r) }] },
  paymentTemplates: template('/api/admin/payment-templates'),
  referralStats: { one: 'запись', hint: 'Кто сколько друзей привёл по своей ссылке.', list: '/api/admin/referral-stats', fields: [], title: (r) => t(r.full_name) || 'Участник', price: (r) => `${num(r.referral_count)} ${plural(r.referral_count, 'друг', 'друга', 'друзей')}`, meta: (r) => [`код ${r.referral_code}`, Number(r.rewards_claimed) > 0 && `наград: ${num(r.rewards_claimed)}`], filters: [{ id: 'some', label: 'Кто приглашал', test: (r) => Number(r.referral_count) > 0 }] },
  publicChat: { one: 'сообщение', list: '/api/admin/public-chat', remove: at('/api/admin/public-chat'), fields: [], title: (r) => t(r.user_name) || 'Участник', text: (r) => t(r.text), meta: (r) => [dateLabel(r.created_at)], empty: 'В чате пока тихо' },
  music: { one: 'трек', hint: 'Плеер на сайте. Чтобы поправить трек, удалите его и добавьте заново.', dataKey: 'music', create: '/api/admin/music', remove: at('/api/admin/music'), fields: [{ key: 'title', label: 'Название', required: true }, { key: 'artist', label: 'Исполнитель' }, { key: 'url', label: 'Аудиофайл', type: 'audio', required: true }, { key: 'duration', label: 'Длительность', placeholder: '3:25', hint: 'Определится сама по файлу' }, { key: 'sort_order', label: 'Место в списке', type: 'number', min: 0 }], title: (r) => t(r.title), meta: (r) => [t(r.artist), r.duration] },
  sellers: { one: 'продавца', hint: 'Сделать продавцом можно в карточке участника, в разделе «Участники».', list: '/api/admin/sellers', update: (id) => `/api/admin/users/${id}/seller`, fields: [], title: (r) => t(r.full_name) || 'Продавец', price: (r) => money(r.revenue), meta: (r) => [r.phone, `товаров: ${num(r.products_count)}`, `заказов: ${num(r.orders_count)}`], pills: (r) => [r.is_vip_seller && ['VIP', 'violet'], r.is_blocked && ['Доступ закрыт', 'bad']], quick: [{ label: 'Снять статус', tone: 'danger', show: () => true, body: { is_seller: false }, done: 'Кабинет продавца закрыт.', reason: 'Кабинет продавца закроется, его товары не удалятся.' }] },
  sellerProducts: { one: 'товар', list: '/api/admin/seller/products', update: at('/api/admin/seller/products'), remove: at('/api/admin/seller/products'), image: true, pictures: sellerPictures,
    fields: [{ key: 'approval_status', label: 'Проверка', type: 'select', required: true, options: [['pending', 'Ждёт проверки'], ['approved', 'Одобрен'], ['rejected', 'Отклонён']] }, { key: 'moderation_note', label: 'Что исправить продавцу', type: 'textarea', when: (f) => f.approval_status === 'rejected' }, price, name, description, { key: 'is_available', label: 'В продаже', type: 'boolean' }],
    title: (r) => t(r.name), price: (r) => money(r.price), meta: (r) => [t(r.seller_name), t(r.description)], pills: (r) => [r.approval_status === 'pending' ? ['Ждёт проверки', 'warn'] : r.approval_status === 'rejected' ? ['Отклонён', 'bad'] : ['Одобрен', 'ok'], !r.is_available && ['Не продаётся', 'mute'], r.is_vip && ['VIP', 'violet']],
    filters: [{ id: 'pending', label: 'Ждут проверки', test: (r) => r.approval_status === 'pending' }, { id: 'approved', label: 'Одобрены', test: (r) => r.approval_status === 'approved' }, { id: 'rejected', label: 'Отклонены', test: (r) => r.approval_status === 'rejected' }],
    quick: [{ label: 'Одобрить', tone: 'good', show: (r) => r.approval_status === 'pending', body: { approval_status: 'approved', moderation_note: '' }, done: 'Товар одобрен.' }] },
  sellerOrders: { one: 'заказ', list: '/api/admin/seller/orders', update: at('/api/admin/seller/orders'), items: true, fields: [status([['new', 'Новый'], ['processing', 'В обработке'], ['ready', 'Готов'], ['delivered', 'Доставлен'], ['done', 'Завершён'], ['cancelled', 'Отменён']])], title: (r) => `№${r.id} · ${t(r.full_name) || 'Покупатель'}`, price: (r) => money(r.total), meta: (r) => [`продавец ${t(r.seller_name)}`, r.phone, dateLabel(r.created_at)], pills: (r) => [orderPill(r, [['delivered', 'Доставлен', 'ok']])], filters: statusFilters },
  vipOrders: { one: 'заказ', list: '/api/admin/vip/orders', update: at('/api/admin/vip/orders'), remove: at('/api/admin/vip/orders'), items: true, fields: [{ ...status([['new', 'Новый'], ['processing', 'В обработке'], ['ready', 'Готов к выдаче'], ['done', 'Выполнен'], ['cancelled', 'Отменён']]), hint: 'Покупатель получит письмо о новом статусе' }, { key: 'comment', label: 'Комментарий', type: 'textarea' }], title: (r) => `№${r.id} · ${t(r.full_name) || 'Покупатель'}`, price: (r) => money(r.total), meta: (r) => [r.phone, dateLabel(r.created_at)], pills: (r) => [orderPill(r)], filters: statusFilters },
  vipProducts: { ...product('/api/admin/vip/products'), list: '/api/admin/vip/data', resultKey: 'products' },
  vipUsers: { one: 'VIP-участника', hint: 'Новый аккаунт сразу одобрен и открывает VIP-каталог. Остальное меняется в разделе «Участники».', dataKey: 'users', create: '/api/admin/users/create-vip', update: (id) => `/api/admin/users/${id}/vip`, filter: (r) => Boolean(r.is_vip),
    fields: [{ key: 'full_name', label: 'Имя', required: true }, { key: 'email', label: 'Почта для входа', required: true }, { key: 'password', label: 'Пароль', type: 'password', required: true, hint: 'Не короче 6 символов' }, { key: 'phone', label: 'Телефон' }, { key: 'address', label: 'Адрес' }],
    title: (r) => t(r.full_name), meta: (r) => [r.phone, r.email], pills: (r) => [r.is_blocked && ['Доступ закрыт', 'bad']], quick: [{ label: 'Снять VIP', tone: 'danger', show: () => true, body: { is_vip: false }, done: 'VIP снят.', reason: 'VIP-каталог для участника закроется, аккаунт останется.' }] },
  vipSubscriptions: subscription(true),
  vipPromos: promo(true),
  vipPaymentTemplates: template('/api/admin/vip/payment-templates'),
};

export const RESOURCE_KEYS = Object.keys(RESOURCES);
