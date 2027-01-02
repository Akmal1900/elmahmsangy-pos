/* Stock, purchases, suppliers, restock list, wastage, counts, dead stock. */
const stockTab = { tab: 'list', q: '', filter: 'all' };

function viewStock(el){
  el.className = 'view';
  const tabs = [['list', L('المخزون','Stock')], ['count', L('جرد','Count')], ['waste', L('هالك','Wastage')], ['restock', L('قائمة الشراء الشهرية','Monthly restock')], ['dead', L('أصناف واقفة','Dead stock')], ['events', L('حفلات ومناسبات','Events')]];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${stockTab.tab===k?'on':''}">${n}</button>`).join('')}</div><div id="stBody"></div>`;
  $$('.tabs button', el).forEach(b => b.onclick = () => { stockTab.tab = b.dataset.t; viewStock(el); });
  ({ list: stockList, count: stockCount, waste: stockWaste, restock: restockList, dead: deadStock, events: eventsPage })[stockTab.tab]($('#stBody'));
}

function stockList(box){
  const all0 = S.products.filter(p => p.active && p.track_stock);
  let items = [];
  const draw = () => {
    items = S.products.filter(p => p.active && p.track_stock);
    const nq = norm(stockTab.q);
    let list = items.filter(p => !nq || norm(p.name_ar).includes(nq) || norm(p.name_en).includes(nq) || norm(p.alt_name).includes(nq) || codeLike(p, nq));
    if (stockTab.filter === 'low') list = list.filter(p => +p.min_stock > 0 && +p.stock <= +p.min_stock);
    if (stockTab.filter === 'out') list = list.filter(p => +p.stock <= 0);
    if (stockTab.filter === 'neg') list = list.filter(p => +p.stock < 0);
    const value = items.reduce((a, p) => a + Math.max(0, +p.stock) * +p.cost, 0);
    box.querySelector('#stTable').innerHTML = `<table><thead><tr><th>${t('name')}</th><th>${t('stockQty')}</th><th>${L('زوّد / نقّص','Add / minus')}</th><th>${L('كراتين / علب','Cartons / boxes')}</th><th>${t('minStock')}</th><th>${t('cost')}</th></tr></thead><tbody>
      ${list.map(p => `<tr><td>${esc(pName(p))}</td><td class="num"><span class="${+p.stock < 0 ? 'down' : ''}">${qtyFmt(+p.stock, p.unit)}</span> ${+p.stock <= 0 ? `<span class="tag red">${L('خلص','out')}</span>` : +p.min_stock > 0 && +p.stock <= +p.min_stock ? `<span class="tag orange">${L('قليل','low')}</span>` : ''}</td>
        <td class="adj"><button class="btn alt sm" data-am="${p.id}" title="${L('نقّص','Minus')}">−</button><input type="number" step="any" min="0" inputmode="decimal" data-aq="${p.id}" placeholder="1"><button class="btn alt sm" data-ap="${p.id}" title="${L('زوّد','Add')}">+</button></td>
        <td class="num">${packQty(p)}</td><td class="num">${+p.min_stock || ''}</td>
        <td class="num">${+p.cost ? money(p.cost) : `<span class="tag red">${t('noCostWarn')}</span>`}</td></tr>`).join('')}</tbody></table>`;
    box.querySelector('#stVal').textContent = money(value);
    // add to, or take from, what is there now (works from below zero too: -10 + 40 = 30); nothing typed = 1
    const adjust = async (id, sign) => {
      const inp = box.querySelector(`[data-aq="${id}"]`), n = inp.value === '' ? 1 : Math.abs(+inp.value || 0), p = prodById(id); if (!n){ inp.focus(); return; }
      if (adjust.busy) return; adjust.busy = true;
      try {
        const { error } = await sb.from('stock_moves').insert({ product_id: id, qty_change: sign * n, reason: 'adjust', note: sign > 0 ? L('زيادة من المخزون','Added in Stock') : L('نقص من المخزون','Taken off in Stock'), staff_id: S.user.id });
        if (error) return toast(error.message, true);
        // show what the database has now (the item may have been reloaded, or sold, in the meantime)
        const now = await sb.from('products').select('stock').eq('id', id).single().then(r => r.data ? r3(r.data.stock) : null, () => null);
        const to = now ?? r3(+p.stock + sign * n), was = r3(to - sign * n), cur = prodById(id) || p; cur.stock = to; dropOldReloads(); store.set('products', S.products);
        logAct('stock_adjust', { item: p.name_ar, from: was, to });
        toast(`${pName(p)}: \u2066${was} ${sign > 0 ? '+' : '−'} ${n} = ${to}\u2069`); draw();
      } finally { adjust.busy = false; }
    };
    box.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => adjust(b.dataset.ap, 1));
    box.querySelectorAll('[data-am]').forEach(b => b.onclick = () => adjust(b.dataset.am, -1));
    box.querySelectorAll('[data-aq]').forEach(i => i.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); adjust(i.dataset.aq, 1); } });
  };
  box.innerHTML = `<div class="kpis"><div class="kpi"><div class="k">${L('قيمة المخزون بالتكلفة','Stock value at cost')}</div><div class="v num" id="stVal"></div></div>
    <div class="kpi"><div class="k">${L('أصناف قليلة','Low items')}</div><div class="v">${all0.filter(p => +p.min_stock > 0 && +p.stock <= +p.min_stock).length}</div></div>
    <div class="kpi"><div class="k">${L('أصناف خلصانة','Out of stock')}</div><div class="v">${all0.filter(p => +p.stock <= 0).length}</div></div></div>
    <div class="row" style="margin-bottom:10px"><input id="stQ" placeholder="${t('search')}" value="${esc(stockTab.q)}" class="grow">
    <select id="stF" style="width:auto"><option value="all">${t('all')}</option><option value="low">${L('قليل','Low')}</option><option value="out">${L('خلص','Out')}</option><option value="neg">${L('بالسالب','Negative')}</option></select>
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
  box.innerHTML = `<div class="row" style="margin-bottom:10px"><input id="cnQ" placeholder="${t('search')}" class="grow">
    <button class="btn ok" id="cnSave">${L('حفظ الجرد','Save count')}</button></div><div id="cnList" class="scroll"></div>`;
  const q = box.querySelector('#cnQ');
  itemPicker(q, { filter: p => p.track_stock || p.is_ingredient, onPick: async p => {
    const n = await askNumber(`${pName(p)} — ${t('counted')}`, { value: counts[p.id] ?? '' }); if (n == null) return;
    counts[p.id] = n; store.set('countDraft', counts); draw(); q.focus();
  } });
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
    <label>${t('name')}<input id="wsP" placeholder="${t('search')}"></label>
    <label>${L('الكمية','Quantity')}<input id="wsQ" type="number" step="any" value="1"></label>
    <label>${t('reason')}<select id="wsR"><option>${L('منتهي الصلاحية','Expired')}</option><option>${L('مكسور / تالف','Broken / damaged')}</option><option>${L('اتاكل / استهلاك','Eaten / used')}</option><option>${L('أخرى','Other')}</option></select></label>
    <button class="btn" id="wsSave">${t('save')}</button></div><div class="section" id="wsHist" style="margin-top:16px"></div>`;
  let wsPick = null;
  itemPicker(box.querySelector('#wsP'), { filter: p => p.track_stock || p.is_ingredient, keep: true, onPick: p => { wsPick = p; box.querySelector('#wsQ').focus(); } });
  box.querySelector('#wsSave').onclick = () => {
    const p = wsPick && box.querySelector('#wsP').value.trim() === wsPick.name_ar ? wsPick : null;
    const q = +box.querySelector('#wsQ').value; if (!p || !(q > 0)) return toast(L('اختار الصنف والكمية','Pick an item and quantity'), true);
    queue({ type:'insert', table:'stock_moves', row:{ product_id: p.id, qty_change: -q, reason:'waste', unit_cost: +p.cost, note: box.querySelector('#wsR').value, staff_id: S.user.id } });
    p.stock = r2(p.stock - q); store.set('products', S.products); logAct('waste', { item: p.name_ar, qty: q, cost: r2(q * p.cost) });
    toast(`${t('saved')} · ${L('خسارة','loss')} ${money(q * p.cost)}`); box.querySelector('#wsP').value = ''; wsPick = null; loadWasteHist();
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

// how much of each item (and each supply, through recipes) went out in the last N days:
// new-till sales + the Nexchar sales history that was copied over
// info (optional) collects the days each item really sold on: info.days[id] = Set of dates, info.all = every day with sales
async function salesQtyByProduct(days, info){
  const since = addDays(startOfDay(new Date()), -days);
  const rows = await fetchAll('sale_items', 'product_id,qty,unit_price,options,sales!inner(created_at)', q => q.gte('sales.created_at', since.toISOString()).not('product_id','is',null));
  const nx = await fetchAll('nexchar_item_sales', 'product_id,qty,day', q => q.gte('day', localDate(since)).not('product_id','is',null)).catch(() => []);
  const byP = {};
  const seen = (pid, qty, day) => { if (!info) return; const k = ((info.qty ||= {})[pid] ||= {}); k[day] = (k[day] || 0) + qty; if (!(qty > 0)) return; ((info.days ||= {})[pid] ||= new Set()).add(day); (info.all ||= new Set()).add(day); };
  const use = (pid, qty, optIds, price, day) => {
    byP[pid] = (byP[pid] || 0) + qty; seen(pid, qty, day);
    if (price != null) for (const r of bagTier(pid, Math.round(Math.abs(qty * price) * 100) / 100)) byP[r.ingredient_id] = (byP[r.ingredient_id] || 0) + Math.sign(qty) * +r.qty, seen(r.ingredient_id, Math.sign(qty) * +r.qty, day);
    for (const r of S.recipes) if (r.product_id === pid && !r.once && (!r.option_id || optIds.includes(r.option_id)))
      byP[r.ingredient_id] = (byP[r.ingredient_id] || 0) + qty * +r.qty, seen(r.ingredient_id, qty * +r.qty, day);
  };
  for (const r of rows){
    const optIds = r.options ? Object.entries(r.options).map(([g, n]) => S.options.find(o => o.product_id === r.product_id && o.group_name === g && o.name === n)?.id).filter(Boolean) : [];
    use(r.product_id, +r.qty, optIds, +r.unit_price, localDate(new Date(r.sales.created_at)));
  }
  // what the owners and the workers took also has to be bought again
  const own = await fetchAll('owner_items', 'product_id,qty,unit_price,options,created_at', q => q.gte('created_at', since.toISOString()).not('product_id','is',null)).catch(() => []);
  const wks = await fetchAll('worker_items', 'product_id,qty,shelf_price,options,taken_at', q => q.gte('taken_at', since.toISOString()).not('product_id','is',null)).catch(() => []);
  for (const r of own.concat(wks.map(r => ({ ...r, unit_price: r.shelf_price, created_at: r.taken_at })))){
    const optIds = r.options ? Object.entries(r.options).map(([g, n]) => S.options.find(o => o.product_id === r.product_id && o.group_name === g && o.name === n)?.id).filter(Boolean) : [];
    use(r.product_id, +r.qty, optIds, +r.unit_price, localDate(new Date(r.created_at)));
  }
  for (const r of nx) use(r.product_id, +r.qty, [], null, String(r.day).slice(0, 10));
  return byP;
}

/* Events: parties and special days. Each day of a past event is compared with up to 4 normal days near it, on the same day of the week. */
const pctTxt = f => { const n = Math.round((f - 1) * 100); return n ? `<span dir="ltr">${n > 0 ? '+' : '−'}${Math.abs(n)}%</span>` : L('زي العادي','as usual'); };
const eventDays = e => { const out = []; for (let d = e.day_from; d <= e.day_to; d = localDate(addDays(new Date(d + 'T12:00:00'), 1))) out.push(d); return out; };
const eventWhen = e => { const f = d => new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { weekday:'long', day:'numeric', month:'long' }); return e.day_from === e.day_to ? f(e.day_from) : `${f(e.day_from)} ${L('لحد','to')} ${f(e.day_to)}`; };
async function eventModel(){
  const today = localDate(), [ev, tot] = await Promise.all([sb.from('events').select('*').order('day_from', { ascending: false }), sb.rpc('day_totals', { since: localDate(addDays(new Date(), -400)) })]);
  if (ev.error || tot.error || !Array.isArray(tot.data)) throw ev.error || tot.error || new Error('offline');
  const list = ev.data || [], day = Object.fromEntries(tot.data.filter(x => +x.total > 0 && x.day < today).map(x => [x.day, +x.total])), busy = new Set(list.flatMap(eventDays));
  const dow = d => new Date(d + 'T12:00:00').getDay(), gap = (a, b) => Math.abs(new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 864e5;
  const mid = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2 : 0; };
  const plain = Object.keys(day).filter(d => !busy.has(d));
  const like = d => plain.filter(x => dow(x) === dow(d) && gap(x, d) <= 45).sort((a, b) => gap(a, d) - gap(b, d)).slice(0, 4);
  const clamp = x => Math.min(5, Math.max(0.2, x));
  // what a day took, what a normal one takes, and how many times bigger it was
  const of = d => { const near = like(d), norm = mid(near.map(x => day[x])); return day[d] && near.length >= 2 ? { d, took: day[d], norm, f: clamp(day[d] / norm), near: near.filter(x => day[x] > norm * 0.3) } : null; };
  for (const e of list){ e.days = eventDays(e); e.res = e.day_to < today ? e.days.map(of).filter(Boolean) : []; e.f = e.res.length ? clamp(sum(e.res, r => r.took) / sum(e.res, r => r.norm)) : null; e.next = e.day_to >= today; }
  const past = list.filter(e => e.f), same = (a, b) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
  // an event that is coming: what was typed for it, or how the ones with the same name went, or all of them
  for (const e of list.filter(e => e.next)){ const s = past.filter(x => same(x, e)), use = s.length ? s : past; e.basis = use; e.same = s.length > 0;
    e.typed = e.expect_pct != null; e.exp = e.typed ? 1 + +e.expect_pct / 100 : use.length ? sum(use, x => x.f) / use.length : null; }
  const recent = plain.filter(d => gap(d, today) <= 60), avg = l => l.length ? sum(l, d => day[d]) / l.length : 0, all = avg(recent);
  const weekday = d => { const a = avg(recent.filter(x => dow(x) === dow(d))); return a && all ? a / all : 1; };
  return { list, past, of, weekday, busy };
}
const itemDays = async res => { const days = [...new Set(res.flatMap(r => [r.d, ...r.near]))]; if (!days.length) return {}; const { data, error } = await sb.rpc('item_day_qty', { days }); if (error) throw error; return data || {}; };
// how much more (or less) one item sold on event days; a few pieces prove little, so it leans on the whole store's number
const itemEffect = (res, q, id, f) => { let e = 0, n = 0; for (const r of res){ e += +q[r.d]?.[id] || 0; n += r.near.length ? sum(r.near, x => +q[x]?.[id] || 0) / r.near.length : 0; } return e > 0 ? Math.min(5, Math.max(0.2, (e + 5 * f) / (n + 5))) : f; };

