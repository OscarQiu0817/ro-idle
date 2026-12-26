// 世界頻道：掛在戰鬥訊息欄「世界」分頁，協議見 client/world-chat.js
import { createWorldChat } from './client/world-chat.js';

// 本機（localhost／127.0.0.1）連本機的 wrangler dev，Turnstile 用官方測試金鑰（跟 js/cloud_save.js 一樣）
const WORLD_CHAT_LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
const WORLD_CHAT_BASE = WORLD_CHAT_LOCAL ? 'http://localhost:8787' : 'https://world-chat.oq-ro-idle.workers.dev';
const TURNSTILE_SITE_KEY = WORLD_CHAT_LOCAL ? '1x00000000000000000000AA' : '0x4AAAAAAFqwdmZg7-wjGQnZ';
const LOG_BOTTOM_SLACK = 24;

const STATUS_TEXT = {
  idle: '未進入',
  connecting: '連線中…',
  connected: '已連線',
  reconnecting: '重新連線中…',
  paused: '背景暫停',
  stopped: '已中斷',
  'closed-today': '今日已關閉',
};

function phaseOverlayText(st, hint) {
  if (hint) return hint;
  return STATUS_TEXT[st] || st || '';
}

function isChatPending(st) {
  return st === 'connecting' || st === 'reconnecting' || st === 'paused' || st === 'closed-today';
}

// 有登入雲端帳號才能進聊天室
function chatLoggedIn() {
  return typeof cloudConf === 'function' && !!(cloudConf() && cloudConf().token);
}

function getPlayerName() {
  if (typeof state !== 'undefined' && state && state.name) return state.name;
  return '冒險者';
}

function chatIdentityStore() {
  return {
    load() {
      try {
        if (typeof state !== 'undefined' && state && state.chatIdentity) return state.chatIdentity;
        return localStorage.getItem('worldchat.identity');
      } catch {
        return null;
      }
    },
    save(value) {
      try {
        if (typeof state !== 'undefined' && state) {
          if (value) state.chatIdentity = value;
          else delete state.chatIdentity;
          if (typeof saveGameThrottled === 'function') saveGameThrottled();
        }
        if (value) localStorage.setItem('worldchat.identity', value);
        else localStorage.removeItem('worldchat.identity');
      } catch { /* ignore */ }
    },
  };
}

function formatChatTime(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderChatLine(m) {
  const row = document.createElement('div');
  row.className = 'log-line world-chat-line';

  const prefix = document.createElement('span');
  prefix.className = 'world-chat-time';
  prefix.textContent = `[${formatChatTime(m.timestamp)}] `;

  const name = document.createElement('span');
  name.className = 'world-chat-name';
  name.textContent = m.announce ? '📢 公告' : m.playerName;   // 全服公告（精煉 +9 以上）
  if (m.playerId) name.title = `#${m.playerId.slice(0, 4).toUpperCase()}`;

  const body = document.createElement('span');
  body.className = 'world-chat-text';
  body.textContent = `：${m.message}`;

  /* 裝備分享（T21）：內容是 server 從雲端存檔讀的；名稱用自己的道具資料查，點了看詳細 */
  if (m.announce) {
    if (typeof window.sharedItemLabel === 'function') body.textContent = `：恭喜 ${m.playerName} 精煉成功 ${window.sharedItemLabel(m.item)}`;   // 公告只有文字，不能點（使用者 2026-12-26）
  } else if (m.item && typeof window.sharedItemLabel === 'function') {
    body.textContent = '：分享了 ';
    const link = document.createElement('a');
    link.href = '#';
    link.className = 'world-chat-item';
    link.textContent = window.sharedItemLabel(m.item);
    link.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); window.showSharedItem(m.item, link); });
    body.append(link);
  }

  row.append(prefix, name, body);
  return row;
}

function updateHudWorldOnline(chat) {
  const el = document.getElementById('hud-world-online');
  if (!el) return;
  const st = chat.status;
  if (st === 'connected' && chat.online != null) {
    el.hidden = false;
    el.textContent = `線上 ${chat.online} 人`;
    el.dataset.status = 'connected';
    return;
  }
  if (st === 'connecting' || st === 'reconnecting' || st === 'paused') {
    el.hidden = false;
    el.textContent = STATUS_TEXT[st] || st;
    el.dataset.status = st;
    return;
  }
  el.hidden = true;
  el.textContent = '';
  el.dataset.status = '';
}

