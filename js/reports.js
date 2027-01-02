/* Reports hub (manager web): clear cards in three groups, each opening its own report page
   with date presets, headline numbers, a sortable/searchable table and a CSV download. */
async function salesRange(from, to){
  return fetchAll('sales', 'id,bill_no,created_at,kind,payment,total,discount,staff_id,device', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString()));
}
/* Days where the owner typed the real cash or InstaPay over the till's number (InstaPay & cash sheet). */
async function diffsRange(from, to, salesIn){
  const d1 = localDate(from), d2 = localDate(new Date(to - 1));
  const { data: md, error } = await sb.from('money_days').select('day,insta_in,cash_in,note').gte('day', d1).lte('day', d2);
  if (error || !md) return [];
  const edited = md.filter(m => m.insta_in != null || m.cash_in != null); if (!edited.length) return [];
  const [sales, cash] = await Promise.all([salesIn || salesRange(from, to), cashRange(from, to)]);
  // "cash" here is the drawer: cash sales (after returns/exchanges) + other income − expenses, so a typed count compares like for like
  const till = {}; sales.forEach(s => { const d = localDate(new Date(s.created_at)), x = till[d] ||= { cash: 0, insta: 0 }; if (s.payment === 'instapay') x.insta += +s.total; else x.cash += +s.total; });
  cash.forEach(c => { const d = localDate(new Date(c.created_at)), x = till[d] ||= { cash: 0, insta: 0 }; if (c.kind === 'income') x.cash += +c.amount; else if (c.kind === 'expense') x.cash -= +c.amount; });
  return edited.map(m => { const t = till[m.day] || { cash: 0, insta: 0 };
    const cashReal = m.cash_in != null ? +m.cash_in : t.cash, instaReal = m.insta_in != null ? +m.insta_in : t.insta;
    return { day: m.day, note: m.note || '', cashTill: r2(t.cash), cashReal: r2(cashReal), dCash: r2(cashReal - t.cash), instaTill: r2(t.insta), instaReal: r2(instaReal), dInsta: r2(instaReal - t.insta) }; })
    .map(x => ({ ...x, dAll: r2(x.dCash + x.dInsta) })).filter(x => x.dCash || x.dInsta).sort((a, b) => a.day < b.day ? -1 : 1);
}
/* First day this system sold anything. InstaPay numbers imported for days before it are only for the balance: not a till difference, not profit. */
async function firstSaleDay(){
  if (firstSaleDay.v) return firstSaleDay.v;
  const { data, error } = await sb.from('sales').select('created_at').order('created_at').limit(1);
  if (error) throw error;
  if (!data.length) return '9999-12-31';
  return firstSaleDay.v = localDate(new Date(data[0].created_at));
}
async function realDiffs(from, to){ const d0 = await firstSaleDay(); return (await diffsRange(from, to)).filter(x => x.day >= d0); }
const hour12 = h => `${h % 12 || 12} ${h < 12 ? L('ص','am') : L('م','pm')}`;
const signed = v => `<span class="num ${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : ''}${money(v)}</span>`;

async function itemsRange(from, to){
  return fetchAll('sale_items', 'product_id,name,qty,unit_price,unit_cost,discount,line_total,sales!inner(created_at,kind,payment,staff_id)',
    q => q.gte('sales.created_at', from.toISOString()).lt('sales.created_at', to.toISOString()));
}
async function cashRange(from, to){
  return fetchAll('cash_entries', '*', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at', { ascending: false }));
}
async function movesRange(from, to, reason){
  return fetchAll('stock_moves', '*', q => { q = q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString()); return reason ? q.eq('reason', reason) : q; });
}
const bars = (rows, fmt = money) => { const max = Math.max(1, ...rows.map(r => Math.abs(r.v))); return `<div class="bars">${rows.map(r => `<div class="bar"><span>${esc(r.k)}</span><div class="b"><i style="width:${Math.max(0, r.v) / max * 100}%"></i></div><span class="num">${fmt(r.v)}</span></div>`).join('')}</div>`; };
const sum = (arr, f) => r2(arr.reduce((a, x) => a + (+f(x) || 0), 0));
const catOf = p => p ? catName(S.categories.find(c => c.id === p.category_id)) || L('بدون قسم','No category') : L('أخرى','Other');
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';

const RI = {
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  summary: '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="5" width="3" height="13"/>',
  items: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/>',
  cats: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  staff: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/>',
  ret: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  value: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  low: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  moves: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  dead: '<circle cx="12" cy="12" r="9"/><path d="M8 15h8M9 9h.01M15 9h.01"/>',
  pl: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
  exp: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6"/>',
  diff: '<path d="M7 4v16M3 8l4-4 4 4"/><path d="M17 20V4M13 16l4 4 4-4"/>',
  buy: '<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  waste: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
};

const REPORTS = [
  { id:'daily', g:'sales', i:'cash', t:['يومية الخزنة','Daily cash'], d:['الكاش في الدرج والإنستاباي والمرتجعات والمصروفات — ليوم أو لأي فترة','Cash in drawer, InstaPay, returns and expenses — for a day or any period'], run: repDaily },
  { id:'summary', g:'sales', i:'summary', t:['ملخص المبيعات','Sales summary'], d:['المبيعات يوم بيوم','Sales day by day'], run: repSummary },
  { id:'items', g:'sales', i:'items', t:['مبيعات الأصناف','Item sales'], d:['كل صنف: الكمية والمبيعات والربح','Every item: quantity, sales, profit'], run: repItems },
  { id:'cats', g:'sales', i:'cats', t:['مبيعات الأقسام','Category sales'], d:['المبيعات والربح لكل قسم','Sales and profit per category'], run: repCats },
  { id:'time', g:'sales', i:'time', t:['أوقات البيع','Busy times'], d:['أحسن ساعات وأيام في الأسبوع','Best hours and weekdays'], run: repTime },
  { id:'returns', g:'sales', i:'ret', t:['المرتجعات والاستبدال','Returns & exchanges'], d:['الأصناف اللي رجعت','Items that came back'], run: repReturns },
  { id:'value', g:'stock', i:'value', t:['قيمة المخزون','Stock value'], d:['المخزون الحالي بالتكلفة وبسعر البيع','Stock on hand at cost and at price'], range:'none', run: repValue },
  { id:'low', g:'stock', i:'low', t:['نواقص المخزون','Low & out of stock'], d:['اللي خلص أو تحت الحد الأدنى','Out of stock or below minimum'], range:'none', run: repLow },
  { id:'moves', g:'stock', i:'moves', t:['حركة المخزون','Stock movement'], d:['بيع، شراء، مرتجع، هالك، جرد لكل صنف','Sold, bought, returned, wasted, counted per item'], run: repMoves },
  { id:'expiry', g:'stock', i:'low', t:['الصلاحية','Expiry dates'], d:['البضاعة اللي صلاحيتها قربت تخلص','Stock that is close to its expiry date'], run: repExpiry },
  { id:'dead', g:'stock', i:'dead', t:['أصناف واقفة','Dead stock'], d:['مباعتش في الفترة دي','Not sold in the period'], run: repDead },
  { id:'pl', g:'money', i:'pl', t:['الأرباح والخسائر','Profit & loss'], d:['المبيعات − التكلفة − المصروفات − الهالك','Sales − cost − expenses − wastage'], run: repPL },
  { id:'diff', g:'money', i:'diff', t:['فرق الكاشير عن الحقيقي','Till vs actual'], d:['الأيام اللي الكاش أو الإنستاباي الحقيقي اختلف عن السيستم','Days the real cash or InstaPay was different from the system'], run: repDiff },
  { id:'exp', g:'money', i:'exp', t:['المصروفات والإيرادات','Expenses & income'], d:['كل مصروف وإيراد، وتضيف لأي يوم','Every expense and income — add for any day'], run: repExp },
  { id:'buy', g:'money', i:'buy', t:['المشتريات','Purchases'], d:['الاستلامات لكل مورد وحسابه','Deliveries per supplier and balance'], run: repBuy },
  { id:'nxdays', g:'nexchar', i:'summary', t:['مبيعات نكستشار يوم بيوم','Nexchar sales by day'], d:['مبيعات البرنامج القديم (للرجوع ليها بس)','Old system sales, for reference only'], run: repNxDays },
  { id:'nxitems', g:'nexchar', i:'items', t:['مبيعات نكستشار بالصنف','Nexchar sales by item'], d:['كل صنف اتباع كام في البرنامج القديم','How much of each item sold in the old system'], run: repNxItems },
  { id:'waste', g:'money', i:'waste', t:['الهالك','Wastage'], d:['المكسور والمنتهي وقيمته','Broken and expired, with its cost'], run: repWaste },
];
const GROUPS = () => [['sales', L('المبيعات','Sales')], ['stock', L('المخزون','Stock')], ['money', L('الفلوس','Money')], ['nexchar', L('نكستشار (القديم)','Nexchar (old system)')]];
const ri = k => `<svg viewBox="0 0 24 24">${RI[k]}</svg>`;
const repState = { open: null, preset: 'today', from: localDate(), to: localDate() };

function presetRange(p){
  const t0 = startOfDay(new Date());
  if (p === 'today') return [t0, addDays(t0, 1)];
  if (p === 'yesterday') return [addDays(t0, -1), t0];
  if (p === 'week'){ const d = (t0.getDay() + 1) % 7; return [addDays(t0, -d), addDays(t0, 1)]; }    // week starts Saturday
  if (p === 'month') return [new Date(t0.getFullYear(), t0.getMonth(), 1), addDays(t0, 1)];
  if (p === 'lastmonth') return [new Date(t0.getFullYear(), t0.getMonth() - 1, 1), new Date(t0.getFullYear(), t0.getMonth(), 1)];
  if (p === '30') return [addDays(t0, -29), addDays(t0, 1)];
  return [startOfDay(new Date(repState.from)), addDays(startOfDay(new Date(repState.to)), 1)];
}

