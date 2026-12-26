/* 遠征原型：遊戲邏輯（docs/EXPEDITION_PLAN.md 第三版）。不碰畫面，瀏覽器和 Node 都能跑（平衡模擬用）。
   一場：選一個三轉職業 → 從初心者打起 → 升級三選一 → 等級到了換地圖 → 階段首領 → 轉職 → … → 最終首領。
   數值全是暫定，先看好不好玩。 */
(function (root) {
'use strict';
const Arena = root.ExpArena || (typeof require === 'function' ? require('./arena.js') : null);

const CELL = 25;   // RO 一格換成幾像素
const STATS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
const STAT_NAME = { str: '力量', agi: '敏捷', vit: '體力', int: '智力', dex: '靈巧', luk: '幸運' };
const STAT_DESC = { str: '物理攻擊', agi: '攻擊速度、技能冷卻、迴避', vit: '最大 HP、減傷', int: '魔法攻擊', dex: '詠唱速度、攻擊', luk: '暴擊、迴避' };
const ACTIVE_FORMS = new Set(['single', 'aoe', 'bolt', 'field', 'trap', 'summon', 'bomb', 'heal', 'song', 'orbit']);
const SLOT_MAX = 5;   // 攻擊技 5 格（技能池只有 6～7 招，4 格會讓三轉招牌技學不到；被動、增益、治療、歌曲不佔格）
/* 形態係數：平衡主要調這裡 */
const FORM_K = { orbit: 0.55, single: 1.0, bolt: 0.9, aoe: 0.75, field: 0.45, trap: 1.7, summon: 0.5, bomb: 0.9, proc: 1.0 };
const FORM_CD = { single: 1500, bolt: 1600, aoe: 3000, field: 6000, trap: 2500, summon: 12000, bomb: 4000, heal: 5000, song: 15000 };
const STYLE_NAME = { fan: '扇形', pierce: '穿刺', nova: '新星', boomerang: '迴旋', barrage: '連打', rain: '轟炸', aura: '光環', trail: '軌跡', dash: '衝鋒', chain: '連鎖', homing: '追蹤彈', ground: '地面', orbit: '環繞', summon: '召喚', trap: '陷阱' };
/* 三選一卡片的說明：講這一級會怎樣（不用 RO 原文） */
function styleDesc(s, lv, id) {
  switch (s.style) {
    case 'fan': return `向前方扇形齊發 ${2 + lv} 枚`;
    case 'pierce': return `直線貫穿 ${1 + Math.floor((lv - 1) / 2)} 道，長度隨等級增加`;
    case 'nova': return `以自己為中心炸開，半徑 ${80 + 16 * lv}`;
    case 'boomerang': return `丟出 ${1 + Math.floor(lv / 2)} 個，飛出去再飛回來，來回都打`;
    case 'barrage': { const n = Math.min(14, Math.max(3, hitsOf(s, lv)) + lv - 1); return id === 'as_sonicblow' ? `對一塊區域快速連打 ${n} 下` : `對一塊區域重擊一下（${n} 段的傷害）`; }
    case 'rain': return `在範圍內隨機落下 ${3 + lv} 次`;
    case 'aura': return `跟著自己走的範圍，持續 ${(4 + 0.6 * lv).toFixed(1)} 秒`;
    case 'trail': return `${(3 + 0.5 * lv).toFixed(1)} 秒內走過的地方留下傷害區`;
    case 'dash': return '衝過最近的怪，路上全打，衝刺中短暫無敵';
    case 'chain': return `打中後跳 ${2 + lv} 次`;
    case 'homing': return `射出 ${lv} 發追蹤彈`;
    case 'orbit': return `${lv + 1} 顆繞身旋轉，碰到就傷`;
    default: return s.desc;
  }
}
const FORM_NAME = { orbit: '環繞', single: '單體', aoe: '範圍', bolt: '魔法彈', field: '持續地面', trap: '陷阱', summon: '召喚', bomb: '爆彈', heal: '治療', song: '歌曲', proc: '追打', buff: '常駐增益', mastery: '被動' };

/* 特殊強化（升級三選一偶爾出、首領獎勵必出） */
const AUGS = {
  power:   { name: '力量湧現', r: 0, max: 5, desc: l => `全部傷害 +${15 * l}%` },
  haste:   { name: '迅捷', r: 0, max: 5, desc: l => `普攻速度 +${TUNE.hasteLv * 100 * l}%（起始普攻很慢）` },
  focus:   { name: '專注', r: 0, max: 4, desc: l => `技能冷卻 −${10 * l}%` },
  chant:   { name: '高速詠唱', r: 0, max: 4, desc: l => `詠唱時間 −${15 * l}%` },
  area:    { name: '擴散', r: 1, max: 3, desc: l => `範圍技能、陷阱、普攻範圍 +${20 * l}%` },
  wide:    { name: '橫掃', r: 1, max: 3, desc: l => `普攻：近戰扇形變大（Lv3 360 度）、弓箭穿透 +${l}、魔法彈分裂 +${l}` },
  triple:  { name: '三連擊', r: 1, max: 5, desc: l => `${10 + 10 * l}% 機率普攻打 3 下` },
  echo:    { name: '回音', r: 2, max: 3, desc: l => `${15 * l}% 機率技能再施放一次（不用冷卻）` },
  explode: { name: '屍爆', r: 1, max: 5, desc: l => `擊殺時爆炸，周圍受到 ${20 + 20 * l}% 攻擊力傷害` },
  crit:    { name: '必殺', r: 0, max: 3, desc: l => `暴擊率 +${8 * l}%、暴擊傷害 +${20 * l}%` },
  vamp:    { name: '嗜血', r: 0, max: 5, desc: l => `擊殺回復 ${l}% HP` },
  hp:      { name: '強韌', r: 0, max: 5, desc: l => `最大 HP +${15 * l}%` },
  swift:   { name: '疾行', r: 0, max: 3, desc: l => `移動速度 +${12 * l}%、拾取範圍 +${40 * l}` },
  thunder: { name: '落雷', r: 2, max: 5, desc: l => `每 3 秒落雷 ${l} 道，${150}% 攻擊力` },
  fire:    { name: '烈焰', r: 2, max: 5, desc: l => `所有攻擊點燃 3 秒，每秒 ${8 + 8 * l}% 攻擊力` },
  // 尋寶（掉落率）拿掉：等級總數固定，多掉東西幾乎沒差，亂選統計是負的
  // 觸發型（打中怪時機率發動）
  chain:   { name: '連鎖閃電', r: 1, max: 5, tag: 'proc', desc: l => `打中時 ${8 + 4 * l}% 機率放出閃電，跳 ${2 + l} 隻，每隻 ${60 + 20 * l}% 攻擊力` },
  frost:   { name: '寒霜', r: 1, max: 3, tag: 'proc', desc: l => `打中時 ${5 + 5 * l}% 機率冰凍 1.5 秒（王只緩速）` },
  venom:   { name: '劇毒', r: 0, max: 5, tag: 'proc', desc: l => `打中時中毒 4 秒，每秒 ${5 + 5 * l}% 攻擊力（可疊 3 層）` },
  autospell: { name: '自動念咒', r: 2, max: 5, tag: 'proc', desc: l => `普攻時 ${6 + 4 * l}% 機率免費施放一招學會的攻擊技（不用詠唱、不進冷卻）；還沒學就放 Lv${l * 2} 雷擊術` },
  orbit:   { name: '守護劍環', r: 2, max: 5, desc: l => `${l + 1} 把劍繞身旋轉，碰到的怪受 ${40 + 10 * l}% 攻擊力` },
  nova:    { name: '震波', r: 1, max: 5, desc: l => `每 ${6 - l * 0.6} 秒以自己為中心爆發，${120 + 30 * l}% 攻擊力` },
  guard:   { name: '神聖守護', r: 1, max: 3, desc: l => `受傷時 ${4 * l}% 機率 1 秒無敵；HP 低於 30% 時減傷 ${10 * l}%` },
  bounty:  { name: '精英獵人', r: 0, max: 3, desc: l => `對首領與精英傷害 +${20 * l}%` },
  // 形態專精：學了該形態的技能才會出現；集中一條路線才划算（亂點會稀釋）
  m_single: { name: '單體專精', r: 1, max: 5, forms: ['single'], desc: l => `單體技傷害 +${35 * l}%` },
  m_area:   { name: '範圍專精', r: 1, max: 5, forms: ['aoe', 'field'], desc: l => `範圍技、持續地面傷害 +${35 * l}%` },
  m_bolt:   { name: '魔法彈專精', r: 1, max: 5, forms: ['bolt'], desc: l => `魔法彈傷害 +${35 * l}%` },
  m_proc:   { name: '追打專精', r: 1, max: 5, forms: ['proc'], desc: l => `追打類被動傷害 +${35 * l}%、發動率 +${4 * l}%` },
  m_minion: { name: '召喚陷阱專精', r: 1, max: 5, forms: ['summon', 'trap', 'bomb', 'orbit'], desc: l => `召喚、陷阱、投擲、環繞球傷害 +${35 * l}%` },
};
const FORM_MASTERY = {};
for (const [k, a] of Object.entries(AUGS)) for (const f of a.forms || []) FORM_MASTERY[f] = k;
const masteryMul = (R, form) => 1 + 0.35 * al(R, FORM_MASTERY[form]);

function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const hyp = Math.hypot;

function create(D, opts) {
  opts = opts || {};
  const rnd = mulberry32(opts.seed != null ? opts.seed : (Math.random() * 1e9) | 0);
  const path = D.paths[opts.path];
  if (!path) throw new Error('沒有這個職業：' + opts.path);
  const R = {
    D, rnd, path, pathId: opts.path, tier: 0, job: path.steps[0],
    t: 0, lv: 1, exp: 0, kills: 0, over: false, win: false, why: '',
    stats: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    skills: {}, cds: {}, augs: {}, slots: [],
    p: { x: 0, y: 0, hp: 1, face: -1, act: 'idle', actT: 0, atkCd: 0, inv: 0, cast: null, swings: 0, manualUntil: 0 },
    mobs: [], shots: [], fields: [], traps: [], summons: [], pulses: [], orbs: [], trails: [], drops: [], fx: [], nums: [], slams: [], banners: [],
    pending: null, stageIdx: 0, boss: null, bossIdx: 0, spawnCd: 0, ev: [], gold: 0, goldAll: 0, chests: 0, chest: null, chestCd: 12000, cards: {}, travelT: 0, levels: 0,
    meta: opts.meta || {}, diff: opts.diff || { hp: 1, atk: 1 }, seed: opts.seed != null ? opts.seed : (Math.random() * 1e9) | 0, thunderCd: 3000, pendingBoom: null,
    combo: 0, comboT: 0, maxCombo: 0, multi: [], shake: 0, stop: 0,
    auto: opts.auto !== false, input: { x: 0, y: 0 },
    log: { dmg: {}, taken: {}, picks: [], offered: [], events: [] },
    // 主線角色身上的裝備：{ 欄位: { atk, matk, def, hp } }（各是「讓角色強了幾成」）；開箱子隨機拿回一件才套用
    gear: opts.gear || {}, gearGot: {},
    policy: opts.policy || null,   // 學出來的三選一權重（tools/exp_learn_policy.js），模擬用
  };
  R.gold = eff(R, 'startGold');
  enterStage(R, 0);
  R.p.hp = derived(R).maxHp;
  banner(R, `${D.jobs[R.job].name}・${stage(R).name}`, '#fff');
  return R;
}

/* ---------- 地圖 ---------- */
/* 五段，每段從同等級的幾張圖隨機挑一張；打倒首領才換下一張 */
const SEGMENTS = [[0, 1], [2, 3, 4], [5, 6, 7], [8, 9, 10], [11, 12, 13]];
const BOSS_AT = [120, 270, 420, 570, 720];   // 首領出場秒數（固定時間表）
const FIRST_JOB_LV = 3, FIRST_JOB_MS = 22000;   // 初心者：升到 3 級或 22 秒就一轉（使用者 2026-12-26：保留開場、約 20 秒）
function enterStage(R, seg) {
  const pool = SEGMENTS[Math.min(seg, SEGMENTS.length - 1)].filter(i => R.D.stages[i]);
  R.stageIdx = pool[Math.floor(R.rnd() * pool.length)];
  R.arena = Arena ? Arena.make(R.D.stages[R.stageIdx].map, (R.seed + seg * 7919) | 0) : null;
  const p = R.p; p.x = R.arena ? R.arena.cx : 0; p.y = R.arena ? R.arena.cy : 0; p.ox = p.x; p.oy = p.y; p.goal = null; p.cast = null;
  R.mobs = []; R.shots = []; R.fields = []; R.traps = []; R.pulses = []; R.slams = []; R.trails = []; R.drops = R.drops.filter(g => g.kind === 'box'); R.fx = [];
  for (const g of R.drops) { g.x = p.x + 60; g.y = p.y; }
  for (const u of R.summons) { u.x = p.x + 30; u.y = p.y; }
  R.chest = null; R.chestCd = seg ? 8000 : 25000; R.flow = null; R.nav = null; R.spawnCd = 600; R.stageT = R.t;
}
function walkable(R, x, y) { const A = R.arena; if (!A) return true; if (x < 0 || y < 0) return false; const c = x / A.cell | 0, r = y / A.cell | 0; return c < A.mw && r < A.mh && !!A.walk[r * A.mw + c]; }
/* 移動：撞到東西就貼著滑 */
function moveBy(R, o, dx, dy) {
  if (walkable(R, o.x + dx, o.y + dy)) { o.x += dx; o.y += dy; return true; }
  if (Math.abs(dx) > 0.01 && walkable(R, o.x + dx, o.y)) { o.x += dx; return true; }
  if (Math.abs(dy) > 0.01 && walkable(R, o.x, o.y + dy)) { o.y += dy; return true; }
  return false;
}
function lineClear(R, x, y, tx, ty) {
  if (!R.arena) return true;
  const d = hyp(tx - x, ty - y), n = Math.ceil(Math.min(d, 260) / 14);
  for (let i = 1; i <= n; i++) { const k = i * 14 / d; if (k >= 1) break; if (!walkable(R, x + (tx - x) * k, y + (ty - y) * k)) return false; }
  return true;
}
/* 從目標往外算步數，繞路時往步數少的格子走 */
function flood(R, tx, ty, max) {
  const A = R.arena, d = new Int16Array(A.mw * A.mh).fill(-1), q = new Int32Array(A.mw * A.mh);
  let h = 0, t = 0, c = Math.min(A.mw - 1, Math.max(0, tx / A.cell | 0)), r = Math.min(A.mh - 1, Math.max(0, ty / A.cell | 0));
  d[r * A.mw + c] = 0; q[t++] = r * A.mw + c;
  while (h < t) { const i = q[h++], v = d[i] + 1; if (v > max) break; const x = i % A.mw; if (x && d[i - 1] < 0 && A.walk[i - 1]) { d[i - 1] = v; q[t++] = i - 1; } if (x < A.mw - 1 && d[i + 1] < 0 && A.walk[i + 1]) { d[i + 1] = v; q[t++] = i + 1; } if (i >= A.mw && d[i - A.mw] < 0 && A.walk[i - A.mw]) { d[i - A.mw] = v; q[t++] = i - A.mw; } if (i + A.mw < d.length && d[i + A.mw] < 0 && A.walk[i + A.mw]) { d[i + A.mw] = v; q[t++] = i + A.mw; } }
  return d;
}
function flowDir(R, d, x, y) {
  const A = R.arena, c = x / A.cell | 0, r = y / A.cell | 0; let b = d[r * A.mw + c], bx = 0, by = 0; if (b < 0) b = 1e9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    if (!i && !j) continue; const X = c + i, Y = r + j; if (X < 0 || Y < 0 || X >= A.mw || Y >= A.mh) continue;
    const v = d[Y * A.mw + X]; if (v < 0 || v >= b) continue; if (i && j && (!A.walk[r * A.mw + X] || !A.walk[Y * A.mw + c])) continue;
    b = v; bx = (X + .5) * A.cell - x; by = (Y + .5) * A.cell - y;
  }
  return bx || by ? [bx, by] : null;
}
/* 主角往某個點走：直走得到就直走，不然繞路 */
function headTo(R, tx, ty) {
  const p = R.p; if (lineClear(R, p.x, p.y, tx, ty)) return [tx - p.x, ty - p.y];
  const A = R.arena, key = (ty / A.cell | 0) * A.mw + (tx / A.cell | 0);
  if (!R.nav || R.nav.key !== key || R.t - R.nav.t > 3000) R.nav = { key, t: R.t, d: flood(R, tx, ty, 999) };
  return flowDir(R, R.nav.d, p.x, p.y) || [tx - p.x, ty - p.y];
}
/* 找一個走得到、離某點大約 dist 的位置 */
function spotNear(R, x, y, dist, spread, ang) {
  for (let i = 0; i < 24; i++) { const a = ang != null && i < 5 ? ang + (R.rnd() - .5) * .5 * i : R.rnd() * 6.283, d = (dist + R.rnd() * (spread || 0)) * (i > 12 ? 1 - (i - 12) * .055 : 1); const X = x + Math.cos(a) * d, Y = y + Math.sin(a) * d; if (walkable(R, X, Y)) return [X, Y]; }
  return [x, y];
}
function ev(R, k, x) { if (R.ev.length < 60) R.ev.push([k, x]); }

/* ---------- 卡片（寶箱開出來，最多 6 種，同一張可以疊到 3 級） ---------- */
const CARD_SLOTS = 6, CARD_MAX = 3;
const CARDS = {
  poring: { name: '波利', id: 4001, r: 0, e: { pick: 45, luk: 4 }, t: l => `拾取範圍 +${45 * l}、幸運 +${4 * l}` },
  fabre: { name: '綠棉蟲', id: 4002, r: 0, e: { hp: .12 }, t: l => `最大 HP +${12 * l}%` },
  lunatic: { name: '瘋兔', id: 4006, r: 0, e: { crit: .06 }, t: l => `暴擊率 +${6 * l}%` },
  creamy: { name: '克瑞米', id: 4040, r: 0, e: { speed: .08 }, t: l => `移動速度 +${8 * l}%` },
  zerom: { name: '傑洛米', id: 4064, r: 0, e: { cast: .15 }, t: l => `詠唱時間 −${15 * l}%` },
  picky: { name: '大嘴鳥', id: 4031, r: 0, e: { dmg: .08 }, t: l => `全部傷害 +${8 * l}%` },
  hydra: { name: '海葵', id: 4035, r: 1, e: { dmg: .14 }, t: l => `全部傷害 +${14 * l}%` },
  sword_fish: { name: '劍魚', id: 4077, r: 1, e: { crit: .05, critMul: .2 }, t: l => `暴擊率 +${5 * l}%、暴擊傷害 +${20 * l}%` },
  ghostring: { name: '幽靈波利', id: 4047, r: 1, e: { dr: .08 }, t: l => `受到的傷害 −${8 * l}%` },
  angeling: { name: '天使波利', id: 4054, r: 1, e: { regen: .006 }, t: l => `每秒回復 ${(0.6 * l).toFixed(1)}% HP` },
  raydric: { name: '幽靈劍士', id: 4133, r: 1, e: { dr: .05, hp: .08 }, t: l => `受到的傷害 −${5 * l}%、最大 HP +${8 * l}%` },
  phreeoni: { name: '皮里恩', id: 4121, r: 1, e: { boss: .2 }, t: l => `對首領與精英傷害 +${20 * l}%` },
  gtb: { name: '黃金蟲', id: 4128, r: 1, e: { gold: .35 }, t: l => `金幣 +${35 * l}%` },
  moonlight: { name: '月夜貓', id: 4131, r: 2, e: { speed: .1, flee: .06 }, t: l => `移動速度 +${10 * l}%、迴避 +${6 * l}%` },
  doppel: { name: '死靈', id: 4142, r: 2, e: { aspd: .22 }, t: l => `普攻速度 +${22 * l}%` },
  osiris: { name: '俄塞里斯', id: 4144, r: 2, max: 1, e: { revive: 1 }, t: () => '倒下時復活一次，回復一半 HP' },
  maya: { name: '蟻后', id: 4146, r: 2, e: { thorns: .8 }, t: l => `被近身打到時，反擊周圍 ${80 * l}% 攻擊力` },
  baphomet: { name: '巴風特', id: 4147, r: 2, e: { area: .18, dmg: .06 }, t: l => `範圍 +${18 * l}%、全部傷害 +${6 * l}%` },
  dark_lord: { name: '黑暗之王', id: 4168, r: 2, e: { meteor: 1 }, t: l => `每 4 秒落下 ${l} 顆隕石` },
  bathory: { name: '巫婆', id: 4119, r: 2, e: { cd: .12 }, t: l => `技能冷卻 −${12 * l}%` },
};
/* 卡片＋局外天賦的加總 */
function eff(R, k) { let v = R.meta[k] || 0; for (const id in R.cards) { const x = CARDS[id].e[k]; if (x) v += x * R.cards[id]; } return v; }
const chestPrice = R => Math.round((20 + 12 * R.chests) * (1 - eff(R, 'cheap')));
function cardOpts(R) {
  const full = Object.keys(R.cards).length >= CARD_SLOTS, W = [6, 3, 1 + eff(R, 'rare')];
  const pool = Object.keys(CARDS).filter(k => (R.cards[k] || 0) < (CARDS[k].max || CARD_MAX) && (!full || R.cards[k])).map(k => ({ kind: 'card', id: k, w: W[CARDS[k].r] * (R.cards[k] ? 1.6 : 1) }));
  const out = []; while (out.length < 3 && pool.length) out.push(wpick(R, pool));
  return out;
}

/* ---------- 數值 ---------- */
const al = (R, k) => R.augs[k] || 0;
function bonus(R) {
  // 學到的常駐增益、被動
  let dmg = 0, aspd = 0, crit = 0, hp = 0;
  for (const [id, lv0] of Object.entries(R.skills)) {
    const s = R.D.skills[id], lv = lv0 * (s.lvScale || 1);   // 技能池壓成 5 級的，每級算原本的幾級
    if (s.form === 'buff') {
      if (/aspd|spearquicken/.test(s.type)) aspd += 0.03 * lv;
      else if (/elementweapon|auraflat|edp|meltdown/.test(s.type)) dmg += 0.025 * lv;
      else if (/assumptio|energycoat|endure|block|reject/.test(s.type)) hp += 0.03 * lv;
      else if (/flee|gate/.test(s.type)) crit += 0.01 * lv;
      else dmg += 0.02 * lv;
    } else if (s.form === 'mastery') dmg += 0.025 * lv;   // 每級 1% 時是陷阱選項（亂選統計）
  }
  return { dmg, aspd, crit, hp };
}
/* 已拿回的裝備加總，每一項最多 TUNE.gearCap（三選一的加成另外疊） */
function gearBonus(R) {
  const g = { atk: 0, matk: 0, def: 0, hp: 0 };
  for (const slot in R.gearGot) for (const k in g) g[k] += (R.gear[slot] && R.gear[slot][k]) || 0;
  for (const k in g) g[k] = Math.min(TUNE.gearCap, g[k]);
  return g;
}
function derived(R) {
  const s = R.stats, J = R.D.jobs[R.job], b = bonus(R), lv = R.lv, g = gearBonus(R);
  const dmgPct = (1 + 0.15 * al(R, 'power') + b.dmg + eff(R, 'dmg')) * (R.path.pow || 1);   // 職業傷害係數（產生器 POWER）
  return {
    atk: (20 + TUNE.lvAtk * lv + 3 * s.str + s.dex) * J.atkMod * dmgPct * (1 + g.atk),
    matk: (20 + TUNE.lvAtk * lv + 3 * s.int + s.dex * 0.5) * J.matkMod * dmgPct * (1 + g.matk),
    maxHp: Math.round((300 + TUNE.lvHp * lv) * (1 + 0.03 * s.vit) * (R.tier ? R.path.hp : 1) * (1 + 0.15 * al(R, 'hp') + b.hp + eff(R, 'hp')) * (1 + g.hp)),
    gearDef: g.def,
    // 起始普攻慢（1.5 秒一下、單下較痛），靠迅捷、敏捷、技能被動加快
    // 初心者揮得快、單下輕（同樣的輸出，開場不拖）
    interval: TUNE.atkInterval * (R.tier ? 1 : TUNE.noviceAspd) / (1 + 0.025 * s.agi + TUNE.hasteLv * al(R, 'haste') + b.aspd + eff(R, 'aspd')),
    crit: Math.min(0.6, 0.05 + 0.01 * (s.luk + eff(R, 'luk')) + 0.08 * al(R, 'crit') + b.crit + eff(R, 'crit')),
    critMul: 1.5 + 0.2 * al(R, 'crit') + eff(R, 'critMul'),
    castMul: Math.max(0.15, 1 - 0.02 * s.dex - 0.15 * al(R, 'chant') - eff(R, 'cast')),
    cdMul: Math.max(0.35, 1 - 0.1 * al(R, 'focus') - 0.004 * s.agi - eff(R, 'cd')),   // 敏捷也縮短冷卻（只加普攻速度的話，技能為主的職業點了沒用）
    dr: Math.min(0.6, 0.005 * s.vit + (basicKind(R) === 'melee' && R.tier ? TUNE.meleeDr : 0) + eff(R, 'dr')),
    flee: Math.min(0.35, 0.004 * s.agi + 0.002 * s.luk + eff(R, 'flee')),
    speed: 175 * (1 + 0.12 * al(R, 'swift') + eff(R, 'speed')),
    areaMul: 1 + 0.2 * al(R, 'area') + eff(R, 'area'),
    pick: TUNE.pick + 40 * al(R, 'swift') + eff(R, 'pick'),
  };
}
const stage = R => R.D.stages[R.stageIdx];
const expNeed = lv => Math.round(TUNE.expBase + lv * TUNE.expLv);
/* 怪的強度照時間走，不照主角等級：多撿經驗升得快＝真的變強 */
const threat = R => 1 + 44 * Math.pow(Math.min(1.25, R.t / 720000), TUNE.threatPow);
/* 難度旋鈕（平衡模擬調這裡） */
const TUNE = { expBase: 6, expLv: 3.6, threatPow: 1, pick: 62, noviceAspd: 0.55, goldRate: 0.34, spawnSpread: Math.PI, atkInterval: 1500, basicMul: 1.7, hasteLv: 0.25, mobHp: 45, mobHpGrow: 1.135, mobAtk: 5.3, mobAtkGrow: 1.16, meleeDr: 0.15, rangedAtk: 0.45, rangedShare: 0.3, gearCap: 0.3, lvAtk: 4, lvHp: 45, boxElite: 0.06, capBase: 10, capPerLv: 1.2, capMax: 70, bossHp: [40, 85, 110, 130, 190], bossAtk: [1.5, 2.2, 2.5, 2.5, 2.8], castCap: 2000, cleave: 0.5, cleaveR: 60, castMove: 0.4 };
function mobScale(lv) { return { hp: TUNE.mobHp * Math.pow(TUNE.mobHpGrow, lv - 1), atk: TUNE.mobAtk * Math.pow(TUNE.mobAtkGrow, lv - 1) }; }

/* ---------- 事件 ---------- */
function banner(R, s, c) { R.banners.push({ s, c, t: 0 }); }
function num(R, x, y, v, color, crit, dy) { if (R.nums.length < 160) R.nums.push({ x: x + (R.rnd() - 0.5) * 16, y: y - 40 - (dy || 0), v: Math.round(v), color, crit, t: 0 }); }
function fx(R, o) { if (R.fx.length < 220) { o.t = 0; R.fx.push(o); } }

const AUG_SRC = new Set(['burn', 'chain', 'venom', 'orbit', 'nova', 'explode', 'thunder']);
function hurtMob(R, m, v, src, color, crit) {
  if (m.dead) return;
  if (m.boss || m.elite) v *= 1 + 0.2 * al(R, 'bounty') + eff(R, 'boss');
  m.hp -= v; m.flash = 90;
  R.log.dmg[src] = (R.log.dmg[src] || 0) + v;
  ev(R, crit ? 'crit' : 'hit', src);
  if (!m.boss && m.act !== 'attack' && !(m.act === 'hit' && m.actT < 350)) { m.act = 'hit'; m.actT = 0; }
  num(R, m.x, m.y, v, color || '#fff', crit, R.numDy);
  if (!AUG_SRC.has(src)) onHitAugs(R, m);
  if (m.hp <= 0) killMob(R, m);
}
function onHitAugs(R, m) {
  if (!al(R, 'fire') && !al(R, 'chain') && !al(R, 'frost') && !al(R, 'venom')) return;
  const d = derived(R), base = Math.max(d.atk, d.matk);
  if (al(R, 'fire')) { m.burn = 3000; m.burnV = base * (0.08 + 0.08 * al(R, 'fire')); }
  if (al(R, 'venom')) { m.venom = 4000; m.venomN = Math.min(3, (m.venomN || 0) + 1); m.venomV = base * (0.05 + 0.05 * al(R, 'venom')); }
  if (al(R, 'frost') && R.rnd() < 0.05 + 0.05 * al(R, 'frost')) { m.stun = m.boss ? 0 : 1500; m.slow = 1500; m.frozen = !m.boss; }
  if (al(R, 'chain') && R.rnd() < 0.08 + 0.04 * al(R, 'chain')) {
    let cur = m; const hit = new Set([m]); const pts = [[m.x, m.y]];
    for (let i = 0; i < 2 + al(R, 'chain'); i++) {
      const nx = nearest(R, cur.x, cur.y, 180, o => !hit.has(o));
      if (!nx) break;
      hit.add(nx); pts.push([nx.x, nx.y]);
      hurtMob(R, nx, base * (0.6 + 0.2 * al(R, 'chain')), 'chain', '#bfe3ff');
      cur = nx;
    }
    if (pts.length > 1) fx(R, { kind: 'chain', pts });
  }
}
function killMob(R, m) {
  m.dead = true; m.act = 'die'; m.actT = 0; m.deadT = 0;
  R.kills++; ev(R, m.boss ? 'bossdie' : 'kill');
  R.combo++; R.comboT = 2000; R.maxCombo = Math.max(R.maxCombo, R.combo);
  R.multi.push(R.t);
  const d = derived(R);
  if (al(R, 'vamp')) R.p.hp = Math.min(d.maxHp, R.p.hp + d.maxHp * al(R, 'vamp') / 100);
  if (al(R, 'explode')) {
    fx(R, { kind: 'boom', x: m.x, y: m.y, r: 70 });
    (R.pendingBoom = R.pendingBoom || []).push({ x: m.x, y: m.y, v: Math.max(d.atk, d.matk) * (0.2 + 0.2 * al(R, 'explode')) });
  }
  // 掉落
  const luck = 1 + 0.4 * al(R, 'greed');
  const n = m.boss ? 4 : m.elite ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const r = R.rnd();
    if (m.boss || m.elite || r < 0.035 * luck) R.drops.push({ kind: 'stat', stat: STATS[Math.floor(R.rnd() * 6)], x: m.x + (R.rnd() - 0.5) * 40, y: m.y + (R.rnd() - 0.5) * 40, t: 0 });
    else if (r < 0.07 * luck) R.drops.push({ kind: 'potion', x: m.x, y: m.y, t: 0 });
  }
  // 裝備箱：首領必掉、精英小機率；身上還有沒拿回的才掉
  const left = Object.keys(R.gear).filter(k => !R.gearGot[k]).length - R.drops.filter(g => g.kind === 'box').length;
  if (left > 0 && (m.boss || (m.elite && R.rnd() < TUNE.boxElite))) R.drops.push({ kind: 'box', x: m.x, y: m.y, t: 0 });
  // 經驗、金幣掉在地上，要走過去撿
  if (m.boss) { for (let i = 0; i < 10; i++) dropGem(R, 'exp', m.x, m.y, 4, 90); for (let i = 0; i < 8; i++) dropGem(R, 'gold', m.x, m.y, 4, 90); return bossDown(R, m); }
  dropGem(R, 'exp', m.x, m.y, m.elite ? 8 : 1, 14);
  if (m.elite || R.rnd() < TUNE.goldRate) dropGem(R, 'gold', m.x, m.y, m.elite ? 8 : 1, 22);
  if (R.rnd() < 0.0022) R.drops.push({ kind: 'magnet', x: m.x, y: m.y, t: 0 });
}
const GEM_MAX = 130;
function dropGem(R, kind, x, y, v, spread) {
  let X = x + (R.rnd() - .5) * 2 * spread, Y = y + (R.rnd() - .5) * 1.4 * spread;
  if (!walkable(R, X, Y)) { X = x; Y = y; }
  if (R.drops.length >= GEM_MAX) {   // 地上太多就併到最近的同類（不會消失）
    let b = null, bd = 1e9; for (const g of R.drops) if (g.kind === kind && !g.pull) { const d = hyp(g.x - X, g.y - Y); if (d < bd) { bd = d; b = g; } }
    if (b) { b.v += v; return; }
  }
  R.drops.push({ kind, v, x: X, y: Y, x0: x, y0: y - 18, t: 0 });
}
/* 撿到一樣東西 */
function take(R, g) {
  const p = R.p;
  if (g.kind === 'exp') { ev(R, 'exp'); gainExp(R, g.v * (1 + eff(R, 'exp'))); }
  else if (g.kind === 'gold') { const v = g.v * (1 + eff(R, 'gold')); R.gold += v; R.goldAll += v; ev(R, 'gold'); }
  else if (g.kind === 'magnet') { for (const o of R.drops) if (o.kind === 'exp' || o.kind === 'gold') o.pull = true; ev(R, 'magnet'); fx(R, { kind: 'ring', x: p.x, y: p.y, r: 220, c: '#9fe0ff' }); }
  else if (g.kind === 'stat') { R.stats[g.stat]++; ev(R, 'stat'); fx(R, { kind: 'text', x: p.x, y: p.y - 120, s: `${STAT_NAME[g.stat]} +1`, c: '#9fe0ff' }); }
  else if (g.kind === 'box') { ev(R, 'chest'); openBox(R); }
  else { ev(R, 'potion'); usePotion(R); }
}
function gainExp(R, v) {
  R.exp += v;
  while (R.exp >= expNeed(R.lv)) { R.exp -= expNeed(R.lv); levelUp(R); }
}
function levelUp(R) {
  const before = derived(R).maxHp;
  R.lv++;
  const d = derived(R);
  R.p.hp = Math.min(d.maxHp, R.p.hp + d.maxHp - before + d.maxHp * 0.1);
  ev(R, 'level'); fx(R, { kind: 'levelup', x: R.p.x, y: R.p.y });
  queuePick(R, 'level');
}

