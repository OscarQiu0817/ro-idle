/* 同伴（使用者 2026-12-25）：艾琳、葛蘭、提歐、希爾妲，結局後還有露希雅。
   不是存檔角色：隊友身上 _npc＝同伴 id，等級跟著主角（最高 MATE_MAX_LV）、不分經驗、不喝主角的藥水，倒地自己站起來；一次一位，自己的角色優先。
   艾琳開場就認識、陪到 Lv40；其他人要走到他的城裡見面（第一幕）、做完他的兩個支線取得信任，看完第二幕才肯同行，沒有等級限制，也不會過期（使用者 2026-12-25）。
   全部看角色本身的進度（mqReach），不用解主線。
   mainQuest.ally = { 同伴: 1 }＝改版前就能邀的，照樣能邀。
   進度在 mainQuest.acts = { 同伴: 看過幾幕 }；mainQuest.heard = { 台詞: 1 }（對話回顧用）。
   人物：葛蘭＝太正經、什麼都要填表格、不會說謊；提歐＝話少帶刺、「順路而已」，露希雅的弟弟；
         希爾妲＝像在講課、心虛就換話題，撕掉最後一頁的人；露希雅＝慢半拍、很溫柔，提燈的人。 */
const MATE_MAX_LV = 99;
// 沒和艾琳同行過的舊角色，任務分頁給一行線索（使用者 2026-12-25）
const IRENE_CLUE = '普隆德拉的大聖堂前，有個服事到處在問，船沉的那天是誰救了她。';
// 裝備不戴帽子：頭髮要跟城裡的站立圖（素材合成）看起來是同一個人
// 普隆德拉：大聖堂在右上角、騎士團在左上角，艾琳和葛蘭照這個方位站（使用者 2026-12-25）
const MATES = {
  irene: {
    name: '艾琳', town: 'prontera', home: '普隆德拉的大聖堂', npc: { x: 4.6, y: -4, spr: 'irene_stand' },
    look: { job: 'acolyte', gender: 'female', hairStyle: 4, hairColor: 3 },
    jobs: [[1, 'acolyte']], stats: { int: 1, vit: 0.5, dex: 0.5 },
    support: ['al_heal', 'al_blessing', 'al_incagi', 'al_angelus'],
    build: [['al_heal', 3], ['al_incagi', 1], ['al_dp', 5], ['al_blessing', 1], ['al_angelus', 1], ['al_blessing', 5], ['al_heal', 5],
      ['al_incagi', 5], ['al_angelus', 5], ['al_heal', 10], ['al_blessing', 10], ['al_incagi', 10]],
    gear: [
      [1, { weapon: 'club', armor: 'item_2393' }],
      [10, { weapon: 'mace_', armor: 'item_2393', shield: 'buckler_', footgear: 'shoes_' }, '我換了一把鐵錘。別怕，是拿來打魔物的。'],
      [20, { weapon: 'chain_', armor: 'saint_robe_', shield: 'buckler_', footgear: 'shoes_', garment: 'muffler_' }, '你看你看，聖職之衣！……怎麼樣，有比較像樣嗎？'],
      [30, { weapon: 'sword_mace_', armor: 'saint_robe_', shield: 'siver_guard', footgear: 'shoes_', garment: 'muffler_' }, '這把尖刃鐵錘好重……大聖堂的人看到，應該會嚇昏吧。'],
    ],
    learn: {
      al_incagi: '加速術學會了！……欸，你跑慢一點啦！',
      al_blessing: '我學會天使之賜福了！快誇我！',
      al_angelus: '天使之障壁！這下你總算沒那麼容易受傷了。',
    },
    ask: '傷好一點沒？……我只是剛好出來透透氣，才不是在等你喔。', join: '真拿你沒辦法。走吧，我的病人。',
    leave: '那我在普隆德拉的大聖堂等你。傷口別碰水喔！', full: '你身邊已經很熱鬧了嘛。……沒關係，有空位再來找我。',
    bye: '你現在厲害到不用我跟著了。……我也該去查那本書了。想找我的話，就到普隆德拉的大聖堂來。不准隔太久喔，我的病人。',
  },
  geland: {
    name: '葛蘭', clue: '普隆德拉來了一位騎士，拿著一疊表格，四處打聽一個人。', town: 'prontera', home: '普隆德拉的騎士團', npc: { x: -4.6, y: -4, spr: 'geland_stand' },
    look: { job: 'swordsman', gender: 'male', hairStyle: 2, hairColor: 1 },
    jobs: [[1, 'swordsman'], [45, 'knight']], stats: { str: 0.7, agi: 0.3, vit: 0.7, dex: 0.4 },
    support: ['sm_endure'], attack: ['kn_bowlingbash', 'sm_bash'],
    build: [['sm_bash', 5], ['sm_provoke', 5], ['sm_endure', 3], ['sm_sword', 5], ['sm_bash', 10], ['sm_recovery', 5], ['sm_magnum', 3], ['sm_twohand', 5], ['sm_sword', 10],
      ['kn_twohandquicken', 10], ['kn_autocounter', 5], ['kn_bowlingbash', 10], ['sm_recovery', 10], ['sm_endure', 10], ['sm_provoke', 10]],
    gear: [
      [1, { weapon: 'blade', armor: 'padded_armor', shield: 'guard', footgear: 'sandals' }],
      [20, { weapon: 'ring_pommel_saber', armor: 'chain_mail', shield: 'buckler', footgear: 'boots', garment: 'muffler' }, '換了鎖子甲。走路會有聲音，需要潛行的話請先告知我。'],
      [40, { weapon: 'haedonggum', armor: 'plate_armor', shield: 'shield', footgear: 'boots', garment: 'manteau' }, '鋼鐵鎧甲。穿好花了四十分鐘，下次出發請提早通知。'],
      [65, { weapon: 'item_1129', armor: 'plate_armor', shield: 'shield', footgear: 'grave', garment: 'manteau' }, '新的長靴。舊的那雙，我寫了一封感謝信給它。'],
    ],
    learn: {
      sm_provoke: '我練了挑釁。先向你致歉：接下來我會對魔物說很失禮的話。',
      sm_endure: '霸體。簡單來說，就是很痛，但不後退。',
      kn_bowlingbash: '怪物互擊。……我對被當成球的那一位感到抱歉。',
    },
    join: '同行紀錄寫好了。出發時間：現在。', leave: '了解。我會在騎士團附近巡邏，隨時可以叫我。', full: '你的隊伍已經滿編了。規定就是規定，我等下一次。',
    reborn: '表格我重新填了一張。等級：一。……你的和我的，都是。',
    chat: [
      [1, '廣場的花圃今天少了一朵花。我問過了，是風。已記錄。'],
      [2, '那個缺口，我本來想磨平。磨到一半又停手了。留著好像比較好。'],
      [3, '禁閉室的床很硬，書很好看。最後一頁的撕痕旁邊，有乾掉的水漬。'],
      [4, '表格上終於沒有空白的欄位了。……我有點不知道今天要做什麼。'],
    ],
  },
  theo: {
    name: '提歐', clue: '艾爾貝塔的碼頭邊，有個獵人每天都擺兩個便當，卻只吃一個。', town: 'alberta', home: '艾爾貝塔的碼頭', npc: { x: -4.5, y: 6, spr: 'theo_stand' },
    look: { job: 'archer', gender: 'male', hairStyle: 5, hairColor: 7 },
    jobs: [[1, 'archer'], [45, 'hunter']], stats: { dex: 0.9, agi: 0.6, int: 0.2 },
    support: ['ac_concentration'], attack: ['ac_double'], dmg: [[45, 0.5], [60, 0.4]],
    build: [['ac_owl', 3], ['ac_double', 5], ['ac_vulture', 1], ['ac_concentration', 3], ['ac_double', 10], ['ac_shower', 5], ['ac_vulture', 10], ['ac_concentration', 10], ['ac_owl', 10],
      ['ht_beastbane', 1], ['ht_falcon', 1], ['ht_blitzbeat', 5], ['ht_steelcrow', 10], ['ht_beastbane', 10]],
    gear: [
      [1, { weapon: 'composite_bow', armor: 'leather_jacket', footgear: 'sandals' }],
      [18, { weapon: 'crossbow', armor: 'mantle', footgear: 'shoes', garment: 'hood' }, '換了弓。舊的那把是我姊選的，我收起來了。'],
      [33, { weapon: 'kakkung', armor: 'coat', footgear: 'boots', garment: 'muffler' }],
      [45, { weapon: 'hunter_bow', armor: 'coat', footgear: 'boots', garment: 'muffler' }, '獵人之弓。總算不用你等我補第二箭了。'],
    ],
    learn: {
      ac_concentration: '現在看得比較遠了。……別問我在看哪裡。',
      ac_shower: '箭雨。站我後面，別亂跑。',
      ht_falcon: '這隻鷹自己跟來的，我沒有餵牠。……只餵過一次。',
    },
    join: '……順路。', leave: '嗯。我回碼頭。你走路小聲一點。', full: '人太多了。獵物會被你們吵跑。',
    reborn: '又要從頭走？……剛好，我的箭也想重練。跟你沒關係。',
    chat: [
      [1, '便當？今天是煎蛋。……多的那份是備用的，不准碰。'],
      [2, '前面那棵樹下有蘑菇。……別笑，我只是剛好認得。'],
      [3, '漁夫說會幫我看著海，所以我可以離開一下。一下而已。'],
      [4, '我姊又跑去採蘑菇了。整整一籃。你拿一點走，拜託。'],
    ],
  },
  hilda: {
    name: '希爾妲', clue: '吉芬最近常常傳出爆炸聲。每次爆炸完，都有人在笑。', town: 'geffen', home: '吉芬的魔法師公會', npc: { x: -4.5, y: 6, spr: 'hilda_stand' },
    look: { job: 'mage', gender: 'female', hairStyle: 7, hairColor: 6 },
    jobs: [[1, 'mage'], [45, 'wizard']], stats: { int: 0.9, dex: 0.6, vit: 0.2 },
    dmg: [[50, 1], [75, 0.6]], support: [], attack: ['wz_stormgust', 'wz_jupitel', 'mg_thunderstorm', 'mg_coldbolt'],
    build: [['mg_coldbolt', 5], ['mg_srecovery', 3], ['mg_lightningbolt', 4], ['mg_thunderstorm', 5], ['mg_coldbolt', 10], ['mg_srecovery', 10], ['mg_napalmbeat', 1], ['mg_frostdiver', 1], ['mg_thunderstorm', 10],
      ['wz_jupitel', 5], ['wz_stormgust', 10], ['wz_jupitel', 10], ['mg_lightningbolt', 10], ['wz_vermilion', 10]],
    gear: [
      [1, { weapon: 'rod', armor: 'silk_robe', footgear: 'sandals' }],
      [12, { weapon: 'staff', armor: 'silver_robe', shield: 'guard', footgear: 'shoes', garment: 'hood' }, '新魔杖！說明書？……我沒有撕掉，是真的沒有附。'],
      [24, { weapon: 'survival_rod', armor: 'mantle', shield: 'guard', footgear: 'shoes', garment: 'muffler' }, '這支叫「生存的魔杖」。名字取得真好，我就是為了這個買的。'],
    ],
    learn: {
      mg_thunderstorm: '雷爆術！它的原理是……算了，先趴下！',
      wz_jupitel: '雷鳴術。老師說我唸得太快，可是魔物又不會等我。',
      wz_stormgust: '暴風雪！海底大概就是這麼冷吧。……沒事，當我沒說。',
    },
    join: '太好了！那我先把會爆炸的東西留在家裡。……大部分。', leave: '那我回吉芬整理筆記。你要是想到研究題目，寫信給我！', full: '哎呀，客滿了。沒關係，我正好有很多東西要……整理。',
    reborn: '從第一頁再來一次嗎？太好了！這次我保證，每一頁都好好看完。',
    chat: [
      [1, '我算過了。站在我旁邊，你的眉毛有九成的機率平安。'],
      [2, '老師說過，問問題之前，要先想好聽到答案會不會難過。……沒有，我隨便說說。'],
      [3, '昨天我夢到自己又跑掉了。醒來發現還在這裡，鬆了一口氣。'],
      [4, '老師說我可以補考。題目她不肯講，只說不准撕。'],
    ],
  },
  lucia: {
    name: '露希雅', town: 'prontera', npc: { x: 6.8, y: -4, spr: 'lucia_stand' },
    chat: [
      [0, '太陽好亮喔。我還不太習慣，不過很喜歡。'],
      [0, '燈的把手修好了，提歐修的。……其實我有點想念那個聲音。', 'lucia_shy'],
      [0, '艾琳說我是她的病人，不准我出城。她一直都這樣嗎？', 'lucia_shy'],
    ],
  },
};
/* 同伴篇。need＝角色要到主線哪一步的程度（mqReach），sides＝要做完哪幾個支線。
   第二幕的 sides 就是「信任」；沒看主線也要看得懂 */
