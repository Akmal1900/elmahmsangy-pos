/* Workers & salaries, monthly costs, and the daily InstaPay / cash sheet (manager only). */

const MON = { ym: store.get('monYm', localDate().slice(0, 7)), wTab: 'sum', mTab: 'sheet' };
const ymDays = ym => { const [y, m] = ym.split('-').map(Number); const n = new Date(y, m, 0).getDate(); return Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`); };
const ymShift = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const ymName = ym => new Date(ym + '-15T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric' });
const dayName = d => new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short' });
const dayNum = d => +d.slice(8);
const num = v => v === '' || v == null ? null : +v;
const M2 = v => money(r2(v));

function monthNav(onChange){
  return { html: `<div class="mon-nav"><button class="btn alt sm" data-mn="-1">‹</button><input type="month" id="monYm" value="${MON.ym}"><button class="btn alt sm" data-mn="1">›</button><b>${ymName(MON.ym)}</b></div>`,
    wire(el){
      $$('[data-mn]', el).forEach(b => b.onclick = () => { MON.ym = ymShift(MON.ym, +b.dataset.mn); store.set('monYm', MON.ym); onChange(); });
      const i = $('#monYm', el); if (i) i.onchange = () => { if (i.value) { MON.ym = i.value; store.set('monYm', MON.ym); onChange(); } };
    } };
}

/* ---------------- payroll maths ---------------- */
// advances taken from the drawer (expenses marked سلفة) for a worker, by day
async function drawerAdvances(fromDay, toDay){
  const { data, error } = await sb.from('cash_entries').select('worker_id,amount,reason,created_at').not('worker_id', 'is', null)
    .gte('created_at', new Date(fromDay + 'T00:00:00').toISOString()).lt('created_at', addDays(new Date(toDay + 'T00:00:00'), 1).toISOString()).order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(c => ({ worker_id: c.worker_id, day: localDate(new Date(c.created_at)), amount: +c.amount, reason: c.reason || '' }));
}
// target: what a waiter sells in one day (all his receipts added up, as really paid) reaches a step; the highest step he reached is his bonus for that day
const targetCfg = () => { const x = S.settings.target?.tiers; return { tiers: (x?.length ? x : [{ at: 1000, bonus: 20 }, { at: 2000, bonus: 60 }]).map(k => ({ at: +k.at, bonus: +k.bonus })).sort((a, b) => a.at - b.at) }; };
const targetPay = (total, c = targetCfg()) => c.tiers.filter(x => +total + 0.001 >= x.at).at(-1)?.bonus || 0;
function targetDays(list, c = targetCfg()){
  const by = {}; for (const s of list){ const d = localDate(new Date(s.created_at)); (by[d] = by[d] || { day: d, list: [], total: 0 }).list.push(s); }
  return Object.values(by).map(d => { d.list.sort((a, b) => b.created_at.localeCompare(a.created_at)); d.total = r2(sum(d.list, s => +s.total)); d.pay = targetPay(d.total, c); return d; }).sort((a, b) => b.day.localeCompare(a.day));
}
const waiterSales = (fromDay, toDay) => fetchAll('sales', 'id,bill_no,created_at,kind,payment,total,discount,staff_id,device,waiter_id,waiter_name', q => q.not('waiter_id', 'is', null)
  .gte('created_at', new Date(fromDay + 'T00:00:00').toISOString()).lt('created_at', addDays(new Date(toDay + 'T00:00:00'), 1).toISOString())).then(r => r.filter(s => s.waiter_id && s.kind === 'sale'));
// Salaries for any dates. The salary of a month is what was typed for it, or the worker's usual monthly salary; part of a month takes its share of the days.
async function payrollRange(fromDay, toDay){
  const m1 = fromDay.slice(0, 7), m2 = toDay.slice(0, 7);
  const [ws, pays, adv, wSales, wItems] = await Promise.all([sb.from('workers').select('*').order('name'), sb.from('worker_pay').select('*').gte('month', m1 + '-01').lte('month', m2 + '-01'),
    drawerAdvances(fromDay, toDay), waiterSales(fromDay, toDay), workerItems(fromDay, toDay)]);
  if (ws.error || pays.error) throw ws.error || pays.error;
  const out = [], tc = targetCfg();
  for (const w of ws.data || []){
    const mine = pays.data.filter(x => x.worker_id === w.id), off = (k, day) => !!mine.find(x => x.month.slice(0, 7) === day.slice(0, 7))?.skip?.includes(k);   // crossed out on that month's salary: not counted
    const tds = targetDays(wSales.filter(s => s.waiter_id === w.id), tc), advs = adv.filter(a => a.worker_id === w.id), took = wItems.filter(r => r.worker_id === w.id), on = took.filter(r => !off('took', localDate(new Date(r.taken_at))));
    const target = sum(tds.filter(d => !off('target', d.day)), d => d.pay), full = { target: sum(tds, d => d.pay), adv: sum(advs, a => a.amount), took: sum(took, witTotal) };
    let salary = 0, typed = null;
    for (let m = m1; m <= m2; m = ymShift(m, 1)){
      const row = mine.find(x => x.month.slice(0, 7) === m && x.salary != null), days = ymDays(m);
      if (row) typed = +row.salary;
      const month = row ? +row.salary : w.active && m >= localDate(new Date(w.created_at)).slice(0, 7) ? +w.salary || 0 : 0;
      salary += month * days.filter(d => d >= fromDay && d <= toDay).length / days.length;
    }
    if (!w.active && typed == null && !full.target && !took.length && !advs.length) continue;
    const t = { w, typed, salary, target, advs, full, skip: mine.find(x => x.month.slice(0, 7) === m2)?.skip || [], pay: mine.find(x => x.month.slice(0, 7) === m2 && x.paid_on) || null, advance: sum(advs.filter(a => !off('adv', a.day)), a => a.amount), took: sum(on, witTotal), tookCost: sum(took, r => r.qty * r.unit_cost) };
    t.earned = salary + target;   // the target is paid with the month's salary
    t.cost = t.earned + t.full.adv - t.advance;   // an advance that is not taken off the salary is money paid on top of it
    t.net = t.earned - t.advance - t.took; out.push(t);
  }
  return out;
}
// Monthly costs (rent…) spread over the days of their month, for any range.
async function monthlyCostsRange(fromDay, toDay){
  const { data } = await sb.from('monthly_costs').select('*').gte('month', fromDay.slice(0, 7) + '-01').lte('month', toDay.slice(0, 7) + '-01');
  let total = 0;
  for (const c of data || []){
    const days = ymDays(c.month.slice(0, 7)), inRange = days.filter(d => d >= fromDay && d <= toDay).length;
    total += (+c.amount || 0) * inRange / days.length;
  }
  return total;
}

/* ---------------- Workers page ---------------- */
function viewWorkers(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  const tabs = [['sum', L('مرتبات الشهر','Month salaries')], ['target', L('التارجت','Target')], ['items', L('حاجات من المحل','Taken from the store')], ['list', L('العمال','Workers')]];
  el.innerHTML = `<div class="tabs">${tabs.map(([k, n]) => `<button data-t="${k}" class="${MON.wTab === k ? 'on' : ''}">${n}</button>`).join('')}</div><div id="wkBody"></div>`;
  $$('.tabs button', el).forEach(b => b.onclick = () => { MON.wTab = b.dataset.t; TGT.who = TGT.day = null; viewWorkers(el); });
  const body = $('#wkBody', el);
  if (!tabs.some(([k]) => k === MON.wTab)) MON.wTab = 'sum';
  ({ sum: wkSummary, target: wkTarget, items: wkItems, list: wkList })[MON.wTab](body);
}

/* The month's salaries: he works out the days on paper and types the salary; advances and what was taken from the store come off it. */
async function wkSummary(box){
  box.innerHTML = '…';
  const days = ymDays(MON.ym), again = () => wkSummary(box), nav = monthNav(again); let rows;
  try { rows = await payrollRange(days[0], days.at(-1)); } catch { return box.innerHTML = `<p class="muted">${t('offline')}</p>`; }
  const target = rows.some(r => r.full.target);
  // a number with its ×: crossed out = not counted in what he gets
  const cell = (r, k, attr) => { const v = r.full[k], x = r.skip.includes(k), txt = x ? `<s class="muted">${M2(v)}</s>` : M2(v); if (!v) return '<td></td>';
    return `<td class="num"><span class="xo">${attr ? `<button class="btn alt sm" data-${attr}="${r.w.id}" title="${L('شوفها بالتفصيل','See the details')}">${txt}</button>` : txt}<button class="xo-b ${x ? 'on' : ''}" ${r.pay ? 'disabled' : ''} data-xo="${k}" data-xw="${r.w.id}" title="${x ? L('رجّعها تتحسب','Count it again') : L('اشطبها، متتحسبش','Cross it out, don\'t count it')}">${x ? '↺' : '×'}</button></span></td>`; };
  box.innerHTML = `<div class="row" style="justify-content:flex-end;margin-bottom:10px">${nav.html}</div>
    ${kpiRowM([[L('مرتبات الشهر','Salaries this month'), M2(sum(rows, r => r.earned))], [L('السلف','Advances'), M2(sum(rows, r => r.advance))], [L('حاجات من المحل','Taken from the store'), M2(sum(rows, r => r.took))], [L('يتقبض','Still to pay'), M2(sum(rows, r => r.net)), 'main']])}
    ${rows.length ? `<div class="table-wrap"><table class="sal"><thead><tr><th>${L('العامل','Worker')}</th><th>${L('راتب الشهر','Salary for the month')}</th>${target ? `<th>+ ${L('التارجت','Target')}</th>` : ''}<th>− ${L('سلف','Advances')}</th><th>− ${L('حاجات من المحل','From the store')}</th><th>${L('يقبض','To pay')}</th></tr></thead><tbody>
      ${rows.map(r => `<tr data-w="${r.w.id}"><td><b>${esc(r.w.name)}</b>${r.w.active ? '' : ` <span class="tag">${L('متوقف','Inactive')}</span>`}</td>
        <td><input type="number" step="any" min="0" inputmode="decimal" data-sal="${r.w.id}" ${r.pay ? `disabled title="${L('اتدفع. رجّعه من صفحة الشهر الأول عشان تغيره','Paid. Undo it on the Month page first to change this')}"` : ''} value="${r.typed ?? ''}" placeholder="${r2(r.salary)}"></td>${target ? cell(r, 'target') : ''}${cell(r, 'adv', 'adv')}${cell(r, 'took', 'took')}<td class="num sal-net ${r.net < 0 ? 'down' : ''}"><b>${M2(r.net)}</b>${r.pay ? ` <span class="tag green" title="${fmtDate(new Date(r.pay.paid_on + 'T12:00:00'))}">✓ ${L('اتدفع','Paid')}</span>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
    <p class="muted">${L('اكتب راتب الشهر النهائي لكل عامل. لو سبت الخانة فاضية بيتحسب مرتبه الشهري العادي (الرقم الباهت).','Type each worker\'s final salary for the month. If the box is empty, his usual monthly salary is used (the faint number).')}${target ? ' ' + L('التارجت بيتزود لوحده، فمتحسبوش في الراتب.','The target is added by itself, so leave it out of the salary.') : ''} ${L('علامة × بتشطب الرقم وميتحسبش.','× crosses a number out, so it is not counted.')}</p>
    <button class="btn alt" id="wkCsv">${L('تنزيل CSV','Download CSV')}</button>` : `<div class="empty muted">${L('ضيف العمال الأول من تبويب "العمال".','Add your workers first in the "Workers" tab.')}</div>`}`;
  nav.wire(box);
  $$('[data-sal]', box).forEach(i => { i.onkeydown = e => { if (e.key === 'Enter') i.blur(); };
    i.onchange = async () => {
      const id = i.dataset.sal, month = MON.ym + '-01', v = num(i.value), r = rows.find(x => x.w.id === id);
      if (v != null && !(v >= 0)) { i.value = r.typed ?? ''; return toast(L('اكتب رقم صح','Enter a valid number'), true); }
      const { error } = await sb.from('worker_pay').upsert({ worker_id: id, month, salary: v == null ? null : r2(v), updated_at: new Date().toISOString() }, { onConflict: 'worker_id,month' });
      if (error){ i.value = r.typed ?? ''; return toast(error.message, true); }
      logAct('worker_salary', { name: r.w.name, month: MON.ym, salary: v }); toast(t('saved')); if (box.isConnected && $('[data-sal]', box)) again();
    }; });
  $$('[data-xo]', box).forEach(b => b.onclick = async () => {
    const r = rows.find(x => x.w.id === b.dataset.xw), k = b.dataset.xo, skip = r.skip.includes(k) ? r.skip.filter(x => x !== k) : [...r.skip, k]; b.disabled = true;
    const { error } = await sb.from('worker_pay').upsert({ worker_id: r.w.id, month: MON.ym + '-01', skip, updated_at: new Date().toISOString() }, { onConflict: 'worker_id,month' });
    if (error){ b.disabled = false; return toast(error.message, true); }
    logAct('worker_skip', { name: r.w.name, month: MON.ym, skip }); if (box.isConnected && $('[data-sal]', box)) again(); });
  $$('[data-took]', box).forEach(b => b.onclick = () => { WIT.who = b.dataset.took; MON.wTab = 'items'; viewWorkers($('#view')); });
  $$('[data-adv]', box).forEach(b => b.onclick = () => { const r = rows.find(x => x.w.id === b.dataset.adv), why = x => x.replace(/^سلفة\s*—\s*/, '').replace(r.w.name, '').replace(/^\s*—\s*/, '').trim();
    const m = modal(`<h3>${L('سلف','Advances')}: ${esc(r.w.name)} <span class="muted" style="font-weight:400">${ymName(MON.ym)}</span></h3>
      <table><tbody>${r.advs.map(a => `<tr><td><b>${dayNum(a.day)}/${+a.day.slice(5, 7)}</b> <span class="muted">${dayName(a.day)}</span></td><td class="muted">${esc(why(a.reason))}</td><td class="num">${M2(a.amount)}</td></tr>`).join('')}</tbody></table>
      <div class="tot big"><span>${L('المجموع','Total')}</span><span class="num">${M2(r.full.adv)}</span></div><div class="foot"><button class="btn alt" data-x>${L('قفل','Close')}</button></div>`);
    m.el.querySelector('[data-x]').onclick = () => m.close(); });
  if (rows.length) $('#wkCsv', box).onclick = () => downloadFile(`salaries-${MON.ym}.csv`, [csvRow(['worker','salary','target','advances','from_store','to_pay'])]
    .concat(rows.map(r => csvRow([r.w.name, r2(r.salary), r2(r.target), r2(r.advance), r2(r.took), r2(r.net)]))).join('\n'));
}
/* What a worker takes from the store: it leaves the stock now, and its price comes off his salary at the end of the month.
   Each item has its own price: the selling price, the cost, or the selling price with a discount. */
const WIT = { who: 'all', to: null, day: '', draft: [] };
const workerItems = (fromDay, toDay) => fetchAll('worker_items', '*', q => q.gte('taken_at', new Date(fromDay + 'T00:00:00').toISOString()).lt('taken_at', addDays(new Date(toDay + 'T00:00:00'), 1).toISOString()).order('taken_at', { ascending: false }));
const witTotal = r => r2(+r.qty * +r.unit_price);
const witPrice = (mode, shelf, cost, off) => mode === 'cost' ? +cost || 0 : mode === 'off' ? r2(shelf * (1 - (+off || 0) / 100)) : +shelf;
const witModes = () => [['sale', L('سعر البيع','Selling price')], ['cost', L('التكلفة','Cost')], ['off', L('خصم','Discount')]];
const witSeg = (r, attr) => `<div class="seg3 rnd">${witModes().map(([k, n]) => `<button data-${attr}="${k}" class="${r.mode === k ? 'on' : ''}">${n}</button>`).join('')}</div>${r.mode === 'off' ? `<input type="number" min="0" max="100" step="any" data-${attr}off value="${r.off || ''}" placeholder="0" style="width:70px;text-align:center"><span class="muted">%</span>` : ''}`;
async function wkItems(box){
  box.innerHTML = '…';
  const days = ymDays(MON.ym), again = () => wkItems(box), nav = monthNav(again);
  let workers, rows;
  try { const w = await sb.from('workers').select('id,name,active').order('name'); if (w.error) throw w.error; workers = w.data; rows = await workerItems(days[0], days.at(-1)); }
  catch { return box.innerHTML = `<p class="muted">${t('offline')}</p>`; }
  const on = workers.filter(w => w.active), nameOf = id => workers.find(w => w.id === id)?.name || '?';
  const show = workers.filter(w => w.active || rows.some(r => r.worker_id === w.id));
  if (WIT.who !== 'all' && !show.some(w => w.id === WIT.who)) WIT.who = 'all';
  if (WIT.who !== 'all' && !WIT.draft.length) WIT.to = WIT.who;
  if (!on.some(w => w.id === WIT.to)) WIT.to = on.length === 1 ? on[0].id : null;
  const mine = WIT.who === 'all' ? rows : rows.filter(r => r.worker_id === WIT.who), all = WIT.who === 'all';
  const label = r => (r.product_id && prodById(r.product_id) ? pName(prodById(r.product_id)) : r.name) + (r.options ? ` (${Object.values(r.options).join('، ')})` : '');
  const unitOf = r => prodById(r.product_id)?.unit || 'piece';
  const kind = r => r.price_mode === 'cost' ? L('بالتكلفة','At cost') : r.price_mode === 'off' ? `${L('خصم','Discount')} ${+r.off_pct}%` : L('سعر البيع','Selling price');
  const card = (id, name, rs) => `<button class="kpi own-card ${WIT.who === id ? 'on' : ''}" data-who="${id}"><div class="k">${esc(name)}</div><div class="v num">${M2(sum(rs, witTotal))}</div><div class="d muted">${rs.length} ${L('حاجة','items')}</div></button>`;
  box.innerHTML = `<div class="row" style="justify-content:flex-end;margin-bottom:10px">${nav.html}</div>
    <div class="kpis">${card('all', L('الكل','Everyone'), rows)}${show.map(w => card(w.id, w.name, rows.filter(r => r.worker_id === w.id))).join('')}</div>
    <div class="card" style="padding:14px;display:grid;gap:10px;margin-bottom:14px"><h3 style="margin:0">${L('سجّل حاجات خدها','Record what he took')}</h3>
      ${on.length ? `<div class="own-pick" id="wiWho">${on.map(w => `<button data-w="${w.id}" class="${WIT.to === w.id ? 'on' : ''}">${esc(w.name)}</button>`).join('')}</div>
      <div class="grid2"><label>${L('ضيف صنف','Add an item')}<input id="wiP" placeholder="${L('اكتب اسم الصنف أو امسح الباركود…','Type an item name or scan a barcode…')}"></label>
        <label>${L('خدها يوم','Day he took it')}<input id="wiD" type="date" value="${WIT.day || localDate()}" max="${localDate()}"></label></div>
      <div id="wiDraft"></div>` : `<p class="muted">${L('ضيف العمال الأول من تبويب "العمال".','Add your workers first in the "Workers" tab.')}</p>`}</div>
    ${mine.length ? `<div class="table-wrap"><table><thead><tr><th>${L('خدها يوم','Taken on')}</th>${all ? `<th>${L('العامل','Worker')}</th>` : ''}<th>${L('الصنف','Item')}</th><th>${L('الكمية','Qty')}</th><th>${L('السعر عليه','His price')}</th><th>${L('الإجمالي','Total')}</th><th>${L('اتسجلت','Recorded')}</th><th></th></tr></thead><tbody>
      ${mine.map(r => { const d = localDate(new Date(r.taken_at)); return `<tr><td><b>${dayNum(d)}/${+d.slice(5, 7)}</b> <span class="muted">${dayName(d)}</span></td>${all ? `<td>${esc(nameOf(r.worker_id))}</td>` : ''}<td>${esc(label(r))}</td><td class="num">${qtyFmt(+r.qty, unitOf(r))}</td>
        <td><button class="btn alt sm" data-ed="${r.id}" title="${L('غيّر السعر','Change the price')}">${kind(r)} ✎</button> <span class="num">${M2(r.unit_price)}</span>${r2(r.unit_price) !== +r.shelf_price ? ` <small class="muted"><s>${M2(r.shelf_price)}</s></small>` : ''}</td>
        <td class="num"><b>${M2(witTotal(r))}</b></td><td class="muted">${timeFmt(r.created_at)}</td><td><button class="btn alt sm" data-del="${r.id}" title="${L('امسحها ورجّعها للمخزون','Delete and put it back in stock')}">✕</button></td></tr>`; }).join('')}
      </tbody><tfoot><tr><td colspan="${all ? 5 : 4}">${L('هيتخصم من المرتب','Comes off the salary')}</td><td class="num"><b>${M2(sum(mine, witTotal))}</b></td><td colspan="2"></td></tr></tfoot></table></div>`
      : `<p class="muted">${L('مفيش حاجة اتسجلت الشهر ده.','Nothing recorded this month.')}</p>`}`;
  nav.wire(box);
  $$('[data-who]', box).forEach(b => b.onclick = () => { WIT.who = b.dataset.who; again(); });
  $$('[data-ed]', box).forEach(b => b.onclick = () => editWorkerItem(rows.find(r => r.id === b.dataset.ed), label, again));
  $$('[data-del]', box).forEach(b => b.onclick = async () => { const r = rows.find(x => x.id === b.dataset.del);
    if (!await confirmBox(L(`تمسح "${label(r)}" من على ${nameOf(r.worker_id)}؟ هترجع للمخزون ومش هتتخصم منه.`, `Delete "${label(r)}" from ${nameOf(r.worker_id)}? It goes back into stock and is not taken off his salary.`), t('delete'))) return;
    const { error } = await sb.rpc('delete_worker_item', { iid: r.id }); if (error) return toast(error.message, true);
    logAct('worker_take_delete', { worker: nameOf(r.worker_id), item: label(r), qty: +r.qty }); dropOldReloads(); await refreshData().catch(() => {}); again(); });
  if (!on.length) return;
  $$('#wiWho [data-w]', box).forEach(b => b.onclick = () => { WIT.to = b.dataset.w; $$('#wiWho [data-w]', box).forEach(x => x.classList.toggle('on', x === b)); drawDraft(); });
  $('#wiD', box).onchange = e => WIT.day = e.target.value;
  const sizeAdd = l => sum(l.size, o => +o.price_delta || 0), shelfOf = l => r2(+l.p.price + sizeAdd(l));
  const costOf = l => S.recipes.some(r => r.product_id === l.p.id && !r.once) ? recipeCost(l.p.id, l.size.map(o => o.id)) + (l.p.track_stock ? +l.p.cost || 0 : 0) : +l.p.cost || 0;
  const priceOf = l => witPrice(l.mode, shelfOf(l), costOf(l), l.off);
  const drawDraft = () => {
    const el = $('#wiDraft', box), D = WIT.draft;
    el.innerHTML = D.map((l, i) => { const os = S.options.filter(o => o.product_id === l.p.id);
      return `<div class="wi-line" data-i="${i}"><div class="grow"><b>${esc(pName(l.p))}</b>${[...new Set(os.map(o => o.group_name))].map(gr => `<div class="chips" style="margin-top:4px">${os.filter(o => o.group_name === gr).map(o => `<button data-sz="${o.id}" class="${l.size.includes(o) ? 'on' : ''}">${esc(o.name)}</button>`).join('')}</div>`).join('')}</div>
        <div class="row" style="gap:6px;align-items:center"><input type="number" step="any" min="0" data-q value="${l.qty}" style="width:80px;text-align:center"><span class="muted">${esc(unitLbl(l.p.unit))}</span></div>
        <div class="row" style="gap:6px;align-items:center">${witSeg(l, 'm')}</div>
        <b class="num wi-t">${M2(r2(l.qty * priceOf(l)))}</b><button class="btn alt sm" data-x title="${t('delete')}">✕</button></div>`; }).join('')
      + (D.length ? `<div class="row" style="justify-content:flex-end;align-items:center;gap:14px;margin-top:10px"><span>${t('total')} <b class="num" id="wiT"></b></span><button class="btn" id="wiSave">${WIT.to ? `${L('سجّل على','Put on')} ${esc(nameOf(WIT.to))}` : L('اختار الاسم','Pick a name')}</button></div>` : '');
    const total = () => { const x = $('#wiT', el); if (x) x.textContent = M2(sum(D, l => r2(l.qty * priceOf(l)))); }; total();
    $$('.wi-line', el).forEach(row => { const l = D[+row.dataset.i], one = () => { row.querySelector('.wi-t').textContent = M2(r2(l.qty * priceOf(l))); total(); };
      row.querySelector('[data-q]').oninput = e => { l.qty = +e.target.value || 0; one(); };
      const off = row.querySelector('[data-moff]'); if (off) off.oninput = () => { l.off = Math.min(100, Math.max(0, +off.value || 0)); one(); };
      row.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { if (b.dataset.m === 'cost' && !costOf(l)) return toast(L('الصنف ده تكلفته مش مكتوبة','This item has no cost yet'), true);
        l.mode = b.dataset.m; drawDraft(); if (l.mode === 'off') $(`.wi-line[data-i="${row.dataset.i}"] [data-moff]`, el)?.focus(); });
      row.querySelectorAll('[data-sz]').forEach(b => b.onclick = () => { const o = S.options.find(x => x.id === b.dataset.sz); l.size = l.size.filter(x => x.group_name !== o.group_name).concat(o); drawDraft(); });
      row.querySelector('[data-x]').onclick = () => { D.splice(+row.dataset.i, 1); drawDraft(); }; });
    const sv = $('#wiSave', el); if (sv) sv.onclick = save;
  };
  const save = async () => {
    const D = WIT.draft, btn = $('#wiSave', box), to = WIT.to;
    if (!to) return toast(L('اختار الاسم','Pick a name'), true);
    if (D.some(l => !(l.qty > 0))) return toast(L('اكتب الكمية','Enter the quantity'), true);
    btn.disabled = true; WIT.id = WIT.id || uuid();   // the same id if it is tried again, so nothing is recorded twice
    const d = $('#wiD', box).value || localDate(), at = d === localDate() ? new Date() : new Date(d + 'T12:00:00');
    const items = D.map(l => ({ product_id: l.p.id, name: l.p.name_ar || l.p.name, qty: r3(l.qty), shelf_price: shelfOf(l), price_mode: l.mode, off_pct: l.mode === 'off' ? l.off : 0,
      options: l.size.length ? Object.fromEntries(l.size.map(o => [o.group_name, o.name])) : null, option_ids: l.size.length ? l.size.map(o => o.id) : undefined }));
    const { error } = await sb.rpc('record_worker_take', { p: { id: WIT.id, taken_at: at.toISOString(), worker_id: to, staff_id: S.user.id, items } }).then(r => r, x => ({ error: x }));
    if (error){ btn.disabled = false; return toast(error.message, true); }
    const memo = store.get('wiMode', {}); D.forEach(l => memo[l.p.id] = [l.mode, l.off]); store.set('wiMode', memo);
    logAct('worker_take', { worker: nameOf(to), items: items.map(i => `${i.name} ×${i.qty}`) });
    WIT.draft = []; WIT.id = null; WIT.day = ''; WIT.who = to; if (ymDays(MON.ym)[0].slice(0, 7) !== d.slice(0, 7)){ MON.ym = d.slice(0, 7); store.set('monYm', MON.ym); }
    dropOldReloads(); await refreshData().catch(() => {}); toast(`${t('saved')} · ${nameOf(to)}`); again();
  };
  itemPicker($('#wiP', box), { filter: p => p.active && !p.is_ingredient, onPick: p => {
    const os = S.options.filter(o => o.product_id === p.id), ex = !os.length && !isLoose(p.unit) && WIT.draft.find(l => l.p.id === p.id);
    if (ex) ex.qty++;
    else { const [mode, off] = store.get('wiMode', {})[p.id] || ['sale', 0];   // the way this item was priced last time
      WIT.draft.push({ p, qty: 1, mode, off, size: [...new Set(os.map(o => o.group_name))].map(gr => os.find(o => o.group_name === gr)) }); }
    drawDraft(); } });
  drawDraft();
}
/* Change how one recorded item is priced for the worker. The stock is not touched. */
function editWorkerItem(r, label, done){
  const l = { mode: r.price_mode, off: +r.off_pct || 0 };
  const m = modal(`<h3>${esc(label(r))}</h3><div id="weB"></div><div class="foot"><button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`), b = m.el.querySelector('#weB');
  const price = () => witPrice(l.mode, +r.shelf_price, +r.unit_cost, l.off), tot = () => { b.querySelector('#weT').textContent = `${M2(price())} × ${+r.qty} = ${M2(r2(r.qty * price()))}`; };
  const draw = () => { b.innerHTML = `<div class="row" style="gap:6px;align-items:center">${witSeg(l, 'm')}</div><div class="tot big" style="margin-top:12px"><span>${L('هيتخصم منه','Comes off his salary')}</span><span class="num" id="weT"></span></div>`; tot();
    b.querySelectorAll('[data-m]').forEach(x => x.onclick = () => { if (x.dataset.m === 'cost' && !+r.unit_cost) return toast(L('الصنف ده تكلفته مش مكتوبة','This item has no cost yet'), true); l.mode = x.dataset.m; draw(); b.querySelector('[data-moff]')?.focus(); });
    const off = b.querySelector('[data-moff]'); if (off) off.oninput = () => { l.off = Math.min(100, Math.max(0, +off.value || 0)); tot(); }; };
  draw();
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = async () => { const { error } = await sb.from('worker_items').update({ price_mode: l.mode, off_pct: l.mode === 'off' ? l.off : 0, unit_price: price() }).eq('id', r.id); if (error) return toast(error.message, true);
    logAct('worker_take_price', { item: label(r), mode: l.mode, off: l.off }); m.close(); toast(t('saved')); done(); };
}
/* Target tab, one step at a time: the waiters → one waiter's days on a calendar → that day's sales. */
const TGT = { who: null, day: null };
function tgNext(total, c){   // the next step he can still reach that day
  const n = c.tiers.find(x => total + 0.001 < +x.at); return n ? { ...n, left: r2(n.at - total), pct: Math.max(0, Math.min(100, total / n.at * 100)) } : null;
}
const tgBar = (total, c) => { const n = tgNext(total, c); return n ? `<div class="tg-bar"><i style="width:${n.pct}%"></i></div><small class="muted">${L(`فاضل ${M2(n.left)} وياخد ${M2(n.bonus)}`, `${M2(n.left)} more for a ${M2(n.bonus)} bonus`)}</small>` : `<div class="tg-bar full"><i style="width:100%"></i></div><small class="up">${L('وصل لأعلى تارجت','Reached the top target')}</small>`; };
async function wkTarget(box){
  box.innerHTML = '…';
  const days = ymDays(MON.ym), c = targetCfg(), today = localDate(), again = () => wkTarget(box);
  const [{ data: workers, error }, sales] = await Promise.all([sb.from('workers').select('id,name,active,is_waiter').order('name'), waiterSales(days[0], days.at(-1)).catch(() => null)]);
  if (error || !sales) return box.innerHTML = `<p class="muted">${t('offline')}</p>`;
  const nameOf = id => workers.find(w => w.id === id)?.name || sales.find(s => s.waiter_id === id)?.waiter_name || '?';
  const of = id => { const l = sales.filter(s => s.waiter_id === id), d = targetDays(l, c); return { id, name: nameOf(id), list: l, days: d, hit: d.filter(x => x.pay > 0).length, sold: sum(l, s => +s.total), pay: sum(d, x => x.pay) }; };
  if (TGT.who && TGT.day && TGT.day.slice(0, 7) === MON.ym) return tgDay(box, of(TGT.who), c, again);
  TGT.day = null;
  if (TGT.who) return tgWaiter(box, of(TGT.who), c, again);
  const nav = monthNav(again), ids = [...new Set([...workers.filter(w => w.active && w.is_waiter).map(w => w.id), ...sales.map(s => s.waiter_id)])], rows = ids.map(of).sort((x, y) => y.sold - x.sold);
  box.innerHTML = `<div class="row wrap" style="justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px"><h3 style="margin:0">${L('الويترز','Waiters')}</h3>${nav.html}</div>
    ${rows.length ? `<div class="tg-cards">${rows.map(r => { const td = r.days.find(x => x.day === today)?.total || 0;
      return `<button class="tg-card" data-tw="${r.id}"><div class="tg-top"><span class="tg-av">${esc(r.name.trim().charAt(0))}</span><b>${esc(r.name)}</b><span class="tg-pay">${M2(r.pay)}<small>${L('مكافأة الشهر','bonus this month')}</small></span></div>
        <div class="tg-nums"><span><b class="num">${M2(r.sold)}</b>${L('مبيعات','sales')}</span><span><b class="num">${r.list.length}</b>${L('فاتورة','receipts')}</span><span><b class="num">${r.hit}</b>${L('يوم وصل فيه','days reached')}</span></div>
        ${MON.ym === today.slice(0, 7) ? `<div class="tg-today"><div class="row" style="justify-content:space-between"><span>${L('النهارده','Today')}</span><b class="num">${M2(td)}</b></div>${tgBar(td, c)}</div>` : ''}</button>`; }).join('')}</div>`
      : `<div class="empty muted">${L('مفيش ويترز لسه. من تبويب "العمال" افتح العامل وعلّم على "ويتر"، واسمه هيظهر على الكاشير.','No waiters yet. In the "Workers" tab open a worker and tick "Waiter": his name then shows on the till.')}</div>`}
    <div class="card tg-rule"><h3 style="margin:0">${L('المكافأة في اليوم الواحد','Bonus for one day')}</h3><div id="tgR"></div>
      <div class="row" style="gap:8px"><button class="btn alt sm" id="tgAdd">+ ${L('درجة','Step')}</button><button class="btn sm" id="tgOk" style="display:none">${t('save')}</button></div>
      <p class="muted" style="margin:0">${L('كل يوم لوحده: بياخد مكافأة أعلى درجة وصلها في اليوم، على المدفوع فعلًا بعد الخصم. بتتضاف لوحدها على مرتبه.','Each day on its own: he gets the bonus of the highest step he reached that day, on what was really paid after discounts. It is added to his salary by itself.')}</p></div>`;
  nav.wire(box);
  $$('[data-tw]', box).forEach(b => b.onclick = () => { TGT.who = b.dataset.tw; TGT.day = null; again(); });
  const ed = c.tiers.map(x => ({ ...x })), dirty = () => { $('#tgOk', box).style.display = ''; };
  const drawRule = () => { const el = $('#tgR', box); el.innerHTML = ed.map((x, i) => `<div class="row wrap" style="gap:8px;align-items:center;margin:6px 0"><span>${L('لو وصل','If he reaches')}</span><input type="number" min="1" step="any" data-at="${i}" value="${x.at ?? ''}" style="width:110px;text-align:center"><span>${L('ج، ياخد','EGP, he gets')}</span><input type="number" min="0" step="any" data-bo="${i}" value="${x.bonus ?? ''}" style="width:90px;text-align:center"><span>${L('ج','EGP')}</span>${ed.length > 1 ? `<button class="btn alt sm" data-rx="${i}" title="${t('delete')}">✕</button>` : ''}</div>`).join('');
    $$('[data-at]', el).forEach(i => i.oninput = () => { ed[+i.dataset.at].at = i.value; dirty(); }); $$('[data-bo]', el).forEach(i => i.oninput = () => { ed[+i.dataset.bo].bonus = i.value; dirty(); });
    $$('[data-rx]', el).forEach(b => b.onclick = () => { ed.splice(+b.dataset.rx, 1); dirty(); drawRule(); }); };
  drawRule();
  $('#tgAdd', box).onclick = () => { ed.push({ at: '', bonus: '' }); dirty(); drawRule(); $(`[data-at="${ed.length - 1}"]`, box).focus(); };
  $('#tgOk', box).onclick = async () => {
    const tiers = ed.map(x => ({ at: +x.at, bonus: +x.bonus })).sort((x, y) => x.at - y.at);
    if (ed.some(x => x.at === '' || x.bonus === '') || tiers.some(x => !(x.at > 0) || !(x.bonus >= 0))) return toast(L('اكتب أرقام صح','Enter valid numbers'), true);
    if (tiers.some((x, i) => i && x.at === tiers[i - 1].at)) return toast(L('فيه درجتين بنفس المبلغ','Two steps have the same amount'), true);
    const { error } = await sb.from('settings').upsert({ key: 'target', value: { tiers } }); if (error) return toast(error.message, true);
    dropOldReloads(); await refreshData().catch(() => {}); logAct('settings', { target: tiers }); toast(t('saved')); again(); };
}
const tgBack = (txt, id) => `<button class="btn alt sm" id="${id}">${LANG === 'ar' ? '→' : '←'} ${esc(txt)}</button>`;
/* One waiter: his month as a calendar, a box per day with what he sold and the bonus of that day. */
function tgWaiter(box, r, c, again){
  const nav = monthNav(again), today = localDate(), all = ymDays(MON.ym), by = Object.fromEntries(r.days.map(d => [d.day, d]));
  const gap = (new Date(all[0] + 'T12:00:00').getDay() + 1) % 7;   // the week starts on Saturday
  const lvl = pay => pay ? Math.min(3, 1 + c.tiers.filter(x => +x.bonus < pay && +x.bonus > 0).length) : 0;
  box.innerHTML = `<div class="row wrap" style="justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px"><div class="row" style="gap:10px;align-items:center">${tgBack(L('كل الويترز','All waiters'), 'tgB1')}<span class="tg-av">${esc(r.name.trim().charAt(0))}</span><h3 style="margin:0">${esc(r.name)}</h3></div>${nav.html}</div>
    ${kpiRowM([[L('مكافأة الشهر','Bonus this month'), M2(r.pay), 'main'], [L('إجمالي المبيعات','Total sales'), M2(r.sold)], [L('عدد الفواتير','Receipts'), r.list.length], [L('أيام وصل فيها للتارجت','Days he reached the target'), r.hit]])}
    <div class="tg-cal"><div class="tg-wd">${Array.from({ length: 7 }, (_, i) => `<span>${new Date(2026, 0, 3 + i).toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'short' })}</span>`).join('')}</div>
      <div class="tg-grid">${'<span></span>'.repeat(gap)}${all.map(d => { const x = by[d];
        return x ? `<button class="tg-d l${lvl(x.pay)} ${d === today ? 'now' : ''}" data-td="${d}"><span class="n">${dayNum(d)}</span><b class="num">${M2(x.total)}</b><small>${x.list.length} ${L('فاتورة','receipts')}</small>${x.pay ? `<em>+${M2(x.pay)}</em>` : ''}</button>` : `<div class="tg-d off ${d === today ? 'now' : ''}"><span class="n">${dayNum(d)}</span></div>`; }).join('')}</div></div>
    <p class="muted">${r.list.length ? L('دوس على أي يوم تشوف مبيعاته لوحده. الأيام الخضرا وصل فيها للتارجت.','Click a day to see its sales on their own. Green days reached the target.') : L('مفيش فواتير باسمه في الشهر ده.','No receipts in his name this month.')}</p>`;
  nav.wire(box);
  $('#tgB1', box).onclick = () => { TGT.who = null; again(); };
  $$('[data-td]', box).forEach(b => b.onclick = () => { TGT.day = b.dataset.td; again(); });
}
/* One day of one waiter: its total, its bonus, and every sale with its items. */
async function tgDay(box, r, c, again){
  const d = TGT.day, x = r.days.find(k => k.day === d) || { day: d, list: [], total: 0, pay: 0 }, order = r.days.map(k => k.day).sort(), prev = order.filter(k => k < d).at(-1), next = order.find(k => k > d);
  const long = new Date(d + 'T12:00:00').toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  box.innerHTML = `<div class="row wrap" style="justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px"><div class="row" style="gap:10px;align-items:center">${tgBack(L(`أيام ${r.name}`, `${r.name}'s days`), 'tgB2')}<h3 style="margin:0">${esc(r.name)} · ${long}</h3></div>
      <div class="mon-nav"><button class="btn alt sm" id="tgPv" ${prev ? '' : 'disabled'}>${L('اليوم اللي قبله','Day before')}</button><button class="btn alt sm" id="tgNx" ${next ? '' : 'disabled'}>${L('اليوم اللي بعده','Day after')}</button></div></div>
    ${kpiRowM([[L('مبيعات اليوم','Sales that day'), M2(x.total), 'main'], [L('مكافأة اليوم','Bonus that day'), M2(x.pay)], [L('عدد الفواتير','Receipts'), x.list.length]])}
    ${d === localDate() ? `<div class="card" style="padding:10px 14px;margin-bottom:12px">${tgBar(x.total, c)}</div>` : ''}
    <div class="table-wrap"><table><thead><tr><th>${L('الوقت','Time')}</th><th>${L('الفاتورة','Bill')}</th><th>${L('الأصناف','Items')}</th><th>${L('الدفع','Payment')}</th><th>${t('total')}</th></tr></thead><tbody>
      ${x.list.map(s => `<tr class="clickable" data-rc="${s.id}"><td class="num">${fmt12(new Date(s.created_at).toTimeString().slice(0, 5))}</td><td class="num">#${s.bill_no}</td><td data-it="${s.id}" style="font-size:13px" class="muted">…</td><td>${s.payment === 'instapay' ? 'InstaPay' : L('كاش','Cash')}</td><td class="num"><b>${M2(s.total)}</b></td></tr>`).join('') || `<tr><td colspan="5" class="muted">${L('مفيش مبيعات باسمه في اليوم ده.','No sales in his name that day.')}</td></tr>`}</tbody>
      ${x.list.length ? `<tfoot><tr><td colspan="4">${t('total')}</td><td class="num"><b>${M2(x.total)}</b></td></tr></tfoot>` : ''}</table></div>`;
  $('#tgB2', box).onclick = () => { TGT.day = null; again(); };
  $('#tgPv', box).onclick = () => { TGT.day = prev; again(); }; $('#tgNx', box).onclick = () => { TGT.day = next; again(); };
  $$('[data-rc]', box).forEach(tr => tr.onclick = () => showReceipt(x.list.find(s => s.id === tr.dataset.rc), again));
  if (!x.list.length) return;
  const items = await fetchAll('sale_items', 'id,sale_id,product_id,name,qty', q => q.in('sale_id', x.list.map(s => s.id)).order('id')).catch(() => []);
  $$('[data-it]', box).forEach(td => { td.classList.remove('muted'); td.textContent = items.filter(i => i.sale_id === td.dataset.it && i.product_id).map(i => `${i.name}${+i.qty !== 1 ? ` ×${r2(+i.qty)}` : ''}`).join('، '); });
}
const kpiRowM = items => `<div class="kpis">${items.map(([k, v, cls = '']) => `<div class="kpi ${cls}"><div class="k">${k}</div><div class="v num">${v}</div></div>`).join('')}</div>`;

async function wkList(box){
  box.innerHTML = '…';
  const { data, error } = await sb.from('workers').select('*').order('active', { ascending: false }).order('name');
  if (error) return box.innerHTML = `<p class="muted">${t('offline')}</p>`;
  box.innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn" id="wkAdd">+ ${L('عامل جديد','New worker')}</button></div>
    <table><thead><tr><th>${t('name')}</th><th>${L('المرتب الشهري','Monthly salary')}</th><th>${L('ملاحظات','Notes')}</th><th></th></tr></thead><tbody>
    ${data.map(w => `<tr class="clickable ${w.active ? '' : 'muted'}" data-wr="${w.id}" title="${L('دوس تشوف فواتيره','Click for his receipts')}"><td><b>${esc(w.name)}</b>${w.is_waiter ? ` <span class="tag blue">${L('ويتر','Waiter')}</span>` : ''}${w.active ? '' : ` <span class="tag">${L('متوقف','Inactive')}</span>`}</td><td class="num">${M2(w.salary)}</td>
      <td>${esc(w.note || '')}</td>
      <td><button class="btn alt sm" data-e="${w.id}">${t('edit')}</button></td></tr>`).join('') || `<tr><td colspan="4" class="muted">${L('لسه مفيش عمال','No workers yet')}</td></tr>`}</tbody></table>`;
  $('#wkAdd', box).onclick = () => editWorker(null, () => wkList(box));
  $$('[data-wr]', box).forEach(tr => tr.onclick = e => { if (e.target.closest('button')) return; TGT.who = tr.dataset.wr; TGT.day = null; MON.wTab = 'target'; viewWorkers($('#view')); });
  $$('[data-e]', box).forEach(b => b.onclick = () => editWorker(data.find(w => w.id === b.dataset.e), () => wkList(box)));
}
// the till can't read the workers table (salaries are in it), so it gets the waiters' names only, through the settings
async function syncWaiters(){
  const { data, error } = await sb.from('workers').select('id,name,active,is_waiter').order('name'); if (error) return toast(error.message, true);
  const { error: e2 } = await sb.from('settings').upsert({ key: 'waiters', value: data.filter(w => w.active && w.is_waiter).map(w => ({ id: w.id, name: w.name })) }); if (e2) return toast(e2.message, true);
  await refreshData();
}
function editWorker(w, done){
  w = w || { name: '', salary: '', active: true, note: '' };
  const wasWaiter = !!w.is_waiter;
  const m = modal(`<h3>${w.id ? t('edit') : L('عامل جديد','New worker')}</h3>
    <label>${t('name')}<input id="wN" value="${esc(w.name)}"></label>
    <label>${L('المرتب الشهري','Monthly salary')}<input id="wS" type="number" step="any" value="${w.salary ?? ''}"></label>
    <label>${L('ملاحظات','Notes')}<input id="wNote" value="${esc(w.note || '')}"></label>
    <label class="chk"><input type="checkbox" id="wWt" ${w.is_waiter ? 'checked' : ''}>${L('ويتر — اسمه يظهر على الكاشير والفواتير تتسجل باسمه','Waiter: his name shows on the till and sales are saved in his name')}</label>
    ${w.id ? `<label class="chk"><input type="checkbox" id="wAct" ${w.active ? 'checked' : ''}>${L('شغال','Active')}</label>` : ''}
    <div class="foot">${w.id ? `<button class="btn danger" data-del>${t('delete')}</button>` : ''}<button class="btn alt" data-x>${t('cancel')}</button><button class="btn" data-ok>${t('save')}</button></div>`);
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = async () => {
    const row = { name: $('#wN').value.trim(), salary: +$('#wS').value || 0, note: $('#wNote').value.trim() || null, active: $('#wAct') ? $('#wAct').checked : true, is_waiter: $('#wWt').checked };
    if (!row.name) return toast(L('اكتب الاسم','Enter the name'), true);
    const r = w.id ? await sb.from('workers').update(row).eq('id', w.id) : await sb.from('workers').insert(row);
    if (r.error) return toast(r.error.message, true);
    if (row.is_waiter || wasWaiter) await syncWaiters();
    logAct('worker', { name: row.name, salary: row.salary }); m.close(); toast(t('saved')); done();
  };
  const del = m.el.querySelector('[data-del]');
  if (del) del.onclick = async () => {
    if (!(await confirmBox(L(`مسح ${w.name} ومرتباته والحاجات اللي خدها؟ لو عايز تحتفظ بالحساب القديم، شيل علامة "شغال" بدل المسح.`, `Delete ${w.name}, his salaries and what he took? To keep old records, untick "Active" instead.`), t('delete')))) return;
    const { error } = await sb.from('workers').delete().eq('id', w.id); if (error) return toast(error.message, true);
    if (wasWaiter) await syncWaiters();
    m.close(); done();
  };
}

/* Monthly costs: each has how it is paid, the day it is due and when to remind. One click on "Paid" takes the money out of
   InstaPay (with its fee) or the drawer cash. A cost that repeats comes into every new month by itself. */
const costDue = c => { const last = ymDays(c.month.slice(0, 7)).length; return `${c.month.slice(0, 8)}${String(Math.min(+c.due_day, last)).padStart(2, '0')}`; };
const remindOpts = v => [['', L('من غير','No reminder')], ['0', L('في نفس اليوم','On the day')], ['1', L('قبلها بيوم','1 day before')], ['2', L('قبلها بيومين','2 days before')], ...[3, 4, 5, 7, 10].map(n => [String(n), L(`قبلها بـ ${n} أيام`, `${n} days before`)])]
  .map(([k, n]) => `<option value="${k}" ${String(v ?? '') === k ? 'selected' : ''}>${n}</option>`).join('');
const feeNote = amount => `${L('رسوم','fee')} ${M2(instaFee(amount))} · ${L('هيتسحب','takes out')} ${M2(+amount + instaFee(amount))}`;
async function payCost(c, day){
  const { data, error } = await sb.rpc('pay_monthly_cost', { cid: c.id, d: day || localDate(), st: S.user.id }).then(r => r, x => ({ error: x }));
  if (error){ toast(error.message, true); return false; }
  logAct('monthly_cost_paid', { name: c.name, amount: +c.amount, method: c.method, day: day || localDate() });
  toast(c.method === 'instapay' ? L(`${c.name}: اتسحب ${M2(data.total)} من الإنستاباي`, `${c.name}: ${M2(data.total)} taken from InstaPay`) : L(`${c.name}: اتسحب ${M2(c.amount)} من الكاش`, `${c.name}: ${M2(c.amount)} taken from cash`));
  billReminders(true); return true;
}
async function wkCosts(box, redraw){
  box.innerHTML = '…';
  const again = redraw || (() => wkCosts(box)), month = MON.ym + '-01', thisYm = localDate().slice(0, 7);
  if (MON.ym === thisYm || MON.ym === ymShift(thisYm, 1)) await sb.rpc('roll_monthly_costs', { m: month }).then(r => r, () => {});
  const { data, error } = await sb.from('monthly_costs').select('*').eq('month', month).order('created_at');
  if (error) return box.innerHTML = `<p class="muted">${t('offline')}</p>`;
  const methSel = (attr, v) => `<select ${attr}><option value="cash" ${v !== 'instapay' ? 'selected' : ''}>${L('كاش','Cash')}</option><option value="instapay" ${v === 'instapay' ? 'selected' : ''}>InstaPay</option></select>`;
  const row = c => { const pd = !!c.paid_on, lock = pd ? `disabled title="${L('مدفوعة. رجّعها الأول عشان تغيرها','Paid. Undo it first to change this')}"` : '';
    return `<tr data-c="${c.id}" class="${pd ? 'mc-paid' : ''}"><td><input data-f="name" value="${esc(c.name)}"></td><td><input type="number" step="any" data-f="amount" value="${c.amount}" style="width:110px" ${lock}></td>
      <td>${methSel(`data-f="method" ${lock}`, c.method)}</td><td><input type="number" min="1" max="31" data-f="due_day" value="${c.due_day ?? ''}" style="width:70px"></td>
      <td><select data-f="remind_days">${remindOpts(c.remind_days)}</select></td><td class="ctr"><input type="checkbox" data-f="repeats" ${c.repeats ? 'checked' : ''} style="width:auto;min-height:0"></td>
      <td>${pd ? `<div class="row" style="gap:6px;align-items:center;flex-wrap:nowrap"><span class="tag green" style="white-space:nowrap">✓ ${L('اتدفعت','Paid')}</span><input type="date" data-pd value="${c.paid_on}" max="${localDate()}" style="width:140px" title="${L('يوم الدفع','Day it was paid')}"><button class="btn alt sm" data-undo>${L('رجّعها','Undo')}</button></div>`
        : `<button class="btn sm" data-paid>${L('دفعتها','Paid it')}</button>${c.method === 'instapay' && +c.amount ? ` <small class="muted">${feeNote(c.amount)}</small>` : ''}`}</td>
      <td><input data-f="note" value="${esc(c.note || '')}"></td><td><button class="btn alt sm" data-rm="${c.id}">✕</button></td></tr>`; };
  box.innerHTML = `<div style="margin-bottom:10px"><h3 style="margin:0">${L('مصاريف شهرية','Monthly costs')}</h3><div class="muted">${L('إيجار، كهربا، مياه، إنترنت… بتتحسب في الأرباح متوزعة على أيام الشهر. لما تدفع، دوس "دفعتها" والمبلغ يتسحب لوحده. ما تسجلهاش في المصروفات كمان.','Rent, electricity, water, internet… counted in the profit, spread over the days of the month. When you pay, press "Paid it" and the money is taken out by itself. Do not enter it in Expenses too.')}</div></div>
    <div class="card"><div class="table-wrap"><table class="mc"><thead><tr><th>${L('البند','Item')}</th><th>${t('amount')}</th><th>${L('بيتدفع بـ','Paid by')}</th><th>${L('يوم الدفع','Due day')}</th><th>${L('فكّرني','Remind me')}</th><th>${L('كل شهر','Every month')}</th><th>${L('الدفع','Payment')}</th><th>${L('ملاحظات','Notes')}</th><th></th></tr></thead><tbody>
      ${data.map(row).join('')}
      <tr class="new"><td><input id="mcN" placeholder="${L('مثلاً: إيجار','e.g. Rent')}" list="mcDl"><datalist id="mcDl">${['إيجار', 'كهربا', 'مياه', 'إنترنت', 'زبالة', 'أمن'].map(x => `<option value="${x}">`).join('')}</datalist></td>
        <td><input id="mcA" type="number" step="any" style="width:110px"></td><td>${methSel('id="mcM"', 'cash')}</td><td><input id="mcD" type="number" min="1" max="31" style="width:70px" placeholder="26"></td><td><select id="mcR">${remindOpts('')}</select></td>
        <td class="ctr"><input type="checkbox" id="mcE" checked style="width:auto;min-height:0"></td><td><button class="btn sm" id="mcAdd">${L('إضافة','Add')}</button></td><td><input id="mcNote"></td><td></td></tr></tbody>
      <tfoot><tr><td>${t('total')}</td><td class="num"><b>${M2(sum(data, c => c.amount))}</b></td><td colspan="4"></td><td colspan="3">${data.some(c => !c.paid_on) ? `${L('لسه ما اتدفعش','Not paid yet')} <b class="num">${M2(sum(data.filter(c => !c.paid_on), c => c.amount))}</b>` : ''}</td></tr></tfoot></table></div>
      <button class="btn alt" id="mcCopy" style="margin-top:10px">${L('انسخ مصاريف الشهر اللي فات','Copy last month\'s costs')}</button></div>`;
  const dayOk = v => v === '' || (Number.isInteger(+v) && +v >= 1 && +v <= 31), of = el => data.find(c => c.id === el.closest('tr').dataset.c);
  $$('tr[data-c] [data-f]', box).forEach(inp => inp.onchange = async () => {
    const c = of(inp), f = inp.dataset.f; if (f === 'due_day' && !dayOk(inp.value)) return toast(L('اليوم من 1 لـ 31','The day is 1 to 31'), true);
    const v = f === 'amount' ? +inp.value || 0 : f === 'repeats' ? inp.checked : f === 'due_day' || f === 'remind_days' ? (inp.value === '' ? null : +inp.value) : f === 'method' ? inp.value : inp.value.trim() || null;
    if (f === 'name' && !v) return again();
    const { error } = await sb.from('monthly_costs').update({ [f]: v }).eq('id', c.id);
    if (error) return toast(error.message, true); c[f] = v; toast(t('saved')); if (f === 'amount' || f === 'method') again(); billReminders(true);
    if (f === 'remind_days' && v != null && !c.due_day) toast(L('اكتب يوم الدفع كمان عشان التنبيه يظهر','Enter the due day too, so the reminder can show'), true);
  });
  $$('[data-paid]', box).forEach(b => b.onclick = async () => { const c = of(b); if (!(+c.amount > 0)) return toast(L('اكتب المبلغ','Enter the amount'), true); b.disabled = true; if (await payCost(c)) again(); else b.disabled = false; });
  $$('[data-pd]', box).forEach(i => i.onchange = async () => { if (i.value && await payCost(of(i), i.value)) again(); });
  const undo = async c => { const { error } = await sb.rpc('unpay_monthly_cost', { cid: c.id }).then(r => r, x => ({ error: x })); if (error){ toast(error.message, true); return false; } logAct('monthly_cost_unpaid', { name: c.name, amount: +c.amount }); return true; };
  $$('[data-undo]', box).forEach(b => b.onclick = async () => { b.disabled = true; if (await undo(of(b))){ toast(L('رجعت مش مدفوعة، والمبلغ رجع مكانه','Not paid any more; the money is back')); billReminders(true); again(); } else b.disabled = false; });
  $$('[data-rm]', box).forEach(b => b.onclick = async () => { const c = of(b);
    if (!(await confirmBox(c.paid_on ? L('مسح البند ده؟ المبلغ المدفوع هيرجع مكانه، ومش هيتكرر الشهور الجاية.','Delete this item? The money paid goes back, and it won\'t repeat in the coming months.') : L('مسح البند ده؟ مش هيتكرر الشهور الجاية.','Delete this item? It won\'t repeat in the coming months.'), t('delete')))) return;
    if (c.paid_on && !(await undo(c))) return;
    const { error: e1 } = await sb.from('monthly_costs').update({ repeats: false }).eq('series_id', c.series_id); if (e1) return toast(e1.message, true);
    const { error } = await sb.from('monthly_costs').delete().eq('id', c.id); if (error) return toast(error.message, true); billReminders(true); again(); });
  $('#mcAdd', box).onclick = async () => {
    const name = $('#mcN', box).value.trim(), amount = +$('#mcA', box).value, dd = $('#mcD', box).value, rd = $('#mcR', box).value;
    if (!name || !(amount > 0)) return toast(L('اكتب البند والمبلغ','Enter the item and amount'), true);
    if (!dayOk(dd)) return toast(L('اليوم من 1 لـ 31','The day is 1 to 31'), true);
    if (rd !== '' && dd === '') return toast(L('اكتب يوم الدفع كمان عشان التنبيه يظهر','Enter the due day too, so the reminder can show'), true);
    const { error } = await sb.from('monthly_costs').insert({ month, name, amount, method: $('#mcM', box).value, due_day: dd === '' ? null : +dd, remind_days: rd === '' ? null : +rd, repeats: $('#mcE', box).checked, note: $('#mcNote', box).value.trim() || null }); if (error) return toast(error.message, true);
    logAct('monthly_cost', { month, name, amount }); billReminders(true); again();
  };
  $('#mcCopy', box).onclick = async () => {
    const { data: prev } = await sb.from('monthly_costs').select('name,amount,note,method,due_day,remind_days,repeats,series_id').eq('month', ymShift(MON.ym, -1) + '-01');
    if (!prev?.length) return toast(L('الشهر اللي فات مفيهوش مصاريف','Last month has no costs'), true);
    const have = new Set(data.map(c => c.name)), ser = new Set(data.map(c => c.series_id)), add = prev.filter(c => !have.has(c.name) && !ser.has(c.series_id)).map(c => ({ ...c, month }));
    if (!add.length) return toast(L('كلهم موجودين','All already here'));
    const { error } = await sb.from('monthly_costs').insert(add); if (error) return toast(error.message, true); again();
  };
}
/* Bottom right of the manager: bills that are due soon, from the days chosen on each one. "Later" hides one until tomorrow. */
const BILLS = { at: 0, rows: [] };
async function billReminders(force){
  if (MODE !== 'manager' || !S.user || !isOwner()) return;
  if (!force && Date.now() - BILLS.at < 300000) return drawBills();
  BILLS.at = Date.now();
  try {
    const today = localDate(), ym = today.slice(0, 7), m = k => ymShift(ym, k) + '-01', load = async () => { const r = await sb.from('monthly_costs').select('*').gte('month', m(-1)).lte('month', m(1)); if (r.error) throw r.error; return r.data.filter(c => c.month >= m(-1) && c.month <= m(1)); };
    const left = c => Math.round((new Date(costDue(c) + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5), rem = c => c.due_day && c.remind_days != null;
    if (BILLS.rolled !== ym){ await sb.rpc('roll_monthly_costs', { m: m(0) }); BILLS.rolled = ym; }
    let rows = await load();
    // a bill at the start of next month can be due for a reminder already
    if (rows.some(c => c.month === m(0) && c.repeats && rem(c) && left({ ...c, month: m(1) }) <= c.remind_days && !rows.some(x => x.month === m(1) && x.series_id === c.series_id))){ await sb.rpc('roll_monthly_costs', { m: m(1) }); rows = await load(); }
    // a bill first written down after its day this month was most likely paid already: it starts reminding from next month
    const fresh = c => localDate(new Date(c.created_at)) > costDue(c) && !rows.some(x => x.series_id === c.series_id && x.month < c.month);
    BILLS.rows = rows.filter(c => !c.paid_on && rem(c) && left(c) <= c.remind_days && !fresh(c)).map(c => ({ ...c, left: left(c) })).sort((x, y) => x.left - y.left);
  } catch { BILLS.at = 0; }
  drawBills();
}
function drawBills(){
  const el = $('#billBox'); if (!el) return;
  const today = localDate(), hid = store.get('billLater', {}), show = BILLS.rows.filter(c => hid[c.id] !== today && !(current === 'month' && c.month === MON.ym + '-01'));   // on the Month page its own row is already there
  const when = c => c.left > 2 ? L(`فاضل ${c.left} ${c.left > 10 ? 'يوم' : 'أيام'} على دفع`, `${c.left} days left to pay`) : c.left === 2 ? L('فاضل يومين على دفع','2 days left to pay') : c.left === 1 ? L('بكرة ميعاد دفع','Due tomorrow:') : c.left === 0 ? L('النهارده ميعاد دفع','Due today:') : L(`فات ميعاد دفع`, `${-c.left} days late:`);
  el.innerHTML = show.map(c => `<div class="bill ${c.left < 0 ? 'late' : ''}" data-b="${c.id}"><div>${when(c)} <b>${esc(c.name)}</b></div><div class="muted">${M2(c.amount)} · ${c.method === 'instapay' ? 'InstaPay' : L('كاش','Cash')} · ${fmtDate(new Date(costDue(c) + 'T12:00:00'))}</div>
    <div class="row" style="gap:6px;margin-top:6px"><button class="btn sm" data-bp>${L('دفعتها','Paid it')}</button><button class="btn alt sm" data-bl>${L('فكّرني بكرة','Remind me tomorrow')}</button></div></div>`).join('');
  el.querySelectorAll('[data-b]').forEach(d => { const c = show.find(x => x.id === d.dataset.b);
    d.querySelector('[data-bp]').onclick = async e => { e.target.disabled = true; if (await payCost(c)){ if (current === 'month' || current === 'money') VIEWS[current].fn($('#view')); } else e.target.disabled = false; };
    d.querySelector('[data-bl]').onclick = () => { store.set('billLater', { ...Object.fromEntries(Object.entries(store.get('billLater', {})).filter(([, v]) => v === today)), [c.id]: today }); drawBills(); }; });
}

/* ---------------- Month page: what was earned, where the money went, what we have, and the payments of the month ---------------- */
function viewMonth(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  const redraw = () => viewMonth(el), nav = monthNav(redraw);
  el.innerHTML = `<div class="row" style="justify-content:flex-end;margin-bottom:10px">${nav.html}</div>
    <div id="moSum" style="margin-bottom:16px">…</div>
    <div class="month-grid"><div id="moCosts"></div><div id="moSal"></div><div id="moDraws"></div></div>`;
  nav.wire(el); drawBills();
  wkCosts($('#moCosts', el), redraw).then(() => $('#moSum', el) && monthSummary($('#moSum', el), redraw));
  salaryBills($('#moSal', el), redraw); ownerDraws($('#moDraws', el), redraw);
}
/* The money of one month, cash and InstaPay: started with, came in, paid out, and what is left. A month starts from what the one before it ended with.
   Cash adds up to the same number as "Cash we have now" in Reports. */
// The cash a month started with, before any correction: what the system adds up to. `before` comes from cash_month.
const cashBase = (before, ym) => { const c = moneyCfg(), l = c.counts || []; return r2((+c.cashOpen || 0) - sum(l, q => q.a) + +before + sum(l.filter(q => q.d < ym + '-01'), q => q.a)); };
/* He can type what a month really started with (settings.money.cashStarts). Everything from that month on counts from it, and the months before stay as they were.
   Gives the amount to add because of the last one typed up to this month. */
async function cashFix(ym){
  const typed = moneyCfg().cashStarts || {}, k = Object.keys(typed).filter(q => q <= ym && typed[q] != null).sort().at(-1); if (!k) return 0;
  const { data, error } = await sb.rpc('cash_month', { m: k + '-01' }); if (error) throw error;
  return r2(+typed[k] - cashBase(data.before, k));
}
async function saveStart(kind, ym, v){   // kind = openings (InstaPay) or cashStarts (cash); nothing = back to what last month ended with
  const o = { ...(moneyCfg()[kind] || {}) }; if (v == null) delete o[ym]; else o[ym] = r2(v);
  const value = { ...moneyCfg(), [kind]: o }, { error } = await sb.from('settings').upsert({ key: 'money', value }); if (error){ toast(error.message, true); return false; }
  S.settings.money = value; dropOldReloads(); logAct('money_start', { kind, month: ym, amount: v }); toast(t('saved')); return true;
}
async function monthMoney(ym){
  const today = localDate(), [c, im, fix] = await Promise.all([sb.rpc('cash_month', { m: ym + '-01' }), moneyData(ym), cashFix(ym)]); if (c.error) throw c.error;
  const cfg = moneyCfg(), x = c.data, l = x.lines || {}, n = k => r2(+l[k] || 0), cnt = cfg.counts || [];
  const has = !!x.from && ym >= x.from.slice(0, 7), begins = has && ym === x.from.slice(0, 7);
  const rows = im.rows.filter(r => r.d <= today), man = rows.flatMap(r => r.a.manual), auto = rows.flatMap(r => r.a.auto), out = man.filter(q => q.direction === 'out'), pick = f => -sum(out.filter(f), q => +q.amount);
  const insta = { start: im.startBal, sales: sum(rows, r => r.instaIn), income: sum(rows, r => r.manIn), goods: -sum(auto, p => +p.amount), pay: pick(q => q.pay_id), monthly: pick(q => q.cost_id), expense: 0, owners: pick(q => q.draw_id), tips: -sum([...auto, ...out], q => +q.fee || 0), other: pick(q => !q.pay_id && !q.cost_id && !q.draw_id), count: 0 };
  const cash = has ? { start: r2(cashBase(x.before, ym) + fix), sales: n('sales'), income: r2(n('income') + n('movein')), goods: n('goods'), pay: r2(n('salary') + n('advance')), monthly: n('monthly'), expense: n('expense'), owners: n('owners'), tips: n('tips'), other: n('moveout'),
    count: r2(n('drawer') + sum(cnt.filter(q => q.d.slice(0, 7) === ym), q => q.a)) } : null;
  const KEYS = ['goods', 'pay', 'monthly', 'expense', 'owners', 'tips', 'other'], close = o => o && o.start != null ? r2(o.start + o.sales + o.income + sum(KEYS, k => o[k]) + o.count) : null;
  return { cash, insta, typed: { cashStarts: cfg.cashStarts?.[ym] != null, openings: cfg.openings?.[ym] != null }, begins, from: x.from, KEYS, paid: -r2(sum(KEYS, k => (cash?.[k] || 0) + insta[k])), cashEnd: close(cash), instaEnd: close(insta) };
}
// The workers' salaries on the Month page: what each one still gets ("To pay"), paid with one click. Last month's stay on top until they are paid.
async function salaryBills(box, redraw){
  const thisYm = localDate().slice(0, 7), prev = ymShift(MON.ym, -1); if (MON.ym > thisYm) return box.innerHTML = '';
  const get = ym => { const d = ymDays(ym); return payrollRange(d[0], d.at(-1)); }; let now, old;
  try { [now, old] = await Promise.all([get(MON.ym), get(prev)]); } catch { return box.innerHTML = `<p class="muted">${t('offline')}</p>`; }
  if (!box.isConnected) return;
  const groups = [[prev, old.some(r => r.net > 0.005 && !r.pay) ? old : []], [MON.ym, now]].map(([ym, l]) => [ym, l.filter(r => r.pay || Math.abs(r.net) > 0.005)]).filter(([, l]) => l.length), all = groups.flatMap(([ym, l]) => l.map(r => ({ ...r, ym })));
  if (!all.length) return box.innerHTML = '';
  const row = r => { const k = `data-k="${r.ym}|${r.w.id}"`, diff = r.pay ? r2(r.net - r.pay.paid_amount) : 0;
    return `<tr ${k} class="${r.pay ? 'mc-paid' : ''}"><td><b>${esc(r.w.name)}</b></td><td class="num"><b>${M2(r.pay ? r.pay.paid_amount : r.net)}</b>${diff ? `<div class="tag orange">${L('الحساب بقى','now it is')} ${M2(r.net)}</div>` : ''}</td>
      <td><select data-sm ${r.pay ? 'disabled' : ''}><option value="cash">${L('كاش','Cash')}</option><option value="instapay" ${(r.pay?.paid_method) === 'instapay' ? 'selected' : ''}>InstaPay</option></select></td>
      <td>${r.pay ? `<div class="row" style="gap:6px;align-items:center;flex-wrap:nowrap"><span class="tag green" style="white-space:nowrap">✓ ${L('اتدفع','Paid')}</span><input type="date" data-sd value="${r.pay.paid_on}" max="${localDate()}" style="width:140px" title="${L('يوم الدفع','Day it was paid')}"><button class="btn alt sm" data-su>${L('رجّعه','Undo')}</button></div>`
        : r.net > 0 ? `<button class="btn sm" data-sp>${L('دفعته','Paid it')}</button> <small class="muted" data-fee></small>` : `<span class="muted">${L('مفيش حاجة يقبضها','Nothing to pay')}</span>`}</td></tr>`; };
  const due = all.filter(r => !r.pay && r.net > 0 && r.ym < thisYm);
  box.innerHTML = `<div style="margin-bottom:10px"><h3 style="margin:0">${L('مرتبات العمال','Workers\' salaries')}</h3><div class="muted">${L('اللي كل عامل يقبضه بعد السلف والحاجات، من صفحة العمال. لما تدفع، دوس "دفعته" والمبلغ يتسحب من الكاش اللي معانا أو من الإنستاباي.','What each worker gets after advances and things taken, from the Workers page. When you pay, press "Paid it" and the money comes out of the cash we have or InstaPay.')}</div></div>
    <div class="card"><div class="table-wrap"><table class="mc"><thead><tr><th>${L('العامل','Worker')}</th><th>${L('يقبض','To pay')}</th><th>${L('بيتدفع بـ','Paid by')}</th><th>${L('الدفع','Payment')}</th></tr></thead><tbody>
      ${groups.map(([ym, l]) => `<tr class="day-h"><td colspan="4"><b>${ymName(ym)}</b>${ym === thisYm ? ` <span class="muted">${L('لحد النهارده، الشهر لسه ما خلصش','so far, the month isn\'t over')}</span>` : ''}</td></tr>${l.map(r => row({ ...r, ym })).join('')}`).join('')}</tbody>
      ${due.length ? `<tfoot><tr><td>${L('لسه ما اتدفعش','Not paid yet')}</td><td class="num"><b>${M2(sum(due, r => r.net))}</b></td><td colspan="2"></td></tr></tfoot>` : ''}</table></div></div>`;
  const of = el => { const [ym, id] = el.closest('tr').dataset.k.split('|'); return all.find(r => r.ym === ym && r.w.id === id); };
  const pay = async (r, amount, method, day) => {
    const { data, error } = await sb.rpc('pay_worker_salary', { w: r.w.id, m: r.ym + '-01', amount: r2(amount), method, d: day, label: `${L('مرتب','Salary')} ${r.w.name} — ${ymName(r.ym)}` }).then(x => x, x => ({ error: x }));
    if (error){ toast(error.message, true); return false; }
    logAct('salary_paid', { name: r.w.name, month: r.ym, amount: r2(amount), method, day });
    toast(method === 'instapay' ? L(`${r.w.name}: اتسحب ${M2(data?.total ?? amount)} من الإنستاباي`, `${r.w.name}: ${M2(data?.total ?? amount)} taken from InstaPay`) : L(`${r.w.name}: اتسحب ${M2(amount)} من الكاش`, `${r.w.name}: ${M2(amount)} taken from cash`)); return true; };
  $$('[data-sm]', box).forEach(s => s.onchange = () => { const f = s.closest('tr').querySelector('[data-fee]'); if (f) f.textContent = s.value === 'instapay' ? feeNote(of(s).net) : ''; });
  $$('[data-sp]', box).forEach(b => b.onclick = async () => { const r = of(b); b.disabled = true;
    // the month has more than 5 days left: most likely the wrong month
    if (r.ym === thisYm && ymDays(r.ym).filter(d => d > localDate()).length > 5 && !await confirmBox(L(`${ymName(r.ym)} لسه ما خلصش. تدفع مرتب ${r.w.name} كله دلوقتي؟`, `${ymName(r.ym)} isn't over yet. Pay ${r.w.name}'s whole salary now?`), L('ادفع','Pay'))) return b.disabled = false;
    if (await pay(r, r.net, b.closest('tr').querySelector('[data-sm]').value, localDate())) redraw(); else b.disabled = false; });
  $$('[data-sd]', box).forEach(i => i.onchange = async () => { const r = of(i); if (i.value && await pay(r, +r.pay.paid_amount, r.pay.paid_method, i.value)) redraw(); });
  $$('[data-su]', box).forEach(b => b.onclick = async () => { const r = of(b); b.disabled = true; const { error } = await sb.rpc('unpay_worker_salary', { w: r.w.id, m: r.ym + '-01' }).then(x => x, x => ({ error: x }));
    if (error){ b.disabled = false; return toast(error.message, true); } logAct('salary_unpaid', { name: r.w.name, month: r.ym, amount: +r.pay.paid_amount }); toast(L('رجع مش مدفوع، والمبلغ رجع مكانه','Not paid any more; the money is back')); redraw(); });
}
async function monthSummary(box, redraw){
  const [y, m] = MON.ym.split('-').map(Number), from = new Date(y, m - 1, 1), end = new Date(y, m, 1), now = new Date(), thisYm = localDate().slice(0, 7);
  if (MON.ym > thisYm) return box.innerHTML = `<div class="card muted">${L('الشهر ده لسه ما بدأش.','This month hasn\'t started yet.')}</div>`;
  const to = end > now ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) : end, cur = MON.ym === thisYm;
  const [pl, mo] = await Promise.all([plCalc(from, to).catch(() => null), monthMoney(MON.ym).catch(() => null)]);
  if (!box.isConnected) return;
  if (!pl || !mo) return box.innerHTML = `<p class="muted">${t('offline')}</p>`;
  const line = (k, v, b) => `<div class="tot ${b ? 'big' : ''}"><span>${k}</span><span class="num ${v < 0 ? 'down' : ''}">${M2(v)}</span></div>`;
  const { cash, insta } = mo, day0 = mo.from ? fmtDate(new Date(mo.from + 'T12:00:00')) : '';
  const cell = v => `<td class="num ${v < 0 ? 'down' : ''}">${v == null ? '—' : v ? M2(v) : '<span class="muted">0</span>'}</td>`;
  const row = (k, n, always) => { const a = cash ? cash[k] : null, b = insta[k]; return !always && !a && !b ? '' : `<tr><td>${n}</td>${cell(a)}${cell(b)}<td class="num ${(a || 0) + (b || 0) < 0 ? 'down' : ''}"><b>${M2(r2((a || 0) + (b || 0)))}</b></td></tr>`; };
  const tot = (n, a, b, cls = '') => `<tr class="mt ${cls}"><td><b>${n}</b></td>${[a, b, r2((a || 0) + (b || 0))].map(v => `<td class="num ${v < 0 ? 'down' : ''}"><b>${v == null ? '—' : M2(v)}</b></td>`).join('')}</tr>`;
  // the start of the month can be typed; blue = he typed it, ↺ = back to what last month ended with
  const start = (k, v) => v == null && k === 'cashStarts' ? '<td class="num">—</td>' : `<td class="num"><div class="cell ms">${mo.typed[k] ? `<button class="x" data-msx="${k}" title="${L('رجّعه لآخر الشهر اللي فات','Back to what last month ended with')}">↺</button>` : ''}<input type="number" step="any" inputmode="decimal" data-ms="${k}" class="${mo.typed[k] ? 'edited' : ''}" value="${v ?? ''}"></div></td>`;
  const endName = cur ? L('معانا دلوقتي','We have now') : L('معانا آخر الشهر','We had at the end');
  box.innerHTML = `${kpiRowM([[L('المبيعات','Sales'), M2(pl.salesV)], [L('صافي الربح','Net profit'), M2(pl.net)], [L('دفعنا الشهر ده','Paid out this month'), M2(mo.paid)],
      [cur ? L('الكاش معانا دلوقتي','Cash we have now') : L('الكاش آخر الشهر','Cash at the end of the month'), mo.cashEnd == null ? '—' : M2(mo.cashEnd), 'main'], [cur ? L('الإنستاباي دلوقتي','InstaPay now') : L('الإنستاباي آخر الشهر','InstaPay at the end'), mo.instaEnd == null ? '—' : M2(mo.instaEnd)]])}
    ${mo.begins ? `<p class="muted">${L(`بدأنا على السيستم ده يوم ${day0}، فالمبيعات والكاش من اليوم ده بس. عشان كده ربح الشهر ده مش مظبوط.`, `This system started on ${day0}, so sales and cash begin there. That is why this month's profit is not accurate.`)}</p>` : ''}
    <div class="mo-two"><div class="card"><h3 style="margin-top:0">${L('كسبنا كام','What we earned')}${cur ? ` <span class="tag">${L('لحد النهارده','so far')}</span>` : ''}</h3><div class="pl">
      ${line(L('المبيعات كلها','All sales'), pl.salesV, 1)}${line(L('تكلفة البضاعة اللي اتباعت','Cost of what was sold'), -pl.cogs)}${line(L('المبيعات بعد التكلفة (مجمل الربح)','Sales after cost (gross profit)'), pl.gross, 1)}
      ${line(L('المصروفات','Expenses'), -pl.exp)}${line(L('المرتبات','Salaries'), -pl.salaries)}${line(L('مصاريف شهرية (إيجار، نت…)','Monthly costs (rent, internet…)'), -pl.fixed)}${line(L('رسوم إنستاباي','InstaPay fees'), -pl.fees)}
      ${pl.tips ? line(L('إكراميات','Tips'), -pl.tips) : ''}${pl.wasteV ? line(L('الهالك','Wastage'), -pl.wasteV) : ''}${line(L('إيرادات أخرى','Other income'), pl.inc)}${pl.wk ? line(L('حاجات العمال: اللي اتخصم ناقص التكلفة','Workers\' items: taken off salaries, minus cost'), pl.wk) : ''}
      ${pl.dAll ? line(L('فرق الكاشير عن الحقيقي','Till vs actual difference'), pl.dAll) : ''}${line(L('صافي الربح','Net profit'), pl.net, 1)}</div>
      <p class="muted" style="margin-bottom:0">${L('المرتبات والمصاريف الشهرية متوزعة على أيام الشهر، حتى لو لسه ما اتدفعتش.','Salaries and monthly costs are spread over the days of the month, even if not paid yet.')}</p></div>
    <div class="card"><h3 style="margin-top:0">${L('الفلوس راحت فين','Where the money went')}</h3><div class="table-wrap"><table class="mo-m"><thead><tr><th></th><th>${L('كاش','Cash')}</th><th>${L('إنستاباي','InstaPay')}</th><th>${L('الكل','Total')}</th></tr></thead><tbody>
      <tr class="mt"><td><b>${mo.begins ? L('كان معانا لما بدأنا','We had when we started') : L('معانا من الشهر اللي فات','Left from last month')}</b><div class="muted" style="font-size:12px">${L('مش مظبوط؟ اكتب الرقم الصح','Not right? Type the real amount')}</div></td>
        ${start('cashStarts', cash?.start ?? null)}${start('openings', insta.start)}<td class="num"><b>${M2(r2((cash?.start || 0) + (insta.start || 0)))}</b></td></tr>
      ${row('sales', `+ ${L('المبيعات','Sales')}`, 1)}${row('income', `+ ${L('دخل تاني','Other money in')}`)}
      <tr class="day-h"><td colspan="4"><b>${L('دفعنا','We paid')}</b></td></tr>
      ${row('goods', L('البضاعة (الموردين)','Goods (suppliers)'), 1)}${row('pay', L('المرتبات والسلف','Salaries and advances'), 1)}${row('monthly', L('مصاريف شهرية (إيجار، نت…)','Monthly costs (rent, internet…)'), 1)}${row('expense', L('المصروفات','Expenses'), 1)}${row('owners', L('نصيب الملاك','Owners\' share'), 1)}${row('tips', L('إكراميات ورسوم إنستاباي','Tips and InstaPay fees'))}${row('other', L('حركات تانية','Other'))}
      ${tot(L('دفعنا كله','Paid in total'), cash ? r2(sum(mo.KEYS, k => cash[k])) : null, r2(sum(mo.KEYS, k => insta[k])))}
      ${row('count', L('فرق عدّ الكاش','Difference from counting'))}${tot(endName, mo.cashEnd, mo.instaEnd, 'end')}</tbody></table></div>
      <p class="muted" style="margin-bottom:0">${L('اللي اتدفع فعلًا في الشهر، بيوم الدفع. فمش لازم يساوي الربح: البضاعة اللي لسه على الرف مدفوعة، بس لسه ما اتباعتش.','What was really paid in the month, by the day it was paid. It need not match the profit: goods still on the shelf are paid for but not sold yet.')}</p></div></div>`;
  $$('[data-ms]', box).forEach(i => { const was = i.value; i.onkeydown = e => { if (e.key === 'Enter') i.blur(); };
    i.onchange = async () => { const v = i.value === '' ? null : +i.value; if (v != null && isNaN(v)) return i.value = was; if (await saveStart(i.dataset.ms, MON.ym, v)) redraw?.(); else i.value = was; }; });
  $$('[data-msx]', box).forEach(b => b.onclick = async () => { b.disabled = true; if (await saveStart(b.dataset.msx, MON.ym, null)) redraw?.(); else b.disabled = false; });
}
// Owners' shares: split what we have, then pay each one with one click.
async function ownerDraws(box, redraw){
  box.innerHTML = '…';
  const month = MON.ym + '-01', [{ data, error }, have] = await Promise.all([sb.from('owner_draws').select('*').eq('month', month).order('created_at'), cashNow().then(x => x.all, () => null)]);
  if (error) return box.innerHTML = `<p class="muted">${t('offline')}</p>`;
  const sel = (at, v, x = '') => `<select ${at} ${x}><option value="cash">${L('كاش','Cash')}</option><option value="instapay" ${v === 'instapay' ? 'selected' : ''}>InstaPay</option></select>`;
  const due = data.filter(c => !c.paid_on), dueCash = sum(due.filter(c => c.method !== 'instapay'), c => c.amount);
  box.innerHTML = `<div style="margin-bottom:10px"><h3 style="margin:0">${L('نصيب الملاك','Owners\' share')}</h3>
      <div class="muted">${L('اكتب كل واحد هياخد كام. لما ياخده، دوس "دفعته" والمبلغ ينقص من اللي معانا.','Type what each one takes. When he takes it, press "Paid it" and it comes off what we have.')}</div></div>
    <div class="card">${have == null ? '' : `<div class="row wrap" style="gap:24px;margin-bottom:10px"><span>${L('الكاش معانا دلوقتي','Cash we have now')}: <b class="num">${M2(have)}</b></span>${dueCash ? `<span>${L('هيفضل بعد ما ياخدوا نصيبهم','Left after they take it')}: <b class="num ${have - dueCash < 0 ? 'down' : ''}">${M2(have - dueCash)}</b></span>` : ''}</div>`}
      <div class="table-wrap"><table class="mc"><thead><tr><th>${t('name')}</th><th>${t('amount')}</th><th>${L('بيتدفع بـ','Paid by')}</th><th>${L('الدفع','Payment')}</th><th>${L('ملاحظات','Notes')}</th><th></th></tr></thead><tbody>
      ${data.map(c => { const pd = !!c.paid_on, lock = pd ? `disabled title="${L('مدفوعة. رجّعها الأول عشان تغيرها','Paid. Undo it first to change this')}"` : '';
        return `<tr data-c="${c.id}" class="${pd ? 'mc-paid' : ''}"><td><input data-f="name" value="${esc(c.name)}"></td><td><input type="number" step="any" data-f="amount" value="${c.amount}" style="width:130px" ${lock}></td><td>${sel('data-f="method"', c.method, lock)}</td>
        <td>${pd ? `<div class="row" style="gap:6px;align-items:center;flex-wrap:nowrap"><span class="tag green" style="white-space:nowrap">✓ ${L('اتدفع','Paid')}</span><input type="date" data-od value="${c.paid_on}" max="${localDate()}" style="width:140px" title="${L('يوم الدفع','Day it was paid')}"><button class="btn alt sm" data-ou>${L('رجّعه','Undo')}</button></div>`
          : `<button class="btn sm" data-op>${L('دفعته','Paid it')}</button>${c.method === 'instapay' && +c.amount ? ` <small class="muted">${feeNote(c.amount)}</small>` : ''}`}</td>
        <td><input data-f="note" value="${esc(c.note || '')}"></td><td><button class="btn alt sm" data-rm="${c.id}">✕</button></td></tr>`; }).join('')}
      <tr class="new"><td><input id="odN" placeholder="${L('الاسم','Name')}"></td><td><input id="odA" type="number" step="any" style="width:130px"></td><td>${sel('id="odM"', 'cash')}</td><td><button class="btn sm" id="odAdd">${L('إضافة','Add')}</button></td><td><input id="odNote"></td><td></td></tr></tbody>
      <tfoot><tr><td>${t('total')}</td><td class="num"><b>${M2(sum(data, c => c.amount))}</b></td><td></td><td colspan="3">${due.length ? `${L('لسه ما اتدفعش','Not paid yet')} <b class="num">${M2(sum(due, c => c.amount))}</b>` : ''}</td></tr></tfoot></table></div>
      <button class="btn alt" id="odCopy" style="margin-top:10px">${L('انسخ أسماء ومبالغ الشهر اللي فات','Copy last month\'s names and amounts')}</button></div>`;
  const of = el => data.find(c => c.id === el.closest('tr').dataset.c);
  const pay = async (c, day) => { const { data: r, error } = await sb.rpc('pay_owner_draw', { did: c.id, d: day, label: `${L('نصيب','Share')} ${c.name} — ${ymName(MON.ym)}` }).then(x => x, x => ({ error: x })); if (error){ toast(error.message, true); return false; }
    logAct('owner_draw_paid', { name: c.name, month: MON.ym, amount: +c.amount, method: c.method, day }); toast(c.method === 'instapay' ? L(`${c.name}: اتسحب ${M2(r?.total ?? c.amount)} من الإنستاباي`, `${c.name}: ${M2(r?.total ?? c.amount)} taken from InstaPay`) : L(`${c.name}: اتسحب ${M2(c.amount)} من الكاش`, `${c.name}: ${M2(c.amount)} taken from cash`)); return true; };
  const undo = async c => { const { error } = await sb.rpc('unpay_owner_draw', { did: c.id }).then(x => x, x => ({ error: x })); if (error){ toast(error.message, true); return false; } logAct('owner_draw_unpaid', { name: c.name, month: MON.ym, amount: +c.amount }); return true; };
  $$('tr[data-c] [data-f]', box).forEach(inp => inp.onchange = async () => {
    const c = of(inp), f = inp.dataset.f, v = f === 'amount' ? +inp.value || 0 : f === 'method' ? inp.value : inp.value.trim() || null; if (f === 'name' && !v) return redraw();
    const { error } = await sb.from('owner_draws').update({ [f]: v }).eq('id', c.id); if (error) return toast(error.message, true); c[f] = v; toast(t('saved')); if (f === 'amount' || f === 'method') ownerDraws(box, redraw); });
  $$('[data-op]', box).forEach(b => b.onclick = async () => { const c = of(b); if (!(+c.amount > 0)) return toast(L('اكتب المبلغ','Enter the amount'), true); b.disabled = true; if (await pay(c, localDate())) redraw(); else b.disabled = false; });
  $$('[data-od]', box).forEach(i => i.onchange = async () => { if (i.value && await pay(of(i), i.value)) redraw(); });
  $$('[data-ou]', box).forEach(b => b.onclick = async () => { b.disabled = true; if (await undo(of(b))){ toast(L('رجع مش مدفوع، والمبلغ رجع مكانه','Not paid any more; the money is back')); redraw(); } else b.disabled = false; });
  $$('[data-rm]', box).forEach(b => b.onclick = async () => { const c = of(b);
    if (!(await confirmBox(c.paid_on ? L('مسح البند ده؟ المبلغ المدفوع هيرجع مكانه.','Delete this item? The money paid goes back.') : L('مسح البند ده؟','Delete this item?'), t('delete')))) return;
    if (c.paid_on && !(await undo(c))) return; const { error } = await sb.from('owner_draws').delete().eq('id', c.id); if (error) return toast(error.message, true); redraw(); });
  $('#odAdd', box).onclick = async () => {
    const name = $('#odN', box).value.trim(), amount = +$('#odA', box).value; if (!name || !(amount > 0)) return toast(L('اكتب الاسم والمبلغ','Enter the name and amount'), true);
    const { error } = await sb.from('owner_draws').insert({ month, name, amount, method: $('#odM', box).value, note: $('#odNote', box).value.trim() || null }); if (error) return toast(error.message, true);
    logAct('owner_draw', { month, name, amount }); ownerDraws(box, redraw); };
  $('#odCopy', box).onclick = async () => {
    const { data: prev } = await sb.from('owner_draws').select('name,amount,note,method').eq('month', ymShift(MON.ym, -1) + '-01');
    if (!prev?.length) return toast(L('الشهر اللي فات مفيهوش','Last month has none'), true);
    const had = new Set(data.map(c => c.name)), add = prev.filter(c => !had.has(c.name)).map(c => ({ ...c, month })); if (!add.length) return toast(L('كلهم موجودين','All already here'));
    const { error } = await sb.from('owner_draws').insert(add); if (error) return toast(error.message, true); ownerDraws(box, redraw); };
}

/* ---------------- InstaPay & cash sheet ---------------- */
const MONEY_DEF = { opening: 0, openingDate: '' };
const moneyCfg = () => ({ ...MONEY_DEF, ...(S.settings.money || {}) });
const dayOf = ts => localDate(new Date(ts));

function viewMoney(el){
  el.className = 'view';
  if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  el.innerHTML = `<div id="mnBody"></div>`;
  moneySheet($('#mnBody', el));
}

/* One month of InstaPay and drawer cash, day by day. The sheet and the "now" boxes both use it, so they always agree. */
async function moneyData(month){
  const cfg = moneyCfg(), days = ymDays(month);
  const ym = days[0].slice(0, 7), ops = cfg.openings || {}, to = days.at(-1);
  // where counting starts: the latest month whose starting balance was typed, or the old starting-balance day
  const anchors = Object.entries(ops).filter(([k, v]) => k <= ym && v != null).map(([k, v]) => ({ day: k + '-01', amt: +v, month: 1 }));
  if (cfg.openingDate && cfg.openingDate <= to) anchors.push({ day: cfg.openingDate, amt: +cfg.opening || 0, month: 0 });
  anchors.sort((a, b) => a.day.localeCompare(b.day) || a.month - b.month);
  const anc = anchors.at(-1) || { day: days[0], amt: 0 };
  const openDay = anc.day, from = openDay < days[0] ? openDay : days[0];
  const startTs = new Date(from + 'T00:00:00').toISOString(), endTs = new Date(new Date(to + 'T00:00:00').getTime() + 864e5).toISOString();
  const [sales, mdays, sp, moves, cashE] = await Promise.all([
    fetchAllRange('sales', 'created_at,total,payment', startTs, endTs),
    sb.from('money_days').select('*').gte('day', from).lte('day', to),
    sb.from('supplier_payments').select('id,amount,fee,created_at,paid_on,method,supplier_id,note,purchase_id,purchases(status)').eq('method', 'instapay').gte('created_at', new Date(new Date(from + 'T00:00:00').getTime() - 864e5 * 3).toISOString()),
    sb.from('money_moves').select('*').gte('day', from).lte('day', to).order('created_at'),
    fetchAllRange('cash_entries', 'created_at,kind,amount', startTs, endTs),
  ]).catch(e => [null]);
  if (!sales || mdays.error || sp.error || moves.error) throw new Error((mdays?.error || sp?.error || moves?.error)?.message || '');
  const agg = {};
  const D = d => agg[d] ||= { insta: 0, cash: 0, nInsta: 0, auto: [], manual: [] };
  sales.forEach(s => { const x = D(dayOf(s.created_at)); if (s.payment === 'instapay'){ x.insta += +s.total; x.nInsta++; } else x.cash += +s.total; });
  // the cash column is the drawer: cash sales + other income − expenses (salary advances included)
  cashE.forEach(c => { const x = D(dayOf(c.created_at)); if (c.kind === 'income') x.cash += +c.amount; else if (c.kind === 'expense') x.cash -= +c.amount; });
  sp.data.filter(p => p.purchases?.status !== 'cancelled').forEach(p => D(p.paid_on || dayOf(p.created_at)).auto.push(p));
  moves.data.filter(m => m.method === 'instapay').forEach(m => D(m.day).manual.push(m));   // other cash moves are in the cash window
  const md = Object.fromEntries(mdays.data.map(r => [r.day, r]));
  // running balance from the opening day
  let bal = anc.amt, startBal = null; const rows = [];
  for (let d = from; d <= to; d = localDate(new Date(new Date(d + 'T12:00:00').getTime() + 864e5))){
    const a = agg[d] || { insta: 0, cash: 0, nInsta: 0, auto: [], manual: [] }, m = md[d] || {};
    const instaIn = m.insta_in != null ? +m.insta_in : a.insta;
    const manIn = sum(a.manual.filter(x => x.method === 'instapay' && x.direction === 'in'), x => x.amount);
    const out = sum(a.auto, x => +x.amount + (+x.fee || 0)) + sum(a.manual.filter(x => x.method === 'instapay' && x.direction === 'out'), x => +x.amount + (+x.fee || 0));   // what really left the account, fees included
    if (d === days[0]) startBal = d >= openDay ? r2(bal) : null;
    if (d >= openDay) bal += instaIn + manIn - out;
    if (d >= days[0]) rows.push({ d, a, m, instaIn, manIn, out, bal: d >= openDay ? bal : null, cashIn: m.cash_in != null ? +m.cash_in : a.cash });
  }
  return { days, ym, ops, agg, md, rows, startBal, bal };
}
/* What we have right now: the InstaPay balance, and drawer cash of days not ticked as collected (this month and last). */
/* All the cash we have: what the days brought (after their expenses), minus suppliers paid in cash and other cash out.
   hand = only what was already collected from the store; all = with the days not collected yet. */
async function cashNow(){
  const { data: x, error } = await sb.rpc('cash_position'); if (error) throw error;
  const open = r2((+moneyCfg().cashOpen || 0) + await cashFix(localDate().slice(0, 7))), hand = r2(open + +x.collected - x.suppliers - x.tips - x.advances + +x.moves);
  return { ...x, open, hand, waiting: r2(x.waiting), all: r2(hand + +x.waiting) };
}
async function moneyNow(){
  const today = localDate(), [now, cash] = await Promise.all([moneyData(today.slice(0, 7)), cashNow()]);
  return { insta: r2(now.rows.filter(r => r.d <= today).at(-1)?.bal ?? now.bal), cash };
}
/* How the cash number is made up, other cash in or out, and "I counted it": type what is really in hand and the number starts from there. */
async function cashWindow(done){
  const m = modal(`<h3>${L('الكاش معانا دلوقتي','Cash we have now')}</h3><div id="cwB">…</div><div class="foot"><button class="btn alt" data-sheet>${L('افتح الشيت','Open the sheet')}</button><button class="btn" data-x>${t('close')}</button></div>`), box = m.el.querySelector('#cwB');
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('[data-sheet]').onclick = () => { m.close(); MON.ym = localDate().slice(0, 7); go('money'); };
  const draw = async () => {
    let x, mv; try { x = await cashNow(); const r = await sb.from('money_moves').select('*').eq('method', 'cash').order('day', { ascending: false }).limit(300); if (r.error) throw r.error; mv = r.data.filter(k => k.method === 'cash' && !k.cost_id && k.day >= x.from); }
    catch (e) { return box.innerHTML = `<p class="muted">${esc(e.message || t('offline'))}</p>`; }
    if (!box.isConnected) return;
    const line = (n, v, note = '') => `<div class="tot"><span>${n}${note ? ` <small class="muted">${note}</small>` : ''}</span><span class="num ${v < 0 ? 'down' : ''}">${M2(v)}</span></div>`;
    box.innerHTML = `${x.open ? line(L('تعديل (عدّ الكاش أو بداية الشهر)','Correction (counting, or the month\'s start)'), x.open) : ''}
      ${line(L('إيراد الأيام اللي استلمتها','Days collected'), r2(x.collected), L(`من ${fmtDate(new Date(x.from + 'T12:00:00'))}، بعد مصاريف كل يوم`, `from ${fmtDate(new Date(x.from + 'T12:00:00'))}, after each day's expenses`))}
      ${line(L('مدفوع كاش للموردين','Suppliers paid in cash'), -x.suppliers)}${+x.tips ? line(L('إكراميات','Tips'), -x.tips) : ''}${+x.advances ? line(L('سلف من صفحة الحضور','Advances from Attendance'), -x.advances) : ''}${+x.moves ? line(L('مرتبات وحركات كاش تانية','Salaries and other cash in and out'), +x.moves) : ''}
      <div class="tot big"><span>${L('في إيدي','In hand')}</span><span class="num">${M2(x.hand)}</span></div>
      ${line(L('أيام لسه ما استلمتهاش','Days not collected') + `: ${x.days.length}`, x.waiting, x.days.map(d => `${dayNum(d.d)}/${+d.d.slice(5, 7)}`).slice(0, 8).join('، '))}
      <div class="tot big"><span>${L('الكل','Everything')}</span><span class="num">${M2(x.all)}</span></div>
      <div class="cw-box"><b>${L('عدّيت الكاش اللي في إيدي','I counted the cash in hand')}</b><div class="muted" style="font-size:13px">${L('اكتب اللي معاك فعلًا، من غير كاش الأيام اللي لسه في المحل. الرقم هيبدأ من عنده ويكمّل.','Type what you really have, without the days still in the store. The number starts from there and carries on.')}</div>
        <div class="row" style="gap:8px;margin-top:6px"><input id="cwR" type="number" step="any" placeholder="${x.hand}" style="width:150px;text-align:center"><button class="btn" id="cwOk">${t('save')}</button></div></div>
      <div class="cw-box"><b>${L('حركة كاش تانية','Other cash in or out')}</b><div class="muted" style="font-size:13px">${L('زي سحب للبيت. مش بتتحسب في المصاريف ولا الأرباح. المرتبات ونصيب الملاك بيتدفعوا من صفحة الشهر.','Such as money taken home. It does not count in expenses or profit. Salaries and owners\' shares are paid from the Month page.')}</div>
        <div class="row wrap" style="gap:8px;margin-top:6px"><select id="cwD" style="width:110px"><option value="out">${L('خرج','Out')}</option><option value="in">${L('دخل','In')}</option></select><input id="cwA" type="number" step="any" min="0" placeholder="${t('amount')}" style="width:110px"><input id="cwN" placeholder="${L('لمين / ليه','Who / why')}" style="flex:1;min-width:130px"><input id="cwY" type="date" value="${localDate()}" min="${x.from}" max="${localDate()}" style="width:150px"><button class="btn" id="cwAdd">${L('إضافة','Add')}</button></div>
        ${mv.length ? `<table style="margin-top:8px"><tbody>${mv.map(k => `<tr><td class="muted">${k.day}</td><td>${esc(k.note || '')}</td><td class="num ${k.direction === 'in' ? 'up' : 'down'}">${M2(k.direction === 'in' ? k.amount : -k.amount)}</td><td>${k.pay_id || k.draw_id ? `<small class="muted">${L('من صفحة الشهر','from the Month page')}</small>` : `<button class="btn alt sm" data-rm="${k.id}">✕</button>`}</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
    const again = () => { done?.(); draw(); };
    box.querySelector('#cwOk').onclick = async () => { const i = box.querySelector('#cwR'), v = +i.value; if (i.value === '' || isNaN(v)) return toast(L('اكتب المبلغ','Enter the amount'), true);
      const now = await cashNow().catch(() => null); if (!now) return toast(t('offline'), true);
      const cashOpen = r2((+moneyCfg().cashOpen || 0) + v - now.hand), value = { ...moneyCfg(), cashOpen, counts: [...(moneyCfg().counts || []), { d: localDate(), a: r2(v - now.hand) }] }, { error } = await sb.from('settings').upsert({ key: 'money', value }); if (error) return toast(error.message, true);
      S.settings.money = value; dropOldReloads(); logAct('cash_counted', { real: v, system: now.hand }); toast(L(`اتظبط: في إيدك ${M2(v)}`, `Set: ${M2(v)} in hand`)); again(); };
    box.querySelector('#cwAdd').onclick = async () => { const amount = +box.querySelector('#cwA').value, note = box.querySelector('#cwN').value.trim(); if (!(amount > 0) || !note) return toast(L('اكتب المبلغ والسبب','Enter the amount and why'), true);
      const row = { day: box.querySelector('#cwY').value || localDate(), method: 'cash', direction: box.querySelector('#cwD').value, amount, note }, { error } = await sb.from('money_moves').insert(row); if (error) return toast(error.message, true); logAct('cash_move', row); toast(t('saved')); again(); };
    box.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { if (!(await confirmBox(L('مسح الحركة دي؟','Delete this entry?'), t('delete')))) return; const { error } = await sb.from('money_moves').delete().eq('id', b.dataset.rm); if (error) return toast(error.message, true); again(); });
  };
  draw();
}
async function moneySheet(box, quiet){
  if (!quiet) box.innerHTML = '…';   // quiet = redraw in place after an edit (no flash, keep scroll and cursor)
  let data; try { data = await moneyData(MON.ym); } catch (e) { return box.innerHTML = `<p class="muted">${t('offline')} ${esc(e.message)}</p>`; }
  const { days, ym, ops, agg, md, rows, startBal, bal } = data, today = localDate();
  const shown = rows.filter(r => r.d <= today);
  const notCollected = shown.filter(r => !r.m.collected && r.cashIn);
  const nav = monthNav(() => moneySheet(box));
  const act = document.activeElement, keep = act && box.contains(act) && act.closest('tr[data-d]') ? [act.closest('tr').dataset.d, act.dataset.f] : null;
  const scrollers = []; for (let n = box; n; n = n.parentElement) if (n.scrollTop) scrollers.push([n, n.scrollTop]);
  const tw = box.querySelector('.table-wrap'), twPos = tw ? [tw.scrollTop, tw.scrollLeft] : null;
  box.innerHTML = `<div class="row wrap" style="justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">
      <h2 style="margin:0">${L('الإنستاباي والكاش','InstaPay & cash')}</h2><div class="row" style="gap:8px;align-items:center">${nav.html}<button class="btn alt sm" id="mnImp">⬆ ${L('استيراد شيت قديم','Import old sheet')}</button></div></div>
    ${kpiRowM([[L('رصيد الإنستاباي دلوقتي','InstaPay balance now'), M2(shown.at(-1)?.bal ?? bal), 'main'], [L('دخل إنستاباي الشهر ده','InstaPay in this month'), M2(sum(shown, r => r.instaIn + r.manIn))],
      [L('اتدفع من الإنستاباي','Paid out of InstaPay'), M2(sum(shown, r => r.out))], [L('الكاش في الدرج','Cash in drawer'), M2(sum(shown, r => r.cashIn))],
      [L('كاش لسه ما استلمتوش','Cash not collected yet'), `${M2(sum(notCollected, r => r.cashIn))} <small>(${notCollected.length} ${L('يوم','days')})</small>`]])}
    <div class="muted" style="margin-bottom:8px">${L('الأرقام الخضرا جاية من الكاشير لوحدها؛ لو غيّرت رقم بيبقى أزرق وتقدر ترجّعه بـ ↺.','Numbers come from the till by themselves; a number you change turns blue and ↺ puts the till\'s number back.')}</div>
    <div class="table-wrap"><table class="money"><thead><tr><th>${L('اليوم','Day')}</th><th>${L('إنستاباي داخل','InstaPay in')}</th><th>${L('مدفوعات (إنستاباي)','Payments (InstaPay)')}</th><th>${L('رصيد الإنستاباي','InstaPay balance')}</th>
      <th>${L('الكاش في الدرج','Cash in drawer')}</th><th>${L('استلمت الكاش؟','Cash collected?')}</th><th>${L('ملاحظات','Notes')}</th></tr></thead><tbody>
      <tr class="open-row"><td class="dn"><b>${L('رصيد أول الشهر','Start of month')}</b></td><td colspan="2" class="muted" style="font-size:12px">${ops[ym] != null ? L('إنت كاتبه بإيدك','You typed this') : L('= آخر رصيد في الشهر اللي فات','= last month\'s closing balance')}</td>
        <td><div class="cell"><input type="number" step="any" id="mnStart" class="${ops[ym] != null ? 'edited' : 'auto'}" value="${startBal != null ? startBal : ''}">${ops[ym] != null ? `<button class="x" id="mnStartReset" title="${L('رجّعه لآخر رصيد الشهر اللي فات','Back to last month\'s closing balance')}">↺</button>` : ''}</div></td><td colspan="3"></td></tr>
      ${rows.map(r => { const fut = r.d > today, ei = r.m.insta_in != null, ec = r.m.cash_in != null;
        return `<tr data-d="${r.d}" class="${fut ? 'fut' : ''}"><td class="dn"><b>${dayNum(r.d)}</b> <span class="muted">${dayName(r.d)}</span></td>
          <td><div class="cell"><input type="number" step="any" data-f="insta_in" class="${ei ? 'edited' : 'auto'}" value="${fut && !ei ? '' : r2(r.instaIn)}" title="${ei ? L('الكاشير: ','Till: ') + r2(r.a.insta) : ''}">${ei ? `<button class="x" data-reset="insta_in" title="${L('رجّع رقم الكاشير','Back to the till number')}">↺</button>` : ''}</div>${ei ? diffTag(r.instaIn - r.a.insta) : ''}
            ${r.manIn ? `<small class="up">+${M2(r.manIn)}</small>` : ''}${fut ? '' : `<button class="ilist" data-ilist="${r.d}" title="${L('كل تحويلات الإنستاباي في اليوم ده','Every InstaPay sale that day')}">${r.a.nInsta || 0} ${L('عملية','sales')} ▸</button>`}</td>
          <td><button class="btn alt sm pay-btn" data-pay="${r.d}">${r.out ? M2(r.out) : '+'}</button>${r.a.auto.length + r.a.manual.length ? ` <small class="muted">${r.a.auto.length + r.a.manual.length}</small>` : ''}</td>
          <td class="num"><b>${r.bal != null && !fut ? M2(r.bal) : ''}</b></td>
          <td><div class="cell"><input type="number" step="any" data-f="cash_in" class="${ec ? 'edited' : 'auto'}" value="${fut && !ec ? '' : r2(r.cashIn)}" title="${ec ? L('الكاشير: ','Till: ') + r2(r.a.cash) : ''}">${ec ? `<button class="x" data-reset="cash_in">↺</button>` : ''}</div>${ec ? diffTag(r.cashIn - r.a.cash) : ''}</td>
          <td class="ctr">${fut ? '' : `<label class="yn ${r.m.collected ? 'yes' : (r.cashIn ? 'no' : '')}"><input type="checkbox" data-f="collected" ${r.m.collected ? 'checked' : ''}><span>${r.m.collected ? L('أيوه','Yes') : L('لأ','No')}</span></label>`}</td>
          <td><input data-f="note" value="${esc(r.m.note || '')}"></td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td>${t('total')}</td><td class="num">${M2(sum(shown, r => r.instaIn + r.manIn))}</td><td class="num">${M2(sum(shown, r => r.out))}</td><td class="num"><b>${M2(shown.at(-1)?.bal ?? 0)}</b></td>
        <td class="num">${M2(sum(shown, r => r.cashIn))}</td><td class="ctr">${shown.filter(r => r.m.collected).length}/${shown.length}</td><td></td></tr></tfoot></table></div>`;
  nav.wire(box);
  scrollers.forEach(([n, y]) => n.scrollTop = y);
  if (twPos){ const t2 = box.querySelector('.table-wrap'); if (t2){ t2.scrollTop = twPos[0]; t2.scrollLeft = twPos[1]; } }
  if (keep){ const el2 = box.querySelector(`tr[data-d="${keep[0]}"] [data-f="${keep[1]}"]`); if (el2) el2.focus({ preventScroll: true }); }
  const saveDay = async (d, patch) => {
    const { error } = await sb.from('money_days').upsert({ day: d, ...patch, updated_at: new Date().toISOString() }, { onConflict: 'day' });
    if (error) return toast(error.message, true); return true;
  };
  $$('tr[data-d] [data-f]', box).forEach(inp => inp.onchange = async () => {
    const d = inp.closest('tr').dataset.d, f = inp.dataset.f;
    const v = f === 'collected' ? inp.checked : f === 'note' ? (inp.value.trim() || null) : num(inp.value);
    if (await saveDay(d, { [f]: v })){ logAct('money_day', { day: d, [f]: v }); if (f === 'note') toast(t('saved')); else moneySheet(box, true); }
  });
  $$('[data-reset]', box).forEach(b => b.onclick = async () => { if (await saveDay(b.closest('tr').dataset.d, { [b.dataset.reset]: null })) moneySheet(box, true); });
  $$('[data-ilist]', box).forEach(b => b.onclick = () => instaList(b.dataset.ilist, agg[b.dataset.ilist], md[b.dataset.ilist], () => moneySheet(box, true)));
  $('#mnImp', box).onclick = () => importMoneyExcel(() => moneySheet(box));
  $$('[data-pay]', box).forEach(b => b.onclick = () => dayPayments(b.dataset.pay, agg[b.dataset.pay] || { auto: [], manual: [] }, () => moneySheet(box, true)));
  const setStart = async v => { if (await saveStart('openings', ym, v)) moneySheet(box, true); };
  $('#mnStart', box).onchange = e => setStart(e.target.value === '' ? null : num(e.target.value));
  if ($('#mnStartReset', box)) $('#mnStartReset', box).onclick = () => setStart(null);
}

const diffTag = v => { v = r2(v); return v ? `<small class="${v > 0 ? 'up' : 'down'}" title="${L('الفرق عن السيستم','Difference from the system')}">${v > 0 ? '+' : ''}${money(v)}</small>` : ''; };
async function fetchAllRange(table, select, fromTs, toTs){
  let out = [], from = 0; const size = 1000;
  for (;;){
    const { data, error } = await sb.from(table).select(select).gte('created_at', fromTs).lt('created_at', toTs).order('created_at').range(from, from + size - 1);
    if (error) throw error; out = out.concat(data); if (data.length < size) break; from += size;
  }
  return out;
}

function dayPayments(d, a, done){
  const supName = id => S.suppliers.find(s => s.id === id)?.name || '';
  const feeIn = (x, tb) => `<input type="number" step="any" min="0" data-fee="${x.id}" data-tb="${tb}" value="${+x.fee || 0}" style="width:80px" title="${L('رسوم إنستاباي','InstaPay fee')}">`;
  const feeTh = `<thead><tr><th></th><th>${t('amount')}</th><th>${L('الرسوم','Fee')}</th><th></th><th></th></tr></thead>`;
  const m = modal(`<h3>${L('حركات الإنستاباي يوم','InstaPay moves on')} ${d}</h3>
    ${a.auto.length ? `<div class="muted" style="margin:6px 0">${L('مدفوع لموردين (من المشتريات)','Paid to suppliers (from Purchases)')}</div>
      <table>${feeTh}<tbody>${a.auto.map(p => `<tr><td>${esc(supName(p.supplier_id))}</td><td class="num">${M2(p.amount)}</td><td>${feeIn(p, 'supplier_payments')}</td><td class="muted" colspan="2">${p.note === 'Paid on delivery' ? L('مع الاستلام','on delivery') : L('سداد','payment')}</td></tr>`).join('')}</tbody></table>
      <p class="muted" style="font-size:12px">${L('دي بتتغير من المشتريات ← حسابات الموردين.','Change these in Purchases → Supplier balances.')}</p>` : ''}
    <div class="muted" style="margin:10px 0 6px">${L('حركات تانية','Other moves')}</div>
    <table>${feeTh}<tbody>${a.manual.map(x => x.cost_id || x.pay_id || x.draw_id ? `<tr><td>${esc(x.note || '')}</td><td class="num">${M2(x.amount)}</td><td>${feeIn(x, 'money_moves')}</td><td class="muted" colspan="2">${L('من صفحة الشهر','from the Month page')}</td></tr>` : `<tr data-m="${x.id}"><td><select data-f="direction"><option value="out" ${x.direction === 'out' ? 'selected' : ''}>${L('دفع (خارج)','Paid out')}</option><option value="in" ${x.direction === 'in' ? 'selected' : ''}>${L('داخل','Money in')}</option></select></td>
      <td><input type="number" step="any" data-f="amount" value="${x.amount}" style="width:110px"></td><td>${x.direction === 'out' ? feeIn(x, 'money_moves') : ''}</td><td><input data-f="note" value="${esc(x.note || '')}"></td><td><button class="btn alt sm" data-rm="${x.id}">✕</button></td></tr>`).join('')}
      <tr><td><select id="mvDir"><option value="out">${L('دفع (خارج)','Paid out')}</option><option value="in">${L('داخل','Money in')}</option></select></td>
        <td><input id="mvA" type="number" step="any" style="width:110px" placeholder="${t('amount')}"></td><td class="muted" id="mvF"></td><td><input id="mvN" placeholder="${L('لمين / ليه','To whom / why')}"></td><td><button class="btn sm" id="mvAdd">${L('إضافة','Add')}</button></td></tr></tbody></table>
    <div class="foot"><button class="btn" data-x>${t('close')}</button></div>`);
  const changed = () => done();   // redraw the sheet behind the window
  const fee = () => { const v = +m.el.querySelector('#mvA').value; m.el.querySelector('#mvF').textContent = v > 0 && m.el.querySelector('#mvDir').value === 'out' ? M2(instaFee(v)) : ''; };
  m.el.querySelector('#mvA').oninput = fee; m.el.querySelector('#mvDir').onchange = fee;
  $$('[data-fee]', m.el).forEach(i => i.onchange = async () => { const v = Math.max(0, +i.value || 0), { error } = await sb.from(i.dataset.tb).update({ fee: v }).eq('id', i.dataset.fee); if (error) return toast(error.message, true);
    a.auto.concat(a.manual).find(x => x.id === i.dataset.fee).fee = v; changed(); toast(t('saved')); });
  m.el.querySelector('[data-x]').onclick = () => m.close();
  m.el.querySelector('#mvAdd').onclick = async () => {
    const amount = +m.el.querySelector('#mvA').value; if (!(amount > 0)) return toast(L('اكتب المبلغ','Enter the amount'), true);
    const row = { day: d, method: 'instapay', direction: m.el.querySelector('#mvDir').value, amount, note: m.el.querySelector('#mvN').value.trim() || null };
    const { data, error } = await sb.from('money_moves').insert(row).select().single(); if (error) return toast(error.message, true);
    logAct('money_move', row); a.manual.push(data); changed(); m.close(); dayPayments(d, a, done);
  };
  $$('tr[data-m] [data-f]', m.el).forEach(inp => inp.onchange = async () => {
    const id = inp.closest('tr').dataset.m, f = inp.dataset.f, v = f === 'amount' ? +inp.value || 0 : f === 'note' ? inp.value.trim() || null : inp.value;
    const { data, error } = await sb.from('money_moves').update({ [f]: v }).eq('id', id).select().single(); if (error) return toast(error.message, true);
    Object.assign(a.manual.find(x => x.id === id), data); changed(); toast(t('saved')); if (f !== 'note'){ m.close(); dayPayments(d, a, done); }   // the fee follows the amount
  });
  $$('[data-rm]', m.el).forEach(b => b.onclick = async () => {
    const { error } = await sb.from('money_moves').delete().eq('id', b.dataset.rm); if (error) return toast(error.message, true);
    a.manual = a.manual.filter(x => x.id !== b.dataset.rm); changed(); m.close(); dayPayments(d, a, done);
  });
}


/* Every InstaPay sale of one day, one by one */
async function instaList(d, a, m, changed){
  instaList.changed = changed;
  const from = new Date(d + 'T00:00:00'), to = new Date(from.getTime() + 864e5);
  const w = modal(`<h3>${L('تحويلات الإنستاباي يوم','InstaPay sales on')} ${d} <span class="muted" style="font-weight:400">${dayName(d)}</span></h3><div id="ilBody">…</div>
    <div class="foot"><button class="btn alt" data-all="down" disabled>↓ ${L('قرّب الكل لتحت','Round all down')}</button><button class="btn alt" data-all="up" disabled>↑ ${L('قرّب الكل لفوق','Round all up')}</button><button class="btn" data-x>${t('close')}</button></div>`, { wide: true });
  w.el.querySelector('[data-x]').onclick = () => w.close();
  const { data, error } = await sb.from('sales').select('id,bill_no,created_at,kind,total,staff_id,customer_id,sale_items(product_id,name,qty,line_total)')
    .eq('payment', 'instapay').gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at');
  const body = w.el.querySelector('#ilBody'); if (!body) return;
  if (error) return body.innerHTML = `<p class="muted">${esc(error.message)}</p>`;
  const staffName = id => S.staff.find(x => x.id === id)?.name || '';
  const kindTxt = { sale: '', return: L('مرتجع','Return'), exchange: L('استبدال','Exchange') };
  data.forEach(x => { x.exact = r2(x.total - sum((x.sale_items || []).filter(isRoundItem), i => i.line_total)); });
  // total, with the exact amount beside it once it is rounded, and the choice: down, exact, up
  const totCell = x => `<b>${M2(x.total)}</b>${+x.total !== x.exact ? ` <small class="muted"><s>${r2(x.exact).toFixed(2)}</s></small>` : ''}`;
  const rndBtn = x => { const lo = wholeTo(x.exact, 'down'), hi = wholeTo(x.exact, 'up'), ed = `<button class="btn alt sm" data-own title="${L('اكتب المبلغ اللي الزبون حوّله','Enter the amount the customer sent')}">✎ ${L('تعديل','Edit')}</button>`;
    if (lo === hi) return `<div class="row rnd-c">${ed}${+x.total !== x.exact ? `<button class="btn alt sm" data-rnd="" title="${L('رجّع السعر الأصلي','Back to the exact price')}">↺ ${M2(x.exact)}</button>` : ''}</div>`;
    const b = (dir, v, txt, tip) => `<button data-rnd="${dir}" class="${+x.total === v ? 'on' : ''}" title="${tip}">${txt}</button>`;
    return `<div class="row rnd-c"><div class="seg3 rnd" dir="ltr">${lo !== x.exact ? b('down', lo, `↓ ${lo}`, L('قرّب لتحت','Round down')) : ''}${b('', x.exact, r2(x.exact).toFixed(2), L('السعر الأصلي','Exact price'))}${b('up', hi, `↑ ${hi}`, L('قرّب لفوق','Round up'))}</div>${ed}</div>`; };
  const tot = sum(data, x => x.total), manual = (a?.manual || []).filter(x => x.method === 'instapay' && x.direction === 'in');
  body.innerHTML = !data.length && !manual.length ? `<p class="muted">${L('مفيش تحويلات إنستاباي من الكاشير اليوم ده.','No InstaPay sales from the till that day.')}</p>` : `
    <div class="table-wrap" style="max-height:60vh"><table><thead><tr><th>#</th><th>${L('الوقت','Time')}</th><th>${L('الفاتورة','Bill')}</th><th>${L('الأصناف','Items')}</th><th>${L('الكاشير','Cashier')}</th><th>${t('total')}</th><th>${L('التقريب والتعديل','Round or edit')}</th><th></th></tr></thead><tbody>
    ${data.map((x, i) => `<tr data-sale="${x.id}" data-amt="${+x.total}"><td class="muted">${i + 1}</td><td class="num">${fmt12(new Date(x.created_at).toTimeString().slice(0, 5))}</td><td class="num">${x.bill_no ?? ''} ${kindTxt[x.kind] ? `<small class="down">${kindTxt[x.kind]}</small>` : ''}</td>
      <td style="font-size:13px">${(x.sale_items || []).filter(it => it.name && !isRoundItem(it)).map(it => `${esc(it.name)}${+it.qty !== 1 ? ` ×${r2(+it.qty)}` : ''}`).join('، ')}</td><td>${esc(staffName(x.staff_id))}</td><td class="num" data-tot>${totCell(x)}</td><td data-rc>${rndBtn(x)}</td><td><button class="btn alt sm" data-tocash="${x.id}">${L('حوّلها كاش','Make it cash')}</button></td></tr>`).join('')}
    ${manual.map(x => `<tr><td></td><td></td><td class="muted">${L('يدوي','Manual')}</td><td>${esc(x.note || '')}</td><td></td><td class="num"><b>${M2(x.amount)}</b></td><td></td><td></td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="5"><span id="ilN">${data.length}</span> ${L('عملية','sales')}</td><td class="num" id="ilT" data-man="${sum(manual, x => x.amount)}">${M2(tot + sum(manual, x => x.amount))}</td><td></td><td></td></tr></tfoot></table></div>
    ${m?.insta_in != null && r2(m.insta_in) !== r2(tot) ? `<p class="muted">${L('الشيت مستخدم رقمك','The sheet uses your number')} <b>${M2(m.insta_in)}</b> ${L('بدل رقم الكاشير','instead of the till\'s')} ${M2(tot)}.</p>` : ''}`;
  const all = [...w.el.querySelectorAll('[data-all]')], trOf = x => body.querySelector(`tr[data-sale="${x.id}"]`);
  const canRound = () => data.filter(x => !trOf(x).classList.contains('moved') && +x.total === x.exact && wholeTo(x.exact, 'up') !== x.exact);
  const allOff = () => { const off = !canRound().length; all.forEach(b => b.disabled = off); };
  const apply = async (list, dir) => {
    all.forEach(b => b.disabled = true); let n = 0;
    try { for (const x of list){ x.total = await setRounding(x.id, dir); n++; const tr = trOf(x); tr.dataset.amt = x.total; tr.querySelector('[data-tot]').innerHTML = totCell(x); tr.querySelector('[data-rc]').innerHTML = rndBtn(x); } }
    catch (e) { toast(e.message, true); }
    instaSums(); allOff();
    if (n){ logAct('sale_round', { day: d, on: dir === '' ? 'exact' : dir, bills: list.slice(0, n).map(x => x.bill_no) }); toast(typeof dir === 'number' ? L('اتسجل المبلغ اللي اتحوّل','Saved what the customer sent') : dir === 'up' ? L('اتقرّب لفوق','Rounded up') : dir === 'down' ? L('اتقرّب لتحت','Rounded down') : L('رجع السعر الأصلي','Exact price is back')); changed?.(); }
  };
  allOff();
  all.forEach(b => b.onclick = () => apply(canRound(), b.dataset.all));
  // the customer sent a different amount (60 for a bill of 59): type it, Enter saves, Esc leaves it
  const editAmount = x => { const cell = trOf(x).querySelector('[data-rc]'), back = () => { cell.innerHTML = rndBtn(x); };
    cell.innerHTML = `<div class="row rnd-c" data-esc><input type="number" step="any" min="0" value="${Math.abs(+x.total)}" style="width:95px;text-align:center"><button class="btn sm" data-sv>${t('save')}</button><button class="btn alt sm" data-no title="${t('cancel')}">✕</button></div>`;
    const i = cell.querySelector('input'); i.focus(); i.select(); let busy = false;
    const save = async () => { const v = r2(+i.value); if (busy) return; if (!(v > 0)) return toast(L('اكتب المبلغ','Enter the amount'), true); if (v === Math.abs(+x.total)) return back(); busy = true;
      const off = r2(v - Math.abs(x.exact));
      if (Math.abs(off) > 20 && !(await confirmBox(L(`الفاتورة بـ ${M2(Math.abs(x.exact))} وإنت كاتب ${M2(v)}. متأكد؟`, `The bill is ${M2(Math.abs(x.exact))} and you typed ${M2(v)}. Are you sure?`), t('save')))){ busy = false; return; }
      cell.querySelectorAll('button').forEach(k => k.disabled = true); await apply([x], v); if (cell.querySelector('[data-sv]')) back(); };
    cell.querySelector('[data-sv]').onclick = save; cell.querySelector('[data-no]').onclick = back;
    i.onkeydown = e => { if (e.key === 'Enter'){ e.preventDefault(); save(); } else if (e.key === 'Escape'){ e.stopPropagation(); back(); } }; };
  body.addEventListener('click', e => { const o = e.target.closest('[data-own]'); if (o) return editAmount(data.find(x => x.id === o.closest('tr').dataset.sale));
    const b = e.target.closest('[data-rnd]'); if (!b || b.classList.contains('on')) return; const id = b.closest('tr').dataset.sale; b.parentElement.querySelectorAll('button').forEach(k => k.disabled = true); apply([data.find(x => x.id === id)], b.dataset.rnd); });
}
/* the count and the total under the list, without the sales that were moved to cash */
function instaSums(){
  const rows = [...document.querySelectorAll('#ilBody tr[data-sale]')].filter(r => !r.classList.contains('moved'));
  const n = document.getElementById('ilN'); if (n) n.textContent = rows.length;
  const tt = document.getElementById('ilT'); if (tt) tt.textContent = M2(sum(rows, r => +r.dataset.amt) + (+tt.dataset.man || 0));
}

/* Import an old InstaPay sheet (Excel / Google Sheets download): one tab per month with Date, Instapay, Payments, Total, Notes, Taken? */
function importMoneyExcel(done){
  const m = modal(`<h3>${L('استيراد شيت الإنستاباي القديم','Import the old InstaPay sheet')}</h3>
    <p class="muted">${L('من جوجل شيتس: File ← Download ← Microsoft Excel (.xlsx)، وبعدين اختار الملف هنا. كل تاب شهر بيتقري لوحده.','From Google Sheets: File → Download → Microsoft Excel (.xlsx), then pick the file here. Each month tab is read.')}</p>
    <input type="file" id="mxF" accept=".xlsx,.xls,.csv"><div id="mxOut" style="margin-top:10px"></div>
    <div class="foot"><button class="btn alt" data-x>${t('close')}</button><button class="btn" data-ok disabled>${L('استيراد','Import')}</button></div>`, { wide: true });
  m.el.querySelector('[data-x]').onclick = () => m.close();
  let months = [];
  m.el.querySelector('#mxF').onchange = async e => {
    const out = m.el.querySelector('#mxOut'); out.textContent = '…';
    const X = await loadXLSX().catch(err => { out.textContent = err.message; }); if (!X) return;
    let wb; try { wb = X.read(await e.target.files[0].arrayBuffer(), { cellDates: true }); } catch (err){ return out.textContent = L('الملف ده مش مقروء','Could not read this file'); }
    months = wb.SheetNames.map(n => readMoneyTab(X, wb.Sheets[n], n)).filter(x => x && x.days.length).sort((a, b) => a.days[0].d.localeCompare(b.days[0].d));
    if (!months.length){ out.innerHTML = `<p class="down">${L('ملقيتش جدول فيه Date و Instapay.','No table with Date and Instapay columns found.')}</p>`; return; }
    const cfg = moneyCfg(), first = months[0];
    out.innerHTML = `<table><thead><tr><th>${L('الشهر','Month')}</th><th>${L('أيام','Days')}</th><th>${L('أول الشهر','Opener')}</th><th>${L('إنستاباي داخل','InstaPay in')}</th><th>${L('مدفوعات','Payments')}</th><th>${L('آخر رصيد في الشيت','Last total in sheet')}</th><th>${L('حسابنا','Our count')}</th></tr></thead><tbody>
      ${months.map(x => { const ours = r2((x.opener ?? 0) + sum(x.days, d => d.insta) - sum(x.days, d => sum(d.pays, p => p.amount)));
        return `<tr><td><b>${esc(x.name)}</b> <span class="muted">${x.days[0].d.slice(0, 7)}</span></td><td class="num">${x.days.filter(d => d.insta || d.pays.length).length}</td><td class="num">${x.opener != null ? M2(x.opener) : '—'}</td>
          <td class="num">${M2(sum(x.days, d => d.insta))}</td><td class="num">${M2(sum(x.days, d => sum(d.pays, p => p.amount)))}</td><td class="num">${x.lastTotal != null ? M2(x.lastTotal) : '—'}</td>
          <td class="num">${M2(ours)} ${x.lastTotal != null ? (Math.abs(ours - x.lastTotal) < 0.05 ? '<span class="up">✓</span>' : `<small class="down">${money(r2(ours - x.lastTotal))}</small>`) : ''}</td></tr>`; }).join('')}</tbody></table>
      <p class="muted" style="font-size:13px">${L('الأيام اللي فيها رقم في الشيت بتتكتب فوق رقم الكاشير. المدفوعات بتتحط في "مدفوعات" بالملاحظة بتاعتها. "Taken? = YES" بتعلّم "استلمت الكاش". لو استوردت نفس الشيت تاني مش هيتكرر حاجة. رقم Opener بيتحط في "رصيد أول الشهر" لكل شهر.','Days with a number replace the till\'s number. Payments go under Payments with their note. "Taken? = YES" ticks Cash collected. Importing the same sheet again repeats nothing. Each month\'s Opener goes into its "Start of month" balance.')}</p>`;
    m.el.querySelector('[data-ok]').disabled = false;
  };
  m.el.querySelector('[data-ok]').onclick = async () => {
    const btn = m.el.querySelector('[data-ok]'), out = m.el.querySelector('#mxOut'); btn.disabled = true;
    const allDays = months.flatMap(x => x.days.map(d => d.d));
    // drop what an earlier import of these days added, so nothing doubles
    const del = await sb.from('money_moves').delete().eq('source', 'excel').gte('day', allDays[0]).lte('day', allDays.at(-1));
    if (del.error){ btn.disabled = false; return toast(del.error.message, true); }
    const dayRows = [], moves = [];
    const openings = { ...(moneyCfg().openings || {}) };
    for (const x of months){
      if (x.opener != null) openings[x.days[0].d.slice(0, 7)] = x.opener;
      for (const d of x.days){
        const dayNote = d.pays.length ? null : d.note;
        if (d.insta || d.taken || dayNote) dayRows.push({ day: d.d, insta_in: d.insta || 0, collected: !!d.taken, ...(dayNote ? { note: dayNote } : {}), updated_at: new Date().toISOString() });
        d.pays.forEach(p => moves.push({ day: d.d, method: 'instapay', direction: p.amount < 0 ? 'in' : 'out', amount: Math.abs(p.amount), note: p.note || null, source: 'excel' }));
      }
    }
    for (let i = 0; i < dayRows.length; i += 200){ const { error } = await sb.from('money_days').upsert(dayRows.slice(i, i + 200), { onConflict: 'day' }); if (error){ btn.disabled = false; return toast(error.message, true); } }
    if (moves.length){ const { error } = await sb.from('money_moves').insert(moves); if (error){ btn.disabled = false; return toast(error.message, true); } }
    { const { error } = await sb.from('settings').upsert({ key: 'money', value: { ...moneyCfg(), openings } }); if (error) return toast(error.message, true); await refreshData(); }
    logAct('money_import', { days: dayRows.length, moves: moves.length });
    out.innerHTML = `<p class="up">${t('saved')}: ${dayRows.length} ${L('يوم','days')}، ${moves.length} ${L('حركة','moves')}</p>`;
    toast(t('saved')); done(); setTimeout(() => m.close(), 900);
  };
}

function readMoneyTab(X, ws, name){
  if (!ws || !ws['!ref']) return null;
  const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const low = v => String(v ?? '').trim().toLowerCase();
  const hi = rows.findIndex(r => r && r.some(v => low(v) === 'date') && r.some(v => /insta/.test(low(v))));
  if (hi < 0) return null;
  const h = rows[hi].map(low), col = re => h.findIndex(v => re.test(v));
  const c = { date: col(/^date$|التاريخ|اليوم/), insta: col(/insta/), pay: col(/payment|مدفوع/), total: col(/^total|الإجمالي|الرصيد/), note: col(/note|ملاحظ/), taken: col(/taken|استلم/) };
  const n = v => { if (v == null || v === '') return 0; const x = typeof v === 'number' ? v : parseFloat(String(v).replace(/[^\d.\-]/g, '')); return isNaN(x) ? 0 : x; };
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const thisYear = new Date().getFullYear(), nowM = new Date().getMonth();
  const toDay = v => {
    if (v instanceof Date && !isNaN(v)) return localDate(new Date(v.getTime() + 12 * 36e5));
    if (typeof v === 'number' && v > 20000 && v < 80000){ const p = X.SSF.parse_date_code(v); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; }
    const s = String(v ?? '').trim(); let mm = s.match(/^(\d{1,2})[-\s\/]([A-Za-z]{3})/);
    if (mm && MON[mm[2].toLowerCase()] != null){ const mo = MON[mm[2].toLowerCase()]; const y = mo > nowM ? thisYear - 1 : thisYear; return `${y}-${String(mo + 1).padStart(2, '0')}-${mm[1].padStart(2, '0')}`; }
    mm = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (mm) return mm[0];
    return null;
  };
  let opener = null, lastTotal = null; const days = [];
  for (const r of rows.slice(hi + 1)){
    if (!r) continue;
    const dv = r[c.date];
    if (/open|بداية|افتتاح/i.test(String(dv ?? ''))){ opener = n(c.insta >= 0 ? r[c.insta] : null) || n(c.total >= 0 ? r[c.total] : null); if (c.total >= 0 && r[c.total] != null) lastTotal = n(r[c.total]); continue; }
    const d = toDay(dv); if (!d) continue;
    const insta = c.insta >= 0 ? n(r[c.insta]) : 0, pay = c.pay >= 0 ? n(r[c.pay]) : 0;
    const note = c.note >= 0 && r[c.note] != null ? String(r[c.note]).trim() || null : null;
    const taken = c.taken >= 0 && /yes|نعم|ايوه|أيوه|✓|true/i.test(String(r[c.taken] ?? ''));
    if (insta || pay) if (c.total >= 0 && r[c.total] != null && r[c.total] !== '') lastTotal = n(r[c.total]);
    days.push({ d, insta: r2(insta), pays: pay ? [{ amount: r2(pay), note }] : [], note, taken });
  }
  return { name, opener, lastTotal, days };
}

/* switch one sale between InstaPay and cash (wrong button on the till) */
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-tocash],[data-toinsta]'); if (!b) return;
  const id = b.dataset.tocash || b.dataset.toinsta, pay = b.dataset.tocash ? 'cash' : 'instapay';
  b.disabled = true;
  let total; try { total = await switchPayment(id, pay); } catch (e) { b.disabled = false; return toast(e.message, true); }
  logAct('sale_payment', { sale: id, payment: pay });
  const tr = b.closest('tr'); tr.classList.toggle('moved', pay === 'cash');
  if (+tr.dataset.amt !== total){ tr.dataset.amt = total; tr.querySelector('td.num b').textContent = M2(total); }
  b.parentElement.innerHTML = pay === 'cash' ? `<span class="muted" style="font-size:12px">${L('بقت كاش','Now cash')}</span> <button class="btn alt sm" data-toinsta="${id}">${L('رجّعها','Undo')}</button>`
    : `<button class="btn alt sm" data-tocash="${id}">${L('حوّلها كاش','Make it cash')}</button>`;
  instaSums();
  toast(pay === 'cash' ? L('اتحولت كاش','Changed to cash') : L('رجعت إنستاباي','Back to InstaPay'));
  instaList.changed?.();
});
