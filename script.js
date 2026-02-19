// ========== STATE ==========
let categoriesData = [];
let productsData = [];
let suppliersData = [];
let cart = JSON.parse(localStorage.getItem('coop_cart') || '[]');
let currentUser = JSON.parse(localStorage.getItem('coop_user') || 'null');
let activeCategory = null;
const PRODUCTS_PER_LOAD = 8;
let shownProductsCount = {};
const TELEGRAM_ADMIN = 'coop1';
let uiInitialized = false;

// ========== MUSIC PLAYER STATE ==========
let musicTracks = [];
let musicIndex = 0;
let musicPlaying = false;
let musicAudio = null;
const MUSIC_PREF_KEY = 'coop_music_enabled';
const MUSIC_ASKED_KEY = 'coop_music_asked';

// ========== TELEGRAM BOT ==========
const TG_BOT_USERNAME = 'Kooperativ1_bot';
const TG_BOT_STARTED_KEY = 'coop_tg_bot_started';

// ========== INIT ==========
document.addEventListener('DOMContentLoaded', async () => {
    updateCartBadge();
    renderUserMenu();

    try {
        const data = await loadAllCoopData();
        categoriesData = data.categories || [];
        productsData = data.products || [];
        suppliersData = data.suppliers || [];
    } catch (e) { console.error('Load error:', e); }

    // Refresh user from DB to get latest fields (e.g. telegram_chat_id)
    if (currentUser?.id) {
        try {
            const fresh = await fetchUserById(currentUser.id);
            if (fresh) { currentUser = fresh; localStorage.setItem('coop_user', JSON.stringify(fresh)); }
        } catch(e) { console.warn('User refresh error:', e); }
    }

    renderCategoryTabs();
    renderProducts(activeCategory);
    updateStats();
    initUI();
    updateJoinBar();
    hideLoadingOverlay();
    initScrollReveal();
    initAnimatedCounters();
    initMusicPlayer();
});

function initUI() {
    if (uiInitialized) return;
    uiInitialized = true;
    initMobileMenu();
    initCartUI();
    initAuthModal();
    initOrderModal();
    initProfileModal();
}

function hideLoadingOverlay() {
    const overlay = document.getElementById('loadingOverlay');
    if (overlay) overlay.classList.add('hidden');
}

function updateStats() {
    const ep = document.getElementById('statProducts');
    const ec = document.getElementById('statCategories');
    if (ep) ep.textContent = productsData.length;
    if (ec) ec.textContent = categoriesData.length;
}

// ========== JOIN BAR ==========
function updateJoinBar() {
    const bar = document.getElementById('joinBar');
    if (bar) bar.classList.toggle('visible', !currentUser);
    document.body.classList.toggle('guest-mode', !currentUser);
    const cta = document.getElementById('productsGuestCta');
    if (cta) cta.style.display = currentUser ? 'none' : 'flex';
}

// ========== PROFILE MODAL ==========
function openProfileModal() {
    document.getElementById('userMenu')?.classList.remove('open');
    document.getElementById('mobileMenu')?.classList.remove('active');
    document.getElementById('mobileMenuBtn')?.classList.remove('active');
    const modal = document.getElementById('profileModal');
    if (!modal || !currentUser) return;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    const parts = (currentUser.full_name || '').split(' ');
    document.getElementById('profileSurname').value = parts[0] || '';
    document.getElementById('profileName').value = parts[1] || '';
    document.getElementById('profilePatronymic').value = parts[2] || '';
    document.getElementById('profilePhone').value = currentUser.phone || '';
    document.getElementById('profileAddress').value = currentUser.address || '';
    document.getElementById('profileTelegram').value = currentUser.telegram_username || '';
    document.getElementById('profileNewPassword').value = '';
    document.getElementById('profileNewPassword2').value = '';
    const initials = currentUser.full_name
        ? currentUser.full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';
    const avatarEl = document.getElementById('profileAvatarBig');
    const nameEl = document.getElementById('profileModalName');
    if (avatarEl) avatarEl.textContent = initials;
    if (nameEl) nameEl.textContent = currentUser.full_name || 'Профиль';
    document.getElementById('profileError')?.classList.remove('visible');
    document.getElementById('profileSuccess')?.classList.remove('visible');
}

function closeProfileModal() {
    document.getElementById('profileModal')?.classList.remove('open');
    document.body.style.overflow = '';
}

