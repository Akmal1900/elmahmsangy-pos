/* Core: config, language, helpers, local cache, offline outbox, sign-in, staff PIN. */
const MODE = window.APP_MODE === 'till' ? 'till' : 'manager';
const CFG = {
  url: 'https://fvwoveujcwpnzmikysnw.supabase.co',
  key: 'sb_publishable_-0A2NK4P93avft3s6RmP4Q_eSDDUAa_',
};
// The manager counts the questions still waiting for an answer, so a page that is redrawn is shown only when it is complete (see steady below).
const NET = { seq: 0, open: new Set() };
const netFetch = async (...a) => {
  const id = ++NET.seq, done = () => NET.open.delete(id); NET.open.add(id);
  try { const r = await fetch(...a), text = r.text.bind(r); let read = false; r.text = () => { read = true; return text().finally(done); }; setTimeout(() => read || done(), 50); return r; }
  catch (e) { done(); throw e; }
};
const sb = supabase.createClient(CFG.url, CFG.key, { auth: { persistSession: true, autoRefreshToken: true }, ...(MODE === 'manager' ? { global: { fetch: netFetch } } : {}) });

/* ---------- language ---------- */
const T = {
  owners:['الملاك','Owners'], sell:['بيع','Sell'], sales:['المبيعات','Sales'], returns:['مرتجع','Return'], exchange:['استبدال','Exchange'], shift:['الوردية','Shift'],
  stock:['المخزون','Stock'], purchases:['المشتريات','Purchases'], offers:['العروض','Offers'], products:['الأصناف','Items'],
  reports:['التقارير','Reports'], customers:['العملاء','Customers'], staff:['الموظفين','Staff'], settings:['الإعدادات','Settings'], workers:['العمال','Workers'], month:['الشهر','Month'], money:['الإنستاباي والكاش','InstaPay & cash'], delete:['مسح','Delete'],
  search:['ابحث بالاسم أو امسح الباركود…','Search by name or scan a barcode…'], all:['الكل','All'],
  total:['الإجمالي','Total'], subtotal:['قبل الخصم','Subtotal'], discount:['الخصم','Discount'], cash:['كاش','Cash'], instapay:['إنستاباي','InstaPay'],
  paid:['المدفوع','Paid'], change:['الباقي','Change'], pay:['دفع وحفظ','Pay & save'], hold:['تعليق','Hold'], clear:['مسح','Clear'],
  emptyCart:['السلة فاضية — اختار صنف أو امسح باركود','Cart is empty — tap an item or scan a barcode'],
  customer:['العميل','Customer'], phone:['رقم الموبايل','Phone'], points:['نقاط','Points'], usePoints:['استخدم النقاط','Use points'],
  saved:['تم الحفظ','Saved'], offline:['بدون إنترنت','Offline'], online:['متصل','Online'], pending:['في الانتظار','pending'],
  signIn:['تسجيل الدخول','Sign in'], email:['الإيميل','Email'], password:['كلمة السر','Password'],
  lock:['خروج','Sign out'],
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
  options:['الاختيارات','Options'], print:['طباعة إيصال','Print receipt'], logout:['خروج','Sign out'],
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
const UNITS = { piece: ['قطعة','Piece'], kg: ['كيلو','Kg'], g: ['جرام','Gram'], l: ['لتر','Litre'], ml: ['مللي','ml'], pack: ['علبة / باكو','Pack'] };
const unitLbl = u => L(...(UNITS[u] || UNITS.piece));
const unitMany = u => LANG === 'ar' ? unitLbl(u) : ({ l: 'Litres', g: 'Grams' })[u] || unitLbl(u);
// weight items can have a price for one tap on the till
const tapPrice = p => isLoose(p?.unit) && +p.price > 0 && +p.tap_price > 0 ? +p.tap_price : 0;
const isLoose = u => u === 'kg' || u === 'g' || u === 'l' || u === 'ml';
const qtyFmt = (q, unit) => {
  const n = r2(q);
  if (unit === 'kg') return q >= 1 ? n + L(' ك',' kg') : Math.round(q * 1000) + L(' جم',' g');
  if (unit === 'l') return q >= 1 ? n + L(' لتر',' L') : Math.round(q * 1000) + L(' مل',' ml');
  if (unit === 'g') return n + L(' جم',' g');
  if (unit === 'ml') return n + L(' مل',' ml');
  return String(n);
};
const OPT_COLORS = { red: ['أحمر','Red','#e53935'], blue: ['أزرق','Blue','#1e88e5'], yellow: ['أصفر','Yellow','#fdd835'], green: ['أخضر','Green','#43a047'],
  orange: ['برتقالي','Orange','#fb8c00'], purple: ['بنفسجي','Purple','#8e24aa'], pink: ['بمبي','Pink','#ec407a'], brown: ['بني','Brown','#6d4c41'], black: ['أسود','Black','#212121'], white: ['أبيض','White','#f5f5f5'] };
const optColor = c => OPT_COLORS[c]?.[2] || '';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c === 'x' ? r : (r&3|8)).toString(16); }));
const localDate = (d = new Date()) => { const z = n => String(n).padStart(2,'0'); return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}`; };
const startOfDay = d => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const timeFmt = iso => new Date(iso).toLocaleString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { day:'2-digit', month:'2-digit', year:'numeric', hour:'numeric', minute:'2-digit', hourCycle:'h12' });
// Arabic-friendly search: ignore hamza forms, taa marbuta, alef maqsura, diacritics, case.
const norm = s => String(s || '').toLowerCase()
  .replace(/[ً-ْـ]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
async function sha(s){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('elm-pos:' + s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join(''); }

function toast(msg, err){ const el = $('#toast'); el.textContent = msg; el.className = 'toast' + (err ? ' err' : ''); el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => el.hidden = true, err ? 4500 : 2200); }

function modal(html, { wide = false, onClose } = {}){
  const root = $('#modalRoot');
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog"><button class="modal-x" type="button" title="${L('قفل','Close')}">✕</button>${html}</div>`;
  root.appendChild(bg);
  // the same window opened again right after it closed (it does that to show a change): keep it scrolled where it was
  const title = bg.querySelector('h3')?.textContent || '', was = modal.last, again = !!title && was?.title === title && Date.now() - was.at < 400;
  if (again){ bg.firstElementChild.scrollTop = was.y; bg.querySelectorAll(SCROLLS).forEach((n, i) => { if (was.in[i]) n.scrollTop = was.in[i]; }); }
  const close = () => { if (bg.isConnected) modal.last = { title, at: Date.now(), y: bg.firstElementChild.scrollTop, in: [...bg.querySelectorAll(SCROLLS)].map(n => n.scrollTop) }; bg.remove(); onClose && onClose(); };
  bg._close = close;
  // clicking outside does nothing: windows close only with ✕, Cancel/Close or Esc
  bg.querySelector('.modal-x').onclick = close;
  bg.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
  const first = bg.querySelector('[autofocus]') || bg.querySelector('input,select,button');
  setTimeout(() => first && first.focus({ preventScroll: again }), 30);
  return { el: bg.firstElementChild, close };
}
const SCROLLS = '.scroll,.table-wrap,.gf-list,.view';
/* Redraw in place. Every page here is redrawn after a change; without this it goes blank for a moment and jumps to the top.
   The old picture stays where it is until the new one is complete, then they are swapped in one go, with the same scroll and the same box active.
   key = which page this is: a different page (another tab inside it) is not held, it just opens. */
