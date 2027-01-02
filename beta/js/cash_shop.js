/* 商城點數＋點數商城（T10／T19，使用者 2026-11-07）
   來源：主線每步、每日簽到。用途：上方「商城」按鈕買加倍道具、卡冊、轉蛋、鐵匠的祝福。
   點數全帳號共用（使用者 2026-12-21，存在 WALLET_KEY，跟倉庫、圖鑑一樣不放進角色存檔）；取得照舊各角色自己拿。
   只上架效果有實作的道具（經驗書／掉寶糖讀 EXP_DROP_CANDY、卡冊與箱子讀 boxOpen、祝福在精煉用）。 */

const CASH_POINT_NAME = '商城點數';

const CASH_SHOP = [
  { cat: '經驗加倍', items: [['battle_manual', 10], ['job_manual50', 10], ['battle_manual100', 30], ['battle_manual_x3', 50]] },
  { cat: '掉寶加倍', items: [['bubble_gum', 10], ['comp_battle_bubble', 18]] },
  // 封印王卡卡冊：必出一張封印 MVP 卡（41 張，engine SEALED_CARD_RATES）
  { cat: '卡冊', items: [['sealed_card_album', 100], ['old_card_album', 30], ['old_c_album_weapon', 40], ['old_c_album_armor', 40], ['old_c_album_shield', 40],
    ['old_c_album_helm', 40], ['old_c_album_garment', 40], ['old_c_album_shoes', 40], ['old_c_album_acc', 40], ['magic_card_album', 120]] },
  // 禮物箱、古老的藍色箱子、古老的紫色箱子 2026-12-06 拿掉（使用者：打怪就會掉）
  { cat: '轉蛋', items: [] },
  // 鐵匠的祝福 2026-11-14 移到 MVP 點數商店（50 點）
];

/* 每日簽到（使用者 2026-11-07：取代原本匯入的官方簽到表，那份多是本作沒效果的道具）
   每天都給點數＋鋅幣＋一樣實用道具，20 天一輪。點數（使用者 2026-12-21）：平常 20，第 5／10／15／20 天 40／60／80／100，一輪 600。
   全帳號一份（進度存在錢包 att，見下方），道具和鋅幣發給當天第一個上線的角色。
   道具（使用者 2026-12-20）：逢 5 鐵匠的祝福（2026-12-21 改 2 個）、逢 4／9 掉寶與經驗加倍輪流、逢 3／8 轉蛋碎片 10 片。
   每天 items[0] 是簽到格子上顯示的圖。 */
const ATTENDANCE_REWARDS = [
  { points: 20, zeny: 3000, items: [['white_potion', 10]] },
  { points: 20, zeny: 3000, items: [['blue_potion', 5]] },
  { points: 20, zeny: 5000, items: [['gacha_shard', 10]] },
  { points: 20, zeny: 3000, items: [['bubble_gum', 1]] },
  { points: 40, zeny: 5000, items: [['blacksmith_blessing', 2]] },
  { points: 20, zeny: 3000, items: [['blue_potion', 5]] },
  { points: 20, zeny: 5000, items: [['oridecon', 1], ['elunium', 1]] },
  { points: 20, zeny: 3000, items: [['gacha_shard', 10]] },
  { points: 20, zeny: 3000, items: [['battle_manual', 1]] },
  { points: 60, zeny: 10000, items: [['blacksmith_blessing', 2]] },
  { points: 20, zeny: 3000, items: [['white_potion', 10]] },
  { points: 20, zeny: 3000, items: [['blue_potion', 5]] },
  { points: 20, zeny: 5000, items: [['gacha_shard', 10]] },
  { points: 20, zeny: 3000, items: [['bubble_gum', 1]] },
  { points: 80, zeny: 5000, items: [['blacksmith_blessing', 2]] },
  { points: 20, zeny: 3000, items: [['blue_potion', 5]] },
  { points: 20, zeny: 5000, items: [['oridecon', 1], ['elunium', 1]] },
  { points: 20, zeny: 3000, items: [['gacha_shard', 10]] },
  { points: 20, zeny: 3000, items: [['battle_manual', 1]] },
  { points: 100, zeny: 20000, items: [['blacksmith_blessing', 2]] },
];