function initProfileModal() {
    document.getElementById('profileModalClose')?.addEventListener('click', closeProfileModal);
    document.getElementById('profileModal')?.addEventListener('click', e => { if (e.target === e.currentTarget) closeProfileModal(); });
    document.getElementById('profileSaveBtn')?.addEventListener('click', handleUpdateProfile);
}

async function handleUpdateProfile() {
    const surname = document.getElementById('profileSurname')?.value.trim();
    const fname = document.getElementById('profileName')?.value.trim();
    const patronymic = document.getElementById('profilePatronymic')?.value.trim();
    const full_name = [surname, fname, patronymic].filter(Boolean).join(' ');
    const phone = document.getElementById('profilePhone')?.value.trim();
    const address = document.getElementById('profileAddress')?.value.trim();
    const telegram_username = document.getElementById('profileTelegram')?.value.trim() || '';
    const newPass = document.getElementById('profileNewPassword')?.value.trim();
    const newPass2 = document.getElementById('profileNewPassword2')?.value.trim();
    const errEl = document.getElementById('profileError');
    const okEl = document.getElementById('profileSuccess');
    if (!surname || !fname || !phone || !address) { showFormError(errEl, 'Фамилия, имя, телефон и адрес обязательны'); return; }
    if (newPass && newPass.length < 6) { showFormError(errEl, 'Пароль минимум 6 символов'); return; }
    if (newPass && newPass !== newPass2) { showFormError(errEl, 'Пароли не совпадают'); return; }
    errEl?.classList.remove('visible');
    const btn = document.getElementById('profileSaveBtn');
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Сохраняем...';
    const updates = { full_name, phone, address, telegram_username };
    if (newPass) updates.password = newPass;
    const result = await updateUser(currentUser.id, updates);
    btn.disabled = false; btn.innerHTML = '<i class="fas fa-save"></i> Сохранить изменения';
    if (result.error) { showFormError(errEl, result.error); return; }
    currentUser = { ...currentUser, ...result.user };
    localStorage.setItem('coop_user', JSON.stringify(currentUser));
    const initials = currentUser.full_name
        ? currentUser.full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';
    document.getElementById('profileAvatarBig').textContent = initials;
    document.getElementById('profileModalName').textContent = currentUser.full_name;
    renderUserMenu();
    if (okEl) { okEl.textContent = 'Профиль успешно обновлён!'; okEl.classList.add('visible'); }
    setTimeout(() => okEl?.classList.remove('visible'), 3000);
}

// ========== MOBILE MENU ==========
function initMobileMenu() {
    const btn = document.getElementById('mobileMenuBtn');
    const menu = document.getElementById('mobileMenu');
    if (!btn || !menu) return;
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        menu.classList.toggle('active');
        btn.classList.toggle('active');
    });
    menu.querySelectorAll('.mobile-nav-link').forEach(l =>
        l.addEventListener('click', () => { menu.classList.remove('active'); btn.classList.remove('active'); })
    );
    document.addEventListener('click', (e) => {
        if (!menu.contains(e.target) && !btn.contains(e.target)) {
            menu.classList.remove('active'); btn.classList.remove('active');
        }
    });
}

