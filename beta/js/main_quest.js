/* T19 主線任務（使用者 2026-11-05／11-07）
   全職業同一條，照轉職分章、一次一步；進度各角色獨立。
   主線只放玩著玩著就會發生的事（打怪、等級、轉職），不用特地去體驗不需要的功能（使用者 2026-12-25）：
     side：支線。主線會跳過，走過那個位置之後列在下面，想做再做、不做不擋路。說明、條件、劇情都在 js/side_quests.js。
     領獎一次領到下一段劇情前面（後面沒有劇情、已經達成的一起領）；同時達成兩段以上劇情時，畫面另外給「全部領取」，
       選了才不播、放進「劇情回顧」（使用者 2026-12-25：玩家看不到下一個條件，不能替他跳過）。
     say：領獎後的劇情對話，寫在下面的 MAIN_STORY（js/ship_ui.js 的 storyTalk 播放）。
   步驟的順序與數量不能動：存檔、每步領過幾次、雲端檢查（world-chat save-check.ts）都認第幾步，要加只能加在最後面。
   第一章：初心者 → 一轉　第二章：一轉 → 二轉　第三章：二轉 → 三轉（2026-12-04）
   第四章：Second Life（2026-12-19，js/second_life.js）：三轉滿等 → 變回初心者、換職業再走一次。
   超級初心者線不轉生：第二章二轉、第三章轉生／進階二轉那幾步直接算過，三轉看進階終極初學者。

   每步 check() 回 [目前, 目標]；達成後在「📜 任務」分頁領獎才進下一步。
   「做過一次」的步驟（買東西、存倉庫…）靠 questMark 記旗標：下面把幾支 engine 函式包一層，
   成功（回傳 true）時記一筆，不必在 engine 裡到處埋點。旗標從建角就開始記，提早做過的步驟一到就能領。

   獎勵：每步給商城點數（cash_shop.js；一轉、二轉那步較多；每一步全帳號最多領 MQ_POINT_CLAIMS 次）＋鋅幣／補品。職業武器商店買得到，不再發。

   lead：按「帶我去」做什麼（mainQuestLead）——field 送到適合的練功圖、hub:NPC 走到主城那個 NPC、
   warehouse 開倉庫、ally 開隊伍、hunt 開討伐佈告欄；沒寫的照 go 切分頁。

   parts：一步裡面的小目標（磨練）。任務卡一次只顯示下一段，各自領獎、各自有對話；state.mainQuest.part＝領過幾段。
     獎勵只給鋅幣和補品：點數是照「第幾步」限次數的，小目標不給。

   state.mainQuest = { i: 目前第幾步, flags: { buy: 1, … }, side: { 第幾步: 1＝支線領過了 }, sq: 支線做到哪（js/side_quests.js） } */

const mqTier = () => (JOB_TREE[state.jobId] || {}).tier || 0;
const mqSN = () => /^supernovice/.test(state.jobId || '');
const mqFlag = k => (state.mainQuest && state.mainQuest.flags && state.mainQuest.flags[k]) ? 1 : 0;

// 二轉看的是職業等級，不是基礎等級：一轉的角色把還差多少寫出來
function mqJobText() {
  if (mqTier() !== 1 || mqSN()) return '';
  const max = currentJob().jobLevelMax;
  return state.jobLevel < max ? `二轉要職業等級 ${max}，現在 ${state.jobLevel}` : '職業等級練滿了，用完技能點就能去公會二轉';
}

