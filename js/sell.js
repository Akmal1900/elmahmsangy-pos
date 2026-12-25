/* Till: sell, return, exchange. */
const Till = {
  mode: 'sale', owner: null,    // sale | return | exchange | owner (things an owner takes)
  lines: [], outLines: [],      // outLines = items coming back (return / exchange "in")
  cat: 'all', q: '', pay: P.payDefault, paid: null, customer: null, usePoints: false, printThis: !!P.printTick,
  exchSide: 'in',               // which list a scan goes to in exchange mode
  held: store.get('held', []),
  waiter: null,                 // whose sale this is (id); cleared after every sale
};

function viewSell(el, mode){
  if (mode && mode !== Till.mode){ Till.mode = mode; Till.lines = []; Till.outLines = []; Till.paid = null; Till.exchSide = 'in'; }
  el.className = 'view sell'; el.style.padding = '10px';
  el.innerHTML = `
  <div class="left">
    <div class="search"><span class="lbl">${L('اكتب اسم الصنف / امسح الباركود','Type product name / scan barcode')}</span>
      <div class="box"><input id="q" placeholder="${t('search')}" autocomplete="off" value="${esc(Till.q)}">
      <button class="btn alt" id="clearQ" title="Esc">✕</button></div></div>
    <div class="cats"></div>
    <div class="tiles" id="tiles"></div>
  </div>
  <div class="cart" id="cart"></div>`;
  const q = $('#q');
  q.oninput = () => { Till.q = q.value; drawTiles(); };
  q.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); scanOrSearch(q.value); } if (e.key === 'Escape'){ q.value=''; Till.q=''; Till.fam = null; drawTiles(); } };
  $('#clearQ').onclick = () => { q.value=''; Till.q=''; drawTiles(); q.focus(); };
  drawCats(); drawTiles(); drawCart();
  setTimeout(() => q.focus(), 50);
}

// the category tabs: only ones with something to sell, and not hidden by the manager (their items still show in All, by barcode and by name)
function drawCats(){
  const box = $('.sell .cats'); if (!box) return;
  const cats = S.categories.filter(c => c.on_till !== false && S.products.some(p => p.category_id === c.id && p.active && !p.is_ingredient));
  if (Till.cat !== 'all' && !cats.some(c => c.id === Till.cat)) Till.cat = 'all';
  box.innerHTML = [['all', t('all')], ...cats.map(c => [c.id, catName(c)])].map(([id, n]) => `<button data-c="${id}" class="${Till.cat === id ? 'on' : ''}">${esc(n)}</button>`).join('');
  $$('button', box).forEach(b => b.onclick = () => { Till.cat = b.dataset.c; Till.fam = null; $$('button', box).forEach(x => x.classList.toggle('on', x === b)); drawTiles(); });
}
function visibleProducts(){
  const nq = norm(Till.q);
  const list = S.products.filter(p => p.active && !p.is_ingredient &&
    (nq || Till.cat === 'all' || p.category_id === Till.cat) &&   // typing a name looks in every category
    (!nq || norm(p.name_ar).includes(nq) || norm(p.name_en).includes(nq) || norm(p.alt_name).includes(nq) || codeLike(p, nq) || norm(p.sku).includes(nq)));
  if (P.sortItems === 'priceUp') list.sort((a, b) => a.price - b.price);
  else if (P.sortItems === 'priceDown') list.sort((a, b) => b.price - a.price);
  else if (P.sortItems === 'name') list.sort((a, b) => pName(a).localeCompare(pName(b), 'ar'));
  // a group (e.g. all the gummies) is one tile; tapping it shows its kinds. Searching shows the kinds directly.
  const kidsSort = arr => arr.sort((a, b) => pName(a).localeCompare(pName(b), 'ar', { numeric: true }));
  if (Till.fam) return kidsSort(list.filter(p => p.family === Till.fam));
  if (nq) return list;
  const out = [], done = new Set();
  for (const p of list){
    if (!p.family){ out.push(p); continue; }
    if (done.has(p.family)) continue; done.add(p.family);
    const kids = kidsSort(list.filter(x => x.family === p.family));
    out.push(kids.length > 1 ? { fam: p.family, kids } : p);
  }
  return out;
}
// Tiles are drawn 60 at a time as you scroll, and each photo loads only when it comes into view,
// so the All tab opens as fast as a small category.
let tileList = [], tileShown = 0, tileObs;
function famTileHtml(g){
  const img = g.kids.find(k => k.image_url)?.image_url, pr = g.kids.map(k => +k.price), lo = Math.min(...pr), hi = Math.max(...pr);
  const ph = P.photos ? `<div class="ph">${img ? `<img loading="lazy" decoding="async" draggable="false" alt="" src="${esc(img)}" onload="this.classList.add('ok')" onerror="this.remove()">` : esc(g.fam.slice(0,1))}</div>` : '';
  return `<button class="tile fam-tile" data-fam="${esc(g.fam)}"><span class="fam-n">${g.kids.length}</span>${ph}<div class="pr num">${lo === hi ? money(lo) : `${r2(lo)}–${money(hi)}`}</div><div class="nm">${esc(g.fam)}</div></button>`;
}
function tileHtml(p){
  if (p.fam) return famTileHtml(p);
  const off = tileOffer(p); const low = P.lowBadge && p.track_stock && !p.is_cafe && +p.min_stock > 0 && +p.stock <= +p.min_stock;
  const ph = P.photos ? `<div class="ph">${p.image_url ? `<img loading="lazy" decoding="async" draggable="false" alt="" src="${esc(p.image_url)}" onload="this.classList.add('ok')" onerror="this.remove()">` : esc(pName(p).slice(0,1))}</div>` : '';
  return `<button class="tile" data-p="${p.id}">${off ? `<span class="badge">${esc(off)}</span>` : ''}${low ? `<span class="low">${L('قليل','low')}</span>` : ''}
    ${ph}<div class="pr num">${S.options.some(o => o.product_id === p.id) ? '&nbsp;' : (tapPrice(p) ? `<b class="tap">${money(tapPrice(p))}</b> · ` : '') + money(p.price) + (isLoose(p.unit) ? ' / ' + unitLbl(p.unit) : '')}</div><div class="nm">${esc(pName(p))}</div></button>`;
}
function drawTiles(){
  const box = $('#tiles'); if (!box) return;
  tileList = visibleProducts(); tileShown = 0;
  box.classList.toggle('nophoto', !P.photos);
  box.innerHTML = tileList.length ? '' : `<div class="muted" style="padding:12px">${L('مفيش أصناف','No items')}</div>`;
  box.scrollTop = 0;
  moreTiles();
}
function moreTiles(){
  const box = $('#tiles'); if (!box) return;
  box.querySelector('.more')?.remove();
  const next = tileList.slice(tileShown, tileShown + 60); tileShown += next.length;
  const back = tileShown === next.length && Till.fam ? `<button class="fam-back" data-famback>${LANG === 'ar' ? '→' : '←'} ${esc(Till.fam)} <span class="muted">— ${L('رجوع','back')}</span></button>` : '';
  box.insertAdjacentHTML('beforeend', back + next.map(tileHtml).join('') + (tileShown < tileList.length ? '<div class="more"></div>' : ''));
  const sentinel = box.querySelector('.more');
  if (sentinel){
    tileObs?.disconnect();
    tileObs = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) moreTiles(); }, { root: box, rootMargin: '400px' });
    tileObs.observe(sentinel);
  }
}
document.addEventListener('click', e => {
  if (e.target.closest('#tiles [data-famback]')){ Till.fam = null; drawTiles(); return; }
  const ft = e.target.closest('#tiles .fam-tile'); if (ft){ sound('tap'); Till.fam = ft.dataset.fam; drawTiles(); return; }
  const tile = e.target.closest('#tiles .tile'); if (tile){ sound('tap'); pickProduct(prodById(tile.dataset.p)); } });