const STEADY = new WeakMap();
const LOADING = /^(…|جاري التحميل…|Loading…)$/;
function steady(box, key, draw){
  if (!box?.isConnected || box.closest('[data-steady]:not(:scope)')) return draw();
  const st = STEADY.get(box) || {}, same = st.key === key, kids = [...box.childNodes]; STEADY.set(box, st); st.key = key;
  if (st.end && !same) st.end(true);
  if (st.end){ st.from = NET.seq + 1; const out = draw(); st.wait(out); return out; }
  if (!same || !kids.length) return draw();
  const sig = e => { const own = x => x._id || x.id ? `#${CSS.escape(x._id || x.id)}` : [...x.attributes].filter(a => a.name.startsWith('data-') && a.name !== 'data-steady' && a.value.length < 90).map(a => `[${a.name}=${JSON.stringify(a.value)}]`).join('');
    const me = own(e); if (!me) return ''; if (me[0] === '#') return me; for (let p = e.parentElement; p && p !== box && p !== ghost; p = p.parentElement){ const o = own(p); if (o) return `${o} ${e.tagName}${me}`; } return e.tagName + me; };
  let ghost = null;
  const act0 = document.activeElement, act = act0 && act0 !== box && box.contains(act0) ? act0 : null, actSig = act && sig(act), sel = act && 'selectionStart' in act ? [act.selectionStart, act.selectionEnd] : null;
  const places = [box, ...box.querySelectorAll(SCROLLS)].filter(n => n.scrollTop || n.scrollLeft).map(n => [n, n.scrollTop, n.scrollLeft]), width = box.getBoundingClientRect().width;
  const back = (from) => { const a = document.activeElement, mine = a && ghost?.contains(a) ? a : null; if (a && a !== document.body && !mine) return null;
    const s = mine ? sig(mine) : actSig; if (!s) return null; const typed = mine && 'value' in mine && mine._v0 !== undefined && mine.value !== mine._v0 ? mine.value : null; return () => {
      let n = null; try { n = box.querySelector(s); } catch {} if (!n || n.disabled) return; n.focus({ preventScroll: true });
      // he went on typing while the page was being redrawn: keep what he typed, and save it when he leaves the box
      if (typed != null && n.value !== typed){ n.value = typed; let ch = false; n.addEventListener('change', () => ch = true, { once: true }); n.addEventListener('blur', () => { if (!ch && n.isConnected) n.dispatchEvent(new Event('change', { bubbles: true })); }, { once: true }); } }; };
  st.from = NET.seq + 1;
  const out = draw();
  if (kids.some(k => k.parentNode === box)){   // it loads first and is replaced in one go later: only the active box has to be put back
    Promise.resolve(out).then(() => { if (box.isConnected && act && !act.isConnected) back()?.(); }, () => {}); return out; }
  ghost = box.cloneNode(false); ghost.removeAttribute('id'); ghost.classList.add('steady-old'); ghost.append(...kids);
  ghost.querySelectorAll('[id]').forEach(n => { n._id = n.id; n.removeAttribute('id'); });
  box.dataset.steady = ''; box.style.width = width + 'px'; box.after(ghost);
  places.forEach(([n, y, x]) => { n = n === box ? ghost : n; n.scrollTop = y; n.scrollLeft = x; });
  ghost.addEventListener('focusin', e => { if ('value' in e.target && e.target._v0 === undefined) e.target._v0 = e.target.value; });
  if (act && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName) && ghost.contains(act) && (!document.activeElement || document.activeElement === document.body)){ act.focus({ preventScroll: true }); try { if (sel && sel[0] != null) act.setSelectionRange(...sel); } catch {} }
  const t0 = Date.now(); let last = t0, running = 0; const mo = new MutationObserver(() => last = Date.now()); mo.observe(box, { childList: true, subtree: true });
  st.wait = p => { if (p?.then){ running++; p.then(() => 0, () => 0).then(() => running--); } }; st.wait(out);
  st.end = quick => {
    clearTimeout(st.timer); mo.disconnect(); st.end = st.wait = null;
    const up = []; for (let n = box.parentElement; n; n = n.parentElement) if (n.scrollTop) up.push([n, n.scrollTop]);
    const inner = [...ghost.querySelectorAll(SCROLLS)].map(n => [n.scrollTop, n.scrollLeft]), y = ghost.scrollTop, focus = quick ? null : back();
    ghost.remove(); delete box.dataset.steady; box.style.width = '';
    if (quick || !box.isConnected) return;
    box.scrollTop = y; [...box.querySelectorAll(SCROLLS)].forEach((n, i) => { if (inner[i]?.[0]) n.scrollTop = inner[i][0]; if (inner[i]?.[1]) n.scrollLeft = inner[i][1]; });
    up.forEach(([n, v]) => n.scrollTop = v); focus?.();
  };
  const look = () => { const now = Date.now();
    if (!box.isConnected) return st.end?.(true);
    const busy = running || now - last < 50 || [...NET.open].some(i => i >= st.from) || [...box.querySelectorAll('*')].some(n => !n.childElementCount && LOADING.test(n.textContent.trim())) || LOADING.test(box.textContent.trim());
    if (busy && now - t0 < 8000) st.timer = setTimeout(look, 25); else st.end?.(); };
  st.timer = setTimeout(look, 25);
  return out;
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
let _xl; const loadXLSX = () => _xl ||= new Promise((ok, no) => {   // Excel reader/writer, loaded only when needed
  if (window.XLSX) return ok(window.XLSX);
  const sc = document.createElement('script'); sc.src = 'vendor/xlsx.js?v=1'; sc.onload = () => ok(window.XLSX);
  sc.onerror = () => { _xl = null; no(new Error(L('مش قادر أحمّل قارئ الإكسل — اتأكد من النت','Could not load the Excel reader — check the internet'))); }; document.head.appendChild(sc);
});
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
  owners: store.get('owners', []), staff: store.get('staff', []), settings: store.get('settings', {}),
  user: null,                 // signed-in staff member {id,name,role}
  shift: store.get('shift', null),
  device: store.get('device', ''),
  online: navigator.onLine,
};
/* ---------- this device's settings ---------- */
const PREFS_DEF = { theme:'light', tile:'m', photos:true, lowBadge:false, print:'ask', paper:80, copies:1, printLogoName:true,
  payDefault:'cash', quick:[20,50,100,200], beep:true, focusAfterSale:true,
  tapSound:true, receiptLang:'ar', printTick:false, scaleMode:'weight', saleSound:true, clock:true, dateStyle:'long', autoBackup:false, sortItems:'default', confirmClear:true, requirePaid:false };