const MAIN_QUEST = [
  // ---- 第一章：踏上冒險 ----
  { ch: 1, title: '第一場戰鬥', desc: '按「帶我去」就會送你到普隆德拉原野，打倒 10 隻魔物。角色會自己找怪打，血少了也會自己喝紅色藥水。',
    check: () => [Math.min(10, acvTotalKills()), 10], go: 'map', lead: 'field',
    reward: { points: 10, zeny: 500, items: [['red_potion', 10]] } },
  { ch: 1, title: '變強的第一步', desc: '升級會拿到素質點。到角色分頁把點數加到想強化的素質上。',
    check: () => [mqFlag('stat'), 1], go: 'character',
    reward: { points: 10, zeny: 500, items: [['red_potion', 10]] } },
  { ch: 1, title: '整裝待發', desc: '一開始的新手裝已經幫你穿好了。之後打怪掉的裝備會放進背包，點一下就能換上。',
    check: () => [mqFlag('equip'), 1], go: 'inventory',
    reward: { points: 10, zeny: 1000 } },
  { ch: 1, title: '城裡的商店', side: true,
    reward: { points: 10, items: [['orange_potion', 10]] } },
  { ch: 1, title: '使用倉庫', side: true,
    reward: { points: 10, zeny: 1000, items: [['wing_of_butterfly', 2]] } },
  { ch: 1, title: '初心者畢業', desc: '把職業等級練到 10，就能選擇第一個職業。',
    check: () => [mqTier() >= 1 ? 10 : Math.min(10, state.jobLevel), 10], go: 'map', lead: 'field',
    reward: { points: 10, zeny: 2000 } },
  { ch: 1, title: '選擇你的道路', desc: '到職業公會轉職：劍士在依斯魯得、法師在吉芬、弓箭手在斐揚、商人在艾爾貝塔、盜賊在夢羅克、服事在普隆德拉。轉職樹按「前往公會」會自動走過去。',
    check: () => [mqTier() >= 1 ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 50, zeny: 3000, items: [['red_potion', 20]] } },
  // ---- 第二章：職業之路 ----
  { ch: 2, title: '職業技能', desc: '轉職後每升一級職業等級拿 1 點技能點，到技能分頁學一個技能。',
    check: () => [mqFlag('skill'), 1], go: 'skills',
    reward: { points: 20, zeny: 2000, items: [['blue_potion', 5]] } },
  { ch: 2, title: '討伐佈告欄', side: true, need: '選擇你的道路',
    reward: { points: 20, zeny: 3000 } },
  { ch: 2, title: '精煉', side: true, need: '選擇你的道路',
    reward: { points: 20, items: [['oridecon', 2], ['elunium', 2]] } },
  { ch: 2, title: '卡片的力量', side: true, need: '選擇你的道路',
    reward: { points: 20, zeny: 5000 } },
  { ch: 2, title: '並肩作戰', side: true, need: '選擇你的道路',
    reward: { points: 20, zeny: 5000, items: [['red_potion', 30]] } },
  { ch: 2, title: '磨練', desc: '把基礎等級練到 40。',
    check: () => [Math.min(40, state.baseLevel), 40], go: 'map', lead: 'field',
    note: () => mqJobText(),
    parts: [
      { lv: 10, desc: '把基礎等級練到 10。學會的攻擊技能要放進「自動戰鬥」的格子，角色才會自己施放。',
        reward: { zeny: 3000, items: [['orange_potion', 20]] },
        say: [['irene', '你身上的繃帶，有一半是我綁的。……另一半是你自己綁的，好醜。']] },
      { lv: 20, desc: '把基礎等級練到 20。打怪變慢的話，找城裡的武器商人換一把適合職業的武器。',
        reward: { zeny: 5000, items: [['blue_potion', 10]] },
        say: [['irene_worry', '昨天晚上，海那邊又亮了一下。我沒叫你，你睡得好沉。']] },
      { lv: 30, desc: '把基礎等級練到 30。一個人吃力的話，按「隊伍」找隊友一起打。',
        reward: { zeny: 8000, items: [['white_potion', 10]] },
        say: [['irene_worry', '叮、叮。……你有沒有聽到？我追出去，路上一個人都沒有。']] },
    ],
    reward: { points: 20, zeny: 10000 } },
  { ch: 2, title: '二轉', desc: '職業等級練滿、技能點用完，再到該職業的公會二轉。轉職樹按「前往公會」會自動走過去。',
    note: () => mqJobText(),
    check: () => [mqTier() >= 2 || mqSN() ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 100, zeny: 20000 } },
  // ---- 第三章：超越極限 ----
  { ch: 3, title: '首領挑戰', side: true, need: '二轉',
    reward: { points: 30, zeny: 30000, items: [['white_potion', 20]] } },
  { ch: 3, title: '道館', side: true, need: '二轉',
    reward: { points: 30, items: [['yggdrasilberry', 2]] } },
  { ch: 3, title: '附魔', side: true, need: '二轉',
    reward: { points: 30, zeny: 50000 } },
  { ch: 3, title: '轉生', desc: '基礎 Lv99、職業等級練滿後到轉職樹轉生：回到初心者重練，進階職業素質點更多、技能更強。（超級初心者不轉生，這步直接算過）',
    check: () => [(state.rebirthCount || 0) > 0 || mqSN() ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 100, zeny: 50000 } },
  { ch: 3, title: '進階二轉', desc: '照原本那條路重新一轉、二轉，二轉會變成進階職業（騎士→騎士領主…）。',
    check: () => [(mqTier() >= 2 && (state.rebirthCount || 0) > 0) || mqSN() ? 1 : 0, 1], go: 'jobtree',
    reward: { points: 100, zeny: 100000 } },
  { ch: 3, title: '三轉信物', desc: '三轉要交神器材料給朱諾女武神，每個三轉職業要的 3 種不同（道具說明有寫哪個職業要用）。已經三轉的直接算過。\n・支線「沒有名字的旗子」：送信物箱，自己挑 1 種。每個角色 1 個、全帳號最多 3 個，材料可以存倉集中給同一個角色\n・用不到的材料：找主城的攻城戰管理員，任 3 個換 1 個指定的\n・其他來源：攻城寶箱（城主每天結算）、打 MVP／迷你王、交易所',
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
  { ch: 4, title: '女武神的考驗', desc: '再打倒 10 隻 MVP（接到這個任務之後才開始算）。',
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
  // ---- 後來加的支線：步驟順序不能動，一律接在最後面 ----
  { ch: 3, title: '沒有名字的旗子', side: true, need: '二轉',
    reward: { points: 30, zeny: 50000 }, capped: [['relic_box', 1]] },   // capped：每個角色 1 次、全帳號最多 MQ_POINT_CLAIMS 次，跟商城點數同一個計數（使用者 2026-12-27：夠一個角色湊齊三轉的 3 種）
];
/* 主線劇情：步驟名稱 → 領獎後的對話 [誰, 話, '', 同伴]，空字串＝旁白；有寫同伴的句子，看完他的同伴篇才會出現。
   主線不提其他同伴，沒遇過也看得懂；同伴的故事在 js/companions.js。
   人物：艾琳＝嘴硬心軟的菜鳥服事，把玩家當「病人」；女武神＝守門守太久，話少，不解釋。
   謎底：海底的紅光是一盞燈，提燈的是上一個進門後沒回來的人（露希雅）；活過好幾段人生的人才帶得回來。
         她就是艾琳小時候守了她一整晚的服事。線索是叮、叮的聲音：燈的把手鬆了，走路會響。
   寫法：說角色在意的事，不要回報任務進度；不提玩家選了什麼職業（可以選回同一個）。 */
const MAIN_STORY = {
  '第一場戰鬥': [
    ['irene_worry', '欸，你有沒有發現？剛才那些魔物，全都面向同一個方向。'],
    ['irene_worry', '那邊是海。……船沉下去的時候，我在水裡看到一道紅光。我還以為是自己嚇昏了。'],
  ],
  '初心者畢業': [
    ['irene', '我小時候生過一場大病。有個不認識的服事，在床邊守了我一整晚。'],
    ['irene', '天還沒亮她就走了。我沒看清她的臉，只聽見叮、叮的聲音，愈來愈遠。'],
    ['irene', '從那天起，我就想變成那樣的人。你呢？……不用現在回答我啦，慢慢想。'],
  ],
  '選擇你的道路': [
    ['irene', '等一下，別動。領子歪了。……好了。嗯，很好看。'],
    ['irene', '大聖堂來信催我回去報到。我回他們說，我手上還有個病人。'],
  ],
  '職業技能': [
    ['irene', '哇！剛剛那招，再一次！再做一次給我看！'],
    ['irene_shy', '……咳。我是說，我得確認你有沒有拉傷。'],
  ],
  '磨練': [
    ['irene_worry', '昨晚我又夢到那道紅光了。它一晃一晃的，好像在等誰。'],
    ['irene_worry', '大聖堂的地下室有一本書，每次我問起，大家就換話題。我想回去把它偷……借出來。'],
    ['irene', '藥水要帶夠，別等到快倒下才喝。這是醫囑。……那，我走囉。'],
  ],
  '二轉': [
    ['', '一隻信鴿落在你肩上，腳上綁著一封字跡很急的信。'],
    ['irene', '「書借到了，別問我怎麼借的。上面說，海底有一扇門，紅光就是從門縫漏出來的。」'],
    ['irene_worry', '「可是最後一頁被人撕掉了。你也很想知道上面寫什麼吧？所以在我查到之前，不准死掉。」'],
  ],
  '轉生': [
    ['valkyrie', '……你身上有海水的味道。你見過那道光。'],
    ['valkyrie', '撕掉的那一頁在我這裡。撕它的孩子一直不肯說，我便沒有追問。'],
    ['valkyrie', '再往前走吧。等你走得夠遠，我就還給你們。'],
  ],
  '進階二轉': [
    ['irene', '你見到女武神了？她長什麼樣子？兇不兇？'],
    ['irene_worry', '今天早上，那一頁就夾在我的書裡。上面只有一句話：「關門的人，不能害怕重新開始。」'],
    ['irene_shy', '我讀完，第一個就想到你。'],
  ],
  '三轉信物': [
    ['irene', '全都找齊了？讓我看看……嗚哇，好重！'],
    ['irene', '我以前以為，英雄都是一生下來就很厲害的人。結果我認識的那個，第一次見面時連站都站不穩。'],
    ['irene_shy', '笑什麼，我是在誇你。快去朱諾吧，她在等你。'],
  ],
  '三轉': [
    ['valkyrie', '門關上了。你聽，海安靜下來了。'],
    ['valkyrie', '……先別高興。剛才關門的時候，另一邊有人在幫你推。'],
  ],
  '更高的山': [
    ['irene_worry', '海邊的漁夫說，晚上又看得到紅光了。我去看過，它還是一晃一晃的。'],
    ['irene_worry', '而且它會響。叮、叮的。……我聽過那個聲音。我一定在哪裡聽過。'],
    ['irene_shy', '我才不怕。……好啦，有一點。所以你走慢一點，等等我。'],
  ],
  '站上頂點': [
    ['valkyrie', '你們猜對了，那是一盞燈。提燈的人，是我送進門裡的。'],
    ['valkyrie', '當年我沒有攔。這一次，我要先看清楚。去打倒十個沒有人敢惹的對手，再來找我。'],
  ],
  '女武神的考驗': [
    ['valkyrie', '夠了。再讓你打下去，就沒有魔物敢當首領了。'],
    ['valkyrie', '那個人從裡面守著門，守到忘了回來的路。要去接他，得有人願意放下一切，從頭再走一遍。'],
    ['valkyrie', '我不會勸你。上一次我勸了，到現在還在後悔。'],
  ],
  [SECOND_LIFE_TITLE]: [
    ['irene_worry', '你、你這身衣服……哪裡受傷了？坐下，我看看！'],
    ['irene', '……沒受傷？對不起，我一看到你穿成這樣，就想起船上那天。'],
    ['irene', '去吧。上次是我不放心，硬要跟著你。這次，我知道你會回來。'],
  ],
  '新的道路': [
    ['irene', '等一下，別動。'],
    ['irene', '……領子又歪了。你啊，人生都重來一次了，這點還是沒變。'],
  ],
  '再次轉生': [
    ['valkyrie', '那個人就是走到這裡，然後一個人進去的。'],
    ['valkyrie', '你不一樣。有個服事每天來問我，你什麼時候回來。……很吵。'],
  ],
  '第二次巔峰': [
    ['', '門開了。黑暗的深處，有一盞紅色的燈，慢慢朝你走過來。叮、叮。'],
    ['valkyrie', '……你回來了。'],
    ['', '這句話，她不是對你說的。'],
    ['lucia_shy', '哇，好多人。……對不起，我好像走得有點久。'],
    ['irene_shy', '那個……我小時候發過一次高燒。妳大概不記得了。'],
    ['lucia', '記得呀。妳一直踢被子。'],
    ['', '艾琳張開嘴，什麼也沒說出來。過了好一會兒，她用袖子胡亂擦了擦臉。'],
    ['lucia', '前陣子有個女孩掉進海裡，我把燈舉高了一點。……有照到嗎？'],
    ['irene_worry', '……有。照得很清楚。'],
    ['irene', '我叫艾琳。這次不准偷偷走掉，妳還沒告訴我名字。'],
    ['lucia', '露希雅。'],
    ['theo', '……妳遲到了。', '', 'theo'],
    ['lucia_shy', '晚餐還有嗎？', '', 'theo'],
    ['theo_sad', '有。每天都有。', '', 'theo'],
    ['lucia', '對了，那一頁到底寫了什麼？我在裡面猜了十年。', '', 'hilda'],
    ['hilda_serious', '……「不能害怕重新開始」。', '', 'hilda'],
    ['lucia', '啊，跟我猜的一樣。', '', 'hilda'],
    ['geland', '失禮了，表格上的「失蹤」，要改成什麼？', '', 'geland'],
    ['lucia_shy', '嗯……「迷路」。', '', 'geland'],
    ['irene', '走吧，我請大家吃飯！船上那次欠你的，今天一次還清。……咦，我的錢包呢？'],
  ],
};
MAIN_QUEST.forEach(s => { if (MAIN_STORY[s.title]) s.say = MAIN_STORY[s.title]; });

/* ---------------- 新手帶路 ----------------
   Lv40 以下、沒轉生過的角色：在城裡按一下就免費送到適合等級的練功圖，不用自己找傳送師、選地圖、出城。 */
const LEAD_MAX_LV = 40;
const LEAD_FIRST_FIELD = 'prt_fild08';   // Lv7 以下固定這張：只有 Lv1～6 的怪
function leadOn() { return warpLevelOf(state) <= LEAD_MAX_LV; }
function leadFieldId() {
  const L = state.baseLevel || 1;
  if (L <= 7) return LEAD_FIRST_FIELD;
  const m = guideMapsAt(guideRouteForJob(state.jobId), L, 1)[0];
  return m ? m.id : LEAD_FIRST_FIELD;
}
// 現在這張圖就適合練：怪物平均等級不高過自己太多，也不會低到沒經驗
function leadFieldFits() {
  const m = currentMap(), L = state.baseLevel || 1;
  if (!m || m.town || !(m.monsters || []).some(x => (MONSTERS[x.id] || {}).exp > 0)) return false;
  const lv = guideMapAvgLv(m);
  return lv <= L + (L <= 7 ? 4 : 6) && lv >= L - 12;
}
/* 出發去練功圖。回傳給玩家看的一句話 */
function leadToField() {
  if (leadFieldFits()) return '這裡就很適合，角色會自己找怪打';
  const dest = leadFieldId(), name = (MAPS.find(m => m.id === dest) || {}).name;
  if (state.travel && state.travel.dest === dest) return `正在前往${name}`;
  if (!((currentMap() || {}).monsters || []).length) {
    cancelTravel(true);
    state.townTarget = null;
    state._manualTo = null;
    return startWarpPortal(dest) === false ? '現在不能離開這裡' : `出發前往${name}`;
  }
  if (startTravel(dest)) return `出發前往${name}`;
  return startTravel(nearestTownId(state.mapId)) ? '先走回城，到了再按一次' : '從這裡走不過去，請用世界地圖';
}
/* 新角色：官方的新手裝，六件都直接穿好（使用者 2026-12-24），主線「整裝待發」因此一到就能領；
   鐵盾＋披肩＋海灘鞋湊齊有套裝 MaxHP+50。
   轉職後也能繼續穿（短劍只有服事不能拿） */
const NOVICE_WEAR = ['n_cutter', 'item_2393', 'novice_guard', 'novice_hood', 'novice_boots', 'novice_egg_cap'];
// 鐵盾、披肩、海灘鞋、蛋殼帽原版限初學者，本作全職業可穿（使用者 2026-12-30）：一轉就被卸光，10 級後會卡住
['novice_guard', 'novice_hood', 'novice_boots', 'novice_egg_cap'].forEach(id => {
  const it = ITEMS[id];
  delete it.reqJobs; delete it.reqJob;
  it.desc = it.desc.replace('裝備: 初學者專用', '裝備: 所有職業');
});
function noviceStart() {
  NOVICE_WEAR.forEach(id => { addItem(id, 1, 'task'); equipItem(id); });
  state.hp = state.maxHp; state.sp = state.maxSp;
  logMsg(`新手裝已經幫你穿好：${NOVICE_WEAR.map(id => ITEMS[id].name).join('、')}。`, 'loot');
  saveGame();
}

function mainQuestState() {
  if (!state.mainQuest) state.mainQuest = { i: 0, flags: {} };
  const q = state.mainQuest;
  if (!q.flags) q.flags = {};
  if (!q.side) q.side = {};   // 支線拆出來之前的存檔：九個支線全部重新開始，主線照舊（使用者 2026-12-25）；點數仍受每步 3 次限制
  while (MAIN_QUEST[q.i] && MAIN_QUEST[q.i].side) q.i++;
  return q;
}
/* 角色本身到了主線這一步的程度沒有，不用真的領過主線（使用者 2026-12-25：有人從來不解主線）。
   轉生、Second Life 之後會退回去，之前到過的照樣算 */
function mqReach(title) {
  const k = MAIN_QUEST.findIndex(s => s.title === title);
  if (mainQuestState().i > k || slDone()) return true;
  if ((state.rebirthCount || 0) > 0 && k < MAIN_QUEST.findIndex(s => s.title === '轉生')) return true;
  return mainQuestDone(MAIN_QUEST[k]) || (mqSN() && title === '選擇你的道路');
}
// 已經出現、還沒領的支線（第幾步）。同伴的支線要先見過他（meet）；有寫 strangerTeaser 的沒見過也出現，按了先去認識他
function sideQuestSteps() {
  const q = mainQuestState();
  return MAIN_QUEST.map((s, k) => k).filter(k => {
    const s = MAIN_QUEST[k];
    if (!s.side || q.side[k] || !(k < q.i || (!state.tut && (!s.need || mqReach(s.need))))) return false;
    if (s.title === WB_QUEST_TITLE && !worldBossOpen()) return false;
    if (s.lv && state.baseLevel < s.lv && !(q.sq || {})[k]) return false;   // 要等級的支線；接下之後不會消失
    return !s.sq || !s.sq.meet || !!s.sq.strangerTeaser || !!(q.sq || {})[k] || mateActsSeen(s.sq.meet) > 0;
  });
}
function mainQuestStep() { return MAIN_QUEST[mainQuestState().i] || null; }
function mainQuestDone(step) {
  const [have, need] = step.check();
  return have >= need;
}
// 回傳領了哪幾步，一步都不能領回 false。all＝全部領取，不給就停在下一段劇情前面
// 目前這一步還沒領的下一個小目標，沒有就 null
function mainQuestPart() {
  const st = mainQuestStep();
  return st && st.parts && st.parts[mainQuestState().part || 0] || null;
}
function mainQuestPartDone() { const p = mainQuestPart(); return !!p && state.baseLevel >= p.lv; }
function claimMainPart() {
  if (!mainQuestPartDone()) return null;
  const q = mainQuestState(), p = mainQuestPart();
  payQuestReward(p.reward, [], `${mainQuestStep().title}（${p.lv} 級）`, '主線');
  q.part = (q.part || 0) + 1;
  return p;
}
function claimMainQuest(all) {
  const got = [];
  for (let step = mainQuestStep(); step && mainQuestDone(step); step = mainQuestStep()) {
    if (!all && mainQuestPart()) break;   // 小目標一段一段領
    while (claimMainPart()) ;
    if (!all && step.say && got.some(k => MAIN_QUEST[k].say)) break;
    const q = mainQuestState();
    payQuestStep(q.i, '主線');
    got.push(q.i);
    if (step.say) q.unread = (q.unread || []).concat(q.i);
    q.i++;
    const next = mainQuestStep();
    if (next && next.begin) next.begin();   // 從接到這一步才開始算的，記下起點
  }
  return got.length ? got : false;
}
// 現在連續達成、領了會有劇情的步驟數（從接到才開始算的步驟，沒接到之前不算）
function mainStoryReady() {
  let n = 0;
  for (let k = mainQuestState().i; k < MAIN_QUEST.length; k++) {
    const s = MAIN_QUEST[k];
    if (s.side) continue;
    if ((s.begin && k > mainQuestState().i) || !mainQuestDone(s)) break;
    if (s.say) n++;
  }
  return n;
}
// 下一段劇情的條件（只取說明的第一句）
function mainQuestAhead() {
  const now = mainQuestStep(), part = mainQuestPart();
  if (part) return (now.parts[now.parts.indexOf(part) + 1] || now).desc.split('。')[0];
  const s = MAIN_QUEST.find((x, k) => k > mainQuestState().i && x.say);
  return s ? s.desc.split(/[。：（]/)[0] : '';
}
// 劇情回顧：走過、有劇情的主線步驟（第幾步）
function storySteps() { const i = mainQuestState().i; return MAIN_QUEST.map((s, k) => k).filter(k => k < i && MAIN_QUEST[k].say); }
function storyRead(k) { const q = mainQuestState(); if (q.unread) q.unread = q.unread.filter(x => x !== k); }
function claimSideQuest(k) {
  if (!sideQuestSteps().includes(k) || !mainQuestDone(MAIN_QUEST[k])) return false;
  payQuestStep(k, '支線');
  mainQuestState().side[k] = 1;
  return true;
}
function payQuestStep(step0, kind) {
  const step = MAIN_QUEST[step0], r = step.reward, got = [], capped = mqPointsLeft(step0) > 0 && step.capped || [];   // 要在下面記次數之前先看
  if (r.points && mqPointsLeft(step0) > 0) {
    const paid = mqPaidCounts();
    paid[step0] = (paid[step0] || 0) + 1;
    addCashPoints(r.points, 'quest');   // 錢包一起記成有改過
    got.push(`${r.points} ${CASH_POINT_NAME}`);
  }
  payQuestReward(r, got, step.title, kind, capped);
}
function payQuestReward(r, got, title, kind, capped = []) {
  if (r.zeny) { state.gold += r.zeny; zenyIn('task', r.zeny); got.push(`${r.zeny.toLocaleString()} 鋅幣`); }
  (r.items || []).concat(capped).forEach(([id, n]) => {
    if (!ITEMS[id]) return;
    addItem(id, n, 'task');
    got.push(`${ITEMS[id].name} ×${n}`);
  });
  logMsg(`📖 ${kind}任務「${title}」完成！獲得 ${got.join('、') || '—'}。`, 'loot');
}
function questMark(flag, args) {
  mainQuestState().flags[flag] = 1;
  sqMark(flag, args);
}
// 成功時記旗標（見檔頭）
(function wrapQuestHooks() {
  const hooks = { buyItem: 'buy', depositToWarehouse: 'deposit', allocateStat: 'stat', equipItem: 'equip',
    levelUpSkill: 'skill', huntClaim: 'hunt', huntClaimRepeat: 'hunt' };
  const g = typeof globalThis !== 'undefined' ? globalThis : window;
  for (const [fn, flag] of Object.entries(hooks)) {
    const orig = g[fn];
    if (typeof orig !== 'function') continue;
    g[fn] = function () {
      const ok = orig.apply(this, arguments);
      if (ok && typeof state !== 'undefined' && state) questMark(flag, arguments);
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
