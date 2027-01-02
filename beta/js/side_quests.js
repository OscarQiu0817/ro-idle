/* 支線任務（使用者 2026-12-25）：主線拆出來的九步，每個都有自己的劇情，而且要實際去做，
   不能靠身上現成的東西點一下就完成。都從接下之後才開始算。
   stages 一段一段走，說明寫在 desc，種類：
     kill：打任務專用的魔物（SQ_MOBS），每隻必掉一個任務道具，湊滿 n 個。站在有 mobs 同種魔物的地圖就會一隻一隻出現；
           說明有指定地點的寫 at（地圖 id 開頭，可以好幾個），只在那裡出現，「帶我去」去第一個；
           哪裡都算、但「帶我去」要避開危險路線的寫 go
     foe：任務專用的首領（SQ_FOES）。到了那張圖先說 say 那段話再出現，倒下或離開牠就走了，可以再挑戰
     team：身邊有隊友（自己的角色或同伴）時打倒 n 隻
     mark：做一次某件事（questMark 的旗標；item 有寫＝買這一種，要買滿 n 個）
     talk：去找這個人（主城的 NPC、普隆德拉的 SQ_PEOPLE、同伴 id）。say 的第三格是按鈕，按「下次再說」就還沒完成
     attach：說完要選一件身上的裝備附上去
     when：條件成立就算完成（跟 mark 一起寫＝兩個有一個就行）　spar：攻城練習賽，door＝找誰進場（js/gvg.js）
   meet：這位同伴的支線，見過面（看過第一幕）才會出現。with：接下後他會陪你做，做完先回去。
   give／take：做完這一段拿到／交出去的任務道具（SQ_ITEMS）。任務道具放 mainQuest.bag，不能賣、不能交易。
   任務魔物只在線上打的時候出現，照原本那種魔物給經驗，不掉東西、不算圖鑑。
   進度在 mainQuest.sq = { 第幾步: { s: 第幾段, n: 做了幾次 } }。 */
