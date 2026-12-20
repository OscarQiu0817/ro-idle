/* 每日／每週任務（T19，使用者 2026-11-14）：鼓勵消費與玩法輪轉，獎勵發商城點數。
   計數由各系統呼叫 questCount(kind, n)；每日照台灣日期換，每週從週一換。
   kind：kill 擊殺、mvp 打倒 MVP、refine 精煉（成敗都算）、cashbuy 商城購買、dungeon 挑戰副本（道館／吉芬大賽／打王）、
         enchant 附魔（隨機或裝石）、hunt 領討伐令獎勵、minigame 玩完小遊戲、box 開箱子／轉蛋／卡冊。
   點數（使用者 2026-12-20）：每日每項 2 → 5、每週每項 8 → 15，每日多三項。改點數或項目要重產雲端規則（scripts/gen_cloud_rules.js），伺服器先部署。
   state.periodQuests = { day, week, d: { kind: n }, w: { kind: n }, claimed: { 'd:id' | 'w:id': 1 } }
   這個檔案在 cash_shop.js 之後載入。 */
const DAILY_QUESTS = [
  { id: 'kill', kind: 'kill', goal: 300, name: '擊敗 300 隻魔物', pts: 5 },
  { id: 'mvp', kind: 'mvp', goal: 1, name: '打倒 1 隻 MVP', pts: 5 },
  { id: 'refine', kind: 'refine', goal: 1, name: '精煉 1 次', pts: 5 },
  { id: 'cashbuy', kind: 'cashbuy', goal: 1, name: '在商城購買 1 次', pts: 5 },
  { id: 'dungeon', kind: 'dungeon', goal: 1, name: '挑戰 1 次副本（道館／吉芬大賽／打王）', pts: 5 },
  { id: 'hunt', kind: 'hunt', goal: 1, name: '完成 1 張討伐令', pts: 5 },
  { id: 'minigame', kind: 'minigame', goal: 1, name: '玩 1 次小遊戲（怪物賽跑／卡片翻牌）', pts: 5 },
  { id: 'box', kind: 'box', goal: 1, name: '打開 1 個箱子、轉蛋或卡冊', pts: 5 },
];
const WEEKLY_QUESTS = [
  { id: 'kill', kind: 'kill', goal: 5000, name: '擊敗 5,000 隻魔物', pts: 15 },
  { id: 'mvp', kind: 'mvp', goal: 20, name: '打倒 20 隻 MVP', pts: 15 },
  { id: 'refine', kind: 'refine', goal: 10, name: '精煉 10 次', pts: 15 },
  { id: 'cashbuy', kind: 'cashbuy', goal: 5, name: '在商城購買 5 次', pts: 15 },
  { id: 'dungeon', kind: 'dungeon', goal: 5, name: '挑戰 5 次副本', pts: 15 },
  { id: 'enchant', kind: 'enchant', goal: 3, name: '附魔 3 次', pts: 15 },
];

function questWeekKey() {
  const d = new Date();
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return mon.getFullYear() + '-' + String(mon.getMonth() + 1).padStart(2, '0') + '-' + String(mon.getDate()).padStart(2, '0');
}
function ensurePeriodQuests(st) {
  st = st || state;
  if (!st) return null;
  const day = gmtToday(), week = questWeekKey();
  let q = st.periodQuests;
  if (!q) q = st.periodQuests = { day, week, d: {}, w: {}, claimed: {} };
  if (q.day !== day) { q.day = day; q.d = {}; Object.keys(q.claimed).forEach(k => { if (k[0] === 'd') delete q.claimed[k]; }); }
  if (q.week !== week) { q.week = week; q.w = {}; Object.keys(q.claimed).forEach(k => { if (k[0] === 'w') delete q.claimed[k]; }); }
  return q;
}
/* owner：隊友行動時傳玩家的 state（計數算玩家的） */
function questCount(kind, n, owner) {
  const q = ensurePeriodQuests(owner);
  if (!q || !(n > 0)) return;
  q.d[kind] = (q.d[kind] || 0) + n;
  q.w[kind] = (q.w[kind] || 0) + n;
}
/* 隊伍共享（使用者 2026-12-13）：挑戰副本、擊殺、打倒 MVP 隊友也算，寫回他們自己的存檔，
   輔助職業才領得到。擊殺一隻一隻寫存檔太重：先記在記憶體，存檔時一起寫（副本次數馬上寫）。 */
