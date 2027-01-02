/* Shell, navigation, start-up.
   Two apps share this code: till.html (desktop till: selling only) and index.html (manager web: everything else). */
// every page of the manager is redrawn in place: no blank moment, no jump to the top
if (MODE === 'manager'){
  const where = () => [stockTab.tab, purTab.tab, MON.wTab, repState.open, salesTab.tab, itemsTab.kind, TGT.who, TGT.day].join('|');
  for (const n of ['viewReports', 'viewSales', 'viewProducts', 'viewOffers', 'viewStock', 'viewPurchases', 'viewMoney', 'viewWorkers', 'viewOwners', 'viewMonth', 'viewCustomers', 'viewStaff', 'viewSettings',
    'wkSummary', 'wkItems', 'wkTarget', 'wkList', 'wkCosts', 'salaryBills', 'monthSummary', 'ownerDraws', 'moneySheet', 'eventsPage', 'purNew', 'purList', 'purDebt', 'supReturn', 'supList', 'stockList', 'stockCount', 'stockWaste', 'repExp']){
    const draw = window[n]; window[n] = (box, ...a) => steady(box, n + '|' + where(), () => draw(box, ...a)); }
}
const VIEWS = MODE === 'till' ? {
  sell:      { fn: el => viewSell(el, 'sale') },
  returns:   { fn: el => viewSell(el, 'return') },
  exchange:  { fn: el => viewSell(el, 'exchange') },
  owners:    { fn: el => viewSell(el, 'owner') },
  settings:  { fn: viewSettings },
} : {
  reports:   { fn: viewReports },
  sales:     { fn: viewSales },
  products:  { fn: viewProducts },
  offers:    { fn: viewOffers },
  stock:     { fn: viewStock },
  purchases: { fn: viewPurchases },
  money:     { fn: viewMoney },
  workers:   { fn: viewWorkers },
  owners:    { fn: viewOwners },
  month:     { fn: viewMonth },
  customers: { fn: viewCustomers },
  staff:     { fn: viewStaff },
  settings:  { fn: viewSettings },
};
const ICON = {
  sell: '<path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 7H6"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  returns: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  exchange: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  shift: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><circle cx="12" cy="14.5" r="2"/>',
  stock: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5"/><path d="M12 13v8"/>',
  purchases: '<path d="M2 6h11v10H2z"/><path d="M13 9h4l4 4v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  offers: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  products: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
  sales: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  reports: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  customers: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14a6 6 0 0 1 3.5 6"/>',
  staff: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17a3.5 3.5 0 0 1 7 0"/><path d="M15 10h3M15 14h3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  owners: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/><path d="m9 3.2 1.5 1L12 2.6l1.5 1.6 1.5-1"/>',
  money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/>',
  month: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/><path d="M8 14h3v3H8z"/>',
  workers: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0"/><path d="M14 19a4 4 0 0 1 7.5-1.5"/><path d="M15 3.5l1 1 2-2"/>',
  sync: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/>',
  lang: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
};
const svgIcon = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
function tickClock(){ const c = $('#clock'); if (c) c.textContent = `${fmtTime(new Date())} · ${new Date().toLocaleDateString(LANG === 'ar' ? 'ar-EG' : 'en-GB', { day:'numeric', month:'short' })}`; }
setInterval(tickClock, 20000);
let current = MODE === 'till' ? 'sell' : 'reports';
try { const tb = sessionStorage.getItem('pos.tab'); if (tb && MODE === 'manager' && VIEWS[tb]) current = tb; sessionStorage.removeItem('pos.tab'); } catch {}
function go(name){
  if (S.newVersion && MODE === 'manager' && !$('.modal-bg')){ try { sessionStorage.setItem('pos.tab', name); } catch {} location.reload(); return; }   // move to the new version between screens
  current = name; renderShell(name); checkVersion();
}
/* A page left open for days keeps running old code. The manager looks for a newer version and moves to it the next time a tab is opened. */
let verAt = Date.now();
async function checkVersion(force){
  if (MODE !== 'manager' || S.newVersion || (!force && Date.now() - verAt < 180000)) return; verAt = Date.now();
  try {
    const mine = +(document.querySelector('script[src*="core.js"]').src.match(/v=(\d+)/) || [])[1];
    const live = +((await (await fetch(location.pathname + '?x=' + Date.now(), { cache: 'no-store' })).text()).match(/core\.js\?v=(\d+)/) || [])[1];
    if (live > mine) S.newVersion = live;
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });
// up to 8 favourite items picked in the manager, shown small in the middle of the till's top bar
function quickBar(){
  const list = (S.settings.quick || []).map(prodById).filter(p => p && p.active).slice(0, 8);
  if (!list.length) return '';
  return `<div class="quickbar">${list.map(p => `<button class="qk ${p.image_url ? "has-img" : ""}" data-quick="${p.id}" title="${esc(pName(p))}">${p.image_url ? `<img src="${esc(p.image_url)}" alt="" onerror="this.remove()">` : ''}<span class="qk-n">${esc(pName(p))}</span><span class="qk-p num">${r2(+p.price)}</span></button>`).join('')}</div>`;
}
function renderShell(name = current){
  current = name;
  const allowed = Object.keys(VIEWS);
  if (!allowed.includes(name)) name = current = allowed[0];
  $('#app').innerHTML = `<div class="shell"><div class="topbar">
    ${allowed.map(k => `<button class="tool ${k === name ? 'on' : ''}" data-v="${k}">${svgIcon(k)}<span>${t(k)}</span></button>`).join('')}
    <button class="tool" id="syncBtn" title="${L('مزامنة','Sync')}">${svgIcon('sync')}<span>${L('مزامنة','Sync')}</span></button>
    ${MODE === 'till' ? `<div id="qkSlot">${quickBar()}</div><div class="status till" id="netPill"></div>`   /* the till keeps the bar for selling: a note appears here only when something is wrong; sign out is in Settings */
      : `<span class="sp"></span><div class="status">${P.clock ? `<b id="clock" class="num" style="color:var(--ink);font-size:13px"></b>` : ''}<b style="color:var(--ink)">${MODE === 'till' ? L('الكاشير','Till') : L('الإدارة','Manager')}</b><span id="netPill"></span><span>${esc(S.user.name)}${S.device ? ' · ' + esc(S.device) : ''}</span></div>
    <button class="tool end" id="lockBtn">${svgIcon('lock')}<span>${t('lock')}</span></button>`}</div>
    <div id="view" class="view"></div>${MODE === 'manager' ? '<div id="billBox"></div>' : ''}</div>`;
  $$('.tool[data-v]').forEach(b => b.onclick = () => go(b.dataset.v));
  $$('[data-quick]').forEach(b => b.onclick = () => { if (!['sell', 'owners'].includes(current)) go('sell'); const p = prodById(b.dataset.quick); if (p){ sound('tap'); pickProduct(p); } });
  if ($('#lockBtn')) $('#lockBtn').onclick = signOutNow;
  $('#syncBtn').onclick = e => syncNow(e.currentTarget);
  updateNetPill(); tickClock(); if (MODE === 'manager') billReminders();
  VIEWS[name].fn($('#view'));
}

