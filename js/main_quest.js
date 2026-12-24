/* T19 主線任務（使用者 2026-11-05／11-07）
   全職業同一條，照轉職分章、一次一步、每步教一個系統；不鎖功能，靠獎勵吸引；進度各角色獨立。
   第一章：初心者 → 一轉　第二章：一轉 → 二轉　第三章：二轉 → 三轉（2026-12-04）
   第四章：Second Life（2026-12-19，js/second_life.js）：三轉滿等 → 變回初心者、換職業再走一次。
   超級初心者線不轉生：第二章二轉、第三章轉生／進階二轉那幾步直接算過，三轉看進階終極初學者。

   每步 check() 回 [目前, 目標]；達成後在「📜 任務」分頁領獎才進下一步。
   「做過一次」的步驟（買東西、存倉庫…）靠 questMark 記旗標：下面把幾支 engine 函式包一層，
   成功（回傳 true）時記一筆，不必在 engine 裡到處埋點。旗標從建角就開始記，提早做過的步驟一到就能領。

   獎勵：每步給商城點數（cash_shop.js；一轉、二轉那步較多；每一步全帳號最多領 MQ_POINT_CLAIMS 次）＋鋅幣／補品。職業武器商店買得到，不再發。

   state.mainQuest = { i: 目前第幾步, flags: { buy: 1, … } } */

const mqTier = () => (JOB_TREE[state.jobId] || {}).tier || 0;
const mqSN = () => /^supernovice/.test(state.jobId || '');
const mqFlag = k => (state.mainQuest && state.mainQuest.flags && state.mainQuest.flags[k]) ? 1 : 0;