/* ---------- 三選一 ---------- */
/* 攻擊格滿了：新攻擊技取代最早學的那招（前期的一轉技能不會卡死後期），繼承等級（不超過新招上限）*/
/* 治療、歌曲是輔助技，跟主遊戲一樣不佔攻擊格、也不會被取代 */
const SLOT_FORM = f => ACTIVE_FORMS.has(f) && f !== 'heal' && f !== 'song';
function oldestSlot(R) { return Object.keys(R.skills).find(id => SLOT_FORM(R.D.skills[id].form)); }
/* 紀錄與學出來的權重用的選項鑰匙：取代舊招跟學新招分開算 */
function optKey(R, o) { if (o.kind === 'mod') return `mod:${o.id}:${o.mod}`; return o.kind === 'skill' && SLOT_FORM(R.D.skills[o.id].form) && attackSlotsUsed(R) >= SLOT_MAX ? 'swap:' + o.id : o.kind + ':' + o.id; }
function attackSlotsUsed(R) { return Object.keys(R.skills).filter(id => SLOT_FORM(R.D.skills[id].form)).length; }
function availableSkills(R) {
  // 到目前這一階為止，所有階段自己的技能
  const ids = [];
  for (let i = 0; i <= R.tier; i++) for (const id of R.D.jobs[R.path.steps[i]].skills) if (!ids.includes(id)) ids.push(id);
  return R.path.pool ? ids.filter(id => R.path.pool.includes(id)) : ids;   // 技能池（docs/EXPEDITION_SKILL_POOL.md）
}
function skillOpts(R) {
  const out = [];
  for (const id of availableSkills(R)) {
    const s = R.D.skills[id], lv = R.skills[id] || 0;
    if (!lv) {
      // 升級時攻擊格滿了就不再出新攻擊技（要換招只在首領獎勵），升級集中在已學的招
      if (SLOT_FORM(s.form) && attackSlotsUsed(R) >= SLOT_MAX) continue;
      out.push({ kind: 'skill', id, w: ACTIVE_FORMS.has(s.form) ? 3 : s.form === 'proc' ? 2 : 1 });
    } else if (lv < s.maxLv) out.push({ kind: 'skillup', id, w: ACTIVE_FORMS.has(s.form) || s.form === 'proc' ? 5 : 2 });
  }
  return out;
}
function augOpts(R, minR) { return Object.keys(AUGS).filter(k => al(R, k) < AUGS[k].max && AUGS[k].r >= (minR || 0) && (!AUGS[k].forms || Object.keys(R.skills).some(id => AUGS[k].forms.includes(R.D.skills[id].form)))).map(k => ({ kind: 'aug', id: k, w: AUGS[k].r === 2 ? 0.6 : AUGS[k].r === 1 ? 1 : 1.4 })); }
function wpick(R, list) {
  const tw = list.reduce((a, o) => a + o.w, 0);
  let r = R.rnd() * tw;
  for (let i = 0; i < list.length; i++) if ((r -= list[i].w) <= 0) return list.splice(i, 1)[0];
  return list.pop();
}
function queuePick(R, kind) {
  if (R.pending) { R.queue = (R.queue || []).concat([kind]); return; }
  const opts = [];
  if (kind === 'chest') { opts.push(...cardOpts(R)); if (!opts.length) return; }
  else if (kind === 'first') {   // 一轉：三招攻擊技挑一招
    const fresh = R.D.jobs[R.job].skills.filter(id => ACTIVE_FORMS.has(R.D.skills[id].form) && (!R.path.pool || R.path.pool.includes(id)));
    const atk = fresh.filter(id => SLOT_FORM(R.D.skills[id].form)), list = (atk.length ? atk : fresh).slice();
    while (opts.length < 3 && list.length) opts.push({ kind: 'skill', id: list.splice(Math.floor(R.rnd() * list.length), 1)[0] });
    if (opts.length < 3) { const pool = augOpts(R, 1); while (opts.length < 3 && pool.length) opts.push(wpick(R, pool)); }
  } else if (kind === 'job') {
    // 首領獎勵：這一階的新攻擊技（有的話）＋兩個稀有以上的特殊強化
    const fresh = R.D.jobs[R.job].skills.filter(id => !R.skills[id] && ACTIVE_FORMS.has(R.D.skills[id].form) && (!R.path.pool || R.path.pool.includes(id)));
    if (fresh.length) opts.push({ kind: 'skill', id: fresh[Math.floor(R.rnd() * fresh.length)] });
    const pool = augOpts(R, 1);
    while (opts.length < 3 && pool.length) opts.push(wpick(R, pool));
  } else {
    // 初心者只有急救術，開場抽到很掃興：一轉前改抽強化與素質
    const sk = R.tier ? skillOpts(R) : [], ag = augOpts(R);
    const ev = evoOpts(R);
    sk.push(...modOpts(R));                                  // 流派改造跟技能升級一起抽
    if (ev.length) opts.push(ev[Math.floor(R.rnd() * ev.length)]);   // 可以進化時一定出現
    if (sk.length) opts.push(wpick(R, sk));                 // 至少一個技能
    if (R.rnd() < 0.45 && ag.length) opts.push(wpick(R, ag)); // 偶爾出特殊強化
    const rest = sk.concat(STATS.map(st => ({ kind: 'stat', id: st, w: 1.2 })));
    while (opts.length < 3 && rest.length) {
      const o = wpick(R, rest);
      if (!opts.some(x => x.kind === o.kind && x.id === o.id)) opts.push(o);
    }
  }
  R.pending = { kind, opts };
}
/* 進化（倖存者式）：技能滿級＋指定強化 → 數量／段數 ×1.6、傷害 ×1.5；一場最多 2 次 */
const EVO = {
  rk_dragonbreath: ['fire', '龍炎'], rk_windcutter: ['area', '颶風之刃'], cr_shieldboomerang: ['orbit', '盾之風暴'], cr_grandcross: ['guard', '審判之光'],
  mg_sight: ['fire', '火焰環'], mg_thunderstorm: ['chain', '雷暴'], wz_meteor: ['area', '流星雨'], so_firewalk: ['swift', '烈焰之路'], so_varetyr_spear: ['thunder', '雷神之槍'],
  ht_blitzbeat: ['chain', '雷鷹'], ra_arrowstorm: ['area', '萬箭齊發'], wm_great_echo: ['nova', '音爆環'], nc_axetornado: ['orbit', '鋼鐵旋風'], nc_vulcanarm: ['triple', '彈幕'],
  am_callhomun: ['vamp', '進化生命體'], am_demonstration: ['fire', '火海'], as_sonicblow: ['crit', '音速爆擊'], gc_rollingcutter: ['orbit', '刀刃風暴'], rg_backstap: ['bounty', '影襲'],
  al_ruwach: ['guard', '天使之環'], pr_magnus: ['area', '聖域'], sr_gateofhell: ['crit', '修羅霸凰'], sr_windmill: ['orbit', '常駐旋風'],
};
const EVO_MAX = 2;
function modOpts(R) {
  const out = [];
  for (const [id, lv] of Object.entries(R.skills)) {
    const st = R.D.skills[id].style, list = st && MODS[st];
    if (!list || lv < 2) continue;
    const have = (R.mods && R.mods[id]) || [];
    if (have.length >= MOD_MAX) continue;
    for (const k of Object.keys(list)) if (!have.includes(k)) out.push({ kind: 'mod', id, mod: k, w: 1.6 });
  }
  return out;
}
function evoOpts(R) {
  R.evo = R.evo || {};
  if (Object.keys(R.evo).length >= EVO_MAX) return [];
  return Object.keys(R.skills).filter(id => EVO[id] && !R.evo[id] && R.skills[id] >= R.D.skills[id].maxLv && al(R, EVO[id][0]) > 0).map(id => ({ kind: 'evo', id, w: 1 }));
}
function describe(R, o) {
  if (o.kind === 'card') { const c = CARDS[o.id], l = (R.cards[o.id] || 0) + 1; return { title: c.name + '卡片', sub: `${['一般', '稀有', '傳說'][c.r]}　Lv${l}／${c.max || CARD_MAX}`, desc: c.t(l), icon: `../../images/cards/${c.id}.jpg`, r: c.r, fresh: l === 1 }; }
  if (o.kind === 'evo') { const s = R.D.skills[o.id]; return { title: '進化：' + EVO[o.id][1], sub: `${s.name.split(' ')[0]} ＋ ${AUGS[EVO[o.id][0]].name}`, desc: (EVO_DESC[s.style] || '') + '，傷害 ×1.3', icon: s.icon, r: 2 }; }
  if (o.kind === 'mod') { const s = R.D.skills[o.id], m = MODS[s.style][o.mod]; return { title: `${s.name.split(' ')[0]}：${m[0]}`, sub: `流派改造（${((R.mods && R.mods[o.id]) || []).length + 1}／${MOD_MAX}）`, desc: m[1], icon: s.icon, r: 1 }; }
  if (o.kind === 'stat') return { title: `${STAT_NAME[o.id]} +3`, sub: '素質', desc: STAT_DESC[o.id] };
  if (o.kind === 'aug') { const a = AUGS[o.id], l = al(R, o.id) + 1; return { title: a.name, sub: `${['一般', '稀有', '傳說'][a.r]}強化 Lv${l}／${a.max}`, desc: a.desc(l), r: a.r }; }
  const s = R.D.skills[o.id], cur = R.skills[o.id] || 0;
  const nl = o.kind === 'skill' ? 1 : Math.min(s.maxLv, cur + upStep(s));
  const rep = o.kind === 'skill' && SLOT_FORM(s.form) && attackSlotsUsed(R) >= SLOT_MAX ? oldestSlot(R) : null;
  const lv0 = rep ? Math.min(s.maxLv, R.skills[rep]) : nl;
  return { title: (o.kind === 'skill' ? '學會 ' : '') + s.name.split(' ')[0], sub: `${STYLE_NAME[s.style] || FORM_NAME[s.form]}　Lv${lv0}／${s.maxLv}${rep ? `　取代 ${R.D.skills[rep].name.split(' ')[0]}` : ''}`, desc: styleDesc(s, lv0, o.id) + (EVO[o.id] ? `（滿級＋${AUGS[EVO[o.id][0]].name}可進化）` : ''), icon: s.icon, r: o.kind === 'skill' ? 1 : 0 };
}
const upStep = s => s.maxLv >= 10 ? 2 : 1;   // 技能池 5 級：每次 +1
function choose(R, i) {
  const pd = R.pending;
  if (!pd) return;
  const o = pd.opts[i];
  if (o) {
    R.log.picks.push(optKey(R, o));
    for (const x of pd.opts) R.log.offered.push(optKey(R, x));
    R.log.events.push({ lv: R.lv, tier: R.tier, opts: pd.opts.map(x => optKey(R, x)), pick: i });
    if (o.kind === 'card') R.cards[o.id] = (R.cards[o.id] || 0) + 1;
    else if (o.kind === 'stat') R.stats[o.id] += 3;
    else if (o.kind === 'aug') R.augs[o.id] = al(R, o.id) + 1;
    else if (o.kind === 'mod') { R.mods = R.mods || {}; R.mods[o.id] = (R.mods[o.id] || []).concat(o.mod); }
    else if (o.kind === 'evo') { R.evo = R.evo || {}; R.evo[o.id] = true; R.banners.push({ s: '進化！' + EVO[o.id][1], t: 0 }); }
    else if (o.kind === 'skill') {
      const s = R.D.skills[o.id];
      const rep = SLOT_FORM(s.form) && attackSlotsUsed(R) >= SLOT_MAX ? oldestSlot(R) : null;
      R.skills[o.id] = rep ? Math.min(s.maxLv, R.skills[rep]) : 1;
      if (rep) { delete R.skills[rep]; delete R.cds[rep]; }
    }
    else if (o.kind === 'skillup') { const s = R.D.skills[o.id]; R.skills[o.id] = Math.min(s.maxLv, R.skills[o.id] + upStep(s)); }
  }
  R.pending = null;
  R.p.inv = Math.max(R.p.inv, 800);
  if (R.queue && R.queue.length) queuePick(R, R.queue.shift());
}
/* 自動選：攻擊技 > 技能升級 > 稀有強化 > 主素質 */
function autoChoice(R) {
  const pd = R.pending;
  if (pd.kind === 'chest') { const V = { osiris: 95, hydra: 80, baphomet: 78, bathory: 76, doppel: 70, raydric: 74, ghostring: 75, dark_lord: 72, picky: 66, fabre: 64, sword_fish: 60, angeling: 62 }; let b = 0; pd.opts.forEach((o, i) => { if ((V[o.id] || 30) > (V[pd.opts[b].id] || 30)) b = i; }); return b; }
  const ei = pd.opts.findIndex(o => o.kind === 'evo');
  if (ei >= 0) return ei;   // 能進化一定選
  if (R.policy) {
    // 學出來的權重：職業細項 → 職業形態 → 全體細項 → 全體形態
    const P = R.policy, J = P[R.pathId] || {}, G = P['*'] || {};
    const val = o => { const k = optKey(R, o), t = k.split(':')[0]; const c = t === 'skill' || t === 'skillup' || t === 'swap' ? `${t}@${R.D.skills[o.id].form}` : t === 'mod' ? `mod@${o.mod}` : k;
      for (const v of [J[k], J[c], G[k], G[c]]) if (v != null) return v; return 0; };
    let bi = 0;
    pd.opts.forEach((o, i) => { if (val(o) > val(pd.opts[bi])) bi = i; });
    return bi;
  }
  const main = R.path.basic === 'magic' || mostlyMagic(R) ? 'int' : R.path.basic === 'bow' ? 'dex' : 'str';
  // 權重照亂選樣本的統計（tools/exp_pick_analysis.js）：升攻擊技＞被動、治療＞學新攻擊技（前兩招例外）＞體力＞其他素質
  const atkN = Object.keys(R.skills).filter(id => { const f = R.D.skills[id].form; return ACTIVE_FORMS.has(f) && f !== 'song' && f !== 'heal'; }).length;
  const score = o => {
    if (o.kind === 'skill' || o.kind === 'skillup') {
      const f = R.D.skills[o.id].form, attack = ACTIVE_FORMS.has(f) && f !== 'song' && f !== 'heal';
      if (o.kind === 'skill') return attack ? (atkN < 2 ? 100 : atkN < SLOT_MAX ? 88 : R.pending.kind === 'job' ? 80 : 0) : f === 'proc' ? 60 : 55;   // 首領獎勵的新職業技能值得換
      return attack ? 90 : f === 'heal' ? 70 : f === 'mastery' ? 45 : f === 'proc' ? 50 : 55;
    }
    if (o.kind === 'mod') return 86;
    if (o.kind === 'aug') return AUGS[o.id].forms ? 85 : o.id === 'bounty' ? 20 : 55 + AUGS[o.id].r * 15;
    return o.id === 'vit' ? 50 : o.id === main ? 45 : o.id === 'luk' || o.id === 'agi' ? 5 : 20;
  };
  let best = 0;
  pd.opts.forEach((o, i) => { if (score(o) > score(pd.opts[best])) best = i; });
  return best;
}
function mostlyMagic(R) { const ids = Object.keys(R.skills).filter(id => ACTIVE_FORMS.has(R.D.skills[id].form)); return ids.length && ids.filter(id => R.D.skills[id].magic).length * 2 >= ids.length; }