const MATE_ACTS = {
  irene: [
    { title: '三瓶藥水', sides: ['城裡的商店'], say: [
      ['irene', '你剛剛付錢之前，有殺價嗎？……沒有？！你在這裡等我。'],
      ['', '過了一會兒，艾琳抱著三瓶藥水回來了。'],
      ['irene_shy', '……老闆說他家有三個小孩。別問了。']] },
    { title: '一卷繃帶', sides: ['使用倉庫'], say: [
      ['irene', '放進這裡的東西，真的不會弄丟？那幫我收一樣東西。不准偷看。'],
      ['', '是一卷繃帶。邊角泡過海水，已經洗乾淨，捲得很整齊。'],
      ['irene_shy', '就、就是船上幫你包紮剩下的那卷啦。你最好一輩子都用不到。']] },
  ],
  geland: [
    { title: '逾期未報到', need: '選擇你的道路', say: [
      ['geland', '打擾了。我在找一名服事，褐色頭髮，逾期沒有向大聖堂報到。'],
      ['', '他背後的柱子旁邊，露出半截粉紫色的緞帶。艾琳躲在那裡，拚命對你搖頭。'],
      ['geland', '你認識她？太好了。她有按時吃飯嗎？……不是審問，表格上有這一欄。'],
      ['', '你什麼也沒說。葛蘭在表格上寫了幾個字，寫得很慢。'],
      ['geland', '了解，「還不認識我，不方便透露」。很合理。我會留在騎士團附近，等你願意說的時候。']] },
    { title: '劍的缺口', sides: ['討伐佈告欄', '精煉'], say: [
      ['geland', '這把劍是我父親給我的。他說，騎士的劍不能有缺口。'],
      ['geland', '所以我從來沒有用過它。……很奇怪嗎？'],
      ['geland', '前幾天有位老太太劈不動柴。我幫了忙，結果劍刃缺了一角。'],
      ['geland_smile', '我看了它很久。現在這樣，好像才比較像一把劍。'],
      ['geland', '那張沒有人接的紙，還有那把斧頭，你都管了。所以我想跟著你走一段。'],
      ['geland', '找人的事還在進行。這一欄，我會填「協助搜尋」。', '一起走吧']] },
    { title: '第三份報告', sides: ['首領挑戰'], say: [
      ['geland', '我其實早就看到她了。第一天，她的緞帶露在柱子外面。'],
      ['geland', '報告我寫了三份。寫沒找到，是說謊。寫找到了，她就得回去。'],
      ['geland', '第三份是「該名服事正在照顧病人，無法報到」。麻煩你咳嗽一下。'],
      ['', '你咳了兩聲。'],
      ['geland_smile', '很好，屬實。'],
      ['irene_worry', '等一下！你連我的報到都幫我填好了？！……那、那我從大聖堂偷……借走的那本書呢？'],
      ['geland', '上面寫的是我借的。我確實看了兩頁，不算說謊。'],
      ['geland_smile', '要關禁閉七天。那裡很安靜，我一直想把那本書看完。……七天後，我可以再跟著你嗎？'],
      ['', '七天後，他準時站在騎士團門口，手上拿著一張填好的表格。']] },
  ],
  theo: [
    { title: '兩個便當', need: '選擇你的道路', say: [
      ['theo', '你踩到我的便當了。'],
      ['', '地上有兩個便當。被踩到的那個，筷子還沒拆開。'],
      ['theo', '算了。那份本來就沒人吃。'],
      ['theo', '你也收卡片？我姊以前收了一整盒。她說魔物會作夢，掉下來的就是夢。……很蠢吧。'],
      ['theo', '……你怎麼還在。沒事的話，走路看地上。']] },
    { title: '晚餐以前', sides: ['卡片的力量', '並肩作戰'], say: [
      ['theo', '你走路太大聲了，獵物全跑光了。'],
      ['theo', '……我姊也是。每次帶她去打獵，最後都變成採蘑菇。'],
      ['theo_sad', '她出門那天跟我說，晚餐前會回來。我那時候在跟她吵架，就沒理她。'],
      ['theo_sad', '所以你出門的時候，要是有人跟你說話，就回一句。什麼都好。'],
      ['', '你回了一句「好」。提歐愣了一下，把多的那個便當推到你面前。'],
      ['theo', '你要去打獵？我也要去那邊。……順路而已。', '一起走吧']] },
    { title: '叮、叮', need: '更高的山', say: [
      ['theo', '海上那道紅光，我看了十年。大家都說是漁船。哪有漁船十年都不動的。'],
      ['', '風停了一下。很遠的地方，有什麼東西在響。叮、叮。'],
      ['theo_sad', '……把手。她那盞燈的把手鬆了，一直說要修，一直沒修。'],
      ['theo_sad', '姊！晚餐前要回來！我聽到了！我那天有聽到！'],
      ['', '海面上的紅光，慢慢舉高了一點。'],
      ['theo_sad', '……看什麼看。風太大而已。']] },
  ],
  hilda: [
    { title: '借書的問題', need: '二轉', say: [
      ['hilda', '別碰那顆石頭，會爆炸。……開玩笑的，頂多燒掉眉毛。'],
      ['hilda_worry', '你的袖口有鹽，常去海邊？我以前也常去。看海。只是看海。'],
      ['hilda_worry', '我有過一個很嚴格的老師。後來因為借書的問題，沒能畢業。這個話題就到這裡。'],
      ['hilda', '你要是不怕眉毛不見，隨時可以再來。我這裡永遠有危險的東西可以看！']] },
    { title: '撕得整齊嗎', sides: ['附魔', '道館'], say: [
      ['hilda', '大聖堂有一本很舊的書，寫的是海底的事。聽說最後一頁被人撕掉了。……我只是聽說。'],
      ['hilda_worry', '你覺得……撕得整齊嗎？'],
      ['', '你還沒回答，她已經把右手收進袖子裡。'],
      ['hilda_worry', '今天天氣真好！我們去打最大的那一隻吧！'],
      ['hilda', '石頭也做了，屏障也做了，你居然還沒有嚇跑。讓我跟著你做研究吧。研究題目？……我再想一個。', '一起走吧']] },
    { title: '膽小鬼的研究', need: '站上頂點', say: [
      ['hilda_serious', '研究題目我想好了。「一個膽小鬼要花幾年，才敢說實話。」答案是十年。'],
      ['hilda_serious', '海底有一扇門。門快關不住的那年，要有一個人進去。辦法就寫在那本書的最後一頁。'],
      ['hilda_serious', '那一頁是我撕的。我怕老師選我。'],
      ['hilda_serious', '我以為沒有那一頁，就誰都不用去。結果有個服事說沒關係，她有帶燈。'],
      ['hilda_serious', '她問我海底冷不冷。我說不知道。那是我跟她說的最後一句話。'],
      ['', '她這次沒有換話題。'],
      ['hilda_serious', '門再打開的時候，我想站在看得到她的地方。你可以……幫我看著，別讓我跑掉嗎？']] },
  ],
};
/* 40 等後普隆德拉的艾琳，照主線進度聊天。[走過哪一步, 誰, 話]，取最後一個走過的 */
const IRENE_CHAT = [
  ['', 'irene', '你看起來已經很能照顧自己了。……真的？那轉一圈給我看看。'],
  ['磨練', 'irene_worry', '我正在抄那本書，手好痠喔。……你今天有好好吃飯嗎？'],
  ['二轉', 'irene_worry', '撕掉的那一頁，到底是誰拿走的呢。你要是在路上看到，幫我撿回來。'],
  ['進階二轉', 'irene', '城裡的人都在說你有多厲害。我跟他們說，那是我的病人。'],
  ['三轉', 'irene', '最近海邊好安靜。……太安靜了，反而睡不著。'],
  ['更高的山', 'irene', '我買了一盞燈，掛在窗邊。要是那個人找不到路，說不定看得到。'],
  [SECOND_LIFE_TITLE, 'irene', '又要從頭開始了呢。沒關係，我這裡的繃帶多得是。'],
  ['第二次巔峰', 'irene', '錢包找到了，原來一直在你的背包裡。……所以，那頓飯你想吃什麼？'],
];
/* 40 等後為什麼不能一起走：每個階段第一次找她時先說一次。書在「進階二轉」拿回最後一頁才查完，燈在「第二次巔峰」回來 */
const IRENE_STAY = [
  ['', 'irene_shy', '想找我一起去？……我也想啊。可是我有一本書還沒查完，而且你現在去的地方，我跟著只會讓你分心。'],
  ['進階二轉', 'irene_worry', '書查完了，本來想說終於可以跟你走了。……可是那道紅光，總得有人看著。你去吧，海邊有我。'],
  ['第二次巔峰', 'irene_shy', '不用再守著海邊了，可是你走得那麼快，我哪追得上。……所以啊，記得常常回來。'],
];