const MAIN_QUEST = [
  // ---- 第一章：踏上冒險 ----
  { ch: 1, title: '第一場戰鬥', desc: '找主城的傳送師到普隆德拉（新手免費），出城到普隆德拉原野打倒 10 隻魔物。角色會自己找怪打，自動戰鬥分頁可以設定吃藥時機。',
    check: () => [Math.min(10, acvTotalKills()), 10], go: 'map',
    reward: { points: 10, zeny: 500, items: [['red_potion', 10]] } },
  { ch: 1, title: '變強的第一步', desc: '升級會拿到素質點。到角色分頁把點數加到想強化的素質上。',
    check: () => [mqFlag('stat'), 1], go: 'character',
    reward: { points: 10, zeny: 500, items: [['red_potion', 10]] } },
  { ch: 1, title: '整裝待發', desc: '打怪掉的裝備在背包裡，點一下就能穿上。',
    check: () => [mqFlag('equip'), 1], go: 'inventory',
    reward: { points: 10, zeny: 1000 } },
  { ch: 1, title: '城裡的商店', desc: '回到主城（各城鎮的卡普拉職員「前往主城」免費），到主城商店街跟商人買一樣東西。',
    check: () => [mqFlag('buy'), 1], go: 'map',
    reward: { points: 10, items: [['wing_of_fly', 5]] } },
  { ch: 1, title: '使用倉庫', desc: '倉庫隨時都能用，所有角色共用：背包分頁按「開啟倉庫」，或物品旁的「存倉庫」，存一樣東西進去試試。',
    check: () => [mqFlag('deposit'), 1], go: 'map',
    reward: { points: 10, zeny: 1000, items: [['wing_of_butterfly', 2]] } },
  { ch: 1, title: '初心者畢業', desc: '把職業等級練到 10，就能選擇第一個職業。',
    check: () => [mqTier() >= 1 ? 10 : Math.min(10, state.jobLevel), 10], go: 'map',
    reward: { points: 10, zeny: 2000 } },
  { ch: 1, title: '選擇你的道路', desc: '到職業公會轉職：劍士在依斯魯得、法師在吉芬、弓箭手在斐揚、商人在艾爾貝塔、盜賊在夢羅克、服事在普隆德拉。轉職樹按「前往公會」會自動走過去。',
    check: () => [mqTier() >= 1 ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 50, zeny: 3000, items: [['red_potion', 20]] } },
  // ---- 第二章：職業之路 ----
  { ch: 2, title: '職業技能', desc: '轉職後每升一級職業等級拿 1 點技能點，到技能分頁學一個技能。',
    check: () => [mqFlag('skill'), 1], go: 'skills',
    reward: { points: 20, zeny: 2000, items: [['blue_potion', 5]] } },
  { ch: 2, title: '討伐佈告欄', desc: '在任務分頁下方接一張討伐令，打完回來領獎。',
    check: () => [mqFlag('hunt'), 1], go: 'quests',
    reward: { points: 20, zeny: 3000 } },
  { ch: 2, title: '精煉', desc: '到冒險者主城的精煉・附魔區找精煉師，把一件裝備精煉到 +1 以上。精煉材料（鋁、神之金屬）跟商人買得到。',
    check: () => [Math.min(1, acvMaxRefine()), 1], go: 'map',
    reward: { points: 20, items: [['oridecon', 2], ['elunium', 2]] } },
  { ch: 2, title: '卡片的力量', desc: '魔物偶爾會掉卡片。插進有洞的裝備就有額外效果。',
    check: () => [Math.min(1, acvCardsEquipped()), 1], go: 'inventory',
    reward: { points: 20, zeny: 5000 } },
  { ch: 2, title: '並肩作戰', desc: '按上方「隊伍」找一位隊友一起冒險。',
    check: () => [Math.min(1, allyList().length), 1], go: null,
    reward: { points: 20, zeny: 5000, items: [['red_potion', 30]] } },
  { ch: 2, title: '磨練', desc: '把基礎等級練到 40。',
    check: () => [Math.min(40, state.baseLevel), 40], go: 'map',
    reward: { points: 20, zeny: 10000 } },
  { ch: 2, title: '二轉', desc: '職業等級練滿、技能點用完，再到該職業的公會二轉。轉職樹按「前往公會」會自動走過去。',
    check: () => [mqTier() >= 2 || mqSN() ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 100, zeny: 20000 } },
  // ---- 第三章：超越極限 ----
  { ch: 3, title: '首領挑戰', desc: '地圖分頁的首領挑戰可以直接叫出那張圖的迷你王／MVP。打贏一次就解鎖，之後在那張圖打怪時牠也會出現。',
    check: () => [Math.min(1, Object.keys(state.bossUnlocked || {}).length), 1], go: 'map',
    reward: { points: 30, zeny: 30000, items: [['white_potion', 20]] } },
  { ch: 3, title: '道館', desc: '冒險者主城副本區的道館（Lv60 起）每關都是一隻 MVP，可以帶隊友。過一關就算，打不過按放棄。',
    check: () => [mqFlag('dojo'), 1], go: 'map',
    reward: { points: 30, items: [['yggdrasilberry', 2]] } },
  { ch: 3, title: '附魔', desc: '到冒險者主城精煉・附魔區找附魔師，替一件裝備開附魔孔。附魔石可以裝，也可以用道館代幣隨機附魔。',
    check: () => [mqFlag('enchant'), 1], go: 'map',
    reward: { points: 30, zeny: 50000 } },
  { ch: 3, title: '轉生', desc: '基礎 Lv99、職業等級練滿後到轉職樹轉生：回到初心者重練，進階職業素質點更多、技能更強。（超級初心者不轉生，這步直接算過）',
    check: () => [(state.rebirthCount || 0) > 0 || mqSN() ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 100, zeny: 50000 } },
  { ch: 3, title: '進階二轉', desc: '照原本那條路重新一轉、二轉，二轉會變成進階職業（騎士→騎士領主…）。',
    check: () => [(mqTier() >= 2 && (state.rebirthCount || 0) > 0) || mqSN() ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 100, zeny: 100000 } },
  { ch: 3, title: '三轉信物', desc: '三轉要交神器材料給朱諾女武神，每個三轉職業要的 3 種不同（道具說明有寫哪個職業要用）。攻城寶箱（城主每天結算）或打 MVP／迷你王有機會拿到，可以存倉、上交易所換。已經三轉的直接算過。',
    check: () => { const t = typeof thirdTargetOf === 'function' && thirdTargetOf(state.jobId); const need = (typeof THIRD_JOB_MATS !== 'undefined' && t && THIRD_JOB_MATS[t]) || [];
      return mqTier() >= 3 ? [1, 1] : [need.filter(id => getItemQty(id) > 0).length, need.length || 3]; }, go: 'map',
    reward: { points: 50, zeny: 100000 } },
  { ch: 3, title: '三轉', desc: '進階二轉職業等級 70（超級初心者 Lv99／JOB99）、交齊三轉信物就能三轉，等級上限 175、素質上限 130。三轉裝備從 Lv100 起，三轉裝備轉蛋或打怪拿。',
    check: () => [mqTier() >= 3 ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 150, zeny: 200000 } },
  // ---- 第四章：Second Life ----
  { ch: 4, title: '更高的山', desc: '三轉之後的路還很長，把基礎等級練到 150。',
    check: () => [slDone() ? 150 : Math.min(150, state.baseLevel), 150], go: 'map',
    reward: { points: 100, zeny: 300000 } },
  { ch: 4, title: '站上頂點', desc: '基礎等級 175、職業等級練滿。',
    check: () => [slDone() || (mqTier() >= 3 && state.baseLevel >= 175 && state.jobLevel >= currentJob().jobLevelMax) ? 1 : 0, 1], go: 'map',
    reward: { points: 150, zeny: 500000 } },
  { ch: 4, title: '女武神的考驗', desc: '證明你的實力：接到這個任務之後，再打倒 10 隻 MVP。',
    begin: () => { mainQuestState().flags.mvpBase = slMvpKills(); },
    check: () => [slDone() ? 10 : Math.min(10, Math.max(0, slMvpKills() - (mainQuestState().flags.mvpBase || 0))), 10], go: 'map',
    reward: { points: 150, zeny: 500000 } },
  { ch: 4, title: SECOND_LIFE_TITLE, desc: '到朱諾找女武神，從 Lv1 初心者重新開始，選一個不同的人生。一開始就有 200 點素質點，之後轉生再拿 100 點。等級、素質、技能、職業會歸零，裝備、道具、鋅幣都保留。每隻角色只有一次，不想重練就停在這裡也沒關係。',
    check: () => [slDone(), 1], go: 'jobtree',
    reward: { points: 200, items: [['red_potion', 100], ['blue_potion', 20]] } },
  { ch: 4, title: '新的道路', desc: '職業等級 10 就能重新選擇一轉，任何職業都可以。',
    check: () => [mqTier() >= 1 ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 50, zeny: 100000 } },
  { ch: 4, title: '再次轉生', desc: '基礎 Lv99、職業等級練滿後再轉生一次，素質點從 300 點開始。（超級初心者不用轉生，這步直接算過）',
    check: () => [(state.rebirthCount || 0) > 0 || mqSN() ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 100, zeny: 300000 } },
  { ch: 4, title: '第二次巔峰', desc: '交齊新職業的三轉信物，再次三轉。',
    check: () => [mqTier() >= 3 ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 300, zeny: 1000000 } },
];