/* ---------------- 全帳號點數錢包（使用者 2026-12-21） ----------------
   商城點數、MVP 點數全帳號一份：{ cash, mvp }。MVP 點數的每日上限也是全帳號合計（mvpDays，見 addMvpPoints）。
   跟圖鑑同一套：改了先記 dirty，隨 saveGame 一起寫（js/engine.js），角色進度跟點數才不會一邊存到一邊沒存到。
   舊存檔的 state.cashPoints／mvpPoints：錢包還不存在＝第一次，全部角色一起併進來；之後只併匯入的舊檔（walletMergeOldSlots）。 */
const WALLET_KEY = 'ro_idle_wallet';
let _wallet = null, _walletDirty = false;
function wallet() {
  if (!_wallet) {
    try { _wallet = JSON.parse(localStorage.getItem(WALLET_KEY) || 'null'); } catch (e) { _wallet = null; }
    if (!_wallet || typeof _wallet !== 'object') _wallet = {};
    if (!(_wallet.cash >= 0)) _wallet.cash = 0;
    if (!(_wallet.mvp >= 0)) _wallet.mvp = 0;
  }
  return _wallet;
}
function walletReload() { _wallet = null; _walletDirty = false; }
function walletSave() {
  if (!_wallet || !_walletDirty || (typeof tabSessionBlocked === 'function' && tabSessionBlocked())) return;
  localStorage.setItem(WALLET_KEY, JSON.stringify(_wallet));
  _walletDirty = false;
}
function walletTouch() { _walletDirty = true; }
function walletAdd(key, n) { const w = wallet(); w[key] = Math.max(0, (w[key] || 0) + n); _walletDirty = true; }
// 角色存檔裡的舊點數併進錢包；回傳有沒有動到
/* 同一個角色只併一次（以名字＋建立時間認）：不然把錢包出現前匯出的舊存檔一再匯入，點數會一直加 */
function walletAbsorb(raw) {
  if (!raw || !((raw.cashPoints || 0) > 0 || (raw.mvpPoints || 0) > 0)) return false;
  const w = wallet();
  if (!w.absorbed || typeof w.absorbed !== 'object') w.absorbed = {};
  const key = `${raw.name || ''}|${raw.createdAt || 0}`;
  if (!w.absorbed[key]) {
    walletAdd('cash', raw.cashPoints || 0); pointIn('old', raw.cashPoints || 0);
    walletAdd('mvp', raw.mvpPoints || 0); pointIn('mvp', raw.mvpPoints || 0);
    w.absorbed[key] = 1;
  }
  raw.cashPoints = 0; raw.mvpPoints = 0;
  _walletDirty = true;
  return true;
}
/* 讀檔時呼叫（loadGame）。先寫錢包，成功了才把各角色的舊欄位清掉：順序反過來，中途關掉會弄丟點數 */
function walletMergeOldSlots() {
  if (typeof tabSessionBlocked === 'function' && tabSessionBlocked()) return;
  walletReload();
  const first = !localStorage.getItem(WALLET_KEY);
  const changed = [];
  for (let i = 0; i < LEGACY_SLOTS; i++) {
    if (!first && String(i) !== String(currentSlot)) continue;
    try {
      const raw = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null');
      if (walletAbsorb(raw)) changed.push([i, raw]);
    } catch (e) { /* 壞掉的格子略過 */ }
  }
  _walletDirty = _walletDirty || first;
  walletMergeShared();
  try {
    walletSave();
    changed.forEach(([i, raw]) => localStorage.setItem(getSlotKey(i), saveJson(raw)));
  } catch (e) { if (typeof noteSaveFailure === 'function') noteSaveFailure(e); }
}

/* 簽到、每日／每週任務全帳號一份（使用者 2026-12-21）：錢包裡的 att、pq。
   第一次（錢包還沒有）從所有角色併：簽到取天數最多的那個；任務取今天／本週的計數最大值、已領的取聯集，免得換角色重領。 */