async function eventsPage(box){
  box.innerHTML = '…'; let m; try { m = await eventModel(); } catch { return box.innerHTML = `<p class="muted">${t('offline')}</p>`; }
  const again = () => eventsPage(box), next = m.list.filter(e => e.next).reverse(), past = m.list.filter(e => !e.next);
  const btns = e => `<td><div class="row" style="gap:6px;justify-content:flex-end"><button class="btn alt sm" data-ed="${e.id}">${t('edit')}</button></div></td>`;
  box.innerHTML = `<div class="row wrap" style="align-items:center;margin-bottom:12px"><p class="muted grow" style="margin:0">${L('سجّل أي حفلة أو يوم مختلف. السيستم يقارنه بالأيام العادية اللي زيه، ويحسب حسابه في قائمة الشراء.','Add any party or unusual day. It is compared with normal days like it, and the buy list plans for the next one.')}</p><button class="btn" id="evAdd">+ ${L('مناسبة جديدة','New event')}</button></div>
    <div class="section"><h3>${L('جاية','Coming')}</h3>${next.length ? `<table><thead><tr><th>${L('المناسبة','Event')}</th><th>${L('اليوم','Day')}</th><th>${L('متوقع','Expected')}</th><th></th></tr></thead><tbody>${next.map(e => `<tr><td><b>${esc(e.name)}</b></td><td>${eventWhen(e)}</td><td>${e.exp ? `<b>${pctTxt(e.exp)}</b> <span class="muted">${e.typed ? L('إنت كتبتها','you typed it') : e.same ? e.basis.length === 1 ? L('زي المرة اللي فاتت','like last time') : L(`متوسط ${e.basis.length} مرات قبل كده`, `average of ${e.basis.length} times before`) : e.basis.length === 1 ? L(`زي ${esc(e.basis[0].name)}`, `like ${esc(e.basis[0].name)}`) : L(`متوسط ${e.basis.length} مناسبات فاتت`, `average of ${e.basis.length} past events`)}</span>` : `<span class="muted">${L('لسه مفيش مناسبات قديمة يقيس عليها','no past events to go by yet')}</span>`}</td>${btns(e)}</tr>`).join('')}</tbody></table>` : `<p class="muted">${L('مفيش.','None.')}</p>`}</div>
    <div class="section"><h3>${L('فاتت','Past')}</h3>${past.length ? `<table><thead><tr><th>${L('المناسبة','Event')}</th><th>${L('اليوم','Day')}</th><th>${L('مبيعات اليوم','Sales')}</th><th>${L('اليوم العادي','A normal day')}</th><th>${L('الفرق','Difference')}</th><th></th></tr></thead><tbody>${past.map(e => `<tr class="${e.f ? 'clickable' : ''}" data-ev="${e.id}"><td><b>${esc(e.name)}</b></td><td>${eventWhen(e)}</td>${e.f ? `<td class="num">${money(Math.round(sum(e.res, r => r.took)))}</td><td class="num">${money(Math.round(sum(e.res, r => r.norm)))}</td><td><span class="tag ${e.f >= 1 ? 'green' : 'red'}">${pctTxt(e.f)}</span></td>` : `<td colspan="3" class="muted">${L('مفيش مبيعات كفاية للمقارنة','not enough sales to compare')}</td>`}${btns(e)}</tr>`).join('')}</tbody></table><p class="muted">${L('دوس على المناسبة تشوف إيه اللي اتباع أكتر.','Click an event to see what sold more.')}</p>` : `<p class="muted">${L('مفيش.','None.')}</p>`}</div>`;
  const by = id => m.list.find(e => e.id === id);
  $('#evAdd', box).onclick = () => editEvent(null, m, again);
  $$('[data-ed]', box).forEach(b => b.onclick = ev => { ev.stopPropagation(); editEvent(by(b.dataset.ed), m, again); });
  $$('tr.clickable[data-ev]', box).forEach(r => r.onclick = () => eventItems(by(r.dataset.ev)));
}

function editEvent(e, m, done){
  const today = localDate(), names = [...new Set(m.list.map(x => x.name))];
  const w = modal(`<h3>${e ? L('تعديل المناسبة','Edit event') : L('مناسبة جديدة','New event')}</h3>
    <label>${L('الاسم','Name')}<input id="evN" list="evNs" value="${esc(e?.name || '')}" placeholder="${L('مثلاً: حفلة، ماتش، أول يوم مدارس','e.g. party, match, first day of school')}"></label><datalist id="evNs">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="row"><label class="grow">${L('اليوم','Day')}<input id="evF" type="date" value="${e?.day_from || today}"></label><label class="grow">${L('لحد (لو أكتر من يوم)','Until (if more than a day)')}<input id="evT" type="date" value="${e && e.day_to !== e.day_from ? e.day_to : ''}"></label></div>
    <label id="evPL">${L('متوقع يزوّد كام %؟ (لو هيقلل اكتب بالسالب)','Expected change in % (minus if less)')}<input id="evP" type="number" step="any" value="${e?.expect_pct ?? ''}" placeholder="${L('سيبها فاضية والسيستم يحسبها من اللي فات','leave empty: worked out from past events')}"></label>
    <div class="foot">${e ? `<button class="btn danger" id="evDel">${t('del')}</button>` : ''}<button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`);
  const E = s => w.el.querySelector(s), show = () => { E('#evPL').style.display = (E('#evT').value || E('#evF').value) >= today ? '' : 'none'; };
  E('#evF').onchange = E('#evT').onchange = show; show();
  E('[data-x]').onclick = () => w.close();
  if (e) E('#evDel').onclick = async () => { if (!await confirmBox(L(`مسح ${e.name}؟`, `Delete ${e.name}?`))) return; const { error } = await sb.from('events').delete().eq('id', e.id); if (error) return toast(error.message, true); logAct('event_delete', { name: e.name, day: e.day_from }); w.close(); done(); };
  E('[data-ok]').onclick = async () => {
    const name = E('#evN').value.trim(), from = E('#evF').value, to = E('#evT').value || from, p = E('#evP').value;
    if (!name) return toast(L('اكتب الاسم','Enter a name'), true);
    if (!from || to < from) return toast(L('راجع التاريخ','Check the date'), true);
    if (eventDays({ day_from: from, day_to: to }).length > 31) return toast(L('المناسبة أطول من شهر','The event is longer than a month'), true);
    if (p !== '' && !(+p > -100 && +p <= 400)) return toast(L('راجع النسبة','Check the percentage'), true);
    const row = { name, day_from: from, day_to: to, expect_pct: to >= today && p !== '' ? +p : null };
    E('[data-ok]').disabled = true; const { error } = e ? await sb.from('events').update(row).eq('id', e.id) : await sb.from('events').insert(row);
    if (error){ E('[data-ok]').disabled = false; return toast(error.message, true); }
    logAct('event_save', row); toast(t('saved')); w.close(); done(); };
}

