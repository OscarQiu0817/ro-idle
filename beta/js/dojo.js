/* 道館（T53，使用者 2026-11-13）：普隆德拉副本區的道館館主報名，分難度、每難度 5 關、可帶隊友。
   每一關都是一隻 MVP（使用者 2026-11-13）：難度照怪物編號（版本）分段——初級是最早的經典王，
   越後面的難度越新、越強（高級有研究所人形王、蘭特克力斯；地獄是更後面版本的王）。
   一場從該難度的王裡抽 5 隻不重複，同一天同難度抽到的一樣。
   王的紅圈技能走 js/boss_fight.js；不限時，玩家打不過自己按放棄（使用者 2026-11-14）。
   獎勵一律用抽的（使用者 2026-11-13）：每過一關抽 1 次，全破再加抽（難度越高越多次）；
   獎品池裡只有一定機率抽到道館代幣，代幣換商城點數（之後開放高階裝備材料兌換）。
   入場費、全破代幣、每天場次見 DOJO_TIERS、DOJO_DAILY_RUNS。
   全隊倒下、離開地圖、放棄就結束。
   2026-11-14（使用者）：各難度的王改成指定名單（照名單順序當難度，抽到的 5 隻照名單順序排）；
   場內有館主 NPC：對話才開打，每關打完找館主領獎才能選下一關，最後一關領完傳回城。
   2026-11-18（使用者）：拿掉館主 NPC，改戰鬥畫面上的「挑戰」鈕（先看王的介紹再開打）；
   每關打完獎勵直接發、跳會自己消失的彈窗（dojoNotify），最後一關打完直接結算回城。
   主角倒下但隊友還站著就繼續打；會復活術的隊友照詠唱扶，沒人會就撐過 15 秒用天地樹葉子。
   這個檔案在 gvg.js 之後載入。 */
const DOJO_MAP = 'dojo_arena';
const DOJO_TOWN = 'hub';   // T61 搬到冒險者主城（HUB_TOWN，towns.js 比這支晚載入）
const DOJO_FLOORS = 5;
const DOJO_REVIVE_WAIT_MS = 15000;   // 主角倒下後，隊友撐過這麼久才扶得起來
const DOJO_TOKEN = 'dojo_token';
// 道館配樂（使用者 2026-12-13）：BGM 07「Wind of Tragedy」；道館地圖是本作自己加的，官方對照表沒有
if (typeof MAP_BGM !== 'undefined') MAP_BGM[DOJO_MAP] = '07';
/* 2027-01-02（使用者）重排：名單照實測強度（tools/sim_dojo_power.js、sim_dojo_run.js：三人隊伍連打 5 關），入場費、獎勵跟著分級。
   rec 建議等級只是提示；fee 入場費；firstTokens 每天第一次全破給的代幣、clearTokens 之後每次；minMs 伺服器用：每關至少要花的時間。
   mobs＝怪物編號（imgId）。fee 以外的數字改了要重產雲端規則（scripts/gen_cloud_rules.js），伺服器先部署 */
const DOJO_TIERS = [
  { id: 'easy', name: '初級', minLv: 60, rec: 70, fee: 200000, bonusDraws: 1, firstTokens: 6, clearTokens: 1, minMs: 1000,
    mobs: [1115, 1086, 1159, 1389, 1087, 1150, 1511, 1147, 1038, 1059, 1157, 1980, 1190, 2068] },
  { id: 'normal', name: '中級', minLv: 90, rec: 99, fee: 500000, bonusDraws: 2, firstTokens: 8, clearTokens: 2, minMs: 2000,
    mobs: [1688, 1046, 2131, 1039, 1630, 1112, 1492, 1251, 1583, 1252, 1418, 1272, 1885, 1312, 1785] },
  { id: 'hard', name: '高級', minLv: 99, rec: 130, fee: 1500000, bonusDraws: 3, firstTokens: 12, clearTokens: 5, minMs: 3000,
    mobs: [2156, 1734, 1685, 1623, 1708, 1651, 1658, 1917, 2022, 1768, 2087, 1649] },
  { id: 'hell', name: '地獄', minLv: 99, rec: 160, fee: 5000000, bonusDraws: 5, firstTokens: 15, clearTokens: 10, minMs: 4000, clearItems: [['blacksmith_blessing', 2]],
    mobs: [1779, 1719, 1871, 1751, 1650, 1874, 1832, 1647, 1646, 1648, 1956] },
];
/* 每天最多幾場，全帳號、四個難度合計（使用者 2027-01-02）。過了第 1 關才算一場。
   錢包 dojoRuns { day, n, won: { 難度: 1 } }；登入雲端時以伺服器為準 */
