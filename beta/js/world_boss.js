/* 世界首領 60 秒戰鬥（規劃 docs/WORLD_BOSS_PLAN.md 第 1 階段）。
   WORLD_BOSS_OPEN（在遊戲網站上）＝true 時血條、次數、排行、稱號都由伺服器決定（world-chat src/world-boss.ts）；false 時只有本機網址出現試玩版。
   場地、倒地續戰、統計表都沿用道館（js/dojo.js）：state.dojo = { wb: 首領, … }，tickDojo／dojoFinish 看到 wb 就轉到這裡。
   這個檔案在 dojo.js、towns.js 之後載入。 */
const WORLD_BOSS_OPEN = typeof location !== 'undefined' && /\.github\.io$/.test(location.hostname || '');
const WB_OPEN_AT = 0;   // 台灣 1/4 00:00 開放（使用者 2027-01-02），跟伺服器 WORLD_BOSS 一樣
function worldBossOpen() { return (WORLD_BOSS_OPEN && gameNow() >= WB_OPEN_AT) || (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname || '')); }
const WB_LIMIT_MS = 60000, WB_MIN_LV = 60, WB_MOB_HP = 1e12;   // 場上的王打不死，只累計傷害
const WB_TOTAL_HP = 8e8, WB_HIT_CAP = 0.05;
/* 世界觀：五隻都是以前的守衛，崗位在、換班的人沒來。受了重傷，崗位會把牠們叫回去（瞬間移動），三天後又出現。
   名冊在首領觀測員諾雅手上，是她爺爺寫的，「換班時間」那格全是空的；打倒＝替牠們填上那一格。
   台詞：narr＝不會說話，用旁白。start 開場、half 過半、nova 大招、flee 逃走、fall 打倒、wipe 全隊倒下、time 時間到；note 是諾雅賽後說的。
   phys／magic＝受到的傷害倍率（換算成硬防、硬魔防）；hit＝普攻每下最大 HP 的比例（減防前）；flee＝閃避倍率；acc＝命中加減。
   element 也是所有招式的屬性；nova 是躲不掉的全場大招名稱。armor／shield＝建議的卡。img 先借現有首領的圖；art＝有自己的圖（scripts/gen_world_boss_sprite.py，動作見 WB_ANIM），floor 是 images/maps/floor/wb_<id>.jpg */
