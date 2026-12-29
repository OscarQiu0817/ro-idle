/* 雲端存檔合理性檢查的規則表（ro-idle T23、world-chat docs/SAVE-VALIDATION-PLAN.md）
     node scripts/gen_cloud_rules.js [輸出路徑]
   預設寫到 ../world-chat/src/rules/ro-idle-rules.json。遊戲資料（道具、怪物、地圖、掉落、獎勵）改了要重跑，
   再部署 world-chat。用 tools/harness.js 載入跟遊戲同一套 script，數字直接從遊戲算出來。

   上限的算法（寬鬆的上包絡線，再由 server 乘寬容倍數 ×3）：
     每小時擊殺數  KILLS_PER_HOUR：實測 175 級領主騎士單體約 2,500 隻／時，乘 3 當範圍技＋隊伍的最佳情況。
                   （生怪限速的理論上限：場上清空 0.75 秒補一批、每批最多 3 隻，約 1.4 萬／時）
     每隻價值      地圖怪物依出現權重平均：Σ min(1, 掉率 × 掉寶倍率上限) × 收購價（含卡片、MVP／迷你王）
     稀有道具      卡片＋最高掉率 < 0.1% 的道具；每隻期望個數同上算法
   經驗不做增量檢查：上包絡（高等怪經驗 × 打寶 ×12 × 經驗書 ×3）一小時就能從 150 升到 175，擋不到東西；
   等級只做靜態上限。
   每個等級只看「怪物等級 ≤ 角色等級 + 30」的地圖，低等角色不會拿到高等地圖的上限。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const H = require('../tools/harness');

const OUT = process.argv[2] || path.join(__dirname, '..', '..', 'world-chat', 'src', 'rules', 'ro-idle-rules.json');
const g = H.boot();
const ev = s => vm.runInContext(s, g);

const KILLS_PER_HOUR = 7500;    // 實測單體 2,500／時 × 3（範圍技、隊伍）
const DROP_MULT_MAX = 12;       // 地圖仇恨 ×4 × 泡泡糖 ×2 × 週末 ×1.5＝12（卡片、馴鷹等小加成由寬容倍數吸收）
const RARE_CHANCE = 0.001;      // 最高掉率低於這個＝稀有
const LEVEL_REACH = 30;         // 角色等級 + 30 以內的地圖
const MAX_LEVEL = 175;

const ITEMS = g.ITEMS, CARDS = g.CARDS, MONSTERS = g.MONSTERS, MAPS = g.MAPS;
const MCD = ev('MONSTER_CARD_DROPS');

/* ---- 每個道具的最高掉率（決定稀有） ---- */
const bestChance = {};
const note = (id, c) => { if (c > (bestChance[id] || 0)) bestChance[id] = c; };
for (const [mid, m] of Object.entries(MONSTERS)) {
  (m.drops || []).forEach(d => note(d.item, d.chance));
  const cd = MCD[mid]; if (cd) note(cd.card, cd.chance);
}
const isRare = id => !!CARDS[id] || (bestChance[id] != null && bestChance[id] < RARE_CHANCE);

/* ---- 道具摘要：id → [收購價, 旗標, 洞數]  旗標 1＝裝備（個體） 2＝卡片 4＝稀有 8＝商城來源、不能上架交易所 ---- */
const items = {};
const locked = ev('marketLockedIds()');
for (const [id, it] of Object.entries(ITEMS)) {
  let f = 0;
  if (it.type === 'weapon' || it.type === 'armor') f |= 1;
  if (CARDS[id]) f |= 2;
  if (isRare(id)) f |= 4;
  if (locked.has(id)) f |= 8;
  items[id] = [Math.max(0, Math.round(it.sell || 0)), f, it.slots || 0];
}

/* ---- 商城道具的點數價值（第 4 欄，2026-12-29）：只有商城點數、碎片換得到的才有 ----
   轉蛋、卡冊＝售價；開出來的＝開得到它的轉蛋裡最便宜的售價；碎片＝最貴的轉蛋 ÷ 兌換片數。
   這樣買、換、開都不會讓「點數＋商城道具」的總值變多，雲端只要比總值（world-chat save-check.ts）。
   其他箱子也開得到、怪物會掉的不算。 */
