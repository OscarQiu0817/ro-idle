/* 商城帳本（docs/SHOP_LEDGER_PLAN.md；伺服器 world-chat src/shop.ts）：商城點數、購買、轉蛋改由伺服器算。
   只有這個檔案，其他程式不知道它存在：開關關著就什麼都不包，跟沒有這個檔案一樣。要整個拿掉＝刪這個檔案和 index.html 那一行。
   開關打開也只影響登入雲端的人；沒登入的離線玩家照舊。

   兩種送法：
     即時（買、開、回收服飾、隨機附魔）：等伺服器回覆才動背包。沒收到回覆就用流水號補（shopSync）。
     排隊（領點數、碎片入帳、用掉加倍道具、換掉附魔、公會招募）：遊戲裡先做，排進 wallet().shopQ 再送，斷線、關掉遊戲都不會丟。
   錢包多三個欄位：shopSeq 收到第幾號、shopQ 還沒送的、shopShard 撿到還沒入帳的碎片。wallet().cash 變成伺服器點數的影本。 */
const SHOP_LEDGER_ON = true;
// 本機測試不用改上面：網址加 ?ledger=1
const SHOP_LEDGER = SHOP_LEDGER_ON || (CLOUD_HAS_DOM && CLOUD_LOCAL && /[?&]ledger=1(&|$)/.test(location.search));

const SHOP_ERRORS = {
  SHOP_CLOSED: '商城暫時關閉，請稍後再試。', NOT_ENOUGH_POINTS: `${CASH_POINT_NAME}不足。`, NOT_ENOUGH_ITEMS: '伺服器紀錄裡沒有這麼多，不能使用。',
  TOO_FAST: '打得太快，稍後會自動再確認一次。', DAILY_LIMIT: '今天的數量已經到上限，明天再來。', ALREADY_CLAIMED: '已經領過了。', OPS_LIMIT: '今天的商城操作次數已經用完，明天再來。數量多時請用「全部開啟」，一次只算一次。', RATE_LIMITED: '操作太快，請稍等一下。', BUSY: '伺服器忙碌中，請再試一次。',
};
const SHOP_RETRY = ['OPS_LIMIT', 'RATE_LIMITED', 'TOO_FAST', 'BUSY', 'SERVER_ERROR', 'SHOP_CLOSED', 'MAINTENANCE', 'OTHER_DEVICE', 'INVALID_TOKEN', 'ACCOUNT_BANNED'];   // 排隊的留著下次再送
const SHOP_FLUSH_MS = 60000;
const SHOP_BLESS = 'blacksmith_blessing';
const SHOP_SHARD_CAP = 300;   // 還沒入帳的碎片最多累積幾片，跟伺服器 SHARD_DAILY_CAP 一樣（超過的本來就不會入帳）
const shopL = { chain: Promise.resolve(), who: null, busy: false, needSync: false, quiet: false, nextFlush: 0, attTry: 0, trade: null, trading: false };   // trade：開放商城交易時還不能交易的道具（伺服器給），沒開放是 null

function shopActive() {
  return SHOP_LEDGER && !!state && !!cloudConf() && !(typeof tabSessionBlocked === 'function' && tabSessionBlocked());
}
function shopReady() { return shopActive() && cloudInGame() && cloud.status !== 'other_device' && !cloud.banned && !cloud.maint && !cloud.paused; }
const shopQueue = () => { const w = wallet(); if (!Array.isArray(w.shopQ)) w.shopQ = []; return w.shopQ; };
const shopOpId = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
const shopDay = text => Date.parse(text + 'T00:00:00Z') / 86400000;
// 伺服器管的箱子：商城有賣、怪物和商店都沒有的（跟 scripts/gen_cloud_rules.js 的卡池同一份，tools/test_shop_ledger.js 會比對）
const shopBox = id => !!(ITEMS[id] && ITEMS[id].boxOpen && cashShopPrice(id) && !gearHasOtherSource(id));

