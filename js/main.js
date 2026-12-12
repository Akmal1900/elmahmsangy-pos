/* Shell, navigation, start-up. */
const VIEWS = {
  sell:      { fn: el => viewSell(el, 'sale'), all: true },
  returns:   { fn: el => viewSell(el, 'return'), all: true },
  exchange:  { fn: el => viewSell(el, 'exchange'), all: true },
  shift:     { fn: viewShift, all: true },
  stock:     { fn: viewStock, all: true },
  purchases: { fn: viewPurchases },
  offers:    { fn: viewOffers },
  products:  { fn: viewProducts },
  reports:   { fn: viewReports },
  customers: { fn: viewCustomers },
  staff:     { fn: viewStaff },
  settings:  { fn: viewSettings, all: true },
};
let current = 'sell';
function go(name){ current = name; renderShell(name); }
function renderShell(name = current){
  current = name;
  const allowed = Object.keys(VIEWS).filter(k => VIEWS[k].all || isOwner());
  if (!allowed.includes(name)) name = current = 'sell';
  $('#app').innerHTML = `<div class="shell"><div class="topbar"><span class="brand">المحمصنجي</span>
    <div class="nav">${allowed.map(k => `<button data-v="${k}" class="${k === name ? 'on' : ''}">${t(k)}</button>`).join('')}</div>
    <span class="sp"></span><span class="pill" id="netPill"></span>
    ${S.shift ? '' : `<span class="pill off">${L('مفيش وردية','No shift')}</span>`}
    <span class="pill">${esc(S.user.name)}</span><button class="iconbtn" id="langBtn">${t('lang')}</button><button class="iconbtn" id="lockBtn">🔒 ${t('lock')}</button></div>
    <div id="view" class="view"></div></div>`;
  $$('.nav button').forEach(b => b.onclick = () => go(b.dataset.v));
  $('#langBtn').onclick = () => { setLang(LANG === 'ar' ? 'en' : 'ar'); renderShell(); };
  $('#lockBtn').onclick = () => { logAct('lock', {}); S.user = null; renderPin(); };
  updateNetPill();
  VIEWS[name].fn($('#view'));
}

async function boot(){
  const { data } = await sb.auth.getSession();
  if (!data.session){
    if (!navigator.onLine && S.products.length && store.get('device')) return renderPin();   // offline with cached data
    return renderLogin();
  }
  try { await refreshData(); S.online = true; }
  catch (e) { S.online = false; if (!S.products.length && !S.staff.length) return renderLogin(L('مفيش اتصال بقاعدة البيانات: ','Cannot reach the database: ') + e.message); }
  renderPin(); flush();
}
// Refresh items, prices and offers every 2 minutes so both tills stay the same.
setInterval(() => { if (S.user && navigator.onLine) refreshData().then(() => { if (current === 'sell' && $('#tiles')) drawTiles(); }).catch(() => {}); }, 120000);
// Lock after 10 minutes with no touch
let idleT = Date.now(); ['pointerdown','keydown'].forEach(e => document.addEventListener(e, () => idleT = Date.now(), true));
setInterval(() => { if (S.user && Date.now() - idleT > 10 * 60000 && !Till.lines.length){ S.user = null; renderPin(); } }, 30000);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot().catch(e => { $('#bootMsg') && ($('#bootMsg').textContent = e.message); });