let P = { ...PREFS_DEF, ...store.get('prefs', {}) };
function savePrefs(){ store.set('prefs', P); applyPrefs(); }
function applyPrefs(){
  const dark = P.theme === 'dark' || (P.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--tile', ({ s:'115px', m:'140px', l:'175px' })[P.tile] || '140px');
  document.documentElement.style.setProperty('--paper', (P.paper == 58 ? 48 : 72) + 'mm');
}
applyPrefs();
let beepCtx;
function tone(freq, dur, vol = 0.08, at = 0, type = 'sine'){
  try { beepCtx ||= new AudioContext(); const t0 = beepCtx.currentTime + at, o = beepCtx.createOscillator(), g = beepCtx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(beepCtx.destination); o.start(t0); o.stop(t0 + dur + 0.02); } catch {}
}
function beep(ok = true){ if (!P.beep) return; ok ? tone(1250, 0.08) : tone(260, 0.3, 0.1, 0, 'square'); }
function sound(kind){
  if (kind === 'tap' && P.tapSound) tone(700, 0.04, 0.05, 0, 'triangle');
  if (kind === 'sale' && P.saleSound){ tone(880, 0.12, 0.08); tone(1320, 0.22, 0.08, 0.1); }
}
const fmtTime = d => new Date(d).toLocaleTimeString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { hour:'numeric', minute:'2-digit', hourCycle:'h12' });
const fmtDate = d => new Date(d).toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', P.dateStyle === 'long' ? { weekday:'long', day:'numeric', month:'long', year:'numeric' } : { day:'2-digit', month:'2-digit', year:'numeric' });