function shopSetPoints(points) {
  const spent = shopQueue().reduce((n, o) => n + (o.body.kind === 'recruit' ? o.body.qty * GUILD_RECRUIT_COST : 0), 0);
  wallet().cash = Math.max(0, points - spent);
  walletTouch();
}
function shopRefresh() {
  if (typeof renderAll === 'function') renderAll();
  const m = CLOUD_HAS_DOM && document.getElementById('cash-shop-modal');
  if (m && !m.classList.contains('hidden')) renderCashShopModal();
}
function shopNotice(title, text) {
  logMsg(text);
  if (typeof showNoticeModal === 'function') showNoticeModal(title, [text]);
}

/* ---------------- 收伺服器的結果 ---------------- */
// 一筆一筆照流水號套用；mine＝排隊送出去的那筆（遊戲裡已經先做了，不用再拿走）
function shopApplyEntry(e, mine) {
  const w = wallet();
  shopL.quiet = true;   // 這裡加的碎片不是撿到的
  try {
    // 自己送的已經先扣了；用掉的那種，存檔倒回去過的話當時記的可能比較少，補扣差額
    Object.entries(e.take || {}).forEach(([id, n]) => { const had = mine ? (e.kind === 'use:used' ? (mine.body.items || {})[id] || 0 : n) : 0; if (n > had) shopRemove(id, n - had); });
    const dojo = e.kind === 'claim:dojofloor', mvp = e.kind === 'claim:mvpitem';
    Object.entries(e.give || {}).forEach(([id, n]) => {
      if (!ITEMS[id]) return;
      if (dojo) addItem(id, n, 'dojo'); else if (mvp) addItem(id, n, 'mvp'); else addItem(id, n, 'cash');
    });
    if (dojo) dojoGranted(e.info, e.give);
    if (mvp) walletAdd('mvp', -Math.min(e.info.mvp, mvpPoints()));
    if (e.bank) {
      Object.entries(e.bank).forEach(([id, n]) => {
        if (!mine) addItem(id, n, 'cash');   // 舊存檔：那時還沒撿到
        else if (mine.body.qty > n) shopDropShards(mine.body.qty - n);
      });
    }
    if (e.zeny) { state.gold += e.zeny; zenyIn('shop', e.zeny); }
    if (e.kind === 'use:roll') shopApplyRoll(e.info);
    if (e.kind === 'claim:attendance') {
      w.att = { day: e.info.day, n: e.info.n };
      const got = [`${e.points} ${CASH_POINT_NAME}`, `${e.zeny.toLocaleString()} 鋅幣`].concat(Object.entries(e.give).map(([id, n]) => `${(ITEMS[id] || {}).name || id} ×${n}`));
      logMsg(`📅 每日簽到（第 ${e.info.idx + 1} 天）：獲得 ${got.join('、')}！`, 'loot');
    }
  } finally { shopL.quiet = false; }
  w.shopSeq = e.seq;
  walletTouch();
}
// 隨機附魔的結果（代幣照 take 扣）：裝到當時那件裝備那一孔
const shopHole = (slot, idx) => [state.name, getOrCreateEquipInstance(slot), idx].join('|');
function shopApplyRoll(info) {
  const [idx, id, ...who] = info.at.split('|').reverse(), inst = state.instances[id];
  if (!CARDS[info.enchant]) return;
  const [old] = Object.keys(info.out || {});
  // 裝備不在了、或那一孔已經換過：給附魔石，換掉的那顆照扣
  if (who.reverse().join('|') !== state.name || !inst || !(idx < (inst.enchSlots || 0)) || ((inst.enchants || [])[+idx] || undefined) !== old) {
    if (old) shopRemove(old, 1);
    addItem(info.enchant, 1, 'back');
    logMsg(`⚠️ 上次的隨機附魔找不到原本那一孔，改成把${CARDS[info.enchant].name}放進背包。`);
    return;
  }
  const slot = Object.keys(state.equip).find(k => state.equip[k] === id);
  if (slot) enchantSet(slot, +idx, info.enchant);
  else { inst.enchants = inst.enchants || []; inst.enchants[+idx] = info.enchant; }
}
/* 補發時要扣的東西：遊戲倒回舊存檔的話，可能在倉庫、別的角色、裝備上，都要找得到。先扣沒在用的，最後才動身上的 */
function shopRemove(id, n) {
  const others = [], wh = loadWarehouse();
  for (let i = 0; i < MAX_SLOTS; i++) {
    if (i === Number(currentSlot)) continue;
    try { const raw = localStorage.getItem(getSlotKey(i)), s = JSON.parse(raw || 'null'); if (s) others.push([i, s, raw]); } catch (e) { /* 壞掉的格子略過 */ }
  }
  const bags = [state.inventory, wh.items].concat(others.map(o => o[1].inventory || []));
  bags.forEach(bag => bag.filter(r => r.item === id && !r.instanceId && r.qty > 0).forEach(r => {
    const k = Math.min(n, r.qty);
    n -= k; r.qty -= k;
    if (!r.qty) bag.splice(bag.indexOf(r), 1);
  }));
  // 個體：孔裡的拿掉；裝備本身的話，上面其他的卡和附魔退回背包
  const piece = (x, bag, drop) => {
    [x.cards, x.enchants].forEach(h => (h || []).forEach((c, i) => { if (n > 0 && c === id) { h[i] = null; n--; } }));
    if (n > 0 && x.item === id) {
      n--; drop();
      (x.cards || []).concat(x.enchants || []).filter(Boolean).forEach(c => { const r = bag.find(y => y.item === c && !y.instanceId); if (r) r.qty++; else bag.push({ item: c, qty: 1 }); });
    }
  };
  wh.items.filter(r => r.instanceId).forEach(r => piece(r, wh.items, () => wh.items.splice(wh.items.indexOf(r), 1)));
  [state].concat(others.map(o => o[1])).forEach(st => {
    if (n <= 0) return;
    const inst = st.instances || {}, bag = st.inventory || (st.inventory = []), off = ref => { Object.keys(st.equip || {}).forEach(k => { if (st.equip[k] === ref) st.equip[k] = null; }); };
    Object.keys(inst).forEach(k => piece(inst[k], bag, () => { delete inst[k]; const i = bag.findIndex(r => r.instanceId === k); if (i >= 0) bag.splice(i, 1); off(k); }));
    Object.keys(st.equip || {}).forEach(k => { if (n > 0 && st.equip[k] === id) { st.equip[k] = null; n--; } });
    if (n > 0 && Object.values(st.costume || {}).includes(id)) { Object.keys(st.costume).forEach(k => { if (st.costume[k] === id) st.costume[k] = null; }); n--; }
  });
  saveWarehouse(wh);
  others.forEach(([i, s, raw]) => { if (JSON.stringify(s) !== raw) writeSaveSlot(i, s); });
  recomputeDerived(false);
}
function shopDropShards(n) {
  shopRemove(GACHA_SHARD, n);   // 可能已經放進倉庫、或在別的角色身上
  logMsg(`⚠️ 今天的${ITEMS[GACHA_SHARD].name}已經到上限，${n} 片沒有入帳。`);
}
async function shopPost(path, body) {
  const c = cloudConf();
  const r = await cloudPost('/shop/' + path, { token: c.token, ...body });
  if (r.status !== 200 && ['OTHER_DEVICE', 'INVALID_TOKEN', 'ACCOUNT_BANNED'].includes(r.data.error)) cloudHandleError(r.data.error, r.data);
  return r;
}
/* 把漏掉的補齊：從存檔記的號碼往後要。要在 shopRun 裡面呼叫 */
async function shopSync() {
  for (let page = 0; page < 50; page++) {
    const who = state, from = wallet().shopSeq || 0;
    const r = await shopPost('sync', { seq: from });
    if (state !== who || !shopReady()) return false;
    if (r.status !== 200) {
      if (r.data.error !== 'INVALID_INPUT' || !from) return false;
      const s = await shopPost('state', {});   // 存檔記的號碼比伺服器還大（帳本還原過）：以伺服器為準
      if (s.status !== 200 || state !== who) return false;
      wallet().shopSeq = s.data.seq; shopSetPoints(s.data.points); saveGame();
      return true;
    }
    shopL.trade = r.data.trade ? new Set(r.data.trade) : null;
    const got = r.data.entries;
    got.forEach(e => shopSettle(e));
    if (!got.length) wallet().shopSeq = r.data.seq;
    if (!r.data.more) shopSetPoints(r.data.points);
    walletTouch();
    saveGame();
    if (!r.data.more) { if (got.length) shopRefresh(); return true; }
  }
  return false;
}
/* 商城物品開放交易了沒，再問一次（一分鐘最多一次）。回傳有沒有開放 */
let _tradeAskedAt = 0;
async function shopAskTrade() {
  if (!shopL.trade && shopReady() && Date.now() - _tradeAskedAt > 60000) {
    _tradeAskedAt = Date.now();
    await shopRun(() => shopSync().catch(() => false));
  }
  return !!shopL.trade;
}
// 套用一筆，順便把排隊裡的同一筆劃掉
function shopSettle(e) {
  const q = shopQueue(), i = q.findIndex(o => o.id === e.op), mine = i >= 0 ? q[i] : null;
  if (mine) q.splice(i, 1);
  shopApplyEntry(e, mine);
}
// 所有請求排成一列，一次一個：流水號才不會跳號
function shopRun(fn) {
  const p = shopL.chain.then(fn, fn);
  shopL.chain = p.catch(() => {});
  return p;
}
/* 送一次操作。成功回傳那一筆、失敗回傳 { err: 代碼 }；沒收到回覆 err＝OFFLINE（之後會自動補） */
async function shopSend(id, path, body) {
  const who = state;
  let r;
  try { r = await shopPost(path, { opId: id, ...body }); }
  catch (e) { shopL.needSync = true; return { err: 'OFFLINE' }; }
  if (r.status !== 200) return { err: r.data.error || 'SERVER_ERROR' };
  if (state !== who || !shopReady()) { shopL.needSync = true; return { err: 'OFFLINE' }; }   // 等回覆時換了角色：下次進遊戲再補
  const e = r.data.entry, at = wallet().shopSeq || 0;
  if (e.seq === at + 1) { shopSettle(e); shopSetPoints(r.data.points); saveGame(); }
  else if (e.seq > at) await shopSync();
  else { const q = shopQueue(), i = q.findIndex(o => o.id === id); if (i >= 0) q.splice(i, 1); walletTouch(); }
  return e;
}

