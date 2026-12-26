/* 公告（廣播）系統（使用者 2026-11-21）：比照 RO 的全服廣播，畫面上方跑一條黃字，同時寫進戰鬥訊息。
   用途：攻城易主（「XX城被 XX 公會佔領了」）、攻城結算、精煉 +9 以上成功（自己和假人都會）。
   broadcast() 引擎端呼叫；畫面由 ui.js 的 showBroadcast() 接手（測試環境沒有 ui.js，只寫訊息）。
   聊天室：只寫進「單機模擬」視窗（pushLocalChat）；連上真的聊天室時不混進去（使用者 2026-11-21）。
   玩家自己的精煉成功是真的全服公告（使用者 2026-12-26）：伺服器查過雲端存檔後，傳給所有在聊天室的人，不留紀錄；爆裝只有假人會公告。
   state.broadcastOff＝true 時不跑畫面上的跑馬燈（訊息照寫）。
   這個檔案在 fake_players.js 之後載入。 */
const BROADCAST_REFINE_MIN = 9;    // 精煉到 +9 以上才廣播（伺服器 LIMITS.REFINE_ANNOUNCE_MIN 要一致）
const BROADCAST_BREAK_MIN = 7;     // 爆掉的裝備原本 +7 以上才廣播
const BROADCAST_KEEP = 30;
const _broadcastLog = [];          // 最近的公告（測試、公告紀錄用）

function broadcast(text, kind) {
  if (!text) return;
  _broadcastLog.push({ text, kind: kind || 'info', at: gameNow() });
  if (_broadcastLog.length > BROADCAST_KEEP) _broadcastLog.shift();
  logMsg(`📢 ${text}`);
  // pushLocalChat 自己會判斷：連上聊天室就不顯示模擬訊息
  if (typeof window !== 'undefined' && typeof window.pushLocalChat === 'function') window.pushLocalChat('📢 公告', text);
  if (typeof showBroadcast === 'function' && !(state && state.broadcastOff)) showBroadcast(text, kind || 'info');
}
function recentBroadcasts() { return _broadcastLog.slice(); }

/* 玩家自己精煉成功（engine.js 的精煉）：在聊天室裡就等伺服器傳回來才顯示，不然會跳兩次；送不出去就只在自己畫面公告 */
async function announceMyRefine(slotKey, itemName, lv) {
  if (lv < BROADCAST_REFINE_MIN) return;
  const who = state.name || '冒險者';
  const online = typeof window !== 'undefined' && window._worldChat && window._worldChat.status === 'connected';
  if (!online) broadcastRefine(who, itemName, lv);
  const sent = typeof cloudAnnounceRefine === 'function' && await cloudAnnounceRefine(slotKey);
  if (online && !sent) broadcastRefine(who, itemName, lv);
}
// 伺服器傳來的全服公告（chat/game-world-chat.js）
function onServerAnnounce(a) {
  if (a.kind === 'refine' && a.item && ITEMS[a.item.item]) broadcastRefine(a.playerName, ITEMS[a.item.item].name, a.item.refine);
}

/* +9 以上廣播 */
function broadcastRefine(who, itemName, lv) {
  if (lv < BROADCAST_REFINE_MIN) return;
  broadcast(`恭喜 ${who} 成功將 ${itemName} 精煉到 +${lv}！`, 'refine');
}

/* 假人精煉爆裝：lv 是爆掉前的精煉度 */
function broadcastRefineBreak(who, itemName, lv) {
  if (lv < BROADCAST_BREAK_MIN) return;
  broadcast(`${who} 的 +${lv} ${itemName} 精煉失敗，爆掉了……`, 'break');
}

/* 假人精煉公告（四成是爆裝）：武器挑主城商店賣的，+9 最常見、越高越少 */
function fakeRefineBroadcast(r) {
  r = r || Math.random;
  if (typeof FAKE_NAMES === 'undefined' || typeof NPC_SHOPS === 'undefined') return false;
  const shop = (NPC_SHOPS.hub_weapon || {}).items || [];
  const list = shop.filter(id => ITEMS[id] && ITEMS[id].type === 'weapon');
  if (!list.length) return false;
  if (r() >= 0.6) {
    broadcastRefineBreak(fakePick(FAKE_NAMES, r), ITEMS[fakePick(list, r)].name, 7 + Math.floor(r() * 4));
    return true;
  }
  const roll = r();
  const lv = roll < 0.4 ? 9 : roll < 0.7 ? 10 : roll < 0.87 ? 11 : roll < 0.95 ? 12 : roll < 0.99 ? 13 : 14;
  broadcastRefine(fakePick(FAKE_NAMES, r), ITEMS[fakePick(list, r)].name, lv);
  return true;
}