/* ---------------- 進度 ---------------- */
const mqAt = title => (title ? MAIN_QUEST.findIndex(s => s.title === title) : -1);
const mqPast = title => mainQuestState().i > mqAt(title);
const mateStoryDone = () => mqPast('第二次巔峰');
function mateActsSeen(id) { return (mainQuestState().acts || {})[id] || 0; }
function mateArcDone(id) { return mateActsSeen(id) >= (MATE_ACTS[id] || []).length; }
const sidesLeft = a => (a.sides || []).filter(t => !mainQuestState().side[mqAt(t)]);
const REACH_TEXT = { '選擇你的道路': '一轉', '二轉': '二轉', '更高的山': '基礎等級 150', '站上頂點': '基礎等級 175、職業等級練滿' };
// 還沒達成的條件
function actNeeds(a) {
  return sidesLeft(a).map(t => `完成支線「${t}」`).concat(a.need && !mqReach(a.need) ? [REACH_TEXT[a.need]] : []);
}
const mateTa = id => ((MATES[id].look || {}).gender === 'male' ? '他' : '她');
/* 信任：第二幕要的那幾個支線。見過面、還不能邀的才有，其他回 '' */
function mateTrustText(id) {
  if (!MATES[id].clue || !mateMet(id) || mateActsSeen(id) > 1 || allyBefore(id)) return '';
  const a = MATE_ACTS[id][1], left = sidesLeft(a), ta = mateTa(id);
  return `信任 ${a.sides.length - left.length}／${a.sides.length}　` + (left.length ? `再完成支線${left.map(t => `「${t}」`).join('')}，${ta}就會願意同行` : `${ta}有話想跟你說，去${MATES[id].home}找${ta}`);
}
// 改版前看過第一幕就能邀的，照樣能邀
function allyBefore(id) {
  const q = mainQuestState();
  if (!q.ally) { q.ally = {}; Object.keys(q.acts || {}).forEach(x => { if (x !== 'irene' && q.acts[x] > 0) q.ally[x] = 1; }); }
  return !!q.ally[id];
}
// 支線裡陪你打的那位：做完就先回去
function mateAlong(id) { return sideQuestSteps().some(k => sqRow(k) && MAIN_QUEST[k].sq.with === id); }
function mateActOpen(id, n) {
  const a = MATE_ACTS[id][n];
  return (!a.need || mqReach(a.need)) && !sidesLeft(a).length;
}
// 這個人下一幕可以看了＝第幾幕，沒有就 -1
function mateActReady(id) {
  const n = mateActsSeen(id);
  return MATE_ACTS[id] && n < MATE_ACTS[id].length && mateActOpen(id, n) ? n : -1;
}
function mateActsReady() { return state.tut ? [] : Object.keys(MATE_ACTS).filter(id => mateActReady(id) >= 0); }
function mateActSee(id, n) {
  const q = mainQuestState();
  allyBefore(id);   // 先記下改版前能邀的，才不會把新認識的也算進去
  q.acts = q.acts || {};
  q.acts[id] = Math.max(q.acts[id] || 0, n + 1);
}
// 還沒看的同伴篇：「看完○○的「幕名」（條件）」；都看過就空字串
function mateActsLeft(id) {
  const left = (MATE_ACTS[id] || []).slice(mateActsSeen(id));
  if (!left.length) return '';
  const need = [...new Set(left.flatMap(actNeeds))].join('、');
  return `看完${MATES[id].name}的同伴篇${left.map(a => `「${a.title}」`).join('')}${need ? `（條件：${need}）` : ''}`;
}
function mateActHint(id, n) {
  return (n > mateActsSeen(id) ? ['看完前一段'] : []).concat(actNeeds(MATE_ACTS[id][n])).join('、');
}

