/* 小遊戲（T93，使用者 2026-12-13）：主城遊樂區「小遊戲管理員」。
   怪物賽跑：6 隻怪賽跑、押一隻。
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

// 兩個遊戲都要連線：場次、牌面、結果與次數來自雲端
// ---- 怪物賽跑 ----
const RACE_LEN = 100;          // 跑道長
const RACE_STEP_MS = 150;      // 畫面一步 0.15 秒（一場約 10 秒）
const RACE_BETS = [10000, 100000, 1000000];
const RACE_DAILY = 10;         // 每隻角色每天 10 場
const RACE_ODDS_MAX = 30;      // 冷門最多 30 倍

/* 一隻跑者：底速＋爆發（爆發高的忽快忽慢、比較會爆冷） */
function raceStepOf(r, rnd) {
  return r.base * (0.4 + rnd() * 1.2) + (rnd() < r.burst ? 2 : 0);
}
/* 照 seed 重播 */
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
const RACE_ERRORS = {
  RACE_LIMIT: `今天的 ${RACE_DAILY} 場都跑完了，明天再來。`,
  RACE_GONE: '這一場已經結束了，請重新選。',
  RATE_LIMITED: '操作太頻繁，請稍後再試。',
};
const raceName = id => (MONSTERS[id] && MONSTERS[id].name) || id;
/* 目前場上的這一場：{ slot, card: { id, runners: [{ id, odds }] }, msg, busy }；沒有就是還沒拿到 */
let _race = { slot: null, card: null, msg: '', busy: false };
function raceCurrent() { return _race.slot === Number(currentSlot) ? _race.card : null; }
function raceNote(slot, card, used) {
  _race.slot = slot; _race.card = card; _race.msg = '';
  const q = minigameDay();
  if (q && typeof used === 'number') q.race = used;
}
async function miniPost(path, body) {
  const c = typeof cloudConf === 'function' ? cloudConf() : null;
  if (!c) return { error: 'NO_CLOUD', msg: '小遊戲要登入雲端存檔才能玩。' };
  try {
    const r = await cloudPost(path, Object.assign({ token: c.token }, body));
    if (r.status === 200) return { data: r.data };
    const error = r.data.error || 'SERVER_ERROR';
    if (['OTHER_DEVICE', 'INVALID_TOKEN', 'ACCOUNT_BANNED'].includes(error)) cloudHandleError(error, r.data);
    return { error, status: r.status, msg: RACE_ERRORS[error] || cloudErr(error) };
  } catch (e) { return { error: 'NETWORK', msg: '連不上雲端，請稍後再試。' }; }
}
/* 向雲端拿這一場。上次押了卻沒收到結果的先補開獎，回傳那場的結果（沒有就 null） */
async function raceFetch() {
  if (!state || _race.busy) return null;
  const st = state, slot = Number(currentSlot);
  _race.busy = true;
  try {
    const late = st.racePend ? await raceSettle(st, slot) : null;
    if (state !== st || st.racePend) return null;   // 換了角色，或還是連不上
    if (late && late.ok) return late;
    const r = await miniPost('/race/card', { slot });
    if (state !== st) return null;
    if (r.data) raceNote(slot, r.data.card, r.data.used); else { _race.slot = slot; _race.card = null; _race.msg = r.msg; }
    return null;
  } finally { _race.busy = false; }
}
/* 送出 state.racePend 這一注。斷線的話留著，下次接著問同一場 */
async function raceSettle(st, slot) {
  const p = st.racePend;
  const r = await miniPost('/race/run', { slot, card: p.card, pick: p.pick, bet: p.bet });
  if (state !== st || st.racePend !== p) return { ok: false, msg: '' };   // 等的時候換了角色：那隻角色下次再補
  if (!r.data) {
    _race.msg = r.msg;
    // 確定沒有開跑的才退押注；連不上、伺服器出錯、登入失效的留著下次補
    if (['RACE_GONE', 'RACE_LIMIT', 'INVALID_INPUT'].includes(r.error)) {
      st.racePend = null;
      st.gold += p.bet; zenyIn('race', p.bet);
      _race.card = null;
      saveGame();
    }
    return { ok: false, msg: r.msg };
  }
  const d = r.data, win = d.payout > 0;
  st.racePend = null;
  if (win) { st.gold += d.payout; zenyIn('race', d.payout); }
  raceNote(slot, d.next, d.used);
  logMsg(win ? `🏁 怪物賽跑：${raceName(d.runners[d.pick].id)} 跑第一！押 ${d.bet.toLocaleString()}z 拿回 ${d.payout.toLocaleString()}z`
    : `🏁 怪物賽跑：${raceName(d.runners[d.winner].id)} 跑第一，押的 ${raceName(d.runners[d.pick].id)} 沒中（-${d.bet.toLocaleString()}z）`);
  if (typeof questCount === 'function') questCount('minigame', 1);
  saveGame();
  return { ok: true, race: { runners: d.runners }, pick: d.pick, bet: d.bet, winner: d.winner, payout: d.payout, frames: raceSimulate(d.runners, d.seed).frames };
}
/* 押注開跑：回傳 { ok, msg, race, pick, bet, winner, frames, payout } */
async function raceStart(pick, bet) {
  const q = minigameDay(), race = raceCurrent();
  if (!q) return { ok: false, msg: '沒有角色。' };
  if (_race.busy || state.racePend) return { ok: false, msg: '上一場還在等結果。' };
  if (!race) return { ok: false, msg: _race.msg || '場次還沒準備好。' };
  if (q.race >= RACE_DAILY) return { ok: false, msg: RACE_ERRORS.RACE_LIMIT };
  if (RACE_BETS.indexOf(bet) < 0) return { ok: false, msg: '押注金額不對。' };
  if (!race.runners[pick]) return { ok: false, msg: '先選一隻。' };
  if ((state.gold || 0) < bet) return { ok: false, msg: '鋅幣不夠。' };
  const st = state;
  st.racePend = { card: race.id, pick, bet };
  st.gold -= bet; zenyIn('race', -bet);
  if (!saveGame()) {
    st.racePend = null;
    st.gold += bet; zenyIn('race', bet);
    return { ok: false, msg: '存檔寫不進去，這場沒有押。' };
  }
  _race.busy = true;
  try { return await raceSettle(st, Number(currentSlot)); } finally { _race.busy = false; }
}

