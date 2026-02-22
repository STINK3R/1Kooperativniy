// ==================== API CLIENT ====================
// All calls go through Python backend — no Supabase keys on client
const API_BASE = '';  // same origin

async function _api(path, options = {}) {
    const res = await fetch(API_BASE + path, options);
    if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(err.error || 'Ошибка сервера');
    }
    return res.json();
}

function _post(path, body) {
    return _api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function _patch(path, body) {
    return _api(path, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

function _del(path) {
    return _api(path, { method: 'DELETE' });
}

// ==================== LOAD ALL DATA ====================
async function loadAllCoopData() {
    const data = await _api('/api/data');
    return {
        categories: data.categories || [],
        products: data.products || [],
        suppliers: data.suppliers || [],
        music: data.music || [],
    };
}

// ==================== CATEGORIES ====================
async function fetchCategories() {
    const d = await _api('/api/data');
    return d.categories || [];
}

async function addCategory(category) {
    return await _post('/api/admin/categories', category);
}

async function updateCategory(id, updates) {
    return await _patch(`/api/admin/categories/${id}`, updates);
}

async function deleteCategoryById(id) {
    await _del(`/api/admin/categories/${id}`);
    return true;
}

// ==================== PRODUCTS ====================
async function fetchProducts() {
    const d = await _api('/api/data');
    return d.products || [];
}

async function addProduct(product) {
    return await _post('/api/admin/products', product);
}

async function updateProduct(id, updates) {
    return await _patch(`/api/admin/products/${id}`, updates);
}

async function deleteProductById(id) {
    await _del(`/api/admin/products/${id}`);
    return true;
}

// ==================== USERS ====================
async function registerUser(full_name, phone, address, password, telegram_username = '') {
    try {
        return await _post('/api/register', { full_name, phone, address, password, telegram_username });
    } catch (e) {
        return { error: e.message };
    }
}

async function loginUser(phone, password) {
    try {
        return await _post('/api/login', { phone, password });
    } catch (e) {
        return { error: e.message };
    }
}

async function updateUser(id, updates) {
    try {
        return await _patch(`/api/user/${id}`, updates);
    } catch (e) {
        return { error: e.message };
    }
}

async function fetchUserById(id) {
    try {
        const d = await _api(`/api/user/${id}`);
        return d.user || null;
    } catch (e) {
        return null;
    }
}

// ==================== ORDERS ====================
async function createOrder(order) {
    try {
        return await _post('/api/orders', order);
    } catch (e) {
        console.error('createOrder error:', e);
        return null;
    }
}

async function fetchOrders() {
    try {
        return await _api('/api/admin/orders');
    } catch (e) {
        console.error('fetchOrders error:', e);
        return [];
    }
}

async function updateOrderStatus(id, status) {
    try {
        return await _patch(`/api/admin/orders/${id}`, { status });
    } catch (e) {
        console.error('updateOrderStatus error:', e);
        return null;
    }
}

async function deleteOrderById(id) {
    try {
        await _del(`/api/admin/orders/${id}`);
        return true;
    } catch (e) {
        console.error('deleteOrder error:', e);
        return false;
    }
}

// ==================== SUPPLIERS ====================
async function fetchSuppliers() {
    const d = await _api('/api/data');
    return d.suppliers || [];
}

async function addSupplier(supplier) {
    return await _post('/api/admin/suppliers', supplier);
}

async function updateSupplier(id, updates) {
    return await _patch(`/api/admin/suppliers/${id}`, updates);
}

async function deleteSupplierById(id) {
    await _del(`/api/admin/suppliers/${id}`);
    return true;
}

// ==================== MUSIC ====================
async function fetchMusic() {
    const d = await _api('/api/data');
    return d.music || [];
}

async function addMusic(track) {
    return await _post('/api/admin/music', track);
}

async function deleteMusicById(id) {
    await _del(`/api/admin/music/${id}`);
    return true;
}

// ==================== ADMINS ====================
async function fetchAdmins() {
    try {
        const d = await _api('/api/admin/data');
        return d.admins || [];
    } catch (e) {
        return [];
    }
}

async function addAdmin(admin) {
    return await _post('/api/admin/admins', admin);
}

async function deleteAdminById(id) {
    await _del(`/api/admin/admins/${id}`);
    return true;
}

async function loginAdmin(username, password) {
    try {
        const d = await _post('/api/admin/login', { username, password });
        return d.admin || null;
    } catch (e) {
        return null;
    }
}

// ==================== FILE UPLOAD ====================
async function uploadProductImage(file, oldUrl) {
    const form = new FormData();
    form.append('file', file);
    form.append('prefix', 'product');
    if (oldUrl) form.append('old_url', oldUrl);
    try {
        const d = await _api('/api/admin/upload', { method: 'POST', body: form });
        return d.url || null;
    } catch (e) {
        console.error('uploadImage error:', e);
        return null;
    }
}

async function uploadMusicFile(file) {
    const form = new FormData();
    form.append('file', file);
    form.append('prefix', 'music');
    try {
        const d = await _api('/api/admin/upload', { method: 'POST', body: form });
        return d.url || null;
    } catch (e) {
        console.error('uploadMusic error:', e);
        return null;
    }
}
