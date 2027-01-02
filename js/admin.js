/* Shift & cash, items, offers, customers, staff & log, settings. */

/* ---------- Shift ---------- */
function shiftTotalsLocal(shiftId){
  const sales = store.get('todaySales', []).filter(s => s.shift_id === shiftId);
  const cashEntries = store.get('shiftCash', []).filter(c => c.shift_id === shiftId);
  const sum = (arr, f) => r2(arr.reduce((a, x) => a + f(x), 0));
  const sale = sales.filter(s => s.kind === 'sale'), ret = sales.filter(s => s.kind === 'return'), ex = sales.filter(s => s.kind === 'exchange');
  return {
    count: sale.length,
    salesCash: sum(sale.filter(s => s.payment === 'cash'), s => s.total), salesInsta: sum(sale.filter(s => s.payment === 'instapay'), s => s.total),
    refundsCash: sum(ret.filter(s => s.payment === 'cash'), s => -s.total), refundsInsta: sum(ret.filter(s => s.payment === 'instapay'), s => -s.total),
    exchangeCash: sum(ex.filter(s => s.payment === 'cash'), s => s.total), exchangeInsta: sum(ex.filter(s => s.payment === 'instapay'), s => s.total),
    income: sum(cashEntries.filter(c => c.kind === 'income'), c => c.amount), expense: sum(cashEntries.filter(c => c.kind === 'expense'), c => c.amount),
  };
}
function viewShift(el){
  el.className = 'view';
  ensureShift();
  const x = shiftTotalsLocal(S.shift.id), fl = cashFloat();
  const cashTaken = r2(x.salesCash - x.refundsCash + x.exchangeCash + x.income - x.expense);   // cash made this shift, without the float
  el.innerHTML = `<h2>${t('shift')}: ${esc(S.shift.staff_name || S.user.name)} · ${L('من','since')} ${timeFmt(S.shift.opened_at)}</h2>
    <div class="kpis">
      <div class="kpi"><div class="k">${L('مبيعات كاش','Cash sales')} (${x.count})</div><div class="v num">${money(x.salesCash)}</div></div>
      <div class="kpi"><div class="k">${L('مبيعات إنستاباي','InstaPay sales')}</div><div class="v num">${money(x.salesInsta)}</div></div>
      <div class="kpi"><div class="k">${L('مرتجعات كاش','Cash refunds')}</div><div class="v num down">${money(x.refundsCash)}</div></div>
      <div class="kpi"><div class="k">${L('فرق استبدال كاش','Exchange cash difference')}</div><div class="v num">${money(x.exchangeCash)}</div></div>
      <div class="kpi"><div class="k">${t('income')} / ${t('expense')}</div><div class="v num">${money(x.income)} / ${money(x.expense)}</div></div>
      <div class="kpi main"><div class="k">${L('الكاش المفروض يتسلم','Cash to hand over')}</div><div class="v num">${money(cashTaken)}</div></div>
    </div>
    <div class="grid2">
      <div class="card" style="display:grid;gap:10px"><h3>${t('expense')} / ${t('income')}</h3>
        <div class="row"><select id="ceK" style="width:auto"><option value="expense">${t('expense')}</option><option value="income">${t('income')}</option></select>
        <input id="ceA" type="number" placeholder="${t('amount')}" style="width:130px"></div>
        <input id="ceR" placeholder="${t('reason')}" list="ceDl"><datalist id="ceDl"><option value="${L('مرتب','Salary')}"><option value="${L('كهرباء','Electricity')}"><option value="${L('شاي وقهوة للمحل','Shop tea/coffee')}"><option value="${L('نقل بضاعة','Delivery fare')}"><option value="${L('أكياس','Bags')}"></datalist>
        <button class="btn" id="ceSave">${t('save')}</button></div>
      <div class="card" style="display:grid;gap:10px"><h3>${t('closeShift')}</h3>
        <label>${L('الكاش المعدود','Counted cash')}<input id="clCnt" type="number" inputmode="decimal"></label><div id="clDiff" class="tot big"></div>
        <label>${L('ملاحظة','Note')}<input id="clNote"></label>
        <button class="btn dark" id="clGo">${t('closeShift')}</button>
        <div class="muted" style="font-size:12.5px">${L('عند القفل بيتنزل ملف مبيعات اليوم (CSV) تلقائياً، والوردية الجديدة بتبدأ لوحدها مع أول دخول.','On close, today\'s sales file (CSV) downloads, and the next shift starts by itself at the next sign-in.')}</div></div>
    </div><div id="daySum" style="margin-top:20px"></div>`;
  $('#clCnt').oninput = e => { const d = r2(+e.target.value - cashTaken); $('#clDiff').innerHTML = e.target.value === '' ? '' : `<span>${t('difference')}</span><span class="num ${d < 0 ? 'down' : d > 0 ? 'up' : ''}">${d > 0 ? '+' : ''}${money(d)}</span>`; };
  $('#ceSave').onclick = () => {
    const row = { id: uuid(), kind: $('#ceK').value, amount: +$('#ceA').value, reason: $('#ceR').value.trim(), staff_id: S.user.id, shift_id: S.shift.id, created_at: new Date().toISOString() };
    if (!(row.amount > 0) || !row.reason) return toast(L('اكتب المبلغ والسبب','Enter amount and reason'), true);
    queue({ type:'insert', table:'cash_entries', row }); const l = store.get('shiftCash', []); l.push(row); store.set('shiftCash', l);
    logAct(row.kind, { amount: row.amount, reason: row.reason }); toast(t('saved')); viewShift(el);
  };
  $('#clGo').onclick = async () => {
    if ($('#clCnt').value === '') return toast(L('اكتب الكاش المعدود','Enter the counted cash'), true);
    const counted = +$('#clCnt').value;
    if (!(await confirmBox(`${t('closeShift')}? ${t('difference')}: ${money(counted - cashTaken)}`, t('closeShift')))) return;
    // stored with the float added back, so the shift record shows the whole drawer
    queue({ type:'update', table:'shifts', id: S.shift.id, row:{ closed_at: new Date().toISOString(), expected_cash: r2(cashTaken + fl), counted_cash: r2(counted + fl), note: $('#clNote').value || null } });
    logAct('shift_close', { expected: cashTaken, counted, diff: r2(counted - cashTaken) });
    const sid = S.shift.id; S.shift = null; store.set('shift', null);
    store.set('shiftCash', store.get('shiftCash', []).filter(c => c.shift_id !== sid));
    await flush(); exportDaySales(localDate()).catch(() => {});
    toast(t('saved')); signOutNow();
  };
  daySummary($('#daySum'));
}

async function daySummary(box, day = localDate()){
  if (!box) return;
  try {
    const from = startOfDay(new Date(day)), to = addDays(from, 1);
    const [sales, cash, md] = await Promise.all([
      fetchAll('sales', 'kind,payment,total,discount', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString())),
      fetchAll('cash_entries', 'kind,amount', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString())),
      isOwner() ? sb.from('money_days').select('insta_in,cash_in').eq('day', day).maybeSingle().then(r => r.data).catch(() => null) : null,
    ]);
    const sum = (f, arr = sales) => r2(arr.filter(f).reduce((a, s) => a + +s.total, 0));
    const inc = r2(cash.filter(c => c.kind === 'income').reduce((a, c) => a + +c.amount, 0)), exp = r2(cash.filter(c => c.kind === 'expense').reduce((a, c) => a + +c.amount, 0));
    const cashTill = r2(sum(s => s.payment === 'cash') + inc - exp), instaTill = sum(s => s.payment === 'instapay');
    const cashIn = md && md.cash_in != null ? +md.cash_in : cashTill, instaIn = md && md.insta_in != null ? +md.insta_in : instaTill;
    const diffNote = (real, till) => real !== till ? `<div class="muted" style="font-size:12px">${L('السيستم','System')} ${money(till)} · <span class="${real > till ? 'up' : 'down'}">${real > till ? '+' : ''}${money(r2(real - till))}</span></div>` : '';
    box.innerHTML = `<h3>${L('ملخص اليوم (كل الأجهزة)','Today, all tills')} · ${day}</h3><div class="kpis">
      <div class="kpi"><div class="k">${L('المبيعات','Sales')} (${sales.filter(s => s.kind === 'sale').length})</div><div class="v num">${money(sum(s => s.kind === 'sale'))}</div></div>
      <div class="kpi"><div class="k">${L('خصومات','Discounts')}</div><div class="v num">${money(sales.filter(s => s.kind === 'sale').reduce((a, s) => a + +s.discount, 0))}</div></div>
      <div class="kpi"><div class="k">${L('مرتجعات','Returns')}</div><div class="v num down">${money(-sum(s => s.kind === 'return'))}</div></div>
      <div class="kpi"><div class="k">${L('إنستاباي','InstaPay')}</div><div class="v num">${money(instaIn)}</div>${diffNote(instaIn, instaTill)}</div>
      <div class="kpi"><div class="k">${t('income')} / ${t('expense')}</div><div class="v num">${money(inc)} / ${money(exp)}</div></div>
      <div class="kpi"><div class="k">${L('صافي الكاش','Net cash')}</div><div class="v num">${money(cashIn)}</div>${diffNote(cashIn, cashTill)}</div></div>`;
  } catch { box.innerHTML = `<p class="muted">${t('offline')}</p>`; }
}

async function exportDaySales(day){
  const from = startOfDay(new Date(day)), to = addDays(from, 1);
  const rows = await fetchAll('sale_items', 'product_id,name,qty,unit_price,unit_cost,discount,line_total,sales!inner(created_at,kind,payment,bill_no)',
    q => q.gte('sales.created_at', from.toISOString()).lt('sales.created_at', to.toISOString()));
  const by = {};
  for (const r of rows){
    const k = r.product_id || r.name; const p = prodById(r.product_id);
    const o = by[k] ||= { name: p ? p.name_ar : r.name, category: p ? catName(S.categories.find(c => c.id === p.category_id)) : '', qty: 0, sales: 0, cost: 0, returned: 0 };
    if (+r.qty < 0) o.returned += -r.qty; else o.qty += +r.qty;
    o.sales += +r.line_total; o.cost += +r.qty * +r.unit_cost;
  }
  const lines = [csvRow(['date','item','category','qty_sold','qty_returned','net_sales','cost','profit'])]
    .concat(Object.values(by).map(o => csvRow([day, o.name, o.category, r2(o.qty), r2(o.returned), r2(o.sales), r2(o.cost), r2(o.sales - o.cost)])));
  downloadFile(`sales-by-item-${day}.csv`, lines.join('\n'));
}

/* ---------- Items ---------- */
const F0 = () => ({ sup: [], price: ['', ''], cost: ['', ''], stock: ['', ''], margin: ['', ''], state: 'all', unit: 'all', active: 'all', miss: [], sort: 'name' });
const itemsTab = { q: '', cat: 'all', kind: 'sell', open: new Set(), f: F0(), showF: false };
const filterCount = f => (f.sup.length ? 1 : 0) + ['price', 'cost', 'stock', 'margin'].filter(k => f[k][0] !== '' || f[k][1] !== '').length + ['state', 'unit', 'active'].filter(k => f[k] !== 'all').length + f.miss.length + (f.sort !== 'name' ? 1 : 0);
const marginOf = p => +p.price ? (p.price - p.cost) / p.price * 100 : 0;
function passFilter(p, f){
  const inR = (v, [lo, hi]) => (lo === '' || v >= +lo) && (hi === '' || v <= +hi), st = +p.stock;
  if (f.sup.length && !f.sup.includes(p.supplier_id || 'none')) return false;
  if (!inR(+p.price, f.price) || !inR(+p.cost, f.cost) || !inR(marginOf(p), f.margin)) return false;
  if ((f.stock[0] !== '' || f.stock[1] !== '') && (!p.track_stock || !inR(st, f.stock))) return false;
  if (f.state !== 'all' && (!p.track_stock || !({ in: st > 0, out: st === 0, neg: st < 0, low: +p.min_stock > 0 && st <= +p.min_stock })[f.state])) return false;
  if (f.unit !== 'all' && (f.unit === 'loose') !== isLoose(p.unit)) return false;
  if (f.active !== 'all' && (f.active === 'on') !== !!p.active) return false;
  const M = { cost: !(+p.cost), sup: !p.supplier_id, code: !codesOf(p).length, photo: !p.image_url, cat: !p.category_id };
  return f.miss.every(k => M[k]);
}
const SORTS = () => [['name', L('الاسم (أ - ي)','Name (A - Z)')], ['priceUp', L('السعر: من الأقل للأعلى','Price: low to high')], ['priceDown', L('السعر: من الأعلى للأقل','Price: high to low')],
  ['stockUp', L('المخزون: من الأقل للأكتر','Stock: low to high')], ['stockDown', L('المخزون: من الأكتر للأقل','Stock: high to low')], ['costUp', L('التكلفة: من الأقل للأعلى','Cost: low to high')], ['costDown', L('التكلفة: من الأعلى للأقل','Cost: high to low')],
  ['marginUp', L('الربح %: من الأقل للأعلى','Margin: low to high')], ['marginDown', L('الربح %: من الأعلى للأقل','Margin: high to low')], ['edited', L('آخر تعديل','Last edited')], ['newest', L('الأجدد إضافة','Newest')]];
