/* 米德加爾特保衛戰：規則與數值（不碰畫面，模擬工具也用這份）。
   座標用「格」，場地 14 × 9。怪沿著彎路走到城門；角色放在路邊的塔位：
   遠程留在塔位上（打不到），近戰走到路上攔怪，倒下後過幾秒自己回來。 */
(function (G) {
'use strict';
const MW = 14, MH = 9, STEP = .1, WAVES = 20, GATE = 20, DT = 0.05;
const WAVE_GAP = 30;            // 每波間隔（秒），提早清完可以按「下一波」
const RALLY = 2.2, REVIVE = 12;   // 近戰站位離塔位最遠幾格、倒下幾秒回來
const FULL_HITS = 6;            // 範圍招式前 6 隻吃滿，其餘 35%
const START_GOLD = 500, SELL = 0.6;

/* 六個基礎職業。range＝射程（格）；melee＝上路攔怪；block＝同時攔幾隻；arm＝減傷；cleave＝一刀砍幾隻 */
const ROOT = {
  swordsman: { cost: 100, hp: 560, atk: 27, iv: 1.0, range: .95, block: 5, arm: .25, cleave: 3, melee: 1, role: '上路攔最多怪' },
  archer: { cost: 120, hp: 200, atk: 23, iv: .7, range: 3.1, cleave: 1, proj: 'arrow', role: '射程最長，打單體' },
  mage: { cost: 150, hp: 170, atk: 25, iv: 1.8, range: 2.6, magic: true, splash: .7, proj: 'bolt', role: '範圍魔法，出手慢' },
  acolyte: { cost: 120, hp: 300, atk: 18, iv: 1.2, range: 2.3, holy: true, magic: true, cleave: 1, proj: 'holy', role: '幫路上隊友補血' },
  thief: { cost: 100, hp: 330, atk: 26, iv: .45, range: .95, block: 2, arm: .1, dodge: .35, poison: true, cleave: 1, melee: 1, role: '上路，出手快帶毒' },
  merchant: { cost: 80, hp: 380, atk: 20, iv: 1.1, range: .95, block: 3, arm: .1, cleave: 1, income: 3, melee: 1, role: '上路，固定賺鋅幣' },
};
// 階：1 一轉、2 二轉、3 進階二轉、4 三轉、5 玩家自己的角色
const TIER = [null,
  { atk: 1, hp: 1, inc: 1 },
  { cost: 250, atk: 2.9, hp: 2.2, inc: 2.4 },
  { cost: 600, atk: 7, hp: 4.4, inc: 5 },
  { cost: 1500, atk: 17, hp: 9, inc: 10 },
  { cost: 0, atk: 37, hp: 22, inc: 16 }];
const TIER_NAME = ['', '一轉', '二轉', '進階二轉', '三轉', '你的角色'];

/* 招式。s 形狀：one 單體、aoe 目標周圍、line 整排往前、self 自己周圍、heal 補血
   m 倍率（乘攻擊力）、cd 冷卻秒、r 半徑（格）、stun 暈、slow 緩、push 擊退、burn 持續傷害、mag 魔法、holy 聖屬性 */
const SK = {
  sm_bash: { s: 'one', m: 3.4, cd: 4, stun: .8 },
  kn_bowlingbash: { s: 'aoe', m: 2.4, cd: 5, r: 1.0, push: .5 },
  lk_spiralpierce: { s: 'one', m: 6, cd: 6, stun: 1 },
  rk_dragonbreath: { s: 'line', m: 2.8, cd: 7, r: 3, burn: 1 },
  cr_grandcross: { s: 'self', m: 1.8, cd: 6, r: 1.6, mag: 1, holy: 1 },
  pa_shieldchain: { s: 'one', m: 4.5, cd: 5, stun: 1 },
  lg_earthdrive: { s: 'self', m: 2.4, cd: 7, r: 2, slow: 2 },
  ac_double: { s: 'one', m: 2.6, cd: 2.5 },
  ht_blitzbeat: { s: 'aoe', m: 2.4, cd: 5, r: .9 },
  sn_sharpshooting: { s: 'line', m: 2.6, cd: 6, r: 4 },
  ra_arrowstorm: { s: 'aoe', m: 2.6, cd: 6, r: 1.5 },
  ba_musicalstrike: { s: 'one', m: 3, cd: 3.5 },
  cg_arrowvulcan: { s: 'one', m: 6, cd: 6 },
  wm_severe_rainstorm: { s: 'aoe', m: 2.4, cd: 7, r: 1.6, slow: 1.5 },
  dc_throwarrow: { s: 'one', m: 3, cd: 3.5 },
  wm_reverberation: { s: 'aoe', m: 2.2, cd: 6, r: 1.4, stun: .8, mag: 1 },
  mg_fireball: { s: 'aoe', m: 1.8, cd: 5, r: 1.1, mag: 1, burn: .5 },
  wz_stormgust: { s: 'aoe', m: 2.1, cd: 9, r: 1.7, mag: 1, slow: 3 },
  wz_meteor: { s: 'aoe', m: 2.7, cd: 9, r: 1.5, mag: 1, stun: .8 },
  wl_comet: { s: 'aoe', m: 3.6, cd: 12, r: 2.1, mag: 1, burn: 1 },
  wz_heavendrive: { s: 'aoe', m: 2, cd: 5, r: 1.2, mag: 1 },
  mg_firebolt: { s: 'one', m: 6, cd: 5, mag: 1 },
  so_diamonddust: { s: 'aoe', m: 2.8, cd: 8, r: 1.8, mag: 1, slow: 3 },
  al_heal: { s: 'heal', m: 7, cd: 3, r: 2.3 },
  pr_sanctuary: { s: 'heal', m: 4, cd: 7, r: 1.8, all: 1, zone: 1 },
  pr_magnus: { s: 'aoe', m: 3.4, cd: 8, r: 1.7, mag: 1, holy: 1 },
  ab_adoramus: { s: 'aoe', m: 5, cd: 6, r: 1.3, mag: 1, holy: 1, slow: 2 },
  mo_investigate: { s: 'one', m: 6, cd: 4.5, pierce: 1 },
  ch_palmstrike: { s: 'aoe', m: 4, cd: 5, r: .9, push: 1.2 },
  sr_tigercannon: { s: 'aoe', m: 6.5, cd: 8, r: 1.4 },
  tf_poison: { s: 'one', m: 2.6, cd: 4, burn: 2 },
  as_sonicblow: { s: 'one', m: 7, cd: 5 },
  asc_meteorassault: { s: 'self', m: 3, cd: 6, r: 1.5, stun: .8 },
  gc_crossimpact: { s: 'aoe', m: 4.2, cd: 5, r: 1.1 },
  rg_backstap: { s: 'one', m: 6, cd: 5 },
  as_grimtooth: { s: 'line', m: 2.4, cd: 5, r: 2.8 },
  sc_fatalmenace: { s: 'self', m: 3.8, cd: 6, r: 1.6, slow: 2 },
  mc_mammonite: { s: 'one', m: 4, cd: 4, coin: 2 },
  bs_hammerfall: { s: 'aoe', m: 1.6, cd: 7, r: 1.5, stun: 1.8 },
  ws_carttermination: { s: 'one', m: 7, cd: 5, coin: 6 },
  nc_axetornado: { s: 'self', m: 3.6, cd: 5, r: 1.8 },
  am_demonstration: { s: 'aoe', m: 1.7, cd: 5, r: 1.1, burn: 1.5 },
  am_acidterror: { s: 'one', m: 6, cd: 5, pierce: 1 },
  gn_cartcannon: { s: 'line', m: 3.2, cd: 6, r: 3 },
};
/* 每個職業自己的那一招（進化時保留前面學過的）；aura：bard 附近出手加快、dancer 附近的怪變慢 */
const JOB = {
  swordsman: 'sm_bash', knight: 'kn_bowlingbash', lordknight: 'lk_spiralpierce', runeknight: 'rk_dragonbreath', crusader: 'cr_grandcross', paladin: 'pa_shieldchain', royalguard: 'lg_earthdrive',
  archer: 'ac_double', hunter: 'ht_blitzbeat', sniper: 'sn_sharpshooting', ranger: 'ra_arrowstorm', bard: 'ba_musicalstrike', clown: 'cg_arrowvulcan', minstrel: 'wm_severe_rainstorm', dancer: 'dc_throwarrow', gypsy: 'cg_arrowvulcan', wanderer: 'wm_reverberation',
  mage: 'mg_fireball', wizard: 'wz_stormgust', highwizard: 'wz_meteor', warlock: 'wl_comet', sage: 'wz_heavendrive', professor: 'mg_firebolt', sorcerer: 'so_diamonddust',
  acolyte: 'al_heal', priest: 'pr_sanctuary', highpriest: 'pr_magnus', archbishop: 'ab_adoramus', monk: 'mo_investigate', champion: 'ch_palmstrike', sura: 'sr_tigercannon',
  thief: 'tf_poison', assassin: 'as_sonicblow', assassincross: 'asc_meteorassault', guillotinecross: 'gc_crossimpact', rogue: 'rg_backstap', stalker: 'as_grimtooth', shadowchaser: 'sc_fatalmenace',
  merchant: 'mc_mammonite', blacksmith: 'bs_hammerfall', whitesmith: 'ws_carttermination', mechanic: 'nc_axetornado', alchemist: 'am_demonstration', creator: 'am_acidterror', geneticist: 'gn_cartcannon',
};
const BRANCH = {
  knight: { atk: 1.2, note: '攻擊型：打一片並擊退' }, crusader: { hp: 1.45, block: 3, note: '防守型：更耐打、多攔 3 隻' },
  hunter: { atk: 1.15, note: '傷害型：範圍與貫穿' }, bard: { atk: .8, aura: 'haste', note: '附近隊友出手快 20%' }, dancer: { atk: .8, aura: 'slow', note: '附近的怪走慢 30%' },
  wizard: { note: '大範圍、會冰凍減速' }, sage: { atk: 1.15, iv: .8, note: '出手較快、單體也強' },
  priest: { note: '範圍補血、驅魔' }, monk: { atk: 2, hp: 1.6, melee: 1, block: 3, note: '改成上路打近戰' },
  assassin: { atk: 1.2, note: '單體爆發' }, rogue: { hp: 1.25, block: 1, note: '較耐打、能貫穿一直線' },
  blacksmith: { hp: 1.25, block: 1, note: '會震暈一片' }, alchemist: { atk: 1.2, note: '火焰持續傷害、貫穿一直線' },
};

/* 怪物。k 類型：swarm 量多血少、fast 跑得快、armor 物理減半、mres 魔法減半、ghost 物理只剩四成、undead 怕聖屬性與補血、shoot 會射路上的隊友 */
const MOB = {
  poring: {}, lunatic: { k: 'fast' }, fabre: { k: 'swarm' }, drops: {}, rocker: {}, condor: { k: 'fast' }, spore: {}, poporing: { k: 'mres' },
  zombie: { k: 'undead' }, skeleton: { k: 'undead' }, farmiliar: { k: 'fast' }, archer_skeleton: { k: 'undead', shoot: 1 }, bon_gun: { k: 'undead' }, whisper: { k: 'ghost' },
  ork_warrior: {}, orc_lady: { k: 'fast' }, orc_archer: { shoot: 1 }, coco: { k: 'swarm' }, mummy: { k: 'undead' },
  raydric: { k: 'armor' }, evil_druid: { k: 'undead', shoot: 1 }, wraith: { k: 'undead' }, mini_demon: { k: 'swarm' }, baphomet_: { k: 'fast' }, khalitzburg: { k: 'armor' }, bloody_knight: { k: 'mres' },
};
const KIND = {
  swarm: { hp: .5, n: 1.8, spd: 1.1, name: '數量多' }, fast: { hp: .7, n: 1, spd: 1.65, name: '跑得快' }, armor: { hp: 1.35, n: .7, spd: .85, name: '物理傷害減半' },
  mres: { hp: 1.1, n: .9, spd: 1, name: '魔法傷害減半' }, ghost: { hp: .8, n: .8, spd: 1, name: '物理傷害剩四成' }, undead: { hp: 1.1, n: 1, spd: .85, name: '怕聖屬性' },
};
const BOSS = { 5: 'golden_bug', 10: 'moonlight', 15: 'ork_hero', 20: 'baphomet' };
const EXTRA_BOSS = { 10: 'osiris', 15: 'orc_lord', 20: 'dark_lord' };   // 惡夢多一隻
const STAGE = [   // 每 5 波換一批怪與場景
  { name: '普隆德拉原野', mobs: [['poring', 'drops'], ['lunatic', 'fabre'], ['rocker', 'spore'], ['condor', 'fabre', 'poporing'], ['rocker', 'poporing', 'lunatic']] },
  { name: '斐揚洞窟', mobs: [['zombie', 'farmiliar'], ['skeleton', 'zombie'], ['archer_skeleton', 'skeleton'], ['bon_gun', 'farmiliar', 'whisper'], ['skeleton', 'archer_skeleton', 'whisper']] },
  { name: '獸人村莊', mobs: [['ork_warrior', 'coco'], ['orc_lady', 'ork_warrior'], ['orc_archer', 'ork_warrior', 'coco'], ['mummy', 'orc_lady', 'orc_archer'], ['ork_warrior', 'orc_lady', 'orc_archer']] },
  { name: '古城克雷斯特漢姆', mobs: [['raydric', 'mini_demon'], ['wraith', 'evil_druid'], ['khalitzburg', 'baphomet_', 'mini_demon'], ['bloody_knight', 'raydric', 'evil_druid'], ['baphomet_', 'khalitzburg', 'wraith', 'mini_demon']] },
];
const MOB_IDS = [...new Set([...Object.keys(MOB), ...Object.values(BOSS), ...Object.values(EXTRA_BOSS)])];
const DIFF = {
  easy: { name: '簡單', hp: 1.0, atk: 0.75, n: .8, gold: 1.1, note: '怪少又弱，剛轉職也能玩' },
  normal: { name: '普通', hp: 2.1, atk: 1.15, n: 1, gold: 1, note: '標準 20 波' },
  hard: { name: '困難', hp: 2.9, atk: 1.6, n: 1.2, gold: 1, minions: 1, note: '怪更多，首領帶小兵' },
  hell: { name: '惡夢', hp: 3, atk: 1.6, n: 1.25, gold: 1, minions: 1, mix: 1, twin: 1, note: '混種怪潮、首領成對，幾乎要叫出自己的角色' },
};
const BASE_HP = n => 26 * Math.pow(1.24, n - 1) * (1 + n * .04);
const BASE_ATK = n => 6 * Math.pow(1.18, n - 1);
const COUNT = n => 14 + n * 5;
const KILL_GOLD = n => 5.5 + n * 1.6;

/* 場地：路線的轉折點（最後一點是城門）。直立螢幕把 x、y 對調就好，距離不變 */
const MAPS = {
  field: { name: '普隆德拉近郊', note: '一條彎路', hp: 1, spots: 13, theme: 0, paths: [[[14.7, 1.4], [11.6, 1.4], [10.2, 2.4], [10.4, 4], [12, 5], [11.8, 6.9], [10, 7.6], [7.7, 7.1], [6.9, 5.4], [7.5, 3.4], [6.6, 1.6], [4.6, 1.5], [3.4, 3], [3.9, 5], [3, 6.8], [.7, 6.9]]] },
  fork: { name: '斐揚岔路', note: '兩個入口，中途會合', hp: .95, spots: 14, theme: 1, paths: [
    [[14.7, 1.5], [12, 1.5], [10.6, 2.6], [8.9, 2.2], [7.6, 1.5], [6.2, 2.5], [6.4, 4.4], [5, 5.4], [3.2, 4.6], [2.4, 2.9], [.7, 2.4]],
    [[14.7, 7.4], [12.4, 7.5], [11, 6.3], [9.6, 5.6], [8.5, 6.7], [7, 7.4], [6, 6.6], [5, 5.4], [3.2, 4.6], [2.4, 2.9], [.7, 2.4]]] },
  ring: { name: '獸人圍城', note: '左右包抄，路最多', hp: .9, spots: 16, theme: 2, paths: [
    [[14.7, 4.5], [12.8, 4.5], [11.6, 3], [9.6, 1.5], [6.6, 1.4], [4.4, 1.8], [3.4, 3.4], [2.2, 4.5], [.7, 4.5]],
    [[14.7, 4.5], [12.8, 4.5], [11.6, 6.1], [9.6, 7.5], [6.6, 7.6], [4.4, 7.2], [3.4, 5.6], [2.2, 4.5], [.7, 4.5]],
    [[14.7, 4.5], [12.8, 4.5], [10.6, 4.4], [8.6, 4.7], [6.8, 4.3], [5, 4.5], [3.4, 4.5], [.7, 4.5]]] },
};
/* 轉折點 → 每 0.1 格一點的平滑路線 */
function smooth(pts) {
  const raw = [], n = pts.length, P = i => pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 40; k++) { const t = k / 40, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2); raw.push([0, 1].map(q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t))); }
  raw.push(pts[n - 1]); const out = [raw[0]]; let left = STEP;
  for (let i = 1; i < raw.length; i++) { let [ax, ay] = raw[i - 1]; const [bx, by] = raw[i]; let d = Math.hypot(bx - ax, by - ay); while (d >= left) { ax += (bx - ax) * left / d; ay += (by - ay) * left / d; d -= left; out.push([ax, ay]); left = STEP; } left -= d; }
  return out;
}
const cache = {};
function mapOf(id) {
  if (cache[id]) return cache[id];
  const M = MAPS[id], paths = M.paths.map(smooth), all = paths.flat(), D2 = (x, y) => { let b = 99; for (const p of all) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < b) b = d; } return b; };
  // 塔位：貼著路邊、看得到最多路的位置，彼此至少隔 1.45 格
  const cand = [], uniq = [...new Map(all.map(p => [p[0].toFixed(1) + p[1].toFixed(1), p])).values()];
  for (let y = .95; y <= MH - .5; y += .15) for (let x = 1.7; x <= MW - .8; x += .15) { const d = D2(x, y); if (d >= .92 && d <= 1.12) cand.push({ x, y, v: uniq.filter(p => Math.hypot(p[0] - x, p[1] - y) < 2.4).length }); }
  const spots = []; while (spots.length < M.spots && cand.length) { let b = null, bs = -1; for (const c of cand) { let q = c.v; for (const o of spots) { const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < 1.45) { q = -1; break; } if (d < 2.6) q *= .62 + d * .12; } if (q > bs) { bs = q; b = c; } } if (!b || bs < 0) break; spots.push({ x: b.x, y: b.y, v: b.v }); }
  spots.forEach((o, i) => { o.i = i; let b = 99; for (const p of all) { const d = Math.hypot(p[0] - o.x, p[1] - o.y); if (d < b) { b = d; o.rx = p[0]; o.ry = p[1]; } } });
  const end = paths[0][paths[0].length - 1];
  return cache[id] = { id, ...M, paths, spots, dist: D2, gate: { x: end[0], y: end[1] } };
}

