/* 交易所與露天商店（T12，伺服器 world-chat src/market.ts，說明見 world-chat docs/API.md）。
   鋅幣交易、成交收 5%；雲端直接改存檔。
   賣東西要開攤（使用者 2026-12-24）：商人系或超級初學者、學會露天商店（canVend／vendSlots），每個帳號一攤、最多 3 天，
   商品是單價、可以只買一部分。交易所只負責搜尋全部攤位並購買；以前的整筆掛單（stallId 是 null）照常賣完或退回。
   改存檔的動作（開攤、收攤、購買、下架、領取）：先暫停遊戲、上傳存檔，雲端改好回傳新存檔，
   把這個角色的鋅幣／背包／個體換成雲端那份，再繼續遊戲（不用重新整理頁面）。 */
const MARKET_FEE = 0.05;
const STALL_TITLE_MAX = 20;
const MARKET_MAX_PRICE = 1e12;   // 單價×數量的上限，跟雲端一致
const market = { tab: 'browse', query: '', listings: [], mine: [], mail: { gold: 0, count: 0 }, log: [], myStall: null, msg: '', busy: false,
  sellCat: 'all', sellQ: '', draft: null, stall: null };

/* 商城來源不能交易（使用者 2026-12-24）：
     商城賣的東西本身、轉蛋碎片；轉蛋、卡冊開出來而且沒有其他來源的（怪物會掉、NPC 會賣的照常）。
   裝備插著不能交易的卡片也不行。雲端用同一份名單擋（scripts/gen_cloud_rules.js 旗標 8），改了要重產、伺服器先部署。 */
const MARKET_LOCK_TEXT = '商城物品無法上架交易所';
let _marketLocked = null;
function marketLockedIds() {
  if (_marketLocked) return _marketLocked;
  const lock = new Set([GACHA_SHARD, 'relic_box']), shop = CASH_SHOP.flatMap(c => c.items.map(([id]) => id));
  const cards = new Set();
  reachableLootMonsters().forEach(k => { if (MONSTER_CARD_DROPS[k]) cards.add(MONSTER_CARD_DROPS[k].card); });
  const other = id => gearHasOtherSource(id) || cards.has(id);
  // 箱子本身有其他來源（老舊收集冊怪物會掉）：開出來的也算有其他來源
  const poolIds = id => { const p = ITEMS[id].boxOpen && boxPool(ITEMS[id].boxOpen); return p ? p.ids : []; };
  // 具有魔力的卡片冊子：開出來的都當一般卡片（使用者 2027-01-01；751 張裡只有異種神木沒有別的來源）
  const free = new Set(shop.filter(id => other(id) || id === 'magic_card_album').flatMap(poolIds));
  shop.forEach(id => { lock.add(id); poolIds(id).forEach(x => { if (!other(x) && !free.has(x)) lock.add(x); }); });
  return (_marketLocked = lock);
}
function marketLocked(item, detail) {
  const L = marketLockedIds();
  return L.has(item) || ((detail && detail.cards) || []).some(c => L.has(c)) || hasDropEnch(detail);   // 掉落附魔的裝備先不能交易
}

/* 過濾現在不能買的。有被濾掉的就重問一次開放了沒：遊戲開著的時候才開放的，不然會一直看不到 */
async function marketVisible(list) {
  const ok = () => list.filter(l => !marketLocked(l.item, l.detail)), out = ok();
  return out.length < list.length && typeof shopAskTrade === 'function' && await shopAskTrade() ? ok() : out;
}
/* 商城物品的手續費（使用者 2027-01-01）：成交時買家另付給系統，單抽價的 5 倍；跟賣價分開，賣家自己選鋅幣或商城點數標價。
   好幾種轉蛋都有的照最便宜的算。伺服器用同一份（scripts/gen_cloud_rules.js 的 fee），改了要重產、伺服器先部署。 */
const SHOP_FEE_MULT = 5, SHOP_FEE_ENCHANT = 100;   // 附魔石固定收 100（使用者 2027-01-01）
const MARKET_CASH_MAX = 10000, MARKET_CASH_WEEKLY = 500;   // 點數標價的總價上限、每週最多領多少，跟伺服器一致
/* 開放商城交易後還是不能賣的：商城直接賣的都不行，只能賣轉蛋開出來的。
   沒開的轉蛋、卡冊和碎片等於直接送點數（使用者 2027-01-01）；倍增道具的手續費比商城價還貴（使用者 2027-01-02） */