document.addEventListener('dragstart', e => { if (e.target.closest && e.target.closest('#tiles, .cart')) e.preventDefault(); });

/* Scale labels (لب، سوداني…): 13 digits starting with 2 = prefix + item code (5) + weight in grams or price (5) + check digit. */
function parseScale(s){
  if (!/^2\d{11,12}$/.test(s)) return null;
  const byCode = code => { const n = +code; if (!n) return null;
    return S.products.find(x => [...codesOf(x), x.sku].some(v => v && /^\d{1,6}$/.test(v) && +v === n)); };
  for (const [pre, len] of [[2, 5], [1, 6], [1, 5]]){
    const p = byCode(s.substr(pre, len)); if (!p) continue;
    const val = +s.substr(pre + len, 5);
    if (!val) continue;
    let qty = P.scaleMode === 'price' ? (+p.price ? (val / 100) / +p.price : 0) : val / 1000;
    qty = Math.round(qty * 1000) / 1000; if (!(qty > 0)) continue;
    return { p, qty };
  }
  return null;
}
function scanOrSearch(text){
  const s = text.trim(); if (!s) return;
  const p = S.products.find(x => x.active && hasCode(x, s)) || S.products.find(x => x.active && x.sku && x.sku === s);
  if (p){ beep(true); pickProduct(p); $('#q').value=''; Till.q=''; drawTiles(); return; }
  const sc = parseScale(s);
  if (sc){ beep(true); addLine(sc.p, sc.qty, +sc.p.price, null); toast(`${pName(sc.p)} · ${sc.qty} ${L('كجم','kg')}`); $('#q').value=''; Till.q=''; drawTiles(); return; }
  const list = visibleProducts(); if (list.length === 1){ pickProduct(list[0]); $('#q').value=''; Till.q=''; drawTiles(); return; }
  beep(false); toast(L('الصنف مش موجود: ','Item not found: ') + s, true);
}

async function pickProduct(p){
  if (!p) return;
  let qty = 1, options = null, unitPrice = +p.price;
  let extra = null;
  // an item with a tap price (10 EGP of seeds) goes straight in; ⚖ on its line changes the weight. Not for returns or what an owner takes
  if (tapPrice(p) && targetList() === Till.lines && Till.mode !== 'owner') qty = Math.round(tapPrice(p) / +p.price * 1e9) / 1e9;   // kept finer than a gram, so the line is exactly that price
  else if (p.unit === 'kg'){
    const r = await askWeight(p); if (!r) return; qty = r;
  } else if (isLoose(p.unit)){
    const r = await askAmount(p); if (!r) return; qty = r;
  }
  const opts = S.options.filter(o => o.product_id === p.id);
  if (opts.length){
    const r = await askOptions(p, opts); if (!r) return; options = r.chosen; unitPrice = r.price; extra = { option_ids: r.ids, unit_cost: r.cost };
  }
  addLine(p, qty, unitPrice, options, extra);
}
function targetList(){
  if (Till.mode === 'return') return Till.outLines;
  if (Till.mode === 'exchange') return Till.exchSide === 'in' ? Till.outLines : Till.lines;
  return Till.lines;
}
function addLine(p, qty, unitPrice, options, extra){
  const list = targetList();
  // items coming back are refunded at today's shelf price, including any running offer
  if (list === Till.outLines && !options) unitPrice = unitOfferPrice(p);
  const key = p.id + '|' + JSON.stringify(options || {}) + '|' + unitPrice;
  const ex = list.find(l => l.key === key);   // the same item again joins its line: pieces add up, and so does weight
  if (ex) ex.qty = isLoose(p.unit) ? Math.round((ex.qty + qty) * 1e9) / 1e9 : r2(ex.qty + qty);
  else list.push({ key, product_id: p.id, name: pName(p), name_ar: p.name_ar, qty, unit: p.unit, unit_price: unitPrice,
    unit_cost: extra?.unit_cost ?? +p.cost, options, option_ids: extra?.option_ids || null });
  Till.paid = null; drawCart();
}

