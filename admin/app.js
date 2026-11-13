let adminCategories=[], adminProducts=[], adminOrders=[], adminUsers=[];
let adminSuppliers=[], adminMusicTracks=[], adminAdminsList=[], adminReviews=[];
let adminSubcategories=[];

// Toggle box size visibility
function toggleBoxSize(groupId,val){
    const g=document.getElementById(groupId);
    if(g){if(val==='box')g.classList.add('visible');else g.classList.remove('visible');}
}
function toggleSubFields(groupId,show){
    const g=document.getElementById(groupId);
    if(g)g.style.display=show?'grid':'none';
}

// File input beautifier
function onFileSelect(input,wrapId){
    const wrap=document.getElementById(wrapId);
    if(!wrap) return;
    const existing=wrap.querySelector('.file-upload-name');
    if(existing) existing.remove();
    if(input.files&&input.files[0]){
        wrap.classList.add('has-file');
        const nameEl=document.createElement('div');
        nameEl.className='file-upload-name';
        nameEl.textContent=input.files[0].name;
        wrap.appendChild(nameEl);
    }else{
        wrap.classList.remove('has-file');
    }
}
function onMultiFileSelect(input,wrapId){
    const wrap=document.getElementById(wrapId);
    if(!wrap) return;
    const existing=wrap.querySelector('.file-upload-name');
    if(existing) existing.remove();
    if(input.files&&input.files.length){
        wrap.classList.add('has-file');
        const nameEl=document.createElement('div');
        nameEl.className='file-upload-name';
        nameEl.textContent=input.files.length===1?input.files[0].name:input.files.length+' С„РѕС‚Рѕ РІС‹Р±СЂР°РЅРѕ';
        wrap.appendChild(nameEl);
    }else{
        wrap.classList.remove('has-file');
    }
}

// ---- CREATE PRODUCT IMAGE PREVIEW (single-add mode) ----
let _createProductMainIdx=0;
let _createProductFiles=[];
let _createProductDataUrls=[];
function onCreateProductAddPhoto(input){
    if(!input.files||!input.files.length) return;
    if(_createProductFiles.length>=7){showAlert('РњР°РєСЃРёРјСѓРј 7 С„РѕС‚Рѕ','error');input.value='';return;}
    const file=input.files[0];
    const reader=new FileReader();
    reader.onload=function(e){
        _createProductFiles.push(file);
        _createProductDataUrls.push(e.target.result);
        renderCreateProductPreviews();
    };
    reader.readAsDataURL(file);
    input.value='';
}
function removeCreateProductPhoto(idx){
    _createProductFiles.splice(idx,1);
    _createProductDataUrls.splice(idx,1);
    if(_createProductMainIdx>=_createProductDataUrls.length) _createProductMainIdx=0;
    if(_createProductMainIdx===idx) _createProductMainIdx=0;
    renderCreateProductPreviews();
}
function renderCreateProductPreviews(){
    const preview=document.getElementById('pImagePreview');
    if(!preview) return;
    preview.innerHTML='';
    _createProductDataUrls.forEach((dataUrl,i)=>{
        if(!dataUrl) return;
        const div=document.createElement('div');
        div.style.cssText='position:relative;width:80px;height:60px;border-radius:8px;overflow:hidden;border:2px solid '+(i===_createProductMainIdx?'var(--p)':'#E5E7EB')+';flex-shrink:0;cursor:pointer';
        div.innerHTML=`<img src="${dataUrl}" style="width:100%;height:100%;object-fit:cover">`
            +(i===_createProductMainIdx?'<div style="position:absolute;top:2px;left:2px;background:var(--p);color:white;font-size:8px;padding:1px 4px;border-radius:4px;font-weight:700">РћР‘Р›РћР–РљРђ</div>':'')
            +`<button onclick="event.stopPropagation();removeCreateProductPhoto(${i})" style="position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:50%;background:rgba(0,0,0,.6);color:white;border:none;cursor:pointer;font-size:10px;display:flex;align-items:center;justify-content:center;line-height:1"><i class="fas fa-times"></i></button>`;
        div.onclick=function(){
            _createProductMainIdx=i;
            renderCreateProductPreviews();
        };
        preview.appendChild(div);
    });
}

// ---- PASS ----
function grantAdminAccess(btn){
    btn.innerHTML='<i class="fas fa-check" style="margin-right:6px"></i>Р’С…РѕРґРёРј!';
    document.getElementById('passGate').style.display='none';
    // Show section chooser instead of directly loading admin
    document.getElementById('sectionChooser').style.display='block';
}
function adminLogout(){
    localStorage.removeItem('kokonkoop_admin_legacy_session');_adminToken='';
    document.getElementById('sectionChooser').style.display='none';
    document.getElementById('adminContent').style.display='none';
    document.getElementById('passGate').style.display='flex';
}
let _currentAdminSection='';
function enterSection(section){
    _currentAdminSection=section;
    document.getElementById('sectionChooser').style.display='none';
    const content=document.getElementById('adminContent');
    content.style.display='block';
    content.classList.remove('ac-hidden');
    content.classList.add('ac-revealed');
    // Show loading overlay
    const ov=document.getElementById('alOverlay');
    if(ov)ov.classList.remove('hidden');
    // Update header label
    const labels={basic:'Р‘Р°Р·РѕРІС‹Р№ СЃР°Р№С‚',vip:'VIP СЃР°Р№С‚',support:'РџРѕРґРґРµСЂР¶РєР°',forums:'Р¤РѕСЂСѓРјС‹'};
    document.getElementById('adminSectionLabel').textContent=labels[section]||'РђРґРјРёРЅ-РїР°РЅРµР»СЊ';
    // Show/hide stats grid (only for basic)
    document.getElementById('statsGrid').style.display=section==='basic'?'grid':'none';
    // Show correct tab set
    document.querySelectorAll('.section-tabs').forEach(el=>{
        el.style.display=el.dataset.section===section?'flex':'none';
    });
    // Hide all tab contents
    document.querySelectorAll('.tab-content').forEach(el=>el.classList.remove('active'));
    // Activate first tab of this section
    const sectionTabs=document.querySelector('.section-tabs[data-section="'+section+'"]');
    if(sectionTabs){
        const firstBtn=sectionTabs.querySelector('.tab-btn');
        if(firstBtn){
            sectionTabs.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
            firstBtn.classList.add('active');
            const tabId=firstBtn.dataset.tab;
            const tabEl=document.getElementById('tab-'+tabId);
            if(tabEl) tabEl.classList.add('active');
        }
    }
    initAdmin();
}
function backToChooser(){
    document.getElementById('adminContent').style.display='none';
    document.getElementById('sectionChooser').style.display='block';
}
function failAdminAccess(btn,err){
    btn.disabled=false; btn.innerHTML='<i class="fas fa-sign-in-alt" style="margin-right:6px"></i>Р’РѕР№С‚Рё';
    err.style.display='block';
    document.getElementById('passInput').style.borderColor='#e74c3c';
    setTimeout(()=>{err.style.display='none';document.getElementById('passInput').style.borderColor='';},2500);
}
async function checkPass(){
    const username=document.getElementById('passUsername').value.trim();
    const val=document.getElementById('passInput').value.trim();
    const err=document.getElementById('passError');
    const btn=document.querySelector('.pass-btn');
    // loginAdmin returns {admin, token}
    if(!username||!val){err.textContent='Р’РІРµРґРёС‚Рµ Р»РѕРіРёРЅ Рё РїР°СЂРѕР»СЊ';err.style.display='block';setTimeout(()=>{err.style.display='none';},2500);return;}
    btn.disabled=true; btn.innerHTML='<i class="fas fa-spinner fa-spin" style="margin-right:6px"></i>РџСЂРѕРІРµСЂСЏРµРј...';
    try{
        const result=await loginAdmin(username,val);
        if(result&&result.admin){
            // Save session with token for 4 hours
            localStorage.setItem('kokonkoop_admin_legacy_session',JSON.stringify({ts:Date.now(),user:result.admin,token:result.token||''}));
            _adminToken=result.token||'';
            grantAdminAccess(btn); return;
        }
        failAdminAccess(btn,err);
    }catch(e){
        console.error(e);
        failAdminAccess(btn,err);
    }
}
// Auto-restore admin session (1 hour inactivity window)
(function(){
    try{
        const sess=JSON.parse(localStorage.getItem('kokonkoop_admin_legacy_session')||'null');
        if(sess&&sess.ts&&(Date.now()-sess.ts)<3600000&&sess.token){
            _adminToken=sess.token;
            document.getElementById('passGate').style.display='none';
            // Show section chooser instead of auto-loading admin
            document.getElementById('sectionChooser').style.display='block';
        }else{
            localStorage.removeItem('kokonkoop_admin_legacy_session');
        }
    }catch(e){}
})();

// ---- INIT ----
let _initRetries=0;
async function initAdmin(){
    const overlay=document.getElementById('alOverlay');
    const content=document.getElementById('adminContent');
    try{
        const allData = await _api('/api/admin/data');
        adminCategories=allData.categories||[]; adminProducts=allData.products||[]; adminOrders=allData.orders||[];
        adminSuppliers=allData.suppliers||[]; adminMusicTracks=allData.music||[]; adminAdminsList=allData.admins||[];
        adminUsers=allData.users||[];
        _initRetries=0;
    }catch(e){
        console.error(e);
        // If unauthorized, session expired вЂ” show login gate
        if(e.message&&(e.message.includes('Unauthorized')||e.message.includes('401'))){
            // Retry once after a short delay (transient network issue)
            if(_initRetries<1){
                _initRetries++;
                await new Promise(r=>setTimeout(r,800));
                return initAdmin();
            }
            localStorage.removeItem('kokonkoop_admin_legacy_session');_adminToken='';
            document.getElementById('passGate').style.display='flex';
            if(overlay) overlay.classList.add('hidden');
            showAdminToast('РЎРµСЃСЃРёСЏ РёСЃС‚РµРєР»Р°. Р’РѕР№РґРёС‚Рµ СЃРЅРѕРІР°.','error');
            _initRetries=0;
            return;
        }
    }
    // Load reviews
    try{const r=await _api('/api/reviews');adminReviews=r||[];}catch(e){}
    // Load subcategories
    try{const sc=await _api('/api/subcategories');adminSubcategories=sc||[];}catch(e){}
    updateAdminStats();
    populateCategorySelects();
    populateSupplierSelects();
    populateSubcategoryParentSelect();
    renderProductsTable();
    renderCategoriesTable();
    renderSubcategoriesTable();
    renderOrdersTable();
    renderUsersTable();
    renderRequestsTable();
    renderReviewsTable();
    renderSuppliersTable();
    renderMusicTable();
    renderAdminsTable();
    updatePendingBadge();
    loadHeroVideoPreview();
    // Load new tabs data (subscriptions, VIP, support)
    try{await loadSubscriptions();await loadSubscriptionHistory();}catch(e){}
    try{await loadVipData();}catch(e){}
    try{await loadSupportTickets();}catch(e){}
    try{await loadTgAdminChatIds();}catch(e){}
    // Periodic polling for support badge updates (every 20s)
    setInterval(()=>{
        _api('/api/admin/support/tickets').then(tickets=>{
            if(Array.isArray(tickets)){adminSupportTickets=tickets;updateSupportBadge();}
        }).catch(()=>{});
    },20000);
    initTabs();
    if(overlay) overlay.classList.add('hidden');
    if(content){content.classList.remove('ac-hidden');content.classList.add('ac-revealed');}
}

function updateAdminStats(){
    document.getElementById('stProducts').textContent=adminProducts.length;
    document.getElementById('stCategories').textContent=adminCategories.length;
    document.getElementById('stOrders').textContent=adminOrders.length;
    document.getElementById('stUsers').textContent=adminUsers.length;
}

// ---- TABS ----
function initTabs(){
    document.querySelectorAll('.tab-btn').forEach(btn=>{
        btn.addEventListener('click',()=>{
            document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c=>c.classList.remove('active'));
            btn.classList.add('active');
            const tab=document.getElementById('tab-'+btn.dataset.tab);
            if(tab) tab.classList.add('active');
        });
    });
}

// ---- ALERT ----
function showAlert(msg,type='success'){
    const el=document.getElementById('adminAlert');
    if(el){
        el.className=`alert visible alert-${type}`;
        el.innerHTML=`<i class="fas fa-${type==='success'?'check-circle':'exclamation-circle'}"></i> ${msg}`;
        setTimeout(()=>el.classList.remove('visible'),3500);
    }
    showAdminToast(msg,type);
}
function showAdminToast(msg,type='success'){
    const el=document.getElementById('adminToast');
    if(!el)return;
    el.className=`admin-toast ${type}`;
    el.innerHTML=`<i class="fas fa-${type==='success'?'check-circle':'exclamation-circle'}"></i> ${msg}`;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t=setTimeout(()=>el.classList.remove('show'),3000);
}

// ---- BUTTON LOADING STATE ----
function btnLoading(btn,loading){
    if(!btn) return;
    if(loading){
        btn.disabled=true;
        btn._origHtml=btn.innerHTML;
        btn.innerHTML='<i class="fas fa-spinner fa-spin"></i> Р—Р°РіСЂСѓР·РєР°...';
    }else{
        btn.disabled=false;
        if(btn._origHtml) btn.innerHTML=btn._origHtml;
    }
}

// ---- CATEGORY SELECTS ----
function populateCategorySelects(){
    ['pCategory','editPCategory','filterProdCategory'].forEach(id=>{
        const sel=document.getElementById(id);
        if(!sel) return;
        sel.innerHTML=id==='filterProdCategory'?'<option value="">Р’СЃРµ РєР°С‚РµРіРѕСЂРёРё</option>':'<option value="">Р’С‹Р±РµСЂРёС‚Рµ РєР°С‚РµРіРѕСЂРёСЋ</option>';
        adminCategories.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;sel.appendChild(o);});
    });
}
function populateSupplierSelects(){
    ['pSupplier','editPSupplier','aggSupplier','filterOrderSupplier','filterProdSupplier'].forEach(id=>{
        const sel=document.getElementById(id);
        if(!sel) return;
        sel.innerHTML=(id==='aggSupplier'||id==='filterOrderSupplier'||id==='filterProdSupplier')?'<option value="">Р’СЃРµ РїРѕСЃС‚Р°РІС‰РёРєРё</option>':'<option value="">РќРµ СѓРєР°Р·Р°РЅ</option>';
        adminSuppliers.forEach(s=>{const o=document.createElement('option');o.value=s.id;o.textContent=s.name+(s.delivery_day?' ('+s.delivery_day+')':'');sel.appendChild(o);});
    });
}

function getCatName(id){
    const c=adminCategories.find(c=>String(c.id)===String(id));
    return c?c.name:'вЂ”';
}

function formatPrice(p){
    if(!p&&p!==0) return 'вЂ”';
    return Number(p).toLocaleString('ru-RU')+' в‚Ѕ';
}

