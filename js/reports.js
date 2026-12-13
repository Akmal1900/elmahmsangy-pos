/* Reports: owner dashboard, hours & weekdays, profit by item and category. */
const repTab = { tab: 'dash', from: localDate(addDays(new Date(), -29)), to: localDate() };

async function salesRange(from, to){
  return fetchAll('sales', 'id,created_at,kind,payment,total,discount', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString()));
}
async function itemsRange(from, to){
  return fetchAll('sale_items', 'product_id,name,qty,unit_cost,line_total,sales!inner(created_at)', q => q.gte('sales.created_at', from.toISOString()).lt('sales.created_at', to.toISOString()));
}
const bars = (rows, fmt = money) => { const max = Math.max(1, ...rows.map(r => r.v)); return `<div class="bars">${rows.map(r => `<div class="bar"><span>${esc(r.k)}</span><div class="b"><i style="width:${Math.max(0, r.v) / max * 100}%"></i></div><span class="num">${fmt(r.v)}</span></div>`).join('')}</div>`; };

function viewReports(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  const tabs = [['dash', L('النهارده','Today')], ['time', L('الساعات والأيام','Hours & days')], ['profit', L('الربح','Profit')]];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${repTab.tab===k?'on':''}">${n}</button>`).join('')}</div><div id="rpBody">…</div>`;
  $$('.tabs button', el).forEach(b => b.onclick = () => { repTab.tab = b.dataset.t; viewReports(el); });
  ({ dash: repDash, time: repTime, profit: repProfit })[repTab.tab]($('#rpBody')).catch(e => { $('#rpBody').textContent = t('offline') + ' — ' + e.message; });
}

async function repDash(box){
  const now = new Date(), t0 = startOfDay(now), w0 = addDays(t0, -7);
  const wNow = addDays(now, -7);   // same time last week
  const [today, lastW, items] = await Promise.all([salesRange(t0, addDays(t0, 1)), salesRange(w0, wNow), itemsRange(t0, addDays(t0, 1))]);
  const tot = a => r2(a.reduce((s, x) => s + +x.total, 0));
  const nT = tot(today), nW = tot(lastW), cT = today.filter(s => s.kind === 'sale').length, cW = lastW.filter(s => s.kind === 'sale').length;
  const pct = (a, b) => b ? Math.round((a - b) / b * 100) : null;
  const delta = (a, b) => { const p = pct(a, b); return p == null ? '' : `<div class="d ${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}% ${L('عن نفس الوقت الأسبوع اللي فات','vs same time last week')}</div>`; };
  const profit = r2(items.reduce((a, i) => a + +i.line_total - +i.qty * +i.unit_cost, 0));
  const by = {}; for (const i of items) if (i.product_id && +i.qty > 0){ const k = i.product_id; (by[k] ||= { k: pName(prodById(k)) || i.name, v: 0, q: 0 }); by[k].v += +i.line_total; by[k].q += +i.qty; }
  const top = Object.values(by).sort((a, b) => b.v - a.v).slice(0, 10);
  const hours = Array.from({ length: 24 }, (_, h) => ({ k: `${h}:00`, v: tot(today.filter(s => new Date(s.created_at).getHours() === h)) })).filter(r => r.v);
  box.innerHTML = `<h2>${money(nT)} ${L('النهارده لحد دلوقتي','so far today')}</h2><div class="kpis">
    <div class="kpi"><div class="k">${L('صافي المبيعات','Net sales')}</div><div class="v num">${money(nT)}</div>${delta(nT, nW)}</div>
    <div class="kpi"><div class="k">${L('عدد الفواتير','Receipts')}</div><div class="v num">${cT}</div>${delta(cT, cW)}</div>
    <div class="kpi"><div class="k">${L('متوسط الفاتورة','Average receipt')}</div><div class="v num">${money(cT ? nT / cT : 0)}</div></div>
    <div class="kpi"><div class="k">${L('ربح تقريبي','Approx. profit')}</div><div class="v num">${money(profit)}</div></div>
    <div class="kpi"><div class="k">${L('إنستاباي','InstaPay')}</div><div class="v num">${money(tot(today.filter(s => s.payment === 'instapay')))}</div></div></div>
    <div class="grid2"><div class="section"><h3>${L('الأكثر مبيعاً النهارده','Top items today')}</h3>${top.length ? bars(top) : `<p class="muted">—</p>`}</div>
    <div class="section"><h3>${L('المبيعات بالساعة','Sales by hour')}</h3>${hours.length ? bars(hours) : `<p class="muted">—</p>`}</div></div>
    <p class="muted">${L('افتح نفس الرابط من موبايلك وسجل دخول بحساب المالك عشان تتابع من أي مكان.','Open the same link on your phone and sign in as owner to follow from anywhere.')}</p>`;
}