// what sold more, and less, than on a normal day
async function eventItems(e){
  let q; try { q = await itemDays(e.res); } catch (err) { return toast(err.message, true); }
  const ids = new Set(Object.values(q).flatMap(Object.keys));
  const rows = [...ids].map(id => { const p = prodById(id); let got = 0, n = 0; for (const r of e.res){ got += +q[r.d]?.[id] || 0; n += r.near.length ? sum(r.near, x => +q[x]?.[id] || 0) / r.near.length : 0; } return { p, got, n, d: (got - n) * (+p?.price || 0) }; }).filter(r => r.p);
  const tb = l => `<table><thead><tr><th>${t('name')}</th><th>${L('اتباع','Sold')}</th><th>${L('العادي','Normal')}</th></tr></thead><tbody>${l.map(r => `<tr><td>${esc(pName(r.p))}</td><td class="num">${r2(r.got)}</td><td class="num">${Math.round(r.n * 10) / 10}</td></tr>`).join('')}</tbody></table>`;
  const up = rows.filter(r => r.d > 0).sort((a, b) => b.d - a.d).slice(0, 12), down = rows.filter(r => r.d < 0).sort((a, b) => a.d - b.d).slice(0, 6);
  const w = modal(`<h3>${esc(e.name)} <span class="muted" style="font-weight:400">${eventWhen(e)} · ${pctTxt(e.f)}</span></h3>${up.length ? `<b>${L('اتباع أكتر من العادي','Sold more than usual')}</b>${tb(up)}` : ''}${down.length ? `<b>${L('اتباع أقل','Sold less')}</b>${tb(down)}` : ''}<div class="foot"><button class="btn alt" data-x>${L('قفل','Close')}</button></div>`);
  w.el.querySelector('[data-x]').onclick = () => w.close();
}

// How fast each item sells: only the days the store has sales for AND the item was there. An item that is finished stops counting at its last sale,
// and a new one starts at its first. (Never fewer than 7 days, so two good days don't look like a whole month.)
async function saleRates(look, cover = 0){
  const info = { days: {}, all: new Set(), qty: {} };
  const [byP, h, em] = await Promise.all([salesQtyByProduct(look, info), sb.rpc('item_history', { since: localDate(addDays(new Date(), -120)) }).then(r => r, () => ({})), eventModel().catch(() => null)]);
  // events: a past one inside the period is brought back to a normal day, so it doesn't swell the usual speed; one that is coming adds (or takes off) its own share
  const today = localDate(), until = localDate(addDays(new Date(), cover)), pastF = {}, coming = [];
  let q = {};
  if (em){ const old = em.past.flatMap(e => e.res).filter(r => info.all.has(r.d)); for (const r of old) pastF[r.d] = r;
    const nx = cover ? em.list.filter(e => e.next && e.exp && e.day_from <= until) : [];
    const need = [...old, ...nx.filter(e => !e.typed).flatMap(e => e.basis.flatMap(x => x.res))]; if (need.length) try { q = await itemDays(need); } catch {}
    for (const e of nx) coming.push({ e, days: e.days.filter(d => d >= today && d <= until), f: p => e.typed || p.is_ingredient ? e.exp : itemEffect(e.basis.flatMap(x => x.res), q, p.id, e.exp) }); }
  const hist = Object.fromEntries((Array.isArray(h.data) ? h.data : []).map(x => [x.product_id, { qty: +x.qty, first: x.first_day, last: x.last_day }]));
  const all = [...info.all].sort(), week = localDate(addDays(new Date(), -7));
  const of = p => {
    const ds = [...(info.days[p.id] || [])].sort(), sold = byP[p.id] || 0, out = +p.stock <= 0, first = p.is_ingredient ? ds[0] : hist[p.id]?.first;
    const from = first && first > all[0] ? first : all[0], to = out && ds.length ? ds.at(-1) : all.at(-1);
    const there = Math.max(7, all.filter(d => d >= from && d <= to).length), rate = Math.max(0, (sold - Object.entries(pastF).reduce((a, [d, r]) => a + (info.qty[p.id]?.[d] || 0) * (1 - 1 / (p.is_ingredient ? r.f : itemEffect([r], q, p.id, r.f))), 0)) / there);
    const extra = coming.map(c => ({ e: c.e, n: rate * sum(c.days, d => em.weekday(d)) * (c.f(p) - 1) })).filter(x => x.n);
    const last7 = Object.entries(info.qty[p.id] || {}).reduce((a, [d, q]) => d >= week ? a + q : a, 0) / Math.min(8, Math.max(1, all.filter(d => d >= week).length));
    return { sold, days: ds.length, lastDay: ds.at(-1) || '', there, rate, extra, left: out ? 0 : Math.max(rate, last7) > 0 ? +p.stock / Math.max(rate, last7) : null };   // left: days until it finishes, at the faster of the two speeds
  };
  return { byP, info, hist, of, coming, ok: Array.isArray(h.data) };
}

