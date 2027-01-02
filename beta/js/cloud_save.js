/* 雲端存檔（整包存檔同步，使用者 2026-11-08）
   伺服器在 world-chat（POST /account/register、/account/login、/account/password、/save/get、/save/put、/save/claim，見 world-chat docs/API.md）。
   上傳的內容就是「匯出全部（含倉庫）」那份 buildFullBackup()：所有角色欄位＋跨角色倉庫＋傭兵帳本，分成兩包（cloudSplitSave）。

   決定（使用者）：
     - 帳號密碼登入，忘了就沒了（不收 Email）
     - 全自動：開遊戲時下載；遊戲中每 5 分鐘、切到背景、回標題、關閉前上傳
     - 雲端帳號一律從零開始（2026-12-20）：不收這台的離線存檔，也不能匯入檔案。離線存檔登入時收到 CLOUD_STASH_KEY，登出後還原
     - 連不上雲端不能進遊戲；遊戲中連不上超過 10 分鐘就暫停，恢復後接著玩（照離線收益結算）
     - 同時只允許一台：另一台登入後，這台的上傳會被擋（OTHER_DEVICE），停下來並問玩家要不要改在這台玩

   這是「整包上傳」，存檔仍在瀏覽器裡算，防不了改存檔（伺服器權威是之後的 T23）。 */

// 測試治具（Node）沒有 location／window：當成本機、不啟動同步
const CLOUD_HAS_DOM = typeof location !== 'undefined' && typeof window !== 'undefined';
const CLOUD_LOCAL = !CLOUD_HAS_DOM || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const CLOUD_BASE = CLOUD_LOCAL ? 'http://localhost:8787' : 'https://world-chat-test.oq-ro-idle.workers.dev';
// 本機用 Cloudflare 官方測試金鑰（一律通過）；線上用聊天室同一把
const CLOUD_TURNSTILE_KEY = CLOUD_LOCAL ? '1x00000000000000000000AA' : '1x00000000000000000000AA';
const CLOUD_KEY = 'ro_idle_cloud';            // { token, username, version, lastSyncAt, lastHash }
const CLOUD_DEVICE_KEY = 'ro_idle_device_id';
const CLOUD_SYNC_MS = 5 * 60 * 1000;
const CLOUD_OWNER_KEY = 'ro_idle_save_owner';   // { u, v }：本機這份存檔屬於哪個雲端帳號、第幾版；沒有＝離線存檔
const CLOUD_STASH_KEY = 'ro_idle_offline_save'; // 登入時收起來的離線存檔
const CLOUD_DOWN_MS = 10 * 60 * 1000;           // 遊戲中連不上多久就暫停（伺服器的預算池有 12 小時份，不會因此被標記）
const CLOUD_RETRY_MS = 30 * 1000;
const CLOUD_GATE_MS = 8000;

const cloud = { status: 'off', busy: false, msg: '', turnstileToken: null, turnstileWidget: null,
  failAt: 0, retryAt: 0, paused: false, banned: null, maint: null };   // failAt：從什麼時候開始連不上；paused：因此暫停中

function cloudConf() {
  try { return JSON.parse(localStorage.getItem(CLOUD_KEY) || 'null'); } catch (e) { return null; }
}
function cloudSetConf(c) {
  if (c && typeof gameClockOffset === 'number') c.clockOffset = gameClockOffset;   // 雲端時差一起存
  if (!c) {
    localStorage.removeItem(CLOUD_KEY);
    if (typeof window !== 'undefined' && window._worldChat) window._worldChat.stop();   // 沒登入不能待在聊天室（使用者 2026-12-21）
    if (typeof onlineCountSync === 'function') onlineCountSync();
    return;
  }
  localStorage.setItem(CLOUD_KEY, JSON.stringify(c));
  if (typeof onlineCountSync === 'function') onlineCountSync();   // js/online_count.js
  if (c.username) localStorage.setItem(CLOUD_OWNER_KEY, JSON.stringify({ u: c.username, v: c.version || 0 }));
}
/* 本機存檔是雲端帳號的（登入失效時設定會清掉，這個還在） */
function cloudOwner() {
  try { return JSON.parse(localStorage.getItem(CLOUD_OWNER_KEY) || 'null'); } catch (e) { return null; }
}
const EMPTY_BACKUP = { app: 'ro-idle', type: 'backup', slots: {}, guild: null };
/* 離線存檔收起來。存不下就回 false，不要登入，免得弄丟 */
function cloudStashOffline() {
  if (cloudOwner()) return true;   // 這台放的已經是雲端的
  if (cloudInGame()) saveGame();
  if (!cloudLocalHasData()) return true;
  try { localStorage.setItem(CLOUD_STASH_KEY, JSON.stringify(buildFullBackup())); return true; } catch (e) { return false; }
}
/* 換成離線存檔（沒有就清空） */
function cloudRestoreOffline() {
  let obj = null;
  try { obj = JSON.parse(localStorage.getItem(CLOUD_STASH_KEY) || 'null'); } catch (e) { obj = null; }
  cloudWriteBackup(obj && obj.slots ? obj : EMPTY_BACKUP);
  localStorage.removeItem(CLOUD_STASH_KEY);
  localStorage.removeItem(CLOUD_OWNER_KEY);
}
/* 匯入只給離線存檔用 */
function cloudBlocksImport() {
  if (!cloudConf() && !cloudOwner()) return false;
  showToast('☁ 雲端帳號不能匯入存檔');
  return true;
}
function cloudDeviceId() {
  let id = localStorage.getItem(CLOUD_DEVICE_KEY);
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    localStorage.setItem(CLOUD_DEVICE_KEY, id);
  }
  return id;
}
async function cloudPost(path, body, keepalive) {
  const core = !path.startsWith('/feedback') && !path.startsWith('/faq') && !path.startsWith('/race') && !path.startsWith('/flip') && !path.startsWith('/hilo') && !path.startsWith('/name') && !path.startsWith('/boss');   // 意見回饋、Q&A、小遊戲壞掉不算連不上雲端，不能因此暫停遊戲
  const conf = path.startsWith('/account') ? null : cloudConf();
  if (conf && !('token' in body)) body = Object.assign({ token: conf.token }, body);   // 停機中伺服器靠登入憑證認管理員
  const sentAt = Date.now();
  let res;
  try {
    res = await fetch(CLOUD_BASE + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: !!keepalive,
    });
  } catch (e) { if (core) cloudNoteReach(false); throw e; }
  if (core) cloudNoteReach(res.status < 500);
  let data = null;
  try { data = await res.json(); } catch (e) { /* 沒有內容 */ }
  if (data && typeof data.serverNow === 'number') cloudNoteClock(data.serverNow, sentAt);
  if (data && data.error === 'MAINTENANCE') cloudSetMaintenance(data);
  return { status: res.status, data: data || {} };
}
function cloudNoteReach(ok) {
  if (ok) cloud.failAt = 0;
  else if (!cloud.failAt) cloud.failAt = Date.now();
}
const CLOUD_ERRORS = {
  INVALID_INPUT: '帳號要 3～20 個英數或底線，密碼要 6～64 個字。',
  USERNAME_TAKEN: '這個帳號已經有人用了。',
  LOGIN_FAILED: '帳號或密碼錯誤。',
  WRONG_PASSWORD: '舊密碼不對。',
  TICKET_EXPIRED: '等太久了，請再按一次。',
  CHALLENGE_FAILED: '人機驗證沒有通過，請再試一次。',
  RATE_LIMITED: '操作太頻繁，請稍後再試。',
  TOO_LARGE: '存檔太大，無法上傳。',
  INVALID_TOKEN: '登入已失效，請重新登入。',
  SERVER_ERROR: '伺服器發生錯誤，請稍後再試。',
  MAINTENANCE: '伺服器維護中，暫時不能登入，請稍後再試。',
  UPDATE_REQUIRED: '遊戲版本太舊，雲端不收存檔，請更新遊戲。',
};
const cloudErr = code => CLOUD_ERRORS[code] || ('連不上雲端（' + (code || '網路錯誤') + '）');

