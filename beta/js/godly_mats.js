/* 神器材料來源（使用者 2026-11-28）：貓腳步聲音、女人的鬍鬚…這 20 種官方只有攻城寶箱怪會掉，
   本作沒放那些怪，原本拿不到。改成：
     攻城寶箱：每天 22:00 結算時，自己的城每座固定給 GODLY_CHESTS_PER_CASTLE 個「攻城寶箱」道具；打開照 CASTLE_CHEST_ROLLS 開出碎片或 1 個神器材料
     打王：MVP GODLY_MVP_RATE、迷你王 GODLY_MINI_RATE 掉 1 個；離線照期望值
   出哪一種照官方寶箱怪的掉率加權（0.1%／0.15%／0.2% → 權重 2／3／4）。不吃掉寶倍率。
   這個檔案在 cash_shop.js 之後載入。 */
const GODLY_CHESTS_PER_CASTLE = 2;
/* 攻城寶箱內容（使用者 2026-12-08）：轉蛋碎片 ×1、×3、神器材料各 1/3 */
const CASTLE_CHEST_ROLLS = [['shard', 1, 1], ['shard', 3, 1], ['godly', 1, 1]];
const GODLY_MVP_RATE = 0.01;
const GODLY_MINI_RATE = 0.002;
const GODLY_MATS = [
  ['foot_step_of_cat', 2], ['beard_of_women', 2], ['root_of_stone', 2], ['soul_of_fish', 4],
  ['saliva_of_bird', 3], ['tendon_of_bear', 3], ['symbol_of_sun', 3], ['breath_of_soul', 4],
  ['jewel_of_prayer', 2], ['iron_glove', 4], ['iron_maiden', 3], ['mystery_wheel', 4],
  ['silver_fancy', 3], ['anger_of_valkurye', 2], ['feather_of_angel', 2], ['crystal_of_snow', 3],
  ['indication_of_tempest', 2], ['slilince_wave', 4], ['rough_billows', 2], ['air_stream', 4],
].filter(([id]) => ITEMS[id]);
const GODLY_TOTAL_W = GODLY_MATS.reduce((t, [, w]) => t + w, 0);

function isGodlyMat(id) { return GODLY_MATS.some(([k]) => k === id); }
function pickGodlyMat() {
  let r = rng() * GODLY_TOTAL_W;
  for (const [id, w] of GODLY_MATS) { if ((r -= w) < 0) return id; }
  return GODLY_MATS[GODLY_MATS.length - 1][0];
}
function giveGodlyMat(n, why) {
  const got = {};
  for (let i = 0; i < n; i++) { const id = pickGodlyMat(); got[id] = (got[id] || 0) + 1; }
  Object.entries(got).forEach(([id, q]) => addItem(id, q, 'mob'));
  const names = Object.entries(got).map(([id, q]) => `${ITEMS[id].name}${q > 1 ? ' ×' + q : ''}`);
  if (names.length) logMsg(`✨ ${why}：獲得神器材料 ${names.join('、')}！`, 'loot');
  return got;
}
// 每隻怪掉神器材料的機率
function godlyMatRate(def) {
  if (!def || def.isVirtual || def.dojo || !def.isBoss) return 0;
  return def.isMvp ? GODLY_MVP_RATE : GODLY_MINI_RATE;
}
// 線上擊殺（killMonster 尾端）
function rollGodlyMat(def) {
  const r = godlyMatRate(def);
  if (r > 0 && rng() < r) giveGodlyMat(1, `${def.name} 掉落`);
}
// 離線：lootBossList = [{ id, kills }]（kills 可以是小數）→ 每種材料的期望數量，交給離線掉落彙總（addExp2）
function offlineGodlyMatShare(bossList) {
  const e = (bossList || []).reduce((t, b) => t + godlyMatRate(MONSTERS[b.id]) * (b.kills || 0), 0);
  return e > 0 ? GODLY_MATS.map(([id, w]) => [id, e * w / GODLY_TOTAL_W]) : [];
}
/* 攻城寶箱是背包道具（使用者 2026-12-08）：結算時不一定在看，直接發材料或「沒中」都會讓人以為獎勵被吃掉。
   佔領的城每座固定給 2 箱；運氣改放在開箱：轉蛋碎片 ×1／×3／神器材料各 1/3。 */