// ---- PRODUCTS ----
async function addProductHandler(){
    const btn=event?.target?.closest?.('.btn')||document.querySelector('[onclick*="addProductHandler"]');
    const name=document.getElementById('pName').value.trim();
    if(!name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ С‚РѕРІР°СЂР°','error');return;}
    btnLoading(btn,true);
    try{
        const price=document.getElementById('pPrice').value.trim();
        const desc=document.getElementById('pDesc').value.trim();
        const category_id=document.getElementById('pCategory').value;
        const badge=document.getElementById('pBadge').value;
        let image_url='';
        const mainIdx=_createProductMainIdx||0;
        // Upload cover photo as main image_url
        if(_createProductFiles.length>0){
            const coverFile=_createProductFiles[Math.min(mainIdx,_createProductFiles.length-1)];
            const uploaded=await uploadProductImage(coverFile);
            if(uploaded) image_url=uploaded;
        }
        const supplier_id=document.getElementById('pSupplier').value||null;
        const is_available=document.getElementById('pAvailable').checked;
        const subcategory_id=document.getElementById('pSubcategory').value||null;
        const product_type=document.getElementById('pType')?.value||'piece';
        const box_size=(product_type==='box')?parseInt(document.getElementById('pBoxSize')?.value)||10:null;
        const requires_subscription=document.getElementById('pRequiresSub')?.checked||false;
        const is_adult=document.getElementById('pIsAdult')?.checked||false;
        const product={name,price:price?Number(price):null,description:desc,category_id:category_id||null,subcategory_id:subcategory_id?Number(subcategory_id):null,badge:badge||null,image_url:image_url||null,supplier_id,is_available,product_type,box_size,requires_subscription,is_adult};
        const result=await addProduct(product);
        if(result){
            // Upload all photos to gallery
            const actualMainIdx=Math.min(mainIdx,_createProductFiles.length-1);
            for(let i=0;i<Math.min(_createProductFiles.length,7);i++){
                const url=(i===actualMainIdx&&image_url)?image_url:await uploadProductImage(_createProductFiles[i]);
                if(url){
                    try{await _post('/api/admin/products/'+result.id+'/images',{url,is_main:i===actualMainIdx});}catch(e){console.error(e);}
                }
            }
            adminProducts.push(result);
            updateAdminStats();
            renderProductsTable();
            populateCategorySelects();
            ['pName','pPrice','pDesc'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            document.getElementById('pCategory').value='';
            document.getElementById('pBadge').value='';
            _createProductFiles=[];_createProductDataUrls=[];_createProductMainIdx=0;
            const pPreview=document.getElementById('pImagePreview');if(pPreview)pPreview.innerHTML='';
            showAlert('РўРѕРІР°СЂ РґРѕР±Р°РІР»РµРЅ!');
        }else{showAlert('РћС€РёР±РєР° РїСЂРё РґРѕР±Р°РІР»РµРЅРёРё','error');}
    }catch(e){showAlert('РћС€РёР±РєР° РїСЂРё РґРѕР±Р°РІР»РµРЅРёРё','error');}
    btnLoading(btn,false);
}

function getSupplierName(id){const s=adminSuppliers.find(x=>String(x.id)===String(id));return s?s.name:'вЂ”';}
function renderProductsTable(filtered){
    const tbody=document.getElementById('productsTableBody');
    if(!tbody) return;
    const list=filtered||adminProducts;
    if(!list.length){tbody.innerHTML='<tr><td colspan="10" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ С‚РѕРІР°СЂРѕРІ</td></tr>';return;}
    tbody.innerHTML=list.map(p=>{
        const avail=p.is_available!==false;
        const typeLabel=p.product_type==='box'?`<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;background:#EBF5FB;color:#2980b9;border-radius:6px;font-size:11px;font-weight:700">рџ“¦ РљРѕСЂРѕР±РєР°${p.box_size?' ('+p.box_size+' С€С‚.)':''}</span>`:'<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;background:#EAFAF1;color:#27ae60;border-radius:6px;font-size:11px;font-weight:700">рџ”ў РџРѕС€С‚СѓС‡РЅС‹Р№</span>';
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${p.id}</td>
            <td>${p.image_url?`<img src="${p.image_url}" style="width:52px;height:40px;object-fit:cover;border-radius:6px;">`:'<span style="color:#9CA3AF;font-size:12px">РќРµС‚ С„РѕС‚Рѕ</span>'}</td>
            <td><strong>${p.name}</strong>${p.description?`<br><span style="font-size:12px;color:#9CA3AF;">${p.description.length>40?p.description.slice(0,40)+'вЂ¦':p.description}</span>`:''}</td>
            <td style="white-space:nowrap"><strong>${formatPrice(p.price)}</strong></td>
            <td>${typeLabel}</td>
            <td>${getCatName(p.category_id)}</td>
            <td style="font-size:12px;color:#6B7280;">${getSupplierName(p.supplier_id)}</td>
            <td>${p.badge?`<span class="badge badge-${p.badge}">${p.badge.toUpperCase()}</span>`:'вЂ”'}</td>
            <td><label style="cursor:pointer;display:flex;align-items:center;justify-content:center;"><input type="checkbox" ${avail?'checked':''} onchange="toggleAvailability(${p.id},this.checked)" style="width:18px;height:18px;accent-color:var(--p);"></label></td>
            <td><div class="actions">
                <button class="btn btn-secondary btn-sm" onclick="openEditProduct(${p.id})"><i class="fas fa-edit"></i></button>
                <button class="btn btn-danger btn-sm" onclick="deleteProductHandler(${p.id})"><i class="fas fa-trash"></i></button>
            </div></td>
        </tr>`;
    }).join('');
}
async function toggleAvailability(id,val){
    const result=await updateProduct(id,{is_available:val});
    if(result){
        const idx=adminProducts.findIndex(p=>String(p.id)===String(id));
        if(idx>=0) adminProducts[idx].is_available=val;
        showAlert(val?'Р”РѕСЃС‚СѓРїРЅРѕ РґР»СЏ Р·Р°РєР°Р·Р°':'РЎРЅСЏС‚Рѕ СЃ РїСЂРѕРґР°Р¶Рё');
    }else showAlert('РћС€РёР±РєР°','error');
}

function filterProducts(){
    const q=(document.getElementById('searchProduct')?.value||'').toLowerCase();
    const catId=document.getElementById('filterProdCategory')?.value||'';
    const suppId=document.getElementById('filterProdSupplier')?.value||'';
    const avail=document.getElementById('filterProdAvail')?.value||'';
    const badge=document.getElementById('filterProdBadge')?.value||'';
    renderProductsTable(adminProducts.filter(p=>{
        const mq=!q||p.name.toLowerCase().includes(q)||(p.description||'').toLowerCase().includes(q)||getCatName(p.category_id).toLowerCase().includes(q)||getSupplierName(p.supplier_id).toLowerCase().includes(q);
        const mc=!catId||String(p.category_id)===catId;
        const ms=!suppId||String(p.supplier_id)===suppId;
        const ma=avail===''?true:(avail==='1'?(p.is_available!==false):(p.is_available===false));
        const mb=!badge?true:(badge==='__none__'?!p.badge:p.badge===badge);
        return mq&&mc&&ms&&ma&&mb;
    }));
}
function clearProductFilters(){
    document.getElementById('searchProduct').value='';
    ['filterProdCategory','filterProdSupplier','filterProdAvail','filterProdBadge'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
    filterProducts();
}

function openEditProduct(id){
    const p=adminProducts.find(x=>x.id===id);
    if(!p) return;
    document.getElementById('editPId').value=p.id;
    document.getElementById('editPName').value=p.name||'';
    document.getElementById('editPPrice').value=p.price||'';
    document.getElementById('editPDesc').value=p.description||'';
    document.getElementById('editPBadge').value=p.badge||'';
    document.getElementById('editPAvailable').checked=p.is_available!==false;
    const reqSubEl=document.getElementById('editPRequiresSub');if(reqSubEl)reqSubEl.checked=!!p.requires_subscription;
    const adultEl=document.getElementById('editPIsAdult');if(adultEl)adultEl.checked=!!p.is_adult;
    // Reset file inputs
    resetFileInput('editPGalleryFile','editPGalleryFileWrap');
    const catSel=document.getElementById('editPCategory');
    catSel.innerHTML='<option value="">РљР°С‚РµРіРѕСЂРёСЏ</option>';
    adminCategories.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;catSel.appendChild(o);});
    catSel.value=p.category_id||'';
    const suppSel=document.getElementById('editPSupplier');
    suppSel.innerHTML='<option value="">РќРµ СѓРєР°Р·Р°РЅ</option>';
    adminSuppliers.forEach(s=>{const o=document.createElement('option');o.value=s.id;o.textContent=s.name;suppSel.appendChild(o);});
    suppSel.value=p.supplier_id||'';
    populateSubcategorySelect('editPSubcategory',p.category_id||'');
    const scSel=document.getElementById('editPSubcategory');if(scSel)scSel.value=p.subcategory_id||'';
    const typeSel=document.getElementById('editPType');if(typeSel)typeSel.value=p.product_type||'piece';
    toggleBoxSize('editPBoxSizeGroup',p.product_type||'piece');
    const bsEl=document.getElementById('editPBoxSize');if(bsEl)bsEl.value=p.box_size||10;
    // Load gallery images
    loadProductGallery(p.id);
    document.getElementById('editProductModal').style.display='flex';
}

function resetFileInput(inputId,wrapId){
    const inp=document.getElementById(inputId);if(inp)inp.value='';
    const wrap=document.getElementById(wrapId);
    if(wrap){wrap.classList.remove('has-file');const n=wrap.querySelector('.file-upload-name');if(n)n.remove();}
}

async function loadProductGallery(productId){
    const container=document.getElementById('editPGallery');
    if(!container)return;
    container.innerHTML='<span style="color:#9CA3AF;font-size:12px">Р—Р°РіСЂСѓР·РєР°...</span>';
    try{
        const imgs=await _api('/api/admin/products/'+productId+'/images');
        renderGalleryThumbs(container,imgs,productId);
    }catch(e){container.innerHTML='<span style="color:#9CA3AF;font-size:12px">РќРµС‚ С„РѕС‚Рѕ</span>';}
}

function renderGalleryThumbs(container,imgs,productId){
    if(!imgs||!imgs.length){container.innerHTML='<span style="color:#9CA3AF;font-size:12px">РќРµС‚ С„РѕС‚Рѕ РІ РіР°Р»РµСЂРµРµ</span>';return;}
    container.innerHTML=imgs.map(img=>`<div style="position:relative;width:80px;height:60px;border-radius:8px;overflow:hidden;border:2px solid ${img.is_main?'var(--p)':'#E5E7EB'};flex-shrink:0">
        <img src="${img.url}" style="width:100%;height:100%;object-fit:cover">
        ${img.is_main?'<div style="position:absolute;top:2px;left:2px;background:var(--p);color:white;font-size:8px;padding:1px 4px;border-radius:4px;font-weight:700">Р“Р›РђР’РќРћР•</div>':''}
        <div style="position:absolute;bottom:0;left:0;right:0;display:flex;gap:0">
            ${!img.is_main?`<button onclick="setMainGalleryImage(${img.id},${productId})" style="flex:1;background:rgba(46,125,50,0.85);color:white;border:none;font-size:9px;padding:2px;cursor:pointer" title="РЎРґРµР»Р°С‚СЊ РіР»Р°РІРЅС‹Рј">в…</button>`:''}
            <button onclick="deleteGalleryImage(${img.id},${productId})" style="flex:1;background:rgba(220,38,38,0.85);color:white;border:none;font-size:9px;padding:2px;cursor:pointer" title="РЈРґР°Р»РёС‚СЊ">вњ•</button>
        </div>
    </div>`).join('');
}

async function uploadGalleryPhotos(input){
    const productId=document.getElementById('editPId').value;
    if(!productId){showAlert('РЎРЅР°С‡Р°Р»Р° СЃРѕС…СЂР°РЅРёС‚Рµ С‚РѕРІР°СЂ','error');return;}
    const files=input.files;
    if(!files||!files.length)return;
    for(let i=0;i<Math.min(files.length,7);i++){
        const url=await uploadProductImage(files[i]);
        if(url){
            try{await _post('/api/admin/products/'+productId+'/images',{url,is_main:false});}catch(e){console.error(e);}
        }
    }
    input.value='';
    loadProductGallery(productId);
    showAlert('Р¤РѕС‚Рѕ РґРѕР±Р°РІР»РµРЅС‹ РІ РіР°Р»РµСЂРµСЋ');
}

async function setMainGalleryImage(imgId,productId){
    try{
        await _post('/api/admin/product-images/'+imgId+'/set-main',{});
        loadProductGallery(productId);
        // Update local product data
        const imgs=await _api('/api/admin/products/'+productId+'/images');
        const main=imgs.find(i=>i.is_main);
        if(main){
            const idx=adminProducts.findIndex(p=>String(p.id)===String(productId));
            if(idx>=0)adminProducts[idx].image_url=main.url;
            renderProductsTable();
        }
        showAlert('Р“Р»Р°РІРЅРѕРµ С„РѕС‚Рѕ РѕР±РЅРѕРІР»РµРЅРѕ');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

async function deleteGalleryImage(imgId,productId){
    if(!confirm('РЈРґР°Р»РёС‚СЊ СЌС‚Рѕ С„РѕС‚Рѕ?'))return;
    try{
        await _del('/api/admin/product-images/'+imgId);
        loadProductGallery(productId);
        showAlert('Р¤РѕС‚Рѕ СѓРґР°Р»РµРЅРѕ');
    }catch(e){showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}

async function saveProductEdit(){
    const btn=event?.target?.closest?.('.btn')||document.querySelector('#editProductModal .btn-primary');
    btnLoading(btn,true);
    try{
        const id=document.getElementById('editPId').value;
        const scVal=document.getElementById('editPSubcategory')?.value||null;
        const updates={
            name:document.getElementById('editPName').value.trim(),
            price:document.getElementById('editPPrice').value||null,
            description:document.getElementById('editPDesc').value.trim(),
            category_id:document.getElementById('editPCategory').value||null,
            subcategory_id:scVal?Number(scVal):null,
            badge:document.getElementById('editPBadge').value||null,
            supplier_id:document.getElementById('editPSupplier').value||null,
            is_available:document.getElementById('editPAvailable').checked,
            requires_subscription:document.getElementById('editPRequiresSub')?.checked||false,
            is_adult:document.getElementById('editPIsAdult')?.checked||false,
            product_type:document.getElementById('editPType')?.value||'piece',
            box_size:(document.getElementById('editPType')?.value==='box')?parseInt(document.getElementById('editPBoxSize')?.value)||10:null
        };
        const result=await updateProduct(id,updates);
        if(result){
            const idx=adminProducts.findIndex(p=>String(p.id)===String(id));
            if(idx>=0) adminProducts[idx]={...adminProducts[idx],...updates};
            renderProductsTable();
            resetFileInput('editPGalleryFile','editPGalleryFileWrap');
            closeModal('editProductModal');
            showAlert('РўРѕРІР°СЂ РѕР±РЅРѕРІР»С‘РЅ!');
        }else{showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');}
    }catch(e){showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');}
    btnLoading(btn,false);
}

async function deleteProductHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ С‚РѕРІР°СЂ?')) return;
    const ok=await deleteProductById(id);
    if(ok){
        adminProducts=adminProducts.filter(p=>p.id!==id);
        updateAdminStats();
        renderProductsTable();
        showAlert('РўРѕРІР°СЂ СѓРґР°Р»С‘РЅ!');
    }else{showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}

// ---- CATEGORIES ----
async function addCategoryHandler(){
    const btn=event?.target?.closest?.('.btn')||document.querySelector('[onclick*="addCategoryHandler"]');
    const name=document.getElementById('cName').value.trim();
    const description=document.getElementById('cDesc').value.trim();
    if(!name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ РєР°С‚РµРіРѕСЂРёРё','error');return;}
    btnLoading(btn,true);
    try{
        const result=await addCategory({name,description});
        if(result){
            adminCategories.push(result);
            updateAdminStats();
            renderCategoriesTable();
            populateCategorySelects();
            populateSubcategoryParentSelect();
            document.getElementById('cName').value='';
            document.getElementById('cDesc').value='';
            showAlert('РљР°С‚РµРіРѕСЂРёСЏ РґРѕР±Р°РІР»РµРЅР°!');
        }else{showAlert('РћС€РёР±РєР° РїСЂРё РґРѕР±Р°РІР»РµРЅРёРё','error');}
    }catch(e){showAlert('РћС€РёР±РєР° РїСЂРё РґРѕР±Р°РІР»РµРЅРёРё','error');}
    btnLoading(btn,false);
}

function renderCategoriesTable(){
    const tbody=document.getElementById('categoriesTableBody');
    if(!tbody) return;
    const query = (document.getElementById('cSearch')?.value || '').toLowerCase();
    const filtered = adminCategories.filter(c => c.name.toLowerCase().includes(query) || (c.description||'').toLowerCase().includes(query));
    if(filtered.length===0){tbody.innerHTML='<tr><td colspan="5" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ РєР°С‚РµРіРѕСЂРёР№</td></tr>';return;}
    // Use requestAnimationFrame for smooth rendering
    requestAnimationFrame(()=>{
        tbody.innerHTML=filtered.map(c=>`
            <tr>
                <td style="color:#9CA3AF;font-size:12px">#${c.id}</td>
                <td><strong>${c.name}</strong></td>
                <td style="color:#6B7280;font-size:13px">${c.description||'вЂ”'}</td>
                <td style="color:#6B7280;font-size:13px">${adminProducts.filter(p=>String(p.category_id)===String(c.id)).length}</td>
                <td>
                    <button class="btn btn-xs btn-warning" onclick="openEditCategory(${c.id})"><i class="fas fa-edit"></i></button>
                    <button class="btn btn-xs btn-danger" onclick="deleteCategoryHandler(${c.id})"><i class="fas fa-trash"></i></button>
                </td>
            </tr>
        `).join('');
    });
}

function openEditCategory(id){
    const c=adminCategories.find(x=>x.id===id);
    if(!c) return;
    document.getElementById('editCId').value=c.id;
    document.getElementById('editCName').value=c.name||'';
    document.getElementById('editCDesc').value=c.description||'';
    document.getElementById('editCategoryModal').style.display='flex';
}

async function saveCategoryEdit(){
    const btn=event?.target?.closest?.('.btn')||document.querySelector('#editCategoryModal .btn-primary');
    btnLoading(btn,true);
    try{
        const id=document.getElementById('editCId').value;
        const updates={name:document.getElementById('editCName').value.trim(),description:document.getElementById('editCDesc').value.trim()};
        const result=await updateCategory(id,updates);
        if(result){
            const idx=adminCategories.findIndex(c=>String(c.id)===String(id));
            if(idx>=0) adminCategories[idx]={...adminCategories[idx],...updates};
            renderCategoriesTable();
            populateCategorySelects();
            closeModal('editCategoryModal');
            showAlert('РљР°С‚РµРіРѕСЂРёСЏ РѕР±РЅРѕРІР»РµРЅР°!');
        }else{showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');}
    }catch(e){showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');}
    btnLoading(btn,false);
}

async function deleteCategoryHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ РєР°С‚РµРіРѕСЂРёСЋ? РўРѕРІР°СЂС‹ РІ РЅРµР№ РѕСЃС‚Р°РЅСѓС‚СЃСЏ.')) return;
    const ok=await deleteCategoryById(id);
    if(ok){
        adminCategories=adminCategories.filter(c=>c.id!==id);
        updateAdminStats();
        renderCategoriesTable();
        populateCategorySelects();
        showAlert('РљР°С‚РµРіРѕСЂРёСЏ СѓРґР°Р»РµРЅР°!');
    }else{showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}

// Helper: populate subcategory dropdown based on category
function populateSubcategorySelect(selectId, categoryId){
    const sel=document.getElementById(selectId);
    if(!sel) return;
    sel.innerHTML='<option value="">Р‘РµР· РїРѕРґРєР°С‚РµРіРѕСЂРёРё</option>';
    if(!categoryId) return;
    adminSubcategories.filter(sc=>String(sc.category_id)===String(categoryId)).forEach(sc=>{
        const o=document.createElement('option');o.value=sc.id;o.textContent=sc.name;sel.appendChild(o);
    });
}

// ---- SUBCATEGORIES ----
function populateSubcategoryParentSelect(){
    const sel=document.getElementById('scParentCat');
    if(!sel) return;
    sel.innerHTML='<option value="">Р’С‹Р±РµСЂРёС‚Рµ РєР°С‚РµРіРѕСЂРёСЋ</option>';
    adminCategories.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;sel.appendChild(o);});
}
async function addSubcategoryHandler(){
    const category_id=document.getElementById('scParentCat').value;
    const name=document.getElementById('scName').value.trim();
    if(!category_id||!name){showAlert('Р’С‹Р±РµСЂРёС‚Рµ РєР°С‚РµРіРѕСЂРёСЋ Рё РІРІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ','error');return;}
    try{
        const result=await _post('/api/admin/subcategories',{category_id:Number(category_id),name});
        if(result&&result.id){
            adminSubcategories.push(result);
            renderSubcategoriesTable();
            // Refresh subcategory dropdowns in product forms
            const pCatVal=document.getElementById('pCategory')?.value||'';
            if(pCatVal) populateSubcategorySelect('pSubcategory',pCatVal);
            const eCatVal=document.getElementById('editPCategory')?.value||'';
            if(eCatVal) populateSubcategorySelect('editPSubcategory',eCatVal);
            document.getElementById('scParentCat').value='';
            document.getElementById('scName').value='';
            showAlert('РџРѕРґРєР°С‚РµРіРѕСЂРёСЏ РґРѕР±Р°РІР»РµРЅР°!');
        }else{showAlert('РћС€РёР±РєР° РґРѕР±Р°РІР»РµРЅРёСЏ РїРѕРґРєР°С‚РµРіРѕСЂРёРё','error');}
    }catch(e){showAlert('РћС€РёР±РєР° СЃРµС‚Рё','error');}
}
function renderSubcategoriesTable(){
    const tbody=document.getElementById('subcategoriesTableBody');
    if(!tbody) return;
    const query = (document.getElementById('scSearch')?.value || '').toLowerCase();
    const filtered = adminSubcategories.filter(sc => sc.name.toLowerCase().includes(query) || getCatName(sc.category_id).toLowerCase().includes(query));
    if(!filtered.length){tbody.innerHTML='<tr><td colspan="4" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ РїРѕРґРєР°С‚РµРіРѕСЂРёР№</td></tr>';return;}
    requestAnimationFrame(()=>{
        tbody.innerHTML=filtered.map(sc=>`
            <tr>
                <td style="color:#9CA3AF;font-size:12px">#${sc.id}</td>
                <td>${getCatName(sc.category_id)}</td>
                <td><strong>${sc.name}</strong></td>
                <td><button class="btn btn-danger btn-sm" onclick="deleteSubcategoryHandler(${sc.id})"><i class="fas fa-trash"></i></button></td>
            </tr>`).join('');
    });
}
function toggleSection(id, element) {
    const el = document.getElementById(id);
    const icon = element.querySelector('.fa-chevron-down');
    if (el.style.display === 'none') {
        el.style.display = 'block';
        icon.style.transform = 'rotate(180deg)';
    } else {
        el.style.display = 'none';
        icon.style.transform = 'rotate(0deg)';
    }
}
async function deleteSubcategoryHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ РїРѕРґРєР°С‚РµРіРѕСЂРёСЋ?')) return;
    try{
        await _del('/api/admin/subcategories/'+id);
        adminSubcategories=adminSubcategories.filter(s=>s.id!==id);
        renderSubcategoriesTable();
        showAlert('РџРѕРґРєР°С‚РµРіРѕСЂРёСЏ СѓРґР°Р»РµРЅР°!');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// ---- ORDERS ----
const STATUS_MAP={new:'РќРѕРІС‹Р№',processing:'Р’ РѕР±СЂР°Р±РѕС‚РєРµ',ready:'Р“РѕС‚РѕРІ Рє РІС‹РґР°С‡Рµ',done:'Р’С‹РїРѕР»РЅРµРЅ',cancelled:'РћС‚РјРµРЅС‘РЅ'};

function renderOrdersTable(filtered){
    const tbody=document.getElementById('ordersTableBody');
    if(!tbody) return;
    const list=filtered||adminOrders;
    if(list.length===0){tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ Р·Р°РєР°Р·РѕРІ</td></tr>';return;}
    tbody.innerHTML=list.map(o=>{
        const date=o.created_at?new Date(o.created_at).toLocaleDateString('ru-RU'):'вЂ”';
        let items='вЂ”';
        try{const arr=JSON.parse(o.items||'[]');items=arr.map(i=>`${i.name}Г—${i.qty||1}`).join(', ');}catch(e){}
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${o.id}</td>
            <td><strong>${o.full_name||'вЂ”'}</strong></td>
            <td>${o.phone||'вЂ”'}</td>
            <td style="max-width:200px;font-size:12px;line-height:1.4;word-break:break-word;white-space:normal">${o.address||'вЂ”'}</td>
            <td><strong>${formatPrice(o.total)}</strong></td>
            <td><span class="badge badge-status-${o.status||'new'}">${STATUS_MAP[o.status]||o.status||'РќРѕРІС‹Р№'}</span></td>
            <td>${date}</td>
            <td><div class="actions">
                <select class="btn btn-secondary btn-sm" onchange="changeOrderStatus(${o.id},this.value)" style="cursor:pointer">
                    ${Object.entries(STATUS_MAP).map(([k,v])=>`<option value="${k}"${o.status===k?' selected':''}>${v}</option>`).join('')}
                </select>
                <button class="btn btn-danger btn-sm" onclick="deleteOrderHandler(${o.id})"><i class="fas fa-trash"></i></button>
            </div></td>
        </tr>`;
    }).join('');
}

let lastFilteredOrders=null;
let lastFilteredUsers=null;

function getFilteredOrders(){
    const q=(document.getElementById('searchOrder')?.value||'').toLowerCase();
    const st=document.getElementById('filterOrderStatus')?.value||'';
    const suppId=document.getElementById('filterOrderSupplier')?.value||'';
    const fromVal=document.getElementById('filterOrderFrom')?.value||'';
    const toVal=document.getElementById('filterOrderTo')?.value||'';
    const from=fromVal?new Date(fromVal+'T00:00:00'):null;
    const to=toVal?new Date(toVal+'T23:59:59'):null;
    return adminOrders.filter(o=>{
        const mq=!q||(o.full_name||'').toLowerCase().includes(q)||(o.phone||'').toLowerCase().includes(q);
        const ms=!st||o.status===st;
        let md=true;
        if(from||to){const d=new Date(o.created_at);if(from&&d<from)md=false;if(to&&d>to)md=false;}
        let msupp=true;
        if(suppId){
            try{
                const items=JSON.parse(o.items||'[]');
                msupp=items.some(i=>{const prod=adminProducts.find(p=>p.name===i.name);return prod&&String(prod.supplier_id)===String(suppId);});
            }catch(e){msupp=false;}
        }
        return mq&&ms&&md&&msupp;
    });
}

function filterOrders(){
    lastFilteredOrders=getFilteredOrders();
    renderOrdersTable(lastFilteredOrders);
}

function clearOrderFilters(){
    const ids=['searchOrder','filterOrderFrom','filterOrderTo'];
    ids.forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
    const sel1=document.getElementById('filterOrderStatus');if(sel1)sel1.value='';
    const sel2=document.getElementById('filterOrderSupplier');if(sel2)sel2.value='';
    filterOrders();
}

function filterUsers(){
    const q=document.getElementById('searchUser')?.value.toLowerCase()||'';
    lastFilteredUsers=adminUsers.filter(u=>(u.full_name||'').toLowerCase().includes(q)||(u.phone||'').toLowerCase().includes(q));
    renderUsersTable(lastFilteredUsers);
}

async function changeOrderStatus(id,status){
    const result=await updateOrderStatus(id,status);
    if(result){
        const idx=adminOrders.findIndex(o=>o.id===id);
        if(idx>=0) adminOrders[idx].status=status;
        // Seamless badge update in current table
        const tbody=document.getElementById('ordersTableBody');
        if(tbody){
            const rows=tbody.querySelectorAll('tr');
            rows.forEach(row=>{
                const idCell=row.querySelector('td');
                if(idCell&&idCell.textContent.trim()==='#'+id){
                    const badgeTd=row.querySelectorAll('td')[5];
                    if(badgeTd) badgeTd.innerHTML=`<span class="badge badge-status-${status}">${STATUS_MAP[status]||status}</span>`;
                }
            });
        }
        showAlert('РЎС‚Р°С‚СѓСЃ Р·Р°РєР°Р·Р° РѕР±РЅРѕРІР»С‘РЅ! Email-СѓРІРµРґРѕРјР»РµРЅРёРµ РѕС‚РїСЂР°РІР»РµРЅРѕ.');
    }else{showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');
    }
}

async function deleteOrderHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ Р·Р°РєР°Р·?')) return;
    const ok=await deleteOrderById(id);
    if(ok){
        adminOrders=adminOrders.filter(o=>o.id!==id);
        updateAdminStats();
        renderOrdersTable();
        showAlert('Р—Р°РєР°Р· СѓРґР°Р»С‘РЅ!');
    }else{showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}

// ---- USERS ----
function renderUsersTable(filtered){
    const tbody=document.getElementById('usersTableBody');
    if(!tbody) return;
    const list=filtered||adminUsers;
    if(!list.length){tbody.innerHTML='<tr><td colspan="9" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№</td></tr>';return;}
    tbody.innerHTML=list.map(u=>{
        const date=u.created_at?new Date(u.created_at).toLocaleDateString('ru-RU'):'вЂ”';
        const tgLink=u.telegram_username?`<a href="https://t.me/${u.telegram_username.replace('@','')}" target="_blank" style="color:var(--p);">${u.telegram_username}</a>`:'вЂ”';
        const blocked=u.is_blocked===true;
        const approved=u.is_approved===true;
        let statusBadge='';
        if(blocked) statusBadge='<span class="badge" style="background:#FDEDEC;color:#e74c3c;">Р—Р°Р±Р»РѕРєРёСЂРѕРІР°РЅ</span>';
        else if(approved) statusBadge='<span class="badge badge-status-done">РћРґРѕР±СЂРµРЅ</span>';
        else statusBadge='<span class="badge" style="background:#FEF9E7;color:#d4ac0d;">РћР¶РёРґР°РЅРёРµ</span>';
        let actions='<div class="actions">';
        if(!approved&&!blocked) actions+=`<button class="btn btn-primary btn-sm" onclick="approveUserHandler(${u.id})" title="РћРґРѕР±СЂРёС‚СЊ"><i class="fas fa-check"></i></button>`;
        if(!blocked) actions+=`<button class="btn btn-sm" style="background:#f59e0b;color:white;" onclick="blockUserHandler(${u.id})" title="Р—Р°Р±Р»РѕРєРёСЂРѕРІР°С‚СЊ"><i class="fas fa-ban"></i></button>`;
        else actions+=`<button class="btn btn-sm" style="background:#10b981;color:white;" onclick="unblockUserHandler(${u.id})" title="Р Р°Р·Р±Р»РѕРєРёСЂРѕРІР°С‚СЊ"><i class="fas fa-unlock"></i></button>`;
        actions+=`<button class="btn btn-danger btn-sm" onclick="deleteUserHandler(${u.id})" title="РЈРґР°Р»РёС‚СЊ"><i class="fas fa-trash"></i></button>`;
        actions+='</div>';
        return `<tr${blocked?' style="opacity:.6"':''}>
            <td style="color:#9CA3AF;font-size:12px">#${u.id}</td>
            <td><strong>${u.full_name||'вЂ”'}</strong></td>
            <td>${u.phone||'вЂ”'}</td>
            <td>${u.email||'вЂ”'}</td>
            <td>${tgLink}</td>
            <td style="font-size:12px;max-width:160px;overflow:hidden;text-overflow:ellipsis;">${u.address||'вЂ”'}</td>
            <td>${statusBadge}</td>
            <td>${date}</td>
            <td>${actions}</td>
        </tr>`;
    }).join('');
}

// ---- REFRESH ORDERS ----
async function refreshOrders(){
    const btn=event?.target?.closest?.('.btn');
    if(btn){btnLoading(btn,true);}
    try{
        const orders=await fetchOrders();
        if(Array.isArray(orders)){adminOrders=orders;renderOrdersTable();updateAdminStats();showAlert('Р—Р°РєР°Р·С‹ РѕР±РЅРѕРІР»РµРЅС‹!');}
    }catch(e){showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');}
    if(btn){btnLoading(btn,false);}
}

// ---- REQUESTS (pending users) ----
async function refreshRequests(){
    const btn=event?.target?.closest?.('.btn');
    if(btn){btnLoading(btn,true);}
    try{
        const users=await _api('/api/admin/users');
        if(Array.isArray(users)){adminUsers=users;renderRequestsTable();renderUsersTable();updatePendingBadge();updateAdminStats();showAlert('Р—Р°СЏРІРєРё РѕР±РЅРѕРІР»РµРЅС‹!');}
    }catch(e){showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');}
    if(btn){btnLoading(btn,false);}
}
function renderRequestsTable(){
    const tbody=document.getElementById('requestsTableBody');
    const emptyEl=document.getElementById('requestsEmpty');
    const wrapEl=document.getElementById('requestsTableWrap');
    if(!tbody) return;
    const pending=adminUsers.filter(u=>!u.is_approved&&!u.is_blocked);
    if(!pending.length){
        if(emptyEl) emptyEl.style.display='block';
        if(wrapEl) wrapEl.style.display='none';
        return;
    }
    if(emptyEl) emptyEl.style.display='none';
    if(wrapEl) wrapEl.style.display='block';
    tbody.innerHTML=pending.map(u=>{
        const date=u.created_at?new Date(u.created_at).toLocaleDateString('ru-RU'):'вЂ”';
        const tgLink=u.telegram_username?`<a href="https://t.me/${u.telegram_username.replace('@','')}" target="_blank" style="color:var(--p);">${u.telegram_username}</a>`:'вЂ”';
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${u.id}</td>
            <td><strong>${u.full_name||'вЂ”'}</strong></td>
            <td>${u.phone||'вЂ”'}</td>
            <td>${u.email||'вЂ”'}</td>
            <td>${tgLink}</td>
            <td style="font-size:12px;">${u.address||'вЂ”'}</td>
            <td>${date}</td>
            <td><div class="actions">
                <button class="btn btn-primary btn-sm" onclick="approveUserHandler(${u.id})"><i class="fas fa-check"></i> РћРґРѕР±СЂРёС‚СЊ</button>
                <button class="btn btn-danger btn-sm" onclick="deleteUserHandler(${u.id})"><i class="fas fa-trash"></i> РћС‚РєР»РѕРЅРёС‚СЊ</button>
            </div></td>
        </tr>`;
    }).join('');
}

function updatePendingBadge(){
    const pending=adminUsers.filter(u=>!u.is_approved&&!u.is_blocked);
    const badge=document.getElementById('pendingBadge');
    if(!badge) return;
    if(pending.length>0){
        badge.style.display='inline-flex';
        badge.textContent=pending.length>99?'99+':pending.length;
    }else{
        badge.style.display='none';
    }
}

async function approveUserHandler(id){
    try{
        await _patch(`/api/admin/users/${id}/approve`,{});
        const idx=adminUsers.findIndex(u=>u.id===id);
        if(idx>=0){adminUsers[idx].is_approved=true;adminUsers[idx].is_blocked=false;}
        renderUsersTable();
        renderRequestsTable();
        updatePendingBadge();
        showAlert('РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ РѕРґРѕР±СЂРµРЅ! Email-СѓРІРµРґРѕРјР»РµРЅРёРµ РѕС‚РїСЂР°РІР»РµРЅРѕ.');
    }catch(e){showAlert('РћС€РёР±РєР° РѕРґРѕР±СЂРµРЅРёСЏ','error');}
}

async function blockUserHandler(id){
    if(!confirm('Р—Р°Р±Р»РѕРєРёСЂРѕРІР°С‚СЊ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ? Р•РјСѓ Р±СѓРґРµС‚ РѕС‚РїСЂР°РІР»РµРЅРѕ СѓРІРµРґРѕРјР»РµРЅРёРµ РЅР° email.')) return;
    try{
        await _patch(`/api/admin/users/${id}/block`,{});
        const idx=adminUsers.findIndex(u=>u.id===id);
        if(idx>=0){adminUsers[idx].is_blocked=true;adminUsers[idx].is_approved=false;}
        renderUsersTable();
        renderRequestsTable();
        updatePendingBadge();
        showAlert('РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ Р·Р°Р±Р»РѕРєРёСЂРѕРІР°РЅ.');
    }catch(e){showAlert('РћС€РёР±РєР° Р±Р»РѕРєРёСЂРѕРІРєРё','error');}
}

async function unblockUserHandler(id){
    try{
        await _patch(`/api/admin/users/${id}/unblock`,{});
        const idx=adminUsers.findIndex(u=>u.id===id);
        if(idx>=0) adminUsers[idx].is_blocked=false;
        renderUsersTable();
        showAlert('РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ СЂР°Р·Р±Р»РѕРєРёСЂРѕРІР°РЅ.');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

async function deleteUserHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ?')) return;
    try{
        await _del(`/api/admin/users/${id}`);
        adminUsers=adminUsers.filter(u=>u.id!==id);
        updateAdminStats();
        renderUsersTable();
        renderRequestsTable();
        updatePendingBadge();
        showAlert('РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ СѓРґР°Р»С‘РЅ!');
    }catch(e){showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}

// ---- REVIEWS MODERATION ----
function renderReviewsTable(){
    const tbody=document.getElementById('reviewsTableBody');
    if(!tbody) return;
    if(!adminReviews.length){tbody.innerHTML='<tr><td colspan="6" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ РѕС‚Р·С‹РІРѕРІ</td></tr>';return;}
    tbody.innerHTML=adminReviews.map(r=>{
        const date=r.created_at?new Date(r.created_at).toLocaleDateString('ru-RU'):'вЂ”';
        const stars='в…'.repeat(r.rating||0)+'в†'.repeat(5-(r.rating||0));
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${r.id}</td>
            <td><strong>${r.user_name||'РђРЅРѕРЅРёРј'}</strong></td>
            <td style="color:#f59e0b;font-size:14px;letter-spacing:1px;">${stars}</td>
            <td style="max-width:300px;font-size:13px;">${r.text||''}</td>
            <td>${date}</td>
            <td><button class="btn btn-danger btn-sm" onclick="deleteReviewHandler(${r.id})"><i class="fas fa-trash"></i> РЈРґР°Р»РёС‚СЊ</button></td>
        </tr>`;
    }).join('');
}

async function deleteReviewHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ РѕС‚Р·С‹РІ?')) return;
    try{
        await _del(`/api/admin/reviews/${id}`);
        adminReviews=adminReviews.filter(r=>r.id!==id);
        renderReviewsTable();
        showAlert('РћС‚Р·С‹РІ СѓРґР°Р»С‘РЅ!');
    }catch(e){showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}

// ---- HERO VIDEO ----
function loadHeroVideoPreview(){
    const preview=document.getElementById('heroVideoPreview');
    fetch('/api/settings').then(r=>r.json()).then(data=>{
        const url=data.hero_video_url||'';
        window._currentHeroVideoUrl=url;
        if(preview&&url){
            preview.innerHTML=`<video src="${url}" width="320" height="180" controls style="border-radius:8px;"></video>`;
        } else if(preview){
            preview.innerHTML='<p style="color:#9CA3AF;font-size:13px;">Р’РёРґРµРѕ РЅРµ Р·Р°РіСЂСѓР¶РµРЅРѕ</p>';
        }
    }).catch(()=>{
        if(preview) preview.innerHTML='<p style="color:#9CA3AF;font-size:13px;">Р’РёРґРµРѕ РЅРµ Р·Р°РіСЂСѓР¶РµРЅРѕ</p>';
    });
}

async function saveHeroVideo(){
    const btn=event?.target?.closest?.('.btn')||document.querySelector('[onclick*="saveHeroVideo"]');
    const fileInput=document.getElementById('heroVideoFile');
    const file=fileInput?.files?.[0];
    if(!file){showAlert('Р’С‹Р±РµСЂРёС‚Рµ РІРёРґРµРѕС„Р°Р№Р»','error');return;}
    btnLoading(btn,true);
    try{
        const fd=new FormData();fd.append('file',file);fd.append('prefix','hero');
        const oldUrl=window._currentHeroVideoUrl||'';
        if(oldUrl) fd.append('old_url',oldUrl);
        const data=await _api('/api/admin/upload',{method:'POST',body:fd});
        if(!data.url){showAlert('РћС€РёР±РєР° Р·Р°РіСЂСѓР·РєРё','error');btnLoading(btn,false);return;}
        await _patch('/api/admin/settings',{hero_video_url:data.url});
        loadHeroVideoPreview();
        showAlert('Hero-РІРёРґРµРѕ РѕР±РЅРѕРІР»РµРЅРѕ!');
    }catch(e){showAlert('РћС€РёР±РєР° Р·Р°РіСЂСѓР·РєРё: '+(e.message||''),'error');}
    btnLoading(btn,false);
}

// ---- SUPPLIERS ----
async function addSupplierHandler(){
    const btn=event?.target?.closest?.('.btn')||document.querySelector('[onclick*="addSupplierHandler"]');
    const name=document.getElementById('sName').value.trim();
    if(!name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ РїРѕСЃС‚Р°РІС‰РёРєР°','error');return;}
    btnLoading(btn,true);
    try{
        const delivery_day=document.getElementById('sDay').value.trim();
        const delivery_note=document.getElementById('sNote').value.trim();
        const assembly_date=document.getElementById('sAssembly')?.value.trim()||'';
        const contact_phone=document.getElementById('sPhone')?.value.trim()||'';
        const contact_telegram=document.getElementById('sTelegram')?.value.trim()||'';
        const result=await addSupplier({name,delivery_day,delivery_note,assembly_date,contact_phone,contact_telegram});
        if(result){
            adminSuppliers.push(result);
            renderSuppliersTable();
            populateSupplierSelects();
            ['sName','sDay','sNote','sAssembly','sPhone','sTelegram'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            showAlert('РџРѕСЃС‚Р°РІС‰РёРє РґРѕР±Р°РІР»РµРЅ!');
        }else{showAlert('РћС€РёР±РєР°','error');}
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
    btnLoading(btn,false);
}
function filterSuppliersTable(){
    const q=(document.getElementById('supplierSearch')?.value||'').toLowerCase().trim();
    const tbody=document.getElementById('suppliersTableBody');
    if(!tbody) return;
    const list=q?adminSuppliers.filter(s=>{
        const haystack=[s.name,s.delivery_day,s.delivery_note,s.contact_phone,s.contact_telegram].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(q);
    }):adminSuppliers;
    if(!list.length){tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#9CA3AF;padding:30px">'+(q?'РќРёС‡РµРіРѕ РЅРµ РЅР°Р№РґРµРЅРѕ':'РќРµС‚ РїРѕСЃС‚Р°РІС‰РёРєРѕРІ')+'</td></tr>';return;}
    tbody.innerHTML=list.map(s=>{
        const cnt=adminProducts.filter(p=>String(p.supplier_id)===String(s.id)).length;
        const contacts=[];
        if(s.contact_phone) contacts.push(`<div style="font-size:11px;">рџ“± ${s.contact_phone}</div>`);
        if(s.contact_telegram) contacts.push(`<div style="font-size:11px;">рџ’¬ ${s.contact_telegram}</div>`);
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${s.id}</td>
            <td><strong>${s.name}</strong></td>
            <td>${s.delivery_day||'вЂ”'}</td>
            <td style="font-size:12px;color:#1565C0;font-weight:600;">${s.assembly_date||'вЂ”'}</td>
            <td style="font-size:12px;color:#6B7280;">${s.delivery_note||'вЂ”'}</td>
            <td style="font-size:12px;">${contacts.length?contacts.join(''):'вЂ”'}</td>
            <td><strong style="color:var(--p)">${cnt}</strong></td>
            <td><div class="actions">
                <button class="btn btn-secondary btn-sm" onclick="openEditSupplier(${s.id})"><i class="fas fa-edit"></i></button>
                <button class="btn btn-danger btn-sm" onclick="deleteSupplierHandler(${s.id})"><i class="fas fa-trash"></i></button>
            </div></td>
        </tr>`;
    }).join('');
}
function renderSuppliersTable(){
    const tbody=document.getElementById('suppliersTableBody');
    if(!tbody) return;
    if(!adminSuppliers.length){tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ РїРѕСЃС‚Р°РІС‰РёРєРѕРІ</td></tr>';return;}
    tbody.innerHTML=adminSuppliers.map(s=>{
        const cnt=adminProducts.filter(p=>String(p.supplier_id)===String(s.id)).length;
        const contacts=[];
        if(s.contact_phone) contacts.push(`<div style="font-size:11px;">рџ“± ${s.contact_phone}</div>`);
        if(s.contact_telegram) contacts.push(`<div style="font-size:11px;">рџ’¬ ${s.contact_telegram}</div>`);
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${s.id}</td>
            <td><strong>${s.name}</strong></td>
            <td>${s.delivery_day||'вЂ”'}</td>
            <td style="font-size:12px;color:#1565C0;font-weight:600;">${s.assembly_date||'вЂ”'}</td>
            <td style="font-size:12px;color:#6B7280;">${s.delivery_note||'вЂ”'}</td>
            <td style="font-size:12px;">${contacts.length?contacts.join(''):'вЂ”'}</td>
            <td><strong style="color:var(--p)">${cnt}</strong></td>
            <td><div class="actions">
                <button class="btn btn-secondary btn-sm" onclick="openEditSupplier(${s.id})"><i class="fas fa-edit"></i></button>
                <button class="btn btn-danger btn-sm" onclick="deleteSupplierHandler(${s.id})"><i class="fas fa-trash"></i></button>
            </div></td>
        </tr>`;
    }).join('');
}
function openEditSupplier(id){
    const s=adminSuppliers.find(x=>x.id===id);if(!s) return;
    document.getElementById('editSId').value=s.id;
    document.getElementById('editSName').value=s.name||'';
    document.getElementById('editSDay').value=s.delivery_day||'';
    document.getElementById('editSNote').value=s.delivery_note||'';
    const ea=document.getElementById('editSAssembly');if(ea)ea.value=s.assembly_date||'';
    const ep=document.getElementById('editSPhone');if(ep)ep.value=s.contact_phone||'';
    const et=document.getElementById('editSTelegram');if(et)et.value=s.contact_telegram||'';
    document.getElementById('editSupplierModal').style.display='flex';
}
async function saveSupplierEdit(){
    const btn=event?.target?.closest?.('.btn')||document.querySelector('#editSupplierModal .btn-primary');
    btnLoading(btn,true);
    try{
        const id=document.getElementById('editSId').value;
        const updates={name:document.getElementById('editSName').value.trim(),delivery_day:document.getElementById('editSDay').value.trim(),delivery_note:document.getElementById('editSNote').value.trim(),assembly_date:(document.getElementById('editSAssembly')?.value||'').trim(),contact_phone:(document.getElementById('editSPhone')?.value||'').trim(),contact_telegram:(document.getElementById('editSTelegram')?.value||'').trim()};
        const result=await updateSupplier(id,updates);
        if(result){
            const idx=adminSuppliers.findIndex(s=>String(s.id)===String(id));
            if(idx>=0) adminSuppliers[idx]={...adminSuppliers[idx],...updates};
            renderSuppliersTable();populateSupplierSelects();closeModal('editSupplierModal');showAlert('РџРѕСЃС‚Р°РІС‰РёРє РѕР±РЅРѕРІР»С‘РЅ!');
        }else{showAlert('РћС€РёР±РєР°','error');}
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
    btnLoading(btn,false);
}
async function deleteSupplierHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ РїРѕСЃС‚Р°РІС‰РёРєР°?')) return;
    const ok=await deleteSupplierById(id);
    if(ok){adminSuppliers=adminSuppliers.filter(s=>s.id!==id);renderSuppliersTable();populateSupplierSelects();showAlert('РЈРґР°Р»С‘РЅ!');}
    else{showAlert('РћС€РёР±РєР°','error');}
}

// ---- MUSIC ----
async function addMusicHandler(){
    const title=document.getElementById('mTitle').value.trim();
    const artist=document.getElementById('mArtist').value.trim();
    const fileInput=document.getElementById('mFile');
    const file=fileInput?.files?.[0];
    const sort_order=parseInt(document.getElementById('mOrder').value)||0;
    if(!title){showAlert('Р—Р°РїРѕР»РЅРёС‚Рµ РЅР°Р·РІР°РЅРёРµ С‚СЂРµРєР°','error');return;}
    if(!file){showAlert('Р—Р°РіСЂСѓР·РёС‚Рµ Р°СѓРґРёРѕС„Р°Р№Р»','error');return;}
    const btn=document.getElementById('addMusicBtn');
    btn.disabled=true;btn.innerHTML='<i class="fas fa-spinner fa-spin"></i> Р—Р°РіСЂСѓР·РєР°...';
    try{
        const uploaded=await uploadMusicFile(file);
        if(!uploaded){showAlert('РћС€РёР±РєР° Р·Р°РіСЂСѓР·РєРё С„Р°Р№Р»Р°','error');return;}
        const result=await addMusic({title,artist,url:uploaded,sort_order});
        if(result){
            adminMusicTracks.push(result);
            renderMusicTable();
            ['mTitle','mArtist'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            if(fileInput) fileInput.value='';
            document.getElementById('mOrder').value='0';
            const wrap=document.getElementById('mFileWrap');if(wrap)wrap.classList.remove('has-file');
            const fn=wrap?.querySelector('.file-upload-name');if(fn)fn.remove();
            showAlert('РўСЂРµРє РґРѕР±Р°РІР»РµРЅ!');
        }else{showAlert('РћС€РёР±РєР° РґРѕР±Р°РІР»РµРЅРёСЏ','error');}
    }catch(e){console.error(e);showAlert('РћС€РёР±РєР°','error');}
    finally{btn.disabled=false;btn.innerHTML='<i class="fas fa-plus"></i> Р”РѕР±Р°РІРёС‚СЊ С‚СЂРµРє';}
}
function renderMusicTable(){
    const tbody=document.getElementById('musicTableBody');
    if(!tbody) return;
    if(!adminMusicTracks.length){tbody.innerHTML='<tr><td colspan="5" style="text-align:center;color:#9CA3AF;padding:30px">РџР»РµР№Р»РёСЃС‚ РїСѓСЃС‚ вЂ” РґРѕР±Р°РІСЊС‚Рµ С‚СЂРµРєРё</td></tr>';return;}
    tbody.innerHTML=adminMusicTracks.map((t,i)=>`
        <tr>
            <td style="color:#9CA3AF;font-size:12px">${i+1}</td>
            <td><strong>${t.title}</strong></td>
            <td>${t.artist||'вЂ”'}</td>
            <td>${t.sort_order||0}</td>
            <td><button class="btn btn-danger btn-sm" onclick="deleteMusicHandler(${t.id})"><i class="fas fa-trash"></i></button></td>
        </tr>`).join('');
}
async function deleteMusicHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ С‚СЂРµРє?')) return;
    const ok=await deleteMusicById(id);
    if(ok){adminMusicTracks=adminMusicTracks.filter(t=>t.id!==id);renderMusicTable();showAlert('РўСЂРµРє СѓРґР°Р»С‘РЅ!');}
    else{showAlert('РћС€РёР±РєР°','error');}
}

// ---- ADMINS ----
async function addAdminHandler(){
    const username=document.getElementById('aUsername').value.trim();
    const password=document.getElementById('aPassword').value.trim();
    const display_name=document.getElementById('aDisplayName').value.trim();
    if(!username||!password){showAlert('Р—Р°РїРѕР»РЅРёС‚Рµ Р»РѕРіРёРЅ Рё РїР°СЂРѕР»СЊ','error');return;}
    if(password.length<6){showAlert('РџР°СЂРѕР»СЊ РјРёРЅРёРјСѓРј 6 СЃРёРјРІРѕР»РѕРІ','error');return;}
    const result=await addAdmin({username,password,display_name});
    if(result){
        adminAdminsList.push(result);renderAdminsTable();
        ['aUsername','aPassword','aDisplayName'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
        showAlert('РђРґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂ РґРѕР±Р°РІР»РµРЅ!');
    }else{showAlert('РћС€РёР±РєР° вЂ” Р»РѕРіРёРЅ СѓР¶Рµ Р·Р°РЅСЏС‚','error');}
}
function renderAdminsTable(){
    const tbody=document.getElementById('adminsTableBody');
    if(!tbody) return;
    if(!adminAdminsList.length){tbody.innerHTML='<tr><td colspan="5" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ РґРѕРїРѕР»РЅРёС‚РµР»СЊРЅС‹С… Р°РґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂРѕРІ</td></tr>';return;}
    tbody.innerHTML=adminAdminsList.map(a=>`
        <tr>
            <td style="color:#9CA3AF;font-size:12px">#${a.id}</td>
            <td><strong>${a.username}</strong></td>
            <td>${a.display_name||'вЂ”'}</td>
            <td>${a.created_at?new Date(a.created_at).toLocaleDateString('ru-RU'):'вЂ”'}</td>
            <td><button class="btn btn-danger btn-sm" onclick="deleteAdminHandler(${a.id})"><i class="fas fa-trash"></i></button></td>
        </tr>`).join('');
}
async function deleteAdminHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ Р°РґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂР°?')) return;
    const ok=await deleteAdminById(id);
    if(ok){adminAdminsList=adminAdminsList.filter(a=>a.id!==id);renderAdminsTable();showAlert('РЈРґР°Р»С‘РЅ!');}
    else{showAlert('РћС€РёР±РєР°','error');}
}

// ---- AGGREGATE ORDERS ----
function toggleAggregateView(){
    const p=document.getElementById('aggregatePanel');
    p.style.display=p.style.display==='none'?'block':'none';
}
function buildAggregate(){
    const fromVal=document.getElementById('aggFrom').value;
    const toVal=document.getElementById('aggTo').value;
    const suppId=document.getElementById('aggSupplier').value;
    const from=fromVal?new Date(fromVal):null;
    const to=toVal?new Date(toVal):null;
    const filtered=adminOrders.filter(o=>{
        const d=new Date(o.created_at);
        if(from&&d<from) return false;
        if(to&&d>to) return false;
        return true;
    });
    const totals={};
    filtered.forEach(o=>{
        let items=[];
        try{items=JSON.parse(o.items||'[]');}catch(e){}
        items.forEach(item=>{
            const prod=adminProducts.find(p=>p.name===item.name);
            const pSuppId=prod?.supplier_id;
            if(suppId&&String(pSuppId)!==String(suppId)) return;
            const key=item.name;
            if(!totals[key]) totals[key]={name:item.name,qty:0,total:0,supplier:getSupplierName(pSuppId)};
            totals[key].qty+=(item.qty||1);
            totals[key].total+=(Number(item.price)||0)*(item.qty||1);
        });
    });
    const rows=Object.values(totals).sort((a,b)=>b.qty-a.qty);
    const el=document.getElementById('aggregateResult');
    if(!rows.length){el.innerHTML='<p style="color:#9CA3AF;text-align:center;padding:16px">РќРµС‚ РґР°РЅРЅС‹С… Р·Р° РІС‹Р±СЂР°РЅРЅС‹Р№ РїРµСЂРёРѕРґ</p>';return;}
    const grandTotal=rows.reduce((s,r)=>s+r.total,0);
    el.innerHTML=`<div class="table-wrap"><table>
        <thead><tr><th>РўРѕРІР°СЂ</th><th>РџРѕСЃС‚Р°РІС‰РёРє</th><th>РљРѕР»-РІРѕ</th><th>РЎСѓРјРјР°</th></tr></thead>
        <tbody>${rows.map(r=>`<tr>
            <td><strong>${r.name}</strong></td>
            <td style="font-size:12px;color:#6B7280;">${r.supplier}</td>
            <td><span style="font-weight:700;color:var(--p)">${r.qty} С€С‚.</span></td>
            <td><strong>${formatPrice(r.total)}</strong></td>
        </tr>`).join('')}
        <tr style="background:#f0fdf4;"><td colspan="2"><strong>РС‚РѕРіРѕ</strong></td><td><strong>${rows.reduce((s,r)=>s+r.qty,0)} С€С‚.</strong></td><td><strong>${formatPrice(grandTotal)}</strong></td></tr>
        </tbody></table></div>`;
}

// ---- PDF EXPORT (Cyrillic, branded) ----
let _robotoFontBase64=null;
let _robotoBoldBase64=null;
async function loadCyrillicFont(){
    if(_robotoFontBase64) return _robotoFontBase64;
    try{
        const resp=await fetch('https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.7/fonts/Roboto/Roboto-Regular.ttf');
        if(!resp.ok) throw new Error('Font fetch failed');
        const buf=await resp.arrayBuffer();
        const bytes=new Uint8Array(buf);
        let bin='';for(let i=0;i<bytes.length;i++) bin+=String.fromCharCode(bytes[i]);
        _robotoFontBase64=btoa(bin);
        return _robotoFontBase64;
    }catch(e){console.error('Cyrillic font load error:',e);return null;}
}
async function loadCyrillicBold(){
    if(_robotoBoldBase64) return _robotoBoldBase64;
    try{
        const resp=await fetch('https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.7/fonts/Roboto/Roboto-Medium.ttf');
        if(!resp.ok) throw new Error('Bold font fetch failed');
        const buf=await resp.arrayBuffer();
        const bytes=new Uint8Array(buf);
        let bin='';for(let i=0;i<bytes.length;i++) bin+=String.fromCharCode(bytes[i]);
        _robotoBoldBase64=btoa(bin);
        return _robotoBoldBase64;
    }catch(e){return null;}
}

const PDF_GREEN=[46,125,50];
const PDF_GREEN_LIGHT=[240,253,244];
const PDF_GREEN_BG=[232,248,232];
const PDF_GRAY=[107,114,128];
const PDF_DARK=[17,24,39];

function pdfAddFooter(doc,fontName){
    const pageCount=doc.internal.getNumberOfPages();
    for(let i=1;i<=pageCount;i++){
        doc.setPage(i);
        const pw=doc.internal.pageSize.getWidth();
        const ph=doc.internal.pageSize.getHeight();
        // Footer line
        doc.setDrawColor(220,220,220);
        doc.setLineWidth(0.3);
        doc.line(14,ph-15,pw-14,ph-15);
        // Footer text
        doc.setFont(fontName);doc.setFontSize(7.5);doc.setTextColor(160);
        doc.text('1РљРѕРїРµСЂР°С‚РёРІРЅС‹Р№ вЂ” Р°РІС‚РѕРѕС‚С‡С‘С‚',14,ph-10);
        doc.text('РЎС‚СЂ. '+i+' РёР· '+pageCount,pw-14,ph-10,{align:'right'});
        doc.text(new Date().toLocaleString('ru-RU'),pw/2,ph-10,{align:'center'});
    }
    doc.setTextColor(0);
}

async function getPDF(title,subtitle,summaryCards){
    const {jsPDF}=window.jspdf;
    const doc=new jsPDF();
    let fontName='helvetica';
    let boldName='helvetica';
    try{
        const [fontData,boldData]=await Promise.all([loadCyrillicFont(),loadCyrillicBold()]);
        if(fontData){
            doc.addFileToVFS('Roboto-Regular.ttf',fontData);
            doc.addFont('Roboto-Regular.ttf','Roboto','normal');
            fontName='Roboto';
        }
        if(boldData){
            doc.addFileToVFS('Roboto-Medium.ttf',boldData);
            doc.addFont('Roboto-Medium.ttf','RobotoBold','normal');
            boldName='RobotoBold';
        }else{boldName=fontName;}
    }catch(e){console.warn('Font fallback',e);}
    const pw=doc.internal.pageSize.getWidth();
    // Green header bar
    doc.setFillColor(...PDF_GREEN);
    doc.rect(0,0,pw,28,'F');
    // Title on bar
    doc.setFont(boldName);doc.setFontSize(18);doc.setTextColor(255);
    doc.text(title,14,17);
    // Subtitle on bar
    doc.setFont(fontName);doc.setFontSize(9);doc.setTextColor(200,235,200);
    doc.text(new Date().toLocaleString('ru-RU'),pw-14,11,{align:'right'});
    if(subtitle){doc.text(subtitle,14,24);}
    doc.setTextColor(...PDF_DARK);
    let curY=35;
    // Summary cards
    if(summaryCards&&summaryCards.length){
        const cardW=(pw-28-(summaryCards.length-1)*6)/summaryCards.length;
        summaryCards.forEach((c,i)=>{
            const x=14+i*(cardW+6);
            doc.setFillColor(...PDF_GREEN_LIGHT);
            doc.roundedRect(x,curY,cardW,22,3,3,'F');
            doc.setFont(boldName);doc.setFontSize(14);doc.setTextColor(...PDF_GREEN);
            doc.text(c.value,x+cardW/2,curY+10,{align:'center'});
            doc.setFont(fontName);doc.setFontSize(7.5);doc.setTextColor(...PDF_GRAY);
            doc.text(c.label,x+cardW/2,curY+17,{align:'center'});
        });
        curY+=30;
    }
    doc.setTextColor(...PDF_DARK);
    return {doc,startY:curY,fontName,boldName};
}

function getAutoTableOpts(startY,head,body,fontName,boldName){
    const fn=fontName||'Roboto';
    const bn=boldName||fn;
    return {
        startY,head:[head],body,
        styles:{font:fn,fontSize:8.5,cellPadding:{top:4,right:4,bottom:4,left:4},lineColor:[230,230,230],lineWidth:0.2,textColor:PDF_DARK},
        headStyles:{fillColor:PDF_GREEN,font:bn,fontStyle:'normal',textColor:[255,255,255],fontSize:8.5,cellPadding:{top:5,right:4,bottom:5,left:4}},
        alternateRowStyles:{fillColor:[250,252,250]},
        columnStyles:{0:{font:bn,cellWidth:'auto'}},
        margin:{left:14,right:14},
        didDrawPage:function(){},
        tableLineColor:[230,230,230],
        tableLineWidth:0.2
    };
}

function pdfAddSummaryBox(doc,y,text,fontName,boldName){
    const pw=doc.internal.pageSize.getWidth();
    doc.setFillColor(...PDF_GREEN_BG);
    doc.roundedRect(14,y,pw-28,14,3,3,'F');
    doc.setFont(boldName||fontName);doc.setFontSize(11);doc.setTextColor(...PDF_GREEN);
    doc.text(text,pw/2,y+9.5,{align:'center'});
    doc.setTextColor(...PDF_DARK);
    return y+20;
}

const PDF_STATUS_COLORS={new:[59,130,246],processing:[234,179,8],done:[34,197,94],cancelled:[239,68,68]};

function buildOrdersFilterSubtitle(){
    const parts=[];
    const st=document.getElementById('filterOrderStatus')?.value;
    if(st) parts.push('РЎС‚Р°С‚СѓСЃ: '+(STATUS_MAP[st]||st));
    const sup=document.getElementById('filterOrderSupplier')?.value;
    if(sup){const s=adminSuppliers.find(x=>String(x.id)===sup);if(s) parts.push('РџРѕСЃС‚Р°РІС‰РёРє: '+s.name);}
    const f=document.getElementById('filterOrderFrom')?.value;
    const t=document.getElementById('filterOrderTo')?.value;
    if(f) parts.push('РЎ: '+f);
    if(t) parts.push('РџРѕ: '+t);
    const q=document.getElementById('searchOrder')?.value?.trim();
    if(q) parts.push('РџРѕРёСЃРє: '+q);
    return parts.length?parts.join(' | '):'Р’СЃРµ Р·Р°РєР°Р·С‹';
}

async function exportOrdersPDF(){
    showAlert('Р“РµРЅРµСЂР°С†РёСЏ PDF...');
    try{
        const list=lastFilteredOrders||adminOrders;
        const total=list.reduce((s,o)=>s+(Number(o.total)||0),0);
        const doneCount=list.filter(o=>o.status==='done').length;
        const sub=buildOrdersFilterSubtitle();
        const cards=[
            {value:String(list.length),label:'Р’СЃРµРіРѕ Р·Р°РєР°Р·РѕРІ'},
            {value:formatPrice(total),label:'РћР±С‰Р°СЏ СЃСѓРјРјР°'},
            {value:String(doneCount),label:'Р’С‹РїРѕР»РЅРµРЅРѕ'},
        ];
        const {doc,startY,fontName,boldName}=await getPDF('Р—Р°РєР°Р·С‹ вЂ” 1РљРѕРѕРїРµСЂР°С‚РёРІРЅС‹Р№',sub,cards);
        const rows=list.map(o=>{
            let itemsStr='';
            try{const arr=JSON.parse(o.items||'[]');itemsStr=arr.map(i=>{const sum=Math.round((Number(i.price)||0)*(i.qty||1));return i.name+' x'+(i.qty||1)+' вЂ” '+formatPrice(sum);}).join('\n');}catch(e){}
            return [`#${o.id}`,o.full_name||'',o.phone||'',o.address||'',formatPrice(o.total),STATUS_MAP[o.status]||o.status||'',o.created_at?new Date(o.created_at).toLocaleDateString('ru-RU'):'',itemsStr];
        });
        const opts=getAutoTableOpts(startY,['ID','Р¤РРћ','РўРµР»РµС„РѕРЅ','РђРґСЂРµСЃ','РЎСѓРјРјР°','РЎС‚Р°С‚СѓСЃ','Р”Р°С‚Р°','РЎРѕСЃС‚Р°РІ'],rows,fontName,boldName);
        opts.didParseCell=function(data){
            if(data.section==='body'&&data.column.index===5){
                const raw=list[data.row.index];
                if(raw){const c=PDF_STATUS_COLORS[raw.status];if(c) data.cell.styles.textColor=c;}
            }
        };
        opts.columnStyles={0:{font:boldName,cellWidth:10},3:{cellWidth:30,fontSize:7},7:{cellWidth:48,fontSize:7}};
        doc.autoTable(opts);
        const finalY=doc.lastAutoTable.finalY+6;
        pdfAddSummaryBox(doc,finalY,'РС‚РѕРіРѕ: '+formatPrice(total)+' Р·Р° '+list.length+' Р·Р°РєР°Р·(РѕРІ)',fontName,boldName);
        pdfAddFooter(doc,fontName);
        doc.save('orders_'+new Date().toISOString().slice(0,10)+'.pdf');
        showAlert('PDF СЃРѕС…СЂР°РЅС‘РЅ!');
    }catch(e){console.error(e);showAlert('РћС€РёР±РєР° РіРµРЅРµСЂР°С†РёРё PDF','error');}
}

async function exportUsersPDF(){
    showAlert('Р“РµРЅРµСЂР°С†РёСЏ PDF...');
    try{
        const list=lastFilteredUsers||adminUsers;
        const q=document.getElementById('searchUser')?.value?.trim();
        const sub=q?'РџРѕРёСЃРє: '+q:'Р’СЃРµ СѓС‡Р°СЃС‚РЅРёРєРё';
        const tgCount=list.filter(u=>u.telegram_username).length;
        const cards=[
            {value:String(list.length),label:'РЈС‡Р°СЃС‚РЅРёРєРѕРІ'},
            {value:String(tgCount),label:'РЎ Telegram'},
        ];
        const {doc,startY,fontName,boldName}=await getPDF('РЈС‡Р°СЃС‚РЅРёРєРё вЂ” 1РљРѕРѕРїРµСЂР°С‚РёРІРЅС‹Р№',sub,cards);
        const rows=list.map(u=>[`#${u.id}`,u.full_name||'',u.phone||'',u.telegram_username?'@'+u.telegram_username.replace('@',''):'вЂ”',u.address||'',u.created_at?new Date(u.created_at).toLocaleDateString('ru-RU'):'']);
        const opts=getAutoTableOpts(startY,['ID','Р¤РРћ','РўРµР»РµС„РѕРЅ','Telegram','РђРґСЂРµСЃ','Р”Р°С‚Р° СЂРµРі.'],rows,fontName,boldName);
        opts.columnStyles={0:{font:boldName,cellWidth:12},4:{cellWidth:45,fontSize:7.5}};
        doc.autoTable(opts);
        pdfAddFooter(doc,fontName);
        doc.save('users_'+new Date().toISOString().slice(0,10)+'.pdf');
        showAlert('PDF СЃРѕС…СЂР°РЅС‘РЅ!');
    }catch(e){console.error(e);showAlert('РћС€РёР±РєР° РіРµРЅРµСЂР°С†РёРё PDF','error');}
}

async function exportAggregatePDF(){
    buildAggregate();
    showAlert('Р“РµРЅРµСЂР°С†РёСЏ PDF...');
    try{
        const rows=[];
        document.querySelectorAll('#aggregateResult tbody tr:not(:last-child)').forEach(tr=>{
            const cells=[...tr.querySelectorAll('td')].map(td=>td.textContent.trim());
            rows.push(cells);
        });
        if(!rows.length){showAlert('РќРµС‚ РґР°РЅРЅС‹С… РґР»СЏ СЌРєСЃРїРѕСЂС‚Р°','error');return;}
        const fv=document.getElementById('aggFrom')?.value;
        const tv=document.getElementById('aggTo')?.value;
        const sv=document.getElementById('aggSupplier')?.value;
        const parts=[];
        if(fv) parts.push('РЎ: '+fv);
        if(tv) parts.push('РџРѕ: '+tv);
        if(sv){const s=adminSuppliers.find(x=>String(x.id)===sv);if(s) parts.push('РџРѕСЃС‚Р°РІС‰РёРє: '+s.name);}
        const sub=parts.length?parts.join(' | '):'Р’СЃРµ РїРѕР·РёС†РёРё';
        // Compute totals from data
        const totalQty=rows.reduce((s,r)=>s+parseInt(r[2])||0,0);
        const totalSum=rows.reduce((s,r)=>{const n=r[3].replace(/[^\d]/g,'');return s+(parseInt(n)||0);},0);
        const cards=[
            {value:String(rows.length),label:'РџРѕР·РёС†РёР№'},
            {value:totalQty+' С€С‚.',label:'РћР±С‰РµРµ РєРѕР»-РІРѕ'},
            {value:formatPrice(totalSum),label:'РЎСѓРјРјР°'},
        ];
        const {doc,startY,fontName,boldName}=await getPDF('РЎРІРѕРґРєР° Р·Р°РєСѓРїРѕРє вЂ” 1РљРѕРѕРїРµСЂР°С‚РёРІРЅС‹Р№',sub,cards);
        const opts=getAutoTableOpts(startY,['РўРѕРІР°СЂ','РџРѕСЃС‚Р°РІС‰РёРє','РљРѕР»-РІРѕ','РЎСѓРјРјР°'],rows,fontName,boldName);
        doc.autoTable(opts);
        const finalY=doc.lastAutoTable.finalY+6;
        pdfAddSummaryBox(doc,finalY,'РС‚РѕРіРѕ: '+totalQty+' С€С‚. РЅР° СЃСѓРјРјСѓ '+formatPrice(totalSum),fontName,boldName);
        pdfAddFooter(doc,fontName);
        doc.save('aggregate_'+new Date().toISOString().slice(0,10)+'.pdf');
        showAlert('PDF СЃРѕС…СЂР°РЅС‘РЅ!');
    }catch(e){console.error(e);showAlert('РћС€РёР±РєР° РіРµРЅРµСЂР°С†РёРё PDF','error');}
}

// ---- MODAL ----
function closeModal(id){document.getElementById(id).style.display='none';}
document.querySelectorAll('.modal').forEach(m=>{
    m.addEventListener('click',e=>{if(e.target===m) m.style.display='none';});
});
// Support modal backdrop click
document.getElementById('supportTicketModal')?.addEventListener('click',e=>{if(e.target.id==='supportTicketModal') closeModal('supportTicketModal');});

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// SUBSCRIPTIONS ADMIN
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
let adminSubscriptions=[];
async function loadSubscriptions(){
    try{adminSubscriptions=await _api('/api/admin/subscriptions');}catch(e){adminSubscriptions=[];}
    renderSubscriptionsTable();
    populateSubCategorySelect();
}
function populateSubCategorySelect(){
    const sel=document.getElementById('subCategory');
    if(!sel) return;
    sel.innerHTML='<option value="">Р’С‹Р±РµСЂРёС‚Рµ РєР°С‚РµРіРѕСЂРёСЋ</option>';
    adminCategories.forEach(c=>{sel.innerHTML+=`<option value="${c.id}">${c.name}</option>`;});
}
function renderSubscriptionsTable(){
    const tbody=document.getElementById('subscriptionsTableBody');
    if(!tbody) return;
    if(!adminSubscriptions.length){tbody.innerHTML='<tr><td colspan="6" style="text-align:center;color:#9CA3AF;padding:30px">РќРµС‚ РїРѕРґРїРёСЃРѕРє</td></tr>';return;}
    tbody.innerHTML=adminSubscriptions.map(s=>{
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${s.id}</td>
            <td><strong>${s.name}</strong>${s.description?'<br><span style="font-size:11px;color:#9CA3AF">'+s.description+'</span>':''}</td>
            <td style="white-space:nowrap"><strong>${formatPrice(s.price)}</strong></td>
            <td>${s.duration_days} РґРЅ.</td>
            <td><label style="cursor:pointer"><input type="checkbox" ${s.is_active?'checked':''} onchange="toggleSubscriptionActive(${s.id},this.checked)" style="width:18px;height:18px;accent-color:var(--p)"></label></td>
            <td><div class="actions"><button class="btn btn-secondary btn-sm" onclick="editSubscriptionHandler(${s.id})"><i class="fas fa-edit"></i></button> <button class="btn btn-danger btn-sm" onclick="deleteSubscriptionHandler(${s.id})"><i class="fas fa-trash"></i></button></div></td>
        </tr>`;
    }).join('');
}
async function addSubscriptionHandler(){
    const name=document.getElementById('subName').value.trim();
    if(!name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ РїРѕРґРїРёСЃРєРё','error');return;}
    const price=Number(document.getElementById('subPrice').value)||0;
    const duration_days=Number(document.getElementById('subDuration').value)||30;
    const description=document.getElementById('subDesc').value.trim();
    try{
        const result=await _post('/api/admin/subscriptions',{name,price,duration_days,description});
        if(result){
            adminSubscriptions.push(result);
            renderSubscriptionsTable();
            ['subName','subPrice','subDesc'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            document.getElementById('subDuration').value='30';
            showAlert('РџРѕРґРїРёСЃРєР° РґРѕР±Р°РІР»РµРЅР°!');
        }
    }catch(e){showAlert('РћС€РёР±РєР° РґРѕР±Р°РІР»РµРЅРёСЏ','error');}
}
async function toggleSubscriptionActive(id,val){
    try{await _patch('/api/admin/subscriptions/'+id,{is_active:val});
        const idx=adminSubscriptions.findIndex(s=>s.id===id);
        if(idx>=0) adminSubscriptions[idx].is_active=val;
        showAlert(val?'РџРѕРґРїРёСЃРєР° Р°РєС‚РёРІРёСЂРѕРІР°РЅР°':'РџРѕРґРїРёСЃРєР° РґРµР°РєС‚РёРІРёСЂРѕРІР°РЅР°');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function deleteSubscriptionHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ РїРѕРґРїРёСЃРєСѓ?')) return;
    try{await _del('/api/admin/subscriptions/'+id);
        adminSubscriptions=adminSubscriptions.filter(s=>s.id!==id);
        renderSubscriptionsTable();
        showAlert('РџРѕРґРїРёСЃРєР° СѓРґР°Р»РµРЅР°');
    }catch(e){showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}

// в”Ђв”Ђ Subscription Editing в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
async function editSubscriptionHandler(id){
    const s=adminSubscriptions.find(x=>x.id===id);
    if(!s) return;
    const name=prompt('РќР°Р·РІР°РЅРёРµ РїРѕРґРїРёСЃРєРё:',s.name);
    if(name===null) return;
    const priceStr=prompt('Р¦РµРЅР°:',String(s.price));
    if(priceStr===null) return;
    const daysStr=prompt('Р”Р»РёС‚РµР»СЊРЅРѕСЃС‚СЊ (РґРЅРµР№):',String(s.duration_days));
    if(daysStr===null) return;
    const desc=prompt('РћРїРёСЃР°РЅРёРµ:',s.description||'');
    if(desc===null) return;
    try{
        const result=await _patch('/api/admin/subscriptions/'+id,{name:name.trim(),price:Number(priceStr)||0,duration_days:Number(daysStr)||30,description:desc.trim()});
        if(result){
            const idx=adminSubscriptions.findIndex(x=>x.id===id);
            if(idx>=0) adminSubscriptions[idx]=result;
            renderSubscriptionsTable();
            showAlert('РџРѕРґРїРёСЃРєР° РѕР±РЅРѕРІР»РµРЅР°!');
        }
    }catch(e){showAlert('РћС€РёР±РєР° РѕР±РЅРѕРІР»РµРЅРёСЏ','error');}
}

// в”Ђв”Ђ Subscription History в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
let subHistory=[];
async function loadSubscriptionHistory(){
    try{
        subHistory=await _api('/api/admin/subscription-history')||[];
    }catch(e){subHistory=[];}
    renderSubHistory();
}
function filterSubHistory(){renderSubHistory();}
function renderSubHistory(){
    const search=(document.getElementById('searchSubHistory')?.value||'').toLowerCase();
    const statusFilter=document.getElementById('filterSubHistoryStatus')?.value||'';
    let list=subHistory;
    if(search){
        list=list.filter(s=>(s.user_name||'').toLowerCase().includes(search)||(s.subscription_name||'').toLowerCase().includes(search));
    }
    const now=new Date();
    if(statusFilter==='active') list=list.filter(s=>s.is_active&&new Date(s.expires_at)>now);
    else if(statusFilter==='expired') list=list.filter(s=>!s.is_active||new Date(s.expires_at)<=now);
    const tbody=document.getElementById('subHistoryTableBody');
    if(!tbody) return;
    if(list.length===0){tbody.innerHTML='<tr><td colspan="6" style="text-align:center;color:#9CA3AF;padding:24px">РќРµС‚ Р·Р°РїРёСЃРµР№</td></tr>';return;}
    tbody.innerHTML=list.map(s=>{
        const isActive=s.is_active&&new Date(s.expires_at)>now;
        const status=isActive?'<span style="color:#27ae60;font-weight:600">вњ… РђРєС‚РёРІРЅР°</span>':'<span style="color:#9CA3AF;font-weight:600">вЏі РСЃС‚РµРєР»Р°</span>';
        const purchased=s.purchased_at?new Date(s.purchased_at).toLocaleDateString('ru-RU'):'вЂ”';
        const expires=s.expires_at?new Date(s.expires_at).toLocaleDateString('ru-RU'):'вЂ”';
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${s.id}</td>
            <td><strong>${s.user_name||'вЂ”'}</strong><br><span style="font-size:11px;color:#6B7280">${s.user_email||s.user_phone||''}</span></td>
            <td>${s.subscription_name||'РџРѕРґРїРёСЃРєР° #'+s.subscription_id}<br><span style="font-size:11px;color:#6B7280">${s.subscription_price?formatPrice(s.subscription_price):''} В· ${s.duration_days||'?'} РґРЅ.</span></td>
            <td style="font-size:12px">${purchased}</td>
            <td style="font-size:12px">${expires}</td>
            <td>${status}</td>
        </tr>`;
    }).join('');
}

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// VIP ADMIN
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
let vipProducts=[],vipOrders=[],vipCategories=[],vipSubcategories=[],vipSuppliers=[];
const VIP_STATUS_MAP={new:'рџ“¦ РќРѕРІС‹Р№',processing:'вЏі Р’ РѕР±СЂР°Р±РѕС‚РєРµ',ready:'рџ“¬ Р“РѕС‚РѕРІ Рє РІС‹РґР°С‡Рµ',done:'вњ… Р’С‹РїРѕР»РЅРµРЅ',cancelled:'вќЊ РћС‚РјРµРЅС‘РЅ'};
const VIP_STATUS_COLORS={new:'#2980b9',processing:'#d4ac0d',ready:'#0d9488',done:'#27ae60',cancelled:'#e74c3c'};
async function loadVipData(){
    try{
        const d=await _api('/api/admin/vip/data');
        vipProducts=d.products||[];
        vipOrders=d.orders||[];
        vipCategories=d.categories||[];
        vipSubcategories=d.subcategories||[];
        vipSuppliers=d.suppliers||[];
    }catch(e){vipProducts=[];vipOrders=[];vipCategories=[];vipSubcategories=[];vipSuppliers=[];}
    renderVipProductsTable();
    renderVipOrdersTable();
    renderVipUsersTable();
    populateVipSelects();
    renderVipCategoriesTable();
    renderVipSubcategoriesTable();
    renderVipSuppliersTable();
}
function refreshVipData(){loadVipData();showAlert('VIP РґР°РЅРЅС‹Рµ РѕР±РЅРѕРІР»РµРЅС‹');}
function populateVipSelects(){
    ['vipPCategory','editVipPCategory','filterVipCategory','vipScParentCat'].forEach(id=>{
        const sel=document.getElementById(id);if(!sel) return;
        const prev=sel.value;
        sel.innerHTML='<option value="">Р‘РµР· РєР°С‚РµРіРѕСЂРёРё</option>';
        vipCategories.forEach(c=>{sel.innerHTML+=`<option value="${c.id}">${c.name}</option>`;});
        if(prev) sel.value=prev;
    });
    ['vipPSupplier','editVipPSupplier','filterVipSupplier'].forEach(id=>{
        const sel=document.getElementById(id);if(!sel) return;
        const prev=sel.value;
        sel.innerHTML='<option value="">Р‘РµР· РїРѕСЃС‚Р°РІС‰РёРєР°</option>';
        vipSuppliers.forEach(s=>{sel.innerHTML+=`<option value="${s.id}">${s.name}</option>`;});
        if(prev) sel.value=prev;
    });
}
function populateVipSubcategorySelect(selectId,catId){
    const sel=document.getElementById(selectId);if(!sel) return;
    sel.innerHTML='<option value="">Р‘РµР· РїРѕРґРєР°С‚РµРіРѕСЂРёРё</option>';
    if(!catId) return;
    vipSubcategories.filter(sc=>String(sc.category_id)===String(catId)).forEach(sc=>{
        sel.innerHTML+=`<option value="${sc.id}">${sc.name}</option>`;
    });
}
function getVipCategoryName(id){const c=vipCategories.find(x=>String(x.id)===String(id));return c?c.name:'вЂ”';}
function getVipSupplierName(id){const s=vipSuppliers.find(x=>String(x.id)===String(id));return s?s.name:'вЂ”';}
function renderVipUsersTable(filtered){
    const tbody=document.getElementById('vipUsersTableBody');
    if(!tbody) return;
    const list=filtered||adminUsers;
    if(!list.length){tbody.innerHTML='<tr><td colspan="6" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ СѓС‡Р°СЃС‚РЅРёРєРѕРІ</td></tr>';return;}
    tbody.innerHTML=list.map(u=>{
        const isVip=u.is_vip===true;
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${u.id}</td>
            <td><strong>${u.full_name||''}</strong></td>
            <td>${u.phone||''}</td>
            <td style="font-size:12px">${u.email||''}</td>
            <td>${isVip?'<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 10px;background:linear-gradient(135deg,#fbbf24,#f59e0b);color:#78350f;border-radius:10px;font-size:11px;font-weight:700"><i class="fas fa-crown"></i> VIP</span>':'<span style="color:#9CA3AF;font-size:12px">вЂ”</span>'}</td>
            <td><button class="btn ${isVip?'btn-danger':'btn-primary'} btn-sm" onclick="toggleVipStatus(${u.id},${!isVip})"><i class="fas fa-${isVip?'times':'crown'}"></i> ${isVip?'РЈР±СЂР°С‚СЊ VIP':'Р”Р°С‚СЊ VIP'}</button></td>
        </tr>`;
    }).join('');
}
function filterVipUsers(){
    const q=(document.getElementById('vipUserSearch')?.value||'').toLowerCase();
    if(!q){renderVipUsersTable();return;}
    renderVipUsersTable(adminUsers.filter(u=>(u.full_name||'').toLowerCase().includes(q)||(u.phone||'').includes(q)||(u.email||'').toLowerCase().includes(q)));
}
async function toggleVipStatus(uid,val){
    try{
        await _patch('/api/admin/users/'+uid+'/vip',{is_vip:val});
        const idx=adminUsers.findIndex(u=>u.id===uid);
        if(idx>=0) adminUsers[idx].is_vip=val;
        renderVipUsersTable();
        showAlert(val?'VIP-СЃС‚Р°С‚СѓСЃ РІС‹РґР°РЅ':'VIP-СЃС‚Р°С‚СѓСЃ СЃРЅСЏС‚');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
let _vipCreatePhotos=[];
let _vipEditPhotos=[];
function onVipAddPhoto(input,mode){
    const file=input.files?.[0];
    if(!file) return;
    const arr=mode==='create'?_vipCreatePhotos:_vipEditPhotos;
    if(arr.length>=7){showAlert('РњР°РєСЃРёРјСѓРј 7 С„РѕС‚Рѕ','error');return;}
    const reader=new FileReader();
    reader.onload=e=>{arr.push({file,preview:e.target.result});renderVipPhotoPreview(mode);};
    reader.readAsDataURL(file);
    input.value='';
}
function renderVipPhotoPreview(mode){
    const arr=mode==='create'?_vipCreatePhotos:_vipEditPhotos;
    const containerId=mode==='create'?'vipPImagePreview':'editVipPGallery';
    const el=document.getElementById(containerId);
    if(!el) return;
    el.innerHTML=arr.map((p,i)=>{
        const src=p.preview||p.url||'';
        return `<div style="position:relative;width:64px;height:64px;border-radius:8px;overflow:hidden;border:1.5px solid #E5E7EB;flex-shrink:0${i===0?';border-color:var(--p);box-shadow:0 0 0 2px rgba(46,125,50,.15)':''}">
            <img src="${src}" style="width:100%;height:100%;object-fit:cover">
            <button onclick="_vipRemovePhoto(${i},'${mode}')" style="position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:50%;background:rgba(0,0,0,.6);color:white;border:none;cursor:pointer;font-size:10px;line-height:18px;text-align:center">&times;</button>
            ${i===0?'<div style="position:absolute;bottom:0;left:0;right:0;background:var(--p);color:white;text-align:center;font-size:8px;font-weight:700;padding:1px 0">РћР‘Р›РћР–РљРђ</div>':''}
        </div>`;
    }).join('');
}
function _vipRemovePhoto(idx,mode){
    const arr=mode==='create'?_vipCreatePhotos:_vipEditPhotos;
    arr.splice(idx,1);
    renderVipPhotoPreview(mode);
}
function filterVipProducts(){
    const q=(document.getElementById('searchVipProduct')?.value||'').toLowerCase().trim();
    const catFilter=document.getElementById('filterVipCategory')?.value||'';
    const supFilter=document.getElementById('filterVipSupplier')?.value||'';
    let list=vipProducts;
    if(q) list=list.filter(p=>(p.name||'').toLowerCase().includes(q)||(p.description||'').toLowerCase().includes(q));
    if(catFilter) list=list.filter(p=>String(p.vip_category_id)===catFilter);
    if(supFilter) list=list.filter(p=>String(p.vip_supplier_id)===supFilter);
    renderVipProductsTable(list);
}
function renderVipProductsTable(filtered){
    const tbody=document.getElementById('vipProductsTableBody');
    if(!tbody) return;
    const list=filtered||vipProducts;
    if(!list.length){tbody.innerHTML='<tr><td colspan="10" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ VIP С‚РѕРІР°СЂРѕРІ</td></tr>';return;}
    tbody.innerHTML=list.map(p=>{
        const avail=p.is_available!==false;
        const catName=getVipCategoryName(p.vip_category_id);
        const supName=getVipSupplierName(p.vip_supplier_id);
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${p.id}</td>
            <td>${p.image_url?`<img src="${p.image_url}" style="width:44px;height:34px;object-fit:cover;border-radius:6px">`:'вЂ”'}</td>
            <td><strong>${p.name}</strong></td>
            <td style="white-space:nowrap"><strong>${formatPrice(p.price)}</strong></td>
            <td style="font-size:12px">${catName}</td>
            <td style="font-size:12px">${supName}</td>
            <td>${p.is_adult?'рџ”ћ':'вЂ”'}</td>
            <td><label style="cursor:pointer"><input type="checkbox" ${avail?'checked':''} onchange="toggleVipProductAvail(${p.id},this.checked)" style="width:18px;height:18px;accent-color:#B8860B"></label></td>
            <td><div class="actions"><button class="btn btn-secondary btn-sm" onclick="openEditVipProduct(${p.id})"><i class="fas fa-pen"></i></button> <button class="btn btn-danger btn-sm" onclick="deleteVipProductHandler(${p.id})"><i class="fas fa-trash"></i></button></div></td>
        </tr>`;
    }).join('');
}
async function addVipProductHandler(){
    const name=document.getElementById('vipPName').value.trim();
    if(!name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ VIP С‚РѕРІР°СЂР°','error');return;}
    const price=Number(document.getElementById('vipPPrice').value)||null;
    const description=document.getElementById('vipPDesc').value.trim();
    const vip_category_id=document.getElementById('vipPCategory').value||null;
    const vip_subcategory_id=document.getElementById('vipPSubcategory')?.value||null;
    const vip_supplier_id=document.getElementById('vipPSupplier').value||null;
    const badge=document.getElementById('vipPBadge')?.value||null;
    const is_available=document.getElementById('vipPAvailable')?.checked!==false;
    const is_adult=document.getElementById('vipPIsAdult')?.checked||false;
    // Upload photos
    let image_url=null;
    let gallery_urls=[];
    for(const p of _vipCreatePhotos){
        if(p.file){
            const url=await uploadProductImage(p.file);
            if(url) gallery_urls.push(url);
        }
    }
    if(gallery_urls.length>0) image_url=gallery_urls[0];
    try{
        const result=await _post('/api/admin/vip/products',{name,price,description,vip_category_id:vip_category_id?Number(vip_category_id):null,vip_subcategory_id:vip_subcategory_id?Number(vip_subcategory_id):null,vip_supplier_id:vip_supplier_id?Number(vip_supplier_id):null,image_url,badge,is_available,is_adult,gallery_urls:JSON.stringify(gallery_urls)});
        if(result){
            vipProducts.push(result);
            renderVipProductsTable();
            ['vipPName','vipPPrice','vipPDesc'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            ['vipPCategory','vipPSubcategory','vipPSupplier','vipPBadge'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            document.getElementById('vipPAvailable').checked=true;
            document.getElementById('vipPIsAdult').checked=false;
            _vipCreatePhotos=[];renderVipPhotoPreview('create');
            showAlert('VIP С‚РѕРІР°СЂ РґРѕР±Р°РІР»РµРЅ!');
        }
    }catch(e){showAlert('РћС€РёР±РєР° РґРѕР±Р°РІР»РµРЅРёСЏ','error');}
}
function openEditVipProduct(id){
    const p=vipProducts.find(x=>x.id===id);
    if(!p) return;
    document.getElementById('editVipPId').value=p.id;
    document.getElementById('editVipPName').value=p.name||'';
    document.getElementById('editVipPPrice').value=p.price||'';
    document.getElementById('editVipPDesc').value=p.description||'';
    // Populate VIP selects
    const catSel=document.getElementById('editVipPCategory');
    catSel.innerHTML='<option value="">Р‘РµР· РєР°С‚РµРіРѕСЂРёРё</option>';
    vipCategories.forEach(c=>{const o=document.createElement('option');o.value=c.id;o.textContent=c.name;catSel.appendChild(o);});
    catSel.value=p.vip_category_id||'';
    populateVipSubcategorySelect('editVipPSubcategory',p.vip_category_id||'');
    const scSel=document.getElementById('editVipPSubcategory');if(scSel)scSel.value=p.vip_subcategory_id||'';
    const suppSel=document.getElementById('editVipPSupplier');
    suppSel.innerHTML='<option value="">Р‘РµР· РїРѕСЃС‚Р°РІС‰РёРєР°</option>';
    vipSuppliers.forEach(s=>{const o=document.createElement('option');o.value=s.id;o.textContent=s.name;suppSel.appendChild(o);});
    suppSel.value=p.vip_supplier_id||'';
    const badgeSel=document.getElementById('editVipPBadge');if(badgeSel)badgeSel.value=p.badge||'';
    // Checkboxes
    document.getElementById('editVipPAvailable').checked=p.is_available!==false;
    document.getElementById('editVipPIsAdult').checked=!!p.is_adult;
    // Load gallery
    _vipEditPhotos=[];
    const gallery=p.gallery_urls||[];
    const urls=typeof gallery==='string'?JSON.parse(gallery):gallery;
    if(urls.length){urls.forEach(u=>_vipEditPhotos.push({url:u,preview:u}));}
    else if(p.image_url){_vipEditPhotos.push({url:p.image_url,preview:p.image_url});}
    renderVipPhotoPreview('edit');
    document.getElementById('editVipProductModal').style.display='flex';
}
async function saveVipProductEdit(){
    const id=document.getElementById('editVipPId').value;
    if(!id) return;
    // Upload any new photos
    let gallery_urls=[];
    for(const p of _vipEditPhotos){
        if(p.file){
            const url=await uploadProductImage(p.file);
            if(url) gallery_urls.push(url);
        }else if(p.url){
            gallery_urls.push(p.url);
        }
    }
    const image_url=gallery_urls.length>0?gallery_urls[0]:null;
    const updates={
        name:document.getElementById('editVipPName').value.trim(),
        price:Number(document.getElementById('editVipPPrice').value)||null,
        description:document.getElementById('editVipPDesc').value.trim(),
        vip_category_id:document.getElementById('editVipPCategory').value?Number(document.getElementById('editVipPCategory').value):null,
        vip_subcategory_id:document.getElementById('editVipPSubcategory')?.value?Number(document.getElementById('editVipPSubcategory').value):null,
        vip_supplier_id:document.getElementById('editVipPSupplier').value?Number(document.getElementById('editVipPSupplier').value):null,
        badge:document.getElementById('editVipPBadge')?.value||null,
        is_available:document.getElementById('editVipPAvailable').checked,
        is_adult:document.getElementById('editVipPIsAdult').checked,
        image_url,
        gallery_urls:JSON.stringify(gallery_urls)
    };
    try{
        const result=await _patch('/api/admin/vip/products/'+id,updates);
        if(result){
            const idx=vipProducts.findIndex(p=>p.id===Number(id));
            if(idx>=0) vipProducts[idx]=result;
            renderVipProductsTable();
            closeModal('editVipProductModal');
            showAlert('VIP С‚РѕРІР°СЂ РѕР±РЅРѕРІР»С‘РЅ');
        }
    }catch(e){showAlert('РћС€РёР±РєР° СЃРѕС…СЂР°РЅРµРЅРёСЏ','error');}
}
async function toggleVipProductAvail(id,val){
    try{await _patch('/api/admin/vip/products/'+id,{is_available:val});
        const idx=vipProducts.findIndex(p=>p.id===id);
        if(idx>=0) vipProducts[idx].is_available=val;
        showAlert(val?'VIP С‚РѕРІР°СЂ РґРѕСЃС‚СѓРїРµРЅ':'VIP С‚РѕРІР°СЂ СЃРєСЂС‹С‚');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function deleteVipProductHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ VIP С‚РѕРІР°СЂ?')) return;
    try{await _del('/api/admin/vip/products/'+id);
        vipProducts=vipProducts.filter(p=>p.id!==id);
        renderVipProductsTable();
        showAlert('VIP С‚РѕРІР°СЂ СѓРґР°Р»С‘РЅ');
    }catch(e){showAlert('РћС€РёР±РєР° СѓРґР°Р»РµРЅРёСЏ','error');}
}
function filterVipOrders(){
    const q=(document.getElementById('searchVipOrder')?.value||'').toLowerCase().trim();
    const statusFilter=document.getElementById('filterVipOrderStatus')?.value||'';
    let list=vipOrders;
    if(q) list=list.filter(o=>(o.full_name||'').toLowerCase().includes(q)||(o.phone||'').includes(q)||String(o.id).includes(q));
    if(statusFilter) list=list.filter(o=>o.status===statusFilter);
    renderVipOrdersTable(list);
}
function renderVipOrdersTable(filtered){
    const tbody=document.getElementById('vipOrdersTableBody');
    if(!tbody) return;
    const list=filtered||vipOrders;
    if(!list.length){tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ VIP Р·Р°РєР°Р·РѕРІ</td></tr>';return;}
    tbody.innerHTML=list.map(o=>{
        const st=VIP_STATUS_MAP[o.status]||o.status||'';
        const sc=VIP_STATUS_COLORS[o.status]||'#9CA3AF';
        const date=o.created_at?new Date(o.created_at).toLocaleDateString('ru-RU'):'';
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${o.id}</td>
            <td><strong>${o.full_name||''}</strong></td>
            <td>${o.phone||'вЂ”'}</td>
            <td style="max-width:200px;font-size:12px;line-height:1.4;word-break:break-word;white-space:normal">${o.address||'вЂ”'}</td>
            <td><strong>${formatPrice(o.total)}</strong></td>
            <td><span class="badge badge-status-${o.status||'new'}">${st}</span></td>
            <td>${date}</td>
            <td><div class="actions">
                <select class="btn btn-secondary btn-sm" onchange="updateVipOrderStatus(${o.id},this.value)" style="cursor:pointer">
                    ${Object.entries(VIP_STATUS_MAP).map(([k,v])=>`<option value="${k}"${o.status===k?' selected':''}>${v}</option>`).join('')}
                </select>
                <button class="btn btn-secondary btn-sm" onclick="showVipOrderDetails(${o.id})"><i class="fas fa-eye"></i></button>
                <button class="btn btn-danger btn-sm" onclick="deleteVipOrderHandler(${o.id})"><i class="fas fa-trash"></i></button>
            </div></td>
        </tr>`;
    }).join('');
}
async function updateVipOrderStatus(id,status){
    try{await _patch('/api/admin/vip/orders/'+id,{status});
        const idx=vipOrders.findIndex(o=>o.id===id);
        if(idx>=0) vipOrders[idx].status=status;
        renderVipOrdersTable();
        showAlert('РЎС‚Р°С‚СѓСЃ VIP Р·Р°РєР°Р·Р° РѕР±РЅРѕРІР»С‘РЅ');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function deleteVipOrderHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ VIP Р·Р°РєР°Р· #'+id+'?')) return;
    try{await _del('/api/admin/vip/orders/'+id);
        vipOrders=vipOrders.filter(o=>o.id!==id);
        renderVipOrdersTable();
        showAlert('VIP Р·Р°РєР°Р· СѓРґР°Р»С‘РЅ');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
function showVipOrderDetails(id){
    const o=vipOrders.find(x=>x.id===id);
    if(!o) return;
    let items='';
    try{const arr=typeof o.items==='string'?JSON.parse(o.items):o.items;items=arr.map(i=>i.name+' x'+(i.qty||1)+' вЂ” '+formatPrice((i.price||0)*(i.qty||1))).join('\n');}catch(e){}
    alert('VIP Р—Р°РєР°Р· #'+o.id+'\n'+o.full_name+'\n'+o.phone+'\n'+o.address+'\nРљРѕРјРјРµРЅС‚Р°СЂРёР№: '+(o.comment||'')+'\n\nРўРѕРІР°СЂС‹:\n'+items+'\n\nРС‚РѕРіРѕ: '+formatPrice(o.total));
}
async function loadVipOrders(){
    try{vipOrders=await _api('/api/admin/vip/orders');}catch(e){vipOrders=[];}
    renderVipOrdersTable();
    showAlert('VIP Р·Р°РєР°Р·С‹ РѕР±РЅРѕРІР»РµРЅС‹');
}

// в”Ђв”Ђ VIP Categories CRUD в”Ђв”Ђ
function renderVipCategoriesTable(){
    const tbody=document.getElementById('vipCategoriesTableBody');
    if(!tbody) return;
    if(!vipCategories.length){tbody.innerHTML='<tr><td colspan="5" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ VIP РєР°С‚РµРіРѕСЂРёР№</td></tr>';return;}
    tbody.innerHTML=vipCategories.map(c=>{
        const count=vipProducts.filter(p=>String(p.vip_category_id)===String(c.id)).length;
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${c.id}</td>
            <td><strong>${c.name}</strong></td>
            <td style="font-size:12px;color:#6B7280">${c.description||'вЂ”'}</td>
            <td>${count}</td>
            <td><button class="btn btn-danger btn-sm" onclick="deleteVipCategoryHandler(${c.id})"><i class="fas fa-trash"></i></button></td>
        </tr>`;
    }).join('');
}
async function addVipCategoryHandler(){
    const name=document.getElementById('vipCName').value.trim();
    if(!name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ VIP РєР°С‚РµРіРѕСЂРёРё','error');return;}
    const description=document.getElementById('vipCDesc').value.trim();
    try{
        const result=await _post('/api/admin/vip/categories',{name,description});
        if(result){vipCategories.push(result);renderVipCategoriesTable();populateVipSelects();
            document.getElementById('vipCName').value='';document.getElementById('vipCDesc').value='';
            showAlert('VIP РєР°С‚РµРіРѕСЂРёСЏ РґРѕР±Р°РІР»РµРЅР°!');}
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function deleteVipCategoryHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ VIP РєР°С‚РµРіРѕСЂРёСЋ?')) return;
    try{await _del('/api/admin/vip/categories/'+id);
        vipCategories=vipCategories.filter(c=>c.id!==id);
        renderVipCategoriesTable();populateVipSelects();
        showAlert('VIP РєР°С‚РµРіРѕСЂРёСЏ СѓРґР°Р»РµРЅР°');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
function renderVipSubcategoriesTable(){
    const tbody=document.getElementById('vipSubcategoriesTableBody');
    if(!tbody) return;
    if(!vipSubcategories.length){tbody.innerHTML='<tr><td colspan="4" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ VIP РїРѕРґРєР°С‚РµРіРѕСЂРёР№</td></tr>';return;}
    tbody.innerHTML=vipSubcategories.map(sc=>{
        const catName=getVipCategoryName(sc.category_id);
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${sc.id}</td>
            <td>${catName}</td>
            <td><strong>${sc.name}</strong></td>
            <td><button class="btn btn-danger btn-sm" onclick="deleteVipSubcategoryHandler(${sc.id})"><i class="fas fa-trash"></i></button></td>
        </tr>`;
    }).join('');
}
async function addVipSubcategoryHandler(){
    const category_id=document.getElementById('vipScParentCat').value;
    const name=document.getElementById('vipScName').value.trim();
    if(!category_id||!name){showAlert('Р’С‹Р±РµСЂРёС‚Рµ РєР°С‚РµРіРѕСЂРёСЋ Рё РІРІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ','error');return;}
    try{
        const result=await _post('/api/admin/vip/subcategories',{category_id:Number(category_id),name});
        if(result){vipSubcategories.push(result);renderVipSubcategoriesTable();
            document.getElementById('vipScName').value='';
            showAlert('VIP РїРѕРґРєР°С‚РµРіРѕСЂРёСЏ РґРѕР±Р°РІР»РµРЅР°!');}
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function deleteVipSubcategoryHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ VIP РїРѕРґРєР°С‚РµРіРѕСЂРёСЋ?')) return;
    try{await _del('/api/admin/vip/subcategories/'+id);
        vipSubcategories=vipSubcategories.filter(sc=>sc.id!==id);
        renderVipSubcategoriesTable();
        showAlert('VIP РїРѕРґРєР°С‚РµРіРѕСЂРёСЏ СѓРґР°Р»РµРЅР°');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в”Ђв”Ђ VIP Suppliers CRUD в”Ђв”Ђ
function renderVipSuppliersTable(){
    const tbody=document.getElementById('vipSuppliersTableBody');
    if(!tbody) return;
    const q=(document.getElementById('vipSupplierSearch')?.value||'').toLowerCase().trim();
    let list=vipSuppliers;
    if(q) list=list.filter(s=>(s.name||'').toLowerCase().includes(q)||(s.delivery_day||'').toLowerCase().includes(q)||(s.contact_phone||'').includes(q)||(s.contact_telegram||'').toLowerCase().includes(q));
    if(!list.length){tbody.innerHTML='<tr><td colspan="7" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ VIP РїРѕСЃС‚Р°РІС‰РёРєРѕРІ</td></tr>';return;}
    tbody.innerHTML=list.map(s=>{
        const contacts=[];
        if(s.contact_phone) contacts.push('рџ“ћ '+s.contact_phone);
        if(s.contact_telegram) contacts.push('вњ€пёЏ '+s.contact_telegram);
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${s.id}</td>
            <td><strong>${s.name}</strong></td>
            <td style="font-size:12px">${s.delivery_day||'вЂ”'}</td>
            <td style="font-size:12px">${s.assembly_day||'вЂ”'}</td>
            <td style="font-size:12px">${s.delivery_note||'вЂ”'}</td>
            <td style="font-size:11px">${contacts.join('<br>')||'вЂ”'}</td>
            <td><div class="actions"><button class="btn btn-secondary btn-sm" onclick="openEditVipSupplier(${s.id})"><i class="fas fa-pen"></i></button> <button class="btn btn-danger btn-sm" onclick="deleteVipSupplierHandler(${s.id})"><i class="fas fa-trash"></i></button></div></td>
        </tr>`;
    }).join('');
}
async function addVipSupplierHandler(){
    const name=document.getElementById('vipSName').value.trim();
    if(!name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ VIP РїРѕСЃС‚Р°РІС‰РёРєР°','error');return;}
    const data={name,delivery_day:document.getElementById('vipSDay').value.trim(),delivery_note:document.getElementById('vipSNote').value.trim(),assembly_day:document.getElementById('vipSAssembly').value.trim(),contact_phone:document.getElementById('vipSPhone').value.trim(),contact_telegram:document.getElementById('vipSTelegram').value.trim()};
    try{
        const result=await _post('/api/admin/vip/suppliers',data);
        if(result){vipSuppliers.push(result);renderVipSuppliersTable();populateVipSelects();
            ['vipSName','vipSDay','vipSNote','vipSAssembly','vipSPhone','vipSTelegram'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
            showAlert('VIP РїРѕСЃС‚Р°РІС‰РёРє РґРѕР±Р°РІР»РµРЅ!');}
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
function openEditVipSupplier(id){
    const s=vipSuppliers.find(x=>x.id===id);if(!s) return;
    document.getElementById('editVipSId').value=s.id;
    document.getElementById('editVipSName').value=s.name||'';
    document.getElementById('editVipSDay').value=s.delivery_day||'';
    document.getElementById('editVipSNote').value=s.delivery_note||'';
    document.getElementById('editVipSAssembly').value=s.assembly_day||'';
    document.getElementById('editVipSPhone').value=s.contact_phone||'';
    document.getElementById('editVipSTelegram').value=s.contact_telegram||'';
    document.getElementById('editVipSupplierModal').style.display='flex';
}
async function saveVipSupplierEdit(){
    const id=document.getElementById('editVipSId').value;if(!id) return;
    const data={name:document.getElementById('editVipSName').value.trim(),delivery_day:document.getElementById('editVipSDay').value.trim(),delivery_note:document.getElementById('editVipSNote').value.trim(),assembly_day:document.getElementById('editVipSAssembly').value.trim(),contact_phone:document.getElementById('editVipSPhone').value.trim(),contact_telegram:document.getElementById('editVipSTelegram').value.trim()};
    try{
        const result=await _patch('/api/admin/vip/suppliers/'+id,data);
        if(result){const idx=vipSuppliers.findIndex(s=>s.id===Number(id));if(idx>=0)vipSuppliers[idx]=result;
            renderVipSuppliersTable();populateVipSelects();closeModal('editVipSupplierModal');showAlert('VIP РїРѕСЃС‚Р°РІС‰РёРє РѕР±РЅРѕРІР»С‘РЅ');}
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function deleteVipSupplierHandler(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ VIP РїРѕСЃС‚Р°РІС‰РёРєР°?')) return;
    try{await _del('/api/admin/vip/suppliers/'+id);
        vipSuppliers=vipSuppliers.filter(s=>s.id!==id);
        renderVipSuppliersTable();populateVipSelects();
        showAlert('VIP РїРѕСЃС‚Р°РІС‰РёРє СѓРґР°Р»С‘РЅ');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в”Ђв”Ђ VIP Payment Templates в”Ђв”Ђ
let vipPaymentTemplates=[];
async function loadVipPaymentTemplates(){
    try{vipPaymentTemplates=await _api('/api/admin/vip/payment-templates');renderVipPaymentTemplates();}catch(e){console.error(e);}
}
function renderVipPaymentTemplates(){
    const el=document.getElementById('vipPaymentTemplatesList');
    if(!el) return;
    if(!vipPaymentTemplates.length){el.innerHTML='<div style="text-align:center;color:#9CA3AF;padding:20px;font-size:13px">РќРµС‚ VIP С€Р°Р±Р»РѕРЅРѕРІ РѕРїР»Р°С‚С‹.</div>';return;}
    el.innerHTML=vipPaymentTemplates.map(t=>{
        const def=t.is_default?'<span style="background:#FEF9E7;color:#B8860B;font-size:10px;font-weight:700;padding:2px 8px;border-radius:10px;margin-left:6px">РџРѕ СѓРјРѕР»С‡Р°РЅРёСЋ</span>':'';
        const fields=[];
        if(t.bank_name) fields.push('<b>Р‘Р°РЅРє:</b> '+t.bank_name);
        if(t.recipient_name) fields.push('<b>РџРѕР»СѓС‡Р°С‚РµР»СЊ:</b> '+t.recipient_name);
        if(t.card_number) fields.push('<b>РљР°СЂС‚Р°:</b> '+t.card_number);
        if(t.phone_number) fields.push('<b>РўРµР»:</b> '+t.phone_number);
        if(t.account_number) fields.push('<b>Р /СЃ:</b> '+t.account_number);
        if(t.bik) fields.push('<b>Р‘РРљ:</b> '+t.bik);
        if(t.inn) fields.push('<b>РРќРќ:</b> '+t.inn);
        return `<div style="display:flex;align-items:center;gap:12px;padding:12px 14px;border:1.5px solid #F9E79F;border-radius:10px;margin-bottom:8px;background:#fefcf5">
            <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:14px;color:#1A1A2E">${t.name||'Р‘РµР· РЅР°Р·РІР°РЅРёСЏ'}${def}</div>
                <div style="font-size:12px;color:#6B7280;margin-top:4px;line-height:1.5">${fields.join(' &bull; ')}</div>
                ${t.extra_info?'<div style="font-size:11px;color:#9CA3AF;margin-top:2px">'+t.extra_info+'</div>':''}
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0">
                <button class="btn btn-secondary btn-sm" onclick="editVipPaymentTemplate(${t.id})" title="Р РµРґР°РєС‚РёСЂРѕРІР°С‚СЊ"><i class="fas fa-pen"></i></button>
                ${!t.is_default?'<button class="btn btn-secondary btn-sm" onclick="setVipDefaultTemplate('+t.id+')" title="РџРѕ СѓРјРѕР»С‡Р°РЅРёСЋ"><i class="fas fa-star"></i></button>':''}
                <button class="btn btn-secondary btn-sm" onclick="deleteVipPaymentTemplate(${t.id})" title="РЈРґР°Р»РёС‚СЊ" style="color:#e74c3c"><i class="fas fa-trash"></i></button>
            </div>
        </div>`;
    }).join('');
}
function showVipPaymentTemplateForm(){
    document.getElementById('vipPtEditId').value='';
    ['vipPtName','vipPtBank','vipPtRecipient','vipPtCard','vipPtPhone','vipPtAccount','vipPtBik','vipPtInn','vipPtExtra'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    document.getElementById('vipPtDefault').checked=false;
    document.getElementById('vipPaymentTemplateForm').style.display='block';
}
function hideVipPaymentTemplateForm(){document.getElementById('vipPaymentTemplateForm').style.display='none';}
function editVipPaymentTemplate(id){
    const t=vipPaymentTemplates.find(x=>x.id===id);if(!t) return;
    document.getElementById('vipPtEditId').value=t.id;
    document.getElementById('vipPtName').value=t.name||'';
    document.getElementById('vipPtBank').value=t.bank_name||'';
    document.getElementById('vipPtRecipient').value=t.recipient_name||'';
    document.getElementById('vipPtCard').value=t.card_number||'';
    document.getElementById('vipPtPhone').value=t.phone_number||'';
    document.getElementById('vipPtAccount').value=t.account_number||'';
    document.getElementById('vipPtBik').value=t.bik||'';
    document.getElementById('vipPtInn').value=t.inn||'';
    document.getElementById('vipPtExtra').value=t.extra_info||'';
    document.getElementById('vipPtDefault').checked=!!t.is_default;
    document.getElementById('vipPaymentTemplateForm').style.display='block';
}
async function saveVipPaymentTemplate(){
    const editId=document.getElementById('vipPtEditId').value;
    const data={name:document.getElementById('vipPtName').value.trim(),bank_name:document.getElementById('vipPtBank').value.trim(),recipient_name:document.getElementById('vipPtRecipient').value.trim(),card_number:document.getElementById('vipPtCard').value.trim(),phone_number:document.getElementById('vipPtPhone').value.trim(),account_number:document.getElementById('vipPtAccount').value.trim(),bik:document.getElementById('vipPtBik').value.trim(),inn:document.getElementById('vipPtInn').value.trim(),extra_info:document.getElementById('vipPtExtra').value.trim(),is_default:document.getElementById('vipPtDefault').checked};
    if(!data.name){showAlert('Р’РІРµРґРёС‚Рµ РЅР°Р·РІР°РЅРёРµ С€Р°Р±Р»РѕРЅР°','error');return;}
    try{
        if(editId){await _patch('/api/admin/vip/payment-templates/'+editId,data);showAlert('РЁР°Р±Р»РѕРЅ РѕР±РЅРѕРІР»С‘РЅ');}
        else{await _post('/api/admin/vip/payment-templates',data);showAlert('РЁР°Р±Р»РѕРЅ СЃРѕР·РґР°РЅ');}
        hideVipPaymentTemplateForm();loadVipPaymentTemplates();
    }catch(e){showAlert('РћС€РёР±РєР° СЃРѕС…СЂР°РЅРµРЅРёСЏ','error');}
}
async function deleteVipPaymentTemplate(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ VIP С€Р°Р±Р»РѕРЅ РѕРїР»Р°С‚С‹?')) return;
    try{await _del('/api/admin/vip/payment-templates/'+id);showAlert('РЁР°Р±Р»РѕРЅ СѓРґР°Р»С‘РЅ');loadVipPaymentTemplates();}catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function setVipDefaultTemplate(id){
    try{await _patch('/api/admin/vip/payment-templates/'+id,{is_default:true});showAlert('РЁР°Р±Р»РѕРЅ РЅР°Р·РЅР°С‡РµРЅ РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ');loadVipPaymentTemplates();}catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// SUPPORT ADMIN
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
let adminSupportTickets=[];
let _currentSupportTicketId=null;
async function loadSupportTickets(){
    try{adminSupportTickets=await _api('/api/admin/support/tickets');}catch(e){adminSupportTickets=[];}
    renderSupportTicketsTable();
    updateSupportBadge();
}
function refreshSupportTickets(){loadSupportTickets();showAlert('РћР±СЂР°С‰РµРЅРёСЏ РѕР±РЅРѕРІР»РµРЅС‹');}
function updateSupportBadge(){
    const openCount=adminSupportTickets.filter(t=>t.status==='open').length;
    const badge=document.getElementById('supportBadge');
    if(badge){
        if(openCount>0){badge.textContent=openCount;badge.style.display='inline-grid';}
        else{badge.style.display='none';}
    }
    // Also update section chooser badge
    const sectionBadge=document.getElementById('supportSectionBadge');
    if(sectionBadge){
        if(openCount>0){sectionBadge.textContent=openCount;sectionBadge.style.display='block';}
        else{sectionBadge.style.display='none';}
    }
}
const TICKET_STATUS_MAP={open:'РћС‚РєСЂС‹С‚',in_progress:'Р’ СЂР°Р±РѕС‚Рµ',closed:'Р—Р°РєСЂС‹С‚'};
const TICKET_STATUS_COLORS={open:'#3B82F6',in_progress:'#EAB308',closed:'#9CA3AF'};
function renderSupportTicketsTable(filtered){
    const tbody=document.getElementById('supportTicketsTableBody');
    if(!tbody) return;
    const list=filtered||adminSupportTickets;
    if(!list.length){tbody.innerHTML='<tr><td colspan="6" style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ РѕР±СЂР°С‰РµРЅРёР№</td></tr>';return;}
    tbody.innerHTML=list.map(t=>{
        const st=TICKET_STATUS_MAP[t.status]||t.status;
        const sc=TICKET_STATUS_COLORS[t.status]||'#9CA3AF';
        return `<tr>
            <td style="color:#9CA3AF;font-size:12px">#${t.id}</td>
            <td><strong>${t.user_name||'РђРЅРѕРЅРёРј'}</strong></td>
            <td>${t.subject||''}</td>
            <td><span style="color:${sc};font-weight:700;font-size:12px">${st}</span></td>
            <td style="font-size:12px">${t.updated_at?new Date(t.updated_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):''}</td>
            <td><button class="btn btn-secondary btn-sm" onclick="openSupportTicket(${t.id})"><i class="fas fa-comments"></i> РћС‚РєСЂС‹С‚СЊ</button></td>
        </tr>`;
    }).join('');
}
function filterSupportTickets(){
    const status=document.getElementById('filterTicketStatus')?.value||'';
    if(!status){renderSupportTicketsTable();return;}
    renderSupportTicketsTable(adminSupportTickets.filter(t=>t.status===status));
}
async function openSupportTicket(id){
    _currentSupportTicketId=id;
    const t=adminSupportTickets.find(x=>x.id===id);
    if(!t) return;
    document.getElementById('supportTicketId').textContent=t.id;
    document.getElementById('supportTicketSubject').textContent=t.subject;
    document.getElementById('supportTicketUser').textContent=t.user_name||'РђРЅРѕРЅРёРј';
    const st=TICKET_STATUS_MAP[t.status]||t.status;
    const sc=TICKET_STATUS_COLORS[t.status]||'#9CA3AF';
    document.getElementById('supportTicketStatusBadge').innerHTML=`<span style="padding:2px 10px;border-radius:10px;font-size:11px;font-weight:700;background:${sc}15;color:${sc}">${st}</span>`;
    // Load messages
    const msgDiv=document.getElementById('supportMessages');
    msgDiv.innerHTML='<div style="text-align:center;color:#9CA3AF;padding:20px">Р—Р°РіСЂСѓР·РєР°...</div>';
    document.getElementById('supportTicketModal').style.display='flex';
    try{
        const msgs=await _api('/api/support/tickets/'+id+'/messages');
        if(!msgs.length){msgDiv.innerHTML='<div style="text-align:center;color:#9CA3AF;padding:20px">РќРµС‚ СЃРѕРѕР±С‰РµРЅРёР№</div>';return;}
        msgDiv.innerHTML=msgs.map(m=>{
            const isAdmin=m.sender_type==='admin';
            return `<div style="display:flex;${isAdmin?'justify-content:flex-end':'justify-content:flex-start'};margin-bottom:8px">
                <div style="max-width:80%;padding:8px 12px;border-radius:12px;font-size:13px;line-height:1.5;${isAdmin?'background:var(--p);color:white;border-bottom-right-radius:4px':'background:#E5E7EB;color:#374151;border-bottom-left-radius:4px'}">
                    ${!isAdmin?'<div style="font-size:10px;font-weight:700;opacity:0.7;margin-bottom:2px">'+m.sender_name+'</div>':''}
                    ${m.text}
                    <div style="font-size:9px;opacity:0.6;margin-top:4px;text-align:right">${new Date(m.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</div>
                </div>
            </div>`;
        }).join('');
        msgDiv.scrollTop=msgDiv.scrollHeight;
    }catch(e){msgDiv.innerHTML='<div style="text-align:center;color:#e74c3c;padding:20px">РћС€РёР±РєР° Р·Р°РіСЂСѓР·РєРё</div>';}
    // Hide reply if closed
    const replyArea=document.getElementById('supportReplyArea');
    if(replyArea) replyArea.style.display=t.status==='closed'?'none':'flex';
}
async function sendAdminReply(){
    const text=document.getElementById('supportReplyText')?.value?.trim();
    if(!text||!_currentSupportTicketId) return;
    try{
        const sess=JSON.parse(localStorage.getItem('kokonkoop_admin_legacy_session')||'{}');
        const adminName=sess.user?.display_name||sess.user?.username||'РђРґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂ';
        const msg=await _post('/api/support/tickets/'+_currentSupportTicketId+'/messages',{sender_type:'admin',sender_name:adminName,text});
        if(msg){
            document.getElementById('supportReplyText').value='';
            // Auto-set ticket to "in_progress" on first reply
            const ticket=adminSupportTickets.find(t=>t.id===_currentSupportTicketId);
            if(ticket&&ticket.status==='open'){
                try{await _patch('/api/admin/support/tickets/'+_currentSupportTicketId+'/status',{status:'in_progress'});}catch(e){}
                const idx=adminSupportTickets.findIndex(t=>t.id===_currentSupportTicketId);
                if(idx>=0) adminSupportTickets[idx].status='in_progress';
                renderSupportTicketsTable();
                updateSupportBadge();
            }
            openSupportTicket(_currentSupportTicketId);
            showAlert('РћС‚РІРµС‚ РѕС‚РїСЂР°РІР»РµРЅ');
        }
    }catch(e){showAlert('РћС€РёР±РєР° РѕС‚РїСЂР°РІРєРё','error');}
}
async function changeTicketStatus(status){
    if(!_currentSupportTicketId) return;
    try{
        await _patch('/api/admin/support/tickets/'+_currentSupportTicketId+'/status',{status});
        const idx=adminSupportTickets.findIndex(t=>t.id===_currentSupportTicketId);
        if(idx>=0) adminSupportTickets[idx].status=status;
        renderSupportTicketsTable();
        updateSupportBadge();
        closeModal('supportTicketModal');
        showAlert(status==='closed'?'РћР±СЂР°С‰РµРЅРёРµ Р·Р°РєСЂС‹С‚Рѕ':'РЎС‚Р°С‚СѓСЃ РѕР±РЅРѕРІР»С‘РЅ');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// PAYMENT TEMPLATES
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
let paymentTemplates=[];
async function loadPaymentTemplates(){
    try{
        paymentTemplates=await _api('/api/admin/payment-templates');
        renderPaymentTemplates();
    }catch(e){console.error(e);}
}
function renderPaymentTemplates(){
    const el=document.getElementById('paymentTemplatesList');
    if(!el) return;
    if(!paymentTemplates.length){el.innerHTML='<div style="text-align:center;color:#9CA3AF;padding:20px;font-size:13px">РќРµС‚ С€Р°Р±Р»РѕРЅРѕРІ РѕРїР»Р°С‚С‹. Р”РѕР±Р°РІСЊС‚Рµ РїРµСЂРІС‹Р№ С€Р°Р±Р»РѕРЅ.</div>';return;}
    el.innerHTML=paymentTemplates.map(t=>{
        const def=t.is_default?'<span style="background:#d4edda;color:#155724;font-size:10px;font-weight:700;padding:2px 8px;border-radius:10px;margin-left:6px">РџРѕ СѓРјРѕР»С‡Р°РЅРёСЋ</span>':'';
        const fields=[];
        if(t.bank_name) fields.push('<b>Р‘Р°РЅРє:</b> '+t.bank_name);
        if(t.recipient_name) fields.push('<b>РџРѕР»СѓС‡Р°С‚РµР»СЊ:</b> '+t.recipient_name);
        if(t.card_number) fields.push('<b>РљР°СЂС‚Р°:</b> '+t.card_number);
        if(t.phone_number) fields.push('<b>РўРµР»:</b> '+t.phone_number);
        if(t.account_number) fields.push('<b>РЎС‡С‘С‚:</b> '+t.account_number);
        if(t.bik) fields.push('<b>Р‘РРљ:</b> '+t.bik);
        if(t.inn) fields.push('<b>РРќРќ:</b> '+t.inn);
        return `<div style="display:flex;align-items:flex-start;gap:12px;padding:12px;border:1px solid #E5E7EB;border-radius:8px;margin-bottom:8px;background:white">
            <div style="flex:1;min-width:0">
                <div style="font-weight:700;font-size:14px;color:#1A1A2E">${t.name}${def}</div>
                <div style="font-size:12px;color:#6B7280;margin-top:4px;line-height:1.6">${fields.join(' &middot; ')}</div>
                ${t.extra_info?'<div style="font-size:11px;color:#9CA3AF;margin-top:2px">'+t.extra_info+'</div>':''}
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0">
                <button class="btn btn-secondary btn-sm" onclick="editPaymentTemplate(${t.id})" title="Р РµРґР°РєС‚РёСЂРѕРІР°С‚СЊ"><i class="fas fa-pen"></i></button>
                ${!t.is_default?'<button class="btn btn-secondary btn-sm" onclick="setDefaultTemplate('+t.id+')" title="РЎРґРµР»Р°С‚СЊ РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ"><i class="fas fa-star"></i></button>':''}
                <button class="btn btn-secondary btn-sm" onclick="deletePaymentTemplate(${t.id})" title="РЈРґР°Р»РёС‚СЊ" style="color:#e74c3c"><i class="fas fa-trash"></i></button>
            </div>
        </div>`;
    }).join('');
}
function showPaymentTemplateForm(){
    document.getElementById('ptEditId').value='';
    ['ptName','ptBank','ptRecipient','ptCard','ptPhone','ptAccount','ptBik','ptInn','ptExtra'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    document.getElementById('ptDefault').checked=false;
    document.getElementById('paymentTemplateForm').style.display='block';
}
function hidePaymentTemplateForm(){document.getElementById('paymentTemplateForm').style.display='none';}
function editPaymentTemplate(id){
    const t=paymentTemplates.find(x=>x.id===id);
    if(!t) return;
    document.getElementById('ptEditId').value=t.id;
    document.getElementById('ptName').value=t.name||'';
    document.getElementById('ptBank').value=t.bank_name||'';
    document.getElementById('ptRecipient').value=t.recipient_name||'';
    document.getElementById('ptCard').value=t.card_number||'';
    document.getElementById('ptPhone').value=t.phone_number||'';
    document.getElementById('ptAccount').value=t.account_number||'';
    document.getElementById('ptBik').value=t.bik||'';
    document.getElementById('ptInn').value=t.inn||'';
    document.getElementById('ptExtra').value=t.extra_info||'';
    document.getElementById('ptDefault').checked=!!t.is_default;
    document.getElementById('paymentTemplateForm').style.display='block';
}
async function savePaymentTemplate(){
    const editId=document.getElementById('ptEditId').value;
    const data={
        name:document.getElementById('ptName').value.trim(),
        bank_name:document.getElementById('ptBank').value.trim(),
        recipient_name:document.getElementById('ptRecipient').value.trim(),
        card_number:document.getElementById('ptCard').value.trim(),
        phone_number:document.getElementById('ptPhone').value.trim(),
        account_number:document.getElementById('ptAccount').value.trim(),
        bik:document.getElementById('ptBik').value.trim(),
        inn:document.getElementById('ptInn').value.trim(),
        extra_info:document.getElementById('ptExtra').value.trim(),
        is_default:document.getElementById('ptDefault').checked
    };
    if(!data.name){showAlert('РЈРєР°Р¶РёС‚Рµ РЅР°Р·РІР°РЅРёРµ С€Р°Р±Р»РѕРЅР°','error');return;}
    try{
        if(editId){
            await _api('/api/admin/payment-templates/'+editId,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
            showAlert('РЁР°Р±Р»РѕРЅ РѕР±РЅРѕРІР»С‘РЅ');
        }else{
            await _api('/api/admin/payment-templates',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
            showAlert('РЁР°Р±Р»РѕРЅ СЃРѕР·РґР°РЅ');
        }
        hidePaymentTemplateForm();
        loadPaymentTemplates();
    }catch(e){showAlert('РћС€РёР±РєР° СЃРѕС…СЂР°РЅРµРЅРёСЏ','error');}
}
async function deletePaymentTemplate(id){
    if(!confirm('РЈРґР°Р»РёС‚СЊ СЌС‚РѕС‚ С€Р°Р±Р»РѕРЅ РѕРїР»Р°С‚С‹?')) return;
    try{
        await _del('/api/admin/payment-templates/'+id);
        showAlert('РЁР°Р±Р»РѕРЅ СѓРґР°Р»С‘РЅ');
        loadPaymentTemplates();
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function setDefaultTemplate(id){
    try{
        await _api('/api/admin/payment-templates/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({is_default:true})});
        showAlert('РЁР°Р±Р»РѕРЅ РЅР°Р·РЅР°С‡РµРЅ РїРѕ СѓРјРѕР»С‡Р°РЅРёСЋ');
        loadPaymentTemplates();
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// FORUM MODERATION (chat-like view, РћР±С‰РёР№ + РЎРѕС†РёР°Р»СЊРЅС‹Р№ only)
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
let adminForums=[];
let _modForumId=null;
let _modForumPollTimer=null;
const MOD_FORUM_KEYS=['general','social'];

async function loadAdminForums(){
    try{
        adminForums=await _api('/api/admin/forums');
        // Auto-select first moderable forum
        if(!_modForumId){
            const gen=adminForums.find(f=>(f.address_key||'').toLowerCase()==='general');
            if(gen) switchModForum('general');
        }
    }catch(e){console.error(e);}
}

async function switchModForum(key){
    // Update button styles
    ['forumTabGeneral','forumTabSocial','forumTabVipGeneral','forumTabVipSocial'].forEach(id=>{
        const el=document.getElementById(id);if(!el)return;
        const k=id.replace('forumTab','').replace(/([A-Z])/g,'_$1').toLowerCase().replace(/^_/,'');
        el.style.background=k===key?'var(--g)':'';
        el.style.color=k===key?'white':'';
    });
    // Ensure forums are loaded before switching
    if(!adminForums||!adminForums.length){
        try{adminForums=await _api('/api/admin/forums');}catch(e){}
    }
    let forum=adminForums.find(f=>(f.address_key||'').toLowerCase()===key);
    if(!forum){
        // Reload forums in case they were just auto-created
        try{adminForums=await _api('/api/admin/forums');}catch(e){}
        forum=adminForums.find(f=>(f.address_key||'').toLowerCase()===key);
    }
    if(!forum){
        document.getElementById('modForumChat').innerHTML='<div style="text-align:center;color:#9CA3AF;padding:40px;font-size:14px">Р¤РѕСЂСѓРј РЅРµ РЅР°Р№РґРµРЅ. РџРѕРїСЂРѕР±СѓР№С‚Рµ РѕР±РЅРѕРІРёС‚СЊ СЃС‚СЂР°РЅРёС†Сѓ.</div>';
        _modForumId=null;
        return;
    }
    _modForumId=forum.id;
    loadModForumMessages();
    // Start real-time polling
    if(_modForumPollTimer) clearInterval(_modForumPollTimer);
    _modForumPollTimer=setInterval(loadModForumMessages,5000);
}

async function loadModForumMessages(){
    if(!_modForumId) return;
    const chat=document.getElementById('modForumChat');
    if(!chat) return;
    const wasAtBottom=chat.scrollTop+chat.clientHeight>=chat.scrollHeight-30;
    try{
        const posts=await _api('/api/admin/forums/'+_modForumId+'/posts');
        if(!posts.length){chat.innerHTML='<div style="text-align:center;color:#9CA3AF;padding:40px;font-size:14px">РќРµС‚ СЃРѕРѕР±С‰РµРЅРёР№ РІ СЌС‚РѕРј С„РѕСЂСѓРјРµ</div>';return;}
        chat.innerHTML=posts.map(p=>{
            const time=new Date(p.created_at).toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
            const initials=(p.user_name||'?').split(' ').map(w=>w[0]||'').join('').substring(0,2).toUpperCase();
            return `<div style="display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-radius:12px;background:white;border:1px solid #E5E7EB;transition:background .15s" onmouseenter="this.style.background='#f0fdf4'" onmouseleave="this.style.background='white'">
                <div style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#2E7D32,#43A047);display:flex;align-items:center;justify-content:center;color:white;font-size:12px;font-weight:700;flex-shrink:0">${initials}</div>
                <div style="flex:1;min-width:0">
                    <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px">
                        <span style="font-weight:700;font-size:13px;color:#1A1A2E">${p.user_name||'РђРЅРѕРЅРёРј'}</span>
                        <span style="font-size:11px;color:#9CA3AF">${time}</span>
                    </div>
                    <div style="font-size:13px;color:#374151;line-height:1.5;word-break:break-word">${(p.text||'').replace(/</g,'&lt;').replace(/>/g,'&gt;')}</div>
                </div>
                <button onclick="deleteModForumPost(${p.id})" style="background:none;border:none;color:#e74c3c;cursor:pointer;opacity:.4;padding:4px;border-radius:6px;transition:all .15s;flex-shrink:0" onmouseenter="this.style.opacity='1';this.style.background='#fee2e2'" onmouseleave="this.style.opacity='.4';this.style.background='none'" title="РЈРґР°Р»РёС‚СЊ СЃРѕРѕР±С‰РµРЅРёРµ"><i class="fas fa-trash" style="font-size:12px"></i></button>
            </div>`;
        }).join('');
        if(wasAtBottom) chat.scrollTop=chat.scrollHeight;
    }catch(e){chat.innerHTML='<div style="text-align:center;color:#e74c3c;padding:40px">РћС€РёР±РєР° Р·Р°РіСЂСѓР·РєРё</div>';}
}

async function deleteModForumPost(pid){
    if(!confirm('РЈРґР°Р»РёС‚СЊ СЌС‚Рѕ СЃРѕРѕР±С‰РµРЅРёРµ?')) return;
    try{
        await _del('/api/admin/forums/posts/'+pid);
        showAlert('РЎРѕРѕР±С‰РµРЅРёРµ СѓРґР°Р»РµРЅРѕ');
        loadModForumMessages();
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// VIP ORDERS (separate tab)
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
let adminVipOrders=[];
async function loadVipOrders(){
    try{
        adminVipOrders=await _api('/api/admin/vip/orders');
        renderVipOrdersTable();
    }catch(e){console.error(e);}
}
function renderVipOrdersTable(){
    const tbody=document.getElementById('vipOrdersTableBody');
    if(!tbody)return;
    if(!adminVipOrders.length){tbody.innerHTML='<tr><td colspan="7" style="text-align:center;padding:20px;color:#9CA3AF">РќРµС‚ VIP Р·Р°РєР°Р·РѕРІ</td></tr>';return;}
    const statusMap={new:'рџ†• РќРѕРІС‹Р№',processing:'вЏі Р’ РѕР±СЂР°Р±РѕС‚РєРµ',done:'вњ… Р’С‹РїРѕР»РЅРµРЅ',cancelled:'вќЊ РћС‚РјРµРЅС‘РЅ'};
    tbody.innerHTML=adminVipOrders.map(o=>`<tr>
        <td>${o.id}</td>
        <td>${o.full_name||'вЂ”'}</td>
        <td>${o.phone||'вЂ”'}</td>
        <td><b>${Number(o.total||0).toLocaleString('ru-RU')} в‚Ѕ</b></td>
        <td>
            <select onchange="updateVipOrderStatus(${o.id},this.value)" style="padding:4px 8px;border:1px solid #E5E7EB;border-radius:6px;font-size:12px">
                <option value="new" ${o.status==='new'?'selected':''}>рџ†• РќРѕРІС‹Р№</option>
                <option value="processing" ${o.status==='processing'?'selected':''}>вЏі Р’ РѕР±СЂР°Р±РѕС‚РєРµ</option>
                <option value="done" ${o.status==='done'?'selected':''}>вњ… Р’С‹РїРѕР»РЅРµРЅ</option>
                <option value="cancelled" ${o.status==='cancelled'?'selected':''}>вќЊ РћС‚РјРµРЅС‘РЅ</option>
            </select>
        </td>
        <td>${new Date(o.created_at).toLocaleDateString('ru-RU')}</td>
        <td><button class="btn btn-danger btn-sm" onclick="if(confirm('РЈРґР°Р»РёС‚СЊ VIP Р·Р°РєР°Р·?'))deleteVipOrder(${o.id})"><i class="fas fa-trash"></i></button></td>
    </tr>`).join('');
}
async function updateVipOrderStatus(id,status){
    try{
        await _patch('/api/admin/vip/orders/'+id,{status});
        const idx=adminVipOrders.findIndex(o=>o.id===id);
        if(idx>=0) adminVipOrders[idx].status=status;
        showAlert('РЎС‚Р°С‚СѓСЃ РѕР±РЅРѕРІР»С‘РЅ');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}
async function deleteVipOrder(id){
    try{
        await _del('/api/admin/vip/orders/'+id);
        adminVipOrders=adminVipOrders.filter(o=>o.id!==id);
        renderVipOrdersTable();
        showAlert('VIP Р·Р°РєР°Р· СѓРґР°Р»С‘РЅ');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// VIP USERS (separate tab)
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
function renderVipUsersTable(){
    const tbody=document.getElementById('vipUsersTableBody');
    if(!tbody)return;
    const search=(document.getElementById('searchVipUser')?.value||'').toLowerCase();
    const filtered=adminUsers.filter(u=>{
        if(search&&!((u.full_name||'').toLowerCase().includes(search)||(u.phone||'').includes(search)))return false;
        return true;
    });
    if(!filtered.length){tbody.innerHTML='<tr><td colspan="5" style="text-align:center;padding:20px;color:#9CA3AF">РќРµС‚ РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№</td></tr>';return;}
    tbody.innerHTML=filtered.map(u=>`<tr>
        <td>${u.id}</td>
        <td>${u.full_name||'вЂ”'}</td>
        <td>${u.phone||'вЂ”'}</td>
        <td>${u.is_vip?'<span style="color:#B48200;font-weight:700">рџ‘‘ VIP</span>':'<span style="color:#9CA3AF">вЂ”</span>'}</td>
        <td><button class="btn ${u.is_vip?'btn-danger':'btn-primary'} btn-sm" onclick="toggleVipUserStatus(${u.id},${!u.is_vip})">${u.is_vip?'РЎРЅСЏС‚СЊ VIP':'Р”Р°С‚СЊ VIP'}</button></td>
    </tr>`).join('');
}
function filterVipUsers(){renderVipUsersTable();}
async function toggleVipUserStatus(uid,makeVip){
    try{
        await _patch('/api/admin/users/'+uid+'/vip',{is_vip:makeVip});
        const idx=adminUsers.findIndex(u=>u.id===uid);
        if(idx>=0) adminUsers[idx].is_vip=makeVip;
        renderVipUsersTable();
        showAlert(makeVip?'VIP СЃС‚Р°С‚СѓСЃ РїСЂРёСЃРІРѕРµРЅ':'VIP СЃС‚Р°С‚СѓСЃ СЃРЅСЏС‚');
    }catch(e){showAlert('РћС€РёР±РєР°','error');}
}

// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// SECTION-AWARE TAB INIT
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// Override initTabs to handle section-based tab switching
function initSectionTabs(){
    document.querySelectorAll('.section-tabs .tab-btn').forEach(btn=>{
        btn.addEventListener('click',function(){
            const tabsContainer=this.closest('.section-tabs');
            tabsContainer.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
            this.classList.add('active');
            document.querySelectorAll('.tab-content').forEach(el=>el.classList.remove('active'));
            const tabEl=document.getElementById('tab-'+this.dataset.tab);
            if(tabEl) tabEl.classList.add('active');
            // Load data for specific tabs on activation
            if(this.dataset.tab==='forum-mod') loadAdminForums();
            if(this.dataset.tab==='orders') loadPaymentTemplates();
            if(this.dataset.tab==='vip-orders'){loadVipOrders();loadVipPaymentTemplates();}
            if(this.dataset.tab==='vip-categories'){renderVipCategoriesTable();renderVipSubcategoriesTable();}
            if(this.dataset.tab==='vip-suppliers') renderVipSuppliersTable();
            if(this.dataset.tab==='vip-users') renderVipUsersTable();
        });
    });
}
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
// TG ADMIN CHAT IDS
// в•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђв•ђ
let _tgAdminIds=[];
async function loadTgAdminChatIds(){
    try{
        const settings=await _api('/api/settings');
        const raw=settings.telegram_admin_chat_ids||'';
        _tgAdminIds=raw.split(',').map(s=>s.trim()).filter(Boolean);
        document.getElementById('tgAdminChatIds').value=raw;
        renderTgAdminList();
    }catch(e){}
}
function renderTgAdminList(){
    const container=document.getElementById('tgAdminList');
    if(!container) return;
    if(!_tgAdminIds.length){container.innerHTML='<span style="color:#9CA3AF;font-size:13px">РќРµС‚ РґРѕР±Р°РІР»РµРЅРЅС‹С… Р°РґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂРѕРІ</span>';return;}
    container.innerHTML=_tgAdminIds.map(id=>`<span style="display:inline-flex;align-items:center;gap:6px;padding:6px 12px;background:#f0fdf4;border:1px solid #a7f3d0;border-radius:8px;font-size:13px;font-weight:600;color:#065f46"><i class="fab fa-telegram" style="color:#2CA5E0"></i>${id}<button onclick="removeTgAdmin('${id}')" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:14px;padding:0 2px;line-height:1" title="РЈРґР°Р»РёС‚СЊ"><i class="fas fa-times"></i></button></span>`).join('');
}
async function _saveTgAdminIds(){
    const val=_tgAdminIds.join(', ');
    document.getElementById('tgAdminChatIds').value=val;
    try{await _patch('/api/admin/settings',{telegram_admin_chat_ids:val});}catch(e){showAlert('РћС€РёР±РєР° СЃРѕС…СЂР°РЅРµРЅРёСЏ','error');}
}
async function addTgAdmin(){
    const input=document.getElementById('tgAdminNewId');
    const id=(input?.value||'').trim();
    if(!id||!/^\d+$/.test(id)){showAlert('Р’РІРµРґРёС‚Рµ С‡РёСЃР»РѕРІРѕР№ Chat ID','error');return;}
    if(_tgAdminIds.includes(id)){showAlert('Р­С‚РѕС‚ ID СѓР¶Рµ РґРѕР±Р°РІР»РµРЅ','error');return;}
    _tgAdminIds.push(id);
    renderTgAdminList();
    await _saveTgAdminIds();
    input.value='';
    showAlert('РђРґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂ РґРѕР±Р°РІР»РµРЅ. Р‘РѕС‚ РїРѕРґС…РІР°С‚РёС‚ РёР·РјРµРЅРµРЅРёСЏ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё.');
}
async function removeTgAdmin(id){
    _tgAdminIds=_tgAdminIds.filter(x=>x!==id);
    renderTgAdminList();
    await _saveTgAdminIds();
    showAlert('РђРґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂ СѓРґР°Р»С‘РЅ');
}

// Call initSectionTabs after DOM is ready
document.addEventListener('DOMContentLoaded',initSectionTabs);
// Also call when entering a section
const _origInitTabs=typeof initTabs==='function'?initTabs:null;
if(_origInitTabs){
    const __wrappedInitTabs=initTabs;
    initTabs=function(){
        __wrappedInitTabs();
        initSectionTabs();
    };
}