function walletMergeShared() {
  const w = wallet();
  mqPaidCounts();
  if (w.att && w.pq) return;
  const day = typeof gmtToday === 'function' ? gmtToday() : '', week = typeof questWeekKey === 'function' ? questWeekKey() : '';
  const att = { day: 0, n: 0 }, pq = { day, week, d: {}, w: {}, claimed: {} };
  for (let i = 0; i < LEGACY_SLOTS; i++) {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null'); } catch (e) { continue; }
    if (!raw) continue;
    const a = raw.attendance;
    if (a) { att.n = Math.max(att.n, a.n || 0); att.day = Math.max(att.day, a.day || 0); }   // 今天任何角色簽過就算簽過
    const q = raw.periodQuests;
    if (!q) continue;
    ['d', 'w'].forEach(t => {
      if (q[t === 'd' ? 'day' : 'week'] !== pq[t === 'd' ? 'day' : 'week']) return;
      Object.keys(q[t] || {}).forEach(k => { pq[t][k] = Math.max(pq[t][k] || 0, q[t][k] || 0); });
      Object.keys(q.claimed || {}).forEach(k => { if (k[0] === t) pq.claimed[k] = 1; });
    });
  }
  if (!w.att) w.att = att;
  if (!w.pq) w.pq = pq;
  _walletDirty = true;
}
function sharedAttendance() { const w = wallet(); if (!w.att) w.att = { day: 0, n: 0 }; return w.att; }

/* 主線點數每一步全帳號最多領 MQ_POINT_CLAIMS 次（使用者 2026-12-24）。
   錢包 mq＝每一步領過幾次。第一次（錢包還沒有）從現有角色的進度算。雲端用同一份檢查（world-chat save-check.ts）。 */
const MQ_POINT_CLAIMS = 3;
function mqPaidCounts() {
  const w = wallet();
  if (Array.isArray(w.mq)) return w.mq;
  w.mq = [];
  for (let i = 0; i < LEGACY_SLOTS; i++) {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null'); } catch (e) { continue; }
    const done = (raw && raw.mainQuest && raw.mainQuest.i) || 0;
    for (let k = 0; k < done; k++) w.mq[k] = Math.min(MQ_POINT_CLAIMS, (w.mq[k] || 0) + 1);
  }
  walletTouch();
  return w.mq;
}
function mqPointsLeft(step) { return Math.max(0, MQ_POINT_CLAIMS - (mqPaidCounts()[step] || 0)); }

function cashPoints() { return wallet().cash; }
// src：來源，累計在錢包 ps（全帳號一份）
function addCashPoints(n, src) {
  if (!(n > 0)) return;
  walletAdd('cash', n);
  pointIn(src || 'other', n);
}
function pointIn(src, n) {
  const w = wallet(), ps = w.ps && typeof w.ps === 'object' ? w.ps : (w.ps = {});
  ps[src] = (ps[src] || 0) + n;
}
// 扣商城點數：不夠回 false、不扣
function spendCashPoints(n) {
  if (!(n > 0) || cashPoints() < n) return false;
  walletAdd('cash', -n);
  return true;
}
function cashShopPrice(itemId) {
  for (const c of CASH_SHOP) for (const [id, p] of c.items) if (id === itemId) return p;
  return 0;
}
function buyCashItem(itemId, qty) {
  const p = cashShopPrice(itemId);
  const def = ITEMS[itemId];
  if (!p || !def) return false;
  const n = Math.min(qty || 1, Math.floor(cashPoints() / p));
  if (n <= 0) { logMsg(`⚠️ ${CASH_POINT_NAME}不足，${def.name} 要 ${p} 點。`); return false; }
  spendCashPoints(p * n);
  addItem(itemId, n, 'cash');
  logMsg(`💎 用 ${p * n} ${CASH_POINT_NAME}買了 ${def.name} ×${n}。`);
  saveGame();
  return true;
}
// 發第 idx 天（從 0 起算）的簽到獎勵，回傳文字列
function grantAttendance(idx) {
  const r = ATTENDANCE_REWARDS[idx];
  const got = [];
  if (!r) return got;
  if (r.points) { addCashPoints(r.points, 'task'); got.push(`${r.points} ${CASH_POINT_NAME}`); }
  if (r.zeny) { state.gold += r.zeny; zenyIn('task', r.zeny); got.push(`${r.zeny.toLocaleString()} 鋅幣`); }
  (r.items || []).forEach(([id, n]) => { if (ITEMS[id]) { addItem(id, n, 'task'); got.push(`${ITEMS[id].name} ×${n}`); } });
  return got;
}

