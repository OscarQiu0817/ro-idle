/* 活動（T93，使用者 2026-12-13）：城門「活動 NPC」。
   第一個活動：週末加倍——週六、週日（本機日期）經驗與掉寶 ×1.5，自動開。
   倍率乘在 candyMult（經驗、掉寶糖同一個出口），所以線上、離線、隊友都吃得到。
   離線結算只給落在週末的那一段：平日下線、週六上線不會整段都加倍。 */
const WEEKEND_BOOST = 1.5;
const EVENT_BOOST_KINDS = { expboost: 1, dropboost: 1 };

function isWeekendAt(ms) {
  const d = new Date(ms).getDay();
  return d === 0 || d === 6;
}
/* 一段時間裡落在週末的比例（以小時切，離線最多 12 小時，很便宜） */
function weekendFraction(from, to) {
  if (!(to > from)) return isWeekendAt(to) ? 1 : 0;
  const STEP = 3600000;
  let hit = 0, all = 0;
  for (let t = from; t < to; t += STEP) {
    const w = Math.min(STEP, to - t);
    all += w;
    if (isWeekendAt(t + w / 2)) hit += w;
  }
  return all ? hit / all : 0;
}
let _eventWindow = null;   // 離線結算期間＝{ from, to }
function eventBoostMult(kind) {
  if (!EVENT_BOOST_KINDS[kind]) return 1;
  const f = _eventWindow ? weekendFraction(_eventWindow.from, _eventWindow.to) : (isWeekendAt(gameNow()) ? 1 : 0);
  return 1 + (WEEKEND_BOOST - 1) * f;
}
/* 給活動 NPC 用：現在是不是加倍、到什麼時候／下次什麼時候開 */
function weekendEventInfo() {
  const now = gameNow();
  const d = new Date(now);
  const day0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = d.getDay();
  if (dow === 6 || dow === 0) {
    const end = new Date(day0); end.setDate(end.getDate() + (dow === 6 ? 2 : 1));
    return { on: true, until: end.getTime() };
  }
  const start = new Date(day0); start.setDate(start.getDate() + (6 - dow));
  return { on: false, from: start.getTime() };
}

/* 離線結算時記下這段時間（包一層，不在 engine 裡埋） */
(function () {
  const g = typeof globalThis !== 'undefined' ? globalThis : window;
  const f = g.computeOfflineProgress;
  if (typeof f !== 'function') return;
  g.computeOfflineProgress = function () {
    const now = gameNow();
    _eventWindow = { from: now - OFFLINE_CAP_MS, to: now };
    try {
      if (typeof activityClock === 'function') _eventWindow.from = Math.max(_eventWindow.from, Math.min(activityClock('lastExpAt'), activityClock('lastLootAt')));
    } catch (e) { /* 時鐘讀不到就用 12 小時 */ }
    try { return f.apply(this, arguments); } finally { _eventWindow = null; }
  };
})();