const DOJO_DAILY_RUNS = 20;
function dojoRunRow() { const r = wallet().dojoRuns; return r && r.day === gmtToday() ? r : { day: gmtToday(), n: 0, won: {} }; }
function dojoSetRuns(n, tierWon) {
  const r = dojoRunRow();
  wallet().dojoRuns = { day: r.day, n, won: Object.assign({}, r.won, tierWon ? { [tierWon]: 1 } : {}) };
  walletTouch();
}
// 獎品池（權重，T56 使用者 2026-11-14）：分難度，難度越高材料越高階；藥水減量；道館代幣各 5%
const DOJO_REWARD_POOLS = {
  easy: [
    { item: 'oridecon', qty: 3, w: 20 }, { item: 'elunium', qty: 3, w: 20 },
    { item: 'enriched_oridecon', qty: 1, w: 10 }, { item: 'enriched_elunium', qty: 1, w: 10 },
    { item: 'old_blue_box', qty: 1, w: 15 }, { item: 'yggdrasilberry', qty: 1, w: 10 },
    { item: 'seed_of_yggdrasil', qty: 1, w: 10 }, { item: DOJO_TOKEN, qty: 1, w: 5 },
  ],
  normal: [
    { item: 'enriched_oridecon', qty: 1, w: 20 }, { item: 'enriched_elunium', qty: 1, w: 20 },
    { item: 'oridecon', qty: 2, w: 15 }, { item: 'elunium', qty: 2, w: 15 },
    { item: 'old_blue_box', qty: 1, w: 15 }, { item: 'yggdrasilberry', qty: 1, w: 10 }, { item: DOJO_TOKEN, qty: 1, w: 5 },
  ],
  hard: [
    { item: 'bradium', qty: 1, w: 20 }, { item: 'carnium', qty: 1, w: 20 },
    { item: 'enriched_oridecon', qty: 1, w: 15 }, { item: 'enriched_elunium', qty: 1, w: 15 },
    { item: 'old_violet_box', qty: 1, w: 15 }, { item: 'yggdrasilberry', qty: 2, w: 10 }, { item: DOJO_TOKEN, qty: 1, w: 5 },
  ],
  hell: [
    { item: 'hd_bradium', qty: 1, w: 15 }, { item: 'hd_carnium', qty: 1, w: 15 },
    { item: 'bradium', qty: 2, w: 15 }, { item: 'carnium', qty: 2, w: 15 },
    { item: 'blacksmith_blessing', qty: 1, w: 10 }, { item: 'old_violet_box', qty: 1, w: 15 },
    { item: 'yggdrasilberry', qty: 2, w: 10 }, { item: DOJO_TOKEN, qty: 1, w: 5 },
  ],
};
function dojoRewardPool(tierId) { return DOJO_REWARD_POOLS[tierId] || DOJO_REWARD_POOLS.easy; }
// 代幣兌換：points＝商城點數（之後加高階裝備材料）
// 2026-11-18（使用者）：1 枚換 10 點 → 1 枚換 5 點（地獄全破一次 20 枚，原本等於 10 顆轉蛋太多）
const DOJO_SHOP = [
  { points: 5, price: 1 },
];
/* 代幣換商城點數每天最多 200 點，全帳號合計（使用者 2026-12-29：不限次數時一天能換到 8,000 點，其他來源做滿約 380）。沒換完的代幣留著。
   今天換了幾點記在錢包 dojoDay { day, n }。改數字要重產雲端規則（scripts/gen_cloud_rules.js） */