const SQ_TOWN = 'prontera';
const SQ_PEOPLE = {
  captain: { name: '船長', who: 'sailor', x: -5.4, y: 6, spr: '4_m_seaman' },
  granny: { name: '老奶奶', who: 'granny', x: 5.4, y: 6, spr: '4_f_einold' },
};
// 任務道具：icon 借用現成道具的圖
const SQ_ITEMS = {
  jelly: { name: '軟軟的果凍', icon: 'core_jelly', desc: '船長要煮湯的材料。放在手心會自己抖。' },
  luggage: { name: '泡過水的行李', icon: 'small_wooden_chest', desc: '沉船乘客的行李，角落縫著名字。' },
  letter: { name: '被咬破的信', icon: 'unsent_mail', desc: '缺了角的信紙，上面是同一個人的字。' },
  old_axe: { name: '老頭子的斧頭', icon: 'axe', desc: '老奶奶家的斧頭，三十年沒磨，斧柄卻很滑。' },
  new_axe: { name: '磨亮的斧頭', icon: 'axe', desc: '你親手敲了三下。斧刃照得出人影。' },
  ore: { name: '細碎的鐵礦', icon: 'iron_ore', desc: '修斧頭要用的鐵礦。' },
  cap: { name: '夾著紙片的傘帽', icon: 'mushroom_spore', desc: '傘帽裡夾著撕碎的卡片邊角。大的那一塊不在這裡。' },
  old_card: { name: '褪色的魔菇卡片', icon: 'spore_card', desc: '背面有一行很小的字。' },
  scratch: { name: '抓痕的拓印', icon: 'unsent_mail', desc: '從逃出森林的魔物身上拓下來的，爪子比手掌還寬。' },
  fang: { name: '灰背的斷牙', icon: 'claw_of_wolves', desc: '灰背退走時留下的。可以拿去給村子裡的人看。' },
  core: { name: '堅硬的核心', icon: 'very_hard_stone', desc: '還溫溫的。希爾妲說這種最硬。' },
  nametag: { name: '生鏽的名牌', icon: 'medal_swordman', desc: '斐揚洞穴的守衛掛在胸口的。擦一擦，還看得到名字。' },
  glow: { name: '水母的微光', icon: 'fluorescent_liquid', desc: '裝在瓶子裡，晃一下就亮一下。' },
  emp_shard: { name: '華麗金屬碎片', icon: 'emperium', desc: '旗桿頂端敲下來的。拼起來剛好是一整塊。' },
  powder: { name: '潮濕的貝殼粉', icon: 'conch', desc: '聞起來像海邊的早晨。' },
  tide_stone: { name: '潮光石', icon: 'red_jewel', desc: '希爾妲做的第十二顆。應該是藍色的，結果是紅色的。' },
};
// 任務魔物：原本的魔物 → 任務裡的名字
const SQ_MOBS = {
  poring: '特別有彈性的波利', drops: '特別有彈性的土波利', poporing: '特別有彈性的波波利',
  lunatic: '叼著行李的瘋兔', fabre: '拖著行李的綠棉蟲',
  thief_bug: '搬信的盜蟲', thief_bug_female: '搬信的雌盜蟲',
  tarou: '抱著鐵礦的白鼠', martin: '抱著鐵礦的土撥鼠', giearth: '抱著鐵礦的基爾瑟',
  spore: '傘帽鼓鼓的魔菇', poison_spore: '傘帽鼓鼓的毒魔菇',
  wolf: '逃出森林的狼', savage: '逃出森林的野豬', bigfoot: '逃出森林的大腳熊',
  skeleton: '還在站崗的邪骸', soldier_skeleton: '還在巡邏的邪骸', archer_skeleton: '還在瞭望的邪骸',
  golem: '胸口發燙的巨石怪', mimic: '咬著硬石的邪惡箱',
  marina: '發光的水母', plankton: '發光的漂浮蟲',
  coco: '藏著亮片的松鼠', horn: '角上卡著亮片的鍬形蟲',
  vadon: '殼上沾潮的螃蟹', cornutus: '殼上沾潮的卡那多斯', kukre: '殼上沾潮的庫克雷',
};
// 任務首領：like＝外觀與屬性照這隻，數值自己定；guards＝身邊帶的任務魔物
const SQ_FOES = {
  old_spore: { name: '收藏家・老魔菇', like: 'poison_spore', map: 'pay_fild08', lv: 28, hp: 8500, atk: 60, exp: 2000, jobExp: 1600, guards: ['spore', 'spore'],
    come: '地上的傘帽一個個讓開，最大的那一朵站了起來。', gone: '老魔菇抱緊卡片，縮回地底。' },
  greyback: { name: '狼王・灰背', like: 'vagabond_wolf', map: 'prt_maze01', lv: 58, hp: 26000, atk: 210, exp: 12000, jobExp: 9000, guards: ['wolf', 'wolf'],
    come: '樹林一下子安靜了。灰背從黑暗裡走出來。', gone: '灰背看了你一眼，慢慢走回森林深處。' },
  // 道館支線專用（使用者 2026-12-25）：不用入場費，door＝找誰進場
  sparring: { name: '館主的陪練・皮里恩', like: 'phreeoni', map: 'dojo_arena', door: 'dojo', lv: 55, hp: 24000, atk: 200, exp: 11000, jobExp: 8500, guards: [],
    stat: { hit: 184, flee: 200, hitReq: 220, fleeReq: 259, def: 90, defSoft: 40, mdef: 15, mdefSoft: 38, atkInterval: 1.2 },
    come: '皮里恩揮了第一拳。屏障晃了一下，沒有破。', gone: '皮里恩打了個呵欠，坐了回去。' },
};
const SQ_SPAWN_GAP = 6000;   // 打倒一隻任務魔物後，隔多久出下一隻
const SIDE_STORY = {
  '城裡的商店': {
    teaser: '船長在普隆德拉的廣場上，對著一口空鍋子發呆。',
    begin: [
      ['sailor', '人都救上來了，鍋子也撈回來了。就是沒有東西可以放進去。'],
      ['sailor', '三十張嘴，喝了兩天海水。你去幫我找點能煮的，軟的、會跳的都行。'],
    ],
    stages: [
      { kill: [{ mobs: ['poring', 'drops', 'poporing'], n: 6, item: 'jelly' }], desc: '波利出沒的地方，混著幾隻特別有彈性的。打倒牠們，收集煮湯的材料。' },
      { mark: 'buy', item: 'red_potion', n: 3, lead: 'hub:item', desc: '湯的顏色不太對。到主城的道具商人那裡買 3 瓶紅色藥水。' },
      { talk: 'captain', take: ['jelly'], desc: '把材料拿去給普隆德拉廣場的船長。', say: [
        ['', '果凍和藥水一起倒進鍋子裡。湯是紅的，而且會動。'],
        ['sailor', '……它剛剛是不是看了我一眼？'],
        ['irene_worry', '我喝了一口。它好像也喝了我一口。'],
        ['sailor', '通通喝完，一口都不准剩！活下來的人，才有資格嫌湯難喝。'],
        ['', '三十個人排著隊，一邊罵一邊喝。有人喝到一半，低著頭笑了出來。']] },
    ],
  },
  '使用倉庫': {
    teaser: '沉船的行李漂上岸，被魔物叼走了不少。船長想把它們找回來。',
    begin: [
      ['sailor', '船上那些人的行李漂上岸了。結果被兔子和蟲子叼得到處都是。'],
      ['sailor', '都不值錢。可是每一件都縫了名字，總會有人來找的。'],
    ],
    stages: [
      { kill: [{ mobs: ['lunatic', 'fabre'], n: 8, item: 'luggage' }], desc: '到瘋兔或綠棉蟲出沒的地方，找出叼著行李的那幾隻，把行李拿回來。' },
      { talk: 'kafra', take: ['luggage'], desc: '把行李交給主城的卡普拉職員保管。', say: [
        ['kafra', '八件行李，都縫了名字呢。要放多久？'],
        ['', '你想了想，說不知道。'],
        ['kafra', '那就放到有人來拿為止。不過空櫃子太久沒人用會被收走，請您也放一樣自己的東西，陪陪它們。']] },
      { mark: 'deposit', lead: 'warehouse', desc: '放一樣自己的東西進倉庫。倉庫隨時都能開，所有角色共用。' },
      { talk: 'captain', desc: '回去告訴船長。', say: [
        ['sailor', '剛才有個小子來領了。就一隻襪子。'],
        ['sailor', '他抱著那隻襪子，哭了半個鐘頭。'],
        ['irene_shy', '那是他妹妹織的啦。……你們不准笑。'],
        ['sailor', '沒人笑。剩下七件，我們慢慢等。']] },
    ],
  },
  '討伐佈告欄': {
    meet: 'geland', teaser: '佈告欄的角落有一張發黃的紙，貼了半年沒有人接。',
    begin: [
      ['geland', '找人的時候，我看到佈告欄角落有一張紙。貼了半年，都黃了。'],
      ['geland', '上面寫「我的信被蟲子搬走了」。沒有賞金，所以沒有人接。'],
      ['geland', '照規定，這不歸我管。……我想管。'],
    ],
    stages: [
      { mark: 'hunt', lead: 'hunt', desc: '先學會看佈告欄：接一張討伐令，打完領獎。' },
      { kill: [{ mobs: ['thief_bug', 'thief_bug_female'], at: ['prt_sewb'], n: 5, item: 'letter' }], desc: '到普隆德拉地下水道，打倒正在搬信的盜蟲，把信拿回來。' },
      { talk: 'granny', take: ['letter'], desc: '把信還給普隆德拉廣場的老奶奶。', say: [
        ['granny', '哎呀，真的有人看到那張紙啊。'],
        ['granny', '是我兒子寄來的。他在船上做事，信裡說下個月就回家。……那是半年前的事了。'],
        ['geland', '請問，是哪一艘船？'],
        ['', '老奶奶說了船的名字。你聽過。你從那艘船上逃出來的。'],
        ['geland_smile', '他在廣場另一邊排隊喝湯。我剛剛才登記過他的名字。'],
        ['', '老奶奶連柺杖都忘了拿，就跑過去了。']] },
    ],
  },
  '精煉': {
    teaser: '老奶奶的斧頭鈍了，劈不動柴。', give: ['old_axe'],
    begin: [
      ['granny', '這把斧頭是我家老頭子的。三十年沒磨，鈍得跟湯匙一樣。'],
      ['granny', '今天早上有個騎士，硬是用他的劍幫我劈完一捆柴。我看他的劍都哭了。'],
    ],
    stages: [
      { kill: [{ mobs: ['tarou', 'martin', 'giearth'], at: ['prt_sewb', 'mjo_dun'], n: 5, item: 'ore' }], desc: '到普隆德拉地下水道，打倒抱著鐵礦的白鼠，收集修斧頭的材料。妙勒尼廢礦也有，但路上的魔物很強。' },
      { talk: 'refiner', take: ['old_axe', 'ore'], give: ['new_axe'], desc: '帶著斧頭和鐵礦，去找主城的精煉師。', say: [
        ['refiner', '三十年了，斧柄還是滑的。以前有人天天握著它。'],
        ['refiner', '精煉就是把礦敲進去。前面幾下很穩，愈後面愈容易碎。來，你自己敲。', '敲第一下'],
        ['', '火星四濺。斧刃亮了一點。', '敲第二下'],
        ['refiner', '手別抖。這一下要敲在缺口上。', '敲第三下'],
        ['', '一聲清脆的響。斧刃上映出你的臉。'],
        ['refiner', '夠了，停在這裡。懂得停手，才算學會精煉。']] },
      { talk: 'granny', take: ['new_axe'], desc: '把修好的斧頭還給老奶奶。', say: [
        ['granny', '老頭子出門前說，斧頭等他回來再磨。我就一直沒磨。'],
        ['', '她輕輕一劈，木柴裂成漂亮的兩半。'],
        ['granny', '……好啦。這下不用等他了。']] },
    ],
  },
  '卡片的力量': {
    meet: 'theo', teaser: '提歐有一盒舊卡片，剛好缺了一張。',
    begin: [
      ['theo', '這盒卡片是我姊的。缺一張，她找了很久都沒找到。'],
      ['theo', '魔菇的。她那個人，不管什麼最後都是蘑菇。'],
      ['theo', '……你要是剛好路過，就幫我看一下。剛好的話。'],
    ],
    stages: [
      { kill: [{ mobs: ['spore', 'poison_spore'], go: 'prt_sewb', n: 5, item: 'cap' }], desc: '有些魔菇的傘帽鼓鼓的，好像藏了東西。打倒牠們看看。普隆德拉地下水道就有。' },
      { foe: 'old_spore', item: 'old_card', desc: '傘帽裡只有卡片的碎邊。最大的那塊，在斐揚森林 08 的老魔菇手上。', say: [
        ['', '傘帽裡的碎紙片，在地上排成一條線，一路排到最大的那棵樹下。'],
        ['theo', '那朵老的，喜歡撿亮亮的東西。我姊的髮夾也在牠那裡。'],
        ['theo', '……我沒有跟來。我只是剛好在這棵樹上。', '走過去']] },
      { talk: 'theo', take: ['cap', 'old_card'], desc: '把卡片拿給提歐。', say: [
        ['', '提歐把卡片翻過來。背面有一行很小的字：「第一次自己找到的。」'],
        ['theo_sad', '……騙人。明明是我幫她找的，她弄丟了還不敢講。'],
        ['', '他把卡片放進盒子最後一格。大小剛剛好。'],
        ['theo', '你撿到的卡片，就插進有洞的裝備裡。她說帶在身上，就不會做惡夢。']] },
    ],
  },
  '並肩作戰': {
    meet: 'theo', with: 'theo', teaser: '提歐看你老是一個人打獵，好像有話想說。',
    begin: [
      ['theo', '你每次都一個人去？'],
      ['theo', '……我沒有擔心。只是一個人倒在外面，很難找。'],
      ['theo', '這次我跟你去。你已經有伴的話，我就在樹上看著。'],
    ],
    stages: [
      { team: 1, n: 40, lead: 'ally', desc: '和隊友一起打倒 40 隻魔物。提歐會陪你，自己的另一個角色或別的同伴也可以。' },
      { talk: 'theo', desc: '去找提歐。', say: [
        ['theo', '四十隻。我數過了。'],
        ['theo', '你有三次差點踩到我的陷阱。我下次會畫個圈。'],
        ['theo', '……你累的時候，旁邊那個人會走慢一點。你有發現嗎？'],
        ['', '你回頭看了看。一路走來的腳印，一直都是兩排。'],
        ['theo', '嗯。通常都是後來才發現的。']] },
    ],
  },
  '首領挑戰': {
    meet: 'geland', teaser: '三個村子聯名寫了一封信，最後交到葛蘭手上。',
    begin: [
      ['geland', '這是三個村子聯名寫的信。最下面有個簽名，是一個小小的手印。'],
      ['geland', '他們說，晚上不敢去河邊。我問了騎士團，騎士團說要排隊，前面還有兩百件。'],
      ['geland', '我不想讓手印長大了才輪到它。'],
    ],
    stages: [
      { kill: [{ mobs: ['wolf', 'savage', 'bigfoot'], n: 5, item: 'scratch' }], desc: '狼、野豬和大腳熊都從森林裡逃了出來。打倒牠們，看看是誰把牠們趕出來的。' },
      { foe: 'greyback', item: 'fang', desc: '抓痕比狼大得多，一路通往普隆德拉迷宮森林。去找出那隻狼王。', say: [
        ['', '迷宮森林裡沒有鳥叫。樹幹上的抓痕，比你的頭還高。'],
        ['geland', '五張拓印，都是同一隻留下的。村子裡的人叫牠灰背。'],
        ['geland', '牠不是來找食物的。牠在趕走所有靠近的東西。'],
        ['geland', '……要小心。這次不用排隊。', '拔出武器']] },
      { talk: 'geland', take: ['scratch', 'fang'], desc: '去向葛蘭回報。', say: [
        ['geland_smile', '三個村子都回信了。那個手印，今天去河邊玩了一整個下午。'],
        ['geland_smile', '還附了一張圖。畫的是我們兩個。……我的頭好像畫得比馬還大。'],
        ['', '他把那張圖摺得很整齊，收進盔甲最裡面。'],
        ['geland_smile', '表格上沒有「很高興」這個欄位。所以我寫在背面了。'],
        ['geland_smile', '其他首領的位置，我也標在你的地圖上了。想挑戰的時候，到地圖分頁找牠們。']] },
    ],
  },
  '道館': {
    meet: 'hilda', teaser: '希爾妲跟道館館主打了一個賭，賭金是她的眉毛。',
    begin: [
      ['hilda', '道館的館主說，我做的屏障撐不過一拳。'],
      ['hilda', '我說可以撐三拳！然後……我就把眉毛押上去了。'],
      ['hilda', '材料要夠硬才行。巨石怪的心，你覺得怎麼樣？我覺得很好，你去拿！'],
    ],
    stages: [
      { kill: [{ mobs: ['golem', 'mimic'], n: 6, item: 'core' }], desc: '找出胸口發燙的巨石怪，或是咬著硬石的邪惡箱，收集做屏障的材料。' },
      { talk: 'dojo', take: ['core'], desc: '帶著屏障，去找主城副本區的道館館主。', say: [
        ['dojo', '這就是那個小姑娘的屏障？哼，花花綠綠的。'],
        ['dojo', '東西好不好，打一場就知道。帶著它進來，打贏我的陪練再說。']] },
      { foe: 'sparring', mark: 'dojo', desc: '再找道館館主說話，進場打贏他的陪練。這一場不收入場費，可以帶隊友，輸了也能再來。', say: [
        ['dojo', '正式挑戰要收入場費。打賭不用。'],
        ['dojo', '裡面那隻皮里恩是我的陪練。拳頭很重，脾氣還可以。'],
        ['dojo', '你就站在屏障後面打。屏障破了你還站著，算她贏。', '進場']] },
      { talk: 'hilda', desc: '去告訴希爾妲結果。', say: [
        ['hilda', '撐了幾拳？……兩拳半！館主說半拳不算？我看他才不算！'],
        ['', '她的眉毛還在。她摸了三次確認。'],
        ['hilda_serious', '破掉的時候，我就站在門口看。以前的我，早就跑掉了。'],
        ['hilda_worry', '……啊，我是說，跑去拿備用的屏障！']] },
    ],
  },
  '附魔': {
    meet: 'hilda', teaser: '希爾妲想做一顆在海底也會發光的石頭。',
    begin: [
      ['hilda', '我想做一顆石頭，叫潮光石。帶著它，就算在海底也看得見路。'],
      ['hilda_worry', '沒有要拿來做什麼！純研究。……我自己做過十一次，都沒亮。'],
      ['hilda', '材料都在海盜地洞裡。你要是遇到水母，幫我跟牠們說聲對不起。'],
    ],
    stages: [
      { kill: [{ mobs: ['marina', 'plankton'], at: ['iz_dun'], n: 6, item: 'glow' }, { mobs: ['vadon', 'cornutus', 'kukre'], at: ['iz_dun'], n: 5, item: 'powder' }],
        desc: '到依斯魯得島的海盜地洞，從發光的水母身上收集微光，從殼上沾潮的魔物身上收集貝殼粉。' },
      { talk: 'hilda', take: ['glow', 'powder'], give: ['tide_stone'], desc: '把材料拿給希爾妲，一起做潮光石。', say: [
        ['hilda', '順序不能錯。先放粉，再放光。反過來的話……我的窗戶就是那樣沒的。', '放進貝殼粉'],
        ['', '粉末慢慢沉到碗底，像一小片沙灘。', '倒入微光'],
        ['', '石頭亮了。紅色的，一晃一晃。'],
        ['hilda_serious', '……不對。應該是藍色的。書上明明寫藍色的。'],
        ['', '她盯著那道紅光，看了很久很久。'],
        ['hilda_worry', '第十二次……還是失敗了。這顆給你。附在身上，總比躺在我的抽屜裡好。']] },
      { talk: 'enchanter', attach: true, take: ['tide_stone'], desc: '帶著潮光石，去找主城的附魔師，附在一件身上的裝備上。附上的裝備會免費打開第 1 個附魔孔；已經有孔的裝備沒有效果。', say: [
        ['enchanter', '沒看過這種石頭。做的人，手抖得很厲害吧。'],
        ['enchanter', '可是一次都沒有停下來。……這種石頭，附上去就不會掉了。要附在哪一件？', '選一件裝備']],
        end: [
        ['', '紅光沉進裝備裡，再也看不見了。只有在很暗的地方，會輕輕晃一下。'],
        ['enchanter', '它在幫你照路。好好帶著。']] },
    ],
  },
  // 公會戰（使用者 2026-12-27）：玩家到三轉才發現要攻城拿信物，所以二轉就帶他認識
  '沒有名字的旗子': {
    // 三轉要用的公會戰從這裡教起，所以沒見過葛蘭也看得到（使用者 2026-12-27）
    meet: 'geland', teaser: '葛蘭抱著一面舊旗子，不知道該還給誰。', strangerTeaser: '普隆德拉有位騎士抱著一面舊旗子，不知道該還給誰。',
    begin: [
      ['geland', '整理倉庫的時候，我找到一面公會旗。上面的名字，被人用線剪拆掉了。'],
      ['geland', '照規定，沒有主人的東西要燒掉。我把火點起來，又吹熄了。'],
      ['geland', '拆線的人很小心，一針都沒有扯破布。……我想，他不是討厭這面旗子。'],
      ['geland', '旗桿頂端少了一塊華麗金屬。附近的松鼠最近都亮亮的，可能有關係。'],
    ],
    stages: [
      { kill: [{ mobs: ['coco', 'horn'], go: 'prt_fild10', n: 6, item: 'emp_shard' }], desc: '松鼠和鍬形蟲把旗桿上的華麗金屬敲碎分走了。打倒帶著亮片的那幾隻，把碎片找回來。' },
      { when: () => !!guildData(), take: ['emp_shard'], lead: 'guild', name: '創建公會', desc: '碎片拼回一塊華麗金屬了。到「公會」分頁取個名字，用它創建公會，不用另外準備。已經有公會的話，直接算完成。' },
      { spar: true, door: 'gvg', mark: 'gvgSpar', name: '贏一場練習賽', desc: '帶著旗子去找主城的攻城戰管理員，跟他的新兵打一場練習賽。你帶幾個人，他就派幾個人；輸了可以再來。', say: [
        ['gvg', '這面旗子……你從哪裡找來的？'],
        ['', '他伸手去摸布上的針孔，一個一個，像在數數。'],
        ['geland', '請問，您認識它的主人嗎？'],
        ['gvg', '……先不說這個。看你的樣子，還沒攻過城吧。'],
        ['gvg', '三個人一隊，倒下就不能再站起來。所以別只顧著往前衝，回頭看看後面的人。'],
        ['gvg', '你帶幾個人，我就派幾個新兵。他們比你還緊張，你輕一點。', '進場']] },
      { mark: 'siege', when: () => gvgMyCastles().length > 0, lead: 'hub:gvg', name: '攻一次城', desc: '找攻城戰管理員挑一座城，正式攻一次。輸贏都算，打不贏也沒關係。同伴不能進城，可以帶自己的其他角色。' },
      { talk: 'gvg', desc: '再去找攻城戰管理員說說話。', say: [
        ['gvg', '回來啦。輸贏先放一邊，人有回來就好。'],
        ['gvg', '當年我守到最後一個晚上，城還是丟了。大家說想回家看看，我就把名字拆下來收著。'],
        ['gvg', '想說等人到齊了，再縫回去。'],
        ['geland', '請問，線還留著嗎？'],
        ['', '管理員從口袋裡掏出一小團線。本來是紅色的，已經褪成了粉紅。'],
        ['gvg', '……等了十二年。布倒是還很牢。拿去，縫你們的名字吧。'],
        ['', '葛蘭縫了一整個下午。字有點歪，針腳卻很密。'],
        ['geland_smile', '表格上的「所屬單位」，我一直不知道要填什麼。今天可以填了。'],
        ['gvg', '還有這個箱子，是我們最後一次守住城的時候拿到的。裡面的東西，朱諾那位女武神會想要。'],
        ['gvg', '每天晚上十點，城在誰手上，誰就能拿到這樣的寶箱。她要的東西很難湊，早一點開始比較好。']] },
    ],
  },
};
/* 世界首領的入門（使用者 2027-01-02）：第一次要先幫諾雅一個忙，做到第 3 段就能挑戰。
   不送裝備，只告訴玩家該找什麼；步驟在世界首領開放時才加進 MAIN_QUEST（sqAddWorldBoss） */
