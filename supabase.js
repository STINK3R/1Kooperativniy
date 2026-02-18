const SUPABASE_URL = 'https://vlmskidihnzukpiivnop.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZsbXNraWRpaG56dWtwaWl2bm9wIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE0MTQzODgsImV4cCI6MjA4Njk5MDM4OH0.MbyDT7uANmCldfC_QdBz5kr7V0xdewiR9wFIPCHWl-s';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ==================== CATEGORIES ====================
async function fetchCategories() {
    const { data, error } = await supabaseClient
        .from('coop_categories')
        .select('*')
        .order('created_at', { ascending: true });
    if (error) { console.error('fetchCategories error:', error); return []; }
    return data;
}

async function addCategory(category) {
    const { data, error } = await supabaseClient
        .from('coop_categories')
        .insert([category])
        .select();
    if (error) { console.error('addCategory error:', error); return null; }
    return data[0];
}

async function updateCategory(id, updates) {
    const { data, error } = await supabaseClient
        .from('coop_categories')
        .update(updates)
        .eq('id', id)
        .select();
    if (error) { console.error('updateCategory error:', error); return null; }
    return data[0];
}

async function deleteCategoryById(id) {
    const { error } = await supabaseClient
        .from('coop_categories')
        .delete()
        .eq('id', id);
    if (error) { console.error('deleteCategory error:', error); return false; }
    return true;
}

// ==================== PRODUCTS ====================
async function fetchProducts() {
    const { data, error } = await supabaseClient
        .from('coop_products')
        .select('*')
        .order('created_at', { ascending: true });
    if (error) { console.error('fetchProducts error:', error); return []; }
    return data;
}

async function addProduct(product) {
    const { data, error } = await supabaseClient
        .from('coop_products')
        .insert([product])
        .select();
    if (error) { console.error('addProduct error:', error); return null; }
    return data[0];
}

async function updateProduct(id, updates) {
    const { data, error } = await supabaseClient
        .from('coop_products')
        .update(updates)
        .eq('id', id)
        .select();
    if (error) { console.error('updateProduct error:', error); return null; }
    return data[0];
}

async function deleteProductById(id) {
    const { error } = await supabaseClient
        .from('coop_products')
        .delete()
        .eq('id', id);
    if (error) { console.error('deleteProduct error:', error); return false; }
    return true;
}

// ==================== USERS ====================
async function registerUser(full_name, phone, address, password, telegram_username = '') {
    const exists = await supabaseClient
        .from('coop_users')
        .select('id')
        .eq('phone', phone)
        .single();
    if (exists.data) return { error: 'Пользователь с таким номером уже существует' };

    const { data, error } = await supabaseClient
        .from('coop_users')
        .insert([{ full_name, phone, address, password, telegram_username }])
        .select();
    if (error) { console.error('registerUser error:', error); return { error: 'Ошибка регистрации' }; }
    return { user: data[0] };
}

async function loginUser(phone, password) {
    const { data, error } = await supabaseClient
        .from('coop_users')
        .select('*')
        .eq('phone', phone)
        .eq('password', password)
        .single();
    if (error || !data) return { error: 'Неверный номер или пароль' };
    return { user: data };
}

async function updateUser(id, updates) {
    const { data, error } = await supabaseClient
        .from('coop_users')
        .update(updates)
        .eq('id', id)
        .select();
    if (error) { console.error('updateUser error:', error); return { error: 'Ошибка обновления профиля' }; }
    return { user: data[0] };
}

async function fetchUserById(id) {
    const { data, error } = await supabaseClient
        .from('coop_users')
        .select('*')
        .eq('id', id)
        .single();
    if (error) return null;
    return data;
}

// ==================== ORDERS ====================
async function createOrder(order) {
    const { data, error } = await supabaseClient
        .from('coop_orders')
        .insert([order])
        .select();
    if (error) { console.error('createOrder error:', error); return null; }
    return data[0];
}

async function fetchOrders() {
    const { data, error } = await supabaseClient
        .from('coop_orders')
        .select('*')
        .order('created_at', { ascending: false });
    if (error) { console.error('fetchOrders error:', error); return []; }
    return data;
}

async function updateOrderStatus(id, status) {
    const { data, error } = await supabaseClient
        .from('coop_orders')
        .update({ status })
        .eq('id', id)
        .select();
    if (error) { console.error('updateOrderStatus error:', error); return null; }
    return data[0];
}