function shopNoTrade() { return ['relic_box', GACHA_SHARD].concat(CASH_SHOP.flatMap(c => c.items.map(([id]) => id))); }
let _shopFees = null;
function shopFees() {
  if (_shopFees) return _shopFees;
  const lock = marketLockedIds(), no = new Set(shopNoTrade()), out = {}, set = (id, p) => { if (lock.has(id) && !no.has(id)) out[id] = Math.min(out[id] || Infinity, ENCHANTS[id] ? SHOP_FEE_ENCHANT : p * SHOP_FEE_MULT); };
  CASH_SHOP.flatMap(c => c.items).forEach(([id, p]) => {
    set(id, p);
    const pool = ITEMS[id].boxOpen && boxPool(ITEMS[id].boxOpen);
    if (pool) pool.ids.forEach(x => set(x, p));
  });
  return (_shopFees = out);
}
/* 道具、插著的卡、裝著的附魔各算各的 */
function marketFeeOf(item, detail) {
  const F = shopFees(), d = detail || {};
  return [item].concat(d.cards || [], d.enchants || []).reduce((s, id) => s + (F[id] || 0), 0);
}
const marketPriceText = (n, cur) => cur === 'cash' ? `💎 ${n.toLocaleString()}` : `${n.toLocaleString()} z`;

const MARKET_ERRORS = {
  FEE_CHANGED: '手續費有變動，請重新整理再買。',
  CASH_SHOP_ONLY: `只有商城物品可以用${CASH_POINT_NAME}標價。`,
  NOT_ENOUGH_POINTS: `${CASH_POINT_NAME}不夠。`,
  NAME_REQUIRED: '要先幫角色取名（雙擊角色名稱）才能交易。',
  NOT_TRADABLE: `${MARKET_LOCK_TEXT}。`,
  ILLEGAL_ITEM: '這件裝備的精煉或插卡資料不正確，不能上架。',
  ACCOUNT_FLAGGED: '帳號沒有通過雲端存檔檢查，不能使用交易所。',
  NOT_FOUND: '找不到這筆（可能已經賣掉或下架）。',
  EQUIPPED: '穿在身上的裝備要先卸下。',
  OWN_LISTING: '不能買自己的東西。',
  NOT_ENOUGH_GOLD: '鋅幣不夠。',
  TOO_MANY_LISTINGS: '超過可以擺的種類數。',
  CANNOT_VEND: '商人系或超級初學者，學會「露天商店」才能擺攤。',
  STALL_OPEN: '這個帳號已經有一攤，要先收攤。',
  SPOT_TAKEN: '這個號碼剛被別人擺走了，請換一個。',
  STALL_CLOSED: '這個攤位已經收了。',
  SOLD_OUT: '剩下的數量不夠了，請重新整理。',
  STALL_ONLY: '交易所不能直接上架，請到主城的露天市集擺攤。',
  VERSION_CONFLICT: '存檔版本不同步，請稍後再試。',
  OTHER_DEVICE: '已經在其他裝置登入。',
};
const marketErr = code => MARKET_ERRORS[code] || cloudErr(code);

function openMarketModal(tab) {
  if (tab) market.tab = tab;
  const m = document.getElementById('market-modal');
  if (!m) return;
  market.msg = '';
  m.classList.remove('hidden');
  marketTab(market.tab);
}
function closeMarketModal() {
  const m = document.getElementById('market-modal');
  if (m) m.classList.add('hidden');
}
function marketTab(tab) {
  market.tab = tab; market.msg = '';
  if (tab === 'browse') marketBrowse();
  else if (tab === 'stalls') marketStalls();
  else marketMine();
}

function marketItemLabel(item, detail, qty) {
  const d = detail || {};
  const name = typeof getItemDisplayName === 'function' && ITEMS[item] ? getItemDisplayName(item) : item;
  const ref = d.refine > 0 ? `+${d.refine} ` : '';
  const cards = (d.cards || []).length ? `（🃏${d.cards.map(id => CARDS[id] ? CARDS[id].name : id).join('、')}）` : '';
  return `${ref}${name}${cards}${qty > 1 ? ` ×${qty.toLocaleString()}` : ''}`;
}
/* ⓘ：看道具完整說明（精煉、卡片照掛單上的） */
function marketInfoBtn(item, detail) {
  if (typeof showItemInfo !== 'function' || !ITEMS[item]) return '';
  const d = detail || {};
  const cards = (d.cards || []).filter(id => /^[\w-]+$/.test(id)).join(',');
  return `<button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showItemInfo(event,'${item}',${Number(d.refine) || 0},'${cards}')">ⓘ</button>`;
}
/* 名稱搜尋 → 道具 id（伺服器沒有道具名稱，最多 50 個） */
function marketQueryIds(q) {
  q = q.trim().toLowerCase();
  if (!q) return null;
  return Object.keys(ITEMS).filter(id => {
    const n = (ITEMS[id].name || '').toLowerCase();
    return n.includes(q) || id === q;
  }).slice(0, 50);
}