let _partyQuestPending = {};
function questCountParty(kind, n, now) {
  if (!state || !Array.isArray(state.allies) || !(n > 0)) return;
  const me = String(currentSlot);
  state.allies.forEach(a => {
    if (!a || a._slot == null || String(a._slot) === me) return;
    const p = _partyQuestPending[a._slot] || (_partyQuestPending[a._slot] = {});
    p[kind] = (p[kind] || 0) + n;
  });
  if (now) flushPartyQuests();
}
function flushPartyQuests() {
  const pend = _partyQuestPending;
  _partyQuestPending = {};
  if (typeof readSaveSlot !== 'function') return;
  Object.keys(pend).forEach(slot => {
    if (String(slot) === String(currentSlot)) return;
    const raw = readSaveSlot(slot);
    if (!raw || !raw.jobId) return;
    Object.keys(pend[slot]).forEach(k => questCount(k, pend[slot][k], raw));
    writeSaveSlot(slot, raw);
  });
}
function periodQuestList(type) {
  const q = ensurePeriodQuests();
  const defs = type === 'd' ? DAILY_QUESTS : WEEKLY_QUESTS;
  const cnt = q ? q[type] : {};
  return defs.map(x => ({ ...x, have: Math.min(x.goal, cnt[x.kind] || 0), claimed: !!(q && q.claimed[type + ':' + x.id]) }));
}
function claimPeriodQuest(type, id) {
  const q = ensurePeriodQuests();
  const x = periodQuestList(type).find(e => e.id === id);
  if (!x || x.claimed || x.have < x.goal) return false;
  q.claimed[type + ':' + id] = 1;
  addCashPoints(x.pts);
  logMsg(`📅 ${type === 'd' ? '每日' : '每週'}任務「${x.name}」完成！${CASH_POINT_NAME} +${x.pts}`);
  saveGame();
  return true;
}
/* 「前往」按鈕：kind → 要去的主城 NPC（goToHubNpc）或要開的畫面；沒有的就不放按鈕 */
const PERIOD_QUEST_GO = {
  refine: { npc: 'refiner', label: '前往精煉師' },
  enchant: { npc: 'enchanter', label: '前往附魔師' },
  dungeon: { npc: 'dojo', label: '前往道館' },
  cashbuy: { open: 'cash', label: '打開商城' },
  hunt: { open: 'hunt', label: '看討伐令' },
  minigame: { npc: 'minigame', label: '前往遊樂區' },
};
/* 可以領的數量（任務分頁按鈕提示用） */
function periodQuestClaimable() {
  return ['d', 'w'].reduce((t, ty) => t + periodQuestList(ty).filter(x => !x.claimed && x.have >= x.goal).length, 0);
}

/* 計數掛點：包一層既有函式，成功才算（跟主線 questMark 同一種做法，不在 engine 裡到處埋） */
(function () {
  const wrap = (name, kind, ok) => {
    const g = typeof globalThis !== 'undefined' ? globalThis : window;
    const f = g[name];
    if (typeof f !== 'function') return;
    g[name] = function () {
      const r = f.apply(this, arguments);
      if (ok(r)) { questCount(kind, 1); if (kind === 'dungeon') questCountParty(kind, 1, true); }
      return r;
    };
  };
  // 存檔時順便把隊友累積的任務進度寫回去
  const g0 = typeof globalThis !== 'undefined' ? globalThis : window;
  const sg = g0.saveGame;
  if (typeof sg === 'function') g0.saveGame = function () { try { flushPartyQuests(); } catch (e) { /* 隊友存檔壞了不擋主角存檔 */ } return sg.apply(this, arguments); };
  wrap('buyCashItem', 'cashbuy', r => r === true);
  wrap('enchantRandom', 'enchant', r => !!r);
  wrap('enchantInstall', 'enchant', r => r === true);
  wrap('huntClaim', 'hunt', r => r === true);
  wrap('huntClaimRepeat', 'hunt', r => r === true);
  wrap('dojoEnter', 'dungeon', r => r !== false && !!(state && state.dojo));
  wrap('gmtEnter', 'dungeon', r => r !== false && !!(state && state.gmt));
  wrap('startBossChallenge', 'dungeon', r => r !== false && !!(state && state.bossChallenge));
})();