function mountWorldChatLog(root, chat) {
  let msgStuck = true;
  let lastMessages = [];

  let seenAt = 0;   // 畫到哪個時間的訊息
  const shown = () => isOnline() ? lastMessages : localMsgs;
  const syncPauseBar = () => {
    const bar = document.getElementById('log-paused-world');
    if (!bar) return;
    bar.classList.toggle('hidden', msgStuck !== false);
    if (msgStuck === false && typeof logPauseText === 'function') bar.textContent = logPauseText(shown().filter(m => m.timestamp > seenAt).length);
  };

  /* 單機模擬（T63，使用者 2026-11-19）：沒連上聊天室時，這裡顯示假人冒險者的喊話（js/fake_players.js 呼叫 pushLocalChat）。
     連上之後只顯示伺服器的真訊息，模擬的不混進去 */
  const localMsgs = [];
  const isOnline = () => chat.status === 'connected';

  const paintMessages = (messages, scrollBottom) => {
    lastMessages = messages;
    const list = root.querySelector('.world-chat-msg-list');
    const scroller = root.querySelector('.world-chat-msgs');
    if (!list || !scroller) return;
    seenAt = shown().reduce((a, m) => Math.max(a, m.timestamp), 0);
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= LOG_BOTTOM_SLACK;
    if (isOnline()) list.replaceChildren(...messages.map(renderChatLine));
    else {
      const head = document.createElement('div');
      head.className = 'log-line world-chat-local-head';
      head.textContent = '（單機模擬：還沒進入聊天室）';
      list.replaceChildren(head, ...localMsgs.map(renderChatLine));
    }
    root.classList.toggle('world-chat-local', !isOnline());
    if (scrollBottom && (msgStuck !== false || nearBottom)) scroller.scrollTop = scroller.scrollHeight;
  };
  window.pushLocalChat = (name, text) => {
    localMsgs.push({ timestamp: Date.now(), playerName: name, message: text });
    if (localMsgs.length > 80) localMsgs.shift();
    if (isOnline()) return;
    if (msgStuck !== false) paintMessages(lastMessages, true);
    else syncPauseBar();
  };

  root.innerHTML = `
    <div class="world-chat-msgs-wrap">
      <div class="world-chat-msgs log-pane-body">
        <div class="world-chat-msg-list"></div>
      </div>
      <div class="world-chat-join-overlay" hidden>
        <button type="button" class="btn-small world-chat-join">進入聊天室</button>
        <p class="world-chat-phase-status" hidden></p>
      </div>
    </div>
    <div class="world-chat-turnstile"></div>
    <div class="world-chat-notice log-line" hidden></div>
    <form class="world-chat-form chat-input-row" hidden>
      <input type="text" class="world-chat-input" maxlength="200" placeholder="輸入訊息…" autocomplete="off">
      <button type="submit" class="btn-small">送出</button>
      <button type="button" class="btn-small ghost world-chat-leave" title="離開聊天室">退出</button>
    </form>
  `;

  const pauseBar = document.getElementById('log-paused-world');
  if (pauseBar) root.querySelector('.world-chat-msgs-wrap').append(pauseBar);   // 放進訊息區，才不會蓋到輸入列

  const scroller = root.querySelector('.world-chat-msgs');
  const joinOverlay = root.querySelector('.world-chat-join-overlay');
  const joinBtn = root.querySelector('.world-chat-join');
  const phaseStatusEl = root.querySelector('.world-chat-phase-status');
  const noticeEl = root.querySelector('.world-chat-notice');
  const form = root.querySelector('.world-chat-form');
  const input = root.querySelector('.world-chat-input');

  let phaseHint = '';

  chat.turnstileContainer = root.querySelector('.world-chat-turnstile');

  scroller.addEventListener('scroll', () => {
    const atBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= LOG_BOTTOM_SLACK;
    const back = atBottom && msgStuck === false;
    msgStuck = atBottom;
    syncPauseBar();
    if (back) paintMessages(lastMessages, true);   // 自己捲回底：補上暫停時的新訊息
  }, { passive: true });

  joinBtn.onclick = () => {
    // 沒登入雲端帳號不能進（使用者 2026-12-21：無痕視窗也進得來）
    if (!chatLoggedIn()) {
      noticeEl.textContent = '要先登入雲端帳號才能進入聊天室。';
      noticeEl.hidden = false;
      if (typeof openCloudModal === 'function') openCloudModal();
      return;
    }
    noticeEl.hidden = true;
    phaseHint = '';
    chat.start(getPlayerName());
    syncPhaseOverlay(chat.status);
  };

  root.querySelector('.world-chat-leave').onclick = () => { chat.stop(); syncPhaseOverlay(chat.status); };

  form.onsubmit = (e) => {
    e.preventDefault();
    if (!chat.send(input.value)) return;
    input.value = '';
    if (msgStuck === false) window.resumeWorldChatLog();   // 自己說了話就回到最新
  };

  chat.on('messages', (messages) => {
    if (msgStuck === false) {
      lastMessages = messages;
      syncPauseBar();
      return;
    }
    paintMessages(messages, true);
  });

  const syncPhaseOverlay = (st) => {
    const connected = st === 'connected';
    const showJoin = st === 'idle' || st === 'stopped';
    const pending = isChatPending(st);

    form.hidden = !connected;

    if (connected) {
      joinOverlay.hidden = true;
      joinBtn.hidden = true;
      phaseStatusEl.hidden = true;
      return;
    }

    if (showJoin) {
      joinOverlay.hidden = false;
      joinBtn.hidden = false;
      phaseStatusEl.hidden = true;
      phaseStatusEl.textContent = '';
      phaseStatusEl.dataset.status = '';
      return;
    }

    joinOverlay.hidden = false;
    joinBtn.hidden = true;
    const msg = phaseOverlayText(st, phaseHint);
    phaseStatusEl.textContent = msg;
    phaseStatusEl.dataset.status = pending ? st : '';
    phaseStatusEl.hidden = !msg;
  };

  chat.on('status', (st) => {
    if (st === 'connected' || st === 'idle') phaseHint = '';
    syncPhaseOverlay(st);
    paintMessages(lastMessages.length ? lastMessages : (chat.messages || []), true);   // 換成真訊息／單機模擬
    updateHudWorldOnline(chat);
  });

  chat.on('presence', () => updateHudWorldOnline(chat));

  chat.on('notice', ({ text }) => {
    noticeEl.textContent = text;
    noticeEl.hidden = false;
    clearTimeout(noticeEl._timer);
    noticeEl._timer = setTimeout(() => { noticeEl.hidden = true; }, 6000);
    if (chat.status !== 'connected' && chat.status !== 'idle') {
      phaseHint = text;
      syncPhaseOverlay(chat.status);
    }
  });

  syncPhaseOverlay(chat.status);
  updateHudWorldOnline(chat);
  paintMessages([], false);

  window._worldChatOnTabShown = () => {};

  window.resumeWorldChatLog = () => {
    msgStuck = true;
    syncPauseBar();
    paintMessages(lastMessages.length ? lastMessages : chat.messages, true);
  };
}