function mainQuestState() {
  if (!state.mainQuest) state.mainQuest = { i: 0, flags: {} };
  if (!state.mainQuest.flags) state.mainQuest.flags = {};
  return state.mainQuest;
}
function mainQuestStep() { return MAIN_QUEST[mainQuestState().i] || null; }
function mainQuestDone(step) {
  const [have, need] = step.check();
  return have >= need;
}
function claimMainQuest() {
  const step = mainQuestStep();
  if (!step || !mainQuestDone(step)) return false;
  const r = step.reward;
  const got = [];
  const step0 = mainQuestState().i;
  if (r.points && mqPointsLeft(step0) > 0) {
    const paid = mqPaidCounts();
    paid[step0] = (paid[step0] || 0) + 1;
    addCashPoints(r.points);   // 錢包一起記成有改過
    got.push(`${r.points} ${CASH_POINT_NAME}`);
  }
  if (r.zeny) { state.gold += r.zeny; got.push(`${r.zeny.toLocaleString()} 鋅幣`); }
  (r.items || []).forEach(([id, n]) => {
    if (!ITEMS[id]) return;
    addItem(id, n);
    got.push(`${ITEMS[id].name} ×${n}`);
  });
  mainQuestState().i++;
  const next = mainQuestStep();
  if (next && next.begin) next.begin();   // 從接到這一步才開始算的，記下起點
  logMsg(`📖 主線任務「${step.title}」完成！獲得 ${got.join('、') || '—'}。`, 'loot');
  return true;
}
function questMark(flag) {
  mainQuestState().flags[flag] = 1;
}
// 成功時記旗標（見檔頭）
(function wrapQuestHooks() {
  const hooks = { buyItem: 'buy', depositToWarehouse: 'deposit', allocateStat: 'stat', equipItem: 'equip',
    levelUpSkill: 'skill', huntClaim: 'hunt', huntClaimRepeat: 'hunt', enchantOpenSlot: 'enchant' };
  const g = typeof globalThis !== 'undefined' ? globalThis : window;
  for (const [fn, flag] of Object.entries(hooks)) {
    const orig = g[fn];
    if (typeof orig !== 'function') continue;
    g[fn] = function () {
      const ok = orig.apply(this, arguments);
      if (ok && typeof state !== 'undefined' && state) questMark(flag);
      return ok;
    };
  }
  // 回傳值不是成功與否的：道館結束後看過了幾關
  const wrap = (fn, test, flag) => {
    const orig = g[fn];
    if (typeof orig !== 'function') return;
    g[fn] = function () {
      const r = orig.apply(this, arguments);
      if (typeof state !== 'undefined' && state && test(r)) questMark(flag);
      return r;
    };
  };
  wrap('dojoFinish', () => state.dojoLast && state.dojoLast.cleared > 0, 'dojo');
})();