/* 裝備轉蛋（使用者 2026-11-13；2027-01-01 從十種併成六種）：只開沒有怪物掉落也沒有 NPC 販賣的裝備，均勻抽。
   要求等級 100 以上的歸三轉一種，免得沒三轉的玩家開到穿不了的；三轉刻意不分部位、也比較貴，不然一般轉蛋沒人抽。池子用 boxEligible 同一套過濾（中文名、非時裝）。
   頭上件數太多，照代號固定切成 A、B：以後加裝備，原有的不會換池。 */
const gachaHalf = id => { let h = 2166136261; for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); h ^= h >>> 15; return h & 1; };
const isHeadTop = d => d.armorType === 'headgear' && headgearPos(d).includes('t');   // 佔多格的歸最上面那格；位置照 headgearPos
const isWeaponAcc = d => d.type === 'weapon' || d.armorType === 'accessory';
const isBodyArmor = d => ['leather', 'shield', 'garment', 'footgear'].includes(d.armorType);
const GEAR_GACHA = [
  // [道具 id, 名稱, 圖, 商城點數, 篩選, 三轉, 內容說明]
  ['gacha_head_top', '頭上裝備轉蛋 A', 14800, 20, d => isHeadTop(d) && !gachaHalf(d.id), false, '頭上裝備（A、B 兩種內容不同）'],
  ['gacha_head_top_b', '頭上裝備轉蛋 B', 16228, 20, d => isHeadTop(d) && !!gachaHalf(d.id), false, '頭上裝備（A、B 兩種內容不同）'],
  ['gacha_head_mid', '頭中頭下裝備轉蛋', 12947, 20, d => d.armorType === 'headgear' && !isHeadTop(d), false, '頭中或頭下裝備'],
  ['gacha_weapon', '武器飾品轉蛋', 12623, 20, isWeaponAcc, false, '武器或飾品'],
  ['gacha_armor', '防具轉蛋', 23766, 20, isBodyArmor, false, '鎧甲、盾牌、披肩或鞋子'],
  ['gacha_third', '三轉裝備轉蛋', 12106, 40, d => d.type === 'weapon' || d.type === 'armor', true, '需求等級 100 以上的裝備，不分部位'],
];
const gearGachaLevelOk = (d, third) => third ? (d.reqLevel || 0) >= 100 : (d.reqLevel || 0) <= 99;
let _gearSourced = null;
/* 打得到、會掉寶的怪：地圖上的怪＋各圖 MVP／迷你王，再加它們叫出來的護衛（! 開頭的不掉寶）與變身後的樣子。
   2026-11-16：以前算全部怪物，只有地圖外的怪（惡精靈礦石、道館才有的伊夫利特）會掉的四大屬性魔劍、火焰國王戒指因此沒進轉蛋 */
function reachableLootMonsters() {
  const ids = new Set();
  MAPS.forEach(mp => (mp.monsters || []).forEach(x => ids.add(x.id || x)));
  if (typeof MVP_MAP_DATA !== 'undefined') Object.values(MVP_MAP_DATA).forEach(l => l.forEach(id => ids.add(id)));
  if (typeof TOWER_OPEN !== 'undefined' && TOWER_OPEN) towerMobIds().forEach(id => ids.add(id));   // 無盡之塔開放後，塔裡的怪也算（使用者 2027-01-01）
  for (let grew = true; grew;) {
    grew = false;
    const add = id => { if (MONSTERS[id] && !ids.has(id)) { ids.add(id); grew = true; } };
    [...ids].forEach(id => {
      const sl = typeof BOSS_SLAVES !== 'undefined' && BOSS_SLAVES[id];
      if (sl) [sl.spawn, ...(sl.recall || [])].forEach(e => e && (e.mobs || []).forEach(s => { if (s[0] !== '!') add(s); }));
      const mm = typeof MOB_METAMORPH !== 'undefined' && MOB_METAMORPH[id];
      if (mm) add(mm.into);
    });
  }
  return ids;
}
// 有其他取得管道的裝備（打得到的怪會掉、NPC 商店）不進轉蛋
function gearHasOtherSource(id) {
  if (!_gearSourced) {
    _gearSourced = new Set();
    reachableLootMonsters().forEach(k => (MONSTERS[k].drops || []).forEach(d => _gearSourced.add(d.item)));
    Object.values(NPC_SHOPS).forEach(s => (s.items || []).forEach(i => _gearSourced.add(i)));
    NOVICE_WEAR.forEach(i => _gearSourced.add(i));   // 新角色自帶的
  }
  return _gearSourced.has(id);
}
GEAR_GACHA.forEach(([id, name, img, , pick, third, what]) => {
  ITEMS[id] = {
    id, imgId: img, name, type: 'consumable', icon: '🎁', weight: 1, sell: 0, boxOpen: 'gear_' + id,
    desc: `打開後隨機獲得一件${what}（只開沒有怪物掉落、商店也不賣的裝備）。`,
  };
  BOX_POOLS['gear_' + id] = {
    build: () => Object.keys(ITEMS).filter(k => pick(ITEMS[k]) && gearGachaLevelOk(ITEMS[k], third) && !gearHasOtherSource(k) && boxEligible(k)),   // 便宜的先篩
  };
});
CASH_SHOP.find(c => c.cat === '轉蛋').items.push(...GEAR_GACHA.map(([id, , , p]) => [id, p]));