function askAmount(p){
  return new Promise(res => {
    const u = unitLbl(p.unit);
    const m = modal(`<h3>${esc(pName(p))}</h3><div class="muted">${money(p.price)} / ${esc(u)}</div>
      <label>${L('الكمية','Amount')} (${esc(u)})<input id="am" type="number" step="any" inputmode="decimal" autofocus></label>
      <div class="muted" id="amInfo"></div>
      <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('add')}</button></div>`, { onClose: () => res(null) });
    const am = m.el.querySelector('#am');
    am.oninput = () => m.el.querySelector('#amInfo').textContent = +am.value ? money(+am.value * p.price) : '';
    const ok = () => { const v = +am.value; if (v > 0){ res(Math.round(v * 1000) / 1000); m.close(); } };
    m.el.querySelector('[data-ok]').onclick = ok; am.onkeydown = e => { if (e.key === 'Enter') ok(); };
    m.el.querySelector('[data-x]').onclick = () => m.close();
  });
}
function askWeight(p){
  return new Promise(res => {
    const m = modal(`<h3>${t('weightTitle')}: ${esc(pName(p))}</h3><div class="muted">${money(p.price)} ${L('للكيلو','per kg')}</div>
      <div class="opt-group">${[125,250,500,1000].map(g => `<button data-g="${g}">${g >= 1000 ? L('1 كيلو','1 kg') : g + ' ' + t('grams')}</button>`).join('')}</div>
      <div class="grid2"><label>${t('grams')}<input id="wg" type="number" inputmode="numeric" autofocus></label>
      <label>${t('byPrice')}<input id="wp" type="number" inputmode="decimal"></label></div>
      <div class="muted" id="wInfo"></div>
      <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('add')}</button></div>`, { onClose: () => res(null) });
    const wg = m.el.querySelector('#wg'), wp = m.el.querySelector('#wp'), info = m.el.querySelector('#wInfo');
    const kg = () => wg.value ? (+wg.value / 1000) : (wp.value && +p.price ? +wp.value / +p.price : 0);
    const upd = () => { const k = kg(); info.textContent = k ? `${Math.round(k*1000)} ${t('grams')} = ${money(k * p.price)}` : ''; };
    wg.oninput = () => { wp.value = ''; upd(); }; wp.oninput = () => { wg.value = ''; upd(); };
    m.el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { res(+b.dataset.g / 1000); m.close(); });
    const ok = () => { const k = r2(kg() * 1000) / 1000; if (k > 0){ res(Math.round(k * 1000) / 1000); m.close(); } };
    m.el.querySelector('[data-ok]').onclick = ok; [wg, wp].forEach(i => i.onkeydown = e => { if (e.key === 'Enter') ok(); });
    m.el.querySelector('[data-x]').onclick = () => m.close();
  });
}
// cost of one drink: base recipe (shared by all choices) + the chosen choices' own recipes
function recipeCost(pid, optIds){
  const rows = S.recipes.filter(r => r.product_id === pid && !r.once && (!r.option_id || (optIds || []).includes(r.option_id)));
  return rows.reduce((a, r) => a + +r.qty * +(prodById(r.ingredient_id)?.cost || 0), 0);
}
function askOptions(p, opts){
  return new Promise(res => {
    const groups = [...new Set(opts.map(o => o.group_name))];
    const chosen = {}; groups.forEach(g => { chosen[g] = opts.find(o => o.group_name === g); });
    const btn = o => { const c = optColor(o.color);
      const pr = groups.length === 1 ? ` <b class="opt-pr">${r2(+p.price + (+o.price_delta || 0))}</b>`
        : (+o.price_delta ? ` <small>(${+o.price_delta > 0 ? '+' : ''}${+o.price_delta})</small>` : '');
      return `<button data-o="${o.id}" class="opt-btn${c ? ' has-c' : ''}" style="${c ? `--oc:${c}` : ''}">${c ? '<i class="odot"></i>' : ''}${esc(o.name)}${pr}</button>`; };
    const m = modal(`<h3>${esc(pName(p))}</h3>${groups.map(g => `<div><div class="muted">${esc(g)}</div><div class="opt-group opt-big" data-g="${esc(g)}">
      ${opts.filter(o => o.group_name === g).map(btn).join('')}</div></div>`).join('')}
      <div class="tot big" id="opTot" ${groups.length === 1 ? 'style="display:none"' : ''}></div>
      <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok autofocus>${t('add')}</button></div>`, { onClose: () => res(null) });
    const price = () => +p.price + Object.values(chosen).reduce((a, o) => a + (+o.price_delta || 0), 0);
    const paint = () => { m.el.querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', Object.values(chosen).some(o => o.id === b.dataset.o))); m.el.querySelector('#opTot').textContent = money(price()); };
    const done = () => { const ids = Object.values(chosen).map(o => o.id);
      const hasRec = S.recipes.some(r => r.product_id === p.id && !r.once);
      res({ price: price(), ids, cost: hasRec ? Math.round(recipeCost(p.id, ids) * 10000) / 10000 : +p.cost,
        chosen: Object.fromEntries(Object.entries(chosen).map(([g, o]) => [g, o.name])) }); m.close(); };
    m.el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { const o = opts.find(x => x.id === b.dataset.o); chosen[o.group_name] = o; paint();
      if (groups.length === 1) done(); });
    paint();
    m.el.querySelector('[data-ok]').onclick = done;
    m.el.querySelector('[data-x]').onclick = () => m.close();
  });
}