/* ---------- 首領、轉職 ---------- */
// 攻擊動作 450ms 播一輪；還沒播到七成就不重來，避免一抖一抖
const ATK_ANIM = 450;
function startAttack(p) { if (p.act === 'attack' && p.actT < (p.atkDur || ATK_ANIM) * 0.7) return; p.act = 'attack'; p.actT = 0; p.atkDur = 0; }
function spawnBoss(R) {
  const B = R.D.bosses[R.bossIdx];
  const k = mobScale(threat(R));
  const [bx, by] = spotNear(R, R.p.x, R.p.y, 400, 60);
  const final = R.bossIdx === R.D.bosses.length - 1;
  R.boss = {
    def: B, boss: true, x: bx, y: by,
    hp: Math.round(k.hp * TUNE.bossHp[R.bossIdx] * R.diff.hp), atk: Math.round(k.atk * TUNE.bossAtk[R.bossIdx] * R.diff.atk), speed: 70, cd: 1500, slamCd: 3500, summonCd: 8000,
    act: 'walk', actT: 0, dead: false, deadT: 0, flash: 0, burn: 0, burnT: 0,
  };
  R.boss.maxHp = R.boss.hp;
  R.mobs.push(R.boss);
  ev(R, 'boss');
  banner(R, `${B.name} 出現了！`, '#ff6b6b');
}
function bossDown(R, m) {
  R.shake = 18; R.stop = 220;
  banner(R, `擊敗 ${m.def.name}！`, '#ffd479');
  R.boss = null;
  R.bossIdx++;
  if (R.bossIdx >= R.D.bosses.length) { R.win = true; return end(R, '通關'); }
  // 撿光地上的東西，過幾秒換下一張圖
  for (const o of R.drops) if (o.kind !== 'potion') o.pull = true;
  for (const o of R.mobs) if (!o.dead && !o.boss) { o.dead = true; o.act = 'die'; o.actT = 0; o.deadT = 0; }
  R.shots = R.shots.filter(x => x.mine); R.travelT = 3200;
  const prev = R.job;
  R.tier = Math.min(R.path.steps.length - 1, R.bossIdx + 1);
  R.job = R.path.steps[R.tier];
  const d = derived(R);
  R.p.hp = d.maxHp;
  if (R.job !== prev) { ev(R, 'job'); fx(R, { kind: 'jobup', x: R.p.x, y: R.p.y }); }
  if (R.job !== prev) banner(R, `轉職成 ${R.D.jobs[R.job].name}！`, '#ffe27a');
  queuePick(R, 'job');
}
function end(R, why) { if (R.over) return; R.over = true; R.why = why; ev(R, R.win ? 'win' : 'lose'); }
function firstJob(R) {
  R.tier = 1; R.job = R.path.steps[1];
  R.p.hp = derived(R).maxHp;
  ev(R, 'job'); fx(R, { kind: 'jobup', x: R.p.x, y: R.p.y });
  banner(R, `轉職成 ${R.D.jobs[R.job].name}！`, '#ffe27a');
  queuePick(R, 'first');
}

