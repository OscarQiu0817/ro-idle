/* 交易所（T12，伺服器 world-chat src/market.ts，說明見 world-chat docs/API.md）。
   決定（使用者 2026-12-05）：鋅幣交易、成交收 5%、每帳號最多 10 筆、7 天沒賣出退回；雲端直接改存檔。
   改存檔的動作（掛單、購買、取消、領取）：先暫停遊戲、上傳存檔，雲端改好回傳新存檔，
   把這個角色的鋅幣／背包／個體換成雲端那份，再繼續遊戲（不用重新整理頁面）。 */
const MARKET_FEE = 0.05;
const market = { tab: 'browse', query: '', listings: [], mine: [], mail: { gold: 0, count: 0 }, msg: '', busy: false, sell: null, sellCat: 'all', sellQ: '' };

/* 商城來源不能交易（使用者 2026-12-24：分身抽轉蛋再用交易所轉給主帳號）：
     商城賣的東西本身、轉蛋碎片；轉蛋、卡冊開出來而且沒有其他來源的（怪物會掉、NPC 會賣的照常）。
   裝備插著不能交易的卡片也不行。雲端用同一份名單擋（scripts/gen_cloud_rules.js 旗標 8），改了要重產、伺服器先部署。 */
const MARKET_LOCK_TEXT = '商城物品無法上架交易所';
let _marketLocked = null;
function marketLockedIds() {
  if (_marketLocked) return _marketLocked;
  const lock = new Set([GACHA_SHARD]), shop = CASH_SHOP.flatMap(c => c.items.map(([id]) => id));
  const cards = new Set();
  reachableLootMonsters().forEach(k => { if (MONSTER_CARD_DROPS[k]) cards.add(MONSTER_CARD_DROPS[k].card); });
  const other = id => gearHasOtherSource(id) || cards.has(id);
  // 箱子本身有其他來源（老舊收集冊怪物會掉）：開出來的也算有其他來源
  const poolIds = id => { const p = ITEMS[id].boxOpen && boxPool(ITEMS[id].boxOpen); return p ? p.ids : []; };
  const free = new Set(shop.filter(other).flatMap(poolIds));
  shop.forEach(id => { lock.add(id); poolIds(id).forEach(x => { if (!other(x) && !free.has(x)) lock.add(x); }); });
  return (_marketLocked = lock);
}
function marketLocked(item, detail) {
  const L = marketLockedIds();
  return L.has(item) || ((detail && detail.cards) || []).some(c => L.has(c));
}

const MARKET_ERRORS = {
  NOT_TRADABLE: `${MARKET_LOCK_TEXT}。`,
  ACCOUNT_FLAGGED: '帳號沒有通過雲端存檔檢查，不能使用交易所。',
  NOT_FOUND: '找不到這筆（可能已經賣掉或下架）。',
  EQUIPPED: '穿在身上的裝備不能掛單。',
  OWN_LISTING: '不能買自己的東西。',
  NOT_ENOUGH_GOLD: '鋅幣不夠。',
  TOO_MANY_LISTINGS: '同時最多掛 10 筆。',
  VERSION_CONFLICT: '存檔版本不同步，請稍後再試。',
  OTHER_DEVICE: '已經在其他裝置登入。',
};
const marketErr = code => MARKET_ERRORS[code] || cloudErr(code);

function openMarketModal() {
  const m = document.getElementById('market-modal');
  if (!m) return;
  market.msg = '';
  m.classList.remove('hidden');
  if (!cloudConf()) { market.msg = '交易所要先登入雲端存檔（☰ → 雲端存檔）。'; renderMarket(); return; }
  marketTab(market.tab);
}
function closeMarketModal() {
  const m = document.getElementById('market-modal');
  if (m) m.classList.add('hidden');
}
function marketTab(tab) {
  market.tab = tab; market.msg = '';
  if (tab === 'browse') marketBrowse();
  else if (tab === 'mine') marketMine();
  else renderMarket();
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
  const ids = marketQueryIds(market.query);
  if (ids && !ids.length) { market.listings = []; market.msg = '沒有符合的道具。'; renderMarket(); return; }
  market.busy = true; renderMarket();
  try {
    const r = await cloudPost('/market/browse', ids ? { items: ids } : {});
    if (r.status === 200) market.listings = (r.data.listings || []).filter(l => !marketLocked(l.item, l.detail));
    else market.msg = marketErr(r.data.error);
  } catch (e) { market.msg = cloudErr(); }
  market.busy = false; renderMarket();
}
async function marketMine() {
  const c = cloudConf();
  if (!c) return;
  market.busy = true; renderMarket();
  try {
    const r = await cloudPost('/market/mine', { token: c.token });
    if (r.status === 200) { market.mine = r.data.listings || []; market.mail = r.data.mail || { gold: 0, count: 0 }; }
    else market.msg = marketErr(r.data.error);
  } catch (e) { market.msg = cloudErr(); }
  market.busy = false; renderMarket();
}