ITEMS.castle_chest = {
  id: 'castle_chest', imgId: 617, name: '攻城寶箱', type: 'consumable', icon: '🎁', weight: 1, sell: 0, boxOpen: 'castle_chest',
  desc: '攻城戰每天 22:00 結算時，每座佔領的城給 2 箱。打開隨機獲得：轉蛋碎片 ×1、轉蛋碎片 ×3、神器材料（三轉信物要用）其中一種，機率各 1/3。',
};
/* 信物箱（使用者 2026-12-27）：支線「沒有名字的旗子」每個角色送 1 個、全帳號最多 3 個，自己挑一種神器材料。挑選畫面在 js/ui.js 的 openRelicPick */
ITEMS.relic_box = {
  id: 'relic_box', imgId: 12674, name: '信物箱', type: 'consumable', icon: '🎁', weight: 1, sell: 0, relicPick: true,
  desc: '舊公會最後一次守住城時拿到的箱子。打開可以自己挑 1 種神器材料（三轉信物要用）。不能交易，可以存倉。',
};
// 開箱：挑到的那一種放進背包
function relicPick(id) {
  if (!isGodlyMat(id) || getItemQty('relic_box') < 1) return false;
  removeItem('relic_box', 1);
  addItem(id, 1, 'box');
  logMsg(`🎁 打開信物箱，拿到了 ${ITEMS[id].name}！`, 'loot');
  saveGame();
  return true;
}
/* 神器材料 3 換 1（使用者 2026-12-27）：任 3 個（可以混）換指定 1 種，在攻城戰管理員。give＝{ id: 數量 }，只算背包裡的 */
const GODLY_EXCHANGE = 3;
function godlyExchange(give, want) {
  const rows = Object.entries(give || {}).filter(([, n]) => n);
  if (!isGodlyMat(want) || give[want] || rows.reduce((t, [, n]) => t + n, 0) !== GODLY_EXCHANGE) return false;
  if (rows.some(([id, n]) => !isGodlyMat(id) || !Number.isInteger(n) || n < 0 || getItemQty(id) < n)) return false;
  rows.forEach(([id, n]) => removeItem(id, n));
  addItem(want, 1, 'swap');
  logMsg(`🔁 用 ${rows.map(([id, n]) => `${ITEMS[id].name} ×${n}`).join('、')} 換到 ${ITEMS[want].name}！`, 'loot');
  saveGame();
  return true;
}
// 哪些三轉職業要交這種材料（職業名稱）
function godlyMatJobs(id) { return Object.keys(THIRD_JOB_MATS).filter(j => THIRD_JOB_MATS[j].includes(id) && JOB_TREE[j]).map(j => JOB_TREE[j].name); }
BOX_POOLS.castle_chest = {
  build: () => [GACHA_SHARD, ...GODLY_MATS.map(([id]) => id)],
  roll() {
    const total = CASTLE_CHEST_ROLLS.reduce((t, r) => t + r[2], 0);
    let x = rng() * total;
    const hit = CASTLE_CHEST_ROLLS.find(r => (x -= r[2]) < 0) || CASTLE_CHEST_ROLLS[CASTLE_CHEST_ROLLS.length - 1];
    return hit[0] === 'shard' ? [GACHA_SHARD, hit[1]] : [pickGodlyMat(), 1];
  },
};
// 攻城結算：佔領的城固定給 GODLY_CHESTS_PER_CASTLE 箱
function openCastleChests(castleDef) {
  const n = GODLY_CHESTS_PER_CASTLE;
  addItem('castle_chest', n, 'castle');
  logMsg(`🎁 ${castleDef.name}：獲得 攻城寶箱 ×${n}，放在背包，打開可得轉蛋碎片或神器材料。`, 'loot');
  return n;
}
// 道具說明補上取得方式（原本只寫「收集品」，看不出去哪拿）
GODLY_MATS.forEach(([id]) => {
  const d = ITEMS[id];
  if (!/取得：攻城寶箱/.test(d.desc || '')) d.desc = (d.desc || '') + ' 取得：攻城寶箱（城主每天結算）、MVP／迷你王小機率掉落。';
});