/* ---------- 戰鬥 ---------- */
function nearest(R, x, y, maxD, filter) {
  let best = null, bd = maxD || 1e9;
  for (const m of R.mobs) { if (m.dead || (filter && !filter(m))) continue; const d = hyp(m.x - x, m.y - y); if (d < bd) { bd = d; best = m; } }
  return best;
}
function densest(R, maxD, r) {
  // 範圍技瞄準：射程內周圍怪最多的那隻
  let best = null, bn = -1;
  for (const m of R.mobs) {
    if (m.dead || hyp(m.x - R.p.x, m.y - R.p.y) > maxD) continue;
    let n = 0;
    for (const o of R.mobs) if (!o.dead && hyp(o.x - m.x, o.y - m.y) < r) n++;
    if (m.boss) n += 3;
    if (n > bn) { bn = n; best = m; }
  }
  return best;
}
function faceTo(R, f) { const p = R.p; if (f !== p.face && R.t >= (p.faceT || 0)) { p.face = f; p.faceT = R.t + 500; } }
function rollCrit(R, d) { return R.rnd() < d.crit; }
function basicAttack(R, d, tgt) {
  const p = R.p;
  if (basicKind(R) === 'melee') { p.face = tgt.x < p.x ? -1 : 1; p.faceT = R.t + 500; }   // 近戰出手當下面向目標（扇形判定看面向）
  p.swings++; ev(R, 'swing', basicKind(R));
  const hits = R.rnd() < (al(R, 'triple') ? 0.1 + 0.1 * al(R, 'triple') : 0) ? 3 : 1;
  const kind = basicKind(R);
  if (kind === 'melee') {
    const arc = al(R, 'wide') >= 3 ? 360 : 120 + 60 * al(R, 'wide');
    const range = (90 + 10 * al(R, 'wide')) * d.areaMul;
    const faceAng = p.face < 0 ? Math.PI : 0;
    fx(R, { kind: 'arc', x: p.x, y: p.y - 30, r: range, a0: faceAng, arc });
    for (const m of R.mobs) {
      if (m.dead) continue;
      const dx = m.x - p.x, dy = m.y - p.y, dd = hyp(dx, dy);
      if (dd > range + (m.boss ? 40 : 10)) continue;
      if (arc < 360) { let da = Math.atan2(dy, dx) - faceAng; da = Math.atan2(Math.sin(da), Math.cos(da)); if (Math.abs(da) > arc / 2 * Math.PI / 180 && dd > 30) continue; }
      for (let h = 0; h < hits; h++) { const c = rollCrit(R, d); hurtMob(R, m, d.atk * TUNE.basicMul * (R.tier ? 1 : 0.8) * (c ? d.critMul : 1) * (0.9 + R.rnd() * 0.2), 'basic', c ? '#ffef5a' : '#fff', c); }
      procs(R, d, m);
    }
  } else {
    const magic = kind === 'magic';
    for (let h = 0; h < hits; h++) {
      const c = rollCrit(R, d);
      const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x) + (h - (hits - 1) / 2) * 0.12;
      R.shots.push({ mine: true, x: p.x, y: p.y - 30, vx: Math.cos(ang) * 520, vy: Math.sin(ang) * 520, t: 0,
        v: (magic ? d.matk * 0.85 : d.atk) * TUNE.basicMul * (c ? d.critMul : 1), crit: c, pierce: magic ? 0 : 2 + al(R, 'wide'), split: magic ? al(R, 'wide') : 0, splash: magic ? 45 : 0,
        src: 'basic', color: magic ? '#9fd0ff' : '#ffe08a', hitSet: new Set(), proc: true });
    }
  }
}
const basicKind = R => R.tier === 0 ? 'melee' : R.path.basic;
function procs(R, d, m) {
  const asl = al(R, 'autospell') + (R.skills.sa_autospell || 0);   // 賢者的自動念咒技能也算
  if (asl && !m.dead && R.rnd() < 0.06 + 0.04 * asl) {
    const pool = Object.keys(R.skills).filter(id => /single|bolt|aoe|field|bomb/.test(R.D.skills[id].form));
    if (pool.length) fire(R, pool[Math.floor(R.rnd() * pool.length)], d, true);
    else autoBolt(R, d, m);
  }
  for (const [id, lv] of Object.entries(R.skills)) {
    const s = R.D.skills[id];
    if (s.form !== 'proc' || m.dead) continue;
    const ch = (s.procChance ? s.procChance[lv - 1] / 100 : 0.04 + 0.015 * lv) + 0.04 * al(R, 'm_proc');
    if (R.rnd() >= Math.min(0.5, ch)) continue;
    const base = s.magic ? d.matk : d.atk;
    hurtMob(R, m, base * (s.mult[lv - 1] || 1) * FORM_K.proc * masteryMul(R, 'proc'), id, '#ffb3f0');
    fx(R, { kind: 'text', x: m.x, y: m.y - 70, s: s.name, c: '#ffb3f0' });
  }
}

function autoBolt(R, d, m) {
  const n = Math.min(10, (al(R, 'autospell') + (R.skills.sa_autospell || 0)) * 2);
  R.shots.push({ mine: true, x: R.p.x, y: R.p.y - 40, tx: m, homing: true, vx: 0, vy: 0, t: 0, v: d.matk * n * 0.9, src: 'autospell', color: '#c8a6ff', size: 7, hitSet: new Set(), pierce: 0 });
  fx(R, { kind: 'text', x: R.p.x, y: R.p.y - 100, s: '雷擊術', c: '#c8a6ff' });
}
function skillReady(R, id, d) {
  const s = R.D.skills[id], lv = R.skills[id];
  if ((R.cds[id] || 0) > 0) return false;
  if (s.form === 'heal') return R.p.hp < d.maxHp * 0.65;
  if (s.form === 'song') return true;
  if (s.form === 'summon') return R.summons.filter(u => u.src === id).length < ((s.maxUnits ? s.maxUnits[lv - 1] : 1) + 1 + (lv >= 5 ? 1 : 0) + (hasMod(R, id, 'more') ? 1 : 0)) * (isEvo(R, id) ? 2 : 1);
  if (s.form === 'trap') return R.traps.filter(u => u.src === id).length < 3 + Math.floor(lv / 3) + al(R, 'area') + (hasMod(R, id, 'more') ? 2 : 0) && !!nearest(R, R.p.x, R.p.y, 260);
  if (s.style === 'aura') return !R.fields.some(f => f.src === id) && !!nearest(R, R.p.x, R.p.y, 240);
  if (s.style === 'trail') return !R.trails.some(t => t.src === id) && !!nearest(R, R.p.x, R.p.y, 300);
  if (s.style === 'nova') return !!nearest(R, R.p.x, R.p.y, novaR(R, s, lv, d) * 0.8);
  if (STYLE_RANGE[s.style]) return !!nearest(R, R.p.x, R.p.y, STYLE_RANGE[s.style]);
  return !!nearest(R, R.p.x, R.p.y, rangeOf(s, lv));
}
const rangeOf = (s, lv) => Math.max(s.form === 'single' && !s.magic ? 80 : 120, Math.min(380, (s.range[lv - 1] || 1) * CELL + 40));
const radiusOf = (R, s, lv, d) => Math.max(55, ((s.radius || 0) * 2 + 1 || (s.splash[lv - 1] || 1)) * CELL * 0.5 + 25) * d.areaMul;
function cooldownOf(s, lv) { return Math.max(s.cdMs[lv - 1] || 0, (s.delayMs[lv - 1] || 0) * 1.5, FORM_CD[s.form] || 2000); }
function hitsOf(s, lv) { const h = s.hits ? Math.abs(s.hits[lv - 1] || 1) : 1; return Math.min(10, Math.max(1, h)); }