async function marketBrowse() {
  market.msg = '';
  const ids = marketQueryIds(market.query);
  if (ids && !ids.length) { market.listings = []; market.found = []; market.msg = '沒有符合的道具。'; renderMarket(); return; }
  market.busy = true; renderMarket();
  try {
    const buy = market.findBuy;   // 有人在收（js/buy_stall.js）
    const r = await cloudPost(buy ? '/market/buystall/browse' : '/market/browse', ids ? { items: ids } : {});
    if (r.status === 200 && buy) market.found = r.data.orders || [];
    else if (r.status === 200) market.listings = await marketVisible(r.data.listings || []);
    else market.msg = marketErr(r.data.error);
  } catch (e) { market.msg = cloudErr(); }
  market.busy = false; renderMarket();
}
async function marketMine() {
  const c = cloudConf();
  if (!c) { renderMarket(); return; }
  market.busy = true; renderMarket();
  try {
    const r = await cloudPost('/market/mine', { token: c.token });
    if (r.status === 200) Object.assign(market, { mine: r.data.listings || [], mail: r.data.mail || { gold: 0, count: 0 }, log: r.data.log || [], myStall: r.data.stall || null, buyStall: r.data.buyStall || null, orders: r.data.orders || [] });
    else market.msg = marketErr(r.data.error);
  } catch (e) { market.msg = cloudErr(); }
  market.busy = false; renderMarket();
}

/* 改存檔的共同流程：暫停 → 上傳 → 呼叫 → 換上雲端改好的角色資料 → 繼續 */
async function marketAct(path, body, doneMsg) {
  if (market.busy) return null;
  if (!cloudConf()) { market.msg = '買賣要先登入雲端存檔（☰ → 雲端存檔）。'; renderMarket(); return null; }
  if (!state) { market.msg = '進入角色後才能買賣。'; renderMarket(); return null; }
  market.busy = true; market.msg = ''; renderMarket();
  const wasRunning = typeof loopRunning === 'function' && loopRunning();
  if (wasRunning) stopLoop();
  let result = null;
  try {
    for (let i = 0; i < 20 && cloud.busy; i++) await new Promise(r => setTimeout(r, 250));
    if (!(await cloudUpload({ reason: 'market' }))) { market.msg = cloud.msg || '上傳存檔失敗。'; return null; }
    const conf = cloudConf();
    const r = await cloudPost(path, Object.assign({ token: conf.token, baseVersion: conf.version || 0, slot: Number(currentSlot) }, body));
    if (r.status !== 200) { market.msg = marketErr(r.data.error); return null; }
    if (r.data.save) marketApplySave(r.data.save);
    market.msg = typeof doneMsg === 'function' ? doneMsg(r.data) : doneMsg;
    result = r.data;
  } catch (e) {
    market.msg = cloudErr();
  } finally {
    if (wasRunning && !document.hidden && cloud.status !== 'other_device' && !cloud.banned) resumeFromHidden();   // 交易中切走或離開角色就不接；切回來由 ui.js 接
    market.busy = false;
    if (typeof renderAll === 'function') renderAll();
    renderMarket();
  }
  return result;
}
/* 雲端只改了這個角色的鋅幣、背包、個體：換上去、存檔，版本跟雲端對齊 */
function marketApplySave(save) {
  const data = JSON.parse(save.data);
  const s = data.slots && data.slots[String(currentSlot)];
  if (!s) return;
  const gold0 = state.gold || 0;
  state.gold = s.gold; zenyIn('trade', s.gold - gold0);
  const had = itemTotals(state);
  state.inventory = s.inventory || [];
  state.instances = s.instances || {};
  Object.entries(itemTotals(state)).forEach(([id, n]) => itemIn('trade', id, n - (had[id] || 0)));
  if (typeof recomputeDerived === 'function') recomputeDerived(true);
  saveGame();
  const c = cloudConf();
  Object.assign(c, { version: save.version, lastSyncAt: Date.now(), lastHash: (p => cloudHash(p.data + p.extra))(cloudSplitSave(buildFullBackup())) });
  cloudSetConf(c);
}