function lineHtml(l, idx, side){
  const opt = l.options ? Object.values(l.options).join('، ') : '';
  const qty = isLoose(l.unit)
    ? `<button data-side="${side}" data-i="${idx}" data-a="x" title="${t('delete')}">×</button><span>${qtyFmt(l.qty,l.unit)}</span><button data-side="${side}" data-i="${idx}" data-a="w" title="${t('weightTitle')}">⚖</button>`
    : `<button data-side="${side}" data-i="${idx}" data-a="-">−</button><span>${l.qty}</span><button data-side="${side}" data-i="${idx}" data-a="+">+</button>`;
  return `<div class="line"><div><div class="t">${esc(l.name)}</div>${opt ? `<div class="sub">${esc(opt)}</div>` : ''}
      ${l.discount ? `<div class="disc">−${money(l.discount)} ${esc(l.offer || '')}</div>` : ''}</div>
    <div class="pr num">${money(l.unit_price)}</div><div class="qty">${qty}</div>
    <div class="amt num">${money(l.unit_price * l.qty - (l.discount || 0))}</div></div>`;
}
const cartCols = () => `<div class="cart-cols"><span>${L('الصنف','Item')}</span><span>${t('price')}</span><span style="text-align:center">${L('الكمية','Qty')}</span><span style="text-align:end">${t('total')}</span></div>`;
const paySeg = () => `<div class="seg"><button class="${Till.pay==='cash'?'on':''}" data-pay="cash">${t('cash')}</button><button class="${Till.pay==='instapay'?'on':''}" data-pay="instapay">${t('instapay')}</button></div>`;

