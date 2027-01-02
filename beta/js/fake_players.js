/* T63 假人（使用者 2026-11-19）：遊戲人少太空曠，放一些「別的冒險者」。
   1. 主城交易區露天商店：擺攤賣怪物掉落物、補品、偶爾卡片，價格比 NPC 高；數量有限、賣完就沒了
   2. 收購攤：喊「收 ○○」，玩家身上有就能賣給他，比賣 NPC 多 20～50%，收多少都要；少數是以物易物
   3. 野外路過（畫面效果，ui.js）：走過去、偶爾停下來打自己的怪，不搶玩家的怪、不影響收益
   4. 交易喊話：只在「世界頻道」沒連線時的單機模擬視窗出現（chat/game-world-chat.js 的 pushLocalChat），
      連上真的聊天室後不混進去，免得讓人以為是真人

   攤位每 2 小時整批換一次：內容由「第幾個 2 小時」當種子算出來（重新整理也一樣），
   只把買走／賣出的數量記在 state.fakeHub。等級門檻在這一輪第一次看到時定下來，升級不會讓攤位變掉。 */

const FAKE_REFRESH_MS = 2 * 3600 * 1000;
const FAKE_VENDOR_N = 5;
const FAKE_BUYER_N = 3;
/* 假人名字（使用者 2026-12-06：30 個太少、常看到同樣的，擴充到 210 個） */
const FAKE_NAMES = ['小雨點', '風之旅人', '阿肥', '貓掌', '夜行者', '月下獨酌', '布丁', '老王賣瓜', '奶茶去冰', '迷路的羊',
  '劍聖小明', '鐵匠阿伯', '白開水', '晴天娃娃', '打工仔', '綠茶', '小黑', '鹹魚翻身', '藍莓', '雪球',
  '流浪吟遊', '咖啡因', '不想上班', '大胃王', '路人甲', '路人乙', '星期五', '麻糬', '飯糰', '豆花',
  '夜貓子', '早睡早起', '熬夜冠軍', '起床困難戶', '午睡中', '再五分鐘', '週末戰士', '下班打怪', '摸魚達人', '請假中',
  '珍珠奶茶', '半糖少冰', '黑糖鮮奶', '烏龍麵', '牛肉麵', '滷肉飯', '雞排加辣', '鹽酥雞', '臭豆腐', '蚵仔煎',
  '小籠包', '蔥油餅', '鳳梨酥', '芋圓', '仙草凍', '杏仁豆腐', '紅豆餅', '車輪餅', '地瓜球', '甜不辣',
  '波利獵人', '蘋果收集者', '果凍大王', '毒菇殺手', '蝙蝠剋星', '骷髏清道夫', '蟲蟲危機', '狼嚎', '沙漠之狐', '森林守望',
  '孤獨劍客', '沉默弓手', '憂鬱法師', '熱血騎士', '佛系牧師', '暴躁刺客', '慵懶商人', '認真鐵匠', '迷糊賢者', '快樂舞孃',
  '星塵', '月光', '晨曦', '黃昏', '極光', '流星雨', '銀河', '彩虹橋', '微風', '細雨',
  '雷霆萬鈞', '烈焰', '寒冰', '疾風', '大地之子', '聖光', '暗影', '虛空', '幻影', '殘月',
  '紫羅蘭', '向日葵', '薰衣草', '櫻花', '楓葉', '蒲公英', '鈴蘭', '山茶', '茉莉', '桔梗',
  '小白兔', '胖胖熊', '懶懶貓', '柴犬', '哈士奇', '企鵝', '海豹', '水獺', '倉鼠', '刺蝟',
  '水餃', '湯圓', '粽子', '月餅', '年糕', '包子', '饅頭', '燒賣', '蘿蔔糕', '春捲',
  '阿明', '小美', '阿強', '小芳', '阿傑', '小婷', '阿凱', '小涵', '阿哲', '小萱',
  '老司機', '新手村村長', '普隆德拉市民', '吉芬常客', '斐揚居民', '夢羅克路人', '艾爾貝塔商會', '朱諾學者', '克魔島漁夫', '天津遊客',
  '掛機不睡', '放置人生', '自動打怪', '經驗值好少', '掉寶靠臉', '精煉爆光光', '又碎了', '加十夢', '一張卡都沒', '歐洲人',
  '非洲人', '臉黑', '運氣王', '抽卡失敗', '保底了', '存錢中', '窮到吃土', '鋅幣不夠', '背包滿了', '負重超過',
  '今天不加班', '明天再說', '隨便取', '名字好難', '想不到', '無名氏', '誰都不是', '某某某', '路過', '打醬油',
  '劍舞', '弓影', '杖心', '盾魂', '拳風', '刃光', '琴音', '鞭影', '錘鳴', '書香',
  '南瓜燈', '雪人', '聖誕襪', '煙火', '燈籠', '紅包', '風箏', '竹蜻蜓', '紙飛機', '玻璃珠',
  'xX劍士Xx', 'Mr貓', 'Lucky7', 'Zzz睡覺', 'AFK中', 'Ragna迷', 'Poring控', 'GG啦', 'OuO', '喵喵喵'];