/* 分享到世界頻道（T21，world-chat POST /share/equip、/share/item）：先上傳存檔，雲端從存檔讀出這樣道具再發到聊天室 */
const SHARE_ERRORS = {
  CHAT_BANNED: '你已被禁止使用聊天室，不能分享。',
  ACCOUNT_FLAGGED: '帳號沒有通過雲端存檔檢查，不能分享。',
  NOT_FOUND: '雲端存檔裡找不到這樣道具，請稍後再試。',
  SESSION_EXPIRED: '世界頻道連線已過期，請重新進入世界頻道。',
  CHAT_CLOSED: '世界頻道今天已關閉。',
  RATE_LIMITED: '分享太頻繁，請稍後再試。',
};
/* 背包裡的道具（材料、卡片、沒穿的裝備）也能分享（使用者 2026-12-05） */
function shareItemToChat(item, instanceId) { return shareToChat('/share/item', { item, instanceId: instanceId || null }); }
function shareEquipToChat(equipSlot) { return shareToChat('/share/equip', { equipSlot }); }
async function shareToChat(path, what) {
  const toast = m => { if (typeof showToast === 'function') showToast(m); };
  const c = cloudConf();
  if (!c) { toast('要先登入雲端存檔才能分享。'); return; }
  const chat = window._worldChat;
  const chatToken = chat && chat.status === 'connected' ? chat.sessionToken : null;
  if (!chatToken) { toast('要先進入世界頻道才能分享。'); return; }
  for (let i = 0; i < 20 && cloud.busy; i++) await new Promise(r => setTimeout(r, 250));
  if (!(await cloudUpload({ reason: 'share' }))) { toast(cloud.msg || '上傳存檔失敗，無法分享。'); return; }
  try {
    const r = await cloudPost(path, Object.assign({ token: c.token, chatToken, slot: Number(currentSlot) }, what));
    if (r.status === 200) toast('已分享到世界頻道');
    else toast(SHARE_ERRORS[r.data.error] || cloudErr(r.data.error));
  } catch (e) {
    toast(cloudErr());
  }
}
/* 精煉 +9 以上的全服公告：跟分享一樣先上傳存檔，雲端查到真的有這件才發。失敗不吵玩家，回傳有沒有送出 */
async function cloudAnnounceRefine(equipSlot) {
  const c = cloudConf();
  if (!c || !cloudInGame()) return false;
  const slot = Number(currentSlot);
  for (let i = 0; i < 20 && cloud.busy; i++) await new Promise(r => setTimeout(r, 250));
  if (!(await cloudUpload({ reason: 'refine' }))) return false;
  try { return (await cloudPost('/share/refine', { token: c.token, slot, equipSlot })).status === 200; }
  catch (e) { return false; }
}
/* 雲端時鐘：記下跟本機的差，存起來；下次開遊戲還沒問到雲端前也先用上次的差 */
/* 伺服器的時間落在送出與收到之間：目前的時差說得通就不動，不然雲端回得慢，遊戲時鐘會被往回撥好幾秒（使用者 2026-12-25） */
function cloudNoteClock(serverNow, sentAt) {
  if (typeof noteServerDay === 'function') noteServerDay(serverNow);
  const now = Date.now(), lo = serverNow - now, hi = serverNow - Math.min(sentAt || now, now);
  if (gameClockOffset < lo - 250 || gameClockOffset > hi + 250) setGameClockOffset(Math.round((lo + hi) / 2));
  const c = cloudConf();
  if (c) cloudSetConf(c);
}
/* 本機有沒有任何角色存檔 */
function cloudLocalHasData() {
  for (let i = 0; i < MAX_SLOTS; i++) if (localStorage.getItem(getSlotKey(i))) return true;
  return false;
}
/* 上傳分兩包（使用者 2026-12-19）：伺服器的合理性檢查要拆解整包 JSON，太大就跳過不檢查。
   檢查用不到又很大的這幾個欄位放進 extra，伺服器只存、不拆解。
   讀回時只認這裡列的欄位：鋅幣、裝備這些要檢查的東西藏在 extra 裡不會生效 */
const CLOUD_EXTRA_FIELDS = ['allies', 'codex', 'mobField', 'liveRate', 'offlineLog', 'bossReport', '_statBreakdown', 'gvgLocal'];
const CLOUD_EXTRA_TOP = ['gvg', 'codex'];
/* 隊友快照只上傳這些：讀檔時照那隻角色自己的存檔重建（engine syncPartyOnLoad），舊的那份只拿來接血量、增益、隊伍裡改過的設定（keepAllyCombat），
   整份上傳是重複的（11 個角色的帳號光這裡就 32 萬字，使用者 2026-12-28）。那隻角色不在存檔裡、或是劇情同伴就整份留著 */
const CLOUD_ALLY_KEEP = ['name', 'jobId', '_slot', '_allyName', '_homeMapId', '_fid', '_downed', '_reviveAt', '_atkAccum', '_lastAttackAt', 'hp', 'sp', 'buffs', 'cooldowns',
  'autoSkill', 'autoAttack', 'autoSkillConfig', 'autoSupportSkills', 'autoHealConfig', 'autoSupportCond', 'autoSupportOrder'];