/* ---------------- 排隊 ---------------- */
function shopEnqueue(path, body, key) {
  const q = shopQueue();
  // 同一個 key 還沒送的換成新的（掛機點數只要最後的累計）；正在送的那筆不動
  const old = key && q.find(o => o.key === key && o !== shopL.sending);
  if (old) { old.body = body; old.id = shopOpId(); }   // 換編號：舊的可能已經送到、只是沒收到回覆
  else q.push({ id: shopOpId(), path, body, ...(key ? { key } : {}) });
  walletTouch();
  shopL.nextFlush = Math.min(shopL.nextFlush, Date.now() + 1500);
}
// 用掉的、被換掉的：告訴伺服器帳本要少。還沒送過的併成一筆；送過的不能改，不然會扣兩次
function shopUsed(items) {
  const o = shopQueue().find(x => x.body.kind === 'used' && !x.tried);
  if (!o) { shopEnqueue('use', { kind: 'used', items: { ...items } }); return; }
  Object.entries(items).forEach(([id, n]) => { o.body.items[id] = (o.body.items[id] || 0) + n; });
  walletTouch();
}
const shopCandy = id => !!(EXP_DROP_CANDY[id] && cashShopPrice(id));
async function shopFlush() {
  if (!shopReady()) return;
  const w = wallet();
  if (w.shopShard > 0) { shopEnqueue('claim', { what: 'shard', qty: Math.min(999, w.shopShard) }); w.shopShard = Math.max(0, w.shopShard - 999); walletTouch(); }
  if (!shopQueue().length) return;
  shopQueue().forEach(o => { o.tried = 1; });
  walletTouch();
  saveGame();   // 編號先存好再送：送出後馬上關掉遊戲也認得回來
  let changed = false;
  for (const o of shopQueue().slice()) {
    if (!shopReady()) return;
    shopL.sending = o;
    let r;
    try { r = await shopSend(o.id, o.path, o.body); } finally { shopL.sending = null; }
    if (r.err === 'OFFLINE' || SHOP_RETRY.includes(r.err)) break;
    changed = true;
    if (!r.err) continue;
    const q = shopQueue(), i = q.findIndex(x => x.id === o.id);   // 不會成功的就不再送
    if (i >= 0) q.splice(i, 1);
    if (o.body.what === 'shard' && r.err === 'DAILY_LIMIT') shopDropShards(o.body.qty);
    if (o.body.what === 'attendance' || o.body.kind) {
      const s = await shopPost('state', {}).catch(() => null);
      if (s && s.status === 200 && shopReady()) { wallet().att = s.data.att; shopSetPoints(s.data.points); }
    }
    walletTouch();
    saveGame();
  }
  if (changed) shopRefresh();
}
function shopTick() {
  if (!shopReady()) { shopL.who = null; return; }
  const now = Date.now();
  if (shopL.who !== state) { shopL.who = state; shopL.needSync = true; shopL.nextFlush = now; }
  if (now < shopL.nextFlush) return;
  shopL.nextFlush = now + SHOP_FLUSH_MS;
  shopRun(async () => {
    if (!shopReady()) return;
    try {
      if (shopL.needSync && await shopSync()) shopL.needSync = false;
      if (!shopL.needSync) await shopFlush();
    } catch (e) { shopL.needSync = true; }
  });
}