/* Turns an uploaded logo into a small black-and-white PNG that prints well on a thermal printer. */
async function logoFromFile(file){
  const bmp = await createImageBitmap(file);
  const W = 384, scale = Math.min(1, W / bmp.width, 260 / bmp.height);
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); cx.drawImage(bmp, 0, 0, w, h);
  const im = cx.getImageData(0, 0, w, h), px = im.data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const k = (y * w + x) * 4; let v = 0.299 * px[k] + 0.587 * px[k + 1] + 0.114 * px[k + 2];
    v = Math.max(0, Math.min(255, (v - 128) * 1.35 + 128)); px[k] = px[k + 1] = px[k + 2] = v; px[k + 3] = 255;
    if (v < 235){ if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  cx.putImageData(im, 0, 0);
  if (x1 < 0) throw new Error('empty');
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

/* Search box that drops down matching items; click or Enter adds one. A scanned barcode adds its item at once. */
function itemPicker(input, { filter = () => true, onPick, keep = false }){
  input.removeAttribute('list'); input.autocomplete = 'off';
  const wrap = document.createElement('div'); wrap.className = 'picker'; input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
  const list = document.createElement('div'); list.className = 'pick-list'; list.hidden = true; wrap.appendChild(list);
  let items = [], idx = 0;
  const render = () => {
    list.innerHTML = items.length ? items.map((p, i) => `<div class="pick-item ${i === idx ? 'on' : ''}" data-i="${i}"><span>${esc(pName(p))}</span><span class="muted num">${p.is_ingredient ? (+p.cost ? money(p.cost) + ' / ' + unitLbl(p.unit) : L('بدون تكلفة','no cost')) : money(p.price)}${p.track_stock ? ' · ' + L('مخزون ','stock ') + qtyFmt(+p.stock, p.unit) : ''}</span></div>`).join('')
      : `<div class="pick-item muted">${L('مفيش صنف بالاسم ده','No item matches')}</div>`;
    list.hidden = false;
    list.querySelectorAll('[data-i]').forEach(el => el.onmousedown = e => { e.preventDefault(); pick(items[+el.dataset.i]); });
  };
  const show = () => {
    const raw = input.value.trim(), q = norm(raw); if (!q){ list.hidden = true; return; }
    items = S.products.filter(p => filter(p) && (norm(p.name_ar).includes(q) || norm(p.name_en).includes(q) || norm(p.alt_name).includes(q) || codeLike(p, raw.toLowerCase()) || norm(p.sku).includes(q))).slice(0, 12);
    idx = 0; render();
  };
  const pick = p => { if (!p) return; list.hidden = true; input.value = keep ? p.name_ar : ''; sound('tap'); onPick(p); };
  input.addEventListener('input', show);
  input.addEventListener('focus', () => input.value && show());
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown'){ idx = Math.min(idx + 1, items.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp'){ idx = Math.max(idx - 1, 0); render(); e.preventDefault(); }
    else if (e.key === 'Enter'){ const raw = input.value.trim(); if (!raw) return; e.preventDefault(); const exact = S.products.find(p => filter(p) && (hasCode(p, raw) || p.name_ar === raw)); if (!exact && !items.length) show(); pick(exact || items[idx]); }
    else if (e.key === 'Escape') list.hidden = true;
  });
  input.addEventListener('blur', () => setTimeout(() => list.hidden = true, 150));
}
async function syncNow(btn){
  btn && btn.classList.add('spin');
  const t0 = Date.now();
  try { retryFailed(); await flush(); await refreshData(); S.online = true; store.set('lastSync', new Date().toISOString());
    redrawAfterSync();
    if (Date.now() - t0 < 500) await new Promise(r => setTimeout(r, 500 - (Date.now() - t0)));
    toast(outbox.length ? L('في عمليات لسه متبعتتش','Some items are still waiting to send') : L('تمت المزامنة','Synced'), !!outbox.length);
  } catch { S.online = false; toast(L('مفيش إنترنت — هيتزامن لوحده أول ما يرجع','No internet — it will sync by itself when it is back'), true); }
  btn && btn.classList.remove('spin'); updateNetPill();
}
/* Shows the fresh data on whatever screen is open, without losing the cart or a form being filled. */
function redrawAfterSync(){
  if (typeof current === 'undefined' || !S.user) return;
  const v = $('#view'); if (!v) return;
  if (MODE === 'till' && typeof quickBar === 'function'){ // quick buttons may have changed in the manager
    const slot = $('#qkSlot'); if (slot) slot.innerHTML = quickBar();
    $$('[data-quick]').forEach(b => b.onclick = () => { if (!['sell', 'owners'].includes(current)) go('sell'); const p = prodById(b.dataset.quick); if (p){ sound('tap'); pickProduct(p); } });
  }
  if (MODE === 'till' && ['sell', 'returns', 'exchange', 'owners'].includes(current)){
    if ($('#tiles') && typeof drawTiles === 'function'){ drawCats(); drawTiles(); }
    if (typeof drawCart === 'function' && $('#cart')) drawCart();
    return;
  }
  if (current === 'settings' || $('.modal-bg')) return;
  if (typeof VIEWS !== 'undefined' && VIEWS[current]) VIEWS[current].fn(v);
}
/* What one sold line takes out of supplies. Normal recipe lines go with the amount; "once" lines (bags) are used once
   per line, and price_to says up to which line price that bag is used (same rule as record_sale in the database). */