/* 攤位商品是單價、可以只買一部分；舊掛單整筆買 */
async function marketBuy(id) {
  const l = market.listings.concat(market.stall ? market.stall.listings : []).find(x => x.id === id);
  if (!l) return;
  const el = document.getElementById('market-qty-' + id);
  const qty = l.stallId ? Math.floor(Number(el && el.value) || 0) : l.qty;
  if (qty < 1 || qty > l.qty) { market.msg = `數量要在 1～${l.qty.toLocaleString()}。`; renderMarket(); return; }
  const total = l.stallId ? l.price * qty : l.price, fee = (l.fee || 0) * qty, cash = l.cur === 'cash', points = fee + (cash ? total : 0);
  if (state && !cash && total > (state.gold || 0)) { market.msg = `鋅幣不夠，需要 ${total.toLocaleString()}。`; renderMarket(); return; }
  if (state && points > cashPoints()) { market.msg = `${CASH_POINT_NAME}不夠，總共要 ${points.toLocaleString()}，你有 ${cashPoints().toLocaleString()}。`; renderMarket(); return; }
  const pay = cash ? `💎 ${total.toLocaleString()} ${CASH_POINT_NAME}` : `${total.toLocaleString()} 鋅幣`;
  if (!await uiConfirm(`用 ${pay}購買 ${marketItemLabel(l.item, l.detail, qty)}？` + (fee ? `\n另付系統手續費：💎 ${fee.toLocaleString()}\n總共要付：💎 ${points.toLocaleString()}${cash ? '' : ` ＋ ${total.toLocaleString()} 鋅幣`}` : ''))) return;
  const r = await marketAct('/market/buy', l.stallId ? { id, qty, ...(l.fee ? { fee: l.fee } : {}) } : { id }, '購買成功，已放進背包。');
  if (!r) return;
  l.qty -= qty;
  if (l.qty <= 0) [market.listings, market.stall ? market.stall.listings : []].forEach(a => { const i = a.findIndex(x => x.id === id); if (i >= 0) a.splice(i, 1); });
  renderMarket();
}
async function marketCancel(id) {
  if (!await uiConfirm('下架這筆？道具會退回背包。')) return;
  marketAct('/market/cancel', { id }, '已下架，道具退回背包。').then(r => { if (r) marketMine(); });
}
function marketCollect() {
  marketAct('/market/collect', {}, marketCollectText)
    .then(r => { if (r) marketMine(); });
}
/* ---- 擺攤 ---- */
async function openMyStall(spot) {
  openMarketModal('mine');
  if (state && spot) stallDraft().spot = buyDraft().spot = spot;
  await hubStallFetch();
  renderMarket();
}
function stallSpotPick(n) { stallDraft().spot = n; renderMarket(); }
/* 還在擺的攤位商品（過期的不算，領取時退回） */
function marketMyStallRows() { return market.mine.filter(l => l.stallId && l.status === 'open' && l.expiresAt > gameNow()); }
/* 準備開攤的清單；換角色就重來。背包裡已經沒有的拿掉、數量不超過手上有的 */
function stallDraft() {
  if (!market.draft || market.draft.slot !== String(currentSlot)) market.draft = { slot: String(currentSlot), title: '', spot: 0, items: [] };
  const d = market.draft;
  d.items = d.items.filter(x => {
    const row = (state.inventory || []).find(r => r.item === x.item && (r.instanceId || null) === x.instanceId);
    if (row) x.max = row.qty;
    return !!row && row.qty > 0;
  });
  d.items.forEach(x => { x.qty = Math.min(x.qty, x.max); });
  return d;
}
/* 認道具本身，不認第幾格：打怪中背包順序會變 */
function stallPick(item, instanceId) {
  const row = (state.inventory || []).find(r => r.item === item && (r.instanceId || '') === instanceId), d = stallDraft();
  if (!row) return;
  if (d.items.length >= vendSlots()) { market.msg = `最多擺 ${vendSlots()} 種。`; renderMarket(); return; }
  market.msg = '';
  d.items.push({ item: row.item, instanceId: row.instanceId || null, qty: row.instanceId ? 1 : row.qty, max: row.qty, price: '' });
  renderMarket();
}
function stallUnpick(i) { stallDraft().items.splice(i, 1); renderMarket(); }
function stallSet(i, k, v) { const x = stallDraft().items[i]; if (x) x[k] = k === 'cur' ? v : Math.floor(Number(v) || 0); }
async function stallOpenSubmit() {
  const d = stallDraft(), bad = t => { market.msg = t; renderMarket(); };
  const title = d.title.trim();
  if (!title) return bad('請幫攤位取個名稱。');
  if ([...title].length > STALL_TITLE_MAX) return bad(`攤位名稱最多 ${STALL_TITLE_MAX} 個字。`);
  if (!d.spot) return bad('請選一個攤位號碼。');
  if (!d.items.length) return bad('還沒選要賣的道具。');
  for (const x of d.items) {
    const name = marketItemLabel(x.item, x.instanceId && state.instances[x.instanceId], 1);
    if (x.qty < 1) return bad(`「${name}」的數量要在 1～${x.max.toLocaleString()}。`);
    if (!(x.price >= 1)) return bad(`「${name}」還沒填單價。`);
    if (x.cur === 'cash' && x.price * x.qty > MARKET_CASH_MAX) return bad(`「${name}」的總價最多 ${MARKET_CASH_MAX.toLocaleString()} ${CASH_POINT_NAME}。`);
    if (x.price * x.qty > MARKET_MAX_PRICE) return bad(`「${name}」的總價太高了。`);
  }
  const sum = cur => d.items.filter(x => (x.cur === 'cash') === cur).reduce((a, x) => a + x.price * x.qty, 0), zeny = sum(false), cash = sum(true);
  const get = [zeny ? `約 ${Math.floor(zeny * (1 - MARKET_FEE)).toLocaleString()} 鋅幣` : '', cash ? `💎 ${cash.toLocaleString()} ${CASH_POINT_NAME}` : ''].filter(Boolean).join('、');
  if (!await uiConfirm(`在 ${d.spot} 號開攤「${title}」：${d.items.length} 種道具，全部賣完實拿${get}？${cash ? `\n${CASH_POINT_NAME}每週最多領 ${MARKET_CASH_WEEKLY}，超過的留到之後領。` : ''}\n道具會先移到攤位上，最多擺 3 天，沒賣完的可以領回。`)) return;
  const look = typeof paperdollLookOf === 'function' ? paperdollLookOf(state) : null;
  const r = await marketAct('/market/stall/open', { spot: d.spot, title, look, items: d.items.map(x => ({ item: x.item, instanceId: x.instanceId, qty: x.qty, price: x.price, ...(x.cur === 'cash' ? { cur: 'cash' } : {}) })) }, '開攤了！可以繼續打怪或離線，攤位會留著。');
  await hubStallFetch();   // 號碼被搶走時，格子狀態也要更新
  if (r) { market.draft = null; hubStallState.page = Math.floor((d.spot - 1) / HUB_STALL_SPOTS.length); marketMine(); } else renderMarket();
}
async function stallClose() {
  if (!await uiConfirm('收攤？沒賣完的道具會退回這個角色的背包，賣出的錢一起領取。')) return;
  const r = await marketAct('/market/stall/close', {}, marketCollectText);
  if (r) { hubStallFetch(); marketMine(); }
}