/** 換存檔欄或更名後：若仍在聊天中，用目前 state 重連（仍只會有一條 WebSocket） */
export function syncWorldChatPlayer() {
  const chat = window._worldChat;
  if (!chat) return;
  const st = chat.status;
  if (st === 'idle' || st === 'stopped') return;
  if (!chatLoggedIn()) { chat.stop(); return; }   // 登出了：離開聊天室
  chat.start(getPlayerName());
}

export function initWorldChatLog() {
  const root = document.getElementById('world-chat-root');
  if (!root || location.protocol === 'file:') return;

  const chat = createWorldChat({
    baseUrl: WORLD_CHAT_BASE,
    turnstileSiteKey: TURNSTILE_SITE_KEY,
    identityStore: chatIdentityStore(),
    accountToken: () => (typeof cloudConf === 'function' && cloudConf() ? cloudConf().token : null),
  });
  mountWorldChatLog(root, chat);
  window._worldChat = chat;
  // 主城真人假人：連上就把目前角色的外觀送出去（js/fake_players.js）
  chat.on('welcome', () => { if (typeof window.hubSendLook === 'function') window.hubSendLook(); });
  chat.on('announce', (a) => { if (typeof window.onServerAnnounce === 'function') window.onServerAnnounce(a); });   // js/announce.js
  window.syncWorldChatPlayer = syncWorldChatPlayer;
}