const DOJO_POINT_DAILY_CAP = 200;
function dojoPointsToday() { const d = wallet().dojoDay; return d && d.day === gmtToday() ? d.n || 0 : 0; }
function dojoPointsLeft() { return Math.max(0, DOJO_POINT_DAILY_CAP - dojoPointsToday()); }

if (typeof MAPS !== 'undefined' && !MAPS.some(m => m.id === DOJO_MAP)) {
  MAPS.push({ id: DOJO_MAP, imgId: 0, name: '道館', monsters: [], bg: 'map-city', lv: '', arena: true });
}
if (typeof ITEMS !== 'undefined' && !ITEMS[DOJO_TOKEN]) {
  ITEMS[DOJO_TOKEN] = { id: DOJO_TOKEN, imgId: 6418, name: '道館代幣', type: 'material', icon: '💰', weight: 0, sell: 0,
    desc: '道館抽獎偶爾抽到的代幣。在冒險者主城的道館館主那裡兌換商城點數。' };
}

function dojoTier(id) { return DOJO_TIERS.find(t => t.id === id) || null; }
function dojoBlockReason(tierId) {
  const t = dojoTier(tierId);
  if (!t) return '沒有這個難度。';
  if ((state.baseLevel || 1) < t.minLv) return `${t.name}要基本等級 ${t.minLv} 以上。`;
  if (dojoRunRow().n >= DOJO_DAILY_RUNS) return `今天的 ${DOJO_DAILY_RUNS} 場已經打完，明天再來。`;
  if ((state.gold || 0) < t.fee) return `入場費 ${t.fee.toLocaleString()}z，鋅幣不足。`;
  if (state.dojo || state.gmt || state.gvg || state.vDuel) return '正在進行其他挑戰。';
  if (state.bossChallenge || state.bossHunt) return '正在挑戰或討伐首領。';
  if (state.travel) return '趕路中，先停下來。';
  if (!(state.hp > 0)) return '倒下時不能報名。';
  return null;
}

/* 這個難度的 MVP 池（使用者指定名單） */
const _dojoPoolCache = {};   // 每幀的對話框都會查，掃整個 MONSTERS 只做一次
function dojoPool(t) {
  if (!_dojoPoolCache[t.id]) {
    const all = Object.values(MONSTERS);
    _dojoPoolCache[t.id] = t.mobs.map(img => all.find(m => m && m.imgId === img && m.isMvp && !m.isVirtual && m.hp > 0))
      .filter(Boolean);
  }
  return _dojoPoolCache[t.id].slice();
}
/* 這一場的 5 隻：每次進場才從池子不重複抽、順序隨機。種子存進 state.dojo，重新載入同一場不變 */
function dojoLineup(t, seed) {
  const rnd = vfoeRand(seed >>> 0);
  const left = dojoPool(t);
  const out = [];
  while (out.length < DOJO_FLOORS && left.length) out.push(left.splice(Math.floor(rnd() * left.length), 1)[0].id);
  return out;
}
function dojoFloorPlan(t, floor, seed) {
  const ids = dojoLineup(t, seed);
  return ids.length ? [ids[(floor - 1) % ids.length]] : [];
}

/* 道館戰鬥統計（使用者 2026-12-13：攻城那張結算表道館也要一份，每打完一關的王就跳一張）。
   跟攻城共用 js/actor_battle.js 的統計列（actorStatRow…）：我方每人造成／承受傷害、技能與藥水回復、被誰打倒；
   對手是每一關的王。傷害在 noteMonsterDamage／noteTakenDamage（js/engine.js）記，補血走 healStatScope。
   只放在記憶體：讀檔時道館本來就結束了 */