function bagTier(pid, amount){
  const bags = S.recipes.filter(r => r.product_id === pid && r.once), lim = r => r.price_to == null ? Infinity : +r.price_to;
  const tier = Math.min(...bags.filter(r => lim(r) >= amount).map(lim));
  return bags.filter(r => lim(r) >= amount && lim(r) === tier);
}
/* An item can carry several barcodes: the main one + extra_barcodes. */
const codesOf = p => [p.barcode, ...(p.extra_barcodes || [])].filter(Boolean);
const hasCode = (p, s) => codesOf(p).includes(s);
const codeLike = (p, q) => codesOf(p).some(c => String(c).toLowerCase().includes(q));
const r3 = n => Math.round((+n || 0) * 1000) / 1000;
/* The mouse wheel never changes a number: over a number box it scrolls the page as usual. */
document.addEventListener('wheel', e => {
  const i = document.activeElement; if (!i || i.type !== 'number' || e.target !== i || e.ctrlKey) return;
  e.preventDefault();
  for (let el = i.parentElement; el; el = el.parentElement){
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)){ el.scrollTop += e.deltaMode ? e.deltaY * 30 : e.deltaY; return; }
  }
  window.scrollBy(0, e.deltaMode ? e.deltaY * 30 : e.deltaY);
}, { passive: false });
const isOwner = () => S.user && S.user.role === 'owner';
const prodById = id => S.products.find(p => p.id === id);
const catName = c => c ? (LANG === 'ar' ? c.name_ar : (c.name_en || c.name_ar)) : '';
// the name chosen on the item screen shows everywhere; with no choice it follows the language
const pName = p => p ? ((p.show_name ? p.show_name === 'en' : LANG !== 'ar') ? (p.name_en || p.name_ar) : p.name_ar) : '';
/* Piece / box / carton. pieces_per_carton is always the total pieces in a carton. */
// empty = not known. Any number typed counts, 1 or less too (a 1 kg pack, a half-litre box)
const ppbOf = p => isLiquid(p?.unit) && !packsOf(p).length ? 0 : Math.max(0, +p?.pieces_per_box || 0);
const ppcOf = p => isLiquid(p?.unit) && !packsOf(p).length ? 0 : Math.max(0, +p?.pieces_per_carton || 0);
/* Milk and other liquids: stock is in litres, but they are bought in bottles of a size (1 L, 1.5 L). One item can come in several sizes:
   packs = [{ size: litres in one piece, box: pieces in a box, carton: boxes in a carton }], the one bought last is first. */
const isLiquid = u => u === 'l' || u === 'ml';
const packsOf = p => isLiquid(p?.unit) && Array.isArray(p.packs) ? p.packs.filter(k => +k.size > 0) : [];
// litres in a carton / box / piece of that size; 0 = that number isn't known yet
const packLitres = (k, u) => r3(+k.size * (u === 'pack' ? 1 : u === 'box' ? +k.box || 0 : (+k.box || 1) * (+k.carton || 0)));
const packTotals = k => ({ pieces_per_box: packLitres(k, 'box') || null, pieces_per_carton: packLitres(k, 'carton') || null });
const unitSize = (p, u) => u === 'carton' ? ppcOf(p) || 1 : u === 'box' ? ppbOf(p) || 1 : u === 'pack' ? +packsOf(p)[0]?.size || 1 : 1;
// "box 1.5 Litre": the name with the bottle size, for buying
const packFull = (p, u, size) => { const s = +size || +packsOf(p)[0]?.size || 0; return packName(p, u) + (s && u !== 'piece' ? ` ${s} ${unitLbl(p.unit)}` : ''); };
const packName = (p, u) => u === 'pack' ? L('قطعة','pc') : u === 'carton' ? L('كرتونة','carton') : u === 'box' ? L('علبة','box') : isLoose(p?.unit) ? unitLbl(p.unit) : L('قطعة','pc');
const packNote = p => { const b = ppbOf(p), c = ppcOf(p), a = [];
  const u = isLoose(p?.unit) ? ' ' + unitLbl(p.unit) : ''; if (b) a.push(L(`العلبة ${b}${u}`, `box ${b}${u}`));
  if (c) a.push(b ? L(`الكرتونة ${r2(c / b)} علبة`, `carton ${r2(c / b)} boxes`) : `${c}${u} ${L('في الكرتونة','per carton')}`);
  return a.join(' · '); };
// what is in stock, read as cartons + boxes + pieces
const packQty = p => { const b = ppbOf(p), c = ppcOf(p); let n = +p.stock; if (n <= 0 || (!b && !c && !packsOf(p).length)) return ''; if (!b && !packsOf(p).length) return r2(n / c);
  const out = []; if (c){ const k = Math.floor(n / c + 1e-9); if (k){ out.push(`${k} ${packName(p, 'carton')}`); n = r3(n - k * c); } }
  const k = b ? Math.floor(n / b + 1e-9) : 0; if (k){ out.push(`${k} ${packName(p, 'box')}`); n = r3(n - k * b); }
  const z = +packsOf(p)[0]?.size; if (z){ const j = Math.floor(n / z + 1e-9); if (j){ out.push(`${j} ${packName(p, 'pack')}`); n = r3(n - j * z); } }
  if (n > 0) out.push(`${n} ${packName(p, 'piece')}`); return out.join(' + '); };