const WORLD_BOSSES_60 = [
  { id: 'ash', name: '灰燼巨像', type: '均衡', rota: true, img: 'ifrit', art: true, element: 'fire', race: 'formless', size: 'large', phys: 1, magic: 1, hit: .05, flee: 1, acc: 0,
    place: '熄火的熔爐城', armor: ['pasana_card'], potion: 'resist_fire',
    story: '這座城以前替整個王國鑄鐘。最後一批工匠離開前，叫牠看著爐火，等大家回來。爐子早就冷了，牠就把自己燒了進去。',
    say: '名冊上寫：「守爐，一名。」換班時間那一格，是空的。',
    tip: '水屬性武器最有利。砸地的範圍很大，看到紅圈就跑。', nova: '爐心噴發',
    lines: { start: '……腳步聲。是你們……回來了嗎？', half: '不是。你們的手上……沒有煤灰。', nova: ['爐火……不能熄！', '添柴……再添柴……', '冷……好冷……'],
      flee: '爐門……還開著……', fall: '……天亮了？……那麼，可以熄火了。', wipe: '燒成灰……就不冷了。', time: '……該添柴了。' },
    note: { flee: '又被叫回去了。那座城裡明明一個人都沒有，牠還是每次都回去。', fall: '……我把換班時間填上了。爺爺寫字太用力，紙都凹下去了。', wipe: '先包紮。火傷不能拖。……我也拖過，所以知道。', time: '牠走得很急。爐火對牠來說，比你們重要多了。' },
    moves: [{ use: 'quake', name: '灰燼砸地' }, { use: 'sweep', name: '熔岩橫掃' }, { use: 'quake', name: '灰燼砸地' }, { use: 'jump', name: '巨石壓頂' }] },
  { id: 'shell', name: '鐵殼古獸', type: '鐵壁', rota: true, img: 'turtle_general', art: true, element: 'earth', race: 'brute', size: 'large', phys: .35, magic: 1.3, hit: .04, flee: .75, acc: -20, narr: true,
    place: '牠背上的村子', armor: ['sand_man_card'], potion: 'resist_earth', shield: ['draco_card'],
    story: '牠睡著的時候，有人在牠背上蓋了一座小村子。牠怕吵醒孩子，一百年沒翻過身。等牠終於醒來，屋子裡已經沒有人了。',
    say: '牠不是要撞你們。牠在找人，只是腳步太重。',
    tip: '外殼很硬，魔法最有利；火屬性打起來最痛。會直直衝過來。', nova: '大地震鳴',
    lines: { start: '低低的一聲鳴叫。牠側過頭，像在等誰回話。', half: '牠背上的小屋，門被風吹開，又關上。', nova: ['牠重重踏了一步，整片地都在發抖。', '屋瓦一片片往下掉。牠叫得更急了。'],
      flee: '牠忽然抬起頭，好像聽見有人在喊牠。', fall: '牠慢慢趴下，像從前那樣，一動也不動。小屋的門，沒有再響。', wipe: '牠低頭聞了聞你們，很輕地退開了。', time: '牠轉過身，繼續往前找。' },
    note: { flee: '……沒有人在喊牠。我聽了很久，真的沒有。', fall: '村子的人是連夜搬走的。他們留了紙條，可是牠不識字。', wipe: '牠沒有踩你們。你看，腳印都繞開了。', time: '牠找了一百年，也不差這三天。……差的是我們。' },
    moves: [{ use: 'charge', name: '鐵殼衝鋒' }, { use: 'charge', name: '鐵殼衝鋒', wind: 900 }, { use: 'burst', name: '震殼' }] },
  { id: 'golem', name: '噬咒魔像', type: '魔障', rota: true, img: 'fallingbishop', art: true, element: 'water', race: 'formless', size: 'medium', phys: 1.3, magic: .35, hit: .05, flee: 1, acc: 0,
    place: '淹水的書庫', armor: ['sword_fish_card', 'pot_dofle_card'], potion: 'resist_water', shield: ['aqua_elemental_card'],
    story: '牠的工作是吃掉危險的咒語，免得有人唸出聲。淹水那晚館員都逃了，牠留下來，把整座書庫的咒語一頁一頁吃進肚子裡。',
    say: '別對牠放魔法。對牠來說那是晚餐。……也是工作。',
    tip: '會吃掉魔法，物理最有利，風屬性武器更好。魔法陣出現時貼到牠身邊才安全。', nova: '書庫潰堤',
    lines: { start: '請保持安靜。……請出示借書證。', half: '逾期。逾期。逾期一百一十二年。', nova: ['水位上升。請勿奔跑。', '第三排書架進水。請協助搬書。', '請先救書。……請先救書。'],
      flee: '閉館時間到了。本館明天……照常開放。', fall: '全部……歸還了。謝謝您的配合。', wipe: '請勿在館內睡覺。', time: '閉館時間到了。請帶走隨身物品。' },
    note: { flee: '「明天照常開放。」……牠每次都這樣說。', fall: '那些書全泡爛了。可是牠肚子裡的每一頁，都還讀得出來。', wipe: '我也在圖書館睡著過。醒來的時候，身上多了一條毯子。……不知道是誰蓋的。', time: '牠很守時。你們下次也早點來。' },
    moves: [{ use: 'ring', name: '噬咒魔法陣', kind: 'magic' }, { use: 'spot', name: '咒印' }, { use: 'bombard', name: '咒彈' }] },
  { id: 'dragon', name: '裂天狂龍', type: '狂暴', img: 's_nydhog', element: 'wind', race: 'dragon', size: 'large', phys: 1.3, magic: 1.3, hit: .09, flee: 1, acc: 0, narr: true,
    place: '斷崖上的巢', armor: ['dokebi_card'], potion: 'resist_wind', shield: ['les_card'],
    story: '牠守著一顆蛋，不准任何人靠近，連風都不行。那顆蛋是石頭做的。很久以前，就被人換掉了。',
    say: '真的那顆早就孵出來，飛走了。名冊上有寫。只是一直沒有人敢告訴牠。',
    tip: '很痛，但防禦也低；地屬性武器最有利。吐息連續三發，越後面越快，別急著站回去。', nova: '天崩雷落',
    lines: { start: '牠張開翅膀，把身後的東西遮得嚴嚴實實。', half: '牠回頭看了一眼。蛋還在。', nova: ['風全部往牠身上捲過去。', '雷打在崖邊。牠沒有躲，只把翅膀收得更緊。'],
      flee: '巢裡有顆石子滾了一下。牠立刻轉身。', fall: '很高的地方，傳來另一聲龍鳴。牠抬起頭，聽了很久。', wipe: '牠確定你們不會再動，才回到巢邊趴下。', time: '牠不追了。蛋不能離開牠太久。' },
    note: { flee: '你們看見那顆蛋了嗎？……表面磨得好亮。牠大概每天都在擦。', fall: '那聲龍鳴……你們也聽見了，對吧？我要寫進去。這個一定要寫進去。', wipe: '還站得起來嗎？……別怪牠。換成是我，也不會讓你們過去。', time: '牠從來不追人。名冊上寫的「兇暴」，我想改掉。' },
    moves: [{ use: 'sweep', name: '裂天吐息', wind: 1300, dmg: .28, gap: 250 }, { use: 'sweep', name: '裂天吐息・二', wind: 950, dmg: .28, gap: 200 },
      { use: 'sweep', name: '裂天吐息・三', wind: 700, dmg: .32 }, { use: 'jump', name: '俯衝' }] },
  { id: 'shade', name: '霧影雙刃', type: '幻影', img: 'b_eremes', element: 'shadow', race: 'humanoid', size: 'medium', phys: 1.2, magic: 1.1, hit: .06, flee: 1.35, acc: 60, it: '他',
    place: '沒有主人的王宮', armor: ['bathory_card', 'evil_druid_card'], shield: ['dark_shadow_card'],
    story: '國王有個長得一模一樣的替身。刺客來的那晚，替身在寢宮門口擋了一整夜。天亮以後，沒有人告訴他，門裡的人已經不在了。',
    say: '小聲一點。……不是怕他聽見。是他會以為，你們要吵醒國王。',
    tip: '很難打中，用必中技能、暴擊或魔法；聖屬性最有利。會突然出現在人身後。', nova: '長夜降臨',
    lines: { start: '陛下睡了。請回。', half: '腳步放輕。……陛下睡得很淺。', nova: ['熄燈。', '一個都……不准過去。', '天……還沒亮。'],
      flee: '……陛下在叫我。失陪。', fall: '……真安靜。原來，早就天亮了。', wipe: '刺客，清除。……陛下，請繼續休息。', time: '換崗時間。……為什麼，沒有人來。' },
    note: { flee: '那扇門後面，只有一張空床。棉被摺得很整齊。', fall: '名冊上沒有他的名字，只寫「替身」。……我替他空了一行。', wipe: '他下手很快，但是沒有一刀對著要害。……他自己可能都不知道。', time: '「為什麼沒有人來。」……對不起。是我們家的人，忘了排班。' },
    moves: [{ use: 'pounce', name: '背後突刺', wind: 800, r: 1.8, dmg: .30 }, { use: 'beam', name: '影刃', wind: 1100, dmg: .32 }, { use: 'pounce', name: '背後突刺', wind: 800, r: 1.8, dmg: .30 }, { use: 'burst', name: '雙刃迴旋', wind: 1200 }] },
];
/* 躲不掉的屬性大招：第 6 秒起每 9 秒一次，一次比一次重（最大 HP 的比例）。不吃防禦和 VIT，只看屬性準備（鎧甲屬性、屬性減傷、護盾） */
/* 首領自己的圖：一列 8 格＝站立、舉起、打下、大招、受擊、倒下、站立、吸氣。點陣圖，px＝一格放大幾倍。pose＝晃動、前衝等用程式做（js/ui.js wbPoseMove） */
const WB_ANIM = Object.fromEntries([['ash', [128, 136], [64, 130], [107, 123], 1.75], ['shell', [192, 172], [96, 169], [164, 166], 1.3], ['golem', [130, 172], [65, 171], [128, 170], 1.3]].map(([id, cell, anchor, fit, px]) => {
  const a = (start, frames, delay) => ({ start, frames, delay });
  return ['wb_' + id, { cell, anchor, fit, px, cols: 8, pose: true, actions: { idle: a(6, 2, 520), walk: a(0, 1, 1000), wind: a(1, 1, 1000), attack: a(1, 2, 190), strike: a(2, 1, 380), cast: a(3, 1, 1000), burst: a(3, 1, 500), hit: a(4, 1, 240), die: a(4, 2, 700) } }];
}));
function wbImgSrc(b) { return b.art ? resolveImgPath(`monsters/wb_${b.id}.png`) : monsterImgSrc(b.img); }
const WB_NOVA = { first: 6000, every: 9000, wind: 2500, dmg: .34, grow: .06, minEle: .25, floor: .12 };
const WB_OUT_MS = 2800;   // 逃走、打倒的演出
function wbDef(id) { return WORLD_BOSSES_60.find(b => b.id === id) || null; }
/* 同等級的標準首領：照現有 MVP 各等級的中間值，中間等級內插 [等級, 硬防, 軟防, 硬魔防, 軟魔防, 命中, 閃避] */
const WB_CURVE = [[40, 120, 60, 40, 80, 300, 190], [60, 180, 85, 75, 140, 370, 240], [80, 210, 88, 95, 150, 430, 290], [100, 310, 95, 110, 180, 490, 345], [140, 400, 120, 190, 240, 600, 420], [175, 430, 150, 200, 330, 690, 500]];
function wbStdStats(lv) {
  const i = Math.max(1, WB_CURVE.findIndex(r => r[0] >= lv)), b = WB_CURVE[lv > 175 ? WB_CURVE.length - 1 : i], a = WB_CURVE[WB_CURVE.indexOf(b) - 1];
  const k = Math.max(0, Math.min(1, (lv - a[0]) / (b[0] - a[0]))), v = n => Math.round(a[n] + (b[n] - a[n]) * k);
  return { def: v(1), defSoft: v(2), mdef: v(3), mdefSoft: v(4), hit: v(5), flee: v(6) };
}
// 想要的受傷倍率換回硬防：(B＋d)／(B＋10d) 是官方減傷公式，物理 B＝4000、魔法 B＝1000
function wbDefFor(def, mult, B) {
  const r = Math.min(.98, (B + def) / (B + 10 * def) * mult);
  return Math.max(0, Math.round(B * (1 - r) / (10 * r - 1)));
}
/* 照隊伍最高等級做一隻，登記進 MONSTERS（離場不刪，下次覆蓋） */
function wbBuild(b, lv) {
  const id = 'wb_' + b.id, s = wbStdStats(lv), src = MONSTERS[b.img];
  const res = (Object.values(MOB_MOVE).find(x => x.element === b.element && x.eleLv === 1 && x.eleRes) || {}).eleRes || {};
  MONSTERS[id] = { id, imgId: b.art ? id : src.imgId, name: b.name, icon: '🌍', level: lv, hp: WB_MOB_HP, atk: 1, def: wbDefFor(s.def, b.phys, 4000), defSoft: s.defSoft, mdef: wbDefFor(s.mdef, b.magic, 1000), mdefSoft: s.mdefSoft,
    element: b.element, elementResistance: Object.assign({}, res), race: b.race, size: b.size, isBoss: true, isMvp: true, isVirtual: true, worldBoss: true, hitPct: b.hit,
    exp: 0, jobExp: 0, drops: [], hit: s.hit + b.acc, flee: Math.round(s.flee * b.flee), atkInterval: 1.2, mobStr: 1, mobInt: 1, mobAgi: 100, mobVit: 100, mobLuk: 100 };
  MOB_MOVE[id] = { range: 2, walkMs: 130, attackDelay: 1200, attackMotion: 500, damageMotion: 300, aggressive: true, immobile: false, eleLv: 1, int: 1, matk: 1, element: b.element, race: b.race, size: b.size, eleRes: Object.assign({}, res) };
  BOSS_PATTERNS[id] = b.moves.map(m => Object.assign({ elem: b.element }, m));
  return id;
}
/* 普攻（monsterMeleeHit）：最大 HP 的比例，再過防禦、VIT、屬性與卡片減傷，跟紅圈同一套減免 */
function wbMelee(def) {
  const hd = state.defHard || 0;
  return state.maxHp * def.hitPct * (.9 + rng() * .2) * (4000 + hd) / (4000 + 10 * hd) * (1 - Math.min(.3, ((state.stats || {}).vit || 0) * .003))
    * getElementMultiplier(def.element, state.playerElement || 'none') * incomingCardMult(def, def.element);
}