// ---- 卡片翻牌 ----
const FLIP_SIZE = 16;
// 會出現的卡片，先抓圖用（跟雲端的卡片表一致）
const FLIP_CARDS = ['poring_card', 'fabre_card', 'pupa_card', 'drops_card', 'lunatic_card', 'picky_card', 'chonchon_card',
  'rocker_card', 'spore_card', 'condor_card', 'savage_babe_card', 'hornet_card', 'thief_bug_card', 'yoyo_card', 'smokie_card',
  'marin_card', 'metaller_card', 'orc_warrior_card', 'zerom_card', 'kukre_card', 'ambernite_card', 'mandragora_card', 'wolf_card',
  'baphomet_card', 'osiris_card', 'doppelganger_card', 'golden_bug_card', 'maya_card', 'orc_hero_card', 'eddga_card',
  'phreeoni_card', 'pharaoh_card', 'drake_card', 'garm_card', 'turtle_general_card', 'poporing_card', 'hydra_card', 'andre_card',
  'deviruchi_card', 'sohee_card', 'munak_card', 'isis_card', 'marionette_card', 'dark_lord_card', 'ghostring_card', 'angeling_card'];
const FLIP_DAILY = 3;          // 每隻角色每天 3 局
const FLIP_REWARDS = [[12, 3], [15, 2], [18, 1]];   // 說明文字用：[幾步內, 轉蛋碎片]
const FLIP_ZENY = 20000;       // 超過最後一級的步數：安慰獎鋅幣

