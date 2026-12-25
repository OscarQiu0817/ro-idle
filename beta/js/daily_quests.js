/* 每日／每週任務（T19，使用者 2026-11-14）：鼓勵消費與玩法輪轉，獎勵發商城點數。
   計數由各系統呼叫 questCount(kind, n)；每日照台灣日期換，每週從週一換。
   kind：kill 擊殺、mvp 打倒 MVP、refine 精煉（成敗都算）、cashbuy 商城購買、dungeon 挑戰副本（道館／吉芬大賽／打王）、
         enchant 附魔（隨機或裝石）、hunt 領討伐令獎勵、minigame 玩完小遊戲、box 開箱子／轉蛋／卡冊。
   點數（使用者 2026-12-21）：每日每項 10、每週每項 30。改點數或項目要重產雲端規則（scripts/gen_cloud_rules.js），伺服器先部署。
   全帳號一份（使用者 2026-12-21）：存在錢包 pq（cash_shop.js），哪個角色做的都算，領一次就好。
   wallet().pq = { day, week, d: { kind: n }, w: { kind: n }, claimed: { 'd:id' | 'w:id': 1 } }
   這個檔案在 cash_shop.js 之後載入。 */
const DAILY_QUESTS = [
  { id: 'kill', kind: 'kill', goal: 300, name: '擊敗 300 隻魔物', pts: 10 },
  { id: 'mvp', kind: 'mvp', goal: 1, name: '打倒 1 隻 MVP', pts: 10 },
  { id: 'refine', kind: 'refine', goal: 1, name: '精煉 1 次', pts: 10 },
  { id: 'cashbuy', kind: 'cashbuy', goal: 1, name: '在商城購買 1 次', pts: 10 },
  { id: 'dungeon', kind: 'dungeon', goal: 1, name: '挑戰 1 次副本（道館／吉芬大賽／打王）', pts: 10 },
  { id: 'hunt', kind: 'hunt', goal: 1, name: '完成 1 張討伐令', pts: 10 },
  { id: 'minigame', kind: 'minigame', goal: 1, name: '玩 1 次小遊戲（怪物賽跑／卡片翻牌）', pts: 10 },
  { id: 'box', kind: 'box', goal: 1, name: '打開 1 個箱子、轉蛋或卡冊', pts: 10 },
];
const WEEKLY_QUESTS = [
  { id: 'kill', kind: 'kill', goal: 5000, name: '擊敗 5,000 隻魔物', pts: 30 },
  { id: 'mvp', kind: 'mvp', goal: 20, name: '打倒 20 隻 MVP', pts: 30 },
  { id: 'refine', kind: 'refine', goal: 10, name: '精煉 10 次', pts: 30 },
  { id: 'cashbuy', kind: 'cashbuy', goal: 5, name: '在商城購買 5 次', pts: 30 },
  { id: 'dungeon', kind: 'dungeon', goal: 5, name: '挑戰 5 次副本', pts: 30 },
  { id: 'enchant', kind: 'enchant', goal: 3, name: '附魔 3 次', pts: 30 },
];

function questWeekKey() {
  const d = new Date();
  const mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return mon.getFullYear() + '-' + String(mon.getMonth() + 1).padStart(2, '0') + '-' + String(mon.getDate()).padStart(2, '0');
}
function ensurePeriodQuests() {
  const w = wallet();
  const day = gmtToday(), week = questWeekKey();
  let q = w.pq;
  if (!q || typeof q !== 'object') { q = w.pq = { day, week, d: {}, w: {}, claimed: {} }; walletTouch(); }
  if (!q.claimed) q.claimed = {};
  if (q.day !== day) { q.day = day; q.d = {}; Object.keys(q.claimed).forEach(k => { if (k[0] === 'd') delete q.claimed[k]; }); walletTouch(); }
  if (q.week !== week) { q.week = week; q.w = {}; Object.keys(q.claimed).forEach(k => { if (k[0] === 'w') delete q.claimed[k]; }); walletTouch(); }
  return q;
}
/* 全帳號一份：隊友打的怪在 engine 已經算進玩家這邊，不用再寫回隊友存檔（以前各角色分開時的 questCountParty 拿掉了） */
function questCount(kind, n) {
  if (!state || !(n > 0)) return;
  const q = ensurePeriodQuests();
  q.d[kind] = (q.d[kind] || 0) + n;
  q.w[kind] = (q.w[kind] || 0) + n;
  walletTouch();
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
  walletTouch();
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
      if (ok(r)) questCount(kind, 1);
      return r;
    };
  };
  wrap('buyCashItem', 'cashbuy', r => r === true);
  wrap('enchantRandom', 'enchant', r => !!r);
  wrap('enchantInstall', 'enchant', r => r === true);
  wrap('huntClaim', 'hunt', r => r === true);
  wrap('huntClaimRepeat', 'hunt', r => r === true);
  wrap('dojoEnter', 'dungeon', r => r !== false && !!(state && state.dojo));
  wrap('gmtEnter', 'dungeon', r => r !== false && !!(state && state.gmt));
  wrap('startBossChallenge', 'dungeon', r => r !== false && !!(state && state.bossChallenge));
})();