async function restockList(box){
  const cfg = S.settings.restock || { cover_days: 30, lookback_days: 30 };
  box.innerHTML = `<div class="row" style="margin-bottom:12px">
    <label style="width:170px">${L('يكفي كام يوم','Cover days')}<input id="rsCover" type="number" value="${cfg.cover_days}"></label>
    <label style="width:170px">${L('حسب مبيعات آخر (يوم)','Based on last (days)')}<input id="rsLook" type="number" value="${cfg.lookback_days}"></label>
    <button class="btn" id="rsGo" style="align-self:end">${L('احسب','Work it out')}</button>
    <button class="btn alt" id="rsCsv" style="align-self:end">CSV</button></div><div class="chips" id="rsV" style="margin-bottom:12px"></div><div id="rsOut" class="muted">…</div>`;
  let last = [], gone = [], view = 'buy', draw = () => {};
  const tabs = () => { const v = box.querySelector('#rsV'); v.innerHTML = [['buy', L('محتاج تشتريه','To buy'), last.length], ['gone', L('خلص من زمان','Finished long ago'), gone.length]].map(([k, n, c]) => `<button type="button" class="chip ${view === k ? 'on' : ''}" data-v="${k}">${n} (${c})</button>`).join('');
    v.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; tabs(); draw(); }); };
  const run = async () => {
    const cover = +box.querySelector('#rsCover').value || 30, look = +box.querySelector('#rsLook').value || 30;
    box.querySelector('#rsOut').textContent = '…';
    let sr; try { sr = await saleRates(look, cover); } catch (e) { box.querySelector('#rsOut').textContent = t('offline'); return; }
    const rows = [];
    for (const p of S.products){
      if (!p.active || !p.track_stock) continue;
      const x = sr.of(p), sold = x.sold; if (sold <= 0) continue;
      const need = x.rate * cover + sum(x.extra, y => y.n) - Math.max(0, +p.stock);
      if (need <= 0) continue;
      const unit = buyUnit(p, need), size = unitSize(p, unit);
      const n = unit === 'piece' && isLoose(p.unit) ? r2(need) : Math.ceil(r3(need / size));
      rows.push({ p, days: x.days, lastDay: x.lastDay, there: x.there, left: x.left, extra: x.extra, sold, need: r2(need), unit, size, n, cost: n * size * +p.cost });
    }
    last = rows;
    // used to sell, and has been finished for the whole period, so the list above can't see it
    gone = S.products.filter(p => p.active && p.track_stock && !p.is_ingredient && +p.stock <= 0 && !(sr.byP[p.id] > 0) && sr.hist[p.id]?.qty >= 10 && sr.hist[p.id].last)
      .map(p => { const h = sr.hist[p.id], month = h.qty / Math.max(14, Math.round((new Date(h.last) - new Date(h.first)) / 864e5) + 1) * 30; return { p, last: h.last, month, profit: +p.cost ? month * (+p.price - +p.cost) : null }; })
      .sort((a, b) => (b.profit ?? -1) - (a.profit ?? -1));
    const bySup = {}; rows.forEach(r => (bySup[r.p.supplier_id || 'none'] ||= []).push(r));
    const dm = d => d ? `${+d.slice(8)}/${+d.slice(5, 7)}` : '';
    // the grey line under each item: how many days its number is built on, so a thin one can be checked by eye
    const basis = r => `<div class="muted" style="font-size:12px;font-weight:400">${L(`على أساس مبيعات ${r.days} يوم من آخر ${look}`, `based on ${r.days} selling day${r.days === 1 ? '' : 's'} of the last ${look}`)}${r.lastDay ? ` · ${L('آخر بيعة','last sold')} ${dm(r.lastDay)}` : ''}${r.days < 7 ? ` · <span style="color:var(--red)">${L('أيام قليلة، راجعها','few days, check it')}</span>` : ''}${r.extra.filter(y => Math.abs(y.n) >= (isLoose(r.p.unit) ? 0.05 : 0.5)).map(y => ` · <b style="color:var(--blue)"><span dir="ltr">${y.n > 0 ? '+' : '−'}${isLoose(r.p.unit) ? r2(Math.abs(y.n)) : Math.round(Math.abs(y.n))}</span> ${L('عشان','for')} ${esc(y.e.name)}</b>`).join('')}</div>`;
    const top = `<p class="muted">${L(`السيستم عنده مبيعات ${sr.info.all.size} يوم من آخر ${look} يوم. الأيام اللي الصنف كان خلصان فيها مش محسوبة.`, `The system has sales for ${sr.info.all.size} of the last ${look} days. Days when an item was finished are not counted.`)}</p>${sr.coming.map(c => `<p><span class="tag">${L('محسوب','Planned')}</span> <b>${esc(c.e.name)}</b> · ${eventWhen(c.e)} · ${pctTxt(c.e.exp)}</p>`).join('')}`;
    const left = r => r.left <= 0 ? `<span class="tag red">${L('خلص','Finished')}</span>` : r.left < 7 ? `<b style="color:var(--red)">${Math.max(1, Math.floor(r.left))} ${L('يوم','d')}</b>` : `${Math.floor(r.left)} ${L('يوم','d')}`;
    draw = () => {
    box.querySelector('#rsOut').className = '';
    if (view === 'gone') return box.querySelector('#rsOut').innerHTML = `<p class="muted">${L(`أصناف كانت بتتباع وخلصت، ومفيش منها بيع في آخر ${look} يوم. رجّع اللي كان ماشي كويس.`, `Items that used to sell, finished, and had no sales in the last ${look} days. Bring back the ones that did well.`)}</p>
      ${gone.length ? `<table><thead><tr><th>${t('name')}</th><th>${L('المورد','Supplier')}</th><th>${L('آخر بيعة','Last sold')}</th><th>${L('كان بيتباع في الشهر','Sold per month')}</th><th>${L('ربحه في الشهر','Profit per month')}</th></tr></thead><tbody>
      ${gone.map(r => `<tr><td>${esc(pName(r.p))}</td><td>${esc(S.suppliers.find(s => s.id === r.p.supplier_id)?.name || '')}</td><td class="num">${dm(r.last)}</td><td class="num">${Math.round(r.month)}</td><td class="num">${r.profit == null ? '—' : money(Math.round(r.profit))}</td></tr>`).join('')}</tbody></table>
      <p class="muted">${L('الأرقام تقريبية، على سرعة بيعه وهو موجود.','Rough numbers, at the speed it sold while you had it.')}</p>` : `<p>${sr.ok ? L('مفيش.','None.') : t('offline')}</p>`}`;
    box.querySelector('#rsOut').innerHTML = Object.keys(bySup).length ? top + Object.entries(bySup).map(([sid, list]) => {
      const sup = S.suppliers.find(s => s.id === sid);
      return `<div class="section"><div class="row" style="align-items:center;gap:8px"><h3 class="grow" style="margin:0">${esc(sup ? sup.name : L('بدون مورد','No supplier'))} · ${money(list.reduce((a, r) => a + r.cost, 0))}</h3>
        <button class="btn sm" data-osheet="${esc(sid)}">${L('ورقة الطلب','Order sheet')}</button></div>
      <table><thead><tr><th>${t('name')}</th><th>${L('اشتري','Buy')}</th><th>${L('اتباع','Sold')}</th><th>${t('stockQty')}</th><th>${L('يخلص بعد','Finishes in')}</th><th>${L('تكلفة تقريبية','Approx. cost')}</th></tr></thead><tbody>
      ${list.sort((a, b) => a.left - b.left || b.sold - a.sold).map(r => `<tr><td>${esc(pName(r.p))}${basis(r)}</td><td><b>${r.n} ${packFull(r.p, r.unit)}</b>${r.unit !== 'piece' ? ` <span class="muted">(${r3(r.n * r.size)} ${packName(r.p, 'piece')})</span>` : ''}</td>
        <td class="num">${r2(r.sold)}</td><td class="num">${r2(r.p.stock)}</td><td class="num">${left(r)}</td><td class="num">${+r.p.cost ? money(r.cost) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
    }).join('') : `<p>${L('مفيش حاجة محتاجة تتشتري دلوقتي.','Nothing needs buying right now.')}</p>`;
    };
    tabs(); draw();
  };
  box.querySelector('#rsGo').onclick = () => steady(box.querySelector('#rsOut'), 'rs', run);
  box.querySelector('#rsOut').onclick = e => { const b = e.target.closest('[data-osheet]'); if (b) orderSheet(b.dataset.osheet, last.filter(r => (r.p.supplier_id || 'none') === b.dataset.osheet)); };
  box.querySelector('#rsCsv').onclick = () => downloadFile(`restock-${localDate()}.csv`, [csvRow(['supplier','item','buy','unit','pieces_in_unit','sold','stock','days_left','selling_days','last_sold'])]
    .concat(last.map(r => csvRow([S.suppliers.find(s => s.id === r.p.supplier_id)?.name || '', r.p.name_ar, r.n, r.unit, r.size, r2(r.sold), r2(r.p.stock), Math.floor(r.left), r.days, r.lastDay]))).join('\n'));
  run();
}