function sortItemsBy(list, k){
  if (k === 'edited' || k === 'newest'){ const c = k === 'edited' ? 'updated_at' : 'created_at'; return list.sort((a, b) => String(b[c] || '').localeCompare(String(a[c] || ''))); }
  const g = { price: p => +p.price, cost: p => +p.cost, margin: marginOf, stock: p => p.track_stock ? +p.stock : null }[k.replace(/Up|Down/, '')]; if (!g) return list.sort(byName);
  const d = k.endsWith('Down') ? -1 : 1;
  return list.sort((a, b) => { const x = g(a), y = g(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x - y) * d || byName(a, b); });   // items with no stock of their own go last
}
/* A stock number that can be typed right in the list. Saved as a stock count, so the history shows it. */
const stockCell = p => p.track_stock ? `<span class="stk"><input type="number" step="any" inputmode="decimal" class="${+p.stock < 0 ? 'down' : ''}" data-stk="${p.id}" value="${r3(p.stock)}" title="${L('اكتب الكمية ودوس Enter','Type the quantity and press Enter')}">${isLoose(p.unit) ? `<small class="muted">${esc(unitLbl(p.unit))}</small>` : ''}</span>` : '—';
function wireStock(box){
  const all = [...box.querySelectorAll('[data-stk]')];
  all.forEach((i, n) => {
    i.onfocus = () => i.select();
    i.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); const nx = all[n + 1]; nx ? nx.focus() : i.blur(); } else if (e.key === 'Escape'){ i.value = r3(prodById(i.dataset.stk).stock); i.blur(); } };
    i.onchange = async () => {
      const p = prodById(i.dataset.stk), was = r3(p.stock); if (i.value.trim() === '' || isNaN(+i.value)){ i.value = was; return; }
      const v = r3(i.value); if (v === was){ i.value = was; return; }
      i.classList.add('busy');
      const { error } = await sb.rpc('record_count', { p: { items: [{ product_id: p.id, counted: v }], staff_id: S.user.id, note: L('تعديل من القايمة','Set in the items list') } }).then(r => r, e => ({ error: e }));
      i.classList.remove('busy');
      if (error){ i.value = was; return toast(error.message, true); }
      const now = prodById(p.id); now.stock = v; dropOldReloads(); store.set('products', S.products);
      i.value = v; i.classList.toggle('down', v < 0);
      const fam = now.family && [...box.querySelectorAll('[data-famstk]')].find(x => x.dataset.famstk === now.family);
      if (fam) fam.textContent = r2(sum(S.products.filter(k => k.family === now.family && k.track_stock && !k.is_ingredient), k => +k.stock));
      logAct('stock_count', { item: now.name_ar, from: was, to: v }); toast(`${pName(now)}: \u2066${was} → ${v}\u2069`);
    };
  });
}
function viewProducts(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  const nSup = S.products.filter(p => p.is_ingredient).length;
  el.innerHTML = `<div class="kind-row"><div class="seg" id="ipKind"><button data-k="sell" class="${itemsTab.kind === 'sell' ? 'on' : ''}">${L('أصناف البيع','Items for sale')}</button><button data-k="sup" class="${itemsTab.kind === 'sup' ? 'on' : ''}">${L('بضاعة','Supplies')} (${nSup})</button></div><span class="grow"></span>${itemsTab.kind === 'sup' ? '' : `<button class="btn alt sm" id="ipImp">⬆ ${L('استيراد','Import')}</button>`}<button class="btn alt sm" id="ipExp" title="${L('ينزّل كل الأصناف والبضاعة في ملف إكسل','Downloads every item and supply as an Excel file')}">⬇ ${L('تصدير','Export')}</button></div>
    <div class="row" style="margin-bottom:10px"><input id="ipQ" class="grow" placeholder="${L('ابحث بالاسم أو المورد أو امسح الباركود…','Search by name, supplier or barcode…')}" value="${esc(itemsTab.q)}">
    <select id="ipC" style="width:auto;${itemsTab.kind === 'sup' ? 'display:none' : ''}"><option value="all">${t('all')}</option><option value="nocost">${L('بدون تكلفة','No cost')}</option><option value="nosup">${L('بدون مورد','No supplier')}</option>${S.categories.map(c => `<option value="${c.id}">${esc(catName(c))}</option>`).join('')}</select>
    <button class="btn" id="ipAdd">+ ${itemsTab.kind === 'sup' ? L('بضاعة جديدة','New supply') : L('صنف جديد','New item')}</button>${itemsTab.kind === 'sup' ? '' : `<button class="btn alt" id="ipFam">${L('جمّع أصناف','Group items')}</button><button class="btn alt" id="ipCats">${L('الأقسام','Categories')}</button>`}<button class="btn alt" id="ipFil">⚙ ${L('فلتر وترتيب','Filter & sort')}<span id="ipFn"></span></button></div>
    <div id="ipFbox"></div>
    <div class="scroll" id="ipList"></div>`;
  $('#ipC').value = itemsTab.cat;
  const draw = () => {
    const nq = norm(itemsTab.q);
    const supHit = new Set(nq ? S.suppliers.filter(s => norm(s.name).includes(nq)).map(s => s.id) : []);   // typing a supplier's name shows his items
    const list = S.products.filter(p => (!nq || norm(p.name_ar).includes(nq) || norm(p.name_en).includes(nq) || norm(p.alt_name).includes(nq) || codeLike(p, nq) || supHit.has(p.supplier_id))
      && (itemsTab.kind === 'sup' ? p.is_ingredient : !p.is_ingredient)
      && (itemsTab.kind === 'sup' || itemsTab.cat === 'all' || (itemsTab.cat === 'nocost' ? !(+p.cost) && !p.is_cafe : itemsTab.cat === 'nosup' ? !p.supplier_id && p.track_stock : p.category_id === itemsTab.cat)) && passFilter(p, itemsTab.f));
    sortItemsBy(list, itemsTab.f.sort);
    const nf = filterCount(itemsTab.f); $('#ipFn').textContent = nf ? ` (${nf})` : ''; $('#ipFil').classList.toggle('on', !!nf);
    if ($('#ipHits')) $('#ipHits').textContent = `${list.length} ${itemsTab.kind === 'sup' ? L('بضاعة','supplies') : L('صنف','items')}`;
    if (itemsTab.kind === 'sup'){
      const usedIn = id => [...new Set(S.recipes.filter(r => r.ingredient_id === id).map(r => r.product_id))].map(x => pName(prodById(x))).filter(Boolean);
      $('#ipList').innerHTML = `<p class="muted">${L('البضاعة دي مش بتظهر في برنامج البيع. بتنقص لوحدها لما المشروب اللي بيستخدمها يتباع.','Supplies never show on the till. They go down by themselves when a drink that uses them is sold.')}</p>
      <table><thead><tr><th>${t('name')}</th><th>${t('unit')}</th><th>${t('cost')}</th><th>${t('stockQty')}</th><th>${L('بيدخل في','Used in')}</th></tr></thead><tbody>
      ${list.map(p => { const u = usedIn(p.id); return `<tr class="click" data-p="${p.id}"><td>${esc(pName(p))}</td><td>${esc(unitLbl(p.unit))}</td>
        <td class="num">${+p.cost ? money(p.cost) + ' / ' + esc(unitLbl(p.unit)) : `<span class="tag red">${t('noCostWarn')}</span>`}</td>
        <td class="num">${stockCell(p)}</td>
        <td class="muted">${u.length ? esc(u.slice(0, 4).join('، ')) + (u.length > 4 ? ` +${u.length - 4}` : '') : '—'}</td></tr>`; }).join('')}</tbody></table>`;
      $$('[data-p]').forEach(r => r.onclick = e => { if (!e.target.closest('.stk')) editProduct(prodById(r.dataset.p), draw); });
      wireStock($('#ipList')); return;
    }
    // items that share a group (e.g. gummy: banana, cola, dino…) show as one row that opens; the till still shows each one on its own
    const prow = (p, child) => { const m = +p.price ? (p.price - p.cost) / p.price * 100 : 0;
        return `<tr class="click ${child ? 'fam-child' : ''}" data-p="${p.id}"><td>${child ? '<span class="fam-ind">↳</span> ' : ''}${esc(pName(p))} ${p.note ? `<span class="note-ic" title="${esc(p.note)}">📝</span>` : ''} ${p.active ? '' : `<span class="tag">${L('موقوف','inactive')}</span>`} ${p.is_cafe ? `<span class="tag">${L('كافيه','café')}</span>` : ''} ${isLoose(p.unit) ? `<span class="tag">${esc(unitLbl(p.unit))}</span>` : ''} ${S.options.some(o => o.product_id === p.id) ? `<span class="tag">${L('أحجام/أنواع','variants')}</span>` : ''}</td>
        <td>${esc(catName(S.categories.find(c => c.id === p.category_id)))}</td><td class="num">${money(p.price)}</td>
        <td class="num">${+p.cost ? money(p.cost) : `<span class="tag red">${t('noCostWarn')}</span>`}</td><td class="num">${+p.cost ? Math.round(m) + '%' : ''}</td>
        <td class="num">${esc(codesOf(p)[0] || '')}${codesOf(p).length > 1 ? ` <span class="tag" title="${esc(codesOf(p).join('  '))}">+${codesOf(p).length - 1}</span>` : ''}</td><td class="num">${stockCell(p)}</td></tr>`; };
    const fams = {}; list.forEach(p => { if (p.family) (fams[p.family] ||= []).push(p); });
    const range = (arr, f) => { const v = arr.map(f).filter(x => x > 0), lo = Math.min(...v), hi = Math.max(...v); return !v.length ? '—' : lo === hi ? money(lo) : `${r2(lo)}–${money(hi)}`; };
    const seen = new Set(), out = [];
    for (const p of list){
      if (!p.family || itemsTab.f.sort !== 'name'){ out.push(prow(p)); continue; }   // sorted by a number: every item on its own row
      if (seen.has(p.family)) continue; seen.add(p.family);
      const kids = fams[p.family], open = !!nq || itemsTab.open.has(p.family), cats = [...new Set(kids.map(k => k.category_id))];
      out.push(`<tr class="click fam-row" data-fam="${esc(p.family)}"><td><span class="fam-ar">${open ? '▾' : '▸'}</span> <b>${esc(p.family)}</b> <span class="tag">${kids.length} ${L('نوع','kinds')}</span>
          <button class="btn alt sm" data-famadd="${esc(p.family)}" title="${L('ضيف نوع جديد للمجموعة دي','Add a new kind to this group')}">+ ${L('نوع','kind')}</button></td>
        <td>${cats.length === 1 ? esc(catName(S.categories.find(c => c.id === cats[0]))) : L('متنوع','mixed')}</td><td class="num">${range(kids, k => +k.price)}</td><td class="num">${range(kids, k => +k.cost)}</td><td></td><td></td>
        <td class="num" data-famstk="${esc(p.family)}">${kids.some(k => k.track_stock) ? r2(sum(kids.filter(k => k.track_stock), k => +k.stock)) : '—'}</td></tr>`);
      if (open) kids.forEach(k => out.push(prow(k, true)));
    }
    $('#ipList').innerHTML = `<table><thead><tr><th>${t('name')}</th><th>${t('category')}</th><th>${t('price')}</th><th>${t('cost')}</th><th>${L('ربح','Margin')}</th><th>${t('barcode')}</th><th>${t('stockQty')}</th></tr></thead><tbody>
      ${out.join('')}</tbody></table>`;
    $$('[data-fam]').forEach(r => r.onclick = e => { if (e.target.closest('[data-famadd]')) return; const f = r.dataset.fam; itemsTab.open.has(f) ? itemsTab.open.delete(f) : itemsTab.open.add(f); draw(); });
    $$('[data-famadd]').forEach(b => b.onclick = () => { const k = list.find(p => p.family === b.dataset.famadd) || S.products.find(p => p.family === b.dataset.famadd);
      itemsTab.open.add(b.dataset.famadd); draw();
      editProduct({ name_ar: '', family: k.family, category_id: k.category_id, supplier_id: k.supplier_id, unit: k.unit, price: k.price, cost: k.cost, pieces_per_carton: k.pieces_per_carton, pieces_per_box: k.pieces_per_box, packs: k.packs, min_stock: k.min_stock, track_stock: k.track_stock, active: true }, draw); });
    $$('[data-p]').forEach(r => r.onclick = e => { if (!e.target.closest('.stk')) editProduct(prodById(r.dataset.p), draw); });
    wireStock($('#ipList'));
  };
  const drawFilter = () => {
    const f = itemsTab.f, box = $('#ipFbox'), sup = itemsTab.kind === 'sup'; if (!itemsTab.showF){ box.innerHTML = ''; return; }
    const range = (k, lbl) => `<label class="rng"><span>${lbl}</span><span class="row"><input type="number" step="any" data-fr="${k}" data-i="0" value="${f[k][0]}" placeholder="${L('من','from')}"><input type="number" step="any" data-fr="${k}" data-i="1" value="${f[k][1]}" placeholder="${L('إلى','to')}"></span></label>`;
    const pick = (k, lbl, os) => `<label><span>${lbl}</span><select data-fs="${k}">${os.map(([v, n]) => `<option value="${v}" ${f[k] === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const chip = (attr, v, n, on) => `<button class="${on ? 'on' : ''}" data-${attr}="${v}">${esc(n)}</button>`;
    box.innerHTML = `<div class="card fbox"><div class="fgrid">
      ${pick('sort', L('الترتيب','Sort by'), SORTS())}
      ${pick('state', L('المخزون','Stock'), [['all', t('all')], ['in', L('موجود','In stock')], ['out', L('خلصان (0)','Out (0)')], ['neg', L('تحت الصفر','Below zero')], ['low', L('قليل (عند الحد الأدنى)','Low (at minimum)')]])}
      ${pick('unit', L('بيتباع','Sold by'), [['all', t('all')], ['piece', L('بالقطعة','Piece')], ['loose', L('بالوزن / لتر','Weight / litre')]])}
      ${pick('active', L('الحالة','Status'), [['all', t('all')], ['on', L('شغال','Active')], ['off', L('موقوف','Inactive')]])}
      ${sup ? '' : range('price', L('السعر','Price'))}${range('cost', L('التكلفة','Cost'))}${range('stock', L('الكمية','Quantity'))}${sup ? '' : range('margin', L('الربح %','Margin %'))}</div>
      <div class="fl"><b>${L('المورد','Supplier')}</b><div class="chips">${chip('fsup', 'none', L('بدون مورد','No supplier'), f.sup.includes('none'))}${[...S.suppliers].sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(x => chip('fsup', x.id, x.name, f.sup.includes(x.id))).join('')}</div></div>
      <div class="fl"><b>${L('ناقصها','Missing')}</b><div class="chips">${[['cost', L('التكلفة','Cost')], ['sup', L('المورد','Supplier')], ...(sup ? [] : [['code', L('الباركود','Barcode')], ['photo', L('الصورة','Photo')], ['cat', L('القسم','Category')]])].map(([k, n]) => chip('fmiss', k, n, f.miss.includes(k))).join('')}</div></div>
      <div class="row"><b id="ipHits"></b><span class="grow"></span><button class="btn alt sm" id="ipFclr">${L('امسح الفلتر','Clear filter')}</button><button class="btn sm" id="ipFx">${L('قفل','Close')}</button></div></div>`;
    $$('[data-fr]', box).forEach(i => i.oninput = () => { f[i.dataset.fr][+i.dataset.i] = i.value.trim(); draw(); });
    $$('[data-fs]', box).forEach(i => i.onchange = () => { f[i.dataset.fs] = i.value; draw(); });
    const tog = (arr, v) => { const k = arr.indexOf(v); k < 0 ? arr.push(v) : arr.splice(k, 1); };
    $$('[data-fsup]', box).forEach(b => b.onclick = () => { tog(f.sup, b.dataset.fsup); b.classList.toggle('on'); draw(); });
    $$('[data-fmiss]', box).forEach(b => b.onclick = () => { tog(f.miss, b.dataset.fmiss); b.classList.toggle('on'); draw(); });
    $('#ipFclr').onclick = () => { itemsTab.f = F0(); drawFilter(); draw(); };
    $('#ipFx').onclick = () => { itemsTab.showF = false; drawFilter(); };
  };
  $('#ipFil').onclick = () => { itemsTab.showF = !itemsTab.showF; drawFilter(); draw(); };
  $('#ipQ').oninput = e => { itemsTab.q = e.target.value; draw(); };
  $('#ipC').onchange = e => { itemsTab.cat = e.target.value; draw(); };
  $$('#ipKind [data-k]').forEach(b => b.onclick = () => { if (itemsTab.kind !== b.dataset.k) itemsTab.f = F0(); itemsTab.kind = b.dataset.k; viewProducts(el); });
  $('#ipAdd').onclick = () => editProduct(itemsTab.kind === 'sup' ? { name_ar:'', unit:'piece', price:0, cost:0, pieces_per_carton:null, min_stock:0, track_stock:true, active:true, is_ingredient:true } : null, draw);
  if ($('#ipCats')) $('#ipCats').onclick = editCategories;
  if ($('#ipFam')) $('#ipFam').onclick = () => groupItems(null, draw);
  if ($('#ipImp')) $('#ipImp').onclick = importCSV;
  $('#ipExp').onclick = exportItems;
  drawFilter(); draw();
}

// put several items in one group at once
function groupItems(name, after){
  const pool = S.products.filter(p => !p.is_ingredient).sort(byName), picked = new Set(pool.filter(p => name && p.family === name).map(p => p.id));
  const m = modal(`<h3>${L('جمّع أصناف في مجموعة','Group items together')}</h3>
    <p class="muted">${L('في قايمة الأصناف هيبقوا صف واحد بيتفتح. في الكاشير كل واحد بيفضل لوحده بباركوده وسعره.','In the items list they become one row that opens. On the till each stays on its own with its barcode and price.')}</p>
    <label>${L('اسم المجموعة','Group name')}<input id="gfN" list="gfDl" value="${esc(name || '')}" placeholder="${L('مثلاً: جامي','e.g. Gummy')}"><datalist id="gfDl">${[...new Set(S.products.map(x => x.family).filter(Boolean))].map(f => `<option value="${esc(f)}">`).join('')}</datalist></label>
    <input id="gfQ" placeholder="${t('search')}" style="margin:6px 0">
    <div id="gfList" class="gf-list"></div>
    <div class="muted" id="gfCount"></div>
    <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`, { wide: true });
  const E = s => m.el.querySelector(s);
  const draw = () => { const q = norm(E('#gfQ').value);
    const shown = pool.filter(p => picked.has(p.id) || !q || norm(p.name_ar).includes(q) || norm(p.name_en).includes(q) || norm(p.alt_name).includes(q) || codeLike(p, q)).slice(0, 200);
    E('#gfList').innerHTML = shown.map(p => `<label class="gf-it"><input type="checkbox" data-id="${p.id}" ${picked.has(p.id) ? 'checked' : ''}> ${esc(pName(p))} <span class="muted num">${money(p.price)}${p.family ? ' · ' + esc(p.family) : ''}</span></label>`).join('');
    E('#gfCount').textContent = `${picked.size} ${L('مختار','picked')}`;
    m.el.querySelectorAll('[data-id]').forEach(c => c.onchange = () => { c.checked ? picked.add(c.dataset.id) : picked.delete(c.dataset.id); E('#gfCount').textContent = `${picked.size} ${L('مختار','picked')}`; }); };
  E('#gfQ').oninput = draw;
  E('#gfN').onchange = () => { const n = E('#gfN').value.trim(); pool.filter(p => p.family === n).forEach(p => picked.add(p.id)); draw(); };
  E('[data-x]').onclick = () => m.close();
  E('[data-ok]').onclick = async () => {
    const n = E('#gfN').value.trim(); if (!n) return toast(L('اكتب اسم المجموعة','Enter the group name'), true);
    if (picked.size < 2) return toast(L('اختار صنفين على الأقل','Pick at least two items'), true);
    const ids = [...picked], out = pool.filter(p => p.family === n && !picked.has(p.id)).map(p => p.id);
    let r = await sb.from('products').update({ family: n, updated_at: new Date().toISOString() }).in('id', ids); if (r.error) return toast(r.error.message, true);
    if (out.length){ r = await sb.from('products').update({ family: null }).in('id', out); if (r.error) return toast(r.error.message, true); }
    logAct('item_group', { name: n, n: ids.length }); await refreshData(); itemsTab.open.add(n); m.close(); toast(t('saved')); after && after();
  };
  draw();
}

function editProduct(p, after){
  p = p || { name_ar:'', unit:'piece', price:0, cost:0, pieces_per_carton:null, min_stock:0, track_stock:true, active:true };
  const opts = p.id ? S.options.filter(o => o.product_id === p.id).map(o => ({ ...o, rec: S.recipes.filter(r => r.option_id === o.id).map(r => ({ ...r })) })) : [];
  let rec = p.id ? S.recipes.filter(r => r.product_id === p.id && !r.option_id && !r.once).map(r => ({ ...r })) : [];
  const bags = p.id ? S.recipes.filter(r => r.product_id === p.id && r.once).map(r => ({ ...r })) : [];   // bags chosen by the price of the sale
  // with sizes, each size carries its whole recipe: an old "shared" recipe becomes the normal size
  if (opts.length && rec.length && new Set(opts.map(o => o.group_name)).size === 1){
    opts.unshift({ group_name: opts[0].group_name, name: L('عادي','Normal'), price_delta: 0, color: null, rec }); rec = [];
  }
  const shown0 = p.show_name || (LANG !== 'ar' && p.name_en ? 'en' : 'ar'); // which of the two names shows now
  const m = modal(`<h3>${p.id ? t('edit') : t('add')}</h3>
    <div class="grid2">${[['ar', 'pA', L('الاسم بالعربي','Arabic name'), p.name_ar], ['en', 'pE', L('الاسم بالإنجليزي','English name'), p.name_en]].map(([k, id, n, v]) =>
      `<div><label class="row nm-show"><input type="radio" name="pShow" value="${k}" ${shown0 === k ? 'checked' : ''}>${L('ده الاسم اللي يظهر','Show this name')}</label><label>${n}<input id="${id}" value="${esc(v || '')}"></label></div>`).join('')}
    <label title="${L('أصناف ليها أنواع كتير (جامي موز، جامي كولا…): حطهم في مجموعة واحدة عشان قايمة الأصناف تبقى أقصر. الكاشير بيشوف كل واحد لوحده.','Items with many kinds (gummy banana, gummy cola…): put them in one group so the items list stays short. The till still shows each one.')}">${L('المجموعة (لو ليه أنواع)','Group (if it has kinds)')}<input id="pFam" list="pFamDl" value="${esc(p.family || '')}" placeholder="${L('مثلاً: جامي','e.g. Gummy')}"><datalist id="pFamDl">${[...new Set(S.products.map(x => x.family).filter(Boolean))].map(f => `<option value="${esc(f)}">`).join('')}</datalist></label>
    <label title="${L('الاسم اللي المورد بيسمي بيه الصنف — بيظهر في البحث','The name the supplier uses for it — found by search')}">${L('اسمه عند المورد','Supplier\'s name for it')}<input id="pAlt" value="${esc(p.alt_name || '')}" placeholder="${L('مثلاً: مصاصه مروحيه','e.g. مصاصه مروحيه')}"></label>
    <div class="codes"><label>${t('barcode')}<input id="pB" value="${esc(p.barcode || '')}"></label><div id="pBx"></div><button type="button" class="btn alt sm" id="pBadd">+ ${L('باركود تاني','Another barcode')}</button></div><label>SKU<input id="pS" value="${esc(p.sku || '')}"></label>
    <label>${t('category')}<select id="pC"><option value="">—</option>${S.categories.map(c => `<option value="${c.id}">${esc(catName(c))}</option>`).join('')}</select></label>
    <label>${t('supplier')}<select id="pSu"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
    <label>${t('unit')}<select id="pU">${Object.keys(UNITS).map(u => `<option value="${u}">${esc(unitLbl(u))}${u === 'kg' ? L(' (بالوزن / الميزان)',' (by weight / scale)') : ''}</option>`).join('')}</select></label>
    <label>${t('price')}<input id="pP" type="number" step="any" value="${+p.price}"></label><label id="pTapL"><span>${L('الضغطة على الكاشير بكام','One tap on the till')} <span class="muted">(${L('ج','EGP')})</span></span><input id="pTap" type="number" step="any" min="0" value="${+p.tap_price || ''}" placeholder="${L('فاضية = يسأل على الوزن','empty = asks the weight')}"></label><label><span>${t('cost')} <span class="muted" id="pCoN"></span></span><input id="pCo" type="number" step="any" value="${+p.cost}"></label>
    <label><span id="pPbT"></span><input id="pPb" type="number" step="any" min="0" value="${ppbOf(p) || ''}" placeholder="${L('لو مفيش علب سيبها فاضية','empty if no boxes')}"></label>
    <label><span><span id="pPcT"></span> <span class="muted" id="pPcN"></span></span><input id="pPc" type="number" step="any" min="0" value="${ppcOf(p) ? r3(ppcOf(p) / (ppbOf(p) || 1)) : ''}"></label><label>${t('minStock')}<input id="pMin" type="number" step="any" value="${+p.min_stock || 0}"></label>
    <label><span>${L('الكمية الحالية في المخزون','Stock now')} <span class="muted" id="pStkU"></span></span><input id="pStk" type="number" step="any" value="${Math.round((+p.stock || 0) * 1000) / 1000}"></label></div>
    <div class="card" style="padding:12px" id="pPkBox"><b>${L('الأحجام اللي بتشتريها','The sizes you buy')}</b>
      <p class="muted" style="margin:4px 0">${L('اكتب القطعة الواحدة كام لتر، والعلبة فيها كام قطعة، والسيستم يحسب اللترات.','Type how much one piece holds and how many pieces are in a box. The system works out the litres.')}</p>
      <div id="pPk"></div><button type="button" class="btn alt sm" id="pPkAdd">+ ${L('حجم تاني','Another size')}</button></div>
    <div class="row"><label class="row" title="${L('شيلها لو الصنف ملوش كمية لوحده وبيتعمل من البضاعة (زي الإسبريسو)','Untick if the item has no quantity of its own and is made from supplies (like espresso)')}"><input type="checkbox" id="pT" ${p.track_stock ? 'checked' : ''} style="width:auto;min-height:0">${L('ليه كمية في المخزون','Has its own quantity')}</label>
      <label class="row"><input type="checkbox" id="pCf" ${p.is_cafe ? 'checked' : ''} style="width:auto;min-height:0">${L('مشروب كافيه','Café drink')}</label>
      <label class="row"><input type="checkbox" id="pIng" ${p.is_ingredient ? 'checked' : ''} style="width:auto;min-height:0">${L('بضاعة (مش بتتباع)','Supply (not sold)')}</label>
      <label class="row"><input type="checkbox" id="pAc" ${p.active ? 'checked' : ''} style="width:auto;min-height:0">${L('شغال','Active')}</label>
      <label class="row" title="${L('صنف معمول من كذا صنف مع بعض، زي لب مشكل أو مكسرات مشكل: اللي بيتباع منه بيتاخد من كل صنف بالتساوي','An item made of several items mixed together, like mixed seeds or mixed nuts: what is sold is taken from each one equally')}"><input type="checkbox" id="pMx" ${p.mix?.length ? 'checked' : ''} style="width:auto;min-height:0">${L('مشكل','Mix')}</label></div>
    <div class="card" style="padding:12px" id="pMxBox"><b>${L('الأصناف اللي في المشكل','What is in the mix')}</b>
      <p class="muted" style="margin:4px 0">${L('ضيف الأصناف، واللي بيتباع بيتقسم عليهم بالتساوي وبينقص من مخزون كل واحد.','Add the items. What is sold is split equally between them and taken from the stock of each.')}</p>
      <div id="pMxL"></div><div class="row"><input id="pMxAdd" placeholder="${L('أضف صنف','Add item')}" class="grow"></div><div id="pMxS"></div></div>
    <label>${L('ملاحظة','Note')}<textarea id="pNote" rows="2" placeholder="${L('أي حاجة تحب تفتكرها عن الصنف','Anything you want to remember about this item')}">${esc(p.note || '')}</textarea></label>
    <label>${L('صورة','Photo')}<input type="file" id="pImg" accept="image/*"></label><img id="pImgPrev" src="${esc(p.image_url || '')}" style="max-width:120px;border-radius:8px;${p.image_url ? '' : 'display:none'}">
    <div class="card" style="padding:12px" id="pRecBox"><b>${L('الوصفة','Recipe')}</b> <span class="muted">${L('الكوباية والخامات اللي بتنقص من البضاعة مع كل واحد بيتباع','The cup and supplies used up with each one sold')}</span><div id="pRec"></div>
      <div class="row"><input id="pRecAdd" placeholder="${L('أضف بضاعة','Add supply')}" class="grow"></div>
      <div class="muted" id="pRecCost"></div>
      <p class="muted" style="margin:6px 0 0" id="pQtyHint">${L('لو الصنف ملوش كمية لوحده (زي الإسبريسو: كوباية + بن)، شيل علامة "ليه كمية في المخزون" — البضاعة بس هي اللي بتنقص. لو ليه كمية كمان (زي شاي فتلة: 50 فتلة + كوباية وسكر)، سيب العلامة — هينقص هو والبضاعة مع بعض.','If the item has no quantity of its own (espresso = cup + beans), untick "Has its own quantity" — only the supplies go down. If it has one too (tea bags + cup and sugar), keep it ticked — both go down.')}</p></div>
    <div class="card" style="padding:12px" id="pBagBox"><b>${L('الأكياس حسب السعر','Bags by price')}</b>
      <p class="muted" style="margin:4px 0">${L('كيس واحد بس بينقص مع كل بيعة، مهما كان الوزن. اكتب كل كيس بيتستخدم لحد كام جنيه، وسيب آخر واحد فاضي (أي سعر أكتر).','Each sale uses one bag, whatever the weight. Write up to what price each bag is used, and leave the last one empty (any higher price).')}</p>
      <div id="pBags"></div><div class="row"><input id="pBagAdd" placeholder="${L('أضف كيس','Add bag')}" class="grow"></div></div>
    <div class="card" style="padding:12px" id="pVarBox"><b>${L('الأحجام والأنواع (اختياري)','Sizes & types (optional)')}</b>
      <p class="muted" style="margin:4px 0">${L('لو الصنف ليه أكتر من حجم أو نوع (عادي / دبل، صغير / كبير / شاي عمال): كل واحد ليه اسم وسعر ولون ووصفة كاملة لوحده. الكاشير بيختار واحد بس، واللي بينقص من البضاعة هو وصفة اللي اختاره بس.','If the item comes in more than one size or type (normal / double, small / large): each one has its own name, price, colour and full recipe. The cashier picks one, and only that one\'s recipe comes out of supplies.')}</p>
      <div id="pOpts"></div><button class="btn alt sm" id="pOptAdd">+ ${L('حجم / نوع','Size / type')}</button></div>
    <div class="foot">${p.id ? `<button class="btn danger" id="pDel" style="margin-inline-end:auto">${t('delete')}</button><button class="btn alt" id="pDup" title="${L('صنف جديد بنفس البيانات (من غير باركود) في نفس المجموعة','A new item with the same details (no barcode) in the same group')}">${L('نسخة','Copy')}</button><button class="btn alt" id="pHist">${L('تاريخ السعر والتكلفة','Price & cost history')}</button>` : ''}<button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`, { wide: true });
  const E = s => m.el.querySelector(s);
  E('#pC').value = p.category_id || ''; E('#pSu').value = p.supplier_id || ''; E('#pU').value = p.unit;
  // more barcodes: type or scan one after the other (Enter opens the next box)
  const extra = [...(p.extra_barcodes || [])];
  // a scanner types very fast and ends with Enter: that opens the next box. Enter pressed by hand saves the item
  const scanned = (i, e) => { const gap = e.timeStamp - (i._at || 0); i._at = e.timeStamp; i._run = gap < 60 ? (i._run || 0) + 1 : 0; return i._run >= 5; };
  const drawCodes = foc => {
    E('#pBx').innerHTML = extra.map((c, i) => `<div class="row"><input data-bx="${i}" value="${esc(c)}" class="grow"><button type="button" class="btn alt sm" data-bxd="${i}" title="${t('delete')}">✕</button></div>`).join('');
    $$('[data-bx]', E('#pBx')).forEach(i => { i.oninput = () => extra[+i.dataset.bx] = i.value; i.onkeydown = e => { if (e.key === 'Enter'){ if (i.value.trim() && scanned(i, e)){ e.preventDefault(); addCode(); } } else scanned(i, e); }; });
    $$('[data-bxd]', E('#pBx')).forEach(b => b.onclick = () => { extra.splice(+b.dataset.bxd, 1); drawCodes(); });
    if (foc) E('#pBx').querySelector('.row:last-child input')?.focus();
  };
  const addCode = () => { if (!E('#pB').value.trim()){ E('#pB').focus(); return; } if (!extra.length || extra.at(-1).trim()) extra.push(''); drawCodes(true); };
  E('#pBadd').onclick = addCode; E('#pB').onkeydown = e => { const i = E('#pB'); if (e.key === 'Enter'){ if (i.value.trim() && scanned(i, e)){ e.preventDefault(); addCode(); } } else scanned(i, e); }; drawCodes();
  const swap = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  E('#pImg').onchange = () => { const f = E('#pImg').files[0], im = E('#pImgPrev'); if (f){ im.src = URL.createObjectURL(f); im.style.display = ''; } };
  const defQty = u => u === 'kg' ? 0.01 : u === 'l' ? 0.1 : u === 'g' ? 10 : u === 'ml' ? 100 : 1;
  const recCost = list => list.reduce((a, r) => a + +r.qty * +(prodById(r.ingredient_id)?.cost || 0), 0);
  const recRows = (list, tag) => list.map((r, i) => { const ing = prodById(r.ingredient_id); const loose = ing && (ing.unit === 'kg' || ing.unit === 'l');
    return `<div class="row" style="margin:4px 0"><span class="grow">${esc(pName(ing))}</span>
      <input type="number" step="any" data-${tag}="${i}" value="${+r.qty}" style="width:100px"><span class="muted" style="min-width:70px">${esc(unitLbl(ing?.unit))}${loose && +r.qty ? ` = ${qtyFmt(+r.qty, ing.unit)}` : ''}</span>
      <span class="mv"><button class="btn alt sm" data-${tag}up="${i}" ${i ? '' : 'disabled'} title="${L('لفوق','Up')}">▲</button><button class="btn alt sm" data-${tag}dn="${i}" ${i < list.length - 1 ? '' : 'disabled'} title="${L('لتحت','Down')}">▼</button></span>
      <span class="num" style="min-width:90px;text-align:end">${+ing?.cost ? money(Math.round(+r.qty * +ing.cost * 100) / 100) : `<span class="tag red">${t('noCostWarn')}</span>`}</span><button class="btn alt sm" data-${tag}d="${i}">✕</button></div>`; }).join('');
  const drawOpts = () => {
    const base = +E('#pP').value || 0;
    E('#pOpts').innerHTML = opts.map((o, i) => `<div class="var-card">
      <div class="row"><b class="muted">${i + 1}</b><input data-oi="${i}" data-k="name" value="${esc(o.name)}" placeholder="${L('الاسم (عادي، دبل، كبير...)','Name (Normal, Double, Large...)')}" class="grow">
      <label class="row muted" style="gap:4px">${t('price')}<input data-oi="${i}" data-k="price" type="number" step="any" value="${r2(base + (+o.price_delta || 0))}" style="width:90px"></label>
      <span class="mv"><button class="btn alt sm" data-oup="${i}" ${i ? '' : 'disabled'} title="${L('لفوق','Up')}">▲</button><button class="btn alt sm" data-odn="${i}" ${i < opts.length - 1 ? '' : 'disabled'} title="${L('لتحت','Down')}">▼</button></span>
      <button class="btn alt sm" data-od="${i}" title="${t('delete')}">✕</button></div>
      <div class="row" style="margin-top:6px"><span class="muted">${L('اللون','Colour')}</span><div class="cdots">
        <button class="none ${!o.color ? 'on' : ''}" data-oc="${i}" data-c="" title="${L('بدون لون','No colour')}"></button>
        ${Object.entries(OPT_COLORS).map(([k, c]) => `<button class="${o.color === k ? 'on' : ''}" style="background:${c[2]}" data-oc="${i}" data-c="${k}" title="${esc(L(c[0], c[1]))}"></button>`).join('')}</div></div>
      <div class="rec-sub"><b class="muted">${L('وصفة','Recipe')}: ${esc(o.name || '')}</b>${recRows(o.rec, 'or' + i)}
        <div class="row"><input data-orAdd="${i}" placeholder="${L('أضف كوباية / خامة','Add cup / supply')}" class="grow"></div>
        ${o.rec.length ? `<div class="muted">${L('تكلفة الواحد','Cost each')}: ${money(recCost(o.rec))}</div>` : ''}</div></div>`).join('');
    $$('[data-oi]', E('#pOpts')).forEach(inp => inp.oninput = () => { const o = opts[+inp.dataset.oi];
      if (inp.dataset.k === 'price') o.price_delta = r2((+inp.value || 0) - (+E('#pP').value || 0)); else o[inp.dataset.k] = inp.value; });
    $$('[data-od]', E('#pOpts')).forEach(b => b.onclick = () => { opts.splice(+b.dataset.od, 1);
      if (opts.length === 1){ rec = opts[0].rec; E('#pP').value = r2((+E('#pP').value || 0) + (+opts[0].price_delta || 0)); opts.length = 0; } // one size left = no sizes
      drawRec(); showBoxes(); });
    $$('[data-oc]', E('#pOpts')).forEach(b => b.onclick = () => { opts[+b.dataset.oc].color = b.dataset.c || null; drawOpts(); });
    $$('[data-oup]', E('#pOpts')).forEach(b => b.onclick = () => { swap(opts, +b.dataset.oup, -1); drawOpts(); });
    $$('[data-odn]', E('#pOpts')).forEach(b => b.onclick = () => { swap(opts, +b.dataset.odn, 1); drawOpts(); });
    opts.forEach((o, i) => {
      $$(`[data-or${i}]`, E('#pOpts')).forEach(inp => inp.onchange = () => { o.rec[+inp.getAttribute('data-or' + i)].qty = +inp.value; drawOpts(); });
      $$(`[data-or${i}d]`, E('#pOpts')).forEach(b => b.onclick = () => { o.rec.splice(+b.getAttribute(`data-or${i}d`), 1); drawOpts(); });
      $$(`[data-or${i}up]`, E('#pOpts')).forEach(b => b.onclick = () => { swap(o.rec, +b.getAttribute(`data-or${i}up`), -1); drawOpts(); });
      $$(`[data-or${i}dn]`, E('#pOpts')).forEach(b => b.onclick = () => { swap(o.rec, +b.getAttribute(`data-or${i}dn`), 1); drawOpts(); });
      itemPicker(E(`[data-orAdd="${i}"]`), { filter: x => x.id !== p.id && x.is_ingredient, onPick: ing => { firstRec(); o.rec.push({ ingredient_id: ing.id, qty: defQty(ing.unit) }); drawOpts(); } });
    });
  };
  const drawRec = () => {
    E('#pRec').innerHTML = recRows(rec, 'ri');
    E('#pRecCost').textContent = rec.length ? `${L('تكلفة الواحد','Cost each')}: ${money(recCost(rec))}` : '';
    $$('[data-ri]', E('#pRec')).forEach(i => i.onchange = () => { rec[+i.dataset.ri].qty = +i.value; drawRec(); });
    $$('[data-rid]', E('#pRec')).forEach(b => b.onclick = () => { rec.splice(+b.dataset.rid, 1); drawRec(); });
    $$('[data-riup]', E('#pRec')).forEach(b => b.onclick = () => { swap(rec, +b.dataset.riup, -1); drawRec(); });
    $$('[data-ridn]', E('#pRec')).forEach(b => b.onclick = () => { swap(rec, +b.dataset.ridn, 1); drawRec(); });
    costBox(); drawOpts();
  };
  const lim = b => b.price_to == null ? Infinity : +b.price_to;
  const drawBags = () => {
    bags.sort((a, b) => lim(a) - lim(b));
    E('#pBags').innerHTML = bags.map((b, i) => { const ing = prodById(b.ingredient_id), kg = ing && (ing.unit === 'kg' || ing.unit === 'l');
      const lower = Math.max(0, ...bags.map(lim).filter(x => x < lim(b)));
      return `<div class="row" style="margin:4px 0;align-items:center"><span class="muted" style="min-width:104px">${lower ? `${L('أكتر من','Over')} ${lower} ` : ''}${L('لحد','up to')}</span>
        <input type="number" step="any" min="0" data-bto="${i}" value="${b.price_to ?? ''}" placeholder="${L('أي سعر','any price')}" style="width:100px"><span class="muted">${L('ج','EGP')}</span>
        <b class="grow">${esc(pName(ing))}</b>
        <input type="number" step="any" min="0" data-bq="${i}" value="${kg ? Math.round(+b.qty * 1e5) / 100 : +b.qty}" style="width:80px"><span class="muted" style="min-width:86px">${kg ? L('جرام للكيس','g per bag') : esc(unitLbl(ing?.unit))}</span>
        <button class="btn alt sm" data-bd="${i}">✕</button></div>`; }).join('');
    $$('[data-bto]', E('#pBags')).forEach(x => x.onchange = () => { bags[+x.dataset.bto].price_to = x.value === '' ? null : +x.value; drawBags(); });
    $$('[data-bq]', E('#pBags')).forEach(x => x.onchange = () => { const b = bags[+x.dataset.bq], u = prodById(b.ingredient_id)?.unit; b.qty = u === 'kg' || u === 'l' ? +x.value / 1000 : +x.value; });
    $$('[data-bd]', E('#pBags')).forEach(x => x.onclick = () => { bags.splice(+x.dataset.bd, 1); drawBags(); });
  };
  itemPicker(E('#pBagAdd'), { filter: x => x.id !== p.id && x.is_ingredient, onPick: ing => { bags.push({ ingredient_id: ing.id, qty: ing.unit === 'kg' || ing.unit === 'l' ? 0.001 : 1, price_to: null }); drawBags(); } });
  drawBags();
  // a mix: its items share what is sold equally, and it has no quantity or cost of its own
  const mix = (p.mix || []).filter(id => prodById(id)); let mixT = null;
  const mixOn = () => E('#pMx').checked, uf = c => { const u = E('#pU').value; return u === 'kg' && c.unit === 'g' ? 1000 : u === 'g' && c.unit === 'kg' ? 0.001 : 1; };
  const costEach = c => (S.recipes.some(r => r.product_id === c.id && !r.once && !r.option_id) ? recipeCost(c.id, []) + (c.track_stock ? +c.cost || 0 : 0) : +c.cost || 0) * uf(c);
  const counted = c => c.track_stock || S.recipes.some(r => r.product_id === c.id && !r.once && !r.option_id);
  const mixCost = () => mix.length ? sum(mix, id => costEach(prodById(id))) / mix.length : 0;
  const drawMix = () => { const on = mixOn(), n = mix.length, u = E('#pU').value; E('#pMxBox').style.display = on ? '' : 'none'; if (!on) return;
    const share = n ? (isLoose(u) ? qtyFmt(r3(1 / n), u) : r3(1 / n)) : '';
    E('#pMxL').innerHTML = mix.map((id, i) => { const c = prodById(id), k = costEach(c); return `<div class="row" style="margin:4px 0;align-items:center"><span class="grow"><b>${esc(pName(c))}</b>${counted(c) ? '' : ` <span class="tag red">${L('ملوش مخزون ولا وصفة','no stock or recipe')}</span>`}</span><span class="num" style="min-width:90px;text-align:end">${share}</span><span class="num" style="min-width:90px;text-align:end">${k ? money(r2(k)) : `<span class="tag red">${t('noCostWarn')}</span>`}</span><button type="button" class="btn alt sm" data-mxd="${i}">✕</button></div>`; }).join('');
    E('#pMxS').innerHTML = n ? `<div class="muted" style="margin-top:6px">${L(`${n} أصناف: كل 1 ${unitLbl(u)} بيتباع ياخد ${share} من كل واحد`, `${n} items: each 1 ${unitLbl(u)} sold takes ${share} from each`)}</div><div class="tot"><span>${L('متوسط التكلفة','Average cost')}</span><b class="num">${money(r2(mixCost()))}</b></div>` : '';
    $$('[data-mxd]', E('#pMxL')).forEach(b => b.onclick = () => { mix.splice(+b.dataset.mxd, 1); drawMix(); costBox(); }); };
  itemPicker(E('#pMxAdd'), { filter: x => x.id !== p.id && !x.mix?.length && !mix.includes(x.id) && (isLoose(E('#pU').value) ? isLoose(x.unit) && isLiquid(x.unit) === isLiquid(E('#pU').value) : x.unit === E('#pU').value), onPick: x => { mix.push(x.id); drawMix(); costBox(); } });
  let tTouched = !!p.id; E('#pT').addEventListener('change', () => tTouched = true);
  // liquids: one line for each bottle size. Numbers from before are offered to him, but nothing is written until the size is there
  const old = +p.pieces_per_box || 0, oldC = +p.pieces_per_carton || 0;
  const pk = packsOf(p).length ? packsOf(p).map(k => ({ ...k })) : [{ size: old || '', box: old ? (oldC ? r3(oldC / old) : '') : oldC || '', carton: '' }]; let pkTouched = false;
  const goodPk = () => pk.filter(k => +k.size > 0).map(k => ({ size: +k.size, box: +k.box > 0 ? +k.box : null, carton: +k.carton > 0 ? +k.carton : null }));
  const pkNote = k => { const u = unitLbl(E('#pU').value), b = +k.size > 0 ? packLitres(k, 'box') : 0, c = +k.size > 0 && +k.box > 0 ? packLitres(k, 'carton') : 0;
    return [b ? `${L('العلبة','Box')} = ${b} ${u}` : '', c ? `${L('الكرتونة','Carton')} = ${c} ${u}` : ''].filter(Boolean).join(' · '); };
  const drawPk = foc => {
    const l = E('#pU').value === 'l', u = unitMany(E('#pU').value);
    E('#pPk').innerHTML = pk.map((k, i) => `<div class="pk-row"><label>${L(`القطعة كام ${u}`, `${u} in one piece`)}<span class="row pk-size"><input type="number" step="any" min="0" data-pk="${i}" data-k="size" value="${k.size ?? ''}">${(l ? [1, 1.5] : [1000, 1500]).map(n => `<button type="button" class="btn alt sm" data-pkq="${i}" data-n="${n}">${n}</button>`).join('')}</span></label>
      <label>${L('العلبة فيها كام قطعة','Pieces in a box')}<input type="number" step="any" min="0" data-pk="${i}" data-k="box" value="${k.box ?? ''}"></label>
      <label>${L('الكرتونة فيها كام علبة','Boxes in a carton')}<input type="number" step="any" min="0" data-pk="${i}" data-k="carton" value="${k.carton ?? ''}" placeholder="${L('لو مفيش سيبها فاضية','empty if none')}"></label>
      ${pk.length > 1 ? `<button type="button" class="btn alt sm" data-pkd="${i}" title="${t('delete')}">✕</button>` : '<span></span>'}<div class="muted pk-note" data-pkn="${i}">${pkNote(k)}</div></div>`).join('');
    const note = i => E(`[data-pkn="${i}"]`).textContent = pkNote(pk[i]);
    $$('[data-pk]', E('#pPk')).forEach(x => x.oninput = () => { pkTouched = true; pk[+x.dataset.pk][x.dataset.k] = x.value; note(+x.dataset.pk); });
    $$('[data-pkq]', E('#pPk')).forEach(x => x.onclick = () => { pkTouched = true; const i = +x.dataset.pkq; pk[i].size = +x.dataset.n; E(`[data-pk="${i}"][data-k="size"]`).value = x.dataset.n; note(i); });
    $$('[data-pkd]', E('#pPk')).forEach(x => x.onclick = () => { pkTouched = true; pk.splice(+x.dataset.pkd, 1); drawPk(); });
    if (foc) E('#pPk').querySelector('.pk-row:last-child input')?.focus();
  };
  E('#pPkAdd').onclick = () => { pk.push({ size: '', box: '', carton: '' }); drawPk(true); };
  // piece / box / carton: with boxes the carton is counted in boxes, without them in pieces
  let tot0 = ppcOf(p), pcTouched = false;
  const boxN = () => Math.max(0, +E('#pPb').value || 0);
  const cartonN = () => { const v = +E('#pPc').value; return v > 0 ? r3(v * (boxN() || 1)) : null; };
  const packs = () => { const loose = isLoose(E('#pU').value), u = loose ? unitMany(E('#pU').value) : L('قطعة','Pieces'), b = boxN(), n = cartonN();
    E('#pTapL').style.display = isLoose(E('#pU').value) && !E('#pIng').checked ? '' : 'none';
    const liq = isLiquid(E('#pU').value); E('#pPkBox').style.display = liq && E('#pT').checked ? '' : 'none'; ['#pPb', '#pPc'].forEach(s => E(s).closest('label').style.display = liq ? 'none' : ''); if (liq) drawPk();
    E('#pPbT').textContent = L(`العلبة فيها كام ${u}`, `${u} in a box`);
    E('#pPcT').textContent = b ? L('الكرتونة فيها كام علبة','Boxes in a carton') : L(`الكرتونة فيها كام ${u}`, `${u} in a carton`);
    E('#pPcN').textContent = b && +E('#pPc').value > 0 ? `(= ${n} ${loose ? u : L('قطعة','pieces')})` : ''; };
  E('#pPc').oninput = () => { pcTouched = true; packs(); };
  E('#pPb').oninput = () => { const b = boxN();   // the carton's total stays the same until he types a new number; when it was really the box, the carton is left empty
    if (!pcTouched){ const k = tot0 / (b || 1); E('#pPc').value = !tot0 || (b && (k <= 1 || k % 1)) ? '' : k; } packs(); };
  // no own quantity (e.g. espresso): stock, cartons and minimum don't apply
  const qtyFields = () => { const on = E('#pT').checked;
    ['#pPb', '#pPc', '#pMin', '#pStk'].forEach(sel => { const i = E(sel); i.disabled = !on; i.closest('label').style.opacity = on ? '' : '.45'; });
    E('#pStkU').textContent = `(${unitLbl(E('#pU').value)})`; packs(); };
  E('#pT').addEventListener('change', qtyFields); E('#pU').addEventListener('change', qtyFields); qtyFields();
  const firstRec = () => { if (!tTouched && !rec.length && !opts.some(o => o.rec.length)){ E('#pT').checked = false; if (!isLoose(E('#pU').value)) E('#pCf').checked = true; qtyFields(); } };
  // made only from supplies: the cost comes from the recipe, so the box shows it and can't be typed in
  let typedCost = null;
  const costBox = () => { const pc = E('#pCo'), made = mixOn() || (!E('#pT').checked && !opts.length && rec.length > 0);
    if (made){ if (typedCost == null) typedCost = pc.value; pc.value = Math.round((mixOn() ? mixCost() : recCost(rec)) * 100) / 100; }
    else if (typedCost != null){ pc.value = typedCost; typedCost = null; }
    pc.disabled = made || !!opts.length; pc.closest('label').style.opacity = pc.disabled ? '.45' : '';
    E('#pCoN').textContent = mixOn() ? L('(متوسط المشكل)','(average of the mix)') : made ? L('(من الوصفة)','(from the recipe)') : ''; };
  E('#pT').addEventListener('change', costBox);
  const showBoxes = () => { const ing = E('#pIng').checked; E('#pTapL').style.display = isLoose(E('#pU').value) && !ing ? '' : 'none'; E('#pBagBox').style.display = ing ? 'none' : ''; E('#pVarBox').style.display = ing || mixOn() ? 'none' : ''; E('#pRecBox').style.display = ing || opts.length || mixOn() ? 'none' : '';
    // with sizes, each size has its own price: the main price box is not used
    const pp = E('#pP'); pp.disabled = !!opts.length; pp.closest('label').style.opacity = opts.length ? '.45' : '';
    costBox(); const pc = E('#pCo'); pc.title = opts.length ? L('كل حجم ليه تكلفته من وصفته','Each size has its own cost from its recipe') : '';
    pp.title = opts.length ? L('كل حجم ليه سعره تحت','Each size has its own price below') : ''; };
  const mixBoxes = () => { const on = mixOn(), T = E('#pT');
    if (on && opts.length){ E('#pMx').checked = false; toast(L('الصنف ده ليه أحجام. شيل الأحجام الأول','This item has sizes. Remove them first'), true); return mixBoxes(); }
    if (on){ if (mixT == null) mixT = T.checked; T.checked = false; } else if (mixT != null){ T.checked = mixT; mixT = null; }
    T.disabled = on; T.closest('label').style.opacity = on ? '.45' : ''; qtyFields(); drawMix(); showBoxes(); };
  E('#pMx').onchange = mixBoxes; E('#pU').addEventListener('change', drawMix);
  E('#pIng').onchange = showBoxes; mixBoxes();
  E('#pP').addEventListener('change', () => { if (opts.length){ // keep each size's own price when the main price changes
    const old = +E('#pP').dataset.last || 0, now = +E('#pP').value || 0; opts.forEach(o => o.price_delta = r2((+o.price_delta || 0) - (now - old))); drawOpts(); }
    E('#pP').dataset.last = E('#pP').value; });
  E('#pP').dataset.last = E('#pP').value;
  E('#pOptAdd').onclick = () => {
    if (!opts.length) opts.push({ group_name: L('الحجم','Size'), name: L('عادي','Normal'), price_delta: 0, color: null, rec }); // what was set up so far becomes size 1
    rec = [];
    const last = opts.at(-1);
    opts.push({ group_name: last.group_name, name: '', price_delta: last.price_delta, color: null, rec: last.rec.map(r => ({ ...r })) });
    drawOpts(); showBoxes();
    const inp = [...m.el.querySelectorAll('[data-k="name"]')].at(-1); inp && inp.focus();
  };
  itemPicker(E('#pRecAdd'), { filter: x => x.id !== p.id && x.is_ingredient, onPick: ing => { firstRec(); rec.push({ ingredient_id: ing.id, qty: defQty(ing.unit) }); drawRec(); } });
  drawOpts(); drawRec();
  if (p.id) E('#pDup').onclick = () => {
    const { id, barcode, extra_barcodes, sku, stock, image_url, created_at, updated_at, ...rest } = p;
    m.close(); editProduct({ ...rest, name_ar: p.name_ar + ' ' + L('(نسخة)','(copy)'), barcode: null, sku: null, stock: 0, family: E('#pFam').value.trim() || p.family || null }, after);
  };
  if (p.id) E('#pDel').onclick = async () => {
    const usedIn = [...new Set(S.recipes.filter(r => r.ingredient_id === p.id).map(r => r.product_id))].map(x => pName(prodById(x))).filter(Boolean);
    const inMix = S.products.filter(x => x.mix?.includes(p.id)).map(pName);
    if (inMix.length) return toast(L('الصنف ده داخل في: ','This item is in: ') + inMix.join('، ') + L(' — شيله من المشكل الأول.',' — remove it from the mix first.'), true);
    if (usedIn.length) return toast(L('البضاعة دي داخلة في وصفة: ','This supply is in the recipe of: ') + usedIn.join('، ') + L(' — شيلها من الوصفة الأول.',' — remove it from those recipes first.'), true);
    if (!await confirmBox(L(`مسح "${pName(p)}"؟ مش هيرجع تاني.`, `Delete "${pName(p)}"? This can't be undone.`), t('delete'))) return;
    const { error } = await sb.from('products').delete().eq('id', p.id);
    if (error){ // already sold or bought: keep it for the old receipts and reports, just hide it everywhere
      if (!await confirmBox(L('الصنف ده اتباع أو اتشترى قبل كده، فلازم يفضل عشان الفواتير والتقارير القديمة. أخفيه (يبقى مش شغال ومايظهرش في الكاشير)؟','This item was sold or bought before, so it has to stay for old receipts and reports. Hide it instead (inactive, gone from the till)?'), L('إخفاء','Hide'))) return;
      const r = await sb.from('products').update({ active: false, updated_at: new Date().toISOString() }).eq('id', p.id);
      if (r.error) return toast(r.error.message, true);
    }
    logAct('item_delete', { id: p.id, name: p.name_ar }); await refreshData(); m.close(); toast(t('saved')); after && after();
  };
  if (p.id) E('#pHist').onclick = async () => {
    const [{ data }, { data: buys }, { data: lay }] = await Promise.all([
      sb.from('price_history').select('*').eq('product_id', p.id).order('changed_at', { ascending:false }).limit(30),
      sb.from('purchase_items').select('total_pieces,line_total,removed,purchases!inner(created_at,supplier_id,status)').eq('product_id', p.id).order('id', { ascending: false }).limit(20),
      sb.from('cost_layers').select('qty_left,unit_cost,created_at').eq('product_id', p.id).gt('qty_left', 0).order('id')]);
    const supN = id => (S.suppliers.find(s => s.id === id) || {}).name || '—';
    const buyRows = (buys || []).filter(b => +b.total_pieces > 0 && !b.removed && b.purchases.status !== 'cancelled').sort((a, b) => b.purchases.created_at.localeCompare(a.purchases.created_at));
    modal(`<h3>${L('تاريخ السعر والتكلفة','Price & cost history')}</h3>
      ${(lay || []).length ? `<h4>${L('القطع اللي في المخزون دلوقتي وتكلفتها','Pieces in stock now and what they cost')}</h4>
        <p class="muted">${L('البيع بيسحب من الأقدم الأول، فالربح بيتحسب بتكلفة القطع دي بالترتيب.','Sales take the oldest first, so profit uses these costs in this order.')}</p>
        <table><thead><tr><th>${L('دخلت','Came in')}</th><th>${L('فاضل','Left')}</th><th>${t('cost')}</th></tr></thead><tbody>
        ${lay.map(l => `<tr><td>${timeFmt(l.created_at)}</td><td class="num">${qtyFmt(+l.qty_left, p.unit)}</td><td class="num">${money(+l.unit_cost)}</td></tr>`).join('')}</tbody></table>` : ''}
      <h4>${L('المشتريات','Purchases')}</h4>
      ${buyRows.length ? `<table><thead><tr><th>${L('التاريخ','Date')}</th><th>${L('المورد','Supplier')}</th><th>${L('الكمية','Qty')}</th><th>${L('تكلفة الواحدة','Cost each')}</th></tr></thead><tbody>
        ${buyRows.map(b => `<tr><td>${timeFmt(b.purchases.created_at)}</td><td>${esc(supN(b.purchases.supplier_id))}</td><td class="num">${qtyFmt(+b.total_pieces, p.unit)}</td><td class="num">${money(r2(+b.line_total / +b.total_pieces))}</td></tr>`).join('')}</tbody></table>`
        : `<p class="muted">${L('لسه مفيش مشتريات متسجلة للصنف ده.','No purchases recorded for this item yet.')}</p>`}
      <h4>${L('تغييرات السعر والتكلفة','Price and cost changes')}</h4>
      ${(data || []).length ? `<table><thead><tr><th>${L('التاريخ','Date')}</th><th>${t('price')}</th><th>${t('cost')}</th></tr></thead><tbody>
        ${data.map(h => `<tr><td>${timeFmt(h.changed_at)}</td><td class="num">${+h.old_price === +h.new_price ? +h.new_price : `${+h.old_price} → ${+h.new_price}`}</td><td class="num">${+h.old_cost === +h.new_cost ? +h.new_cost : `${+h.old_cost} → ${+h.new_cost}`}</td></tr>`).join('')}</tbody></table>`
        : `<p class="muted">${L('مفيش تغييرات لسه.','No changes yet.')}</p>`}
      <div class="foot"><button class="btn" data-x>${L('قفل','Close')}</button></div>`, { wide: true }).el.querySelector('[data-x]').onclick = e => e.target.closest('.modal-bg')._close();
  };
  E('[data-x]').onclick = () => m.close();
  // what the sizes, recipe and bags looked like when the window opened: they are written again only if they really changed
  const sig = () => JSON.stringify([opts.map(o => [o.group_name, o.name, +o.price_delta || 0, o.color || null, o.rec.map(r => [r.ingredient_id, +r.qty])]), mixOn() ? ['mix', ...mix] : rec.map(r => [r.ingredient_id, +r.qty]), bags.map(b => [b.ingredient_id, +b.qty, b.price_to == null ? null : +b.price_to])]);
  let sig0 = p.id ? sig() : null, savedId = p.id || null; const stk0 = E('#pStk').value;
  let saving = false;
  const showNow = () => m.el.querySelector('[name=pShow]:checked')?.value || shown0;
  // Enter anywhere in the window saves, except in the note (new line) and while picking a supply from the list
  const onEnter = e => {
    if (!m.el.isConnected) return document.removeEventListener('keydown', onEnter);
    if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target; if ([...document.querySelectorAll('.modal-bg')].pop() !== m.el.parentNode || (a !== document.body && !m.el.contains(a)) || a.closest('button, textarea, a')) return;
    e.preventDefault(); if (a !== document.body) a.blur(); E('[data-ok]').click();
  };
  document.addEventListener('keydown', onEnter);
  E('[data-ok]').onclick = async e => {   // one save at a time: a second click while it is saving does nothing
    if (saving) return; saving = true; const b = e.currentTarget, txt = b.textContent; b.disabled = true; b.textContent = L('بيحفظ…','Saving…');
    try { await saveItem(); } catch (err) { toast(L('ما اتحفظش: ','Not saved: ') + (err.message || err), true); }
    finally { saving = false; b.disabled = false; b.textContent = txt; }
  };
  const saveItem = async () => {
    const codes = [...new Set([E('#pB').value, ...extra].map(c => c.trim()).filter(Boolean))];
    const row = { name_ar: E('#pA').value.trim(), name_en: E('#pE').value.trim() || null, alt_name: E('#pAlt').value.trim() || null, note: E('#pNote').value.trim() || null, family: E('#pFam').value.trim() || null, barcode: codes[0] || null, extra_barcodes: codes.slice(1), sku: E('#pS').value.trim() || null,
      category_id: E('#pC').value || null, supplier_id: E('#pSu').value || null, unit: E('#pU').value, price: +E('#pP').value || 0, tap_price: isLoose(E('#pU').value) && +E('#pTap').value > 0 ? r2(+E('#pTap').value) : null, cost: +E('#pCo').value || 0,
      pieces_per_carton: cartonN(), pieces_per_box: boxN() || null, show_name: showNow(), min_stock: +E('#pMin').value || 0, track_stock: E('#pT').checked, is_cafe: E('#pCf').checked, is_ingredient: E('#pIng').checked, active: E('#pAc').checked, updated_at: new Date().toISOString() };
    if (!row.name_ar) return toast(L('اكتب الاسم','Enter a name'), true);
    row.mix = mixOn() ? [...mix] : null;
    if (row.mix && row.mix.length < 2) return toast(L('ضيف صنفين على الأقل في المشكل','Add at least two items to the mix'), true);
    if (row.mix) Object.assign(row, { track_stock: false, cost: Math.round(mixCost() * 10000) / 10000 });
    if (row.show_name === 'en' && !row.name_en) return toast(L('اكتب الاسم الإنجليزي، أو اختار إن العربي هو اللي يظهر','Enter the English name, or choose to show the Arabic one'), true);
    const clash = codes.filter(c => !codesOf(p).includes(c)).map(c => [c, S.products.find(x => x.id !== savedId && hasCode(x, c))]).find(x => x[1]);
    if (clash) return toast(L(`الباركود ${clash[0]} متسجل على "${pName(clash[1])}"`, `Barcode ${clash[0]} is already on "${pName(clash[1])}"`), true);
    if (isLiquid(row.unit)){ const g = goodPk();
      if (pkTouched && pk.some(k => !(+k.size > 0) && (+k.box > 0 || +k.carton > 0))) return toast(L(`اكتب القطعة الواحدة كام ${unitLbl(row.unit)}`, `Type how many ${unitMany(row.unit)} one piece holds`), true);
      if (new Set(g.map(k => k.size)).size < g.length) return toast(L('في حجم مكتوب مرتين','The same size is there twice'), true);
      row.packs = g.length ? g : null; Object.assign(row, g.length ? packTotals(g[0]) : { pieces_per_box: p.pieces_per_box ?? null, pieces_per_carton: p.pieces_per_carton ?? null });
    } else row.packs = null;
    const file = E('#pImg').files[0];
    let id = savedId;
    opts.forEach(o => o.group_name = o.group_name || L('الحجم','Size'));
    const goodO = opts.filter(o => o.name.trim());
    if (opts.length && goodO.length < opts.length) return toast(L('اكتب اسم كل حجم','Give every size a name'), true);
    const anyRec = rec.length || goodO.some(o => o.rec.length);
    if (anyRec && !row.track_stock && !row.mix){ // made only from supplies: cost = shared recipe + the first choice of each group (the default one)
      const firsts = [...new Set(goodO.map(o => o.group_name))].map(g => goodO.find(o => o.group_name === g));
      row.cost = Math.round((recCost(rec) + firsts.reduce((a, o) => a + recCost(o.rec), 0)) * 10000) / 10000;
    }
    // an item with its own quantity keeps the cost typed above; its supplies and bags are added by the database on each sale
    // only what was changed here is written, so an edit never puts an old value back over a newer one
    const same = (a, b) => (a ?? null) === (b ?? null) || (typeof a === 'number' && b != null && a === +b) || (Array.isArray(a) && JSON.stringify(a) === JSON.stringify(b || []));
    const patch = id && p.id ? Object.fromEntries(Object.entries(row).filter(([k, v]) => k !== 'updated_at' && !same(v, p[k]))) : row;
    if (id && Object.keys(patch).length) patch.updated_at = row.updated_at;
    const res = !id ? await sb.from('products').insert(row).select().single() : Object.keys(patch).length ? await sb.from('products').update(patch).eq('id', id).select().single() : await sb.from('products').select('*').eq('id', id).single();
    if (res.error) throw res.error;
    if (!res.data) throw new Error(L('الصنف مش موجود','Item not found'));
    id = savedId = res.data.id;
    // a typed stock figure is saved as a stock count, so the stock history shows who changed it and by how much
    const stk = E('#pStk').value === '' ? null : +E('#pStk').value, was = +(res.data.stock || 0);
    if (row.track_stock && stk != null && (!p.id || E('#pStk').value !== stk0) && Math.abs(stk - was) > 1e-9){   // only if the number was changed here: what sold meanwhile stays sold
      const mv = await sb.from('stock_moves').insert({ product_id: id, qty_change: Math.round((stk - was) * 1000) / 1000, reason: 'count', note: L('تعديل من شاشة الصنف','Set on the item screen'), unit_cost: row.cost });
      if (mv.error) toast(mv.error.message, true);
    }
    if (file){
      toast(L('بيرفع الصورة…','Uploading photo…'));
      const { blob, ext } = await shrinkImage(file);
      const path = `${id}-${Date.now()}.${ext}`;
      const up = await sb.storage.from('product-images').upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
      if (up.error) toast(L('الصورة ما اترفعتش: ','Photo not uploaded: ') + up.error.message, true);
      else { const u = await sb.from('products').update({ image_url: sb.storage.from('product-images').getPublicUrl(path).data.publicUrl }).eq('id', id);
        if (u.error) toast(L('الصورة ما اتحفظتش: ','Photo not saved: ') + u.error.message, true); }
    }
    if (sig() !== sig0){
    sig0 = null;
    for (const tb of ['recipes', 'product_options']){ const r = await sb.from(tb).delete().eq('product_id', id); if (r.error) throw r.error; }
    const optRows = goodO.map((o, i) => ({ id: uuid(), product_id: id, group_name: o.group_name, name: o.name, price_delta: +o.price_delta || 0, color: o.color || null, sort: i }));
    if (optRows.length){ const r = await sb.from('product_options').insert(optRows); if (r.error) throw r.error; }
    const recRowsOut = bags.filter(b => +b.qty > 0).map((b, k) => ({ product_id: id, ingredient_id: b.ingredient_id, qty: +b.qty, option_id: null, sort: 100 + k, once: true, price_to: b.price_to })).concat((row.mix ? [] : rec).map((r, k) => ({ product_id: id, ingredient_id: r.ingredient_id, qty: +r.qty, option_id: null, sort: k, once: false, price_to: null })))
      .concat(goodO.flatMap((o, i) => o.rec.map((r, k) => ({ product_id: id, ingredient_id: r.ingredient_id, qty: +r.qty, option_id: optRows[i].id, sort: k, once: false, price_to: null }))));
    if (recRowsOut.length){ const r = await sb.from('recipes').insert(recRowsOut); if (r.error) throw r.error; }
    sig0 = sig(); }
    // the database writes the recipe of every mix again: this one, and any that has this item in it
    if (row.mix || p.mix?.length || S.products.some(x => x.mix?.includes(id))){ const r = await sb.rpc('rebuild_mixes'); if (r.error) throw r.error; }
    logAct(p.id ? 'item_edit' : 'item_add', { name: row.name_ar, price: row.price, cost: row.cost });
    dropOldReloads(); await refreshData().catch(() => {}); m.close(); toast(t('saved')); after && after();
  };
}

function editCategories(){
  const m = modal(`<h3>${L('الأقسام','Categories')}</h3><div id="ctList"></div><div class="row"><input id="ctNew" placeholder="${L('قسم جديد','New category')}" class="grow"><button class="btn" id="ctAdd">${t('add')}</button></div>
    <p class="muted">${L('شيل علامة "على الكاشير" عشان تخفي القسم من عند الكاشير. أصنافه بتفضل في "الكل"، وبالباركود، ولما يكتب الاسم.','Untick "On the till" to hide a category from the cashier. Its items still show in All, by barcode and by typing the name.')}</p>`, { wide: true });
  const draw = () => {
    m.el.querySelector('#ctList').innerHTML = S.categories.map(c => `<div class="row" style="margin:4px 0"><input data-c="${c.id}" data-k="name_ar" value="${esc(c.name_ar)}" class="grow">
      <input data-c="${c.id}" data-k="name_en" value="${esc(c.name_en || '')}" placeholder="English" class="grow"><input data-c="${c.id}" data-k="sort" type="number" value="${c.sort}" style="width:70px">
      <label class="row" style="gap:5px;margin:0" title="${L('لو شلت العلامة: القسم مش هيظهر على الكاشير، بس أصنافه تفضل في "الكل" وبالباركود وبالاسم','Unticked: the tab is hidden on the till, but its items stay in All, by barcode and by name')}"><input type="checkbox" data-ctill="${c.id}" ${c.on_till !== false ? 'checked' : ''} style="width:auto;min-height:0">${L('على الكاشير','On the till')}</label>
      <span class="muted" style="min-width:60px">${S.products.filter(p => p.category_id === c.id).length} ${L('صنف','items')}</span>
      <button class="btn alt sm" data-cdel="${c.id}" title="${t('delete')}">✕</button></div>`).join('');
    $$('[data-cdel]', m.el).forEach(b => b.onclick = async () => {
      const c = S.categories.find(x => x.id === b.dataset.cdel), n = S.products.filter(p => p.category_id === c.id).length;
      if (!await confirmBox(L(`مسح قسم "${c.name_ar}"؟`, `Delete the category "${c.name_ar}"?`) + (n ? L(` الـ ${n} صنف اللي فيه هيفضلوا بس من غير قسم.`, ` Its ${n} items stay, just with no category.`) : ''), t('delete'))) return;
      const { error } = await sb.from('categories').delete().eq('id', c.id); if (error) return toast(error.message, true);
      logAct('category_delete', { name: c.name_ar }); await refreshData(); draw();
    });
    $$('[data-ctill]', m.el).forEach(x => x.onchange = async () => { const c = S.categories.find(y => y.id === x.dataset.ctill); const { error } = await sb.from('categories').update({ on_till: x.checked }).eq('id', c.id); if (error){ x.checked = !x.checked; return toast(error.message, true); }
      logAct('category_till', { name: c.name_ar, shown: x.checked }); toast(t('saved')); await refreshData(); });
    $$('[data-c]', m.el).forEach(i => i.onchange = async () => { await sb.from('categories').update({ [i.dataset.k]: i.dataset.k === 'sort' ? +i.value : i.value }).eq('id', i.dataset.c); await refreshData(); });
  };
  m.el.querySelector('#ctAdd').onclick = async () => { const n = m.el.querySelector('#ctNew').value.trim(); if (!n) return; await sb.from('categories').insert({ name_ar: n, sort: S.categories.length }); await refreshData(); m.el.querySelector('#ctNew').value = ''; draw(); };
  draw();
}

/* Full backup: every table in the database in one compressed file. Restored with restore-backup.py (see the POS build notes). */
const BACKUP_TABLES = { settings:'key', categories:'id', suppliers:'id', products:'id', product_options:'id', recipes:'id', price_history:'id', staff:'id', customers:'id', offers:'id', shifts:'id', workers:'id',
  sales:'id', sale_items:'id', stock_moves:'id', cost_layers:'id', purchases:'id', purchase_items:'id', supplier_payments:'id', supplier_returns:'id', supplier_return_items:'id', cash_entries:'id', activity_log:'id',
  attendance:'id', worker_pay:'id', events:'id', monthly_costs:'id', owner_draws:'id', owners:'id', owner_items:'id', worker_items:'id', money_days:'day', money_moves:'id', nexchar_daily:'day', nexchar_item_sales:'day,name' };
async function buildBackup(){
  const tables = {};
  for (const [tb, key] of Object.entries(BACKUP_TABLES)) tables[tb] = await fetchAll(tb, '*', q => key.split(',').reduce((a, k) => a.order(k), q));
  return { app: 'elmahmsangy-pos', version: APP_VERSION, made_at: new Date().toISOString(), counts: Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length])), tables };
}
async function fullBackup(auto){
  if (fullBackup.busy) return; fullBackup.busy = true;
  try {
    const b = await buildBackup();
    const gz = await new Response(new Blob([JSON.stringify(b)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
    const a = document.createElement('a'); a.href = URL.createObjectURL(gz); a.download = `elmahmsangy-backup-${localDate()}.json.gz`; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    store.set('lastBackup', new Date().toISOString());
    toast(L(`النسخة الاحتياطية نزلت (${b.counts.sales} فاتورة)`, `Backup downloaded (${b.counts.sales} sales)`));
  } catch (e) { if (!auto) toast(L('النسخة الاحتياطية ما نزلتش: ','Backup failed: ') + e.message, true); }
  finally { fullBackup.busy = false; }
}
// once a day, by itself, the first time the owner opens the manager on a computer
function autoBackup(){
  if (MODE !== 'manager' || !isOwner() || !P.autoBackup || !navigator.onLine || matchMedia('(pointer: coarse)').matches) return;
  const last = store.get('lastBackup', null); if (last && localDate(new Date(last)) === localDate()) return;
  setTimeout(() => S.user && fullBackup(true), 6000);
}

/* Backup: every item, supply, size, recipe, category and supplier in one Excel file. The Items sheet can be imported back. */
async function exportItems(){
  const X = await loadXLSX().catch(err => toast(err.message, true)); if (!X) return;
  await refreshData().catch(() => {});
  const cat = id => catName(S.categories.find(c => c.id === id)) || '', sup = id => S.suppliers.find(s => s.id === id)?.name || '';
  const nm = id => prodById(id)?.name_ar || '', optName = id => S.options.find(o => o.id === id)?.name || '';
  const items = [...S.products].sort((a, b) => (!!a.is_ingredient - !!b.is_ingredient) || byName(a, b)).map(p => ({
    name_ar: p.name_ar, name_en: p.name_en || '', barcode: p.barcode || '', extra_barcodes: (p.extra_barcodes || []).join(' '), sku: p.sku || '', category: cat(p.category_id), supplier: sup(p.supplier_id),
    price: +p.price, cost: +p.cost, stock: +p.stock, unit: p.unit, sizes: packsOf(p).map(k => [k.size, k.box, k.carton].filter(Boolean).join('x')).join(' , '), pieces_per_box: +p.pieces_per_box || '', pieces_per_carton: +p.pieces_per_carton || '', min_stock: +p.min_stock || 0,
    track_stock: p.track_stock ? 'yes' : 'no', is_cafe: p.is_cafe ? 'yes' : 'no', is_supply: p.is_ingredient ? 'yes' : 'no', active: p.active ? 'yes' : 'no',
    family: p.family || '', alt_name: p.alt_name || '', note: p.note || '', image_url: p.image_url || '' }));
  const strip = (o, drop) => Object.fromEntries(Object.entries(o).filter(([k]) => !drop.includes(k)));
  const sizes = S.options.map(o => ({ item: nm(o.product_id), ...strip(o, ['id', 'product_id']) }));
  const recipes = S.recipes.map(r => ({ item: nm(r.product_id), size: optName(r.option_id), uses: nm(r.ingredient_id), qty: +r.qty, unit: prodById(r.ingredient_id)?.unit || '', once_per_sale: r.once ? 'yes' : '', up_to_price: r.price_to ?? '' }));
  const cats = S.categories.map(c => strip(c, ['id'])), sups = S.suppliers.map(s => strip(s, ['id']));
  const wb = X.utils.book_new();
  const add = (rows, name) => { const ws = X.utils.json_to_sheet(rows.length ? rows : [{}]);
    ws['!cols'] = Object.keys(rows[0] || {}).map(k => ({ wch: Math.min(40, Math.max(k.length, ...rows.slice(0, 300).map(r => String(r[k] ?? '').length)) + 2) }));
    X.utils.book_append_sheet(wb, ws, name); };
  add(items, 'Items'); add(sizes, 'Sizes'); add(recipes, 'Recipes'); add(cats, 'Categories'); add(sups, 'Suppliers');
  X.writeFile(wb, `elmahmsangy-items-${localDate()}.xlsx`);
  logAct('export_items', { items: items.length }); toast(`${L('اتنزّل','Downloaded')}: ${items.length} ${L('صنف','items')}`);
}

/* CSV import: works with a Nexchar item export or any sheet with name / barcode / price / cost / category columns. */
function importCSV(){
  const m = modal(`<h3>${L('استيراد أصناف من CSV','Import items from CSV')}</h3>
    <p class="muted">${L('أعمدة مقبولة: name / name_ar, name_en, barcode, sku, category, price, cost, stock, unit, pieces_per_carton, image_url. الأصناف الموجودة بنفس الباركود أو الاسم بتتحدث.','Columns: name / name_ar, name_en, barcode, sku, category, price, cost, stock, unit, pieces_per_carton, image_url. Items with the same barcode or name are updated.')}</p>
    <input type="file" id="imF" accept=".csv,text/csv,.xlsx,.xls"><div id="imOut" class="muted"></div>
    <div class="foot"><button class="btn alt" data-x>${t('close')}</button><button class="btn" data-ok disabled>${L('استيراد','Import')}</button></div>`, { wide: true });
  let rows = [];
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('#imF').onchange = async e => {
    const f = e.target.files[0]; let data;
    if (/\.xlsx?$/i.test(f.name)){
      const X = await loadXLSX().catch(err => toast(err.message, true)); if (!X) return;
      const wb = X.read(await f.arrayBuffer()); const ws = wb.Sheets[wb.SheetNames.find(n => /items|أصناف/i.test(n)) || wb.SheetNames[0]];
      data = X.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }).map(r => r.map(v => String(v ?? '')));
    } else data = parseCSV(await f.text());
    const head = data[0].map(h => h.trim().toLowerCase());
    const col = (...names) => head.findIndex(h => names.includes(h));
    const ix = { name: col('name_ar','name','item name','item','الاسم'), en: col('name_en','english'), bc: col('barcode','الباركود'), sku: col('sku'), cat: col('category','القسم'),
      price: col('price','retail price','السعر'), cost: col('cost','cost price','التكلفة'), stock: col('stock','quantity','qty'), unit: col('unit','sold by'), ppc: col('pieces_per_carton','carton'), ppb: col('pieces_per_box'), img: col('image_url','image'),
      sup: col('supplier','المورد'), min: col('min_stock','low stock'), track: col('track_stock'), cafe: col('is_cafe'),
      fam: col('family','group'), alt: col('alt_name','supplier name'), note: col('note'), ing: col('is_supply','is_ingredient'), act: col('active') };
    const yes = v => v === '1' || /true|yes|نعم/i.test(v || '');
    rows = data.slice(1).map(r => ({ name_ar: r[ix.name]?.trim(), name_en: ix.en >= 0 ? r[ix.en] : null, barcode: ix.bc >= 0 ? r[ix.bc]?.trim() || null : null, sku: ix.sku >= 0 ? r[ix.sku] : null,
      cat: ix.cat >= 0 ? r[ix.cat]?.trim() : '', price: ix.price >= 0 ? parseFloat(r[ix.price]) || 0 : 0, cost: ix.cost >= 0 ? parseFloat(r[ix.cost]) || 0 : 0,
      stock: ix.stock >= 0 ? parseFloat(r[ix.stock]) : null, unit: ix.unit >= 0 && /kg|weight|وزن|كيلو/i.test(r[ix.unit]) ? 'kg' : 'piece',
      ppc: ix.ppc >= 0 ? parseFloat(r[ix.ppc]) || null : null, ppb: ix.ppb >= 0 ? parseFloat(r[ix.ppb]) || null : null, img: ix.img >= 0 ? r[ix.img] || null : null,
      sup: ix.sup >= 0 ? r[ix.sup]?.trim() : '', min: ix.min >= 0 ? parseFloat(r[ix.min]) || 0 : null,
      track: ix.track >= 0 ? yes(r[ix.track]) : null, cafe: ix.cafe >= 0 ? yes(r[ix.cafe]) : null,
      fam: ix.fam >= 0 ? r[ix.fam]?.trim() || null : undefined, alt: ix.alt >= 0 ? r[ix.alt]?.trim() || null : undefined, note: ix.note >= 0 ? r[ix.note]?.trim() || null : undefined,
      ing: ix.ing >= 0 ? yes(r[ix.ing]) : null, act: ix.act >= 0 && r[ix.act] !== '' ? yes(r[ix.act]) : null,
      unitRaw: ix.unit >= 0 ? String(r[ix.unit] || '').trim() : '' })).filter(r => r.name_ar);
    rows.forEach(r => { if (['piece','kg','g','l','ml','pack'].includes(r.unitRaw)) r.unit = r.unitRaw; });
    m.el.querySelector('#imOut').textContent = `${rows.length} ${L('صنف جاهز','items ready')}${ix.name < 0 ? ' — ' + L('مفيش عمود اسم!','no name column!') : ''}`;
    m.el.querySelector('[data-ok]').disabled = !rows.length;
  };
  m.el.querySelector('[data-ok]').onclick = async () => {
    const out = m.el.querySelector('#imOut'); let n = 0;
    const cats = {}; for (const c of S.categories) cats[c.name_ar] = c.id;
    for (const name of [...new Set(rows.map(r => r.cat).filter(Boolean))]) if (!cats[name]){ const { data } = await sb.from('categories').insert({ name_ar: name, sort: Object.keys(cats).length }).select().single(); if (data) cats[name] = data.id; }
    const sups = {}; for (const s of S.suppliers) sups[s.name] = s.id;
    for (const name of [...new Set(rows.map(r => r.sup).filter(Boolean))]) if (!sups[name]){ const { data } = await sb.from('suppliers').insert({ name }).select().single(); if (data) sups[name] = data.id; }
    for (const r of rows){
      const ex = S.products.find(p => (r.barcode && hasCode(p, r.barcode)) || p.name_ar === r.name_ar);
      const row = { name_ar: r.name_ar, name_en: r.name_en || null, barcode: r.barcode, sku: r.sku || null, category_id: cats[r.cat] || null, price: r.price, cost: r.cost, unit: r.unit };
      if (r.ppc) row.pieces_per_carton = r.ppc; if (r.ppb) row.pieces_per_box = r.ppb; if (r.img) row.image_url = r.img;
      if (r.sup && sups[r.sup]) row.supplier_id = sups[r.sup]; if (r.min != null) row.min_stock = r.min;
      if (r.track != null) row.track_stock = r.track; if (r.cafe != null) row.is_cafe = r.cafe;
      if (r.fam !== undefined) row.family = r.fam; if (r.alt !== undefined) row.alt_name = r.alt; if (r.note !== undefined) row.note = r.note;
      if (r.ing != null) row.is_ingredient = r.ing; if (r.act != null) row.active = r.act;
      const res = ex ? await sb.from('products').update(row).eq('id', ex.id).select().single() : await sb.from('products').insert(row).select().single();
      if (res.error){ console.warn(res.error, r); continue; }
      if (r.stock != null && !isNaN(r.stock)){ const cur = ex ? +ex.stock : 0; if (r.stock !== cur) await sb.from('stock_moves').insert({ product_id: res.data.id, qty_change: r.stock - cur, reason: 'import' }); }
      n++; if (n % 20 === 0) out.textContent = `${n} / ${rows.length}`;
    }
    logAct('import', { items: n }); await refreshData(); out.textContent = `${t('saved')}: ${n}`; toast(`${t('saved')}: ${n}`);
  };
}

/* ---------- Offers ---------- */
function viewOffers(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  const kindName = { percent: L('خصم %','% off'), amount: L('خصم جنيهات','Pounds off'), bundle: L('كومبو بسعر','Bundle price'), buy_get: L('اشتري واخد','Buy X get Y') };
  const days = L('حد,اتنين,تلات,أربع,خميس,جمعة,سبت','Sun,Mon,Tue,Wed,Thu,Fri,Sat').split(',');
  const targetText = o => o.target_type === 'all' ? t('all') : o.target_type === 'category' ? (o.target_ids || []).map(id => catName(S.categories.find(c => c.id === id))).join('، ')
    : (o.target_ids || []).map(id => pName(prodById(id))).slice(0, 4).join('، ') + ((o.target_ids || []).length > 4 ? '…' : '');
  el.innerHTML = `<div class="row" style="margin-bottom:12px"><button class="btn" id="ofAdd">+ ${L('عرض جديد','New offer')}</button></div>
    <table><thead><tr><th>${t('name')}</th><th>${L('النوع','Type')}</th><th>${L('على','On')}</th><th>${L('المدة','When')}</th><th>${L('الحالة','Status')}</th></tr></thead><tbody>
    ${S.offers.map(o => `<tr class="click" data-o="${o.id}"><td>${esc(o.name)}</td><td>${kindName[o.kind]} ${o.kind === 'percent' ? +o.value + '%' : o.kind === 'buy_get' ? `${o.buy_qty}+${o.get_qty}` : money(o.value)}</td>
      <td style="font-size:13px">${o.kind === 'bundle' ? (o.bundle || []).map(b => `${pName(prodById(b.product_id))}×${b.qty}`).join(' + ') : esc(targetText(o))}</td>
      <td style="font-size:13px">${o.starts_at ? localDate(new Date(o.starts_at)) : ''}${o.ends_at ? ' → ' + localDate(new Date(o.ends_at)) : ''} ${(o.weekdays || []).length ? '· ' + o.weekdays.map(d => days[d]).join(',') : ''}</td>
      <td>${offerIsLive(o) ? `<span class="tag green">${L('شغال دلوقتي','Live now')}</span>` : o.active ? `<span class="tag">${L('مجدول','Scheduled')}</span>` : `<span class="tag red">${L('موقوف','Off')}</span>`}</td></tr>`).join('')}</tbody></table>`;
  $('#ofAdd').onclick = () => editOffer(null);
  $$('[data-o]').forEach(r => r.onclick = () => editOffer(S.offers.find(o => o.id === r.dataset.o)));

  function editOffer(o){
    o = o ? JSON.parse(JSON.stringify(o)) : { name:'', kind:'percent', value:20, target_type:'category', target_ids:[], weekdays:[], active:true, bundle:[] };
    const dt = v => { if (!v) return ''; const d = new Date(v); return `${localDate(d)}T${d.toTimeString().slice(0, 5)}`; };   // local time, as the box expects
    const m = modal(`<h3>${o.id ? t('edit') : L('عرض جديد','New offer')}</h3>
      <label>${t('name')}<input id="oN" value="${esc(o.name)}" placeholder="${L('مثلاً: خميس المشروبات الساقعة','e.g. Thursday cold drinks')}"></label>
      <div class="grid2"><label>${L('النوع','Type')}<select id="oK">${Object.entries(kindName).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
      <label id="oVL">${L('القيمة','Value')}<input id="oV" type="number" step="any" value="${+o.value || 0}"></label>
      <label id="oBL">${L('اشتري','Buy')}<input id="oB" type="number" value="${o.buy_qty || 2}"></label><label id="oGL">${L('واخد مجاناً','Get free')}<input id="oG" type="number" value="${o.get_qty || 1}"></label></div>
      <div id="oTgt"><label>${L('على','Applies to')}<select id="oT"><option value="all">${L('كل الأصناف','All items')}</option><option value="category">${L('أقسام','Categories')}</option><option value="product">${L('أصناف معينة','Chosen items')}</option></select></label>
        <div id="oTL" class="opt-group" style="margin-top:6px;max-height:180px;overflow:auto"></div>
        <input id="oTA" placeholder="${L('أضف صنف','Add item')}" style="margin-top:6px"></div>
      <div id="oBun"><b>${L('محتوى الكومبو','Bundle contents')}</b><div id="oBunL"></div><input id="oBunA" placeholder="${L('أضف صنف للكومبو','Add item to bundle')}"></div>
      <div class="grid2"><label>${L('يبدأ','Starts')}<input id="oS" type="datetime-local" value="${dt(o.starts_at)}"><small class="muted" data-t12="oS"></small></label><label>${L('ينتهي','Ends')}<input id="oE" type="datetime-local" value="${dt(o.ends_at)}"><small class="muted" data-t12="oE"></small></label></div>
      <div><div class="muted">${L('أيام محددة (فاضي = كل يوم)','Only on these days (none = every day)')}</div><div class="opt-group" id="oD">${days.map((d, i) => `<button data-d="${i}">${d}</button>`).join('')}</div></div>
      <label class="row"><input type="checkbox" id="oA" ${o.active ? 'checked' : ''} style="width:auto;min-height:0">${L('مفعّل','Active')}</label>
      <div class="foot">${o.id ? `<button class="btn danger" id="oDel">${t('del')}</button>` : ''}<button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`, { wide: true });
    const E = s => m.el.querySelector(s);
    E('#oK').value = o.kind; E('#oT').value = o.target_type;
    ['oS', 'oE'].forEach(k => { const i = E('#' + k), show = () => E(`[data-t12=${k}]`).textContent = i.value ? timeFmt(i.value) : ''; i.addEventListener('input', show); show(); });   // the box itself follows the computer's clock style
    const paint = () => {
      const k = E('#oK').value; o.kind = k; o.target_type = E('#oT').value;
      E('#oVL').style.display = k === 'buy_get' ? 'none' : ''; E('#oVL').firstChild.textContent = k === 'percent' ? '%' : k === 'bundle' ? L('سعر الكومبو','Bundle price') : L('جنيه خصم للقطعة','Pounds off each');
      E('#oBL').style.display = E('#oGL').style.display = k === 'buy_get' ? '' : 'none';
      E('#oTgt').style.display = k === 'bundle' ? 'none' : ''; E('#oBun').style.display = k === 'bundle' ? '' : 'none';
      E('#oTA').style.display = o.target_type === 'product' ? '' : 'none';
      if (o.target_type === 'category') E('#oTL').innerHTML = S.categories.map(c => `<button data-tc="${c.id}" class="${o.target_ids.includes(c.id) ? 'on' : ''}">${esc(catName(c))}</button>`).join('');
      else if (o.target_type === 'product') E('#oTL').innerHTML = o.target_ids.map(id => `<button data-tp="${id}" class="on">${esc(pName(prodById(id)))} ✕</button>`).join('');
      else E('#oTL').innerHTML = '';
      $$('[data-tc]', m.el).forEach(b => b.onclick = () => { const i = o.target_ids.indexOf(b.dataset.tc); i < 0 ? o.target_ids.push(b.dataset.tc) : o.target_ids.splice(i, 1); paint(); });
      $$('[data-tp]', m.el).forEach(b => b.onclick = () => { o.target_ids = o.target_ids.filter(x => x !== b.dataset.tp); paint(); });
      E('#oBunL').innerHTML = (o.bundle || []).map((b, i) => `<div class="row" style="margin:4px 0"><span class="grow">${esc(pName(prodById(b.product_id)))}</span><input type="number" data-bq="${i}" value="${b.qty}" style="width:80px"><button class="btn alt sm" data-bd="${i}">✕</button></div>`).join('')
        + ((o.bundle || []).length ? `<div class="muted">${L('السعر العادي','Normal price')}: ${money(o.bundle.reduce((a, b) => a + (+prodById(b.product_id)?.price || 0) * b.qty, 0))}</div>` : '');
      $$('[data-bq]', m.el).forEach(i => i.onchange = () => { o.bundle[+i.dataset.bq].qty = +i.value || 1; paint(); });
      $$('[data-bd]', m.el).forEach(b => b.onclick = () => { o.bundle.splice(+b.dataset.bd, 1); paint(); });
      $$('[data-d]', m.el).forEach(b => b.classList.toggle('on', (o.weekdays || []).includes(+b.dataset.d)));
    };
    E('#oK').onchange = paint; E('#oT').onchange = () => { o.target_ids = []; paint(); };
    itemPicker(E('#oTA'), { filter: x => !x.is_ingredient, onPick: p => { if (!o.target_ids.includes(p.id)) o.target_ids.push(p.id); paint(); } });
    itemPicker(E('#oBunA'), { filter: x => !x.is_ingredient, onPick: p => { const ex = (o.bundle ||= []).find(b => b.product_id === p.id); if (ex) ex.qty++; else o.bundle.push({ product_id: p.id, qty: 1 }); paint(); } });
    $$('[data-d]', m.el).forEach(b => b.onclick = () => { const d = +b.dataset.d; o.weekdays ||= []; const i = o.weekdays.indexOf(d); i < 0 ? o.weekdays.push(d) : o.weekdays.splice(i, 1); paint(); });
    E('[data-x]').onclick = () => m.close();
    if (o.id) E('#oDel').onclick = async () => { if (!(await confirmBox(L('حذف العرض؟','Delete this offer?'), t('del')))) return; await sb.from('offers').delete().eq('id', o.id); logAct('offer_delete', { name: o.name }); await refreshData(); m.close(); viewOffers(el); };
    E('[data-ok]').onclick = async () => {
      const row = { name: E('#oN').value.trim(), kind: o.kind, value: +E('#oV').value || 0, target_type: o.target_type, target_ids: o.target_ids,
        buy_qty: o.kind === 'buy_get' ? +E('#oB').value : null, get_qty: o.kind === 'buy_get' ? +E('#oG').value : null, bundle: o.kind === 'bundle' ? o.bundle : null,
        starts_at: E('#oS').value ? new Date(E('#oS').value).toISOString() : null, ends_at: E('#oE').value ? new Date(E('#oE').value).toISOString() : null,
        weekdays: o.weekdays || [], active: E('#oA').checked };
      if (!row.name) return toast(L('اكتب اسم العرض','Name the offer'), true);
      const res = o.id ? await sb.from('offers').update(row).eq('id', o.id) : await sb.from('offers').insert(row);
      if (res.error) return toast(res.error.message, true);
      logAct(o.id ? 'offer_edit' : 'offer_add', { name: row.name, kind: row.kind, value: row.value }); await refreshData(); m.close(); viewOffers(el);
    };
    paint();
  }
}

/* ---------- Customers ---------- */
async function viewCustomers(el){
  el.className = 'view'; el.innerHTML = '…';
  const loy = S.settings.loyalty || {};
  const { data, error } = await sb.from('customers').select('*').order('points', { ascending:false }).limit(500);
  if (error) { el.textContent = t('offline'); return; }
  el.innerHTML = `<p class="muted">${L(`كل ${loy.egp_per_point} جنيه = نقطة. النقطة = ${loy.point_value_egp} جنيه. أقل استخدام ${loy.min_points_to_use} نقطة.`, `1 point per ${loy.egp_per_point} EGP. 1 point = ${loy.point_value_egp} EGP. Use from ${loy.min_points_to_use} points.`)}</p>
    <table><thead><tr><th>${t('name')}</th><th>${t('phone')}</th><th>${t('points')}</th><th>${L('من','Since')}</th></tr></thead><tbody>
    ${data.map(c => `<tr><td>${esc(c.name || '')}</td><td class="num">${esc(c.phone)}</td><td class="num">${+c.points}</td><td>${localDate(new Date(c.created_at))}</td></tr>`).join('')}</tbody></table>`;
}

/* ---------- Staff & activity log ---------- */
async function viewStaff(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  el.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn" id="stfAdd">+ ${L('موظف جديد','New staff')}</button>
    <span class="muted">${L('الموظف بيدخل برقمه وكلمة سر أرقام. إنت بتدخل بالإيميل.','Staff sign in with their number and a numeric password. You sign in with your email.')}</span></div>
    <table><thead><tr><th>${t('name')}</th><th>${L('رقم الدخول','Login')}</th><th>${L('الصلاحية','Role')}</th><th></th></tr></thead><tbody>
    ${S.staff.map(s => `<tr><td>${esc(s.name)} ${s.active ? '' : `<span class="tag red">${L('موقوف','disabled')}</span>`}</td><td class="num" dir="ltr">${esc(s.login || '')}</td>
      <td>${s.role === 'owner' ? L('مالك (كل حاجة)','Owner (everything)') : L('كاشير (بيع، مرتجع، استبدال، وردية)','Cashier (sell, return, exchange, shift)')}</td>
      <td><button class="btn alt sm" data-e="${s.id}">${t('edit')}</button></td></tr>`).join('')}</tbody></table>
    <h3 style="margin-top:22px">${L('سجل العمليات','Activity log')}</h3><div class="row" style="margin-bottom:8px"><select id="lgF" style="width:auto"><option value="">${t('all')}</option>
    ${['login','logout','return','exchange','shift_open','shift_close','expense','income','waste','purchase','purchase_cancel','item_edit','offer_add','offer_edit','stock_count','staff_add','staff_edit'].map(a => `<option>${a}</option>`).join('')}</select></div><div id="logBox">…</div>`;
  const edit = s => {
    const isMe = s && s.id === S.user.id, emailLogin = s && s.login && s.login.includes('@');
    const m = modal(`<h3>${s ? t('edit') : L('موظف جديد','New staff')}</h3>
      <label>${t('name')}<input id="sfN" value="${esc(s?.name || '')}"></label>
      ${s ? `<div class="muted">${L('رقم الدخول','Login')}: <b dir="ltr">${esc(s.login || '')}</b></div>` : `<label>${L('رقم الدخول (أرقام بس)','Login number (digits only)')}<input id="sfL" inputmode="numeric" dir="ltr"></label>`}
      ${emailLogin ? '' : `<label>${s ? L('كلمة سر جديدة','New password') + ` <span class="muted">${L('(سيبها فاضية لو مش هتغيرها)','(leave empty to keep)')}</span>` : t('password')}<input id="sfP" inputmode="numeric" dir="ltr"></label>`}
      ${isMe ? '' : `<label>${L('الصلاحية','Role')}<select id="sfR"><option value="cashier">${L('كاشير','Cashier')}</option><option value="owner">${L('مالك','Owner')}</option></select></label>
      <label class="chk"><input type="checkbox" id="sfA" ${!s || s.active ? 'checked' : ''}>${L('شغال (يقدر يدخل)','Active (can sign in)')}</label>`}
      <div id="sfMsg" class="muted"></div>
      <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`);
    const E = q => m.el.querySelector(q);
    if (E('#sfR')) E('#sfR').value = s?.role || 'cashier';
    E('[data-x]').onclick = () => m.close();
    E('[data-ok]').onclick = async () => {
      const name = E('#sfN').value.trim(), pass = E('#sfP') ? E('#sfP').value.trim() : '', role = E('#sfR') ? E('#sfR').value : s.role;
      const fail = msg => { E('#sfMsg').textContent = msg; E('#sfMsg').className = 'down'; };
      if (!name) return fail(L('اكتب الاسم','Enter a name'));
      if (pass && pass.length < 4) return fail(L('كلمة السر 4 أرقام على الأقل','Password needs at least 4 characters'));
      if (!s){
        const login = E('#sfL').value.trim();
        if (!/^\d{2,12}$/.test(login)) return fail(L('رقم الدخول لازم يكون من 2 لـ 12 رقم','Login must be 2 to 12 digits'));
        if (!pass) return fail(L('اكتب كلمة السر','Enter a password'));
        const { error } = await sb.rpc('create_staff_login', { p_name: name, p_login: login, p_password: pass, p_role: role });
        if (error) return fail(error.message);
        logAct('staff_add', { name, login, role });
      } else {
        const up = await sb.from('staff').update({ name, role }).eq('id', s.id); if (up.error) return fail(up.error.message);
        if (pass){ const r = await sb.rpc('set_staff_password', { p_staff: s.id, p_password: pass }); if (r.error) return fail(r.error.message); }
        if (E('#sfA') && E('#sfA').checked !== s.active){ const r = await sb.rpc('set_staff_active', { p_staff: s.id, p_active: E('#sfA').checked }); if (r.error) return fail(r.error.message); }
        logAct('staff_edit', { name, role, password_changed: !!pass });
      }
      await refreshData(); m.close(); toast(t('saved')); viewStaff(el);
    };
  };
  $('#stfAdd').onclick = () => edit(null);
  $$('[data-e]').forEach(b => b.onclick = () => edit(S.staff.find(s => s.id === b.dataset.e)));
  const loadLog = async () => {
    let q = sb.from('activity_log').select('*').order('created_at', { ascending:false }).limit(300);
    if ($('#lgF').value) q = q.eq('action', $('#lgF').value);
    const { data, error } = await q; if (error) return $('#logBox').textContent = t('offline');
    $('#logBox').innerHTML = `<table><thead><tr><th>${L('الوقت','When')}</th><th>${L('مين','Who')}</th><th>${L('الجهاز','Till')}</th><th>${L('العملية','Action')}</th><th>${L('تفاصيل','Details')}</th></tr></thead><tbody>
      ${data.map(a => `<tr><td>${timeFmt(a.created_at)}</td><td>${esc(S.staff.find(s => s.id === a.staff_id)?.name || '')}</td><td>${esc(a.device || '')}</td><td>${esc(a.action)}</td>
        <td style="font-size:13px">${esc(a.details ? Object.entries(a.details).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('، ') : v}`).join(' · ') : '')}</td></tr>`).join('')}</tbody></table>`;
  };
  $('#lgF').onchange = loadLog; loadLog();
}