/* ---- 逛攤位 ---- */
async function marketStalls() {
  market.stall = null; market.busy = true; renderMarket();
  if (!(await hubStallFetch())) market.msg = cloudErr();
  market.busy = false; renderMarket();
}
async function openStall(id) {
  const m = document.getElementById('market-modal');
  if (m) m.classList.remove('hidden');
  Object.assign(market, { tab: 'stalls', stall: null, msg: '', busy: true });
  renderMarket();
  try {
    const r = await cloudPost('/market/stall/view', { id });
    if (r.status === 200) {
      const all = r.data.listings || [], listings = await marketVisible(all);
      market.stall = { ...r.data.stall, orders: r.data.orders || [], listings, hidden: all.length - listings.length };
    }
    else market.msg = marketErr(r.data.error);
  } catch (e) { market.msg = cloudErr(); }
  market.busy = false; renderMarket();
}

/* 主城露天市集（使用者 2026-12-24）：固定號碼的格子，一頁 10 格、彼此不遮擋，擺攤的人自己選號碼。
   位置照手機畫面排：右上角是小地圖、上排中間是市集管理員、中排中間是玩家自己站的地方。
   在市集裡每分鐘更新一次，在主城其他地方 5 分鐘 */
const HUB_STALL_SPOTS = [[-21, -1], [-13, -1], [-21, 0], [-17, 0], [-13, 0], [-9, 0], [-21, 1], [-17, 1], [-13, 1], [-9, 1]];   // [x, 第幾排]
const HUB_STALL_Y = 22, HUB_STALL_GAP = 8.9;   // 中排的位置（同 HUB_LAYOUT 的露天市集）、排距
/* 視野「近」一格比較大，排距縮到下排進得了畫面；最少留一個人加招牌的高度，不會互相壓到 */
function hubStallGap() {
  if (typeof BF_CELL_Y === 'undefined' || !VIEW_CELLS || !_bfFitH) return HUB_STALL_GAP;
  const need = (ALLY_CHAR_H * bfZoomLevel().z + 24) / (BF_CELL_Y * _bfFitH / 100);
  return Math.min(HUB_STALL_GAP, Math.max(need, VIEW_CELLS.down * 0.8));
}
const HUB_STALL_LOOK = { job: 'merchant', gender: 'male', hairStyle: 1, hairColor: 0, hatViews: [], weaponCat: 'bare', shieldView: 0, robe: null };
const hubStallState = { at: 0, busy: null, page: 0, spots: 50, stalls: [] };
function hubStallPages() { return Math.max(1, Math.ceil(hubStallState.spots / HUB_STALL_SPOTS.length)); }
function hubStallGo(d) { const n = hubStallPages(); hubStallState.page = (hubStallState.page + d + n) % n; }
/* 抓全部攤位；抓到回 true。同時呼叫共用同一次 */
function hubStallFetch() {
  const h = hubStallState;
  if (h.busy) return h.busy;
  return (h.busy = cloudPost('/market/stall/list', { buy: true }).then(r => {
    if (r.status !== 200) return false;
    h.stalls = r.data.stalls || []; h.spots = r.data.spots || h.spots;
    return true;
  }).catch(() => false).finally(() => { h.busy = null; h.at = Date.now(); }));
}
/* 這一頁的格子：[{ no, x, y, stall }]，stall 是 null＝空位 */
function hubStallGrid() {
  const h = hubStallState, first = h.page * HUB_STALL_SPOTS.length, gap = hubStallGap();
  return HUB_STALL_SPOTS.map(([x, row], i) => ({ no: first + i + 1, x, y: HUB_STALL_Y + row * gap, stall: h.stalls.find(s => s.spot === first + i + 1) || null })).filter(g => g.no <= h.spots);
}
function hubStallNpcs() {
  const here = typeof townDistrictHere === 'function' ? townDistrictHere() : null;
  if (typeof cloudPost === 'function' && CLOUD_HAS_DOM && Date.now() - hubStallState.at > (here && here.id === 'stalls' ? 60000 : 300000)) hubStallFetch();
  return hubStallGrid().filter(g => g.stall).map(({ x, y, stall: s }) => ({
    id: 'stall:' + s.id, stallId: s.id, name: s.name, role: 'stall', district: 'stalls', x, y,
    fake: { id: 'stall:' + s.id, kind: s.kind === 'buy' ? 'buy' : 'sell', name: s.name, no: s.spot, title: s.title, look: s.look || HUB_STALL_LOOK },
  }));
}