// Order sheet for one supplier: change the amounts, then print it or send it on WhatsApp
function orderSheet(sid, rows){
  const sup = S.suppliers.find(s => s.id === sid), st = S.settings.store || {};
  const lines = rows.sort((a, b) => pName(a.p).localeCompare(pName(b.p), 'ar')).map(r => ({ p: r.p, on: true, unit: r.unit, qty: r.n, need: r.need,
    units: [ppcOf(r.p) && 'carton', ppbOf(r.p) && 'box', packsOf(r.p).length ? 'pack' : 'piece'].filter(Boolean) }));
  const m = modal(`<h3>${L('ورقة الطلب','Order sheet')} — ${esc(sup ? sup.name : L('بدون مورد','No supplier'))}</h3>
    <p class="muted">${L('غيّر الكميات لو حابب، وشيل علامة اللي مش عايزه.','Change the amounts if you like, and untick anything you don\'t want.')}</p>
    <table><thead><tr><th></th><th>${t('name')}</th><th>${L('الكمية','Qty')}</th><th>${L('تكلفة تقريبية','Approx. cost')}</th></tr></thead><tbody id="osB"></tbody>
      <tfoot><tr><td></td><td>${t('total')}</td><td></td><td class="num"><b id="osT"></b></td></tr></tfoot></table>
    <label>${L('ملاحظة للمورد','Note to the supplier')}<input id="osN" placeholder="${L('مثلاً: التوصيل بكرة الصبح','e.g. deliver tomorrow morning')}"></label>
    <div class="foot"><button class="btn alt" data-x>${L('قفل','Close')}</button><button class="btn alt" id="osPrint">${L('طباعة','Print')}</button><button class="btn" id="osWa">${L('ابعت واتساب','Send on WhatsApp')}</button></div>`, { wide: true });
  const E = s => m.el.querySelector(s);
  const unitTxt = l => packFull(l.p, l.unit);
  const cost = l => (+l.qty || 0) * unitSize(l.p, l.unit) * +l.p.cost;
  const tot = () => { E('#osT').textContent = money(r2(lines.filter(l => l.on).reduce((a, l) => a + cost(l), 0))); };
  E('#osB').innerHTML = lines.map((l, i) => `<tr><td><input type="checkbox" data-on="${i}" checked style="width:auto;min-height:0"></td><td>${esc(pName(l.p))}</td>
    <td><div class="row" style="gap:4px"><input type="number" step="any" min="0" data-q="${i}" value="${l.qty}" style="width:80px">${l.units.length > 1 ? `<select data-u="${i}" style="width:auto">${l.units.map(u => `<option value="${u}" ${u === l.unit ? 'selected' : ''}>${esc(packFull(l.p, u))}</option>`).join('')}</select>` : `<span class="muted">${esc(unitTxt(l))}</span>`}</div></td><td class="num" data-c="${i}">${+l.p.cost ? money(r2(cost(l))) : '—'}</td></tr>`).join('');
  m.el.querySelectorAll('[data-u]').forEach(c => c.onchange = () => { const l = lines[+c.dataset.u]; l.unit = c.value; l.qty = l.unit === 'piece' && isLoose(l.p.unit) ? r2(l.need) : Math.ceil(r3(l.need / unitSize(l.p, l.unit)));
    const q = E(`[data-q="${c.dataset.u}"]`); q.value = l.qty; q.oninput(); });
  m.el.querySelectorAll('[data-on]').forEach(c => c.onchange = () => { lines[+c.dataset.on].on = c.checked; tot(); });
  m.el.querySelectorAll('[data-q]').forEach(c => c.oninput = () => { const l = lines[+c.dataset.q]; l.qty = +c.value || 0; E(`[data-c="${c.dataset.q}"]`).textContent = +l.p.cost ? money(r2(cost(l))) : '—'; tot(); });
  tot();
  const pick = () => lines.filter(l => l.on && +l.qty > 0);
  const text = () => [`${L('طلبية','Order')} ${st.name_ar || ''} — ${localDate()}`, ...pick().map(l => `• ${pName(l.p)}: ${r2(l.qty)} ${unitTxt(l)}`), E('#osN').value.trim() ? '\n' + E('#osN').value.trim() : ''].filter(Boolean).join('\n');
  E('[data-x]').onclick = () => m.close();
  E('#osWa').onclick = () => { if (!pick().length) return toast(L('مفيش أصناف','No items'), true);
    const ph = (sup?.phone || '').replace(/\D/g, '').replace(/^0/, '20');
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(text())}`, '_blank'); };
  E('#osPrint').onclick = () => { if (!pick().length) return toast(L('مفيش أصناف','No items'), true);
    const w = window.open('', '_blank'); if (!w) return toast(L('المتصفح منع النافذة','The browser blocked the window'), true);
    w.document.write(`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>${L('ورقة الطلب','Order sheet')}</title><style>body{font-family:system-ui,Arial;padding:24px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:8px;text-align:right}h2{margin:0 0 4px}</style></head><body>
      <h2>${esc(st.name_ar || '')} — ${L('طلبية','Order')}</h2><div>${esc(sup ? sup.name : '')} · ${localDate()}</div><br>
      <table><thead><tr><th>#</th><th>${t('name')}</th><th>${L('الكمية','Qty')}</th></tr></thead><tbody>${pick().map((l, i) => `<tr><td>${i + 1}</td><td>${esc(pName(l.p))}</td><td>${r2(l.qty)} ${esc(unitTxt(l))}</td></tr>`).join('')}</tbody></table>
      ${E('#osN').value.trim() ? `<p>${esc(E('#osN').value.trim())}</p>` : ''}<script>print()<\/script></body></html>`); w.document.close(); };
}

// Money sitting still: nothing sold in the period, or so much stock that it lasts for months. What was delivered in the last 3 weeks is left out: too early to judge.
async function deadStock(box){
  box.innerHTML = `<div class="row wrap" style="margin-bottom:12px"><label style="width:200px">${L('حسب مبيعات آخر (يوم)','Based on last (days)')}<input id="dsD" type="number" value="30"></label>
    <label style="width:200px">${L('يكفي أكتر من (شهر)','Lasts more than (months)')}<input id="dsM" type="number" step="any" value="4"></label>
    <button class="btn" id="dsGo" style="align-self:end">${L('اعرض','Show')}</button></div><div id="dsOut">…</div>`;
  const run = async () => {
    const days = +box.querySelector('#dsD').value || 30, months = +box.querySelector('#dsM').value || 4;
    let sr, fresh; try { sr = await saleRates(days);
      fresh = new Set((await fetchAll('purchase_items', 'product_id,purchases!inner(created_at,status)', q => q.gte('purchases.created_at', addDays(startOfDay(new Date()), -21).toISOString()))).filter(r => r.purchases?.status !== 'cancelled').map(r => r.product_id));
    } catch { box.querySelector('#dsOut').textContent = t('offline'); return; }
    const all = S.products.filter(p => p.active && p.track_stock && +p.stock > 0 && !p.is_ingredient).map(p => { const x = sr.of(p); return { p, sold: x.sold, m: x.rate > 0 ? +p.stock / x.rate / 30 : null, val: +p.stock * +p.cost }; }).filter(x => x.m == null || x.m > months);
    const list = all.filter(x => !fresh.has(x.p.id)).sort((a, b) => b.val - a.val), wait = all.length - list.length;
    box.querySelector('#dsOut').innerHTML = `<h3>${list.length} ${L('صنف','items')} · ${money(r2(list.reduce((a, x) => a + x.val, 0)))} ${L('فلوس واقفة','tied up')}</h3>
      <p class="muted">${L('متشتريش منهم دلوقتي.','Don\'t buy more of these for now.')}${wait ? ' ' + L(`${wait} صنف وصلوا في آخر 3 أسابيع مش هنا، لسه بدري عليهم.`, `${wait} items delivered in the last 3 weeks are left out: too early to judge.`) : ''}</p>
      <table><thead><tr><th>${t('name')}</th><th>${t('stockQty')}</th><th>${L('اتباع','Sold')}</th><th>${L('يكفي','Lasts')}</th><th>${L('القيمة','Value')}</th></tr></thead><tbody>
      ${list.map(x => `<tr><td>${esc(pName(x.p))}</td><td class="num">${r2(x.p.stock)}</td><td class="num">${r2(x.sold)}</td><td class="num">${x.m == null ? `<span class="tag red">${L('مباعش','No sales')}</span>` : x.m > 24 ? L('أكتر من سنتين','over 2 years') : `${Math.round(x.m)} ${L('شهر','months')}`}</td><td class="num">${+x.p.cost ? money(r2(x.val)) : '—'}</td></tr>`).join('')}</tbody></table>`;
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
  let d = store.get('purDraft', null);
  if (!d || d.v !== 2) d = { v: 2, date: '', items: [], paid: {}, paidEdit: {}, lastSup: '' };
  const save = () => store.set('purDraft', d);
  // liquids are bought by bottle size: each line keeps its size (r.size)
  const sizeOf = r => packsOf(prodById(r.product_id)).find(k => +k.size === +r.size);
  const litres = r => { const p = prodById(r.product_id), k = sizeOf(r); return k && r.mode !== 'kg' ? packLitres(k, r.mode) || 1 : unitSize(p, r.mode); };
  const lineCost = r => { const p = prodById(r.product_id), n = litres(r); return (n !== 1 ? r2(+p.cost * n) : +p.cost) || null; };
  const savePacks = async (p, list, quiet) => { const patch = { packs: list, ...packTotals(list[0]) };
    const { error } = await sb.from('products').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', p.id); if (error){ toast(error.message, true); return false; }
    Object.assign(prodById(p.id) || p, patch); dropOldReloads(); store.set('products', S.products); if (!quiet) logAct('item_edit', { name: p.name_ar, packs: list }); return true; };
  // asks only for what isn't known yet (size, pieces in a box, boxes in a carton) and keeps it on the item
  const needPack = async (p, mode, size) => {
    const list = packsOf(p).map(k => ({ ...k })), u = unitMany(p.unit); let k = list.find(x => +x.size === +size), dirty = false;
    if (!k){ const n = await askNumber(`${pName(p)} — ${L(`القطعة الواحدة كام ${u}؟`, `How many ${u} in one piece?`)}`); if (!(n > 0)) return null;
      k = list.find(x => +x.size === n); if (!k){ list.push(k = { size: n, box: null, carton: null }); dirty = true; } }
    if ((mode === 'box' || mode === 'carton') && !(+k.box > 0) && !(mode === 'carton' && +k.carton > 0)){ const n = await askNumber(`${pName(p)} ${k.size} ${unitLbl(p.unit)} — ${L('العلبة فيها كام قطعة؟','How many pieces in a box?')}`); if (!(n > 0)) return null; k.box = n; dirty = true; }
    if (mode === 'carton' && !(+k.carton > 0)){ const n = await askNumber(`${pName(p)} ${k.size} ${unitLbl(p.unit)} — ${L('الكرتونة فيها كام علبة؟','How many boxes in a carton?')}`); if (!(n > 0)) return null; k.carton = n; dirty = true; }
    return dirty && !(await savePacks(p, list)) ? null : k; };
  const modesOf = p => isLiquid(p?.unit) ? [['carton', L('كرتونة','Carton')], ['box', L('علبة','Box')], ['pack', L('قطعة','Piece')], ...(packsOf(p).length ? [] : [['kg', unitLbl(p.unit)]])] : [['carton', L('كرتونة','Carton')], ['box', L('علبة','Box')], isLoose(p?.unit) ? ['kg', unitLbl(p.unit)] : ['piece', L('قطعة','Piece')]];
  const startMode = p => { const u = buyUnit(p); return u === 'piece' && isLoose(p.unit) ? 'kg' : u; };
  // a box or carton whose size isn't known yet: ask once, and keep it on the item
  const needSize = async (p, mode) => {
    if (mode === 'box' ? ppbOf(p) : mode === 'carton' ? ppcOf(p) : true) return true;
    const b = ppbOf(p), loose = isLoose(p.unit), u = loose ? unitMany(p.unit) : L('قطعة','pieces');
    const n = await askNumber(`${pName(p)} — ${mode === 'box' ? L(`العلبة فيها كام ${u}؟`, `How many ${u} in a box?`) : b ? L('الكرتونة فيها كام علبة؟','How many boxes in a carton?') : L(`الكرتونة فيها كام ${u}؟`, `How many ${u} in a carton?`)}`);
    if (!(n > 0)) return false;
    const patch = mode === 'box' ? { pieces_per_box: n } : { pieces_per_carton: r3(n * (b || 1)) };
    const { error } = await sb.from('products').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', p.id); if (error){ toast(error.message, true); return false; }
    Object.assign(prodById(p.id) || p, patch); dropOldReloads(); store.set('products', S.products); logAct('item_edit', { name: p.name_ar, ...patch }); return true;
  };
  const lineTot = r => r2((+r.qty || 0) * (+r.cost || 0));
  let hot = null;   // the line added last: marked, and shown first
  const supName = id => S.suppliers.find(s => s.id === id)?.name || L('من غير مورد','No supplier');
  const groups = () => { const g = []; for (const r of d.items){ let x = g.find(y => y.sup === r.sup); if (!x) g.push(x = { sup: r.sup, rows: [] }); x.rows.push(r); } return g.sort((a, b) => d.items.indexOf(b.rows.at(-1)) - d.items.indexOf(a.rows.at(-1))); };
  const itemsTot = g => r2(g.rows.reduce((a, r) => a + lineTot(r), 0)), discOf = g => Math.min(itemsTot(g), Math.max(0, +d.disc?.[g.sup] || 0));
  const groupTot = g => r2(itemsTot(g) - discOf(g));   // what the supplier is owed: the items less his discount
  const paidOf = g => d.paidEdit[g.sup] ? +d.paid[g.sup] || 0 : groupTot(g);
  const supOpts = sel => `<option value="">— ${L('اختار المورد','Pick supplier')} —</option>` + S.suppliers.map(s => `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${esc(s.name)}</option>`).join('');

  box.innerHTML = `<div class="row" style="margin-bottom:10px;align-items:flex-end">
      <label class="grow">${L('أضف صنف','Add item')}<input id="puAdd" placeholder="${L('اكتب اسم الصنف أو امسح الباركود…','Type an item name or scan a barcode…')}"></label>
      <label style="width:240px">${L('مورد الأصناف اللي ملهاش مورد','Supplier for items with none')}<select id="puDef">${supOpts(d.lastSup)}</select></label>
      <label style="width:170px">${L('تاريخ الاستلام','Delivery date')}<input id="puDate" type="date" value="${d.date || localDate()}" max="${localDate()}"></label></div>
    <div id="puGroups"></div>
    <div class="row pu-foot"><div class="tot big grow"><span>${L('الإجمالي','Grand total')}</span><span class="num" id="puTot"></span></div>
      <div class="muted" id="puPaidAll" style="align-self:center"></div>
      <button class="btn ok" id="puSave">${L('حفظ الاستلام','Save delivery')}</button></div>`;
  const G = box.querySelector('#puGroups');
  const totals = () => {
    const gs = groups();
    gs.forEach((g, gi) => { const t1 = G.querySelector(`[data-gt="${gi}"]`), pi = G.querySelector(`[data-gp="${gi}"]`), rest = G.querySelector(`[data-gr="${gi}"]`);
      if (t1) t1.textContent = money(groupTot(g)); if (pi && !d.paidEdit[g.sup]) pi.value = groupTot(g);
      if (rest){ const left = r2(groupTot(g) - paidOf(g)); rest.textContent = [left > 0 ? L(`يتبقى عليك ${money(left)}`, `${money(left)} left on account`) : '', d.meth?.[g.sup] === 'instapay' && paidOf(g) > 0 ? feeNote(paidOf(g)) : ''].filter(Boolean).join(' · '); } });
    G.querySelectorAll('[data-ltr]').forEach(c => { const r = d.items[+c.dataset.ltr]; if (!r) return; const p = prodById(r.product_id), n = litres(r), u = packName(p, 'piece'); c.textContent = n !== 1 && +r.qty > 0 ? `= ${r3(+r.qty * n)} ${u}${+r.cost ? ` · ${u} ${L('بـ','at')} ${money(r2(+r.cost / n))}` : ''}` : ''; });
    G.querySelectorAll('[data-lt]').forEach(c => { const r = d.items[+c.dataset.lt]; if (r) c.textContent = money(lineTot(r)); });
    box.querySelector('#puTot').textContent = money(r2(gs.reduce((a, g) => a + groupTot(g), 0)));
    const tips = r2(gs.reduce((a, g) => a + (+d.tip?.[g.sup] || 0), 0));
    box.querySelector('#puPaidAll').textContent = (tips ? L(`+ إكرامية ${money(tips)}`, `+ tip ${money(tips)}`) + (gs.length > 1 ? ' · ' : '') : '') + (gs.length > 1 ? L(`${gs.length} موردين · مدفوع ${money(r2(gs.reduce((a, g) => a + paidOf(g), 0)))}`, `${gs.length} suppliers · paying ${money(r2(gs.reduce((a, g) => a + paidOf(g), 0)))}`) : '');
    save();
  };
  const draw = () => {
    const gs = groups();
    G.innerHTML = gs.length ? gs.map((g, gi) => `<div class="card pu-group ${g.sup ? '' : 'warn'}">
      <div class="pu-ghead"><label>${t('supplier')}<select data-gs="${gi}">${supOpts(g.sup)}</select></label>
        <div class="grow"></div><div class="pu-gtot">${L('حساب المورد','Supplier total')} <b class="num" data-gt="${gi}"></b></div></div>
      <div class="pu-line pu-cols"><span></span><span></span><span>${t('name')}</span><span>${L('اشتريته إيه؟','Bought as')}</span><span>${L('العدد','How many')}</span><span>${L('سعر الواحدة','Price of one')}</span><span>${t('total')}</span><span></span></div>
      ${[...g.rows].reverse().map(r => { const i = d.items.indexOf(r), p = prodById(r.product_id), same = g.rows.filter(x => x.product_id === r.product_id).length > 1;
        return `<div class="pu-line ${r === hot ? 'hot' : ''}" data-row="${i}"><span class="pu-n">${g.rows.indexOf(r) + 1}</span>${puPic(p)}
          <div class="pu-name"><b>${esc(pName(p))}</b>${packsOf(p).length ? ` <select data-ps="${i}">${packsOf(p).map(k => `<option value="${k.size}" ${+k.size === +r.size ? 'selected' : ''}>${k.size} ${unitLbl(p.unit)}${+k.box ? ` × ${k.box}` : ''}</option>`).join('')}<option value="new">+ ${L('حجم تاني','Another size')}</option></select>` : packNote(p) ? ` <span class="muted">${packNote(p)}</span>` : ''}
            <div class="pu-sub"><span data-ltr="${i}"></span><button data-two="${i}">+ ${L('نفس الصنف بسعر تاني','Same item, another price')}</button>${r.exp || r.expOpen ? `<label>${L('الصلاحية','Expiry')} <input type="date" data-ex="${i}" value="${r.exp || ''}" min="${localDate()}"></label>` : `<button data-exo="${i}">+ ${L('صلاحية','Expiry')}</button>`}</div></div>
          <div class="seg3">${modesOf(p).map(([k, n]) => `<button data-md="${i}" data-mv="${k}" class="${r.mode === k ? 'on' : ''}">${n}</button>`).join('')}</div>
          <label class="pu-f"><small>${L('العدد','How many')}</small><input type="number" step="any" min="0" data-q="${i}" value="${r.qty ?? ''}"></label>
          <label class="pu-f"><small>${L('سعر الواحدة','Price of one')}</small><input type="number" step="any" min="0" data-c="${i}" value="${r.cost ?? ''}"></label>
          <b class="num pu-t" data-lt="${i}"></b><button class="btn alt sm" data-del="${i}" title="${t('delete')}">✕</button></div>`; }).join('')}
      <div class="pu-gfoot"><div><div class="muted" style="font-size:12px;margin-bottom:3px">${L('اتدفع بـ','Paid by')}</div><div class="seg3">${[['cash', L('كاش','Cash')], ['instapay', 'InstaPay']].map(([k, n]) => `<button data-gm="${gi}" data-mv="${k}" class="${(d.meth?.[g.sup] || 'cash') === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <label style="width:130px">${L('خصم','Discount')}<input type="number" step="any" min="0" data-gd="${gi}" value="${+d.disc?.[g.sup] || ''}" placeholder="0"></label>
        <label style="width:130px" title="${L('للعامل، مش من حساب المورد','For the worker, not part of the supplier\'s bill')}">${L('إكرامية','Tip')}<input type="number" step="any" min="0" data-gt2="${gi}" value="${+d.tip?.[g.sup] || ''}" placeholder="0"></label>
        <label>${L('اتدفع دلوقتي','Paid now')}<input type="number" step="any" min="0" data-gp="${gi}" value="${paidOf(g)}"></label>
        ${d.paidEdit[g.sup] ? `<button class="btn alt sm" data-gpa="${gi}">${L('ادفع الحساب كله','Pay it all')}</button>` : ''}<span class="muted" data-gr="${gi}"></span></div>
    </div>`).join('') : `<div class="empty muted">${L('دوّر على صنف فوق عشان تضيفه. لو الأصناف من أكتر من مورد، كل مورد هيظهر في جزء لوحده بحسابه.','Search for an item above to add it. Items from different suppliers show in separate parts, each with its own total.')}</div>`;
    G.querySelectorAll('[data-gs]').forEach(sel => sel.onchange = () => { const g = gs[+sel.dataset.gs]; g.rows.forEach(r => r.sup = sel.value); d.lastSup = sel.value || d.lastSup; draw(); });
    G.querySelectorAll('[data-md]').forEach(b => b.onclick = async () => { const r = d.items[+b.dataset.md]; const p = prodById(r.product_id), mv = b.dataset.mv; if (r.mode === mv) return;
      if (isLiquid(p.unit) && mv !== 'kg'){ const k = await needPack(p, mv, r.size); if (!k) return; r.size = +k.size; } else if (!(await needSize(p, mv))) return;
      r.mode = mv; r.cost = lineCost(r); draw(); });
    G.querySelectorAll('[data-ps]').forEach(s => s.onchange = async () => { const r = d.items[+s.dataset.ps], k = await needPack(prodById(r.product_id), r.mode, s.value === 'new' ? null : +s.value); if (k){ r.size = +k.size; r.cost = lineCost(r); } draw(); });
    G.querySelectorAll('[data-q]').forEach(inp => inp.oninput = () => { d.items[+inp.dataset.q].qty = inp.value === '' ? null : +inp.value; totals(); });
    G.querySelectorAll('[data-exo]').forEach(b => b.onclick = () => { d.items[+b.dataset.exo].expOpen = true; draw(); G.querySelector(`[data-ex="${b.dataset.exo}"]`)?.focus(); });
    // the same item at another price (candy: 12 kg at 155, 15 kg at 170): each line keeps its own cost
    G.querySelectorAll('[data-two]').forEach(b => b.onclick = () => { const i = +b.dataset.two, n = { ...d.items[i], qty: null, cost: null, exp: undefined, expOpen: false }; d.items.splice(i + 1, 0, n); hot = n; draw(); G.querySelector(`[data-q="${i + 1}"]`).focus(); });
    // Enter goes: how many → price → back to the search box
    G.querySelectorAll('[data-q]').forEach(inp => inp.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); const c = G.querySelector(`[data-c="${inp.dataset.q}"]`); c.focus(); c.select(); } });
    G.querySelectorAll('[data-c]').forEach(inp => inp.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); box.querySelector('#puAdd').focus(); } });
    G.querySelectorAll('[data-ex]').forEach(inp => inp.onchange = () => { d.items[+inp.dataset.ex].exp = inp.value || null; save(); });
    G.querySelectorAll('[data-c]').forEach(inp => inp.oninput = () => { d.items[+inp.dataset.c].cost = inp.value === '' ? null : +inp.value; totals(); });
    G.querySelectorAll('[data-gp]').forEach(inp => inp.oninput = () => { const g = gs[+inp.dataset.gp]; d.paidEdit[g.sup] = true; d.paid[g.sup] = +inp.value || 0; totals(); });
    G.querySelectorAll('[data-gd]').forEach(inp => inp.oninput = () => { (d.disc ||= {})[gs[+inp.dataset.gd].sup] = +inp.value || 0; totals(); });
    G.querySelectorAll('[data-gt2]').forEach(inp => inp.oninput = () => { (d.tip ||= {})[gs[+inp.dataset.gt2].sup] = +inp.value || 0; totals(); });
    G.querySelectorAll('[data-gm]').forEach(b => b.onclick = () => { const g = gs[+b.dataset.gm]; (d.meth ||= {})[g.sup] = b.dataset.mv; draw(); });
    G.querySelectorAll('[data-gpa]').forEach(b => b.onclick = () => { const g = gs[+b.dataset.gpa]; delete d.paidEdit[g.sup]; delete d.paid[g.sup]; draw(); });
    G.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { d.items.splice(+b.dataset.del, 1); draw(); });
    totals();
  };
  box.querySelector('#puDef').onchange = e => { d.lastSup = e.target.value; save(); };
  box.querySelector('#puDate').onchange = e => { d.date = e.target.value; save(); };
  itemPicker(box.querySelector('#puAdd'), { filter: p => p.track_stock || p.is_ingredient, onPick: p => {
    const sup = p.supplier_id || d.lastSup || '';
    // a liquid picked again takes its next size, so 1 L and 1.5 L can come in the same delivery
    const mine = d.items.filter(r => r.product_id === p.id), ks = packsOf(p), free = ks.find(k => !mine.some(r => +r.size === +k.size));
    if (mine.length && !free){ hot = mine.at(-1); hot.qty = (+hot.qty || 0) + 1; }
    else { let mode = startMode(p); if (free && !packLitres(free, mode === 'kg' ? 'pack' : mode)) mode = packLitres(free, 'box') ? 'box' : 'pack';
      const r = { product_id: p.id, sup, mode, qty: 1, ...(free ? { size: +free.size } : {}) }; r.cost = lineCost(r); d.items.push(r); hot = r; }
    draw(); G.querySelector('.pu-line.hot')?.scrollIntoView({ block: 'nearest' }); } });
  box.querySelector('#puSave').onclick = async () => {
    const gs = groups();
    if (!gs.length) return toast(L('ضيف أصناف الأول','Add items first'), true);
    if (gs.some(g => !g.sup)) return toast(L('اختار المورد للأصناف اللي ملهاش مورد','Pick a supplier for the items with none'), true);
    if (d.items.some(r => !(+r.qty > 0))) return toast(L('في صنف كميته فاضية','An item has no quantity'), true);
    const btn = box.querySelector('#puSave'); btn.disabled = true;
    const at = d.date && d.date !== localDate() ? new Date(d.date + 'T12:00:00').toISOString() : new Date().toISOString();
    let grand = 0;
    for (const g of gs){
      const items = g.rows.map(r => { const p = prodById(r.product_id), q = +r.qty || 0, c = +r.cost || 0, n = litres(r), one = c / n, k = sizeOf(r);
        return { product_id: r.product_id, unit: r.mode, cartons: r.mode === 'carton' ? q : 0, boxes: r.mode === 'box' ? q : 0, pieces: ['carton', 'box'].includes(r.mode) ? 0 : q,
          unit_cost: one, carton_cost: r2(one * (ppcOf(p) || 1)), line_total: r2(q * c), ...(k && r.mode !== 'kg' ? { total: r3(q * n), pack_size: +k.size } : {}), ...(r.exp ? { expires_on: r.exp } : {}) }; });
      const { data, error } = await sb.rpc('record_purchase', { p: { id: uuid(), supplier_id: g.sup, items, discount: discOf(g), tip: Math.max(0, +d.tip?.[g.sup] || 0), paid: paidOf(g), paid_method: d.meth?.[g.sup] || 'cash', staff_id: S.user.id, created_at: at } });
      if (error){ btn.disabled = false; d.items = d.items.filter(r => !gs.slice(0, gs.indexOf(g)).some(x => x.sup === r.sup)); save(); draw(); return toast(error.message, true); }
      for (const r of g.rows){ const p = prodById(r.product_id), l = packsOf(p); if (l.length > 1 && +l[0].size !== +r.size && sizeOf(r)) await savePacks(p, [sizeOf(r), ...l.filter(k => +k.size !== +r.size)], true); }   // the size bought last is the one the buy list uses
      grand += +data.total; logAct('purchase', { supplier: supName(g.sup), total: data.total, paid: paidOf(g), method: d.meth?.[g.sup] || 'cash' });
    }
    store.set('purDraft', { v: 2, date: '', items: [], paid: {}, paidEdit: {}, meth: {}, disc: {}, tip: {}, lastSup: d.lastSup });
    await refreshData(); toast(`${t('saved')} · ${money(grand)}`); viewPurchases($('#view'));
  };
  draw();
}