/* ---------------- 對話回顧 ----------------
   聽過就亮；那個人的同伴篇全部看完後，條件已經達成過的也一起亮（掛機時錯過的補得回來） */
const lvPast = lv => state.baseLevel >= lv || (state.rebirthCount || 0) > 0 || ((state.secondLife || 0) > 0);
const MATE_TALK = (() => {
  const out = [];
  // title 標題、hint 條件（亮了也照寫，才對得起來）、past 條件達成過、missed 現在已經聽不到了
  const add = (id, key, who, text, title, hint, past, missed) => out.push({ id, key: `${id}:${key}`, who, text, title, hint, past, missed });
  Object.keys(MATES).forEach(id => {
    const m = MATES[id], yes = () => true, ta = m.look && m.look.gender === 'male' ? '他' : '她';
    const gone = () => id === 'irene' && !leadOn();   // 40 等後艾琳不再同行
    if (m.ask) add(id, 'ask', 'irene_shy', m.ask, '出發之前', '40 等以前，到普隆德拉找她', yes, gone);
    if (m.join) add(id, 'join', id, m.join, '一起走', `邀${ta}加入隊伍`, yes, gone);
    if (m.leave) add(id, 'leave', id, m.leave, '先分開', `同行時請${ta}退隊`, yes, gone);
    if (m.full) add(id, 'full', id, m.full, '沒有空位', `隊伍坐滿時去找${ta}`, yes, gone);
    if (m.bye) add(id, 'bye', 'irene_shy', m.bye, '各忙各的', '同行到 41 等', () => !leadOn(), gone);
    Object.keys(m.learn || {}).forEach(sk => {
      let lv = 1;
      while (lv < MATE_MAX_LV && !mateSkills(m, lv)[sk]) lv++;
      add(id, 'learn' + sk, id, m.learn[sk], `學會${skillDisplayName(SKILLS[sk])}`, `同行時達到 ${lv} 等`, () => lvPast(lv), gone);
    });
    (m.gear || []).filter(g => g[2]).forEach(g => add(id, 'gear' + g[0], id, g[2], `換新裝備（${g[0]} 等）`, `同行時達到 ${g[0]} 等`, () => lvPast(g[0]), gone));
    (m.chat || []).forEach((c, k) => add(id, 'chat' + k, c[2] || id, c[1], `閒聊 ${k + 1}`,
      id === 'lucia' ? `主線全部完成後，找${ta}聊天` : c[0] > 3 ? `主線和${ta}的故事都看完後，找${ta}聊天` : c[0] === 1 ? `見過面後，再找${ta}聊天` : `看完「${MATE_ACTS[id][c[0] - 1].title}」後，找${ta}聊天`, () => mateChatOpen(id, c)));
  });
  // 艾琳只說目前階段的那一句：主線走到下一個階段，前一句就聽不到了
  [[IRENE_STAY, 'stay', '留在普隆德拉', '找她'], [IRENE_CHAT, 'chat', '近況', '再找她聊天']].forEach(([list, key, title, go]) => list.forEach((c, k) =>
    add('irene', key + k, c[1], c[2], `${title} ${k + 1}`, `40 等後${c[0] ? `、完成主線「${c[0]}」` : ''}，${go}`,
      () => !leadOn() && mqPast(c[0]), () => !leadOn() && !!list[k + 1] && mqPast(list[k + 1][0]))));
  return out;
})();
function mateHear(key) {
  const q = mainQuestState();
  q.heard = q.heard || {};
  q.heard[key] = 1;
}
function mateTalkOpen(t) { return !!(mainQuestState().heard || {})[t.key] || ((t.id === 'lucia' ? mateStoryDone() : mateArcDone(t.id)) && t.past()); }
function mateChatOpen(id, c) { return c[0] > 3 ? mateStoryDone() && mateArcDone(id) : id === 'lucia' ? mateStoryDone() : mateActsSeen(id) >= c[0]; }
// 找他聊天：輪著說，剛解鎖還沒聽過的先說
function mateChatNext(id) {
  const open = MATES[id].chat.map((c, k) => k).filter(k => mateChatOpen(id, MATES[id].chat[k]));
  if (!open.length) return null;
  const q = mainQuestState(), heard = q.heard || {};
  let k = open.find(x => !heard[`${id}:chat${x}`]);
  if (k == null) { q.chatN = (q.chatN || 0) + 1; k = open[q.chatN % open.length]; }
  mateHear(`${id}:chat${k}`);
  const c = MATES[id].chat[k];
  return [c[2] || id, c[1]];   // c[2]＝用哪張表情
}