// ========== USER MENU ==========
function renderUserMenu() {
    const wrapper = document.getElementById('userMenuWrapper');
    const mobileWrapper = document.getElementById('mobileAuthWrapper');
    if (!wrapper) return;
    if (currentUser) {
        const initials = currentUser.full_name
            ? currentUser.full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : '?';
        wrapper.innerHTML = `
            <div class="user-menu" id="userMenu">
                <div class="user-avatar">${initials}</div>
                <span class="user-name-text">${currentUser.full_name ? (currentUser.full_name.split(' ')[1] || currentUser.full_name.split(' ')[0]) : 'Профиль'}</span>
                <i class="fas fa-chevron-down" style="font-size:10px;opacity:.6;"></i>
                <div class="user-dropdown">
                    <div class="user-dropdown-header">
                        <div style="font-weight:700;font-size:13px;">${currentUser.full_name || ''}</div>
                        ${currentUser.telegram_username ? `<div style="font-size:11px;color:var(--muted);">${currentUser.telegram_username}</div>` : ''}
                    </div>
                    <a onclick="openProfileModal()"><i class="fas fa-user-edit" style="width:16px;"></i> Редактировать профиль</a>
                    <a onclick="logoutUser()" class="user-dropdown-logout"><i class="fas fa-sign-out-alt" style="width:16px;"></i> Выйти</a>
                </div>
            </div>`;
        if (mobileWrapper) mobileWrapper.innerHTML = `
            <button class="auth-btn" onclick="openProfileModal()" style="width:100%;margin-bottom:8px;background:var(--bg);color:var(--primary);border:1.5px solid rgba(46,125,50,.25);box-shadow:none;">
                <i class="fas fa-user-edit"></i> Редактировать профиль
            </button>
            <button class="auth-btn" onclick="logoutUser()" style="width:100%;background:rgba(231,76,60,.1);color:#e74c3c;box-shadow:none;border:1.5px solid rgba(231,76,60,.2);">
                <i class="fas fa-sign-out-alt"></i> Выйти
            </button>`;
        document.getElementById('userMenu')?.addEventListener('click', function(e) {
            e.stopPropagation();
            this.classList.toggle('open');
        });
        document.addEventListener('click', () => document.getElementById('userMenu')?.classList.remove('open'));
    } else {
        wrapper.innerHTML = `<button class="auth-btn" id="authOpenBtn"><i class="fas fa-sign-in-alt"></i> <span>Войти</span></button>`;
        if (mobileWrapper) mobileWrapper.innerHTML = `<button class="auth-btn" id="mobileAuthBtn" style="width:100%;"><i class="fas fa-sign-in-alt"></i> Войти / Вступить</button>`;
        document.getElementById('authOpenBtn')?.addEventListener('click', () => openAuthModal('login'));
        document.getElementById('mobileAuthBtn')?.addEventListener('click', () => openAuthModal('register'));
    }
    const heroJoin = document.getElementById('heroJoinBtn');
    if (heroJoin) heroJoin.onclick = () => currentUser
        ? showNotification('Вы уже участник кооператива!', 'success')
        : openAuthModal('register');
}

function logoutUser() {
    localStorage.removeItem('coop_user');
    currentUser = null;
    cart = []; saveCart(); updateCartBadge();
    renderUserMenu();
    renderProducts(activeCategory);
    updateJoinBar();
    showNotification('Вы вышли из аккаунта', 'success');
}

// ========== CATEGORY TABS ==========
function renderCategoryTabs() {
    const tabsEl = document.getElementById('categoryTabs');
    if (!tabsEl) return;
    tabsEl.innerHTML = '';
    const availCount = productsData.filter(p => p.is_available === true).length;
    const aktBtn = document.createElement('button');
    aktBtn.className = 'cat-tab cat-tab--aktual active';
    aktBtn.dataset.catId = '__aktual__';
    aktBtn.innerHTML = `<i class="fas fa-star" style="font-size:11px;"></i> Актуальное <span class="cat-count">${availCount}</span>`;
    aktBtn.addEventListener('click', () => {
        tabsEl.querySelectorAll('.cat-tab').forEach(b => b.classList.remove('active'));
        aktBtn.classList.add('active');
        activeCategory = '__aktual__';
        shownProductsCount = {};
        renderProducts('__aktual__');
    });
    tabsEl.appendChild(aktBtn);
    categoriesData.forEach(cat => {
        const count = productsData.filter(p => String(p.category_id) === String(cat.id)).length;
        const btn = document.createElement('button');
        btn.className = 'cat-tab';
        btn.dataset.catId = cat.id;
        btn.innerHTML = `${cat.name} <span class="cat-count">${count}</span>`;
        btn.addEventListener('click', () => {
            tabsEl.querySelectorAll('.cat-tab').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeCategory = cat.id;
            shownProductsCount = {};
            renderProducts(cat.id);
        });
        tabsEl.appendChild(btn);
    });
    activeCategory = '__aktual__';
    renderProducts('__aktual__');
}

// ========== PRODUCTS ==========
function renderProducts(categoryId) {
    const container = document.getElementById('productsContainer');
    if (!container) return;
    container.innerHTML = '';
    let filtered;
    if (categoryId === '__aktual__') {
        filtered = productsData.filter(p => p.is_available === true);
    } else if (categoryId) {
        filtered = productsData.filter(p => String(p.category_id) === String(categoryId));
    } else {
        filtered = productsData;
    }
    if (filtered.length === 0) {
        const msg = categoryId === '__aktual__'
            ? '<i class="fas fa-star"></i><p>Сейчас нет актуальных товаров</p><p style="font-size:13px;color:var(--muted)">Загляните в другие категории</p>'
            : '<i class="fas fa-box-open"></i><p>Товаров в этой категории пока нет</p>';
        container.innerHTML = `<div class="products-empty">${msg}</div>`;
        return;
    }
    const key = `cat_${categoryId || 'all'}`;
    if (!shownProductsCount[key]) shownProductsCount[key] = PRODUCTS_PER_LOAD;
    const sorted = [...filtered].sort((a, b) => getBadgePriority(a.badge) - getBadgePriority(b.badge));
    const visible = sorted.slice(0, shownProductsCount[key]);
    const grid = document.createElement('div');
    grid.className = 'products-grid';
    visible.forEach(p => grid.appendChild(createProductCard(p)));
    container.appendChild(grid);
    if (sorted.length > shownProductsCount[key]) {
        const rem = sorted.length - shownProductsCount[key];
        const btn = document.createElement('button');
        btn.className = 'show-more-btn';
        btn.innerHTML = `<i class="fas fa-chevron-down"></i> Ещё ${Math.min(rem, PRODUCTS_PER_LOAD)} товаров`;
        btn.onclick = () => { shownProductsCount[key] += PRODUCTS_PER_LOAD; renderProducts(categoryId); };
        container.appendChild(btn);
    }
}

