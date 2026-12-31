/* ---------------- 地圖仇恨（強化敵人，使用者 2026-12-23）----------------
   在同一張圖一直打，怪物會為了復仇一起變強：每打倒 MAP_HATE_KILLS 隻升 1 級，最高 MAP_HATE_MAX 級，線性成長。
   滿級血 ×3、攻擊 ×2、掉落與卡片 ×3，中間照級數平均分；經驗不加。首領（勾了「首領實際開打」的除外）、護衛、挑戰、道館、攻城、趕路途中都不算。

     state.mapHate[地圖 id] = { k: 累積擊殺, on: 1 累積中, n: 累積當時幾隻滿級 }   沒有這筆＝0 級、維持（新地圖預設，跟以前一樣）

   強度在生怪當下決定，記在 mon.hate（攻擊、掉落都看它），所以切換開關不影響已經在場上的怪。
   離線：擊殺速度是線上實測的，每次擊殺一併記下 mon.hate（liveRate 的 hateN），結算用同一段的平均等級；離線期間不累積。 */
const MAP_HATE_KILLS = 10;   // 使用者 2026-12-23 上線當天調：200 → 50 → 10 隻一級；上限 50 → 100 → 30 級
const MAP_HATE_MAX = 30;
const MAP_HATE_FULL = MAP_HATE_KILLS * MAP_HATE_MAX;
const MAP_HATE_FULL_OLD = 5000;   // 沒有 n 的舊紀錄：50 隻 × 100 級
const MAP_HATE_HP = 2 / MAP_HATE_MAX, MAP_HATE_ATK = 1 / MAP_HATE_MAX, MAP_HATE_DROP = 2 / MAP_HATE_MAX;   // 掉落調高要一起看 scripts/gen_cloud_rules.js 的 DROP_MULT_MAX
const MAP_HATE_DOWN = 3;   // 倒下時所有地圖各退幾級

// 改過級距：舊紀錄照「離滿級的比例」換算（舊 50／100 級 → 新 15／30 級），不讓怪物瞬間變強
const mapHateRec = (mapId, who = state) => {
  const r = (who && who.mapHate && who.mapHate[mapId]) || null;
  if (r && r.n !== MAP_HATE_FULL) {
    r.k = Math.floor(Math.min(1, (r.k || 0) / (r.n || MAP_HATE_FULL_OLD)) * MAP_HATE_FULL);
    r.n = MAP_HATE_FULL;
  }
  return r;
};
function mapHateLevel(mapId, who = state) {
  const r = mapHateRec(mapId, who);
  return r ? Math.min(MAP_HATE_MAX, Math.floor((r.k || 0) / MAP_HATE_KILLS)) : 0;
}
const mapHateAtkMult = mon => 1 + MAP_HATE_ATK * ((mon && mon.hate) || 0);
const mapHateDropMult = lv => 1 + MAP_HATE_DROP * (lv || 0);

/* 生怪時呼叫（一般怪、勾了「首領實際開打」時出場的首領） */
function applyMapHate(mon) {
  const def = MONSTERS[mon.defId];
  if (!def || (def.isBoss && !isRoamingBoss(mon) && !mon.fieldBoss) || state.travel) return;
  mon.hate = mapHateLevel(state.mapId);
  if (mon.hate) mon.hp = mon.maxHp = Math.round(mon.maxHp * (1 + MAP_HATE_HP * mon.hate));
}
/* 打倒時呼叫。who＝正在玩的角色（隊友補刀也算他的） */
function mapHateKill(who, mon) {
  if (_offlineSampling || !mon || mon.hate == null) return;
  const r = mapHateRec(who.mapId, who);
  if (!r || !r.on || r.k >= MAP_HATE_FULL) return;
  r.k++;
  if (r.k % MAP_HATE_KILLS) return;
  const lv = mapHateLevel(who.mapId, who);
  logMsg(`😡 這張地圖的仇恨升到 ${lv} 級${lv >= MAP_HATE_MAX ? '（最高）' : ''}，怪物更強、掉落更多了。`, 'main');
}
/* 被打倒：所有地圖都退 MAP_HATE_DOWN 級（使用者 2026-12-23）。累積中的照樣繼續累積 */
function mapHateOnDown() {
  const all = state.mapHate || {};
  let n = 0;
  Object.keys(all).forEach(id => {
    const lv = mapHateLevel(id);
    if (!lv) return;
    all[id].k = Math.max(0, lv - MAP_HATE_DOWN) * MAP_HATE_KILLS;
    n++;
  });
  if (n) logMsg(`😡 你倒下了，怪物消了點氣：所有地圖的仇恨各退 ${MAP_HATE_DOWN} 級。`, 'main');
}

function setMapHateOn(on) {
  const id = state.mapId;
  if (!state.mapHate) state.mapHate = {};
  if (!state.mapHate[id]) state.mapHate[id] = { k: 0, on: 0, n: MAP_HATE_FULL };
  mapHateRec(id).on = on ? 1 : 0;
  saveGame();
}
/* 贖罪券：所有地圖歸零，之後各自重新累積。開關照舊；場上的怪換成新的強度 */
const HATE_TICKET = 'absolution_ticket', HATE_TICKET_PRICE = 10000;
ITEMS[HATE_TICKET] = { id: HATE_TICKET, imgId: 12265, name: '贖罪券', type: 'consumable', icon: '📜', weight: 1, sell: 1, buyPrice: HATE_TICKET_PRICE, clearMapHate: true,
  desc: '向被你打倒的怪物們贖罪。使用後，這個角色所有地圖的仇恨等級歸零，每張地圖重新累積。' };
