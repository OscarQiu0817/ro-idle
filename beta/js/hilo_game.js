/* 怪物比大小（使用者 2027-01-01）：取代怪物賽跑。看眼前這隻怪的等級，猜下一隻比牠高還是低；
   猜對獎勵往上升，可以收手領獎或繼續，猜錯只剩保底。不用押注，每個帳號每天 1 局。
   下一隻、次數、獎勵都由伺服器決定（world-chat src/hilo.ts），猜了才抽。
   正式開放（使用者 2027-01-01）；伺服器要先部署。改成 false＝換回賽跑，確認沒問題後再刪賽跑。 */
let HILO_OPEN = true;
const HILO_DAILY = 1;
/* 說明文字用，實際發多少照伺服器。連對幾次的轉蛋碎片、猜錯的保底；
   後段漲幅小，眼前的怪不好猜時收手比較划算（太陡的話一路猜到底就是最佳玩法） */
const HILO_PRIZE = [5, 8, 10, 12, 15], HILO_MISS = 1;
// 會出現的怪，等級都不同，不會平手（跟伺服器的名單一致）
const HILO_MOBS = ['poring', 'lunatic', 'fabre', 'hornet', 'rocker', 'spore', 'bigfoot', 'poporing', 'marin', 'wolf', 'orc_zombie', 'munak',
  'sohee', 'nightmare', 'phreeoni', 'angeling', 'baphomet', 'pharaoh', 'ghostring', 'deviruchi', 'dark_lord', 'medusa', 'turtle_general',
  'khalitzburg', 'incubus'];

const hiloLv = id => MONSTERS[id].level;
const hiloName = id => (MONSTERS[id] && MONSTERS[id].name) || id;
/* 目前這局：{ id, seen: [[怪物, 等級]] }，最後一隻是眼前這隻；沒有就是 null。info.slot＝哪個角色欄位問到的 */
let _hilo = null, _hiloInfo = { slot: null, msg: '', busy: false };
function hiloReady() { return _hiloInfo.slot === Number(currentSlot); }
function hiloCurrent() { return hiloReady() ? _hilo : null; }
const hiloWins = g => g.seen.length - 1;

/* 問伺服器目前的狀況；start＝開新的一局 */
async function hiloFetch(start) {
  if (!HILO_OPEN || !state || _hiloInfo.busy) return null;
  const st = state, slot = Number(currentSlot);
  _hiloInfo.busy = true;
  try {
    const r = await miniPost('/hilo/open', { slot, start: !!start });
    if (state !== st) return null;
    _hilo = null;
    _hiloInfo.slot = slot;
    if (!r.data) { _hiloInfo.msg = r.msg; return null; }
    const d = r.data, q = minigameDay();
    q.hilo = d.used;
    _hiloInfo.msg = typeof d.busy === 'number' ? `欄位 ${d.busy + 1} 的角色還有一局沒玩完，先用那隻角色玩完。` : '';
    const late = hiloReward(d.last);   // 上一局最後沒收到結果的在這裡領
    if (d.game) {
      _hilo = d.game;
      if (st.hiloId !== d.game.id) { st.hiloId = d.game.id; saveGame(); }
    }
    return { late };
  } finally { _hiloInfo.busy = false; }
}
/* 猜下一隻：up＝比較高。回傳 { ok, hit, seen, done } */
function hiloGuess(up) { return hiloSend('/hilo/pick', { up: !!up }); }
/* 收手領獎 */
function hiloStop() { return hiloSend('/hilo/stop', {}); }
async function hiloSend(path, more) {
  const g = hiloCurrent(), st = state;
  if (!g || _hiloInfo.busy) return { ok: false };
  _hiloInfo.busy = true;
  try {
    const r = await miniPost(path, Object.assign({ slot: Number(currentSlot), game: g.id, step: hiloWins(g) }, more));
    if (state !== st || _hilo !== g) return { ok: false };
    if (!r.data) {
      if (r.error === 'HILO_SYNC') { _hilo = null; _hiloInfo.slot = null; }   // 對不上：重新問這一局
      return { ok: false, msg: r.error === 'HILO_SYNC' ? '' : r.msg };
    }
    const d = r.data;
    if (d.seen) g.seen = d.seen;
    if (!d.last) return { ok: true, hit: d.hit, seen: g.seen };
    _hilo = null;
    return { ok: true, hit: d.hit, seen: d.last.seen, done: hiloReward(d.last) || d.last };
  } finally { _hiloInfo.busy = false; }
}
/* 發這一局的獎勵；state.hiloId 記著還沒領的是哪一局，領過就清掉 */
function hiloReward(last) {
  if (!last || state.hiloId !== last.id) return null;
  state.hiloId = null;
  addItem(GACHA_SHARD, last.shards, 'hilo');
  logMsg(`🔢 怪物比大小：${hiloWhy(last)}，轉蛋碎片 ×${last.shards}`);
  if (typeof questCount === 'function') questCount('minigame', 1);
  saveGame();
  return last;
}
function hiloWhy(last) { return last.end === 'miss' ? '猜錯了' : last.end === 'full' ? '全部猜對' : `連對 ${last.seen.length - 1} 次收手`; }