async function deleteOrderById(id) {
    const { error } = await supabaseClient
        .from('coop_orders')
        .delete()
        .eq('id', id);
    if (error) { console.error('deleteOrder error:', error); return false; }
    return true;
}

// ==================== SUPPLIERS ====================
async function fetchSuppliers() {
    const { data, error } = await supabaseClient
        .from('coop_suppliers')
        .select('*')
        .order('name', { ascending: true });
    if (error) { console.error('fetchSuppliers error:', error); return []; }
    return data;
}

async function addSupplier(supplier) {
    const { data, error } = await supabaseClient
        .from('coop_suppliers')
        .insert([supplier])
        .select();
    if (error) { console.error('addSupplier error:', error); return null; }
    return data[0];
}

async function updateSupplier(id, updates) {
    const { data, error } = await supabaseClient
        .from('coop_suppliers')
        .update(updates)
        .eq('id', id)
        .select();
    if (error) { console.error('updateSupplier error:', error); return null; }
    return data[0];
}

async function deleteSupplierById(id) {
    const { error } = await supabaseClient
        .from('coop_suppliers')
        .delete()
        .eq('id', id);
    if (error) { console.error('deleteSupplier error:', error); return false; }
    return true;
}

// ==================== MUSIC ====================
async function fetchMusic() {
    const { data, error } = await supabaseClient
        .from('coop_music')
        .select('*')
        .order('sort_order', { ascending: true });
    if (error) { console.error('fetchMusic error:', error); return []; }
    return data;
}

async function addMusic(track) {
    const { data, error } = await supabaseClient
        .from('coop_music')
        .insert([track])
        .select();
    if (error) { console.error('addMusic error:', error); return null; }
    return data[0];
}

async function deleteMusicById(id) {
    const { error } = await supabaseClient
        .from('coop_music')
        .delete()
        .eq('id', id);
    if (error) { console.error('deleteMusic error:', error); return false; }
    return true;
}

// ==================== ADMINS ====================
async function fetchAdmins() {
    const { data, error } = await supabaseClient
        .from('coop_admins')
        .select('*')
        .order('created_at', { ascending: true });
    if (error) { console.error('fetchAdmins error:', error); return []; }
    return data;
}

async function addAdmin(admin) {
    const { data, error } = await supabaseClient
        .from('coop_admins')
        .insert([admin])
        .select();
    if (error) { console.error('addAdmin error:', error); return null; }
    return data[0];
}

async function deleteAdminById(id) {
    const { error } = await supabaseClient
        .from('coop_admins')
        .delete()
        .eq('id', id);
    if (error) { console.error('deleteAdmin error:', error); return false; }
    return true;
}

async function loginAdmin(username, password) {
    const { data, error } = await supabaseClient
        .from('coop_admins')
        .select('*')
        .eq('username', username)
        .eq('password', password)
        .single();
    if (error || !data) return null;
    return data;
}

// ==================== LOAD ALL DATA ====================
async function loadAllCoopData() {
    const [categories, products, suppliers] = await Promise.all([
        fetchCategories(),
        fetchProducts(),
        fetchSuppliers()
    ]);
    return { categories, products, suppliers };
}

// ==================== MUSIC UPLOAD ====================
async function uploadMusicFile(file) {
    const fileExt = file.name.split('.').pop();
    const fileName = `music_${Date.now()}.${fileExt}`;
    const { data, error } = await supabaseClient
        .storage
        .from('coop-images')
        .upload(fileName, file, { upsert: true, contentType: file.type });
    if (error) { console.error('uploadMusic error:', error); return null; }
    const { data: urlData } = supabaseClient
        .storage
        .from('coop-images')
        .getPublicUrl(fileName);
    return urlData.publicUrl;
}

// ==================== IMAGE UPLOAD ====================
async function uploadProductImage(file) {
    const fileExt = file.name.split('.').pop();
    const fileName = `product_${Date.now()}.${fileExt}`;
    const { data, error } = await supabaseClient
        .storage
        .from('coop-images')
        .upload(fileName, file, { upsert: true });
    if (error) { console.error('uploadImage error:', error); return null; }
    const { data: urlData } = supabaseClient
        .storage
        .from('coop-images')
        .getPublicUrl(fileName);
    return urlData.publicUrl;
}