/* 改存檔的共同流程：暫停 → 上傳 → 呼叫 → 換上雲端改好的角色資料 → 繼續 */
async function marketAct(path, body, doneMsg) {
  const c = cloudConf();
  if (!c || !state) return null;
  if (market.busy) return null;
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
  state.gold = s.gold;
  state.inventory = s.inventory || [];
  state.instances = s.instances || {};
  if (typeof recomputeDerived === 'function') recomputeDerived(true);
  saveGame();
  const c = cloudConf();
  Object.assign(c, { version: save.version, lastSyncAt: Date.now(), lastHash: (p => cloudHash(p.data + p.extra))(cloudSplitSave(buildFullBackup())) });
  cloudSetConf(c);
}

async function marketBuy(id) {
  const l = market.listings.find(x => x.id === id);
  if (!l) return;
  if (!await uiConfirm(`用 ${l.price.toLocaleString()} 鋅幣購買 ${marketItemLabel(l.item, l.detail, l.qty)}？`)) return;
  marketAct('/market/buy', { id }, '購買成功，已放進背包。').then(r => { if (r) marketBrowse(); });
}
async function marketCancel(id) {
  if (!await uiConfirm('下架這筆？道具會退回背包。')) return;
  marketAct('/market/cancel', { id }, '已下架，道具退回背包。').then(r => { if (r) marketMine(); });
}
function marketCollect() {
  marketAct('/market/collect', {}, d => d.gold || d.returned
    ? `領到 ${(d.gold || 0).toLocaleString()} 鋅幣${d.returned ? `、退回 ${d.returned} 件過期道具` : ''}。` : '沒有可以領的。')
    .then(r => { if (r) marketMine(); });
}
function marketSellPick(key) {
  const row = (state.inventory || [])[Number(key)];
  if (!row) return;
  if (marketLocked(row.item, row.instanceId && state.instances[row.instanceId])) { market.msg = marketErr('NOT_TRADABLE'); renderMarket(); return; }
  market.sell = { item: row.item, instanceId: row.instanceId || null, max: row.qty, qty: row.instanceId ? 1 : row.qty, price: '' };
  renderMarket();
}
async function marketSellSubmit() {
  const s = market.sell;
  if (!s) return;
  const qty = Math.floor(Number(document.getElementById('market-sell-qty').value) || 0);
  const price = Math.floor(Number(document.getElementById('market-sell-price').value) || 0);
  if (qty < 1 || qty > s.max) { market.msg = `數量要在 1～${s.max}。`; renderMarket(); return; }
  if (price < 1) { market.msg = '請輸入價格。'; renderMarket(); return; }
  const inst = s.instanceId && state.instances ? state.instances[s.instanceId] : null;
  const label = marketItemLabel(s.item, inst, qty);
  if (!await uiConfirm(`掛單：${label}，價格 ${price.toLocaleString()} 鋅幣（賣出後實拿 ${Math.floor(price * (1 - MARKET_FEE)).toLocaleString()}）？\n掛單後道具交給交易所保管，7 天沒賣出可以領回。`)) return;
  marketAct('/market/sell', { item: s.item, instanceId: s.instanceId, qty, price }, '已掛單。').then(r => { if (r) { market.sell = null; marketTab('mine'); } });
}

/* 掛單選道具（使用者 2026-12-24）：分類＋搜尋＋圖示格子，不能上架的不列 */
function marketSellRows() {
  return (state.inventory || []).map((r, i) => ({ r, i, inst: r.instanceId && state.instances ? state.instances[r.instanceId] : null }))
    .filter(x => ITEMS[x.r.item] && !marketLocked(x.r.item, x.inst));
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
  return rows.map(({ r, i, inst }) => `<button type="button" class="att-cell market-cell" onclick="marketSellPick(${i})">
      <img src="${itemImgSrc(r.item)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="att-name">${shopEsc(marketItemLabel(r.item, inst, 1))}</div>
      <div class="att-day">×${r.qty.toLocaleString()}</div></button>`).join('');
}
function marketSellGridUpdate() {
  const el = document.getElementById('market-sell-grid');
  if (el) el.innerHTML = marketSellGridHtml();
}