let _dojoStatB = null;
let dojoLastStats = null;
let _dojoFloorTimes = [];   // 這一場每關用時 [{ floor, ms, clear }]（使用者 2026-12-13），最後一張表列出全部
function dojoStatB() { return _dojoStatB; }
function dojoStatStart() {
  if (typeof actorStatRow !== 'function') { _dojoStatB = null; return; }
  const mates = (state.allies || []).filter(a => a && (typeof allyOnThisMap !== 'function' || allyOnThisMap(a)));
  const stats = [state].concat(mates).map(r => Object.assign(actorStatRow(r, 'mine'), { slot: r === state ? 'self' : String(r._slot) }));
  _dojoStatB = { stats, startAt: gameNow(), rowOf: dojoRowOf };
}
/* 同一個人換了物件（切回視窗時 resyncPartyAllies 從存檔重建隊友；讀檔重建主角）：照存檔格認人，並改指新物件。
   怪物（有 defId）不認——場上的王不會被換掉 */
function dojoRowOf(ref) {
  const B = _dojoStatB;
  if (!B || !ref || ref.defId) return null;
  const key = ref._slot != null ? String(ref._slot) : (ref === allyOwnerState() ? 'self' : null);
  const r = key && B.stats.find(x => x.side === 'mine' && x.slot === key);
  if (r) r.ref = ref;
  return r || null;
}
function dojoStatFoe(mon, floor) {
  if (!_dojoStatB) return;
  const src = String(mon.defId).replace(/^dojo_/, '');
  _dojoStatB.floor = floor;
  _dojoStatB.stats.push({ ref: mon, side: 'foe', name: (MONSTERS[src] || MONSTERS[mon.defId]).name, job: '',
    dmg: 0, taken: 0, heal: 0, potion: 0, downs: [], skills: {} });
}
function dojoStatDealt(mon, n) {
  const B = _dojoStatB;
  const t = B && actorStatOf(B, mon);
  if (!t) return;
  const a = actorStatOf(B, _allyActing || allyOwnerState());
  const label = actorStatHitLabel(_hitKind, _hitWhat);
  t.taken += n;
  t._last = { by: a ? a.name : '隊伍', what: label, row: a };
  if (!a) return;
  a.dmg += n;
  const k = actorStatSkill(a, label);
  k.dmg += n; k.hits++;
}
function dojoStatTaken(victim, dmg, mon, what) {
  const B = _dojoStatB;
  if (!B || !(dmg > 0)) return;
  const t = actorStatOf(B, victim), a = actorStatOf(B, mon);
  const label = what || '普攻';
  if (a) { a.dmg += dmg; const k = actorStatSkill(a, label); k.dmg += dmg; k.hits++; if (!(victim.hp > 0)) k.kills++; }
  if (!t) return;
  t.taken += dmg;
  if (!(victim.hp > 0)) t.downs.push({ by: a ? a.name : ((MONSTERS[mon && mon.defId] || {}).name || '敵人'), what: label });
}
// 這一關的王倒了：記給最後一下的人
function dojoStatFloorDown() {
  (_dojoStatB ? _dojoStatB.stats : []).forEach(r => {
    if (r.side !== 'foe' || r.downs.length || r.ref.hp > 0 || !r._last) return;
    r.downs.push({ by: r._last.by, what: r._last.what });
    if (r._last.row) actorStatSkill(r._last.row, r._last.what).kills++;
  });
}
/* 統計列整理成可以存、可以畫的樣子（首領戰也用，js/boss_fight.js bossStatEnd） */
function dojoStatRows() {
  const B = _dojoStatB;
  if (!B) return [];
  dojoStatFloorDown();
  const alive = r => r.side === 'foe' ? r.ref.hp > 0 : r.ref.hp > 0 && !r.ref._downed;
  return B.stats.map(r => ({
    side: r.side, name: r.name, job: r.job, jobId: r.ref.jobId, lv: r.ref.baseLevel, slot: r.ref === state ? Number(currentSlot) : r.ref._slot, npc: r.ref._npc, dmg: Math.round(r.dmg), taken: Math.round(r.taken),
    heal: Math.round(r.heal), potion: Math.round(r.potion), alive: alive(r), downs: r.downs.slice(),
    skills: Object.keys(r.skills).map(name => ({ name, dmg: Math.round(r.skills[name].dmg), hits: r.skills[name].hits,
      kills: r.skills[name].kills, heal: Math.round(r.skills[name].heal) })).sort((x, y) => (y.dmg + y.heal) - (x.dmg + x.heal)) }));
}
function dojoStatClear() { _dojoStatB = null; }
function dojoStatEnd(clear, why, tierName) {
  const B = _dojoStatB;
  if (!B) return null;
  const rows = dojoStatRows();
  _dojoStatB = null;
  const ms = Math.max(0, gameNow() - (B.startAt || gameNow()));
  if (B.floor === 1) _dojoFloorTimes = [];
  _dojoFloorTimes.push({ floor: B.floor, ms, clear: !!clear });
  const last = !clear || B.floor >= DOJO_FLOORS;   // 最後一關或中途結束：附上每關用時
  dojoLastStats = { kind: 'dojo', title: `道館（${tierName}）第 ${B.floor || '?'} 關`, win: !!clear, why: why || '', ms,
    floorTimes: last ? _dojoFloorTimes.slice() : null, rows };
  if (typeof showGvgStats === 'function') showGvgStats(dojoLastStats);
  return dojoLastStats;
}