const shopPrice = Object.fromEntries(ev('CASH_SHOP').flatMap(c => c.items));
const boxIds = k => { const p = g.boxPool(k); return p ? p.ids : []; };
const paidBox = new Set(Object.keys(shopPrice).map(id => ITEMS[id].boxOpen).filter(Boolean));
const elsewhere = new Set(Object.keys(ev('BOX_POOLS')).filter(k => !paidBox.has(k)).flatMap(boxIds));
Object.keys(bestChance).forEach(id => elsewhere.add(id));
ev('ATTENDANCE_REWARDS').forEach(r => (r.items || []).forEach(([id]) => elsewhere.add(id)));
const shopPts = {};
const putPts = (id, p) => { if (locked.has(id) && !elsewhere.has(id)) shopPts[id] = Math.min(shopPts[id] || Infinity, p); };
for (const [id, p] of Object.entries(shopPrice)) {
  putPts(id, p);
  if (ITEMS[id].boxOpen && !elsewhere.has(id)) boxIds(ITEMS[id].boxOpen).forEach(x => putPts(x, p));
}
const shardPts = Math.max(...ev('shardShopIds()').map(id => shopPrice[id])) / ev('GACHA_SHARD_COST');
shopPts[ev('GACHA_SHARD')] = shardPts;
for (const [id, p] of Object.entries(shopPts)) items[id].push(p);

/* ---- 職業：id → [階層, 職業等級上限] ---- */
const jobs = {};
for (const [id, j] of Object.entries(g.JOB_TREE)) jobs[id] = [j.tier || 0, j.jobLevelMax || 99];

/* ---- 每隻怪的價值、稀有個數、經驗（上包絡） ---- */
function monStats(mid) {
  const m = MONSTERS[mid];
  if (!m) return null;
  let value = 0, rare = 0;
  const add = (id, c) => {
    const p = Math.min(1, c * DROP_MULT_MAX);
    value += p * ((ITEMS[id] && ITEMS[id].sell) || 0);
    if (isRare(id)) rare += p;
  };
  (m.drops || []).forEach(d => add(d.item, d.chance));
  if (MCD[mid]) add(MCD[mid].card, MCD[mid].chance);
  return { lv: m.level || 1, value, rare };
}
function mapStats(map) {
  const list = (map.monsters || []).filter(x => MONSTERS[x.id]);
  const W = list.reduce((a, x) => a + (x.weight || 1), 0);
  if (!W) return null;
  let value = 0, rare = 0, lv = 0;
  list.forEach(x => {
    const s = monStats(x.id), w = (x.weight || 1) / W;
    value += w * s.value; rare += w * s.rare; lv = Math.max(lv, s.lv);
  });
  // MVP／迷你王：每次補怪有固定機率換成首領（同 activeBossLists；這裡不看玩家有沒有解鎖，全部算進去）
  [[ev('bossListOf')(map.id, 'mvp'), ev('MVP_SPAWN_CHANCE_PCT')], [ev('bossListOf')(map.id, 'mini'), ev('MINIBOSS_SPAWN_CHANCE_PCT')]].forEach(([L, pct]) => {
    if (!L.length) return;
    const p = pct / 100;
    L.forEach(id => {
      const s = monStats(id); if (!s) return;
      value += p / L.length * s.value; rare += p / L.length * s.rare;
    });
  });
  return { lv, value, rare };
}
const mapRows = MAPS.filter(m => !m.town).map(mapStats).filter(Boolean);
const caps = [];   // index＝角色等級（1..175）：[每小時總資產, 每小時稀有個數]
for (let L = 1; L <= MAX_LEVEL; L++) {
  const reach = mapRows.filter(r => r.lv <= L + LEVEL_REACH);
  const best = k => reach.reduce((a, r) => Math.max(a, r[k]), 0);
  caps[L] = [Math.round(best('value') * KILLS_PER_HOUR), Math.ceil(best('rare') * KILLS_PER_HOUR)];
}
caps[0] = caps[1];