// the waiters the manager ticked, with a button each at the top of the cart
const waiters = () => Array.isArray(S.settings.waiters) ? S.settings.waiters : [];
const roundRow = v => v ? `<div class="tot"><span>${L('تقريب إنستاباي','InstaPay rounding')}</span><b class="num">${v < 0 ? '−' : '+'}${money(Math.abs(v))}</b></div>` : '';
function drawCart(){
  const el = $('#cart'); if (!el) return;
  const m = Till.mode;
  let head = '', body = '', foot = '';
  const today = fmtDate(new Date());
  const custLabel = Till.customer ? `${esc(Till.customer.name || Till.customer.phone)} · ${+Till.customer.points} ${t('points')}` : L('عميل عادي','Walk-in customer');
  if (Till.waiter && !waiters().some(w => w.id === Till.waiter)) Till.waiter = null;
  const headTop = `<div class="row" style="justify-content:space-between"><span class="muted" style="font-size:13px">${today}</span>
      ${m === 'sale' && waiters().length ? `<div class="wt">${waiters().map(w => `<button data-wt="${w.id}" class="${Till.waiter === w.id ? 'on' : ''}">${esc(w.name)}</button>`).join('')}</div>` : ''}
      ${P.print === 'ask' ? `<label class="chk"><input type="checkbox" id="prt" ${Till.printThis ? 'checked' : ''}>${t('print')}</label>` : P.print === 'auto' ? `<span class="tag green">${L('طباعة تلقائية','Auto print')}</span>` : ''}</div>
    <div class="row"><button class="btn alt sm grow" id="custBtn" style="text-align:start">${t('customer')}: ${custLabel}</button>${Till.customer ? `<button class="btn alt sm" id="custX">×</button>` : ''}</div>`;
  const held = Till.held.length && m === 'sale' ? `<div class="held">${Till.held.map((h, i) => `<button data-h="${i}">${L('معلّق','Held')} ${esc(h.label)}</button>`).join('')}</div>` : '';

  if (m === 'sale'){
    const pr = priceCart(Till.lines);
    let pointsDisc = 0;
    const loy = S.settings.loyalty || {};
    if (Till.usePoints && Till.customer && +Till.customer.points >= (loy.min_points_to_use || 0))
      pointsDisc = Math.min(pr.total, Math.floor(+Till.customer.points) * (loy.point_value_egp || 0));
    const exact = r2(pr.total - pointsDisc), total = Till.pay === 'instapay' ? instaWhole(exact) : exact, round = r2(total - exact);
    Till._calc = { ...pr, pointsDisc, total, round };
    const count = Till.lines.reduce((a, l) => a + (isLoose(l.unit) ? 1 : l.qty), 0);
    head = headTop + held;
    body = Till.lines.length ? Till.lines.map((l, i) => lineHtml(l, i, 'a')).join('') + pr.bundles.map(b => `<div class="line"><div class="disc">${L('عرض','Offer')}: ${esc(b.name)} ×${b.times}</div><div></div><div></div><div class="amt disc">−${money(b.discount)}</div></div>`).join('')
      : `<div class="empty">${t('emptyCart')}</div>`;
    const ch = Till.paid != null ? r2(Till.paid - total) : null;
    foot = `<div class="actions"><button class="btn" id="holdBtn" ${Till.lines.length ? '' : 'disabled'}>${t('hold')} (F4)</button>
        <button class="btn clear" id="clrBtn" ${Till.lines.length ? '' : 'disabled'}>${L('مسح السلة','Clear cart')}</button></div>
      <div class="tots"><div class="tot"><span>${L('عدد القطع','Quantity of items')}</span><b class="num">${count}</b></div>
      <div class="tot"><span>${t('subtotal')}</span><b class="num">${money(pr.subtotal)}</b></div>
      <div class="tot ${pr.discount ? 'green' : ''}"><span>${t('discount')}</span><b class="num">${pr.discount ? '−' + money(pr.discount) : money(0)}</b></div>
      ${Till.customer && +Till.customer.points >= (loy.min_points_to_use || 0) ? `<label class="chk"><input type="checkbox" id="usePts" ${Till.usePoints ? 'checked' : ''}>${t('usePoints')} ${pointsDisc ? `(−${money(pointsDisc)})` : ''}</label>` : ''}
      ${roundRow(round)}<div class="tot big"><span>${t('total')}</span><span class="num">${money(total)}</span></div></div>
      <div class="payrow">${paySeg()}<input type="number" inputmode="decimal" id="paidIn" placeholder="${t('paid')}" value="${Till.paid ?? ''}" ${Till.pay === 'cash' ? '' : 'disabled'}></div>
      ${Till.pay === 'cash' ? `<div class="quick" style="grid-template-columns:repeat(${P.quick.length + 1},1fr)">${P.quick.map(v => `<button data-paid="${v}">${v}</button>`).join('')}<button data-paid="exact">${L('مظبوط','Exact')}</button></div>
        <div class="change"><span>${t('change')}</span><span class="num">${ch == null ? '—' : ch < 0 ? `<span class="down">${L('ناقص','Short')} ${money(-ch)}</span>` : money(ch)}</span></div>` : ''}
      <button class="btn save" id="payBtn" ${Till.lines.length ? '' : 'disabled'}>${L('حفظ البيع','Save sale')} (F2)</button>`;
  } else if (m === 'owner'){
    const os = (S.owners || []).filter(o => o.active); if (!os.some(o => o.id === Till.owner)) Till.owner = os.length === 1 ? os[0].id : null;
    const total = r2(Till.lines.reduce((a, l) => a + l.unit_price * l.qty, 0)), who = os.find(o => o.id === Till.owner);
    Till._calc = { total };
    head = `<div class="mode-banner">${L('حاجات واخدها مالك (من غير دفع)','Things an owner takes (no payment)')}</div>
      ${os.length ? `<div class="own-pick">${os.map(o => `<button data-own="${o.id}" class="${o.id === Till.owner ? 'on' : ''}">${esc(o.name)}</button>`).join('')}</div>` : `<div class="muted">${L('ضيف أسماء الملاك الأول من الإدارة ← الملاك.','Add the owners\' names first in the manager → Owners.')}</div>`}`;
    body = Till.lines.length ? Till.lines.map((l, i) => lineHtml(l, i, 'a')).join('') : `<div class="empty">${L('اختار الاسم فوق، وبعدين دوس على اللي خده.','Pick the name above, then tap what he took.')}</div>`;
    foot = `<div class="tots"><div class="tot big"><span>${L('بسعر البيع','At selling price')}</span><span class="num">${money(total)}</span></div></div>
      <button class="btn save" id="payBtn" ${Till.lines.length && who ? '' : 'disabled'}>${who ? `${L('سجّل على','Put on')} ${esc(who.name)}` : L('اختار الاسم','Pick a name')} (F2)</button>`;
  } else if (m === 'return'){
    const exact = r2(Till.outLines.reduce((a, l) => a + l.unit_price * l.qty, 0)), refund = Till.pay === 'instapay' ? instaWhole(exact) : exact;
    Till._calc = { total: -refund, subtotal: -exact, discount: 0, round: r2(exact - refund) };
    head = `<div class="mode-banner">${t('returnTitle')}</div>`;
    body = Till.outLines.length ? Till.outLines.map((l, i) => lineHtml(l, i, 'b')).join('') : `<div class="empty">${L('امسح الصنف اللي العميل رجّعه (مثلاً البيبسي). هيرجع للمخزون.','Scan the item the customer brought back (e.g. the Pepsi). It goes back into stock.')}</div>`;
    foot = `${paySeg()}<div class="tots">${roundRow(r2(refund - exact))}<div class="tot big"><span>${t('refund')}</span><span class="num">${money(refund)}</span></div></div>
      <button class="btn save warn" id="payBtn" ${Till.outLines.length ? '' : 'disabled'}>${t('saveReturn')}</button>`;
  } else {
    const inV = r2(Till.outLines.reduce((a, l) => a + l.unit_price * l.qty, 0));
    const pr = priceCart(Till.lines); const outV = pr.total;
    const exact = r2(outV - inV), diff = Till.pay === 'instapay' ? instaWhole(exact) : exact;
    Till._calc = { total: diff, subtotal: r2(pr.subtotal - inV), discount: pr.discount, round: r2(diff - exact) };
    head = `<div class="mode-banner ex">${t('exchange')}</div>
      <div class="seg"><button class="${Till.exchSide==='in'?'on':''}" data-side-pick="in">1. ${t('exchangeIn')}</button><button class="${Till.exchSide==='out'?'on':''}" data-side-pick="out">2. ${t('exchangeOut')}</button></div>`;
    body = `<div class="exch-cols"><div><div class="exch-title">1. ${t('exchangeIn')} · ${money(inV)}</div>${Till.outLines.map((l, i) => lineHtml(l, i, 'b')).join('')}</div>
      <div><div class="exch-title">2. ${t('exchangeOut')} · ${money(outV)}</div>${Till.lines.map((l, i) => lineHtml(l, i, 'a')).join('')}</div></div>`;
    const label = diff > 0 ? `${t('customerPays')} ${money(diff)}` : diff < 0 ? `${t('giveBack')} ${money(-diff)}` : t('noDiff');
    foot = `<div class="tots"><div class="tot big" style="justify-content:center"><span class="${diff > 0 ? '' : diff < 0 ? 'down' : 'up'}">${label}</span></div></div>
      ${diff !== 0 ? paySeg() : ''}
      <button class="btn save ok" id="payBtn" ${Till.outLines.length && Till.lines.length ? '' : 'disabled'}>${t('saveExchange')}</button>`;
  }
  el.innerHTML = `<div class="cart-head">${head}</div>${cartCols()}<div class="lines">${body}</div><div class="cart-foot">${foot}</div>`;
  if (m === 'exchange') el.querySelector('.lines').style.display = 'grid';

  // events
  $$('[data-a]', el).forEach(b => b.onclick = async () => {
    const list = b.dataset.side === 'a' ? Till.lines : Till.outLines; const l = list[+b.dataset.i];
    if (b.dataset.a === '+') l.qty++;
    else if (b.dataset.a === '-') { l.qty--; if (l.qty <= 0) list.splice(+b.dataset.i, 1); }
    else if (b.dataset.a === 'x') list.splice(+b.dataset.i, 1);
    else if (b.dataset.a === 'w') { const pp = prodById(l.product_id); const k = await (pp.unit === 'kg' ? askWeight(pp) : askAmount(pp)); if (k) l.qty = k; }
    Till.paid = null; drawCart();
  });
  $$('[data-own]', el).forEach(b => b.onclick = () => { Till.owner = b.dataset.own; drawCart(); });
  $$('[data-pay]', el).forEach(b => b.onclick = () => { Till.pay = b.dataset.pay; if (Till.pay !== 'cash') Till.paid = null; drawCart(); });
  $$('[data-paid]', el).forEach(b => b.onclick = () => { Till.paid = b.dataset.paid === 'exact' ? Till._calc.total : +b.dataset.paid; drawCart(); });
  const pin = $('#paidIn', el); if (pin){ pin.onchange = () => { Till.paid = pin.value === '' ? null : +pin.value; drawCart(); }; pin.onkeydown = e => { if (e.key === 'Enter'){ Till.paid = pin.value === '' ? null : +pin.value; drawCart(); } }; }
  $$('[data-side-pick]', el).forEach(b => b.onclick = () => { Till.exchSide = b.dataset.sidePick; drawCart(); $('#q')?.focus(); });
  $$('[data-h]', el).forEach(b => b.onclick = () => resumeHeld(+b.dataset.h));
  const cb = $('#custBtn', el); if (cb) cb.onclick = pickCustomer;
  const cx = $('#custX', el); if (cx) cx.onclick = () => { Till.customer = null; Till.usePoints = false; drawCart(); };
  const up = $('#usePts', el); if (up) up.onchange = () => { Till.usePoints = up.checked; drawCart(); };
  $$('[data-wt]', el).forEach(b => b.onclick = () => { Till.waiter = Till.waiter === b.dataset.wt ? null : b.dataset.wt; sound('tap'); drawCart(); });
  const pr = $('#prt', el); if (pr) pr.onchange = () => { Till.printThis = pr.checked; P.printTick = pr.checked; savePrefs(); };
  const hb = $('#holdBtn', el); if (hb) hb.onclick = holdCart;
  const cl = $('#clrBtn', el); if (cl) cl.onclick = async () => { if (P.confirmClear && !(await confirmBox(L('مسح كل الأصناف من السلة؟','Remove everything from the cart?'), L('مسح','Clear')))) return; Till.lines = []; Till.paid = null; drawCart(); };
  const pb = $('#payBtn', el); if (pb) pb.onclick = checkout;
}