function createProductCard(product) {
    const card = document.createElement('div');
    const unavailable = product.is_available === false;
    card.className = 'product-card' + (!currentUser ? ' product-card--locked' : '') + (unavailable ? ' product-card--unavailable' : '');
    const inCart = currentUser && !unavailable && cart.some(i => i.id === product.id);
    const supplier = suppliersData.find(s => s.id === product.supplier_id);
    const priceHtml = currentUser
        ? `<div class="product-price">${formatPrice(product.price)}</div>`
        : `<div class="product-price-locked"><i class="fas fa-lock"></i> Цена для участников</div>`;
    let btnHtml;
    if (!currentUser) {
        btnHtml = `<button class="btn-join-to-buy"><i class="fas fa-user-plus"></i> Вступить</button>`;
    } else if (unavailable) {
        btnHtml = `<button class="add-to-cart-btn unavailable-btn" disabled><i class="fas fa-clock"></i> Недоступно сейчас</button>`;
    } else {
        btnHtml = `<button class="add-to-cart-btn ${inCart ? 'in-cart' : ''}" data-id="${product.id}">
               <i class="fas ${inCart ? 'fa-check' : 'fa-cart-plus'}"></i> ${inCart ? 'В корзине' : 'В корзину'}
           </button>`;
    }
    const deliveryHint = supplier ? `<div class="product-delivery-hint"><i class="fas fa-truck"></i> Доставка: ${supplier.delivery_day}</div>` : '';
    card.innerHTML = `
        ${unavailable ? '<span class="product-badge badge-unavail">НЕДОСТУПНО</span>' : (product.badge ? `<span class="product-badge badge-${product.badge}">${product.badge.toUpperCase()}</span>` : '')}
        <div class="product-image-wrapper">
            ${product.image_url
                ? `<img src="${product.image_url}" alt="${product.name}" loading="lazy">`
                : `<div class="product-no-image"><i class="fas fa-image"></i></div>`}
            ${!currentUser ? '<div class="product-lock-overlay"><i class="fas fa-lock"></i></div>' : ''}
        </div>
        <div class="product-body">
            <div class="product-name">${product.name}</div>
            <div class="product-desc">${product.description || ''}</div>
            ${deliveryHint}
            <div class="product-footer">${priceHtml}${btnHtml}</div>
        </div>`;
    if (currentUser && !unavailable) {
        card.querySelector('.add-to-cart-btn').addEventListener('click', function() {
            if (cart.some(i => i.id === product.id)) {
                removeFromCart(product.id);
            } else {
                addToCart(product);
            }
        });
    } else if (!currentUser) {
        card.querySelector('.btn-join-to-buy').addEventListener('click', () => openAuthModal('register'));
    } else if (unavailable) {
        card.querySelector('.unavailable-btn').addEventListener('click', () => showNotification('Этот товар сейчас недоступен для заказа', 'error'));
    }
    return card;
}

function getBadgePriority(b) { return {vip:1, hit:2, sale:3, new:4}[b] || 99; }
function formatPrice(price) {
    if (!price && price !== 0) return 'По запросу';
    return Number(price).toLocaleString('ru-RU') + ' ₽';
}

// ========== CART ==========
function addToCart(product) {
    const existing = cart.find(i => i.id === product.id);
    if (existing) { existing.qty = (existing.qty || 1) + 1; showNotification(`"${product.name}" +1`, 'success'); }
    else { cart.push({ id: product.id, name: product.name, price: product.price, image_url: product.image_url, qty: 1 }); showNotification(`"${product.name}" в корзине`, 'success'); }
    saveCart(); updateCartBadge(); refreshCartUI(); renderProducts(activeCategory);
}