if (!NPC_SHOPS.item.items.includes(HATE_TICKET)) NPC_SHOPS.item.items.push(HATE_TICKET);
function useHateTicket(itemId) {
  const all = state.mapHate || {};
  if (!Object.values(all).some(r => r && r.k > 0)) { logMsg('⚠️ 目前沒有任何地圖累積仇恨，不需要贖罪券。'); return false; }
  if (!removeItem(itemId, 1)) return false;
  Object.values(all).forEach(r => { r.k = 0; });
  if (!state.bossChallenge && !state.bossHunt && !state.dojo && !state.gvg && !state.vDuel) { state.monsters = []; state.monster = null; }
  logMsg('📜 使用了贖罪券，所有地圖的仇恨歸零了。', 'main');
  saveGame();
  return true;
}

/* ---- 地圖分頁的面板 ---- */
function mapHateBox(map) {
  if (!mobFieldOn(map)) return '';
  const r = mapHateRec(map.id), lv = mapHateLevel(map.id), on = !!(r && r.on);
  const max = lv >= MAP_HATE_MAX, into = ((r && r.k) || 0) % MAP_HATE_KILLS;
  const x = v => '×' + (+v.toFixed(2));
  const btn = (v, label) => `<button class="btn-chip ${on === v ? 'active' : ''}" onclick="setMapHateOn(${v});refreshMapHateBox(true)">${label}</button>`;
  return `<div class="boss-ch-box" id="map-hate-box">
    <div class="boss-ch-title">😡 地圖仇恨　${lv}／${MAP_HATE_MAX} 級</div>
    <div class="map-hate-now">怪物血 ${x(1 + MAP_HATE_HP * lv)}・攻擊 ${x(1 + MAP_HATE_ATK * lv)}・掉落與卡片 ${x(mapHateDropMult(lv))}</div>
    <div class="map-hate-bar"><i style="width:${max ? 100 : into / MAP_HATE_KILLS * 100}%"></i></div>
    <div class="map-hate-now">${max ? '已經是最高等級' : `再打倒 ${MAP_HATE_KILLS - into} 隻升級${on ? '' : '（維持中，不會增加）'}`}</div>
    <div class="map-hate-btns">${btn(true, '🔥 繼續累積')}${btn(false, '✋ 維持')}</div>
    <div class="boss-ch-hint">一直打同一張圖，怪物會為了復仇一起變強，掉落也更多；<b>經驗不會增加</b>，打得慢經驗就變少。每張圖分開算，首領不受影響（勾了「首領出現時實際開打」才會一起變強；離線不適用首領仇恨）。打不過就切「維持」；被打倒時，<b>所有地圖</b>各退 ${MAP_HATE_DOWN} 級；道具商人賣的「贖罪券」能把所有地圖歸零。離線照離開前的強度結算，不會再累積。</div>
  </div>`;
}
let _mapHateAt = 0;
function refreshMapHateBox(force) {
  if (typeof activeTab !== 'undefined' && activeTab !== 'map') return;
  const el = document.getElementById('map-hate-box');
  if (!el) return;
  const now = Date.now();
  if (!force && now - _mapHateAt < 3000) return;
  _mapHateAt = now;
  el.outerHTML = mapHateBox(currentMap());
}

/* ---- 戰鬥畫面正中間最下方：等級與開關（使用者 2026-12-23）---- */
function syncMapHateHud() {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let el = document.getElementById('bf-hate-hud');
  const show = !!state && !state.travel && !state.bossChallenge && !state.dojo && !state.gvg && !state.vDuel && !state.gmt && mobFieldOn(currentMap());
  if (!show) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('button');
    el.type = 'button';
    el.id = 'bf-hate-hud';
    el.className = 'bf-hate-hud';
    el.title = '點一下切換「繼續累積」與「維持」';
    el.onclick = e => {
      e.stopPropagation();
      const r = mapHateRec(state.mapId), on = !(r && r.on);
      setMapHateOn(on);
      syncMapHateHud();
      refreshMapHateBox(true);
      showToast(on ? '🔥 繼續累積仇恨：怪物會越來越強，掉落也越多' : '✋ 維持目前的仇恨等級');
    };
    scene.appendChild(el);
  }
  const r = mapHateRec(state.mapId), lv = mapHateLevel(state.mapId), on = !!(r && r.on);
  const pct = lv >= MAP_HATE_MAX ? 100 : ((r && r.k) || 0) % MAP_HATE_KILLS / MAP_HATE_KILLS * 100;
  const html = `😡 仇恨 ${lv} 級　${on ? '🔥 累積中' : '✋ 維持'}<i style="width:${pct}%"></i>`;
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
  el.classList.toggle('on', on);
}