/* 場上的怪是複製出來的（不給經驗、掉落、圖鑑），打完就清掉 */
function dojoSpawnFloor() {
  const d = state.dojo;
  const t = dojoTier(d.tier);
  const ids = dojoFloorPlan(t, d.floor, d.seed);
  const now = gameNow();
  state.monsters = []; state.bossCasts = [];
  ids.forEach((src, i) => {
    const id = 'dojo_' + src;
    if (!MONSTERS[id]) {
      MONSTERS[id] = Object.assign({}, MONSTERS[src], { id, exp: 0, jobExp: 0, drops: [], isVirtual: true, dojo: true });
      if (typeof MOB_MOVE !== 'undefined') MOB_MOVE[id] = Object.assign({}, MOB_MOVE[src] || {}, { aggressive: true });
      if (typeof bossPatternFor === 'function') BOSS_PATTERNS[id] = bossPatternFor(src);   // 道館複製體沿用本尊的官方技能輪替
    }
    const def = MONSTERS[id];
    state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
    state.monsters.push({ defId: id, hp: def.hp, maxHp: def.hp, id: state.monsterIdCounter, spawnedAt: now, d: 6 + (i % 3), a: -0.6 + (i % 5) * 0.3 });
    const boss = state.monsters[state.monsters.length - 1];
    dojoStatFoe(boss, d.floor);
    if (bossRule(boss) === 'official') {
      boss.eventPri = true;   // 自動選目標先打王，不然輸出都被一直補的小兵吃掉
      summonBossSlaves(def, boss);
    }
  });
  state.monster = state.monsters[0];
  logMsg(`🥋 道館第 ${d.floor}／${DOJO_FLOORS} 關：${ids.map(x => MONSTERS[x].name).join('、')}！`);
}