/* 開攤選道具：分類＋搜尋＋圖示格子；不能交易、鎖定、穿在身上、已經選了的不列 */
function marketSellRows() {
  const worn = Object.values(state.equip || {}), picked = stallDraft().items;
  return (state.inventory || []).map(r => ({ r, inst: r.instanceId && state.instances ? state.instances[r.instanceId] : null }))
    .filter(x => ITEMS[x.r.item] && !marketLocked(x.r.item, x.inst) && !isItemLocked(x.r.item) && !(x.r.instanceId && worn.includes(x.r.instanceId))
      && !picked.some(p => p.item === x.r.item && p.instanceId === (x.r.instanceId || null)));
}
function marketSellCatsHtml() {
  const rows = marketSellRows();
  const cats = [{ key: 'all', icon: '', name: '全部' }].concat(INV_CATEGORIES);
  return `<div class="cloud-btns market-cats">${cats.map(c => {
    const n = c.key === 'all' ? rows.length : rows.filter(x => invCategoryOf(x.r.item) === c.key).length;
    return n || c.key === 'all' ? `<button class="btn-small ${market.sellCat === c.key ? '' : 'ghost'}" onclick="market.sellCat='${c.key}';renderMarket()">${c.icon} ${c.name} ${n}</button>` : '';
  }).join('')}</div>`;
}
function marketSellGridHtml() {
  const q = market.sellQ.trim().toLowerCase();
  const rows = marketSellRows().filter(x => (market.sellCat === 'all' || invCategoryOf(x.r.item) === market.sellCat)
    && (!q || marketItemLabel(x.r.item, x.inst, 1).toLowerCase().includes(q)));
  if (!rows.length) return '<div class="empty-hint">沒有符合的道具。</div>';
  return rows.map(({ r, inst }) => `<button type="button" class="att-cell market-cell" onclick="stallPick('${r.item}','${r.instanceId || ''}')">
      <img src="${itemImgSrc(r.item)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="att-name">${shopEsc(marketItemLabel(r.item, inst, 1))}</div>
      <div class="att-day">×${r.qty.toLocaleString()}</div></button>`).join('');
}
function marketSellGridUpdate() {
  const el = document.getElementById('market-sell-grid');
  if (el) el.innerHTML = marketSellGridHtml();
}