/* ---- 一次性與每日的非戰鬥收入 ---- */
const MQ = ev('MAIN_QUEST');
const valueOfItems = list => (list || []).reduce((a, [id, n]) => a + ((ITEMS[id] && ITEMS[id].sell) || 0) * n, 0);
const rarityOfItems = list => (list || []).reduce((a, [id, n]) => a + (isRare(id) ? n : 0), 0);
// capped＝全帳號最多給幾次的道具；信物箱開出來是 1 個神器材料，用最貴、最稀有的那種算
const relic = ev('GODLY_MATS').map(([id]) => id), relicMax = f => Math.max(...relic.map(id => f([[id, 1]])));
const cappedOf = (list, f) => (list || []).reduce((a, [id, n]) => a + (id === 'relic_box' ? relicMax(f) * n : f([[id, n]])), 0);
const mainQuest = MQ.map(s => { const r = s.reward || {}; return [r.points || 0, (r.zeny || 0) + valueOfItems(r.items) + cappedOf(s.capped, valueOfItems), rarityOfItems(r.items) + cappedOf(s.capped, rarityOfItems)]; });
const ATT = ev('ATTENDANCE_REWARDS');
const DQ = ev('DAILY_QUESTS'), WQ = ev('WEEKLY_QUESTS');
const GVG = ev('GVG_CASTLES');
const sharedH = ev('GVG_SHARED_OPEN') ? 24 : 0;   // 共有城守滿一天；沒開放不算，開放時要重產
const SHARED = { points: ev('GVG_SHARED_HOUR_POINTS') * sharedH, gold: ev('GVG_SHARED_HOUR_GOLD') * sharedH };
const attMax = ATT.reduce((a, r) => ({ p: Math.max(a.p, r.points || 0), z: Math.max(a.z, (r.zeny || 0) + valueOfItems(r.items)), r: Math.max(a.r, rarityOfItems(r.items)) }), { p: 0, z: 0, r: 0 });
const daily = {
  // 整個帳號每天最多（2026-12-21 起簽到、每日／每週任務、點數都全帳號一份）：簽到最好的一天＋每日任務全部＋每週任務全部（當成一天拿完）＋三座城都是自己的
  // 掛機點數算兩天份：離線跨過午夜，一次上傳會帶著兩天的額度
  points: attMax.p + DQ.reduce((a, x) => a + (x.pts || 0), 0) + WQ.reduce((a, x) => a + (x.pts || 0), 0) + GVG.reduce((a, c) => a + (c.points || 0), 0) + SHARED.points + ev('KILL_POINT_DAILY_CAP') * 2 + ev('DOJO_POINT_DAILY_CAP'),
  value: attMax.z + GVG.reduce((a, c) => a + (c.gold || 0), 0) + SHARED.gold,
  rare: attMax.r,
};
const oneTime = { points: ev('GMT_FIRST_CLEAR_POINTS') };
const DOJO = ev('DOJO_SHOP').filter(e => e.points);
const dojo = { token: ev('DOJO_TOKEN'), pointsPerToken: DOJO.reduce((a, e) => Math.max(a, e.points / e.price), 0),
  // 一趟最快約 20 秒，全破代幣＋抽到的 2 枚：兩次上傳之間打完就換掉的代幣，用這個上限放行
  tokensPerHour: (Math.max(...ev('DOJO_TIERS').map(t => t.clearTokens || 0)) + 2) * 180 };

// 露天商店：哪些職業能擺攤、能擺幾種（js/engine.js canVend／vendSlots）
const vend = { skill: 'mc_vending', jobs: Object.keys(g.JOB_TREE).filter(ev('vendJob')), baseSlots: ev('VEND_BASE_SLOTS'), maxLv: ev('SKILLS').mc_vending.maxLv };

const rules = {
  version: 1,
  generatedAt: new Date().toISOString().slice(0, 10),
  refineMax: ev('REFINEMENT_MAX'),
  maxSlots: ev('MAX_SLOTS'),
  maxLevel: MAX_LEVEL,
  statCap: { normal: 99, reborn: 99, third: 130 },
  rebirthStatPoints: ev('REBIRTH_STAT_POINTS'),
  secondLife: { max: ev('SECOND_LIFE_MAX'), statPoints: ev('SECOND_LIFE_STAT_POINTS'), step: ev('secondLifeStepIndex()') },   // 做過的角色主線至少停在這一步
  creationStatPoints: 48,   // 開角 24 點、每項上限 9，每點等於 2 素質點（1→9 每點成本 2）
  killsPerHour: KILLS_PER_HOUR,
  caps, mainQuest, mainQuestClaims: ev('MQ_POINT_CLAIMS'), mainQuestSide: MQ.map((s, i) => (s.side ? i : -1)).filter(i => i >= 0), daily, oneTime, dojo, vend, jobs, items,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(rules));
console.log('商城道具點數價值', Object.keys(shopPts).length, '種，碎片', shardPts);
const rareCount = Object.values(items).filter(r => r[1] & 4).length;
console.log(`寫入 ${OUT}：道具 ${Object.keys(items).length}（稀有 ${rareCount}）、職業 ${Object.keys(jobs).length}、${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
console.log('上限樣本（等級：每小時總資產／稀有）', [1, 50, 99, 150, 175].map(L => `${L}:${caps[L].join('/')}`).join('  '));
console.log('每日', JSON.stringify(daily), '道館', JSON.stringify(dojo));