function tryCast(R, d) {
  const p = R.p;
  if (p.cast) return;
  const ids = R.slots.filter(id => R.skills[id]);
  for (let k = 0; k < ids.length; k++) {
    const id = ids[(R.castRR + k) % ids.length];
    if (!skillReady(R, id, d)) continue;
    R.castRR = (R.castRR + k + 1) % Math.max(1, ids.length);
    const s = R.D.skills[id], lv = R.skills[id];
    const castMs = Math.min(TUNE.castCap, s.castMs[lv - 1] || 0) * d.castMul;
    shout(R, id);
    if (castMs > 120) { p.cast = { id, t: 0, dur: castMs }; startAttack(p); }
    else fire(R, id, d);
    R.cds[id] = cooldownOf(s, lv) * d.cdMul;
    return;
  }
}
function shout(R, id) {
  const s = R.D.skills[id];
  R.shout = { s: isEvo(R, id) ? EVO[id][1] : s.name.replace(/\s+[A-Za-z].*$/, ''), t: 0, c: ELEM_COLOR[s.element] || '#fff', evo: isEvo(R, id) };
}
function fire(R, id, d, echo) {
  const s = R.D.skills[id], lv = R.skills[id], p = R.p;
  const base = (s.magic ? d.matk : d.atk) * (s.mult[lv - 1] || 1) * (FORM_K[s.form] || 1) * masteryMul(R, s.form);
  const hits = hitsOf(s, lv);
  const color = ELEM_COLOR[s.element] || '#fff';
  startAttack(p);
  if (echo) fx(R, { kind: 'text', x: p.x, y: p.y - 118, s: s.name, c: color });
  ev(R, 'skill', id);
  const range = rangeOf(s, lv), rad = radiusOf(R, s, lv, d);
  const sty = s.style && STYLES[s.style];
  if (sty) sty(R, { id, s, lv, d, color, rad, p, tot: base * hits * (isEvo(R, id) ? 1.3 : 1) * (STYLE_K[s.style] || 1) });
  else if (s.form === 'single') {
    const m = nearest(R, p.x, p.y, range, x => x.boss) || nearest(R, p.x, p.y, range);
    if (m && hits >= 3) {
      // 連打花樣：對目標那一塊快速打 hits 下，每下是小範圍（音速投擲＝朝一個地方打八下）
      R.pulses.push({ x: m.x, y: m.y, r: 55 * d.areaMul, v: base * (1 + TUNE.cleave) * 0.75, n: hits, gap: 90, t: 0, k: 0, src: id, color, follow: m, rapid: id === RAPID_ID, stack: 0 });
      fx(R, { kind: 'skill', id, x: m.x, y: m.y, cx: p.x, cy: p.y });
    } else if (m) {
      const c = rollCrit(R, d), v = base * hits * (c ? d.critMul : 1);
      const mx0 = m.x, my0 = m.y;
      fx(R, { kind: 'skill', id, x: mx0, y: my0, cx: p.x, cy: p.y });
      hurtMob(R, m, v, id, color, c);
      fx(R, { kind: 'slash', x: mx0, y: my0 - 25, c: color });
      // 單體技附帶衝擊：目標周圍的怪受一部分傷害（割草模式下單體技才不會太吃虧）
      for (const o of R.mobs) if (o !== m && !o.dead && hyp(o.x - mx0, o.y - my0) < TUNE.cleaveR * d.areaMul) hurtMob(R, o, v * TUNE.cleave, id, color);
      if (!s.magic && !m.dead) procs(R, d, m);
    }
  } else if (s.form === 'bolt') {
    const m = nearest(R, p.x, p.y, range);
    if (m) fx(R, { kind: 'skill', id, x: m.x, y: m.y, cx: p.x, cy: p.y });
    if (m) R.shots.push({ mine: true, x: p.x, y: p.y - 40, tx: m, vx: 0, vy: 0, homing: true, t: 0, v: base * hits, src: id, color, size: 7, hitSet: new Set(), pierce: 0 });
  } else if (s.form === 'aoe' || s.form === 'bomb') {
    const n = s.form === 'bomb' ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const self = s.form === 'aoe' && (s.range[lv - 1] || 1) <= 2;
      const m = self ? null : s.form === 'bomb' ? null : densest(R, range, rad);
      const cx = m ? m.x : s.form === 'bomb' ? p.x + (R.rnd() - 0.5) * 300 : p.x, cy = m ? m.y : s.form === 'bomb' ? p.y + (R.rnd() - 0.5) * 300 : p.y;
      if (s.magic && hits >= 3 && s.form === 'aoe') {
        // 轟炸花樣：多段魔法改成在範圍內隨機落點連續轟（雷爆術、怒雷強擊）
        const n = Math.min(8, hits);
        R.pulses.push({ x: cx, y: cy, spread: rad, r: Math.max(45, rad * 0.55), v: base * hits / n * 1.5, n, gap: 110, t: 0, k: 0, src: id, color });
        fx(R, { kind: 'skill', id, x: cx, y: cy, cx: p.x, cy: p.y });
      } else {
        fx(R, { kind: 'skill', id, x: cx, y: cy, cx: p.x, cy: p.y });
        blast(R, cx, cy, rad, base * hits, id, color, d);
      }
    }
  } else if (s.form === 'field') {
    const m = densest(R, range, rad);
    const dur = (s.duration && s.duration[lv - 1] ? s.duration[lv - 1] : 3) * 1000;
    if (m) fx(R, { kind: 'skill', id, x: m.x, y: m.y, cx: p.x, cy: p.y });
    // 地面分支：擴大、持久、烈焰；進化＝跟著自己走
    const E = isEvo(R, id), gx = E ? p.x : m && m.x, gy = E ? p.y : m && m.y;
    if (m) R.fields.push({ follow: E, x: gx, y: gy, r: rad * (hasMod(R, id, 'wide') ? 1.4 : 1), t: 0, dur: Math.min(8000, Math.max(2000, dur)) * (hasMod(R, id, 'long') ? 1.6 : 1), tick: 0,
      v: base * Math.max(1, hits / 3) * (hasMod(R, id, 'burn') ? 1.5 : 1) * (E ? 1.3 : 1), src: id, color });
  } else if (s.form === 'trap') {
    const m = nearest(R, p.x, p.y, 260);
    const ang = m ? Math.atan2(m.y - p.y, m.x - p.x) : R.rnd() * 6.28;
    // 丟到最近的怪腳邊（放身邊要等怪踩，割草時常常炸空）
    const tx = m ? m.x : p.x + Math.cos(ang) * 70, ty = m ? m.y : p.y + Math.sin(ang) * 70;
    const E = isEvo(R, id);
    R.traps.push({ x: tx, y: ty, t: 0, r: rad * (hasMod(R, id, 'wide') ? 1.5 : 1) * (E ? 1.5 : 1), v: base * hits * (E ? 1.3 : 1), src: id, color, chain: E || hasMod(R, id, 'chain') });
  } else if (s.form === 'summon') {
    R.summons.push({ x: p.x + 30, y: p.y, t: 0, dur: 25000 * (hasMod(R, id, 'long') ? 2 : 1), cd: 0, v: Math.max(d.atk, d.matk) * (0.6 + 0.12 * lv) * FORM_K.summon * 2 * masteryMul(R, 'summon') * (hasMod(R, id, 'strong') ? 1.5 : 1) * (isEvo(R, id) ? 1.5 : 1), src: id, color, name: s.name });
  } else if (s.form === 'heal') {
    const v = d.matk * (1.5 + 0.4 * lv) + d.maxHp * 0.08;
    p.hp = Math.min(d.maxHp, p.hp + v);
    num(R, p.x, p.y - 20, v, '#7dff8a');
    fx(R, { kind: 'skill', id, x: p.x, y: p.y, cx: p.x, cy: p.y });
    fx(R, { kind: 'ring', x: p.x, y: p.y, r: 60, c: '#7dff8a' });
    // 治療的聖光：身邊的怪也受傷（輔助系不只靠普攻）
    for (const m of R.mobs) if (!m.dead && hyp(m.x - p.x, m.y - p.y) < 90 * d.areaMul) hurtMob(R, m, v * 0.5, id, '#fffbb0');
  } else if (s.form === 'song') {
    R.song = { id, t: 0, dur: 15000, lv };
    fx(R, { kind: 'ring', x: p.x, y: p.y, r: 140, c: '#ffd2fa' });
  }
  if (!echo && ACTIVE_FORMS.has(s.form) && R.rnd() < 0.15 * al(R, 'echo')) fire(R, id, d, true);
}
/* ---------- 花樣（docs/EXPEDITION_SKILL_POOL.md）：c.tot＝這一招總傷害預算，各花樣自己分 ---------- */
// 角色每下重新出手的快速動作：照 RO 只有音速投擲有（使用者 2026-12-23）；其他連打照樣多段傷害，但角色只出手一次
const RAPID_ID = 'as_sonicblow';
const STYLE_K = { fan: 0.6, pierce: 0.55, nova: 0.85, boomerang: 0.55, barrage: 1.2, rain: 1.4, aura: 0.35, trail: 0.3, dash: 1.0, chain: 0.8, homing: 1.0 };
const STYLE_RANGE = { fan: 260, pierce: 300, boomerang: 280, barrage: 200, rain: 340, chain: 300, homing: 380, dash: 260 };
/* 流派改造（升級分支）：技能 2 級以後才出現，每招最多 2 個（使用者 2026-12-23 參考倖存者企劃） */
const MODS = {
  fan: { more: ['多重', '枚數 +2'], pierce: ['穿透', '每枚多穿透 2 隻'], burn: ['燃燒', '打中的怪燃燒 3 秒'] },
  pierce: { long: ['加長', '長度 +50%'], fork: ['分岔', '多 2 道'], echo: ['殘影', '0.6 秒後同一條線再打一次（60%）'] },
  nova: { twice: ['二段爆', '0.5 秒後再爆一次（60%）'], pull: ['吸引', '把範圍內的怪拉向自己'], freeze: ['冰凍', '30% 機率冰凍 1.5 秒'] },
  boomerang: { more: ['多重', '多 1 個'], big: ['巨大', '碰撞範圍與傷害 +40%'], seek: ['追獵', '飛出時追向最近的怪'] },
  barrage: { blast: ['爆裂', '最後一下炸開，範圍傷害'], wide: ['擴散', '範圍 +60%'], vamp: ['吸血', '每次命中回復 0.3% 最大 HP'] },
  rain: { more: ['增殖', '落點 +3'], burn: ['燃燒地帶', '落點留下 2 秒火焰'], focus: ['集中', '落點集中在怪最密的地方'] },
  aura: { wide: ['擴大', '範圍 +40%'], slow: ['減速', '範圍內的怪移動減半'], long: ['持久', '持續時間 ×2'] },
  trail: { wide: ['加寬', '每塊範圍 +50%'], long: ['延長', '持續時間 ×1.6'], blast: ['爆燃', '每塊消失時爆開'] },
  dash: { again: ['連衝', '衝完再衝向下一隻'], shock: ['衝擊波', '終點炸開'], guard: ['鐵壁', '衝刺後 1.5 秒減傷 50%'] },
  chain: { more: ['多跳', '跳躍 +3'], fork: ['分叉', '每次跳兩隻'], stun: ['麻痺', '25% 機率暈 1 秒'] },
  homing: { more: ['多發', '+2 發'], blast: ['爆炸', '命中時小範圍爆炸'], pierce: ['貫穿', '命中後轉向下一隻'] },
  orbit: { more: ['增加', '+2 顆'], wide: ['擴大', '半徑 +40%'], fast: ['快轉', '轉速 +60%'] },
  ground: { wide: ['擴大', '範圍 +40%'], long: ['持久', '持續時間 ×1.6'], burn: ['烈焰', '傷害 +50%'] },
  summon: { more: ['增員', '數量 +1'], strong: ['強化', '傷害 +50%'], long: ['持久', '存在時間 ×2'] },
  trap: { more: ['增設', '可設置 +2 個'], wide: ['擴大', '爆炸範圍 +50%'], chain: ['連鎖', '爆炸會引爆附近的陷阱'] },
};
const MOD_MAX = 2;
const hasMod = (R, id, k) => !!(R.mods && R.mods[id] && R.mods[id].includes(k));
const isEvo = (R, id) => !!(R.evo && R.evo[id]);
/* 進化＝改變玩法，不只是倍率（企劃草案：進化要改變技能行為）；傷害另 ×1.3 */
const EVO_DESC = {
  fan: '改成 360 度環射，枚數翻倍', pierce: '十字貫穿：四個方向同時發射', nova: '連環新星：三圈越炸越大',
  boomerang: '向四周丟出，數量翻倍', barrage: '每一下都炸開', rain: '全畫面轟炸，落點翻倍',
  aura: '冰封領域：範圍 ×1.5，每跳機率冰凍', trail: '軌跡每塊都會爆開、更寬', dash: '連續衝刺 3 隻',
  chain: '每次跳躍都炸開一圈', homing: '命中後分裂成 3 發', orbit: '球數翻倍，並不時射出追蹤彈',
  ground: '地面跟著自己走', summon: '數量翻倍、傷害 ×1.5', trap: '爆炸範圍 ×1.5，並引爆附近陷阱',
};
const novaR = (R, s, lv, d) => (80 + 16 * lv) * d.areaMul;
function target(R, range) { return nearest(R, R.p.x, R.p.y, range, x => x.boss) || nearest(R, R.p.x, R.p.y, range); }
function later(R, ms, fn) { R.pulses.push({ fn, n: 1, gap: 0, t: -ms, k: 0 }); }   // 延遲動作（殘影、二段爆）
function lineHit(R, x0, y0, ang, len, w, v, src, color, d) {
  const cx = Math.cos(ang), cy = Math.sin(ang);
  for (const m of R.mobs) {
    if (m.dead) continue;
    const dx = m.x - x0, dy = m.y - y0, along = dx * cx + dy * cy, off = Math.abs(dx * cy - dy * cx);
    if (along < -10 || along > len || off > w + (m.boss ? 20 : 0)) continue;
    const c = rollCrit(R, d); hurtMob(R, m, v * (c ? d.critMul : 1), src, color, c);
  }
  fx(R, { kind: 'beam', x: x0, y: y0 - 25, x2: x0 + cx * len, y2: y0 - 25 + cy * len, w, c: color });
}
function freezeMob(m, ms) { if (m.boss) { m.slow = ms; return; } m.stun = ms; m.slow = ms; m.frozen = true; }
const STYLES = {
  // 扇形：向目標方向齊發 2＋等級 枚
  fan(R, c) {
    const m = target(R, STYLE_RANGE.fan); if (!m) return;
    const E = isEvo(R, c.id);
    const n = (2 + c.lv + (hasMod(R, c.id, 'more') ? 2 : 0)) * (E ? 2 : 1), a0 = Math.atan2(m.y - c.p.y, m.x - c.p.x);
    const spread = E ? 6.283 * (n - 1) / n : Math.min(1.4, 0.18 * n);
    for (let i = 0; i < n; i++) {
      const a = a0 + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
      R.shots.push({ mine: true, x: c.p.x, y: c.p.y - 30, vx: Math.cos(a) * 480, vy: Math.sin(a) * 480, t: 0, life: 650, v: c.tot / Math.sqrt(n), src: c.id, color: c.color, size: 6, hitSet: new Set(), pierce: 1 + (hasMod(R, c.id, 'pierce') ? 2 : 0), burn: hasMod(R, c.id, 'burn') ? c.tot * 0.15 : 0 });
    }
    fx(R, { kind: 'skill', id: c.id, x: m.x, y: m.y, cx: c.p.x, cy: c.p.y });
  },
  // 穿刺：直線貫穿，每 2 級多一道
  pierce(R, c) {
    const m = target(R, STYLE_RANGE.pierce); if (!m) return;
    const n = 1 + Math.floor((c.lv - 1) / 2) + (hasMod(R, c.id, 'fork') ? 2 : 0), a0 = Math.atan2(m.y - c.p.y, m.x - c.p.x);
    const len = (240 + 25 * c.lv) * c.d.areaMul * (hasMod(R, c.id, 'long') ? 1.5 : 1);
    const dirs = isEvo(R, c.id) ? [0, 1.571, 3.142, 4.712] : [0];
    const shoot = (x, y, k) => { for (const o of dirs) for (let i = 0; i < n; i++) lineHit(R, x, y, a0 + o + (i - (n - 1) / 2) * 0.22, len, 26, c.tot * k, c.id, c.color, c.d); };
    const x0 = c.p.x, y0 = c.p.y;
    shoot(x0, y0, 1);
    if (hasMod(R, c.id, 'echo')) later(R, 600, () => shoot(x0, y0, 0.6));
    fx(R, { kind: 'skill', id: c.id, x: m.x, y: m.y, cx: c.p.x, cy: c.p.y });
  },
  // 新星：以自己為中心炸開
  nova(R, c) {
    const r = novaR(R, c.s, c.lv, c.d), p = c.p;
    const boom = (rr, k) => {
      if (hasMod(R, c.id, 'pull')) for (const m of R.mobs) if (!m.dead && !m.boss && hyp(m.x - p.x, m.y - p.y) < rr) { m.x += (p.x - m.x) * 0.4; m.y += (p.y - m.y) * 0.4; }
      blast(R, p.x, p.y, rr, c.tot * k, c.id, c.color, c.d);
      if (hasMod(R, c.id, 'freeze')) for (const m of R.mobs) if (!m.dead && hyp(m.x - p.x, m.y - p.y) < rr && R.rnd() < 0.3) freezeMob(m, 1500);
      fx(R, { kind: 'ring', x: p.x, y: p.y, r: rr, c: c.color });
    };
    if (isEvo(R, c.id)) { boom(r, 0.7); later(R, 300, () => boom(r * 1.4, 0.7)); later(R, 600, () => boom(r * 1.8, 0.7)); }
    else boom(r, 1);
    if (hasMod(R, c.id, 'twice')) later(R, 500, () => boom(r, 0.6));
    fx(R, { kind: 'skill', id: c.id, x: p.x, y: p.y, cx: p.x, cy: p.y });
  },
  // 迴旋：飛出去再飛回來，來回都打
  boomerang(R, c) {
    const m = target(R, STYLE_RANGE.boomerang); if (!m) return;
    const E = isEvo(R, c.id), big = hasMod(R, c.id, 'big');
    const n = (1 + Math.floor(c.lv / 2) + (hasMod(R, c.id, 'more') ? 1 : 0)) * (E ? 2 : 1), a0 = Math.atan2(m.y - c.p.y, m.x - c.p.x);
    for (let i = 0; i < n; i++) {
      const a = a0 + (E ? i * 6.283 / n : (i - (n - 1) / 2) * 0.5);
      R.shots.push({ mine: true, boomer: true, seek: hasMod(R, c.id, 'seek'), x: c.p.x, y: c.p.y - 30, vx: Math.cos(a) * 430, vy: Math.sin(a) * 430, t: 0, life: 1800, v: c.tot * (big ? 1.4 : 1), hitR: big ? 32 : 20, src: c.id, color: c.color, size: 9, hitSet: new Set(), pierce: 999, spin: true });
    }
    fx(R, { kind: 'skill', id: c.id, x: m.x, y: m.y, cx: c.p.x, cy: c.p.y });
  },
  // 連打：音速投擲真的分 n 下打；其他一擊打出 n 段的總傷害
  barrage(R, c) {
    const m = target(R, STYLE_RANGE.barrage); if (!m) return;
    const n0 = Math.min(14, Math.max(3, hitsOf(c.s, c.lv)) + c.lv - 1), n = c.id === RAPID_ID ? n0 : 1;
    const r = 55 * c.d.areaMul * (hasMod(R, c.id, 'wide') ? 1.6 : 1), E = isEvo(R, c.id), d = c.d;
    const q = { x: m.x, y: m.y, r, v: c.tot / n, n, gap: 85, t: 0, k: 0, src: c.id, color: c.color, follow: m, rapid: c.id === RAPID_ID };
    q.each = (x, y) => {
      if (hasMod(R, c.id, 'vamp')) R.p.hp = Math.min(d.maxHp, R.p.hp + d.maxHp * 0.003);
      if (E) blast(R, x, y, 70 * d.areaMul, q.v * 0.6, c.id, c.color, d);
    };
    if (hasMod(R, c.id, 'blast')) q.last = (x, y) => blast(R, x, y, 95 * d.areaMul, c.tot * 0.5, c.id, c.color, d);
    R.pulses.push(q);
    fx(R, { kind: 'skill', id: c.id, x: m.x, y: m.y, cx: c.p.x, cy: c.p.y });
  },
  // 轟炸：範圍內隨機落點連續轟
  rain(R, c) {
    const E = isEvo(R, c.id);
    const m = E ? null : densest(R, STYLE_RANGE.rain, c.rad) || target(R, STYLE_RANGE.rain);
    if (!m && !(E && nearest(R, c.p.x, c.p.y, 420))) return;
    const n = (3 + c.lv + (hasMod(R, c.id, 'more') ? 3 : 0)) * (E ? 2 : 1);
    const spread = E ? 420 : Math.max(c.rad, 110) * (hasMod(R, c.id, 'focus') ? 0.5 : 1);
    const q = { x: m ? m.x : c.p.x, y: m ? m.y : c.p.y, spread, r: Math.max(45, c.rad * 0.6), v: c.tot / (3 + c.lv) * 2, n, gap: E ? 70 : 120, t: 0, k: 0, src: c.id, color: c.color };
    if (hasMod(R, c.id, 'burn')) q.each = (x, y) => R.fields.push({ x, y, r: 40 * c.d.areaMul, t: 0, dur: 2000, tick: 0, tickMs: 500, v: q.v * 0.15, src: c.id, color: '#ff7b3a', small: true });
    R.pulses.push(q);
    fx(R, { kind: 'skill', id: c.id, x: q.x, y: q.y, cx: c.p.x, cy: c.p.y });
  },
  // 光環：跟著自己走的持續範圍，每 0.5 秒一跳
  aura(R, c) {
    const E = isEvo(R, c.id);
    const r = (70 + 12 * c.lv) * c.d.areaMul * (hasMod(R, c.id, 'wide') ? 1.4 : 1) * (E ? 1.5 : 1);
    R.fields.push({ follow: true, x: c.p.x, y: c.p.y, r, t: 0, dur: (4000 + 600 * c.lv) * (hasMod(R, c.id, 'long') ? 2 : 1), tick: 0, tickMs: 500, v: c.tot, src: c.id, color: c.color, slow: hasMod(R, c.id, 'slow'), freeze: E ? 0.15 : 0 });
    fx(R, { kind: 'skill', id: c.id, x: c.p.x, y: c.p.y, cx: c.p.x, cy: c.p.y });
  },
  // 軌跡：一段時間內走過的地方留下傷害區
  trail(R, c) {
    const E = isEvo(R, c.id);
    R.trails.push({ src: c.id, until: R.t + (3000 + 500 * c.lv) * (hasMod(R, c.id, 'long') ? 1.6 : 1), drop: 0, v: c.tot, color: c.color,
      r: 34 * c.d.areaMul * (hasMod(R, c.id, 'wide') ? 1.5 : 1) * (E ? 1.3 : 1), blastEnd: E || hasMod(R, c.id, 'blast') });
    fx(R, { kind: 'skill', id: c.id, x: c.p.x, y: c.p.y, cx: c.p.x, cy: c.p.y });
  },
  // 衝鋒：衝過目標，路上的怪都打；衝刺中短暫無敵
  dash(R, c) {
    let m = target(R, STYLE_RANGE.dash); if (!m) return;
    const times = isEvo(R, c.id) ? 3 : hasMod(R, c.id, 'again') ? 2 : 1, p = c.p;
    fx(R, { kind: 'skill', id: c.id, x: m.x, y: m.y, cx: p.x, cy: p.y });
    for (let k = 0; k < times && m; k++) {
      const a = Math.atan2(m.y - p.y, m.x - p.x), len = hyp(m.x - p.x, m.y - p.y) + 60;
      lineHit(R, p.x, p.y, a, len, 34, c.tot, c.id, c.color, c.d);
      p.x += Math.cos(a) * len; p.y += Math.sin(a) * len;
      if (hasMod(R, c.id, 'shock')) blast(R, p.x, p.y, 90 * c.d.areaMul, c.tot * 0.5, c.id, c.color, c.d);
      m = nearest(R, p.x, p.y, STYLE_RANGE.dash);
    }
    p.inv = Math.max(p.inv, 350);
    if (hasMod(R, c.id, 'guard')) p.guardUntil = R.t + 1500;
  },
  // 連鎖：打中後跳到附近的怪
  chain(R, c) {
    const m0 = target(R, STYLE_RANGE.chain); if (!m0) return;
    const E = isEvo(R, c.id), fork = hasMod(R, c.id, 'fork') ? 2 : 1;
    let budget = 3 + c.lv + (hasMod(R, c.id, 'more') ? 3 : 0);
    const hit = new Set([m0]), pts = [];
    let front = [m0], v = c.tot, from = { x: c.p.x, y: c.p.y };
    const strike = (m, src) => {
      pts.push([src.x, src.y], [m.x, m.y]);
      const cr = rollCrit(R, c.d); hurtMob(R, m, v * (cr ? c.d.critMul : 1), c.id, c.color, cr);
      if (hasMod(R, c.id, 'stun') && R.rnd() < 0.25 && !m.boss) { m.stun = 1000; }
      if (E) blast(R, m.x, m.y, 60 * c.d.areaMul, v * 0.5, c.id, c.color, c.d);
      fx(R, { kind: 'skillhit', id: c.id, x: m.x, y: m.y });
    };
    strike(m0, from); budget--;
    while (front.length && budget > 0) {
      v *= 0.85;
      const next = [];
      for (const f of front) for (let k = 0; k < fork && budget > 0; k++) {
        let b = null, bd = 170;
        for (const o of R.mobs) { if (o.dead || hit.has(o)) continue; const dd = hyp(o.x - f.x, o.y - f.y); if (dd < bd) { bd = dd; b = o; } }
        if (!b) break;
        hit.add(b); strike(b, f); budget--; next.push(b);
      }
      front = next;
    }
    for (let i = 0; i < pts.length; i += 2) fx(R, { kind: 'bolt', pts: [pts[i], pts[i + 1]], c: c.color });
  },
  // 追蹤彈：每級多一發，各追一隻
  homing(R, c) {
    const n = (c.lv + (hasMod(R, c.id, 'more') ? 2 : 0)) * (R.skills.pf_doublecasting && R.rnd() < 0.1 * R.skills.pf_doublecasting ? 2 : 1);
    const list = R.mobs.filter(m => !m.dead && hyp(m.x - c.p.x, m.y - c.p.y) < STYLE_RANGE.homing).sort((a, b) => hyp(a.x - c.p.x, a.y - c.p.y) - hyp(b.x - c.p.x, b.y - c.p.y));
    if (!list.length) return;
    for (let i = 0; i < n; i++) {
      const m = list[i % list.length];
      R.shots.push({ mine: true, x: c.p.x + (R.rnd() - 0.5) * 30, y: c.p.y - 40 - R.rnd() * 20, tx: m, vx: 0, vy: 0, homing: true, t: 0, v: c.tot / Math.sqrt(n), src: c.id, color: c.color, size: 7, hitSet: new Set(), pierce: 0,
        blastR: hasMod(R, c.id, 'blast') ? 50 * c.d.areaMul : 0, retarget: hasMod(R, c.id, 'pierce') ? 1 : 0, splitN: isEvo(R, c.id) ? 3 : 0 });
    }
    fx(R, { kind: 'skill', id: c.id, x: list[0].x, y: list[0].y, cx: c.p.x, cy: c.p.y });
  },
};
const ELEM_COLOR = { fire: '#ff7b3a', water: '#6fc3ff', wind: '#c8a6ff', earth: '#c9a86a', holy: '#fff2a8', shadow: '#b07cff', ghost: '#d0d0ff', poison: '#8be36a', undead: '#9a9a9a', neutral: '#ffffff' };
function blast(R, x, y, r, v, src, color, d) {
  fx(R, { kind: 'blast', x, y, r, c: color });
  for (const m of R.mobs) if (!m.dead && hyp(m.x - x, m.y - y) < r + (m.boss ? 30 : 0)) { const c = rollCrit(R, d); hurtMob(R, m, v * (c ? d.critMul : 1), src, color, c); }
}