function rangePicker(box, run){
  box.innerHTML = `<div class="row" style="margin-bottom:12px"><label>${L('من','From')}<input type="date" id="rgF" value="${repTab.from}"></label><label>${L('إلى','To')}<input type="date" id="rgT" value="${repTab.to}"></label>
    <button class="btn" id="rgGo" style="align-self:end">${L('اعرض','Show')}</button><button class="btn alt" id="rgCsv" style="align-self:end">CSV</button></div><div id="rgOut">…</div>`;
  const go = () => { repTab.from = $('#rgF').value; repTab.to = $('#rgT').value; run(startOfDay(new Date(repTab.from)), addDays(startOfDay(new Date(repTab.to)), 1), $('#rgOut')).catch(e => $('#rgOut').textContent = e.message); };
  $('#rgGo').onclick = go; go();
}

async function repTime(box){
  rangePicker(box, async (from, to, out) => {
    const sales = (await salesRange(from, to)).filter(s => s.kind !== 'return');
    const days = L('الأحد,الاتنين,التلات,الأربع,الخميس,الجمعة,السبت','Sun,Mon,Tue,Wed,Thu,Fri,Sat').split(',');
    const nDays = {}; for (let d = new Date(from); d < to; d = addDays(d, 1)) nDays[d.getDay()] = (nDays[d.getDay()] || 0) + 1;
    const byDay = days.map((k, i) => ({ k, v: r2(sales.filter(s => new Date(s.created_at).getDay() === i).reduce((a, s) => a + +s.total, 0) / (nDays[i] || 1)) }));
    const totalDays = Math.max(1, Math.round((to - from) / 864e5));
    const byHour = Array.from({ length: 24 }, (_, h) => ({ k: `${h}:00`, v: r2(sales.filter(s => new Date(s.created_at).getHours() === h).reduce((a, s) => a + +s.total, 0) / totalDays) })).filter(r => r.v);
    const best = [...byDay].sort((a, b) => b.v - a.v)[0];
    out.innerHTML = `<h3>${L('أحسن يوم','Best day')}: ${best ? esc(best.k) : '—'}</h3><div class="grid2"><div class="section"><h3>${L('متوسط المبيعات لكل يوم في الأسبوع','Average sales per weekday')}</h3>${bars(byDay)}</div>
      <div class="section"><h3>${L('متوسط المبيعات لكل ساعة','Average sales per hour')}</h3>${bars(byHour)}</div></div>`;
    $('#rgCsv').onclick = () => downloadFile(`by-hour-weekday-${repTab.from}-${repTab.to}.csv`, [csvRow(['type','key','avg_sales'])].concat(byDay.map(r => csvRow(['weekday', r.k, r.v])), byHour.map(r => csvRow(['hour', r.k, r.v]))).join('\n'));
  });
}