function viewReports(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  if (repState.open) return openReport(el, REPORTS.find(r => r.id === repState.open));
  el.innerHTML = `<div class="rep-hub"><div id="todayStrip" class="kpis">…</div>
    ${GROUPS().map(([g, name]) => `<section class="rep-group"><h3>${name}</h3><div class="rep-cards">
      ${REPORTS.filter(r => r.g === g).map(r => `<button class="rep-card" data-r="${r.id}">${ri(r.i)}<b>${L(...r.t)}</b><span>${L(...r.d)}</span></button>`).join('')}
    </div></section>`).join('')}</div><div class="now-boxes" id="nowBoxes"></div>`;
  nowBoxes($('#nowBoxes'));
  $$('[data-r]', el).forEach(b => b.onclick = () => { repState.open = b.dataset.r; repState.preset = REPORTS.find(r => r.id === b.dataset.r).range === 'day' ? 'today' : repState.preset; viewReports(el); });
  todayStrip($('#todayStrip'));
}

// bottom right: how much cash and InstaPay we have right now; click the cash to see how it is made up
async function nowBoxes(box){
  try {
    const x = await moneyNow(); if (!box.isConnected) return; const c = x.cash;
    const draw = () => { const all = store.get('cashAll', true);
      box.innerHTML = `<div class="now-box"><button class="now-main" data-cash><span>${L('الكاش معانا دلوقتي','Cash we have now')}</span><b class="num ${(all ? c.all : c.hand) < 0 ? 'down' : ''}">${money(all ? c.all : c.hand)}</b></button>
        <div class="seg3">${[[1, L('مع اللي ما استلمتوش','With not collected')], [0, L('اللي استلمته بس','Collected only')]].map(([k, n]) => `<button data-ca="${k}" class="${!!k === all ? 'on' : ''}">${n}</button>`).join('')}</div>
        <small>${L('أيام لسه ما استلمتهاش','Days not collected')}: ${c.days.length}${c.days.length ? ` · ${money(c.waiting)}` : ''}</small></div>
      <button class="now-box" data-insta><span>${L('الإنستاباي معانا دلوقتي','InstaPay we have now')}</span><b class="num">${money(x.insta)}</b><small>${L('الرصيد','balance')}</small></button>`;
      box.querySelectorAll('[data-ca]').forEach(b => b.onclick = () => { store.set('cashAll', b.dataset.ca === '1'); draw(); });
      box.querySelector('[data-cash]').onclick = () => cashWindow(() => nowBoxes(box));
      box.querySelector('[data-insta]').onclick = () => { MON.ym = localDate().slice(0, 7); go('money'); }; };
    draw();
  } catch { box.innerHTML = ''; }
}
async function todayStrip(box){
  try {
    const now = new Date(), t0 = startOfDay(now);
    const [today, lastW] = await Promise.all([salesRange(t0, addDays(t0, 1)), salesRange(addDays(t0, -7), addDays(now, -7))]);
    const net = a => sum(a, s => s.total), cnt = a => a.filter(s => s.kind === 'sale').length;
    const d = (a, b) => { if (!b) return ''; const p = Math.round((a - b) / b * 100); return `<div class="d ${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p)}% ${L('عن الأسبوع اللي فات','vs last week')}</div>`; };
    box.innerHTML = `<div class="kpi main"><div class="k">${L('مبيعات النهارده','Sales today')}</div><div class="v num">${money(net(today))}</div>${d(net(today), net(lastW))}</div>
      <div class="kpi"><div class="k">${L('فواتير','Receipts')}</div><div class="v num">${cnt(today)}</div>${d(cnt(today), cnt(lastW))}</div>
      <div class="kpi"><div class="k">${L('متوسط الفاتورة','Average receipt')}</div><div class="v num">${money(cnt(today) ? net(today) / cnt(today) : 0)}</div></div>
      <div class="kpi"><div class="k">${t('instapay')}</div><div class="v num">${money(sum(today.filter(s => s.payment === 'instapay'), s => s.total))}</div></div>`;
  } catch { box.innerHTML = `<p class="muted">${t('offline')}</p>`; }
}

