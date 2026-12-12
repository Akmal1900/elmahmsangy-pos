/* Stock, purchases, suppliers, restock list, wastage, counts, dead stock. */
const stockTab = { tab: 'list', q: '', filter: 'all' };

function viewStock(el){
  el.className = 'view';
  const tabs = [['list', L('المخزون','Stock')], ['count', L('جرد','Count')], ['waste', L('هالك','Wastage')], ['restock', L('قائمة الشراء الشهرية','Monthly restock')], ['dead', L('أصناف واقفة','Dead stock')]];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${stockTab.tab===k?'on':''}">${n}</button>`).join('')}</div><div id="stBody"></div>`;
  $$('.tabs button', el).forEach(b => b.onclick = () => { stockTab.tab = b.dataset.t; viewStock(el); });
  ({ list: stockList, count: stockCount, waste: stockWaste, restock: restockList, dead: deadStock })[stockTab.tab]($('#stBody'));
}

function stockList(box){
  const items = S.products.filter(p => p.active && p.track_stock && !(p.is_cafe && S.recipes.some(r => r.product_id === p.id)));
  const draw = () => {
    const nq = norm(stockTab.q);
    let list = items.filter(p => !nq || norm(p.name_ar).includes(nq) || norm(p.name_en).includes(nq) || (p.barcode || '').includes(nq));
    if (stockTab.filter === 'low') list = list.filter(p => +p.min_stock > 0 && +p.stock <= +p.min_stock);
    if (stockTab.filter === 'out') list = list.filter(p => +p.stock <= 0);
    const value = items.reduce((a, p) => a + Math.max(0, +p.stock) * +p.cost, 0);
    box.querySelector('#stTable').innerHTML = `<table><thead><tr><th>${t('name')}</th><th>${t('stockQty')}</th><th>${t('cartons')}</th><th>${t('minStock')}</th><th>${t('cost')}</th></tr></thead><tbody>
      ${list.map(p => `<tr><td>${esc(pName(p))}</td><td class="num">${qtyFmt(+p.stock, p.unit)} ${+p.stock <= 0 ? `<span class="tag red">${L('خلص','out')}</span>` : +p.min_stock > 0 && +p.stock <= +p.min_stock ? `<span class="tag orange">${L('قليل','low')}</span>` : ''}</td>
        <td class="num">${+p.pieces_per_carton > 1 ? r2(+p.stock / +p.pieces_per_carton) : ''}</td><td class="num">${+p.min_stock || ''}</td>
        <td class="num">${+p.cost ? money(p.cost) : `<span class="tag red">${t('noCostWarn')}</span>`}</td></tr>`).join('')}</tbody></table>`;
    box.querySelector('#stVal').textContent = money(value);
  };
  box.innerHTML = `<div class="kpis"><div class="kpi"><div class="k">${L('قيمة المخزون بالتكلفة','Stock value at cost')}</div><div class="v num" id="stVal"></div></div>
    <div class="kpi"><div class="k">${L('أصناف قليلة','Low items')}</div><div class="v">${items.filter(p => +p.min_stock > 0 && +p.stock <= +p.min_stock).length}</div></div>
    <div class="kpi"><div class="k">${L('أصناف خلصانة','Out of stock')}</div><div class="v">${items.filter(p => +p.stock <= 0).length}</div></div></div>
    <div class="row" style="margin-bottom:10px"><input id="stQ" placeholder="${t('search')}" value="${esc(stockTab.q)}" class="grow">
    <select id="stF" style="width:auto"><option value="all">${t('all')}</option><option value="low">${L('قليل','Low')}</option><option value="out">${L('خلص','Out')}</option></select>
    <button class="btn alt" id="stRef">${t('sync')}</button></div><div class="scroll" id="stTable"></div>`;
  box.querySelector('#stF').value = stockTab.filter;
  box.querySelector('#stQ').oninput = e => { stockTab.q = e.target.value; draw(); };
  box.querySelector('#stF').onchange = e => { stockTab.filter = e.target.value; draw(); };
  box.querySelector('#stRef').onclick = async () => { await refreshData().catch(() => toast(t('offline'), true)); draw(); };
  draw();
}

