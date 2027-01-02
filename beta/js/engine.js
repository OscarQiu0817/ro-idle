/* ============================================================
   諸神放置錄 — 免費同人放置遊戲
   本作完全免費，純為懷舊而作。**禁止任何形式的販售或營利**
   （販售、內購、付費解鎖、廣告分潤皆不允許），修改版本亦同。
   設定致敬《仙境傳說 Ragnarok Online》；程式與文字為原創實作，
   與 Gravity Co., Ltd. 無關，亦未獲其授權或認可。
   授權：CC BY-NC-SA 4.0（可散布可改作，不得商用，衍生版本須同樣授權）。
   特別鳴謝：本作靈感源自 秋玥[shifine] 發布的免費遊戲。
   完整聲明與授權全文見 repo 根目錄的 LICENSE。
   ============================================================ */
/* ============================================================
   RO 放置世界 — 遊戲引擎
   ============================================================ */

const SAVE_KEY_PREFIX = 'ro_idle_save_slot_';
let currentSlot = 0; // 目前使用的存檔欄位 (0 ~ MAX_SLOTS-1)
/* 存檔欄位數（#104：9 → 12；#137：12 → 15）。所有掃全帳號的地方都讀這個常數
   （選擇畫面、跨角色倉庫、鐵匠名字、隊友雇傭名單、整包備份），加欄位只要改這一個數。
   選擇畫面每頁 SLOTS_PER_PAGE 格，頁數是算出來的，不必跟著動。
   使用者 2026-12-06：15 → 10，壓低雲端整包大小（上限 1.5MB）；2026-12-25：10 → 11（伺服器規則表的 maxSlots 要先部署）。
   以前建在更後面格子的角色由 compactSlots 搬進空格；沒空格就留在本機原位（不上傳、不刪），騰出空格後再搬。 */
const MAX_SLOTS = 11;
const LEGACY_SLOTS = 15;   // 舊版最多用到的格數：還原備份、套用雲端時照讀，避免舊角色被丟掉
function compactSlots() {
  let free = 0, left = 0;
  for (let i = MAX_SLOTS; i < LEGACY_SLOTS; i++) {
    const raw = localStorage.getItem(getSlotKey(i));
    if (!raw) continue;
    while (free < MAX_SLOTS && localStorage.getItem(getSlotKey(free))) free++;
    if (free >= MAX_SLOTS) { left++; continue; }
    localStorage.setItem(getSlotKey(free), raw);
    localStorage.removeItem(getSlotKey(i));
  }
  return left;   // 沒地方放、還留在舊格的角色數
}

function getSlotKey(slot) { return SAVE_KEY_PREFIX + slot; }
/* 存檔寫入紀錄（使用者 2026-12-08：換角色回來，C 的存檔被換回被打倒前的樣子，原因還沒找到）。
   每次寫角色存檔格都記一筆：時間、哪一格、誰寫的、名字、地圖、技能等級總和、剩餘屬性點。
   只留本機最近 60 筆，不上傳。再發生時在主控台打 dumpSaveLog() 就能看是哪一步寫回舊資料 */
const SAVE_LOG_KEY = 'ro_idle_save_log';
function noteSlotWrite(slot, obj, by) {
  try {
    const sk = obj && obj.learnedSkills ? Object.values(obj.learnedSkills).reduce((a, b) => a + (+b || 0), 0) : null;
    const caller = (new Error().stack || '').split(String.fromCharCode(10)).slice(2, 6).map(l => l.trim().replace(/^at /, '').replace(/\(.*\//, '(')).join(' < ');
    const log = JSON.parse(localStorage.getItem(SAVE_LOG_KEY) || '[]');
    log.push({ t: Date.now(), slot: String(slot), cur: String(currentSlot), by, name: obj && obj.name, map: obj && obj.mapId,
      sk, statPts: obj && obj.statPoints, active: obj && obj.lastActiveAt, caller });
    localStorage.setItem(SAVE_LOG_KEY, JSON.stringify(log.slice(-60)));
  } catch (e) { /* 紀錄失敗不影響存檔 */ }
}
function dumpSaveLog() {
  const log = JSON.parse(localStorage.getItem(SAVE_LOG_KEY) || '[]');
  console.table(log.map(r => Object.assign({}, r, { t: new Date(r.t).toLocaleTimeString(), active: r.active ? new Date(r.active).toLocaleTimeString() : '' })));
  return log;
}
const TICK_MS = 100;
/* 統一時間與亂數（T55 前置，2026-11-13）：引擎與戰鬥檔一律走 gameNow()／rng()。
   之後要重播、驗證一場戰鬥（同一份快照＋同一個種子），只要換掉這兩支。
   setRngSeed(0) 回到 Math.random。 */
/* 遊戲時鐘：登入雲端時加上跟雲端時鐘的差（cloud_save.js 設定），改電腦時間騙不到離線時數 */
let gameClockOffset = 0;
function setGameClockOffset(ms) { gameClockOffset = Number.isFinite(ms) ? ms : 0; }
function gameNow() { return Date.now() + gameClockOffset; }
/* 判斷「今天、這週」用的時間（台灣日期見 gmt.js gmtDayOf）：連過雲端就從雲端給的時間往後數，沒連過用遊戲時鐘 */
let _dayAnchor = null;
const monoNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
function noteServerDay(serverNow) { _dayAnchor = { at: serverNow, mono: monoNow() }; }
function dayNow() { return _dayAnchor ? _dayAnchor.at + (monoNow() - _dayAnchor.mono) : gameNow(); }
let _rngState = 0;
function rng() {
  if (!_rngState) return Math.random();
  _rngState ^= _rngState << 13; _rngState >>>= 0;
  _rngState ^= _rngState >>> 17;
  _rngState ^= _rngState << 5; _rngState >>>= 0;
  return _rngState / 4294967296;
}
function setRngSeed(seed) { _rngState = seed ? ((seed >>> 0) || 1) : 0; }

/* 改過代號的道具：舊存檔與倉庫裡的舊代號換成新的，精煉、卡片、附魔不動。
   'null'＝聖誕帽 2236（官方代號帶撇號，當初轉壞了）；後兩件是官方管理員專用道具（DEF 5000／ATK 5000），換成同名的一般版本 */
const ITEM_ID_RENAMES = { 'null': 'santas_hat', ahura_mazda: 'buckler', angra_manyu: 'grand_cross',
  // 同編號的重複代號：寵物進化只認後者，以前多數怪掉的是前者
  petite_diabl_ofs_wing: 'petite_diablofs_wing', petite_diabl_ofs_horn: 'petite_diablofs_horn',
  // 裝備轉蛋合併（2027-01-01）：手上的舊轉蛋換成合併後那種
  gacha_head_low: 'gacha_head_mid', gacha_shield: 'gacha_armor', gacha_garment: 'gacha_armor', gacha_shoes: 'gacha_armor', gacha_acc: 'gacha_weapon',
  // 同一件裝備建了兩個代號，留一個（2027-01-01）
  item_1: '1', blue_eye_shadow: 'blue_eyeshadow', tale_fing: 'tale_fing_', kind_heart: 'kindheart', ring_of_hero: 'ringofhero',
  cone_hat: 'cone_hat_', yellow_bunny_hairband: 'yellowbunny_hairband', pink_bunny_hairband: 'pinkbunny_hairband', item_3d_glasses: '3d_glasses',
  item_8_type_purgatorial_wing: '8_type_purgatorialwing', kardui_ear: 'karduiear', queen_anz_revenge: 'queenanzrevenge', dragon_a_red: 'dragona_red',
  dragon_a_green: 'dragona_green', dragon_a_gold: 'dragona_gold', dragon_a_purple: 'dragona_purple', dragon_a_blue: 'dragona_blue',
  dragon_a_silver: 'dragona_silver', cassock_a_str: 'cassocka_str', cassock_a_agi: 'cassocka_agi', cassock_a_vit: 'cassocka_vit',
  cassock_a_dex: 'cassocka_dex', cassock_a_int: 'cassocka_int', cassock_a_luk: 'cassocka_luk', item_2012rmscno1: '2012rmscno1',
  item_2012rmscno2: '2012rmscno2', item_2012rmscno3: '2012rmscno3', item_2012rmscno4: '2012rmscno4', love_love_balloon: 'lovelove_balloon',
  rok_black_cat: 'rokblackcat', old_camo_rabbit_hood: 'old_camo_rabbithood', lu_bu_helmet: 'lubu_helmet', seraphim_coronet: 'seraphimcoronet',
  gold_fish_hat: 'goldfish_hat', survive_orb_k: 'surviveorb_k', face_worm_breath: 'faceworm_breath', c_bear_balloon_tw: 'c_bearballoon_tw',
  c_bapho_j_parachute_tw: 'c_baphoj_parachute_tw', rabbit_family_balloon: 'rabbitfamilyballoon', face_worm_skin: 'faceworm_skin',
  manteau_of_cracks: 'manteauofcracks', amistr_bag_greed: 'amistrbag_greed', amistr_bag_incagi: 'amistrbag_incagi',
  amistr_bag_hiding: 'amistrbag_hiding', vet_sliver_fox_boots: 'vet_sliverfox_boots', angel_poring_boots: 'angelporing_boots',
  arch_priest_glove: 'archpriest_glove', see_otter_fan: 'seeotter_fan', fur_seal_fan: 'furseal_fan', ring_of_devil: 'ringofdevil',
  happy_shield: 'happyshield', cannon_converter_tw: 'cannonconverter_tw', netty_heart_gum_tw: 'nettyheart_gum_tw', ignis_cap_k: 'ignis_capk',
  dolor_hat_k: 'dolor_hatk', sagittarius_diadem_k: 'sagittarius_diademk', bio_weapon_helm_rk: 'bioweapon_helm_rk',
  bio_weapon_helm_lg: 'bioweapon_helm_lg', item_2020maypay_05: '2020maypay_05', bio_weapon_helm_wl: 'bioweapon_helm_wl',
  bio_weapon_helm_so: 'bioweapon_helm_so', bio_weapon_helm_nc: 'bioweapon_helm_nc', bio_weapon_helm_gn: 'bioweapon_helm_gn',
  bio_weapon_helm_ra: 'bioweapon_helm_ra', bio_weapon_helm_wm: 'bioweapon_helm_wm', bio_weapon_helm_ab: 'bioweapon_helm_ab',
  bio_weapon_helm_sr: 'bioweapon_helm_sr', bio_weapon_helm_sc: 'bioweapon_helm_sc', bio_weapon_helm_gc: 'bioweapon_helm_gc',
  smoky_transform_hat_lt: 'smoky_transformhat_lt', item_2023seppay_06: '2023seppay_06', twin_cannon_tw: 'twincannon_tw',
  elemental_boots_k: 'elemental_bootsk', walk_of_dark_void: 'walk_of_darkvoid', royal_gard_seal_ring: 'royalgard_seal_ring',
  light_of_cardinal: 'lightofcardinal', wind_hawk_snip_ring: 'windhawk_snip_ring', amistr_bag_magnum: 'amistrbag_magnum',
  amistr_bag_endure: 'amistrbag_endure', amistr_bag_concentrate: 'amistrbag_concentrate', gold_fish_hat_lt: 'goldfish_hat_lt',
  item_2020maypay_06: '2020maypay_06',
  hae_dong_gum: 'hae_dong_gum_', grimtooth: 'grimtooth_', cross_bow: 'crossbow', assassin_mask: 'assassin_mask_', mysteltainn_: 'mysteltainn',
  repeting_crossbow: 'repeting_cross_bow', big_crossbow: 'big_cross_bow', velum_crossbow: 'velum_cross_bow' };
const renameItemId = id => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(ITEM_ID_RENAMES, id) ? ITEM_ID_RENAMES[id] : id);
/* 道具列換代號；換完跟既有的那疊同代號就併成一疊（只併沒有其他欄位的堆疊列） */
function renameItemRows(l) {
  if (!Array.isArray(l)) return;
  const plain = r => !r.instanceId && Object.keys(r).every(k => k === 'item' || k === 'qty');
  for (let i = l.length - 1; i >= 0; i--) {
    const r = l[i], n = r && r.item && renameItemId(r.item);
    if (!n || n === r.item) continue;
    r.item = n;
    const to = plain(r) && l.find(x => x && x !== r && x.item === n && plain(x));
    if (to) { to.qty += r.qty; l.splice(i, 1); }
  }
}
function renameCastleSnaps(g) {   // 守城隊伍快照
  Object.values((g && g.castles) || {}).forEach(c => { const m = c && c.owner && c.owner.snap && c.owner.snap.members; if (Array.isArray(m)) m.forEach(renameSavedItems); });
}
function renameSavedItems(st) {
  if (!st || typeof st !== 'object') return st;
  const keys = m => { if (m) Object.keys(m).forEach(k => { const n = renameItemId(k); if (n !== k) { m[n] = typeof m[n] === 'number' && typeof m[k] === 'number' ? m[n] + m[k] : m[n] || m[k]; delete m[k]; } }); };
  renameItemRows(st.inventory); renameItemRows(st.vendingItems); renameItemRows(Object.values(st.instances || {}));
  Object.keys(st.equip || {}).forEach(s => { st.equip[s] = renameItemId(st.equip[s]); });
  if (st.codex) { keys(st.codex.item); }
  if (st.firstItem) { keys(st.item); keys(st.firstItem); }   // 全帳號圖鑑
  keys(st.lockedItems);
  if (st.autoSellConfig && Array.isArray(st.autoSellConfig.items)) st.autoSellConfig.items = st.autoSellConfig.items.map(renameItemId);
  (Array.isArray(st.allies) ? st.allies : []).forEach(renameSavedItems);
  renameCastleSnaps(st.gvgLocal);
  return st;
}
/* ---------------- 跨角色倉庫（獨立於任何存檔欄位，全帳號共用）---------------- */
const WAREHOUSE_KEY = 'ro_idle_warehouse';
function loadWarehouse() {
  try {
    const raw = localStorage.getItem(WAREHOUSE_KEY);
    const wh = raw ? JSON.parse(raw) : { items: [] };
    if (!wh.items) wh.items = [];
    renameItemRows(wh.items);
    wh.items = wh.items.filter(r => r && ITEMS[r.item]);   // 已刪除的道具（js/item_prune.js）
    if (typeof wh.gold !== 'number') wh.gold = 0;
    return wh;
  } catch (e) { return { items: [], gold: 0 }; }
}
function saveWarehouse(wh) {
  try { localStorage.setItem(WAREHOUSE_KEY, JSON.stringify(wh)); return true; } catch (e) { noteSaveFailure(e); return false; }
}
/* 身上和倉庫互搬：兩份存檔要嘛都寫進去，要嘛都還原（2026-12-30）。
   fn 改 state 並回傳 saveWarehouse() 的結果 */
function warehouseMove(fn) {
  const raw = localStorage.getItem(WAREHOUSE_KEY), zeny = Object.assign({}, zenyBook());
  const keep = JSON.stringify([state.inventory, state.instances || {}, state.gold]);
  if (fn() && saveGame()) return true;
  try { if (raw === null) localStorage.removeItem(WAREHOUSE_KEY); else localStorage.setItem(WAREHOUSE_KEY, raw); } catch (e) { noteSaveFailure(e); }
  [state.inventory, state.instances, state.gold] = JSON.parse(keep);
  _zenyBooks.set(state, zeny);
  logMsg('⚠️ 存檔寫不進去，這次沒有搬動倉庫的東西。');
  return false;
}
/* 鋅幣來源累計（2026-12-30）。記在錢包 zs，全帳號一份。
   加錢之後呼叫 zenyIn(來源, 數量)；存檔時跟上次比，沒標來源的增加記 other、減少記 out。
     sell 賣商店  buy 假人收購  trade 交易所  hunt 討伐令  race 賽跑淨賺  flip 翻牌  task 任務成就簽到
     event 隨機事件  castle 攻城  mob 打怪 */
/* 還沒寫進錢包的部分照角色物件分開放：中途暫時換成別人（重建同伴、結算隊友）不會弄丟主角的 */
const _zenyBooks = new WeakMap();
function zenyOpen() { if (state) _zenyBooks.set(state, { base: state.gold || 0, src: {} }); }
function zenyBook(n) {   // n：剛加進鋅幣的數量，第一次記的時候要扣回來當起點
  if (!_zenyBooks.has(state)) { zenyOpen(); _zenyBooks.get(state).base -= n || 0; }
  return _zenyBooks.get(state);
}
function zenyIn(src, n) {
  if (!n || !state || _allyActing || _offlineSampling) return;
  const z = zenyBook(n);
  z.src = Object.assign({}, z.src, { [src]: (z.src[src] || 0) + n });
}
function zenyMoved(n) {   // 跟倉庫互搬，總數沒變
  zenyBook(n).base += n;
}
function zenySettle() {
  if (typeof wallet !== 'function') return;
  if (!_zenyBooks.has(state)) { zenyOpen(); return; }
  const { base, src } = zenyBook();
  const rest = (state.gold || 0) - base - Object.values(src).reduce((a, b) => a + b, 0);
  const add = Object.assign({}, src);
  if (rest >= 1) add.other = rest; else if (rest <= -1) add.out = -rest;
  if (Object.keys(add).length) {
    const w = wallet(), zs = w.zs && typeof w.zs === 'object' ? w.zs : (w.zs = {});
    Object.keys(add).forEach(k => { zs[k] = Math.round((zs[k] || 0) + add[k]); });
    walletTouch();
  }
  zenyOpen();
}
/* 道具來源累計，記在錢包 is = { 來源: { 道具: 數量 } }，存檔時才寫進去。
   不能賣或賣價 ITEM_SRC_SELL 以上的逐種記，其他的合成一個總賣價（鍵 _），免得存檔太大。
     mob 打怪掉落  npc 商店買  cash 商城  mvp MVP 商城  box 開箱  craft 製作合成  swap 兌換  task 任務簽到轉職
     dojo 道館  gmt 魔法大賽  castle 攻城  event 隨機事件  flip 翻牌  hilo 比大小  fake 假人攤位  trade 交易所  skill 被動技能
     gift 補發  start 新角色  back 從裝備上卸下或拆卡  other 沒標的；move＝倉庫領出，不記 */
const ITEM_SRC_SELL = 5000;
const _itemIns = new WeakMap();   // 角色物件 → 還沒寫進錢包的 { 來源: { 道具: 數量 } }
function itemIn(src, id, n) {
  if (!(n > 0) || !state || !ITEMS[id] || src === 'move' || _offlineSampling) return;
  const st = allyOwnerState();
  if (!_itemIns.has(st)) _itemIns.set(st, {});
  const all = _itemIns.get(st);
  const sell = ITEMS[id].sell || 0, one = !sell || sell >= ITEM_SRC_SELL;
  const b = all[src] || (all[src] = {}), k = one ? id : '_';
  b[k] = (b[k] || 0) + (one ? n : n * sell);
}
function itemInSettle() {
  const add = _itemIns.get(state) || {};
  _itemIns.delete(state);
  if (typeof wallet !== 'function' || !Object.keys(add).length) return;
  const w = wallet(), all = w.is && typeof w.is === 'object' ? w.is : (w.is = {});
  Object.keys(add).forEach(s => {
    const b = all[s] || (all[s] = {});
    Object.keys(add[s]).forEach(k => { b[k] = Math.round((b[k] || 0) + add[s][k]); });
  });
  walletTouch();
}
/* 一個角色身上每種道具的總數：背包、個體裝備和插在上面的卡片 */
function itemTotals(st) {
  const t = {}, add = (id, n) => { if (id) t[id] = (t[id] || 0) + n; };
  (st.inventory || []).forEach(r => { if (!r.instanceId) add(r.item, r.qty); });
  Object.values(st.instances || {}).forEach(i => { add(i.item, 1); (i.cards || []).concat(i.enchants || []).forEach(c => add(c, 1)); });
  return t;
}
/* 倉庫匯入：外部 JSON 寫進全帳號倉庫（WAREHOUSE_KEY）。
   只做形狀檢查＋白名單清洗，不跑 loadGame 那套角色遷移——倉庫沒有角色欄位。
   個體裝備（instanceId）的精煉與卡片原樣帶入；不存在的道具直接丟掉不帶入。 */
function importWarehouse(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, msg: '檔案內容不是有效的倉庫資料。' };
  }
  if (!Array.isArray(obj.items)) {
    return { ok: false, msg: '不是本遊戲的倉庫匯出檔（缺少物品清單）。' };
  }
  const wh = { items: [], gold: 0 };
  obj.items.forEach(r => {
    if (!r || typeof r.item !== 'string' || typeof r.qty !== 'number' || r.qty < 1) return;
    const item = renameItemId(r.item);
    if (!ITEMS[item]) return;   // 已不存在的道具，丟掉不帶入
    const row = { item, qty: Math.floor(r.qty) };
    if (r.instanceId) {
      row.instanceId = 'wh_' + item + '_' + gameNow() + '_' + Math.floor(rng() * 10000);
      row.refine = r.refine || 0;
      row.cards = Array.isArray(r.cards) ? r.cards.slice() : [];
    }
    wh.items.push(row);
  });
  if (typeof obj.gold === 'number' && obj.gold > 0) wh.gold = Math.floor(obj.gold);
  if (!saveWarehouse(wh)) return { ok: false, msg: '倉庫寫不進去，瀏覽器的本機存檔空間可能滿了。' };
  return { ok: true };
}
/* ---------------- 全體備份（所有存檔欄位＋倉庫＋傭兵帳本）----------------
   匯出：把 12 個欄位、跨角色倉庫、傭兵經驗帳本打包成一個物件。
   匯入：逐欄位寫回 localStorage（空欄位清掉、格式錯的略過），
   不跑 loadGame——個別存檔的相容性遷移在使用者進該欄位時才跑，
   跟現有的舊存檔一樣。 */
function buildFullBackup() {
  const slots = {};
  let gvg = null;   // 全帳號共用的城池（js/gvg.js GVG_KEY）
  try { gvg = JSON.parse(localStorage.getItem('ro_idle_gvg') || 'null'); } catch (e) { gvg = null; }
  for (let i = 0; i < MAX_SLOTS; i++) {
    const raw = localStorage.getItem(getSlotKey(i));
    if (!raw) { slots[i] = null; continue; }
    try { slots[i] = slimSaveSnapshots(JSON.parse(raw)); if (gvg) delete slots[i].gvgLocal; } catch (e) { slots[i] = null; }
  }
  const whRaw = localStorage.getItem(WAREHOUSE_KEY);
  const out = {
    app: 'ro-idle', type: 'backup', version: 1, exportedAt: gameNow(),
    slots: slots,
    warehouse: whRaw ? JSON.parse(whRaw) : { items: [], gold: 0 }
  };
  const ledgerRaw = localStorage.getItem(MERC_LEDGER_KEY);
  if (ledgerRaw) { try { out.mercLedger = JSON.parse(ledgerRaw); } catch (e) { /* 損壞就略過 */ } }
  // 全帳號公會（使用者 2026-11-22：公會放進備份跟雲端）；沒公會存 null，套用時才知道要清掉
  try { out.guild = JSON.parse(localStorage.getItem('ro_idle_guild') || 'null'); } catch (e) { out.guild = null; }
  try { const cx = JSON.parse(localStorage.getItem(CODEX_KEY) || 'null'); if (cx) out.codex = cx; } catch (e) { /* 損壞就略過 */ }
  // 全帳號點數錢包（js/cash_shop.js）：先寫進本機再打包，剛賺的點數才不會漏
  if (typeof walletSave === 'function') { try { walletSave(); } catch (e) { /* 略過 */ } }
  try { const w = JSON.parse(localStorage.getItem('ro_idle_wallet') || 'null'); if (w) out.wallet = w; } catch (e) { /* 損壞就略過 */ }
  if (saveFailInfo().n) out.saveFail = saveFailInfo();   // 匯入時不讀
  if (gvg) out.gvg = slimSaveSnapshots({ gvgLocal: gvg }).gvgLocal;   // 還沒合併過就不帶，城池還在各角色的 gvgLocal 裡
  return out;
}
/* 備份裡的公會寫回本機。舊備份沒有 guild 欄位就不動本機的公會 */
function applyBackupGuild(obj) {
  // 城池：舊備份沒有 gvg 就清掉本機的，下次讀檔從備份裡各角色的舊資料合併
  try {
    if (obj && obj.gvg && typeof obj.gvg === 'object') localStorage.setItem('ro_idle_gvg', JSON.stringify(obj.gvg));
    else localStorage.removeItem('ro_idle_gvg');
  } catch (e) { /* 略過 */ }
  if (typeof gvgReload === 'function') gvgReload();
  // 圖鑑：同樣做法
  try {
    if (obj && obj.codex && typeof obj.codex === 'object') localStorage.setItem(CODEX_KEY, JSON.stringify(obj.codex));
    else localStorage.removeItem(CODEX_KEY);
  } catch (e) { /* 略過 */ }
  codexReload();
  /* 點數錢包：舊備份沒有 wallet 就清掉本機的，下次讀檔從備份裡各角色的舊點數重新合併（不會重複算） */
  try {
    if (obj && obj.wallet && typeof obj.wallet === 'object') localStorage.setItem('ro_idle_wallet', JSON.stringify(obj.wallet));
    else localStorage.removeItem('ro_idle_wallet');
  } catch (e) { /* 略過 */ }
  if (typeof walletReload === 'function') walletReload();
  if (!obj || !('guild' in obj)) return;
  try {
    if (obj.guild && typeof obj.guild === 'object') localStorage.setItem('ro_idle_guild', JSON.stringify(obj.guild));
    else localStorage.removeItem('ro_idle_guild');
  } catch (e) { /* 略過 */ }
  if (typeof guildReload === 'function') guildReload();
}
function importFullBackup(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, msg: '檔案內容不是有效的備份檔。' };
  }
  if (obj.app !== 'ro-idle' || obj.type !== 'backup') {
    return { ok: false, msg: '不是本遊戲的全體備份檔。' };
  }
  if (!obj.slots || typeof obj.slots !== 'object' || Array.isArray(obj.slots)) {
    return { ok: false, msg: '備份檔缺少存檔欄位資料。' };
  }
  let wrote = 0;
  Object.keys(obj.slots).forEach(k => {
    const idx = parseInt(k, 10);
    const v = obj.slots[k];
    if (!Number.isInteger(idx) || idx < 0 || idx >= LEGACY_SLOTS) return;
    if (v === null) { localStorage.removeItem(getSlotKey(idx)); return; }
    if (typeof v !== 'object' || typeof v.name !== 'string' || typeof v.jobId !== 'string') return;
    localStorage.setItem(getSlotKey(idx), JSON.stringify(v));
    wrote++;
  });
  if (obj.warehouse && typeof obj.warehouse === 'object') importWarehouse(obj.warehouse);
  if (obj.mercLedger && typeof obj.mercLedger === 'object') {
    try { localStorage.setItem(MERC_LEDGER_KEY, JSON.stringify(obj.mercLedger)); } catch (e) { /* 略過 */ }
  }
  applyBackupGuild(obj);
  compactSlots();
  return { ok: true, wrote: wrote };
}
function depositToWarehouse(itemId, qty) {
  const row = state.inventory.find(r => r.item === itemId && !r.instanceId);
  if (!row || row.qty < qty) return false;
  if (!warehouseMove(() => {
    removeItem(itemId, qty);
    const wh = loadWarehouse();
    const whRow = wh.items.find(r => r.item === itemId && !r.instanceId);
    if (whRow) whRow.qty += qty; else wh.items.push({ item: itemId, qty });
    return saveWarehouse(wh);
  })) return false;
  logMsg(`📦 將 ${getItemDisplayName(itemId)} x${qty} 存入倉庫。`);
  return true;
}
/* 從倉庫領出不算再取得一次：拿過的維持原次數；沒拿過的（別隻角色存的）照樣記成拿過 */
function codexKeepCount(itemId, fn) {
  const book = codexShared().item, had = book[itemId];
  fn();
  if (had && book[itemId] !== had) { book[itemId] = had; _codexDirty = true; }
}
function withdrawFromWarehouse(itemId, qty) {
  const wh = loadWarehouse();
  const whRow = wh.items.find(r => r.item === itemId && !r.instanceId);
  if (!whRow || whRow.qty < qty) return false;
  whRow.qty -= qty;
  if (whRow.qty <= 0) wh.items = wh.items.filter(r => !(r.item === itemId && !r.instanceId));
  if (!warehouseMove(() => {
    if (!saveWarehouse(wh)) return false;
    codexKeepCount(itemId, () => addItem(itemId, qty, 'move'));
    return true;
  })) return false;
  logMsg(`📦 從倉庫領出 ${getItemDisplayName(itemId)} x${qty}。`);
  return true;
}
/* 個體裝備進出倉庫：精煉度與卡片直接寫在倉庫那一行資料裡。
   倉庫是全帳號共用的，不能引用任何角色自己的 state.instances，
   所以存入時把個體內容攤平寫進倉庫，領出時再於當前角色重建一個新個體。 */
function depositInstanceToWarehouse(instanceId) {
  const idx = state.inventory.findIndex(r => r.instanceId === instanceId);
  const inst = state.instances && state.instances[instanceId];
  if (idx === -1 || !inst) return false;
  const label = describeInstance(inst);
  if (!warehouseMove(() => {
    state.inventory.splice(idx, 1);
    delete state.instances[instanceId];
    const wh = loadWarehouse();
    wh.items.push({
      item: inst.item, qty: 1,
      instanceId: 'wh_' + inst.item + '_' + gameNow() + '_' + Math.floor(rng() * 10000),
      refine: inst.refine || 0,
      cards: (inst.cards || []).slice(),
      enchSlots: inst.enchSlots || 0, enchants: (inst.enchants || []).slice(),
      ...(inst.dropLv ? { dropLv: inst.dropLv.slice() } : {})   // 掉落附帶的附魔（js/drop_enchant.js）
    });
    return saveWarehouse(wh);
  })) return false;
  logMsg(`📦 將 ${label} 存入倉庫。`);
  return true;
}
function withdrawInstanceFromWarehouse(whInstanceId) {
  const wh = loadWarehouse();
  const idx = wh.items.findIndex(r => r.instanceId === whInstanceId);
  if (idx === -1) return false;
  const row = wh.items[idx];
  wh.items.splice(idx, 1);
  const id = row.item + '#' + gameNow() + '_' + Math.floor(rng() * 10000);
  if (!warehouseMove(() => {
    if (!saveWarehouse(wh)) return false;
    if (!state.instances) state.instances = {};
    state.instances[id] = { item: row.item, refine: row.refine || 0, cards: (row.cards || []).slice(),
      enchSlots: row.enchSlots || 0, enchants: (row.enchants || []).slice(), ...(row.dropLv ? { dropLv: row.dropLv.slice() } : {}) };
    state.inventory.push({ item: row.item, qty: 1, instanceId: id });
    codexKeepCount(row.item, () => codexRecordItem(row.item, 1));
    returnMisfitCards(state.instances[id]);
    return true;
  })) return false;
  logMsg(`📦 從倉庫領出 ${describeInstance(state.instances[id])}。`);
  return true;
}
function depositGoldToWarehouse(amount) {
  amount = Math.floor(Number(amount));
  if (!amount || amount < 1 || state.gold < amount) return false;
  if (!warehouseMove(() => {
    state.gold -= amount;
    zenyMoved(-amount);
    const wh = loadWarehouse();
    wh.gold += amount;
    return saveWarehouse(wh);
  })) return false;
  logMsg(`📦 將 ${amount} 鋅幣存入倉庫。`);
  return true;
}
function withdrawGoldFromWarehouse(amount) {
  amount = Math.floor(Number(amount));
  const wh = loadWarehouse();
  if (!amount || amount < 1 || wh.gold < amount) return false;
  wh.gold -= amount;
  if (!warehouseMove(() => {
    if (!saveWarehouse(wh)) return false;
    state.gold += amount;
    zenyMoved(amount);
    return true;
  })) return false;
  logMsg(`📦 從倉庫領出 ${amount} 鋅幣。`);
  return true;
}
/* 打怪不掉鋅幣（使用者 2026-11-21）：錢只能靠賣東西賺。要恢復就把 MOB_ZENY 改回 true。
   偷錢（技能）、卡片的擊殺得錢效果照舊。 */
const MOB_ZENY = false;
function mobZeny(level) { return MOB_ZENY ? 3 + (level || 1) * 1.4 : 0; }
const OFFLINE_CAP_MS = 12 * 60 * 60 * 1000; // 離線掛機最多累積 12 小時（使用者 2026-11-07：免得登入結算太久，日後接 server 也省）
const OFFLINE_MIN_MS = 30 * 1000;            // 離線超過 30 秒才顯示結算

/* ---------------- ASPD 攻擊間隔計算 ----------------
   對照 RO Wiki 官方公式：
     Hits/sec = 50 / (200 - ASPD)
     Attack Interval (ms) = 1000 / Hits/sec = 20 * (200 - ASPD)
   
   ASPD 範圍：100 ~ 196（三轉 196、其他 193，見 computeAspd）
   - ASPD 100 → 0.5 hits/s (2000ms) 每 2 秒攻擊一次（極慢）
   - ASPD 150 → 1.0 hits/s (1000ms) 每秒攻擊一次
   - ASPD 175 → 2.0 hits/s (500ms) 每秒攻擊兩次
   - ASPD 190 → 5.0 hits/s (200ms) 每秒攻擊五次
   - ASPD 193 → 7.14 hits/s (140ms)
   - ASPD 196 → 12.5 hits/s (80ms) 最速
------------------------------------------------- */
function getAttackInterval(finalASPD) {
  // RO 官方公式：Attack Interval (ms) = 20 * (200 - ASPD)
  const interval = 20 * (200 - finalASPD);
  return Math.max(80, Math.round(interval)); // 最短 80ms（ASPD 196）
}

let state = null;      // 目前角色狀態
let tickTimer = null;
let combatLogBuf = [];
/* ---------------- 戰鬥訊息的三條分流（#86）----------------
   底下的資訊欄拆成三塊：左邊是一般戰鬥（普攻、擊殺、掉落、狀態），
   中間只放技能（玩家與怪物雙方），右邊只放隊友。

   分流規則：
     · 換身中（`_allyActing`）→ 隊友欄。隊友走的是同一支 playerAttack()，
       這個旗標就是現成的判斷依據
     · 訊息帶「」括號 → 技能欄。全庫的技能名一律用「」包起來（castSkill、
       monsterCastSkill、場域效果都是），這是最穩的特徵
     · 開頭是「  → 」的續行 → 跟著上一則走，不然技能的傷害明細會被拆到別欄
   三個緩衝各留 40 則。`combatLogBuf` 照舊保留全部，既有呼叫端不受影響。 */
/* 2026-11-22 使用者：再細分經驗值、掉寶兩欄；技能造成的傷害統一進戰鬥欄（技能欄只留詠唱、施放、效果） */
const combatLogLanes = { main: [], skill: [], exp: [], loot: [], ally: [] };
const combatLogSeq = { main: 0, skill: 0, exp: 0, loot: 0, ally: 0 };   // 每欄累計寫了幾則（往上看時算新訊息數）
const LOG_DMG_RE = /\d[\d,]*\s*點[^，。！、\s]{0,6}傷害/;
let _lastLogLane = 'main';
/* 技能欄靠**呼叫端明確標記**，不靠猜。
   第一版用「訊息帶「」括號就是技能」來認，結果轉職訊息（恭喜你轉職成為「騎士」）
   跟換地圖（前往「新手訓練場」）全跑進技能欄——「」在這份資料裡到處都是。 */
let _logLaneOverride = null;
let _logCasterName = null;   // 怪物施放技能時的名字（pushCombatLog 補技能欄那行用）
function withLogLane(lane, fn) {
  const prev = _logLaneOverride;
  _logLaneOverride = lane;
  try { return fn(); } finally { _logLaneOverride = prev; }
}
function logLaneOf(text, lane) {
  if (lane) return lane;
  if (_allyActing) return 'ally';
  const ln = /^\s*→/.test(text) ? _lastLogLane : (_logLaneOverride || 'main');
  return ln === 'skill' && LOG_DMG_RE.test(text) ? 'main' : ln;
}
/* MISS 飄字（使用者 2026-11-23）：打在「落空的那一方」頭上。
   顏色 2026-12-13 使用者改成：玩家（或換身中的隊友）打怪落空＝自己頭上紅字；怪打角色落空＝那隻怪頭上白字 */
function floatMissOn(target) {
  if (typeof showPlayerFloat === 'function') showPlayerFloat('MISS', 'miss');
}
function floatMonsterMiss(mon) {
  if (mon && mon.id != null && typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, 'MISS', 'miss-red');   // 'miss-red' 是舊名，現在是白字
  else if (typeof showPlayerFloat === 'function') showPlayerFloat('MISS', 'miss');
}
function pushCombatLog(text, lane) {
  const ln = logLaneOf(text, lane);
  _lastLogLane = ln;
  /* 隊友走的是同一支 playerAttack()，訊息開頭一律是「你」——
     丟進隊友欄會變成「你對蚯蚓造成…」，看起來像玩家自己打的。換成他的名字。 */
  if (_allyActing && typeof text === 'string' && text.indexOf('你') >= 0) {
    text = text.split('你').join(_allyActing._allyName);
  }
  combatLogBuf.push(text);
  if (combatLogBuf.length > 60) combatLogBuf.shift();
  const buf = combatLogLanes[ln];
  buf.push(text);
  combatLogSeq[ln]++;
  if (buf.length > 40) buf.shift();
  // 技能傷害改進戰鬥欄後，技能欄仍留一行「施放「X」」，看得到放了什麼
  if (ln === 'main' && !lane && _logLaneOverride === 'skill' && typeof text === 'string') {
    const m = text.match(/「[^」]+」(Lv\d+)?/);
    if (m && !/^\s*→/.test(text)) {
      const sb = combatLogLanes.skill;
      sb.push((_logCasterName ? _logCasterName + ' ' : '') + '施放' + m[0]);
      combatLogSeq.skill++;
      if (sb.length > 40) sb.shift();
    }
  }
}

/* ---------------- 建立新角色 ---------------- */
function createCharacter(name, statAlloc, gender, look) {
  const stats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  STAT_KEYS.forEach(k => { stats[k] += (statAlloc[k] || 0); });

  _leftGame = false;
  state = {
    name: name || '無名冒險者',
    gender: gender || 'male',
    hairStyle: (look && look.hairStyle) || 1,
    hairColor: look && look.hairColor != null ? look.hairColor : 5,
    jobId: 'novice',
    baseLevel: 1, baseExp: 0,
    jobLevel: 1, jobExp: 0,
    stats,
    statPoints: 0,
    skillPoints: 0, // 保留相容性，實際使用 jobSkillPoints
    jobSkillPoints: {}, // { jobId: remainingPoints } 按職業分離的技能點
    jobLevelHistory: {}, // { jobId: jobLevel } 轉職歷史（職業加成跨職業繼承）
    rebirthCount: 0,     // 轉生次數。**上限 1，每隻角色只能轉生一次**（見 doRebirth）
    secondLife: 0,       // Second Life 次數（js/second_life.js），上限 1
    rebirthPath: null,   // 轉生前走過的職業鏈，例 ['swordsman','knight']。轉生後只能照這條路重走
    learnedSkills: {},   // {skillId: level}
    equip: { head_top: null, head_mid: null, head_bottom: null, weapon: null, armor: null, shield: null, garment: null, footgear: null, accessory1: null, accessory2: null, ammo: null,
      shadow_weapon: null, shadow_armor: null, shadow_shield: null, shadow_shoes: null, shadow_earring: null, shadow_pendant: null },
    refinement: {},   // 舊版精煉資料（按itemId），僅供遷移讀取，新邏輯一律用 instances
    equippedCards: {}, // 舊版插卡資料（按欄位），僅供遷移讀取，新邏輯一律用 instances
    instances: {},     // { instanceId: {item, refine, cards:[cardId,...]} } 精煉或插卡過的裝備會變成獨立個體，跟著那一件走
    inventory: [],        // [{item:'jellopy', qty:3}]
    gold: 50,
    mapId: 'hub',   // 新角色出生在冒險者主城（使用者 2026-11-23）；新手傳送免費，見 npcWarpCost
    monster: null,        // {defId, hp, maxHp} - 保留相容性
    monsters: [],         // [{defId, hp, maxHp, id}] 多怪物系統
    monsterIdCounter: 0,  // 怪物唯一ID計數器
    maxMonsters: 1,       // 近戰模式最大怪物數量（遠攻固定 1，recomputeDerived 會照模式改）
    /* 新角色預設**遠攻**（#98）。一開始只有一隻怪、節奏看得懂；
       近戰一次五隻對剛進遊戲的人來說畫面太滿。
       舊存檔沒有這個欄位時照樣退回 'melee'（見 loadGame），不改變既有角色的行為。 */
    encounterMode: 'melee', // 遇怪模式已移除（v2）：固定近戰（場上最多 5 隻、有補怪間隔）
    lastSpawnTime: 0,     // 上次生怪時間
    hp: 1, sp: 1, maxHp: 1, maxSp: 1,
    cooldowns: {},         // {skillId: msRemaining}
    buffs: [],             // [{type,mult,msRemaining}]
    spirits: 0,            // 武僧的氣球體（#70）：跨 tick 的資源，不歸 recomputeDerived 管
    sageAutoSpellId: null, // 賢者自動念咒挑的魔法（#71）
    converterElement: null,// 肯貝特武器附魔選的屬性
    autoSkill: true,
    autoAttack: true,      // 自動普攻；關掉時停在技能射程只放技能（3d）
    autoSkillConfig: null, // 3d：4 招優先序，見 defaultAutoSkillConfig()（建角／讀檔時補上）
    autoPotion: { enabled: true, primary: '', fallback: 'red_potion', hpThreshold: 50 },
    autoSpPotion: { enabled: false, primary: '', fallback: 'blue_potion', spThreshold: 30 },
    autoAspdPotion: { enabled: false, items: [] },
    autoCandy: { enabled: false, items: [] },   // 掉寶糖／經驗書自動吃
    autoSnack: { enabled: false, keep: 30 },   // 小補品自動吃
    autoBuyAspdPotion: false,
    dpsTracker: { since: gameNow(), damage: 0, exp: 0, jobExp: 0, gold: 0, kills: 0 },
    autoBuyPotion: true,
    autoBuySpPotion: false,
    autoBuyArrow: true,
    autoBuyMats: true,   // 魔力礦石／陷阱道具（使用者 2026-11-12）
    /* 隊友那三個自動購買（#93 補進來）。以前只寫在 loadGame() 的補欄位那段，
       新角色在第一次讀檔之前是 undefined——面板上三個勾勾都是空的，
       實際行為卻要等重載才會變成預設的「開」。 */
    autoBuyAllyPotion: true,
    autoBuyAllySpPotion: true,   // 藍水（#105）：隊友要放技能就得有 SP
    autoBuyAllyArrow: true,
    autoBuyReviveLeaf: true,
    autoSellConfig: { enabled: false, items: [] }, // 自動販賣：每30秒自動賣出背包內已選擇的道具
    autoSellReadyAt: 0,
    cardEleDmgBonus: {}, // 屬性傷害加成（由卡片提供）
    codex: { mon: {} }, // 這個角色的擊殺數；圖鑑其他部分全帳號共用（codexShared）
    lockedItems: {}, // { itemId: 1 } 鎖定的道具，不會被賣出／自動販賣／露天商店處理
    achievements: { done: {}, points: 0 },
    deaths: 0,
    muted: false,
    lastAttackTime: gameNow(),
    attackAccumulator: 0,
    createdAt: (look && look.createdAt) || gameNow(),
    lastActiveAt: gameNow(),
    lastExpAt: gameNow(),
    lastLootAt: gameNow()
  };
  recomputeDerived(true);
  addItem('red_potion', 100, 'start');
  // Starting items: dagger and clothes
  addItem('knife', 1, 'start');
  addItem('cotton_shirt', 1, 'start');
  logMsg(`歡迎，${state.name}！你的冒險即將展開。`);
  logMsg('新手包：獲得紅色藥水 x100、短劍 x1、棉襯衫 x1！', 'loot');
  grantAutoSkills(false);   // 急救術一開始就滿級
  spawnMonster();
  saveGame();
}

function renameCharacter(newName) {
  const n = (newName || '').trim();
  if (!n) { logMsg('⚠️ 名稱不可為空！'); return false; }
  if (n.length > 12) { logMsg('⚠️ 名稱最多 12 字！'); return false; }
  if (n === state.name) return true;
  state.name = n;
  logMsg(`已更名為「${n}」！`);
  saveGame();
  if (typeof syncWorldChatPlayer === 'function') syncWorldChatPlayer();
  return true;
}

/* ---------------- 衍生數值計算 ----------------
   六圍的公式參考 RO 正式版(Renewal)的計算邏輯調整而來(非逐位元還原，依放置遊戲步調調整常數)：
     ATK    = STR + floor((STR/10)^2) + floor(DEX/5) + floor(LUK/5)      ← StatusATK 公式
     MATK   = INT + floor((INT/7)^2)~floor((INT/5)^2) 區間，取中點戰鬥用 ← MATK 區間公式
     HIT    = 175 + 基礎等級 + DEX                                       ← 經典命中公式
     FLEE   = 100 + 基礎等級 + AGI                                       ← 經典迴避公式
     完全迴避 = floor(LUK/10) %                                          ← LUK 完全迴避
     暴擊率  = 4 + floor(LUK/3) %（新增：暴擊無視命中判定）
     DEF    = VIT為主的軟防禦 + 裝備硬防禦，戰鬥時以「比例減傷」而非直接相減
------------------------------------------------- */
function currentJob() { return JOB_TREE[state.jobId]; }

// 可雙持單手武器的職業（左手欄位可放武器而非盾牌）
// 刺客系全部都可以：刺客（二轉）／十字刺客（進階二轉）／十字斬首者（三轉）
function canDualWield(jobId) {
  return jobId === 'assassin' || jobId === 'assassincross' || jobId === 'guillotinecross';
}

// 長矛類武器判定（矛限定技能共用）：道具資料的weaponType欄位對矛類武器標示很乾淨，直接用它判斷
/* ---------------- 箭矢／彈藥系統 ----------------
   弓類武器需要裝備箭矢才能攻擊。箭矢提供額外 ATK，且屬性箭會覆寫武器屬性
   （官方 RO 規則：弓本身無屬性，實際打出去的屬性由箭矢決定）。
   每次普攻消耗 1 支，用完會自動從背包補同一種，沒有就停手。
------------------------------------------------- */
/* 遠攻武器（弓、樂器、鞭）：近戰／遠攻判定、遠攻卡片加成、保持距離都看這支。
   樂器在本作的 weaponType 也是 'bow'（分類壓縮的產物），所以看還原後的官方分類而不是 weaponType。 */
function isBowWeapon(itemId) {
  const c = aspdCategoryOf(itemId);
  return c === 'bow' || c === 'instrument' || c === 'whip';
}
/* 普攻吃箭、箭矢 ATK 與屬性：只有弓（官方規則，使用者 2026-12-21）。
   樂器、鞭的普攻不吃箭，裝著箭也不加 ATK、不換屬性；吃箭的技能（樂器打擊、箭雨）照技能自己的 consumeAmmo 扣 */
function usesArrows(itemId) { return aspdCategoryOf(itemId) === 'bow'; }
function needsAmmo() { return usesArrows(getEquipBaseItemId('weapon')); }
function isAmmoItem(itemId) {
  const d = itemId ? ITEMS[itemId] : null;
  return !!(d && d.ammo);
}
function getEquippedAmmoId() { return (state && state.equip) ? (state.equip.ammo || null) : null; }
function getEquippedAmmo() {
  const id = getEquippedAmmoId();
  return id ? ITEMS[id] : null;
}
// 目前裝備的箭矢剩餘數（箭矢就存在背包裡，裝備欄只記「選了哪一種」）
function getAmmoCount() {
  const id = getEquippedAmmoId();
  return id ? getItemQty(id) : 0;
}
function equipAmmo(itemId) {
  if (!isAmmoItem(itemId)) return false;
  if (getItemQty(itemId) < 1) { logMsg('⚠️ 你沒有這種箭矢。'); return false; }
  state.equip.ammo = itemId;
  recomputeDerived(false);
  logMsg(`🏹 裝備了 ${ITEMS[itemId].name}（剩餘 ${getItemQty(itemId)}）。`);
  saveGame();
  return true;
}
function unequipAmmo() {
  if (!state.equip.ammo) return false;
  const nm = ITEMS[state.equip.ammo] ? ITEMS[state.equip.ammo].name : '箭矢';
  state.equip.ammo = null;
  recomputeDerived(false);
  logMsg(`卸下了 ${nm}。`);
  saveGame();
  return true;
}
// 消耗一支箭；回傳 false 代表沒箭了（呼叫端要中止這次攻擊）
function consumeAmmo() {
  const id = getEquippedAmmoId();
  if (!id) return false;
  if (getItemQty(id) < 1) return false;
  removeItem(id, 1); liveRateUse(id);
  if (getItemQty(id) <= 0) {
    logMsg(`🏹 ${ITEMS[id].name} 用完了！`);
    /* 自動補箭開著、買得起：箭種不動，下一個慢心跳補同一種（玩家回報：破魔箭用完被換成鋼鐵箭矢）。
       否則背包還有別種箭就換上；一種都沒有也保留箭種，自動補箭才知道要買什麼 */
    if (!keepAmmoWhenEmpty(id)) {
      const next = allyOwnerState().inventory.find(r => !r.instanceId && isAmmoItem(r.item) && r.qty > 0);
      if (next) {
        state.equip.ammo = next.item;
        logMsg(`🏹 自動換上 ${ITEMS[next.item].name}（剩餘 ${next.qty}）。`);
      }
    }
    recomputeDerived(false);
  }
  return true;
}

/* 箭用完時要不要保留箭種：自動補箭（玩家或隊友那一份）開著、商店有賣、至少買得起 1 支 */
function keepAmmoWhenEmpty(id) {
  const def = id ? ITEMS[id] : null;
  if (!def || !def.buyPrice) return false;
  const owner = allyOwnerState();
  if (!(_allyActing ? owner.autoBuyAllyArrow : owner.autoBuyArrow)) return false;
  return owner.gold >= Math.max(1, Math.round(def.buyPrice * (owner.shopDiscountMult || 1)));
}
// 自動補箭這次買幾支：買得起多少買多少，最多 max 支
function autoArrowBuyQty(def, max) {
  const unit = Math.max(1, Math.round(def.buyPrice * (state.shopDiscountMult || 1)));
  return Math.min(max, Math.floor(state.gold / unit));
}

function hasSpearEquipped() {
  const wId = getEquipBaseItemId('weapon');
  const w = wId ? ITEMS[wId] : null;
  return !!(w && w.weaponType === 'spear');
}

// 體型傷害修正：只影響物理傷害，怪物沒有size資料（尚未套用新資料）時視為無修正
function getSizeMultiplier(monDef, weaponId) {
  if (!monDef || !monDef.size) return 1;
  // 索引改用 aspdCategoryOf()：weaponType 分不出斧與鈍器，也沒有拳刃／書／杖／槍（見 SIZE_MODIFIER 的註解）
  const table = SIZE_MODIFIER[aspdCategoryOf(weaponId || getEquipBaseItemId('weapon'))] || SIZE_MODIFIER.default;
  const pct = table[monDef.size];
  const mult = pct !== undefined ? pct / 100 : 1;
  /* 無視體型修正，一律照 100% 打（只補到 1，本來就超過 1 的不會被壓下來）。
     兩個來源：海盜之王卡片，以及鐵匠的無視體型攻擊（#131，官方的武器完全定義）。 */
  if (state.cardIgnoreSizePenalty) return Math.max(1, mult);
  if (state.buffs && state.buffs.some(b => b.type === 'ignoresize')) return Math.max(1, mult);
  // 龍駕馭（盧恩騎士，飛龍當作一直都在）：拿矛打任何體型都是 100%
  if (skillLv('rk_dragontraining') && weaponReqMet('spear')) return Math.max(1, mult);
  return mult;
}
// 種族固定傷害加成，不受DEF削減：動物殺手（動物/昆蟲）、天使之擊（惡魔/不死）
/* 「加在防禦之後」的固定附加傷害。所有物理傷害路徑都是
   `mitigateDamage(...) + raceFlatBonus(def)`，所以放在這裡就等於**無視防禦**。

   本來只有種族限定的兩個（動物系加成、天使之擊），靈氣劍（#58）也是同一個性質——
   官方寫的就是「附加固定傷害，無視防禦」——所以掛在這裡，8 個呼叫點一個都不用改。 */
function raceFlatBonus(monDef) {
  let bonus = state.auraBladeFlat || 0;   // 靈氣劍：不限種族，只要 buff 在身上就加
  if (!monDef || !monDef.race) return bonus;
  bonus += thirdRaceFlat(monDef);   // 遊俠主意（遊俠）
  if ((monDef.race === 'brute' || monDef.race === 'insect') && state.animalDamageFlat) {
    bonus += state.animalDamageFlat;
  }
  if ((monDef.race === 'demon' || monDef.race === 'undead') && state.angelicAtkBonus) {
    bonus += state.angelicAtkBonus;
  }
  return bonus;
}

/* ---------------- 裝備個體化 ----------------
   精煉或插卡之後，那一件裝備就變成獨立個體，狀態跟著它本身走，不再跟背包裡同名的其他份共用。
   state.equip[slot] 存的可能是「道具id」（普通裝備）或「個體id」（個體裝備），
   一律透過 getEquipBaseItemId() 取得真正的道具id，別直接拿 state.equip[slot] 去查 ITEMS。
------------------------------------------------- */
function getEquipBaseItemId(slot) {
  const ref = state.equip && state.equip[slot];   // 離線結算等場景可能帶未初始化的 state 快照
  if (ref && state.instances && state.instances[ref]) return state.instances[ref].item;
  return ref;
}
// 這一格穿的道具資料，空欄位回 null
function equipDefOf(slot) { const id = getEquipBaseItemId(slot); return id ? ITEMS[id] || null : null; }
function getEquipInstance(slot) {
  const ref = state.equip[slot];
  if (ref && state.instances && state.instances[ref]) return state.instances[ref];
  return null;
}
// 取得（或視需要建立）該欄位裝備的個體紀錄，回傳 instanceId；精煉/插卡第一次發生時把普通道具轉成個體
function getOrCreateEquipInstance(slot) {
  const ref = state.equip[slot];
  if (!ref) return null;
  if (state.instances[ref]) return ref;
  const id = ref + '#' + gameNow() + '_' + Math.floor(rng() * 10000);
  state.instances[id] = { item: ref, refine: 0, cards: [] };
  state.equip[slot] = id;
  return id;
}
// 個體如果精煉歸零又沒卡片，還原成普通道具，免得背包留下一堆沒意義的獨立行
function maybeDeinstanceSlot(slot) {
  const ref = state.equip[slot];
  if (!ref || !state.instances[ref]) return;
  const inst = state.instances[ref];
  if ((inst.refine || 0) === 0 && (!inst.cards || inst.cards.length === 0) && !inst.enchSlots) {
    state.equip[slot] = inst.item;
    delete state.instances[ref];
  }
}
// 把某欄位目前的裝備放回背包（普通道具照樣堆疊，個體裝備獨立一行），並清空欄位
function returnEquipToInventory(slot) {
  const ref = state.equip[slot];
  if (!ref) return;
  if (state.instances && state.instances[ref]) {
    state.inventory.push({ item: state.instances[ref].item, qty: 1, instanceId: ref });
  } else {
    addItem(ref, 1, 'back');
  }
  state.equip[slot] = null;
}

function equippedAtk() {
  const wId = getEquipBaseItemId('weapon');
  const w = wId ? ITEMS[wId] : null;
  const baseAtk = w && w.atk ? w.atk : 0;
  const refLevel = getRefinementLevel('weapon');
  const weaponLv = w ? getRefineWeaponLv(w) : 1;
  let mainAtk = baseAtk + getRefinementAtkBonus(refLevel, weaponLv);
  // 弓：箭矢的 ATK 直接加進武器攻擊力（官方 RO 就是這樣算）
  if (usesArrows(wId)) {
    const ammo = getEquippedAmmo();
    if (ammo && ammo.atk) mainAtk += ammo.atk;
  }

  /* 雙持（rAthena）：面板與技能只算右手；左手只在普攻多打一段（weaponChainDamage 的 'left'）。
     單持不套修練%，否則沒點技能的短劍會被砍半。 */
  state._mainHandAtk = mainAtk;
  state._offHandAtk = 0;
  state._dualWield = false;
  const offId = getEquipBaseItemId('shield');
  const offItem = offId ? ITEMS[offId] : null;
  if (offItem && offItem.type === 'weapon' && canDualWield(state.jobId)) {
    const offRefLevel = getRefinementLevel('shield');
    const offWeaponLv = getRefineWeaponLv(offItem);
    state._offHandAtk = (offItem.atk || 0) + getRefinementAtkBonus(offRefLevel, offWeaponLv);
    state._dualWield = true;
  }
  return mainAtk;
}
function equippedMatk() {
  const wId = getEquipBaseItemId('weapon');
  const w = wId ? ITEMS[wId] : null;
  if (!w || !w.matk) return 0;
  // 官方（renewal）：精煉對有 MATK 的武器同步加 MATK，對照表與 ATK 相同
  return w.matk + getRefinementAtkBonus(getRefinementLevel('weapon'), getRefineWeaponLv(w));
}
function equippedDef() {
  let def = 0;
  // Check all equipped armor slots
  ['head_top', 'head_mid', 'head_bottom', 'armor', 'shield', 'garment', 'footgear', 'accessory1', 'accessory2'].forEach(slot => {
    const id = getEquipBaseItemId(slot);
    const a = id ? ITEMS[id] : null;
    if (a && a.type === 'weapon') return;   // 雙持左手武器放盾牌格：精煉算 ATK，不算防具精煉 DEF（使用者 2026-11-26）
    const baseDef = a && a.def ? a.def : 0;
    def += baseDef + getRefinementDefBonus(getRefinementLevel(slot));
  });
  return def;
}
// 裝備本體（武器/防具/飾品）自帶的加成數值加總：許多防具本身就有寫str/agi/vit/int/dex/luk/atk/flee/hit/critRate/perfectDodge/hp/sp等欄位，
// 但過去只有equippedDef()把def讀出來，其餘欄位全部沒有實際套用，等於裝了也沒效果（純UI顯示用），這裡統一補上
// 影子裝備 6 格（使用者 2026-11-24 開放，js/shadow_gear.js）：效果、精煉、套裝都走一般裝備同一套
const SHADOW_SLOTS = ['shadow_weapon', 'shadow_armor', 'shadow_shield', 'shadow_shoes', 'shadow_earring', 'shadow_pendant'];
const EQUIP_SLOTS_ALL = ['weapon', 'head_top', 'head_mid', 'head_bottom', 'armor', 'shield', 'garment', 'footgear', 'accessory1', 'accessory2', ...SHADOW_SLOTS];
// atk/matk已由equippedAtk()/equippedMatk()從武器欄位讀取（含精煉加成），這裡加總其餘欄位時排除武器欄，避免武器ATK被重複計算兩次
const EQUIP_SLOTS_NO_WEAPON = EQUIP_SLOTS_ALL.filter(s => s !== 'weapon');
function equippedStatBonus(stat) {
  const slots = (stat === 'atk' || stat === 'matk') ? EQUIP_SLOTS_NO_WEAPON : EQUIP_SLOTS_ALL;
  let total = 0;
  slots.forEach(slot => {
    const id = getEquipBaseItemId(slot);
    const it = id ? ITEMS[id] : null;
    if (stat === 'atk' && it && it.type === 'weapon') return;   // 雙持的左手武器不算裝備 ATK（以前多算一次）
    if (it && typeof it[stat] === 'number') total += it[stat];
  });
  return total;
}

/* buff 是誰給的。大部分 buff 身上有 skillId，查得到就用技能名，
   查不到才退回一個看得懂的中文標籤（總比畫面上出現 "statpct" 好）。 */
const BUFF_TYPE_LABELS = {
  blessing: '天使之賜福', flatstat: '大聲吶喊', agiflat: '加速術',
  lukflat: '幸運之頌歌', statpct: '心神凝聚'
};
function skillDisplayName(nameOrSkill) {
  const raw = typeof nameOrSkill === 'string' ? nameOrSkill : (nameOrSkill && nameOrSkill.name) || '';
  const i = raw.search(/\s+[A-Za-z][A-Za-z0-9 .'-]*$/);
  return i > 0 ? raw.slice(0, i).trim() : raw;
}
function buffSourceLabel(b) {
  if (b.skillId && typeof findSkillById === 'function') {
    /* 隊友施放的、其他職業的技能（祭司隊友放的天使之賜福）findSkillById 查不到——它只查自己的技能樹。
       查不到就翻全技能表，等級用 buff 身上記的（隊友的等級），不是玩家自己學到的（使用者 2026-11-09：狀態欄顯示英文） */
    const sk = findSkillById(b.skillId) || (typeof findSkillAnywhere === 'function' ? findSkillAnywhere(b.skillId) : null);
    if (sk) {
      const lv = b.skillLv || skillLv(b.skillId) || 0;
      const nm = skillDisplayName(sk);
      return lv > 0 ? `${nm} Lv${lv}` : nm;
    }
  }
  if (b.buffName) return b.buffName;   // 裝備／卡片觸發的（autobonus、onAttackBuff）
  return BUFF_TYPE_LABELS[b.type] || (typeof BATTLE_BUFF_NAMES !== 'undefined' && BATTLE_BUFF_NAMES[b.type]) || '增益效果';
}

/* ---------------- 卡片賦予的技能（#17）----------------
   官方有一批卡片寫「可使用【偷竊】Lv1技能」——裝著就多一個技能可用，
   跟職業、技能點都沒有關係（商人的技能可以出現在騎士身上）。
   資料寫在 `CARDS[x].grantSkill = [{ id, lv }]`。

   **刻意不併進 state.learnedSkills**：那份是玩家花技能點買的，要存檔、
   轉職時要退點、重置技能時要清空。卡片給的技能脫下就沒有，混進去遲早會
   把玩家真正學到的等級蓋掉，或在轉職時被當成自己的退成技能點。
   所以另外開一份 `state.cardSkills`，所有「這個技能有幾級」的判斷一律走
   `skillLv()`，取兩邊較高的那個（卡片給 Lv1、玩家學到 Lv10 就是 Lv10）。 */
function cardGrantedSkills() {
  const out = {};
  if (typeof allEquippedCards !== 'function') return out;
  /* 卡片與**裝備本身**都可以給技能（#127）。官方不只卡片會寫「可使用○○」，
     武器也會（強襲戰矛的連刺攻擊 Lv3、長角之矛的解毒）。兩邊格式相同，走同一段。 */
  const givers = allEquippedCards().map(id => CARDS[id]);
  if (typeof EQUIP_SLOTS_ALL !== 'undefined') {
    EQUIP_SLOTS_ALL.forEach(slot => {
      const itemId = getEquipBaseItemId(slot);
      if (itemId && ITEMS[itemId]) givers.push(ITEMS[itemId]);
    });
  }
  givers.forEach(c => {
    if (!c || !c.grantSkill) return;
    c.grantSkill.forEach(g => {
      if (!SKILLS[g.id]) return;                       // 本作沒有這個技能就跳過
      const lv = Math.max(1, Math.min(SKILLS[g.id].maxLv || 1, g.lv || 1));
      if (!out[g.id] || lv > out[g.id]) out[g.id] = lv;
    });
  });
  return out;
}
/* 這個技能實際上有幾級：玩家學的與卡片給的取高。 */
function skillLv(skillId) {
  return Math.max(
    (state.learnedSkills && state.learnedSkills[skillId]) || 0,
    (state.cardSkills && state.cardSkills[skillId]) || 0,
    // 抄襲（#69）：抄來的那個技能能用到「抄襲的等級」與「該技能本身上限」的較小值
    plagiarizedLv(skillId)
  );
}
/* 抄襲抄到的技能等級。分開一支是因為 skillLv() 被叫得非常兇，
   而這裡要夾兩層上限（抄襲等級、技能本身的 maxLv），寫在原地會很難讀。 */
function plagiarizedLv(skillId) {
  if (!state || !state.plagiarismSkillId || state.plagiarismSkillId !== skillId) return 0;
  const lv = state.plagiarismLv || 0;
  if (!lv) return 0;
  const sk = SKILLS[skillId];
  return Math.min(lv, (sk && sk.maxLv) || lv);
}
/* 要施放時查技能定義：先找已學職業的技能表，找不到才看是不是卡片給的。
   （不能直接用 findSkillAnywhere，那會讓沒學過也沒卡片的技能一樣查得到。） */
function findSkillForUse(skillId) {
  return findSkillById(skillId)
    || ((state.cardSkills && state.cardSkills[skillId]) ? findSkillAnywhere(skillId) : null)
    // 抄襲來的技能不在任何已學職業的技能表裡，要另外放行（#69）
    || (plagiarizedLv(skillId) ? findSkillAnywhere(skillId) : null);
}
/* 現在真的能用的技能清單（已學職業的 + 卡片賦予的），同一個技能只出現一次。
   技能列、自動施放、自動輔助都走這裡，卡片給的技能才不會只有手動能用。 */
function usableSkillEntries() {
  const out = [];
  const seen = new Set();
  getAllLearnedJobs().forEach(jid => {
    const jd = JOB_TREE[jid];
    if (!jd) return;
    jd.skills.forEach(sk => {
      const lv = skillLv(sk.id);
      if (!lv || seen.has(sk.id)) return;
      seen.add(sk.id);
      out.push({ sk, lv, fromCard: !(state.learnedSkills && state.learnedSkills[sk.id]) });
    });
  });
  Object.keys(state.cardSkills || {}).forEach(id => {
    if (seen.has(id)) return;
    const sk = findSkillAnywhere(id);
    if (!sk) return;
    seen.add(id);
    out.push({ sk, lv: state.cardSkills[id], fromCard: true });
  });
  // 抄襲來的技能（#69）：不是本職也不是卡片給的，但技能列與自動施放都該看得到
  const plagLv = plagiarizedLv(state.plagiarismSkillId);
  if (plagLv && !seen.has(state.plagiarismSkillId)) {
    const sk = findSkillAnywhere(state.plagiarismSkillId);
    if (sk) out.push({ sk, lv: plagLv, fromCard: true, fromPlagiarism: true });
  }
  return out;
}

/* ---------------- 抄襲：挑一個技能（#69）----------------
   官方是「記住最後一個打到你的技能」，使用者 2026-08-10 改成自己挑。
   可挑的範圍是**全技能庫裡的攻擊技能**，等級上限＝抄襲的等級。 */
/* 候選＝技能欄當攻擊技用的類型（SKILL_ATTACK_TYPES，含場地技、單體減益）＋傷害場域＋衝鋒類；
   被動與未實裝的不算。自由保護 T9 改未實裝，被動攻擊技不再開放。 */
function plagiarismIsAttack(sk) {
  if (!sk || sk.type === 'passive' || sk.unimplemented) return false;
  return isAttackSkill(sk) || sk.type === 'debuff_single' || DAMAGE_FIELD_TYPES.includes(sk.type) || sk.type === 'special_charge';
}
function plagiarismChoices() {
  if (!state.plagiarismLv) return [];
  return Object.keys(SKILLS)
    .filter(id => plagiarismIsAttack(SKILLS[id]))
    // 已經是自己職業的技能就沒有抄的必要，抄了也只是佔一個名額
    .filter(id => !findSkillById(id))
    .map(id => SKILLS[id]);
}

/* 抄襲的選單要照職業主系分組（使用者 2026-08-15 指定）。
   主系＝一路往上走 `parent` 走到 tier<=1 的那個職業，
   所以騎士與十字軍都歸劍士、鐵匠與鍊金術士都歸商人，不必另外維護一張表。 */
function skillOriginJob(skillId) {
  const has = j => (j.skills || []).some(sk => sk.id === skillId);
  /* **借來的不算來源**。jobs.js 在載入時把 `borrowSkillsFrom` 攤平進 `job.skills`，
     所以光看「誰的清單裡有」會把超級新手當成六個一轉技能的來源
     （它 tier 也是 1，排序上還排在劍士前面）。先排除掉借得到的那些。 */
  const jobs = Object.values(JOB_TREE)
    .filter(j => !(j.borrowSkillsFrom || []).some(src => JOB_TREE[src] && has(JOB_TREE[src])))
    .sort((a, b) => (a.tier || 0) - (b.tier || 0));
  for (const j of jobs) { if (has(j)) return j; }
  return null;
}
function jobFamilyRoot(job) {
  let cur = job;
  const seen = new Set();
  while (cur && (cur.tier || 0) > 1 && cur.parent && !seen.has(cur.id)) {
    seen.add(cur.id);
    cur = JOB_TREE[cur.parent];
  }
  return cur;
}
function plagiarismGroups() {
  const groups = new Map();
  plagiarismChoices().forEach(sk => {
    const origin = skillOriginJob(sk.id);
    const root = origin ? jobFamilyRoot(origin) : null;
    const key = root ? root.id : '_other';
    const label = root ? `${root.icon || ''}${root.name}系` : '其他';
    if (!groups.has(key)) groups.set(key, { id: key, label, skills: [] });
    groups.get(key).skills.push(sk);
  });
  return [...groups.values()]
    .map(g => (g.skills.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant')), g))
    .sort((a, b) => a.label.localeCompare(b.label, 'zh-Hant'));
}
function setPlagiarismSkill(skillId) {
  if (!state.plagiarismLv) { logMsg('⚠️ 還沒學會抄襲。'); return false; }
  if (!skillId) { state.plagiarismSkillId = null; saveGame(); return true; }
  const sk = SKILLS[skillId];
  if (!sk || !plagiarismIsAttack(sk)) {
    logMsg('⚠️ 抄襲只能記住攻擊類技能。');
    return false;
  }
  state.plagiarismSkillId = skillId;
  recomputeDerived(false);
  logMsg(`📖 抄襲記住了「${sk.name}」（可用到 Lv${plagiarizedLv(skillId)}）。`);
  saveGame();
  return true;
}
/* 被動技能的掃描來源：已學職業的技能表（含重複，維持原本的行為）
   ＋ 卡片賦予、但任何已學職業都沒有的技能。 */
/* **同一個技能只能出現一次**（#79 修）。進階二轉靠 `borrowSkillsFrom` 把本職的技能
   整份借過來，而轉生後的 `getAllLearnedJobs()` 同時含有一轉、二轉與進階二轉，
   所以一個一轉技能會被走到三次。加法型的被動（`+=`）與 push 型的（卸除四連）
   因此會算兩三遍——`state.stripProcs` 實測是 8 筆而不是 4 筆。
   查覺得晚是因為大部分被動用的是 `=` 或 `Math.max`，重複算了也看不出來。 */
function passiveSourceSkills() {
  const out = [];
  const inJobs = new Set();
  getAllLearnedJobs().forEach(jid => {
    const jd = JOB_TREE[jid];
    if (!jd) return;
    jd.skills.forEach(sk => {
      if (inJobs.has(sk.id)) return;
      out.push(sk); inJobs.add(sk.id);
    });
  });
  Object.keys(state.cardSkills || {}).forEach(id => {
    if (inJobs.has(id)) return;
    const sk = findSkillAnywhere(id);
    if (sk) { out.push(sk); inJobs.add(id); }
  });
  /* 抄襲抄來的技能（#102）。`skillLv()` 早就把等級算進去了，所以主動技抄了就能放，
     但**被動抄了完全沒有效果**——被動的效果是在 recomputeDerived 那一圈裡照
     `passiveStat` 掛上去的，而抄來的技能不在任何已學職業的技能表、也不是卡片給的，
     一輩子進不了這個清單。使用者 2026-08-16 回報「抄襲的被動技 六合拳沒有觸發」。

     `plagiarizedLv()` 讀的 `state.plagiarismLv` 也是那一圈才設的，等於「要先跑完
     才知道要不要跑」——所以先就地把抄襲等級算出來，稍後迴圈裡 case 'plagiarism' 會設成同一個結果。
     舊存檔抄的技能已不在候選名單（例：自由保護時代的被動攻擊技）就清掉。 */
  out.forEach(sk => {
    if (sk.type === 'passive' && sk.passiveStat === 'plagiarism') state.plagiarismLv = skillLv(sk.id);
  });
  if (state.plagiarismSkillId && !plagiarismIsAttack(SKILLS[state.plagiarismSkillId])) state.plagiarismSkillId = null;
  const plagId = state.plagiarismSkillId;
  if (plagId && !inJobs.has(plagId) && plagiarizedLv(plagId)) {
    const sk = findSkillAnywhere(plagId);
    if (sk) out.push(sk);
  }
  return out;
}

/* 數值說明用的記帳（js/stat_info.js）：平常是 null、不花成本。打開時 recomputeDerived 每一段前後比對面板數值，
   記下「這一段讓哪個數值變了多少」，說明視窗的合計才會跟實際面板一模一樣 */
let _dt = null;
const DT_FIELDS = ['atk', 'matkMin', 'matkMax', 'defHard', 'defSoft', 'mdefHard', 'mdefSoft', 'hit', 'flee', 'critRate', 'perfectDodge', 'maxHp', 'maxSp', 'passiveAspdFlat'];
function dtMark(kind, name) {
  if (!_dt) return;
  if (!_dt.base) _dt.base = {};
  DT_FIELDS.forEach(k => {
    const v = state[k] || 0;
    if (!_dt.kind) _dt.base[k] = v;
    else if (v !== _dt.last[k]) _dt.steps.push({ field: k, kind: _dt.kind, name: _dt.name, v: v - _dt.last[k] });
    _dt.last[k] = v;
  });
  _dt.kind = kind; _dt.name = name;
}
function recomputeDerived(fullHeal) {
  const prev = _gearFrame;
  _gearFrame = { st: state };
  try { return recomputeDerivedInner(fullHeal); } finally { _gearFrame = prev; }
}
function recomputeDerivedInner(fullHeal) {
  const job = currentJob();
  const s = state.stats;
  const bl = state.baseLevel;

  // 卡片賦予的技能（見 cardGrantedSkills 的註解）。要在被動技能那兩圈之前算好
  state.cardSkills = cardGrantedSkills();
  if (typeof runeGrantedSkills === 'function') Object.assign(state.cardSkills, runeGrantedSkills());   // 盧恩石技能（js/runes.js）

  // 職業加成（跨職業累計繼承）
  const jobBonus = computeJobBonuses();

  /* RO 官方 HP/SP 查找表（#92 之後就是官方公式，沒有本作自己的係數）

       MAX_HP = floor(JOB_BASE_HP[job][lv-1] × (1 + VIT/100))   轉生再 × 1.25
       MAX_SP = floor(JOB_BASE_SP[job][lv-1] × (1 + INT/100))   轉生再 × 1.25

     以前這裡還乘了 `job.hpMod` / `job.spMod`。那是錯的——**JOB_BASE_HP/SP 本身就已經
     分職業**（法師 Lv100 是 2050、騎士是 8128），再乘一次等於把職業差異算兩遍。
     實測 Lv99 巫師 INT106：SP 應該是 1856，spMod 9.0 讓它變成 16704，而技能的
     SP 消耗又是官方值（火球術 25、雷爆術 29+5/級），SP 因此形同無限。#92 全部移除。

     轉生加成走 `state.rebirthCount` 而不是掛在進階二轉的職業資料上：官方的 25%
     是「轉生過」就有，高等劍士、高等巫師那些中途職業同樣吃得到，不必等轉到進階二轉。
     rAthena 是**先乘 VIT 再乘 25%**，兩段各自取整，這裡照抄。

      `hpSpFrom`：進階二轉沿用本職的成長表（官方轉生職用的就是同一張表）。
      不寫的職業照舊用自己的 id；查不到才退回新手表。
      全部三轉 `hpSpFrom` 指向進階二轉 `js/jobs.js:658`，而進階二轉表未建時
      遞迴追到二轉基表（`guillotinecross→assassincross→assassin`）才正確。 */
   const jobId = job.id;
   let tblKey = job.hpSpFrom || jobId;
   let hpTable = JOB_BASE_HP[tblKey];
   let spTable = JOB_BASE_SP[tblKey];
   {
     const seen = new Set([tblKey]);
     let cur = JOB_TREE[tblKey];
     while ((!hpTable || !spTable) && cur && cur.hpSpFrom && !seen.has(cur.hpSpFrom)) {
       tblKey = cur.hpSpFrom;
       seen.add(tblKey);
       hpTable = hpTable || JOB_BASE_HP[tblKey];
       spTable = spTable || JOB_BASE_SP[tblKey];
       cur = JOB_TREE[tblKey];
     }
   }
   hpTable = hpTable || JOB_BASE_HP.novice;
   spTable = spTable || JOB_BASE_SP.novice;
  const baseHP = hpTable[Math.min(bl, 100) - 1] || 35;
  const baseSP = spTable[Math.min(bl, 100) - 1] || 10;
  const effVit = s.vit + jobBonus.vit;
  const effInt = s.int + jobBonus.int;
  let newMaxHp = Math.floor(baseHP * (1 + effVit * 0.01));
  let newMaxSp = Math.floor(baseSP * (1 + effInt * 0.01));
  /* `job.tier >= 2.5` 是保險絲：正常途徑走不到進階二轉而 rebirthCount 還是 0
     （canJobChange 只認 nextLocked，而那條路要有 rebirthPath 才開），
     但 GM 鈕與舊存檔做得到，而進階二轉本來就是官方的轉生職。 */
  if ((state.rebirthCount || 0) > 0 || job.tier >= 2.5) {
    newMaxHp = Math.floor(newMaxHp * TRANSCENDENT_HPSP_MULT);
    newMaxSp = Math.floor(newMaxSp * TRANSCENDENT_HPSP_MULT);
  }

  state.maxHp = newMaxHp;
  state.maxSp = newMaxSp;
  // 注意：這裡先不夾住hp/sp！體能強化(maxHpMult)、卡片HP%/SP%加成等都會在後面才疊加到
  // state.maxHp/maxSp 上，若在此處就用未套用加成的newMaxHp夾住hp，會在每次呼叫(tickBuffs每100ms
  // 都會呼叫一次)把hp錯誤地砍回未加成的較低數值——夾住的動作統一移到函式最後，用最終數值執行。

  /* 素質加成一律記帳到 skillSrc/buffSrc，角色分頁才有辦法把「這 +10 是哪來的」列出來。
     沒有這份帳，鶚梟之眼的 DEX+10、心神凝聚的 DEX/AGI% 都只會默默混進戰鬥數值，
     玩家在角色分頁完全看不到數字，會以為技能沒效果。 */
  const skillFlat = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 };
  const buffFlat  = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 };
  const skillSrc = {}, buffSrc = {};
  const addSrc = (bag, flat, stat, v, name) => {
    if (!v) return;
    flat[stat] += v;
    (bag[stat] = bag[stat] || []).push({ name, v });
  };

  // 被動技能 STR/INT/DEX 固定加成（必須在衍生數值計算之前，避免直接修改 state.stats 導致膨脹）
  {
    passiveSourceSkills().forEach(sk => {
      const lv = skillLv(sk.id);
      if (!lv || sk.type !== 'passive') return;
      const label = `${skillDisplayName(sk)} Lv${lv}`;
      if (sk.passiveStat === 'dexFlat') {
        const val = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
        addSrc(skillSrc, skillFlat, 'dex', Math.round(val), label);
      } else if (sk.passiveStat === 'triStatBonus') {
        // 物品鑑定：STR/INT/DEX 同時加成
        const val = Math.round(Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult);
        addSrc(skillSrc, skillFlat, 'str', val, label);
        addSrc(skillSrc, skillFlat, 'int', val, label);
        addSrc(skillSrc, skillFlat, 'dex', val, label);
      }
      // 武器保有：附加固定STR加成
      if (sk.strBonus) {
        const sb = Array.isArray(sk.strBonus) ? sk.strBonus[lv - 1] : sk.strBonus;
        addSrc(skillSrc, skillFlat, 'str', Math.round(sb), label);
      }
      // 怪物情報：附加固定INT加成
      if (sk.intBonus) {
        const ib = Array.isArray(sk.intBonus) ? sk.intBonus[lv - 1] : sk.intBonus;
        addSrc(skillSrc, skillFlat, 'int', Math.round(ib), label);
      }
    });
  }

  // buff 類的固定加成：大聲吶喊(STR)、天使之賜福(STR/INT/DEX)、加速術(AGI)、幸運之頌歌(LUK)
  state.buffs.forEach(b => {
    const label = buffSourceLabel(b);
    if (b.type === 'flatstat' && b.strBonus) addSrc(buffSrc, buffFlat, 'str', b.strBonus, label);
    if (b.type === 'blessing') {
      addSrc(buffSrc, buffFlat, 'str', b.strBonus || 0, label);
      addSrc(buffSrc, buffFlat, 'int', b.intBonus || 0, label);
      addSrc(buffSrc, buffFlat, 'dex', b.dexBonus || 0, label);
    }
    if (b.type === 'agiflat') addSrc(buffSrc, buffFlat, 'agi', b.flatBonus || 0, label);
    if (b.type === 'lukflat') addSrc(buffSrc, buffFlat, 'luk', b.flatBonus || 0, label);
    /* 全素質 +N（#61 狙殺瞄準）。現有的 flat buff 都只加一兩個素質
       （blessing 是 STR/INT/DEX、statpct 是 DEX/AGI、lukflat 是 LUK），
       拼不出「六個一起 +5」，所以開一個一次加滿的型別。 */
    if (b.type === 'allstat') {
      BASE_STAT_KEYS.forEach(k => addSrc(buffSrc, buffFlat, k, b.flatBonus || 0, label));
    }
    // 素質料理（官方 SC_STRFOOD…）：單一素質 +N
    if (b.type === 'foodstat') addSrc(buffSrc, buffFlat, b.stat, b.flatBonus || 0, label);
    if (b.type === 'statflat' && b.stat) addSrc(buffSrc, buffFlat, b.stat, b.flatBonus || 0, label);   // 單一素質 +N（巨人成長 STR+30）
  });
  // 公會技能：偉大的統率力 STR、光榮的傷痕 VIT、冷靜的心 AGI、銳利的目光 DEX（js/guild.js）
  if (typeof guildStatBonus === 'function') {
    const gb = guildStatBonus(state);
    Object.keys(gb).forEach(k => addSrc(buffSrc, buffFlat, k, gb[k], '公會技能'));
  }

  const passiveStrBonus = skillFlat.str + buffFlat.str;
  const passiveIntBonus = skillFlat.int + buffFlat.int;
  const passiveDexBonus = skillFlat.dex + buffFlat.dex;
  const buffAgiBonus = buffFlat.agi;
  const buffLukBonus = buffFlat.luk;

  // 心神凝聚buff：DEX/AGI 百分比加成（影響下面所有衍生自DEX/AGI的數值，含攻速）
  let buffStatPct = 0;
  const pctSrc = [];
  state.buffs.forEach(b => {
    if (b.type !== 'statpct') return;
    buffStatPct += b.mult;
    pctSrc.push({ name: buffSourceLabel(b), v: b.mult });
  });
  // 全素質 %（烈火戰車 +20%）
  const allPct = buffMult('allstatpct').flatBonus / 100;
  buffStatPct += allPct;

  // ATK：官方有兩套 StatusATK 公式，弓／樂器／鞭以 DEX 為主屬性、STR 退為副屬性
  //   一般武器：STR + (STR/10)² + DEX/5 + LUK/5
  //   弓系武器：DEX + (DEX/10)² + STR/5 + LUK/5
  // （含職業加成與卡片加成）
  const cStr = Math.round((s.str + jobBonus.str + getCardBonus('str') + equippedStatBonus('str') + passiveStrBonus) * (1 + allPct));
  const cDex = Math.round((s.dex + jobBonus.dex + getCardBonus('dex') + equippedStatBonus('dex') + passiveDexBonus) * (1 + buffStatPct));
  const cLuk = Math.round((s.luk + jobBonus.luk + getCardBonus('luk') + equippedStatBonus('luk') + buffLukBonus) * (1 + allPct));
  const cAgi = Math.round((s.agi + jobBonus.agi + getCardBonus('agi') + equippedStatBonus('agi') + buffAgiBonus) * (1 + buffStatPct));
  /* VIT 以前**完全沒有接 buff 的固定加成**——因為在 #61 之前沒有任何 buff 加 VIT
     （blessing 是 STR/INT/DEX、agiflat/lukflat 各管一個）。狙殺瞄準的全素質 +5 一來就露餡了。 */
  const cVit = Math.round((s.vit + jobBonus.vit + getCardBonus('vit') + equippedStatBonus('vit') + buffFlat.vit) * (1 + allPct));
  const cInt = Math.round((s.int + jobBonus.int + getCardBonus('int') + equippedStatBonus('int') + passiveIntBonus) * (1 + allPct));
  /* 角色分頁要用的素質明細：base / 職業 / 裝備卡片 / 技能 / buff 各佔多少，
     以及百分比 buff 最後實際加了幾點（四捨五入後的差額，跟戰鬥用的數字一致）。 */
  const STAT_TOTALS = { str: cStr, agi: cAgi, vit: cVit, int: cInt, dex: cDex, luk: cLuk };
  state._statBreakdown = {};
  ['str', 'agi', 'vit', 'int', 'dex', 'luk'].forEach(k => {
    const gear = equippedStatBonus(k) + getCardBonus(k);
    const flat = s[k] + jobBonus[k] + gear + skillFlat[k] + buffFlat[k];
    state._statBreakdown[k] = {
      base: s[k],
      job: jobBonus[k],
      gear,
      skill: skillFlat[k],
      buff: buffFlat[k],
      pct: STAT_TOTALS[k] - flat,          // 心神凝聚之類的 % 加成實際多出來的點數
      pctSrc: (k === 'dex' || k === 'agi') ? pctSrc : [],
      skillSrc: skillSrc[k] || [],
      buffSrc: buffSrc[k] || [],
      total: STAT_TOTALS[k]
    };
  });

  const dexAtk = isDexAtkWeapon(getEquipBaseItemId('weapon'));
  const atkMain = dexAtk ? cDex : cStr;
  const atkSub = dexAtk ? cStr : cDex;
  const statusAtk = atkMain + Math.floor((atkMain / 10) ** 2) + Math.floor(atkSub / 5) + Math.floor(cLuk / 5);
  state._atkUsesDex = dexAtk;
  /* ATK 拆成三個桶子，總和仍然是 state.atk（其他地方照舊只讀 state.atk）。
     普通攻擊的傷害鏈要分開處理它們——官方的體型修正與屬性倍率**只作用在武器ATK**上：
       _atkWeapon   武器本體＋精煉＋箭矢＋裝備/卡片的 ATK 加成 → 吃體型、屬性、武器浮動
       _atkStatus   素質衍生的 ATK（STR/DEX 那條公式 × 職業係數） → 不吃
       _atkMastery  熟練度被動、大聲吶喊之類的固定加成 → 不吃（官方「熟練度無視體型懲罰」） */
  state._atkStatus = Math.round(statusAtk * job.atkMod);
  state._atkWeapon = equippedAtk();
  state._atkMastery = 0;
  state.atk = state._atkStatus + state._atkWeapon;
  // 大聲吶喊buff：ATK 固定加成（於狀態ATK算完後直接加）
  let buffAtkFlat = 0;
  state.buffs.forEach(b => { if (b.type === 'flatstat' && b.flatBonus) buffAtkFlat += b.flatBonus; });
  state.atk += buffAtkFlat;
  state._atkMastery += buffAtkFlat;

  // MATK：區間公式，min = INT+(INT/7)²，max = INT+(INT/5)²，取平均當戰鬥數值
  const matkMinRaw = cInt + Math.floor((cInt / 7) ** 2) + Math.floor(cDex / 5);
  const matkMaxRaw = cInt + Math.floor((cInt / 5) ** 2) + Math.floor(cDex / 5) + Math.floor(cLuk / 3);
  state.matkMin = Math.round(matkMinRaw * job.matkMod) + equippedMatk();
  state.matkMax = Math.round(matkMaxRaw * job.matkMod) + equippedMatk();
  state.matk = Math.round((state.matkMin + state.matkMax) / 2);

  /* DEF 拆成硬防與軟防，兩者的運算方式完全不同（官方 battle_calc_defense）：
       硬防（裝備DEF）→ 比例減傷 傷害 × (4000+硬防)/(4000+10×硬防)
       軟防（等級+VIT）→ 固定扣血，每一擊各扣一次
     `state.def` 只留給介面顯示（兩者相加），戰鬥一律讀 defHard / defSoft。 */
  state.defHard = equippedDef();
  state.defSoft = Math.floor((bl + cVit) / 2);   // 官方 renewal 的怪物軟防公式，玩家沿用同一條
  state.def = state.defHard + state.defSoft;

  /* MDEF 走跟 DEF 完全平行的一套（官方 battle_calc_defense 對魔法用的是同一條公式，
     只是換一組數字）：硬魔防比例減傷、軟魔防固定扣血。

     **本作先前根本沒有玩家魔防**，怪物那 197 條魔法技能打過來時扣的是物理 DEF——
     官方魔法根本不看 DEF。那不是「少一個功能」，是一條算錯的公式。

     硬魔防來自裝備與卡片（在下面的加成區統一加，跟 defHard 的寫法一致）。
     **精煉不加 MDEF**，官方精煉只給 DEF。
     軟魔防是 INT/2，官方玩家軟魔防就是這條。 */
  state.mdefHard = 0;
  state.mdefSoft = Math.floor(cInt / 2);
  state.mdef = state.mdefSoft;

  /* 場上同時最多幾隻怪：一律由遇怪模式推導，不要用「取大值」的寫法累積。
     以前是 setEncounterMode() 直接寫值、被動技能再 Math.max 疊上去，只要疊過一次
     就再也降不回來——切到遠攻模式（該只有 1 隻）時會殘留近戰的數字。 */
  /* **模式名是 `'ranged'` 不是 `'remote'`**（見上面的欄位註解與 UI 的按鈕）。
     這裡本來寫成 'remote'，所以遠攻模式的 maxMonsters 一直是 5 而不是 1——
     spawnMonster 的遠攻分支自己有「場上有怪就不生」的判斷，所以平常看不出來，
     但衝鋒攻擊（spawnExtraMonster）與召喚小弟（#65）都是照 maxMonsters 補的，
     那兩條路在遠攻模式下會補出第 2~5 隻。 */
  state.maxMonsters = state.encounterMode === 'off' ? 0
    : state.encounterMode === 'ranged' ? 1
    : MELEE_MAX_MONSTERS;

  // HIT / FLEE：經典 RO 常數公式
  state.hit = 175 + bl + cDex;
  state.flee = 100 + bl + cAgi;

  // 完全迴避（無視命中判定）與暴擊率（無視閃避判定）
  state.perfectDodge = Math.floor(cLuk / 10);
  state.critRate = Math.min(50, 4 + Math.floor(cLuk / 3));
  // 拳刃：暴擊率加倍（官方特性，也是刺客拿拳刃而不是雙短劍的主要理由）
  state._katarEquipped = isKatarWeapon(getEquipBaseItemId('weapon'));
  if (state._katarEquipped) state.critRate = Math.min(100, state.critRate * KATAR_CRIT_MULT);

  // ASPD 初始計算（不含 buff，buff 在 tick 時動態套用）
  // 官方計算機用的是「總 AGI/DEX」（含職業、裝備、卡片、buff），先寄存給 computeAspd() 用
  state._totalAgi = cAgi;
  state._totalDex = cDex;
  state._totalInt = cInt;   // 治癒術、詠唱時間用（以前沒寄存，那兩處都退回只算基礎 INT）
  state._totalStr = cStr;   // 武器浮動用（官方 1 + STR/200 ± 武器等級×0.05）
  state._totalVit = cVit;   // 異常狀態抵抗用（playerAilResistPct）
  state._totalLuk = cLuk;   // 異常狀態抵抗用（詛咒、混亂）
  computeAspd();

  // Passive skill bonuses（跨職業）
  state.stealChance = 0;
  state.hasSandmanProc = false;
  state.hasBackslideDodge = false;
  state.hasPoisonReact = false;
  state.hasVenomdustProc = false;
  state.hasVenominfusionProc = false;
  state.hasSonicblowBoost = false;
  state.passiveAspdFlat = 0;
  state.falconFlatBonus = 0;
  state.animalDamageFlat = 0;
  state.angelicAtkBonus = 0;
  state.divineDefBonus = 0;
  state.trapCdReductionSec = 0;
  state.passiveDropPct = 0;
  state.trapLootPct = 0;
  state.trapChanceBonusPct = 0;
  state.shopDiscountMult = 1;
  state.shopOverchargeMult = 1;
  state.hasAutoCartItem = false;
  state.cartItemIntervalSec = 15;
  state.cartItemPool = ['carrot'];
  state.cartDmgBonusMult = 0;
  state.craftBonusPct = 0;
  // 以下只有學了被動才會設成開，不先關掉的話轉生、重置技能後舊被動會繼續生效（2026-12-19）
  state.hasBerserk = false; state.hpMoveRegen = false; state.hasRiding = false;
  state.hasCounterAttack = false; state.counterAttackChance = 0; state.backslideDodgeChance = 0;
  state.unlockedCraftCategories = [];
  state.unlockedMaterialCrafts = [];
  state.fireResistPct = 0;
  state.neutralResistPct = 0;
  state.hasFindingOreProc = false;
  state.findingOreChance = 0;
  state.hasGreedProc = false;
  state.greedChance = 0;
  state.hasHammerfallProc = false;
  state.hammerfallSingleChance = 0;
  state.hammerfallAoeChance = 0;
  state.hammerfallStunSec = 1;
  state.zenyCostReductionPct = {};
  state.hiltBindingDurationBonus = 0;
  state.hasOnHitStunProc = false;
  state.onHitStunChance = 0;
  state.onHitStunSec = 0.5;
  state.onHitStunCooldownSec = 10;
  state.zenSpFlatBonus = 0;
  state.zenSpPctBonus = 0;
  state.spItemEffectBonusPct = 0;
  /* 自然回復的兩個**乘法**加成（#107）。這兩個以前完全沒有被重設，
     而 `case 'hpRegenMult'` / `case 'spRegen'` 寫的是 `= (舊值 || 1) * val`——
     等於每跑一次 recomputeDerived() 就再乘一次。升級、換裝、插卡、buff 到期
     都會跑 recomputeDerived，所以是指數成長：實測快速恢復 Lv10（×2）
     的角色玩一陣子之後每秒回 9.3e+220 HP，等於完全不會死。
     跟更早那次 DEX 膨脹是同一種病（加成直接寫回累積欄位、忘了先歸零），
     修法一樣——加總前先歸零。 */
  state.hpRegenMult = 1;
  state.spRegenMult = 1;
  state.hasAngelusProc = false;
  state.angelusCooldownSec = 10;
  state.hasAutoRevive2 = false;
  state.autoRevive2HpPct = 0;
  state.autoRevive2CooldownSec = 0;
  if (!state.activeFieldEffects) state.activeFieldEffects = [];
  if (!state.shields) state.shields = [];
  state.hasEnergyCoatUnlock = false;
  state.energyCoatDmgReductionPct = 0;
  state.energyCoatSpCostPct = 0;
  if (typeof state.energyCoatEnabled !== 'boolean') state.energyCoatEnabled = false;
  if (typeof state.energyCoatSpFloorPct !== 'number') state.energyCoatSpFloorPct = 20;
  state.hasOnHitAoeProc = false;
  state.onHitAoeProcChance = 0;
  state.onHitAoeProcMult = 0;
  state.onHitAoeProcElement = 'none';
  state.onHitAoeProcCooldownSec = 5;
  state.hasOnAttackAoeProc = false;
  state.onAttackAoeProcChance = 0;
  state.onAttackAoeFlatDmg = 0;
  state.onAttackAoeMult = 0;
  state.onAttackAoeElement = 'none';
  state.onAttackAoeCooldownSec = 5;
  state.hasAttackSilenceProc = false;
  state.attackSilenceChance = 0;
  state.attackSilenceCooldownSec = 10;
  state.attackSilenceSec = 8;
  state.hasAutoShield = false;
  state.autoShieldCapacity = 0;
  state.autoShieldCharges = 0;
  state.autoShieldCooldownSec = 20;
  state.hasOnHitAoeStunProc = false;
  state.onHitAoeStunChance = 0;
  state.onHitAoeStunMult = 0;
  state.onHitAoeStunElement = 'none';
  state.onHitAoeStunStunChance = 0;
  state.onHitAoeStunStunSec = 0;
  state.onHitAoeStunCooldownSec = 10;
  state.hasOnHitStunProc2 = false;
  state.onHitStunChance2 = 0;
  state.onHitStunSec2 = 0.5;
  state.onHitStunCooldownSec2 = 10;
  state.hpItemEffectBonusPct = 0;
  state._pitcherPct = 0;        // 兩個藥水投擲取大值後才併進上面那個（#78）
  state._pitcherSharePct = 0;   // 喝回血道具時分給隊友的比例，一樣取大值
  state.hasBashStunProc = false;
  state.bashStunProcChance = 0;
  state.bashStunProcSec = 1;
  state.hasSpearCounterProc = false;
  state.spearCounterChance = 0;
  state.spearCounterMult = 0;
  state.spearCounterStunSec = 2;
  state.spearCounterCooldownSec = 10;
  state.hasSpearBoomerangProc = false;
  state.spearBoomerangMult = 0;
  state.spearBoomerangCooldownSec = 5;
  state.hasChargeRandomProc = false;
  state.chargeRandomMult = 0;
  state.chargeRandomCooldownSec = 5;
  // 領主騎士被動（#58）
  state.hasFrenzyProc = false;
  state.frenzyChance = 0;
  state.frenzyAtkMult = 2;
  state.frenzyAspdFlat = 0;
  state.frenzyDurSec = 10;
  state.frenzyCdSec = 30;
  state.regenDoubleChance = 0;
  state.regenDoubleMult = 2;
  state.parryingChance = 0;
  state.onAttackStrikes = [];   // 傷害增壓／巧打：普攻追擊，一個技能一筆
  // 十字刺客被動（#59）
  state.physDmgPct = 0;         // 高階拳刃修練：物理傷害 +N%（拳刃限定）
  state.hasEdpProc = false;     // 致命塗毒：敵人中毒時觸發
  state.edpWeaponMult = 1;
  state.edpPoisonMult = 2;
  state.edpDurSec = 10;
  state.edpCdSec = 30;
  state.physAoeStrikes = [];    // 黑暗瞬間：普攻機率觸發的物理範圍追擊
  // 高等巫師被動（#63）
  state.hasGanbantein = false;  // 咖般塔音：帶著兩種魔力礦石時普攻觸發的全體暈眩
  state.ganbanteinChance = 0;
  state.ganbanteinStunMin = 1;
  state.ganbanteinStunMax = 2;
  state.ganbanteinCdSec = 10;
  state.hasMagicCrasher = false;   // 魔擊術：普攻機率追加一發 MATK 傷害
  state.magicCrasherChance = 0;
  state.magicCrasherMult = 1;
  state.magicCrasherCdSec = 5;
  state.spOnKillFlat = 0;          // 吸魂術：擊殺回 SP
  // 高階祭司被動（#64）
  state.skillSpCostPct = 0;        // 魔力減免：技能 SP 消耗 −N%（負值）
  state.healBonusPct = 0;          // 冥想：治癒術恢復量 +N%
  state.skillSpRegenPct = 0;       // 冥想：SP 自然恢復 +N%（技能來源，跟卡片的分開記）
  // 神匠被動（#60）
  state.refineBonusPct = 0;     // 武器精煉：精煉成功率 +N%
  state.hasCartBoost = false;   // 手推車加速：常駐自動觸發的生怪加速
  state.cartBoostMult = 1;
  state.cartBoostDurSec = 60;
  state.cartBoostCdSec = 10;
  // 野蠻凶砍是主動 buff（型別 'meltdown'），機率掛在 buff 上，這裡不需要常駐欄位
  // 十字軍被動（#66）
  state.defenderProcPct = 0;    // 光之盾：受擊觸發時免除的傷害 %
  state.defenderProcCdSec = 5;  // 光之盾：內部冷卻（秒）
  state.defenderAspdPct = 0;    // 光之盾：攻速 −N%（常駐，跟免傷是同一個技能的兩半）
  state.shrinkStunChance = 0;   // 退縮：自動防禦擋下時的暈眩機率
  state.shrinkStunSec = 1;
  // 詩人／舞孃被動（#68）
  state.aoeAilmentProcs = [];   // 冷笑話／驚聲尖叫／醜陋之舞：普攻觸發的全體異常
  state.aoeMagicProcs = [];     // 不諧和音：普攻觸發的全體魔法
  state.dualAilmentProcs = [];  // 陣痛之聲／眨眼之誘：普攻觸發的雙異常
  state.songMaxSpPct = 0;       // 操控樂器／練習舞蹈：最大SP +N%
  state.songAspdPct = 0;
  state.songSpawnSpeedPct = 0;
  // 流氓被動（#69）
  state.stealCoinChance = 0;    // 偷錢：基礎機率
  state.stealCoinDexMax = 0;    // DEX 99 時的額外機率
  state.stealCoinLukMax = 0;    // LUK 99 時的額外機率
  state.stealCoinPct = 10;      // 偷到的金額佔擊殺獎勵的比例
  state.stealCoinCdSec = 5;
  state.stripProcs = [];        // 卸除頭盔／盾牌／鎧甲／武器
  state.fullStrip = null;       // 所有卸除（#79）
  state.soulCollect = null;     // 狂蓄氣（#79）
  state.palmStrike = null;      // 猛虎硬派山（#79）
  state.tigerFist = null;       // 伏虎拳（#79）
  state.chainCrush = null;      // 氣絕崩擊（#79）
  state.raidProc = null;        // 潛擊
  state.intimidateProc = null;  // 脅持
  state.closeConfineProc = null;// 緊密的約束
  state.plagiarismLv = 0;       // 抄襲：可使用的最高技能等級（0＝沒學）
  /* 武僧被動（#70）。氣球體本身（state.spirits）**不在這裡歸零**——
     那是跨 tick 的資源，跟冷卻時間戳同性質；這裡歸零的只有「技能給的設定值」。 */
  state.spiritsMax = 0;         // 蓄氣：氣球體上限（＝技能等級）
  state.spiritsFromItem = false;
  state.spiritRefillSec = 5;    // 蓄氣：幾秒補 1 顆
  state.absorbSpirits = null;   // 吸氣：普攻回 SP
  state.explosionSpirits = null;// 爆氣：滿球自動啟動
  state.bladeStop = null;       // 真劍百破道：開增傷視窗
  state.tripleAttack = null;    // 六合拳：連段起點
  state.chainCombo = null;      // 連環全身掌
  state.comboFinish = null;     // 猛龍誇強
  state.steelBody = null;       // 金剛不壞
  state.investigate = null;     // 浸透勁
  state.fingerOffensive = null; // 彈指神通
  state.extremityFist = null;   // 阿修羅霸凰拳
  state.balkyoung = null;       // 發勁
  state.kiTranslation = null;   // 振氣注入（等隊伍系統）
  state.monkRegen = null;       // 運氣調息：自然回復加成
  // 賢者被動（#71）
  state.dragonMatkPct = 0;      // 龍知識：對龍族的魔法傷害 +N%
  state.freeCastAutoSpellPct = 0; // 自由施法：自動念咒機率 +N%
  state.sageAutoSpell = null;   // 自動念咒
  state.magicRod = null;        // 魔法懲罰
  state.spellBreaker = null;    // 念咒拆除
  state.dispellProc = null;     // 魔法效果解除
  state.abracadabra = null;     // 隨機技能
  state.elementConverter = null;// 肯貝特武器附魔（面板功能）
  // 鍊金術士被動（#72）
  state.pharmacyLv = 0;         // 配藥等級＝解鎖表（1 火煙瓶／2 鹽酸瓶／3 植物瓶／4 護貝藥／5~8 四屬抵抗藥水）
  state._alchemyZenyMult = 1;   // 知識藥水＋配藥 Lv9：鍊金術技能的鋅幣倍率（相乘）
  state._homunZenyMult = 1;     // 安息＋復活生命體：生命體召喚再乘一次
  // 智者被動（#76）
  state.fogWall = null;         // 薄霧牆：普攻時全體判定黑暗
  state.soulChange = null;      // 心神互換：普攻機率沉默
  state.soulBurn = null;        // 精神耗弱術：普攻機率沉默＋魔法傷害
  state.mindBreaker = null;     // 精神撼動：普攻機率降對方魔防
  state.doubleCastBonusPct = 0; // 速讀術：雙倍投擲的機率加成
  state.tarotCard = null;       // 命運的塔羅牌（#77）
  state.skillMaxHpFlat = 0;     // 信任：最大HP 固定值
  state.skillMaxSpFlat = 0;     // 超越極限／心靈超越：最大SP 固定值
  state.skillHealRecvPct = 0;   // 超越極限：受到的治癒量 %
  /* 信任的聖屬性耐性、神祐之光的惡魔種族減傷：**不要另開消費點**。
     卡片那兩桶（cardEleDmgReduce / cardRaceDmgReduce）已經有八個消費者了，
     這裡先收進來，等卡片那邊建好表再合併進去（見下面的「技能來源的減傷併桶」）。 */
  state._skillEleReduce = {};
  state._skillRaceReduce = {};
  state._skillRaceBonus = {};   // 龍知識的對龍族增傷（#71），併進 cardRaceDmgBonus
  // 雙持右手/左手傷害修正：未修練時的預設值（低於Lv1）
  state.rightHandPct = 50;
  state.leftHandPct = 30;
  dtMark('skill', '被動技能');
  {
    passiveSourceSkills().forEach(sk => {
      const lv = skillLv(sk.id);
      // buff_gate（T9 增益還原）：官方是放了才有的增益，原本的被動效果只在 buff 期間生效
      const gated = sk.type === 'buff_gate' && state.buffs.some(b => b.type === 'gate' && b.skillId === sk.id);
      // gateConfigAlways：設定值（自動念咒選的魔法）不管 buff 在不在都要算，畫面才選得到；觸發另外看 active
      if (!lv || (sk.type !== 'passive' && !gated && !sk.gateConfigAlways)) return;
      if (_dt) dtMark('skill', `${skillDisplayName(sk)} Lv${lv}`);
      const val = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
      // 取這個等級的欄位值（陣列就取第 lv-1 格，純數字就直接用，沒寫就給預設）
      const at = (k, d) => (Array.isArray(sk[k]) ? sk[k][lv - 1] : (sk[k] != null ? sk[k] : d));
      switch (sk.passiveStat) {
        case 'atkFlat': {
          // 武器限定的熟練度（單手劍／雙手劍／拳刃／鈍器／長矛）：沒拿對武器就不加
          if (!weaponReqMet(sk.requiresWeapon)) break;
          // 天使之擊：官方效果限定對惡魔/不死種族生效，改成攻擊時依目標種族判定，不再全體適用
          if (sk.id === 'al_demonbane') { state.angelicAtkBonus = Math.round(val); break; }
          state.atk += Math.round(val);
          state._atkMastery += Math.round(val);   // 熟練度加成不吃體型/屬性修正
          // 武器修理：附加固定暴擊率加成
          if (sk.critBonus) {
            const cb = Array.isArray(sk.critBonus) ? sk.critBonus[lv - 1] : sk.critBonus;
            state.critRate = Math.min(100, state.critRate + cb);
          }
          // 武器研究：附加固定HIT與鍛造成功率加成
          if (sk.hitBonus) {
            const hb = Array.isArray(sk.hitBonus) ? sk.hitBonus[lv - 1] : sk.hitBonus;
            state.hit += Math.round(hb);
          }
          if (sk.craftBonusExtra) {
            const cbe = Array.isArray(sk.craftBonusExtra) ? sk.craftBonusExtra[lv - 1] : sk.craftBonusExtra;
            state.craftBonusPct += cbe;
          }
          // 武器保有：使速度激發/凶砍持續時間延長
          if (sk.buffDurationBonusPct) {
            const bd = Array.isArray(sk.buffDurationBonusPct) ? sk.buffDurationBonusPct[lv - 1] : sk.buffDurationBonusPct;
            state.hiltBindingDurationBonus = bd / 100;
          }
          break;
        }
        case 'matkFlat': state.matk += Math.round(val); break;
        case 'maxHpMult': state.maxHp = Math.round(state.maxHp * val); break;
        case 'maxSpMult': state.maxSp = Math.round(state.maxSp * val); break;
        case 'critRate': state.critRate = Math.min(100, state.critRate + val); break;
        case 'hitFlat': {
          state.hit += Math.round(val);
          // 蒼鷹之眼：額外附帶固定ASPD加成
          if (sk.id === 'ac_vulture' && sk.aspdFlat) {
            const aspdBonus = Array.isArray(sk.aspdFlat) ? sk.aspdFlat[lv - 1] : sk.aspdFlat;
            state.passiveAspdFlat += aspdBonus;
          }
          break;
        }
        case 'fleeFlat': {
          // 殘影：轉職刺客系後改用較高的加成曲線
          let fleeVal = val;
          if (sk.id === 'tf_miss' && sk.assassinMult && state.jobId === 'assassin') {
            fleeVal = Array.isArray(sk.assassinMult) ? sk.assassinMult[lv - 1] : sk.assassinMult;
          }
          state.flee += Math.round(fleeVal);
          break;
        }
        // dexFlat 已在 recomputeDerived 開頭計算並加入 cDex，不再修改 state.stats.dex
        case 'defFlat': {
          // 天使之護：官方效果限定對惡魔/不死種族生效，改成被攻擊時依攻擊者種族判定，不再全體適用
          if (sk.id === 'al_dp') { state.divineDefBonus = Math.round(val); break; }
          // 技能給的 DEF+N 當硬防（跟裝備同性質）；state.def 之後會重新加總
          state.defHard = (state.defHard || 0) + Math.round(val);
          break;
        }
        case 'spRegen': state.spRegenMult = (state.spRegenMult || 1) * val; break;
        case 'hpRegenMult': {
          state.hpRegenMult = (state.hpRegenMult || 1) * val;
          // 快速恢復：附加HP恢復道具效果加成
          // 累加而不是覆蓋：#72 的知識藥水與藥水投擲寫的是同一個欄位
          if (sk.itemEffectBonus) state.hpItemEffectBonusPct += Array.isArray(sk.itemEffectBonus) ? sk.itemEffectBonus[lv - 1] : sk.itemEffectBonus;
          break;
        }
        case 'hpMoveRegen': state.hpMoveRegen = true; break;
        case 'berserk': state.hasBerserk = true; break;
        case 'bashStunProc': {
          state.hasBashStunProc = true;
          state.bashStunProcChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.bashStunProcSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1);
          break;
        }
        /* 騎乘術：技能敘述寫的是「生怪速度+25%」，那條在 spawnMonster() 裡看 hasRiding
           判斷（補怪間隔 3000→2250ms、清場後 500→375ms）。
           **這句以前是錯的**：spawnMonster() 實際上是直接查 `learnedSkills['kn_riding']`，
           hasRiding 寫了兩處、讀 0 處。#70 加武僧的弓身彈影時發現，
           兩個消費點都改成讀這個旗標了。
           原本這裡還有一行 state.maxMonsters = Math.max(state.maxMonsters || 1, 1)，
           取大值跟 1 比永遠等於原值，是個從來沒生效過的空動作，已移除。
           沒有改成拉高同屏怪物數是刻意的：場上每一隻怪都會攻擊玩家（gameTick 的
           怪物攻擊迴圈是 forEach 全部），而玩家普攻只打 monsters[0]，
           拉高上限對單體流是純粹挨打，會把一個獎勵技能變成懲罰。 */
        case 'riding': state.hasRiding = true; break;
        case 'cavalierBonus': {
          state.flee += Math.round(val);
          if (sk.atkBonus) { const ab = Array.isArray(sk.atkBonus) ? sk.atkBonus[lv - 1] : sk.atkBonus; state.atk += Math.round(ab); state._atkMastery += Math.round(ab); }
          if (sk.critBonus) { const cb = Array.isArray(sk.critBonus) ? sk.critBonus[lv - 1] : sk.critBonus; state.critRate = Math.min(100, state.critRate + cb); }
          break;
        }
        case 'counterAttack': state.hasCounterAttack = true; state.counterAttackChance = val; break;
        /* 領主騎士三個被動（#58）。

           `frenzyProc` 的 state 名字刻意不叫 berserk——`state.hasBerserk` 已經被
           劍士的「狂暴狀態」佔用了（HP<25% 時 DEF−55%），那是完全不同的東西。 */
        case 'frenzyProc': {
          state.hasFrenzyProc = true;
          state.frenzyChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.frenzyAtkMult = val;
          state.frenzyAspdFlat = Array.isArray(sk.aspdFlat) ? sk.aspdFlat[lv - 1] : (sk.aspdFlat || 0);
          state.frenzyDurSec = Array.isArray(sk.duration) ? sk.duration[lv - 1] : (sk.duration || 10);
          state.frenzyCdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 30);
          break;
        }
        case 'regenDoubleProc': {
          state.regenDoubleChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.regenDoubleMult = val;
          break;
        }
        // 雙劍挌擋：只有真的拿著雙手劍才算，所以武器條件在這裡就先判掉
        case 'parryingProc': {
          state.parryingChance = weaponReqMet(sk.requiresWeapon) ? val : 0;
          break;
        }
        /* 詩人／舞孃的普攻觸發被動（#68）。

           官方這幾個都是主動技（冷笑話、驚聲尖叫、不諧和音、醜陋之舞是範圍弱化／演奏技，
           陣痛之聲與眨眼之誘是 maxLv 0 的未開放技能）。使用者 2026-08-09 指定
           全部改成**普通攻擊觸發的被動**，各自帶內部冷卻。
           結構照十字刺客的 onAttackPhysAoeProc：一個技能一筆，各擲各的。 */
        case 'onAttackAoeAilment': {
          state.aoeAilmentProcs.push({
            id: sk.id, name: sk.name,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            ailment: sk.ailment,
            sec: Array.isArray(sk.ailSec) ? sk.ailSec[lv - 1] : (sk.ailSec || 1),
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5),
          });
          break;
        }
        case 'onAttackAoeMagic': {
          state.aoeMagicProcs.push({
            id: sk.id, name: sk.name,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            mult: val,
            element: sk.element || 'neutral',
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5),
          });
          break;
        }
        // 陣痛之聲／眨眼之誘：打單體，兩種異常各擲一次（可能同時中）
        case 'onAttackDualAilment': {
          state.dualAilmentProcs.push({
            id: sk.id, name: sk.name,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            ailments: sk.ailments || [],
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 0),
          });
          break;
        }
        /* 操控樂器／練習舞蹈：官方是「最大SP +N%、該武器 ATK +N、攻速 +N%」，
           舞孃那個第三欄是暴擊而不是攻速。移速照既定慣例改成生怪加速。 */
        case 'songMastery': {
          state.songMaxSpPct += val;
          if (weaponReqMet(sk.requiresWeapon)) {
            const a = Array.isArray(sk.atkFlat) ? sk.atkFlat[lv - 1] : (sk.atkFlat || 0);
            if (a) { state.atk += Math.round(a); state._atkMastery += Math.round(a); }
            const asp = Array.isArray(sk.aspdPct) ? sk.aspdPct[lv - 1] : (sk.aspdPct || 0);
            if (asp) state.songAspdPct += asp;
            const cr = Array.isArray(sk.critFlat) ? sk.critFlat[lv - 1] : (sk.critFlat || 0);
            if (cr) state.critRate = Math.min(100, state.critRate + cr);
          }
          const sp = Array.isArray(sk.spawnSpeedPct) ? sk.spawnSpeedPct[lv - 1] : (sk.spawnSpeedPct || 0);
          if (sp) state.songSpawnSpeedPct += sp;
          break;
        }
        /* 流氓的被動（#69）。九個官方主動技全部改成普攻觸發，判定寫在 tryRogueProcs()，
           這裡只負責把數字放上去。 */
        case 'snatcher': {          // 強奪：併進既有的偷竊機率，不另開欄位
          state.stealChance += val;
          break;
        }
        case 'stealCoin': {
          state.stealCoinChance += val;
          state.stealCoinDexMax = Array.isArray(sk.dexMaxBonus) ? sk.dexMaxBonus[lv - 1] : (sk.dexMaxBonus || 0);
          state.stealCoinLukMax = Array.isArray(sk.lukMaxBonus) ? sk.lukMaxBonus[lv - 1] : (sk.lukMaxBonus || 0);
          state.stealCoinPct = sk.stealPct || 10;
          state.stealCoinCdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5);
          break;
        }
        case 'stripProc': {
          state.stripProcs.push({
            id: sk.id, name: sk.name, label: sk.stripLabel || '能力',
            chance: val,
            kind: sk.stripKind, mult: Array.isArray(sk.stripMult) ? sk.stripMult[lv - 1] : sk.stripMult,
            fallbackMult: sk.stripFallbackMult,
            durSec: Array.isArray(sk.stripDuration) ? sk.stripDuration[lv - 1] : sk.stripDuration,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5),
          });
          break;
        }
        case 'fullStrip': {
          state.fullStrip = { chance: val, durSec: at('duration', 75), cdSec: at('internalCooldown', 5) };
          break;
        }
        // ---- 武術宗師（#79）----
        case 'soulCollect': {
          state.soulCollect = { chance: val, cdSec: at('internalCooldown', 5) };
          break;
        }
        case 'palmStrike': {
          state.palmStrike = {
            name: sk.name, mult: val,
            chance: at('chance', 20), stunSec: at('stunSec', 1),
            chainChance: at('chainChance', 20), cdSec: at('internalCooldown', 5),
          };
          break;
        }
        case 'tigerFist': {
          state.tigerFist = {
            name: sk.name, mult: val, cost: sk.cost || 1,
            chance: at('chance', 20), stunChance: at('stunChance', 20), stunSec: at('stunSec', 2),
            chainChance: at('chainChance', 20),
          };
          break;
        }
        case 'chainCrush': {
          state.chainCrush = {
            name: sk.name, mult: val, cost: sk.cost || 1, chance: at('chance', 20),
          };
          break;
        }
        case 'critPct': {           // 潛遁：官方是隱匿中的移速，本作改成暴擊率
          state.critRate = Math.min(100, state.critRate + val);
          break;
        }
        case 'raidProc': {
          state.raidProc = {
            name: sk.name, mult: val,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            ailChance: Array.isArray(sk.ailChance) ? sk.ailChance[lv - 1] : sk.ailChance,
            dmgTakenPct: sk.dmgTakenPct || 30,
            boostSec: sk.boostSec || 10,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10),
          };
          break;
        }
        case 'intimidateProc': {
          state.intimidateProc = {
            name: sk.name, mult: val,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5),
          };
          break;
        }
        case 'closeConfineProc': {
          state.closeConfineProc = {
            name: sk.name,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            enemyFleeCut: Array.isArray(sk.enemyFleeCut) ? sk.enemyFleeCut[lv - 1] : sk.enemyFleeCut,
            selfFlee: Array.isArray(sk.selfFlee) ? sk.selfFlee[lv - 1] : sk.selfFlee,
            durSec: Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10),
          };
          break;
        }
        /* 抄襲：官方是「記住最後一個打到你的技能」。使用者 2026-08-10 改成
           **自己挑一個攻擊技能**，等級上限就是抄襲的等級。
           挑哪一個存在 `state.plagiarismSkillId`，這裡只記上限與攻速。 */
        case 'plagiarism': {
          state.plagiarismLv = lv;
          const asp = Array.isArray(sk.aspdPct) ? sk.aspdPct[lv - 1] : (sk.aspdPct || 0);
          if (asp) state.songAspdPct += asp;
          break;
        }
        case 'shopDiscount': {      // 強制減價：併進既有的商人折扣
          state.shopDiscountMult *= Math.max(0, 1 - val / 100);
          break;
        }
        /* ---------------- 武僧的被動（#70）----------------
           官方 17 個技能全做。使用者 2026-08-10 指定除了少數例外全部被動化，
           判定分成三處：tickSpirits()（補球、爆氣、金剛不壞）、
           tryMonkProcs()（普攻觸發）、tryMonkCombo()（連段串接）。
           這裡一律只負責把數字放上去。 */
        case 'callSpirits': {
          state.spiritsMax = Math.max(state.spiritsMax, Math.round(val));
          state.spiritRefillSec = sk.refillSec || 5;
          /* 每顆氣球體 ATK +3。氣球體數量每 5 秒會變，而 recomputeDerived 每個 tick
             都會重跑，所以這裡直接讀當下的顆數就會自動跟著加減。 */
          const per = sk.atkPerSphere || 0;
          const bonus = Math.round(per * Math.min(state.spirits || 0, state.spiritsMax));
          if (bonus) { state.atk += bonus; state._atkMastery += bonus; }
          break;
        }
        case 'absorbSpirits': {
          state.absorbSpirits = {
            name: sk.name, chance: val,
            spGain: Array.isArray(sk.spGain) ? sk.spGain[lv - 1] : sk.spGain,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 3),
          };
          break;
        }
        case 'explosionSpirits': {
          state.explosionSpirits = {
            name: sk.name, critFlat: val, cost: sk.spiritCost || 5,
            durSec: Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration,
            spRegenPct: sk.spRegenPct || 0,
          };
          break;
        }
        case 'bladeStop': {
          state.bladeStop = {
            name: sk.name, dmgBonusPct: val, cost: sk.spiritCost || 1,
            durSec: Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
          };
          break;
        }
        /* 運氣調息：官方是坐著時的額外回復。併進自然回復的每 tick 量
           （跟禪心同一個位置），所以不會另開一條回血心跳。 */
        case 'spiritsRecovery': {
          state.monkRegen = {
            hpFlat: Array.isArray(sk.hpFlat) ? sk.hpFlat[lv - 1] : sk.hpFlat,
            hpPct: Array.isArray(sk.hpPct) ? sk.hpPct[lv - 1] : sk.hpPct,
            spFlat: Array.isArray(sk.spFlat) ? sk.spFlat[lv - 1] : sk.spFlat,
            spPct: Array.isArray(sk.spPct) ? sk.spPct[lv - 1] : sk.spPct,
          };
          break;
        }
        case 'tripleAttack': {
          state.tripleAttack = {
            name: sk.name, mult: val, hits: sk.hits || 3,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
          };
          break;
        }
        case 'chainCombo': {
          state.chainCombo = {
            name: sk.name, mult: val, hits: sk.hits || 4,
            knuckleHits: sk.knuckleHits || 6, knuckleMult: sk.knuckleMult || 2,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
          };
          break;
        }
        case 'comboFinish': {
          state.comboFinish = {
            name: sk.name, mult: val, cost: sk.spiritCost || 1,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
          };
          break;
        }
        case 'steelBody': {
          state.steelBody = {
            name: sk.name, cutPct: val, cost: sk.spiritCost || 5,
            durSec: Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
          };
          break;
        }
        case 'investigate': {
          state.investigate = {
            name: sk.name, mult: val, defScale: sk.defScale || 100,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
          };
          break;
        }
        case 'fingerOffensive': {
          state.fingerOffensive = {
            name: sk.name, mult: val,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
          };
          break;
        }
        case 'extremityFist': {
          state.extremityFist = {
            name: sk.name, mult: val, cost: sk.spiritCost || 5,
            spScale: sk.spScale || 100,
            flat: Array.isArray(sk.flatBonus) ? sk.flatBonus[lv - 1] : sk.flatBonus,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            /* 直發機率（方案C）：爆氣中普攻直接發動，不走前置連段。 */
            directChance: Array.isArray(sk.directChance) ? sk.directChance[lv - 1] : (sk.directChance || 20),
          };
          break;
        }
        /* 弓身彈影：官方是瞬移。位移做不了，使用者指定「比照騎乘術」——
           所以直接點亮騎乘術那個旗標，生怪加速那段在 spawnMonster() 裡本來就在跑，
           不必再開一條平行的加速管線。 */
        case 'bodyRelocation': state.hasRiding = true; break;
        case 'balkyoung': {
          state.balkyoung = {
            name: sk.name, mult: val,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            hpCost: Array.isArray(sk.hpCost) ? sk.hpCost[lv - 1] : sk.hpCost,
            stunChance: Array.isArray(sk.stunChance) ? sk.stunChance[lv - 1] : sk.stunChance,
            stunSec: Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : sk.stunSec,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10),
          };
          break;
        }
        case 'kiTranslation': {
          state.kiTranslation = {
            name: sk.name,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
          };
          break;
        }
        /* ---------------- 賢者的被動（#71）----------------
           判定分成三處：trySageProcs()（普攻觸發）、tickConverter()（肯貝特自動維持）、
           tryMagicRod()（受怪物技能攻擊時）。這裡一律只負責把數字放上去。 */
        // 進化之書：書本 ATK 與攻速。攻速併進 songAspdPct 那條技能層，不另開一層
        case 'advancedBook': {
          if (!weaponReqMet(sk.requiresWeapon)) break;
          state.atk += Math.round(val);
          state._atkMastery += Math.round(val);
          const asp = Array.isArray(sk.aspdPct) ? sk.aspdPct[lv - 1] : (sk.aspdPct || 0);
          if (asp) state.songAspdPct += asp;
          break;
        }
        /* 龍知識：官方四欄。物理與耐性併進卡片那兩桶（消費者一堆，不必新開），
           MATK 那欄在 skillBaseDamage() 接，INT 直接加。 */
        case 'dragonology': {
          /* **不可以直接寫 state.cardRaceDmgBonus** ——那個物件在這個迴圈之後才被
             `= {}` 重建（卡片那一段），寫進去會被整個蓋掉。用暫存桶，
             跟 `_skillRaceReduce` 同一個手法，在卡片那段之後才併進去。
             INT 那欄用既有的 `sk.intBonus` 掛鉤（recomputeDerived 開頭那個素質迴圈），
             那裡才記得到帳，角色分頁才看得到「這 +3 是龍知識給的」。 */
          state._skillRaceBonus.dragon = (state._skillRaceBonus.dragon || 0) + val / 100;
          state._skillRaceReduce.dragon = (state._skillRaceReduce.dragon || 0) + val / 100;
          state.dragonMatkPct += Array.isArray(sk.matkPct) ? sk.matkPct[lv - 1] : (sk.matkPct || 0);
          break;
        }
        case 'freeCast': {
          state.freeCastAutoSpellPct += val;
          const asp = Array.isArray(sk.aspdPct) ? sk.aspdPct[lv - 1] : (sk.aspdPct || 0);
          if (asp) state.songAspdPct += asp;
          break;
        }
        case 'sageAutoSpell': {
          state.sageAutoSpell = {
            name: sk.name, chance: val, lv, active: sk.type !== 'buff_gate' || gated,
            spCostPct: sk.spCostPct || 67,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 3),
          };
          break;
        }
        case 'magicRod': {
          state.magicRod = {
            name: sk.name, chance: val,
            spGain: Array.isArray(sk.spGain) ? sk.spGain[lv - 1] : sk.spGain,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
          };
          break;
        }
        case 'spellBreaker': {
          state.spellBreaker = {
            name: sk.name, chance: val, hpPct: sk.hpPct || 2,
            spGain: Array.isArray(sk.spGain) ? sk.spGain[lv - 1] : sk.spGain,
            stunSec: Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1),
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
          };
          break;
        }
        case 'dispellProc': {
          state.dispellProc = {
            name: sk.name, successPct: val,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
            costItems: sk.costItems || [], costQty: sk.costQty || 1,
          };
          break;
        }
        case 'abracadabra': {
          state.abracadabra = {
            name: sk.name, castLv: Math.round(val),
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown,
            costItems: sk.costItems || [], costQty: sk.costQty || 2,
          };
          break;
        }
        case 'elementConverter': {
          state.elementConverter = {
            name: sk.name,
            durSec: Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration,
            goldFallback: sk.goldFallback || 0,
          };
          break;
        }
        /* ---------------- 鍊金術士的被動（#72）----------------
           這個職業的技能幾乎全部要花鋅幣，所以三個被動都在做同一件事：把價錢壓下來。
           折扣本身**不在這裡寫進 zenyCostReductionPct**——那張表在這個迴圈之前就被
           `= {}` 重建了，而且 castSkill 是按技能 id 查的，要等所有被動都掃完才算得出來。
           先累加到暫存欄位，迴圈之後再一次寫進去。 */
        case 'learningPotion': {
          // 藥效那半併進既有的 hpItemEffectBonusPct（快速恢復在用同一個欄位）
          state.hpItemEffectBonusPct = (state.hpItemEffectBonusPct || 0) + val;
          state._alchemyZenyMult *= 1 - (Array.isArray(sk.zenyCut) ? sk.zenyCut[lv - 1] : (sk.zenyCut || 0)) / 100;
          break;
        }
        case 'pharmacy': {
          state.pharmacyLv = Math.max(state.pharmacyLv, lv);
          state._alchemyZenyMult *= 1 - val / 100;   // Lv9 起 −30%
          break;
        }
        /* 藥水投擲與纖細藥水投擲（#78）都是「喝藥回復量」，**取大值不相加**——
           相加會得到 110%+150% 這種官方任何一級都沒有的數字。
           快速恢復那條走 hpItemEffectBonusPct 的另一個入口，不受影響。 */
        case 'potionPitcher': {
          state._pitcherPct = Math.max(state._pitcherPct || 0, val);
          state._pitcherSharePct = Math.max(state._pitcherSharePct || 0, sk.allySharePct || 0);
          break;
        }
        case 'homunDiscount': {
          state._homunZenyMult *= 1 - val / 100;
          break;
        }
        case 'bioethics': break;   // 官方就寫「沒有任何效能」，只是技能樹的起頭
        /* 十字軍兩個被動（#66）。 */
        /* 光之盾：官方是主動 buff、只擋遠距離物理（−20%~−80%）＋攻速懲罰。
           本作怪物沒有遠近之分，照抄就是全域減傷 80%；使用者指定改成被動、免傷砍半到 10%~40%、
           攻速懲罰照官方保留。盾牌條件在這裡就判掉——跟雙劍挌擋同一個寫法，
           沒拿盾時兩個欄位都留 0，攻速與減傷自動回到沒點技能的狀態。 */
        case 'defenderPassive': {
          if (!equipReqMet(sk.requiresEquip)) break;
          state.defenderProcPct += val;
          state.defenderProcCdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5);
          state.defenderAspdPct += Array.isArray(sk.aspdPenalty) ? sk.aspdPenalty[lv - 1] : (sk.aspdPenalty || 0);
          break;
        }
        /* 信任：最大HP 固定值 +200~2000、聖屬性耐性 +5%~50%。
           HP 加在這裡（卡片的 %HP 加成在後面才乘），耐性收進暫存桶等下併進卡片那桶。 */
        /* 退縮：官方是「自動防禦成功時 50% 機率暈眩對方」的開關技能。
           判定寫在 tryShrinkStun()，這裡只負責把數字放上去。 */
        case 'shrinkStun': {
          state.shrinkStunChance = val;
          state.shrinkStunSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1);
          break;
        }
        /* 進階終極初學者的超越極限／心靈超越：固定 ATK（熟練度，不吃體型屬性修正）或 MATK、MHP、MSP、治癒量 */
        case 'nvLimitBreak': {
          const at = k => (Array.isArray(sk[k]) ? sk[k][lv - 1] : sk[k]) || 0;
          state.atk += at('atkFlat');
          state._atkMastery += at('atkFlat');
          state.matk += at('matkFlat');
          state.skillMaxHpFlat += at('hpFlat');
          state.skillMaxSpFlat += at('spFlat');
          state.healBonusPct += at('healPct');
          state.skillHealRecvPct += at('healRecvPct');
          break;
        }
        case 'trustPassive': {
          state.skillMaxHpFlat += Math.round(val);
          const hr = Array.isArray(sk.holyResist) ? sk.holyResist[lv - 1] : (sk.holyResist || 0);
          if (hr) state._skillEleReduce.holy = (state._skillEleReduce.holy || 0) + hr / 100;
          break;
        }
        /* 智者（#76）的四個普攻觸發被動。全部只在這裡放數字，判定在 tryProfessorProcs()。
           內部冷卻共用 `state.songProcReadyAt` 那張表（詩人開的，流氓、賢者都在用），
           不另開一份計時器。 */
        case 'fogWall': {
          state.fogWall = { chance: val, sec: at('ailSec', 2), cdSec: at('internalCooldown', 10) };
          break;
        }
        case 'soulChange': {
          state.soulChange = { chance: val, sec: at('ailSec', 1), cdSec: at('internalCooldown', 5) };
          break;
        }
        case 'soulBurn': {
          state.soulBurn = {
            chance: val, sec: at('ailSec', 1), dmgMult: at('dmgMult', 1),
            element: sk.element || 'ghost', cdSec: at('internalCooldown', 10),
          };
          break;
        }
        case 'mindBreaker': {
          state.mindBreaker = {
            chance: val, cut: at('mdefCut', 0),
            durSec: at('duration', 10), cdSec: at('internalCooldown', 10),
          };
          break;
        }
        // 速讀術：本身沒有效果，只是把雙倍投擲的機率往上加（見 tryDoubleCast）
        case 'memorize': { state.doubleCastBonusPct += val; break; }
        // 命運的塔羅牌（#77）：普攻觸發，效果表見 TAROT_CARDS
        case 'tarotCard': {
          state.tarotCard = { chance: val, cdSec: at('internalCooldown', 10) };
          break;
        }
        /* 傷害增壓與巧打（#58 二版）：普攻命中後機率追加一段傷害＋異常狀態。
           兩個技能共用這個型別，各自一筆設定、各自一組內部冷卻，
           所以同時點滿也是各擲各的、不會互相排擠。 */
        case 'onAttackStrikeProc': {
          if (!weaponReqMet(sk.requiresWeapon)) break;
          state.onAttackStrikes.push({
            id: sk.id,
            name: sk.name,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            mult: val,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5),
            inflict: sk.inflict || null,
            lv,
          });
          break;
        }
        /* 十字刺客三個被動（#59）。 */
        // 高階拳刃修練：官方是「以拳刃攻擊時物理傷害 +12~20%」，所以是傷害%不是 ATK 固定值，
        // 而且普攻與物理技能都算——套在 weaponChainDamage() 的尾端，兩邊自動一致
        case 'physDmgPct': {
          if (!weaponReqMet(sk.requiresWeapon)) break;
          state.physDmgPct += val;
          break;
        }
        /* 致命塗毒：官方是主動 buff、消耗毒藥瓶×1。使用者改成**被動**——
           打到中毒的敵人時觸發，身上要有毒藥瓶但**不消耗**（瓶子當門票不當彈藥）。 */
        case 'edpProc': {
          state.hasEdpProc = true;
          state.edpWeaponMult = val;
          state.edpPoisonMult = Array.isArray(sk.poisonDmgMult) ? sk.poisonDmgMult[lv - 1] : (sk.poisonDmgMult || 2);
          state.edpDurSec = Array.isArray(sk.duration) ? sk.duration[lv - 1] : (sk.duration || 10);
          state.edpCdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 30);
          break;
        }
        /* 黑暗瞬間：官方是主動範圍技，使用者改成普攻觸發的被動。
           結構照 onAttackStrikeProc（一個技能一筆＋各自的內部冷卻），差別是打全場不是打單體。 */
        case 'onAttackPhysAoeProc': {
          if (!weaponReqMet(sk.requiresWeapon)) break;
          state.physAoeStrikes.push({
            id: sk.id,
            name: sk.name,
            chance: Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance,
            mult: val,
            cdSec: Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 0),
            inflict: sk.inflict || null,
            element: sk.element || 'neutral',
            lv,
          });
          break;
        }
        /* 神匠三個被動（#60）。 */
        // 武器精煉：官方是「自己也能精煉，JOB50 後每級 +0.5%」。本作本來就是自己按精煉，
        // 那半邊的價值天生沒有，所以只留成功率加成——使用者指定 Lv10 給 +10%
        case 'refineBonus': { state.refineBonusPct += val; break; }
        /* 手推車加速：官方是移速 +20% 的主動 buff。本作沒有移動，比照騎乘術與月夜貓
           改成**生怪加速**，並照使用者指定做成「自己會續」的被動：60 秒持續、10 秒冷卻。 */
        case 'cartBoost': {
          state.hasCartBoost = true;
          state.cartBoostMult = val;
          state.cartBoostDurSec = Array.isArray(sk.duration) ? sk.duration[lv - 1] : (sk.duration || 60);
          state.cartBoostCdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
          break;
        }
        /* 高等巫師三個被動（#63）。 */
        /* 咖般塔音：官方是「消耗兩種魔力礦石，消除地面效果」。
           本作的地面效果全是玩家自己放的、怪物又沒有地面技能（#36 已列永久 N/A），
           等於**沒有可以作用的對象**。使用者改成「帶著兩種礦石時，普攻機率全體暈眩」——
           礦石從消耗品變成門票，跟致命塗毒的毒藥瓶同一個形狀。 */
        case 'ganbanteinProc': {
          state.hasGanbantein = true;
          state.ganbanteinChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.ganbanteinStunMin = sk.stunSecMin || 1;
          state.ganbanteinStunMax = sk.stunSecMax || 2;
          state.ganbanteinCdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
          break;
        }
        // 魔擊術：官方是主動的「拿 MATK 當數值、走物理傷害流程」，使用者改成普攻觸發的被動
        case 'magicCrasherProc': {
          state.hasMagicCrasher = true;
          state.magicCrasherChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.magicCrasherMult = val;
          state.magicCrasherCdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5);
          break;
        }
        /* 吸魂術：最大SP +2~20% ＋ 擊殺回 SP。
           官方的回復量是「依對方等級 × 110~245%」而且限單體技能／普攻擊殺，
           使用者改成固定 5~50 SP、不分擊殺方式——`killMonster()` 不知道是誰打死的，
           要傳「擊殺來源」得動到十幾個呼叫點，代價跟收益不成比例。 */
        case 'soulDrain': {
          state.maxSp = Math.round(state.maxSp * val);
          state.spOnKillFlat += Array.isArray(sk.spOnKill) ? sk.spOnKill[lv - 1] : (sk.spOnKill || 0);
          break;
        }
        /* 高階祭司兩個被動（#64）。 */
        // 魔力減免：技能 SP 消耗 −4~20%。資料寫正值，這裡轉成負的接進 skillSpCost()
        case 'skillSpCostReduce': {
          state.skillSpCostPct -= val;
          break;
        }
        /* 冥想：最大SP +1~10%、SP 自然恢復 +3~30%、治癒術恢復量 +2~20%。
           三件事一個被動包辦，所以不共用 maxSpMult/zenRecovery，自己一個 case。 */
        case 'meditatio': {
          state.maxSp = Math.round(state.maxSp * (1 + val / 100));
          /* **不要寫進 `state.spRegenPct`** ——那個名字看起來對，但沒有任何地方讀它
             （自然回復讀的是 `cardSpRegenPct`），寫進去就是第五次「推了沒人讀」。
             這裡開一個自己的鍵，消費端在 tickRegen() 一起接。 */
          state.skillSpRegenPct += Array.isArray(sk.spRegenPct) ? sk.spRegenPct[lv - 1] : (sk.spRegenPct || 0);
          state.healBonusPct += Array.isArray(sk.healPct) ? sk.healPct[lv - 1] : (sk.healPct || 0);
          break;
        }
        case 'spearCounterProc': {
          state.hasSpearCounterProc = true;
          state.spearCounterChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.spearCounterMult = val;
          state.spearCounterStunSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 2);
          state.spearCounterCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
          break;
        }
        case 'spearBoomerangProc': {
          state.hasSpearBoomerangProc = true;
          state.spearBoomerangMult = val;
          state.spearBoomerangCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5);
          break;
        }
        case 'chargeRandomProc': {
          state.hasChargeRandomProc = true;
          state.chargeRandomMult = val;
          state.chargeRandomCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5);
          break;
        }
        case 'steal': state.stealChance = val; break;
        case 'doubleAttack': {
          // 二刀連擊：額外附帶永久命中加成
          if (sk.hitBonus) {
            const hb = Array.isArray(sk.hitBonus) ? sk.hitBonus[lv - 1] : sk.hitBonus;
            state.hit += Math.round(hb);
          }
          break;
        }
        case 'sandmanProc': {
          state.hasSandmanProc = true;
          state.sandmanProcChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.sandmanHitDebuff = Array.isArray(sk.hitDebuff) ? sk.hitDebuff[lv - 1] : sk.hitDebuff;
          state.sandmanDebuffDuration = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
          break;
        }
        case 'backslideDodge': {
          state.hasBackslideDodge = true;
          state.backslideDodgeChance = Array.isArray(sk.dodgeChance) ? sk.dodgeChance[lv - 1] : sk.dodgeChance;
          break;
        }
        case 'rightHandPct': state.rightHandPct = val; break;
        case 'leftHandPct': state.leftHandPct = val; break;
        case 'poisonReact': {
          state.hasPoisonReact = true;
          state.poisonReactMult = val;
          state.poisonReactCooldownSec = sk.internalCooldown || 10;
          break;
        }
        case 'venomdustProc': {
          state.hasVenomdustProc = true;
          state.venomdustDmgPct = val;
          state.venomdustCooldownSec = sk.internalCooldown || 10;
          break;
        }
        case 'venominfusionProc': {
          state.hasVenominfusionProc = true;
          state.venominfusionDmgMult = val;
          state.venominfusionProcChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.venominfusionCooldownSec = sk.internalCooldown || 10;
          break;
        }
        case 'sonicblowBoost': state.hasSonicblowBoost = true; break;
        case 'falconFlatBonus': state.falconFlatBonus = val; break;
        case 'animalDamageFlat': state.animalDamageFlat = val; break;
        case 'trapCdReduction': state.trapCdReductionSec = val; break;
        case 'trapChanceBonus': state.trapChanceBonusPct = val; break;
        case 'huntingMastery': break;
        case 'falconLoot': state.passiveDropPct = (state.passiveDropPct || 0) + val; break;   // 馴鷹術：獵鷹撿拾
        case 'trapLoot': state.trapLootPct = val; break;   // 陷阱探查：被動陷阱打死的怪掉寶率
        case 'discount': state.shopDiscountMult = val; break;
        case 'overcharge': state.shopOverchargeMult = val; break;
        case 'autoCartItem': {
          state.hasAutoCartItem = true;
          state.cartItemIntervalSec = Array.isArray(sk.intervalSec) ? sk.intervalSec[lv - 1] : sk.intervalSec;
          state.cartItemPool = Array.isArray(sk.itemPools) ? sk.itemPools[lv - 1] : ['carrot'];
          break;
        }
        case 'cartDmgBonus': state.cartDmgBonusMult = val; break;
        case 'vending': break; // 露天商店不影響數值，只決定能擺幾種（vendSlots）
        case 'craftBonus': state.craftBonusPct += val; break;
        case 'weaponCraft': {
          if (sk.craftCategory) state.unlockedCraftCategories.push(sk.craftCategory);
          break;
        }
        case 'materialCraft': {
          if (sk.craftCategory) state.unlockedMaterialCrafts.push(sk.craftCategory);
          break;
        }
        case 'fireResist': {
          state.fireResistPct = val;
          if (sk.neutralResistMult) {
            const nv = Array.isArray(sk.neutralResistMult) ? sk.neutralResistMult[lv - 1] : sk.neutralResistMult;
            state.neutralResistPct = nv;
          }
          break;
        }
        case 'findingoreProc': {
          state.hasFindingOreProc = true;
          state.findingOreChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          break;
        }
        case 'greedProc': {
          state.hasGreedProc = true;
          state.greedChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          break;
        }
        case 'hammerfallProc': {
          state.hasHammerfallProc = true;
          state.hammerfallSingleChance = Array.isArray(sk.singleStunChance) ? sk.singleStunChance[lv - 1] : sk.singleStunChance;
          state.hammerfallAoeChance = Array.isArray(sk.aoeStunChance) ? sk.aoeStunChance[lv - 1] : sk.aoeStunChance;
          state.hammerfallStunSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1);
          break;
        }
        case 'zenyCostReduction': {
          // 詭計的商術：金錢攻擊與手推車終結技（神工匠已實裝，2026-11-12 接上）
          state.zenyCostReductionPct['mc_mammonite'] = val;
          state.zenyCostReductionPct['ws_carttermination'] = val;
          break;
        }
        case 'onHitStunProc': {
          state.hasOnHitStunProc = true;
          state.onHitStunChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.onHitStunSec = sk.stunSec || 0.5;
          state.onHitStunCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
          break;
        }
        case 'zenRecovery': {
          state.zenSpFlatBonus = val;
          if (sk.spPctBonus) state.zenSpPctBonus = Array.isArray(sk.spPctBonus) ? sk.spPctBonus[lv - 1] : sk.spPctBonus;
          if (sk.itemEffectBonus) state.spItemEffectBonusPct = Array.isArray(sk.itemEffectBonus) ? sk.itemEffectBonus[lv - 1] : sk.itemEffectBonus;
          break;
        }
        case 'energyCoatUnlock': {
          state.hasEnergyCoatUnlock = true;
          state.energyCoatDmgReductionPct = Array.isArray(sk.dmgReductionPct) ? sk.dmgReductionPct[lv - 1] : sk.dmgReductionPct;
          state.energyCoatSpCostPct = Array.isArray(sk.spCostPct) ? sk.spCostPct[lv - 1] : sk.spCostPct;
          break;
        }
        case 'aspdFlat': {
          state.passiveAspdFlat += val;
          break;
        }
        case 'angelusProc': {
          state.hasAngelusProc = true;
          state.angelusCooldownSec = sk.angelusCooldownSec || 10;
          break;
        }
        /* 沉默之術（#95）：官方是主動的單體沉默，使用者指定改成普攻機率觸發的被動。
           冷卻是「這個被動自己的」內部冷卻，不佔技能冷卻表。 */
        case 'onAttackSilenceProc': {
          state.hasAttackSilenceProc = true;
          state.attackSilenceChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.attackSilenceCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
          state.attackSilenceSec = sk.silenceSec || 8;
          break;
        }
        case 'onDeathRevive2': {
          state.hasAutoRevive2 = true;
          state.autoRevive2HpPct = Array.isArray(sk.revivePct) ? sk.revivePct[lv - 1] : sk.revivePct;
          state.autoRevive2CooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : sk.internalCooldown;
          break;
        }
        case 'onHitAoeProc': {
          state.hasOnHitAoeProc = true;
          state.onHitAoeProcChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.onHitAoeProcMult = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
          state.onHitAoeProcElement = sk.element || 'none';
          state.onHitAoeProcCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5);
          break;
        }
        case 'onAttackAoeProc': {
          state.hasOnAttackAoeProc = true;
          state.onAttackAoeProcChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          // 火柱攻擊在本作做成被動（普攻機率觸發），不走 castSkill，
          // 所以卡片的 skillDmg_wz_firepillar 要在這裡自己套上去
          {
            const fpBonus = 1 + getCardBonus('skillDmg_' + sk.id) / 100;
            state.onAttackAoeFlatDmg = Math.round((Array.isArray(sk.flatDmg) ? sk.flatDmg[lv - 1] : (sk.flatDmg || 0)) * fpBonus);
            state.onAttackAoeMult = (Array.isArray(sk.mult) ? sk.mult[lv - 1] : (sk.mult || 0)) * fpBonus;
          }
          state.onAttackAoeElement = sk.element || 'none';
          state.onAttackAoeCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 5);
          break;
        }
        case 'autoShield': {
          state.hasAutoShield = true;
          state.autoShieldCapacity = Array.isArray(sk.shieldCapacityFlat) ? sk.shieldCapacityFlat[lv - 1] : sk.shieldCapacityFlat;
          state.autoShieldCharges = Array.isArray(sk.shieldCharges) ? sk.shieldCharges[lv - 1] : sk.shieldCharges;
          state.autoShieldCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 20);
          break;
        }
        case 'onHitAoeStunProc': {
          state.hasOnHitAoeStunProc = true;
          state.onHitAoeStunChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.onHitAoeStunMult = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
          state.onHitAoeStunElement = sk.element || 'none';
          state.onHitAoeStunStunChance = Array.isArray(sk.stunChance) ? sk.stunChance[lv - 1] : (sk.stunChance || 0);
          state.onHitAoeStunStunSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1);
          state.onHitAoeStunCooldownSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
          break;
        }
        case 'onHitStunProc2': {
          state.hasOnHitStunProc2 = true;
          state.onHitStunChance2 = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
          state.onHitStunSec2 = sk.stunSec ? (Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : sk.stunSec) : 0.5;
          state.onHitStunCooldownSec2 = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
          break;
        }
      }
    });
  }

  // 卡片加成 — 固定值（僅影響衍生數值，不修改 base stats 避免累加）
  // 裝備與卡片的 ATK 算「裝備攻擊力」，跟武器本體同一桶，會吃體型與屬性修正
  dtMark('flat');
  const gearAtk = getCardBonus('atk') + equippedStatBonus('atk');
  state.atk += gearAtk;
  state._atkWeapon += gearAtk;
  const matkBuffFlat = buffMult('matkflat').flatBonus;   // 盾咒、靈感（三轉）
  state.matk += getCardBonus('matk') + equippedStatBonus('matk') + matkBuffFlat;
  state.matkMin += getCardBonus('matk') + equippedStatBonus('matk') + matkBuffFlat;
  state.matkMax += getCardBonus('matk') + equippedStatBonus('matk') + matkBuffFlat;
  // 卡片的 DEF+N 是裝備類加成，歸到硬防
  state.defHard += getCardBonus('def');
  /* 戰鼓震天（#68）：ATK 與 DEF 的固定值。ATK 進**熟練度那一桶**——
     官方寫的是固定值加成，跟武器 ATK 不同，不該吃體型/屬性/武器浮動（#12 的分桶規則）。 */
  {
    const atkB = buffMult('atkflat').flatBonus, defB = buffMult('defflat').flatBonus;
    if (atkB) { state.atk += Math.round(atkB); state._atkMastery = (state._atkMastery || 0) + Math.round(atkB); }
    if (defB) state.defHard += Math.round(defB);
  }
  state.def = state.defHard + state.defSoft;
  // MDEF 同理歸到硬魔防。可以是負的（迪塔勒泰晤勒斯：免疫冰凍的代價是 MDEF−20）
  state.mdefHard += getCardBonus('mdef') + equippedStatBonus('mdef') + buffMult('mdefflat').flatBonus;   // 霸體 MDEF +lv
  state.mdef = state.mdefHard + state.mdefSoft;
  state.hit += getCardBonus('hit') + equippedStatBonus('hit');
  state.flee += getCardBonus('flee') + equippedStatBonus('flee');
  state.critRate = Math.min(100, state.critRate + getCardBonus('critRate') + equippedStatBonus('critRate'));
  // 吹口哨（#68）的完全迴避走 buff，tickBuffs 每次都會重算，過期自動還原
  state.perfectDodge += getCardBonus('perfectDodge') + equippedStatBonus('perfectDodge')
    + buffMult('perfectdodge').flatBonus;
  // 信任（#66）跟卡片的固定值 HP 走同一行——後面那道 %HP 加成兩者一起吃，官方也是這個順序
  state.maxHp += getCardBonus('hp') + equippedStatBonus('hp') + (state.skillMaxHpFlat || 0);
  state.maxSp += getCardBonus('sp') + equippedStatBonus('sp') + (state.skillMaxSpFlat || 0);
  dtMark('song', '操控樂器／練習舞蹈');
  // 操控樂器／練習舞蹈（#68）的最大SP +N%（被動，跟下面的 buff 版分開算）
  if (state.songMaxSpPct) state.maxSp = Math.round(state.maxSp * (1 + state.songMaxSpPct / 100));
  /* 伊登的蘋果／為您服務（#68）的最大HP・最大SP 百分比。
     放在固定值之後、卡片的 %HP 之前；tickBuffs 每次都會重算，所以 buff 過期會自己還原。 */
  {
    dtMark('buffhp');
    const hpB = buffMult('maxhppct').flatBonus, spB = buffMult('maxsppct').flatBonus;
    if (hpB) state.maxHp = Math.max(1, Math.round(state.maxHp * (1 + hpB / 100)));
    if (spB) state.maxSp = Math.max(0, Math.round(state.maxSp * (1 + spB / 100)));
    // 天使之障壁（#97）的最大HP 固定值。百分比之後才加，官方就是這個順序
    const hpFlat = buffMult('maxhpflat').flatBonus;
    if (hpFlat) state.maxHp = Math.max(1, state.maxHp + hpFlat);
  }

  /* perJobLv10_<目標>（#17）：官方「增加與自身 JOB 等級十位數相同的數值」
     （伊夫利特卡片的 ATK／CRI／HIT）。轉職會把 jobLevel 打回 1，所以這個加成
     在轉職當下會歸零再長回來——官方就是這個行為，不特別補償。
     放在這裡是因為要等 ATK/HIT/CRI 三個衍生值都算完才加得上去。 */
  {
    dtMark('joblv');
    const tens = Math.floor((state.jobLevel || 1) / 10);
    if (tens > 0) {
      const per = n => getCardBonus('perJobLv10_' + n) * tens;
      const a = per('atk');
      if (a) { state.atk += a; state._atkWeapon += a; }
      state.hit += per('hit');
      state.critRate = Math.min(100, state.critRate + per('critRate'));
    }
  }

  // 卡片加成 — 百分比（負值也要吃，塔奧群卡那種有取捨的卡才成立）
  dtMark('pct');
  const hpPctBonus = getCardBonus('hpPct') / 100;
  if (hpPctBonus !== 0) {
    state.maxHp = Math.max(1, Math.round(state.maxHp * (1 + hpPctBonus)));
  }
  if (state.npcHpMult > 1) state.maxHp = Math.round(state.maxHp * state.npcHpMult);   // 只有練習賽的新兵有（js/gvg.js）
  const spPctBonus = getCardBonus('spPct') / 100;
  if (spPctBonus !== 0) {
    state.maxSp = Math.max(1, Math.round(state.maxSp * (1 + spPctBonus)));
  }
  /* MATK +N%（#55 卡片、#63 魔力增幅的 buff）：乘在所有 MATK 來源加完之後，
     min/max/平均三個都要跟著動。

     **卡片與 buff 走同一行**是刻意的：本作已經因為「推了卻沒人讀」踩過四次
     （#24 buff_flee、#58 buff_def、#61 的 VIT flat buff…），
     新開一個 buff 型別時就把消費端跟既有的加成合在一起，少一個分岔就少一次。
     tickBuffs() 每個 tick 都會呼叫 recomputeDerived()，所以到期會自動還原。 */
  /* ATK +N%。跟 matkPct 對稱，乘在所有 ATK 來源加完之後。
     **三個桶子要一起乘**：普攻的傷害鏈是分開讀 _atkWeapon / _atkStatus / _atkMastery 的
     （官方的體型與屬性修正只作用在武器 ATK 上），只乘 state.atk 的話普攻完全吃不到。 */
  const atkPctBonus = getCardBonus('atkPct') / 100;
  if (atkPctBonus !== 0) {
    const m = 1 + atkPctBonus;
    state._atkWeapon = Math.round(state._atkWeapon * m);
    state._mainHandAtk = Math.round((state._mainHandAtk || 0) * m);
    state._offHandAtk = Math.round((state._offHandAtk || 0) * m);
    state._atkStatus = Math.round(state._atkStatus * m);
    state._atkMastery = Math.round(state._atkMastery * m);
    state.atk = state._atkStatus + state._atkWeapon + state._atkMastery;
  }
  // 固定 MATK 的 buff（神威祈福、火元素領域）：以前推了沒人讀
  dtMark('matkbuff');
  { const mf = buffMult('matk').flatBonus; if (mf) { state.matkMin += mf; state.matkMax += mf; state.matk = Math.round((state.matkMin + state.matkMax) / 2); } }
  dtMark('pct');
  const matkPctBonus = getCardBonus('matkPct') / 100;
  const matkBuffMult = buffMult('matk').mult;
  if (matkPctBonus !== 0 || matkBuffMult !== 1) {
    const m = (1 + matkPctBonus) * matkBuffMult;
    state.matkMin = Math.max(0, Math.round(state.matkMin * m));
    state.matkMax = Math.max(0, Math.round(state.matkMax * m));
    state.matk = Math.round((state.matkMin + state.matkMax) / 2);
  }
  // 塔奧群卡片：MaxHP 翻倍但固定防減半。放在所有 DEF 來源加完之後才乘。
  const defPctBonus = getCardBonus('defPct') / 100;
  if (defPctBonus !== 0) {
    state.defHard = Math.max(0, Math.round(state.defHard * (1 + defPctBonus)));
    state.defSoft = Math.max(0, Math.round(state.defSoft * (1 + defPctBonus)));
  }
  state.def = state.defHard + state.defSoft;
  // MDEF ±%（塔奧群卡片系列）：同樣在所有 MDEF 來源加完之後才乘
  const mdefPctBonus = getCardBonus('mdefPct') / 100;
  if (mdefPctBonus !== 0) {
    state.mdefHard = Math.max(0, Math.round(state.mdefHard * (1 + mdefPctBonus)));
    state.mdefSoft = Math.max(0, Math.round(state.mdefSoft * (1 + mdefPctBonus)));
    state.mdef = state.mdefHard + state.mdefSoft;
  }
  state.cardNoGemStone = getCardBonus('noGemStone') > 0;

  /* 戰鬥迴圈每次揮擊都會用到的卡片數值，先在這裡收斂成純量，
     免得每一擊都去掃一遍所有插槽的卡片 */
  // 女神之吻（#68）的暴擊傷害併進這一格：三個消費點（普攻、單體技、範圍技）一次接滿
  state.cardCritDmgPct = getCardBonus('critDmgPct') + buffMult('critdmg').flatBonus;
  state.cardBossDmgPct = getCardBonus('bossDmgPct');
  state.cardAllTargetDmgPct = getCardBonus('allTargetDmgPct');
  state.cardRangedDmgPct = getCardBonus('rangedDmgPct');
  state.cardMeleeDmgPct = getCardBonus('meleeDmgPct');   // 近距離物理傷害（bShortAtkRate，5d）
  state.cardIgnoreSizePenalty = getCardBonus('ignoreSizePenalty') > 0;
  /* 破甲短錐／魔劍士 達納托斯的記憶卡片（rAthena bDefRatioAtkClass，使用者 2026-11-08 提供的 RO 公式）：
     ① 敵人的後段 DEF（硬防，(4000+DEF)/(4000+10×DEF) 那段）與前段 DEF（軟防的固定減算）都視為 0
     ② 敵人原本的後段 DEF ÷ 2 轉成卡裝 ATK，不吃體型修正 */
  state.cardDefRatioAtk = getCardBonus('defRatioAtk') > 0;
  state.cardSplashAttack = getCardBonus('splashAttack') > 0;   // 巴風特卡片（#136）：普攻濺射
  state.cardBossDmgTakenPct = getCardBonus('bossDmgTakenPct');
  state.cardNormalDmgTakenPct = getCardBonus('normalDmgTakenPct');
  state.cardSpCostPct = getCardBonus('spCostPct');
  state.cardRangedCritRate = getCardBonus('rangedCritRate');
  /* 靈氣劍（#58）：buff 在身上時每次攻擊附加固定傷害。
     收斂成純量給 raceFlatBonus() 用，免得每一擊都去掃一遍 buff 陣列。 */
  state.auraBladeFlat = buffMult('auraflat').flatBonus;
  // 卡片反射（#17）：受到近距離物理攻擊時把 N% 傷害彈回去
  state.cardReflectPct = getCardBonus('reflectPct');
  /* 魔法反射（#17）：跟物理反射是兩回事。官方蟻后卡片是「把法術原樣彈回去」——
     成功時**玩家完全不受傷**，怪物吃下整發，所以這裡存的是機率不是比例。 */
  state.cardMagicReflectChance = Math.min(100, getCardBonus('magicReflectChance'));
  /* 黃金蟲卡片：怪物技能完全免疫（傷害與隊友的增益/狀態技能一起擋）。 */
  state.cardMonSkillImmune = getCardBonus('monSkillImmune') > 0;
  /* 鎧甲屬性（#17）：幽靈波利＝念、天使波利＝聖、巫婆＝暗。
     用 `armorEle_<屬性>` 一族的數字鍵而不是單一字串鍵——加成表是「同名相加」的
     數字表（mergeBonus），塞字串進去會壞掉。
     同時插了兩張時照 ARMOR_ELEMENT_PRIORITY 取一張：官方兩件鎧甲本來就不能同時穿，
     本作的卡片卻能插在不同部位，所以得有個決定性的規則而不是看誰先被掃到。 */
  state.playerElement = 'none';
  for (const e of ARMOR_ELEMENT_PRIORITY) {
    if (getCardBonus('armorEle_' + e) > 0) { state.playerElement = e; break; }
  }
  // 攻擊屬性（atkEle_<屬性>，rAthena bAtkEle）：武器本身沒有屬性時才套，箭矢與附魔照樣蓋過
  state.cardAtkElement = null;
  for (const e of ARMOR_ELEMENT_PRIORITY) {
    if (getCardBonus('atkEle_' + e) > 0) { state.cardAtkElement = e; break; }
  }
  /* 聖之祈福（#95）的防禦屬性附加**蓋過卡片**——限時的東西壓過常駐的，
     不然穿著屬性防具時放這招會完全沒感覺。 */
  {
    const ea = (state.buffs || []).find(b => b.type === 'elearmor');
    if (ea && ea.element) state.playerElement = ea.element;
  }
  // 生怪加速（#55，月夜貓）：跟騎乘術同一個維度，在 spawnMonster() 生效
  state.cardSpawnSpeedPct = getCardBonus('spawnSpeedPct');
  // 無視魔法防禦力（#17）：貝思波只對 BOSS，亡靈巫師對全部。在 defOf() 生效
  state.cardMdefIgnorePct = getCardBonus('mdefIgnorePct');
  state.cardDefIgnorePct = getCardBonus('defIgnorePct');   // 無視物防（#127）
  state.cardBossMdefIgnorePct = getCardBonus('bossMdefIgnorePct');
  // 每次普攻的 SP 增減（紙妖：攻擊時消耗 1 SP）。可為負，就是代價
  state.cardSpOnAttack = getCardBonus('spOnAttack');
  // 俄塞里斯：復活術／捨身取義發動時改成 HP、SP 全滿
  state.cardReviveFull = getCardBonus('reviveFullRestore') > 0;
  state.cardHpOnMeleeKill = getCardBonus('hpOnMeleeKill');
  state.cardLifeStealChance = getCardBonus('lifeStealChance');
  state.cardLifeStealPct = getCardBonus('lifeStealPct');
  state.cardSpStealChance = getCardBonus('spStealChance');
  state.cardSpStealPct = getCardBonus('spStealPct');

  // 卡片加成 — 對特定目標的加傷/減傷（存入 state 供戰鬥使用）
  //   eleDmg_X / raceDmg_X / sizeDmg_X       ：打「屬性X / 種族X / 體型X」的怪時增傷
  //   eleReduce_X / raceDmgReduce_X          ：被「屬性X / 種族X」的怪打時減傷
  state.cardEleDmgBonus = {};
  state.cardRaceDmgBonus = {};
  state.cardSizeDmgBonus = {};
  state.cardEleDmgReduce = {};
  state.cardRaceDmgReduce = {};
  state.cardSizeDmgReduce = {};
  state.cardFamilyDmgBonus = {}; // 打某個魔物家族時增傷（哥布靈族、獸人族…）
  state.cardFamilyDmgTaken = {}; // 被某個魔物家族打時的傷害變動（妖道：殭屍 +100%）
  state.cardRaceDmgTaken = {};   // 被某個種族打時的傷害變動（天龍防具：受龍族 -2%）
  state.cardMonsterDmgBonus = {}; // 指名單一隻怪的增傷（熔岩巨石卡片）
  state.cardDefIgnoreRace = {}; // 只對某種族無視物防（#127，天龍短劍那一批）
  state.cardRaceCrit = {};      // 對某種族的 CRI 加點（點數，不是%）
  state.cardExpRace = {};       // 擊殺某種族的經驗加成（比例）
  state.cardSpOnKillRace = {};  // 近戰擊殺某種族回復的 SP（點數）
  state.itemHealBonus = {};     // 指定道具的回復量加成（道具id → %）
  state.ailResist = {};         // 玩家的異常狀態抗性（狀態 → %，100 以上＝免疫）
  // 自動念咒與異常狀態：都依觸發時機分籃，戰鬥時直接取用不必再掃卡片
  state.cardAutoSpells = { attack: [], hit: [], chain: [], magic: [], hitMagic: [] };
  state.cardAilments = { attack: [], hit: [], magic: [], skill: [] };
  state.cardAutoBonus = { attack: [], hit: [], magic: [], skill: [] };
  state.cardAttackBuffs = { attack: [], hit: [], magic: [] };
  state.cardKillDrops = [];
  {
    const lo = buildLoadout();
    lo.cards.forEach(cardId => {
      const c = CARDS[cardId];
      if (!c) return;
      // 條件式的那幾條（精煉、職業、同時裝了哪張卡、素質門檻）共用 condMet()
      const pass = e => {
        if (!e.when) return true;
        const host = (lo.cardHosts[cardId] || [])[0] || null;
        return condMet(e.when, host, lo);
      };
      (c.autoSpell || []).forEach(e => {
        // 自動念咒也可以帶條件（例：鴞梟首領要跟鴞梟男爵一起裝備才會放雷擊術）
        if (!pass(e)) return;
        const bucket = state.cardAutoSpells[e.on];
        if (bucket) bucket.push(e);
      });
      (c.ailment || []).forEach(e => {
        if (!pass(e)) return;
        const bucket = state.cardAilments[e.on];
        if (bucket) bucket.push(e);
      });
      (c.onAttackBuff || []).forEach(e => {
        if (!pass(e)) return;
        const bucket = state.cardAttackBuffs[e.on];
        if (bucket) bucket.push(e);
      });
      (c.killDrop || []).forEach(e => { if (pass(e)) state.cardKillDrops.push(e); });
      (c.autoBonus || []).forEach(e => { if (pass(e) && state.cardAutoBonus[e.on]) state.cardAutoBonus[e.on].push(autoBonusAtRefine(e, ((lo.cardHosts[cardId] || [])[0] || {}).refine, cardId)); });
    });
    /* 裝備**自己**的觸發型特效（#127）。跟卡片走同一組籃子、同一套資料格式——
       官方有一整批武器寫著「攻擊時有一定機率施展○○」「機率讓敵人中毒」，
       以前那些字只印在說明上，沒有任何程式讀它。 */
    EQUIP_SLOTS_ALL.forEach(slot => {
      const d = lo.slots[slot];
      const def = d && ITEMS[d.itemId];
      if (!def) return;
      const host = { slot, refine: d.refine, itemId: d.itemId };
      const pass = e => !e.when || condMet(e.when, host, lo);
      (def.autoSpell || []).forEach(e => {
        if (!pass(e)) return;
        const bucket = state.cardAutoSpells[e.on];
        if (bucket) bucket.push(e);
      });
      (def.ailment || []).forEach(e => {
        if (!pass(e)) return;
        const bucket = state.cardAilments[e.on];
        if (bucket) bucket.push(e);
      });
      (def.onAttackBuff || []).forEach(e => {
        if (!pass(e)) return;
        const bucket = state.cardAttackBuffs[e.on];
        if (bucket) bucket.push(e);
      });
      (def.killDrop || []).forEach(e => { if (pass(e)) state.cardKillDrops.push(e); });
      (def.autoBonus || []).forEach(e => { if (pass(e) && state.cardAutoBonus[e.on]) state.cardAutoBonus[e.on].push(autoBonusAtRefine(e, d.refine, d.itemId)); });
    });
  }
  const petFx = activePetBonus(true);
  if (petFx) {
    (petFx.autoSpell || []).forEach(e => { if (state.cardAutoSpells[e.on]) state.cardAutoSpells[e.on].push(e); });
    (petFx.autoBonus || []).forEach(e => { if (state.cardAutoBonus[e.on]) state.cardAutoBonus[e.on].push({ ...e, src: 'pet' }); });
  }
  state.cardHpRegenPct = 0;
  state.cardSpRegenPct = 0;
  // 黑蛇卡片：賦予二刀連擊，且不受「只有短劍能觸發」的限制
  state.hasSideWinderDoubleAttack = allEquippedCards().includes('side_winder_card');
  const CARD_BONUS_MAPS = {
    'eleDmg_': 'cardEleDmgBonus',
    'raceDmg_': 'cardRaceDmgBonus',
    'sizeDmg_': 'cardSizeDmgBonus',
    'familyDmg_': 'cardFamilyDmgBonus',
    'familyDmgTaken_': 'cardFamilyDmgTaken',
    'raceDmgTaken_': 'cardRaceDmgTaken',
    'monDmg_': 'cardMonsterDmgBonus',
    'eleReduce_': 'cardEleDmgReduce',
    'raceDmgReduce_': 'cardRaceDmgReduce',
    'sizeDmgReduce_': 'cardSizeDmgReduce'
  };
  {
    // 卡片無條件加成、條件成立的加成、依精煉倍增的加成、以及套裝加成，
    // 在 effectiveGearBonuses() 就已經合併成一張表了，這裡只負責分流到各個桶子
    for (const [k, v] of Object.entries(effectiveGearBonuses())) {
      if (k === 'hpRegenPct') { state.cardHpRegenPct += v; continue; }
      if (k === 'spRegenPct') { state.cardSpRegenPct += v; continue; }
      // 這兩個不是「打某種怪時的傷害%」，不能丟進下面那個一律除以100的迴圈
      if (k.startsWith('raceCrit_')) {
        const r = k.slice(9);
        state.cardRaceCrit[r] = (state.cardRaceCrit[r] || 0) + v;
        continue;
      }
      // 無視物防是百分比但**不除以 100**（defOf 那邊自己除），所以不能進下面的通用迴圈
      if (k.startsWith('defIgnoreRace_')) {
        const r = k.slice(14);
        state.cardDefIgnoreRace[r] = (state.cardDefIgnoreRace[r] || 0) + v;
        continue;
      }
      if (k.startsWith('expRace_')) {
        const r = k.slice(8);
        state.cardExpRace[r] = (state.cardExpRace[r] || 0) + v / 100;
        continue;
      }
      if (k.startsWith('spOnKillRace_')) {
        const r = k.slice(13);
        state.cardSpOnKillRace[r] = (state.cardSpOnKillRace[r] || 0) + v;
        continue;
      }
      // 指定道具的回復量加成（啤酒企鵝的果汁、雪怪的冰淇淋），值就是百分比不用再除
      if (k.startsWith('itemHeal_')) {
        const it = k.slice(9);
        state.itemHealBonus[it] = (state.itemHealBonus[it] || 0) + v;
        continue;
      }
      // 異常狀態抗性（馬克免疫冰凍那一類）。值就是百分比，100 以上等於免疫
      if (k.startsWith('ailResist_')) {
        const t = k.slice(10);
        state.ailResist[t] = (state.ailResist[t] || 0) + v;
        continue;
      }
      // raceDmgReduce_ 必須排在 raceDmg_ 前面比對，否則會被前者的前綴先吃掉
      const prefix = Object.keys(CARD_BONUS_MAPS)
        .sort((a, b) => b.length - a.length)
        .find(p => k.startsWith(p));
      if (!prefix) continue;
      const bucket = state[CARD_BONUS_MAPS[prefix]];
      const key = k.slice(prefix.length);
      bucket[key] = (bucket[key] || 0) + v / 100;
    }
  }

  /* 技能來源的減傷併桶（#66）。

     信任的聖屬性耐性與神祐之光的惡魔種族減傷，官方跟卡片給的是同一種東西，
     合進卡片那兩桶而不是另開 state 欄位——那兩桶已經有八個消費者
     （普攻、技能傷害、怪物技能…），另開一個等於要把那八處全部再改一遍，
     而這個 repo 已經因為「推了沒人讀」踩過四次。
     `buffMult` 那類有時效的走 buff 陣列，這裡兩個都是常駐被動，所以放這。 */
  Object.entries(state._skillEleReduce || {}).forEach(([k, v]) => {
    state.cardEleDmgReduce[k] = (state.cardEleDmgReduce[k] || 0) + v;
  });
  Object.entries(state._skillRaceReduce || {}).forEach(([k, v]) => {
    state.cardRaceDmgReduce[k] = (state.cardRaceDmgReduce[k] || 0) + v;
  });
  // 龍知識的增傷那半（#71），同樣併進卡片那桶，cardTargetDmgMult 本來就在讀
  Object.entries(state._skillRaceBonus || {}).forEach(([k, v]) => {
    state.cardRaceDmgBonus[k] = (state.cardRaceDmgBonus[k] || 0) + v;
  });
  /* 鍊金術士的鋅幣折扣（#72）：併進 `zenyCostReductionPct`——castSkill 本來就在讀那張表
     （商人的詭計的商術用同一個地方），所以不必動 castSkill 一行。
     兩段折扣相乘而不是相加：知識藥水 −10% 與配藥 −30% 疊起來是 ×0.9×0.7 = −37%，
     相加會變成 −40%，四段全滿時差距更大。 */
  /* 武術宗師（#79）：氣球體上限從 5 提高到 7。
     新增的伏虎拳與氣絕崩擊各花 1 顆，不提高上限的話阿修羅的 5 顆會拿不到
     ——#70 已經踩過一次那個死鎖。
     修羅（三轉）同樣 7 顆（使用者 2026-08-22 指定）——三轉借的是母職整份技能，
     蓄氣上限照樣吃得到。 */
  if (state.spiritsMax > 0 && (state.jobId === 'champion' || state.jobId === 'sura')) state.spiritsMax = CHAMPION_SPIRITS_MAX;
  if (state.spiritsMax > 0) state.spiritsMax = Math.max(state.spiritsMax, thirdSpiritsMax());
  else if (gameNow() < (state.itemSpiritsUntil || 0)) {   // 沒學蓄氣，球是裝備自動念咒給的
    state.spiritsMax = ITEM_SPIRITS_MAX;
    state.spiritsFromItem = true;
    const ballAtk = SKILLS.mo_callspirits.atkPerSphere * Math.min(state.spirits || 0, ITEM_SPIRITS_MAX);
    state.atk += ballAtk; state._atkMastery += ballAtk;
  }
  dtMark('skill', '三轉被動技能');
  thirdRecompute();   // 三轉被動（遊俠主意的減傷、陷阱研究的 MaxSP）
  dtMark(null);
  if (state._pitcherPct) state.hpItemEffectBonusPct += state._pitcherPct;
  {
    const base = state._alchemyZenyMult == null ? 1 : state._alchemyZenyMult;
    const homun = state._homunZenyMult == null ? 1 : state._homunZenyMult;
    Object.values(SKILLS).forEach(sk => {
      if (!sk.alchemyCost) return;
      const mult = Math.max(0, base) * (sk.homunCost ? Math.max(0, homun) : 1);
      // **不要先四捨五入成一位小數**：四段折扣相乘後 0.4032 會被壓成 59.7%，
      // 10 萬的生命體召喚就變成 40,300 而不是 40,320
      const cut = (1 - mult) * 100;
      if (cut > 0) state.zenyCostReductionPct[sk.id] = cut;
    });
  }
  // 屬性抵抗藥水（#72）：跟上面兩行一樣併進卡片那桶，消費端不必知道來源是藥水
  if (state.buffs && state.buffs.length) {
    state.buffs.forEach(b => {
      if (b.type !== 'eleresist' || !b.element) return;
      state.cardEleDmgReduce[b.element] = (state.cardEleDmgReduce[b.element] || 0) + (b.reducePct || 0) / 100;
    });
  }
  /* 神祐之光是**有時效的 buff**，所以在這裡讀 buff 陣列而不是被動掃描。
     跟上面兩行併進同一桶，消費端完全不必知道來源是卡片、被動還是 buff。 */
  if (state.buffs && state.buffs.length) {
    state.buffs.forEach(b => {
      if (b.type === 'providence') {
        const r = (b.reducePct || 0) / 100;
        state.cardEleDmgReduce.holy = (state.cardEleDmgReduce.holy || 0) + r;
        state.cardRaceDmgReduce.demon = (state.cardRaceDmgReduce.demon || 0) + r;
      }
      /* 不死神齊格弗里德（#68）：地水火風耐性 + 全異常狀態抗性，
         同樣併進既有的兩張表，消費端一個都不用改。 */
      if (b.type === 'songelereduce') {
        const r = (b.flatBonus || 0) / 100;
        ['earth', 'water', 'fire', 'wind'].forEach(e => {
          state.cardEleDmgReduce[e] = (state.cardEleDmgReduce[e] || 0) + r;
        });
      }
      if (b.type === 'songailresist') {
        Object.keys(PLAYER_AILMENTS).forEach(t => {
          state.ailResist[t] = (state.ailResist[t] || 0) + (b.flatBonus || 0);
        });
      }
      // 緩毒術（#95）：指定狀態的抗性直接拉到 100＝免疫，applyPlayerAilment() 那邊就擋掉了
      if (b.type === 'ailimmune' && b.ailType === 'all') Object.keys(PLAYER_AILMENTS).forEach(t => { state.ailResist[t] = 100; });
      else if (b.type === 'ailimmune' && b.ailType) state.ailResist[b.ailType] = 100;
    });
  }

  // HP/SP 夾住動作統一放在這裡執行，此時state.maxHp/maxSp已經是套用完所有被動技能與卡片加成後的最終值
  // 防止HP/SP因過去任何一次NaN污染而永久卡死（NaN < 任何數都是false，一旦中毒就無法自然回滿/回復）
  if (Number.isNaN(state.hp)) state.hp = state.maxHp;
  if (Number.isNaN(state.sp)) state.sp = state.maxSp;
  if (fullHeal) { state.hp = state.maxHp; state.sp = state.maxSp; }
  else { state.hp = Math.min(state.hp, state.maxHp); state.sp = Math.min(state.sp, state.maxSp); }
}

/* ---------------- 戰鬥公式輔助 ----------------
   命中率% = 100 + 攻擊方HIT - 防守方FLEE，夾在 5%~100% 之間（RO 經典公式）
   減傷比例 = DEF/(DEF+60)，讓 DEF 呈現遞減曲線而非直接相減（避免高防怪變成零傷害）
------------------------------------------------- */
function hitChancePct(attackerHit, defenderFlee) {
  return Math.min(100, Math.max(5, 100 + attackerHit - defenderFlee));
}

/* 卡片對「這隻怪」的總增傷倍率：屬性 + 種族 + 體型三種加成相加後一次套用。
   回傳的是倍率（例如 +20% 種族傷害會回傳 1.2），沒有任何加成時回傳 1。 */
/* 魔物 key → 家族 key。MONSTER_FAMILIES 是靜態資料，建一次索引就好。 */
let _monFamilyIndex = null;
function familyOfMonster(monDef) {
  if (!monDef) return null;
  if (!_monFamilyIndex) {
    _monFamilyIndex = {};
    if (typeof MONSTER_FAMILIES !== 'undefined') {
      for (const [fam, f] of Object.entries(MONSTER_FAMILIES)) {
        (f.members || []).forEach(k => { _monFamilyIndex[k] = fam; });
      }
    }
  }
  return _monFamilyIndex[monDef.id] || null;
}

/* 名字寫 card 但**不只吃卡片**：技能給的同類加成也走這裡（#64 神聖殿堂）。

   刻意合進同一支而不是另開一個函式——本作已經因為「新開了加成卻沒接上消費端」
   踩過四次（#24 buff_flee、#58 buff_def 與技能吃不到 ATK buff、#61 的 VIT flat buff）。
   八個物理傷害路徑全部呼叫這一支，接在這裡就等於一次接滿。
   magic＝這一發是魔法：官方 bAddRace／bAddSize／bAddEle／bAddClass 只算物理，魔法改看
   magicRaceDmg_／magicSizeDmg_／magicEleDmg_（skillBaseDamage 與技能 mult 那邊），這裡整支不加（2026-11-03）。 */
function cardTargetDmgMult(monDef, magic) {
  if (!monDef || magic) return 1;
  let bonus = 0;
  const ele = monDef.element || 'none';
  if (state.cardEleDmgBonus && state.cardEleDmgBonus[ele]) bonus += state.cardEleDmgBonus[ele];
  /* 神聖殿堂：對暗／不死目標的物理傷害 +5~25%（buff，不是卡片）。

     官方寫的是「暗**屬性**或不死**屬性**」，但**本作的怪物資料裡沒有不死屬性**
     （element 只有 none/water/wind/shadow/earth/fire/poison/ghost/holy，
     `undead` 只存在於 `ELEMENT_CHART` 的防守列，沒有一隻怪掛得上）。
     只認屬性的話這一半等於做白工——所以同時認 `race === 'undead'`。
     可遇怪：暗屬性 43 隻、不死種族 31 隻，聯集 74 隻，這一半才真的有作用。 */
  if (state.buffs && state.buffs.length) {
    state.buffs.forEach(b => {
      if (b.type !== 'targetele') return;
      const byEle = b.elements && b.elements.includes(ele);
      const byRace = b.races && monDef.race && b.races.includes(monDef.race);
      if (byEle || byRace) bonus += (b.pct || 0) / 100;
    });
  }
  if (monDef.race && state.cardRaceDmgBonus && state.cardRaceDmgBonus[monDef.race]) bonus += state.cardRaceDmgBonus[monDef.race];
  if (monDef.size && state.cardSizeDmgBonus && state.cardSizeDmgBonus[monDef.size]) bonus += state.cardSizeDmgBonus[monDef.size];
  // 魔物家族（哥布靈族／獸人族…）與指名單一隻怪的增傷
  if (state.cardFamilyDmgBonus) {
    const fam = familyOfMonster(monDef);
    if (fam && state.cardFamilyDmgBonus[fam]) bonus += state.cardFamilyDmgBonus[fam];
  }
  if (monDef.id && state.cardMonsterDmgBonus && state.cardMonsterDmgBonus[monDef.id]) bonus += state.cardMonsterDmgBonus[monDef.id];
  // 對所有階級敵人增傷（烏龜將軍／狂徒那類），以及只對首領類的增傷（深淵騎士）
  if (state.cardAllTargetDmgPct) bonus += state.cardAllTargetDmgPct / 100;
  if (monDef.isBoss && state.cardBossDmgPct) bonus += state.cardBossDmgPct / 100;
  return 1 + bonus;
}
/* 取怪物的「硬防, 軟防」一對，配 mitigateDamage 用展開運算子傳進去：
     mitigateDamage(raw, ...defOf(monDef))
   scale 給「無視部分防禦」的傷害用（持續傷害那類），硬防軟防同比例縮。
   官方沒有 def 拆分資料的 16 隻可遇怪沒有 defSoft 欄位，會當作純硬防。

   magic=true 時改查**魔防**。官方魔法傷害根本不看 DEF，看的是 MDEF；
   本作先前沒有魔防資料，只好拿物理硬防頂著，那是錯的。
   魔防的量級跟物防差很多——可遇怪平均物防 103+53、魔防只有 42，但軟魔防反而更大（73），
   所以換過去之後大魔法傷害會上升、小額魔法傷害會下降。

   軟魔防跟軟防一樣是「每一擊各扣一次」。場地類魔法（隕石術、火焰之壁）雖然會跳好幾次，
   但每一跳打的是**完整技能倍率**，本來就等於一次完整的法術命中，所以照扣不打折。

   inst 是「場上那一隻」的實體（不是 MONSTERS 的定義），有傳的話會套上異常狀態
   對防禦的修正（石化 +25%、中毒 −25%）。

   卡片的「無視魔法防禦力 N%」（#17）也套在這裡。全專案的魔法傷害都經過 defOf，
   放在這個唯一的出入口就不必去追那 8 個呼叫點。**這跟「魔法傷害 +N%」不是同一件事**：
   官方寫的是無視防禦，所以魔防越高的怪收益越大，對零魔防的怪完全沒有差別。 */
/* 掛在怪物身上的物防減益（野蠻凶砍的 debuffDef、流氓的卸除盾牌／鎧甲）。
   拆成一支是因為**技能與普攻是兩條各自算防禦的路**：
   普攻在 playerAttack() 裡自己算，技能走 defOf()。
   以前只有普攻那條讀 debuffDef，等於 #60 的野蠻凶砍削防對技能完全沒作用；
   #69 加卸除的時候一併補齊，兩條路現在看到同一個防禦值。 */
function monDebuffDef(inst) {
  if (!inst) return 1;
  let m = stripMult(inst, 'def');
  if (inst.debuffDef != null) {   // 永遠的混沌雙人版是 0（防禦歸零），不能用真假值判斷
    if (gameNow() < (inst.debuffDefEnd || 0)) m *= inst.debuffDef;
    else { delete inst.debuffDef; delete inst.debuffDefEnd; }
  }
  return m;
}
/* 魔防減益（#76 精神撼動）。跟 `monDebuffDef` 是兩個桶：
   那個只掛在物理分支上，魔法分支以前**完全沒有減益的入口**。 */
function monDebuffMdef(inst) {
  if (!inst || !inst.debuffMdef) return 1;
  if (gameNow() < (inst.debuffMdefEnd || 0)) return inst.debuffMdef;
  delete inst.debuffMdef; delete inst.debuffMdefEnd;
  return 1;
}
function defOf(mon, scale, magic, inst) {
  const s = (scale === undefined ? 1 : scale) * (inst ? ailDefMult(inst) : 1);
  if (magic) {
    const ig = (state.cardMdefIgnorePct || 0) + (mon.isBoss ? (state.cardBossMdefIgnorePct || 0) : 0)
      + (mon.race ? getCardBonus('mdefIgnoreRace_' + mon.race) : 0)
      + (!mon.isBoss ? getCardBonus('normalMdefIgnorePct') : 0) + buffMult('defignore').flatBonus;
    const ms = s * Math.max(0, 1 - ig / 100) * monDebuffMdef(inst) * Math.max(0, 1 - monBuff(inst, 'stoneskin') / 100);   // 石膚：魔防下降
    return [(mon.mdef || 0) * ms, (mon.mdefSoft || 0) * ms];
  }
  const d = s * monDebuffDef(inst) * Math.max(0, 1 - physDefIgnorePct(mon) / 100) * (1 + monBuff(inst, 'stoneskin') / 100);   // 石膚：物防上升
  // 破甲短錐／魔劍卡：前段（軟防）、後段（硬防）的減傷全部消失
  if (state.cardDefRatioAtk) return [0, 0];
  return [(mon.def || 0) * d, (mon.defSoft || 0) * d];
}
/* 無視**物理**防禦（#127）。魔防那邊本來就有（cardMdefIgnorePct），物防這邊沒有——
   官方有一整批武器寫著「無視人型系魔物的防禦力」「無視龍族魔物的防禦力」，
   以前那些字完全沒有作用。做法照抄上面魔防那一段，只是多一個種族維度：

     defIgnorePct           對所有怪都無視 N%
     defIgnoreRace_<種族>   只對該種族無視 N%（官方絕大多數是這種）

   兩者相加後夾在 100%，硬防與軟防同比例縮——跟 scale 那一路的處理一致。 */
function physDefIgnorePct(mon) {
  const all = state.cardDefIgnorePct || 0;
  const byRace = (state.cardDefIgnoreRace && mon && state.cardDefIgnoreRace[mon.race]) || 0;
  // 無視首領防禦（rAthena bIgnoreDefClass,Class_Boss：爾休披斯槍、鋼爪拳套）
  const boss = mon && mon.isBoss ? getCardBonus('bossDefIgnorePct') : 0;
  const normal = mon && !mon.isBoss ? getCardBonus('normalDefIgnorePct') : 0;
  return Math.min(100, all + byRace + boss + normal + buffMult('defignore').flatBonus);   // 贖罪（大主教）
}

/* 卡片的「從某個魔物家族受到的傷害 +N%」（妖道：從殭屍受到的傷害 +100%）。
   用的是 #37 的家族表，跟種族／屬性／體型減傷是各自獨立的維度——
   殭屍在本作的 race 是不死族，但「殭屍家族」只涵蓋名字真的是殭屍那 16 隻，
   拿 race 代替會連骷髏、木乃伊一起算進去。 */
function cardFamilyDmgTakenMult(monDef) {
  if (!monDef) return 1;
  // 指定怪物（monDmgTaken_<怪>，負值＝減傷）與怪物本身屬性（monEleDmgTaken_<屬性>）
  const extra = (1 + getCardBonus('monDmgTaken_' + monDef.id) / 100) * (1 + getCardBonus('monEleDmgTaken_' + (monDef.element || 'none')) / 100);
  if (!state.cardFamilyDmgTaken) return extra;
  const fam = familyOfMonster(monDef);
  // 跟其他 cardXxxDmg 桶子一致，分流迴圈已經把百分比除成比例了（+100% → 1）
  const ratio = fam && state.cardFamilyDmgTaken[fam];
  return (ratio ? 1 + ratio : 1) * extra;
}
/* 種族版承傷（天龍防具「受到龍族怪的傷害-2%」）。同樣吃分流迴圈除好的比例。 */
function cardRaceDmgTakenMult(monDef) {
  if (!state.cardRaceDmgTaken || !monDef || !monDef.race) return 1;
  const ratio = state.cardRaceDmgTaken[monDef.race];
  return ratio ? 1 + ratio : 1;
}

/* 玩家打怪的減傷：官方硬防公式 (4000 + DEF) / (4000 + 10 × DEF)，再扣掉軟防。

   硬防是比例減傷、軟防是固定扣血，這是兩種不同的運算。資料匯入時原本把官方的
   "16+17" 直接相加成 33 丟進比例公式，等於把固定扣血當成比例在放大。
   軟防按官方是「每一擊各扣一次」，所以多段技能與持續傷害對高軟防的怪特別吃虧。

   硬防公式原本用的是 def/(def+60)，那條是為「DEF 只有個位數到二三十」的尺度設計的，
   但 MONSTERS 的 def 是從 renewal 資料匯入的（中位 101、最大 999），
   丟進去等於中階怪就吃掉六成傷害、高階怪吃掉八成，全庫平均傷害只有應有的 54%。
   兩條曲線在 DEF>30 之後劇烈分岔，這是傷害偏低的主因。 */
function mitigateDamage(rawDmg, def, softDef) {
  if (state._npc) rawDmg *= mateDmgMult(state);   // 同伴比同級玩家弱一些（js/companions.js）
  const defMultiplier = (4000 + def) / (4000 + 10 * def);
  const dmg = Math.max(1, Math.round(rawDmg * defMultiplier - (softDef || 0)));
  // DPS 統計：玩家造成的傷害全都會經過這裡（怪打玩家走 mitigatePlayerIncoming），
  // 是唯一乾淨的收斂點。離線結算也會呼叫本函式，那時要跳過，否則會灌水。
  noteDealtDamage(dmg);
  return dmg;
}
let _dpsPaused = false;   // 離線估算期間暫停累計
/* 造成的傷害統計（使用者 2026-11-10：隊伍傷害占比，之後也可當怪物仇恨值的依據）。
   玩家自己的照舊進 dpsTracker.damage（DPS）；每個人（含隊友）另記一份在 dpsTracker.by[站位 key]。
   換身中 state 是隊友，記到真正的玩家身上。 */
function noteDealtDamage(dmg) {
  if (_dpsPaused || !state || !(dmg > 0)) return;
  const owner = typeof allyOwnerState === 'function' ? allyOwnerState() : state;
  const t = owner && owner.dpsTracker;
  if (!t) return;
  const key = _allyActing ? allyFid(_allyActing) : 'p';
  if (!t.by) t.by = {};
  t.by[key] = (t.by[key] || 0) + dmg;
  if (!_allyActing) t.damage += dmg;
}
/* 隊伍傷害占比：[{ key, name, dmg, pct }]，由高到低 */
function partyDamageShare() {
  const owner = typeof allyOwnerState === 'function' ? allyOwnerState() : state;
  const by = (owner && owner.dpsTracker && owner.dpsTracker.by) || {};
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  const nameOf = k => k === 'p' ? owner.name : ((owner.allies || []).find(a => a && a._fid === k) || {})._allyName || '已離隊的隊友';
  return Object.keys(by).map(k => ({ key: k, name: nameOf(k), dmg: by[k], pct: total ? by[k] / total * 100 : 0 }))
    .sort((a, b) => b.dmg - a.dmg);
}

/* ---------------- 怪物的基礎攻擊力（官方 renewal 公式）----------------
   rAthena `battle_calc_base_damage()` 的怪物分支：

     傷害 = ATK × (0.8 ~ 1.2) + batk
     batk = STR + Level

   `batk` 那一項由 `status_base_atk()` 算，而它被 battle.conf 的開關擋著——
   `enable_baseatk_renewal: 0x29F` 含 BL_MOB，`enable_baseatk: 0x9` 不含，
   所以**只有 renewal 的怪物才有 batk**，pre-RE 是純 rnd(ATK1, ATK2)。
   本作的怪物資料（等級／硬防／STR）全部對得上 renewal，所以走 renewal 這套。

   **怪物沒有體型修正**——原始碼那行註解直接寫著 "Size fix only for players"。
   也沒有武器浮動、沒有熟練度，跟玩家那條鏈（#12/#28）完全是兩回事。

   roll：'mid' 取期望值（產出估算用），其餘正常浮動。 */
function monsterBaseAtk(monDef, roll, mon) {
  // BS_MAXIMIZE：傷害固定取最大值；NPC_POWERUP：整體 ATK +N%
  const maxRoll = mon && monBuff(mon, 'maxRoll') > 0;
  const v = roll === 'mid' ? 1 : (maxRoll ? 1.2 : 0.8 + rng() * 0.4);
  const base = (monDef.atk || 0) * v + (monDef.mobStr || 0) + (monDef.level || 0);
  return base * (1 + (mon ? monBuff(mon, 'atkPct') : 0) / 100) * monDebuffAtk(mon) * mapHateAtkMult(mon) * bossGuardAtkMult(mon) * towerNmAtk(mon);
}

/* 怪物魔攻（rAthena Renewal status_base_matk：INT＋等級＋Attack2×0.7~1.3，資料在 MOB_MOVE）。
   怪物的魔法技能用這個，不再拿物攻 ×1.2 代替。 */
function monsterBaseMatk(monDef, mon) {
  const mv = (typeof MOB_MOVE !== 'undefined' && MOB_MOVE[monDef.id]) || {};
  const v = mon && monBuff(mon, 'maxRoll') > 0 ? 1.3 : 0.7 + rng() * 0.6;
  const base = (mv.int != null ? mv.int : (monDef.mobInt || 0)) + (monDef.level || 0) + (mv.matk || 0) * v;
  const up = mon && mon.matkUp && gameNow() < (mon.matkUpEnd || 0) ? 1 + mon.matkUp / 100 : 1;   // 精神撼動
  return base * up * mapHateAtkMult(mon) * bossGuardAtkMult(mon) * towerNmAtk(mon);
}
/* 怪物身上的物攻減益（#60 野蠻凶砍）。

   跟 `mon.debuffDef`（破壞防禦在用的物防減益）是對稱的一組，
   放在 `monsterBaseAtk()` 這個**怪物傷害的唯一入口**，所以普攻與怪物技能一起吃到。 */
function monDebuffAtk(mon) {
  // 卸除武器／卸除頭盔（#69）跟野蠻凶砍相乘：不同技能各佔一格，同一個技能重觸發只是刷新
  const strip = stripMult(mon, 'atk');
  if (!mon || !mon.debuffAtk) return strip;
  if (gameNow() >= (mon.debuffAtkEnd || 0)) {
    delete mon.debuffAtk; delete mon.debuffAtkEnd;
    return strip;
  }
  return mon.debuffAtk * strip;
}
/* 勿忘我（#68）：怪物攻速下降。跟 debuffAtk／debuffDef／debuffHit 同一組寫法
   （值掛在怪物實體上、附一個到期時間戳、過期時自己清掉），
   所以同一種怪的不同隻各自獨立。回傳的是**攻速倍率**（0.7 ＝ 攻速剩七成＝間隔變長）。 */
/* ---------------- 流氓的卸除系列（#69）----------------
   官方四個卸除技對**玩家**是剝除裝備（本作永久 N/A），對**怪物**寫的是素質下降：
     卸除頭盔 INT −40% / 卸除盾牌 DEF −15% / 卸除鎧甲 VIT −40% / 卸除武器 ATK −25%
   使用者 2026-08-09 改成：頭盔 MATK −25%（怪沒有 MATK 就 ATK −10%）、
   盾牌 DEF −15%、鎧甲 DEF −10%、武器 ATK −25%，四個都是普攻觸發的被動。

   **為什麼要一個獨立的袋子**：盾牌與鎧甲都削 DEF、頭盔與武器都可能削 ATK，
   而 `mon.debuffDef` / `mon.debuffAtk` 各只有一格（野蠻凶砍在用）。
   四個技能各自佔一個 key，取用時把還沒過期的相乘——
   這樣「不同技能疊加、同一個技能重複觸發只是刷新」兩件事同時成立。 */
function stripMult(mon, kind) {
  if (!mon || !mon.strip) return 1;
  const now = gameNow();
  let m = 1;
  Object.keys(mon.strip).forEach(k => {
    const e = mon.strip[k];
    if (!e || now >= e.end) { delete mon.strip[k]; return; }
    if (e.kind === kind) m *= e.mult;
  });
  return m;
}
function applyStrip(mon, key, kind, mult, sec) {
  if (!mon) return;
  mon.strip = mon.strip || {};
  mon.strip[key] = { kind, mult, end: gameNow() + sec * 1000 };
}
/* 潛擊：被打中的目標在一段時間內受到的傷害增加。
   跟卸除是同一種「掛在怪物實體上的暫時減益」，但因為是加傷不是減益，另外一格。 */
function monDmgTakenBoost(mon) {
  if (!mon || !mon.dmgTakenBoost) return 1;
  if (gameNow() >= (mon.dmgTakenBoostEnd || 0)) {
    delete mon.dmgTakenBoost; delete mon.dmgTakenBoostEnd;
    return 1;
  }
  return mon.dmgTakenBoost;
}

/* 勿忘我還開著的時候**新生出來的怪也要吃到**。
   不補這一段的話，技能只在施放的那一瞬間有用——放置遊戲的怪是一直換的，
   等於三秒後就完全沒效果了。 */
function applyDontForgetMe(mon) {
  if (!mon || !state.buffs || !state.buffs.length) return;
  const b = state.buffs.find(x => x.type === 'dontforgetme');
  if (!b) return;
  mon.debuffAspd = Math.max(0.1, 1 - (b.flatBonus || 0) / 100);
  mon.debuffAspdEnd = gameNow() + Math.max(0, b.msRemaining || 0);
}

function monDebuffAspd(mon) {
  if (!mon || !mon.debuffAspd) return 1;
  if (gameNow() >= (mon.debuffAspdEnd || 0)) {
    delete mon.debuffAspd; delete mon.debuffAspdEnd;
    return 1;
  }
  return mon.debuffAspd;
}

/* ---------------- 玩家挨打的減傷（硬防／軟防拆開）----------------
   官方 `battle_calc_defense()` 的 renewal 分支：

     傷害 = 傷害 × (4000 + 硬防) / (4000 + 10 × 硬防) − 軟防

   硬防與軟防**從來不相加**。這裡以前是把兩者加成一個 `state.def` 再套
   `def/(def+60)`，等於讓 VIT 每一點都變成百分比減傷，而且 `def/(def+60)`
   天生會飽和——完全沒穿裝備、只靠 VIT 就能減傷 60% 以上。
   跟 #11 替怪物修的是同一個錯，只是這次在玩家身上。

   硬防用 renewal 的 4000 式（本作的裝備 DEF 是 renewal 尺度，盾牌到 190、鎧甲到 450，
   套 pre-RE 的 (100−DEF)/100 會直接免疫）；軟防用 renewal 的 floor((等級 + VIT)/2)。

   `MONSTER_DAMAGE_SCALE` 是唯一的難度旋鈕：官方數值是給有走位、有隊友、
   會嗑藥的即時遊戲用的，放置遊戲是站著硬扛。要調難度只改這一個數。 */
const MONSTER_DAMAGE_SCALE = 1.0;
function mitigatePlayerIncoming(rawDmg, hardDef, softDef) {
  /* 下限從 0 放寬到 −100：**硬魔防可以是負的**（迪塔勒泰晤勒斯卡片免疫冰凍的代價是
     MDEF−20），夾在 0 會讓那張卡的代價完全不存在，變成純賺。
     負值代入官方公式就是放大傷害（−20 → ×1.047），行為正確；
     留 −100 這道下限只是防止資料出錯時算出 ×1.3 以上的離譜倍率。
     物理硬防不受影響——`state.defHard` 在 recomputeDerived 就已經夾過 0 了。 */
  const hard = Math.max(-100, hardDef || 0);
  const after = rawDmg * (4000 + hard) / (4000 + 10 * hard) - (softDef || 0);
  return Math.max(1, Math.round(after * MONSTER_DAMAGE_SCALE));
}
/* ---------------- DPS／收益統計 ----------------
   兩套數字並存，用途不同：
     實測 —— 從上次重置到現在真的打出多少傷害、拿到多少經驗與錢，用來看「現在跑得如何」
     預估 —— 拿目前素質去推算某張地圖的產出，用來看「該不該換圖」，不必先去打
------------------------------------------------- */
/* ---- 離線結算用的線上實測（使用者 2026-11-05）----
   只在主迴圈真的在跑時累計時間（分頁切走、離線不算），換圖就重來，保留最近 10 分鐘。
   滿 1 分鐘：離線照這個擊殺速度結算（已含走路、挨打、喝水、等怪的時間）；
   未滿：退回原地抽樣的估算，再 ×0.1。 */
const LIVE_RATE_WINDOW_SEC = 600;
const LIVE_RATE_MIN_SEC = 60;
const OFFLINE_SHORT_DATA_MULT = 0.1;
const OFFLINE_BOSS_MULT = 0.25;   // 離線遇到首領的次數＝線上的幾成（使用者 2026-12-24）
const LIVE_BUCKET_SEC = 10;
const liveEmptyBucket = () => ({ sec: 0, kills: 0, exp: 0, jobExp: 0, gold: 0, trapKills: 0, hateN: 0, use: {} });   // hateN：每次擊殺當下的地圖仇恨等級加總（js/map_hate.js）
/* 隊伍組成（使用者 2026-12-21）：實測速度跟「誰在同一張圖一起打」綁在一起。
   以前退隊不會清實測，三人刷一分鐘再退掉兩個，單人就照三人速度、而且不用分經驗結算 12 小時；
   隊友存檔抄到的隊伍速度也一樣，三個角色各自拿一份。組成不同的實測一律不採用。 */
/* 隊友存檔抄到的隊伍速度：自己不是隊長時，自己的存檔看不出隊伍還在不在，
   改看隊長的存檔——隊長那邊同一張圖的隊伍還是這幾個人，才算數。退隊（隊長解散）之後就不採用 */
function partyStillTogether(p, who) {
  if (!p || p.leader == null || !p.party || !String(p.party).split(',').includes(String(currentSlot))) return false;
  if (String(p.leader) === String(currentSlot)) return false;
  let raw = null;
  try { raw = readSaveSlot(p.leader); } catch (e) { raw = null; }
  if (!raw || raw.mapId !== who.mapId) return false;
  const slots = [String(p.leader)];
  (raw.allies || []).forEach(a => { if (a && a._slot != null && (isCompanion(a) || a._homeMapId == null || a._homeMapId === '' || a._homeMapId === raw.mapId)) slots.push(String(a._slot)); });
  return slots.sort().join(',') === p.party;
}
/* 隊伍成員一變，離線速度就重新累計（使用者 2026-12-21：退隊要看得到提示）。
   組隊、退隊按鈕走 runWithNotice，這行會出現在畫面上緣自動消失的提示卡裡 */
function notePartyRateReset() {
  logMsg('⏱️ 隊伍成員變了，離線速度重新計算：在線上打滿 1 分鐘前，離線收益 ×0.1。');
}
function livePartySig(skip) {
  const out = (skip || []).map(String);
  const slots = [String(currentSlot)];
  // 隊友出手時 state 是隊友本人，隊伍名單要看隊長（玩家）那份
  (allyOwnerState().allies || []).forEach(a => { if (a && a._slot != null && allyOnThisMap(a) && !out.includes(String(a._slot))) slots.push(String(a._slot)); });
  return slots.sort().join(',');
}
function liveRateTick(dtSec) {
  let r = state.liveRate;
  const party = livePartySig();
  if (!r || r.mapId !== state.mapId || (r.party != null && r.party !== party)) r = state.liveRate = { mapId: state.mapId, party, buckets: [], cur: liveEmptyBucket() };
  if (r.party == null) r.party = party;   // 舊存檔：沿用，補上目前的組成
  r.cur.sec += dtSec;
  r.at = gameNow();
  if (r.cur.sec >= LIVE_BUCKET_SEC) {
    r.buckets.push(r.cur);
    r.cur = liveEmptyBucket();
    while (r.buckets.length * LIVE_BUCKET_SEC > LIVE_RATE_WINDOW_SEC) r.buckets.shift();
  }
}
// 記在玩家身上（隊友補刀時 state 是隊友，所以由呼叫端傳 owner 進來）
function liveRateAdd(who, exp, jobExp, gold, trap, hate) {
  if (_offlineSampling) return;   // 離線結算的 3 秒試打不算實測，否則每結算一次速度就灌水一次
  const r = who.liveRate;
  if (!r || r.mapId !== who.mapId) return;
  r.cur.kills++; r.cur.exp += exp; r.cur.jobExp += jobExp; r.cur.gold += gold;
  if (hate) r.cur.hateN = (r.cur.hateN || 0) + hate;
  if (trap) r.cur.trapKills = (r.cur.trapKills || 0) + 1;   // 陷阱打死的比例：離線套陷阱探查用（盤查 O3）
}
/* 自動販賣的收入也算實測鋅幣（使用者 2026-12-21）：本作打怪不掉錢，
   以前離線買水只能花下線當下身上的錢，線上靠賣東西撐得住、離線卻錢一花完就斷水（藍水減半、紅水倒地）。
   只記掛機中自動賣的（tryAutoSell）；手動賣、離線結算當下那次自動販賣都不算 */
function liveRateGold(gold) {
  if (_offlineSampling || !(gold > 0)) return;
  const r = state.liveRate;
  if (!r || r.mapId !== state.mapId || !r.cur) return;
  r.cur.gold = (r.cur.gold || 0) + gold;
}
// 自動喝掉的藥水記在玩家身上（隊友喝的也是玩家背包），離線結算照這個速度扣
/* 隊友喝水、箭矢、技能耗材也記（盤查 O2：以前只記玩家自己喝的，那幾樣離線不扣） */
function liveRateUse(itemId, qty) {
  if (_offlineSampling || !itemId) return;
  const o = allyOwnerState();
  const r = o.liveRate;
  if (!r || r.mapId !== o.mapId) return;
  if (!r.cur.use) r.cur.use = {};
  r.cur.use[itemId] = (r.cur.use[itemId] || 0) + (qty || 1);
}
// 最近這段的合計；沒有資料回 null
function liveRateStats(who = state) {
  const r = who.liveRate;
  if (!r || r.mapId !== who.mapId) return null;
  const sum = liveEmptyBucket();
  [...r.buckets, r.cur].forEach(b => {
    for (const k in sum) if (k !== 'use') sum[k] += b[k] || 0;
    for (const id in (b.use || {})) sum.use[id] = (sum.use[id] || 0) + b.use[id];
  });
  return sum.sec > 0 ? sum : null;
}
/* 離線擊殺速度：自己的實測，或隊長掛機時抄過來的隊伍實測（partyLiveRate），取比較新的。
   以前只看自己的：沒當過隊長的輔助先上線，全隊經驗照原地估算 ×0.1；後上線領掉落也一樣偏低。 */
/* party：結算當下的隊伍組成（livePartySig）。自己的實測沒記組成（更新前的存檔）照舊採用；
   隊友存檔裡的隊伍速度沒記組成就不採用（那正是會被拿來單人套用的那份） */
function offlineKillRate(who = state, party) {
  const own = liveRateStats(who);
  const rows = [];
  const ownParty = who.liveRate && who.liveRate.party;
  if (own && own.sec >= LIVE_RATE_MIN_SEC && (party == null || ownParty == null || ownParty === party)) rows.push({ kills: own.kills, sec: own.sec, hateN: own.hateN, at: (who.liveRate && who.liveRate.at) || 0, party: ownParty });
  const p = who.partyLiveRate;
  if (p && p.mapId === who.mapId && p.sec >= LIVE_RATE_MIN_SEC && (party == null || p.party === party || partyStillTogether(p, who))) rows.push({ kills: p.kills, sec: p.sec, hateN: p.hateN || 0, at: p.at || 0, party: p.party });
  rows.sort((a, b) => b.at - a.at);
  return rows[0] || null;
}
/* 離線藥水模擬（使用者 2026-11-05）：照實測的喝水速度，先扣背包、再用錢自動補貨（錢照實測速度進帳）。
   紅水那組喝完又買不起＝倒地，收益只算到那一刻，之後全隊回城。藍水、攻速藥水用完只是不喝，不停止。 */
const OFFLINE_POTION_STEP_SEC = 10;
const OFFLINE_SP_DRY_MULT = 0.5;   // 藍水喝完之後那段的收益比例
function offlinePotionSim(live, sec) {
  const use = Object.assign({}, live.use), snackAmt = {};
  Object.keys(use).filter(k => k.startsWith('snack:')).forEach(k => { snackAmt[k.slice(6)] = use[k]; delete use[k]; });
  const price = id => { const d = ITEMS[id]; return d && d.buyPrice ? Math.max(1, Math.round(d.buyPrice * (state.shopDiscountMult || 1))) : 0; };
  const groups = [];
  /* 攻速藥水一瓶撐 30 分鐘，實測視窗最多 10 分鐘：視窗裡剛好喝了一瓶，就會被當成每 1～10 分鐘喝一瓶
     （玩家回報：加速水離線喝好快）。上限＝隊伍人數（隊友也喝玩家的水）每人每個效果時間一瓶 */
  const drinkers = 1 + ((typeof allyList === 'function' ? allyList() : []).filter(a => a && allyOnThisMap(a)).length);
  const addGroup = (ids, buyIds, kind) => {
    ids = [...new Set(ids.filter(Boolean))];
    buyIds = [].concat(buyIds || []).filter(Boolean);
    let rate = ids.reduce((a, id) => a + (use[id] || 0), 0) / live.sec;
    const durs = ids.map(id => ITEMS[id] && ITEMS[id].aspdPct ? (ITEMS[id].aspdDuration || 1800) : 0);
    if (rate > 0 && durs.every(d => d > 0)) rate = Math.min(rate, drinkers / Math.min(...durs));
    if (rate > 0) groups.push({ ids, buyIds, kind, critical: kind === 'hp', rate, owe: 0 });
  };
  /* 補血、補魔分組看「實測真的喝掉的」，不看目前設定的藥水種類（使用者 2026-12-21）：
     以前下線前把設定換成別種，實測喝掉的白水就被當成「其他耗材」，喝完不會倒地，收益照算滿。
     隊友喝的也算進來（同一個背包），保守一點。 */
  const ap = state.autoPotion || {}, sp = state.autoSpPotion || {};
  const al = state.allyPotion || {}, asp = state.allySpPotion || {};
  const usedIds = Object.keys(use);
  const healIds = usedIds.filter(id => ITEMS[id] && ITEMS[id].heal > 0);
  const spIds = usedIds.filter(id => ITEMS[id] && ITEMS[id].restoreSp > 0 && !(ITEMS[id].heal > 0));
  addGroup([ap.primary, ap.fallback, ...healIds], [state.autoBuyPotion && ap.fallback, state.autoBuyAllyPotion && (al.fallback || ALLY_POTION_FALLBACK)], 'hp');
  addGroup([sp.primary, sp.fallback, ...spIds], [state.autoBuySpPotion && sp.fallback, state.autoBuyAllySpPotion && (asp.fallback || ALLY_SP_POTION_FALLBACK)], 'sp');
  ((state.autoAspdPotion || {}).items || []).forEach(id => { if (!groups.some(g => g.ids.includes(id))) addGroup([id], state.autoBuyAspdPotion ? id : null, null); });
  /* 其他照實測用掉的（隊友的水、箭矢、技能耗材）：用完只是不喝／不放，不倒地。
     有開對應的自動購買才用錢補（盤查 O2） */
  const covered = new Set();
  groups.forEach(g => g.ids.forEach(id => covered.add(id)));
  const autoBuys = id => {
    const d = ITEMS[id];
    if (!d || !d.buyPrice) return false;
    if (isAmmoItem(id)) return !!(state.autoBuyArrow || state.autoBuyAllyArrow);
    if (id === al.primary || id === (al.fallback || ALLY_POTION_FALLBACK)) return !!state.autoBuyAllyPotion;
    if (id === asp.primary || id === (asp.fallback || ALLY_SP_POTION_FALLBACK)) return !!state.autoBuyAllySpPotion;
    return !!state.autoBuyMats && AUTO_BUY_MAT_IDS.includes(id);   // 跟線上 tryAutoBuyMats 同一份；有定價不代表商店有賣
  };
  Object.keys(use).forEach(id => { if (!covered.has(id)) addGroup([id], autoBuys(id) ? id : null, null); });
  /* 小補品：owe 記的是回復量。吃完就停；但一半以上靠它撐著（低於藥水門檻才吃到、或每秒補超過上限 2%）的，
     吃完換成照同樣回復量喝藥水，跟線上一樣沒得喝就倒地，不能拿幾十顆食物換整晚 */
  const snackOn = (state.autoSnack || {}).enabled, keep = (state.autoSnack || {}).keep || 0;
  ['heal', 'restoreSp'].forEach(f => {
    const low = snackAmt[f + ':low'] || 0, amt = (snackAmt[f] || 0) + low, hp = f === 'heal';
    if (!amt) return;
    const rate = amt / live.sec, cfg = hp ? ap : sp;
    const lean = low * 2 > amt || rate > (hp ? state.maxHp : state.maxSp) * 0.02;
    groups.push({ snack: f, ids: snackOn ? snackList(f) : [], rate, owe: 0, next: lean && {
      ids: cfg.enabled ? [cfg.primary, cfg.fallback].filter(Boolean) : [], kind: hp ? 'hp' : 'sp', critical: hp, owe: 0,
      buyIds: cfg.enabled && (hp ? state.autoBuyPotion : state.autoBuySpPotion) && cfg.fallback ? [cfg.fallback] : [],
      rate: rate / ((ITEMS[cfg.fallback] || {})[f] || (hp ? 45 : 50)) } });
  });
  if (!groups.length) return null;
  const stock = {}, used = {}, bought = {}, cost = {};
  groups.concat(groups.map(g => g.next).filter(Boolean)).forEach(g => g.ids.forEach(id => { stock[id] = getItemQty(id); }));
  const goldRate = live.gold / live.sec;
  let gold = state.gold || 0, spent = 0, t = 0, downed = false, spDrySec = null;
  while (t < sec && !downed) {
    const dt = Math.min(OFFLINE_POTION_STEP_SEC, sec - t);
    gold += goldRate * dt;
    for (const g of groups) {
      if (g.dry) continue;
      g.owe += g.rate * dt;
      if (g.snack) {
        while (g.owe > 0) {
          const id = g.ids.find(x => stock[x] > keep);
          if (!id) { g.dry = true; if (g.next) groups.push(g.next); break; }
          stock[id]--; used[id] = (used[id] || 0) + 1; g.owe -= ITEMS[id][g.snack];
        }
        continue;
      }
      while (g.owe >= 1) {
        const id = g.ids.find(x => stock[x] > 0);
        if (id) { stock[id]--; used[id] = (used[id] || 0) + 1; g.owe--; continue; }
        const buyId = g.buyIds.find(b => price(b) && gold >= price(b));
        if (buyId) { const p = price(buyId); gold -= p; spent += p; cost[buyId] = (cost[buyId] || 0) + p; bought[buyId] = (bought[buyId] || 0) + 1; used[buyId] = (used[buyId] || 0) + 1; g.owe--; continue; }
        if (g.critical) downed = true; else g.dry = true;
        if (g.kind === 'sp' && spDrySec == null) spDrySec = Math.floor(t + dt);
        break;
      }
      if (downed) break;
    }
    t += dt;
  }
  return { survSec: Math.floor(t), downed, spDrySec, used, bought, cost, spent: Math.round(spent) };
}
/* 右側「離線預估」：現在離線的話，每 10 分鐘會拿到多少。
   滿 1 分鐘用實測速度；未滿用原地估算 ×0.1（跟離線結算同一條規則） */
function offlineYieldPer10m() {
  const live = liveRateStats();
  if (live && live.sec >= LIVE_RATE_MIN_SEC) {
    const k = 600 / live.sec;
    return { full: true, sec: live.sec, killsPer10m: live.kills * k, expPer10m: live.exp * k, jobExpPer10m: live.jobExp * k, goldPer10m: live.gold * k };
  }
  const est = estimateMapYield(currentMap());
  if (!est) return null;
  const m = OFFLINE_SHORT_DATA_MULT;
  return { full: false, sec: live ? live.sec : 0, killsPer10m: est.killsPer10m * m, expPer10m: est.expPer10m * m, jobExpPer10m: est.jobExpPer10m * m, goldPer10m: est.goldPer10m * m };
}
/* 離線預估重新計算（使用者 2026-11-23：換了好裝備，不想讓前面打得慢的那段拉低速度）。
   清掉這張圖的實測，重新累計；未滿 1 分鐘前離線預估與離線結算照規則 ×0.1 */
function resetLiveRate() {
  state.liveRate = { mapId: state.mapId, party: livePartySig(), buckets: [], cur: liveEmptyBucket() };
  saveGame();
}
function resetDpsTracker() {
  state.dpsTracker = { since: gameNow(), damage: 0, exp: 0, jobExp: 0, gold: 0, kills: 0 };
  saveGame();
}

// 實測值。時間太短時比值會亂跳，交給 UI 決定要不要顯示
function dpsStats() {
  const t = state.dpsTracker;
  if (!t) return null;
  const sec = Math.max(1, (gameNow() - t.since) / 1000);
  return {
    sec,
    dps: t.damage / sec,
    kills: t.kills,
    expPer10m: t.exp / sec * 600,
    jobExpPer10m: t.jobExp / sec * 600,
    goldPer10m: t.gold / sec * 600,
  };
}

/* 預估：用目前素質推算在某張地圖的產出。
   走的是普攻路線（技能倍率無法一概而論，只用一個保守的加成係數帶過），
   命中率、體型、屬性、DEF 都照怪物權重加權，跟實戰同一套函式。 */
function estimateMapYield(mapObj) {
  const pool = (mapObj && mapObj.monsters) || [];
  if (!pool.length || !state.attackInterval) return null;
  const wSum = pool.reduce((s, m) => s + m.weight, 0) || 1;

  const weaponId = getEquipBaseItemId('weapon');
  const weapon = weaponId ? ITEMS[weaponId] : null;
  const atkElement = (weapon && weapon.element) ? weapon.element : (state.cardAtkElement || 'none');
  const critRate = Math.min(100, state.critRate) / 100;

  let dmg = 0, exp = 0, jobExp = 0, gold = 0, hp = 0;
  pool.forEach(o => {
    const mon = MONSTERS[o.id];
    if (!mon) return;
    const share = o.weight / wSum;
    // 走跟實戰同一條傷害鏈（weaponChainDamage），浮動取中間值。
    // 暴擊分開算：官方暴擊無視 DEF，用「暴擊率加權」把兩種結果混起來才會準
    const hitPct = hitChancePctVsMonster(effectiveHitWithBuff(), mon, null, true) / 100;
    const elemMult = getElementMultiplierVsMonster(atkElement, mon);
    const hands = state._dualWield ? ['right', 'left'] : [undefined];
    const [hardDef, softDef] = defOf(mon);
    const leftId = getEquipBaseItemId('shield');
    const swings = hands.map(h => weaponChainDamage(mon, h === 'left' ? getElementMultiplierVsMonster((ITEMS[leftId] && ITEMS[leftId].element) || state.cardAtkElement || 'none', mon) : elemMult, 'mid', null, h) * cardTargetDmgMult(mon));
    const critRaw = swings.reduce((a, b) => a + b, 0) * 1.5 * (1 + (state.cardCritDmgPct || 0) / 100);
    _dpsPaused = true;
    const normalPer = swings.reduce((a, b, i) => a + mitigateDamage(b, hardDef, softDef * handPct(hands[i])), 0) + raceFlatBonus(mon);
    _dpsPaused = false;
    const critPer = Math.max(1, Math.round(critRaw)) + raceFlatBonus(mon);
    dmg += (normalPer * (1 - critRate) * hitPct + critPer * critRate) * share;
    hp += (mon.hp || 1) * share;
    const gapRate = levelGapExpRate(mon.level || 1, state.baseLevel || 1);
    exp += (mon.exp || 0) * share * gapRate;
    jobExp += (mon.jobExp || 0) * share * gapRate;
    gold += Math.round(mobZeny(mon.level)) * share;
  });

  const dps = dmg / (state.attackInterval / 1000);
  /* 生怪速度會吃掉一部分產出，但不是單純的「每秒最多幾隻」上限。
     spawnMonster() 有兩段節流：場上還有怪時 3 秒補一隻、場上清空時 0.5 秒補一隻
     （騎乘術各縮短成 2.25 / 0.375 秒）。

     殺一隻要花的時間 >= 3 秒時，場上那 5 隻永遠補得回來，玩家不會空手，產出就是 dps/血量。
     殺得比 3 秒快時，緩衝那幾隻很快被清光，之後就變成「等 0.5 秒生一隻 → 花 T 秒殺掉」的循環，
     每隻的實際週期是 T + 0.5 秒，而不是 T。

     先前這裡寫成「上限 = 1/3 隻每秒」，等於假設緩衝永遠是空的，把擊殺數低估了一半以上。 */
  /* 走跟 spawnMonster() 同一支 spawnDelayMs()，不然估算會跟實際生怪速度對不上。
     以前這裡只認騎乘術，卡片／合奏／手推車這些加速來源都沒算進去，
     裝了月夜貓卡的人看到的預估產出一直偏低。 */
  const refillSec = spawnDelayMs(false) / 1000;
  const emptyGapSec = spawnDelayMs(true) / 1000;
  const secPerKill = hp > 0 && dps > 0 ? hp / dps : Infinity;
  // 遠攻模式是「死一隻補一隻」，沒有清場等待
  const throttled = state.encounterMode === 'melee' && secPerKill < refillSec;
  const killsPerSec = secPerKill === Infinity
    ? 0
    : 1 / (secPerKill + (throttled ? emptyGapSec : 0));
  /* 人在這張圖、而且隊內等級差還均分得了：預估改成自己那一份。
     等差超過 15 時傷害比例要等真的打起來才知道，這裡仍照單人。 */
  if (mapObj && mapObj.id === state.mapId && typeof partyExpContext === 'function') {
    const ctx = partyExpContext(state);
    if (ctx.even && ctx.n > 1) {
      exp *= ctx.evenShare;
      jobExp *= ctx.evenShare;
    }
  }
  return {
    dps, hpAvg: hp, spawnCapped: throttled,
    killsPer10m: killsPerSec * 600,
    expPer10m: exp * killsPerSec * 600,
    jobExpPer10m: jobExp * killsPerSec * 600,
    goldPer10m: gold * killsPerSec * 600 * buffMult('gold').mult,
  };
}

function monsterHitOf(def) { return def.hit || (90 + def.level * 2.5); }
function monsterFleeOf(def) { return def.flee || (80 + def.level * 4); }

/* ---------------- 命中/迴避（官方 pre-RE 的差值制）----------------
   `hitReq` / `fleeReq` 就是官方資料的「100% 命中」與「95% 回避」：
     hitReq  = 玩家 HIT 達到這個值 → 對這隻怪 100% 命中
     fleeReq = 玩家 FLEE 達到這個值 → 迴避這隻怪 95%（RO 的迴避上限）

   官方公式是 `命中% = 80 + 攻方HIT − 守方FLEE`，也就是**差 1 點就差 1%**。
   換算成上面那兩個門檻就是：
     命中% = 100 − (hitReq  − 玩家HIT)      夾在 5 ~ 100
     迴避% =  95 − (fleeReq − 玩家FLEE)     夾在 5 ~ 95

   2026-08-03 之前這裡寫的是**比例制**（玩家HIT / hitReq × 100），性質完全不同：
   官方的有效區間只有 95~100 點寬，門檻往下 95 點就歸零；比例制是「達成率」，永遠不會歸零。
   實測 422 隻可遇怪的平均迴避率，FLEE 150 時比例制給 62%、官方只有 17%；
   反過來打高門檻的怪（fleeReq 450）時比例制還有 85%、官方只剩 28%。
   等於 AGI 這條屬性線在前中期幾乎不用點就有九成效果，點滿也只多 5%。

   迴避的下限維持 5%（使用者指定）——再怎麼打不過也留一線生機，跟命中的 5% 下限對稱。
   沒有 hitReq/fleeReq 的怪才退回 monDef.hit/monDef.flee，但可遇怪已經全部補齊
   （見 tools/fix_monster_hit_flee_req.js），這條路實務上不會走到。
------------------------------------------------- */
/* hitReq = 怪物FLEE + 20、fleeReq = 怪物HIT + 75（官方「100%命中」「95%回避」的定義）。
   要對怪物的 HIT/FLEE 本身做百分比增減時，得先把這兩個偏移剝掉。 */
const REQ_HIT_OFFSET = 20;
const REQ_FLEE_OFFSET = 75;

/* normal：普攻。完美命中（T41，bPerfectHitAddRate → perfectHitPct）只作用在普攻：
   沒打中的部分有 N% 改成打中（官方：N% 機率無視迴避） */
function hitChancePctVsMonster(playerHit, monDef, inst, normal) {
  const pct = hitChancePctVsMonsterBase(playerHit, monDef, inst);
  const perfect = normal ? Math.min(100, getCardBonus('perfectHitPct') || 0) : 0;
  return perfect > 0 ? Math.min(100, pct + (100 - pct) * perfect / 100) : pct;
}
function hitChancePctVsMonsterBase(playerHit, monDef, inst) {
  let threshold = monDef.hitReq || monsterFleeOf(monDef);
  // 黑暗讓怪物的迴避下降（門檻變低＝更好打中）；冰凍與睡眠則是必定命中
  if (inst) {
    if (ailAlwaysHit(inst)) return 100;
    /* 官方的黑暗是「FLEE −25%」，打折的對象是**怪物的 FLEE** 而不是 hitReq。
       hitReq = 怪物FLEE + 20（100% 命中的定義），所以要先剝掉那 20 再打折、再加回去。
       直接對 hitReq 打折會多扣 5 點——比例制時代無所謂，差值制下 1 點就是 1%。 */
    threshold = Math.max(1, (threshold - REQ_HIT_OFFSET) * ailFleeMult(inst) + REQ_HIT_OFFSET);
    // 怪物自己的迴避增益（NPC_AGIUP）：加的是點數，1 點就是 1% 命中率
    threshold += monBuff(inst, 'fleeFlat');
    // 緊密的約束（#69）：怪物的迴避下降，一樣是點數
    if (inst.debuffFlee && gameNow() < (inst.debuffFleeEnd || 0)) threshold -= inst.debuffFlee;
    else if (inst.debuffFlee) { delete inst.debuffFlee; delete inst.debuffFleeEnd; }
    threshold -= quagmireCut(inst);   // 泥沼地：AGI −10×lv → 迴避等量下降
  }
  return Math.min(100, Math.max(5, Math.round(100 - (threshold - playerHit))));
}
/* 迴避上限隨場上怪數遞減（#107，使用者 2026-08-16 指定）：
     1 隻 95%／2 隻 90%／3 隻 85%／4 隻 80%／5 隻 75%

   官方沒有這條，是本作自己的圍毆懲罰：一次被五隻打的時候，
   靠 AGI 站著不動就無敵的玩法要付出代價。

   **夾的是上限，不是公式的基準**。基準仍然是 95（`95 − (門檻 − FLEE)`），
   所以 FLEE 還沒堆到頂的角色一點都不受影響——算出來 60% 的人不管場上幾隻都還是 60%。
   被砍到的只有已經頂著上限的全迴避流，這就是「不會暴死但多一點危機」的意思。 */
const FLEE_CAP_BASE = 95;
const FLEE_CAP_STEP = 5;
function fleeCapPct(count) {
  const n = Math.max(1, count != null ? count : ((state.monsters || []).length || 1));
  return Math.max(5, FLEE_CAP_BASE - FLEE_CAP_STEP * (n - 1));
}
function dodgeChancePctFromMonster(playerFlee, monDef, hitDebuff) {
  let threshold = monDef.fleeReq || monsterHitOf(monDef);
  if (hitDebuff) threshold = Math.max(1, threshold - hitDebuff);
  return Math.min(fleeCapPct(), Math.max(5, Math.round(FLEE_CAP_BASE - (threshold - playerFlee))));
}

/* ---------------- 中毒（施毒/塗毒共用）----------------
   固定持續3秒、不疊加（同一隻怪再次中毒直接覆蓋刷新）、毒屬性怪物免疫 */
function applyPoisonDot(mon, monDef, rawDmgPerTick) {
  const elemMult = getElementMultiplierVsMonster('poison', monDef, mon);
  if (elemMult === 0) {
    logMsg(`🚫 ${monDef.name} 對毒免疫！`);
    return;
  }
  const wasPoisoned = mon.poisonDotEnd && gameNow() < mon.poisonDotEnd;
  mon.poisonDotPerTick = Math.round(rawDmgPerTick * elemMult);
  mon.poisonDotEnd = gameNow() + 3000;
  mon._dotCredit = monsterDamageKey();
  noteDotSrc(mon, 'poison');
  // 只有從沒中毒變成中毒才出聲，續毒不重放
  if (!wasPoisoned && typeof playStatusSound === 'function') playStatusSound('poison');
}
function tickPoisonDot() {
  if (!state.monsters || state.monsters.length === 0) return;
  const now = gameNow();
  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const mon = state.monsters[i];
    if (!mon.poisonDotEnd) continue;
    if (now >= mon.poisonDotEnd) {
      delete mon.poisonDotEnd;
      delete mon.poisonDotPerTick;
      continue;
    }
    const monDef = MONSTERS[mon.defId];
    const dmg = mitigateDamage(mon.poisonDotPerTick, ...defOf(monDef, 0.6));
    _hurtCredit = mon._dotCredit || 'self';
    noteMonsterDamage(mon, dmg, true);
    withHitSrc(dotSrcOf(mon, 'poison'), () => { mon.hp -= dmg; });
    _hurtCredit = null;
    logMsg(`☠️ 中毒對 ${monDef.name} 造成 ${dmg} 點傷害！`);
    if (mon.hp <= 0) killMonster(monDef, mon);
  }
}

/* ---------------- 怪物異常狀態 ----------------
   官方 pre-RE 的核心異常狀態共 10 種，這裡全部收進同一張表。以前本作只有「暈眩」
   一個欄位（`mon.stunnedUntil`），冰凍、石化都硬塞在裡面，分不出是哪一種。

   資料放在 `mon.ail = { 狀態: 結束時間戳 }`。無法行動類的狀態**同時**寫進
   `mon.stunnedUntil`，這樣既有那些讀 stunnedUntil 的地方（怪物攻擊判定、
   冰凍術甦醒）一行都不用改。

   刻意的偏離：
   - **混亂**官方是「移動方向隨機」，本作沒有移動概念，改成無法行動 1~3 秒（隨機）
   - **沉默**官方是「無法使用技能」，本作怪物目前只會平A，所以掛得上但沒有效果，
     等怪物技能做出來（見 docs/DONE.md #29）就會自動生效
   - **黑暗**只做「怪物命中下降」與「怪物迴避下降」，官方的視野縮小無從表現
   - **詛咒**官方是 LUK 歸 0 + ATK -25% + 移速下降，對怪物只有 ATK 那項有意義
------------------------------------------------- */
const MON_AILMENTS = {
  stun:      { name: '昏迷', icon: '💫', sec: 3, immobile: true },
  freeze:    { name: '冰凍', icon: '🧊', sec: 4, immobile: true, alwaysHit: true, immuneElement: ['water'], immuneRace: ['undead'] },
  stone:     { name: '石化', icon: '🗿', sec: 5, immobile: true, defMult: 1.25, immuneElement: ['earth'] },
  sleep:     { name: '睡眠', icon: '💤', sec: 6, immobile: true, alwaysHit: true, dmgTakenMult: 1.5, breakOnHit: true, immuneRace: ['undead'] },
  confusion: { name: '混亂', icon: '😵', secMin: 1, secMax: 3, immobile: true },
  blind:     { name: '黑暗', icon: '🌑', sec: 8, hitPenaltyPct: 25, fleePenaltyPct: 25 },
  curse:     { name: '詛咒', icon: '💀', sec: 8, atkMult: 0.75, immuneRace: ['undead'] },
  bleed:     { name: '出血', icon: '🩸', sec: 8, dotPctMaxHp: 1, immuneRace: ['undead', 'formless'] },
  poison:    { name: '中毒', icon: '☠️', sec: 3, defMult: 0.75, immuneElement: ['poison'] },
  silence:   { name: '沉默', icon: '🤐', sec: 8 },
};

function ailImmune(monDef, type) {
  const A = MON_AILMENTS[type];
  if (!A || !monDef) return true;
  if (monDef.worldBoss && A.dotPctMaxHp) return true;   // 世界首領血量很大，不吃照最大 HP 扣的
  if (A.immuneElement && A.immuneElement.includes(monDef.element || 'none')) return true;
  if (A.immuneRace && A.immuneRace.includes(monDef.race)) return true;
  return false;
}

/* 異常狀態抵抗（rAthena Renewal status_get_sc_def；使用者 2026-12-12：VIT 100 免疫昏迷、中毒）。
   抗性% = 對應素質 − 等級壓制，夾在 0～100；等級壓制 = floor(max(0, 施放者等級 − 目標等級)² / 5)。
   機率乘 (1 − 抗性%)，持續時間也乘 (1 − 抗性%)。素質來自 js/mob_stats.js。 */
const AIL_RESIST_STAT = {
  poison: 'mobVit', stun: 'mobVit', silence: 'mobInt', blind: 'mobInt',
  bleed: 'mobAgi', sleep: 'mobAgi', stone: 'mdef', freeze: 'mdef', curse: 'mobLuk', confusion: 'mobLuk',
};
function monAilResistPct(monDef, type, srcLv) {
  const k = AIL_RESIST_STAT[type];
  if (!k || !monDef) return 0;
  const v = monDef[k] != null ? monDef[k] : (k === 'mdef' ? 0 : 1);
  const d = Math.max(0, (srcLv != null ? srcLv : (state.baseLevel || 1)) - (monDef.level || 1));
  return Math.max(0, Math.min(100, v - Math.floor(d * d / 5)));
}

/* 掛上一個異常狀態。回傳有沒有真的掛上去。
   同一種狀態重複觸發是「取較長的那個」而不是疊加——不然被連續攻擊時會無限延長。
   BOSS 階級的持續時間減半（官方 MVP 對狀態異常有高抗性，本作用減半代替完全免疫，
   免得那些卡片對 BOSS 完全失效）。 */
function applyAilment(mon, monDef, type, opts) {
  const A = MON_AILMENTS[type];
  if (!A || !mon || mon.hp <= 0) return false;
  if (ailImmune(monDef, type)) return false;
  // 詛咒：LUK 0 的目標免疫（rAthena 原文如此）
  if (type === 'curse' && monDef.mobLuk === 0) return false;
  const resist = monAilResistPct(monDef, type, opts && opts.srcLv);
  if (resist >= 100 || (resist > 0 && rng() * 100 < resist)) return false;

  let sec = (opts && opts.sec) || (A.secMin != null ? A.secMin + rng() * (A.secMax - A.secMin) : A.sec);
  sec *= 1 - resist / 100;
  if (monDef.isBoss) sec *= 0.5;

  const now = gameNow();
  mon.ail = mon.ail || {};
  const had = mon.ail[type] && now < mon.ail[type];
  mon.ail[type] = Math.max(mon.ail[type] || 0, now + sec * 1000);
  noteDotSrc(mon, type);
  if (A.immobile) mon.stunnedUntil = Math.max(mon.stunnedUntil || 0, mon.ail[type]);
  if (A.dotPctMaxHp) mon.bleedNextTick = mon.bleedNextTick || now;

  if (!had) {
    logMsg(`${A.icon} ${monDef.name} ${A.name}了！（${sec.toFixed(1)}秒）`);
    if (typeof playStatusSound === 'function') playStatusSound(A.immobile ? 'stun' : 'poison');
  }
  return true;
}

function ailActive(mon, type) {
  return !!(mon && mon.ail && mon.ail[type] && gameNow() < mon.ail[type]);
}
// 目前掛著的狀態清單（顯示與除錯用）
function ailList(mon) {
  if (!mon || !mon.ail) return [];
  const now = gameNow();
  return Object.keys(mon.ail).filter(t => mon.ail[t] > now && MON_AILMENTS[t]);
}
function ailFold(mon, key, init) {
  let v = init;
  ailList(mon).forEach(t => { const x = MON_AILMENTS[t][key]; if (x != null) v *= x; });
  return v;
}
const ailAtkMult = mon => ailFold(mon, 'atkMult', 1);          // 詛咒
const ailDefMult = mon => ailFold(mon, 'defMult', 1);          // 石化↑／中毒↓
/* 睡眠 ×1.5，以及潛擊（#69）掛上去的「受到的傷害 +30%」。
   併在同一支而不是另開消費點：這條被八個傷害路徑呼叫，另開等於要改八個地方，
   而這個 repo 已經因為「推了沒人讀」踩過四次。 */
const ailDmgTakenMult = mon => ailFold(mon, 'dmgTakenMult', 1) * monDmgTakenBoost(mon) * lexAeternaMult(mon) * monSelfGuardMult(mon);
/* 怪物替自己掛的護身（2026-12-13）：聖母之祈福減傷、隱匿打不到。所有打怪的傷害都乘這一項 */
function monSelfGuardMult(mon) {
  if (!mon || !mon.mbuff) return 1;
  if (monBuff(mon, 'hide') > 0) return 0;
  return Math.max(0, 1 - monBuff(mon, 'assumptio') / 100);
}
/* 天使之怒（T9，PR_LEXAETERNA）：目標下一次受到的傷害 ×2，用掉就消失；冰凍、石化中無效 */
function lexAeternaMult(mon) {
  if (!mon || !mon.lexAeterna) return 1;
  delete mon.lexAeterna;
  return 2;
}
const ailAlwaysHit = mon => ailList(mon).some(t => MON_AILMENTS[t].alwaysHit);   // 冰凍／睡眠
// 黑暗：怪物的命中與迴避各降一截，回傳「要打幾折」
function ailHitMult(mon) {
  let v = 1;
  ailList(mon).forEach(t => { const p = MON_AILMENTS[t].hitPenaltyPct; if (p) v *= (1 - p / 100); });
  return v;
}
function ailFleeMult(mon) {
  let v = 1;
  ailList(mon).forEach(t => { const p = MON_AILMENTS[t].fleePenaltyPct; if (p) v *= (1 - p / 100); });
  return v;
}
// 睡眠：受到任何傷害就醒（官方規則）
function ailBreakOnDamage(mon, monDef) {
  ailList(mon).forEach(t => {
    if (!MON_AILMENTS[t].breakOnHit) return;
    delete mon.ail[t];
    if (MON_AILMENTS[t].immobile) mon.stunnedUntil = gameNow();
    if (monDef) logMsg(`${MON_AILMENTS[t].icon} ${monDef.name} 被打醒了！`);
  });
}

/* 出血：每秒扣最大 HP 的固定比例，**無視防禦**（官方出血是直接扣血）。
   跟中毒分開跑，因為中毒的每跳傷害是從技能傷害推導的，出血則是純比例。 */
function tickBleed() {
  if (!state.monsters || state.monsters.length === 0) return;
  const now = gameNow();
  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const mon = state.monsters[i];
    if (!mon) continue;
    if (!ailActive(mon, 'bleed')) { delete mon.bleedNextTick; continue; }
    if (now < (mon.bleedNextTick || 0)) continue;
    mon.bleedNextTick = now + 1000;
    const monDef = MONSTERS[mon.defId];
    const dmg = Math.max(1, Math.round(mon.maxHp * MON_AILMENTS.bleed.dotPctMaxHp / 100));
    noteMonsterDamage(mon, dmg, true);
    withHitSrc(dotSrcOf(mon, 'bleed'), () => { mon.hp -= dmg; });
    noteDealtDamage(dmg);
    logMsg(`🩸 出血對 ${monDef.name} 造成 ${dmg} 點傷害！`);
    if (mon.hp <= 0) killMonster(monDef, mon);
  }
}

/* ---------------- 卡片附加掉落 ----------------
   資料寫在 `CARDS[x].killDrop = [{ race?, items?, pool?, chance }]`：
     race   限定種族，省略代表任何魔物
     items  候選道具 id 陣列，隨機挑一個
     pool   改用分類池（'food' 食品類／'elementResist' 屬性抵抗藥水）
     chance 百分比。官方腳本寫明的照官方；官方只寫「機率」沒給數字的一律 0.5%（使用者 2026-11-08）
   跟 autoSpell / ailment 一樣支援 when（目前沒有卡片用到，留著格式一致）。 */
const ITEM_POOLS = {
  // 食品：有回血值的道具，扣掉藥水藥草那一類（那是藥品不是食品）
  food: () => Object.keys(ITEMS).filter(k => ITEMS[k].heal > 0 && !/药水|藥水|药草|藥草/.test(ITEMS[k].name)),
  elementResist: () => Object.keys(ITEMS).filter(k => /属性抵抗药水$/.test(ITEMS[k].name)),
};
const _itemPoolCache = {};
function itemPool(name) {
  if (!_itemPoolCache[name]) _itemPoolCache[name] = (ITEM_POOLS[name] || (() => []))();
  return _itemPoolCache[name];
}

function tryCardKillDrops(monDef) {
  if (!state.cardKillDrops || !state.cardKillDrops.length) return;
  state.cardKillDrops.forEach(e => {
    if (e.race && monDef.race !== e.race) return;
    if (e.mon && monDef.id !== e.mon) return;
    if (rng() * 100 >= e.chance) return;
    // 掉的是錢不是道具（藍鼠：擊殺時機率得到一筆金幣；zenyMax＝隨機 1～N，rAthena bGetZenyNum）
    if (e.zenyMax && !e.zeny) {
      const z = 1 + Math.floor(rng() * e.zenyMax);
      state.gold += z; zenyIn('mob', z);
      if (state.dpsTracker) state.dpsTracker.gold += z;
      return;
    }
    if (e.zeny) {
      state.gold += e.zeny; zenyIn('mob', e.zeny);
      if (state.dpsTracker) state.dpsTracker.gold += e.zeny;
      logMsg(`🎁 卡片效果！額外獲得了 ${e.zeny}z！`, 'loot');
      return;
    }
    const pool = e.pool ? itemPool(e.pool) : e.items;
    if (!pool || !pool.length) return;
    const id = pool[Math.floor(rng() * pool.length)];
    if (!ITEMS[id]) return;
    addItem(id, 1, 'mob');
    logMsg(`🎁 卡片效果！額外獲得了 ${ITEMS[id].name}！`, 'loot');
  });
}

/* ---------------- 箱子 ----------------
   神秘箱子：從「全部道具扣掉卡片」均勻抽一件。裝備天然就佔 20%，不必另外做權重。
             三轉裝備與 1z 雜物都留在池子裡——這個箱子的定位就是賭博。
   禮物箱　：從 500z ~ 3,000,000z 的道具裡抽，但**權重 1/√售價**。
             均勻抽的話期望值 15,432z（現在整體收入的 8.8 倍），加權後降到 1,871z，
             300 萬的世界之星鑽石照樣抽得到，只是機率壓下來了。
   兩個池子都只建一次，之後查快取。 */
const BOX_ITEM_NAMES = ['神秘箱子', '神秘紫箱', '禮物箱'];   // 箱子不會開出箱子（同名的另一份也一起擋掉）
const EQUIP_TYPES = ['armor', 'weapon', 'ammo'];
// 租賃版飾品（跟正式版同名，2026-12-19 前誤混進怪物掉落）：不掉落、箱子與轉蛋也不開
const RENTAL_ACC = new Set(['elven_ears_c', 'rosary_c', 'brooch_c', 'glove_c', 'necklace_c', 'ring_c']);

/* 能不能進箱子的道具池。
   `ITEMS` 有 23,407 筆，裡面混著大量沒翻譯完或本作根本取得不到的東西：
   韓文名（손목 아대）、日文假名、以及完全沒有漢字的英文名（Costume Engineer Cap）。
   使用者要求把這些擋掉，只留有中文名的道具。過濾後剩 14,509 件。 */
function boxEligible(k) {
  const it = ITEMS[k];
  if (RENTAL_ACC.has(k)) return false;
  if (!it || CARDS[k] || /卡片$/.test(it.name)) return false;
  if (it.boxOpen || BOX_ITEM_NAMES.includes(it.name)) return false;
  const n = it.name || '';
  if (/[가-힯ᄀ-ᇿ]/.test(n)) return false;    // 韓文
  if (/[぀-ヿ]/.test(n)) return false;         // 日文假名
  if (!/[一-鿿]/.test(n)) return false;        // 完全沒有漢字（英文名）
  /* 時裝與轉蛋一律排除（使用者要求）。
     時裝在官方是獨立的外觀欄位，本作沒有時裝欄，開出來只是佔背包；
     轉蛋是抽獎容器，開箱子開出另一個抽獎道具很怪。

     **只認名字不認 desc**：desc 裡的「同時裝備」「與XX一起裝備時」都含有「時裝」兩個字，
     用 desc 比對會把幻影生存的魔杖那種正常武器一起誤殺。
     `(时装)` 是官方時裝的固定前綴；「系列: 时装」是結構化欄位，兩個都安全。 */
  if (/[(（]时装[)）]/.test(n)) return false;
  /* 非台服的時裝（使用者 2026-11-13）：台服寫「服飾」，「時裝…」「[衣裝]…」是其他版本的，排除；
     日式漢字名（剣、黒、気、覚、兎）也是非台服的，一起排除 */
  if (/^\s*[\[［(（【]?\s*(時裝|衣裝)/.test(n)) return false;
  if (/[剣黒気覚兎]/.test(n)) return false;
  if (/转蛋\s*$/.test(n) || /转蛋专用/.test(n)) return false;
  if (/系列:\s*时装/.test(it.desc || '')) return false;
  return true;
}

/* T30（使用者 2026-11-14）：神秘箱子／神秘紫箱／禮物箱照官方內容與權重（js/box_pools.js，
   rAthena BLUEBOX／VIOLETBOX／GIFTBOX）。原本「全道具池均勻抽」的做法拿掉；
   只在箱子才拿得到的道具大多沒有其他來源了（使用者決定不另外給，附魔類改走附魔轉蛋）。 */
const officialBoxSpec = kind => ({
  build: () => Object.keys(OFFICIAL_BOX_POOLS[kind] || {}).filter(boxEligible),
  weight: id => OFFICIAL_BOX_POOLS[kind][id],
});
const BOX_POOLS = {
  any: officialBoxSpec('any'),
  violet: officialBoxSpec('violet'),
  valuable: officialBoxSpec('valuable'),
};
/* ---------------- 卡冊 ----------------
   一條「花錢換運氣」的鏈：道具商人賣 500 萬的**未解封的卡冊** → 開出某一種卡冊 → 再開出卡片。

     未解封的卡冊    → 9 種卡冊之一（具有魔力的卡片冊權重壓到很低）
     老舊收集冊      → 全部 553 張卡，**王卡權重壓很低**
     老舊收集冊(部位) → 只開該部位能插的卡（含任意部位卡），王卡一樣壓低
     具有魔力的卡片冊 → 全部 553 張**完全平均**，王卡機率最高，是這條鏈的頭獎

   王卡的判定：從 MONSTER_CARD_DROPS 反查來源怪，怪是 BOSS 階級就算。
   MVP 30 張、迷你王 39 張。 */
const CARD_ALBUM_WEIGHT = { mvp: 0.02, miniBoss: 0.1, normal: 1 };
/* 具有魔力的卡片冊子（使用者 2026-11-08）：全部卡片都抽得到，MVP 卡與小王卡權重壓低。
   （約 MVP 2%、小王卡 5%；原本完全平均是 MVP 6.7%、小王卡 8.8%） */
const MAGIC_ALBUM_WEIGHT = { mvp: 0.3, miniBoss: 0.5, normal: 1 };
let _bossCardKind = null;
function bossCardKind(cardId) {
  if (!_bossCardKind) {
    _bossCardKind = {};
    for (const [monKey, d] of Object.entries(MONSTER_CARD_DROPS)) {
      const m = MONSTERS[monKey];
      if (m && m.isBoss) _bossCardKind[d.card] = m.isMvp ? 'mvp' : 'miniBoss';
    }
  }
  return _bossCardKind[cardId] || 'normal';
}
/* 可以從卡冊開出來的卡片。兩道過濾：
   1. `CARDS` 裡有 108 筆其實是**附魔石**（STR+1、DEF+6、流溢Lv3、魔神的幸運精髓1…），
      沒有任何怪物會掉，也不該從卡冊開出來——用名稱結尾是不是「卡片」來擋
   2. 有 3 張卡片沒有對應的 ITEMS 條目，addItem 進不了背包
   剩下 445 張，其中 MVP 卡 30 張、迷你王卡 39 張。 */
// 封印卡只從封印王卡卡冊開（SEALED_CARD_RATES），其他卡冊不出
const cardDrawable = () => Object.keys(CARDS).filter(k => ITEMS[k] && /卡片$/.test(CARDS[k].name) && !SEALED_CARD_RATES[k]);
const cardWeight = id => CARD_ALBUM_WEIGHT[bossCardKind(id)];

const ALBUM_ITEMS = {
  old_card_album: 10,          // 老舊收集冊：全部卡片
  old_c_album_helm: 5, old_c_album_armor: 5, old_c_album_shield: 5,
  old_c_album_garment: 5, old_c_album_shoes: 5, old_c_album_acc: 5,
  old_c_album_weapon: 5,       // 部位限定：命中率高，權重中等
  magic_card_album: 1,         // 完全平均的那本，權重壓到 1/46 ≈ 2%
};
// 部位限定卡冊 → 卡片的 slot
const ALBUM_SLOT = {
  old_c_album_helm: 'headgear', old_c_album_armor: 'armor', old_c_album_shield: 'shield',
  old_c_album_garment: 'garment', old_c_album_shoes: 'footgear', old_c_album_acc: 'accessory',
  old_c_album_weapon: 'weapon',
};

/* 封印王卡卡冊：41 張封印 MVP 卡，機率照台服公告（使用者 2026-11-07 提供，合計 100%）。
   rAthena 的 IG_SEALED_CARD 只有 15 張、平均，跟台服不同，以台服為準。 */
const SEALED_CARD_RATES = {
  sealed_kiel_card: 1, sealed_ktullanux_card: 2.5, sealed_b_ygnizem_card: 3, sealed_dracula_card: 2,
  sealed_mistress_card: 2, sealed_gloom_card: 2, sealed_berz_card: 2, sealed_ifrit_card: 3,
  sealed_d_lord_card: 3, sealed_pharaoh_card: 3, sealed_m_flower_card: 3, sealed_b_shecil_card: 2.5,
  sealed_orc_hero_card: 3, sealed_tao_card: 2, sealed_turtleg_card: 2.5, sealed_knight_ws_card: 2.5,
  sealed_lady_tanee_card: 3, sealed_samurai_card: 2, sealed_orc_load_card: 2.5, sealed_b_magaleta_card: 3,
  sealed_b_harword_card: 3, sealed_apocalips_h_card: 2.5, sealed_eddga_card: 3, sealed_bacsojin_card: 2.5,
  sealed_f_bishop_card: 2.5, sld_q_scaraba_card: 2.5, sld_thanatos_card: 1, sld_baphomet_card: 2,
  sld_maya_card: 2, sld_clown_card: 2.5, sld_professor_card: 2, sld_champion_card: 2.5,
  sld_creator_card: 2.5, sld_stalker_card: 3, sld_paladin_card: 3, sld_gypsy_card: 3,
  sld_daehyon_card: 2.5, sld_gioia_card: 2, sld_pyuriel_card: 2.5, sld_kades_card: 1.5,
  sld_timeholder_card: 2.5,
};
Object.assign(BOX_POOLS, {
  sealed: {
    build: () => Object.keys(SEALED_CARD_RATES).filter(k => ITEMS[k]),
    weight: id => SEALED_CARD_RATES[id],
  },
  album: {
    build: () => Object.keys(ALBUM_ITEMS).filter(k => ITEMS[k]),
    weight: id => ALBUM_ITEMS[id],
  },
  /* 老舊收集冊與部位收集冊：照官方（rAthena IG_CardAlbum 系列）開不出 MVP 卡與小王卡（使用者 2026-11-08） */
  card: { build: () => cardDrawable().filter(k => bossCardKind(k) === 'normal') },
  cardFlat: { build: cardDrawable, weight: id => MAGIC_ALBUM_WEIGHT[bossCardKind(id)] },
});
Object.entries(ALBUM_SLOT).forEach(([album, slot]) => {
  BOX_POOLS['card_' + slot] = {
    build: () => cardDrawable().filter(k => (CARDS[k].slot === slot || CARDS[k].slot === 'any') && bossCardKind(k) === 'normal'),
  };
});

const _boxCache = {};
function boxPool(kind) {
  if (_boxCache[kind]) return _boxCache[kind];
  const spec = BOX_POOLS[kind];
  if (!spec) return null;
  const all = spec.build();
  const mk = ids => {
    let cum = null, total = ids.length;
    if (spec.weight) {
      cum = new Float64Array(ids.length);
      let acc = 0;
      ids.forEach((id, i) => { acc += spec.weight(id); cum[i] = acc; });
      total = acc;
    }
    return { ids, cum, total };
  };
  const p = mk(all);
  if (spec.split) {
    p.split = spec.split.rate;
    p.hit = mk(all.filter(spec.split.pick));
    p.miss = mk(all.filter(k => !spec.split.pick(k)));
  }
  return (_boxCache[kind] = p);
}
function drawFromSub(p) {
  if (!p.ids.length) return null;
  if (!p.cum) return p.ids[Math.floor(rng() * p.ids.length)];
  // 加權抽：在累積權重上二分搜尋
  const r = rng() * p.total;
  let lo = 0, hi = p.ids.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p.cum[mid] < r) lo = mid + 1; else hi = mid;
  }
  return p.ids[lo];
}
/* 開一個箱子拿到什麼：{ id, qty }。BOX_POOLS[kind].roll 可以自訂（例：攻城寶箱開出碎片 ×3），回傳 [id, qty] */
function rollBox(kind) {
  const spec = BOX_POOLS[kind];
  if (spec && spec.roll) { const r = spec.roll(); return r && ITEMS[r[0]] ? { id: r[0], qty: r[1] || 1 } : null; }
  const id = drawFromBox(kind);
  return id ? { id, qty: 1 } : null;
}
function drawFromBox(kind) {
  const p = boxPool(kind);
  if (!p || !p.ids.length) return null;
  if (p.split != null) {
    const sub = rng() < p.split ? p.hit : p.miss;
    if (sub.ids.length) return drawFromSub(sub);
  }
  return drawFromSub(p);
}
/* 箱子裡每一件的實際機率：[{ id, p }]，抽法跟 drawFromBox 一致（轉蛋內容查詢用）。自訂開法（roll）的箱子回傳空 */
function boxOdds(kind) {
  const spec = BOX_POOLS[kind];
  const p = spec && !spec.roll ? boxPool(kind) : null;
  if (!p || !p.ids.length) return [];
  const of = (sub, rate) => sub.ids.map((id, i) => ({ id, p: rate * (sub.cum ? (sub.cum[i] - (i ? sub.cum[i - 1] : 0)) / sub.total : 1 / sub.ids.length) }));
  return p.split != null && p.hit.ids.length && p.miss.ids.length ? [...of(p.hit, p.split), ...of(p.miss, 1 - p.split)] : of(p, 1);
}

/* ---------------- 玩家異常狀態 ----------------
   怪物端那套（MON_AILMENTS）的鏡像版本。放在 `state.playerAil = { 狀態: 結束時間戳 }`。

   官方那 10 種對玩家的效果跟對怪物不完全一樣，這裡各自寫清楚：
     昏迷／冰凍／石化／睡眠／混亂  無法攻擊（本作沒有移動，所以「不能動」＝不能攻擊）
     睡眠   額外：受到的傷害 ×1.5，而且**被打就醒**
     冰凍   額外：一定被打中，而且**被打就碎**（rAthena status_damage：SC_FREEZE 受傷即解除）
     石化   額外：**被打就碎**（SC_STONE 同上）
     黑暗   命中 −25%、迴避 −25%
     詛咒   ATK −25%
     沉默   **不能施放技能**（這是玩家端才真正有意義的那一條）
     中毒   每秒扣最大HP 0.8%
     出血   每秒扣最大HP 1%，而且**HP/SP 不會自然回復**

   抗性：`state.ailResist[狀態]` 是百分比減免（卡片給的），100 以上等於免疫。 */
const PLAYER_AILMENTS = {
  stun:      { name: '昏迷', icon: '💫', sec: 3, immobile: true },
  freeze:    { name: '冰凍', icon: '🧊', sec: 4, immobile: true, alwaysHit: true, breakOnHit: true },
  stone:     { name: '石化', icon: '🗿', sec: 5, immobile: true, breakOnHit: true },
  sleep:     { name: '睡眠', icon: '💤', sec: 6, immobile: true, alwaysHit: true, dmgTakenMult: 1.5, breakOnHit: true },
  confusion: { name: '混亂', icon: '😵', secMin: 1, secMax: 3, immobile: true },
  blind:     { name: '黑暗', icon: '🌑', sec: 8, hitPct: -25, fleePct: -25 },
  curse:     { name: '詛咒', icon: '💀', sec: 8, atkMult: 0.75 },
  silence:   { name: '沉默', icon: '🤐', sec: 8, noSkill: true },
  poison:    { name: '中毒', icon: '☠️', sec: 10, dotPctMaxHp: 0.8 },
  bleed:     { name: '出血', icon: '🩸', sec: 10, dotPctMaxHp: 1, noRegen: true },
  // 定身（怪物的 NPC_STOP，2026-12-13）：不能走，照樣能打能放技能；打王時也就閃不了紅圈
  stop:      { name: '定身', icon: '⛓️', sec: 5, noMove: true },
};

function playerAilActive(type) {
  return !!(state.playerAil && state.playerAil[type] && gameNow() < state.playerAil[type]);
}
function playerAilList() {
  if (!state.playerAil) return [];
  const now = gameNow();
  return Object.keys(state.playerAil).filter(t => state.playerAil[t] > now && PLAYER_AILMENTS[t]);
}
function playerAilFold(key, init) {
  let v = init;
  playerAilList().forEach(t => { const x = PLAYER_AILMENTS[t][key]; if (x != null) v *= x; });
  return v;
}
const playerImmobile = () => playerAilList().some(t => PLAYER_AILMENTS[t].immobile);
// 走不了：昏迷這類一切停擺的，加上只是不能動的定身
const playerCantMove = () => playerAilList().some(t => PLAYER_AILMENTS[t].immobile || PLAYER_AILMENTS[t].noMove);
const playerSilenced = () => playerAilList().some(t => PLAYER_AILMENTS[t].noSkill);
const playerNoRegen = () => playerAilList().some(t => PLAYER_AILMENTS[t].noRegen);
const playerAilAtkMult = () => playerAilFold('atkMult', 1);
const playerAilDmgTakenMult = () => playerAilFold('dmgTakenMult', 1);
const playerAlwaysHit = () => playerAilList().some(t => PLAYER_AILMENTS[t].alwaysHit);
function playerAilPct(key) {
  let v = 0;
  playerAilList().forEach(t => { const x = PLAYER_AILMENTS[t][key]; if (x) v += x; });
  return v;
}

/* 玩家的素質抵抗：跟怪物同一套 rAthena Renewal 公式（使用者 2026-12-12：玩家 VIT 100 也免疫昏迷、中毒）。
   等級壓制看施放的怪：opts.srcLv，沒給就用眼前第一隻怪的等級。 */
function playerAilResistPct(type, srcLv) {
  const k = AIL_RESIST_STAT[type];
  if (!k) return 0;
  const stat = n => { const t = state['_total' + n]; return t != null ? t : ((state.stats && state.stats[n.toLowerCase()]) || 0); };
  const v = k === 'mdef' ? (state.mdefHard || 0) : stat(k.slice(3));
  if (srcLv == null) { const m = state.monsters && state.monsters[0]; srcLv = m && MONSTERS[m.defId] ? (MONSTERS[m.defId].level || 1) : 0; }
  const d = Math.max(0, srcLv - (state.baseLevel || 1));
  return Math.max(0, Math.min(100, v - Math.floor(d * d / 5)));
}
/* 掛狀態到玩家身上。兩層抗性：卡片（`ailResist`，100% 就是完全免疫）和素質（playerAilResistPct）。
   素質抗性也縮短持續時間。跟怪物端一樣「取較長的那個」而不是疊加。 */
function applyPlayerAilment(type, opts) {
  const A = PLAYER_AILMENTS[type];
  if (!A || state.hp <= 0) return false;
  const resist = (state.ailResist && state.ailResist[type]) || 0;
  if (resist >= 100) return false;
  if (resist > 0 && rng() * 100 < resist) return false;
  // 詛咒：LUK 0 免疫（rAthena 原文如此）
  if (type === 'curse' && (state._totalLuk != null ? state._totalLuk : state.stats.luk) === 0) return false;
  const statRes = playerAilResistPct(type, opts && opts.srcLv);
  if (statRes >= 100 || (statRes > 0 && rng() * 100 < statRes)) return false;

  let sec = (opts && opts.sec) || (A.secMin != null ? A.secMin + rng() * (A.secMax - A.secMin) : A.sec);
  sec *= 1 - statRes / 100;
  const now = gameNow();
  state.playerAil = state.playerAil || {};
  const had = state.playerAil[type] && now < state.playerAil[type];
  state.playerAil[type] = Math.max(state.playerAil[type] || 0, now + sec * 1000);
  if (_hitSrc) noteDotSrc(state, type, _hitSrc);   // 攻城：從代理怪轉過來的，帶著原本的施放者
  if (A.dotPctMaxHp) state.playerAilTick = state.playerAilTick || now;
  if (!had) {
    logMsg(`${A.icon} 你${A.name}了！（${sec.toFixed(1)}秒）`);
    if (typeof playStatusSound === 'function') playStatusSound(A.immobile ? 'stun' : 'poison');
  }
  return true;
}
// 睡眠、冰凍、石化：受到傷害就解除。dmg 有給且是 0（護盾全吸收）不算受傷
function playerAilBreakOnDamage(dmg) {
  if (dmg != null && !(dmg > 0)) return;
  playerAilList().forEach(t => {
    if (!PLAYER_AILMENTS[t].breakOnHit) return;
    delete state.playerAil[t];
    logMsg(t === 'freeze' ? '🧊 冰塊被打碎了！' : t === 'stone' ? '🗿 石化被打碎了！' : `${PLAYER_AILMENTS[t].icon} 你被打醒了！`);
  });
}
// 清掉身上全部負面效果（異常狀態＋臨時減益）
function clearPlayerBadStatus() {
  state.playerAil = {};
  state.pdebuff = {};
  delete state.playerAilTick;
}
/* 玩家身上的持續傷害（中毒／出血），每秒跳一次。
   打不死玩家——扣到剩 1 點就停，這種「站著不動被毒死」在放置遊戲裡體驗太差。 */
function tickPlayerAilments() {
  const now = gameNow();
  /* 天使之淚（autoDetox）：身上有異常就全部解除，內部冷卻 10 秒。
     以前 passiveStat 寫了卻沒人讀，學了沒效果（2026-11-12 補上） */
  if (skillLv('al_holywater') && now >= (state._detoxAt || 0) && playerAilList().length) {
    const names = playerAilList().map(t => PLAYER_AILMENTS[t].name);
    playerAilList().forEach(t => { delete state.playerAil[t]; });
    state._detoxAt = now + 10000;
    logMsg(`💧 天使之淚：解除了${names.join('、')}。`);
  }
  if (!state.playerAil) return;
  // 過期的清掉
  Object.keys(state.playerAil).forEach(t => { if (state.playerAil[t] <= now) delete state.playerAil[t]; });
  const dots = playerAilList().filter(t => PLAYER_AILMENTS[t].dotPctMaxHp);
  if (!dots.length) { delete state.playerAilTick; return; }
  if (now < (state.playerAilTick || 0)) return;
  state.playerAilTick = now + 1000;
  const before = state.hp;
  // 一種一種扣：攻城統計各自記到施放者（打不死人，扣到剩 1）
  dots.forEach(t => {
    const b = state.hp;
    state.hp = Math.max(1, state.hp - Math.max(1, Math.round(state.maxHp * PLAYER_AILMENTS[t].dotPctMaxHp / 100)));
    if (b > state.hp && typeof actorStatDot === 'function') actorStatDot(state, dotSrcOf(state, t), b - state.hp);
  });
  if (state.hp < before) {
    logMsg(`${dots.map(t => PLAYER_AILMENTS[t].icon).join('')} 持續傷害讓你損失了 ${before - state.hp} 點HP。`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('-' + (before - state.hp), 'normal');
  }
}

/* ---------------- 玩家身上的臨時減益（#36）----------------
   `mon.mbuff` 的鏡像。官方有一批怪物技能是「對玩家下暫時性的削弱」——
   挑釁（DEF 大降、ATK 反而上升）、緩緩移動（AGI 下降）、永恆之光（下一擊必定重傷）。
   本作原本沒有「玩家身上的臨時減益」這個容器，那 30 幾條一直躺在未對照清單。

   **刻意跟異常狀態（PLAYER_AILMENTS）分開**：那個是有名字的十種狀態、有卡片抗性、
   會擋住行動；這個是純數值增減、沒有抗性、時間到就沒了。混在一起的話「免疫昏迷」
   的卡片會莫名其妙開始擋挑釁，而且十種狀態那張表的每個欄位都要為它加例外。

   存在 `state.pdebuff = { 鍵: { v, until, once? } }`。不寫進存檔——本來就只有幾秒。
     defPct      防禦 ±N%（硬防軟防一起）
     atkPct      攻擊力 ±N%（挑釁官方是**加**攻擊力，所以可以是正的）
     aspdPct     攻速 ±N%（負的＝變慢）
     fleeFlat    迴避 ±N **點**（點數不是%，理由同 mon.mbuff 的 fleeFlat：
                 命中判定是差值制，百分比會被放大成幾十個百分點）
     dmgTakenPct 受到的傷害 ±N%；帶 `once` 的話下一次受傷結算完就消失 */
const PLAYER_DEBUFF_KEYS = ['defPct', 'atkPct', 'aspdPct', 'fleeFlat', 'dmgTakenPct', 'castPct'];
const PLAYER_DEBUFF_META = {
  defPct:      { name: '防禦下降', icon: '🔻' },
  atkPct:      { name: '攻擊力變動', icon: '💢' },
  aspdPct:     { name: '攻速下降', icon: '🐌' },
  fleeFlat:    { name: '迴避下降', icon: '🎯' },
  dmgTakenPct: { name: '受傷加重', icon: '💥' },
  castPct:     { name: '詠唱變慢', icon: '⏳' },   // 緩慢詠唱（NPC_SLOWCAST）：變動詠唱 +N%
};
function pDebuffAdd(key, value, sec, once) {
  if (!PLAYER_DEBUFF_KEYS.includes(key) || !value) return;
  state.pdebuff = state.pdebuff || {};
  const cur = state.pdebuff[key];
  const until = gameNow() + sec * 1000;
  // 同一種不疊加，取「影響比較大的」那個並刷新時間（比絕對值，因為挑釁的 atkPct 是正的）
  if (!cur || Math.abs(value) >= Math.abs(cur.v)) state.pdebuff[key] = { v: value, until, once: !!once };
  else cur.until = Math.max(cur.until, until);
}
function pDebuff(key) {
  const b = state.pdebuff && state.pdebuff[key];
  if (!b) return 0;
  if (gameNow() >= b.until) { delete state.pdebuff[key]; return 0; }
  return b.v;
}
function pDebuffList() {
  if (!state.pdebuff) return [];
  return PLAYER_DEBUFF_KEYS.filter(k => pDebuff(k) !== 0);
}
// 永恆之光那種「只作用於下一擊」的：結算完就拔掉
function pDebuffConsumeOnce(key) {
  const b = state.pdebuff && state.pdebuff[key];
  if (b && b.once) delete state.pdebuff[key];
}
/* 破壞裝備（NPC_WEAPONBRAKER／ARMORBRAKE／SHIELDBRAKE／HELMBRAKE）：本作裝備不會壞（#17），
   改成該部位的暫時減益；身上有對應的化學保護（或所有化學武器保護）就擋掉（使用者 2026-12-13）。
   那個部位沒穿東西就沒得破壞（鎧甲除外：沒有空鎧甲欄的判斷，一律算有）。 */
const EQUIP_BREAK = {
  weapon: { name: '武器', slot: 'weapon',   key: 'atkPct',      v: -25, cp: 'am_cp_weapon' },
  armor:  { name: '鎧甲', slot: null,       key: 'defPct',      v: -30, cp: 'am_cp_armor' },
  shield: { name: '盾牌', slot: 'shield',   key: 'dmgTakenPct', v: 15,  cp: 'am_cp_shield' },
  helm:   { name: '頭盔', slot: 'head_top', key: 'fleeFlat',    v: -20, cp: 'am_cp_helm' },
};
const EQUIP_BREAK_SEC = 20;
function applyEquipBreak(part, srcName, verb) {
  verb = verb || '破壞';
  const b = EQUIP_BREAK[part];
  if (!b || (b.slot && !(state.equip && state.equip[b.slot]))) return false;
  if ((state.buffs || []).some(x => x.skillId === b.cp || x.skillId === 'cr_fullprotection')) {
    logMsg(`🧪 化學保護擋下了${srcName}的${verb}${b.name}！`);
    return false;
  }
  pDebuffAdd(b.key, b.v, EQUIP_BREAK_SEC);
  logMsg(`🔨 ${srcName}${verb}了你的${b.name}：${PLAYER_DEBUFF_META[b.key].name} ${b.v > 0 ? '+' : ''}${b.v}${b.key === 'fleeFlat' ? '' : '%'}（${EQUIP_BREAK_SEC}秒）`);
  return true;
}
/* 受到傷害時的防禦：把 defPct 套上去。硬防軟防一起打折，跟狂暴那條同樣的做法。 */
function debuffedDef(hardDef, softDef) {
  /* `type:'def'` 的 buff 以前**推了卻沒有任何地方讀**——霸體從來沒有真的提升過 DEF，
     跟 #24 的 buff_flee 是一模一樣的問題。做集中攻擊（代價是 DEF −5%~25%，走同一個
     buff 型別）時撞到，順手一起修。這裡是玩家物防的唯一出入口，套在這裡兩者都生效。 */
  const b = buffMult('def');
  const pct = pDebuff('defPct');
  const m = Math.max(0, 1 + pct / 100) * b.mult;
  /* 聖母之祈福（#64）是**固定值** +50~250，跟霸體那種百分比是兩回事。
     加在乘數之後：官方順序是「裝備DEF 先算完再加上這一筆」，
     而且只加硬防——官方那個數字寫的是「裝備物理防禦力」，軟防是等級與 VIT 來的。 */
  const flat = b.flatBonus || 0;
  if (m === 1 && !flat) return [hardDef, softDef];
  return [Math.round(hardDef * m) + flat, Math.round(softDef * m)];
}
/* 受到的傷害倍率：異常狀態（睡眠 ×1.5）、臨時減益（永恆之光）與
   減傷型 buff（武僧的金剛不壞 −10~20%）合在一起。 */
/* 霸王魂（#79 神行太保）：機率讓這一擊只吃一半，並把擋下的那一半反射回去。
   回傳實際要吃的傷害。次數用完 buff 自己消失。
   **有副作用**（扣次數、反射傷害），所以一次攻擊只能呼叫一次。 */
function rejectSwordAbsorb(dmg, mon, monDef) {
  const b = state.buffs.find(x => x.type === 'reject' && (x.charges || 0) > 0);
  if (!b || dmg <= 0) return dmg;
  if (rng() * 100 >= (b.flatBonus || 0)) return dmg;
  b.charges -= 1;
  const kept = Math.floor(dmg / 2);
  const reflected = dmg - kept;
  logMsg(`⚔️ 「霸王魂」擋下一半（剩 ${b.charges} 次），反射 ${reflected} 點傷害！`);
  /* 反射打的是**怪物**。不要用 takeReflectDamage()——那支是反過來的
     （怪物的反射盾把傷害彈回玩家身上），拿來用會變成自己扣血。 */
  if (mon && reflected > 0) {
    noteMonsterDamage(mon, reflected);
    mon.hp -= reflected;
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + reflected, 'normal');
    if (mon.hp <= 0 && monDef) killMonster(monDef, mon);
  }
  if (b.charges <= 0) {
    state.buffs = state.buffs.filter(x => x !== b);
    logMsg('⚔️ 霸王魂的次數用完了。');
  }
  return kept;
}

function playerDmgTakenMult() {
  return playerAilDmgTakenMult() * (1 + pDebuff('dmgTakenPct') / 100) * buffMult('dmgtaken').mult;
}

/* 光之盾（#66）：被攻擊時 10%~40% 機率**完全免除**這一次傷害，內部冷卻 5 秒。

   使用者 2026-08-09 兩次修正後的定版：一開始做成常駐減傷，但常駐對場上五隻怪的
   每一下都生效，等於憑空多一倍有效血量；改成觸發式之後又確認**是免傷一次不是減傷**——
   所以這支回傳的是「這一擊有沒有被整個吃掉」，不是傷害倍率。

   冷卻**只在成功免傷時**才進——擲骰失敗還在冷卻中的話，
   Lv1（10%）等於每 5 秒只有一次 10% 的機會，實際免傷率會掉到 2% 上下，
   那不是技能說明上寫的數字。

   **有副作用**（寫冷卻時間戳），所以只能在真的結算傷害時呼叫一次，
   不要拿去做預覽或估算。 */
function defenderNegates() {
  const pct = state.defenderProcPct || 0;
  if (!pct) return false;
  if (gameNow() < (state.defenderReadyAt || 0)) return false;
  if (rng() * 100 >= pct) return false;
  state.defenderReadyAt = gameNow() + (state.defenderProcCdSec || 5) * 1000;
  return true;
}

/* ---------------- 怪物技能 ----------------
   資料在 js/monster_skills.js（由 tools/import_monster_skills.js 從 rAthena 匯入）。
   每隻怪在自己攻擊的時候擲一次，命中的技能取代那一次普通攻擊。
   冷卻記在**怪物實體**上，所以同一種怪的不同隻各自獨立。 */
/* ---------------- 怪物身上的增益（#36）----------------
   官方有一大批「怪物對自己施加增益」的技能（NPC_POWERUP、CR_AUTOGUARD、
   CR_REFLECTSHIELD…），本作原本完全沒有「怪物身上的 buff」這個概念，
   所以那 80 幾條一直躺在未對照清單裡。

   一律存在怪物實例的 `mon.mbuff` 上（不是怪物定義），跟怪一起消滅，不寫進存檔。
     atkPct   攻擊力 +N%
     aspdPct  攻擊速度 +N%（縮短攻擊間隔）
     fleeFlat 迴避 +N 點（**點數不是%**：命中判定已經是差值制，
              百分比會被放大成幾十個百分點，20% 就足以把命中從 46% 打到 5%）
     cutPct   受到的傷害 −N%
     block    機率完全擋下玩家的攻擊（自動防禦）
     reflect  把受到的近距離傷害反彈 N% 回去
     maxRoll  傷害固定取最大值
     pneuma   光之障壁：擋下所有遠距離普攻（官方 AL_PNEUMA，10 秒）
     landprot 大地結界：腳邊 3.5 格內放不住玩家的地面技能（官方 SA_LANDPROTECTOR）
     stoneskin 石膚：物防 +N%、魔防 −N%（官方 NPC_STONESKIN）
     mmirror  魔法反射：N% 機率把打中自己的魔法彈回施法者（官方 NPC_MAGICMIRROR）
     hide     隱匿：打不到（普攻落空、技能傷害歸零；官方 TF_HIDING）
     assumptio 聖母之祈福：受到的所有傷害 −N%（官方 HP_ASSUMPTIO） */
const MON_BUFF_KEYS = ['atkPct', 'aspdPct', 'fleeFlat', 'cutPct', 'block', 'reflect', 'maxRoll', 'pneuma', 'landprot', 'stoneskin', 'mmirror', 'hide', 'assumptio'];
function monBuffAdd(mon, key, value, sec) {
  if (!mon || !MON_BUFF_KEYS.includes(key)) return;
  mon.mbuff = mon.mbuff || {};
  const cur = mon.mbuff[key];
  const until = gameNow() + sec * 1000;
  // 同一種增益不疊加，取較強的那個並刷新時間（不然怪會把自己疊到無敵）
  if (!cur || value >= cur.v) mon.mbuff[key] = { v: value, until };
  else cur.until = Math.max(cur.until, until);
}
function monBuff(mon, key) {
  const b = mon && mon.mbuff && mon.mbuff[key];
  if (!b) return 0;
  if (gameNow() >= b.until) { delete mon.mbuff[key]; return 0; }
  return b.v;
}
function monBuffList(mon) {
  if (!mon || !mon.mbuff) return [];
  return MON_BUFF_KEYS.filter(k => monBuff(mon, k) > 0);
}
/* 玩家打到怪物時，怪物身上的增益怎麼吃這一擊。
   回傳 { dmg, blocked, reflect }——blocked 代表整下被擋掉。 */
function monsterAbsorb(mon, dmg, isMelee) {
  if (!mon || !mon.mbuff) return { dmg, blocked: false, reflect: 0 };
  const blk = monBuff(mon, 'block');
  if (blk > 0 && rng() * 100 < blk) return { dmg: 0, blocked: true, reflect: 0 };
  const cut = monBuff(mon, 'cutPct');
  const out = cut > 0 ? Math.max(1, Math.round(dmg * (1 - cut / 100))) : dmg;
  const refPct = isMelee ? monBuff(mon, 'reflect') : 0;
  return { dmg: out, blocked: false, reflect: refPct > 0 ? Math.max(1, Math.round(out * refPct / 100)) : 0 };
}

/* 反射盾把傷害彈回玩家身上。走玩家的硬防／軟防，但**不會把玩家打死**——
   反射是自己打出去換來的，站著被自己的輸出反殺體驗太差（跟持續傷害同一個原則）。 */
function takeReflectDamage(monDef, amount) {
  amount *= Math.max(0, 1 - buffMult('reflectcut').flatBonus / 100);   // 聖冕加護
  const dmg = mitigatePlayerIncoming(amount, ...debuffedDef(state.defHard, state.defSoft));
  state.hp = Math.max(1, state.hp - dmg);
  logMsg(`🔁 ${monDef.name} 的反射盾彈回了 ${dmg} 點傷害！`);
  if (typeof showPlayerFloat === 'function') showPlayerFloat('-' + dmg, 'element-bad');
}

/* 玩家的反射（#17 的獸人領主 30% / 獸人戰士長 5% 那批卡片）。
   官方寫的是「受到近距離物理攻擊時，N% 的傷害反射給敵人」——
   反射的是**已經扣完防禦的實際傷害**，而且不吃怪物的防禦（官方反射無視 DEF）。 */
/* 鎧甲屬性的優先順序（同時插了兩張以上時取最前面那個）。
   順序是「愈稀有／愈極端的先」——巫婆與天使波利各自免疫一個屬性但對剋星吃雙倍，
   是有明確取捨的選擇；幽靈波利是全面小幅減傷，當墊底的預設比較合理。 */
/* 前三個是原本就有卡片的屬性，順序不能動（同時插兩張時要維持既有結果）。
   後面補齊其餘屬性：這份清單漏了哪個屬性，`armorEle_<那個屬性>` 就會**默默沒作用**——
   醬缸章魚卡片（水）就是這樣寫好了卻不生效（#126）。列全比列剛好安全。 */
const ARMOR_ELEMENT_PRIORITY = ['shadow', 'holy', 'ghost', 'water', 'fire', 'wind', 'earth', 'poison', 'undead'];

/* ranged：打的人是遠距離攻擊就不反射（使用者 2026-12-13：反射盾只彈近戰）。
   看的是攻擊距離（武器射程、技能射程），不是兩人站多遠：弓箭手貼臉射也是遠距離（rAthena BF_LONG） */
function applyPlayerReflect(mon, monDef, dmgTaken, ranged) {
  if (ranged) return;
  // 反射盾（#66）跟卡片的反射相加：官方兩者本來就是各自獨立的一份比率
  const shieldPct = buffMult('reflect').flatBonus;
  const pct = (state.cardReflectPct || 0) + shieldPct;
  if (!pct || !mon || dmgTaken <= 0) return;
  const back = Math.max(1, Math.round(dmgTaken * pct / 100));
  noteMonsterDamage(mon, back);
  // 攻城統計：這一下記成「反射盾」（有反射盾時）或「反射」（只有裝備的反射）
  const prevKind = _hitKind, prevWhat = _hitWhat;
  _hitKind = null; _hitWhat = shieldPct ? '反射盾' : '反射';
  try { mon.hp -= back; } finally { _hitKind = prevKind; _hitWhat = prevWhat; }
  noteDealtDamage(back);
  logMsg(`🔁 反射！對 ${monDef.name} 彈回 ${back} 點傷害。`);
  if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + back, 'normal');
  if (mon.hp <= 0) killMonster(monDef, mon);
}

/* 場上血量比例最低的「同伴」（不含自己），給 friendhpltmaxrate 用 */
function lowestHpAlly(mon) {
  let best = null, bestPct = 2;
  (state.monsters || []).forEach(m => {
    if (m === mon || m.hp <= 0 || !m.maxHp) return;
    const p = m.hp / m.maxHp;
    if (p < bestPct) { bestPct = p; best = m; }
  });
  return best;
}

/* 技能的觸發條件（官方 mob_skill_db 第 10、11 欄）。
   以前整欄被忽略，所以死靈那條「HP 低於 30% 才補血」變成每 5 秒無條件補一次。 */
function monsterSkillCondMet(e, mon) {
  const c = e.cond;
  if (!c) return true;
  const pct = mon.maxHp ? (mon.hp / mon.maxHp) * 100 : 100;
  if (c.hpLt != null && !(pct < c.hpLt)) return false;
  if (c.hpIn && !(pct >= c.hpIn[0] && pct <= c.hpIn[1])) return false;
  if (c.friendHpLt != null) {
    const f = lowestHpAlly(mon);
    if (!f || (f.hp / f.maxHp) * 100 >= c.friendHpLt) return false;
  }
  // 被遠距離攻擊時（官方 longrangeattacked）：看眼前這位是不是遠距離攻擊的
  if (c.ranged && !(playerAttackRange() >= RANGED_ATTACK_CELLS)) return false;
  // 地上有玩家的地面技能時（官方 groundattacked；咖般塔音沒東西可清就不放）
  if (c.ground && !playerGroundCount()) return false;
  return true;
}

/* 治療量走官方公式（rAthena `skill_calc_heal()` 的 AL_HEAL 分支）：
     floor((施法者等級 + INT) / 8) × (4 + 技能等級 × 8)
   以前是寫死的「最大HP × 15%」，對死靈（38 萬血）等於一次補 57,000，
   官方其實只有 floor((77+67)/8) × (4+11×8) = 18 × 92 = 1,656。
   血越厚的怪錯得越誇張——這就是使用者回報「補血量太誇張」的成因。 */
function monsterHealAmount(monDef, skillLv) {
  const lv = monDef.level || 1;
  const int_ = monDef.mobInt || 0;
  return Math.max(1, Math.floor((lv + int_) / 8) * (4 + (skillLv || 1) * 8));
}

function monsterSkillFor(mon, monDef) {
  let list = (typeof MONSTER_SKILLS !== 'undefined') && MONSTER_SKILLS[mon.defId];
  // 打王戰鬥（T51）：首領只用紅圈技能（js/boss_fight.js），
  // 例外是標了 normal 的單體技（金錢攻擊）：照一般技能放，看迴避（使用者 2026-11-26）
  if (monDef && monDef.isBoss && typeof bossRule === 'function' && bossRule(mon) === 'official') {
    // 照官方：範圍技以外的全部照一般技能放；殘影是追擊用的，已經貼身就不放
    list = bossSkillRows(mon.defId).filter(e => !bossIsZoneSkill(e.s) && !(e.s === 'MO_BODYRELOCATION' && monTargetDist(mon) <= 2));
  } else if (monDef && isTrueBoss(mon) && typeof tickBossFight === 'function') {
    list = (list || []).filter(e => typeof BOSS_OFFICIAL_SKILLS !== 'undefined' && BOSS_OFFICIAL_SKILLS[e.s] && BOSS_OFFICIAL_SKILLS[e.s].normal);
  }
  if (!list || !list.length) return null;
  const now = gameNow();
  mon.skCd = mon.skCd || {};
  for (const e of list) {
    // 冷卻是「同一個技能」共用的，帶條件與不帶條件的同名技能不各自計時
    if (now < (mon.skCd[e.s] || 0)) continue;
    if (!monsterSkillCondMet(e, mon)) continue;
    // 血已經滿了就不要浪費出手機會去補血（也避免刷一排無意義的訊息）
    if (e.heal) {
      const t = e.healFriend ? lowestHpAlly(mon) : mon;
      if (!t || t.hp >= t.maxHp) continue;
    }
    if (rng() * 100 >= e.rate) continue;
    mon.skCd[e.s] = now + e.cd * 1000;
    return e;
  }
  return null;
}

/* ---------------- 怪物端的暈眩 ----------------
   技能造成的暈眩走這條（不吃 BOSS 減半，維持既有平衡），卡片造成的走 applyAilment()。
   additive=true 時會疊加時長（滑動/睡魔/定位陷阱共用），否則直接覆蓋（衝鋒箭） */
function applyStun(mon, sec, additive) {
  const now = gameNow();
  const wasStunned = mon.stunnedUntil && now < mon.stunnedUntil;
  if (additive) {
    mon.stunnedUntil = Math.max(now, mon.stunnedUntil || 0) + sec * 1000;
  } else {
    mon.stunnedUntil = now + sec * 1000;
  }
  // 一併登記成正式的異常狀態，讓畫面上的狀態圖示看得到
  mon.ail = mon.ail || {};
  mon.ail.stun = Math.max(mon.ail.stun || 0, mon.stunnedUntil);
  // 只有從沒暈到暈才出聲，續暈不重放
  if (!wasStunned && typeof playStatusSound === 'function') playStatusSound('stun');
}

/* 冰凍、石化受到傷害就解除（rAthena status.cpp status_damage：SC_FREEZE、SC_STONE 為 RemoveOnDamaged；
   持續傷害走 status_zap，帶 flag 1「不解除狀態」）。所有打怪傷害都經過 noteMonsterDamage，掛在那裡。
   rAthena 石化先有一段「石化中」（SC_STONEWAIT）才完全石化，本作只有完全石化這一段，所以一律解除。 */
const BREAK_ON_DAMAGE_MSG = { freeze: '的冰塊被打碎了！', stone: '身上的石化被打碎了！' };
function breakFreezeOnDamage(mon) {
  if (!mon) return;
  if (mon.frozenByProc) wakeIfFrozen(mon);
  const def = MONSTERS[mon.defId];
  ['freeze', 'stone'].forEach(type => {
    if (!ailActive(mon, type)) return;
    const end = mon.ail[type];
    delete mon.ail[type];
    // 只收回這段不能動；同時掛著的昏迷等照舊
    if ((mon.stunnedUntil || 0) <= end) {
      const rest = ailList(mon).filter(t => MON_AILMENTS[t].immobile).map(t => mon.ail[t]);
      mon.stunnedUntil = rest.length ? Math.max(...rest) : 0;
    }
    if (def) logMsg(`${MON_AILMENTS[type].icon} ${def.name} ${BREAK_ON_DAMAGE_MSG[type]}`);
  });
}

// 冰凍術/石化術：被反制暈眩的目標，受到傷害就提前甦醒
function wakeIfFrozen(mon) {
  if (mon && mon.frozenByProc) {
    mon.stunnedUntil = gameNow();
    if (mon.ail) { delete mon.ail.stun; delete mon.ail.freeze; }
    mon.frozenByProc = false;
  }
}

/* 卡片觸發的異常狀態。trigger：'attack' 普攻命中後／'hit' 被打到後／'magic' 魔法技能命中後。
   type 可以寫成 'stun+curse+blind+stone'，代表隨機挑一種（火焰顱骨卡片）。

   `target`（#17 新增）：官方有一批卡片寫的是「對敵人**和自身**施毒」——
   代價跟效果綁在同一句話裡。只做敵人那半邊會讓毒液魔／諾博斯／皮影魔
   從「有取捨」變成「純賺」，那正是 #16 當初整張跳過那批卡的理由。
     'enemy'（預設）只打敵人／'self' 只打自己／'both' 兩邊各擲一次抗性
   自身那半邊走 applyPlayerAilment()，所以卡片的 ailResist_* 抗性照樣擋得下來。

   `melee`：官方寫「近距離物理攻擊時」的那幾張。本作以「手上不是弓」為準，
   跟反射盾（monsterAbsorb）用的是同一個判斷。 */
function tryCardAilments(trigger, mon) {
  if (!state.cardAilments) return;
  const list = state.cardAilments[trigger];
  if (!list || !list.length) return;
  const monDef = mon ? MONSTERS[mon.defId] : null;
  const melee = !isBowWeapon(getEquipBaseItemId('weapon'));
  list.forEach(e => {
    if (e.melee && !melee) return;
    if (rng() * 100 >= e.chance) return;
    const pool = String(e.type).split('+');
    const type = pool[Math.floor(rng() * pool.length)];
    const tgt = e.target || 'enemy';
    if (tgt !== 'self' && mon && monDef) applyAilment(mon, monDef, type);
    if (tgt !== 'enemy') applyPlayerAilment(type);
  });
}

/* ---------------- 獵人陷阱：被動觸發（攻擊時機率/固定觸發，各自獨立冷卻）---------------- */
// 陷阱已改成官方的放置型場地技（工作 4，ground_trap），不再是攻擊時機率觸發的被動
const TRAP_SKILL_IDS = [];
function tryTrapProcs(target, monDef) {
  if (!state.learnedSkills) return;
  if (!state.trapReadyAt) state.trapReadyAt = {};
  TRAP_SKILL_IDS.forEach(skillId => {
    const lv = state.learnedSkills[skillId];
    if (!lv) return;
    const readyAt = state.trapReadyAt[skillId] || 0;
    if (gameNow() < readyAt) return;

    const sk = findSkillById(skillId);
    let proc = false;
    if (sk.procChance == null) {
      proc = true; // 定時爆炸陷阱：無機率判定，冷卻好就必定觸發
    } else {
      const baseChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
      const chance = Math.min(100, baseChance + (state.trapChanceBonusPct || 0));
      proc = rng() * 100 < chance;
    }
    if (!proc) return;

    const cdSec = Math.max(1, (sk.internalCooldown || 10) - (state.trapCdReductionSec || 0));
    state.trapReadyAt[skillId] = gameNow() + cdSec * 1000;

    if (sk.trapEffect === 'stun') {
      applyStun(target, sk.stunSec || 1, true);
      logMsg(`💥 「${sk.name}」觸發！${monDef.name} 暈眩了！`);
    } else if (sk.trapEffect === 'hitDebuff') {
      const hitDebuff = Array.isArray(sk.hitDebuff) ? sk.hitDebuff[lv - 1] : sk.hitDebuff;
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      target.debuffHit = hitDebuff;
      target.debuffHitEnd = gameNow() + dur * 1000;
      logMsg(`💥 「${sk.name}」觸發！${monDef.name} 的命中下降了！`);
    } else if (sk.trapEffect === 'damage') {
      const mult = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
      const elemMult = getElementMultiplierVsMonster(sk.element || 'none', monDef, target);
      const dmg = mitigateDamage(skillBaseDamage(false, monDef, elemMult) * mult, ...defOf(monDef));
      noteMonsterDamage(target, dmg);
      target.hp -= dmg;
      logMsg(`💥 「${sk.name}」觸發！對 ${monDef.name} 造成 ${dmg} 點傷害！`);
      if (target.hp <= 0) killMonster(monDef, target);
    } else if (sk.trapEffect === 'damageAoe') {
      const mult = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
      logMsg(`💥 「${sk.name}」觸發！範圍爆炸！`);
      for (let i = state.monsters.length - 1; i >= 0; i--) {
        const mon = state.monsters[i];
        if (!mon) continue;
        const mDef = MONSTERS[mon.defId];
        const elemMult = getElementMultiplierVsMonster(sk.element || 'none', mDef, mon);
        const dmg = mitigateDamage(skillBaseDamage(false, mDef, elemMult) * mult, ...defOf(mDef));
        noteMonsterDamage(mon, dmg);
        mon.hp -= dmg;
        logMsg(`  → 對 ${mDef.name} 造成 ${dmg} 點傷害！`);
        if (mon.hp <= 0) killMonster(mDef, mon);
      }
    }
  });
}

/* ---------------- 冰凍術/石化術：被攻擊時機率反制暈眩並造成魔法傷害（各自獨立冷卻）---------------- */
/* 冰凍術、石化術早已改回主動（T9），這兩個 id 卻留在這裡：沒有 procChance，機率判定恆過，
   學了就每 10 秒受擊必觸發、石化術還會把怪的 HP 算成 NaN。2026-11-12 清空——冰凍術改走 procCast 的 hit 觸發。 */
const MAGIC_STUN_SKILL_IDS = [];
function tryMagicStunProcs(mon, monDef) {
  if (!state.learnedSkills) return;
  if (!state.magicStunReadyAt) state.magicStunReadyAt = {};
  MAGIC_STUN_SKILL_IDS.forEach(skillId => {
    const lv = state.learnedSkills[skillId];
    if (!lv) return;
    const readyAt = state.magicStunReadyAt[skillId] || 0;
    if (gameNow() < readyAt) return;

    const sk = findSkillById(skillId);
    const chance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
    if (rng() * 100 >= chance) return;

    const cdSec = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
    state.magicStunReadyAt[skillId] = gameNow() + cdSec * 1000;

    const stunSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 10);
    const dmgMult = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
    const elemMult = getElementMultiplierVsMonster(sk.element || 'none', monDef, mon);
    const dmg = mitigateDamage(state.matk * dmgMult * elemMult, ...defOf(monDef, 1, true));
    noteMonsterDamage(mon, dmg);
    mon.hp -= dmg;
    // 先扣血再凍：反過來的話自己這一下就把冰打碎
    if (mon.hp > 0) { applyStun(mon, stunSec, true); mon.frozenByProc = true; }
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', sk.element || null);
    logMsg(`❄️ 「${sk.name}」觸發！${monDef.name} 暈眩了，並受到 ${dmg} 點魔法傷害！`);
    if (mon.hp <= 0) killMonster(monDef, mon);
  });
}

// 長矛刺擊：被攻擊時機率反制，對攻擊者造成傷害並使其暈眩（需裝備矛類武器，不影響原本受到的傷害）
/* 傷害增壓／巧打（#58 二版）：普攻命中後機率追加一段傷害＋異常狀態。

   使用者把這兩個從主動技改成被動，所以不扣 SP、不佔技能冷卻，
   改用各自的內部冷卻節流（`state.onAttackStrikeReadyAt[技能id]`）。
   傷害走跟技能一樣的官方鏈（`skillBaseDamage`），所以體型／屬性／武器浮動都吃得到。 */
function tryOnAttackStrikes(target, monDef) {
  const list = state.onAttackStrikes;
  if (!list || !list.length || !target || target.hp <= 0) return;
  if (!state.onAttackStrikeReadyAt) state.onAttackStrikeReadyAt = {};
  const now = gameNow();
  for (const e of list) {
    if (target.hp <= 0) break;
    if (now < (state.onAttackStrikeReadyAt[e.id] || 0)) continue;
    if (rng() * 100 >= e.chance) continue;
    state.onAttackStrikeReadyAt[e.id] = now + e.cdSec * 1000;

    const elemMult = getElementMultiplierVsMonster('neutral', monDef, target);
    const dmg = mitigateDamage(
      skillBaseDamage(false, monDef, elemMult) * e.mult * cardTargetDmgMult(monDef) * ailDmgTakenMult(target),
      ...defOf(monDef, 1, false, target)) + raceFlatBonus(monDef);
    noteMonsterDamage(target, dmg);
    target.hp -= dmg;
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal');
    logMsg(`⚔️ 「${e.name.split(' ')[0]}」發動！追加 ${dmg} 點傷害！`);
    ailBreakOnDamage(target, monDef);

    if (e.inflict && target.hp > 0) {
      const ic = Array.isArray(e.inflict.chance) ? e.inflict.chance[e.lv - 1] : e.inflict.chance;
      if (rng() * 100 < ic) {
        const pool = String(e.inflict.type).split('+');
        applyAilment(target, monDef, pool[Math.floor(rng() * pool.length)]);
      }
    }
    if (target.hp <= 0) killMonster(monDef, target);
  }
}

/* 沉默之術（#95）：普攻機率讓目標沉默。使用者指定「20% 機率、冷卻 10 秒」，
   所以機率過了還要看內部冷卻——不然一場戰鬥裡目標幾乎不會有能開口的時候。
   走 `applyAilment()`，BOSS 的持續時間自動減半、免疫種族自動擋下。 */
function tryPriestProcs(target, monDef) {
  if (!state.hasAttackSilenceProc || !target || target.hp <= 0) return;
  const now = gameNow();
  if (now < (state.attackSilenceReadyAt || 0)) return;
  if (rng() * 100 >= (state.attackSilenceChance || 0)) return;
  state.attackSilenceReadyAt = now + (state.attackSilenceCooldownSec || 10) * 1000;
  if (applyAilment(target, monDef, 'silence', { sec: state.attackSilenceSec || 8 })) {
    logMsg(`🤐 沉默之術發動！${monDef.name} 沉默了！`);
  }
}

/* 野蠻凶砍（#60）：buff 在身上時，普攻機率削弱目標的物攻或物防。
   兩個機率各擲各的（官方就是兩個獨立數字），所以可能一次同時中兩個。 */
function tryMeltdown(target, monDef) {
  if (!target || target.hp <= 0) return;
  /* 來源有兩個（#133）：野蠻凶砍那個主動 buff，以及卡片。
     官方寫「破壞武器／鎧甲」的卡片（闇●神工匠 哈沃得）在本作走同一條路——
     裝備損壞永久 N/A，照 #60 訂下的慣例換成降對方物攻／物防。
     兩個來源的機率各自獨立，同時有就都擲。 */
  const fromCard = (getCardBonus('meltdownAtkChance') || getCardBonus('meltdownDefChance'))
    ? { atkChance: getCardBonus('meltdownAtkChance'), defChance: getCardBonus('meltdownDefChance'),
        debuffMult: 0.8, debuffSec: 10 }
    : null;
  const b = state.buffs.find(x => x.type === 'meltdown') || fromCard;
  if (!b) return;
  const ms = (b.debuffSec || 10) * 1000;
  if (rng() * 100 < (b.atkChance || 0)) {
    target.debuffAtk = b.debuffMult || 0.8;
    target.debuffAtkEnd = gameNow() + ms;
    logMsg(`🔥 野蠻凶砍：${monDef.name} 的攻擊力下降了！`);
  }
  if (rng() * 100 < (b.defChance || 0)) {
    target.debuffDef = b.debuffMult || 0.8;
    target.debuffDefEnd = gameNow() + ms;
    logMsg(`🔥 野蠻凶砍：${monDef.name} 的防禦力下降了！`);
  }
}

/* 手推車加速（#60）：官方是移速 +20% 的主動 buff，本作沒有移動，
   比照騎乘術與月夜貓改成**生怪加速**。使用者指定做成會自己續的被動——
   持續 60 秒、冷卻 10 秒，所以有大約 86% 的時間開著。 */
function tickCartBoost() {
  if (!state.hasCartBoost) return;
  const now = gameNow();
  if (state.buffs.some(b => b.type === 'spawnspeed')) return;
  if (now < (state.cartBoostReadyAt || 0)) return;
  state.cartBoostReadyAt = now + (state.cartBoostDurSec + state.cartBoostCdSec) * 1000;
  state.buffs.push({ type: 'spawnspeed', mult: state.cartBoostMult,
    msRemaining: state.cartBoostDurSec * 1000, skillId: 'ws_cartboost' });
}

/* 屬性別的傷害加成 buff（#59 致命塗毒的「毒傷害 +100%」）。
   buff 型別寫成 `eledmg_<屬性>`，所以之後要做「火傷害+N%」不必再改這裡。 */
function elementDmgMult(ele) {
  if (!ele || !state.buffs || !state.buffs.length) return 1;
  return buffMult('eledmg_' + ele).mult;
}

/* 致命塗毒（#59）：打到**中毒**的敵人時觸發。

   官方是主動 buff、消耗毒藥瓶×1、自己攻擊時再去讓對方中毒；
   使用者改成被動並反過來——先中毒才觸發，瓶子只當門票不消耗。
   所以毒的來源（塗毒、毒刃、卡片異常狀態）自然變成這個職業的前置，
   官方那條「先上毒再爆發」的節奏用不同的形狀保住了。 */
const EDP_BOTTLE_ITEM = 'poison_bottle';

/* 這隻怪中毒了沒。

   **本作有兩套毒**，兩套都算：
     `mon.poisonDotEnd` —— 塗毒／施毒那條舊的持續傷害（applyPoisonDot）
     `mon.ail.poison`   —— #29 的異常狀態系統（applyAilment）
   只認其中一套會很難發現：刺客自己的塗毒走的是**舊那條**，
   只判 ailActive 的話，這個職業用自己的招數反而觸發不了自己的技能。 */
function monPoisoned(mon) {
  if (!mon) return false;
  if (ailActive(mon, 'poison')) return true;
  return !!(mon.poisonDotEnd && gameNow() < mon.poisonDotEnd);
}

function tryEdpProc(target) {
  if (!state.hasEdpProc || !target) return;
  if (gameNow() < (state.edpReadyAt || 0)) return;
  if (!monPoisoned(target)) return;
  // 身上要有毒藥瓶（不消耗）
  if (typeof getItemQty === 'function' && getItemQty(EDP_BOTTLE_ITEM) <= 0) return;
  state.edpReadyAt = gameNow() + state.edpCdSec * 1000;
  const ms = state.edpDurSec * 1000;
  state.buffs.push({ type: 'weaponatk', mult: state.edpWeaponMult, msRemaining: ms, skillId: 'asc_edp' });
  state.buffs.push({ type: 'eledmg_poison', mult: state.edpPoisonMult, msRemaining: ms, skillId: 'asc_edp' });
  logMsg(`☠️ 致命塗毒發動！裝備ATK ×${state.edpWeaponMult}、毒屬性傷害 ×${state.edpPoisonMult}，持續 ${state.edpDurSec} 秒。`);
  recomputeDerived(false);
}

/* 黑暗瞬間（#59）：普攻機率觸發的**物理**範圍追擊。

   既有的三個範圍被動（火之獵殺、火柱攻擊、霜凍之術）走的都是 `state.matk`，
   這支不能共用——官方黑暗瞬間是近距離物理，傷害要走 weaponChainDamage 那條鏈，
   體型／屬性／武器浮動才會照官方只作用在武器 ATK 上。 */
function tryPhysAoeStrikes(monDef) {
  const list = state.physAoeStrikes;
  if (!list || !list.length || !state.monsters || !state.monsters.length) return;
  if (!state.physAoeReadyAt) state.physAoeReadyAt = {};
  const now = gameNow();
  for (const e of list) {
    if (now < (state.physAoeReadyAt[e.id] || 0)) continue;
    if (rng() * 100 >= e.chance) continue;
    if (e.cdSec) state.physAoeReadyAt[e.id] = now + e.cdSec * 1000;
    logMsg(`🌑 「${e.name.split(' ')[0]}」發動！`);
    for (let i = state.monsters.length - 1; i >= 0; i--) {
      const mon = state.monsters[i];
      if (!mon) continue;
      const md = MONSTERS[mon.defId];
      if (!md) continue;
      const elemMult = getElementMultiplierVsMonster(e.element, md, mon) * elementDmgMult(e.element);
      const dmg = mitigateDamage(
        skillBaseDamage(false, md, elemMult) * e.mult * cardTargetDmgMult(md) * ailDmgTakenMult(mon),
        ...defOf(md, 1, false, mon)) + raceFlatBonus(md);
      noteMonsterDamage(mon, dmg);
      mon.hp -= dmg;
      wakeIfFrozen(mon);
      pushCombatLog(`  → 對 ${md.name} 造成 ${dmg} 點傷害！`);
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal');
      ailBreakOnDamage(mon, md);
      if (e.inflict && mon.hp > 0) {
        const ic = Array.isArray(e.inflict.chance) ? e.inflict.chance[e.lv - 1] : e.inflict.chance;
        if (rng() * 100 < ic) {
          const pool = String(e.inflict.type).split('+');
          applyAilment(mon, md, pool[Math.floor(rng() * pool.length)]);
        }
      }
      if (mon.hp <= 0) killMonster(md, mon);
    }
    if (typeof renderLog === 'function') renderLog();
  }
}

/* 咖般塔音（#63）：普攻機率讓**全場**暈眩，每次觸發**消耗**藍色與黃色魔力礦石各 1 個。

   官方是消耗兩顆礦石去消除地面效果——本作沒有可以消的對象（怪物沒有地面技能），
   所以使用者把它改成控場。

   礦石第一版是「帶著就好、不消耗」（比照致命塗毒的毒藥瓶），
   使用者 2026-08-09 改成**照官方消耗**：全場 50% 暈眩太強，得有持續成本，
   「要嘛準備好物品，要嘛放棄」。所以這一招的續航直接綁在礦石庫存上——
   藍 10 隻、黃 12 隻可遇怪會掉，補給跟得上才用得起。

   **先扣礦石再擲骰**：官方是施放就消耗，命不命中是另一回事；
   而且若改成「擲中才扣」，冷卻已經先寫下去了，等於有機率白嫖一次冷卻。 */
const GANBANTEIN_STONES = ['blue_gemstone', 'yellow_gemstone'];
// 四種屬性抵抗藥水各自要的配藥等級（#72）
const ELE_RESIST_PHARMACY_LV = { fire: 5, water: 6, earth: 7, wind: 8 };
/* 詩人／舞孃的普攻觸發被動（#68）。三組各自獨立擲骰、各自獨立冷卻：

     aoeAilmentProcs  冷笑話（全體冰凍）／驚聲尖叫（全體暈眩 0.5 秒）／醜陋之舞（全體暈眩 1 秒）
     aoeMagicProcs    不諧和音（全體無屬性魔法 MATK 110~150%）
     dualAilmentProcs 陣痛之聲／眨眼之誘（單體，混亂與出血各擲一次）

   冷卻時間戳存在 `state.songProcReadyAt[技能id]`，跟其他 proc 一樣不進 recomputeDerived，
   所以重算不會把冷卻洗掉。 */
function trySongProcs(target, monDef) {
  if (!state.songProcReadyAt) state.songProcReadyAt = {};
  const now = gameNow();
  const ready = (p) => now >= (state.songProcReadyAt[p.id] || 0);
  const arm = (p) => { state.songProcReadyAt[p.id] = now + (p.cdSec || 0) * 1000; };

  (state.aoeAilmentProcs || []).forEach(p => {
    if (!state.monsters || !state.monsters.length) return;
    if (!ready(p) || rng() * 100 >= p.chance) return;
    arm(p);
    let hit = 0;
    state.monsters.forEach(mon => {
      const md = MONSTERS[mon.defId];
      if (!md) return;
      if (applyAilment(mon, md, p.ailment, { sec: p.sec })) hit++;
    });
    if (hit) logMsg(`🎵 「${p.name}」發動！${hit} 隻敵人中招。`);
  });

  (state.aoeMagicProcs || []).forEach(p => {
    if (!state.monsters || !state.monsters.length) return;
    if (!ready(p) || rng() * 100 >= p.chance) return;
    arm(p);
    logMsg(`🎵 「${p.name}」發動！`);
    for (let i = state.monsters.length - 1; i >= 0; i--) {
      const mon = state.monsters[i];
      if (!mon) continue;
      const md = MONSTERS[mon.defId];
      if (!md) continue;
      const em = getElementMultiplierVsMonster(p.element, md, mon);
      const dmg = mitigateDamage(skillBaseDamage(true, md, em) * p.mult * cardTargetDmgMult(md, true) * ailDmgTakenMult(mon),
        ...defOf(md, 1, true, mon));
      noteMonsterDamage(mon, dmg);
      mon.hp -= dmg;
      ailBreakOnDamage(mon, md);
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', p.element);
      if (mon.hp <= 0) killMonster(md, mon);
    }
  });

  (state.dualAilmentProcs || []).forEach(p => {
    if (!target || target.hp <= 0 || !monDef) return;
    if (!ready(p) || rng() * 100 >= p.chance) return;
    arm(p);
    const got = [];
    p.ailments.forEach(a => {
      if (rng() * 100 >= (a.chance || 0)) return;
      if (applyAilment(target, monDef, a.type)) got.push(MON_AILMENTS[a.type].name);
    });
    if (got.length) logMsg(`🎵 「${p.name}」發動！${monDef.name} 陷入${got.join('與')}。`);
  });
}

/* ---------------- 流氓的普攻觸發被動（#69）----------------
   官方 17 個技能裡有 9 個是主動技，使用者 2026-08-10 指定全部改成普攻觸發的被動
   （偷錢、卸除×4、潛擊、脅持、緊密的約束），各自帶內部冷卻。
   冷卻時間戳跟詩人那批共用 `state.songProcReadyAt`——那本來就是一張以技能 id 為 key 的表。 */
function tryRogueProcs(target, monDef) {
  if (!state.songProcReadyAt) state.songProcReadyAt = {};
  const now = gameNow();
  const ready = (id, cd) => {
    if (now < (state.songProcReadyAt[id] || 0)) return false;
    state.songProcReadyAt[id] = now + (cd || 0) * 1000;
    return true;
  };

  /* 偷錢：官方是主動技、成功率 1~10%，本作改成普攻觸發。
     使用者指定 DEX 99 時 +20%、LUK 99 時 +10%（線性換算），
     偷到的錢是「打死這隻怪會拿到的金額」的 10%。 */
  if (state.stealCoinChance && target && monDef) {
    const dexB = (state.stats.dex / 99) * state.stealCoinDexMax;
    const lukB = (state.stats.luk / 99) * state.stealCoinLukMax;
    const chance = state.stealCoinChance + dexB + lukB;
    if (rng() * 100 < chance && ready('rg_stealcoin', state.stealCoinCdSec)) {
      const full = Math.round((3 + (monDef.level || 1) * 1.4) * buffMult('gold').mult);
      const got = Math.max(1, Math.round(full * state.stealCoinPct / 100));
      state.gold += got; zenyIn('mob', got);
      if (state.dpsTracker) state.dpsTracker.gold += got;
      logMsg(`💰 偷錢成功！從 ${monDef.name} 身上摸走了 ${got}z。`);
    }
  }

  /* 所有卸除（#79 神行太保）：一次判定、四個一起發動。
     借用既有的 stripProcs 定義（種類與倍率照那四個技能自己的設定），
     只換掉「各自擲骰」這件事——所以四個必須都已經學過。 */
  const fs = state.fullStrip;
  if (fs && target && target.hp > 0 && monDef && (state.stripProcs || []).length
      && rng() * 100 < fs.chance && ready('st_fullstrip', fs.cdSec)) {
    state.stripProcs.forEach(p => {
      let kind = p.kind, mult = p.mult;
      if (p.kind === 'matk' && !(monDef.matk > 0)) { kind = 'atk'; mult = p.fallbackMult; }
      applyStrip(target, p.id, kind, mult, fs.durSec);
    });
    logMsg(`🗡️ 「所有卸除」得手！${monDef.name} 的四項能力全部下降（${fs.durSec} 秒）。`);
  }

  // 卸除四連：各自擲骰、各自冷卻、各佔一格，所以會疊在一起
  (state.stripProcs || []).forEach(p => {
    if (!target || target.hp <= 0 || !monDef) return;
    if (rng() * 100 >= p.chance) return;
    if (!ready(p.id, p.cdSec)) return;
    /* 卸除頭盔官方削的是 INT。使用者指定改成 MATK −25%，怪沒有 MATK 就 ATK −10%。
       **本作目前沒有任何一隻怪帶 matk 欄位**（2,538 隻全部沒有），所以實務上一律走 ATK 那條，
       MATK 分支是留給日後真的給怪物加 MATK 時用的。 */
    let kind = p.kind, mult = p.mult;
    if (p.kind === 'matk' && !(monDef.matk > 0)) { kind = 'atk'; mult = p.fallbackMult; }
    applyStrip(target, p.id, kind, mult, p.durSec);
    logMsg(`🗡️ 「${p.name}」得手！${monDef.name} 的${p.label}下降了。`);
  });

  // 潛擊：範圍物理 + 異常 + 讓被打中的目標受到的傷害上升
  if (state.raidProc && state.monsters && state.monsters.length) {
    const p = state.raidProc;
    if (rng() * 100 < p.chance && ready('rg_raid', p.cdSec)) {
      logMsg(`🌑 「${p.name}」發動！`);
      for (let i = state.monsters.length - 1; i >= 0; i--) {
        const mon = state.monsters[i];
        if (!mon) continue;
        const md = MONSTERS[mon.defId];
        if (!md) continue;
        const em = getElementMultiplierVsMonster('neutral', md, mon);
        const dmg = mitigateDamage(
          weaponChainDamage(md, em, false) * p.mult * cardTargetDmgMult(md) * ailDmgTakenMult(mon),
          ...defOf(md, 1, false, mon)) + raceFlatBonus(md);
        noteMonsterDamage(mon, dmg);
        mon.hp -= dmg;
        ailBreakOnDamage(mon, md);
        if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal');
        if (mon.hp > 0) {
          if (rng() * 100 < p.ailChance) {
            applyAilment(mon, md, rng() < 0.5 ? 'stun' : 'blind');
          }
          mon.dmgTakenBoost = 1 + p.dmgTakenPct / 100;
          mon.dmgTakenBoostEnd = gameNow() + p.boostSec * 1000;
        }
        if (mon.hp <= 0) killMonster(md, mon);
      }
    }
  }

  // 脅持：官方的位移做不了（本作沒有座標），只留傷害那半
  // 闇●盜賊卡五件套（blockSnatch）：官方「不能使用脅持」——裝了套裝就封印這招
  if (state.intimidateProc && target && target.hp > 0 && monDef) {
    if (getCardBonus('blockSnatch') > 0) {
      logMsg(`🚫 闇●盜賊卡片套裝封印了「脅持」。`);
    } else {
    const p = state.intimidateProc;
    if (rng() * 100 < p.chance && ready('rg_intimidate', p.cdSec)) {
      const em = getElementMultiplierVsMonster('neutral', monDef, target);
      const dmg = mitigateDamage(
        weaponChainDamage(monDef, em, false) * p.mult * cardTargetDmgMult(monDef) * ailDmgTakenMult(target),
        ...defOf(monDef, 1, false, target)) + raceFlatBonus(monDef);
      noteMonsterDamage(target, dmg);
      target.hp -= dmg;
      logMsg(`🤝 「${p.name}」！對 ${monDef.name} 造成 ${dmg} 點傷害。`);
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal');
      if (target.hp <= 0) killMonster(monDef, target);
    }
    }
  }

  // 緊密的約束：官方是雙方定身，本作改成互相拉開迴避差距
  if (state.closeConfineProc && target && target.hp > 0 && monDef) {
    const p = state.closeConfineProc;
    if (rng() * 100 < p.chance && ready('rg_closeconfine', p.cdSec)) {
      target.debuffFlee = p.enemyFleeCut;
      target.debuffFleeEnd = gameNow() + p.durSec * 1000;
      state.buffs = state.buffs.filter(b => b.skillId !== 'rg_closeconfine');
      state.buffs.push({ type: 'flee', mult: 1, flatBonus: p.selfFlee, msRemaining: p.durSec * 1000, skillId: 'rg_closeconfine' });
      logMsg(`➰ 「${p.name}」！${monDef.name} 的迴避 −${p.enemyFleeCut}，自身迴避 +${p.selfFlee}，持續 ${p.durSec} 秒。`);
    }
  }
}

/* ---------------- 武僧：氣球體、連段與普攻觸發（#70）----------------

   三個進入點：
     tickSpirits()   每秒跑一次：補球、滿球時自動開爆氣、爆氣中滿球時自動開金剛不壞
     tryMonkProcs()  普攻命中後：吸氣、真劍百破道、浸透勁、彈指神通、發勁
     tryMonkCombo()  普攻命中後：六合拳 →（50%）連環全身掌 →（30%）猛龍誇強 →（20%）阿修羅霸凰拳

   氣球體 `state.spirits` **不歸 recomputeDerived 管**——它是跨 tick 的資源，
   跟冷卻時間戳同性質。上限 `state.spiritsMax` 才是技能給的設定值，每次重算會刷新，
   所以把蓄氣點數退掉時要順手把多出來的球夾回去（在 tickSpirits 開頭）。 */
// 發勁的自傷下限：HP 低於這個比例就不放（跟聖十字審判的 25% 同一組平衡參數）
const MONK_BALKYOUNG_HP_FLOOR = 0.25;
// 武術宗師（#79）：氣球體上限從 5 提高到 7，讓新增的兩招不會擠掉阿修羅的 5 顆
const CHAMPION_SPIRITS_MAX = 7;
function monkExplosionActive() {
  // 潛龍昇天（修羅）期間維持爆氣狀態
  return state.buffs.some(b => b.skillId === 'mo_explosionspirits' || b.skillId === 'sr_raisingdragon');
}
// 這一擊有沒有落在真劍百破道開的視窗裡（浸透勁與彈指神通的發動條件）
function monkBladeStopActive() {
  return gameNow() < (state.bladeStopEnd || 0);
}
/* 武僧各種追擊共用的一發傷害。
     ignoreDef  true＝完全不走減傷（浸透勁與阿修羅霸凰拳，官方就是無視防禦）
     defScale   >0 時傷害再隨目標的裝備防禦上升（浸透勁專用）
   回傳目標是否還活著，連段靠這個決定要不要往下接。 */
/* 一招在畫面上拆成幾段數字（使用者 2026-11-27：音速投擲要跳 8 下＋黃字總和）。
   段數照 rAthena HitCount（js/skill_hits_data.js），sk.visHits 可覆寫。只影響顯示，傷害照算一次。 */
function skillVisHits(sk, lv) {
  if (!sk) return 1;
  const v = sk.visHits != null ? sk.visHits : (typeof SKILL_VIS_HITS !== 'undefined' ? SKILL_VIS_HITS[sk.id] : null);
  const n = Array.isArray(v) ? v[Math.min(v.length, Math.max(1, lv || 1)) - 1] : v;
  return Math.max(1, n | 0);
}
function monkStrike(target, monDef, mult, opts) {
  const o = opts || {};
  const em = getElementMultiplierVsMonster('neutral', monDef, target);
  let raw = weaponChainDamage(monDef, em, false) * mult
    * cardTargetDmgMult(monDef) * ailDmgTakenMult(target);
  if (o.defScale) raw *= 1 + (monDef.def || 0) / o.defScale;
  // 真劍百破道視窗：官方寫的就是「對被抓住的目標，彈指神通與浸透勁傷害 +50%」
  if (o.bladeStopBonus && monkBladeStopActive() && state.bladeStop) {
    raw *= 1 + state.bladeStop.dmgBonusPct / 100;
  }
  const dmg = (o.ignoreDef
    ? Math.max(1, Math.round(raw))
    : mitigateDamage(raw, ...defOf(monDef, 1, false, target))) + raceFlatBonus(monDef) + (o.flat || 0);
  noteMonsterDamage(target, dmg);
  target.hp -= dmg;
  ailBreakOnDamage(target, monDef);
  if ((o.hits || 1) > 1 && typeof showSkillHitNumbers === 'function') {
    showSkillHitNumbers(target.id, dmg, o.hits);
    if (!_allyActing && typeof playPlayerMultiSwing === 'function') playPlayerMultiSwing(o.hits);   // 連擊：角色照段數連揮
  }
  else if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal');
  logMsg(`${o.icon || '👊'} 「${o.name}」造成 ${dmg} 點傷害！${o.suffix || ''}`);
  if (target.hp <= 0) { killMonster(monDef, target); return false; }
  return true;
}
function enterExplosion(e) {
  state.buffs.push({ type: 'crit', mult: 1, flatBonus: e.critFlat, msRemaining: e.durSec * 1000, skillId: 'mo_explosionspirits' });
  if (e.spRegenPct) {
    state.buffs.push({ type: 'sprate', mult: Math.max(0, 1 + e.spRegenPct / 100), msRemaining: e.durSec * 1000, skillId: 'mo_explosionspirits' });
  }
  logMsg(`🔥 「${e.name}」發動！暴擊率 +${e.critFlat}，持續 ${e.durSec} 秒（SP 自然回復減半）。`);
  tryChainSpells('mo_explosionspirits');   // 戰神龍爪拳套 +10：爆氣後自動念咒狂蓄氣
}
/* 裝備自動念咒給的氣球體：沒學蓄氣的職業也拿得到（上限 5、10 分鐘，照 rAthena），不會自己補球。
   spiritsFromItem 由 recomputeDerived 依 itemSpiritsUntil 重設 */
const ITEM_SPIRITS_MAX = 5, ITEM_SPIRITS_MS = 600000;
function gainItemSpirits(n) {
  if (!state.spiritsMax || state.spiritsFromItem) {
    state.itemSpiritsUntil = gameNow() + ITEM_SPIRITS_MS;
    state.spiritsMax = ITEM_SPIRITS_MAX;
    state.spiritsFromItem = true;
  }
  const before = state.spirits || 0;
  if (before >= state.spiritsMax) return false;
  state.spirits = Math.min(state.spiritsMax, before + n);
  return true;
}
function tickSpirits() {
  // 蓄氣沒點（或被退點）時，手上的球一律歸零／夾回上限
  if (!state.spiritsMax) { state.spirits = 0; state.spiritRefillAt = 0; return; }
  if ((state.spirits || 0) > state.spiritsMax) state.spirits = state.spiritsMax;
  const now = gameNow();

  if ((state.spirits || 0) < state.spiritsMax && !state.spiritsFromItem) {
    if (!state.spiritRefillAt) state.spiritRefillAt = now + state.spiritRefillSec * 1000;
    if (now >= state.spiritRefillAt) {
      state.spirits = (state.spirits || 0) + 1;
      state.spiritRefillAt = now + state.spiritRefillSec * 1000;
    }
  } else {
    state.spiritRefillAt = 0;
  }

  /* 振氣注入：滿球時分 1 顆給氣球體沒滿的武僧系隊友（只由主角分；有爆氣時只在爆氣中分，免得搶掉引爆）。 */
  const kt = state.kiTranslation;
  if (kt && !_allyActing && (state.spirits || 0) >= state.spiritsMax && now >= (state._kiAt || 0)
      && (!state.explosionSpirits || monkExplosionActive())) {
    const mates = allyList().filter(a => a.spiritsMax && (a.spirits || 0) < a.spiritsMax);
    if (mates.length) {
      const a = mates[Math.floor(rng() * mates.length)];
      a.spirits = (a.spirits || 0) + 1;
      state.spirits -= 1;
      state._kiAt = now + (kt.cdSec || 5) * 1000;
    }
  }
  /* 爆氣：滿球自動引爆。暴擊走 crit buff 的 flatBonus（playerAttack 本來就在讀），
     SP 回復 −50% 走 sprate（passiveRegen 本來就在讀）——兩個都是既有的消費點。 */
  const e = state.explosionSpirits;
  if (e && (state.spirits || 0) >= e.cost && !monkExplosionActive()) {
    state.spirits -= e.cost;
    enterExplosion(e);
  }

  /* 金剛不壞：爆氣中再湊滿 5 顆就自動開。
     內部冷卻 60 秒是本作自訂的——不設的話它會把每一輪的球全吃掉，
     阿修羅霸凰拳永遠等不到 5 顆。 */
  const s = state.steelBody;
  if (s && monkExplosionActive() && (state.spirits || 0) >= s.cost
      && now >= (state.steelBodyReadyAt || 0)
      && !state.buffs.some(b => b.skillId === 'mo_steelbody')) {
    state.spirits -= s.cost;
    state.steelBodyReadyAt = now + s.cdSec * 1000;
    state.buffs.push({ type: 'dmgtaken', mult: Math.max(0, 1 - s.cutPct / 100), msRemaining: s.durSec * 1000, skillId: 'mo_steelbody' });
    logMsg(`🗿 「${s.name}」發動！受到的傷害 −${s.cutPct}%，持續 ${s.durSec} 秒。`);
  }

  /* 振氣注入：官方是把 1 顆氣球體給隊友。**本作沒有隊伍系統**，
     所以 monkPartyMembers() 永遠是空陣列，這段永遠不會成立。
     留著是為了等隊友模式開放時只要補那一支函式就會亮。 */
  const k = state.kiTranslation;
  if (k && (state.spirits || 0) >= 5 && now >= (state.kiTranslationReadyAt || 0)) {
    const mates = (typeof monkPartyMembers === 'function') ? monkPartyMembers() : [];
    if (mates.length) {
      state.spirits -= 1;
      state.kiTranslationReadyAt = now + k.cdSec * 1000;
      const who = mates[Math.floor(rng() * mates.length)];
      if (typeof who.giveSpirit === 'function') who.giveSpirit(1);
      logMsg(`🌀 「${k.name}」：分了 1 顆氣球體給隊友。`);
    }
  }
}
function tryMonkProcs(target, monDef) {
  if (!state.songProcReadyAt) state.songProcReadyAt = {};
  const now = gameNow();
  const ready = (id, cd) => {
    if (now < (state.songProcReadyAt[id] || 0)) return false;
    state.songProcReadyAt[id] = now + (cd || 0) * 1000;
    return true;
  };

  // 吸氣：官方吸的是目標身上的氣球體，只有對怪那半（機率回 SP）留得下來
  const ab = state.absorbSpirits;
  if (ab && state.sp < state.maxSp
      && rng() * 100 < ab.chance && ready('mo_absorbspirits', ab.cdSec)) {
    state.sp = Math.min(state.maxSp, state.sp + ab.spGain);
    logMsg(`🌀 「${ab.name}」回復了 ${ab.spGain} SP。`);
  }

  // 真劍百破道：開一個 10 秒的視窗，浸透勁與彈指神通只在視窗裡才會發動
  const bs = state.bladeStop;
  if (bs && !monkBladeStopActive() && (state.spirits || 0) >= bs.cost
      && ready('mo_bladestop', bs.cdSec)) {
    state.spirits -= bs.cost;
    state.bladeStopEnd = now + bs.durSec * 1000;
    logMsg(`🤲 「${bs.name}」！接下來 ${bs.durSec} 秒內浸透勁與彈指神通會發動（傷害 +${bs.dmgBonusPct}%）。`);
  }

  if (target && target.hp > 0 && monDef && monkBladeStopActive()) {
    // 浸透勁：無視防禦，而且傷害隨目標的防禦上升——專打高防怪的那一招
    const iv = state.investigate;
    if (iv && rng() * 100 < iv.chance && ready('mo_investigate', iv.cdSec)) {
      monkStrike(target, monDef, iv.mult,
        { name: iv.name, icon: '✋', ignoreDef: true, defScale: iv.defScale, bladeStopBonus: true, suffix: '（無視防禦）' });
    }
  }
  if (target && target.hp > 0 && monDef && monkBladeStopActive()) {
    const fo = state.fingerOffensive;
    if (fo && rng() * 100 < fo.chance && ready('mo_fingeroffensive', fo.cdSec)) {
      monkStrike(target, monDef, fo.mult, { name: fo.name, icon: '☝️', bladeStopBonus: true });
    }
  }

  /* 發勁：官方 maxLv 0 的未開放技能，使用者指定轉職自動獲得。

     內部冷卻 10 秒，外加兩道保險（跟聖十字審判同一套，#66）：
     **HP 低於 25% 就不放**、自傷永遠留 1 HP。
     三個都有必要——沒有冷卻時實測 ASPD 173 每秒觸發 0.37 次、等於每秒燒 74 HP，
     角色會被自己的被動技一路釘在血量下限，然後被任何一隻怪一下打死。 */
  const bk = state.balkyoung;
  if (bk && target && target.hp > 0 && monDef
      && state.hp > state.maxHp * MONK_BALKYOUNG_HP_FLOOR
      && rng() * 100 < bk.chance && ready('mo_balkyoung', bk.cdSec)) {
    const cost = Math.min(bk.hpCost, Math.max(0, state.hp - 1));
    state.hp -= cost;
    logMsg(`💥 「${bk.name}」！消耗 ${cost} HP。`);
    const alive = monkStrike(target, monDef, bk.mult, { name: bk.name, icon: '💥' });
    let stunned = 0;
    (state.monsters || []).forEach(mon => {
      const md = MONSTERS[mon.defId];
      if (!md || mon.hp <= 0) return;
      if (rng() * 100 >= bk.stunChance) return;
      if (applyAilment(mon, md, 'stun', { sec: bk.stunSec })) stunned++;
    });
    if (stunned) logMsg(`💫 發勁的衝擊讓 ${stunned} 隻敵人暈眩了 ${bk.stunSec} 秒。`);
    if (!alive) return;
  }
}
/* 連段：六合拳 →（50%）連環全身掌 →（30%）猛龍誇強 →（20%）阿修羅霸凰拳。
   官方要在延遲窗內手動接三次，放置遊戲沒有這個操作空間，所以做成自動串接。

   **猛龍誇強接上阿修羅時兩者共用同一份氣球體消耗**（合計 5 顆）：
   上限就是 5 顆，猛龍先扣掉 1 顆的話永遠湊不滿阿修羅要的 5 顆，這條鏈會死鎖。 */
function tryMonkCombo(target, monDef) {
  const t = state.tripleAttack;
  if (!t || !target || target.hp <= 0 || !monDef) return;
  // 官方寫的是「近距離普通攻擊」，所以拿弓的時候整條鏈都不跑
  if (isBowWeapon(getEquipBaseItemId('weapon'))) return;
  if (rng() * 100 >= t.chance) return;
  if (!monkStrike(target, monDef, t.mult, { name: t.name, suffix: `（${t.hits} 連擊）`, hits: t.hits })) return;

  const c = state.chainCombo;
  if (!c || rng() * 100 >= c.chance) return;
  // 拳套：官方是 4 連擊變 6 連擊、傷害加倍
  const knuckle = weaponReqMet('knuckle');
  const cMult = c.mult * (knuckle ? c.knuckleMult : 1);
  const cHits = knuckle ? c.knuckleHits : c.hits;
  if (!monkStrike(target, monDef, cMult, { name: c.name, suffix: `（${cHits} 連擊${knuckle ? '・拳套' : ''}）`, hits: cHits })) return;

  const f = state.comboFinish;
  if (!f || rng() * 100 >= f.chance) return;
  const x = state.extremityFist;
  const asuraReady = !!x && monkExplosionActive() && asuraAllowed(target)
    && (state.spirits || 0) >= x.cost && rng() * 100 < x.chance;
  if (!asuraReady) {
    if ((state.spirits || 0) < f.cost) return;
    state.spirits -= f.cost;
  }
  const fMult = (f.mult + state.stats.str / 100) * energyGainMult();   // 猛龍誇強：(550＋50×Lv＋STR)%
  if (!monkStrike(target, monDef, fMult, { name: f.name, icon: '🐲' })) return;

  // 武術宗師（#79）：猛龍誇強之後也可以接伏虎拳
  if (tryTigerFist(target, monDef)) return;
  if (!asuraReady) return;
  fireAsura(target, monDef);
}

/* 阿修羅霸凰拳：消 5 顆氣球體與**全部 SP**，傷害隨消耗的 SP 上升，
   無視迴避與防禦，放完解除爆氣（官方規則）。
   猛龍誇強與氣絕崩擊（#79）兩條路都會走到這裡，所以抽成獨立函式。 */
/* T64／T9 吃王型阿修羅（使用者 2026-11-19）：放置遊戲沒辦法手動排「狂蓄氣 → 爆氣 → 狂蓄氣 → 阿修」，
   改成一個開關 state.asuraMode：
     'normal'（預設）照舊：爆氣中普攻 5%、連段 40% 隨機發動，打到什麼就是什麼
     'boss'  留給首領：一般怪完全不放（SP 留著）；打首領時 SP ≥ asuraSpPct% 就一定發動，
             狂蓄氣對首領也必定觸發（內部冷卻照舊 5 秒）→ 補滿球 → 爆氣自動開 → 再補滿 → 阿修
   SP 不夠就等藍水（自動戰鬥分頁的 SP 藥水）補上來。 */
const ASURA_SP_PCT_DEFAULT = 80;
function asuraBossMode() { return state.asuraMode === 'boss'; }
function asuraAllowed(target) {
  if (!asuraBossMode()) return true;
  if (!autoTargetIsBoss(target)) return false;
  return state.sp / Math.max(1, state.maxSp) * 100 >= (state.asuraSpPct != null ? state.asuraSpPct : ASURA_SP_PCT_DEFAULT);
}
function fireAsura(target, monDef, byItem) {   // byItem：裝備自動念咒，不用球；SP 照樣歸零（rAthena）
  const x = byItem || state.extremityFist;
  if (!x) return;
  const over5 = !byItem && (state.spirits || 0) > 5;   // 發動前超過 5 顆球：倍率 ×2（rAthena）
  if (!byItem) state.spirits -= x.cost;
  const spSpent = state.sp;
  state.sp = 0;
  const mult = (x.mult + spSpent / x.spScale) * (over5 ? 2 : 1);
  logMsg(`💢 「${x.name}」！燃燒了 ${spSpent} SP。`);
  monkStrike(target, monDef, mult,
    { name: x.name, icon: '💢', ignoreDef: true, flat: x.flat, suffix: '（無視迴避與防禦）' });
  state.buffs = state.buffs.filter(b => b.skillId !== 'mo_explosionspirits');
  logMsg('🔥 爆氣狀態解除。');
}

/* 點穴-球期間：猛龍誇強、伏虎拳、氣絕崩擊 +50%（rAthena SC_GT_ENERGYGAIN） */
function energyGainMult() { return thirdHasBuff('sr_gentletouch_energygain') ? 1.5 : 1; }

/* ---------------- 武術宗師的連段延伸（#79）----------------
   兩個進入點：猛虎硬派山（普攻觸發，需爆氣）與猛龍誇強（既有連段的末端）。
   之後接：伏虎拳 → 氣絕崩擊 →（爆氣中）阿修羅霸凰拳。
   回傳 true 代表目標已經死了，呼叫端不要再往下打。 */
function tryTigerFist(target, monDef) {
  const tf = state.tigerFist;
  if (!tf || !target || target.hp <= 0) return false;
  if (rng() * 100 >= tf.chance) return false;
  if ((state.spirits || 0) < tf.cost) return false;
  state.spirits -= tf.cost;
  if (!monkStrike(target, monDef, tf.mult * energyGainMult(), { name: tf.name, icon: '🐯' })) return true;
  if (rng() * 100 < tf.stunChance) applyAilment(target, monDef, 'stun', { sec: tf.stunSec });

  const cc = state.chainCrush;
  if (!cc || rng() * 100 >= tf.chainChance) return false;
  if ((state.spirits || 0) < cc.cost) return false;
  state.spirits -= cc.cost;
  if (!monkStrike(target, monDef, cc.mult * energyGainMult(), { name: cc.name, icon: '💥' })) return true;

  /* 氣絕崩擊之後可以接阿修羅（官方就有這條）。
     觸發機率與猛龍誇強那條相同（使用者 2026-08-15 指定），條件也一樣：爆氣中且球夠。 */
  const x = state.extremityFist;
  if (x && monkExplosionActive() && asuraAllowed(target) && (state.spirits || 0) >= x.cost
      && rng() * 100 < x.chance) {
    fireAsura(target, monDef);
    return target.hp <= 0;
  }
  return false;
}

/* 猛虎硬派山：普攻觸發，只在爆氣狀態下。傷害 (200＋100×Lv＋STR)%，超過 99 級再 ×基本等級/100。 */
function tryChampionProcs(target, monDef) {
  if (!state.songProcReadyAt) state.songProcReadyAt = {};
  const now = gameNow();
  const ready = (id, cd) => {
    if (now < (state.songProcReadyAt[id] || 0)) return false;
    state.songProcReadyAt[id] = now + (cd || 0) * 1000;
    return true;
  };

  // 狂蓄氣：一口氣補滿 5 顆（不超過上限）
  const sc = state.soulCollect;
  if (sc && state.spiritsMax > 0 && (state.spirits || 0) < state.spiritsMax
      && rng() * 100 < (asuraBossMode() && autoTargetIsBoss(target) ? 100 : sc.chance) && ready('ch_soulcollect', sc.cdSec)) {
    const before = state.spirits || 0;
    state.spirits = Math.min(state.spiritsMax, before + 5);
    logMsg(`🔵 「狂蓄氣」一口氣聚起 ${state.spirits - before} 顆氣球體！`);
  }

  /* 阿修羅霸凰拳直發（使用者 2026-08-22 指定方案C）：爆氣中普攻直接 20% 機率發動，
     不用走六合拳→連環→猛龍那條 4.5% 的前置連段。
     放在猛虎硬派山的檢查之前——沒學猛虎硬派山的修羅也照樣發動。 */
  const x = state.extremityFist;
  if (x && monkExplosionActive() && !isBowWeapon(getEquipBaseItemId('weapon'))
      && (state.spirits || 0) >= x.cost && asuraAllowed(target)
      && rng() * 100 < (asuraBossMode() ? 100 : x.directChance)) {
    fireAsura(target, monDef);
    return;
  }

  const ps = state.palmStrike;
  if (!ps || !target || target.hp <= 0 || !monDef) return;
  if (!monkExplosionActive()) return;                 // 官方限爆氣狀態
  if (isBowWeapon(getEquipBaseItemId('weapon'))) return;

  if (rng() * 100 >= ps.chance) return;
  if (!ready('ch_palmstrike', ps.cdSec)) return;

  const mult = (ps.mult + state.stats.str / 100) * lvDmgMod(100);
  if (!monkStrike(target, monDef, mult, { name: ps.name, icon: '🖐️' })) return;
  applyAilment(target, monDef, 'stun', { sec: ps.stunSec });
  tryChainSpells('ch_palmstrike');   // 三角幼獅獸之角拳套：接浸透勁
  if (!(target.hp > 0)) return;

  if (rng() * 100 < ps.chainChance) tryTigerFist(target, monDef);
}

/* ---------------- 賢者（#71）----------------

   四個進入點：
     sageCanPay/sagePay  資源取用：**背包 → 倉庫 → 付錢**（使用者 2026-08-10 指定）
     trySageProcs()      普攻觸發：自動念咒、念咒拆除、魔法效果解除、隨機技能、元素更換
     tryMagicRod()       受怪物技能攻擊時：機率完全免傷並回 SP
     tickConverter()     肯貝特武器附魔：面板選定屬性後自動維持

   倉庫是**跨角色**的（`loadWarehouse()`，存在 localStorage 不在存檔裡），
   所以這裡動它要自己 saveWarehouse；但**不呼叫 saveGame**——
   這些是每次普攻都可能跑到的路徑，每次都寫存檔會拖垮 tick。 */
function sageWarehouseQty(id) {
  const wh = loadWarehouse();
  const row = wh.items.find(r => r.item === id && !r.instanceId);
  return row ? row.qty : 0;
}
// 湊不湊得出來（只看，不扣）。ids 依序試，第一個湊得出來的就算數
function sageCanPay(ids, qty, goldFallback) {
  qty = qty || 1;
  if (gemFreeByCard(ids)) return true;
  for (const id of ids || []) {
    if (getItemQty(id) >= qty || sageWarehouseQty(id) >= qty) return true;
  }
  return !!(goldFallback && state.gold >= goldFallback);
}
/* 真的扣。回傳 { id, label } 讓訊息印得出「用掉了什麼」，湊不出來回 null。
   `gemfree`（觸媒之所）在這裡一起認——那個 buff 講的就是「使用魔法時魔力礦石不消耗」。 */
/* 不消耗魔力礦石（蜂后卡片系列，卡片鍵 noGemStone）：要付的全是魔力礦石才免，其他觸媒照扣 */
const GEMSTONE_IDS = ['blue_gemstone', 'red_gemstone', 'yellow_gemstone'];
function gemFreeByCard(ids) {
  return !!(state && state.cardNoGemStone && ids && ids.length && ids.every(id => GEMSTONE_IDS.includes(id)));
}
function sagePay(ids, qty, goldFallback) {
  qty = qty || 1;
  if (gemFreeByCard(ids)) return { id: null, label: '（卡片效果：不消耗魔力礦石）' };
  const gemFree = buffMult('gemfree').flatBonus;
  if (gemFree > 0 && rng() * 100 < gemFree) return { id: null, label: '（觸媒之所免除）' };
  for (const id of ids || []) {
    if (getItemQty(id) >= qty) { removeItem(id, qty); liveRateUse(id, qty); return { id, label: `${getItemDisplayName(id)}×${qty}` }; }
  }
  const wh = loadWarehouse();
  for (const id of ids || []) {
    const row = wh.items.find(r => r.item === id && !r.instanceId);
    if (!row || row.qty < qty) continue;
    row.qty -= qty;
    if (row.qty <= 0) wh.items = wh.items.filter(r => !(r.item === id && !r.instanceId));
    if (!saveWarehouse(wh)) break;
    return { id, label: `倉庫的 ${getItemDisplayName(id)}×${qty}` };
  }
  if (goldFallback && state.gold >= goldFallback) {
    state.gold -= goldFallback;
    return { id: null, label: `${goldFallback} 鋅幣` };
  }
  return null;
}
/* 鍊金術師的瓶子（使用者 2026-12-27）：bottleItems 每種各 1 個、要湊齊才用，背包 → 倉庫；
   湊不齊就整招改扣 zenyCost，掛機不會因為瓶子用完就停招 */
function hasSkillBottles(sk) { return !!sk.bottleItems && sk.bottleItems.every(id => sageCanPay([id], 1)); }
function paySkillBottles(sk) {
  if (_offlineSampling) return;   // 離線結算的試打不能真的扣倉庫；離線用量照實測速度扣（offlinePotionSim）
  sk.bottleItems.forEach(id => {
    sagePay([id], 1);
    if (!sageCanPay([id], 1)) logMsg(`🧪 ${getItemDisplayName(id)}用完了，「${sk.name}」接下來改扣鋅幣。`);
  });
}
// 身上有沒有正在開著的元素領域（切換領域免礦石的判斷依據）
function elementFieldActive() {
  return state.buffs.some(b => b.eleFieldTag === 1);
}
/* 自動念咒可以挑哪些魔法：**已學會的魔法技能**（官方就是「選擇特定已學到的魔法」）。
   發動等級上限是本技能等級的一半（官方規則），再被該魔法自己的上限與已學等級夾住。 */
const SAGE_AUTOSPELL_TYPES = ['magic', 'magic_aoe', 'field_aoe_magic'];
function sageAutoSpellChoices() {
  const out = [];
  const seen = new Set();
  getAllLearnedJobs().forEach(jid => {
    const jd = JOB_TREE[jid];
    if (!jd) return;
    jd.skills.forEach(sk => {
      if (seen.has(sk.id) || !SAGE_AUTOSPELL_TYPES.includes(sk.type)) return;
      if (!skillLv(sk.id)) return;
      seen.add(sk.id);
      out.push({ id: sk.id, name: sk.name, maxLv: sageAutoSpellLv(sk.id) });
    });
  });
  return out;
}
function sageAutoSpellLv(skillId) {
  const cfg = state.sageAutoSpell;
  if (!cfg) return 0;
  const cap = Math.max(1, Math.floor(cfg.lv / 2));
  return Math.min(cap, skillLv(skillId) || 0);
}
function setSageAutoSpell(skillId) {
  if (!skillId) { state.sageAutoSpellId = null; saveGame(); return true; }
  if (!sageAutoSpellChoices().some(c => c.id === skillId)) return false;
  state.sageAutoSpellId = skillId;
  logMsg(`📘 自動念咒記住了「${SKILLS[skillId].name}」（可用到 Lv${sageAutoSpellLv(skillId)}）。`);
  saveGame();
  return true;
}
/* 魔法懲罰：官方是「在被單體魔法擊中前一刻施展，擋下傷害並吸 SP」。
   本作沒有詠唱也沒有那個時機，但怪物真的會放技能（#45），
   所以改成「受怪物技能攻擊時機率完全免傷」。回傳 true 代表這一發被吃掉了。 */
function tryMagicRod() {
  const p = state.magicRod;
  if (!p) return false;
  const now = gameNow();
  if (now < (state.magicRodReadyAt || 0)) return false;
  if (rng() * 100 >= p.chance) return false;
  state.magicRodReadyAt = now + p.cdSec * 1000;
  state.sp = Math.min(state.maxSp, state.sp + p.spGain);
  logMsg(`✨ 「${p.name}」發動！完全擋下這次技能攻擊並吸收了 ${p.spGain} SP。`);
  return true;
}
/* 肯貝特武器附魔：官方 maxLv 0 的「肯貝特製作」做出來的道具效果。
   使用者指定改成自動戰鬥面板的一個開關——選定屬性就自動維持，
   每次消耗對應的靈礦石（背包 → 倉庫 → 付 1000z），一次 20 分鐘。 */
const SAGE_CONVERTER_ORE = { fire: 'boody_red', water: 'crystal_blue', wind: 'wind_of_verdure', earth: 'yellow_live' };
/* 肯貝特改成實際道具（使用者 2026-12-22，原作肯貝特本來就能賣給別人）：
   四種「X肯貝特」道具商人賣 5 萬z；賢者系用 1 顆對應靈礦石（沒有付 1000z）製作，成功率 100%（rAthena SA_CREATECON）。
   使用一個＝武器變成該屬性 20 分鐘。自動維持開放全職業：賢者照舊扣靈礦石／1000z，其他職業扣肯貝特（背包 → 倉庫）。 */
const CONVERTER_ITEMS = { fire: 'elemental_fire', water: 'elemental_water', wind: 'elemental_wind', earth: 'elemental_earth' };
const CONVERTER_PRICE = 50000;
const CONVERTER_SEC = 1200;
const CONVERTER_CRAFT_GOLD = 1000;   // 沒有靈礦石時每個改付的鋅幣（同賢者自用）
function converterQty(el) {
  const id = CONVERTER_ITEMS[el];
  if (!id) return 0;
  const wh = typeof loadWarehouse === 'function' ? loadWarehouse() : { items: [] };
  const row = (wh.items || []).find(r => r.item === id && !r.instanceId);
  return getItemQty(id) + (row ? row.qty : 0);
}
// 扣一個肯貝特：背包 → 倉庫
function converterTake(el) {
  const id = CONVERTER_ITEMS[el];
  if (!id) return null;
  if (getItemQty(id) >= 1) { removeItem(id, 1); return { label: getItemDisplayName(id) }; }
  const wh = loadWarehouse();
  const row = wh.items.find(r => r.item === id && !r.instanceId);
  if (!row || row.qty < 1) return null;
  row.qty -= 1;
  if (row.qty <= 0) wh.items = wh.items.filter(r => !(r.item === id && !r.instanceId));
  if (!saveWarehouse(wh)) return null;
  return { label: '倉庫的 ' + getItemDisplayName(id) };
}
function converterApply(el, label) {
  state.buffs = state.buffs.filter(b => b.type !== 'eleweapon');
  state.buffs.push({ type: 'eleweapon', element: el, mult: 1, msRemaining: CONVERTER_SEC * 1000, skillId: 'sa_createcon' });
  logMsg(`🔮 肯貝特：武器變成${ELEMENT_NAMES[el]}屬性 ${Math.round(CONVERTER_SEC / 60)} 分鐘（消耗${label}）。`);
}
// 背包按「使用」
function useConverter(itemId) {
  const el = ITEMS[itemId] && ITEMS[itemId].converterEle;
  if (!el) return false;
  if (!getEquipBaseItemId('weapon')) { logMsg('⚠️ 沒有裝備武器，不能使用肯貝特。'); return false; }
  if (state.buffs.some(b => b.type === 'eleweapon' && b.eleWeaponTag === 1)) {
    logMsg('⚠️ 屬性附加還在，用肯貝特會蓋掉它。'); return false;
  }
  removeItem(itemId, 1);
  converterApply(el, getItemDisplayName(itemId));
  saveGame();
  return true;
}
// 賢者製作：每個吃 1 顆對應靈礦石（背包 → 倉庫），沒有就付 1000z
function craftConverter(el, qty) {
  if (!state.elementConverter) { logMsg('⚠️ 只有賢者系可以製作肯貝特。'); return 0; }
  const id = CONVERTER_ITEMS[el], ore = SAGE_CONVERTER_ORE[el];
  if (!id || !ITEMS[id]) return 0;
  qty = Math.max(1, Math.min(9999, Math.floor(qty) || 1));
  let made = 0, ores = 0, gold = 0;
  for (; made < qty; made++) {
    const paid = sagePay([ore], 1, CONVERTER_CRAFT_GOLD);
    if (!paid) break;
    if (paid.id) ores++; else gold += CONVERTER_CRAFT_GOLD;
  }
  if (!made) { logMsg(`⚠️ 製作${ITEMS[id].name}：沒有${getItemDisplayName(ore)}，鋅幣也不足 ${CONVERTER_CRAFT_GOLD}z。`); return 0; }
  addItem(id, made, 'craft');
  logMsg(`🔮 製作了 ${ITEMS[id].name} ×${made}（${[ores && `${getItemDisplayName(ore)}×${ores}`, gold && `${gold.toLocaleString()} 鋅幣`].filter(Boolean).join('、')}）。`);
  saveGame();
  return made;
}
function tickConverter() {
  const pick = state.converterElement;
  if (!pick || !SAGE_CONVERTER_ORE[pick]) return;
  if (!getEquipBaseItemId('weapon')) return;
  // 屬性附加放著的時候不要搶——那是玩家自己放的技能，效果比附魔好
  if (state.buffs.some(b => b.type === 'eleweapon')) return;
  const c = state.elementConverter;
  const paid = c ? sagePay([SAGE_CONVERTER_ORE[pick]], 1, c.goldFallback) : converterTake(pick);
  if (!paid) {
    if (!state._converterWarned) {
      logMsg(c ? `⚠️ 肯貝特：${getItemDisplayName(SAGE_CONVERTER_ORE[pick])}與鋅幣都不足，暫停附魔。`
        : `⚠️ 肯貝特：背包和倉庫都沒有${ITEMS[CONVERTER_ITEMS[pick]].name}了，暫停附魔。`);
      state._converterWarned = true;
    }
    return;
  }
  state._converterWarned = false;
  converterApply(pick, paid.label);
}
function trySageProcs(target, monDef) {
  if (!state.songProcReadyAt) state.songProcReadyAt = {};
  const now = gameNow();
  const ready = (id, cd) => {
    if (now < (state.songProcReadyAt[id] || 0)) return false;
    state.songProcReadyAt[id] = now + (cd || 0) * 1000;
    return true;
  };

  /* 自動念咒：官方是「普攻時機率自動施放選定的魔法，SP 只花 2/3」。
     使用者指定**獨立冷卻 3 秒、不吃該魔法自己的冷卻**——
     不然挑到隕石術（20 秒冷卻）就等於這個被動幾乎不會動。 */
  const as = state.sageAutoSpell;
  if (as && as.active && state.sageAutoSpellId && target && target.hp > 0) {
    const chance = as.chance + (state.freeCastAutoSpellPct || 0);
    const lv = sageAutoSpellLv(state.sageAutoSpellId);
    const sk = lv ? findSkillAnywhere(state.sageAutoSpellId) : null;
    if (sk && rng() * 100 < chance && ready('sa_autospell', as.cdSec)) {
      const cost = Math.round(skillSpCost(sk, lv) * as.spCostPct / 100);
      if (state.sp >= cost) {
        state.sp -= cost;
        if (castSkill(sk.id, { free: true, forceLv: lv })) {
          logMsg(`📘 「${as.name}」發動！${sk.name} Lv${lv}（SP −${cost}）`);
        }
      }
    }
  }

  /* 念咒拆除：官方是打斷詠唱 + 吸 SP + 造成目標最大 HP 2% 的傷害。
     無詠唱可打斷，只留下傷害與吸 SP，再照使用者指定補上暈眩。
     **對首領階級不造成傷害**是官方就有的限制，暈眩照常判定。 */
  const sb = state.spellBreaker;
  if (sb && target && target.hp > 0 && monDef
      && rng() * 100 < sb.chance && ready('sa_spellbreaker', sb.cdSec)) {
    state.sp = Math.min(state.maxSp, state.sp + sb.spGain);
    applyAilment(target, monDef, 'stun', { sec: sb.stunSec });
    if (monDef.isBoss) {
      logMsg(`📕 「${sb.name}」！${monDef.name} 是首領階級，不受傷害（官方規則），但仍被震住了。回復 ${sb.spGain} SP。`);
    } else {
      const dmg = Math.max(1, Math.round((target.maxHp || monDef.hp || 1) * sb.hpPct / 100));
      noteMonsterDamage(target, dmg);
      target.hp -= dmg;
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal');
      logMsg(`📕 「${sb.name}」！對 ${monDef.name} 造成 ${dmg} 點傷害（最大HP 的 ${sb.hpPct}%）並回復 ${sb.spGain} SP。`);
      if (target.hp <= 0) { killMonster(monDef, target); return; }
    }
  }

  /* 魔法效果解除：#36 之後怪物真的會給自己上 buff（`mon.mbuff`），所以有實際對象。
     **怪身上沒有 buff 就不觸發、也不消耗礦石**（使用者指定）——
     不然這一招會把黃色魔力礦石燒在空氣上。 */
  const dp = state.dispellProc;
  if (dp && target && target.hp > 0 && monDef && monBuffList(target).length
      && rng() * 100 < dp.chance && ready('sa_dispell', dp.cdSec)) {
    if (sageCanPay(dp.costItems, dp.costQty)) {
      const paid = sagePay(dp.costItems, dp.costQty);
      if (rng() * 100 < dp.successPct) {
        target.mbuff = {};
        logMsg(`📗 「${dp.name}」成功！${monDef.name} 身上的強化效果全部消失（消耗${paid ? paid.label : '—'}）。`);
      } else {
        logMsg(`📗 「${dp.name}」失敗…（消耗${paid ? paid.label : '—'}）`);
      }
    }
  }

  /* 隨機技能：官方是消耗黃色魔力礦石×2 隨機發動一個技能。
     使用者指定池子限定**攻擊技能**、等級＝本技能等級但不超過該技能自己的上限。
     池子用自己的類型清單（抄襲 T9 改用 plagiarismIsAttack，這裡沒跟著換）。 */
  const ab = state.abracadabra;
  const ABRACADABRA_TYPES = ['damage', 'magic', 'damage_aoe', 'magic_aoe', 'damage_multi', 'damage_multihit',
    'dot', 'poison_proc', 'stun_field', 'multi_dot_stun', 'field_aoe_magic', 'special_charge'];
  if (ab && target && target.hp > 0
      && rng() * 100 < ab.chance && ready('sa_abracadabra', ab.cdSec)) {
    const pool = Object.values(SKILLS).filter(sk => ABRACADABRA_TYPES.includes(sk.type));
    if (pool.length && sageCanPay(ab.costItems, ab.costQty)) {
      const paid = sagePay(ab.costItems, ab.costQty);
      const sk = pool[Math.floor(rng() * pool.length)];
      const lv = Math.max(1, Math.min(sk.maxLv || 1, ab.castLv));
      if (castSkill(sk.id, { free: true, forceLv: lv })) {
        logMsg(`🎲 「${ab.name}」抽到了「${sk.name}」Lv${lv}！（消耗${paid ? paid.label : '—'}）`);
      }
    }
  }
}

/* ---------------- 聖殿十字軍（#74）----------------

   兩個進入點：
     tryPaladinProcs()  普攻觸發：捨命攻擊的自傷追擊
     gospelTick()       聖音每 10 秒一跳（由場域迴圈呼叫）

   捨命攻擊的自傷是這個 repo 第三次踩到的東西（聖十字審判、發勁、這個），
   所以規則寫在這裡一次：**扣完會死就整個不觸發，次數留著**。
   不是扣到剩 1 HP，是這一次完全不發生——玩家補完血還有這一次可以用。 */
function tryPaladinProcs(target, monDef) {
  const b = state.buffs.find(x => x.type === 'sacrifice' && (x.charges || 0) > 0);
  if (!b || !target || target.hp <= 0 || !monDef) return;
  const cost = Math.max(1, Math.floor(state.maxHp * (b.hpCostPct || 9) / 100));
  if (state.hp <= cost) return;      // 付不起就不觸發，次數不扣

  b.charges -= 1;
  state.hp -= cost;
  /* 傷害就是付出去的那份 HP × 倍率，無視迴避與防禦（官方原文）。
     不走 weaponChainDamage——官方這招的數值來源是 HP 不是武器，
     所以屬性、體型、武器浮動一概不參與，只有卡片對種族的加成照舊。 */
  const dmg = Math.max(1, Math.round(cost * (b.dmgMult || 1) * cardTargetDmgMult(monDef) * ailDmgTakenMult(target)));
  noteMonsterDamage(target, dmg);
  target.hp -= dmg;
  ailBreakOnDamage(target, monDef);
  if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal');
  logMsg(`🩸 「捨命攻擊」燃燒 ${cost} HP，造成 ${dmg} 點傷害！（無視迴避與防禦，剩 ${b.charges} 次）`);
  if (b.charges <= 0) {
    state.buffs = state.buffs.filter(x => x !== b);
    logMsg('🩸 捨命攻擊的次數用完了。');
  }
  if (target.hp <= 0) killMonster(monDef, target);
}

/* 聖音的兩張效果表（使用者 2026-08-14 指定，不是官方那份隨機 buff 清單——
   官方那份大半是隊伍增益，本作沒有隊伍）。每 10 秒兩邊各擲一次機率。 */
const GOSPEL_RANDOM_MAX = 9999;
const GOSPEL_EFFECT_SEC = 10;
const GOSPEL_BLESSINGS = [
  { name: '全素質提升', icon: '🙌', run: () => {
      state.buffs = state.buffs.filter(b => b.skillId !== 'pa_gospel' || b.type !== 'allstat');
      state.buffs.push({ type: 'allstat', mult: 1, flatBonus: 10, msRemaining: GOSPEL_EFFECT_SEC * 1000, skillId: 'pa_gospel' });
      recomputeDerived(false);
      return '全素質 +10';
    } },
  { name: '恩寵', icon: '💚', run: () => {
      const amt = 1 + Math.floor(rng() * GOSPEL_RANDOM_MAX);
      const before = state.hp;
      state.hp = Math.min(state.maxHp, state.hp + amt);
      return `回復 ${state.hp - before} HP（擲出 ${amt}）`;
    } },
  { name: '淨化', icon: '🛡️', run: () => {
      // 抗性 100 以上＝免疫（applyPlayerAilment 的既有規則），借異常狀態抗性那個桶
      state.buffs = state.buffs.filter(b => b.skillId !== 'pa_gospel' || b.type !== 'songailresist');
      state.buffs.push({ type: 'songailresist', mult: 1, flatBonus: 100, msRemaining: GOSPEL_EFFECT_SEC * 1000, skillId: 'pa_gospel' });
      state.playerAil = {};
      recomputeDerived(false);
      return '異常狀態免疫';
    } },
  { name: '洞察', icon: '🎯', run: () => {
      state.buffs = state.buffs.filter(b => b.skillId !== 'pa_gospel' || (b.type !== 'hit' && b.type !== 'flee'));
      state.buffs.push({ type: 'hit', mult: 1, flatBonus: 20, msRemaining: GOSPEL_EFFECT_SEC * 1000, skillId: 'pa_gospel' });
      state.buffs.push({ type: 'flee', mult: 1, flatBonus: 20, msRemaining: GOSPEL_EFFECT_SEC * 1000, skillId: 'pa_gospel' });
      return '命中 +20、迴避 +20';
    } },
];
const GOSPEL_CURSES = [
  { name: '神罰', icon: '⚡', run: mons => {
      let total = 0;
      mons.forEach(m => {
        const amt = 1 + Math.floor(rng() * GOSPEL_RANDOM_MAX);
        noteMonsterDamage(m, amt);
        m.hp -= amt; total += amt;
        wakeIfFrozen(m);
        if (typeof showDamageFloatAt === 'function') showDamageFloatAt(m.id, '-' + amt, 'normal');
      });
      return `${mons.length} 隻敵人共受到 ${total} 點無視防禦與迴避的傷害`;
    } },
  { name: '蒙蔽', icon: '🌑', run: mons => {
      let n = 0;
      mons.forEach(m => { if (applyAilment(m, MONSTERS[m.defId], 'blind', { sec: GOSPEL_EFFECT_SEC })) n++; });
      return `${n} 隻敵人陷入黑暗`;
    } },
  { name: '劇毒', icon: '☠️', run: mons => {
      let n = 0;
      mons.forEach(m => { if (applyAilment(m, MONSTERS[m.defId], 'poison', { sec: GOSPEL_EFFECT_SEC })) n++; });
      return `${n} 隻敵人中毒`;
    } },
  { name: '激怒', icon: '💢', run: mons => {
      // 10 級挑釁＝DEF ×0.45（照 SKILLS.sm_provoke 的 mult 最後一格，改了那邊這裡跟著走）
      const pv = SKILLS.sm_provoke;
      const m10 = pv && Array.isArray(pv.mult) ? pv.mult[pv.mult.length - 1] : 0.45;
      const until = gameNow() + GOSPEL_EFFECT_SEC * 1000;
      mons.forEach(m => { m.debuffDef = m10; m.debuffDefEnd = until; });
      return `${mons.length} 隻敵人受到 10 級挑釁（DEF −${Math.round((1 - m10) * 100)}%）`;
    } },
  { name: '無事發生', icon: '🌫️', run: () => null },
];

/* ---------------- 智者（#76）----------------
   四個普攻觸發的被動。內部冷卻共用 `state.songProcReadyAt`（詩人開的那張表），
   跟流氓、賢者、武僧走同一套，不另開計時器。
   `pf_doublecasting` 是主動 buff，判定在 tryDoubleCast()，不在這裡。 */
function tryProfessorProcs(target, monDef) {
  if (!state.songProcReadyAt) state.songProcReadyAt = {};
  const now = gameNow();
  const ready = (id, cd) => {
    if (now < (state.songProcReadyAt[id] || 0)) return false;
    state.songProcReadyAt[id] = now + (cd || 0) * 1000;
    return true;
  };

  // 薄霧牆：官方是霧牆罩住一片，本作沒有座標 → 對場上全體各判定一次
  const fw = state.fogWall;
  if (fw && (state.monsters || []).length && ready('pf_fogwall', fw.cdSec)) {
    let n = 0;
    state.monsters.forEach(m => {
      if (m.hp <= 0) return;
      if (rng() * 100 >= fw.chance) return;
      if (applyAilment(m, MONSTERS[m.defId], 'blind', { sec: fw.sec })) n++;
    });
    if (n) logMsg(`🌫️ 「薄霧牆」籠罩戰場，${n} 隻敵人陷入黑暗！`);
  }

  if (!target || target.hp <= 0 || !monDef) return;

  // 心神互換：官方是交換 SP，本作怪物沒有 SP 欄位 → 改成沉默
  const sc = state.soulChange;
  if (sc && rng() * 100 < sc.chance && ready('pf_soulchange', sc.cdSec)) {
    if (applyAilment(target, monDef, 'silence', { sec: sc.sec })) {
      logMsg(`🤐 「心神互換」擾亂了 ${monDef.name} 的心神！`);
    }
  }

  // 精神耗弱術：沉默 ＋ MATK 傷害。魔法傷害不判定命中（#76 的規則）
  const sb = state.soulBurn;
  if (sb && rng() * 100 < sb.chance && ready('pf_soulburn', sb.cdSec)) {
    applyAilment(target, monDef, 'silence', { sec: sb.sec });
    const em = getElementMultiplierVsMonster(sb.element, monDef, target);
    const dmg = mitigateDamage(state.matk * sb.dmgMult * em * ailDmgTakenMult(target),
      ...defOf(monDef, 1, true, target));
    noteMonsterDamage(target, dmg);
    target.hp -= dmg;
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal', sb.element);
    logMsg(`🧠 「精神耗弱術」造成 ${dmg} 點傷害！`);
    if (target.hp <= 0) { killMonster(monDef, target); return; }
  }

  // 精神撼動：降對方魔防。官方另一半（目標 MATK 上升）本作沒有對象，不做
  const mb = state.mindBreaker;
  if (mb && mb.cut > 0 && rng() * 100 < mb.chance && ready('pf_mindbreaker', mb.cdSec)) {
    target.debuffMdef = 1 - mb.cut / 100;
    target.debuffMdefEnd = now + mb.durSec * 1000;
    logMsg(`💠 「精神撼動」使 ${monDef.name} 的魔防 −${mb.cut}%（${mb.durSec} 秒）。`);
  }
}

/* ---------------- 命運的塔羅牌（#77）----------------
   官方是 14 張，但官方資料只寫「14 張其中一種」沒有列出內容。
   使用者 2026-08-15 直接指定了本作要用的十種，就是下面這張表。
   全部走既有的桶：applyAilment / debuffAtk / debuffDef / debuffFlee / debuffHit / mbuff，
   固定傷害則跟氣泡蟲召喚一樣不經過 mitigateDamage（無視防禦）。 */
const TAROT_EFFECT_SEC = 10;
const TAROT_CARDS = [
  { name: '沉默', run: (m, md) => applyAilment(m, md, 'silence', { sec: 2 }) ? '沉默 2 秒' : null },
  { name: '三重狀態', run: (m, md) => {
      const got = [];
      if (applyAilment(m, md, 'curse', { sec: 3 })) got.push('詛咒');
      if (applyAilment(m, md, 'stun', { sec: 1 })) got.push('暈眩');
      if (applyAilment(m, md, 'poison', { sec: 5 })) got.push('中毒');
      return got.length ? got.join('＋') : null;
    } },
  { name: '大審判', flat: 6666 },
  { name: '崩壞', flat: 4444 },
  { name: '力量流失', run: (m) => {
      m.debuffAtk = 0.8; m.debuffAtkEnd = gameNow() + TAROT_EFFECT_SEC * 1000;
      return 'ATK −20%';
    } },
  { name: '淨化', run: (m) => {
      const n = monBuffList(m).length;
      if (!n) return null;
      m.mbuff = {};
      return `解除了 ${n} 個增益`;
    } },
  { name: '小審判', flat: 1000 },
  { name: '雙重命運', double: true },
  { name: '沉眠', run: (m, md) => {
      const pool = ['sleep', 'freeze', 'stone'];
      const pick = pool[Math.floor(rng() * pool.length)];
      return applyAilment(m, md, pick) ? MON_AILMENTS[pick].name : null;
    } },
  { name: '全面衰弱', run: (m) => {
      const until = gameNow() + TAROT_EFFECT_SEC * 1000;
      m.debuffAtk = 0.8; m.debuffAtkEnd = until;
      m.debuffDef = 0.8; m.debuffDefEnd = until;
      m.debuffFlee = Math.round((m.flee || 0) * 0.2); m.debuffFleeEnd = until;
      m.debuffHit = 20; m.debuffHitEnd = until;
      return 'ATK／迴避／命中／防禦 全部 −20%';
    } },
];

/* 抽一張。`double` 那張要再抽兩張，所以拆出來讓它遞迴一層——
   再抽到 `double` 就跳過，不然會無限展開。 */
function drawTarot(mon, monDef, allowDouble) {
  const pool = allowDouble ? TAROT_CARDS : TAROT_CARDS.filter(c => !c.double);
  const c = pool[Math.floor(rng() * pool.length)];
  if (c.double) {
    const bits = [drawTarot(mon, monDef, false), drawTarot(mon, monDef, false)].filter(Boolean);
    return bits.length ? `${c.name}（${bits.join('、')}）` : c.name;
  }
  if (c.flat) {
    noteMonsterDamage(mon, c.flat);
    mon.hp -= c.flat;
    ailBreakOnDamage(mon, monDef);
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + c.flat, 'normal');
    return `${c.name} ${c.flat} 點無視防禦的傷害`;
  }
  const msg = c.run(mon, monDef);
  return msg ? `${c.name}：${msg}` : null;
}

function tryTarotCard(target, monDef) {
  const tc = state.tarotCard;
  if (!tc || !target || target.hp <= 0 || !monDef) return;
  if (!state.songProcReadyAt) state.songProcReadyAt = {};
  const now = gameNow();
  if (now < (state.songProcReadyAt.cg_tarotcard || 0)) return;
  if (rng() * 100 >= tc.chance) return;
  state.songProcReadyAt.cg_tarotcard = now + tc.cdSec * 1000;
  playTarot(target, monDef);
}
function playTarot(target, monDef) {
  const msg = drawTarot(target, monDef, true);
  logMsg(msg ? `🃏 「命運的塔羅牌」${msg}！` : '🃏 「命運的塔羅牌」抽了一張，但什麼都沒發生。');
  if (target.hp <= 0) killMonster(monDef, target);
}

/* 毒性感染引爆：對全場造成 ATK×mult 的毒屬性傷害（被動觸發、裝備自動念咒共用） */
function venomSplash(mult) {
  mult += 0.2 * skillLv('as_poisonreact');   // 毒性反彈每級 +20%（rAthena）
  logMsg(`💥 毒性感染引爆！`);
  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const mon = state.monsters[i];
    if (!mon || !(mon.hp > 0)) continue;
    const mDef = MONSTERS[mon.defId];
    const elemMult = getElementMultiplierVsMonster('poison', mDef, mon) * elementDmgMult('poison');
    const dmg = mitigateDamage(skillBaseDamage(false, mDef, elemMult) * mult, ...defOf(mDef));
    noteMonsterDamage(mon, dmg);
    mon.hp -= dmg;
    logMsg(`  → 對 ${mDef.name} 造成 ${dmg} 點傷害！`);
    if (mon.hp <= 0) killMonster(mDef, mon);
  }
}

/* 安可現在放不出來的原因（沒演奏過、曲子冷卻中、SP 不夠兩份）；自動施放也先問這支 */
function encoreBlocked(sk, lv) {
  const last = SKILLS[state.lastSongSkillId];
  if (!last || !skillReady(last.id)) return true;
  return state.sp < skillSpCost(sk, lv) + Math.floor(skillSpCost(last, skillLv(last.id) || 1) / 2);
}
/* 雙倍投擲（#76）：三系箭術施放後機率立刻再放一次。
   由 castSkill 在**確定放得出來之後**呼叫，所以不會出現「主體失敗但複製成功」。
   複製那一發走 free 施放：官方不另外消耗 SP，也不該再吃一次冷卻。 */
const DOUBLECAST_SKILLS = ['mg_firebolt', 'mg_coldbolt', 'mg_lightningbolt'];
function tryDoubleCast(sk, lv) {
  if (!sk || !DOUBLECAST_SKILLS.includes(sk.id)) return;
  const b = state.buffs.find(x => x.type === 'doublecast');
  if (!b) return;
  if (state._inDoubleCast) return;              // 複製出來的那一發不再複製
  const chance = (b.flatBonus || 0) + (state.doubleCastBonusPct || 0);
  if (rng() * 100 >= chance) return;
  state._inDoubleCast = true;
  try {
    logMsg('🔁 「雙倍投擲」再放了一次！');
    castSkill(sk.id, { free: true, forceLv: lv });
  } finally {
    state._inDoubleCast = false;
  }
}

function gospelTick(f) {
  const ticks = Math.max(1, f.ticksThisRound || 1);
  // 維持費照跳數收（分頁切回前景時補跳，費用不能白拿）
  state.hp = Math.max(1, state.hp - (f.hpDrain || 0) * ticks);
  state.sp = Math.max(0, state.sp - (f.spDrain || 0) * ticks);

  if (rng() * 100 < (f.chance || 0)) {
    const e = GOSPEL_BLESSINGS[Math.floor(rng() * GOSPEL_BLESSINGS.length)];
    const msg = e.run();
    if (msg) logMsg(`${e.icon} 「${f.name}」${e.name}：${msg}。`);
    /* 官方的聖音是隊伍範圍的祝福（#131）。祝福函式全都是對全域 state 動手，
       所以換身之後**把同一個祝福再跑一次**就好，不必為了分享把它們改寫成 buff。
       擲骰型的那個（恩寵）每個人各擲各的，這跟官方一樣。 */
    if (f.party) {
      const got = forEachPartyMate(() => { e.run(); });
      if (got.length) pushCombatLog(`  → 「${f.name}」的${e.name}也及於 ${partyMateNames(got)}。`, 'ally');
    }
  }
  const mons = (state.monsters || []).filter(m => m.hp > 0);
  if (mons.length && rng() * 100 < (f.chance || 0)) {
    const e = GOSPEL_CURSES[Math.floor(rng() * GOSPEL_CURSES.length)];
    const msg = e.run(mons);
    logMsg(msg ? `${e.icon} 「${f.name}」${e.name}：${msg}。` : `${e.icon} 「${f.name}」……無事發生。`);
    for (let i = state.monsters.length - 1; i >= 0; i--) {
      if (state.monsters[i] && state.monsters[i].hp <= 0) killMonster(MONSTERS[state.monsters[i].defId], state.monsters[i]);
    }
  }
}

function tryGanbantein() {
  if (!state.hasGanbantein || !state.monsters || !state.monsters.length) return;
  if (gameNow() < (state.ganbanteinReadyAt || 0)) return;
  if (typeof getItemQty !== 'function') return;
  if (!gemFreeByCard(GANBANTEIN_STONES) && GANBANTEIN_STONES.some(id => getItemQty(id) <= 0)) return;
  state.ganbanteinReadyAt = gameNow() + state.ganbanteinCdSec * 1000;
  /* 觸媒之所（#68）：官方是「使用魔法時魔力礦石消耗 −1」。本作單人合奏只有一半效果，
     所以做成「N% 機率不消耗」——礦石本來就只吃 1 個，減半沒有整數可減。 */
  const gemFree = buffMult('gemfree').flatBonus;
  const freeThisTime = gemFreeByCard(GANBANTEIN_STONES) || (gemFree > 0 && rng() * 100 < gemFree);
  if (!freeThisTime) GANBANTEIN_STONES.forEach(id => { removeItem(id, 1); liveRateUse(id); });
  let hit = 0;
  state.monsters.forEach(mon => {
    if (rng() * 100 >= state.ganbanteinChance) return;
    const sec = state.ganbanteinStunMin
      + rng() * (state.ganbanteinStunMax - state.ganbanteinStunMin);
    applyStun(mon, sec, true);
    hit++;
  });
  logMsg(`💎 咖般塔音發動（${freeThisTime ? '觸媒之所讓這次不消耗礦石' : '消耗魔力礦石各 1'}）！${hit} 隻敵人被震暈。`);
  const left = Math.min(...GANBANTEIN_STONES.map(id => getItemQty(id)));
  if (left === 0) logMsg('💎 魔力礦石用完了，咖般塔音暫時發動不了。');
}

/* 魔擊術（#63）：普攻機率追加一發 MATK 傷害。

   官方是「拿 MATK 當數值、但走**物理**傷害流程」——所以這裡傷害源用 state.matk、
   減傷卻走物理防禦（`defOf(..., false)`）。這是本作第一個把「傷害源」與「防禦類型」
   拆開的地方；因為只有這一支需要，所以做成專屬的 proc，不去動 skillBaseDamage 的旗標。 */
function tryMagicCrasher(target, monDef) {
  if (!state.hasMagicCrasher || !target || target.hp <= 0) return;
  if (gameNow() < (state.magicCrasherReadyAt || 0)) return;
  if (rng() * 100 >= state.magicCrasherChance) return;
  state.magicCrasherReadyAt = gameNow() + state.magicCrasherCdSec * 1000;
  const elemMult = getElementMultiplierVsMonster('neutral', monDef, target);
  const dmg = mitigateDamage(
    state.matk * state.magicCrasherMult * elemMult * cardTargetDmgMult(monDef) * ailDmgTakenMult(target),
    ...defOf(monDef, 1, false, target));
  noteMonsterDamage(target, dmg);
  target.hp -= dmg;
  if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal');
  logMsg(`💫 魔擊術發動！追加 ${dmg} 點傷害！`);
  ailBreakOnDamage(target, monDef);
  if (target.hp <= 0) killMonster(monDef, target);
}

/* 狂怒之槍（#58）：受擊時機率進入狂怒。ATK 倍率與 ASPD 固定值各推一個 buff。

   官方是主動技能，代價是期間持續掉血、不能喝水也不能用技能。
   使用者指定改成**受擊觸發的被動**，代價換成低觸發率（10%）＋內部冷卻（30 秒），
   所以這裡不做掉血也不封鎖技能——那組代價已經被觸發條件取代了。

   `state.hasBerserk` 是劍士的「狂暴狀態」（HP<25% DEF−55%），跟這個無關，別混用。 */
function tryFrenzyProc() {
  if (!state.hasFrenzyProc || state.hp <= 0) return;
  if (gameNow() < (state.frenzyReadyAt || 0)) return;
  if (rng() * 100 >= state.frenzyChance) return;
  state.frenzyReadyAt = gameNow() + state.frenzyCdSec * 1000;
  const ms = state.frenzyDurSec * 1000;
  state.buffs.push({ type: 'atk', mult: state.frenzyAtkMult, msRemaining: ms, skillId: 'lk_berserk' });
  if (state.frenzyAspdFlat) {
    state.buffs.push({ type: 'aspd', mult: 1, flatBonus: state.frenzyAspdFlat, msRemaining: ms, skillId: 'lk_berserk' });
  }
  recomputeDerived(false);
  logMsg(`🔥 狂怒之槍發動！ATK ×${state.frenzyAtkMult}、ASPD +${state.frenzyAspdFlat}，持續 ${state.frenzyDurSec} 秒！`);
}

function trySpearCounterProc(mon, monDef) {
  if (!state.hasSpearCounterProc || !hasSpearEquipped()) return;
  if (gameNow() < (state.spearCounterReadyAt || 0)) return;
  if (rng() * 100 >= state.spearCounterChance) return;
  state.spearCounterReadyAt = gameNow() + (state.spearCounterCooldownSec || 10) * 1000;
  const dmg = mitigateDamage(skillBaseDamage(false, monDef, 1) * state.spearCounterMult, ...defOf(monDef));
  noteMonsterDamage(mon, dmg);
  mon.hp -= dmg;
  applyStun(mon, state.spearCounterStunSec || 2, true);
  logMsg(`🔱 長矛刺擊發動！對 ${monDef.name} 造成 ${dmg} 點反擊傷害，並使其暈眩了！`);
  if (mon.hp <= 0) killMonster(monDef, mon);
}

// 投擲長矛：敵人數≥2時，定時隨機對一隻造成傷害（需裝備矛類武器）
function trySpearBoomerangProc() {
  if (!state.hasSpearBoomerangProc || !hasSpearEquipped()) return;
  if (!state.monsters || state.monsters.length < 2) return;
  if (gameNow() < (state.spearBoomerangReadyAt || 0)) return;
  state.spearBoomerangReadyAt = gameNow() + (state.spearBoomerangCooldownSec || 5) * 1000;
  const mon = state.monsters[Math.floor(rng() * state.monsters.length)];
  const monDef = MONSTERS[mon.defId];
  const dmg = mitigateDamage(skillBaseDamage(false, monDef, 1) * state.spearBoomerangMult, ...defOf(monDef));
  noteMonsterDamage(mon, dmg);
  mon.hp -= dmg;
  logMsg(`🔱 投擲長矛發動！對 ${monDef.name} 造成 ${dmg} 點傷害！`);
  if (mon.hp <= 0) killMonster(monDef, mon);
}

// 衝鋒攻擊：敵人數≥2時，定時隨機對一隻造成傷害（不限武器）
function tryChargeRandomProc() {
  if (!state.hasChargeRandomProc) return;
  if (!state.monsters || state.monsters.length < 2) return;
  if (gameNow() < (state.chargeRandomReadyAt || 0)) return;
  state.chargeRandomReadyAt = gameNow() + (state.chargeRandomCooldownSec || 5) * 1000;
  const mon = state.monsters[Math.floor(rng() * state.monsters.length)];
  const monDef = MONSTERS[mon.defId];
  const dmg = mitigateDamage(skillBaseDamage(false, monDef, 1) * state.chargeRandomMult, ...defOf(monDef));
  noteMonsterDamage(mon, dmg);
  mon.hp -= dmg;
  logMsg(`🐎 衝鋒攻擊發動！對 ${monDef.name} 造成 ${dmg} 點傷害！`);
  if (mon.hp <= 0) killMonster(monDef, mon);
}

// 火之獵殺：被攻擊時觸發，對全體造成範圍魔法傷害
function tryOnHitAoeProc() {
  if (!state.hasOnHitAoeProc || !state.monsters || state.monsters.length === 0) return;
  if (gameNow() < (state.onHitAoeProcReadyAt || 0)) return;
  if (rng() * 100 >= state.onHitAoeProcChance) return;
  state.onHitAoeProcReadyAt = gameNow() + state.onHitAoeProcCooldownSec * 1000;
  logMsg('🔥 火之獵殺發動！');
  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const mon = state.monsters[i];
    if (!mon) continue;
    const monDef = MONSTERS[mon.defId];
    const elemMult = getElementMultiplierVsMonster(state.onHitAoeProcElement, monDef, mon);
    const dmg = mitigateDamage(state.matk * state.onHitAoeProcMult * elemMult, ...defOf(monDef, 1, true));
    noteMonsterDamage(mon, dmg);
    mon.hp -= dmg;
    wakeIfFrozen(mon);
    pushCombatLog(`  → 對 ${monDef.name} 造成 ${dmg} 點傷害！`);
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', state.onHitAoeProcElement || null);
    if (mon.hp <= 0) killMonster(monDef, mon);
  }
  if (typeof renderLog === 'function') renderLog();
}

// 火柱攻擊：普攻時機率觸發，對全體造成固定值+百分比範圍魔法傷害
function tryOnAttackAoeProc() {
  if (!state.hasOnAttackAoeProc || !state.monsters || state.monsters.length === 0) return;
  if (gameNow() < (state.onAttackAoeProcReadyAt || 0)) return;
  if (rng() * 100 >= state.onAttackAoeProcChance) return;
  state.onAttackAoeProcReadyAt = gameNow() + state.onAttackAoeCooldownSec * 1000;
  logMsg('🔥 火柱攻擊發動！');
  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const mon = state.monsters[i];
    if (!mon) continue;
    const monDef = MONSTERS[mon.defId];
    const elemMult = getElementMultiplierVsMonster(state.onAttackAoeElement, monDef, mon);
    const dmg = mitigateDamage((state.onAttackAoeFlatDmg + state.matk * state.onAttackAoeMult) * elemMult, ...defOf(monDef, 1, true));
    noteMonsterDamage(mon, dmg);
    mon.hp -= dmg;
    wakeIfFrozen(mon);
    pushCombatLog(`  → 對 ${monDef.name} 造成 ${dmg} 點傷害！`);
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', state.onAttackAoeElement || null);
    if (mon.hp <= 0) killMonster(monDef, mon);
  }
  if (typeof renderLog === 'function') renderLog();
}

// 冰刃之牆：沒有護盾在身且冷卻完畢時，自動補上一層護盾
function tryAutoShield() {
  if (!state.hasAutoShield) return;
  if (state.shields && state.shields.some(sh => sh.id === 'wz_icewall')) return;
  if (gameNow() < (state.autoShieldReadyAt || 0)) return;
  state.autoShieldReadyAt = gameNow() + state.autoShieldCooldownSec * 1000;
  if (!state.shields) state.shields = [];
  state.shields.push({ id: 'wz_icewall', remainingHp: state.autoShieldCapacity, remainingCharges: state.autoShieldCharges, expiresAt: gameNow() + 999999 * 1000 });
  logMsg('🧊 冰刃之牆自動展開！');
}

// 霜凍之術：被攻擊時觸發，對全體造成範圍魔法傷害並各自有機率暈眩
function tryOnHitAoeStunProc() {
  if (!state.hasOnHitAoeStunProc || !state.monsters || state.monsters.length === 0) return;
  if (gameNow() < (state.onHitAoeStunReadyAt || 0)) return;
  if (rng() * 100 >= state.onHitAoeStunChance) return;
  state.onHitAoeStunReadyAt = gameNow() + state.onHitAoeStunCooldownSec * 1000;
  logMsg('❄️ 霜凍之術發動！');
  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const mon = state.monsters[i];
    if (!mon) continue;
    const monDef = MONSTERS[mon.defId];
    const elemMult = getElementMultiplierVsMonster(state.onHitAoeStunElement, monDef, mon);
    const dmg = mitigateDamage(state.matk * state.onHitAoeStunMult * elemMult, ...defOf(monDef, 1, true));
    noteMonsterDamage(mon, dmg);
    mon.hp -= dmg;
    wakeIfFrozen(mon);
    if (rng() * 100 < state.onHitAoeStunStunChance) applyStun(mon, state.onHitAoeStunStunSec, true);
    pushCombatLog(`  → 對 ${monDef.name} 造成 ${dmg} 點傷害！`);
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', state.onHitAoeStunElement || null);
    if (mon.hp <= 0) killMonster(monDef, mon);
  }
  if (typeof renderLog === 'function') renderLog();
}

// 泥沼地：被攻擊時觸發反制暈眩攻擊者（獨立於緩速術的狀態，避免同時學習時互相覆蓋）
function tryOnHitStunProc2(mon, monDef) {
  if (!state.hasOnHitStunProc2) return;
  if (gameNow() < (state.onHitStunReadyAt2 || 0)) return;
  if (rng() * 100 >= state.onHitStunChance2) return;
  state.onHitStunReadyAt2 = gameNow() + state.onHitStunCooldownSec2 * 1000;
  applyStun(mon, state.onHitStunSec2, true);
  logMsg(`💫 泥沼地發動！${monDef.name} 暈眩了！`);
}

/* ---------------- 戰鬥主迴圈 ---------------- */
function startLoop() {
  if (tabSessionBlocked() || _leftGame) return;
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = setInterval(gameTick, TICK_MS);
  _loopOn = true;
}
/* 停掉主迴圈。分頁切走時用（#135）。

   為什麼要停：瀏覽器會把背景分頁的 setInterval 壓成 1 秒一次，離開超過五分鐘
   再壓成**一分鐘一次**。降頻本身還不是最糟的，糟的是這個 tick 有兩半，
   而兩半對「久久才跑一次」的反應完全不同：

     玩家攻擊  用累積時間差（attackAccumulator），會把缺的刀一次補完
     慢心跳    `if (now - _lastSlowTick >= 1000) { _lastSlowTick = now; … }`
               —— 多出來的時間**直接丟掉**，過了 60 秒也只跑一次

   於是切回來時：玩家一口氣爆發（使用者回報的「加速打怪畫面」），
   而掛在慢心跳裡的隊友、自然回復、自動喝藥、自動技能一次都沒補到
   （「組隊時就沒有加速，甚至直接沒經驗」）。

   與其兩邊都去補（要動 buff、冷卻、生怪、怪物攻擊各自的 wall-clock 判斷），
   不如承認「分頁切走就是離線」，交給離線結算算——那支本來就在做這件事。 */
function stopLoop() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  _loopOn = false;
}
/* 用獨立旗標而不是 `!!tickTimer`：計時器 id 是不透明值，不保證非 0
   （Node 的測試治具就把 setInterval 樁成回傳 0），拿它當布林會漏判。 */
let _loopOn = null;   // null＝這次還沒跑過（剛建角）
function loopRunning() { return !!_loopOn; }
/* 回選角畫面後，記憶體裡還留著剛才的角色：不再存檔、不再跑迴圈，等下次讀檔或建角才解除。
   以前選角畫面上的重新整理、強制更新會拿舊資料蓋回去，離線時間也歸零（使用者 2026-12-20） */
let _leftGame = false;
function leaveGame() { stopLoop(); _leftGame = true; }

/* 場域持續效果的一跳：光耀之堂（回血）、十字驅魔攻擊（範圍聖傷）、聖音…
   抽成獨立一支是因為**隊友也會放這些**（#131）。以前這段長在 gameTick() 裡面，
   而 gameTick 只跑玩家那一份——隊友祭司放的光耀之堂等於掛上去就沒人理，
   一跳都不會發生。現在 alliesTick() 會換身進去各跑一次。 */
// 場域每一跳：攻城統計記成這個技能打的、補的
function fieldStatScope(f, fn) {
  const prev = _hitWhat;
  _hitWhat = f.name || null;
  try { return healStatScope('skill', fn); } finally { _hitWhat = prev; }
}
function tickFieldEffects() {
  if (state.activeFieldEffects && state.activeFieldEffects.length > 0) landProtectSweep();
  if (state.activeFieldEffects && state.activeFieldEffects.length > 0) {
    const now = gameNow();
    state.activeFieldEffects = state.activeFieldEffects.filter(f => now < f.endsAt && f.meteors !== 0);
    state.activeFieldEffects.forEach(f => fieldStatScope(f, () => {
      if (now < f.nextTickAt) return;
      /* **補跳**：這個迴圈住在每秒一次的慢心跳裡，但場域可以宣告比 1 秒更短的間隔
         （#72 火煙瓶投擲官方就是 0.5 秒）。只推一次時間戳的話，0.5 秒的場域
         實際上每秒只結算一次，傷害直接砍半。改成算出這一秒該跳幾次，一次補齊。
         上限 20 跳是保險：分頁切回前景時 now 可能一口氣跳很遠。 */
      let ticks = 1;
      if (f.tickIntervalSec > 0) {
        ticks = Math.min(20, Math.max(1, Math.floor((now - f.nextTickAt) / (f.tickIntervalSec * 1000)) + 1));
      }
      f.nextTickAt = now + f.tickIntervalSec * 1000;
      f.ticksThisRound = ticks;
      if (f.kind === 'selfheal') {
        const before = state.hp;
        if (state.hp > 0) state.hp = Math.min(state.maxHp, state.hp + Math.round(f.amount * healRecvMult()));   // 倒下的施放者不會被自己的場地補起來
        if (state.hp > before) {
          logMsg(`💚 「${f.name}」持續恢復了 ${state.hp - before} 點HP。`);
          if (typeof showPlayerFloat === 'function') showPlayerFloat('+' + (state.hp - before), 'heal');
        }
        /* 光耀之堂是範圍治療，站在裡面的隊友也該回血（#131）。
           倒地的不算——復活是天使之嘆息那條路，不能靠站在陣裡自己爬起來。 */
        if (f.party) {
          const healed = [];
          forEachPartyMate(mate => {
            const b = state.hp;
            state.hp = Math.min(state.maxHp, state.hp + Math.round(f.amount * healRecvMult()));   // 換身中：state 是隊友
            if (state.hp > b) healed.push(mate);
          });
          if (healed.length) pushCombatLog(`  → 「${f.name}」也治療了 ${partyMateNames(healed)}。`, 'ally');
        }
        /* 光耀之堂：身邊（5×5）的不死／惡魔怪受到回復量一半的傷害（rAthena skill.cpp UNT_SANCTUARY） */
        if (f.undeadDmg) {
          for (const mon of (state.monsters || []).slice()) {
            const def = MONSTERS[mon.defId];
            if (!def || mon.hp <= 0 || !(mon.d <= SANCTUARY_RADIUS)) continue;
            if (def.race !== 'undead' && def.race !== 'demon' && def.element !== 'undead') continue;
            const dmg = Math.max(1, Math.floor(f.amount / 2)) * ticks;
            noteMonsterDamage(mon, dmg);
            mon.hp -= dmg;
            pushCombatLog(`  → 「${f.name}」對 ${def.name} 造成 ${dmg} 點傷害！`);
            if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', 'holy');
            if (mon.hp <= 0) killMonster(def, mon);
            else if (f.knockback) pushBack(mon, f.knockback);   // 官方擊退 2 格（T9）
          }
        }
      } else if (f.kind === 'aoe_holydmg') {
        // 隕石術：每跳一顆，落點在中心 ±3 格內隨機，各打落點周圍 7×7（rAthena）
        const drops = f.meteors ? Math.min(ticks, f.meteors) : 1;
        if (f.meteors) { f.meteors -= drops; f.ticksThisRound = 1; }
        for (let n = 0; n < drops; n++) if (state.monsters && state.monsters.length > 0) {
          const spot = f.meteors == null || !f.center ? null
            : [0, 1].map(k => f.center.d * (k ? Math.sin(f.center.a || 0) : Math.cos(f.center.a || 0)) + Math.floor(rng() * 7) - 3);
          const inside = mon => spot && Number.isFinite(mon.d)
            ? Math.abs(mon.d * Math.cos(mon.a || 0) - spot[0]) <= 3 + DIST_EPS && Math.abs(mon.d * Math.sin(mon.a || 0) - spot[1]) <= 3 + DIST_EPS
            : !f.center || !Number.isFinite(mon.d) || planarDist(mon, f.center) <= f.radius + DIST_EPS;
          state.monsters.filter(inside).forEach(mon => {
            const monDef = MONSTERS[mon.defId];
            const elemMult = getElementMultiplierVsMonster(f.element || 'holy', monDef, mon);
            const dmg = mitigateDamage(state.matk * f.mult * elemMult, ...defOf(monDef, 1, true)) * (f.ticksThisRound || 1);
            noteMonsterDamage(mon, dmg);
            mon.hp -= dmg;
            wakeIfFrozen(mon);
            // 暴風雪照官方是冰凍（fieldAilment，使用者 2026-11-16 回報看起來是暈眩）；其餘場地魔法維持暈眩
            if (f.stunChance && rng() * 100 < f.stunChance) { if (f.ailment === 'freeze') applyAilment(mon, monDef, 'freeze', { sec: f.stunSec || 1 }); else applyStun(mon, f.stunSec || 1, true); }
            if (f.knockback && mon.hp > 0) pushBack(mon, f.knockback);
            if (f.mark && mon.hp > 0) mon[f.mark.key] = gameNow() + f.mark.sec * 1000;   // 雲殺：雲毒
            pushCombatLog(`  → 「${f.name}」對 ${monDef.name} 造成 ${dmg} 點傷害！`);
            // 場地魔法（隕石術、十字驅魔…）每一跳也照屬性上色
            if (f.hits > 1 && typeof showSkillHitNumbers === 'function') showSkillHitNumbers(mon.id, dmg, f.hits, f.element);
            else if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', f.element || 'holy');
          });
          for (let i = state.monsters.length - 1; i >= 0; i--) {
            const mon = state.monsters[i];
            if (mon && mon.hp <= 0) killMonster(MONSTERS[mon.defId], mon);
          }
          if (typeof renderLog === 'function') renderLog();
        }
      /* 鍊金術士（#72）：火煙瓶投擲的物理火場，與生物調撥／生命體召喚的定時攻擊。
         三者同一個形狀——每隔 N 秒對敵人打一次 ATK 倍率的物理傷害，
         所以共用一個 kind，差別只在打全體還是單體、有沒有附帶回血。
         **不是新增召喚實體**：本作玩家側召喚是 0 行，使用者 2026-08-10 指定
         把「有隻寵物在打」換成「場域定時自動攻擊」。 */
      } else if (f.kind === 'alchemy_strike') {
        if (state.monsters && state.monsters.length > 0) {
          const targets = f.aoe ? state.monsters.slice() : [state.monsters[0]];
          targets.forEach(mon => {
            const monDef = MONSTERS[mon.defId];
            if (!monDef || mon.hp <= 0) return;
            /* 這三招（火煙瓶投擲／生物調撥／生命體召喚）打的是 ATK，
               所以照 #76 的規則要判定命中——場域不是免死金牌。 */
            if (!skillHits(SKILLS[f.skillId], f.skillLv || 1, monDef, mon)) {
              pushCombatLog(`  → 「${f.name}」被 ${monDef.name} 閃避了！`);
              return;
            }
            const em = getElementMultiplierVsMonster(f.element || 'neutral', monDef, mon);
            const dmg = (mitigateDamage(
              weaponChainDamage(monDef, em, false) * f.mult * cardTargetDmgMult(monDef) * ailDmgTakenMult(mon),
              ...defOf(monDef, 1, false, mon)) + raceFlatBonus(monDef)) * (f.ticksThisRound || 1);
            noteMonsterDamage(mon, dmg);
            mon.hp -= dmg;
            wakeIfFrozen(mon);
            pushCombatLog(`  → 「${f.name}」對 ${monDef.name} 造成 ${dmg} 點傷害！`);
            if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', f.element || null);
          });
          for (let i = state.monsters.length - 1; i >= 0; i--) {
            const mon = state.monsters[i];
            if (mon && mon.hp <= 0) killMonster(MONSTERS[mon.defId], mon);
          }
          if (typeof renderLog === 'function') renderLog();
        }
        // 生物調撥的回血那半：官方沒有，是使用者 2026-08-10 指定的（打一下補 500）
        if (f.healFlat) {
          const before = state.hp;
          state.hp = Math.min(state.maxHp, state.hp + f.healFlat * (f.ticksThisRound || 1));
          if (state.hp > before) pushCombatLog(`  → 「${f.name}」回復了 ${state.hp - before} 點HP。`);
        }
      } else if (f.kind === 'gospel') {
        gospelTick(f);                    // 聖殿十字軍（#74）：聖音每 10 秒的隨機祝福與詛咒
      } else if (f.kind === 'multi_dot') {
        if (state.monsters && state.monsters.length > 0 && f.targetIds && f.targetIds.length > 0) {
          const targets = state.monsters.filter(m => f.targetIds.includes(m.id));
          targets.forEach(mon => {
            const monDef = MONSTERS[mon.defId];
            const elemMult = getElementMultiplierVsMonster(f.element || 'none', monDef, mon);
            const dmg = mitigateDamage(state.matk * f.mult * elemMult, ...defOf(monDef, 1, true)) * (f.ticksThisRound || 1);
            noteMonsterDamage(mon, dmg);
            mon.hp -= dmg;
            wakeIfFrozen(mon);
            pushCombatLog(`  → 「${f.name}」對 ${monDef.name} 造成 ${dmg} 點持續傷害！`);
            if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', f.element || null);
          });
          for (let i = state.monsters.length - 1; i >= 0; i--) {
            const mon = state.monsters[i];
            if (!mon) continue;
            if (f.targetIds.includes(mon.id) && mon.hp <= 0) killMonster(MONSTERS[mon.defId], mon);
          }
          if (typeof renderLog === 'function') renderLog();
        }
      }
    }));
  }
}

/* 玩家（state 指向的那個人）這一拍的戰鬥：找目標、攻擊技能欄、走位、普攻。
   gameTick 與攻城戰的敵方世界（js/actor_battle.js）共用。回傳 dodging。 */
function playerCombatStep(moveDt) {
  if (typeof manualActive === 'function' && manualActive()) return manualCombatStep(moveDt);   // 手操（js/manual_play.js）
  ensureNearestTarget();
  const dodging = typeof bossDodging === 'function' && bossDodging(state);   // 打王閃避中：不放技能、不普攻、不追怪
  if (state.autoSkill && !dodging && !(huntFilterOn() && !hasFightTarget())) tryAutoCastSkill();   // 只打勾選的怪：場上只有不打的就不放
  if (hasFightTarget()) {
    // 使用攻擊間隔控制攻擊頻率（累積時間差模式）
    const now = gameNow();
    // 從無怪→有怪時重設，避免安全區累積爆發
    if (!state._prevHadMonsters) {
      state.attackAccumulator = 0;
      state.lastAttackTime = now;
    }
    state._prevHadMonsters = true;
    state.attackAccumulator += now - state.lastAttackTime;
    state.lastAttackTime = now;
    // 緩緩移動那批：攻速下降＝攻擊間隔拉長（不直接改 state.attackInterval，
    // 那是 recomputeDerived 算出來的角色數值，改了會被下一次重算蓋掉又難追）
    const atkInterval = state.attackInterval / Math.max(0.2, 1 + pDebuff('aspdPct') / 100);
    if (!state.casting && !dodging && !playerImmobile()) tickPassiveProcs(now);
    /* 目標不在普攻距離內：走過去（只縮短目標的距離），這段時間不累積攻擊 */
    const tgt = state.monsters[0];
    const engage = Math.min(partyEngageRange(), viewCapVs(state.monsters && state.monsters[0]));
    // 自由施法（官方 SA_FREECAST）：詠唱中照樣走向目標
    const freeMove = !!state.casting && skillLv('sa_freecast') > 0;
    if ((state.casting && !freeMove) || dodging) state.attackAccumulator = 0;   // 詠唱中、閃避中不普攻、不走路
    else if (state.autoAttack === false && tgt && Number.isFinite(tgt.d) && tgt.d <= engage + DIST_EPS) {
      state.attackAccumulator = 0;   // 自動普攻關：站定只放技能
    }
    else if (tgt && Number.isFinite(tgt.d) && tgt.d > engage + DIST_EPS) {
      // 走向目標：玩家真的移動（其他怪、場地物件一起平移），目標距離剛好縮短 step
      // 打王手動操控（T51 第 4 期）：玩家正在自己移動、或紅圈還在地上時，不自動走回去
      const manualHold = state._manualMoving || (typeof manualActive === 'function' && manualActive() && (state.bossCasts || []).length > 0);
      const walkStep = Math.min(tgt.d - engage, moveDt / PLAYER_WALK_MS);
      // 紅圈還在：走過去會踩進預警範圍就停著（不然閃出去又走回來，來回抖）
      const castHold = typeof bossWalkBlocked === 'function' && bossWalkBlocked(walkStep, tgt.a || 0);
      if (!playerCantMove() && !manualHold && !castHold) playerMoveBy(walkStep, tgt.a || 0);
      // 這一拍就追進普攻射程（目標慢慢退、例如節慶怪被隊友打到在逃）：攻擊計時不清，
      // 不然隊友一直打、怪一直退，玩家永遠在走（使用者 2026-11-26）
      // 為了短射程技能往前走、或走不動時，普攻打得到就照打
      if (state.autoAttack === false || !targetInAttackRange(tgt)) state.attackAccumulator = 0;
    } else if (tgt && Number.isFinite(tgt.d) && !targetInAttackRange(tgt)) {
      state.attackAccumulator = 0;   // 站在技能射程上，普攻打不到
    }
    if (state.casting) state.attackAccumulator = 0;   // 詠唱中不普攻（自由施法只放行走路）
    tickPendingSwing(now);   // T1：上一下揮擊到點了就結算
    while (state.attackAccumulator >= atkInterval) {
      state.attackAccumulator -= atkInterval;
      // 昏迷／冰凍／石化／睡眠／混亂：不能攻擊。累積器照樣扣，不然解除的瞬間會一口氣連打
      if (playerImmobile()) continue;
      startPlayerSwing(now, atkInterval);
      if (state.monsters.length === 0) break;
    }
  }
  return dodging;
}

/* 怪物普攻間隔：自己的加速增益（NPC_AGIUP／BS_ADRENALINE／KN_TWOHANDQUICKEN）縮短，
   勿忘我（#68）拉長。gameTick 與倒地續戰（攻城、道館）共用（盤查 G6） */
function monAttackIntervalMs(mon, monDef) {
  return ((monDef && monDef.atkInterval) ? monDef.atkInterval * 1000 : 1000)
    / (1 + monBuff(mon, 'aspdPct') / 100)
    / monDebuffAspd(mon);
}
/* 倒地續戰的怪物出手：主角倒下時怪照打隊友（js/gvg.js、js/dojo.js） */
function downedMonstersAttack(now) {
  (state.monsters || []).forEach(mon => {
    const md = MONSTERS[mon.defId];
    if (!md || md.actorProxy || md.passive) return;
    if (!mon.lastAttackTime) mon.lastAttackTime = now;
    if (!monInRange(mon) || mon._bossCast) { mon.lastAttackTime = now; return; }
    if (now - mon.lastAttackTime >= monAttackIntervalMs(mon, md)) { mon.lastAttackTime = now; monsterAttackSingle(mon); }
  });
}
/* 每秒：持續傷害（怪身上的中毒、出血；玩家與隊友身上的異常）。
   隊友以前只扣玩家，中毒出血對隊友沒效果（盤查 A1） */
function combatDotTick() {
  tickPoisonDot();          // 中毒持續傷害：每秒跳一次
  tickBleed();              // 出血持續傷害：每秒扣最大HP的固定比例
  if (state.hp > 0) tickPlayerAilments();   // 玩家身上的中毒／出血，順便清掉過期的異常狀態
  allyList().forEach(a => { if (a && !a._downed && a.hp > 0) withAlly(a, tickPlayerAilments); });
}
/* 每秒、跟戰鬥有關的被動系統。gameTick 與攻城敵方世界共用（盤查 G5：敵方世界以前沒跑這批） */
function combatSlowTick() {
  tryAutoShield();          // 冰刃之牆被動：自動補上護盾
  tickCartBoost();          // 手推車加速被動（#60）：60 秒到期後隔 10 秒自己續上
  tickSpirits();            // 武僧的氣球體（#70）：補球、滿球自動爆氣、爆氣中滿球自動金剛不壞
  tickThirdJob();
  tickConverter();          // 賢者的肯貝特武器附魔（#71）：面板選定屬性後自動維持
  trySpearBoomerangProc();  // 投擲長矛：敵人數≥2時定時隨機攻擊
  tryChargeRandomProc();    // 衝鋒攻擊：敵人數≥2時定時隨機攻擊
  tickFieldEffects();       // 場域持續效果（光耀之堂、十字驅魔攻擊、聖音…）
}
/* 合奏／歌曲類的維持費（#77 落花伴著月光下的水車小屋）：每 N 秒扣一次 SP。
   SP 不夠就讓 buff 直接結束——官方也是唱不下去就停。 */
function tickSongDrain() {
  if (!state.buffs || !state.buffs.length) return;
  const now2 = gameNow();
  state.buffs.slice().forEach(b => {
    if (!b.spDrain || !b.drainNextAt || now2 < b.drainNextAt) return;
    b.drainNextAt = now2 + (b.drainEverySec || 10) * 1000;
    if (state.sp < b.spDrain) {
      state.buffs = state.buffs.filter(x => x !== b);
      logMsg('🎼 SP 不足，演奏中斷了。');
      return;
    }
    state.sp -= b.spDrain;
  });
}
// 隊友詩人／舞孃的演奏也要扣自己的 SP（盤查 A3）
function tickSongDrainAll() {
  tickSongDrain();
  allyList().forEach(a => { if (a && !a._downed) withAlly(a, tickSongDrain); });
}
/* 雲端校時把時鐘往回撥：這幾個「上次做到哪」會變成未來的時間，角色要等時鐘追上才會動（使用者 2026-12-25）。一起挪回來 */
function fixClockBack() {
  const now = gameNow(), back = (state._lastMoveTick || 0) - now;
  if (back <= 0) return;
  const pull = (o, ks) => ks.forEach(k => { if (o[k] > now) o[k] = Math.min(now, o[k] - back); });
  pull(state, ['_lastMoveTick', '_lastSlowTick', '_lastHpMoveTick', 'lastAttackTime', 'lastSpawnTime', '_walkAt']);
  (state.monsters || []).forEach(m => pull(m, ['lastAttackTime']));
  allyList().forEach(a => { if (a) pull(a, ['_lastAttackAt', '_swingAt']); });
  [state, ...allyList()].forEach(o => { if (o && o.casting) { o.casting.startAt -= back; o.casting.endAt -= back; } });
  if (typeof onGameClockBack === 'function') onGameClockBack(back);
}
function gameTick() {
  _allyWrites = new Map();
  try { gameTickInner(); } finally { flushAllyWrites(); }
}
function gameTickInner() {
  if (!state || tabSessionBlocked()) return;
  fixClockBack();
  liveRateTick(TICK_MS / 1000);
  tickCooldowns();
  tickBuffs();
  /* 隊友身上的全體輔助 buff 也要倒數（#95）。**跟 tickBuffs 同一拍**——
     擺到下面那個「借慢心跳」的區塊裡的話，每秒只會扣掉 100ms，
     30 秒的幸運之頌歌會撐成 5 分鐘。 */
  tickAllyBuffs();
  tickAllyCooldowns();   // 隊友冷卻也要倒數（#116），不然輔助技能只放第一發
  // 攻城開場對峙：兩邊都停住，倒數完才開打（js/actor_battle.js）
  if (typeof tickActorStandoff === 'function' && tickActorStandoff(gameNow())) { onTickUI(); return; }

  if (state.hp <= 0) {   // 等待復活流程；攻城中玩家倒下、隊友繼續打（js/gvg.js）
    if (state.gvg && typeof gvgDownedTick === 'function') gvgDownedTick();
    else if ((state.dojo || towerInside()) && typeof dojoDownedTick === 'function') dojoDownedTick();   // 無盡之塔、道館：隊友繼續打、撐 15 秒扶主角
    else if (state._fallen) fallenTick();
    if (state._fallen || state.hp > 0 || state.dojo || towerInside()) onTickUI();   // 隊友還在打：血條、畫面照更新
    return;
  }

  // 每秒執行一次的系統（回復、自動喝藥、自動技能）
  if (!state._lastSlowTick) state._lastSlowTick = gameNow();
  if (gameNow() - state._lastSlowTick >= 1000) {
    state._lastSlowTick = gameNow();
    if (!shipHurt()) passiveRegen();   // 沉船開場等艾琳補血
    tickAllyRegen();          // 隊友也有自然回復（#105）
    townRestore();
    if (!shipHurt()) autoUsePotion();
    autoUseSpPotion();
    autoUseAspdPotion();
    autoUseCandy();
    // 成就一律在這裡集中判定，不在戰鬥流程裡埋觸發點（詳見 achievements.js 開頭說明）
    checkAchievements();
    tickHuntBoard();
    tickAttendance();
    tickPetFeed();
    if (typeof tickLiveEvents === 'function') tickLiveEvents(gameNow());
    if (typeof tickGuild === 'function') tickGuild(gameNow());   // 公會招募成員的經驗（js/guild.js，照真實時間）   // T66 上線隨機事件（js/live_events.js）
    // 攻擊技能欄改到 gameTick 每拍檢查（見 tickCasting 之後），這裡只剩輔助技能
    // 輔助技能獨立控制，不受自動施放技能開關影響；坐著不放
    if (!state.sitting) tryAutoCastSupportSkills();
    combatDotTick();
    // 手推車使用被動：定時從等級解鎖的道具池隨機獲得1個
    if (state.hasAutoCartItem) {
      const readyAt = state.cartItemReadyAt || 0;
      if (gameNow() >= readyAt) {
        state.cartItemReadyAt = gameNow() + (state.cartItemIntervalSec || 15) * 1000;
        const pool = (state.cartItemPool && state.cartItemPool.length) ? state.cartItemPool : ['carrot'];
        const itemId = pool[Math.floor(rng() * pool.length)];
        addItem(itemId, 1, 'skill');
        logMsg(`🛒 手推車翻出了一個 ${ITEMS[itemId].name}！`);
      }
    }
    // 自動販賣：玩家勾選的道具，每30秒自動以原價賣出全部
    tryAutoSell();
    /* 沒選箭種就先挑一種（#129）。**不能只放在 tryAutoBuyArrow() 裡面**：
       那支第一行問的是 `state.autoBuyArrow`，玩家把自動購買關掉之後，
       連背包裡現成的箭都會用不到。 */
    ensurePlayerAmmo();
    // 自動補箭：弓箭手掛機時箭快見底就自動補貨
    tryAutoBuyArrow();
    tryAutoBuyMats();   // 魔力礦石／陷阱道具
    // 隊友的箭也由玩家出（#93）。**要排在 alliesTick 前面**，這一秒買的這一秒就射得到
    tryAutoBuyAllyArrow();
    // 隊友（#83）：借慢心跳跑，攻擊次數照各自的攻擊間隔補齊
    shipTick();   // 沉船劇情、同伴（js/ship_tutorial.js）
    alliesTick();
    tryAutoBuyReviveLeaf();
    combatSlowTick();
  }
  tickSongDrainAll();

  // 每10秒：移動時恢復HP（戰鬥中也有效）
  if (state.hpMoveRegen) {
    if (!state._lastHpMoveTick) state._lastHpMoveTick = gameNow();
    if (gameNow() - state._lastHpMoveTick >= 10000) {
      state._lastHpMoveTick = gameNow();
      const healAmt = Math.max(1, Math.ceil(state.maxHp * 0.05));
      if (state.hp < state.maxHp) {
        state.hp = Math.min(state.maxHp, state.hp + healAmt);
        logMsg(`💚 移動恢復：回復 ${healAmt} HP。`);
      }
    }
  }

  if (!state.monsters) state.monsters = [];
  // 近戰模式持續生怪，遠攻模式等怪物死後再生
  spawnMonster();
  const moveNow = gameNow();
  const moveDt = Math.min(1000, moveNow - (state._lastMoveTick || moveNow));
  state._lastMoveTick = moveNow;
  tickGroundUnits(moveNow);
  tickMonsterMovement(moveDt, moveNow);
  tickMonsterMetamorph();
  tickAllyFormation(moveDt);
  if (typeof tickBossFight === 'function') tickBossFight(moveDt, moveNow);   // 打王：紅圈與自動閃避（js/boss_fight.js）
  if (typeof tickManualPlay === 'function') tickManualPlay(moveDt);   // 手操走位（js/manual_play.js）
  tickCasting(moveNow);
  tickWarpWait(moveNow);
  alliesCastTick(moveNow);
  /* 攻擊技能欄每拍檢查（原本在每秒一次的慢心跳）：交戰距離每拍都在判斷「技能可放就站在技能射程」，
     施放卻要等下一秒，中間角色會站在技能射程上乾等、普攻也打不到。隊友仍在 alliesTick（每秒）。 */
  sitTick();
  const dodging = state.sitting ? false : playerCombatStep(moveDt);   // 坐著不打
  if (hasFightTarget()) {
    const now = gameNow();

    // 怪物攻擊（每隻怪物獨立攻擊間隔）
    if (state.monsters.length > 0) {
      state.monsters.forEach(mon => {
        if (!mon.lastAttackTime) mon.lastAttackTime = now;
        const monDef = MONSTERS[mon.defId];
        if (monDef && (monDef.actorProxy || monDef.passive)) return;   // 攻城戰的敵方角色：出手在敵方世界（js/actor_battle.js）
        const interval = monAttackIntervalMs(mon, monDef);
        // 還沒走到射程內：不攻擊，抵達後從頭計一次攻擊間隔；打王時王在蓄力紅圈也不普攻
        if (!monInRange(mon) || mon._bossCast) { mon.lastAttackTime = now; return; }
        if (now - mon.lastAttackTime >= interval) {
          mon.lastAttackTime = now;
          if (typeof playMonsterAttack === 'function') playMonsterAttack(mon.id);
          monsterAttackSingle(mon);
        }
      });
    }
  } else {
    state._prevHadMonsters = false;
    _pendingSwing = null;
    if (state.bossHunt) { /* 討伐首領中：完全停下（js/boss_fight.js） */ }
    else if (state.sitting) { /* 坐著：不走 */ }
    else if (state.travel) tickTravel(moveDt);   // 趕路：沒有擋路的就往傳點走
    else if (typeof tickTownFreeWalk === 'function' && tickTownFreeWalk(moveDt)) { /* 主城自己走（js/towns.js） */ }
    else if (state.townTarget && typeof tickTownWalk === 'function') tickTownWalk(moveDt);   // T27：城裡走向 NPC
    else if (state._manualMoving || (typeof manualActive === 'function' && manualActive())) { /* 手操：不漫遊；半手操：正在自己走 */ }
    else tickRoam(moveDt, moveNow);         // 沒怪：漫遊找怪
  }
  if (typeof tickActorBattle === 'function') tickActorBattle(gameNow());   // 攻城戰：敵方隊伍（js/actor_battle.js）
  saveGameThrottled();
  onTickUI();
}

/* ---------------- 自然回復 ----------------
   官方 pre-RE 的自然回復是**按 tick 給量**：
     HP：每 6 秒回 MaxHP/200 + VIT/5
     SP：每 8 秒回 MaxSP/100 + INT/6
   本作的迴圈是每秒跑一次，所以把官方的量除以 tick 長度換算成每秒速率。

   `REGEN_IDLE_SCALE` 是放置遊戲的加速倍率。改成官方節奏之前這裡是
   `MaxHP×1.5% + VIT×0.15` **每秒**，實測相當於官方的 14~17 倍——
   Lv99 角色 65 秒回滿，而且回血比全遊戲任何一隻怪的輸出都快，站著不動打不死。
   調難度只要改這一個數。 */
const REGEN_IDLE_SCALE = 3.5;
/* 近戰模式場上同時最多幾隻。衝鋒攻擊、召喚小弟、BOSS 帶小弟都照這個數字補位。 */
const MELEE_MAX_MONSTERS = 5;
/* 近戰模式**一次生幾隻**（使用者 2026-08-16 指定「隨機 1~3 隻」）。
   跟上面的上限是兩回事：上限管場上總數，這個管每次補怪的批量。
   實際生出來的數量還會被剩餘空位夾住，所以場上不會超過 MELEE_MAX_MONSTERS。 */
const MELEE_SPAWN_BATCH_MAX = 3;
/* 開了 BOSS 模式之後，每次補怪抽到 MVP 的機率（%）。
   圖鑑的「出沒地圖」也讀這個數字換算每張圖的出現率（#108），
   所以兩邊不會各寫各的。
   20 → 5（使用者 2026-11-14：有了 MVP 點數，免得狂刷 MVP）
   迷你王 20 → 10（使用者 2026-11-26：迷你王要比 MVP 常見，比照正版重生時間約 2:1）
   兩個都是**每批**擲一次，不是每隻（以前逐隻擲，一批 3 隻時迷你王實際約 49%） */
const MVP_SPAWN_CHANCE_PCT = 5;
const MINIBOSS_SPAWN_CHANCE_PCT = 10;

const REGEN_HP_TICK_SEC = 6;
const REGEN_SP_TICK_SEC = 8;
/* 每秒實際回多少 HP/SP。抽出來是為了讓角色分頁印得出同一個數字（#102）——
   禪心／運氣調息／聖母之頌歌那類技能**只動回復速度、不動上限**，
   而畫面上沒有任何地方看得到回復速度，點下去就像什麼都沒發生
   （使用者 2026-08-16：「法師 禪心點了 沒有加sp」）。
   `passiveRegen()` 與角色分頁讀同一支，不會再有「顯示跟實際對不上」。 */
function regenPerSecond() {
  // 卡片的「HP/SP恢復力+N%」加成
  const regenMult = (state.hpRegenMult || 1) * (1 + (state.cardHpRegenPct || 0) / 100) * (1 + buffMult('hpregenpct').flatBonus / 100);
  /* 運氣調息（#70）：官方是「坐著時每 10 秒回復 N + N% MaxHP」。本作沒有坐下的動作，
     使用者指定改成常駐——併進每 tick 的量（跟禪心同一個位置），不另開回血心跳。 */
  const mr = state.monkRegen;
  const monkHp = mr ? mr.hpFlat + state.maxHp * (mr.hpPct / 100) : 0;
  const monkSp = mr ? mr.spFlat + state.maxSp * (mr.spPct / 100) : 0;
  const hpPerTick = state.maxHp / 200 + state.stats.vit / 5 + monkHp;
  /* 恢復力可以是負的（幽靈波利 −25%、七彩飛龍 −100%），所以不能無腦 Math.max(1,…)——
     那會讓「恢復力歸零」的卡片還是每秒回 1 點。降到 0 以下就是完全不回。 */
  const hp = regenMult <= 0 ? 0 : Math.max(1, Math.ceil(hpPerTick / REGEN_HP_TICK_SEC * REGEN_IDLE_SCALE * regenMult));
  /* 禪心：官方是「每個 SP tick +3~30」，所以跟基底一樣要除以 tick 長度，
     不然一個技能就蓋過整條自然回復。百分比那項同理。 */
  const zenFlat = state.zenSpFlatBonus || 0;
  const zenPct = state.maxSp * ((state.zenSpPctBonus || 0) / 100);
  const spPerTick = state.maxSp / 100 + state.stats.int / 6 + zenFlat + zenPct + monkSp;
  // 聖母之頌歌buff：SP恢復速度倍率
  const sprateMult = buffMult('sprate').mult;
  const spRegenMult = (state.spRegenMult || 1) * sprateMult
    * (1 + ((state.cardSpRegenPct || 0) + (state.skillSpRegenPct || 0)) / 100);
  const sp = spRegenMult <= 0 ? 0 : Math.max(1, Math.ceil(spPerTick / REGEN_SP_TICK_SEC * REGEN_IDLE_SCALE * spRegenMult));
  // 坐下：官方 tick 間隔減半（HP 6→3 秒、SP 8→4 秒），等於回復速度 ×2
  const sit = state.sitting ? SIT_REGEN_MULT : 1;
  return { hp: hp * sit, sp: sp * sit };
}

/* ---------------- 坐下（使用者 2026-12-17，比照 RO） ----------------
   自然回復 ×2。坐著不走、不普攻、不放技能（隊友照打）。
   被打、開始趕路、點 NPC／地面、手操下指令就站起來。詠唱中、攻城／道館／挑戰首領不能坐。
   騎乘可以坐（官方大嘴鳥身體有坐下動作，使用者 2026-12-17 回報騎士系列坐不下去）。 */
const SIT_REGEN_MULT = 2;
function sitBlockReason() {
  if (!state || !(state.hp > 0)) return '倒下了不能坐。';
  if (state.casting) return '詠唱中不能坐下。';
  if (state.gvg || state.dojo || state.vDuel || state.bossChallenge || state.bossHunt || state.travel) return '現在不能坐下。';
  return null;
}
function toggleSit() {
  if (!state) return false;
  if (state.sitting) { playerStandUp(); return true; }
  const why = sitBlockReason();
  if (why) { logMsg('⚠️ ' + why); return false; }
  state.sitting = true;
  // 清掉移動指令，之後有新的指令才站起來
  state.townTarget = null; state._manualTo = null; state._manualDir = null; state._manualTargetId = null; state._manualQueued = null;
  logMsg('🪑 坐下休息：HP、SP 回復加倍。');
  return true;
}
function playerStandUp(why) {
  if (!state || !state.sitting) return;
  state.sitting = false;
  if (why) logMsg(why);
}
// 每拍檢查：有移動指令、開始趕路、被打倒就站起來
function sitTick() {
  if (!state.sitting) return;
  if (!(state.hp > 0) || state.travel || state.townTarget || state._manualTo || state._manualDir || state._manualTargetId || state._manualQueued
    || state.gvg || state.dojo || state.vDuel || state.bossChallenge || state.bossHunt) playerStandUp();
}

function passiveRegen() {
  /* 卡片的定時回復（闇●劍士 賽尼亞：每 10 秒 +50HP +10SP）。
     跟下面的自然回復是兩回事——這是固定量的獨立心跳，
     所以**不吃 hpRegenPct，也不受出血的「完全不回復」影響**（官方就是這樣寫的）。 */
  // regenTickHpPct／SpPct：每 10 秒回最大值的 N%（rAthena bRegenPercentHP／SP 換算）
  const tickHp = getCardBonus('regenTickHp') + Math.floor((state.maxHp || 0) * getCardBonus('regenTickHpPct') / 100);
  const tickSp = getCardBonus('regenTickSp') + Math.floor((state.maxSp || 0) * getCardBonus('regenTickSpPct') / 100);
  if (tickHp || tickSp) {
    const now = gameNow();
    if (now >= (state.cardRegenTickAt || 0)) {
      state.cardRegenTickAt = now + 10000;
      if (tickHp && state.hp > 0) state.hp = Math.max(1, Math.min(state.maxHp, state.hp + tickHp));
      if (tickSp) state.sp = Math.max(0, Math.min(state.maxSp, state.sp + tickSp));
    }
  }
  const { hp: hpRegen, sp: spRegen } = regenPerSecond();
  // 出血：官方規則，出血期間 HP/SP 完全不會自然回復
  if (playerNoRegen()) return;
  /* 極速回復（#58）：自然回 HP 時機率讓這一跳加倍。
     只作用在 HP，官方那個技能講的就是 HP；沒有冷卻，代價是機率。 */
  let hpThisTick = hpRegen;
  if (state.regenDoubleChance > 0 && hpThisTick > 0
      && rng() * 100 < state.regenDoubleChance) {
    hpThisTick = Math.round(hpThisTick * (state.regenDoubleMult || 2));
  }
  if (state.hp < state.maxHp) state.hp = Math.min(state.maxHp, state.hp + hpThisTick);
  if (state.sp < state.maxSp) state.sp = Math.min(state.maxSp, state.sp + spRegen);
}

/* 背包的查詢與扣除也一律走**玩家**那份（跟 addItem 同一個理由）。

   隊友快照沒有自己的背包。第一版把它設成 `{}`（物件）而不是陣列，
   弓箭手隊友一攻擊就 `state.inventory.find is not a function`，
   例外從 withAlly 一路竄出 alliesTick，**排在後面的隊友整個不會動**。
   箭矢、技能耗材本來就該吃玩家的補給，跟喝水的規則一致。 */
function getItemQty(itemId) {
  const inv = allyOwnerState().inventory;
  if (!Array.isArray(inv)) return 0;
  const row = inv.find(r => r.item === itemId && !r.instanceId);
  return row ? row.qty : 0;
}

/* ---------------- 藥水：自動使用 / 自動購買 ---------------- */
/* 小補品自動吃（使用者 2026-12-25）：HP／SP 低於 80% 就從背包吃，補最少的先吃、一次一個，每種留 keep 個。
   藥水優先：低於藥水門檻時先照原本的喝，沒喝到才輪到小補品。預設關閉，只有主角吃，不會自動買。
   snackBlock 回不吃的原因（''＝會吃），設定畫面照這份列；沒被擋下的補品全部都吃 */
const SNACK_PCT = 80;
const SNACK_MAX_SELL = 500;
const SNACK_OTHER_USE = ['aspdPct', 'foodStat', 'eleResist', 'boxOpen', 'hairPick', 'relicPick', 'reviveAlly', 'warpToSave', 'converterEle', 'clearMapHate'];
function snackBlock(id) {
  const d = ITEMS[id];
  if (!d || d.type !== 'consumable' || !(d.heal > 0 || d.restoreSp > 0 || d.healPct > 0 || d.restoreSpPct > 0)) return null;   // 不是補品
  const cfg = k => state[k] || {};
  if (POTION_TIERS.includes(id) || id === 'blue_potion') return '商店藥水';
  if (['autoPotion', 'autoSpPotion', 'allyPotion', 'allySpPotion'].some(k => cfg(k).primary === id || cfg(k).fallback === id)) return '指定要喝的';
  if ((state.lockedItems || {})[id]) return '已鎖定';
  if (d.healPct || d.restoreSpPct || SNACK_OTHER_USE.some(k => d[k]) || EXP_DROP_CANDY[id] || TAME_TO_PET[id]) return '有特別效果';
  if (/城戰|攻城/.test(d.name)) return '攻城用';
  if ((d.sell || 0) >= SNACK_MAX_SELL) return '貴重';
  return '';
}
// field：heal／restoreSp。背包裡會吃的，補最少的在前
function snackList(field) {
  return state.inventory.filter(r => !r.instanceId && r.qty > 0 && ITEMS[r.item] && ITEMS[r.item][field] > 0 && snackBlock(r.item) === '')
    .map(r => r.item).sort((a, b) => ITEMS[a][field] - ITEMS[b][field]);
}
function autoSnackEat(field, pct, potionPct) {
  const cfg = state.autoSnack;
  if (!cfg || !cfg.enabled || _allyActing || pct >= SNACK_PCT) return;
  const id = snackList(field).find(x => getItemQty(x) > cfg.keep);
  if (!id || !useItem(id)) return;
  // 離線照「每秒吃掉多少回復量」扣；low＝已經低於藥水門檻，靠它撐著
  liveRateUse(`snack:${field}${pct < potionPct ? ':low' : ''}`, ITEMS[id][field]);
}
function setAutoSnack(key, v) {
  if (!state.autoSnack) state.autoSnack = { enabled: false, keep: 30 };
  state.autoSnack[key] = key === 'keep' ? Math.max(0, Math.min(9999, parseInt(v) || 0)) : !!v;
  saveGame();
}
function autoUsePotion() {
  return healStatScope('potion', () => {
    const before = state.hp;
    autoUsePotionInner();
    if (state.hp === before) autoSnackEat('heal', state.hp / state.maxHp * 100, (state.autoPotion || {}).hpThreshold || 50);
  });
}
function autoUsePotionInner() {
  if (!state.autoPotion || !state.autoPotion.enabled) return;
  const threshold = (state.autoPotion.hpThreshold || 50) / 100;
  if (state.hp >= state.maxHp * threshold) return;

  const primary = state.autoPotion.primary;
  const fallback = state.autoPotion.fallback;

  // 優先使用第一選擇（背包道具）
  if (primary && getItemQty(primary) > 0) {
    useItem(primary); liveRateUse(primary);
    return;
  }
  // 第一選擇用完，使用第二選擇（固定藥水）
  if (fallback) {
    if (getItemQty(fallback) <= 0 && state.autoBuyPotion) {
      buyItem(fallback, AUTO_BUY_QTY);
    }
    if (getItemQty(fallback) > 0) {
      useItem(fallback); liveRateUse(fallback);
    }
  }
}

/* SP 藥水自動使用：結構與 HP 那組一模一樣（第一格背包任選、第二格藍水可自動買）。
   商店只賣藍水，其他回SP道具（藍色藥草／葡萄／草莓／蜂蜜／蜂膠／天地樹）都要打怪拿。 */
const AUTO_BUY_SP_QTY = 50;
function autoUseSpPotion() {
  const before = state.sp;
  autoUseSpPotionInner();
  if (state.sp === before) autoSnackEat('restoreSp', state.sp / Math.max(1, state.maxSp) * 100, (state.autoSpPotion || {}).spThreshold || 30);
}
function autoUseSpPotionInner() {
  if (!state.autoSpPotion || !state.autoSpPotion.enabled) return;
  const threshold = (state.autoSpPotion.spThreshold || 30) / 100;
  if (state.sp >= state.maxSp * threshold) return;

  const primary = state.autoSpPotion.primary;
  const fallback = state.autoSpPotion.fallback;

  // 優先使用第一選擇（背包裡任何回SP道具）
  if (primary && getItemQty(primary) > 0) {
    useItem(primary); liveRateUse(primary);
    return;
  }
  // 第二選擇：藍水（唯一買得到的）
  if (fallback) {
    if (getItemQty(fallback) <= 0 && state.autoBuySpPotion) {
      buyItem(fallback, AUTO_BUY_SP_QTY);
    }
    if (getItemQty(fallback) > 0) { useItem(fallback); liveRateUse(fallback); }
  }
}
/* 攻速藥水自動使用：勾選哪幾種就在 buff 消失後自動補上（由高到低挑職業能用的）。
   開了自動購買的話，勾選的那種喝完會自動補貨（買不起就換下一種）。 */
const AUTO_BUY_ASPD_QTY = 10;
function autoUseAspdPotion() {
  if (!state.autoAspdPotion || !state.autoAspdPotion.enabled) return;
  // 已經有攻速 buff 就不重複喝
  if (state.buffs.some(b => b.type === 'aspd' && b.fromPotion)) return;
  const picks = state.autoAspdPotion.items || [];
  // 效果高的優先
  const order = ['berserk_potion', 'awakening_potion', 'center_potion'];
  for (const id of order) {
    if (!picks.includes(id)) continue;
    if (aspdPotionBlockReason(id)) continue;
    if (getItemQty(id) <= 0 && state.autoBuyAspdPotion) {
      const def = ITEMS[id];
      const unit = def && def.buyPrice ? Math.max(1, Math.round(def.buyPrice * (state.shopDiscountMult || 1))) : 0;
      // 買得起整批才買，免得把錢掏空只買到一兩瓶
      if (unit && state.gold >= unit * AUTO_BUY_ASPD_QTY) buyItem(id, AUTO_BUY_ASPD_QTY);
    }
    if (getItemQty(id) <= 0) continue;
    useItem(id); liveRateUse(id);
    return;
  }
}
function setAutoBuyAspdPotion(v) { state.autoBuyAspdPotion = !!v; saveGame(); }
function toggleAutoAspdPotion(itemId, on) {
  if (!state.autoAspdPotion) state.autoAspdPotion = { enabled: true, items: [] };
  const arr = state.autoAspdPotion.items;
  const i = arr.indexOf(itemId);
  if (on && i < 0) arr.push(itemId);
  if (!on && i >= 0) arr.splice(i, 1);
  saveGame();
}
function setAutoAspdPotionEnabled(v) {
  if (!state.autoAspdPotion) state.autoAspdPotion = { enabled: true, items: [] };
  state.autoAspdPotion.enabled = !!v; saveGame();
}

/* 掉寶糖／經驗書自動吃（使用者 2026-12-23）：勾選的那幾種，效果結束就從背包補下一顆，打怪時才吃。
   只吃背包裡有的，**不自動購買**（商城點數不能自己花掉）。離線見 offlineCandyPlan，挑法共用這支。
   active(種類) 該效果是否還在；qty(id) 手上幾顆。倍率高的先吃，再來是時間長的。
   經驗滿等、職業滿等時那種效果沒用，只有那種效果的就不吃；雙效的要兩種都結束才吃，免得蓋掉還沒用完的。 */
function nextAutoCandy(active, qty, usable) {
  const cfg = state.autoCandy;
  if (!cfg || !cfg.enabled) return null;
  const kinds = id => { const c = EXP_DROP_CANDY[id]; return c.also ? [c.kind, c.also.kind] : [c.kind]; };
  const useful = k => (k === 'expboost' ? state.baseLevel < baseLevelCapOf() : k === 'jobexpboost' ? !jobMaxed() : true) && (!usable || usable(k));
  return (cfg.items || []).filter(id => {
    const c = EXP_DROP_CANDY[id];
    return c && qty(id) > 0 && !(c.maxBase && state.baseLevel > c.maxBase) && kinds(id).some(useful) && !kinds(id).some(active);
  }).sort((a, b) => EXP_DROP_CANDY[b].mult - EXP_DROP_CANDY[a].mult || EXP_DROP_CANDY[b].durMin - EXP_DROP_CANDY[a].durMin)[0] || null;
}
function autoUseCandy() {
  if (!state.autoCandy || !state.autoCandy.enabled || state.travel || state.dojo || state.encounterMode === 'off') return;
  if (!huntPoolOf(currentMap()).length || !(state.monsters || []).some(m => m.hp > 0)) return;
  for (let i = 0; i < 3; i++) {   // 掉寶、經驗、職業經驗各一
    const id = nextAutoCandy(k => state.buffs.some(b => b.type === k), getItemQty);
    if (!id || !useItem(id)) return;
  }
}
function setAutoCandyEnabled(v) {
  if (!state.autoCandy) state.autoCandy = { enabled: false, items: [] };
  state.autoCandy.enabled = !!v; saveGame();
}
function toggleAutoCandy(itemId, on) {
  if (!state.autoCandy) state.autoCandy = { enabled: false, items: [] };
  state.autoCandy.items = state.autoCandy.items.filter(x => x !== itemId).concat(on ? [itemId] : []);
  saveGame();
}

function setAutoSpPotionEnabled(v) { state.autoSpPotion.enabled = !!v; saveGame(); }
function setAutoSpPotionPrimary(v) { state.autoSpPotion.primary = v; saveGame(); }
function setAutoSpPotionFallback(v) { state.autoSpPotion.fallback = v; saveGame(); }
function setAutoSpPotionThreshold(v) { state.autoSpPotion.spThreshold = Math.max(10, Math.min(90, parseInt(v) || 30)); saveGame(); }
function setAutoBuySpPotion(v) { state.autoBuySpPotion = !!v; saveGame(); }

/* 沒選箭種時自動挑一種（#129）。

   `state.equip.ammo` 是「選了哪一種箭」，箭本體放在背包。以前**沒有任何地方
   會自動填這個欄位**：弓箭手轉職拿到 1000 支鋼鐵箭矢，背包裡有箭，
   `getAmmoCount()` 卻回 0，攻擊時只印「沒有箭矢」；而自動補箭第一行就是
   `if (!id) return`，等於整條路被自己鎖死——買不了，也用不到手上的箭。

   隊友那邊 2026-08-15 就修過同一個症狀（`ensureAllyAmmo()`），玩家這邊漏了。
   這支是它的玩家版，規則一模一樣：
     背包有箭就挑一種裝上；一種都沒有就保留原本的箭種（沒有就退回鋼鐵箭矢），
     留著欄位讓 `tryAutoBuyArrow()` 知道要買什麼。

   只有弓吃箭（見 usesArrows；樂器、鞭照官方不吃箭，使用者 2026-12-21）。 */
const PLAYER_ARROW_FALLBACK = 'steel_arrow';
function ensurePlayerAmmo() {
  if (!state || !state.equip || !needsAmmo()) return;
  const cur = state.equip.ammo;
  if (cur && getItemQty(cur) > 0) return;          // 現在這種還有，不動
  if (cur && keepAmmoWhenEmpty(cur)) return;       // 用完了但自動補箭會補同一種
  const row = (state.inventory || []).find(r => !r.instanceId && isAmmoItem(r.item) && r.qty > 0);
  const next = row ? row.item : (cur || PLAYER_ARROW_FALLBACK);
  if (next === cur) return;
  state.equip.ammo = next;
  recomputeDerived(false);
  if (row) logMsg(`🏹 自動裝上了 ${ITEMS[next].name}（剩餘 ${getItemQty(next)}）。`);
}

/* 自動補箭：掛機時箭快用完就自動買同一種（只在城鎮外也能買，比照自動買藥水的做法）。
   買不起或那種箭商店沒賣就安靜跳過，playerAttack() 那邊會提示沒箭。 */
const AUTO_BUY_ARROW_QTY = 500;
const AUTO_BUY_ARROW_THRESHOLD = 50;
function tryAutoBuyArrow() {
  if (!state.autoBuyArrow) return;
  if (!needsAmmo()) return;
  ensurePlayerAmmo();                 // 沒選箭種的話先挑一種，不然下一行就 return 了
  const id = getEquippedAmmoId();
  if (!id) return;
  if (getItemQty(id) > AUTO_BUY_ARROW_THRESHOLD) return;
  const def = ITEMS[id];
  if (!def || !def.buyPrice) return;
  // 買不起 500 支就買得起多少買多少（以前整批買不起就跳過，貴的箭用完就斷）
  const n = autoArrowBuyQty(def, AUTO_BUY_ARROW_QTY);
  if (n > 0) buyItem(id, n);
}
function setAutoBuyArrow(v) { state.autoBuyArrow = !!v; saveGame(); }

/* 自動補耗材（使用者 2026-11-12）：技能吃的魔力礦石與陷阱道具（含隊友），剩 20 個以下自動買 100 個。
   只補「現在真的會用到」的：學了的被動觸發技（陷阱、火柱、毒霧…）、咖般塔音、隨機技能，
   以及放在攻擊欄或勾了自動輔助的主動技。背包＋倉庫一起算（扣的時候也會從倉庫拿）。
   買不起就安靜跳過，跟自動補箭同一套規則。 */
const AUTO_BUY_MAT_IDS = ['blue_gemstone', 'red_gemstone', 'yellow_gemstone', 'booby_trap'];
const AUTO_BUY_MAT_QTY = 100;
const AUTO_BUY_MAT_THRESHOLD = 20;
function matsInUse() {
  const need = new Set();
  const slotIds = new Set(autoSkillSlots(state.autoSkillConfig).map(x => x && x.skillId).filter(Boolean));
  const sup = state.autoSupportSkills || {};
  usableSkillEntries().forEach(({ sk, lv }) => {
    const passiveUse = sk.type === 'passive';
    if (!passiveUse && !slotIds.has(sk.id) && !sup[sk.id]) return;
    (skillItemCost(sk, lv) || []).forEach(id => need.add(id));
    if (sk.passiveStat === 'ganbanteinProc') GANBANTEIN_STONES.forEach(id => need.add(id));
    if (sk.passiveStat === 'abracadabra') need.add('yellow_gemstone');
  });
  return AUTO_BUY_MAT_IDS.filter(id => need.has(id));
}
/* 全隊會用到的耗材：隊友的道具本來就共用玩家背包（getItemQty／removeItem 都導回玩家），
   所以把每個隊友換身算一次、取聯集，一起補（使用者 2026-11-12） */
function matsInUseParty() {
  const set = new Set(matsInUse());
  if (!_allyActing) allyList().forEach(a => { try { withAlly(a, () => matsInUse()).forEach(id => set.add(id)); } catch (e) { /* 隊友資料不完整就跳過 */ } });
  return AUTO_BUY_MAT_IDS.filter(id => set.has(id));
}
function tryAutoBuyMats() {
  if (!state.autoBuyMats) return;
  for (const id of matsInUseParty()) {
    if (getItemQty(id) + sageWarehouseQty(id) > AUTO_BUY_MAT_THRESHOLD) continue;
    const def = ITEMS[id];
    if (!def || !def.buyPrice) continue;
    const unit = Math.max(1, Math.round(def.buyPrice * (state.shopDiscountMult || 1)));
    if (state.gold < unit * AUTO_BUY_MAT_QTY) continue;
    buyItem(id, AUTO_BUY_MAT_QTY);
  }
}
function setAutoBuyMats(v) { state.autoBuyMats = !!v; saveGame(); }

function buyItem(itemId, qty) {
  const def = ITEMS[itemId];
  if (!def || !def.buyPrice) return false;
  const unitPrice = Math.max(1, Math.round(def.buyPrice * (state.shopDiscountMult || 1)));
  let actualQty = qty;
  if (state.gold < unitPrice * actualQty) {
    actualQty = Math.floor(state.gold / unitPrice);
  }
  if (actualQty <= 0) {
    logMsg(`⚠️ 鋅幣不足，無法購買 ${def.name}。`);
    return false;
  }
  const cost = unitPrice * actualQty;
  state.gold -= cost;
  addItem(itemId, actualQty, 'npc');
  logMsg(`🛒 購買了 ${def.name} x${actualQty}，花費 ${cost} 鋅幣。`);
  saveGame();
  return true;
}

function setAutoPotionTier(tier) { state.autoPotion.primary = tier; saveGame(); }
function setAutoPotionFallback(tier) { state.autoPotion.fallback = tier; saveGame(); }
function setAutoPotionEnabled(v) { state.autoPotion.enabled = !!v; saveGame(); }
function setAutoPotionThreshold(v) { state.autoPotion.hpThreshold = Math.max(10, Math.min(90, parseInt(v) || 50)); saveGame(); }

function setAutoBuyPotion(v) { state.autoBuyPotion = !!v; saveGame(); }

// 能量外套：勾選開關與SP%下限
function setEnergyCoatEnabled(v) { state.energyCoatEnabled = !!v; saveGame(); }
function setEnergyCoatSpFloor(v) { state.energyCoatSpFloorPct = Math.max(0, Math.min(100, parseInt(v) || 0)); saveGame(); }

function tickCooldowns() {
  Object.keys(state.cooldowns).forEach(k => {
    state.cooldowns[k] -= TICK_MS;
    if (state.cooldowns[k] <= 0) delete state.cooldowns[k];
  });
}
function tickBuffs() {
  state.buffs = state.buffs.filter(b => {
    b.msRemaining -= TICK_MS;
    return b.msRemaining > 0;
  });
  // buff 變動後重新計算所有衍生數值（心神凝聚等 DEX/AGI% buff 會影響 ATK/MATK/命中/迴避/攻速，
  // 光重算 ASPD 不夠，需要整個 recomputeDerived）
  recomputeDerived(false);
}

// ASPD 計算（每次 tick 重新計算，反映即時 buff）
// 使用武器 ASPD 查表（ro_aspd_data/aspd_weapon_base.json）
/* 弓系：官方對這幾類武器改用另一條素質公式（AGI 權重略低） */
const ASPD_BOW_LIKE = ['bow', 'instrument', 'whip', 'pistol', 'rifle', 'shotgun', 'gatling', 'grenade'];
// 雙持時左手武器對應的表格欄位
const ASPD_DUAL_KEY = { dagger: 'dual_dagger', sword1: 'dual_sword1', axe1: 'dual_axe1' };

/* 攻擊後延遲縮短的 %：裝備／卡片的攻速 %、道具自帶的 aspdBonus、「攻擊後延遲 −N%」的技能 */
function attackDelayCutPct() {
  let pct = getCardBonus('aspdPct') + buffMult('aspddelay').flatBonus;
  EQUIP_SLOTS_ALL.forEach(slot => {
    const d = equipDefOf(slot);
    if (d && d.aspdBonus) pct += (d.aspdBonus - 1) * 100;
  });
  return pct;
}
function computeAspd() {
  // aspdFrom：進階二轉沿用本職的攻速表（官方轉生二轉的攻速跟原二轉完全相同）
  const tbl = ASPD_WEAPON_BASE[aspdJobKey(state.jobId)];
  const weapons = tbl ? tbl.weapons : null;
  const shieldTbl = tbl ? tbl.shield : null;

  // Step 1: 右手武器基礎值。查不到（職業不能拿這種武器、或沒資料）一律退回空手值
  const weaponId = getEquipBaseItemId('weapon');
  const rightCat = aspdCategoryOf(weaponId);
  const bare = (weapons && weapons.bare !== undefined) ? weapons.bare : 154;
  let rightValue = (weapons && weapons[rightCat] !== undefined) ? weapons[rightCat] : bare;

  // Step 2: 左手 —— 盾牌是負修正，副手武器則走雙持公式
  const offId = getEquipBaseItemId('shield');
  const offItem = offId ? ITEMS[offId] : null;
  const dualWield = !!(offItem && offItem.type === 'weapon' && canDualWield(state.jobId));
  let leftValue = 0;
  if (dualWield) {
    const dk = ASPD_DUAL_KEY[aspdCategoryOf(offId)];
    // 左手值查不到就用該武器的單手值，再不行就用右手值（官方雙持限單手武器）
    leftValue = (shieldTbl && dk && shieldTbl[dk] !== undefined) ? shieldTbl[dk]
              : ((weapons && weapons[aspdCategoryOf(offId)] !== undefined) ? weapons[aspdCategoryOf(offId)] : rightValue);
  } else if (offItem) {
    leftValue = (shieldTbl && shieldTbl.shield !== undefined) ? shieldTbl.shield : -5;
  }

  // Step 3: 素質加成。官方用「總 AGI/DEX」，recomputeDerived() 已把職業/裝備/卡片/被動/buff 都算進去
  const agi = (state._totalAgi != null ? state._totalAgi : state.stats.agi);
  const dex = (state._totalDex != null ? state._totalDex : state.stats.dex);
  const statBonus = ASPD_BOW_LIKE.includes(rightCat)
    ? Math.sqrt(Math.abs(agi * (10 - 1 / 400) + dex * 11 / 60))
    : Math.sqrt(Math.abs(agi * 1120 / 111 + dex * 11 / 60));

  // Step 4: BaseTemp
  let core;
  if (dualWield) {
    // 雙持不套盾牌值，左手武器用另一條公式折算
    core = rightValue + (leftValue - 194) / 4 + statBonus * 1.04518;
  } else if (rightValue >= 145) {
    // 高速武器：素質加成有邊際效應
    core = rightValue + statBonus * (1 - (rightValue - 144) / 50) + leftValue;
  } else {
    core = rightValue + statBonus + leftValue;
  }

  // Step 5: 技能/藥水攻速百分比
  let skillAspdPct = 0;
  let buffAspdFlat = 0;
  state.buffs.forEach(b => {
    if (b.type !== 'aspd') return;
    if (b.mult) skillAspdPct += (b.mult - 1);
    // 狂怒之槍那種「ASPD +N 點」的 buff（#58）。倍率那條走上面，兩者可以並存
    if (b.flatBonus) buffAspdFlat += b.flatBonus;
  });
  /* 光之盾的攻速懲罰（#66）：跟技能攻速走同一層相加。
     官方光之盾的減速就是跟長矛加速術那類同級的「技能攻速%」，
     所以兩個一起掛時是 +30% 與 −20% 相抵，不是各乘一次。 */
  if (state.defenderAspdPct) skillAspdPct -= state.defenderAspdPct / 100;
  // 操控樂器（#68）：裝備樂器時攻速 +1~10%，跟技能攻速走同一層
  if (state.songAspdPct) skillAspdPct += state.songAspdPct / 100;
  const afterSkill = 200 - (200 - core) * (1 - skillAspdPct);

  // Step 6: 裝備攻速百分比 + 固定值（含蒼鷹之眼等被動固定ASPD加成）
  // 卡片的攻速走這一層：官方把卡片跟裝備的攻速%放同一條乘算，跟技能/藥水那層是分開的
  // 「攻擊後延遲 −N%」的技能（雙手劍加速等，T5）跟裝備同一層
  let equipAspdPct = attackDelayCutPct() / 100;
  let aspdFlatBonus = (state.passiveAspdFlat || 0) + getCardBonus('aspdFlat') + buffAspdFlat;
  EQUIP_SLOTS_ALL.forEach(slot => {
    const aspdItemId = getEquipBaseItemId(slot);
    const item = aspdItemId ? ITEMS[aspdItemId] : null;
    if (item) {
      if (item.aspdFlat) aspdFlatBonus += item.aspdFlat;
    }
  });
  const finalAspd = Math.floor(195 - (195 - afterSkill) * (1 - equipAspdPct) + aspdFlatBonus);

  // 上限（使用者 2026-12-12）：三轉 196、其他全部 193（以前是 190，100 等以上 193）
  const cap = isTier3(state.jobId) ? 196 : 193;
  state.aspd = Math.min(cap, Math.max(100, finalAspd));
  state.attackInterval = getAttackInterval(state.aspd);
  if (_dt) _dt.aspd = { cat: rightCat, right: rightValue, left: dualWield ? (leftValue - 194) / 4 : leftValue, dualWield, hasOff: !!offItem, agi, dex,
    stat: core - rightValue - (dualWield ? (leftValue - 194) / 4 : leftValue), core, skillPct: skillAspdPct, afterSkill,
    equipPct: equipAspdPct, flat: aspdFlatBonus, buffFlat: buffAspdFlat, cap };
}
function buffMult(type) {
  let mult = 1;
  let flatBonus = 0;
  state.buffs.forEach(b => {
    if (b.type === type) {
      if (typeof b.mult === 'number' && !Number.isNaN(b.mult)) mult *= b.mult;
      if (b.flatBonus) flatBonus += b.flatBonus;
    }
  });
  return { mult, flatBonus };
}

// HIT類buff（例如速度激發、光獵）先前只推進state.buffs卻沒有任何地方讀取，此處統一補上消耗端
/* 玩家的有效命中。黑暗會讓它下降（官方 −25%），所以所有命中判定都吃得到。 */
function effectiveHitWithBuff() {
  return (state.hit + buffMult('hit').flatBonus) * (1 + playerAilPct('hitPct') / 100);
}

/* 物理技能的命中判定（#76）。使用者 2026-08-14 的規則：
   **ATK 技能一律要判定命中，除非技能自己寫 `alwaysHit: true`；MATK 技能才是必中。**
   所以 magic / magic_aoe / field_aoe_magic 那些走 MATK 的根本不呼叫這裡。

   以前每個 case 各寫一份，六處的內容還不完全一樣（有的忘了加命中修正）。
   併成一支之後，`alwaysHit` 只要在這裡認一次，全部的物理路徑就都吃得到。

   **`hitBonus` 不能無條件加**：這個欄位是多義的——狂擊寫的是「這一擊的命中修正」，
   但二刀連擊／武器研究／天使之賜福寫的是「常駐或 buff 的 HIT」，那三個在
   recomputeDerived 就已經加進 state.hit 了，這裡再加一次就是重複計算。
   所以狂擊維持寫死 id，新技能一律用 `hitBonusOnCast`（背刺、連續盾擊）。 */
function skillHits(sk, lv, monDef, inst) {
  if (!sk || sk.alwaysHit) return true;
  let hit = effectiveHitWithBuff();
  // 超音速投擲被動：音速投擲命中率修正 +90%
  if (sk.id === 'as_sonicblow' && state.hasSonicblowBoost) hit += 90;
  if (sk.id === 'sm_bash' && sk.hitBonus) {
    hit += Array.isArray(sk.hitBonus) ? sk.hitBonus[lv - 1] : sk.hitBonus;
  }
  if (sk.hitBonusOnCast) {
    hit += Array.isArray(sk.hitBonusOnCast) ? sk.hitBonusOnCast[lv - 1] : sk.hitBonusOnCast;
  }
  return rng() * 100 <= hitChancePctVsMonster(hit, monDef, inst);
}
// 攻擊力的臨時修正：詛咒（×0.75）與挑釁（±N%）
function playerAtkMult() {
  return playerAilAtkMult() * (1 + pDebuff('atkPct') / 100);
}
/* 自動防禦（#22）：這一擊有沒有被完全擋下。只擋物理，跟「完全迴避」是兩件事——
   完全迴避看的是 LUK，這個是技能給的限時 buff。 */
/* 機率完全擋下物理攻擊。兩個來源各擲一次：
     自動防禦（#22）—— buff，卡片給的，有持續時間
     雙劍挌擋（#58）—— 領主騎士被動，常駐但要拿雙手劍
   分開擲而不是把機率相加，是因為官方本來就是兩個獨立的判定，
   相加會在兩者都高的時候直接爆到 100%。 */
/* 回傳**是哪個來源擋下的**（'cr_autoguard' / 'parrying'）或 null。
   以前回 true/false 就夠用，但十字軍的退縮（#66）官方寫的是
   「以**自動防禦**成功防禦時，有 50% 機率使對方暈眩」——雙劍挌擋擋下的那次不算，
   所以呼叫端要分得出來。兩個呼叫點都只做真假判斷，字串一樣是 truthy，行為不變。 */
/* scope：'attack' 普攻／'skill' 怪物技能。
   沒寫 `blockScope` 的 buff（自動防禦、化學盾牌保護）兩種都擋，
   寫了的只擋自己那種——#77 的兩招剛好一人一半。 */
function playerBlocked(scope) {
  /* 化學盾牌保護（#72）帶自己的內部冷卻，所以 block 型 buff 要分成兩批：
     沒寫 `blockCdSec` 的（自動防禦）照舊每次都擲，
     寫了的先看冷卻好了沒、而且**只在擲中時才重新計時**——
     擲失敗也扣冷卻的話，20% 的實際發生率會被壓到 2% 左右（跟 #66 光之盾同一個坑）。 */
  const now = gameNow();
  let pct = 0;
  const timed = [];
  state.buffs.forEach(b => {
    if (b.type !== 'block' || !b.flatBonus) return;
    if (b.blockScope && scope && b.blockScope !== scope) return;
    if (!b.blockCdSec) { pct += b.flatBonus; return; }
    if (now >= (b.blockReadyAt || 0)) timed.push(b);
  });
  if (pct > 0 && rng() * 100 < pct) return 'cr_autoguard';
  for (const b of timed) {
    if (rng() * 100 >= b.flatBonus) continue;
    b.blockReadyAt = now + b.blockCdSec * 1000;
    return 'cr_autoguard';
  }
  const parry = state.parryingChance || 0;
  if (parry > 0 && rng() * 100 < parry) return 'parrying';
  return null;
}

/* 退縮（#66）：自動防禦擋下時，機率把對方震暈。
   官方是「再次使用時解除」的開關技能且 maxLv 0（未開放），
   使用者 2026-08-09 指定改成**被動、轉職自動獲得**。 */
function tryShrinkStun(mon, monDef, blockedBy) {
  if (blockedBy !== 'cr_autoguard') return;
  if (!state.shrinkStunChance || !mon) return;
  if (rng() * 100 >= state.shrinkStunChance) return;
  applyStun(mon, state.shrinkStunSec || 1, true);
  logMsg(`💫 退縮！${monDef.name} 被盾牌震得站不穩。`);
}
/* 迴避的 buff 版本。以前 buff_flee 類技能會 push 一個 type:'flee' 的 buff，
   但迴避判定直接讀 state.flee，那個 buff 從來沒有人去讀——等於推了個空的。
   跟 effectiveHitWithBuff() 同樣的處理方式，在使用端套上去。 */
function effectiveFleeWithBuff() {
  const b = buffMult('flee');
  // 緩緩移動那批：迴避減的是**點數**（命中判定是差值制，百分比會被放大到離譜）
  return Math.round(state.flee * b.mult) + b.flatBonus + pDebuff('fleeFlat');
}

/* ---------------- 怪物 ---------------- */
function currentMap() { return MAPS.find(m => m.id === state.mapId); }

/* ---- BOSS 名單拆兩半（#147）----
   `MVP_MAP_DATA` 一直是「這張圖有哪些 BOSS 階級魔物」的混合名單，
   正牌 MVP 與迷你王混在一起，一個勾選同時決定兩種。使用者要分開：
   兩個模式各自勾選、各自 20%。

   兩份名單都從同一張表推導，不另外維護第二份資料——
   多一份就會有一份忘了更新，而那種錯只會表現成「某隻王再也不出現」。 */
/* 首領級體質、但這張圖滿地都是的怪（托爾火山的火蜥蝪、次元裂縫的夢羅克邪靈；使用者 2026-12-26）：
   體質照首領算（增傷卡、異常減半、免疫），出現方式、招式、掉落照一般怪。挑戰與討伐的那隻仍是首領 */
function mapRoamsBoss(mapId, defId) {
  const d = MONSTERS[defId];
  if (!d || !d.isBoss) return false;
  const map = MAPS.find(m => m.id === mapId);
  return !!map && (map.monsters || []).some(m => m.id === defId);
}
function isRoamingBoss(mon) {
  return !!mon && !mon.challenge && !mon.huntSettled && mapRoamsBoss(allyOwnerState().mapId, mon.defId);
}
// 真正的首領（場上有牠就不再擲首領、會放紅圈）
function isTrueBoss(mon) {
  const d = mon && MONSTERS[mon.defId];
  return !!(d && d.isBoss) && !isRoamingBoss(mon);
}
// 有哪張圖把牠當一般怪放（圖鑑標示、成就用）
let _roamBossIds = null;
function roamsAnywhere(defId) {
  if (!_roamBossIds) {
    _roamBossIds = new Set();
    MAPS.forEach(m => (m.monsters || []).forEach(o => { if (MONSTERS[o.id] && MONSTERS[o.id].isBoss) _roamBossIds.add(o.id); }));
  }
  return _roamBossIds.has(defId);
}
const mapHasBoss = mapId => bossListOf(mapId, 'mvp').length + bossListOf(mapId, 'mini').length > 0;
function bossListOf(mapId, kind) {
  const list = (typeof MVP_MAP_DATA !== 'undefined' && MVP_MAP_DATA[mapId]) || [];
  return list.filter(id => {
    const m = MONSTERS[id];
    if (!m) return false;
    return kind === 'mvp' ? !!m.isMvp : !m.isMvp;
  });
}
/* 這張圖實際會出現的 BOSS 名單（離線結算也讀這一支）。
   T51 第 3 期（2026-11-12）起取代 MVP／迷你王模式開關：只有挑戰打贏解鎖、而且玩家沒關掉的王（js/boss_fight.js bossEnabled） */
function activeBossLists(mapId) {
  const out = [];
  const on = id => typeof bossEnabled === 'function' && bossEnabled(id);
  const mvp = bossListOf(mapId, 'mvp').filter(on), mini = bossListOf(mapId, 'mini').filter(on);
  // pct：每次補怪擲中這份名單的機率
  if (mvp.length) { mvp.pct = MVP_SPAWN_CHANCE_PCT; out.push(mvp); }
  if (mini.length) { mini.pct = MINIBOSS_SPAWN_CHANCE_PCT; out.push(mini); }
  return out;
}
/* 首領出現機率（%，給畫面說明用）：地圖族群模式下每有一隻怪重生擲一次（mobFieldRollBoss），
   同一級（MVP／迷你王）有勾出現的幾隻平分。defId 省略＝整級的機率 */
function bossSpawnChancePct(mapId, tier, defId) {
  const map = MAPS.find(m => m.id === mapId);
  const scale = mobFieldOn(map) || !map.monsters.length ? MOB_FIELD_BOSS_SCALE : 1;
  const base = (tier === 'mvp' ? MVP_SPAWN_CHANCE_PCT : MINIBOSS_SPAWN_CHANCE_PCT) * scale;
  if (!defId) return base;
  const on = bossListOf(mapId, tier).filter(id => typeof bossEnabled === 'function' && bossEnabled(id));
  return on.includes(defId) ? base / on.length : 0;
}

/* ---- 生怪速度（#146）----
   本作沒有「移動」這個維度，所以官方所有「移動速度上升」的效果一律換算成
   **生怪加速**（騎乘術的說明也是直接寫「生怪速度+25%」）。來源目前有四個，
   全部相乘，每一步都夾 100ms 下限——間隔太短會讓場上永遠是滿的，
   等於單方面拉高挨打量。

   抽成函式是為了讓角色分頁顯示同一個數字：以前這段只寫在 spawnMonster() 裡面，
   畫面上沒有任何地方看得到，玩家點了騎乘術也不知道到底有沒有變快。
   兩邊各算一次的話遲早會算出不一樣的值，所以共用這一支。 */
/* 使用者 2026-11-06：主動怪太多時走圖困難（尤其遠程），放慢 1.5 倍（原 500／3000，騎乘 375／2250） */
const SPAWN_BASE_MS = { empty: 750, some: 4500 };
const SPAWN_SPEED_MAX = 2;   // 全部來源相乘後最多幾倍（使用者 2026-12-29）
function spawnSpeedSources() {
  const out = [];
  if (state.hasRiding) out.push({ name: '騎乘術／弓身彈影', pct: 33 });   // 500→375、3000→2250
  if (state.cardSpawnSpeedPct) out.push({ name: '裝備與卡片', pct: state.cardSpawnSpeedPct });
  const cb = buffMult('spawnspeed').mult;
  if (cb !== 1) out.push({ name: '加速類技能（手推車加速、風之步、加速術）', pct: Math.round((cb - 1) * 100) });
  if (state.songSpawnSpeedPct) out.push({ name: '合奏', pct: state.songSpawnSpeedPct });
  return out;
}
// empty=true 代表場上一隻都沒有（補第一批的間隔比較短）
function spawnDelayMs(empty) {
  return Math.max(spawnDelayRaw(empty), SPAWN_BASE_MS[empty ? 'empty' : 'some'] / SPAWN_SPEED_MAX);
}
// 加速已經疊到上限（畫面標示用）
function spawnSpeedCapped() { return spawnDelayRaw(false) <= SPAWN_BASE_MS.some / SPAWN_SPEED_MAX; }
function spawnDelayRaw(empty) {
  const ride = state.hasRiding;
  let delay = SPAWN_BASE_MS[empty ? 'empty' : 'some'] * (ride ? 0.75 : 1);   // 騎乘＝生怪 +25%（間隔 ×0.75）
  const clamp = v => Math.max(100, Math.round(v));
  const spawnPct = state.cardSpawnSpeedPct || 0;
  if (spawnPct) delay = clamp(delay / (1 + spawnPct / 100));
  const cb = buffMult('spawnspeed').mult;
  if (cb !== 1) delay = clamp(delay / cb);
  if (state.songSpawnSpeedPct) delay = clamp(delay / (1 + state.songSpawnSpeedPct / 100));
  return delay;
}

function rollMonsterSpot() {
  const bx = 36 + rng() * 54;
  const by = 18 + rng() * 64;
  const pos = rollMonsterPos();
  return { bx: bx, by: by, sx: bx, sy: by, d: pos.d, a: pos.a };
}

/* ---------------- 距離＋方向角（3b，docs/GAMEPLAY_DIRECTION.md D1）----------------
   玩家在原點。每隻怪記距離 d（格）與方向角 a（弧度），出生後沿自己的方向直線走近，
   進入射程才攻擊。移速、射程、受擊硬直、主動與否取自 js/mob_move.js（rAthena mob_db）。
   走動（D1 修訂，2026-11-02）：玩家會移動——走向目標、沒怪時漫遊。玩家仍是原點，
   移動時把場上所有東西（怪、場地物件、場地魔法的中心）往反方向平移（playerMoveBy），
   世界座標累計在 state.worldX／worldY，畫面拿來捲背景。怪從四面八方出生，漫遊中偏向前方。
   隊友的攻擊仍不看距離（畫面上跟在玩家身邊）。 */
const SPAWN_DIST_MIN = 6;
const SPAWN_DIST_MAX = 10;
const ROAM_TURN_MS = [6000, 12000];           // 漫遊多久換一次方向
const PLAYER_WALK_MS = 150;                   // rAthena DEFAULT_WALK_SPEED：每格 150ms
const DIST_EPS = 1e-6;
const MOB_MOVE_DEFAULT = { range: 1, walkMs: 200, attackDelay: 1000, attackMotion: 0, damageMotion: 480, aggressive: true, immobile: false };
/* 沒有 rAthena 對應的武器，依攻速分類給攻擊距離 */
const WEAPON_RANGE_BY_CAT = { bow: 5, whip: 2, spear1: 3, spear2: 3, pistol: 7, rifle: 9, shotgun: 9, gatling: 9, grenade: 9 };

function rollMonsterPos() {
  // 漫遊中：出在前方 ±90°（往前走會遇到怪）；其餘四面八方
  const roaming = state && state.roamDir != null && gameNow() - (state._walkAt || 0) < 2000;
  const a = roaming ? state.roamDir + (rng() - 0.5) * Math.PI : (rng() * 2 - 1) * Math.PI;
  return {
    d: SPAWN_DIST_MIN + rng() * (SPAWN_DIST_MAX - SPAWN_DIST_MIN),
    a: Math.atan2(Math.sin(a), Math.cos(a)),
  };
}
/* 玩家往 ang 方向走 step 格：場上所有東西反向平移（玩家永遠是原點） */
function playerMoveBy(step, ang) {
  if (!(step > 0)) return;
  const dx = step * Math.cos(ang), dy = step * Math.sin(ang);
  const hold = typeof bossHoldAllies === 'function' ? bossHoldAllies() : null;
  const shift = p => {
    if (!p || !Number.isFinite(p.d)) return;
    const x = p.d * Math.cos(p.a || 0) - dx, y = p.d * Math.sin(p.a || 0) - dy;
    p.d = Math.hypot(x, y);
    p.a = Math.atan2(y, x);
  };
  (state.monsters || []).forEach(shift);
  // 隊友放的場地物件、場地魔法存在隊友自己身上，也要一起平移，不然會跟著玩家走
  const owners = [state].concat(_allyActing ? [] : allyList());
  owners.forEach(o => {
    (o.groundUnits || []).forEach(u => {
      shift(u);
      if (u.cells) u.half = Math.min(Math.PI, u.cells / 2 / Math.max(0.5, u.d));   // 牆寬 N 格 ≈ N ÷ 距離
    });
    (o.activeFieldEffects || []).forEach(f => shift(f.center));
    if (o.casting && o.casting.ground) shift(o.casting.ground);   // 詠唱中鎖定的落點
  });
  // 打王的紅圈畫在地上（x／y），一起平移
  (state.bossCasts || []).forEach(c => c.zones.forEach(z => { z.x -= dx; z.y -= dy; }));
  if (hold) hold(dx, dy);
  state.worldX = (state.worldX || 0) + dx;
  state.worldY = (state.worldY || 0) + dy;
  state._walkAt = gameNow();
  state._walkDir = ang;
}
/* 沒怪可打時漫遊：照 roamDir 走，隔一段時間換方向。城鎮、無法行動、詠唱中不走 */
function tickRoam(dt, now) {
  if (isInTown() || playerImmobile() || state.casting) return;
  if (towerSeek(dt)) return;   // 無盡之塔：走去找最近的怪
  const map = currentMap();
  if (map && map.arena) return;   // 競技場（道館、吉芬大賽）：關卡之間站著等，不漫遊（使用者 2026-11-18）
  if (mobFieldSeek(dt)) return;   // 地圖族群：朝最近想打的怪走
  if (state.roamDir == null || now >= (state.roamTurnAt || 0)) {
    state.roamDir = rng() * Math.PI * 2 - Math.PI;
    state.roamTurnAt = now + ROAM_TURN_MS[0] + rng() * (ROAM_TURN_MS[1] - ROAM_TURN_MS[0]);
  }
  playerMoveBy(dt / PLAYER_WALK_MS, state.roamDir);
}
/* ---------------- 趕路（D1b）----------------
   世界地圖選目的地後，沿傳送點連線一張一張走。每張圖在固定距離放一個傳點，
   方向照世界地圖上下一張圖的方位；照常刷怪、照常戰鬥，但只打擋路的
   （主動怪、被打過而追上來的），被動怪不理；沒有擋路的就往傳點走，走到就換圖。
   傳點存世界座標（state.worldX／worldY 那一套），畫面每拍換算成 d／a。 */
const TRAVEL_PORTAL_CELLS = { town: 20, dungeon: 30, field: 40 };
const TRAVEL_ENTER_CELLS = 0.6;
/* 趕路被怪卡住（使用者 2026-11-09）：同一張圖打滿這麼多隻就不再停下來打，比照回城直接走（怪照樣會追著打） */
const TRAVEL_FIGHT_MAX = 10;   // 2026-11-19 由 30 改 10
/* 同一張圖趕路超過這麼久還沒走到傳點就不再停下來打（玩家回報：打不動螳螂，往朱諾的路卡在第一張圖） */
const TRAVEL_MAP_MAX_MS = 30000;
const TRAVEL_NEAR_PORTAL_CELLS = 6;
function travelForcedThrough() {
  const t = state.travel;
  if (!t) return false;
  if (t.flee || (t.kills || 0) >= TRAVEL_FIGHT_MAX) return true;
  if (t.mapAt && t.mapAtId === state.mapId && gameNow() - t.mapAt >= TRAVEL_MAP_MAX_MS) return true;
  if (state.mapId === (typeof TRAIN_MAP !== 'undefined' && TRAIN_MAP)) return true;   // 測傷區木樁打不死，停下來打就走不出去
  // 傳點就在眼前：不回頭打（隊友遠攻把怪打醒，會在傳點前走來走去，使用者 2026-11-19）
  const p = travelPortalPolar();
  return !!p && p.d <= TRAVEL_NEAR_PORTAL_CELLS;
}
function noteTravelKill() {
  const t = allyOwnerState().travel;
  if (!t || t.flee) return;
  t.kills = (t.kills || 0) + 1;
  if (t.kills === TRAVEL_FIGHT_MAX) logMsg(`🧭 這張圖已經打了 ${TRAVEL_FIGHT_MAX} 隻，不再停下來打，直接走向傳點。`);
}
function isTravelThreat(mon) {
  return mon && mon.hp > 0 && (monMove(mon).aggressive || mon.hp < mon.maxHp);
}
/* 目前目標是不該打的：趕路時的被動怪、「只打勾選的怪」時沒勾的。隊友出手前看（要在主角的 state 下呼叫）。
   以前隊友只有技能會檢查，普攻不會，弓箭手同伴趕路時會一路射被動怪（使用者 2026-12-26） */
function targetUnwanted() {
  const m = state.monsters && state.monsters[0];
  return !!m && (state.travel ? !isTravelThreat(m) : !isHuntWanted(m));
}
// 有沒有要停下來打的：沒在趕路＝場上有怪就打；趕路中＝只看擋路的
function hasFightTarget() {
  const ms = state.monsters || [];
  if (travelForcedThrough()) return false;   // 回城、或這張圖已打滿 TRAVEL_FIGHT_MAX：不打，直接走（怪照樣會追著打）
  if (state.travel) return ms.some(isTravelThreat);
  return huntFilterOn() ? ms.some(m => m.hp > 0 && isHuntWanted(m)) : ms.length > 0;
}
function travelPortalPolar() {
  const t = state.travel;
  if (!t || !t.portal) return null;
  const x = t.portal.x - (state.worldX || 0), y = t.portal.y - (state.worldY || 0);
  return { d: Math.hypot(x, y), a: Math.atan2(y, x) };
}
function travelNextMapId() {
  const t = state.travel;
  if (!t) return null;
  const i = t.path.indexOf(state.mapId);
  return i >= 0 ? t.path[i + 1] || null : null;
}
/* 原作小地圖上的傳點（js/minimap_box.js，scripts/gen_minimaps.py 從紅點和 rAthena 傳點對出來）。
   回傳 { fx, fy }：在「這張圖的範圍」裡的比例（0～1），範圍＝野外的族群範圍、城鎮的可走範圍（mapAreaBounds）。
   同一個目的地有好幾個出口時挑離人最近的。沒資料回 null（照舊用方向推） */
function warpSpotFracs(mapId, toId) {
  if (typeof MINIMAP_WARPS === 'undefined' || typeof MINIMAP_BOX === 'undefined') return [];
  const list = MINIMAP_WARPS[mapId] && MINIMAP_WARPS[mapId][toId];
  const box = MINIMAP_BOX[mapId];
  if (!list || !box) return [];
  return list.map(([u, v]) => ({
    fx: Math.max(0.04, Math.min(0.96, (u - box[0]) / Math.max(0.01, box[2] - box[0]))),
    fy: Math.max(0.04, Math.min(0.96, (v - box[1]) / Math.max(0.01, box[3] - box[1]))),
  }));
}
function warpSpotFrac(mapId, toId, near) {
  const cand = warpSpotFracs(mapId, toId);
  if (!near || cand.length < 2) return cand[0] || null;
  return cand.reduce((a, b) => Math.hypot(b.fx - near.fx, b.fy - near.fy) < Math.hypot(a.fx - near.fx, a.fy - near.fy) ? b : a);
}
/* 這張圖的範圍（世界座標）：野外＝地圖族群範圍；城鎮＝各區、NPC 外 5 格，補成正方形。小地圖、傳點位置共用 */
function mapAreaBounds() {
  const F = state.mobField;
  if (F && F.mapId === state.mapId && mobFieldOn(currentMap())) return { x0: F.cx - F.half, x1: F.cx + F.half, y0: F.cy - F.half, y1: F.cy + F.half, town: false };
  const L = typeof townLayout === 'function' ? townLayout() : null;
  if (!L) return null;
  const xs = L.districts.map(d => d.x).concat(L.npcs.map(n => n.x));
  const ys = L.districts.map(d => d.y).concat(L.npcs.map(n => n.y));
  const m = typeof TOWN_WALK_MARGIN !== 'undefined' ? TOWN_WALK_MARGIN : 5;
  const x0 = Math.min(...xs) - m, x1 = Math.max(...xs) + m, y0 = Math.min(...ys) - m, y1 = Math.max(...ys) + m;
  const half = Math.max(x1 - x0, y1 - y0) / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { x0: cx - half, x1: cx + half, y0: cy - half, y1: cy + half, town: true, L };
}
// 在這張圖放往下一張圖的傳點
function placeTravelPortal() {
  const t = state.travel;
  const next = travelNextMapId();
  if (!t || !next) { state.travel = null; return; }
  if (t.mapAtId !== state.mapId) { t.mapAtId = state.mapId; t.mapAt = gameNow(); }   // 這張圖開始趕路的時間（TRAVEL_MAP_MAX_MS）
  const rk = worldMapRegion(state.mapId);   // 兩張圖要在同一區，座標才比得出方向
  const a0 = worldMapPos(state.mapId, rk), a1 = worldMapPos(next, rk);
  const ang = a0 && a1 && (a0[0] !== a1[0] || a0[1] !== a1[1]) ? Math.atan2(a1[1] - a0[1], a1[0] - a0[0]) : rng() * Math.PI * 2 - Math.PI;
  const m = currentMap() || {};
  const dist = m.town ? TRAVEL_PORTAL_CELLS.town : m.bg === 'map-dungeon' ? TRAVEL_PORTAL_CELLS.dungeon : TRAVEL_PORTAL_CELLS.field;
  t.portal = { x: (state.worldX || 0) + dist * Math.cos(ang), y: (state.worldY || 0) + dist * Math.sin(ang), to: next };
  // 有原作小地圖的傳點資料：放在小地圖紅點那個位置（使用者 2026-12-12）
  if (mobFieldOn(m) && !(state.mobField && state.mobField.mapId === m.id)) buildMobField(m);
  else if (mobFieldOn(m) && state._enterFrom) mobFieldReanchor(state.mobField);   // 進城再走回同一張原野：範圍要對齊這次的入口，不然人在小地圖外（使用者 2026-12-26）
  const A = mapAreaBounds();
  if (A) {
    const W = A.x1 - A.x0, H = A.y1 - A.y0;
    const sp = warpSpotFrac(state.mapId, next, { fx: ((state.worldX || 0) - A.x0) / W, fy: ((state.worldY || 0) - A.y0) / H });
    if (sp) {
      t.portal.x = A.x0 + sp.fx * W; t.portal.y = A.y0 + sp.fy * H;
      state.roamDir = Math.atan2(t.portal.y - (state.worldY || 0), t.portal.x - (state.worldX || 0));
      t.kills = 0;
      return;
    }
  }
  t.kills = 0;   // 每張圖重新計算打了幾隻
  state.roamDir = ang;      // 怪偏向前方出生（rollMonsterPos）
}
function startTravel(destId, opt) {
  if (state.gvg) { logMsg('⚠️ 攻城中不能離開城堡，要按「離開」。'); return false; }
  if (towerInside()) { logMsg('⚠️ 在無盡之塔裡不能趕路，要按「離開」。'); return false; }
  const path = worldPath(state.mapId, destId);
  const dest = MAPS.find(m => m.id === destId);
  if (!dest) return false;
  // 公會地城沒有路接出去：先回主城再出發（回城、趕路、自動回補都走這條）
  if (!path && typeof gldCastleOf === 'function' && gldCastleOf(state.mapId) && destId !== state.mapId) {
    changeMap(HUB_TOWN, { party: true });
    return destId === HUB_TOWN ? true : startTravel(destId, opt);
  }
  if (!path) {
    const fh = ferryHint(state.mapId, destId);
    if (fh) return startSail(fh, dest, opt);
    logMsg(`⚠️ 從這裡沿傳送點走不到「${dest.name}」，可以到城鎮找傳送 NPC。`);
    return false;
  }
  if (path.length < 2) return false;
  state.travel = { dest: destId, path, flee: !!(opt && opt.flee) };
  placeTravelPortal();
  logMsg(`🧭 出發前往「${dest.name}」，要過圖 ${path.length - 1} 次。`);
  if (typeof renderMapTab === 'function') renderMapTab();
  return true;
}
/* 走不到但坐船到得了（海島）：走到港口、自己上船、下船後接著走，中間不用再按（使用者 2026-12-26） */
function startSail(fh, dest, opt) {
  const sail = { to: fh.land, final: dest.id, flee: !!(opt && opt.flee) };
  if (state.mapId === fh.port) return travelSail(sail);
  const path = worldPath(state.mapId, fh.port);
  state.travel = { dest: fh.port, path, flee: sail.flee, sail };
  placeTravelPortal();
  logMsg(`🧭 出發前往「${dest.name}」，先到「${(MAPS.find(m => m.id === fh.port) || {}).name}」搭船。`);
  if (typeof renderMapTab === 'function') renderMapTab();
  return true;
}
function travelSail(sail) {
  state.travel = null;
  if (!takeFerry(sail.to, true)) { state.townGoal = null; return false; }
  if (sail.to === sail.final) travelArrived(sail.to);
  else startTravel(sail.final, { flee: sail.flee });
  travelRedraw();
  return true;
}
function travelRedraw() {
  if (typeof renderMapBackground === 'function') renderMapBackground();
  if (typeof playMapMusic === 'function') playMapMusic();
  if (typeof renderMapTab === 'function') renderMapTab();
}
/* 傳送之陣（祭司／傳送 NPC）：在面前放一個藍色傳送陣，全隊走進去才換圖（使用者 2026-11-05）。
   走 tickTravel 同一套：path 只有兩站、不停下來打；同一張圖的隊友照 partyFollow 一起過去 */
const WARP_PORTAL_CELLS = 2.5;
function startWarpPortal(dest) {
  if (state.gvg) { logMsg('⚠️ 攻城中不能離開城堡，要按「離開」。'); return false; }
  if (towerInside()) { logMsg('⚠️ 在無盡之塔裡不能趕路，要按「離開」。'); return false; }
  const ang = Number.isFinite(state._walkDir) ? state._walkDir : 0;
  state.travel = {
    dest, path: [state.mapId, dest], flee: true, warp: true,
    portal: { x: (state.worldX || 0) + WARP_PORTAL_CELLS * Math.cos(ang), y: (state.worldY || 0) + WARP_PORTAL_CELLS * Math.sin(ang), to: dest, color: 'blue' },
  };
  if (typeof renderMapTab === 'function') renderMapTab();
}
function cancelTravel(silent) {
  if (!state.travel) return;
  state.travel = null;
  state.townGoal = null;
  if (!silent) logMsg('🧭 停止趕路。');
}
// 走到目的地：還有下一段（townGoal）就接著走
function travelArrived(next) {
  logMsg(`🧭 抵達「${(MAPS.find(m => m.id === next) || {}).name || next}」。`);
  // 要去主城（每日任務「前往」從野外出發）：走回城後接著找傳送 NPC 傳過去
  const goal = state.townGoal;
  // 回城到儲存點（goNearestSafeZone）同一條：走到最近的城後接著傳。沒 npc 的目標傳完就結束
  if (goal && goal.map && next !== goal.map) {
    const fail = npcWarp(goal.map);
    state.townGoal = !fail && (goal.npc || goal.dest) ? goal : null;
    // 錢或等級不夠傳送，但走得到：用走的
    if (fail && !goal.dest && worldPath(next, goal.map)) { state.townGoal = goal; if (!startTravel(goal.map)) state.townGoal = null; }
  } else if (goal && goal.map === next && goal.dest) {
    // 世界地圖「出發」（travelViaWarp）：傳到城鎮後接著走到目的地
    state.townGoal = null;
    startTravel(goal.dest);
  }
}
// 沒有擋路的怪：走向傳點，走到就換圖（全隊跟在身後一起進去）
function tickTravel(dt) {
  if (playerImmobile() || state.casting) return;
  const p = travelPortalPolar();
  if (!p) { placeTravelPortal(); return; }
  state.roamDir = p.a;
  if (p.d > TRAVEL_ENTER_CELLS) { playerMoveBy(Math.min(p.d, dt / PLAYER_WALK_MS), p.a); return; }
  const t = state.travel;
  const next = t.portal.to;
  changeMap(next, { travel: true, party: true });
  if (next === t.dest) {
    state.travel = null;
    if (t.sail) { travelSail(t.sail); return; }
    travelArrived(next);
  } else {
    placeTravelPortal();
  }
  travelRedraw();
}
/* 怪物經驗（T4）與屬性／種族／體型（T17）改照官方，資料在 MOB_MOVE（rAthena mob_db_re） */
(function applyOfficialMobExp() {
  if (typeof MOB_MOVE === 'undefined') return;
  for (const [id, mv] of Object.entries(MOB_MOVE)) {
    const m = MONSTERS[id];
    if (!m || mv.baseExp == null) continue;
    m.exp = mv.baseExp;
    m.jobExp = mv.jobExp;
    // T17：屬性／種族／體型與屬性抗性也照 rAthena（mob_db_re ＋ attr_fix）
    if (mv.element) m.element = mv.element;
    if (mv.race) m.race = mv.race;
    if (mv.size) m.size = mv.size;
    if (mv.eleRes) m.elementResistance = mv.eleRes;
    if (mv.noAttack) m.passive = true;   // 官方 AI 06（蟲蛹、卵、草、菇）不會攻擊：不普攻也不放技能
    // 原本掉落表是空的或只剩佔位的怪，用 rAthena 掉落補上（換成 rAthena 刷怪後才打得到的那批）
    if (mv.drops) m.drops = mv.drops.map(([item, chance]) => ({ item, chance }));
  }
  // T15：已刪除的道具（js/item_prune.js）從掉落表拿掉，不然會掉出不存在的東西
  for (const m of Object.values(MONSTERS)) if (m.drops) m.drops = m.drops.filter(d => ITEMS[d.item]);
  /* 卡片只走 MONSTER_CARD_DROPS 抽一次（使用者 2026-11-22）：以前掉落表也有同一張卡，打死時抽兩次、實際掉率變兩倍，
     圖鑑也列兩行。掉寶加成改乘在卡片那一抽上。 */
  if (typeof MONSTER_CARD_DROPS !== 'undefined') {
    for (const [k, m] of Object.entries(MONSTERS)) {
      const cd = MONSTER_CARD_DROPS[k];
      if (cd && m.drops) m.drops = m.drops.filter(d => d.item !== cd.card);
    }
  }
})();
function monMove(mon) {
  return (typeof MOB_MOVE !== 'undefined' && MOB_MOVE[mon.defId]) || MOB_MOVE_DEFAULT;
}
/* 舊存檔的怪沒有 d：視為已在射程內，行為跟改版前一樣 */
function monInRange(mon) {
  return !Number.isFinite(mon.d) || monTargetDist(mon) <= monMove(mon).range + DIST_EPS;
}
/* 畫面看得到的範圍（使用者 2026-12-07：弓 5+鷹眼 10 格會打到畫面外的怪）。
   ui.js 依戰鬥畫面大小設定 VIEW_CELLS＝{ x: 左右可見格數, up: 往上, down: 往下 }；
   普攻、技能、交戰距離都再夾到「目標那個方向還在畫面內」——怪在畫面外就先走近，進畫面才打。
   沒設定（測試治具、離線結算）就不限制。 */
let VIEW_CELLS = null;
function setViewCells(v) { VIEW_CELLS = v; }
function viewCapVs(mon) {
  if (!VIEW_CELLS || !mon || !Number.isFinite(mon.a)) return Infinity;
  /* 隊友：畫面以主角為中心，換身中怪的 d／a 是以隊友為原點，先換回主角的座標再看在不在畫面裡。
     不在就等主角走近（主角自己也會停在看得到的距離），貼身的照打（玩家回報：神射手隊友打到畫面外的怪，2026-12-27） */
  if (_allyActing) {
    const P = _allyFrame;
    if (!P || !Number.isFinite(mon.d)) return Infinity;
    const x = mon.d * Math.cos(mon.a) + P.d * Math.cos(P.a), y = mon.d * Math.sin(mon.a) + P.d * Math.sin(P.a);
    const seen = Math.abs(x) <= VIEW_CELLS.x + 0.2 && y <= VIEW_CELLS.down + 0.2 && -y <= VIEW_CELLS.up + 0.2;
    return seen ? Infinity : 1;
  }
  const dx = Math.abs(Math.cos(mon.a)), dy = Math.sin(mon.a);
  const cx = dx > 1e-6 ? VIEW_CELLS.x / dx : Infinity;
  const cy = Math.abs(dy) > 1e-6 ? (dy > 0 ? VIEW_CELLS.down : VIEW_CELLS.up) / Math.abs(dy) : Infinity;
  return Math.max(1, Math.min(cx, cy));
}
/* 玩家普攻距離：武器的 range（js/item_identity.js），弓再加鷹眼等級 */
function playerAttackRange() {
  const wid = getEquipBaseItemId('weapon');
  const item = wid && ITEMS[wid];
  const cat = aspdCategoryOf(wid);
  let r = (item && item.range) || WEAPON_RANGE_BY_CAT[cat] || 1;
  if (cat === 'bow') r += skillLv('ac_vulture') || 0;
  return r;
}
/* 玩家要走到多近才停（交戰距離）。只看技能欄裡「會造成傷害」的技能（挑釁這類減益不算）：
     自動普攻開（預設）：技能現在放得出來就走到技能射程（比武器短也走進去），否則走到普攻距離打普攻
     自動普攻關：停在技能射程只放技能；沒有可放的傷害技能時才退回普攻距離（但不會普攻） */
// SKILL_ATTACK_TYPES 宣告在檔案後段，這裡不能在載入時就引用（const 暫時性死區），放進函式裡
const DAMAGE_FIELD_TYPES = ['field_phys_aoe', 'field_aoe_magic', 'multi_dot_stun', 'stun_field'];
function skillDealsDamage(sk) { return !!sk && !['ground_zone', 'ground_icewall', 'debuff_single'].includes(sk.type) && (SKILL_ATTACK_TYPES.includes(sk.type) || DAMAGE_FIELD_TYPES.includes(sk.type)); }
function autoSkillCastableNow(sk, lv) {
  return !state.casting && !playerSilenced() && gameNow() >= (state.acdUntil || 0) && skillReady(sk.id) && state.sp >= skillSpCost(sk, lv)
    && !groundUnitsFull(sk) && !(skillItemCost(sk, lv) && !sageCanPay(sk.costItems, sk.costQty || 1, sk.goldFallback))
    && !(typeof runeSkipAuto === 'function' && runeSkipAuto(sk));   // 離線不吃盧恩石
}
/* 要扣觸媒的技能：costMinLv 以上才扣（火柱攻擊 Lv6 起吃藍礦石） */
function skillItemCost(sk, lv) {
  return sk.costItems && sk.costItems.length && lv >= (sk.costMinLv || 1) ? sk.costItems : null;
}
/* 場地技的自訂冷卻（偏離官方，避免連放）：輔助場地＝持續時間；攻擊場地填 fieldCd 秒 */
function fieldCooldownSec(sk, lv) {
  if (sk.cdFromDuration) return lvArr(sk.duration, lv) || 0;
  if (sk.fieldCd != null) return lvArr(sk.fieldCd, lv) || 0;
  return null;
}
/* 同一招場上數量已達上限（maxUnits）就不放 */
function groundUnitsFull(sk) {
  return !!sk.maxUnits && (state.groundUnits || []).filter(u => u.skillId === sk.id).length >= sk.maxUnits;
}
/* 這格除了距離、冷卻、詠唱以外的施放條件（SP 保留 %、怪數、T64 條件、武器、氣球體…）。
   實際施放（tryAutoCastSkill）和停步距離（playerEngageRange）共用：以前停步距離只看 SP 與冷卻，
   SP 低於保留 % 時照樣停在技能射程，技能不放、普攻又打不到，整個人站著不動（使用者 2026-12-18） */
function autoSlotReady(sl, sk, lv) {
  if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) return false;
  if (state.sp < skillSpCost(sk, lv) || (state.sp / state.maxSp) * 100 < (sl.spThreshold || 0)) return false;
  if (sk.minHpPctToCast && state.hp < state.maxHp * sk.minHpPctToCast / 100) return false;
  if (wastesResourceInTown(sk, lv) || !thirdSkillUsable(sk, lv)) return false;
  if (skillNeedsMonster(sk) && (state.monsters ? state.monsters.length : 0) < Math.max(1, sl.minMobs || 1)) return false;
  return autoSlotCondOk(sl, sk) && !autoSkillWasted(sk);
}
/* 玩家的交戰距離。站位系統（2026-11-09）起隊員各有位置、打不到會自己往前走（tickAllyFormation），
   玩家只要管自己走到射程。 */
function partyEngageRange() { return playerEngageRange(); }
function playerEngageRange() {
  const weapon = playerAttackRange();
  const cfg = state.autoSkillConfig;
  const autoAttack = state.autoAttack !== false;
  // 自動普攻關、又沒有技能可放：原地不動（走到近身也不會普攻）
  if (!state.autoSkill || !cfg) return autoAttack ? weapon : Infinity;
  let best = 0, idle = 0;   // idle：自動普攻關時，條件暫時不成立的技能射程（等 SP 回來，先站在那裡）
  for (const sl of autoSkillSlots(cfg)) {
    const sk = sl && sl.skillId && findSkillForUse(sl.skillId);
    const lv = sk && autoSlotLv(sl, sk);
    if (!lv || !skillDealsDamage(sk) || state.sp < skillSpCost(sk, lv)) continue;
    const r = skillReachCells(sk, lv);
    idle = Math.max(idle, r);
    if (!autoSlotReady(sl, sk, lv) || (autoAttack && !autoSkillCastableNow(sk, lv))) continue;
    best = Math.max(best, r);
  }
  // 技能射程比武器短（矛 3 格、聖十字攻擊 2 格）也要走進去：怪被打到會停頓、不會自己靠過來
  return autoAttack ? (best || weapon) : (best || idle || Infinity);
}
/* ---------------- 場地物件（工作 4）----------------
   放在地上、有位置的技能：火牆（wall）、陷阱（trap）、減速區（zone）。
   位置用跟怪一樣的距離 d＋方向角 a；判定用平面距離（餘弦定理）。
     wall：怪越過牆所在距離、且方向在牆蓋住的弧內 → 吃一下、擊退 2 格、牆扣 1 次
     trap：怪走到陷阱 0.8 格內 → 觸發一次就消失（傷害／擊退／定身／異常，部分有範圍）
     zone：怪在區域內移動速度變慢 */
const GROUND_PUSH_MAX = SPAWN_DIST_MAX + 4;
const TRAP_TRIGGER_RADIUS = 0.8;
const SANCTUARY_RADIUS = 2.5;      // 5×5，跟著玩家
const RANGED_ATTACK_CELLS = 4;     // 射程 ≥ 4 格算遠程（光之障壁擋、暗之障壁不擋）
const ICE_MELT_PER_SEC = 50;       // 冰刃之牆每秒融化
const ICE_DETOUR_CELLS = 3;        // 被冰牆擋住的怪繞路要多走幾格
const FOGWALL_RANGED_MULT = 0.25;  // 薄霧牆：遠程普攻傷害 −75%
function angDiff(a, b) { const x = Math.abs((a || 0) - (b || 0)) % (Math.PI * 2); return x > Math.PI ? Math.PI * 2 - x : x; }
function planarDist(p, q) {
  return Math.sqrt(Math.max(0, p.d * p.d + q.d * q.d - 2 * p.d * q.d * Math.cos(angDiff(p.a, q.a))));
}
/* 不吃擊退：首領，以及攻城戰裡的敵人（官方城堡地圖擊退無效，使用者 2026-12-08） */
function knockbackImmune(mon) {
  const def = MONSTERS[mon.defId];
  return !!(def && def.isBoss) || !!state.gvg;
}
function pushBack(mon, n) {
  if (!n || !Number.isFinite(mon.d) || knockbackImmune(mon)) return;
  mon.d = Math.min(GROUND_PUSH_MAX, mon.d + n);
}
function wallCovers(w, mon) { return angDiff(w.a, mon.a) <= w.half; }
/* 固定傷害技能（rAthena BF_MISC）：不吃 ATK、無視防禦，照樣吃屬性與裝備的技能加成（mult）。
     blitz  每段 20×Lv＋鋼製喙＋AGI＋DEX/5，打 hits 段
     falcon 同一條算式 ×5 段 ×(150＋70×Lv)%
     trap   Lv×DEX×(3＋基本等級/100)×(1＋INT/35)，±10%，＋陷阱研究Lv×40，splashSplit 由受害者平分 */
function miscSkillDamage(sk, lv, mon, mult, elemMult, hits) {
  let v;
  if (sk.misc === 'trap') {
    v = lv * thirdStat('dex') * (3 + state.baseLevel / 100) * (1 + thirdStat('int') / 35);
    v = v * (1 + (Math.floor(rng() * 20) - 10) / 100) + 40 * skillLv('ra_researchtrap');
    if (sk.splashSplit) v /= hits || 1;
  } else {
    v = lv * 20 + (state.falconFlatBonus || 0) + Math.floor(thirdStat('agi') / 2) * 2 + Math.floor(thirdStat('dex') / 10) * 2;
    v *= sk.misc === 'falcon' ? 5 * (150 + 70 * lv) / 100 : (hits || lv);
  }
  return mitigateDamage(v * mult * elemMult * ailDmgTakenMult(mon), 0, 0);
}
/* 場地物件造成的傷害；怪死了會被移出 state.monsters，呼叫端要用副本迭代 */
function groundDamage(mon, u) {
  const def = MONSTERS[mon.defId];
  if (!def || mon.hp <= 0) return;
  const em = getElementMultiplierVsMonster(u.element || 'none', def, mon);
  const dmg = u.misc ? miscSkillDamage(SKILLS[u.skillId], u.lv, mon, u.mult, em, u.victims)
    : u.magic && u.ignoreDef ? Math.max(1, Math.round(state.matk * u.mult * em))   // 火柱攻擊：無視魔防
    : u.magic
    ? mitigateDamage(state.matk * u.mult * em, ...defOf(def, 1, true))
    : mitigateDamage(skillBaseDamage(false, def, em) * u.mult + (u.flatAtk || 0) * em, ...defOf(def));
  noteMonsterDamage(mon, dmg);
  mon.hp -= dmg;
  pushCombatLog(`  → 「${u.name}」對 ${def.name} 造成 ${dmg} 點傷害${u.hits > 1 ? `（${u.hits} 段）` : ''}！`);
  if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal', u.element || null);
  if (mon.hp <= 0) killMonster(def, mon);
}
function hitByWall(mon, w) {
  w.hits--;
  groundDamage(mon, w);
  if (mon.hp > 0) mon.d = knockbackImmune(mon) ? w.d : w.d + 2;
}
function triggerTrap(mon, t) {
  const prev = _hitWhat;
  _hitWhat = t.name || prev;   // 攻城統計：被陷阱打倒記陷阱名
  try { return triggerTrapInner(mon, t); } finally { _hitWhat = prev; }
}
function triggerTrapInner(mon, t) {
  t.used = true;
  const victims = t.radius ? state.monsters.filter(m => m.hp > 0 && Number.isFinite(m.d) && planarDist(m, t) <= t.radius) : [mon];
  t.victims = victims.length;
  logMsg(`💥 「${t.name}」觸發！`);
  for (const m of victims.slice()) {
    const def = MONSTERS[m.defId];
    const tsk = SKILLS[t.skillId];
    if (tsk && tsk.passiveStat === 'procCast') m._trapKill = true;   // 陷阱探查：被動陷阱打死的才算
    if (t.effect === 'damage' || t.effect === 'damageAoe' || t.effect === 'freeze') groundDamage(m, t);
    if (m.hp <= 0) continue;
    if (t.effect === 'damage' && t.stunSec) applyStun(m, t.stunSec, true);
    if (t.effect === 'knockback') pushBack(m, t.knockback || 5);
    if (t.effect === 'root') m.rootUntil = gameNow() + t.rootSec * 1000 * (def && def.isBoss ? 0.5 : 1);
    if (t.effect === 'blind' || t.effect === 'sleep' || t.effect === 'freeze') applyAilment(m, def, t.effect, { sec: t.ailSec });
  }
}
/* 選目標（玩家、隊友、技能都打 monsters[0]）：以前就是最早出生的那隻，會越過身邊的怪去追遠的。
   改成換目標時選最近的；走過去途中有別隻近 1 格以上就改追那隻（差不多近就不換，免得來回抖）；
   目標進到交戰距離就鎖住，打死才重選。換的時候原地搬到第一個，別處可能拿著同一個陣列 */
function ensureNearestTarget() {
  const ms = state.monsters;
  if (!ms || !ms.length) { state._targetId = null; return; }
  const cur = ms[0];
  const locked = cur.id === state._targetId;
  if (locked && Number.isFinite(cur.d) && (cur.d <= partyEngageRange() + DIST_EPS || (state.autoAttack !== false && targetInAttackRange(cur))) && (!state.travel || isTravelThreat(cur))) return;
  let best = null;
  for (const m of ms) if (m.hp > 0 && Number.isFinite(m.d) && (!state.travel || isTravelThreat(m)) && isHuntWanted(m) && (!best || m.d < best.d)) best = m;
  /* 優先目標（使用者 2026-11-05）：場上有勾選的怪就先打牠，即使比較遠——
     不然主動怪一直靠過來，被動怪永遠輪不到。趕路時不看（只打擋路的） */
  /* 事件怪（T66 節慶怪、求救任務的怪）也算優先目標：mon.eventPri */
  const priSet = !state.travel && state.priorityMonsters;
  const isPri = m => !!m && !state.travel && ((priSet && priSet[m.defId]) || m.eventPri);
  if (!state.travel) {
    let pick = null;
    for (const m of ms) if (isPri(m) && m.hp > 0 && Number.isFinite(m.d) && (!pick || m.d < pick.d)) pick = m;
    if (pick) best = pick;
  }
  const curIsPri = isPri(cur);
  if (best && best !== cur && !(locked && cur.hp > 0 && Number.isFinite(cur.d) && isHuntWanted(cur) && (cur.d - best.d < 1 || (curIsPri && !isPri(best))) && (!state.travel || isTravelThreat(cur)))) {
    ms.splice(ms.indexOf(best), 1);
    ms.unshift(best);
    state.monster = best;
  }
  state._targetId = ms[0].id;
}
/* 放置目標：最近的怪（施放時還會依技能種類調整距離） */
function pickGroundTarget() {
  let best = null;
  for (const m of state.monsters || []) if (m.hp > 0 && Number.isFinite(m.d) && (!best || m.d < best.d)) best = m;
  return best;
}
/* 大地結界／咖般塔音（怪物版，2026-12-13）：消除玩家放在這隻怪附近的地面技能——陷阱、牆、泥沼、有落點的場地魔法。
   地面技能是施放者各自的（換身中就是那位隊友的），所以只清目前這個人的。 */
const GROUND_CLEAR_R = 3.5;
function playerGroundCount() {
  return (state.groundUnits || []).length + (state.activeFieldEffects || []).filter(f => f.center).length;
}
function clearGroundNear(mon, r) {
  if (!mon || !Number.isFinite(mon.d)) return 0;
  const near = p => !!p && Number.isFinite(p.d) && planarDist(p, mon) <= r;
  const n0 = playerGroundCount();
  if (state.groundUnits) state.groundUnits = state.groundUnits.filter(u => !near(u));
  if (state.activeFieldEffects) state.activeFieldEffects = state.activeFieldEffects.filter(f => !near(f.center));
  return n0 - playerGroundCount();
}
// 掛著大地結界的怪：腳邊的地面技能一放就消失
function landProtectSweep() {
  (state.monsters || []).forEach(m => { if (m.hp > 0 && monBuff(m, 'landprot') > 0) clearGroundNear(m, GROUND_CLEAR_R); });
}
function tickGroundUnits(now) {
  if (!state.groundUnits) state.groundUnits = [];
  landProtectSweep();
  state.groundUnits = state.groundUnits.filter(u => u.endsAt > now && !u.used && !(u.kind === 'wall' && u.hits <= 0));
  // 陷阱：怪站在附近就觸發（不只走過去的那一刻，站著不動的怪也會踩到）
  for (const t of state.groundUnits.filter(u => u.kind === 'trap')) {
    const m = (state.monsters || []).find(x => x.hp > 0 && Number.isFinite(x.d) && planarDist(x, t) <= TRAP_TRIGGER_RADIUS);
    if (m) triggerTrap(m, t);
  }
  // 毒霧（病毒散播）：每秒讓霧裡的怪中毒
  for (const z of state.groundUnits.filter(u => u.kind === 'zone' && u.poisonMult && now >= (u.nextTickAt || 0))) {
    z.nextTickAt = now + 1000;
    for (const m of (state.monsters || []).slice()) {
      const def = MONSTERS[m.defId];
      if (def && m.hp > 0 && Number.isFinite(m.d) && planarDist(m, z) <= z.radius) applyPoisonDot(m, def, state.atk * z.poisonMult);
    }
  }
  // 冰刃之牆：每秒融化
  for (const w of state.groundUnits.filter(u => u.kind === 'ice')) {
    w.hp -= ICE_MELT_PER_SEC * (now - (w.meltAt || now)) / 1000;
    w.meltAt = now;
  }
  state.groundUnits = state.groundUnits.filter(u => u.kind !== 'ice' || u.hp > 0);
}
/* 冰刃之牆擋路：要越過冰牆、方向又在牆蓋住的弧內 → 停在牆外，繞路時間到了才放行 */
function iceWallBlocks(mon, nd, mv, now) {
  const ice = (state.groundUnits || []).find(w => w.kind === 'ice' && mon.d >= w.d - DIST_EPS && nd < w.d && wallCovers(w, mon));
  if (!ice || mon._iceThrough === ice.uid) return false;
  if (mon._iceWall !== ice.uid) { mon._iceWall = ice.uid; mon._iceWaitUntil = now + ICE_DETOUR_CELLS * mv.walkMs; }
  if (now >= mon._iceWaitUntil) { mon._iceThrough = ice.uid; return false; }
  mon.d = Math.max(nd, ice.d);
  return true;
}
/* 泥沼地（T9，SC_QUAGMIRE）：區域內的怪 AGI／DEX −10×lv。本作怪物沒有 AGI／DEX 欄位，
   直接換算成迴避與命中的點數（官方 FLEE＝lv+AGI、HIT＝lv+DEX，1 點換 1 點） */
function quagmireCut(mon) {
  let cut = 0;
  for (const z of state.groundUnits || []) {
    if (z.kind === 'zone' && z.statCut && Number.isFinite(mon.d) && planarDist(mon, z) <= z.radius) cut = Math.max(cut, z.statCut);
  }
  return cut;
}
/* 減速區：在區域內的怪每格要多花的倍率（取最慢的一個） */
function zoneSlowMult(mon) {
  let mult = 1;
  // 緩速術（T9）：移動速度 −25%
  if (mon.decAgiUntil && gameNow() < mon.decAgiUntil) mult = Math.max(mult, 1 / 0.75);
  for (const z of state.groundUnits || []) {
    if (z.kind === 'zone' && z.slow > 0 && planarDist(mon, z) <= z.radius) mult = Math.max(mult, 1 / Math.max(0.05, 1 - z.slow));
  }
  return mult;
}

/* 每 tick：怪物走近。昏迷類異常、受擊硬直、不會動的怪不走；
   被動怪要等被打（血量少於上限）才會靠過來。受擊硬直用血量下降偵測，不必改各傷害路徑。 */
/* 玩家走遠之後，被留在後面、沒打過的怪直接消失（不然會一直佔著場上名額，新的怪補不進來） */
const MON_DESPAWN_DIST = 20;
/* 怪物變身（官方 NPC_METAMORPHOSIS，使用者 2026-11-14：比照正服，貝雷傑血掉到一半變詛咒蠅王）。
   表在 js/mob_metamorph.js。血量跌破門檻時照官方機率擲一次，成功就換成新怪物、血量補滿；
   個體 id、位置、異常狀態保留（首領挑戰認的是個體 id，變身不影響判定）。每隻只變一次，免得盧德／奎夫來回變。 */
/* 必定變身的頭目（貝雷傑→詛咒蠅王）離線照最終型態算：打死的是真身，擊殺紀錄與掉落都記在真身上 */
function mobFinalForm(id) {
  const r = typeof MOB_METAMORPH !== 'undefined' ? MOB_METAMORPH[id] : null;
  return r && r.rate >= 1 && MONSTERS[r.into] && MONSTERS[r.into].isBoss ? r.into : id;
}
function tickMonsterMetamorph() {
  if (typeof MOB_METAMORPH === 'undefined') return;
  for (const m of state.monsters || []) {
    const r = MOB_METAMORPH[m.defId];
    if (!r || m._morphTried || !(m.hp > 0) || m.hp * 100 >= m.maxHp * r.hpPct) continue;
    m._morphTried = true;
    if (rng() >= r.rate) continue;
    const from = MONSTERS[m.defId], to = MONSTERS[r.into];
    if (!from || !to) continue;
    const mult = from.hp > 0 ? m.maxHp / from.hp : 1;   // 保留原本的血量倍率
    m.defId = r.into;
    m.maxHp = m.hp = Math.max(1, Math.round(to.hp * mult));
    m._morphTried = true;
    logMsg(`🦋 ${from.name} 變身成了 ${to.name}！`);
  }
}
function tickMonsterMovement(dtMs, now) {
  const front = frontMember(), frontPos = front === allyOwnerState() ? null : memberPos(front);
  for (let i = state.monsters.length - 1; i >= 0; i--) {   // 原地移除：別處可能拿著同一個陣列
    const m = state.monsters[i];
    if (Number.isFinite(m.d) && m.d > MON_DESPAWN_DIST && m.hp >= m.maxHp) state.monsters.splice(i, 1);
  }
  for (const mon of state.monsters.slice()) {   // 撞火牆可能打死怪（會從陣列移除），用副本迭代
    if (!Number.isFinite(mon.d) || mon.hp <= 0) continue;
    const mv = monMove(mon);
    const gotHit = mon._lastHp != null && mon.hp < mon._lastHp;
    if (gotHit) mon.flinchUntil = now + mv.damageMotion;
    mon._lastHp = mon.hp;
    /* T66 節慶怪：被打一下才慌張逃 1 秒，其他時間站著（使用者 2026-11-22：一直逃的話手操、放置都打不到——
       走到射程一停下來牠又跑出去，攻擊計時被清掉）。逃得比玩家走路慢 */
    if (mon.flee) {
      if (gotHit) mon.fleeUntil = now + 1000;
      if (now < (mon.fleeUntil || 0) && mon.d < 6) mon.d = Math.min(6, mon.d + dtMs / 400);
      continue;
    }
    if (mv.immobile || monInRange(mon) || mon._bossCast) continue;   // 打王：蓄力紅圈時不走
    if (!mv.aggressive && mon.hp >= mon.maxHp) continue;
    if (towerIdle(mon)) continue;   // 無盡之塔：還沒走近的先站著
    if ((mon.stunnedUntil && now < mon.stunnedUntil) || (mon.flinchUntil && now < mon.flinchUntil)) continue;
    if (mon.rootUntil && now < mon.rootUntil) continue;   // 定位陷阱
    // 走向最前排那個人（站位系統）：走到牠的射程就停
    const dist = frontPos ? planarDist(mon, frontPos) : mon.d;
    const step = Math.min(Math.max(0, dist - mv.range), dtMs / (mv.walkMs * zoneSlowMult(mon)));
    let nd = Math.max(0, mon.d - step), na = mon.a;
    if (frontPos && dist > 0) {   // 前排是隊友：直線走向他，不是走向主角
      const x = mon.d * Math.cos(mon.a || 0), y = mon.d * Math.sin(mon.a || 0), k = step / dist;
      const nx = x + (frontPos.d * Math.cos(frontPos.a) - x) * k, ny = y + (frontPos.d * Math.sin(frontPos.a) - y) * k;
      nd = Math.hypot(nx, ny); na = Math.atan2(ny, nx);
    }
    const wall = (state.groundUnits || []).find(w => w.kind === 'wall' && w.hits > 0 && mon.d > w.d && nd <= w.d && wallCovers(w, mon));
    if (wall) { hitByWall(mon, wall); continue; }
    if (iceWallBlocks(mon, nd, mv, now)) continue;
    mon.d = nd; mon.a = na;
  }
}
/* ---------------- 地圖怪物族群（使用者 2026-12-12）----------------
   比照正版：進圖時整張圖一次生好固定數量的怪（各種怪照地圖權重分配），只有走到附近才上場；
   打死哪隻，那隻過 MOB_RESPAWN_MS 才在地圖上隨機位置重生。只挑某幾種打，那幾種附近就會變少，要走去找。
   權重太低分不到一隻的稀有怪：每次重生有「權重比例」的機率換成牠。
   首領：每次重生擲一次（機率是以前每批補怪的一半，以前一批平均 2 隻）。
   state.mobField = { mapId, cx, cy, half, rare:[{id,weight}], rareW, W, mobs:[{ k, base, defId, x, y, alive, respawnAt }] }
   上場的怪帶 fk（對應 mobs[].k）；位置每拍寫回 mobs（世界座標＝玩家世界座標＋d·(cos a, sin a)）。 */
const MOB_FIELD_HALF = 30;        // 地圖範圍：進圖位置 ±30 格（60×60）
const MOB_FIELD_POP = 30;         // 一張圖幾隻（模擬：騎士 Lv99 在波利原野每分鐘擊殺跟改之前差不多）
const MOB_FIELD_START_NEAR = 3;   // 進圖時身邊先放幾隻，一進圖就有怪打
const MOB_RESPAWN_MS = 8000;      // 打死後 8 秒重生；吃生怪加速（騎乘、卡片、歌）
const MOB_ACTIVE_DIST = 12;       // 幾格內的怪上場
const MOB_ACTIVE_CAP = 20;        // 場上最多幾隻（手操引怪也夠用）
const MOB_RESPAWN_SAFE = 8;       // 重生至少離玩家這幾格；實際取「上場距離＋2」（mobFieldPlace）
const MOB_FIELD_BOSS_SCALE = 0.5;
function mobFieldOn(map) {
  return !!map && Array.isArray(map.monsters) && map.monsters.some(m => MONSTERS[m.id]) && !map.arena && !map.town;
}
function mobRespawnMs() {
  return Math.round(MOB_RESPAWN_MS * spawnDelayMs(false) / SPAWN_BASE_MS.some);
}
/* 重生要生在上場範圍外（使用者 2026-12-12）：以前只避開 8 格，上場距離有 17 格，
   四分之一的重生直接在畫面邊冒出來、一隻隻走過來排成一排。都擲不到就取最遠那次 */
function mobFieldPlace(F, e) {
  const px = state.worldX || 0, py = state.worldY || 0;
  const safe = Math.max(MOB_RESPAWN_SAFE, mobActiveDist() + 2);
  let bx = 0, by = 0, bd = -1;
  for (let i = 0; i < 12; i++) {
    const x = F.cx + (rng() * 2 - 1) * F.half, y = F.cy + (rng() * 2 - 1) * F.half;
    const d = Math.hypot(x - px, y - py);
    if (d > bd) { bd = d; bx = x; by = y; }
    if (d >= safe) break;
  }
  e.x = bx; e.y = by;
}
/* 從別張圖走過來：族群範圍照原作小地圖擺，讓人站在「回上一張圖」那個傳點的位置（使用者 2026-12-12）。
   沒有傳點資料就讓人站在正中間 */
function mobFieldAnchor(mapId) {
  let cx = state.worldX || 0, cy = state.worldY || 0;
  const back = state._enterFrom && warpSpotFrac(mapId, state._enterFrom);
  if (back) { cx -= (back.fx - 0.5) * 2 * MOB_FIELD_HALF; cy -= (back.fy - 0.5) * 2 * MOB_FIELD_HALF; }
  state._enterFrom = null;
  return { cx, cy };
}
/* 回到上次待過的圖：族群（存活、重生倒數）照留，整個平移對齊這次的入口。
   不平移的話世界座標早就變了，人可能站在族群範圍外幾百格 */
function mobFieldReanchor(F) {
  const { cx, cy } = mobFieldAnchor(F.mapId);
  const dx = cx - F.cx, dy = cy - F.cy;
  if (!dx && !dy) return;
  F.cx = cx; F.cy = cy;
  F.mobs.forEach(e => { e.x += dx; e.y += dy; });
}
function buildMobField(map) {
  const list = map.monsters.filter(m => MONSTERS[m.id] && m.weight > 0);
  const W = list.reduce((t, m) => t + m.weight, 0) || 1;
  const mobs = [], rare = [];
  list.forEach(m => {
    const n = Math.round(MOB_FIELD_POP * m.weight / W);
    if (n < 1) rare.push({ id: m.id, weight: m.weight });
    for (let i = 0; i < n; i++) mobs.push({ base: m.id });
  });
  if (!mobs.length && list.length) mobs.push({ base: list.slice().sort((a, b) => b.weight - a.weight)[0].id });
  const { cx, cy } = mobFieldAnchor(map.id);
  const F = { mapId: map.id, cx, cy, half: MOB_FIELD_HALF, rare, rareW: rare.reduce((t, r) => t + r.weight, 0), W, mobs };
  const near = new Set();
  for (let i = 0; i < 20 && near.size < Math.min(MOB_FIELD_START_NEAR, mobs.length); i++) near.add(Math.floor(rng() * mobs.length));   // 有次數上限：測試把亂數固定時不會卡死
  mobs.forEach((e, i) => {
    e.k = i + 1; e.defId = e.base; e.alive = true; e.respawnAt = 0;
    if (near.has(i)) {
      const pos = rollMonsterPos();
      e.x = (state.worldX || 0) + pos.d * Math.cos(pos.a);
      e.y = (state.worldY || 0) + pos.d * Math.sin(pos.a);
    } else mobFieldPlace(F, e);
  });
  state.mobField = F;
  return F;
}
function mobFieldEntry(mon) {
  const F = state.mobField;
  if (!F || !mon || !mon.fk || mon.fkMap !== F.mapId) return null;
  return F.mobs.find(e => e.k === mon.fk) || null;
}
// killMonster 開頭呼叫：排重生。
// 隊友打死的（換身中 state 是隊友）要回到玩家身上找族群，不然那隻在族群裡還算活著、下一拍在原地又上場
function mobFieldOnKill(mon) {
  if (typeof _allyOwnerState !== 'undefined' && _allyOwnerState && state !== _allyOwnerState) return withOwner(() => mobFieldOnKill(mon));
  const e = mobFieldEntry(mon);
  if (!e) return;
  e.alive = false;
  e.respawnAt = gameNow() + mobRespawnMs();
}
function mobFieldSpawnMon(F, e) {
  const def = MONSTERS[e.defId];
  if (!def) return null;
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const hp = def.hp;
  const spot = rollMonsterSpot();
  const dx = e.x - (state.worldX || 0), dy = e.y - (state.worldY || 0);
  const m = { defId: e.defId, hp, maxHp: hp, id: state.monsterIdCounter, spawnedAt: gameNow(), bx: spot.bx, by: spot.by, sx: spot.sx, sy: spot.sy,
    d: Math.max(0.5, Math.hypot(dx, dy)), a: Math.atan2(dy, dx), fk: e.k, fkMap: F.mapId };
  applyMapHate(m);
  state.monsters.push(m);
  applyDontForgetMe(m);
  codexRecordSeen(e.defId);
  return m;
}
// 重生時擲首領；中了就照以前的規則（討伐中結算，或直接生在身邊帶護衛）
function mobFieldRollBoss(map) {
  const bossAlive = state.monsters.some(m => m.hp > 0 && isTrueBoss(m));
  if (bossAlive || (typeof gameUpdateRequired === 'function' && gameUpdateRequired())) return false;   // 等著強制更新：不再開新的討伐
  const hit = activeBossLists(map.id).filter(l => rng() * 100 < l.pct * MOB_FIELD_BOSS_SCALE);
  if (!hit.length) return false;
  const l = hit[Math.floor(rng() * hit.length)];
  const defId = l[Math.floor(rng() * l.length)];
  // 勾了「首領實際開打」（state.bossFightReal，使用者 2026-12-26）：不讀秒討伐，本尊出場、吃地圖仇恨。離線照舊用最佳紀錄結算
  if (state.bossFightReal && typeof startFieldBoss === 'function' && startFieldBoss(defId)) return true;
  if (typeof startBossHunt === 'function' && startBossHunt(defId)) return true;
  const def = MONSTERS[defId];
  if (!def) return false;
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const hp = def.hp;
  const spot = rollMonsterSpot();
  const m = { defId, hp, maxHp: hp, id: state.monsterIdCounter, spawnedAt: gameNow(), bx: spot.bx, by: spot.by, sx: spot.sx, sy: spot.sy, d: spot.d, a: spot.a };
  state.monsters.push(m);
  applyDontForgetMe(m);
  codexRecordSeen(defId);
  logMsg(`⚠️ ${def.icon} ${def.name}（${def.isMvp ? 'MVP' : '迷你王'}）${def.isMvp ? '降臨了' : '出現了'}！`);
  summonBossSlaves(def, m);
  return true;
}
/* 上場距離至少要蓋住畫面（視野拉遠、手機直立時往上看得到十幾格），不然怪會在畫面裡憑空冒出來。
   上限比 MON_DESPAWN_DIST 小一點，免得剛上場就被收掉 */
function mobActiveDist() {
  const v = VIEW_CELLS;
  const need = v ? Math.max(v.x, v.up, v.down) + 2 : 0;
  return Math.min(MON_DESPAWN_DIST - 2, Math.max(MOB_ACTIVE_DIST, need));
}
function tickMobField(map) {
  let F = state.mobField;
  if (!F || F.mapId !== map.id || !Array.isArray(F.mobs)) F = buildMobField(map);
  else if (state._enterFrom) mobFieldReanchor(F);   // 剛換圖進來（changeMap 設的）
  const now = gameNow();
  const wx = state.worldX || 0, wy = state.worldY || 0;
  // 1. 場上的怪：位置寫回；不在場上了（走遠、被清場）就收回族群
  const onField = {};
  state.monsters.forEach(m => { if (m.fk && m.fkMap === F.mapId && m.hp > 0) onField[m.fk] = m; });
  F.mobs.forEach(e => {
    const m = onField[e.k];
    if (m && Number.isFinite(m.d)) { e.x = wx + m.d * Math.cos(m.a || 0); e.y = wy + m.d * Math.sin(m.a || 0); }
  });
  // 2. 重生
  for (const e of F.mobs) {
    if (e.alive || now < e.respawnAt) continue;
    e.alive = true;
    e.defId = F.rareW > 0 && rng() * F.W < F.rareW ? pickWeightedMonster(F.rare) : e.base;
    mobFieldPlace(F, e);
    if (mobFieldRollBoss(map)) return;   // 進入討伐中：這拍先停
  }
  // 3. 附近的上場（近的先）
  let room = MOB_ACTIVE_CAP - state.monsters.length;
  if (room <= 0) return;
  const cand = F.mobs.filter(e => e.alive && !onField[e.k]).map(e => ({ e, d: Math.hypot(e.x - wx, e.y - wy) }))
    .filter(c => c.d <= mobActiveDist()).sort((a, b) => a.d - b.d);
  for (const c of cand) {
    if (room-- <= 0) break;
    const m = mobFieldSpawnMon(F, c.e);
    if (isTrueBoss(m)) summonBossSlaves(MONSTERS[m.defId], m);
  }
}
/* 稀有怪：權重太低、族群裡分不到一隻（跟 buildMobField 同一條算式），只有別的怪重生時才有機率換成牠。
   回傳每次重生換成牠的機率 %，不是稀有怪回 0 */
function rareSpawnPct(map, id) {
  const list = ((map && map.monsters) || []).filter(m => MONSTERS[m.id] && m.weight > 0);
  const me = list.find(m => m.id === id), W = list.reduce((t, m) => t + m.weight, 0);
  return me && Math.round(MOB_FIELD_POP * me.weight / W) < 1 ? me.weight / W * 100 : 0;
}
/* 只打勾選的怪（使用者 2026-12-12，自動與手操都能用）：state.huntOnly 開著、這張圖又有勾選的怪才生效。
   主動怪、已經打過來的照樣反擊（isTravelThreat）。
   只勾了稀有怪：牠要靠別的怪重生才會出現，還沒出現時照常打別的（不然永遠等不到，使用者 2026-12-26） */
function huntFilterOn(map) {
  const pri = state && state.huntOnly && state.priorityMonsters;
  if (!pri) return false;
  map = map || currentMap();
  const picks = ((map && map.monsters) || []).filter(m => pri[m.id]);
  if (!picks.length) return false;
  if (picks.some(m => !rareSpawnPct(map, m.id))) return true;
  const F = state.mobField;
  return !!F && F.mapId === map.id && F.mobs.some(e => e.alive && pri[e.defId]);
}
function isHuntWanted(mon) {
  if (!mon || !huntFilterOn()) return true;
  return !!(state.priorityMonsters[mon.defId] || mon.eventPri || isTravelThreat(mon));
}
// 離線結算用：只打勾選的怪時，怪物池只算勾選的；只勾稀有怪就算整池（跟線上一樣，照常打別的等牠出現）
function huntPoolOf(map) {
  const pool = (map && map.monsters) || [];
  const pri = state && state.huntOnly && state.priorityMonsters;
  const f = pri ? pool.filter(m => pri[m.id]) : [];
  return f.some(m => !rareSpawnPct(map, m.id)) ? f : pool;
}
/* 附近沒得打：朝最近、活著、想打的那隻走過去（地圖族群模式）。都還在重生就走回地圖中間等。回傳 true＝這拍有在走 */
function mobFieldSeek(dt) {
  const F = state.mobField;
  const map = currentMap();
  if (!F || !map || F.mapId !== map.id) return false;
  const wx = state.worldX || 0, wy = state.worldY || 0;
  const filt = huntFilterOn(map);
  const onField = {};
  (state.monsters || []).forEach(m => { if (m.fk && m.hp > 0) onField[m.fk] = m; });
  let best = null, bd = Infinity;
  // 挑目標略偏地圖中間：只挑最近的會一路漂到地圖邊，怪只從一側來、排成一排
  F.mobs.forEach(e => {
    if (!e.alive || (filt && !state.priorityMonsters[e.defId])) return;
    if (onField[e.k] && !filt) return;
    const d = Math.hypot(e.x - wx, e.y - wy) + 0.5 * Math.hypot(e.x - F.cx, e.y - F.cy);
    if (d < bd) { bd = d; best = e; }
  });
  let tx, ty;
  if (best) { tx = best.x; ty = best.y; }
  else if (Math.hypot(F.cx - wx, F.cy - wy) > 3) { tx = F.cx; ty = F.cy; }
  else return false;
  const d = Math.hypot(tx - wx, ty - wy);
  if (d < 0.5) return false;
  const ang = Math.atan2(ty - wy, tx - wx);
  state.roamDir = ang;
  playerMoveBy(Math.min(d, dt / PLAYER_WALK_MS), ang);
  return true;
}
/* 只有首領的圖（水晶龍那間、次元裂縫 1）：沒有小怪重生可以擲，改成定時擲一次，
   間隔抓一般地圖打死一隻怪的時間，不會比在別張圖等首領快 */
const BOSS_ONLY_ROLL_MS = 4000;
function tickBossOnlyMap(map) {
  const now = gameNow();
  if (!state.lastSpawnTime) state.lastSpawnTime = now;
  if (state.monsters.length || now - state.lastSpawnTime < BOSS_ONLY_ROLL_MS) return;
  state.lastSpawnTime = now;
  mobFieldRollBoss(map);
}
function spawnMonster() {
  if (typeof bossResultHeld === 'function' && bossResultHeld()) return;   // 首領挑戰的結算表還沒關
  if (state.mapId === TOWER_MAP) return;   // 無盡之塔自己生怪（js/endless_tower.js）
  if (state.bossChallenge || state.bossHunt || state.vDuel || state.gvg || state.dojo || (typeof sqInDojo === 'function' && sqInDojo())) return;   // 攻城中（js/gvg.js）、道館中（js/dojo.js）、挑戰首領中（只有王與小弟）、討伐中（停下來結算）、虛擬對手對戰中不生怪
  const map = currentMap();
  if (state.encounterMode === 'off') {
    state.monsters = [];
    state.monster = null;
    return;
  }
  if (!map.monsters.length && !activeBossLists(map.id).length) {
    state.monsters = [];
    return;
  }
  if (!state.monsters) state.monsters = [];
  if (!state.encounterMode) state.encounterMode = 'melee';
  if (mobFieldOn(map) && !state.travel) { tickMobField(map); state.monster = state.monsters[0] || null; return; }
  if (!map.monsters.length && !state.travel) { tickBossOnlyMap(map); return; }
  if (!state.lastSpawnTime) state.lastSpawnTime = gameNow();

  const maxMonsters = state.maxMonsters || MELEE_MAX_MONSTERS;
  // 近戰模式：0隻時0.5秒補一批、1隻以上時3秒補一批，每批 1~3 隻，場上上限 MELEE_MAX_MONSTERS
  if (state.encounterMode === 'melee') {
    if (state.monsters.length >= maxMonsters) return;
    const now = gameNow();
    // 生怪間隔的四個加速來源都在 spawnDelayMs() 裡（角色分頁顯示的是同一支）
    const delay = spawnDelayMs(state.monsters.length === 0);
    if (now - state.lastSpawnTime < delay) return;
    state.lastSpawnTime = now;
  }
  // 遠攻模式：維持原本邏輯（1隻怪，死後才生下一隻）
  else {
    if (state.monsters.length > 0) return;
  }

  const bossLists = activeBossLists(map.id);      // 已經照兩個開關過濾過（#147）
  /* 近戰模式一次生 1~3 隻（使用者 2026-08-16 指定）。遠攻模式照舊一次一隻。
     批量會被**剩餘空位**夾住，所以場上永遠不超過 maxMonsters。 */
  const room = Math.max(0, maxMonsters - state.monsters.length);
  const batch = state.encounterMode === 'melee'
    ? Math.min(room, 1 + Math.floor(rng() * MELEE_SPAWN_BATCH_MAX))
    : 1;

  /* 首領每批只擲一次（使用者 2026-11-26），中了就當這批的第一隻。
     場上已經有首領（MVP 或迷你王，任何一隻）就不擲（使用者 2026-11-08）。 */
  const bossAlive = state.monsters.some(m => m.hp > 0 && isTrueBoss(m));
  const bossHit = (bossAlive || !batch || (typeof gameUpdateRequired === 'function' && gameUpdateRequired())) ? [] : bossLists.filter(l => rng() * 100 < l.pct);

  for (let i = 0; i < batch; i++) {
    // MVP 帶小弟時會自己把空位填滿，所以每一輪都要重新確認還有沒有位置
    if (state.monsters.length >= maxMonsters) break;
    /* BOSS 抽選（#147）。MVP 與迷你王各擲各的（機率見上方常數）——
       兩邊都中的時候不是各生一隻（一輪只有一個空位），而是從中選一個。
       這樣任一邊單獨開啟時的機率跟以前一模一樣，兩邊都開也不會變成 40%。 */
    let defId;
    const hit = i === 0 ? bossHit : [];
    if (hit.length) {
      const l = hit[Math.floor(rng() * hit.length)];
      defId = l[Math.floor(rng() * l.length)];
      // T51 第 3 期：王不實際打，進入「討伐中」用最佳擊殺時間結算（跟離線同一條規則）
      if (typeof startBossHunt === 'function' && startBossHunt(defId)) return;
    } else {
      defId = pickWeightedMonster(map.monsters);
    }
    const def = MONSTERS[defId];
    if (!def) continue; // 怪物不存在，跳過這一隻
    state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
    const hp = def.hp;
    /* `spawnedAt`（#137）：頭目的擊殺耗時要從這裡量到死。
       量「出現到死」而不是「第一刀到死」是刻意的——中間被雜魚分掉的攻擊、
       喝水停頓、隊友放輔助的空檔，全部算進去才是真實的產出速度，
       而離線結算要的正是那個速度。 */
    const spot = rollMonsterSpot();
    state.monsters.push({ defId, hp, maxHp: hp, id: state.monsterIdCounter, spawnedAt: gameNow(), bx: spot.bx, by: spot.by, sx: spot.sx, sy: spot.sy, d: spot.d, a: spot.a });
    applyDontForgetMe(state.monsters[state.monsters.length - 1]);
    codexRecordSeen(defId);
    // 首領照官方召喚技能帶護衛（迷你王、MVP 都一樣，見 summonBossSlaves）
    if (def.isBoss) {
      logMsg(`⚠️ ${def.icon} ${def.name}（${def.isMvp ? 'MVP' : '迷你王'}）${def.isMvp ? '降臨了' : '出現了'}！`);
      summonBossSlaves(def, state.monsters[state.monsters.length - 1]);
    }
  }
  state.monster = state.monsters[0];
}

/* 首領護衛（召喚小弟）：照官方 NPC_SUMMONSLAVE（js/boss_slaves.js，rAthena mob_skill_db）。
   迷你王與 MVP 都適用；沒有召喚技能的首領就不帶。
   n 隻依序輪流取 mobs（rAthena mob_summonslave：隨機起點、輪流取）。
   不受 maxMonsters／遭遇開關限制（挑戰首領時遠攻模式 maxMonsters 只有 1，以前因此叫不出來），
   只設護衛上限 BOSS_SLAVE_CAP 免得場面爆量。 */
const BOSS_SLAVE_CAP = 10;
function bossSlaveCount(bossMon) {
  return (state.monsters || []).filter(m => m.slaveOf === bossMon.id && m.hp > 0).length;
}
const bossSlaveTable = mon => (typeof BOSS_SLAVES !== 'undefined' && BOSS_SLAVES[bossSrcId(mon.defId)]) || null;
function summonBossSlaves(bossDef, bossMon, entry) {
  const tbl = bossSlaveTable(bossMon);
  const e = entry || (tbl && tbl.spawn);
  if (!e || !e.mobs || !e.mobs.length) return 0;
  const guard = bossRule(bossMon) === 'official';
  const cap = Math.min(guard ? bossGuardCap(!!bossDef.dojo) : BOSS_SLAVE_CAP, bossMon.tw ? TOWER_SLAVES : Infinity);
  const room = cap - bossSlaveCount(bossMon);
  const n = Math.min(e.n, room);
  const start = Math.floor(rng() * e.mobs.length);
  const names = [];
  for (let i = 0; i < n; i++) {
    const raw = e.mobs[(start + i) % e.mobs.length];
    const noLoot = raw[0] === '!';
    const sid = noLoot ? raw.slice(1) : raw;
    const sdef = MONSTERS[sid];
    if (!sdef) continue;
    state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
    const spot = rollMonsterSpot();
    const full = sdef.hp * towerNmHp(bossMon);
    const hp = guard ? Math.min(full, Math.ceil(bossMon.maxHp * BOSS_GUARD_HP_MAX)) : full;
    const m = { defId: sid, hp, maxHp: hp, id: state.monsterIdCounter, spawnedAt: gameNow(), bx: spot.bx, by: spot.by, sx: spot.sx, sy: spot.sy, d: spot.d, a: spot.a, slaveOf: bossMon.id };
    if (bossMon.nm) m.nm = true;
    if (bossMon.ease) m.ease = bossMon.ease;
    if (noLoot || guard || bossDef.dojo) m.noLoot = true;
    if (guard) m.guard = bossDef.dojo ? 'dojo' : 'field';
    state.monsters.push(m);
    applyDontForgetMe(m);
    codexRecordSeen(sid);
    names.push(sdef.icon + sdef.name);
  }
  if (!names.length) return 0;
  const cnt = {};
  names.forEach(x => { cnt[x] = (cnt[x] || 0) + 1; });
  logMsg(`👥 ${bossDef.name} 召喚了護衛：${Object.entries(cnt).map(([k, v]) => v > 1 ? `${k}×${v}` : k).join('、')}！`);
  return names.length;
}
/* official 規則的小兵（2026-12-23 用 tools/sim_field.js、sim_dojo.js 量過）：會一直補，所以不給獎勵（不然能賴在挑戰裡刷）；
   生體實驗室的王會叫出幾百萬血的首領，血量夾在王的 5%，也不各自放紅圈（tickBossFight） */
const BOSS_GUARD_HP_MAX = 0.05, BOSS_GUARD_PER_MEMBER = 2, DOJO_GUARD_ATK = 0.5;
function bossGuardAtkMult(mon) { return mon && mon.guard === 'dojo' ? DOJO_GUARD_ATK : 1; }   // 道館的小兵攻擊減半
// 場上最多：每位隊員 2 隻。野外單人 2 隻的勝場跟舊機制一樣；道館單人有 1 隻就會明顯變難，所以不帶
function bossGuardCap(dojo) { return dojo && !(state.allies || []).length ? 0 : Math.min(BOSS_SLAVE_CAP, BOSS_GUARD_PER_MEMBER * (1 + (state.allies || []).length)); }
const BOSS_RECALL_CD_MAX = 20000, BOSS_CALL_CD_MS = 30000;
/* 拉回小兵（官方 NPC_CALLSLAVE，冷卻 30 秒）：離王超過 3 格的小兵拉到王身邊 */
function callBossSlaves(bossMon, now) {
  if (now - (bossMon._callAt || bossMon.spawnedAt || 0) < BOSS_CALL_CD_MS) return;
  const B = polarXY(bossMon);
  const far = state.monsters.filter(m => m.slaveOf === bossMon.id && m.hp > 0 && Number.isFinite(m.d)
    && Math.hypot(polarXY(m).x - B.x, polarXY(m).y - B.y) > 3);
  if (!far.length) return;
  bossMon._callAt = now;
  far.forEach(m => { const a = rng() * Math.PI * 2; Object.assign(m, xyPolar(B.x + Math.cos(a) * 1.5, B.y + Math.sin(a) * 1.5)); });
  logMsg(`📣 ${MONSTERS[bossMon.defId].name} 把 ${far.length} 隻護衛叫回身邊！`);
}
/* 戰鬥中再召喚（官方 attack/chase 狀態的 slavele／myhpltmaxrate）。每秒判定一次，各條各自冷卻 */
function tickBossSlaveRecall(bossMon, now) {
  const tbl = bossSlaveTable(bossMon);
  if (!tbl || !(bossMon.hp > 0)) return;
  if (now - (bossMon._recallCheck || 0) < 1000) return;
  bossMon._recallCheck = now;
  if (!bossMon._recallAt) bossMon._recallAt = {};
  /* official：出場時沒有冷卻（rAthena mob_spawn 把 skilldelay 設 0），小兵一少就補；
     官方 60 秒以上的冷卻在這裡等不到，最多 BOSS_RECALL_CD_MAX。classic：從出場開始等滿冷卻 */
  const official = bossRule(bossMon) === 'official';
  if (official && tbl.call) callBossSlaves(bossMon, now);
  const def = MONSTERS[bossMon.defId];
  tbl.recall.forEach((e, i) => {
    if (official ? now - (bossMon._recallAt[i] || 0) < Math.min(e.delay, BOSS_RECALL_CD_MAX)
      : now - (bossMon._recallAt[i] || bossMon.spawnedAt || 0) < e.delay) return;
    const ok = e.cond === 'slavele' ? bossSlaveCount(bossMon) <= e.val
      : e.cond === 'hplt' ? bossMon.hp * 100 < bossMon.maxHp * e.val : false;
    if (!ok || rng() * 10000 >= e.rate) return;
    bossMon._recallAt[i] = now;
    summonBossSlaves(def, bossMon, e);
  });
}

// 衝鋒攻擊：額外生成一隻怪
function spawnExtraMonster() {
  const map = currentMap();
  if (state.encounterMode === 'off') return;
  if (!map.monsters.length) return;
  if (!state.monsters) state.monsters = [];
  if (state.monsters.length >= state.maxMonsters) return;
  const defId = pickWeightedMonster(map.monsters);
  const def = MONSTERS[defId];
  if (!def) return;
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const spot = rollMonsterSpot();
  state.monsters.push({ defId, hp: def.hp, maxHp: def.hp, id: state.monsterIdCounter, spawnedAt: gameNow(), bx: spot.bx, by: spot.by, sx: spot.sx, sy: spot.sy, d: spot.d, a: spot.a });
  applyDontForgetMe(state.monsters[state.monsters.length - 1]);
  logMsg(`一隻 ${def.icon} ${def.name} 被衝鋒攻擊召喚了！`);
}

/* 追加傷害段（拳刃附加、二刀連擊）的飄字。
   logMsg 那邊的飄字判斷只認「你…造成 N 點傷害」這種句型，這幾段的訊息格式不同，
   所以抓不到、怪物頭上一直沒有數字。與其去改訊息文字（那條規則很脆），
   在這裡直接叫飄字比較清楚。isCrit 由主攻擊那一次判定帶進來。 */
/* 官方普攻傷害鏈的前半段（傷害公式 C 案）。
   體型修正、屬性倍率、武器浮動這三個只作用在**武器 ATK**上，
   素質 ATK 與熟練度固定加成不吃這些修正，是在最後才加進去的。

   武器浮動改成以 1.0 為中心、擺動幅度依武器等級（±武器等級×5%）。
   官方的浮動是「武器 ATK 上下擺」，等級越高的武器擺得越大；
   以前是不分來源一律 0.85~1.15 乘在總傷害上，跟武器等級無關。

   浮動中心照參考計算機取 `1 + 總STR/200`（2026-08-03 由使用者決定改回計算機版本）。
   這一項單獨就讓整體傷害再 +11%，性質上比較接近「額外的 STR 收益」而不是浮動，
   而且 STR 已經在素質 ATK 賺過一次——這是刻意跟計算機對齊的選擇，不是漏算。
   總 STR 含裝備／卡片／職業加成（`state._totalStr`，在 recomputeDerived 算好）。

   回傳「還沒套 buff／暴擊／卡片增傷／DEF」的基礎傷害。 */
/* 雙持普攻的修練%（rAthena battle_calc_attack_left_right_hands）：整段傷害都乘，不是只乘武器 ATK。
   沒有雙持、或是技能（hand 沒給）＝1。 */
function handPct(hand) {
  if (!state._dualWield || (hand !== 'right' && hand !== 'left')) return 1;
  const v = hand === 'left' ? state.leftHandPct : state.rightHandPct;
  return (v != null ? v : hand === 'left' ? 30 : 50) / 100;
}

/* 怒爆（rAthena SC_SUB_WEAPONPROPERTY）：武器本體＋精煉的 N% 變成火屬性，併入武器 ATK，普攻與物理技能都吃得到。
   不含箭矢、裝備與卡片的 ATK；先乘火屬性倍率，再跟武器 ATK 一起乘浮動、體型、武器屬性 */
function magnumFireAtk(monDef, hand) {
  const b = state.buffs.find(x => x.type === 'magnumfire');
  if (!b) return 0;
  const ammo = usesArrows(getEquipBaseItemId('weapon')) ? getEquippedAmmo() : null;
  const w = hand === 'left' ? (state._offHandAtk || 0) : Math.max(0, (state._mainHandAtk || 0) - ((ammo && ammo.atk) || 0));
  return w * b.flatBonus * getElementMultiplierVsMonster('fire', monDef);
}
function weaponChainDamage(monDef, elemMult, roll, sk, hand) {
  const left = hand === 'left';
  const wId = getEquipBaseItemId(left ? 'shield' : 'weapon');   // 左手的體型、武器等級看左手那把
  const w = wId ? ITEMS[wId] : null;

  /* 技能可以往「武器 ATK」那一桶追加東西（#58 螺旋擊刺的武器重量），
     加在這裡而不是外掛一份固定傷害，是因為官方是把重量算進 ATK——
     所以它會跟武器 ATK 一起吃屬性、體型與武器浮動。 */
  let wpn = state._atkWeapon || 0;
  if (left) wpn += (state._offHandAtk || 0) - (state._mainHandAtk || 0);   // 裝備、卡片的 ATK 兩手都吃
  if (!left && sk && sk.weaponWeightMult && w) {
    const k = Array.isArray(sk.weaponWeightMult) ? sk.weaponWeightMult[0] : sk.weaponWeightMult;
    /* **`ITEMS[*].weight` 存的是官方 item_db 的原始值，那是顯示值的 10 倍**
       （短劍 40＝遊戲內 4.0、騎士長矛 250＝25.0、紅藥水 7＝0.7）。
       官方螺旋擊刺的公式用的是**顯示值**，所以這裡要先除以 10，
       資料那邊才寫得下官方原本的係數 0.8。直接乘原始值會強 10 倍。 */
    wpn += ((w.weight || 0) / 10) * k;
  }
  /* 迴旋盾擊（#66）：官方「傷害會根據盾牌的精煉值和重量而增加」。
     跟上面的武器重量走同一桶、同一個 /10 換算（ITEMS 的 weight 是顯示值的 10 倍）。
     精煉是每階固定值，不吃 /10。 */
  if (!left && sk && (sk.shieldWeightMult || sk.shieldRefineMult)) {
    const shId = getEquipBaseItemId('shield');
    const sh = shId ? ITEMS[shId] : null;
    if (sh) {
      if (sk.shieldWeightMult) wpn += ((sh.weight || 0) / 10) * sk.shieldWeightMult;
      if (sk.shieldRefineMult) wpn += getRefinementLevel('shield') * sk.shieldRefineMult;
    }
  }
  /* 致命塗毒（#59）：官方寫的是「**裝備ATK** ×280~400%」，指的就是武器那一桶，
     不是總 ATK。本作 #12 之後 ATK 早就拆成三桶，所以這個倍率天生對得上 `wpn`。
     乘在這裡而不是跟 `buffMult('atk')` 一起，差別很大：素質 ATK 與熟練度不跟著漲，
     刺客想吃滿這個技能就得去堆武器——官方的意圖正是如此。 */
  wpn += magnumFireAtk(monDef, hand);
  wpn *= buffMult('weaponatk').mult;

  // 破甲短錐那類：敵人後段 DEF 的一半算進卡裝 ATK（跟素質 ATK 同一桶，不吃體型修正）
  const defRatio = state.cardDefRatioAtk && monDef ? (monDef.def || 0) / 2 : 0;
  // 素質 ATK：右手算兩份、左手一份（rAthena statusAtk 在右手 ×2），本作的 _atkStatus 是右手那份
  const nonWpn = (state._atkStatus || 0) * (left ? 0.5 : 1) + (state._atkMastery || 0) + defRatio;

  const wLv = w ? (typeof getRefineWeaponLv === 'function' ? getRefineWeaponLv(w) : (w.weaponLv || 1)) : 1;

  const mid = 1 + (state._totalStr || 0) / 200;
  const swing = wLv * 0.05;
  // roll：true=鎖最大值（武器值最大化 buff）、'mid'=取中間值（產出估算用，不要隨機）、其餘=正常浮動
  const variance = roll === true ? (mid + swing)
    : roll === 'mid' ? mid
    : (mid - swing + rng() * swing * 2);

  // 螺旋擊刺那類「無視體型修正」的技能（#58）：只拿掉懲罰，加成照留，跟卡片的 ignoreSizePenalty 同一條規則
  const sizeRaw = getSizeMultiplier(monDef, wId);
  const sizeMult = (sk && sk.ignoreSize) ? Math.max(1, sizeRaw) : sizeRaw;
  /* ATK 類 buff（凶砍、神威祈福、狂怒之槍）搬到這裡（#58）。

     以前只寫在 playerAttack() 裡，所以那幾個 buff **只加強普通攻擊、對技能完全沒作用**。
     官方那類 buff 加的是 ATK 本身，物理技能的傷害公式吃的也是 ATK，兩邊都該吃到。
     做狂怒之槍（ATK×2）時撞到——領主騎士的傷害大半來自技能，不修的話這個技能等於半殘。
     放在這條鏈的最後、跟 playerAtkMult() 同一層，所以普攻與技能自動一致。 */
  /* 高階拳刃修練（#59）：官方是「以拳刃攻擊時**物理傷害**+12~20%」——
     傷害%而不是 ATK 固定值，所以乘在整條鏈的最後，普攻與物理技能都吃得到。
     武器條件在 recomputeDerived 就判掉了（沒拿拳刃時 physDmgPct 是 0）。 */
  const physPct = 1 + (state.physDmgPct || 0) / 100;
  // 詛咒 −25% 與挑釁 ±N%，整包 ATK 都吃
  return (wpn * variance * sizeMult * elemMult + nonWpn) * playerAtkMult() * buffMult('atk').mult * physPct * handPct(hand);
}

/* 技能傷害的基底，跟普通攻擊走同一條官方鏈。

   以前技能是 `state.atk × 技能倍率 × 屬性 × 體型`——等於整包 ATK（含素質 ATK 與熟練度）
   都被體型／屬性修正一起乘。#12 只改了普通攻擊，所以同一個角色身上跑著兩套規則：
   普攻的體型懲罰只吃武器 ATK，技能卻吃全部。素質 ATK 佔比越高的職業偏差越大。

   物理技能改成 weaponChainDamage()（體型／屬性／武器浮動只作用在武器 ATK），
   技能倍率乘在整條鏈之後——官方就是這個順序。
   魔法技能沒有武器浮動也不吃體型，維持 MATK × 屬性。

   呼叫端要注意：改用本函式之後就不可以再自己乘一次 elemMult 或 getSizeMultiplier()。 */
function skillBaseDamage(useMag, monDef, elemMult, sk) {
  /* 龍知識（#71）：官方把物理與魔法分成兩欄（ATK +4~20% / MATK +2~10%）。
     物理那半走 `cardRaceDmgBonus.dragon`（cardTargetDmgMult 本來就在讀），
     魔法那半沒有現成的桶，掛在這裡——這是全專案唯一一個「知道自己在算魔法、
     手上又有 monDef」的地方，放別處都得再開一條平行的管線。 */
  if (useMag) {
    const dragon = (state.dragonMatkPct && monDef && monDef.race === 'dragon') ? state.dragonMatkPct : 0;
    // 裝備的魔法對種族／體型增傷（rAthena bMagicAddRace／bMagicAddSize，T16），只算魔法
    const race = monDef && monDef.race ? getCardBonus('magicRaceDmg_' + monDef.race) : 0;
    const size = monDef && monDef.size ? getCardBonus('magicSizeDmg_' + monDef.size) : 0;
    // 對目標屬性的魔法增傷（rAthena bMagicAddEle，magicTargetEleDmg_<怪的屬性>）
    const tEle = getCardBonus('magicTargetEleDmg_' + ((monDef && monDef.element) || 'none'));
    // 魔法省悟（咒術士）：魔法傷害一律取最大值
    const matk = state.buffs.some(b => b.type === 'matkmax') ? (state.matkMax || state.matk) : state.matk;
    // 無限哼唱聲（宮廷樂師／浪姬舞者）：所有屬性魔法傷害 +%
    return matk * elemMult * (1 + dragon / 100) * (1 + race / 100) * (1 + size / 100) * (1 + tEle / 100) * buffMult('magicdmg').mult;
  }
  return weaponChainDamage(monDef, elemMult, state.buffs.some(b => b.type === 'maxroll'), sk);
}

/* monId：這一段打的是哪一隻。不帶的話飄字落在「目前的目標」——主目標剛被打死時，
   那是下一隻怪，看起來像二刀連擊打到第二隻、射程變長（使用者 2026-11-09 回報） */
function showExtraHitFloat(dmg, isCrit, monId) {
  if (monId != null && typeof showDamageFloatAt === 'function') showDamageFloatAt(monId, '-' + dmg, isCrit ? 'crit' : 'normal');
  else if (typeof showDamageFloat === 'function') showDamageFloat('-' + dmg, isCrit ? 'crit' : 'normal');
  if (typeof triggerMonsterHit === 'function') triggerMonsterHit(!!isCrit);
}

/* 一次普攻打出第二段時的命中音（拳刃附加傷害、二刀連擊）。

   **延後 0.1~0.3 秒**再放：兩段是同一個 tick 結算的，聲音疊在一起聽起來
   只是「一下比較大聲」而且很吵，錯開才聽得出來是兩下（使用者 2026-08-15 反映）。
   延遲取隨機值，連續攻擊時才不會變成整齊的雙拍。
   換身中（隊友在打）不出聲，比照 playAttackAnim 的處理。 */
const EXTRA_HIT_SFX_MIN_MS = 100, EXTRA_HIT_SFX_MAX_MS = 300;
function playExtraHitSound(isCrit) {
  if (typeof playHitSound !== 'function') return;
  const acting = _allyActing;   // setTimeout 跑到時早就換回來了，音量要當下決定
  const delay = EXTRA_HIT_SFX_MIN_MS + rng() * (EXTRA_HIT_SFX_MAX_MS - EXTRA_HIT_SFX_MIN_MS);
  setTimeout(() => {
    const prev = _allyActing;
    _allyActing = acting;       // 借旗標讓 playSfx 走隊友的音量
    try { playHitSound(isCrit); } catch (e) { /* 音效失敗不影響戰鬥 */ }
    _allyActing = prev;
  }, delay);
}

/* 回傳「這一擊有沒有真的打出去」。隊友的立繪動畫要看這個——
   第一版在呼叫前就把 `_swingAt` 蓋上去，弓箭手沒箭時只是揮空氣，
   畫面上照樣播攻擊動作但戰鬥訊息一行都沒有（使用者 2026-08-15 回報的正是這個）。 */
/* T1：普攻動畫播完才結算傷害（以前揮擊一開始就扣血，怪常在動畫打到前就倒了）。
   揮擊開始先播動畫、記下目標，到點（下一個 tick 檢查）才跑 playerAttack()。
   長度由畫面給（attackSwingMs，跟動畫同一套算法）；沒有畫面（測試、harness）用攻擊間隔與 SWING_HIT_MS 取小。
   只管玩家的即時普攻：隊友（allySwingTick 每拍）、離線結算仍直接 playerAttack()。
   不存進 state：存檔不必帶，讀檔後落空即可。 */
const SWING_HIT_MS = 400;
let _pendingSwing = null;   // { at, tgt }
let _swingResolving = false;
/* 目前這一下是什麼攻擊：'melee' 普攻、'skill' 物理技能、'magic' 魔法技能、null 其他（地面技能、持續傷害）。
   攻城戰雙世界用：傷害打到代理怪時，換回挨打那邊算減免要知道是不是魔法（js/actor_battle.js） */
let _hitKind = null;
/* 這一下是哪個技能（顯示名稱；普攻、持續傷害是 null）：攻城戰鬥統計記「被什麼打倒」用（js/actor_battle.js） */
let _hitWhat = null;
let _hitSkillId = null;   // 同上，技能 id：攻城判斷這一下是不是遠距離（js/actor_battle.js actorHitRanged）
/* 補血統計範圍：攻城中，fn 裡每個人回了多少血，記給施放者（'skill'）或喝的人自己（'potion'）。沒在攻城就直接跑 */
/* 持續傷害（中毒、出血）的來源：掛上去那一刻是誰、用哪一招。跳血時才記得到施放者頭上（攻城統計，js/actor_battle.js）。
   存在 WeakMap：不進存檔、不會循環參照。_dotSrc.get(目標) = { 異常: { who, what } } */
const _dotSrc = new WeakMap();
let _hitSrc = null;   // 這一下記給誰（持續傷害跳血、異常轉移時設）；null＝看目前行動的人
const AIL_DOT_NAME = { poison: '中毒', bleed: '出血' };
function noteDotSrc(tgt, type, src) {
  if (!tgt || !AIL_DOT_NAME[type]) return;
  const m = _dotSrc.get(tgt) || {};
  m[type] = src || { who: _allyActing || state, what: AIL_DOT_NAME[type] + (_hitKind !== 'melee' && _hitWhat ? `（${_hitWhat}）` : '') };
  _dotSrc.set(tgt, m);
}
const dotSrcOf = (tgt, type) => (tgt && (_dotSrc.get(tgt) || {})[type]) || null;
function withHitSrc(src, fn) {
  const prev = _hitSrc;
  _hitSrc = src || null;
  try { return fn(); } finally { _hitSrc = prev; }
}
function healStatScope(mode, fn) { return typeof actorStatHeal === 'function' ? actorStatHeal(mode, fn) : fn(); }
/* 目標在普攻距離內才打（2026-11-12）：以前揮擊開始與打中都不看距離，近身那隻一死，
   下一下就打到新目標，不管它在幾格外（實測 80 下有 40 下打到 8 格外）。
   沒有位置的（離線結算抽樣）不擋。 */
function targetInAttackRange(tgt) {
  return !!tgt && (!Number.isFinite(tgt.d) || tgt.d <= Math.min(playerAttackRange(), viewCapVs(tgt)) + DIST_EPS);
}
function startPlayerSwing(now, interval) {
  if (_pendingSwing) resolvePlayerSwing();   // 高攻速補拍：上一下還沒到點就輪到下一下，先結算，DPS 不掉
  const tgt = state.monsters[0];
  if (!tgt || !targetInAttackRange(tgt)) return;
  const ms = typeof attackSwingMs === 'function' ? attackSwingMs(interval) : Math.min(interval, SWING_HIT_MS);
  if (!(ms > 0)) { playerAttack(); return; }
  if (typeof playAttackAnim === 'function') playAttackAnim();
  if (typeof playArrowShot === 'function') playArrowShot(tgt, ms);   // 拿弓：揮擊最後 0.2 秒箭飛到目標
  _pendingSwing = { at: now + ms, tgt };
}
function resolvePlayerSwing() {
  const sw = _pendingSwing;
  _pendingSwing = null;
  if (!sw || state.monsters[0] !== sw.tgt || !targetInAttackRange(sw.tgt)) return;   // 目標已死、換了或被打出範圍：這下落空
  _swingResolving = true;
  try { playerAttack(); } finally { _swingResolving = false; }
}
function tickPendingSwing(now) {
  if (!_pendingSwing) return;
  if (state.casting || playerImmobile()) { _pendingSwing = null; return; }   // 被定住或開始詠唱：揮擊作廢
  if (now >= _pendingSwing.at) resolvePlayerSwing();
}
function playerAttack() {
  // playerAttack 有十幾個 return 點，包一層才不用逐一改成 return true
  const prevKind = _hitKind, prevWhat = _hitWhat;
  const prevSkill = _hitSkillId;
  _hitKind = 'melee'; _hitWhat = null; _hitSkillId = null;
  try { return playerAttackInner() !== false; } finally { _hitKind = prevKind; _hitWhat = prevWhat; _hitSkillId = prevSkill; }
}
function playerAttackInner() {
  if (!state.monsters || state.monsters.length === 0) return false;
  // 弓沒箭就打不出去（先擋在最前面，音效動畫都不放）
  if (needsAmmo() && !consumeAmmo()) {
    if (!state._noAmmoWarned) {
      logMsg('🏹 沒有箭矢，無法用弓攻擊！請到裝備分頁裝上箭矢，或去商店購買。');
      state._noAmmoWarned = true;
    }
    return false;
  }
  state._noAmmoWarned = false;
  /* 紙妖卡片：每次攻擊 SP ±N（官方寫的是消耗 1，所以資料是負值）。
     算在**揮擊**上不是命中上——官方是攻擊動作就扣，被閃過照樣扣。
     SP 不足時只是扣不到 0 以下，不會擋住攻擊。 */
  if (state.cardSpOnAttack) {
    state.sp = Math.max(0, Math.min(state.maxSp, state.sp + state.cardSpOnAttack));
  }
  /* 攻擊動畫（音效分兩種：被閃過放揮空、打中放命中，各自在下面觸發）。
     **動畫換身中不播**——隊友也是走這支 playerAttack()，不擋的話隊友每揮一下
     都會讓玩家的立繪播一次攻擊動作。音效則照播，音量走 allySfxVolume()。 */
  if (!_allyActing && !_swingResolving && typeof playAttackAnim === 'function') playAttackAnim();   // 揮擊開始時已播過（T1）
  const target = state.monsters[0]; // 攻擊第一隻怪物
  const monDef = MONSTERS[target.defId];
  // 官方RO規則：普通攻擊一律使用物理ATK（不看職業），只有主動施放的技能才會用MATK
  // 之前用 job.matkMod > job.atkMod 判斷，導致法師/巫師/服事/祭司的普通攻擊誤用MATK計算

  // Calculate effective crit rate with buff
  const critBuff = buffMult('crit');
  // 卡片對特定種族的 CRI 加點（玩具士兵對動物+7 那一類），只在打到該種族時才算
  let raceCrit = (monDef.race && state.cardRaceCrit && state.cardRaceCrit[monDef.race]) || 0;
  // 茅膏菜卡片：遠程攻擊時 CRI+15，本作以裝弓為準
  if (state.cardRangedCritRate && isBowWeapon(getEquipBaseItemId('weapon'))) raceCrit += state.cardRangedCritRate;
  const effectiveCritRate = Math.min(100, state.critRate * critBuff.mult + critBuff.flatBonus + raceCrit);
  const isCrit = rng() * 100 < effectiveCritRate;
  if (!isCrit) {
    const hitPct = hitChancePctVsMonster(effectiveHitWithBuff(), monDef, target, true);
    if (rng() * 100 > hitPct) {
      logMsg(`你的攻擊被 ${monDef.name} 閃避了！`);
      // 揮空音效
      if (typeof playAttackSound === 'function') playAttackSound();
      // 攻擊 MISS 飄字：比照正版打在被打的怪頭上（使用者 2026-11-23）
      floatMissOn(target);
      return;
    }
  }

  /* ---- 官方傷害鏈（C 案）----
     以前是「總 ATK 一路乘上體型、屬性、浮動」，但官方那三個修正**只作用在武器 ATK**上，
     素質 ATK 與熟練度加成是在那之後才加進去的。差別在素質 ATK 約佔總 ATK 四成，
     舊寫法等於讓那四成也一起吃體型懲罰與屬性被剋的懲罰。 */
  const atkWeaponId = getEquipBaseItemId('weapon');
  const weapon = atkWeaponId ? ITEMS[atkWeaponId] : null;

  // 屬性相剋：武器屬性 vs 怪物屬性（弓由箭矢決定）
  let atkElement = (weapon && weapon.element) ? weapon.element : (state.cardAtkElement || 'none');
  if (usesArrows(atkWeaponId)) {
    const ammo = getEquippedAmmo();
    if (ammo && ammo.element) atkElement = ammo.element;
  }
  const offId = state._dualWield ? getEquipBaseItemId('shield') : null;
  let leftElement = (offId && ITEMS[offId] && ITEMS[offId].element) || state.cardAtkElement || 'none';   // 左手看左手那把的屬性
  if (state.buffs.some(b => b.type === 'holyweapon')) atkElement = leftElement = 'holy';
  /* 賢者的屬性附加與肯貝特武器附魔（#71）：兩者推的是同一種 buff，
     所以這裡一條就夠。放在聖屬武器之後——後上的屬性覆蓋先上的。 */
  const eleWeapon = state.buffs.find(b => b.type === 'eleweapon' && b.element);
  if (eleWeapon) atkElement = leftElement = eleWeapon.element;
  const elemMult = getElementMultiplierVsMonster(atkElement, monDef, target);
  const fist = thirdSpellFist(target, monDef);   // 魔力拳（妖術師）：這一下的傷害換成箭術
  if (elemMult !== 1 && !fist) {
    const pctStr = Math.round(elemMult * 100);
    const tag = elemMult > 1 ? '💚 屬性克制！' : (elemMult < 1 && elemMult > 0 ? '💜 屬性被克…' : (elemMult === 0 ? '🚫 屬性免疫！' : ''));
    if (tag) logMsg(`${tag} ${ELEMENT_NAMES[atkElement]}攻 → ${ELEMENT_NAMES[monDef.element || 'none']}防 (${pctStr}%)`);
    if (typeof showElementFloat === 'function') showElementFloat(target.id, atkElement, elemMult);
  }

  const hasMaxRoll = state.buffs.some(b => b.type === 'maxroll');
  // ATK 類 buff 已經在 weaponChainDamage() 裡套過了（#58），這裡不能再乘一次
  let raw = weaponChainDamage(monDef, elemMult, hasMaxRoll, null, 'right');

  // 狂暴狀態：HP < 25% 時 ATK +32%
  if (state.hasBerserk && state.hp < state.maxHp * 0.25) {
    raw *= 1.32;
  }
  // 暴擊 1.5 倍，卡片的「暴擊時傷害增加N%」再乘上去（紙妖、無顱武士那類）
  if (isCrit) raw *= 1.5 * (1 + (state.cardCritDmgPct || 0) / 100);
  // 遠／近距離物理傷害加成：官方看攻擊距離，本作以弓為遠距離
  raw *= rangeDmgMult(atkWeaponId);

  // 天使之怒被動：冷卻好時下一次攻擊必定雙倍傷害
  if (state.hasAngelusProc && gameNow() >= (state.angelusReadyAt || 0)) {
    raw *= 2;
    state.angelusReadyAt = gameNow() + (state.angelusCooldownSec || 10) * 1000;
    logMsg('😠 天使之怒發動！本次傷害雙倍！', 'skill');   // 被動 → 技能欄（#100）
  }

  // 卡片增傷：對特定屬性/種族/體型的怪物額外增傷
  raw *= cardTargetDmgMult(monDef);
  // 屬性別的傷害 buff（致命塗毒的毒傷害 ×2）
  raw *= elementDmgMult(atkElement);
  // 異常狀態：睡眠中的目標受到的傷害增加（官方規則）
  raw *= ailDmgTakenMult(target);
  raw *= thirdNextAttackMult();   // 強化衝擊（皇家禁衛隊）：下一次普攻
  if (typeof runeNormalAttackMult === 'function') raw *= runeNormalAttackMult();   // 巨人成長、粉碎打擊（js/runes.js）
  raw *= thirdFearBreezeHits();   // 微風恐懼（遊俠）：弓普攻多打幾下

  // Apply monster debuff (provoke reduces defense)
  // 異常狀態對防禦的修正（石化 +25%、中毒 −25%）跟破防 debuff 疊乘
  const ailDef = ailDefMult(target);
  /* 破防類減益（挑釁的 debuffDef、流氓的卸除盾牌／鎧甲）走 monDebuffDef()，
     跟技能那條路（defOf）共用同一支，兩邊看到的防禦值才會一致。 */
  const dcut = monDebuffDef(target);
  /* 無視物防（#136）。**普攻這條路以前完全沒吃到**：`physDefIgnorePct()` 只長在
     `defOf()` 裡，而 defOf 只有技能傷害在走，普攻是在這裡自己算防禦值的。
     結果是 #127 接上的那一整批「無視○○系防禦力」的武器、以及達納托斯卡片的
     「無視所有種族的防禦力」，對**普通攻擊一點作用都沒有**——而那批東西的
     定位全都是普攻流。實測達納托斯卡片對 DEF 314 的怪只有 1.07 倍，補上之後才對得起說明。 */
  const dig = Math.max(0, 1 - physDefIgnorePct(monDef) / 100);
  let monDefVal = Math.round(monDef.def * ailDef * dcut * dig);
  const softBase = (monDef.defSoft || 0) * ailDef * dcut * dig;
  // 修練%是減完防禦才乘，raw 已經先乘了，軟防要跟著乘才等值
  let monSoftVal = Math.round(softBase * handPct('right'));

  // 官方暴擊無視 DEF（也無視閃避）。以前暴擊照常吃減傷，等於只剩 1.5 倍那半邊效果，
  // 對高 DEF 的怪打起來跟普通攻擊差不了多少
  let dmg = fist ? fist.dmg
    : (isCrit ? Math.max(1, Math.round(raw)) : mitigateDamage(raw, monDefVal, monSoftVal)) + raceFlatBonus(monDef)
      + thirdNormalFlat(monDef);   // 魔力劍（盧恩騎士）
  if (isCrit && !fist) noteDealtDamage(dmg);

  /* 怪物身上的增益（#36）：自動防禦擋下整下、防禦型增益減傷、反射盾把傷害彈回來。
     只有近距離攻擊會被反射（官方 CR_REFLECTSHIELD 就是這樣）。 */
  // 隱匿中的怪打不到
  if (monBuff(target, 'hide') > 0) {
    logMsg(`👻 ${monDef.name} 躲起來了，打不到！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('MISS', 'miss');
    return;
  }
  // 光之障壁（怪物的 AL_PNEUMA）：遠距離普攻整下擋掉
  if (monBuff(target, 'pneuma') > 0 && playerAttackRange() >= RANGED_ATTACK_CELLS) {
    logMsg(`✨ ${monDef.name} 的光之障壁擋下了你的遠距離攻擊！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('MISS', 'miss');
    return;
  }
  const absorb = monsterAbsorb(target, dmg, !isBowWeapon(atkWeaponId));
  if (absorb.blocked) {
    logMsg(`🛡️ ${monDef.name} 擋下了你的攻擊！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('GUARD', 'miss');
    return;
  }
  dmg = absorb.dmg;
  noteMonsterDamage(target, dmg);
  target.hp -= dmg;
  state._lastNormalDmg = dmg;   // 吸血植物（基因學者）用
  if (fist) logMsg(`你的魔力拳（${fist.name}）對 ${monDef.name} 造成 ${dmg} 點傷害`);
  else logMsg(`你對 ${monDef.name} 造成 ${dmg} 點傷害${isCrit ? '（暴擊！無視閃避與防禦）' : ''}`);
  if (absorb.reflect > 0) takeReflectDamage(monDef, absorb.reflect);
  applyCardLeech(dmg);
  ailBreakOnDamage(target, monDef);   // 睡眠被打就醒
  /* 被動觸發的那一整排（#100）：訊息一律進**技能欄**（中間那格）。
     使用者指定「被動技能造成傷害顯示在中間視窗，左邊剔除」——左邊留給普攻本身
     與怪物的攻擊，被動的追擊、連段、偷錢、卸除全部搬到中間。
     被動打死怪時的擊殺與經驗訊息也跟著進技能欄，跟主動技能打死怪的行為一致
     （`castSkill()` 本來就整支包在 skill 欄裡）。 */
  state._lastDmgMagic = false;
  withLogLane('skill', () => {
    tryCardAilments('attack', target);
    tryAutoSpells('attack', target);
    tryPassiveProcs('attack', target);
    tryAttackBuffs('attack', target);
    tryAutoBonus('attack');
    tryComa(target, monDef);
    // 對某種族攻擊時回 SP（rAthena bSPDrainValueRace）
    { const v = monDef && monDef.race ? getCardBonus('spOnAttackRace_' + monDef.race) : 0;
      if (v) state.sp = Math.max(0, Math.min(state.maxSp, state.sp + v)); }
    tryOnAttackStrikes(target, monDef);  // 傷害增壓／巧打（#58）
    tryEdpProc(target);                  // 致命塗毒（#59）：目標中毒時才觸發
    tryMeltdown(target, monDef);         // 野蠻凶砍（#60）：削弱目標的攻防
    tryPriestProcs(target, monDef);      // 祭司（#95）：沉默之術
    tryPhysAoeStrikes(monDef);           // 黑暗瞬間（#59）：物理範圍追擊
    tryMagicCrasher(target, monDef);     // 魔擊術（#63）：MATK 傷害走物理防禦
    tryGanbantein();                     // 咖般塔音（#63）：帶著兩種礦石時全場暈眩
    trySongProcs(target, monDef);        // 詩人／舞孃（#68）：冷笑話、驚聲尖叫、不諧和音…
    tryRogueProcs(target, monDef);       // 流氓（#69）：偷錢、卸除四連、潛擊、脅持、緊密的約束
    tryMonkProcs(target, monDef);        // 武僧（#70）：吸氣、真劍百破道、浸透勁、彈指神通、發勁
    tryMonkCombo(target, monDef);        // 武僧（#70）：六合拳 → 連環全身掌 → 猛龍誇強 → 阿修羅霸凰拳
    trySuraProcs(target, monDef);        // 修羅：雙龍腳 → 大纏崩墜、點穴-球
    thirdAttackProcs(target, monDef);    // 三轉（不限近戰）：座狼自動狼突擊
    if (typeof runeAttackProcs === 'function') runeAttackProcs(target);   // 力量分享：觸發風暴衝擊
    trySageProcs(target, monDef);        // 賢者（#71）：自動念咒、念咒拆除、魔法效果解除、隨機技能、元素更換
    tryPaladinProcs(target, monDef);     // 聖殿十字軍（#74）：捨命攻擊的自傷追擊
    tryProfessorProcs(target, monDef);   // 智者（#76）：薄霧牆、心神互換、精神耗弱術、精神撼動
    tryTarotCard(target, monDef);        // 搞笑藝人／冷豔舞姬（#77）：命運的塔羅牌
    tryChampionProcs(target, monDef);    // 武術宗師（#79）：狂蓄氣、猛虎硬派山 → 伏虎拳 → 氣絕崩擊
  });
  tryCardSplashProc(dmg, target);      // 巴風特卡片（#136）：普攻打全場
  // 命中音效（暴擊改放 Critical.ogg）。隊友也會出聲，音量走 allySfxVolume()
  if (typeof playHitSound === 'function') playHitSound(isCrit);

  if (target.hp <= 0) {
    killMonster(monDef, target);
    return;
  }

  // 拳刃：普攻命中後附加一段傷害（本作 21%），獨立跳字、獨立放命中音效。
  // 暴擊與否跟著主攻擊那一次判定走（官方一次普攻只擲一次暴擊），
  // 所以 raw 裡已經含 ×1.5，這裡只要讓飄字與音效也用暴擊那一套。
  if (state._katarEquipped && !fist) {
    const katarDmg = mitigateDamage(raw * (KATAR_BONUS_DMG_PCT / 100), monDefVal, monSoftVal);
    noteMonsterDamage(target, katarDmg);
    target.hp -= katarDmg;
    logMsg(`🗡️ 拳刃附加了 ${katarDmg} 點傷害！${isCrit ? '（暴擊）' : ''}`);
    showExtraHitFloat(katarDmg, isCrit, target.id);
    playExtraHitSound(isCrit);
    if (target.hp <= 0) {
      killMonster(monDef, target);
      return;
    }
  }

  /* 二刀連擊：技能版官方限定短劍才會觸發（拿拳刃／劍都不會動）。
     黑蛇卡片給的那份不受武器限制——那張卡本來就是給拿不了短劍的職業用的，
     而且卡片說明寫「習得二刀連擊後依技能等級決定機率」，所以兩者取等級高的那個。 */
  const daSkillLv = state.learnedSkills['tf_double'] || 0;
  const daFromCard = !!state.hasSideWinderDoubleAttack;
  const daByWeapon = daSkillLv > 0 && isDaggerWeapon(atkWeaponId);
  const daLv = Math.max(daSkillLv, daFromCard ? 1 : 0);
  if (daLv > 0 && (daFromCard || daByWeapon)) {
    // 只靠卡片觸發時玩家可能根本不是盜賊系，findSkillById() 查不到，要直接翻技能表
    const daSkill = findSkillById('tf_double') || JOB_TREE.thief.skills.find(s => s.id === 'tf_double');
    const daChance = daSkill && daSkill.doubleAttackChance ? daSkill.doubleAttackChance[daLv - 1] : 7;
    if (rng() * 100 < daChance) {
      const daMult = daSkill && daSkill.mult ? daSkill.mult[daLv - 1] : 1.0;
      const daRaw = raw * daMult;
      /* 暴擊與二刀連擊同一擲。第一段已經把 ×1.5 乘進 raw，
         第二段以前仍走 mitigateDamage，高防怪物會把暴擊吃掉。
         暴擊時第二段跟第一段一樣無視防禦。 */
      const daDmg = fist ? fist.dmg   // 魔力拳：二刀第二段也是箭術傷害（rAthena DAMAGE_DIV_FIX）
        : isCrit ? Math.max(1, Math.round(daRaw)) : mitigateDamage(daRaw, monDefVal, monSoftVal);
      if (isCrit || fist) noteDealtDamage(daDmg);
      noteMonsterDamage(target, daDmg);
      target.hp -= daDmg;
      logMsg(`⚔️ 二刀連擊！對 ${monDef.name} 造成 ${daDmg} 點傷害！${isCrit ? '（暴擊）' : ''}`);
      showExtraHitFloat(daDmg, isCrit, target.id);
      playExtraHitSound(isCrit);
      if (typeof showComboTotal === 'function') showComboTotal(target.id, dmg + daDmg);
      if (target.hp <= 0) {
        killMonster(monDef, target);
      }
    }
  }

  /* 左手是另一段普攻，不吃二刀連擊（二刀只加倍上面的右手 raw）。暴擊跟右手同一擲（rAthena 左手也吃暴擊加成） */
  if (state._dualWield && (state._offHandAtk || 0) > 0 && target.hp > 0 && state.monsters.includes(target)) {
    let leftRaw = weaponChainDamage(monDef, getElementMultiplierVsMonster(leftElement, monDef, target), hasMaxRoll, null, 'left');
    if (state.hasBerserk && state.hp < state.maxHp * 0.25) leftRaw *= 1.32;
    if (isCrit) leftRaw *= 1.5 * (1 + (state.cardCritDmgPct || 0) / 100);
    leftRaw *= rangeDmgMult(atkWeaponId);
    leftRaw *= cardTargetDmgMult(monDef);   // 左右手武器卡相加、兩手都吃（台服，使用者 2026-12-27；rAthena 左手那一擊不吃）
    leftRaw *= elementDmgMult(leftElement);
    leftRaw *= ailDmgTakenMult(target);
    const leftDmg = isCrit ? Math.max(1, Math.round(leftRaw)) : mitigateDamage(leftRaw, monDefVal, Math.round(softBase * handPct('left')));
    if (isCrit) noteDealtDamage(leftDmg);
    noteMonsterDamage(target, leftDmg);
    target.hp -= leftDmg;
    logMsg(`🗡️ 左手攻擊對 ${monDef.name} 造成 ${leftDmg} 點傷害！${isCrit ? '（暴擊）' : ''}`);
    const leftShown = leftDmg;
    const leftCrit = isCrit;
    const leftId = target.id;
    setTimeout(() => {
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(leftId, '-' + leftShown, leftCrit ? 'crit' : 'normal');
      else showExtraHitFloat(leftShown, leftCrit, target.id);
      playExtraHitSound(leftCrit);
    }, 240);
    if (target.hp <= 0) killMonster(monDef, target);
  }

  // 噴砂被動：攻擊時機率使敵人命中下降
  if (state.hasSandmanProc && state.monsters.includes(target) && rng() * 100 < state.sandmanProcChance) {
    target.debuffHit = state.sandmanHitDebuff;
    target.debuffHitEnd = gameNow() + state.sandmanDebuffDuration * 1000;
    logMsg(`💨 噴砂發動！${monDef.name} 的命中下降了！`);
  }

  // 大地之擊被動：裝備斧頭或鈍器攻擊時機率使敵人暈眩
  if (state.hasHammerfallProc && state.monsters.includes(target)) {
    // 原本靠 weaponType==='mace' 或名字有「斧」來認，會漏掉分類正確但名字沒斧字的武器；
    // 現在統一走 weaponCat 的分類表
    if (weaponReqMet('axemace')) {
      if (rng() * 100 < state.hammerfallSingleChance) {
        applyStun(target, state.hammerfallStunSec, true);
        logMsg(`💥 大地之擊發動！${monDef.name} 暈眩了！`);
      }
      if (rng() * 100 < state.hammerfallAoeChance) {
        state.monsters.forEach(m => applyStun(m, state.hammerfallStunSec, true));
        logMsg(`💥 大地之擊（全體）發動！所有敵人都暈眩了！`);
      }
    }
  }

  // 火柱攻擊被動：普攻時機率觸發範圍魔法傷害
  tryOnAttackAoeProc();

  // 塗毒：武器沾毒生效中，攻擊時機率使敵人中毒
  const ewLv = state.learnedSkills['as_enchantpoison'] || 0;
  if (ewLv > 0 && state.monsters.includes(target) && state.buffs.some(b => b.skillId === 'as_enchantpoison')) {
    const ewSkill = findSkillById('as_enchantpoison');
    const ewChance = lvArr(ewSkill.procChance, ewLv) || 20;
    if (rng() * 100 < ewChance) {
      const ewDmgPct = ewSkill.mult[ewLv - 1];
      applyPoisonDot(target, monDef, state.atk * ewDmgPct);
      logMsg(`☠️ 塗毒發動！${monDef.name} 中毒了！`);
    }
  }

  // 病毒散播被動：攻擊已中毒的敵人時，讓場上所有敵人一起中毒（10秒冷卻）
  if (state.hasVenomdustProc && target.poisonDotEnd && gameNow() >= (state.venomdustReadyAt || 0)) {
    state.venomdustReadyAt = gameNow() + state.venomdustCooldownSec * 1000;
    logMsg(`🦠 病毒散播發動！全場敵人陷入中毒！`);
    state.monsters.forEach(mon => {
      const mDef = MONSTERS[mon.defId];
      applyPoisonDot(mon, mDef, state.atk * state.venomdustDmgPct);
    });
  }

  // 毒性感染被動：攻擊已中毒的敵人時機率引爆全體（10秒冷卻）
  if (state.hasVenominfusionProc && target.poisonDotEnd && gameNow() >= (state.venominfusionReadyAt || 0) && rng() * 100 < state.venominfusionProcChance) {
    state.venominfusionReadyAt = gameNow() + state.venominfusionCooldownSec * 1000;
    venomSplash(state.venominfusionDmgMult);
  }

  // 獵人陷阱被動：攻擊時各陷阱獨立判定觸發
  if (state.monsters.includes(target)) {
    tryTrapProcs(target, monDef);
  }

  // 閃電衝擊被動：拿弓普攻時 (LUK/3)% 額外觸發一次獵鷹單體攻擊（rAthena）。要有租獵鷹才會（使用者 2026-12-08）
  const bbLv = state.falconRent && isBowWeapon(getEquipBaseItemId('weapon')) ? (state.learnedSkills['ht_blitzbeat'] || 0) : 0;
  if (bbLv > 0 && state.monsters.includes(target)) {
    if (rng() * 1000 < Math.floor(thirdStat('luk') * 10 / 3) + 2) {
      const bbSkill = findSkillById('ht_blitzbeat');
      const bbElemMult = getElementMultiplierVsMonster(bbSkill.element || 'none', monDef, target);
      // 段數：min(學到的等級, (Job Lv + 9) / 10)，遊俠固定最多 5；等級與段數同一個值
      const bbHits = Math.max(1, Math.min(bbLv, state.jobId === 'ranger' ? 5 : Math.floor(((state.jobLevel || 1) + 9) / 10)));
      const bbDmg = miscSkillDamage(bbSkill, bbHits, target, 1 + getCardBonus('skillDmg_ht_blitzbeat') / 100, bbElemMult);
      state._falconStrike = { at: gameNow(), monId: target.id };   // T52：畫面上獵鷹飛出去
      noteMonsterDamage(target, bbDmg);
      target.hp -= bbDmg;
      /* 被動觸發也跟主動一樣拆段＋黃字總和（官方如此，使用者 2026-12-17） */
      if (!_allyActing && typeof showSkillHitNumbers === 'function') {
        showSkillHitNumbers(target.id, bbDmg, bbHits, bbSkill.element);
      }
      logMsg(`🦅 獵鷹突襲！對 ${monDef.name} 造成 ${bbDmg} 點傷害！`);
      if (target.hp <= 0) killMonster(monDef, target);
    }
  }
}

/* 怪物施放技能。取代那一次普通攻擊，走跟普攻同一條減傷鏈，
   差別在：帶技能倍率、可能帶屬性、可能對玩家掛異常狀態。

   本作的怪物沒有 MATK 資料，魔法類就用 ATK × 倍率 再多給 20%，
   並且**跳過迴避判定**（官方魔法無視閃避）。 */
/* ally：站位系統（2026-11-09）最前排是隊友時，技能打他——換身成那位隊友跑同一支，
   命中、防禦、異常、吸 SP 全照玩家那套算在他身上。自我增益／回復跟目標無關，不換身。 */
function monsterCastSkill(mon, monDef, sk, ally) {
  if (mon.charmUntil && gameNow() < mon.charmUntil && !sk.buff) return;   // 眨眼之誘：迷惑中不對玩家放技能
  if (ally && !sk.buff && !sk.heal) {
    return withAlly(ally, () => withLogLane('ally', () => monsterCastSkillInner(mon, monDef, sk)));
  }
  // 記下施放者：技能欄補「施放「X」」時寫成「土波利 施放「火屬性攻擊」」，不會看起來像玩家放的（使用者 2026-11-23）
  const prevCaster = _logCasterName;
  _logCasterName = monDef.name;
  try { return withLogLane('skill', () => monsterCastSkillInner(mon, monDef, sk)); } finally { _logCasterName = prevCaster; }
}
/* 不會被解除的增益。rAthena db/re/status.yml 標 NoDispell 的：Expboost／Jexpboost／Itemboost（經驗書、掉寶糖）、
   Strfood～Lukfood（素質料理）、Armor_Element_*（屬性抵抗藥水）。
   攻速藥水（Aspdpotion0～3）沒有這個標記，照樣會被解除 */
const DISPELL_KEEP_TYPES = ['expboost', 'jobexpboost', 'dropboost', 'foodstat', 'eleresist'];
function buffKeptOnDispell(b) { return !!b && DISPELL_KEEP_TYPES.includes(b.type); }
function monsterCastSkillInner(mon, monDef, sk) {
  const nameOf = () => `${monDef.name} 的「${MOB_SKILL_NAMES[sk.s] || sk.s}」`;

  /* 自我增益（#36）：不打人，替自己掛一個 buff。
     `buff` 是 { 鍵: 值 } 的表，`dur` 是持續秒數（工具那邊給預設）。 */
  /* 大地結界、咖般塔音：先清掉玩家放在附近的地面技能（大地結界接著走下面的增益，替自己掛上結界） */
  if (sk.clearGround) {
    const n = clearGroundNear(mon, GROUND_CLEAR_R);
    if (n) logMsg(`🟫 ${nameOf()}：消除了你的 ${n} 個地面技能！`);
    if (!sk.buff) { if (!n) logMsg(`✨ ${nameOf()} 發動了！`); return; }
  }
  if (sk.buff) {
    let any = false;
    for (const [k, v] of Object.entries(sk.buff)) {
      if (!MON_BUFF_KEYS.includes(k)) continue;
      monBuffAdd(mon, k, v, sk.dur || 30);
      any = true;
    }
    if (any) logMsg(`✨ ${nameOf()} 發動了！`);
    return;
  }

  /* 對玩家的臨時減益（#36）：挑釁、緩緩移動、永恆之光。
     不打人也不擲命中——官方這幾個是必中的狀態技能。 */
  if (sk.debuff) {
    const bits = [];
    for (const [k, v] of Object.entries(sk.debuff)) {
      if (!PLAYER_DEBUFF_KEYS.includes(k)) continue;
      pDebuffAdd(k, v, sk.dur || 20, !!sk.once);
      bits.push(`${PLAYER_DEBUFF_META[k].name} ${v > 0 ? '+' : ''}${v}${k === 'fleeFlat' ? '' : '%'}`);
    }
    if (bits.length) logMsg(`🔻 ${nameOf()}：${bits.join('、')}${sk.once ? '（只作用於下一擊）' : `（${sk.dur || 20}秒）`}`);
    return;
  }

  /* 解除增益（SA_DISPELL）：把玩家身上的 buff 清掉，經驗書、料理這些留著（buffKeptOnDispell）。
     護盾與異常狀態不動——前者是另一套資源、後者是負面效果，清掉等於幫玩家。 */
  if (sk.dispell) {
    const kept = (state.buffs || []).filter(buffKeptOnDispell);
    const n = (state.buffs || []).length - kept.length;
    if (n > 0) {
      state.buffs = kept;
      recomputeDerived(false);
      logMsg(`🌀 ${nameOf()}：你身上的 ${n} 個增益被解除了！`);
    }
    return;
  }

  /* 回復類：不打人。官方 AL_HEAL 是**固定量**（看施法者的等級與 INT），
     不是最大HP的比例——寫成比例的話血越厚的怪補得越誇張。 */
  /* 全體治癒（NPC_ALLHEAL）：官方是治癒術 10 級的量，補自己和場上所有同伴 */
  if (sk.heal && sk.healAll) {
    const amt = monsterHealAmount(monDef, sk.healLv || 10);
    let n = 0;
    (state.monsters || []).forEach(m => {
      if (!m || m.hp <= 0 || m.hp >= m.maxHp) return;
      m.hp = Math.min(m.maxHp, m.hp + amt); n++;
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(m.id, '+' + amt, 'heal');
    });
    if (n) logMsg(`💚 ${nameOf()}：${n} 隻怪各回復了 ${amt} 點HP！`);
    return;
  }
  if (sk.heal) {
    const tgt = sk.healFriend ? lowestHpAlly(mon) : mon;
    if (!tgt) return;
    const tgtDef = MONSTERS[tgt.defId] || monDef;
    const before = tgt.hp;
    tgt.hp = Math.min(tgt.maxHp, tgt.hp + monsterHealAmount(monDef, sk.lv));
    if (tgt.hp > before) {
      const who = sk.healFriend ? `${nameOf()} 替 ${tgtDef.name}` : nameOf();
      logMsg(`💚 ${who}：回復了 ${tgt.hp - before} 點HP！`);
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(tgt.id, '+' + (tgt.hp - before), 'heal');
    }
    return;
  }

  /* 黃金蟲卡片（使用者 2026-08-22 指定）：怪物技能**完全免疫傷害**，
     但隊友的增益/狀態技能也一併擋掉（官方「避免被施任何魔法包括治癒術」的近似）。
     放在命中判定之前——免疫是連打都不打的。 */
  if (state.cardMonSkillImmune) {
    logMsg(`🐞 黃金蟲卡片免疫了 ${nameOf()}！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('免疫', 'miss');
    return;
  }
  // 魔法懲罰（#71）：受怪物攻擊技能時機率完全免傷並回 SP
  if (tryMagicRod()) {
    if (typeof showPlayerFloat === 'function') showPlayerFloat('免傷', 'miss');
    return;
  }

  // 命中判定：魔法無視閃避，物理照常擲
  if (!sk.magic) {
    if (rng() * 100 < state.perfectDodge) {
      logMsg(`你完全迴避了 ${nameOf()}！`);
      if (typeof showLuckyBubble === 'function') showLuckyBubble();   // 官方完全迴避不跳 MISS，頭上冒 LUCKY!! 泡泡
      return;
    }
    // 自動防禦（#22）：物理技能也擋，魔法不擋（官方自動防禦只擋物理）
    const blockedBy = playerBlocked('skill');
    if (blockedBy) {
      logMsg(`🛡️ 你擋下了 ${nameOf()}！`);
      if (typeof showPlayerFloat === 'function') showPlayerFloat('GUARD', 'miss');
      if (typeof playBlockFx === 'function') playBlockFx(blockedBy);   // 擋下時閃一次護盾（施放時另外播一次，中間不常駐）
      tryShrinkStun(mon, monDef, blockedBy);
      return;
    }
    // 光之盾（#66）：機率完全免除這一擊，跟自動防禦是各自獨立的兩道判定
    if (defenderNegates()) {
      logMsg(`🛡️ 光之盾完全擋下了 ${nameOf()}！`);
      if (typeof showPlayerFloat === 'function') showPlayerFloat('免傷', 'miss');
      return;
    }
    let hitDebuff = quagmireCut(mon);   // 泥沼地：DEX −10×lv → 命中等量下降
    const blindMult = ailHitMult(mon);
    // 同理：黑暗打折的是怪物的 HIT，fleeReq = 怪物HIT + 75，先剝掉偏移再折
  if (blindMult < 1) hitDebuff += Math.round(((monDef.fleeReq || monsterHitOf(monDef)) - REQ_FLEE_OFFSET) * (1 - blindMult));
    // 冰凍／睡眠中的玩家必定被打中
    if (!playerAlwaysHit()) {
      let dodgePct = dodgeChancePctFromMonster(effectiveFleeWithBuff(), monDef, hitDebuff);
      dodgePct = Math.max(0, dodgePct + playerAilPct('fleePct'));   // 黑暗讓玩家更難閃
      if (rng() * 100 < dodgePct) {
        logMsg(`你迴避了 ${nameOf()}！`);
        floatMonsterMiss(mon);
        return;
      }
    }
  }

  let dmg = 0;
  if (sk.mult > 0) {
    const el = sk.elem || monDef.element || 'none';
    /* 魔法反射（#17，蟻后卡片）：官方是把法術原樣彈回施法者，**玩家完全不受傷**。
       擲在傷害計算之前——反射掉的法術根本沒打到玩家，不該扣血也不該打斷睡眠。
       只擋魔法，物理走下面的 applyPlayerReflect（那個是「照比例彈一部分」，兩回事）。 */
    // 威信（皇家禁衛隊）：機率完全迴避魔法
    if (sk.magic && thirdMagicEvade()) {
      logMsg(`✨ 威信：迴避了 ${nameOf()} 的魔法！`);
      if (typeof showPlayerFloat === 'function') showPlayerFloat('MISS', 'miss');
      return;
    }
    if (sk.magic && state.cardMagicReflectChance > 0
        && rng() * 100 < state.cardMagicReflectChance) {
      const back = Math.max(1, Math.round(monsterBaseMatk(monDef, mon) * sk.mult
        * getElementMultiplierVsMonster(el, monDef, mon)));
      noteMonsterDamage(mon, back);
      mon.hp -= back;
      noteDealtDamage(back);
      logMsg(`💠 魔法反射！${nameOf()} 被自己的法術打了 ${back} 點傷害。`);
      if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + back, 'normal');
      if (mon.hp <= 0) killMonster(monDef, mon);
      return;
    }
    // 魔法技能吃怪物魔攻、物理技能吃物攻（詛咒只降 ATK）
    let raw = sk.magic ? monsterBaseMatk(monDef, mon) * sk.mult * stripMult(mon, 'matk')   // 卸除頭盔（#69）
      : monsterBaseAtk(monDef, undefined, mon) * sk.mult * ailAtkMult(mon);
    // 魔法傷害減免（rAthena bNoMagicDamage：黃金蟲卡片 100%）
    if (sk.magic) raw *= Math.max(0, 1 - getCardBonus('magicImmunePct') / 100);
    // 防守側的屬性是玩家的鎧甲屬性（#17）。沒有鎧甲屬性卡時就是 none，行為跟以前一樣
    raw *= getElementMultiplier(el, state.playerElement || 'none');
    // 卡片的屬性/種族/體型/家族/首領減傷跟普攻共用同一支（以前這裡少了體型、首領兩項）
    raw *= incomingCardMult(monDef, el);
    /* 魔法看魔防、物理看物防（#17）。**挑釁的 DEF 下降與狂暴的 DEF −55% 都只作用在物防**——
       官方那兩個削的就是 DEF 不是 MDEF，套到魔法上等於憑空多一份減傷／多一份懲罰。 */
    let hardDef, softDef;
    if (sk.magic) {
      /* 不夾 0：硬魔防為負是有意義的（見 mitigatePlayerIncoming 的註解）。
         霸體那類 buff 官方寫的是「DEF 與 MDEF 一起提升」，所以魔防這邊也吃同一個倍率。 */
      const mBuff = buffMult('def').mult;
      hardDef = state.mdefHard * mBuff; softDef = state.mdefSoft * mBuff;
    } else {
      [hardDef, softDef] = debuffedDef(state.defHard, state.defSoft);   // 挑釁：DEF 下降
      if (sk.ignoreDef) { hardDef = 0; softDef = 0; }   // 破碎之心：無視防禦
      // 狂暴狀態：DEF -55%（硬軟一起打折）
      if (state.hasBerserk && state.hp < state.maxHp * 0.25) {
        hardDef = Math.round(hardDef * 0.45); softDef = Math.round(softDef * 0.45);
      }
    }
    // 睡眠 ×1.5 與永恆之光 ×2：官方是**最後**的傷害倍率，要在防禦之後乘。
    // 乘在防禦之前的話，軟防那一段是固定減值，會讓實際倍率大於寫出來的數字
    dmg = Math.max(1, Math.round(mitigatePlayerIncoming(raw, hardDef, softDef) * playerDmgTakenMult()));
    dmg = rejectSwordAbsorb(dmg, mon, monDef);  // 霸王魂（#79）
    state.hp -= dmg;
    noteTakenDamage(state, dmg, mon, MOB_SKILL_NAMES[sk.s] || sk.s);
    logMsg(`✨ ${nameOf()} 造成了 ${dmg} 點傷害！`);
    if (sk.magic && state.hp > 0) tryAutoSpells('hitMagic', mon);   // 被魔法打到時（BF_MAGIC 的 autoSpellWhenHit）
    if (typeof showPlayerFloat === 'function') showPlayerFloat('-' + dmg, 'normal');
    playerAilBreakOnDamage(dmg);
    castBreakOnDamage(dmg);
    pDebuffConsumeOnce('dmgTakenPct');
    // 吸血（NPC_BLOODDRAIN）：造成多少傷害就補自己多少
    if (sk.drainHp) {
      const before = mon.hp;
      mon.hp = Math.min(mon.maxHp, mon.hp + dmg);
      if (mon.hp > before) {
        logMsg(`🩸 ${monDef.name} 吸走了 ${mon.hp - before} 點HP！`);
        if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '+' + (mon.hp - before), 'heal');
      }
    }
    // 卡片反射（#17）：技能傷害也算，只要不是魔法
    if (!sk.magic) applyPlayerReflect(mon, monDef, dmg, monMove(mon).range >= RANGED_ATTACK_CELLS);   // 怪物技能沒有射程資料：看牠的攻擊距離
  } else {
    logMsg(`✨ ${nameOf()} 發動了！`);
  }

  /* 吸魔（NPC_ENERGYDRAIN）：抽玩家的 SP。官方是抽固定量，這裡按技能等級給。
     不吃防禦——SP 沒有防禦的概念。 */
  if (sk.drainSp) {
    const amt = Math.min(state.sp, 10 * (sk.lv || 1));
    if (amt > 0) {
      state.sp -= amt;
      logMsg(`💧 ${nameOf()}：你被抽走了 ${amt} 點SP！`);
    }
  }

  // 附加的異常狀態
  // ailPct：有寫就照機率（黑暗十字的致盲 3%×等級），沒寫照舊打中必上
  if (sk.ail && (!sk.ailPct || rng() * 100 < sk.ailPct)) applyPlayerAilment(sk.ail, { srcLv: monDef.level || 1 });
  /* 黑暗祝福（NPC_DARKBLESSING）：官方 SC_COMA，HP 直接掉到 1（SP 不動）。必中的魔法，不擲迴避 */
  if (sk.coma && state.hp > 1 && rng() * 100 < sk.coma) {
    state.hp = 1;
    logMsg(`💀 ${nameOf()}：你陷入昏迷，HP 掉到 1！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('COMA', 'element-bad');
  }
  // 龍之恐懼：幾種異常隨機挑一種
  if (sk.ails && sk.ails.length) applyPlayerAilment(sk.ails[Math.floor(rng() * sk.ails.length)], { srcLv: monDef.level || 1 });
  // 脫裝（脫武器／脫鎧甲／全身脫裝）：本作不脫裝備，跟破壞裝備一樣換成暫時減益，化學保護擋得掉
  if (sk.strip && state.hp > 0 && rng() * 100 < (sk.stripPct || 20)) sk.strip.forEach(p => applyEquipBreak(p, monDef.name, '卸除'));
  // 強制驅逐：把人推開 N 格（王戰也會被推出原本站的位置）
  if (sk.push && state.hp > 0 && !_allyActing) {
    playerMoveBy(sk.push, (mon.a || 0) + Math.PI);
    logMsg(`💨 ${nameOf()}：你被推開了 ${sk.push} 格！`);
  }
  // 殘影：王瞬間移動到你面前
  if (sk.blink && Number.isFinite(mon.d) && mon.d > 1) {
    mon.d = 1;
    logMsg(`💨 ${nameOf()}：瞬間移動到你面前！`);
  }
  // 破壞裝備：打中才擲（官方 1.5%×等級）
  if (sk.brk && state.hp > 0 && rng() * 100 < (sk.brkPct || 15)) applyEquipBreak(sk.brk, monDef.name);

  // 自爆：打完自己也死
  if (sk.suicide) {
    logMsg(`💥 ${monDef.name} 自爆了！`);
    mon.hp = 0;
    killMonster(monDef, mon);
  }

  if (state.hp <= 0) {
    state.hp = 0;
    if (_allyActing) {   // 隊友被技能打倒：走隊友倒地，不是玩家死亡
      if (!state._downed) allyTakeDamage(state, 0, monDef.name);
      return;
    }
    if (tryAutoRevive()) return;
    onPlayerDown();
  }
}

// 官方技能代碼 → 看得懂的名字（只列會用到的，沒列到的直接顯示代碼）
const MOB_SKILL_NAMES = {
  // ---- 使用者 2026-12-13 補的王招（scripts/add_mob_skills.js） ----
  WZ_VERMILION: '怒雷強擊', NPC_EARTHQUAKE: '地震', NPC_HELLJUDGEMENT: '地獄審判',
  NPC_WEAPONBRAKER: '破壞武器', NPC_ARMORBRAKE: '破壞鎧甲', NPC_SHIELDBRAKE: '破壞盾牌', NPC_HELMBRAKE: '破壞頭盔',
  NPC_DRAGONFEAR: '龍之恐懼', NPC_WIDESTONE: '廣域石化', NPC_STOP: '定身術', HP_ASSUMPTIO: '聖母之祈福', MO_BODYRELOCATION: '殘影', AS_GRIMTOOTH: '無影之牙', ASC_BREAKER: '破碎之心', NPC_EXPULSION: '強制驅逐', NPC_LICK: '舔舐', ST_FULLSTRIP: '全身脫裝', NPC_SPLASHATTACK: '範圍攻擊', CR_GRANDCROSS: '聖十字審判', RG_INTIMIDATE: '強奪', TF_HIDING: '隱匿', PR_SANCTUARY: '聖域', KN_SPEARBOOMERANG: '投擲長矛', HT_CLAYMORETRAP: '集束地雷', HT_SANDMAN: '睡眠陷阱', HT_SHOCKWAVE: '衝擊陷阱', HW_NAPALMVULCAN: '念力連擊', NPC_COMET: '彗星', NPC_ACIDBREATH: '酸液吐息', RG_STRIPWEAPON: '卸除武器', RG_STRIPARMOR: '卸除鎧甲', NPC_DARKBLESSING: '黑暗祝福', NPC_DARKNESSBREATH: '暗黑吐息', NPC_GRANDDARKNESS: '大黑暗十字', NPC_DARKCROSS: '黑暗十字', NPC_WIDEFREEZE: '廣域冰凍', SA_LANDPROTECTOR: '大地結界', HW_GANBANTEIN: '咖般塔音', NPC_STONESKIN: '石膚', NPC_MAGICMIRROR: '魔法反射', NPC_ALLHEAL: '全體治癒', NPC_SLOWCAST: '緩慢詠唱',
  // ---- #36 補的那批 ----
  KN_SPEARSTAB: '長矛突刺', CR_SHIELDCHARGE: '盾牌衝擊', CR_HOLYCROSS: '聖十字架',
  BS_HAMMERFALL: '重擊', AC_CHARGEARROW: '衝鋒箭', SN_SHARPSHOOTING: '銳利射擊',
  AM_DEMONSTRATION: '火焰噴射', NPC_RANDOMATTACK: '亂擊', NPC_DARKTHUNDER: '暗雷',
  NPC_EVILLAND: '邪惡之地', NPC_BLEEDING: '流血攻擊', NPC_SUICIDE: '自殺',
  WZ_SIGHTRASHER: '暴裂波', WZ_FROSTNOVA: '霜狼之息', MG_FIREWALL: '火焰之壁',
  TF_SPRINKLESAND: '噴砂', AS_VENOMDUST: '毒粉', PF_SPIDERWEB: '蜘蛛網',
  WZ_QUAGMIRE: '沼澤之地',
  NPC_BLOODDRAIN: '吸血', NPC_VAMPIRE_GIFT: '吸血鬼之禮', NPC_ENERGYDRAIN: '吸魔',
  NPC_MENTALBREAKER: '精神崩潰', SA_DISPELL: '魔法效果解除',
  NPC_POWERUP: '力量提升', NPC_AGIUP: '敏捷提升', AL_INCAGI: '加速術',
  BS_ADRENALINE: '腎上腺素', KN_TWOHANDQUICKEN: '雙手劍熟練', BS_MAXIMIZE: '武器完全瞄準',
  CR_AUTOGUARD: '自動防禦', NPC_KEEPING: '守護', MG_SAFETYWALL: '屏障',
  AL_PNEUMA: '光之障壁', NPC_DEFENDER: '防禦者', NPC_BARRIER: '結界',
  CR_REFLECTSHIELD: '反射盾', KN_AUTOCOUNTER: '反擊',
  // ---- 對玩家的臨時減益 ----
  SM_PROVOKE: '挑釁', AL_DECAGI: '緩緩移動', PR_LEXAETERNA: '永恆之光',
  NPC_STUNATTACK: '暈眩攻擊', NPC_CURSEATTACK: '詛咒攻擊', NPC_BLINDATTACK: '黑暗攻擊',
  NPC_SILENCEATTACK: '沉默攻擊', NPC_SLEEPATTACK: '催眠攻擊', NPC_PETRIFYATTACK: '石化攻擊',
  NPC_HALLUCINATION: '幻覺', NPC_CRITICALWOUND: '致命傷', NPC_POISON: '施毒', NPC_POISONATTACK: '毒屬性攻擊',
  TF_POISON: '施毒', NPC_WIDECURSE: '範圍詛咒', NPC_WIDESILENCE: '範圍沉默', NPC_WIDESTUN: '範圍暈眩',
  NPC_WIDESLEEP: '範圍催眠', NPC_WIDECONFUSE: '範圍混亂', NPC_WIDEBLEEDING: '範圍出血',
  MG_FROSTDIVER: '冰凍術', MG_STONECURSE: '石化術', PR_LEXDIVINA: '神聖懲罰',
  NPC_FIREATTACK: '火屬性攻擊', NPC_WATERATTACK: '水屬性攻擊', NPC_WINDATTACK: '風屬性攻擊',
  NPC_GROUNDATTACK: '地屬性攻擊', NPC_DARKNESSATTACK: '暗屬性攻擊', NPC_UNDEADATTACK: '不死屬性攻擊',
  NPC_HOLYATTACK: '聖屬性攻擊', NPC_TELEKINESISATTACK: '念屬性攻擊',
  MG_FIREBOLT: '火箭術', MG_FIREBALL: '火球術', MG_COLDBOLT: '冰箭術', MG_LIGHTNINGBOLT: '雷電術',
  MG_THUNDERSTORM: '雷爆術', MG_SOULSTRIKE: '聖靈召喚', MG_NAPALMBEAT: '心靈爆破',
  WZ_METEOR: '隕石術', WZ_FIREPILLAR: '火柱攻擊', WZ_WATERBALL: '水球術', WZ_JUPITEL: '朱庇特之雷',
  WZ_HEAVENDRIVE: '大地之怒', WZ_EARTHSPIKE: '地面尖刺', WZ_STORMGUST: '暴風雪',
  NPC_MAGICALATTACK: '魔法攻擊', NPC_DARKSTRIKE: '暗之攻擊', NPC_DARKBREATH: '暗之吐息',
  NPC_CRITICALSLASH: '致命一擊', NPC_COMBOATTACK: '連續攻擊', NPC_SPLASHATTACK: '範圍攻擊',
  NPC_PIERCINGATT: '貫穿攻擊', NPC_GUIDEDATTACK: '必中攻擊', NPC_RANGEATTACK: '遠距攻擊',
  NPC_PULSESTRIKE: '波動衝擊', NPC_SELFDESTRUCTION: '自爆',
  SM_BASH: '狂擊', SM_MAGNUM: '怒爆之火', AS_SONICBLOW: '音速投擲', KN_PIERCE: '刺穿',
  KN_BOWLINGBASH: '弓箭陣', KN_BRANDISHSPEAR: '騎乘攻擊', MO_EXTREMITYFIST: '阿修羅霸凰拳',
  LK_SPIRALPIERCE: '螺旋刺擊', AC_DOUBLE: '二連矢', AC_SHOWER: '箭雨', MC_MAMMONITE: '金錢攻擊',
  ASC_METEORASSAULT: '流星墜擊', NPC_WIDESOULDRAIN: '吸魂', NPC_FIREBREATH: '火之吐息',
  NPC_ICEBREATH: '冰之吐息', NPC_THUNDERBREATH: '雷之吐息', NPC_ACIDBREATH: '酸性吐息',
  AL_HEAL: '治癒術', AM_POTIONPITCHER: '藥水製造',
};

// 單一怪物攻擊
function monsterAttackSingle(mon) {
  const monDef = MONSTERS[mon.defId];

  /* 隊友承傷（使用者 2026-08-15 指定）：怪 60% 打玩家、40% 平分給未倒地的隊友。
     倒地的不列入分配，那份會自動退回玩家——不然隊友一死怪的攻擊就憑空少掉，
     變成「隊友死光反而比較安全」。
     技能也打最前排（站位系統 2026-11-09）：擲中技能就換身成隊友放。 */
  if (!mon.stunnedUntil || gameNow() >= mon.stunnedUntil) {
    const target = pickMonsterTarget();
    if (target) {
      const sk = monsterSkillFor(mon, monDef);
      if (sk) monsterCastSkill(mon, monDef, sk, target);
      else monsterAttackAlly(mon, monDef, target);
      return;
    }
  }

  if (mon.charmUntil && gameNow() < mon.charmUntil) return;   // 眨眼之誘：迷惑中不攻擊玩家
  // 無法行動類的異常狀態（昏迷／冰凍／石化／睡眠／混亂）都寫在 stunnedUntil 上
  if (mon.stunnedUntil && gameNow() < mon.stunnedUntil) {
    const by = ailList(mon).filter(t => MON_AILMENTS[t].immobile)[0];
    const A = by ? MON_AILMENTS[by] : MON_AILMENTS.stun;
    logMsg(`${A.icon} ${monDef.name} 還在${A.name}中，無法攻擊！`);
    return;
  }

  // 怪物技能：擲中就用技能取代這一次普通攻擊
  const mSkill = monsterSkillFor(mon, monDef);
  if (mSkill) { monsterCastSkill(mon, monDef, mSkill); return; }
  monsterMeleeHit(mon, monDef);
}

/* 角色挨一下普攻（2026-12-12 平行路徑盤查 G2／A2）。以 state 為挨打的人：
   玩家直接呼叫；隊友用 withAlly 換身呼叫；攻城戰的雙世界也走這支。
   pre＝別處已經算好命中與防禦的傷害（攻城：對面世界打在代理怪上的那一下）：
     { dmg, kind: 'melee'|'skill'|'magic'|null, quiet, deferDown }
   有 pre 時跳過閃避擲骰與防禦，只套挨打方自己的減免、護盾、反射與受擊觸發。
   kind 是 magic 或不明（地面技能等）時不擲完全迴避／格擋／光之盾。 */
function monsterMeleeHit(mon, monDef, pre) {
  const physical = !pre || pre.kind === 'melee' || pre.kind === 'skill';
  if (physical && rng() * 100 < state.perfectDodge) {
    logMsg(`你完全迴避了 ${monDef.name} 的攻擊！`);
    if (typeof showLuckyBubble === 'function') showLuckyBubble();   // 官方完全迴避不跳 MISS，頭上冒 LUCKY!! 泡泡
    return;
  }
  // 自動防禦（#22）：機率完全擋下。跟完全迴避分開顯示——一個是躲掉、一個是擋掉
  const blockedBy = physical ? playerBlocked(pre && pre.kind === 'skill' ? 'skill' : 'attack') : null;
  if (blockedBy) {
    logMsg(`🛡️ 你擋下了 ${monDef.name} 的攻擊！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('GUARD', 'miss');
    if (typeof playBlockFx === 'function') playBlockFx(blockedBy);   // 擋下時閃一次護盾（施放時另外播一次，中間不常駐）
    tryShrinkStun(mon, monDef, blockedBy);
    return;
  }
  // 光之盾（#66）：機率完全免除這一擊
  if (physical && defenderNegates()) {
    logMsg(`🛡️ 光之盾完全擋下了 ${monDef.name} 的攻擊！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('免傷', 'miss');
    return;
  }
  // 噴砂被動造成的命中下降：等同降低這隻怪的fleeReq門檻，玩家更容易迴避
  let hitDebuff = quagmireCut(mon);   // 泥沼地：DEX −10×lv → 命中等量下降
  if (mon.debuffHit && mon.debuffHitEnd && gameNow() < mon.debuffHitEnd) {
    hitDebuff += mon.debuffHit;
  } else {
    delete mon.debuffHit;
    delete mon.debuffHitEnd;
  }
  // 黑暗：怪物命中下降，換算成同一個門檻扣減
  const blindMult = ailHitMult(mon);
  // 同理：黑暗打折的是怪物的 HIT，fleeReq = 怪物HIT + 75，先剝掉偏移再折
  if (blindMult < 1) hitDebuff += Math.round(((monDef.fleeReq || monsterHitOf(monDef)) - REQ_FLEE_OFFSET) * (1 - blindMult));
  const dodgePct = pre ? 0 : dodgeChancePctFromMonster(effectiveFleeWithBuff(), monDef, hitDebuff);
  if (rng() * 100 < dodgePct) {
    logMsg(`你迴避了 ${monDef.name} 的攻擊！`);
    floatMonsterMiss(mon);
    return;
  }

  // 後退迴避被動：被攻擊時機率完全免傷
  if (physical && (state._backslideNext || (state.hasBackslideDodge && rng() * 100 < state.backslideDodgeChance))) {
    state._backslideNext = false;
    logMsg(`💨 後退迴避發動！完全免疫了 ${monDef.name} 的攻擊！`);
    floatMonsterMiss(mon);
    return;
  }

  // 毒性反彈被動：被毒屬性怪物攻擊時觸發反擊（10秒冷卻，目前遊戲無毒屬性怪物，暫無實際效果）
  if (physical && state.hasPoisonReact && monDef.element === 'poison' && gameNow() >= (state.poisonReactReadyAt || 0)) {
    logMsg(`🛡️ 毒性反彈發動！完全迴避了 ${monDef.name} 的攻擊！`);
    const counterDmg = mitigateDamage(skillBaseDamage(false, monDef, 1) * state.poisonReactMult * elementDmgMult('poison'), ...defOf(monDef));
    noteMonsterDamage(mon, counterDmg);
    mon.hp -= counterDmg;
    logMsg(`⚔️ 反擊造成 ${counterDmg} 點傷害！`);
    state.poisonReactReadyAt = gameNow() + state.poisonReactCooldownSec * 1000;
    if (mon.hp <= 0) {
      killMonster(monDef, mon);
    }
    return;
  }

  // 反擊被動：被攻擊時機率免傷+反擊必暴
  if (physical && state.hasCounterAttack) {
    const counterChance = state.counterAttackChance || 15;
    if (rng() * 100 < counterChance) {
      logMsg(`🛡️ 反擊發動！完全迴避了 ${monDef.name} 的攻擊！`);
      const counterDmg = mitigateDamage(skillBaseDamage(false, monDef, 1) * 1.5, ...defOf(monDef));
      noteMonsterDamage(mon, counterDmg);
      mon.hp -= counterDmg;
      logMsg(`⚔️ 反擊造成 ${counterDmg} 點傷害（暴擊）！`);
      if (mon.hp <= 0) {
        killMonster(monDef, mon);
      }
      return;
    }
  }

  // 修羅：閃電步（遠程攻擊無效）
  if (physical && trySuraDodge(mon, monDef)) return;
  let dmg;
  if (pre) {
    // 攻城：屬性與防禦已經在對面世界算過（代理怪帶著鎧甲屬性與防禦），這裡只乘挨打方的卡片減傷與受傷倍率
    dmg = Math.max(1, Math.round(pre.dmg * incomingCardMult(monDef, pre.element || 'none') * playerDmgTakenMult()));
  } else {
  let raw = monsterBaseAtk(monDef, undefined, mon);
  // 詛咒：怪物 ATK 下降
  raw *= ailAtkMult(mon);

  // 屬性相剋。防守側是玩家的鎧甲屬性（#17），沒插鎧甲屬性卡時是 none
  const elemMult = getElementMultiplier(monDef.element || 'none', state.playerElement || 'none');
  raw *= elemMult;
  raw *= incomingCardMult(monDef, monDef.element || 'none');

  let [hardDef, softDef] = debuffedDef(state.defHard, state.defSoft);   // 挑釁：DEF 下降
  // 天使之護：官方效果限定對惡魔/不死種族攻擊者生效（裝備類加成 → 硬防）
  if (state.divineDefBonus && (monDef.race === 'demon' || monDef.race === 'undead')) {
    hardDef += state.divineDefBonus;
  }
  // 狂暴狀態：DEF -55%
  if (state.hasBerserk && state.hp < state.maxHp * 0.25) {
    hardDef = Math.round(hardDef * 0.45); softDef = Math.round(softDef * 0.45);
  }

  /* 睡眠 ×1.5 與永恆之光 ×2。這一段以前**只寫在技能那條路徑上**，普通攻擊完全沒吃，
     等於睡著的玩家被技能打會痛、被普攻打卻不會。
     位置在防禦之後：官方這類是最後的傷害倍率，乘在防禦之前的話軟防那段固定減值
     會讓實際倍率大於寫出來的數字（實測 ×2 會變成 ×2.5）。 */
  dmg = Math.max(1, Math.round((monDef.hitPct ? wbMelee(monDef) * ailAtkMult(mon) : mitigatePlayerIncoming(raw, hardDef, softDef)) * playerDmgTakenMult()));
  }
  dmg = rejectSwordAbsorb(dmg, mon, monDef);    // 霸王魂（#79）
  dmg = energyCoatCut(state, dmg);
  // 護盾（霸邪之陣/暗之障壁）：吸收近距離物理傷害，直到耐久或次數耗盡
  const ranged = pre && pre.ranged != null ? pre.ranged : monMove(mon).range >= RANGED_ATTACK_CELLS;
  dmg = fogWallCut(state, dmg, ranged);
  dmg = absorbWithShields(state, dmg, _allyActing ? state._allyName : undefined, _allyActing ? 'ally' : undefined, ranged, physical ? 'phys' : pre.kind === 'magic' ? 'magic' : 'dot');
  state.hp -= dmg;
  noteTakenDamage(state, dmg, mon, '普攻');
  // 同上：睡眠「被打就醒」以前也只寫在技能那條路徑，普攻打不醒
  playerAilBreakOnDamage(dmg);
  castBreakOnDamage(dmg);
  pDebuffConsumeOnce('dmgTakenPct');
  if (pre && pre.quiet) { if (pre.onHurt) pre.onHurt(dmg); }
  else {
    const berserkMsg = (state.hasBerserk && state.hp < state.maxHp * 0.25) ? '（狂暴中：ATK+32% DEF-55%）' : '';
    logMsg(`${monDef.name} 對你造成 ${dmg} 點傷害。${berserkMsg}`);
  }
  // 卡片反射（#17）：彈回去的是扣完防禦與護盾之後的實際傷害
  if (physical) applyPlayerReflect(mon, monDef, dmg, ranged);
  // 怪物傷害飄字（玩家頭上；換身中飄在那位隊友頭上）
  if (typeof showPlayerFloat === 'function') showPlayerFloat('-' + dmg, 'element-bad');
  if (state.hp <= 0) {
    state.hp = 0;
    if (_allyActing) { if (!state._downed) allyTakeDamage(state, 0, monDef.name); return; }   // 隊友倒地，不是玩家死亡
    if (pre && pre.deferDown) { if (pre.onDown) pre.onDown(); return; }   // 攻城：倒地交給呼叫端在世界切回來後處理
    if (tryAutoRevive()) return;
    onPlayerDown();
    return;
  }
  if (pre && pre.kind === 'magic') { tryAutoSpells('hitMagic', mon); return; }
  monsterHitProcs(mon, monDef, dmg);
}
/* 挨打方的卡片／被動減傷倍率（種族、屬性、體型、家族、首領）。普攻、攻城、打王紅圈共用 */
function incomingCardMult(monDef, el) {
  let m = 1;
  if (el === 'fire' && state.fireResistPct) m *= (1 - state.fireResistPct / 100);
  if (el === 'none' && state.neutralResistPct) m *= (1 - state.neutralResistPct / 100);
  // 卡片種族減傷（例如畢帝特飛龍卡片：受到龍族傷害-30%）
  if (monDef.race && state.cardRaceDmgReduce && state.cardRaceDmgReduce[monDef.race]) m *= (1 - state.cardRaceDmgReduce[monDef.race]);
  // 卡片屬性減傷（例如受到地屬性傷害-30%）
  if (state.cardEleDmgReduce && state.cardEleDmgReduce[el]) m *= (1 - state.cardEleDmgReduce[el]);
  // 卡片體型減傷（獸牙怪卡片：受到中型魔物傷害-25%）
  if (monDef.size && state.cardSizeDmgReduce && state.cardSizeDmgReduce[monDef.size]) m *= (1 - state.cardSizeDmgReduce[monDef.size]);
  m *= cardFamilyDmgTakenMult(monDef);   // 妖道卡片：從殭屍受到的傷害 +100%
  m *= cardRaceDmgTakenMult(monDef);     // 天龍防具：受到龍族怪的傷害 -2%
  // 愛麗絲女僕卡片那種取捨型：對首領類大幅減傷，對一般怪反而增傷
  if (monDef.isBoss) { if (state.cardBossDmgTakenPct) m *= (1 + state.cardBossDmgTakenPct / 100); }
  else if (state.cardNormalDmgTakenPct) m *= (1 + state.cardNormalDmgTakenPct / 100);
  return m;
}
/* 受擊觸發（挨打方還活著、傷害已結算）：普攻、攻城共用 */
function monsterHitProcs(mon, monDef, dmg) {
  // 緩速術被動：被攻擊時機率反制暈眩攻擊者
  if (state.hasOnHitStunProc && gameNow() >= (state.onHitStunReadyAt || 0) && rng() * 100 < state.onHitStunChance) {
    state.onHitStunReadyAt = gameNow() + state.onHitStunCooldownSec * 1000;
    applyStun(mon, state.onHitStunSec, true);
    logMsg(`💫 緩速術發動！${monDef.name} 暈眩了！`);
  }
  // 冰凍術/石化術：被攻擊時機率反制暈眩並造成魔法傷害
  tryMagicStunProcs(mon, monDef);
  // 火之獵殺：被攻擊時觸發範圍魔法傷害
  tryOnHitAoeProc();
  // 霜凍之術：被攻擊時觸發範圍魔法傷害+機率暈眩
  tryOnHitAoeStunProc();
  // 泥沼地：被攻擊時反制暈眩攻擊者
  tryOnHitStunProc2(mon, monDef);
  // 長矛刺擊：被攻擊時機率反擊
  trySpearCounterProc(mon, monDef);
  // 修羅：破碎柱反擊、點穴-球
  trySuraOnHit(mon, monDef, dmg);
  if (mon.hp <= 0) return;
  // 狂怒之槍：被攻擊時機率進入狂怒（#58）
  tryFrenzyProc();
  // 卡片的受擊反擊型異常狀態（惡魔女僕那一大類「受到物理傷害時讓敵人得到XX」）
  tryCardAilments('hit', mon);
  tryAutoBonus('hit');
  tryAttackBuffs('hit');
  // 卡片自動念咒（受擊觸發）：放在最後，此時玩家確定還活著、傷害也結算完了
  tryAutoSpells('hit', mon);
  tryPassiveProcs('hit', mon);
}

/* ---------------- 圖鑑（收集追蹤） ----------------
   全帳號共用一份，存在 CODEX_KEY（使用者 2026-12-20；以前每個角色各一份 state.codex，第一次讀檔會合併）：
     mon／item { id: 全帳號總擊殺數／總取得次數 }
     seen { 怪物id: 1 }            // 遭遇過就算發現，不一定要打倒
     maps { 地圖id: 1 }
     who [角色名]、firstMon／firstItem { id: [who 的第幾個, 秒] }   // 首個打倒／取得的角色；合併前的沒有
     acv { 成就id: 時間 }          // 收集、探索成就全帳號只發一次
   state.codex.mon 是這個角色自己的擊殺數：擊殺成就、懸賞、Second Life 各角色自己算。
   完成度的分母只算「玩家真的碰得到」的內容：掛在地圖上的怪、這些怪掉得到的道具、
   商店買得到的道具。資料表裡有 2000 多隻沒有出沒地圖的孤兒怪與兩萬多個沒有取得
   管道的道具，全部算進分母的話完成度永遠停在個位數，收集就失去意義。
------------------------------------------------- */
const CODEX_KEY = 'ro_idle_codex';
let _codex = null, _codexDirty = false;
function codexReload() { _codex = null; _codexDirty = false; }
function codexShape(c) {
  ['mon', 'item', 'seen', 'maps', 'firstMon', 'firstItem', 'acv'].forEach(k => { if (!c[k] || typeof c[k] !== 'object') c[k] = {}; });
  if (!Array.isArray(c.who)) c.who = [];
  return c;
}
function codexShared() {
  if (!_codex) {
    try { _codex = JSON.parse(localStorage.getItem(CODEX_KEY) || 'null'); } catch (e) { _codex = null; }
    _codex = renameSavedItems(codexShape(_codex || {}));
  }
  return _codex;
}
// 跟著 saveGame 一起寫，圖鑑與角色的進度才對得上
function codexSave() {
  if (!_codex || !_codexDirty || tabSessionBlocked()) return;
  localStorage.setItem(CODEX_KEY, JSON.stringify(_codex));
  _codexDirty = false;
}
function ensureCodex() {
  if (!state.codex) state.codex = {};
  if (!state.codex.mon) state.codex.mon = {};
  return state.codex;
}
/* 舊存檔的圖鑑併進共用那份：次數加總，收集與探索成就任一角色領過就算領過 */
function codexAbsorb(raw) {
  const c = raw && raw.codex;
  if (!c || !(c.item || c.seen || c.maps)) return false;
  const s = codexShared();
  const add = (to, from) => Object.keys(from || {}).forEach(k => { if (from[k] > 0) to[k] = (to[k] || 0) + from[k]; });
  add(s.mon, c.mon); add(s.item, c.item);
  Object.keys(c.seen || {}).concat(Object.keys(c.mon || {})).forEach(k => { s.seen[k] = 1; });
  Object.keys(c.maps || {}).forEach(k => { s.maps[k] = 1; });
  const done = (raw.achievements && raw.achievements.done) || {};
  Object.keys(done).forEach(id => { if (acvIsShared(id)) s.acv[id] = Math.min(s.acv[id] || Infinity, done[id] || gameNow()); });
  raw.codex = { mon: c.mon || {} };
  _codexDirty = true;
  return true;
}
/* 讀檔時呼叫。共用那份還不存在＝第一次，全部角色一起併；之後只剩匯入的舊檔需要併。
   先寫共用那份，成功了才把各角色的舊欄位拿掉：順序反過來，中途關掉會弄丟紀錄 */
function codexMergeOldSlots() {
  if (tabSessionBlocked()) return;
  codexReload();
  const first = !localStorage.getItem(CODEX_KEY);
  const changed = [];
  for (let i = 0; i < LEGACY_SLOTS; i++) {
    if (!first && String(i) !== String(currentSlot)) continue;
    try {
      const raw = renameSavedItems(JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null'));
      if (codexAbsorb(raw)) changed.push([i, raw]);
    } catch (e) { /* 壞掉的格子略過 */ }
  }
  _codexDirty = _codexDirty || first;
  try {
    codexSave();
    changed.forEach(([i, raw]) => localStorage.setItem(getSlotKey(i), saveJson(raw)));
  } catch (e) { noteSaveFailure(e); }
}
// 圖鑑詳情用：{ name, at }；合併前就有的沒有紀錄回 null
function codexFirst(kind, id) {
  const s = codexShared(), f = s[kind === 'mon' ? 'firstMon' : 'firstItem'][id];
  return f ? { name: s.who[f[0]] || '', at: f[1] * 1000 } : null;
}
function codexAdd(book, firsts, id, n) {
  const s = codexShared();
  if (!s[book][id]) {
    const name = (allyOwnerState() || state).name || '';
    let w = s.who.indexOf(name);
    if (w < 0) w = s.who.push(name) - 1;
    s[firsts][id] = [w, Math.floor(gameNow() / 1000)];
  }
  s[book][id] = (s[book][id] || 0) + n;
  _codexDirty = true;
}
function codexRecordMap(mapId) {
  const s = codexShared();
  if (!mapId || s.maps[mapId]) return;
  s.maps[mapId] = 1; _codexDirty = true;
}
function codexRecordSeen(defId) {
  if (!state || !defId) return;
  const s = codexShared();
  if (!s.seen[defId]) { s.seen[defId] = 1; _codexDirty = true; }
}
function codexRecordKill(defId, n = 1) {
  if (!state || !defId) return;
  // 隊友打倒的也記在正在玩的這個人身上（換身中 state 是隊友，隊友的 codex 不會存檔）
  const saved = state;
  state = allyOwnerState() || state;
  let c;
  try { c = ensureCodex(); } finally { state = saved; }
  codexRecordSeen(defId);
  codexAdd('mon', 'firstMon', defId, n);
  c.mon[defId] = (c.mon[defId] || 0) + n;
}
function codexRecordItem(itemId, qty) {
  if (!state || !itemId) return;
  codexAdd('item', 'firstItem', itemId, qty || 1);
}
/* 卡冊限定卡：卡冊抽得到、但來源怪根本沒實裝（打不到）的卡片。
   列在圖鑑卡片分頁最後面、不算收集總數（2026-11-16 隱藏圖鑑拿掉後併進來）。 */
let _albumOnlyCards = null;
function getAlbumOnlyCards() {
  if (_albumOnlyCards) return _albumOnlyCards;
  const drawable = Object.keys(CARDS).filter(k => ITEMS[k] && /卡片$/.test(CARDS[k].name));
  const farmable = new Set();
  Object.entries(MONSTER_CARD_DROPS || {}).forEach(([mon, cd]) => {
    if (MONSTERS[mon] && ITEMS[cd.card]) farmable.add(cd.card);
  });
  Object.values(MONSTERS).forEach(m => (m.drops || []).forEach(d => {
    if (d.item && CARDS[d.item]) farmable.add(d.item);
  }));
  _albumOnlyCards = drawable.filter(c => !farmable.has(c));
  return _albumOnlyCards;
}

// 可收集清單是靜態資料算出來的，只算一次後快取
let _codexPoolCache = null;
function getCodexPool() {
  if (_codexPoolCache) return _codexPoolCache;
  const monSet = new Set();
  /* 不給經驗的怪是調校用的假人（目前只有測試波利），不進圖鑑。
     牠身上掛的掉落物也會跟著不進池——不然圖鑑會出現一件「查得到、但查不到去哪打」的死條目
     （短剑 [4] 就是唯一一件只有測試波利會掉的裝備）。 */
  MAPS.forEach(m => (m.monsters || []).forEach(e => {
    if (MONSTERS[e.id] && (MONSTERS[e.id].exp || 0) > 0) monSet.add(e.id);
  }));
  if (typeof MVP_MAP_DATA !== 'undefined') {
    Object.values(MVP_MAP_DATA).forEach(list => (list || []).forEach(id => { if (MONSTERS[id]) monSet.add(id); }));
  }
  // 無盡之塔開放後，塔裡的怪也收（塔專用、不給經驗的不收；使用者 2027-01-01）
  if (typeof TOWER_OPEN !== 'undefined' && TOWER_OPEN) towerMobIds().forEach(id => { if ((MONSTERS[id].exp || 0) > 0) monSet.add(id); });
  const itemSet = new Set();
  monSet.forEach(id => {
    (MONSTERS[id].drops || []).forEach(d => { if (ITEMS[d.item]) itemSet.add(d.item); });
  });
  if (typeof MONSTER_CARD_DROPS !== 'undefined') {
    Object.entries(MONSTER_CARD_DROPS).forEach(([monId, cd]) => {
      if (monSet.has(monId) && cd && ITEMS[cd.card]) itemSet.add(cd.card);
    });
  }
  Object.values(NPC_SHOPS).forEach(shop => (shop.items || []).forEach(id => { if (ITEMS[id]) itemSet.add(id); }));
  POTION_TIERS.forEach(id => { if (ITEMS[id]) itemSet.add(id); });
  const cardSet = new Set([...itemSet].filter(id => CARDS[id]));
  /* 只有箱子開得到的：各部位轉蛋（js/cash_shop.js GEAR_GACHA）、神秘箱子／神秘紫箱的官方池、卡冊限定卡。
     列在道具／卡片分頁最後面，不算進收集總數（上千件）。使用者 2026-11-16：隱藏圖鑑拿掉，內容併進來 */
  const gacha = new Set();
  const addX = id => { if (ITEMS[id] && !itemSet.has(id) && !CARDS[id]) gacha.add(id); };
  if (typeof GEAR_GACHA !== 'undefined') GEAR_GACHA.forEach(([gid]) => (BOX_POOLS['gear_' + gid].build() || []).forEach(addX));
  ['any', 'violet'].forEach(k => (boxPool(k).ids || []).forEach(addX));
  _codexPoolCache = {
    monsters: [...monSet].sort((a, b) => (MONSTERS[a].level || 0) - (MONSTERS[b].level || 0)),
    items: [...itemSet].filter(id => !CARDS[id]),
    cards: [...cardSet],
    gacha: [...gacha],
    cardsExtra: getAlbumOnlyCards().filter(id => !cardSet.has(id))
  };
  return _codexPoolCache;
}

// 哪些怪會掉這個道具（圖鑑的「取得來源」欄用）
let _codexSourceCache = null;
function getItemSources(itemId) {
  if (!_codexSourceCache) {
    _codexSourceCache = {};
    getCodexPool().monsters.forEach(monId => {
      (MONSTERS[monId].drops || []).forEach(d => {
        (_codexSourceCache[d.item] = _codexSourceCache[d.item] || []).push({ mon: monId, chance: d.chance });
      });
      const cd = (typeof MONSTER_CARD_DROPS !== 'undefined') ? MONSTER_CARD_DROPS[monId] : null;
      if (cd) (_codexSourceCache[cd.card] = _codexSourceCache[cd.card] || []).push({ mon: monId, chance: cd.chance });
    });
  }
  const list = (_codexSourceCache[itemId] || []).slice();
  // 同一隻怪可能同時出現在 drops 與卡片表，取機率高的那筆就好
  const best = {};
  list.forEach(s => { if (!best[s.mon] || best[s.mon].chance < s.chance) best[s.mon] = s; });
  return Object.values(best).sort((a, b) => b.chance - a.chance);
}

/* 這個道具在塔裡誰會掉：[{ mon, chance, text: '無盡之塔 第 101 層' }]，掉落率高的在前 */
function getItemTowerSpots(itemId) {
  if (typeof TOWER_OPEN === 'undefined' || !TOWER_OPEN) return [];
  return getItemSources(itemId).flatMap(s => towerFloorTexts(s.mon).map(text => ({ mon: s.mon, chance: s.chance, text })));
}

/* 哪些地圖有這隻怪，**帶出現率**。

   以前這支只回傳地圖名字的陣列，圖鑑就只能列出一串名字。但一隻怪平均出現在
   3.4 張圖、最多的一隻出現在 32 張，而每張圖的權重從 5% 到 40% 都有——
   沒有出現率的話那串名字幫不上忙，玩家還是不知道該去哪張。

   出現率是 `weight / 該圖權重總和`，跟 spawnMonster() 抽怪用的是同一組數字。
   回傳照出現率由高到低排序，第一筆就是最容易遇到的地方。 */
/* 測試場那種調校用的圖不算「去處」。判斷條件是**怪物完全不給經驗**——
   全庫只有測試波利符合（HP 100 萬、exp 0），寫死地圖 id 反而容易漏。 */
function isCodexFarmable(mapObj) {
  const list = (mapObj && mapObj.monsters) || [];
  return list.some(e => MONSTERS[e.id] && (MONSTERS[e.id].exp || 0) > 0);
}
let _codexMapCache = null;
function getMonsterMaps(monId) {
  if (!_codexMapCache) {
    _codexMapCache = {};
    MAPS.forEach(m => {
      if (m.arena || !isCodexFarmable(m)) return;   // 沉船貨艙之類只進得去一次的不算出沒地
      const list = m.monsters || [];
      const total = list.reduce((a, e) => a + (e.weight || 0), 0);
      list.forEach(e => {
        (_codexMapCache[e.id] = _codexMapCache[e.id] || []).push({
          id: m.id, name: m.name,
          weight: e.weight || 0,
          pct: total > 0 ? (e.weight || 0) / total * 100 : 0,
        });
      });
    });
    /* MVP 的出沒地圖（#108）。MVP **不在** `MAPS[*].monsters` 裡——牠們住在
       `MVP_MAP_DATA[地圖id] = [BOSS id…]`，所以上面那圈一隻都掃不到，
       圖鑑的「出沒地圖」只能印「無（需開啟 BOSS 模式）」，玩家根本不知道要去哪找。

       機率照 spawnMonster() 的實際規則算：開了 BOSS 模式之後，每次補怪有 20%
       抽 MVP，再從該圖的 MVP 清單裡均分。標上 `mvp: true` 讓 UI 標示
       「要開 BOSS 模式」——沒開的話這一格永遠不會發生。 */
    if (typeof MVP_MAP_DATA !== 'undefined') {
      const byId = {};
      MAPS.forEach(m => { byId[m.id] = m; });
      Object.keys(MVP_MAP_DATA).forEach(mapId => {
        const m = byId[mapId];
        if (!m) return;
        const list = MVP_MAP_DATA[mapId] || [];
        if (!list.length) return;
        list.forEach(id => {
          if (!MONSTERS[id] || (m.monsters || []).some(o => o.id === id)) return;   // 同一張圖也當一般怪的，上面那圈已經列過
          (_codexMapCache[id] = _codexMapCache[id] || []).push({
            id: m.id, name: m.name, weight: 0,
            pct: (MONSTERS[id].isMvp ? MVP_SPAWN_CHANCE_PCT : MINIBOSS_SPAWN_CHANCE_PCT) * (mobFieldOn(m) || !m.monsters.length ? MOB_FIELD_BOSS_SCALE : 1) / list.filter(x => MONSTERS[x] && !!MONSTERS[x].isMvp === !!MONSTERS[id].isMvp).length,
            mvp: true,
          });
        });
      });
    }
    Object.values(_codexMapCache).forEach(a => a.sort((x, y) => y.pct - x.pct));
  }
  return _codexMapCache[monId] || [];
}

/* 「這個道具去哪裡打」——把 道具→掉落率→怪物→出現率→地圖 整條鏈接完。

   圖鑑以前列到「哪隻怪會掉」就停了，玩家還得自己再去查那隻怪在哪張圖。
   這裡直接攤平成一行一個去處，照**出現率**排序（使用者 2026-08-15 指定；
   另一個選項是照期望效率排，但那要把擊殺速度算進來，先不做）。 */
function getItemFarmSpots(itemId) {
  const out = [];
  getItemSources(itemId).forEach(s => {
    getMonsterMaps(s.mon).forEach(m => {
      out.push({ mapId: m.id, mapName: m.name, spawnPct: m.pct, mon: s.mon, dropChance: s.chance });
    });
    /* MVP 的出沒地圖**已經包含在 getMonsterMaps() 裡了**（#108 那次補的）。
       這裡以前還有一段自己再掃一次 MVP_MAP_DATA 的程式，是 #108 之前寫的，
       後來沒跟著拿掉——結果同時掛在一般配怪表與 MVP 名單上的怪
       （鴞梟男爵那種）每張地圖會列兩行，一行普通一行 👑，看起來像資料錯了。 */
  });
  return out.sort((a, b) => b.spawnPct - a.spawnPct);
}

function getCodexProgress() {
  const pool = getCodexPool();
  const c = codexShared();
  const count = (ids, book) => ids.reduce((n, id) => n + (book[id] ? 1 : 0), 0);
  return {
    monsters: { found: count(pool.monsters, c.seen), killed: count(pool.monsters, c.mon), total: pool.monsters.length },
    items: { found: count(pool.items, c.item), total: pool.items.length },
    cards: { found: count(pool.cards, c.item), total: pool.cards.length }
  };
}

/* 高密度鈽鐳礦石／高密度鈣礦石（原自創「以太」礦）：只有 MVP（王）會掉，機率依王的等級分三段。
   兩種各自獨立擲骰，所以同一隻王有機會兩種都掉。 */
const ETHER_DROP_RATES = [
  { minLevel: 99, chance: 0.05 },
  { minLevel: 50, chance: 0.01 },
  { minLevel: 0,  chance: 0.001 }
];
function getEtherDropChance(monDef) {
  if (!monDef || !monDef.isBoss) return 0;
  const lv = monDef.level || 0;
  const tier = ETHER_DROP_RATES.find(t => lv >= t.minLevel);
  return tier ? tier.chance : 0;
}
/* 從掉落表裡挑一樣，**照各自的掉落率加權**（#109）。

   偷竊與貪婪本來是 `drops[Math.floor(rng() * drops.length)]`——**均分**，
   完全無視掉落率。虎王的掉落表有 11 項，虎王卡片的正常掉落率是 0.05%，
   均分之下被挑中的機率是 9.1%，**182 倍**；火靈原石（賣 1500）0.23% → 9.1%，40 倍。
   偷竊 Lv10 有 62% 觸發率，等於卡片的實際到手率變成正常掉落的一百多倍——
   使用者 2026-08-16 回報「偷竊獲得高價物的機率太高」就是這個。

   加權之後，稀有度的相對關係跟正常掉落一致：虎王卡片佔 0.05/135.5 ≈ 0.037%。 */
function pickWeightedDrop(drops) {
  const list = (drops || []).filter(d => d && d.item && d.chance > 0);
  if (!list.length) return null;
  const total = list.reduce((a, d) => a + d.chance, 0);
  let r = rng() * total;
  for (const d of list) { r -= d.chance; if (r <= 0) return d; }
  return list[list.length - 1];   // 浮點誤差的保險
}

function rollEtherDrop(monDef, got) {
  const chance = getEtherDropChance(monDef);
  if (chance <= 0) return;
  ['hd_bradium', 'hd_carnium'].forEach(id => {
    if (rng() < chance) {
      addItem(id, 1, 'mob');
      // got：打倒 MVP 時收集 MVP 道具（killMonster），訊息改成跟其他 MVP 道具同一種標示
      logMsg(got ? `👑 MVP 道具 ${monDef.name} 掉落了 ${ITEMS[id].name}！` : `✨ MVP 掉落！獲得了 ${ITEMS[id].name}！`, 'loot');
      if (got) got.push(id);
    }
  });
}

/* ---------------- 頭目擊殺紀錄（#137）----------------

   離線結算以前完全不會遇到 MVP：`computeOfflineProgress()` 的怪物池只有
   `map.monsters`，一整晚掛下來連一隻頭目都碰不到，BOSS 模式的獎勵等於離線拿不到。

   要補上就得回答一個問題：**這個角色到底打不打得動那隻頭目？**
   模擬算得出 DPS，但算不出「會不會被打死」——現在的離線抽樣裡怪物根本不還手。
   對雜魚無所謂，對 ATK 三千多、血量百萬起跳的 MVP 就是整件事的關鍵。

   所以改用一個模擬偽造不了的證據：**實際殺過**。
   `state.bossKills[怪物id] = { n, lastMs, bestMs, at }`
     n       殺過幾次（≥1 就是離線的通行證）
     lastMs  最近一次的擊殺耗時 → **離線用這個算**
     bestMs  歷史最快 → 圖鑑顯示用（使用者要求）

   離線用 lastMs 而不是 bestMs：使用者選的是「就讓它舊著，下次線上打一隻就更新」，
   最近一次反映的是現在的裝備，也不會被「某次帶滿隊友刷出的最佳紀錄」灌水。
   換裝變強之後紀錄會暫時偏慢，線上再打一隻就跟上——保守的方向錯了不會出事。

   耗時從**出現**量到死（monObj.spawnedAt），中間被雜魚分掉的攻擊、喝水、
   放輔助的空檔全部算進去。那才是真實產出速度，離線本來就該照那個給。 */
/* 頭目擊殺紀錄：state.bossKills[怪物id][0] = { n, lastMs, bestMs, at }。
   [0] 那層是以前分打寶三模式留下的格子（打寶模式已移除），存檔沿用不搬。 */
function ensureBossKills(st) {
  const s = st || state;
  if (!s.bossKills) s.bossKills = {};
  return s.bossKills;
}
// 最早一版是一隻怪一份平鋪紀錄，搬進 [0]
function migrateBossKills(st) {
  const log = (st && st.bossKills);
  if (!log) return;
  Object.keys(log).forEach(id => {
    const v = log[id];
    if (!v || typeof v !== 'object') { delete log[id]; return; }
    if (typeof v.lastMs === 'number' || typeof v.n === 'number') log[id] = { 0: v };
  });
}
function bossKillRecord(monId, st) {
  const s = st || state;
  const per = s && s.bossKills && s.bossKills[monId];
  return (per && per[0]) || null;
}
function recordBossKillTime(owner, monKey, def, monObj) {
  if (!owner || !def || !def.isBoss) return;
  const at = monObj && monObj.spawnedAt;
  if (!at) return;                      // 舊存檔留在場上的怪沒有這一格，跳過
  let ms = gameNow() - at;
  // 挑戰不到 1 秒打贏記成 1 秒：以前整筆不記，解鎖了卻不能討伐、離線也沒有（使用者 2026-12-26）
  if (monObj.challenge && !monObj.fieldBoss) ms = Math.max(BOSS_KILL_MIN_MS, ms);
  /* 下限擋掉不合理的紀錄：GM 秒殺、測試造出來的假怪、以及同一拍連續結算。
     沒有下限的話一次 0ms 的紀錄會讓離線變成無限刷。 */
  if (!(ms >= BOSS_KILL_MIN_MS)) return;
  const log = ensureBossKills(owner);
  const per = log[monKey] || (log[monKey] = {});
  const cur = per[0] || { n: 0, lastMs: 0, bestMs: 0, at: 0 };
  cur.n++;
  cur.lastMs = ms;
  cur.bestMs = cur.bestMs > 0 ? Math.min(cur.bestMs, ms) : ms;
  cur.at = gameNow();
  per[0] = cur;
}
const BOSS_KILL_MIN_MS = 1000;
/* 讀檔：已解鎖卻沒有擊殺時間的補成 1 秒。解鎖只來自打贏挑戰，沒紀錄就是以前不到 1 秒打贏被丟掉的 */
function backfillBossKills(st) {
  Object.keys(st.bossUnlocked || {}).forEach(id => {
    if (!st.bossUnlocked[id] || !MONSTERS[id]) return;
    const per = ensureBossKills(st)[id];
    if (per && Object.values(per).some(x => x && x.bestMs > 0)) return;
    st.bossKills[id] = { 0: { n: 1, lastMs: BOSS_KILL_MIN_MS, bestMs: BOSS_KILL_MIN_MS, at: gameNow() } };
  });
}

/* 等級差 = 怪物等級 − 自己的 Base 等級。只乘經驗，不乘掉落。
   16 以上 40%；10 等是 140%，往上每等少 5% 直到 15 等 115%；
   3 等 105% 到 9 等 135%；−5～2 是 100%；再往下照表遞減，−31 以下 10%。 */
function levelGapExpRate(monsterLevel, baseLevel) {
  const gap = (monsterLevel || 1) - (baseLevel || 1);
  if (gap >= 16) return 0.4;
  if (gap >= 10) return 1.4 - (gap - 10) * 0.05;
  if (gap >= 3) return 1 + (gap - 2) * 0.05;
  if (gap >= -5) return 1;
  if (gap >= -10) return 0.95;
  if (gap >= -15) return 0.9;
  if (gap >= -20) return 0.85;
  if (gap >= -25) return 0.6;
  if (gap >= -30) return 0.35;
  return 0.1;
}
let _hurtCredit = null;
let _offlineSampling = false;
let _sampleDmgBy = null;
function monsterDamageKey() {
  if (_hurtCredit) return _hurtCredit;
  if (_allyActing && _allyActing._slot != null) return String(_allyActing._slot);
  return 'self';
}
function noteMonsterDamage(mon, dmg, passive) {
  let n = Number(dmg) || 0;
  if (!mon || !(n > 0)) return;
  const edge = typeof dodgeEdgeMult === 'function' ? dodgeEdgeMult() : 1;   // 手操驚險閃過紅圈的增傷
  if (edge > 1) { const more = Math.round(n * (edge - 1)); mon.hp -= more; n += more; }
  /* 魔法反射（怪物的 NPC_MAGICMIRROR）：這一下魔法彈回施法者，怪不掉血。
     每個呼叫點都是先記帳再扣血，所以這裡先把血補回去、不記傷害，接著那一下扣掉剛好抵銷 */
  const mm = _hitKind === 'magic' ? monBuff(mon, 'mmirror') : 0;
  if (mm > 0 && rng() * 100 < mm) {
    mon.hp += n;
    const def = MONSTERS[mon.defId] || {};
    const back = Math.max(1, Math.round(mitigatePlayerIncoming(n, state.mdefHard, state.mdefSoft)));
    state.hp = Math.max(1, state.hp - back);   // 跟反射盾一樣不會被自己的魔法打死
    logMsg(`💠 ${def.name || '怪物'} 的魔法反射把你的魔法彈了回來，你受到 ${back} 點傷害！`);
    if (typeof showPlayerFloat === 'function') showPlayerFloat('-' + back, 'element-bad');
    return;
  }
  if (mon.charmUntil) delete mon.charmUntil;   // 眨眼之誘：受到傷害就解除
  if (!passive) breakFreezeOnDamage(mon);      // 冰凍、石化：受到傷害就解除（中毒、出血這類持續傷害不算）
  if (!mon._dmgBy) mon._dmgBy = {};
  const key = monsterDamageKey();
  mon._dmgBy[key] = (mon._dmgBy[key] || 0) + n;
  if (_sampleDmgBy) _sampleDmgBy[key] = (_sampleDmgBy[key] || 0) + n;
  if (typeof dojoStatDealt === 'function') dojoStatDealt(mon, n);   // 道館戰鬥統計（js/dojo.js）
}
/* 怪打到人（玩家或換身中的隊友）：道館戰鬥統計記承受傷害、被誰用什麼打倒（js/dojo.js） */
function noteTakenDamage(victim, dmg, mon, what) {
  if (victim === state && victim.sitting && !_allyActing && dmg > 0) playerStandUp('💥 被打了，站起來！');
  if (typeof dojoStatTaken === 'function') dojoStatTaken(victim, dmg, mon, what);
}
/* 卡片、裝備、經驗 buff 吃「拿到這份經驗的那個人」。 */
function memberKillExpMult(def) {
  const race = (def && def.race && state.cardExpRace && state.cardExpRace[def.race]) || 0;
  return (1 + race)
    * (1 + ((buffMult('exp').flatBonus) || 0) / 100)
    * (1 + getCardBonus('expAllPct') / 100);
}
function partyMemberKey(member, owner) {
  return member === owner ? 'self' : String(member._slot);
}
function partyExpContext(owner, excludeSlots) {
  const skip = {};
  (excludeSlots || []).forEach(s => { skip[String(s)] = true; });
  const allies = ((owner && owner.allies) || []).filter(a => a && !isCompanion(a) && allyOnThisMap(a) && !skip[String(a._slot)]);   // 同伴不分經驗
  const roster = [owner].concat(allies);
  const levels = roster.map(p => p.baseLevel || 1);
  const spread = levels.length ? Math.max.apply(null, levels) - Math.min.apply(null, levels) : 0;
  const active = roster.filter(p => p === owner || !p._downed);
  const n = Math.max(1, active.length);
  const even = spread <= 15;
  return { roster, active, n, spread, even, evenShare: (0.8 + n * 0.2) / n };
}
function partyMemberShare(ctx, member, owner, dmgBy) {
  const key = partyMemberKey(member, owner);
  if (!ctx.active.some(m => partyMemberKey(m, owner) === key)) return 0;
  if (ctx.even) return ctx.evenShare;
  const by = dmgBy || {};
  let total = 0;
  ctx.active.forEach(m => { total += by[partyMemberKey(m, owner)] || 0; });
  /* 沒有傷害紀錄（討伐首領是計時結算，王身上沒記誰打多少）：照人頭均分。
     以前全給玩家、隊友 0（盤查 H1） */
  if (!(total > 0)) return 1 / ctx.n;
  return (by[key] || 0) / total;
}
function quoteMemberKill(member, owner, def, share) {
  const run = () => {
    const rate = levelGapExpRate(def.level || 1, state.baseLevel || 1) * memberKillExpMult(def) * share;
    return {
      base: Math.round((def.exp || 0) * rate),
      job: Math.round((def.jobExp || 0) * rate),
    };
  };
  if (member === owner) return withOwner(run);
  return withAlly(member, run);
}
function grantQuotedExp(member, owner, quoted) {
  const q = quoted || { base: 0, job: 0 };
  if (member !== owner && (!(q.base > 0) && !(q.job > 0))) {
    writeAllyProgress(member);
    return q;
  }
  if (!(q.base > 0) && !(q.job > 0)) return q;
  let got;
  // 公會上繳：先從基礎經驗扣給公會（js/guild.js）
  const tax = b => (typeof guildTaxExp === 'function' ? guildTaxExp(b) : b);
  if (member === owner) got = withOwner(() => gainExp(tax(q.base), q.job));
  else {
    got = gainExpForAlly(member, withAlly(member, () => tax(q.base)), q.job);
    if (member.hp > member.maxHp) member.hp = member.maxHp;
    if (member.sp > member.maxSp) member.sp = member.maxSp;
    writeAllyProgress(member, got);
  }
  return got || q;
}
function distributeKillExp(def, monObj) {
  if (_offlineSampling || !def) return { base: 0, job: 0 };
  const owner = _allyActing ? allyOwnerState() : state;
  const ctx = partyExpContext(owner);
  const dmgBy = (monObj && monObj._dmgBy) || {};
  let ownerGot = { base: 0, job: 0 };
  ctx.active.forEach(member => {
    const share = partyMemberShare(ctx, member, owner, dmgBy);
    const quoted = quoteMemberKill(member, owner, def, share);
    const got = grantQuotedExp(member, owner, quoted);   // 經驗書倍率後的實得量
    if (member === owner) ownerGot = got;
  });
  ctx.roster.forEach(member => {
    if (member !== owner && ctx.active.indexOf(member) < 0) writeAllyProgress(member);
  });
  return ownerGot;
}
function partyExpStatusText() {
  const ctx = partyExpContext(state);
  const away = (state.allies || []).filter(a => a && !allyOnThisMap(a)).length;
  let text;
  if (ctx.n <= 1) text = '單人：這張圖的經驗先乘自己的等級差。';
  else if (ctx.even) {
    const pct = Math.round(ctx.evenShare * 1000) / 10;
    text = `均分中：在場 ${ctx.n} 人，每人 ${pct}%，再乘自己的等級差。`;
  } else {
    text = `不能均分：隊內等級差 ${ctx.spread} 等（超過 15）。依這隻怪的傷害比例，沒打到是 0。`;
  }
  if (away) text += ` 另有 ${away} 人不在這張圖，各自打自己的地圖。`;
  return text;
}
function previewMemberKill(member) {
  const mon = state.monster || (state.monsters && state.monsters[0]);
  const def = mon && MONSTERS[mon.defId];
  if (!def) return null;
  const owner = state;
  const ctx = partyExpContext(owner);
  const share = partyMemberShare(ctx, member, owner, mon._dmgBy);
  return quoteMemberKill(member, owner, def, share);
}

function killMonster(def, monObj) {
  /* 同一隻只能結算一次。

     #58 之後普攻的尾端多了幾個「打完再補一刀」的被動（傷害增壓／巧打／黑暗瞬間），
     那些函式自己會在目標歸零時呼叫 killMonster，回到 playerAttack 又有一段
     `if (target.hp <= 0) killMonster(...)`——同一隻怪被結算兩次，
     經驗、鋅幣、掉落、卡片、圖鑑全部發雙份。加一道旗子把它擋掉。 */
  if (monObj) {
    if (monObj._killed) return;
    monObj._killed = true;
    mobFieldOnKill(monObj);   // 地圖族群：排重生
    if (monObj.tw) towerKill(monObj);   // 無盡之塔：扣這一層剩幾隻
    // 挑戰首領（T51）：結算挑戰；重複挑戰不給獎勵，直接結束
    if (typeof bossChallengeKill === 'function' && bossChallengeKill(def, monObj)) return;
    noteTravelKill();
    if (typeof playMonsterDie === 'function') playMonsterDie(monObj.id);
  }
  // 召喚專用版護衛（官方 G_ 怪）：不給經驗、鋅幣、掉落
  if (monObj && monObj.noLoot) { removeKilledFromField(monObj); return; }
  // 支線任務的專用魔物（js/side_quests.js）：給經驗與任務道具
  if (def && def.quest) { sqMobKill(def, monObj); removeKilledFromField(monObj); return; }
  // 虛擬對手（T51 第 5 期）：不給經驗、掉落、圖鑑，交給對戰結算
  if (def && def.isVirtual) { removeKilledFromField(monObj); if (typeof onVirtualFoeKilled === 'function') onVirtualFoeKilled(def, monObj); return; }
  // 查表一律用 MONSTERS 的 key，不要用 def.id：有 72 隻怪的 def.id 帶著去重時加上的底線
  // 後綴（例如 poring 的 def.id 是 'poring_'），拿 def.id 去查 MONSTER_CARD_DROPS 會落空，
  // 波利/綠棉蟲/小惡魔/耳語的卡片因此一直掉不出來。所有呼叫端都有傳 monObj，用它的 defId 最準。
  const monKey = (monObj && monObj.defId) || def.id;
  /* 隊友打死的怪，鋅幣、掉落、圖鑑仍記在正在玩的這個人身上。
     經驗改走 distributeKillExp：同圖均分或依傷害比例，各自乘自己的等級差。 */
  const acting = _allyActing;
  const owner = acting ? allyOwnerState() : state;
  if (!(monObj && monObj.fieldBoss)) recordBossKillTime(owner, monKey, def, monObj);   // 實際開打的不記：離線的基礎時間只認挑戰
  const ownerGot = distributeKillExp(def, monObj);
  const gotExp = ownerGot.base;
  const gotJobExp = ownerGot.job;
  /* 擊殺與經驗一律走**戰鬥欄**（#100）。不指定的話會跟著當下的來源跑——
     主動技能打死的進技能欄、被動追擊打死的也進技能欄，同一批經驗訊息散在兩格裡。
     那是戰果不是技能說明，集中在左邊才看得出這一趟賺了多少。 */
  logMsg(`擊敗了 ${def.name}！獲得 ${gotExp} 經驗與 ${gotJobExp} 職業經驗。`, 'exp');
  codexRecordKill(monKey);
  /* 打贏 MVP 的音效（#146）。只認正牌 MVP，迷你王不放——
     迷你王在 #147 之後是獨立的一類，出現頻率高得多，每隻都放會變成背景音。 */
  if (def.isMvp && !acting && typeof playEventSfx === 'function') playEventSfx('mvp');
  if (def.isMvp && typeof addMvpPoints === 'function') addMvpPoints(1);
  if (typeof questCount === 'function') {
    questCount('kill', 1); if (def.isMvp) questCount('mvp', 1);   // 全帳號一份，隊友打的也算在這裡
  }
  if (typeof addKillPoints === 'function') addKillPoints(1);
  const goldGain = Math.round(mobZeny(def.level) * buffMult('gold').mult);
  owner.gold += goldGain; if (owner === state) zenyIn('mob', goldGain);
  if (owner.dpsTracker) {
    const t = owner.dpsTracker;
    t.kills++; t.exp += gotExp; t.jobExp += gotJobExp; t.gold += goldGain;
  }
  liveRateAdd(owner, gotExp, gotJobExp, goldGain, !!(monObj && monObj._trapKill), (monObj && monObj.hate) || 0);
  mapHateKill(owner, monObj);
  // 吸魂術（#63）：擊殺就回固定 SP，不分種族也不分擊殺方式
  if (state.spOnKillFlat) {
    state.sp = Math.min(state.maxSp, state.sp + state.spOnKillFlat);
  }
  // 卡片：近距離擊殺某種族回 SP（官方限定近戰，本作以「沒裝弓」為準）
  const spKill = (def.race && state.cardSpOnKillRace && state.cardSpOnKillRace[def.race]) || 0;
  if (spKill && !isBowWeapon(getEquipBaseItemId('weapon'))) {
    state.sp = Math.min(state.maxSp, state.sp + spKill);
  }
  /* 卡片：近距離物理擊殺時回固定 HP（七彩飛龍 100、殭屍屠戮者 50）。
     跟上面回 SP 那條同一個「近戰」判準——沒裝弓就算近戰。
     這批卡片的設計是「回復力歸零，改成靠擊殺回血」，所以是站著回不了血、
     打得動才活得下去，兩半要一起看（見 hpRegenPct）。 */
  /* 魔法擊殺（最後一擊是魔法技能）回 SP／HP、遠距離擊殺（裝弓）回 SP
     （rAthena bMagicSPGainValue／bMagicHPGainValue／bLongSPGainValue） */
  {
    const bow = isBowWeapon(getEquipBaseItemId('weapon'));
    const sp = (state._lastDmgMagic ? getCardBonus('spOnMagicKill') : 0) + (!state._lastDmgMagic && bow ? getCardBonus('spOnRangedKill') : 0);
    const hp = state._lastDmgMagic ? getCardBonus('hpOnMagicKill') : 0;
    if (sp) state.sp = Math.min(state.maxSp, state.sp + sp);
    if (hp && state.hp > 0) state.hp = Math.min(state.maxHp, state.hp + hp);
  }
  const hpKill = state.cardHpOnMeleeKill || 0;
  if (hpKill && state.hp > 0 && !isBowWeapon(getEquipBaseItemId('weapon'))) {
    const before = state.hp;
    state.hp = Math.min(state.maxHp, state.hp + hpKill);
    if (state.hp > before && typeof showPlayerFloat === 'function') showPlayerFloat('+' + (state.hp - before), 'heal');
  }
  /* 掉落率加成。夾在 1 以下：本來就 100% 的掉落乘上去沒有意義，
     而 >1 的機率會讓「稀有度」在偷竊那類加權計算裡失真。 */
  const dropMult = (1 + getCardBonus('dropPct') / 100) * candyMult('dropboost')   // 裝備掉寶率（快樂氣球+10%）+ 掉寶糖
    * (1 + (owner.passiveDropPct || 0) / 100)                                              // 馴鷹術
    * (monObj && monObj._trapKill ? 1 + (owner.trapLootPct || 0) / 100 : 1)               // 陷阱探查
    * mapHateDropMult(monObj && monObj.hate);                                             // 地圖仇恨
  /* MVP 道具（使用者 2026-12-12：原作會另外寫「取得 MVP 道具」）。本作 MVP 只有一份掉落表，
     沒有另外的 MVP 獎勵，所以把 MVP 自己掉的東西（含卡片）都當 MVP 道具標出來：掉寶欄加 👑，戰鬥欄多一行彙總 */
  const mvpGot = def.isMvp ? [] : null;
  (def.drops || []).forEach(d => {
    if (rng() < Math.min(1, d.chance * dropMult)) { logDrop(def, d.item, d.chance, !!mvpGot); addMobDropLog(d.item, def); if (mvpGot) mvpGot.push(d.item); }
  });
  if (!isRoamingBoss(monObj)) rollEtherDrop(def, mvpGot);
  // 脅持：擊殺 5%~25% 立刻生下一隻（跳過生怪等待）
  const intim = skillLv('rg_intimidate');
  if (intim && rng() * 100 < 5 * intim) owner.lastSpawnTime = 0;
  // 製作箭：擊殺 10% 回收 1 支目前裝備的箭
  if (skillLv('ac_makingarrow') && getEquippedAmmoId() && rng() < 0.1) addItem(getEquippedAmmoId(), 1, 'mob');
  // 偷竊被動：擊敗怪物時機率額外掉落一份道具（照掉落率加權，見 pickWeightedDrop）
  const stealPct = (state.stealChance || 0) + ((monObj && monObj._stealMark) || 0);   // _stealMark／_greedMark：裝備自動念咒
  if (stealPct && def.drops && def.drops.length > 0 && rng() * 100 < stealPct) {
    const stolen = pickWeightedDrop(def.drops);
    if (stolen) {
      const stolenName = ITEMS[stolen.item] ? ITEMS[stolen.item].name : stolen.item;
      logMsg(`🗡️ 偷竊發動！額外獲得了 ${stolenName}！`, 'loot');
      addMobDropLog(stolen.item, def);
    }
  }
  // 尋找礦石被動：擊敗怪物時機率額外獲得隨機屬性礦石（供屬性石製造使用）
  if (state.hasFindingOreProc && rng() * 100 < state.findingOreChance) {
    const orePool = ['boody_red', 'crystal_blue', 'wind_of_verdure', 'yellow_live'];
    const ore = orePool[Math.floor(rng() * orePool.length)];
    addItem(ore, 1, 'mob');
    logMsg(`⛏️ 尋找礦石發動！額外獲得了 ${ITEMS[ore].name}！`, 'loot');
  }
  // 貪婪被動：擊敗怪物時機率多獲得一份戰利品（跟偷竊同一套加權）
  const greedPct = Math.max(state.hasGreedProc ? state.greedChance : 0, (monObj && monObj._greedMark) || 0);
  if (greedPct && def.drops && def.drops.length > 0 && rng() * 100 < greedPct) {
    const bonus = pickWeightedDrop(def.drops);
    if (bonus) {
      const bonusName = ITEMS[bonus.item] ? ITEMS[bonus.item].name : bonus.item;
      logMsg(`💰 貪婪發動！額外獲得了 ${bonusName}！`, 'loot');
      addMobDropLog(bonus.item, def);
    }
  }
  // 卡片附加掉落（箱子、料理、精煉素材那一批）
  tryCardKillDrops(def);
  // 卡片掉落
  const cardDrop = MONSTER_CARD_DROPS[monKey];
  if (cardDrop && rng() < Math.min(1, cardDrop.chance * dropMult)) {
    addItem(cardDrop.card, 1, 'mob');
    const card = CARDS[cardDrop.card];
    logMsg(`${mvpGot ? '👑 MVP 道具 ' : ''}🃏 ${def.name} 掉落了稀有的 ${card.name}！（掉寶率 ${dropRateText(cardDrop.chance)}）`, 'loot');
    if (mvpGot) mvpGot.push(cardDrop.card);
  }
  if (mvpGot) {
    const nm = id => (ITEMS[id] && ITEMS[id].name) || (CARDS[id] && CARDS[id].name) || id;
    logMsg(mvpGot.length ? `👑 MVP！取得 MVP 道具：${mvpGot.map(nm).join('、')}` : `👑 MVP！打倒了 ${def.name}（這次沒有掉 MVP 道具）`, 'main');
    if (typeof showMvpBanner === 'function') showMvpBanner(def, mvpGot);
  }
  if (typeof rollGachaShard === 'function') rollGachaShard(def);   // 轉蛋碎片（js/cash_shop.js）
  if (typeof rollGodlyMat === 'function' && !isRoamingBoss(monObj)) rollGodlyMat(def);   // 神器材料（js/godly_mats.js）
  removeKilledFromField(monObj);
}

// 掉寶欄：掉了什麼＋官方掉寶率（不含加成）
function dropRateText(ch) {
  const p = ch * 100;
  return (p >= 1 ? +p.toFixed(2) : +p.toPrecision(2)) + '%';
}
function logDrop(def, itemId, chance, mvp) {
  const it = ITEMS[itemId];
  logMsg(`${mvp ? '👑 MVP 道具 ' : '📦 '}${def.name} 掉落了 ${it ? it.name : itemId}（掉寶率 ${dropRateText(chance)}）`, 'loot');
}

/* 從怪物列表中移除
   屍體要從**玩家**那份 monsters 移除。
   `state.monsters = state.monsters.filter(...)` 是重新綁定屬性，換身期間綁到的是
   隊友快照的 `monsters`，玩家那邊的陣列原封不動——實測結果是隊友打死一隻之後，
   怪還掛在場上，隊友接著對屍體揮空（靠 `_killed` 旗標才沒發雙份獎勵）。
   首領倒下時護衛一起消失（官方 mob_deleteslave），不給獎勵。 */
function removeKilledFromField(monObj) {
  const field = allyOwnerState();
  if (monObj && field.monsters) {
    field.monsters = field.monsters.filter(m => m.id !== monObj.id && m.slaveOf !== monObj.id);
  } else if (field.monsters && field.monsters.length > 0) {
    field.monsters.shift();
  }
  field.monster = field.monsters && field.monsters.length > 0 ? field.monsters[0] : null;
}

/* 死亡自動復活：復活術優先，若冷卻中或SP不足才輪到捨身取義。

   俄塞里斯卡片（#17）「復活時 HP 與 SP 全部恢復」只影響**這裡**。
   被抬回安全區那條路徑（onPlayerDown）本來就已經 HP/SP 全滿，
   官方那句話針對的正是「原地復活但只回一小截血」的復活術。 */
/* 攻城戰（js/gvg.js）與敵方隊伍（noRevive）：倒下就出局，沒有任何復活（使用者 2026-11-13，比照原版倒下就離開地圖） */
function reviveBlocked() { const o = allyOwnerState(); return !!(o && (o.gvg || o.noRevive)); }
function tryAutoRevive() {
  if (state._fallen) return true;   // 已經躺著等人扶
  if (reviveBlocked()) return false;
  const now = gameNow();
  const full = () => { state.hp = state.maxHp; state.sp = state.maxSp; };
  if (state.hasAutoRevive2 && now >= (state.autoRevive2ReadyAt || 0)) {
    state.autoRevive2ReadyAt = now + state.autoRevive2CooldownSec * 1000;
    state.hp = Math.max(1, Math.round(state.maxHp * state.autoRevive2HpPct / 100));
    if (state.cardReviveFull) full();
    logMsg(`✨ 捨身取義發動！原地復活，恢復了${state.cardReviveFull ? '全部' : state.autoRevive2HpPct + '%'} HP！`);
    return true;
  }
  /* 復活術：照一般技能施放（詠唱、延遲、沉默都算），放完之前主角躺著，隊友繼續打。
     道館與塔有自己的倒地續戰（js/dojo.js），單挑倒下就結束，只有當下就放得出來才救得到 */
  if (state.dojo || towerInside() || !allyReviverReady()) return false;
  state.hp = 0;
  state._fallen = { at: now, mapId: state.mapId };
  if (state.casting) interruptCast('倒地');
  allyAliveList().forEach(a => { if (!(state.hp > 0) && canResurrect(a)) withAlly(a, () => castSkill(reviveSkillOf(a).id)); });
  if (state.hp > 0) return true;
  if (state.vDuel) { state._fallen = null; return false; }
  logMsg('💀 你倒下了！隊友準備用復活術扶你。');
  return true;
}
/* 勾了自動施放、已經學會的復活類技能（復活術、死亡峽谷） */
function reviveSkillOf(a) {
  const on = a.autoSupportSkills || {};
  const id = Object.keys(on).find(k => on[k] && SKILLS[k] && SKILLS[k].type === 'resurrection' && withAlly(a, () => skillLv(k)));
  return id ? SKILLS[id] : null;
}
// 這位隊友付得起、等一下就能放（正在詠唱或延遲中也算）
function canResurrect(a) {
  const sk = reviveSkillOf(a);
  if (!sk) return false;
  return withAlly(a, () => {
    const lv = skillLv(sk.id);
    return state.sp >= skillSpCost(sk, lv) && (!skillItemCost(sk, lv) || sageCanPay(sk.costItems, sk.costQty || 1));
  });
}
function allyReviverReady() { return allyAliveList().some(canResurrect); }
const FALLEN_WAIT_MS = 15000;
/* 主角倒下等隊友扶（野外、挑戰首領）：隊友、怪物照跑；沒人能扶、等太久就抬回城 */
function fallenTick() {
  const f = state._fallen, now = gameNow();
  if (!f || f.mapId !== state.mapId || now - f.at >= FALLEN_WAIT_MS || !allyReviverReady()) { state._fallen = null; onPlayerDown(); return; }
  partyFightOnTick(now, () => !!state._fallen);
}
/* 主角被扶起來：倒地的計時、普攻累積都歸零 */
function raiseOwner(pct) {
  const owner = allyOwnerState();
  owner.hp = Math.max(1, Math.round(owner.maxHp * pct / 100));
  if (owner.cardReviveFull) { owner.hp = owner.maxHp; owner.sp = owner.maxSp; }
  owner._fallen = null;
  [owner.dojo, owner.tower].forEach(d => { if (d) d.downAt = 0; });
  owner.lastAttackTime = gameNow(); owner.attackAccumulator = 0;
  withOwner(() => recomputeDerived(false));
}

/* 離線中倒地：不寫戰鬥紀錄，直接全隊回城、補滿 */
function offlineDownToTown() {
  state.deaths = (state.deaths || 0) + 1;
  const downMap = state.mapId;
  state.mapId = respawnMapId(downMap);
  clearGround();
  if (typeof townEnter === 'function') townEnter(state.mapId);
  const pf = state.partyFollow; state.partyFollow = true;
  movePartyWith(downMap);
  state.partyFollow = pf;
  reviveAlliesInTown();
  state.monsters = [];
  state.hp = state.maxHp; state.sp = state.maxSp;
}
/* 主城副本區報名的場地：沒有連到任何城鎮，倒下一律回主城 */
function instanceArena(mapId) {
  return [typeof GMT_ARENA !== 'undefined' && GMT_ARENA, typeof DOJO_MAP !== 'undefined' && DOJO_MAP, typeof TOWER_MAP !== 'undefined' && TOWER_MAP,
    typeof GVG_MAP !== 'undefined' && GVG_MAP].includes(mapId)
    || (typeof gldCastleOf === 'function' && !!gldCastleOf(mapId));   // 公會地城也不接世界地圖
}
function onPlayerDown() {
  if (shipOn()) { state.hp = state.maxHp; return; }   // 沉船劇情中不會倒地
  if (state.gvg && typeof gvgOnPlayerDown === 'function' && gvgOnPlayerDown()) return;   // 攻城中：留在城裡，隊友繼續
  if ((state.dojo || towerInside()) && typeof dojoOnPlayerDown === 'function' && dojoOnPlayerDown()) return;   // 道館：隊友還站著就繼續
  // 單挑、魔法大賽：先用「倒下了」收尾，不然下面送回城會被當成「離開了地圖」（盤查 V1）
  if (state.vDuel && typeof endVirtualDuel === 'function') endVirtualDuel(false, '倒下了');
  else mapHateOnDown();
  // 首領戰先用「倒下了」收尾，不然下面送回城會被當成離開地圖，結算表也看不出誰倒了
  const wasBoss = !!state.bossChallenge && typeof endBossChallenge === 'function';
  if (wasBoss) endBossChallenge(false, '倒下了');
  state.deaths = (state.deaths || 0) + 1;
  logMsg(`⚠️ 你被擊倒了！正在返回安全地帶療傷……`);
  state.monster = null;
  state.monsters = [];
  cancelTravel(true);
  // 抬回沿傳送點最近的城鎮（D1b），走不到城鎮就回普隆德拉
  // 主城報名的副本（魔法大賽、道館、攻城）倒下回主城（使用者 2026-11-25）
  // 設了儲存點就一律回儲存點（使用者 2026-12-05）
  const safeMap = respawnMapId(state.mapId);
  const downMap = state.mapId;
  state.mapId = safeMap;
  clearGround();
  if (typeof townEnter === 'function') townEnter(safeMap);
  /* 同一張圖的隊友一起抬回城（不看「一起移動」開關），不然隊伍會散在兩張圖 */
  const pf = state.partyFollow; state.partyFollow = true;
  movePartyWith(downMap);
  state.partyFollow = pf;
  reviveAlliesInTown();   // 被抬回城，隊友一起站起來（#83）
  codexRecordMap(safeMap); // 被抬回城也算造訪過，這條路徑沒有經過 changeMap()
  state.hp = state.maxHp;
  state.sp = state.maxSp;
  state.attackAccumulator = 0;
  state.lastAttackTime = gameNow();
  recomputeDerived(false);
  logMsg('你恢復了意識，HP/SP 已全滿。');
  if (wasBoss) saveGame();   // 收尾那次存到的是倒下的血量
  onTickUI();
  renderMapBackground();
  playMapMusic();
  if (typeof renderMapTab === 'function') renderMapTab();
}

/* ---------------- 經驗 / 升級 ----------------

   基礎等級上限與素質上限（#110／#111）。**轉了三轉才解鎖**——三轉本身是純外觀
   （沒有自己的技能，見 js/jobs.js 的 tier 3 區塊），它存在的意義就是這兩道門：

     基礎等級 99 → 175（官方）
     單項素質   99 → 130

   經驗曲線見 data.js 的 expToNextBaseLevel()。 */
// 三轉照官方 175（使用者 2026-11-23；原本 250）
const BASE_LEVEL_CAP = 175;
const BASE_LEVEL_CAP_ADVANCED = 175;
const STAT_CAP = 99;
const STAT_CAP_ADVANCED = 130;
/* 轉生過的角色：2026-11-17 曾開到等級 200、素質 120；2026-11-23 使用者改回官方（都 99，三轉才突破）。
   99 以後的經驗走三轉那張表（轉生表只到 99），見 data.js 的 expToNextBaseLevel() */
const BASE_LEVEL_CAP_REBORN = 99;   // 使用者 2026-11-23：照官方，轉生後要轉三轉才突破 99（原本 200，三轉改 175 後會比三轉還高）
const STAT_CAP_REBORN = 99;   // 使用者 2026-11-23：照官方（原本 120），三轉才開到 130
function isRebornChar(who) { const c = who || state; return !!(c && c.rebirthCount > 0); }
function isTier3(jobId) {
  const jd = JOB_TREE[jobId || (state && state.jobId)];
  return !!(jd && jd.tier >= 3);
}
// who：要查的角色（隊友傳自己的快照），預設是玩家
function baseLevelCapOf(jobId, who) {
  const jd = JOB_TREE[jobId || (state && state.jobId)];
  const tier = jd?.tier ?? 0;
  if (tier >= 3) return BASE_LEVEL_CAP_ADVANCED;  // 3轉 175
  if (isRebornChar(who)) return BASE_LEVEL_CAP_REBORN;   // 轉生過 200
  return 99;  // 其餘 99
}
function statCapOf(jobId, who) {
  if (isTier3(jobId)) return STAT_CAP_ADVANCED;
  return isRebornChar(who) ? STAT_CAP_REBORN : STAT_CAP;
}

function gainExp(baseExp, jobExp) {
  const expM = candyMult('expboost');
  const jobM = candyMult('jobexpboost');
  if (expM !== 1) baseExp = Math.round(baseExp * expM);
  if (expM !== 1 || jobM !== 1) jobExp = Math.round(jobExp * expM * jobM);
  /* 升級音效（#146）**整支只放一次**，不是每升一級放一次：
     離線回來可能一口氣升十幾級，一級一聲會疊成一串爆音。 */
  let leveled = false;
  const lv0 = state.baseLevel, jlv0 = state.jobLevel;
  state.baseExp += baseExp;
  const baseLevelCap = baseLevelCapOf();
  let need = expToNextBaseLevel(state.baseLevel);
  while (state.baseExp >= need && state.baseLevel < baseLevelCap) {
    leveled = true;
    state.baseExp -= need;
    state.baseLevel++;
    const gained = statPointsAtLevel(state.baseLevel);
    state.statPoints += gained;
    logMsg(`🎉 基礎等級提升到 ${state.baseLevel}！獲得 ${gained} 點屬性點。`, 'exp');
    need = expToNextBaseLevel(state.baseLevel);
  }

  const job = currentJob();
  if (state.jobLevel < job.jobLevelMax) {
    state.jobExp += jobExp;
    // 職業經驗需求看階層（見 data.js 的 expToNextJobLevel）——一轉與二轉的曲線不同
    let jneed = expToNextJobLevel(state.jobLevel, job.tier);
    while (state.jobExp >= jneed && state.jobLevel < job.jobLevelMax) {
      state.jobExp -= jneed;
      state.jobLevel++;
      // 技能點歸入當前職業的點數池
      if (!state.jobSkillPoints) state.jobSkillPoints = {};
      if (!state.jobSkillPoints[state.jobId]) state.jobSkillPoints[state.jobId] = 0;
      state.jobSkillPoints[state.jobId]++;
      state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
      logMsg(`✨ 職業等級提升到 ${state.jobLevel}！獲得 1 點技能點（${currentJob().name}）。`, 'exp');
      leveled = true;
      jneed = expToNextJobLevel(state.jobLevel, job.tier);
    }
    if (state.jobLevel >= job.jobLevelMax) { state.jobExp = 0; }
  }
  if (leveled && typeof playEventSfx === 'function') playEventSfx('levelup');
  if (leveled && typeof showLevelUpFx === 'function') showLevelUpFx(state.baseLevel > lv0, state.jobLevel > jlv0);
  recomputeDerived(false);
  return { base: baseExp, job: jobExp };   // 乘完經驗書後的實得量（訊息顯示用）
}

/* ================= 隊友（傭兵）系統 =================

   **隊友就是你自己其他存檔位的角色**，雇傭當下拷一份數值快照下來。
   快照制是整個設計最省事的地方：兩邊之後各玩各的，不必維護「這個角色現在
   被誰僱走了」的反向索引，也不會有同一個角色在兩處作戰的一致性問題。
   （參考專案 idle-lineage-class 是活連結，光是那份受僱登記就寫了約 200 行。）

   **戰鬥直接重用玩家那一套**：隊友快照本身就是一份完整的 `state`，
   `withAlly()` 把全域的 state 暫時換成它、跑 `playerAttack()`、再換回來。
   扣 SP、推 buff、進冷卻全部落在隊友自己身上，不會碰到主角。
   `recomputeDerived()` 是純計算（不存檔、不碰 UI），所以換身是安全的。

   換身有**兩個**必須處理的副作用：
     1. `state.monsters` 要跟主角共用同一個陣列，不然隊友打的是自己的空場
     2. 擊殺獎勵記在「當下的 state」上——隊友打死的怪，經驗金錢掉落會跑到
        隊友身上。用 `_allyActing` 旗標在 killMonster() 把它導回主角。
--------------------------------------------------------- */
const ALLY_MAX = 2;                       // 最多 2 名（使用者 2026-08-15 指定）
const ALLY_HIRE_PRICE_PER_LEVEL = 1000;   // 雇傭價 = 基礎等級 × 1000
const ALLY_REFRESH_DIVISOR = 3;           // 更新快照（不換人）只要三分之一
const ALLY_MERC_EXP_PCT = 20;             // 傭兵**額外**累積的經驗％（不從玩家那邊扣）
const ALLY_REVIVE_ITEM = 'leaf_of_yggdrasil';
const ALLY_DOWN_REVIVE_CD_SEC = 15;
const ALLY_MONSTER_TARGET_PLAYER_PCT = 60; // 怪 60% 打玩家，其餘平分給未倒地的隊友
const MERC_LEDGER_KEY = 'ro_idle_merc_ledger_v1';

/* 換身期間指向正在行動的隊友，平時是 null。
   killMonster() / addItem() 靠它把獎勵導回主角。 */
let _allyActing = null;
let _allyFrame = null;   // 換身中這位隊友站的位置（以主角為原點），viewCapVs 用
let _allyOwnerState = null;

/* 整個戰場共用的資料（使用者 2026-12-13）：場上的怪、地圖族群、世界座標、趕路、討伐、攻城／道館等模式。
   這些不屬於任何一個角色，但以前存在 state 上，隊友行動時（換身，state＝隊友）讀到的是隊友自己那份
   ——地圖族群找不到（隊友打死的怪在原地一直重生）、趕路中照打被動怪。
   現在隊友身上這幾個欄位改成「代理」到所屬的主角（_fieldOwner），讀寫都直接落在主角那份；
   不可列舉，所以不會被存進隊友快照。
   場地魔法、陷阱（activeFieldEffects、groundUnits）是施放者自己的（吃施放者素質、各自結算），不在這裡。 */
const FIELD_SHARED_KEYS = ['monsters', 'monster', 'monsterIdCounter', 'mobField', 'worldX', 'worldY', 'roamDir', '_walkAt',
  '_enterFrom', 'lastSpawnTime', 'encounterMode', 'bossCasts', 'bossCastSeq', 'bossHunt', 'bossHuntPaused', 'bossChallenge',
  'travel', 'gvg', 'dojo', 'vDuel', 'gmt'];
function linkAllyField(ally, owner) {
  if (!ally || ally === owner) return;
  if (ally._fieldOwner === owner) return;
  if (!Object.prototype.hasOwnProperty.call(ally, '_fieldOwner')) {
    Object.defineProperty(ally, '_fieldOwner', { value: owner, writable: true, enumerable: false, configurable: true });
    FIELD_SHARED_KEYS.forEach(k => Object.defineProperty(ally, k, {
      get() { return this._fieldOwner[k]; },
      set(v) { this._fieldOwner[k] = v; },
      enumerable: false, configurable: true,
    }));
  } else ally._fieldOwner = owner;
}

/* 把 state 暫時換成某個隊友來跑 fn。saveGame() 在換身期間會自己跳過（見那邊的註解）。

   **收尾要還原成進來時的樣子，不能寫死 null（#105）**：這支是會巢狀呼叫的——
   祭司隊友放全體 buff 時，`shareBuffsWithAllies()` 會為了替另一位隊友重算衍生數值
   再 `withAlly()` 一次。內層寫死 `_allyActing = null` 的話，回到外層時旗標已經沒了：
   後半段的訊息會跑錯欄、獎勵導回錯人，而且 castSkill 尾端那次 `saveGame()`
   會失去保護，直接把隊友快照寫進玩家的存檔格。 */
/* ---- 站位系統（使用者 2026-11-09）----
   前、中、後三排，玩家隨時互換：state.formation 由前到後，'p'＝自己，其餘是隊友的 _fid。
   怪的普攻打最前排還站著的人；每個隊員都有位置，要在自己的射程內才打得到，打不到就往前走（_adv）。
   座標跟怪一樣：以玩家為原點的 d（格）／a（弧度）；「前方」＝目前目標的方向。 */
const FORMATION_GAP = 2;        // 相鄰兩排差幾格
const ALLY_WALK_MS = 150;       // 隊員走一格（跟玩家一樣）
const ALLY_ADV_MAX = 20;
/* 代號照角色欄位／同伴 id 固定。以前是亂數，隊友快照一重建就換掉，站位重新整理後失效、主控跑到最前排（使用者 2026-12-26） */
function allyFid(a) {
  const id = a._npc ? 'n' + a._npc : a._slot != null ? 's' + a._slot : null;
  return id ? (a._fid = id) : a._fid || (a._fid = 'a' + rng().toString(36).slice(2, 9));
}
const OLD_FID = /^a[0-9a-z]+$/;
/* 讀檔：舊的亂數代號，隊友快照還在的換成固定代號 */
function upgradeFormationKeys() {
  state.allies.forEach(a => {
    const old = a && a._fid, id = a && allyFid(a);
    if (old && old !== id && Array.isArray(state.formation)) state.formation = state.formation.map(k => (k === old ? id : k));
  });
}
function formationOrder() {
  const owner = allyOwnerState();
  const keys = ['p'].concat((owner.allies || []).filter(Boolean).map(allyFid));
  const saved = Array.isArray(owner.formation) ? owner.formation : [];
  // 對不回來的舊代號：照隊伍順序補上，至少自己站第幾排不變
  const left = keys.filter(k => k !== 'p' && !saved.includes(k));
  const order = [...new Set(saved)].map(k => (OLD_FID.test(k) && !keys.includes(k) ? left.shift() : k)).filter(k => keys.includes(k));
  keys.forEach(k => { if (!order.includes(k)) order.push(k); });
  return order;
}
function formationMember(key) {
  const owner = allyOwnerState();
  return key === 'p' ? owner : (owner.allies || []).find(a => a && a._fid === key) || null;
}
function formationKeyOf(m) { return m === allyOwnerState() ? 'p' : allyFid(m); }
/* 跟相鄰那排互換；dir −1＝往前、+1＝往後 */
function moveFormation(key, dir) {
  const order = formationOrder();
  const i = order.indexOf(key), j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return false;
  [order[i], order[j]] = [order[j], order[i]];
  allyOwnerState().formation = order;
  saveGame();
  return true;
}
/* 最前排還站著（沒倒地、在這張圖）的人 */
function frontMember() {
  const owner = allyOwnerState();
  for (const k of formationOrder()) {
    const m = formationMember(k);
    if (m === owner) return owner;
    if (m && !m._downed && allyOnThisMap(m)) return m;
  }
  return owner;
}
/* 目標會自己走到前排身邊（近戰、會動、已經在追人）：前排守在原地等牠，不轉向也不退回來。
   以前一律跟著目標轉、縮，怪一走近主角，前排就被拉回主角身上，整團擠在主角這裡（使用者 2026-12-24） */
const FRONT_HOLD_RADIUS = 2.5;   // 前排身邊這幾格內有怪＝正在擋怪
/* 主角站在原地打不打得到前排身邊的怪。打不到（近戰主角站後排）就不守：
   主角一往前追，前排也跟著往前，整隊會一直漂走。每拍算一次 */
let _holdReach = { at: -1, who: null, r: 0 };
function ownerReach() {
  const owner = allyOwnerState(), now = gameNow();
  if (_holdReach.who === owner && (_allyActing || _holdReach.at === now)) return _holdReach.r;   // 換身中座標不同，沿用上次算的
  _holdReach = { at: now, who: owner, r: _allyActing ? withOwner(playerAttackRange) : playerEngageRange() };
  return _holdReach.r;
}
function comesToFront(t) {
  const owner = allyOwnerState(), front = frontMember();
  if (front === owner) return false;
  const order = formationOrder(), rows = order.indexOf('p') - order.indexOf(formationKeyOf(front));
  if (rows <= 0 || ownerReach() < rows * FORMATION_GAP + 1) return false;
  const def = t && MONSTERS[t.defId];
  if (!def || def.actorProxy || def.passive || t.flee) return false;
  const mv = monMove(t);
  return !mv.immobile && mv.range <= 2 && (mv.aggressive || t.hp < t.maxHp) && !(t.rootUntil && gameNow() < t.rootUntil);
}
function frontHolding(owner, t) {
  if (owner._formAng == null || !comesToFront(t)) return false;
  const f = (formationOrder().indexOf('p') - formationOrder().indexOf(formationKeyOf(frontMember()))) * FORMATION_GAP;
  const P = { d: f, a: owner._formAng };
  return owner.monsters.some(m => m.hp > 0 && Number.isFinite(m.d) && planarDist(m, P) <= FRONT_HOLD_RADIUS);
}
function formationFacing() {
  const owner = allyOwnerState();
  const t = owner.monsters && owner.monsters[0];
  // 換身中怪的座標是以隊友為原點，不能拿來記方向
  if (_allyActing) return comesToFront(t) && owner._formAng != null ? owner._formAng : t && t.d > 0.01 ? t.a || 0 : owner._formAng || 0;
  if (t && Number.isFinite(t.d) && frontHolding(owner, t)) return owner._formAng;
  if (t && Number.isFinite(t.d) && t.d > 0.01) owner._formAng = t.a || 0;
  return owner._formAng != null ? owner._formAng : 0;
}
/* 隊員在玩家前方幾格（負數＝在後面）。隊友往前走不會穿過目標 */
function memberForward(m) {
  const owner = allyOwnerState();
  if (m === owner) return 0;
  const order = formationOrder();
  let f = (order.indexOf('p') - order.indexOf(formationKeyOf(m))) * FORMATION_GAP + (m._adv || 0);
  const t = owner.monsters && owner.monsters[0];
  if (t && Number.isFinite(t.d) && !(m === frontMember() && f > 0 && comesToFront(t))) f = Math.min(f, t.d - 1);
  return f;
}
/* 前排守著、怪圍在他四周時，其他隊員從自己那排直接朝目標走（不是沿正前方走，不然打不到站在前排側邊的怪）。
   回傳自己那排的位置到目標的距離；不適用回 null */
function chaseFromRow(m) {
  const owner = allyOwnerState(), t = owner.monsters && owner.monsters[0];
  if (m === owner || m === frontMember() || !t || !Number.isFinite(t.d) || !comesToFront(t)) return null;
  const order = formationOrder(), f = (order.indexOf('p') - order.indexOf(formationKeyOf(m))) * FORMATION_GAP, a = formationFacing();
  const bx = f * Math.cos(a), by = f * Math.sin(a);
  const dx = t.d * Math.cos(t.a || 0) - bx, dy = t.d * Math.sin(t.a || 0) - by;
  return { bx, by, dx, dy, dist: Math.hypot(dx, dy) };
}
function memberPos(m) {
  const c = chaseFromRow(m);
  if (c) {
    const k = c.dist > 0 ? Math.max(0, Math.min(m._adv || 0, c.dist - 1)) / c.dist : 0, o = m._dodgeOff || { x: 0, y: 0 };
    const x = c.bx + c.dx * k + o.x, y = c.by + c.dy * k + o.y;
    return { d: Math.hypot(x, y), a: Math.atan2(y, x) };
  }
  const f = memberForward(m), a = formationFacing();
  let p = f >= 0 ? { d: f, a } : { d: -f, a: a + Math.PI };
  /* 後排近戰隊友走上來打玩家面前的怪：直線上能站的位置剛好是玩家那格，會跟玩家疊在一起（使用者 2026-11-26）。
     改站到目標斜前方（離目標 0.9 格、偏 60°，兩位隊友各站一邊），射程照樣夠 */
  const owner = allyOwnerState(), t = owner.monsters && owner.monsters[0];
  if (m !== owner && t && Number.isFinite(t.d) && Math.abs(f) < 0.5 && t.d < 3) {
    const tx = t.d * Math.cos(t.a || 0), ty = t.d * Math.sin(t.a || 0);
    const side = ((owner.allies || []).indexOf(m) % 2 ? 1 : -1) * Math.PI / 3;
    const back = Math.atan2(-ty, -tx) + side;
    const x = tx + 0.9 * Math.cos(back), y = ty + 0.9 * Math.sin(back);
    p = { d: Math.hypot(x, y), a: Math.atan2(y, x) };
  }
  // 打王閃避：隊友在站位位置上再加一個偏移（js/boss_fight.js）
  const o = m && m._dodgeOff;
  if (!o) return p;
  const x = p.d * Math.cos(p.a) + o.x, y = p.d * Math.sin(p.a) + o.y;
  return { d: Math.hypot(x, y), a: Math.atan2(y, x) };
}
/* 怪到「牠要打的那個人」的距離 */
function monTargetDist(mon) {
  const t = frontMember();
  return t === allyOwnerState() ? mon.d : planarDist(mon, memberPos(t));
}
/* 座標原點平移 P（sign −1＝改成以 P 為原點，+1＝換回來） */
function shiftMonsters(list, P, sign) {
  if (!P || !(P.d > 0)) return;
  const px = P.d * Math.cos(P.a) * sign, py = P.d * Math.sin(P.a) * sign;
  for (const m of list) {
    if (!Number.isFinite(m.d)) continue;
    const x = m.d * Math.cos(m.a || 0) + px, y = m.d * Math.sin(m.a || 0) + py;
    m.d = Math.hypot(x, y);
    m.a = Math.atan2(y, x);
  }
}
/* 每拍：打不到目標的隊友往前走；沒目標或太近就退回自己那排 */
function tickAllyFormation(dtMs) {
  if (!state || _allyActing) return;
  const t = state.monsters && state.monsters[0];
  const step = dtMs / ALLY_WALK_MS;
  allyList().forEach(a => {
    if (!a) return;
    if (a._downed || !allyOnThisMap(a)) { a._adv = 0; return; }
    // 被目標擋住（memberForward 的上限）就不再累積，換目標時才不會瞬間出現在新目標旁邊
    if (t && Number.isFinite(t.d) && a._adv > 0) {
      const order = formationOrder();
      const base = (order.indexOf('p') - order.indexOf(allyFid(a))) * FORMATION_GAP;
      const c = chaseFromRow(a);
      a._adv = Math.max(0, Math.min(a._adv, c ? c.dist - 1 : t.d - 1 - base));
    }
    let need = -Infinity;
    // 趕路中停下來打擋路的怪，隊友也要往前走（以前趕路一律不走，近戰隊友打不到，使用者 2026-11-26）
    if (t && Number.isFinite(t.d) && hasFightTarget()) {
      need = withAlly(a, () => {
        const tt = state.monsters[0], rr = playerEngageRange();
        return tt && Number.isFinite(rr) ? tt.d - rr : -Infinity;
      });
    }
    const adv = a._adv || 0;
    if (need > DIST_EPS) {
      const casts = (state.bossCasts || []).length > 0, was = casts && polarXY(memberPos(a));
      a._adv = Math.min(ALLY_ADV_MAX, adv + Math.min(need, step));
      if (casts && bossAllyStepIn(was, polarXY(memberPos(a)))) a._adv = adv;
    }
    else if (adv > 0 && (need === -Infinity || need < -1)) a._adv = Math.max(0, adv - step);
  });
}

function withAlly(ally, fn) {
  const saved = state;
  const savedActing = _allyActing;
  const savedOwner = _allyOwnerState;
  linkAllyField(ally, savedOwner || saved);   // 戰場共用資料直接讀寫主角那份（見 FIELD_SHARED_KEYS）
  // 站位：最外層換身時，怪的 d／a 改成以這位隊友為原點（射程、技能範圍照他自己的位置算），結束再換回來
  const frameP = !savedActing && saved.monsters && saved.monsters.length ? memberPos(ally) : null;
  const savedFrame = _allyFrame;
  if (!savedActing) _allyFrame = frameP;
  if (frameP) shiftMonsters(saved.monsters, frameP, -1);
  _allyActing = ally;
  // 巢狀時「真正的玩家」還是最外層那個，不是上一層的隊友
  _allyOwnerState = savedOwner || saved;
  /* 換身期間 isInTown() 要看玩家正在打的那張圖（#109），不然快照停在城鎮，
     加速術這類會被當成「在城裡別浪費」整批擋掉。
     打完把 mapId 還原成他存檔上的地圖。人在不在這張圖只看 _homeMapId。 */
  if (!ally._homeMapId) ally._homeMapId = ally.mapId;
  const homeMap = ally._homeMapId;
  ally.mapId = _allyOwnerState.mapId;
  state = ally;
  try { return fn(); } finally {
    if (frameP) shiftMonsters(saved.monsters, frameP, 1);
    _allyFrame = savedFrame;
    ally.mapId = homeMap;
    state = saved;
    _allyActing = savedActing;
    _allyOwnerState = savedOwner;
  }
}
// 換身中時的「真正的玩家」；沒換身就是 state 本身
function allyOwnerState() { return _allyOwnerState || state; }
// 用玩家的身分跑一段（換身中才有意義）
function withOwner(fn) {
  if (!_allyOwnerState) return fn();
  const cur = state;
  state = _allyOwnerState;
  try { return fn(); } finally { state = cur; }
}

/* 快照要瘦身：完整的 state 帶著背包、倉庫、圖鑑、成就，兩個隊友就會讓存檔爆掉。
   留下來的只有 recomputeDerived() 會讀的東西。 */
const ALLY_SNAPSHOT_DROP = ['inventory', 'warehouse', 'codex', 'achievements', 'log',
  'monsters', 'monster', 'dpsTracker', 'allies', 'autoSellItems', 'vendingItems', 'partySlots', 'gvgLocal',
  // 戰鬥用不到、每份 0.4～4 千字（使用者 2026-12-16 存檔瘦身）：地圖族群（戰場共用主角的）、速率實測與離線紀錄（記在主角）、背包鎖定、素質明細暫存
  'mobField', 'liveRate', 'offlineLog', 'bossReport', 'lockedItems', '_statBreakdown', 'expPrepaid', 'mapHate',
  // 都只讀主角的；11 個角色的帳號光自動販賣清單就佔 18 萬字，頂到雲端上限（玩家回報 2026-12-28）
  'autoSellConfig', 'bossKills', 'bossUnlocked', 'huntBoard', 'periodQuests'];
/* 攻城資料（gvgLocal）只該在角色自己身上：城主快照、隊友快照裡帶著它，下次佔城又把整份包進新快照，
   一層包一層（每佔一次約 ×6），存檔衝到上百萬字、雲端擋下（使用者 2026-12-16 存檔太大無法分享）。
   讀檔與上傳前把巢狀的那些拿掉；頂層的保留 */
/* 存檔裡的快照（隊友、城主隊伍）照 ALLY_SNAPSHOT_DROP 瘦身：舊存檔讀檔、上傳前用。只動 JSON 讀出來的資料（還沒掛戰場代理） */
function slimSaveSnapshots(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  stripNestedGvgLocal(raw, true);
  const slim = a => { if (a && typeof a === 'object') ALLY_SNAPSHOT_DROP.forEach(k => { delete a[k]; }); };
  (Array.isArray(raw.allies) ? raw.allies : []).forEach(slim);
  const cs = raw.gvgLocal && raw.gvgLocal.castles;
  if (cs) Object.values(cs).forEach(c => { const m = c && c.owner && c.owner.snap && c.owner.snap.members; if (Array.isArray(m)) m.forEach(slim); });
  return raw;
}
function stripNestedGvgLocal(o, top) {
  if (!o || typeof o !== 'object') return o;
  if (Array.isArray(o)) { o.forEach(v => stripNestedGvgLocal(v, false)); return o; }
  for (const k of Object.keys(o)) {
    if (k === 'gvgLocal' && !top) { delete o[k]; continue; }
    stripNestedGvgLocal(o[k], false);
  }
  return o;
}
function buildAllySnapshot(raw, slot) {
  const ally = JSON.parse(JSON.stringify(raw));
  ALLY_SNAPSHOT_DROP.forEach(k => { delete ally[k]; });
  ally.inventory = [];                 // **必須是陣列**：state.inventory 全庫都當陣列用
  ally.buffs = []; ally.cooldowns = {};
  ally.monsters = null; ally.monster = null;
  ally.allies = [];
  ally._slot = String(slot);
  ally._homeMapId = raw.mapId;
  ally._allyName = raw.name || ('存檔' + slot);
  ally._downed = false;
  ally._reviveAt = 0;
  ally._atkAccum = 0;
  ally._lastAttackAt = 0;
  // 用玩家的 state 之外的一份 context 跑重算：換身進去算完再換回來
  const saved = state;
  state = ally;
  let ok = true;
  try { recomputeDerived(true); } catch (e) { ok = false; }
  state = saved;
  if (!ok) return null;
  ally.hp = ally.maxHp; ally.sp = ally.maxSp;
  return ally;
}

// 其他存檔格裡可以雇的角色
function allyHireCandidates() {
  const out = [];
  const adj = partyAdjacency();
  for (let i = 0; i < MAX_SLOTS; i++) {
    if (String(i) === String(currentSlot)) continue;
    let s = null;
    try { s = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null'); } catch (e) { s = null; }
    if (!s || !s.jobId || !s.name) continue;
    const job = JOB_TREE[s.jobId];
    out.push({
      slot: String(i), name: s.name, jobId: s.jobId,
      jobName: job ? job.name : s.jobId, jobIcon: job ? job.icon : '❓',
      baseLevel: s.baseLevel || 1, jobLevel: s.jobLevel || 1,
      price: allyHirePrice(s.baseLevel || 1),
      hired: (state.allies || []).some(a => a && a._slot === String(i)),
      blocked: partyJoinBlockReason(i, adj),
    });
  }
  return out;
}
function allyHirePrice(level) { return Math.max(1000, (level || 1) * ALLY_HIRE_PRICE_PER_LEVEL); }
function allyList() { return state.allies || (state.allies = []); }
function allyHomeMap(ally) { return ally && (ally._homeMapId || ally.mapId); }
function allyOnThisMap(ally) {
  if (!ally) return false;
  if (isCompanion(ally)) { const m = MAPS.find(x => x.id === allyOwnerState().mapId); return !m || !m.arena || isShipMap(m.id); }   // 同伴一直跟著；道館、攻城、大賽不進去
  /* 舊快照沒有 _homeMapId，當時的隊友一律跟玩家同一張圖。 */
  if (ally._homeMapId == null || ally._homeMapId === '') return true;
  return ally._homeMapId === allyOwnerState().mapId;
}
function mapNameOf(id) {
  const m = MAPS.find(x => x.id === id);
  return m ? m.name : '未知地圖';
}
function allyAliveList() { return allyList().filter(a => a && !a._downed && allyOnThisMap(a)); }

function readSaveSlot(slot) {
  if (_allyWrites && _allyWrites.has(String(slot))) flushAllyWrites();   // 還有沒寫的先寫，讀到的才是最新的
  try { return renameSavedItems(JSON.parse(localStorage.getItem(getSlotKey(slot)) || 'null')); }
  catch (e) { return null; }
}
/* 存檔時不寫的暫存欄位：_healTarget 是治癒術要補誰，存的是角色物件本身。
   隊友補主角時它指回主角，主角的 allies 又含這位隊友，變成循環參照，整份存檔寫不進去（使用者 2026-12-09）。 */
const SAVE_SKIP_KEYS = new Set(['_healTarget']);
function saveJson(o) { return JSON.stringify(o, (k, v) => (SAVE_SKIP_KEYS.has(k) ? undefined : v)); }
function writeSaveSlot(slot, raw) {
  try { localStorage.setItem(getSlotKey(slot), saveJson(raw)); noteSlotWrite(slot, raw, 'writeSaveSlot'); return true; }
  catch (e) { noteSaveFailure(e); return false; }
}
function partySlotList(raw) {
  const xs = raw && raw.partySlots;
  return Array.isArray(xs) ? xs.map(String) : [];
}
/* 只補等級、經驗、屬性點、技能點。不整份覆蓋，避免把他的背包和地圖蓋掉。
   同圖只推進經驗時鐘。道具時鐘留著，他上線仍領得到這段的掉落與鋅幣。 */
/* got：這次替他領的經驗（實得量）。累計在他自己的存檔 expPrepaid，他上線的冒險回顧才對得上總數
   （使用者 2026-12-20：以前只記「回到地圖」那一種，線上同圖打怪與代為離線結算的都沒記）。 */
/* 同一拍打死好幾隻：每位隊友的進度合起來寫一次。以前每死一隻就把隊友整份存檔讀出、寫回，
   範圍技一次清掉一群會停頓一下（玩家回報無盡之塔會卡，2026-12-27）。
   gameTick 開始時開、結束時一定寫完；不在 gameTick 裡（手動施放）就照舊馬上寫 */
let _allyWrites = null;
function flushAllyWrites() {
  const list = _allyWrites;
  _allyWrites = null;
  if (list) list.forEach(({ ally, got }) => writeAllyProgressNow(ally, got));
}
function writeAllyProgress(ally, got) {
  if (!_allyWrites || !ally || ally._slot == null) { writeAllyProgressNow(ally, got); return; }
  const k = String(ally._slot), e = _allyWrites.get(k);
  if (!e || e.ally !== ally) {
    if (e) { flushAllyWrites(); _allyWrites = new Map(); }
    _allyWrites.set(k, { ally, got: got ? { base: got.base || 0, job: got.job || 0, lv: got.lv || 0, jlv: got.jlv || 0 } : null });
  } else if (got) {
    e.got = e.got || { base: 0, job: 0, lv: 0, jlv: 0 };
    ['base', 'job', 'lv', 'jlv'].forEach(x => { e.got[x] += got[x] || 0; });
  }
}
function writeAllyProgressNow(ally, got) {
  if (!ally || ally._slot == null) return;
  if (String(ally._slot) === String(currentSlot)) return;
  const raw = readSaveSlot(ally._slot);
  if (!raw) return;
  ['baseLevel', 'baseExp', 'jobLevel', 'jobExp', 'statPoints', 'jobSkillPoints', 'skillPoints'].forEach(k => {
    if (ally[k] != null) raw[k] = ally[k];
  });
  if (got) noteExpPrepaid(raw, got.base, got.job, got.lv, got.jlv);
  if (allyOnThisMap(ally)) {
    raw.lastExpAt = gameNow();
    // 隊伍實測抄給同圖隊友：誰先上線、後上線領掉落，都用同一份擊殺速度
    const o = allyOwnerState();
    /* 時間照實測當下的，不是現在：離線結算也會走到這裡，以前先登入的人把更早自己單獨練的速度
       蓋成最新，後登入的隊友掉落少一半（使用者 2026-12-20） */
    const party = livePartySig();
    const st = offlineKillRate(o, party), had = raw.partyLiveRate;
    if (st && !(had && had.mapId === o.mapId && had.party === party && had.at >= st.at)) raw.partyLiveRate = { mapId: o.mapId, sec: st.sec, kills: st.kills, hateN: st.hateN || 0, at: st.at, party, leader: String(currentSlot) };
  }
  writeSaveSlot(ally._slot, raw);
}
function noteExpPrepaid(obj, base, job, lv, jlv) {
  if (!obj || (!(base > 0) && !(job > 0))) return;
  const n = obj.expPrepaid || { base: 0, job: 0 };
  n.base = (n.base || 0) + base;
  n.job = (n.job || 0) + job;
  n.lv = (n.lv || 0) + (lv || 0);
  n.jlv = (n.jlv || 0) + (jlv || 0);
  n.at = gameNow();
  obj.expPrepaid = n;
}
// 職業已滿級：gainExp 不會加職業經驗，回報也要是 0
function jobMaxed() { return (state.jobLevel || 1) >= currentJob().jobLevelMax; }
// 替隊友領經驗，回傳真的加進去的量與升的等級
function gainExpForAlly(member, base, job) {
  return withAlly(member, () => {
    const full = jobMaxed(), lv = state.baseLevel, jlv = state.jobLevel, got = gainExp(base, job);
    return { base: got.base, job: full ? 0 : got.job, lv: state.baseLevel - lv, jlv: state.jobLevel - jlv };
  });
}
/* 上線說明用過就清掉，避免下次進遊戲又講一次。 */
function takeExpPrepaidNote() {
  if (!state || !state.expPrepaid) return null;
  const n = state.expPrepaid;
  state.expPrepaid = null;
  if (!(n.base > 0) && !(n.job > 0)) return null;
  return { base: n.base || 0, job: n.job || 0, lv: n.lv || 0, jlv: n.jlv || 0 };
}
function pullAllyLevels(ally) {
  if (!ally || ally._slot == null) return;
  const raw = readSaveSlot(ally._slot);
  if (!raw) return;
  ['baseLevel', 'baseExp', 'jobLevel', 'jobExp', 'statPoints', 'jobSkillPoints', 'skillPoints'].forEach(k => {
    if (raw[k] != null) ally[k] = raw[k];
  });
  const saved = state;
  state = ally;
  try { recomputeDerived(false); } catch (e) { /* 沿用快照上已經算過的數 */ }
  state = saved;
}
let _suppressSave = false;
/* 把隊友在他那張圖累積的離線收益結算進他自己的存檔：隊伍跟著換圖前（使用者 2026-11-17）、玩家走到他的圖時。
   不先結算的話，movePartyWith 把他存檔的 mapId 改成新圖，他上線時整段道具時鐘都照新圖算。
   結果記進他自己的掛機收益紀錄（offlineLog），上線打開紀錄看得到。 */
let _settlingMove = false;
function settleAllyBeforeMove(ally) {
  if (_settlingMove || !ally || ally._slot == null || String(ally._slot) === String(currentSlot)) return null;
  const raw = readSaveSlot(ally._slot);
  if (!raw || !raw.jobId) return null;
  const clockOf = k => ((typeof raw[k] === 'number' && raw[k] > 0) ? raw[k] : (raw.lastActiveAt || gameNow()));
  if (gameNow() - Math.min(clockOf('lastExpAt'), clockOf('lastLootAt')) < OFFLINE_MIN_MS) return null;
  const ownerSlot = currentSlot;
  const saved = state;
  const savedActing = _allyActing;
  const savedOwner = _allyOwnerState;
  const savedSuppress = _suppressSave;
  const savedLog = logMsg;
  let off = null;
  try {
    _settlingMove = true;
    _suppressSave = true;
    _allyActing = null;
    _allyOwnerState = null;
    logMsg = () => {};
    currentSlot = ally._slot;
    state = JSON.parse(JSON.stringify(raw));
    zenyOpen();
    if (!state.lastExpAt) state.lastExpAt = state.lastActiveAt || gameNow();
    if (!state.lastLootAt) state.lastLootAt = state.lastActiveAt || gameNow();
    recomputeDerived(false);
    syncPartyOnLoad();
    off = computeOfflineProgress(OFFLINE_MIN_MS, { excludeSlots: [String(ownerSlot)] });
    if (off) { off.expPrepaid = takeExpPrepaidNote(); pushOfflineLog(off); }
    stampPlayedClocks();
    if (writeSaveSlot(currentSlot, state)) {   // 他拿到的也要記來源
      zenySettle();
      itemInSettle();
      if (typeof walletSave === 'function') walletSave();
    }
  } catch (e) {
    console.error('隊友換圖前結算失敗', e);
    off = null;
  } finally {
    state = saved;
    currentSlot = ownerSlot;
    _allyActing = savedActing;
    _allyOwnerState = savedOwner;
    _suppressSave = savedSuppress;
    logMsg = savedLog;
    _settlingMove = false;
  }
  return off;
}
/* A 走到隊友的地圖：他之前自己練的那段，經驗和掉落一起用他自己的速度結清，之後才算隊伍的時間（使用者 2026-12-26）。
   以前只先發經驗、掉落留到他上線，那時隊伍組成已經變了：單人實測不採用變 ×0.1，或整段套成隊伍速度 */
function settleArrivingAllies(prevMapId) {
  if (!state) return;
  const arrived = state.mapId;
  const field = ((currentMap() || {}).monsters || []).length > 0;
  (state.allies || []).forEach(ally => {
    if (!ally || ally._downed) return;
    const home = ally._homeMapId || ally.mapId;
    if (home !== arrived || home === prevMapId) return;
    const off = field ? settleAllyBeforeMove(ally) : null;
    pullAllyLevels(ally);
    if (!off) return;
    logMsg(`${ally._allyName} 自己練的這段已結算，掉落放進他的背包，基礎等級 ${ally.baseLevel}。`);
    // 藥水用完倒地：人已經回城，不在這張圖上
    const raw = readSaveSlot(ally._slot);
    if (raw && raw.mapId !== arrived) {
      ally._homeMapId = raw.mapId;
      logMsg(`⚠️ ${ally._allyName} 藥水用完倒下，已經回到「${mapNameOf(raw.mapId)}」。`);
    }
  });
  (state.allies || []).forEach(ally => {
    if (ally && !ally._downed && allyOnThisMap(ally)) pullAllyLevels(ally);
  });
}
/* ---- 小組（使用者 2026-11-04）----
   一個角色同時只屬於一個隊伍、最多 3 人。成員關係存在每個成員存檔的 partySlots
   （＝其他成員），任一成員都能把整組找齊；C 對 A 按組隊就加入 A／B 那一組。
   舊存檔可能只有單向紀錄，找的時候兩個方向都算。 */
const PARTY_MAX = ALLY_MAX + 1;
function partySaveOf(slot) {
  return String(slot) === String(currentSlot) ? allyOwnerState() : readSaveSlot(slot);
}
// 全部存檔的成員關係（無向）。一次建好給多次查詢共用，不然每查一格都要重讀 15 個存檔
function partyAdjacency() {
  const adj = {};
  const cache = {};
  const get = i => (String(i) in cache ? cache[String(i)] : (cache[String(i)] = partySaveOf(i)));
  for (let i = 0; i < MAX_SLOTS; i++) {
    const raw = get(i);
    if (!raw || !raw.jobId) continue;
    partySlotList(raw).forEach(o => {
      const other = get(o);
      if (!other || !other.jobId) return;
      (adj[String(i)] = adj[String(i)] || []).push(String(o));
      (adj[String(o)] = adj[String(o)] || []).push(String(i));
    });
  }
  return adj;
}
function partyGroupOf(slot, adj = partyAdjacency()) {
  const seen = [String(slot)];
  for (let k = 0; k < seen.length; k++) (adj[seen[k]] || []).forEach(o => { if (seen.indexOf(o) < 0) seen.push(o); });
  return seen;
}
// 把整組寫進每個成員的存檔：partySlots＝其他成員；不在組裡的隊友快照拿掉
function writePartyGroup(members) {
  members = members.map(String);
  members.forEach(m => {
    const others = members.filter(x => x !== m);
    if (m === String(currentSlot)) { allyOwnerState().partySlots = others; return; }
    const raw = readSaveSlot(m);
    if (!raw) return;
    raw.partySlots = others;
    if (Array.isArray(raw.allies)) {
      if (others.length >= ALLY_MAX && raw.allies.some(isCompanion)) raw.companionOut = raw.allies.find(isCompanion)._npc;   // 他下次上線時說一聲（js/companions.js）
      raw.allies = raw.allies.filter(a => a && (others.indexOf(String(a._slot)) >= 0 || (isCompanion(a) && others.length < ALLY_MAX)));
    }
    writeSaveSlot(m, raw);
  });
}
// 這一格刪掉或換成新角色：其他角色的隊伍名單拿掉它，不然新角色一出生就在舊隊伍裡（使用者 2026-12-25）
function dropSlotFromParties(slot) {
  slot = String(slot);
  for (let i = 0; i < MAX_SLOTS; i++) {
    if (String(i) === slot) continue;
    const raw = readSaveSlot(i);
    if (!raw) continue;
    const inAllies = (raw.allies || []).some(a => a && String(a._slot) === slot);
    if (!inAllies && !partySlotList(raw).includes(slot)) continue;
    raw.partySlots = partySlotList(raw).filter(x => x !== slot);
    raw.allies = (raw.allies || []).filter(a => a && String(a._slot) !== slot);
    writeSaveSlot(i, raw);
  }
}
// 不能跟這格組隊的原因；可以就回 null
function partyJoinBlockReason(slot, adj = partyAdjacency()) {
  const mine = partyGroupOf(currentSlot, adj), theirs = partyGroupOf(slot, adj);
  if (mine.indexOf(String(slot)) >= 0) return '已經在同一個隊伍了。';
  if ((partySaveOf(slot) || {}).tut) return '這個角色的開場劇情還沒走完。';
  if (mine.length > 1 && theirs.length > 1) return '雙方各自已經有隊伍了，要先退隊才能組。';
  if (mine.length + theirs.length > PARTY_MAX) return `隊伍已滿（最多 ${PARTY_MAX} 人）。`;
  return null;
}
// 依目前的小組重建 state.allies（隊友快照），戰鬥中的狀態留著
function rebuildPartyAllies(members) {
  const prev = {};
  (state.allies || []).forEach(a => { if (a && a._slot != null) prev[String(a._slot)] = a; });
  state.allies = members.filter(m => m !== String(currentSlot)).map(m => {
    if (prev[m]) return prev[m];
    const raw = readSaveSlot(m);
    return raw && raw.jobId ? buildAllySnapshot(raw, m) : null;
  }).filter(Boolean);
  state.allies = keepCompanion(state.allies, Object.values(prev));
}
/* keepSettings＝false（手動按「同步」）：技能設定改用那個角色自己存檔裡的（使用者 2026-11-04），
   不用在隊伍面板再設一次；自動重新同步（resyncPartyAllies）照舊保留隊伍裡改過的設定 */
function keepAllyCombat(fresh, prev, keepSettings = true) {
  fresh._downed = !!prev._downed;
  fresh._reviveAt = prev._reviveAt || 0;
  fresh.buffs = prev.buffs || [];
  fresh.cooldowns = prev.cooldowns || {};
  fresh._atkAccum = prev._atkAccum || 0;
  fresh._lastAttackAt = prev._lastAttackAt || 0;
  if (prev._fid) fresh._fid = prev._fid;   // 站位認人用
  if (keepSettings) {
    if (prev.autoSkill != null) fresh.autoSkill = prev.autoSkill;
    if (prev.autoAttack != null) fresh.autoAttack = prev.autoAttack;
    if (prev.autoSkillConfig) fresh.autoSkillConfig = prev.autoSkillConfig;
    if (prev.autoSupportSkills) fresh.autoSupportSkills = prev.autoSupportSkills;
    if (prev.autoHealConfig) fresh.autoHealConfig = prev.autoHealConfig;
    if (prev.autoSupportCond) fresh.autoSupportCond = prev.autoSupportCond;
    if (prev.autoSupportOrder) fresh.autoSupportOrder = prev.autoSupportOrder;
  }
  const saved = state;
  state = fresh;
  try { recomputeDerived(false); } catch (e) { /* 沿用快照裡已經算過的數 */ }
  state = saved;
  fresh.hp = Math.min(fresh.maxHp, fresh._downed ? 0 : Math.max(0, prev.hp || 0));
  fresh.sp = Math.min(fresh.maxSp, Math.max(0, prev.sp || 0));
}
function resyncPartyAllies() {
  if (!state || !Array.isArray(state.allies)) return;
  state.allies.forEach((a, i) => {
    if (!a || a._slot == null) return;
    const raw = readSaveSlot(a._slot);
    if (!raw || !raw.jobId) return;
    const fresh = buildAllySnapshot(raw, a._slot);
    if (!fresh) return;
    keepAllyCombat(fresh, a);
    state.allies[i] = fresh;
  });
}
/* 讀檔時照小組重建隊伍：舊存檔的單向紀錄、超過 3 人的都在這裡整理成一致的一組。
   allies 快照裡有、但 partySlots 沒記的（更舊的存檔）也算成員 */
function syncPartyOnLoad() {
  if (!Array.isArray(state.partySlots)) state.partySlots = [];
  (state.allies || []).forEach(a => {
    if (a && !isCompanion(a) && a._slot != null && state.partySlots.map(String).indexOf(String(a._slot)) < 0) state.partySlots.push(String(a._slot));
  });
  const group = partyGroupOf(currentSlot);
  const me = String(currentSlot);
  const members = [me, ...group.filter(m => m !== me)].slice(0, PARTY_MAX);
  // 被擠出去的（舊資料超過 3 人）跟這組斷開
  group.filter(m => members.indexOf(m) < 0).forEach(m => {
    const raw = readSaveSlot(m);
    if (raw) { raw.partySlots = partySlotList(raw).filter(x => members.indexOf(x) < 0); writeSaveSlot(m, raw); }
  });
  writePartyGroup(members);
  const prev = {};
  (state.allies || []).forEach(a => { if (a && a._slot != null) prev[String(a._slot)] = a; });
  state.allies = members.filter(m => m !== me).map(m => {
    const raw = readSaveSlot(m);
    if (!raw || !raw.jobId) return null;
    const fresh = buildAllySnapshot(raw, m);
    if (fresh && prev[m]) keepAllyCombat(fresh, prev[m]);
    return fresh;
  }).filter(Boolean);
  state.allies = keepCompanion(state.allies, Object.values(prev));
}

function hireAlly(slot) {
  if (state.tut) { logMsg('⚠️ 先走完開場劇情才能組隊。'); return false; }
  if (!inSafeZone()) { logMsg('⚠️ 只能在安全區組隊。'); return false; }
  const raw = readSaveSlot(slot);
  if (!raw || !raw.jobId) { logMsg('⚠️ 那格存檔讀不到角色。'); return false; }
  const why = partyJoinBlockReason(slot);
  if (why) { logMsg('⚠️ ' + why); return false; }
  if (!buildAllySnapshot(raw, slot)) { logMsg('⚠️ 這個角色的資料算不出戰力，無法組隊。'); return false; }
  // 兩邊的小組合併（一邊一定是單獨一人）
  const members = [...new Set([...partyGroupOf(currentSlot), ...partyGroupOf(slot)])];
  writePartyGroup(members);
  rebuildPartyAllies(members);
  const joined = state.allies.filter(a => members.indexOf(String(a._slot)) >= 0).map(a => a._allyName);
  logMsg(`🤝 組隊完成：${joined.join('、')}。`);
  notePartyRateReset();
  saveGame();
  return true;
}

/* 重新讀他的存檔。不扣錢，戰鬥中的 HP、SP、倒地與冷卻留著。 */
function refreshAlly(slot) {
  const list = allyList();
  const idx = list.findIndex(a => a && a._slot === String(slot));
  if (idx < 0) return false;
  const raw = readSaveSlot(slot);
  if (!raw || !raw.jobId) { logMsg('⚠️ 那格存檔讀不到角色。'); return false; }
  const fresh = buildAllySnapshot(raw, slot);
  if (!fresh) { logMsg('⚠️ 這個角色的資料算不出戰力。'); return false; }
  const prev = list[idx];
  keepAllyCombat(fresh, prev, false);
  list[idx] = fresh;
  const lvTxt = (a, b, label) => (a === b ? `${label} ${b}` : `${label} ${a} → ${b}`);
  logMsg(`🔄 ${fresh._allyName} 已同步到最新狀態。`);
  logMsg(`${lvTxt(prev.baseLevel, fresh.baseLevel, 'Lv')}、${lvTxt(prev.jobLevel, fresh.jobLevel, 'Job')}、${(JOB_TREE[fresh.jobId] || {}).name || fresh.jobId}`);
  logMsg(`最大 HP ${prev.maxHp} → ${fresh.maxHp}、ATK ${prev.atk} → ${fresh.atk}`);
  logMsg('技能設定已改用這個角色自己存檔裡的設定。');
  saveGame();
  return true;
}

function dismissAlly(slot) {
  const list = allyList();
  const idx = list.findIndex(a => a && a._slot === String(slot));
  if (idx < 0) return false;
  const ally = list[idx];
  if (isCompanion(ally)) {
    if (shipOn()) { logMsg('⚠️ 先離開沉船再說。'); return false; }
    companionDismiss(ally);
    return true;
  }
  list.splice(idx, 1);
  // 他離開整個小組：其他成員的名單一起拿掉，他自己的存檔也清空
  writePartyGroup(partyGroupOf(currentSlot).filter(m => m !== String(slot)));
  const raw = readSaveSlot(slot);
  if (raw) { raw.partySlots = []; raw.allies = []; writeSaveSlot(slot, raw); }
  logMsg(`👋 ${ally._allyName} 離開了隊伍。`);
  notePartyRateReset();
  saveGame();
  return true;
}

/* 舊的傭兵帳本不再發放。讀檔時把這一格清掉，避免以後又領到一份。 */
function mercLedgerRead() {
  try { return JSON.parse(localStorage.getItem(MERC_LEDGER_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function claimMercLedger() {
  const led = mercLedgerRead();
  if (!led[String(currentSlot)]) return 0;
  delete led[String(currentSlot)];
  try { localStorage.setItem(MERC_LEDGER_KEY, JSON.stringify(led)); } catch (e) { /* 略過 */ }
  return 0;
}

/* ---- 隊友心跳 ----
   借慢心跳（每秒一次）跑，但攻擊次數照各自的攻擊間隔補齊，
   不然攻速再快也是一秒一下。 */
/* 隊友的詠唱每拍結算（跟玩家的 tickCasting 同一拍）。
   以前放在 alliesTick（每秒、而且沒怪就 return）：詠唱滿了最多晚 1 秒才放，
   城內沒怪時永遠放不出來、詠唱條卡在滿格（使用者 2026-11-06 回報天使之光） */
/* 攻擊技也每拍檢查（2026-11-12）：以前只在 alliesTick（每秒）放，技能後延遲一過，
   交戰距離就把隊友留在技能射程上等，但要到下一秒才真的放——中間既不放技能也走不到普攻距離。
   實測刺客隊友帶無影之牙：2 分鐘 0 次普攻。輔助、喝水仍每秒一次（tryAutoCastSkill(true) 跳過輔助）。 */
function alliesCastTick(now) {
  const hasMon = !!(state.monsters && state.monsters.length) && !targetUnwanted();
  allyList().forEach(ally => {
    if (!ally || ally._downed || !allyOnThisMap(ally)) return;
    const engaged = hasMon && !(typeof bossDodging === 'function' && bossDodging(ally));
    try {
      if (ally.casting) withAlly(ally, () => tickCasting(now));
      else {
        /* 輔助（治癒術等）也要搶得到空檔（使用者 2026-11-13 回報：打王時補師不補血）：
           攻擊技每拍都在搶詠唱／後延遲，輔助只在 alliesTick 每秒檢查一次，永遠撞上施法中。
           這裡每 0.3 秒讓輔助先檢查一次（tryAutoCastSkill(false) 會先跑輔助），其餘拍只跑攻擊 */
        if (engaged && ally.autoSkill) {
          // 有人倒地：會復活術的每拍都先看輔助，不然延遲一過就被攻擊技搶走
          const supDue = now - (ally._supAt || 0) >= 300 || (ally.autoSupportSkills && withAlly(ally, downedAllyToRevive) && !!reviveSkillOf(ally));
          if (supDue) ally._supAt = now;
          withAlly(ally, () => tryAutoCastSkill(!supDue));
        }
        // 轉被動的攻擊技（衝鋒、投擲、貼身、逼近、被包圍）隊友也吃得到（T50 後續，使用者 2026-11-13）
        if (engaged && !ally.casting) withAlly(ally, () => { if (!playerImmobile()) tickPassiveProcs(now); });   // 昏迷中不觸發（盤查 A1，跟玩家同一條）
      }
    } catch (e) { console.error('隊友詠唱結算失敗', e); }
    allySwingTick(ally, now, engaged);
  });
}
/* 隊友普攻每拍結算（2026-11-12）：以前在 alliesTick 每秒一次批次補齊，攻速 193 的一秒 7 下
   擠在同一瞬間打完，畫面只播一次動作、數字一起跳，看起來像一秒一下。
   次數照舊由累積時間決定；每一下都重新確認目標在自己的普攻距離內（打死一隻不會直接打到遠處那隻）。 */
function allySwingTick(ally, now, engaged) {
  const reset = () => { ally._lastAttackAt = now; ally._atkAccum = 0; };
  // 詠唱中不普攻（官方規則，跟玩家一樣）；累積的攻擊時間也不留，免得詠唱完一口氣補刀
  if (!engaged || ally._downed || ally.casting || ally.autoAttack === false) return reset();
  // 昏迷、冰凍、石化、睡眠、混亂中不普攻（盤查 A1：以前只擋技能）
  if (withAlly(ally, playerImmobile)) return reset();
  const inReach = () => withAlly(ally, () => targetInAttackRange(state.monsters[0]));
  if (!inReach()) return reset();   // 還在往前走
  if (!ally._lastAttackAt) ally._lastAttackAt = now - TICK_MS;
  ally._atkAccum = (ally._atkAccum || 0) + Math.min(1000, now - ally._lastAttackAt);
  ally._lastAttackAt = now;
  const iv = Math.max(100, ally.attackInterval || 1000);
  let swings = 0;
  while (ally._atkAccum >= iv && swings < 3) {
    ally._atkAccum -= iv;
    swings++;
    if (!state.monsters.length || !inReach()) { ally._atkAccum = 0; break; }
    /* 一位隊友出錯不能拖垮其他人 */
    let hit = false;
    try { hit = withAlly(ally, () => playerAttack()); }
    catch (e) { console.error('隊友行動失敗', ally && ally._allyName, e); break; }
    // 真的打出去才給 UI 播動作（沒箭的弓箭手不該有攻擊動畫）
    if (hit) ally._swingAt = gameNow();
    if (ally._downed) break;
  }
}
function alliesTick() {
  const list = allyList();
  if (!list.length) return;
  const now = gameNow();
  // 沒怪（城內、清場等補怪）：只補輔助技能，跟玩家的慢心跳一樣
  if (!state.monsters || !state.monsters.length) {
    list.forEach(ally => {
      if (!ally || ally._downed || !allyOnThisMap(ally)) return;
      try { withAlly(ally, () => tryAutoCastSupportSkills()); } catch (e) { console.error('隊友輔助失敗', e); }
    });
    return;
  }
  list.forEach(ally => {
    if (!ally || !allyOnThisMap(ally)) return;
    if (ally._downed) {
      // 復活術（T9）由其他人的輔助自動施放處理；這裡只剩天地樹葉子那條路
      if (now >= (ally._reviveAt || 0)) tryAutoReviveAlly(ally);
      return;
    }
    tryAllyPotion(ally);        // 先喝水再打，免得這一輪就倒了
    tryAllySpPotion(ally);      // 藍水（#105）：要放技能就得有 SP
    ensureAllyAmmo(ally);       // 弓箭手隊友的箭由玩家供應
    /* 隊友的自動戰鬥（#105）。跟玩家跑的是**同兩支**函式，所以攻擊技能、
       輔助技能、SP 門檻、治癒術的 HP% 條件全部照玩家那套規則走，不另寫一份。

       跑在攻擊之前：先開 buff 再打，跟玩家的慢心跳順序一致。
       `withAlly` 期間 `saveGame()` 會自己跳過（見 saveGame 的註解）——
       castSkill 尾端就有一次，沒有那道保險這裡會把玩家的存檔蓋成隊友。 */
    // 站位系統起隊友有自己的位置，射程內就打，不再等玩家站定
    // 打王閃避中：不放攻擊技、不普攻（輔助照放）
    const engaged = state.monsters.length > 0 && !targetUnwanted() && !(typeof bossDodging === 'function' && bossDodging(ally));
    try {
      withAlly(ally, () => {
        tickCasting(now);   // 主要在 alliesCastTick 每拍結算；這裡再檢查一次沒有副作用
        tryAutoCastSupportSkills();   // 輔助先（見 tryAutoCastSkill 開頭）
        if (state.autoSkill && engaged) tryAutoCastSkill();
        /* 隊友自己掛上的場域效果也要跳（#131）。以前這段只長在 gameTick() 裡，
           而 gameTick 只跑玩家那一份——隊友祭司放的光耀之堂掛上去就沒人理，
           一跳都不會發生（放了完全沒作用，連他自己都沒回到血）。 */
        tickFieldEffects();
      });
    } catch (e) { console.error('隊友施法失敗', ally && ally._allyName, e); }
    // 普攻改在 alliesCastTick 每拍結算（2026-11-12），這裡只剩喝水、輔助、場域
  });
}

/* 弓箭手隊友要有箭才打得出去，而箭是**玩家供應**的（跟喝水同一個規則）。
   快照裡的 `equip.ammo` 是雇傭當下那個角色裝著的箭種，玩家背包不一定有；
   沒有的話就從玩家背包挑一種裝上。不處理的話畫面上一直播攻擊動作、
   戰鬥訊息卻只有「沒有箭矢」（使用者 2026-08-15 回報）。 */
function ensureAllyAmmo(ally) {
  if (!ally.equip) return;
  if (!allyNeedsAmmo(ally)) return;
  const cur = ally.equip.ammo;
  if (cur && getItemQty(cur) > 0) return;
  // 用完了但自動補隊友箭會補同一種（買得起 1 支才算）
  if (cur && state.autoBuyAllyArrow && ITEMS[cur] && ITEMS[cur].buyPrice && autoArrowBuyQty(ITEMS[cur], 1) > 0) return;
  const inv = state.inventory || [];
  const row = inv.find(r => !r.instanceId && isAmmoItem(r.item) && r.qty > 0);
  /* 玩家背包一種箭都沒有時**保留原本的箭種**（以前直接設成 null）。
     自動補箭要靠這個欄位才知道該買哪一種，設成 null 就沒有東西可買了。 */
  ally.equip.ammo = row ? row.item : (cur || ALLY_ARROW_FALLBACK);
}
function allyNeedsAmmo(ally) {
  const saved = state;
  state = ally;
  let need = false;
  try { need = needsAmmo() || ammoSkillInUse(); } catch (e) { need = false; }
  state = saved;
  return need;
}
/* 樂器、鞭的普攻不吃箭，但放在自動戰鬥的樂器攻擊、奧義箭亂舞、殘響這類技能會吃（使用者 2026-12-28） */
function ammoSkillInUse() {
  const ids = new Set(autoSkillSlots(state.autoSkillConfig).map(x => x && x.skillId).filter(Boolean));
  const sup = state.autoSupportSkills || {};
  return usableSkillEntries().some(({ sk }) => sk.consumeAmmo && (ids.has(sk.id) || sup[sk.id]) && weaponReqMet(sk.requiresWeapon));
}

/* ---------------- 全體輔助技（#95）----------------

   祭司那七支寫著「全體」的輔助技（聖母之頌歌／幸運之頌歌／霸邪之陣／神威祈福／
   撒水祈福／聖之祈福／緩毒術）在技能資料上只是多一個 `party: true`。
   castSkill 那邊已經算出「這次施放新推了哪些 buff」，這裡把同一批複製給每位隊友。

   **複製而不是共用同一個物件**：兩邊的殘餘時間各自遞減，而且護盾類的 buff 會被
   打掉耐久——共用一個物件等於三個人合用一面盾，第一個人挨打就把全隊的盾磨光了。

   **隊友自己放的也算數（#105）**：以前這裡第一行是 `if (_allyActing) return;`，
   那是「隊友還不會施放技能」年代的保險絲。現在隊友跑完整的自動戰鬥，
   祭司隊友的聖母之頌歌當然要發給玩家與另一位隊友。
   不會無限廣播——這支只是**複製已經算好的 buff**，不會再觸發一次施放。 */
/* 對「隊上除了施術者以外的每個人」跑一段程式，期間 state 換成他們自己的（#131）。

   `shareBuffsWithAllies()` 只搬得動 buff 陣列，但有三支技能不是靠 buff 生效的：
     痊癒術   直接清 state.playerAil
     光耀之堂 每跳直接加 state.hp
     聖音     每跳隨機跑一個祝福函式，函式裡什麼都改

   這三支共通的解法是「**換身之後把同一段程式再跑一次**」——不必為了分享
   把它們全部改寫成 buff。換身的規則跟隊友自己戰鬥時同一套，所以
   `recomputeDerived()`、`logMsg()` 這些在裡面都會落在正確的人身上。

   倒地的人不算（跟 shareBuffsWithAllies 同一條規則）。 */
function forEachPartyMate(fn) {
  const actor = _allyActing;                  // null＝現在動的是玩家
  const owner = allyOwnerState();
  const mates = [];
  if (actor && owner.hp > 0) mates.push(owner);   // 主角／敵方隊長倒下也不算：以前攻城被打倒的隊長靠光耀之堂回血，畫面上不見了還一直打人（玩家回報 2026-12-28）
  (owner.allies || []).forEach(a => { if (a && !a._downed && a !== actor) mates.push(a); });
  mates.forEach(m => {
    if (m === owner) withOwner(() => fn(m));
    else withAlly(m, () => fn(m));
  });
  return mates;
}
// 顯示用：這些人在訊息裡怎麼稱呼
function partyMateNames(mates) {
  const owner = allyOwnerState();
  return mates.map(m => (m === owner ? '你' : m._allyName)).join('、');
}

function shareBuffsWithAllies(fresh, freshShields, sk) {
  if (!fresh.length && !freshShields.length) return;
  const caster = _allyActing;                 // null＝玩家自己放的
  const owner = allyOwnerState();             // 換身中時的「真正的玩家」
  /* 收 buff 的人＝全隊扣掉施術者自己（他那份在 castSkill 裡已經推好了）。
     隊友放的時候玩家也在收禮名單上，這就是以前少掉的那一半。 */
  const everyone = [];
  if (caster) everyone.push(owner);
  (owner.allies || []).forEach(a => {
    if (a && !a._downed && a !== caster && allyOnThisMap(a)) everyone.push(a);
  });
  /* 有些全體技**只對拿對武器的人生效**（#131）：官方的速度激發只讓隊上
     拿斧或鈍器的人加速，拿劍的站在旁邊也沒有用。施術者那邊已經被
     `requiresWeapon` 擋過一次了，這裡擋的是**收禮的人**。 */
  const gate = sk.partyRequiresWeapon;
  const targets = gate ? everyone.filter(tg => (tg === owner
    ? withOwner(() => weaponReqMet(gate))
    : withAlly(tg, () => weaponReqMet(gate)))) : everyone;
  if (!targets.length) return;
  const lv = skillLv(sk.id);
  targets.forEach(tg => {
    if (!Array.isArray(tg.buffs)) tg.buffs = [];
    if (!Array.isArray(tg.shields)) tg.shields = [];
    // 同一支技能重放時先清掉自己上一次推的，跟玩家那邊同一條規則
    tg.buffs = tg.buffs.filter(b => b.skillId !== sk.id);
    tg.shields = tg.shields.filter(sh => sh.id !== sk.id);
    /* 互斥組也要照做（#130）。演奏／舞蹈／合奏／元素領域同時只能開一個，
       施術者那邊 castSkill 會把同組的舊 buff 換掉，收禮的人這裡不做的話
       就會一路疊著——吹口哨換成刺客的黃昏，隊友身上會兩首歌同時在響。

       **不能只看 `b.exclusiveGroup`**：只有演奏那一類會把組別寫進 buff 物件，
       元素領域那批沒寫（施術者那邊是用別的規則換掉的）。所以兩條都查：
       buff 自己帶的組別，以及「推這個 buff 的技能」屬於哪一組。 */
    const grp = sk.exclusiveGroup;
    if (grp) {
      tg.buffs = tg.buffs.filter(b => {
        if (b.exclusiveGroup === grp) return false;
        const from = b.skillId && SKILLS[b.skillId];
        return !(from && from.exclusiveGroup === grp);
      });
    }
    /* partyBuffMult：隊友拿到的倍率跟施術者不同（速度激發攻速：自己 +30%、隊友 +25%；凶砍 ATK：隊友 5/5/10/10/15%） */
    const pm = sk.partyBuffMult || {};
    fresh.forEach(b => {
      const m = pm[b.type] && lvArr(pm[b.type], lv);
      // 記下施放等級：收禮的人自己沒學這招，狀態欄查不到等級（使用者 2026-11-10）
      tg.buffs.push(Object.assign({}, b, { skillLv: b.skillLv || lv }, m ? { mult: m } : null));
    });
    /* 護盾的耐久要照**收禮那個人自己的** maxHp 重算——霸邪之陣寫的是「最大HP 的 12~30%」，
       照抄施術者那份的話，血薄的祭司會發給坦克一面只有自己血量三成的盾。 */
    freshShields.forEach(sh => {
      if (sh.shared) { tg.shields.push(sh); return; }   // 全隊共用同一個物件，次數一起扣
      const cp = Array.isArray(sk.shieldCapacityPct) ? sk.shieldCapacityPct[lv - 1] : sk.shieldCapacityPct;
      const copy = Object.assign({}, sh);
      if (cp != null) copy.remainingHp = Math.round((tg.maxHp || 1) * cp / 100);
      tg.shields.push(copy);
    });
    /* 重算衍生數值。玩家那份要用**玩家的身分**跑（換身中就是 withOwner），
       隊友那份照舊換身進去；withAlly 是可以巢狀的（見它的註解）。 */
    if (tg === owner) withOwner(() => recomputeDerived(false));
    else withAlly(tg, () => recomputeDerived(false));
  });
  const names = targets.map(tg => (tg === owner ? '你' : tg._allyName)).join('、');
  pushCombatLog(`  → 「${sk.name}」同時給了 ${names}。`, 'ally');
}

/* 護盾抵擋（霸邪之陣／暗之障壁／冰刃之牆），回傳扣完之後還剩多少傷害。

   抽成獨立一支是因為隊友也會拿到霸邪之陣的盾（#95）——兩邊必須用**同一套**
   消耗規則（先過期再看耐久與次數、只吃第一面、破了就丟掉），
   不然「玩家的盾擋一次扣一次、隊友的盾永遠不破」這種事不會有人發現。 */
/* 薄霧牆：遠程普攻 −75%（至少 1） */
function fogWallCut(holder, dmg, ranged) {
  if (!ranged) return dmg;
  const bs = holder.buffs || [];
  if (bs.some(b => b.type === 'fogwall')) dmg = Math.max(1, Math.round(dmg * FOGWALL_RANGED_MULT));
  // 光之盾（T9，CR_DEFENDER）：遠距離物理傷害 −20~80%
  const def = bs.find(b => b.type === 'defender');
  if (def) dmg = Math.max(1, Math.round(dmg * (1 - def.flatBonus / 100)));
  return dmg;
}
/* 能量外套（T9，SC_ENERGYCOAT，Renewal）：依目前 SP 每 20% 一階，減傷 6~30%、每次扣最大 SP 的 1~3%；SP 扣不起就解除 */
function energyCoatCut(holder, dmg) {
  const b = (holder.buffs || []).find(x => x.type === 'energycoat');
  if (!b || !holder.maxSp) return dmg;
  const per = Math.floor(Math.max(0, Math.floor(100 * holder.sp / holder.maxSp) - 1) / 20);
  const cost = Math.floor((10 + 5 * per) * holder.maxSp / 1000);
  if (holder.sp < cost) { holder.buffs = holder.buffs.filter(x => x !== b); return dmg; }
  holder.sp -= cost;
  return Math.max(1, Math.round(dmg * (1 - 6 * (1 + per) / 100)));
}
/* kind：'phys'（預設）／'magic'／'dot'。霸邪之陣（physOnly）只擋物理；魔法照樣全額，但會磨掉它的耐久與次數（rAthena SC_KYRIE）。
   暗之障壁、光之障壁（blocks）只擋近戰／遠程物理，魔法不擋也不耗次數（rAthena SC_SAFETYWALL、SC_PNEUMA） */
function absorbWithShields(holder, dmg, who, lane, ranged, kind) {
  if (!holder.shields || !holder.shields.length) return dmg;
  const now = gameNow();
  holder.shields = holder.shields.filter(sh => now < sh.expiresAt && sh.remainingCharges > 0 && sh.remainingHp > 0);
  const phys = !kind || kind === 'phys';
  if (kind === 'magic') holder.shields.forEach(x => { if (x.physOnly) { x.remainingHp -= dmg; x.remainingCharges -= 1; } });
  // 只擋近戰／只擋遠程的盾要對得上這一下的距離
  const sh = holder.shields.find(x => (phys || !(x.physOnly || x.blocks)) && (!x.blocks || (x.blocks === 'ranged') === !!ranged));
  if (!sh) return dmg;
  const absorbed = Math.min(dmg, sh.remainingHp);
  sh.remainingHp -= absorbed;
  sh.remainingCharges -= 1;
  const pre = who ? `${who} 的` : '';
  logMsg(`🛡️ ${pre}護盾抵擋了 ${absorbed} 點傷害！`, lane);
  if (sh.remainingCharges <= 0 || sh.remainingHp <= 0) {
    holder.shields = holder.shields.filter(x => x !== sh);   // 共用的盾：其他人身上那份下次過濾時一起消失
    logMsg(`🛡️ ${pre}護盾已破裂！`, lane);
  }
  return dmg - absorbed;
}

/* 隊友身上的 buff 也要倒數——`tickBuffs()` 只跑玩家那一份。

   **只在真的有東西過期時才重算衍生數值**：`recomputeDerived()` 是一千六百行的大函式，
   玩家已經每 100ms 跑一次，再乘上兩位隊友就是三倍成本。buff 沒變動時他們的數值
   也不會變，沒有必要重算。 */
function tickAllyBuffs() {
  allyList().forEach(ally => {
    if (!ally || !Array.isArray(ally.buffs) || !ally.buffs.length) return;
    const before = ally.buffs.length;
    ally.buffs = ally.buffs.filter(b => {
      b.msRemaining -= TICK_MS;
      return b.msRemaining > 0;
    });
    if (ally.buffs.length !== before) withAlly(ally, () => recomputeDerived(false));
  });
}

/* 隊友的冷卻也要倒數——`tickCooldowns()` 只跑玩家那一份，隊友的冷卻
   存的是 `ally.cooldowns`，沒人扣就永遠卡在原值，`skillReady()` 永遠 false，
   輔助技能只放得出第一發（每次雇傭一發），buff 時間到也不會補（#116）。 */
function tickAllyCooldowns() {
  allyList().forEach(ally => {
    if (!ally || !ally.cooldowns) return;
    Object.keys(ally.cooldowns).forEach(k => {
      ally.cooldowns[k] -= TICK_MS;
      if (ally.cooldowns[k] <= 0) delete ally.cooldowns[k];
    });
  });
}


/* 復活術（T9）的對象：還倒在這張地圖上的隊友（不含施術者自己） */
function downedAllyToRevive() {
  const owner = allyOwnerState();
  if (reviveBlocked()) return null;
  if (state !== owner && !(owner.hp > 0) && (owner._fallen || owner.dojo || owner.tower)) return owner;   // 主角先扶
  return (owner.allies || []).find(a => a && a._downed && a !== state && allyOnThisMap(a)) || null;
}

/* 自動補隊友的箭（#93）。**不能靠玩家那支 `tryAutoBuyArrow()`**：那支第一行就問
   `needsAmmo()`，問的是玩家自己有沒有拿弓——玩家是騎士、隊友是獵人的時候永遠是 false，
   箭用完就再也不會補，隊友從此站著不動。

   買的是玩家的箭（隊友本來就吃玩家的補給），所以整支在玩家的 state 底下跑，
   不需要 withAlly。箭種以隊友身上那把弓配的為準；那種箭商店沒賣就退回鋼鐵箭矢
   （商店買得到的裡面 ATK 最高的一種）。 */
const ALLY_ARROW_FALLBACK = 'steel_arrow';
const AUTO_BUY_ALLY_ARROW_QTY = 500;
const AUTO_BUY_ALLY_ARROW_THRESHOLD = 50;
// 隊友身上那把弓現在配的箭種（沒有就用退路），UI 顯示存量也用這支
function allyAmmoId(ally) {
  const id = ally && ally.equip ? ally.equip.ammo : null;
  const def = id ? ITEMS[id] : null;
  return (def && def.buyPrice) ? id : ALLY_ARROW_FALLBACK;
}
function allyArrowUsers() {
  return allyList().filter(a => allyNeedsAmmo(a));
}
function tryAutoBuyAllyArrow() {
  if (!state.autoBuyAllyArrow) return;
  allyArrowUsers().forEach(ally => {
    const id = allyAmmoId(ally);
    const def = ITEMS[id];
    if (!def || !def.buyPrice) return;
    if (getItemQty(id) > AUTO_BUY_ALLY_ARROW_THRESHOLD) return;
    const n = autoArrowBuyQty(def, AUTO_BUY_ALLY_ARROW_QTY);
    if (n > 0) buyItem(id, n);
  });
}
function setAutoBuyAllyArrow(v) { state.autoBuyAllyArrow = !!v; saveGame(); }
/* 主控直接選隊友的箭種（使用者 2026-12-28）：背包有的，加上商店有賣的。
   背包沒有的要靠自動購買補，沒開就不能選（選了也會馬上被 ensureAllyAmmo 換掉） */
function allyArrowChoices() {
  const sold = new Set(Object.values(NPC_SHOPS).flatMap(s => s.items || []));
  return Object.keys(ITEMS).filter(id => isAmmoItem(id) && (getItemQty(id) > 0 || sold.has(id)))
    .map(id => ({ id, qty: getItemQty(id), ok: getItemQty(id) > 0 || !!state.autoBuyAllyArrow }));
}
function setAllyAmmo(slot, id) {
  const ally = allyList().find(a => a && String(a._slot) === String(slot));
  const c = ally && ally.equip && allyArrowChoices().find(x => x.id === id);
  if (!c) return false;
  if (!c.ok) { logMsg(`⚠️ 背包沒有${ITEMS[id].name}，要先買或打開隊友箭矢的自動購買。`); return false; }
  if (!c.qty && autoArrowBuyQty(ITEMS[id], 1) < 1) { logMsg(`⚠️ 鋅幣不足，買不起${ITEMS[id].name}。`); return false; }
  ally.equip.ammo = id;
  tryAutoBuyAllyArrow();
  withAlly(ally, () => recomputeDerived(false));
  // 存回那隻角色自己的存檔，重新整理、切過去都還是這種箭
  const raw = isCompanion(ally) ? null : readSaveSlot(slot);
  if (raw && raw.equip) { raw.equip.ammo = id; writeSaveSlot(slot, raw); }
  logMsg(`🏹 ${ally._allyName} 改用${ITEMS[id].name}（剩 ${getItemQty(id)} 支）。`);
  saveGame();
  return true;
}

/* 隊友承傷。倒地的不列入分配，那 20% 要退回玩家——
   不然隊友一死怪的攻擊就憑空少掉，變成「死光反而安全」。
   十字軍犧牲：有該 buff 的隊友優先被攻擊（65%~80%）。 */
/* 怪的普攻打誰（站位系統 2026-11-09）：最前排還站著的人。回傳 null＝打玩家。
   最前排是玩家時，掛著犧牲的隊友照機率替他擋。 */
function pickMonsterTarget() {
  const alive = allyAliveList();
  if (!alive.length) return null;
  if (!(allyOwnerState().hp > 0)) return alive[0];   // 玩家已倒下（攻城中）：打還站著的隊友
  const front = frontMember();
  if (front !== allyOwnerState()) return front;
  const devotionAlly = alive.find(a => (a.buffs || []).some(x => x.type === 'devotion' && (x.msRemaining || 0) > 0));
  if (devotionAlly) {
    const b = devotionAlly.buffs.find(x => x.type === 'devotion');
    if (rng() * 100 < ((b && b.targetPlayerPct) || 75)) return devotionAlly;
  }
  return null;
}

function allyTakeDamage(ally, dmg, sourceName, srcMon, what) {
  ally.hp = Math.max(0, (ally.hp || 0) - Math.max(1, Math.round(dmg)));
  if (dmg > 0 && srcMon) noteTakenDamage(ally, Math.round(dmg), srcMon, what);
  // 頭上跳數字（盤查 A4）：換身中飄在這位隊友頭上。dmg 0 是「已經扣過、只走倒地」的呼叫
  if (dmg > 0 && typeof showPlayerFloat === 'function') withAlly(ally, () => showPlayerFloat('-' + Math.round(dmg), 'element-bad'));
  // 隊友詠唱中被打到就斷（T8，跟玩家同一條規則；CastCancel:false 與劍魚卡免疫）
  if (ally.casting && (ally.casting.cancel || ally.hp <= 0)) withAlly(ally, () => interruptCast(ally.hp <= 0 ? '倒地' : '受到攻擊'));
  if (ally.hp <= 0 && !ally._downed) {
    ally._downed = true;
    ally._reviveAt = gameNow() + ALLY_DOWN_REVIVE_CD_SEC * 1000;
    logMsg(`💀 ${ally._allyName} 被${sourceName || '敵人'}擊倒了！`);
  }
  return dmg;
}

// 用天地樹葉子把倒地的隊友扶起來（自動購買由 tryAutoBuyReviveLeaf 負責補貨）
function reviveAlly(ally, silent) {
  if (!ally || !ally._downed || reviveBlocked()) return false;
  if (getItemQty(ALLY_REVIVE_ITEM) < 1) {
    if (!silent) logMsg(`⚠️ 沒有${ITEMS[ALLY_REVIVE_ITEM].name}，無法扶起 ${ally._allyName}。`);
    return false;
  }
  removeItem(ALLY_REVIVE_ITEM, 1);
  ally._downed = false;
  ally.hp = Math.max(1, Math.round(ally.maxHp * 0.5));
  ally.sp = ally.maxSp;
  ally._atkAccum = 0; ally._lastAttackAt = 0;
  logMsg(`🍃 用${ITEMS[ALLY_REVIVE_ITEM].name}扶起了 ${ally._allyName}（HP 50%）。`);
  return true;
}
// 面板上那顆「扶起」用的：照存檔格找人
function reviveAllyBySlot(slot) {
  const a = allyList().find(x => x && x._slot === String(slot));
  if (!a) return false;
  const ok = reviveAlly(a);
  if (ok) saveGame();
  return ok;
}
function tryAutoReviveAlly(ally) {
  if (!state.autoReviveAlly || isCompanion(ally)) return false;
  return reviveAlly(ally, true);
}
// 回安全區時全隊免費滿血復活
function reviveAlliesInTown() {
  allyList().forEach(a => {
    if (!a) return;
    a._downed = false; a._reviveAt = 0;
    a.hp = a.maxHp; a.sp = a.maxSp;
    a._atkAccum = 0; a._lastAttackAt = 0;
  });
}
/* 隊友喝水：喝的是**玩家背包裡**的藥水（快照沒有自己的背包）。
   走跟玩家同一組 ITEMS 欄位（heal / healPct），但回的是隊友的 HP。
   `useItem()` 不能直接用——那支會把回復量算在當下的 state 上，
   而我們要的是「從玩家背包扣一瓶、補到隊友身上」。 */
const ALLY_POTION_FALLBACK = 'red_potion';
/* 隊友的自然回復（#105）。以前隊友的 HP/SP **完全不會自己回**——
   只有雇傭當下、被扶起、回城鎮這三個時機補滿，中間全靠灌藥水。
   SP 更慘：沒有藍水那條路，放完就是放完。
   使用者 2026-08-16 指定「給隊友自然回復」，直接借玩家那一支
   `passiveRegen()` 換身跑，公式與放置加速倍率完全一致，不另開一套。 */
function tickAllyRegen() {
  allyList().forEach(a => {
    if (!a || a._downed) return;
    try { withAlly(a, () => passiveRegen()); }
    catch (e) { console.error('隊友自然回復失敗', a && a._allyName, e); }
  });
}

function allyPotionHeal(def, ally) {
  let amt = 0;
  if (def.heal) amt += def.heal;
  if (def.healPct) amt += Math.round(ally.maxHp * def.healPct / 100);
  return amt;
}
function tryAllyPotion(ally) { return healStatScope('potion', () => tryAllyPotionInner(ally)); }
function tryAllyPotionInner(ally) {
  const cfg = state.allyPotion || {};
  if (!cfg.enabled || isCompanion(ally)) return false;
  if (ally._downed) return false;
  const pct = (cfg.hpThreshold || 50) / 100;
  if (ally.hp >= ally.maxHp * pct) return false;
  const ids = [cfg.primary, cfg.fallback || ALLY_POTION_FALLBACK].filter(Boolean);
  for (const id of ids) {
    const def = ITEMS[id];
    if (!def) continue;
    if (getItemQty(id) <= 0 && state.autoBuyAllyPotion && def.buyPrice) {
      const unit = Math.max(1, Math.round(def.buyPrice * (state.shopDiscountMult || 1)));
      if (state.gold >= unit * AUTO_BUY_QTY) buyItem(id, AUTO_BUY_QTY);
    }
    if (getItemQty(id) <= 0) continue;
    const amt = allyPotionHeal(def, ally);
    if (amt <= 0) continue;
    removeItem(id, 1); liveRateUse(id);
    const before = ally.hp;
    ally.hp = Math.min(ally.maxHp, ally.hp + amt);
    pushCombatLog(`  → ${ally._allyName} 喝了${def.name}，回復 ${Math.round(ally.hp - before)} 點HP。`, 'ally');
    return true;
  }
  return false;
}
function setAllyPotionCfg(key, value) {
  if (!state.allyPotion) state.allyPotion = { enabled: true, primary: '', fallback: ALLY_POTION_FALLBACK, hpThreshold: 50 };
  state.allyPotion[key] = value;
  saveGame();
}
function setAutoBuyAllyPotion(v) { state.autoBuyAllyPotion = !!v; saveGame(); }

/* 隊友的藍水（#105）。隊友開始自己放技能之後 SP 就是消耗品了，
   結構完全比照上面的紅水：玩家背包供應、門檻可調、沒了自動買。 */
const ALLY_SP_POTION_FALLBACK = 'blue_potion';
const AUTO_BUY_ALLY_SP_QTY = 100;
function allyPotionSpRestore(def, ally) {
  let amt = 0;
  if (def.restoreSp) amt += def.restoreSp;
  if (def.restoreSpPct) amt += Math.round(ally.maxSp * def.restoreSpPct / 100);
  return amt;
}
function tryAllySpPotion(ally) {
  const cfg = state.allySpPotion || {};
  if (!cfg.enabled || isCompanion(ally)) return false;
  if (ally._downed) return false;
  const pct = (cfg.spThreshold || 30) / 100;
  if (ally.sp >= ally.maxSp * pct) return false;
  const ids = [cfg.primary, cfg.fallback || ALLY_SP_POTION_FALLBACK].filter(Boolean);
  for (const id of ids) {
    const def = ITEMS[id];
    if (!def) continue;
    if (getItemQty(id) <= 0 && state.autoBuyAllySpPotion && def.buyPrice) {
      const unit = Math.max(1, Math.round(def.buyPrice * (state.shopDiscountMult || 1)));
      if (state.gold >= unit * AUTO_BUY_ALLY_SP_QTY) buyItem(id, AUTO_BUY_ALLY_SP_QTY);
    }
    if (getItemQty(id) <= 0) continue;
    const amt = allyPotionSpRestore(def, ally);
    if (amt <= 0) continue;
    removeItem(id, 1); liveRateUse(id);
    const before = ally.sp;
    ally.sp = Math.min(ally.maxSp, ally.sp + amt);
    pushCombatLog(`  → ${ally._allyName} 喝了${def.name}，回復 ${Math.round(ally.sp - before)} 點SP。`, 'ally');
    return true;
  }
  return false;
}
function setAllySpPotionCfg(key, value) {
  if (!state.allySpPotion) state.allySpPotion = { enabled: true, primary: '', fallback: ALLY_SP_POTION_FALLBACK, spThreshold: 30 };
  state.allySpPotion[key] = value;
  saveGame();
}
function setAutoBuyAllySpPotion(v) { state.autoBuyAllySpPotion = !!v; saveGame(); }

// 自動購買天地樹葉子：抄 tryAutoBuyArrow 的形狀（低於門檻就補貨、錢不夠就安靜跳過）
const AUTO_BUY_LEAF_THRESHOLD = 2;
const AUTO_BUY_LEAF_QTY = 5;
function tryAutoBuyReviveLeaf() {
  if (!state.autoBuyReviveLeaf) return;
  if (!allyList().some(a => !isCompanion(a))) return;
  if (getItemQty(ALLY_REVIVE_ITEM) > AUTO_BUY_LEAF_THRESHOLD) return;
  const def = ITEMS[ALLY_REVIVE_ITEM];
  if (!def || !def.buyPrice) return;
  const unit = Math.max(1, Math.round(def.buyPrice * (state.shopDiscountMult || 1)));
  if (state.gold < unit * AUTO_BUY_LEAF_QTY) return;
  buyItem(ALLY_REVIVE_ITEM, AUTO_BUY_LEAF_QTY);
}
function setAutoBuyReviveLeaf(v) { state.autoBuyReviveLeaf = !!v; saveGame(); }
function setAutoReviveAlly(v) { state.autoReviveAlly = !!v; saveGame(); }

/* 怪打隊友：換身成隊友，跑玩家挨普攻的同一支（monsterMeleeHit）。
   以前另寫一份只算迴避與防禦，隊友的屬性鎧甲、減傷卡、自動防禦、光之盾、反射、
   受擊觸發對普攻都沒用，被怪放技能時（本來就換身跑）卻全部有算（2026-12-12 盤查 A2）。
   訊息裡的「你」換身中會換成隊友名字，飄字也飄在隊友頭上。 */
function monsterAttackAlly(mon, monDef, ally) {
  withAlly(ally, () => withLogLane('ally', () => monsterMeleeHit(mon, monDef)));
}

/* ---------------- 屬性加點 ----------------
   兩條公式皆採用 RO 正式版對照表（巴哈姆特/RO Wiki 公開資料）換算：
     每級獲得素質點 = floor((等級-1)/5) + 3   （36~40級每級10點、41~45級每級11點...，與官方對照表一致）
     加點所需素質點 = 2 + floor((目前數值-1)/10)（1→2 花2點、10→11花2點、11→12花3點...與官方2~11/12~21...對照表一致）
------------------------------------------------- */
function statPointsAtLevel(level) {
  return Math.floor((level - 1) / 5) + 3;
}
/* 加點成本。100 以下是官方那條「每 10 點漲 1」（`floor((N−1)/10)+2`），
   **100 以上另有一張表**（使用者 2026-08-16 給的官方數字，#112）：

     現值 101~105 → 每點 16      現值 116~120 → 每點 28
     現值 106~110 → 每點 20      現值 121~125 → 每點 32
     現值 111~115 → 每點 24      現值 126~130 → 每點 36

   參數是「目前的素質值」，回傳的是**再加 1 點**要花多少——所以 current=100 走的
   還是舊公式（11 點），第一次吃到 16 是 101→102。
   接得上：舊公式在 91~100 這一段算出來就是 11，跟使用者給的「92~100 每點 11」一致。

   代價差距很大：單項 1→99 共 628 點，1→130 要 1,394 點（後面那 31 點就花掉 766 點，
   光是 121→130 就佔 304 點）。Lv200 一路升上來總共拿得到 4,497 點，
   剛好夠把**三項多一點**點到 130——所以 130 這條線本來就不是每項都點得滿，這是刻意的。 */
const STAT_COST_HIGH = [
  [105, 16], [110, 20], [115, 24], [120, 28], [125, 32], [130, 36],
];
function statPointCost(currentValue) {
  if (currentValue <= 100) return 2 + Math.floor((currentValue - 1) / 10);
  for (const [cap, cost] of STAT_COST_HIGH) if (currentValue <= cap) return cost;
  return STAT_COST_HIGH[STAT_COST_HIGH.length - 1][1];
}

/* ---- 素質洗點（#120）----
   收 10 萬鋅幣，把加過的點全部退回來重點。

   退幾點是**照當初實際花掉的算**，不是照現在的數值乘一個係數——
   加點成本是階梯式的（101 以上另一張表，見 statPointCost），
   用係數估會退多退少，退多了就是無限增點的漏洞。
   所以從 1 一路加到目前值，把每一階的成本加起來，那就是真正花掉的總額。 */
const STAT_RESET_COST_ZENY = 100000;
function statPointsSpentOn(value) {
  let total = 0;
  for (let v = 1; v < value; v++) total += statPointCost(v);
  return total;
}
function statResetRefund() {
  return BASE_STAT_KEYS.reduce((sum, k) => sum + statPointsSpentOn(state.stats[k] || 1), 0);
}
function statResetBlockReason() {
  if (state.gold < STAT_RESET_COST_ZENY) {
    return `鋅幣不足，需要 ${STAT_RESET_COST_ZENY.toLocaleString()}z。`;
  }
  if (statResetRefund() <= 0) return '你還沒有加過任何素質點。';
  return null;
}
function resetStats() {
  if (statResetBlockReason()) return false;
  const refund = statResetRefund();
  state.gold -= STAT_RESET_COST_ZENY;
  BASE_STAT_KEYS.forEach(k => { state.stats[k] = 1; });
  state.statPoints += refund;
  recomputeDerived(true);
  /* 素質歸零之後最大 HP/SP 會掉，目前值要跟著夾——
     不夾的話會出現 HP 12000/3000 這種畫面（而且回血邏輯會以為滿血） */
  state.hp = Math.min(state.hp, state.maxHp);
  state.sp = Math.min(state.sp, state.maxSp);
  logMsg(`🔄 素質洗點完成！退回 ${refund} 點素質點，花費 ${STAT_RESET_COST_ZENY.toLocaleString()}z。`);
  saveGame();
  return true;
}

function allocateStat(key) {
  const statCap = statCapOf();   // 三轉 130、其餘 99（#111）
  if (state.stats[key] >= statCap) return false;
  const cost = statPointCost(state.stats[key]);
  if (state.statPoints < cost) return false;
  state.stats[key]++;
  state.statPoints -= cost;
  recomputeDerived(false);
  saveGame();
  return true;
}

/* ---------------- 技能 ---------------- */
/* 還沒達成的前置 [{skillId, level, name}]，空陣列＝可以點。
   requires：單一物件或陣列（全部要達成）；requiresAny：多個版本任一達成即可
   （js/skill_requires.js，官方同技能在不同職業前置不同）。多版本時回報缺最少的那版。 */
function skillMissingReq(sk) {
  const learned = state.learnedSkills || {};
  const miss = list => list.filter(r => (learned[r.skillId] || 0) < r.level)
    .map(r => ({ ...r, name: (findSkillAnywhere(r.skillId) || {}).name || r.skillId }));
  if (sk.requiresAny) {
    // 只看這個角色路線上有的版本，不然會叫舞孃去學詩人的歌
    const have = id => getAllLearnedJobs().some(j => (JOB_TREE[j].skills || []).some(s => s.id === id));
    const vers = sk.requiresAny.filter(v => v.every(r => have(r.skillId)));
    const res = (vers.length ? vers : sk.requiresAny).map(miss).sort((a, b) => a.length - b.length);
    return res[0];
  }
  return miss(sk.requires ? (Array.isArray(sk.requires) ? sk.requires : [sk.requires]) : []);
}

function levelUpSkill(skillId) {
  // 搜尋所有已解鎖職業的技能
  const sk = findSkillById(skillId);
  if (!sk) return false;
  if (sk.isQuest) return false;
  const currentLv = state.learnedSkills[skillId] || 0;
  if (currentLv >= sk.maxLv) return false;

  /* 前置技能檢查。`requires` 可以是一個 `{skillId, level}`，也可以是一個陣列——
     官方有不少技能是**兩個以上**的前置（智者的薄霧牆要風＋水兩個元素領域、
     速讀術要三個），寫成陣列才表達得出來。單一物件的舊寫法照舊，不用改既有的 48 筆。 */
  const missing = skillMissingReq(sk);
  if (missing.length) {
    logMsg(`⚠️ 需要先學習${missing.map(r => `「${r.name}」Lv${r.level}`).join('、')}！`);
    return false;
  }

  // 找出這個技能所屬的職業
  const skillJobId = findSkillJob(skillId);
  if (!skillJobId) return false;

  // 檢查該職業（含共用池的夥伴）的技能點是否足夠
  if (!state.jobSkillPoints) state.jobSkillPoints = {};
  let paidJob = spendSkillPoint(skillJobId);
  // 一轉借來的招（法師/服事）源池為 0 時，回退到現職的共用池，避免轉職後點了卻點不動
  if (!paidJob && skillJobId !== state.jobId) {
    const cur = JOB_TREE[state.jobId];
    if (cur && cur.borrowedFrom && cur.borrowedFrom[skillId]) {
      paidJob = spendSkillPoint(state.jobId);
    }
  }
  /* 現職點數可點祖先職業的技能（官方：二轉的點數能補一轉技能）。原本只開放三轉，
     官方前置接上後（js/skill_requires.js）騎士的雙手劍加速要一轉的雙手劍修練，
     轉職時沒點就永遠點不到，所以二轉起就開放 */
  if (!paidJob && (JOB_TREE[state.jobId]?.tier || 0) >= 2) {
    let cur = JOB_TREE[state.jobId];
    let isAncestor = false;
    while (cur) { if (cur.id === skillJobId) { isAncestor = true; break; } cur = JOB_TREE[cur.parent]; }
    if (isAncestor) paidJob = spendSkillPoint(state.jobId);
  }
  if (!paidJob) {
    logMsg(`⚠️ ${JOB_TREE[skillJobId].name} 的技能點不足！`);
    return false;
  }

  state.learnedSkills[skillId] = currentLv + 1;
  state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
  logMsg(`${sk.name} 升級至 Lv${currentLv + 1}！（${JOB_TREE[paidJob].name} 技能點 -1）`);
  recomputeDerived(true);
  saveGame();
  return true;
}

/* ---------------- 二轉與進階二轉共用技能點池（#101） ----------------

   使用者 2026-08-15 指定：「職業2跟2.5 技能點應該是通用的 沒有限定只能點2或2.5」。

   進階二轉用 `borrowSkillsFrom` 把二轉的技能整份借過來，官方也是同一棵樹，
   但技能點是照職業分池的。分開的後果是**兩邊的點數會互相卡住**：
     · 二轉階段沒點完的點數 → 那些技能現在判給進階二轉（findSkillJob 現職優先），
       扣的是進階二轉的池子，二轉剩下的點數永遠花不掉
     · 進階二轉的點數 → 只花得動同一棵樹，但玩家想補二轉的招時看到的是「技能點 0」

   合併只發生在**花點數**的時候；發點數（earnedSkillPoints）照舊各算各的，
   所以 resetSkills() 的上限修復邏輯不受影響。 */
function skillPointPoolJobs(jobId) {
  const jd = JOB_TREE[jobId];
  if (!jd) return [jobId];
  const out = [jobId];
  /* 二轉 / 進階二轉 / 三轉是同一條線上的同一個池（#101、#111）。
     三轉沒有自己的技能，職業等級發的點數要花得掉就得併進來，
     不然轉了三轉之後每升一級都拿到一點永遠用不到的技能點。 */
  const lineage = j2 => {
    const out2 = [];
    let cur = JOB_TREE[j2];
    while (cur && cur.tier >= 2) { out2.push(cur.id); cur = JOB_TREE[cur.parent]; }
    return out2;
  };
  if (jd.tier >= 2) {
    lineage(jobId).forEach(id => { if (!out.includes(id)) out.push(id); });
    // 往下找：以這條線為母職的更高階職業也算同一個池
    Object.values(JOB_TREE).forEach(j => {
      if (j.tier > 2 && lineage(j.id).includes(jobId) && !out.includes(j.id)) out.push(j.id);
    });
  }
  // 3轉多餘點可點1轉技能：把整條血脈（含1轉/初心者）也併入
  if (jd.tier >= 3) {
    let cur = JOB_TREE[jd.parent];
    while (cur) { if (!out.includes(cur.id)) out.push(cur.id); cur = JOB_TREE[cur.parent]; }
  }
  return out;
}

// 這個職業實際可動用的技能點（含共用池）
function skillPointsAvailable(jobId) {
  const pts = state.jobSkillPoints || {};
  let avail = skillPointPoolJobs(jobId).reduce((n, j) => n + (pts[j] || 0), 0);
  // 3轉多餘點可點1轉：若查詢的是祖先職業且現職為3轉，回退顯示現職池
  if (avail === 0 && jobId !== state.jobId && (JOB_TREE[state.jobId]?.tier || 0) >= 2) {
    let cur = JOB_TREE[state.jobId];
    while (cur) {
      if (cur.id === jobId) { avail = skillPointPoolJobs(state.jobId).reduce((n, j) => n + (pts[j] || 0), 0); break; }
      cur = JOB_TREE[cur.parent];
    }
  }
  return avail;
}

/* 扣一點，回傳實際扣到哪個職業的池子（扣不到回 null）。
   先扣自己的、再扣夥伴的——這樣「先花完現在這個職業的點」的直覺不變。 */
function spendSkillPoint(jobId) {
  if (!state.jobSkillPoints) state.jobSkillPoints = {};
  for (const j of skillPointPoolJobs(jobId)) {
    if ((state.jobSkillPoints[j] || 0) > 0) { state.jobSkillPoints[j]--; return j; }
  }
  return null;
}

// 找出技能所屬的職業 ID
function findSkillJob(skillId) {
  /* 找「真正擁有這招」的職業——自己的技能才是自己的，借來的不算。

     舊版「現職優先」會把借來的招全判給最上層職業（修羅借走整條線、
     十字刺客借走刺客），導致一轉（服事/法師）的點被算進二轉的池子，
     重置後一轉那格歸零、一轉點數有卻點不動（#121 法師系同例）。
     改為先找真主（`borrowedFrom` 排除），找不到（超級新手借了未學職業）
     才退回現職/沿線掃描。 */
  const isOwn = j => (j.skills || []).some(s => s.id === skillId && !(j.borrowedFrom || {})[s.id]);
  const cur = JOB_TREE[state.jobId];
  if (cur && isOwn(cur)) return state.jobId;
  const allJobs = getAllLearnedJobs();
  for (const jobId of allJobs) {
    const job = JOB_TREE[jobId];
    if (!job) continue;
    if (isOwn(job)) return jobId;
  }
  for (const jobId of allJobs) {
    const job = JOB_TREE[jobId];
    if (!job) continue;
    if (job.skills.find(s => s.id === skillId)) return jobId;
  }
  return null;
}

/* 這個職業「應該」有多少技能點——技能點的唯一真相來源。

   來源只有兩個：職業等級每升 1 級給 1 點（所以是 jobLevel − 1），
   以及轉生時補給新手的那一筆（`rebirthSkillPoints()`，目前是 11 點）。

   會需要這支，是因為**轉生曾經把技能留在身上卻照樣發點**（見 doRebirth 的註解）：
   新手四個技能已經點滿 20 點了，又拿到 11 點，等於憑空多出 20 點。
   doRebirth 那邊已經修成「清空技能」，但**已經壞掉的存檔修不回來**——
   所以 resetSkills() 兼任修復入口：重置時算出上限，多的直接砍掉。

   **進階二轉取代二轉（#116）**：官方進階二轉是把二轉整個換掉（領主騎士取代騎士），
   不是「在騎士之上再疊一個」。沿線上同時有騎士與領主騎士時，騎士那 49 點
   （JOB50）就不該再算——不然滿級會 20+49+49+69=187，玩家重置時卻只拿得到
   lordknight 的 69 點，白白少掉騎士那筆。正確是 20（新手）+49（一轉）+
   69（進階二轉）=138，三轉再 +69=207。 */
function advancedReplacementOf(jobId) {
  const jd = JOB_TREE[jobId];
  if (!jd || jd.tier !== 2) return null;
  return getAllLearnedJobs().find(j => {
    const jj = JOB_TREE[j];
    return jj && jj.tier === 2.5 && jj.parent === jobId;
  }) || null;
}
function earnedSkillPoints(jobId) {
  // 這個二轉已被沿線上的進階二轉取代 → 它的點數由進階那格承接，不再單獨算
  if (advancedReplacementOf(jobId)) return 0;
  // 沒有技能可點的職業（v2 初心者）：轉職時點數就作廢了，重置不能再發回來變死點
  const jd = JOB_TREE[jobId];
  if (jd && !jobNeedsSkillPoints(jd)) return 0;
  const lv = (jobId === state.jobId) ? state.jobLevel : ((state.jobLevelHistory || {})[jobId] || 0);
  let pts = Math.max(0, lv - 1);
  // 轉生後的新手多一筆，湊到「JOB10 時剛好點滿新手全部技能」
  if (jobId === 'novice' && (state.rebirthCount || 0) > 0) pts += rebirthSkillPoints();
  return pts;
}

function resetSkills() {
  if (!state.jobSkillPoints) state.jobSkillPoints = {};
  const allJobs = getAllLearnedJobs();
  let totalSpent = 0;
  let totalTrimmed = 0;

  /* 1) 收技能：每個技能 id 只算一次。任務技能（isQuest）是轉職直接送的 1 級、
     無法用點升級，重置要保留。其餘技能全部刪掉、算進返還點數。 */
  for (const skId of Object.keys(state.learnedSkills || {})) {
    const lv = state.learnedSkills[skId] || 0;
    if (lv <= 0) continue;
    const sk = findSkillById(skId);
    if (sk && sk.isQuest) continue;
    totalSpent += lv;
    delete state.learnedSkills[skId];
  }

  /* 2) 各池直接歸還到「應得」的量——earnedSkillPoints 是技能點的唯一真相來源
     （職業等級每級 1 點，轉生新手再補一筆）。

     不照「點花在哪個技能的池」去還：三轉修羅整份借走母職的技能（findSkillJob
     現職優先），同一招的點可能是從一轉或二轉的池花出去的，照技能歸還會跨池
     互搶、又被 cap 砍掉（#121）。改成分池重算後，**一轉（服事）應得 49、
     二轉線（champion+sura）應得 138**，互不侵蝕——修羅滿級重置後二轉技能點
     就是 138，服事就是 49。

     多出來的（舊 #116 重生 bug 的溢出）砍掉，少的補足，最後各池恰等於應得。 */
  const seenPools = new Set();
  for (const jobId of allJobs) {
    const pool = skillPointPoolJobs(jobId).filter(j => allJobs.includes(j)).sort();
    const key = pool.join(',');
    if (seenPools.has(key) || !pool.length) continue;
    seenPools.add(key);
    for (const j of pool) {
      const want = earnedSkillPoints(j);
      const have = state.jobSkillPoints[j] || 0;
      if (have > want) totalTrimmed += have - want;
      state.jobSkillPoints[j] = want;
    }
  }

  /* 3) 已經不在路線上的職業也要掃——pruneOtherJobLines 漏掉、或舊存檔殘留的池子
     都會被 skillPoints 加總進去，看起來就是「有點卻沒地方點」。 */
  Object.keys(state.jobSkillPoints).forEach(j => {
    if (allJobs.includes(j)) return;
    totalTrimmed += state.jobSkillPoints[j] || 0;
    delete state.jobSkillPoints[j];
  });

  state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
  logMsg(`技能已重置，返還 ${totalSpent} 點技能點。`);
  if (totalTrimmed > 0) {
    logMsg(`🧹 清除了 ${totalTrimmed} 點溢出的技能點（超過職業等級應得的上限）。`);
  }
  recomputeDerived(true);
  saveGame();
}

/* 補回被舊重置 bug 吃掉的技能點（#116）。

   舊版 resetSkills 對進階二轉／三轉會少還點數（騎士那 49 點被誤算進總量、
   又被各自的 earned 上限砍掉），導致玩家滿級只剩 69 點而不是 138（進階二轉）
   ／207（三轉）。這支在讀檔時跑一次：照**目前職業與 JOB 等級**算出該有的總點數，
   跟「池子剩點＋已投資在技能上的點」比較，少了就把差額補進目前職業的池子。

   只補差額、不砍多——多出來的（舊 bug 殘留的溢出）保持原樣，
   需要時再走「重置技能」由 resetSkills 收尾。 */
function repairSkillPointDeficit() {
  if (!state || !state.jobId) return 0;
  const allJobs = getAllLearnedJobs();
  if (!allJobs.length) return 0;
  if (!state.jobSkillPoints) state.jobSkillPoints = {};
  // 該有的總量：沿線上各職業 earned 加總（進階二轉取代二轉的規則已內建）
  let correct = 0;
  allJobs.forEach(j => { correct += earnedSkillPoints(j); });
  // 現有總量：池子剩點 + 已投資在技能上的點
  let have = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
  Object.keys(state.learnedSkills || {}).forEach(id => {
    const sk = findSkillById(id);
    if (sk && sk.isQuest) return;
    have += state.learnedSkills[id] || 0;
  });
  const deficit = correct - have;
  if (deficit <= 0) return 0;
  // 補進目前職業的池子
  state.jobSkillPoints[state.jobId] = (state.jobSkillPoints[state.jobId] || 0) + deficit;
  state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
  logMsg(`🔧 偵測到舊版重置少還 ${deficit} 點技能點，已補回（依職業等級應得 ${correct} 點）。`);
  return deficit;
}

/* 補回被舊重置 bug 刪掉的任務技能（#116）。
   舊版 resetSkills 連任務技能（isQuest，轉職自帶 1 級、無法用點升級）也一起刪了，
   而任務技能只在 doJobChange 補發、讀檔不會補，所以會永久消失、顯示 0 級。
   這支在讀檔時掃沿線上所有職業的任務技能，缺了／是 0 就補回 1 級。 */
function repairQuestSkills() {
  if (!state || !state.jobId) return 0;
  const allJobs = getAllLearnedJobs();
  if (!allJobs.length) return 0;
  if (!state.learnedSkills) state.learnedSkills = {};
  let fixed = 0;
  allJobs.forEach(jobId => {
    const job = JOB_TREE[jobId];
    if (!job || !job.skills) return;
    job.skills.forEach(sk => {
      if (!sk.isQuest) return;
      if (!state.learnedSkills[sk.id] || state.learnedSkills[sk.id] < 1) {
        state.learnedSkills[sk.id] = 1;
        fixed++;
        logMsg(`🔧 補上任務技能「${sk.name}」1 級。`);
      }
    });
  });
  return fixed;
}


/* 沒有 rAthena 冷卻資料的技能（自動念咒等）退回 skills.js 的冷卻秒數。
   舊的 skillCdFlat（卡片冷卻 ±秒）魔改已廢除（D2），裝備改用 js/item_effects.js 的官方語意。
   **下限 0.5 秒**：避免無限連發。 */
const MIN_COOLDOWN_MS = 500;
/* 這招放完要等多久（毫秒）：場地技自己的冷卻 → 官方資料（SKILL_CAST）＋卡片修正 → skills.js 的 cooldown 當備案。
   施放與各畫面的「冷卻」都用這支，免得對不上（使用者 2026-12-09：治癒術輔助技頁寫 4s、技能樹寫 0） */
/* 沒有延遲、會狂放的技能最少間隔 1 秒（使用者 2026-12-12：大地之擊狂放）。
   只套這份清單：其他冷卻為 0 的（狂擊、金錢攻擊…）照官方不動 */
const SKILL_MIN_REPEAT_MS = 1000;
const SKILL_MIN_REPEAT_IDS = new Set(['tf_detoxify', 'bs_hammerfall', 'as_poisonreact', 'lk_parrying', 'ws_cartboost', 'cr_shrink',
  'rg_closeconfine', 'lg_banishingpoint', 'gc_antidote', 'wl_release', 'rk_phantomthrust', 'ra_electricshocker', 'ra_clusterbomb',
  'ra_firingtrap', 'ra_iceboundtrap', 'ra_wugstrike', 'ra_camouflage', 'rk_giantgrowth', 'rk_vitalityactivation', 'rk_stonehardskin',
  'rk_fightingspirit', 'rk_abundance', 'rk_luxanima']);
function skillCooldownMs(sk, lv) {
  const cd = skillCooldownMsRaw(sk, lv);
  return cd > 0 || !sk || !SKILL_MIN_REPEAT_IDS.has(sk.id) ? cd : SKILL_MIN_REPEAT_MS;
}
function skillCooldownMsRaw(sk, lv) {
  const fcd = fieldCooldownSec(sk, lv);
  if (fcd != null) return fcd * 1000;
  const castRow = skillCastRow(sk.id);
  if (castRow) return Math.max(0, castLv(castRow.cooldown, lv) + getCardBonus('skillCdMs_' + sk.id));
  const cd = Array.isArray(sk.cooldown) ? sk.cooldown[Math.max(0, lv - 1)] ?? sk.cooldown[0] : sk.cooldown;
  return effectiveCooldownMs(sk.id, cd);
}
function effectiveCooldownMs(skillId, baseCdSec) {
  const base = (baseCdSec || 0) * 1000;
  if (base <= 0) return base;                       // 本來就沒有冷卻的技能不給它加上冷卻
  // 布萊奇之詩（#68）：冷卻 −N%
  const pct = Math.max(0, 1 - buffMult('skillcd').flatBonus / 100);
  return Math.max(MIN_COOLDOWN_MS, base * pct);
}

/* 攻擊時機率觸發臨時 buff（凡貝爾克 CRI+100、依斯拉施法時間-50% 等）。
   資料寫在 CARDS[x].onAttackBuff，跟 autoSpell/ailment 同一套格式：
     { on:'attack', chance:5, durSec:5, buffType:'crit', buffFlat:100, buffName:'...' }
   buffType 對應 buffMult() 的 type（crit/aspd/atk/flee/fixedcast 等）。
   觸發後推一個臨時 buff 到 state.buffs，到期自動還原。 */
function tryAttackBuffs(trigger, mon) {
  const list = state.cardAttackBuffs && state.cardAttackBuffs[trigger];
  if (!list || !list.length) return;
  for (const e of list) {
    if (rng() * 100 >= e.chance) continue;
    // 同名 buff 已在身上就不重複推
    if (state.buffs.some(b => b.buffName === e.buffName && b.msRemaining > 0)) continue;
    state.buffs.push({
      type: e.buffType, mult: 1, flatBonus: e.buffFlat, buffName: e.buffName,
      msRemaining: e.durSec * 1000, skillId: 'card_' + e.buffName,
    });
    recomputeDerived(false);
    logMsg(`✨ 「${e.buffName}」發動！持續 ${e.durSec} 秒。`);
  }
}

/* 機率觸發的暫時裝備加成（rAthena autobonus／autobonus2，2026-11-08）。
   資料：{ on:'attack'|'hit'|'magic', chance(%), durMs, bonus:{加成鍵…}, name }。
   觸發後推一個 type:'gearbonus' 的 buff，effectiveGearBonuses() 在持續期間把 bonus 併進來；
   同一件裝備／卡片的同一條觸發中不重複疊，到期由 tickBuffs 移除。 */
/* 變身卡（rAthena active_transform，使用者 2026-12-07）：卡片 id → 變成哪隻怪的模樣。
   卡片資料在 gmt_cards.js（比這支晚載入），所以對照表放這裡，觸發時才查 */
/* 觸發加成依精煉換算（2026-12-07 變身裝備）：
     chancePerRefine  每 +1 精煉多幾 %（官方「3+精煉」千分比那種）
     bonusPerRefine   加成 × 精煉（minRefine1：精煉 0 也算 1，官方 max(1,getrefine())）
   組合效果掛在其中一件上時，host 就是那一件（例：黑柴犬帽＋忠誠項圈看頭上精煉）。 */
function autoBonusAtRefine(e, refine, src) {
  const r = refine || 0;
  const out = { ...e, src };
  if (e.chancePerRefine) out.chance = (e.chance || 0) + e.chancePerRefine * r;
  if (e.bonusPerRefine) {
    const m = e.minRefine1 ? Math.max(1, r) : r;
    out.bonus = { ...(e.bonus || {}) };
    for (const [k, v] of Object.entries(e.bonusPerRefine)) out.bonus[k] = (out.bonus[k] || 0) + v * m;
  }
  return out;
}
const CARD_TRANSFORM = { fei_kanabian_card: 'golem', bitter_archer_sk_card: 'archer_skeleton',
  anger_nine_tail_card: 'nine_tail', bitter_bon_gun_card: 'bon_gun', bitter_sohee_card: 'sohee' };
function tryAutoBonus(trigger, skillId) {
  const list = state.cardAutoBonus && state.cardAutoBonus[trigger];
  if (!list || !list.length) return;
  list.forEach((e, i) => {
    if (e.skill && e.skill !== skillId) return;   // autobonus3：只有施放指定技能時
    if (rng() * 100 >= e.chance) return;
    const id = 'autobonus_' + e.src + '_' + trigger + '_' + i;
    const cur = state.buffs.find(b => b.skillId === id);
    if (cur) return;
    state.buffs.push({ type: 'gearbonus', bonus: e.bonus, mult: 1, flatBonus: 0, msRemaining: e.durMs, skillId: id, buffName: (ITEMS[e.src] && ITEMS[e.src].name) || '裝備觸發',
      transform: e.transform || CARD_TRANSFORM[e.src] || undefined });   // 變身：畫面換成怪物外觀，見 ui.js updateTransformSprite
    const tf = e.transform || CARD_TRANSFORM[e.src];
    if (tf && MONSTERS[tf]) logMsg(`🗿 變身為${MONSTERS[tf].name}！持續 ${Math.round(e.durMs / 1000)} 秒。`);
    recomputeDerived(false);
  });
}
/* 使用指定技能時對目標施加異常（rAthena bAddEffOnSkill）：{ on:'skill', skill, type, chance } */
function tryCardSkillAilments(sk, mon) {
  const list = state.cardAilments && state.cardAilments.skill;
  if (!list || !list.length || !sk || !mon) return;
  const monDef = MONSTERS[mon.defId];
  list.forEach(e => {
    if (e.skill !== sk.id || rng() * 100 >= e.chance) return;
    if (monDef) applyAilment(mon, monDef, e.type);
  });
}
/* 一般怪即死（rAthena bComaRace／bComaClass）：普攻命中時機率讓非首領怪 HP 變 1 */
function tryComa(mon, monDef) {
  if (!mon || !monDef || monDef.isBoss || mon.hp <= 1) return;
  const pct = getCardBonus('comaNormalPct') + (monDef.race ? getCardBonus('comaRace_' + monDef.race) : 0);
  if (pct > 0 && rng() * 100 < pct) {
    mon.hp = 1;
    logMsg('💀 即死效果發動！' + monDef.name + ' 的 HP 剩下 1。');
  }
}

function skillReady(skillId) {
  return !state.cooldowns[skillId];
}

/* ---------------- 自動念咒 ----------------
   官方卡片有一大類是「攻擊時／受擊時，有一定機率自動施放某個技能」。
   資料寫在 CARDS[x].autoSpell（陣列，一張卡可以有多條）：

     autoSpell: [{ on: 'attack', skill: 'mg_firebolt', lv: 5, chance: 5 }]

     on      'attack' 普通攻擊命中之後／'hit' 被怪物打到之後
     skill   技能 id，不必是本職業的、玩家也不必學過
     lv      施放等級（卡片寫幾級就幾級），會夾在該技能的 maxLv 內
     chance  觸發機率（%）

   施放走 castSkill(id, { free:true, forceLv }) ——不吃 SP/HP/鋅幣（道具照扣，2026-11-12）、不看武器限制、
   也不寫入冷卻，因為那些都是玩家自己的資源，不該被卡片的被動觸發消耗掉。
------------------------------------------------- */
/* ---------------- 放置模式轉被動的攻擊技（procCast，使用者 2026-11-12）----------------
   原作靠走位／時機的攻擊技改成被動：學了就自動觸發，不佔 4 格、不耗 SP（道具／礦石照原作扣），
   觸發時借回原本的傷害邏輯（procType）放一次。武器／盾牌限定照舊。
     attack      普攻命中後依 proc.chance（%）觸發（傷害增壓、巧打、盾擊）
     newTarget   換新目標且距離 ≥ minDist：衝過去打（衝鋒攻擊）
     outOfRange  目標在普攻距離外、技能射程內：遠距離投擲（投擲長矛、迴旋盾擊）
     adjacent    目標以外的怪貼身（≤1.5 格）：刺擊推開（長矛刺擊）；proc.includeTarget 連目標也算（衝鋒箭）
     hit         被怪打到時依 proc.chance 反制攻擊者（冰凍術）
     approach    有怪逼近到 proc.dist 格內：放地面技（火焰之壁、火柱、冰刃之牆、泥沼地）
     surrounded  proc.dist 格內 ≥ proc.count 隻：自身範圍技（霜凍之術）
   proc.icd 秒＝內部冷卻。 */
function passiveProcEntries(on) {
  return usableSkillEntries().filter(e => e.sk.passiveStat === 'procCast' && e.sk.proc && e.sk.proc.on === on);
}
function procReady(sk, now) {
  const at = (state._procAt || {})[sk.id] || 0;
  let icd = sk.proc.icd || 0;
  // 陷阱移除：被動陷阱內部冷卻 −N 秒（最低 1 秒）
  if (sk.procType === 'ground_trap' && state.trapCdReductionSec) icd = Math.max(1, icd - state.trapCdReductionSec);
  return now - at >= icd * 1000;
}
function markProc(sk, now) { (state._procAt || (state._procAt = {}))[sk.id] = now; }
// 技能一律打 monsters[0]：暫時把指定的怪排到第一個，放完把原本的目標排回去
function withTargetFirst(mon, fn) {
  const ms = state.monsters;
  const i = ms ? ms.indexOf(mon) : -1;
  if (i <= 0) return fn();
  const orig = ms[0];
  ms.splice(i, 1); ms.unshift(mon);
  try { return fn(); } finally {
    const j = state.monsters.indexOf(orig);
    if (j > 0) { state.monsters.splice(j, 1); state.monsters.unshift(orig); }
  }
}
function procCastSkill(sk, lv, mon, over) {
  if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) return false;
  // 道具／礦石照原作消耗：castSkillInner 統一檢查與扣除（湊不出來就不觸發）。SP 仍免費
  const run = () => castSkill(sk.id, { free: true, forceLv: lv, override: Object.assign({ type: sk.procType }, over || {}) });
  return mon ? withTargetFirst(mon, run) : run();
}
function tryPassiveProcs(trigger, mon) {
  if (!mon || !(mon.hp > 0)) return;
  for (const { sk, lv } of passiveProcEntries(trigger)) {
    const ch = Array.isArray(sk.proc.chance) ? sk.proc.chance[lv - 1] : (sk.proc.chance || 0);
    if (!procReady(sk, gameNow()) || rng() * 100 >= ch) continue;
    if (sk.proc.icd) markProc(sk, gameNow());
    procCastSkill(sk, lv, mon);
    if (!(mon.hp > 0)) break;
  }
}
/* 衝到目標面前 keep 格：玩家真的移動；隊友不能 playerMoveBy（那會把整個場景平移），改成往前推進站位（_adv） */
function rushToTarget(tgt, keep) {
  const step = tgt && Number.isFinite(tgt.d) ? tgt.d - keep : 0;
  if (!(step > 0)) return;
  if (_allyActing) _allyActing._adv = Math.min(ALLY_ADV_MAX, (_allyActing._adv || 0) + step);
  else if (!playerCantMove()) playerMoveBy(step, tgt.a || 0);
}
function tickPassiveProcs(now) {
  const ms = state.monsters;
  if (!ms || !ms.length) return;
  const tgt = ms[0];
  // 衝鋒攻擊：換新目標時判定一次。官方每 3 格 +100%，本作 300% 起跳、上限 700%
  if (tgt && tgt.id !== state._procTargetId) {
    state._procTargetId = tgt.id;
    for (const { sk, lv } of passiveProcEntries('newTarget')) {
      const d = tgt.d;
      if (!procReady(sk, now)) continue;   // 內部冷卻（模擬騎士經驗 +70%～150%，使用者 2026-11-12 加 10 秒）
      if (!Number.isFinite(d) || d < (sk.proc.minDist || 0) || d > skillRangeCells(sk, lv) + DIST_EPS) continue;
      if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) continue;
      markProc(sk, now);
      const cap = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
      const m = Math.min(cap, 3 + Math.floor((d - 1) / 3));
      rushToTarget(tgt, playerAttackRange());
      logMsg(`🐎 ${sk.name.split(' ')[0]}！衝刺 ${d.toFixed(1)} 格`, 'skill');
      procCastSkill(sk, lv, tgt, { mult: [m] });
      break;
    }
  }
  if (tgt && tgt.hp > 0 && Number.isFinite(tgt.d) && tgt.d > playerAttackRange() + DIST_EPS) {
    for (const { sk, lv } of passiveProcEntries('outOfRange')) {
      if (!procReady(sk, now) || tgt.d > skillRangeCells(sk, lv) + DIST_EPS) continue;
      if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) continue;
      markProc(sk, now);
      procCastSkill(sk, lv, tgt);
      break;
    }
  }
  // 火焰之壁／火柱／冰刃之牆／泥沼地：有怪逼近到 dist 格內就放（場上數量到上限就等）
  for (const { sk, lv } of passiveProcEntries('approach')) {
    if (!procReady(sk, now) || groundUnitsFull(sk)) continue;
    if (!ms.some(m => m.hp > 0 && Number.isFinite(m.d) && m.d <= sk.proc.dist + DIST_EPS)) continue;
    if (procCastSkill(sk, lv, null)) markProc(sk, now);
  }
  // 霜凍之術：被包圍（dist 格內 ≥ count 隻）
  for (const { sk, lv } of passiveProcEntries('surrounded')) {
    if (!procReady(sk, now)) continue;
    if (ms.filter(m => m.hp > 0 && Number.isFinite(m.d) && m.d <= sk.proc.dist + DIST_EPS).length < sk.proc.count) continue;
    markProc(sk, now);
    procCastSkill(sk, lv, null);
  }
  for (const { sk, lv } of passiveProcEntries('adjacent')) {
    if (!procReady(sk, now)) continue;
    const near = ms.find((m, i) => (sk.proc.includeTarget || i > 0) && m.hp > 0 && Number.isFinite(m.d) && m.d <= 1.5);
    if (!near || !weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) continue;
    markProc(sk, now);
    procCastSkill(sk, lv, near);
  }
}

function tryAutoSpells(trigger, mon) {
  const list = state.cardAutoSpells && state.cardAutoSpells[trigger];
  if (!list || !list.length) return;
  const melee = !isBowWeapon(getEquipBaseItemId('weapon'));
  for (const e of list) {
    // 官方寫「受到近距離物理傷害時」的那幾張（邪惡噬人花），判斷同 tryCardAilments
    if (e.melee && !melee) continue;
    if (rng() * 100 >= e.chance) continue;
    const sk = findSkillAnywhere(e.skill);
    if (!sk) continue;
    // 增益類已經在身上就別再放：自動念咒沒有冷卻與SP擋著，不擋的話護盾/buff 會無限疊。
    // 判斷方式跟 tryAutoCastSupportSkills() 一致，用 skillId 而不是 type。
    if (sk.type === 'buff_shield' && state.shields && state.shields.some(sh => sh.id === sk.id)) continue;
    if (state.buffs && state.buffs.some(b => b.skillId === sk.id)) continue;

    /* 「習得該技能到某等級時，改放高階版」（半龍人的火球術10、古鐘魔的自動防禦10、
       朽魔的泥沼地5、風魔巫師的雷鳴術10）。官方寫的是同一個技能升級，
       所以只調等級不換技能。 */
    let lv = e.lv;
    if (e.upgradeIf && skillLv(e.upgradeIf.skill) >= e.upgradeIf.lv) {
      lv = Math.max(1, Math.min(sk.maxLv || e.upgradeIf.toLv, e.upgradeIf.toLv));
    }
    /* 「依自身學習的等級觸發」（#138，雙發神弓）。官方少數幾件寫的不是固定等級，
       而是跟著玩家自己學到幾級。以前這一格是寫死的 `e.lv`，所以二連矢點滿 10 級
       也只會自動放 5 級——使用者回報的就是這件事。
       沒學過的時候退回 `e.lv`，不然非本職拿到那件裝備會完全沒效果。 */
    if (e.useLearnedLv) {
      const learned = skillLv(e.skill);
      if (learned > 0) lv = Math.min(sk.maxLv || learned, learned);
    }

    // 本作把火狩／泥沼地／冰凍術／天使之怒做成了被動（passiveStat），castSkill() 放不出來，
    // 改成直接套用那個被動原本的效果一次
    const ok = sk.type === 'passive'
      ? applyPassiveSkillOnce(sk, lv, trigger, mon)
      : castSkill(e.skill, { free: true, forceLv: lv });
    if (ok) logMsg(`🎴 自動念咒！${sk.name} Lv${lv} 發動！`);
  }
}

/* 把「做成被動」的技能當成一次性效果放出來。
   本作有幾個官方技能被實作成常駐被動（例：冰凍術是「被攻擊時機率凍結攻擊者」），
   卡片的自動念咒卻是要「主動放一次」，所以在這裡把該被動的效果抽出來單獨觸發。
   trigger='attack' 時目標是正在打的那隻怪，'hit' 時是打你的那隻。 */
function applyPassiveSkillOnce(sk, lv, trigger, mon) {
  const target = mon || (state.monsters && state.monsters[0]);
  const monDef = target ? MONSTERS[target.defId] : null;
  const pick = (f, d) => (Array.isArray(sk[f]) ? sk[f][lv - 1] : sk[f]) ?? d;
  const alive = !!(target && monDef && target.hp > 0);

  switch (sk.passiveStat) {
    // 轉被動的攻擊技（狩獵之矛自動念咒巧打…）：照常放一次
    case 'procCast':
      return procCastSkill(sk, lv, target);
    // 冰凍術：凍結目標並造成 MATK 比例的魔法傷害（跟 tryMagicStunProcs 同一套處理）
    case 'onHitMagicStunProc': {
      if (!target || !monDef) return false;
      const elemMult = getElementMultiplierVsMonster(sk.element || 'none', monDef, target);
      const dmg = mitigateDamage(state.matk * pick('mult', 0.5) * elemMult, ...defOf(monDef, 1, true));
      noteMonsterDamage(target, dmg);
      target.hp -= dmg;
      // 先扣血再凍：反過來的話自己這一下就把冰打碎
      if (target.hp > 0) { applyStun(target, pick('stunSec', 10), true); target.frozenByProc = true; }
      logMsg(`❄️ ${monDef.name} 被凍結，並受到 ${dmg} 點魔法傷害！`);
      if (target.hp <= 0) killMonster(monDef, target);
      return true;
    }
    /* 沉默之術改成被動之後（#95），闇●神官卡片的「自動念咒沉默之術5」
       就落到這裡——照卡片原本的意思直接讓目標沉默，不然那張卡會變成空包彈。 */
    case 'onAttackSilenceProc': {
      if (!target || !monDef) return false;
      if (!applyAilment(target, monDef, 'silence', { sec: sk.silenceSec || 8 })) return false;
      logMsg(`🤐 ${monDef.name} 沉默了！`);
      return true;
    }
    // 泥沼地：暈眩目標
    case 'onHitStunProc2':
    case 'onHitStunProc': {
      if (!target || !monDef) return false;
      applyStun(target, pick('stunSec', 0.5), true);
      logMsg(`💫 ${monDef.name} 暈眩了！`);
      return true;
    }
    // 火狩：本作是常駐迴避加成，自動念咒版本給一段限時的等量加成
    case 'fleeFlat': {
      state.buffs.push({ type: 'flee', mult: 1, flatBonus: pick('mult', 10),
        msRemaining: (sk.autoSpellDurationSec || 20) * 1000, skillId: sk.id });
      return true;
    }
    // 天使之怒：讓「下一擊雙倍」立刻就緒
    case 'angelusProc': {
      state.hasAngelusProc = true;
      state.angelusReadyAt = 0;
      state.angelusCooldownSec = sk.angelusCooldownSec || 10;
      return true;
    }
    /* 以下 2026-12-27 補：火焰國王／共鳴戒指等 20 件。效果直接放一次，不看被動平常的觸發條件 */
    case 'callSpirits': return gainItemSpirits(1);
    case 'soulCollect': return gainItemSpirits(5);
    case 'explosionSpirits': {
      if (monkExplosionActive()) return false;
      enterExplosion({ name: sk.name, critFlat: pick('mult', 10), durSec: pick('duration', 180), spRegenPct: sk.spRegenPct });
      return true;
    }
    case 'investigate': {
      if (!alive) return false;
      monkStrike(target, monDef, pick('mult', 1), { name: sk.name, icon: '✋', ignoreDef: true, defScale: sk.defScale, bladeStopBonus: true, suffix: '（無視防禦）' });
      return true;
    }
    case 'extremityFist': {
      if (!alive || !asuraAllowed(target)) return false;   // 「留給首領」模式不在一般怪身上燒 SP
      fireAsura(target, monDef, { name: sk.name, mult: pick('mult', 8), spScale: sk.spScale, flat: pick('flatBonus', 0) });
      return true;
    }
    case 'tarotCard': {
      if (!alive) return false;
      playTarot(target, monDef);
      return true;
    }
    case 'venominfusionProc': {
      if (!alive) return false;
      venomSplash(pick('mult', 0.2));
      return true;
    }
    case 'backslideDodge': state._backslideNext = true; return true;
    // 同一隻怪只記一次，打再多下也不會疊
    case 'snatcher': {
      if (!alive || target._stealMark) return false;
      target._stealMark = pick('mult', 0);
      return true;
    }
    case 'greedProc': {
      if (!alive || target._greedMark) return false;
      target._greedMark = pick('procChance', 10);
      return true;
    }
    case 'spellBreaker': return bossBreakCast(target, state, lv);
    case 'landProtector': {
      state._landProtect = { lv, until: gameNow() + LAND_PROTECT_ITEM_SEC[lv - 1] * 1000 };
      return true;
    }
    default:
      return false;
  }
}

/* 全域找技能：findSkillById() 只翻「已轉職過的職業」，自動念咒要放的是別的職業的技能
   （卡片不管你是什麼職業）。技能定義集中在 js/skills.js 的 SKILLS，直接查表就好。 */
function findSkillAnywhere(skillId) {
  return SKILLS[skillId] || null;
}

/* opts.free   ：自動念咒用。跳過「學過沒」「冷卻好沒」「武器對不對」「SP/HP/鋅幣夠不夠」，
                 也不寫入冷卻——那是玩家自己那份資源，不該被卡片的觸發吃掉。
                 **道具例外**（使用者 2026-11-12）：魔力礦石、陷阱道具、箭矢一律照扣，湊不出來就放不出來。
   opts.forceLv：指定施放等級（卡片寫幾級就幾級，跟玩家學到幾級無關），會夾在 1~maxLv。 */
/* 技能施放：整段的訊息都算「技能」欄（見 withLogLane）。
   castSkill 有二十幾個 return 點，包在外層才不會漏掉任何一條路徑。 */
/* 魔法放出後的被動（智者，2026-11-12 補實裝）：
     心神互換   魔法打中首領 10% 回 5% 最大 SP（內部冷卻 5 秒）——官方是交換 SP，怪物沒有 SP
     精神耗弱術 魔法命中 4%~12% 追加一段 MATK 100%~200% 無屬性魔法傷害——官方是把目標 SP 燒成傷害 */
const MAGIC_HIT_TYPES = ['magic', 'magic_aoe', 'field_aoe_magic'];
function afterSkillCast(skillId, tgt) {
  // T52：閃電衝擊、獵鷹突擊放出去時，畫面上的獵鷹飛向目標
  if (tgt && (skillId === 'ht_blitzbeat' || skillId === 'sn_falconassault')) state._falconStrike = { at: gameNow(), monId: tgt.id };
  const sk = SKILLS[skillId];
  if (!sk || !tgt || !MAGIC_HIT_TYPES.includes(sk.procType || sk.type)) return;
  const def = MONSTERS[tgt.defId];
  if (!def) return;
  const now = gameNow();
  if (skillLv('pf_soulchange') && def.isBoss && now >= (state._soulChangeAt || 0) && rng() < 0.1) {
    state._soulChangeAt = now + 5000;
    const gain = Math.round(state.maxSp * 0.05);
    state.sp = Math.min(state.maxSp, state.sp + gain);
    logMsg(`🔁 心神互換：從 ${def.name} 身上奪回 ${gain} SP。`);
  }
  const sb = skillLv('pf_soulburn');
  if (sb && tgt.hp > 0 && rng() * 100 < 2 + 2 * sb) {
    const dmg = mitigateDamage(state.matk * (0.75 + 0.25 * sb), ...defOf(def, 1, true));
    noteMonsterDamage(tgt, dmg);
    tgt.hp -= dmg;
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(tgt.id, '-' + dmg, 'normal', null);
    logMsg(`🔥 精神耗弱術：${def.name} 追加受到 ${dmg} 點魔法傷害！`);
    if (tgt.hp <= 0) killMonster(def, tgt);
  }
}
function castSkill(skillId, opts) {
  return withLogLane('skill', () => {
    const free = !!(opts && opts.free);
    // 隊友也走詠唱（T8）：withAlly 期間 state 就是隊友，casting／acdUntil 存在隊友身上
    const tgt0 = state.monsters && state.monsters[0];
    if (free) { const okF = castSkillInner(skillId, opts); if (okF) afterSkillCast(skillId, tgt0); return okF; }
    if (state.casting || gameNow() < (state.acdUntil || 0)) return false;
    const sk = findSkillForUse(skillId);
    let lv = sk ? skillLv(skillId) : 0;
    // 指定施放等級（自動戰鬥技能欄每格可選，2026-11-16）：不超過學到的等級，castSkillInner 照 forceLv 放
    if (lv && opts && opts.forceLv) { lv = Math.max(1, Math.min(lv, opts.forceLv)); opts = Object.assign({}, opts, { forceLv: lv }); }
    const ct = lv ? skillCastTimeMs(sk, lv) : 0;
    if (ct > 0) return beginCast(sk, lv, ct, opts);
    _castGround = (opts && opts.ground) || null;   // 瞬發的指定落點
    let ok;
    try { ok = castSkillInner(skillId, opts); } finally { _castGround = null; }
    if (ok) { applyAfterCastDelay(skillId, lv); afterSkillCast(skillId, tgt0); }
    return ok;
  });
}

/* ---------------- 詠唱（3c，docs/GAMEPLAY_DIRECTION.md D2）----------------
   數值取自 js/skill_cast_data.js（rAthena skill_db）。玩家與隊友（T8）都套用；
   卡片的自動念咒（opts.free）仍是瞬發。
     變動詠唱 VCT × max(0, 1 − √((DEX×2 + INT) / 530))，加上固定詠唱 FCT
     後延遲 AfterCastActDelay，下限是普攻間隔（避免 0 延遲的技能每 tick 連放）
     冷卻 Cooldown（取代原本卡片的「冷卻 ±秒」魔改）
     受擊打斷：怪物普攻或技能命中就中斷（技能 CastCancel:false 免疫）；昏迷類異常也會中斷
   SP 在詠唱完成、技能真的放出時才扣（被打斷不扣）。裝備的詠唱加成留到效果層。 */
/* 範圍技的作用區：rAthena 沒有範圍資料就回 null（維持打全部怪的舊行為） */
function skillAoeArea(sk, lv) {
  const row = skillCastRow(sk.id);
  if (!row) return null;
  const r = (row.unit && row.unit.range ? castLv(row.unit.range, lv) : 0) || castLv(row.splash, lv);
  if (!r || r < 0) return null;   // rAthena 的 −1 ＝整個畫面，不限範圍
  const tgt = state.monsters && state.monsters[0];
  const self = row.target === 'Self' || !tgt || !Number.isFinite(tgt.d);
  return { r, center: self ? { d: 0, a: 0 } : { d: tgt.d, a: tgt.a || 0 } };
}
function inAoeArea(area, mon) {
  return !Number.isFinite(mon.d) || planarDist(mon, area.center) <= area.r + DIST_EPS;
}
/* 技能擊退：rAthena Knockback 格數，打到的怪（還活著、不是首領）往後推 */
function applyKnockback(sk, lv, mons) {
  const row = skillCastRow(sk.id);
  const kb = row ? castLv(row.knockback, lv) : 0;
  if (!kb) return;
  for (const m of mons) if (m.hp > 0) pushBack(m, kb);
}
/* 合奏搭檔：隊上（同地圖、沒倒地）有沒有異性的詩舞系。有就回傳稱呼，沒有回傳 null。
   施術者可能是玩家或隊友（換身中），兩邊都要看。 */
const BARD_LINE_JOBS = new Set(['bard', 'dancer', 'clown', 'gypsy', 'minstrel', 'wanderer']);
function ensemblePartnerName() {
  const me = state;
  const sex = me.gender || 'male';
  const owner = allyOwnerState();
  const mates = [];
  if (_allyActing && owner.hp > 0) mates.push(owner);
  (owner.allies || []).forEach(a => {
    if (a && a !== me && !a._downed && allyOnThisMap(a)) mates.push(a);
  });
  const p = mates.find(m => BARD_LINE_JOBS.has(m.jobId) && (m.gender || 'male') !== sex);
  return p ? (p === owner ? '你' : (p._allyName || p.name || '隊友')) : null;
}
function lvArr(v, lv) { return Array.isArray(v) ? v[Math.min(lv, v.length) - 1] : v; }
function skillCastRow(skillId) {
  return (typeof SKILL_CAST !== 'undefined' && SKILL_CAST[skillId]) || null;
}
function castLv(arr, lv) {
  if (!arr || !arr.length) return 0;
  return arr[Math.min(lv, arr.length) - 1] || 0;
}
/* 詠唱明細（使用者 2026-11-05：要看得到素質、裝備各減了多少）。skillCastTimeMs 也用這支，數字只有一份 */
function castStatFactor() {
  const dex = state._totalDex != null ? state._totalDex : (state.stats.dex || 0);
  const int_ = state._totalInt != null ? state._totalInt : (state.stats.int || 0);
  const score = Math.max(0, dex * 2 + int_);
  return { dex, int: int_, score, factor: Math.max(0, 1 - Math.sqrt(score / 530)) };
}
function skillCastBreakdown(sk, lv) {
  const row = skillCastRow(sk.id);
  if (!row) return null;
  const st = castStatFactor();
  /* 有些技能官方規定詠唱不受素質／增益／裝備縮短（CastTimeFlags，資料的 castFix） */
  const fix = row.castFix || [], noStatus = fix.includes('status'), noItem = fix.includes('item');
  const factor = fix.includes('dex') ? 1 : st.factor;
  const gear = k => noItem ? 0 : getCardBonus(k);
  /* 裝備（工作 5a，js/item_effects.js）：
     變動 ＝ (基礎 + 指定技能 ms) × 素質 × (1 + 全部% + 指定技能%)
     固定 ＝ max(0, 基礎 + 全部 ms + 指定技能 ms) × (1 + 最大單一%) */
  const memo = !noStatus && (state.buffs || []).some(b => b.type === 'memorize') ? 0.5 : 1;   // 速讀術：下 5 次變動詠唱減半
  const baseVct = castLv(row.castTime, lv);
  const varMs = gear('castVarMs_' + sk.id);
  const varPct = gear('castVarPct') + gear('castVarPct_' + sk.id) + (noStatus ? 0 : pDebuff('castPct'));   // 緩慢詠唱
  const buffCut = noStatus ? 0 : buffMult('castcut').flatBonus;
  const vct = memo * Math.max(0, baseVct + varMs) * factor * Math.max(0, 1 + (varPct - buffCut) / 100);
  const baseFct = castLv(row.fixedCastTime, lv);
  const fixedMs = gear('castFixedMs') + gear('castFixedMs_' + sk.id);
  const fixedPct = gear('castFixedPct') - (noStatus ? 0 : buffMult('fixedcastcut').flatBonus   // 聖典（大主教）
    + thirdFixedCastCut(sk));   // 半徑擴大（咒術士）
  const fct = Math.max(0, baseFct + fixedMs) * Math.max(0, 1 + fixedPct / 100);
  return { baseVct, varMs, statFactor: factor, varPct, buffCut, memo, vct, baseFct, fixedMs, fixedPct, fct, total: Math.round(vct + fct) };
}
function skillCastTimeMs(sk, lv) {
  const b = skillCastBreakdown(sk, lv);
  return b ? b.total : 0;
}
/* 射程再加鷹眼等級的弓系技能：照 rAthena skill_get_range2（AC_SHOWER／AC_DOUBLE／HT_BLITZBEAT／AC_CHARGEARROW／
   SN_FALCONASSAULT／RA_ARROWSTORM／RA_AIMEDBOLT／RA_WUGBITE 加 pc_checkskill(AC_VULTURE)）。
   沒加的話閃電衝擊只有 5 格，弓普攻 5＋鷹眼 10，遠遠打普攻、閃電衝擊要走近才放（使用者 2026-12-17） */
const VULTURE_RANGE_SKILLS = new Set(['ac_shower', 'ac_double', 'ht_blitzbeat', 'ac_chargearrow', 'sn_falconassault',
  'ra_arrowstorm', 'ra_aimedbolt', 'ra_wugbite']);
/* 技能射程（格）。rAthena 負值代表近身類（用絕對值）；0＝以自己為中心，不受距離限制 */
function skillRangeCells(sk, lv) {
  const row = skillCastRow(sk.id);
  if (!row) return 0;
  const r = Math.abs(castLv(row.range, lv));
  return r && VULTURE_RANGE_SKILLS.has(sk.id) ? r + (skillLv('ac_vulture') || 0) : r;
}
/* 要離目標多近才打得到（格）：有射程看射程；以自己為中心的範圍攻擊（光獵、怒爆）射程是 0，看作用範圍。
   以前 0 一律當成不限距離，怪還在遠處就一直空放、關掉自動普攻還站著不走近（玩家回報 2026-12-26）。0＝真的不限 */
function skillReachCells(sk, lv) {
  const r = skillRangeCells(sk, lv);
  if (r || !['damage_aoe', 'magic_aoe', 'debuff_def', 'debuff_single'].includes(sk.type)) return r;
  const row = skillCastRow(sk.id);
  const area = row && row.target === 'Self' ? skillAoeArea(sk, lv) : null;
  return area ? area.r : 0;
}
/* 技能後延遲的增減 %（負的是縮短）：裝備／卡片＋增益 */
function skillDelayPct(row) {
  const noStatus = !!(row && row.delayFix && row.delayFix.includes('status'));   // 官方 CastDelayFlags：這招的延遲不吃增益（音速投擲、十字斬…）
  return getCardBonus('acdPct') - (noStatus ? 0 : buffMult('acdcut').flatBonus);
}
function applyAfterCastDelay(skillId, lv) {
  const row = skillCastRow(skillId);
  const acd = (row ? castLv(row.afterCastDelay, lv) : 0) * Math.max(0, 1 + skillDelayPct(row) / 100);
  state.acdFrom = gameNow();
  state.acdUntil = state.acdFrom + Math.max(acd, state.attackInterval || 0);
}
function beginCast(sk, lv, ct, opts) {
  if (!skillReady(sk.id) || (!(opts && opts.free) && state.sp < skillSpCost(sk, lv))) return false;
  if (playerSilenced() || playerImmobile()) return false;
  if (state._manualMoving && !(skillLv('sa_freecast') > 0)) return false;   // 半手操走動中：不開始詠唱
  const row = skillCastRow(sk.id);
  const now = gameNow();
  // 速讀術：每次開始詠唱扣一次（變動詠唱已在 skillCastTimeMs 減半）
  const memo = state.buffs.find(b => b.type === 'memorize');
  if (memo && !((row && row.castFix) || []).includes('status') && --memo.charges <= 0) state.buffs = state.buffs.filter(b => b !== memo);
  state.casting = { skillId: sk.id, lv, startAt: now, endAt: now + ct, opts: opts || null,
    cancel: (!row || row.castCancel !== false) && !(getCardBonus('noCastCancel') > 0) };
  /* 場地魔法開始詠唱就鎖定落點（官方 RO，使用者 2026-11-17）：詠唱中畫圈，放出來就在那裡；怪走出去就打不到。
     座標跟場地魔法同一套（施放者為原點），玩家走動時 playerMoveBy 一起平移 */
  const tgt = sk.fieldRadius && state.monsters && state.monsters[0];
  if (opts && opts.ground) state.casting.ground = { d: opts.ground.d, a: opts.ground.a };   // 手操指定落點（js/manual_play.js）
  else if (tgt && Number.isFinite(tgt.d)) state.casting.ground = { d: tgt.d, a: tgt.a || 0 };
  logMsg(`🔮 詠唱「${skillDisplayName(sk)}」（${(ct / 1000).toFixed(1)} 秒）`);
  return true;
}
let _castGround = null;   // 詠唱完成那一刻：開始詠唱時鎖定的場地魔法落點
/* gameTick 每拍呼叫：時間到就放出；昏迷類異常中斷 */
function tickCasting(now) {
  const c = state.casting;
  if (!c) return;
  if (playerImmobile()) { interruptCast('無法行動'); return; }
  if (now < c.endAt) return;
  state.casting = null;
  const tgt0 = state.monsters && state.monsters[0];
  _castGround = c.ground || null;
  let ok;
  try { ok = withLogLane('skill', () => castSkillInner(c.skillId, c.opts || undefined)); }
  finally { _castGround = null; }
  if (ok) { applyAfterCastDelay(c.skillId, c.lv); withLogLane('skill', () => afterSkillCast(c.skillId, tgt0)); }
}
function interruptCast(why) {
  const c = state.casting;
  if (!c) return;
  state.casting = null;
  const sk = SKILLS[c.skillId];
  logMsg(`💢 詠唱「${sk ? skillDisplayName(sk) : c.skillId}」被打斷了（${why}）`);
  if (!_allyActing && typeof showPlayerFloat === 'function') showPlayerFloat('詠唱中斷', 'miss');
}
/* 怪物的普攻與技能命中玩家時呼叫（跟睡眠被打醒同一個位置） */
function castBreakOnDamage(dmg) {
  if (!state.casting || !(dmg > 0)) return;   // 換身中就是隊友自己的詠唱
  if (state.casting.cancel) interruptCast('受到攻擊');
}
function castSkillInner(skillId, opts) {
  const prevKind = _hitKind, prevWhat = _hitWhat;
  const skK = findSkillAnywhere(skillId);
  _hitKind = skK && /^(magic|field_magic|field_aoe_magic)/.test(skK.type || '') ? 'magic' : 'skill';
  _hitWhat = skK ? skillDisplayName(skK) : skillId;
  const prevSkill = _hitSkillId;
  _hitSkillId = skillId;
  try { return healStatScope('skill', () => castSkillInnerBody(skillId, opts)); } finally { _hitKind = prevKind; _hitWhat = prevWhat; _hitSkillId = prevSkill; }
}
function castSkillInnerBody(skillId, opts) {
  const free = !!(opts && opts.free);
  const sk0 = free ? findSkillAnywhere(skillId) : findSkillForUse(skillId);
  if (!sk0) return false;
  // 轉被動的攻擊技（procCast）觸發時借回原本的類型與倍率（見 procCastSkill）
  const sk = (free && opts.override) ? Object.assign({}, sk0, opts.override) : sk0;
  if (sk.type === 'passive' && sk.passiveStat === 'procCast') return false;   // 轉被動的攻擊技只走 procCastSkill
  if (towerSkillBlocked(skillId)) return false;   // 無盡之塔禁用的技能
  // 沉默：完全不能施放技能（連卡片的自動念咒也一起擋，官方沉默就是這樣）
  if (playerSilenced()) { if (!free) logMsg(`🤐 沉默中，無法施放「${sk.name}」！`); return false; }
  /* 黃金蟲卡片：官方「可避免被施任何魔法（包括治癒術在內）」——
     使用者指定連**隊友也不能幫忙上狀態**，所以增益/治療/狀態類技能全部放不出來。
     傷害型技能不受影響（那是打怪，不是「被施魔法」）。 */
  if (state.cardMonSkillImmune && !['damage', 'magic', 'magic_aoe', 'damage_aoe', 'damage_multi',
    'damage_multihit', 'dot', 'poison_proc', 'field_phys_aoe', 'field_magic_aoe', 'field_aoe_magic',
    'multi_dot_stun', 'special_charge', 'passive', 'stun_field'].includes(sk.type)) {
    logMsg(`🐞 黃金蟲卡片：無法被施放「${sk.name}」（含增益/治療/狀態）！`);
    return false;
  }
  let lv;
  if (opts && opts.forceLv) lv = Math.max(1, Math.min(sk.maxLv || opts.forceLv, opts.forceLv));
  else lv = skillLv(skillId);
  if (!lv) return false;
  if (!free && !skillReady(skillId)) return false;

  // 武器類型限定技能（雙手劍加速、音速投擲、長矛專用技…）：未裝備對應武器時無法施放
  if (!free && !weaponReqMet(sk.requiresWeapon)) {
    logMsg(`⚠️ 「${sk.name}」需要裝備${weaponReqName(sk.requiresWeapon)}才能施放！`);
    return false;
  }
  // 裝備欄位限定（十字軍的五個盾牌專用技）：跟武器限定各判各的，可以同時寫
  if (!free && !equipReqMet(sk.requiresEquip)) {
    logMsg(`⚠️ 「${sk.name}」需要裝備${equipReqName(sk.requiresEquip)}才能施放！`);
    return false;
  }
  /* 聖十字審判的保險（使用者 2026-08-09 指定）：HP 低於門檻就不放。
     官方是「消耗當前 HP 的 20% 再自傷一半」，放置遊戲會自動施放，
     沒有這道門檻等於掛機掛到一半自己把自己耗死。 */
  if (!free && sk.minHpPctToCast && state.hp < state.maxHp * sk.minHpPctToCast / 100) {
    return false;
  }

  const spCost = free ? 0 : skillSpCost(sk, lv);
  if (state.sp < spCost) return false;

  // 金錢攻擊：消耗鋅幣才能施放
  let zenyCost = 0;
  const useBottles = !free && hasSkillBottles(sk);
  if (sk.zenyCost && !free && !useBottles) {
    zenyCost = Array.isArray(sk.zenyCost) ? sk.zenyCost[lv - 1] : sk.zenyCost;
    // 詭計的商術：降低指定技能的鋅幣消耗
    const zenyReductionPct = (state.zenyCostReductionPct && state.zenyCostReductionPct[sk.id]) || 0;
    if (zenyReductionPct) zenyCost = Math.round(zenyCost * (1 - zenyReductionPct / 100));
    if (state.gold < zenyCost) {
      logMsg(`⚠️ 鋅幣不足，無法施放「${sk.name}」！`);
      return false;
    }
  }

  // 加速術：消耗固定HP才能施放
  let hpCost = 0;
  if (sk.hpCost && !free) {
    hpCost = Array.isArray(sk.hpCost) ? sk.hpCost[lv - 1] : sk.hpCost;
    if (state.hp <= hpCost) {
      logMsg(`⚠️ HP不足，無法施放「${sk.name}」！`);
      return false;
    }
  }
  // 樂器攻擊／纏箭投擲（#68）：消耗箭矢。跟弓的普攻共用同一套彈藥系統
  // 道具一律照扣（使用者 2026-11-12：不管主動、被動觸發、卡片自動念咒都要消耗，施放前先檢查）
  if (sk.consumeAmmo) {
    if (getAmmoCount() < sk.consumeAmmo) {
      if (!free) logMsg(`⚠️ 箭矢不足，無法施放「${sk.name}」！`);
      return false;
    }
  }
  /* 賢者的礦石消耗（#71）：屬性附加吃靈碎片或靈礦石，元素領域吃藍色魔力礦石。
     這裡只**檢查**湊不湊得出來（背包 → 倉庫），真正扣除在各自的 case 裡，
     跟上面鋅幣／HP／箭矢那幾道守門同一個寫法。
     元素領域從別的領域切換過來時官方不消耗礦石，所以那種情況直接放行。 */
  if (skillItemCost(sk, lv)
      && !(sk.type === 'buff_elementfield' && elementFieldActive())
      && !sageCanPay(sk.costItems, sk.costQty || 1, sk.goldFallback)) {
    if (!free) logMsg(`⚠️ 缺少${sk.costItems.map(id => getItemDisplayName(id)).join('或')}，無法施放「${sk.name}」！`);
    return false;
  }

  /* 聖十字審判：消耗的是**當前HP的百分比**，跟上面那個固定值是兩回事，可以並存。
     這一段是**通用的**——扣血與「HP 不足就放不出來」都在這裡做完了，
     個別 case 不可以再扣一次（#76 的 HP轉換第一版就是這樣扣了兩遍）。
     扣掉多少存進 hpPctCost，需要用到那個數字的 case 直接讀。 */
  let hpPctCost = 0;
  if (sk.hpCostPct && !free) {
    hpPctCost = Math.floor(state.hp * sk.hpCostPct / 100);
    if (state.hp <= hpPctCost) {
      logMsg(`⚠️ HP不足，無法施放「${sk.name}」！`);
      return false;
    }
    hpCost += hpPctCost;
  }

  // 三轉：氣球體消耗、爆氣限定（js/engine_third.js）
  if (!free && !thirdSkillUsable(sk, lv, true)) return false;

  const isHeal = sk.type === 'heal' || sk.type === 'heal_over_time';
  const isBuff = ['buff_atk', 'buff_auraflat', 'buff_meltdown', 'buff_windwalk', 'buff_sight', 'buff_matk', 'buff_basilica', 'buff_assumptio', 'buff_reflect', 'buff_providence', 'buff_spearquicken', 'buff_song', 'buff_ensemble', 'encore', 'debuff_aspd_aoe', 'debuff_def_aoe', 'buff_block', 'buff_def', 'buff_aspd', 'buff_flee', 'buff_gold', 'buff_crit', 'buff_maxroll', 'buff_blessing', 'buff_shield', 'buff_sprate', 'buff_lukflat', 'buff_holyweapon', 'buff_elearmor', 'buff_ailimmune', 'buff_angelus', 'buff_elementweapon', 'buff_elementfield', 'buff_chemical', 'debuff_def', 'debuff'].includes(sk.type);
  const needsMonster = ['damage', 'magic', 'dot', 'damage_multihit', 'damage_multi', 'debuff_def', 'debuff', 'debuff_single', 'special_charge', 'poison_proc', 'stun_field', 'multi_dot_stun', 'debuff_web', 'third_special'].includes(sk.type);
  if (needsMonster && (!state.monsters || state.monsters.length === 0)) return false;
  /* 易燃之網對 BOSS 無效（官方）。**要擋在扣 SP 之前**——寫在 case 裡用 break
     只是跳出 switch，SP 已經扣掉了而且函式還是回傳 true。 */
  if (sk.type === 'debuff_web') {
    const d0 = MONSTERS[state.monsters[0].defId];
    if (d0 && d0.isBoss) { logMsg('⚠️ 蜘蛛網對首領階級無效。'); return false; }
  }
  /* HP轉換：扣不到 1 點血就不給放。通用那段的條件是 `hp <= pctCost`，
     血剩 1 點時 pctCost 會是 0、於是 0 元換到 SP——照使用者「沒血不能放」的規則擋掉。 */
  if (sk.type === 'hp_convert' && !free && hpPctCost < 1) {
    logMsg(`⚠️ HP不足，無法施放「${sk.name}」！`);
    return false;
  }

  if (!free && groundUnitsFull(sk)) return false;
  // 詠唱途中對象已經站起來、安可的曲子還在冷卻：不扣 SP
  if (sk.type === 'resurrection' && !downedAllyToRevive()) { if (!free) logMsg(`「${sk.name}」：沒有倒地的隊友。`); return false; }
  if (sk.type === 'encore' && !free && encoreBlocked(sk, lv)) return false;

  state.sp -= spCost;
  if (hpCost > 0) state.hp -= hpCost;
  if (!free) thirdSkillPay(sk, lv);
  if (sk.consumeAmmo) for (let i = 0; i < sk.consumeAmmo; i++) consumeAmmo();
  if (zenyCost > 0) state.gold -= zenyCost;
  if (useBottles) paySkillBottles(sk);
  // 自動念咒不寫冷卻：那是玩家自己那份資源，不該被卡片的觸發吃掉
  if (!free) {
    state.cooldowns[skillId] = skillCooldownMs(sk, lv);
    const gap = autoGapSecMax(skillId);
    if (gap > 0) state.cooldowns['gap:' + skillId] = gap * 1000;   // 自動施放的最短間隔，跟冷卻一起倒數
  }
  /* 技能音效與特效：確定放得出來（SP/鋅幣/冷卻都過了）才出聲、才播圖。
     **特效**換身中不播（不該讓玩家的立繪擺出施放姿勢），**音效**照播。 */
  if (typeof playSkillSound === 'function') playSkillSound(sk, lv);
  if (!_allyActing && typeof showSkillCastEffect === 'function') showSkillCastEffect(sk, lv);
  if (typeof playSkillHitFx === 'function') playSkillHitFx(sk, lv);   // 命中特效（火箭術等，T24）
  if (typeof showSkillNameFloat === 'function') showSkillNameFloat(skillDisplayName(sk), lv);

  /* 卡片對「特定技能」的傷害加成（火蜥蜴：隕石術+40%、小雪怪：冰箭術+25%…）。
     乘在 mult 上而不是傷害基底上：直接傷害的 case 都是算 基底 × mult，
     但場地類（隕石術）與持續傷害類（火焰之壁）是把 mult 存進 activeFieldEffects
     之後才結算的，只改基底會漏掉那些。乘 mult 才是唯一涵蓋全部的位置。 */
  const skillDmgPct = getCardBonus('skillDmg_' + sk.id);
  // 'magic_aoe'（例如火球術、雷爆術、光獵、怒雷強擊）先前漏判，導致誤用ATK而非MATK計算傷害
  // 傷害基底一律走 skillBaseDamage(useMag, 怪, 屬性倍率)，物理走官方武器鏈、魔法用 MATK
  const useMag = sk.type === 'magic' || sk.type === 'magic_aoe';
  state._lastDmgMagic = useMag;   // 擊殺時分魔法／物理（魔法擊殺回 SP／HP 那批裝備）

  // 屬性相剋：技能屬性 vs 怪物屬性
  const skElement = (typeof runeSkillElement === 'function' && runeSkillElement(sk)) || sk.element || 'none';   // 龍之氣息吃盧恩石換屬性
  /* 卡片的「某屬性**魔法**傷害 +N%」（無頭騾：水/聖魔法 +20%）。
     跟 eleDmg_ 是兩件不同的事——那個看的是**怪物的屬性**（打水屬性的怪 +N%），
     這個看的是**自己這一發的屬性**，而且只算魔法。放在 mult 上跟 skillDmg_ 同理。 */
  const magicElePct = useMag && skElement !== 'none' && skElement !== 'neutral'
    ? getCardBonus('magicEleDmg_' + skElement) : 0;
  /* 背刺（#69）：官方「裝備弓傷害減半、裝備短劍造成 2 次傷害」。
     短劍那條寫成 ×2 而不是真的打兩次——本作的傷害飄字與命中判定都是一次一發，
     打兩次要改成 damage_multi，但那樣就吃不到 `damage` 分支的暴擊與卡片加成了。 */
  const wCat = aspdCategoryOf(getEquipBaseItemId('weapon'));
  const weaponSpecial = (sk.daggerMult && wCat === 'dagger') ? sk.daggerMult
    : (sk.bowMult && wCat === 'bow') ? sk.bowMult : 1;
  const mult = (Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult)
    * (1 + skillDmgPct / 100) * (1 + magicElePct / 100) * weaponSpecial;

  // 各 case 推 buff 時常忘了標 skillId，導致「同 type 就算已生效」的判斷把不同來源
  // 混為一談（例：喝了集中藥水後，雙手劍加速因為都是 type:'aspd' 而永遠不再自動施放）。
  /* 這裡統一在 switch 結束後補標，個別 case 不必再自己寫。

     記的是**施放前那批 buff 物件本身**而不是陣列長度：#68 的演奏／合奏技能會先
     把同一互斥組的舊 buff 撤掉再推新的，長度會先變短再變長，用索引切割會切錯位置
     ——實測是「暴擊 +10 被吃掉、暴擊傷害 +20% 留著」這種只掉一半的怪現象。 */
  tryAutoBonus('skill', sk.id);   // 施放指定技能時觸發的裝備加成（autobonus3：天使指環的治癒量）
  const buffsBefore = new Set(state.buffs);
  // 護盾不走 state.buffs（自己一張 state.shields），全體分享要另外抓（#95）
  const shieldsBefore = new Set(state.shields || []);

  switch (sk.type) {
    case 'damage':
    case 'magic': {
      if (!state.monsters || state.monsters.length === 0) break;
      const target = state.monsters[0];
      const def = MONSTERS[target.defId];
      if (sk.rush) rushToTarget(target, 1);   // 十字斬這類：官方是衝到目標面前才打，沒打中也會衝過去
      // 命中判定：ATK 技能才需要，MATK 技能必中（#76）
      if (sk.type !== 'magic' && !skillHits(sk, lv, def, target)) {
        logMsg(`「${sk.name}」被 ${def.name} 閃避了！`);
        if (typeof playAttackSound === 'function') playAttackSound();   // 物理技能揮空
        floatMissOn(target);
        break;
      }
      const elemMult = getElementMultiplierVsMonster(skElement, def, target);
      if (elemMult !== 1) {
        const pctStr = Math.round(elemMult * 100);
        const tag = elemMult > 1 ? '💚 屬性克制！' : (elemMult < 1 && elemMult > 0 ? '💜 屬性被克…' : (elemMult === 0 ? '🚫 屬性免疫！' : ''));
        if (tag) logMsg(`${tag} ${ELEMENT_NAMES[skElement]}攻 → ${ELEMENT_NAMES[def.element || 'none']}防 (${pctStr}%)`);
        if (typeof showElementFloat === 'function') showElementFloat(target.id, skElement, elemMult);
      }
      // 卡片屬性傷害加成
      const skEleDmgBonus = cardTargetDmgMult(def, useMag) - 1;
      let skillMult = mult * thirdSkillFactor(sk, lv, target, def);
      const flat = thirdSkillFlat(sk, lv, target, def);   // 固定傷害，加在防禦之後
      // 超音速投擲被動：音速投擲傷害+90%
      if (sk.id === 'as_sonicblow' && state.hasSonicblowBoost) {
        skillMult *= 1.9;
      }
      /* 依基本等級／INT 遞增的技能（轉生術、心靈震波）。
         以前是寫死 `sk.id === 'pr_turnundead'`，改成看欄位在不在——
         心靈震波官方也是「傷害隨基本等級與 INT 增加」，同一組欄位就夠用。 */
      if (sk.levelScaleMax || sk.intScaleMax) {
        const lvlBonusPct = (state.baseLevel / 99) * (sk.levelScaleMax || 0);
        const intBonusPct = (state.stats.int / 99) * (sk.intScaleMax || 0);
        skillMult *= (1 + lvlBonusPct / 100 + intBonusPct / 100);
      }
      /* 強酸火煙瓶投擲（#78）：官方「傷害隨目標的 VIT 增加」。
         本作怪物沒有 vit 欄位，用 defSoft 代替——軟防就是從 VIT 推導出來的。 */
      if (sk.targetSoftDefScale) {
        skillMult *= 1 + (def.defSoft || 0) * sk.targetSoftDefScale / 100;
      }
      // 聖靈召喚：對不死種族額外加成
      if (sk.id === 'mg_soulstrike' && def.race === 'undead' && sk.undeadBonusPct) {
        const undeadPct = Array.isArray(sk.undeadBonusPct) ? sk.undeadBonusPct[lv - 1] : sk.undeadBonusPct;
        skillMult *= (1 + undeadPct / 100);
      }
      // 低血量加成（例如音速投擲：目標HP低於門檻時傷害加成）
      if (sk.lowHpThreshold && target.hp < target.maxHp * sk.lowHpThreshold) {
        skillMult *= sk.lowHpMult;
      }
      // 負重量上升：加成金錢攻擊／手推車攻擊／手推車終結技（#60 使用者指定也吃這個）
      if ((sk.id === 'mc_mammonite' || sk.id === 'mc_cartrevolution' || sk.id === 'ws_carttermination') && state.cartDmgBonusMult) {
        skillMult *= (1 + state.cartDmgBonusMult);
      }
      /* 螺旋擊刺（#58）：官方的傷害吃**武器重量**，而且無視體型修正。
         重量那份加在「武器 ATK」那一桶（`skillBaseDamage` → `weaponChainDamage` 的 wpn），
         所以它一樣會吃屬性與武器浮動——官方就是把重量算進 ATK，不是外掛一份固定傷害。 */
      /* 技能暴擊（#59 心靈震波）。

         本作的技能本來一律不暴擊——暴擊只寫在 playerAttack() 裡。
         官方心靈震波是特例：「以**暴擊率的一半**判定暴擊，而且暴擊加成也只有一半」。
         做成兩個欄位而不是寫死這支技能，之後別的技能要半暴擊直接填數字就好：
           critRateMult  暴擊率的倍率（0.5 ＝ 一半）
           critDmgMult   暴擊加成的倍率（0.5 ＝ 原本 +50% 變成 +25%）

         **刻意不讓技能暴擊無視 DEF**（普攻的暴擊是無視的，#12）。
         心靈震波 Lv10 是 ATK 1500%，再加無視防禦會直接蓋過所有其他技能；
         官方那條規則是給普攻用的，這裡只取「傷害倍率」那半邊。要改就改這一行。 */
      let skCrit = false;
      if (sk.critRateMult) {
        const critB = buffMult('crit');
        const rate = Math.min(100, (state.critRate * critB.mult + critB.flatBonus) * sk.critRateMult);
        skCrit = rng() * 100 < rate;
      }
      let critFactor = 1;
      if (skCrit) {
        const cdm = (typeof sk.critDmgMult === 'number') ? sk.critDmgMult : 1;
        // 普攻暴擊是 ×1.5（＝ +50%），這裡把「+50% 與卡片暴擊加成」一起打折
        critFactor = 1 + (0.5 + (state.cardCritDmgPct || 0) / 100) * cdm;
      }

      // matkVsDef：魔擊術（T9）——傷害用 MATK 算，但吃物理防禦
      const dmg = sk.misc ? miscSkillDamage(sk, lv, target, skillMult, elemMult) : mitigateDamage(
        skillBaseDamage(useMag || !!sk.matkVsDef, def, elemMult, sk) * skillMult * (1 + skEleDmgBonus)
          * elementDmgMult(skElement) * critFactor * ailDmgTakenMult(target),
        ...defOf(def, sk.ignoreDef ? 0 : 1, useMag, target)) + raceFlatBonus(def) + flat;
      noteMonsterDamage(target, dmg);
      target.hp -= dmg;
      thirdSkillOnHit(sk, lv, target, def);   // 三轉：致命爪痕的傷口…
      // 單體技能以前完全不飄字（logMsg 的飄字規則只認「你…造成N點傷害」那種普攻句型）
      const visHits = skillVisHits(sk, lv);
      if (typeof showSkillHitNumbers === 'function') showSkillHitNumbers(target.id, dmg, visHits, useMag ? skElement : null, skCrit);
      // 物理多段技（音速投擲、十字斬…）：角色照段數連揮。拿弓靠卡片自動念咒放出來的也一樣（使用者 2026-12-07：邪惡使者卡片）。
      // 數字只由 showSkillHitNumbers 飄；以前這裡的 else 會在拿弓時再補一個總傷害白字
      if (visHits > 1 && !useMag && !_allyActing && typeof playPlayerMultiSwing === 'function') playPlayerMultiSwing(visHits);
      logMsg(`⚡ 「${sk.name}」Lv${lv} 造成 ${dmg} 點傷害！${skCrit ? '（暴擊！）' : ''}`);
      // 物理技能也是拿武器打的，命中一樣放武器的命中音（法術有自己的音效）
      if (sk.type !== 'magic' && typeof playHitSound === 'function') playHitSound();
      ailBreakOnDamage(target, def);   // 睡眠被打就醒
      // 卡片的「魔法攻擊時對敵人施以XX」
      if (useMag) { tryCardAilments('magic', target); tryAutoBonus('magic'); tryAttackBuffs('magic', target); tryAutoSpells('magic', target); }
      tryCardSkillAilments(sk, target);
      // 冰凍術/石化術：魔法傷害命中會提前喚醒被反制暈眩的目標
      if (sk.type === 'magic') wakeIfFrozen(target);
      // 雷鳴術：命中必定使目標暈眩
      if (sk.stunOnHit) {
        const stunSecHit = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1);
        applyStun(target, stunSecHit, true);
        logMsg(`💫 ${def.name} 被暈眩了！`);
      }
      // 攻擊弱點：狂擊命中時有機率使目標暈眩
      if (sk.id === 'sm_bash' && state.hasBashStunProc && target.hp > 0 && rng() * 100 < state.bashStunProcChance) {
        applyStun(target, state.bashStunProcSec || 1, true);
        logMsg(`💫 攻擊弱點發動！${def.name} 暈眩了！`);
      }
      /* 技能附帶的異常狀態（#58 傷害增壓的出血、巧打的隨機減益）。
         `type` 可以寫成 'stun+blind+curse+bleed' 代表隨機挑一種，
         跟卡片的 `ailment` 是同一套寫法與同一支 applyAilment()。 */
      if (sk.inflict && target.hp > 0) {
        const ic = lvArr(sk.inflict.chance, lv) + thirdInflictBonus(sk, lv);
        if (rng() * 100 < ic) {
          const pool = String(sk.inflict.type).split('+');
          const isec = lvArr(sk.inflict.sec, lv);   // 有寫秒數就照寫（冰凍術 3~30 秒）
          applyAilment(target, def, pool[Math.floor(rng() * pool.length)], isec ? { sec: isec } : undefined);
        }
      }
      // 衝鋒箭：命中時使敵人暈眩1~3秒（代表擊退）
      if (sk.id === 'ac_chargearrow' && target.hp > 0) {
        const stunSec = 1 + rng() * 2;
        applyStun(target, stunSec, false);
        logMsg(`💫 ${def.name} 被擊退撞暈了，${stunSec.toFixed(1)}秒內無法攻擊！`);
      }
      if (target.hp <= 0) killMonster(def, target);
      applyKnockback(sk, lv, [target]);
      break;
    }
    case 'damage_aoe':
    case 'magic_aoe': {
      // 範圍技：打全部怪物
      if (!state.monsters || state.monsters.length === 0) break;
      logMsg(`💥 「${sk.name}」Lv${lv} 範圍攻擊！`);
      // 聖十字審判的自傷（#66）用的是「單一目標的傷害」，不是全場加總——
      // 官方是同一發法術打到自己，怪多不會讓自傷變多
      let aoeTopDmg = 0;
      /* 範圍（工作 4）：rAthena 有範圍資料的技能只打範圍內的怪——
         以自己為中心（TargetType Self）量到玩家的距離，其餘量到目標（monsters[0]）的平面距離 */
      const aoeArea = skillAoeArea(sk, lv);
      const aoeHit = [];
      for (let i = state.monsters.length - 1; i >= 0; i--) {
        const mon = state.monsters[i];
        if (!mon) continue;   // 前一隻是首領：打死牠時護衛一起消失、場上清空
        const monDef = MONSTERS[mon.defId];
        if (aoeArea && !inAoeArea(aoeArea, mon)) continue;
        aoeHit.push(mon);
        // 命中判定：ATK 範圍技對每隻怪各判一次，MATK 範圍技必中（#76）
        if (sk.type !== 'magic_aoe' && !skillHits(sk, lv, monDef, mon)) {
          pushCombatLog(`  → ${monDef.name} 閃避了！`);
          continue;
        }
        const monElemMult = getElementMultiplierVsMonster(skElement, monDef, mon);
        const monEleDmgBonus = cardTargetDmgMult(monDef, useMag) - 1;
        // 負重量上升：加成手推車攻擊傷害
        let aoeMult = mult * thirdSkillFactor(sk, lv, mon, monDef);
        if (sk.id === 'mc_cartrevolution' && state.cartDmgBonusMult) aoeMult *= (1 + state.cartDmgBonusMult);
        /* 依基本等級／INT 遞增（跟單體分支同一組欄位，#61 銳利射擊要用）。 */
        if (sk.levelScaleMax || sk.intScaleMax) {
          const lvlPct = (state.baseLevel / 99) * (sk.levelScaleMax || 0);
          const intPct = (state.stats.int / 99) * (sk.intScaleMax || 0);
          aoeMult *= (1 + lvlPct / 100 + intPct / 100);
        }
        /* 範圍技的暴擊（#61 銳利射擊）。

           `critRateMult` / `critDmgMult` 是 #59 為心靈震波做的，但**只寫在單體分支**——
           銳利射擊是官方唯一會暴擊的範圍技，所以把同一組欄位搬過來，
           另外加一個 `critRateFlat`：官方寫的是「暴擊率 **+50**」，那是加法不是倍率。
           跟單體分支一樣**不讓它無視 DEF**（普攻的暴擊才無視，#12）。 */
        let aoeCrit = false;
        if (sk.critRateMult || sk.critRateFlat) {
          const cb = buffMult('crit');
          const own = state.critRate * cb.mult + cb.flatBonus;
          const rate = Math.min(100, own * (sk.critRateMult || 1) + (sk.critRateFlat || 0));
          aoeCrit = rng() * 100 < rate;
        }
        if (aoeCrit) {
          const cdm = (typeof sk.critDmgMult === 'number') ? sk.critDmgMult : 1;
          aoeMult *= 1 + (0.5 + (state.cardCritDmgPct || 0) / 100) * cdm;
        }
        let dmg = sk.misc ? miscSkillDamage(sk, lv, mon, aoeMult, monElemMult) : mitigateDamage(skillBaseDamage(useMag, monDef, monElemMult) * aoeMult * (1 + monEleDmgBonus) * elementDmgMult(skElement) * ailDmgTakenMult(mon), ...defOf(monDef, sk.ignoreDef ? 0 : 1, useMag, mon)) + raceFlatBonus(monDef);
        dmg += thirdSkillFlat(sk, lv, mon, monDef);
        thirdSkillOnHit(sk, lv, mon, monDef);
        if (dmg > aoeTopDmg) aoeTopDmg = dmg;
        noteMonsterDamage(mon, dmg);
        mon.hp -= dmg;
        ailBreakOnDamage(mon, monDef);   // 睡眠被打就醒
        if (useMag) tryCardAilments('magic', mon);
        tryCardSkillAilments(sk, mon);
        // 冰凍術/石化術：魔法傷害命中會提前喚醒被反制暈眩的目標
        if (sk.type === 'magic_aoe') wakeIfFrozen(mon);
        // 怒雷強擊：範圍技附加機率暈眩
        if (sk.stunChance) {
          const scLv = Array.isArray(sk.stunChance) ? sk.stunChance[lv - 1] : sk.stunChance;
          if (rng() * 100 < scLv) {
            const ssLv = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1);
            applyStun(mon, ssLv, true);
          }
        }
        // 技能附帶的異常狀態（#58 的 inflict，範圍分支以前沒接，#61 補上）
        if (sk.inflict && mon.hp > 0) {
          const ic = lvArr(sk.inflict.chance, lv) + thirdInflictBonus(sk, lv);
          if (rng() * 100 < ic) {
            const pool = String(sk.inflict.type).split('+');
            const isec = lvArr(sk.inflict.sec, lv);
            applyAilment(mon, monDef, pool[Math.floor(rng() * pool.length)], isec ? { sec: isec } : undefined);
          }
        }
        pushCombatLog(`  → 對 ${monDef.name} 造成 ${dmg} 點傷害！${aoeCrit ? '（暴擊）' : ''}`);
        // 範圍技也拆段：每隻怪各自跳 N 段＋黃字（最多 10 段，怒雷強擊 20 段 × 多隻會滿畫面）
        const aoeHits = Math.min(10, skillVisHits(sk, lv));
        if (aoeHits > 1 && typeof showSkillHitNumbers === 'function') showSkillHitNumbers(mon.id, dmg, aoeHits, useMag ? skElement : null, aoeCrit);
        else if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, aoeCrit ? 'crit' : 'normal', useMag ? skElement : null);
        if (mon.hp <= 0) killMonster(monDef, mon);
      }
      // 光獵：額外附加HIT加成buff
      if (sk.bonusHitBuff) {
        const hitBonus = Array.isArray(sk.bonusHitBuff) ? sk.bonusHitBuff[lv - 1] : sk.bonusHitBuff;
        const hitDur = Array.isArray(sk.bonusHitDuration) ? sk.bonusHitDuration[lv - 1] : sk.bonusHitDuration;
        state.buffs.push({ type: 'hit', mult: 1, flatBonus: hitBonus, msRemaining: hitDur * 1000 });
      }
      // 怒爆：一段時間內武器 ATK 的 N% 追加為火屬性（magnumFireAtk）（重複施放時重新整理，不疊加）
      if (sk.buffPct) {
        const buffPct = Array.isArray(sk.buffPct) ? sk.buffPct[lv - 1] : sk.buffPct;
        const buffDur = Array.isArray(sk.buffDurationSec) ? sk.buffDurationSec[lv - 1] : sk.buffDurationSec;
        state.buffs = state.buffs.filter(b => b.type !== 'magnumfire');
        state.buffs.push({ type: 'magnumfire', flatBonus: buffPct / 100, msRemaining: buffDur * 1000 });
        logMsg(`🔥 「${sk.name}」發動，接下來${buffDur}秒內武器攻擊力追加 ${buffPct}% 火屬性傷害（普攻與物理技能）！`);
      }
      /* 聖十字審判：官方「自身亦會受到一半傷害」（#66）。
         使用者 2026-08-09 指定做出來，但**永遠留 1 HP**——放置遊戲會自動施放，
         讓它能打死自己等於逼玩家把技能關掉，那還不如不做。
         走 state.hp 直接扣而不是 takeDamage()：這是技能自己的代價，
         不該吃減傷、不該觸發反射、也不該被算成「被怪打到」。 */
      if (sk.selfDamagePct && aoeTopDmg > 0) {
        const self = Math.min(state.hp - 1, Math.max(0, Math.round(aoeTopDmg * sk.selfDamagePct / 100)));
        if (self > 0) {
          state.hp -= self;
          logMsg(`✝️ 神之審判也降在自己身上，受到 ${self} 點傷害。`);
          if (typeof showPlayerFloat === 'function') showPlayerFloat('-' + self, 'normal');
        }
      }
      if (typeof renderLog === 'function') renderLog();
      applyKnockback(sk, lv, aoeHit);
      break;
    }
    case 'stun_field': {
      if (!state.monsters || state.monsters.length === 0) break;
      const stunSec = sk.stunSec || 1;
      if (sk.aoeFromLv && lv >= sk.aoeFromLv) {
        state.monsters.forEach(m => applyStun(m, stunSec, true));
        logMsg(`💫 「${sk.name}」Lv${lv} 發動，全體敵人暈眩了！`);
      } else {
        applyStun(state.monsters[0], stunSec, true);
        logMsg(`💫 「${sk.name}」Lv${lv} 發動，${MONSTERS[state.monsters[0].defId].name} 暈眩了！`);
      }
      break;
    }
    /* ---- #22 補上的四個新類型 ---- */
    // 冷笑話：不造成傷害，對全場敵人各擲一次異常狀態
    /* T9 控場類：原作者改成被動觸發的單體減益，還原成官方主動技（successChance 擲骰） */
    case 'debuff_single': {
      const target = state.monsters && state.monsters[0];
      if (!target) break;
      const def = MONSTERS[target.defId];
      const chance = lvArr(sk.successChance, lv);
      const dur = lvArr(sk.duration, lv);
      const okRoll = chance == null || rng() * 100 < chance;
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, sk.costQty || 1, sk.goldFallback || 0) : null;
      if (!okRoll) { logMsg(`「${sk.name}」Lv${lv} 對 ${def.name} 失敗了。`); break; }
      if (sk.effect === 'strip') {
        (sk.strips || []).forEach(st => {
          let kind = st.kind, m = st.mult;
          applyStrip(target, st.key || sk.id, kind, m, dur);
        });
        logMsg(`🗡️ 「${sk.name}」得手！${def.name} 的能力下降（${dur} 秒）。`);
      } else if (sk.effect === 'ailment') {
        if (applyAilment(target, def, sk.ailment, dur ? { sec: dur } : undefined)) logMsg(`✨ 「${sk.name}」：${def.name} 陷入${(MON_AILMENTS[sk.ailment] || {}).name || sk.ailment}！`);
      } else if (sk.effect === 'decagi') {
        target.decAgiUntil = gameNow() + dur * 1000;
        target.debuffFlee = lvArr(sk.agiCut, lv); target.debuffFleeEnd = target.decAgiUntil;
        logMsg(`🐢 「${sk.name}」：${def.name} 移動速度 −25%、AGI −${target.debuffFlee}（${dur} 秒）。`);
      } else if (sk.effect === 'ailments') {
        // 陣痛之聲：混亂、出血各自擲骰
        (sk.ailments || []).forEach(a => { if (rng() * 100 < a.chance) applyAilment(target, def, a.type, dur ? { sec: dur } : undefined); });
        logMsg(`📢 「${sk.name}」對 ${def.name} 發動！`);
      } else if (sk.effect === 'charm') {
        // 眨眼之誘：人型／天使／惡魔、等級不高於施術者、非首領；10 秒內不攻擊玩家，受傷就解除
        if (def.isBoss || !['humanoid', 'angel', 'demon'].includes(def.race) || (def.level || 0) > (state.baseLevel || 0)) {
          logMsg(`「${sk.name}」對 ${def.name} 無效。`); break;
        }
        target.charmUntil = target.charmLockEnd = gameNow() + dur * 1000;
        logMsg(`💗 ${def.name} 被迷惑了，${dur} 秒內不會攻擊你（受到傷害會解除）。`);
      } else if (sk.effect === 'oratio') {
        // 祈禱文（大主教）：畫面內的怪各自擲成功率，聖屬性耐性 −2×Lv%
        let n = 0;
        state.monsters.forEach(m => {
          if (m !== target && rng() * 100 >= lvArr(sk.successChance, lv)) return;
          m.eleCut = m.eleCut || {};
          m.eleCut[sk.cutElement] = { pct: lvArr(sk.eleCutPct, lv), end: gameNow() + dur * 1000 }; n++;
        });
        logMsg(`🙏 「${sk.name}」：${n} 隻敵人的${ELEMENT_NAMES[sk.cutElement] || sk.cutElement}屬性耐性 −${lvArr(sk.eleCutPct, lv)}%（${dur} 秒）。`);
      } else if (sk.effect === 'dispel') {
        const n = monBuffList(target).length;
        target.mbuff = {};
        logMsg(n ? `🌀 「${sk.name}」解除了 ${def.name} 的 ${n} 個增益。` : `🌀 「${sk.name}」：${def.name} 身上沒有增益。`);
      } else if (sk.effect === 'mindbreaker') {
        // 精神撼動：魔防 −12×lv%、魔攻 +20×lv%（怪物魔法技能變痛，見 monsterBaseMatk）
        target.debuffMdef = 1 - lvArr(sk.mdefCutPct, lv) / 100; target.debuffMdefEnd = gameNow() + dur * 1000;
        target.matkUp = lvArr(sk.matkUpPct, lv); target.matkUpEnd = target.debuffMdefEnd;
        logMsg(`🧠 「${sk.name}」：${def.name} 魔防 −${lvArr(sk.mdefCutPct, lv)}%、魔攻 +${target.matkUp}%（${dur} 秒）。`);
      } else if (sk.effect === 'confine') {
        // 緊密的約束：目標定身、自己迴避 +50（首領無效）
        if (def.isBoss) { logMsg(`「${sk.name}」對首領無效。`); break; }
        target.rootUntil = gameNow() + dur * 1000;
        state.buffs.push({ type: 'flee', mult: 1, flatBonus: sk.selfFlee || 50, msRemaining: dur * 1000, skillId: sk.id });
        logMsg(`🔗 「${sk.name}」：${def.name} 無法移動，你的迴避 +${sk.selfFlee || 50}（${dur} 秒）。`);
      } else if (sk.effect === 'elementChange') {
        // 元素更換（T9，SC_ELEMENTALCHANGE）：首領無效；覆寫寫在怪物實體上，getElementMultiplierVsMonster 會讀
        if (def.isBoss) { logMsg(`「${sk.name}」對首領無效。`); break; }
        target.eleOverride = sk.element;
        target.eleOverrideEnd = gameNow() + dur * 1000;
        logMsg(`🌀 「${sk.name}」：${def.name} 變成${ELEMENT_NAMES[sk.element]}屬性。`);
      } else if (sk.effect === 'lexaeterna') {
        if (ailActive(target, 'freeze') || ailActive(target, 'stone')) { logMsg(`「${sk.name}」對冰凍／石化中的目標無效。`); break; }
        target.lexAeterna = true;
        logMsg(`📜 「${sk.name}」：${def.name} 下一次受到的傷害變成 2 倍！`);
      }
      if (paid) logMsg(`（消耗${paid.label}）`);
      break;
    }
    case 'ailment_aoe': {
      if (!state.monsters || state.monsters.length === 0) break;
      // 合奏（搖籃曲、洛奇的悲鳴）有搭檔時用官方完整機率
      const duo = sk.exclusiveGroup === 'ensemble' && sk.duoSuccessChance && ensemblePartnerName();
      const chance = lvArr(duo ? sk.duoSuccessChance : sk.successChance, lv);
      let hitCount = 0;
      const area = skillAoeArea(sk, lv);   // rAthena 有範圍的只打範圍內（大地之擊 5×5）
      state.monsters.forEach(m => {
        if (area && !inAoeArea(area, m)) return;
        if (rng() * 100 >= chance) return;
        // applyAilment 自己會處理免疫（冰凍對水屬性與不死族無效那類）
        if (applyAilment(m, MONSTERS[m.defId], sk.ailment, sk.ailmentSec ? { sec: lvArr(sk.ailmentSec, lv) } : undefined)) hitCount++;
      });
      logMsg(`❄️ 「${sk.name}」Lv${lv} 發動！${hitCount > 0 ? `${hitCount} 隻敵人中招` : '沒有敵人中招'}。`);
      break;
    }
    // 自動防禦：機率完全擋下敵人的物理攻擊（讀取端在 monsterAttackSingle / monsterCastSkill）
    case 'buff_block': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const chance = Array.isArray(sk.blockChance) ? sk.blockChance[lv - 1] : sk.blockChance;
      state.buffs.push({ type: 'block', mult: 1, flatBonus: chance, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🛡️ 「${sk.name}」Lv${lv} 發動，${chance}% 機率完全擋下攻擊！`);
      break;
    }
    /* 魔法效果解除：清掉怪物身上的增益（#45 的 mon.mbuff）。
       只清增益，異常狀態不動——那是我方打上去的，清掉等於幫敵人。 */
    case 'dispel_aoe': {
      if (!state.monsters || state.monsters.length === 0) break;
      const targets = (sk.aoeFromLv && lv >= sk.aoeFromLv) ? state.monsters : [state.monsters[0]];
      let cleared = 0;
      targets.forEach(m => {
        const n = monBuffList(m).length;
        if (n > 0) { m.mbuff = {}; cleared += n; }
      });
      logMsg(cleared > 0
        ? `🌀 「${sk.name}」Lv${lv} 解除了敵人的 ${cleared} 個增益效果！`
        : `🌀 「${sk.name}」Lv${lv} 發動，但敵人身上沒有增益。`);
      break;
    }
    // 痊癒術／治療術／解毒：清掉 cureTypes 指定的異常（沒指定＝全部，#30 的 state.playerAil）
    case 'cure': {
      const clear = () => {
        const list = playerAilList().filter(t => !sk.cureTypes || sk.cureTypes.includes(t));
        if (!sk.cureTypes) { state.playerAil = {}; delete state.playerAilTick; }
        else list.forEach(t => delete state.playerAil[t]);
        return list;
      };
      const had = clear();
      /* 官方的痊癒術是對隊友施放的（#131）。這支不推 buff，所以 `party: true`
         那條路搬不動它——改成換身之後把同一段清除再跑一次。 */
      const cured = [];
      if (sk.party) {
        forEachPartyMate(mate => { if (clear().length) cured.push(mate); });
      }
      if (!had.length && !cured.length) { logMsg(`💊 「${sk.name}」Lv${lv} 發動，但隊上沒有人身上有異常狀態。`); break; }
      if (had.length) {
        logMsg(`💊 「${sk.name}」Lv${lv} 解除了：${had.map(t => PLAYER_AILMENTS[t].icon + PLAYER_AILMENTS[t].name).join('、')}`);
      }
      if (cured.length) pushCombatLog(`  → 「${sk.name}」也解除了 ${partyMateNames(cured)} 的異常狀態。`, 'ally');
      break;
    }

    case 'resurrection': {
      const ally = downedAllyToRevive();
      const pct = lvArr(sk.revivePct, lv);
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, 1, 0) : null;
      if (ally === allyOwnerState()) {
        raiseOwner(pct);
        logMsg(`✨ 「${sk.name}」Lv${lv}：${state._allyName} 扶起了你（HP ${ally.cardReviveFull ? 100 : pct}%${paid ? '，消耗' + paid.label : ''}）。`);
        break;
      }
      ally._downed = false;
      ally._reviveAt = 0;
      ally.hp = Math.max(1, Math.round(ally.maxHp * pct / 100));
      ally._atkAccum = 0; ally._lastAttackAt = 0;
      logMsg(`✨ 「${sk.name}」Lv${lv}：扶起了 ${ally._allyName}（HP ${pct}%${paid ? '，消耗' + paid.label : ''}）。`);
      break;
    }
    // 傳送之陣：目的地由 warpPortalTo() 先寫進 state._warpDest，詠唱完才換圖
    case 'warp_portal': {
      const dest = state._warpDest;
      state._warpDest = null;
      if (!dest || !(state.warpMemos || []).includes(dest)) { logMsg(`「${sk.name}」：沒有選目的地。`); break; }
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, 1, 0) : null;
      cancelTravel(true);
      logMsg(`✨ 「${sk.name}」打開了通往「${(MAPS.find(m => m.id === dest) || {}).name || dest}」的傳送之陣${paid ? `（消耗${paid.label}）` : ''}。`);
      startWarpPortal(dest);
      break;
    }
    case 'buff_blessing': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const statBonus = Array.isArray(sk.statBonus) ? sk.statBonus[lv - 1] : sk.statBonus;
      const hitBonus = Array.isArray(sk.hitBonus) ? sk.hitBonus[lv - 1] : sk.hitBonus;
      state.buffs.push({ type: 'blessing', strBonus: statBonus, intBonus: statBonus, dexBonus: statBonus, msRemaining: dur * 1000, skillId: sk.id });
      state.buffs.push({ type: 'hit', mult: 1, flatBonus: hitBonus, msRemaining: dur * 1000 });
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動，STR/INT/DEX與HIT上升！`);
      break;
    }
    case 'buff_sprate': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'sprate', mult, msRemaining: dur * 1000 });
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動，SP自然恢復速度上升！`);
      break;
    }
    case 'buff_lukflat': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const lukBonus = Array.isArray(sk.lukBonus) ? sk.lukBonus[lv - 1] : sk.lukBonus;
      state.buffs.push({ type: 'lukflat', mult: 1, flatBonus: lukBonus, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🍀 「${sk.name}」Lv${lv} 發動，LUK上升！`);
      break;
    }
    case 'buff_holyweapon': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'holyweapon', mult: 1, msRemaining: dur * 1000 });
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動，武器暫時附加聖屬性！`);
      break;
    }
    /* 聖之祈福（#95）：全體的**防禦屬性**變成聖屬性——受到攻擊時算屬性相剋的那一邊，
       跟上面那個「武器附聖屬」是相反方向的兩件事。
       消費端是既有的 `state.playerElement`（recomputeDerived 讀 buff 蓋過卡片）。
       只留一個：換一個屬性就蓋掉前一個，跟賢者的屬性附加同一個規則。 */
    case 'buff_elearmor': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const el = sk.element || 'holy';
      state.buffs = state.buffs.filter(b => b.type !== 'elearmor');
      state.buffs.push({ type: 'elearmor', element: el, mult: 1, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動，防禦屬性變為${ELEMENT_NAMES[el] || el}屬性，持續 ${dur} 秒！`);
      break;
    }
    /* 天使之障壁（#97）：全體的物理防禦力 +% 與最大HP 固定值。
       拆成兩個既有的桶推出去——`def` 是 buffMult('def') 讀的倍率型，
       `maxhpflat` 是 recomputeDerived 在百分比之後才加的固定值。 */
    case 'buff_angelus': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const dp = Array.isArray(sk.defPct) ? sk.defPct[lv - 1] : sk.defPct;
      const hf = Array.isArray(sk.maxHpFlat) ? sk.maxHpFlat[lv - 1] : sk.maxHpFlat;
      state.buffs.push({ type: 'def', mult: 1 + dp / 100, msRemaining: dur * 1000, skillId: sk.id });
      state.buffs.push({ type: 'maxhpflat', mult: 1, flatBonus: hf, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🛡️ 「${sk.name}」Lv${lv} 發動，防禦力 +${dp}%、最大HP +${hf}，持續 ${dur} 秒！`);
      break;
    }
    /* 緩毒術（#95）：官方是「中毒的人暫停流失 HP」，使用者指定改成整段時間免疫中毒。
       走既有的 `state.ailResist`——那張表 100 以上就是完全免疫，applyPlayerAilment() 已經在讀。 */
    case 'buff_ailimmune': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const t = sk.ailType || 'poison';
      state.buffs = state.buffs.filter(b => !(b.type === 'ailimmune' && b.ailType === t));
      state.buffs.push({ type: 'ailimmune', ailType: t, mult: 1, msRemaining: dur * 1000, skillId: sk.id });
      // 身上已經中著的那一份先解掉，不然「免疫」要等現有的毒跑完才看得出來
      if (state.playerAil && state.playerAil[t]) delete state.playerAil[t];
      logMsg(`💊 「${sk.name}」Lv${lv} 發動，免疫${(PLAYER_AILMENTS[t] || {}).name || t}，持續 ${dur} 秒！`);
      break;
    }
    /* 屬性附加（#71）：武器變成該屬性，並讓該屬性的傷害 +1~5%。
       兩件事拆成兩個 buff 推出去，因為消費點本來就是兩個：
         eleweapon        playerAttack 決定攻擊屬性時讀（跟聖屬武器同一個位置）
         eledmg_<屬性>    elementDmgMult() 讀，普攻與技能都吃得到
       同一時間只留一個屬性附加——官方就是換一個蓋掉前一個。 */
    case 'buff_elementweapon': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const pct = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
      const paid = sagePay(sk.costItems, 1, 0);
      state.buffs = state.buffs.filter(b => b.type !== 'eleweapon' && b.eleWeaponTag !== 1);
      state.buffs.push({ type: 'eleweapon', element: sk.element, mult: 1, msRemaining: dur * 1000, skillId: sk.id, eleWeaponTag: 1 });
      state.buffs.push({ type: 'eledmg_' + sk.element, mult: 1 + pct / 100, msRemaining: dur * 1000, skillId: sk.id, eleWeaponTag: 1 });
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動（消耗${paid ? paid.label : '—'}），`
        + `武器變成${ELEMENT_NAMES[sk.element]}屬性、${ELEMENT_NAMES[sk.element]}屬性傷害 +${pct}%，持續 ${Math.round(dur / 60)} 分鐘。`);
      break;
    }
    /* 元素領域（#71）：官方是設在地上的 7×7 領域，本作沒有座標 → 自身領域 buff。
       **同時只能開一個**，但從別的領域切換過來不消耗礦石（官方就有這條）。
       之後開放隊友模式時這裡要改成全隊加成——官方是範圍內所有角色都吃。 */
    case 'buff_elementfield': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const pct = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
      const switching = elementFieldActive();
      const paid = switching ? null : sagePay(sk.costItems, 1, 0);
      state.buffs = state.buffs.filter(b => b.eleFieldTag !== 1);
      const tag = { eleFieldTag: 1, skillId: sk.id };
      state.buffs.push(Object.assign({ type: 'eledmg_' + sk.element, mult: 1 + pct / 100, msRemaining: dur * 1000 }, tag));
      const bits = [`${ELEMENT_NAMES[sk.element]}屬性傷害 +${pct}%`];
      const push = (type, extra, label) => {
        state.buffs.push(Object.assign({ type, mult: 1, msRemaining: dur * 1000 }, extra, tag));
        bits.push(label);
      };
      const at = Array.isArray(sk.atkFlat) ? sk.atkFlat[lv - 1] : sk.atkFlat;
      if (at) { push('atkflat', { flatBonus: at }, `ATK +${at}`); push('matk', { mult: 1, flatBonus: at }, `MATK +${at}`); }
      const fl = Array.isArray(sk.fleeFlat) ? sk.fleeFlat[lv - 1] : sk.fleeFlat;
      if (fl) push('flee', { flatBonus: fl }, `迴避 +${fl}`);
      const df = Array.isArray(sk.defFlat) ? sk.defFlat[lv - 1] : sk.defFlat;
      if (df) push('defflat', { flatBonus: df }, `DEF +${df}`);
      const hp = Array.isArray(sk.maxHpPct) ? sk.maxHpPct[lv - 1] : sk.maxHpPct;
      // `maxhppct` 的消費端讀的是 **flatBonus**（百分比數字），不是 mult
      if (hp) push('maxhppct', { mult: 1, flatBonus: hp }, `最大HP +${hp}%`);
      logMsg(`🌐 「${sk.name}」Lv${lv} 展開（${switching ? '由其他領域切換，不消耗礦石' : '消耗' + (paid ? paid.label : '—')}）：`
        + `${bits.join('、')}，持續 ${Math.round(dur / 60)} 分鐘。`);
      break;
    }
    /* 火煙瓶投擲（#72）：官方是 3×3 的火焰地面，本作沒有座標 → 打場上全體。
       官方就是每 0.5 秒一跳，場域迴圈的補跳（見 tickFields 那段註解）讓它在
       1 秒心跳下也結算得完整。 */
    case 'field_phys_aoe': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const t0 = state.monsters && state.monsters[0];
      const mult = (Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult)
        * (t0 ? thirdSkillFactor(sk, lv, t0, MONSTERS[t0.defId]) : 1);   // 三轉倍率（大暴雨）
      state.activeFieldEffects = (state.activeFieldEffects || []).filter(f => f.skillId !== sk.id);
      state.activeFieldEffects.push({
        kind: 'alchemy_strike', skillId: sk.id, skillLv: lv, name: sk.name, mult, aoe: true,
        element: sk.element || 'fire', tickIntervalSec: sk.tickSec || 0.5,
        nextTickAt: gameNow(), endsAt: gameNow() + dur * 1000,
      });
      logMsg(`🔥 「${sk.name}」Lv${lv} 布下火場：每 ${sk.tickSec || 0.5} 秒對全體造成 ATK ${Math.round(mult * 100)}% 傷害，持續 ${dur} 秒。`);
      break;
    }
    /* 生物調撥與生命體召喚（#72）：官方都是召喚實體，本作玩家側召喚是 0 行，
       使用者 2026-08-10 指定改成**定時自動攻擊的場域**。兩者共用這個 case，
       差別只在倍率、間隔、持續時間與有沒有附帶回血。 */
    case 'alchemy_summon': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const mult = (Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult)
        * (sk.id === 'am_callhomun' && skillLv('am_bioethics') ? 1.1 : 1);   // 生命倫理
      state.activeFieldEffects = (state.activeFieldEffects || []).filter(f => f.skillId !== sk.id);
      state.activeFieldEffects.push({
        kind: 'alchemy_strike', skillId: sk.id, skillLv: lv, name: sk.name, mult, aoe: false,
        element: sk.element || 'neutral', healFlat: sk.healFlat || 0,
        tickIntervalSec: sk.tickSec || 3,
        nextTickAt: gameNow() + (sk.tickSec || 3) * 1000, endsAt: gameNow() + dur * 1000,
      });
      logMsg(`⚗️ 「${sk.name}」Lv${lv} 登場：每 ${sk.tickSec || 3} 秒造成 ATK ${Math.round(mult * 100)}% 傷害`
        + `${sk.healFlat ? `並回復 ${sk.healFlat} HP` : ''}，持續 ${Math.round(dur / 60)} 分鐘。`);
      break;
    }
    /* 氣泡蟲召喚（#72）：官方是放地雷、被打才自爆，傷害等於剩餘 HP 且無視防禦。
       本作不做召喚實體，只留自爆那一下：隨機挑 1~3 隻，各吃一發無視防禦的固定傷害。 */
    case 'bomb_random': {
      const flat = Math.round(Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult);
      const alive = (state.monsters || []).filter(m => m.hp > 0);
      if (!alive.length) return false;
      const n = Math.min(alive.length, 1 + Math.floor(rng() * 3));
      const pool = alive.slice();
      const picked = [];
      for (let i = 0; i < n && pool.length; i++) {
        picked.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      }
      logMsg(`💣 「${sk.name}」Lv${lv} 引爆！${picked.length} 隻敵人被波及。`);
      picked.forEach(mon => {
        const md = MONSTERS[mon.defId];
        if (!md) return;
        noteMonsterDamage(mon, flat);
        mon.hp -= flat;                 // 官方寫的就是無視防禦，所以不走 mitigateDamage
        ailBreakOnDamage(mon, md);
        if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + flat, 'normal');
        pushCombatLog(`  → ${md.name} 承受 ${flat} 點無視防禦的傷害！`);
      });
      for (let i = state.monsters.length - 1; i >= 0; i--) {
        const mon = state.monsters[i];
        if (mon && mon.hp <= 0) killMonster(MONSTERS[mon.defId], mon);
      }
      break;
    }
    /* 化學保護 ×4（#72）：官方是「使裝備不會被卸除或損壞」，
       本作裝備不會損壞、怪也不會卸除玩家裝備，所以那個效果沒有對象。
       使用者指定四個各換一種實際的防護，全部推成 buff——
       盾牌那個推的是既有的 `block`（自動防禦讀同一個），不另開消費點。 */
    case 'buff_chemical': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const v = Array.isArray(sk.mult) ? sk.mult[lv - 1] : sk.mult;
      state.buffs = state.buffs.filter(b => b.skillId !== sk.id);
      const push = (o) => state.buffs.push(Object.assign({ msRemaining: dur * 1000, skillId: sk.id }, o));
      let label = '';
      /* 所有化學武器保護（#78）：四個一次掛滿。數值直接讀那四個技能自己的定義，
         這樣改了單樣的平衡值，合體版會自動跟著走。 */
      if (sk.chemKind === 'all') {
        const src = ['am_cp_helm', 'am_cp_shield', 'am_cp_armor', 'am_cp_weapon'];
        const bits = [];
        src.forEach(id => {
          const c = SKILLS[id];
          if (!c) return;
          const clv = Math.max(1, Math.min(c.maxLv || 1, lv));
          const cv = Array.isArray(c.mult) ? c.mult[clv - 1] : c.mult;
          if (c.chemKind === 'def') { push({ type: 'defflat', mult: 1, flatBonus: cv }); bits.push(`DEF +${cv}`); }
          else if (c.chemKind === 'block') {
            const cd = Array.isArray(c.internalCooldown) ? c.internalCooldown[clv - 1] : (c.internalCooldown || 10);
            push({ type: 'block', mult: 1, flatBonus: cv, blockCdSec: cd });
            bits.push(`${cv}% 免傷`);
          } else if (c.chemKind === 'maxhp') { push({ type: 'maxhppct', mult: 1, flatBonus: cv }); bits.push(`最大HP +${cv}%`); }
          else if (c.chemKind === 'weaponatk') { push({ type: 'weaponatk', mult: 1 + cv / 100 }); bits.push(`武器ATK +${cv}%`); }
        });
        label = bits.join('／');
      }
      else if (sk.chemKind === 'def') { push({ type: 'defflat', mult: 1, flatBonus: v }); label = `DEF +${v}`; }
      else if (sk.chemKind === 'block') {
        const cd = Array.isArray(sk.internalCooldown) ? sk.internalCooldown[lv - 1] : (sk.internalCooldown || 10);
        push({ type: 'block', mult: 1, flatBonus: v, blockCdSec: cd });
        label = `被攻擊時 ${v}% 機率免傷（冷卻 ${cd} 秒）`;
      } else if (sk.chemKind === 'maxhp') { push({ type: 'maxhppct', mult: 1, flatBonus: v }); label = `最大HP +${v}%`; }
      else if (sk.chemKind === 'weaponatk') { push({ type: 'weaponatk', mult: 1 + v / 100 }); label = `武器ATK +${v}%`; }
      logMsg(`🧪 「${sk.name}」Lv${lv} 生效：${label}，持續 ${Math.round(dur / 60)} 分鐘。`);
      break;
    }
    /* 易燃之網（#76）：迴避 −50 走既有的 `debuffFlee` 桶（流氓的緊密的約束開的），
       火屬性加倍與燒網走 `webUntil`（判定在 getElementMultiplierVsMonster）。
       資源取用照賢者那條慣例：背包 → 倉庫 → 付錢。 */
    case 'debuff_web': {
      const target = state.monsters[0];
      const def = MONSTERS[target.defId];
      const paid = sagePay(sk.costItems, 1, sk.goldFallback);
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const fl = Array.isArray(sk.fleeFlat) ? sk.fleeFlat[lv - 1] : sk.fleeFlat;
      target.debuffFlee = fl;
      target.debuffFleeEnd = gameNow() + dur * 1000;
      target.webUntil = gameNow() + dur * 1000;
      logMsg(`🕸️ 「${sk.name}」纏住了 ${def.name}：迴避 −${fl}，${dur} 秒內受火屬性傷害加倍（消耗${paid ? paid.label : '—'}）。`);
      break;
    }
    /* 免傷一次型的 buff（#77）。走既有的 `block` 桶：機率固定 100、帶內部冷卻，
       再加 `blockScope` 分成普攻與技能兩種。exclusiveGroup 由下面那段互斥處理統一收掉。 */
    case 'buff_block_timed': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const drain = Array.isArray(sk.spDrain) ? sk.spDrain[lv - 1] : (sk.spDrain || 0);
      /* 互斥組要自己收——那段邏輯住在 case 'buff_song' 裡面，不是共用的。
         合奏類（落花）與歌曲類（海羅默德）各一個，兩組之間互不排斥。 */
      const grp0 = sk.exclusiveGroup;
      const old = grp0 ? state.buffs.filter(b => b.exclusiveGroup === grp0) : [];
      if (old.length) {
        state.buffs = state.buffs.filter(b => b.exclusiveGroup !== grp0);
        const oldName = (SKILLS[old[0].skillId] || {}).name || '';
        if (oldName && old[0].skillId !== sk.id) logMsg(`🎵 停下了「${oldName}」，換上新的曲子。`);
      }
      state.buffs = state.buffs.filter(b => b.skillId !== sk.id);
      state.buffs.push({
        type: 'block', mult: 1, flatBonus: 100, skillId: sk.id,
        blockCdSec: sk.blockCdSec || 10, blockScope: sk.blockScope || null,
        exclusiveGroup: sk.exclusiveGroup,
        spDrain: drain, drainEverySec: sk.drainEverySec || 0,
        drainNextAt: drain ? gameNow() + (sk.drainEverySec || 10) * 1000 : 0,
        msRemaining: dur * 1000,
      });
      logMsg(`🎼 「${sk.name}」Lv${lv} 發動：${sk.blockScope === 'skill' ? '被技能打到' : '被普攻打到'}`
        + `時免傷一次（冷卻 ${sk.blockCdSec || 10} 秒），持續 ${dur} 秒。`);
      break;
    }
    /* 霸王魂（#79）：官方「抵擋怪物或劍類武器的攻擊」，本作怪物沒有武器種類欄位，
       使用者 2026-08-15 指定改成怪物攻擊全包。次數存在 buff 上，跟捨命攻擊同一種寫法。 */
    case 'buff_reject': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs = state.buffs.filter(b => b.skillId !== sk.id);
      state.buffs.push({
        type: 'reject', mult: 1, flatBonus: mult, skillId: sk.id,
        charges: sk.charges || 3, msRemaining: dur * 1000,
      });
      logMsg(`⚔️ 「${sk.name}」Lv${lv} 發動：${mult}% 機率半傷並反射，可擋 ${sk.charges || 3} 次。`);
      break;
    }
    // 雙倍投擲（#76）：機率存在 flatBonus，實際判定在 tryDoubleCast()
    case 'buff_doublecast': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs = state.buffs.filter(b => b.skillId !== sk.id);
      state.buffs.push({ type: 'doublecast', mult: 1, flatBonus: mult, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🔁 「${sk.name}」Lv${lv} 發動：三系箭術有 ${mult + (state.doubleCastBonusPct || 0)}% 機率連放兩次，持續 ${dur} 秒。`);
      break;
    }
    /* 犧牲 Devotion (CR_DEVOTION)：提高怪物攻擊自身的機率。
       存 targetPlayerPct 到 buff，怪物選目標時讀取。 */
    case 'buff_devotion': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const pct = Array.isArray(sk.targetPlayerPct) ? sk.targetPlayerPct[lv - 1] : sk.targetPlayerPct;
      state.buffs = state.buffs.filter(b => b.skillId !== sk.id);
      state.buffs.push({ type: 'devotion', mult: 1, skillId: sk.id, msRemaining: dur * 1000, targetPlayerPct: pct });
      logMsg(`🛡️ 「${sk.name}」Lv${lv} 發動：怪物攻擊自身機率 ${pct}%，持續 ${dur} 秒。`);
      break;
    }
    /* HP轉換（#76）：固定消耗 10% 最大HP，換到「消耗量 × 轉換率」的 SP。
       扣不起就不放——跟捨命攻擊同一條規則，自己的技能不該把自己弄死。 */
    case 'hp_convert': {
      // 血已經被通用的 hpCostPct 那段扣掉了，這裡只負責把它換成 SP
      const gain = Math.max(1, Math.floor(hpPctCost * mult / 100));
      const before = state.sp;
      state.sp = Math.min(state.maxSp, state.sp + gain);
      logMsg(`🔄 「${sk.name}」Lv${lv}：消耗 ${hpPctCost} HP，回復 ${state.sp - before} SP。`);
      break;
    }
    /* 捨命攻擊（#74）：不是加成，是**存 5 次觸發**。實際的自傷與傷害在
       tryPaladinProcs()，這裡只負責把次數掛上去。次數存在 buff 上而不是 state，
       是為了讓它跟著 buff 一起過期——時間到還沒用完的次數就作廢。 */
    case 'buff_sacrifice': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs = state.buffs.filter(b => b.skillId !== sk.id);
      state.buffs.push({
        type: 'sacrifice', mult: 1, skillId: sk.id, msRemaining: dur * 1000,
        charges: sk.charges || 5, hpCostPct: sk.hpCostPct || 9, dmgMult: mult,
      });
      logMsg(`🩸 「${sk.name}」Lv${lv} 發動！接下來 ${sk.charges || 5} 次普攻會燃燒自身的血。`);
      break;
    }
    /* 聖音（#74）：10 秒一跳的場域。官方的「期間不能動」拿掉了（放置遊戲不能有），
       其餘照官方——扣 HP/SP、擲機率、正面給自己負面給全場。效果表見 GOSPEL_*。 */
    case 'field_gospel': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const at = (k, d) => (Array.isArray(sk[k]) ? sk[k][lv - 1] : (sk[k] != null ? sk[k] : d));
      const tickSec = sk.tickSec || 10;
      if (!state.activeFieldEffects) state.activeFieldEffects = [];
      state.activeFieldEffects = state.activeFieldEffects.filter(f => f.skillId !== sk.id);
      state.activeFieldEffects.push({
        kind: 'gospel', skillId: sk.id, name: sk.name, party: !!sk.party,
        chance: at('chance', 55), hpDrain: at('hpDrain', 30), spDrain: at('spDrain', 20),
        // 第一跳就在施放的當下，不然玩家會覺得「放了什麼事都沒發生」
        tickIntervalSec: tickSec, nextTickAt: gameNow(), endsAt: gameNow() + dur * 1000,
      });
      logMsg(`🎼 「${sk.name}」Lv${lv} 發動！福音持續 ${dur} 秒。`);
      break;
    }
    case 'buff_shield': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const capacityPct = Array.isArray(sk.shieldCapacityPct) ? sk.shieldCapacityPct[lv - 1] : sk.shieldCapacityPct;
      const capacityFlat = Array.isArray(sk.shieldCapacityFlat) ? sk.shieldCapacityFlat[lv - 1] : sk.shieldCapacityFlat;
      const capacity = capacityFlat != null ? capacityFlat : Math.round(state.maxHp * ((capacityPct || 0) / 100));
      let charges = Array.isArray(sk.shieldCharges) ? sk.shieldCharges[lv - 1] : sk.shieldCharges;
      let cap = capacity;
      // 千年盾：2～4 面（50%／30%／20%），每面 1000，合計一起擋
      const shieldN = sk.shieldRoll ? (r => r < 0.2 ? 4 : r < 0.5 ? 3 : 2)(rng()) : 0;
      if (shieldN) cap = shieldN * 1000;
      if (!state.shields) state.shields = [];
      state.shields = state.shields.filter(sh => sh.id !== sk.id);
      // blocks：'melee' 暗之障壁／'ranged' 光之障壁；shared：全隊同一面盾、共用次數
      state.shields.push({ id: sk.id, remainingHp: cap, remainingCharges: charges, expiresAt: gameNow() + dur * 1000,
        blocks: sk.shieldBlocks || null, shared: !!sk.shieldShared, physOnly: !!sk.shieldPhysOnly });
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, sk.costQty || 1, 0) : null;
      const what = sk.shieldBlocks === 'ranged' ? '遠程攻擊' : sk.shieldBlocks === 'melee' ? '近戰攻擊' : '攻擊';
      logMsg(`🛡️ 「${sk.name}」Lv${lv} 發動${paid ? `（消耗${paid.label}）` : ''}！${shieldN ? `${shieldN} 面盾，合計擋 ${cap} 傷害` : `可擋${what} ${charges} 次`}${sk.shieldShared ? '（全隊共用）' : ''}`);
      break;
    }
    /* 無視體型攻擊（#131）。官方是武器完全定義 Weapon Perfection：
       期間攻擊不再吃體型懲罰，神匠版本及於整隊。
       本作原本把它做成 passive 且**完全沒有效果**（技能說明自己寫著
       「暫時擱置、無實際效果」），這裡改成真的會動的限時強化。 */
    case 'buff_ignoresize': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'ignoresize', mult: 1, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🔨 「${sk.name}」Lv${lv} 發動！攻擊不再受體型影響，持續 ${dur} 秒。`);
      break;
    }
    case 'field_heal': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      // 光耀之堂那類的每跳回復，一樣吃治癒量加成（#64）
      const healAmt = Math.round((Array.isArray(sk.healPerTick) ? sk.healPerTick[lv - 1] : sk.healPerTick) * healOutputMult());
      const tickSec = sk.fieldTickIntervalSec || 1;
      if (!state.activeFieldEffects) state.activeFieldEffects = [];
      // party 的話每一跳也回給隊友（#131）。回復量記施術者的，跟官方的範圍治療一致
      state.activeFieldEffects.push({ kind: 'selfheal', name: sk.name, amount: healAmt, party: !!sk.party,
        undeadDmg: !!sk.undeadDmg, knockback: (skillCastRow(sk.id) && castLv(skillCastRow(sk.id).knockback, lv)) || 0, skillId: sk.id, tickIntervalSec: tickSec, nextTickAt: gameNow(), endsAt: gameNow() + dur * 1000 });
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, sk.costQty || 1, 0) : null;
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動${paid ? `（消耗${paid.label}）` : ''}！`);
      break;
    }
    case 'field_aoe_magic': {
      if (!state.monsters || state.monsters.length === 0) break;
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const tickSec = sk.fieldTickIntervalSec || 3;
      const stunChance = Array.isArray(sk.stunChance) ? sk.stunChance[lv - 1] : sk.stunChance;
      const stunSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : sk.stunSec;
      if (!state.activeFieldEffects) state.activeFieldEffects = [];
      /* T9：放在目標所在的位置、只打範圍內的怪（fieldRadius 格）；怪走進來會被打、走出去就沒事。
         擊退照 rAthena Knockback（暴風雪 2 格），每一跳都推。 */
      const tgt = state.monsters[0];
      const center = !sk.fieldRadius ? null
        : _castGround ? { d: _castGround.d, a: _castGround.a }   // 開始詠唱時鎖定的落點
        : (tgt && Number.isFinite(tgt.d) ? { d: tgt.d, a: tgt.a || 0 } : null);
      const row = skillCastRow(sk.id);
      // 三轉（使用者 2026-11-25：火海、毒雲改場地）：倍率加成在放下時算好，標記每一跳都掛
      const fMult = mult * (tgt ? thirdSkillFactor(sk, lv, tgt, MONSTERS[tgt.defId]) : 1);
      const mark = sk.markSec ? { key: sk.markKey || 'earthshakerUntil', sec: lvArr(sk.markSec, lv) } : null;
      state.activeFieldEffects.push({ kind: 'aoe_holydmg', fxSkillId: sk.id, name: sk.name, mult: fMult, element: skElement || 'holy', stunChance, stunSec, ailment: sk.fieldAilment || 'stun', tickIntervalSec: tickSec, nextTickAt: gameNow(), endsAt: gameNow() + (dur + (sk.meteor ? 1 : 0)) * 1000,   // 隕石看顆數結束，多留 1 秒避免心跳誤差少一顆
        meteors: sk.meteor ? dur : null, hits: sk.meteor ? skillVisHits(sk, lv) : 1,
        center, radius: sk.fieldRadius || 0, knockback: row ? castLv(row.knockback, lv) || 0 : 0, mark });
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動！`);
      break;
    }
    /* 場地技（工作 4）：放在最近那隻怪的方向上，判定見 tickGroundUnits／tickMonsterMovement */
    case 'ground_wall': {
      const tgt = _castGround || pickGroundTarget();   // 手操指定的落點優先
      if (!tgt) break;
      const w = _castGround ? Math.max(1, tgt.d) : tgt.d <= 1.5 ? Math.max(1, tgt.d) : Math.min(3, tgt.d - 0.5);
      const row = skillCastRow(sk.id);
      const wall = { kind: 'wall', skillId: sk.id, name: sk.name, d: w, a: tgt.a || 0,
        cells: sk.wallCells || 3, half: Math.min(Math.PI, (sk.wallCells || 3) / 2 / w), hits: lvArr(sk.wallHits, lv) || (lv + 2),
        mult, element: skElement, magic: true, endsAt: gameNow() + (row ? castLv(row.duration, lv) : 5000) };
      if (!state.groundUnits) state.groundUnits = [];
      state.groundUnits.push(wall);
      // 站在牆上的怪立刻吃一下、被擊退
      for (const m of state.monsters.slice()) {
        if (wall.hits > 0 && m.hp > 0 && Number.isFinite(m.d) && Math.abs(m.d - w) <= 0.5 && wallCovers(wall, m)) hitByWall(m, wall);
      }
      logMsg(`🔥 「${sk.name}」Lv${lv}：在 ${w.toFixed(1)} 格處立起火牆（可擋 ${wall.hits} 次）`);
      break;
    }
    case 'ground_trap': {
      const tgt = _castGround || pickGroundTarget();
      if (!tgt) break;
      const row = skillCastRow(sk.id);
      const range = row ? Math.abs(castLv(row.range, lv)) || 3 : 3;
      // 放在怪的來路上；已經貼身就直接放在牠腳下；手操指定就放那裡
      const d = _castGround ? Math.min(range, tgt.d) : tgt.d <= 1.2 ? tgt.d : Math.max(1, Math.min(range, tgt.d - 1));
      if (!state.groundUnits) state.groundUnits = [];
      state.groundUnits.push({ kind: 'trap', skillId: sk.id, name: sk.name, d, a: tgt.a || 0,
        misc: !!sk.misc, lv, flatAtk: sk.id === 'ht_freezingtrap' ? 40 * skillLv('ra_researchtrap') : 0,   // 霜凍陷阱：陷阱研究每級 ATK +40
        effect: sk.trapEffect, radius: row ? castLv(row.splash, lv) || 0 : 0,
        mult, element: skElement, magic: !!sk.trapMagic, ignoreDef: !!sk.ignoreDef, hits: lvArr(sk.trapHits, lv) || 1,
        stunSec: lvArr(sk.stunSec, lv) || 0, ailSec: lvArr(sk.ailSec, lv) || 0, rootSec: lvArr(sk.rootSec, lv) || 0,
        knockback: row ? castLv(row.knockback, lv) || 0 : 0,
        endsAt: gameNow() + (row ? castLv(row.duration, lv) || 60000 : 60000) });
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, sk.costQty || 1, 0) : null;
      logMsg(`🕳️ 「${sk.name}」Lv${lv}：放在 ${d.toFixed(1)} 格處${paid ? `（消耗${paid.label}）` : ''}`);
      break;
    }
    case 'ground_zone': {
      const tgt = _castGround || pickGroundTarget();
      if (!tgt) break;
      const row = skillCastRow(sk.id);
      if (!state.groundUnits) state.groundUnits = [];
      const poisonMult = lvArr(sk.poisonMult, lv) || 0;
      state.groundUnits.push({ kind: 'zone', skillId: sk.id, name: sk.name, d: tgt.d, a: tgt.a || 0,
        radius: sk.zoneRadius || 2, slow: (lvArr(sk.slowPct, lv) || 0) / 100, poisonMult, statCut: lvArr(sk.statCut, lv) || 0,
        endsAt: gameNow() + (row ? castLv(row.duration, lv) : 5000) });
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, sk.costQty || 1, 0) : null;
      logMsg(poisonMult ? `☠️ 「${sk.name}」Lv${lv}：${(tgt.d).toFixed(1)} 格處散出毒霧${paid ? `（消耗${paid.label}）` : ''}`
        : `🟫 「${sk.name}」Lv${lv}：${(tgt.d).toFixed(1)} 格處的地面變成泥沼`);
      break;
    }
    case 'ground_icewall': {
      const tgt = _castGround || pickGroundTarget();
      if (!tgt) break;
      const d = _castGround ? Math.max(1, Math.min(9, tgt.d)) : Math.max(1, Math.min(9, tgt.d - 1));
      if (!state.groundUnits) state.groundUnits = [];
      const hp = lvArr(sk.iceHp, lv) || 400;
      state.groundUnits.push({ kind: 'ice', uid: gameNow() + rng(), skillId: sk.id, name: sk.name, d, a: tgt.a || 0,
        cells: 5, half: Math.min(Math.PI, 5 / 2 / d), hp, maxHp: hp, meltAt: gameNow(), endsAt: Infinity });
      logMsg(`🧊 「${sk.name}」Lv${lv}：在 ${d.toFixed(1)} 格處立起冰牆（耐久 ${hp}）`);
      break;
    }
    case 'buff_fogwall': {
      const dur = lvArr(sk.duration, lv) || 20;
      state.buffs.push({ type: 'fogwall', mult: 1, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🌫️ 「${sk.name}」：全隊籠罩在霧中 ${dur} 秒，遠程普攻傷害 −75%`);
      break;
    }
    case 'multi_dot_stun': {
      if (!state.monsters || state.monsters.length === 0) break;
      const maxTargets = Array.isArray(sk.maxTargets) ? sk.maxTargets[lv - 1] : (sk.maxTargets || 1);
      const stunSec = Array.isArray(sk.stunSec) ? sk.stunSec[lv - 1] : (sk.stunSec || 1);
      const tickSec = Array.isArray(sk.tickIntervalSec) ? sk.tickIntervalSec[lv - 1] : (sk.tickIntervalSec || 1);
      const dotDur = Array.isArray(sk.dotDurationSec) ? sk.dotDurationSec[lv - 1] : (sk.dotDurationSec || 1);
      const targets = state.monsters.slice(0, maxTargets);
      const targetIds = targets.map(m => m.id);
      targets.forEach(m => applyStun(m, stunSec, true));
      if (!state.activeFieldEffects) state.activeFieldEffects = [];
      state.activeFieldEffects.push({ kind: 'multi_dot', name: sk.name, mult, element: skElement, targetIds, tickIntervalSec: tickSec, nextTickAt: gameNow() + tickSec * 1000, endsAt: gameNow() + dotDur * 1000 });
      logMsg(`🔥 「${sk.name}」Lv${lv} 發動！${targets.length}隻敵人暈眩了！`);
      break;
    }
    case 'dot': {
      if (!state.monsters || state.monsters.length === 0) break;
      const target = state.monsters[0];
      const def = MONSTERS[target.defId];
      // 命中判定：中毒類技能屬於物理技能
      const dotHitPct = hitChancePctVsMonster(effectiveHitWithBuff(), def, target);
      if (rng() * 100 > dotHitPct) {
        logMsg(`「${sk.name}」被 ${def.name} 閃避了！`);
        floatMissOn(target);
        break;
      }
      const elemMult = getElementMultiplierVsMonster(skElement, def, target);
      const dotEleDmgBonus = cardTargetDmgMult(def, useMag) - 1;
      const dmg = mitigateDamage(skillBaseDamage(useMag, def, elemMult) * mult * (1 + dotEleDmgBonus) * ailDmgTakenMult(target), ...defOf(def, 0.6, false, target));
      noteMonsterDamage(target, dmg);
      target.hp -= dmg;
      logMsg(`☠️ 「${sk.name}」Lv${lv} 造成 ${dmg} 點持續傷害！`);
      if (target.hp <= 0) killMonster(def, target);
      break;
    }
    case 'poison_proc': {
      // 施毒：命中後造成固定傷害（不隨等級變化），另外骰一次中毒機率（依等級），中毒固定3秒不疊加
      if (!state.monsters || state.monsters.length === 0) break;
      const target = state.monsters[0];
      const def = MONSTERS[target.defId];
      if (!skillHits(sk, lv, def, target)) {
        logMsg(`「${sk.name}」被 ${def.name} 閃避了！`);
        floatMissOn(target);
        break;
      }
      const elemMult = getElementMultiplierVsMonster(skElement, def, target);
      const dmg = mitigateDamage((skillBaseDamage(useMag, def, elemMult) * mult + (sk.flatPerLv || 0) * lv) * ailDmgTakenMult(target), ...defOf(def, 1, false, target));
      noteMonsterDamage(target, dmg);
      target.hp -= dmg;
      logMsg(`⚡ 「${sk.name}」Lv${lv} 造成 ${dmg} 點傷害！`);
      if (target.hp <= 0) { killMonster(def, target); break; }
      const procChance = Array.isArray(sk.procChance) ? sk.procChance[lv - 1] : sk.procChance;
      if (rng() * 100 < procChance) {
        applyPoisonDot(target, def, skillBaseDamage(useMag, def, elemMult) * mult * (sk.dotMult || 1));
        logMsg(`☠️ ${def.name} 中毒了！`);
      }
      break;
    }
    case 'heal': {
      let tgt = state._healTarget || state;
      state._healTarget = null;
      if (tgt !== state && (tgt._downed || !(tgt.hp > 0))) tgt = state;   // 詠唱期間倒了就補自己
      const t3 = thirdHealAmount(sk, lv, tgt);   // 點穴-快（engine_third.js）
      const amt = t3 != null ? t3 : (sk.id === 'al_heal' ? healSkillAmount(lv, tgt) : Math.round((state.stats.int + state.baseLevel) * mult * healOutputMult() * healRecvMult(tgt)));
      tgt.hp = Math.min(tgt.maxHp, tgt.hp + amt);
      if (sk.cureTypes && tgt === state) thirdCureSelf(sk);
      if (sk.healParty) thirdHealParty(sk, lv, tgt);   // 燦爛聖光：全隊
      const who = tgt === state ? '' : `${tgt === allyOwnerState() ? '玩家' : (tgt._allyName || '隊友')} `;
      logMsg(`💚 「${sk.name}」Lv${lv} 為${who || '自己'}恢復了 ${amt} 點HP。`);
      if (typeof playHealFx === 'function') playHealFx(sk, tgt);   // 特效播在被補的人身上
      // 綠字飄在被補的人身上（玩家或隊友）。以前另外從訊息抓「恢復了」再飄一次在怪頭上，隊友補玩家會跳兩次（使用者 2026-11-26）
      if (typeof showPlayerFloat === 'function') {
        const prev = _allyActing; _allyActing = tgt === allyOwnerState() ? null : tgt;
        try { showPlayerFloat('+' + amt, 'heal'); } finally { _allyActing = prev; }
      }
      break;
    }
    case 'heal_over_time': {
      const amt = Math.round((state.stats.int + state.baseLevel) * mult * healOutputMult() * healRecvMult());
      state.hp = Math.min(state.maxHp, state.hp + amt);
      logMsg(`💫 「${sk.name}」Lv${lv} 持續恢復HP。`);
      break;
    }
    /* ---- T9：原作者改成被動的增益，還原成官方的主動增益（效果結束、冷卻好就由輔助技能自動補） ---- */
    case 'buff_gate': {
      // 原本的被動效果（passiveStat）只在這個 buff 期間生效，見 recomputeDerived 的 gated
      const dur = lvArr(sk.duration, lv);
      state.buffs.push({ type: 'gate', mult: 1, msRemaining: dur * 1000, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動，持續 ${dur} 秒。`);
      break;
    }
    case 'buff_defender': {
      const dur = lvArr(sk.duration, lv);
      const cut = lvArr(sk.rangedCutPct, lv), slow = lvArr(sk.aspdPenalty, lv) || 0;
      state.buffs.push({ type: 'defender', mult: 1, flatBonus: cut, msRemaining: dur * 1000, skillId: sk.id });
      if (slow) state.buffs.push({ type: 'aspd', mult: 1 - slow / 100, msRemaining: dur * 1000, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`🛡️ 「${sk.name}」Lv${lv}：遠距離物理傷害 −${cut}%${slow ? `、攻速 −${slow}%` : ''}，持續 ${dur} 秒。`);
      break;
    }
    case 'buff_castcut': {
      const dur = lvArr(sk.duration, lv), v = lvArr(sk.castCutPct, lv);
      state.buffs.push({ type: 'castcut', mult: 1, flatBonus: v, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`✨ 「${sk.name}」Lv${lv}：變動詠唱 −${v}%，持續 ${dur} 秒。`);
      break;
    }
    case 'buff_memorize': {
      state.buffs = state.buffs.filter(b => b.type !== 'memorize');
      state.buffs.push({ type: 'memorize', mult: 1, charges: sk.charges || 5, msRemaining: (lvArr(sk.duration, lv) || 600) * 1000, skillId: sk.id });
      logMsg(`📖 「${sk.name}」：接下來 ${sk.charges || 5} 次詠唱的變動詠唱減半。`);
      break;
    }
    case 'buff_edp': {
      const dur = lvArr(sk.duration, lv), m = lvArr(sk.weaponAtkMult, lv);
      state.buffs.push({ type: 'weaponatk', mult: m, msRemaining: dur * 1000, skillId: sk.id });
      const paid = skillItemCost(sk, lv) ? sagePay(sk.costItems, sk.costQty || 1, 0) : null;
      recomputeDerived(false);
      logMsg(`☠️ 「${sk.name}」Lv${lv}${paid ? `（消耗${paid.label}）` : ''}：裝備 ATK ×${m}，持續 ${dur} 秒。`);
      break;
    }
    case 'buff_spawnspeed': {
      const dur = lvArr(sk.duration, lv), m = lvArr(sk.spawnMult, lv);
      state.buffs.push({ type: 'spawnspeed', mult: m, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🛒 「${sk.name}」：移動速度 +${Math.round((m - 1) * 100)}%（本作換算成生怪加速），持續 ${dur} 秒。`);
      break;
    }
    case 'buff_energycoat': {
      const dur = lvArr(sk.duration, lv);
      state.buffs.push({ type: 'energycoat', mult: 1, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🔷 「${sk.name}」：受到傷害時依 SP 減傷 6~30%，持續 ${dur} 秒。`);
      break;
    }
    /* 神威祈福（T5，SC_IMPOSITIO）：武器 ATK／MATK 各 +5×lv，固定值 */
    case 'buff_impositio': {
      const dur = lvArr(sk.duration, lv);
      const v = lvArr(sk.watkFlat, lv) || 5 * lv;
      state.buffs.push({ type: 'atkflat', mult: 1, flatBonus: v, msRemaining: dur * 1000, skillId: sk.id });
      state.buffs.push({ type: 'matk', mult: 1, flatBonus: v, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`💪 「${sk.name}」Lv${lv} 發動，ATK／MATK +${v}！`);
      recomputeDerived(false);
      break;
    }
    /* 霸體（T5，SC_ENDURE）：MDEF +lv。官方另有受擊不硬直，本作玩家沒有受擊硬直 */
    case 'buff_endure': {
      const dur = lvArr(sk.duration, lv);
      state.buffs.push({ type: 'mdefflat', mult: 1, flatBonus: lv, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🛡️ 「${sk.name}」Lv${lv} 發動，MDEF +${lv}！`);
      recomputeDerived(false);
      break;
    }
    case 'buff_def': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'def', mult, msRemaining: dur * 1000 });
      logMsg(`🛡️ 「${sk.name}」Lv${lv} 發動，防禦力上升！`);
      break;
    }
    // 三轉（js/engine_third.js）：一次推多個 buff／特殊招式
    case 'buff_list': thirdBuffList(sk, lv); break;
    case 'third_special': if (THIRD_SPECIAL[sk.id]) THIRD_SPECIAL[sk.id](sk, lv); break;
    case 'buff_atk': {
      let dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      // 武器保有：凶砍持續時間+10%
      if (sk.id === 'bs_overthrust' && state.hiltBindingDurationBonus) dur *= (1 + state.hiltBindingDurationBonus);
      state.buffs.push({ type: 'atk', mult, msRemaining: dur * 1000, skillId: sk.id });
      /* `defMult`：官方有一批攻擊 buff 是「以防禦換攻擊」（集中攻擊 ATK+5~25%／DEF−5~25%）。
         代價跟效果推同一個持續時間，不然玩家可以只留好處。 */
      // 集中攻擊另加 HIT（台服 +10×lv）
      if (sk.hitFlat) state.buffs.push({ type: 'hit', mult: 1, flatBonus: lvArr(sk.hitFlat, lv), msRemaining: dur * 1000, skillId: sk.id });
      if (sk.defMult) {
        const dm = Array.isArray(sk.defMult) ? sk.defMult[lv - 1] : sk.defMult;
        state.buffs.push({ type: 'def', mult: dm, msRemaining: dur * 1000, skillId: sk.id });
        logMsg(`💪 「${sk.name}」Lv${lv} 發動，攻擊力上升、防禦力下降！`);
      } else {
        logMsg(`💪 「${sk.name}」Lv${lv} 發動，攻擊力上升！`);
      }
      recomputeDerived(false);
      break;
    }
    /* 野蠻凶砍（#60）：自身強化，期間普攻機率削弱目標。

       官方效果有兩半：打玩家時破壞武器／鎧甲、打怪物時降其物攻／物防。
       **前一半本作永久 N/A**（裝備不會損壞，#17 早就正式廢除過這一類），
       所以只做後一半，機率直接沿用官方那兩欄（武器損壞→降物攻、鎧甲損壞→降物防）。 */
    case 'buff_meltdown': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({
        type: 'meltdown', mult: 1, msRemaining: dur * 1000, skillId: sk.id,
        atkChance: Array.isArray(sk.atkBreakChance) ? sk.atkBreakChance[lv - 1] : (sk.atkBreakChance || 0),
        defChance: Array.isArray(sk.defBreakChance) ? sk.defBreakChance[lv - 1] : (sk.defBreakChance || 0),
        debuffMult: sk.debuffMult || 0.8,
        debuffSec: sk.debuffSec || 10,
      });
      logMsg(`🔥 「${sk.name}」Lv${lv} 發動！攻擊會削弱敵人的攻防，持續 ${dur} 秒。`);
      break;
    }
    /* 風之步（#61）：官方是自身與隊友的移速 +2~20%、FLEE +1~5。

       本作沒有移動也沒有隊友，移速那一半照既定慣例改成**生怪加速**——
       騎乘術、月夜貓卡片、手推車加速走的都是這個維度，這是第四個。
       生怪間隔有 100ms 下限，疊到底會撞地板，那是刻意的。 */
    case 'buff_windwalk': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const flee = Array.isArray(sk.fleeFlat) ? sk.fleeFlat[lv - 1] : (sk.fleeFlat || 0);
      state.buffs.push({ type: 'spawnspeed', mult, msRemaining: dur * 1000, skillId: sk.id });
      state.buffs.push({ type: 'flee', mult: 1, flatBonus: flee, msRemaining: dur * 1000, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`🌬️ 「${sk.name}」Lv${lv} 發動！生怪速度提升、迴避 +${flee}，持續 ${dur} 秒。`);
      break;
    }
    /* 神聖殿堂（#64）：聖屬性魔法傷害 +3~15%、對暗／不死屬性目標的物理傷害 +5~25%。
       兩半各推一個 buff：前者走 #59 的 `eledmg_<屬性>`，後者走新開的 `targetele`
       （消費端合進 `cardTargetDmgMult()`，八個物理傷害路徑一次接滿）。 */
    case 'buff_basilica': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const ms = dur * 1000;
      const phys = Array.isArray(sk.physPct) ? sk.physPct[lv - 1] : (sk.physPct || 0);
      state.buffs.push({ type: 'eledmg_holy', mult, msRemaining: ms, skillId: sk.id });
      state.buffs.push({ type: 'targetele', mult: 1,
        elements: sk.targetElements || ['shadow', 'undead'],
        races: sk.targetRaces || ['undead'],
        pct: phys, msRemaining: ms, skillId: sk.id });
      logMsg(`⛪ 「${sk.name}」Lv${lv} 發動！聖屬性魔法 +${Math.round((mult - 1) * 100)}%、對暗／不死物理 +${phys}%，持續 ${dur} 秒。`);
      break;
    }
    /* 聖母之祈福（#64）：裝備DEF +50~250（固定值）、受到的治癒恢復量 +2~10%。
       DEF 那筆走 `def` buff 的 flatBonus（debuffedDef 只把它加在硬防上）。 */
    case 'buff_assumptio': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const ms = dur * 1000;
      const defFlat = Array.isArray(sk.defFlat) ? sk.defFlat[lv - 1] : (sk.defFlat || 0);
      state.buffs.push({ type: 'def', mult: 1, flatBonus: defFlat, msRemaining: ms, skillId: sk.id });
      state.buffs.push({ type: 'healrecv', mult, msRemaining: ms, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`😇 「${sk.name}」Lv${lv} 發動！防禦 +${defFlat}、受到的治癒 +${Math.round((mult - 1) * 100)}%，持續 ${dur} 秒。`);
      break;
    }
    /* 魔力增幅（#63）：MATK +5~50%，持續 60 秒。
       消費端跟卡片的 `matkPct` 合在同一行（見 recomputeDerived 的註解），
       tickBuffs() 每個 tick 都重算，所以到期會自動還原。 */
    case 'buff_matk': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'matk', mult, msRemaining: dur * 1000, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`🔮 「${sk.name}」Lv${lv} 發動！魔法攻擊 +${Math.round((mult - 1) * 100)}%，持續 ${dur} 秒。`);
      break;
    }
    /* 狙殺瞄準（#61）：官方一個技能同時給四樣東西，所以一次推四個 buff、
       共用同一個 skillId 與持續時間（跟集中攻擊的 defMult 是同一個模式）。 */
    case 'buff_sight': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const ms = dur * 1000;
      const allStat = Array.isArray(sk.allStat) ? sk.allStat[lv - 1] : (sk.allStat || 0);
      const cri = Array.isArray(sk.critFlat) ? sk.critFlat[lv - 1] : (sk.critFlat || 0);
      const hit = Array.isArray(sk.hitFlat) ? sk.hitFlat[lv - 1] : (sk.hitFlat || 0);
      state.buffs.push({ type: 'allstat', mult: 1, flatBonus: allStat, msRemaining: ms, skillId: sk.id });
      state.buffs.push({ type: 'atk', mult, msRemaining: ms, skillId: sk.id });
      state.buffs.push({ type: 'crit', mult: 1, flatBonus: cri, msRemaining: ms, skillId: sk.id });
      state.buffs.push({ type: 'hit', mult: 1, flatBonus: hit, msRemaining: ms, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`🎯 「${sk.name}」Lv${lv} 發動！全素質 +${allStat}、攻擊 +${Math.round((mult - 1) * 100)}%、暴擊 +${cri}、命中 +${hit}，持續 ${dur} 秒。`);
      break;
    }
    /* ---- 詩人／舞孃：演奏・舞蹈與合奏（#68）----

       兩個共通機制：

       **互斥組**（使用者 2026-08-09 指定）：官方每個演奏／舞蹈技能都寫著
       「無法與其它演奏技能效果重疊」。`exclusiveGroup: 'song'` 的技能同時只能開一個，
       `exclusiveGroup: 'ensemble'` 的合奏也只能開一個，但**兩組之間互不排斥**——
       所以可以「一個專用技 + 一個合奏」同時掛著。

       **合奏單人減半**：官方合奏要 9×9 內有一個異性的詩舞系隊員。
       單人放得出來但效果減半（`soloMult`）；隊上（同地圖、沒倒地）有異性的
       詩舞系（詩人／舞孃／小丑／吉普賽／宮廷樂師／浪姬舞者）就是完整效果。
       以前的構想是「兩人各放一次、兩份半效果疊起來」，但同組互斥會把前一份撤掉，
       實際永遠只有一半——所以改成直接看搭檔在不在。 */
    case 'buff_song':
    case 'buff_ensemble': {
      const partner = sk.type === 'buff_ensemble' ? ensemblePartnerName() : null;
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const ms = dur * 1000;
      const grp = sk.exclusiveGroup || (sk.type === 'buff_ensemble' ? 'ensemble' : 'song');
      // 同一組的舊 buff 先撤掉（官方：無法與其它演奏／合奏技能重疊）
      const dropped = state.buffs.filter(b => b.exclusiveGroup === grp);
      if (dropped.length) {
        state.buffs = state.buffs.filter(b => b.exclusiveGroup !== grp);
        const oldName = (SKILLS[dropped[0].skillId] || {}).name || '';
        if (oldName && dropped[0].skillId !== sk.id) logMsg(`🎵 停下了「${oldName}」，換上新的曲子。`);
      }
      // 合奏單人只有一半效果
      const k = (sk.type === 'buff_ensemble' && !partner) ? (sk.soloMult || 0.5) : 1;
      const at = (f, d) => {
        const raw = Array.isArray(sk[f]) ? sk[f][lv - 1] : (sk[f] != null ? sk[f] : d);
        return raw == null ? null : raw * k;
      };
      // ensemble：狀態欄提示寫「單人合奏・減半」或「雙人合奏・完整」
      const ens = sk.type === 'buff_ensemble' ? (partner ? 'duo' : 'solo') : undefined;
      const push = (type, opts) => state.buffs.push(
        Object.assign({ type, mult: 1, msRemaining: ms, skillId: sk.id, exclusiveGroup: grp, ensemble: ens }, opts));

      const bits = [];
      const flat = [
        ['fleeFlat', 'flee', '迴避 +'], ['perfectDodgeFlat', 'perfectdodge', '完全迴避 +'],
        ['hitFlat', 'hit', '命中 +'], ['critFlat', 'crit', '暴擊 +'],
        ['critDmgPct', 'critdmg', '暴擊傷害 +%'], ['maxHpPct', 'maxhppct', '最大HP +%'],
        ['maxSpPct', 'maxsppct', '最大SP +%'], ['skillCdPct', 'skillcd', '技能冷卻 −%'],
        // 布萊奇之詩（T5，SC_POEMBRAGI）：變動詠唱 −2×lv%、後延遲 −3×lv%
        ['castCutPct', 'castcut', '變動詠唱 −%'], ['acdCutPct', 'acdcut', '技能後延遲 −%'],
        ['expPct', 'exp', '經驗值 +%'], ['atkFlat', 'atkflat', 'ATK +'],
        ['defFlat', 'defflat', 'DEF +'],
      ];
      flat.forEach(([f, type, label]) => {
        const v = at(f);
        if (v == null || v === 0) return;
        push(type, { flatBonus: v });
        bits.push(label.replace('+%', '+' + Math.round(v * 10) / 10 + '%')
          .replace('−%', '−' + Math.round(v * 10) / 10 + '%')
          .replace(/\+$/, '+' + Math.round(v * 10) / 10));
      });
      // SP 消耗是負向的，資料寫正數，這裡轉成負值推進去
      const spCut = at('spCostCutPct');
      if (spCut) { push('spcost', { flatBonus: -spCut }); bits.push(`技能SP消耗 −${Math.round(spCut * 10) / 10}%`); }
      // 攻速是倍率制
      const aspdPct = at('aspdPct');
      if (aspdPct) { push('aspd', { mult: 1 + aspdPct / 100 }); bits.push(`攻速 +${Math.round(aspdPct * 10) / 10}%`); }
      // 受到的治癒恢復量
      const healPct = at('healRecvPct');
      if (healPct) { push('healrecv', { mult: 1 + healPct / 100 }); bits.push(`治癒恢復量 +${Math.round(healPct * 10) / 10}%`); }
      // 四屬性耐性與異常狀態抗性（不死神齊格弗里德）
      const eleR = at('eleResistPct');
      if (eleR) { push('songelereduce', { flatBonus: eleR }); bits.push(`地水火風耐性 +${Math.round(eleR * 10) / 10}%`); }
      const ailR = at('ailResistPct');
      if (ailR) { push('songailresist', { flatBonus: ailR }); bits.push(`異常狀態抗性 +${Math.round(ailR * 10) / 10}%`); }
      // 魔力礦石消耗（觸媒之所）：單人版做成「機率不消耗」，減半才有意義
      const gem = at('gemFreeChance');
      if (gem) { push('gemfree', { flatBonus: gem }); bits.push(`魔力礦石 ${Math.round(gem)}% 機率不消耗`); }

      state.lastSongSkillId = sk.id;   // 安可要用
      recomputeDerived(false);
      const half = sk.type !== 'buff_ensemble' ? ''
        : partner ? `（與${partner}合奏，完整效果）` : '（單人合奏，效果減半）';
      logMsg(`🎶 「${sk.name}」Lv${lv}${half}：${bits.join('、') || '演奏中'}，持續 ${dur} 秒。`);
      break;
    }
    /* 安可：重放上一個演奏／舞蹈技能，只花一半 SP。
       SP 在上面就已經按本技能的 spCost 扣過了，這裡再補扣目標技能的一半。 */
    case 'encore': {
      const lastId = state.lastSongSkillId;
      const last = lastId ? SKILLS[lastId] : null;
      if (!last) { logMsg('⚠️ 還沒有演奏過任何曲子，安可沒有東西可以重放。'); break; }
      const lastLv = skillLv(lastId) || 1;
      const half = Math.floor(skillSpCost(last, lastLv) / 2);
      state.sp -= half;
      logMsg(`🎤 安可！再一次「${last.name}」（半價 ${half} SP）。`);
      // 官方：重放的曲子照走自己的詠唱與冷卻（冷卻中由上面的 encoreBlocked 擋下）
      const songCt = skillCastTimeMs(last, lastLv);
      if (!(songCt > 0 && beginCast(last, lastLv, songCt, { free: true, forceLv: lastLv }))) castSkill(lastId, { free: true, forceLv: lastLv });
      state.cooldowns[lastId] = skillCooldownMs(last, lastLv);
      break;
    }
    /* 勿忘我：官方只對敵方玩家有效，本作改成對怪物的攻速減益。
       跟野蠻凶砍的 debuffAtk 同一種寫法（值掛在怪物實體上、附到期時間）。 */
    case 'debuff_aspd_aoe': {
      if (!state.monsters || !state.monsters.length) break;
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const cut = Array.isArray(sk.aspdCutPct) ? sk.aspdCutPct[lv - 1] : sk.aspdCutPct;
      const grp = 'song';
      state.buffs = state.buffs.filter(b => b.exclusiveGroup !== grp);
      state.buffs.push({ type: 'dontforgetme', mult: 1, flatBonus: cut, msRemaining: dur * 1000, skillId: sk.id, exclusiveGroup: grp });
      state.monsters.forEach(mon => {
        mon.debuffAspd = Math.max(0.1, 1 - cut / 100);
        mon.debuffAspdEnd = gameNow() + dur * 1000;
      });
      state.lastSongSkillId = sk.id;
      logMsg(`🎶 「${sk.name}」Lv${lv}：場上敵人的攻擊速度 −${cut}%，持續 ${dur} 秒。`);
      break;
    }
    /* ---- 十字軍三個 buff（#66）---- */
    /* 反射盾：反射比率合進 applyPlayerReflect()，跟卡片的 reflectPct 相加。
       用 flatBonus 存百分比（跟 block 那個 buff 同一種寫法）。 */
    case 'buff_reflect': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const pct = Array.isArray(sk.reflectPct) ? sk.reflectPct[lv - 1] : sk.reflectPct;
      state.buffs.push({ type: 'reflect', mult: 1, flatBonus: pct, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🛡️ 「${sk.name}」Lv${lv} 發動！受到的近距離物理傷害反射 ${pct}%，持續 ${dur} 秒。`);
      break;
    }
    /* 神祐之光：聖屬性與惡魔種族減傷。數值存在 buff 上，
       recomputeDerived() 會把它併進 cardEleDmgReduce / cardRaceDmgReduce，
       所以八個消費點一次接滿——這裡只負責推 buff 並觸發一次重算。 */
    case 'buff_providence': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const pct = Array.isArray(sk.reducePct) ? sk.reducePct[lv - 1] : sk.reducePct;
      state.buffs.push({ type: 'providence', mult: 1, reducePct: pct, msRemaining: dur * 1000, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`✝️ 「${sk.name}」Lv${lv} 發動！受到的聖屬性與惡魔種族傷害 −${pct}%，持續 ${dur} 秒。`);
      break;
    }
    // 長矛加速術：攻速 + 暴擊 + 迴避三份，全部走既有的 buff 型別
    case 'buff_spearquicken': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const ms = dur * 1000;
      const cri = Array.isArray(sk.critFlat) ? sk.critFlat[lv - 1] : (sk.critFlat || 0);
      const fle = Array.isArray(sk.fleeFlat) ? sk.fleeFlat[lv - 1] : (sk.fleeFlat || 0);
      state.buffs.push({ type: 'aspd', mult, msRemaining: ms, skillId: sk.id });
      if (sk.delayCutPct) state.buffs.push({ type: 'aspddelay', mult: 1, flatBonus: lvArr(sk.delayCutPct, lv), msRemaining: ms, skillId: sk.id });
      state.buffs.push({ type: 'crit', mult: 1, flatBonus: cri, msRemaining: ms, skillId: sk.id });
      state.buffs.push({ type: 'flee', mult: 1, flatBonus: fle, msRemaining: ms, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`🔱 「${sk.name}」Lv${lv} 發動！攻速 +${Math.round((mult - 1) * 100)}%、暴擊 +${cri}、迴避 +${fle}，持續 ${dur} 秒。`);
      break;
    }
    /* 靈氣劍（#58）：每次攻擊與施放技能都附加固定傷害且無視防禦。
       使用者 2026-08-22 指定：固定傷害＝玩家等級 × perLevel[lv]。
       存成 `auraflat` 型的 buff，recomputeDerived 會收斂成 state.auraBladeFlat，
       實際加在 raceFlatBonus()——那是防禦之後才加的那一項。 */
    case 'buff_auraflat': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const perLv = Array.isArray(sk.perLevel) ? sk.perLevel[lv - 1] : (sk.perLevel || 0);
      const flat = Math.round((state.baseLevel || 1) * perLv);
      state.buffs.push({ type: 'auraflat', mult: 1, flatBonus: flat, msRemaining: dur * 1000, skillId: sk.id });
      recomputeDerived(false);
      logMsg(`✨ 「${sk.name}」Lv${lv} 發動，攻擊與技能附加 ${flat} 點（等級${state.baseLevel}×${perLv}）無視防禦的傷害，持續 ${dur} 秒！`);
      break;
    }
    case 'buff_aspd': {
      let dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      // 武器保有：速度激發持續時間+10%
      if (sk.id === 'bs_adrenaline' && state.hiltBindingDurationBonus) dur *= (1 + state.hiltBindingDurationBonus);
      state.buffs.push({ type: 'aspd', mult, msRemaining: dur * 1000 });
      // 另外的「攻擊後延遲 −N%」：跟裝備的攻速 % 同一層（台服說明：雙手劍加速、速度激發）
      if (sk.delayCutPct) state.buffs.push({ type: 'aspddelay', mult: 1, flatBonus: lvArr(sk.delayCutPct, lv), msRemaining: dur * 1000, skillId: sk.id });
      // 雙手劍加速額外加成：暴擊率+命中
      if (sk.bonusCrit) {
        const critBonus = Array.isArray(sk.bonusCrit) ? sk.bonusCrit[lv - 1] : sk.bonusCrit;
        state.buffs.push({ type: 'crit', mult: 1, flatBonus: critBonus, msRemaining: dur * 1000 });
      }
      if (sk.bonusHit) {
        const hitBonus = Array.isArray(sk.bonusHit) ? sk.bonusHit[lv - 1] : sk.bonusHit;
        state.buffs.push({ type: 'hit', mult: 1, flatBonus: hitBonus, msRemaining: dur * 1000 });
      }
      // 加速術：附加AGI固定加成
      if (sk.agiFlatBonus) {
        const agiBonus = Array.isArray(sk.agiFlatBonus) ? sk.agiFlatBonus[lv - 1] : sk.agiFlatBonus;
        state.buffs.push({ type: 'agiflat', mult: 1, flatBonus: agiBonus, msRemaining: dur * 1000, skillId: sk.id });
      }
      /* 加速術的移速 +25%（官方固定值）：照慣例換成生怪加速（使用者 2026-12-21） */
      if (sk.spawnMult) state.buffs.push({ type: 'spawnspeed', mult: lvArr(sk.spawnMult, lv), msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`💨 「${sk.name}」Lv${lv} 發動，攻速上升！`);
      break;
    }
    case 'buff_maxroll': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'maxroll', mult: 1, msRemaining: dur * 1000 });
      logMsg(`⚒️ 「${sk.name}」Lv${lv} 發動，武器傷害浮動值最大化！`);
      break;
    }
    case 'damage_multihit': {
      /* 怪物互擊（rAthena，使用者 2026-12-12 指定照 rAthena）：目標與周圍每隻都吃「每段倍率 × 段數」。
         段數 2；拿雙手劍且敵人 2 隻以上 3 段、4 隻以上 4 段。總傷害算一次，飄字平均拆段。
         範圍：目標為中心 5×5（SplashArea 2）；以前沒檢查，全場都打到（使用者 2026-12-18）。段數也只數範圍內的怪。 */
      if (!state.monsters || state.monsters.length === 0) break;
      const target = state.monsters[0];
      const def = MONSTERS[target.defId];
      // 命中判定：整招視為一次判定
      if (!skillHits(sk, lv, def, target)) {
        logMsg(`「${sk.name}」被 ${def.name} 閃避了！`);
        floatMissOn(target);
        break;
      }
      const two = aspdCategoryOf(getEquipBaseItemId('weapon')) === 'sword2';
      const area = skillAoeArea(sk, lv);
      const victims = state.monsters.filter(m => m === target || !area || inAoeArea(area, m));
      const nMon = victims.length;
      const hits = two && nMon >= 4 ? 4 : (two && nMon >= 2 ? 3 : skillVisHits(sk, lv));
      logMsg(`💥 「${sk.name}」Lv${lv} 打 ${hits} 段！`);
      const hitIds = [];
      for (let i = victims.length - 1; i >= 0; i--) {
        const mon = victims[i];
        const monDef = MONSTERS[mon.defId];
        const monElemMult = getElementMultiplierVsMonster(skElement, monDef, mon);
        const monEleDmgBonus = cardTargetDmgMult(monDef, useMag) - 1;
        const dmg = mitigateDamage(skillBaseDamage(useMag, monDef, monElemMult) * mult * hits * (1 + monEleDmgBonus) * ailDmgTakenMult(mon), ...defOf(monDef, 1, false, mon)) + raceFlatBonus(monDef);
        noteMonsterDamage(mon, dmg);
        mon.hp -= dmg;
        hitIds.push(mon.id);
        pushCombatLog(`  → 對 ${monDef.name} 造成 ${dmg} 點傷害！`);
        if (typeof showSkillHitNumbers === 'function') showSkillHitNumbers(mon.id, dmg, hits, null, false);
        else if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '-' + dmg, 'normal');
        if (mon.hp <= 0) killMonster(monDef, mon);
      }
      // 擊退（T9，rAthena Knockback；怪物互擊）：打到的怪往後推
      applyKnockback(sk, lv, state.monsters.filter(m => hitIds.includes(m.id)));
      break;
    }
    case 'damage_multi': {
      // 連刺攻擊：依體型多段
      if (!state.monsters || state.monsters.length === 0) break;
      const target = state.monsters[0];
      const def = MONSTERS[target.defId];
      // 命中判定：整招視為一次判定
      if (!skillHits(sk, lv, def, target)) {
        logMsg(`「${sk.name}」被 ${def.name} 閃避了！`);
        floatMissOn(target);
        break;
      }
      const elemMult = getElementMultiplierVsMonster(skElement, def, target);
      const multiEleDmgBonus = cardTargetDmgMult(def, useMag) - 1;
      const hits = Array.isArray(sk.hits) ? sk.hits[lv - 1] : (sk.hits || 1);
      let totalDmg = 0;
      let landed = 0;
      for (let i = 0; i < hits; i++) {
        const dmg = mitigateDamage(skillBaseDamage(useMag, def, elemMult) * mult * (1 + multiEleDmgBonus) * ailDmgTakenMult(target), ...defOf(def, 1, false, target)) + raceFlatBonus(def);
        totalDmg += dmg;
        landed++;
        noteMonsterDamage(target, dmg);
        target.hp -= dmg;
        if (typeof showDamageFloatAt === 'function') showDamageFloatAt(target.id, '-' + dmg, 'normal');
        // 怪倒下也打完全部段數（RO：二連矢 100＋100 打 50 血也顯示 200）
      }
      if (landed >= 2 && typeof showComboTotal === 'function') showComboTotal(target.id, totalDmg);
      logMsg(`⚡ 「${sk.name}」Lv${lv} 造成 ${hits} 段攻擊，共 ${totalDmg} 點傷害！`);
      if (target.hp <= 0) killMonster(def, target);
      break;
    }
    case 'special_charge': {
      // 衝鋒攻擊：普攻一下 + 立即生成新怪
      if (!state.monsters || state.monsters.length === 0) break;
      const target = state.monsters[0];
      const def = MONSTERS[target.defId];
      // 命中判定：miss 時不造成傷害，但衝鋒生怪效果仍然發動
      if (skillHits(sk, lv, def, target)) {
        const elemMult = getElementMultiplierVsMonster(skElement, def, target);
        const scEleDmgBonus = cardTargetDmgMult(def, useMag) - 1;
        const dmg = mitigateDamage(skillBaseDamage(useMag, def, elemMult) * mult * (1 + scEleDmgBonus) * ailDmgTakenMult(target), ...defOf(def, 1, false, target));
        noteMonsterDamage(target, dmg);
        target.hp -= dmg;
        logMsg(`⚡ 「${sk.name}」Lv${lv} 造成 ${dmg} 點傷害！`);
        if (target.hp <= 0) killMonster(def, target);
      } else {
        logMsg(`「${sk.name}」被 ${def.name} 閃避了！`);
        floatMissOn(target);
      }
      // 立即生成新怪（不取代現有怪物）
      if (state.monsters && state.monsters.length < 5) {
        spawnExtraMonster();
        logMsg(`🐎 衝鋒攻擊生成了一隻新怪物！（場上 ${state.monsters.length}/5）`);
      }
      break;
    }
    case 'buff_flee': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'flee', mult, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🌫️ 「${sk.name}」Lv${lv} 發動，迴避上升！`);
      break;
    }
    case 'buff_poison': {
      // 塗毒：武器沾毒，生效期間攻擊有機率使敵人中毒（實際觸發在 playerAttack()）
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'poison', mult: 1, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`☠️ 「${sk.name}」Lv${lv} 發動，武器沾上了毒！`);
      break;
    }
    case 'buff_statpct': {
      // 心神凝聚：DEX/AGI 百分比加成（實際套用在 recomputeDerived()）
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'statpct', mult, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`🎯 「${sk.name}」Lv${lv} 發動，DEX/AGI提升 ${Math.round(mult * 100)}%！`);
      recomputeDerived(false);
      break;
    }
    case 'buff_flatstat': {
      // 大聲吶喊：STR/ATK 固定加成（實際套用在 recomputeDerived()），隊伍效果暫不支援
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const strBonus = Array.isArray(sk.strBonus) ? sk.strBonus[lv - 1] : (sk.strBonus || 0);
      const flatBonus = mult; // mult 存的是 ATK 固定加成
      state.buffs.push({ type: 'flatstat', mult: 1, strBonus, flatBonus, msRemaining: dur * 1000, skillId: sk.id });
      logMsg(`📢 「${sk.name}」Lv${lv} 發動，STR+${strBonus}、ATK+${flatBonus}！`);
      recomputeDerived(false);
      break;
    }
    case 'buff_gold': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'gold', mult, msRemaining: dur * 1000 });
      logMsg(`💰 「${sk.name}」Lv${lv} 發動，掉錢增加！`);
      break;
    }
    case 'buff_crit': {
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      state.buffs.push({ type: 'crit', mult, msRemaining: dur * 1000 });
      logMsg(`🎯 「${sk.name}」Lv${lv} 發動，暴擊率上升！`);
      break;
    }
    case 'debuff_def': {
      if (!state.monsters || state.monsters.length === 0) break;
      const target = state.monsters[0];
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      target.debuffDef = mult;
      target.debuffDefEnd = gameNow() + dur * 1000;
      logMsg(`🔥 「${sk.name}」Lv${lv} 發動，敵人防禦下降！`);
      break;
    }
    // 永遠的混沌（#68）：全體版的防禦下降。跟上面共用 mon.debuffDef，只是打全場
    case 'debuff_def_aoe': {
      if (!state.monsters || state.monsters.length === 0) break;
      const dur = Array.isArray(sk.duration) ? sk.duration[lv - 1] : sk.duration;
      const until = gameNow() + dur * 1000;
      // 永遠的混沌：有搭檔時照官方防禦歸零
      const dm = (sk.duoMult && ensemblePartnerName()) ? lvArr(sk.duoMult, lv) : mult;
      state.monsters.forEach(mon => { mon.debuffDef = dm; mon.debuffDefEnd = until; });
      state.lastSongSkillId = sk.id;
      logMsg(`🎶 「${sk.name}」Lv${lv} 發動！場上敵人的防禦力 −${Math.round((1 - dm) * 100)}%，持續 ${dur} 秒。`);
      break;
    }
  }
  // 新推的 buff 一律掛上來源技能；同一個技能重放時先清掉自己的舊 buff，避免連點疊加
  {
    const fresh = state.buffs.filter(b => !buffsBefore.has(b));
    if (fresh.length) {
      fresh.forEach(b => { if (!b.skillId) b.skillId = sk.id; });
      // 只丟掉「施放前就在、而且也是這個技能推的」那些，順序原封不動
      state.buffs = state.buffs.filter(b => !(buffsBefore.has(b) && b.skillId === sk.id));
    }
    // 祭司那批「全體」輔助技（#95）：同一份 buff／護盾複製一份到每位隊友身上
    if (sk.party) {
      shareBuffsWithAllies(fresh, (state.shields || []).filter(sh => !shieldsBefore.has(sh)), sk);
    }
  }
  /* 雙倍投擲（#76）：整招都結算完了才複製，不然複製出來的那一發會插在
     傷害與擊殺判定中間。放在 saveGame 之前，複製那一發自己也會存一次。 */
  tryDoubleCast(sk, lv);
  thirdSkillAfter(sk, lv);
  /* 元素之劍那類的「魔法連鎖」（on:'chain'）：這招施放成功後觸發下一招。
     放在 saveGame 前面，連鎖那一發自己也會存一次。 */
  tryChainSpells(sk.id, lv);
  saveGame();
  return true;
}

/* 魔法連鎖（元素之劍）：autoSpell 條目寫 `on:'chain', after:'技能id'`，
   當 `after` 那招**成功施放**時按 chance 擲下一次。跟 tryAutoSpells 同一套
   資料格式與觸發管線（state.cardAutoSpells.chain），差別只在觸發點是
   「某招成功施放之後」而不是普攻/受擊。
   連鎖的每一環照陣列順序觸發——同一批裡有兩個 after 相同的條目時，
   先進先出，不會互相插隊。 */
function tryChainSpells(afterSkillId, afterLv) {
  const list = state.cardAutoSpells && state.cardAutoSpells.chain;
  if (!list || !list.length) return;
  const melee = !isBowWeapon(getEquipBaseItemId('weapon'));
  for (const e of list) {
    if (e.after !== afterSkillId) continue;
    if (e.melee && !melee) continue;
    if (rng() * 100 >= e.chance) continue;
    const sk = findSkillAnywhere(e.skill);
    if (!sk) continue;
    const ok = sk.type === 'passive'
      ? applyPassiveSkillOnce(sk, e.lv || 1, 'chain', state.monsters && state.monsters[0])
      : castSkill(e.skill, { free: true, forceLv: e.lv || 1 });
    if (ok) logMsg(`🎴 元素連鎖！${sk.name} Lv${e.lv || 1} 發動！`);
    // 連鎖成功就跳出：一環只接一發，下一環由那一發自己的 tryChainSpells 接手
    break;
  }
}

// 在城鎮安全區休息時，HP/SP每秒都會被townRestore()自動補滿：
// 此時自動施放只對治療/場域/戰鬥才有意義的技能，只會造成無謂消耗，故休息時應跳過。
// 扣 HP 的增益（加速術等）照放：使用者指定城內也要補 buff，扣的血馬上會補回
// 有怪物時不視為「城鎮休息」，允許施放
function wastesResourceInTown(sk, lv) {
  if (!isInTown()) return false;
  if (state.monsters && state.monsters.length > 0) return false;  // 有怪物時不阻擋
  // #72 鍊金術士：火煙瓶投擲／生物調撥／生命體召喚／氣泡蟲召喚／化學保護都是「掛著讓它跑」的輔助
  return ['heal', 'heal_over_time', 'field_heal', 'field_aoe_magic', 'stun_field', 'multi_dot_stun', 'debuff_def', 'debuff',
    'field_phys_aoe', 'alchemy_summon', 'bomb_random', 'buff_chemical',
    // #74 聖殿十字軍：捨命攻擊燒自己的血、聖音每 10 秒扣 HP/SP，兩個在城鎮都是純浪費
    'buff_sacrifice', 'field_gospel', 'hp_convert', 'debuff_web'].includes(sk.type);
}

/* ---------------- 技能分類：自動戰鬥頁面與自動施放的唯一真相來源（#101） ----------------

   以前 ui.js 的自動戰鬥頁面自己抄了一份「攻擊類型」與「輔助類型」白名單，
   引擎這邊又抄了一份。**新職業的技能類型只要沒補進 ui.js 那份，畫面上就整組消失**——
   使用者 2026-08-15 回報「鍊金術士技能都沒出現在自動戰鬥頁面」，
   實際盤點少了 20 種類型：鍊金術士 8 個（火煙瓶投擲／氣泡蟲召喚／生物調撥／
   生命體召喚／化學保護 ×4）、吟遊詩人與舞孃整套歌謠、賢者的屬性附加與元素領域、
   教授、聖殿十字軍、小丑…引擎全部放得出來，只是勾不到。

   所以改成**只維護攻擊那份白名單**，其餘非被動一律算輔助——
   之後新增技能類型會自動出現在頁面上，不會再安靜地消失。 */
/* 傷害場地技（隕石術、暴風雪、崩裂術、十字驅魔、火煙瓶投擲）以前漏在名單外，被歸進輔助清單、不佔格白放（2026-11-12 補上）。
   單體減益照類型算攻擊技；個別技能可寫 autoSlot:'support' 改歸輔助清單（魔法師系全面盤查，使用者 2026-11-12）。 */
const SKILL_ATTACK_TYPES = ['damage', 'magic', 'dot', 'damage_multihit', 'damage_multi',
  'damage_aoe', 'magic_aoe', 'poison_proc', 'bomb_random', 'ground_wall', 'ground_trap', 'ground_zone', 'ground_icewall', 'debuff_single',
  'field_aoe_magic', 'field_phys_aoe', 'third_special'];
/* 場上沒怪就放不出效果的類型。castSkill() 是**先扣 SP／鋅幣再進 switch**，
   氣泡蟲召喚那種「沒怪就 return false」的 case 會白白吃掉 5,000 鋅幣，
   所以擋在自動施放這一層。 */
const SKILL_NEEDS_MONSTER_TYPES = SKILL_ATTACK_TYPES.concat(['debuff_def', 'debuff',
  'debuff_web', 'debuff_aspd_aoe', 'debuff_def_aoe', 'ailment_aoe', 'dispel_aoe',
  'field_phys_aoe', 'field_aoe_magic', 'multi_dot_stun', 'stun_field']);
function isAttackSkill(sk) { return !!sk && sk.autoSlot !== 'support' && SKILL_ATTACK_TYPES.includes(sk.type); }
function isAutoSupportSkill(sk) { return !!sk && sk.type !== 'passive' && sk.type !== 'warp_portal' && !isAttackSkill(sk); }
function skillNeedsMonster(sk) { return !!sk && SKILL_NEEDS_MONSTER_TYPES.includes(sk.type); }

/* 自動戰鬥攻擊技能欄（3d，docs/GAMEPLAY_DIRECTION.md D3）：4 招優先序。
   每格 { skillId, spThreshold（SP 保留 %）, minMobs（場上至少幾隻才放） }，
   由第 1 格往後檢查，第一個條件成立的就放。常駐增益另外走 tryAutoCastSupportSkills，不占欄位。
   舊格式（skillId / skillId2 兩招，隊友設定仍是這種）在這裡轉成同一種格子。 */
const AUTO_SKILL_SLOTS = 4;
function emptyAutoSkillSlot() { return { skillId: null, spThreshold: 30, minMobs: 1 }; }
/* 這格實際施放的等級：格子的 lv（玩家選的，null＝最高）與學到的等級取小（2026-11-16：想放低等級縮短詠唱） */
function autoSlotLv(sl, sk) {
  const lv = sk ? skillLv(sk.id) : 0;
  return lv && sl && sl.lv > 0 ? Math.min(lv, sl.lv) : lv;
}
function autoSkillSlots(cfg) {
  if (!cfg) return [];
  if (Array.isArray(cfg.slots)) return cfg.slots;
  return [
    { skillId: cfg.skillId || null, spThreshold: cfg.spThreshold != null ? cfg.spThreshold : 30, minMobs: 1 },
    { skillId: cfg.skillId2 || null, spThreshold: cfg.spThreshold2 != null ? cfg.spThreshold2 : 50, minMobs: cfg.monsterCount2 || 2 },
  ];
}
function defaultAutoSkillConfig() {
  return { slots: Array.from({ length: AUTO_SKILL_SLOTS }, emptyAutoSkillSlot) };
}
/* 舊存檔：兩招設定轉成 4 格（只在沒有 slots 時轉一次） */
function migrateAutoSkillConfig(cfg) {
  if (!cfg) return defaultAutoSkillConfig();
  if (!Array.isArray(cfg.slots)) {
    const slots = autoSkillSlots(cfg).slice(0, AUTO_SKILL_SLOTS);
    while (slots.length < AUTO_SKILL_SLOTS) slots.push(emptyAutoSkillSlot());
    cfg.slots = slots;
  }
  delete cfg.smartCast;   // 智能施法已移除
  return cfg;
}

/* skipSupport：隊友每拍補放攻擊技時用（輔助仍在 alliesTick 每秒檢查一次，省效能） */
function tryAutoCastSkill(skipSupport) {
  if (warpWaiting()) return;
  if (!state.autoSkillConfig) state.autoSkillConfig = defaultAutoSkillConfig();
  const slots = autoSkillSlots(state.autoSkillConfig).filter(sl => sl && sl.skillId);
  /* 沒設定就什麼都不放（使用者 2026-08-15 指定：選「不使用技能」就真的不要放，不自動撈技能） */
  if (!slots.length) return;
  if (state.casting || gameNow() < (state.acdUntil || 0)) return;
  /* 輔助技能優先：攻擊欄每拍都在搶詠唱／後延遲的空檔，輔助（每秒檢查一次）會一直排不進去，
     祭司就只會放攻擊技、增益永遠補不上。這裡先補需要補的輔助，有放出去（開始詠唱或進後延遲）就讓出這一拍。 */
  if (!skipSupport) tryAutoCastSupportSkills();
  if (state.casting || gameNow() < (state.acdUntil || 0)) return;
  for (const sl of slots) {
    const sk = findSkillForUse(sl.skillId);
    const lv = sk && autoSlotLv(sl, sk);
    if (!lv || !skillReady(sk.id) || !autoSlotReady(sl, sk, lv)) continue;
    const isAttack = skillNeedsMonster(sk);
    if (isAttack && !autoSkillInRange(sk, lv)) continue;
    if (isAttack && state.travel && !isTravelThreat(state.monsters[0])) continue;   // 趕路：被動怪不打
    castSkill(sk.id, lv < skillLv(sk.id) ? { forceLv: lv } : undefined);
    return;
  }
}

/* T64 技能發動條件（使用者 2026-11-19）：怪物隻數之外，每格可再限定
     target     'boss' 只打首領／'normal' 只打一般怪
     tgtHpOp    'le'／'ge' ＋ tgtHpPct：目標 HP ≤／≥ 幾 % 才放（收尾技、開場技）
     selfHpPct  自己 HP ≤ 幾 % 才放（保命技）
     eleAdv     技能屬性對目標有利（倍率 > 100%）才放
     skipAil    目標已經中了這招會附帶的異常就不放（2026-12-18）
     gapSec     同一招最短間隔秒數（2026-12-27，怒爆等加成過了再放）
   輔助技能（2026-12-18）用同一套：state.autoSupportCond[技能 id] = { target, tgtHpOp, tgtHpPct, selfHpPct, minMobs, spThreshold（SP ≥）, selfSpMax（SP ≤）, gapSec }。
   都是選填，沒設就不限制；同一格的條件全部成立才放。 */
function autoTargetIsBoss(mon) {
  const d = mon && MONSTERS[mon.defId];
  return !!d && !!(d.isBoss || d.isMvp) && !isRoamingBoss(mon);
}
function autoSlotCondOk(sl, sk) {
  if (autoGapWaiting(sl.gapSec, sk.id)) return false;
  const tgt = state.monsters && state.monsters[0];
  if (sl.target === 'boss' && !autoTargetIsBoss(tgt)) return false;
  if (sl.target === 'normal' && (!tgt || autoTargetIsBoss(tgt))) return false;
  if ((sl.tgtHpOp === 'le' || sl.tgtHpOp === 'ge') && sl.tgtHpPct > 0) {
    if (!tgt) return false;
    const p = tgt.hp / Math.max(1, tgt.maxHp) * 100;
    if (sl.tgtHpOp === 'le' ? p > sl.tgtHpPct : p < sl.tgtHpPct) return false;
  }
  if (sl.selfHpPct > 0 && state.hp / Math.max(1, state.maxHp) * 100 > sl.selfHpPct) return false;
  if (sl.eleAdv && autoSlotHasElement(sk)) {
    const d = tgt && MONSTERS[tgt.defId];
    if (!d || getElementMultiplierVsMonster(sk.element, d, tgt) <= 1) return false;
  }
  if (sl.skipAil && tgt && autoSlotAilments(sk).some(a => ailActive(tgt, a))) return false;
  return true;
}
/* 同一招最短間隔（gapSec）：放出時記一筆「最長的那個間隔」一起倒數。
   同一招可能放在兩格、秒數不同，所以各格用「已經過了幾秒」比自己的設定 */
function autoGapSecMax(id) {
  const c = (state.autoSupportCond || {})[id];
  return Math.max((c && c.gapSec) || 0, ...autoSkillSlots(state.autoSkillConfig).map(sl => (sl && sl.skillId === id && sl.gapSec) || 0));
}
function autoGapWaiting(sec, id) {
  const left = state.cooldowns['gap:' + id] || 0;
  return sec > 0 && left > 0 && autoGapSecMax(id) * 1000 - left < sec * 1000;
}
// 這招放完留在自己身上的加成秒數（怒爆 10 秒、光獵 20 秒），沒有回 0；間隔選單會列出來
function autoSelfBuffSec(sk, lv) {
  return sk ? lvArr(sk.buffPct ? sk.buffDurationSec : sk.bonusHitBuff ? sk.bonusHitDuration : 0, lv) || 0 : 0;
}
// 這招會附帶的異常（沒有就回空陣列）
function autoSlotAilments(sk) {
  if (!sk) return [];
  if (sk.inflict) return String(sk.inflict.type).split('+');
  return sk.ailment ? [sk.ailment] : sk.stunChance ? ['stun'] : [];
}
/* 會扣道具或鋅幣的增益（致命塗毒的毒藥瓶、虔誠的聖水、盧恩石…）：場上有怪才自動補，不然在安全區站著會一直扣（使用者 2027-01-01）。
   復活術是救人的，照放；手動施放不受限 */
function supportWaitsMonster(sk, lv) {
  const o = allyOwnerState();
  if (o && (o.gvg || o.gmt || o.vDuel)) return false;   // 攻城戰、魔法大賽、決鬥的對手不算怪
  return sk.type !== 'resurrection' && !(state.monsters && state.monsters.length) && !!(skillItemCost(sk, lv) || sk.zenyCost);
}
function autoSupportCondOk(sk) {
  const c = state.autoSupportCond && state.autoSupportCond[sk.id];
  if (!c) return true;
  if (c.spThreshold > 0 && state.sp / Math.max(1, state.maxSp) * 100 < c.spThreshold) return false;
  if (c.selfSpMax > 0 && state.sp / Math.max(1, state.maxSp) * 100 > c.selfSpMax) return false;   // HP轉換這類：魔不夠才放
  if (c.minMobs > 0 && (state.monsters ? state.monsters.length : 0) < c.minMobs) return false;
  return autoSlotCondOk(c, sk);
}
function autoSlotHasElement(sk) { return !!sk && !!sk.element && sk.element !== 'neutral'; }
// 格子上的條件摘要（UI 用），沒設條件回空字串
function autoSlotCondText(sl) {
  if (!sl || !sl.skillId) return '';
  return autoCondParts(sl, 2).join('・');
}
// minShow：怪數從幾隻起才寫出來（攻擊格 1 隻是預設，不用寫；輔助技 1 隻＝有怪才放，要寫）
function autoCondParts(sl, minShow) {
  const out = [];
  if ((sl.minMobs || 0) >= minShow) out.push(`${sl.minMobs}隻↑`);
  if (sl.target === 'boss') out.push('首領');
  if (sl.target === 'normal') out.push('一般怪');
  if ((sl.tgtHpOp === 'le' || sl.tgtHpOp === 'ge') && sl.tgtHpPct > 0) out.push(`目標HP${sl.tgtHpOp === 'le' ? '≤' : '≥'}${sl.tgtHpPct}%`);
  if (sl.selfHpPct > 0) out.push(`自身HP≤${sl.selfHpPct}%`);
  if (sl.eleAdv) out.push('屬性有利');
  if (sl.skipAil) out.push('未中異常');
  if (sl.gapSec > 0) out.push(`間隔${sl.gapSec}秒`);
  return out;
}

/* 放了也沒效果的就跳過：元素更換對首領無效、目標已經是該屬性 */
function autoSkillWasted(sk) {
  const tgt = state.monsters && state.monsters[0];
  if (!tgt || sk.effect !== 'elementChange') return false;
  const def = MONSTERS[tgt.defId];
  return !def || def.isBoss || monElementOf(def, tgt) === sk.element;
}
/* 攻擊技能的目標（monsters[0]）要在打得到的距離內；0＝不限距離 */
function autoSkillInRange(sk, lv) {
  const tgt = state.monsters && state.monsters[0];
  const r = skillReachCells(sk, lv);
  return !tgt || !r || !Number.isFinite(tgt.d) || tgt.d <= Math.min(r, viewCapVs(tgt)) + DIST_EPS;
}
// 隊上（含自己、不含倒地）有沒有人身上帶著 types 其中一種異常
function partyAilPending(types) {
  const now = gameNow();
  const owner = allyOwnerState();
  const holders = [owner, ...(owner.allies || []).filter(a => a && !a._downed)];
  return holders.some(h => h.playerAil && types.some(t => h.playerAil[t] > now));
}
// 自動施放輔助技能
/* 輔助技能的檢查順序：state.autoSupportOrder（玩家在設定頁排的），沒排到的照原本順序接在後面。
   以前是技能表順序，冷卻短的排前面就會一直搶走詠唱空檔，冷卻長的永遠補不上 */
function orderedSupportEntries() {
  const list = usableSkillEntries();
  const order = state.autoSupportOrder || [];
  const down = !!downedAllyToRevive();   // 有人倒地：復活術排最前面
  const rank = id => { if (down && SKILLS[id].type === 'resurrection') return -1; const i = order.indexOf(id); return i < 0 ? order.length + list.findIndex(e => e.sk.id === id) : i; };
  return list.slice().sort((a, b) => rank(a.sk.id) - rank(b.sk.id));
}
// 掛在怪身上的減益還沒到期就不重放（天使之光、挑釁官方沒有冷卻，只看玩家身上會每次後延遲一過就放）
function monsterDebuffStillUp(sk) {
  const ms = state.monsters || [];
  const now = gameNow();
  if (sk.type === 'debuff_web') return !!ms[0] && ((ms[0].webUntil || 0) > now || !!(MONSTERS[ms[0].defId] || {}).isBoss);   // 對首領無效
  if (sk.type === 'debuff_def') return !!ms[0] && (ms[0].debuffDefEnd || 0) > now;
  if (sk.type === 'debuff_def_aoe') return ms.length > 0 && ms.every(m => (m.debuffDefEnd || 0) > now);
  /* 範圍異常（絕望之歌、混沌恐慌、電擊陷阱）：範圍內沒有「沒免疫又還沒中招」的怪就不放。
     以前沒擋，每次後延遲一過就重放，一場放兩三百次、還吃陷阱與牆面漆（T50 三轉盤查 2026-12-04） */
  if (sk.type === 'ailment_aoe') {
    const area = skillAoeArea(sk, skillLv(sk.id));
    return !ms.some(m => m.hp > 0 && (!area || inAoeArea(area, m)) && !ailImmune(MONSTERS[m.defId], sk.ailment) && !ailActive(m, sk.ailment));
  }
  // 改歸輔助清單的單體減益：效果還在、或放了也沒用就不放（不然每次冷卻好就白扣礦石）
  if (sk.type === 'debuff_single' && ms[0]) {
    const t = ms[0];
    if (sk.effect === 'mindbreaker') return (t.debuffMdefEnd || 0) > now;
    if (sk.effect === 'dispel') return monBuffList(t).length === 0;
    if (sk.effect === 'oratio') return ((t.eleCut && t.eleCut[sk.cutElement]) || {}).end > gameNow();
    if (sk.effect === 'ailment') return ailActive(t, sk.ailment);
    if (sk.effect === 'ailments') return (sk.ailments || []).every(a => ailActive(t, a.type) || ailImmune(MONSTERS[t.defId], a.type));
    if (sk.effect === 'elementChange') return autoSkillWasted(sk);
    if (sk.effect === 'strip') return (sk.strips || []).every(st => { const x = t.strip && t.strip[st.key || sk.id]; return x && x.end > now; });
    if (sk.effect === 'lexaeterna') return !!t.lexAeterna;
    if (sk.effect === 'decagi') return (t.decAgiUntil || 0) > now;
    if (sk.effect === 'confine') { const d = MONSTERS[t.defId]; return (t.rootUntil || 0) > now || !d || d.isBoss; }
    if (sk.effect === 'charm') {
      const d = MONSTERS[t.defId];
      // 迷惑一被打就解除，隊伍一直在打：解除後也等原本的時間過了才補，不然每次冷卻好就重放
      return (t.charmLockEnd || 0) > now || !d || d.isBoss || !['humanoid', 'angel', 'demon'].includes(d.race) || (d.level || 0) > (state.baseLevel || 0);
    }
  }
  return false;
}
function tryAutoCastSupportSkills() {
  if (warpWaiting()) return;
  if (!state.autoSupportSkills || (state._npc && isInTown())) return;   // 同伴在城裡不放招
  /* 過期或用完的護盾先清掉。以前只在被打到時才清，站後排、一直閃掉的人身上留著過期的光之障壁（還會存進存檔），
     下面「身上還有就不放」永遠成立，結果一次都不放（使用者 2026-11-26） */
  if (state.shields && state.shields.length) {
    const now = gameNow();
    state.shields = state.shields.filter(sh => now < sh.expiresAt && sh.remainingCharges > 0 && sh.remainingHp > 0);
  }
  {
    for (const { sk, lv } of orderedSupportEntries()) {
      if (!state.autoSupportSkills[sk.id]) continue;
      if (!skillReady(sk.id)) continue;
      if (!weaponReqMet(sk.requiresWeapon)) continue;
      if (!equipReqMet(sk.requiresEquip)) continue;
      if (wastesResourceInTown(sk, lv)) continue;
      if (supportWaitsMonster(sk, lv)) continue;
      if (!autoSupportCondOk(sk)) continue;

      const spCost = skillSpCost(sk, lv);
      if (state.sp < spCost) continue;
      if (!thirdSkillUsable(sk, lv)) continue;
      // 要扣道具的（盧恩石、礦石）湊不出來就跳過，不然每秒跳一次「缺少○○」
      if (skillItemCost(sk, lv) && !sageCanPay(sk.costItems, sk.costQty || 1, sk.goldFallback)) continue;
      if (typeof runeSkipAuto === 'function' && runeSkipAuto(sk)) continue;

      /* 效果還在身上就不重放（等它消失後自動補）。以前這裡是一份 40 種類型的白名單，
         漏掉一種就會變成「每次冷卻好就重放一次」——生命體召喚持續 30 分鐘、冷卻 10 秒、
         一次 10 萬鋅幣，漏掉那種的代價是把錢包放乾。改成直接比**這個技能自己**留下的東西：

           · state.buffs         一般 buff（歌謠、化學保護、屬性附加…）
           · state.shields       護盾（暗之障壁、霸邪之陣）
           · activeFieldEffects  場域（火煙瓶投擲、生物調撥、生命體召喚、聖音）

         一律比 skillId，不比 type——攻速藥水與雙手劍加速同樣是 type:'aspd'，
         比 type 會讓藥水一喝下去就把技能擋掉 30 分鐘。
         沒有留下任何痕跡的（治癒術、減益、範圍魔法）不受影響，照舊每次冷卻好就放。 */
      if (state.buffs.some(b => b.skillId === sk.id)) continue;
      if (state.shields && state.shields.some(sh => sh.id === sk.id)) continue;
      if (state.activeFieldEffects && state.activeFieldEffects.some(f => f.skillId === sk.id)) continue;
      // 要有怪才放得出效果的（減益、場域、範圍傷害）：空場放出去只是白扣 SP 與鋅幣
      if (skillNeedsMonster(sk) && (!state.monsters || state.monsters.length === 0)) continue;
      if (skillNeedsMonster(sk) && !autoSkillInRange(sk, lv)) continue;   // 目標走進射程才放（以前不看距離，遠處的怪也照放）
      if (monsterDebuffStillUp(sk)) continue;
      if (sk.type === 'hp_convert' && state.sp >= state.maxSp) continue;   // 魔滿了還轉只是白扣血
      if (sk.type === 'resurrection' && !downedAllyToRevive()) continue;
      if (sk.type === 'encore' && encoreBlocked(sk, lv)) continue;
      // 解狀態類：隊上沒人中它解得掉的異常就不放
      if (sk.type === 'cure' && !partyAilPending(sk.cureTypes || Object.keys(PLAYER_AILMENTS))) continue;
      // Heal 類：依技能自訂的HP%門檻觸發，並可設SP%下限保護
      if (sk.type === 'heal') {
        const healCfg = (state.autoHealConfig && state.autoHealConfig[sk.id]) || { hpThreshold: 70, spThreshold: 0 };
        if (healCfg.spThreshold > 0 && state.sp < state.maxSp * (healCfg.spThreshold / 100)) continue;
        // 治癒術可補隊友（使用者 2026-11-06）：同圖隊伍裡 HP% 最低、低於門檻的那位
        const tgt = healTargetBelow((healCfg.hpThreshold ?? 70) / 100);
        if (!tgt) continue;
        state._healTarget = tgt;
      }

      castSkill(sk.id);
    }
  }

  // 偽裝連動：勾選了自動偽裝，且偽裝生效中時，自動施放無影之牙
  if (state.autoSupportSkills['as_cloaking']) {
    const cloakActive = state.buffs.some(b => b.type === 'flee' && b.skillId === 'as_cloaking');
    const gtLv = skillLv('as_grimtooth');
    if (cloakActive && gtLv && skillReady('as_grimtooth') && state.monsters && state.monsters.length > 0) {
      const gtSk = findSkillForUse('as_grimtooth');
      const gtCost = skillSpCost(gtSk, gtLv);
      if (state.sp >= gtCost) castSkill('as_grimtooth');
    }
  }
}

// 取得所有已解鎖職業的技能（用於自動施放）
function getAllLearnedJobs() {
  const jobs = [];
  let cur = state.jobId;
  while (cur) {
    jobs.unshift(cur);
    cur = JOB_TREE[cur].parent;
  }
  return jobs;
}

// 計算所有已轉職職業的 job bonus 總和（累計繼承）
function computeJobBonuses() {
  const allJobs = getAllLearnedJobs();
  const totals = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 };
  for (const jobId of allJobs) {
    const jd = JOB_TREE[jobId];
    if (!jd || !jd.bonusLevels) continue;
    const jobLv = (jobId === state.jobId) ? state.jobLevel : (state.jobLevelHistory?.[jobId] || 0);
    for (const [stat, levels] of Object.entries(jd.bonusLevels)) {
      totals[stat] += levels.filter(lv => lv <= jobLv).length;
    }
  }
  return totals;
}

// 根據 ID 尋找技能（搜尋所有已解鎖職業）
function findSkillById(skillId) {
  const allJobs = getAllLearnedJobs();
  for (const jobId of allJobs) {
    const job = JOB_TREE[jobId];
    if (!job) continue;
    const sk = job.skills.find(s => s.id === skillId);
    if (sk) return sk;
  }
  return null;
}

/* ---------------- 職業路線清理（#56）----------------
   使用者的規則：**轉職／轉生之後只保留本系路線，其餘職業一律刪除。**

   先前的 `doJobChange()` 反過來——它刻意「保留所有已學技能」。在沒有轉生的年代
   那條規則碰不到，因為 `next` 只往下走，一個角色一輩子只會在一條線上。
   加了轉生之後就不一樣了：轉生回新手再選另一條線，兩條線的技能會同時掛在身上。

   判斷用的是**技能 id 的集合**不是職業 id：超級新手的 `borrowSkillsFrom` 在載入時
   就把六個一轉的技能整份併進自己的 `skills` 了，照職業 id 比對會把它們誤刪。 */
function jobLineSkillIds(jobId) {
  const ids = new Set();
  let cur = jobId;
  while (cur && JOB_TREE[cur]) {
    (JOB_TREE[cur].skills || []).forEach(sk => ids.add(sk.id));
    cur = JOB_TREE[cur].parent;
  }
  return ids;
}
function jobLineIds(jobId) {
  const ids = new Set();
  let cur = jobId;
  while (cur && JOB_TREE[cur]) { ids.add(cur); cur = JOB_TREE[cur].parent; }
  return ids;
}
/* 回傳「會被刪掉的東西」，不做任何修改——UI 拿它去寫確認視窗。 */
function jobPrunePreview(keepJobId) {
  const keepSkills = jobLineSkillIds(keepJobId);
  const keepJobs = jobLineIds(keepJobId);
  const skills = Object.keys(state.learnedSkills || {})
    .filter(id => !keepSkills.has(id) && state.learnedSkills[id] > 0);
  const jobs = Object.keys(state.jobLevelHistory || {}).filter(j => !keepJobs.has(j));
  let points = 0;
  Object.keys(state.jobSkillPoints || {}).forEach(j => {
    if (!keepJobs.has(j)) points += state.jobSkillPoints[j] || 0;
  });
  return { skills, jobs, points };
}
function pruneOtherJobLines(keepJobId) {
  const p = jobPrunePreview(keepJobId);
  p.skills.forEach(id => { delete state.learnedSkills[id]; });
  p.jobs.forEach(j => { delete state.jobLevelHistory[j]; });
  const keepJobs = jobLineIds(keepJobId);
  Object.keys(state.jobSkillPoints || {}).forEach(j => {
    if (!keepJobs.has(j)) delete state.jobSkillPoints[j];
  });
  state.skillPoints = Object.values(state.jobSkillPoints || {}).reduce((a, b) => a + b, 0);
  return p;
}

/* ---------------- 轉生（#56）----------------
   條件：基礎等級 99 ＋ 職業等級 50 ＋ 100 萬 zeny。
   效果：變回新手，素質全部歸 1 並給 100 點素質點，另外補技能點。

   **素質是歸零重加不是保留再送 100 點**：官方轉生就是重置再給 100 點的
   轉生加成，保留 Lv99 的素質再送 100 點會直接壞掉平衡。

   **技能點的數字是算出來的不是寫死的**：新手四個技能滿級要 20 點，
   職業等級 1→10 自然拿到 9 點，所以補 11 點，剛好「滿級時點得滿」。
   之後若動了新手技能表，這裡自動跟著變。

   **每隻角色只能轉生一次，而且路線鎖死**：轉生的用意是把本職練得更強
   （劍士→騎士→**領主騎士**），不是拿來體驗別的職業。所以 `doRebirth()` 會把
   轉生前走過的職業鏈存進 `state.rebirthPath`，之後 `canJobChange()` 只放行
   那條路上的下一站，走完再接 `nextLocked` 的進階二轉。 */
const REBIRTH_REQ = { baseLevel: 99, jobLevel: 50, zeny: 1000000 };
const REBIRTH_STAT_POINTS = 100;
const REBIRTH_MAX = 1;   // 每隻角色只能轉生一次
/* 轉生後的 HP/SP 加成。官方轉生職就是 +25%，而且「轉生過」就有——
   不必等轉到進階二轉，高等劍士／高等巫師那段中途職業同樣吃得到（見 recomputeDerived）。 */
const TRANSCENDENT_HPSP_MULT = 1.25;

function rebirthSkillPoints() {
  const n = JOB_TREE.novice;
  const need = (n.skills || []).reduce((a, sk) => a + (sk.isQuest || sk.autoGrant ? 0 : (sk.maxLv || 1)), 0);
  const fromLevels = Math.max(0, (n.jobLevelMax || 1) - 1);
  return Math.max(0, need - fromLevels);
}

// 目前這張圖是不是安全區（沒有配怪的圖就是城鎮）。轉生祭壇只開在安全區
function inSafeZone() {
  const m = currentMap();
  return !!m && (m.monsters || []).length === 0 && !m.arena;
}

// 擋住轉生的理由（沒有就回 null）。UI 直接顯示這句話，不必自己拼條件
function rebirthBlockReason(ignorePlace) {
  if ((state.rebirthCount || 0) >= REBIRTH_MAX) return '每隻角色只能轉生一次。';
  if (state.jobId === 'novice') return '你已經是新手了。';
  // T29：轉生要到朱諾找女武神（towns.js）
  const place = typeof rebirthPlaceReason === 'function' ? rebirthPlaceReason() : (inSafeZone() ? null : '要在安全區（城鎮）才能轉生。');
  if (state.baseLevel < REBIRTH_REQ.baseLevel) return `基礎等級要達到 ${REBIRTH_REQ.baseLevel}（目前 ${state.baseLevel}）。`;
  if (state.jobLevel < REBIRTH_REQ.jobLevel) return `職業等級要達到 ${REBIRTH_REQ.jobLevel}（目前 ${state.jobLevel}）。`;
  if (state.gold < REBIRTH_REQ.zeny) return `需要 ${REBIRTH_REQ.zeny.toLocaleString()}z（目前 ${Math.floor(state.gold).toLocaleString()}z）。`;
  return ignorePlace ? null : place;
}
function canRebirth() { return rebirthBlockReason() === null; }

/* 轉生後的下一站。轉生的用意是**把本職練得更強**，不是換一個職業體驗，
   所以路線被鎖死：轉生前走過哪條線，轉生後就只能照原樣重走一次，
   走完再往上接進階二轉（`nextLocked`）。

   `nextLocked` 目前指向的六個進階二轉還沒進 `JOB_TREE`，
   所以這裡回傳的 id 會查不到職業、`canJobChange()` 自然擋下來——
   等那六個職業補進資料就會**自動接上**，不必再改這裡。 */
/* 轉生後那條路線長什麼樣。

   **進階二轉「取代」原本的二轉**（使用者 2026-08-09 決定），不是接在後面：
     轉生前  新手 → 劍士 → 騎士
     轉生後  新手 → 劍士 → **領主騎士**
   官方轉生就是這個形狀（高等劍士直接轉領主騎士，不會再當一次騎士），
   而且「再走一次一模一樣的二轉、然後才拿到獎勵」對玩家是純粹的重複勞動。

   做法是把 `rebirthPath` 裡的二轉換成它的 `nextLocked[0]`。
   一轉那一段照舊——那是真的要重走的，職業加成與技能都從那裡長出來。 */
function rebirthLine() {
  if (!state.rebirthPath || !state.rebirthPath.length) return null;
  const out = ['novice'];
  state.rebirthPath.forEach(j => {
    const jd = JOB_TREE[j] || {};
    const up = (jd.tier === 2 && jd.nextLocked && jd.nextLocked[0]) ? jd.nextLocked[0] : null;
    out.push(up && JOB_TREE[up] ? up : j);
  });
  return out;
}

function rebirthPathNext() {
  const line = rebirthLine();
  if (!line) return null;
  const i = line.indexOf(state.jobId);
  const jd = JOB_TREE[state.jobId];
  /* 還在原路上 → 下一站就是路上的下一個。
     已經走完（回到騎士）或**走得比原路更遠**（已經轉成領主騎士）→ 交給 nextLocked。
     `i < 0` 那條以前直接回 null，等於「一轉成進階二轉，鎖就悄悄解除了」——
     目前因為進階二轉的 next 是空的所以沒出事，但三轉一補進來就會破洞。 */
  if (i >= 0 && i + 1 < line.length) return line[i + 1];
  return (jd && jd.nextLocked && jd.nextLocked[0]) || null;
}

/* 轉生拿到的素質點：Second Life 那份要一起算，轉生是「直接設成」不是累加 */
function rebirthStatPointsNow() {
  return REBIRTH_STAT_POINTS + (typeof secondLifeStatPoints === 'function' ? secondLifeStatPoints(state) : 0);
}

function doRebirth() {
  const blocked = rebirthBlockReason();
  if (blocked) { logMsg('⚠️ ' + blocked); return false; }

  state.gold -= REBIRTH_REQ.zeny;
  state.rebirthCount = (state.rebirthCount || 0) + 1;
  // 記下原本走的那條線（不含新手），轉生後只能照這條路重走
  state.rebirthPath = getAllLearnedJobs().filter(j => j !== 'novice');
  const statPts = rebirthStatPointsNow();
  const bonusSp = resetCharToNovice(statPts, '轉生');

  logMsg(`🌟 轉生完成！這是你的第 ${state.rebirthCount} 次轉生。`);
  logMsg(`　　獲得 ${statPts} 點素質點與 ${bonusSp} 點新手技能點（滿級時剛好點滿新手全部技能）。`);
  if (typeof updatePlayerSprite === 'function') updatePlayerSprite();
  saveGame();
  return true;
}

/* 變回 Lv1 新手：轉生與 Second Life 共用。卸裝、等級、素質、技能、狀態全部重來，素質點設成 statPts。
   轉生過的另外補新手技能點（呼叫前先改好 rebirthCount）。回傳補了幾點。 */
function resetCharToNovice(statPts, why) {
  /* 全身裝備先卸下（含插著的卡片，`returnEquipToInventory` 會整件帶回背包）。

     不是為了懲罰，是因為**轉生後那些裝備一件都穿不上**——等級歸 1、職業變新手，
     職業限定與等級限定會全部擋下來。留在身上會變成「穿著卻不合法」的狀態：
     加成照算、但脫下來就再也穿不回去。與其讓玩家自己去發現，不如轉生時一次卸乾淨。
     （另一個選項是「要求玩家先全部卸下才准轉生」，那只是把同樣的工作丟回給玩家。） */
  const unequipped = [];
  EQUIP_SLOTS_ALL.forEach(slot => {
    if (!state.equip[slot]) return;
    const id = getEquipBaseItemId(slot);
    returnEquipToInventory(slot);
    if (ITEMS[id]) unequipped.push(ITEMS[id].name);
  });
  if (unequipped.length) {
    logMsg(`🎒 ${why}前卸下了 ${unequipped.length} 件裝備（已放回背包）。`);
  }

  // 等級與經驗歸零
  state.baseLevel = 1; state.baseExp = 0;
  state.jobLevel = 1; state.jobExp = 0;
  state.jobId = 'novice';

  // 素質歸 1，發這一輪的素質點
  STAT_KEYS.forEach(k => { state.stats[k] = 1; });
  state.statPoints = statPts;

  /* 技能與職業紀錄：轉生後路線只剩新手，其餘全部清掉（跟轉職同一條規則）。
     jobSkillPoints 直接重設，不沿用舊職業殘留的點數池。 */
  state.jobLevelHistory = {};
  state.jobSkillPoints = {};
  pruneOtherJobLines('novice');
  /* 技能**全部**清掉，包含新手自己的那四個。

     以前只走 pruneOtherJobLines('novice')，而新手在保留的路線上，
     所以四個技能原封不動留著（已經投了 20 點），然後又發 11 點下去——
     那 11 點加上重練 JOB1→10 的 9 點共 20 點，全部無處可花，就是使用者看到的溢出。
     轉生的定位是「重新來過再走一次」，技能當然要跟等級、素質一起歸零。
     舊存檔的溢出點請走「重置技能」修（resetSkills 會把超過上限的砍掉）。 */
  state.learnedSkills = {};
  const bonusSp = (state.rebirthCount || 0) > 0 ? rebirthSkillPoints() : 0;
  state.jobSkillPoints.novice = (state.jobSkillPoints.novice || 0) + bonusSp;
  state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);

  grantAutoSkills(false);   // 急救術（autoGrant）直接滿級
  // 新手的任務技能照樣自動習得（跟轉職同一段邏輯）
  (JOB_TREE.novice.skills || []).forEach(sk => {
    if (sk.isQuest && !state.learnedSkills[sk.id]) state.learnedSkills[sk.id] = 1;
  });

  state.buffs = [];
  state.shields = [];
  state.playerAil = {};
  state.pdebuff = {};
  recomputeDerived(true);
  state.hp = state.maxHp; state.sp = state.maxSp;
  return bonusSp;
}

/* ---------------- 轉職 ----------------
   轉職一律只能往下走（`next`），而且**轉生過的角色連分岔都沒有**——
   只放行 `state.rebirthPath` 記下的那條原路。 */
// 這個職業有沒有要花技能點的技能（初心者只剩急救術、而且自動滿級，點數花不掉）
function jobNeedsSkillPoints(job) {
  return (job.skills || []).some(sk => sk && !sk.autoGrant && !sk.isQuest);
}
function canJobChange(targetId, ignorePlace) {
  const job = currentJob();
  const locked = rebirthPathNext();
  if (locked !== null && targetId !== locked) return false;
  // 進階二轉走 nextLocked，不在 next 裡，所以鎖定路線命中時不再檢查 next
  if (targetId !== locked && !job.next.includes(targetId)) return false;
  const target = JOB_TREE[targetId];
  if (!target) return false;                // 進階二轉還沒進資料時安全擋下
  // 性別鎖（#68 詩人／舞孃）：官方就是依性別二選一
  if (target.genderLock && (state.gender || 'male') !== target.genderLock) return false;
  // 基本條件：等級夠
  // 1轉／2轉／進階二轉只要求 JOB 滿級；只有 3轉 額外要求基礎等級（LV99）
  if (state.jobLevel < job.jobLevelMax) return false;
  if ((target.tier >= 3) && state.baseLevel < target.baseLevelReq) return false;
  // 技能點檢查：當前職業的技能點必須花完
  if (!state.jobSkillPoints) state.jobSkillPoints = {};
  if (jobNeedsSkillPoints(job) && (state.jobSkillPoints[state.jobId] || 0) > 0) return false;
  // 三轉信物（js/godly_mats.js）
  if (target.tier >= 3 && typeof thirdMatsMissing === 'function' && thirdMatsMissing(targetId).length) return false;
  // T29：要站在公會 NPC 旁邊
  if (!ignorePlace && typeof jobGuildBlockReason === 'function' && jobGuildBlockReason(targetId)) return false;
  return true;
}
// 轉生鎖住路線之後，這個職業之所以不能選的理由（給 UI 顯示用）
function jobLockReason(targetId) {
  const locked = rebirthPathNext();
  if (locked === null || targetId === locked) return null;
  return `轉生後只能重走原本的路線，下一站是「${(JOB_TREE[locked] || {}).name || locked}」。`;
}

/* 轉不了職的**具體**理由（給職業樹逐格顯示用）。

   以前職業樹只有「能轉」與「不能轉」兩種狀態，不能轉的時候整格是空的——
   玩家看到的就是「按了沒反應」。轉生之後樹上只剩自己那三格，這件事更明顯：
   畫面上只有一條路，而那條路點不動，看起來就像壞掉。
   實際上擋住的原因通常很單純（差一級、技能點還沒花完），寫出來就好。 */
function jobChangeBlockReason(targetId, ignorePlace) {
  const job = currentJob();
  const target = JOB_TREE[targetId];
  if (!target) return '這個職業還沒實作。';
  if (state.jobId === targetId) return null;

  const locked = jobLockReason(targetId);
  if (locked) return locked;

  // 性別鎖（#68）：擋得最早，因為這條再怎麼練都解不開
  if (target.genderLock && (state.gender || 'male') !== target.genderLock) {
    return `這個職業只有${target.genderLock === 'male' ? '男性' : '女性'}角色能轉。`;
  }

  // 不在路線上（沒轉生過的一般情況）
  const lockedNext = rebirthPathNext();
  if (targetId !== lockedNext && !job.next.includes(targetId)) {
    return `要先成為「${(JOB_TREE[target.parent] || {}).name || target.parent}」。`;
  }
  if (state.jobLevel < job.jobLevelMax) {
    return `職業等級要滿 ${job.jobLevelMax}（目前 ${state.jobLevel}）。`;
  }
  // 只有 3轉 才要求基礎等級；1/2/進階二轉只看 JOB 滿級
  if ((target.tier >= 3) && state.baseLevel < target.baseLevelReq) {
    return `基礎等級要達到 ${target.baseLevelReq}（目前 ${state.baseLevel}）。`;
  }
  // 三轉信物（js/godly_mats.js）：每個三轉要交的神器材料不同
  if (target.tier >= 3 && typeof thirdMatsMissing === 'function') {
    const miss = thirdMatsMissing(targetId);
    if (miss.length) return `三轉要交神器材料，還缺：${miss.map(m => m.name).join('、')}（打 MVP／迷你王或攻城寶箱拿，可以交易、存倉）。`;
  }
  const left = jobNeedsSkillPoints(job) ? ((state.jobSkillPoints || {})[state.jobId] || 0) : 0;
  if (left > 0) {
    const bits = [];
    const learned = state.learnedSkills || {};
    (job.skills || []).forEach(entry => {
      const sk = (entry && typeof entry === 'object') ? entry : ((typeof SKILLS !== 'undefined') ? SKILLS[entry] : null);
      if (!sk || sk.autoGrant || sk.isQuest) return;
      const id = sk.id || entry;
      const room = (sk.maxLv || 1) - (learned[id] || 0);
      if (room > 0) bits.push((sk.name || id).split(' ')[0] + ' +' + room);
    });
    const shown = bits.slice(0, 3).join('、') + (bits.length > 3 ? ` 等 ${bits.length} 個技能` : '');
    const where = shown ? `：${shown}` : '';
    const how = shown
      ? `（「+數字」是那個技能最多還能加幾點，不用點滿；挑哪個點都行，這 ${left} 點用完就能轉職）`
      : '';
    return `還有 ${left} 點技能點沒用完${where}。${how}`;
  }
  // T29：條件都到了，最後看人在不在公會 NPC 旁邊（ignorePlace：職業樹用來決定顯示「前往公會」）
  if (!ignorePlace && typeof jobGuildBlockReason === 'function') {
    const place = jobGuildBlockReason(targetId);
    if (place) return place;
  }
  // T62：一轉→二轉要考試（公會 NPC 旁、其他條件都到了才問）
  if (!ignorePlace && typeof jobQuizRequired === 'function' && jobQuizRequired(targetId)) return JOB_QUIZ_REASON;
  return null;
}

/* 轉職就自動獲得、不吃技能點的被動（`autoGrant: true`）。

   跟既有的 `isQuest` 是兩件事：任務技能官方要跑任務才拿得到，這些是
   「官方 maxLv 0 或未開放、本作改成職業自帶的小被動」（十字軍的退縮、
   詩人的陣痛之聲、舞孃的眨眼之誘）。它們不該佔技能點——**沒有人會為了
   1 秒暈眩去花點數**，做成要點的話等於做了個沒人點的技能。

   除了轉職時發，讀檔時也補發一次：技能是後來才加的，
   已經轉好職的存檔不補就永遠拿不到。 */
function grantAutoSkills(verbose) {
  const job = currentJob();
  if (!job || !job.skills) return 0;
  if (!state.learnedSkills) state.learnedSkills = {};
  let n = 0;
  job.skills.forEach(sk => {
    if (!sk.autoGrant || state.learnedSkills[sk.id]) return;
    state.learnedSkills[sk.id] = sk.maxLv || 1;
    n++;
    if (verbose) logMsg(`✨ 自動獲得職業被動：${sk.name}！`);
  });
  return n;
}

function doJobChange(targetId) {
  if (!canJobChange(targetId)) return false;
  const target = JOB_TREE[targetId];
  // 新手第一次轉職（轉生、Second Life 後不重發）：判斷要在 jobId 被換掉之前做
  const fromNovice = state.jobId === 'novice' && (state.rebirthCount || 0) === 0 && !state.secondLife;

  // 檢查當前職業的技能點是否已全部花完
  if (!state.jobSkillPoints) state.jobSkillPoints = {};
  // 沒有技能可點的職業（初心者）：剩下的點數直接作廢，不擋轉職、也不帶到下一職
  if (!jobNeedsSkillPoints(currentJob())) {
    delete state.jobSkillPoints[state.jobId];
    state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
  }
  const currentJobPoints = state.jobSkillPoints[state.jobId] || 0;
  if (currentJobPoints > 0) {
    logMsg(`⚠️ 你還有 ${currentJobPoints} 點 ${currentJob().name} 的技能點未使用，請先用完再轉職！`);
    return false;
  }

  // 存舊職業的 jobLevel（職業加成跨職業繼承）
  if (!state.jobLevelHistory) state.jobLevelHistory = {};
  state.jobLevelHistory[state.jobId] = state.jobLevel;

  if (target.tier >= 3 && typeof consumeThirdMats === 'function') consumeThirdMats(targetId);   // 三轉信物交出去
  const prevJobId = state.jobId;
  const oldBaseCap = baseLevelCapOf(prevJobId);
  state.jobId = targetId;
  state.jobLevel = 1;
  state.jobExp = 0;
  /* 滿等（99）時 baseExp 會一直堆積但升不上去；轉到解鎖更高 cap 的職業（三轉）
     若不清零會一口氣連升很多級。 */
  if (baseLevelCapOf(targetId) > oldBaseCap && state.baseLevel >= oldBaseCap) state.baseExp = 0;

  if (!state.jobSkillPoints[targetId]) state.jobSkillPoints[targetId] = 0;

  /* 只保留本系路線，其餘職業的技能／技能點／職業紀錄一律刪除（#56）。
     以前這裡是反過來的——刻意「保留所有已學技能」。那條規則在沒有轉生的年代
     碰不到（`next` 只往下走，一輩子只在一條線上），加了轉生就會讓兩條線的技能
     同時掛在身上。UI 會先用 jobPrunePreview() 把要刪的東西列給玩家確認。 */
  const pruned = pruneOtherJobLines(targetId);
  if (pruned.skills.length || pruned.points) {
    logMsg(`🧹 離開原本的路線：清除了 ${pruned.skills.length} 個技能`
      + (pruned.points ? `與 ${pruned.points} 點未使用的技能點` : '') + '。');
  }
  /* 新職業不能用的裝備卸回背包（比照官方；2026-11-14 補上，test_sing 分支那版沒合進 v2） */
  EQUIP_SLOTS_ALL.forEach(slot => {
    const id = getEquipBaseItemId(slot);
    if (id && equipBlockReason(id)) unequipItem(slot);
  });

  // 自動習得新職業的任務技能
  target.skills.forEach(sk => {
    if (sk.isQuest && !state.learnedSkills[sk.id]) {
      state.learnedSkills[sk.id] = 1;
      logMsg(`自動習得任務技能：${sk.name}！`);
    }
  });
  grantAutoSkills(true);

  recomputeDerived(true);
  logMsg(`🎊 恭喜！你轉職成為「${target.icon} ${target.name}」！`);
  /* 新手第一次轉職禮：紅水 300 人人有；弓箭手多 1000 鋼鐵箭矢，
     其他職業折現 1 萬鋅幣。轉生後重轉不發。 */
  if (fromNovice) {
    addItem('red_potion', 300, 'task');
    if (targetId === 'archer') {
      addItem('steel_arrow', 1000, 'task');
      logMsg('🎁 新手轉職禮：紅色藥水 ×300、鋼鐵箭矢 ×1000！');
    } else {
      state.gold += 10000; zenyIn('task', 10000);
      logMsg('🎁 新手轉職禮：紅色藥水 ×300、鋅幣 10,000！');
    }
  }
  if (typeof updatePlayerSprite === 'function') updatePlayerSprite();
  saveGame();
  return true;
}

/* ---------------- 道具 / 裝備 ---------------- */

/* ---------------- NPC 商店系統 ---------------- */
/* 基於 ro_npcshop_data，剔除不存在的物品 */
ITEMS.hair_dye = {
  name: '染髮劑', type: 'consumable', hairPick: 'color',
  buyPrice: 5000, sell: 500, weight: 1,
  desc: '使用後選擇髮色。不改變髮型。'
};
ITEMS.beauty_coupon = {
  name: '美容券', type: 'consumable', hairPick: 'style',
  buyPrice: 20000, sell: 2000, weight: 1,
  desc: '使用後選擇髮型。不改變髮色。'
};

const NPC_SHOPS = {
  item: {
    name: '道具商人',
    icon: '🧪',
    // 補HP藥水、精煉材料、攻速藥水；SP 只賣藍水（1000z），其餘回SP道具靠打怪掉
    items: ['red_potion', 'orange_potion', 'yellow_potion', 'white_potion',
            'blue_potion',
            'wing_of_butterfly',   // 回儲存點（使用者 2026-12-05）
            'phracon', 'emveretarcon',   // 武器 Lv1／Lv2 精煉（官方強化武器金屬）
            // 技能觸媒：魔力礦石（藍／紅／黃）、陷阱道具（官方 NPC 有賣）
            'blue_gemstone', 'red_gemstone', 'yellow_gemstone', 'booby_trap',
            'center_potion', 'awakening_potion', 'berserk_potion',
            // 封印王卡卡冊改在商城用點數買（cash_shop.js）
            'leaf_of_yggdrasil',
            'hair_dye', 'beauty_coupon'],
    getItems() {
      return this.items.filter(id => ITEMS[id]);
    }
  },
  pet: {
    name: '寵物商人',
    icon: '🐾',
    /* 捕捉道具全部都賣（使用者 2026-12-23；怪會掉的也上架，掉落照舊），加上各寵物飼料、孵蛋器、BOSS 寵物料理。
       愛心、紅寶石、蜂蜜不上架。售價用各道具自己的 buyPrice。 */
    items: ['horror_of_tribe', 'no_recipient', 'heart_of_her', 'sweet_candy_striper', 'knife_goblin_ring', 'flail_goblin_ring', 'hammer_goblin_ring', 'holy_marble', 'red_burning_stone', 'skull_of_vagabond', 'magical_lithography', 'splendid_mirror', 'fit_pipe', 'staff_of_leader', 'item_12373', 'item_12370', 'hell_contract', 'kuloren', 'oilpalm_coconut', 'luxury_whisky_bottle', 'very_red_juice', 'fan_of_wind', 'very_soft_plant', 'shiny_wing_gown', 'flaming_ice', 'tikbalang_belt', 'juicy_fruit', 'unripe_apple2', 'sap_jelly', 'elixir_bandage', 'little_dall_needle', 'apple_juice', 'yellow_herb', 'green_herb', 'carrot_juice', 'red_herb', 'pet_food', 'iron_ore', 'banana_juice', 'shoot', 'white_potion', 'scell', 'bun_', 'green_apple', 'whole_barbecue', 'meat_veg_skewer', 'spirit_liquor', 'mystic_stone', 'apple_pudding', 'damp_darkness', 'big_cell', 'vital_flower_', 'vital_flower', 'fresh_plant', 'grilled_rice_cake', 'plant_neutrient', 'sunset_on_the_rock', 'pumpkin_pie_', 'flavored_alcohol', 'fish_with_blue_back', 'traditional_cookie', 'flame_gemstone', 'item_528', 'fruit_sundae', 'suspicious_bottle', 'cheap_lubricant', 'mementos', 'wad_of_cotton', 'airship_part', 'violet_dyestuffs', 'pet_incubator', 'high_class_pet_food', 'mightysoul_essence'],
    getItems() { return [...new Set(Object.keys(TAME_TO_PET).concat(this.items))].filter(id => ITEMS[id]); }
  }
};



/* ---------------- 寵物 ----------------
   捕捉：在該怪出沒的地圖使用捕捉道具，成功率 cap/10000。
   親密度：帶著的那隻每 5 分鐘吃 1 個飼料 +30。沒飼料不下降。
   750 親密、910 忠誠。只給素質，不上場。 */
const PET_INTIM_CORDIAL = 750, PET_INTIM_LOYAL = 910, PET_INTIM_MAX = 1000;
const PET_FEED_INTERVAL_MS = 5 * 60 * 1000, PET_FEED_INTIM = 30, PET_START_INTIM = 250;
function ensurePets() {
  if (!state.pets) state.pets = { list: [], active: null };
  if (!Array.isArray(state.pets.list)) state.pets.list = [];
  return state.pets;
}
function petTier(rec) {
  const v = (rec && rec.intim) || 0;
  return v >= PET_INTIM_LOYAL ? 'loyal' : v >= PET_INTIM_CORDIAL ? 'cordial' : null;
}
// fx＝true：觸發型（自動念咒、觸發加成），格式跟卡片一樣
function activePetBonus(fx) {
  const ps = state.pets;
  if (!ps || !ps.active || typeof PETS_BY_ID === 'undefined') return null;
  const rec = ps.list.find(x => x.id === ps.active);
  const def = rec && PETS_BY_ID[rec.id];
  if (!def) return null;
  const tier = petTier(rec) || ((rec.intim || 0) >= PET_START_INTIM ? 'neutral' : null);   // 普通：官方只有進化後的寵物有加成
  return (tier && (fx ? def.fx || {} : def)[tier]) || null;
}
function petIdForEgg(eggId) {
  if (typeof PETS_BY_ID === 'undefined' || !eggId) return null;
  const base = String(eggId).replace(/_egg$/, '');
  if (PETS_BY_ID[base]) return base;
  const nm = String((ITEMS[eggId] || {}).name || '')
    .replace(/寵物蛋.*$/, '')
    .replace(/的蛋$/, '')
    .replace(/蛋$/, '');
  if (!nm) return null;
  const norm = base.replace(/_+$/, '');
  for (const k in PETS_BY_ID) {
    if (String(k).replace(/_+$/, '') !== norm) continue;
    if (PETS_BY_ID[k] && PETS_BY_ID[k].name === nm) return k;
  }
  for (const k2 in PETS_BY_ID) {
    if (PETS_BY_ID[k2] && PETS_BY_ID[k2].name === nm) return k2;
  }
  return null;
}
function isHatchableEgg(itemId) {
  if (!itemId) return false;
  const byId = /_egg\d*$/.test(itemId);
  const nm = String((typeof ITEMS !== 'undefined' && ITEMS[itemId] ? ITEMS[itemId].name : '') || '');
  const byName = /寵物蛋$/.test(nm);
  if (!byId && !byName) return false;
  return !!petIdForEgg(itemId);
}
function hatchPetEgg(eggId) {
  const petId = petIdForEgg(eggId);
  const def = petId ? PETS_BY_ID[petId] : null;
  if (!def) { logMsg('⚠️ 這顆蛋沒有對應的寵物。'); return false; }
  if (getItemQty('pet_incubator') <= 0) {
    logMsg('⚠️ 需要【攜帶用孵蛋器】才能孵化（背包放一個即可，孵化不會消耗它）。');
    return false;
  }
  const ps = ensurePets();
  removeItem(eggId, 1);
  const exist = ps.list.find(x => x.id === petId);
  if (exist) {
    exist.intim = Math.min(PET_INTIM_MAX, (exist.intim || 0) + 50);
    logMsg(`💞 你已經有${def.name}了，親密度 +50（${exist.intim}/${PET_INTIM_MAX}）。`);
    recomputeDerived(false); saveGame();
    return true;
  }
  ps.list.push({ id: petId, intim: PET_START_INTIM, feedAt: 0 });
  if (!ps.active) ps.active = petId;
  logMsg(`🥚→🐾 孵化成功！${def.name}成為你的寵物了！`);
  recomputeDerived(false); saveGame();
  return true;
}
function tryTamePet(itemId) {
  if (typeof TAME_TO_PET === 'undefined' || !TAME_TO_PET[itemId]) return false;
  const petId = TAME_TO_PET[itemId];
  const def = PETS_BY_ID[petId];
  const ps = ensurePets();
  const map = currentMap();
  const petNorm = String(petId).replace(/_+$/, '');
  const same = id => String(id).replace(/_+$/, '') === petNorm;
  const here = map && ((map.monsters || []).some(m => same(m.id))
    || activeBossLists(map.id).some(l => l.some(same)));
  if (!here) { logMsg(`⚠️ 這張地圖沒有${def.name}的蹤跡，到牠出沒的地圖再用吧。`); return false; }
  if (ps.list.some(x => x.id === petId)) {
    removeItem(itemId, 1);
    const rec = ps.list.find(x => x.id === petId);
    const before = petTier(rec);
    rec.intim = Math.min(PET_INTIM_MAX, (rec.intim || 0) + 50);
    if (before !== petTier(rec)) recomputeDerived(false);
    logMsg(`💞 你已經有${def.name}了，親密度 +50（${rec.intim}/${PET_INTIM_MAX}）。`);
    saveGame();
    return true;
  }
  removeItem(itemId, 1);
  if (rng() * 10000 < def.cap) {
    ps.list.push({ id: petId, intim: PET_START_INTIM, feedAt: 0 });
    if (!ps.active) ps.active = petId;
    logMsg(`🎉🐾 捕捉成功！${def.name}成為你的寵物了！`);
    recomputeDerived(false);
  } else {
    logMsg(`💨 ${def.name}掙脫逃走了…（成功率 ${(def.cap / 100).toFixed(1)}%）`);
  }
  saveGame();
  return true;
}
function tickPetFeed() {
  const ps = state.pets;
  if (!ps || !ps.active || typeof PETS_BY_ID === 'undefined') return;
  const rec = ps.list.find(x => x.id === ps.active);
  const def = rec && PETS_BY_ID[rec.id];
  if (!def || rec.intim >= PET_INTIM_MAX) return;
  const now = gameNow();
  if (now - (rec.feedAt || 0) < PET_FEED_INTERVAL_MS) return;
  petEat(rec, def, 1, now);
}
/* 切到別的分頁再切回來：照離開的時間補餵，飼料照扣（使用者 2026-12-26）。
   hiddenAt 只記在記憶體（ui.js），關掉遊戲就沒了，所以離線時間不算 */
function petFeedCatchUp(hiddenAt) {
  const ps = state.pets;
  if (!hiddenAt || !ps || !ps.active || typeof PETS_BY_ID === 'undefined') return;
  const rec = ps.list.find(x => x.id === ps.active);
  const def = rec && PETS_BY_ID[rec.id];
  if (!def || rec.intim >= PET_INTIM_MAX) return;
  const first = Math.max(hiddenAt, (rec.feedAt || 0) + PET_FEED_INTERVAL_MS), now = gameNow();
  if (first > now) return;
  const due = 1 + Math.floor((now - first) / PET_FEED_INTERVAL_MS);
  petEat(rec, def, due, first + (due - 1) * PET_FEED_INTERVAL_MS);
}
function petEat(rec, def, due, at) {
  const n = Math.min(due, getItemQty(def.food), Math.ceil((PET_INTIM_MAX - rec.intim) / PET_FEED_INTIM));
  if (n < 1) return;
  removeItem(def.food, n);
  rec.feedAt = at;
  const before = petTier(rec);
  rec.intim = Math.min(PET_INTIM_MAX, rec.intim + n * PET_FEED_INTIM);
  logMsg(`🍽️ ${def.name}吃了${ITEMS[def.food] ? ITEMS[def.food].name : def.food}${n > 1 ? ` ×${n}` : ''}，親密度 ${rec.intim}/${PET_INTIM_MAX}。`);
  if (before !== petTier(rec)) {
    logMsg(`💖 ${def.name}${petTier(rec) === 'loyal' ? '對你完全忠誠' : '和你越來越親密'}了，能力加成提升！`);
    recomputeDerived(false);
  }
  saveGame();
}
function setActivePet(id) {
  const ps = ensurePets();
  if (!id) {
    ps.active = null;
    logMsg('🐾 把寵物收回去休息了。');
    recomputeDerived(false); saveGame();
    return true;
  }
  if (!ps.list.some(x => x.id === id)) return false;
  ps.active = id;
  logMsg(`🐾 帶上了${(PETS_BY_ID[id] || {}).name || id}。`);
  recomputeDerived(false); saveGame();
  return true;
}
/* 寵物飾品（使用者 2026-12-13）：每隻只能戴 PET_ACCESSORY 指定的那件，戴上從背包扣、卸下退回。
   只換外觀（本作寵物沒有寵物技能），不影響素質 */
function petAccOf(id) { return (typeof PET_ACCESSORY !== 'undefined' && PET_ACCESSORY[id]) || null; }
function petAccReturn(rec) {
  if (!rec || !rec.acc) return;
  addItem(rec.acc, 1, 'back');
  rec.acc = null;
}
function equipPetAcc(id) {
  const rec = ensurePets().list.find(x => x.id === id);
  const acc = petAccOf(id);
  if (!rec || !acc || rec.acc) return false;
  if (getItemQty(acc) < 1) { logMsg(`⚠️ 背包沒有【${(ITEMS[acc] || {}).name || acc}】。`); return false; }
  removeItem(acc, 1);
  rec.acc = acc;
  logMsg(`🎀 ${(PETS_BY_ID[id] || {}).name || id}戴上了${(ITEMS[acc] || {}).name || acc}。`);
  saveGame();
  return true;
}
function unequipPetAcc(id) {
  const rec = ensurePets().list.find(x => x.id === id);
  if (!rec || !rec.acc) return false;
  const nm = (ITEMS[rec.acc] || {}).name || rec.acc;
  petAccReturn(rec);
  logMsg(`🎀 ${(PETS_BY_ID[id] || {}).name || id}的${nm}卸下來了。`);
  saveGame();
  return true;
}
function releasePet(id, confirmed) {
  if (confirmed !== true) return false;
  const ps = ensurePets();
  const i = ps.list.findIndex(x => x && x.id === id);
  if (i < 0) return false;
  const name = (PETS_BY_ID[id] || {}).name || id;
  petAccReturn(ps.list[i]);
  ps.list.splice(i, 1);
  if (ps.active === id) ps.active = null;
  logMsg(`👋 ${name} 被放生了。`);
  recomputeDerived(false); saveGame();
  return true;
}
function evolvePet(id) {
  const ps = ensurePets();
  const rec = ps.list.find(x => x.id === id);
  const def = rec && typeof PETS_BY_ID !== 'undefined' && PETS_BY_ID[id];
  if (!def || !def.evo) return false;
  if (!PETS_BY_ID[def.evo.to]) {
    logMsg(`⚠️ 進化目標「${def.evo.to}」還沒實作，材料沒有被扣掉。`);
    return false;
  }
  if (ps.list.some(x => x.id === def.evo.to)) { logMsg('⚠️ 你已經有進化後的那隻寵物了。'); return false; }
  for (const [it, n] of def.evo.items) {
    if (getItemQty(it) < n) {
      logMsg(`⚠️ 進化需要 ${ITEMS[it] ? ITEMS[it].name : it} ×${n}（不足）。`);
      return false;
    }
  }
  def.evo.items.forEach(([it, n]) => removeItem(it, n));
  petAccReturn(rec);   // 進化後是另一隻，飾品不一定戴得上，先退回背包
  rec.id = def.evo.to;
  rec.intim = PET_INTIM_CORDIAL;
  if (ps.active === id) ps.active = rec.id;
  logMsg(`✨🐾 ${def.name}進化成${(PETS_BY_ID[rec.id] || { name: rec.id }).name}了！`);
  recomputeDerived(false); saveGame();
  return true;
}

/* 每天第一次上線自動發獎，20 天一輪。天數用 UTC+8。全帳號一份（使用者 2026-12-21）：進度在錢包，當天先上線的角色拿。 */
function tickAttendance() {
  if (!state || typeof ATTENDANCE_REWARDS === 'undefined' || !ATTENDANCE_REWARDS.length) return;
  const day = Math.floor((dayNow() + 8 * 3600 * 1000) / 86400000);
  const at = sharedAttendance();
  if (at.day === day) return;
  at.day = day;
  walletTouch();
  const idx = at.n % ATTENDANCE_REWARDS.length;
  at.n++;
  const got = grantAttendance(idx);   // 表與發獎在 cash_shop.js
  logMsg(`📅 每日簽到（第 ${idx + 1} 天）：獲得 ${got.join('、')}！`, 'loot');
  saveGame();
}

/* 討伐：同時 3 張。進度讀圖鑑擊殺數，接單時記基準。隊友補刀不進圖鑑，所以不算。
   獎勵：經驗與職業經驗 ×1.5，鋅幣 = 怪等級 × 隻數 × 10。 */
const HUNT_BOARD_SLOTS = 3;
function ensureHuntBoard() {
  if (!state.huntBoard) state.huntBoard = { q: [] };
  if (!Array.isArray(state.huntBoard.q)) state.huntBoard.q = [];
  return state.huntBoard;
}
function huntQuestById(qid) {
  if (typeof HUNT_QUESTS === 'undefined') return null;
  return HUNT_QUESTS.find(q => q.id === qid) || null;
}
function huntEligiblePool(forPick) {
  if (typeof HUNT_QUESTS === 'undefined') return [];
  const lv = state.baseLevel || 1;
  const onBoard = new Set(ensureHuntBoard().q.map(e => e.id));
  const wide = HUNT_QUESTS.filter(q => !onBoard.has(q.id) && q.lv <= lv + 5);
  if (forPick) return wide.length ? wide : HUNT_QUESTS.filter(q => !onBoard.has(q.id));
  const fit = HUNT_QUESTS.filter(q => !onBoard.has(q.id) && q.lv <= lv + 5 && q.lv >= lv - 15);
  if (fit.length >= HUNT_BOARD_SLOTS) return fit;
  return wide.length ? wide : HUNT_QUESTS.filter(q => !onBoard.has(q.id));
}
function tickHuntBoard() {
  if (!state) return false;
  const hb = ensureHuntBoard();
  if (hb.noAuto && gameNow() < hb.noAuto) return false;
  let filled = false;
  while (hb.q.length < HUNT_BOARD_SLOTS) {
    const pool = huntEligiblePool();
    if (!pool.length) break;
    const pick = pool[Math.floor(rng() * pool.length)];
    const base = {};
    const mons = ensureCodex().mon;
    pick.t.forEach(([g]) => { base[g] = mons[g] || 0; });
    hb.q.push({ id: pick.id, base });
    filled = true;
  }
  return filled;
}
function huntProgress(entry) {
  const q = huntQuestById(entry.id);
  if (!q) return null;
  const mons = ensureCodex().mon;
  return q.t.map(([g, need]) => ({
    mon: g, need,
    have: Math.max(0, Math.min(need, (mons[g] || 0) - ((entry.base && entry.base[g]) || 0))),
  }));
}
function huntQuestReward(q) {
  let exp = 0, jexp = 0, zeny = 0;
  q.t.forEach(([g, cnt]) => {
    const d = MONSTERS[g];
    if (!d) return;
    exp += (d.exp || 0) * cnt;
    jexp += (d.jobExp || 0) * cnt;
    zeny += (d.level || 1) * cnt * 10;
  });
  return { exp: Math.round(exp * 1.5), jexp: Math.round(jexp * 1.5), zeny };
}
function huntPick(questId) {
  const hb = ensureHuntBoard();
  if (hb.q.length >= HUNT_BOARD_SLOTS) { logMsg('⚠️ 佈告欄已滿，先放棄一張再自選。'); return false; }
  const qid = Math.floor(Number(questId));
  const pool = huntEligiblePool(true);
  const pick = pool.find(q => q.id === qid);
  if (!pick) { logMsg('⚠️ 這張討伐令不符合你的等級，或已經在佈告欄上。'); return false; }
  const base = {};
  const mons = ensureCodex().mon;
  pick.t.forEach(([g]) => { base[g] = mons[g] || 0; });
  hb.q.push({ id: pick.id, base });
  logMsg(`📜 接下了討伐令「${pick.n}」。`);
  saveGame();
  return true;
}
function huntClaim(idx) {
  idx = Math.floor(Number(idx));
  const hb = ensureHuntBoard();
  const entry = hb.q[idx];
  if (!entry) return false;
  const q = huntQuestById(entry.id);
  if (!q) { hb.q.splice(idx, 1); tickHuntBoard(); saveGame(); return false; }
  const prog = huntProgress(entry) || [];
  if (!prog.length || prog.some(p => p.have < p.need)) { logMsg('⚠️ 這張討伐令還沒完成。'); return false; }
  const r = huntQuestReward(q);
  hb.q.splice(idx, 1);
  state.huntDone = (state.huntDone || 0) + 1;
  state.gold += r.zeny; zenyIn('hunt', r.zeny);
  logMsg(`📜 完成討伐令「${q.n}」！獲得 ${r.exp.toLocaleString()} 經驗、${r.jexp.toLocaleString()} 職業經驗、${r.zeny.toLocaleString()} 鋅幣。`);
  gainExp(r.exp, r.jexp);
  tickHuntBoard();
  saveGame();
  return true;
}
function huntClaimRepeat(idx) {
  idx = Math.floor(Number(idx));
  const hb = ensureHuntBoard();
  const entry = hb.q[idx];
  if (!entry) return false;
  const q = huntQuestById(entry.id);
  if (!q) return false;
  const prog = huntProgress(entry) || [];
  if (!prog.length || prog.some(p => p.have < p.need)) { logMsg('⚠️ 這張討伐令還沒完成。'); return false; }
  const r = huntQuestReward(q);
  state.huntDone = (state.huntDone || 0) + 1;
  state.gold += r.zeny; zenyIn('hunt', r.zeny);
  gainExp(r.exp, r.jexp);
  const base = {};
  const mons = ensureCodex().mon;
  q.t.forEach(([g]) => { base[g] = mons[g] || 0; });
  hb.q[idx] = { id: entry.id, base };
  logMsg(`📜 完成討伐令「${q.n}」！獲得 ${r.exp.toLocaleString()} 經驗、${r.jexp.toLocaleString()} 職業經驗、${r.zeny.toLocaleString()} 鋅幣，並自動再接一張同樣的。`);
  saveGame();
  return true;
}
function huntAbandon(idx) {
  idx = Math.floor(Number(idx));
  const hb = ensureHuntBoard();
  if (!hb.q[idx]) return false;
  const q = huntQuestById(hb.q[idx].id);
  hb.q.splice(idx, 1);
  hb.noAuto = gameNow() + 30000;
  logMsg(`📜 放棄了討伐令${q ? `「${q.n}」` : ''}。30 秒內可以自選接取，逾時佈告欄自動補上。`);
  tickHuntBoard();
  saveGame();
  return true;
}

// NPC 商店開在地圖分頁裡（只有安全區的地圖才會有入口），不再有獨立的 NPC 分頁
const npcShopCat = {};   // 各商店目前選的分類
function openNpcShop(shopId) {
  const shop = NPC_SHOPS[shopId];
  if (!shop) return;
  if (!isInTown()) return;
  if (typeof hideEquipTooltip === 'function') hideEquipTooltip();
  const items = shop.getItems();
  const el = document.getElementById('tab-map');
  if (!el) return;

  // Group items by type
  const grouped = {};
  items.forEach(id => {
    const item = ITEMS[id];
    let category = '其他';
    if (CRAFT_MATERIAL_IDS.has(id)) {
      category = '製作材料';
    } else if (item.converterEle) {
      category = '肯貝特';
    } else if (SKILL_SUPPLY_IDS.includes(id) || GEMSTONE_IDS.includes(id) || id === 'booby_trap') {
      category = '技能耗材';
    } else if (item.type === 'weapon') {
      const cat = item.weaponCat || item.weaponType || 'sword';
      const typeNames = { dagger: '短劍', sword: '劍', sword1: '劍', sword2: '雙手劍', tsword: '雙手劍', bow: '弓', rod: '法杖', rod1: '法杖', rod2: '雙手杖', mace: '鈍器', axe: '斧', axe1: '單手斧', axe2: '雙手斧', katar: '拳刃', spear: '長矛', spear1: '長矛', spear2: '雙手矛', knuckle: '拳套', instrument: '樂器', whip: '鞭子', book: '書', gun: '槍' };
      category = typeNames[cat] || cat;
    } else if (item.type === 'armor') {
      const armorType = item.armorType || 'cloth';
      const typeNames = { headgear: '頭盔', cloth: '衣服', leather: '皮甲', shield: '盾牌', garment: '披風', footgear: '鞋子', accessory: '飾品' };
      category = typeNames[armorType] || armorType;
    } else if (item.type === 'ammo') {
      category = '箭矢';        // 26 種全上架（#139），不分一組會全部掉進「其他」
    } else if (item.aspdPct) {
      category = '攻速藥水';
    } else if (item.restoreSp) {
      category = 'SP 回復';
    } else if (item.heal) {
      category = 'HP 回復';
    } else if (typeof TAME_TO_PET !== 'undefined' && TAME_TO_PET[id]) {
      category = '捕捉道具';
    } else if (id === 'pet_incubator') {
      category = '寵物用品';
    } else if (REFINEMENT_MATERIALS[id]) {
      category = '精煉材料';
    }
    if (!grouped[category]) grouped[category] = [];
    grouped[category].push(id);
  });
  // 箭矢排最後（使用者 2026-11-07）：武器商人清單裡箭矢常排在前面
  if (grouped['箭矢']) { const a = grouped['箭矢']; delete grouped['箭矢']; grouped['箭矢'] = a; }

  let html = `<div class="npc-shop">
    <div class="npc-shop-header">
      <button class="btn-small" onclick="renderMapTab()">← 返回地圖</button>
      <h3 class="panel-title">${shop.icon} ${shop.name}</h3>
    </div>
    ${typeof townShopSwitchHtml === 'function' ? townShopSwitchHtml(shopId) : ''}`;

  /* 分類多（主城武器商人約 15 類、上百件）就改成分類鈕，一次只列一類（T61，使用者 2026-11-19） */
  let cats = Object.keys(grouped);
  if (cats.length > 6) {
    let sel = npcShopCat[shopId];
    if (!grouped[sel]) sel = npcShopCat[shopId] = cats[0];
    html += `<div class="shop-cat-chips">${cats.map(c => `<button class="btn-chip${c === sel ? ' active' : ''}" onclick="npcShopCat['${shopId}']='${c}';openNpcShop('${shopId}')">${c} <small>${grouped[c].length}</small></button>`).join('')}</div>`;
    cats = [sel];
  }
  cats.forEach(category => {
    html += `<div class="shop-category">
      <h4 class="shop-category-title">${category}</h4>
      <div class="shop-items">`;
    grouped[category].forEach(id => {
      const item = ITEMS[id];
      const qty = getItemQty(id);
      /* 顯示與判斷都用折扣後的價格（玩家回報 2026-12-22：低價買進沒有打折——
         實際扣款有打折，但列的是原價，錢介於折扣價與原價之間還按不下去） */
      const unit = Math.max(1, Math.round(item.buyPrice * (state.shopDiscountMult || 1)));
      const canAfford = state.gold >= unit;
      /* 有圖檔就用跟裝備欄同一張圖。沒有 imgId，或圖檔載入失敗，才退回原本的符號。 */
      const fb = String(item.icon || '📦').replace(/"/g, '');
      const iconHtml = item.imgId
        ? `<img class="shop-item-icon" src="${itemImgSrc(id)}" alt="" data-fb="${fb}" onerror="shopIconFallback(this)">`
        : `<span class="shop-item-icon">${item.icon || '📦'}</span>`;
      const jsId = String(id).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      html += `<div class="shop-row ${canAfford ? '' : 'shop-cannot-afford'}">
        <div class="shop-item-info" onmouseenter="showShopItemTooltip(event,'${jsId}')" onmouseleave="hideEquipTooltip()">
          ${iconHtml}
          <div class="shop-item-details">
            <span class="shop-item-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="event.stopPropagation();showBagInfo(event,'${jsId}')">ⓘ</button>${item.name}${item.element ? ' ' + ELEMENT_ICONS[item.element] : ''}</span>
            <span class="shop-item-stats">${item.atk ? 'ATK ' + item.atk : ''}${item.matk ? 'MATK ' + item.matk : ''}${item.def ? 'DEF ' + item.def : ''}${item.element ? ' [' + ELEMENT_NAMES[item.element] + ']' : ''}</span>
          </div>
        </div>
        <div class="shop-item-actions">
          <span class="shop-item-price">${unit < item.buyPrice ? `<s class="shop-price-old">${item.buyPrice.toLocaleString()}</s> ` : ''}${unit.toLocaleString()} 💰</span>
          <span class="shop-item-owned">持有 ${qty}</span>
          <input type="number" class="shop-buy-qty" id="shop-qty-${id}" value="1" min="1" max="9999"
            style="width:52px;padding:2px 4px;" onkeydown="if(event.key==='Enter'){buyItemFromShop('${id}','${shopId}');}">
          <button class="btn-small" ${canAfford ? '' : 'disabled'} onclick="buyItemFromShop('${id}','${shopId}');">購買</button>
        </div>
      </div>`;
    });
    html += '</div></div>';
  });

  html += '</div>';
  el.innerHTML = html;
}

/* ---------------- 城鎮恢復 ---------------- */
/* 沒有野怪的地圖＝城鎮。競技場（map.arena，吉芬魔法大賽）例外：沒有野怪但不是城鎮——
   不然會被當成城裡每秒回滿 HP／SP（使用者 2026-11-13 回報） */
function isInTown() {
  const map = currentMap();
  return !!map && map.monsters.length === 0 && !map.arena && !mapHasBoss(map.id);
}

/* ---- 回最近的城鎮（#120）----
   沿傳送點連線最近的城鎮（D1b），跟 onPlayerDown() 被抬回城同一套。 */
function nearestSafeMapId() { return nearestTownId(state.mapId); }

/* ---- 儲存點（使用者 2026-12-05）----
   卡普拉「設置儲存點」記下目前城鎮（state.savePoint）。之後倒地復活、回城、蝴蝶翅膀都回這裡。
   沒設過＝沿用舊規則（最近的城鎮）。只收傳送 NPC 傳得到的城（WORLD.towns），回城才能接著傳 */
function savePointValid(id) { return !!id && WORLD.towns.some(t => t.id === id) && MAPS.some(m => m.id === id && m.town); }
function savePointId() { return savePointValid(state.savePoint) ? state.savePoint : null; }
function setSavePointReason() {
  if (!(currentMap() || {}).town) return '要在城鎮找卡普拉職員。';
  if (!savePointValid(state.mapId)) return '這座城鎮不能設置儲存點。';
  return null;
}
function setSavePoint() {
  const why = setSavePointReason();
  if (why) { logMsg('⚠️ ' + why); return why; }
  state.savePoint = state.mapId;
  logMsg(`💾 已將儲存點設在「${(MAPS.find(m => m.id === state.mapId) || {}).name || state.mapId}」。倒地復活、回城、蝴蝶翅膀都會回到這裡。`);
  saveGame();
  return null;
}
/* 倒地被抬回哪裡：有儲存點回儲存點；沒有就照舊（主城副本回主城、其他回最近的城） */
function respawnMapId(fromMap) {
  return savePointId() || (instanceArena(fromMap) ? HUB_TOWN : nearestTownId(fromMap));
}
/* 世界地圖「先回最近的城再找傳送 NPC」路線用：不管儲存點，只走回最近的城 */
function goNearestTown() {
  const near = nearestSafeMapId();
  if (!near || state.mapId === near) return false;
  return startTravel(near, { flee: true });
}
/* 回城：沒儲存點＝走回最近的城。有儲存點：走得到最近的城就是儲存點→直接走；
   否則先走回最近的城，抵達後由 tickTravel 用傳送 NPC 傳到儲存點（townGoal，付一般傳送費）。
   人已經在別的城鎮→直接傳 */
function goNearestSafeZone() {
  const sp = savePointId();
  const near = nearestSafeMapId();
  if (!near) return false;
  if (!sp || sp === near) {
    if (state.mapId === near) { logMsg(sp ? '🏠 你已經在儲存點了。' : '🏠 你已經在城鎮了。'); return false; }
    return startTravel(near, { flee: true });     // 走回去（D1b）；戰鬥中也立刻動身，不停下來打
  }
  if (state.mapId === sp) { logMsg('🏠 你已經在儲存點了。'); return false; }
  if ((currentMap() || {}).town) return !npcWarp(sp);
  state.townGoal = { map: sp };
  if (startTravel(near, { flee: true })) return true;
  state.townGoal = null;
  return false;
}
/* 蝴蝶翅膀：瞬間回儲存點（沒設＝最近的城），全隊一起。攻城、道館、主城副本裡不能用 */
function butterflyWingReason() {
  if (state.gvg || state.dojo || instanceArena(state.mapId) || shipOn()) return '這裡不能使用蝴蝶翅膀。';
  if (state.mapId === (savePointId() || nearestSafeMapId())) return savePointId() ? '你已經在儲存點了。' : '你已經在城鎮了。';
  return null;
}
function useButterflyWing(itemId) {
  const why = butterflyWingReason();
  if (why) { logMsg('⚠️ ' + why); return false; }
  const dest = savePointId() || nearestSafeMapId();
  removeItem(itemId, 1);
  cancelTravel(true);
  logMsg(`🦋 使用了${ITEMS[itemId].name}，回到「${(MAPS.find(m => m.id === dest) || {}).name || dest}」。`);
  changeMap(dest, { party: true });
  if (typeof renderMapBackground === 'function') renderMapBackground();
  if (typeof playMapMusic === 'function') playMapMusic();
  if (typeof renderMapTab === 'function') renderMapTab();
  return true;
}

function townRestore() {
  if (!isInTown() || shipHurt()) return;
  if (state.hp < state.maxHp || state.sp < state.maxSp) {
    state.hp = state.maxHp;
    state.sp = state.maxSp;
    logMsg('🏠 你在城鎮中休息，HP 與 SP 已完全恢復！');
  }
}
// 註：背包裡「個體裝備」是獨立一行（帶 instanceId），跟普通堆疊分開；
// 所有按 itemId 找堆疊的地方都要排除個體行，否則會誤動到那一件獨立裝備。
/* 掉落一律進**玩家**的背包。隊友是靠 withAlly() 換身跑攻擊的，
   不導回去的話牠打死的怪掉的東西會進快照的空背包，等於憑空消失。
   在這裡攔一次，勝過在 killMonster 的每個掉落分支各攔一次。 */
/* src：來源（清單見 itemIn）。每個呼叫都要給 */
function addItem(itemId, qty, src) {
  const inv = allyOwnerState();
  const l = inv.inventory, at = l.findIndex(r => r.item === itemId && !r.instanceId);
  if (at < 0) l.push({ item: itemId, qty });
  else {
    const row = l[at];
    row.qty += qty;
    if (at < l.length - 1) { l.splice(at, 1); l.push(row); }   // 背包順序＝最近取得的在最後（背包「依最近取得」）
  }
  withOwner(() => codexRecordItem(itemId, qty));
  itemIn(src || 'other', itemId, qty);
}
function removeItem(itemId, qty) {
  const owner = allyOwnerState();          // 換身中也扣玩家的（見 getItemQty）
  if (!Array.isArray(owner.inventory)) return false;
  const row = owner.inventory.find(r => r.item === itemId && !r.instanceId);
  if (!row) return false;
  row.qty -= qty;
  if (row.qty <= 0) owner.inventory = owner.inventory.filter(r => !(r.item === itemId && !r.instanceId));
  return true;
}
/* 一次開完手上所有同款箱子（#143）。

   一個一個點：50 個箱子＝50 次點擊 + 50 行紀錄，卡冊那條鏈（未解封 → 卡冊 → 卡片）
   更是要點三輪。這裡把「抽」跟「寫紀錄」拆開：抽照樣一個一個抽（每次都是獨立的機率，
   不能用倍數近似），但紀錄合併成一份清單，不然戰鬥紀錄會被洗掉幾百行。

   稀有的（MVP／迷你王卡、售價 5 萬以上）還是各自列一行——那是開箱子的重點，
   混在「共 37 種」裡面等於沒看到。 */
const BOX_OPEN_ALL_MAX = 999;              // 一次最多開這麼多，避免手滑卡住畫面
const BOX_OPEN_CHUNK = 50;                 // 每批開這麼多就讓出主執行緒（玩家回報一次開太多會當掉）
const BOX_OPEN_CHUNK_DELAY_MS = 30;        // 批次之間的間隔：讓瀏覽器真的有空檔重繪，低階機也撐得住
/* 分批開箱（保守版）：每 BOX_OPEN_CHUNK 個就讓出主執行緒，批次間再隔
   BOX_OPEN_CHUNK_DELAY_MS——setTimeout 0 在某些瀏覽器會被併進同一個影格，
   間隔拉開才保證畫面有真的呼吸空間。同步一口氣開完幾百個後，
   renderInventoryTab() 要重建兩千多列背包 HTML，凍結就發生在那裡。
   每批都 saveGame()：中途關掉分頁也不會丟進度。 */
function openAllBoxesAsync(itemId, onDone) {
  const def = ITEMS[itemId];
  const row = state.inventory.find(r => r.item === itemId && !r.instanceId);
  if (!def || !def.boxOpen || !row || row.qty < 1) return false;
  const total = Math.min(row.qty, BOX_OPEN_ALL_MAX);
  let openedTotal = 0;
  const savedLog = logMsg;
  let running = false;
  const step = () => {
    if (openedTotal >= total) {
      logMsg = savedLog;
      logMsg(`📦 ${def.name} 全部開完，共 ${openedTotal} 個。`);
      if (typeof onDone === 'function') onDone();
      return;
    }
    if (running) return;               // 保險絲：上一批還沒跑完不疊下一批
    running = true;
    // 批次內靜音，只放行寫到掉寶分頁的（開出幾種、大獎）
    logMsg = (text, lane) => { if (lane === 'loot') savedLog(text, lane); };
    let opened = 0;
    try { opened = openAllBoxes(itemId); }
    catch (e) { console.error('開箱失敗', e); }
    finally { logMsg = savedLog; running = false; }
    openedTotal += opened;
    // 開不出東西（池空/數量異常）就停，避免空轉
    if (opened <= 0) {
      logMsg(`📦 ${def.name} 開了 ${openedTotal} 個後停止。`);
      if (typeof onDone === 'function') onDone();
      return;
    }
    setTimeout(step, BOX_OPEN_CHUNK_DELAY_MS);
  };
  logMsg(`📦 開始開啟 ${def.name}（最多 ${total} 個，每 ${BOX_OPEN_CHUNK} 個一批）……`);
  setTimeout(step, BOX_OPEN_CHUNK_DELAY_MS);
  return true;
}
// 開箱子的「大獎」：只有 MVP／迷你王卡片（賣價高的不算，使用者 2027-01-02）
function isRareGain(id) {
  const kind = CARDS[id] ? bossCardKind(id) : null;
  return kind === 'mvp' || kind === 'miniBoss';
}
function openAllBoxes(itemId) {
  const def = ITEMS[itemId];
  const row = state.inventory.find(r => r.item === itemId && !r.instanceId);
  if (!def || !def.boxOpen || !row || row.qty < 1) return 0;
  const pool = BOX_POOLS[def.boxOpen] && BOX_POOLS[def.boxOpen].roll ? true : boxPool(def.boxOpen);
  if (!pool || (pool !== true && !pool.ids.length)) { logMsg(`⚠️ ${def.name} 打不開（道具池是空的）。`); return 0; }

  const n = Math.min(row.qty, BOX_OPEN_ALL_MAX);
  const got = {};                           // itemId → 數量
  const rare = [];
  let opened = 0;
  for (let i = 0; i < n; i++) {
    const r = rollBox(def.boxOpen);
    if (!r) break;
    const id = r.id;
    opened++;
    got[id] = (got[id] || 0) + r.qty;
    const kind = CARDS[id] ? bossCardKind(id) : null;
    if (kind === 'mvp') rare.push(`👑👑 MVP 卡片！${CARDS[id].name}`);
    else if (kind === 'miniBoss') rare.push(`👑 迷你王卡片！${CARDS[id].name}`);
  }
  if (!opened) return 0;
  removeItem(itemId, opened);
  if (typeof questCount === 'function') questCount('box', opened);
  let worth = 0;
  Object.entries(got).forEach(([id, q]) => {
    addItem(id, q, 'box');
    worth += (ITEMS[id].sell || 0) * q;
  });

  logMsg(`📦 一次開啟 ${opened} 個${def.name}，開出 ${Object.keys(got).length} 種道具（總售價 ${worth.toLocaleString()}z）。`, 'loot');
  rare.slice(0, 10).forEach(txt => logMsg(txt, 'loot'));
  if (rare.length > 10) logMsg(`　…另外還有 ${rare.length - 10} 件稀有道具。`, 'loot');
  if (typeof showItemGain === 'function') showItemGain(Object.entries(got).map(([id, qty]) => ({ id, qty, rare: isRareGain(id) })), `${def.name} ×${opened}`);
  if (row.qty > opened) logMsg(`　（一次最多開 ${BOX_OPEN_ALL_MAX} 個，還剩 ${row.qty - opened} 個。）`);
  saveGame();
  return opened;
}

/* 經驗書／掉寶糖。倍率與分鐘數照官網；同一種 buff 後用的蓋掉先用的。 */
const EXP_DROP_CANDY = {
  battle_manual:      { kind: 'expboost', mult: 1.5, durMin: 30 },
  he_battle_manual:   { kind: 'expboost', mult: 1.5, durMin: 30 },
  battle_manual25:    { kind: 'expboost', mult: 1.25, durMin: 30 },
  battle_manual_x3:   { kind: 'expboost', mult: 3, durMin: 30 },
  battle_manual100:   { kind: 'expboost', mult: 2, durMin: 60 },
  battle_manual_tw:   { kind: 'expboost', mult: 1.5, durMin: 30, maxBase: 40 },
  bubble_gum:         { kind: 'dropboost', mult: 2, durMin: 30 },
  bubble_gum_green:   { kind: 'dropboost', mult: 2, durMin: 15 },
  bubble_gum_yellow:  { kind: 'dropboost', mult: 2, durMin: 10 },
  bubble_gum_red:     { kind: 'dropboost', mult: 2, durMin: 5 },
  comp_battle_bubble: { kind: 'expboost', mult: 1.5, durMin: 30, also: { kind: 'dropboost', mult: 2 } },
  comp_bubble_gum:    { kind: 'dropboost', mult: 2, durMin: 15 },
  job_manual50:       { kind: 'jobexpboost', mult: 1.5, durMin: 30 },
  job_manual25:       { kind: 'jobexpboost', mult: 1.25, durMin: 30 },
};

function candyMult(kind) {
  const b = state && state.buffs && state.buffs.find(x => x.type === kind);
  const ev = typeof eventBoostMult === 'function' ? eventBoostMult(kind) : 1;   // 活動（週末加倍，js/events.js）
  return ((b && typeof b.mult === 'number') ? b.mult : 1) * ev;
}

const FOOD_STAT_SEC = 1200;
/* 素質料理：<素質>_dish01～10 ＝ 該素質 +1～+10（官方 SC_*FOOD 的值就是編號）。說明裡的「未實作」註記拿掉 */
['str', 'agi', 'vit', 'int', 'dex', 'luk'].forEach(stat => {
  for (let n = 1; n <= 10; n++) {
    const it = ITEMS[stat + '_dish' + String(n).padStart(2, '0')];
    if (!it) continue;
    it.foodStat = { stat, val: n };
    if (it.desc) it.desc = it.desc.replace(/\s*（⚠本服未實作：敘述裡的\*\*素質加成沒有做\*\*[^）]*）/, '') + `（本服：${stat.toUpperCase()} +${n}，20 分鐘）`;
  }
});
/* 藥水投擲／纖細藥水投擲（使用者 2026-12-27）：自己喝回血道具時，同地圖沒倒下的隊友回 30%／50%（以加成後的量算）。
   自己滿血溢出的部分照樣分；隊友喝藥不會再分出去 */
function sharePotionHeal(amount) {
  const pct = state._pitcherSharePct || 0;
  if (!pct || !(amount > 0)) return;
  const each = Math.round(amount * pct / 100), names = [];
  allyAliveList().forEach(a => {
    if (a.hp >= a.maxHp) return;
    a.hp = Math.min(a.maxHp, a.hp + each);
    names.push(a._allyName);
  });
  if (names.length) pushCombatLog(`  → 藥水投擲：${names.join('、')} 回復 ${each} 點HP。`, 'ally');
}
function useItem(itemId) {
  const def = ITEMS[itemId];
  const row = state.inventory.find(r => r.item === itemId && !r.instanceId);
  if (!def || !row) return false;
  if (!_allyActing && !(state.hp > 0) && def.type === 'consumable') { logMsg('⚠️ 倒下時不能使用消耗品。'); return false; }
  if (typeof TAME_TO_PET !== 'undefined' && TAME_TO_PET[itemId]) return tryTamePet(itemId);
  if (isHatchableEgg(itemId)) return hatchPetEgg(itemId);
  if (def.type === 'consumable' || def.type === 'material') {
    if (def.hairPick) {
      if (typeof openHairPick === 'function') openHairPick(itemId);
      return true;
    }
    if (def.relicPick) {   // 信物箱：先挑再開（js/godly_mats.js）
      if (typeof openRelicPick === 'function') openRelicPick();
      return true;
    }
    // 吉芬魔法大賽 12 精煉方塊（T51 第 6 期）
    if (itemId === 'geffen_refine_cube' && typeof useGmtRefineCube === 'function') return useGmtRefineCube();
    if (def.warpToSave) return useButterflyWing(itemId);   // 蝴蝶翅膀：回儲存點
    if (def.converterEle) return useConverter(itemId);   // 肯貝特
    if (def.clearMapHate) return useHateTicket(itemId);   // 贖罪券（js/map_hate.js）
    /* 天地樹葉子（#83）：扶起倒地的隊友。沒有人倒地就不消耗——
       這條要放在最前面，因為它沒有 heal/restoreSp 那些欄位，
       走到下面會被當成「沒有可以使用的效果」擋掉。 */
    if (def.reviveAlly) {
      const down = allyList().find(a => a && a._downed);
      if (!down) { logMsg('⚠️ 目前沒有倒地的隊友。'); return false; }
      const ok = reviveAlly(down);
      if (ok) saveGame();
      return ok;
    }
    const candy = EXP_DROP_CANDY[itemId];
    if (candy) {
      if (candy.maxBase && state.baseLevel > candy.maxBase) {
        logMsg(`⚠️ ${def.name}：基礎等級 ${candy.maxBase} 以下才能使用。`);
        return false;
      }
      const ms = candy.durMin * 60000;
      const push = (kind, mult, suffix) => {
        state.buffs = state.buffs.filter(b => b.type !== kind);
        state.buffs.push({
          type: kind, mult: mult, msRemaining: ms,
          skillId: 'candy_' + itemId + suffix,
        });
      };
      push(candy.kind, candy.mult, '');
      if (candy.also) push(candy.also.kind, candy.also.mult, '_also');
      removeItem(itemId, 1);
      recomputeDerived(false);
      const bits = [`${candy.kind} ×${candy.mult.toFixed(2)}`];
      if (candy.also) bits.push(`${candy.also.kind} ×${candy.also.mult.toFixed(2)}`);
      logMsg(`📖 使用了 ${def.name}：${bits.join('、')}，持續 ${candy.durMin} 分鐘。`);
      saveGame();
      return true;
    }
    /* 箱子：開出一件隨機道具。裝備一律進背包不自動穿，
       不然抽到武器會把身上那把換掉（而且個體化裝備的插卡會跟著消失）。 */
    if (def.boxOpen) {
      const roll = rollBox(def.boxOpen);
      if (!roll) { logMsg(`⚠️ ${def.name} 打不開（道具池是空的）。`); return false; }
      const got = roll.id;
      removeItem(itemId, 1);
      addItem(got, roll.qty, 'box');
      if (typeof questCount === 'function') questCount('box', 1);
      const g = ITEMS[got];
      const kind = CARDS[got] ? bossCardKind(got) : null;
      const rare = isRareGain(got);
      const tag = kind === 'mvp' ? '👑👑 MVP 卡片！' : kind === 'miniBoss' ? '👑 迷你王卡片！' : '📦';
      const price = (!CARDS[got] && g.sell >= 250) ? `（售價 ${g.sell.toLocaleString()}z）` : '';
      logMsg(`${tag} 打開 ${def.name}，獲得了 ${g.name}${roll.qty > 1 ? ' ×' + roll.qty : ''}${price}！`, 'loot');
      if (typeof showItemGain === 'function') showItemGain([{ id: got, qty: roll.qty, rare }], def.name);
      saveGame();
      return true;
    }
    /* 四種屬性抵抗藥水（#72）：本作原本是完全沒有效果的雜物道具。
       使用者 2026-08-10 指定綁在配藥的等級上——Lv5 火／Lv6 水／Lv7 地／Lv8 風，
       沒點到就用不了（官方這四瓶本來就是鍊金術士配出來的東西）。
       減傷併進 `cardEleDmgReduce`，那桶已經有八個消費者。 */
    if (def.eleResist) {
      const need = ELE_RESIST_PHARMACY_LV[def.eleResist.element];
      if ((state.pharmacyLv || 0) < need) {
        logMsg(`⚠️ ${def.name}：需要配藥 Lv${need} 才能使用。`);
        return false;
      }
      removeItem(itemId, 1);
      state.buffs = state.buffs.filter(b => b.skillId !== 'resist_' + def.eleResist.element);
      state.buffs.push({
        type: 'eleresist', element: def.eleResist.element, mult: 1,
        reducePct: def.eleResist.pct, msRemaining: def.eleResist.sec * 1000,
        skillId: 'resist_' + def.eleResist.element,
      });
      recomputeDerived(false);
      logMsg(`🧪 使用了 ${def.name}，${ELEMENT_NAMES[def.eleResist.element]}屬性傷害 −${def.eleResist.pct}%，持續 ${Math.round(def.eleResist.sec / 60)} 分鐘。`);
      saveGame();
      return true;
    }
    /* 素質料理（使用者 2026-11-14，官方 sc_start SC_<素質>FOOD,1200000,N）：同素質只留一個、20 分鐘；
       附帶的百分比回復照常結算 */
    if (def.foodStat) {
      const { stat, val } = def.foodStat;
      removeItem(itemId, 1);
      state.buffs = state.buffs.filter(b => !(b.type === 'foodstat' && b.stat === stat));
      state.buffs.push({ type: 'foodstat', stat, flatBonus: val, mult: 1, msRemaining: FOOD_STAT_SEC * 1000, buffName: def.name, itemId });
      if (def.healPct) state.hp = Math.min(state.maxHp, state.hp + Math.round(state.maxHp * def.healPct / 100));
      if (def.restoreSpPct) state.sp = Math.min(state.maxSp, state.sp + Math.round(state.maxSp * def.restoreSpPct / 100));
      recomputeDerived(false);
      logMsg(`🍖 吃了 ${def.name}，${stat.toUpperCase()} +${val}（${FOOD_STAT_SEC / 60} 分鐘）。`);
      saveGame();
      return true;
    }
    // 攻速藥水：不是回復類，直接掛一個 aspd buff。先擋職業/等級限制
    if (def.aspdPct) {
      const block = getAspdPotionBlockReason(itemId);
      if (block) { logMsg(`⚠️ ${def.name}：${block}。`); return false; }
      const dur = def.aspdDuration || 1800;
      // 同類型只留一個，避免疊到爆
      state.buffs = state.buffs.filter(b => b.type !== 'aspd' || !b.fromPotion);
      state.buffs.push({ type: 'aspd', mult: 1 + def.aspdPct / 100, msRemaining: dur * 1000, fromPotion: true });
      removeItem(itemId, 1);
      recomputeDerived(false);
      logMsg(`🧪 使用了 ${def.name}，攻速 +${def.aspdPct}%（${Math.round(dur / 60)} 分鐘）。`);
      saveGame();
      return true;
    }
    // HP 與 SP 要各自判斷：蜂蜜／蜂膠／天地樹果實這類是兩種都回，不能用 else if
    let healed = false;
    // 百分比回復（官方的 percentheal，例：巧克力球 HP/SP 各 10%）。
    // 這類不吃「快速恢復／禪心」那種道具效果加成——官方就是照最大值算的。
    if (def.healPct) {
      state.hp = Math.min(state.maxHp, state.hp + Math.round(state.maxHp * def.healPct / 100));
      healed = true;
    }
    if (def.restoreSpPct) {
      state.sp = Math.min(state.maxSp, state.sp + Math.round(state.maxSp * def.restoreSpPct / 100));
      healed = true;
    }
    if (def.heal) {
      /* 快速恢復（技能）是所有 HP 道具通吃的加成；
         卡片那批（啤酒企鵝的果汁 +50%、雪怪的冰淇淋 +100%）是**指定道具**才生效，
         所以另外查一張 道具id → 加成% 的表，兩者相加。 */
      const perItemPct = (state.itemHealBonus && state.itemHealBonus[itemId]) || 0;
      // itemHealPct：所有回復道具的回復量（rAthena bAddItemHealRate,N）
      const allItemPct = getCardBonus('itemHealPct') || 0;
      const boostedHeal = Math.round(def.heal * (1 + ((state.hpItemEffectBonusPct || 0) + perItemPct + allItemPct) / 100));
      state.hp = Math.min(state.maxHp, state.hp + boostedHeal);
      sharePotionHeal(boostedHeal);
      healed = true;
    }
    if (def.restoreSp) {
      // 禪心：SP恢復道具效果+10%~100%
      const boosted = Math.round(def.restoreSp * (1 + ((state.spItemEffectBonusPct || 0) + (getCardBonus('itemSpHeal_' + itemId) || 0)) / 100));
      state.sp = Math.min(state.maxSp, state.sp + boosted);
      healed = true;
    }
    /* 沒有任何結構化效果就**不要消耗掉**。

       這裡以前是「desc 出現『恢復\d+』就照抄數字，只出現『恢復』兩字就固定回 50 HP」。
       `ITEMS` 有 18,845 個 consumable/material 沒有回復欄位，其中 502 個 desc 帶「恢復」，
       而數字規則命中的 182 個**幾乎全是卡片**（「擊殺昆蟲系魔物時 SP 可恢復5」）——
       等於把一張卡片吃掉換 5 點 HP。剩下 18,343 個連字樣都沒有的，
       舊碼一樣走到最後的 removeItem()，用一次就無聲蒸發。
       真正會回血的食材已由 tools/backfill_item_heal.js 從官方 item_db 補上 heal/restoreSp。 */
    if (!healed) {
      logMsg(`⚠️ ${def.name} 沒有可以使用的效果。`);
      return false;
    }
    removeItem(itemId, 1);
    logMsg(`使用了 ${def.name}。`);
    saveGame();
    return true;
  }
  if (def.type === 'weapon' || def.type === 'armor') {
    equipItem(itemId);
    return true;
  }
  return false;
}
/* 頭飾佔哪些位置：回傳含 t（頭上）m（頭中）b（頭下）的字串。
   說明有寫「頭上／頭中／頭下」就照說明；寫「上方」「中段」或沒寫的照 HEAD_POS（js/head_pos.js，rAthena Locations）。
   都查不到當頭上。穿戴與部位轉蛋共用 */
function headgearPos(def) {
  if (!def) return '';
  if (typeof HEAD_POS !== 'undefined' && HEAD_POS[def.id]) return HEAD_POS[def.id];
  const d = def.desc || '';
  // 先看「位置：」那一段（頭上中、中上層、上/下端…都認得；2026-12-19 跟官方比對 1,224 件只差 5 件），沒寫才找整段說明
  const m = /位置\s*[:：]\s*(.*?)(?=\s|重量|$)/.exec(d);
  const x = m ? m[1] : '';
  return (/[上頂]/.test(x) ? 't' : '') + (/中/.test(x) ? 'm' : '') + (/下/.test(x) ? 'b' : '')
    || (d.includes('頭上') ? 't' : '') + (d.includes('頭中') ? 'm' : '') + (d.includes('頭下') ? 'b' : '') || 't';
}
/* 頭飾佔的格子，最上面那格放裝備本身（state.equip），其餘格只是被佔住（使用者 2026-12-19：比照官方，
   以前中上層的頭飾只佔一格，頭上還能再戴一頂）。資料只存一份，素質才不會算兩次 */
const HEAD_SLOT_OF = { t: 'head_top', m: 'head_mid', b: 'head_bottom' };
function headSlotsOf(itemId) {
  const d = itemId ? ITEMS[itemId] : null;
  return d && d.armorType === 'headgear' ? [...headgearPos(d)].map(c => HEAD_SLOT_OF[c]) : [];
}
// 這一格實際上是哪一格的裝備佔著（畫面用）；沒有就回自己
function headOwnerSlot(slot) {
  if (!Object.values(HEAD_SLOT_OF).includes(slot) || state.equip[slot]) return slot;
  return Object.values(HEAD_SLOT_OF).find(s => headSlotsOf(getEquipBaseItemId(s)).includes(slot)) || slot;
}
// 要穿 itemId 的話，哪幾格的頭飾得先卸下
function headConflicts(itemId) {
  const need = headSlotsOf(itemId);
  return need.length ? Object.values(HEAD_SLOT_OF).filter(s => headSlotsOf(getEquipBaseItemId(s)).some(x => need.includes(x))) : [];
}
/* 舊存檔：放錯格的移到最上面那格；兩頂搶同一格的留上面那頂，另一頂回背包 */
function fixHeadgearSlots() {
  const taken = new Set(), on = {};
  Object.values(HEAD_SLOT_OF).forEach(slot => {
    const ref = state.equip[slot];
    if (!ref) return;
    const id = getEquipBaseItemId(slot), need = headSlotsOf(id);
    if (!need.length) { taken.add(slot); on[slot] = ref; state.equip[slot] = null; return; }
    if (need.some(s => taken.has(s))) {
      returnEquipToInventory(slot);
      logMsg(`🎒 ${ITEMS[id].name} 跟另一件頭飾佔到同一格，已放回背包。`);
      return;
    }
    need.forEach(s => taken.add(s));
    on[need[0]] = ref;
    state.equip[slot] = null;
  });
  Object.assign(state.equip, on);
}
// 決定某個道具會裝到哪個欄位；equipItem（普通堆疊）跟 equipInstance（個體裝備）共用同一套判斷
function resolveEquipSlotFor(itemId) {
  const def = ITEMS[itemId];
  if (!def) return null;
  if (def.type === 'shadow') return def.shadowSlot || null;   // 影子裝備：資料直接寫部位

  let slot;
  if (def.type === 'weapon') {
    if (isTwoHanded(itemId)) {
      slot = 'weapon';
    } else if (!state.equip.weapon) {
      slot = 'weapon';
    } else if (canDualWield(state.jobId) && !isTwoHanded(getEquipBaseItemId('weapon'))) {
      // 主手已有單手武器，且職業支援雙持 → 放入左手（副手武器）
      slot = 'shield';
    } else {
      slot = 'weapon';
    }
  } else if (def.type === 'armor') {
    switch (def.armorType) {
      case 'headgear': slot = headSlotsOf(itemId)[0]; break;   // 佔多格的放最上面那格
      case 'shield': slot = 'shield'; break;
      case 'garment': slot = 'garment'; break;
      case 'footgear': slot = 'footgear'; break;
      case 'accessory':
        if (!state.equip.accessory1) slot = 'accessory1';
        else if (!state.equip.accessory2) slot = 'accessory2';
        else slot = 'accessory1';
        break;
      default: slot = 'armor'; break;
    }
  } else {
    return null;
  }
  return slot;
}

// 檢查攻速藥水是否可用（依道具 reqJob / reqLevel 判斷）
function getAspdPotionBlockReason(itemId) {
  const def = ITEMS[itemId];
  if (!def) return '道具不存在';
  if (def.reqLevel && state.baseLevel < def.reqLevel) return `需要等級 ${def.reqLevel}`;
  if (def.reqJob && def.reqJob.length) {
    const chain = getAllLearnedJobs();
    if (!chain.some(j => def.reqJob.includes(j))) {
      return `${currentJob().name}無法使用此藥水`;
    }
  }
  /* 道具資料沒寫的限制補在 ASPD_POTIONS（js/data.js）：覺醒藥水 Lv40、服事／祭司不可。
     以前 data.js 另有一支同名 aspdPotionBlockReason 讀這張表，被這裡的同名函式蓋掉，限制等於沒有。 */
  const rule = typeof ASPD_POTIONS !== 'undefined' && ASPD_POTIONS[itemId];
  if (rule) {
    if (rule.minLevel && state.baseLevel < rule.minLevel) return `需要等級 ${rule.minLevel}`;
    if (rule.excludeJobs && rule.excludeJobs.includes(state.jobId)) return `${currentJob().name}無法使用此藥水`;
  }
  return null;
}
function aspdPotionBlockReason(itemId){ return getAspdPotionBlockReason(itemId); }

/* ---------------- 裝備限制 ----------------
   兩道關卡：
   1. reqJob（道具自己寫的職業限制）—— 用整條職業鏈比對，二轉能穿一轉的裝備
   2. 官方攻速表 —— 表裡沒有這種武器分類就是這個職業不能拿
      （初心者表裡沒有 bow → 新手不能拿弓；法師只有 dagger/rod → 不能拿劍與弓）
   還有等級限制 reqLevel。回傳 null 表示可以裝，否則回傳擋下來的原因。
------------------------------------------------- */
/* 職業／階級／性別限制（不含等級與武器分類）。回傳 null＝可以，否則回傳原因。
   reqJobs（js/item_identity.js 由 rAthena 產生）：精確比對目前職業；三轉以上用最近的範圍內祖先
   （ITEM_JOB_SCOPE 只到進階二轉）。沒有 reqJobs 的道具沿用舊的 reqJob 整條鏈比對。 */
function itemJobKey(jobId) {
  if (typeof ITEM_JOB_SCOPE === 'undefined') return jobId;
  let j = jobId;
  while (j && !ITEM_JOB_SCOPE.includes(j)) j = JOB_TREE[j] && JOB_TREE[j].parent;
  return j || jobId;
}
function itemJobBlock(d) {
  if (d.reqJobs) {
    if (!d.reqJobs.includes(itemJobKey(state.jobId))) return `${currentJob().name}無法裝備這件道具。`;
  } else if (d.reqJob && d.reqJob.length) {
    if (!getAllLearnedJobs().some(j => d.reqJob.includes(j))) return `${currentJob().name}無法裝備這件道具。`;
  }
  if (d.reqUpper && !((state.rebirthCount || 0) > 0)) return '轉生後才能裝備。';
  if (d.reqThird && !isTier3()) return '三轉後才能裝備。';
  if (d.reqGender && d.reqGender !== (state.gender === 'female' ? 'Female' : 'Male')) {
    return d.reqGender === 'Male' ? '限男性角色裝備。' : '限女性角色裝備。';
  }
  return null;
}
function equipBlockReason(itemId) {
  const d = ITEMS[itemId];
  if (!d) return '道具不存在。';
  const reqLv = d.reqLevel ? Math.min(d.reqLevel, 200) : 0;
  if (reqLv && state.baseLevel < reqLv) {
    return `需要基本等級 ${reqLv}（目前 ${state.baseLevel}）。`;
  }
  const jobBlock = itemJobBlock(d);
  if (jobBlock) return jobBlock;
  if (d.type === 'weapon' && !jobCanUseWeapon(state.jobId, itemId)) {
    // WEAPON_TYPE_LABELS 定義在 ui.js，引擎單獨跑（測試）時可能不存在
    const label = (typeof WEAPON_TYPE_LABELS !== 'undefined' && WEAPON_TYPE_LABELS[d.weaponType]) || '這類武器';
    return `${currentJob().name}不能使用${label}。`;
  }
  return null;
}

// 裝備前的共通檢查與讓位處理；回傳 false 表示不能裝
function prepareEquipSlot(slot, itemId) {
  // 雙手武器：裝備時自動卸下左手欄位（盾牌或副手武器）
  if (slot === 'weapon' && isTwoHanded(itemId) && state.equip.shield) {
    const offName = getItemDisplayName(getEquipBaseItemId('shield'));
    returnEquipToInventory('shield');
    logMsg(`雙手武器無法搭配左手裝備，卸下了 ${offName}。`);
  }
  // 頭飾佔到同一格的先卸下（中上層的頭飾會擠掉頭上和頭中）
  headConflicts(itemId).filter(s => s !== slot).forEach(s => {
    const id = getEquipBaseItemId(s);
    returnEquipToInventory(s);
    logMsg(`${ITEMS[itemId].name} 會佔到${EQUIP_SLOT_NAMES[s]}，卸下了 ${ITEMS[id].name}。`);
  });
  // 左手欄位：如果目前武器是雙手武器，無法裝備
  if (slot === 'shield' && isTwoHanded(getEquipBaseItemId('weapon'))) {
    logMsg(`⚠️ 雙手武器無法搭配盾牌！`);
    return false;
  }
  return true;
}

/* ---------------- 裝備比較 ----------------
   換上這一件之後 ATK/DEF 等等會變成多少。

   作法是「暫時穿上去、重算、讀數字、還原」，而不是自己加減裝備欄位——
   因為精煉加成、卡片加成、條件式加成（#19）、素質衍生的 ATK 全都繞在
   recomputeDerived() 裡，手算一定會跟實際打出來的數字對不上。
   recomputeDerived(false) 除了把 HP/SP 夾回上限之外沒有其他副作用
   （不寫存檔、不寫訊息、不重繪），HP/SP 這裡自己備份還原。

   itemId 給普通堆疊裝備，instanceId 給精煉／插卡過的個體裝備（兩者擇一）。
   不在背包裡的那一件（倉庫、交易所）給 look＝{ refine, cards }，暫時當成個體算。
   回傳 null 代表這件穿不上（職業／等級擋住，或根本不是裝備）。 */
const EQUIP_PREVIEW_FIELDS = [
  ['_totalStr', 'STR'], ['_totalAgi', 'AGI'], ['_totalVit', 'VIT'], ['_totalInt', 'INT'], ['_totalDex', 'DEX'], ['_totalLuk', 'LUK'],
  ['atk', 'ATK'], ['matk', 'MATK'], ['def', 'DEF'], ['mdef', 'MDEF'],
  ['maxHp', '最大HP'], ['maxSp', '最大SP'],
  ['hit', '命中'], ['flee', '迴避'], ['critRate', '暴擊率'], ['aspd', '攻速'],
];
/* 清單一次比很多件（背包、裝備頁）：結果記住，角色狀態沒變就直接拿來用。
   不比對的欄位＝打怪時一直在變、又不影響能力值的；沒列到的欄位變了只是重算一次，不會顯示舊數字。
   instances 只看身上穿的，不然賣掉一件就全部重算。 */
const EQUIP_PREVIEW_SKIP = new Set(['hp', 'sp', 'gold', 'baseExp', 'jobExp', 'inventory', 'instances', 'monster', 'monsters', 'mobField', 'groundUnits',
  'allies', 'codex', 'achievements', 'huntBoard', 'periodQuest', 'liveRate', 'dpsTracker', 'monsterIdCounter', 'cooldowns', 'casting', 'acdUntil', 'acdFrom',
  'lastAttackTime', 'attackAccumulator', 'lastActiveAt', 'lastExpAt', 'lastLootAt', 'worldX', 'worldY', 'roamDir', 'spiritRefillAt', 'songProcReadyAt',
  'autoSkillConfig', 'autoSellConfig', 'lockedItems']);
let _equipPreview = { st: null, sig: '', map: new Map(), on: false };
function equipPreviewSig() {
  const o = {};
  for (const k in state) if (!EQUIP_PREVIEW_SKIP.has(k) && !/^_(last|walk|target|proc|dodge|manual|gvg|saw|prev|no)/.test(k)) o[k] = state[k];
  const guild = typeof isGuildMember === 'function' && isGuildMember(state) ? guildData() : null;
  return JSON.stringify([o, Object.values(state.equip || {}).map(id => (state.instances || {})[id] || 0),
    guild && [guild.lv, guild.skills, guild.recruits], Math.floor((gameNow() + 8 * 3600e3) / 864e5)]);
}
function equipPreviewKey(itemId, instanceId, look) {
  if (instanceId) { const i = state.instances && state.instances[instanceId]; return i ? JSON.stringify(i) : null; }
  return look && (look.refine > 0 || (look.cards || []).length) ? null : itemId;
}
/* rows＝[{ item, instanceId }]。fn 執行期間 previewEquipDelta 會用記住的結果 */
function withEquipPreviews(rows, fn) {
  const p = _equipPreview;
  let sig = null;
  try { sig = equipPreviewSig(); } catch (e) { /* 比不了就照舊逐件算 */ }
  if (sig == null) return fn();
  if (p.st !== state || p.sig !== sig || p.map.size > 3000) Object.assign(p, { st: state, sig, map: new Map() });
  const jobs = [];
  rows.forEach(r => {
    const key = equipPreviewKey(r.item, r.instanceId);
    if (key == null || p.map.has(key)) return;
    p.map.set(key, null);
    const slot = equipPreviewSlot(r.item);
    if (slot) jobs.push({ key, slot, item: r.item, on: r.instanceId || r.item });
  });
  if (jobs.length) {   // 全部算完才還原一次，不用每件都還原
    try { equipPreviewRun(jobs).forEach((v, i) => p.map.set(jobs[i].key, v)); }
    catch (e) { p.map = new Map(); throw e; }
  }
  p.on = true;
  try { return fn(); } finally { p.on = false; }
}
function equipPreviewSlot(itemId) {
  const def = ITEMS[itemId];
  if (!def || (def.type !== 'weapon' && def.type !== 'armor') || equipBlockReason(itemId)) return null;
  return resolveEquipSlotFor(itemId) || null;
}
/* jobs＝[{ slot, item, on }]，on 是要放進裝備欄的編號；回傳同順序的 { slot, changes } */
function equipPreviewRun(jobs) {
  const snap = () => {
    const o = {};
    EQUIP_PREVIEW_FIELDS.forEach(([k]) => { o[k] = state[k]; });
    return o;
  };
  const before = snap(), savedEquip = state.equip, savedHp = state.hp, savedSp = state.sp;
  try {
    return jobs.map(({ slot, item, on }) => {
      state.equip = Object.assign({}, savedEquip);
      // 雙手武器會佔掉左手，比較時也要把盾牌拿下來，不然會多算一份盾的 DEF
      if (slot === 'weapon' && isTwoHanded(item)) state.equip.shield = null;
      headConflicts(item).forEach(s => { state.equip[s] = null; });
      state.equip[slot] = on;
      state.hp = savedHp; state.sp = savedSp;
      recomputeDerived(false);
      const after = snap();
      const changes = EQUIP_PREVIEW_FIELDS
        .map(([k, label]) => ({ key: k, label, before: before[k] || 0, after: after[k] || 0 }))
        .map(c => Object.assign(c, { delta: Math.round(c.after) - Math.round(c.before) }))
        .filter(c => c.delta !== 0);
      return { slot, changes };
    });
  } finally {
    state.equip = savedEquip;
    state.hp = savedHp; state.sp = savedSp;
    recomputeDerived(false);
    state.hp = savedHp; state.sp = savedSp;
  }
}
function previewEquipDelta(itemId, instanceId, look) {
  if (!state) return null;
  if (_equipPreview.on && _equipPreview.st === state) {
    const key = equipPreviewKey(itemId, instanceId, look);
    if (key != null && _equipPreview.map.has(key)) return _equipPreview.map.get(key);
  }
  if (instanceId) {
    const inst = state.instances && state.instances[instanceId];
    if (!inst) return null;
    itemId = inst.item;
  } else if (look && (look.refine > 0 || (look.cards || []).length)) {
    instanceId = '_preview';
  }
  const slot = equipPreviewSlot(itemId);
  if (!slot) return null;
  try {
    if (instanceId === '_preview') state.instances._preview = { item: itemId, refine: look.refine || 0, cards: (look.cards || []).slice() };
    return equipPreviewRun([{ slot, item: itemId, on: instanceId || itemId }])[0];
  } finally {
    delete state.instances._preview;
  }
}

function equipItem(itemId) {
  const def = ITEMS[itemId];
  if (!def) return false;
  const block = equipBlockReason(itemId);
  if (block) { logMsg(`⚠️ ${block}`); return false; }
  const slot = resolveEquipSlotFor(itemId);
  if (!slot) return false;
  if (!prepareEquipSlot(slot, itemId)) return false;

  removeItem(itemId, 1);
  const hadOldWeapon = !!state.equip[slot] && slot === 'weapon';
  returnEquipToInventory(slot);   // 原本穿的那件（不管普通或個體）連同它的精煉/卡片一起回背包
  if (hadOldWeapon) {
    const had = state.buffs.some(b => b.type === 'eleweapon');
    state.buffs = state.buffs.filter(b => b.type !== 'eleweapon');
    if (had) logMsg('🔮 更換武器，舊的肯貝特附魔/屬性附加已解除。');
  }
  state.equip[slot] = itemId;
  recomputeDerived(false);
  logMsg(`裝備了 ${def.name}。`);
  // 換上弓／樂器／鞭時順手把箭種挑好，不用等下一次心跳（#129）
  if (slot === 'weapon') ensurePlayerAmmo();
  saveGame();
  return true;
}

 // 裝備背包裡的個體裝備（精煉過或插過卡的那一件）
function equipInstance(instanceId) {
  const inst = state.instances && state.instances[instanceId];
  if (!inst) return false;
  if (state.inventory.findIndex(r => r.instanceId === instanceId) === -1) return false;
  const itemId = inst.item;
  const def = ITEMS[itemId];
  if (!def) return false;
  const block = equipBlockReason(itemId);
  if (block) { logMsg(`⚠️ ${block}`); return false; }
  const slot = resolveEquipSlotFor(itemId);
  if (!slot) return false;
  if (!prepareEquipSlot(slot, itemId)) return false;

  // 讓位可能動到背包，重新定位這一行再移除
  const idx = state.inventory.findIndex(r => r.instanceId === instanceId);
  if (idx !== -1) state.inventory.splice(idx, 1);
  const hadOldWeapon2 = !!state.equip[slot] && slot === 'weapon';
  returnEquipToInventory(slot);
  if (hadOldWeapon2) {
    const had = state.buffs.some(b => b.type === 'eleweapon');
    state.buffs = state.buffs.filter(b => b.type !== 'eleweapon');
    if (had) logMsg('🔮 更換武器，舊的肯貝特附魔/屬性附加已解除。');
  }
  state.equip[slot] = instanceId;
  recomputeDerived(false);
  logMsg(`裝備了 ${describeInstance(inst)}。`);
  saveGame();
  return true;
}

function unequipItem(slotKey) {
  if (!state.equip[slotKey]) return false;
  const baseItemId = getEquipBaseItemId(slotKey);
  const def = ITEMS[baseItemId];
  // 插著卡也能正常卸下——卡片是跟著這一件裝備走的，會一起回到背包，不會變成孤兒
  returnEquipToInventory(slotKey);
  if (slotKey === 'weapon') {
    const had = state.buffs.some(b => b.type === 'eleweapon');
    state.buffs = state.buffs.filter(b => b.type !== 'eleweapon');
    if (had) logMsg('🔮 武器已卸下，肯貝特武器附魔/屬性附加效果已解除。');
  }
  recomputeDerived(false);
  logMsg(`卸下了 ${def ? def.name : '裝備'}。`);
  saveGame();
  return true;
}

/* ---------------- 原石合成 ----------------
   神之金屬原石 ×5 → 神之金屬、鋁原石 ×5 → 鋁。免費，隨時可做。
------------------------------------------------- */
function synthesizeOre(key) {
  const r = ORE_SYNTHESIS[key];
  if (!r) return false;
  if (getItemQty(r.from) < r.need) {
    logMsg(`⚠️ ${ITEMS[r.from].name} 不足 ${r.need} 個。`);
    return false;
  }
  removeItem(r.from, r.need);
  addItem(r.to, 1, 'craft');
  logMsg(`⚒️ ${ITEMS[r.from].name} ×${r.need} 合成出 ${ITEMS[r.to].name} ×1！`);
  saveGame();
  return true;
}
/* 一次把湊得滿的份數全部合成（#148）。

   原石是五個換一個，掛機一晚回來動輒好幾百個——一次一次點要點六十下，
   而且每點一次都寫一行紀錄，戰鬥紀錄整頁被推走。
   所以這裡**先算好份數再一次結算**，訊息只留一行。
   除不盡的餘數留在背包裡，不會被吞掉。 */
function synthesizeOreAll(key) {
  const r = ORE_SYNTHESIS[key];
  if (!r) return 0;
  const n = Math.floor(getItemQty(r.from) / r.need);
  if (n < 1) {
    logMsg(`⚠️ ${ITEMS[r.from].name} 不足 ${r.need} 個。`);
    return 0;
  }
  removeItem(r.from, n * r.need);
  addItem(r.to, n, 'craft');
  logMsg(`⚒️ ${ITEMS[r.from].name} ×${n * r.need} 合成出 ${ITEMS[r.to].name} ×${n}！`);
  saveGame();
  return n;
}

/* ---------------- 裝備精煉 ---------------- */
// 身上那件直接消失（精煉爆掉），不回背包
function breakEquippedItem(slotKey) {
  const ref = state.equip[slotKey];
  if (!ref) return;
  state.equip[slotKey] = null;
  if (state.instances) delete state.instances[ref];
  if (slotKey === 'weapon') state.buffs = state.buffs.filter(b => b.type !== 'eleweapon');   // 跟卸下武器一樣解除附魔
}
// 注意：操作對象是「裝備欄位」，精煉結果掛在那一件裝備的個體紀錄上，跟背包裡同名的其他份無關
function refineItem(slotKey, materialType, useBless) {
  const itemId = getEquipBaseItemId(slotKey);
  if (!itemId) return false;
  const currentLevel = getRefinementLevel(slotKey);
  if (currentLevel >= REFINEMENT_MAX) {
    logMsg(`⚠️ ${ITEMS[itemId].name} 已達最大精煉等級 +${REFINEMENT_MAX}！`);
    return false;
  }

  const item = ITEMS[itemId];
  // 影子裝備照防具精煉（鋁、防具成功率）；官方影子精煉表到手再改（2026-11-24）
  const isArmor = item.type === 'armor' || item.type === 'shadow';
  const weaponLv = isArmor ? 0 : getRefineWeaponLv(item);

  // 檢查材料是否適用
  const mat = REFINEMENT_MATERIALS[materialType];
  if (!mat) { logMsg('⚠️ 無效的精煉材料。'); return false; }
  if (isArmor && !mat.usableArmor) { logMsg(`⚠️ ${mat.name} 不能用於防具精煉。`); return false; }
  if (!isArmor && !mat.usableWeaponLv.includes(weaponLv)) {
    logMsg(`⚠️ ${mat.name} 不能用於 Lv${weaponLv} 武器精煉。`);
    return false;
  }
  if (mat.minLevel && currentLevel < mat.minLevel) {
    logMsg(`⚠️ ${mat.name} 只能用在 +${mat.minLevel} 以上。`);
    return false;
  }

  // 檢查材料庫存
  const invRow = state.inventory.find(r => r.item === mat.id && !r.instanceId);
  if (!invRow || invRow.qty < 1) {
    logMsg(`⚠️ 你沒有 ${mat.name}。`);
    return false;
  }

  const cost = getRefinementCost(currentLevel);
  if (state.gold < cost) {
    logMsg(`⚠️ 鋅幣不足，精煉需要 ${cost.toLocaleString()} 鋅幣。`);
    return false;
  }

  // 鐵匠的祝福（T28）：只在有規定數量的精煉度能用，不夠就不精煉
  const blessNeed = useBless ? getBlacksmithBlessNeed(currentLevel) : 0;
  if (useBless && !blessNeed) { logMsg(`⚠️ +${currentLevel} 不能使用鐵匠的祝福。`); return false; }
  if (blessNeed && getItemQty('blacksmith_blessing') < blessNeed) {
    logMsg(`⚠️ 鐵匠的祝福不足，需要 ${blessNeed} 個。`);
    return false;
  }

  // 扣除材料和費用（祝福成敗都會消耗）
  removeItem(mat.id, 1);
  if (typeof questCount === 'function') questCount('refine', 1);
  if (blessNeed) removeItem('blacksmith_blessing', blessNeed);
  state.gold -= cost;

  /* 計算成功率。

     武器精煉（#60）是本作第一個「玩家技能改動系統參數」的技能——
     精煉系統本來完全封閉（只看精煉度、武器等級、材料），這裡開一個口子。
     官方那條「不必跑去找 NPC」的價值本作天生沒有（本來就是在裝備分頁自己按），
     所以只留成功率加成：使用者指定 Lv10 給 +10%。
     加在最後而不是乘上去，官方那 +0.5%/級也是加法。 */
  const successRate = Math.min(100,
    getRefinementSuccessRate(currentLevel, weaponLv, materialType) + (state.refineBonusPct || 0));
  const safeLevel = getRefinementSafeLevel(weaponLv, isArmor);
  const inst = state.instances[getOrCreateEquipInstance(slotKey)];

  if (rng() * 100 < successRate) {
    // 成功
    inst.refine = currentLevel + 1;
    logMsg(`🔨 精煉成功！${item.name} 提升至 +${currentLevel + 1}！`);
    if (typeof announceMyRefine === 'function') announceMyRefine(slotKey, item.name, currentLevel + 1);   // +9 以上全服公告
    if (typeof playEventSfx === 'function') playEventSfx('refine');
    recomputeDerived(false);
    saveGame();
    return true;
  } else {
    // 失敗
    const penalty = getRefinementFailPenalty(materialType);
    if (blessNeed) {
      logMsg(`💥 精煉失敗！${item.name} 維持 +${currentLevel}。鐵匠的祝福保護了裝備！`);
    } else if (penalty === 'minus1') {
      // 高密度礦石：只 -1，不損壞
      inst.refine = currentLevel - 1;
      logMsg(`💥 精煉失敗！${item.name} 降至 +${currentLevel - 1}，${mat.name}保住了裝備。`);
    } else if (rng() * 100 < getRefinementBreakPct(currentLevel, safeLevel, materialType)) {
      // 爆裝：裝備連同插著的卡片、附魔一起消失
      const cards = (inst.cards || []).filter(id => CARDS[id]).map(id => CARDS[id].name);
      breakEquippedItem(slotKey);
      logMsg(`💥 精煉失敗！+${currentLevel} ${item.name} 爆掉了！${cards.length ? `插著的 ${cards.join('、')} 也一起消失。` : ''}`);
    } else if (currentLevel >= safeLevel) {
      // +10 以上沒爆：降 3 級
      inst.refine = Math.max(0, currentLevel - 3);
      logMsg(`💥 精煉失敗！${item.name} 降至 +${inst.refine}…`);
    } else {
      // 安全等級以下：不降級
      logMsg(`💥 精煉失敗！${item.name} 維持 +${currentLevel}。`);
    }
    maybeDeinstanceSlot(slotKey);
    recomputeDerived(false);
    saveGame();
    return false;
  }
}

// 注意：精煉度掛在裝備欄位（透過個體紀錄），參數是 slotKey 不是 itemId
function getRefinementLevel(slot) {
  const inst = getEquipInstance(slot);
  return inst ? (inst.refine || 0) : 0;
}

/* ---------------- 怪物卡片系統 ----------------
   state.equippedCards = { 裝備欄位: [卡片id, ...] }
   一個欄位可以插多張卡，張數上限по該件裝備自己的 slots 欄位（武器常見 1~3 孔）。
   卡片資料的 slot 欄位決定它能插在哪些欄位，對照表見 CARD_SLOT_TARGETS。
------------------------------------------------- */

// 卡片的 slot → 允許插入的裝備欄位
const CARD_SLOT_TARGETS = {
  weapon: ['weapon'],
  armor: ['armor'],
  shield: ['shield'],
  headgear: ['head_top', 'head_mid', 'head_bottom'],
  garment: ['garment'],
  footgear: ['footgear'],
  accessory: ['accessory1', 'accessory2'],
  any: ['weapon', 'head_top', 'head_mid', 'head_bottom', 'armor', 'shield', 'garment', 'footgear', 'accessory1', 'accessory2']
};
const EQUIP_SLOT_NAMES = {
  weapon: '武器', head_top: '頭上', head_mid: '頭中', head_bottom: '頭下', armor: '身體',
  shield: '左手', garment: '披風', footgear: '鞋子', accessory1: '飾品1', accessory2: '飾品2'
};

/* 武器只能插武器卡，不管拿在哪一手；左手那格放盾牌才能插盾牌卡（使用者 2026-12-27）。
   itemId 不給就看身上那格現在裝的 */
function cardFitsSlot(card, equipSlot, itemId) {
  if (card.slot === 'enchant') return false;   // 附魔石只能找附魔師裝（D7）
  const it = ITEMS[itemId || getEquipBaseItemId(equipSlot)];
  if (it && it.type === 'weapon') return card.slot === 'weapon' || card.slot === 'any';
  const targets = CARD_SLOT_TARGETS[card.slot] || CARD_SLOT_TARGETS.any;
  return targets.includes(equipSlot);
}
function cardSlotLabel(card) {
  const targets = CARD_SLOT_TARGETS[card.slot] || CARD_SLOT_TARGETS.any;
  if (card.slot === 'any') return '任意部位';
  if (card.slot === 'shield') return '盾牌';
  return targets.map(t => EQUIP_SLOT_NAMES[t] || t).join('／');
}
// 以前左手武器插得進盾牌卡：這種卡不算效果，讀檔或從倉庫領出時退回背包
function cardMisfitsWeapon(cardId, itemId) {
  const c = CARDS[cardId], it = ITEMS[itemId];
  return !!(c && it && it.type === 'weapon' && c.slot !== 'enchant' && !cardFitsSlot(c, 'weapon', itemId));
}
function returnMisfitCards(inst) {
  const bad = ((inst && inst.cards) || []).filter(id => cardMisfitsWeapon(id, inst.item));
  if (!bad.length) return 0;
  inst.cards = inst.cards.filter(id => !bad.includes(id));
  bad.forEach(id => codexKeepCount(id, () => addItem(id, 1, 'back')));
  logMsg(`🃏 ${ITEMS[inst.item].name} 是武器，不能插${bad.map(id => CARDS[id].name).join('、')}，已退回背包。`);
  return bad.length;
}

// 取得某欄位已插的卡片陣列（卡片存在該件裝備的個體紀錄裡，跟著裝備走）
function getEquippedCards(slot) {
  const inst = getEquipInstance(slot);
  return (inst && inst.cards) ? inst.cards : [];
}
// 全身已插的卡片，攤平成一維
function allEquippedCards() {
  const out = [];
  EQUIP_SLOTS_ALL.forEach(slot => {
    getEquippedCards(slot).forEach(id => { if (id) out.push(id); });
  });
  return out;
}
// 個體裝備的顯示字串：「+7 短劍 [3]（🃏波利卡片、瘋兔卡片）」
function describeInstance(inst) {
  if (!inst) return '';
  const name = getEquipNameWithCards(inst.item, inst.cards);
  const ref = inst.refine > 0 ? `+${inst.refine} ` : '';
  const cards = (inst.cards && inst.cards.length)
    ? `（🃏${inst.cards.map(id => CARDS[id] ? CARDS[id].name : id).join('、')}）` : '';
  const ench = (inst.enchants || []).filter(Boolean);
  const enchTxt = ench.length ? `（💠${ench.map(id => CARDS[id] ? CARDS[id].name : id).join('、')}）` : '';
  return `${ref}${name}${cards}${enchTxt}`;
}

function insertCard(equipSlot, cardId) {
  const card = CARDS[cardId];
  if (!card) return false;

  // 卡片本身不會被個體化，只找普通堆疊
  const invRow = state.inventory.find(r => r.item === cardId && !r.instanceId);
  if (!invRow || invRow.qty < 1) {
    logMsg(`⚠️ 你沒有這張卡片。`);
    return false;
  }
  const baseItemId = getEquipBaseItemId(equipSlot);
  if (!baseItemId) {
    logMsg(`⚠️ 該欄位沒有裝備。`);
    return false;
  }
  // 卡片只能插在資料指定的部位
  if (!cardFitsSlot(card, equipSlot)) {
    logMsg(`⚠️ ${card.name} 只能插在${cardSlotLabel(card)}。`);
    return false;
  }

  // 插卡數量上限 = 該件裝備自己的孔數
  const maxSlots = getEquipCardSlots(equipSlot);
  if (maxSlots <= 0) {
    logMsg(`⚠️ ${ITEMS[baseItemId].name} 沒有卡片插槽。`);
    return false;
  }
  const cur = getEquippedCards(equipSlot);
  if (cur.length >= maxSlots) {
    logMsg(`⚠️ ${ITEMS[baseItemId].name} 的 ${maxSlots} 個插槽已經滿了。`);
    return false;
  }

  removeItem(cardId, 1);
  const inst = state.instances[getOrCreateEquipInstance(equipSlot)];
  if (!inst.cards) inst.cards = [];
  inst.cards.push(cardId);
  logMsg(`🃏 將 ${card.name} 插入了${ITEMS[baseItemId].name}（${inst.cards.length}/${maxSlots}）！`);
  recomputeDerived(false);
  saveGame();
  return true;
}

/* ---------------- 附魔（D7，使用者 2026-11-14） ----------------
   全裝備最多 2 個附魔孔，跟卡片孔分開；找附魔師開孔。
   孔上有石頭也能再附魔（舊的那顆消失）。有附魔石→直接裝；沒有→花鋅幣隨機抽 ENCHANTS（照 weight）。 */
const ENCHANT_MAX_SLOTS = 2;
const ENCHANT_OPEN_COST = [200000, 1000000];   // 開第 1、2 孔
const ENCHANT_RANDOM_TOKENS = 1;   // 隨機附魔吃道館代幣（使用者 2026-11-14）
const ENCHANT_INSTALL_COST = 50000;
function enchantInfo(equipSlot) {
  const inst = getEquipInstance(equipSlot);
  return { opened: (inst && inst.enchSlots) || 0, enchants: (inst && inst.enchants) || [] };
}
function enchantPay(cost, what) {
  if ((state.gold || 0) < cost) { logMsg(`⚠️ 鋅幣不足，${what}要 ${cost.toLocaleString()}z。`); return false; }
  state.gold -= cost;
  return true;
}
function enchantOpenSlot(equipSlot) {
  const baseItemId = getEquipBaseItemId(equipSlot);
  if (!baseItemId) { logMsg('⚠️ 該欄位沒有裝備。'); return false; }
  const { opened } = enchantInfo(equipSlot);
  if (opened >= ENCHANT_MAX_SLOTS) { logMsg(`⚠️ 最多 ${ENCHANT_MAX_SLOTS} 個附魔孔。`); return false; }
  if (!enchantPay(ENCHANT_OPEN_COST[opened], '開孔')) return false;
  const inst = state.instances[getOrCreateEquipInstance(equipSlot)];
  inst.enchSlots = opened + 1;
  if (!inst.enchants) inst.enchants = [];
  logMsg(`💠 ${ITEMS[baseItemId].name} 開了第 ${inst.enchSlots} 個附魔孔。`);
  saveGame();
  return true;
}
function enchantSet(equipSlot, idx, stoneId) {
  const inst = state.instances[getOrCreateEquipInstance(equipSlot)];
  const old = inst.enchants[idx];
  inst.enchants[idx] = stoneId;
  if (inst.dropLv) inst.dropLv[idx] = 0;   // 蓋掉掉落附帶的
  const nm = id => (CARDS[id] ? CARDS[id].name : id);
  logMsg(`💠 ${ITEMS[inst.item].name} 第 ${idx + 1} 孔：${old ? nm(old) + ' → ' : ''}${nm(stoneId)}`);
  recomputeDerived(false);
  saveGame();
}
function enchantInstall(equipSlot, idx, stoneId) {
  const { opened } = enchantInfo(equipSlot);
  if (!(idx >= 0 && idx < opened)) { logMsg('⚠️ 這個附魔孔還沒開。'); return false; }
  const c = CARDS[stoneId];
  if (!c || c.slot !== 'enchant') return false;
  if (getItemQty(stoneId) < 1) { logMsg(`⚠️ 你沒有${c.name}。`); return false; }
  if (!enchantPay(ENCHANT_INSTALL_COST, '裝附魔石')) return false;
  removeItem(stoneId, 1);
  enchantSet(equipSlot, idx, stoneId);
  return true;
}
function drawEnchant() {
  const ids = Object.keys(ENCHANTS);
  const total = ids.reduce((t, k) => t + ENCHANTS[k].weight, 0);
  let r = rng() * total;
  for (const k of ids) { r -= ENCHANTS[k].weight; if (r < 0) return k; }
  return ids[ids.length - 1];
}
function enchantRandom(equipSlot, idx) {
  const { opened } = enchantInfo(equipSlot);
  if (!(idx >= 0 && idx < opened)) { logMsg('⚠️ 這個附魔孔還沒開。'); return null; }
  if (getItemQty('dojo_token') < ENCHANT_RANDOM_TOKENS) { logMsg(`⚠️ 隨機附魔要道館代幣 ×${ENCHANT_RANDOM_TOKENS}。`); return null; }
  removeItem('dojo_token', ENCHANT_RANDOM_TOKENS);
  const id = drawEnchant();
  enchantSet(equipSlot, idx, id);
  return id;
}

/* 拆卡：付 CARD_REMOVE_COST 鋅幣，卡片全部取回、裝備（含精煉、附魔）留著（使用者 2026-12-08）。
   以前是「免費但裝備損毀」。呼叫端自己先跟玩家確認。 */
const CARD_REMOVE_COST = 1000000;
function takeCardsOut(inst, where) {
  const cur = (inst && inst.cards || []).filter(Boolean);
  if (!cur.length) { logMsg(`⚠️ ${where}沒有插卡片。`); return false; }
  if ((state.gold || 0) < CARD_REMOVE_COST) { logMsg(`⚠️ 鋅幣不足，拆卡要 ${CARD_REMOVE_COST.toLocaleString()}z。`); return false; }
  state.gold -= CARD_REMOVE_COST;
  cur.forEach(id => { if (CARDS[id]) addItem(id, 1, 'back'); });
  inst.cards = [];
  const equipName = ITEMS[inst.item] ? ITEMS[inst.item].name : '裝備';
  logMsg(`🃏 花了 ${CARD_REMOVE_COST.toLocaleString()}z，從${equipName}取回了 ${cur.map(id => CARDS[id] ? CARDS[id].name : id).join('、')}。`);
  recomputeDerived(false);
  saveGame();
  return true;
}
// 拆身上那件的卡。cardIndex 已無意義（一律全取回），保留參數只為相容舊呼叫
function removeCard(equipSlot, cardIndex) {
  return takeCardsOut(getEquipInstance(equipSlot), '該欄位');
}
// 拆背包裡那件個體裝備的卡（函式名沿用舊的，裝備不再銷毀）
function destroyInstanceForCards(instanceId) {
  const inst = state.instances && state.instances[instanceId];
  if (!inst || !state.inventory.some(r => r.instanceId === instanceId)) return false;
  return takeCardsOut(inst, '這件裝備');
}

/* 卡片吸血／吸SP：赤蒼蠅（3%機率吸傷害的15%成HP）、德古拉伯爵（10%機率吸5%成SP）。
   兩張都寫「物理攻擊時」，所以只掛在普通攻擊命中之後，技能傷害不觸發。 */
function applyCardLeech(dmg) {
  if (!dmg || dmg <= 0) return;
  if (state.cardLifeStealChance && rng() * 100 < state.cardLifeStealChance) {
    const heal = Math.max(1, Math.round(dmg * state.cardLifeStealPct / 100));
    const before = state.hp;
    state.hp = Math.min(state.maxHp, state.hp + heal);
    logMsg(`🩸 吸血發動！回復了 ${heal} 點HP。`);
    if (state.hp > before && typeof showPlayerFloat === 'function') showPlayerFloat('+' + (state.hp - before), 'heal');
  }
  if (state.cardSpStealChance && rng() * 100 < state.cardSpStealChance) {
    const gain = Math.max(1, Math.round(dmg * state.cardSpStealPct / 100));
    const spBefore = state.sp;
    state.sp = Math.min(state.maxSp, state.sp + gain);
    if (state.sp > spBefore && typeof showPlayerFloat === 'function') showPlayerFloat('+' + (state.sp - spBefore), 'sp');
    logMsg(`💧 吸取魔力發動！回復了 ${gain} 點SP。`);
  }
}

/* 技能實際要花多少 SP：查表拿到該等級的基礎消耗後，套上卡片的 SP 消耗增減。
   自動施放與手動施放都走這裡，否則會出現「判斷夠不夠時算一套、實際扣款算另一套」。 */
function skillSpCost(sk, lv) {
  if (!sk) return 0;
  const base = Array.isArray(sk.spCost)
    ? (sk.spCost[lv - 1] ?? sk.spCost[sk.spCost.length - 1] ?? 0)
    : (sk.spCost || 0);
  // 卡片的增減與魔力減免（#64，一律是負值）相加後一起套用
  const pct = ((state && state.cardSpCostPct) || 0) + ((state && state.skillSpCostPct) || 0)
    + buffMult('spcost').flatBonus   // 為您服務／臨機應變（#68）
    + (state && sk.id === state.plagiarismSkillId && skillLv('st_preserve') ? -20 : 0);   // 自由保護
  const flat = sk ? (getCardBonus('spCost_' + sk.id) || 0) : 0;
  if (!pct && !flat) return base;
  return Math.max(0, Math.round(base * (1 + pct / 100) + flat));
}

/* 治癒量倍率（#64）。

   兩個來源：冥想（被動，`state.healBonusPct`）與聖母之祈福（buff，「受到的治癒恢復量 +N%」）。
   本作沒有隊友，所以「受到的」就是自己受到的，兩者相乘。
   注意 `hpItemEffectBonusPct` 是**道具**專用（禪心給的），跟治癒術是兩回事，不要混。 */
function rangeDmgMult(weaponId) {
  return 1 + ((isBowWeapon(weaponId) ? state.cardRangedDmgPct : state.cardMeleeDmgPct) || 0) / 100;
}
/* 同圖隊伍（玩家＋同圖隊友，倒地的除外）裡 HP% 最低、且不高於 ratio 的人；沒有回 null。
   隊友身上施放時 state 是隊友，隊伍名單一律從玩家那份讀 */
function healTargetBelow(ratio) {
  const owner = allyOwnerState();
  // 玩家倒下（攻城中倒地續戰）也要排除：以前 HP 0% 永遠最低，神官每次都挑他，再被改成補自己，滿血也狂放（使用者 2026-12-12）
  const members = [...(owner.hp > 0 ? [owner] : []), ...(owner.allies || []).filter(a => a && !a._downed && a.hp > 0 && allyOnThisMap(a))];
  let best = null, bestR = Infinity;
  members.forEach(m => {
    const r = m.hp / Math.max(1, m.maxHp);
    if (r <= ratio && r < bestR) { best = m; bestR = r; }
  });
  return best;
}
/* 治癒術的量（官方改版後公式，使用者 2026-12-12）：
     { 3 × floor((BaseLv + 總 INT) ÷ 5) × 技能等級 × (1 + 治癒量加成%) + MATK（在最小～最大之間浮動） } × (1 + 受到的治癒量%)
   來源：rAthena skill_calc_heal（RENEWAL）。以前是（基礎 INT + BaseLv）× 倍率，沒算裝備 INT 也沒算 MATK，99 等補不到 1000。 */
function healSkillAmount(hl, tgt) {
  const int_ = state._totalInt != null ? state._totalInt : (state.stats.int || 0);
  const base = 3 * Math.floor(((state.baseLevel || 1) + int_) / 5) * Math.max(1, hl);
  const lo = state.matkMin || 0, hi = Math.max(lo, state.matkMax || lo);
  const matk = lo + Math.floor(rng() * (hi - lo + 1));
  return Math.round((base * healOutputMult() + matk) * healRecvMult(tgt));
}
function healOutputMult() {
  // 裝備的治癒量加成（bHealPower，5d）跟冥想相加
  return 1 + ((state.healBonusPct || 0) + getCardBonus('healPower') + buffMult('healpower').flatBonus) / 100;   // 安希拉、奉獻頌
}
/* 受到的治癒量（T41，2026-11-11）：收治療那個人身上的加成——裝備 bHealPower2（healRecvPct）
   與聖母之祈福（buff 'healrecv'）。以前聖母之祈福算在施術者那邊，等於「誰身上有就讓自己補別人更多」。 */
function healRecvMult(tgt) {
  // 攻城中補血跟傷害一樣乘倍率（js/actor_battle.js actorHealRate）
  const calc = () => (1 + ((getCardBonus('healRecvPct') || 0) + (state.skillHealRecvPct || 0)) / 100) * buffMult('healrecv').mult
    * (typeof actorHealRate === 'function' ? actorHealRate() : 1);
  if (!tgt || tgt === state) return calc();
  if (tgt === allyOwnerState()) return withOwner(calc);
  return withAlly(tgt, calc);
}

/* ---------------- 條件式裝備加成 ----------------
   卡片的條件效果（精煉幾階以上、某職業裝備時、跟某張卡一起裝備時）與裝備套裝，
   判斷式是同一個形狀：「看全身裝備狀態，成立就加一組數值」。所以共用同一套評估器。

   資料格式：
     CARDS[x].bonus      無條件加成
     CARDS[x].condBonus  [{ when: {...}, bonus: {...} }]     條件成立才加
     CARDS[x].perRefine  { str: 1 }                          依「卡片插的那件裝備」的精煉階數倍增
     EQUIP_SETS[y]       { items: [...], bonus: {...} }       全套穿齊才加

   when 支援的條件：
     refineMin / refineMax  宿主裝備的精煉階數（卡片專用，套裝用 refineOf）
     jobLine                職業血脈，例如 'thief' 代表盜賊系列（含刺客、流氓…）
     withCards              需要同時裝備的其他卡片（陣列，全部都要有）
     withItems              需要同時裝備的其他道具
     statMin                加點素質門檻，例 { vit: 77 }（不含裝備加成）
------------------------------------------------- */

/* 目前身上有什麼：一次算好，條件判斷全部拿這個查 */
function buildLoadout() {
  const slots = {};
  const cardHosts = {};          // cardId → [{slot, refine, itemId}]（同一張卡可能插在兩件裝備上）
  const cards = new Set();
  const items = new Set();
  EQUIP_SLOTS_ALL.forEach(slot => {
    const itemId = getEquipBaseItemId(slot);
    if (!itemId) return;
    const inst = getEquipInstance(slot);
    const refine = (inst && inst.refine) || 0;
    // 附魔石跟卡片走同一條加成流程（D7）
    const list = ((inst && inst.cards) || []).filter(id => !cardMisfitsWeapon(id, itemId))
      .concat((inst && inst.enchants) || []).filter(Boolean);
    slots[slot] = { itemId, refine, cards: list };
    items.add(itemId);
    list.forEach(cid => {
      cards.add(cid);
      (cardHosts[cid] = cardHosts[cid] || []).push({ slot, refine, itemId });
    });
  });
  let jobLine = [];
  try { jobLine = getAllLearnedJobs(); } catch (e) { jobLine = []; }
  /* 目前裝備的箭矢也要進 loadout：箭矢配對效果（大地之弓＋地靈箭矢那類）
     的 when.ammo 判斷要查這裡。 */
  const ammo = getEquippedAmmoId() || null;
  return { slots, cardHosts, cards, items, ammo, jobLine: new Set(jobLine) };
}

/* 條件成立與否。host 是「這張卡插在哪一件裝備上」，套裝沒有宿主就傳 null */
function condMet(when, host, lo) {
  if (!when) return true;
  if (when.refineMin != null && !(host && host.refine >= when.refineMin)) return false;
  if (when.refineMax != null && !(host && host.refine <= when.refineMax)) return false;
  if (when.jobLine && !lo.jobLine.has(when.jobLine)) return false;
  /* `jobIs` 看的是**目前的職業本身**，不是血脈。官方有一批卡片寫「初學者或超級初學者
     裝備時」，用 jobLine 判斷會永遠成立——每個職業的血脈都從初學者開始。 */
  if (when.jobIs && !(Array.isArray(when.jobIs) ? when.jobIs.includes(state.jobId) : state.jobId === when.jobIs)) return false;
  if (when.weaponReq && !weaponReqMet(when.weaponReq)) return false;
  /* 以下由 scripts/lib/item_script.js 從 rAthena 腳本轉出（2026-11-07）：
     基礎／職業等級門檻、學到的技能等級、武器等級、手上武器的分類（aspdCategoryOf）、三轉以上 */
  if (when.levelMin != null && !((state.baseLevel || 1) >= when.levelMin)) return false;
  if (when.levelMax != null && !((state.baseLevel || 1) <= when.levelMax)) return false;
  if (when.jobLevelMin != null && !((state.jobLevel || 1) >= when.jobLevelMin)) return false;
  if (when.skillMin) {
    for (const [k, v] of Object.entries(when.skillMin)) {
      if (((state.learnedSkills || {})[k] || 0) < v) return false;
    }
  }
  if (when.weaponLvMin != null) {
    const w = ITEMS[getEquipBaseItemId('weapon')];
    if (!w || w.type !== 'weapon' || getRefineWeaponLv(w) < when.weaponLvMin) return false;
  }
  if (when.weaponCat && !when.weaponCat.includes(aspdCategoryOf(getEquipBaseItemId('weapon')))) return false;
  // 手上武器的精煉值（卡片插在別的部位、卻看武器精煉的那種）
  if (when.weaponRefineMin != null) {
    const ws = lo.slots && lo.slots.weapon;
    if (!ws || (ws.refine || 0) < when.weaponRefineMin) return false;
  }
  if (when.tierMin != null && !(((JOB_TREE[state.jobId] || {}).tier || 0) >= when.tierMin)) return false;
  // 現實月份（金鋼猿頭飾：1、2 月加成），UTC+8
  if (when.monthIn && !when.monthIn.includes(new Date(gameNow() + 8 * 3600 * 1000).getUTCMonth() + 1)) return false;
  if (when.withCards && !when.withCards.every(c => lo.cards.has(c))) return false;
  if (when.withItems && !when.withItems.every(i => lo.items.has(i))) return false;
  /* withAnyItem：陣列中**任一件**有裝就算成立（官方同一件裝備常有無孔/有孔兩個 id，
     「與XX一起裝備」應該兩種都算——沙漠雙劍那次踩過同一個坑）。 */
  if (when.withAnyItem && !when.withAnyItem.some(i => lo.items.has(i))) return false;
  /* when.ammo：目前裝備的箭矢（陣列＝任一種都算）。箭矢不在裝備欄、
     buildLoadout() 特別帶了 `ammo` 欄位出來——大地之弓＋地靈箭矢那類配對用。 */
  if (when.ammo) {
    const need = Array.isArray(when.ammo) ? when.ammo : [when.ammo];
    if (!lo.ammo || !need.includes(lo.ammo)) return false;
  }
  /* when.refineSumMin / refineSumOf：多件裝備的精煉值**合計**門檻
     （時光超越者斗篷+戰靴「精煉值總和為22以上」）。
     refineSumOf 是裝備 id 陣列，只算身上有的那些件。 */
  if (when.refineSumMin != null) {
    const of = when.refineSumOf || [];
    let sum = 0;
    of.forEach(i => { const s = lo.slots && Object.values(lo.slots).find(d => d && d.itemId === i); if (s) sum += s.refine || 0; });
    if (sum < when.refineSumMin) return false;
  }
  /* when.statSumMin：多素質**合計**門檻（時光戰靴「淨STR108以上」那類是單項，
     用 statMin；這裡提供合計版給「ALL State+2」之類的衍生判斷用）。 */
  if (when.statSumMin != null && when.statSumOf) {
    const sum = when.statSumOf.reduce((s, k) => s + ((state.stats || {})[k] || 0), 0);
    if (sum < when.statSumMin) return false;
  }
  /* 素質門檻（官方寫「VIT77以上」「純粹AGI90以上」那種）。
     這裡看的是**加點的基礎素質**，不含裝備加成——官方的「純粹」就是這個意思，
     而且加成表是在 recomputeDerived() 裡算的，拿總素質判斷會變成循環相依。 */
  if (when.statMin) {
    for (const [k, v] of Object.entries(when.statMin)) {
      if ((state.stats[k] || 0) < v) return false;
    }
  }
  // statMax 是 statMin 的反面（官方「INT20以下時」那種）。同樣看加點的基礎素質
  if (when.statMax) {
    for (const [k, v] of Object.entries(when.statMax)) {
      if ((state.stats[k] || 0) > v) return false;
    }
  }
  return true;
}

function mergeBonus(target, bonus, scale) {
  if (!bonus) return;
  for (const [k, v] of Object.entries(bonus)) {
    const x = v * (scale == null ? 1 : scale);
    // 固定詠唱 %：官方取身上最大的單一減免，不相加（D2）
    target[k] = k === 'castFixedPct' ? Math.min(target[k] || 0, x) : (target[k] || 0) + x;
  }
}

/* 全身裝備提供的加成總表（卡片無條件 + 卡片條件式 + 依精煉倍增 + 套裝）。
   同一份簽章不變就直接回快取，戰鬥迴圈每次揮擊都會查到這裡。 */
let _activeSets = [];
/* 每個角色各存一份（WeakMap 以 state 物件為鍵）：withOwner 切到隊友時不會把玩家的快取洗掉。
   _gearFrame：recomputeDerived 期間裝備不會變，同一次重算裡直接共用結果，
   不用每次查詢都重建 loadout、組簽章（一次重算會查 80 多次）。 */
const _gearBonusByState = new WeakMap();
let _gearFrame = null;
let _gearSrcLog = null;
function gearFrame() { return _gearFrame && _gearFrame.st === state ? _gearFrame : null; }
function effectiveGearBonuses() {
  const fr = gearFrame();
  if (fr && fr.all) { _activeSets = fr.sets; return fr.all; }
  const all = effectiveGearBonusesKeyed();
  if (fr) { fr.all = all; fr.sets = _activeSets; }
  return all;
}
function effectiveGearBonusesKeyed() {
  const lo = buildLoadout();
  /* 簽章要涵蓋**每一個 condMet() 看得到的東西**，不然條件式加成會卡在舊值。
     加點素質原本沒進簽章，所以 `statMin` / `statMax` 那幾張卡（雙子星-S58 的
     AGI90／VIT80、鬼娃樹的 INT20 以下）只有在換裝或轉職時才會重算——
     單純加點不會生效。這是這一輪做 statMax 時才發現的既有 bug。
     素質只有加點時會變（一次 recomputeDerived），不是每一擊都在動，成本可以忽略。 */
  const key = EQUIP_SLOTS_ALL.map(s => {
    const d = lo.slots[s];
    return d ? `${d.itemId}+${d.refine}[${d.cards.join(',')}]` : '-';
  }).join('|') + '#' + state.jobId
    + '#' + BASE_STAT_KEYS.map(k => (state.stats && state.stats[k]) || 0).join(',')
    /* 箭矢也要進簽章：when.ammo 的配對加成（大地之弓＋地靈箭矢）換箭要重算 */
    + '#' + (lo.ammo || '-')
    + '#' + (state.pets && state.pets.active
      ? state.pets.active + ':' + (petTier((state.pets.list || []).find(x => x.id === state.pets.active)) || '-')
      : '-');
  const ls = state.learnedSkills || {};
  const key2 = key + '#' + activeCostumeStones().join(',') + '#' + (state.baseLevel || 1) + ',' + (state.jobLevel || 1)
    + '#' + Object.keys(ls).length + ':' + Object.values(ls).reduce((a, b) => a + (b || 0), 0)
    + '#' + new Date(gameNow() + 8 * 3600 * 1000).getUTCMonth()
    + '#' + (state.buffs || []).filter(b => b.type === 'gearbonus').map(b => b.skillId).join(',');
  const hit = state && _gearBonusByState.get(state);
  if (!_gearSrcLog && hit && hit.key === key2) { _activeSets = hit.sets; return hit.total; }

  const total = {};
  const sets = [];
  // 說明用：記下每一個來源各給了什麼（gearBonusSources）
  let prevTotal = {};
  const logSrc = name => {
    if (!_gearSrcLog) return;
    const d = {};
    Object.keys(total).forEach(k => { if (total[k] !== prevTotal[k]) d[k] = total[k] - (prevTotal[k] || 0); });
    if (Object.keys(d).length) _gearSrcLog.push({ name, bonus: d });
    prevTotal = Object.assign({}, total);
  };
  /* 裝備**本身**的特效（#127）。這張表以前只吃「卡片 + 套裝」，
     裝備自己只有 str/atk/def 那幾格平鋪數值進得來——官方描述裡的
     「對人型系傷害+5%」「無視植物系防禦」「暴擊時傷害+15%」全部只印在說明上，
     沒有任何程式讀它（使用者 2026-08-21 回報的那 587 筆就是這件事）。

     用的是**跟卡片完全同一套 key**（raceDmg_* / eleDmg_* / skillDmg_* …），
     所以不必新增任何機制，接上線就有。條件式（精煉、職業）也一併沿用。 */
  EQUIP_SLOTS_ALL.forEach(slot => {
    const d = lo.slots[slot];
    const def = d && ITEMS[d.itemId];
    if (!def) return;
    const host = { slot, refine: d.refine, itemId: d.itemId };
    mergeBonus(total, def.bonus);
    /* 頂層 hpPct/spPct：官方「MHP+N%」過去被轉檔成平面 hp/sp（等於只加 N 點），
       修正資料後改用這兩個鍵，這裡併進總表讓百分比乘區吃到。 */
    if (def.hpPct != null || def.spPct != null) mergeBonus(total, { hpPct: def.hpPct || 0, spPct: def.spPct || 0 });
    /* 平鋪的特殊鍵（perBaseLv10_atk 等）也要進總表——getCardBonus() 會按前綴解析。
       只挑底線開頭的鍵，避免把 atk/def 那些平鋪數值重複算一次。 */
    for (const [k, v] of Object.entries(def)) {
      if (/^per(BaseLv1|BaseLv10|BaseLv15|BaseLv210|JobLv10|Stat|Skill)_/.test(k) && typeof v === 'number') total[k] = (total[k] || 0) + v;
      if (k.startsWith('spCost_') && typeof v === 'number') total[k] = (total[k] || 0) + v;
    }
    if (def.perRefine) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.perRefine, r);
    }
    /* perRefineSquare：官方「ATK增加至(精煉*精煉)」＝精煉²。cap 同樣支援。
       緋紅色系列（ATK增加至精煉*精煉，套用至精煉+15）就是這條。 */
    if (def.perRefineSquare) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.perRefineSquare, r * r);
    }
    /* per2Refine：官方「精煉每+2時 ○○+1」（海鷹召喚者的攻速）＝floor(精煉/2)。 */
    if (def.per2Refine) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.per2Refine, Math.floor(r / 2));
    }
    /* per2RefineExtra：同一件裝備第二組「每+2」效果（時光超越者斗篷的
       ATK%1/MATK%1/遠距1%/CRI3/暴傷1 與既有那組並存）。 */
    if (def.per2RefineExtra) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.per2RefineExtra, Math.floor(r / 2));
    }
    /* per3Refine：官方「精煉每+3時 ○○」（時光超越者-LT 的 B 階級）＝floor(精煉/3)。 */
    if (def.per3Refine) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.per3Refine, Math.floor(r / 3));
    }
    /* per4Refine：官方「每精煉+4 ○○」（時光超越者斗篷）＝floor(精煉/4)。 */
    if (def.per4Refine) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.per4Refine, Math.floor(r / 4));
    }
    /* per5Refine：官方「精煉每+5時 ○○」（狸貓變身樹葉-LT）＝floor(精煉/5)。 */
    if (def.per5Refine) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.per5Refine, Math.floor(r / 5));
    }
    /* 緋紅色的 MATK 版：全額與半額（(精煉*精煉)/2）兩種 */
    if (def.perRefineSquareMatk) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.perRefineSquareMatk, r * r);
    }
    if (def.perRefineSquareMatkHalf) {
      const r = def.perRefineCap != null ? Math.min(d.refine, def.perRefineCap) : d.refine;
      mergeBonus(total, def.perRefineSquareMatkHalf, r * r / 2);
    }
    (def.condBonus || []).forEach(cb => { if (condMet(cb.when, host, lo)) mergeBonus(total, cb.bonus); });
    logSrc(`${d.refine > 0 ? '+' + d.refine + ' ' : ''}${def.name}`);
  });
  lo.cards.forEach(cardId => {
    const card = CARDS[cardId];
    if (!card) return;
    // 同一張卡插在兩件裝備上就算兩份，跟官方一致
    (lo.cardHosts[cardId] || []).forEach(host => {
      mergeBonus(total, card.bonus);
      /* perRefineCap：官方少數幾張明講「加成只套用到精煉+N 為止」
         （彩妝皮影魔的魔法反射率只算到 +10）。沒寫 cap 的照舊不設上限。 */
      if (card.perRefine) {
        const r = card.perRefineCap != null ? Math.min(host.refine, card.perRefineCap) : host.refine;
        mergeBonus(total, card.perRefine, r);
      }
      (card.condBonus || []).forEach((cb, ci) => {
        if (!condMet(cb.when, host, lo)) return;
        /* 卡片版「宿主精煉每+N」：bonus 鍵名 perNRefine_<目標>
           （天堂鳥卡：魔法師系列 精煉每+3 INT+1 → {per3Refine_int:1}）。
           值 × floor(宿主精煉/N) 併入總表；原始鍵本身不進表。 */
        const effBonus = {};
        let hasPerRefine = false;
        for (const [bk, bv] of Object.entries(cb.bonus || {})) {
          const pm = /^per(\d+)Refine_(.+)$/.exec(bk);
          if (pm) {
            const tgt = {};
            tgt[pm[2]] = bv * Math.floor(((host && host.refine) || 0) / +pm[1]);
            mergeBonus(total, tgt);
            hasPerRefine = true;
          } else effBonus[bk] = bv;
        }
        if (Object.keys(effBonus).length || !hasPerRefine) mergeBonus(total, cb.bonus ? effBonus : cb.bonus);
        /* 卡片套裝（#134）。官方的「五張一組」沒有獨立的資料表——整組的效果就寫在
            其中一張主卡的說明欄裡，所以本作也是掛在那張卡的 condBonus 上。
            標了 setName 的讓它跟 EQUIP_SETS 一樣進「生效中的套裝」那一排：
            玩家回報「烏龜套卡沒有實裝」時，加成其實只是**看不到**，畫面上沒有任何
            回饋能證明它生效了。同一張卡插在兩件裝備上時 id 會重複，所以要去重。 */
        if (!cb.setName) return;
        const sid = 'cardset_' + cardId + '_' + ci;
        if (!sets.some(s => s.id === sid)) sets.push({ id: sid, name: cb.setName, bonus: cb.bonus });
      });
      logSrc(card.name);
    });
  });
  if (typeof EQUIP_SETS !== 'undefined') {
    /* 成員寫成陣列代表「這幾件任一件都算」。同一件官方裝備在本作常有無孔／有孔
       兩個 id（魔法外套 / 魔法外套[1]），不支援的話玩家拿到有孔版反而湊不成套。 */
    // 成員可以是卡片（rAthena 套卡，js/equip_sets.js）
    const has = i => lo.items.has(i) || lo.cards.has(i);
    const hasMember = m => Array.isArray(m) ? m.some(has) : has(m);
    const slotOfMember = m => EQUIP_SLOTS_ALL.find(s => lo.slots[s] &&
      (Array.isArray(m) ? m.includes(lo.slots[s].itemId) : lo.slots[s].itemId === m));
    for (const [setId, def] of Object.entries(EQUIP_SETS)) {
      if (!def.items || !def.items.every(hasMember)) continue;
      if (def.when && !condMet(def.when, null, lo)) continue;
    mergeBonus(total, def.bonus);
      if (def.perRefine && def.perRefine.of) {
        const slot = slotOfMember(def.perRefine.of);
        if (slot) mergeBonus(total, def.perRefine.bonus, lo.slots[slot].refine);
      }
      sets.push({ id: setId, name: def.name, bonus: def.bonus });
      logSrc('套裝 ' + def.name);
    }
  }
  applyCostumeEnchants(total, lo, sets, logSrc);   // 服飾附魔（js/costume_enchant.js）
  const petBonus = activePetBonus();
  if (petBonus) mergeBonus(total, petBonus);
  logSrc('寵物');

  _activeSets = sets;
  // 觸發中的裝備增益（autobonus）：持續期間把那份加成併進來
  (state.buffs || []).forEach(b => { if (b.type === 'gearbonus' && b.bonus) mergeBonus(total, b.bonus); });
  logSrc('觸發中的裝備增益');
  if (state) _gearBonusByState.set(state, { key: key2, total, sets });
  return total;
}
/* 某個加成鍵是哪些裝備、卡片、套裝給的：[{name, v}]。plain＝連道具自己的平鋪數值一起算（equippedStatBonus 那些） */
function gearBonusSources(stat, plain) {
  let log;
  _gearSrcLog = [];
  try { effectiveGearBonusesKeyed(); log = _gearSrcLog; } finally { _gearSrcLog = null; }
  const out = new Map();
  const add = (name, v) => { if (v) out.set(name, +((out.get(name) || 0) + v).toFixed(4)); };
  if (plain) (stat === 'atk' || stat === 'matk' ? EQUIP_SLOTS_NO_WEAPON : EQUIP_SLOTS_ALL).forEach(slot => {
    const d = equipDefOf(slot), ref = getRefinementLevel(slot);
    if (stat === 'atk' && d && d.type === 'weapon') return;
    if (d && typeof d[stat] === 'number') add(`${ref > 0 ? '+' + ref + ' ' : ''}${d.name}`, d[stat]);
  });
  log.forEach(s => add(s.name, getCardBonusRaw(stat, s.bonus)));
  if (typeof guildGearBonus === 'function') add('公會', guildGearBonus(stat));
  if (BASE_STAT_KEYS.includes(stat) && typeof titleAllStat === 'function') add('稱號', titleAllStat());
  return [...out].map(([name, v]) => ({ name, v }));
}
/* 用真正的計算流程跑一次並記帳，回傳 { base, steps, aspd }；不改變角色狀態 */
function traceDerived() {
  const hp = state.hp, sp = state.sp, t = { last: {}, steps: [] };
  _dt = t;
  try { recomputeDerived(false); computeAspd(); } finally { _dt = null; }
  state.hp = hp; state.sp = sp;
  return t;
}
function activeEquipSets() { effectiveGearBonuses(); return _activeSets; }
/* 套裝進度（角色頁）：身上至少有一件成員的裝備套裝與套卡，含還沒湊齊的。
   { id, name, have, total, active, missing:[名稱], bonus, cards }
   active 跟 effectiveGearBonuses 的判定一致（成員到齊、when 成立）。 */
/* 卡片／裝備效果裡的「同時裝備 X 時」搭配，當成套裝列出（使用者 2026-12-08：圖鑑套裝頁與角色頁都要看得到）。
   來源：CARDS 與 ITEMS 每個效果陣列裡 when.withCards／withItems／withAnyItem。
   同一件主物、同一組搭配的多條效果併成一組；entries 是去掉搭配條件後的效果（給 UI 產生說明），
   其餘條件（裝備弓、精煉 +10…）留在效果裡照寫。成員有不存在的道具就不列（永遠湊不齊）。 */
const COMBO_WITH_KEYS = ['withCards', 'withItems', 'withAnyItem'];
let _comboSetCache = null;
function comboSetDefs() {
  if (_comboSetCache) return _comboSetCache;
  const groups = new Map();
  const exists = i => !!(CARDS[i] || ITEMS[i]);
  const scan = (selfId, def, isCard) => {
    for (const [field, arr] of Object.entries(def)) {
      if (!Array.isArray(arr)) continue;
      arr.forEach(e => {
        const w = e && typeof e === 'object' && e.when;
        if (!w || !COMBO_WITH_KEYS.some(k => w[k])) return;
        const members = [selfId, ...(w.withCards || []), ...(w.withItems || [])];
        if (w.withAnyItem) members.push(w.withAnyItem.slice());
        if (!members.every(m => (Array.isArray(m) ? m.some(exists) : exists(m)))) return;
        const key = selfId + '|' + members.slice(1).map(m => (Array.isArray(m) ? m.join('/') : m)).sort().join('+');
        if (!groups.has(key)) groups.set(key, { id: 'combo_' + key, selfId, members, entries: {}, setName: null, isCard });
        const g = groups.get(key);
        const rest = Object.assign({}, w);
        COMBO_WITH_KEYS.forEach(k => delete rest[k]);
        const copy = Object.assign({}, e);
        if (Object.keys(rest).length) copy.when = rest; else delete copy.when;
        (g.entries[field] = g.entries[field] || []).push(copy);
        if (e.setName && !g.setName) g.setName = e.setName;
      });
    }
  };
  for (const [id, c] of Object.entries(CARDS)) scan(id, c, true);
  for (const [id, d] of Object.entries(ITEMS)) if (!CARDS[id] && (d.type === 'weapon' || d.type === 'armor' || d.type === 'shadow' || d.type === 'costume')) scan(id, d, false);
  const nameOf = i => (CARDS[i] && CARDS[i].name) || (ITEMS[i] && ITEMS[i].name) || i;
  _comboSetCache = [...groups.values()].map(g => {
    const bonus = {};
    (g.entries.condBonus || []).forEach(cb => { if (!cb.when) Object.assign(bonus, cb.bonus || {}); });
    return Object.assign(g, {
      name: g.setName || g.members.map(m => nameOf(Array.isArray(m) ? m.find(exists) : m)).join('＋'),
      cards: g.members.every(m => (Array.isArray(m) ? m : [m]).every(i => CARDS[i])),
      bonus,
    });
  });
  return _comboSetCache;
}
function equipSetProgress() {
  const lo = buildLoadout();
  const has = i => lo.items.has(i) || lo.cards.has(i);
  const nameOf = i => (CARDS[i] && CARDS[i].name) || (ITEMS[i] && ITEMS[i].name) || i;
  const out = [];
  const add = (id, name, members, bonus, cards, extraOk) => {
    const have = members.filter(m => (Array.isArray(m) ? m : [m]).some(has)).length;
    if (!have) return;
    const missing = members.filter(m => !(Array.isArray(m) ? m : [m]).some(has))
      .map(m => nameOf(Array.isArray(m) ? m[0] : m));
    out.push({ id, name, have, total: members.length, active: have === members.length && extraOk, missing, bonus, cards });
  };
  for (const [id, def] of Object.entries(typeof EQUIP_SETS !== 'undefined' ? EQUIP_SETS : {})) {
    if (!def.items) continue;
    const isCards = def.items.every(m => (Array.isArray(m) ? m : [m]).every(i => CARDS[i]));
    add(id, def.name, def.items, def.bonus || {}, isCards, !def.when || condMet(def.when, null, lo));
  }
  // 卡片／裝備效果裡的「同時裝備 X 時」搭配
  comboSetDefs().forEach(c => {
    const before = out.length;
    add(c.id, c.name, c.members, c.bonus, c.cards, true);
    if (out.length > before) out[out.length - 1].entries = c.entries;
  });
  return out.sort((a, b) => (b.active - a.active) || (b.have / b.total - a.have / a.total) || a.name.localeCompare(b.name));
}

/* 普攻濺射：把**已經算好的最終傷害**複製到其他怪身上。
   1. 不重擲命中與暴擊  2. 濺射不觸發 on-attack 被動與卡片 proc
   3. 走 monsters 的快照迭代（killMonster 會重新綁定陣列） */
function applySplashDamage(dmg, mainTarget) {
  const list = state.monsters.slice();
  let n = 0;
  list.forEach(mon => {
    if (mon === mainTarget || mon.hp <= 0) return;
    const md = MONSTERS[mon.defId];
    if (!md) return;
    noteMonsterDamage(mon, dmg);
    mon.hp -= dmg;
    ailBreakOnDamage(mon, md);
    n++;
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, dmg, false);
    if (mon.hp <= 0) killMonster(md, mon);
  });
  return n;
}
/* 巴風特卡片（#136）：普通攻擊變成濺射。

   官方寫的是「除技能外的普通物理攻擊的範圍是 9 格」，代價是 HIT−10。
   本作沒有格子，就照字面取「普攻打到場上每一隻」——這是那張卡**唯一**的好處，
   之前只實作了 HIT−10 那半邊，等於一張純扣屬性的卡（使用者回報「沒有效果」）。

   每一擊都會濺射（官方的 9 格範圍不是機率性的）。 */
function tryCardSplashProc(dmg, mainTarget) {
  if (!state.cardSplashAttack) return;
  if (!state.monsters || state.monsters.length < 2) return;
  const n = applySplashDamage(dmg, mainTarget);
  if (n > 0) logMsg(`💥 攻擊範圍擴散！額外打中 ${n} 隻敵人，各 ${dmg} 點傷害。`);
}



const BASE_STAT_KEYS = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
function getCardBonus(stat) {
  const fr = gearFrame();
  if (fr) {
    const c = fr.cb || (fr.cb = Object.create(null));
    return stat in c ? c[stat] : (c[stat] = getCardBonusRaw(stat));
  }
  return getCardBonusRaw(stat);
}
function getCardBonusRaw(stat, src) {   // src：只算某一個來源（說明用），不含公會
  const all = src || effectiveGearBonuses();
  let total = all[stat] || 0;
  /* perBaseLv10_<目標>（緋紅色系列）：官方「角色等級 70 以上，BaseLv 每上升 10 時 ATK+5」。
     看的是**基礎等級**，70 級起算——不足 70 不生效。 */
  for (const k in all) {
    if (!k.startsWith('perBaseLv10_')) continue;
    const target = k.slice('perBaseLv10_'.length);
    if (target !== stat) continue;
    if ((state.baseLevel || 0) < 70) continue;
    total += Math.floor((state.baseLevel - 70) / 10 + 1) * all[k];
  }
  /* perBaseLv15_<目標>（成長型武器系列）：官方「BaseLv 每+15時 MATK+3（上限為Lv195）」。
     desc 沒寫起算門檻，從 Lv1 起算、封頂 195（195/15＝13 層）。 */
  for (const k in all) {
    if (!k.startsWith('perBaseLv15_')) continue;
    const target = k.slice('perBaseLv15_'.length);
    if (target !== stat) continue;
    total += Math.floor(Math.min(state.baseLevel || 0, 195) / 15) * all[k];
  }
  /* perBaseLv1_<目標>： BaseLv每+1時…（翡翠戒指） */
  for (const k in all) {
    if (!k.startsWith('perBaseLv1_')) continue;
    const target = k.slice('perBaseLv1_'.length);
    if (target !== stat) continue;
    total += (state.baseLevel || 0) * all[k];
  }
  /* perLv_<每N級>_<目標>／perJobLv_<每N級>_<目標>：基礎／職業等級每 N 級 +v
     （scripts/lib/item_script.js 從 rAthena 的 BaseLevel/N、JobLevel/N 轉出，2026-11-07） */
  for (const k in all) {
    const m = k.match(/^per(Job)?Lv_(\d+)_(.+)$/);
    if (!m || m[3] !== stat) continue;
    const lv = (m[1] ? state.jobLevel : state.baseLevel) || 0;
    total += Math.floor(lv / (+m[2] || 1)) * all[k];
  }
  /* perBaseLv210_<目標>： BaseLv210以上時…（狸貓變身樹葉-LT） */
  for (const k in all) {
    if (!k.startsWith('perBaseLv210_')) continue;
    const target = k.slice('perBaseLv210_'.length);
    if (target !== stat) continue;
    if ((state.baseLevel || 0) < 210) continue;
    total += all[k];
  }
  /* perStat_<來源>_<每N點>_<目標>：官方「純粹XX每N時 ○○+M」。
      來源限六項素質（看**加點的基礎值**，不含裝備／卡片／技能——官方的「純粹」），
      目標可以是任何加成鍵（atk/matk/critRate/critDmgPct/hit/aspdPct/eleReduce_none…）。
      原本只支援目標＝六項素質，賭徒之印那批（CRI/ATK/MATK 隨 LUK 成長）補齊時放寬。 */
  for (const k in all) {
    if (!k.startsWith('perStat_')) continue;
    const parts = k.split('_');            // perStat, from, per, to(可含底線)
    if (parts[1] == null || parts[2] == null) continue;
    const to = parts.slice(3).join('_');
    if (to !== stat) continue;
    const base = (state.stats && state.stats[parts[1]]) || 0;
    total += Math.floor(base / (+parts[2] || 1)) * all[k];
  }
  /* perSkill_<技能ID>_<每N級>_<目標>： 習得等級每+N時…（翡翠戒指） */
  for (const k in all) {
    if (!k.startsWith('perSkill_')) continue;
    const m = /^perSkill_(.+?)_(\d+)_(.+)$/.exec(k);   // 目標可能含底線（skillDmg_xxx、sizeDmg_large）
    if (!m || m[3] !== stat) continue;
    const per = m[2], skillId = m[1];
    const lv = (state.learnedSkills && state.learnedSkills[skillId]) || 0;
    total += Math.floor(lv / (+per || 1)) * all[k];
  }
  if (!src && typeof guildGearBonus === 'function') total += guildGearBonus(stat);   // 公會：同系招募成員加成、再生（js/guild.js）
  if (!BASE_STAT_KEYS.includes(stat)) return total;
  // All State+N（古埃及王卡片）：六項素質一起加
  if (all.allStat) total += all.allStat;
  if (!src && typeof titleAllStat === 'function') total += titleAllStat();   // 稱號（js/title.js）
  return total;
}
/* ---------------- 道具鎖定 ----------------
   鎖定只擋「會讓道具消失」的操作：賣出、全部賣出、自動販賣、露天商店。
   存倉庫不擋——東西還在，取得回來，鎖定的用意是防手滑賣掉珍品，不是禁止搬動。
------------------------------------------------- */
function isItemLocked(itemId) {
  return !!(state.lockedItems && state.lockedItems[itemId]);
}
function toggleItemLock(itemId) {
  if (!state.lockedItems) state.lockedItems = {};
  if (state.lockedItems[itemId]) {
    delete state.lockedItems[itemId];
    logMsg(`🔓 已解除 ${getItemDisplayName(itemId)} 的鎖定。`);
  } else {
    state.lockedItems[itemId] = 1;
    logMsg(`🔒 已鎖定 ${getItemDisplayName(itemId)}，不會被賣出或自動販賣。`);
    // 鎖定時順手從自動販賣清單移除，免得兩個設定互相矛盾
    if (state.autoSellConfig && state.autoSellConfig.items) {
      state.autoSellConfig.items = state.autoSellConfig.items.filter(id => id !== itemId);
    }
  }
  saveGame();
  return true;
}

function sellItem(itemId, qty) {
  const def = ITEMS[itemId];
  const row = state.inventory.find(r => r.item === itemId && !r.instanceId);
  if (!def || !row || row.qty < qty) return false;
  if (isItemLocked(itemId)) {
    logMsg(`🔒 ${def.name} 已鎖定，無法賣出。請先解除鎖定。`);
    return false;
  }
  removeItem(itemId, qty);
  const unitPrice = Math.round(def.sell * (state.shopOverchargeMult || 1));
  const total = unitPrice * qty;
  state.gold += total; zenyIn('sell', total);
  logMsg(`賣出 ${def.name} x${qty}，獲得 ${total} 鋅幣。`);
  saveGame();
  return true;
}
function sellItemAll(itemId) {
  const row = state.inventory.find(r => r.item === itemId && !r.instanceId);
  if (!row || row.qty < 1) return false;
  return sellItem(itemId, row.qty);
}
// 賣掉背包裡一件個體裝備；插在上面的卡片會跟著消失（要留卡請先用「拆卸取回卡片」）
function sellItemInstance(instanceId) {
  const idx = state.inventory.findIndex(r => r.instanceId === instanceId);
  const inst = state.instances && state.instances[instanceId];
  if (idx === -1 || !inst) return false;
  const def = ITEMS[inst.item];
  if (!def) return false;
  if (isItemLocked(inst.item)) {
    logMsg(`🔒 ${def.name} 已鎖定，無法賣出。請先解除鎖定。`);
    return false;
  }
  const label = describeInstance(inst);
  state.inventory.splice(idx, 1);
  delete state.instances[instanceId];
  const price = Math.round(def.sell * (state.shopOverchargeMult || 1));
  state.gold += price; zenyIn('sell', price);
  logMsg(`賣出 ${label}，獲得 ${price} 鋅幣。`);
  saveGame();
  return true;
}

/* ---------------- 自動販賣：玩家勾選的道具，每30秒(或手動)自動以原價賣出全部 ---------------- */
const AUTO_SELL_INTERVAL_MS = 30 * 1000;
function toggleAutoSellItem(itemId) {
  if (!state.autoSellConfig) state.autoSellConfig = { enabled: false, items: [] };
  const idx = state.autoSellConfig.items.indexOf(itemId);
  if (idx >= 0) state.autoSellConfig.items.splice(idx, 1);
  else {
    if (isItemLocked(itemId)) {
      logMsg(`🔒 ${getItemDisplayName(itemId)} 已鎖定，無法加入自動販賣。`);
      return;
    }
    state.autoSellConfig.items.push(itemId);
  }
  saveGame();
}
function setAutoSellEnabled(v) {
  if (!state.autoSellConfig) state.autoSellConfig = { enabled: false, items: [] };
  state.autoSellConfig.enabled = !!v;
  state.autoSellReadyAt = gameNow() + AUTO_SELL_INTERVAL_MS;
  saveGame();
}
/* ---- 從別的存檔抄一份自動販賣清單（#140） ----

   清單維持「每個角色一份」：補師要留的紅水，打手是純粹的負重。共用會互相打架。
   但新角色從零開始一項一項點太累，而多數人只是想把主力那份搬過來，
   所以不改成共用，只加一條「抄過來」的路。

   抄之前要過濾兩種東西，不然抄完的清單看起來有效、實際上是壞的：
     · 本作已經沒有的 id（舊存檔留下的）——永遠賣不掉，只是佔位
     · **這個角色鎖定的道具**——鎖定是角色自己的設定，
       不能因為別人的清單裡有就被拖進去賣（賣出那一步雖然也會擋，
       但清單上看得到卻永遠不賣，比直接不收更難懂） */
function autoSellSyncCandidates() {
  const out = [];
  for (let i = 0; i < MAX_SLOTS; i++) {
    if (String(i) === String(currentSlot)) continue;
    let s = null;
    try { s = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null'); } catch (e) { s = null; }
    if (!s || !s.jobId || !s.name) continue;
    const job = JOB_TREE[s.jobId];
    const items = (s.autoSellConfig && Array.isArray(s.autoSellConfig.items)) ? s.autoSellConfig.items : [];
    out.push({
      slot: String(i), name: s.name, jobId: s.jobId,
      jobName: job ? job.name : s.jobId, jobIcon: job ? job.icon : '❓',
      baseLevel: s.baseLevel || 1,
      count: items.filter(id => ITEMS[id]).length,
    });
  }
  return out;
}
// 讀那一格的清單，濾成「這個角色現在真的能用」的 id
function readAutoSellList(slot) {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(getSlotKey(slot)) || 'null'); } catch (e) { s = null; }
  const raw = (s && s.autoSellConfig && Array.isArray(s.autoSellConfig.items)) ? s.autoSellConfig.items : [];
  const items = []; let locked = 0, dropped = 0;
  raw.forEach(id => {
    const def = ITEMS[id];
    if (!def) { dropped++; return; }
    if (isItemLocked(id)) { locked++; return; }
    if (items.indexOf(id) < 0) items.push(id);
  });
  return { ok: !!s, items, locked, dropped };
}
// mode: 'replace' 整份換掉／'merge' 併進現有清單（不動原本已選的）
function syncAutoSellFrom(slot, mode) {
  const r = readAutoSellList(slot);
  if (!r.ok) { logMsg('⚠️ 那格存檔讀不到資料。'); return false; }
  if (!state.autoSellConfig) state.autoSellConfig = { enabled: false, items: [] };
  const before = state.autoSellConfig.items.slice();
  const next = mode === 'merge'
    ? before.concat(r.items.filter(id => before.indexOf(id) < 0))
    : r.items.slice();
  state.autoSellConfig.items = next;
  const added = next.filter(id => before.indexOf(id) < 0).length;
  const removed = before.filter(id => next.indexOf(id) < 0).length;
  logMsg(`🏷️ 自動販賣清單已${mode === 'merge' ? '合併' : '覆蓋'}：共 ${next.length} 種`
    + `（新增 ${added}、移除 ${removed}）`
    + (r.locked ? `，跳過 ${r.locked} 種已鎖定` : '')
    + (r.dropped ? `，略過 ${r.dropped} 種無效` : ''));
  saveGame();
  return true;
}

// 立即執行一次自動販賣（不受30秒週期限制，並重新計時）
function runAutoSellNow() {
  const sold = autoSellSelectedItems();
  state.autoSellReadyAt = gameNow() + AUTO_SELL_INTERVAL_MS;
  saveGame();
  return sold;
}
function autoSellSelectedItems() {
  if (!state.autoSellConfig || !state.autoSellConfig.items || state.autoSellConfig.items.length === 0) return false;
  let soldAny = false;
  let totalGold = 0;
  state.autoSellConfig.items.forEach(itemId => {
    const def = ITEMS[itemId];
    const row = state.inventory.find(r => r.item === itemId && !r.instanceId);
    if (!def || !row || row.qty < 1) return;
    if (isItemLocked(itemId)) return;   // 鎖定的道具自動販賣一律跳過
    const qty = row.qty;
    removeItem(itemId, qty);
    const price = Math.round(def.sell * (state.shopOverchargeMult || 1)) * qty;
    state.gold += price; zenyIn('sell', price);
    totalGold += price;
    soldAny = true;
  });
  if (soldAny) logMsg(`🏷️ 自動販賣賣出了選定道具，獲得 ${totalGold} 鋅幣！`);
  return soldAny;
}
function tryAutoSell() {
  if (!state.autoSellConfig) state.autoSellConfig = { enabled: false, items: [] };
  if (!state.autoSellConfig.enabled) return;
  const readyAt = state.autoSellReadyAt || 0;
  if (gameNow() < readyAt) return;
  state.autoSellReadyAt = gameNow() + AUTO_SELL_INTERVAL_MS;
  const g0 = state.gold;
  if (autoSellSelectedItems()) { liveRateGold(state.gold - g0); saveGame(); }
}

/* ---------------- 露天商店（使用者 2026-12-24 改版）----------------
   玩家擺攤賣東西給其他玩家（畫面與連線在 js/market.js，攤位存在雲端）。以前每 60 秒自動用 10 倍價賣給系統的功能已移除。
   商人系或超級初學者、學會露天商店才能擺；只有 1 級，學會就能擺 12 種（玩家回饋 2026-12-27：10 級太吃技能點）。雲端用同一份規則檢查（scripts/gen_cloud_rules.js）。 */
const VEND_BASE_SLOTS = 11;   // 格數＝這個＋技能等級
function vendJob(jobId) { return jobLineHas(jobId, 'merchant') || jobLineHas(jobId, 'supernovice'); }
function vendSlots() {
  const lv = (state && state.learnedSkills && state.learnedSkills.mc_vending) || 0;
  return lv > 0 && vendJob(state.jobId) ? VEND_BASE_SLOTS + Math.min(SKILLS.mc_vending.maxLv, lv) : 0;
}
function canVend() { return vendSlots() > 0; }
/* 讀檔：以前點到 2～10 級的收回 1 級，多點的還到商人／超級初學者的技能點 */
function refundVendingLevels() {
  const lv = (state.learnedSkills || {}).mc_vending || 0, back = lv - SKILLS.mc_vending.maxLv;
  if (!(back > 0)) return 0;
  const j = findSkillJob('mc_vending') || state.jobId;
  state.learnedSkills.mc_vending = SKILLS.mc_vending.maxLv;
  state.jobSkillPoints[j] = (state.jobSkillPoints[j] || 0) + back;
  state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
  logMsg(`🏪 露天商店改成 1 級就能擺 12 種，還給你 ${back} 點技能點。`);
  return back;
}

/* 這個職業算不算鐵匠。**不能只認 `blacksmith`**——轉職到神匠（whitesmith）之後
   jobId 就變了，同一個角色會突然不算鐵匠，鍛造出來的武器前綴掉回「鐵匠」。
   走 parent 鏈（jobLineHas 在 data.js），之後再加鐵匠線的三轉也不必動這裡。 */
function isBlacksmithLine(jobId) { return jobLineHas(jobId, 'blacksmith'); }

// 取得道具顯示名稱
function getItemDisplayName(itemId) {
  const def = ITEMS[itemId];
  return def ? def.name : itemId;
}
/* 插卡後的裝備名稱（官方用戶端規則，使用者 2026-12-08）：
   詞綴預設放名稱前面，CARD_AFFIX_POST 裡的放後面；同一張插多張加「兩倍／三倍／四倍」。
   例：四倍 殘酷的 步兵長矛、棉襯杉 火星之。孔數 [N] 留在最後。 */
const CARD_AFFIX_TIMES = { 2: '兩倍', 3: '三倍', 4: '四倍' };
function getEquipNameWithCards(itemId, cards) {
  const base = getItemDisplayName(itemId);
  if (!cards || !cards.length || typeof CARD_AFFIX === 'undefined') return base;
  const count = new Map();
  cards.forEach(id => { if (id && CARD_AFFIX[id]) count.set(id, (count.get(id) || 0) + 1); });
  if (!count.size) return base;
  const pre = [], post = [];
  count.forEach((n, id) => {
    const word = (n > 1 ? (CARD_AFFIX_TIMES[n] || `${n}倍`) + ' ' : '') + CARD_AFFIX[id];
    (CARD_AFFIX_POST.has(id) ? post : pre).push(word);
  });
  const m = /^(.*?)(\s*\[\d+\])?$/.exec(String(base));
  return [...pre, m[1], ...post].join(' ') + (m[2] || '');
}

/* ---------------- 原料鍛造（鐵/鋼/屬性原石）---------------- */
const MATERIAL_CRAFT_ZENY_COST = 500;
const MATERIAL_CRAFT_SUCCESS_CHANCE = 50;
const MATERIAL_CRAFT_RECIPES = {
  iron:        { unlockCategory: 'iron',  consume: [{ item: 'iron_ore', qty: 1 }],                              result: 'iron' },
  steel:       { unlockCategory: 'steel', consume: [{ item: 'iron', qty: 5 }, { item: 'coal', qty: 1 }],        result: 'steel' },
  stone_fire:  { unlockCategory: 'stone', consume: [{ item: 'boody_red', qty: 10 }],                            result: 'gemstone_fire' },
  stone_water: { unlockCategory: 'stone', consume: [{ item: 'crystal_blue', qty: 10 }],                         result: 'gemstone_water' },
  stone_wind:  { unlockCategory: 'stone', consume: [{ item: 'wind_of_verdure', qty: 10 }],                      result: 'gemstone_wind' },
  stone_earth: { unlockCategory: 'stone', consume: [{ item: 'yellow_live', qty: 10 }],                          result: 'gemstone_earth' },
  /* 毒液製作（#59）：官方的七種材料一項不減，成功率 25%（使用者指定，官方是吃 DEX/LUK 的浮動值）。

     七種材料**全部拿得到**：毒牙（青蛇/毒蛇/黑蛇）、仙人掌刺（摩卡）、蜂針（蜂兵/毒黃蜂）、
     毒魔菇芽孢（黑菇/紅菇/魔菇）、卡勒波迪藥水（紅菇/消防魔）、空瓶（波利那一票）都靠打怪，
     **只有菠色克藥水是道具商人賣的**（3,000z）——本作沒有任何怪掉它。
     官方那條「失敗扣最大HP 25%」沒做：本作鍛造是在城鎮面板上按的，扣血只會逼玩家先補滿再按。 */
  poison_bottle: {
    unlockCategory: 'poison',
    consume: [
      { item: 'posionous_canine', qty: 1 },   // 毒牙
      { item: 'cactus_needle', qty: 1 },      // 仙人掌刺
      { item: 'bee_sting', qty: 1 },          // 蜂針
      { item: 'poison_spore', qty: 1 },       // 毒魔菇芽孢
      { item: 'karvodailnirol', qty: 1 },     // 卡勒波迪藥水
      { item: 'berserk_potion', qty: 1 },     // 菠色克藥水（商店買）
      { item: 'empty_bottle', qty: 1 },       // 空瓶
    ],
    result: 'poison_bottle',
    chance: 25,
  },
  /* 技能耗材（使用者 2026-12-18）：配方照 rAthena db/re/produce_db.txt，不收鋅幣；正版要先買的製作說明書省略，
     學會 skill 就能做。rate：'pharmacy' 照配藥公式；'special' 必定成功、一次做好幾個（materialCraftQty） */
  fire_bottle:           { skill: 'am_pharmacy', rate: 'pharmacy', zeny: 0, consume: [{ item: 'alchol', qty: 1 }, { item: 'transparent_cloth', qty: 1 }, { item: 'empty_bottle', qty: 1 }], result: 'fire_bottle', qty: 3 },
  acid_bottle:           { skill: 'am_pharmacy', rate: 'pharmacy', zeny: 0, consume: [{ item: 'empty_bottle', qty: 1 }, { item: 'immortal_heart', qty: 1 }], result: 'acid_bottle', qty: 3 },
  meneater_plant_bottle: { skill: 'am_pharmacy', rate: 'pharmacy', zeny: 0, consume: [{ item: 'blossom_of_maneater', qty: 2 }, { item: 'empty_bottle', qty: 1 }], result: 'meneater_plant_bottle' },
  alchol:                { skill: 'am_pharmacy', rate: 'pharmacy', rateBonus: 10, zeny: 0, consume: [{ item: 'poison_spore', qty: 5 }, { item: 'stem', qty: 5 }, { item: 'empty_bottle', qty: 1 }, { item: 'empty_cylinder', qty: 1 }], result: 'alchol' },
  seed_of_horny_plant:   { skill: 'gn_s_pharmacy', rate: 'special', diff: 30, zeny: 0, consume: [{ item: 'prickly_fruit', qty: 10 }], result: 'seed_of_horny_plant' },
  bloodsuck_plant_seed:  { skill: 'gn_s_pharmacy', rate: 'special', diff: 30, zeny: 0, consume: [{ item: 'root_of_maneater', qty: 10 }], result: 'bloodsuck_plant_seed' },
  bomb_mushroom_spore:   { skill: 'gn_s_pharmacy', rate: 'special', diff: 15, zeny: 0, consume: [{ item: 'mushroom_spore', qty: 10 }, { item: 'gun_powder', qty: 2 }, { item: 'poison_spore', qty: 5 }], result: 'bomb_mushroom_spore' },
  holy_water:            { skill: 'al_holywater', chance: 100, zeny: 0, consume: [{ item: 'empty_bottle', qty: 1 }], result: 'holy_water' },
};
function materialCraftUnlocked(recipe) {
  return recipe.skill ? skillLv(recipe.skill) > 0 : (state.unlockedMaterialCrafts || []).includes(recipe.unlockCategory);
}
const craftStat = k => { const t = state['_total' + k]; return t != null ? t : (state.stats[k.toLowerCase()] || 0); };
/* 專門配藥一次做出的數量（rAthena skill.cpp GN_S_PHARMACY）。roll：公式裡 31～150 的亂數 */
function materialCraftQty(recipe, roll) {
  if (recipe.rate !== 'special') return recipe.qty || 1;   // qty：官方一次 1 個，火煙瓶、鹽酸瓶改 3 個，不然比直接扣鋅幣還貴（使用者 2026-12-27）
  const lv = skillLv('gn_s_pharmacy');
  if (!lv) return 1;
  const fcp = skillLv('cr_fullprotection') * (roll < 90 ? 7 : 10);
  const v = craftStat('Int') + craftStat('Dex') / 2 + craftStat('Luk') + state.jobLevel + state.baseLevel + roll
    + 5 * (skillLv('am_learningpotion') - 20) + fcp - (620 - 20 * lv + (recipe.diff || 0));
  const full = [7, 8, 8, 9, 9, 10, 10, 11, 11, 12][Math.min(lv, 10) - 1];
  return full - (v < 1 ? 6 : v < 100 ? 5 : v < 300 ? 4 : v < 400 ? 3 : 0);
}

// 這道配方的成功率／花費（沒寫就用原料鍛造的通用值）
function materialCraftChance(recipe) {
  if (recipe && recipe.rate === 'special') return 100;
  if (recipe && recipe.rate === 'pharmacy') {   // rAthena AM_PHARMACY：亂數那段（0.1%～10%）取平均 5%
    return Math.min(100, Math.round(skillLv('am_learningpotion') * 0.5 + skillLv('am_pharmacy') * 3 + state.jobLevel * 0.2
      + craftStat('Int') * 0.05 + craftStat('Dex') * 0.1 + craftStat('Luk') * 0.1 + 5 + (recipe.rateBonus || 0)));
  }
  return (recipe && typeof recipe.chance === 'number') ? recipe.chance : MATERIAL_CRAFT_SUCCESS_CHANCE;
}
function materialCraftCost(recipe) { return (recipe && typeof recipe.zeny === 'number') ? recipe.zeny : MATERIAL_CRAFT_ZENY_COST; }

// times：連做幾次，材料或鋅幣不夠就停
function craftMaterial(kind, times) {
  const recipe = MATERIAL_CRAFT_RECIPES[kind];
  if (!recipe) return false;
  if (!materialCraftUnlocked(recipe)) {
    logMsg('⚠️ 尚未學會這個鍛造技能！');
    return false;
  }
  for (const c of recipe.consume) {
    if (getItemQty(c.item) < c.qty) {
      logMsg('⚠️ 材料不足，無法鍛造！');
      return false;
    }
  }
  const cost = materialCraftCost(recipe);
  if (state.gold < cost) {
    logMsg('⚠️ 鋅幣不足，無法鍛造！');
    return false;
  }

  let made = 0, done = 0;
  for (; done < (times || 1); done++) {
    if (state.gold < cost || recipe.consume.some(c => getItemQty(c.item) < c.qty)) break;
    // 消耗材料（不論成功與否）
    recipe.consume.forEach(c => removeItem(c.item, c.qty));
    state.gold -= cost;
    if (rng() * 100 < materialCraftChance(recipe)) made += materialCraftQty(recipe, 31 + Math.floor(rng() * 120));
  }
  const name = ITEMS[recipe.result].name;
  if (made) addItem(recipe.result, made, 'craft');
  if (done > 1) logMsg(`🔨 製作 ${done} 次，獲得了 ${name} ×${made}！`, 'loot');
  else if (made) logMsg(`🔨 鍛造成功！獲得了 ${name}${made > 1 ? ` ×${made}` : ''}！`, 'loot');
  else logMsg('🔨 鍛造失敗了……材料已經消耗。');
  saveGame();
  return made > 0;
}

/* ---------------- 武器鍛造（官方配方）----------------
   配方照 rAthena db/pre-re/produce_db.txt 武器段（ItemLV 1~3，52 道），材料數量不改。
   本作差異：不需鐵砧／錘子（商店沒賣）、不加屬性原石與星星的角（道具沒有個體屬性）、
   不收鋅幣（官方不收）。成功率照技能敘述：15% + DEX(120 封頂 +20%) + LUK(120 封頂 +10%)
   + 神之金屬研究 + 武器研究（state.craftBonusPct）。cat 對應技能 craftCategory：
   雙手劍歸 bs_sword、雙手斧歸 bs_axe（本作合併）。 */
const WEAPON_CRAFT_RECIPES = {
  sword: { cat: 'sword', wlv: 1, mats: [['iron', 2]] },
  falchion: { cat: 'sword', wlv: 1, mats: [['iron', 30]] },
  blade: { cat: 'sword', wlv: 1, mats: [['iron', 45], ['tooth_of_bat', 25]] },
  lapier: { cat: 'sword', wlv: 2, mats: [['steel', 20]] },
  scimiter: { cat: 'sword', wlv: 2, mats: [['steel', 35]] },
  ring_pommel_saber: { cat: 'sword', wlv: 2, mats: [['steel', 40], ['claw_of_wolves', 50]] },
  saber: { cat: 'sword', wlv: 3, mats: [['steel', 5], ['oridecon', 8], ['white_jewel', 1]] },
  haedonggum: { cat: 'sword', wlv: 3, mats: [['oridecon', 8], ['steel', 10], ['golden_jewel', 1]] },
  tsurugi: { cat: 'sword', wlv: 3, mats: [['oridecon', 8], ['steel', 15], ['dark_red_jewel', 1]] },
  item_1129: { cat: 'sword', wlv: 3, mats: [['oridecon', 16], ['cardinal_jewel_', 1]] },
  knife: { cat: 'dagger', wlv: 1, mats: [['iron', 1], ['jellopy', 10]] },
  cutter: { cat: 'dagger', wlv: 1, mats: [['iron', 25]] },
  main_gauche: { cat: 'dagger', wlv: 1, mats: [['iron', 50]] },
  dirk: { cat: 'dagger', wlv: 2, mats: [['steel', 17]] },
  dagger: { cat: 'dagger', wlv: 2, mats: [['steel', 30]] },
  stiletto: { cat: 'dagger', wlv: 2, mats: [['steel', 40]] },
  gladius: { cat: 'dagger', wlv: 3, mats: [['oridecon', 4], ['steel', 40], ['blue_jewel', 1]] },
  damascus: { cat: 'dagger', wlv: 3, mats: [['oridecon', 4], ['steel', 60], ['bluish_green_jewel', 1]] },
  katana: { cat: 'sword', wlv: 1, mats: [['iron', 35], ['horrendous_mouth', 15]] },
  slayer: { cat: 'sword', wlv: 2, mats: [['steel', 25], ['decayed_nail', 20]] },
  bastard_sword: { cat: 'sword', wlv: 2, mats: [['steel', 45]] },
  two_hand_sword: { cat: 'sword', wlv: 3, mats: [['oridecon', 12], ['steel', 10]] },
  broad_sword: { cat: 'sword', wlv: 3, mats: [['oridecon', 12], ['steel', 20]] },
  claymore: { cat: 'sword', wlv: 3, mats: [['oridecon', 16], ['steel', 20], ['crystal_jewel__', 1]] },
  axe: { cat: 'axe', wlv: 1, mats: [['iron', 10]] },
  battle_axe: { cat: 'axe', wlv: 1, mats: [['iron', 110]] },
  hammer: { cat: 'axe', wlv: 2, mats: [['steel', 30]] },
  buster: { cat: 'axe', wlv: 3, mats: [['oridecon', 4], ['steel', 20], ['orcish_cuspid', 30]] },
  two_handed_axe: { cat: 'axe', wlv: 3, mats: [['oridecon', 8], ['steel', 10], ['violet_jewel', 1]] },
  club: { cat: 'mace', wlv: 1, mats: [['iron', 3]] },
  mace: { cat: 'mace', wlv: 1, mats: [['iron', 30]] },
  smasher: { cat: 'mace', wlv: 2, mats: [['steel', 20]] },
  flail: { cat: 'mace', wlv: 2, mats: [['steel', 33]] },
  chain: { cat: 'mace', wlv: 2, mats: [['steel', 45]] },
  morning_star: { cat: 'mace', wlv: 3, mats: [['steel', 85], ['crystal_jewel', 1]] },
  sword_mace: { cat: 'mace', wlv: 3, mats: [['steel', 100], ['sharp_scale', 20]] },
  stunner: { cat: 'mace', wlv: 3, mats: [['steel', 120], ['voucher_of_orcish_hero', 1]] },
  waghnakh: { cat: 'knuckle', wlv: 1, mats: [['iron', 160], ['scarlet_jewel', 1]] },
  knuckle_duster: { cat: 'knuckle', wlv: 2, mats: [['steel', 50]] },
  hora: { cat: 'knuckle', wlv: 2, mats: [['steel', 65]] },
  fist: { cat: 'knuckle', wlv: 3, mats: [['oridecon', 4], ['cardinal_jewel', 10]] },
  claw: { cat: 'knuckle', wlv: 3, mats: [['oridecon', 8], ['golden_jewel', 10]] },
  finger: { cat: 'knuckle', wlv: 3, mats: [['oridecon', 4], ['white_jewel', 10]] },
  javelin: { cat: 'spear', wlv: 1, mats: [['iron', 3]] },
  spear: { cat: 'spear', wlv: 1, mats: [['iron', 35]] },
  pike: { cat: 'spear', wlv: 1, mats: [['iron', 70]] },
  guisarme: { cat: 'spear', wlv: 2, mats: [['steel', 25]] },
  glaive: { cat: 'spear', wlv: 2, mats: [['steel', 40]] },
  partizan: { cat: 'spear', wlv: 2, mats: [['steel', 55]] },
  trident: { cat: 'spear', wlv: 3, mats: [['oridecon', 8], ['steel', 10], ['skyblue_jewel', 5]] },
  halberd: { cat: 'spear', wlv: 3, mats: [['oridecon', 12], ['steel', 10]] },
  lance: { cat: 'spear', wlv: 3, mats: [['oridecon', 12], ['cardinal_jewel', 3], ['evil_horn', 2]] },
};
const CRAFT_CATEGORY_NAMES = { dagger: '短劍', sword: '劍', axe: '斧頭', knuckle: '拳套', mace: '鈍器', spear: '長矛' };

/* 道具商人「製作材料」（使用者 2026-12-05）：製作技能的材料商人也賣，定價＝回收價×10；成品照樣要用技能做。
   已在其他商店上架的保持原價；配方產物（鐵、鋼）不賣；回收價只有 1 的是佔位值（珍貴以上盧恩原石），不上架；神之金屬這類精煉材料也不賣（使用者 2026-12-05）。
   盧恩石材料由 runes.js 呼叫。 */
const CRAFT_MATERIAL_PRICE_MULT = 10;
const CRAFT_MATERIAL_IDS = new Set();
function stockCraftMaterials(ids, outputs) {
  const sold = new Set(Object.values(NPC_SHOPS).flatMap(s => s.items || []));
  ids.forEach(id => {
    const it = ITEMS[id];
    if (!it || !(it.sell > 1) || REFINEMENT_MATERIALS[id] || sold.has(id) || (outputs && outputs.has(id))) return;
    it.buyPrice = it.sell * CRAFT_MATERIAL_PRICE_MULT;
    NPC_SHOPS.item.items.push(id);
    sold.add(id);
    CRAFT_MATERIAL_IDS.add(id);
  });
}
stockCraftMaterials(
  Object.values(MATERIAL_CRAFT_RECIPES).flatMap(r => r.consume.map(c => c.item))
    .concat(Object.values(WEAPON_CRAFT_RECIPES).flatMap(r => r.mats.map(m => m[0]))),
  new Set(Object.values(MATERIAL_CRAFT_RECIPES).map(r => r.result)));
/* 正版由商人直接賣的技能耗材（使用者 2026-12-18；rAthena npc/re/merchants/shops.txt、3rd_trader.txt）：
   魅影追蹤者塗料、機械工匠彈藥與燃料、特殊合金陷阱、屬性碎片；空試管是做酒精的材料，回收價只有 1 不會自動上架。價格用道具定價，碎片照正版 200z */
const SKILL_SUPPLY_IDS = ['surface_paint', 'face_paint', 'cannon_ball', 'vulcan_bullet', 'magic_gear_fuel', 'liquid_condensed_bullet',
  'special_alloy_trap', 'scarlet_pts', 'indigo_pts', 'yellow_wish_pts', 'lime_green_pts'];
['scarlet_pts', 'indigo_pts', 'yellow_wish_pts', 'lime_green_pts'].forEach(id => { if (ITEMS[id]) ITEMS[id].buyPrice = 200; });
if (ITEMS.empty_cylinder) { ITEMS.empty_cylinder.buyPrice = 3; CRAFT_MATERIAL_IDS.add('empty_cylinder'); }
SKILL_SUPPLY_IDS.concat('empty_cylinder').forEach(id => { if (ITEMS[id] && !NPC_SHOPS.item.items.includes(id)) NPC_SHOPS.item.items.push(id); });
// 肯貝特道具（見 tickConverter 上面的說明）。回收價壓在 500：做一個成本約 1000z，不能做來賣 NPC 賺
Object.keys(CONVERTER_ITEMS).forEach(el => {
  const it = ITEMS[CONVERTER_ITEMS[el]];
  if (!it) return;
  const n = ELEMENT_NAMES[el];
  Object.assign(it, { name: n + '肯貝特', type: 'consumable', converterEle: el, buyPrice: CONVERTER_PRICE, sell: 500,
    desc: `使用後武器變成${n}屬性 ${CONVERTER_SEC / 60} 分鐘（只影響普通攻擊）。自動戰鬥分頁可以設定自動維持。賢者系可以用 1 顆${ITEMS[SAGE_CONVERTER_ORE[el]].name}製作。` });
  if (!NPC_SHOPS.item.items.includes(it.id)) NPC_SHOPS.item.items.push(it.id);
});
// 炸彈香菇芽孢一次能做 12 個，照原本回收價 500 會變成「買材料→做→賣」穩賺，調低
if (ITEMS.bomb_mushroom_spore) ITEMS.bomb_mushroom_spore.sell = 200;

function getCraftingSuccessChance() {
  const st = state.stats || {};
  const dexBonus = Math.min(20, (st.dex || 0) / 120 * 20);
  const lukBonus = Math.min(10, (st.luk || 0) / 120 * 10);
  return Math.min(100, 15 + dexBonus + lukBonus + (state.craftBonusPct || 0));
}

// 不能鍛的原因，null＝可以
function weaponCraftBlockReason(itemId) {
  const r = WEAPON_CRAFT_RECIPES[itemId];
  if (!r || !ITEMS[itemId]) return '沒有這道配方。';
  if (!isBlacksmithLine(state.jobId)) return '只有鐵匠系能鍛造武器。';
  if (!(state.unlockedCraftCategories || []).includes(r.cat)) return `尚未學會${CRAFT_CATEGORY_NAMES[r.cat] || r.cat}製作。`;
  if (r.mats.some(([id, n]) => getItemQty(id) < n)) return '材料不足。';
  return null;
}

function craftWeapon(itemId) {
  const why = weaponCraftBlockReason(itemId);
  if (why) { logMsg('⚠️ ' + why); return false; }
  const r = WEAPON_CRAFT_RECIPES[itemId];
  r.mats.forEach(([id, n]) => removeItem(id, n));   // 成敗都扣
  const success = rng() * 100 < getCraftingSuccessChance();
  if (success) {
    addItem(itemId, 1, 'craft');
    logMsg(`🔨 鍛造成功！獲得了 ${ITEMS[itemId].name}！`, 'loot');
  } else {
    logMsg('🔨 鍛造失敗了……材料已經消耗。');
  }
  saveGame();
  return success;
}

/* ---------------- 地圖切換 ---------------- */
/* 換了地圖，留在地上的技能（陷阱、火柱、火牆、場地魔法）不會跟過來；隊友放的也一樣 */
function clearGround() {
  [state].concat(state.allies || []).forEach(o => {
    if (!o) return;
    o.groundUnits = [];
    if (o.activeFieldEffects) o.activeFieldEffects = o.activeFieldEffects.filter(f => !f.center);
  });
}
function changeMap(mapId, opt) {
  if (_allyWrites && _allyWrites.size) { flushAllyWrites(); _allyWrites = new Map(); }   // 換圖前先把隊友的進度寫好
  const map = MAPS.find(m => m.id === mapId);
  if (!map || shipLocked()) return false;   // 沉船劇情中（js/ship_tutorial.js）
  if (towerInside() && !(opt && opt.tower)) { logMsg('⚠️ 在無盡之塔裡不能換地圖，要按「離開」。'); return false; }
  if (!(opt && opt.travel)) cancelTravel(true);   // 手動換圖就不趕路了
  state.sitting = false;   // 換圖就站起來
  const prevMapId = state.mapId;
  state.mapId = mapId;
  clearGround();
  if (typeof townEnter === 'function') townEnter(mapId);   // T27：分區城鎮從城門口進
  // 回安全區全隊免費滿血復活（#83）——不然倒地的隊友只能靠天地樹葉子
  if ((map.monsters || []).length === 0) reviveAlliesInTown();
  codexRecordMap(mapId); // 探索成就用
  state.monsters = [];
  state.monster = null;
  state._enterFrom = prevMapId;   // 地圖族群照「回上一張圖的傳點」擺，人就站在那個傳點上（buildMobField）
  logMsg(`前往「${map.name}」。`);
  spawnMonster();
  settleArrivingAllies(prevMapId);
  if (opt && opt.party) movePartyWith(prevMapId);
  saveGame();
  return true;
}
/* 讀檔時被放回城（道館、攻城、魔法大賽中斷、地圖已刪除）的是玩家自己；當初一起進去的隊友存檔還寫著舊圖，
   下次上線就變成隊伍散在兩張圖（使用者 2026-12-07）。跟著搬過來；存檔地圖已經不存在的隊友也一併放到玩家這裡。 */
function relocatePartyOnLoad(prevMapId) {
  const moved = state.mapId !== prevMapId;
  partySlotList(state).forEach(slot => {
    if (String(slot) === String(currentSlot)) return;
    const raw = readSaveSlot(slot);
    if (!raw || !raw.jobId) return;
    const gone = !MAPS.some(m => m.id === raw.mapId);
    if ((moved && raw.mapId === prevMapId) || gone) { raw.mapId = state.mapId; raw.travel = null; writeSaveSlot(slot, raw); }
  });
}
/* 隊伍一起換圖（D1b）：趕路、傳送 NPC、坐船時，原本跟玩家同一張圖的隊友一起過去，
   連他們自己存檔裡的位置也改掉。state.partyFollow＝false（世界地圖可關）就只有玩家走。
   要在 settleArrivingAllies 之後：那支是給「本來就在新地圖等的人」結算經驗，跟著走的不算 */
function movePartyWith(prevMapId) {
  if (state.partyFollow === false || _settlingMove) return [];
  const moved = [];
  (state.allies || []).forEach(a => {
    if (!a || (a._homeMapId || a.mapId) !== prevMapId) return;
    if (settleAllyBeforeMove(a)) pullAllyLevels(a);   // 先照舊圖結算他還沒領的離線收益，再改他存檔的地圖；快照的等級跟上，免得被寫回舊值
    a._homeMapId = state.mapId;
    const raw = readSaveSlot(a._slot);
    if (raw) { raw.mapId = state.mapId; writeSaveSlot(a._slot, raw); }
    moved.push(a);
  });
  return moved;
}

/* ---------------- NPC 傳送（D1b）----------------
   城鎮付費傳到 WORLD.towns 的城鎮：主城 1000z、其他 5000z，隊伍最高等級要到開放等級。
   回傳失敗原因字串，成功回 null。 */
/* 傳送用的等級：轉生過、Second Life 的角色已經到過 Lv99，照 99 算（使用者 2026-11-17） */
function warpLevelOf(c) {
  const lv = (c && c.baseLevel) || 1;
  return c && (c.rebirthCount > 0 || c.secondLife > 0) ? Math.max(lv, 99) : lv;
}
/* 傳送開放等級一律比表上寫的低 30（使用者 2026-12-21），最低 1。城鎮、特殊地區、畫面顯示都走這支 */
const WARP_LV_RELIEF = 30;
function warpReqLv(lv) { return Math.max(1, (lv || 0) - WARP_LV_RELIEF); }
function partyTopLevel() {
  return Math.max(warpLevelOf(state), ...allyList().map(warpLevelOf));
}
/* 傳送費：還沒一轉的新手免費（使用者 2026-11-23：出生在主城，新手只有 50z，不然出不去） */
function npcWarpIsNoviceFree() { return !((JOB_TREE[state.jobId] || {}).tier); }
function npcWarpCost(townId) {
  const t = WORLD.towns.find(x => x.id === townId);
  return !t || npcWarpIsNoviceFree() || (typeof questWaitsIn === 'function' && questWaitsIn(townId)) ? 0 : t.cost;
}
function npcWarpBlockReason(townId) {
  const t = WORLD.towns.find(x => x.id === townId);
  if (!t) return '沒有這個傳送目的地。';
  if (!(currentMap() || {}).town) return '要在城鎮找傳送 NPC。';
  if (townId === state.mapId) return '你已經在這裡了。';
  if (partyTopLevel() < warpReqLv(t.lv)) return `${t.name}要 Lv${warpReqLv(t.lv)} 才開放。`;
  if ((state.gold || 0) < npcWarpCost(townId)) return `鋅幣不足（需要 ${npcWarpCost(townId).toLocaleString()}z）。`;
  return null;
}
/* 特殊地區傳送（js/towns.js SPECIAL_WARPS）：要在城鎮、等級夠、付錢（新手免費），走傳送之陣過去 */
function specialWarpBlockReason(id) {
  const s = typeof SPECIAL_WARPS !== 'undefined' && SPECIAL_WARPS.find(x => x.id === id);
  if (!s || !MAPS.some(m => m.id === id)) return '沒有這個傳送目的地。';
  if (!(currentMap() || {}).town) return '要在城鎮找傳送 NPC。';
  if (state.mapId === id) return '你已經在這裡了。';
  if (partyTopLevel() < warpReqLv(s.lv)) return `要 Lv${warpReqLv(s.lv)} 才開放。`;
  const cost = npcWarpIsNoviceFree() ? 0 : SPECIAL_WARP_COST;
  if ((state.gold || 0) < cost) return `鋅幣不足（需要 ${cost.toLocaleString()}z）。`;
  return null;
}
function specialWarp(id) {
  const why = specialWarpBlockReason(id);
  if (why) { logMsg('⚠️ ' + why); return why; }
  cancelTravel(true);
  const cost = npcWarpIsNoviceFree() ? 0 : SPECIAL_WARP_COST;
  state.gold -= cost;
  const name = (MAPS.find(m => m.id === id) || {}).name || id;
  logMsg(cost ? `🌀 支付 ${cost.toLocaleString()}z，傳送 NPC 打開了通往「${name}」的傳送之陣。` : `🌀 傳送 NPC 打開了通往「${name}」的傳送之陣。`);
  startWarpPortal(id);
  return null;
}
/* H3（使用者 2026-12-06）：世界地圖一鍵出發。在城鎮直接找傳送 NPC 傳；在野外先走回最近的城再傳；
   傳到之後接著沿傳送點走到 dest（tickTravel 接手）。費用照一般傳送 */
function travelViaWarp(townId, dest) {
  const goal = { map: townId, dest: dest && dest !== townId ? dest : null };
  if ((currentMap() || {}).town) {
    if (npcWarp(townId)) return false;
    state.townGoal = goal.dest ? goal : null;   // npcWarp 會清掉 townGoal，傳完再設
    return true;
  }
  state.townGoal = goal;
  if (startTravel(nearestTownId(state.mapId))) return true;
  state.townGoal = null;
  return false;
}
function npcWarp(townId) {
  const why = npcWarpBlockReason(townId);
  if (why) { logMsg('⚠️ ' + why); return why; }
  const t = WORLD.towns.find(x => x.id === townId);
  cancelTravel(true);
  const cost = npcWarpCost(townId);
  state.gold -= cost;
  logMsg(cost ? `🌀 支付 ${cost.toLocaleString()}z，傳送 NPC 打開了通往「${t.name}」的傳送之陣。` : `🌀 傳送 NPC 打開了通往「${t.name}」的傳送之陣。`);
  startWarpPortal(townId);
  return null;
}

/* 傳送之陣的記錄點（state.warpMemos，最舊的在前）。數量看技能等級 */
function warpMemoMax() {
  const lv = skillLv('al_warp');
  const sk = SKILLS.al_warp;
  return lv && sk ? lvArr(sk.memoSlots, lv) : 0;
}
function memoWarpPoint() {
  const max = warpMemoMax();
  if (!max) { logMsg('⚠️ 要先學會傳送之陣。'); return false; }
  const list = (state.warpMemos || []).filter(id => id !== state.mapId);
  list.push(state.mapId);
  while (list.length > max) list.shift();
  state.warpMemos = list;
  logMsg(`📌 記錄了「${(currentMap() || {}).name}」（${list.length}/${max}）。`);
  saveGame();
  return true;
}
function warpPortalTo(mapId) {
  if (!skillLv('al_warp')) { logMsg('⚠️ 要先學會傳送之陣。'); return false; }
  if (!(state.warpMemos || []).includes(mapId)) { logMsg('⚠️ 只能傳到記錄過的地圖。'); return false; }
  if (mapId === state.mapId) { logMsg('⚠️ 你已經在這裡了。'); return false; }
  if (state.casting && state.casting.skillId === 'al_warp') { state._warpDest = mapId; return true; }
  // 正在放別的技能：先記住，這期間不再自動放技能，一有空檔就施放（tickWarpWait）
  if (state.casting || gameNow() < (state.acdUntil || 0)) {
    _warpWait = { st: state, from: state.mapId, to: mapId, until: gameNow() + WARP_WAIT_MS };
    logMsg('✨ 準備施放傳送之陣，等目前的技能放完。');
    return true;
  }
  return castWarpTo(mapId);
}
function castWarpTo(mapId) {
  _warpWait = null;
  state._warpDest = mapId;
  const ok = castSkill('al_warp');
  if (!ok) {
    state._warpDest = null;
    logMsg(`⚠️ 現在無法施放傳送之陣${state.sp < skillSpCost(SKILLS.al_warp, skillLv('al_warp')) ? '：SP 不足' : ''}。`);
  }
  return ok;
}
const WARP_WAIT_MS = 15000;
let _warpWait = null;
function warpWaiting() { return !!_warpWait && _warpWait.st === state; }
/* 只等空檔，開始詠唱後被打斷就照一般技能處理，不重試 */
function tickWarpWait(now) {
  if (!_warpWait || _warpWait.st !== state) return;
  const w = _warpWait;
  if (w.from !== state.mapId || now > w.until) { _warpWait = null; return; }
  if (state.casting || now < (state.acdUntil || 0)) return;
  castWarpTo(w.to);
}

// 坐船（D1b）：要人在出發的城鎮（或島上回程）才搭得上
function takeFerry(to, keep) {   // keep＝趕路中的一段，後面還要接著走
  const f = ferriesFrom(state.mapId).find(x => x.to === to);
  if (!f) { logMsg('⚠️ 這裡搭不到往那裡的船。'); return false; }
  if (!keep) cancelTravel(true);
  logMsg(`⛵ 搭${f.via}到「${(MAPS.find(m => m.id === to) || {}).name || to}」。`);
  return changeMap(to, { party: true, travel: !!keep });
}

/* ---------------- 存讀檔 ---------------- */
let lastSaveTs = 0;
function saveGameThrottled() {
  if (gameNow() - lastSaveTs > 5000) saveGame();
}
let _tabSessionBlocked = false;
function tabSessionBlocked() { return _tabSessionBlocked; }
function setTabSessionBlocked(v) { _tabSessionBlocked = !!v; }
/* 正在玩的這個人：經驗和道具都是現場拿到的，兩條時鐘一起推。 */
function stampPlayedClocks() {
  if (!state) return;
  const now = gameNow();
  state.lastActiveAt = now;
  state.lastExpAt = now;
  state.lastLootAt = now;
}
function activityClock(key) {
  const v = state && state[key];
  return (typeof v === 'number' && v > 0) ? v : ((state && state.lastActiveAt) || gameNow());
}
/* 回傳角色存檔有沒有寫進去（倉庫搬東西要看，warehouseMove） */
function saveGame() {
  if (!state || _tabSessionBlocked || _suppressSave || _leftGame) return false;
  /* 換身期間（withAlly）**絕對不能存**（#105）：那時候的 `state` 是隊友快照，
     存下去等於把玩家的存檔格整個換成隊友——名字、職業、等級、背包全部變成他的。

     `withAlly()` 的註解本來就寫著「不要在 fn 裡呼叫 saveGame()」，但那是靠自律，
     而隊友跑的是**同一支 `playerAttack()`**：裡面的 `tryAutoSpells()` 打到卡片的
     自動念咒就會 `castSkill()`，castSkill 尾端有 saveGame()。
     實測隊友裝一張牛蛙卡（普攻機率放毒刃），普攻五下就把玩家的角色蓋掉了。

     隊友的狀態不會因此漏存：隊友快照住在 `state.allies` 裡，
     換回玩家之後的任何一次正常存檔都會把它一起寫進去。 */
  if (_allyActing) return false;
  let wrote = false;
  try {
    /* 迴圈停著（分頁在背景、等雲端確認、雲端暫停）就不是在玩，離線時鐘不能往前推：
       以前背景每 5 分鐘的雲端上傳會先存檔，離線收益一直被歸零（使用者 2026-12-20） */
    if (_loopOn !== false) stampPlayedClocks();
    // 隊友身上的戰場欄位是代理（FIELD_SHARED_KEYS，不可列舉），不會重複存進快照
    localStorage.setItem(getSlotKey(currentSlot), saveJson(state));
    wrote = true;
    zenySettle();
    itemInSettle();
    codexSave();
    if (typeof walletSave === 'function') walletSave();   // 全帳號點數（js/cash_shop.js）
    noteSlotWrite(currentSlot, state, 'saveGame');
    lastSaveTs = gameNow();
  } catch (e) { noteSaveFailure(e); }
  return wrote;
}
/* 存檔寫不進去（多半是瀏覽器的本機空間滿了）：以前靜默略過，玩家換角色或重開才發現進度沒了
   （使用者 2026-12-08）。改成主控台記錄＋提示，同一分鐘只提示一次 */
let _saveFailNoticeAt = 0;
/* 寫入失敗的累計次數與最後時間。空間滿了連這個也可能寫不進去，所以記憶體也留一份 */
const SAVE_FAIL_KEY = 'ro_idle_save_fail';
let _saveFail = null;
function saveFailInfo() {
  if (!_saveFail) { try { _saveFail = JSON.parse(localStorage.getItem(SAVE_FAIL_KEY) || 'null'); } catch (e) { /* 損壞就重記 */ } }
  if (!_saveFail || !(_saveFail.n >= 0)) _saveFail = { n: 0, at: 0 };
  return _saveFail;
}
function noteSaveFailure(e) {
  console.error('存檔失敗', e);
  const info = saveFailInfo();
  info.n++; info.at = gameNow();
  try { localStorage.setItem(SAVE_FAIL_KEY, JSON.stringify(info)); } catch (e2) { /* 留在記憶體 */ }
  if (gameNow() - _saveFailNoticeAt < 60000) return;
  _saveFailNoticeAt = gameNow();
  const full = e && (e.name === 'QuotaExceededError' || /quota/i.test(String(e.message || e)));
  const msg = full ? '⚠️ 存檔失敗：瀏覽器的本機存檔空間滿了，進度沒有存到。請刪掉不用的角色或匯出備份。'
    : '⚠️ 存檔失敗，進度沒有存到。';
  logMsg(msg);
  if (typeof showToast === 'function') showToast(msg);
}
function loadGame() {
  try {
    codexMergeOldSlots();
    if (typeof walletMergeOldSlots === 'function') walletMergeOldSlots();   // 舊存檔的商城／MVP 點數併進全帳號錢包
    const raw = localStorage.getItem(getSlotKey(currentSlot));
    if (!raw) return false;
    state = renameSavedItems(slimSaveSnapshots(JSON.parse(raw)));
    zenyOpen();
    _leftGame = false;
    state._manualDir = null; state._manualTo = null;   // 按著方向鍵離開的，回來不要自己一直走
    // 管理員圓盾換成一般圓盾後，這個職業穿不了的（例：妖術師）放回背包
    if (raw.includes('"ahura_mazda"') && getEquipBaseItemId('shield') === 'buckler' && equipBlockReason('buckler')) returnEquipToInventory('shield');
    // 已刪除的道具（js/item_prune.js）從背包拿掉，不然畫面查不到定義
    // 插在上面的卡片退回背包；正穿著的整格清空
    Object.entries(state.equip || {}).forEach(([slot, ref]) => {
      const inst = ref && state.instances && state.instances[ref];
      if (!ref || ITEMS[inst ? inst.item : ref]) return;
      state.equip[slot] = null;
      if (inst) (state.inventory = state.inventory || []).push({ item: inst.item, qty: 1, instanceId: ref });
    });
    if (Array.isArray(state.inventory)) {
      const back = [];
      state.inventory = state.inventory.filter(r => {
        if (!r || ITEMS[r.item]) return !!r;
        const inst = r.instanceId && state.instances && state.instances[r.instanceId];
        if (inst) { back.push(...(inst.cards || []).filter(c => ITEMS[c])); delete state.instances[r.instanceId]; }
        return false;
      });
      back.forEach(c => addItem(c, 1, 'back'));
    }
    if (!state.lastActiveAt) state.lastActiveAt = gameNow();
    if (!state.lastExpAt) state.lastExpAt = state.lastActiveAt;
    if (!state.lastLootAt) state.lastLootAt = state.lastActiveAt;
    if (!state.autoPotion) state.autoPotion = { enabled: true, primary: '', fallback: 'red_potion', hpThreshold: 50 };
    if (typeof state.autoPotion.hpThreshold !== 'number') state.autoPotion.hpThreshold = 50;
    // 舊版 tier 欄位遷移
    if (state.autoPotion.tier && !state.autoPotion.fallback) {
      state.autoPotion.fallback = state.autoPotion.tier;
      delete state.autoPotion.tier;
    }
    if (typeof state.autoBuyPotion !== 'boolean') state.autoBuyPotion = true;
    if (typeof state.autoBuyArrow !== 'boolean') state.autoBuyArrow = true;
    if (typeof state.autoBuyMats !== 'boolean') state.autoBuyMats = true;
    // 隊友（#83）：舊存檔沒有這些欄位
    if (!Array.isArray(state.allies)) state.allies = [];
    state.allies.forEach(a => { if (a) a._lastAttackAt = 0; });
    upgradeFormationKeys();
    if (typeof state.autoBuyReviveLeaf !== 'boolean') state.autoBuyReviveLeaf = true;
    if (typeof state.autoReviveAlly !== 'boolean') state.autoReviveAlly = true;
    if (!state.allyPotion) state.allyPotion = { enabled: true, primary: '', fallback: ALLY_POTION_FALLBACK, hpThreshold: 50 };
    if (typeof state.autoBuyAllyPotion !== 'boolean') state.autoBuyAllyPotion = true;
    delete state.farmMode;   // 打寶模式已移除
    // 隊友藍水（#105）：舊存檔補上預設，不然隊友放完技能就再也沒 SP
    if (!state.allySpPotion) state.allySpPotion = { enabled: true, primary: '', fallback: ALLY_SP_POTION_FALLBACK, spThreshold: 30 };
    if (typeof state.autoBuyAllySpPotion !== 'boolean') state.autoBuyAllySpPotion = true;
    if (typeof state.autoBuyAllyArrow !== 'boolean') state.autoBuyAllyArrow = true;
    if (typeof state.allySfxRatio !== 'number') state.allySfxRatio = 0.5;
    if (typeof state.allySfxOff !== 'boolean') state.allySfxOff = false;
    if (!state.autoSpPotion) state.autoSpPotion = { enabled: false, primary: '', fallback: 'blue_potion', spThreshold: 30 };
    if (typeof state.autoSpPotion.spThreshold !== 'number') state.autoSpPotion.spThreshold = 30;
    if (typeof state.autoBuySpPotion !== 'boolean') state.autoBuySpPotion = false;
    if (!state.autoCandy || !Array.isArray(state.autoCandy.items)) state.autoCandy = { enabled: false, items: [] };
    if (!state.autoSnack || typeof state.autoSnack.keep !== 'number') state.autoSnack = { enabled: false, keep: 30 };
    if (!state.autoAspdPotion) state.autoAspdPotion = { enabled: false, items: [] };
    if (!Array.isArray(state.autoAspdPotion.items)) state.autoAspdPotion.items = [];
    if (typeof state.autoBuyAspdPotion !== 'boolean') state.autoBuyAspdPotion = false;
    if (typeof state.muted !== 'boolean') state.muted = false;
    // 虛擬對手是臨時資料，不跨存檔：讀檔時對戰作廢、場上找不到定義的怪拿掉
    state.vDuel = null;
    if (Array.isArray(state.monsters)) state.monsters = state.monsters.filter(m => m && MONSTERS[m.defId]);
    const loadMap0 = state.mapId;
    if (typeof gmtOnLoad === 'function') gmtOnLoad();   // 吉芬魔法大賽中斷：照打贏的輪數結算
    if (typeof gvgOnLoad === 'function') gvgOnLoad();   // 攻城中斷：放回主城
    // 倒著等人扶的時候存的檔：當作被抬回城
    if (state._fallen) { state._fallen = null; if (!(state.hp > 0)) { state.mapId = respawnMapId(state.mapId); state.monsters = []; state.monster = null; state.bossCasts = []; state.hp = state.maxHp; state.sp = state.maxSp; } }
    if (typeof dojoOnLoad === 'function') dojoOnLoad();   // 道館中斷：照打完的關數給代幣
    if (typeof towerOnLoad === 'function') towerOnLoad();   // 無盡之塔：接著打這一層
    // 走不到的地圖已刪除（2026-12-06）：停在那裡的存檔放回主城
    if (!currentMap()) { state.mapId = HUB_TOWN; state.travel = null; }
    shipOnLoad();
    relocatePartyOnLoad(loadMap0);
    if (Array.isArray(state.warpMemos)) state.warpMemos = state.warpMemos.filter(id => MAPS.some(m => m.id === id));
    // 舊存檔沒有 DPS 統計，補一份空的（從讀檔當下開始算）
    if (!state.dpsTracker || typeof state.dpsTracker.damage !== 'number') {
      state.dpsTracker = { since: gameNow(), damage: 0, exp: 0, jobExp: 0, gold: 0, kills: 0 };
    }
    // 圖鑑遷移：舊存檔沒有紀錄，至少把背包/裝備裡現有的東西補登為「已取得」，
    // 免得老角色開圖鑑看到一片空白
    if (!state.codex) {
      state.codex = { mon: {} };
      const had = (id, n) => { if (ITEMS[id] && !codexShared().item[id]) codexRecordItem(id, n); };
      (state.inventory || []).forEach(r => had(r.item, r.qty));
      Object.values(state.equip || {}).forEach(id => had(id, 1));
      allEquippedCards().forEach(id => had(id, 1));
    }
    codexRecordMap(state.mapId); // 至少把現在站的地圖算進去
    if (typeof state.deaths !== 'number') state.deaths = 0;
    if (!state.achievements) state.achievements = { done: {}, points: 0 };
    if (!state.lockedItems) state.lockedItems = {};
    state.autoSkillConfig = migrateAutoSkillConfig(state.autoSkillConfig);
    if (!state.autoSupportSkills) state.autoSupportSkills = {};
    if (!state.autoHealConfig) state.autoHealConfig = {};
    // 多怪物系統遷移
    if (!state.monsters) state.monsters = [];
    if (!state.maxMonsters) state.maxMonsters = MELEE_MAX_MONSTERS;
    if (!state.monsterIdCounter) state.monsterIdCounter = 0;
    state.encounterMode = 'melee';   // 遇怪模式已移除（v2），舊存檔的遠攻／不遇怪一律改回近戰
    if (state.autoAttack == null) state.autoAttack = true;
    if (!state.lastSpawnTime) state.lastSpawnTime = 0;
    if (!state.bossKills) state.bossKills = {};   // 頭目擊殺紀錄（#137）：舊存檔沒有這格
    migrateBossKills(state);                      // 初版平鋪紀錄搬進 [0]
    backfillBossKills(state);
    // 如果舊存檔有 state.monster 但沒有 state.monsters，遷移過來
    if (state.monster && state.monsters.length === 0) {
      state.monsters = [state.monster];
      state.monster = state.monsters[0];
    }
    // 技能點遷移：如果沒有 jobSkillPoints，從全域 skillPoints 初始化
    if (!state.jobSkillPoints) {
      state.jobSkillPoints = {};
      if (state.skillPoints > 0) {
        state.jobSkillPoints[state.jobId] = state.skillPoints;
      }
    }
    // 同步全域技能點
    state.skillPoints = Object.values(state.jobSkillPoints).reduce((a, b) => a + b, 0);
    if (!state.lastAttackTime) state.lastAttackTime = gameNow();
    state.lastAttackTime = gameNow(); // 防止離線時間差造成爆量攻擊
    if (!state.attackAccumulator) state.attackAccumulator = 0;
    state.attackAccumulator = 0;

    // Migration: add new equip slots if missing
    if (!state.equip) state.equip = {};
    if (!state.equip.head_top) state.equip.head_top = null;
    if (!state.equip.head_mid) state.equip.head_mid = null;
    if (!state.equip.head_bottom) state.equip.head_bottom = null;
    if (!state.equip.shield) state.equip.shield = null;
    if (!state.equip.garment) state.equip.garment = null;
    if (!state.equip.footgear) state.equip.footgear = null;
    if (!state.equip.accessory1) state.equip.accessory1 = null;
    if (!state.equip.accessory2) state.equip.accessory2 = null;
    if (!state.equip.ammo) state.equip.ammo = null;
    delete state.equipSkin;
    if (!state.refinement) state.refinement = {};
    if (!state.equippedCards) state.equippedCards = {};
    if (!state.instances) state.instances = {};
    // 卡片改成一欄位多張後，舊存檔的單張字串要正規化成陣列；
    // 順便丟掉插在不合法部位的卡（早期沒有部位檢查，可能插錯地方），卡片退回背包不沒收
    Object.keys(state.equippedCards).forEach(slot => {
      const v = state.equippedCards[slot];
      if (!v) { delete state.equippedCards[slot]; return; }
      let list = Array.isArray(v) ? v.slice() : [v];
      const kept = [];
      list.forEach(id => {
        const card = CARDS[id];
        if (!card) return;                                   // 卡片已不存在
        if (!cardFitsSlot(card, slot)) { addItem(id, 1, 'back'); return; }
        kept.push(id);
      });
      const max = state.equip[slot] ? getEquipCardSlots(slot) : 0;
      while (kept.length > max) addItem(kept.pop(), 1, 'back');       // 超過孔數的退回背包
      if (kept.length) state.equippedCards[slot] = kept; else delete state.equippedCards[slot];
    });
    /* Migration（#98）：服事四支技能的 id 改成官方的。以前的 id 跟名字錯開一格，
       讀程式碼時對不上（`blessing` 裝的是加速術、`cure` 裝的是天使之淚）。

       這是一個**環**（blessing→increaseagi→…→cure），所以要另建一份再換掉，
       不能就地改——就地改會讓先換的那支被後換的蓋掉。

       **只搬真的還是舊式 id 的存檔**：這支在每次 loadGame 都會執行，而新版
       `blessing`（天使之賜福）、`cure`（治療術）本身就是合法 id。無條件再跑一次
       會把它們併進 `increaseagi`／`holywater`，技能點憑空消失。舊式存檔**必定**
       含 `aquabenedicta`／`curestatus`（新式存檔不會有），用這兩個 key 當指標，
       沒有就整段跳過，順便避免重複搬。 */
    (function migrateAcolyteSkillIds() {
      const MAP = { blessing: 'al_incagi', aquabenedicta: 'blessing',
        cure: 'al_holywater', curestatus: 'cure' };
      const conv = id => (id && MAP[id]) || id;
      const remapObj = o => {
        if (!o) return o;
        const out = {};
        Object.keys(o).forEach(k => { out[conv(k)] = o[k]; });
        return out;
      };
      const isOldFormat = st => {
        if (!st || !st.learnedSkills) return false;
        return st.learnedSkills['aquabenedicta'] != null || st.learnedSkills['curestatus'] != null;
      };
      const fix = st => {
        if (!st || !isOldFormat(st)) return;
        st.learnedSkills = remapObj(st.learnedSkills);
        st.cooldowns = remapObj(st.cooldowns);
        st.autoSupportSkills = remapObj(st.autoSupportSkills);
        if (st.plagiarismSkillId) st.plagiarismSkillId = conv(st.plagiarismSkillId);
        if (st.autoSkillConfig) {
          st.autoSkillConfig.skillId = conv(st.autoSkillConfig.skillId);
          st.autoSkillConfig.skillId2 = conv(st.autoSkillConfig.skillId2);
        }
      };
      fix(state);
      (state.allies || []).forEach(fix);     // 隊友快照裡也有一份自己的技能表
    })();
    // Migration：舊存檔的精煉度掛在itemId、卡片掛在欄位，改成掛在「那一件裝備」的個體紀錄上
    (function migrateEquipToInstances() {
      let n = 0;
      EQUIP_SLOTS_ALL.forEach(slot => {
        const cur = state.equip[slot];
        if (!cur || state.instances[cur]) return;   // 空欄位或已經是個體
        const legacyRefine = state.refinement[cur] || 0;
        const legacyCards = state.equippedCards[slot] || [];
        if (legacyRefine > 0 || legacyCards.length) {
          const id = cur + '#mig' + gameNow() + '_' + (n++);
          state.instances[id] = { item: cur, refine: legacyRefine, cards: legacyCards.slice() };
          state.equip[slot] = id;
          delete state.equippedCards[slot];
        }
      });
    })();

    Object.values(state.instances).forEach(returnMisfitCards);

    fixHeadgearSlots();

    // Migration: convert old boolean learnedSkills to level format
    if (state.learnedSkills) {
      Object.keys(state.learnedSkills).forEach(k => {
        if (state.learnedSkills[k] === true) {
          state.learnedSkills[k] = 1; // convert boolean to level 1
        }
      });
    }

    // Migration: 清理不存在的怪物引用
    if (state.monsters && state.monsters.length > 0) {
      state.monsters = state.monsters.filter(m => MONSTERS[m.defId]);
      if (state.monsters.length === 0) {
        state.monster = null;
      } else {
        state.monster = state.monsters[0];
      }
    }
    if (state.monster && !MONSTERS[state.monster.defId]) {
      state.monster = null;
      state.monsters = [];
    }

    // 舊存檔補發轉職自帶的被動（技能是後來才加的，不補就永遠拿不到）
    if (typeof grantAutoSkills === 'function') grantAutoSkills(false);
    // 補回舊版重置 bug 吃掉的進階二轉／三轉技能點（#116）
    refundVendingLevels();   // 要在補差額之前，才不會重複補
    repairSkillPointDeficit();
    // 補回被舊版重置刪掉的任務技能（轉職自帶 1 級，讀檔不會自己補）
    repairQuestSkills();
    recomputeDerived(false);
    claimMercLedger();
    syncPartyOnLoad();
    if (typeof syncWorldChatPlayer === 'function') syncWorldChatPlayer();
    return true;
  } catch (e) {
    console.error('loadGame error:', e);
    return false;
  }
}

/* ---------------- 離線掛機結算 ----------------
   回傳結算摘要（若離線時間太短則回傳 null），並直接把結果套用到 state 上。
------------------------------------------------- */
/* minMs：低於這個時間就不結算（省下抽樣成本）。預設是開遊戲讀檔用的 30 秒門檻。

   切分頁那條路（#135）會傳一個小很多的值：使用者描述的情境正是「頻繁切換畫面」，
   沿用 30 秒的話每次切走 20 秒就完全沒有收益——主迴圈已經停了，那段時間會憑空蒸發，
   比修之前還糟。彈窗與紀錄另有自己的門檻，在 deliverOfflineResult() 那邊擋。 */
/* 離線經驗一級一級灌。同一級裡用地圖權重算平均一場，灌到有人升級就重算等級差。
   頭目照這一段的時間比例，用當下等級。掉落不走這裡。 */
function pourOfflineGapExp(pool, totalWeight, normalKills, bossList, dmgBy, excludeSlots) {
  const owner = state;
  const normals = (pool || []).map(m => ({ def: MONSTERS[m.id], weight: m.weight || 0 })).filter(m => m.def);
  const weightSum = totalWeight > 0 ? totalWeight : normals.reduce((s, m) => s + m.weight, 0);
  const bosses = (bossList || []).map(b => ({ def: MONSTERS[b.id], kills: b.kills || 0 })).filter(b => b.def && b.kills > 0);
  const skip = Array.isArray(excludeSlots) ? excludeSlots : Object.keys(excludeSlots || {});
  const roster = partyExpContext(owner, skip).roster;
  const saved = roster.map(m => m.baseLevel);
  const shadow = roster.map(m => ({
    member: m,
    level: m.baseLevel || 1,
    exp: m.baseExp || 0,
    cap: baseLevelCapOf(m.jobId, m),
    base: 0,
    job: 0,
  }));
  const candyOf = member => (member === owner ? candyMult('expboost') : withAlly(member, () => candyMult('expboost')));
  shadow.forEach(s => { s.candy = candyOf(s.member); });
  const sync = () => { shadow.forEach(s => { s.member.baseLevel = s.level; }); };
  const restore = () => { roster.forEach((m, i) => { m.baseLevel = saved[i]; }); };
  const climb = s => {
    let guard = 0;
    while (s.level < s.cap && s.exp + 1e-6 >= expToNextBaseLevel(s.level) && guard++ < 300) {
      s.exp = Math.max(0, s.exp - expToNextBaseLevel(s.level));
      s.level++;
    }
  };
  shadow.forEach(climb);
  let left = Math.max(0, normalKills || 0);
  let guard = 0;
  try {
    while ((left > 1e-6 || bosses.some(b => b.kills > 1e-6)) && guard++ < 800) {
      sync();
      const ctx = partyExpContext(owner, skip);
      let soonest = Infinity;
      const rates = shadow.map(s => {
        const share = partyMemberShare(ctx, s.member, owner, dmgBy);
        const run = () => {
          let perBase = 0, perJob = 0, bossBase = 0, bossJob = 0;
          const add = (def, mult, boss) => {
            if (!def || !(mult > 0) || !(share > 0)) return;
            const rate = levelGapExpRate(def.level || 1, state.baseLevel || 1) * memberKillExpMult(def) * share;
            if (boss) { bossBase += (def.exp || 0) * rate * mult; bossJob += (def.jobExp || 0) * rate * mult; return; }
            perBase += (def.exp || 0) * rate * mult;
            perJob += (def.jobExp || 0) * rate * mult;
          };
          if (weightSum > 0) normals.forEach(n => add(n.def, n.weight / weightSum));
          // 首領是「總額」，不能加進每隻小怪的平均（以前加進去再乘小怪總數，放大幾千倍，2026-12-19）
          bosses.forEach(b => add(b.def, b.kills, true));
          return { perBase, perJob, bossBase, bossJob };
        };
        const got = s.member === owner ? run() : withAlly(s.member, run);
        const paced = (left > 1e-6 ? got.perBase + got.bossBase / left : got.bossBase) * (s.candy || 1);
        if (s.level < s.cap && paced > 0) {
          const need = expToNextBaseLevel(s.level) - s.exp;
          if (need > 0) soonest = Math.min(soonest, need / paced);
        }
        return got;
      });
      let take = left;
      let frac = 1;
      const dump = !isFinite(soonest);
      if (!dump && left > 1e-6) {
        take = Math.min(left, soonest);
        frac = left > 0 ? take / left : 1;
      } else if (!dump) {
        frac = Math.min(1, soonest);
      }
      if (dump) { take = left; frac = 1; }
      shadow.forEach((s, i) => {
        const r = rates[i];
        const gain = r.perBase * take + r.bossBase * frac;
        const gainJob = r.perJob * take + r.bossJob * frac;
        s.base += gain;
        s.job += gainJob;
        s.exp += gain * (s.candy || 1);
        climb(s);
      });
      bosses.forEach(b => { b.kills *= (1 - frac); });
      left -= take;
      if (dump) break;
    }
  } finally { restore(); }
  const ownerRow = shadow.find(s => s.member === owner) || { base: 0, job: 0 };
  return {
    owner: { base: Math.round(ownerRow.base), job: Math.round(ownerRow.job) },
    allies: shadow.filter(s => s.member !== owner).map(s => ({
      member: s.member,
      q: { base: Math.round(s.base), job: Math.round(s.job) },
    })),
  };
}
/* 經驗書／掉寶糖離線怎麼算（使用者 2026-11-17）：
   戰鬥地圖：倍率只套在 buff 還沒到期的那一段，結算後扣掉在戰鬥圖待的時間。
   城鎮／不打怪：不扣時間（computeOfflineProgress 在那之前就 return）。
   時間軸以較舊的時鐘為 0；buff 從 0 開始倒數 msRemaining。
   經驗、道具兩條時鐘各自從自己的起點算重疊比例，倍率取時間加權平均。 */
const OFFLINE_CANDY_KINDS = ['expboost', 'jobexpboost', 'dropboost', 'gold'];   // gold：掉錢增加（盤查 O1）
/* 離線自動吃糖：沿時間軸接著吃，直到背包吃完或那段收益結束。
   回傳 { used: {id: 顆數}, kinds: {種類: { avg 時間加權倍率, mult, until, skillId }} }，只列有吃到糖的種類。 */
function offlineCandyPlan(wallMs, win) {
  if (!state.autoCandy || !state.autoCandy.enabled) return null;
  const winOf = k => { const w = k === 'dropboost' ? win.loot : win.exp, from = Math.max(0, wallMs - w.raw); return { from, to: from + w.ms }; };
  const segs = {}, used = {};   // segs[種類]＝依序接上的 {from, until, mult, skillId}
  (state.buffs || []).forEach(b => {
    if (b && EXP_KINDS_AUTO.includes(b.type) && b.msRemaining > 0) segs[b.type] = [{ from: 0, until: b.msRemaining, mult: b.mult, skillId: b.skillId }];
  });
  const until = k => { const s = segs[k]; return s ? s[s.length - 1].until : 0; };
  const times = EXP_KINDS_AUTO.map(k => winOf(k).from);
  while (times.length) {
    times.sort((a, b) => a - b);
    const at = times.shift();
    for (;;) {
      const id = nextAutoCandy(k => until(k) > at, x => getItemQty(x) - (used[x] || 0),
        k => { const w = winOf(k); return at >= w.from && at < w.to; });
      if (!id) break;
      const c = EXP_DROP_CANDY[id], end = at + c.durMin * 60000;
      used[id] = (used[id] || 0) + 1;
      [[c.kind, c.mult, ''], c.also && [c.also.kind, c.also.mult, '_also']].filter(Boolean).forEach(([k, mult, sfx]) =>
        (segs[k] = segs[k] || []).push({ from: at, until: end, mult, skillId: 'candy_' + id + sfx }));
      times.push(end);
    }
    // 原本就有的效果結束時也要再看一次
    EXP_KINDS_AUTO.forEach(k => { const u = until(k); if (u > at && !times.includes(u)) times.push(u); });
  }
  if (!Object.keys(used).length) return null;
  const kinds = {};
  Object.keys(segs).forEach(k => {
    if (!segs[k].some(s => s.from > 0 || used[String(s.skillId).replace(/^candy_|_also$/g, '')])) return;
    const w = winOf(k), len = w.to - w.from, last = segs[k][segs[k].length - 1];
    const extra = segs[k].reduce((t, s) => t + (s.mult - 1) * Math.max(0, Math.min(w.to, s.until) - Math.max(w.from, s.from)), 0);
    kinds[k] = { avg: len > 0 ? 1 + extra / len : 1, mult: last.mult, until: last.until, skillId: last.skillId };
  });
  return { used, kinds };
}
const EXP_KINDS_AUTO = ['dropboost', 'expboost', 'jobexpboost'];
function offlineCandyOpen(wallMs, win, plan) {
  const kept = [];
  if (plan) {
    Object.keys(plan.used).forEach(id => removeItem(id, plan.used[id]));
    Object.keys(plan.kinds).forEach(k => {
      const p = plan.kinds[k];
      state.buffs = state.buffs.filter(b => b.type !== k);
      state.buffs.push({ type: k, mult: p.avg, msRemaining: p.until, skillId: p.skillId, _planned: true });
      kept.push({ type: k, mult: p.mult });
    });
  }
  (state.buffs || []).forEach(b => {
    if (!b || b._planned || OFFLINE_CANDY_KINDS.indexOf(b.type) < 0 || typeof b.mult !== 'number') return;
    const w = b.type === 'dropboost' ? win.loot : win.exp;
    const startOff = Math.max(0, wallMs - w.raw);
    const overlap = Math.min(w.ms, Math.max(0, (b.msRemaining || 0) - startOff));
    const f = w.ms > 0 ? overlap / w.ms : 1;
    kept.push({ type: b.type, mult: b.mult });
    b.mult = 1 + (b.mult - 1) * f;
  });
  return kept;
}
function offlineCandyClose(kept, combatMs) {
  kept.forEach(k => { const b = (state.buffs || []).find(x => x.type === k.type); if (b) { b.mult = k.mult; delete b._planned; } });
  if (!(combatMs > 0) || !Array.isArray(state.buffs)) return;
  // 其他增益（技能、道具）也扣掉離線打怪的時間，玩家與隊友都是（盤查 O1：以前原封不動）
  const drain = list => list.filter(b => {
    if (!b || !Number.isFinite(b.msRemaining)) return true;
    b.msRemaining -= combatMs;
    return b.msRemaining > 0;
  });
  state.buffs = drain(state.buffs);
  allyList().forEach(a => { if (a && Array.isArray(a.buffs)) a.buffs = drain(a.buffs); });
  recomputeDerived(false);
}
/* 離開期間魔力照自然回復補（玩家回報 2026-12-23：切去玩別隻，回來魔還是乾的）。
   以前離線結算不碰 SP，剩 5 點離開 4 小時回來還是 5 點 */
function offlineSpRegen(ms) {
  if (!(ms > 0) || !(state.hp > 0) || state.sp >= state.maxSp || playerNoRegen()) return;
  state.sp = Math.min(state.maxSp, state.sp + regenPerSecond().sp * Math.floor(ms / 1000));
}
function computeOfflineProgress(minMs, opts) {
  if (!state) return null;
  opts = opts || {};
  const expOnly = !!opts.expOnly;
  const excludeSlots = {};
  (opts.excludeSlots || []).forEach(s => { excludeSlots[String(s)] = true; });
  const gate = minMs == null ? OFFLINE_MIN_MS : minMs;
  /* 經驗時鐘：同圖組隊時已經領過的那段不再發。
     道具時鐘：掉落、鋅幣、圖鑑。A 掛機只推了 B 的經驗時鐘，B 上線仍領這段道具。 */
  const nowMs = gameNow();
  const expRaw = Math.max(0, nowMs - activityClock('lastExpAt'));
  const lootRaw = Math.max(0, nowMs - activityClock('lastLootAt'));
  const expElapsed = Math.min(expRaw, OFFLINE_CAP_MS);
  const lootElapsed = Math.min(lootRaw, OFFLINE_CAP_MS);
  const elapsedMs = Math.max(expElapsed, lootElapsed);
  offlineSpRegen(expOnly ? 0 : elapsedMs);
  if (elapsedMs < gate) {
    if (!expOnly) stampPlayedClocks();
    return null;
  }
  if (state.encounterMode === 'off' || shipOn()) {
    if (!expOnly) { stampPlayedClocks(); saveGame(); }
    return null;
  }
  let expSec = Math.floor(expElapsed / 1000);
  let lootSec = Math.floor(lootElapsed / 1000);
  let elapsedSec = Math.max(expSec, lootSec);
  /* 藥水：照實測喝水速度扣，紅水斷了就只算到倒地那一刻 */
  const liveForPotion = liveRateStats();
  const potion = (!expOnly && liveForPotion && liveForPotion.sec >= LIVE_RATE_MIN_SEC && (currentMap().monsters || []).length)
    ? offlinePotionSim(liveForPotion, elapsedSec) : null;
  if (potion && potion.downed) {
    expSec = Math.min(expSec, potion.survSec);
    lootSec = Math.min(lootSec, potion.survSec);
    elapsedSec = Math.max(expSec, lootSec);
  }
  /* 藍水喝完：實測速度是靠藍水撐技能打出來的，之後那段只算一部分（使用者 2026-12-21）。
     以前藍水斷了只是「不喝」，擊殺速度照舊算滿 12 小時 */
  if (potion && potion.spDrySec != null) {
    const dry = potion.spDrySec;
    const cut = x => (x > dry ? Math.floor(dry + (x - dry) * OFFLINE_SP_DRY_MULT) : x);
    expSec = cut(expSec);
    lootSec = cut(lootSec);
    elapsedSec = Math.max(expSec, lootSec);
  }

  const map = currentMap();
  const pool = huntPoolOf(map); // [{id, weight}]；只打勾選的怪時只算勾選的

  if (!pool.length) {
    // 城鎮安全區：沒有怪物可打，離線期間只是安穩休息，沒有戰鬥收穫
    if (!expOnly) { stampPlayedClocks(); saveGame(); }
    return { elapsedMs, elapsedSec, expGained: 0, jobExpGained: 0, goldGained: 0, itemsGained: [], baseLevelUps: 0, jobLevelUps: 0, kills: 0, safeTown: true, bossOnly: mapHasBoss(map.id), allyCount: 0, mapName: map.name, bossKills: 0, bossList: [] };
  }

  const totalWeight = pool.reduce((s, m) => s + m.weight, 0);
  const wAvg = (getter) => {
    let total = 0;
    let weightSum = 0;
    pool.forEach(m => {
      const mon = MONSTERS[m.id];
      if (mon) {
        total += getter(mon) * m.weight;
        weightSum += m.weight;
      }
    });
    return weightSum > 0 ? total / weightSum : 0;
  };
  const avgHp = wAvg(m => m.hp || 100);
  const avgDef = wAvg(m => m.def || 0);
  const avgSoftDef = wAvg(m => m.defSoft || 0);
  const avgExp = wAvg(m => m.exp || 1);
  const avgJobExp = wAvg(m => m.jobExp || 1);
  const avgLevel = wAvg(m => m.level || 1);

  const expOnlyKeep = expOnly ? {
    gold: state.gold,
    inventory: JSON.parse(JSON.stringify(state.inventory || [])),
    codex: state.codex ? JSON.parse(JSON.stringify(state.codex)) : null,
    shared: JSON.stringify(codexShared()),
    itemIn: JSON.parse(JSON.stringify(_itemIns.get(state) || {})),
    bossKills: state.bossKills ? JSON.parse(JSON.stringify(state.bossKills)) : null,
  } : null;

  // 離線掛機估算：快照後跑 3 秒真實戰鬥外推（方法A），含 MATK/物攻、技能、冷卻、SP
  const sampleSec = 3;
  const atkInterval = state.attackInterval || 500;
  const sampleAttacks = Math.max(12, Math.ceil(sampleSec * 1000 / atkInterval));
  // 快照需還原的狀態（攻擊會改 buff/sp/冷卻/怪物/背包箭矢）
  const _snap = {
    buffs: state.buffs.map(b => ({...b})),
    sp: state.sp,
    cooldowns: {...(state.cooldowns||{})},
    songProcReadyAt: {...(state.songProcReadyAt||{})},
    monsters: state.monsters ? state.monsters.map(m=>({...m})) : [],
    inventory: state.inventory.map(r=>({...r})),
    equipAmmo: state.equip.ammo,
    attackInterval: state.attackInterval,
  };
  const _origLog = logMsg;
  // 抽樣期間靜音日誌與 DPS，避免刷屏與污染實測
  logMsg = () => {};
  _dpsPaused = true;
  // 用平均怪當假怪，跑真實 playerAttack 循環
  const avgMonId = pool[0] ? pool[0].id : null;
  const avgMonDef = avgMonId ? MONSTERS[avgMonId] : null;
  // 保底：若地圖池無有效怪，用平均屬性造一隻假怪
  if (!state.monsters || state.monsters.length === 0) {
    state.monsters = [{ defId: avgMonId || 'poring', hp: avgHp, maxHp: avgHp, id: 999999 }];
  } else {
    // 暫用平均血量覆蓋第一隻，確保抽樣穩定
    state.monsters[0].hp = avgHp;
    state.monsters[0].maxHp = avgHp;
  }
  /* 隊友也要一起抽樣（#135）。

     以前這個迴圈只跑 `playerAttack()`，所以離線收益等於**單人的收益**——
     隊友打的那一份完全沒算進去。玩家是輔助職（祭司帶輸出隊友）時，
     離線回來的經驗趨近於 0，這就是使用者回報的「組隊直接沒經驗」。

     隊友走的是跟線上 `alliesTick()` 同一條路：`withAlly()` 換身跑同一支
     `playerAttack()`，所以技能、SP、箭矢、卡片觸發全部照他們自己的數值算。
     每輪迴圈代表 `atkInterval` 毫秒，用累積器換算各自該揮幾刀——
     隊友的攻速跟玩家不同，一輪一刀會把快的算太少、慢的算太多。

     倒地的隊友不算：線上 `alliesTick()` 也是直接 return。 */
  const sampleAllies = (state.allies || []).filter(a => a && !a._downed && allyOnThisMap(a) && !excludeSlots[String(a._slot)]);
  const _allySnap = sampleAllies.map(a => ({
    a,
    buffs: (a.buffs || []).map(b => ({ ...b })),
    sp: a.sp,
    cooldowns: { ...(a.cooldowns || {}) },
    atkAccum: a._atkAccum,
    lastAttackAt: a._lastAttackAt,
    ammo: a.equip && a.equip.ammo,
    hp: a.hp,
    downed: a._downed,
  }));
  const allyAccum = sampleAllies.map(() => 0);

  let sampleKills = 0;
  let sampleDamage = 0;
  /* 一刀打完的結算：擊殺就補一隻同血量的假怪，否則累計實際造成的傷害。
     抽成閉包是因為現在**一輪裡有好幾個人揮刀**（玩家 + 每位隊友），
     每一刀都要各自結算——不然某一刀把怪打死之後，排在後面的人會對空氣揮拳。 */
  const resolveSwing = (monBefore, hadMon) => {
    if (state.monsters.length < hadMon || (state.monsters[0] && state.monsters[0].hp <= 0)) {
      sampleKills++;
      sampleDamage += monBefore;
      if (state.monsters.length === 0) state.monsters = [{ defId: avgMonId || 'poring', hp: avgHp, maxHp: avgHp, id: 999999 }];
      else state.monsters[0].hp = avgHp;
    } else if (state.monsters[0]) {
      const dealt = monBefore - state.monsters[0].hp;
      if (dealt > 0) sampleDamage += dealt;
    }
  };

  _sampleDmgBy = {};
  _offlineSampling = true;
  try {
  for (let i = 0; i < sampleAttacks; i++) {
    // tick buff 3 秒內的到期（每刀按 attackInterval 推進）
    if (state.buffs.length) {
      state.buffs.forEach(b => { if (b.msRemaining) b.msRemaining -= atkInterval; });
      state.buffs = state.buffs.filter(b => !b.msRemaining || b.msRemaining > 0);
    }
    // 冷卻也按時間推進（簡化：直接減 attackInterval）
    for (const k in state.cooldowns) {
      state.cooldowns[k] = Math.max(0, (state.cooldowns[k]||0) - atkInterval);
      if (state.cooldowns[k] === 0) delete state.cooldowns[k];
    }
    // 真實攻擊（含技能、MATK/物攻自動分流）— 先試自動施放再普攻，與線上 tick 一致
    {
      const monBefore = state.monsters[0] ? state.monsters[0].hp : avgHp;
      const hadMon = state.monsters.length;
      if (state.autoSkill) tryAutoCastSkill();
      tryAutoCastSupportSkills();
      playerAttack();
      resolveSwing(monBefore, hadMon);
    }
    // 隊友：各自按攻擊間隔補刀，順序跟線上 alliesTick() 一致
    sampleAllies.forEach((ally, ai) => {
      if (ally._downed) return;
      allyAccum[ai] += atkInterval;
      const iv = Math.max(100, ally.attackInterval || 1000);
      let swings = 0;
      while (allyAccum[ai] >= iv && swings < 20) {
        allyAccum[ai] -= iv;
        swings++;
        const monBefore = state.monsters[0] ? state.monsters[0].hp : avgHp;
        const hadMon = state.monsters.length;
        /* 一位隊友出錯不能拖垮整份結算：例外從 withAlly 竄出來的話，
           forEach 會整個中斷，後面的隊友那一輪完全不會動（跟 alliesTick 同一條保險）。 */
        try {
          withAlly(ally, () => {
            if (state.autoSkill) tryAutoCastSkill();
            tryAutoCastSupportSkills();
            playerAttack();
          });
        } catch (e) { break; }
        resolveSwing(monBefore, hadMon);
        if (ally._downed) break;
      }
    });
    // 箭矢耗盡自動換下一種（與線上一致）
    if (needsAmmo() && getAmmoCount() === 0) {
      const nxt = state.inventory.find(r => !r.instanceId && isAmmoItem(r.item) && r.qty > 0);
      if (nxt) state.equip.ammo = nxt.item;
    }
  }
  } finally { _offlineSampling = false; }
  // 隊友的抽樣痕跡要還原，否則切一次分頁就把他們的 SP 與冷卻真的扣掉了
  _allySnap.forEach(s => {
    s.a.buffs = s.buffs;
    s.a.sp = s.sp;
    s.a.cooldowns = s.cooldowns;
    s.a._atkAccum = s.atkAccum;
    s.a._lastAttackAt = s.lastAttackAt;
    s.a.hp = s.hp;
    s.a._downed = s.downed;
    if (s.a.equip) s.a.equip.ammo = s.ammo;
  });
  // 也可用傷害外推，避免隨機擊殺數為 0 時的 0/0
  const killsPerSecByDamage = sampleDamage / avgHp / sampleSec;
  const killsPerSecByCount = sampleKills / sampleSec;
  let killsPerSec = Math.max(killsPerSecByDamage, killsPerSecByCount);
  // 保底：若抽樣期間因閃避/未命中導致 0 傷害，退回舊公式保底避免離線 0 收益
  if (!killsPerSec || !isFinite(killsPerSec)) {
    const raw = state.atk;
    const critFactor = 1 + (state.critRate / 100) * 0.5;
    const avgFlee2 = 80 + avgLevel * 4;
    const avgHitPct2 = hitChancePct(effectiveHitWithBuff(), avgFlee2) / 100;
    const dmgPerAttack2 = mitigateDamage(raw * critFactor, avgDef, avgSoftDef) * avgHitPct2;
    killsPerSec = dmgPerAttack2 / avgHp;
  }
  // 還原快照
  state.buffs = _snap.buffs;
  state.sp = _snap.sp;
  state.cooldowns = _snap.cooldowns;
  state.songProcReadyAt = _snap.songProcReadyAt;
  state.monsters = _snap.monsters;
  state.inventory = _snap.inventory;
  state.equip.ammo = _snap.equipAmmo;
  logMsg = _origLog;
  _dpsPaused = false;
  // 頭目佔掉的時間不能同時拿去打雜魚，兩邊的時間預算要加得起來
  /* 近戰殺得比補怪快時，線上會清場再等 spawnDelayMs(true)。
     地圖產出已經這樣算，離線以前是怪一死立刻滿血，秒殺會變成每一刀一場。 */
  /* 線上實測滿 1 分鐘就照實測（使用者 2026-11-05）：上面的原地抽樣沒算走路、挨打、被纏住的時間，會高估很多 */
  const live = offlineKillRate(state, livePartySig(Object.keys(excludeSlots)));
  const rateFromLive = !!live;
  if (rateFromLive) killsPerSec = live.kills / live.sec;
  else killsPerSec *= OFFLINE_SHORT_DATA_MULT;
  if (!rateFromLive && killsPerSec > 0 && isFinite(killsPerSec) && state.encounterMode === 'melee' && typeof spawnDelayMs === 'function') {
    const secPerKill = 1 / killsPerSec;
    const refillSec = spawnDelayMs(false) / 1000;
    if (secPerKill < refillSec) killsPerSec = 1 / (secPerKill + spawnDelayMs(true) / 1000);
  }
  /* ---- 頭目（使用者 2026-12-24：離線＝線上的 OFFLINE_BOSS_MULT）----
     線上每重生一隻怪擲一次首領（mobFieldRollBoss），重生數≈擊殺數，所以照擊殺速度換算次數再打折。
     實測速度已含討伐花掉的時間。討伐總時間最多佔離線時間的同一個比例，免得打很慢的王也照隻數給。 */
  const bossGained = [];
  let bossKills = 0;
  if (typeof MVP_MAP_DATA !== 'undefined') {
    const lists = activeBossLists(map.id);
    const scale = mobFieldOn(map) ? MOB_FIELD_BOSS_SCALE : 1;
    const want = lists.length && killsPerSec > 0 && isFinite(killsPerSec) ? killsPerSec * elapsedSec * OFFLINE_BOSS_MULT : 0;
    const rolls = Math.floor(want) + (rng() < want % 1 ? 1 : 0);
    let budgetSec = elapsedSec * OFFLINE_BOSS_MULT;
    for (let i = 0; i < rolls && budgetSec > 0; i++) {
      const hitLists = lists.filter(l => rng() * 100 < l.pct * scale);   // 跟線上一樣：MVP／迷你王各擲各的，都中就選一份
      if (!hitLists.length) continue;
      const hl = hitLists[Math.floor(rng() * hitLists.length)];
      const id = hl[Math.floor(rng() * hl.length)];
      const rec = MONSTERS[id] && mobFinalForm(id) === id ? bossKillRecord(id) : null;
      const ms = rec && rec.n > 0 ? rec.bestMs || rec.lastMs : 0;
      if (!(ms >= BOSS_KILL_MIN_MS)) continue;   // 沒打贏過的：這次白擲
      const n = Math.min(1, budgetSec / (ms / 1000));   // 時間只夠打一部分就算一部分
      budgetSec -= ms / 1000;
      const exist = bossGained.find(x => x.id === id);
      if (exist) exist.kills += n;
      else bossGained.push({ id, kills: n });
      bossKills += n;
    }
  }
  /* 頭目模擬照較長的那段跑，再按兩條時鐘的比例拆開。
     經驗用短的那段，道具用長的那段；兩條一樣長時比例是 1，跟以前相同。 */
  const expScale = elapsedSec > 0 ? expSec / elapsedSec : 0;
  const lootScale = elapsedSec > 0 ? lootSec / elapsedSec : 0;
  const expBossKills = bossKills * expScale;
  const lootBossKills = bossKills * lootScale;
  const expBossList = bossGained.map(b => ({ id: b.id, kills: b.kills * expScale }));
  const lootBossList = bossGained.map(b => ({ id: b.id, kills: b.kills * lootScale }));
  const bossPct = typeof MVP_MAP_DATA !== 'undefined' ? Math.min(100, activeBossLists(map.id).reduce((t, l) => t + l.pct, 0)) : 0;
  const expNormalShare = expBossKills > 0 ? 1 - bossPct / 100 : 1;
  const lootNormalShare = lootBossKills > 0 ? 1 - bossPct / 100 : 1;
  const expTotalKills = killsPerSec * expSec * expNormalShare;
  const totalKills = killsPerSec * lootSec * lootNormalShare;

  /* 經驗與鋅幣要跟線上 killMonster() 同一條式子（#145）：
       經驗 = def.exp × 卡片的種族經驗加成
       鋅幣 = 3 + 等級 × 1.4
     種族經驗加成照怪物出沒權重取平均——池子裡混著好幾個種族，
     只認第一隻的種族會讓「專打某族」的卡片被高估。 */
  const dmgBy = _sampleDmgBy || {};
  /* 經驗一級一級灌：升級後重算等級差，頭目跟這一段一起算。掉落仍用下面的一次結算。 */
  /* 經驗書／掉寶糖：倍率換成這段的時間加權值，發完再還原並扣時間 */
  const wallMs = Math.max(expRaw, lootRaw);
  const combatMs = potion && potion.downed ? potion.survSec * 1000 : wallMs;   // 倒地後在城裡，不扣
  const candyWin = { exp: { raw: expRaw, ms: expSec * 1000 }, loot: { raw: lootRaw, ms: lootSec * 1000 } };
  const candyPlan = expOnly ? null : offlineCandyPlan(wallMs, candyWin);   // 提前替別人發經驗時不動他的背包
  const candyKept = offlineCandyOpen(wallMs, candyWin, candyPlan);
  const poured = pourOfflineGapExp(pool, totalWeight, expTotalKills, expBossList, dmgBy, excludeSlots);
  const ownerQuoted = poured.owner;
  let expGained = ownerQuoted.base;
  let jobExpGained = ownerQuoted.job;
  const allyQuotes = poured.allies;
  _sampleDmgBy = null;
  // 掉錢增加的增益照線上 killMonster 乘上去（時間加權，見 offlineCandyOpen；盤查 O1）
  const goldMult = buffMult('gold').mult;
  let goldGained = Math.round(mobZeny(avgLevel) * totalKills * goldMult);
  lootBossList.forEach(b => {
    const bd = MONSTERS[b.id];
    goldGained += Math.round((MOB_ZENY ? 3 + ((bd && bd.level) || 0) * 1.4 : 0) * b.kills * goldMult);
  });
  // MVP 點數：離線擊殺一樣算，跨日就分到各天的額度
  if (typeof addMvpPoints === 'function') {
    const mvpN = Math.floor(lootBossList.reduce((t, b) => t + (MONSTERS[b.id] && MONSTERS[b.id].isMvp ? b.kills : 0), 0));
    const from = nowMs - lootRaw, fought = potion && potion.downed ? Math.min(lootElapsed, potion.survSec * 1000) : lootElapsed;
    if (mvpN > 0) addMvpPointsSpan(mvpN, from, from + fought);
    const killN = Math.floor(totalKills + bossKills * lootScale);
    if (typeof questCount === 'function') { questCount('kill', killN); questCount('mvp', mvpN); }
    addKillPointsSpan(killN, from, from + fought);
  }

  /* 掉落物期望值（依真實怪物密度權重計算每次擊殺的期望掉落機率）。

     這一段以前只算 `def.drops`，於是**線上擊殺時會發生的其他事全都不會發生**：
     卡片掉落、卡片／裝備的附加掉落（邪惡箱那一批）、偷竊、貪婪、尋找礦石、
     掉落倍率。玩家回報「邪惡箱卡片離線沒有效果」就是這一條，
     但同一個洞底下躺著的是一整排——連**一般怪的卡片**離線都掉不出來
     （之前只補了頭目那半邊）。

     全部走同一張 dropAgg：那張表的單位是「每次擊殺的期望件數」，
     最後統一乘上 totalKills，所以只要把各自的期望值加進來就好。 */
  // 陷阱探查：照線上實測「陷阱打死的比例」加權（盤查 O3）
  const liveT = liveRateStats();
  const trapShare = liveT && liveT.kills > 0 ? Math.min(1, (liveT.trapKills || 0) / liveT.kills) : 0;
  const dropMult = (1 + getCardBonus('dropPct') / 100) * candyMult('dropboost')   // 裝備掉寶率（快樂氣球+10%）+ 掉寶糖
    * (1 + (state.passiveDropPct || 0) / 100)   // 馴鷹術
    * (1 + (state.trapLootPct || 0) / 100 * trapShare);
  const hateDrop = mapHateDropMult(live && live.kills > 0 ? (live.hateN || 0) / live.kills : 0);   // 地圖仇恨：跟擊殺速度同一段實測的平均等級；首領不吃
  const dropAgg = {};
  const dropSrc = {}, bossSrc = {};   // 裝備是哪隻怪掉的（js/drop_enchant.js 抽附魔用）；沒有怪的（卡片附加掉落）記 null
  const noteSrc = (src, id, n, def) => { if (isDropEnchGear(id)) (src[id] || (src[id] = [])).push([def || null, n]); };
  const addExp2 = (id, n, def) => { if (n > 0 && ITEMS[id]) { dropAgg[id] = (dropAgg[id] || 0) + n; noteSrc(dropSrc, id, n, def); } };
  /* 加權掉落表的期望分佈：偷竊與貪婪都是「照掉落率加權抽一件」（pickWeightedDrop），
     所以每一件被抽中的機率是 該件掉落率 ÷ 全部掉落率之和——
     不是它自己的掉落率。抄成掉落率的話稀有物會被高估好幾個數量級。 */
  const weightedShare = (drops, out) => {
    const list = (drops || []).filter(d => d && d.item && d.chance > 0);
    const total = list.reduce((a, d) => a + d.chance, 0);
    if (!total) return;
    list.forEach(d => { out[d.item] = (out[d.item] || 0) + d.chance / total; });
  };
  const stealRate = (state.stealChance || 0) / 100;
  const greedRate = (state.hasGreedProc ? (state.greedChance || 0) : 0) / 100;
  const oreRate = (state.hasFindingOreProc ? (state.findingOreChance || 0) : 0) / 100;
  const raceShare = {};                    // 種族 → 出沒權重佔比（卡片附加掉落要用）
  pool.forEach(m => {
    const def = MONSTERS[m.id];
    if (!def) return; // 跳過不存在的怪物
    const spawnShare = m.weight / totalWeight;
    if (def.race) raceShare[def.race] = (raceShare[def.race] || 0) + spawnShare;
    (def.drops || []).forEach(d => {
      // 掉落倍率跟線上同樣夾在 1 以下
      addExp2(d.item, Math.min(1, d.chance * dropMult * hateDrop) * spawnShare, def);
    });
    // 一般怪的卡片：線上走 MONSTER_CARD_DROPS，離線以前整條漏掉
    const cd = (typeof MONSTER_CARD_DROPS !== 'undefined') ? MONSTER_CARD_DROPS[m.id] : null;
    if (cd && cd.card) addExp2(cd.card, Math.min(1, cd.chance * dropMult * hateDrop) * spawnShare);
    // 偷竊／貪婪：各自機率發動一次，發動後照掉落率加權抽一件
    if (stealRate || greedRate) {
      const share = {};
      weightedShare(def.drops, share);
      Object.entries(share).forEach(([id, p]) => addExp2(id, p * (stealRate + greedRate) * spawnShare, def));
    }
  });
  // 轉蛋碎片（js/cash_shop.js）：照出沒權重的期望值
  if (typeof gachaShardRate === 'function') pool.forEach(m => { const r = gachaShardRate(MONSTERS[m.id]); if (r > 0) addExp2(GACHA_SHARD, r * m.weight / totalWeight); });
  // 尋找礦石：跟種族無關，四種礦石均分
  if (oreRate) {
    const ores = ['boody_red', 'crystal_blue', 'wind_of_verdure', 'yellow_live'];
    ores.forEach(id => addExp2(id, oreRate / ores.length));
  }
  /* 卡片／裝備的附加掉落（邪惡箱卡片那一批，#145）。
     `state.cardKillDrops` 是 recomputeDerived 整理好的清單，跟線上
     tryCardKillDrops() 讀的是同一份，所以裝備上的（廚刀掉肉、獸人弓掉鋼鐵箭）
     也一起涵蓋。限定種族的要照那個種族在這張圖的出沒佔比打折。 */
  let killDropZenyPerKill = 0;      // 一般怪：每次擊殺的期望鋅幣
  let bossZeny = 0;                 // 頭目：直接就是總額
  (state.cardKillDrops || []).forEach(e => {
    const hitShare = e.race ? (raceShare[e.race] || 0) : 1;
    const rate = (e.chance / 100) * hitShare;
    if (!(rate > 0)) return;
    if (e.zenyMax && !e.zeny) { killDropZenyPerKill += (1 + e.zenyMax) / 2 * rate; return; }   // 隨機 1～N 的期望值
    if (e.zeny) { killDropZenyPerKill += e.zeny * rate; return; }
    const list = e.pool ? itemPool(e.pool) : e.items;
    if (!list || !list.length) return;
    list.forEach(id => addExp2(id, rate / list.length));   // 候選裡隨機挑一個
  });
  /* 頭目的掉落也照期望值發（#137）。跟雜魚共用同一張 dropAgg：
     那張表是「每次擊殺的期望掉落機率」，頭目的除數是牠自己的擊殺數而不是 totalKills，
     所以直接把 `掉落率 × 該頭目的擊殺數` 加進去，單位一致。
     卡片走 MONSTER_CARD_DROPS 那條的也要補，不然頭目卡片離線永遠掉不出來。 */
  const bossDropAgg = {};
  const addBoss = (id, n, def) => { if (n > 0 && ITEMS[id]) { bossDropAgg[id] = (bossDropAgg[id] || 0) + n; noteSrc(bossSrc, id, n, def); } };
  lootBossList.forEach(b => {
    const bd = MONSTERS[b.id];
    (bd.drops || []).forEach(d => addBoss(d.item, Math.min(1, d.chance * dropMult) * b.kills, bd));
    const cd = (typeof MONSTER_CARD_DROPS !== 'undefined') ? MONSTER_CARD_DROPS[b.id] : null;
    if (cd && cd.card) addBoss(cd.card, Math.min(1, cd.chance * dropMult) * b.kills);   // 線上有乘掉寶率（盤查 O3）
    /* 高密度礦石（#145）：只有頭目會掉，一次擲兩顆各自判定。
       離線以前完全沒有這一段——打了一整晚頭目卻一顆都沒有。 */
    const eth = getEtherDropChance(bd);
    if (eth > 0) ['hd_bradium', 'hd_carnium'].forEach(id => addBoss(id, eth * b.kills));
    if (typeof gachaShardRate === 'function') addBoss(GACHA_SHARD, gachaShardRate(bd) * b.kills);
    // 頭目也吃偷竊／貪婪／卡片附加掉落，跟雜魚同一條規則
    if (stealRate || greedRate) {
      const share = {};
      weightedShare(bd.drops, share);
      Object.entries(share).forEach(([id, pr]) => addBoss(id, pr * (stealRate + greedRate) * b.kills, bd));
    }
    (state.cardKillDrops || []).forEach(e => {
      if (e.race && bd.race !== e.race) return;
      const rate = e.chance / 100;
      if (e.zeny) { bossZeny += e.zeny * rate * b.kills; return; }
      const list = e.pool ? itemPool(e.pool) : e.items;
      if (!list || !list.length) return;
      list.forEach(id => addBoss(id, rate * b.kills / list.length));
    });
  });
  /* 神器材料（三轉信物，js/godly_mats.js）：期望值已經乘過各頭目擊殺數，所以放頭目表。
     以前放進 dropAgg，結算時又乘一次 totalKills，離線一晚發出上百個（使用者 2026-12-13 回報） */
  if (typeof offlineGodlyMatShare === 'function') offlineGodlyMatShare(lootBossList).forEach(([id, n]) => addBoss(id, n));
  // 藍鼠那種「擊殺掉錢」的卡片：期望值一次補進鋅幣
  goldGained += Math.round(killDropZenyPerKill * totalKills + bossZeny);

  const itemsGained = [];
  /* 雜魚與頭目是兩張表，但同一樣東西可能兩邊都掉（蘋果那種）。
     收穫清單要**併成一列**，不然畫面上會看到「蘋果 x4」跟「蘋果 x2」並排。 */
  const gainedIdx = {};
  const rollQty = expected => {
    let qty = Math.floor(expected);
    if (rng() < (expected - qty)) qty++;
    return qty;
  };
  const enchKept = [];   // 帶附魔留下來的個體；代發經驗（expOnly）的收穫會整包丟掉，不抽
  const grant = (itemId, qty, src) => {
    if (!(qty > 0) || !ITEMS[itemId]) return;
    enchKept.push(...addOfflineMobDrop(itemId, qty, expOnlyKeep ? null : src));
    const i = gainedIdx[itemId];
    if (i === undefined) { gainedIdx[itemId] = itemsGained.length; itemsGained.push({ item: itemId, qty }); }
    else itemsGained[i].qty += qty;
  };
  Object.keys(dropAgg).forEach(itemId => grant(itemId, rollQty(dropAgg[itemId] * totalKills), dropSrc[itemId]));
  Object.keys(bossDropAgg).forEach(itemId => grant(itemId, rollQty(bossDropAgg[itemId]), bossSrc[itemId]));

  // 離線擊殺也要記進圖鑑，依出沒權重分配到各怪物；掛機一整晚回來圖鑑卻沒動會很奇怪
  pool.forEach(m => {
    if (!MONSTERS[m.id]) return;
    const share = Math.floor(totalKills * (m.weight / totalWeight));
    if (share > 0) codexRecordKill(m.id, share);
  });
  // 頭目同理。**不動 bossKills 的耗時紀錄**：那是線上實測的數字，離線不該回頭寫它
  lootBossList.forEach(b => {
    const share = Math.floor(b.kills);
    if (share > 0) codexRecordKill(b.id, share);
  });

  if (expOnlyKeep) {
    state.gold = expOnlyKeep.gold;
    state.inventory = expOnlyKeep.inventory;
    _itemIns.set(state, expOnlyKeep.itemIn);
    state.codex = expOnlyKeep.codex;
    _codex = JSON.parse(expOnlyKeep.shared);
    state.bossKills = expOnlyKeep.bossKills;
    goldGained = 0;
    itemsGained.length = 0;
  }

  const beforeBaseLv = state.baseLevel;
  const beforeJobLv = state.jobLevel;
  const taxed = !expOnly && typeof guildTaxExp === 'function' ? guildTaxExp(expGained) : expGained;   // 公會上繳
  const jobFull = jobMaxed();
  const gotExp = gainExp(taxed, jobExpGained);   // 回報乘完經驗書的實得量
  expGained = gotExp.base;
  jobExpGained = jobFull ? 0 : gotExp.job;
  /* expOnly 是替別人的存檔提前發經驗，buffs 不寫回，不扣時間（他自己上線結算時扣） */
  offlineCandyClose(candyKept, expOnly ? 0 : combatMs);
  state.gold += goldGained; zenyIn('mob', goldGained);
  /* 自動販賣在結算當下就賣，賣得的錢記進這次收益（玩家回報：離線回來東西被賣光、收入卻沒增加——
     以前要等回來後 30 秒才賣，錢只寫在戰鬥紀錄裡，報告上的鋅幣一直是 0） */
  let autoSoldGold = 0;
  if (!expOnly && state.autoSellConfig && state.autoSellConfig.enabled) {
    const g0 = state.gold;
    autoSellSelectedItems();
    state.autoSellReadyAt = gameNow() + AUTO_SELL_INTERVAL_MS;
    autoSoldGold = state.gold - g0;
    goldGained += autoSoldGold;
  }
  if (potion) {
    for (const id in potion.used) {
      const fromBag = potion.used[id] - (potion.bought[id] || 0);
      if (fromBag > 0) removeItem(id, fromBag);
    }
    state.gold = Math.max(0, state.gold - potion.spent);
    if (potion.downed) offlineDownToTown();
  }
  /* 同圖的隊友此刻結算，並寫進他自己的存檔。不同圖的不在 partyCtx 裡。 */
  allyQuotes.forEach(row => {
    const q = row.q;
    let got = null;
    if (q.base > 0 || q.job > 0) {
      got = gainExpForAlly(row.member, q.base, q.job);
      if (row.member.hp > row.member.maxHp) row.member.hp = row.member.maxHp;
      if (row.member.sp > row.member.maxSp) row.member.sp = row.member.maxSp;
    }
    writeAllyProgress(row.member, got);
  });
  if (expOnly) {
    if (expGained > 0 || jobExpGained > 0) {
      noteExpPrepaid(state, expGained, jobExpGained, state.baseLevel - beforeBaseLv, state.jobLevel - beforeJobLv);
      state.lastExpAt = gameNow();
    }
  } else {
  stampPlayedClocks();
  /* 時間錨點全部推回現在，否則主迴圈一恢復就會把離線那段「再打一次」（#135）：
     玩家的累積器會爆發一串攻擊，場上每隻怪也各賺一次免費攻擊
     （`now - mon.lastAttackTime` 是整段離線時間），慢心跳同理。 */
  state.lastAttackTime = gameNow();
  state.attackAccumulator = 0;
  state._lastSlowTick = gameNow();
  state.lastSpawnTime = gameNow();
  (state.monsters || []).forEach(m => { m.lastAttackTime = gameNow(); });
  (state.allies || []).forEach(a => { if (a) { a._atkAccum = 0; a._lastAttackAt = gameNow(); } });
  saveGame();
  }

  return {
    elapsedMs, elapsedSec,
    expGained, jobExpGained, goldGained, autoSoldGold,
    jobMaxed: jobFull,
    itemsGained,
    enchDrops: enchKept.filter(id => state.instances[id]).map(id => describeInstance(state.instances[id])),
    baseLevelUps: state.baseLevel - beforeBaseLv,
    jobLevelUps: state.jobLevel - beforeJobLv,
    kills: Math.round(totalKills),
    allyCount: sampleAllies.length,
    mapName: map.name,
    rateFromLive,        // 照線上實測結算（false＝實測未滿 1 分鐘，原地估算 ×0.1）
    downed: !!(potion && potion.downed),   // 紅水用完倒地，收益只算到 survSec
    survSec: potion ? potion.survSec : elapsedSec,
    potionUse: potion ? Object.keys(potion.used).map(id => ({ id, name: (ITEMS[id] || {}).name || id, used: potion.used[id], bought: potion.bought[id] || 0, cost: Math.round(potion.cost[id] || 0) })) : [],
    potionSpent: potion ? potion.spent : 0,
    candyUse: candyPlan ? Object.keys(candyPlan.used).map(id => ({ id, name: ITEMS[id].name, used: candyPlan.used[id] })) : [],
    // 頭目那份分開回報：玩家最想知道的就是「這一晚有沒有打到頭目」（#137）
    bossKills: Math.round(lootBossKills),
    bossList: lootBossList.filter(b => b.kills >= 0.5)
      .map(b => ({ id: b.id, name: MONSTERS[b.id].name, kills: Math.round(b.kills) })),
  };
}

/* ---------------- 掛機收益紀錄（#135）----------------
   使用者要的是「頻繁切分頁的人不用一直關彈窗」：結算照跑，但收益改成留在
   浮動視窗裡隨時可以翻，最多留三筆。

   **不管彈窗開不開都記**。只有關掉彈窗時才記的話，把彈窗留著的玩家點開那個
   視窗永遠是空的，那顆按鈕就變成裝飾品。記錄本身有上限，留著不花什麼成本。

   存在 state 裡跟著存檔走（音量、靜音那些設定也都在 state 上），
   所以換存檔格看到的是那一格自己的紀錄。 */
const OFFLINE_LOG_MAX = 3;
const OFFLINE_LOG_ITEMS_MAX = 12;      // 一筆紀錄最多列幾種掉落
function offlineLogList() { return (state && state.offlineLog) || []; }

/* 掉落清單的排序：**貴重的排前面**（使用者要求）。

   掛一整晚回來可能有上百種掉落，畫面上放不下就得截斷，而原本的順序是
   `dropAgg` 的建表順序——也就是地圖怪物表的順序，跟價值毫無關係。
   結果就是「一張卡片被 80 種藥草擠掉」：真正想看的那一件反而看不到。

   分三層再比單價：卡片 → 裝備 → 其他。
   為什麼分層而不是純比 sell：卡片的售價在本作只有 10z（那是官方的雜項售價），
   純比價錢的話全遊戲最稀有的東西會排在木錘後面。 */
function spoilsRank(itemId) {
  if (CARDS[itemId]) return 0;
  const it = ITEMS[itemId];
  if (!it) return 3;
  if (it.type === 'weapon' || it.type === 'armor') return 1;
  return 2;
}
function sortSpoilsByValue(items) {
  return (items || []).slice().sort((a, b) => {
    const ra = spoilsRank(a.item), rb = spoilsRank(b.item);
    if (ra !== rb) return ra - rb;
    const sa = (ITEMS[a.item] || {}).sell || 0, sb = (ITEMS[b.item] || {}).sell || 0;
    if (sa !== sb) return sb - sa;
    return (b.qty || 0) - (a.qty || 0);
  });
}
function pushOfflineLog(off) {
  if (!state || !off) return;
  if (!Array.isArray(state.offlineLog)) state.offlineLog = [];
  /* 只留畫面要用的欄位。整包 off 帶著 itemsGained 的完整陣列，
     掛一整晚可能有上百種掉落，三筆就把存檔撐大。
     截斷前先照價值排序，卡片與裝備才不會被一堆藥草擠掉。 */
  const spoils = sortSpoilsByValue(off.itemsGained);
  state.offlineLog.unshift({
    at: gameNow(),
    elapsedMs: off.elapsedMs,
    safeTown: !!off.safeTown, bossOnly: !!off.bossOnly,
    mapName: off.mapName || '',
    kills: off.kills || 0,
    expGained: off.expGained || 0,
    jobExpGained: off.jobExpGained || 0,
    jobMaxed: !!off.jobMaxed,
    goldGained: off.goldGained || 0,
    baseLevelUps: off.baseLevelUps || 0,
    jobLevelUps: off.jobLevelUps || 0,
    allyCount: off.allyCount || 0,
    bossList: (off.bossList || []).slice(0, 4),
    itemsGained: spoils.slice(0, OFFLINE_LOG_ITEMS_MAX),
    itemsMore: Math.max(0, spoils.length - OFFLINE_LOG_ITEMS_MAX),
    expPrepaid: off.expPrepaid || null,
    castleLost: off.castleLost || null,
  });
  state.offlineLog.length = Math.min(state.offlineLog.length, OFFLINE_LOG_MAX);
}
function hasSave() {
  return !!localStorage.getItem(getSlotKey(currentSlot));
}
/* 刪除角色要等 30 分鐘（原本 12 小時；使用者 2026-12-25：主線點數已限全帳號 3 次、商城道具不能交易）。
   預約時間記在存檔裡（deleteAt），等待中不能進遊戲，取消就恢復；壞檔與還沒拿過獎勵的 Lv1 角色可以直接刪。 */
const DELETE_WAIT_MS = 30 * 60 * 1000, DELETE_WAIT_OLD_MS = 12 * 60 * 60 * 1000;
function deleteNeedsWait(s) {
  if (!s || s.broken) return false;
  return (s.baseLevel || 1) > 1 || (s.cashPoints || 0) > 0 || ((s.mainQuest || {}).i || 0) > 0 || ((s.attendance || {}).n || 0) > 0;
}
/* 'now'＝可以刪；'reserve'＝要先預約；數字＝還要等幾毫秒 */
function deleteSlotState(s) {
  if (!deleteNeedsWait(s)) return 'now';
  if (!s.deleteAt) return 'reserve';
  const end = s.deleteAt - (s.delete30 ? 0 : DELETE_WAIT_OLD_MS - DELETE_WAIT_MS);   // 改版前預約的：從開始等的時候算 30 分鐘
  const left = Math.min(end - gameNow(), DELETE_WAIT_MS);
  return left > 0 ? left : 'now';
}
function setSlotDeleteAt(slot, on) {
  let s;
  try { s = JSON.parse(localStorage.getItem(getSlotKey(slot))); } catch (e) { return false; }
  if (!s) return false;
  if (on) { s.deleteAt = gameNow() + DELETE_WAIT_MS; s.delete30 = 1; } else { delete s.deleteAt; delete s.delete30; }
  localStorage.setItem(getSlotKey(slot), JSON.stringify(s));
  return true;
}
/* 匯入別的角色蓋掉這一格＝刪除，一樣要等；同一個角色（建立時間相同）的備份可以蓋 */
function importWouldDelete(slot, obj) {
  let cur;
  try { cur = JSON.parse(localStorage.getItem(getSlotKey(slot))); } catch (e) { return false; }
  return !!cur && deleteSlotState(cur) !== 'now' && (cur.createdAt || 0) !== ((obj && obj.createdAt) || 0);
}
/* 存檔匯入：把外部 JSON 物件寫進指定欄位，並用 loadGame() 的相容性遷移
   驗證過才保留。失敗時把原存檔（若原本有）原封不動還原。 */
function importSaveToSlot(slot, obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, msg: '檔案內容不是有效的存檔物件。' };
  }
  if (typeof obj.name !== 'string' || typeof obj.jobId !== 'string') {
    return { ok: false, msg: '不是本遊戲的存檔（缺少角色名稱或職業）。' };
  }
  /* 結構檢查要**自己做**，不要靠 loadGame() 剛好丟例外來擋（#127）。
     以前只有 name/jobId 兩個欄位的物件會一路走到 loadGame()，在
     `allEquippedCards()` 讀 `state.equip[slot]` 時炸掉 TypeError——
     結果是對的（拒絕匯入），但玩家的 console 會噴一整串紅色堆疊，
     看起來像遊戲壞了。而且那是**碰巧**炸的：哪天 loadGame 補上
     `state.equip = state.equip || {}` 這種防呆，壞存檔就會被當成好的收下。 */
  const REQUIRED = [
    ['equip', v => v && typeof v === 'object' && !Array.isArray(v)],
    ['stats', v => v && typeof v === 'object' && !Array.isArray(v)],
    ['inventory', v => Array.isArray(v)],
    ['baseLevel', v => typeof v === 'number'],
    ['jobLevel', v => typeof v === 'number'],
  ];
  const missing = REQUIRED.filter(([k, ok]) => !ok(obj[k])).map(([k]) => k);
  if (missing.length) {
    return { ok: false, msg: `存檔結構不完整（缺少或格式錯誤：${missing.join('、')}）。` };
  }
  if (importWouldDelete(slot, obj)) return { ok: false, msg: '這格是別的角色，要先刪除（等 30 分鐘）或換一格匯入。' };
  const prevSlot = currentSlot;
  const prevRaw = localStorage.getItem(getSlotKey(slot));
  localStorage.setItem(getSlotKey(slot), JSON.stringify(obj));
  currentSlot = slot;
  let ok = false;
  try { ok = loadGame(); } catch (e) { ok = false; }
  if (!ok) {
    currentSlot = prevSlot;
    if (prevRaw === null) localStorage.removeItem(getSlotKey(slot));
    else localStorage.setItem(getSlotKey(slot), prevRaw);
    return { ok: false, msg: '存檔無法通過相容性檢查，已取消匯入（原有存檔未被覆蓋）。' };
  }
  stampPlayedClocks();   // 匯入的檔案不補算離線收益
  saveGame();   // 把遷移後的正常化版本寫回去
  return { ok: true, slot: slot };
}

/* ---------------- 訊息紀錄 ---------------- */
function logMsg(text, lane) {
  pushCombatLog(text, lane);
  if (typeof renderLog === 'function') renderLog();

  // 傷害飄字（僅玩家攻擊時在怪物頭上顯示）
  if (typeof showDamageFloat === 'function') {
    const dmgMatch = text.match(/造成 (\d+) 點傷害/);
    // 只有玩家攻擊（以"你"開頭）才在怪物頭上顯示飄字
    if (dmgMatch && text.startsWith('你')) {
      const dmg = dmgMatch[1];
      const isCrit = text.includes('暴擊');
      const elemGood = text.includes('屬性克制');
      const elemBad = text.includes('屬性被克');
      const elemImmune = text.includes('屬性免疫');
      let type = 'normal';
      if (isCrit) type = 'crit';
      else if (elemGood) type = 'element-good';
      else if (elemBad) type = 'element-bad';
      else if (elemImmune) type = 'element-immune';
      showDamageFloat('-' + dmg, type);
      if (typeof triggerMonsterHit === 'function') triggerMonsterHit(isCrit);
    }
    if (text.includes('擊敗了') && typeof triggerMonsterDie === 'function') {
      triggerMonsterDie();
    }
  }
}