/* 目前這局：{ id, step, deck: 16 格（沒翻過的是 null）, open, matched, moves, done, reward }；沒有就是 null */
let _flip = null, _flipInfo = { slot: null, msg: '', busy: false };
function flipCurrent() { return _flipInfo.slot === Number(currentSlot) ? _flip : null; }
function flipNote(slot, used) {
  _flipInfo.slot = slot; _flipInfo.msg = '';
  const q = minigameDay();
  if (q && typeof used === 'number') q.flip = used;
}
/* 接著玩沒玩完的，或開新的一局 */
async function flipOpen() {
  if (!state || _flipInfo.busy) return null;
  const st = state, slot = Number(currentSlot);
  _flipInfo.busy = true;
  try {
    const r = await miniPost('/flip/open', { slot });
    if (state !== st) return null;
    _flip = null;
    if (!r.data) { _flipInfo.slot = slot; _flipInfo.msg = r.msg; return null; }
    flipNote(slot, r.data.used);
    flipReward(r.data.last);   // 上一局最後沒收到結果的在這裡領
    const g = r.data.game;
    if (!g) { _flipInfo.msg = `今天的 ${FLIP_DAILY} 局都玩過了，明天再來。`; return null; }
    const deck = Array(FLIP_SIZE).fill(null), matched = {};
    g.open.concat(g.matched).forEach(([i, id]) => { deck[i] = id; });
    g.matched.forEach(([i]) => { matched[i] = 1; });
    _flip = { id: g.id, step: g.step, deck, open: g.open.map(x => x[0]), matched, moves: g.moves, done: false, reward: null };
    if (st.flipGame !== g.id) { st.flipGame = g.id; saveGame(); }
    return _flip;
  } finally { _flipInfo.busy = false; }
}
/* 翻一張：回傳 { ok, msg, state: 'open'|'match'|'miss'|'done', a, b, reward } */
async function flipPick(i) {
  const f = flipCurrent();
  if (!f || f.done || _flipInfo.busy || !(i >= 0 && i < FLIP_SIZE) || f.matched[i] || (f.open.length < 2 && f.open.indexOf(i) >= 0)) return { ok: false };
  const st = state;
  _flipInfo.busy = true;
  try {
    const r = await miniPost('/flip/pick', { slot: Number(currentSlot), game: f.id, step: f.step, i });
    if (state !== st || _flip !== f) return { ok: false };
    if (!r.data) {
      if (r.error === 'FLIP_SYNC') _flip = null;   // 對不上：重新拿這一局
      return { ok: false, msg: r.error === 'FLIP_SYNC' ? '' : r.msg };
    }
    const d = r.data;
    if (f.open.length >= 2) f.open = [];
    f.deck[i] = d.card; f.step++; f.moves = d.moves;
    if (d.state === 'match' || d.state === 'done') { f.matched[d.a] = f.matched[d.b] = 1; f.open = []; } else f.open.push(i);
    if (d.state === 'done') { f.done = true; f.reward = flipReward(d.last); }
    return { ok: true, state: d.state, a: d.a, b: d.b, reward: f.reward };
  } finally { _flipInfo.busy = false; }
}
/* 發這一局的獎勵；state.flipGame 記著還沒領的是哪一局，領過就清掉 */
function flipReward(last) {
  if (!last || state.flipGame !== last.id) return null;
  state.flipGame = null;
  if (last.shards) addItem(GACHA_SHARD, last.shards, 'flip');
  if (last.zeny) { state.gold += last.zeny; zenyIn('flip', last.zeny); }
  logMsg(`🃏 卡片翻牌：${last.moves} 步配完！` + (last.shards ? `轉蛋碎片 ×${last.shards}` : `${last.zeny.toLocaleString()}z`));
  if (typeof questCount === 'function') questCount('minigame', 1);
  saveGame();
  return { shards: last.shards, zeny: last.zeny };
}