// how it is bought: what was chosen in the last delivery, else a carton when the need is close to one, else a box
const buyUnit = (p, need) => { const b = ppbOf(p), c = ppcOf(p);
  if (p.buy_unit === 'carton' && c) return 'carton'; if (p.buy_unit === 'box' && b) return 'box';
  return b && c ? (need != null && need < c * .75 ? 'box' : 'carton') : c ? 'carton' : b ? 'box' : packsOf(p).length ? 'pack' : 'piece'; };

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
let refreshSeq = 0, refreshDone = 0;
const dropOldReloads = () => { refreshDone = ++refreshSeq; };   // after a direct edit: a reload that started before it is ignored
async function refreshData(){
  const my = ++refreshSeq;
  const [products, categories, suppliers, offers, options, recipes, staff, settings, owners] = await Promise.all([
    fetchAll('products', '*', q => q.order('name_ar')), fetchAll('categories', '*', q => q.order('sort')), fetchAll('suppliers', '*', q => q.order('name')),
    fetchAll('offers'), fetchAll('product_options', '*', q => q.order('sort')), fetchAll('recipes', '*', q => q.order('sort')), fetchAll('staff', 'id,name,role,active,login,auth_id'),
    fetchAll('settings'), fetchAll('owners', '*', q => q.order('sort')).catch(() => store.get('owners', [])),
  ]);
  if (my < refreshDone) return;   // a slower, older reload must not put old values back over a newer one
  refreshDone = my;
  Object.assign(S, { products, categories, suppliers, offers, options, recipes, staff, owners, settings: Object.fromEntries(settings.map(s => [s.key, s.value])) });
  for (const k of ['products','categories','suppliers','offers','options','recipes','staff','owners','settings']) store.set(k, S[k]);
  S.lastRefresh = Date.now();
}