function dojoEnter(tierId) {
  const why = dojoBlockReason(tierId);
  if (why) { logMsg('⚠️ ' + why); return false; }
  const t = dojoTier(tierId);
  const now = gameNow();
  if (!changeMap(DOJO_MAP, { party: true })) return false;
  if (typeof playMapMusic === 'function') playMapMusic();   // changeMap 不換配樂（攻城同一做法）
  state.gold -= t.fee;
  const seed = (Math.floor(rng() * 4294967295) >>> 0) || 1;
  // phase：talk 等玩家按挑戰、fight 戰鬥中（reward 是舊版等領獎，讀到就照領）
  state.dojo = { tier: t.id, floor: 0, cleared: 0, claimed: 0, seed, startAt: now, phase: 'talk' };
  logMsg(`🥋 進入道館（${t.name}），按「挑戰」開始第 1 關。`);
  saveGame();
  return true;
}
/* 下一關的王（還沒開打時給介紹視窗用） */
function dojoNextMobId() {
  const d = state.dojo;
  if (!d || d.phase !== 'talk') return null;
  return dojoFloorPlan(dojoTier(d.tier), d.floor + 1, d.seed)[0] || null;
}
/* 挑戰鈕：開始下一關 */
function dojoNextFloor() {
  const d = state.dojo;
  if (!d || d.phase !== 'talk' || !(state.hp > 0)) return false;
  d.floor++;
  d.phase = 'fight';
  dojoStatStart();   // 每一關一張表
  dojoSpawnFloor();
  return true;
}
/* 過一關：發這一關的獎勵；最後一關發完結算回城 */
function dojoClaimFloor() {
  const d = state.dojo;
  if (!d || d.phase !== 'reward') return false;
  d.claimed = d.floor;
  const tier = d.tier, floor = d.floor;
  if (floor >= DOJO_FLOORS) dojoFinish(true); else d.phase = 'talk';
  dojoGrant(tier, floor);
  saveGame();
  return true;
}
/* 抽獎、發獎、記場次。登入雲端時 js/shop_ledger.js 換成由伺服器抽，規則要一樣（world-chat src/shop-core.ts dojofloor） */
function dojoGrant(tier, floor) {
  const t = dojoTier(tier), clear = floor >= DOJO_FLOORS, row = dojoRunRow(), first = clear && !row.won[tier], got = {};
  const add = (id, n) => { got[id] = (got[id] || 0) + n; };
  for (let i = 0; i < (clear ? 1 + t.bonusDraws : 1); i++) { const e = dojoDraw(tier); add(e.item, e.qty); }
  if (clear) { add(DOJO_TOKEN, first ? t.firstTokens : t.clearTokens); (t.clearItems || []).forEach(([id, n]) => add(id, n)); }
  Object.entries(got).forEach(([id, n]) => { if (ITEMS[id]) addItem(id, n, 'dojo'); });
  dojoGranted({ tier, floor, clear, first, runs: row.n + (floor === 1 ? 1 : 0) }, got);
}
function dojoGranted(info, got) {
  const t = dojoTier(info.tier), list = Object.entries(got).map(([id, n]) => `${ITEMS[id] ? ITEMS[id].name : id} ×${n}`).join('、');
  dojoSetRuns(info.runs, info.clear ? info.tier : null);
  logMsg(info.clear ? `🏆 道館（${t.name}）全破${info.first ? '（今天第一次）' : ''}！獲得：${list}。` : `🎁 第 ${info.floor} 關獎勵：${list}`, 'loot');
  dojoNotify(info.clear ? `🏆 道館（${t.name}）全破！` : `✅ 第 ${info.floor} 關通過！`, `🎁 ${list}`);
}
function dojoDraw(tierId) {
  const pool = dojoRewardPool(tierId || (state.dojo && state.dojo.tier));
  const total = pool.reduce((a, e) => a + e.w, 0);
  let r = rng() * total;
  for (const e of pool) { r -= e.w; if (r < 0) return e; }
  return pool[0];
}
function dojoClearMonsters() {
  state.monsters = (state.monsters || []).filter(m => !m.slaveOf && !(MONSTERS[m.defId] && MONSTERS[m.defId].dojo));
  state.monster = state.monsters[0] || null;
  state.bossCasts = [];
}
/* 彈窗（ui.js 有 showDojoToast 才跳；測試環境沒有就略過） */
function dojoNotify(title, body) {
  if (typeof showDojoToast === 'function') showDojoToast(title, body);
}
// 結束回城。獎勵在過關時就發了（dojoGrant）
function dojoFinish(clear, why) {
  const d = state.dojo;
  if (!d) return;
  if (d.wb) return wbFinish(why || '中斷');
  state.dojo = null;
  const t = dojoTier(d.tier);
  dojoStatFloorDown();
  dojoClearMonsters();
  state.dojoLast = { tier: t.id, cleared: d.cleared, clear: !!clear, at: gameNow() };
  if (clear) state.dojoBest = Object.assign({}, state.dojoBest, { [t.id]: true });
  dojoStatEnd(false, why || '中斷', t.name);   // 打到一半結束才有（打完的那關已經在過關時跳過）
  if (!clear) {
    logMsg(`🥋 道館（${t.name}）結束（${why || '中斷'}）：過了 ${d.cleared} 關。`, 'loot');
    if (why !== '放棄') dojoNotify(`🥋 道館結束（${why || '中斷'}）`, `過了 ${d.cleared} 關`);
  }
  if (state.mapId === DOJO_MAP) { changeMap(DOJO_TOWN, { party: true }); if (typeof playMapMusic === 'function') playMapMusic(); }
  if (!(state.hp > 0)) {   // 全隊倒下：抬回城、全隊補滿（比照 onPlayerDown）
    state.deaths = (state.deaths || 0) + 1;
    if (typeof reviveAlliesInTown === 'function') reviveAlliesInTown();
    state.hp = state.maxHp; state.sp = state.maxSp;
    state.lastAttackTime = gameNow();
  }
  saveGame();
}
function dojoAbandon() { if (state.dojo) dojoFinish(false, '放棄'); }
// n：兌換幾份（Infinity＝代幣換光）
function dojoBuy(idx, n) {
  const e = DOJO_SHOP[idx];
  if (!e) return false;
  if (getItemQty(DOJO_TOKEN) < e.price) { logMsg(`⚠️ 道館代幣不足，需要 ${e.price} 枚。`); return false; }
  const room = e.points ? Math.floor(dojoPointsLeft() / e.points) : Infinity;
  if (room < 1) { logMsg(`⚠️ 今天的代幣已經換滿 ${DOJO_POINT_DAILY_CAP} 點，明天再來。`); return false; }
  const k = Math.max(1, Math.min(n || 1, room, Math.floor(getItemQty(DOJO_TOKEN) / e.price)));
  removeItem(DOJO_TOKEN, e.price * k);
  if (e.points) { wallet().dojoDay = { day: gmtToday(), n: dojoPointsToday() + e.points * k }; addCashPoints(e.points * k, 'dojo'); }
  if (e.item) addItem(e.item, (e.qty || 1) * k, 'dojo');
  logMsg(`💰 用 ${e.price * k} 枚道館代幣換到了 ${e.points ? e.points * k + ' 商城點數' : ITEMS[e.item].name + ' ×' + (e.qty || 1) * k}。`, 'loot');
  saveGame();
  return true;
}