/* 三轉信物（使用者 2026-12-06）：每個三轉職業要交的神器材料不同，各 3 種、每種 1 個，三轉時在朱諾女武神交出（轉職時扣掉）。
   材料是一般道具，可以存倉、上交易所，換角色湊齊。已經三轉的角色不用補交。 */
const THIRD_JOB_MATS = {
  runeknight: ['tendon_of_bear', 'symbol_of_sun', 'anger_of_valkurye'],
  royalguard: ['iron_glove', 'jewel_of_prayer', 'feather_of_angel'],
  warlock: ['indication_of_tempest', 'breath_of_soul', 'crystal_of_snow'],
  sorcerer: ['air_stream', 'slilince_wave', 'root_of_stone'],
  ranger: ['saliva_of_bird', 'foot_step_of_cat', 'soul_of_fish'],
  minstrel: ['rough_billows', 'breath_of_soul', 'silver_fancy'],
  wanderer: ['beard_of_women', 'slilince_wave', 'silver_fancy'],
  mechanic: ['mystery_wheel', 'iron_glove', 'root_of_stone'],
  geneticist: ['soul_of_fish', 'crystal_of_snow', 'mystery_wheel'],
  guillotinecross: ['iron_maiden', 'foot_step_of_cat', 'indication_of_tempest'],
  shadowchaser: ['beard_of_women', 'iron_maiden', 'saliva_of_bird'],
  archbishop: ['feather_of_angel', 'jewel_of_prayer', 'symbol_of_sun'],
  sura: ['tendon_of_bear', 'anger_of_valkurye', 'rough_billows'],
  supernovice_e: ['foot_step_of_cat', 'beard_of_women', 'root_of_stone'],
};
// 這個三轉還缺哪些（[{ id, name }]）；沒列到的職業不用交
function thirdMatsMissing(targetId) {
  return (THIRD_JOB_MATS[targetId] || []).filter(id => ITEMS[id] && getItemQty(id) < 1).map(id => ({ id, name: ITEMS[id].name }));
}
function consumeThirdMats(targetId) {
  const list = (THIRD_JOB_MATS[targetId] || []).filter(id => ITEMS[id]);
  list.forEach(id => removeItem(id, 1));
  if (list.length) logMsg(`✨ 交給女武神：${list.map(id => ITEMS[id].name).join('、')}。`);
}
// 現在這個角色接下來要轉的三轉（主線用）：已經三轉回自己，還沒到進階二轉回 null
function thirdTargetOf(jobId) {
  const jd = JOB_TREE[jobId];
  if (!jd) return null;
  if (jd.tier >= 3) return jobId;
  const t = Object.values(JOB_TREE).find(j => j.tier >= 3 && j.parent === jobId);
  return t ? t.id : null;
}
// 道具說明補上「哪些三轉要用」
(function () {
  const use = {};
  Object.entries(THIRD_JOB_MATS).forEach(([job, ids]) => ids.forEach(id => { if (JOB_TREE[job]) (use[id] = use[id] || []).push(JOB_TREE[job].name); }));
  Object.entries(use).forEach(([id, jobs]) => {
    const d = ITEMS[id];
    if (d && !/三轉信物/.test(d.desc || '')) d.desc = (d.desc || '') + ` 三轉信物：${jobs.join('、')}三轉時要交 1 個（找朱諾女武神）。`;
  });
})();