/* Count mode: scan or search, type what is on the shelf, save once. */
function stockCount(box){
  if (!isOwner()) return box.innerHTML = `<p>${t('notAllowed')}</p>`;
  const counts = store.get('countDraft', {});
  const draw = () => {
    const ids = Object.keys(counts);
    box.querySelector('#cnList').innerHTML = ids.length ? `<table><thead><tr><th>${t('name')}</th><th>${L('في السيستم','In system')}</th><th>${t('counted')}</th><th>${t('difference')}</th><th></th></tr></thead><tbody>
      ${ids.map(id => { const p = prodById(id); if (!p) return ''; const d = r2(counts[id] - p.stock);
        return `<tr><td>${esc(pName(p))}</td><td class="num">${r2(p.stock)}</td><td><input type="number" step="any" data-c="${id}" value="${counts[id]}" style="width:100px"></td>
        <td class="num ${d < 0 ? 'down' : d > 0 ? 'up' : ''}">${d > 0 ? '+' : ''}${d}</td><td><button class="btn alt sm" data-x="${id}">✕</button></td></tr>`; }).join('')}</tbody></table>`
      : `<p class="muted">${L('امسح أو ابحث عن صنف، واكتب العدد اللي على الرف.','Scan or search an item and type how many are on the shelf.')}</p>`;
    $$('[data-c]', box).forEach(i => i.onchange = () => { counts[i.dataset.c] = +i.value; store.set('countDraft', counts); draw(); });
    $$('[data-x]', box).forEach(b => b.onclick = () => { delete counts[b.dataset.x]; store.set('countDraft', counts); draw(); });
  };
  box.innerHTML = `<div class="row" style="margin-bottom:10px"><input id="cnQ" placeholder="${t('search')}" class="grow" list="cnDl"><datalist id="cnDl">${S.products.filter(p => p.track_stock).map(p => `<option value="${esc(p.name_ar)}">`).join('')}</datalist>
    <button class="btn ok" id="cnSave">${L('حفظ الجرد','Save count')}</button></div><div id="cnList" class="scroll"></div>`;
  const q = box.querySelector('#cnQ');
  q.onkeydown = async e => {
    if (e.key !== 'Enter') return;
    const s = q.value.trim(); const p = S.products.find(x => x.barcode === s || x.name_ar === s || x.sku === s); if (!p) return toast(L('مش موجود','Not found'), true);
    const n = await askNumber(`${pName(p)} — ${t('counted')}`, { value: counts[p.id] ?? '' }); if (n == null) return;
    counts[p.id] = n; store.set('countDraft', counts); q.value = ''; draw(); q.focus();
  };
  box.querySelector('#cnSave').onclick = async () => {
    const items = Object.entries(counts).map(([product_id, counted]) => ({ product_id, counted }));
    if (!items.length) return;
    const { data, error } = await sb.rpc('record_count', { p: { items, staff_id: S.user.id, note: 'count ' + localDate() } });
    if (error) return toast(error.message, true);
    logAct('stock_count', { items: items.length, changed: data.changed });
    store.set('countDraft', {}); await refreshData(); toast(`${t('saved')} · ${data.changed} ${L('صنف اتعدل','items changed')}`); viewStock($('#view'));
  };
  draw();
}