const WB_QUEST_TITLE = '沒有人換班';
SIDE_STORY[WB_QUEST_TITLE] = {
  teaser: '主城副本區有個人抱著一本舊名冊，一直在數同一行。',
  begin: [
    ['noah', '……二十九、三十。又少了五個。'],
    ['noah', '啊，對不起。這是我爺爺的名冊。以前王國的守衛，誰站哪裡、站到幾點，都是他排的。'],
    ['noah', '有五個人的名字被水泡糊了。聽說他們還在斐揚洞穴裡。……不是活著的那種「還在」。'],
    ['noah', '他們身上應該掛著名牌。我膽子很小，只走到過洞口。'],
  ],
  stages: [
    { kill: [{ mobs: ['skeleton', 'soldier_skeleton', 'archer_skeleton'], at: ['pay_dun'], n: 5, item: 'nametag' }], desc: '到斐揚洞穴，找出還在站崗的那幾具邪骸，把名牌帶回來。' },
    { talk: 'worldboss', take: ['nametag'], desc: '把名牌拿給主城副本區的諾雅。', say: [
      ['', '五塊名牌排在桌上。她用袖子一塊一塊擦乾淨，念出上面的名字。'],
      ['noah', '東門、東門、東門……。他們守的那道門，早就拆掉了。'],
      ['noah', '你看，名冊上每個人都有兩格。上班時間，換班時間。'],
      ['', '右邊那格是空的。她往後翻了一頁，又一頁。全是空的。'],
      ['noah', '爺爺最後那幾天一直在說：「我忘了叫他們回家。」我那時候還以為，他在說夢話。'],
      ['noah', '最後一頁還有五個。大家叫他們世界首領。可是名冊上寫的，一樣是守衛。'],
      ['noah', '他們有一招躲不掉。爺爺在旁邊畫了五件鎧甲，顏色都不一樣，寫著：「穿對了再去。」'],
      ['noah', '鎧甲我這裡沒有。……但是該找哪一種，我可以告訴你。']] },
    { mark: 'worldboss', lead: 'hub:worldboss', name: '挑戰世界首領', desc: '找諾雅，挑戰這一輪的世界首領一次，輸贏都算。先看備戰檢查，穿上對的屬性鎧甲再去，會好打很多。' },
    { talk: 'worldboss', desc: '回去和諾雅說說話。', say: [
      ['', '她找到那一行，筆尖停在「換班時間」上面，很久沒有落下。'],
      ['noah', '……還不能寫。他們過幾天，又會回去站好。去一次，不算換班。'],
      ['noah', '要一直有人去。去到他們相信，真的有人來了。'],
      ['', '她翻到空白的那一頁，寫了一個字，又抬起頭看你。'],
      ['noah', '接班的人也要登記。……你的名字，怎麼寫？'],
      ['', '爺爺用力的字後面，第一次有了別人的名字。']] },
  ],
};
/* 任務魔物的定義：複製原本的，換名字、不掉東西 */
function sqMobDef(id, src, o) {
  const m = MONSTERS[src];
  if (!m) return;
  MONSTERS[id] = Object.assign({}, m, { id, drops: [], isVirtual: true, quest: true }, o);
  if (typeof MOB_MOVE !== 'undefined') MOB_MOVE[id] = Object.assign({}, MOB_MOVE[src] || {}, { immobile: false }, o.isBoss ? { aggressive: true } : {});
}
Object.keys(SQ_MOBS).forEach(src => sqMobDef('quest_' + src, src, { name: SQ_MOBS[src], qsrc: src }));
Object.keys(SQ_FOES).forEach(f => {
  const d = SQ_FOES[f];
  sqMobDef('quest_' + f, d.like, { name: d.name, qfoe: f, level: d.lv, hp: d.hp, atk: d.atk, exp: d.exp, jobExp: d.jobExp, isBoss: true, isMvp: false });
  if (d.stat) Object.assign(MONSTERS['quest_' + f], d.stat);
  if (d.like !== 'vagabond_wolf') return;
  // 流浪之狼 Lv93 的命中、迴避、防禦換成 Lv58 該有的
  Object.assign(MONSTERS['quest_' + f], { hit: 285, flee: 185, def: 90, defSoft: 40, mdef: 15, mdefSoft: 38 });
});
function sqBag() { const q = mainQuestState(); return q.bag = q.bag || {}; }
function sqGive(id, n) { const b = sqBag(); b[id] = (b[id] || 0) + (n || 1); logMsg(`📜 獲得任務道具：${SQ_ITEMS[id].name}`); }
function sqRow(k) { return (mainQuestState().sq || {})[k] || null; }
function sqStage(k) { const r = sqRow(k), st = MAIN_QUEST[k]; return r && st.sq && !mainQuestState().side[k] ? st.sq.stages[r.s] || null : null; }
// 進入第 s 段：從現在開始算
function sqEnter(k, s) {
  const q = mainQuestState();
  q.sq = q.sq || {};
  q.sq[k] = { s };
}
// 目前這段的進度：[{ name, have, need }]，要去找人的那段是空的
function sqProgress(k) {
  const sg = sqStage(k), r = sqRow(k);
  if (!sg) return [];
  if (sg.kill) return sg.kill.map(p => ({ name: SQ_ITEMS[p.item].name, item: p.item, have: Math.min(p.n, sqBag()[p.item] || 0), need: p.n }));
  if (sg.foe) return [{ name: '打倒' + SQ_FOES[sg.foe].name, have: Math.min(1, r.n || 0), need: 1 }];
  if (sg.team) return [{ name: '一起打倒', have: Math.min(sg.n, r.n || 0), need: sg.n }];
  if (sg.when && sg.when()) return [{ name: sg.name, have: 1, need: 1 }];
  if (sg.when && !sg.mark) return [{ name: sg.name, have: 0, need: 1 }];
  if (sg.mark) return [{ name: sg.item ? ITEMS[sg.item].name : sg.name || '', have: Math.min(sg.n || 1, r.n || 0), need: sg.n || 1 }];
  return [];
}
function sqTalkReady(k) { const sg = sqStage(k); return !!(sg && sg.talk); }
function sqStart(k) {
  if (!sideQuestSteps().includes(k) || sqRow(k)) return false;
  sqEnter(k, 0);
  (MAIN_QUEST[k].sq.give || []).forEach(id => sqGive(id));
  saveGame();
  return true;
}
// 走到下一段；最後一段走完就領獎。回傳是不是整個完成了
function sqNext(k) {
  const r = sqRow(k), n = MAIN_QUEST[k].sq.stages.length, sg = MAIN_QUEST[k].sq.stages[r.s];
  (sg.take || []).forEach(id => { delete sqBag()[id]; });
  (sg.give || []).forEach(id => sqGive(id));
  sqEnter(k, r.s + 1);
  if (r.s + 1 < n) { saveGame(); return false; }
  claimSideQuest(k);
  saveGame();
  return true;
}
/* 任務魔物上場：一次一隻，自動戰鬥會先打牠 */
let _sqNextAt = 0, _sqMapAt = '', _sqGo = -1;   // _sqGo：按了「帶我去」的那個支線，到場自動開始
function sqSpawn(id, d) {
  const def = MONSTERS[id], spot = rollMonsterSpot();
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const m = { defId: id, hp: def.hp, maxHp: def.hp, id: state.monsterIdCounter, spawnedAt: gameNow(), bx: spot.bx, by: spot.by, sx: spot.sx, sy: spot.sy, d: Math.min(spot.d, d || 8), a: spot.a, eventPri: true };
  state.monsters.push(m);
  if (!state.monster) state.monster = m;
  return m;
}
function sqCanSpawn() { return state.hp > 0 && !state.travel && !state.bossChallenge && !state.bossHunt && !state.tut && !state.dojo && !isInTown(); }
function sqMobOut() { return (state.monsters || []).some(m => m.hp > 0 && (MONSTERS[m.defId] || {}).quest); }
// 這張地圖現在會出的任務魔物
function sqMobsHere() {
  const map = currentMap(), here = new Set(((map && !map.arena && map.monsters) || []).map(m => m.id)), out = [];
  sideQuestSteps().forEach(k => {
    const sg = sqStage(k);
    if (sg && sg.kill) sg.kill.forEach(p => { if ((sqBag()[p.item] || 0) < p.n && (!p.at || p.at.some(a => state.mapId.startsWith(a)))) p.mobs.forEach(id => { if (here.has(id)) out.push(id); }); });
  });
  return out;
}
function sqSpawnTick() {
  const now = gameNow();
  if (_sqMapAt !== state.mapId) { _sqMapAt = state.mapId; _sqNextAt = now + 2000; }
  if (!(state.hp > 0)) sqFoeLeave();
  if (sqInDojo() && state.hp > 0 && !sqFoeMon()) {   // 陪練打完（或跑掉）：過一下送回城
    if (!_sqOutAt) _sqOutAt = now + 2500;
    else if (now >= _sqOutAt) sqDojoLeave();
    return;
  }
  _sqOutAt = 0;
  if (_sqGo >= 0 && sqFoeHere(_sqGo) && !sqFoeMon() && typeof sqFoeMeet === 'function') { const k = _sqGo; _sqGo = -1; sqFoeMeet(k); }
  if (!sqCanSpawn()) return;
  if (sqMobOut()) { _sqNextAt = Math.max(_sqNextAt, now + SQ_SPAWN_GAP); return; }
  if (now < _sqNextAt && _sqNextAt - now <= SQ_SPAWN_GAP) return;
  const ids = sqMobsHere();
  if (ids.length) sqSpawn('quest_' + ids[Math.floor(rng() * ids.length)]);
}
/* 道館支線的陪練：借道館的場地，不收費、不算正式的關 */
let _sqOutAt = 0;
function sqInDojo() { return state.mapId === DOJO_MAP && !state.dojo; }
// 現在能跟館主進場的支線（第幾步），沒有就 -1
function sqDoorAt(who) { const k = sideQuestSteps().find(x => { const sg = sqStage(x); return sg && (sg.foe ? SQ_FOES[sg.foe].door : sg.door) === who; }); return k == null ? -1 : k; }
function sqDojoEnter(k) {
  if (state.dojo || state.gmt || state.gvg || state.vDuel || state.bossChallenge || state.bossHunt || state.travel || !(state.hp > 0)) return false;
  if (!changeMap(DOJO_MAP, { party: true })) return false;
  if (typeof playMapMusic === 'function') playMapMusic();
  return sqFoeSpawn(k);
}
function sqDojoLeave() {
  if (!sqInDojo()) return;
  _sqOutAt = 0;
  sqFoeLeave();
  changeMap(DOJO_TOWN, { party: true });
  if (typeof playMapMusic === 'function') playMapMusic();
}
/* 任務首領：說完話才出現 */
function sqFoeHere(k) { const sg = sqStage(k); return !!(sg && sg.foe && state.mapId === SQ_FOES[sg.foe].map && sqCanSpawn()); }
function sqFoeMon() { return (state.monsters || []).find(m => m.hp > 0 && (MONSTERS[m.defId] || {}).qfoe) || null; }
function sqFoeSpawn(k) {
  if (!sqFoeHere(k) || sqFoeMon()) return false;
  const f = sqStage(k).foe, d = SQ_FOES[f], boss = sqSpawn('quest_' + f, 6);
  d.guards.forEach(g => { Object.assign(sqSpawn('quest_' + g, 7), { slaveOf: boss.id, noLoot: true, eventPri: false }); });
  logMsg('⚔️ ' + d.come);
  return true;
}
function sqFoeLeave() {
  const x = sqFoeMon();
  if (!x) return;
  state.monsters = state.monsters.filter(m => m.id !== x.id && m.slaveOf !== x.id);
  state.monster = state.monsters[0] || null;
  logMsg('💢 ' + SQ_FOES[MONSTERS[x.defId].qfoe].gone);
}
/* killMonster 呼叫：經驗照給，任務道具必掉 */
function sqMobKill(def, mon) {
  distributeKillExp(def, mon);
  withOwner(() => {
    sideQuestSteps().forEach(k => {
      const sg = sqStage(k);
      if (!sg) return;
      if (def.qfoe && sg.foe === def.qfoe) { sqRow(k).n = 1; if (sg.item) sqGive(sg.item); return; }
      (sg.kill || []).forEach(p => {
        const n = sqBag()[p.item] || 0;
        if (!p.mobs.includes(def.qsrc) || n >= p.n) return;
        sqGive(p.item);
        if (typeof showToast === 'function') showToast(`📜 ${SQ_ITEMS[p.item].name} ${n + 1}／${p.n}`);
      });
    });
    _sqNextAt = gameNow() + SQ_SPAWN_GAP;
  });
}
// 做到的段落自己往下走
function sideQuestTick() {
  const q = mainQuestState();
  if (!q.sq) return;
  sqSpawnTick();
  Object.keys(q.sq).forEach(k => {
    const p = q.side[k] ? [] : sqProgress(k);
    if (!p.length || p.some(x => x.have < x.need)) return;
    sqNext(k);
    const t = `支線「${MAIN_QUEST[k].title}」：${sqStage(k).desc}`;
    logMsg('🧭 ' + t);
    if (typeof showToast === 'function') showToast(t);
  });
}
// questMark 記旗標時，正在等這件事的支線也記一次
function sqMark(flag, args) {
  const q = state.mainQuest;
  Object.keys((q && q.sq) || {}).forEach(k => {
    const sg = sqStage(k);
    if (!sg || sg.mark !== flag || (sg.item && (!args || args[0] !== sg.item))) return;
    q.sq[k].n = (q.sq[k].n || 0) + (sg.item ? Math.max(1, Number(args[1]) || 1) : 1);
  });
}
(function () {
  const g = typeof globalThis !== 'undefined' ? globalThis : window, orig = g.codexRecordKill;
  g.codexRecordKill = function (id, num = 1) {
    const o = allyOwnerState() || state, q = o && o.mainQuest;
    if (q && q.sq && (o.allies || []).some(a => a && !a._downed && allyOnThisMap(a))) {
      Object.keys(q.sq).forEach(k => { const sg = !(q.side || {})[k] && MAIN_QUEST[k].sq.stages[q.sq[k].s]; if (sg && sg.team) q.sq[k].n = (q.sq[k].n || 0) + num; });
    }
    return orig.apply(this, arguments);
  };
})();
// 找這個人說話時，輪到哪個支線（第幾步），沒有就 -1
// 委託人還沒見過：要先去他那裡認識他
function sqStranger(k) { const d = MAIN_QUEST[k].sq; return !!d && !!d.meet && !sqRow(k) && mateActsSeen(d.meet) < 1; }
function sqTalkAt(who) { const k = sideQuestSteps().find(x => (sqStage(x) || {}).talk === who); return k == null ? -1 : k; }
function sqTownNpcs(town) {
  if (town !== SQ_TOWN || state.tut) return [];
  return Object.keys(SQ_PEOPLE).filter(id => sqTalkAt(id) >= 0).map(id => ({ id, name: SQ_PEOPLE[id].name, bubble: '…！', role: 'quest', district: 'gate', x: SQ_PEOPLE[id].x, y: SQ_PEOPLE[id].y, spr: SQ_PEOPLE[id].spr }));
}
// 可以附潮光石的裝備欄
// 還沒開過附魔孔的排前面
function sqAttachSlots() { return EQUIP_SLOTS_ALL.filter(s => getEquipBaseItemId(s)).sort((a, b) => !!enchantInfo(a).opened - !!enchantInfo(b).opened); }
// 附上去：還沒開附魔孔的，順便留下第一個孔
function sqAttach(slot) {
  if (!getEquipBaseItemId(slot)) return false;
  if (!enchantInfo(slot).opened) {
    const inst = state.instances[getOrCreateEquipInstance(slot)];
    inst.enchSlots = 1;
    if (!inst.enchants) inst.enchants = [];
    logMsg(`💠 潮光石附在${ITEMS[inst.item].name}上，留下了第 1 個附魔孔。`);
  } else logMsg(`💠 潮光石附在${ITEMS[getEquipBaseItemId(slot)].name}上了。`);
  return true;
}
function sqWire(s, k) {
  const d = SIDE_STORY[s.title];
  if (!d) return;
  s.sq = d;
  s.desc = d.teaser;
  s.check = () => [mainQuestState().side[k] ? d.stages.length : (sqRow(k) || { s: 0 }).s, d.stages.length];
}
MAIN_QUEST.forEach(sqWire);
// 開放世界首領時接在最後面（步驟順序不能動）
function sqAddWorldBoss() {
  if (wbQuestStep() >= 0) return;
  sqWire(MAIN_QUEST[MAIN_QUEST.push({ ch: 3, title: WB_QUEST_TITLE, side: true, need: '選擇你的道路', lv: WB_MIN_LV, reward: { zeny: 50000 } }) - 1], MAIN_QUEST.length - 1);
}
function wbQuestStep() { return MAIN_QUEST.findIndex(s => s.title === WB_QUEST_TITLE); }
// 能不能挑戰：這個角色做完支線，或已經走到「挑戰一次」那一段
function wbQuestOk() { const k = wbQuestStep(), r = k >= 0 && sqRow(k); return !!(k >= 0 && (mainQuestState().side[k] || (r && r.s >= 2))); }
if (WORLD_BOSS_OPEN || worldBossOpen()) sqAddWorldBoss();   // 還沒到時間也先接上，只是不列出來（sideQuestSteps）
// 劇情回顧：做完的支線（第幾步）
function sqStorySteps() { const q = mainQuestState(); return MAIN_QUEST.map((s, k) => k).filter(k => MAIN_QUEST[k].sq && q.side[k]); }
function sqStoryLines(k) { const d = MAIN_QUEST[k].sq; return d.begin.concat(...d.stages.map(s => (s.say || []).concat(s.end || []))).map(l => [l[0], l[1]]); }