/* ---------- Settings ---------- */
const SET_ICON = {
  look: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  pc: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  sound: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  sell: '<path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 7H6"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  device: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M9 20v-6h6v6"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
};
const setIcon = k => `<svg viewBox="0 0 24 24">${SET_ICON[k]}</svg>`;
const setRow = (label, hint, control) => `<div class="set-row"><div><div class="lbl">${label}</div>${hint ? `<div class="hint">${hint}</div>` : ''}</div><div>${control}</div></div>`;
const segP = (key, opts) => `<div class="seg3">${opts.map(([v, n]) => `<button data-pk="${key}" data-pv="${v}" class="${String(P[key]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
const swP = key => `<label class="switch"><input type="checkbox" data-sw="${key}" ${P[key] ? 'checked' : ''}><span></span></label>`;
const APP_VERSION = '84';

function viewSettings(el){
  el.className = 'view';
  const till = MODE === 'till', st = S.settings.store || {}, loy = S.settings.loyalty || {};
  const pending = outbox.length, last = store.get('lastSync', null);
  const cards = [];
  cards.push(`<div class="card"><h3>${setIcon('look')}${L('الشكل','Appearance')}</h3>
    ${setRow(L('الوضع','Theme'), '', segP('theme', [['light', L('فاتح','Light')], ['dark', L('غامق','Dark')], ['system', L('تلقائي','Auto')]]))}
    ${setRow(L('اللغة','Language'), '', `<div class="seg3"><button data-lang="ar" class="${LANG==='ar'?'on':''}">عربي</button><button data-lang="en" class="${LANG==='en'?'on':''}">English</button></div>`)}
    ${till ? setRow(L('حجم الأصناف','Item tile size'), '', segP('tile', [['s', L('صغير','Small')], ['m', L('وسط','Medium')], ['l', L('كبير','Large')]]))
      + setRow(L('صور الأصناف','Item photos'), L('اقفلها لو الجهاز بطيء','Turn off on a slow device'), swP('photos'))
      + setRow(L('علامة "قليل" على الأصناف','"Low" badge on items'), L('شغّلها بعد الجرد','Turn on after a stock count'), swP('lowBadge'))
      + setRow(L('ترتيب الأصناف','Sort items'), '', segP('sortItems', [['default', L('زي ما هي','As set')], ['name', L('بالاسم','Name')], ['priceUp', L('الأرخص','Cheapest')], ['priceDown', L('الأغلى','Priciest')]])) : ''}
  </div>`);
  cards.push(`<div class="card"><h3>${setIcon('clock')}${L('التاريخ والوقت','Date & time')}</h3>
    ${till ? '' : setRow(L('ساعة فوق','Clock on top'), '', swP('clock'))}
    ${setRow(L('شكل التاريخ','Date style'), fmtDate(new Date()), segP('dateStyle', [['long', L('طويل','Long')], ['short', L('أرقام','Numbers')]]))}
  </div>`);
  if (till){
    cards.push(`<div class="card"><h3>${setIcon('print')}${L('الطابعة','Printer')}</h3>
      ${setRow(L('طباعة الإيصال','Print receipts'), '', segP('print', [['off', L('لا','Off')], ['ask', L('أختار كل مرة','Ask')], ['auto', L('كل بيعة','Every sale')]]))}
      ${setRow(L('عرض الورق','Paper width'), '', segP('paper', [[58, '58 mm'], [80, '80 mm']]))}
      ${setRow(L('عدد النسخ','Copies'), '', segP('copies', [[1, '1'], [2, '2'], [3, '3']]))}
      ${setRow(L('اللوجو واسم المحل فوق','Logo & store name on top'), L('اللوجو والتليفون بيتغيّروا من برنامج المدير','Logo and phone are set in the Manager app'), swP('printLogoName'))}
      ${setRow(L('لغة الإيصال','Receipt language'), '', segP('receiptLang', [['ar', 'عربي'], ['en', 'English']]))}
      ${setRow(L('تجربة','Test'), L('يطبع إيصال تجربة','Prints a sample receipt'), `<button class="btn alt sm" id="testPrint">${L('طباعة تجربة','Test print')}</button>`)}
      ${window.posNative ? `
      ${setRow(L('طابعة الإيصالات','Receipt printer'), L('بيطبع عليها على طول من غير نافذة الطباعة','Prints straight to it, no print window'), `<select id="natPrinter" style="max-width:230px"><option value="">${L('الطابعة الافتراضية','Windows default printer')}</option></select>`)}
      ` : ''}
      ${window.posNative ? '' : `<div class="help">${L('عشان يطبع على طول من غير نافذة الطباعة: اعمل الطابعة الافتراضية في ويندوز، وبعدين كليك يمين على أيقونة POS Till على سطح المكتب ← خصائص، وزوّد في آخر خانة "الهدف" مسافة وبعدها',
        'To print straight away without the print window: make the receipt printer the default printer in Windows, then right-click the POS Till desktop icon → Properties, and add a space and this at the end of "Target":')} <code>--kiosk-printing</code>
        ${L('وبعدين افتح البرنامج من الأيقونة دي. اسم المحل وعنوانه وآخر الإيصال بيتغيروا من الإدارة.','Then open the app from that icon. The store name, address and footer are set in the Manager web.')}</div>`}
    </div>`);
    if (window.posNative) cards.push(`<div class="card"><h3>${setIcon('pc')}${L('برنامج الكمبيوتر','Desktop app')}</h3>
      ${setRow(L('يفتح لوحده مع الويندوز','Open when Windows starts'), '', `<label class="switch"><input type="checkbox" id="natAuto"><span></span></label>`)}
      <div class="help">${L('F11 ملء الشاشة · F5 تحديث · Ctrl + / Ctrl - تكبير وتصغير. البرنامج بيتحدّث لوحده من النت، ولو النت فصل بيكمل بيع ويبعت أول ما يرجع.',
        'F11 full screen · F5 reload · Ctrl + / Ctrl − zoom. The app updates itself from the internet; with no internet it keeps selling and sends everything when it is back.')}</div>
      <div class="muted" id="natVer" style="font-size:12px;margin-top:6px"></div></div>`);
    cards.push(`<div class="card"><h3>${setIcon('sell')}${L('البيع','Selling')}</h3>
      ${setRow(L('طريقة الدفع الافتراضية','Default payment'), '', segP('payDefault', [['cash', t('cash')], ['instapay', t('instapay')]]))}
      ${setRow(L('أزرار الفلوس السريعة','Quick cash buttons'), L('أرقام بينها فاصلة','Numbers with commas'), `<input id="quickIn" value="${esc(P.quick.join(','))}" dir="ltr" style="width:150px">`)}
      ${setRow(L('يرجع للبحث بعد البيع','Back to search after a sale'), '', swP('focusAfterSale'))}
      ${setRow(L('تأكيد قبل مسح السلة','Confirm before clearing the cart'), '', swP('confirmClear'))}
      ${setRow(L('باركود الميزان (لب، سوداني…)','Scale barcode (لب، سوداني…)'), L('الرقم اللي في ملصق الميزان: الوزن ولا السعر؟','What the scale label holds: weight or price?'), segP('scaleMode', [['weight', L('الوزن','Weight')], ['price', L('السعر','Price')]]))}
      ${setRow(L('لازم يكتب المبلغ المدفوع (كاش)','Amount paid required (cash)'), L('عشان الباقي يتحسب دايماً','So change is always worked out'), swP('requirePaid'))}
    </div>`);
    cards.push(`<div class="card"><h3>${setIcon('sound')}${L('الأصوات','Sounds')}</h3>
      ${setRow(L('صوت عند الضغط على صنف','Sound when tapping an item'), '', swP('tapSound') + ` <button class="btn alt sm" data-try="tap">▶</button>`)}
      ${setRow(L('صوت عند مسح الباركود','Beep on scan'), '', swP('beep') + ` <button class="btn alt sm" data-try="beep">▶</button>`)}
      ${setRow(L('صوت عند حفظ البيع','Sound when a sale is saved'), '', swP('saleSound') + ` <button class="btn alt sm" data-try="sale">▶</button>`)}
    </div>`);
  } else if (isOwner()){
    cards.push(`<div class="card"><h3>${setIcon('store')}${L('أزرار سريعة في الكاشير','Quick buttons on the till')}</h3>
      <p class="muted">${L('أكتر الأصناف اللي بتتباع — بتظهر فوق في نص شاشة الكاشير. لحد 8.','Your most-sold items — they show at the top middle of the till. Up to 8.')}</p>
      <div id="qkList"></div><input id="qkAdd" placeholder="${L('أضف صنف…','Add an item…')}" style="margin-top:6px"></div>`);
    cards.push(`<div class="card rc-set"><h3>${setIcon('store')}${L('المحل والإيصال','Store & receipt')}</h3>
      <div class="rc-set-grid"><div>
      <label>${L('اللوجو','Logo')}</label>
      <div class="row" style="align-items:center;gap:10px;margin-bottom:8px">
        <div class="logo-box" id="seLogoBox">${st.logo ? `<img src="${st.logo}" alt="">` : `<span class="muted">${L('مفيش لوجو','No logo')}</span>`}</div>
        <label class="btn alt sm" style="margin:0">${L('اختار صورة','Choose image')}<input id="seLogo" type="file" accept="image/*" hidden></label>
        <button class="btn alt sm" id="seLogoX" ${st.logo ? '' : 'hidden'}>${L('شيل','Remove')}</button>
      </div>
      <div class="help" style="margin-top:-4px">${L('بيتحوّل لأبيض وأسود عشان يطلع واضح على الطابعة. أحسن حاجة لوجو على خلفية بيضا.','It is turned black-and-white so it prints clearly. A logo on a white background works best.')}</div>
      <label>${L('اسم المحل','Store name')}<input id="seName" value="${esc(st.name_ar || '')}"></label>
      ${setRow(L('اكتب الاسم تحت اللوجو','Print the name under the logo'), '', `<label class="switch"><input type="checkbox" id="seShowName" ${st.show_name !== false ? 'checked' : ''}><span></span></label>`)}
      <label>${L('التليفون','Phone')}<input id="sePhone" dir="ltr" value="${esc(st.phone || '')}" placeholder="010xxxxxxxx - 02xxxxxxx"></label>
      <label>${L('العنوان','Address')}<textarea id="seAddr" rows="2">${esc(st.address || '')}</textarea></label>
      <label>${L('سطور زيادة تحت الاسم (اختياري)','Extra lines under the name (optional)')}<textarea id="seHead" rows="2" placeholder="${L('مثلاً: توصيل للمنازل','e.g. Home delivery')}">${esc(st.receipt_header || '')}</textarea></label>
      <label>${L('آخر الإيصال','Receipt footer')}<textarea id="seFoot" rows="2" placeholder="${L('شكراً لزيارتكم','Thank you for visiting')}">${esc(st.receipt_footer || '')}</textarea></label>
      <label>${L('الفلوس الثابتة في الدرج (مش بتتحسب)','Fixed drawer float (not counted)')}<input id="seFloat" type="number" value="${cashFloat()}"></label>
      <button class="btn" id="seSave">${t('save')}</button>
      </div><div><div class="muted" style="margin-bottom:6px">${L('شكل الإيصال','Receipt preview')}</div><div class="rc-preview"><div class="rcpt paper80" id="seRcpt"></div></div></div></div></div>`);
    const lb = store.get('lastBackup', null);
    cards.push(`<div class="card"><h3>${setIcon('device')}${L('نسخة احتياطية كاملة','Full backup')}</h3>
      <p class="muted">${L('كل حاجة في السيستم في ملف واحد: المبيعات والأصناف والمخزون والعمال والإنستاباي. بينزل في Downloads. خلّي نسخة على Google Drive كمان.','Everything in the system in one file: sales, items, stock, workers and InstaPay. It goes to Downloads. Keep a copy on Google Drive too.')}</p>
      ${setRow(L('نزّل دلوقتي','Download now'), lb ? L('آخر نسخة ','Last one ') + timeFmt(lb) : L('لسه مفيش نسخة من الجهاز ده','None from this computer yet'), `<button class="btn alt sm" id="seBackup">⬇ ${L('تنزيل','Download')}</button>`)}
      ${setRow(L('كل يوم لوحدها','Every day by itself'), L('أول ما تفتح الإدارة على الكمبيوتر','The first time you open the manager on a computer'), swP('autoBackup'))}</div>`);
    cards.push(`<div class="card"><h3>${setIcon('star')}${L('نقاط العملاء','Loyalty points')}</h3>
      ${setRow(L('جنيه لكل نقطة','EGP per point'), '', `<input id="seE" type="number" value="${loy.egp_per_point ?? 10}" style="width:100px">`)}
      ${setRow(L('قيمة النقطة (جنيه)','Point value (EGP)'), '', `<input id="seV" type="number" step="any" value="${loy.point_value_egp ?? 0.5}" style="width:100px">`)}
      ${setRow(L('أقل نقاط للاستخدام','Min points to use'), '', `<input id="seM" type="number" value="${loy.min_points_to_use ?? 20}" style="width:100px">`)}
      <button class="btn" id="seLoy">${t('save')}</button>
      ${setRow(L('ملف مبيعات يوم','A day\'s sales file'), 'CSV', `<button class="btn alt sm" id="seExp">${L('تنزيل','Download')}</button>`)}</div>`);
  }
  cards.push(`<div class="card"><h3>${setIcon('device')}${L('الجهاز ده','This device')}</h3>
    ${till ? setRow(t('device'), '', `<input id="seDev" value="${esc(S.device)}" style="width:160px">`) : ''}
    ${setRow(L('المزامنة','Sync'), `${pending ? `${pending} ${t('pending')}` : L('كله متبعت','Everything sent')}${last ? ' · ' + L('آخر مزامنة ','last ') + timeFmt(last) : ''}`, `<button class="btn alt sm" id="seSync">${L('زامن دلوقتي','Sync now')}</button>`)}
    ${setRow(L('الحساب','Account'), esc(S.user?.name || ''), `<button class="btn danger sm" id="seOut">${t('logout')}</button>`)}
    <div class="hint">${till ? L('برنامج الكاشير','Till app') : L('الإدارة','Manager web')} · v${APP_VERSION}</div></div>`);
  el.innerHTML = `<div class="settings">${cards.join('')}</div>`;

  // events
  $$('[data-pk]', el).forEach(b => b.onclick = () => { const k = b.dataset.pk, v = b.dataset.pv; P[k] = typeof PREFS_DEF[k] === 'number' ? +v : typeof PREFS_DEF[k] === 'boolean' ? v === 'true' : v; savePrefs(); viewSettings(el); });
  $$('[data-try]', el).forEach(b => b.onclick = () => { const k = b.dataset.try; const save = { ...P }; P.tapSound = P.saleSound = P.beep = true; k === 'beep' ? beep(true) : sound(k); Object.assign(P, save); });
  const again = () => { const y = el.scrollTop; renderShell('settings'); $('#view').scrollTop = y; };   // the top bar changes too
  $$('[data-sw]', el).forEach(i => i.onchange = () => { P[i.dataset.sw] = i.checked; savePrefs(); if (i.dataset.sw === 'clock') again(); });
  $$('[data-lang]', el).forEach(b => b.onclick = () => { setLang(b.dataset.lang); again(); });
  $('#seSync').onclick = async () => { await syncNow($('#syncBtn')); viewSettings(el); };
  $('#seOut').onclick = signOutNow;
  if (till){
    $('#seDev').onchange = e => { S.device = e.target.value.trim(); store.set('device', S.device); };
    $('#quickIn').onchange = e => { const v = e.target.value.split(/[,\s،]+/).map(Number).filter(n => n > 0).slice(0, 6); if (v.length){ P.quick = v; savePrefs(); } e.target.value = P.quick.join(','); };
    if (window.posNative){
      posNative.info().then(inf => {
        const sel = $('#natPrinter'), au = $('#natAuto'); if (au) au.checked = !!inf.autoStart;
        if ($('#natVer')) $('#natVer').textContent = `POS Till ${inf.version}`;
        posNative.printers().then(list => { if (!sel) return; sel.insertAdjacentHTML('beforeend', list.map(p => `<option value="${esc(p.name)}">${esc(p.name)}${p.isDefault ? ' ★' : ''}</option>`).join('')); sel.value = inf.printer || ''; });
      });
      $('#natPrinter').onchange = e => { posNative.setPrinter(e.target.value); toast(t('saved')); };
      $('#natAuto').onchange = async e => { e.target.checked = await posNative.setAutoStart(e.target.checked); toast(t('saved')); };
    }
    $('#testPrint').onclick = () => printReceipt({ id: 'TEST0000', kind: 'sale', created_at: new Date().toISOString(), payment: 'cash', subtotal: 45, discount: 5, total: 40, paid: 50, change_due: 10,
      staff_name: S.user?.name, items: [{ name: L('صنف تجربة','Sample item'), qty: 2, unit_price: 15, line_total: 30 }, { name: L('صنف تاني','Another item'), qty: 1, unit_price: 15, line_total: 15 }] });
  } else if (isOwner()){
    let logo = st.logo || null;
    const form = () => ({ ...st, logo, name_ar: $('#seName').value.trim(), show_name: $('#seShowName').checked, phone: $('#sePhone').value.trim(), address: $('#seAddr').value.trim(),
      receipt_header: $('#seHead').value.trim(), receipt_footer: $('#seFoot').value.trim(), cash_float: +$('#seFloat').value || 0 });
    const sample = { id: 'A1B2C3D4', kind: 'sale', created_at: new Date().toISOString(), payment: 'cash', subtotal: 65, discount: 5, total: 60, paid: 100, change_due: 40, staff_name: S.user?.name,
      items: [{ name: 'بيبسي كانز', qty: 2, unit_price: 20, line_total: 40 }, { name: 'لب سوري', qty: 0.25, unit_price: 100, line_total: 25 }] };
    const preview = () => { const box = $('#seRcpt'); if (!box) return; box.dir = P.receiptLang === 'en' ? 'ltr' : 'rtl'; const keep = P.paper; P.paper = 80; box.innerHTML = receiptHtml(sample, form()); P.paper = keep; };
    ['#seName', '#sePhone', '#seAddr', '#seHead', '#seFoot'].forEach(id => $(id).addEventListener('input', preview));
    $('#seShowName').onchange = preview;
    $('#seLogo').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { logo = await logoFromFile(f); } catch { return toast(L('مش قادر أقرا الصورة دي','Could not read that image'), true); }
      $('#seLogoBox').innerHTML = `<img src="${logo}" alt="">`; $('#seLogoX').hidden = false; preview();
      toast(L('اللوجو جاهز — اضغط حفظ','Logo ready — press Save'));
    };
    $('#seLogoX').onclick = () => { logo = null; $('#seLogoBox').innerHTML = `<span class="muted">${L('مفيش لوجو','No logo')}</span>`; $('#seLogoX').hidden = true; preview(); };
    preview();
    // quick buttons on the till (settings key "quick": product ids, in order)
    let quick = (S.settings.quick || []).filter(id => prodById(id));
    const saveQuick = async () => { const r = await sb.from('settings').upsert({ key:'quick', value: quick }); if (r.error) return toast(r.error.message, true); await refreshData(); drawQuick(); toast(t('saved')); };
    const drawQuick = () => {
      $('#qkList').innerHTML = quick.length ? quick.map((id, i) => `<div class="row" style="margin:4px 0;align-items:center"><b class="muted">${i + 1}</b><span class="grow">${esc(pName(prodById(id)))}</span>
        <span class="mv"><button class="btn alt sm" data-qu="${i}" ${i ? '' : 'disabled'}>▲</button><button class="btn alt sm" data-qd="${i}" ${i < quick.length - 1 ? '' : 'disabled'}>▼</button></span><button class="btn alt sm" data-qx="${i}">✕</button></div>`).join('')
        : `<p class="muted">${L('لسه مفيش. ضيف من تحت.','None yet. Add one below.')}</p>`;
      $('#qkAdd').disabled = quick.length >= 8; $('#qkAdd').placeholder = quick.length >= 8 ? L('وصلت 8 — شيل واحد الأول','8 already — remove one first') : L('أضف صنف…','Add an item…');
      $$('[data-qx]').forEach(b => b.onclick = () => { quick.splice(+b.dataset.qx, 1); saveQuick(); });
      $$('[data-qu]').forEach(b => b.onclick = () => { const i = +b.dataset.qu; [quick[i - 1], quick[i]] = [quick[i], quick[i - 1]]; saveQuick(); });
      $$('[data-qd]').forEach(b => b.onclick = () => { const i = +b.dataset.qd; [quick[i + 1], quick[i]] = [quick[i], quick[i + 1]]; saveQuick(); });
    };
    itemPicker($('#qkAdd'), { filter: p => p.active && !p.is_ingredient && !quick.includes(p.id), onPick: p => { if (quick.length >= 8) return; quick.push(p.id); saveQuick(); } });
    drawQuick();
    $('#seBackup').onclick = async e => { e.currentTarget.disabled = true; await fullBackup(); viewSettings(el); };
    $('#seSave').onclick = async () => {
      const r = await sb.from('settings').upsert({ key:'store', value: form() });
      if (r.error) return toast(r.error.message, true); await refreshData(); logAct('settings', { store: 'receipt' }); toast(t('saved'));
    };
    $('#seLoy').onclick = async () => {
      const r = await sb.from('settings').upsert({ key:'loyalty', value:{ egp_per_point: +$('#seE').value, point_value_egp: +$('#seV').value, min_points_to_use: +$('#seM').value } });
      if (r.error) return toast(r.error.message, true); await refreshData(); toast(t('saved'));
    };
    $('#seExp').onclick = async () => { const d = await new Promise(res => { const m = modal(`<h3>${L('اليوم','Day')}</h3><input type="date" id="dd" value="${localDate()}"><div class="foot"><button class="btn" data-ok>OK</button></div>`, { onClose: () => res(null) }); m.el.querySelector('[data-ok]').onclick = () => { res(m.el.querySelector('#dd').value); m.close(); }; }); if (d) exportDaySales(d).catch(e => toast(e.message, true)); };
  }
}