/* ---------------- 即時操作 ---------------- */
function shopAsk(title, path, body, done) {
  if (!shopReady()) { shopNotice(title, '⚠️ 要連上雲端才能使用。'); return; }
  if (shopL.busy) { if (typeof showToast === 'function') showToast('⏳ 上一個還在處理……'); return; }
  shopL.busy = true;
  shopRun(async () => {
    let r;
    try {
      if (shopL.needSync && await shopSync()) shopL.needSync = false;
      if (shopL.needSync) r = { err: 'OFFLINE_BEFORE' };
      else {
        if (wallet().shopShard > 0 || shopQueue().length) await shopFlush();   // 剛撿到的碎片、剛領的點數先入帳
        r = await shopSend(shopOpId(), path, body);
      }
    } catch (e) { shopL.needSync = true; r = { err: 'OFFLINE_BEFORE' }; }
    shopL.busy = false;
    if (r.err === 'OFFLINE') { shopL.nextFlush = Date.now() + 5000; shopNotice(title, '⚠️ 沒收到伺服器回覆。如果有成功，連上後會自動補進背包，不用重買。'); }
    else if (r.err) shopNotice(title, '⚠️ ' + (r.err === 'OFFLINE_BEFORE' ? '連不上伺服器，請稍後再試。' : SHOP_ERRORS[r.err] || '沒有成功，請稍後再試。'));
    else { shopRefresh(); done(r); }   // 先重畫再處理：重畫會關掉 NPC 面板，done 會再打開
  });
}
function shopOpenBox(itemId, qty, onDone) {
  const def = ITEMS[itemId];
  shopAsk('📦 ' + def.name, 'open', { item: itemId, qty }, e => {
    questCount('box', qty);
    const list = Object.entries(e.give).map(([id, n]) => ({ id, qty: n, rare: isRareGain(id) }));
    logMsg(qty === 1 ? `📦 打開 ${def.name}，獲得了 ${ITEMS[list[0].id].name}！` : `📦 一次開啟 ${qty} 個${def.name}，開出 ${list.length} 種道具。`, 'loot');
    list.filter(x => x.rare).slice(0, 10).forEach(x => logMsg(`🎊🎊 大獎！${ITEMS[x.id].name}`, 'loot'));
    if (typeof showItemGain === 'function') showItemGain(list, def.name + (qty > 1 ? ` ×${qty}` : ''));
    if (typeof onDone === 'function') onDone();
  });
}