function stockWaste(box){
  box.innerHTML = `<div class="card" style="max-width:560px;display:grid;gap:10px"><h3>${L('تسجيل هالك (مكسور، منتهي، اتاكل)','Record wastage (broken, expired, eaten)')}</h3>
    <label>${t('name')}<input id="wsP" list="wsDl" placeholder="${t('search')}"><datalist id="wsDl">${S.products.filter(p => p.track_stock).map(p => `<option value="${esc(p.name_ar)}">`).join('')}</datalist></label>
    <label>${L('الكمية','Quantity')}<input id="wsQ" type="number" step="any" value="1"></label>
    <label>${t('reason')}<select id="wsR"><option>${L('منتهي الصلاحية','Expired')}</option><option>${L('مكسور / تالف','Broken / damaged')}</option><option>${L('اتاكل / استهلاك','Eaten / used')}</option><option>${L('أخرى','Other')}</option></select></label>
    <button class="btn" id="wsSave">${t('save')}</button></div><div class="section" id="wsHist" style="margin-top:16px"></div>`;
  box.querySelector('#wsSave').onclick = () => {
    const name = box.querySelector('#wsP').value.trim(); const p = S.products.find(x => x.name_ar === name || x.barcode === name);
    const q = +box.querySelector('#wsQ').value; if (!p || !(q > 0)) return toast(L('اختار الصنف والكمية','Pick an item and quantity'), true);
    queue({ type:'insert', table:'stock_moves', row:{ product_id: p.id, qty_change: -q, reason:'waste', unit_cost: +p.cost, note: box.querySelector('#wsR').value, staff_id: S.user.id } });
    p.stock = r2(p.stock - q); store.set('products', S.products); logAct('waste', { item: p.name_ar, qty: q, cost: r2(q * p.cost) });
    toast(`${t('saved')} · ${L('خسارة','loss')} ${money(q * p.cost)}`); box.querySelector('#wsP').value = ''; loadWasteHist();
  };
  const loadWasteHist = async () => {
    const since = addDays(new Date(), -30).toISOString();
    const { data } = await sb.from('stock_moves').select('created_at,qty_change,unit_cost,note,product_id').eq('reason','waste').gte('created_at', since).order('created_at', { ascending:false });
    if (!data) return;
    const tot = data.reduce((a, m) => a + -m.qty_change * (+m.unit_cost || 0), 0);
    box.querySelector('#wsHist').innerHTML = `<h3>${L('الهالك آخر 30 يوم','Wastage, last 30 days')}: ${money(tot)}</h3><table><thead><tr><th>${L('الوقت','When')}</th><th>${t('name')}</th><th>${L('الكمية','Qty')}</th><th>${t('reason')}</th><th>${L('القيمة','Value')}</th></tr></thead><tbody>
      ${data.map(m => `<tr><td>${timeFmt(m.created_at)}</td><td>${esc(pName(prodById(m.product_id)))}</td><td class="num">${-m.qty_change}</td><td>${esc(m.note || '')}</td><td class="num">${money(-m.qty_change * (+m.unit_cost || 0))}</td></tr>`).join('')}</tbody></table>`;
  };
  loadWasteHist();
}

async function salesQtyByProduct(days){
  const since = addDays(startOfDay(new Date()), -days).toISOString();
  const rows = await fetchAll('sale_items', 'product_id,qty,sales!inner(created_at)', q => q.gte('sales.created_at', since).not('product_id','is',null));
  const byP = {}; for (const r of rows) byP[r.product_id] = (byP[r.product_id] || 0) + +r.qty;
  // café drinks use up their recipe ingredients
  for (const r of S.recipes) if (byP[r.product_id]) byP[r.ingredient_id] = (byP[r.ingredient_id] || 0) + byP[r.product_id] * +r.qty;
  return byP;
}