function cloudThinAllies(allies, slots) {
  if (!Array.isArray(allies)) return allies;
  return allies.map(a => {
    const own = a && !a._npc && a._slot != null && slots[a._slot];
    if (!own || !own.jobId) return a;
    const o = {};
    CLOUD_ALLY_KEEP.forEach(k => { if (k in a) o[k] = a[k]; });
    return o;
  });
}
/* 省空間格式（使用者 2026-12-28）：只在上傳時轉，本機存檔不變。讀取一直支援，舊版讀不懂，所以 CLOUD_COMPACT 要跟強制更新一起打開。
   sell { 角色位元: '道具,道具' }：自動販賣清單以道具為主，全帳號一份（第 i 格＝1 << i），順序不保留
   codexPack { item, mon }：次數與首次取得合成一份，道具編號只寫一次；w＝who 的第幾個（-1＝沒有首次紀錄），t＝距 t0 幾秒 */
const CLOUD_COMPACT = true;
const cloudPackable = ids => ids.every(id => typeof id === 'string' && id && id.indexOf(',') < 0);
function cloudPackSell(main, extra) {
  const mask = new Map(), slots = Object.keys(main.slots).filter(i => main.slots[i] && main.slots[i].autoSellConfig && Array.isArray(main.slots[i].autoSellConfig.items));
  if (!slots.every(i => i < 31 && cloudPackable(main.slots[i].autoSellConfig.items))) return;
  slots.forEach(i => {
    const cfg = Object.assign({}, main.slots[i].autoSellConfig);
    cfg.items.forEach(id => mask.set(id, (mask.get(id) || 0) | (1 << i)));
    delete cfg.items;
    main.slots[i].autoSellConfig = cfg;
  });
  const by = {};
  mask.forEach((m, id) => { (by[m] || (by[m] = [])).push(id); });
  extra.sell = {};
  Object.keys(by).forEach(m => { extra.sell[m] = by[m].join(','); });
}
function cloudUnpackSell(obj, sell) {
  Object.keys(obj.slots).forEach(i => {
    const cfg = obj.slots[i] && obj.slots[i].autoSellConfig;
    if (!cfg || cfg.items) return;
    cfg.items = [];
    Object.keys(sell).forEach(m => { if (m & (1 << i)) cfg.items = cfg.items.concat(sell[m].split(',')); });
  });
}
const CLOUD_CODEX_BOOKS = { item: 'firstItem', mon: 'firstMon' };
function cloudPackCodex(extra) {
  if (!extra.codex) return;
  const cx = Object.assign({}, extra.codex), pack = {};
  Object.keys(CLOUD_CODEX_BOOKS).forEach(k => {
    const fk = CLOUD_CODEX_BOOKS[k], n = cx[k], first = cx[fk];
    if (!n || !first) return;
    const ids = Object.keys(n);
    if (!ids.length || !cloudPackable(ids) || !Object.keys(first).every(id => id in n)) return;
    const t0 = ids.reduce((a, id) => first[id] ? Math.min(a, first[id][1]) : a, Infinity);
    pack[k] = { id: ids.join(','), n: ids.map(id => n[id]), t0: t0 === Infinity ? 0 : t0,
      w: ids.map(id => first[id] ? first[id][0] : -1), t: ids.map(id => first[id] ? first[id][1] - t0 : 0) };
    delete cx[k]; delete cx[fk];
  });
  extra.codex = cx; extra.codexPack = pack;
}
function cloudUnpackCodex(obj, pack) {
  Object.keys(CLOUD_CODEX_BOOKS).forEach(k => {
    const p = pack[k];
    if (!p) return;
    const n = obj.codex[k] = {}, first = obj.codex[CLOUD_CODEX_BOOKS[k]] = {};
    p.id.split(',').forEach((id, i) => { n[id] = p.n[i]; if (p.w[i] >= 0) first[id] = [p.w[i], p.t0 + p.t[i]]; });
  });
}
function cloudSplitSave(backup, compact = CLOUD_COMPACT) {
  const main = Object.assign({}, backup, { slots: {} }), extra = { slots: {} };
  const move = (from, to, keys) => keys.forEach(k => { if (k in from) { to[k] = from[k]; delete from[k]; } });
  move(main, extra, CLOUD_EXTRA_TOP);
  Object.keys(backup.slots).forEach(i => {
    const s = backup.slots[i];
    if (!s) { main.slots[i] = s; return; }
    main.slots[i] = Object.assign({}, s);
    move(main.slots[i], extra.slots[i] = {}, CLOUD_EXTRA_FIELDS);
    if (extra.slots[i].allies) extra.slots[i].allies = cloudThinAllies(extra.slots[i].allies, backup.slots);
  });
  if (compact) { cloudPackSell(main, extra); cloudPackCodex(extra); }
  return { data: JSON.stringify(main), extra: JSON.stringify(extra) };
}
/* 雲端存檔還原成一份完整備份。沒有 extra＝舊格式，全部都在 data */
function cloudJoinSave(save) {
  const obj = JSON.parse(save.data);
  if (!save.extra || !obj || !obj.slots) return obj;
  const extra = JSON.parse(save.extra);
  const take = (from, to, keys) => keys.forEach(k => { if (from && k in from) to[k] = from[k]; });
  take(extra, obj, CLOUD_EXTRA_TOP);
  Object.keys(obj.slots).forEach(i => { if (obj.slots[i]) take(extra.slots && extra.slots[i], obj.slots[i], CLOUD_EXTRA_FIELDS); });
  if (extra.sell) cloudUnpackSell(obj, extra.sell);
  if (extra.codexPack && obj.codex) cloudUnpackCodex(obj, extra.codexPack);
  return obj;
}
/* 套用雲端存檔：整個取代本機（角色欄位、倉庫、傭兵帳本、公會）。
   跟「匯入全部」不同：倉庫是整個換掉，不是併進去。 */