function holdCart(){
  if (!Till.lines.length) return;
  Till.held.push({ label: `${Till.held.length + 1} · ${money(priceCart(Till.lines).total)}`, lines: Till.lines, customer: Till.customer, waiter: Till.waiter });
  store.set('held', Till.held); Till.lines = []; Till.customer = null; Till.waiter = null; Till.paid = null; drawCart(); toast(L('تم تعليق الطلب','Sale held'));
}
function resumeHeld(i){
  const h = Till.held.splice(i, 1)[0]; store.set('held', Till.held);
  if (Till.lines.length){ Till.held.push({ label: `${Till.held.length + 1} · ${money(priceCart(Till.lines).total)}`, lines: Till.lines, customer: Till.customer, waiter: Till.waiter }); store.set('held', Till.held); }
  Till.lines = h.lines; Till.customer = h.customer; Till.waiter = h.waiter || null; Till.paid = null; drawCart();
}

async function pickCustomer(){
  const m = modal(`<h3>${t('customer')}</h3><label>${t('phone')}<input id="cPhone" inputmode="tel" autofocus></label>
    <label>${t('name')} <span class="muted">${L('(لعميل جديد)','(new customer)')}</span><input id="cName"></label><div id="cMsg" class="muted"></div>
    <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${L('بحث / إضافة','Find / add')}</button></div>`);
  m.el.querySelector('[data-x]').onclick = () => m.close();
  const go = async () => {
    const phone = m.el.querySelector('#cPhone').value.trim(); if (!phone) return;
    const { data, error } = await sb.from('customers').select('*').eq('phone', phone).maybeSingle();
    if (error) { m.el.querySelector('#cMsg').textContent = L('محتاج إنترنت للعملاء','Customers need internet'); return; }
    let c = data;
    if (!c){
      const name = m.el.querySelector('#cName').value.trim();
      const ins = await sb.from('customers').insert({ phone, name: name || null }).select().single();
      if (ins.error) { m.el.querySelector('#cMsg').textContent = ins.error.message; return; }
      c = ins.data; toast(L('عميل جديد اتضاف','New customer added'));
    }
    Till.customer = c; Till.usePoints = false; m.close(); drawCart();
  };
  m.el.querySelector('[data-ok]').onclick = go;
  m.el.querySelector('#cPhone').onkeydown = e => { if (e.key === 'Enter') go(); };
}