async function repProfit(box){
  rangePicker(box, async (from, to, out) => {
    const items = await itemsRange(from, to);
    const by = {}, byCat = {}; let noCost = new Set();
    for (const i of items){
      const p = prodById(i.product_id);
      const k = i.product_id || i.name;
      const o = by[k] ||= { name: p ? pName(p) : i.name, qty: 0, sales: 0, cost: 0 };
      o.qty += +i.qty; o.sales += +i.line_total; o.cost += +i.qty * +i.unit_cost;
      if (p && !(+i.unit_cost) && +i.qty > 0) noCost.add(pName(p));
      const cn = p ? catName(S.categories.find(c => c.id === p.category_id)) || L('بدون قسم','No category') : L('خصومات وعروض','Discounts');
      const c = byCat[cn] ||= { sales: 0, cost: 0 }; c.sales += +i.line_total; c.cost += +i.qty * +i.unit_cost;
    }
    const rows = Object.values(by).map(o => ({ ...o, profit: o.sales - o.cost, margin: o.sales ? (o.sales - o.cost) / o.sales * 100 : 0 })).sort((a, b) => b.profit - a.profit);
    const tS = rows.reduce((a, r) => a + r.sales, 0), tP = rows.reduce((a, r) => a + r.profit, 0);
    out.innerHTML = `<div class="kpis"><div class="kpi"><div class="k">${L('المبيعات','Sales')}</div><div class="v num">${money(tS)}</div></div>
      <div class="kpi"><div class="k">${L('الربح','Profit')}</div><div class="v num">${money(tP)}</div></div><div class="kpi"><div class="k">${L('نسبة الربح','Margin')}</div><div class="v num">${tS ? Math.round(tP / tS * 100) : 0}%</div></div></div>
      ${noCost.size ? `<p class="tag red" style="padding:8px">${L('أصناف اتباعت من غير تكلفة، ربحها مش حقيقي: ','Items sold with no cost, so their profit is not real: ')}${esc([...noCost].slice(0, 12).join('، '))}${noCost.size > 12 ? '…' : ''}</p>` : ''}
      <div class="section"><h3>${L('الربح حسب القسم','Profit by category')}</h3>${bars(Object.entries(byCat).map(([k, c]) => ({ k, v: r2(c.sales - c.cost) })).sort((a, b) => b.v - a.v))}</div>
      <div class="section scroll"><h3>${L('الربح حسب الصنف','Profit by item')}</h3><table><thead><tr><th>${t('name')}</th><th>${L('الكمية','Qty')}</th><th>${L('المبيعات','Sales')}</th><th>${t('cost')}</th><th>${L('الربح','Profit')}</th><th>%</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(r.name)}</td><td class="num">${r2(r.qty)}</td><td class="num">${money(r.sales)}</td><td class="num">${money(r.cost)}</td><td class="num ${r.profit < 0 ? 'down' : ''}">${money(r.profit)}</td><td class="num">${Math.round(r.margin)}%</td></tr>`).join('')}</tbody></table></div>`;
    $('#rgCsv').onclick = () => downloadFile(`profit-${repTab.from}-${repTab.to}.csv`, [csvRow(['item','qty','sales','cost','profit','margin_pct'])].concat(rows.map(r => csvRow([r.name, r2(r.qty), r2(r.sales), r2(r.cost), r2(r.profit), Math.round(r.margin)]))).join('\n'));
  });
}

/* ---------- Sales: every receipt, and every shift with its cash count (manager web) ---------- */
const salesTab = { tab: 'receipts', day: localDate(), kind: 'all' };
function viewSales(el){
  el.className = 'view';
  const tabs = [['receipts', L('الفواتير','Receipts')], ['shifts', L('الورديات','Shifts')]];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${salesTab.tab===k?'on':''}">${n}</button>`).join('')}</div><div id="slBody">…</div>`;
  $$('.tabs button', el).forEach(b => b.onclick = () => { salesTab.tab = b.dataset.t; viewSales(el); });
  (salesTab.tab === 'receipts' ? salesReceipts : salesShifts)($('#slBody')).catch(e => { $('#slBody').textContent = t('offline') + ' — ' + e.message; });
}
const staffName = id => S.staff.find(s => s.id === id)?.name || '';
const kindTag = k => k === 'sale' ? `<span class="tag green">${L('بيع','Sale')}</span>` : k === 'return' ? `<span class="tag red">${L('مرتجع','Return')}</span>` : `<span class="tag orange">${L('استبدال','Exchange')}</span>`;

async function salesReceipts(box){
  box.innerHTML = `<div class="row" style="margin-bottom:12px"><label>${L('اليوم','Day')}<input type="date" id="sdDay" value="${salesTab.day}"></label>
    <label>${L('النوع','Type')}<select id="sdKind"><option value="all">${t('all')}</option><option value="sale">${L('بيع','Sale')}</option><option value="return">${L('مرتجع','Return')}</option><option value="exchange">${L('استبدال','Exchange')}</option></select></label>
    <button class="btn alt" id="sdCsv" style="align-self:end">${L('مبيعات اليوم بالصنف (CSV)','Day by item (CSV)')}</button></div>
    <div id="sdSum"></div><div id="sdList" class="scroll">…</div>`;
  $('#sdKind').value = salesTab.kind;
  const load = async () => {
    salesTab.day = $('#sdDay').value; salesTab.kind = $('#sdKind').value;
    const from = startOfDay(new Date(salesTab.day)), to = addDays(from, 1);
    daySummary($('#sdSum'), salesTab.day);
    const rows = await fetchAll('sales', 'id,bill_no,created_at,kind,payment,total,discount,staff_id,device,customer_id', q => {
      q = q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at', { ascending: false });
      return salesTab.kind === 'all' ? q : q.eq('kind', salesTab.kind);
    });
    $('#sdList').innerHTML = rows.length ? `<table><thead><tr><th>#</th><th>${L('الوقت','Time')}</th><th>${L('النوع','Type')}</th><th>${L('الكاشير','Cashier')}</th><th>${L('الجهاز','Till')}</th><th>${L('الدفع','Payment')}</th><th>${t('discount')}</th><th>${t('total')}</th></tr></thead><tbody>
      ${rows.map(s => `<tr class="click" data-s="${s.id}"><td class="num">${s.bill_no}</td><td>${new Date(s.created_at).toLocaleTimeString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { hour:'2-digit', minute:'2-digit' })}</td>
        <td>${kindTag(s.kind)}</td><td>${esc(staffName(s.staff_id))}</td><td>${esc(s.device || '')}</td><td>${s.payment === 'instapay' ? t('instapay') : t('cash')}</td>
        <td class="num">${+s.discount ? money(s.discount) : ''}</td><td class="num ${+s.total < 0 ? 'down' : ''}"><b>${money(s.total)}</b></td></tr>`).join('')}</tbody></table>`
      : `<p class="muted">${L('مفيش فواتير في اليوم ده.','No receipts that day.')}</p>`;
    $$('[data-s]', box).forEach(r => r.onclick = () => showReceipt(rows.find(s => s.id === r.dataset.s)));
  };
  $('#sdDay').onchange = load; $('#sdKind').onchange = load;
  $('#sdCsv').onclick = () => exportDaySales(salesTab.day).catch(e => toast(e.message, true));
  await load();
}

async function showReceipt(s){
  const { data, error } = await sb.from('sale_items').select('*').eq('sale_id', s.id).order('id');
  if (error) return toast(error.message, true);
  modal(`<h3>${L('فاتورة','Receipt')} #${s.bill_no} ${kindTag(s.kind)}</h3><div class="muted">${timeFmt(s.created_at)} · ${esc(staffName(s.staff_id))} · ${esc(s.device || '')}</div>
    <table><thead><tr><th>${L('الصنف','Item')}</th><th>${L('الكمية','Qty')}</th><th>${t('price')}</th><th>${t('discount')}</th><th>${t('total')}</th></tr></thead><tbody>
    ${data.map(i => `<tr><td>${esc(i.name)}${i.options ? ` <span class="muted">(${esc(Object.values(i.options).join('، '))})</span>` : ''}</td><td class="num">${r2(i.qty)}</td><td class="num">${money(i.unit_price)}</td>
      <td class="num">${+i.discount ? money(i.discount) : ''}</td><td class="num">${money(i.line_total)}</td></tr>`).join('')}</tbody></table>
    <div class="tot big"><span>${t('total')}</span><span class="num">${money(s.total)}</span></div>
    <div class="foot"><button class="btn alt" data-x>${t('close')}</button></div>`).el.querySelector('[data-x]').onclick = e => e.target.closest('.modal-bg').remove();
}

async function salesShifts(box){
  const rows = await fetchAll('shifts', '*', q => q.order('opened_at', { ascending: false }).limit(200));
  const fl = cashFloat();
  box.innerHTML = `<p class="muted">${L(`الأرقام من غير الـ ${fl} جنيه الثابتين في الدرج.`, `Figures leave out the fixed ${fl} EGP float.`)}</p>
    <table><thead><tr><th>${L('فتحت','Opened')}</th><th>${L('اتقفلت','Closed')}</th><th>${L('الكاشير','Cashier')}</th><th>${L('الجهاز','Till')}</th><th>${L('المفروض','Expected')}</th><th>${t('counted')}</th><th>${t('difference')}</th><th>${L('ملاحظة','Note')}</th></tr></thead><tbody>
    ${rows.map(s => { const exp = s.expected_cash != null ? +s.expected_cash - fl : null, cnt = s.counted_cash != null ? +s.counted_cash - fl : null, d = exp != null && cnt != null ? r2(cnt - exp) : null;
      return `<tr><td>${timeFmt(s.opened_at)}</td><td>${s.closed_at ? timeFmt(s.closed_at) : `<span class="tag green">${L('مفتوحة','Open')}</span>`}</td><td>${esc(staffName(s.staff_id))}</td><td>${esc(s.device || '')}</td>
        <td class="num">${exp != null ? money(exp) : ''}</td><td class="num">${cnt != null ? money(cnt) : ''}</td>
        <td class="num ${d < 0 ? 'down' : d > 0 ? 'up' : ''}">${d != null ? (d > 0 ? '+' : '') + money(d) : ''}</td><td>${esc(s.note || '')}</td></tr>`; }).join('')}</tbody></table>`;
}