/* 屬性大招的承受倍率（bossMitigate 的 pure 也走這支）。同屬性鎧甲最低算 25%，不會完全免疫 */
function wbEleMult(def, el) { return Math.max(WB_NOVA.floor, Math.max(WB_NOVA.minEle, getElementMultiplier(el, state.playerElement || 'none')) * incomingCardMult(def, el)); }
// 備戰檢查：這一隊每個人的承受倍率
function wbReadiness(b) {
  const def = { element: b.element, race: b.race, size: b.size, isBoss: true };
  return wbParty().map(m => ({ name: m === state ? state.name || '你' : m._allyName || m.name, mult: withHolder(m, () => wbEleMult(def, b.element)) }));
}
function wbSay(key) {
  const b = state.dojo && wbDef(state.dojo.wb), L = b && b.lines[key];
  const n = (state.dojo.novas || 1) - 1;   // 大招台詞照順序講一輪，之後隨機
  if (L && typeof showWbLine === 'function') showWbLine(b, Array.isArray(L) ? L[n < L.length ? n : Math.floor(Math.random() * L.length)] : L);
}
function wbFloorSrc() { return state && state.dojo && state.dojo.wb && state.mapId === DOJO_MAP ? resolveImgPath(`maps/floor/wb_${state.dojo.wb}.jpg`) : null; }