function removeFromCart(productId) {
    cart = cart.filter(i => i.id !== productId);
    saveCart(); updateCartBadge(); refreshCartUI(); renderProducts(activeCategory);
}

function changeQty(productId, delta) {
    const item = cart.find(i => i.id === productId);
    if (!item) return;
    item.qty = (item.qty || 1) + delta;
    if (item.qty <= 0) removeFromCart(productId);
    else { saveCart(); updateCartBadge(); refreshCartUI(); }
}

function saveCart() { localStorage.setItem('coop_cart', JSON.stringify(cart)); }

function updateCartBadge() {
    const total = cart.reduce((s, i) => s + (i.qty || 1), 0);
    const badge = document.getElementById('cartBadge');
    if (badge) { badge.textContent = total; badge.classList.toggle('visible', total > 0); }
    const fabBadge = document.getElementById('cartFabBadge');
    if (fabBadge) { fabBadge.textContent = total; fabBadge.classList.toggle('visible', total > 0); }
}

function initCartUI() {
    document.getElementById('cartBtn')?.addEventListener('click', openCart);
    document.getElementById('cartOverlay')?.addEventListener('click', closeCart);
    document.getElementById('cartClose')?.addEventListener('click', closeCart);
    document.getElementById('checkoutBtn')?.addEventListener('click', () => {
        if (cart.length === 0) { showNotification('Корзина пуста', 'error'); return; }
        closeCart(); openOrderModal();
    });
    refreshCartUI();
}

function openCart() {
    document.getElementById('cartOverlay')?.classList.add('open');
    document.getElementById('cartSidebar')?.classList.add('open');
    document.querySelector('.header')?.classList.add('cart-open');
    document.body.style.overflow = 'hidden';
    refreshCartUI();
}

function closeCart() {
    document.getElementById('cartOverlay')?.classList.remove('open');
    document.getElementById('cartSidebar')?.classList.remove('open');
    document.querySelector('.header')?.classList.remove('cart-open');
    document.body.style.overflow = '';
}

function refreshCartUI() {
    const list = document.getElementById('cartItemsList');
    const totalEl = document.getElementById('cartTotalValue');
    if (!list) return;
    if (cart.length === 0) {
        list.innerHTML = `<div class="cart-empty"><i class="fas fa-shopping-cart"></i><p>Корзина пуста</p><p style="font-size:13px;color:var(--muted)">Добавьте товары из каталога</p></div>`;
    } else {
        list.innerHTML = '';
        cart.forEach(item => {
            const div = document.createElement('div');
            div.className = 'cart-item';
            const prod = productsData.find(p => p.id === item.id);
            const imgUrl = prod?.image_url || item.image_url;
            div.innerHTML = `
                ${imgUrl
                    ? `<img src="${imgUrl}" class="cart-item-img" alt="${item.name}">`
                    : `<div class="cart-item-img" style="display:flex;align-items:center;justify-content:center;font-size:24px;color:#E5E7EB;"><i class="fas fa-image"></i></div>`}
                <div class="cart-item-info">
                    <div class="cart-item-name">${item.name}</div>
                    <div class="cart-item-price">${formatPrice(item.price)}</div>
                    <div class="cart-item-controls">
                        <button class="qty-btn minus" data-id="${item.id}">−</button>
                        <span class="qty-value">${item.qty || 1}</span>
                        <button class="qty-btn plus" data-id="${item.id}">+</button>
                        <button class="cart-item-remove" data-id="${item.id}"><i class="fas fa-trash"></i></button>
                    </div>
                </div>`;
            div.querySelector('.minus').addEventListener('click', () => changeQty(item.id, -1));
            div.querySelector('.plus').addEventListener('click', () => changeQty(item.id, 1));
            div.querySelector('.cart-item-remove').addEventListener('click', () => removeFromCart(item.id));
            list.appendChild(div);
        });
    }
    const total = cart.reduce((s, i) => s + (Number(i.price) || 0) * (i.qty || 1), 0);
    if (totalEl) totalEl.textContent = formatPrice(total);
}

// ========== AUTH MODAL ==========
function openAuthModal(tab) {
    const modal = document.getElementById('authModal');
    if (!modal) return;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    if (tab) switchAuthTab(tab);
}

function closeAuthModal() {
    document.getElementById('authModal')?.classList.remove('open');
    document.body.style.overflow = '';
}