/* ---------- 怪 ---------- */
function spawnGroup(R, n, W) {
  const T = stage(R);
  const avgHp = T.mobs.reduce((a, m) => a + m.hp, 0) / T.mobs.length;
  const avgAtk = T.mobs.reduce((a, m) => a + m.atk, 0) / T.mobs.length || 1;
  const tw = T.mobs.reduce((a, m) => a + m.weight, 0);
  let r = R.rnd() * tw, def = T.mobs[0];
  for (const m of T.mobs) { if ((r -= m.weight) <= 0) { def = m; break; } }
  // 遠程怪最多佔場上三成（法老神殿七成以上是遠程，近戰職業會被射到死）
  if (def.ranged) {
    const live = R.mobs.filter(m => !m.dead), rg = live.filter(m => m.def.ranged).length;
    const melee = T.mobs.filter(m => !m.ranged);
    if (melee.length && rg + n > Math.max(3, (live.length + n) * TUNE.rangedShare)) def = melee[Math.floor(R.rnd() * melee.length)];
  }
  const dist = (W || 900) * 0.6 + 60;
  const gAng = R.rnd() * Math.PI * 2;   // spawnSpread＝每隻偏離整群方向的最大角度（π＝完全四面八方）
  const k = mobScale(threat(R));
  for (let i = 0; i < n; i++) {
    const elite = R.t > 45000 && R.rnd() < 0.02;
    const hp = Math.round(k.hp * Math.sqrt(def.hp / avgHp) * (elite ? 6 : 1) * R.diff.hp);
    // 每隻各自從隨機方向進場（原本一整群從同一邊來）
    const ang = gAng + (R.rnd() - 0.5) * 2 * TUNE.spawnSpread, [sx, sy] = spotNear(R, R.p.x, R.p.y, dist, 160, ang);
    R.mobs.push({
      def, elite, x: sx, y: sy,
      hp, maxHp: hp, atk: Math.round(k.atk * Math.sqrt((def.atk || avgAtk) / avgAtk) * (elite ? 2 : 1) * (def.ranged ? TUNE.rangedAtk : 1) * R.diff.atk),
      speed: (def.ranged ? 55 : 75) + R.rnd() * 25, cd: 800 + R.rnd() * 800,
      act: 'walk', actT: R.rnd() * 1000, burn: 0, burnT: 0, dead: false, deadT: 0, flash: 0, stun: 0,
    });
  }
}
function hurtPlayer(R, v, src) {
  const p = R.p, d = derived(R);
  if (p.inv > 0) return;
  if (src !== 'slam' && R.rnd() < d.flee) { num(R, p.x, p.y - 20, 0, '#aaa'); return; }
  if (al(R, 'guard') && R.rnd() < 0.04 * al(R, 'guard')) { p.inv = 1000; fx(R, { kind: 'ring', x: p.x, y: p.y, r: 40, c: '#fff6a0' }); return; }
  v *= (1 - d.dr) * (1 - d.gearDef);
  if (R.t < (R.p.guardUntil || 0)) v *= 0.5;   // 衝鋒的鐵壁分支
  if (al(R, 'guard') && p.hp < d.maxHp * 0.3) v *= 1 - 0.1 * al(R, 'guard');
  R.log.taken[src] = (R.log.taken[src] || 0) + v;
  p.hp -= v; p.hurtT = 220; ev(R, 'hurt');
  if (src === 'melee' && eff(R, 'thorns')) for (const m of R.mobs) if (!m.dead && hyp(m.x - p.x, m.y - p.y) < 70) hurtMob(R, m, Math.max(d.atk, d.matk) * eff(R, 'thorns'), 'thorns', '#ffd0a0');
  num(R, p.x, p.y - 20, v, '#ff5a5a');
  if (p.hp <= 0) {
    if (eff(R, 'revive') > (R.revived || 0)) { R.revived = (R.revived || 0) + 1; p.hp = d.maxHp * 0.5; p.inv = 2500; banner(R, '復活！', '#9fffd0'); ev(R, 'revive'); fx(R, { kind: 'jobup', x: p.x, y: p.y }); return; }
    p.hp = 0; end(R, '倒下了');
  }
}
// 藥水掉在地上、碰到當場喝（不能存，使用者 2026-12-23）；不會被拾取範圍吸過來，要自己走過去
function usePotion(R) {
  const p = R.p, d = derived(R);
  const v = d.maxHp * 0.35;
  p.hp = Math.min(d.maxHp, p.hp + v);
  num(R, p.x, p.y - 20, v, '#7dff8a');
}

