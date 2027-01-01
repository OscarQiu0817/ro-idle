/* 線上人數（使用者 2026-12-27）：登入雲端帳號、開著遊戲就算線上，不用進聊天室；同帳號只算 1 人（伺服器 src/online-count.ts）。
   離線遊玩（沒登入）不連線、不計入、不顯示。跟聊天室是兩條連線，聊天室斷了人數照常。
   切到背景也不主動斷：還開著網頁就算在線；手機把分頁凍住時，伺服器約 2～4 分鐘後扣掉，切回來自動補連。 */
const ONLINE_PING_MS = 50000;
const ONLINE_PONG_MS = 10000;
const ONLINE_RETRY_MAX_MS = 5 * 60 * 1000;
const onlineCount = { ws: null, token: null, n: null, retry: 0, timer: null };

function onlineCountRender() {
  const el = document.getElementById('hud-world-online');
  if (!el) return;
  const show = onlineCount.n > 0;
  el.hidden = !show;
  el.textContent = show ? `線上 ${onlineCount.n} 人` : '';
  el.dataset.status = show ? 'connected' : '';
}
function onlineCountSet(n) { onlineCount.n = n; onlineCountRender(); }
// 登入、登出、換帳號、改密碼時呼叫（cloudSetConf）；憑證沒變就不動
function onlineCountSync() {
  if (typeof WebSocket === 'undefined' || typeof location === 'undefined' || location.protocol === 'file:') return;
  const token = (cloudConf() || {}).token || null;
  if (token === onlineCount.token) return;
  onlineCount.token = token;
  onlineCount.retry = 0;
  const old = onlineCount.ws;
  onlineCount.ws = null;
  if (old) old.close(1000);
  onlineCountSet(null);
  onlineCountConnect();
}
// 停機畫面出現時呼叫（js/maintenance.js）：不再算線上
function onlineCountStop() {
  clearTimeout(onlineCount.timer);
  const ws = onlineCount.ws;
  onlineCount.ws = null;
  if (ws) ws.close(1000);
  onlineCountSet(null);
}
function onlineCountConnect() {
  clearTimeout(onlineCount.timer);
  if (!onlineCount.token || onlineCount.ws || cloud.maint) return;   // 停機中不連，開放後網頁會重新整理
  // 憑證放子協定，不放網址（網址會留在紀錄裡）
  const ws = new WebSocket(CLOUD_BASE.replace(/^http/, 'ws') + '/online', ['online', onlineCount.token]);
  onlineCount.ws = ws;
  let ping = null, pong = null;
  ws.onopen = () => {
    ping = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send('ping');
      clearTimeout(pong);
      pong = setTimeout(() => ws.close(), ONLINE_PONG_MS);
    }, ONLINE_PING_MS);
  };
  ws.onmessage = ev => {
    if (ev.data === 'pong') { clearTimeout(pong); return; }
    const d = JSON.parse(ev.data);
    if (d.type === 'presence') { onlineCount.retry = 0; onlineCountSet(d.online); }
  };
  ws.onclose = () => {
    clearInterval(ping); clearTimeout(pong);
    if (onlineCount.ws !== ws) return;   // 已經換掉的舊連線
    onlineCount.ws = null;
    onlineCountSet(null);
    // 每次加倍、最多 5 分鐘，加一點亂數避免伺服器恢復時大家同時湧入
    const wait = Math.min(ONLINE_RETRY_MAX_MS, 5000 * 2 ** onlineCount.retry++);
    onlineCount.timer = setTimeout(onlineCountConnect, wait * (0.75 + Math.random() * 0.5));
  };
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && onlineCount.token && !onlineCount.ws) { onlineCount.retry = 0; onlineCountConnect(); }
  });
}
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('load', onlineCountSync);
  window.addEventListener('storage', onlineCountSync);   // 在別的分頁登入／登出
}