// one bought line in words: "5 boxes 1.5 Litre"
const boughtTxt = i => { const p = prodById(i.product_id); return [[i.cartons, 'carton'], [i.boxes, 'box'], [i.pieces, +i.pack_size ? 'pack' : 'piece']].filter(x => +x[0]).map(x => `${+x[0]} ${+i.pack_size ? packFull(p, x[1], i.pack_size) : packName(p, x[1])}`).join(' + '); };
const puPic = p => p?.image_url ? `<img class="pu-pic" loading="lazy" alt="" src="${esc(p.image_url)}" onerror="this.style.visibility='hidden'">` : `<span class="pu-pic">${esc((pName(p) || '?').trim().slice(0, 1))}</span>`;
async function purList(box, openId, old){   // old = the delivery window on screen; it is swapped for the new one when that is ready
  box.innerHTML = '…';
  const { data, error } = await sb.from('purchases').select('*, purchase_items(id,product_id,cartons,boxes,pieces,pack_size,total_pieces,line_total,expires_on,removed), supplier_payments(amount,method)').order('created_at', { ascending:false }).limit(200);
  if (error){ old?.close(); return box.textContent = t('offline'); }
  const sup = p => S.suppliers.find(s => s.id === p.supplier_id)?.name || L('من غير مورد','No supplier'), dead = p => p.status === 'cancelled';
  const day = p => localDate(new Date(p.created_at)), hhmm = p => { const x = new Date(p.created_at).toTimeString().slice(0, 5); return x === '12:00' ? '' : fmt12(x); };   // a delivery typed in for a past day has no real time
  const paid = p => r2(sum(p.supplier_payments || [], x => +x.amount)), left = p => dead(p) || !p.supplier_payments ? 0 : r2(+p.total - paid(p));
  const tags = p => dead(p) ? `<span class="tag red">${L('ملغي','Cancelled')}</span>` : `${(p.supplier_payments ? p.supplier_payments.some(x => x.method === 'instapay') : p.paid_method === 'instapay') ? '<span class="tag blue">InstaPay</span> ' : ''}${left(p) > 0 ? `<span class="tag orange">${L('باقي','Left')} ${money(left(p))}</span>` : `<span class="tag green">${L('مدفوع','Paid')}</span>`}`;
  const many = n => n === 1 ? 'استلام واحد' : n === 2 ? 'استلامين' : `${n} ${n < 11 ? 'استلامات' : 'استلام'}`;
  const days = [...new Set(data.map(day))], gone = data.filter(dead);
  const dayTxt = d => d === localDate() ? L('النهارده','Today') : new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  box.innerHTML = (gone.length ? `<div class="row" style="margin-bottom:8px"><span class="grow"></span><button class="btn alt sm" id="plWipe">${L(`امسح كل الملغي (${gone.length})`, `Delete all cancelled (${gone.length})`)}</button></div>` : '') + (days.map(d => {
    const list = data.filter(p => day(p) === d), live = list.filter(p => !dead(p)), twice = [...new Set(live.map(p => p.supplier_id))].filter(s => s && live.filter(p => p.supplier_id === s).length > 1);
    return `<div class="pl-day"><b>${dayTxt(d)}</b><span class="muted">${L(many(live.length), `${live.length} ${live.length === 1 ? 'delivery' : 'deliveries'}`)}</span><span class="grow"></span><b class="num">${money(r2(sum(live, p => +p.total)))}</b></div>
      ${twice.map(s => { const l = live.filter(p => p.supplier_id === s); return `<div class="pl-join"><span>${L(`${many(l.length)} من ${esc(sup(l[0]))} في نفس اليوم`, `${l.length} deliveries from ${esc(sup(l[0]))} on the same day`)}</span><button class="btn sm" data-join="${l.map(p => p.id).join(',')}">${L('ادمجهم في واحد','Join into one')}</button></div>`; }).join('')}
      ${list.map(p => { const it = p.purchase_items.filter(i => !i.removed), names = it.slice(0, 3).map(i => esc(pName(prodById(i.product_id)) || '?')).join(L('، ',', '));
        return `<button class="pl-card ${dead(p) ? 'dead' : ''}" data-open="${p.id}"><span class="pl-pics">${it.slice(0, 4).map(i => puPic(prodById(i.product_id))).join('')}</span>
          <span class="pl-main"><b>${esc(sup(p))}</b><small class="muted">${it.length} ${L('صنف','items')} · ${names}${it.length > 3 ? ` +${it.length - 3}` : ''}</small></span>
          <span class="muted pl-time">${hhmm(p)}</span><span class="pl-tags">${tags(p)}</span><b class="num pl-tot">${money(p.total)}</b></button>`; }).join('')}`; }).join('') || `<div class="empty muted">${L('لسه مفيش استلامات.','No deliveries yet.')}</div>`);
  const wipe = async ids => { const { error } = await sb.rpc('delete_cancelled_purchases', { ids }); if (error){ toast(error.message, true); return false; } logAct('purchase_delete', { n: ids.length }); toast(t('saved')); purList(box); return true; };
  const redo = async (id, old) => { await refreshData().catch(() => {}); purList(box, id, old); };
  const open = p => {
    const act = async (btn, fn, args, log) => { btn.disabled = true; const { error } = await sb.rpc(fn, args); if (error){ btn.disabled = false; return toast(error.message, true); } logAct(log, { supplier: sup(p), ...args }); toast(t('saved')); redo(p.id, m); };
    const items = p.purchase_items.filter(i => !i.removed), sumIt = r2(sum(items, i => +i.line_total));
    const m = modal(`<h3>${esc(sup(p))}</h3><div class="row" style="gap:8px;margin-bottom:10px"><span class="muted">${dayTxt(day(p))}${hhmm(p) ? ` · ${hhmm(p)}` : ''} · ${items.length} ${L('صنف','items')}</span>${tags(p)}</div>
      <div class="scroll pl-det"><table><thead><tr><th></th><th>${t('name')}</th><th>${L('اشتريت','Bought')}</th><th>${L('سعر الواحدة','Price of one')}</th><th>${L('دخل المخزون','Into stock')}</th><th>${t('total')}</th>${dead(p) ? '' : '<th></th>'}</tr></thead><tbody>
      ${p.purchase_items.map(i => { const x = prodById(i.product_id), n = (+i.cartons || 0) + (+i.boxes || 0) + (+i.pieces || 0), tot = +i.total_pieces;
        return `<tr class="${i.removed ? 'pl-off' : ''}"><td>${puPic(x)}</td><td><b>${esc(pName(x) || '?')}</b>${i.expires_on ? `<div class="muted" style="font-size:12px">${L('صلاحية','Expires')} ${esc(i.expires_on)}</div>` : ''}</td><td>${boughtTxt(i)}</td>
          <td class="num">${n ? money(r2(+i.line_total / n)) : ''}${tot && Math.abs(tot - n) > 1e-6 ? `<div class="muted" style="font-size:12px">${packName(x, 'piece')} ${money(r2(+i.line_total / tot))}</div>` : ''}</td>
          <td class="num">${tot ? `${r3(tot)} ${packName(x, 'piece')}` : ''}</td><td class="num"><b>${money(i.line_total)}</b></td>${dead(p) ? '' : `<td>${i.removed ? `<button class="btn sm" data-on="${i.id}">${L('رجّعه','Put back')}</button>` : items.length > 1 ? `<button class="btn alt sm" data-off="${i.id}" title="${L('شيل الصنف ده من الاستلام','Take this item off the delivery')}">✕</button>` : ''}</td>`}</tr>`; }).join('')}</tbody></table></div>
      <div class="pl-sum">${+p.discount || !dead(p) ? `<div><span class="muted">${L('الأصناف','Items')}</span><b class="num">${money(sumIt)}</b></div><div><span class="muted">${L('خصم','Discount')}</span>${dead(p) ? `<b class="num">${money(p.discount)}</b>` : `<button class="pl-disc num" data-disc>${money(+p.discount || 0)} ✎</button>`}</div>` : ''}<div><span class="muted">${t('total')}</span><b class="num">${money(p.total)}</b></div>${p.supplier_payments && !dead(p) ? `<div><span class="muted">${L('اتدفع','Paid')}</span><b class="num">${money(paid(p))}</b></div><div><span class="muted">${L('باقي','Left')}</span><b class="num ${left(p) > 0 ? 'down' : ''}">${money(Math.max(0, left(p)))}</b></div>` : ''}${+p.tip || !dead(p) ? `<div><span class="muted">${L('إكرامية','Tip')}</span>${dead(p) ? `<b class="num">${money(p.tip)}</b>` : `<button class="pl-disc num" data-tip>${money(+p.tip || 0)} ✎</button>`}</div>` : ''}</div>
      ${p.note ? `<p class="muted">${esc(p.note)}</p>` : ''}
      <div class="foot">${dead(p) ? `<button class="btn danger" data-wipe style="margin-inline-end:auto">${L('امسحه خالص','Delete for good')}</button><button class="btn alt" data-back>${L('رجّع الاستلام','Bring it back')}</button>` : `<button class="btn alt" data-cx style="margin-inline-end:auto">${L('إلغاء الاستلام','Cancel delivery')}</button>`}<button class="btn" data-x>${L('قفل','Close')}</button></div>`, { wide: true });
    m.el.querySelector('[data-x]').onclick = () => m.close();
    m.el.querySelectorAll('[data-off]').forEach(b => b.onclick = () => act(b, 'toggle_purchase_item', { item_id: +b.dataset.off, off: true }, 'purchase_item_off'));
    m.el.querySelectorAll('[data-on]').forEach(b => b.onclick = () => act(b, 'toggle_purchase_item', { item_id: +b.dataset.on, off: false }, 'purchase_item_on'));
    const bk = m.el.querySelector('[data-back]'), dc = m.el.querySelector('[data-disc]');
    if (bk) bk.onclick = () => act(bk, 'restore_purchase', { pid: p.id }, 'purchase_restore');
    if (dc) dc.onclick = async () => { const n = await askNumber(L('الخصم على الفاتورة كام؟','How much is the discount on the invoice?'), { value: +p.discount || '' }); if (n == null) return;
      if (n < 0 || n > sumIt) return toast(L('الخصم أكبر من الفاتورة','The discount is more than the invoice'), true); act(dc, 'set_purchase_discount', { pid: p.id, amount: r2(n) }, 'purchase_discount'); };
    const tp = m.el.querySelector('[data-tip]');
    if (tp) tp.onclick = async () => { const n = await askNumber(L('الإكرامية كام؟','How much was the tip?'), { value: +p.tip || '' }); if (n == null || n < 0) return;
      const { error } = await sb.from('purchases').update({ tip: r2(n) }).eq('id', p.id); if (error) return toast(error.message, true); logAct('purchase_tip', { supplier: sup(p), amount: r2(n) }); toast(t('saved')); redo(p.id, m); };
    const cx = m.el.querySelector('[data-cx]'), wp = m.el.querySelector('[data-wipe]');
    if (cx) cx.onclick = async () => {
      if (!(await confirmBox(L('إلغاء الاستلام ده؟ البضاعة هتطلع من المخزون ومش هتتحسب دين. تقدر ترجّعه بعدين.','Cancel this delivery? Its stock comes out and it no longer counts as debt. You can bring it back later.'), L('إلغاء الاستلام','Cancel delivery')))) return;
      const { error } = await sb.rpc('cancel_purchase', { pid: p.id }); if (error) return toast(error.message, true);
      logAct('purchase_cancel', { id: p.id }); m.close(); redo();
    };
    if (wp) wp.onclick = async () => { if (await confirmBox(L('تمسح الاستلام الملغي ده خالص؟ مش هيرجع تاني. المخزون مش هيتغير.','Delete this cancelled delivery for good? It can\'t be undone. Stock does not change.'), t('delete')) && await wipe([p.id])) m.close(); };
  };
  old?.close(); if (openId){ const p = data.find(x => x.id === openId); if (p) open(p); }
  $$('[data-open]', box).forEach(b => b.onclick = () => open(data.find(p => p.id === b.dataset.open)));
  $$('[data-join]', box).forEach(b => b.onclick = async () => { const ids = b.dataset.join.split(','), l = data.filter(p => ids.includes(p.id));
    if (!(await confirmBox(L(`تدمج ${many(ids.length)} من ${sup(l[0])} في استلام واحد بـ ${money(r2(sum(l, p => +p.total)))}؟ المخزون والحساب مش هيتغيروا.`, `Join ${ids.length} deliveries from ${sup(l[0])} into one of ${money(r2(sum(l, p => +p.total)))}? Stock and what you owe don't change.`), L('ادمجهم','Join')))) return;
    b.disabled = true; const { error } = await sb.rpc('merge_purchases', { ids }); if (error){ b.disabled = false; return toast(error.message, true); }
    logAct('purchase_join', { supplier: sup(l[0]), n: ids.length }); toast(t('saved')); purList(box); });
  if (gone.length) $('#plWipe').onclick = async () => { if (await confirmBox(L(`تمسح ${gone.length} استلام ملغي خالص؟ مش هيرجعوا تاني. المخزون مش هيتغير.`, `Delete ${gone.length} cancelled deliveries for good? This can't be undone. Stock does not change.`), t('delete'))) wipe(gone.map(p => p.id)); };
}