const FAKE_SELL_TITLES = ['便宜賣', '清倉大拍賣', '新手好物', '材料便宜賣', '補品批發', '路過看看', '開店掛機中', '撿到什麼賣什麼'];
const FAKE_JOBS = ['swordsman', 'mage', 'archer', 'acolyte', 'merchant', 'thief', 'knight', 'wizard', 'hunter', 'priest',
  'blacksmith', 'assassin', 'crusader', 'sage', 'monk', 'rogue', 'alchemist', 'bard', 'dancer'];
// 擺攤位置（交易區，中心 0,14；交易所 NPC 在 0,13）
/* 兩排各 4 個、上下對齊。原本最下排 y20、左右 x±6，站在交易所前畫面只裝得下 6 個（使用者 2026-12-08）；
   收進 x±5、y14.6～18.6，排距 4 格讓下排招牌不壓到上排名字 */
const FAKE_SPOTS = [[-5, 14.6], [-1.7, 14.6], [1.7, 14.6], [5, 14.6], [-5, 18.6], [-1.7, 18.6], [1.7, 18.6], [5, 18.6]];

function fakeRand(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const fakePick = (a, r) => a[Math.floor(r() * a.length)];
/* 假人拿的武器（使用者 2026-11-21：空手很奇怪）：照職業挑招牌武器，沒有這種武器圖層的跳過 */
const FAKE_WEAPON_PREF = {
  novice: ['dagger', 'sword1'], swordsman: ['sword1', 'sword2', 'spear1'], knight: ['spear1', 'spear2', 'sword2', 'sword1'],
  lordknight: ['spear1', 'spear2', 'sword2'], crusader: ['spear1', 'sword1', 'mace'], paladin: ['spear1', 'sword1', 'mace'],
  mage: ['rod1', 'rod2'], wizard: ['rod1', 'rod2'], highwizard: ['rod1', 'rod2'], sage: ['book', 'rod1'], professor: ['book', 'rod1'],
  archer: ['bow'], hunter: ['bow'], sniper: ['bow'], bard: ['instrument', 'bow'], clown: ['instrument', 'bow'], dancer: ['whip', 'bow'], gypsy: ['whip', 'bow'],
  acolyte: ['mace', 'rod1', 'book'], priest: ['mace', 'book', 'rod1'], highpriest: ['mace', 'book', 'rod1'], monk: ['knuckle', 'mace'], champion: ['knuckle', 'mace'],
  merchant: ['axe1', 'axe2', 'mace'], blacksmith: ['axe1', 'axe2', 'mace'], whitesmith: ['axe1', 'axe2', 'mace'], alchemist: ['axe1', 'mace', 'sword1'], creator: ['axe1', 'mace'],
  thief: ['dagger', 'sword1'], assassin: ['katar', 'dagger'], assassincross: ['katar', 'dagger'], rogue: ['dagger', 'bow', 'sword1'], stalker: ['dagger', 'bow', 'sword1'],
};
function fakeWeaponCat(job, gender, r) {
  let list = FAKE_WEAPON_PREF[job] || ['dagger'];
  if (typeof paperdollWeaponPartFor === 'function' && typeof window !== 'undefined' && window.PAPERDOLL) {
    const ok = list.filter(c => paperdollWeaponPartFor(job, gender, c));
    if (ok.length) list = ok;
  }
  return list[Math.floor(r() * list.length)];
}
function fakeLook(r) {
  const gender = r() < 0.5 ? 'male' : 'female';
  let job = fakePick(FAKE_JOBS, r);
  if (job === 'bard' && gender === 'female') job = 'dancer';
  if (job === 'dancer' && gender === 'male') job = 'bard';
  const hairStyle = 1 + Math.floor(r() * 20), hairColor = Math.floor(r() * 9);
  const weaponCat = fakeWeaponCat(job, gender, r);
  const look = { job, gender, hairStyle, hairColor, weaponCat };
  if (typeof paperdollRandomShieldView === 'function') look.shieldView = paperdollRandomShieldView(look);
  return look;
}

// 地圖上出得到、等級不超過 cap 的怪 → 掉落物與卡片
function fakeItemPool(cap) {
  const mobs = new Set();
  MAPS.forEach(m => (m.monsters || []).forEach(x => mobs.add(x.id)));
  const drops = new Set(), cards = [];
  mobs.forEach(id => {
    const d = MONSTERS[id];
    if (!d || d.isBoss || d.isMvp || !(d.level <= cap)) return;
    (d.drops || []).forEach(x => { const it = ITEMS[x.item]; if (it && it.sell > 0 && it.type !== 'card' && !(typeof CARDS !== 'undefined' && CARDS[x.item])) drops.add(x.item); });
    const c = typeof MONSTER_CARD_DROPS !== 'undefined' && MONSTER_CARD_DROPS[id];
    if (c && c.card && ITEMS[c.card]) cards.push({ card: c.card, lv: d.level });
  });
  return { drops: [...drops], cards };
}
const fakeUnitPrice = (id, mult) => Math.max(1, Math.round((ITEMS[id].sell || 1) * mult));
/* 裝備定價（使用者 2026-11-21）：很多裝備回收價只有 5～10z，照回收價賣會出現 5z 的洞裝。
   改照要求等級（沒有就看武器等級）× 洞數 × 武器等級算行情，回收價比較高就用回收價那套 */
function fakeGearPrice(id, r) {
  const it = ITEMS[id];
  const lv = it.reqLevel || (it.weaponLv ? it.weaponLv * 15 : 10);
  const base = 200 + lv * lv * 8;                                   // Lv1 約 200、Lv30 約 7 千、Lv60 約 3 萬、Lv99 約 8 萬
  const mult = (1 + 0.5 * (it.slots || 0)) * (1 + 0.25 * Math.max(0, (it.weaponLv || 1) - 1));
  const price = Math.max(fakeUnitPrice(id, 1.5 + r() * 1.5), base * mult * (0.8 + r() * 0.6));
  return price >= 1000 ? Math.round(price / 100) * 100 : Math.round(price / 10) * 10;
}

/* 這一輪的攤位（不含已買賣的數量）。bucket＝第幾個 2 小時、cap＝等級門檻 */
function fakeHubRoll(bucket, cap) {
  const r = fakeRand(bucket * 7919 + 17);
  const pool = fakeItemPool(cap);
  const names = FAKE_NAMES.slice();
  const takeName = () => names.splice(Math.floor(r() * names.length), 1)[0];
  const potions = ['red_potion', 'orange_potion', 'yellow_potion', 'white_potion', 'blue_potion'].filter(id => ITEMS[id]);
  const out = [];
  for (let i = 0; i < FAKE_VENDOR_N && pool.drops.length; i++) {
    const items = [];
    const n = 3 + Math.floor(r() * 4);
    while (items.length < n) {
      const roll = r();
      let id, price, qty;
      if (roll < 0.12 && pool.cards.length) {
        const c = fakePick(pool.cards, r);
        id = c.card; qty = 1;
        price = Math.round((5000 + c.lv * c.lv * 20) * (1 + r()) / 100) * 100;   // Lv1 約 5 千、Lv99 約 20～40 萬
      } else if (roll < 0.3 && potions.length) {
        id = fakePick(potions, r); qty = 10 + Math.floor(r() * 41);
        price = Math.max(fakeUnitPrice(id, 1.6), Math.round((ITEMS[id].buyPrice || 0) * 0.9));   // 比 NPC 便宜一點、比回收價貴
      } else {
        id = fakePick(pool.drops, r);
        const gear = ITEMS[id].type === 'weapon' || ITEMS[id].type === 'armor';
        qty = gear ? 1 + Math.floor(r() * 2) : 1 + Math.floor(r() * 20);   // 裝備一攤最多 2 件
        price = gear ? fakeGearPrice(id, r) : fakeUnitPrice(id, 1.5 + r() * 1.5);
      }
      if (!items.some(x => x.item === id)) items.push({ item: id, price, qty });
    }
    out.push({ id: 'fv' + i, kind: 'sell', name: takeName(), title: fakePick(FAKE_SELL_TITLES, r), look: fakeLook(r), items });
  }
  // 收購只收素材類（掉落物裡的武器、防具不收）
  const mats = pool.drops.filter(id => ITEMS[id].type !== 'weapon' && ITEMS[id].type !== 'armor');
  for (let i = 0; i < FAKE_BUYER_N && mats.length; i++) {
    const id = fakePick(mats, r);
    const want = Infinity;   // 收購不設上限（使用者 2026-11-21：量太少沒吸引力）
    // 約 1／4 以物易物：每收 per 個換 1 瓶藥水
    const barter = potions.length && r() < 0.25 ? { item: fakePick(potions, r), per: 2 + Math.floor(r() * 4) } : null;
    out.push({ id: 'fb' + i, kind: 'buy', name: takeName(), look: fakeLook(r), item: id, want,
      price: barter ? 0 : fakeUnitPrice(id, 1.2 + r() * 0.3), barter });
  }
  out.forEach((v, i) => { v.x = FAKE_SPOTS[i % FAKE_SPOTS.length][0]; v.y = FAKE_SPOTS[i % FAKE_SPOTS.length][1]; });
  return out;
}

/* 目前的攤位（套上已買賣的數量）。不在遊戲裡回空陣列 */
function fakeHub() {
  if (!state) return [];
  const bucket = Math.floor(gameNow() / FAKE_REFRESH_MS);
  let h = state.fakeHub;
  if (!h || h.bucket !== bucket) h = state.fakeHub = { bucket, cap: Math.max(30, (state.baseLevel || 1) + 20), used: {} };
  if (!fakeHub._c || fakeHub._c.key !== bucket + ':' + h.cap) fakeHub._c = { key: bucket + ':' + h.cap, list: fakeHubRoll(bucket, h.cap) };
  return fakeHub._c.list.map(v => {
    if (v.kind === 'sell') return Object.assign({}, v, { items: v.items.map((x, k) => Object.assign({}, x, { qty: Math.max(0, x.qty - (h.used[v.id + ':' + k] || 0)) })) });
    return Object.assign({}, v, { want: Math.max(0, v.want - (h.used[v.id] || 0)) });
  });
}
function fakeVendor(id) { return fakeHub().find(v => v.id === id) || null; }
// 給城鎮地圖用的 NPC 形式（交易區）
function fakeHubNpcs() {
  return fakeHub().map(v => ({ id: v.id, name: v.name, role: v.kind === 'sell' ? 'vendor' : 'buyer', district: 'trade', x: v.x, y: v.y, fake: v }));
}
function fakeShopLabel(v) {
  if (v.title) return v.title;   // 露天商店、玩家的收購攤
  return `收 ${ITEMS[v.item].name}`;
}

/* 跟露天商店買：回傳 null 或失敗原因 */
function fakeVendorBuy(id, idx, qty) {
  const v = fakeVendor(id);
  const x = v && v.kind === 'sell' && v.items[idx];
  if (!x || x.qty <= 0) return '已經賣完了。';
  const n = Math.min(Math.max(1, qty | 0), x.qty, Math.floor((state.gold || 0) / x.price));
  if (n <= 0) return `鋅幣不足（一個 ${x.price.toLocaleString()}z）。`;
  state.gold -= x.price * n;
  addItem(x.item, n, 'fake');
  const h = state.fakeHub;
  h.used[id + ':' + idx] = (h.used[id + ':' + idx] || 0) + n;
  logMsg(`🛒 跟「${v.name}」買了 ${ITEMS[x.item].name} ×${n}，花了 ${(x.price * n).toLocaleString()}z。`);
  saveGame();
  return null;
}
/* 賣給收購攤：回傳 null 或失敗原因 */
function fakeBuyerSell(id, qty) {
  const v = fakeVendor(id);
  if (!v || v.kind !== 'buy' || v.want <= 0) return '他已經收滿了。';
  let n = Math.min(Math.max(1, qty | 0), v.want, getItemQty(v.item));
  if (v.barter) n -= n % v.barter.per;
  if (n <= 0) return v.barter ? `要 ${v.barter.per} 個才能換。` : `身上沒有${ITEMS[v.item].name}。`;
  removeItem(v.item, n);
  let got;
  if (v.barter) { const k = n / v.barter.per; addItem(v.barter.item, k, 'fake'); got = `${ITEMS[v.barter.item].name} ×${k}`; }
  else { state.gold = (state.gold || 0) + v.price * n; zenyIn('buy', v.price * n); got = `${(v.price * n).toLocaleString()}z`; }
  const h = state.fakeHub;
  h.used[id] = (h.used[id] || 0) + n;
  logMsg(`🤝 把 ${ITEMS[v.item].name} ×${n} 賣給「${v.name}」，換到 ${got}。`, 'loot');
  saveGame();
  return null;
}

/* 交易喊話：收購攤喊真的在收的東西，露天商店喊架上的東西 */
/* 喊話口吻（使用者 2026-11-21：不用報價、可以一次喊好幾樣，生活化一點） */
const FAKE_SELL_FMT = [
  (it, t) => `賣 ${it}，主城交易區「${t}」`,
  (it) => `${it} 便宜出～交易區找我`,
  (it) => `清背包！${it} 有要的來交易區`,
  (it, t) => `「${t}」開張啦，${it} 都有`,
  (it) => `${it} 帶不動了，路過交易區看看～`,
];
const FAKE_BUY_FMT = [
  (it) => `收 ${it}，主城交易區找我`,
  (it) => `有人有 ${it} 嗎？交易區收～`,
  (it) => `高價收 ${it}，有的來交易區`,
  (it) => `收 ${it}！打到的別賣 NPC 啦`,
];
function fakeShoutLine(r) {
  r = r || Math.random;
  const list = fakeHub().filter(v => (v.kind === 'buy' ? v.want > 0 : v.items.some(x => x.qty > 0)));
  if (!list.length) return null;
  const v = fakePick(list, r);
  if (v.kind === 'buy') {
    // 收購攤只收一樣：同名的其他收購攤一起喊，湊成「A / B」
    const items = [...new Set([v].concat(list.filter(o => o.kind === 'buy' && o !== v && r() < 0.4)).map(o => ITEMS[o.item].name))].slice(0, 3);
    return { name: v.name, text: fakePick(FAKE_BUY_FMT, r)(items.join(' / ')) };
  }
  const have = v.items.filter(i => i.qty > 0);
  const n = Math.min(have.length, 1 + Math.floor(r() * 3));
  const pick = have.slice().sort(() => r() - 0.5).slice(0, n).map(x => ITEMS[x.item].name);
  return { name: v.name, text: fakePick(FAKE_SELL_FMT, r)(pick.join(' / '), v.title) };
}
/* GM 小幫手（使用者 2026-11-21）：像單機遊戲讀取畫面的小知識，口吻輕鬆；偶爾提醒休息。只出現在單機模擬聊天室 */
const FAKE_GM_NAME = '📣 GM 小幫手';
const FAKE_TIPS = [
  '精煉 +4 以上就有機率失敗，貴的裝備記得先準備鐵匠的祝福再敲～',
  '武器精煉用神之金屬、防具用鋁，別拿錯了喔',
  '離線掛機最多算 12 小時，睡前開好掛機地圖，早上起來收成剛剛好',
  '打怪現在不掉錢了，想賺錢就把東西賣給收購攤，比賣 NPC 划算',
  '轉蛋碎片 10 片可以換一次轉蛋，MVP 掉得比較多',
  '攻城戰每天 22:00 結算，那時城是誰的獎勵就是誰的',
  '騎士、十字軍學了騎乘術，可以去主城租大嘴鳥，帥度直接 +100',
  '自動戰鬥的技能可以設發動條件，例如「目標是首領才放」，省藍很有感',
  '打不贏的王別硬上，先回去把裝備精煉一下再來',
  '背包快滿了？自動販賣可以設定哪些東西直接賣掉',
  '倉庫是全帳號共用的，換角色也拿得到',
  '野外偶爾會有怪物爆走，記得留一點藍給範圍技',
  '服事學了「傳送之陣」就能自己開門：先到想去的地圖，在地圖分頁按「📌 記錄此地」，之後按「✨ 傳送之陣」選地點就會帶全隊過去（在城裡要從傳送 NPC 的視窗選）。1 級記 1 個、4 級記 4 個，每次用 1 顆藍色魔力礦石',
];
function fakeMvpTip(r) {
  if (typeof MVP_MAP_DATA === 'undefined' || typeof ELEMENT_CHART === 'undefined') return null;
  const ids = [...new Set(Object.values(MVP_MAP_DATA).flat())].filter(id => MONSTERS[id] && MONSTERS[id].isMvp && MONSTERS[id].element && MONSTERS[id].element !== 'none');
  if (!ids.length) return null;
  const m = MONSTERS[fakePick(ids, r)];
  let best = null, bm = 1;
  Object.keys(ELEMENT_CHART).forEach(e => { const k = getElementMultiplier(e, m.element); if (k > bm) { bm = k; best = e; } });
  if (!best) return null;
  return `打 ${m.name} 的話，帶${ELEMENT_NAMES[best]}屬性會輕鬆很多（牠是${ELEMENT_NAMES[m.element]}屬性）`;
}
let _fakeRestAt = 0;
function fakeTipLine(r, now) {
  r = r || Math.random;
  now = now || Date.now();
  // 休息提醒：上線後每 60 分鐘最多一次
  if (!_fakeRestAt) _fakeRestAt = now;
  if (now - _fakeRestAt >= 60 * 60000) {
    _fakeRestAt = now;
    const d = new Date(now);
    const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    const late = d.getHours() >= 23 || d.getHours() < 5;
    return { name: FAKE_GM_NAME, text: late ? `已經 ${hm} 了，明天還要上班上課的早點睡吧，角色會自己掛機的～` : `現在 ${hm}，玩一陣子了，起來走走、喝口水再回來吧` };
  }
  const t = r() < 0.35 ? fakeMvpTip(r) : null;
  return { name: FAKE_GM_NAME, text: t || fakePick(FAKE_TIPS, r) };
}
function fakeTip() {
  const line = state && typeof window !== 'undefined' && typeof window.pushLocalChat === 'function' && fakeTipLine();
  if (line) window.pushLocalChat(line.name, line.text);
}
function fakeShout() {
  const line = state && typeof window !== 'undefined' && typeof window.pushLocalChat === 'function' && fakeShoutLine();
  if (line) window.pushLocalChat(line.name, line.text);
}

/* 主城真人假人（使用者 2026-12-17，world-chat 第 16 階段 src/hub.ts）：
   連上世界頻道時把目前角色的外觀送給伺服器（每個聊天身分一份）；進主城時抓最近 3 天來過的 30 人，
   在主城隨機走動（畫面：js/ui.js syncHubPlayers）。單機玩家也看得到，只是自己不會被記下來。
   不想出現在別人的主城：裝備欄勾掉「在別人的主城出現」（state.hubHide），伺服器會刪掉這份。 */
const HUB_PLAYERS_TTL_MS = 5 * 60 * 1000;
const _hubPlayers = { at: 0, list: [], busy: false };
function hubServerBase() { return typeof CLOUD_BASE !== 'undefined' ? CLOUD_BASE : null; }
/* 出戰的寵物：只送圖編號與有沒有戴飾品，不送玩家取的名字（使用者 2026-12-23） */
function hubPetLook() {
  const ps = state.pets, def = ps && ps.active && MONSTERS[ps.active];
  const rec = def && ps.list.find(x => x.id === ps.active);
  return rec && def.imgId ? { pet: def.imgId, petAcc: !!rec.acc } : { pet: 0, petAcc: false };
}
async function hubSendLook() {
  const chat = typeof window !== 'undefined' ? window._worldChat : null;
  const chatToken = chat && chat.sessionToken;
  const base = hubServerBase();
  if (!chatToken || !base || !state || typeof paperdollLookOf !== 'function') return;
  const base0 = state.hubHide ? null : paperdollLookOf(state);
  const look = base0 && Object.assign({}, base0, hubPetLook());
  if (look === undefined || (look === null && !state.hubHide)) return;
  try {
    await fetch(base + '/hub/look', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: (cloudConf() || {}).token, chatToken, look }) });
  } catch (e) { /* 連不上就算了，下次連線再送 */ }
}
function setHubHide(on) {
  if (!state) return;
  state.hubHide = !!on;
  saveGame();
  hubSendLook();
}
/* 目前抓到的真人清單（不含自己）。過期就在背景重抓，這次先回舊的 */
function hubPlayers() {
  const base = hubServerBase();
  if (base && !_hubPlayers.busy && Date.now() - _hubPlayers.at > HUB_PLAYERS_TTL_MS) {
    _hubPlayers.busy = true;
    fetch(base + '/hub/list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: (cloudConf() || {}).token }) })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d || !Array.isArray(d.players)) return;
        const me = state && state.name;
        _hubPlayers.list = d.players.filter(p => p && p.look && typeof p.name === 'string' && p.name !== me).slice(0, 30);
      })
      .catch(() => {})
      .finally(() => { _hubPlayers.at = Date.now(); _hubPlayers.busy = false; });
  }
  return _hubPlayers.list;
}