// Gives up waiting after ms; used so a dead connection can't keep the app on the loading screen.
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
// The saved sign-in, read straight from this device, for starting with no internet.
function savedSession(){
  try { const k = Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k)); const v = k && JSON.parse(localStorage.getItem(k));
    return v && v.user ? v : null; } catch { return null; }
}
async function boot(){
  let session = null;
  if (navigator.onLine){
    try { session = (await withTimeout(sb.auth.getSession(), 5000)).data.session; }
    catch { session = savedSession(); }            // internet "connected" but not really working
  } else session = savedSession();                  // no internet: use the sign-in saved on this PC
  if (!session) return renderLogin(navigator.onLine ? '' : L('مفيش إنترنت — أول تسجيل دخول محتاج نت.','No internet — the first sign-in needs internet.'));
  try { if (!navigator.onLine) throw new Error('offline'); await withTimeout(refreshData(), 8000); S.online = true; }
  catch (e) { S.online = false; if (!S.staff.length) return renderLogin(L('مفيش اتصال بقاعدة البيانات: ','Cannot reach the database: ') + e.message); }
  await startSession(session); updateNetPill(); flush(); autoBackup();
}
// Refresh items, prices and offers every 2 minutes so both tills stay the same.
setInterval(() => { if (S.user && navigator.onLine) refreshData().then(() => { if (current === 'sell' && $('#tiles')){ drawCats(); drawTiles(); } updateNetPill(); if (MODE === 'manager') billReminders(); }).catch(() => {}); }, 120000);

matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => P.theme === 'system' && applyPrefs());
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot().catch(e => { $('#bootMsg') && ($('#bootMsg').textContent = e.message); });