function openBox(R) {
  const left = Object.keys(R.gear).filter(k => !R.gearGot[k]);
  if (!left.length) return;
  const slot = left[Math.floor(R.rnd() * left.length)];
  R.gearGot[slot] = true;
  banner(R, `取回裝備：${SLOT_NAME[slot] || slot}`, '#ffd76a');
}
/* ---------- 每拍 ---------- */
function step(R, dt, view) {
  if (R.over || R.pending) return;
  if (R.stop > 0) { R.stop -= dt; return; }
  const W = view ? view.w : 900;
  R.t += dt;
  const p = R.p, d = derived(R);
  p.ox = p.x; p.oy = p.y; if (p.hurtT > 0) p.hurtT -= dt;
  if (R.shout) { R.shout.t += dt; if (R.shout.t > 1100) R.shout = null; }
  if (!R.tier && (R.lv >= FIRST_JOB_LV || R.t >= FIRST_JOB_MS)) { firstJob(R); return; }
  if (R.travelT > 0) { R.travelT -= dt; if (R.travelT <= 0) { for (const g of R.drops) if (g.kind !== 'potion') take(R, g); R.drops = []; enterStage(R, R.bossIdx); banner(R, `前往 ${stage(R).name}`, '#9fe0ff'); return; } }
  // 移動
  let mx = R.input.x, my = R.input.y;
  if (mx || my) { p.manualUntil = R.t + 1500; p.goal = null; }
  else if (p.goal) {   // 點地面走過去
    p.manualUntil = R.t + 1500;
    if (hyp(p.goal.x - p.x, p.goal.y - p.y) < 8 || p.stuck > 400) { p.goal = null; p.stuck = 0; } else { const h = headTo(R, p.goal.x, p.goal.y); mx = h[0]; my = h[1]; }
  }
  else if (R.auto && R.t > p.manualUntil) {
    let near = R.boss && !R.boss.dead ? R.boss : nearest(R, p.x, p.y);
    // 近戰：身邊沒幾隻時先去砍弓手
    if (!(R.boss && !R.boss.dead) && basicKind(R) === 'melee') {
      let best = null, bd = 380;
      for (const m of R.mobs) { if (m.dead || !m.def.ranged) continue; const dd = hyp(m.x - p.x, m.y - p.y); if (dd < bd) { bd = dd; best = m; } }
      if (best && R.mobs.filter(m => !m.dead && hyp(m.x - p.x, m.y - p.y) < 90).length < 3) near = best;
    }
    const keep = basicKind(R) === 'melee' ? 60 : 180;
    let crowd = 0, cx = 0, cy = 0;
    for (const m of R.mobs) { if (m.dead) continue; const dd = hyp(m.x - p.x, m.y - p.y); if (dd < 75) { crowd++; cx += m.x - p.x; cy += m.y - p.y; } }
    const slam = R.slams.find(sl => !sl.done && hyp(p.x - sl.x, p.y - sl.y) < sl.r + 10);
    // 自動走位：藥水留到血少於六成再去吃（滿血碰到浪費），其他掉落照撿
    const hurt = p.hp < d.maxHp * 0.6;
    let drop = null, db = 1e9;
    for (const g of R.drops) { if (g.pull || (g.kind === 'potion' && !hurt)) continue; const q = hyp(g.x - p.x, g.y - p.y) * (g.kind === 'exp' ? 1 : g.kind === 'gold' ? 1.25 : 0.6); if (q < (g.kind === 'exp' || g.kind === 'gold' ? 330 : 260) && q < db) { db = q; drop = g; } }
    const chest = R.chest && !R.boss && R.gold >= chestPrice(R) ? R.chest : null;
    if (slam) { mx = p.x - slam.x || 1; my = p.y - slam.y; }
    // 被包圍就往外拉；連續拉 2 秒還甩不掉就回頭硬打 3 秒（不然會一直跑、一隻都沒殺）
    else if (R.t > (R.fightUntil || 0) && crowd >= (basicKind(R) === 'melee' ? 8 : 3) && (basicKind(R) !== 'melee' || p.hp < d.maxHp * 0.6)) {
      mx = -cx; my = -cy;
      R.fleeT = (R.fleeT || 0) + dt;
      if (R.fleeT > 2000) { R.fleeT = 0; R.fightUntil = R.t + 3000; }
    }
    else if (chest && crowd < 8) { const h = headTo(R, chest.x, chest.y); mx = h[0]; my = h[1]; }
    else if ((R.fleeT = 0) || (drop && crowd < (basicKind(R) === 'melee' ? 5 : 3))) { const h = headTo(R, drop.x, drop.y); mx = h[0]; my = h[1]; }
    else if (near) { const dd = hyp(near.x - p.x, near.y - p.y); if (dd > keep + 40) { const h = headTo(R, near.x, near.y); mx = h[0]; my = h[1]; } else if (dd < keep - 40 && basicKind(R) !== 'melee') { mx = p.x - near.x; my = p.y - near.y; } }
  }
  const ml = hyp(mx, my);
  const moving = !!ml;
  const spd = d.speed * (p.cast ? TUNE.castMove : 1);   // 詠唱中可以慢慢走
  if (moving) { const ok = moveBy(R, p, mx / ml * spd * dt / 1000, my / ml * spd * dt / 1000); p.stuck = ok ? 0 : (p.stuck || 0) + dt; }
  const reach = basicKind(R) === 'melee' ? 90 * d.areaMul : 300;
  const bossIn = R.boss && !R.boss.dead && hyp(R.boss.x - p.x, R.boss.y - p.y) <= reach + 40 ? R.boss : null;
  const tgt = bossIn || nearest(R, p.x, p.y, reach + 60);
  // 轉身：移動時看移動方向、站著看目標；至少隔 0.3 秒才再轉（兩邊都有怪時不會一直左右翻）
  if (mx || my) faceTo(R, Math.abs(mx) < Math.abs(my) * 0.3 ? p.face : mx < 0 ? -1 : 1);   // 幾乎上下走時不轉
  else if (tgt) faceTo(R, tgt.x < p.x ? -1 : 1);
  // 詠唱
  if (p.cast) { p.cast.t += dt; if (p.cast.t >= p.cast.dur) { const id = p.cast.id; p.cast = null; fire(R, id, d); } }
  for (const k in R.cds) R.cds[k] -= dt;
  R.slots = Object.keys(R.skills).filter(id => ACTIVE_FORMS.has(R.D.skills[id].form) && R.D.skills[id].form !== 'orbit');   // 環繞球常駐，不用施放
  R.castRR = R.castRR || 0;
  tryCast(R, d);
  // 普攻（詠唱中不打）
  p.atkCd -= dt;
  const songAspd = R.song && /assassincross|humming|serviceforyou|whistle/.test(R.song.id) ? 1.25 : 1;
  if (!p.cast && p.atkCd <= 0 && tgt && hyp(tgt.x - p.x, tgt.y - p.y) <= reach + 20) {
    p.atkCd = d.interval / songAspd;
    startAttack(p);
    basicAttack(R, d, tgt);
  }
  p.actT += dt;
  if (p.act === 'attack' && p.actT > (p.atkDur || ATK_ANIM) && !p.cast) { p.act = moving ? 'walk' : 'idle'; p.actT = 0; }
  else if (p.act !== 'attack') { const want = moving ? 'walk' : 'idle'; if (p.act !== want) { p.act = want; p.actT = 0; } }
  if (p.inv > 0) p.inv -= dt;
  const regen = (R.song && /appleidun|poembragi/.test(R.song.id) ? 0.02 : 0.006) + eff(R, 'regen');
  p.hp = Math.min(d.maxHp, p.hp + d.maxHp * regen * dt / 1000);
  if (R.song) { R.song.t += dt; if (R.song.t >= R.song.dur) R.song = null; else if (Math.floor((R.song.t - dt) / 1000) !== Math.floor(R.song.t / 1000)) for (const m of R.mobs) if (!m.dead && hyp(m.x - p.x, m.y - p.y) < 140 * d.areaMul) hurtMob(R, m, d.matk * 0.25 * R.song.lv, R.song.id, '#ffd2fa'); }
  // 落雷
  if (al(R, 'thunder')) {
    R.thunderCd -= dt;
    if (R.thunderCd <= 0) {
      R.thunderCd = 3000;
      const alive = R.mobs.filter(m => !m.dead);
      for (let i = 0; i < al(R, 'thunder') && alive.length; i++) {
        const m = alive.splice(Math.floor(R.rnd() * alive.length), 1)[0];
        fx(R, { kind: 'bolt', x: m.x, y: m.y });
        hurtMob(R, m, Math.max(d.atk, d.matk) * 1.5, 'thunder', '#b6a4ff');
      }
    }
  }
  if (eff(R, 'meteor')) {
    R.meteorCd = (R.meteorCd == null ? 2000 : R.meteorCd) - dt;
    if (R.meteorCd <= 0) { R.meteorCd = 4000; for (let i = 0; i < eff(R, 'meteor'); i++) { const m = nearest(R, p.x + (R.rnd() - .5) * 360, p.y + (R.rnd() - .5) * 360, 420); if (m) { fx(R, { kind: 'skill', id: 'wz_meteor', x: m.x, y: m.y, cx: p.x, cy: p.y }); blast(R, m.x, m.y, 85 * d.areaMul, Math.max(d.atk, d.matk) * 2.6, 'meteor', '#ff7b3a', d); } } }
  }
  if (al(R, 'orbit')) {
    const n = al(R, 'orbit') + 1, rr = 85 * d.areaMul;
    R.orbitA = (R.orbitA || 0) + dt * 0.0045;
    R.orbitHit = R.orbitHit || new Map();
    for (let i = 0; i < n; i++) {
      const a = R.orbitA + i * Math.PI * 2 / n, ox = p.x + Math.cos(a) * rr, oy = p.y - 20 + Math.sin(a) * rr;
      for (const m of R.mobs) if (!m.dead && hyp(m.x - ox, m.y - 25 - oy) < 26 && (R.orbitHit.get(m) || 0) < R.t) { R.orbitHit.set(m, R.t + 500); hurtMob(R, m, Math.max(d.atk, d.matk) * (0.4 + 0.1 * al(R, 'orbit')), 'orbit', '#e0f0ff'); }
    }
    if (R.orbitHit.size > 300) R.orbitHit.clear();
  }
  if (al(R, 'nova')) {
    R.novaCd = (R.novaCd == null ? 3000 : R.novaCd) - dt;
    if (R.novaCd <= 0) { R.novaCd = (6 - al(R, 'nova') * 0.6) * 1000; blast(R, p.x, p.y, 130 * d.areaMul, Math.max(d.atk, d.matk) * (1.2 + 0.3 * al(R, 'nova')), 'nova', '#ffe6a0', d); }
  }
  if (R.pendingBoom) { const list = R.pendingBoom; R.pendingBoom = null; for (const b of list) for (const m of R.mobs) if (!m.dead && hyp(m.x - b.x, m.y - b.y) < 70 * d.areaMul) hurtMob(R, m, b.v, 'explode', '#ff9a4a'); }
  // 地面、陷阱、召喚
  for (const f of R.fields) {
    f.t += dt; f.tick -= dt;
    if (f.follow) { f.x = p.x; f.y = p.y; }
    if (f.tick <= 0) { f.tick = f.tickMs || 1000; for (const m of R.mobs) if (!m.dead && hyp(m.x - f.x, m.y - f.y) < f.r) {
      hurtMob(R, m, f.v, f.src, f.color);
      if (f.slow) m.slow = 700;
      if (f.freeze && R.rnd() < f.freeze) freezeMob(m, 1200);
    } }
    if (f.blastEnd && f.t >= f.dur) blast(R, f.x, f.y, f.r * 1.6, f.v * 2, f.src, f.color, d);
  }
  R.fields = R.fields.filter(f => f.t < f.dur);
  // 軌跡：每 0.14 秒在腳下留一塊
  for (const tr of R.trails) {
    tr.drop -= dt;
    if (tr.drop <= 0) { tr.drop = 140; R.fields.push({ x: p.x, y: p.y, r: tr.r, t: 0, dur: 1800, tick: 0, tickMs: 400, v: tr.v * 0.4, src: tr.src, color: tr.color, small: true, blastEnd: tr.blastEnd }); }
  }
  R.trails = R.trails.filter(tr => R.t < tr.until);
  for (const tr of R.traps) {
    tr.t += dt;
    if (tr.t > 400 && !tr.done && R.mobs.some(m => !m.dead && hyp(m.x - tr.x, m.y - tr.y) < 26)) {
      tr.done = true; blast(R, tr.x, tr.y, tr.r, tr.v, tr.src, tr.color, d);
      if (tr.chain) for (const o of R.traps) if (!o.done && hyp(o.x - tr.x, o.y - tr.y) < 120) { o.done = true; blast(R, o.x, o.y, o.r, o.v, o.src, o.color, d); }   // 連鎖：引爆附近的陷阱（只傳一層）
    }
  }
  R.traps = R.traps.filter(tr => !tr.done && tr.t < 30000);
  for (const u of R.summons) {
    u.t += dt; u.cd -= dt;
    const m = nearest(R, u.x, u.y, 400);
    // 沒事時排在主角身後，各站各的位置；獵鷹用飛的（快、不怕牆）
    const fly = u.src === 'ht_blitzbeat', i = R.summons.indexOf(u), sp = (fly ? 320 : 200) * dt / 1000;
    const tx = m ? m.x : p.x - p.face * (30 + (i >> 1) * 26), ty = m ? m.y : p.y + (i % 2 ? 22 : -14);
    const dd = hyp(tx - u.x, ty - u.y); u.act = m && dd < 50 ? 'attack' : dd > (m ? 40 : 14) ? 'walk' : 'idle';
    if (Math.abs(tx - u.x) > 4) u.right = tx > u.x; else if (!m) u.right = p.face > 0;
    if (dd > (m ? 40 : 14)) { const k = Math.min(1, sp / dd), ux = (tx - u.x) * k, uy = (ty - u.y) * k; if (fly || !walkable(R, u.x, u.y)) { u.x += ux; u.y += uy; } else if (!moveBy(R, u, ux, uy) && !m && dd > 300) { u.x = p.x; u.y = p.y; } }
    if (m && dd < 50 && u.cd <= 0) { u.cd = 700; hurtMob(R, m, u.v, u.src, u.color);
      for (const o of R.mobs) if (o !== m && !o.dead && hyp(o.x - m.x, o.y - m.y) < 55) hurtMob(R, o, u.v * 0.5, u.src, u.color); fx(R, { kind: 'slash', x: m.x, y: m.y - 25, c: u.color }); }   // 濺射：割草時單打太吃虧
  }
  R.summons = R.summons.filter(u => u.t < u.dur);
  // 連打／轟炸：每隔 gap 落一下
  for (const q of R.pulses) {
    q.t += dt;
    while (q.k < q.n && q.t >= q.k * q.gap) {
      q.k++;
      if (q.fn) { q.fn(); continue; }
      if (q.follow && !q.follow.dead) { q.x = q.follow.x; q.y = q.follow.y; }
      let x = q.x, y = q.y;
      if (q.spread) { const a = R.rnd() * 6.283, r = Math.sqrt(R.rnd()) * q.spread; x += Math.cos(a) * r; y += Math.sin(a) * r; }
      fx(R, { kind: 'skillhit', id: q.src, x, y });
      // 物理連打：每一下角色都重新出手（快速動作），跳字往上疊開，看得出是連續打 n 下
      if (q.rapid) { p.act = 'attack'; p.actT = 0; p.atkDur = q.gap * 1.4; p.face = x < p.x ? -1 : 1; p.faceT = R.t + 500; }
      R.numDy = q.rapid ? q.k * 14 : 0;
      for (const m of R.mobs) if (!m.dead && hyp(m.x - x, m.y - y) < q.r + (m.boss ? 30 : 0)) { const c = rollCrit(R, d); hurtMob(R, m, q.v * (c ? d.critMul : 1), q.src, q.color, c); }
      R.numDy = 0;
      if (q.each) q.each(x, y);
      if (q.k === q.n && q.last) q.last(x, y);
    }
  }
  R.pulses = R.pulses.filter(q => q.k < q.n);
  // 環繞球（火狩、光獵）：等級 +1 顆繞身旋轉，碰到的怪受傷（同一隻 0.45 秒內只算一次）
  R.orbs.length = 0;
  for (const id in R.skills) {
    const s = R.D.skills[id];
    if (s.form !== 'orbit') continue;
    const E = isEvo(R, id);
    const lv = R.skills[id], n = (lv + 1 + (hasMod(R, id, 'more') ? 2 : 0)) * (E ? 2 : 1), rr = (id === 'al_ruwach' ? 105 : id === 'mg_sight' ? 75 : 90) * d.areaMul * (hasMod(R, id, 'wide') ? 1.4 : 1);
    const spin = R.t * (id === 'al_ruwach' ? -0.0032 : 0.004) * (hasMod(R, id, 'fast') ? 1.6 : 1);
    const v = (s.magic ? d.matk : d.atk) * FORM_K.orbit * (1 + 0.15 * lv) * masteryMul(R, 'orbit') * (E ? 1.3 : 1);
    // 進化：每 1.5 秒從環上射出一發追蹤彈
    if (E && (R.orbShot = (R.orbShot || 0) - dt) <= 0) { R.orbShot = 1500; const m = nearest(R, p.x, p.y, 380); if (m) R.shots.push({ mine: true, x: p.x, y: p.y - 40, tx: m, vx: 0, vy: 0, homing: true, t: 0, v: v * 3, src: id, color: ELEM_COLOR[s.element] || '#fff', size: 8, hitSet: new Set(), pierce: 0 }); }
    const color = ELEM_COLOR[s.element] || '#fff';
    for (let i = 0; i < n; i++) {
      const a = spin + i * 6.283 / n, ox = p.x + Math.cos(a) * rr, oy = p.y - 25 + Math.sin(a) * rr * 0.6;
      R.orbs.push({ id, x: ox, y: oy });
      for (const m of R.mobs) {
        if (m.dead || hyp(m.x - ox, m.y - 20 - oy) > 26 + (m.boss ? 20 : 0)) continue;
        const key = 'o_' + id;
        if ((m[key] || 0) > R.t) continue;
        m[key] = R.t + 450;
        const c = rollCrit(R, d); hurtMob(R, m, v * (c ? d.critMul : 1), id, color, c);
      }
    }
  }
  // 生怪、首領
  const B = R.D.bosses[R.bossIdx];
  if (B && !R.boss && R.travelT <= 0 && R.t >= BOSS_AT[R.bossIdx] * 1000) spawnBoss(R);
  const alive = R.mobs.reduce((a, m) => a + (m.dead ? 0 : 1), 0);
  R.spawnCd -= dt;
  const th = threat(R), cap = Math.min(TUNE.capMax, TUNE.capBase + th * TUNE.capPerLv);
  // 寶箱：場上最多一個，付金幣打開
  if (!R.chest && R.travelT <= 0) { R.chestCd -= dt; if (R.chestCd <= 0 && cardOpts(R).length) { const [x, y] = spotNear(R, p.x, p.y, 330, 260); R.chest = { x, y, t: 0 }; ev(R, 'chestup'); } }
  if (R.chest) {
    R.chest.t += dt;
    if (hyp(R.chest.x - p.x, R.chest.y - p.y) < 46 && R.gold >= chestPrice(R)) { R.gold -= chestPrice(R); R.chests++; fx(R, { kind: 'ring', x: R.chest.x, y: R.chest.y, r: 90, c: '#ffd76a' }); R.chest = null; R.chestCd = 9000; ev(R, 'chest'); queuePick(R, 'chest'); }
  }
  if (R.spawnCd <= 0 && R.travelT <= 0 && alive < (R.boss ? 10 : cap)) {
    spawnGroup(R, R.boss ? 3 : 5 + Math.floor(R.rnd() * 5), W);
    R.spawnCd = Math.max(450, 1700 - th * 30);
  }
  // 怪的行動：看得到主角就直衝，被擋住就照步數圖繞路
  if (R.arena && (!R.flow || R.t - R.flow.t > 300)) R.flow = { t: R.t, d: flood(R, p.x, p.y, 110) };
  for (const m of R.mobs) {
    m.actT += dt;
    if (m.flash > 0) m.flash -= dt;
    if (m.dead) { m.deadT += dt; continue; }
    if (m.burn > 0) { m.burn -= dt; m.burnT += dt; if (m.burnT >= 1000) { m.burnT = 0; hurtMob(R, m, m.burnV, 'burn', '#ff7b3a'); if (m.dead) continue; } }
    if (m.venom > 0) { m.venom -= dt; m.venomT = (m.venomT || 0) + dt; if (m.venomT >= 1000) { m.venomT = 0; hurtMob(R, m, m.venomV * m.venomN, 'venom', '#8be36a'); if (m.dead) continue; } if (m.venom <= 0) m.venomN = 0; }
    if (m.slow > 0) m.slow -= dt;
    if (m.stun > 0) { m.stun -= dt; if (m.stun <= 0) m.frozen = false; continue; }
    const dx = p.x - m.x, dy = p.y - m.y, dd = hyp(dx, dy) || 1;
    const rch = m.boss ? 70 : m.def.ranged ? 230 : 32;
    if (dd > rch) { const sp = m.speed * (m.slow > 0 ? 0.5 : 1); let ux = dx / dd, uy = dy / dd;
      if (R.arena) {
        if (dd > W * 0.75 + 420 && !m.boss) { const q = spotNear(R, p.x, p.y, W * 0.6 + 60, 160); m.x = q[0]; m.y = q[1]; }   // 被甩太遠的從旁邊補進來
        else if (!lineClear(R, m.x, m.y, p.x, p.y)) { const f = flowDir(R, R.flow.d, m.x, m.y); if (f) { const l = hyp(f[0], f[1]) || 1; ux = f[0] / l; uy = f[1] / l; } }
      }
      m.kx = m.x; m.ky = m.y; moveBy(R, m, ux * sp * dt / 1000, uy * sp * dt / 1000); if (m.act !== 'hit' && m.act !== 'attack') m.act = 'walk'; }
    if ((m.act === 'hit' || m.act === 'attack') && m.actT > 500) { m.act = 'walk'; m.actT = 0; }
    m.cd -= dt;
    if (dd <= rch + 4 && m.cd <= 0) {
      m.cd = m.boss ? 1600 : (m.def.ranged ? 2400 : 1500) + R.rnd() * 600;
      m.act = 'attack'; m.actT = 0;
      if (m.def.ranged) R.shots.push({ x: m.x, y: m.y - 30, vx: dx / dd * 260, vy: dy / dd * 260, atk: m.atk, t: 0 });
      else hurtPlayer(R, m.atk, m.boss ? 'boss' : 'melee');
    }
    if (m.boss) {
      m.slamCd -= dt;
      if (m.slamCd <= 0) { m.slamCd = 4200; R.slams.push({ x: p.x, y: p.y, r: 110, t: 0, atk: m.atk * 2.5 }); }
      m.summonCd -= dt;
      if (m.summonCd <= 0) { m.summonCd = 9000; if (alive < 16) spawnGroup(R, 5, W); }
    }
  }
  // 推開
  const SEP = 28, grid = new Map();
  for (const m of R.mobs) { if (m.dead) continue; const key = Math.floor(m.x / SEP) + ',' + Math.floor(m.y / SEP); let c = grid.get(key); if (!c) grid.set(key, c = []); c.push(m); }
  for (const m of R.mobs) {
    if (m.dead) continue;
    const gx = Math.floor(m.x / SEP), gy = Math.floor(m.y / SEP);
    for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) {
      const cell = grid.get((gx + ix) + ',' + (gy + iy));
      if (!cell) continue;
      for (const o of cell) {
        if (o === m) continue;
        const r = (m.boss || o.boss) ? 60 : SEP;
        const ddx = m.x - o.x, ddy = m.y - o.y, d2 = hyp(ddx, ddy);
        if (d2 > 0 && d2 < r) { const k = (r - d2) / r * 0.5; m.x += ddx / d2 * k * 4; m.y += ddy / d2 * k * 4; }
      }
    }
  }
  // 推擠、衝刺、吸引之後落在牆裡的退回去
  if (R.arena) {
    for (const m of R.mobs) if (!m.dead && !walkable(R, m.x, m.y)) { if (m.gx != null && walkable(R, m.gx, m.gy)) { m.x = m.gx; m.y = m.gy; } else { const q = spotNear(R, m.x, m.y, 30, 60); m.x = q[0]; m.y = q[1]; } } else { m.gx = m.x; m.gy = m.y; }
    if (!walkable(R, p.x, p.y)) { const tx = p.x, ty = p.y; p.x = p.ox; p.y = p.oy; for (let k = 1; k < 24; k++) { const x = p.ox + (tx - p.ox) * k / 24, y = p.oy + (ty - p.oy) * k / 24; if (!walkable(R, x, y)) break; p.x = x; p.y = y; } }
  }
  for (const sl of R.slams) { sl.t += dt; if (!sl.done && sl.t >= 1000) { sl.done = true; R.shake = 14; if (hyp(p.x - sl.x, p.y - sl.y) < sl.r) hurtPlayer(R, sl.atk, 'slam'); } }
  R.slams = R.slams.filter(s => s.t < 1300);
  // 彈
  for (const s of R.shots) {
    s.t += dt;
    if (s.homing) {
      if (s.tx.dead) { s.hit = true; continue; }
      const ddx = s.tx.x - s.x, ddy = s.tx.y - 30 - s.y, dd = hyp(ddx, ddy) || 1;
      s.vx = ddx / dd * 600; s.vy = ddy / dd * 600;
      if (dd < 18) {
        const m = s.tx;
        hurtMob(R, m, s.v, s.src, s.color); fx(R, { kind: 'blast', x: m.x, y: m.y, r: s.blastR || 26, c: s.color });
        if (s.blastR) for (const o of R.mobs) if (o !== m && !o.dead && hyp(o.x - m.x, o.y - m.y) < s.blastR) hurtMob(R, o, s.v * 0.5, s.src, s.color);
        // 分裂（追蹤彈進化）：往附近 3 隻各射一發；貫穿：轉向下一隻
        if (s.splitN) { const near = R.mobs.filter(o => !o.dead && o !== m && hyp(o.x - m.x, o.y - m.y) < 200).slice(0, s.splitN);
          for (const o of near) R.shots.push(Object.assign({}, s, { x: m.x, y: m.y - 30, tx: o, t: 0, v: s.v * 0.6, splitN: 0, retarget: 0, hitSet: new Set() })); }
        if (s.retarget > 0) { let b = null, bd = 220; for (const o of R.mobs) { if (o.dead || o === m) continue; const q = hyp(o.x - m.x, o.y - m.y); if (q < bd) { bd = q; b = o; } }
          if (b) { s.tx = b; s.retarget--; s.v *= 0.8; continue; } }
        s.hit = true; continue;
      }
    }
    if (s.boomer) {
      // 迴旋：0.45 秒後轉頭飛回自己，回程可以再打一次
      if (!s.back && s.t > 450) { s.back = true; s.hitSet = new Set(); }
      if (!s.back && s.seek) { const m = nearest(R, s.x, s.y + 30, 200); if (m) { const tx = m.x - s.x, ty = m.y - 30 - s.y, td = hyp(tx, ty) || 1; s.vx = tx / td * 430; s.vy = ty / td * 430; } }
      if (s.back) { const bx = p.x - s.x, by = p.y - 30 - s.y, bd = hyp(bx, by) || 1; s.vx = bx / bd * 520; s.vy = by / bd * 520; if (bd < 22) { s.hit = true; continue; } }
    }
    s.x += s.vx * dt / 1000; s.y += s.vy * dt / 1000;
    if (s.homing) continue;
    if (s.mine) {
      for (const m of R.mobs) {
        if (m.dead || s.hitSet.has(m) || hyp(m.x - s.x, m.y - 30 - s.y) > (m.boss ? 45 : s.hitR || 20)) continue;
        s.hitSet.add(m);
        hurtMob(R, m, s.v, s.src, s.crit ? '#ffef5a' : s.color, s.crit);
        if (s.burn) { m.burn = 3000; m.burnV = Math.max(m.burnV || 0, s.burn); }
        if (s.splash) for (const o of R.mobs) if (o !== m && !o.dead && hyp(o.x - m.x, o.y - m.y) < s.splash) hurtMob(R, o, s.v * 0.5, s.src, s.color);
        if (s.proc) procs(R, d, m);
        if (s.split > 0) for (let i = 0; i < s.split; i++) { const a = R.rnd() * 6.28; R.shots.push(Object.assign({}, s, { vx: Math.cos(a) * 480, vy: Math.sin(a) * 480, split: 0, t: 0, hitSet: new Set([m]), v: s.v * 0.6 })); }
        if (s.pierce-- <= 0) { s.hit = true; break; }
      }
    } else if (hyp(s.x - p.x, s.y - (p.y - 30)) < 20) { s.hit = true; hurtPlayer(R, s.atk, 'shot'); }
  }
  R.shots = R.shots.filter(s => !s.hit && s.t < (s.life || 1600));
  R.mobs = R.mobs.filter(m => !m.dead || m.deadT < 900);
  // 掉落：靠近自動撿
  for (const g of R.drops) {
    g.t += dt;
    const dd = hyp(p.x - g.x, p.y - g.y);
    if (g.t < 260) continue;   // 噴出來的動畫播完才能撿
    if (dd < d.pick && g.kind !== 'potion') g.pull = true;   // 進了拾取範圍就一路飛過來
    if (g.pull) { g.pv = Math.min(1100, (g.pv || 160) + dt * 1.6); const k = Math.min(1, g.pv * dt / 1000 / (dd || 1)); g.x += (p.x - g.x) * k; g.y += (p.y - g.y) * k; }
    if (dd < (g.kind === 'potion' ? 24 : 16)) { g.got = true; take(R, g); }
  }
  R.drops = R.drops.filter(g => !g.got && (g.t < 30000 || !/potion|stat/.test(g.kind)));
  // 連殺
  if (R.comboT > 0) { R.comboT -= dt; if (R.comboT <= 0) R.combo = 0; }
  R.multi = R.multi.filter(t => R.t - t < 600);
  // 多殺字樣不顯示（使用者 2026-12-23）
  if (false && R.multi.length >= 3 && !R.multiShown) { const n = R.multi.length; fx(R, { kind: 'text', x: p.x, y: p.y - 130, s: n >= 8 ? `${n} 殺！大屠殺！` : n >= 5 ? `${n} 殺！` : '三殺！', c: n >= 8 ? '#ff5a5a' : '#ffd479', big: true }); R.multiShown = true; }
  if (!R.multi.length) R.multiShown = false;
  age(R, dt);
}
function age(R, dt) {
  for (const f of R.fx) f.t += dt;
  R.fx = R.fx.filter(f => f.t < (f.kind === 'text' ? 900 : f.kind === 'levelup' || f.kind === 'jobup' ? 1200 : f.kind === 'bolt' ? 250 : 320));
  for (const n of R.nums) n.t += dt;
  R.nums = R.nums.filter(n => n.t < 700);
  for (const b of R.banners) b.t += dt;
  R.banners = R.banners.filter(b => b.t < 1800);
  if (R.shake > 0) R.shake = Math.max(0, R.shake - dt * 0.06);
}