/* ---------- offline outbox: every write goes through here ---------- */
let outbox = store.get('outbox', []);
/* Anything the server refused is kept on this device and tried again: at every start, on Sync, and from the red note at the top. */
const cleanOp = ({ _sh, tries, ...op }) => op;
function retryFailed(){
  const bad = store.get('failed', []); if (!bad.length) return 0;
  outbox = bad.map(b => cleanOp(b.op)).concat(outbox); store.set('outbox', outbox); store.set('failed', []); return bad.length;
}
retryFailed();
async function remakeShift(op){
  const r = op.args?.p || op.row || {}; const sid = r.shift_id; if (!sid) return false;
  const sh = S.shift && S.shift.id === sid ? S.shift : {};
  const res = await sb.from('shifts').insert({ id: sid, staff_id: sh.staff_id || r.staff_id || S.user?.id || null, device: sh.device || r.device || S.device,
    opened_at: sh.opened_at || r.created_at || new Date().toISOString(), opening_cash: sh.opening_cash ?? cashFloat() });
  return !res.error || /duplicate key/i.test(res.error.message || '');
}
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
        const network = /fetch|network|Failed|timeout/i.test(msg) || res.status === 0;
        if (network){ S.online = false; break; }
        if (res.status === 401){   // the sign-in on this device ran out: keep everything, renew it, or ask to sign in again
          const { data, error } = await sb.auth.refreshSession().catch(e => ({ error: e }));
          S.needLogin = !(data && data.session) && !/fetch|network|Failed|timeout/i.test(error?.message || '');
          break;
        }
        if (res.status >= 500 || res.status === 429 || res.status === 408 || res.error.code === ''){   // the server is busy or down: wait and try again
          op.tries = (op.tries || 0) + 1; store.set('outbox', outbox);
          if (op.tries < 40) break;   // about 10 minutes; after that let the others through and keep this one aside
        }
        if (/duplicate key/i.test(msg)){ outbox.shift(); store.set('outbox', outbox); continue; }
        if (/shift_id_fkey/.test(msg) && !op._sh){ op._sh = 1; if (await remakeShift(op)) continue; }
        console.error('Outbox op failed, kept aside', op, res.error);
        const bad = store.get('failed', []); bad.push({ op, error: msg }); store.set('failed', bad);
        outbox.shift(); store.set('outbox', outbox); toast(L('عملية لم تُحفظ: ','Not saved: ') + msg, true); continue;
      }
      S.online = true; S.needLogin = false; outbox.shift(); store.set('outbox', outbox);
    }
  } catch (e) { S.online = false; }
  flushing = false; updateNetPill();
}
setInterval(flush, 15000);
window.addEventListener('online', () => { S.online = true; flush(); });
window.addEventListener('offline', () => { S.online = false; updateNetPill(); });
function updateNetPill(){
  const el = $('#netPill'); if (!el) return;
  const n = outbox.length, on = S.online && navigator.onLine, bad = store.get('failed', []).length;
  const quiet = MODE === 'till' && on && !(outbox[0] && outbox[0].tries);   // the till shows the connection only when it is off or a sale is waiting
  el.innerHTML = (quiet ? '' : `<span><span class="dot ${on ? '' : 'off'}"></span>${on ? t('online') : t('offline')}${n ? ` · ${n} ${t('pending')}` : ''}</span>`)
    + (S.needLogin ? `<button class="net-bad" data-relogin>${L('سجّل دخول تاني عشان المبيعات تتبعت','Sign in again to send the sales')}</button>` : '')
    + (bad ? `<button class="net-bad" data-failed>${bad} ${L('ما اتحفظتش — دوس هنا','not saved — tap here')}</button>` : '');
}
document.addEventListener('click', e => {
  if (e.target.closest?.('[data-relogin]')) return renderLogin(L('المبيعات محفوظة على الجهاز وهتتبعت أول ما تدخل.','The sales are safe on this device and are sent as soon as you sign in.'));
  if (e.target.closest?.('[data-failed]')) showFailed();
});
/* The list of what the server refused, with the reason, and a button to try again. */
/* An InstaPay sale is saved at its exact price. The owner can then round it to whole pounds: down (75.63 → 75) or up (→ 76). Never down to zero. */
/* What InstaPay takes from the sender: 0.1% of the amount, at least 0.50 and at most 20 EGP (same rule as insta_fee in the database). */
const instaFee = a => +a > 0 ? Math.min(20, Math.max(0.5, r2(+a * 0.001))) : 0;
const wholeTo = (v, dir) => { const a = Math.abs(r2(v)), n = dir === 'up' ? Math.ceil(a) : dir === 'down' ? Math.floor(a) || a : a; return v < 0 ? -n : n; };
const roundItem = diff => ({ product_id: null, name: L(...ROUND_NAMES), qty: 1, unit_price: diff, unit_cost: 0, discount: 0, line_total: diff });
/* Owner switches a saved sale between cash and InstaPay. The total stays as it is; it is returned. */
async function switchPayment(id, pay){
  const { data: s, error } = await sb.from('sales').select('id,total').eq('id', id).single(); if (error) throw error;
  const u = await sb.from('sales').update({ payment: pay }).eq('id', id); if (u.error) throw u.error;
  return +s.total;
}
/* Round a saved sale up or down to whole pounds, or put its exact price back (dir empty), or save the amount the customer really sent (dir is a number). Returns the sale's new total. */
const ROUND_NAMES = ['تقريب إنستاباي', 'InstaPay rounding'], isRoundItem = i => !i.product_id && ROUND_NAMES.includes(i.name);
async function setRounding(id, dir){
  const [s, it] = await Promise.all([sb.from('sales').select('id,total').eq('id', id).single(), sb.from('sale_items').select('id,product_id,name,line_total').eq('sale_id', id)]);
  if (s.error || it.error) throw s.error || it.error;
  const old = it.data.filter(isRoundItem), exact = r2(s.data.total - old.reduce((a, i) => a + +i.line_total, 0));
  const total = typeof dir === 'number' ? r2(exact < 0 ? -dir : dir) : wholeTo(exact, dir), diff = r2(total - exact);
  if (total === +s.data.total) return total;
  const u = await sb.from('sales').update({ total }).eq('id', id); if (u.error) throw u.error;
  if (old.length){ const d = await sb.from('sale_items').delete().in('id', old.map(i => i.id)); if (d.error) throw d.error; }
  if (diff){ const n = await sb.from('sale_items').insert({ sale_id: id, ...roundItem(diff) }); if (n.error) throw n.error; }
  return total;
}
function showFailed(){
  const bad = store.get('failed', []);
  const what = op => op.name === 'record_sale' ? `${op.args.p.kind === 'return' ? L('مرتجع','Return') : op.args.p.kind === 'exchange' ? L('استبدال','Exchange') : L('بيع','Sale')} · ${money(op.args.p.total)}` : op.table === 'cash_entries' ? `${t(op.row.kind)} · ${money(op.row.amount)}` : (op.table || op.name);
  const m = modal(`<h3>${L('عمليات ما اتحفظتش على السيرفر','Not saved on the server yet')}</h3><p class="muted">${L('محفوظة على الجهاز ده. متمسحش بيانات البرنامج لحد ما تتبعت.','They are kept on this device. Do not clear the app data until they are sent.')}</p>
    <table><thead><tr><th>${L('الوقت','Time')}</th><th>${L('العملية','What')}</th><th>${t('reason')}</th></tr></thead><tbody>${bad.map(b => `<tr><td>${timeFmt(b.op.args?.p?.created_at || b.op.row?.created_at || b.op.at)}</td><td>${esc(what(b.op))}</td><td class="muted" dir="ltr">${esc(b.error)}</td></tr>`).join('')}</tbody></table>
    <div class="foot"><button class="btn alt" data-x>${t('close')}</button><button class="btn" data-ok>${L('جرّب تاني','Try again')}</button></div>`, { wide: true });
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = async () => { m.close(); retryFailed(); await flush(); updateNetPill(); const left = store.get('failed', []).length; toast(left ? `${left} ${L('لسه ما اتحفظتش','still not saved')}` : t('saved'), !!left); };
}

/* The drawer always keeps the same float (1000 EGP). A shift opens by itself with it; nobody types it. */
const cashFloat = () => +((S.settings.store || {}).cash_float ?? 1000);
function closeShiftQuietly(){
  const x = shiftTotalsLocal(S.shift.id);
  const cash = r2(x.salesCash - x.refundsCash + x.exchangeCash + x.income - x.expense);
  queue({ type:'update', table:'shifts', id: S.shift.id, row:{ closed_at: new Date().toISOString(), expected_cash: r2(cash + cashFloat()) } });
  const sid = S.shift.id; S.shift = null; store.set('shift', null);
  store.set('shiftCash', store.get('shiftCash', []).filter(c => c.shift_id !== sid));
}
function ensureShift(){
  if (MODE !== 'till' || S.shift || !S.user) return;
  const sh = { id: uuid(), staff_id: S.user.id, device: S.device, opened_at: new Date().toISOString(), opening_cash: cashFloat() };
  queue({ type:'insert', table:'shifts', row: sh }); S.shift = { ...sh, staff_name: S.user.name }; store.set('shift', S.shift);
  logAct('shift_open', {});
}
function logAct(action, details){ queue({ type:'insert', table:'activity_log', row:{ staff_id: S.user?.id || null, device: S.device, action, details } }); }

