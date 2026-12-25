/* 小遊戲（T93，使用者 2026-12-13）：主城遊樂區「小遊戲管理員」。
   怪物賽跑：6 隻怪賽跑、押一隻；開跑當下就決定結果、扣錢、發獎（畫面只是播出來，關掉也不影響）。
   卡片翻牌：4×4 翻牌配對 8 對卡片，步數少就給轉蛋碎片；每天 3 次有獎。
   每日次數記在 state.minigame = { day, race, flip }，照本機日期換日。 */

// ---- 共用 ----
function minigameDay() {
  const st = state;
  if (!st) return null;
  const day = typeof gmtToday === 'function' ? gmtToday() : new Date().toDateString();
  if (!st.minigame || st.minigame.day !== day) st.minigame = { day, race: 0, flip: 0 };
  return st.minigame;
}
function mgRng(seed) {   // 給定種子的亂數（同一場比賽重播一樣）
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---- 怪物賽跑 ----
const RACE_POOL = ['poring', 'drops', 'poporing', 'lunatic', 'fabre', 'pupa', 'chonchon', 'rocker', 'picky', 'condor',
  'roda_frog', 'savage_babe', 'desert_wolf_b', 'yoyo', 'smokie', 'spore', 'marin', 'thief_bug', 'hornet'];
const RACE_RUNNERS = 6;
const RACE_LEN = 100;          // 跑道長
const RACE_STEP_MS = 150;      // 畫面一步 0.15 秒（一場約 10 秒）
const RACE_BETS = [10000, 100000, 1000000];
const RACE_DAILY = 10;         // 每天 10 場
const RACE_EDGE = 0.9;         // 賠率打九折（莊家抽成，鋅幣回收）
const RACE_ODDS_MAX = 30;      // 冷門最多 30 倍

/* 一隻跑者：底速＋爆發（爆發高的忽快忽慢、比較會爆冷） */
function raceStepOf(r, rnd) {
  return r.base * (0.4 + rnd() * 1.2) + (rnd() < r.burst ? 2 : 0);
}
function raceSimulate(runners, seed) {
  const rnd = mgRng(seed);
  const pos = runners.map(() => 0);
  const frames = [pos.slice()];
  let winner = -1;
  for (let guard = 0; guard < 2000 && winner < 0; guard++) {
    runners.forEach((r, i) => { pos[i] += raceStepOf(r, rnd); });
    frames.push(pos.map(p => Math.min(RACE_LEN, p)));
    const best = Math.max.apply(null, pos);
    if (best >= RACE_LEN) winner = pos.indexOf(best);
  }
  return { frames, winner };
}
/* 開一場：抽 6 隻、給能力、試跑 300 次算賠率 */
function raceCreate(seed) {
  const rnd = mgRng(seed);
  const pool = RACE_POOL.filter(id => typeof MONSTERS === 'undefined' || MONSTERS[id]);
  const picked = [];
  while (picked.length < RACE_RUNNERS && pool.length) picked.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  const runners = picked.map(id => ({ id, base: 0.9 + rnd() * 0.2, burst: 0.03 + rnd() * 0.12 }));
  const wins = runners.map(() => 0);
  const N = 300;
  for (let k = 0; k < N; k++) wins[raceSimulate(runners, (seed ^ (k * 2654435761)) >>> 0).winner]++;
  runners.forEach((r, i) => {
    const p = Math.max(wins[i], 3) / N;
    r.odds = Math.min(RACE_ODDS_MAX, Math.max(1.1, Math.round(RACE_EDGE / p * 10) / 10));
  });
  return { seed: seed >>> 0, runners };
}
let _raceCard = null;   // 目前場上的這一場（還沒開跑）
function raceCurrent() {
  if (!_raceCard) _raceCard = raceCreate((Math.random() * 4294967296) >>> 0);
  return _raceCard;
}
/* 押注開跑：回傳 { ok, msg, race, pick, bet, winner, frames, payout } */
function raceStart(pick, bet) {
  const q = minigameDay();
  if (!q) return { ok: false, msg: '沒有角色。' };
  if (q.race >= RACE_DAILY) return { ok: false, msg: `今天的 ${RACE_DAILY} 場都跑完了，明天再來。` };
  if (RACE_BETS.indexOf(bet) < 0) return { ok: false, msg: '押注金額不對。' };
  if ((state.gold || 0) < bet) return { ok: false, msg: '鋅幣不夠。' };
  const race = raceCurrent();
  const r = race.runners[pick];
  if (!r) return { ok: false, msg: '先選一隻。' };
  const sim = raceSimulate(race.runners, race.seed ^ 0x9E3779B9);
  state.gold -= bet;
  q.race++;
  const win = sim.winner === pick;
  const payout = win ? Math.floor(bet * r.odds) : 0;
  if (payout) state.gold += payout;
  const name = id => (MONSTERS[id] && MONSTERS[id].name) || id;
  logMsg(win ? `🏁 怪物賽跑：${name(r.id)} 跑第一！押 ${bet.toLocaleString()}z 拿回 ${payout.toLocaleString()}z`
    : `🏁 怪物賽跑：${name(race.runners[sim.winner].id)} 跑第一，押的 ${name(r.id)} 沒中（-${bet.toLocaleString()}z）`);
  _raceCard = null;   // 下一場重新抽
  if (typeof questCount === 'function') questCount('minigame', 1);
  if (typeof saveGame === 'function') saveGame();
  return { ok: true, race, pick, bet, winner: sim.winner, frames: sim.frames, payout };
}

// ---- 卡片翻牌 ----
const FLIP_CARDS = ['poring_card', 'fabre_card', 'pupa_card', 'drops_card', 'lunatic_card', 'picky_card', 'chonchon_card',
  'rocker_card', 'spore_card', 'condor_card', 'savage_babe_card', 'hornet_card', 'thief_bug_card', 'yoyo_card', 'smokie_card',
  'marin_card', 'metaller_card', 'orc_warrior_card', 'zerom_card', 'kukre_card', 'ambernite_card', 'mandragora_card', 'wolf_card',
  'baphomet_card', 'osiris_card', 'doppelganger_card', 'golden_bug_card', 'maya_card', 'orc_hero_card', 'eddga_card',
  'phreeoni_card', 'pharaoh_card', 'drake_card', 'garm_card', 'turtle_general_card', 'poporing_card', 'hydra_card', 'andre_card',
  'deviruchi_card', 'sohee_card', 'munak_card', 'isis_card', 'marionette_card', 'dark_lord_card', 'ghostring_card', 'angeling_card'];
const FLIP_PAIRS = 8;
const FLIP_DAILY = 3;          // 每天 3 次有獎（之後還能玩，只是沒獎）
const FLIP_REWARDS = [[12, 3], [15, 2], [18, 1]];   // [幾步內, 轉蛋碎片]，由少到多（使用者 2026-12-20；原本 9 步 2 片、12 步 1 片）
const FLIP_ZENY = 20000;       // 超過最後一級的步數：安慰獎鋅幣

let _flip = null;   // { deck, open: [i], matched: {i:1}, moves, done, reward }
function flipNew(seed) {
  const rnd = mgRng(seed == null ? (Math.random() * 4294967296) >>> 0 : seed);
  const pool = FLIP_CARDS.filter(id => typeof ITEMS === 'undefined' || ITEMS[id]);
  const pick = [];
  while (pick.length < FLIP_PAIRS && pool.length) pick.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  const deck = pick.concat(pick);
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const q = minigameDay();
  _flip = { deck, open: [], matched: {}, moves: 0, done: false, reward: null, paid: !!(q && q.flip < FLIP_DAILY) };
  if (_flip.paid) q.flip++;   // 開局就算一次（不能翻到一半看情況放棄）
  return _flip;
}
function flipCurrent() { return _flip; }
/* 翻一張：回傳 { ok, state: 'open'|'match'|'miss'|'done', a, b } */
function flipPick(i) {
  const f = _flip;
  if (!f || f.done || f.deck[i] == null || f.matched[i] || f.open.indexOf(i) >= 0) return { ok: false };
  if (f.open.length >= 2) f.open = [];   // 上一對沒配到的蓋回去
  f.open.push(i);
  if (f.open.length < 2) return { ok: true, state: 'open' };
  const [a, b] = f.open;
  f.moves++;
  if (f.deck[a] !== f.deck[b]) return { ok: true, state: 'miss', a, b };
  f.matched[a] = f.matched[b] = 1;
  f.open = [];
  if (Object.keys(f.matched).length < f.deck.length) return { ok: true, state: 'match', a, b };
  f.done = true;
  if (typeof questCount === 'function') questCount('minigame', 1);
  f.reward = flipReward(f);
  return { ok: true, state: 'done', a, b, reward: f.reward };
}
function flipReward(f) {
  const r = { shards: 0, zeny: 0 };
  if (f.paid) {
    const hit = FLIP_REWARDS.find(([m]) => f.moves <= m);
    if (hit) r.shards = hit[1];
    else r.zeny = FLIP_ZENY;
    if (r.shards) addItem(typeof GACHA_SHARD !== 'undefined' ? GACHA_SHARD : 'gacha_shard', r.shards);
    if (r.zeny) state.gold += r.zeny;
    logMsg(`🃏 卡片翻牌：${f.moves} 步配完！` + (r.shards ? `轉蛋碎片 ×${r.shards}` : `${r.zeny.toLocaleString()}z`));
    if (typeof saveGame === 'function') saveGame();
  }
  return r;
}