const SLOT_NAME = { head_top: '頭上', head_mid: '頭中', head_bottom: '頭下', weapon: '武器', armor: '鎧甲', shield: '盾牌', garment: '披肩', footgear: '鞋子', accessory1: '飾品一', accessory2: '飾品二' };
/* 測試用：照「全套總共強幾成」分到各欄（武器管攻擊、防具管防禦與血量、飾品各一點） */
function sampleGear(total) {
  const W = { weapon: { atk: 0.6, matk: 0.6 }, armor: { def: 0.3, hp: 0.3 }, shield: { def: 0.2, hp: 0.1 }, garment: { def: 0.15, hp: 0.15 }, footgear: { def: 0.15, hp: 0.2 },
    head_top: { def: 0.1, hp: 0.1, atk: 0.1, matk: 0.1 }, head_mid: { def: 0.05, atk: 0.05, matk: 0.05 }, head_bottom: { def: 0.05, hp: 0.05 },
    accessory1: { atk: 0.12, matk: 0.12, hp: 0.05 }, accessory2: { atk: 0.13, matk: 0.13, hp: 0.05 } };
  const g = {};
  for (const [slot, w] of Object.entries(W)) { g[slot] = {}; for (const k in w) g[slot][k] = w[k] * total; }
  return g;
}
const ExpCore = { CARDS, CARD_SLOTS, CARD_MAX, BOSS_AT, SEGMENTS, chestPrice, eff, threat, walkable, enterStage, EVO, EVO_DESC, MODS, STYLES, TUNE, SLOT_NAME, sampleGear, gearBonus, FORM_K, create, step, choose, autoChoice, describe, derived, usePotion, expNeed, stage, AUGS, STAT_NAME, FORM_NAME, ACTIVE_FORMS, age };
root.ExpCore = ExpCore;
if (typeof module !== 'undefined' && module.exports) module.exports = ExpCore;
})(typeof window !== 'undefined' ? window : globalThis);