async function purDebt(box){
  box.innerHTML = '…';
  const { data, error } = await sb.from('supplier_debt').select('*').order('owed', { ascending:false });
  if (error) return box.textContent = t('offline');
  box.innerHTML = `<p class="muted">${L('الاستلامات الملغية مش محسوبة.','Cancelled deliveries are not counted.')}</p><table><thead><tr><th>${t('supplier')}</th><th>${L('اشترينا','Bought')}</th><th>${L('دفعنا','Paid')}</th><th>${L('مرتجع','Returned')}</th><th>${L('علينا','We owe')}</th><th></th></tr></thead><tbody>
    ${data.map(s => `<tr><td>${esc(s.name)}</td><td class="num">${money(s.purchased)}</td><td class="num">${money(s.paid)}</td><td class="num">${money(s.returned)}</td>
      <td class="num"><b class="${+s.owed > 0 ? 'down' : ''}">${money(s.owed)}</b></td><td><button class="btn alt sm" data-pay="${s.supplier_id}">${L('سداد','Pay')}</button></td></tr>`).join('')}</tbody></table>`;
  $$('[data-pay]', box).forEach(b => b.onclick = () => {
    const row = data.find(s => s.supplier_id === b.dataset.pay); let meth = 'cash';
    const m = modal(`<h3>${L('سداد لـ','Pay')} ${esc(row?.name || '')}</h3>
      <p class="muted">${L('عليك','You owe')} <b>${money(row?.owed || 0)}</b></p>
      <label>${t('amount')}<input id="spA" type="number" step="any" value="${+row?.owed > 0 ? r2(row.owed) : ''}"></label>
      <label>${L('اليوم','Day')}<input id="spD" type="date" value="${localDate()}" max="${localDate()}"></label>
      <div class="muted" style="font-size:12px;margin:6px 0 3px">${L('اتدفع بـ','Paid by')}</div>
      <div class="seg3" id="spM"><button data-m="cash" class="on">${L('كاش','Cash')}</button><button data-m="instapay">InstaPay</button></div>
      <div class="muted" id="spF" style="margin-top:6px"></div><label style="margin-top:8px">${L('ملاحظات','Notes')}<input id="spN"></label>
      <div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`);
    const fee = () => { const v = +$('#spA').value; $('#spF').textContent = meth === 'instapay' && v > 0 ? feeNote(v) : ''; }; $('#spA').oninput = fee;
    $$('#spM button', m.el).forEach(x => x.onclick = () => { meth = x.dataset.m; $$('#spM button', m.el).forEach(y => y.classList.toggle('on', y === x)); fee(); });
    m.el.querySelector('[data-x]').onclick = () => m.close();
    m.el.querySelector('[data-ok]').onclick = async () => {
      const n = +$('#spA').value, day = $('#spD').value || localDate(); if (!(n > 0)) return toast(L('اكتب المبلغ','Enter the amount'), true);
      const at = day === localDate() ? new Date() : new Date(day + 'T12:00:00');
      const { error } = await sb.from('supplier_payments').insert({ supplier_id: b.dataset.pay, amount: n, note: $('#spN').value.trim() || 'payment', method: meth, paid_on: day, created_at: at.toISOString() });
      if (error) return toast(error.message, true);
      logAct('supplier_payment', { supplier: row?.name, amount: n, method: meth, day }); m.close(); toast(t('saved')); purDebt(box);
    };
  });
}