/* 每拍（tickBossFight 呼叫） */
function tickDojo(now) {
  const d = state && state.dojo;
  if (!d) return;
  if (d.wb) return tickWorldBoss(now);   // 世界首領（js/world_boss.js）
  if (state.mapId !== DOJO_MAP) return dojoFinish(false, '離開了道館');
  if (!(state.hp > 0) && !allyAliveList().length) return dojoFinish(false, '全隊倒下');
  if (d.phase === 'reward') { dojoClaimFloor(); return; }   // 舊版停在等領獎：直接發
  if (d.phase !== 'fight') return;
  const left = (state.monsters || []).filter(m => MONSTERS[m.defId] && MONSTERS[m.defId].dojo && m.hp > 0);
  if (left.length) {
    left.forEach(m => { if (bossRule(m) === 'official') tickBossSlaveRecall(m, now); });
    return;
  }
  d.cleared = d.floor;
  d.phase = 'reward';
  logMsg(`✅ 第 ${d.floor} 關通過！`);
  dojoStatEnd(true, '', (dojoTier(d.tier) || {}).name || '');
  dojoClearMonsters();
  dojoClaimFloor();   // 獎勵直接發（最後一關會順便結算回城）
}

/* 主角倒下（onPlayerDown 先問這裡）：隊友還站著就留在場上繼續打 */
// 無盡之塔（js/endless_tower.js）倒下時也走這一套
function dojoWiped() { if (state.dojo) dojoFinish(false, '全隊倒下'); else towerLeave('全隊倒下，被送出了塔。', '全隊倒下'); }
function dojoOnPlayerDown() {
  state.hp = 0;
  const d = state.dojo || state.tower;
  if (!allyAliveList().length) { dojoWiped(); return true; }
  if (d.downAt) return true;   // 已經倒著（紅圈又打到一次）不重算 15 秒
  d.downAt = gameNow();
  if (state.casting) interruptCast('倒地');
  logMsg(`💀 你倒下了！隊友會用復活術扶你；沒人會的話，撐過 ${DOJO_REVIVE_WAIT_MS / 1000} 秒用天地樹葉子扶。`);
  return true;
}
/* 撐過 15 秒的保底：沒勾自動施放的隊友也會放復活術（照樣要詠唱）；沒人會就用背包裡的天地樹葉子（HP 50%） */
function allyRevivePlayer() {
  if (typeof reviveBlocked === 'function' && reviveBlocked()) return false;
  const team = allyAliveList(), res = findSkillAnywhere('all_resurrection');
  const casters = team.filter(a => withAlly(a, () => {
    const lv = skillLv('all_resurrection');
    return lv && state.sp >= skillSpCost(res, lv) && sageCanPay(res.costItems, 1);
  }));
  casters.forEach(a => { if (!(state.hp > 0)) withAlly(a, () => castSkill('all_resurrection')); });
  if (state.hp > 0) return true;
  if (casters.length && !casters.every(a => withAlly(a, playerSilenced))) return false;   // 正在詠唱或等延遲
  const a = team[0];
  if (a && getItemQty(ALLY_REVIVE_ITEM) > 0) {
    removeItem(ALLY_REVIVE_ITEM, 1);
    raiseOwner(50);
    logMsg(`🍃 ${a._allyName} 用${ITEMS[ALLY_REVIVE_ITEM].name}扶起了你（HP 50%）。`);
    return true;
  }
  return false;
}
/* 主角躺著、隊友繼續打的一拍（道館、塔、野外等人扶共用） */
function partyFightOnTick(now, on) {
  // 毒、出血、地面技能、隊友異常照跳；怪物攻速吃增減益（盤查 G6）
  if (now - (state._lastSlowTick || 0) >= 1000) { state._lastSlowTick = now; tickAllyRegen(); combatDotTick(); alliesTick(); }
  tickSongDrainAll();
  const dt = Math.min(1000, now - (state._lastMoveTick || now));
  state._lastMoveTick = now;
  tickGroundUnits(now);
  tickMonsterMovement(dt, now);
  tickAllyFormation(dt);
  tickBossFight(dt, now);
  if (!on()) return;
  alliesCastTick(now);
  downedMonstersAttack(now);
}
/* 主角倒下時的每拍（gameTick 的倒地分支）：隊友、怪物、王的紅圈照跑，撐過 15 秒試著扶主角 */
function dojoDownedTick() {
  const now = gameNow();
  const d = state.dojo || state.tower, on = () => !!state.dojo || towerInside();
  if (!allyAliveList().length) return dojoWiped();
  // 撐過 15 秒：保底先扶（排在攻擊技前面，不然延遲一過就被搶走）
  if (now - (d.downAt || now) >= DOJO_REVIVE_WAIT_MS && allyRevivePlayer()) return;
  partyFightOnTick(now, on);
}
// 讀檔：道館中斷就照打完的關數抽
function dojoOnLoad() {
  if (state.dojo) {
    const d = state.dojo;
    const t = dojoTier(d.tier);
    state.dojo = null;
    if (d.wb && d.back && state.mapId === DOJO_MAP) { state.mapId = d.back; state.monsters = []; state.monster = null; clearGround(); }
    for (let i = 0; t && i < (d.cleared || 0) - (d.claimed || 0); i++) { const e = dojoDraw(t.id); if (ITEMS[e.item]) addItem(e.item, e.qty, 'dojo'); }
  }
  if (state.mapId === DOJO_MAP) { state.mapId = DOJO_TOWN; state.monsters = []; state.monster = null; clearGround(); }
}