// ---- 畫面 ----
const HILO_SHOW_MS = 1100;   // 翻開下一隻後停多久才換過去
let _hiloShow = null, _hiloDone = null;   // 剛翻開的 { st, seen, hit }；剛結束的 { st, r }
function hiloCard(mob, cls, tag) {
  const id = mob && mob[0];
  return `<div class="hilo-card ${cls}"><span class="hilo-tag">${tag}</span><span class="hilo-pic">${id ? `<img src="${monsterImgSrc(id)}" alt="">` : '<b>?</b>'}</span>
    <span class="hilo-name">${id ? shopEsc(hiloName(id)) : '下一隻'}</span><span class="hilo-lv">${id ? `Lv ${mob[1]}` : 'Lv ?'}</span></div>`;
}
function hiloHtml() {
  if (!hiloReady()) {   // 還沒問過，或換了角色
    if (!_hiloInfo.busy) setTimeout(hiloLoad, 0);
    return '<div class="town-npc-say">正在連線…</div>';
  }
  const show = _hiloShow && _hiloShow.st === state ? _hiloShow : null;
  const g = hiloCurrent(), done = !show && !g && _hiloDone && _hiloDone.st === state ? _hiloDone.r : null;
  const seen = show ? show.seen : g ? g.seen : done ? done.seen : [];
  const lost = show ? !show.hit : !!done && done.end === 'miss';
  const wins = Math.max(0, seen.length - 1 - (lost ? 1 : 0)), dis = _hiloInfo.busy ? 'disabled' : '';
  const steps = `<div class="hilo-steps">${HILO_PRIZE.map((n, i) => `<span class="${i < wins ? 'on' : ''}">連對 ${i + 1}<b>×${n}</b></span>`).join('')}</div>`;
  const last = seen[seen.length - 1], prev = seen[seen.length - 2];
  let cards, say, btn = '';
  if (show) {
    cards = hiloCard(prev, '', '剛才') + hiloCard(last, show.hit ? 'hit' : 'miss', show.hit ? '猜對！' : '猜錯');
    say = show.hit ? '猜對了！' : '可惜，猜錯了。';
  } else if (g) {
    cards = hiloCard(last, '', '現在') + hiloCard(null, 'back', '？');
    say = `下一隻的等級比 <b>${shopEsc(hiloName(last[0]))}（Lv ${last[1]}）</b> 高還是低？`;
    btn = `<button class="btn-small" ${dis} onclick="hiloGo(true)">▲ 比較高</button><button class="btn-small" ${dis} onclick="hiloGo(false)">▼ 比較低</button>`
      + (wins ? `<button class="btn-small hilo-stop" ${dis} onclick="hiloTake()">收手，領 ${HILO_PRIZE[wins - 1]} 片</button>` : '');
  } else if (done) {
    cards = (prev ? hiloCard(prev, '', '') : '') + hiloCard(last, lost ? 'miss' : 'hit', '');
    say = `${hiloWhy(done)}　轉蛋碎片 <b>×${done.shards}</b>`;
  } else {
    cards = hiloCard(null, 'back', '？') + hiloCard(null, 'back', '？');
    say = shopEsc(_hiloInfo.msg) || '看等級猜下一隻，猜對越多拿越多。';
  }
  if (!show && !g) {
    const over = (minigameDay().hilo || 0) >= HILO_DAILY;
    btn = _hiloInfo.msg ? `<button class="btn-small" ${dis} onclick="hiloLoad()">重新整理</button>`
      : `<button class="btn-small" ${over ? 'disabled' : dis} onclick="hiloBegin()">${over ? '今天玩過了，明天再來' : '開始'}</button>`;
  }
  const lvs = HILO_MOBS.map(hiloLv);
  return `<div class="hilo-box">${steps}<div class="hilo-cards">${cards}</div><div class="town-npc-say" aria-live="polite">${say}</div><div class="hilo-btns">${btn}</div>
    ${seen.length > 1 ? `<div class="hilo-seen">出現過：${seen.map(([id, lv]) => `${shopEsc(hiloName(id))} ${lv}`).join(' → ')}</div>` : ''}</div>
    <div class="town-npc-hint">獎品是轉蛋碎片，猜錯剩 ${HILO_MISS} 片。共 ${HILO_MOBS.length} 種怪（Lv ${Math.min(...lvs)}～${Math.max(...lvs)}），同一局不會重複。每個帳號每天 ${HILO_DAILY} 局，沒玩完可以回來接著猜。</div>`;
}
async function hiloLoad(start) {
  if (_hiloInfo.busy) return;
  const st = state, r = await hiloFetch(start === true);
  if (r && r.late) _hiloDone = { st, r: r.late };
  mgRedraw('hilo', !!(r && r.late));
}
function hiloBegin() {
  _hiloDone = null;
  const p = hiloLoad(true);
  mgRedraw('hilo');
  return p;
}
async function hiloGo(up) {
  if (_hiloInfo.busy || (_hiloShow && _hiloShow.st === state)) return;
  const st = state, wait = hiloGuess(up);
  mgRedraw('hilo');
  const r = await wait;
  if (state !== st) return;
  if (!r.ok) { if (r.msg) showToast(r.msg); mgRedraw('hilo'); return; }
  const show = _hiloShow = { st, seen: r.seen.slice(), hit: r.hit };
  mgRedraw('hilo');
  setTimeout(() => {
    if (_hiloShow !== show) return;
    _hiloShow = null;
    if (r.done) _hiloDone = { st, r: r.done };
    if (state === st) mgRedraw('hilo', !!r.done);
  }, HILO_SHOW_MS);
}
async function hiloTake() {
  if (_hiloInfo.busy || (_hiloShow && _hiloShow.st === state)) return;
  const st = state, wait = hiloStop();
  mgRedraw('hilo');
  const r = await wait;
  if (state !== st) return;
  if (r.ok) _hiloDone = { st, r: r.done }; else if (r.msg) showToast(r.msg);
  mgRedraw('hilo', r.ok);
}