function supReturn(box){
  const d = { supplier_id: '', items: [] };
  box.innerHTML = `<p class="muted">${L('بضاعة منتهية أو تالفة راجعة للمورد: بتطلع من المخزون وبتتخصم من حسابه.','Expired or damaged goods going back: they leave stock and come off what you owe.')}</p>
    <div class="row" style="margin-bottom:10px"><label class="grow">${t('supplier')}<select id="srSup"><option value="">—</option>${S.suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></label>
    <label class="grow">${L('أضف صنف','Add item')}<input id="srAdd"></label></div>
    <div id="srRows"></div><div class="row" style="margin-top:12px"><label style="width:200px">${L('الخصم من الحساب','Credit')}<input id="srCredit" type="number"></label>
    <button class="btn ok" id="srSave" style="align-self:end">${t('save')}</button></div>`;
  const credit = () => r2(d.items.reduce((a, r) => a + (+r.qty || 0) * (+r.unit_cost || 0), 0));
  const draw = full => { if (full) itemPickerRows(box.querySelector('#srRows'), d.items, [{ key:'qty', label:L('الكمية (قطع)','Qty (pieces)') }, { key:'unit_cost', label:L('تكلفة القطعة','Cost per piece') }], draw); box.querySelector('#srCredit').value = credit(); };
  box.querySelector('#srSup').onchange = e => d.supplier_id = e.target.value;
  itemPicker(box.querySelector('#srAdd'), { filter: p => p.track_stock, onPick: p => {
    const ex = d.items.find(r => r.product_id === p.id); if (ex) ex.qty = (+ex.qty || 0) + 1; else d.items.push({ product_id: p.id, qty: 1, unit_cost: +p.cost });
    if (!d.supplier_id && p.supplier_id){ d.supplier_id = p.supplier_id; box.querySelector('#srSup').value = p.supplier_id; } draw(true); } });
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