/* ---------- sign-in: owner with email, staff with their number. Both use a password. ---------- */
const STAFF_DOMAIN = '@staff.elmahmsangy-pos.app';
const loginToEmail = v => /^\d+$/.test(v.trim()) ? v.trim() + STAFF_DOMAIN : v.trim();
function renderLogin(msg){
  const till = MODE === 'till';
  $('#app').innerHTML = `<div class="center"><div class="app-title">${till ? L('الكاشير','Till') : L('الإدارة','Manager')}</div>
    <form class="card login" id="loginForm"><h2>${t('signIn')}</h2>
    <label>${L('رقم الموظف أو الإيميل','Staff number or email')}<input id="lgUser" required autocomplete="username" dir="ltr" value="${esc(store.get('rememberUser', ''))}"></label>
    <label>${t('password')}<input type="password" id="lgPass" required autocomplete="current-password" dir="ltr"></label>
    ${till ? `<label>${t('device')}<input id="lgDev" value="${esc(S.device || '')}" placeholder="${L('كاشير الكمبيوتر','PC till')}"></label>` : ''}
    <button class="btn">${t('signIn')}</button><div class="muted" id="lgMsg">${esc(msg || '')}</div>
    <button type="button" class="btn alt sm" id="lgLang">${t('lang')}</button></form></div>`;
  $('#lgLang').onclick = () => { setLang(LANG === 'ar' ? 'en' : 'ar'); renderLogin(); };
  setTimeout(() => ($('#lgUser').value ? $('#lgPass') : $('#lgUser')).focus(), 30);
  $('#loginForm').onsubmit = async e => {
    e.preventDefault(); $('#lgMsg').textContent = '…';
    if (till){ S.device = $('#lgDev').value.trim() || S.device || 'till'; store.set('device', S.device); }
    const { error } = await sb.auth.signInWithPassword({ email: loginToEmail($('#lgUser').value), password: $('#lgPass').value });
    if (error) { $('#lgMsg').textContent = /invalid/i.test(error.message) ? L('الرقم أو كلمة السر غلط','Wrong number/email or password') : error.message; return; }
    // Always remembered: the login name is kept, and the device stays signed in until Sign out.
    store.set('rememberUser', $('#lgUser').value.trim());
    boot();
  };
}
// After sign-in: find this person's staff record and check they may use this app.
async function startSession(session){
  const me = S.staff.find(s => s.auth_id === session.user.id);
  if (!me || !me.active){ await sb.auth.signOut({ scope: 'local' }); return renderLogin(L('الحساب ده مش مربوط بموظف شغال.','This login is not an active staff member.')); }
  if (MODE === 'manager' && me.role !== 'owner'){ await sb.auth.signOut({ scope: 'local' }); return renderLogin(L('الإدارة للمالك بس. الكاشير يستخدم برنامج الكاشير.','Manager is for the owner only. Cashiers use the till app.')); }
  S.user = { id: me.id, name: me.name, role: me.role };
  logAct('login', { app: MODE });
  if (MODE === 'till') ensureShift();
  renderShell();
}
async function signOutNow(){
  if (outbox.length){ await flush(); if (S.needLogin) return renderLogin(L('المبيعات محفوظة على الجهاز وهتتبعت أول ما تدخل.','The sales are safe on this device and are sent as soon as you sign in.')); if (outbox.length) return toast(L('في عمليات لسه متبعتتش — استنى الإنترنت قبل الخروج','Unsent sales — wait for the internet before signing out'), true); }
  if (MODE === 'till' && S.shift) closeShiftQuietly();
  logAct('logout', { app: MODE }); await flush();
  if (MODE === 'till' && store.get('lastExport') !== localDate()) exportDaySales(localDate()).then(() => store.set('lastExport', localDate())).catch(() => {});
  await sb.auth.signOut({ scope: 'local' }); S.user = null; renderLogin();   // this device only: other tills on the same login stay signed in
}

// Esc closes the top window wherever the cursor is
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.target.closest?.('[data-esc]')) return;   // a box with its own Esc
  const top = [...document.querySelectorAll('.modal-bg')].pop();
  if (top && top._close){ e.preventDefault(); e.stopPropagation(); top._close(); }
}, true);
// shrink a photo before upload: max 800px, JPEG (phone photos upload fast and tiles load fast)
async function shrinkImage(file){
  try {
    const bmp = await createImageBitmap(file); const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return blob ? { blob, ext: 'jpg' } : { blob: file, ext: (file.name.split('.').pop() || 'jpg').toLowerCase() };
  } catch { return { blob: file, ext: (file.name.split('.').pop() || 'jpg').toLowerCase() }; }
}
// item lists: English / Latin names A–Z first, then Arabic أ–ي
function byName(a, b){
  const na = pName(a) || '', nb = pName(b) || '', la = /^[A-Za-z0-9]/.test(na.trim()), lb = /^[A-Za-z0-9]/.test(nb.trim());
  if (la !== lb) return la ? -1 : 1;
  return na.localeCompare(nb, la ? 'en' : 'ar', { sensitivity: 'base', numeric: true });
}

const fmt12 = v => { if (!v) return ''; const [h, m] = String(v).split(':').map(Number); return `${h % 12 || 12}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? L('م','PM') : L('ص','AM')}`; };