/* 一筆可以買的商品：上面名稱，下面賣家、單價、數量與購買 */
function marketBuyRowHtml(l, showSeller) {
  const dis = market.busy ? 'disabled' : '';
  const seller = !showSeller ? '' : l.stallId ? `<button type="button" class="market-link" onclick="openStall(${l.stallId})">🏪 ${shopEsc(l.sellerName)}</button>` : `<span class="market-seller">${shopEsc(l.sellerName)}</span>`;
  return `<div class="stall-row">
      <img src="${itemImgSrc(l.item)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="stall-main"><div>${marketInfoBtn(l.item, l.detail)}${shopEsc(marketItemLabel(l.item, l.detail, l.stallId ? 1 : l.qty))}</div>
        <div class="stall-sub"><span class="market-price">${marketPriceText(l.price, l.cur)}${l.stallId ? '' : '（整筆）'}</span>${l.fee ? `<span class="market-fee">手續費 💎 ${l.fee.toLocaleString()}</span>` : ''}${l.stallId ? `<span>剩 ${l.qty.toLocaleString()}</span>` : ''}${seller}</div></div>
      ${l.stallId && l.qty > 1 ? `<input id="market-qty-${l.id}" class="ab-select stall-num" type="number" min="1" max="${l.qty}" value="1" aria-label="數量">` : `<input id="market-qty-${l.id}" type="hidden" value="1">`}
      <button class="btn-small" ${dis} onclick="marketBuy(${l.id})">購買</button></div>`;
}
function stallOpenFormHtml() {
  const d = stallDraft(), max = vendSlots();
  if (hubStallState.stalls.some(s => s.spot === d.spot)) d.spot = 0;   // 選好之後被別人擺走
  const picked = d.items.map((x, i) => {
    const inst = x.instanceId && state.instances[x.instanceId], fee = marketFeeOf(x.item, inst);
    return `<div class="stall-row">
      <img src="${itemImgSrc(x.item)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="stall-main"><div>${marketInfoBtn(x.item, inst)}${shopEsc(marketItemLabel(x.item, inst, 1))}</div>
        <div class="stall-sub"><label>單價 <input class="ab-select stall-num wide" type="number" min="1" value="${x.price || ''}" oninput="stallSet(${i},'price',this.value)"></label>
          ${fee ? `<select class="ab-select" aria-label="用什麼收錢" onchange="stallSet(${i},'cur',this.value)"><option value="zeny">鋅幣</option><option value="cash" ${x.cur === 'cash' ? 'selected' : ''}>💎 ${CASH_POINT_NAME}</option></select>` : ''}
          ${x.instanceId ? '' : `<label>數量 <input class="ab-select stall-num" type="number" min="1" max="${x.max}" value="${x.qty}" oninput="stallSet(${i},'qty',this.value)">／${x.max.toLocaleString()}</label>`}${fee ? `<span class="market-fee">買家另付手續費 💎 ${fee.toLocaleString()}</span>` : ''}</div></div>
      <button class="btn-small ghost" onclick="stallUnpick(${i})">拿掉</button></div>`;
  }).join('');
  return `<input class="ab-select market-sell-q" maxlength="${STALL_TITLE_MAX}" placeholder="攤位名稱（顯示在招牌上）" value="${shopEsc(d.title)}" oninput="stallDraft().title=this.value">
    <div class="stall-head">攤位號碼 ${d.spot ? `<span class="market-price">${d.spot} 號</span>` : ''}</div>
    ${stallSpotsHtml(d.spot, 'stallSpotPick')}
    <div class="stall-head">要賣的道具 ${d.items.length}/${max}</div>
    ${picked || '<div class="empty-hint">從下面的背包點選。</div>'}
    <button class="btn btn-primary stall-open-btn" ${market.busy || !d.items.length ? 'disabled' : ''} onclick="stallOpenSubmit()">開攤</button>
    <div class="stall-head">背包</div>`
    + marketSellCatsHtml()
    + `<input id="market-sell-q" class="ab-select market-sell-q" placeholder="搜尋背包裡的道具" value="${shopEsc(market.sellQ)}" oninput="market.sellQ=this.value;marketSellGridUpdate()">`
    + `<div id="market-sell-grid" class="market-sell-grid">${marketSellGridHtml()}</div>`
    + '<div class="empty-hint">穿在身上、鎖定的道具和不可交易的商城物品不會列出。</div>';
}
function marketMineHtml() {
  if (!cloudConf()) return '<div class="empty-hint">登入後才有自己的攤位。</div>';
  const dis = market.busy ? 'disabled' : '';
  const rows = marketMyStallRows(), now = gameNow();
  const waiting = market.mine.filter(l => l.status === 'open' && l.expiresAt <= now).length;
  const got = market.orders.filter(o => o.got > o.claimed).length;
  const refund = market.orders.reduce((a, o) => a + (o.status === 'open' && o.expiresAt <= now ? o.left * o.price : 0), 0);
  const cash = market.mail.cash || 0, canCash = Math.min(cash, market.mail.cashLeft || 0);
  let html = `<div class="market-mail"><span>待領：${(market.mail.gold + refund).toLocaleString()} 鋅幣${cash ? `，💎 ${cash.toLocaleString()}（這週還能領 ${(market.mail.cashLeft || 0).toLocaleString()}）` : ''}${waiting ? `，${waiting} 種到期道具` : ''}${got ? `，${got} 種收購到的道具` : ''}</span>
    <button class="btn-small" ${dis || (market.mail.gold || canCash || (!cash && market.mail.count) || waiting || got || refund ? '' : 'disabled')} onclick="marketCollect()">領取</button></div>
    <div class="cloud-btns market-tabs">${[['sell', '🏪 賣攤'], ['buy', '🛒 收購攤']].map(([k, t]) => `<button class="btn-small ${market.side === k ? '' : 'ghost'}" onclick="marketSide('${k}')">${t}</button>`).join('')}</div>`;
  if (market.side === 'buy') return html + buyMineHtml();
  const own = l => `<div class="stall-row">
      <img src="${itemImgSrc(l.item)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="stall-main"><div>${marketInfoBtn(l.item, l.detail)}${shopEsc(marketItemLabel(l.item, l.detail, l.stallId ? 1 : l.qty))}</div>
        <div class="stall-sub"><span class="market-price">${marketPriceText(l.price, l.cur)}${l.stallId ? '' : '（整筆）'}</span>${l.fee ? `<span class="market-fee">買家另付手續費 💎 ${l.fee.toLocaleString()}</span>` : ''}${l.stallId ? `<span>剩 ${l.qty.toLocaleString()}</span>` : ''}</div></div>
      <button class="btn-small ghost" ${dis} onclick="marketCancel(${l.id})">下架</button></div>`;
  if (rows.length) {
    const h = Math.max(1, Math.ceil((rows[0].expiresAt - now) / 3600000));
    html += `<div class="stall-head">🏪 ${market.myStall ? `${market.myStall.spot} 號・${shopEsc(market.myStall.title)}` : '我的攤位'}　<span class="market-seller">還會擺 ${h >= 24 ? `${Math.floor(h / 24)} 天 ${h % 24} 小時` : `${h} 小時`}</span></div>
      ${rows.map(own).join('')}
      <button class="btn-small stall-open-btn" ${dis} onclick="stallClose()">收攤（退回沒賣完的）</button>`;
  } else if (!state) html += '<div class="empty-hint">進入角色後才能擺攤。</div>';
  else if (canVend()) html += stallOpenFormHtml();
  else html += '<div class="empty-hint">想賣東西給其他玩家，需要一個商人系職業或超級初學者的角色，並學會「露天商店」（手推車使用 3 級後可學）。</div>';
  const old = market.mine.filter(l => !l.stallId && l.status === 'open' && l.expiresAt > now);
  if (old.length) html += `<div class="stall-head">以前的掛單（賣完或到期為止）</div>${old.map(own).join('')}`;
  if (market.log.length) html += `<div class="stall-head">最近賣出</div><div class="stall-log">${market.log.map(x => {
    const [, id, n] = /^(.*)×(\d+)$/.exec(x.note) || [null, x.note, 1];
    return `<div><span>${shopEsc(marketItemLabel(id, null, Number(n)))}</span><span class="market-price">+${x.cash ? marketPriceText(x.cash, 'cash') : marketPriceText(x.gold, 'zeny')}</span></div>`;
  }).join('')}</div>`;
  return html;
}
function marketStallsHtml() {
  const s = market.stall, dis = market.busy ? 'disabled' : '';
  if (s) return `<div class="stall-head"><button class="btn-small ghost" onclick="marketStalls()">← 全部攤位</button>　${s.kind === 'buy' ? '🛒 收購・' : '🏪 '}${s.spot} 號・${shopEsc(s.title)}　<span class="market-seller">${shopEsc(s.name)}</span></div>
    <div class="market-list">${s.kind === 'buy' ? s.orders.map(o => buyOrderRowHtml(o, false)).join('') || '<div class="empty-hint">收滿了。</div>' : s.listings.map(l => marketBuyRowHtml(l, false)).join('') || (s.hidden ? '' : '<div class="empty-hint">賣完了。</div>')}${s.hidden ? `<div class="empty-hint">還有 ${s.hidden} 種商城物品，現在還不能買。</div>` : ''}</div>`;
  if (market.busy) return '<div class="empty-hint">讀取中…</div>';
  const all = hubStallState.stalls;
  return all.length ? `<div class="market-list">${all.map(x => `<button type="button" class="stall-card ${x.kind === 'buy' ? 'buy' : ''}" onclick="openStall(${x.id})">
      <b>${x.kind === 'buy' ? '🛒 收購・' : ''}${x.spot} 號・${shopEsc(x.title)}</b><span class="market-seller">${shopEsc(x.name)}・${x.count} 種${x.kind === 'buy' ? '想收' : '商品'}</span></button>`).join('')}</div>` : '<div class="empty-hint">目前沒有人擺攤。</div>';
}
function renderMarket() {
  const el = document.getElementById('market-modal-body');
  if (!el) return;
  const tabBtn = (k, t) => `<button class="btn-small ${market.tab === k ? '' : 'ghost'}" onclick="marketTab('${k}')">${t}</button>`;
  let html = `<div class="cloud-btns market-tabs">${tabBtn('browse', '🔎 搜尋')}${tabBtn('stalls', '🏪 逛攤位')}${tabBtn('mine', '📋 我的攤位')}</div>`;
  if (!cloudConf()) html += '<div class="cloud-msg">可以先逛逛，買賣要登入雲端存檔（☰ → 雲端存檔）。</div>';   // 沒登入也能看
  if (cloudFlagged()) html += '<div class="cloud-msg">⚠ 帳號沒有通過雲端存檔檢查，不能買賣。</div>';
  if (market.msg) html += `<div class="cloud-msg">${shopEsc(market.msg)}</div>`;
  if (market.tab === 'stalls') html += marketStallsHtml();
  else if (market.tab === 'mine') html += marketMineHtml();
  else {
    html += `<div class="cloud-btns market-tabs">${[[false, '有人在賣'], [true, '有人在收']].map(([k, t]) => `<button class="btn-small ${market.findBuy === k ? '' : 'ghost'}" onclick="marketFindSide(${k})">${t}</button>`).join('')}</div>
      <div class="cloud-form market-search"><input id="market-q" class="ab-select" placeholder="搜尋所有攤位的道具" value="${shopEsc(market.query)}"
        onkeydown="if(event.key==='Enter'){market.query=this.value;marketBrowse()}">
      <button class="btn-small" onclick="market.query=document.getElementById('market-q').value;marketBrowse()">搜尋</button></div>`;
    if (market.findBuy) html += market.found.length ? `<div class="market-list">${market.found.map(o => buyOrderRowHtml(o, true)).join('')}</div>` : `<div class="empty-hint">${market.busy ? '讀取中…' : '目前沒有人在收。'}</div>`;
    else html += market.listings.length ? `<div class="market-list">${market.listings.map(l => marketBuyRowHtml(l, true)).join('')}</div>`
      : `<div class="empty-hint">${market.busy ? '讀取中…' : '沒有找到商品。'}</div>`;
  }
  el.innerHTML = html;
}