function openReport(el, rep){
  const ranged = rep.range !== 'none', dayOnly = rep.range === 'day';
  const presets = dayOnly ? [['today', L('النهارده','Today')], ['yesterday', L('امبارح','Yesterday')], ['custom', L('يوم معين','Pick a day')]]
    : [['today', L('النهارده','Today')], ['yesterday', L('امبارح','Yesterday')], ['week', L('الأسبوع ده','This week')], ['month', L('الشهر ده','This month')], ['lastmonth', L('الشهر اللي فات','Last month')], ['30', L('آخر 30 يوم','Last 30 days')], ['custom', L('من - إلى','Custom')]];
  if (!presets.some(p => p[0] === repState.preset)) repState.preset = 'today';
  el.innerHTML = `<div class="rep-head"><button class="btn alt sm" id="repBack">${LANG === 'ar' ? '→' : '←'} ${L('التقارير','Reports')}</button>
      <h2>${ri(rep.i)} ${L(...rep.t)}</h2><span class="grow"></span><button class="btn alt sm" id="repCsv">${L('تنزيل CSV','Download CSV')}</button></div>
    ${ranged ? `<div class="rep-range"><div class="seg3">${presets.map(([k, n]) => `<button data-pr="${k}" class="${repState.preset === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <span id="repCustom" style="display:${repState.preset === 'custom' ? 'contents' : 'none'}"><input type="date" id="repFrom" value="${repState.from}">${dayOnly ? '' : `<input type="date" id="repTo" value="${repState.to}">`}</span>
      <span class="muted" id="repLabel"></span></div>` : ''}
    <div id="repOut">…</div>`;
  $('#repBack').onclick = () => { repState.open = null; viewReports(el); };
  const run = async () => {
    const [from, to] = dayOnly && repState.preset === 'custom' ? [startOfDay(new Date(repState.from)), addDays(startOfDay(new Date(repState.from)), 1)] : presetRange(repState.preset);
    if (ranged) $('#repLabel').textContent = `${localDate(from)}${(to - from) > 864e5 + 1 ? ' → ' + localDate(addDays(to, -1)) : ''}`;
    const out = $('#repOut');
    await steady(out, rep.id, async () => { out.innerHTML = `<p class="muted">${L('جاري التحميل…','Loading…')}</p>`;
      try { await rep.run(from, to, out); } catch (e) { out.innerHTML = `<p class="down">${t('offline')} — ${esc(e.message)}</p>`; } });
  };
  $$('[data-pr]', el).forEach(b => b.onclick = () => { repState.preset = b.dataset.pr; $$('[data-pr]', el).forEach(x => x.classList.toggle('on', x === b)); $('#repCustom').style.display = repState.preset === 'custom' ? 'contents' : 'none'; run(); });
  const rf = $('#repFrom'), rt = $('#repTo');
  if (rf) rf.onchange = () => { repState.from = rf.value; if (dayOnly) repState.to = rf.value; run(); };
  if (rt) rt.onchange = () => { repState.to = rt.value; run(); };
  $('#repCsv').onclick = () => { const tb = REP_LAST; if (!tb) return; downloadFile(`${rep.id}-${localDate()}.csv`, [csvRow(tb.cols.map(c => c.label))].concat(tb.rows.map(r => csvRow(tb.cols.map(c => c.csv ? c.csv(r) : r[c.k])))).join('\n')); };
  run();
}

/* table with click-to-sort headers and a search box; the last one drawn is what CSV downloads */
let REP_LAST = null;
// byDay: rows have `at` (when) and are shown under a heading for each day, with the day's total of the `byDay` column
function repTable(box, cols, rows, { search = true, sortBy, total, asc, byDay } = {}){
  REP_LAST = { cols, rows };
  let key = sortBy || (byDay ? 'time' : null), dir = asc ? 1 : -1, q = '';
  const wrap = document.createElement('div'); wrap.className = 'section'; box.appendChild(wrap);
  const draw = () => {
    let list = rows.filter(r => !q || cols.some(c => norm(String(r[c.k] ?? '')).includes(norm(q))));
    const grp = byDay && key === 'time';
    if (grp) list = [...list].sort((a, b) => a.at.localeCompare(b.at) * dir);
    else if (key){ const c = cols.find(c => c.k === key); list = [...list].sort((a, b) => (c.num ? (+a[key] || 0) - (+b[key] || 0) : String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'ar')) * dir); }
    const dayOf = r => localDate(new Date(r.at)), tot = {}; if (grp) list.forEach(r => tot[dayOf(r)] = (tot[dayOf(r)] || 0) + (+r[byDay] || 0));
    const head = (r, i) => { if (!grp || (i && dayOf(list[i - 1]) === dayOf(r))) return ''; const d = dayOf(r);
      return `<tr class="day-h"><td colspan="${cols.length}"><div><b>${new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { weekday:'long', day:'numeric', month:'long' })}</b><span class="num">${M(r2(tot[d]))}</span></div></td></tr>`; };
    wrap.querySelector('tbody').innerHTML = list.map((r, i) => head(r, i) + `<tr>${cols.map(c => `<td class="${c.num ? 'num' : ''} ${c.cls ? c.cls(r) : ''}">${grp && c.k === 'time' ? esc(r.clock) : c.fmt ? c.fmt(r[c.k], r) : esc(r[c.k] ?? '')}</td>`).join('')}</tr>`).join('')
      || `<tr><td colspan="${cols.length}" class="muted">${L('مفيش بيانات في الفترة دي','No data for this period')}</td></tr>`;
    wrap.querySelector('.cnt').textContent = `${list.length} ${L('سطر','rows')}`;
    $$('th', wrap).forEach(th => th.classList.toggle('sorted', th.dataset.k === key));
  };
  wrap.innerHTML = `<div class="row" style="margin-bottom:8px">${search ? `<input class="grow" placeholder="${L('بحث في الجدول…','Search the table…')}" style="max-width:320px">` : ''}<span class="muted cnt"></span></div>
    <div class="scroll"><table class="rep-table"><thead><tr>${cols.map(c => `<th data-k="${c.k}" class="${c.num ? 'num' : ''}">${c.label} ↕</th>`).join('')}</tr></thead><tbody></tbody>
    ${total ? `<tfoot><tr>${cols.map(c => `<td class="${c.num ? 'num' : ''}"><b>${total[c.k] != null ? (c.fmt ? c.fmt(total[c.k], total) : esc(total[c.k])) : ''}</b></td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
  $$('th', wrap).forEach(th => th.onclick = () => { if (key === th.dataset.k) dir = -dir; else { key = th.dataset.k; dir = -1; } draw(); });
  const inp = wrap.querySelector('input'); if (inp) inp.oninput = () => { q = inp.value; draw(); };
  draw();
  return wrap;
}
const kpiRow = items => `<div class="kpis">${items.map(([k, v, cls = '']) => `<div class="kpi ${cls}"><div class="k">${k}</div><div class="v num">${v}</div></div>`).join('')}</div>`;
const M = v => money(v);

/* ---------- Sales reports ---------- */
async function repDaily(from, to, box){
  const [sales, cash] = await Promise.all([salesRange(from, to), cashRange(from, to)]);
  const diffs = await diffsRange(from, to, sales).catch(() => []), dC = sum(diffs, x => x.dCash), dI = sum(diffs, x => x.dInsta);
  const by = (k, p) => sum(sales.filter(s => s.kind === k && (!p || s.payment === p)), s => s.total);
  const inc = sum(cash.filter(c => c.kind === 'income'), c => c.amount), exp = sum(cash.filter(c => c.kind === 'expense'), c => c.amount);
  const cashNet = sum(sales.filter(s => s.payment === 'cash'), s => s.total) + inc - exp + dC;
  box.innerHTML = kpiRow([
    [L('صافي الكاش في الدرج','Net cash in drawer'), M(cashNet) + (dC ? ` <small>(${L('فيه فرق','incl. difference')} ${signed(dC)})</small>` : ''), 'main'],
    [t('instapay'), M(r2(sum(sales.filter(s => s.payment === 'instapay'), s => s.total) + dI)) + (dI ? ` <small>(${L('فيه فرق','incl. difference')} ${signed(dI)})</small>` : '')],
    [L('مبيعات كاش','Cash sales'), M(by('sale','cash'))],
    [L('مرتجعات','Returns'), M(-by('return'))], [L('فرق استبدال','Exchange difference'), M(by('exchange'))],
    [t('income'), M(inc)], [t('expense'), M(exp)], [L('فواتير','Receipts'), sales.filter(s => s.kind === 'sale').length],
  ]);
  if (to - from > 864e5 + 1){   // more than one day: add it up day by day
    const days = {};
    for (let d = new Date(from); d < to; d = addDays(d, 1)) days[localDate(d)] = { day: localDate(d), receipts: 0, cashSales: 0, insta: 0, returns: 0, exch: 0, inc: 0, exp: 0, diff: 0 };
    for (const x of sales){ const o = days[localDate(new Date(x.created_at))]; if (!o) continue;
      if (x.payment === 'instapay') o.insta += +x.total;
      if (x.kind === 'sale'){ o.receipts++; if (x.payment !== 'instapay') o.cashSales += +x.total; }
      else if (x.kind === 'return') o.returns += -x.total; else o.exch += +x.total;
      if (x.kind !== 'sale' && x.payment === 'cash') o.cashMoves = (o.cashMoves || 0) + +x.total; }
    for (const c of cash){ const o = days[localDate(new Date(c.created_at))]; if (!o) continue; if (c.kind === 'income') o.inc += +c.amount; else if (c.kind === 'expense') o.exp += +c.amount; }
    for (const d of diffs){ if (days[d.day]){ days[d.day].diff = d.dCash; days[d.day].insta += d.dInsta; } }
    const rows = Object.values(days).map(o => ({ ...o, drawer: r2(o.cashSales + (o.cashMoves || 0) + o.inc - o.exp + o.diff) }));
    const tot = { day: L('الإجمالي','Total') }; for (const k of ['receipts','cashSales','insta','returns','exch','inc','exp','diff','drawer']) tot[k] = sum(rows, r => r[k]);
    box.insertAdjacentHTML('beforeend', `<h3>${L('يوم بيوم','Day by day')}</h3>`);
    repTable(box, [{ k:'day', label:L('اليوم','Day') }, { k:'drawer', label:L('الكاش في الدرج','Cash in drawer'), num:1, fmt:v => `<b>${M(v)}</b>` }, { k:'insta', label:t('instapay'), num:1, fmt:M },
      { k:'cashSales', label:L('مبيعات كاش','Cash sales'), num:1, fmt:M }, { k:'returns', label:L('مرتجعات','Returns'), num:1, fmt:M }, { k:'exch', label:L('فرق استبدال','Exchange diff.'), num:1, fmt:M },
      { k:'inc', label:t('income'), num:1, fmt:M }, { k:'exp', label:t('expense'), num:1, fmt:M }, { k:'diff', label:L('فرق العد','Count diff.'), num:1, fmt:v => v ? signed(v) : '' },
      { k:'receipts', label:L('فواتير','Receipts'), num:1 }], rows, { search:false, total: tot, sortBy:'day', asc:true });
  }
  const staff = {};
  for (const s of sales){ const o = staff[s.staff_id] ||= { name: staffName(s.staff_id) || '—', receipts: 0, cash: 0, insta: 0, returns: 0 };
    if (s.kind === 'sale') o.receipts++; if (s.kind === 'return') o.returns += -s.total; else if (s.payment === 'cash') o.cash += +s.total; else o.insta += +s.total; }
  box.insertAdjacentHTML('beforeend', `<h3>${L('حسب الكاشير','By cashier')}</h3>`);
  repTable(box, [{ k:'name', label:L('الكاشير','Cashier') }, { k:'receipts', label:L('فواتير','Receipts'), num:1 }, { k:'cash', label:t('cash'), num:1, fmt:M }, { k:'insta', label:t('instapay'), num:1, fmt:M }, { k:'returns', label:L('مرتجعات','Returns'), num:1, fmt:M }],
    Object.values(staff), { search:false, sortBy:'cash' });
  if (cash.length){
    box.insertAdjacentHTML('beforeend', `<h3>${t('expense')} / ${t('income')}</h3>`);
    repTable(box, [{ k:'time', label:L('الوقت','Time') }, { k:'kind', label:L('النوع','Type') }, { k:'reason', label:t('reason') }, { k:'amount', label:t('amount'), num:1, fmt:M }],
      cash.map(c => ({ time: timeFmt(c.created_at), kind: c.kind === 'expense' ? t('expense') : t('income'), reason: c.reason, amount: +c.amount })), { search:false });
  }
}

async function repSummary(from, to, box){
  const sales = await salesRange(from, to);
  const days = {};
  for (let d = new Date(from); d < to; d = addDays(d, 1)) days[localDate(d)] = { day: localDate(d), receipts: 0, gross: 0, discount: 0, returns: 0, net: 0, insta: 0 };
  for (const s of sales){ const o = days[localDate(new Date(s.created_at))]; if (!o) continue;
    if (s.kind === 'sale'){ o.receipts++; o.gross += +s.total + +s.discount; o.discount += +s.discount; }
    if (s.kind === 'return') o.returns += -s.total;
    o.net += +s.total; if (s.payment === 'instapay') o.insta += +s.total; }
  const rows = Object.values(days).map(o => ({ ...o, avg: o.receipts ? o.net / o.receipts : 0 }));
  const tot = rows.reduce((a, r) => ({ day: L('الإجمالي','Total'), receipts: a.receipts + r.receipts, gross: a.gross + r.gross, discount: a.discount + r.discount, returns: a.returns + r.returns, net: a.net + r.net, insta: a.insta + r.insta }), { receipts:0, gross:0, discount:0, returns:0, net:0, insta:0 });
  tot.avg = tot.receipts ? tot.net / tot.receipts : 0;
  box.innerHTML = kpiRow([[L('صافي المبيعات','Net sales'), M(tot.net), 'main'], [L('فواتير','Receipts'), tot.receipts], [L('متوسط الفاتورة','Average receipt'), M(tot.avg)],
    [L('خصومات','Discounts'), M(tot.discount)], [L('مرتجعات','Returns'), M(tot.returns)], [L('متوسط اليوم','Average per day'), M(tot.net / Math.max(1, rows.length))]]);
  if (rows.length > 1 && rows.length <= 62) box.insertAdjacentHTML('beforeend', `<div class="section">${bars(rows.map(r => ({ k: r.day.slice(5), v: r2(r.net) })))}</div>`);
  repTable(box, [{ k:'day', label:L('اليوم','Day') }, { k:'receipts', label:L('فواتير','Receipts'), num:1 }, { k:'gross', label:L('قبل الخصم','Before discount'), num:1, fmt:M },
    { k:'discount', label:t('discount'), num:1, fmt:M }, { k:'returns', label:L('مرتجعات','Returns'), num:1, fmt:M }, { k:'net', label:L('صافي','Net'), num:1, fmt:M },
    { k:'insta', label:t('instapay'), num:1, fmt:M }, { k:'avg', label:L('متوسط الفاتورة','Avg receipt'), num:1, fmt:M }], rows, { search:false, total: tot });
}

function aggItems(items){
  const by = {};
  for (const i of items){
    const p = prodById(i.product_id); const k = i.product_id || i.name;
    const o = by[k] ||= { name: p ? pName(p) : i.name, cat: catOf(p), qty: 0, returned: 0, sales: 0, cost: 0, discount: 0, noCost: false, isLine: !i.product_id };
    if (+i.qty < 0) o.returned += -i.qty; else o.qty += +i.qty;
    o.sales += +i.line_total; o.cost += +i.qty * +i.unit_cost; o.discount += +i.discount;
    if (p && +i.qty > 0 && !(+i.unit_cost)) o.noCost = true;
  }
  return Object.values(by).map(o => ({ ...o, qty: r2(o.qty), returned: r2(o.returned), sales: r2(o.sales), cost: r2(o.cost), profit: r2(o.sales - o.cost), margin: o.sales ? Math.round((o.sales - o.cost) / o.sales * 100) : 0 }));
}
async function repItems(from, to, box){
  const rows = aggItems(await itemsRange(from, to)).filter(r => !r.isLine);
  const tS = sum(rows, r => r.sales), tP = sum(rows, r => r.profit);
  const noCost = rows.filter(r => r.noCost).length;
  box.innerHTML = kpiRow([[L('المبيعات','Sales'), M(tS), 'main'], [L('الربح','Profit'), M(tP)], [L('نسبة الربح','Margin'), pct(tP, tS)], [L('أصناف اتباعت','Items sold'), rows.filter(r => r.qty > 0).length]])
    + (noCost ? `<p class="tag red" style="padding:6px 10px">${noCost} ${L('صنف من غير تكلفة — ربحهم مش حقيقي (معلّمين بالأحمر)','items have no cost — their profit is not real (marked red)')}</p>` : '');
  // quick rankings: one tap re-orders the table and shows the top 10
  const ranks = [['sales', L('الأكثر مبيعاً (فلوس)','Top by sales'), M], ['qty', L('الأكثر مبيعاً (عدد)','Top by quantity'), v => r2(v)], ['profit', L('الأكثر ربحاً','Most profit'), M],
    ['margin', L('أعلى نسبة ربح','Best margin'), v => v + '%'], ['least', L('الأقل مبيعاً','Least sold'), v => r2(v)]];
  const cols = [{ k:'name', label:t('name'), cls: r => r.noCost ? 'down' : '' }, { k:'cat', label:t('category') }, { k:'qty', label:L('اتباع','Sold'), num:1 }, { k:'returned', label:L('رجع','Returned'), num:1 },
    { k:'sales', label:L('المبيعات','Sales'), num:1, fmt:M }, { k:'cost', label:t('cost'), num:1, fmt:M }, { k:'profit', label:L('الربح','Profit'), num:1, fmt:M }, { k:'margin', label:'%', num:1, fmt: v => v + '%' }];
  const holder = document.createElement('div'); box.appendChild(holder);
  let cur = repItems.rank || 'sales';
  const show = () => {
    const [k, , fmt] = ranks.find(r => r[0] === cur), key = k === 'least' ? 'qty' : k;
    const pool = rows.filter(r => r.qty > 0 && (k !== 'profit' && k !== 'margin' || !r.noCost));
    const top = [...pool].sort((a, b) => k === 'least' ? a.qty - b.qty : b[key] - a[key]).slice(0, 10);
    holder.innerHTML = `<div class="chips" style="margin:10px 0">${ranks.map(([rk, n]) => `<button class="chip ${rk === cur ? 'on' : ''}" data-rk="${rk}">${n}</button>`).join('')}</div>
      <div class="section">${bars(top.map(r => ({ k: r.name, v: r2(r[key]) })), fmt)}</div>`;
    holder.querySelectorAll('[data-rk]').forEach(b => b.onclick = () => { cur = repItems.rank = b.dataset.rk; show(); });
    holder.querySelector('.rk-table')?.remove();
    const w = repTable(holder, cols, rows, { sortBy: key, asc: k === 'least' }); w.classList.add('rk-table');
  };
  show();
}
async function repCats(from, to, box){
  const items = aggItems(await itemsRange(from, to)).filter(r => !r.isLine);
  const by = {}; for (const r of items){ const o = by[r.cat] ||= { cat: r.cat, qty: 0, sales: 0, cost: 0 }; o.qty += r.qty; o.sales += r.sales; o.cost += r.cost; }
  const rows = Object.values(by).map(o => ({ ...o, qty: r2(o.qty), profit: r2(o.sales - o.cost), margin: o.sales ? Math.round((o.sales - o.cost) / o.sales * 100) : 0 }));
  const tS = sum(rows, r => r.sales);
  rows.forEach(r => r.share = tS ? Math.round(r.sales / tS * 100) : 0);
  box.innerHTML = `<div class="section">${bars(rows.sort((a, b) => b.sales - a.sales).map(r => ({ k: r.cat, v: r2(r.sales) })))}</div>`;
  repTable(box, [{ k:'cat', label:t('category') }, { k:'qty', label:L('الكمية','Qty'), num:1 }, { k:'sales', label:L('المبيعات','Sales'), num:1, fmt:M }, { k:'share', label:L('من المبيعات','Share'), num:1, fmt: v => v + '%' },
    { k:'profit', label:L('الربح','Profit'), num:1, fmt:M }, { k:'margin', label:'%', num:1, fmt: v => v + '%' }], rows, { search:false, sortBy:'sales' });
}
async function repTime(from, to, box){
  const sales = (await salesRange(from, to)).filter(s => s.kind !== 'return');
  const names = L('الأحد,الاتنين,التلات,الأربع,الخميس,الجمعة,السبت','Sun,Mon,Tue,Wed,Thu,Fri,Sat').split(',');
  const nDays = {}; for (let d = new Date(from); d < to; d = addDays(d, 1)) nDays[d.getDay()] = (nDays[d.getDay()] || 0) + 1;
  const totalDays = Math.max(1, Math.round((to - from) / 864e5));
  const byDay = names.map((k, i) => ({ k, v: r2(sum(sales.filter(s => new Date(s.created_at).getDay() === i), s => s.total) / (nDays[i] || 1)), n: sales.filter(s => new Date(s.created_at).getDay() === i).length }));
  const byHour = Array.from({ length: 24 }, (_, h) => ({ k: hour12(h), v: r2(sum(sales.filter(s => new Date(s.created_at).getHours() === h), s => s.total) / totalDays), n: sales.filter(s => new Date(s.created_at).getHours() === h).length })).filter(r => r.n);
  const bd = [...byDay].sort((a, b) => b.v - a.v)[0], bh = [...byHour].sort((a, b) => b.v - a.v)[0];
  box.innerHTML = kpiRow([[L('أحسن يوم','Best day'), bd && bd.v ? bd.k : '—', 'main'], [L('أحسن ساعة','Best hour'), bh ? bh.k : '—']])
    + `<div class="grid2"><div class="section"><h3>${L('متوسط المبيعات لكل يوم','Average sales per weekday')}</h3>${bars(byDay)}</div><div class="section"><h3>${L('متوسط المبيعات لكل ساعة','Average sales per hour')}</h3>${bars(byHour)}</div></div>`;
  REP_LAST = { cols: [{ k:'type', label:'type' }, { k:'k', label:'key' }, { k:'v', label:'avg_sales' }, { k:'n', label:'receipts' }], rows: byDay.map(r => ({ type:'weekday', ...r })).concat(byHour.map(r => ({ type:'hour', ...r }))) };
}
async function repStaff(from, to, box){
  const sales = await salesRange(from, to);
  const by = {};
  for (const s of sales){ const o = by[s.staff_id] ||= { name: staffName(s.staff_id) || '—', receipts: 0, sales: 0, returns: 0, exchanges: 0, discount: 0 };
    if (s.kind === 'sale'){ o.receipts++; o.sales += +s.total; o.discount += +s.discount; } else if (s.kind === 'return') o.returns += -s.total; else o.exchanges++; }
  const rows = Object.values(by).map(o => ({ ...o, avg: o.receipts ? o.sales / o.receipts : 0 }));
  box.innerHTML = '';
  repTable(box, [{ k:'name', label:L('الكاشير','Cashier') }, { k:'receipts', label:L('فواتير','Receipts'), num:1 }, { k:'sales', label:L('المبيعات','Sales'), num:1, fmt:M }, { k:'avg', label:L('متوسط الفاتورة','Avg receipt'), num:1, fmt:M },
    { k:'discount', label:t('discount'), num:1, fmt:M }, { k:'returns', label:L('مرتجعات','Returns'), num:1, fmt:M }, { k:'exchanges', label:L('استبدال','Exchanges'), num:1 }], rows, { search:false, sortBy:'sales' });
}
async function repReturns(from, to, box){
  const items = (await itemsRange(from, to)).filter(i => i.sales.kind !== 'sale' && +i.qty < 0 && i.product_id);
  const by = {}; for (const i of items){ const p = prodById(i.product_id); const o = by[i.product_id] ||= { name: p ? pName(p) : i.name, qty: 0, value: 0, returns: 0, exchanges: 0 };
    o.qty += -i.qty; o.value += -i.line_total; if (i.sales.kind === 'return') o.returns++; else o.exchanges++; }
  const rows = Object.values(by).map(o => ({ ...o, qty: r2(o.qty), value: r2(o.value) }));
  box.innerHTML = kpiRow([[L('قطع رجعت','Pieces returned'), r2(sum(rows, r => r.qty)), 'main'], [L('قيمتها','Their value'), M(sum(rows, r => r.value))]]);
  repTable(box, [{ k:'name', label:t('name') }, { k:'qty', label:L('رجع','Returned'), num:1 }, { k:'value', label:L('القيمة','Value'), num:1, fmt:M }, { k:'returns', label:L('مرتجع','Returns'), num:1 }, { k:'exchanges', label:L('استبدال','Exchanges'), num:1 }], rows, { sortBy:'qty' });
}

/* ---------- Stock reports ---------- */
const stockItems = () => S.products.filter(p => p.active && p.track_stock && !p.is_cafe);
async function repValue(from, to, box){
  await refreshData().catch(() => {});
  // value at cost = what the pieces on the shelf really cost (oldest batches first), not today's cost × stock
  const layers = await fetchAll('cost_layers', 'product_id,qty_left,unit_cost', q => q.gt('qty_left', 0)).catch(() => []);
  const lay = {}; layers.forEach(l => { const o = lay[l.product_id] ||= { q: 0, v: 0 }; o.q += +l.qty_left; o.v += +l.qty_left * +l.unit_cost; });
  const valueOf = p => { const s = Math.max(0, +p.stock), o = lay[p.id] || { q: 0, v: 0 };
    return o.q >= s ? (o.q ? o.v * s / o.q : 0) : o.v + (s - o.q) * +p.cost; };
  const rows = stockItems().map(p => ({ name: pName(p), cat: catOf(p), stock: r2(p.stock), cost: +p.cost, price: +p.price, atCost: r2(valueOf(p)), atPrice: r2(Math.max(0, p.stock) * p.price) }));
  const c = sum(rows, r => r.atCost), pr = sum(rows, r => r.atPrice);
  box.innerHTML = kpiRow([[L('قيمة المخزون بالتكلفة','Stock value at cost'), M(c), 'main'], [L('بسعر البيع','At selling price'), M(pr)], [L('ربح متوقع','Expected profit'), M(pr - c)], [L('أصناف في المخزون','Items in stock'), rows.filter(r => r.stock > 0).length]]);
  const byCat = {}; rows.forEach(r => byCat[r.cat] = (byCat[r.cat] || 0) + r.atCost);
  box.insertAdjacentHTML('beforeend', `<div class="section">${bars(Object.entries(byCat).map(([k, v]) => ({ k, v: r2(v) })).sort((a, b) => b.v - a.v))}</div>`);
  repTable(box, [{ k:'name', label:t('name') }, { k:'cat', label:t('category') }, { k:'stock', label:t('stockQty'), num:1 }, { k:'cost', label:t('cost'), num:1, fmt:M }, { k:'price', label:t('price'), num:1, fmt:M },
    { k:'atCost', label:L('القيمة بالتكلفة','Value at cost'), num:1, fmt:M }, { k:'atPrice', label:L('القيمة بالبيع','Value at price'), num:1, fmt:M }], rows, { sortBy:'atCost' });
}
async function repLow(from, to, box){
  await refreshData().catch(() => {});
  const rows = stockItems().filter(p => +p.stock <= 0 || (+p.min_stock > 0 && +p.stock <= +p.min_stock)).map(p => ({ name: pName(p), cat: catOf(p),
    supplier: S.suppliers.find(s => s.id === p.supplier_id)?.name || '', stock: r2(p.stock), min: +p.min_stock || 0, state: +p.stock <= 0 ? L('خلص','Out') : L('قليل','Low') }));
  box.innerHTML = kpiRow([[L('خلصان','Out of stock'), rows.filter(r => r.stock <= 0).length, 'main'], [L('قليل','Low'), rows.filter(r => r.stock > 0).length]])
    + `<p class="muted">${L('لو أغلب الأصناف ظاهرة هنا، يبقى محتاج تعمل جرد الأول (المخزون ← جرد).','If most items show here, do a stock count first (Stock → Count).')}</p>`;
  repTable(box, [{ k:'name', label:t('name') }, { k:'cat', label:t('category') }, { k:'supplier', label:t('supplier') }, { k:'stock', label:t('stockQty'), num:1 }, { k:'min', label:t('minStock'), num:1 },
    { k:'state', label:L('الحالة','Status'), fmt: (v, r) => `<span class="tag ${r.stock <= 0 ? 'red' : 'orange'}">${esc(v)}</span>` }], rows, { sortBy:'stock' });
}
async function repMoves(from, to, box){
  const moves = await movesRange(from, to);
  const R = { sale:L('بيع','Sold'), return:L('مرتجع','Returned'), exchange:L('استبدال','Exchange'), purchase:L('شراء','Bought'), purchase_cancel:L('إلغاء شراء','Purchase cancelled'), supplier_return:L('رجع للمورد','To supplier'), waste:L('هالك','Wasted'), owner:L('الملاك خدوا','Owners took'), worker:L('العمال خدوا','Workers took'), adjust:L('تعديل','Adjusted'), count:L('جرد','Counted'), import:L('استيراد','Imported') };
  const by = {};
  for (const m of moves){ const p = prodById(m.product_id); const o = by[m.product_id] ||= { name: p ? pName(p) : '?', sold: 0, bought: 0, back: 0, wasted: 0, other: 0, net: 0, now: p ? r2(p.stock) : 0 };
    const q = +m.qty_change; o.net += q;
    if (m.reason === 'sale' || m.reason === 'exchange' && q < 0) o.sold += -q; else if (m.reason === 'purchase') o.bought += q;
    else if (m.reason === 'return' || m.reason === 'exchange') o.back += q; else if (m.reason === 'waste') o.wasted += -q; else o.other += q; }
  const rows = Object.values(by).map(o => ({ ...o, sold: r2(o.sold), bought: r2(o.bought), back: r2(o.back), wasted: r2(o.wasted), other: r2(o.other), net: r2(o.net) }));
  box.innerHTML = kpiRow(Object.entries(moves.reduce((a, m) => (a[m.reason] = (a[m.reason] || 0) + Math.abs(+m.qty_change), a), {})).map(([k, v]) => [R[k] || k, r2(v)]));
  repTable(box, [{ k:'name', label:t('name') }, { k:'sold', label:L('اتباع','Sold'), num:1 }, { k:'bought', label:L('اتشرى','Bought'), num:1 }, { k:'back', label:L('رجع','Returned'), num:1 },
    { k:'wasted', label:L('هالك','Wasted'), num:1 }, { k:'other', label:L('جرد/تعديل','Count/adjust'), num:1 }, { k:'net', label:L('الصافي','Net'), num:1, cls: r => r.net < 0 ? 'down' : 'up' }, { k:'now', label:L('المخزون دلوقتي','Stock now'), num:1 }], rows, { sortBy:'sold' });
}
async function repExpiry(from, to, box){
  // batches still on the shelf that came with an expiry date (entered on the delivery)
  const rows0 = await fetchAll('cost_layers', 'product_id,qty_left,expires_on,created_at', q => q.gt('qty_left', 0).not('expires_on', 'is', null).order('expires_on'));
  const today = new Date(localDate() + 'T12:00:00');
  const rows = rows0.map(l => { const p = prodById(l.product_id), days = Math.round((new Date(l.expires_on + 'T12:00:00') - today) / 864e5);
    return { name: pName(p) || '—', cat: p ? catOf(p) : '', left: qtyFmt(+l.qty_left, p?.unit), exp: l.expires_on, days, came: localDate(new Date(l.created_at)), value: r2(+l.qty_left * +(p?.price || 0)) }; });
  const soon = rows.filter(r => r.days <= 30), gone = rows.filter(r => r.days < 0);
  box.innerHTML = kpiRow([[L('هتخلص خلال شهر','Expiring within a month'), soon.length, 'main'], [L('خلصت','Already expired'), gone.length], [L('قيمتها بسعر البيع','Their value at selling price'), M(sum(soon, r => r.value))]])
    + `<p class="muted">${L('بتظهر هنا البضاعة اللي اتكتبلها تاريخ صلاحية في الاستلام. الأقدم بيتباع الأول.','Shows stock that had an expiry date entered on its delivery. The oldest pieces sell first.')}</p>`;
  if (!rows.length){ box.innerHTML += `<div class="empty muted">${L('مفيش بضاعة ليها تاريخ صلاحية لسه. اكتبه في الاستلام الجاي (اختياري).','No stock with an expiry date yet. Enter it on your next delivery (optional).')}</div>`; REP_LAST = { cols: [], rows: [] }; return; }
  repTable(box, [{ k:'name', label:t('name') }, { k:'cat', label:t('category') }, { k:'left', label:L('فاضل','Left') }, { k:'exp', label:L('الصلاحية','Expires') },
    { k:'days', label:L('باقي (يوم)','Days left'), num:1, fmt: v => `<span class="${v < 0 ? 'down' : v <= 30 ? 'down' : v <= 60 ? 'warn' : ''}">${v < 0 ? L('خلصت','expired') : v}</span>` },
    { k:'came', label:L('دخلت','Came in') }, { k:'value', label:L('بسعر البيع','At price'), num:1, fmt:M }], rows, { sortBy: null });
}
async function repDead(from, to, box){
  const sold = new Set((await itemsRange(from, to)).filter(i => +i.qty > 0).map(i => i.product_id));
  const rows = stockItems().filter(p => +p.stock > 0 && !sold.has(p.id)).map(p => ({ name: pName(p), cat: catOf(p), stock: r2(p.stock), value: r2(p.stock * p.cost) }));
  box.innerHTML = kpiRow([[L('أصناف مباعتش','Items not sold'), rows.length, 'main'], [L('فلوس واقفة فيها','Money tied up'), M(sum(rows, r => r.value))]]);
  repTable(box, [{ k:'name', label:t('name') }, { k:'cat', label:t('category') }, { k:'stock', label:t('stockQty'), num:1 }, { k:'value', label:L('القيمة','Value'), num:1, fmt:M }], rows, { sortBy:'value' });
}

/* ---------- Money reports ---------- */
// tips given to delivery workers (typed on the delivery): an expense, but not taken out of the drawer
const feesRange = async (from, to) => { const d1 = localDate(from), d2 = localDate(new Date(to - 1));
  const [sp, mv] = await Promise.all([fetchAll('supplier_payments', 'fee,paid_on,purchases(status)', q => q.gt('fee', 0).gte('paid_on', d1).lte('paid_on', d2)), fetchAll('money_moves', 'fee,day', q => q.gt('fee', 0).gte('day', d1).lte('day', d2))]);
  return sum(sp.filter(p => p.purchases?.status !== 'cancelled'), p => p.fee) + sum(mv, m => m.fee); };
const tipsRange = (from, to) => fetchAll('purchases', 'id,supplier_id,created_at,status,tip', q => q.gt('tip', 0).gte('created_at', from.toISOString()).lt('created_at', to.toISOString())).then(r => r.filter(p => p.status !== 'cancelled' && +p.tip > 0));
async function plCalc(from, to){
  const d1 = localDate(from), d2 = localDate(new Date(to - 1));
  const [items, cash, waste, pay, fixed] = await Promise.all([itemsRange(from, to), cashRange(from, to), movesRange(from, to, 'waste'),
    typeof payrollRange === 'function' ? payrollRange(d1, d2).catch(() => []) : [], typeof monthlyCostsRange === 'function' ? monthlyCostsRange(d1, d2).catch(() => 0) : 0]);
  const tips = sum(await tipsRange(from, to), p => p.tip), fees = r2(await feesRange(from, to));
  const salaries = sum(pay, p => p.cost);
  // what workers took: its price comes off the salary that is counted in full above, and the goods cost what they cost
  const wk = r2(sum(pay, p => p.took - p.tookCost));
  const diffs = await realDiffs(from, to).catch(() => []), dAll = sum(diffs, x => x.dAll);
  const salesV = sum(items, i => i.line_total), cogs = sum(items, i => +i.qty * +i.unit_cost);
  // a worker's advance (سلفة) leaves the drawer but is part of his salary, and a paid monthly cost is in the monthly costs: both are already counted below
  const exp = sum(cash.filter(c => c.kind === 'expense' && !c.worker_id && !c.cost_id), c => c.amount), inc = sum(cash.filter(c => c.kind === 'income'), c => c.amount);
  const wasteV = sum(waste, m => -m.qty_change * (+m.unit_cost || 0));
  const gross = salesV - cogs, net = gross - exp - tips - fees - wasteV + inc - salaries - fixed + dAll + wk;
  return { salesV, cogs, gross, exp, tips, fees, salaries, fixed, wasteV, inc, dAll, wk, net };
}
async function repPL(from, to, box){
  const { salesV, cogs, gross, exp, tips, fees, salaries, fixed, wasteV, inc, dAll, wk, net } = await plCalc(from, to);
  const lines = [[L('صافي المبيعات','Net sales'), salesV], [L('تكلفة البضاعة المباعة','Cost of goods sold'), -cogs], [L('مجمل الربح','Gross profit'), gross, 1],
    [L('المصروفات','Expenses'), -exp], ...(tips ? [[L('إكراميات','Tips'), -tips]] : []), ...(fees ? [[L('رسوم إنستاباي','InstaPay fees'), -fees]] : []), [L('المرتبات (من العمال)','Salaries (from Workers)'), -salaries], [L('مصاريف شهرية (إيجار…)','Monthly costs (rent…)'), -fixed],
    [L('الهالك','Wastage'), -wasteV], [L('إيرادات أخرى','Other income'), inc], ...(wk ? [[L('حاجات العمال: اللي اتخصم ناقص التكلفة','Workers\' items: taken off salaries, minus cost'), wk]] : []), ...(dAll ? [[L('فرق الكاشير عن الحقيقي','Till vs actual difference'), dAll]] : []), [L('صافي الربح','Net profit'), net, 1]];
  box.innerHTML = kpiRow([[L('صافي الربح','Net profit'), M(net), 'main'], [L('مجمل الربح','Gross profit'), M(gross)], [L('نسبة مجمل الربح','Gross margin'), pct(gross, salesV)]])
    + `<div class="card pl">${lines.map(([k, v, b]) => `<div class="tot ${b ? 'big' : ''}"><span>${k}</span><span class="num ${v < 0 ? 'down' : ''}">${M(v)}</span></div>`).join('')}</div>
    <p class="muted">${L('المرتبات من صفحة العمال (راتب الشهر + التارجت)، هي والمصاريف الشهرية متوزعين على أيام الشهر. السلف مش مصروف — هي جزء من المرتب.','Salaries come from the Workers page (salary for the month + target). They and the monthly costs are spread over the days of the month. Advances are not an expense — they are part of salary.')}</p>
    <p class="muted">${L('التكلفة بتتحسب بالقطع الأقدم الأول: لو فاضل قطع اتشرت بسعر قديم، بتتباع بتكلفتها القديمة قبل الجديدة. الأصناف اللي من غير تكلفة بتطلع ربحها أعلى من الحقيقي.','Cost is worked out oldest pieces first: pieces bought at an older price are costed at that price before the new ones. Items with no cost show more profit than they really make.')}</p>`;
  REP_LAST = { cols: [{ k:'k', label:'line' }, { k:'v', label:'amount' }], rows: lines.map(([k, v]) => ({ k, v: r2(v) })) };
}
async function repDiff(from, to, box){
  const rows = await realDiffs(from, to);
  const over = sum(rows.filter(x => x.dAll > 0), x => x.dAll), short = sum(rows.filter(x => x.dAll < 0), x => x.dAll);
  box.innerHTML = kpiRow([[L('صافي الفرق','Net difference'), signed(r2(over + short)), 'main'], [L('أيام فيها فرق','Days with a difference'), rows.length],
      [L('زيادة عن السيستم','More than the system'), signed(over)], [L('ناقص عن السيستم','Less than the system'), signed(short)]])
    + `<p class="muted">${L('الأرقام دي من صفحة الإنستاباي والكاش: لما تكتب المبلغ الحقيقي بدل رقم الكاشير. موجب = الحقيقي أكتر من السيستم، سالب = ناقص.','These come from the InstaPay & cash page, when you type the real amount over the till\'s number. Plus = more than the system, minus = less.')}</p>`;
  if (!rows.length){ box.innerHTML += `<div class="empty muted">${L('مفيش فروق في الفترة دي 👍','No differences in these dates 👍')}</div>`; REP_LAST = { cols: [], rows: [] }; return; }
  repTable(box, [{ k:'day', label:L('اليوم','Day') }, { k:'cashTill', label:L('الدرج (السيستم)','Drawer (system)'), num:1, fmt:M }, { k:'cashReal', label:L('الدرج (اتعد)','Drawer (counted)'), num:1, fmt:M },
    { k:'dCash', label:L('فرق الكاش','Cash diff'), num:1, fmt:signed }, { k:'instaTill', label:L('إنستاباي السيستم','InstaPay (system)'), num:1, fmt:M },
    { k:'instaReal', label:L('إنستاباي حقيقي','InstaPay (real)'), num:1, fmt:M }, { k:'dInsta', label:L('فرق الإنستاباي','InstaPay diff'), num:1, fmt:signed },
    { k:'dAll', label:L('الفرق الكلي','Total diff'), num:1, fmt:signed }, { k:'note', label:L('ملاحظات','Notes') }], rows);
}
let workersCache = null;
async function repExp(from, to, box){
  const [cash, tips, wk] = await Promise.all([cashRange(from, to), tipsRange(from, to), sb.from('workers').select('id,name,active').order('name').then(r => r.data || []).catch(() => [])]);
  workersCache = wk; const wName = id => (wk.find(w => w.id === id) || {}).name || '';
  const last = new Date(to - 1), defDay = localDate() <= localDate(last) && localDate() >= localDate(from) ? localDate() : localDate(last);
  const when = iso => ({ at: new Date(iso).toISOString(), time: timeFmt(iso), clock: new Date(iso).toLocaleTimeString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { hour:'numeric', minute:'2-digit', hourCycle:'h12' }) });
  const part = kind => cash.filter(c => c.kind === kind).map(c => ({ id: c.cost_id ? '' : c.id, ...when(c.created_at), reason: c.cost_id ? `${L('مصروف شهري','Monthly cost')}: ${c.reason || ''}` : c.worker_id ? `${L('سلفة','Advance')}: ${wName(c.worker_id)}${c.reason && !/^سلفة/.test(c.reason) ? ' — ' + c.reason : ''}` : c.reason, amount: +c.amount, who: staffName(c.staff_id) }));
  const ex = part('expense').concat(tips.map(p => ({ id: '', ...when(p.created_at), reason: `${L('إكرامية','Tip')}: ${(S.suppliers.find(s => s.id === p.supplier_id) || {}).name || ''}`, amount: +p.tip, who: '' }))), inc = part('income');
  const byReason = rows => { const o = {}; rows.forEach(c => o[c.reason] = (o[c.reason] || 0) + c.amount); return Object.entries(o).map(([k, v]) => ({ k, v: r2(v) })).sort((a, b) => b.v - a.v); };
  const net = r2(sum(inc, c => c.amount) - sum(ex, c => c.amount));
  box.innerHTML = kpiRow([[t('expense'), M(sum(ex, c => c.amount)), 'main'], [t('income'), M(sum(inc, c => c.amount))], [L('الفرق','Net'), M(net)]])
    + `<div class="card add-cash"><h3>${L('إضافة مصروف أو إيراد لأي يوم','Add an expense or income for any day')}</h3>
      <div class="row wrap" style="gap:8px;align-items:flex-end">
        <label style="width:160px">${L('اليوم','Day')}<input id="xcD" type="date" value="${defDay}" max="${localDate()}"></label>
        <div class="seg3" style="margin-bottom:2px"><button class="on" data-xk="expense">${t('expense')}</button><button data-xk="income">${t('income')}</button><button data-xk="advance">${L('سلفة عامل','Worker advance')}</button></div>
        <label style="width:170px;display:none" id="xcWL">${L('العامل','Worker')}<select id="xcW"><option value="">—</option>${(workersCache || []).filter(w => w.active).map(w => `<option value="${w.id}">${esc(w.name)}</option>`).join('')}</select></label>
        <label style="width:130px">${t('amount')}<input id="xcA" type="number" step="any" min="0"></label>
        <label style="flex:1;min-width:180px">${t('reason')}<input id="xcR" placeholder="${L('مثلاً: كهربا، إيجار، تنظيف','e.g. electricity, rent, cleaning')}"></label>
        <button class="btn" id="xcSave">${L('إضافة','Add')}</button>
      </div></div>
    <div class="cash-split">
      <div class="card cash-part"><h3 class="down">${L('المصروفات','Expenses')} <span class="num">${M(sum(ex, c => c.amount))}</span></h3><div id="xcEx"></div></div>
      <div class="card cash-part"><h3 class="up">${L('الإيرادات','Income')} <span class="num">${M(sum(inc, c => c.amount))}</span></h3><div id="xcIn"></div></div>
    </div>`;
  const cols = [{ k:'time', label:L('الوقت','Time') }, { k:'reason', label:t('reason') }, { k:'amount', label:t('amount'), num:1, fmt:M }, { k:'who', label:L('مين','Who') },
    { k:'id', label:'', fmt: (v, r) => r.time && v ? `<button class="btn alt sm" data-delcash="${esc(v)}" title="${L('مسح','Delete')}">✕</button>` : '' }];
  for (const [id, rows] of [['#xcEx', ex], ['#xcIn', inc]]){
    const el = box.querySelector(id);
    if (!rows.length){ el.innerHTML = `<p class="muted">${L('مفيش في الفترة دي','Nothing in these dates')}</p>`; continue; }
    if (byReason(rows).length > 1) el.innerHTML = bars(byReason(rows));
    repTable(el, cols, rows, { search: rows.length > 8, byDay: 'amount' });
  }
  REP_LAST = { cols: [{ k:'kind', label:L('النوع','Type') }, ...cols.slice(0, 4)], rows: ex.map(r => ({ ...r, kind: t('expense') })).concat(inc.map(r => ({ ...r, kind: t('income') }))) };
  let xk = 'expense';
  box.querySelectorAll('[data-xk]').forEach(b => b.onclick = () => { xk = b.dataset.xk; box.querySelectorAll('[data-xk]').forEach(x => x.classList.toggle('on', x === b));
    box.querySelector('#xcWL').style.display = xk === 'advance' ? '' : 'none';
    box.querySelector('#xcR').placeholder = xk === 'advance' ? L('اختياري','Optional') : L('مثلاً: كهربا، إيجار، تنظيف','e.g. electricity, rent, cleaning'); });
  const saveBtn = box.querySelector('#xcSave');
  saveBtn.onclick = async () => {
    const day = box.querySelector('#xcD').value, amount = +box.querySelector('#xcA').value, wid = box.querySelector('#xcW').value;
    let reason = box.querySelector('#xcR').value.trim();
    if (xk === 'advance'){
      if (!wid) return toast(L('اختار العامل','Pick the worker'), true);
      reason = `سلفة — ${wName(wid)}${reason ? ' — ' + reason : ''}`;
    }
    if (!day || !(amount > 0) || !reason) return toast(L('اكتب اليوم والمبلغ والسبب','Enter the day, amount and reason'), true);
    saveBtn.disabled = true;
    const at = day === localDate() ? new Date() : new Date(day + 'T12:00:00');
    const row = { id: uuid(), kind: xk === 'advance' ? 'expense' : xk, amount, reason, staff_id: S.user.id, shift_id: null, created_at: at.toISOString(), ...(xk === 'advance' ? { worker_id: wid } : {}) };
    const { error } = await sb.from('cash_entries').insert(row);
    if (error){ saveBtn.disabled = false; return toast(error.message, true); }
    logAct(xk, { amount, reason, day });
    const dayTxt = new Date(day + 'T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { weekday:'long', day:'numeric', month:'long' });
    if (at >= from && at < to) { toast(`${t('saved')} · ${dayTxt}`); return repExp(from, to, box); }
    // the day is outside the dates on screen: jump to that day so the new entry is visible
    repState.preset = 'custom'; repState.from = repState.to = day; toast(`${t('saved')} · ${dayTxt}`); viewReports($('#view'));
  };
  if (box._delH) box.removeEventListener('click', box._delH);
  box._delH = async e => {
    const b = e.target.closest('[data-delcash]'); if (!b) return;
    if (!(await confirmBox(L('مسح البند ده؟','Delete this entry?'), L('مسح','Delete')))) return;
    const { error } = await sb.from('cash_entries').delete().eq('id', b.dataset.delcash);
    if (error) return toast(error.message, true);
    logAct('cash_delete', { id: b.dataset.delcash }); toast(L('اتمسح','Deleted')); repExp(from, to, box);
  };
  box.addEventListener('click', box._delH);
}
async function repBuy(from, to, box){
  const [pur, debt] = await Promise.all([
    fetchAll('purchases', 'id,supplier_id,created_at,status,total', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString())),
    fetchAll('supplier_debt', '*')]);
  const by = {};
  for (const s of S.suppliers) by[s.id] = { name: s.name, deliveries: 0, total: 0, owed: +(debt.find(d => d.supplier_id === s.id)?.owed || 0) };
  for (const p of pur.filter(p => p.status !== 'cancelled')){ const o = by[p.supplier_id] ||= { name: '?', deliveries: 0, total: 0, owed: 0 }; o.deliveries++; o.total += +p.total; }
  const rows = Object.values(by).filter(o => o.deliveries || o.owed);
  box.innerHTML = kpiRow([[L('مشتريات الفترة','Bought in period'), M(sum(rows, r => r.total)), 'main'], [L('علينا للموردين كلهم','We owe all suppliers'), M(sum(Object.values(by), r => r.owed))]]);
  repTable(box, [{ k:'name', label:t('supplier') }, { k:'deliveries', label:L('استلامات','Deliveries'), num:1 }, { k:'total', label:L('في الفترة','In period'), num:1, fmt:M }, { k:'owed', label:L('علينا دلوقتي','Owed now'), num:1, fmt:M, cls: r => r.owed > 0 ? 'down' : '' }], rows, { search:false, sortBy:'total' });
}
async function repWaste(from, to, box){
  const moves = await movesRange(from, to, 'waste');
  const rows = moves.map(m => ({ time: timeFmt(m.created_at), name: pName(prodById(m.product_id)), qty: r2(-m.qty_change), reason: m.note || '', value: r2(-m.qty_change * (+m.unit_cost || 0)), who: staffName(m.staff_id) }));
  box.innerHTML = kpiRow([[L('قيمة الهالك','Wastage value'), M(sum(rows, r => r.value)), 'main'], [L('مرات','Entries'), rows.length]]);
  repTable(box, [{ k:'time', label:L('الوقت','Time') }, { k:'name', label:t('name') }, { k:'qty', label:L('الكمية','Qty'), num:1 }, { k:'reason', label:t('reason') }, { k:'value', label:L('القيمة','Value'), num:1, fmt:M }, { k:'who', label:L('مين','Who') }], rows, { sortBy:'value' });
}