function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* 這一波有哪些怪（畫面預告與出怪共用） */
function wavePlan(n, diff) {
  const D = DIFF[diff], st = STAGE[Math.floor((n - 1) / 5)];
  let ids = st.mobs[(n - 1) % 5].slice();
  if (D.mix) { const o = STAGE[Math.floor((n - 1) / 5)].mobs[n % 5]; ids = [...new Set(ids.concat(o))]; }
  const list = ids.map((id, i) => { const K = KIND[MOB[id].k] || { n: 1 }; return { id, n: Math.max(1, Math.round(COUNT(n) * D.n * K.n / ids.length * (i ? 1 : 1.15))) }; });
  const boss = BOSS[n] ? [BOSS[n]].concat(D.twin && EXTRA_BOSS[n] ? [EXTRA_BOSS[n]] : []) : [];
  return { n, stage: st.name, stageNo: Math.floor((n - 1) / 5), list, boss };
}

function create(opt) {
  const D = DIFF[opt.diff || 'normal'], r = rng(opt.seed || 1), map = mapOf(opt.map || 'field');
  const g = { diff: opt.diff || 'normal', map, t: 0, gold: START_GOLD * D.gold, gate: GATE, wave: 0, nextAt: 15, queue: [], units: [], mobs: [], ev: [], over: null, kills: 0, leaks: 0, uid: 1, heroes: (opt.heroes || []).map(h => ({ ...h, used: false })), dmg: {}, earned: 0, r };
  const at = i => g.units.find(u => u.spot.i === i);
  const say = (k, o) => { if (!opt.quiet) g.ev.push({ k, ...o }); };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function stat(u) {
    const R = ROOT[u.root], T = TIER[u.tier], B = u.branch ? BRANCH[u.branch] : {}, h = u.hero;
    u.atk = R.atk * T.atk * (B.atk || 1) * (h ? h.pow : 1);
    u.maxHp = Math.round(R.hp * T.hp * (B.hp || 1) * (h ? h.hpk : 1));
    const melee = !!(R.melee || B.melee); if (melee && !u.melee) { u.x = u.spot.x; u.y = u.spot.y; }
    u.melee = melee; u.iv = R.iv * (B.iv || 1); u.range = melee ? .95 : R.range + (u.tier >= 4 ? .4 : u.tier >= 3 ? .2 : 0);
    u.block = melee ? (R.block || 0) + (B.block || 0) + (u.tier >= 4 ? 2 : u.tier >= 3 ? 1 : 0) : 0;
    u.arm = R.arm || 0; u.magic = !!R.magic && !melee; u.aura = B.aura || null; u.income = (R.income || 0) * T.inc; u.dodge = R.dodge || 0;
    u.cleave = (R.cleave || 1) + (melee && u.tier >= 3 ? 1 : 0) + (B.melee ? 1 : 0); u.splash = R.splash || 0; u.poison = R.poison; u.holy = R.holy; u.proj = melee ? null : R.proj || null;
    // 自己的角色：自己的招式優先，前面學的也留著
    if (h) u.skills = h.skills.map(s => ({ ...s, m: s.m * 1.3, left: .5 })).concat(u.skills.filter(s => !h.skills.some(q => q.id === s.id)));
  }
  const learn = (u, job) => { const id = JOB[job]; if (id && !u.skills.some(s => s.id === id)) u.skills.push({ id, ...SK[id], left: 1 }); };

  g.place = (root, i) => {
    const R = ROOT[root], spot = map.spots[i];
    if (g.over || !R || !spot || at(i) || g.gold < R.cost) return null;
    g.gold -= R.cost;
    const u = { id: g.uid++, root, job: root, tier: 1, spot, x: spot.x, y: spot.y, rx: spot.rx, ry: spot.ry, cd: .3, busy: 0, skills: [], spent: R.cost, load: 0, act: 'idle', actT: g.t, face: 1 };
    learn(u, root); stat(u); u.hp = u.maxHp; g.units.push(u); say('place', { u }); return u;
  };
  /* 近戰的站位：塔位 2 格內的路上任一點 */
  g.rally = (u, x, y) => {
    if (!u.melee) return false; let b = null, bd = .9;
    for (const p of map.paths) for (const q of p) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd && Math.hypot(q[0] - u.spot.x, q[1] - u.spot.y) <= RALLY) { bd = d; b = q; } }
    if (!b) return false; u.rx = b[0]; u.ry = b[1]; free(u); return true;
  };
  /* 可以進化成什麼：[{ job, cost, note }] 或 [{ hero, cost }] */
  g.options = u => {
    if (u.tier >= 5) return [];
    if (u.tier === 4) return g.heroes.filter(h => !h.used && (h.root === u.root || h.root === 'any')).map(h => ({ hero: h, cost: h.cost, name: h.name, note: `Lv ${h.lv}` }));
    return Object.keys(opt.jobs).filter(j => opt.jobs[j].from === u.job).map(j => ({ job: j, cost: TIER[u.tier + 1].cost, name: opt.jobs[j].name, note: (BRANCH[j] || {}).note || '' }));
  };
  g.evolve = (u, o) => {
    if (g.over || !g.units.includes(u) || g.gold < o.cost || !g.options(u).some(x => x.job === o.job && x.hero === o.hero)) return false;
    g.gold -= o.cost; u.spent += o.cost; u.tier++;
    if (o.hero) { o.hero.used = true; u.hero = o.hero; u.job = o.hero.job; }
    else { u.job = o.job; if (u.tier === 2) u.branch = o.job; learn(u, o.job); }
    stat(u); u.hp = u.maxHp; u.down = 0; say('evolve', { u }); return true;
  };
  g.sellValue = u => Math.floor(u.spent * SELL);
  g.sell = u => { const i = g.units.indexOf(u); if (i < 0 || g.over) return false; g.gold += g.sellValue(u); g.units.splice(i, 1); if (u.hero) u.hero.used = false; free(u); say('sell', { u }); return true; };
  const free = u => { for (const m of g.mobs) if (m.on === u) m.on = null; };

  function put(m) {   // 走了 s 格 → 畫面位置（往路的兩側散開一點）
    const p = map.paths[m.p], f = Math.max(0, m.s / STEP), i = Math.min(p.length - 2, Math.floor(f)), a = p[i], b = p[i + 1], k = Math.min(1, f - i), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    m.x = a[0] + dx * k - dy / L * m.off; m.y = a[1] + dy * k + dx / L * m.off; if (Math.abs(dx / L) > .15) m.face = dx < 0 ? -1 : 1; m.left = (p.length - 1) * STEP - m.s;
  }
  function mob(id, n, o = {}) {
    const K = KIND[(MOB[id] || {}).k] || { hp: 1, spd: 1 }, boss = !!o.boss;
    const hp = BASE_HP(n) * D.hp * map.hp * K.hp * (boss ? (n >= 20 ? 90 : 60) * (D.twin && EXTRA_BOSS[n] ? .8 : 1) : 1);
    const m = { id: g.uid++, mob: id, k: boss ? (BOSS_KIND[id] || '') : (MOB[id].k || ''), shoot: !boss && MOB[id].shoot, p: o.p || 0, s: o.s || 0, off: boss ? 0 : (r() - .5) * .72, hp, maxHp: hp, atk: BASE_ATK(n) * D.atk * (boss ? 6 : 1), spd: (boss ? .3 : .52 * K.spd) * (.92 + r() * .16), cd: r(), w: boss ? 3 : 1, boss, gold: KILL_GOLD(n) * D.gold / (K.n || 1) * (boss ? 14 : 1), stun: 0, slow: 0, burn: 0, burnT: 0, on: null, born: g.t, stompAt: g.t + 8, act: 'walk', actT: g.t, face: -1 };
    put(m); g.mobs.push(m); if (boss) say('boss', { m }); return m;
  }
  function startWave() {
    const n = ++g.wave, p = wavePlan(n, g.diff), np = map.paths.length;
    const all = []; for (const q of p.list) for (let i = 0; i < q.n; i++) all.push(q.id);
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    // 分三股湧進來，每股走同一條路
    const size = Math.ceil(all.length / 3), first = Math.floor(r() * np);
    for (let b = 0; b < 3; b++) all.slice(b * size, (b + 1) * size).forEach((id, i) => g.queue.push({ at: g.t + b * 6.5 + i * (4.5 / size), id, n, p: (first + b) % np }));
    p.boss.forEach((id, i) => g.queue.push({ at: g.t + 8 + i * 3, id, n, p: (first + i) % np, boss: true }));
    g.queue.sort((a, b) => a.at - b.at);
    g.nextAt = n < WAVES ? g.t + WAVE_GAP : Infinity;
    if (n > 1) { const b = 40 + n * 12; g.gold += b * D.gold; g.earned += b; }
    say('wave', { n, p });
  }
  g.canCall = () => !g.over && g.wave < WAVES && !g.queue.length && g.nextAt - g.t > 1.5;
  g.callNext = () => { if (!g.canCall()) return 0; const b = g.wave ? Math.round(Math.max(0, g.nextAt - g.t) * (2 + g.wave * .5)) : 0; g.gold += b; g.earned += b; startWave(); return b; };

  function hurt(m, d, u, o = {}) {
    if (m.hp <= 0) return;
    if (!o.pierce) { if (o.magic) { if (m.k === 'mres') d *= .5; } else if (m.k === 'armor') d *= .5; else if (m.k === 'ghost') d *= .4; }
    if (o.holy && (m.k === 'undead' || m.k === 'boss_dark')) d *= 2;
    m.hp -= d; if (u) g.dmg[u.root] = (g.dmg[u.root] || 0) + Math.min(d, d + m.hp);
    if (!o.dot) say('dmg', { m, d, c: o.skill ? 1 : 0 });
    if (m.hp <= 0) { m.dead = g.t; g.kills++; g.gold += m.gold; g.earned += m.gold; say('die', { m, by: u }); }
  }
  const seen = m => m.hp > 0 && m.s > .4;
  function target(u, range) {   // 先打離城門最近的；上路的先打正在攔的
    let best = null;
    for (const m of g.mobs) if (seen(m) && dist(m, u) <= range + (m.boss ? .3 : 0) && (!best || (m.on === u) > (best.on === u) || ((m.on === u) === (best.on === u) && m.left < best.left))) best = m;
    return best;
  }
  function effect(m, s, u) {
    if (m.hp <= 0) return;
    const k = m.boss ? .3 : 1;
    if (s.stun) m.stun = Math.max(m.stun, s.stun * k); if (s.slow) m.slow = Math.max(m.slow, s.slow * (m.boss ? .5 : 1));
    if (s.push && !m.boss) { m.s = Math.max(0, m.s - s.push); m.on = null; put(m); }
    if (s.burn) { m.burn = Math.max(m.burn, u.atk * s.burn * .5); m.burnT = 4; m.burnBy = u; }
  }
  const look = (u, m) => { if (Math.abs(m.x - u.x) > .08) u.face = m.x < u.x ? -1 : 1; };
  function cast(u, s) {
    if (s.s === 'heal') {
      const near = g.units.filter(a => a.melee && !a.down && a.hp < a.maxHp * .9 && dist(a, u) <= Math.max(s.r, u.range)).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      if (!near.length) return false;
      for (const a of s.all ? near : near.slice(0, 1)) { const h = u.atk * s.m; a.hp = Math.min(a.maxHp, a.hp + h); say('heal', { u: a, d: h }); }
      say('cast', { u, id: s.id, x: near[0].x, y: near[0].y, s });
      if (s.zone) for (const m of g.mobs) if (seen(m) && m.k === 'undead' && dist(m, near[0]) <= s.r) hurt(m, u.atk * s.m * .5, u, { magic: 1, skill: 1 });
      return true;
    }
    const t = target(u, s.s === 'self' ? s.r : s.s === 'line' ? s.r : Math.max(u.range, 1.2)); if (!t) return false;
    look(u, t); let hit, at = s.s === 'self' ? { x: u.x, y: u.y } : { x: t.x, y: t.y };
    if (s.s === 'one') hit = [t];
    else if (s.s === 'line') { const L = dist(t, u) || 1, dx = (t.x - u.x) / L, dy = (t.y - u.y) / L; hit = g.mobs.filter(m => { if (!seen(m)) return false; const a = (m.x - u.x) * dx + (m.y - u.y) * dy; return m === t || (a > -.2 && a < s.r && Math.abs((m.x - u.x) * dy - (m.y - u.y) * dx) < .5); }); at.dx = dx; at.dy = dy; }
    else hit = g.mobs.filter(m => seen(m) && dist(m, at) <= s.r);
    say('cast', { u, id: s.id, ...at, m: t, s });
    if (hit.length > FULL_HITS) hit.sort((a, b) => dist(a, t) - dist(b, t));
    for (let i = 0; i < hit.length; i++) { const m = hit[i]; hurt(m, u.atk * s.m * (i < FULL_HITS ? 1 : .35) * (.92 + r() * .16), u, { magic: s.mag, holy: s.holy, pierce: s.pierce, skill: 1 }); effect(m, s, u); }
    if (s.coin) { const c = s.coin * (u.tier + 1); g.gold += c; g.earned += c; say('coin', { u, n: c }); }
    return true;
  }
  function swing(u) {
    const t = target(u, u.range); if (!t) return false;
    look(u, t); u.act = 'attack'; u.actT = g.t; const o = { magic: u.magic, holy: u.holy }, c = { x: t.x, y: t.y };
    say('swing', { u, m: t });
    if (u.splash) { let n = 0; for (const m of g.mobs) if (seen(m) && dist(m, c) <= u.splash) hurt(m, u.atk * (m === t ? 1 : ++n <= FULL_HITS ? .5 : .2), u, o); return true; }
    let n = u.cleave; hurt(t, u.atk * (.92 + r() * .16), u, o); if (u.poison) effect(t, { burn: .5 }, u);
    if (n > 1) for (const m of g.mobs) { if (n <= 1) break; if (m !== t && seen(m) && dist(m, u) <= u.range) { hurt(m, u.atk * .7, u, o); n--; } }
    return true;
  }
  function hitUnit(u, d) {
    if (u.down || (u.dodge && r() < u.dodge)) return;
    u.hp -= d * (1 - u.arm); u.hitT = g.t;
    if (u.hp <= 0) { u.hp = 0; u.down = REVIVE; free(u); say('fall', { u }); u.x = u.spot.x; u.y = u.spot.y; }
  }
  function step() {
    g.t += DT; const t = g.t;
    if (t >= g.nextAt) startWave();
    while (g.queue.length && g.queue[0].at <= t) { const q = g.queue.shift(); mob(q.id, q.n, q); if (q.boss && D.minions) for (let i = 0; i < 6; i++) mob(wavePlan(q.n, g.diff).list[0].id, q.n, { p: q.p }); }
    // 我方
    for (const u of g.units) {
      if (u.income && !u.down) { u.inc = (u.inc || 0) + DT; if (u.inc >= 5) { u.inc -= 5; g.gold += u.income; g.earned += u.income; say('coin', { u, n: u.income }); } }
      if (u.down) { u.down -= DT; if (u.down <= 0) { u.down = 0; u.hp = u.maxHp; say('back', { u }); } continue; }
      if (u.melee) {   // 走到站位；沒在打的時候慢慢回血
        const dx = u.rx - u.x, dy = u.ry - u.y, L = Math.hypot(dx, dy); u.walk = L > .06;
        if (u.walk) { const v = Math.min(L, 2.4 * DT); u.x += dx / L * v; u.y += dy / L * v; if (Math.abs(dx) > .05) u.face = dx < 0 ? -1 : 1; u.cd = Math.max(u.cd, .1); continue; }
        if (!u.load) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * .04 * DT);
      }
      const f = DT * (g.units.some(a => a.aura === 'haste' && a !== u && !a.down && dist(a.spot, u.spot) <= 2.6) ? 1.2 : 1); u.cd -= f; u.busy -= DT;
      for (const s of u.skills) s.left -= f;
      if (u.busy > 0) continue;
      const s = u.skills.find(x => x.left <= 0 && cast(u, x));
      if (s) { s.left = s.cd; u.busy = .45; u.act = 'cast'; u.actT = t; continue; }
      if (u.cd <= 0) u.cd = swing(u) ? u.iv : .15;
    }
    // 怪
    const wall = g.units.filter(u => u.melee && !u.down && !u.walk), dancers = g.units.filter(u => u.aura === 'slow');
    for (const u of g.units) u.load = 0;
    for (const m of g.mobs) if (m.on && m.hp > 0) m.on.load += m.w;
    for (const m of g.mobs) {
      if (m.hp <= 0) continue;
      if (m.burnT > 0) { m.burnT -= DT; hurt(m, m.burn * DT, m.burnBy, { dot: 1, pierce: 1 }); if (m.hp <= 0) continue; }
      if (m.stun > 0) { m.stun -= DT; continue; }
      if (m.slow > 0) m.slow -= DT;
      m.cd -= DT;
      if (!m.on) for (const u of wall) if (dist(m, u) <= .62 && (u.load + m.w <= u.block || (m.boss && !u.load))) { m.on = u; u.load += m.w; break; }
      if (m.boss && t >= m.stompAt) { const near = wall.filter(u => dist(u, m) <= 1.6); if (near.length) { m.stompAt = t + 8; m.act = 'attack'; m.actT = t; say('stomp', { m }); for (const u of near) hitUnit(u, m.atk * 1.2); } }
      if (m.on) { if (Math.abs(m.on.x - m.x) > .08) m.face = m.on.x < m.x ? -1 : 1; if (m.cd <= 0) { m.cd = 1.2; m.act = 'attack'; m.actT = t; hitUnit(m.on, m.atk * (m.boss && t - m.born > 150 ? 2 : 1)); } continue; }
      if (m.shoot && m.cd <= 0) { const u = wall.find(a => dist(a, m) <= 2.4); if (u) { m.cd = 1.8; m.act = 'attack'; m.actT = t; say('shot', { m, u }); hitUnit(u, m.atk * .8); } }
      m.s += m.spd * (m.slow > 0 ? .5 : 1) * (dancers.some(u => dist(u, m) <= 2.4) ? .7 : 1) * DT; put(m);
      if (m.left <= .15) { m.hp = 0; const c = m.boss ? 10 : 1; g.gate -= c; g.leaks++; say('leak', { m, c }); if (g.gate <= 0) { g.gate = 0; g.over = 'lose'; say('over', { win: false }); return; } }
    }
    g.mobs = g.mobs.filter(m => m.hp > 0);
    if (g.wave >= WAVES && !g.queue.length && !g.mobs.length) { g.over = 'win'; say('over', { win: true }); }
  }
  g.step = () => { if (!g.over) step(); };
  g.at = at;
  g.stars = () => g.over !== 'win' ? 0 : g.gate >= GATE ? 3 : g.gate >= GATE / 2 ? 2 : 1;
  return g;
}
const BOSS_KIND = { dark_lord: 'boss_dark', osiris: 'undead', baphomet: 'boss_dark' };