function cloudApply(save) {
  let obj;
  try { obj = cloudJoinSave(save); } catch (e) { return false; }
  if (!obj || obj.app !== 'ro-idle' || obj.type !== 'backup' || !obj.slots) return false;
  cloudWriteBackup(obj);
  const c = cloudConf();
  if (c) { c.version = save.version; c.lastSyncAt = Date.now(); c.lastHash = cloudHash(save.data + (save.extra || '')); cloudSetConf(c); }
  return true;
}
function cloudWriteBackup(obj) {
  for (let i = 0; i < LEGACY_SLOTS; i++) {   // 舊版雲端可能有 11～15 格，照寫回再搬進空格
    const v = obj.slots[i];
    if (v && typeof v === 'object') { localStorage.setItem(getSlotKey(i), JSON.stringify(v)); if (typeof noteSlotWrite === 'function') noteSlotWrite(i, v, 'cloudApply'); }
    else localStorage.removeItem(getSlotKey(i));
  }
  compactSlots();
  localStorage.setItem(WAREHOUSE_KEY, JSON.stringify(obj.warehouse || { items: [], gold: 0 }));
  if (obj.mercLedger) localStorage.setItem(MERC_LEDGER_KEY, JSON.stringify(obj.mercLedger));
  else localStorage.removeItem(MERC_LEDGER_KEY);
  applyBackupGuild(obj);
}
// 內容指紋：匯出時間（exportedAt）每次打包都不同，不算進去，不然沒變也會一直重傳
function cloudHash(s) {
  s = s.replace(/"exportedAt":\d+,/, '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return s.length + ':' + h;
}
function cloudInGame() {
  const g = document.getElementById('screen-game');
  return typeof state !== 'undefined' && !!state && !!g && g.classList.contains('active');
}

/* 上傳。跟上次上傳的內容一樣就不送（省伺服器寫入）。
   opts.reason：觸發原因（interval／hidden／title／unload／create／login／retry／logout／claim／manual／share／market），伺服器記進上傳紀錄給分析用 */
async function cloudUpload(opts) {
  opts = opts || {};
  const c = cloudConf();
  if (!c || cloud.status === 'other_device' || cloud.banned || cloud.maint || cloud.busy) return false;
  if (typeof gameUpdateRequired === 'function' && gameUpdateRequired()) return false;   // 版本太舊：伺服器也不收
  if (cloudInGame() && typeof saveGame === 'function') saveGame();
  const { data, extra } = cloudSplitSave(buildFullBackup());
  const hash = cloudHash(data + extra);
  if (hash === c.lastHash && !opts.force) { if (cloud.retryAt) cloudSaveDone(); return true; }
  cloud.busy = true;
  cloudSaveShow('busy');
  try {
    // keepalive 的請求內容上限 64KB；太大就用一般請求（關閉分頁時不保證送到，下次開遊戲前那台會再傳）
    const r = await cloudPost('/save/put', { token: c.token, data, extra, baseVersion: c.version || 0, reason: opts.reason || '', build: typeof GAME_BUILD === 'string' ? GAME_BUILD : '' }, opts.keepalive && data.length + extra.length < 60000);
    if (r.status === 200) {
      Object.assign(c, { version: r.data.version, lastSyncAt: Date.now(), lastHash: hash });
      cloudNoteTrust(c, r.data);
      cloudSetConf(c);
      cloud.status = 'ok'; cloud.msg = '';
      cloudSaveDone();
      if (r.data.save && typeof shopTakenBack === 'function') {   // 商城帳本收回東西，換上伺服器那份
        const inGame = cloudInGame();
        shopTakenBack(r.data);
        if (inGame) return false;   // 正在重新載入：後面接著要做的（交易、分享）先不做
      }
      return true;
    }
    cloudHandleError(r.data.error, r.data);
    if (r.data.error === 'RATE_LIMITED' || r.data.error === 'SERVER_ERROR') cloudSaveFailed(r.data.error === 'RATE_LIMITED' ? '操作太頻繁' : '伺服器忙碌');
    else { cloud.retryAt = 0; cloudSaveShow(''); }   // 其他的有自己的視窗，重存也沒用
    return false;
  } catch (e) {
    cloud.msg = cloudErr();
    cloudSaveFailed('連不上雲端');
    return false;
  } finally {
    cloud.busy = false;
    cloudRefreshUi();
  }
}
/* 畫面角落的存檔狀態（使用者 2027-01-02）：存檔中轉圈 → 已存好 → 消失。
   沒存上就一直留著，倒數後自動再存，存成功才收掉 */
const CLOUD_SAVE_MIN_MS = 800;   // 轉圈至少停這麼久才看得到
let _saveShownAt = 0, _saveTimer = null, _retryTimer = null;
function cloudSaveShow(kind, text) {
  if (!CLOUD_HAS_DOM) return;
  clearTimeout(_saveTimer);
  let el = document.getElementById('cloud-saving');
  if (!el) {
    if (!kind) return;
    el = document.createElement('button');
    el.id = 'cloud-saving'; el.type = 'button';
    el.innerHTML = '<i></i><span role="status"></span>';
    el.onclick = () => openCloudModal();
    document.body.appendChild(el);
  }
  el.className = kind;
  if (kind) el.lastElementChild.textContent = text || (kind === 'busy' ? '存檔中…' : '已存到雲端');
  if (kind === 'busy') _saveShownAt = Date.now();
  if (kind === 'ok') _saveTimer = setTimeout(() => cloudSaveShow(''), 1500);
}
function cloudSaveDone() {
  cloud.retryAt = 0;
  clearTimeout(_retryTimer); clearTimeout(_saveTimer);
  if (cloud.paused && cloudInGame()) cloudSetPaused(false);
  _saveTimer = setTimeout(() => cloudSaveShow('ok'), Math.max(0, _saveShownAt + CLOUD_SAVE_MIN_MS - Date.now()));
}
function cloudSaveFailed(why) {
  cloud.retryAt = Date.now() + CLOUD_RETRY_MS;
  clearTimeout(_retryTimer);
  const tick = first => {
    if (!cloud.retryAt) return;
    if ((typeof gameUpdateRequired === 'function' && gameUpdateRequired()) || !cloudConf() || cloud.status === 'other_device' || cloud.banned || cloud.maint) { cloud.retryAt = 0; cloudSaveShow(''); return; }
    const left = Math.ceil((cloud.retryAt - Date.now()) / 1000);
    if (left <= 0 && !cloud.busy) { cloudUpload({ force: true, reason: 'retry' }); return; }
    if (first || !cloud.busy) cloudSaveShow('fail', `${why}，還沒存到雲端｜${left} 秒後自動再存`);
    _retryTimer = setTimeout(() => tick(), 1000);
  };
  tick(true);
}
/* 雲端合理性檢查（T23，world-chat docs/SAVE-VALIDATION-PLAN.md）：存檔照存，不合理的帳號被標記，
   之後交易所、裝備分享、排行不能用。伺服器每次回傳 trust／flagReason，記在設定裡給畫面顯示 */
function cloudNoteTrust(c, data) {
  if (!c || !data || !('trust' in data)) return;
  const was = c.trust;
  c.trust = data.trust || 'ok';
  c.flagReason = data.flagReason || '';
  if (c.trust === 'flagged' && was !== 'flagged' && typeof showToast === 'function') showToast('⚠ 雲端存檔檢查：帳號已被標記，詳情見「☁ 雲端存檔」');
}
function cloudFlagged() { const c = cloudConf(); return !!(c && c.trust === 'flagged'); }
function cloudHandleError(code, data) {
  if (code === 'ACCOUNT_BANNED') { cloudSetBanned(data); return; }
  if (code === 'OTHER_DEVICE' || code === 'VERSION_CONFLICT') {
    cloud.status = 'other_device';
    if (cloudInGame()) stopLoop();   // 別台在玩：這台停下來
    cloudShowOtherDevice();
  } else if (code === 'UPDATE_REQUIRED') {
    cloud.msg = cloudErr(code);
    if (typeof showForcedUpdate === 'function') showForcedUpdate('');
  } else if (code === 'INVALID_TOKEN') {
    // 進度留在這台，重新登入同一個帳號就接上
    if (cloudInGame()) { stopLoop(); saveGame(); }
    cloudSetConf(null);
    cloud.status = 'off';
    cloud.msg = cloudErr(code);
    if (cloudInGame()) showScreen('screen-title');
    if (typeof showTitleLogin === 'function') showTitleLogin();
  } else {
    cloud.msg = cloudErr(code);
    if (code === 'TOO_LARGE') cloudWarnTooLarge();
  }
}
/* 存檔太大：伺服器有回應，遊戲不會暫停，玩家不會發現進度一直沒存上去（玩家回報 2026-12-28）。每次開遊戲提醒一次 */
let _cloudTooLargeWarned = false;
function cloudWarnTooLarge() {
  if (_cloudTooLargeWarned) return;
  _cloudTooLargeWarned = true;
  const at = (cloudConf() || {}).lastSyncAt;
  uiAlert(`⚠️ 存檔太大，沒有存上雲端\n${at ? `上次成功：${new Date(at).toLocaleString('zh-TW')}\n` : ''}之後的進度只在這台裝置上。請先不要清除瀏覽器資料、登出或換裝置，並用「意見回饋」告訴作者。`);
}

/* 開遊戲時：雲端版本比這台新就下載（標題畫面還沒進角色，可以直接換） */
let cloudBootPromise = null;
async function cloudBoot() {
  const c = cloudConf();
  if (!c) { cloudRefreshUi(); return; }
  cloud.booting = true;
  cloudRefreshUi();
  try {
    const r = await cloudPost('/save/get', { token: c.token });
    if (r.status === 200) {
      cloud.status = 'ok';
      cloudSetBanned(null);
      cloudNoteTrust(c, r.data); cloudSetConf(c);
      const s = r.data.save;
      if (s && s.version > (c.version || 0) && !cloudInGame()) {
        cloudApply(s);
        if (typeof renderSlotList === 'function') renderSlotList();
        if (typeof showToast === 'function') showToast('☁ 已下載雲端存檔');
      }
    } else {
      cloudHandleError(r.data.error, r.data);
    }
  } catch (e) {
    cloud.msg = cloudErr();
  }
  cloud.booting = false;
  cloudRefreshUi();
  feedbackCheck();
}
/* 切回分頁時（ui.js 的 visibilitychange 呼叫）：登入中就先問伺服器，還是這台才結算離線收益。
   回傳 true＝由這裡接手（之後會呼叫 resume 或等玩家回答）；false＝沒登入，照原本流程。 */
function cloudBeforeResume(resume) {
  if (cloud.banned || cloud.maint) return true;
  if (!cloudConf() || cloud.status === 'other_device') {
    if (cloud.status === 'other_device') { cloudShowOtherDevice(); return true; }
    return false;
  }
  cloudCheckDevice().then(() => {
    if (cloud.status === 'other_device' || cloud.banned || cloud.maint || cloud.paused || !cloudConf()) return;   // 等玩家選、等連線恢復、要重新登入
    resume();
  });
  return true;
}
/* 切回這個分頁時立刻問一次：別台已經接手就馬上停，不要繼續在舊進度上玩 */
async function cloudCheckDevice() {
  const c = cloudConf();
  if (!c || cloud.status === 'other_device' || cloud.busy) return;
  try {
    const r = await cloudPost('/save/get', { token: c.token });
    if (r.status !== 200) cloudHandleError(r.data.error, r.data);
    else if (r.data.save && r.data.save.version > (c.version || 0)) cloudHandleError('VERSION_CONFLICT');
  } catch (e) { /* 連不上就等下次 */ }
  cloudRefreshUi();
}

async function cloudSubmit(mode) {
  const u = document.getElementById('cloud-user').value.trim();
  const p = document.getElementById('cloud-pass').value;
  if (mode === 'register' && !cloud.turnstileToken) { cloud.msg = '請先完成人機驗證。'; renderCloudModal(); return; }
  cloud.busy = true; cloud.msg = ''; renderCloudModal();
  try {
    const body = { username: u, password: p, deviceId: cloudDeviceId() };
    if (mode === 'register') body.turnstile = cloud.turnstileToken;
    const r = await cloudPost(mode === 'register' ? '/account/register' : '/account/login', body);
    cloud.turnstileToken = null;
    if (r.data.error === 'ACCOUNT_BANNED') { cloudSetBanned(r.data); return; }
    if (r.status !== 200) { cloud.msg = cloudErr(r.data.error); return; }
    if (!cloudStashOffline()) { cloud.msg = '這台的空間不夠保留離線存檔，請先匯出並刪除一些角色再登入。'; return; }
    const save = r.data.save, own = cloudOwner();
    const conf = { token: r.data.token, username: r.data.username, version: save ? save.version : 0, lastSyncAt: 0, lastHash: '' };
    // 同一個帳號登入失效後再登入，雲端沒被別台改過：接著用這台還沒上傳的進度
    const mine = !!own && own.u === conf.username && own.v === conf.version && cloudLocalHasData();
    cloudNoteTrust(conf, r.data);
    cloudSetConf(conf);
    cloud.status = 'ok';
    if (mine) {
      cloud.busy = false;
      await cloudUpload({ force: true, reason: 'login' });
      cloud.msg = '已登入，接續這台的進度。';
    } else {
      cloudApplyAndRefresh(save);
      cloud.msg = save ? '已下載雲端存檔。' : '已登入。雲端帳號從零開始，請建立新角色。';
    }
  } catch (e) {
    cloud.msg = cloudErr();
  } finally {
    cloud.busy = false;
    renderCloudModal();
    cloudRefreshUi();
    feedbackCheck();
    if (cloudConf() && cloudOnTitleLogin()) {
      if (cloud.msg) showToast('☁ ' + cloud.msg);
      cloud.msg = '';
      showSlotSelect();
    }
  }
}
/* 套用雲端存檔（null＝新帳號，清空）：在遊戲中就重新整理頁面（記憶體裡的角色是舊的），在標題就重畫欄位 */
function cloudApplyAndRefresh(save) {
  const inGame = cloudInGame();
  if (inGame) {
    if (typeof stopLoop === 'function') stopLoop();
    _suppressSave = true;                 // engine：saveGame() 看到就不存
    window.__cloudReloading = true;
  }
  if (save) cloudApply(save); else cloudWriteBackup(EMPTY_BACKUP);
  if (inGame) {
    window.removeEventListener('beforeunload', cloudOnUnload);
    location.reload();
    return;
  }
  // 標題畫面：記憶體裡可能還留著回標題前的角色，清掉免得之後被存回去
  if (typeof state !== 'undefined') state = null;
  if (typeof renderSlotList === 'function') renderSlotList();
}
/* 改在這台玩：取得同步權，下載雲端進度蓋掉這台 */
async function cloudClaim() {
  const c = cloudConf();
  if (!c) return;
  try {
    const r = await cloudPost('/save/claim', { token: c.token });
    if (r.status !== 200) { cloudHandleError(r.data.error, r.data); renderCloudModal(); return; }
    cloud.status = 'ok';
    cloudNoteTrust(c, r.data); cloudSetConf(c);
    closeCloudModal();
    if (r.data.save) cloudApplyAndRefresh(r.data.save);
    else await cloudUpload({ force: true, reason: 'claim' });
  } catch (e) {
    cloud.msg = cloudErr();
    renderCloudModal();
  }
  cloudRefreshUi();
}
async function cloudLogout() {
  if (!await uiConfirm('確定登出？雲端的角色會從這台移除，下次登入再下載。\n這台原本的離線角色會還原。', { ok: '登出' })) return;
  for (let i = 0; i < 20 && cloud.busy; i++) await new Promise(r => setTimeout(r, 250));
  if (cloud.status !== 'other_device' && !await cloudUpload({ reason: 'logout' })
    && !await uiConfirm('⚠ 最新進度還沒上傳到雲端，現在登出會遺失這段進度。仍要登出嗎？', { ok: '仍要登出' })) return;
  cloudLeave();
}
/* 改密碼：其他裝置的登入憑證全部失效，這台換成新的。
   過程中佔住 cloud.busy：上傳完會把手上那份設定寫回去，同時跑會把新憑證蓋成舊的 */
async function cloudChangePassword() {
  const val = id => document.getElementById(id).value;
  const old = val('cloud-pass-old'), p1 = val('cloud-pass-new'), p2 = val('cloud-pass-new2');
  const say = m => { const e = document.getElementById('cloud-pass-msg'); if (e) e.textContent = m; };   // 不重畫，免得清掉剛打的字
  if (cloud.changing) return;
  if (p1.length < 6 || p1.length > 64) { say('新密碼要 6～64 個字。'); return; }
  if (p1 !== p2) { say('兩次輸入的新密碼不一樣。'); return; }
  if (p1 === old) { say('新密碼不能跟舊密碼一樣。'); return; }
  cloud.changing = true;
  say('處理中…');
  for (let i = 0; i < 40 && (cloud.busy || cloud.booting); i++) await new Promise(r => setTimeout(r, 250));
  const c = cloudConf();
  if (!c || cloud.busy || cloud.booting) { cloud.changing = false; say('雲端正在同步，請稍後再試。'); return; }
  cloud.busy = true;
  let err = '', sent = false;
  try {
    let r = await cloudPost('/account/password', { token: c.token, password: old });   // 先驗舊密碼，再設新的（伺服器一次只算得了一次雜湊）
    if (r.status === 200) { sent = true; r = await cloudPost('/account/password', { token: c.token, ticket: r.data.ticket, newPassword: p1 }); }
    const now = cloudConf();
    if (r.status === 200 && now) { now.token = r.data.token; cloudSetConf(now); }
    else err = r.data.error === 'INVALID_INPUT' ? '新密碼要 6～64 個字。' : cloudErr(r.data.error);
    if (['OTHER_DEVICE', 'INVALID_TOKEN', 'ACCOUNT_BANNED'].includes(r.data.error)) cloudHandleError(r.data.error, r.data);
  } catch (e) {
    // 回應沒收到：伺服器可能已經改好，這台的憑證就失效了，下次同步會要求重新登入
    err = !sent ? cloudErr() : '沒有收到雲端的回應，密碼可能已經改好。如果等一下被要求重新登入，請先試新密碼。';
  } finally {
    cloud.busy = false; cloud.changing = false;
  }
  if (err) { say(err); return; }
  cloud.view = null;
  cloud.msg = '密碼已修改，其他裝置要用新密碼重新登入。';
  renderCloudModal();
}
/* 離開雲端帳號：換回離線存檔，重新整理回到登入畫面 */
function cloudLeave() {
  if (typeof stopLoop === 'function') stopLoop();
  _suppressSave = true;
  window.__cloudReloading = true;
  cloudSetConf(null);
  cloudRestoreOffline();
  try { localStorage.removeItem(TITLE_LOCAL_ONLY_KEY); } catch (e) { /* 忽略 */ }
  location.reload();
}

/* ---------------- 連不上雲端（使用者 2026-12-20）----------------
   不讓大家在雲端停機時一直玩：本機累積太多，恢復後上傳會被當成不合理 */
/* 進遊戲、建角色前：要連得上、而且是這台在玩。離線存檔不用問 */
async function cloudGate() {
  const c = cloudConf();
  if (!c) {
    if (!cloudOwner()) return true;
    showTitleLogin();   // 登入失效
    return false;
  }
  if (!cloud.booting && (cloud.failAt || cloud.status !== 'ok') && cloud.status !== 'other_device') cloudBootPromise = cloudBoot();
  if (cloud.booting) {
    showToast('☁ 正在檢查雲端存檔…');
    await Promise.race([cloudBootPromise, new Promise(res => setTimeout(res, CLOUD_GATE_MS))]);
  }
  if (cloud.status === 'other_device') { cloudShowOtherDevice(); return false; }
  if (!cloudConf() || cloud.banned || cloud.maint) return false;
  if (cloud.booting || cloud.failAt || cloud.status !== 'ok') {
    uiAlert('☁ 連不上雲端，暫時不能進遊戲。\n為了避免進度對不上，雲端恢復後才能繼續玩，請稍後再試。');
    return false;
  }
  await nameSyncAll();   // js/char_name.js
  return true;
}
/* ---------------- 停權 ----------------
   伺服器任何一次回 ACCOUNT_BANNED 就停下來蓋住畫面；本機進度留著，到期後重新整理就接著玩。
   data.token 只有登入時才有：沒有存檔可用，只拿來看意見回饋（申訴） */
function cloudSetBanned(data) {
  const old = document.getElementById('cloud-banned');
  if (old) old.remove();
  cloud.banned = data ? { until: data.until, reason: data.reason || '', token: data.token || null } : null;
  if (!data) return;
  cloud.status = 'banned';
  if (cloudInGame()) { if (loopRunning()) saveGame(); stopLoop(); }
  if (typeof closeFeedbackModal === 'function') closeFeedbackModal();
  closeCloudModal();
  if (window._worldChat) window._worldChat.stop();
  const d = new Date(data.until), p = n => String(n).padStart(2, '0');
  const when = d.getFullYear() >= 2900 ? '永久' : `到 ${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  const el = document.createElement('div');
  el.id = 'cloud-banned';
  el.className = 'forced-update cloud-banned';
  el.innerHTML = `<div class="forced-update-box"><h3>⛔ 帳號已停權</h3>
    <p>期限：<b>${when}</b></p>${cloud.banned.reason ? `<p>原因：${shopEsc(cloud.banned.reason)}</p>` : ''}
    ${when === '永久' ? '' : '<p>期限過了重新整理就能繼續玩。</p>'}
    <p>有疑問可以用「意見回饋」聯絡作者，也能在那裡看回覆。</p>
    <div class="cloud-btns">
      <button class="btn btn-primary" onclick="openFeedbackModal()">💬 意見回饋</button>
      ${cloudConf() ? '<button class="btn-small" onclick="cloudBannedLogout()">登出這個帳號</button>' : '<button class="btn-small" onclick="cloudSetBanned(null);cloud.status=\'off\'">返回</button>'}
    </div></div>`;
  document.body.appendChild(el);
  feedbackCheck();
}
async function cloudBannedLogout() {
  if (await uiConfirm('確定登出？停權期間沒辦法上傳，上次同步之後的進度會遺失。\n這台原本的離線角色會還原。', { ok: '登出' })) cloudLeave();
}
/* 意見回饋用的憑證：停權中登入不進去，但還是要能申訴 */
function cloudFeedbackToken() {
  const c = cloudConf();
  return c ? c.token : cloud.banned ? cloud.banned.token : null;
}

let _cloudRetrying = false;
async function cloudWatchdog() {
  if (!cloudConf() || !cloudInGame() || cloud.status === 'other_device' || cloud.banned || cloud.maint || _cloudRetrying) return;
  if (gameUpdateRequired()) { cloudSetPaused(false); return; }   // 更新視窗會處理
  if (!cloud.failAt) { cloudSetPaused(false); return; }
  if (!cloud.paused && Date.now() - cloud.failAt >= CLOUD_DOWN_MS) cloudSetPaused(true);
  if (cloud.retryAt) return;   // 已經在倒數重存
  _cloudRetrying = true;
  try { await cloudUpload({ force: true, reason: 'retry' }); } finally { _cloudRetrying = false; }
  if (cloud.paused && !cloud.failAt) cloudSetPaused(false);
}
function cloudSetPaused(on) {
  if (cloud.paused === on) return;
  cloud.paused = on;
  const old = document.getElementById('cloud-down');
  if (old) old.remove();
  if (on) {
    if (loopRunning()) saveGame();
    stopLoop();
    const el = document.createElement('div');
    el.id = 'cloud-down';
    el.className = 'forced-update';
    el.innerHTML = '<div class="forced-update-box"><h3>☁ 連不上雲端</h3><p>遊戲先暫停，進度已存在這台。每 30 秒會自動重試，恢復後接著玩，暫停的時間照離線收益計算。</p></div>';
    document.body.appendChild(el);
  } else if (!document.hidden && cloudInGame() && cloud.status === 'ok' && !loopRunning()) resumeFromHidden();   // 在背景就等切回來再接
}

/* ---------------- 畫面 ---------------- */
function openCloudModal() {
  const m = document.getElementById('cloud-modal');
  if (!m) return;
  if (maintParked() && cloudInGame()) { showToast('☁ 回到標題畫面，才能換回雲端角色'); return; }
  if (maintParked()) { sessionStorage.removeItem(MAINT_SKIP_KEY); maintAsk(); return; }   // 雲端角色收著：不能另外登入，會蓋掉
  cloud.view = cloud.status === 'other_device' ? 'other' : null;
  renderCloudModal();
  m.classList.remove('hidden');
}
function closeCloudModal() {
  const m = document.getElementById('cloud-modal');
  if (cloud.status === 'other_device' && cloudInGame()) return;   // 要先選
  if (m) m.classList.add('hidden');
}
function cloudShowOtherDevice() {
  cloud.view = 'other';
  const m = document.getElementById('cloud-modal');
  if (!m) return;
  renderCloudModal();
  m.classList.remove('hidden');
}
function cloudTimeText(t) {
  if (!t) return '還沒同步過';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
/* 標題畫面一打開就是登入（使用者 2026-11-09）：登入表單畫在標題上，其他時候畫在彈窗裡 */
function cloudOnTitleLogin() {
  return typeof titleLoginVisible === 'function' && titleLoginVisible();
}
function renderCloudModal() {
  const onTitle = cloudOnTitleLogin();
  const modalBody = document.getElementById('cloud-modal-body');
  if (onTitle && modalBody) modalBody.innerHTML = '';   // 同一組 id 只能有一份
  const el = onTitle ? document.getElementById('title-login-body') : modalBody;
  if (!el) return;
  const c = cloudConf();
  const msg = cloud.msg ? `<div class="cloud-msg">${shopEsc(cloud.msg)}</div>` : '';
  if (cloud.view === 'other') {
    el.innerHTML = `<div class="empty-hint">這個帳號已在其他裝置登入，這台先停止遊戲。</div>
      <div class="empty-hint">要改在這台玩嗎？會下載雲端進度、蓋掉這台目前的進度。</div>${msg}
      <div class="cloud-btns">
        <button class="btn btn-primary" onclick="cloudClaim()">改在這台玩</button>
        <button class="btn-small" onclick="cloudLogout()">登出這台</button>
      </div>`;
    return;
  }
  if (c && cloud.view === 'password') {
    el.innerHTML = `<div class="empty-hint">改完後，其他裝置都會登出，要用新密碼重新登入；這台不受影響。</div>
      <div class="empty-hint">⚠ <b>忘記密碼就無法找回帳號</b>，請先把新密碼存好。建議 12 個字以上，不要跟其他網站共用。</div>
      <form class="cloud-form" onsubmit="cloudChangePassword();return false">
        <input type="text" value="${shopEsc(c.username)}" autocomplete="username" hidden>
        <input id="cloud-pass-old" class="ab-select" type="password" placeholder="舊密碼" maxlength="64" autocomplete="current-password">
        <input id="cloud-pass-new" class="ab-select" type="password" placeholder="新密碼（6～64 字）" maxlength="64" autocomplete="new-password">
        <input id="cloud-pass-new2" class="ab-select" type="password" placeholder="再輸入一次新密碼" maxlength="64" autocomplete="new-password">
        <div id="cloud-pass-msg" class="cloud-msg"></div>
        <div class="cloud-btns">
          <button type="submit" class="btn btn-primary">修改密碼</button>
          <button type="button" class="btn-small" onclick="cloud.view=null;renderCloudModal()">取消</button>
        </div>
      </form>`;
    return;
  }
  if (c) {
    el.innerHTML = `<div class="empty-hint">已登入：<b>${shopEsc(c.username)}</b></div>
      <div class="empty-hint">上次同步：${cloudTimeText(c.lastSyncAt)}　｜　自動同步：開遊戲時下載，遊戲中每 5 分鐘、切到背景、回標題時上傳</div>
      ${c.trust === 'flagged' ? `<div class="cloud-msg">⚠ 雲端存檔檢查發現不合理的變化：${shopEsc(c.flagReason || '')}<br>存檔照常保存、可以繼續玩；但交易所、裝備分享、排行等需要信任的功能不能使用。如果是誤判，請把帳號名稱回報給作者。</div>` : ''}${msg}
      <div class="cloud-btns">
        <button class="btn btn-primary" ${cloud.busy ? 'disabled' : ''} onclick="cloudUpload({force:true,reason:'manual'}).then(renderCloudModal)">立即上傳</button>
        <button class="btn-small" onclick="cloud.view='password';cloud.msg='';renderCloudModal()">修改密碼</button>
        <button class="btn-small" onclick="cloudLogout()">登出</button>
      </div>`;
    return;
  }
  const own = cloudOwner();
  el.innerHTML = `${own ? `<div class="cloud-msg">帳號「${shopEsc(own.u)}」要重新登入，才能接著玩。</div>` : ''}
    <div class="empty-hint">手機和電腦共用同一份進度（所有角色＋倉庫），同時只能一台在玩。</div>
    <div class="empty-hint">🆕 雲端帳號<b>從零開始</b>：這台的離線角色<b>不會帶進帳號</b>，也不能匯入檔案。離線角色會保留在這台，登出後還在。</div>
    <div class="empty-hint">⚠ 沒有 Email 驗證，<b>忘記密碼就無法找回帳號</b>。</div>
    <div class="cloud-form">
      <input id="cloud-user" class="ab-select" placeholder="帳號（3～20 個英數或底線）" maxlength="20" autocomplete="username">
      <input id="cloud-pass" class="ab-select" type="password" placeholder="密碼（6～64 字）" maxlength="64" autocomplete="current-password">
      <div id="cloud-turnstile"></div>
    </div>${msg}
    <div class="cloud-btns">
      <button class="btn btn-primary" ${cloud.busy ? 'disabled' : ''} onclick="cloudSubmit('login')">登入</button>
      <button class="btn-small" ${cloud.busy ? 'disabled' : ''} onclick="cloudSubmit('register')">註冊新帳號</button>
    </div>${onTitle ? `<div class="cloud-btns"><button class="btn-small ghost" onclick="titleSkipLogin()">不登入，離線遊玩</button></div>` : ''}`;
  cloudRenderTurnstile();
}
/* 註冊才需要人機驗證；Turnstile 的程式第一次打開表單時才載入 */
function cloudRenderTurnstile() {
  const box = document.getElementById('cloud-turnstile');
  if (!box) return;
  const render = () => {
    if (!window.turnstile || !document.getElementById('cloud-turnstile')) return;
    cloud.turnstileWidget = window.turnstile.render('#cloud-turnstile', {
      sitekey: CLOUD_TURNSTILE_KEY,
      callback: t => { cloud.turnstileToken = t; },
      'expired-callback': () => { cloud.turnstileToken = null; },
    });
  };
  if (window.turnstile) { render(); return; }
  if (!document.getElementById('cloud-turnstile-script')) {
    const s = document.createElement('script');
    s.id = 'cloud-turnstile-script';
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = render;
    document.head.appendChild(s);
  }
}
/* 標題畫面與選單上的狀態字 */
function cloudRefreshUi() {
  const c = cloudConf();
  const text = !c ? '☁ 雲端存檔：未登入'
    : cloud.booting ? '☁ 同步中…'
    : cloud.banned ? '⛔ 帳號已停權'
    : cloud.status === 'other_device' ? '☁ 已在其他裝置登入（未同步）'
    : `☁ ${c.username}｜${cloudTimeText(c.lastSyncAt)}${c.trust === 'flagged' ? '｜⚠ 已標記' : ''}`;
  document.querySelectorAll('.cloud-status').forEach(e => { e.textContent = text; });
}

function cloudOnUnload() {
  if (window.__cloudReloading) return;
  cloudUpload({ keepalive: true, reason: 'unload' });
}
(function cloudStart() {
  if (!CLOUD_HAS_DOM || location.protocol === 'file:') return;   // 測試治具／本機直接開檔案時不同步
  const conf0 = cloudConf();
  if (conf0 && typeof conf0.clockOffset === 'number' && typeof setGameClockOffset === 'function') setGameClockOffset(conf0.clockOffset);
  window.addEventListener('load', () => { cloudBootPromise = cloudBoot(); });
  // 進角色前要先過雲端檢查
  if (typeof continueGame === 'function') {
    const orig = continueGame;
    continueGame = async function () {
      if (!await cloudGate()) return;
      return orig.apply(this, arguments);
    };
  }
  setInterval(() => { if (cloudInGame()) cloudUpload({ reason: 'interval' }); }, CLOUD_SYNC_MS);
  setInterval(cloudWatchdog, CLOUD_RETRY_MS);
  // 切回分頁的檢查由 ui.js 呼叫 cloudBeforeResume（要在結算前問）；這裡只管切走時上傳
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') cloudUpload({ keepalive: true, reason: 'hidden' });
  });
  window.addEventListener('beforeunload', cloudOnUnload);
})();
