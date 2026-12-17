/* Offers engine: which offers are running now, and what they take off a cart. */
function offerIsLive(o, now = new Date()){
  if (!o.active) return false;
  if (o.starts_at && new Date(o.starts_at) > now) return false;
  if (o.ends_at && new Date(o.ends_at) < now) return false;
  if (o.weekdays && o.weekdays.length && !o.weekdays.includes(now.getDay())) return false;
  return true;
}
function offerTargets(o, p){
  if (!p) return false;
  if (o.target_type === 'all') return true;
  if (o.target_type === 'category') return (o.target_ids || []).includes(p.category_id);
  return (o.target_ids || []).includes(p.id);
}
// Best single offer label for a product tile (percent / amount only)
function tileOffer(p){
  let best = null;
  for (const o of S.offers) if (offerIsLive(o) && offerTargets(o, p) && (o.kind === 'percent' || o.kind === 'amount' || o.kind === 'buy_get')){
    const label = o.kind === 'percent' ? `-${+o.value}%` : o.kind === 'amount' ? `-${+o.value}` : `${o.buy_qty}+${o.get_qty}`;
    if (!best) best = label;
  }
  return best;
}
// Price of one unit after a percent/amount offer (used in tiles)
function unitOfferPrice(p){
  let price = +p.price, best = 0;
  for (const o of S.offers) if (offerIsLive(o) && offerTargets(o, p)){
    if (o.kind === 'percent') best = Math.max(best, price * o.value / 100);
    if (o.kind === 'amount') best = Math.max(best, Math.min(price, +o.value));
  }
  return r2(price - best);
}
/* lines: [{product_id, qty, unit_price, ...}]  → sets line.discount, returns {subtotal, discount, total, bundles} */
function priceCart(lines){
  const now = new Date();
  const live = S.offers.filter(o => offerIsLive(o, now));
  let subtotal = 0;
  for (const ln of lines){
    ln.discount = 0; ln.offer = null;
    const gross = ln.unit_price * ln.qty; subtotal += gross;
    if (ln.qty <= 0) continue;
    const p = prodById(ln.product_id);
    for (const o of live){
      if (!offerTargets(o, p)) continue;
      let d = 0;
      if (o.kind === 'percent') d = gross * o.value / 100;
      else if (o.kind === 'amount') d = Math.min(ln.unit_price, +o.value) * ln.qty;
      else if (o.kind === 'buy_get' && o.buy_qty > 0 && o.get_qty > 0 && !isLoose(ln.unit)){
        const free = Math.floor(ln.qty / (o.buy_qty + o.get_qty)) * o.get_qty; d = free * ln.unit_price;
      }
      if (d > ln.discount){ ln.discount = r2(d); ln.offer = o.name; }
    }
  }
  // bundles: fixed price for a set of items
  let bundleDisc = 0; const bundles = [];
  for (const o of live.filter(o => o.kind === 'bundle' && Array.isArray(o.bundle) && o.bundle.length)){
    const avail = id => lines.filter(l => l.product_id === id && !l.discount).reduce((a, l) => a + l.qty, 0);
    const times = Math.min(...o.bundle.map(b => Math.floor(avail(b.product_id) / (b.qty || 1))));
    if (times > 0 && isFinite(times)){
      const normal = o.bundle.reduce((a, b) => { const p = prodById(b.product_id); return a + (p ? +p.price * (b.qty || 1) : 0); }, 0);
      const d = (normal - o.value) * times;
      if (d > 0){ bundleDisc += d; bundles.push({ name: o.name, times, discount: r2(d) }); }
    }
  }
  const lineDisc = lines.reduce((a, l) => a + l.discount, 0);
  const discount = r2(lineDisc + bundleDisc);
  return { subtotal: r2(subtotal), discount, total: r2(subtotal - discount), bundles };
}