function switchAuthTab(tab) {
    document.querySelectorAll('.tab-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
}

function initAuthModal() {
    document.getElementById('authModalClose')?.addEventListener('click', closeAuthModal);
    document.getElementById('authModal')?.addEventListener('click', e => { if (e.target === e.currentTarget) closeAuthModal(); });
    document.querySelectorAll('.tab-nav-btn').forEach(btn => btn.addEventListener('click', () => switchAuthTab(btn.dataset.tab)));
    document.getElementById('switchToRegister')?.addEventListener('click', () => switchAuthTab('register'));
    document.getElementById('switchToLogin')?.addEventListener('click', () => switchAuthTab('login'));
    document.getElementById('loginBtn')?.addEventListener('click', handleLogin);
    document.getElementById('registerBtn')?.addEventListener('click', handleRegister);
    document.getElementById('regCharterCheck')?.addEventListener('change', function() {
        const btn = document.getElementById('registerBtn');
        if (btn) btn.disabled = !this.checked;
    });
    ['loginPhone','loginPassword'].forEach(id =>
        document.getElementById(id)?.addEventListener('keypress', e => { if (e.key === 'Enter') handleLogin(); })
    );
}

async function handleLogin() {
    const phone = document.getElementById('loginPhone')?.value.trim();
    const password = document.getElementById('loginPassword')?.value.trim();
    const errEl = document.getElementById('loginError');
    if (!phone || !password) { showFormError(errEl, 'Заполните все поля'); return; }
    errEl?.classList.remove('visible');
    const btn = document.getElementById('loginBtn');
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Входим...';
    const result = await loginUser(phone, password);
    btn.disabled = false; btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Войти';
    if (result.error) { showFormError(errEl, result.error); return; }
    onAuthSuccess(result.user);
}

async function handleRegister() {
    const surname = document.getElementById('regSurname')?.value.trim();
    const fname = document.getElementById('regName')?.value.trim();
    const patronymic = document.getElementById('regPatronymic')?.value.trim();
    const full_name = [surname, fname, patronymic].filter(Boolean).join(' ');
    const phone = document.getElementById('regPhone')?.value.trim();
    const address = document.getElementById('regAddress')?.value.trim();
    const rawTg = document.getElementById('regTelegram')?.value.trim() || '';
    const telegram_username = rawTg.startsWith('@') ? rawTg.slice(1) : rawTg;
    const password = document.getElementById('regPassword')?.value.trim();
    const charter = document.getElementById('regCharterCheck')?.checked;
    const errEl = document.getElementById('registerError');
    const okEl = document.getElementById('registerSuccess');
    if (!surname || !fname || !phone || !address || !telegram_username || !password) { showFormError(errEl, 'Заполните все обязательные поля (включая Telegram)'); return; }
    if (password.length < 6) { showFormError(errEl, 'Пароль минимум 6 символов'); return; }
    if (!charter) { showFormError(errEl, 'Необходимо ознакомиться с уставом и поставить галочку'); return; }
    errEl?.classList.remove('visible');
    const btn = document.getElementById('registerBtn');
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Регистрируем...';
    const result = await registerUser(full_name, phone, address, password, telegram_username);
    btn.disabled = false; btn.innerHTML = '<i class="fas fa-user-plus"></i> Зарегистрироваться';
    if (result.error) { showFormError(errEl, result.error); return; }
    if (okEl) { okEl.textContent = 'Регистрация успешна! Добро пожаловать!'; okEl.classList.add('visible'); }
    setTimeout(() => onAuthSuccess(result.user), 700);
}

function onAuthSuccess(user) {
    currentUser = user;
    localStorage.setItem('coop_user', JSON.stringify(user));
    closeAuthModal();
    renderUserMenu();
    renderProducts(activeCategory);
    updateJoinBar();
    showNotification(`Добро пожаловать, ${user.full_name?.split(' ')[1] || user.full_name?.split(' ')[0] || ''}! 🎉`, 'success');
    // Always offer music after auth if tracks available and not already playing
    if (musicTracks.length > 0 && !musicPlaying) {
        setTimeout(() => showMusicConsentModal(), 1000);
    }
}

function showFormError(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
}

// ========== ORDER MODAL ==========
function openOrderModal() {
    const modal = document.getElementById('orderModal');
    if (!modal) return;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
    if (currentUser) {
        const fn = document.getElementById('orderFullName');
        const ph = document.getElementById('orderPhone');
        const ad = document.getElementById('orderAddress');
        if (fn && !fn.value) fn.value = currentUser.full_name || '';
        if (ph && !ph.value) ph.value = currentUser.phone || '';
        if (ad && !ad.value) ad.value = currentUser.address || '';
    }
    const summaryItems = document.getElementById('orderSummaryItems');
    const summaryTotal = document.getElementById('orderSummaryTotal');
    if (summaryItems) {
        summaryItems.innerHTML = cart.map(i =>
            `<div class="order-summary-item"><span>${i.name} × ${i.qty||1}</span><span>${formatPrice((Number(i.price)||0)*(i.qty||1))}</span></div>`
        ).join('');
    }
    const total = cart.reduce((s, i) => s + (Number(i.price)||0)*(i.qty||1), 0);
    if (summaryTotal) summaryTotal.textContent = formatPrice(total);
    document.getElementById('orderError')?.classList.remove('visible');
    document.getElementById('orderSuccess')?.classList.remove('visible');
}

function closeOrderModal() {
    document.getElementById('orderModal')?.classList.remove('open');
    document.body.style.overflow = '';
}

function initOrderModal() {
    document.getElementById('orderModalClose')?.addEventListener('click', closeOrderModal);
    document.getElementById('orderModal')?.addEventListener('click', e => { if (e.target === e.currentTarget) closeOrderModal(); });
    document.getElementById('submitOrderBtn')?.addEventListener('click', handleSubmitOrder);
}

let _skipTgLink = false;
function closeTgLinkModal() { document.getElementById('tgLinkModal')?.classList.remove('open'); }
function skipTgLink() { _skipTgLink = true; closeTgLinkModal(); handleSubmitOrder(); }

async function handleSubmitOrder() {
    const full_name = document.getElementById('orderFullName')?.value.trim();
    const phone = document.getElementById('orderPhone')?.value.trim();
    const address = document.getElementById('orderAddress')?.value.trim();
    const comment = document.getElementById('orderComment')?.value.trim();
    const errEl = document.getElementById('orderError');
    const okEl = document.getElementById('orderSuccess');
    if (!full_name || !phone || !address) { showFormError(errEl, 'Заполните ФИО, телефон и адрес'); return; }
    // Refresh user from DB to get latest telegram_chat_id
    if (currentUser?.id) {
        try {
            const fresh = await fetchUserById(currentUser.id);
            if (fresh) { currentUser = fresh; localStorage.setItem('coop_user', JSON.stringify(fresh)); }
        } catch(e) {}
    }
    // Check TG bot link — prompt once per order if not linked
    if (!_skipTgLink && currentUser && !currentUser.telegram_chat_id && TG_BOT_USERNAME && TG_BOT_USERNAME !== 'ВСТАВЬТЕ_USERNAME_БОТА') {
        const linkBtn = document.getElementById('tgLinkBotBtn');
        if (linkBtn) linkBtn.href = `https://t.me/${TG_BOT_USERNAME}?start=link`;
        document.getElementById('tgLinkModal')?.classList.add('open');
        document.body.style.overflow = 'hidden';
        return;
    }
    _skipTgLink = false;
    errEl?.classList.remove('visible');
    const btn = document.getElementById('submitOrderBtn');
    btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Оформляем...';
    const total = cart.reduce((s, i) => s + (Number(i.price)||0)*(i.qty||1), 0);
    const order = {
        full_name, phone, address, comment,
        items: JSON.stringify(cart.map(i => ({name:i.name, qty:i.qty||1, price:i.price}))),
        total, status: 'new', user_id: currentUser?.id || null
    };
    const result = await createOrder(order);
    btn.disabled = false; btn.innerHTML = '<i class="fas fa-check"></i> Подтвердить заказ';
    if (!result) { showFormError(errEl, 'Ошибка при оформлении. Попробуйте ещё раз.'); return; }
    if (okEl) {
        const tg = currentUser?.telegram_username;
        okEl.innerHTML = `✅ Заказ #${result.id} принят! ${tg ? 'Бот уведомит вас в Telegram.' : 'Свяжемся по телефону.'}`;
        okEl.classList.add('visible');
    }
    cart = []; saveCart(); updateCartBadge(); refreshCartUI(); renderProducts(activeCategory);
    setTimeout(closeOrderModal, 3500);
}

// ========== MUSIC PLAYER ==========
async function initMusicPlayer() {
    try { musicTracks = await fetchMusic(); } catch(e) { musicTracks = []; }
    if (!musicTracks.length) return;
    musicIndex = Math.floor(Math.random() * musicTracks.length);
    updateMusicUI();
    const saved = localStorage.getItem(MUSIC_PREF_KEY);
    if (saved === '1') {
        startMusic();
    }
}

function showMusicConsentModal() {
    const modal = document.getElementById('musicConsentModal');
    if (modal) modal.classList.add('open');
}

function closeMusicConsentModal() {
    document.getElementById('musicConsentModal')?.classList.remove('open');
    localStorage.setItem(MUSIC_ASKED_KEY, '1');
}

function acceptMusic() {
    closeMusicConsentModal();
    localStorage.setItem(MUSIC_PREF_KEY, '1');
    startMusic();
}

function declineMusic() {
    closeMusicConsentModal();
    localStorage.setItem(MUSIC_PREF_KEY, '0');
}

function startMusic() {
    if (!musicTracks.length) return;
    if (!musicAudio) {
        musicAudio = new Audio();
        musicAudio.addEventListener('ended', () => {
            musicIndex = (musicIndex + 1) % musicTracks.length;
            loadAndPlayTrack();
        });
    }
    loadAndPlayTrack();
}

function loadAndPlayTrack() {
    if (!musicTracks.length || !musicAudio) return;
    const track = musicTracks[musicIndex];
    musicAudio.src = track.url;
    musicAudio.play().then(() => {
        musicPlaying = true;
        updateMusicUI();
    }).catch(() => {});
}

function toggleMusic() {
    if (!musicTracks.length) { showNotification('Музыка не добавлена', 'error'); return; }
    if (!musicAudio) startMusic();
    else if (musicPlaying) {
        musicAudio.pause();
        musicPlaying = false;
        localStorage.setItem(MUSIC_PREF_KEY, '0');
    } else {
        musicAudio.play().then(() => { musicPlaying = true; localStorage.setItem(MUSIC_PREF_KEY, '1'); }).catch(() => {});
    }
    updateMusicUI();
}

function prevTrack() {
    musicIndex = (musicIndex - 1 + musicTracks.length) % musicTracks.length;
    loadAndPlayTrack();
}

function nextTrack() {
    musicIndex = (musicIndex + 1) % musicTracks.length;
    loadAndPlayTrack();
}

function updateMusicUI() {
    const btn = document.getElementById('musicToggleBtn');
    const title = document.getElementById('musicTrackTitle');
    const player = document.getElementById('musicPlayer');
    if (!player) return;
    player.style.display = musicTracks.length ? 'flex' : 'none';
    if (btn) btn.innerHTML = musicPlaying ? '<i class="fas fa-pause"></i>' : '<i class="fas fa-music"></i>';
    if (btn) btn.classList.toggle('music-playing', musicPlaying);
    if (title && musicTracks.length) {
        const t = musicTracks[musicIndex];
        title.textContent = t.artist ? `${t.artist} — ${t.title}` : t.title;
    }
}

// ========== SCROLL REVEAL ==========
function initScrollReveal() {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(e => {
            if (e.isIntersecting) {
                e.target.classList.add('revealed');
                observer.unobserve(e.target);
            }
        });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    document.querySelectorAll('.feature-card, .banner-card, .section-header, .products-guest-cta').forEach(el => {
        el.classList.add('reveal-item');
        observer.observe(el);
    });
}

// ========== ANIMATED COUNTERS ==========
function initAnimatedCounters() {
    const counters = document.querySelectorAll('.hero-stat-value[id]');
    if (!counters.length) return;
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(e => {
            if (e.isIntersecting) {
                const el = e.target;
                const target = parseInt(el.textContent);
                if (!isNaN(target) && target > 0) animateCounter(el, 0, target, 800);
                observer.unobserve(el);
            }
        });
    }, { threshold: 0.5 });
    counters.forEach(el => observer.observe(el));
}

function animateCounter(el, from, to, duration) {
    const start = performance.now();
    const update = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(from + (to - from) * ease);
        if (progress < 1) requestAnimationFrame(update);
    };
    requestAnimationFrame(update);
}

// ========== NOTIFICATION ==========
function showNotification(text, type = 'success') {
    const el = document.getElementById('notification');
    const textEl = document.getElementById('notificationText');
    if (!el || !textEl) return;
    textEl.textContent = text;
    el.className = `notification ${type}`;
    const icon = el.querySelector('i');
    if (icon) icon.className = `fas ${type === 'success' ? 'fa-check-circle' : 'fa-times-circle'}`;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(el._timeout);
    el._timeout = setTimeout(() => el.classList.remove('show'), 3000);
}