/* 固定輪替：每 3 天換一隻，台灣時間 04:00，沒打完也換。從 WB_START 那天的 04:00 起，照 WORLD_BOSSES_60 的順序從灰燼巨像開始。
   只輪 rota 的三隻：均衡、物防高、魔防高（使用者 2027-01-02）。
   順序和日期要跟伺服器 src/world-boss-core.ts 的 BOSSES、START 一樣，兩邊一起改；WB_START 之前也算第一輪 */
const WB_ROTA = WORLD_BOSSES_60.filter(b => b.rota);
const WB_ROUND_MS = 3 * 864e5, WB_START = Date.UTC(2027, 0, 4) - 4 * 36e5, WB_ROUND_0 = 10000;
function wbRound(now = gameNow()) {
  const i = Math.max(0, Math.floor((now - WB_START) / WB_ROUND_MS)), L = WB_ROTA, at = k => L[(k % L.length + L.length) % L.length];
  return { n: WB_ROUND_0 + i, boss: at(i), next: at(i + 1), endAt: WB_START + (i + 1) * WB_ROUND_MS };
}
function wbBlockReason(id) {
  if (!worldBossOpen()) return '世界首領還沒開放。';
  if (WORLD_BOSS_OPEN && id && id !== wbRound().boss.id) return '這一輪不是這隻首領。';   // 本機試玩不限本輪
  if ((state.baseLevel || 1) < WB_MIN_LV) return `基本等級要 ${WB_MIN_LV} 以上。`;
  if (!wbQuestOk()) return `先完成支線「${WB_QUEST_TITLE}」。`;
  if (WORLD_BOSS_OPEN) {
    if (!cloudConf()) return '要登入雲端存檔才能挑戰。';
    if (!_wb) return _wbMsg || '正在問伺服器……';
    if (_wb.used >= _wb.daily) return `今天的 ${_wb.daily} 次打完了，早上 4 點重算。`;
  }
  if (state.dojo || state.gmt || state.gvg || state.vDuel) return '正在進行其他挑戰。';
  if (state.bossChallenge || state.bossHunt) return '正在挑戰或討伐首領。';
  if (state.travel) return '趕路中，先停下來。';
  if (typeof towerInside === 'function' && towerInside()) return '先離開無盡之塔。';
  if (!(state.hp > 0)) return '倒下時不能挑戰。';
  return null;
}
function wbParty() { return [state].concat((state.allies || []).filter(a => a && allyOnThisMap(a))); }
function wbFill() {
  wbParty().forEach(m => { m.hp = m.maxHp; m.sp = m.maxSp; m._downed = false; });
}
function wbEnter(id) {
  const b = wbDef(id), why = b ? wbBlockReason(b.id) : '沒有這隻首領。';
  if (why) { logMsg('⚠️ ' + why); return false; }
  const back = state.mapId;
  if (!changeMap(DOJO_MAP, { party: true })) return false;
  if (typeof playMapMusic === 'function') playMapMusic();
  const party = wbParty(), now = gameNow();
  // 進場技能全部冷卻好；離場還原成進場前的，不能拿來洗冷卻
  const cds = party.map(m => [m, m.cooldowns || {}]);
  party.forEach(m => { m.cooldowns = {}; dodgeReset(m); });
  wbFill();
  const defId = wbBuild(b, Math.max(...party.map(m => m.baseLevel || 1)));
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const mon = { defId, hp: WB_MOB_HP, maxHp: WB_MOB_HP, id: state.monsterIdCounter, spawnedAt: now, d: 6, a: 0, eventPri: true };
  state.monsters = [mon]; state.monster = mon; state.bossCasts = [];
  state.dojo = { wb: b.id, tier: 'easy', floor: 1, cleared: 0, claimed: 0, phase: 'fight', startAt: now, endAt: now + WB_LIMIT_MS, back, monId: mon.id, novaAt: now + WB_NOVA.first, novas: 0, room: wbRoom(b.id) };
  _wbCds = cds;
  dojoStatStart(); dojoStatFoe(mon, 1);
  if (typeof renderMapBackground === 'function') renderMapBackground();
  logMsg(`🌍 ${b.place}，${b.name}出現了！60 秒內打得越多越好。`);
  wbSay('start');
  saveGame();
  return true;
}
let _wbCds = null, _wbLastResult = null;
function wbDamage() { const B = dojoStatB(), f = B && B.stats.find(r => r.side === 'foe'); return f ? Math.round(f.taken) : 0; }
// 這一場最多扣多少：單次上限或剩下的血量
function wbRoom(id) { const left = wbTrialOf(id).left, cap = WB_TOTAL_HP * WB_HIT_CAP; return left > 0 ? Math.min(cap, left) : cap; }
function tickWorldBoss(now) {
  const d = state.dojo;
  if (state.mapId !== DOJO_MAP) return wbFinish('離開了場地');
  if (d.out) { if (now >= d.outAt) wbFinish(); return; }
  if (!(state.hp > 0) && !allyAliveList().length) return wbFinish('全隊倒下');
  const mon = (state.monsters || []).find(m => m.id === d.monId), b = wbDef(d.wb), dmg = wbDamage();
  if (!mon) return wbFinish('首領不見了');
  if (dmg >= d.room) return wbOut(mon, wbTrialOf(d.wb).left === d.room ? '打倒' : '逃走', now);
  if (now >= d.endAt) return wbOut(mon, '時間到', now);
  if (!d.half && (dmg >= d.room / 2 || now - d.startAt >= WB_LIMIT_MS / 2)) { d.half = true; wbSay('half'); }
  if (now >= d.novaAt && !mon._bossCast) {
    d.novaAt = now + WB_NOVA.every;
    bossCast(mon, { shape: 'nova', name: b.nova, wind: WB_NOVA.wind, dmg: WB_NOVA.dmg + WB_NOVA.grow * d.novas++, kind: 'magic', elem: b.element, pure: true }, now);
    mon._bossNextAt = Math.max(mon._bossNextAt || 0, now + WB_NOVA.wind + 800);   // 大招期間不疊其他紅圈
    wbSay('nova');
  }
}
/* 首領退場：打到單次上限就被崗位叫回去（瞬間移動），打到共用血量見底才真的倒下 */
function wbOut(mon, why, now) {
  const d = state.dojo;
  d.out = why; d.outAt = now + WB_OUT_MS; d.ms = Math.min(WB_LIMIT_MS, now - d.startAt);
  wbSay(why === '打倒' ? 'fall' : why === '逃走' ? 'flee' : 'time');
  if (why === '打倒') { if (typeof playMonsterDie === 'function') playMonsterDie(mon.id); }
  else if (typeof playWbFlee === 'function') playWbFlee(mon.id);
  _wbRows = dojoStatRows();
  if (why === '打倒') _wbRows.forEach(r => { if (r.side !== 'mine') r.alive = false; });
  state.monsters = []; state.monster = null; state.bossCasts = [];
}
let _wbRows = null;
function wbFinish(why) {
  const d = state.dojo, b = wbDef(d.wb), dmg = wbDamage(), ms = d.ms != null ? d.ms : Math.min(WB_LIMIT_MS, Math.max(0, gameNow() - d.startAt));
  const rows = _wbRows || dojoStatRows(); _wbRows = null;
  why = d.out || why;
  dojoStatClear();
  state.dojo = null;
  state.monsters = []; state.monster = null; state.bossCasts = [];
  (_wbCds || []).forEach(([m, c]) => { m.cooldowns = c; }); _wbCds = null;
  if (state.casting) interruptCast('離場');
  if (!(state.hp > 0)) reviveAlliesInTown();
  wbFill();
  state.lastAttackTime = gameNow();
  if (state.mapId === DOJO_MAP) { changeMap(d.back || DOJO_TOWN, { party: true }); if (typeof renderMapBackground === 'function') renderMapBackground(); if (typeof playMapMusic === 'function') playMapMusic(); }
  const whole = ['逃走', '打倒', '時間到', '全隊倒下'].includes(why);   // 有打完的才算一次
  if (whole) questMark('worldboss');   // 支線「沒有人換班」
  const live = WORLD_BOSS_OPEN && _wbRun, r = why === '放棄' && !dmg ? null : live ? wbLiveGuess(dmg) : wbTrialHit(b.id, dmg, ms);
  const end = { 逃走: 'flee', 打倒: 'fall', 全隊倒下: 'wipe', 時間到: 'time' }[why];
  _wbLastResult = r && Object.assign({ kind: 'wb', title: b.name, win: true, it: b.it || '牠', why, ms, dmg, rows, narr: !!b.narr, line: end ? b.lines[end] : '', note: end ? b.note[end] : '', honor: whole && !live ? titleWbHit(b.id) : null }, r);
  logMsg(`🌍 ${b.name}：${why === '逃走' ? '被崗位叫了回去，一眨眼就不見了' : why}，造成 ${dmg.toLocaleString()} 傷害。`, 'loot');
  if (live) { wbReport(why, ms, dmg, rows, _wbLastResult); saveGame(); return; }
  if (_wbLastResult && typeof showGvgStats === 'function') showGvgStats(_wbLastResult);
  saveGame();
}
/* ---- 伺服器版：血條、次數、排行 ---- */
let _wb = null, _wbMsg = '', _wbAt = 0, _wbBusy = false, _wbRun = null, _wbStarting = false;
const WB_SEND_KEY = 'ro_world_boss_send', WB_REFRESH_MS = 30 * 60000;
const WB_ERRORS = { NO_CLOUD: '要登入雲端存檔才能挑戰。', NEED_UPLOAD: '存檔還沒上傳，請稍後再試。', LEVEL_LOW: `基本等級要 ${WB_MIN_LV} 以上。`, DAILY_LIMIT: '今天的次數打完了，早上 4 點重算。', RUN_GONE: '這一場的紀錄已經過期。', ROUND_CHANGED: '這一輪的首領換了，請重新整理再打。這次不算次數。' };
async function wbPost(path, body) {
  const r = await miniPost('/boss/' + path, Object.assign({ slot: Number(currentSlot) }, body));
  return r.data ? r : Object.assign(r, { msg: WB_ERRORS[r.error] || r.msg });
}
function wbPanelRefresh() { if (typeof renderWbPanel === 'function') renderWbPanel(); }
/* 問這一輪的狀況（血量、我的次數、稱號） */
async function wbFetch() {
  if (!WORLD_BOSS_OPEN || !worldBossOpen() || _wbBusy || !state || !cloudConf()) return;
  _wbBusy = true; _wbAt = Date.now();
  const user = cloudConf().username;
  try {
    const r = await wbPost('state');
    if (!cloudConf() || cloudConf().username !== user) return;
    if (r.data) { _wb = r.data; _wbMsg = ''; titleFromServer(r.data.titles); } else { _wb = null; _wbMsg = r.msg; }
  } finally { _wbBusy = false; }
  wbPanelRefresh();
}
/* 開打：先把存檔傳上去（伺服器照存檔認職業和等級），拿到這一場的編號才進場 */
async function wbStart(id) {
  const why = wbBlockReason(id), st = state;
  if (why || _wbStarting) { if (why) logMsg('⚠️ ' + why); return false; }
  _wbStarting = true; wbPanelRefresh();
  try {
    if (!await cloudUpload({ reason: 'boss' })) { if (typeof showToast === 'function') showToast('存檔還沒上傳好，請稍等一下再按。'); return false; }
    const r = await wbPost('start', { boss: id });
    if (!r.data) { _wbMsg = r.msg; if (typeof showToast === 'function') showToast(r.msg); _wbAt = 0; return false; }
    if (_wb) { _wb.hp = r.data.hp; _wb.used = r.data.used; }
    if (state !== st || r.data.boss !== id) return false;
    _wbRun = { id: r.data.run, slot: Number(currentSlot) };
    if (_wb) _wb.used--;   // 進場檢查會看次數；這一場已經算過了
    const ok = wbEnter(id);
    if (_wb) _wb.used++;
    if (!ok) _wbRun = null;
    return ok;
  } finally { _wbStarting = false; wbPanelRefresh(); }
}
// 還沒收到伺服器結果時先顯示的估計
function wbLiveGuess(dmg) {
  const hp = _wb ? _wb.hp : WB_TOTAL_HP, cut = Math.min(dmg, WB_TOTAL_HP * WB_HIT_CAP, hp);
  return { cut, before: hp / WB_TOTAL_HP * 100, after: (hp - cut) / WB_TOTAL_HP * 100, best: false };
}
const WB_WHYS = ['逃走', '打倒', '時間到', '全隊倒下', '切到背景', '離開了場地', '首領不見了'];
/* 把結果送出去；送不到就留著，連上後補送 */
function wbReport(why, ms, dmg, rows, show) {
  const mine = rows.filter(r => r.side === 'mine').map(r => ({ slot: /^\d+$/.test(String(r.slot)) ? Number(r.slot) : null, npc: r.npc || null, job: r.jobId || 'novice', dmg: r.dmg, taken: r.taken, heal: r.heal, potion: r.potion, alive: !!r.alive,
    skills: r.skills.filter(k => k.dmg).slice(0, 6).map(k => ({ n: k.name, d: k.dmg, h: k.hits })) }));
  const rest = dmg - mine.reduce((a, r) => a + r.dmg, 0);
  if (rest > 0) mine[0].dmg += rest;   // 沒記到個人身上的算隊長的
  localStorage.setItem(WB_SEND_KEY, JSON.stringify({ run: _wbRun.id, slot: _wbRun.slot, user: cloudConf() ? cloudConf().username : '', at: Date.now(), result: { why: WB_WHYS.includes(why) ? why : '放棄', ms: Math.round(ms), rows: mine } }));
  _wbRun = null;
  wbSend(show);
}
let _wbSending = false, _wbSendAt = 0;
async function wbSend(show) {
  let q = null;
  try { q = JSON.parse(localStorage.getItem(WB_SEND_KEY)); } catch (e) { /* 壞掉就不送 */ }
  if (!q) return;
  if (Date.now() - q.at > 10 * 60000) { localStorage.removeItem(WB_SEND_KEY); return; }
  if (_wbSending || !cloudConf() || cloudConf().username !== q.user) return;
  _wbSending = true; _wbSendAt = Date.now();
  let r;
  try { r = await wbPost('finish', { slot: q.slot, run: q.run, result: q.result }); } finally { _wbSending = false; }
  const keep = !r.data && !['RUN_GONE', 'INVALID_INPUT'].includes(r.error);
  if (!keep) localStorage.removeItem(WB_SEND_KEY);
  if (r.data) {
    const d = r.data, pc = v => v / d.total * 100;
    titleFromServer(d.titles);
    if (_wb) _wb.hp = d.hp;
    if (show) Object.assign(show, { cut: d.cut, before: pc(d.before), after: pc(d.hp), honor: d.honor, dps: d.dps });
    else logMsg(`🌍 剛才世界首領的結果補送好了，扣掉 ${d.cut.toLocaleString()}。`, 'loot');
  } else if (show) show.unsent = keep ? '結果還沒送到伺服器，連上後會自動補送（10 分鐘內）。' : r.msg;
  if (show && typeof showGvgStats === 'function') showGvgStats(show);
  if (r.data) wbFetch();
}
/* 每秒跑：定期問一次、換輪後重問、補送 */
function wbTick() {
  if (worldBossOpen()) wbAddNpc();   // 遊戲開著的時候到了開放時間
  if (!WORLD_BOSS_OPEN || !worldBossOpen() || !cloudConf()) return;
  const now = Date.now(), gap = now - _wbAt;
  if (!state.dojo && (gap > WB_REFRESH_MS || (!_wb && gap > 60000) || (_wb && gameNow() > _wb.endAt && gap > 60000))) wbFetch();
  if (now - _wbSendAt > 20000 && localStorage.getItem(WB_SEND_KEY)) wbSend();
}
/* 公開排行與結算 */
let _wbRank = { prev: false, at: 0, data: null, msg: '' };
async function wbRankFetch(prev) {
  const q = _wbRank = { prev: !!prev, at: Date.now(), data: null, msg: '讀取中……' };
  wbPanelRefresh();
  const r = await wbPost('rank', { prev: !!prev });
  if (_wbRank !== q) return;
  q.data = r.data || null; q.msg = r.data ? '' : r.msg;
  wbPanelRefresh();
}
async function wbShow(run) {
  const r = await wbPost('show', { run });
  if (!r.data) { showToast(r.msg); return; }
  const d = r.data, b = wbDef(d.boss), known = wbKnownSkills();
  showGvgStats({ kind: 'wb', pub: true, title: b.name, it: b.it || '牠', why: d.why, ms: d.ms, dmg: d.dmg, dps: d.dps, cut: d.cut, before: d.before / d.total * 100, after: d.hp / d.total * 100, line: '', note: '',
    rows: d.rows.map(m => ({ side: 'mine', name: m.mate ? '隊友' : m.name || wbNpcName(m), job: ((JOB_TREE[m.job] || {}).name || '') + (m.lv ? ' Lv' + m.lv : ''), lv: m.lv, dmg: m.dmg, taken: m.taken, heal: m.heal, potion: m.potion, alive: m.alive, downs: [],
      skills: m.skills.map(k => ({ name: known.has(k.n) ? k.n : '其他', dmg: k.d, hits: k.h })) })) });
}
function wbNpcName(m) { return (m.npc && MATES[m.npc] || {}).name || '同伴'; }
// 技能名稱是別人的裝置送來的，只顯示遊戲裡真的有的
let _wbKnown = null;
function wbKnownSkills() { return _wbKnown || (_wbKnown = new Set(['普攻', '持續效果', ...Object.values(SKILLS).map(s => s.name)])); }
/* ---- 本機試玩的血條與最佳紀錄（接上伺服器後改成大家共用） ---- */
const WB_TRIAL_KEY = 'ro_world_boss_trial';
function wbTrial() { try { return JSON.parse(localStorage.getItem(WB_TRIAL_KEY)) || {}; } catch (e) { return {}; } }
function wbTrialOf(id) {
  if (WORLD_BOSS_OPEN) return { left: _wb ? _wb.hp : WB_TOTAL_HP, best: 0, fast: 0 };
  return Object.assign({ left: WB_TOTAL_HP, best: 0, fast: 0 }, wbTrial()[id]);
}
// 打到單次上限的比誰快（fast），沒打到的比傷害（best）
function wbTrialHit(id, dmg, ms) {
  const t = wbTrialOf(id), cap = WB_TOTAL_HP * WB_HIT_CAP, cut = Math.min(dmg, cap, t.left), full = dmg >= cap, all = wbTrial();
  const best = full ? !t.fast || ms < t.fast : !t.fast && dmg > t.best;
  all[id] = { left: t.left - cut, best: Math.max(t.best, Math.min(dmg, cap)), fast: full ? Math.min(t.fast || Infinity, ms) : t.fast };
  localStorage.setItem(WB_TRIAL_KEY, JSON.stringify(all));
  return { cut, before: t.left / WB_TOTAL_HP * 100, after: (t.left - cut) / WB_TOTAL_HP * 100, best };
}
function wbTrialSet(id, pct) { const all = wbTrial(); all[id] = Object.assign(wbTrialOf(id), { left: WB_TOTAL_HP * pct / 100 }); localStorage.setItem(WB_TRIAL_KEY, JSON.stringify(all)); }
// 試玩用：還沒有屬性鎧甲也能比較有沒有配裝的差別
function wbLend(id) {
  if (!worldBossOpen()) return;
  const el = wbDef(id).element;
  wbParty().forEach(m => withHolder(m, () => {
    state.buffs = (state.buffs || []).filter(b => b.type !== 'elearmor');
    state.buffs.push({ type: 'elearmor', element: el, mult: 1, msRemaining: 600000, skillId: 'wb_lend' });
    recomputeDerived(false);
  }));
}
// 試玩用：當作支線走到「挑戰一次」
function wbSkipIntro() { if (!WORLD_BOSS_OPEN && worldBossOpen()) { sqEnter(wbQuestStep(), 2); saveGame(); } }
function wbTrialReset() { localStorage.removeItem(WB_TRIAL_KEY); }

function wbAddNpc() {
  if (typeof HUB_LAYOUT === 'undefined' || HUB_LAYOUT.npcs.some(n => n.id === 'worldboss')) return;
  HUB_LAYOUT.npcs.push({ id: 'worldboss', name: '首領觀測員 諾雅', bubble: '世界首領', role: 'worldboss', district: 'dungeon', x: -16.5, y: 2.5, spr: '1_f_03' });
  delete _townLayoutCache.hub;
}
if (worldBossOpen()) wbAddNpc();
// 切到背景戰鬥會停，當場結束，已經打出的照算
if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => {
  if (document.hidden && typeof state !== 'undefined' && state && state.dojo && state.dojo.wb) wbFinish('切到背景');
});