/* ---------- Sales: every receipt, and every shift with its cash count (manager web) ---------- */
const salesTab = { tab: 'receipts', day: localDate(), kind: 'all', pay: 'all', who: 'all', sort: null, dir: -1 };
function viewSales(el){
  el.className = 'view';
  const tabs = [['receipts', L('الفواتير','Receipts')], ['shifts', L('الورديات','Shifts')]];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${salesTab.tab===k?'on':''}">${n}</button>`).join('')}</div><div id="slBody">…</div>`;
  $$('.tabs button', el).forEach(b => b.onclick = () => { salesTab.tab = b.dataset.t; viewSales(el); });
  (salesTab.tab === 'receipts' ? salesReceipts : salesShifts)($('#slBody')).catch(e => { $('#slBody').textContent = t('offline') + ' — ' + e.message; });
}
const staffName = id => S.staff.find(s => s.id === id)?.name || '';
const kindTag = k => k === 'sale' ? `<span class="tag green">${L('بيع','Sale')}</span>` : k === 'return' ? `<span class="tag red">${L('مرتجع','Return')}</span>` : `<span class="tag orange">${L('استبدال','Exchange')}</span>`;

/* The day's receipts. Click #, time, discount or total to sort (again to turn it round, a third time to clear it); type, cashier and payment are lists to pick from, right in the header. */
async function salesReceipts(box){
  box.innerHTML = `<div class="row" style="margin-bottom:12px"><label>${L('اليوم','Day')}<input type="date" id="sdDay" value="${salesTab.day}"></label>
    <button class="btn alt" id="sdCsv" style="align-self:end">${L('مبيعات اليوم بالصنف (CSV)','Day by item (CSV)')}</button></div>
    <div id="sdSum"></div><div id="sdBar" class="sd-bar"></div><div id="sdList" class="scroll">…</div>`;
  let rows = [];
  const T = salesTab, val = { no: s => +s.bill_no, time: s => +new Date(s.created_at), disc: s => +s.discount || 0, total: s => +s.total };
  // a sale a waiter made is under his name; the rest are under the cashier who was signed in
  const whoOf = s => s.waiter_name ? 'w:' + s.waiter_name : 's:' + s.staff_id, whoTxt = k => k.slice(0, 2) === 'w:' ? k.slice(2) : staffName(k.slice(2)) || '—';
  const draw = () => {
    const list = rows.filter(s => (T.kind === 'all' || s.kind === T.kind) && (T.pay === 'all' || (s.payment === 'instapay') === (T.pay === 'instapay')) && (T.who === 'all' || whoOf(s) === T.who))
      .sort((x, y) => T.sort ? (val[T.sort](x) - val[T.sort](y)) * T.dir || y.bill_no - x.bill_no : val.time(y) - val.time(x) || y.bill_no - x.bill_no);   // nothing chosen: the newest first
    const on = T.kind !== 'all' || T.pay !== 'all' || T.who !== 'all';
    const whos = [...new Set(rows.map(whoOf).concat(T.who === 'all' ? [] : [T.who]))].sort((x, y) => (x[0] === y[0] ? whoTxt(x).localeCompare(whoTxt(y)) : x[0] === 's' ? -1 : 1));
    const sort = (k, n) => `<th><button class="th-s ${T.sort === k ? 'on' : ''}" data-so="${k}">${n} <i>${T.sort === k ? (T.dir > 0 ? '▲' : '▼') : '↕'}</i></button></th>`;
    const pick = (k, n, opts) => `<th><select class="th-f ${T[k] !== 'all' ? 'on' : ''}" data-fi="${k}" title="${n}"><option value="all">${n}: ${t('all')}</option>${opts.map(([v, x]) => `<option value="${esc(v)}" ${T[k] === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></th>`;
    $('#sdBar', box).innerHTML = on ? `<b>${list.length}</b> ${L('فاتورة','receipts')} · <b class="num">${money(r2(sum(list, s => s.total)))}</b> <button class="btn alt sm" id="sdAll">✕ ${L('اعرض الكل','Show all')}</button>` : '';
    $('#sdList', box).innerHTML = rows.length ? `<table class="sd"><thead><tr>${sort('no', '#')}${sort('time', L('الوقت','Time'))}
        ${pick('kind', L('النوع','Type'), [['sale', L('بيع','Sale')], ['return', L('مرتجع','Return')], ['exchange', L('استبدال','Exchange')]])}
        ${pick('who', L('الكاشير','Cashier'), whos.map(k => [k, whoTxt(k)]))}<th>${L('الجهاز','Till')}</th>
        ${pick('pay', L('الدفع','Payment'), [['cash', t('cash')], ['instapay', t('instapay')]])}${sort('disc', t('discount'))}${sort('total', t('total'))}<th></th></tr></thead><tbody>
      ${list.map(s => `<tr class="click" data-s="${s.id}"><td class="num">${s.bill_no}</td><td>${fmtTime(s.created_at)}</td>
        <td>${kindTag(s.kind)}</td><td>${esc(staffName(s.staff_id))}${s.waiter_name ? ` <span class="tag blue">${esc(s.waiter_name)}</span>` : ''}</td><td>${esc(s.device || '')}</td><td>${s.payment === 'instapay' ? t('instapay') : t('cash')}</td>
        <td class="num">${+s.discount ? money(s.discount) : ''}</td><td class="num ${+s.total < 0 ? 'down' : ''}"><b>${money(s.total)}</b></td>
        <td>${isOwner() ? `<button class="btn alt sm" data-sdel="${s.id}" title="${L('مسح الفاتورة','Delete receipt')}">✕</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="9" class="muted">${L('مفيش فواتير بالاختيار ده.','No receipts match this choice.')}</td></tr>`}</tbody></table>`
      : `<p class="muted">${L('مفيش فواتير في اليوم ده.','No receipts that day.')}</p>`;
    $$('[data-so]', box).forEach(h => h.onclick = () => { const k = h.dataset.so, first = k === 'time' || k === 'no' ? 1 : -1; if (T.sort !== k){ T.sort = k; T.dir = first; } else if (T.dir === first) T.dir = -first; else T.sort = null; draw(); });   // time: first to last; money: biggest first
    $$('[data-fi]', box).forEach(f => f.onchange = () => { T[f.dataset.fi] = f.value; draw(); });
    const all = $('#sdAll', box); if (all) all.onclick = () => { T.kind = T.pay = T.who = 'all'; draw(); };
    $$('[data-s]', box).forEach(r => r.onclick = e => { if (e.target.closest('[data-sdel]')) return; showReceipt(rows.find(s => s.id === r.dataset.s), load); });
    $$('[data-sdel]', box).forEach(b => b.onclick = () => deleteSale(rows.find(s => s.id === b.dataset.sdel), load));
  };
  const load = async () => {
    T.day = $('#sdDay').value;
    const from = startOfDay(new Date(T.day)), to = addDays(from, 1);
    daySummary($('#sdSum'), T.day);
    rows = await fetchAll('sales', 'id,bill_no,created_at,kind,payment,total,discount,staff_id,device,customer_id,waiter_name', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at', { ascending: false }));
    draw();
  };
  $('#sdDay').onchange = load;
  $('#sdCsv').onclick = () => exportDaySales(T.day).catch(e => toast(e.message, true));
  await load();
}

async function deleteSale(s, after){
  if (!s || !isOwner()) return;
  const what = s.kind === 'sale' ? L('البيعة','sale') : s.kind === 'return' ? L('المرتجع','return') : L('الاستبدال','exchange');
  if (!(await confirmBox(L(`مسح فاتورة #${s.bill_no} (${money(s.total)})؟ الأصناف هترجع للمخزون زي ما كانت، والفاتورة هتختفي من المبيعات والتقارير. مش هينفع ترجعها.`,
    `Delete receipt #${s.bill_no} (${money(s.total)})? Its items go back to stock as before, and it disappears from sales and reports. This can't be undone.`), L('مسح الفاتورة','Delete receipt')))) return false;
  const { data, error } = await sb.rpc('delete_sale', { sid: s.id });
  if (error) { toast(/function|schema cache/i.test(error.message) ? L('مسح الفواتير لسه مش متفعّل في قاعدة البيانات','Deleting receipts is not set up in the database yet') : error.message, true); return false; }
  logAct('sale_delete', { bill_no: s.bill_no, kind: s.kind, total: s.total });
  toast(L(`اتمسحت فاتورة #${s.bill_no}`, `Receipt #${s.bill_no} deleted`)); await refreshData(); if (after) after();
  return true;
}

async function showReceipt(s, after){
  const { data, error } = await sb.from('sale_items').select('*').eq('sale_id', s.id).order('id');
  if (error) return toast(error.message, true);
  const m = modal(`<h3>${L('فاتورة','Receipt')} #${s.bill_no} ${kindTag(s.kind)}</h3><div class="muted">${timeFmt(s.created_at)} · ${esc(staffName(s.staff_id))} · ${esc(s.device || '')}${s.waiter_name ? ` · ${L('ويتر','Waiter')}: <b>${esc(s.waiter_name)}</b>` : ''}</div>
    <table><thead><tr><th>${L('الصنف','Item')}</th><th>${L('الكمية','Qty')}</th><th>${t('price')}</th><th>${t('discount')}</th><th>${t('total')}</th></tr></thead><tbody>
    ${data.map(i => `<tr><td>${esc(i.name)}${i.options ? ` <span class="muted">(${esc(Object.values(i.options).join('، '))})</span>` : ''}</td><td class="num">${r2(i.qty)}</td><td class="num">${money(i.unit_price)}</td>
      <td class="num">${+i.discount ? money(i.discount) : ''}</td><td class="num">${money(i.line_total)}</td></tr>`).join('')}</tbody></table>
    <div class="tot big"><span>${t('total')}</span><span class="num">${money(s.total)}</span></div>
    <div class="row" style="align-items:center;gap:10px;margin-top:8px"><span class="muted">${L('اتدفعت','Paid by')}</span>
      ${isOwner() ? `<div class="seg3" id="rcPay">${[['cash', L('كاش','Cash')], ['instapay', 'InstaPay']].map(([k, n]) => `<button data-p="${k}" class="${s.payment === k ? 'on' : ''}">${n}</button>`).join('')}</div>`
        : `<b>${s.payment === 'instapay' ? 'InstaPay' : L('كاش','Cash')}</b>`}</div>
    <div class="foot">${isOwner() ? `<button class="btn danger" data-del>${L('مسح الفاتورة','Delete receipt')}</button>` : ''}<button class="btn alt" data-x autofocus>${t('close')}</button></div>`);
  m.el.querySelector('[data-x]').onclick = () => m.close();
  const del = m.el.querySelector('[data-del]'); if (del) del.onclick = async () => { if (await deleteSale(s, after)) m.close(); };
  $$('#rcPay button', m.el).forEach(b => b.onclick = async () => {
    if (b.dataset.p === s.payment) return;
    let total; try { total = await switchPayment(s.id, b.dataset.p); } catch (e) { return toast(e.message, true); }
    logAct('sale_payment', { bill_no: s.bill_no, from: s.payment, to: b.dataset.p }); s.payment = b.dataset.p;
    if (total !== +s.total){ s.total = total; m.el.querySelector('.tot.big .num').textContent = money(total); }
    $$('#rcPay button', m.el).forEach(x => x.classList.toggle('on', x === b)); toast(t('saved')); if (after) after();
  });
}

async function salesShifts(box){
  const rows = await fetchAll('shifts', '*', q => q.order('opened_at', { ascending: false }).limit(200));
  const fl = cashFloat();
  box.innerHTML = `<table><thead><tr><th>${L('فتحت','Opened')}</th><th>${L('اتقفلت','Closed')}</th><th>${L('الكاشير','Cashier')}</th><th>${L('الجهاز','Till')}</th><th>${L('المفروض','Expected')}</th><th>${t('counted')}</th><th>${t('difference')}</th><th>${L('ملاحظة','Note')}</th></tr></thead><tbody>
    ${rows.map(s => { const exp = s.expected_cash != null ? +s.expected_cash - fl : null, cnt = s.counted_cash != null ? +s.counted_cash - fl : null, d = exp != null && cnt != null ? r2(cnt - exp) : null;
      return `<tr><td>${timeFmt(s.opened_at)}</td><td>${s.closed_at ? timeFmt(s.closed_at) : `<span class="tag green">${L('مفتوحة','Open')}</span>`}</td><td>${esc(staffName(s.staff_id))}</td><td>${esc(s.device || '')}</td>
        <td class="num">${exp != null ? money(exp) : ''}</td><td class="num">${cnt != null ? money(cnt) : ''}</td>
        <td class="num ${d < 0 ? 'down' : d > 0 ? 'up' : ''}">${d != null ? (d > 0 ? '+' : '') + money(d) : ''}</td><td>${esc(s.note || '')}</td></tr>`; }).join('')}</tbody></table>`;
}

/* ---------- Nexchar history (kept apart, only for looking back and for restock quantities) ---------- */
async function repNxDays(from, to, box){
  const rows = await fetchAll('nexchar_daily', '*', q => q.gte('day', localDate(from)).lt('day', localDate(to)).order('day'));
  const tot = sum(rows, r => +r.total), rc = sum(rows, r => +r.receipts);
  box.innerHTML = kpiRow([[L('المبيعات','Sales'), M(tot), 'main'], [L('فواتير','Receipts'), rc], [L('متوسط الفاتورة','Average receipt'), M(rc ? tot / rc : 0)], [L('متوسط اليوم','Average per day'), M(tot / Math.max(1, rows.length))]])
    + `<p class="muted">${L('دي مبيعات نكستشار زي ما هي. مش داخلة في الخزنة ولا الأرباح في البرنامج الجديد.','These are Nexchar sales as they were. They are not part of cash or profit in the new system.')}</p>`;
  if (rows.length > 1 && rows.length <= 62) box.insertAdjacentHTML('beforeend', `<div class="section">${bars(rows.map(r => ({ k: r.day.slice(5), v: r2(+r.total) })))}</div>`);
  repTable(box, [{ k:'day', label:L('اليوم','Day') }, { k:'receipts', label:L('فواتير','Receipts'), num:1 }, { k:'total', label:L('المبيعات','Sales'), num:1, fmt:M }],
    rows.map(r => ({ ...r, total: +r.total })), { search:false });
}
async function repNxItems(from, to, box){
  const raw = await fetchAll('nexchar_item_sales', '*', q => q.gte('day', localDate(from)).lt('day', localDate(to)));
  const by = {};
  for (const r of raw){ const p = r.product_id ? prodById(r.product_id) : null; const k = r.product_id || r.name;
    const o = by[k] ||= { name: p ? pName(p) : r.name, cat: p ? catName(S.categories.find(c => c.id === p.category_id)) : '', unit: p?.unit, qty: 0, sales: 0, cost: 0, days: new Set() };
    o.qty += +r.qty; o.sales += +r.total; o.cost += +r.cost; if (+r.qty > 0) o.days.add(r.day); }
  const nDays = Math.max(1, Math.round((to - from) / 864e5));
  const rows = Object.values(by).map(o => ({ name: o.name, cat: o.cat, qty: r2(o.qty), perDay: r2(o.qty / nDays), perMonth: r2(o.qty / nDays * 30), sales: r2(o.sales), profit: r2(o.sales - o.cost), days: o.days.size }));
  box.innerHTML = kpiRow([[L('المبيعات','Sales'), M(sum(rows, r => r.sales)), 'main'], [L('الربح','Profit'), M(sum(rows, r => r.profit))], [L('أصناف','Items'), rows.length]])
    + `<p class="muted">${L('"في الشهر" = متوسط البيع في الفترة دي × 30 يوم. ده اللي بيتحسب منه المشتريات.','"Per month" = average in this period × 30 days. Purchases are worked out from this.')}</p>`;
  repTable(box, [{ k:'name', label:t('name') }, { k:'cat', label:t('category') }, { k:'qty', label:L('اتباع','Sold'), num:1 }, { k:'perDay', label:L('في اليوم','Per day'), num:1 },
    { k:'perMonth', label:L('في الشهر','Per month'), num:1 }, { k:'days', label:L('أيام اتباع فيها','Days sold'), num:1 }, { k:'sales', label:L('المبيعات','Sales'), num:1, fmt:M }, { k:'profit', label:L('الربح','Profit'), num:1, fmt:M }],
    rows, { sortBy:'sales' });
}
