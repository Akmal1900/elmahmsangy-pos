/* Owners: who took what from the store, month by month (manager only; the till records it from its own Owners tab). */
const OWN = { who: 'all' };
async function viewOwners(el){
  el.className = 'view'; if (!isOwner()) { el.innerHTML = `<p>${t('notAllowed')}</p>`; return; }
  const redraw = () => viewOwners(el), nav = monthNav(redraw), days = ymDays(MON.ym);
  el.innerHTML = `${nav.html}<div id="owBody" class="muted">…</div>`; nav.wire(el);
  const from = startOfDay(new Date(days[0] + 'T12:00:00')), to = addDays(startOfDay(new Date(days.at(-1) + 'T12:00:00')), 1);
  let rows; try { rows = await fetchAll('owner_items', '*', q => q.gte('created_at', from.toISOString()).lt('created_at', to.toISOString()).order('created_at', { ascending: false })); }
  catch { $('#owBody').textContent = t('offline'); return; }
  const all = S.owners || [], on = all.filter(o => o.active), val = r => +r.qty * +r.unit_price, cst = r => +r.qty * +r.unit_cost;
  const show = all.filter(o => o.active || rows.some(r => r.owner_id === o.id));
  if (OWN.who !== 'all' && !show.some(o => o.id === OWN.who)) OWN.who = 'all';
  const card = (id, name, rs) => `<button class="kpi own-card ${OWN.who === id ? 'on' : ''}" data-who="${id}"><div class="k">${esc(name)}</div><div class="v num">${M2(sum(rs, val))}</div><div class="d muted">${L('بالتكلفة','at cost')} ${M2(sum(rs, cst))}</div></button>`;
  const mine = OWN.who === 'all' ? rows : rows.filter(r => r.owner_id === OWN.who), nameOf = id => all.find(o => o.id === id)?.name || '?';
  const label = r => (r.product_id && prodById(r.product_id) ? pName(prodById(r.product_id)) : r.name) + (r.options ? ` (${Object.values(r.options).join('، ')})` : '');
  const unitOf = r => prodById(r.product_id)?.unit || 'piece', g = {};
  mine.forEach(r => { const o = g[label(r)] ||= { n: label(r), u: unitOf(r), q: 0, v: 0, c: 0 }; o.q += +r.qty; o.v += val(r); o.c += cst(r); });
  const sums = Object.values(g).sort((a, b) => b.v - a.v);
  const body = $('#owBody'); body.className = '';
  body.innerHTML = `
    <div class="kpis">${card('all', L('الكل','Everyone'), rows)}${show.map(o => card(o.id, o.name, rows.filter(r => r.owner_id === o.id))).join('')}</div>
    <div class="own-cols">
      <div class="card"><h3>${L('سجّل حاجة اتاخدت','Record something taken')}</h3>
        ${on.length ? `<div class="own-pick" id="owWho">${on.map((o, i) => `<button data-o="${o.id}" class="${(OWN.who === 'all' ? on.length === 1 && !i : OWN.who === o.id) ? 'on' : ''}">${esc(o.name)}</button>`).join('')}</div>
        <label>${L('الصنف','Item')}<input id="owP" placeholder="${L('اكتب اسم الصنف أو امسح الباركود…','Type an item name or scan a barcode…')}"></label>
        <div id="owSize"></div>
        <div class="grid2"><label>${L('الكمية','Quantity')} <span class="muted" id="owU"></span><input id="owQ" type="number" step="any" min="0" inputmode="decimal" value="1"></label>
          <label>${L('اليوم','Day')}<input id="owD" type="date" value="${localDate()}" max="${localDate()}"></label></div>
        <button class="btn" id="owAdd">${t('save')}</button>` : `<p class="muted">${L('ضيف اسم أول مالك من الناحية التانية.','Add the first owner\'s name in the other box.')}</p>`}</div>
      <div class="card"><h3>${L('أسماء الملاك','Owners\' names')}</h3>
        ${all.map(o => `<div class="row"><input data-on="${o.id}" value="${esc(o.name)}" class="grow" ${o.active ? '' : 'style="opacity:.5"'}><button class="btn alt sm" data-oh="${o.id}">${o.active ? L('إخفاء','Hide') : L('إظهار','Show')}</button></div>`).join('')}
        <div class="row"><input id="owNew" class="grow" placeholder="${L('اسم جديد','New name')}"><button class="btn sm" id="owNewB">+ ${t('add')}</button></div></div>
    </div>
    ${sums.length ? `<div class="own-cols"><div class="section"><h3>${L('خد إيه','What was taken')}</h3><table><thead><tr><th>${t('name')}</th><th>${L('الكمية','Qty')}</th><th>${L('بسعر البيع','At price')}</th><th>${L('بالتكلفة','At cost')}</th></tr></thead><tbody>
        ${sums.map(o => `<tr><td>${esc(o.n)}</td><td class="num">${qtyFmt(r3(o.q), o.u)}</td><td class="num">${M2(o.v)}</td><td class="num">${M2(o.c)}</td></tr>`).join('')}
        <tr class="tot-row"><td><b>${t('total')}</b></td><td></td><td class="num"><b>${M2(sum(mine, val))}</b></td><td class="num"><b>${M2(sum(mine, cst))}</b></td></tr></tbody></table></div>
      <div class="section"><h3>${L('كل مرة لوحدها','Each time')}</h3><table><thead><tr><th>${L('الوقت','When')}</th><th>${L('مين','Who')}</th><th>${t('name')}</th><th>${L('الكمية','Qty')}</th><th>${L('القيمة','Value')}</th><th></th></tr></thead><tbody>
        ${mine.map(r => `<tr><td>${timeFmt(r.created_at)}</td><td>${esc(nameOf(r.owner_id))}</td><td>${esc(label(r))}</td><td class="num">${qtyFmt(+r.qty, unitOf(r))}</td><td class="num">${M2(val(r))}</td><td><button class="btn alt sm" data-del="${r.id}" title="${L('امسحها ورجّعها للمخزون','Delete and put it back in stock')}">✕</button></td></tr>`).join('')}</tbody></table></div></div>`
      : `<p class="muted">${L('مفيش حاجة اتسجلت الشهر ده.','Nothing recorded this month.')}</p>`}`;
  $$('[data-who]', body).forEach(b => b.onclick = () => { OWN.who = b.dataset.who; redraw(); });
  const oops = e => e && (toast(e.message, true), true);
  $('#owNewB').onclick = async () => { const n = $('#owNew').value.trim(); if (!n) return;
    const { error } = await sb.from('owners').insert({ name: n, sort: all.length }); if (oops(error)) return; dropOldReloads(); await refreshData(); redraw(); };
  $('#owNew').onkeydown = e => { if (e.key === 'Enter') $('#owNewB').click(); };
  $$('[data-on]', body).forEach(i => i.onchange = async () => { const n = i.value.trim(); if (!n) return redraw(); const { error } = await sb.from('owners').update({ name: n }).eq('id', i.dataset.on); if (oops(error)) return; dropOldReloads(); await refreshData(); toast(t('saved')); redraw(); });
  $$('[data-oh]', body).forEach(b => b.onclick = async () => { const o = all.find(x => x.id === b.dataset.oh); const { error } = await sb.from('owners').update({ active: !o.active }).eq('id', o.id); if (oops(error)) return; dropOldReloads(); await refreshData(); redraw(); });
  $$('[data-del]', body).forEach(b => b.onclick = async () => { const r = rows.find(x => x.id === b.dataset.del);
    if (!await confirmBox(L(`تمسح "${label(r)}" من على ${nameOf(r.owner_id)}؟ هترجع للمخزون.`, `Delete "${label(r)}" from ${nameOf(r.owner_id)}? It goes back into stock.`), t('delete'))) return;
    const { error } = await sb.rpc('delete_owner_item', { iid: r.id }); if (oops(error)) return; logAct('owner_take_delete', { owner: nameOf(r.owner_id), item: label(r), qty: +r.qty }); dropOldReloads(); await refreshData().catch(() => {}); redraw(); });
  if (!on.length) return;
  let who = $('#owWho .on')?.dataset.o || null, prod = null, size = [];
  $$('#owWho [data-o]').forEach(b => b.onclick = () => { who = b.dataset.o; $$('#owWho [data-o]').forEach(x => x.classList.toggle('on', x === b)); });
  const drawSize = () => { // sizes / types of the chosen item, one row of buttons per group
    const os = prod ? S.options.filter(o => o.product_id === prod.id) : [];
    $('#owSize').innerHTML = [...new Set(os.map(o => o.group_name))].map(gr => `<div class="own-pick">${os.filter(o => o.group_name === gr).map(o => `<button data-sz="${o.id}" class="${size.includes(o) ? 'on' : ''}">${esc(o.name)}</button>`).join('')}</div>`).join('');
    $$('#owSize [data-sz]').forEach(b => b.onclick = () => { const o = os.find(x => x.id === b.dataset.sz); size = size.filter(x => x.group_name !== o.group_name).concat(o); drawSize(); });
  };
  itemPicker($('#owP'), { filter: p => p.active && !p.is_ingredient, keep: true, onPick: p => { prod = p; const os = S.options.filter(o => o.product_id === p.id);
    size = [...new Set(os.map(o => o.group_name))].map(gr => os.find(o => o.group_name === gr)); drawSize(); $('#owU').textContent = `(${unitLbl(p.unit)})`; $('#owQ').focus(); $('#owQ').select(); } });
  $('#owAdd').onclick = async e => {
    const q = +$('#owQ').value, d = $('#owD').value || localDate();
    if (!who) return toast(L('اختار الاسم','Pick a name'), true);
    if (!prod || $('#owP').value.trim() !== prod.name_ar || !(q > 0)) return toast(L('اختار الصنف والكمية','Pick an item and quantity'), true);
    const btn = e.currentTarget; btn.disabled = true;
    const item = { product_id: prod.id, name: prod.name_ar, qty: r3(q), unit_price: r2(+prod.price + sum(size, o => +o.price_delta || 0)), options: size.length ? Object.fromEntries(size.map(o => [o.group_name, o.name])) : null, option_ids: size.length ? size.map(o => o.id) : undefined };
    const at = d === localDate() ? new Date() : new Date(d + 'T12:00:00');
    const { error } = await sb.rpc('record_owner_take', { p: { id: uuid(), created_at: at.toISOString(), owner_id: who, staff_id: S.user.id, device: S.device, items: [item] } }).then(r => r, x => ({ error: x }));
    btn.disabled = false; if (oops(error)) return;
    dropOldReloads(); await refreshData().catch(() => {}); toast(`${t('saved')} · ${nameOf(who)}`); redraw();
  };
}
