/* Core: config, language, helpers, local cache, offline outbox, sign-in, staff PIN. */
const MODE = window.APP_MODE === 'till' ? 'till' : 'manager';
const CFG = {
  url: 'https://fvwoveujcwpnzmikysnw.supabase.co',
  key: 'sb_publishable_-0A2NK4P93avft3s6RmP4Q_eSDDUAa_',
};
const sb = supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true } });

/* ---------- language ---------- */
const T = {
  sell:['بيع','Sell'], sales:['المبيعات','Sales'], returns:['مرتجع','Return'], exchange:['استبدال','Exchange'], shift:['الوردية','Shift'],
  stock:['المخزون','Stock'], purchases:['المشتريات','Purchases'], offers:['العروض','Offers'], products:['الأصناف','Items'],
  reports:['التقارير','Reports'], customers:['العملاء','Customers'], staff:['الموظفين','Staff'], settings:['الإعدادات','Settings'],
  search:['ابحث بالاسم أو امسح الباركود…','Search by name or scan a barcode…'], all:['الكل','All'],
  total:['الإجمالي','Total'], subtotal:['قبل الخصم','Subtotal'], discount:['الخصم','Discount'], cash:['كاش','Cash'], instapay:['إنستاباي','InstaPay'],
  paid:['المدفوع','Paid'], change:['الباقي','Change'], pay:['دفع وحفظ','Pay & save'], hold:['تعليق','Hold'], clear:['مسح','Clear'],
  emptyCart:['السلة فاضية — اختار صنف أو امسح باركود','Cart is empty — tap an item or scan a barcode'],
  customer:['العميل','Customer'], phone:['رقم الموبايل','Phone'], points:['نقاط','Points'], usePoints:['استخدم النقاط','Use points'],
  saved:['تم الحفظ','Saved'], offline:['بدون إنترنت','Offline'], online:['متصل','Online'], pending:['في الانتظار','pending'],
  signIn:['تسجيل الدخول','Sign in'], email:['الإيميل','Email'], password:['كلمة السر','Password'],
  enterPin:['اكتب الرقم السري','Enter your PIN'], wrongPin:['الرقم السري غلط','Wrong PIN'], lock:['قفل','Lock'],
  returnTitle:['مرتجع: امسح الصنف اللي راجع','Return: scan the item coming back'], refund:['المبلغ اللي يرجع للعميل','Money to give back'],
  saveReturn:['حفظ المرتجع','Save return'], exchangeIn:['راجع من العميل','Coming back'], exchangeOut:['بياخده بدلاً منه','Taking instead'],
  customerPays:['العميل يدفع','Customer pays'], giveBack:['ارجع للعميل','Give back'], noDiff:['مفيش فرق','No difference'],
  saveExchange:['حفظ الاستبدال','Save exchange'], addTo:['إضافة إلى','Add to'],
  openShift:['فتح وردية','Open shift'], closeShift:['قفل الوردية','Close shift'], openingCash:['فلوس أول الوردية','Opening cash'],
  expected:['المفروض في الدرج','Expected in drawer'], counted:['المعدود فعلاً','Counted'], difference:['الفرق','Difference'],
  expense:['مصروف','Expense'], income:['إيراد آخر','Other income'], reason:['السبب','Reason'], amount:['المبلغ','Amount'],
  save:['حفظ','Save'], cancel:['إلغاء','Cancel'], edit:['تعديل','Edit'], add:['إضافة','Add'], del:['حذف','Delete'], close:['إغلاق','Close'],
  name:['الاسم','Name'], price:['السعر','Price'], cost:['التكلفة','Cost'], barcode:['الباركود','Barcode'], category:['القسم','Category'],
  supplier:['المورد','Supplier'], unit:['الوحدة','Unit'], piece:['قطعة','Piece'], kg:['كيلو','Kg'], ppc:['قطع في الكرتونة','Pieces per carton'],
  minStock:['أقل كمية','Minimum stock'], stockQty:['المخزون','Stock'], cartons:['كراتين','Cartons'], pieces:['قطع','Pieces'],
  noCostWarn:['بدون تكلفة','No cost'], weightTitle:['بيع بالوزن','Sell by weight'], grams:['جرام','Grams'], byPrice:['بالسعر (جنيه)','By price (EGP)'],
  options:['الاختيارات','Options'], print:['طباعة إيصال','Print receipt'], logout:['خروج من الجهاز','Sign this till out'],
  today:['النهارده','Today'], lang:['English','عربي'], sync:['مزامنة','Sync'], device:['اسم الجهاز','Device name'],
  notAllowed:['الصلاحية دي للمالك بس','Only the owner can do this'], needShift:['افتح وردية الأول','Open a shift first'],
};
let LANG = localStorage.getItem('lang') || 'ar';
const t = k => (T[k] ? T[k][LANG === 'ar' ? 0 : 1] : k);
const L = (ar, en) => (LANG === 'ar' ? ar : en);
function setLang(l){ LANG = l; localStorage.setItem('lang', l); document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; }
setLang(LANG);

