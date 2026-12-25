/* 新手開場：沉船（使用者 2026-12-24）
   新角色在進水的客艙醒來 → 用急救術救醒艾琳，她加入隊伍 → 一起到貨艙清掉波利 → 船長送整套新手裝 → 逃到主城。
   系統不另外開說明頁，劇情用到什麼就亮什麼，而且真的操作一次：受傷看血條、升級加素質、主城按「帶我去」。
   進度在 state.tut = { s: 目前這段, n: 打倒幾隻, gear: 裝備給過了 }，走完就刪掉；舊角色沒有這個欄位。
   船上兩張圖不接世界地圖，走完或略過才離得開（changeMap 會擋）。

   同伴的規則在 js/companions.js。 */
const SHIP_CABIN = 'ship_cabin';
const SHIP_HOLD = 'ship_hold';
const SHIP_KILLS = 3;
const SHIP_MOB = 'little_poring';
const COMPANION_NAME = MATES.irene.name;

if (!MAPS.some(m => m.id === SHIP_CABIN)) {
  MAPS.push({ id: SHIP_CABIN, imgId: 0, name: '沉船・客艙', monsters: [], bg: 'map-dungeon', lv: '', town: false });
  MAPS.push({ id: SHIP_HOLD, imgId: 0, name: '沉船・貨艙', monsters: [{ id: SHIP_MOB, weight: 1 }], bg: 'map-dungeon', lv: '', town: false, arena: true });
  [SHIP_CABIN, SHIP_HOLD].forEach(id => {
    MAP_FLOOR_GRF[id] = MAP_FLOOR_GRF.treasure01;
    MAP_BGM[id] = MAP_BGM.treasure01;
  });
}

const isShipMap = id => id === SHIP_CABIN || id === SHIP_HOLD;
function shipOn() { const o = allyOwnerState(); return !!(o && o.tut && isShipMap(o.mapId)); }
// 還沒被艾琳補血之前，在客艙不會自動回滿
function shipHurt() { return shipOn() && (state.tut.s === 'wake' || state.tut.s === 'rescue'); }
function shipLayout() {
  const hurt = !!(state.tut && (state.tut.s === 'wake' || state.tut.s === 'rescue'));
  return {
    spawn: [0, 1], rev: state.tut ? state.tut.s : '', noNav: true,
    districts: [{ id: 'cabin', name: '客艙', x: 0, y: 0, noSign: true }],
    npcs: hurt ? [{ id: 'irene', name: '？？？', role: 'ship', district: 'cabin', x: 3, y: -2, spr: 'irene_down', down: true }]
      : [{ id: 'sailor', name: '船長', role: 'ship', district: 'cabin', x: state.tut && state.tut.s === 'report' ? 2.5 : 5.5, y: -1.5, spr: '4_m_seaman' }],
  };
}

let _shipMoving = false;
function shipMove(mapId) {
  _shipMoving = true;
  try { return changeMap(mapId); } finally { _shipMoving = false; }
}
// 換圖前問這支：船上只有劇情能換圖
function shipLocked() { return !_shipMoving && shipOn(); }

function shipBegin() {
  dropSlotFromParties(currentSlot);
  state.tut = { s: 'wake', n: 0 };
  equipItem('knife');
  equipItem('cotton_shirt');
  shipMove(SHIP_CABIN);
  state.hp = Math.max(1, Math.round(state.maxHp * 0.4));
  saveGame();
}
function shipSet(s) { state.tut.s = s; saveGame(); }
// 急救術：真的扣 SP
function shipFirstAid() {
  const sk = SKILLS.nv_firstaid;
  state.sp = Math.max(0, state.sp - skillSpCost(sk, skillLv('nv_firstaid') || 1));
  logMsg(`你對昏倒的女孩使用了${skillDisplayName(sk)}。`);
}
function shipHealed() {
  state.hp = state.maxHp;
  companionJoin();
  logMsg(`${COMPANION_NAME} 對你使用治癒術，HP 回滿了。`);
}
function shipFight() {
  state.tut.n = 0;
  state.tut.s = 'fight';
  shipMove(SHIP_HOLD);
}
function shipKill(def) {
  const o = allyOwnerState();
  if (o.tut && o.tut.s === 'fight' && def.id === SHIP_MOB) o.tut.n = Math.min(SHIP_KILLS, (o.tut.n || 0) + 1);
}
function shipGear() {
  if (state.tut.gear) return;
  state.tut.gear = 1;
  noviceStart();
}
// 還沒升級的話補到 Lv2，才有素質點可以加
function shipLevelUp() {
  if (state.baseLevel < 2) gainExp(expToNextBaseLevel(state.baseLevel) - state.baseExp, 0);
}
function shipLeave(s) {
  shipMove(HUB_TOWN);
  if (s) state.tut = { s }; else delete state.tut;
  saveGame();
}
function shipSkip() {
  if (!state.tut) return;
  shipGear();
  state.hp = state.maxHp; state.sp = state.maxSp;
  companionJoin();
  shipLeave(null);
}
// 讀檔：船圖不見了（舊版程式開過）但劇情沒走完，放回船上
function shipOnLoad() {
  if (state.tut && state.tut.s !== 'arrive' && !isShipMap(state.mapId)) { state.mapId = state.tut.s === 'fight' ? SHIP_HOLD : SHIP_CABIN; state.travel = null; }
  if (!state.tut && isShipMap(state.mapId)) state.mapId = HUB_TOWN;
}
/* gameTick 每秒一次 */
function shipTick() {
  if (shipOn() && state.tut.s === 'fight' && (state.tut.n || 0) >= SHIP_KILLS) {
    state.tut.s = 'report';
    shipMove(SHIP_CABIN);
    if (typeof shipShow === 'function') shipShow();
  }
  companionTick();
}

(function () {
  const g = typeof globalThis !== 'undefined' ? globalThis : window;
  const orig = g.killMonster;
  g.killMonster = function (def) { const r = orig.apply(this, arguments); shipKill(def); return r; };
})();