/* ---------------- 掛上去：只有開關打開才會包 ---------------- */
if (SHOP_LEDGER) (function () {
  const G = typeof globalThis !== 'undefined' ? globalThis : window;
  // fn(原本的函式, 參數)；沒登入雲端的照原本
  const wrap = (name, fn) => {
    const f = G[name];
    if (typeof f !== 'function') { console.error('商城帳本：找不到 ' + name); return; }
    G[name] = function (...a) { return shopActive() ? fn(() => f.apply(this, a), ...a) : f.apply(this, a); };
  };
  const claim = (body, key) => shopEnqueue('claim', body, key);

  wrap('addCashPoints', () => {});   // 點數只由伺服器給，來源在下面各自去領
  wrap('addItem', (go, id, n) => {
    if (id !== GACHA_SHARD || shopL.quiet || !(n > 0)) return go();
    const w = wallet(), had = w.shopShard || 0, sent = shopQueue().reduce((s, o) => s + (o.body.what === 'shard' ? o.body.qty : 0), 0);
    const keep = Math.max(0, Math.min(n, SHOP_SHARD_CAP - had - sent)), r = go();
    w.shopShard = had + keep; walletTouch();
    if (n > keep) { removeItem(GACHA_SHARD, n - keep); logMsg(`⚠️ 還沒入帳的${ITEMS[GACHA_SHARD].name}最多累積 ${SHOP_SHARD_CAP} 片，${n - keep} 片沒有收下。`); }
    return r;
  });
  wrap('withdrawFromWarehouse', go => { const q = shopL.quiet; shopL.quiet = true; try { return go(); } finally { shopL.quiet = q; } });

  wrap('addKillPoints', (go, n, day) => {
    const d = day || gmtToday(), before = killPointsOf((wallet().killDays || {})[d]), r = go(), total = killPointsOf((wallet().killDays || {})[d]);
    if (total > before) claim({ what: 'kill', day: shopDay(d), total }, 'kill:' + d);
    return r;
  });
  wrap('tickAttendance', () => {
    const day = Math.floor((gameNow() + 8 * 3600000) / 86400000);
    if (sharedAttendance().day >= day || Date.now() < shopL.attTry || shopQueue().some(o => o.key === 'att')) return;
    shopL.attTry = Date.now() + 600000;   // 玩家時鐘比伺服器快：別一直問
    claim({ what: 'attendance' }, 'att');
  });
  wrap('claimPeriodQuest', (go, type, id) => {
    const r = go();
    if (r) { claim({ what: type === 'd' ? 'daily' : 'weekly', id, day: shopDay(gmtToday()) }); saveGame(); }
    return r;
  });
  wrap('payQuestStep', (go, step) => {
    const before = mqPaidCounts()[step] || 0, r = go();
    if ((mqPaidCounts()[step] || 0) > before) claim({ what: 'mainquest', step });
    return r;
  });
  wrap('gmtFinish', go => { const had = state.gmtFirstClear, r = go(); if (!had && state.gmtFirstClear) { claim({ what: 'gmt' }); saveGame(); } return r; });
  wrap('gvgSettle', go => {
    const L = gvgLocal(), day = Math.floor((L.nextSettleAt + 8 * 3600000) / 86400000);
    GVG_CASTLES.forEach(d => { if (L.castles[d.id].owner.kind === 'player') claim({ what: 'castle', id: d.id, day }); });
    return go();
  });
  wrap('dojoBuy', go => { const before = dojoPointsToday(), r = go(), n = dojoPointsToday() - before; if (r && n > 0) { claim({ what: 'dojo', points: n }); saveGame(); } return r; });

  // 道館：進場先問伺服器今天還能不能打，每關的獎品由伺服器抽
  wrap('dojoEnter', (go, tier) => {
    if (dojoBlockReason(tier)) return go();   // 提示用原本的
    shopAsk('🥋 道館', 'claim', { what: 'dojostart', tier }, e => { dojoSetRuns(e.info.runs); if (!dojoBlockReason(tier)) go(); if (typeof renderMapTab === 'function') renderMapTab(); });
    return false;
  });
  wrap('dojoGrant', (go, tier, floor) => { claim({ what: 'dojofloor', tier, floor }); });
  // 鐵匠的祝福伺服器有記數量：換的先問，精煉用掉的回報
  wrap('buyMvpItem', (go, id, qty) => {
    const p = mvpShopPrice(id), n = p ? Math.min(qty || 1, 999, Math.floor(mvpPoints() / p)) : 0;
    if (id !== SHOP_BLESS || n <= 0) return go();
    shopAsk('🏅 ' + MVP_POINT_NAME, 'claim', { what: 'mvpitem', item: id, qty: n }, () => shopNotice('🏅 ' + MVP_POINT_NAME, `🏅 用 ${p * n} ${MVP_POINT_NAME}買了 ${ITEMS[id].name} ×${n}。`));
    return false;
  });
  wrap('refineItem', go => {
    const before = getItemQty(SHOP_BLESS), r = go(), n = before - getItemQty(SHOP_BLESS);
    if (n > 0) { shopUsed({ [SHOP_BLESS]: n }); saveGame(); }
    return r;
  });

  wrap('buyCashItem', (go, id, qty) => {
    const p = cashShopPrice(id), def = ITEMS[id];
    if (!p || !def) return false;
    const n = Math.min(qty || 1, 999, Math.floor(cashPoints() / p));
    if (n <= 0) { logMsg(`⚠️ ${CASH_POINT_NAME}不足，${def.name} 要 ${p} 點。`); return false; }
    shopAsk('💎 商城', 'buy', { item: id, qty: n }, () => { questCount('cashbuy', 1); shopNotice('💎 商城', `💎 用 ${p * n} ${CASH_POINT_NAME}買了 ${def.name} ×${n}。`); });
    return false;
  });
  wrap('buyShardItem', (go, id, qty) => {
    const def = ITEMS[id];
    if (!def || !shardShopIds().includes(id)) return false;
    const cost = shardCost(id), n = Math.min(qty || 1, 999, Math.floor(getItemQty(GACHA_SHARD) / cost));
    if (n <= 0) { logMsg(`⚠️ ${ITEMS[GACHA_SHARD].name}不足，要 ${cost} 片。`); return false; }
    shopAsk('🧩 碎片兌換', 'buy', { item: id, qty: n, pay: 'shard' }, () => shopNotice('🧩 碎片兌換', `🧩 用 ${cost * n} 片${ITEMS[GACHA_SHARD].name}換到 ${def.name} ×${n}。`));
    return false;
  });
  wrap('useItem', (go, id) => {
    if (!shopCandy(id)) return go();
    const before = getItemQty(id), r = go(), n = before - getItemQty(id);
    if (n > 0) { shopUsed({ [id]: n }); saveGame(); }   // 馬上存：剛用完就關掉遊戲也要回報
    return r;
  });
  wrap('offlineCandyOpen', (go, wallMs, win, plan) => {   // 離線自動用掉的
    const used = Object.entries((plan && plan.used) || {}).filter(([id, n]) => shopCandy(id) && n > 0);
    if (used.length) shopUsed(Object.fromEntries(used));
    return go();
  });
  wrap('useItem', (go, id) => { if (!shopBox(id)) return go(); if (getItemQty(id) > 0) shopOpenBox(id, 1); return false; });
  wrap('openAllBoxesAsync', (go, id, onDone) => {
    if (!shopBox(id)) return go();
    const n = Math.min(getItemQty(id), BOX_OPEN_ALL_MAX);
    if (n > 0) shopOpenBox(id, n, onDone);
    return n > 0;
  });
  wrap('openAllBoxes', (go, id) => (shopBox(id) ? 0 : go()));
  wrap('recycleCostumes', (go, picks) => {
    const have = Object.fromEntries(costumeRecyclable().map(r => [r.id, r])), use = {}, per = {};
    for (const [id, v] of Object.entries(picks || {})) {
      const n = Math.floor(v) || 0;
      if (n <= 0) continue;
      if (!have[id] || have[id].qty < n) return go();   // 錯誤訊息用原本的
      use[id] = n; per[have[id].gacha] = (per[have[id].gacha] || 0) + n;
    }
    if (!Object.keys(use).length || Object.values(per).some(n => n % COSTUME_RECYCLE_N)) return go();
    shopAsk('♻️ 服飾回收', 'use', { kind: 'recycle', picks: use }, e => {
      costumeRecycleSel = {};
      shopNotice('♻️ 服飾回收', `♻️ 換到 ${Object.entries(e.give).map(([id, n]) => `${ITEMS[id].name} ×${n}`).join('、')}。`);
      if (state) openTownNpc('costume_recycle');
    });
    return '⏳ 處理中……';
  });
  // 裝石頭：石頭從背包到裝備上，總數不變；只有被換掉的那顆要扣
  // 隨機附魔還沒有結果、或漏收的還沒補齊時不能裝：那一孔現在是什麼還不確定
  wrap('enchantInstall', (go, slot, idx) => {
    if (shopL.busy || shopL.needSync || shopL.who !== state) { if (typeof showToast === 'function') showToast('⏳ 正在跟伺服器核對，請稍等一下。'); return false; }
    const old = enchantInfo(slot).enchants[idx], r = go();
    if (r && old) { shopUsed({ [old]: 1 }); saveGame(); }
    return r;
  });
  wrap('enchantRandom', (go, slot, idx) => {
    const { opened, enchants } = enchantInfo(slot);
    if (!(idx >= 0 && idx < opened) || getItemQty(DOJO_TOKEN) < ENCHANT_RANDOM_TOKENS) return go();   // 提示用原本的
    shopAsk('💠 隨機附魔', 'use', { kind: 'roll', at: shopHole(slot, idx), ...(enchants[idx] ? { old: enchants[idx] } : {}) }, e => {
      if (typeof showToast === 'function') showToast(`💠 ${(CARDS[e.info.enchant] || {}).name}（今天還能隨機 ${e.info.left} 次）`);
      if (state) openTownNpc('enchanter');
    });
    return null;
  });
  wrap('guildRecruit', (go, times) => { const r = go(); if (!r.err) { shopEnqueue('use', { kind: 'recruit', qty: Math.max(1, times | 0) }); saveGame(); } return r; });

  // 商城交易：伺服器說開放才放行
  wrap('marketLocked', (go, item, detail) => {
    if (!shopL.trade) return go();
    const d = detail || {};
    return [item].concat(d.cards || [], d.enchants || []).some(x => shopL.trade.has(x));
  });
  wrap('marketItemLabel', (go, item, detail) => {   // 買之前要看得到附了什麼
    const list = ((detail && detail.enchants) || []).filter(id => CARDS[id]).map(id => CARDS[id].name);
    return go() + (list.length ? `（💠${list.join('、')}）` : '');
  });
  MARKET_ERRORS.SHOP_NOT_OWNED = '伺服器的商城紀錄裡沒有這麼多，不能交易。剛撿到的碎片要等入帳。';
  /* 交易會把背包整個換成雲端那份：跟買、開排同一列，不然中間收到的東西會被蓋掉。先把排隊的送完，帳本才是最新的 */
  wrap('marketAct', async go => {
    if (shopL.trading || market.busy) return null;
    shopL.trading = true;
    try {
      return await shopRun(async () => {
        try {
          if (shopReady() && shopL.needSync && await shopSync()) shopL.needSync = false;
          if (!shopL.needSync) await shopFlush();
        } catch (e) { shopL.needSync = true; }
        const r = await go();
        if (r) { shopL.needSync = true; shopL.nextFlush = 0; }   // 帳本多了一筆交易，號碼跟上
        return r;
      });
    } finally { shopL.trading = false; }
  });
  setInterval(shopTick, 1000);
})();

/* 雲端對帳收回東西後整份存檔換過（cloud_save.js cloudUpload 呼叫） */
function shopTakenBack(data) {
  const names = Object.entries(data.taken || {}).map(([id, n]) => `${(ITEMS[id] || {}).name || id} ×${n}`);
  try { sessionStorage.setItem('ro_shop_taken', names.slice(0, 20).join('、') + (names.length > 20 ? '……' : '')); } catch (e) { /* 只是提示 */ }
  cloudApplyAndRefresh(data.save);
}
if (CLOUD_HAS_DOM) window.addEventListener('load', () => {
  const t = sessionStorage.getItem('ro_shop_taken');
  if (!t) return;
  sessionStorage.removeItem('ro_shop_taken');
  uiAlert(`伺服器紀錄裡沒有這些商城道具，已經收回：${t}`);
});
