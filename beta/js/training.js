/* 測傷區（使用者 2026-12-06：最早的版本有測試地圖和測試怪，比照正版後拿掉了；改放在冒險者主城旁邊）。
   主城遊樂區「測傷員」→ 走進測傷區（跟主城相連的一張圖，地圖分頁的相鄰地圖也能走），裡面只有訓練木樁。
   木樁照官方 DUMMY（mob_db 2408：HP 99,999,999、素質 0、防禦 0、不動不打；外觀照用戶端用大嘴鳥蛋的圖）。
   沒有經驗、掉落，不進圖鑑、練功指南、野外假人、活動。屬性（Lv1）／種族／體型可以在測傷員那裡換，存在 state.trainCfg。
   這個檔案在 towns.js 之後載入。 */
const TRAIN_MAP = 'training_ground';
const TRAIN_DUMMY = 'training_dummy';
const TRAIN_ELEMENTS = ['none', 'water', 'earth', 'fire', 'wind', 'poison', 'holy', 'shadow', 'ghost', 'undead'];
const TRAIN_RACES = ['formless', 'undead', 'brute', 'plant', 'insect', 'fish', 'demon', 'humanoid', 'angel', 'dragon'];
const TRAIN_SIZES = ['small', 'medium', 'large'];
// 各屬性 Lv1 的抗性表：從官方資料裡找同屬性 Lv1 的怪抄（attr_fix）
const TRAIN_ELE_RES = {};
if (typeof MOB_MOVE !== 'undefined') {
  TRAIN_ELEMENTS.forEach(e => {
    const mv = Object.values(MOB_MOVE).find(x => x.element === e && x.eleLv === 1 && x.eleRes);
    if (mv) TRAIN_ELE_RES[e] = Object.assign({}, mv.eleRes);
  });
}
if (typeof MONSTERS !== 'undefined' && !MONSTERS[TRAIN_DUMMY]) {
  MONSTERS[TRAIN_DUMMY] = {
    id: TRAIN_DUMMY, imgId: 1047, name: '訓練木樁', icon: '🎯', level: 10, hp: 99999999, atk: 0, def: 0, defSoft: 0, mdef: 0,
    element: 'none', elementResistance: TRAIN_ELE_RES.none || {}, race: 'formless', size: 'medium',
    isBoss: false, exp: 0, jobExp: 0, drops: [], hit: 0, flee: 0, atkInterval: 999, passive: true, training: true, mobStr: 0, mobInt: 0,
  };
}
if (typeof MOB_MOVE !== 'undefined') MOB_MOVE[TRAIN_DUMMY] = { range: 1, walkMs: 200, attackDelay: 1000, attackMotion: 0, damageMotion: 480, aggressive: false, immobile: true };
if (typeof MAPS !== 'undefined' && !MAPS.some(m => m.id === TRAIN_MAP)) {
  MAPS.push({ id: TRAIN_MAP, imgId: 0, name: '測傷區', monsters: [{ id: TRAIN_DUMMY, weight: 1 }], bg: 'map-city', lv: '', arena: true, training: true });
}
// 跟主城相連：進出都走傳送點，回城、儲存點那套照常
if (typeof WORLD_ADJ !== 'undefined' && typeof HUB_TOWN !== 'undefined') {
  (WORLD_ADJ[HUB_TOWN] = WORLD_ADJ[HUB_TOWN] || []).push(TRAIN_MAP);
  (WORLD_ADJ[TRAIN_MAP] = WORLD_ADJ[TRAIN_MAP] || []).push(HUB_TOWN);
}
if (typeof MAP_FLOOR_TOWN !== 'undefined' && typeof HUB_TOWN !== 'undefined') MAP_FLOOR_TOWN[TRAIN_MAP] = MAP_FLOOR_TOWN[HUB_TOWN];
if (typeof HUB_LAYOUT !== 'undefined' && !HUB_LAYOUT.npcs.some(n => n.id === 'trainer')) {
  HUB_LAYOUT.npcs.push({ id: 'trainer', name: '測傷員', bubble: '測傷區', role: 'trainer', district: 'fun', x: 17, y: -15, spr: '1_m_jobtester' });
}

function trainCfg() {
  const c = (state && state.trainCfg) || {};
  return {
    element: TRAIN_ELEMENTS.includes(c.element) ? c.element : 'none',
    race: TRAIN_RACES.includes(c.race) ? c.race : 'formless',
    size: TRAIN_SIZES.includes(c.size) ? c.size : 'medium',
  };
}
// 把設定套到木樁上（怪物資料是共用的，場上的木樁讀的就是這份）
function applyTrainCfg() {
  const d = MONSTERS[TRAIN_DUMMY];
  if (!d) return;
  const c = trainCfg();
  d.element = c.element;
  d.elementResistance = Object.assign({}, TRAIN_ELE_RES[c.element] || TRAIN_ELE_RES.none || {});
  d.race = c.race;
  d.size = c.size;
}
function setTrainCfg(key, val) {
  const lists = { element: TRAIN_ELEMENTS, race: TRAIN_RACES, size: TRAIN_SIZES };
  if (!lists[key] || !lists[key].includes(val)) return false;
  state.trainCfg = Object.assign(trainCfg(), { [key]: val });
  applyTrainCfg();
  saveGame();
  return true;
}
function enterTrainingGround() {
  if (state.mapId === TRAIN_MAP) return false;
  applyTrainCfg();
  if (state.mapId === HUB_TOWN) return startTravel(TRAIN_MAP);
  logMsg('⚠️ 測傷區在冒險者主城旁邊，先回主城。');
  return false;
}
// 讀檔後套一次設定（直接在測傷區讀檔時，木樁要是上次選的樣子）
(function () {
  const g = typeof globalThis !== 'undefined' ? globalThis : window;
  const orig = g.loadGame;
  if (typeof orig !== 'function') return;
  g.loadGame = function () { const r = orig.apply(this, arguments); if (r && state) applyTrainCfg(); return r; };
})();