function renderMarket() {
  const el = document.getElementById('market-modal-body');
  if (!el) return;
  const esc = typeof shopEsc === 'function' ? shopEsc : (x => String(x));
  const tabBtn = (k, t) => `<button class="btn-small ${market.tab === k ? '' : 'ghost'}" onclick="marketTab('${k}')">${t}</button>`;
  let html = `<div class="cloud-btns market-tabs">${tabBtn('browse', '🔎 瀏覽')}${tabBtn('mine', '📋 我的掛單')}${tabBtn('sell', '💰 掛單')}</div>`;
  if (cloudFlagged()) html += `<div class="cloud-msg">⚠ 帳號沒有通過雲端存檔檢查，不能買賣。</div>`;
  if (market.tab === 'browse') {
    html += `<div class="cloud-form market-search"><input id="market-q" class="ab-select" placeholder="道具名稱" value="${esc(market.query)}"
        onkeydown="if(event.key==='Enter'){market.query=this.value;marketBrowse()}">
      <button class="btn-small" onclick="market.query=document.getElementById('market-q').value;marketBrowse()">搜尋</button></div>`;
    html += market.listings.length ? `<div class="market-list">${market.listings.map(l => `<div class="market-row">
        <span class="market-name">${marketInfoBtn(l.item, l.detail)}${esc(marketItemLabel(l.item, l.detail, l.qty))}</span>
        <span class="market-seller">${esc(l.sellerName)}</span>
        <span class="market-price">${l.price.toLocaleString()} z</span>
        <button class="btn-small" ${market.busy ? 'disabled' : ''} onclick="marketBuy(${l.id})">購買</button></div>`).join('')}</div>`
      : `<div class="empty-hint">${market.busy ? '讀取中…' : '目前沒有掛單。'}</div>`;
  } else if (market.tab === 'mine') {
    html += `<div class="market-mail">信箱：${market.mail.gold.toLocaleString()} 鋅幣（${market.mail.count} 筆）
      <button class="btn-small" ${market.busy ? 'disabled' : ''} onclick="marketCollect()">領取（含過期退回）</button></div>`;
    const st = { open: '掛單中', sold: '已賣出', cancelled: '已下架', returned: '已退回' };
    const now = typeof gameNow === 'function' ? gameNow() : Date.now();
    html += market.mine.length ? `<div class="market-list">${market.mine.map(l => {
      const expired = l.status === 'open' && l.expiresAt <= now;
      return `<div class="market-row">
        <span class="market-name">${marketInfoBtn(l.item, l.detail)}${esc(marketItemLabel(l.item, l.detail, l.qty))}</span>
        <span class="market-seller">${expired ? '過期（領取時退回）' : st[l.status] || l.status}</span>
        <span class="market-price">${l.price.toLocaleString()} z</span>
        ${l.status === 'open' && !expired ? `<button class="btn-small ghost" ${market.busy ? 'disabled' : ''} onclick="marketCancel(${l.id})">下架</button>` : '<span></span>'}</div>`;
    }).join('')}</div>` : `<div class="empty-hint">${market.busy ? '讀取中…' : '還沒有掛單。'}</div>`;
  } else {
    const s = market.sell;
    if (s) {
      const inst = s.instanceId && state.instances ? state.instances[s.instanceId] : null;
      html += `<div class="cloud-form">
        <div>${marketInfoBtn(s.item, inst)}${esc(marketItemLabel(s.item, inst, 1))}</div>
        <label>數量（最多 ${s.max.toLocaleString()}）<input id="market-sell-qty" class="ab-select" type="number" min="1" max="${s.max}" value="${s.qty}" ${s.instanceId ? 'disabled' : ''}></label>
        <label>整筆價格（鋅幣，成交收 5%）<input id="market-sell-price" class="ab-select" type="number" min="1" value="${s.price}"></label>
        <div class="cloud-btns"><button class="btn btn-primary" ${market.busy ? 'disabled' : ''} onclick="marketSellSubmit()">掛單</button>
          <button class="btn-small ghost" onclick="market.sell=null;renderMarket()">換一件</button></div></div>`;
    } else if (!state) {
      html += `<div class="empty-hint">進入角色後才能掛單。</div>`;
    } else {
      html += marketSellCatsHtml()
        + `<input id="market-sell-q" class="ab-select market-sell-q" placeholder="搜尋背包裡的道具" value="${esc(market.sellQ)}" oninput="market.sellQ=this.value;marketSellGridUpdate()">`
        + `<div id="market-sell-grid" class="market-sell-grid">${marketSellGridHtml()}</div>`
        + `<div class="empty-hint">穿在身上的要先卸下。${MARKET_LOCK_TEXT}，所以不會列在這裡（包含轉蛋碎片和只有轉蛋、卡冊才開得到的東西）。</div>`;
    }
  }
  if (market.msg) html += `<div class="cloud-msg">${esc(market.msg)}</div>`;
  el.innerHTML = html;
}