async function restockList(box){
  const cfg = S.settings.restock || { cover_days: 30, lookback_days: 30 };
  box.innerHTML = `<div class="row" style="margin-bottom:12px">
    <label style="width:170px">${L('يكفي كام يوم','Cover days')}<input id="rsCover" type="number" value="${cfg.cover_days}"></label>
    <label style="width:170px">${L('حسب مبيعات آخر (يوم)','Based on last (days)')}<input id="rsLook" type="number" value="${cfg.lookback_days}"></label>
    <button class="btn" id="rsGo" style="align-self:end">${L('احسب','Work it out')}</button>
    <button class="btn alt" id="rsCsv" style="align-self:end">CSV</button></div><div id="rsOut" class="muted">…</div>`;
  let last = [];
  const run = async () => {
    const cover = +box.querySelector('#rsCover').value || 30, look = +box.querySelector('#rsLook').value || 30;
    box.querySelector('#rsOut').textContent = '…';
    let byP; try { byP = await salesQtyByProduct(look); } catch (e) { box.querySelector('#rsOut').textContent = t('offline'); return; }
    const rows = [];
    for (const p of S.products){
      if (!p.active || !p.track_stock || (p.is_cafe && S.recipes.some(r => r.product_id === p.id))) continue;
      const sold = byP[p.id] || 0; if (sold <= 0) continue;
      const need = sold / look * cover - Math.max(0, +p.stock);
      if (need <= 0) continue;
      const ppc = +p.pieces_per_carton > 0 ? +p.pieces_per_carton : 1;
      const cartons = Math.ceil(need / ppc);
      rows.push({ p, sold, need: r2(need), cartons, ppc, cost: cartons * ppc * +p.cost });
    }
    last = rows;
    const bySup = {}; rows.forEach(r => (bySup[r.p.supplier_id || 'none'] ||= []).push(r));
    box.querySelector('#rsOut').innerHTML = Object.keys(bySup).length ? Object.entries(bySup).map(([sid, list]) => {
      const sup = S.suppliers.find(s => s.id === sid);
      return `<div class="section"><h3>${esc(sup ? sup.name : L('بدون مورد','No supplier'))} · ${money(list.reduce((a, r) => a + r.cost, 0))}</h3>
      <table><thead><tr><th>${t('name')}</th><th>${L('اشتري','Buy')}</th><th>${L('اتباع','Sold')}</th><th>${t('stockQty')}</th><th>${L('تكلفة تقريبية','Approx. cost')}</th></tr></thead><tbody>
      ${list.sort((a, b) => b.cartons - a.cartons).map(r => `<tr><td>${esc(pName(r.p))}</td><td><b>${r.ppc > 1 ? `${r.cartons} ${t('cartons')}` : `${Math.ceil(r.need)} ${r.p.unit === 'kg' ? t('kg') : t('pieces')}`}</b></td>
        <td class="num">${r2(r.sold)}</td><td class="num">${r2(r.p.stock)}</td><td class="num">${+r.p.cost ? money(r.cost) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
    }).join('') : `<p>${L('مفيش حاجة محتاجة تتشتري دلوقتي.','Nothing needs buying right now.')}</p>`;
  };
  box.querySelector('#rsGo').onclick = run;
  box.querySelector('#rsCsv').onclick = () => downloadFile(`restock-${localDate()}.csv`, [csvRow(['supplier','item','buy_cartons','pieces_per_carton','sold','stock'])]
    .concat(last.map(r => csvRow([S.suppliers.find(s => s.id === r.p.supplier_id)?.name || '', r.p.name_ar, r.cartons, r.ppc, r2(r.sold), r2(r.p.stock)]))).join('\n'));
  run();
}

async function deadStock(box){
  box.innerHTML = `<div class="row" style="margin-bottom:12px"><label style="width:200px">${L('مباعش من (يوم)','Not sold for (days)')}<input id="dsD" type="number" value="30"></label>
    <button class="btn" id="dsGo" style="align-self:end">${L('اعرض','Show')}</button></div><div id="dsOut">…</div>`;
  const run = async () => {
    const days = +box.querySelector('#dsD').value || 30;
    let byP; try { byP = await salesQtyByProduct(days); } catch { box.querySelector('#dsOut').textContent = t('offline'); return; }
    const list = S.products.filter(p => p.active && p.track_stock && +p.stock > 0 && !byP[p.id] && !p.is_ingredient)
      .map(p => ({ p, val: +p.stock * +p.cost })).sort((a, b) => b.val - a.val);
    box.querySelector('#dsOut').innerHTML = `<h3>${list.length} ${L('صنف','items')} · ${money(list.reduce((a, x) => a + x.val, 0))} ${L('فلوس واقفة','tied up')}</h3>
      <table><thead><tr><th>${t('name')}</th><th>${t('stockQty')}</th><th>${L('القيمة','Value')}</th></tr></thead><tbody>
      ${list.map(x => `<tr><td>${esc(pName(x.p))}</td><td class="num">${r2(x.p.stock)}</td><td class="num">${money(x.val)}</td></tr>`).join('')}</tbody></table>`;
  };
  box.querySelector('#dsGo').onclick = run; run();
}

/* ---------- Purchases & suppliers ---------- */
const purTab = { tab: 'new' };
function viewPurchases(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  const tabs = [['new', L('استلام بضاعة','New delivery')], ['list', L('المشتريات','Deliveries')], ['debt', L('حسابات الموردين','Supplier balances')], ['sret', L('مرتجع للمورد','Return to supplier')], ['sup', L('الموردين','Suppliers')]];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${purTab.tab===k?'on':''}">${n}</button>`).join('')}</div><div id="puBody"></div>`;
  $$('.tabs button', el).forEach(b => b.onclick = () => { purTab.tab = b.dataset.t; viewPurchases(el); });
  ({ new: purNew, list: purList, debt: purDebt, sret: supReturn, sup: supList })[purTab.tab]($('#puBody'));
}

function itemPickerRows(box, rows, cols, onChange){
  box.innerHTML = `<table><thead><tr><th>${t('name')}</th>${cols.map(c => `<th>${c.label}</th>`).join('')}<th></th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td>${esc(pName(prodById(r.product_id)))}${prodById(r.product_id)?.pieces_per_carton > 1 ? ` <span class="muted">(${+prodById(r.product_id).pieces_per_carton}/${L('كرتونة','ctn')})</span>` : ''}</td>
      ${cols.map(c => `<td><input type="number" step="any" data-i="${i}" data-k="${c.key}" value="${r[c.key] ?? ''}" style="width:110px"></td>`).join('')}
      <td><button class="btn alt sm" data-del="${i}">✕</button></td></tr>`).join('')}</tbody></table>`;
  $$('input[data-k]', box).forEach(inp => inp.oninput = () => { rows[+inp.dataset.i][inp.dataset.k] = inp.value === '' ? null : +inp.value; onChange(false); });
  $$('[data-del]', box).forEach(b => b.onclick = () => { rows.splice(+b.dataset.del, 1); onChange(true); });
}

function purNew(box){
  const d = store.get('purDraft', { supplier_id: '', items: [], paid: 0 });
  const total = () => r2(d.items.reduce((a, r) => a + (+r.cartons || 0) * (+r.carton_cost || 0) + (+r.pieces || 0) * ((+r.carton_cost || 0) / (+prodById(r.product_id)?.pieces_per_carton || 1)), 0));
  box.innerHTML = `<div class="row" style="margin-bottom:10px"><label class="grow">${t('supplier')}<select id="puSup"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
    <label class="grow">${L('أضف صنف','Add item')}<input id="puAdd" list="puDl" placeholder="${t('search')}"><datalist id="puDl">${S.products.filter(p => p.track_stock || p.is_ingredient).map(p => `<option value="${esc(p.name_ar)}">`).join('')}</datalist></label></div>
    <div id="puRows" class="scroll"></div>
    <div class="row" style="margin-top:12px"><div class="tot big grow"><span>${t('total')}</span><span class="num" id="puTot"></span></div>
    <label style="width:180px">${L('اتدفع دلوقتي','Paid now')}<input id="puPaid" type="number" value="${d.paid || 0}"></label>
    <button class="btn ok" id="puSave" style="align-self:end">${L('حفظ الاستلام','Save delivery')}</button></div>`;
  box.querySelector('#puSup').value = d.supplier_id;
  const save = () => store.set('purDraft', d);
  const draw = full => { if (full) itemPickerRows(box.querySelector('#puRows'), d.items, [{ key:'cartons', label:t('cartons') }, { key:'pieces', label:L('قطع زيادة','Loose pieces') }, { key:'carton_cost', label:L('سعر الكرتونة','Carton cost') }], draw); box.querySelector('#puTot').textContent = money(total()); save(); };
  box.querySelector('#puSup').onchange = e => { d.supplier_id = e.target.value; save(); };
  box.querySelector('#puPaid').oninput = e => { d.paid = +e.target.value; save(); };
  box.querySelector('#puAdd').onkeydown = e => { if (e.key !== 'Enter') return; const s = e.target.value.trim(); const p = S.products.find(x => x.name_ar === s || x.barcode === s); if (!p) return toast(L('مش موجود','Not found'), true);
    d.items.push({ product_id: p.id, cartons: 1, pieces: 0, carton_cost: r2(+p.cost * (+p.pieces_per_carton || 1)) || null }); e.target.value = ''; draw(true); };
  box.querySelector('#puSave').onclick = async () => {
    if (!d.supplier_id || !d.items.length) return toast(L('اختار المورد والأصناف','Pick a supplier and items'), true);
    const items = d.items.map(r => { const ppc = +prodById(r.product_id)?.pieces_per_carton || 1; return { ...r, line_total: r2((+r.cartons || 0) * (+r.carton_cost || 0) + (+r.pieces || 0) * (+r.carton_cost || 0) / ppc) }; });
    const { data, error } = await sb.rpc('record_purchase', { p: { supplier_id: d.supplier_id, items, paid: d.paid || 0, staff_id: S.user.id } });
    if (error) return toast(error.message, true);
    logAct('purchase', { supplier: S.suppliers.find(s => s.id === d.supplier_id)?.name, total: data.total });
    store.set('purDraft', { supplier_id: '', items: [], paid: 0 }); await refreshData(); toast(`${t('saved')} · ${money(data.total)}`); viewPurchases($('#view'));
  };
  draw(true);
}

async function purList(box){
  box.innerHTML = '…';
  const { data, error } = await sb.from('purchases').select('*, purchase_items(product_id,cartons,pieces,line_total)').order('created_at', { ascending:false }).limit(200);
  if (error) return box.textContent = t('offline');
  box.innerHTML = `<table><thead><tr><th>${L('التاريخ','Date')}</th><th>${t('supplier')}</th><th>${L('الأصناف','Items')}</th><th>${t('total')}</th><th>${L('الحالة','Status')}</th><th></th></tr></thead><tbody>
    ${data.map(p => `<tr><td>${timeFmt(p.created_at)}</td><td>${esc(S.suppliers.find(s => s.id === p.supplier_id)?.name || '')}</td>
      <td style="font-size:13px">${p.purchase_items.map(i => `${esc(pName(prodById(i.product_id)))} ×${+i.cartons}${+i.pieces ? '+' + +i.pieces : ''}`).join('، ')}</td>
      <td class="num">${money(p.total)}</td><td>${p.status === 'cancelled' ? `<span class="tag red">${L('ملغي','Cancelled')}</span>` : `<span class="tag green">${L('مستلم','Received')}</span>`}</td>
      <td>${p.status !== 'cancelled' ? `<button class="btn alt sm" data-cx="${p.id}">${L('إلغاء','Cancel')}</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
  $$('[data-cx]', box).forEach(b => b.onclick = async () => {
    if (!(await confirmBox(L('إلغاء الاستلام ده؟ البضاعة هتطلع من المخزون ومش هتتحسب دين.','Cancel this delivery? Its stock comes out and it no longer counts as debt.'), L('إلغاء الاستلام','Cancel delivery')))) return;
    const { error } = await sb.rpc('cancel_purchase', { pid: b.dataset.cx }); if (error) return toast(error.message, true);
    logAct('purchase_cancel', { id: b.dataset.cx }); await refreshData(); purList(box);
  });
}

async function purDebt(box){
  box.innerHTML = '…';
  const { data, error } = await sb.from('supplier_debt').select('*').order('owed', { ascending:false });
  if (error) return box.textContent = t('offline');
  box.innerHTML = `<p class="muted">${L('الاستلامات الملغية مش محسوبة.','Cancelled deliveries are not counted.')}</p><table><thead><tr><th>${t('supplier')}</th><th>${L('اشترينا','Bought')}</th><th>${L('دفعنا','Paid')}</th><th>${L('مرتجع','Returned')}</th><th>${L('علينا','We owe')}</th><th></th></tr></thead><tbody>
    ${data.map(s => `<tr><td>${esc(s.name)}</td><td class="num">${money(s.purchased)}</td><td class="num">${money(s.paid)}</td><td class="num">${money(s.returned)}</td>
      <td class="num"><b class="${+s.owed > 0 ? 'down' : ''}">${money(s.owed)}</b></td><td><button class="btn alt sm" data-pay="${s.supplier_id}">${L('سداد','Pay')}</button></td></tr>`).join('')}</tbody></table>`;
  $$('[data-pay]', box).forEach(b => b.onclick = async () => {
    const n = await askNumber(L('المبلغ المدفوع للمورد','Amount paid to supplier')); if (!n) return;
    const { error } = await sb.from('supplier_payments').insert({ supplier_id: b.dataset.pay, amount: n, note: 'payment' }); if (error) return toast(error.message, true);
    logAct('supplier_payment', { supplier: b.dataset.pay, amount: n }); purDebt(box);
  });
}

function supReturn(box){
  const d = { supplier_id: '', items: [] };
  box.innerHTML = `<p class="muted">${L('بضاعة منتهية أو تالفة راجعة للمورد: بتطلع من المخزون وبتتخصم من حسابه.','Expired or damaged goods going back: they leave stock and come off what you owe.')}</p>
    <div class="row" style="margin-bottom:10px"><label class="grow">${t('supplier')}<select id="srSup"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
    <label class="grow">${L('أضف صنف','Add item')}<input id="srAdd" list="srDl"><datalist id="srDl">${S.products.filter(p => p.track_stock).map(p => `<option value="${esc(p.name_ar)}">`).join('')}</datalist></label></div>
    <div id="srRows"></div><div class="row" style="margin-top:12px"><label style="width:200px">${L('الخصم من الحساب','Credit')}<input id="srCredit" type="number"></label>
    <button class="btn ok" id="srSave" style="align-self:end">${t('save')}</button></div>`;
  const credit = () => r2(d.items.reduce((a, r) => a + (+r.qty || 0) * (+r.unit_cost || 0), 0));
  const draw = full => { if (full) itemPickerRows(box.querySelector('#srRows'), d.items, [{ key:'qty', label:L('الكمية (قطع)','Qty (pieces)') }, { key:'unit_cost', label:L('تكلفة القطعة','Cost per piece') }], draw); box.querySelector('#srCredit').value = credit(); };
  box.querySelector('#srSup').onchange = e => d.supplier_id = e.target.value;
  box.querySelector('#srAdd').onkeydown = e => { if (e.key !== 'Enter') return; const p = S.products.find(x => x.name_ar === e.target.value.trim() || x.barcode === e.target.value.trim()); if (!p) return;
    d.items.push({ product_id: p.id, qty: 1, unit_cost: +p.cost }); if (!d.supplier_id && p.supplier_id){ d.supplier_id = p.supplier_id; box.querySelector('#srSup').value = p.supplier_id; } e.target.value = ''; draw(true); };
  box.querySelector('#srSave').onclick = async () => {
    if (!d.supplier_id || !d.items.length) return toast(L('اختار المورد والأصناف','Pick a supplier and items'), true);
    const { error } = await sb.rpc('record_supplier_return', { p: { supplier_id: d.supplier_id, items: d.items, credit: +box.querySelector('#srCredit').value || 0, note: 'return to supplier' } });
    if (error) return toast(error.message, true);
    logAct('supplier_return', { supplier: d.supplier_id, credit: +box.querySelector('#srCredit').value }); await refreshData(); toast(t('saved')); supReturn(box);
  };
  draw(true);
}

function supList(box){
  box.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn" id="spAdd">+ ${L('مورد جديد','New supplier')}</button></div>
    <table><thead><tr><th>${t('name')}</th><th>${t('phone')}</th><th>${L('ملاحظات','Notes')}</th></tr></thead><tbody>
    ${S.suppliers.map(s => `<tr class="click" data-s="${s.id}"><td>${esc(s.name)}</td><td>${esc(s.phone || '')}</td><td>${esc(s.notes || '')}</td></tr>`).join('')}</tbody></table>`;
  const edit = s => {
    const m = modal(`<h3>${s ? t('edit') : t('add')}</h3><label>${t('name')}<input id="sN" value="${esc(s?.name || '')}"></label><label>${t('phone')}<input id="sP" value="${esc(s?.phone || '')}"></label>
      <label>${L('ملاحظات','Notes')}<textarea id="sT">${esc(s?.notes || '')}</textarea></label><div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`);
    m.el.querySelector('[data-x]').onclick = () => m.close();
    m.el.querySelector('[data-ok]').onclick = async () => {
      const row = { name: m.el.querySelector('#sN').value.trim(), phone: m.el.querySelector('#sP').value.trim() || null, notes: m.el.querySelector('#sT').value.trim() || null };
      if (!row.name) return;
      const { error } = s ? await sb.from('suppliers').update(row).eq('id', s.id) : await sb.from('suppliers').insert(row);
      if (error) return toast(error.message, true); await refreshData(); m.close(); supList(box);
    };
  };
  box.querySelector('#spAdd').onclick = () => edit(null);
  $$('[data-s]', box).forEach(r => r.onclick = () => edit(S.suppliers.find(s => s.id === r.dataset.s)));
}