/* 主城真人假人的行動（使用者 2026-12-27 加坐下）：站 → 走 → 站，偶爾坐下；看到附近有人坐著（含玩家自己）有機率走過去坐旁邊。
   坐下前先停一下、一步步轉到面向下方，起身後也先站一會才走；起身後有冷卻，不會坐坐站站。
   只算位置與動作，畫面在 js/ui.js syncHubPlayers。w.mode：stand｜walk｜settle（準備坐）｜sit */
const HUB_WALK_RANGE = { x: 12, y: 10 };
const HUB_WALK_CPS = 1.6;         // 每秒走幾格
const HUB_SIT = {
  solo: 0.06, join: 0.3,          // 每次決定下一步時：自己坐下、去別人旁邊坐的機率
  see: 7, group: 4, maxPct: 0.4,  // 看得到幾格內的人；一群最多幾人；全場最多幾成的人坐著
  dur: [45, 150], cd: [90, 240],  // 坐多久、起身後多久才會再坐（秒）
  turn: 0.13,                     // 轉一個方向幾秒
};
const HUB_TURN_DOWN = { N: 'NE', NE: 'E', E: 'SE', SE: 'S' };
function hubRand([a, b]) { return a + Math.random() * (b - a); }
function hubWalkerNew(p) {
  const r = Math.random, right = r() < 0.5;
  return { name: p.name, look: p.look, title: p.title, x: (r() * 2 - 1) * HUB_WALK_RANGE.x, y: (r() * 2 - 1) * HUB_WALK_RANGE.y,
    mode: 'stand', wait: r() * 6, sitCd: r() * 60, face: { dir: 'S', right }, dir: right ? 1 : -1 };
}
/* 坐在這裡會不會跟 NPC（含擺攤的）疊到：人物圖往上長，坐在 NPC 下方要離得更遠，上方要讓開泡泡（使用者 2026-12-27） */
const HUB_NPC_GAP = { x: 1.8, up: 3.2, down: 3 };
function hubNpcBlocks(x, y) {
  const npcs = (typeof HUB_LAYOUT !== 'undefined' ? HUB_LAYOUT.npcs : []).concat(typeof fakeHubNpcs === 'function' ? fakeHubNpcs() : []);
  return npcs.some(n => Math.abs(x - n.x) < HUB_NPC_GAP.x && y - n.y < HUB_NPC_GAP.down && n.y - y < HUB_NPC_GAP.up);
}
// 這個位置能不能坐：在範圍內、不壓到 NPC、不跟別人（含正要過去坐的）疊在一起
function hubSeatFree(w, x, y, all, me) {
  if (Math.abs(x) > HUB_WALK_RANGE.x || Math.abs(y) > HUB_WALK_RANGE.y) return false;
  const near = (px, py, d) => Math.hypot(px - x, py - y) < d;
  if (hubNpcBlocks(x, y)) return false;
  if (me && near(me.x, me.y, 1.1)) return false;
  return !all.some(o => o !== w && (o.mode === 'walk' ? o.seat && near(o.tx, o.ty, 1.1) : near(o.x, o.y, 1.1)));
}
function hubWalkerGo(w, x, y, seat) { w.mode = 'walk'; w.tx = x; w.ty = y; w.seat = seat || null; }
/* 去別人旁邊坐：挑看得到的一個坐著的人，左右或斜前後的空位。me＝玩家自己 { x, y, sit } */
function hubJoinSeat(w, all, me) {
  const sit = all.filter(o => o !== w && o.mode === 'sit').concat(me && me.sit ? [me] : [])
    .filter(o => Math.hypot(o.x - w.x, o.y - w.y) <= HUB_SIT.see);
  if (!sit.length) return null;
  const o = sit[Math.floor(Math.random() * sit.length)];
  const with0 = all.filter(a => a !== w && (a.mode === 'sit' || a.mode === 'settle' || a.seat)
    && Math.hypot((a.seat ? a.tx : a.x) - o.x, (a.seat ? a.ty : a.y) - o.y) < 2.6).length + (o === me ? 1 : 0);
  if (with0 >= HUB_SIT.group) return null;
  const spots = [[1.4, 0], [-1.4, 0], [1.2, 0.8], [-1.2, 0.8], [1.2, -0.8], [-1.2, -0.8]]
    .map(([dx, dy]) => ({ x: o.x + dx + (Math.random() - 0.5) * 0.2, y: o.y + dy + (Math.random() - 0.5) * 0.2, by: o }))
    .filter(p => hubSeatFree(w, p.x, p.y, all, me))
    .sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y));
  return spots[0] || null;
}
function hubWalkerDecide(w, all, me, canSit) {
  if (w.sitCd <= 0 && canSit(w) && all.filter(o => o.mode === 'sit' || o.mode === 'settle' || o.seat).length < Math.max(1, Math.floor(all.length * HUB_SIT.maxPct))) {
    const spot = Math.random() < HUB_SIT.join ? hubJoinSeat(w, all, me) : null;
    if (spot) return hubWalkerGo(w, spot.x, spot.y, spot.by);
    if (Math.random() < HUB_SIT.solo && hubSeatFree(w, w.x, w.y, all, me)) { w.mode = 'settle'; w.wait = HUB_SIT.turn; return; }
  }
  const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  for (let i = 0; i < 5; i++) {   // 盡量不停在坐著的人身上
    const x = clamp(w.x + (Math.random() * 2 - 1) * 6, HUB_WALK_RANGE.x), y = clamp(w.y + (Math.random() * 2 - 1) * 5, HUB_WALK_RANGE.y);
    if (i === 4 || !all.some(o => o !== w && o.mode === 'sit' && Math.hypot(o.x - x, o.y - y) < 1.1)) return hubWalkerGo(w, x, y);
  }
}
/* 走一步。dirOf＝角度 → { dir, right }（js/ui.js dir8Of）；canSit＝這個人的坐下圖能不能畫 */
function hubWalkerStep(w, dt, all, me, dirOf, canSit) {
  if (w.mode !== 'sit') w.sitCd -= dt;
  if (w.mode === 'walk') {
    const dx = w.tx - w.x, dy = w.ty - w.y, d = Math.hypot(dx, dy);
    if (d >= 0.1) {
      const s = Math.min(d, HUB_WALK_CPS * dt);
      w.x += dx / d * s; w.y += dy / d * s;
      w.face = dirOf(Math.atan2(dy, dx));   // 八方向；停下來維持最後的方向
      return;
    }
    const by = w.seat;
    w.seat = null;
    // 走到了，人還坐著、位子也還空著才坐
    if (by && (by.mode === 'sit' || by.sit) && hubSeatFree(w, w.x, w.y, all, me)) { w.mode = 'settle'; w.wait = hubRand([0.5, 1.4]); }
    else { w.mode = 'stand'; w.wait = hubRand([3, 11]); }
    return;
  }
  w.wait -= dt;
  if (w.wait > 0) return;
  if (w.mode === 'settle') {
    const next = HUB_TURN_DOWN[w.face.dir];
    if (next) { w.face = { dir: next, right: w.face.right }; w.wait = next === 'S' ? hubRand([0.3, 0.7]) : HUB_SIT.turn; return; }
    w.mode = 'sit'; w.wait = hubRand(HUB_SIT.dur);
  } else if (w.mode === 'sit') {
    w.mode = 'stand'; w.wait = hubRand([1.5, 4]); w.sitCd = hubRand(HUB_SIT.cd);
  } else hubWalkerDecide(w, all, me, canSit);
}