/* ---------- helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const r2 = n => Math.round((+n || 0) * 100) / 100;
const money = n => { const v = r2(n); return (Number.isInteger(v) ? v.toString() : v.toFixed(2)) + L(' ج',' EGP'); };
const qtyFmt = (q, unit) => unit === 'kg' ? (q >= 1 ? r2(q) + L(' ك',' kg') : Math.round(q * 1000) + L(' جم',' g')) : String(r2(q));
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === 'x' ? r : (r&3|8)).toString(16); }));
const localDate = (d = new Date()) => { const z = n => String(n).padStart(2,'0'); return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`; };
const startOfDay = d => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const timeFmt = iso => new Date(iso).toLocaleString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle:'short', timeStyle:'short' });
// Arabic-friendly search: ignore hamza forms, taa marbuta, alef maqsura, diacritics, case.
const norm = s => String(s || '').toLowerCase()
  .replace(/[ً-ْـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
async function sha(s){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('elm-pos:' + s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join(''); }

function toast(msg, err){ const el = $('#toast'); el.textContent = msg; el.className = 'toast' + (err ? ' err' : ''); el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => el.hidden = true, err ? 4500 : 2200); }

function modal(html, { wide = false, onClose } = {}){
  const root = $('#modalRoot');
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog">${html}</div>`;
  root.appendChild(bg);
  const close = () => { bg.remove(); onClose && onClose(); };
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  bg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  const first = bg.querySelector('[autofocus]') || bg.querySelector('input,select,button');
  setTimeout(() => first && first.focus(), 30);
  return { el: bg.firstElementChild, close };
}
function confirmBox(msg, okText){
  return new Promise(res => {
    const m = modal(`<h3>${esc(msg)}</h3><div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${esc(okText || t('save'))}</button></div>`, { onClose: () => res(false) });
    m.el.querySelector('[data-ok]').onclick = () => { res(true); m.close(); };
    m.el.querySelector('[data-x]').onclick = () => m.close();
  });
}
function askNumber(title, { value = '', step = 'any' } = {}){
  return new Promise(res => {
    const m = modal(`<h3>${esc(title)}</h3><input type="number" inputmode="decimal" step="${step}" value="${esc(value)}" autofocus>
      <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`, { onClose: () => res(null) });
    const inp = m.el.querySelector('input');
    const ok = () => { const v = parseFloat(inp.value); if (isNaN(v)) return; res(v); m.close(); };
    m.el.querySelector('[data-ok]').onclick = ok; inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
    m.el.querySelector('[data-x]').onclick = () => m.close();
  });
}
function downloadFile(name, text, type = 'text/csv'){
  const blob = new Blob(['﻿' + text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const csvRow = arr => arr.map(v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s; }).join(',');
function parseCSV(text){
  const rows = []; let row = [], cur = '', q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++){
    const c = text[i];
    if (q){ if (c === '"'){ if (text[i+1] === '"'){ cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ','){ row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r'){ if (c === '\r' && text[i+1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length){ row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

/* ---------- local cache (works offline) ---------- */
const store = {
  get(k, d){ try { const v = localStorage.getItem('pos.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v){ try { localStorage.setItem('pos.' + k, JSON.stringify(v)); } catch (e) { console.warn('storage full?', e); } },
};
const S = {   // app state
  products: store.get('products', []), categories: store.get('categories', []), suppliers: store.get('suppliers', []),
  offers: store.get('offers', []), options: store.get('options', []), recipes: store.get('recipes', []),
  staff: store.get('staff', []), settings: store.get('settings', {}),
  user: null,                 // signed-in staff member {id,name,role}
  shift: store.get('shift', null),
  device: store.get('device', ''),
  online: navigator.onLine,
};
const isOwner = () => S.user && S.user.role === 'owner';
const prodById = id => S.products.find(p => p.id === id);
const catName = c => c ? (LANG === 'ar' ? c.name_ar : (c.name_en || c.name_ar)) : '';
const pName = p => p ? (LANG === 'ar' ? p.name_ar : (p.name_en || p.name_ar)) : '';

async function fetchAll(table, select = '*', build){
  let out = [], from = 0; const size = 1000;
  for (;;){
    let q = sb.from(table).select(select).range(from, from + size - 1);
    if (build) q = build(q);
    const { data, error } = await q; if (error) throw error;
    out = out.concat(data); if (data.length < size) break; from += size;
  }
  return out;
}
async function refreshData(){
  const [products, categories, suppliers, offers, options, recipes, staff, settings] = await Promise.all([
    fetchAll('products', '*', q => q.order('name_ar')), fetchAll('categories', '*', q => q.order('sort')), fetchAll('suppliers', '*', q => q.order('name')),
    fetchAll('offers'), fetchAll('product_options', '*', q => q.order('sort')), fetchAll('recipes'), fetchAll('staff', 'id,name,role,active,pin_hash'),
    fetchAll('settings'),
  ]);
  Object.assign(S, { products, categories, suppliers, offers, options, recipes, staff, settings: Object.fromEntries(settings.map(s => [s.key, s.value])) });
  for (const k of ['products','categories','suppliers','offers','options','recipes','staff','settings']) store.set(k, S[k]);
  S.lastRefresh = Date.now();
}

/* ---------- offline outbox: every write goes through here ---------- */
let outbox = store.get('outbox', []);
function queue(op){ outbox.push({ ...op, qid: uuid(), at: new Date().toISOString() }); store.set('outbox', outbox); updateNetPill(); flush(); }
let flushing = false;
async function flush(){
  if (flushing || !outbox.length) return; flushing = true;
  try {
    while (outbox.length){
      const op = outbox[0]; let res;
      if (op.type === 'rpc') res = await sb.rpc(op.name, op.args);
      else if (op.type === 'insert') res = await sb.from(op.table).insert(op.row);
      else if (op.type === 'upsert') res = await sb.from(op.table).upsert(op.row);
      else if (op.type === 'update') res = await sb.from(op.table).update(op.row).eq('id', op.id);
      if (res.error){
        const msg = res.error.message || '';
        const network = /fetch|network|Failed|timeout/i.test(msg) || res.error.code === '' || res.status === 0;
        if (network){ S.online = false; break; }
        if (/duplicate key/i.test(msg)){ outbox.shift(); store.set('outbox', outbox); continue; }
        console.error('Outbox op failed, kept aside', op, res.error);
        const bad = store.get('failed', []); bad.push({ op, error: msg }); store.set('failed', bad);
        outbox.shift(); store.set('outbox', outbox); toast(L('عملية لم تُحفظ: ','Not saved: ') + msg, true); continue;
      }
      S.online = true; outbox.shift(); store.set('outbox', outbox);
    }
  } catch (e) { S.online = false; }
  flushing = false; updateNetPill();
}
setInterval(flush, 15000);
window.addEventListener('online', () => { S.online = true; flush(); });
window.addEventListener('offline', () => { S.online = false; updateNetPill(); });
function updateNetPill(){
  const el = $('#netPill'); if (!el) return;
  const n = outbox.length, on = S.online && navigator.onLine;
  el.innerHTML = `<span><span class="dot ${on ? '' : 'off'}"></span>${on ? t('online') : t('offline')}${n ? ` · ${n} ${t('pending')}` : ''}</span>`;
}

/* The drawer always keeps the same float (1000 EGP). A shift opens by itself with it; nobody types it. */
const cashFloat = () => +((S.settings.store || {}).cash_float ?? 1000);
function ensureShift(){
  if (MODE !== 'till' || S.shift || !S.user) return;
  const sh = { id: uuid(), staff_id: S.user.id, device: S.device, opened_at: new Date().toISOString(), opening_cash: cashFloat() };
  queue({ type:'insert', table:'shifts', row: sh }); S.shift = { ...sh, staff_name: S.user.name }; store.set('shift', S.shift);
  logAct('shift_open', {});
}
function logAct(action, details){ queue({ type:'insert', table:'activity_log', row:{ staff_id: S.user?.id || null, device: S.device, action, details } }); }

/* ---------- sign-in (once per till) ---------- */
function renderLogin(msg){
  $('#app').innerHTML = `<div class="center"><div class="app-title">POS</div>
    <form class="card login" id="loginForm"><h2>${t('signIn')}</h2>
    <p class="muted" style="margin:0">${L('مرة واحدة لكل جهاز. بعد كده كل موظف يدخل برقمه السري.','Once per till. After that each person uses their PIN.')}</p>
    <label>${t('email')}<input type="email" id="lgEmail" required autocomplete="username"></label>
    <label>${t('password')}<input type="password" id="lgPass" required autocomplete="current-password"></label>
    <label>${t('device')}<input id="lgDev" value="${esc(S.device || '')}" placeholder="${MODE === 'till' ? L('كاشير الكمبيوتر','PC till') : L('موبايل المدير','Manager phone')}"></label>
    <button class="btn">${t('signIn')}</button><div class="muted" id="lgMsg">${esc(msg || '')}</div>
    <button type="button" class="btn alt sm" id="lgLang">${t('lang')}</button></form></div>`;
  $('#lgLang').onclick = () => { setLang(LANG === 'ar' ? 'en' : 'ar'); renderLogin(); };
  $('#loginForm').onsubmit = async e => {
    e.preventDefault(); $('#lgMsg').textContent = '…';
    const { error } = await sb.auth.signInWithPassword({ email: $('#lgEmail').value.trim(), password: $('#lgPass').value });
    if (error) { $('#lgMsg').textContent = error.message; return; }
    S.device = $('#lgDev').value.trim() || 'till'; store.set('device', S.device);
    boot();
  };
}

/* ---------- staff PIN ---------- */
function renderPin(){
  const staff = S.staff.filter(s => s.active && (MODE === 'till' || s.role === 'owner'));   // manager web: owners only
  if (!staff.length) return renderFirstOwner();
  let pick = store.get('lastStaff', staff[0].id); if (!staff.find(s => s.id === pick)) pick = staff[0].id;
  let pin = '';
  $('#app').innerHTML = `<div class="center"><div class="app-title">POS</div>
    <div class="staff-pick">${staff.map(s => `<button data-s="${s.id}" class="${s.id === pick ? 'on' : ''}">${esc(s.name)}</button>`).join('')}</div>
    <div class="muted">${t('enterPin')}</div><div class="pin-dots" id="dots"></div>
    <div class="pinpad">${[1,2,3,4,5,6,7,8,9,'⌫',0,'✓'].map(k => `<button data-k="${k}">${k}</button>`).join('')}</div>
    <div class="muted" id="pinMsg"></div></div>`;
  const dots = () => $('#dots').textContent = '•'.repeat(pin.length);
  $$('.staff-pick button').forEach(b => b.onclick = () => { pick = b.dataset.s; $$('.staff-pick button').forEach(x => x.classList.toggle('on', x === b)); });
  const go = async () => {
    const s = staff.find(x => x.id === pick); if (!s) return;
    if ((await sha(pin)) === s.pin_hash){ S.user = { id:s.id, name:s.name, role:s.role }; store.set('lastStaff', s.id); logAct('login', { app: MODE }); if (MODE === 'till') ensureShift(); renderShell(); }
    else { $('#pinMsg').textContent = t('wrongPin'); pin = ''; dots(); }
  };
  const press = k => { if (k === '⌫') pin = pin.slice(0,-1); else if (k === '✓') return go(); else if (pin.length < 8) pin += k; dots(); if (pin.length >= 4 && pin.length === (store.get('pinLen.' + pick, 0))) go(); };
  $$('.pinpad button').forEach(b => b.onclick = () => press(b.dataset.k));
  document.onkeydown = e => { if (!$('.pinpad')) return; if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); else if (e.key === 'Enter') press('✓'); };
}
function renderFirstOwner(){
  $('#app').innerHTML = `<div class="center"><form class="card login" id="ownForm"><h2>${L('أول مرة: حساب المالك','First time: owner account')}</h2>
    <label>${t('name')}<input id="owName" required value="Akmal"></label>
    <label>${L('رقم سري (4 أرقام أو أكثر)','PIN (4+ digits)')}<input id="owPin" inputmode="numeric" pattern="\\d{4,8}" required></label>
    <button class="btn">${t('save')}</button><div id="owMsg" class="muted"></div></form></div>`;
  $('#ownForm').onsubmit = async e => {
    e.preventDefault();
    const { data, error } = await sb.from('staff').insert({ name: $('#owName').value.trim(), role:'owner', pin_hash: await sha($('#owPin').value) }).select().single();
    if (error) { $('#owMsg').textContent = error.message; return; }
    S.staff = [data]; store.set('staff', S.staff); renderPin();
  };
}