/* 轉蛋碎片（使用者 2026-11-18）：讓放置本身也拿得到轉蛋專屬裝備。
   一般怪（含迷你王）每隻 GACHA_SHARD_RATE 機率掉 1 片，MVP GACHA_SHARD_MVP_RATE（1%）；線上、離線同一套（離線照期望值）。
   不吃掉寶糖。商城「碎片兌換」換商城任一種轉蛋，片數見 shardCost。道館複製體、虛擬對手不掉。 */
const GACHA_SHARD = 'gacha_shard';
const GACHA_SHARD_RATE = 0.0001;   // 每秒殺 1 隻掛一天約 8.6 片
const GACHA_SHARD_MVP_RATE = 0.01;   // 使用者 2026-11-18：原本 MVP 必掉，改 1%
const GACHA_SHARD_COST = 10;
const GACHA_SHARD_COST_HIGH = { gacha_third: 15, gacha_shadow: 15, gacha_shadow_third: 15 };   // 三轉裝備、影子比較貴（使用者 2027-01-01）
const shardCost = id => GACHA_SHARD_COST_HIGH[id] || GACHA_SHARD_COST;
ITEMS[GACHA_SHARD] = {
  id: GACHA_SHARD, imgId: 7445, name: '轉蛋碎片', type: 'material', icon: '🧩', weight: 0, sell: 0,
  desc: `打倒魔物偶爾掉落，MVP 掉率較高。到商城「碎片兌換」換轉蛋：一般 ${GACHA_SHARD_COST} 片，三轉裝備和影子 ${shardCost('gacha_third')} 片。`,
};
// 每隻怪期望掉幾片（離線結算用）
function gachaShardRate(def) {
  if (!def || def.isVirtual || def.dojo || def.training) return 0;
  return def.isMvp ? GACHA_SHARD_MVP_RATE : GACHA_SHARD_RATE;
}
// 線上擊殺（killMonster 尾端呼叫）
function rollGachaShard(def) {
  const r = gachaShardRate(def);
  if (r > 0 && (r >= 1 || rng() < r)) {
    addItem(GACHA_SHARD, 1, 'mob');
    logMsg(`🧩 掉落了${ITEMS[GACHA_SHARD].name}！（持有 ${getItemQty(GACHA_SHARD)}）`, 'loot');
  }
}
/* 使用者 2026-12-06：商城「轉蛋」分類裡的全部都能用碎片換（附魔、服飾、影子轉蛋在後面的檔案才加進去，所以每次現讀） */
const shardShopIds = () => CASH_SHOP.find(c => c.cat === '轉蛋').items.map(([id]) => id);
const SHARD_SHOP = [{ cat: '碎片兌換', get items() { return shardShopIds().map(id => [id, shardCost(id)]); } }];
function buyShardItem(itemId, qty) {
  const def = ITEMS[itemId];
  if (!def || !shardShopIds().includes(itemId)) return false;
  const cost = shardCost(itemId), n = Math.min(qty || 1, Math.floor(getItemQty(GACHA_SHARD) / cost));
  if (n <= 0) { logMsg(`⚠️ ${ITEMS[GACHA_SHARD].name}不足，要 ${cost} 片。`); return false; }
  removeItem(GACHA_SHARD, cost * n);
  addItem(itemId, n, 'swap');
  logMsg(`🧩 用 ${cost * n} 片${ITEMS[GACHA_SHARD].name}換到 ${def.name} ×${n}。`, 'loot');
  saveGame();
  return true;
}