// Things an owner takes: leaves the stock like a sale, but it is not a sale and no money comes in
function saveOwnerTake(){
  const who = (S.owners || []).find(o => o.id === Till.owner); if (!who || !Till.lines.length) return;
  const items = Till.lines.map(l => ({ product_id: l.product_id, name: l.name_ar || l.name, qty: l.qty, unit_price: l.unit_price, options: l.options || null, option_ids: l.option_ids || undefined }));
  queue({ type:'rpc', name:'record_owner_take', args:{ p: { id: uuid(), created_at: new Date().toISOString(), owner_id: who.id, staff_id: S.user.id, device: S.device, items } } });
  sound('sale');
  for (const it of items){ const p = prodById(it.product_id); if (p && p.track_stock) p.stock = r3(+p.stock - it.qty); }
  store.set('products', S.products);
  toast(`${t('saved')} · ${who.name} · ${money(Till._calc.total)}`);
  Till.lines = []; Till.owner = null; Till.mode = 'sale'; go('sell');
}
async function checkout(){
  if (Till.mode === 'owner') return saveOwnerTake();
  ensureShift();
  const m = Till.mode, c = Till._calc;
  let items = [];
  const toItem = (l, sign) => ({ product_id: l.product_id, name: l.name_ar || l.name, qty: sign * l.qty, unit_price: l.unit_price,
    unit_cost: l.unit_cost, discount: sign * (l.discount || 0), options: l.options, option_ids: l.option_ids || undefined, line_total: r2(sign * (l.unit_price * l.qty - (l.discount || 0))) });
  if (m === 'sale') items = Till.lines.map(l => toItem(l, 1));
  else if (m === 'return') items = Till.outLines.map(l => toItem(l, -1));
  else items = [...Till.outLines.map(l => toItem(l, -1)), ...Till.lines.map(l => toItem(l, 1))];
  // bundle discounts are spread as a note line so totals add up
  if (m === 'sale' && c.bundles && c.bundles.length){
    const bd = c.bundles.reduce((a, b) => a + b.discount, 0);
    items.push({ product_id: null, name: L('خصم عرض: ','Bundle: ') + c.bundles.map(b => b.name).join(' + '), qty: 1, unit_price: -bd, unit_cost: 0, discount: 0, line_total: -bd });
  }
  if (m === 'sale' && c.pointsDisc){
    items.push({ product_id: null, name: L('خصم نقاط','Points discount'), qty: 1, unit_price: -c.pointsDisc, unit_cost: 0, discount: 0, line_total: -c.pointsDisc });
  }
  if (c.round) items.push(roundItem(c.round));   // so the lines still add up to the total
  const loy = S.settings.loyalty || {};
  const pointsUsed = m === 'sale' && c.pointsDisc ? Math.round(c.pointsDisc / (loy.point_value_egp || 1)) : 0;
  const pointsEarned = m === 'sale' && Till.customer && loy.egp_per_point ? Math.floor(c.total / loy.egp_per_point) : 0;
  const sale = {
    id: uuid(), created_at: new Date().toISOString(), kind: m, payment: c.total === 0 ? 'cash' : Till.pay,
    staff_id: S.user.id, shift_id: S.shift.id, device: S.device, customer_id: Till.customer?.id || null,
    subtotal: c.subtotal, discount: r2((c.discount || 0) + (c.pointsDisc || 0)), total: c.total,
    paid: m === 'sale' && Till.pay === 'cash' ? (Till.paid ?? c.total) : c.total,
    change_due: m === 'sale' && Till.pay === 'cash' && Till.paid != null ? Math.max(0, r2(Till.paid - c.total)) : 0,
    points_earned: pointsEarned, points_used: pointsUsed, items,
    ...(m === 'sale' && Till.waiter ? { waiter_id: Till.waiter, waiter_name: waiters().find(w => w.id === Till.waiter)?.name || null } : {}),
  };
  if (m === 'sale' && Till.pay === 'cash' && P.requirePaid && Till.paid == null){ toast(L('اكتب المبلغ المدفوع الأول','Enter the amount paid first'), true); $('#paidIn')?.focus(); return; }
  if (m === 'sale' && Till.pay === 'cash' && Till.paid != null && Till.paid < c.total){ toast(L('المدفوع أقل من الإجمالي','Paid is less than the total'), true); return; }
  queue({ type:'rpc', name:'record_sale', args:{ p: sale } });
  sound('sale');
  // local stock + history so the till stays right while offline
  for (const it of items){ const p = prodById(it.product_id); if (p && p.track_stock) p.stock = r2(+p.stock - it.qty); }
  store.set('products', S.products);
  const hist = store.get('todaySales', []).filter(s => s.created_at.slice(0,10) >= localDate(addDays(new Date(), -1)));
  hist.push({ ...sale, staff_name: S.user.name }); store.set('todaySales', hist);
  if (Till.customer) Till.customer.points = +Till.customer.points + pointsEarned - pointsUsed;
  if (m !== 'sale') logAct(m, { total: c.total, items: items.map(i => `${i.name} ×${i.qty}`) });
  if (P.print === 'auto' || (P.print === 'ask' && Till.printThis)) printReceipt({ ...sale, staff_name: S.user.name, _cust: Till.customer && Till.customer.phone ? { ...Till.customer } : null });
  const msg = m === 'sale' ? `${t('saved')} · ${money(c.total)}${sale.change_due ? ' · ' + t('change') + ' ' + money(sale.change_due) : ''}`
    : m === 'return' ? `${t('saved')} · ${t('giveBack')} ${money(-c.total)}` : `${t('saved')} · ${c.total > 0 ? t('customerPays') + ' ' + money(c.total) : c.total < 0 ? t('giveBack') + ' ' + money(-c.total) : t('noDiff')}`;
  toast(msg);
  Till.lines = []; Till.outLines = []; Till.paid = null; Till.customer = null; Till.waiter = null; Till.usePoints = false; Till.exchSide = 'in'; Till.printThis = !!P.printTick; Till.pay = P.payDefault;
  if (m !== 'sale') { Till.mode = 'sale'; go('sell'); } else { drawCart(); if (P.focusAfterSale) $('#q')?.focus(); }
}