/* ---------------- 隊伍裡的同伴 ---------------- */
function isCompanion(a) { return !!(a && a._npc); }
// 傷害倍率：目標是清怪比帶一個同級玩家慢一些。
// dmg＝[[等級, 倍率], [等級, 倍率]]：兩個等級之間逐級降，不能一次降（升級會變弱，使用者 2026-12-26）
function mateDmgMult(a) {
  const d = mateOf(a).dmg;
  if (!d) return 1;
  const [[l0, m0], [l1, m1]] = d;
  return m0 + (m1 - m0) * Math.min(1, Math.max(0, (a.baseLevel - l0) / (l1 - l0)));
}
function mateOf(a) { return MATES[a._npc] || MATES.irene; }
function companionOf(st) { return ((st || state).allies || []).find(isCompanion) || null; }
function mateInvitable(id) { return !!MATES[id].jobs && !state.tut && (id === 'irene' ? leadOn() : mateActsSeen(id) > 1 || allyBefore(id) || mateAlong(id)); }
// 找他說話時，他有支線想拜託你（第幾步），沒有就 -1
function mateAskAt(id) { const k = sideQuestSteps().find(x => !sqRow(x) && MAIN_QUEST[x].sq.meet === id); return k == null ? -1 : k; }
// 現在待在自己城裡的人
function mateInTown(id) {
  if (state.tut) return false;
  const c = companionOf();
  if (c && c._npc === id) return false;
  if (id === 'irene') return true;
  if (id === 'lucia') return mateStoryDone();
  return mateActsSeen(id) > 0 || mateActReady(id) >= 0;
}
// 任務要找的人在這座城等你：傳送免費，不會因為沒錢就見不到（使用者 2026-12-25）
function questWaitsIn(town) {
  if (state.tut) return false;
  if (town === MATES.irene.town && ireneWaits()) return true;
  return Object.keys(MATES).some(id => MATES[id].town === town && mateInTown(id) && ((MATE_ACTS[id] && mateActReady(id) >= 0) || sqTalkAt(id) >= 0))
    || (town === SQ_TOWN && Object.keys(SQ_PEOPLE).some(id => sqTalkAt(id) >= 0));
}
function mateTownNpcs(town) {
  return Object.keys(MATES).filter(id => MATES[id].town === town && mateInTown(id)).map(id => {
    const m = MATES[id];
    return Object.assign({ id, name: m.name, role: 'mate', district: 'guild' }, m.npc, MATE_ACTS[id] && ((id === 'irene' && ireneWaits()) || mateActReady(id) >= 0 || mateAskAt(id) >= 0 || sqTalkAt(id) >= 0) ? { bubble: '…！' } : {});
  });
}
// 隊伍面板的「邀請」
// 還能同行、但從來沒跟她走過也沒被她問過
function ireneWaits() {
  const q = mainQuestState(), heard = q.heard || {};
  return !state.tut && leadOn() && !q.along && (companionOf() || {})._npc !== 'irene' && !['ask', 'join', 'leave', 'full'].some(k => heard['irene:' + k]);
}
// 隊伍面板：現在沒有能邀的同伴時，告訴玩家去哪裡找。還有人沒同行過才寫
function mateFindText() {
  const ids = Object.keys(MATE_ACTS).filter(id => id !== 'irene' && !mateInvitable(id));
  if (state.tut || !ids.length) return '';
  if (ids.some(id => mateActReady(id) === 0)) return '城裡有人的消息：到「任務 → 主線・支線」看「聽說……」，見面後做完他的支線，就會願意同行。';
  if (ids.some(mateMet)) return '見過面的同伴，做完他的支線就會願意同行。到「任務 → 主線・支線 → 角色介紹」看還差什麼。';
  return '一轉、二轉之後，任務分頁會出現「聽說……」的消息，跟著去就會遇到能同行的人。';
}
function mateInvite(id) {
  if (!companionJoin(id)) return false;
  mateHear(id + ':join');
  logMsg(`💬 ${MATES[id].name}：「${MATES[id].join}」`);
  return true;
}
// 認識了沒（回顧裡才列出來）
function mateMet(id) { return id === 'irene' ? !!mainQuestState().met || mateActsSeen(id) > 0 || storySteps().some(k => !(mainQuestState().unread || []).includes(k)) : id === 'lucia' ? mateStoryDone() : mateActsSeen(id) > 0; }
// 主角自己的隊友排好之後，還有位置才留同伴
function keepCompanion(list, prev) {
  const c = (prev || []).find(isCompanion);
  if (!c || list.includes(c)) return list;
  if (list.length < ALLY_MAX) return list.concat([c]);
  companionFull(c._npc);
  return list;
}
function companionFull(id) {
  const m = MATES[id] || MATES.irene, t = `隊伍滿了，${m.name}先回${m.home}等你`;
  logMsg(`👋 ${t}。`);
  if (typeof showToast === 'function') showToast(t);
}
function mateLevel() { return Math.min(MATE_MAX_LV, state.baseLevel); }
// jobs＝[幾等開始學這個職業的招式, 職業]。職業和外觀一律是最後那個，城裡和隊伍裡看起來才一樣
function mateJob(m, lv) { return m.jobs.filter(j => lv >= j[0]).pop(); }
function mateJobId(m) { return m.jobs[m.jobs.length - 1][1]; }
function mateJobLevel(m, lv) { const j = mateJob(m, lv); return j === m.jobs[0] ? Math.min(50, lv + 2) : Math.min(50, lv - j[0] + 1); }
function mateGear(m, lv) { return m.gear.filter(g => lv >= g[0]).pop(); }
// 照順序點，技能點跟玩家同一套：一轉 49 點，二轉再照職業等級；還沒二轉的技能先跳過
function mateSkills(m, lv) {
  const second = mateJob(m, lv) !== m.jobs[0], own = new Set((JOB_TREE[m.jobs[0][1]].skills || []).map(s => s.id));
  let points = mateJobLevel(m, lv) - 1 + (second ? 49 : 0);
  const out = {};
  for (const [id, to] of m.build) {
    if (!second && !own.has(id)) continue;
    while ((out[id] || 0) < to && points > 0) { out[id] = (out[id] || 0) + 1; points--; }
  }
  return out;
}
// 同行時已經會的招式、穿上的裝備：台詞算聽過（使用者 2026-12-25：見面時多半早就超過那個等級）
const _mateKnown = new WeakSet();
function mateKnown(c) {
  if (_mateKnown.has(c)) return;
  _mateKnown.add(c);
  if (c._npc === 'irene') mainQuestState().along = 1;
  const m = mateOf(c), sk = mateSkills(m, c.baseLevel);
  Object.keys(m.learn || {}).filter(x => sk[x]).forEach(x => mateHear(`${c._npc}:learn${x}`));
  m.gear.filter(g => g[2] && g[0] <= c.baseLevel).forEach(g => mateHear(`${c._npc}:gear${g[0]}`));
}
// 升級後學了新招或換了裝備，說一句話；主角轉生、跟著變回 1 級也說一句（使用者 2026-12-26）
function companionGrew(m, id, from, to) {
  const a = mateSkills(m, from), b = mateSkills(m, to), lines = [];
  if (to < from && m.reborn) lines.push(m.reborn);
  Object.keys(m.learn).filter(sk => b[sk] && !a[sk]).forEach(sk => { mateHear(`${id}:learn${sk}`); lines.push(m.learn[sk]); });
  m.gear.filter(g => g[2] && g[0] > from && g[0] <= to).forEach(g => { mateHear(`${id}:gear${g[0]}`); lines.push(g[2]); });
  lines.forEach(t => logMsg(`💬 ${m.name}：「${t}」`));
  if (lines.length && typeof showToast === 'function') showToast(`${m.name}：「${lines[lines.length - 1]}」`);
}
function companionBuild(lv, id = 'irene') {
  const m = MATES[id];
  const saved = state, savedSup = _suppressSave, savedLog = logMsg;
  let a = null;
  _suppressSave = true;
  logMsg = () => {};
  try {
    createCharacter(m.name, {}, m.look.gender, m.look);
    const s = state, second = m.jobs.length > 1;
    s.jobId = mateJobId(m);
    s.baseLevel = lv;
    s.jobLevel = second && mateJob(m, lv) === m.jobs[0] ? 1 : mateJobLevel(m, lv);
    s.jobLevelHistory = { novice: 10 };
    if (second) s.jobLevelHistory[m.jobs[0][1]] = 50;
    Object.keys(m.stats).forEach(k => { s.stats[k] = Math.min(99, 5 + Math.floor(lv * m.stats[k])); });
    s.statPoints = 0;
    Object.assign(s.equip, mateGear(m, lv)[1]);
    s.learnedSkills = mateSkills(m, lv);
    if (s.learnedSkills.ht_falcon) s.hasFalcon = true;
    s.autoSupportSkills = {};
    m.support.forEach(sk => { s.autoSupportSkills[sk] = true; });
    s.autoHealConfig = { al_heal: { hpThreshold: 60, spThreshold: 0 } };
    const slots = (m.attack || []).filter(sk => s.learnedSkills[sk]);
    if (slots.length) {
      s.autoSkill = true;
      s.autoSkillConfig = defaultAutoSkillConfig();
      slots.forEach((sk, k) => { s.autoSkillConfig.slots[k] = { skillId: sk, spThreshold: 15, minMobs: 1 }; });
    }
    s.mapId = saved.mapId;
    a = buildAllySnapshot(s, 'npc_' + id);
  } finally { state = saved; _suppressSave = savedSup; logMsg = savedLog; }
  if (a) a._npc = id;
  return a;
}
// 加入；身邊已經有別的同伴就換人
function companionJoin(id = 'irene') {
  const old = companionOf();
  if ((old && old._npc === id) || (id === 'irene' ? !leadOn() : !mateInvitable(id))) return false;
  if (allyList().filter(a => !isCompanion(a)).length >= ALLY_MAX) return false;
  const a = companionBuild(mateLevel(), id);
  if (!a) return false;
  if (old) companionLeave(`${mateOf(old).name}先回${mateOf(old).home}了`);
  allyList().push(a);
  mateKnown(a);
  if (id === 'irene') mainQuestState().met = 1;   // 主線劇情不用再自我介紹
  logMsg(`🤝 ${MATES[id].name} 加入了隊伍！`);
  if (typeof notePartyRateReset === 'function') notePartyRateReset();
  saveGame();
  return true;
}
function companionLeave(why, quiet) {
  state.allies = allyList().filter(a => !isCompanion(a));
  logMsg(`👋 ${why}`);
  if (!quiet && typeof showToast === 'function') showToast(why);
  if (typeof notePartyRateReset === 'function') notePartyRateReset();
  saveGame();
}
// 玩家請他退隊
function companionDismiss(a) {
  mateHear(`${a._npc}:leave`);
  companionLeave(`${mateOf(a).name}：「${mateOf(a).leave}」`);
}
function companionTick() {
  sideQuestTick();
  if (typeof titleTick === 'function') titleTick();
  if (state.companionOut) { const id = state.companionOut; delete state.companionOut; companionFull(id); }   // 別的角色組隊把位置坐滿了
  if (state.mateBye && typeof mateByeTalk === 'function') mateByeTalk();
  const c = companionOf();
  if (!c) return;
  const m = mateOf(c), lv = mateLevel();
  if (c._npc === 'irene' && !leadOn()) { state.mateBye = 1; companionLeave(`${m.name}：「${m.bye}」`, true); return; }   // 道別用對話框演（mateByeTalk），看過才算
  if (c._npc !== 'irene' && !mateInvitable(c._npc) && mateActReady(c._npc) !== 1) { companionDismiss(c); return; }   // 陪打的支線做完了
  c._homeMapId = state.mapId;
  mateKnown(c);
  if (c._downed && gameNow() >= (c._reviveAt || 0)) {
    c._downed = false;
    c.hp = Math.ceil(c.maxHp / 2);
    c._atkAccum = 0; c._lastAttackAt = 0;
    logMsg(`${m.name} 重新站了起來。`);
  }
  if (c.baseLevel === lv) return;
  const fresh = companionBuild(lv, c._npc);
  if (!fresh) return;
  keepAllyCombat(fresh, c, false);
  state.allies[state.allies.indexOf(c)] = fresh;
  companionGrew(m, c._npc, c.baseLevel, lv);
}