/* 附魔轉蛋（D7，使用者 2026-11-14）：開出一顆附魔石，照 ENCHANTS 稀有度權重抽；石頭找附魔師裝 */
ITEMS.gacha_enchant = {
  id: 'gacha_enchant', imgId: 4811, name: '附魔轉蛋', type: 'consumable', icon: '💠', weight: 1, sell: 0, boxOpen: 'enchant',
  desc: '打開後隨機獲得一顆附魔石（等級越高越難抽到）。附魔石到冒險者主城「精煉・附魔區」找附魔師裝在附魔孔上。',
};
BOX_POOLS.enchant = { build: () => Object.keys(ENCHANTS).filter(k => ITEMS[k]), weight: id => ENCHANTS[id].weight };
CASH_SHOP.find(c => c.cat === '轉蛋').items.push(['gacha_enchant', 10]);

/* ---------------- MVP 點數（T10，使用者 2026-11-14） ----------------
   跟商城點數分開：打倒 MVP 得 1 點（線上、離線、討伐結算都算），每天上限全帳號合計 150 點（使用者 2026-12-24，原本各角色 50）。
   用途偏日常消耗品：素質料理、精煉材料、鐵匠的祝福。商城點數主要拿去抽獎。 */
const MVP_POINT_NAME = 'MVP 點數';
const MVP_POINT_DAILY_CAP = 150;
const MVP_DAYS_KEEP = 14;
const STAT_KEYS6 = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
const MVP_SHOP = [
  { cat: '素質料理 +5（20 分鐘）', items: STAT_KEYS6.map(k => [k + '_dish05', 5]) },
  { cat: '素質料理 +10（20 分鐘）', items: STAT_KEYS6.map(k => [k + '_dish10', 10]) },
  { cat: '精煉', items: [['enriched_oridecon', 5], ['enriched_elunium', 5], ['bradium', 3], ['carnium', 3],
    ['hd_bradium', 10], ['hd_carnium', 10], ['blacksmith_blessing', 30]] },   // 祝福 50 → 30（使用者 2026-12-24）
];
function mvpPoints() { return wallet().mvp; }
function mvpPointsToday() {
  return (wallet().mvpDays || {})[gmtToday()] || 0;
}
/* 加點受每日上限。每天拿了幾點記在錢包 mvpDays { 'YYYY-MM-DD': n }；day 省略＝今天 */
function addMvpPoints(n, day) {
  if (!(n > 0)) return 0;
  const today = gmtToday();
  day = day || today;
  const w = wallet();
  if (!w.mvpDays || typeof w.mvpDays !== 'object') w.mvpDays = {};
  const add = Math.min(n, MVP_POINT_DAILY_CAP - (w.mvpDays[day] || 0));
  if (add <= 0) return 0;
  w.mvpDays[day] = (w.mvpDays[day] || 0) + add;
  Object.keys(w.mvpDays).sort().slice(0, -MVP_DAYS_KEEP).forEach(k => { delete w.mvpDays[k]; });
  walletAdd('mvp', add); pointIn('mvp', add);
  logMsg(`🏅 ${MVP_POINT_NAME} +${add}（${day === today ? '今天' : day.slice(5)} ${w.mvpDays[day]}／${MVP_POINT_DAILY_CAP}）`);
  return add;
}
/* 離線結算：照時間比例分到每一天，各吃各天剩下的額度（使用者 2026-12-24；以前全算在打開的那天，超過就消失） */
function addMvpPointsSpan(n, fromMs, toMs) { return addSpanByDay(addMvpPoints, n, fromMs, toMs); }
function addSpanByDay(add, n, fromMs, toMs) {
  if (!(n > 0)) return 0;
  if (!(toMs > fromMs)) return add(n);
  let got = 0, given = 0;
  for (let t = fromMs; t < toMs;) {
    const end = Math.min(toMs, (Math.floor((t + 8 * 3600000) / 86400000) + 1) * 86400000 - 8 * 3600000);   // 台灣時間的半夜 12 點
    const upto = Math.round(n * (end - fromMs) / (toMs - fromMs));
    got += add(upto - given, gmtDayOf(t));
    given = upto;
    t = end;
  }
  return got;
}
/* ---------------- 掛機點數（使用者 2026-12-24）----------------
   每打倒 KILL_POINT_EVERY 隻給 KILL_POINT_EACH 商城點數，每天最多 KILL_POINT_DAILY_CAP，全帳號合計；線上、離線都算，自動入帳。
   錢包 killDays { 'YYYY-MM-DD': 當天擊殺數 }。改數字要重產雲端規則（scripts/gen_cloud_rules.js），伺服器先部署。 */