/* Receipt. Printed in Arabic by default (P.receiptLang), whatever language the screen uses. */
function receiptHtml(sale, stOver){
  const st = stOver || S.settings.store || {};
  const en = P.receiptLang === 'en', R = (a, b) => en ? b : a;
  const n = v => { const x = r2(v); return Number.isInteger(x) ? String(x) : x.toFixed(2); };
  const cur = R('ج', 'EGP');
  const kind = sale.kind === 'return' ? R('مرتجع', 'RETURN') : sale.kind === 'exchange' ? R('استبدال', 'EXCHANGE') : '';
  const d = new Date(sale.created_at);
  const date = d.toLocaleDateString('en-GB', { day:'2-digit', month:'2-digit', year:'numeric' });
  const time = d.toLocaleTimeString(en ? 'en-GB' : 'ar-EG', { hour:'numeric', minute:'2-digit', hour12: !P.h24 });
  const ab = sale.kind === 'return' ? v => Math.abs(+v) : v => +v;
  const lines = txt => (txt || '').split('\n').map(x => x.trim()).filter(Boolean);
  const wide = P.paper != 58;
  const items = sale.items.map(i => {
    const name = esc(i.name) + (i.options ? ` <small>(${esc(Object.values(i.options).join('، '))})</small>` : '');
    return wide
      ? `<tr><td class="nm">${name}</td><td>${n(ab(i.qty))}</td><td>${n(i.unit_price)}</td><td><b>${n(ab(i.line_total))}</b></td></tr>`
      : `<tr><td class="nm" colspan="2">${name}</td></tr><tr class="sub"><td><span dir="ltr">${n(ab(i.qty))} × ${n(i.unit_price)}</span></td><td><b dir="ltr">${n(ab(i.line_total))}</b></td></tr>`;
  }).join('');
  const kv = (a, b, cls = '') => `<div class="kv ${cls}"><span>${a}</span><span>${b}</span></div>`;
  const cust = sale._cust;
  return `<div class="rc-head">
      ${P.printLogoName !== false && st.logo ? `<img class="rc-logo" src="${st.logo}" alt="">` : ''}
      ${P.printLogoName !== false && (st.show_name !== false || !st.logo) && st.name_ar ? `<div class="rc-name">${esc(st.name_ar)}</div>` : ''}
      ${lines(st.address).map(l => `<div class="rc-sm">${esc(l)}</div>`).join('')}
      ${st.phone ? `<div class="rc-phone">☎ <span dir="ltr">${esc(st.phone)}</span></div>` : ''}
      ${lines(st.receipt_header).map(l => `<div class="rc-sm">${esc(l)}</div>`).join('')}
    </div>
    ${kind ? `<div class="rc-kind">${kind}</div>` : ''}
    <div class="rc-meta">
      <div><span>${R('التاريخ', 'Date')}</span><b dir="ltr">${date}</b></div>
      <div><span>${R('الوقت', 'Time')}</span><b>${time}</b></div>
      <div><span>${R('رقم', 'No.')}</span><b dir="ltr">${esc(sale.id.slice(0, 6).toUpperCase())}</b></div>
      ${sale.waiter_name ? `<div><span>${R('ويتر', 'Waiter')}</span><b>${esc(sale.waiter_name)}</b></div>` : ''}
    </div>
    <table class="rc-items">
      <thead>${wide ? `<tr><th class="nm">${R('الصنف', 'Item')}</th><th>${R('كمية', 'Qty')}</th><th>${R('سعر', 'Price')}</th><th>${R('إجمالي', 'Total')}</th></tr>`
                    : `<tr><th class="nm">${R('الصنف', 'Item')}</th><th>${R('إجمالي', 'Total')}</th></tr>`}</thead>
      <tbody>${items}</tbody>
    </table>
    <div class="rc-count">${R(`عدد الأصناف: ${sale.items.length}`, `Items: ${sale.items.length}`)}</div>
    ${+sale.discount ? kv(R('المجموع', 'Subtotal'), `${n(ab(sale.subtotal))} ${cur}`) + kv(R('الخصم', 'Discount'), `- ${n(sale.discount)} ${cur}`) : ''}
    <div class="rc-total"><span>${sale.kind === 'sale' ? R('الإجمالي', 'TOTAL') : +sale.total < 0 ? R('مرتجع للعميل', 'REFUND') : +sale.total > 0 ? R('المطلوب', 'TO PAY') : R('الإجمالي', 'TOTAL')}</span><span>${n(Math.abs(+sale.total))} ${cur}</span></div>
    ${sale.paid != null && +sale.paid ? kv(R('المدفوع', 'Paid'), `${n(sale.paid)} ${cur}`) : ''}
    ${+sale.change_due ? kv(R('الباقي', 'Change'), `${n(sale.change_due)} ${cur}`, 'bold') : ''}
    ${kv(R('طريقة الدفع', 'Payment'), sale.payment === 'instapay' ? 'InstaPay' : R('كاش', 'Cash'))}
    ${+sale.discount ? `<div class="rc-save">${R(`وفّرت ${n(sale.discount)} ${cur}`, `You saved ${n(sale.discount)} ${cur}`)}</div>` : ''}
    ${cust ? kv(R('العميل', 'Customer'), esc(cust.name || cust.phone || '')) + kv(R('نقاطك', 'Your points'), n(cust.points)) : ''}
    <div class="rc-foot">${(lines(st.receipt_footer).length ? lines(st.receipt_footer) : [R('شكراً لزيارتكم', 'Thank you for visiting')]).map(l => `<div>${esc(l)}</div>`).join('')}</div>`;
}
async function printReceipt(sale){
  const one = `<div class="rcpt paper${P.paper == 58 ? 58 : 80}" dir="${P.receiptLang === 'en' ? 'ltr' : 'rtl'}">${receiptHtml(sale)}</div>`;
  const box = $('#receipt');
  box.innerHTML = Array.from({ length: Math.max(1, +P.copies || 1) }, () => one).join('<div style="break-after:page"></div>');
  let ps = $('#pageSize'); if (!ps){ ps = document.createElement('style'); ps.id = 'pageSize'; document.head.appendChild(ps); }
  // No page size here: the printer's own paper size is used, and the receipt is pinned to the left edge (see styles.css),
  // so it is on the paper even when Windows has the receipt printer set to A4.
  ps.textContent = `@media print{@page{margin:0}}`;
  await Promise.all([...box.querySelectorAll('img')].map(i => i.decode ? i.decode().catch(() => {}) : null));
  if (window.posNative && window.posNative.print){
    // desktop app: print straight to the chosen receipt printer, no print window
    const r = await window.posNative.print({ silent: true });
    if (!r.ok && r.why && !/cancel/i.test(r.why)) toast(L('الطباعة ما نجحتش: ', 'Printing failed: ') + r.why, true);
    return;
  }
  setTimeout(() => window.print(), 30);
}

/* barcode scanner works anywhere on the till screen, even when the search box isn't focused */
let scanBuf = '', scanT = 0;
document.addEventListener('keydown', e => {
  if (!$('#tiles') || $('.modal-bg')) return;
  if (e.key === 'F1'){ e.preventDefault(); $('#q').focus(); return; }
  if (e.key === 'F2'){ e.preventDefault(); $('#payBtn')?.click(); return; }
  if (e.key === 'F4'){ e.preventDefault(); holdCart(); return; }
  if (e.key === 'F6'){ e.preventDefault(); go('returns'); return; }
  if (e.key === 'F7'){ e.preventDefault(); go('exchange'); return; }
  if (e.key === 'F8'){ e.preventDefault(); go('sell'); return; }
  const inField = ['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);
  if (inField) return;
  const now = Date.now(); if (now - scanT > 80) scanBuf = ''; scanT = now;
  if (e.key === 'Enter' && scanBuf.length >= 4){ scanOrSearch(scanBuf); scanBuf = ''; e.preventDefault(); }
  else if (e.key.length === 1) scanBuf += e.key;
});