/* ---------------- 角色介紹（任務分頁） ----------------
   只放五位主要角色，配角不用（使用者 2026-12-25）。notes 每一段各自解鎖：act＝看過同伴篇第幾幕；main＝走過主線；arc＝看完誰的同伴篇。
   face＝頭部在立繪的哪裡：[左, 上, 邊長]，都是圖寬的幾倍。任何一段解鎖就算認識；沒認識的不寫名字（露希雅到結局才知道）。寫看過的事，不要先講後面的 */
const CHARA_NOTES = [
  { id: 'irene', face: [0.05, -0.02, 0.84], role: '服事', quote: '坐好，不准動。從現在起，你是我的病人。', notes: [
    [{ met: 1 }, '沉船那晚，被你從水裡救起來的服事。嘴硬心軟，明明擔心得要命，偏要說這是醫囑。她說這輩子再也不要搭船了。'],
    [{ main: '初心者畢業' }, '小時候生過一場大病，有個不認識的服事守了她一整晚，天沒亮就走了。她只記得叮、叮的聲音。從那天起，她就想變成那樣的人。'],
    [{ act: 2 }, '船上幫你包紮剩下的那卷繃帶，她洗乾淨、捲整齊，收在倉庫裡。她希望你一輩子都用不到。'],
    [{ main: '第二次巔峰' }, '她終於見到當年守著她的人，也問到了名字。說好要請大家吃飯，錢包卻不見了。'],
  ] },
  { id: 'geland', face: [0.29, -0.01, 0.47], role: '騎士', quote: '她有按時吃飯嗎？……不是審問，表格上有這一欄。', notes: [
    [{ act: 1 }, '奉命來找艾琳的騎士，找到人之前不能回去。太正經，不會說謊，什麼事都要填表格。'],
    [{ act: 2 }, '父親說騎士的劍不能有缺口，所以他從來不敢用那把劍。直到有一天，他拿它幫一位老太太劈柴。'],
    [{ act: 3 }, '其實第一天就看到艾琳的緞帶了。報告寫了三份，最後一份沒有半句謊話，只是需要你咳兩聲。'],
    [{ arc: 'geland', main: '第二次巔峰' }, '那張表格上的「失蹤」，他親手改成了「迷路」。'],
  ] },
  { id: 'theo', face: [0.3, -0.01, 0.48], role: '獵人', quote: '你踩到我的便當了。', notes: [
    [{ act: 1 }, '住在艾爾貝塔碼頭的獵人。話少、帶刺，心軟的時候會先罵人。他身邊總是放著兩個便當。'],
    [{ act: 2 }, '姊姊出門那天說，晚餐前會回來。那時候他們在吵架，他沒有理她。所以他要你記得，有人跟你說話就回一句。'],
    [{ act: 3 }, '海上那道紅光，他看了十年。聽見叮、叮的聲音，他就認出那是姊姊的燈，對著海把當年沒說的話喊了回去。'],
    [{ arc: 'theo', main: '第二次巔峰' }, '便當還是做兩份。現在兩份都有人吃了。'],
  ] },
  { id: 'hilda', face: [0.2, -0.01, 0.5], role: '巫師', quote: '別碰那顆石頭，會爆炸。……開玩笑的，頂多燒掉眉毛。', notes: [
    [{ act: 1 }, '吉芬的巫師。講話像在上課，一心虛就換話題。她說自己因為借書的問題，沒能畢業。'],
    [{ act: 2 }, '大聖堂有一本舊書少了最後一頁。她只問你撕得整不整齊，然後把右手收進袖子裡。'],
    [{ act: 3 }, '那一頁是她撕的。她以為沒有那一頁，就誰都不用進去。她花了十年才敢說出來，還請你看著她，別讓她跑掉。'],
    [{ arc: 'hilda', main: '第二次巔峰' }, '門打開的時候，她站在看得到的地方。這次，她沒有跑掉。'],
  ] },
  { id: 'lucia', face: [0.1, -0.01, 0.66], role: '服事', quote: '對不起，我好像走得有點久。', home: '普隆德拉，艾琳的旁邊', notes: [
    [{ main: '第二次巔峰' }, '提著紅色的燈，從海底走回來的服事。慢半拍，很溫柔，總是把很大的事說得很小。艾琳小時候發高燒，守了一整晚的人就是她。'],
    [{ main: '第二次巔峰', arc: 'theo' }, '提歐的姊姊。出門那天說晚餐前會回來，結果遲到了十年。她喜歡蘑菇，去打獵也會變成採蘑菇。'],
    [{ main: '第二次巔峰', arc: 'hilda' }, '門快關不住的那年，她說沒關係，她有帶燈，就一個人走了進去。最後一頁寫了什麼，她在裡面猜了十年，還猜對了。'],
  ] },
];
function charaNoteOpen(id, c) {
  const q = mainQuestState();
  if (c.met && !mateMet('irene')) return false;
  if (c.act && mateActsSeen(id) < c.act) return false;
  if (c.arc && !mateArcDone(c.arc)) return false;
  return !c.main || (mqPast(c.main) && !(q.unread || []).includes(mqAt(c.main)));   // 領了但劇情還沒看的，先不寫
}
function charaKnown(c) { return c.notes.some(n => charaNoteOpen(c.id, n[0])); }
function charaNoteHint(id, c) {
  const bits = [];
  if (c.met) bits.push('認識艾琳');
  if (c.act) bits.push(`看完${MATES[id].name}的「${MATE_ACTS[id][c.act - 1].title}」${mateActReady(id) === c.act - 1 ? '（現在就能去找他）'.replace('他', mateTa(id)) : ''}`);
  if (c.main && !mqPast(c.main)) bits.push(`完成主線「${c.main}」`);
  else if (c.main && (mainQuestState().unread || []).includes(mqAt(c.main))) bits.push(`在「劇情回顧」看完「${c.main}」`);
  if (c.arc && mateArcDone(c.arc)) return bits.join('、');
  if (c.arc && c.arc !== id) bits.push(`看完${mateMet(c.arc) ? MATES[c.arc].name : '另一位同伴'}的故事`);
  else if (c.arc) bits.push(`看完${mateTa(id)}的故事`);
  return bits.join('、');
}