const KILL_POINT_EVERY = 1000;
const KILL_POINT_EACH = 10;
const KILL_POINT_DAILY_CAP = 200;
const killPointsOf = kills => Math.min(KILL_POINT_DAILY_CAP, Math.floor((kills || 0) / KILL_POINT_EVERY) * KILL_POINT_EACH);
function killsToday() { return (wallet().killDays || {})[gmtToday()] || 0; }
function killPointsToday() { return killPointsOf(killsToday()); }
function addKillPoints(n, day) {
  if (!(n > 0)) return 0;
  const today = gmtToday();
  day = day || today;
  const w = wallet();
  if (!w.killDays || typeof w.killDays !== 'object') w.killDays = {};
  const before = killPointsOf(w.killDays[day]);
  w.killDays[day] = (w.killDays[day] || 0) + n;
  Object.keys(w.killDays).sort().slice(0, -MVP_DAYS_KEEP).forEach(k => { delete w.killDays[k]; });
  walletTouch();
  const add = killPointsOf(w.killDays[day]) - before;
  if (add > 0) {
    addCashPoints(add, 'kill');
    logMsg(`💎 掛機點數 +${add} ${CASH_POINT_NAME}（${day === today ? '今天' : day.slice(5)} ${before + add}／${KILL_POINT_DAILY_CAP}）`);
  }
  return add;
}
function addKillPointsSpan(n, fromMs, toMs) { return addSpanByDay(addKillPoints, n, fromMs, toMs); }
/* ---------------- 補發（使用者 2026-12-24）----------------
   登入時發給當下的角色，全帳號一次（錢包 gifts）。before：這個時間以前建過角色的帳號才有，免得一直開新帳號領。
   要再補償就加一筆，id 不能重複 */
const ACCOUNT_GIFTS = [
  { id: 'bless_price_2026_12', before: Date.parse('2026-12-24T12:21:00+08:00'), items: [['blacksmith_blessing', 10]], why: '鐵匠的祝福降價補償' },
];
function accountFirstCreatedAt() {
  let first = state ? state.createdAt || 0 : Infinity;
  for (let i = 0; i < LEGACY_SLOTS; i++) {
    try {
      const raw = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null');
      if (raw) first = Math.min(first, raw.createdAt || 0);
    } catch (e) { /* 壞掉的格子略過 */ }
  }
  return first;
}
// 回傳這次發了哪些（給畫面跳提示）
function claimAccountGifts() {
  if (!state || (typeof tabSessionBlocked === 'function' && tabSessionBlocked())) return [];
  const w = wallet();
  const due = ACCOUNT_GIFTS.filter(x => !(w.gifts || {})[x.id]);
  if (!due.length) return [];
  const first = accountFirstCreatedAt();
  const out = due.filter(x => first < x.before);
  if (!out.length) return [];
  w.gifts = w.gifts || {};
  out.forEach(x => {
    x.items.forEach(([id, n]) => addItem(id, n, 'gift'));
    w.gifts[x.id] = 1;
    logMsg(`🎁 ${x.why}：獲得 ${x.items.map(([id, n]) => `${ITEMS[id].name} ×${n}`).join('、')}。`, 'loot');
  });
  walletTouch();
  saveGame();
  return out;
}
function mvpShopPrice(itemId) {
  for (const c of MVP_SHOP) for (const [id, p] of c.items) if (id === itemId) return p;
  return 0;
}
function buyMvpItem(itemId, qty) {
  const p = mvpShopPrice(itemId);
  const def = ITEMS[itemId];
  if (!p || !def) return false;
  const n = Math.min(qty || 1, Math.floor(mvpPoints() / p));
  if (n <= 0) { logMsg(`⚠️ ${MVP_POINT_NAME}不足，${def.name} 要 ${p} 點。`); return false; }
  walletAdd('mvp', -p * n);
  addItem(itemId, n, 'mvp');
  logMsg(`🏅 用 ${p * n} ${MVP_POINT_NAME}買了 ${def.name} ×${n}。`);
  saveGame();
  return true;
}