/* 自動佈陣（畫面的「自動」與難度模擬共用）：先把看得到最多路的塔位放人，再挑划算的進化 */
const ORDER = ['swordsman', 'archer', 'mage', 'merchant', 'swordsman', 'mage', 'acolyte', 'archer', 'thief', 'mage', 'swordsman', 'archer', 'mage', 'thief', 'archer', 'mage'];
function auto(g) {
  if (g.over) return;
  const n = g.units.length, want = Math.min(g.map.spots.length, 4 + Math.floor(g.wave * .8));
  if (n < want) { const root = ORDER[n % ORDER.length], o = g.map.spots.filter(q => !g.at(q.i)).sort((a, b) => b.v - a.v)[0]; if (o && g.gold >= ROOT[root].cost) g.place(root, o.i); return; }
  let best = null;
  for (const u of g.units) for (const o of g.options(u)) { const w = (u.root === 'merchant' ? .45 : u.root === 'acolyte' ? .8 : 1.1) * (o.hero ? 1.6 : 1) * (.7 + u.spot.v / 120) * (1 + g.r() * .1), q = w / Math.pow(o.cost, .55); if (!best || q > best.q) best = { q, u, o }; }
  if (best && g.gold >= best.o.cost) g.evolve(best.u, best.o);
}
/* 主遊戲的角色數值 → 塔防的倍率。用對數壓縮：剛開的角色約 0.6、175 級頂裝約 1.35 */
function heroPower(x) {
  const p = Math.max(x.atk || 0, x.matk || 0) / Math.max(.3, (x.interval || 1000) / 1000 * .5 + .5), h = x.maxHp || 100;
  return { pow: +clamp(.15 + .345 * Math.log10(Math.max(10, p)), .55, 1.4).toFixed(3), hpk: +clamp(.05 + .3 * Math.log10(Math.max(100, h)), .55, 1.4).toFixed(3), cost: 1500 + Math.round((x.lv || 1) * 11 / 10) * 10 };
}
G.Defense = { MW, MH, STEP, MAPS, mapOf, RALLY, WAVES, GATE, DT, WAVE_GAP, ROOT, TIER, TIER_NAME, SK, JOB, BRANCH, MOB, KIND, DIFF, STAGE, MOB_IDS, wavePlan, create, auto, heroPower };
if (typeof module !== 'undefined' && module.exports) module.exports = G.Defense;
})(typeof window !== 'undefined' ? window : globalThis);
