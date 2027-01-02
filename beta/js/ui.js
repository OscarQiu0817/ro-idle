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
   RO 放置世界 — 畫面渲染
   ============================================================ */

let creationAlloc = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 };
// 創角自由點數：比照官方，六項各 1 點起，另有 24 點可分（剛好能把三項點到 9）
const CREATE_FREE_POINTS = 24;
let creationBudget = CREATE_FREE_POINTS;
let selectedGender = 'male';
let createHair = { style: 1, color: 0 };   // 創角選的髮型／髮色（使用者 2026-11-17：比照 RO 創角視窗）
let activeTab = 'map';

/* ---------------- 初始畫面切換 ---------------- */
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(el => el.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

let slotPage = 0;
const SLOTS_PER_PAGE = 3;

function initApp() {
  installTabLock();
  renderCreationStats();
  bindSearchComposition();
  renderDisclaimers();          // 免責聲明（#118）：四個位置一次填好
  showScreen('screen-title');
  showTitleMenu();
  // 瀏覽器要使用者先互動才能出聲：標題畫面第一次點擊時開始播標題音樂
  document.addEventListener('pointerdown', ensureTitleMusic, { once: true });
  resumeAfterUpdate();
}
/* 後開的分頁寫一筆鎖，先開的分頁收到 storage 事件就停手。
   同一個分頁自己寫入不會觸發 storage，所以後開的那個留著。 */
function installTabLock() {
  const KEY = 'ro_idle_tab_lock_v1';
  const myId = Date.now().toString(36) + Math.random().toString(36).slice(2);
  const write = () => {
    if (typeof tabSessionBlocked === 'function' && tabSessionBlocked()) return;
    try { localStorage.setItem(KEY, myId + '|' + Date.now()); } catch (e) { /* 沒有存檔空間就算了 */ }
  };
  window.addEventListener('storage', e => {
    if (e.key !== KEY || !e.newValue) return;
    if (String(e.newValue).split('|')[0] !== myId) showTabBlocked();
  });
  write();
  setInterval(write, 2000);
}
function showTabBlocked() {
  if (typeof setTabSessionBlocked === 'function') setTabSessionBlocked(true);
  try { stopLoop(); } catch (e) { /* 還沒進場 */ }
  try { stopMusic(); } catch (e) { /* 同上 */ }
  const el = document.getElementById('tab-lock-modal');
  if (el) el.classList.remove('hidden');
}

/* ---------------- 免責聲明（#118）----------------
   文字全部來自 js/about.js，這裡只負責放到畫面上的三個位置：
   標題畫面、創角畫面、「關於本作」視窗（漢堡選單）。

   在 DOMContentLoaded 時填一次就好——內容是固定的，不必每個 tick 重畫。
------------------------------------------------- */
function renderDisclaimers() {
  const lines = document.getElementById('title-disclaimer-lines');
  if (lines) {
    lines.innerHTML = DISCLAIMER_LINES.map(t => `<div>${t}</div>`).join('')
      + `<div class="disclaimer-license">📄 ${LICENSE_NAME}　${creditLinkHtml()}</div>`;
  }

  const create = document.getElementById('create-disclaimer');
  if (create) create.textContent = DISCLAIMER_SHORT;
}

/* 鳴謝的連結。開新分頁並加上 noopener——這是外部網站 */
function creditLinkHtml() {
  return `${CREDIT_TITLE}：<a href="${CREDIT_URL}" target="_blank" rel="noopener noreferrer">秋玥[shifine]</a>`;
}

function openAboutModal() {
  const body = document.getElementById('about-modal-body');
  if (body) {
    body.innerHTML = `
      <div class="disclaimer-badge">💚 完全免費　🚫 禁止販售　🕹️ 純為懷舊</div>
      <div class="about-lines">${DISCLAIMER_LINES.map(t => `<p>${t}</p>`).join('')}</div>
      <div class="about-sec">
        <h4>📄 授權條款　${LICENSE_NAME}</h4>
        <p>${LICENSE_NOTE}</p>
        <p><a href="${LICENSE_URL}" target="_blank" rel="noopener noreferrer">閱讀完整授權條款</a></p>
      </div>
      ${legalSectionsHtml()}
      <div class="about-sec">
        <h4>🙏 ${CREDIT_TITLE}</h4>
        ${CREDIT_LINES.map(t => `<p>${t}</p>`).join('')}
        <p><a href="${CREDIT_URL}" target="_blank" rel="noopener noreferrer">秋玥[shifine] 的原作討論串</a></p>
      </div>
      <p class="about-home">${PROJECT_HOME_NOTE}</p>`;
  }
  const m = document.getElementById('about-modal');
  if (m) m.classList.remove('hidden');
}
function closeAboutModal() {
  const m = document.getElementById('about-modal');
  if (m) m.classList.add('hidden');
}

/* 三段法律聲明。關於視窗與首次確認視窗共用 */
function legalSectionsHtml() {
  return `<div class="about-sec legal-sec">
    <h4>⚖️ 法律免責與著作權聲明</h4>
    <ol class="legal-list">
      ${LEGAL_SECTIONS.map(sec =>
        `<li><b>${sec.title}</b>${sec.body.map(t => `<p>${t}</p>`).join('')}</li>`).join('')}
    </ol>
  </div>`;
}

/* 首次開啟的一次性確認（#121）2026-11-14 拿掉（使用者）；聲明仍在「關於」視窗 */

/* 注音／中文輸入法送出時補一次重畫。

   **不能寫成 `oncompositionend="..."` 的 inline 屬性**——HTML 規格的
   event handler content attribute 清單裡沒有 composition 那組，瀏覽器不會建立
   對應的 handler，屬性寫了完全沒作用（第一版就是這樣，屬性在、事件不觸發）。
   輸入框每次重畫都會換成新元素，所以掛在 document 上做委派，只綁一次。 */
const SEARCH_INPUT_HANDLERS = {
  'codex-search': v => onCodexSearch(v),
  'inv-search': v => onInvSearch(v),
  'wh-search': v => onWhSearch(v),
};
function bindSearchComposition() {
  document.addEventListener('compositionend', ev => {
    const t = ev.target;
    const fn = t && t.id ? SEARCH_INPUT_HANDLERS[t.id] : null;
    if (fn) fn(t.value);
  });
}

function playTitleMusic() {
  bgmToken++;
  const myToken = bgmToken;
  stopMusic();
  const muted = state && state.muted;
  if (muted) return;
  const vol = (state && state.bgmVolume != null) ? state.bgmVolume : 0.5;
  const audio = new Audio();
  audio.loop = true;
  audio.volume = vol;
  audio.addEventListener('canplaythrough', () => {
    if (bgmToken !== myToken) return;
    bgmAudio = audio;
    audio.play().catch(() => {});
  }, { once: true });
  audio.src = 'music/maps/0000.mp3';
  audio.load();
}

/* 標題畫面（使用者 2026-11-09）：一打開就是登入；已登入雲端或選過「只存在這台」就直接到角色選單 */
const TITLE_LOCAL_ONLY_KEY = 'ro_idle_local_only';
function titleLocalOnly() {
  try { return localStorage.getItem(TITLE_LOCAL_ONLY_KEY) === '1'; } catch (e) { return false; }
}
function showTitleMenu() {
  const noCloud = typeof cloudConf !== 'function';
  if (noCloud || cloudConf() || (titleLocalOnly() && !cloudOwner()) || maintParked() || (maintSkipped() && !cloudOwner())) showSlotSelect();
  else showTitleLogin();
  if (!noCloud) maintAsk();   // js/maintenance.js
}
function showTitleLogin() {
  document.getElementById('slot-select').classList.add('hidden');
  document.getElementById('title-login').classList.remove('hidden');
  if (typeof cloud !== 'undefined') cloud.view = null;
  if (typeof renderCloudModal === 'function') renderCloudModal();
}
function titleLoginVisible() {
  const el = document.getElementById('title-login');
  const scr = document.getElementById('screen-title');
  return !!el && !el.classList.contains('hidden') && !!scr && scr.classList.contains('active');
}
/* 「不登入，離線遊玩」：先講清楚差別；選過就記住，下次直接進角色選單（之後仍可從選單下方的雲端按鈕登入） */
async function titleSkipLogin() {
  const own = cloudOwner();
  if (!await uiConfirm('不登入的話：\n1. 進度只存在這台，沒辦法在不同裝置之間同步。\n2. 之後登入雲端帳號要從頭練起，現在的角色、裝備和倉庫都不會帶過去。'
    + (own ? `\n\n⚠ 帳號「${own.u}」還沒上傳的進度會從這台移除。` : ''), { title: '確定要離線遊玩嗎？', ok: '離線遊玩', cancel: '回去登入' })) return;
  if (own) { state = null; cloudRestoreOffline(); }
  try { localStorage.setItem(TITLE_LOCAL_ONLY_KEY, '1'); } catch (e) { /* 存不了就每次問 */ }
  showSlotSelect();
}
function ensureTitleMusic() {
  const scr = document.getElementById('screen-title');
  if (!scr || !scr.classList.contains('active')) {
    // 更新後自動進角色：還沒點過畫面，地圖音樂播不出來，第一次點擊時補播
    if (state && (!bgmAudio || bgmAudio.paused)) playMapMusic();
    return;
  }
  if (bgmAudio && !bgmAudio.paused && /0000\.mp3$/.test(bgmAudio.src)) return;
  playTitleMusic();
}

let csSel = null;   // 角色選單目前選中的欄位
function showSlotSelect() {
  document.getElementById('title-login').classList.add('hidden');
  document.getElementById('title-login-body').innerHTML = '';   // 雲端彈窗也有同一組 id，隱藏的這份要清掉
  document.getElementById('slot-select').classList.remove('hidden');
  const left = compactSlots();
  if (left) showToast(`⚠️ 角色格改成 ${MAX_SLOTS} 格，還有 ${left} 個舊角色放不下（留在本機、不會上傳雲端）。刪掉角色空出位子後會自動搬回來。`);
  // 預設選最近玩的角色，並翻到它那一頁
  let best = null, bestAt = -1;
  for (let i = 0; i < MAX_SLOTS; i++) {
    const s = readSlotSummary(i);
    if (s && !s.broken && (s.lastActiveAt || 0) > bestAt) { best = i; bestAt = s.lastActiveAt || 0; }
  }
  csSel = best != null ? best : 0;
  slotPage = Math.floor(csSel / SLOTS_PER_PAGE);
  renderSlotList();
}

function backToTitle() {
  saveGame();
  if (typeof cloudUpload === 'function') cloudUpload({ reason: 'title' });   // 回標題時同步一次
  leaveGame();   // 停迴圈，之後不再寫這個角色的存檔（engine.js）
  stopAnim();
  if (animCanvas) animCanvas.style.display = 'none';
  const img = document.getElementById('player-img');
  if (img) img.style.display = '';
  if (typeof StrPlayer !== 'undefined') StrPlayer.stopAll();
  document.querySelectorAll('.skill-hit-fx').forEach(el => { el.style.display = 'none'; });   // 時間到會自己移除
  showScreen('screen-title');
  showTitleMenu();
  playTitleMusic();
}

/* 讀欄位存檔（壞檔回 { broken: true }，空欄位回 null） */
function readSlotSummary(i) {
  const raw = localStorage.getItem(getSlotKey(i));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return { broken: true }; }
}
function relTimeText(t) {
  if (!t) return '—';
  const sec = Math.max(0, (gameNow() - t) / 1000);
  const rel = sec < 60 ? '剛剛' : sec < 3600 ? `${Math.floor(sec / 60)} 分鐘前`
    : sec < 86400 ? `${Math.floor(sec / 3600)} 小時前` : `${Math.floor(sec / 86400)} 天前`;
  const d = new Date(t);
  const pad = n => String(n).padStart(2, '0');
  return `${rel}<small>${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}</small>`;
}
const csEsc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function renderSlotList() {
  const list = document.getElementById('slot-list');
  const pagination = document.getElementById('slot-pagination');
  if (!list) return;
  checkGameUpdate();
  syncPatchNotesDot();
  const start = slotPage * SLOTS_PER_PAGE;
  const end = Math.min(start + SLOTS_PER_PAGE, MAX_SLOTS);
  if (csSel == null || csSel < start || csSel >= end) csSel = start;
  let html = '';
  for (let i = start; i < end; i++) {
    const s = readSlotSummary(i);
    const sel = i === csSel ? ' sel' : '';
    if (!s) {
      html += `<div class="cs-card empty${sel}" onclick="csPick(${i})" ondblclick="selectSlot(${i})">
        <div class="cs-doll cs-plus">＋</div><div class="cs-name">空欄位</div><div class="cs-sub">欄位 ${i + 1}</div></div>`;
    } else if (s.broken) {
      html += `<div class="cs-card broken${sel}" onclick="csPick(${i})">
        <div class="cs-doll cs-plus">？</div><div class="cs-name">損壞的存檔</div><div class="cs-sub">欄位 ${i + 1}</div></div>`;
    } else {
      const job = JOB_TREE[s.jobId] || { name: '???' };
      html += `<div class="cs-card${sel}" onclick="csPick(${i})" ondblclick="selectSlot(${i})">
        <div class="cs-doll"><canvas data-slot="${i}"></canvas></div>
        <div class="cs-name">${csEsc(s.name || '無名')}</div>
        <div class="cs-sub">Lv ${s.baseLevel || 1}・${csEsc(job.name)}</div></div>`;
    }
  }
  list.innerHTML = html;
  renderSlotPagination(pagination);
  try { renderSlotInfo(); } catch (e) { console.error('選角資訊欄', csSel, e); }
  /* 紙娃娃最後畫、每張各自擋錯（玩家回報 2026-12-22：手機上某個角色的紙娃娃出錯，
     後面的資訊欄、頁碼都沒更新——資訊欄空白，或頁碼、資訊停在上一頁、卡片卻是這一頁） */
  list.querySelectorAll('canvas[data-slot]').forEach(c => {
    const paint = () => {
      try {
        const s = readSlotSummary(+c.dataset.slot);
        const parts = s && !s.broken && typeof paperdollLookParts === 'function' ? paperdollLookParts(s) : null;
        paintDollStill(c, parts, paint);
      } catch (e) { console.error('選角紙娃娃', c.dataset.slot, e); }
    };
    paint();
  });
}
function renderSlotPagination(pagination) {
  if (!pagination) return;
  const totalPages = Math.ceil(MAX_SLOTS / SLOTS_PER_PAGE);
  let pagHtml = `<button class="btn-small" onclick="if(slotPage>0){slotPage--;csSel=null;renderSlotList();}" ${slotPage===0?'disabled':''}>◀</button>`;
  for (let p = 0; p < totalPages; p++) {
    pagHtml += `<button class="btn-small ${p===slotPage?'active':''}" onclick="slotPage=${p};csSel=null;renderSlotList();">${p + 1}</button>`;
  }
  pagHtml += `<button class="btn-small" onclick="if(slotPage<${totalPages - 1}){slotPage++;csSel=null;renderSlotList();}" ${slotPage>=totalPages-1?'disabled':''}>▶</button>`;
  pagination.innerHTML = pagHtml;
}
function csPick(i) {
  if (csSel === i) return;
  csSel = i;
  document.querySelectorAll('#slot-list .cs-card').forEach((el, k) => el.classList.toggle('sel', slotPage * SLOTS_PER_PAGE + k === i));
  renderSlotInfo();
}
/* 下方資訊欄：比照 RO 選角畫面（名稱、職業、等級、所在地圖、上次上線、六項素質） */
function renderSlotInfo() {
  const el = document.getElementById('cs-info');
  if (!el) return;
  const i = csSel;
  const s = readSlotSummary(i);
  const io = `<button class="btn-small ghost" onclick="exportSlotSave(${i})" title="把這個存檔匯出成 JSON 檔">匯出</button>
    <button class="btn-small ghost" onclick="importSlotFile(${i})" title="從 JSON 檔匯入到這個欄位（會覆蓋）">匯入</button>`;
  if (!s) {
    el.innerHTML = `<div class="cs-empty">欄位 ${i + 1}：空欄位</div>
      <div class="cs-btns"><button class="btn btn-primary" onclick="selectSlot(${i})">建立角色</button>
      <button class="btn-small ghost" onclick="importSlotFile(${i})" title="從 JSON 檔匯入到這個欄位">匯入</button></div>`;
    return;
  }
  if (s.broken) {
    el.innerHTML = `<div class="cs-empty">欄位 ${i + 1}：存檔損壞，無法讀取</div>
      <div class="cs-btns">${io}<button class="btn-small ghost" onclick="deleteSlotConfirm(${i})">刪除</button></div>`;
    return;
  }
  const job = JOB_TREE[s.jobId] || { name: '???' };
  const del = deleteSlotState(s);
  const st = s.stats || {};
  const map = s.mapId && typeof mapNameOf === 'function' ? mapNameOf(s.mapId) : '—';
  const row = (k, v) => `<div class="cs-row"><span>${k}</span><b>${v}</b></div>`;
  el.innerHTML = `<div class="cs-cols">
      <div class="cs-col">
        ${row('名稱', csEsc(s.name || '無名'))}
        ${row('職業', csEsc(job.name))}
        ${row('等級', `Base ${s.baseLevel || 1}／Job ${s.jobLevel || 1}`)}
        ${row('所在地圖', csEsc(map))}
        ${row('上次上線', relTimeText(s.lastActiveAt))}
        ${s.deleteAt ? row('等待刪除', typeof del === 'number' ? `還剩 ${deleteLeftText(del)}` : '可以刪除了') : ''}
      </div>
      <div class="cs-col cs-stats">
        ${['str', 'agi', 'vit', 'int', 'dex', 'luk'].map(k => row(k.toUpperCase(), st[k] || 1)).join('')}
      </div>
    </div>
    <div class="cs-btns">
      ${s.deleteAt ? `<button class="btn btn-primary" onclick="cancelSlotDelete(${i})">取消刪除</button>`
        : `<button class="btn btn-primary" onclick="selectSlot(${i})">▶ 進入遊戲</button>`}
      ${io}<button class="btn-small ghost" ${typeof del === 'number' ? 'disabled' : ''} onclick="deleteSlotConfirm(${i})">刪除</button>
    </div>`;
}

/* 靜態紙娃娃（正面站姿第一格）：角色選單與裝備欄共用。圖層還沒載完時，載完再呼叫 retry */
function paintDollStill(canvas, parts, retry) {
  if (!canvas || !parts || !window.PAPERDOLL) return false;
  let act = 'idle';
  if (!paperdollFrameCount(parts[0], act)) act = 'idle_s';
  const body = paperdollFrame(parts[0], act, 0);
  if (!body) return false;
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  paperdollExpand(parts[0], body, 0, 0, box);
  const layers = [];
  for (let p = 1; p < parts.length; p++) {
    const fr = paperdollFrame(parts[p], act, 0);
    if (!fr) continue;
    const al = paperdollAlign(parts[p], body, fr);
    layers.push([parts[p], fr, al[0], al[1]]);
    paperdollExpand(parts[p], fr, al[0], al[1], box);
  }
  if (!isFinite(box.minX)) return false;
  const pad = 2;
  const minX = Math.floor(box.minX) - pad;
  const minY = Math.floor(box.minY) - pad;
  canvas.width = Math.max(1, Math.ceil(box.maxX) + pad - minX);
  canvas.height = Math.max(1, Math.ceil(box.maxY) + pad - minY);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const ox = -minX, oy = -minY;
  // 披肩服飾畫在身體後面（跟 drawPaperdollFrame 同一條規則）
  const behind = l => l[0].indexOf('robe/') === 0;
  const drawL = layer => { if (!drawPaperdollLayers(ctx, layer[0], layer[1], ox + layer[2], oy + layer[3])) pending = true; };
  let pending = false;
  layers.filter(behind).forEach(drawL);
  if (!drawPaperdollLayers(ctx, parts[0], body, ox, oy)) pending = true;
  layers.filter(l => !behind(l)).forEach(drawL);
  if (pending && retry) {
    parts.forEach(part => {
      const im = paperdollImage(part);
      if (!im || im.complete) return;
      /* 盾牌圖層用到才載：還沒載到時 paperdollImage 回的是假圖，不能掛 load（玩家回報 2026-12-22：
         載入慢時這裡丟錯，選角畫面資訊欄、頁碼沒更新）。改成隔 0.5 秒重畫，最多 20 次 */
      if (im._stub) {
        if ((canvas._stubRetry = (canvas._stubRetry || 0) + 1) <= 20) setTimeout(retry, 500);
        return;
      }
      im.addEventListener('load', retry, { once: true });
    });
  }
  return true;
}

function selectSlot(slot) {
  if ((readSlotSummary(slot) || {}).deleteAt) { showToast('⏳ 這個角色正在等待刪除，要先取消刪除才能進遊戲'); return; }
  currentSlot = slot;
  if (hasSave()) {
    continueGame();
  } else {
    goCreateNew();
  }
}

/* 版本提示（使用者 2026-12-17）：js/version.js 的 GAME_BUILD 是目前跑的版本，
   進選角畫面時跳過快取抓一次網站上的同一個檔比對，網站較新就把更新按鈕變醒目。
   遊戲中每 5 分鐘、切回分頁時也查，有新版就在右上角選單亮紅點、選單第一列出現更新按鈕，更新後才消失（使用者 2026-12-25）。
   按鈕下方固定顯示目前版本（使用者 2026-12-18）：最新加「（最新）」，離線、抓不到就只寫版本 */
const UPDATE_POLL_MS = 5 * 60 * 1000, UPDATE_CHECK_GAP_MS = 60 * 1000;
let _updateCheckedAt = 0, _newBuild = '';   // _newBuild：網站上比較新的版本
async function checkGameUpdate() {
  if (typeof GAME_BUILD === 'undefined' || _newBuild || Date.now() - _updateCheckedAt < UPDATE_CHECK_GAP_MS) return;
  _updateCheckedAt = Date.now();
  const hint = document.getElementById('update-game-hint');
  if (hint) { hint.textContent = `版本 ${GAME_BUILD}`; hint.classList.remove('hidden'); }
  try {
    const r = await fetch('beta/js/version.js?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const m = /GAME_BUILD\s*=\s*'([^']+)'/.exec(await r.text());
    if (!m) return;
    if (!(m[1] > GAME_BUILD)) { if (hint) hint.textContent = `版本 ${GAME_BUILD}（最新）`; return; }
    const btn = document.getElementById('update-game-btn');
    if (btn) { btn.classList.add('update-ready'); btn.textContent = '🔄 有新版本，點此更新'; }
    if (hint) hint.textContent = `目前 ${GAME_BUILD}，最新 ${m[1]}`;
    _newBuild = m[1];
    document.getElementById('btn-menu').classList.add('has-update');
    document.getElementById('btn-menu-update').classList.remove('hidden');
  } catch (e) { /* 抓不到就不提示 */ }
}
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined' || location.protocol === 'file:') return;
  setInterval(checkGameUpdate, UPDATE_POLL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkGameUpdate(); });
})();
// 選單裡的更新：打到一半先問，更新後回到原本的角色
async function menuUpdateGame(btn) {
  const what = updateBlockingActivity();
  if (what && !await uiConfirm(`${what}還沒結束，現在更新會中斷。要現在更新嗎？`)) return;
  forceUpdateGame(btn);
}

/* 更新大綱（使用者 2026-12-18，資料在 js/patch_notes.js）：沒看過的裡面有大改版，進遊戲時自動跳出；
   只有小改版就在選角畫面的版本旁亮紅點。localStorage 記看過的最新一筆；沒有存檔的新玩家直接當成看過 */
const PATCH_SEEN_KEY = 'ro_idle_patch_seen';
function unseenPatchNotes() {
  if (typeof PATCH_NOTES === 'undefined' || !PATCH_NOTES.length) return [];
  try {
    const seen = localStorage.getItem(PATCH_SEEN_KEY);
    if (seen === null && !Array.from({ length: MAX_SLOTS }, (_, i) => localStorage.getItem(getSlotKey(i))).some(Boolean)) {
      markPatchNotesSeen();
      return [];
    }
    return PATCH_NOTES.filter(n => n.id > (seen || ''));
  } catch (e) { return []; }
}
function markPatchNotesSeen() {
  try { localStorage.setItem(PATCH_SEEN_KEY, PATCH_NOTES[0].id); } catch (e) {}
}
function syncPatchNotesDot() {
  const unseen = unseenPatchNotes().length > 0;
  for (const id of ['update-game-hint', 'btn-patch-notes']) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('has-unseen', unseen);
  }
}
function patchNotesHtml(notes) {
  const list = (label, arr) => (arr && arr.length ? `<h5>${label}</h5><ul>${arr.map(t => `<li>${shopEsc(t)}</li>`).join('')}</ul>` : '');
  return notes.map(n => `<section class="patch-note${n.big ? ' big' : ''}">
    <h4>${shopEsc(n.title)}<span>${shopEsc(n.id)}</span></h4>
    ${list('新功能', n.new)}${list('調整', n.change)}${list('修正', n.fix)}</section>`).join('');
}
// 沒看過的放上面，以前的收在下面可展開（使用者 2026-12-19：要看得到每一次更新）；都看過就全部攤開
function openPatchNotes() {
  if (typeof PATCH_NOTES === 'undefined') return;
  const fresh = unseenPatchNotes();
  const older = PATCH_NOTES.slice(fresh.length);
  const body = !fresh.length ? patchNotesHtml(older) : patchNotesHtml(fresh)
    + (older.length ? `<details class="patch-older"><summary>以前的更新（${older.length} 筆）</summary>${patchNotesHtml(older)}</details>` : '');
  closePatchNotes();
  const el = document.createElement('div');
  el.id = 'patch-notes';
  el.className = 'forced-update patch-notes';
  el.onclick = e => { if (e.target === el) closePatchNotes(); };
  el.innerHTML = `<div class="forced-update-box" role="dialog" aria-label="更新內容"><h3>📜 更新內容</h3>
    <div class="patch-notes-list">${body}</div>
    <button class="btn btn-primary" onclick="closePatchNotes()">知道了</button></div>`;
  document.body.appendChild(el);
  markPatchNotesSeen();
  syncPatchNotesDot();
}
function closePatchNotes() {
  const el = document.getElementById('patch-notes');
  if (el) el.remove();
}
// 強制更新視窗附上新版的大綱：舊版程式沒有新的內容，要抓網站上的檔
async function fillForcedUpdateNotes(el) {
  try {
    const r = await fetch('beta/js/patch_notes.js?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const m = /\/\*JSON\*\/([\s\S]*)\/\*END\*\//.exec(await r.text());
    const mine = typeof PATCH_NOTES !== 'undefined' && PATCH_NOTES.length ? PATCH_NOTES[0].id : '';
    const fresh = m ? JSON.parse(m[1]).filter(n => n.id > mine) : [];
    const box = el.querySelector('.patch-notes-list');
    if (box && fresh.length) box.innerHTML = patchNotesHtml(fresh);
  } catch (e) { /* 抓不到就只顯示更新按鈕 */ }
}

/* 強制更新（使用者 2026-12-18）：js/min_build.js 的 GAME_MIN_BUILD 是最低可玩版本，修重大問題時手動調高。
   開遊戲、每 2 分鐘、切回分頁時跳過快取抓網站上的這個檔；自己的 GAME_BUILD 比較舊就跳出擋住畫面的視窗，
   倒數 10 秒自動更新並回到原角色（使用者 2026-12-20）；雲端伺服器也會拒收舊版上傳，回 UPDATE_REQUIRED 時同樣跳出。
   離線、抓不到就不擋 */
const FORCED_UPDATE_POLL_MS = 2 * 60 * 1000;
const AUTO_UPDATE_SEC = 10;
const AUTO_UPDATE_RETRY_SEC = 30;                // 網站還沒發布完：過這麼久再試
const UPDATE_HOLD_MAX_MS = 30 * 60 * 1000;       // 等玩家打完最多等多久（魔法大賽一場上限 30 分鐘）；背景分頁的時間不算
const AUTO_UPDATE_KEY = 'ro_idle_auto_update';   // 記哪個版本自動更新過；重新整理後還是同一版就改手動，不會一直重整
const RESUME_SLOT_KEY = 'ro_idle_resume_slot';   // 更新前在玩的角色
const RESUME_SLOT_MS = 2 * 60 * 1000;
let _forcedUpdateMin = '';
function gameUpdateRequired() { return !!_forcedUpdateMin; }
function showForcedUpdate(min) {
  _forcedUpdateMin = min || _forcedUpdateMin || '?';
  try { if (gameScreenOn() && state) saveGame(); } catch (e) {}
  let el = document.getElementById('forced-update');
  if (!el) {
    el = document.createElement('div');
    el.id = 'forced-update';
    el.className = 'forced-update';
    el.innerHTML = '<div class="forced-update-box"><h3>⚠ 需要更新遊戲</h3>'
      + '<p>這個版本有重大問題已經修正，請更新後再繼續玩。存檔在這台裝置上，更新不會遺失。</p>'
      + '<p class="forced-update-ver"></p><div class="patch-notes-list"></div>'
      + '<p class="forced-update-count"></p>'
      + '<button class="btn btn-primary" onclick="forceUpdateGame(this)">🔄 立即更新</button></div>';
    document.body.appendChild(el);
    fillForcedUpdateNotes(el);
    startAutoUpdate(el);
  }
  const ver = el.querySelector('.forced-update-ver');
  if (ver) ver.textContent = `目前 ${typeof GAME_BUILD === 'string' ? GAME_BUILD : '?'}` + (_forcedUpdateMin !== '?' ? `，最低需要 ${_forcedUpdateMin}` : '');
}
/* 正在做、重新整理會有損失的事（使用者 2026-12-20）：有就先不擋畫面，等打完才倒數。回傳名稱，沒有回 null。
   不用列：趕路（存在存檔）、賽跑與單次精煉（開始時就結算完） */
function updateBlockingActivity() {
  if (!state || !document.getElementById('screen-game').classList.contains('active')) return null;
  if (state.gvg) return '攻城戰';
  if (state.gmt) return '魔法大賽';
  if (state.dojo && state.dojo.wb) return '世界首領';
  if (state.dojo || sqInDojo()) return '道館';
  if (towerInside() && bossFightActive()) return '無盡之塔的首領';   // 其他時候重新整理會從同一層接著打
  if (state.bossChallenge || bossResultHeld()) return '首領挑戰';
  if (state.bossHunt) return '首領討伐';
  if (state.vDuel) return '對戰';
  const ev = typeof liveEventCurrent === 'function' ? liveEventCurrent() : null;
  if (ev && (ev.kind === 'festival' || ev.kind === 'rescue') && !ev.result) return '地圖事件';
  const f = flipCurrent(), card = document.querySelector('.mg-card');
  if (f && f.paid && !f.done && card && card.offsetParent) return '卡片翻牌';
  if (_refineBulkRunning) return '連續精煉';
  if (typeof market !== 'undefined' && market.busy) return '交易';
  return null;
}
/* 分頁在背景時不倒數：瀏覽器會把計時器壓慢，也等玩家回來、離線收益結算完再更新 */
function startAutoUpdate(el) {
  const text = el.querySelector('.forced-update-count');
  const btn = el.querySelector('button');
  try {
    if (sessionStorage.getItem(AUTO_UPDATE_KEY) === GAME_BUILD) { text.textContent = '自動更新沒有成功，請按下面的按鈕再試一次。'; return; }
  } catch (e) { return; }   // 記不住就不自動更新，免得一直重整
  let end = 0, sec = AUTO_UPDATE_SEC, label = '秒後自動更新' + (state ? '，會回到現在的角色' : ''), ready = null;
  let held = 0, lastTick = Date.now();
  // 要不要繼續等：等待中只在下方顯示一條提示，不擋操作
  const hold = () => {
    const now = Date.now(), dt = Math.min(1000, now - lastTick);
    lastTick = now;
    const what = held < UPDATE_HOLD_MAX_MS ? updateBlockingActivity() : null;
    if (what) { held += dt; text.textContent = `⚠ 遊戲有重要更新，${what}結束後會自動更新`; }
    el.classList.toggle('waiting', !!what || (held > 0 && held < UPDATE_HOLD_MAX_MS && sec === AUTO_UPDATE_SEC));   // 剛打完：倒數也不擋，讓玩家看結算
    return !!what;
  };
  hold();
  const timer = setInterval(async () => {
    if (btn.disabled) { clearInterval(timer); text.textContent = ''; return; }   // 玩家自己按了
    if (ready === 'wait') return;
    if (document.hidden) { end = 0; return; }
    if (hold()) { end = 0; return; }
    if (!end) { end = Date.now() + sec * 1000; if (sec === AUTO_UPDATE_SEC) ready = downloadGameFiles(); }   // 第一次邊倒數邊下載；重試等時間到才抓
    const left = Math.ceil((end - Date.now()) / 1000);
    if (left > 0) { text.textContent = `${left} ${label}`; return; }
    const got = ready || downloadGameFiles();
    ready = 'wait';
    text.textContent = '更新中…';
    const build = await got;
    if (btn.disabled) return;
    if (hold()) { end = 0; ready = null; return; }   // 下載期間又開打
    if (!(build > GAME_BUILD) || (_forcedUpdateMin !== '?' && build < _forcedUpdateMin)) {
      end = 0; sec = AUTO_UPDATE_RETRY_SEC; label = '秒後再試（新版還在發布中）'; ready = null;
      return;
    }
    clearInterval(timer);
    btn.disabled = true;
    sessionStorage.setItem(AUTO_UPDATE_KEY, GAME_BUILD);
    reloadGame();
  }, 250);
}
async function checkForcedUpdate() {
  if (typeof GAME_BUILD !== 'string' || location.protocol === 'file:') return;
  try {
    const r = await fetch('beta/js/min_build.js?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const m = /GAME_MIN_BUILD\s*=\s*'([^']+)'/.exec(await r.text());
    if (m && m[1] > GAME_BUILD) showForcedUpdate(m[1]);
  } catch (e) { /* 抓不到就不擋 */ }
}
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.addEventListener('load', checkForcedUpdate);
  setInterval(checkForcedUpdate, FORCED_UPDATE_POLL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForcedUpdate(); });
})();

/* 一鍵更新（使用者 2026-11-26）：手機會一直留著舊版的 js（分頁沒真的重開、或瀏覽器快取），
   新舊檔混在一起就會出現怪 bug。把頁面與所有程式、樣式重新抓一次蓋掉快取，再重新整理。
   存檔在 localStorage，不受影響。 */
async function forceUpdateGame(btn) {
  if (btn) { btn.disabled = true; btn.textContent = '🔄 更新中…'; }
  await downloadGameFiles();
  reloadGame();
}
// 重新抓一次所有檔案；回傳抓到的版本，抓不到回空字串
async function downloadGameFiles() {
  const urls = [location.pathname || './',
    ...[...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src')),
    ...[...document.querySelectorAll('link[rel="stylesheet"][href]')].map(l => l.getAttribute('href')),
    ...new Set(performance.getEntriesByType('resource').map(r => r.name).filter(n => n.startsWith(location.origin) && /\/chat\/[^?]*\.js$/.test(n)))];   // 聊天室是模組，頁面上找不到標籤
  // 內容要讀完才會放掉連線、寫進快取；不讀的話大檔會占滿連線，其他檔案排不進去（2026-12-25）
  let ver = '';
  const res = await Promise.all(urls.map(async u => {
    try {
      const r = await fetch(u, { cache: 'reload' });
      const body = await r.arrayBuffer();
      if (/js\/version\.js$/.test(u)) ver = new TextDecoder().decode(body);
      return r;
    } catch (e) { return null; }
  }));
  if (res.some((r, i) => !/^https?:/.test(urls[i]) && !(r && r.ok))) return '';   // 外站的字型抓不到沒關係
  const m = /GAME_BUILD\s*=\s*'([^']+)'/.exec(ver);
  return m ? m[1] : '';
}
function reloadGame() {
  if (state && document.getElementById('screen-game').classList.contains('active')) {
    try {
      saveGame();
      sessionStorage.setItem(RESUME_SLOT_KEY, JSON.stringify({ slot: currentSlot, name: state.name, at: Date.now() }));
    } catch (e) { /* 記不住就回選角畫面 */ }
  }
  location.reload();
}
/* 更新後直接回到原本的角色。等雲端檢查完再認人：下載雲端存檔可能換掉角色格 */
async function resumeAfterUpdate() {
  let r = null;
  try {
    r = JSON.parse(sessionStorage.getItem(RESUME_SLOT_KEY) || 'null');
    sessionStorage.removeItem(RESUME_SLOT_KEY);
  } catch (e) { return; }
  if (!r || !(Date.now() - r.at < RESUME_SLOT_MS)) return;
  showToast('🔄 更新完成，正在回到角色…');
  if (typeof cloudBootPromise !== 'undefined' && cloudBootPromise) {
    await Promise.race([cloudBootPromise, new Promise(res => setTimeout(res, 8000))]);
  }
  const onMenu = document.getElementById('screen-title').classList.contains('active')
    && !document.getElementById('slot-select').classList.contains('hidden');
  const s = readSlotSummary(r.slot);
  if (!onMenu || gameUpdateRequired() || !s || s.broken || s.deleteAt || s.name !== r.name) return;
  if (typeof cloud !== 'undefined' && (cloud.status === 'other_device' || cloud.banned)) return;
  selectSlot(r.slot);
}

async function deleteSlotConfirm(slot) {
  if (localStorage.getItem(WALLET_KEY)) { mqPaidCounts(); walletSave(); }   // 刪之前先把主線領過幾次記下來
  const st = deleteSlotState(readSlotSummary(slot));
  if (st === 'reserve') {
    if (!await uiConfirm(`欄位 ${slot + 1} 的角色要等 ${DELETE_WAIT_MS / 60000} 分鐘才能刪除。等待中不能進遊戲，隨時可以取消。要開始等待嗎？`)) return;
    setSlotDeleteAt(slot, true);
  } else if (st !== 'now') {
    showToast(`⏳ 還要等 ${deleteLeftText(st)}才能刪除`);
    return;
  } else {
    if (!await uiConfirm('確定要刪除欄位 ' + (slot + 1) + ' 的存檔嗎？刪除後無法復原。')) return;
    localStorage.removeItem(getSlotKey(slot));
    dropSlotFromParties(slot);
    compactSlots();   // 有空格了：舊版留在 11～15 格的角色搬進來
  }
  renderSlotList();
  if (typeof cloudUpload === 'function') cloudUpload({ reason: 'title' });
}
function cancelSlotDelete(slot) {
  setSlotDeleteAt(slot, false);
  renderSlotList();
  if (typeof cloudUpload === 'function') cloudUpload({ reason: 'title' });
}
function deleteLeftText(ms) {
  const m = Math.ceil(ms / 60000);
  return (m >= 60 ? `${Math.floor(m / 60)} 小時 ` : '') + `${m % 60} 分`;
}

/* ---------------- 存檔匯出 / 匯入 ---------------- */
function exportSlotSave(slot) {
  const raw = localStorage.getItem(getSlotKey(slot));
  if (!raw) { showToast('⚠️ 這個欄位沒有存檔可匯出'); return; }
  let name = '角色', jobName = '';
  try {
    const s = JSON.parse(raw);
    if (s.name) name = s.name;
    const jd = JOB_TREE[s.jobId] || {};
    jobName = jd.name || s.jobId || '';
  } catch (e) { /* 用預設檔名 */ }
  const safe = (name + (jobName ? '-' + jobName : '')).replace(/[\\/:*?"<>|\s]+/g, '_') || '角色';
  const filename = `ro-idle-${safe}-slot${slot + 1}.json`;
  const blob = new Blob([raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('📤 已匯出存檔：' + filename);
}

let _importTargetSlot = null;
let _importFileInput = null;
function ensureImportInput() {
  if (_importFileInput) return _importFileInput;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.style.display = 'none';
  input.addEventListener('change', onImportFileChosen);
  document.body.appendChild(input);
  _importFileInput = input;
  return input;
}
async function importSlotFile(slot) {
  if (cloudBlocksImport()) return;
  if (localStorage.getItem(getSlotKey(slot)) && !await uiConfirm('欄位 ' + (slot + 1) + ' 已有存檔，匯入會覆蓋它。確定嗎？')) return;
  _importTargetSlot = slot;
  const input = ensureImportInput();
  input.value = '';
  input.click();
}
function onImportFileChosen(ev) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let obj = null;
    try { obj = JSON.parse(reader.result); } catch (e) { showToast('⚠️ 檔案不是有效的 JSON'); return; }
    const res = importSaveToSlot(_importTargetSlot, obj);
    showToast(res.ok ? '📥 匯入成功，已寫入欄位 ' + (_importTargetSlot + 1) : '⚠️ ' + res.msg);
    renderSlotList();
  };
  reader.readAsText(file);
}

async function goCreateNew() {
  if (typeof cloudGate === 'function' && typeof cloudConf === 'function' && !await cloudGate()) return;
  creationAlloc = { str: 0, agi: 0, vit: 0, int: 0, dex: 0, luk: 0 };
  creationBudget = CREATE_FREE_POINTS;
  createHair = { style: 1, color: 0 };
  document.getElementById('char-name-input').value = '';
  document.getElementById('create-name-hint').textContent = '';
  renderCreationStats();
  showScreen('screen-create');
  renderCreateLook();
}
// 有圖的髮型／髮色（paperdoll_layers 的 head/<性別>/<髮型>/<髮色>）
function createHairOptions(kind) {
  const clip = (window.PAPERDOLL && window.PAPERDOLL.clip) || {};
  const out = [];
  if (kind === 'style') { for (let s = 1; s <= 42; s++) if (clip['head/' + selectedGender + '/' + s + '/' + createHair.color]) out.push(s); }
  else { for (let c = 0; c <= 8; c++) if (clip['head/' + selectedGender + '/' + createHair.style + '/' + c]) out.push(c); }
  return out;
}
function createHairStep(kind, d) {
  const opts = createHairOptions(kind);
  if (!opts.length) return;
  const i = opts.indexOf(createHair[kind]);
  createHair[kind] = opts[((i < 0 ? 0 : i + d) % opts.length + opts.length) % opts.length];
  renderCreateLook();
}
// 左邊預覽：初心者紙娃娃（正面站姿）
function renderCreateLook() {
  // 換性別後原本的組合沒圖就退回第一個有圖的
  if (!createHairOptions('color').includes(createHair.color)) createHair.color = createHairOptions('color')[0] || 0;
  if (!createHairOptions('style').includes(createHair.style)) createHair.style = createHairOptions('style')[0] || 1;
  const st = document.getElementById('create-hair-style');
  const co = document.getElementById('create-hair-color');
  if (st) st.textContent = createHair.style;
  if (co) co.textContent = createHair.color;
  const c = document.getElementById('create-doll');
  if (!c || typeof paperdollLookParts !== 'function') return;
  const parts = paperdollLookParts({ jobId: 'novice', gender: selectedGender, hairStyle: createHair.style, hairColor: createHair.color, equip: {} });
  const paint = () => paintDollStill(c, parts, paint);
  paint();
}
// 六角素質圖：上 STR、順時針 AGI／VIT／INT（對面）／DEX／LUK，跟 RO 創角視窗同一個擺法
function renderCreateHex() {
  const svg = document.getElementById('create-hex');
  if (!svg) return;
  const order = ['str', 'agi', 'vit', 'int', 'dex', 'luk'];
  const R = 40;
  const pt = (i, r) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [(r * Math.cos(a)).toFixed(1), (r * Math.sin(a)).toFixed(1)]; };
  const ring = r => order.map((_, i) => pt(i, r).join(',')).join(' ');
  const val = order.map((k, i) => pt(i, R * (1 + creationAlloc[k]) / CREATE_STAT_CAP).join(',')).join(' ');
  svg.innerHTML = [1, 2, 3].map(n => `<polygon class="hex-grid" points="${ring(R * n / 3)}"/>`).join('')
    + order.map((_, i) => `<line class="hex-grid" x1="0" y1="0" x2="${pt(i, R)[0]}" y2="${pt(i, R)[1]}"/>`).join('')
    + `<polygon class="hex-val" points="${val}"/>`
    + order.map((k, i) => { const p = pt(i, R + 10); return `<text class="hex-label" x="${p[0]}" y="${p[1]}">${k.toUpperCase()} ${1 + creationAlloc[k]}</text>`; }).join('');
}

function continueGame() {
  if (typeof tabSessionBlocked === 'function' && tabSessionBlocked()) { showTabBlocked(); return; }
  try {
    if (loadGame()) {
      const off = computeOfflineProgress();
      enterGame();
      // 彈窗開不開看勾選，紀錄一律留（#135）
      deliverOfflineResult(off);
    } else {
      console.error('Failed to load game');
    }
  } catch (e) {
    console.error('continueGame error:', e);
  }
}

const CREATE_STAT_CAP = 9; // 創角階段單項屬性上限

function creationAdjust(key, delta) {
  if (delta > 0) {
    if (creationBudget <= 0) return;
    if (1 + creationAlloc[key] >= CREATE_STAT_CAP) return;
    creationAlloc[key]++;
    creationBudget--;
  } else {
    if (creationAlloc[key] <= 0) return;
    creationAlloc[key]--;
    creationBudget++;
  }
  renderCreationStats();
}

function renderCreationStats() {
  document.getElementById('creation-budget').textContent = creationBudget;
  STAT_KEYS.forEach(k => {
    const val = 1 + creationAlloc[k];
    document.getElementById(`create-val-${k}`).textContent = val;
    document.getElementById(`create-plus-${k}`).disabled = (creationBudget <= 0 || val >= CREATE_STAT_CAP);
    document.getElementById(`create-minus-${k}`).disabled = (creationAlloc[k] <= 0);
  });
  renderCreateHex();
}

function selectGender(g) {
  selectedGender = g;
  document.getElementById('btn-gender-male').classList.toggle('active', g === 'male');
  document.getElementById('btn-gender-female').classList.toggle('active', g === 'female');
  renderCreateLook();
}

async function confirmCreate() {
  const nameInput = document.getElementById('char-name-input'), btn = document.getElementById('create-ok');
  if (btn.disabled) return;
  const name = nameInput.value.trim(), createdAt = gameNow();
  btn.disabled = true;
  const err = await nameClaim(String(createdAt), name);   // js/char_name.js
  btn.disabled = false;
  document.getElementById('create-name-hint').textContent = err || '';
  if (err) { nameInput.focus(); return; }
  unseenPatchNotes();   // 第一隻角色：趁還沒有存檔先記成看過，免得更新內容蓋住歡迎視窗
  createCharacter(name, creationAlloc, selectedGender, { hairStyle: createHair.style, hairColor: createHair.color, createdAt });
  shipBegin();   // 沉船開場（js/ship_tutorial.js）
  enterGame();
  if (typeof cloudUpload === 'function') cloudUpload({ reason: 'create' });   // 雲端帳號：從剛建好的樣子開始比對
}

/* 進入角色時先蓋住畫面，等地圖底圖、角色、畫面上的 NPC 與怪物圖載好再打開（使用者 2026-12-20）。
   最多等 FIELD_WAIT_MS：有圖抓不到也要進得去，沒載完的照舊自己補上 */
const FIELD_WAIT_MS = 6000;
async function waitFieldReady() {
  if (typeof BootLoad === 'undefined') return;
  const paper = () => document.getElementById('player-paper');
  if (paper()) paper()._plFrame = -1;   // 上一個角色畫過的不算
  let map = false;
  const probe = new Image();
  probe.onload = probe.onerror = () => { map = true; };
  probe.src = mapImgSrc(state.mapId);
  const name = (currentMap() || {}).name || '';
  BootLoad.show(`正在進入 ${name}…`);
  const t0 = performance.now();
  for (;;) {
    await new Promise(r => setTimeout(r, 60));
    const doll = !bfPaper || !paper() || paper()._plFrame >= 0;
    const imgs = [...document.querySelectorAll('#battle-scene img')].filter(i => i.offsetWidth && i.getAttribute('src'));
    const ok = imgs.filter(i => i.complete).length + (map ? 1 : 0) + (doll ? 1 : 0);
    BootLoad.set(ok / (imgs.length + 2));
    if (ok === imgs.length + 2 || performance.now() - t0 > FIELD_WAIT_MS || !gameScreenOn()) break;
  }
  BootLoad.hide();
}

function goLeadField() {
  showToast(leadToField());
  tabRedraw();
}
// 按「帶我去」後留在原本的分頁，只重畫（使用者 2026-12-25：不要跳到地圖頁）
function tabRedraw() {
  if (activeTab === 'map') renderMapTab();
  else if (activeTab === 'quests') renderQuestsTab();
}
/* 主線「帶我去」 */
function mainQuestLead(k) {
  if (k != null && MAIN_QUEST[k].sq) return sqLead(k);
  const st = k == null ? mainQuestStep() : MAIN_QUEST[k];
  if (!st) return;
  const lead = st.lead || '';
  if (lead === 'field' && leadOn()) return goLeadField();
  if (lead.startsWith('hub:')) {
    if (goToHubNpc(lead.slice(4))) { showToast('出發，到了會自己走過去'); tabRedraw(); }
    else showToast('現在去不了，請先離開這裡');
    return;
  }
  if (lead === 'warehouse') return openWarehouse();
  if (lead === 'ally') return toggleAllyPanel();
  if (lead === 'hunt') return setQuestSub('hunt');
  if (st.go) switchTab(st.go);
}

// 支線「帶我去」：照目前這一段
function sqLead(k) {
  const sg = sqStage(k);
  if (!sg) return;
  if (sg.kill) {
    const p = sqProgress(k), i = Math.max(0, p.findIndex(x => x.have < x.need));
    return huntGotoMonsterMap(sg.kill[i].mobs[0], (sg.kill[i].at || [])[0] || sg.kill[i].go);
  }
  if (sg.foe) {
    if (sqFoeMon()) return window.scrollTo(0, 0);   // 手機：捲回戰場
    const door = SQ_FOES[sg.foe].door;
    if (door) {
      if (goToHubNpc(door)) { showToast('出發，到了會自己走過去'); tabRedraw(); }
      else showToast('現在去不了，請先離開這裡');
      return;
    }
    if (sqFoeHere(k)) return sqFoeMeet(k);
    _sqGo = k;
    return openWorldMap(SQ_FOES[sg.foe].map);
  }
  if (sg.talk && MATES[sg.talk]) {
    const m = MATES[sg.talk], c = companionOf();
    if (c && c._npc === sg.talk) { sqTalk(sg.talk); return; }   // 就在身邊
    if (goToJobGuildNpc({ town: m.town, id: sg.talk, name: m.name })) { showToast('出發，到了會自己走過去'); tabRedraw(); }
    return;
  }
  if (SQ_PEOPLE[sg.talk]) {
    if (goToJobGuildNpc({ town: SQ_TOWN, id: sg.talk, name: SQ_PEOPLE[sg.talk].name })) { showToast('出發，到了會自己走過去'); tabRedraw(); }
    return;
  }
  const lead = sg.lead || (sg.talk || sg.door ? 'hub:' + (sg.talk || sg.door) : '');
  if (lead.startsWith('hub:')) {
    if (goToHubNpc(lead.slice(4))) { showToast('出發，到了會自己走過去'); tabRedraw(); }
    else showToast('現在去不了，請先離開這裡');
  } else if (lead === 'warehouse') openWarehouse();
  else if (lead === 'ally') toggleAllyPanel();
  else if (lead === 'hunt') setQuestSub('hunt');
  else if (lead) switchTab(lead);
}

function enterGame() {
  _hiddenAt = 0;
  startLoop();
  activeTab = 'map';
  questSub = leadOn() ? 'tutorial' : 'daily';   // 新手打開任務先看到主線
  renderAll();
  renderMapBackground();
  updatePlayerSprite();
  initVolumeSliders();
  fitBattleSceneHeight();
  /* 進遊戲的音效（#146）。放在 initVolumeSliders 之後，音量設定已經就緒。
     新角色與讀檔走的都是這一支，所以只掛這裡就夠。 */
  playEventSfx('login');
  const muteBtn = document.getElementById('btn-mute');
  if (muteBtn) muteBtn.textContent = state.muted ? '🔇 取消靜音' : '🔊 靜音';
  /* 掛機收益面板每次進場都要收起來重置（#135）：換存檔格時面板若留在開啟狀態，
     裡面會是上一格的紀錄。勾選框則要讀這一格自己的設定。 */
  idleReportOpen = false;
  _idleReportUnseen = false;
  const rp = document.getElementById('idle-report-panel');
  if (rp) rp.classList.add('hidden');
  const optBox = document.getElementById('opt-offline-modal');
  if (optBox) optBox.checked = showOfflineReport();
  refreshIdleReportBtn();
  playMapMusic();
  showScreen('screen-game');
  if (document.hidden) stopLoop();   // 等雲端時就切走了：當離線，切回來再接
  const gifts = claimAccountGifts();
  waitFieldReady().then(async () => {
    while (document.getElementById('patch-notes')) await new Promise(r => setTimeout(r, 300));
    if (state.tut || !document.getElementById('ship-dlg')) shipShow();   // 已經在看別的劇情就不要清掉
    while (gifts.length && (document.getElementById('patch-notes') || (gameScreenOn() && state.tut))) await new Promise(r => setTimeout(r, 300));   // 更新內容關掉才跳，不然被蓋住
    gifts.forEach(x => showItemGain(x.items.map(([id, qty]) => ({ id, qty })), x.why, true));
    while (gameScreenOn() && (state.tut || document.getElementById('ship-dlg') || document.getElementById('patch-notes'))) await new Promise(r => setTimeout(r, 300));
    if (gameScreenOn()) nameAskIfNeeded();   // js/char_name.js
  });
  if (unseenPatchNotes().some(n => n.big)) openPatchNotes();
}

/* ---------------- 主畫面渲染 ---------------- */
if (typeof applyProbNotes === 'function') applyProbNotes();   // gmt_cards.js 的卡片也補上實際機率（late_fixes.js）
let _charStatSig = '';
/* 手指還按在分頁或彈窗上就先不自動重畫：按下到放開之間換掉按鈕，那一下會點不到。放開後留一點時間等點擊送達 */
let _uiHoldUntil = 0;
document.addEventListener('pointerdown', e => {
  if (e.target.closest && e.target.closest('.tab-panel, .modal-overlay, .wh-frame')) _uiHoldUntil = Date.now() + 10000;
}, { passive: true });
['pointerup', 'pointercancel'].forEach(n => document.addEventListener(n, () => {
  if (_uiHoldUntil) _uiHoldUntil = Date.now() + 300;
}, { passive: true }));
function uiHeld() { return Date.now() < _uiHoldUntil; }
function charStatSig() {
  return [state.critRate, state.atk, state.matkMin, state.matkMax, state.hit, state.flee, state.aspd, state.defHard,
    state.defSoft, state.mdefHard, state.mdefSoft, state.perfectDodge, state.statPoints, state.maxHp, state.maxSp, buffMult('acdcut').flatBonus].join('|');
}
function onTickUI() {
  if (document.getElementById('screen-game').classList.contains('active')) {
    /* 日誌的合併重畫（#117）。rAF 在背景分頁不會跑，所以這裡補一次——
       沒有髒資料時 renderLogNow() 直接 return，不花成本。 */
    renderLogNow();
    renderTopBar();
    syncShipBar();
    // 檢測怪物列表是否變更
    if (lastMonsterDefId !== monsterListKey()) {
      renderMonster();
    } else {
      updateMonsterHp();
    }
    updateSkillAura();
    updateBuffCountdown();
    if (!uiHeld()) {
      refreshMapYieldBox();
      refreshMapTravelBox();
      refreshBossChallengeBox();
      refreshMapHateBox();
    }
    updatePlayerSprite();   // 換武器要即時換騎乘圖；key 沒變時這個函式會直接 return
    updateTransformSprite();
    syncForgeTabBtn();        // 轉職／學會鍛造技能後，分頁列上的「🔨 鍛造」要自己出現
    if (forgeIsOpen() && !uiHeld()) refreshForgeIfChanged();   // 掛機中材料與鋅幣會變，數字要跟著走
    renderAllySprites();
    updateAllyPanelLive();   // 只改數字，整個重畫會把展開中的下拉選單刪掉
    if (activeTab === 'autobattle') updateAutoSkillLive();
    // 卡片／裝備機率觸發的暫時加成（CRI+100 這類）要即時反映在角色面板，不用切分頁
    if (activeTab === 'character' && !uiHeld() && charStatSig() !== _charStatSig
        && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#tab-character input, #tab-character select'))) {
      renderCharacterTab();
    }
    syncManualHud();
    renderStandoffCountdown();
    if (activeTab === 'quests' && !uiHeld() && huntTabSig() !== _huntSig
        && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#tab-quests'))) {
      renderQuestsTab();
    }
    if (!uiHeld() && document.getElementById('attendance-modal') && !document.getElementById('attendance-modal').classList.contains('hidden')
        && attendanceSig() !== _attendanceSig) renderAttendanceModal();
    if (activeTab === 'pets' && !uiHeld() && petsSig() !== _petsSig
        && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#tab-pets .pet-release'))) {
      renderPetsTab();
    }
  }
}

/* 攻城開場對峙的倒數視窗（使用者 2026-12-12）：戰鬥畫面正中間 3、2、1，結束跳「開打！」0.8 秒 */
let _standoffShownAt = 0;
function renderStandoffCountdown() {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let el = document.getElementById('standoff-countdown');
  const left = typeof actorStandoffLeftMs === 'function' ? actorStandoffLeftMs() : 0;
  const now = Date.now();
  if (left > 0) {
    if (!el) {
      el = document.createElement('div');
      el.id = 'standoff-countdown';
      el.className = 'standoff-countdown';
      el.innerHTML = '<div class="sc-label">對峙中</div><div class="sc-num"></div>';
      scene.appendChild(el);
    }
    const n = String(Math.ceil(left / 1000));
    const num = el.querySelector('.sc-num');
    if (num.textContent !== n) { num.textContent = n; num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop'); }
    el.classList.remove('go');
    _standoffShownAt = now;
    return;
  }
  if (!el) return;
  if (!el.classList.contains('go') && now - _standoffShownAt < 1500) {
    el.classList.add('go');
    el.querySelector('.sc-label').textContent = '';
    el.querySelector('.sc-num').textContent = '開打！';
    _standoffShownAt = now;
    return;
  }
  if (!el.classList.contains('go') || now - _standoffShownAt > 800) el.remove();
}

/* ---------------- 隊友（#83）----------------

   立繪站在玩家的上下方、往後靠一些（`left` 比玩家小）。
   兩個容器是空的 <div>，有沒有人、長什麼樣都由這裡填。 */
/* 隊友立繪也要動。第一版只放 frame_000.png 的靜態 <img>，所以隊友一直站著不動
   （使用者 2026-08-15 回報）。改成跟玩家一樣輪播 frames 資料夾裡的圖：
   引擎那邊在隊友揮擊時把 `_swingAt` 蓋上時間戳，這裡看到就從第 0 格重播一輪。

   用 <img> 換 src 而不是像玩家那樣開 canvas：隊友只要看得出在動就好，
   不需要量邊界框那一套（那是為了讓施放姿勢跟基本姿勢對齊，隊友沒有施放姿勢）。 */
function allySpriteHtml(a) {
  const jd = JOB_TREE[a.jobId] || {};
  const parts = (typeof paperdollLookParts === 'function') ? paperdollLookParts(a) : null;
  let body;
  if (parts) body = '<canvas class="ally-paper"></canvas>';
  else {   // 紙娃娃還沒載好：先放通用剪影
    body = `<img class="ally-img" data-key="" src="images/player_swordsman.svg" alt="${a._allyName}" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">`;
  }
  return `<div class="ally-figure" data-key="" title="${a._allyName}（${jd.name || a.jobId}）Lv.${a.baseLevel}">
    ${body}
    <div class="ally-cast"><span class="ally-cast-name"></span><div class="ally-cast-track"><i></i></div></div>
    <div class="ally-tag"></div>
    <div class="ally-hp"><div class="ally-hp-fill"></div></div>
    <div class="ally-sp"><div class="ally-sp-fill"></div></div>
  </div>`;
}

/* 立繪的骨架只有在「隊友換人」時才重建；血條、名牌、動畫格每個 UI 心跳更新。
   每次都重建 innerHTML 的話 <img> 會一直換新的，反而永遠停在第一格。 */
let allySpriteSig = '';
const allyAnimIdx = [0, 0];
const allyDolls = [
  { key: '', parts: null, act: '', rest: 'idle', t0: 0, once: 0, atkFrom: 0, atkDelay: 0, swing: 0 },
  { key: '', parts: null, act: '', rest: 'idle', t0: 0, once: 0, atkFrom: 0, atkDelay: 0, swing: 0 }
];
function allyLookKey(a) {
  if (!a) return '-';
  const bits = [a._slot, a.jobId, a.gender || 'male', a.hairStyle || 9, a.hairColor != null ? a.hairColor : 5];
  const slots = ['weapon', 'head_top', 'head_mid', 'head_bottom'];
  for (let i = 0; i < slots.length; i++) bits.push(equipRefItem(a, slots[i]) || '');
  return bits.join(':');
}
/* 左側隊友欄：頭像、等級、名字、HP/SP。角色腳下只留細條，名字不再跟怪物、傷害數字疊在一起 */
let allySideSig = '';
function allySideHtml(a, i) {
  return `<button type="button" class="ally-side-row" data-i="${i}" onclick="event.stopPropagation();openAllySideTip(${i},true)" onmouseenter="openAllySideTip(${i},false)" onmouseleave="leaveAllySideTip()">
    <span class="ally-side-face"><canvas></canvas><small></small></span>
    <span class="ally-side-info">
      <span class="ally-side-name"><b></b><span></span></span>
      <span class="ally-side-bar hp"><i></i></span>
      <span class="ally-side-bar sp"><i></i></span>
      <span class="ally-side-where"></span>
    </span></button>`;
}
function drawAllySideFace(row, a) {
  const cv = row.querySelector('canvas');
  if (!cv || cv._done) return;
  const parts = typeof paperdollLookParts === 'function' ? paperdollLookParts(a) : null;
  if (!parts) {
    const img = document.createElement('img');
    img.src = `images/player_${a.jobId}.svg`;
    img.alt = '';
    cv.replaceWith(img);
    return;
  }
  if (!cv._plAct) {
    layoutPaperdoll(cv, parts, 0, 0);
    /* 照「頭的中心」對齊格子。畫布大小含揮武器的範圍，人不在畫布正中間，照畫布中間裁會切到頭（使用者 2026-12-30） */
    const body = paperdollFrame(parts[0], 'idle', 0), hp = parts.find(p => p.indexOf('head/') === 0), hf = hp && paperdollFrame(hp, 'idle', 0);
    const at = body && hf ? paperdollAlign(hp, body, hf) : null, k = ALLY_SIDE_ZOOM;
    const hx = cv._ox + (at ? at[0] + hf[2][1] : 0), hy = cv._oy + (at ? at[1] + hf[2][2] : -72);
    cv.style.width = cv.width * k + 'px';
    cv.style.height = cv.height * k + 'px';
    cv.style.bottom = 'auto';
    cv.style.left = `calc(50% - ${(hx * k).toFixed(1)}px)`;
    cv.style.top = `calc(${parts.some(p => p.indexOf('hat/') === 0) ? 42 : 33}% - ${(hy * k).toFixed(1)}px)`;   // 下面留給職業名稱；有戴頭飾的上面多留一點
  }
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, cv.width, cv.height);
  const res = drawPaperdollFrame(ctx, parts, 'idle', 0, cv._ox || 0, cv._oy || 0);
  cv._plAct = 'idle';
  if (res && res.ready) cv._done = true;   // 圖層沒載完下次心跳再畫
}
const ALLY_SIDE_ZOOM = 0.85;
/* 點一下（或滑鼠移上去）顯示完整名字與地點，跟狀態圖示同一套規則；欄寬固定，長地名只能在這裡看完 */
const allySideTip = { i: -1, sticky: false, timer: 0 };
function paintAllySideTip() {
  const el = document.getElementById('ally-side');
  if (!el) return;
  const row = allySideTip.i >= 0 && el.querySelector(`.ally-side-row[data-i="${allySideTip.i}"]`);
  let tip = el.querySelector('.ally-side-tip');
  if (!row) { if (tip) tip.remove(); return; }
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'buff-tip ally-side-tip';
    el.appendChild(tip);
  }
  if (tip._row !== row) { tip._row = row; tip.style.left = row.offsetWidth + 'px'; tip.style.top = row.offsetTop + 'px'; }
  if (tip.textContent !== row._tip) tip.textContent = row._tip;
}
function openAllySideTip(i, sticky) {
  allySideTip.i = i;
  if (sticky) {
    allySideTip.sticky = true;
    clearTimeout(allySideTip.timer);
    allySideTip.timer = setTimeout(() => { allySideTip.sticky = false; allySideTip.i = -1; paintAllySideTip(); }, 3200);
  }
  paintAllySideTip();
}
function leaveAllySideTip() {
  if (allySideTip.sticky) return;
  allySideTip.i = -1;
  paintAllySideTip();
}
/* 要不要顯示隊友欄：在「隊伍」視窗切換，記在這台裝置。沒選過時，手機不顯示、電腦顯示（使用者 2026-12-31） */
const allySideOn = () => { let v = null; try { v = localStorage.getItem('roAllySide'); } catch (_) {} return v === null ? !matchMedia('(max-width: 860px)').matches : v === '1'; };
function toggleAllySide() {
  try { localStorage.setItem('roAllySide', allySideOn() ? '0' : '1'); } catch (_) {}
  renderAllySide((state && state.allies) || []);
  renderAllyPanel();
}
function renderAllySide(list) {
  if (!allySideOn()) list = [];
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let el = document.getElementById('ally-side');
  if (!el) {
    if (!list.length) return;
    el = document.createElement('div');
    el.id = 'ally-side';
    el.className = 'ally-side';
    bfTopStack(scene).appendChild(el);
  }
  const shown = list.slice(0, 2);
  const sig = shown.map(allyLookKey).join('|');
  if (sig !== allySideSig) {
    allySideSig = sig;
    el.innerHTML = shown.map(allySideHtml).join('');
  }
  const setText = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const setW = (n, v, max) => {
    const w = Math.round(Math.max(0, Math.min(100, v / Math.max(1, max) * 100))) + '%';
    if (n._w !== w) { n._w = w; n.style.width = w; }
  };
  shown.forEach((a, i) => {
    const row = el.children[i];
    if (!row) return;
    drawAllySideFace(row, a);
    const away = !allyOnThisMap(a), down = !!a._downed && !away;
    row.classList.toggle('away', away);
    row.classList.toggle('downed', down);
    const job = (JOB_TREE[a.jobId] || {}).name || a.jobId, tag = row.querySelector('.ally-side-face small');
    setText(tag, job);
    tag.style.setProperty('--n', job.length);   // 字多就縮小，放在一行
    setText(row.querySelector('.ally-side-name b'), String(a.baseLevel));
    setText(row.querySelector('.ally-side-name span'), a._allyName);
    setW(row.querySelector('.hp i'), a.hp, a.maxHp);
    setW(row.querySelector('.sp i'), a.sp, a.maxSp);
    setText(row.querySelector('.ally-side-where'), away ? '📍 ' + mapNameOf(allyHomeMap(a)) : down ? '💀 倒下' : '');
    row._tip = `${a._allyName}\n${(JOB_TREE[a.jobId] || {}).name || a.jobId}　Lv.${a.baseLevel}\nHP ${Math.max(0, Math.round(a.hp))} / ${a.maxHp}\nSP ${Math.round(a.sp)} / ${a.maxSp}\n📍 ${mapNameOf(away ? allyHomeMap(a) : state.mapId)}`;
  });
  if (allySideTip.i >= 0) paintAllySideTip();
}
function renderAllySprites() {
  const list = (state && state.allies) || [];
  renderAllySide(list);
  const sig = [0, 1].map(i => allyLookKey(list[i])).join('|');
  if (sig !== allySpriteSig) {
    allySpriteSig = sig;
    allyDolls.forEach(d => { d.key = ''; });
    for (let i = 0; i < 2; i++) {
      const el = document.getElementById('ally-sprite-' + i);
      if (el) el.innerHTML = list[i] ? allySpriteHtml(list[i]) : '';
    }
  }
  for (let i = 0; i < 2; i++) {
    const a = list[i];
    const el = document.getElementById('ally-sprite-' + i);
    if (!a || !el) continue;
    const fig = el.querySelector('.ally-figure');
    if (!fig) continue;
    const away = !allyOnThisMap(a);
    fig.classList.toggle('away', away);
    fig.classList.toggle('downed', !!a._downed && !away);
    const tip = `${a._allyName}（${(JOB_TREE[a.jobId] || {}).name || a.jobId}）Lv.${a.baseLevel}`;
    if (fig.title !== tip) fig.title = tip;
    const tag = fig.querySelector('.ally-tag');
    const bar = fig.querySelector('.ally-hp-fill');
    if (bar) bar.style.width = Math.max(0, Math.min(100, (a.hp / Math.max(1, a.maxHp)) * 100)) + '%';
    const spBar = fig.querySelector('.ally-sp-fill');
    if (spBar) spBar.style.width = Math.max(0, Math.min(100, (a.sp / Math.max(1, a.maxSp)) * 100)) + '%';
    syncDodgePips(fig, a);
    if (tag) syncAilBubble(fig, away ? { hp: 0 } : a, () => tag.offsetTop - ALLY_CHAR_H);
    // 隊友的詠唱條（跟玩家同一套 casting 欄位）
    const castEl = fig.querySelector('.ally-cast');
    if (castEl) {
      const c = !away && !a._downed && a.casting;
      castEl.style.visibility = c ? 'visible' : 'hidden';
      if (c) {
        // 放在頭頂：名牌在腳底下，往上一個角色高度就是頭（跟玩家的詠唱條同一個算法）
        const tagEl = fig.querySelector('.ally-tag');
        if (tagEl && castEl._cast !== c) { castEl._cast = c; castEl.style.top = (tagEl.offsetTop - ALLY_CHAR_H - castEl.offsetHeight - 2) + 'px'; }   // 一次詠唱只量一次
        const sk = SKILLS[c.skillId];
        const nm = sk ? skillDisplayName(sk) : c.skillId;
        const nameEl = castEl.querySelector('.ally-cast-name');
        if (nameEl.textContent !== nm) nameEl.textContent = nm;
        const pct = Math.min(100, Math.max(0, (gameNow() - c.startAt) / Math.max(1, c.endAt - c.startAt) * 100));
        castEl.querySelector('i').style.width = pct.toFixed(0) + '%';
      }
    }
    if (!away && fig.querySelector('.ally-paper')) syncAllyDoll(i, a, fig);
    else if (!away) stepAllyAnim(i, a, fig);
  }
}

/* 揮擊時從第 0 格播到最後一格。UI 心跳是 100ms 一次，一輪 6~8 格約 0.6~0.8 秒，
   比大多數的攻擊間隔短，所以看起來就是「打一下、收回來」。 */
function stepAllyAnim(i, ally, fig) {
  const img = fig.querySelector('.ally-img');
  const key = fig.getAttribute('data-key');
  if (!img || !key) return;
  const frames = animFrameImages[key];
  if (!frames || frames.length < 2) return;
  if (ally._downed) { allyAnimIdx[i] = 0; img.src = frames[0].src; return; }
  if (allyAnimIdx[i] > 0) {
    // 播放中：一路播到最後一格再回待機格。**播放中不理會新的揮擊**，
    // 不然攻速快的時候每次心跳都被重設成第 0 格，看起來就是完全不動。
    allyAnimIdx[i] = (allyAnimIdx[i] + 1) % frames.length;
    ally._swingShown = ally._swingAt;
  } else if (ally._swingAt && ally._swingAt !== ally._swingShown) {
    ally._swingShown = ally._swingAt;
    allyAnimIdx[i] = 1;                     // 新的一次揮擊：起手
  }
  const f = frames[Math.min(allyAnimIdx[i], frames.length - 1)];
  if (f && img.src !== f.src) img.src = f.src;
}

const ALLY_CHAR_H = Math.round(150 * 0.75 * 0.75 * 0.82);
function syncAllyDoll(i, ally, fig) {
  const canvas = fig.querySelector('.ally-paper');
  const doll = allyDolls[i];
  if (!canvas || !doll) return;
  const parts = paperdollLookParts(ally);
  if (!parts) { canvas.style.display = 'none'; return; }
  if (doll.key !== parts.join('|')) {
    doll.key = parts.join('|');
    doll.parts = parts;
    doll.act = '';
    doll.once = 0;
    doll.t0 = gameNow();
    layoutPaperdoll(canvas, parts, ALLY_CHAR_H, 16);
    canvas.style.display = '';
    canvas._plFrame = -1;
    if (!mobAnimTimer) mobAnimTimer = setInterval(mobAnimTick, 33);
  }
  const fighting = state.monsters && state.monsters.length && !ally._downed;
  const fieldSide = typeof inSafeZone === 'function' ? !inSafeZone() : !!fighting;
  // 玩家在走（追怪、漫遊）時隊友跟著播走路
  // 跟玩家一樣用側面走路（walk_s），面向由 layoutAllySprites 翻轉
  const walking = !ally._downed && bfPlayerWalking();
  if (ally._downed && paperdollFrameCount(parts[0], 'die')) doll.rest = 'die';   // 倒下的隊友躺著（使用者 2026-12-06）
  else if (walking && (paperdollFrameCount(parts[0], 'walk_s') || paperdollFrameCount(parts[0], 'walk'))) doll.rest = walkActFor(parts, state._walkDir);   // 跟玩家同方向（朝下＝正面）
  else if (fieldSide && paperdollFrameCount(parts[0], 'ready_s')) doll.rest = 'ready_s';
  else if (fieldSide && paperdollFrameCount(parts[0], 'idle_s')) doll.rest = 'idle_s';
  else doll.rest = faceActFor(parts, 'idle', bfFace.dir) || 'idle';   // 跟玩家一樣停在最後的方向
  cartAttach(canvas, cartStyleOf(ally), walking || !fieldSide ? bfFace : { dir: 'E', right: bfAllyFaceRight }, walking, gameNow(), 16);
  if (doll.once && (gameNow() - doll.t0) < doll.once) return;
  doll.once = 0;
  doll.atkFrom = 0;
  doll.atkDelay = 0;
  if (ally._swingAt && ally._swingAt !== doll.swing && !ally._downed) {
    doll.swing = ally._swingAt;
    const act = allyAttackAct(parts);
    const n = paperdollFrameCount(parts[0], act);
    if (n) {
      const swing = paperdollSwingTiming(act, n, ally.attackInterval);
      doll.act = act;
      doll.t0 = gameNow();
      doll.atkFrom = swing.from;
      doll.atkDelay = swing.delay;
      doll.once = swing.once;
      canvas._plFrame = -1;
      return;
    }
  }
  if (doll.act !== doll.rest) {
    doll.act = doll.rest;
    doll.t0 = gameNow();
    canvas._plFrame = -1;
  }
}
function allyAttackAct(parts) {
  const weapon = parts.filter(p => p.indexOf('weapon/') === 0).pop();
  const named = weapon && window.PAPERDOLL.atk && window.PAPERDOLL.atk[weapon];
  if (named && paperdollFrameCount(parts[0], named)) return named;
  if (weapon && paperdollFrameCount(parts[0], 'slash')) return 'slash';
  return 'attack';
}
function drawAllyDolls() {
  for (let i = 0; i < allyDolls.length; i++) {
    const doll = allyDolls[i];
    const canvas = document.querySelector('#ally-sprite-' + i + ' .ally-paper');
    if (!doll || !doll.parts || !canvas || canvas.style.display === 'none') continue;
    const swinging = doll.once > 0 && doll.atkDelay > 0 && (gameNow() - doll.t0) < doll.once;
    const act = swinging ? (doll.act || 'attack') : (doll.rest || 'idle');
    const parts = doll.parts;
    const nFrames = paperdollFrameCount(parts[0], act) || 1;
    const delay = swinging ? doll.atkDelay : ((window.PAPERDOLL.delay && window.PAPERDOLL.delay[act]) || 100);
    const n0 = ((gameNow() - doll.t0) / delay) | 0;
    const from = swinging ? (doll.atkFrom || 0) : 0;
    const n = swinging || act === 'die' ? Math.min(from + n0, nFrames - 1) : (n0 % nFrames);
    if (!paperdollFrame(parts[0], act, n)) continue;
    // 隊友跟著玩家轉向（layoutAllySprites 設 bfAllyFaceRight）；同一格但方向變了也要重套
    if (canvas._plFrame === n && canvas._plAct === act) {
      if (canvas._face !== bfAllyFaceRight) { canvas._face = bfAllyFaceRight; applyPaperTransform(canvas, facingFlip(act, bfAllyFaceRight)); }
      continue;
    }
    refitPaperdoll(canvas, parts);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const res = drawPaperdollFrame(ctx, parts, act, n, canvas._ox || 0, canvas._oy || 0);
    if (res && res.ready) {
      canvas._plFrame = n;
      canvas._plAct = act;
      canvas._face = bfAllyFaceRight;
      applyPaperTransform(canvas, facingFlip(act, bfAllyFaceRight));
    }
  }
}

/* 浮動面板，不是 modal——使用者 2026-08-15 指定「到戰鬥地圖改為浮動式視窗、
   不會讓掛機停止」。原本是 modal-overlay，蓋住整個畫面看不到戰鬥。
   雇傭／更新仍然只有安全區做得到（engine 那邊擋），但喝水設定、自動購買、
   復活這些在打怪時才需要的，就得在戰鬥地圖上按得到。 */
let allyPanelOpen = false;
function toggleAllyPanel() {
  allyPanelOpen = !allyPanelOpen;
  document.getElementById('ally-panel').classList.toggle('hidden', !allyPanelOpen);
  // 兩個浮動面板釘在同一個位置，同時開會疊在一起（#135）
  if (allyPanelOpen && idleReportOpen) toggleIdleReport();
  if (allyPanelOpen) renderAllyPanel();
}
function allyAction(fn, slot) {
  runWithNotice('🤝 隊伍', () => fn(slot));
  renderAllyPanel();
  renderAll();
}
/* 按鈕操作的結果改用彈窗（使用者 2026-11-05）：寫進戰鬥訊息很快就被洗掉。
   操作期間把 logMsg 攔下來收集（戰鬥訊息照樣寫一份），結束後有訊息就跳彈窗 */
function runWithNotice(title, fn) {
  const lines = [];
  const orig = logMsg;
  logMsg = (t, lane) => { lines.push(String(t)); return orig(t, lane); };
  let r;
  try { r = fn(); } finally { logMsg = orig; }
  if (lines.length) showNoticeModal(title, lines);
  return r;
}
/* 訊息提示：畫面上緣堆疊（像 RO 獲得道具），時間到自動消失，可手動關（使用者 2026-11-06：不要蓋住中間畫面） */
const NOTICE_BASE_MS = 4000;
const NOTICE_PER_LINE_MS = 1200;
const NOTICE_MAX_MS = 12000;
function showNoticeModal(title, lines) {
  let stack = document.getElementById('notice-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'notice-stack';
    document.body.appendChild(stack);
  }
  const card = document.createElement('div');
  card.className = 'notice-card';
  card.innerHTML = `<button class="notice-x" title="關閉">✕</button><div class="notice-title">${shopEsc(title)}</div>`
    + lines.map(l => `<div class="notice-line">${shopEsc(l)}</div>`).join('');
  const close = () => { card.classList.add('out'); setTimeout(() => card.remove(), 250); };
  card.querySelector('.notice-x').onclick = close;
  stack.prepend(card);
  while (stack.children.length > 4) stack.lastChild.remove();
  setTimeout(close, Math.min(NOTICE_MAX_MS, NOTICE_BASE_MS + lines.length * NOTICE_PER_LINE_MS));
}
/* 主動點開看的說明（例：詠唱明細）：維持置中彈窗，不自動消失 */
function showInfoModal(title, lines, act) {
  let el = document.getElementById('info-modal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'info-modal';
    el.className = 'wm-modal hidden';
    el.innerHTML = '<div class="wm-modal-box"><button class="wm-btn wm-modal-x" onclick="closeInfoModal()">✕</button><div class="wm-modal-body"></div></div>';
    el.addEventListener('click', e => { if (e.target === el) closeInfoModal(); });
    document.body.appendChild(el);
  }
  el.querySelector('.wm-modal-body').innerHTML = `<div class="wm-sheet-title">${shopEsc(title)}</div>`
    + lines.map(l => `<div class="notice-line">${shopEsc(l)}</div>`).join('')
    + (act ? `<div class="info-modal-acts"><button class="btn-small" onclick="closeInfoModal()">${shopEsc(act.cancel || '取消')}</button>`
      + `<button class="btn-small wm-go" onclick="closeInfoModal();${act.run}">${shopEsc(act.label)}</button></div>`
      : '<button class="btn-small wm-go" onclick="closeInfoModal()">確定</button>');
  el.classList.remove('hidden');
}
function closeInfoModal() { const el = document.getElementById('info-modal'); if (el) el.classList.add('hidden'); }
/* 面板分兩層：`renderAllyPanel()` 整個重畫（開啟時、按下動作時），
   `updateAllyPanelLive()` 每秒只改會變的幾個數字。

   **不能每秒整個重畫**：innerHTML 一換，正在展開的 <select> 就被刪掉重建，
   藥水選單永遠選不下去（使用者 2026-08-15 回報）。跟三個搜尋框那個注音問題
   同一個病——重畫把使用者正在互動的元素抽掉了。 */
/* 站位（2026-11-09）：前到後排，隨時可換；怪的普攻打最前排還站著的人 */
const FORMATION_ROW_NAMES = ['前排', '中排', '後排'];
function formationHtml() {
  const order = formationOrder();
  const rows = order.map((k, i) => {
    const m = formationMember(k);
    const name = k === 'p' ? '你' : (m && m._allyName) || '隊友';
    const down = m && m !== state && m._downed;
    return `<div class="form-row${down ? ' down' : ''}">
      <span class="form-rank">${FORMATION_ROW_NAMES[i] || ''}</span>
      <span class="form-name">${shopEsc(name)}${down ? '（倒地）' : ''}</span>
      <button class="btn-small" ${i === 0 ? 'disabled' : ''} onclick="formationAction('${k}',-1)" title="往前">▲</button>
      <button class="btn-small" ${i === order.length - 1 ? 'disabled' : ''} onclick="formationAction('${k}',1)" title="往後">▼</button>
    </div>`;
  }).join('');
  return `<div class="ally-sec">站位<span class="codex-sec-hint">怪物優先打前排；打不到目標的隊員會自己往前走</span></div>
    <div class="form-list">${rows}</div>`;
}
function formationAction(key, dir) {
  if (moveFormation(key, dir)) renderAllyPanel();
}
/* 隊友箭種選單：背包有的寫支數；背包沒有、商店有賣的要開自動購買才能選 */
function allyArrowSelectHtml(a) {
  const cur = allyAmmoId(a), list = allyArrowChoices();
  if (!list.some(c => c.id === cur)) list.unshift({ id: cur, qty: 0, ok: true });
  const opt = c => {
    const d = ITEMS[c.id];
    return `<option value="${c.id}" ${c.id === cur ? 'selected' : ''} ${c.ok || c.id === cur ? '' : 'disabled'}>${d.name}｜ATK ${d.atk || 0}${d.element && d.element !== 'none' ? '・' + ELEMENT_NAMES[d.element] : ''}｜${c.qty ? c.qty.toLocaleString() + ' 支' : c.ok ? '自動購買' : '沒有'}</option>`;
  };
  const has = list.filter(c => c.qty), buy = list.filter(c => !c.qty);
  return `<label>${shopEsc(a._allyName)}用
    <select class="ally-sel ally-arrow-sel" data-slot="${a._slot}" onchange="allyAction(s => setAllyAmmo(s, this.value), '${a._slot}')">
      ${has.length ? `<optgroup label="背包裡有">${has.map(opt).join('')}</optgroup>` : ''}${buy.length ? `<optgroup label="商店有賣">${buy.map(opt).join('')}</optgroup>` : ''}
    </select></label>`;
}
function renderAllyPanel() {
  const el = document.getElementById('ally-panel-body');
  if (!el) return;
  const list = state.allies || [];
  const cands = allyHireCandidates();
  const leaf = ITEMS[ALLY_REVIVE_ITEM];
  const safe = inSafeZone();

  let html = `<div class="ally-side-opt"><span>戰鬥畫面左側顯示隊友血量</span><button class="btn-small" aria-pressed="${allySideOn()}" onclick="toggleAllySide()">${allySideOn() ? '開' : '關'}</button></div>
    <div class="ally-note" id="ally-exp-status"></div>
    <div class="ally-note">隊伍最多 3 人（自己＋${ALLY_MAX} 名自己的角色）。組隊不扣錢。
    ${safe ? '' : '<b>組隊要回安全區</b>，同步與喝水在這裡就能改。'}</div>`;

  html += '<div class="ally-sec">目前隊伍</div>';
  if (!list.length) {
    html += '<div class="ally-empty">還沒有隊友。</div>';
  } else {
    html += list.map(a => {
      const jd = JOB_TREE[a.jobId] || {};
      const away = !allyOnThisMap(a);
      return `<div class="ally-row${away ? ' away' : ''}" data-ally="${a._slot}">
        <span class="ally-row-name">${a._allyName}</span>
        ${allyJobLvHtml(jd.name || a.jobId, a.baseLevel)}
        <span class="ally-kill-exp"></span>
        <div class="ally-row-actions">
        ${isCompanion(a) ? (MATES[a._npc].chat ? `<button class="btn-small" onclick="mateTalk('${a._npc}')">💬 聊天</button>` : '') : `<button class="btn-small ally-revive" onclick="allyAction(reviveAllyBySlot,'${a._slot}')">🍃 扶起</button>
        <button class="btn-small" onclick="allyAction(refreshAlly,'${a._slot}')">同步</button>`}
        <button class="btn-small danger" onclick="allyAction(dismissAlly,'${a._slot}')">退隊</button>
        </div>
      </div>`;
    }).join('');
    html += formationHtml();
  }
  const mates = Object.keys(MATES).filter(id => mateInvitable(id) && (companionOf() || {})._npc !== id);
  const find = mateFindText();
  if (mates.length || find) {
    const full = list.filter(a => !isCompanion(a)).length >= ALLY_MAX;
    html += `<div class="ally-sec">同伴<span class="codex-sec-hint">一次一位，不分經驗；自己的角色優先</span></div>` + mates.map(id => {
      const lv = mateLevel();
      return `<div class="ally-row"><span class="ally-row-name">${MATES[id].name}</span>${allyJobLvHtml(JOB_TREE[mateJobId(MATES[id])].name, lv)}
        <div class="ally-row-actions"><button class="btn-small" ${full || !safe ? 'disabled' : ''} onclick="allyAction(mateInvite,'${id}')">邀請</button></div></div>`;
    }).join('') + (find ? `<div class="ally-note-sm">${find}</div>` : '');
  }
  /* 「其他存檔的角色」在戰鬥地圖預設收起——那邊本來就雇不了，
     展開只是佔掉面板高度（使用者 2026-08-15 指定）。 */
  const free = cands.filter(c => !c.hired);
  const open = allyHireListOpen === null ? safe : allyHireListOpen;
  html += `<div class="ally-sec ally-sec-toggle" onclick="toggleAllyHireList()">
    <span>${open ? '▾' : '▸'} 其他存檔的角色（${free.length}）</span>
    ${safe ? '' : '<span class="codex-sec-hint">回安全區才能組隊</span>'}
  </div>`;
  if (open) {
    html += !free.length
      ? '<div class="ally-empty">沒有其他存檔的角色可以組隊。</div>'
      : free.map(c => `<div class="ally-row">
          <span class="ally-row-name">${c.jobIcon} ${c.name}</span>
          ${allyJobLvHtml(c.jobName, c.baseLevel)}
          <span class="ally-row-hp">存檔 ${Number(c.slot) + 1}</span>
          <div class="ally-row-actions">
          <button class="btn-small" ${!safe || c.blocked ? 'disabled' : ''} title="${c.blocked ? shopEsc(c.blocked) : ''}"
            onclick="allyAction(hireAlly,'${c.slot}')">組隊</button>
          </div>
          ${c.blocked ? `<div class="ally-note-sm">${shopEsc(c.blocked)}</div>` : ''}
        </div>`).join('');
  }

  const cfg = state.allyPotion || {};
  const potOpts = state.inventory
    .filter(r => !r.instanceId && ITEMS[r.item] && (ITEMS[r.item].heal || ITEMS[r.item].healPct))
    .map(r => `<option value="${r.item}" ${cfg.primary === r.item ? 'selected' : ''}>${ITEMS[r.item].name}（${r.qty}）</option>`)
    .join('');
  html += `<div class="ally-sec">隊友喝水<span class="codex-sec-hint">喝的是玩家背包裡的藥水</span></div>
    <div class="ally-opt">
      <label><input type="checkbox" ${cfg.enabled ? 'checked' : ''} onchange="setAllyPotionCfg('enabled', this.checked)">
        隊友 HP 低於
        <input class="ally-num" type="number" min="10" max="95" value="${cfg.hpThreshold || 50}"
          onchange="setAllyPotionCfg('hpThreshold', Math.max(10, Math.min(95, parseInt(this.value) || 50)))">% 時自動喝</label>
      <label>優先喝
        <select class="ally-sel" onchange="setAllyPotionCfg('primary', this.value)">
          <option value="">（不指定）</option>${potOpts}
        </select>
        用完改喝 ${ITEMS[ALLY_POTION_FALLBACK].name}</label>
      <label><input type="checkbox" ${state.autoBuyAllyPotion ? 'checked' : ''} onchange="setAutoBuyAllyPotion(this.checked)">
        藥水用完自動購買</label>
    </div>`;

  /* 隊友的藍水（#105）。隊友開始自己放技能之後 SP 就是消耗品，
     結構跟上面的紅水一模一樣：玩家背包供應、門檻可調、沒了自動買。 */
  const spCfg = state.allySpPotion || {};
  const spOpts = state.inventory
    .filter(r => !r.instanceId && ITEMS[r.item] && (ITEMS[r.item].restoreSp || ITEMS[r.item].restoreSpPct))
    .map(r => `<option value="${r.item}" ${spCfg.primary === r.item ? 'selected' : ''}>${ITEMS[r.item].name}（${r.qty}）</option>`)
    .join('');
  html += `<div class="ally-sec">隊友藍水<span class="codex-sec-hint">要放技能就得有 SP</span></div>
    <div class="ally-opt">
      <label><input type="checkbox" ${spCfg.enabled ? 'checked' : ''} onchange="setAllySpPotionCfg('enabled', this.checked)">
        隊友 SP 低於
        <input class="ally-num" type="number" min="5" max="95" value="${spCfg.spThreshold || 30}"
          onchange="setAllySpPotionCfg('spThreshold', Math.max(5, Math.min(95, parseInt(this.value) || 30)))">% 時自動喝</label>
      <label>優先喝
        <select class="ally-sel" onchange="setAllySpPotionCfg('primary', this.value)">
          <option value="">（不指定）</option>${spOpts}
        </select>
        用完改喝 ${ITEMS[ALLY_SP_POTION_FALLBACK].name}</label>
      <label><input type="checkbox" ${state.autoBuyAllySpPotion ? 'checked' : ''} onchange="setAutoBuyAllySpPotion(this.checked)">
        藍水用完自動購買（一次 ${AUTO_BUY_ALLY_SP_QTY} 瓶）</label>
      <div class="ally-note-sm">隊友的 HP／SP 也會自然回復，公式跟你自己那套一樣。</div>
    </div>`;

  // 隊友的技能設定移到自動戰鬥分頁（T64，使用者 2026-11-19）
  if (list.length) {
    html += `<div class="ally-sec">隊友的自動戰鬥<span class="codex-sec-hint">在自動戰鬥分頁上方切換角色</span></div>
      <div class="ally-opt ally-ab-links">${list.map(a => `<button class="btn-small" onclick="openAllyAutoBattle('${a._slot}')">⚔️ ${a._allyName} 的技能設定</button>`).join('')}</div>`;
  }

  /* 隊友的箭跟藥水同一個規則：射的是玩家背包裡的箭，錢也是玩家出（#93）。
     玩家自己那支自動補箭只在玩家拿弓時才會動，補不到隊友。 */
  html += `<div class="ally-sec">隊友箭矢<span class="codex-sec-hint">射的是玩家背包裡的箭</span></div>
    <div class="ally-opt">
      <label><input type="checkbox" ${state.autoBuyAllyArrow ? 'checked' : ''} onchange="setAutoBuyAllyArrow(this.checked);renderAllyPanel()">
        箭矢少於 ${AUTO_BUY_ALLY_ARROW_THRESHOLD + 1} 支時自動購買（一次 ${AUTO_BUY_ALLY_ARROW_QTY} 支）</label>
      ${allyArrowUsers().map(allyArrowSelectHtml).join('')}
      <div class="ally-stock" id="ally-arrow-stock"></div>
    </div>`;

  html += `<div class="ally-sec">隊友音效</div>
    <div class="ally-opt">
      <label><input type="checkbox" ${state.allySfxOff ? '' : 'checked'} onchange="setAllySfxOff(!this.checked)">
        播放隊友的攻擊／技能音效</label>
      <label>音量
        <input class="ally-range" type="range" min="0" max="100"
          value="${Math.round((state.allySfxRatio != null ? state.allySfxRatio : 0.5) * 100)}"
          oninput="setAllySfxRatio(this.value)">
        <span id="vol-ally-text">${Math.round((state.allySfxRatio != null ? state.allySfxRatio : 0.5) * 100)}%</span>
        <span class="codex-sec-hint">相對於主音效音量</span></label>
    </div>`;

  html += `<div class="ally-sec">倒地與復活</div>
    <div class="ally-opt">
      <label><input type="checkbox" ${state.autoReviveAlly ? 'checked' : ''} onchange="setAutoReviveAlly(this.checked)">
        倒地 ${ALLY_DOWN_REVIVE_CD_SEC} 秒後自動用${leaf.name}扶起</label>
      <label><input type="checkbox" ${state.autoBuyReviveLeaf ? 'checked' : ''} onchange="setAutoBuyReviveLeaf(this.checked)">
        ${leaf.name}少於 ${AUTO_BUY_LEAF_THRESHOLD + 1} 個時自動購買（${leaf.buyPrice.toLocaleString()}z／個）</label>
      <div class="ally-stock" id="ally-leaf-stock"></div>
    </div>`;
  el.innerHTML = html;
  updateAllyPanelLive();
}
function allyBySlot(slot) { return (state.allies || []).find(a => a && String(a._slot) === String(slot)); }
let allyHireListOpen = null;   // null = 照地圖決定（安全區展開、戰鬥圖收起）
function toggleAllyHireList() {
  const safe = inSafeZone();
  allyHireListOpen = !(allyHireListOpen === null ? safe : allyHireListOpen);
  renderAllyPanel();
}

// 每秒只改這幾個會變的數字，不動任何 input／select
function killExpPctLabel(gained, need, capped) {
  if (capped) return '已滿';
  if (!(need > 0)) return '--';
  const pct = (gained || 0) / need * 100;
  if (pct > 0 && pct < 0.01) return '<0.01%';
  return pct.toFixed(2) + '%';
}
function allyJobLvHtml(jobName, baseLevel) {
  const nm = jobName || '—';
  const lv = Number(baseLevel) || 1;
  return `<span class="ally-row-job-lv"><span class="ally-job-name">${nm}</span><span class="ally-job-lvtxt">Lv.${lv}</span></span>`;
}
function emptyKillExpPairHtml() {
  return '<span class="exp-pair"><i>Lv\u00a0</i><b>--</b><i>Job\u00a0</i><b>--</b></span>';
}
function memberKillExpPairHtml(member, quoted) {
  if (!quoted) return emptyKillExpPairHtml();
  const bl = member.baseLevel || 1;
  const jl = member.jobLevel || 1;
  const jd = JOB_TREE[member.jobId] || {};
  const baseCap = typeof baseLevelCapOf === 'function' ? baseLevelCapOf(member.jobId, member) : 250;
  const lv = killExpPctLabel(quoted.base, expToNextBaseLevel(bl), bl >= baseCap);
  const job = killExpPctLabel(quoted.job, expToNextJobLevel(jl, jd.tier || 0), !!(jd.jobLevelMax && jl >= jd.jobLevelMax));
  const lvTxt = lv === '已滿' ? lv : ('+ ' + lv);
  const jobTxt = job === '已滿' ? job : ('+ ' + job);
  return `<span class="exp-pair"><i>Lv\u00a0</i><b>${lvTxt}</b><i>Job\u00a0</i><b>${jobTxt}</b></span>`;
}
let _partyExpPairHold = '';
let _partyExpHoldMap = '';
/* 城裡、沒開遇怪：固定 --。野外兩隻怪中間的空檔沿用上一隻，避免每殺一隻閃一次。 */
function killExpHtmlFor(member) {
  const mapId = (state && state.mapId) || '';
  if (_partyExpHoldMap !== mapId) {
    _partyExpHoldMap = mapId;
    _partyExpPairHold = '';
  }
  const q = previewMemberKill(member);
  if (q) {
    const html = memberKillExpPairHtml(member, q);
    _partyExpPairHold = html;
    return html;
  }
  const hunting = state && state.encounterMode !== 'off' && !(typeof isInTown === 'function' && isInTown());
  if (hunting && _partyExpPairHold) return null;
  return emptyKillExpPairHtml();
}
function writeHtml(el, html) {
  if (!el) return;
  if (html == null) html = el._html || emptyKillExpPairHtml();
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}
function partyExpHeadHtml() {
  let pair = killExpHtmlFor(state);
  if (pair == null) pair = _partyExpPairHold || emptyKillExpPairHtml();
  return `<div>${partyExpStatusText()}</div>${pair}`;
}
function updateAllyPanelLive() {
  if (!allyPanelOpen) return;
  (state.allies || []).forEach(a => {
    const row = document.querySelector(`#ally-panel-body .ally-row[data-ally="${a._slot}"]`);
    if (!row) return;
    const away = !allyOnThisMap(a);
    row.classList.toggle('away', away);
    row.classList.toggle('downed', !!a._downed && !away);
    const ex = row.querySelector('.ally-kill-exp');
    if (ex && ex._map !== state.mapId) { ex._map = state.mapId; ex._html = ''; }
    const et = away
      ? `<span class="ally-away-map">${mapNameOf(allyHomeMap(a))}</span>`
      : killExpHtmlFor(a);
    writeHtml(ex, et);
    const rv = row.querySelector('.ally-revive');
    if (rv) rv.style.display = a._downed && !away ? '' : 'none';
  });
  const status = document.getElementById('ally-exp-status');
  if (status) {
    const t = partyExpHeadHtml();
    writeHtml(status, t);
  }
  const stock = document.getElementById('ally-leaf-stock');
  if (stock) {
    const t = `目前持有 ${getItemQty(ALLY_REVIVE_ITEM)} 個　·　回安全區全隊免費滿血復活`;
    if (stock.textContent !== t) stock.textContent = t;
  }
  const arrow = document.getElementById('ally-arrow-stock');
  if (arrow) {
    // 一位一行：哪位隊友在用哪種箭、玩家背包還剩幾支
    const users = allyArrowUsers();
    const t = !users.length
      ? '目前沒有需要箭矢的隊友。'
      : users.map(a => {
        const id = allyAmmoId(a);
        return `${a._allyName}：${ITEMS[id].name} ${getItemQty(id)} 支`;
      }).join('　·　');
    if (arrow.textContent !== t) arrow.textContent = t;
    // 箭用完自動換了別種：選單跟著改（正在選的不動）
    users.forEach(a => {
      const s = document.querySelector(`.ally-arrow-sel[data-slot="${a._slot}"]`), id = allyAmmoId(a);
      if (s && s !== document.activeElement && s.value !== id) s.value = id;
    });
  }
}

const BATTLE_BUFF_NAMES = {
  aspd: '攻速', atk: '攻擊', def: '防禦', flee: '迴避', gold: '金錢', crit: '暴擊', hit: '命中',
  statpct: '素質', blessing: '祝福', flatstat: '素質', agiflat: 'AGI', lukflat: 'LUK',
  sprate: 'SP回復', poison: '毒', maxroll: '最大傷害', holyweapon: '聖屬', shield: '護盾', magnumfire: '火屬',
  block: '格擋', auraflat: '靈氣', weaponatk: '武器ATK', eledmg_poison: '毒傷',
  meltdown: '凶砍', spawnspeed: '生怪', reflect: '反射', providence: '神祐',
  perfectdodge: '閃避', critdmg: '暴傷', maxhppct: 'HP', maxsppct: 'SP',
  skillcd: '冷卻', exp: '經驗', atkflat: 'ATK', defflat: 'DEF', spcost: '耗SP',
  songelereduce: '耐性', songailresist: '抗性', gemfree: '礦石', dontforgetme: '勿忘我',
  dmgtaken: '減傷', eleweapon: '屬性', eledmg_fire: '火傷', eledmg_water: '水傷',
  eledmg_wind: '風傷', eledmg_earth: '地傷', eleresist: '抗屬',
  // 2026-11-09 補齊（沒有名字時狀態欄會顯示英文）
  allstat: '全素質', gearbonus: '裝備觸發', elearmor: '屬性鎧甲', maxhpflat: 'HP', ailimmune: '免疫', eledmg_: '屬傷', doublecast: '雙重施法',
  devotion: '犧牲', ignoresize: '無視體型', fogwall: '濃霧', gate: '傳送門', defender: '防禦姿態', castcut: '詠唱', memorize: '記憶',
  energycoat: '能量外套', matk: 'MATK', mdefflat: 'MDEF', eledmg_holy: '聖傷', targetele: '屬性', healrecv: '治癒量', aspddelay: '攻速',
  expboost: '經驗加倍', dropboost: '掉寶加倍', jobexpboost: '職業經驗加倍'
};
/* 加成欄浮層的效果文字（T5）：照 buff 的實際欄位寫出加了什麼，不再只印「名稱 +數字」 */
const pctOf = m => Math.round((m - 1) * 100);
const sgn = (v, unit) => (v > 0 ? '+' : '') + v + (unit || '');
const ELE_ZH = e => (typeof ELEMENT_NAMES !== 'undefined' && ELEMENT_NAMES[e]) || e;
/* 同一個 buff 型別有的推固定值（flatBonus）、有的推倍率（mult），兩種都寫出來。
   以前只讀其中一種：聖母之祈福是 DEF +250 固定值、mult 1，顯示成「DEF 0%」（使用者 2026-11-10） */
const flatPct = (label, b, flatUnit) => {
  const parts = [];
  if (b.flatBonus) parts.push(`${label} ${sgn(b.flatBonus, flatUnit)}`);
  if (typeof b.mult === 'number' && Math.abs(b.mult - 1) > 1e-9) parts.push(`${label} ${sgn(pctOf(b.mult), '%')}`);
  return parts.join('、');
};
const BUFF_EFFECT_TEXT = {
  foodstat: b => `${b.buffName || '料理'}：${String(b.stat || '').toUpperCase()} +${b.flatBonus || 0}`,
  blessing: b => `STR/INT/DEX ${sgn(b.strBonus || 0)}`,
  flatstat: b => [b.strBonus ? `STR ${sgn(b.strBonus)}` : '', b.flatBonus ? `ATK ${sgn(b.flatBonus)}` : ''].filter(Boolean).join('、'),
  statpct: b => `DEX/AGI ${sgn(Math.round(b.mult * 100), '%')}`,
  agiflat: b => flatPct('AGI', b),
  lukflat: b => flatPct('LUK', b),
  allstat: b => flatPct('全素質', b),
  hit: b => flatPct('命中', b),
  crit: b => flatPct('暴擊', b),
  maxhpflat: b => flatPct('MaxHP', b),
  maxhppct: b => `MaxHP ${sgn(b.flatBonus, '%')}`,
  maxsppct: b => `MaxSP ${sgn(b.flatBonus, '%')}`,
  atk: b => flatPct('ATK', b),
  def: b => flatPct('DEF', b),
  matk: b => flatPct('MATK', b),
  flee: b => flatPct('迴避', b),
  aspd: b => flatPct('攻速', b),
  sprate: b => `SP 回復 ×${b.mult}`,
  spcost: b => `SP 消耗 ${sgn(b.flatBonus, '%')}`,
  exp: b => `經驗 ${sgn(b.flatBonus, '%')}`,
  atkflat: b => flatPct('ATK', b),
  defflat: b => flatPct('DEF', b),
  eleweapon: b => `武器屬性：${ELE_ZH(b.element)}`,
  elearmor: b => `鎧甲屬性：${ELE_ZH(b.element)}`,
  holyweapon: () => `武器屬性：${ELE_ZH('holy')}`,
  ignoresize: () => '攻擊不受體型影響',
  maxroll: () => '武器傷害固定最大值',
  poison: () => '武器塗毒',
  auraflat: b => `ATK ${sgn(b.flatBonus)}（無視防禦）`,
  meltdown: b => `攻擊時機率破壞武器 ${b.atkChance}%／防具 ${b.defChance}%`,
  spawnspeed: b => `生怪速度 ${sgn(pctOf(b.mult), '%')}`,
  targetele: b => `對 ${(b.elements || []).map(ELE_ZH).join('／')}屬性${(b.races || []).length ? '、' + b.races.map(r => (typeof RACE_LABELS !== 'undefined' && RACE_LABELS[r]) || r).join('／') + '種族' : ''}傷害 ${sgn(b.pct, '%')}`,
  healrecv: b => `受到治癒 ${sgn(pctOf(b.mult), '%')}`,
  devotion: b => `替隊友承受傷害（${b.targetPlayerPct}%）`,
  providence: b => `受惡魔種族／聖屬性傷害 −${b.reducePct}%`,
  gemfree: b => `${b.flatBonus}% 不消耗礦石`,
  songelereduce: b => `屬性耐性 ${sgn(b.flatBonus, '%')}`,
  songailresist: b => `異常狀態抗性 ${sgn(b.flatBonus, '%')}`,
  weaponatk: b => flatPct('武器 ATK', b),
  dmgtaken: b => `受到傷害 ${sgn(pctOf(b.mult), '%')}`,
  magnumfire: b => `武器攻擊力追加 ${Math.round((b.flatBonus || 0) * 100)}% 火屬性傷害（普攻、物理技能）`,
  dontforgetme: b => `周圍敵人攻速 −${b.flatBonus}%`,
  reflect: b => `反射近戰傷害 ${b.flatBonus}%`,
  gold: b => `金錢 ${sgn(pctOf(b.mult), '%')}`,
  eleresist: b => `受${ELE_ZH(b.element)}屬性傷害 −${b.reducePct}%`,
  gearbonus: b => Object.keys(b.bonus || {}).map(k => formatCardBonus(k, b.bonus[k], b.bonus)).filter(Boolean).join('、') || '裝備加成',
  sacrifice: b => `捨命攻擊剩 ${b.charges} 次（每次扣 HP ${b.hpCostPct}%）`,
  fogwall: () => '遠程普攻傷害 −75%',
  doublecast: b => `雙倍投擲 ${b.flatBonus}%`,
  block: b => `格擋 ${b.flatBonus}%`,
  reject: b => `霸王魂 ${b.flatBonus}%（剩 ${b.charges} 次）`,
  gate: b => { const sk = SKILLS[b.skillId]; return `${sk ? sk.name.split(' ')[0] : '技能'}效果中`; },
  defender: b => `遠距離物理傷害 −${b.flatBonus}%`,
  memorize: b => `變動詠唱減半（剩 ${b.charges} 次）`,
  energycoat: () => '依 SP 減傷 6~30%',
  aspddelay: b => `攻擊後延遲 −${b.flatBonus}%`,
  castcut: b => `變動詠唱 −${b.flatBonus}%`,
  acdcut: b => `技能後延遲 −${b.flatBonus}%`,
  mdefflat: b => flatPct('MDEF', b),
  ailimmune: b => `免疫${(typeof MON_AILMENTS !== 'undefined' && MON_AILMENTS[b.ailType] && MON_AILMENTS[b.ailType].name) || b.ailType}`,
};
function buffEffectLine(b) {
  const remain = Math.max(0, Math.ceil((b.msRemaining || 0) / 1000));
  let text = '';
  const eleDmg = /^eledmg_(\w+)$/.exec(b.type || '');
  if (BUFF_EFFECT_TEXT[b.type]) text = BUFF_EFFECT_TEXT[b.type](b);
  else if (eleDmg) text = `${ELE_ZH(eleDmg[1])}屬性傷害 ${sgn(pctOf(b.mult), '%')}`;
  if (!text) {
    const name = BATTLE_BUFF_NAMES[b.type] || b.type;
    text = name + ' ' + (b.flatBonus ? '+' + b.flatBonus : (typeof b.mult === 'number' && b.mult !== 1 ? '×' + b.mult.toFixed(2) : '啟動中'));
  }
  return text + '　' + remain + '\u00a0秒';   // 不換行空白：數字和「秒」不會被拆成兩行
}
/* 同一個技能給的多個效果收成一格。沒有 skillId 的（藥水之類）仍各佔一格。 */
function buffChipGroups(list) {
  const order = [];
  const map = new Map();
  list.forEach(b => {
    const key = buffChipKey([b]);
    if (!map.has(key)) { map.set(key, []); order.push(key); }
    map.get(key).push(b);
  });
  return order.map(k => map.get(k));
}
function buffChipKey(group) {
  const b = group[0];
  // 素質料理每種素質各一格
  return b.skillId ? ('s:' + b.skillId) : ('t:' + (b.type || '') + (b.stat ? ':' + b.stat : ''));
}
function buffChipRemain(group) {
  return group.reduce((m, b) => Math.max(m, Math.ceil((b.msRemaining || 0) / 1000)), 0);
}
/* T31：技能各級數值表（比照官方技能說明）。
   欄位：技能資料裡逐級的數值陣列＋官方詠唱／後延遲／冷卻（SKILL_CAST，跟實際施放同一份）。
   全是 0 的欄不列；沒有中文標籤的欄位不列（多半是內部用）。 */
const SKILL_LV_COLS = {
  mult: ['倍率', v => Math.round(v * 100) + '%'], mult2: ['倍率2', v => Math.round(v * 100) + '%'],
  hits: ['段數'], duration: ['持續', v => v + 's'], successChance: ['成功率', v => v + '%'],
  procChance: ['機率', v => v + '%'], chance: ['機率', v => v + '%'], stunChance: ['暈眩率', v => v + '%'],
  stunSec: ['暈眩', v => v + 's'], ailChance: ['異常率', v => v + '%'], ailSec: ['異常', v => v + 's'],
  rootSec: ['定身', v => v + 's'], statBonus: ['素質'], strBonus: ['STR'], intBonus: ['INT'], lukBonus: ['LUK'],
  allStat: ['全素質'], atkFlat: ['ATK'], watkFlat: ['武器ATK'], matkPct: ['MATK', v => v + '%'],
  matkUpPct: ['MATK', v => v + '%'], hitBonus: ['命中'], hitFlat: ['命中'], fleeFlat: ['迴避'],
  critFlat: ['爆擊'], critBonus: ['爆擊'], defFlat: ['DEF'], defPct: ['DEF', v => v + '%'],
  aspdPct: ['攻速', v => v + '%'], aspdFlat: ['攻速'], maxHpPct: ['MaxHP', v => v + '%'],
  maxHpFlat: ['MaxHP'], maxSpPct: ['MaxSP', v => v + '%'], healPct: ['治癒', v => v + '%'],
  healPerTick: ['每次回復'], shieldCharges: ['次數'], shieldCapacityPct: ['吸收', v => v + '%MaxHP'],
  blockChance: ['格擋率', v => v + '%'], reflectPct: ['反射', v => v + '%'], revivePct: ['復活 HP', v => v + '%'],
  slowPct: ['減速', v => v + '%'], castCutPct: ['詠唱減', v => v + '%'], delayCutPct: ['延遲減', v => v + '%'],
  zenyCost: ['Zeny'], hpCost: ['HP 消耗'], doubleAttackChance: ['連擊率', v => v + '%'],
};
const SKILL_DAMAGE_TYPES = ['damage', 'damage_aoe', 'magic', 'magic_aoe', 'damage_multihit', 'damage_multi', 'ground_trap',
  'field_aoe_magic', 'field_phys_aoe', 'bomb_random'];
// 非攻擊技能的 mult 代表什麼：[欄名, 顯示]
const SKILL_MULT_AS = {
  as_left: ['左手傷害', v => v + '%'], as_right: ['右手傷害', v => v + '%'],
  ac_owl: ['DEX', v => '+' + v], ac_vulture: ['命中', v => '+' + v], ac_concentration: ['AGI／DEX', v => '+' + Math.round(v * 100) + '%'],
  sm_sword: ['ATK', v => '+' + v], sm_twohand: ['ATK', v => '+' + v], kn_spearmastery: ['ATK', v => '+' + v],
  al_demonbane: ['ATK', v => '+' + v], al_dp: ['DEF', v => '+' + v], tf_miss: ['迴避', v => '+' + v],
  mg_srecovery: ['SP 回復', v => '+' + v], sm_recovery: ['HP 回復', v => '+' + v], tf_steal: ['偷竊率', v => v + '%'],
  mc_discount: ['折扣', v => Math.round((1 - v) * 100) + '%'], mc_overcharge: ['加價', v => Math.round((v - 1) * 100) + '%'],
  ht_steelcrow: ['獵鷹傷害', v => '+' + v], al_heal: ['治癒倍率', v => Math.round(v * 100) + '%'], nv_firstaid: ['回復倍率', v => Math.round(v * 100) + '%'],
};
/* 增益（buffList）每級不同的效果：label「物理傷害 +{v}%」拆成欄名「物理傷害」、數值「+100%」。
   只列基礎值；素質、課程的加成寫在技能說明 */
function skillBuffCols(sk) {
  return (sk.buffList || []).filter(e => e.label && Array.isArray(e.val) && (e.lv || new Set(e.val).size > 1)).map(e => {
    const m = e.label.match(/^(.*?)（?(?:基礎 )?([+−]?)\{v\}([^\s）]*)）?(.*)$/);
    if (!m) return null;
    const [, pre, sign, unit, post] = m;
    return { label: [pre.trim(), post.replace(/^ 顆/, '').trim()].filter(Boolean).join(' ').replace(' 、', '、'), eff: true,
      val: i => e.lv && e.lv !== i + 1 ? '' : sign + Math.round(e.val[Math.min(i, e.val.length - 1)] * 10) / 10 + unit };
  }).filter(Boolean);
}
function skillLevelTableHtml(sk) {
  const n = sk.maxLv || 1;
  if (n < 2) return '';
  const sec = ms => ms ? (ms / 1000).toFixed(ms % 1000 ? 1 : 0) + 's' : '';
  const pick = (arr, i) => Array.isArray(arr) ? arr[Math.min(i, arr.length - 1)] : arr;
  const row = typeof skillCastRow === 'function' ? skillCastRow(sk.id) : null;
  // 每欄 val(i) 回傳顯示字串，0／沒有回傳 ''
  const cols = [];
  /* mult／mult2 只有攻擊技能才是「傷害倍率」。非攻擊技能的 mult 是各自的參數（使用者 2026-11-09：
     左手修練顯示 8000%、鶚梟之眼顯示 1000%），有對照的照對照寫，沒有的不顯示 */
  const isDamage = SKILL_DAMAGE_TYPES.includes(sk.type);
  const multAs = SKILL_MULT_AS[sk.id];
  if (!isDamage && multAs && Array.isArray(sk.mult)) cols.push({ label: multAs[0], val: i => { const v = pick(sk.mult, i); return v ? String(multAs[1](v)) : ''; } });
  for (const [k, [label, fmt]] of Object.entries(SKILL_LV_COLS)) {
    if (!Array.isArray(sk[k]) || typeof sk[k][0] !== 'number') continue;
    if ((k === 'mult' || k === 'mult2') && (!isDamage || sk.misc)) continue;
    cols.push({ label: k === 'zenyCost' && sk.bottleItems ? '沒瓶子時 Zeny' : label, val: i => { const v = pick(sk[k], i); return v ? String(fmt ? fmt(v) : v) : ''; } });
  }
  cols.push(...skillBuffCols(sk));
  cols.push({ label: 'SP', val: i => String(pick(sk.spCost, i) || 0) });
  if (row) {
    cols.push({ label: '詠唱', val: i => {
      const v = sec(pick(row.castTime, i) || 0), f = sec(pick(row.fixedCastTime, i) || 0);
      return f ? `${v || '0s'}＋固定${f}` : v;
    } });
    cols.push({ label: '後延遲', val: i => sec(pick(row.afterCastDelay, i) || 0) });
    cols.push({ label: '冷卻', val: i => sec(pick(row.cooldown, i) || 0) });
  }
  const shown = cols.filter(c => Array.from({ length: n }, (_, i) => c.val(i)).some(Boolean));
  if (!shown.length) return '';
  const cur = (state.learnedSkills || {})[sk.id] || 0;
  const head = `<tr><th>Lv</th>${shown.map(c => `<th${c.eff ? ' class="eff"' : ''}>${c.label}</th>`).join('')}</tr>`;
  const body = Array.from({ length: n }, (_, i) =>
    `<tr${i + 1 === cur ? ' class="cur"' : ''}><td>${i + 1}</td>${shown.map(c => `<td>${c.val(i) || '-'}</td>`).join('')}</tr>`).join('');
  return `<details class="skill-lv-table"><summary>各級數值</summary><table>${head}${body}</table></details>`;
}

/* 原版技能圖示（images/skills/<技能 id>.png，scripts/gen_skill_icons.js 產生） */
function skillIconHtml(sk, cls) {
  if (!sk || !sk.id || !SKILLS[sk.id]) return '';
  return `<img class="skill-icon${cls ? ' ' + cls : ''}" src="images/skills/${sk.id}.png" alt="" loading="lazy">`;
}
/* 加成欄圖示：原版狀態圖 → 該技能的圖示 → 沒有就回空字串（改顯示文字） */
function buffChipIconSrc(group) {
  const b = group[0];
  const key = b.skillId || ('type_' + (b.type || ''));
  if (typeof SKILL_STATUS_ICONS !== 'undefined' && SKILL_STATUS_ICONS.has(key)) return `images/skills/status/${key}.png`;
  if (b.skillId && SKILLS[b.skillId]) return `images/skills/${b.skillId}.png`;
  if (b.itemId && ITEMS[b.itemId]) return itemImgSrc(b.itemId);   // 料理等道具增益用道具圖
  return '';
}
function buffChipLabel(group) {
  const b = group[0];
  if ((b.skillId || b.buffName) && typeof buffSourceLabel === 'function') return buffSourceLabel(b);
  return BATTLE_BUFF_NAMES[b.type] || '增益效果';
}
function pdebuffChipRemain(key) {
  const b = state.pdebuff && state.pdebuff[key];
  if (!b) return 0;
  return Math.max(0, Math.ceil((b.until - gameNow()) / 1000));
}
function pdebuffChipLabel(key) {
  return (PLAYER_DEBUFF_META[key] && PLAYER_DEBUFF_META[key].name) || key;
}
function pdebuffChipTip(key) {
  const v = typeof pDebuff === 'function' ? pDebuff(key) : 0;
  const unit = key === 'fleeFlat' ? '' : '%';
  const remain = pdebuffChipRemain(key);
  return `${pdebuffChipLabel(key)} ${v > 0 ? '+' : ''}${v}${unit}\n${remain}\u00a0秒`;
}
function pdebuffChipIcon(key) {
  return (PLAYER_DEBUFF_META[key] && PLAYER_DEBUFF_META[key].icon) || '🔻';
}
function buffChipTip(group) {
  let head = (group[0].skillId && typeof buffSourceLabel === 'function') ? buffSourceLabel(group[0]) : '';
  const ens = group[0].ensemble;
  if (head && ens) head += ens === 'duo' ? '\n（雙人合奏・完整）' : '\n（單人合奏・減半）';
  const body = group.map(buffEffectLine).join('\n');
  return head ? head + '\n' + body : body;
}
/* 狀態圖示釘在戰鬥畫面右上，先往下排，排滿再往左開一欄。
   一欄能放幾個看戰鬥區高度，沒有寫死個數。 */
let buffTipKey = '';
let buffTipText = '';
let buffTipSticky = false;
let buffTipTimer = 0;
function paintBuffTip() {
  const host = document.getElementById('battle-buffs');
  if (!host) return;
  host.querySelectorAll('.buff-chip.on').forEach(n => n.classList.remove('on'));
  let tip = host.querySelector('.buff-tip');
  if (!buffTipText) { if (tip) tip.remove(); return; }
  const btn = buffTipKey && host.querySelector('.buff-chip[data-key="' + buffTipKey + '"]');
  if (btn) btn.classList.add('on');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'buff-tip';
    host.appendChild(tip);
  }
  tip.textContent = buffTipText;
}
function openBuffTip(btn, sticky) {
  buffTipText = btn.getAttribute('data-tip') || '';
  buffTipKey = btn.getAttribute('data-key') || '';
  if (sticky) {
    buffTipSticky = true;
    clearTimeout(buffTipTimer);
    buffTipTimer = setTimeout(() => {
      buffTipSticky = false;
      buffTipText = '';
      buffTipKey = '';
      paintBuffTip();
    }, 3200);
  }
  paintBuffTip();
}
function leaveBuffTip() {
  if (buffTipSticky) return;
  buffTipText = '';
  buffTipKey = '';
  paintBuffTip();
}
/* 箭矢格：圖＋剩餘支數（千以上縮成 1.2k），剩 AUTO_BUY_ARROW_THRESHOLD 支以下變紅；沒選箭種顯示 ⚠ */
const ammoChipLow = n => n <= (typeof AUTO_BUY_ARROW_THRESHOLD !== 'undefined' ? AUTO_BUY_ARROW_THRESHOLD : 50);
const ammoChipShort = n => n >= 10000 ? Math.floor(n / 1000) + 'k' : n >= 1000 ? (Math.floor(n / 100) / 10) + 'k' : String(n);
function ammoChipTip(id, n) {
  const def = id && ITEMS[id];
  return (def ? `${def.name} 剩 ${n.toLocaleString()} 支` : '沒有裝備箭矢') + (state.autoBuyArrow ? `\n剩 ${AUTO_BUY_ARROW_THRESHOLD} 支以下自動補` : '\n自動補箭沒開');
}
function ammoChipHtml(id, n) {
  const def = id && ITEMS[id];
  const esc = ammoChipTip(id, n).replace(/&/g, '＆').replace(/"/g, '＂').replace(/</g, '＜').replace(/\n/g, '&#10;');
  const face = def ? `<img class="buff-chip-img" src="${itemImgSrc(id)}" alt="">` : '🏹';
  return `<button type="button" class="buff-chip ammo${ammoChipLow(n) ? ' low' : ''}" data-key="ammo" data-tip="${esc}" onclick="openBuffTip(this, true)" onmouseenter="openBuffTip(this, false)" onmouseleave="leaveBuffTip()">${face}<span class="buff-chip-t">${def ? ammoChipShort(n) : '⚠'}</span></button>`;
}
function updateBuffCountdown() {
  const el = document.getElementById('battle-buffs');
  if (!el || !state) return;
  const list = state.buffs || [];
  const debKeys = typeof pDebuffList === 'function' ? pDebuffList() : [];
  // 異常狀態與氣球體也放這一欄（以前在 HUD，出現／消失會讓整個畫面上下跳）
  const ailKeys = typeof playerAilList === 'function' ? playerAilList() : [];
  const spirits = state.spiritsMax > 0 ? Math.min(state.spirits || 0, state.spiritsMax) : -1;
  // 箭矢剩餘（使用者 2026-12-21）：拿弓／樂器／鞭時放在這一欄最前面
  const ammoId = typeof needsAmmo === 'function' && needsAmmo() ? (getEquippedAmmoId() || '') : null;
  const ammoN = ammoId != null ? getAmmoCount() : 0;
  if (!list.length && !debKeys.length && !ailKeys.length && spirits < 0 && ammoId == null) {
    if (el.childElementCount) el.innerHTML = '';
    buffTipText = '';
    return;
  }
  const groups = buffChipGroups(list);
  const sig = groups.map(g => {
    const key = buffChipKey(g);
    const remain = buffChipRemain(g);
    return key + ':' + remain + ':' + g.map(b => b.type).join(',');
  }).join('|') + '|D:' + debKeys.map(k => k + ':' + pdebuffChipRemain(k)).join(',')
    + '|A:' + ailKeys.map(t => t + ':' + Math.ceil((state.playerAil[t] - gameNow()) / 1000)).join(',') + '|S:' + spirits
    + '|M:' + ammoId + ':' + ammoChipLow(ammoN);
  /* 箭數每一箭都在變（攻速 190 一秒 5～6 支）：只改那一格的數字，不整欄重畫（使用者 2026-12-21：怕頻繁更新造成負擔） */
  if (el.dataset.sig === sig) {
    const t = ammoId != null && el.querySelector('.buff-chip.ammo .buff-chip-t');
    if (t && ITEMS[ammoId]) {
      const txt = ammoChipShort(ammoN);
      if (t.textContent !== txt) t.textContent = txt;
      t.parentNode.dataset.tip = ammoChipTip(ammoId, ammoN);
    }
    return;
  }
  el.dataset.sig = sig;
  let html = groups.map(g => {
    const label = buffChipLabel(g);
    const remain = buffChipRemain(g);
    const tip = buffChipTip(g).replace(/&/g, '＆').replace(/"/g, '＂').replace(/</g, '＜').replace(/\n/g, '&#10;');
    const key = buffChipKey(g).replace(/"/g, '');
    const src = buffChipIconSrc(g);
    const face = src ? `<img class="buff-chip-img" src="${src}" alt="">` : label.slice(0, 1);
    return `<button type="button" class="buff-chip" data-key="${key}" data-tip="${tip}" onclick="openBuffTip(this, true)" onmouseenter="openBuffTip(this, false)" onmouseleave="leaveBuffTip()">${face}<span class="buff-chip-t">${remain}</span></button>`;
  }).join('');
  html += debKeys.map(k => {
    const remain = pdebuffChipRemain(k);
    const tip = pdebuffChipTip(k).replace(/&/g, '＆').replace(/"/g, '＂').replace(/</g, '＜').replace(/\n/g, '&#10;');
    const key = ('d:' + k).replace(/"/g, '');
    return `<button type="button" class="buff-chip debuff" data-key="${key}" data-tip="${tip}" onclick="openBuffTip(this, true)" onmouseenter="openBuffTip(this, false)" onmouseleave="leaveBuffTip()">${pdebuffChipIcon(k)}<span class="buff-chip-t">${remain}</span></button>`;
  }).join('');
  const esc = t => t.replace(/&/g, '＆').replace(/"/g, '＂').replace(/</g, '＜');
  html = ailKeys.map(t => {
    const a = PLAYER_AILMENTS[t];
    const sec = Math.max(0, Math.ceil((state.playerAil[t] - gameNow()) / 1000));
    return `<button type="button" class="buff-chip ailment" data-key="a:${t}" data-tip="${esc(a.name)}（剩 ${sec} 秒）" onclick="openBuffTip(this, true)" onmouseenter="openBuffTip(this, false)" onmouseleave="leaveBuffTip()">${a.icon}<span class="buff-chip-t">${sec}</span></button>`;
  }).join('') + html;
  if (ammoId != null) html = ammoChipHtml(ammoId, ammoN) + html;
  if (spirits >= 0) {
    html += `<button type="button" class="buff-chip" data-key="spirits" data-tip="氣球體 ${spirits}/${state.spiritsMax}" onclick="openBuffTip(this, true)" onmouseenter="openBuffTip(this, false)" onmouseleave="leaveBuffTip()">🔵<span class="buff-chip-t">${spirits}</span></button>`;
  }
  // 圖示沒增減就只改秒數和說明，不整欄重建
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const next = [...tpl.content.children], old = [...el.children];
  if (next.length === old.length && next.every((n, i) => n.dataset.key === old[i].dataset.key && n.className === old[i].className)) {
    next.forEach((n, i) => {
      if (old[i].dataset.tip !== n.dataset.tip) old[i].dataset.tip = n.dataset.tip;
      setTxt(old[i].querySelector('.buff-chip-t'), n.querySelector('.buff-chip-t').textContent);
    });
  } else el.replaceChildren(...next);
  paintBuffTip();
}

function renderAll() {
  renderTopBar();
  renderMonster();
  switchTab(activeTab);
  renderLog();
}

const TAB_GROUP = {
  map: 'fight', autobattle: 'fight', quests: 'fight',
  character: 'grow', skills: 'grow', jobtree: 'grow',
  inventory: 'gear', equip: 'gear',
  codex: 'social', pets: 'social', guild: 'social', titles: 'social'
};
const TAB_GROUP_FIRST = { fight: 'map', grow: 'character', gear: 'inventory', social: 'codex' };
function setTabGroup(g) {
  const nav = document.querySelector('.tab-nav');
  if (nav) {
    nav.classList.remove('group-fight', 'group-grow', 'group-gear', 'group-social');
    nav.classList.add('group-' + g);
  }
  document.querySelectorAll('.tab-group-btn').forEach(b => b.classList.toggle('active', b.dataset.group === g));
}
/* 點大分類回到上次在這個分類開的分頁（M2，使用者 2026-12-06）；沒開過才用第一個 */
const lastTabOfGroup = {};
function openTabGroup(g) {
  const first = lastTabOfGroup[g] || TAB_GROUP_FIRST[g];
  if (first) switchTab(first);
  else setTabGroup(g);
}
function closeHudMenu() {
  const m = document.getElementById('hud-menu');
  if (m) m.classList.add('hidden');
}
function toggleHudMenu(ev) {
  if (ev) ev.stopPropagation();
  const m = document.getElementById('hud-menu');
  if (!m) return;
  m.classList.toggle('hidden');
}
document.addEventListener('click', closeHudMenu);
function switchTab(name) {
  const prevTab = activeTab;
  activeTab = name;
  equipCardSlot = null;   // 換分頁就離開插卡模式
  if (TAB_GROUP[name]) { setTabGroup(TAB_GROUP[name]); lastTabOfGroup[TAB_GROUP[name]] = name; }
  bagTipPinned = false;
  hideEquipTooltip();
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${name}`));
  if (name === 'map') renderMapTab();
  if (name === 'autobattle') renderAutoBattleTab();
  if (name === 'skills') renderSkillsTab();
  if (name === 'equip') renderEquipTab();
  if (name === 'inventory') { invRecentMark(); renderInventoryTab(); }
  if (name === 'jobtree') renderJobTree();
  if (name === 'character') renderCharacterTab();
  if (name === 'codex') renderCodexTab();
  if (name === 'attendance') renderAttendanceTab();
  if (name === 'quests') renderQuestsTab();
  if (name === 'pets') renderPetsTab();
  if (name === 'guild') renderGuildTab();
  if (name === 'titles') renderTitleTab();
  if (name !== 'equip') syncEquipStatFloat();
  if (prevTab !== name) alignTabTop();
}
/* 手機：分頁列黏在頂端時換頁，捲回新分頁的開頭（不然會停在上一頁捲到的高度、看到新分頁中段） */
function alignTabTop() {
  if (window.innerWidth > 860 || document.body.classList.contains('manual-play')) return;
  const wrap = document.querySelector('.tab-nav-wrap');
  const box = document.querySelector('.tab-content');
  if (!wrap || !box) return;
  const gap = box.getBoundingClientRect().top - wrap.getBoundingClientRect().bottom;
  if (wrap.getBoundingClientRect().top <= 0 && Math.abs(gap) > 1) window.scrollBy(0, gap);
}

function pct(a, b) { return Math.max(0, Math.min(100, (a / b) * 100)); }
function expPctLabel(cur, need) {
  if (!(need > 0)) return '100.00';
  const p = Math.max(0, Math.min(100, (cur || 0) / need * 100));
  return p.toFixed(2);
}

/* 內容沒變就不寫：重寫一樣的字也會讓整個版面重算一次（手機實測，2026-12-29） */
function setTxt(el, t) { if (el && el.textContent !== t) el.textContent = t; }
function renderTopBar() {
  const job = currentJob();
  const bCap = state.baseLevel >= baseLevelCapOf();
  const jCap = state.jobLevel >= job.jobLevelMax;
  const bPct = bCap ? '100.00' : expPctLabel(state.baseExp, expToNextBaseLevel(state.baseLevel));
  const jPct = jCap ? '100.00' : expPctLabel(state.jobExp, expToNextJobLevel(state.jobLevel, job.tier));
  setTxt(document.getElementById('hud-name'), state.name);
  paintMyTitle();
  setTxt(document.getElementById('hud-job'), `${job.name} Lv. ${state.baseLevel} ( ${bPct}% ) / JLv. ${state.jobLevel} (${jPct}%)`);
  setTxt(document.getElementById('hud-gold'), `Zeny : ${Number(state.gold || 0).toLocaleString()}`);
  const cashEl = document.getElementById('hud-cash');
  setTxt(cashEl, `💎 ${cashPoints().toLocaleString()}`);
  paintHudBar('hud-hp-bar', 'hud-hp-text', 'hud-hp-pct', state.hp, state.maxHp);
  paintHudBar('hud-sp-bar', 'hud-sp-text', 'hud-sp-pct', state.sp, state.maxSp);
  syncQuestTabDot();

  const jobBtn = document.getElementById('btn-jobchange-alert');
  const canAny = job.next.some(canJobChange);
  jobBtn.classList.toggle('hidden', !canAny);

  // 異常狀態、臨時減益、氣球體都改在戰鬥畫面右側的狀態欄（updateBuffCountdown）；HUD 那一排清空不用
  const ailEl = document.getElementById('hud-ail');
  if (ailEl && ailEl.innerHTML) ailEl.innerHTML = '';
}

function paintHudBar(barId, textId, pctId, val, max) {
  const m = Math.max(0, max || 0);
  const v = Math.max(0, Math.floor(val || 0));
  const p = m > 0 ? Math.max(0, Math.min(100, v / m * 100)) : 0;
  const bar = document.getElementById(barId);
  const text = document.getElementById(textId);
  const pctEl = document.getElementById(pctId);
  if (bar) {
    bar.style.width = p + '%';
    bar.classList.toggle('low', p < 25);
  }
  setTxt(text, `${v} / ${Math.floor(m)}`);
  setTxt(pctEl, `${Math.round(p)}%`);
}

// 根據職業+性別更新玩家圖片與攻擊動畫
let animTimer = null;
let animFrameIdx = 0;
let animFrameImages = {};   // { key: Image[] }
let animFramesLoaded = {};  // { key: boolean }
let animating = false;
let animCanvas = null;
let animCanvasCtx = null;
let currentAnimKey = null;
/* 目前這個角色「該有」的普攻動作 key。currentAnimKey 播施放姿勢時會暫時指到別組，
   所以判斷「圖需不需要換」一律看這個，不然施放到一半會被 updatePlayerSprite 打斷。 */
let baseAnimKey = null;

/* 騎乘圖（#73）：拿槍就換一組騎在坐騎上的動作。
   官方能騎大嘴鳥的本來就只有騎士線與十字軍線，所以只列這幾個職業。
   值是「去借誰的圖」——騎士與十字軍本體沒有畫騎乘圖，借騎士領主那組大嘴鳥；
   皇家禁衛隊那組騎的是獅鷲不是大嘴鳥，所以沒讓十字軍借它。
   哪天補了專屬的圖，把值改成自己的職業 id 就好，其餘不用動。 */
const MOUNT_SPRITE_JOBS = {
  knight:     'lordknight',
  crusader:   'lordknight',
  lordknight: 'lordknight',
  paladin:    'lordknight',
  runeknight: 'runeknight',
  royalguard: 'royalguard',
};
const MOUNT_WEAPON_CATS = ['spear1', 'spear2'];

/* 沒有自己的圖、直接借別人的職業。超級新手官方本來就是穿新手服的，借新手那組剛好。
   沒列在這裡又沒有圖的職業會退回 player_swordsman.svg 那張靜圖。 */
const SPRITE_ALIAS = { supernovice_e: 'supernovice' };   // 2026-12-04：超級初心者改用 grf 真圖（js/paperdoll_jobs.js）；進階終極初學者官方同一套身體
// 舊立繪（images/frames）沒有超級初心者，紙娃娃不能用時才走這條，借初心者
const FRAME_ALIAS = { supernovice: 'novice', supernovice_e: 'novice' };
/* 三轉的立繪（#111 → #119）。

   #111 當時 `images/frames/` 底下一張三轉的圖都沒有，所以整批借母職的
   （不借會退回 player_swordsman.svg 那張靜圖，盧恩騎士長得像新手劍士）。
   2026-08-18 使用者把十二個三轉的圖補齊了，那條「全部借母職」的規則
   **反而會壓過新圖**——別名優先於同名資料夾。

   十三個三轉現在**全部有自己的圖**（漂流者是 wanderer_female——
   那條線官方就是女性專屬，`genderLock: 'female'`，本來就沒有男版），
   所以整條規則直接拿掉，不留白名單。

   之後若新增沒有圖的職業，在上面那張 SPRITE_ALIAS 手動補一筆就好。 */

// 現在該不該播騎乘圖？回傳要借哪個職業的圖，沒有就 null
function mountSpriteJobFor(jobId) {
  const src = MOUNT_SPRITE_JOBS[jobId];
  if (!src) return null;
  if (typeof aspdCategoryOf !== 'function') return null;
  const cat = aspdCategoryOf(getEquipBaseItemId('weapon'));
  return MOUNT_WEAPON_CATS.includes(cat) ? src : null;
}

function getAnimKey() {
  const job = currentJob();
  const gender = (state && state.gender) || 'male';
  const mount = mountSpriteJobFor(job.id);
  if (mount) return `${mount}_${gender}_mount`;
  return `${FRAME_ALIAS[job.id] || SPRITE_ALIAS[job.id] || job.id}_${gender}`;
}

function updatePlayerSprite() {
  const img = document.getElementById('player-img');
  if (!img) return;
  /* 紙娃娃在場時這張靜圖必須保持隱藏。
     載圖的 Promise 若在紙娃娃起來之後才回來，會把 display 清掉，
     player_swordsman.svg 就疊在紙娃娃後面。 */
  if (bfPaper || bfPlayerSheet) {
    img.style.display = 'none';
    if (animCanvas) animCanvas.style.display = 'none';
    return;
  }
  const key = getAnimKey();

  /* 已經在播這一組就什麼都不做。
     這個 early return 是換武器能即時換圖的前提——有了它這個函式才便宜到可以每個
     tick 呼叫（見 onTickUI），不然得在每一個會動到裝備的地方各補一次呼叫，
     而自動裝備、賣掉身上的裝備那些路徑遲早會漏掉一條。 */
  if (key === baseAnimKey && animCanvas && animCanvas.style.display !== 'none') return;
  if (bfPlayerSheet) return;

  if (animFramesLoaded[key]) {
    showAnimCanvas(key);
    return;
  }
  if (animFramesLoaded[key] === false) {
    if (animCanvas) animCanvas.style.display = 'none';
    img.style.display = '';
    img.src = 'images/player_swordsman.svg';
    return;
  }
  loadAnimFrames(key).then(() => {
    if (bfPaper || bfPlayerSheet) {
      img.style.display = 'none';
      if (animCanvas) animCanvas.style.display = 'none';
      return;
    }
    if (animFrameImages[key] && animFrameImages[key].length) {
      showAnimCanvas(key);
    } else {
      if (animCanvas) animCanvas.style.display = 'none';
      img.style.display = '';
      img.src = 'images/player_swordsman.svg';
    }
  });
  img.style.display = '';
  img.src = 'images/player_swordsman.svg';
}

/* 立繪的顯示尺寸。

   **不能照圖檔尺寸縮放**：領主騎士的 frame_000 是 175×170，_skill 只有 62×99，
   但兩張圖裡的**人**都是 91~92 px 高——差別全在留白。舊版把畫布 CSS 寫死
   120×160、兩種圖都拉去填滿，結果基本姿勢的人縮到 87px、施放姿勢卻放大到 147px，
   一放技能角色就整個大一號（使用者 2026-08-15 回報）。

   改成量**非透明像素的邊界框**，把「人」統一縮放到 SPRITE_CHAR_H 這麼高，
   再用邊界框把畫布擺成「腳底貼著框底、身體置中」。留白多少都不影響。
   一個 key 只量一次（讀一次 pixel），存進 spriteMetrics 快取。 */
/* 目標身高。舊版（沒有這套縮放）的基本姿勢實際畫出來是 87px，
   設 100 的話整體比原本大一號，使用者 2026-08-15 仍反映技能動畫太大——
   壓回 84，跟改動前的基本姿勢差不多，施放姿勢也跟著對齊。 */
const SPRITE_BOX_W = 120;
/* 立繪身高的基準值（原本有玩家可調的大小滑桿 #89／#90，2026-12-08 移除：純外觀、不影響效能）。 */
const SPRITE_CHAR_H_BASE = 84;
/* 戰場上的紙娃娃。跟隊友同一身高，避免主角特別大。 */
const BATTLE_CHAR_H = Math.round(150 * 0.75 * 0.75 * 0.82);
function spriteCharH() { return SPRITE_CHAR_H_BASE; }
const spriteMetrics = {};
function frameBBox(frame) {
  const c = document.createElement('canvas');
  c.width = frame.naturalWidth; c.height = frame.naturalHeight;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(frame, 0, 0);
  let d;
  /* 讀不到像素時**退回「整張圖就是邊界框」**，不要回 null（#124）。

     `file://`（單機版雙擊 index.html 就是這個）底下，本地圖片會把 canvas 汙染，
     `getImageData` 直接丟 SecurityError。以前回 null 會一路傳到 sizeAnimCanvas，
     那邊的保底是「填滿整個框、固定 160px」——立繪會變形又對不準位置，
     使用者回報的「動畫定位不正確」就是這個。

     這些圖本來就是裁緊的（例：107×87 的圖裡人就佔 87px 高），
     拿整張圖當邊界框只會差一點邊距，比整個排版垮掉好得多。 */
  const whole = { x0: 0, y0: 0, bw: c.width, bh: c.height, cw: c.width, ch: c.height };
  try { d = cx.getImageData(0, 0, c.width, c.height).data; } catch (e) { return whole; }
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 16) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return whole;   // 整張全透明：同上，別讓它變成 null
  return { x0, y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1, cw: c.width, ch: c.height };
}
/* 倍率與對齊**整組共用一份，不逐格算**（#125）。

   同一個 key 的每一格 PNG 都是同尺寸畫布（領主騎士 9 格全是 175×170，
   祭司 9 格全是 91×100），美術已經把人在畫布裡對齊好了——
   **畫布本身就是正確的對位基準**。

   逐格量邊界框再把畫布拉回置中，等於把美術畫的位移抵銷掉，還會反過來製造抖動：
   領主騎士 frame_004 舉劍那格，邊界框中心右移 60px、框高 92→161，
   逐格算的話那一格會突然縮小 32%、左右跳 40px、上下跳 22px，下一格又跳回來。
   全庫 138 組裡有 106 組的邊界框中心位移超過 8px——所以是「每個職業都會亂動」。

   為什麼單機版看不到：`file://` 底下本地圖片會汙染 canvas，`getImageData` 丟
   SecurityError，frameBBox 直接回「整張畫布」，逐格那條路根本沒跑到。
   只有 http://（GitHub Pages）才量得到真的邊界框，也才會抖。

   邊界框留下來只做兩件事，而且**只看待機格**：
     · 把「人」統一縮到 SPRITE_CHAR_H 高（留白多少不影響）
     · 算出腳底與身體中心，把畫布擺成「腳貼框底、身體置中」
   格與格之間的位移交還給美術。 */
const SPRITE_BOX_H = 160;
function measureSprite(key, frame) {
  if (spriteMetrics[key] || !frame || !frame.naturalWidth) return spriteMetrics[key];
  const b = frameBBox(frame);
  if (!b) return null;
  // 整張畫布不超過立繪框，免得留白特別多的素材整個爆出去
  let scale = Math.min(spriteCharH() / b.bh, SPRITE_BOX_H / b.ch);
  /* 施放姿勢**直接沿用基本姿勢算出來的畫面身高**。
     各自算的話會差一截：領主騎士基本姿勢是 175×170、施放姿勢只有 62×99，
     兩張圖的留白比例不同，同一個人一放技能就大一號。 */
  const baseKey = key.endsWith('_skill') ? key.slice(0, -6) : null;
  const bm = baseKey ? spriteMetrics[baseKey] : null;
  if (bm) scale = (bm.bh * bm.scale) / b.bh;
  spriteMetrics[key] = { scale, x0: b.x0, y0: b.y0, bw: b.bw, bh: b.bh, cw: b.cw, ch: b.ch };
  return spriteMetrics[key];
}
/* 一組動作只排版一次。逐格重排的話每禎要寫四個 CSS 長度又重設 canvas.width
   （重設會清空畫布），而算出來的值完全一樣。 */
let animSizedKey = '';
function sizeAnimCanvas(key, frame) {
  if (!animCanvas || !frame) return;
  if (animCanvas.width !== frame.naturalWidth || animCanvas.height !== frame.naturalHeight) {
    animCanvas.width = frame.naturalWidth;
    animCanvas.height = frame.naturalHeight;
  }
  if (animSizedKey === key) return;
  const m = measureSprite(key, frame);
  if (!m) {   // 量不到（圖還沒載完之類）就退回填滿整個框，下一禎再試
    animCanvas.style.width = SPRITE_BOX_W + 'px';
    animCanvas.style.height = SPRITE_BOX_H + 'px';
    animCanvas.style.left = '50%'; animCanvas.style.bottom = '0';
    animCanvas.style.marginLeft = -(SPRITE_BOX_W / 2) + 'px';
    return;
  }
  animSizedKey = key;
  const sc = m.scale;
  animCanvas.style.width = Math.round(m.cw * sc) + 'px';
  animCanvas.style.height = Math.round(m.ch * sc) + 'px';
  // 待機格的人：水平中心對齊框中心、腳底對齊框底。整組沿用，格與格之間不再動
  animCanvas.style.left = '50%';
  animCanvas.style.marginLeft = -Math.round((m.x0 + m.bw / 2) * sc) + 'px';
  animCanvas.style.bottom = -Math.round((m.ch - m.y0 - m.bh) * sc) + 'px';
}

function showAnimCanvas(key) {
  const img = document.getElementById('player-img');
  if (!img) return;
  const frames = animFrameImages[key];
  if (!frames || !frames.length) return;
  img.style.display = 'none';
  if (!animCanvas) {
    animCanvas = document.createElement('canvas');
    animCanvas.className = 'player-anim-canvas';
    img.parentNode.insertBefore(animCanvas, img);
  }
  animCanvas.style.display = '';
  sizeAnimCanvas(key, frames[0]);
  animCanvasCtx = animCanvas.getContext('2d');
  stopCastAnim();               // 換職業／換武器時把播到一半的施放動作收掉
  currentAnimKey = key;
  baseAnimKey = key;
  animFrameIdx = 0;
  drawAnimFrame();
  loadAnimFrames(key + '_skill');   // 施放姿勢先預載，免得第一次放技能時來不及
}

function drawAnimFrame() {
  if (!animCanvasCtx || !currentAnimKey) return;
  const frames = animFrameImages[currentAnimKey];
  if (!frames || !frames.length) return;
  const idx = Math.min(animFrameIdx, frames.length - 1);
  // 排版整組共用，換 key 才真的重算（見 sizeAnimCanvas）
  sizeAnimCanvas(currentAnimKey, frames[idx]);
  animCanvasCtx = animCanvas.getContext('2d');
  animCanvasCtx.clearRect(0, 0, animCanvas.width, animCanvas.height);
  animCanvasCtx.drawImage(frames[idx], 0, 0);
}

async function loadAnimFrames(key) {
  if (key in animFramesLoaded) return;
  animFramesLoaded[key] = false;
  animFrameImages[key] = [];   // 舊立繪已移除，都改紙娃娃；還沒載好時用通用剪影
}

/* 多段近戰技能：角色照段數連揮（使用者 2026-11-27：音速投擲要真的打八下）。
   每一下的間隔跟白字錯開的間隔一樣，數字跟揮擊對得上。 */
function playPlayerMultiSwing(hits) {
  const n = Math.min(hits | 0, FLOAT_STAGGER_SLOTS);
  if (n <= 1) return;
  for (let i = 0; i < n; i++) setTimeout(() => playPlayerSheetAttack(FLOAT_STAGGER_MS), i * FLOAT_STAGGER_MS);
}
function playAttackAnim() {
  playTransformAttack();
  if (castingAnim) return;
  if (playPlayerSheetAttack()) return;
  if (!currentAnimKey || !animFrameImages[currentAnimKey] || !animFrameImages[currentAnimKey].length) return;
  stopAnim();
  animating = true;
  animFrameIdx = 0;
  drawAnimFrame();
  const frames = animFrameImages[currentAnimKey];
  const interval = (state.attackInterval || 1000) / frames.length;
  animTimer = setInterval(() => {
    animFrameIdx++;
    if (animFrameIdx >= frames.length) {
      stopAnim();
      animFrameIdx = 0;
      drawAnimFrame();
      animating = false;
      return;
    }
    drawAnimFrame();
  }, interval);
}

function stopAnim() {
  if (animTimer) { clearInterval(animTimer); animTimer = null; }
}

/* ---------------- 施放姿勢動畫（#73） ----------------
   images/frames/<普攻的 key>_skill/ 底下有圖的職業，放技能時把主畫布切過去播一次，
   播完切回普攻那組的第一格。沒有圖的職業（載進來是空陣列）整段不作用，普攻照舊。
   騎乘中放技能會找 <職業>_<性別>_mount_skill，跟普攻的 key 是同一套規則接後綴。

   施放中再收到一次施放不重播：卡片與被動觸發的技能是「免費施放」，
   武僧那種連段一輪能觸發好幾次，每次都重播的話姿勢會一直卡在第一格抖動。 */
/* 施放姿勢的總播放時間。600ms 太長——攻速快的時候整段動作把普攻動畫吃光
   （playAttackAnim 遇到 castingAnim 會直接 return），看起來像卡住。
   使用者 2026-08-15 指定壓到 0.1~0.3 秒。 */
const SKILL_ANIM_MS = 250;
let castAnimTimer = null;
let castingAnim = false;

function playSkillCastAnim() {
  if (castingAnim) return;
  if (!animCanvas || !animCanvasCtx || animCanvas.style.display === 'none') return;
  const backTo = baseAnimKey;
  if (!backTo) return;
  const key = backTo + '_skill';
  const frames = animFrameImages[key];
  if (!frames || !frames.length) return;

  stopAnim();
  animating = false;
  castingAnim = true;
  currentAnimKey = key;
  sizeAnimCanvas(key, frames[0]);   // 照邊界框縮放，不要拉去填滿整個框
  animFrameIdx = 0;
  drawAnimFrame();

  castAnimTimer = setInterval(() => {
    animFrameIdx++;
    if (animFrameIdx >= frames.length) { restoreAfterCastAnim(backTo); return; }
    drawAnimFrame();
  }, SKILL_ANIM_MS / frames.length);
}

function restoreAfterCastAnim(backTo) {
  if (castAnimTimer) { clearInterval(castAnimTimer); castAnimTimer = null; }
  castingAnim = false;
  const frames = animFrameImages[backTo];
  if (!frames || !frames.length || !animCanvas) return;
  currentAnimKey = backTo;
  sizeAnimCanvas(backTo, frames[0]);
  animFrameIdx = 0;
  drawAnimFrame();
}

// 換職業／換武器時呼叫：不還原畫布（呼叫端馬上就要自己重設），只把計時器收乾淨
function stopCastAnim() {
  if (castAnimTimer) { clearInterval(castAnimTimer); castAnimTimer = null; }
  castingAnim = false;
}

/* ---------------- 技能特效 ----------------
   一招一組設定：施放瞬間疊一張詠唱姿勢的圖，效果持續中則讓角色本體發光。
   sprite 只有騎士男女兩張，所以要限定職業；別的職業學到同名技能也不會誤用。
   光芒本身跟 sprite 無關，是掛在 .player-sprite 上的 CSS class，
   讀存檔進來時 buff 還在的話也會自動亮起來（靠 onTickUI 每 tick 對齊）。
------------------------------------------------- */
// 目前沒有任何技能有專屬特效（雙手劍加速那組不是官方特效圖，2026-11-02 拿掉）；之後從 grf 抽真正的特效再加
const SKILL_FX = {};

// 先預載，免得第一次施放時圖還沒到、閃一下才出現
Object.values(SKILL_FX).forEach(fx => {
  if (!fx.sprite) return;
  ['male', 'female'].forEach(g => { const im = new Image(); im.src = fx.sprite(g); });
});

function skillFxFor(skillId) {
  const fx = SKILL_FX[skillId];
  if (!fx) return null;
  if (fx.jobs && !fx.jobs.includes(state.jobId)) return null;
  return fx;
}

/* 施放瞬間：在角色身上疊一張詠唱姿勢，播完自己移除。由 castSkill() 呼叫。 */
/* 哪些技能會擺出「施放姿勢」（#100）。

   物理傷害技能**不播** —— 那些立繪畫的是揮劍、突刺、踢擊，本來就是攻擊動作的一部分，
   再切一次施放姿勢會變成「舉手唸咒然後才砍下去」，節奏整個斷掉。
   魔法與輔助技才播：那些本來就該有一個唸咒／祈禱的動作。
   使用者 2026-08-15 指定。 */
const CAST_ANIM_SKIP_TYPES = ['damage', 'damage_multihit', 'damage_multi', 'damage_aoe',
  'field_phys_aoe', 'dot', 'poison_proc', 'special_charge', 'passive'];
function skillPlaysCastAnim(sk) {
  return !!sk && !CAST_ANIM_SKIP_TYPES.includes(sk.type);
}

function showSkillCastEffect(sk) {
  if (!sk) return;
  if (skillPlaysCastAnim(sk)) playSkillCastAnim();   // 職業共用的施放姿勢，不分技能
  const fx = skillFxFor(sk.id);
  if (!fx || !fx.sprite) return;
  const host = document.getElementById('player-sprite');
  if (!host) return;
  // 連續施放時只留最新一張，不要疊成一團
  host.querySelectorAll('.skill-cast-sprite').forEach(el => el.remove());
  const img = document.createElement('img');
  img.className = 'skill-cast-sprite';
  img.src = fx.sprite((state && state.gender) || 'male');
  img.alt = '';
  host.appendChild(img);
  setTimeout(() => img.remove(), fx.spriteMs);
}

/* ---------------- 技能命中特效（T24，2026-11-14 樣品：火箭術／冰箭術／雷擊術／火球術） ----------------
   動畫格由 scripts/gen_skill_fx.py 從 grf 轉出（images/effects/skill/<名稱>/000.png…，表在 js/skill_fx_data.js）。
   時間軸照 roBrowser 的官方特效定義：火箭／冰箭每級一支、每 10 tick（約 166ms）一支，火箭落地加火花；
   雷擊術每級一道雷加風屬性火花；火球術從施法者射出 4 顆（間隔 67ms）飛向目標，到達時爆火花。
   官方特效照 RO 畫面像素畫，本作角色較小，各組自帶縮放。 */
const MAX_LIVE_SKILL_FX = 40;
let _liveSkillFx = 0;
const _fxPreloaded = {};
/* 一招一張 WebP 合圖（格狀排列、已是顯示大小，scripts/gen_skill_fx.py 產生），用背景位置切格 */
function fxSheetSrc(name) { return `images/effects/skill/${name}.webp`; }
function preloadFx(name) {
  if (_fxPreloaded[name] || typeof SKILL_FX_ANIM === 'undefined' || !SKILL_FX_ANIM[name]) return;
  const m = SKILL_FX_ANIM[name];
  if (m.str) { if (typeof StrPlayer !== 'undefined') StrPlayer.preload(m.str); _fxPreloaded[name] = true; return; }
  const im = new Image(); im.src = fxSheetSrc(name); _fxPreloaded[name] = im;
}
/* 在畫面座標 (x, y) 播一組動畫：(x, y) 對齊這組的錨點。opt.move＝{x, y, ms} 會從起點飛到終點（火球用）；opt.rot 旋轉角度
   有 m.str 的是官方 .str，交給 StrPlayer 用 WebGL 即時畫（使用者 2026-11-14），(x, y)＝STR 原點 */
/* 太長的 .str 只播前面一段（毫秒）。光之障壁原檔三層各 10 秒，畫在施放當下的畫面位置不會跟著走，
   隊伍一移動就像地上留了一圈（使用者 2026-12-16）；本作它是跟著全隊的護盾，地上不該留東西 */
const STR_MAX_MS = { pneuma1: 2000, pneuma2: 2000, pneuma3: 2000 };
const GROUND_MESH_MAX_MS = 2000;   // 同上，程式畫的地面圓柱（js/fx_mesh.js）超過 5 秒的只播這麼久
function playFxAnim(name, x, y, delayMs, opt) {
  const m = typeof SKILL_FX_ANIM !== 'undefined' && SKILL_FX_ANIM[name];
  if (!m || _liveSkillFx >= MAX_LIVE_SKILL_FX) return;
  preloadFx(name);
  opt = opt || {};
  if (m.str) {
    if (typeof StrPlayer === 'undefined') return;
    setTimeout(() => StrPlayer.play(m.str, x, y, { scale: opt.scale || m.sc, maxMs: STR_MAX_MS[m.str], onDone: opt.done }), delayMs || 0);
    return;
  }
  setTimeout(() => {
    if (_liveSkillFx >= MAX_LIVE_SKILL_FX) return;
    const el = document.createElement('div');
    el.className = 'skill-hit-fx';
    el.style.width = m.w + 'px';
    el.style.height = m.h + 'px';
    el.style.backgroundImage = `url("${fxSheetSrc(name)}")`;
    el.style.transformOrigin = `${m.ax}px ${m.ay}px`;
    if (opt.rot) el.style.transform = `rotate(${opt.rot}deg)`;
    const place = (px, py) => { el.style.left = (px - m.ax) + 'px'; el.style.top = (py - m.ay) + 'px'; };
    const frame = i => { el.style.backgroundPosition = `${-(i % m.cols) * m.w}px ${-Math.floor(i / m.cols) * m.h}px`; };
    place(x, y);
    frame(0);
    document.body.appendChild(el);
    _liveSkillFx++;
    const t0 = performance.now();
    const total = opt.move ? opt.move.ms : m.n * m.ms;
    let last = -1;
    const step = now => {
      const t = now - t0;
      if (t >= total) { el.remove(); _liveSkillFx--; if (opt.done) opt.done(); return; }
      const i = opt.move ? Math.floor(t / m.ms) % m.n : Math.min(m.n - 1, Math.floor(t / m.ms));
      if (i !== last) { frame(i); last = i; }
      if (opt.move) { const k = t / total; place(x + (opt.move.x - x) * k, y + (opt.move.y - y) * k); }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, delayMs || 0);
}
function fxRectOf(el) {
  if (!el) return null;
  const host = el.querySelector ? (el.querySelector('canvas, img') || el) : el;
  const r = host.tagName === 'CANVAS' ? paperRect(host) : host.getBoundingClientRect();
  const b = r.width || r.height ? r : (el.getBoundingClientRect ? el.getBoundingClientRect() : null);
  return b && (b.width || b.height) ? b : null;   // 隱藏的元素量到 0×0，照播會跑到左上角
}
/* engine.castSkill 確定放出去時呼叫（玩家與隊友都會）。目標＝當下的 monsters[0] */
/* 其他技能（roBrowser 官方特效定義轉來的 SKILL_FX_PLAN）：
   anim＝整段播（同一種有幾個版本時隨機挑一個，repeat 就循環到 duration）；
   particle＝光點，照官方的數量、間隔、隨機範圍（格）、上升、大小、淡入淡出。
   at：caster 施法者、target 目標、ground 目標腳下；自身增益技（沒有打怪的類型）目標就是施法者。 */
const FX_CELL_PX = 22;   // 1 格 ≈ 22px（本作角色約 88px 高）
function fxCasterEl() {
  const ally = typeof _allyActing !== 'undefined' ? _allyActing : null;
  const owner = (typeof _allyOwnerState !== 'undefined' && _allyOwnerState) || state;
  const i = ally ? ((owner.allies || []).indexOf(ally)) : -1;
  return i >= 0 ? document.getElementById('ally-sprite-' + i) : document.getElementById('player-sprite');
}
function playFxParticle(name, x, y, L, delay) {
  const m = SKILL_FX_ANIM[name];
  if (!m || _liveSkillFx >= MAX_LIVE_SKILL_FX) return;
  preloadFx(name);
  setTimeout(() => {
    if (_liveSkillFx >= MAX_LIVE_SKILL_FX) return;
    const isTex = name.startsWith('tex_');
    const sc = isTex ? Math.max(6, Math.min(140, L.size || 100)) * 0.3 / Math.max(m.w, m.h) : (L.size || 100) / 100;   // 精靈圖素材已先縮 0.6 倍
    const el = document.createElement('div');
    el.className = 'skill-hit-fx fx-particle';
    el.style.width = m.w + 'px'; el.style.height = m.h + 'px';
    el.style.backgroundImage = `url("${fxSheetSrc(name)}")`;
    el.style.transformOrigin = `${m.ax}px ${m.ay}px`;
    const px = x + (Math.random() * 2 - 1) * (L.rx || 0) * FX_CELL_PX, py = y + (Math.random() * 2 - 1) * (L.ry || 0) * FX_CELL_PX * 0.5;
    el.style.left = (px - m.ax) + 'px'; el.style.top = (py - m.ay) + 'px';
    document.body.appendChild(el);
    _liveSkillFx++;
    const dur = Math.max(100, L.duration || 500), amax = (L.alphaMax != null ? L.alphaMax : 1) * 0.75, t0 = performance.now();
    const step = now => {
      const t = now - t0;
      if (t >= dur) { el.remove(); _liveSkillFx--; return; }
      const k = t / dur;
      let a = amax;
      if (L.fadeIn && k < 0.25) a *= k / 0.25;
      if (L.fadeOut && k > 0.6) a *= (1 - k) / 0.4;
      el.style.opacity = a.toFixed(3);
      const i = m.n > 1 ? Math.floor(t / m.ms) % m.n : 0;
      el.style.backgroundPosition = `${-(i % m.cols) * m.w}px ${-Math.floor(i / m.cols) * m.h}px`;
      el.style.transform = `translateY(${-(L.rise || 0) * FX_CELL_PX * 0.5 * k}px) scale(${sc * (L.sx || 1)}, ${sc * (L.sy || 1)})`;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, delay);
}
/* 自動防禦擋下攻擊（使用者 2026-12-05）：施放時播一次、之後不常駐、每次擋下再閃一次同一組護盾板。
   換身中（隊友被打）播在那位隊友身上。cr_autoguard（化學盾牌保護擋下也回傳這個）、parrying（招架，使用者 2026-12-05 也要）各播自己那組 */
const BLOCK_FX = { cr_autoguard: 'cr_autoguard', parrying: 'lk_parrying' };
function playBlockFx(blockedBy) {
  const id = BLOCK_FX[blockedBy];
  if (!id || !state || typeof SKILL_FX_PLAN === 'undefined' || !SKILL_FX_PLAN[id]) return;
  const r = fxRectOf(fxCasterEl());
  if (r) playSkillPlanFx({ id }, r);
}
// 程式畫的特效層：照官方的重複次數（最多 5）與間隔播
function playFxMeshLayer(L, gx, gy, delay) {
  if (typeof FxMesh === 'undefined') return;
  const n = Math.max(1, Math.min(5, L.dup || 1));
  for (let k = 0; k < n; k++) setTimeout(() => FxMesh.play(L, gx, gy), delay + k * (L.gap || 0));
}
function skillSfxUrl(w) { return 'WAV/skill/' + w.split('/').map(encodeURIComponent).join('/') + '.ogg'; }
/* 這招有沒有官方音效（有的話 playSkillSound 就不再放通用的屬性音效，免得響兩聲） */
const SKILL_FX_CUSTOM = ['mg_firebolt', 'mg_coldbolt', 'mg_lightningbolt', 'mg_fireball'];   // 手調特效的四招沿用原本的連發音效
/* 加速術（使用者 2026-12-06 對照正版截圖）：白色光條細長、很淡、往上飄；AGI UP! 字樣從頭上往上浮。
   轉檔沒帶到官方的長寬比與上升，這裡補：sx／sy 是光點的橫／直向倍率（playFxParticle） */
if (typeof SKILL_FX_PLAN !== 'undefined' && SKILL_FX_PLAN.al_incagi) {
  SKILL_FX_PLAN.al_incagi.forEach(L => {
    if (L.fx[0] === 'tex_ac_center2_tga') Object.assign(L, { sx: 0.22, sy: 2.2, rx: 1, ry: 0.4, yAt: 0.85, rise: 3, fadeIn: true, alphaMax: Math.min(L.alphaMax, 0.45) });
    else if (L.fx[0] === 'tex_agi_up_bmp') Object.assign(L, { size: 135, yAt: 0.6, rise: 2.4, duration: 1400, alphaMax: 1.33 });
  });
}
/* 怒爆（使用者 2026-12-29）：轉來的資料把同一組爆炸（光圈＋半球＋音效）在施放者和目標身上各放一份，看起來像兩圈。
   爆炸只留施放者那份，目標只留火焰命中 */
if (typeof SKILL_FX_PLAN !== 'undefined' && SKILL_FX_PLAN.sm_magnum) {
  SKILL_FX_PLAN.sm_magnum = SKILL_FX_PLAN.sm_magnum.filter(L => L.at === 'caster' || L.play !== 'prim');
}
// 這三招施放和命中是同一個音效、同時響（使用者 2026-12-29）：只留施放那次，命中的畫面照舊
if (typeof SKILL_FX_PLAN !== 'undefined') {
  ['kn_brandishspear', 'lg_banishingpoint', 'sr_gateofhell'].forEach(id => {
    (SKILL_FX_PLAN[id] || []).forEach(L => { if (L.at === 'target') delete L.wav; });
  });
}
/* 二連矢（使用者 2026-12-09）：官方特效表沒有施放特效，比照衝鋒箭在施法者腳下放白光（圓柱光環那幾層）。
   不帶衝鋒箭的音效，二連矢照舊放原本的射擊音效 */
if (typeof SKILL_FX_PLAN !== 'undefined' && SKILL_FX_PLAN.ac_chargearrow && !SKILL_FX_PLAN.ac_double) {
  SKILL_FX_PLAN.ac_double = SKILL_FX_PLAN.ac_chargearrow
    .filter(L => L.at === 'caster' && L.play === 'cyl')
    .map(L => { const c = JSON.parse(JSON.stringify(L)); delete c.wav; return c; });
}
function skillHasPlanSfx(id) { return !SKILL_FX_CUSTOM.includes(id) && typeof SKILL_FX_PLAN !== 'undefined' && !!SKILL_FX_PLAN[id] && SKILL_FX_PLAN[id].some(L => L.wav && L.wav.length); }
/* 角色身體的中心：外框比人物大很多，改量紙娃娃畫布裡實際有畫到的範圍（使用者 2026-11-27：音速投擲要在角色中心） */
function fxBodyCenter(el) {
  const c = el && (el.tagName === 'CANVAS' ? el : el.querySelector && el.querySelector('#player-paper, .ally-paper'));
  if (!c || !c.width || !c.height) return null;
  const r = c.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  let d;
  try { d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; } catch (e) { return null; }
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (d[(y * c.width + x) * 4 + 3] < 40) continue;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  return { x: r.left + (x0 + x1 + 1) / 2 * r.width / c.width, y: r.top + (y0 + y1 + 1) / 2 * r.height / c.height };
}
/* 官方特效表標成播在目標、但原作畫面是在施法者身上的（使用者 2026-11-27 回報）。打中的火花（hitEffectId）照舊播在怪身上 */
const SKILL_FX_ON_CASTER = ['as_sonicblow'];
// at：指定施法者＝目標的位置（打王的自身行為播在王身上）；不給就照玩家／隊友施法
// quiet：不放音效（野外練功假人，使用者 2026-12-05）
// casterEl：施法者不是玩家／隊友時給他的畫布（假人放音速投擲以前會畫在主角身上，使用者 2026-12-18）
function playSkillPlanFx(sk, at, quiet, casterEl) {
  if (typeof SKILL_FX_PLAN === 'undefined' || !SKILL_FX_PLAN[sk.id]) return;
  if (at === null) return;   // 指定了目標但畫面上看不到（fxRectOf 回 null）：不畫，也不要改播在主角身上
  const cr = (casterEl && fxRectOf(casterEl)) || at || fxRectOf(fxCasterEl());
  // 對怪放的就播在怪身上，不看它歸在攻擊欄還是輔助清單（天使之怒、挑釁這類減益以前播在自己身上，使用者 2026-11-27）
  const offensive = typeof skillNeedsMonster === 'function' ? skillNeedsMonster(sk)
    : (typeof SKILL_ATTACK_TYPES !== 'undefined' && SKILL_ATTACK_TYPES.includes(sk.type));
  const mon = state.monsters && state.monsters[0];
  const tr = at || (offensive && mon ? fxRectOf(monSlotAnchor(mon.id)) : cr);
  const onCaster = SKILL_FX_ON_CASTER.includes(sk.id);
  for (const L of SKILL_FX_PLAN[sk.id]) {
    // 官方音效（scripts/gen_skill_sfx.py 轉成 WAV/skill/<路徑>.ogg）：照官方延遲，幾個版本隨機挑一個
    if (L.wav && L.wav.length && !quiet) {
      const w = L.wav[Math.floor(Math.random() * L.wav.length)];
      setTimeout(() => playSfx(skillSfxUrl(w), 40), (L.delay || 0) + (L.wavDelay || 0));
    }
    if (L.play === 'sound') continue;
    const r = (L.at === 'caster' || (onCaster && L.key !== 'hitEffectId')) ? cr : (tr || cr);
    if (!r) continue;
    const x = r.left + r.width / 2;
    let y = L.at === 'ground' ? r.top + r.height * 0.9 : r.top + r.height * 0.55;
    if (L.head) y = r.top + r.height * 0.45;   // 精靈圖本身已畫在角色上方，不再加官方的 yOffset
    if (L.yAt != null) y = r.top + r.height * L.yAt;   // 手調的起點高度（加速術字樣從頭上出來）
    // 程式畫的圓柱／PRIM（js/fx_mesh.js）：照官方是以腳下為原點往上長
    if (L.play === 'cyl' || L.play === 'prim') {
      // 地上常駐的標記（十字驅魔的紅框 50 秒）：固定在畫面座標、比場地還久，角色一走就變殘影（使用者 2026-12-12 回報假人狂放留一地）。
      // 場地技已有跟著地面走的範圍圈（bf-field），假人沒有範圍圈，都不畫
      const base = typeof SKILLS !== 'undefined' && SKILLS[sk.id];
      let ML = L;
      if (L.key === 'groundEffectId' && (L.duration || 0) > 5000) {
        if (quiet || (base && base.fieldRadius)) continue;
        // 其餘的（光耀之堂綠光柱 50 秒、神聖殿堂 20 秒…）只閃一下：本作光耀之堂跟著玩家走，地上不該留一塊（使用者 2026-12-16）
        ML = Object.assign({}, L, { duration: GROUND_MESH_MAX_MS });
      }
      playFxMeshLayer(ML, x, r.top + r.height * 0.9, L.delay || 0);
      continue;
    }
    if (L.play === 'anim') {
      const name = L.fx[Math.floor(Math.random() * L.fx.length)];
      const m = SKILL_FX_ANIM[name];
      if (!m) continue;
      const once = m.n * m.ms;
      const times = L.repeat && L.duration ? Math.max(1, Math.min(4, Math.round(L.duration / Math.max(1, once)))) : 1;
      // 場地魔法（暴風雪、隕石術…）的主特效對齊地上的範圍圈：圈心、圈寬（使用者 2026-11-16 回報對不上）
      // at 有給＝不是我方隊伍放的（假人、守城方），找圈只會找到我方的
      if (!at && sk.fieldRadius && m.str && m.ex && L.key !== 'hitEffectId') {
        playFieldFx(sk, name, m, times, once, L.delay || 0, x, y);
        continue;
      }
      // 改播在施法者身上的（音速投擲）：特效範圍的中心對齊角色身體中心（使用者 2026-11-27：原作在角色中心，不是頭上）
      if (onCaster && m.str && m.ex && L.key !== 'hitEffectId') {
        const sc = m.sc || 0.6, bc = fxBodyCenter(casterEl || (at ? null : fxCasterEl())) || { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        const cx = bc.x, cy = bc.y;
        const ox = cx - (m.ex[0] + m.ex[2]) / 2 * sc, oy = cy - (m.ex[1] + m.ex[3]) / 2 * sc;
        for (let k = 0; k < times; k++) playFxAnim(name, ox, oy, (L.delay || 0) + k * once);
        continue;
      }
      for (let k = 0; k < times; k++) playFxAnim(name, x, y, (L.delay || 0) + k * once);
    } else {
      const n = Math.max(1, Math.min(5, L.dup || 1));
      for (let k = 0; k < n; k++) playFxParticle(L.fx[0], x, y, L, (L.delay || 0) + k * (L.gap || 0));
    }
  }
}

/* 場地魔法的範圍圈在 castSkill 稍後才建立（state.activeFieldEffects），下一拍再找圈。
   圈心＝syncGroundUnits 畫圈的位置（bfPolarPoint），縮放讓特效看得清楚的寬度（m.ex，STR 座標）等於圈寬。
   找不到圈（舊存檔、沒目標）就照原本的位置播。
   角色走動時整個戰場會平移、圈心也跟著移（engine 平移 center、畫面還有補間 bfWorldLag），
   特效每一幀重算位置跟著圈走，不然會停在施放當下的螢幕位置（使用者 2026-11-16 回報越播越偏）。 */
// 地上要畫的場地效果的擁有者：玩家＋同一張圖的隊友
function groundOwners() {
  if (!state) return [];
  const allies = (state.allies || []).filter(a => a && (typeof allyOnThisMap !== 'function' || allyOnThisMap(a)));
  return [state].concat(allies);
}
/* 隊友的場地魔法是換身時放的：圈心以那位隊友為原點（withAlly 把怪平移到他的座標）。
   畫的時候加回他的站位（memberPos），換成以玩家為原點 */
function ownerFields(owners) {
  const out = [];
  // 回傳 { f, o }：不把擁有者掛到 f 上，免得存檔時循環參照
  owners.forEach(o => (o.activeFieldEffects || []).forEach(f => { if (f) out.push({ f, o: o === state ? null : o }); }));
  return out;
}
function fieldCenterOf(e) {
  const c = e.f.center;
  const P = e.o && typeof memberPos === 'function' ? memberPos(e.o) : null;
  if (!P || !(P.d > 0)) return c;
  const x = c.d * Math.cos(c.a || 0) + P.d * Math.cos(P.a), y = c.d * Math.sin(c.a || 0) + P.d * Math.sin(P.a);
  return { d: Math.hypot(x, y), a: Math.atan2(y, x) };
}
function fieldFxPlace(sk, m) {
  // fxSkillId 只給特效找圈用，不用 skillId（自動施放會拿 skillId 擋重放）。玩家和隊友都可能放同一招，取最新放的那個圈
  const hit = ownerFields(groundOwners())
    .filter(e => e.f.fxSkillId === sk.id && e.f.center && e.f.radius > 0)
    .sort((x, y) => (y.f.endsAt || 0) - (x.f.endsAt || 0))[0];
  const f = hit && hit.f;
  const scene = document.getElementById('battle-scene');
  if (!f || !scene || typeof bfPolarPoint !== 'function') return null;
  const sr = scene.getBoundingClientRect();
  // 跟 syncGroundUnits 的 at() 同一套：加上畫面補間落差
  const fc = fieldCenterOf(hit);
  const lx = fc.d * Math.cos(fc.a) + bfWorldLag.x, ly = fc.d * Math.sin(fc.a) + bfWorldLag.y;
  const p = bfPolarPoint({ d: Math.hypot(lx, ly), a: Math.atan2(ly, lx) });
  const cx = sr.left + sr.width * p.x / 100, cy = sr.top + sr.height * p.y / 100;
  const scale = (f.radius * 2 + 1) * BF_CELL_X / 100 * sr.width / Math.max(1, m.ex[2] - m.ex[0]);
  // STR 原點本來就是地面上的那一點：原點放圈心，只把左右偏掉的部分拉回中間（隕石這種從天上落下的才不會被往下推）
  return { x: cx - (m.ex[0] + m.ex[2]) / 2 * scale, y: cy, scale };
}
function playFieldFx(sk, name, m, times, once, delay, fx, fy) {
  setTimeout(() => {
    const at = fieldFxPlace(sk, m);
    if (!at || typeof StrPlayer === 'undefined') {
      for (let k = 0; k < times; k++) playFxAnim(name, fx, fy, k * once);
      return;
    }
    for (let k = 0; k < times; k++) {
      setTimeout(() => {
        const start = fieldFxPlace(sk, m) || at;
        let live = true;
        const h = StrPlayer.play(m.str, start.x, start.y, { scale: start.scale, onDone: () => { live = false; } });
        const follow = () => {
          if (!live) return;
          const q = fieldFxPlace(sk, m);
          if (q && h.e) { h.e.x = q.x; h.e.y = q.y; h.e.scale = q.scale; }
          requestAnimationFrame(follow);
        };
        requestAnimationFrame(follow);
      }, k * once);
    }
  }, delay);
}

/* 打王的官方技能特效（使用者 2026-11-16，js/boss_patterns.js 的 fx）
   紅圈招式：倒數結束（生效）時在每個紅圈播；主特效（有 .str 與可視寬 ex）縮放到圈的大小，命中火花等其他層照原尺寸。
   紅圈的 x／y 以玩家為原點、玩家走動會平移，所以記成世界座標（＋state.worldX／worldY），每幀換回來，跟著地面走。
   自身行為（回血、增益）：播在王身上。 */
const BOSS_FX_MAX_ZONES = 4;   // 連環轟炸最多播 4 顆
function bossFxPoint(w) {
  const scene = document.getElementById('battle-scene');
  if (!scene || !state) return null;
  const sr = scene.getBoundingClientRect();
  const x = w.x - (state.worldX || 0), y = w.y - (state.worldY || 0);
  const px = bfPlayer.x + (x + bfWorldLag.x) * BF_CELL_X, py = bfPlayer.y + (y + bfWorldLag.y) * BF_CELL_Y;
  return { x: sr.left + sr.width * px / 100, y: sr.top + sr.height * py / 100, cellPx: sr.width * BF_CELL_X / 100 };
}
// 紅圈 → 特效錨點（格）與要蓋住的寬度（格）
function bossZoneAnchor(z) {
  const along = (k, size) => ({ x: z.x + Math.cos(z.ang) * z.len * k, y: z.y + Math.sin(z.ang) * z.len * k, size });
  if (z.type === 'circle') return { x: z.x, y: z.y, size: z.r * 2 };
  if (z.type === 'donut') return { x: z.x, y: z.y, size: z.r1 * 2 };
  if (z.type === 'cone') return along(0.55, z.len);
  if (z.type === 'line') return along(0.6, Math.max(2, z.w * 2));
  return { x: 0, y: 0, size: 8 };   // 全場：隊伍中間（玩家）
}
function playBossCastFx(c) {
  if (!c || !c.fx || typeof SKILL_FX_PLAN === 'undefined' || !SKILL_FX_PLAN[c.fx] || !state) return;
  const wx = state.worldX || 0, wy = state.worldY || 0;
  const spots = c.zones.slice(0, BOSS_FX_MAX_ZONES).map(z => { const a = bossZoneAnchor(z); return { x: a.x + wx, y: a.y + wy, size: a.size }; });
  for (const L of SKILL_FX_PLAN[c.fx]) {
    if (L.wav && L.wav.length) {
      const w = L.wav[Math.floor(Math.random() * L.wav.length)];
      setTimeout(() => playSfx(skillSfxUrl(w), 40), (L.delay || 0) + (L.wavDelay || 0));
    }
    if (L.play === 'sound') continue;
    spots.forEach((s, i) => {
      const delay = (L.delay || 0) + i * 120;
      const p0 = bossFxPoint(s);
      if (!p0) return;
      const lift = L.at === 'ground' ? 0 : 40;   // 打在人身上的層：抬到身體中段（跟 playSkillPlanFx 一致）
      if (L.play === 'cyl' || L.play === 'prim') { playFxMeshLayer(L, p0.x, p0.y, delay); return; }   // 程式畫的：原點在地面
      if (L.play !== 'anim') { playFxParticle(L.fx[0], p0.x, p0.y - lift, L, delay); return; }
      const name = L.fx[Math.floor(Math.random() * L.fx.length)];
      const m = SKILL_FX_ANIM[name];
      if (!m) return;
      if (!(m.str && m.ex && L.key !== 'hitEffectId' && typeof StrPlayer !== 'undefined')) { playFxAnim(name, p0.x, p0.y - lift, delay); return; }
      const once = m.n * m.ms;
      const times = L.repeat && L.duration ? Math.max(1, Math.min(4, Math.round(L.duration / Math.max(1, once)))) : 1;
      const place = () => {
        const p = bossFxPoint(s);
        if (!p) return null;
        const scale = s.size * p.cellPx / Math.max(1, m.ex[2] - m.ex[0]);
        return { x: p.x - (m.ex[0] + m.ex[2]) / 2 * scale, y: p.y, scale };
      };
      for (let k = 0; k < times; k++) {
        setTimeout(() => {
          const a = place();
          if (!a) return;
          let live = true;
          const h = StrPlayer.play(m.str, a.x, a.y, { scale: a.scale, onDone: () => { live = false; } });
          const follow = () => {
            if (!live) return;
            const q = place();
            if (q && h.e) { h.e.x = q.x; h.e.y = q.y; h.e.scale = q.scale; }
            requestAnimationFrame(follow);
          };
          requestAnimationFrame(follow);
        }, delay + k * once);
      }
    });
  }
}
/* 補血技的特效播在被補的人身上（使用者 2026-12-12：以前一律播在施放者腳下）。
   tgt：玩家本人（owner）或某位隊友 */
function playHealFx(sk, tgt) {
  if (!sk || typeof SKILL_FX_PLAN === 'undefined' || !SKILL_FX_PLAN[sk.id]) return;
  const owner = (typeof _allyOwnerState !== 'undefined' && _allyOwnerState) || state;
  const i = tgt && tgt !== owner ? (owner.allies || []).indexOf(tgt) : -1;
  const el = i >= 0 ? document.getElementById('ally-sprite-' + i) : document.getElementById('player-sprite');
  const r = el && fxRectOf(el);
  if (r) playSkillPlanFx(sk, r);
}
function playBossSelfFx(mon, sk) {
  if (!mon) return;
  if (sk.self === 'buff') showDamageFloatAt(mon.id, sk.name, 'heal');
  const r = fxRectOf(monSlotAnchor(mon.id));
  if (r && sk.fx) playSkillPlanFx({ id: sk.fx }, r);
}

// pos（攻城守方用，js/actor_battle.js）：{ from 施放者元素, at 目標的框 }；沒給就是我方對 monsters[0]
function playSkillHitFx(sk, lv, pos) {
  if (!sk || typeof SKILL_FX_ANIM === 'undefined' || !state) return;
  const kind = { mg_firebolt: 'firebolt', mg_coldbolt: 'coldbolt', mg_lightningbolt: 'lightning', mg_fireball: 'fireball' }[sk.id];
  if (sk.type === 'heal') return;   // 補血技的特效等決定補誰才播，播在被補的人身上（engine.js 的 'heal'，playHealFx）
  if (!kind) { if (pos) playSkillPlanFx(sk, pos.at, false, pos.from); else playSkillPlanFx(sk); return; }
  if (!state.monsters || !state.monsters.length) return;
  const tr = pos ? pos.at : fxRectOf(monSlotAnchor(state.monsters[0].id));
  if (!tr) return;
  const tx = tr.left + tr.width / 2, ty = tr.top + tr.height * 0.85, tcy = tr.top + tr.height * 0.5;
  const n = Math.max(1, Math.min(10, lv || 1));
  const hit = (pre, i) => pre + (1 + ((i * 7) % 3));   // firehit1~3 輪流
  if (kind === 'firebolt' || kind === 'coldbolt') {
    for (let i = 0; i < n; i++) {
      const jx = ((i * 37) % 21) - 10, jy = ((i * 23) % 11) - 5;
      playFxAnim(kind, tx + jx, ty + jy, i * 166);
      if (kind === 'firebolt') playFxAnim(hit('firehit', i), tx + jx, tcy + jy, i * 166 + 400);
    }
  } else if (kind === 'lightning') {
    for (let i = 0; i < n; i++) {
      playFxAnim('lightning', tx, ty, i * 200);
      playFxAnim(hit('windhit', i), tx, tcy, i * 200 + 250);
    }
  } else {
    const ally = typeof _allyActing !== 'undefined' ? _allyActing : null;
    const owner = (typeof _allyOwnerState !== 'undefined' && _allyOwnerState) || state;
    const ci = ally ? ((owner.allies || []).indexOf(ally)) : -1;
    const cr = fxRectOf(pos ? pos.from : ci >= 0 ? document.getElementById('ally-sprite-' + ci) : document.getElementById('player-sprite'));
    if (!cr) return;
    const sx = cr.left + cr.width / 2, sy = cr.top + cr.height * 0.45;
    const rot = Math.atan2(tcy - sy, tx - sx) * 180 / Math.PI + 90;   // 火球圖的頭朝上、尾巴朝下
    for (let i = 0; i < 4; i++) {
      playFxAnim('fireball', sx, sy, i * 67, { move: { x: tx, y: tcy, ms: 333 }, rot,
        done: i === 0 ? () => playFxAnim(hit('firehit', 0), tx, tcy, 0) : null });
    }
  }
}

/* 持續時間內的光芒：每個 tick 對照 buff 是否還在，決定 class 加或拿掉。
   比對 skillId 而不是 buff type——攻速藥水也是 type:'aspd'，比 type 會讓喝藥也發光。 */
function updateSkillAura() {
  const host = document.getElementById('player-sprite');
  if (!host || !state) return;
  Object.keys(SKILL_FX).forEach(skillId => {
    const fx = SKILL_FX[skillId];
    if (!fx.auraClass) return;
    const on = !!skillFxFor(skillId) && state.buffs.some(b => b.skillId === skillId);
    host.classList.toggle(fx.auraClass, on);
  });
}

/* ---------------- 音效 ----------------
   WAV/ 底下分四個資料夾：
     物理攻擊揮空 — 每次普攻都放，依裝備的武器種類挑檔
     物理攻擊命中 — 真的打中才放，同樣依武器種類
     魔法傷害     — 依技能挑；火箭術／冰箭術／雷擊術照技能等級連放同樣次數（Lv10 響 10 下）
     異常狀態     — 中毒／暈眩／沉默

   同一個音效可能連續觸發（箭術連放、AoE 一次打好幾隻），
   單一個 Audio 元素會互相打斷，所以每個檔案開一個小的輪替池。
------------------------------------------------- */
/* 資料夾名稱是中文，**路徑的每一段都要編碼**（#124）。

   以前只有 `sfxUrl()` 編了檔名、資料夾維持原文，而暴擊那條是寫死的
   `'WAV/' + encodeURIComponent('爆擊') + '/Critical.ogg'`——只有它編了資料夾。
   結果就是**只有暴擊有聲音**：http 伺服器多半會自己把原文 UTF-8 補上編碼，
   但 `file://`（單機版就是雙擊 index.html 打開的）不會，那四個資料夾整批 404。 */
const enc = seg => encodeURIComponent(seg);
const SFX_DIR_SWING = 'WAV/' + enc('物理攻擊揮空') + '/';
const SFX_DIR_HIT = 'WAV/' + enc('物理攻擊命中') + '/';
const SFX_DIR_MAGIC = 'WAV/' + enc('魔法傷害') + '/';
const SFX_DIR_STATUS = 'WAV/' + enc('異常狀態') + '/';

// 武器分類（aspdCategoryOf 的回傳值）→ 揮空／命中要放哪個檔
// 揮空 null 代表那個分類沒有對應的檔（空手、拳套、槍械），只放命中音
const SFX_WEAPON = {
  bare:       { swing: null,     hit: ['_hit_fist1', '_hit_fist2', '_hit_fist3', '_hit_fist4'] },
  knuckle:    { swing: null,     hit: ['_hit_fist1', '_hit_fist2', '_hit_fist3', '_hit_fist4'] },
  dagger:     { swing: '_attack_dagger', hit: '_hit_dagger' },
  katar:      { swing: '_attack_katar',  hit: '_hit_mace' },
  sword1:     { swing: '_attack_sword',  hit: '_hit_sword' },
  sword2:     { swing: '_attack_sword',  hit: '_hit_sword' },
  axe1:       { swing: '_attack_axe',    hit: '_hit_axe' },
  axe2:       { swing: '_attack_axe',    hit: '_hit_axe' },
  spear1:     { swing: '_attack_spear',  hit: '_hit_spear' },
  spear2:     { swing: '_attack_spear',  hit: '_hit_spear' },
  mace:       { swing: '_attack_mace',   hit: '_hit_mace' },
  rod1:       { swing: '_attack_rod',    hit: '_hit_rod' },
  rod2:       { swing: '_attack_rod',    hit: '_hit_rod' },
  book:       { swing: '_attack_book',   hit: '_hit_rod' },
  bow:        { swing: '_attack_bow',    hit: '_hit_arrow' },
  // 樂器與鞭沒有專屬音效，借用法杖那組（一樣是揮舞手持物的悶聲）
  instrument: { swing: '_attack_rod',    hit: '_hit_rod' },
  whip:       { swing: '_attack_rod',    hit: '_hit_rod' },
  // 槍械：本作目前沒有這類武器，音檔先對好，之後加槍手職業就直接有聲音
  pistol:     { swing: null, hit: '_hit_手槍' },
  rifle:      { swing: null, hit: '_hit_步槍' },
  shotgun:    { swing: null, hit: '_hit_霰彈槍' },
  gatling:    { swing: null, hit: '_hit_格林機槍單發' },
  grenade:    { swing: null, hit: '_hit_榴彈發射器' },
};

// 三系箭術有專屬音效，而且要照等級連放（官方本來就是打幾發）
const SFX_MAGIC_BOLT = { mg_firebolt: '火箭術', mg_coldbolt: '冰箭術', mg_lightningbolt: '雷擊術' };
const SFX_BOLT_GAP_MS = 130;
// 其餘法術照屬性分
const SFX_MAGIC_BY_ELEMENT = { fire: '其餘火系', water: '其餘冰系', wind: '其餘雷系', earth: '石系' };
const SFX_MAGIC_TYPES = ['magic', 'magic_aoe', 'field_aoe_magic'];
const SFX_HEAL_TYPES = ['heal', 'heal_over_time', 'field_heal'];

/* 有專屬音檔的技能。放在 WAV/技能/ 底下，檔名直接寫死對應，
   跟三系箭術那組不同——這裡是一招一個檔，不照等級連放。 */
const SFX_SKILL = {
  kn_twohandquicken: 'WAV/' + encodeURIComponent('技能') + '/knight_twohandquicken.wav',
};

const SFX_STATUS = { poison: '中毒', stun: '暈眩', silence: '沉默' };
const SFX_STATUS_GAP_MS = 300;   // AoE 一次讓好幾隻中毒/暈眩，不要疊成噪音

const SFX_POOL_SIZE = 4;
const _sfxPools = {};
const _sfxLastPlayed = {};

function sfxVolume() { return state && state.sfxVolume != null ? state.sfxVolume : 0.5; }
/* 隊友的音效走同一組音檔，但音量獨立（#87）。兩名隊友加上玩家一起打，
   全部同音量會吵到聽不出自己在做什麼；預設壓到主音量的一半，可以調也可以關。

   **設定要讀玩家那份 state**：這支是在換身期間被呼叫的，直接讀 `state`
   拿到的是隊友快照——快照裡是雇傭當下拷貝的舊音量，而且面板改的設定
   寫在玩家身上，隊友那份永遠不會變（實測不管怎麼調都固定 0.25）。 */
function allyOwner() {
  return (typeof allyOwnerState === 'function') ? allyOwnerState() : state;
}
function allySfxVolume() {
  const s = allyOwner();
  if (!s || s.allySfxOff) return 0;
  const base = s.sfxVolume != null ? s.sfxVolume : 0.5;
  const r = s.allySfxRatio != null ? s.allySfxRatio : 0.5;
  return base * r;
}
function setAllySfxRatio(val) {
  const s = allyOwner();
  s.allySfxRatio = Math.max(0, Math.min(1, val / 100));
  const t = document.getElementById('vol-ally-text');
  if (t) t.textContent = Math.round(s.allySfxRatio * 100) + '%';
  saveGame();
}
function setAllySfxOff(v) { allyOwner().allySfxOff = !!v; saveGame(); }

/* url 直接播。minGapMs 是同一個音效的最短間隔，用來擋 AoE 的連珠炮。*/
function playSfx(url, minGapMs, own) {   // own＝主角自己的事，隊友換身中也照主角音量
  if (!url) return;
  /* 靜音看玩家本人：隊友出手時 state 換成隊友快照（它存檔裡的 muted 是 false），
     以前按了靜音隊友的打擊音效照響（使用者 2026-11-13 回報） */
  const owner = typeof allyOwnerState === 'function' ? allyOwnerState() : state;
  if (owner && owner.muted) return;
  const byAlly = !own && typeof _allyActing !== 'undefined' && !!_allyActing;
  if (byAlly && allySfxVolume() <= 0) return;
  const now = gameNow();
  if (minGapMs && now - (_sfxLastPlayed[url] || 0) < minGapMs) return;
  _sfxLastPlayed[url] = now;

  let pool = _sfxPools[url];
  if (!pool) {
    pool = _sfxPools[url] = { list: [], next: 0 };
    for (let i = 0; i < SFX_POOL_SIZE; i++) pool.list.push(new Audio(url));
  }
  const a = pool.list[pool.next];
  pool.next = (pool.next + 1) % SFX_POOL_SIZE;
  // 換身中（隊友在打）走隊友自己的音量
  a.volume = byAlly ? allySfxVolume() : sfxVolume();
  try { a.currentTime = 0; } catch (e) { /* 還沒載完就不用倒帶 */ }
  a.play().catch(() => {});
}

// 檔名有中文，路徑要編碼過再交給 Audio
function sfxUrl(dir, name) { return dir + encodeURIComponent(name) + '.wav'; }

/* ---- 事件音效（#146）----
   升級、精煉成功、打贏 MVP、進遊戲各一段。

   檔名刻意用**英文**：既有那四個資料夾是中文名，而 `file://`（單機版就是雙擊
   index.html 打開的）不會自己補 URL 編碼，當初整批 404 過一次，
   註解就寫在上面 SFX_DIR_* 那一段。英文路徑不必編碼，也就沒有那個坑。

   走 playSfx()，所以靜音開關與音效音量都是現成的。
   minGap 是為了擋連發：一次 gainExp 可能連升好幾級（離線回來尤其），
   精煉連點也一樣，不擋的話會變成一串疊在一起的爆音。 */
const SFX_EVENT = {
  levelup: { file: 'levelup.ogg', gap: 1200 },
  refine: { file: 'refine_success.ogg', gap: 400 },
  mvp: { file: 'mvp_victory.ogg', gap: 2000 },
  login: { file: 'login.ogg', gap: 0 },
};
/* 現在的 state 是隊友：隊友換身中，而且沒有用 withOwner 換回主角。
   隊友打出最後一擊時主角照樣拿經驗升級，只看 _allyActing 會誤判成隊友升級（使用者 2026-12-27 回報） */
function stateIsAlly() {
  return typeof _allyActing !== 'undefined' && !!_allyActing && state !== _allyOwnerState;
}
function playEventSfx(kind) {
  const e = SFX_EVENT[kind];
  if (!e) return;
  // 隊友換身期間不播：升級的是隊友的快照，玩家沒升級卻聽到升級聲會很莫名
  if (stateIsAlly()) return;
  playSfx('WAV/event/' + e.file, e.gap, true);
}

function currentWeaponSfx() {
  const cat = typeof aspdCategoryOf === 'function' ? aspdCategoryOf(getEquipBaseItemId('weapon')) : 'bare';
  return SFX_WEAPON[cat] || SFX_WEAPON.bare;
}
function pickSfxName(v) { return Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v; }

/* 揮空：被閃過去的時候放（空手／拳套／槍械沒有對應的檔，那就不出聲）。
   這兩個都不設最短間隔——二刀連擊的第二段是緊接著的，設了就會被吃掉，
   聽起來只剩一下。攻擊本身有攻速間隔擋著，不會變成連珠炮。 */
function playAttackSound() {
  const name = pickSfxName(currentWeaponSfx().swing);
  if (name) playSfx(sfxUrl(SFX_DIR_SWING, name));
}

/* 命中：真的打進去才放。暴擊時整個換成 Critical.ogg，不放武器的命中音——
   暴擊本來就該聽起來跟普通一下不一樣。 */
const SFX_CRIT_URL = 'WAV/' + encodeURIComponent('爆擊') + '/Critical.ogg';
function playHitSound(isCrit) {
  if (isCrit) { playSfx(SFX_CRIT_URL); return; }
  const name = pickSfxName(currentWeaponSfx().hit);
  if (name) playSfx(sfxUrl(SFX_DIR_HIT, name));
}

/* 技能音效。三系箭術照等級連放，其餘法術依屬性放一次，補血放治癒術。
   物理技能沒有專屬音檔，交給普攻那組處理，這裡不出聲。 */
function playSkillSound(sk, lv) {
  if (!sk) return;
  if (skillHasPlanSfx(sk.id)) return;   // 官方音效由 playSkillPlanFx 跟著特效播
  // 有專屬音檔的技能優先，不再往下走箭術／屬性那幾條規則
  if (SFX_SKILL[sk.id]) { playSfx(SFX_SKILL[sk.id]); return; }
  const bolt = SFX_MAGIC_BOLT[sk.id];
  if (bolt) {
    const url = sfxUrl(SFX_DIR_MAGIC, bolt);
    const shots = Math.max(1, lv || 1);
    for (let i = 0; i < shots; i++) {
      // 第一發立刻放，後面照間隔排隊；播放間隔不受 minGap 限制
      setTimeout(() => playSfx(url), i * SFX_BOLT_GAP_MS);
    }
    return;
  }
  if (SFX_HEAL_TYPES.includes(sk.type)) {
    playSfx(sfxUrl(SFX_DIR_MAGIC, '治癒術'), 40);
    return;
  }
  if (SFX_MAGIC_TYPES.includes(sk.type)) {
    const name = SFX_MAGIC_BY_ELEMENT[sk.element];
    if (name) playSfx(sfxUrl(SFX_DIR_MAGIC, name), 40);
  }
}

// 異常狀態：'poison' | 'stun' | 'silence'
function playStatusSound(kind) {
  const name = SFX_STATUS[kind];
  if (name) playSfx(sfxUrl(SFX_DIR_STATUS, name), SFX_STATUS_GAP_MS);
}

let lastMonsterDefId = null; // 追蹤目前顯示的怪物，避免重複渲染
/* 畫面上怪物區的簽章。空的時候也要有固定值（地圖＋討伐中），
   原本空時記 null、比對用 ''，永遠不相等 → 搜尋中／城鎮裡每拍整區重畫 */
function monsterListKey() {
  const list = state.monsters || [];
  return list.length ? list.map(m => m.id + ':' + m.defId).join(',') : 'empty:' + state.mapId + ':' + (state.bossHunt ? 1 : 0);
}
function renderMonster() {
  const wrap = document.getElementById('monster-area');
  if (!wrap) return;
  if (!state.monsters || state.monsters.length === 0) {
    const graves = takeMonsterGraves(wrap);
    lastMonsterDefId = monsterListKey();
    const map = currentMap();
    // 地圖族群模式：整張圖一直有怪，空檔是在走去找下一隻，不顯示「搜尋中」（使用者 2026-12-12）
    const field = !!(state.mobField && state.mobField.mapId === state.mapId);
    if (state.bossHunt && MONSTERS[state.bossHunt.defId]) {
      wrap.innerHTML = huntBossSlotHtml(state.bossHunt);
      wrap.querySelectorAll('img[data-def]').forEach(img => mobAnimBind(img));
    } else if ((map && map.monsters.length === 0) || state.bossHunt || field) {   // 討伐首領中畫面上有討伐條，不顯示「搜尋中」
      wrap.innerHTML = '';
    } else {
      wrap.innerHTML = '<div class="monster-empty">搜尋中…</div>';
    }
    putMonsterGraves(wrap, graves);
    layoutBattlefield();
    return;
  }

  /* 只增減有變的格子（使用者 2026-12-12：怪會閃）。地圖族群模式怪是一隻一隻上場、下場，
     以前整排 innerHTML 重畫：每隻的圖重載、動畫從頭、位置先跳到 0 再歸位，看起來就是一直閃 */
  let host = wrap.querySelector('.monster-semi-circle');
  if (!host) {
    const graves = takeMonsterGraves(wrap);
    wrap.innerHTML = '<div class="monster-semi-circle"></div>';
    host = wrap.firstChild;
    putMonsterGraves(wrap, graves);
  }
  // 倒地中的格子留在原地：拔掉再插回去，倒地動畫會從頭播
  wrap.querySelectorAll('.monster-empty').forEach(el => el.remove());   // 空檔時寫的「搜尋中」
  const want = new Set(state.monsters.map(m => 'monster-slot-' + m.id));
  host.querySelectorAll('.monster-slot:not(.dying)').forEach(el => { if (!want.has(el.id)) el.remove(); });
  const added = [];
  state.monsters.forEach((mon, idx) => {
    const def = MONSTERS[mon.defId];
    const isTarget = idx === 0;
    const big = !!(def && (def.isMvp || def.isBoss));
    let slot = document.getElementById('monster-slot-' + mon.id);
    if (slot && !slot.classList.contains('dying')) {
      if (slot.classList.contains('target') !== isTarget) {
        slot.classList.toggle('target', isTarget);
        const nm = slot.querySelector('.monster-name');
        if (nm) nm.style.fontSize = isTarget ? '12px' : '10px';
        const bar = slot.querySelector('.monster-hp-bar');
        if (bar) bar.style.width = (big ? 80 : (isTarget ? 60 : 48)) + 'px';
      }
      return;
    }
    // T2：照原圖大小（mobBoxSize）；沒有動畫表的等靜態圖載入後再定（mobStaticSize）
    const box = mobBoxSize(def) || [56, 56];
    const tmp = document.createElement('div');
    tmp.innerHTML = `
      <div class="monster-slot ${isTarget ? 'target' : ''}" id="monster-slot-${mon.id}" style="transform:translate(-50%,-50%);">
        ${def.look ? `<canvas class="vfoe-paper" data-vdef="${mon.defId}"></canvas>`
          : `<img src="${monsterImgSrc(mon.defId)}" data-def="${mon.defId}" alt="${def.name}" style="width:${box[0]}px;height:${box[1]}px;" onload="mobStaticSize(this)" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">`}
        <div class="monster-name${def.quest ? ' quest' : ''}" style="font-size:${isTarget ? '12' : '10'}px;">${def.name} Lv.${def.level}</div>
        <div class="monster-tags">${monsterTagsHtml(def)}</div>
        <div class="monster-hp-bar" style="width:${big ? 80 : (isTarget ? 60 : 48)}px;"><div id="monster-hp-bar-${mon.id}" class="monster-hp-fill" style="width:${pct(mon.hp, mon.maxHp)}%"></div></div>
        <div id="monster-hp-text-${mon.id}" style="font-size:10px;color:var(--ink-dim);">${monHpText(mon)}</div>
        <div id="monster-ail-${mon.id}" class="monster-ail"></div>
      </div>`;
    slot = tmp.firstElementChild;
    host.appendChild(slot);
    added.push(slot);
  });
  added.forEach(sl => sl.querySelectorAll('img[data-def]').forEach(img => mobAnimBind(img)));
  lastMonsterDefId = monsterListKey();
  layoutBattlefield();
}

/* 討伐讀秒時把那隻王畫出來（使用者 2026-12-12：至少知道在打誰）。只是擺著播待機：
   不在 state.monsters 裡，引擎打不到、點不到（.hunt-show 排除在手操點怪外），結算照討伐規則。
   格子編號用討伐先排好的 monId，時間到 killMonster 的倒下動畫就播在這一格 */
function huntBossSlotHtml(h) {
  const def = MONSTERS[h.defId];
  const box = mobBoxSize(def) || [80, 80];
  return `<div class="monster-semi-circle"><div class="monster-slot hunt-show" id="monster-slot-${h.monId != null ? h.monId : 'hunt'}" style="transform:translate(-50%,-50%);">
    <img src="${monsterImgSrc(h.defId)}" data-def="${h.defId}" alt="${def.name}" style="width:${box[0]}px;height:${box[1]}px;" onload="mobStaticSize(this)" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">
    <div class="monster-name">${def.isMvp ? '<b class="hunt-mvp-tag">MVP</b> ' : ''}${def.name} Lv.${def.level}</div>
    <div class="monster-tags">${monsterTagsHtml(def)}</div>
    <div class="hunt-show-note">討伐中</div>
  </div></div>`;
}
const HUNT_BOSS_AT = { x: 74, y: 50 };   // 戰場上的固定位置（場景百分比）：玩家前方
function layoutHuntBoss() {
  const slot = state.bossHunt && document.querySelector('#monster-area .monster-slot.hunt-show:not(.dying)');
  if (!slot) return;
  const local = sceneToLocal(slot.offsetParent || slot.parentElement, HUNT_BOSS_AT.x, HUNT_BOSS_AT.y);
  if (local) { slot.style.left = local.x + 'px'; slot.style.top = local.y + 'px'; }
  const img = slot.querySelector('img');
  if (!img) return;
  // 面向玩家（朝左）：動畫表的圖原本朝左不翻，靜態圖原本朝右要翻（跟一般怪同一套）
  const flip = !img._maDef, offX = img._maOffX || 0;
  img.style.transform = (offX ? `translateX(${flip ? -offX : offX}px) ` : '') + (flip ? 'scaleX(-1)' : '');
  if (img._maDef && img._maAct !== 'die' && img._maAct !== 'idle') mobAnimPlay(img, 'idle', false);
}

/* 升級特效（使用者 2026-12-27）：原作的 .str，跟著角色走。基礎等級＝天使（angel.str）、職業等級＝鞭炮（joblvup.str）。
   一口氣升好幾級只放一次；同一種播完前不再疊 */
const LEVEL_FX = {
  base: { str: 'angel', lift: 14, solid: true },  // 原檔是加亮，淺色地面上會糊成一團白，看不出天使
  job: { str: 'joblvup', lift: 34 },              // 「JOB LV UP!!」抬到頭上，不被角色擋到
};
const LEVEL_FX_SCALE = 0.6;
const LEVEL_FX_MAX_MS = 4000;   // 載入最多 1.5 秒＋播放 1.7 秒；中途被 stopAll 清掉（回選角）也會自己解除
const _levelFxLive = {};
function levelFxPoint(lift) {
  const ps = document.getElementById('player-sprite');
  const r = ps && !document.hidden && ps.getBoundingClientRect();
  return r && r.width ? { x: r.left + r.width / 2, y: r.bottom - 6 - lift } : null;
}
function playLevelFx(kind) {
  const F = LEVEL_FX[kind], p = levelFxPoint(F.lift);
  if (!p || performance.now() < (_levelFxLive[kind] || 0) || typeof StrPlayer === 'undefined') return;
  const until = _levelFxLive[kind] = performance.now() + LEVEL_FX_MAX_MS;
  const h = StrPlayer.play(F.str, p.x, p.y, { scale: LEVEL_FX_SCALE, solid: F.solid, onDone: () => { _levelFxLive[kind] = 0; } });
  const follow = () => {
    if (_levelFxLive[kind] !== until || performance.now() >= until) return;
    const q = levelFxPoint(F.lift);
    if (!q) { h.stop(); _levelFxLive[kind] = 0; return; }   // 離開畫面就收掉
    if (h.e) { h.e.x = q.x; h.e.y = q.y; }
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
}
function showLevelUpFx(base, job) {
  if (stateIsAlly()) return;
  if (base) playLevelFx('base');
  if (job) playLevelFx('job');
}

/* 打倒 MVP 的演出（使用者 2026-12-12）：原作的 mvp.str（grf 的 effect/mvp.str，scripts/gen_skill_fx.py 轉成
   images/effects/str/mvp.js），跟原作一樣播在取得 MVP 的人（玩家）身上；畫面中間再列首領名字、「取得 MVP 道具」與道具圖示，
   約 3.6 秒淡出。同一時間只放一個（離線結算一次打很多隻時不疊滿畫面） */
let _mvpBannerUntil = 0;
function showMvpBanner(def, items) {
  const scene = document.getElementById('battle-scene');
  if (!scene || !def || Date.now() < _mvpBannerUntil) return;
  _mvpBannerUntil = Date.now() + 3600;
  const ps = document.getElementById('player-sprite');
  if (ps && typeof StrPlayer !== 'undefined') {
    const r = ps.getBoundingClientRect();
    if (r.width) StrPlayer.play('mvp', r.left + r.width / 2, r.bottom - 6, { scale: 0.6 });
  }
  scene.querySelectorAll('.mvp-banner').forEach(el => el.remove());
  const nm = id => (ITEMS[id] && ITEMS[id].name) || (CARDS[id] && CARDS[id].name) || id;
  const list = (items || []).slice(0, 6).map(id => `<span class="mvp-item"><img src="${itemImgSrc(id)}" alt="" onerror="this.style.display='none'">${nm(id)}</span>`).join('');
  const el = document.createElement('div');
  el.className = 'mvp-banner';
  el.innerHTML = `<div class="mvp-boss">打倒 MVP：${def.name}</div>
    ${items && items.length ? `<div class="mvp-get">取得 MVP 道具</div><div class="mvp-items">${list}${items.length > 6 ? '…' : ''}</div>` : ''}`;
  scene.appendChild(el);
  setTimeout(() => el.remove(), 3700);
}

// 世界首領打不死，腳下不寫血量（看上方的累計傷害）
function monHpText(mon) { return (MONSTERS[mon.defId] || {}).worldBoss ? '' : `${Math.max(0, Math.floor(mon.hp))}/${mon.maxHp}`; }
// 只更新 HP 條
function updateMonsterHp() {
  if (!state.monsters || state.monsters.length === 0) return;
  state.monsters.forEach(mon => {
    const hpBar = document.getElementById(`monster-hp-bar-${mon.id}`);
    const hpText = document.getElementById(`monster-hp-text-${mon.id}`);
    if (hpBar) hpBar.style.width = pct(mon.hp, mon.maxHp) + '%';
    setTxt(hpText, monHpText(mon));
    // 異常狀態圖示（跟著 HP 條一起刷新，不用另外開一條計時器）
    const ailEl = document.getElementById(`monster-ail-${mon.id}`);
    if (ailEl && typeof ailList === 'function') {
      const list = ailList(mon);
      let html = list.map(t => `<span title="${MON_AILMENTS[t].name}">${MON_AILMENTS[t].icon}</span>`).join('');
      // 怪物自己的增益（#36）：跟異常狀態同一排，用不同底色區分
      if (typeof monBuffList === 'function') {
        html += monBuffList(mon).map(k =>
          `<span class="mon-buff" title="${MON_BUFF_LABELS[k] || k}">${MON_BUFF_ICONS[k] || '✨'}</span>`).join('');
      }
      if (ailEl.innerHTML !== html) ailEl.innerHTML = html;
      // T24：石化灰階、冰凍冰藍（濾鏡在 css .ail-stone／.ail-freeze）
      const slot = ailEl.closest('.monster-slot');
      if (slot) {
        slot.classList.toggle('ail-stone', list.includes('stone'));
        slot.classList.toggle('ail-freeze', list.includes('freeze'));
        // 打王：紅圈倒數（蓄力）時王身上發光，魔法紫、物理紅（css .boss-casting）
        const cast = mon._bossCast && (state.bossCasts || []).find(c => c.uid === mon._bossCast);
        slot.classList.toggle('boss-casting', !!cast && cast.kind !== 'magic');
        slot.classList.toggle('boss-casting-magic', !!cast && cast.kind === 'magic');
      }
      if (slot) syncFreezeIce(slot, list.includes('freeze'));
    }
  });
}

/* 冰凍的冰塊（使用者 2026-11-16：怪物變藍、腳下一塊冰）：官方冰晶貼圖 freeze_ice（黑底，CSS 用濾色疊掉黑色），
   釘在怪物圖的底部，寬度跟著怪物圖。元素放在怪物格子裡，怪物移動、死掉時跟著走／一起消失。 */
function syncFreezeIce(slot, frozen) {
  let ice = slot.querySelector(':scope > .freeze-ice');
  if (!frozen) { if (ice) ice.remove(); return; }
  const img = slot.querySelector('img, canvas');
  if (!img || !img.offsetWidth) return;
  if (!ice) {
    ice = document.createElement('span');
    ice.className = 'freeze-ice';
    slot.appendChild(ice);
  }
  ice.style.left = (img.offsetLeft + img.offsetWidth / 2) + 'px';
  ice.style.top = (img.offsetTop + img.offsetHeight) + 'px';
  ice.style.width = Math.max(30, img.offsetWidth * 0.9) + 'px';
}

/* 怪物身上的增益（#36）在 HP 條下面的圖示。鍵對應 engine.js 的 MON_BUFF_KEYS */
const MON_BUFF_ICONS = { atkPct: '💪', aspdPct: '💨', fleeFlat: '🌀', cutPct: '🛡️', block: '🛡️', reflect: '🔁', maxRoll: '🎯', pneuma: '✨', landprot: '🟫', stoneskin: '🗿', mmirror: '💠', hide: '👻', assumptio: '🕊️' };   // 石頭、鏡子的新版符號 Windows 10 顯示成空格
const MON_BUFF_LABELS = {
  atkPct: '攻擊力提升', aspdPct: '攻速提升', fleeFlat: '迴避提升',
  cutPct: '受到的傷害下降', block: '自動防禦（機率完全擋下）', reflect: '反射盾', maxRoll: '傷害固定最大值', pneuma: '光之障壁（擋遠距離普攻）', landprot: '大地結界（附近放不住地面技能）', stoneskin: '石膚（物防上升、魔防下降）', mmirror: '魔法反射（機率彈回魔法）', hide: '隱匿（打不到）', assumptio: '聖母之祈福（受到的傷害減少）',
};

/* ---------------- 傷害飄字系統 ---------------- */
let damageFloatId = 0;
let pendingFloatTargetId = null; // showDamageFloatAt() 用來把飄字釘在指定怪物身上；只有本檔會動它
let _floatDelayMs = 0; // 累積延遲，讓連續飄字錯開

/* 把飄字打在**指定的那一隻怪**身上（範圍技、多段技用）。

   engine.js 以前是自己 `pendingFloatTargetId = mon.id`（跨檔案寫 ui.js 的變數），
   而且另外兩處乾脆自己 createElement 拼一顆飄字出來——等於同一件事有三份實作，
   偏移錯開、暴擊特效、存活時間都對不上。統一走這支。 */
/* 怪倒下、格子拿掉後，飄字仍要出在牠原本的位置（二連矢 100＋100 打 50 血的怪，也要看到兩下與合計 200）。
   格子還在時記下位置；拿掉後回傳一個只會報位置的替身，不退回「目前的目標」（那會飄到別隻頭上）。 */
const _monSlotRects = new Map();
function rememberMonSlot(id, slot) {
  if (!slot) return;
  const r = recentRect(slot);
  if (r.width || r.height) _monSlotRects.set(String(id), { rect: r, at: gameNow() });
  if (_monSlotRects.size > 40) _monSlotRects.delete(_monSlotRects.keys().next().value);
}
function monSlotAnchor(id) {
  if (id == null) return null;
  const slot = document.getElementById('monster-slot-' + id);
  if (slot) return slot;
  const c = _monSlotRects.get(String(id));
  if (!c || gameNow() - c.at > 3000) return null;
  return { getBoundingClientRect: () => c.rect, ghost: true };
}
function showDamageFloatAt(monsterInstanceId, dmg, type, element) {
  const slot = document.getElementById('monster-slot-' + monsterInstanceId);
  if (slot) rememberMonSlot(monsterInstanceId, slot);
  else if (!monSlotAnchor(monsterInstanceId)) return;
  if (slot && type !== 'heal' && type !== 'miss' && type !== 'miss-red') playMonsterHit(monsterInstanceId);
  const prev = pendingFloatTargetId;
  pendingFloatTargetId = monsterInstanceId;
  try { showDamageFloat(dmg, type, element); }
  finally { pendingFloatTargetId = prev; }
}

/* 角色頭上的飄字、泡泡：同一拍的先排著，位置一起量完再一起放。
   邊量邊放會每個字重算一次版面，被幾十隻圍住時（無盡之塔）畫面只剩每秒幾格 */
let _floatJobs = null;
function queueActorFloat(actorEl, place) {   // place(rect, 有沒有用紙娃娃定位)
  if (!_floatJobs) {
    _floatJobs = [];
    queueMicrotask(() => {
      const jobs = _floatJobs, seen = new Map();
      _floatJobs = null;
      jobs.forEach(j => {
        if (seen.has(j.actorEl)) return;
        const paper = j.actorEl.querySelector('canvas'), ok = !!(paper && paper.offsetWidth);
        seen.set(j.actorEl, { ok, rect: ok ? paperRect(paper) : j.actorEl.getBoundingClientRect() });
      });
      jobs.forEach(j => { const p = seen.get(j.actorEl); j.place(p.rect, p.ok); });
    });
  }
  _floatJobs.push({ actorEl, place });
}

// 在玩家頭上顯示飄字
function showPlayerFloat(dmg, type) {
  if (powerSave) return;
  const el = document.createElement('div');
  el.className = 'damage-float';
  if (type === 'crit') el.classList.add('crit');
  else if (type === 'heal') el.classList.add('heal');
  else if (type === 'sp') el.classList.add('sp');
  else if (type === 'miss') el.classList.add('miss');
  else if (type === 'element-good') el.classList.add('element-good');
  else if (type === 'element-bad') el.classList.add('element-bad');
  // 角色被打（含 MISS）一律紅字，比照官方（使用者 2026-11-14）；補 HP 綠字、補 SP 藍字
  const recover = type === 'heal' || type === 'sp';
  // 自己打怪落空的 MISS 也是紅字（使用者 2026-12-13 改，原本白字）；GUARD／免傷／詠唱中斷這類被打時的字一樣紅字
  if (!recover) el.classList.add('taken');
  el.textContent = dmg;

  // 換身中（隊友被打、隊友自己的 MISS）飄在那位隊友頭上
  let playerEl = null;
  const ally = (typeof _allyActing !== 'undefined') ? _allyActing : null;
  if (ally) {
    const owner = (typeof _allyOwnerState !== 'undefined' && _allyOwnerState) || state;
    const i = ((owner && owner.allies) || []).indexOf(ally);
    if (i >= 0) playerEl = document.getElementById('ally-sprite-' + i);
  }
  if (!playerEl) playerEl = document.getElementById('player-sprite');
  if (playerEl) {
    /* 回復量打在角色身上、比頭低一點（使用者 2026-11-14，比照官方）：用紙娃娃 canvas 的範圍定位 */
    /* 一律用紙娃娃 canvas 定位：角色外框比人高很多（手機版頭頂上還空 70px），貼外框頂端會飄到戰場最上面（使用者 2026-11-23） */
    queueActorFloat(playerEl, (rect, paper) => {
      el.style.position = 'fixed';
      el.style.left = (rect.left + rect.width / 2 + (type === 'miss' ? 0 : (Math.random() - 0.5) * (recover ? 8 : 20))) + 'px';   // MISS 正中往上飄
      el.style.top = (recover && paper ? rect.top + rect.height * 0.4 : rect.top - (paper ? 4 : 10)) + 'px';
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1500);
    });
  }
}

/* 完全迴避的「LUCKY!!」泡泡（使用者 2026-12-02，比照官方：msg.spr 第 3 組動作，scripts/gen_lucky.py）。
   播在被打的人頭上一次；ally 不給就看換身中的隊友，都沒有就是玩家 */
const LUCKY_FX = { src: 'images/effects/lucky.png', w: 38, h: 24, frames: 28, ms: 25, scale: 1 };   // 原圖大小（使用者 2026-12-03：1.5 倍太大）
function showLuckyBubble(ally) {
  let host = null;
  const who = ally || ((typeof _allyActing !== 'undefined') ? _allyActing : null);
  if (who) {
    const owner = (typeof _allyOwnerState !== 'undefined' && _allyOwnerState) || state;
    const i = ((owner && owner.allies) || []).indexOf(who);
    if (i >= 0) host = document.getElementById('ally-sprite-' + i);
  }
  if (!host) host = document.getElementById('player-sprite');
  if (!host) return;
  const F = LUCKY_FX, w = F.w * F.scale, h = F.h * F.scale;
  const el = document.createElement('div');
  el.className = 'lucky-bubble';
  Object.assign(el.style, {
    position: 'fixed',
    width: w + 'px', height: h + 'px', backgroundImage: `url(${F.src})`,
    backgroundSize: `${w * F.frames}px ${h}px`, backgroundRepeat: 'no-repeat', pointerEvents: 'none', zIndex: 60,
  });
  let i = 0;
  const step = () => {
    if (i >= F.frames) { el.remove(); return; }
    el.style.backgroundPosition = `${-i * w}px 0`;
    i++;
    setTimeout(step, F.ms);
  };
  queueActorFloat(host, rect => {
    el.style.left = (rect.left + rect.width / 2 - w / 2) + 'px';
    el.style.top = (rect.top - h) + 'px';
    document.body.appendChild(el);
    step();
  });
}

/* 屬性克制／被克／免疫時，在怪物頭上打一行屬性飄字。

   顏色跟著「攻擊方的屬性」走（火紅、水藍、風綠、地土黃…），
   跟傷害數字的綠/紫是兩回事——那個只表示賺到或吃虧，這個是告訴你打的是什麼屬性。
   位置比傷害數字再高一截，免得跟它疊在一起。 */
const ELEMENT_FLOAT_LABEL = {
  none: '無', water: '水', earth: '地', fire: '火', wind: '風',
  poison: '毒', holy: '聖', shadow: '暗', ghost: '念', undead: '不死',
};
const _eleFloatAt = new Map();   // 怪＋屬性＋倍率 → 上次跳字時間：同一行還在畫面上就不疊第二行
const ELE_FLOAT_MS = 1200;
function showElementFloat(monsterInstanceId, element, mult) {
  const key = monsterInstanceId + '|' + element + '|' + mult, nowMs = Date.now();
  if (nowMs - (_eleFloatAt.get(key) || 0) < ELE_FLOAT_MS) return;
  let targetEl = monsterInstanceId != null ? monSlotAnchor(monsterInstanceId) : null;
  if (!targetEl) targetEl = document.querySelector('.monster-slot.target');
  if (!targetEl) return;

  const el = document.createElement('div');
  el.className = 'element-float ele-' + (element || 'none');
  if (mult === 0) el.classList.add('immune');
  else if (mult < 1) el.classList.add('weak');
  const name = ELEMENT_FLOAT_LABEL[element] || ELEMENT_FLOAT_LABEL.none;
  el.textContent = mult === 0 ? `${name} 免疫` : `${name} ×${Math.round(mult * 100)}%`;

  const rect = targetEl.getBoundingClientRect();
  el.style.position = 'fixed';
  el.style.left = (rect.left + rect.width / 2) + 'px';
  /* 再往上移；怪站在玩家下方時，字會剛好落在玩家身上，改放到玩家頭頂（使用者 2026-12-18） */
  let top = rect.top - 58;
  const host = document.getElementById('player-sprite');
  const pr = host && fxRectOf(host);
  if (pr && pr.width && Math.abs(rect.left + rect.width / 2 - (pr.left + pr.width / 2)) < pr.width / 2 + 30
    && top + 20 > pr.top && top - 30 < pr.bottom) top = pr.top - 24;
  el.style.top = Math.max(4, top) + 'px';
  document.body.appendChild(el);
  if (_eleFloatAt.size > 200) _eleFloatAt.clear();
  _eleFloatAt.set(key, nowMs);
  setTimeout(() => el.remove(), ELE_FLOAT_MS);
}

/* 同時存在的飄字上限（#117）。

   每顆飄字都要 `getBoundingClientRect()`（強制 layout）再 appendChild，
   成本隨畫面上已有的節點數增加。平常一秒十幾顆沒問題，但濺射、多段技
   疊在一起時會瞬間爆量，
   而飄字要 1.5 秒才消失——多出來的那些人眼也分不出來，直接不生成。 */
const MAX_LIVE_FLOATS = 48;
let _liveFloats = 0;

function showSkillNameFloat(name, lv) {
  if (!name) return;
  if (typeof skillDisplayName === 'function') name = skillDisplayName(name);
  const ally = (typeof _allyActing !== 'undefined') ? _allyActing : null;
  let host = null;
  if (ally) {
    const owner = (typeof _allyOwnerState !== 'undefined' && _allyOwnerState) || state;
    const list = (owner && owner.allies) || [];
    const i = list.indexOf(ally);
    if (i >= 0) host = document.getElementById('ally-sprite-' + i);
  }
  if (!host) host = document.getElementById('player-sprite');
  if (!host) return;
  const paper = host.querySelector('canvas');
  const rect = paper && paper.offsetWidth ? paperRect(paper) : host.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  const el = document.createElement('div');
  el.className = 'skill-name-float';
  el.textContent = lv ? (name + ' Lv' + lv) : name;
  el.style.left = (rect.left + rect.width / 2) + 'px';
  el.style.top = rect.top + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 950);
}
function showDamageFloat(dmg, type, element) {
  if (powerSave) return;
  if (_liveFloats >= MAX_LIVE_FLOATS && type !== 'crit') return;
  // 找到目標怪物 DOM 元素來取得座標
  let targetEl = null;
  if (pendingFloatTargetId != null) {
    targetEl = monSlotAnchor(pendingFloatTargetId);
    if (!targetEl) return;   // 指定的那隻已不在、位置也過期：不飄到別隻頭上
  }
  if (!targetEl) targetEl = document.querySelector('.monster-slot.target');

  // 暴擊走專屬特效：星爆圖 + 中間的黃色數字，不再另外飄一次字
  if (type === 'crit') { showCritEffect(dmg, targetEl); return; }

  const el = document.createElement('div');
  el.className = 'damage-float';
  if (type === 'crit') el.classList.add('crit');
  else if (type === 'heal') el.classList.add('heal');
  else if (type === 'miss') el.classList.add('miss');
  else if (type === 'miss-red') el.classList.add('miss');   // 怪打角色落空：怪頭上白字（使用者 2026-12-13 跟自己落空的紅字對調）
  else if (type === 'element-good') el.classList.add('element-good');
  else if (type === 'element-bad') el.classList.add('element-bad');
  else if (type === 'element-immune') el.classList.add('element-immune');
  /* 魔法傷害的數字照施法屬性上色（火紅、水藍、風綠、地土黃…），
     跟怪物頭上那行屬性飄字同一套顏色。
     **無屬性不加 class**——依使用者要求，維持跟物理傷害一模一樣的白字。
     資料裡的無屬性有兩種寫法：`SKILLS` 用 `neutral`（57 個），`ITEMS` 用 `none`（46 件），兩個都要擋。 */
  else if (element && element !== 'none' && element !== 'neutral') el.classList.add('ele-' + element);

  el.textContent = dmg;

  if (targetEl) {
    const rect = targetEl.ghost ? targetEl.getBoundingClientRect() : recentRect(targetEl);
    // 每次呼叫自動遞增偏移，讓連續傷害數字錯開
    const offsetX = (Math.random() - 0.5) * 8;
    el.style.position = 'fixed';
    if (type === 'miss' || type === 'miss-red') {
      // MISS 比照正版：在怪物頭頂正上方往上飄（使用者 2026-11-23），不參與傷害數字的錯開
      el.style.left = (rect.left + rect.width / 2) + 'px';
      el.style.top = rect.top + 'px';
    } else {
      el.style.left = (rect.left + rect.width * 0.55 + offsetX) + 'px';
      el.style.top = (rect.top + rect.height * 0.28) + 'px';
      _lastFloatAnchor = { left: parseFloat(el.style.left), top: parseFloat(el.style.top), at: gameNow() };
    }
    appendFloatLater(el, _floatDelayMs % FLOAT_STAGGER_SLOTS);
    _floatDelayMs++;
    // 快速重置：200ms 後歸零（一次攻擊間隔）
    clearTimeout(el._resetTimer);
    el._resetTimer = setTimeout(() => { _floatDelayMs = 0; }, 200);
  } else {
    // fallback：戰鬥區域中間
    el.style.position = 'absolute';
    el.style.left = '50%';
    el.style.top = '30%';
    const container = document.getElementById('damage-container');
    if (container) container.appendChild(el);
    else return;
  }
  _liveFloats++;
  setTimeout(() => { el.remove(); _liveFloats--; }, 1500 + (FLOAT_STAGGER_SLOTS - 1) * FLOAT_STAGGER_MS);
}

/* 白字出生點。黃字要接在它往上淡出的那段，不另找一個位置。 */
let _lastFloatAnchor = null;

/* 每隻怪頭上同時只留一顆黃字，新的出來舊的立刻拿掉。
   範圍技一次打好幾隻，所以按怪分開記（使用者 2026-11-27）。 */
const _comboTotals = new Map();   // monsterId → { el, timer }

/* 多段攻擊的黃字合計。停在白字淡出的高度，不淡出，時間到直接消失。 */
/* 黃字釘在那一隻怪的頭上。白字各自往右下拋，不帶著黃字一起走。 */
function pinComboTotal(el) {
  if (!el) { _comboTotals.forEach(c => { if (c.el) pinComboTotal(c.el); }); return; }
  const node = el;
  const target = comboAnchor(node);
  if (!target) return;   // 那隻已倒下：黃字停在原處
  const rect = target.ghost ? target.getBoundingClientRect() : recentRect(target);
  const left = (rect.left + rect.width / 2) + 'px', top = (rect.top - 4) + 'px';
  if (node.style.left !== left) node.style.left = left;
  if (node.style.top !== top) node.style.top = top;
}
function comboAnchor(node) {
  return node._monId != null ? monSlotAnchor(node._monId) : document.querySelector('.monster-slot.target');
}
/* 每一發各自排時間出黃字，出來時才換掉頭上那顆。
   以前新的一發會把還沒出來的那顆取消：自動戰鬥放二連矢每 0.4 秒一發、黃字要等 0.44 秒，
   結果一顆都出不來（使用者 2026-12-07）。 */
function showComboTotal(monsterId, total, waitMs) {
  if (powerSave) return;
  const n = Math.round(total);
  if (!(n > 0)) return;
  const key = monsterId != null ? monsterId : '_';
  // 等最後一段白字跳出來才出黃字
  setTimeout(() => {
    const targetEl = monsterId != null ? monSlotAnchor(monsterId) : document.querySelector('.monster-slot.target');
    if (!targetEl) return;
    const cur = _comboTotals.get(key) || {};
    _comboTotals.set(key, cur);
    if (cur.el) cur.el.remove();
    clearTimeout(cur.timer);
    const el = document.createElement('div');
    el.className = 'damage-float combo-total';
    el.textContent = String(n);
    el._monId = monsterId;
    el.style.position = 'fixed';
    pinComboTotal(el);
    document.body.appendChild(el);
    cur.el = el;
    cur.timer = setTimeout(() => {
      if (cur.el !== el) return;
      el.remove();
      _comboTotals.delete(key);
    }, 700);
  }, waitMs || 320);
}

/* 一發技能拆成多段數字（二連矢、火箭術）。實際扣血仍是呼叫端算好的 total，這裡只拆顯示。 */
function showSkillHitNumbers(monsterId, total, hits, element, crit) {
  const sum = Math.round(total);
  let n = hits | 0;
  if (n < 1) n = 1;
  if (sum > 0 && sum < n) n = sum;
  if (n <= 1 || typeof showDamageFloatAt !== 'function') {
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(monsterId, '-' + sum, crit ? 'crit' : 'normal', element);
    return;
  }
  const each = Math.floor(sum / n);
  let rest = sum;
  for (let i = 0; i < n; i++) {
    const part = i === n - 1 ? rest : each;
    rest -= part;
    if (part > 0) showDamageFloatAt(monsterId, '-' + part, crit ? 'crit' : 'normal', element);
  }
  showComboTotal(monsterId, sum, Math.min(n, FLOAT_STAGGER_SLOTS) * FLOAT_STAGGER_MS + 200);
}

/* 怪物圖集。images/mob_anim/<imgId>.png 一格一幀，index.json 標 idle／walk／hit／die。
   沒有圖檔的怪維持原本的靜態圖。
   場上還沒有真正的位移，走路幀是上下跳的，站著播會狂跳。活著先循環待機。
   被打播一次受擊，死掉停在最後一幀。 */
const MOB_ANIM_DIR = 'images/mob_anim/';
const MOB_ANIM_BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const MOB_ANIM_ONCE = { hit: 1, die: 1, attack: 1, strike: 1, burst: 1 };   // 攻擊：每出手一次播一次（使用者 2026-11-16）
let MOB_ANIM = null;
let mobAnimTimer = null;
const mobAnimMiss = {};

function applyMobAnimTable(j) {
  if (!j) return;
  MOB_ANIM = Object.assign(j, WB_ANIM);   // 世界首領自己的圖（js/world_boss.js）
  document.querySelectorAll('.monster-slot:not(.dying) img[data-def]').forEach(mobAnimBind);
}
function loadMobAnim() {
  /* 直接點開 index.html 時瀏覽器不允許 fetch 讀本機 json，改吃 script 掛上的表。 */
  if (window.MOB_ANIM_TABLE) applyMobAnimTable(window.MOB_ANIM_TABLE);
  if (location.protocol === 'file:') return;
  fetch(MOB_ANIM_DIR + 'index.json').then(r => r.ok ? r.json() : null).then(j => {
    if (j) applyMobAnimTable(j);
  }).catch(() => {});
}
function mobLoopAct(d) {
  if (d.actions.idle) return 'idle';
  if (d.actions.walk) return 'walk';
  return null;
}
function mobAnimEnsureRows(d) {
  if (d._rows) return;
  let n = 0;
  // 取最後一格，不能加總：飾品版寵物的攻擊／受擊共用待機那幾格，加總會多算一列、圖被拉高切掉
  Object.keys(d.actions).forEach(k => { n = Math.max(n, d.actions[k].start + d.actions[k].frames); });
  d._total = n;
  d._rows = Math.ceil(n / d.cols);
}
function mobAnimBind(img) {
  if (!MOB_ANIM || !img || img._maDef || img._maProbe) return;
  const defId = img.getAttribute('data-def');
  const mon = defId && MONSTERS[defId];
  const id = mon && mon.imgId;
  if (!id || mobAnimMiss[id]) return;
  const d = MOB_ANIM[String(id)];
  if (!d || !d.actions) return;
  img._maProbe = true;
  const im = new Image();
  im.onload = () => {
    if (!img.isConnected) return;
    mobAnimApply(img, d, id);
    const slot = img.closest('.monster-slot');
    mobAnimPlay(img, slot && slot.classList.contains('dying') ? 'die' : mobLoopAct(d), true);
  };
  im.onerror = () => { mobAnimMiss[id] = 1; };
  im.src = MOB_ANIM_DIR + id + '.png';
}
/* 怪物資訊第二行：[種族][屬性等級][體型]。屬性等級來自 rAthena ElementLevel（MOB_MOVE.eleLv） */
function monsterTagsHtml(def) {
  if (!def) return '';
  const mv = typeof MOB_MOVE !== 'undefined' && MOB_MOVE[def.id];
  const lv = (mv && mv.eleLv) || 1;
  const tags = [];
  if (def.race) tags.push(`<span class="mtag">${RACE_LABELS[def.race] || def.race}</span>`);
  tags.push(`<span class="mtag elem-${def.element || 'none'}">${ELEMENT_NAMES[def.element] || '無'}${lv}</span>`);
  if (def.size) tags.push(`<span class="mtag">${SIZE_LABELS[def.size] || def.size}</span>`);
  return tags.join('');
}
/* 怪物顯示大小（T2）。原版客戶端照圖檔像素畫怪、不縮放，所以原圖多大遊戲裡就多大。
   全部乘同一個倍率：讓客戶端約 88px 高的人型對上戰場紙娃娃的 BATTLE_CHAR_H，怪與角色的比例就跟原版一樣。
   太大的封頂 MOB_MAX_H，免得蓋住整個戰場（150 會把深淵騎士壓成 69%，使用者 2026-12-19 改 230）。 */
const MOB_PX_SCALE = BATTLE_CHAR_H / 88;
const MOB_MAX_H = 230;
function mobBoxSize(def) {
  const d = MOB_ANIM && def && MOB_ANIM[String(def.imgId)];
  if (!d || !d.fit) return null;
  const k = d.px || Math.min(MOB_PX_SCALE, MOB_MAX_H / d.fit[1]);
  return [Math.max(8, Math.round(d.fit[0] * k)), Math.max(8, Math.round(d.fit[1] * k))];
}
/* 沒有動畫表的怪：靜態圖載入後照原圖像素定大小（佔位圖維持 56） */
function mobStaticSize(img) {
  if (img._maDef || img._maProbe || !img.naturalHeight) return;
  if (/_placeholder/.test(img.src)) return;
  const k = Math.min(MOB_PX_SCALE, MOB_MAX_H / img.naturalHeight);
  img.style.width = Math.round(img.naturalWidth * k) + 'px';
  img.style.height = Math.round(img.naturalHeight * k) + 'px';
}
function mobAnimApply(img, d, id) {
  mobAnimEnsureRows(d);
  img._maDef = d;
  if (!img._maBox0) img._maBox0 = [img.clientWidth || 80, img.clientHeight || img.clientWidth || 80];
  const bw = img._maBox0[0], bh = img._maBox0[1];
  /* 只照待機大小縮放（T2）。以前格子超過待機 2.2 倍就整隻再縮小，
     重產原圖後攻擊特效大的怪（闇神官等）會被縮成 6 成，2026-11-06 拿掉 */
  const k = Math.min(bw / d.fit[0], bh / d.fit[1]);
  img._maK = k;
  // 腳底錨點不一定在格子正中（特效往一側延伸的怪），水平位移讓身體對準位置
  img._maOffX = Math.round((d.cell[0] / 2 - d.anchor[0]) * k);
  img.src = MOB_ANIM_BLANK;
  img.style.backgroundImage = 'url("' + MOB_ANIM_DIR + id + '.png")';
  img.style.backgroundRepeat = 'no-repeat';
  img.style.width = Math.round(d.cell[0] * k) + 'px';
  img.style.height = Math.round(d.cell[1] * k) + 'px';
  img.style.marginBottom = Math.round((bh - d.cell[1] * k) / 2) + 'px';
  img._maAct = '';
  img._maFrame = -1;
  if (!mobAnimTimer) mobAnimTimer = setInterval(mobAnimTick, 33);
}
function mobAnimPlay(img, act, force) {
  const d = img && img._maDef;
  if (!d || !act) return;
  let a = d.actions[act];
  if (!a) {
    act = mobLoopAct(d);
    a = act && d.actions[act];
    if (!a) return;
  }
  if (!force && img._maAct === act) return;
  img._maAct = act;
  img._maT0 = gameNow();
  img._maFrame = -1;
}
function mobAnimDraw(img, d, idx) {
  if (img._maFrame === idx) return;
  img._maFrame = idx;
  const k = img._maK || 1, cw = d.cell[0] * k, ch = d.cell[1] * k;
  const col = idx % d.cols, row = (idx / d.cols) | 0;
  img.style.backgroundSize = (d.cols * cw).toFixed(1) + 'px ' + (d._rows * ch).toFixed(1) + 'px';
  img.style.backgroundPosition = (-(col * cw)).toFixed(1) + 'px ' + (-(row * ch)).toFixed(1) + 'px';
}
function mobAnimTickSprites() {
  const now = gameNow();
  document.querySelectorAll('.monster-slot img').forEach(img => {
    const d = img._maDef;
    if (!d) return;
    const a = d.actions[img._maAct];
    if (!a) return;
    const delay = a.delay * (img._maAct === 'walk' ? 2.4 : 1);
    let n = ((now - img._maT0) / delay) | 0;
    if (n >= a.frames) {
      if (img._maAct === 'die') n = a.frames - 1;
      else if (MOB_ANIM_ONCE[img._maAct]) {
        mobAnimPlay(img, mobLoopAct(d), true);
        return;
      } else n = n % a.frames;
    }
    mobAnimDraw(img, d, a.start + n);
  });
}
function playMonsterHit(id) {
  const slot = document.getElementById('monster-slot-' + id);
  const img = slot && slot.querySelector('img');
  if (!img || !img._maDef || slot.classList.contains('dying')) return;
  mobHitPose(img);
}
function mobHitPose(img) {
  if (img._maDef.pose) {   // 首領一直在挨打：後仰 1.2 秒最多一次、不打斷出招；其他的閃白加抖動（一秒最多 4 次，不會狂閃）
    const now = gameNow();
    if (!/idle|walk/.test(img._maAct) || now < (img._wbHitAt || 0)) {
      if (now - (img._wbFlashAt || 0) < 250) return;
      img._wbFlashAt = now;
      if (img.animate) img.animate([{ filter: 'brightness(1.7) saturate(.7)' }, { filter: 'brightness(1.7) saturate(.7)' }], 90);
      return;
    }
    img._wbHitAt = now + 1200;
  }
  mobAnimPlay(img, 'hit', true);
}
// 怪物出手（普攻、打王的招式生效、自身行為）時播一次攻擊動畫
function playMonsterAttack(id) {
  const slot = document.getElementById('monster-slot-' + id);
  const img = slot && slot.querySelector('img');
  if (!img || !img._maDef || slot.classList.contains('dying')) return;
  const act = img._maAct;
  mobAnimPlay(img, !img._maDef.pose ? 'attack' : act === 'cast' ? 'burst' : act === 'wind' ? 'strike' : 'attack', true);
}
/* 世界首領的圖只有 6 張：蓄力時舉起、全場大招換一張，其餘的動用位移、縮放、傾斜做。
   用獨立的 translate／scale／rotate，不跟翻面用的 transform 打架；以腳底為支點 */
function wbPoseMove(img, mon, moved) {
  const d = img._maDef, act = img._maAct, now = gameNow(), c = (state.bossCasts || []).find(x => x.monId === mon.id);
  if (!/hit|die|attack|strike|burst/.test(act)) mobAnimPlay(img, c ? (c.id === 'nova' ? 'cast' : 'wind') : moved ? 'walk' : 'idle', false);
  const a = img._maAct, t = now - img._maT0, side = img._faceLeft ? -1 : 1, S = Math.sin;
  let x = 0, y = 0, sx = 1, sy = 1, r = 0;
  if (a === 'walk') y = -Math.round(Math.abs(S(now / 190)) * 2) * 2;
  else if (a === 'wind') { r = -side * Math.min(4, t / 90); sy = 1 + Math.min(.03, t / 9000); x = S(now / 22) * .8; }
  else if (a === 'strike' || (a === 'attack' && t > 190)) { const k = Math.max(0, 1 - (a === 'strike' ? t : t - 190) / 380); x = side * 16 * k; y = 3 * k; r = side * 5 * k; sy = 1 - .04 * k; }
  else if (a === 'attack') r = -side * 3;
  else if (a === 'cast') { x = S(now / 18) * Math.min(2.4, t / 800); sx = sy = 1 + Math.min(.06, t / 40000) + .01 * S(now / 110); }
  else if (a === 'burst') { const k = Math.max(0, 1 - t / 500); sx = sy = 1 + .14 * k; }
  else if (a === 'hit') { const k = Math.max(0, 1 - t / 240); x = -side * 7 * k; r = -side * 3 * k; }
  const f = now - (img._wbFlashAt || 0);
  if (f < 130) x += f < 45 ? -4 : f < 90 ? 4 : -2;
  const st = img.style, slot = img.closest('.monster-slot');
  if (slot && !slot.style.translate) slot.style.translate = '0 -58px';   // 往上移，角色才是站在牠腳邊，不是浮在胸口
  st.transformOrigin = `50% ${(d.anchor[1] / d.cell[1] * 100).toFixed(1)}%`;
  st.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`; st.scale = `${sx.toFixed(3)} ${sy.toFixed(3)}`; st.rotate = `${r.toFixed(1)}deg`;
}
function playMonsterDie(id) {
  const slot = document.getElementById('monster-slot-' + id);
  if (!slot || slot.classList.contains('dying')) return;
  rememberMonSlot(id, slot);
  slot.classList.add('dying');
  const bar = document.getElementById('monster-hp-bar-' + id);
  const text = document.getElementById('monster-hp-text-' + id);
  if (bar) bar.style.width = '0%';
  if (text) {
    const max = String(text.textContent || '').split('/')[1];
    text.textContent = max ? ('0/' + max) : '0';
  }
  const img = slot.querySelector('img');
  const die = img && img._maDef && img._maDef.actions.die;
  const ms = die ? die.frames * die.delay : 280;
  if (img && img._maDef) mobAnimPlay(img, 'die', true);
  if (img) img.style.translate = img.style.scale = img.style.rotate = '';
  setTimeout(() => {
    slot.style.opacity = '0';
    setTimeout(() => slot.remove(), 280);
  }, Math.max(0, ms - 80));
}
function takeMonsterGraves(wrap) {
  const graves = [];
  wrap.querySelectorAll('.monster-slot.dying').forEach(el => {
    el.remove();
    graves.push(el);
  });
  return graves;
}
function putMonsterGraves(wrap, graves) {
  if (!graves || !graves.length) return;
  let host = wrap.querySelector('.monster-semi-circle');
  if (!host) {
    host = document.createElement('div');
    host.className = 'monster-semi-circle';
    wrap.appendChild(host);
  }
  graves.forEach(el => { if (el.isConnected === false) host.appendChild(el); });
}
loadMobAnim();

/* 戰場移動。座標是整張戰鬥場景的百分比。
   怪沿自己到玩家的方向走近，停在攻擊距離。人在怪的左邊就朝右，在右邊就朝左。
   近戰的人也朝怪走近。弓、樂器、鞭、槍、法杖、書，或正在自動放的魔法，人留在左側。
   還有距離播走路，貼近後怪播攻擊。 */
/* D1 修訂（2026-11-02）：玩家站在場景中央，怪從四面八方來；玩家走動時背景反向捲（鏡頭跟著角色） */
const BF_HOME = { x: 50, y: 60 };
const BF_SPEED = 20;
/* 3b：引擎的距離 d（格）× 方向角 a 換算成場景百分比。玩家站在 BF_HOME，怪從右半邊走來。 */
/* 一格的像素固定「直＝橫 × BF_ISO」（使用者 2026-11-18：手機橫放時畫面扁，原本固定 7%／5% 會把圈壓成扁橢圓）。
   一格 = min(寬 7%, 高 12%) 像素；畫面尺寸變了由 bfRefitCells 重算。 */
let BF_CELL_X = 7;
let BF_CELL_Y = 5;
const BF_ISO = 0.5;
const BF_RUNE_SPIN_MS = 6000;   // 詠唱魔法陣轉一圈（跟 css 的 bf-cast-rune 同步）
/* 戰鬥畫面視野（使用者 2026-12-12）：近／中／遠。一格變小、角色與怪等比例縮小（css 的 --bf-zoom），看得到的格數變多。
   沒選過＝自動：手機（寬 ≤ 860）用中、桌機用近。存在這台裝置，不跟角色走。
   引擎拿畫面格數限制「打不到畫面外的怪」，所以拉遠時射程長的（弓）左右打得比較遠（近約 6.4 格、遠約 10 格）。
   使用者 2026-12-12：先維持、觀察看看。 */
const BF_ZOOM_LEVELS = [{ k: 'near', z: 1, n: '近' }, { k: 'mid', z: 0.8, n: '中' }, { k: 'far', z: 0.65, n: '遠' }];
const BF_ZOOM_KEY = 'ro_bf_zoom';
function bfZoomLevel() {
  let k = null;
  try { k = localStorage.getItem(BF_ZOOM_KEY); } catch (e) { k = null; }
  const hit = BF_ZOOM_LEVELS.find(o => o.k === k);
  return hit || BF_ZOOM_LEVELS[_narrow ? 1 : 0];   // 不讀 innerWidth：每輪都會呼叫，會逼版面重算
}
function cycleBfZoom() {
  const i = BF_ZOOM_LEVELS.indexOf(bfZoomLevel());
  const nx = BF_ZOOM_LEVELS[(i + 1) % BF_ZOOM_LEVELS.length];
  try { localStorage.setItem(BF_ZOOM_KEY, nx.k); } catch (e) { /* 無痕模式存不了就只這次有效 */ }
  _bfFitW = 0;
  bfRefitCells();
  syncBfZoomBtn();
}
function syncBfZoomBtn() {
  const b = document.getElementById('bf-zoom-toggle');
  if (!b) return;
  const t = '🔍 ' + bfZoomLevel().n;
  if (b.textContent !== t) b.textContent = t;
}
/* 坐下鈕（使用者 2026-12-17）：比照 RO，Insert 鍵也能坐下／站起來 */
function uiToggleSit() {
  if (typeof toggleSit !== 'function') return;
  toggleSit();
  syncSitBtn();
  saveGame();
}
function syncSitBtn() {
  const b = document.getElementById('bf-sit-toggle');
  if (!b || !state) return;
  const t = state.sitting ? '🧍 站起來' : '🪑 坐下';
  if (b.textContent !== t) { b.textContent = t; b.title = state.sitting ? '站起來（Insert）' : '坐下休息：HP、SP 回復加倍，坐著不走也不打，被打會站起來（Insert）'; }
  b.classList.toggle('on', !!state.sitting);
}
function bfFitCells(w, h) {
  if (!(w > 0 && h > 0)) return;
  const z = bfZoomLevel().z;
  document.documentElement.style.setProperty('--bf-zoom', String(z));
  const px = Math.min(w * 0.07, h * 0.12) * z;
  BF_CELL_X = px / w * 100;
  BF_CELL_Y = px * BF_ISO / h * 100;
  // 畫面看得到幾格（引擎用來限制普攻／技能只打畫面內的怪，見 engine.js viewCapVs）；邊上留一點，怪的身體不會切一半
  if (typeof setViewCells === 'function') setViewCells({
    x: (BF_HOME.x - 5) / BF_CELL_X, up: (BF_HOME.y - 8) / BF_CELL_Y, down: (100 - BF_HOME.y - 6) / BF_CELL_Y,
  });
}
// 每幀比對戰鬥畫面尺寸，變了才重算（ResizeObserver 在切換畫面時不一定會報）
let _bfFitW = 0, _bfFitH = 0;
function bfRefitCells() {
  const sc = document.getElementById('battle-scene');
  if (!sc) return;
  const { w, h } = bfClient(sc);
  if (w === _bfFitW && h === _bfFitH) return;
  _bfFitW = w; _bfFitH = h;
  bfFitCells(w, h);
}
/* 玩家正在走向目標（目標不在普攻距離內）。引擎裡是目標距離縮短，畫面上改成：
   玩家播走路動畫、背景往反方向捲動（鏡頭跟著角色，D1）。 */
const bfBg = { x: 0, y: 0 };
/* 引擎有沒有在讓玩家走（走向目標或漫遊），看 playerMoveBy 留下的時間戳 */
function bfPlayerWalking() {
  return !!state && gameNow() - (state._walkAt || 0) < 250;
}
/* 八方向（使用者 2026-12-17）：走路角度 → 南、東南、東、東北、北（西半邊用 right=false 左右翻）。
   畫面座標 y 往下，所以角度 90° 是朝南 */
function dir8Of(ang) {
  if (!Number.isFinite(ang)) return { dir: 'S', right: true };
  const deg = ang * 180 / Math.PI;
  const right = Math.cos(ang) >= 0;
  const a = Math.abs(deg);   // 0＝東、180＝西
  const h = a <= 22.5 || a >= 157.5 ? 'E' : a <= 67.5 || a >= 112.5 ? 'D' : 'V';   // 橫、斜、直
  const south = deg > 0;
  const dir = h === 'E' ? 'E' : h === 'V' ? (south ? 'S' : 'N') : (south ? 'SE' : 'NE');
  return { dir, right };
}
const FACE_SUFFIX = { S: '', SE: '_se', E: '_s', NE: '_ne', N: '_n' };
const FACE_FALLBACK = { SE: 'E', NE: 'E', N: 'E', E: 'S', S: null };
/* kind＋方向 → 能播的動作（kind：idle、walk、sit；攻擊 attack、slash、atk88 與戰鬥待機 ready）。
   圖層還在載入或缺圖就退到相近的方向。攻擊與待機朝南是原本的圖（待機朝南就是 cast 那個動作），朝東待機是 ready_s */
const FACE_ATK_KINDS = { attack: 1, slash: 1, atk88: 1, ready: 1 };
function faceActFor(parts, kind, dir) {
  const atk = !!FACE_ATK_KINDS[kind];
  for (let d = dir; d; d = FACE_FALLBACK[d]) {
    const act = kind === 'ready' && d === 'S' ? 'cast' : kind + FACE_SUFFIX[d];
    let ok;
    if (kind === 'sit') ok = typeof paperdollSitReady === 'function' && paperdollSitReady(parts);
    else if (atk) ok = d === 'S' || (kind === 'ready' && d === 'E') || (typeof paperdollAtkReady === 'function' && paperdollAtkReady(parts));
    else if (d === 'N') ok = typeof paperdollNorthReady === 'function' && paperdollNorthReady(parts);
    else if (d === 'SE' || d === 'NE') ok = typeof paperdollDiagReady === 'function' && paperdollDiagReady(parts);
    else ok = true;
    if (ok && paperdollFrameCount(parts[0], act)) return act;
  }
  return null;
}
function walkActFor(parts, ang) {
  return faceActFor(parts, 'walk', dir8Of(ang).dir) || (paperdollFrameCount(parts[0], 'walk_s') ? 'walk_s' : 'walk');
}
/* 玩家最後的面向：走路時跟著走的方向；站著打怪時是側面朝怪。站著、坐下都照這個（使用者 2026-12-17） */
const bfFace = { dir: 'S', right: true };
/* 走路補間：引擎每 100ms（TICK_MS）才更新一次位置，畫面直接套會一頓一頓。
   畫面在兩次更新之間線性補間（落後一拍換連續移動，跟官方客戶端自己算中間位置同概念）。
   目標點一變就從「目前畫出來的位置」起跑，補間長度＝兩次更新的實際間隔 ×1.2（tick 晚到也不會停頓）；一次跳超過 snap（換圖、讀檔）直接跳 */
function bfLerpAt(ip, now) {
  const u = Math.min(1, (now - ip.t0) / ip.dur);
  return { x: ip.fx + (ip.tx - ip.fx) * u, y: ip.fy + (ip.ty - ip.fy) * u };
}
function bfLerp(ip, x, y, now, snap) {
  if (!ip.t0 || Math.hypot(x - ip.tx, y - ip.ty) > snap) {
    Object.assign(ip, { fx: x, fy: y, tx: x, ty: y, t0: now, dur: 100 });
  } else if (x !== ip.tx || y !== ip.ty) {
    const c = bfLerpAt(ip, now);
    Object.assign(ip, { fx: c.x, fy: c.y, tx: x, ty: y, dur: Math.min(240, Math.max(60, (now - ip.t0) * 1.2)), t0: now });
  }
  return bfLerpAt(ip, now);
}
const bfMonIp = new WeakMap();   // 怪的補間狀態（不放進 mon：mon 會進存檔）
function bfMonLerp(mon, p, now) {
  let ip = bfMonIp.get(mon);
  if (!ip) bfMonIp.set(mon, ip = {});
  return bfLerp(ip, p.x, p.y, now, 15);
}
/* 背景照引擎的世界座標（state.worldX／worldY，格）反向捲；捲的是補間後的世界座標。
   bfWorldLag＝引擎位置 − 畫面位置：場地物件不會自己動，加上這段落差就跟背景同步 */
let bfWorldSeen = null;
const bfWorldIp = {};
let bfWorldLag = { x: 0, y: 0 };
let bfWorldView = null;   // 補間後的玩家世界座標（地圖裝飾、小地圖用）
function bfScrollBackground() {
  const el = document.getElementById('map-bg-scroll');
  const scene = document.getElementById('battle-scene');
  if (!el || !scene || !state) return;
  const ex = state.worldX || 0, ey = state.worldY || 0;
  const w = bfLerp(bfWorldIp, ex, ey, gameNow(), 30);
  bfWorldLag = { x: ex - w.x, y: ey - w.y };
  const wx = w.x, wy = w.y;
  bfWorldView = { x: wx, y: wy };
  if (!bfWorldSeen) bfWorldSeen = { x: wx, y: wy };
  const dx = wx - bfWorldSeen.x, dy = wy - bfWorldSeen.y;
  bfWorldSeen = { x: wx, y: wy };
  if (!dx && !dy) return;
  if (Math.hypot(dx, dy) > 30) return;   // 換圖、讀檔那種大跳不捲
  const pxPerCell = scene.getBoundingClientRect().width * BF_CELL_X / 100;
  bfBg.x -= dx * pxPerCell;
  bfBg.y -= dy * pxPerCell * BF_ISO;
  el.style.backgroundPosition = `${bfBg.x.toFixed(1)}px ${bfBg.y.toFixed(1)}px`;
}
/* 隊友跟在玩家身後兩側（面向的反方向退一步、上下錯開） */
const BF_ALLY_OFFSET = [{ back: 9, side: -11 }, { back: 9, side: 11 }];
let bfAllyFaceRight = true;
const BF_ALLY_SIDE = 7;          // 隊友往旁邊錯開（場景 %）
const bfAllyPos = [];
let bfAllyLast = 0;
function layoutAllySprites(faceRight) {
  bfAllyFaceRight = !!faceRight;
  const sign = faceRight ? 1 : -1;
  const now = gameNow();
  const dt = bfAllyLast ? Math.min(0.12, (now - bfAllyLast) / 1000) : 0;
  bfAllyLast = now;
  const list = (state && state.allies) || [];
  for (let i = 0; i < 2; i++) {
    const el = document.getElementById('ally-sprite-' + i);
    const box = el && bfBox(el);
    if (!box || !box.op) continue;
    const o = BF_ALLY_OFFSET[i];
    /* 站位系統：照引擎的位置（memberPos，以玩家為原點）畫，往旁邊錯開一點免得跟玩家疊在一起 */
    let goal = { x: bfPlayer.x - sign * o.back, y: bfPlayer.y + o.side };
    if (list[i] && typeof memberPos === 'function') {
      const p = bfPolarPoint(memberPos(list[i]));
      goal = { x: p.x, y: p.y + (i ? 1 : -1) * BF_ALLY_SIDE };
    }
    goal = { x: bfClamp(goal.x, 4, 96), y: bfClamp(goal.y, 8, 94) };
    const cur = bfAllyPos[i] || goal;
    const st = dt ? bfStep(cur, goal, dt) : goal;
    bfAllyPos[i] = { x: st.x, y: st.y };
    const local = sceneToLocal(box.op, st.x, st.y);
    if (!local) continue;
    el.style.left = (local.x - box.w / 2) + 'px';
    el.style.top = (local.y - box.h) + 'px';
    const fig = el.querySelector('.ally-figure');
    if (fig) fig.classList.toggle('face-left', !faceRight);
  }
}
/* 打王紅圈（T51，js/boss_fight.js）：紅圈存成以玩家為原點的 x／y（格）。
   畫面上一格橫 BF_CELL_X%、直 BF_CELL_Y%（不是正方形），所以用 SVG（viewBox 0~100、不保持比例）畫，
   圓變成橢圓、扇形和直線照點換算。 */
function bossZonesSvg(casts) {
  if (!casts.length) return '';
  const now = gameNow();
  const P = (x, y) => [bfPlayer.x + (x + bfWorldLag.x) * BF_CELL_X, bfPlayer.y + (y + bfWorldLag.y) * BF_CELL_Y];
  const pt = (x, y) => P(x, y).map(v => v.toFixed(2)).join(',');
  const ell = (z, r) => { const [cx, cy] = P(z.x, z.y); return { cx, cy, rx: r * BF_CELL_X, ry: r * BF_CELL_Y }; };
  let out = '', labels = '';
  casts.forEach(c => {
    const k = Math.max(0, Math.min(1, (now - c.t0) / Math.max(1, c.end - c.t0)));
    /* 兩層（使用者 2026-11-12）：淺色＝完整範圍；深色從中心（扇形、直線從起點）往外長，長滿跟淺色重疊的那一刻技能生效 */
    const light = `fill="rgba(255,60,40,.16)" stroke="rgba(255,70,50,.9)" stroke-width="1.5" vector-effect="non-scaling-stroke"`;
    const dark = `fill="rgba(200,0,0,.5)"`;
    const shape = (z, f, attrs) => {
      if (z.type === 'circle') {
        const e = ell(z, z.r * f);
        return `<ellipse cx="${e.cx}" cy="${e.cy}" rx="${e.rx}" ry="${e.ry}" ${attrs}/>`;
      }
      if (z.type === 'donut') {   // 甜甜圈：深色從內圈往外長
        const a = ell(z, z.r0 + (z.r1 - z.r0) * f), b = ell(z, z.r0);
        const ring = e => `M${e.cx - e.rx},${e.cy} a${e.rx},${e.ry} 0 1,0 ${e.rx * 2},0 a${e.rx},${e.ry} 0 1,0 ${-e.rx * 2},0 Z`;
        return `<path d="${ring(a)} ${ring(b)}" fill-rule="evenodd" ${attrs}/>`;
      }
      if (z.type === 'cone') {
        const pts = [pt(z.x, z.y)];
        for (let i = 0; i <= 12; i++) { const a = z.ang - z.half + (2 * z.half) * i / 12; pts.push(pt(z.x + Math.cos(a) * z.len * f, z.y + Math.sin(a) * z.len * f)); }
        return `<polygon points="${pts.join(' ')}" ${attrs}/>`;
      }
      if (z.type === 'line') {
        const ux = Math.cos(z.ang), uy = Math.sin(z.ang), sx = -uy * z.w / 2, sy = ux * z.w / 2;
        const ex = z.x + ux * z.len * f, ey = z.y + uy * z.len * f;
        return `<polygon points="${[pt(z.x + sx, z.y + sy), pt(ex + sx, ey + sy), pt(ex - sx, ey - sy), pt(z.x - sx, z.y - sy)].join(' ')}" ${attrs}/>`;
      }
      return '';
    };
    c.zones.forEach(z => { out += shape(z, 1, light) + (k > 0 ? shape(z, k, dark) : ''); });
    // 技能名與倒數寫在第一個形狀上（HTML：SVG 不保持比例，字會被拉寬）
    const [lx, ly] = P(c.zones[0].x, c.zones[0].y);
    labels += `<span class="bf-gu bf-boss-name" style="left:${lx}%;top:${ly}%">${c.name}${c.ail && typeof PLAYER_AILMENTS !== 'undefined' && PLAYER_AILMENTS[c.ail] ? PLAYER_AILMENTS[c.ail].icon : ''} ${Math.max(0, (c.end - now) / 1000).toFixed(1)}</span>`;
  });
  return `<svg class="bf-boss-zones" viewBox="0 0 100 100" preserveAspectRatio="none">${out}</svg>${labels}`;
}
/* 場地物件（工作 4）：火牆畫成弧上的火焰、陷阱一個圖示、減速區一個橢圓。座標跟怪一樣用 bfPolarPoint */
function syncGroundUnits() {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let layer = document.getElementById('bf-ground');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'bf-ground';
    scene.appendChild(layer);
  }
  /* 隊友放的場地魔法、場地物件存在隊友自己身上（withAlly 換身施放），一起畫（使用者 2026-11-17：隊友巫師大招看不到圈） */
  const owners = groundOwners();
  const units = [].concat(...owners.map(o => o.groundUnits || []));
  // 畫面外的場地物件由 .battle-scene 的 overflow 裁掉；加上補間落差（bfWorldLag）才不會比背景先跳
  const at = (d, a) => {
    const x = d * Math.cos(a) + bfWorldLag.x, y = d * Math.sin(a) + bfWorldLag.y;
    return bfPolarPoint({ d: Math.hypot(x, y), a: Math.atan2(y, x) });
  };
  syncTravelPortal(scene, at);
  syncTownNpcs(scene, at);
  syncPassers(scene, at);
  syncHubPlayers(scene, at);
  syncFieldHunters(scene, at);
  syncLiveEvents(scene, at);
  /* T24：場地魔法（暴風雪、隕石術、十字驅魔…）的範圍圈，半徑照 fieldRadius；
     中心存在 activeFieldEffects[].center，玩家走動時 engine 會一起平移 */
  const fields = ownerFields(owners).filter(e => e.f.center && e.f.radius > 0 && gameNow() < e.f.endsAt);
  // 詠唱中的場地魔法：開始詠唱就鎖定的落點（casting.ground），畫成閃爍的預告圈
  const casts = owners.filter(o => o.casting && o.casting.ground && !(o !== state && o._downed))
    .map(o => ({ f: { center: o.casting.ground, sk: SKILLS[o.casting.skillId] }, o: o === state ? null : o }))
    .filter(e => e.f.sk && e.f.sk.fieldRadius > 0);
  const bossCasts = (state && state.bossCasts) || [];
  const hunt = state && state.bossHunt;
  if (!units.length && !fields.length && !casts.length && !bossCasts.length && !hunt) { if (layer.innerHTML) { layer.innerHTML = ''; layer._html = ''; } return; }
  let html = bossZonesSvg(bossCasts);
  if (hunt && MONSTERS[hunt.defId]) {
    const k = Math.min(1, (gameNow() - hunt.startAt) / Math.max(1, hunt.endAt - hunt.startAt));
    html += `<div class="bf-hunt">🗡️ 討伐 ${MONSTERS[hunt.defId].name} 中…<i style="width:${(k * 100).toFixed(1)}%"></i></div>`;
  }
  for (const e of casts) {
    const sk = e.f.sk, c = fieldCenterOf(e), p = at(c.d, c.a), r = sk.fieldRadius;
    html += `<span class="bf-gu bf-zone bf-field bf-field-cast elem-ring-${sk.element || 'neutral'}" title="${sk.name}（詠唱中）" style="left:${p.x}%;top:${p.y}%;width:${(r * 2 + 1) * BF_CELL_X}%;height:${(r * 2 + 1) * BF_CELL_Y}%"><i class="bf-cast-rune"></i></span>`;
  }
  for (const e of fields) {
    const f = e.f, c = fieldCenterOf(e);
    const p = at(c.d, c.a);
    html += `<span class="bf-gu bf-zone bf-field elem-ring-${f.element || 'neutral'}" title="${f.name}" style="left:${p.x}%;top:${p.y}%;width:${(f.radius * 2 + 1) * BF_CELL_X}%;height:${(f.radius * 2 + 1) * BF_CELL_Y}%"></span>`;
  }
  for (const u of units) {
    if (u.kind === 'wall') {
      for (const k of [-1, -0.5, 0, 0.5, 1]) {
        const p = at(u.d, (u.a || 0) + k * u.half);
        html += `<span class="bf-gu bf-fire" style="left:${p.x}%;top:${p.y}%">🔥</span>`;
      }
      const p = at(u.d + 0.6, u.a);
      html += `<span class="bf-gu bf-hits" style="left:${p.x}%;top:${p.y}%">${u.hits}</span>`;
    } else if (u.kind === 'trap') {
      const p = at(u.d, u.a);
      html += `<span class="bf-gu bf-trap" style="left:${p.x}%;top:${p.y}%" title="${u.name}">${u.skillId === 'wz_firepillar' ? '🔥' : '<img src="images/items/1065.png" alt="陷阱">'}</span>`;
    } else if (u.kind === 'ice') {
      for (const k of [-1, -0.5, 0, 0.5, 1]) {
        const p = at(u.d, (u.a || 0) + k * u.half);
        html += `<span class="bf-gu bf-ice" style="left:${p.x}%;top:${p.y}%;opacity:${(0.4 + 0.6 * u.hp / u.maxHp).toFixed(2)}">🧊</span>`;
      }
    } else if (u.kind === 'zone') {
      const p = at(u.d, u.a);
      html += `<span class="bf-gu bf-zone${u.poisonMult ? ' bf-poison' : ''}" style="left:${p.x}%;top:${p.y}%;width:${u.radius * 2 * BF_CELL_X}%;height:${u.radius * 2 * BF_CELL_Y}%"></span>`;
    }
  }
  if (layer._html !== html) {
    layer.innerHTML = html; layer._html = html;
    // 重建時接著原本的角度轉（不寫進 html，才不會每幀都重建）
    const ph = -(performance.now() % BF_RUNE_SPIN_MS) + 'ms';
    layer.querySelectorAll('.bf-cast-rune').forEach(el => { el.style.animationDelay = ph; });
  }
}
/* 趕路的傳點（D1b）：ring_yellow 貼圖做成轉動的光柱。元素常駐、只改位置，動畫才不會每拍重來 */
function portalEl(id, scene) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.className = 'bf-portal';
    el.innerHTML = '<i class="glow"></i><i class="col"></i><i class="col b"></i><em></em>';
    scene.appendChild(el);
  }
  return el;
}
function placePortal(el, pt, label, blue) {
  el.style.display = '';
  el.style.left = pt.x + '%';
  el.style.top = pt.y + '%';
  el.classList.toggle('blue', blue);   // 傳送之陣是藍色，走路的傳點是黃色
  const em = el.querySelector('em');
  if (em.textContent !== label) em.textContent = label;
}
function syncTravelPortal(scene, at) {
  const p = typeof travelPortalPolar === 'function' ? travelPortalPolar() : null;
  if (p) {
    const { to, color } = state.travel.portal;
    placePortal(portalEl('bf-portal', scene), at(p.d, p.a), '→ ' + ((MAPS.find(m => m.id === to) || {}).name || to) + travelFightText(true), color === 'blue');
  } else {
    const el = document.getElementById('bf-portal');
    if (el) el.style.display = 'none';
  }
  // 手操：這張圖的每個出口（js/manual_play.js mapExits），只畫畫面附近的
  const far = typeof VIEW_CELLS !== 'undefined' && VIEW_CELLS ? Math.hypot(VIEW_CELLS.x, Math.max(VIEW_CELLS.up, VIEW_CELLS.down)) + 4 : 30;
  const list = typeof mapExits === 'function' ? mapExits() : [];
  const seen = list.map(e => [e, e.x - (state.worldX || 0), e.y - (state.worldY || 0)]).filter(([, x, y]) => Math.hypot(x, y) < far);
  seen.forEach(([e, x, y], i) => placePortal(portalEl('bf-exit-' + i, scene), at(Math.hypot(x, y), Math.atan2(y, x)), '→ ' + e.name, false));
  for (let i = seen.length, el; (el = document.getElementById('bf-exit-' + i)); i++) el.style.display = 'none';
}
/* 頭上的異常狀態（比照 RO），主角與隊友共用。
   官方有動畫的五種用圖集（scripts/gen_ail_emotes.py 產生，寬高／格數／每格毫秒照它印的）；其他用圖示泡泡；石化、冰凍直接變色 */
const AIL_EMOTE = {
  silence: { w: 27, h: 24, n: 22, ms: 50 },
  confusion: { w: 27, h: 24, n: 22, ms: 50 },
  stun: { w: 35, h: 23, n: 6, ms: 100 },
  sleep: { w: 26, h: 37, n: 33, ms: 100 },
  curse: { w: 31, h: 55, n: 10, ms: 100 },
};
function ailEmoteHtml(t) {
  const e = AIL_EMOTE[t];
  if (!e) return `<span class="ail-chip">${PLAYER_AILMENTS[t].icon}</span>`;
  return `<i class="ail-emote" style="width:${e.w}px;height:${e.h}px;background-image:url(images/effects/ail/${t}.png);--end:${-e.w * e.n}px;--still:${-e.w * (e.n >> 1)}px;animation-duration:${e.n * e.ms}ms;animation-timing-function:steps(${e.n})"></i>`;
}
/* host：立繪容器，o：角色，headTop：頭頂在容器裡的高度（像素） */
function syncAilBubble(host, o, headTop) {
  const now = gameNow(), ail = o.playerAil || {};
  const list = o._downed || !(o.hp > 0) ? [] : Object.keys(PLAYER_AILMENTS).filter(t => ail[t] > now);
  host.classList.toggle('ail-stone', list.includes('stone'));
  host.classList.toggle('ail-freeze', list.includes('freeze'));
  const shown = list.filter(t => t !== 'stone' && t !== 'freeze');   // 這兩種看變色
  let el = host.querySelector(':scope > .ail-bubble');
  if (!shown.length) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'ail-bubble'; host.appendChild(el); }
  const key = shown.join();
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    el.innerHTML = shown.slice(0, 3).map(ailEmoteHtml).join('');
    el.title = shown.map(t => PLAYER_AILMENTS[t].name).join('、');
  }
  const top = Math.round((typeof headTop === 'function' ? headTop() : headTop) - (o.casting ? 26 : 2)) + 'px';   // 傳函式＝真的要畫才去讀位置（讀位置會逼版面重算）
    // 詠唱條出現時往上讓
  if (el.style.top !== top) el.style.top = top;
}
/* 紅圈戰鬥的閃避次數（js/boss_fight.js DODGE_RULE）：腳下兩格，用掉的那格慢慢補滿；自己躲的不顯示，驚險閃過時顯示增傷 */
function syncDodgePips(host, m) {
  let el = host.querySelector(':scope > .dg-pips');
  const now = gameNow(), self = m === state && (manualActive() || halfManual()), edge = self && now < (m._edgeUntil || 0);   // 自己躲的沒有次數，只在增傷時顯示
  if (!bossFightActive() || (self && !edge) || m._downed || !(m.hp > 0) || (m !== state && !allyOnThisMap(m))) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'dg-pips'; el.innerHTML = '<span>💨</span><i></i><i></i><b></b>'; host.appendChild(el); }
  const n = dodgeLeft(m, now);
  const fill = i => i < n ? 100 : i > n ? 0 : Math.max(0, Math.min(99, Math.round(100 - (m._dg.at - now) / dodgeRegenMs(m) * 100)));
  const txt = edge ? `+${DODGE_RULE.edgePct}%` : n ? '' : Math.ceil((m._dg.at - now) / 1000) + '秒';
  const key = [edge, txt, fill(0), fill(1)].join();
  if (el._key === key) return;
  el._key = key;
  el.className = 'dg-pips' + (edge ? ' edge' : n ? '' : ' empty');
  el.title = edge ? '驚險閃過，傷害提高' : `自動閃避剩 ${n} 次`;
  [0, 1].forEach(i => { const p = el.children[i + 1]; p.style.setProperty('--p', fill(i) + '%'); p.classList.toggle('full', fill(i) === 100); });
  el.children[3].textContent = txt;
}
/* 詠唱條：掛在玩家立繪上方 */
function syncCastBar(ps) {
  if (!ps) return;
  let bar = ps.querySelector('.player-castbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'player-castbar';
    bar.innerHTML = '<span class="pcb-name"></span><div class="pcb-track"><i></i></div>';
    ps.appendChild(bar);
  }
  const c = state.casting;
  if (!c) { bar.style.display = 'none'; return; }
  const sk = SKILLS[c.skillId];
  bar.style.display = '';
  // 玩家容器比角色圖高：從腳底（容器底部）往上算角色高度，放在頭頂
  bar.style.bottom = 'auto';
  bar.style.top = (ps.offsetHeight - BATTLE_CHAR_H - 26) + 'px';
  bar.querySelector('.pcb-name').textContent = sk ? skillDisplayName(sk) : c.skillId;
  const pct = Math.min(100, Math.max(0, (gameNow() - c.startAt) / Math.max(1, c.endAt - c.startAt) * 100));
  bar.querySelector('.pcb-track i').style.width = pct.toFixed(0) + '%';
}
/* 不夾在邊框：畫面外的東西就是在畫面外（off＝超出可見範圍，呼叫端隱藏） */
function bfPolarPoint(mon) {
  const x = bfPlayer.x + Math.cos(mon.a || 0) * mon.d * BF_CELL_X;
  const y = bfPlayer.y + Math.sin(mon.a || 0) * mon.d * BF_CELL_Y;
  return { x, y, off: x < 2 || x > 98 || y < 6 || y > 98 };
}
let bfPlayer = { x: BF_HOME.x, y: BF_HOME.y };
let bfFaceRight = true;
let bfLast = 0;
let bfTimer = null;
let bfPlayerSheet = false;
let bfPl = null;

function playerKeepsDistance() {
  try {
    const wid = getEquipBaseItemId('weapon');
    if (typeof isBowWeapon === 'function' && isBowWeapon(wid)) return true;
    const cat = typeof aspdCategoryOf === 'function' ? aspdCategoryOf(wid) : '';
    if (cat === 'rod1' || cat === 'rod2' || cat === 'book' || cat === 'pistol' || cat === 'rifle' || cat === 'shotgun' || cat === 'gatling' || cat === 'grenade') return true;
    const cfg = state.autoSkillConfig || {};
    return autoSkillSlots(cfg).map(sl => sl && sl.skillId).some(id => {
      const sk = id && typeof SKILLS !== 'undefined' && SKILLS[id];
      return sk && (sk.type === 'magic' || sk.type === 'magic_aoe');
    });
  } catch (e) { return false; }
}
function bfClamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
/* 排版幀內的位置快取（T57）：場景與容器不會跟著角色移動，一幀量一次就好。
   不快取的話每次都夾在 style 寫入之間讀 getBoundingClientRect，每讀一次就強制重排一次。 */
let _bfRects = null;
function bfRect(el) {
  if (!_bfRects) return el.getBoundingClientRect();
  let r = _bfRects.get(el);
  if (!r) { r = el.getBoundingClientRect(); _bfRects.set(el, r); }
  return r;
}
/* 同上，offsetParent／尺寸與戰場寬高也一幀只量一次（手機實測 2026-12-22：排版每幀 5～11ms，
   一半是寫完位置又去讀下一個元素造成的強制重排）。bfPrefetch 在幀開頭把要用的一次讀完，之後只寫不讀 */
let _bfBoxes = null, _bfClients = null;
/* 上一幀開頭量好的位置，主迴圈裡的跳字、記怪物位置直接拿來用（最多晚一幀，幾個像素），
   不在寫完畫面後再讀 getBoundingClientRect 逼瀏覽器重排（手機實測跳字每次 0.6～0.9ms） */
let _bfPrevRects = null, _bfPrevAt = 0;
function recentRect(el) {
  if (_bfRects) return bfRect(el);
  const r = _bfPrevRects && performance.now() - _bfPrevAt < 150 ? _bfPrevRects.get(el) : null;
  return r || el.getBoundingClientRect();
}
function bfBox(el) {
  if (!_bfBoxes) return { op: el.offsetParent, w: el.offsetWidth, h: el.offsetHeight };
  let b = _bfBoxes.get(el);
  if (!b) { b = { op: el.offsetParent, w: el.offsetWidth, h: el.offsetHeight }; _bfBoxes.set(el, b); }
  return b;
}
function bfClient(el) {
  if (!_bfClients) return { w: el.clientWidth, h: el.clientHeight };
  let c = _bfClients.get(el);
  if (!c) { c = { w: el.clientWidth, h: el.clientHeight }; _bfClients.set(el, c); }
  return c;
}
function bfPrefetch(ps, mons) {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  bfClient(scene); bfRect(scene);
  const pre = el => { if (!el) return; const b = bfBox(el); const p = b.op || el.parentElement; if (p) bfRect(p); };
  pre(ps);
  for (let i = 0; i < 2; i++) pre(document.getElementById('ally-sprite-' + i));
  for (const mon of mons) { const sl = document.getElementById('monster-slot-' + mon.id); pre(sl); if (sl) bfRect(sl); }
  // 黃字要釘的怪也在這裡一起量，pinComboTotal 幀中途就不用再讀（手機實測每秒 86ms）
  _comboTotals.forEach(c => { if (c.el) { const t = comboAnchor(c.el); if (t && !t.ghost) bfRect(t); } });
}
function sceneToLocal(parent, sx, sy) {
  const scene = document.getElementById('battle-scene');
  if (!scene || !parent) return null;
  const s = bfRect(scene);
  const p = bfRect(parent);
  if (!s.width || !s.height) return null;
  return {
    x: s.left + s.width * sx / 100 - p.left,
    y: s.top + s.height * sy / 100 - p.top
  };
}
function bfStep(cur, goal, dt) {
  const dx = goal.x - cur.x, dy = goal.y - cur.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.35) return { x: goal.x, y: goal.y, moved: false };
  const m = Math.min(dist, BF_SPEED * dt);
  return { x: cur.x + dx / dist * m, y: cur.y + dy / dist * m, moved: true };
}
/* 沿著自己到對方的連線走近，停在 gap 外。每次目標只取剩餘距離的一半，
   雙方同時走會在中間相遇，不會穿過去，也不會被拉到玩家的固定一側。 */
function approachPoint(self, other, gap) {
  const dx = other.x - self.x, dy = other.y - self.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= gap + 0.4) return { x: self.x, y: self.y };
  const surplus = (dist - gap) * 0.5;
  const ux = dx / dist, uy = dy / dist;
  return {
    x: bfClamp(self.x + ux * surplus, 6, 94),
    y: bfClamp(self.y + uy * surplus, 10, 90)
  };
}
function layoutBattlefield() {
  if (typeof state === 'undefined' || !state) return;
  _bfRects = new Map(); _bfBoxes = new Map(); _bfClients = new Map();
  try { layoutBattlefieldInner(); } finally { _bfPrevRects = _bfRects; _bfPrevAt = performance.now(); _bfRects = null; _bfBoxes = null; _bfClients = null; }
}
function layoutBattlefieldInner() {
  bfPrefetch(document.getElementById('player-sprite'), (state && state.monsters) || []);
  flushLogScroll();
  bfRefitCells();
  const now = gameNow();
  const dt = bfLast ? Math.min(0.12, (now - bfLast) / 1000) : 0;
  bfLast = now;
  const ps = document.getElementById('player-sprite');
  const mons = (state && state.monsters) || [];
  const scene = document.getElementById('battle-scene');
  if (scene) scene.classList.toggle('mob-crowd', mons.length > MOB_ACTIVE_CAP || towerInside());   // 怪太多、無盡之塔：關掉每隻怪的陰影（濾鏡很吃效能）
  let town = false;
  try { town = typeof isInTown === 'function' && isInTown(); } catch (e) { town = false; }
  const lead = mons[0];
  // 引擎有距離時，玩家走近已經表現在怪的距離上，人站在原位
  const close = !town && mons.length > 0 && !playerKeepsDistance() && !(lead && Number.isFinite(lead.d));
  let goal = BF_HOME;
  if (close && lead && Number.isFinite(lead.bx) && Number.isFinite(lead.by)) {
    goal = approachPoint(bfPlayer, { x: lead.bx, y: lead.by }, 16);
  }
  const stepped = dt ? bfStep(bfPlayer, goal, dt) : { x: bfPlayer.x, y: bfPlayer.y, moved: false };
  bfPlayer = { x: stepped.x, y: stepped.y };
  const psBox = ps && bfBox(ps);
  const psParent = psBox && psBox.op;
  if (psParent) {
    const local = sceneToLocal(psParent, bfPlayer.x, bfPlayer.y);
    if (local) {
      const w = psBox.w, h = psBox.h;   // 先讀再寫，免得每個屬性各重排一次
      if (!ps.classList.contains('bf-on')) ps.classList.add('bf-on');
      ps.style.position = 'absolute';
      ps.style.margin = '0';
      ps.style.left = (local.x - w / 2) + 'px';
      ps.style.top = (local.y - h) + 'px';
    }
  }
  // 城鎮裡平常不走動；趕路（D1b）時會走向傳點，那時也要播走路
  const walking = (!town || !!state.travel || !!state.townTarget || (typeof townFreeWalkActive === 'function' && townFreeWalkActive())) && bfPlayerWalking();   // 主城自己走（點地面、WASD）也播   // T27：城內走向 NPC／區域也播
  // 走路時面向走的方向；站著打怪時面向目標
  const hasLead = !!lead && Number.isFinite(lead.bx);
  if (walking) Object.assign(bfFace, dir8Of(state._walkDir || 0));
  else if (hasLead) {   // 站著打怪：八方向朝怪（使用者 2026-12-18）
    Object.assign(bfFace, Number.isFinite(lead.by) ? dir8Of(Math.atan2(lead.by - bfPlayer.y, lead.bx - bfPlayer.x)) : { dir: 'E', right: lead.bx >= bfPlayer.x });
  }
  const faceRight = bfFace.right;   // 沒走也沒打怪：維持最後的面向
  syncCastBar(ps);
  if (ps) syncDodgePips(ps, state);
  if (ps) syncAilBubble(ps, state, ps.offsetHeight - BATTLE_CHAR_H);
  bfScrollBackground();   // 先算補間落差，場地物件要用
  if (typeof syncFieldDeco === 'function') syncFieldDeco(bfWorldView, bfPlayer);
  syncGroundUnits();
  syncMapHateHud();
  syncGmtHud();
  syncGvgHud();
  syncDojoHud();
  syncTowerHud();
  layoutAllySprites(faceRight);
  syncFalcons(faceRight);
  syncPet(faceRight, walking);
  syncTransformSprite(faceRight);
  syncPlayerBattleAnim(walking || (stepped.moved && !town));
  cartAttach(document.getElementById('player-paper'), cartStyleOf(state), bfFace, walking, now, 0);
  pinComboTotal();
  faceBattlePlayer(faceRight);
  if (!mons.length && state.bossHunt) layoutHuntBoss();
  mons.forEach((mon, i) => {
    if (!Number.isFinite(mon.bx) || !Number.isFinite(mon.by)) {
      mon.bx = 36 + Math.random() * 54;
      mon.by = 18 + Math.random() * 64;
    }
    const slot = document.getElementById('monster-slot-' + mon.id);
    if (!slot || slot.classList.contains('dying')) return;
    const gap = 16 + (i % 3) * 6;
    let mv;
    if (Number.isFinite(mon.d)) {
      const p = bfPolarPoint(mon);
      const q = bfMonLerp(mon, p, now);   // 兩次引擎更新之間補間
      slot.style.visibility = p.off ? 'hidden' : '';   // 走出畫面就不畫，走進來再出現
      // 走路動畫看引擎狀態，不看這一格有沒有位移（引擎每 100ms 才走一步，逐格判斷會閃）
      const mm = monMove(mon);
      // 玩家的目標靠近是因為玩家在走，目標本身不播走路
      const monWalking = !monInRange(mon) && !mm.immobile && (mm.aggressive || mon.hp < mon.maxHp);
      mv = { x: q.x, y: q.y, moved: monWalking };
    } else {
      const meet = approachPoint({ x: mon.bx, y: mon.by }, bfPlayer, gap);
      mv = dt ? bfStep({ x: mon.bx, y: mon.by }, meet, dt) : { x: mon.bx, y: mon.by, moved: false };
    }
    const dx = mv.x - mon.bx;
    mon.bx = mv.x; mon.by = mv.y;
    const parent = bfBox(slot).op || slot.parentElement;
    const local = sceneToLocal(parent, mon.bx, mon.by);
    if (local) {
      slot.style.transition = 'none';
      slot.style.left = local.x + 'px';
      slot.style.top = local.y + 'px';
    }
    // 虛擬對手（T51 第 5 期）：紙娃娃動畫——走路、攻擊、待機，面向玩家
    const vpaper = slot.querySelector('canvas.vfoe-paper');
    if (vpaper) {
      const arrived = Number.isFinite(mon.d) ? monInRange(mon) : false;
      vfoeDollDraw(vpaper, mon, mv.moved, arrived);
      return;
    }
    const img = slot.querySelector('img');
    if (!img) return;
    /* 怪一律面向玩家。玩家走動時全場平移，用位移判斷會一直左右翻；
       跟玩家幾乎同一直線時（±2%）維持原本的朝向，不然也會抖 */
    const rel = mon.bx - bfPlayer.x;
    if (Math.abs(rel) > 2 || img._faceLeft == null) img._faceLeft = rel > 0;
    const faceLeft = img._faceLeft;
    const nativeLeft = !!img._maDef;
    const flipMon = faceLeft !== nativeLeft, offX = img._maOffX || 0;
    img.style.transform = (offX ? `translateX(${flipMon ? -offX : offX}px) ` : '') + (flipMon ? 'scaleX(-1)' : '');
    // 攻擊動畫只在真的出手時播一次（playMonsterAttack）；其餘時間走路或待機
    if (img._maDef && img._maDef.pose) wbPoseMove(img, mon, mv.moved);
    else if (img._maDef && img._maAct !== 'hit' && img._maAct !== 'die' && img._maAct !== 'attack') {
      mobAnimPlay(img, mv.moved ? 'walk' : 'idle', false);
    }
  });
}
function facingFlip(act, faceRight) {
  // 待機、朝下走路是正面原圖，不因朝右再翻一次。
  if (act === 'idle' || act === 'walk' || act === 'sit' || /_n$/.test(act || '')) return false;
  const side = /_(s|se|ne)$/.test(act || '');   // 側面、東南、東北的原圖都朝右
  return side ? !faceRight : !!faceRight;
}
function applyPaperTransform(paper, flip) {
  const bw = paper.width || 1;
  const cssW = parseFloat(paper.style.width) || bw;
  const ax = Math.round((paper._ox || 0) * cssW / bw);
  paper.style.transformOrigin = ax + 'px 50%';
  paper.style.transform = 'translateX(' + (-ax) + 'px)' + (flip ? ' scaleX(-1)' : '');
}
function faceBattlePlayer(faceRight) {
  bfFaceRight = !!faceRight;
  if (bfPaper) {
    const paper = document.getElementById('player-paper');
    if (paper) {
      /* 用畫面上那一格的動作。攻擊剛換動作時，下一格還沒畫上去，先不要翻。 */
      const act = paper._plAct || _pd.act || '';
      applyPaperTransform(paper, facingFlip(act, bfFaceRight));
    }
    return;
  }
  const img = document.getElementById('player-img');
  if (bfPlayerSheet && img) {
    /* 側面圖（_s）朝右，正面站立朝左。翻面跟已經畫出來的那一格同一個動作。 */
    const act = img._plShown || img._plAct || '';
    const flip = facingFlip(act, bfFaceRight);
    img.style.transform = (img._bfBaseTf || '') + (flip ? ' scaleX(-1)' : '');
    return;
  }
  const canvas = (typeof animCanvas !== 'undefined') ? animCanvas : null;
  if (canvas) canvas.style.transform = faceRight ? '' : 'scaleX(-1)';
}
const _pd = { act: '', t0: 0, frame: -1, once: 0, key: '', parts: null };
let bfPaper = false;

function paperdollJobGender(noMount) {
  let job = (typeof SPRITE_ALIAS !== 'undefined' && SPRITE_ALIAS[state.jobId]) || state.jobId || 'novice';
  const gender = state.gender === 'female' ? 'female' : 'male';
  // 租了大嘴鳥：換騎乘身體（js/paperdoll_mount.js），頭、頭飾、武器照常疊；裝備欄（noMount）不騎
  if (!noMount && state.riding && window.PAPERDOLL && window.PAPERDOLL.clip['body/' + job + '_mount/' + gender]) job += '_mount';
  return { job: job, gender: gender };
}
function hairNow() {
  const style = (state && state.hairStyle) || 9;
  const color = (state && state.hairColor != null) ? state.hairColor : 5;
  return { style: style | 0, color: color | 0 };
}
function paperdollHeadId(gender) {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.clip) return null;
  const h = hairNow();
  const keyed = 'head/' + gender + '/' + h.style + '/' + h.color;
  if (pd.clip[keyed]) return keyed;
  const plain = 'head/' + gender;
  return pd.clip[plain] ? plain : null;
}
function paperdollWeaponPart(job, gender) {
  if (typeof getEquipBaseItemId !== 'function' || typeof aspdCategoryOf !== 'function') return null;
  let cat = 'bare';
  try { cat = aspdCategoryOf(getEquipBaseItemId('weapon')) || 'bare'; } catch (e) { return null; }
  return paperdollWeaponPartFor(job, gender, cat);
}
function paperdollHeadViews() {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.view || typeof getEquipBaseItemId !== 'function' || typeof ITEMS === 'undefined') return null;
  const views = [];
  for (let i = 0; i < PAPERDOLL_HEAD_SLOTS.length; i++) {
    let itemId = null;
    try { itemId = getEquipBaseItemId(PAPERDOLL_HEAD_SLOTS[i]); } catch (e) { itemId = null; }
    const it = itemId && ITEMS[itemId];
    const view = it && pd.view[String(it.imgId)];
    views.push(view || 0);
  }
  return typeof costumeApplyViews === 'function' ? costumeApplyViews(views) : views;   // 頭部服飾蓋掉頭飾外觀
}
function paperdollParts(noMount) {
  const views = paperdollHeadViews();
  const pd = window.PAPERDOLL;
  if (!views || !pd || !pd.clip || !state) return null;
  const who = paperdollJobGender(noMount);
  const body = 'body/' + who.job + '/' + who.gender;
  if (!pd.clip[body]) return null;
  const parts = [body];
  const head = paperdollHeadId(who.gender);
  if (head) parts.push(head);
  for (let i = 0; i < views.length; i++) {
    if (!views[i]) continue;
    const hat = 'hat/' + views[i] + '/' + who.gender;
    if (!pd.clip[hat]) continue;
    parts.push(hat);
  }
  const weapon = paperdollWeaponPart(who.job, who.gender);
  if (weapon) parts.push(weapon);
  let shieldId = null;
  try { shieldId = getEquipBaseItemId('shield'); } catch (e) { shieldId = null; }
  const shield = typeof paperdollShieldPartFor === 'function' ? paperdollShieldPartFor(who.job, who.gender, paperdollShieldView(shieldId)) : null;
  if (shield) parts.push(shield);   // 盾牌（用到才載入，載完自然畫出來）
  const robe = typeof costumeRobePart === 'function' ? costumeRobePart(state, who.job, who.gender) : null;
  if (robe) parts.push(robe);   // 披肩服飾
  return typeof paperdollUpperBody === 'function' ? paperdollUpperBody(parts, state) : parts;   // 轉生一轉換色
}
function paperdollActName(kind) {
  if (kind !== 'attack') return kind;
  const parts = _pd.parts;
  let act = '';
  try {
    const who = paperdollJobGender();
    const weapon = paperdollWeaponPart(who.job, who.gender);
    act = weapon && window.PAPERDOLL.atk && window.PAPERDOLL.atk[weapon];
  } catch (e) {}
  if (act && parts && paperdollFrameCount(parts[0], act)) return act;
  let cat = 'bare';
  try { cat = aspdCategoryOf(getEquipBaseItemId('weapon')) || 'bare'; } catch (e) {}
  if (cat !== 'bare' && parts && paperdollFrameCount(parts[0], 'slash')) return 'slash';
  return 'attack';
}
function ensurePaperCanvas() {
  let canvas = document.getElementById('player-paper');
  if (canvas) return canvas;
  const host = document.getElementById('player-sprite');
  if (!host) return null;
  canvas = document.createElement('canvas');
  canvas.id = 'player-paper';
  canvas.style.display = 'none';
  host.appendChild(canvas);
  return canvas;
}
function layoutPaperdoll(canvas, parts, charH, footLift) {
  const b = paperdollBounds(parts);
  // 騎乘：照沒騎時的身高算比例，人不會因為多了一隻鳥而縮小
  const plain = parts[0].replace('_mount/', '/');
  const refH = plain !== parts[0] && window.PAPERDOLL.clip[plain] ? paperdollBounds([plain]).idleH : b.idleH;
  const k = (charH || BATTLE_CHAR_H) / refH;
  canvas.width = b.width;
  canvas.height = b.height;
  canvas.style.width = Math.round(b.width * k) + 'px';
  canvas.style.height = Math.round(b.height * k) + 'px';
  canvas.style.left = '50%';
  canvas.style.bottom = ((footLift || 0) - Math.round((b.height - b.feet) * k)) + 'px';
  canvas._ox = -b.minX;
  canvas._oy = -b.minY;
  canvas._plFrame = -1;
  canvas._plAct = '';
  canvas._base = b.base;
  canvas._fit = [charH, footLift, paperdollDirCount(parts)];
}
/* 方向圖層用到才載入：載到新的就重算畫布，不然超出的武器會被切掉 */
function refitPaperdoll(canvas, parts) {
  const f = canvas._fit;
  if (f && f[2] !== paperdollDirCount(parts)) layoutPaperdoll(canvas, parts, f[0], f[1]);
}
/* 角色在畫面上的範圍（飄字、特效定位用）：不含方向攻擊多出來的邊，畫布變大時位置才不會跑掉 */
function paperRect(canvas) {
  const r = canvas.getBoundingClientRect(), b = canvas._base;
  if (!b || !canvas.width || !r.width) return r;
  const kx = r.width / canvas.width, ky = r.height / canvas.height, flip = /scaleX\(-1\)/.test(canvas.style.transform);
  return new DOMRect(flip ? r.right - (b.x + b.w) * kx : r.left + b.x * kx, r.top + b.y * ky, b.w * kx, b.h * ky);
}
function hidePaperdoll() {
  bfPaper = false;
  _pd.key = '';
  _pd.parts = null;
  _pd.once = 0;
  _pd.act = '';
  const canvas = document.getElementById('player-paper');
  if (canvas) canvas.style.display = 'none';
  const img = document.getElementById('player-img');
  if (img) img.style.display = '';
  bfPl = null;
  bfPlayerSheet = false;
}
function syncPaperdoll(img, parts, moving) {
  const key = parts.join('|');
  const canvas = ensurePaperCanvas();
  if (!canvas) return;
  img.style.display = 'none';
  if (typeof animCanvas !== 'undefined' && animCanvas) animCanvas.style.display = 'none';
  if (!bfPaper || _pd.key !== key) {
    bfPaper = true;
    bfPlayerSheet = true;
    _pd.key = key;
    _pd.parts = parts;
    _pd.act = '';
    _pd.once = 0;
    _pd.frame = -1;
    _pd.t0 = gameNow();
    layoutPaperdoll(canvas, parts);
    if (typeof animCanvas !== 'undefined' && animCanvas) animCanvas.style.display = 'none';
    img.style.display = 'none';
    canvas.style.display = '';
    applyPaperTransform(canvas, false);
    if (!mobAnimTimer) mobAnimTimer = setInterval(mobAnimTick, 33);
  }
  // 要走路時立刻中斷揮擊：傷害在揮擊開頭就結算，目標常在揮擊途中已經死了（docs/GAMEPLAY_DIRECTION.md 待辦 T1）
  // 血量歸零（攻城、道館倒下但隊友還在打）：躺在地上（使用者 2026-12-06）
  if (!(state.hp > 0)) {
    _pd.once = 0;
    if (_pd.act !== 'die') { _pd.act = 'die'; _pd.t0 = gameNow(); _pd.frame = -1; }
    return;
  }
  if (_pd.once && !moving && (gameNow() - _pd.t0) < _pd.once) return;
  _pd.once = 0;
  _pd.atkFrom = 0;
  _pd.atkDelay = 0;
  const fighting = state.monsters && state.monsters.length;
  const side = fighting || moving;
  let act = moving ? 'walk' : 'idle';
  if (moving) act = walkActFor(parts, state._walkDir);
  else if (state.sitting && faceActFor(parts, 'sit', bfFace.dir)) act = faceActFor(parts, 'sit', bfFace.dir);   // 坐下：照最後站姿的方向（圖層第一次用到才載入，載完前照站著）
  else if (fighting && paperdollFrameCount(parts[0], 'ready_s')) act = faceActFor(parts, 'ready', bfFace.dir) || 'ready_s';   // 戰鬥待機也朝怪
  else if (side && paperdollFrameCount(parts[0], act + '_s')) act += '_s';
  else act = faceActFor(parts, 'idle', bfFace.dir) || 'idle';   // 站著：照最後前進的方向（放置、手操都一樣）
  if (_pd.act !== act) {
    _pd.act = act;
    _pd.t0 = gameNow();
    _pd.frame = -1;
  }
}
/* 雲端校時把遊戲時鐘往回撥（engine.js fixClockBack）：動畫的起點跟著挪，不然會停到時鐘追上 */
function onGameClockBack(ms) {
  [_pd, bfWorldIp, ...allyDolls].forEach(o => { if (o.t0) o.t0 -= ms; });
  bfLast = 0;
}
function drawPaperdoll() {
  const canvas = document.getElementById('player-paper');
  const parts = _pd.parts;
  if (!canvas || !parts) return;
  const act = _pd.act || 'idle';
  const nFrames = paperdollFrameCount(parts[0], act) || 1;
  const swinging = _pd.once > 0 && _pd.atkDelay > 0;
  const delay = swinging ? _pd.atkDelay : ((window.PAPERDOLL.delay && window.PAPERDOLL.delay[act]) || 100);
  const n0 = ((gameNow() - _pd.t0) / delay) | 0;
  const from = swinging ? (_pd.atkFrom || 0) : 0;
  const n = _pd.once || act === 'die' ? Math.min(from + n0, nFrames - 1) : (n0 % nFrames);   // 倒地播一次停在最後一格
  if (!paperdollFrame(parts[0], act, n)) return;
  if (canvas._plFrame === n && canvas._plAct === act) return;
  refitPaperdoll(canvas, parts);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const res = drawPaperdollFrame(ctx, parts, act, n, canvas._ox || 0, canvas._oy || 0);
  if (res && res.ready) {
    canvas._plFrame = n;
    canvas._plAct = act;
    applyPaperTransform(canvas, facingFlip(act, bfFaceRight));
  }
}
function syncPlayerBattleAnim(moving) {
  const img = document.getElementById('player-img');
  const parts = paperdollParts();
  if (parts && img) {
    syncPaperdoll(img, parts, moving);
    return;
  }
  if (!bfPaper && !bfPlayerSheet) return;
  if (bfPaper) hidePaperdoll();
  if (bfPlayerSheet && img) {
    bfPlayerSheet = false;
    bfPl = null;
    img.style.cssText = '';
  }
  if (typeof updatePlayerSprite === 'function') updatePlayerSprite();
}
/* T1：給引擎的揮擊長度＝動畫播完的時間點，算法跟 playPlayerSheetAttack 相同 */
function attackSwingMs(interval) {
  if (bfPaper && _pd.parts) {
    const act = paperdollAtkFacing(paperdollActName('attack'));
    const n = paperdollFrameCount(_pd.parts[0], act);
    if (n) return paperdollSwingTiming(act, n, interval).once;
  }
  const d = bfPl && bfPl.d;
  const a = bfPlayerSheet && d && (d.actions.attack_s || d.actions.attack);
  if (a) return Math.min(interval, a.frames * (a.delay || 100));
  return Math.min(interval, 400);
}
/* 普攻動作照目前面向（bfFace）換方向；那個方向的圖層還沒載完就先用原本朝南的 */
function paperdollAtkFacing(act) {
  return (FACE_ATK_KINDS[act] && _pd.parts && faceActFor(_pd.parts, act, bfFace.dir)) || act;
}
function playPlayerSheetAttack(intervalMs) {
  if (bfPaper && _pd.parts) {
    const act = paperdollAtkFacing(paperdollActName('attack'));
    const n = paperdollFrameCount(_pd.parts[0], act);
    if (!n) return false;
    const swing = paperdollSwingTiming(act, n, intervalMs || state.attackInterval);
    _pd.act = act;
    _pd.t0 = gameNow();
    _pd.frame = -1;
    _pd.atkFrom = swing.from;
    _pd.atkDelay = swing.delay;
    _pd.once = swing.once;
    const canvas = document.getElementById('player-paper');
    if (canvas) canvas._plFrame = -1;
    return true;
  }
  const img = document.getElementById('player-img');
  const d = bfPl && bfPl.d;
  if (!bfPlayerSheet || !img || !d) return false;
  const side = state.monsters && state.monsters.length;
  const act = (side && d.actions.attack_s) ? 'attack_s' : (d.actions.attack ? 'attack' : '');
  if (!act) return false;
  const a = d.actions[act];
  img._plAct = act;
  img._plT0 = gameNow();
  img._plFrame = -1;
  img._plOnce = a.frames * (a.delay || 100);
  return true;
}
function drawPlayerSheet(img) {
  const d = bfPl && bfPl.d;
  const a = d && d.actions[img._plAct];
  if (!a) return;
  const n0 = ((gameNow() - img._plT0) / a.delay) | 0;
  const n = img._plOnce ? Math.min(n0, a.frames - 1) : (n0 % a.frames);
  const idx = a.start + n;
  if (img._plFrame === idx) return;
  img._plFrame = idx;
  img._plShown = img._plAct;
  const flip = facingFlip(img._plAct, bfFaceRight);
  img.style.transform = (img._bfBaseTf || '') + (flip ? ' scaleX(-1)' : '');
  const k = img._plK || 1, cw = d.cell[0] * k, ch = d.cell[1] * k;
  const col = idx % d.cols, row = (idx / d.cols) | 0;
  img.style.backgroundSize = (d.cols * cw).toFixed(1) + 'px ' + (d._rows * ch).toFixed(1) + 'px';
  img.style.backgroundPosition = (-(col * cw)).toFixed(1) + 'px ' + (-(row * ch)).toFixed(1) + 'px';
}
function mobAnimTick() {
  mobAnimTickSprites();
  if (bfPaper) drawPaperdoll();
  else {
    const img = document.getElementById('player-img');
    if (img && bfPlayerSheet) drawPlayerSheet(img);
  }
  drawAllyDolls();
}

// 跟螢幕更新同步（原本 setInterval 50ms＝20fps，走路補間要每幀畫才順）；先排下一幀，出錯也不斷
/* 高更新率螢幕（120／144Hz）不用每幀都排版：間隔不到 12ms 跳過，
   60Hz 照樣每幀、120Hz 變 60 次、144Hz 變 72 次，補間看起來一樣順，排版成本少一半 */
let _bfFrameAt = 0;
/* 省電模式（使用者 2026-12-26）：☰ 選單開關，預設關，記在這台裝置。戰鬥計算照跑，只省畫面：
   戰場約每秒 30 次、不顯示傷害數字、關掉人物和怪物的陰影（css --fig-shadow） */
let powerSave = false;
try { powerSave = localStorage.getItem('roPowerSave') === '1'; } catch (_) {}
function syncPowerSave() {
  document.body.classList.toggle('power-save', powerSave);
  const btn = document.getElementById('btn-power-save');
  if (btn) btn.textContent = `🔋 省電模式：${powerSave ? '開' : '關'}`;
}
function togglePowerSave() {
  powerSave = !powerSave;
  try { localStorage.setItem('roPowerSave', powerSave ? '1' : '0'); } catch (_) {}
  syncPowerSave();
}
syncPowerSave();
function gameScreenOn() { const g = document.getElementById('screen-game'); return !!g && g.classList.contains('active'); }
if (!bfTimer) {
  const bfLoop = (t) => {
    // 省電模式：隔 26ms 再排下一幀，約每秒 30 次
    if (powerSave) setTimeout(() => { bfTimer = requestAnimationFrame(bfLoop); }, 26);
    else bfTimer = requestAnimationFrame(bfLoop);
    if (t - _bfFrameAt < 12) return;
    if (!gameScreenOn()) return;   // 回選角畫面後戰場要停：假人會繼續放技能，特效全畫在左上角（使用者 2026-12-20）
    _bfFrameAt = t;
    layoutBattlefield();
  };
  bfTimer = requestAnimationFrame(bfLoop);
}

function triggerMonsterHit(isCrit) {
  const slot = document.querySelector('.monster-slot.target:not(.dying)');
  const img = slot && slot.querySelector('img');
  if (img && img._maDef) {
    mobHitPose(img);
    return;
  }
  const icon = img || document.getElementById('monster-icon');
  if (!icon) return;
  icon.classList.remove('monster-hit', 'crit-flash');
  void icon.offsetWidth;
  icon.classList.add('monster-hit');
  if (isCrit) icon.classList.add('crit-flash');
}

/* ---------------- 暴擊特效 ----------------
   images/effects/crit/ 底下是 15 張 96×66 的星爆圖，照順序播完一輪，
   傷害數字用黃色壓在圖的正中央（暴擊就不再另外飄一次白字了）。
------------------------------------------------- */
const CRIT_FRAME_COUNT = 15;
const CRIT_FRAME_MS = 50;
const CRIT_FLOAT_MS = 950;   // 要跟 CSS 的 critBurstArc 對齊
const CRIT_JITTER_X = 28;    // 起始位置的左右亂數範圍
/* 觸發點跟一般傷害數字一樣在怪物頭上。一般飄字是以左上角定位、字級 22px，
   星爆這組是以中心定位、字級 26px，所以要往下補半個字高，
   黃色數字才會落在跟白色飄字同一條線上。 */
const CRIT_HEAD_OFFSET_Y = -10;
const CRIT_NUM_HALF_H = 13;
/* 同一拍連續的飄字（二刀左右手、多段）錯開出現的間隔。
   用延後塞進 DOM 而不是 animation-delay：delay 期間元素已經停在起點顯示，看起來還是同時。
   不再往上疊：各自往右下拋物線掉，時間錯開就分得開。 */
const FLOAT_STAGGER_MS = 120;
const FLOAT_STAGGER_SLOTS = 10;   // 連續數字最多錯開 10 格（音速投擲 8 段才不會疊在一起）
function appendFloatLater(el, step, onShow) {
  const show = () => { document.body.appendChild(el); if (onShow) onShow(); };
  if (step) setTimeout(show, step * FLOAT_STAGGER_MS); else show();
}
const CRIT_FRAMES = Array.from({ length: CRIT_FRAME_COUNT },
  (_, i) => `images/effects/crit/msg_frame_${String(i).padStart(3, '0')}.png`);
// 先預載，否則第一次暴擊會因為還在下載而閃一下空白
CRIT_FRAMES.forEach(src => { const im = new Image(); im.src = src; });

function showCritEffect(dmgText, targetEl) {
  const host = targetEl || document.querySelector('.monster-slot.target');
  let cx, cy;
  if (!host) { cx = window.innerWidth * 0.5; cy = window.innerHeight * 0.4; }
  if (host) {
    const rect = host.ghost ? host.getBoundingClientRect() : recentRect(host);
    cx = rect.left + rect.width / 2;
    cy = rect.top + CRIT_HEAD_OFFSET_Y + CRIT_NUM_HALF_H;
  }

  const wrap = document.createElement('div');
  wrap.className = 'crit-burst';
  // 二刀左右手同一個 tick 送出：同一點出生，時間錯開
  const step = _floatDelayMs % 5;
  wrap.style.left = (cx + (Math.random() - 0.5) * CRIT_JITTER_X) + 'px';
  wrap.style.top = cy + 'px';
  _lastFloatAnchor = { left: parseFloat(wrap.style.left), top: parseFloat(wrap.style.top), at: gameNow() };
  _floatDelayMs++;
  wrap._resetTimer = setTimeout(() => { _floatDelayMs = 0; }, 200);

  const img = document.createElement('img');
  img.className = 'crit-burst-img';
  img.src = CRIT_FRAMES[0];
  img.alt = '';

  const num = document.createElement('span');
  num.className = 'crit-burst-num';
  num.textContent = dmgText;

  wrap.appendChild(img);
  wrap.appendChild(num);
  appendFloatLater(wrap, step, () => {
    let frame = 0;
    const timer = setInterval(() => {
      frame++;
      // 播完就停在最後一格（星芒已經散開），剩下的交給外層的淡出
      if (frame >= CRIT_FRAME_COUNT) { clearInterval(timer); return; }
      img.src = CRIT_FRAMES[frame];
    }, CRIT_FRAME_MS);
    setTimeout(() => wrap.remove(), CRIT_FLOAT_MS + 100);
  });
}

function triggerMonsterDie() {
  const card = document.getElementById('monster-card');
  if (!card) return;
  card.classList.add('monster-dying');
}

/* ---------------- 戰鬥日誌增強 ---------------- */
// 傷害飄字邏輯已移至 engine.js 的 logMsg 函式中處理

/* 三塊資訊欄各自畫自己的那條分流（分流規則見 engine.js 的 pushCombatLog）。
   一律只取最後 30 則，畫完捲到底。 */
const LOG_PANES = { main: 'log-main', skill: 'log-skill', exp: 'log-exp', loot: 'log-loot', ally: 'log-ally' };
/* ---------------- 戰鬥日誌（#117 效能）----------------
   以前 `logMsg()` 每寫一行就整個重畫三格日誌：3 格 × 30 列的 innerHTML
   再加一次 `scrollHeight`（強制 layout）＝**每則訊息 1.87ms**。

   一次普攻本來就會寫好幾行（傷害、屬性、被動追擊…），加上卡片觸發
   還會多出濺射與自動念咒——攻速 193 時每秒二三十則，
   光是重畫日誌就吃掉十幾毫秒，畫面就是這樣頓的。

   改成**合併重畫**：logMsg 只標記「髒了」，真正的 DOM 更新一個影格做一次。
   訊息本身照舊即時寫進 combatLogLanes，所以不會漏也不會亂序。 */
let _logDirty = false;
let _logRafId = 0;
function renderLog() {
  _logDirty = true;
  if (_logRafId) return;
  _logRafId = requestAnimationFrame(() => { _logRafId = 0; renderLogNow(); });
}
/* 往上捲離開底部就暫停這一欄：訊息照樣進緩衝，畫面凍住，避免正在看的行被沖掉。
   捲回底部或點提示列才補上最新並繼續跟著跑。 */
const LOG_BOTTOM_SLACK = 24;
const _logStuck = Object.create(null);
function _logAtBottom(el) {
  return (el.scrollHeight - el.scrollTop - el.clientHeight) <= LOG_BOTTOM_SLACK;
}
const _logSeen = Object.create(null);   // 每欄畫到第幾則
function logPauseText(n) { return n > 0 ? `↓ ${n > 99 ? '99+' : n} 則新訊息` : '↓ 最新'; }
function syncLogPauseBar(lane) {
  const bar = document.getElementById('log-paused-' + lane);
  if (!bar) return;
  const paused = _logStuck[lane] === false;
  bar.classList.toggle('hidden', !paused);
  const text = paused ? logPauseText(combatLogSeq[lane] - (_logSeen[lane] || 0)) : '';
  if (paused && bar.textContent !== text) bar.textContent = text;
}
/* 手機戰鬥畫面高度對齊右邊的狀態圖示（使用者 2026-12-12）：約半個螢幕，再往下縮到剛好排滿整數個圖示，
   不留一截放不下下一個的空白。圖示從小地圖下方（112px）排起，每格 36 + 間距 3，底下留 4 */
let _sceneVh = null;
/* 螢幕寬度與手機判斷只在 resize 時重抓：每次畫面更新都讀 innerWidth 會逼瀏覽器先排版（手機實測每次 4ms） */
const _mqNarrow = window.matchMedia('(max-width: 860px)');
// 每次讀 .matches 都會逼版面重算（主迴圈每輪都問，手機很吃力）：記下來，寬度變了才更新
let _narrow = _mqNarrow.matches;
_mqNarrow.addEventListener('change', e => { _narrow = e.matches; });
let _winW = null;
function fitBattleSceneHeight(ev) {
  if (_winW == null || (ev && ev.type === 'resize')) { _winW = window.innerWidth; _narrow = _mqNarrow.matches; }
  const sc = document.getElementById('battle-scene');
  if (!sc) return;
  const mobile = _narrow;
  if (!mobile || document.body.classList.contains('manual-play') || document.body.classList.contains('watch-play')) {
    if (sc.style.height) sc.style.height = '';
    return;
  }
  /* 螢幕高度只在寬度變了（轉向）才重抓：手機上下滑時網址列會收起／出現，高度跟著變的話
     戰鬥畫面整塊重排、下面的東西跟著跳，滑起來一頓一頓（使用者 2026-12-12） */
  const w = _winW;
  if (!_sceneVh || _sceneVh.w !== w) _sceneVh = { w, h: window.innerHeight };
  const vh = _sceneVh.h;
  const base = Math.max(280, Math.min(560, vh * 0.5));
  const TOP = 112, BOTTOM = 4, CELL = 39;
  const rows = Math.max(1, Math.floor((base - TOP - BOTTOM + 3) / CELL));
  const h = Math.max(280, TOP + rows * CELL - 3 + BOTTOM);
  if (sc.style.height !== h + 'px') sc.style.height = h + 'px';
}
window.addEventListener('resize', fitBattleSceneHeight);
function switchLogTab(lane) {
  if (lane !== 'world' && !LOG_PANES[lane]) return;
  document.querySelectorAll('.log-tab').forEach(b => b.classList.toggle('active', b.dataset.lane === lane));
  document.querySelectorAll('.log-pane-stack .log-pane, .combat-log .log-pane').forEach(p => {
    p.classList.toggle('active', p.dataset.lane === lane);
  });
  const paneId = LOG_PANES[lane];
  if (paneId) {
    const el = document.getElementById(paneId);
    if (el && _logStuck[lane] !== false) {
      if (_logStale.has(lane)) writeLogPane(lane, el);
      el.scrollTop = el.scrollHeight;
    }
  }
  if (lane === 'world' && typeof window._worldChatOnTabShown === 'function') window._worldChatOnTabShown();
}
function resumeLogLane(lane) {
  const el = document.getElementById(LOG_PANES[lane]);
  _logStuck[lane] = true;
  _logDirty = true;
  renderLogNow();
  if (el) el.scrollTop = el.scrollHeight;
  syncLogPauseBar(lane);
}
function _ensureLogScrollWatch(lane, el) {
  if (el._roLogWatch) return;
  el._roLogWatch = true;
  el.addEventListener('scroll', () => {
    // 新訊息剛寫進來、還沒捲到底：不是玩家往上捲，不要當成暫停
    if (_logScrollPend.has(el) && el.scrollTop >= (el._scrolledTo || 0) - LOG_BOTTOM_SLACK) return;
    const atBottom = _logAtBottom(el);
    if (!atBottom) _logScrollPend.delete(el);
    const was = _logStuck[lane] !== false;
    _logStuck[lane] = atBottom;
    if (atBottom && !was) { _logDirty = true; renderLogNow(); }
    syncLogPauseBar(lane);
  }, { passive: true });
}
/* 真正動 DOM 的那半。分頁在背景時 rAF 不會跑，所以 onTickUI 也會來敲一次 */
function renderLogNow() {
  if (!_logDirty) return;
  _logDirty = false;
  // 先全部寫完再一起捲到底：寫一格量一格，每格都會強制重排一次（手機實測 2026-12-22）
  // 只畫看得到的分頁，其他記成過期，切過去時 switchLogTab 再補畫（手機實測每秒 27ms）
  const written = [];
  Object.keys(LOG_PANES).forEach(lane => {
    const el = document.getElementById(LOG_PANES[lane]);
    if (!el) return;
    _ensureLogScrollWatch(lane, el);
    if (_logStuck[lane] === false) { syncLogPauseBar(lane); return; }
    if (!logPaneShown(lane, el)) { _logStale.add(lane); return; }
    writeLogPane(lane, el);
    written.push(el);
  });
  written.forEach(el => _logScrollPend.add(el));
}
/* 捲到底留到下一幀開頭、版面本來就要算的時候一起做（layoutBattlefield 呼叫），不在主迴圈中途逼版面重算 */
const _logScrollPend = new Set();
function flushLogScroll() {
  if (!_logScrollPend.size) return;
  const els = [..._logScrollPend], hs = els.map(el => [el.scrollHeight, el.clientHeight]);
  _logScrollPend.clear();
  els.forEach((el, i) => { el._scrolledTo = hs[i][0] - hs[i][1]; el.scrollTop = hs[i][0]; });
}
const _logStale = new Set();
function logPaneShown(lane, el) {
  const pane = el.closest('.log-pane');
  if (!pane || pane.classList.contains('active')) return true;
  return lane === 'main' && document.body.classList.contains('manual-play');   // 手操、觀戰固定顯示主紀錄
}
function writeLogPane(lane, el) {
  const rows = (combatLogLanes[lane] || []).slice(-30);
  el.innerHTML = rows.map(m => `<div class="log-line${String(m).startsWith('👑 MVP') ? ' log-mvp' : ''}">${m}</div>`).join('');
  _logStale.delete(lane);
  _logSeen[lane] = combatLogSeq[lane];
}

/* 趕路時這張圖打了幾隻（打滿 TRAVEL_FIGHT_MAX 就不再停下來打，直接走向傳點） */
function travelFightText(short) {
  const t = state.travel;
  if (!t || typeof TRAVEL_FIGHT_MAX === 'undefined') return '';
  if (t.flee || (typeof TRAIN_MAP !== 'undefined' && state.mapId === TRAIN_MAP)) return short ? '' : '・不停下來打';
  const k = Math.min(t.kills || 0, TRAVEL_FIGHT_MAX);
  if (k >= TRAVEL_FIGHT_MAX) return short ? '（直接走）' : `・本圖已打 ${k} 隻，直接走`;
  return short ? `（${k}/${TRAVEL_FIGHT_MAX}）` : `・本圖擋路的怪 ${k}／${TRAVEL_FIGHT_MAX}（打滿就直接走）`;
}

/* ---------------- 地圖分頁 ---------------- */
// 趕路中：目的地、第幾張、下一張；可以停下來
/* 相鄰地圖（使用者 2026-11-17）：傳送點直接連到的圖，點了跟從世界地圖點一樣出發，不必世界地圖 > 格子 > 地城 > 樓層 */
function mapAdjacentHtml(mapId) {
  const ids = [...new Set(WORLD_ADJ[mapId] || [])].filter(id => MAPS.some(m => m.id === id));
  if (!ids.length) return '';
  const dest = state.travel && state.travel.dest;
  const btn = id => {
    const m = MAPS.find(x => x.id === id);
    const lv = m.town ? '城鎮' : mapLvRangeText(m);
    return `<button class="btn-small map-adj-btn${id === dest ? ' active' : ''}" onclick="worldGo('${id}')" title="${shopEsc(mapLvText(m) || '')}">${shopEsc(m.name)}${lv ? ` <span class="map-adj-lv">${lv}</span>` : ''}</button>`;
  };
  return `<div class="map-adj"><span class="map-adj-title">🚪 相鄰地圖</span>${ids.map(btn).join('')}</div>`;
}
function mapTravelBox() {
  const t = state.travel;
  if (!t) return '';
  const nm = id => shopEsc((MAPS.find(m => m.id === id) || {}).name || id);
  const i = Math.max(0, t.path.indexOf(state.mapId));
  const next = travelNextMapId();
  return `<div class="map-travel" id="map-travel-box">🧭 前往 <b>${nm(t.sail ? t.sail.final : t.dest)}</b>${t.sail ? `　先到 ${nm(t.dest)} 搭船` : ''}　第 ${i + 1}／${t.path.length} 張${next ? `・下一張 ${nm(next)}` : ''}${travelFightText().replace(/^・/, '<br>')}
    <button class="btn-small" onclick="cancelTravel(); renderMapTab();">停止</button></div>`;
}

/* 地圖產出面板：左邊是拿目前素質推算這張圖的產出（不用先去打），
   右邊是從上次重置到現在的實測值。兩者算法不同，數字不會完全一致是正常的。 */
function fmtNum(n) {
  if (!isFinite(n)) return '—';
  if (n >= 1e8) return (n / 1e8).toFixed(2) + '億';
  if (n >= 1e4) return (n / 1e4).toFixed(1) + '萬';
  if (n >= 100) return Math.round(n).toLocaleString();
  return (Math.round(n * 10) / 10).toString();
}
function fmtDur(sec) {
  const s = Math.floor(sec);
  if (s < 60) return s + ' 秒';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' 分 ' + (s % 60) + ' 秒';
  return Math.floor(m / 60) + ' 小時 ' + (m % 60) + ' 分';
}

/* 產出估算（使用者 2026-11-05 改版）：左＝隊伍傷害占比（2026-11-10 改；原本是實測產出），右＝離線預估（現在離線的話每 10 分鐘拿多少）。
   右邊照離線結算同一條規則：這張圖的線上實測滿 1 分鐘就用實測速度，未滿用原地估算 ×0.1。
   兩欄每 10 秒自己更新（refreshMapYieldBox），不用切分頁 */
function renderMapYieldBox() {
  const off = typeof offlineYieldPer10m === 'function' ? offlineYieldPer10m() : null;
  const act = typeof dpsStats === 'function' ? dpsStats() : null;
  const row = (label, v, unit = '') => `<div class="yield-row"><span>${label}</span><b>${fmtNum(v)}${unit}</b></div>`;
  const offRows = off ? row('擊殺／10分', off.killsPer10m) + row('經驗／10分', off.expPer10m)
      + row('職業經驗／10分', off.jobExpPer10m) + row('金錢／10分', off.goldPer10m, 'z')
      + (off.full ? '' : `<div class="yield-warn">剛換圖或隊伍成員變了，這張圖的實測未滿 1 分鐘（${Math.floor(off.sec)} 秒），離線數字 ×0.1</div>`)
    : '<div class="yield-empty">無法估算</div>';
  /* 左欄改成隊伍傷害占比（使用者 2026-11-10）：看誰輸出高，之後也可當怪物仇恨值的依據 */
  const share = typeof partyDamageShare === 'function' ? partyDamageShare() : [];
  const sec = act ? act.sec : 0;
  const actRows = share.length ? share.map(m => `<div class="dmg-share">
        <div class="dmg-share-top"><span>${shopEsc(m.name)}</span><b>${m.pct.toFixed(1)}%</b></div>
        <div class="dmg-share-bar"><i style="width:${m.pct.toFixed(1)}%"></i></div>
        <div class="dmg-share-sub">${fmtNum(m.dmg)}・DPS ${fmtNum(m.dmg / Math.max(1, sec))}</div></div>`).join('')
    : '<div class="yield-empty">還沒有造成傷害</div>';
  return `
  <div class="map-yield-box" id="map-yield-box">
    <div class="map-yield-head">
      <span class="map-yield-title">📊 產出估算</span>
      <button class="yield-reset-btn" onclick="resetDpsTracker();renderMapTab();">↺ 重置統計</button>
    </div>
    <div class="map-yield-cols">
      <div class="yield-col">
        <div class="yield-col-title">隊伍傷害占比 · ${act ? fmtDur(act.sec) : '—'}</div>
        ${actRows}
      </div>
      <div class="yield-col">
        <div class="yield-col-title">離線預估${off && off.full ? ` · 依最近 ${fmtDur(off.sec)}` : ''}
          <button class="yield-reset-btn" title="清掉這張圖的實測重新計算（換裝後用）；未滿 1 分鐘前離線數字 ×0.1" onclick="resetLiveRate();renderMapTab();">↺ 重新計算</button></div>
        ${offRows}
      </div>
    </div>
    <div class="map-yield-hint">隊伍傷害占比＝從上次重置到現在，每個人造成的傷害（含技能、反彈、出血）。離線預估＝現在離線的話，每 10 分鐘會拿到多少：依這張圖最近一段（最多 10 分鐘）的實際打怪表現推算，已含走路、挨打、喝水、等怪的時間，離線時照這個速度結算。這張圖的實測未滿 1 分鐘時，離線預估與離線結算 ×0.1。隊伍成員有變動（加入、退隊）也會自動重新計算。換了裝備想馬上照新速度算，按「↺ 重新計算」。兩欄每 10 秒更新。</div>
  </div>`;
}
// 每 10 秒換掉表格（只換這一塊，不重畫整個地圖分頁）
let _yieldBoxAt = 0;
/* 趕路框跟著擊殺數更新 */
function refreshMapTravelBox() {
  if (activeTab !== 'map') return;
  const el = document.getElementById('map-travel-box');
  if (!el) return;
  const html = mapTravelBox();
  if (!html) { el.remove(); return; }
  if (el._html !== html) { el.outerHTML = html; const n = document.getElementById('map-travel-box'); if (n) n._html = html; }
}
function refreshMapYieldBox() {
  if (gameNow() - _yieldBoxAt < 10000) return;
  if (activeTab !== 'map') return;
  const el = document.getElementById('map-yield-box');
  if (!el) return;
  _yieldBoxAt = gameNow();
  el.outerHTML = renderMapYieldBox();
}

/* 推薦等級（使用者 2026-11-10）：這張圖的怪依出現權重加權平均等級，首領清單裡的不算。
   以前格子上的 Lv 是客戶端世界地圖的文字，有的圖沒有、有的只看得出某一隻怪的等級 */
function mapRecommendLv(m) {
  if (!m || m.town || m.training || !m.monsters || !m.monsters.length) return 0;
  let sum = 0, w = 0;
  m.monsters.forEach(o => {
    const md = MONSTERS[o.id];
    if (!md || !md.level) return;
    const k = o.weight > 0 ? o.weight : 1;
    sum += md.level * k; w += k;
  });
  return w ? Math.round(sum / w) : 0;
}
const mapRecLvById = id => mapRecommendLv(MAPS.find(x => x.id === id));
/* 推薦等級＋怪物等級範圍（世界地圖、地圖分頁、遇怪列表共用） */
function mapLvText(m) {
  const rl = mapRecommendLv(m);
  return rl ? `推薦 Lv ${rl} ${mapLvRangeText(m)}` : mapLvRangeText(m);
}
function mapLvRangeText(m) {
  if (!m || m.training || !m.monsters || !m.monsters.length) return '';
  let lo = Infinity, hi = -Infinity;
  m.monsters.forEach(o => {
    const md = MONSTERS[o.id];
    if (md && md.level) { lo = Math.min(lo, md.level); hi = Math.max(hi, md.level); }
  });
  if (!isFinite(lo)) return '';
  return lo === hi ? `(Lv.${lo})` : `(Lv.${lo}~${hi})`;
}
function monTagText(m) {
  if (!m) return '';
  const el = m.element || 'neutral';
  const parts = [(ELEMENT_ICONS[el] || '') + (ELEMENT_NAMES[el] || el)];
  if (m.race && RACE_LABELS[m.race]) parts.push(RACE_LABELS[m.race]);
  else if (m.race) parts.push(m.race);
  else parts.push('種族未設定');
  if (m.size && SIZE_LABELS[m.size]) parts.push(SIZE_LABELS[m.size]);
  else parts.push('體型未設定');
  return parts.join('・');
}
function mapMonsterChip(id, extra) {
  const m = MONSTERS[id];
  if (!m) return `<span class="monster-preview-chip">[${shopEsc(id)}]</span>`;
  return `<span class="monster-preview-chip"><img class="mon-chip-img" src="${monsterImgSrc(id)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'"><span class="mon-chip-text"><b>${shopEsc(m.name)} Lv.${m.level || '?'}</b><small>${monTagText(m)}</small></span>${extra || ''}<button class="mon-chip-drop" onclick="openCodexMonster('${id}')" title="打開圖鑑看這隻怪的掉落">📕 掉落</button></span>`;
}
/* H4（使用者 2026-12-06）：地圖怪物清單的「掉落」鈕 → 圖鑑詳情。整張卡不可點，只有這顆鈕，避免誤觸 */
function openCodexMonster(id) {
  if (!MONSTERS[id]) return;
  closeTownWarp();   // 從特殊地區預覽點過來的
  codexView = 'mon';
  codexOpenId = id;
  if (activeTab === 'codex') renderCodexTab(); else switchTab('codex');
  const el = document.querySelector('#tab-codex .codex-detail');
  if (!el) return;
  if (window.innerWidth <= 860) { el.scrollIntoView({ block: 'start' }); return; }
  const pane = document.querySelector('.tab-content');
  if (pane) pane.scrollTop = Math.max(0, el.offsetTop - pane.offsetTop);
}
// 主動／被動標籤（rAthena AI，見 js/mob_move.js）
function monAggroTag(id) {
  const mv = typeof MOB_MOVE !== 'undefined' && MOB_MOVE[id];
  if (!mv) return '';
  if (MONSTERS[id] && MONSTERS[id].passive) return '<b class="mon-chip-aggro" title="不會攻擊">不還手</b>';
  return mv.aggressive ? '<b class="mon-chip-aggro on" title="看到你就會主動攻擊">主動</b>'
    : '<b class="mon-chip-aggro" title="被打才會反擊">被動</b>';
}
/* 優先目標：場上有勾選的怪就先打牠（engine ensureNearestTarget）。存成 state.priorityMonsters，跨地圖共用 */
function togglePriorityMonster(id) {
  if (!state.priorityMonsters) state.priorityMonsters = {};
  if (state.priorityMonsters[id]) delete state.priorityMonsters[id];
  else state.priorityMonsters[id] = true;
  saveGame();
  renderMapTab();
}
function setHuntOnly(on) {
  state.huntOnly = !!on;
  state._targetId = null;
  saveGame();
  renderMapTab();
}
// preview：還沒到那張圖、只是先看（特殊地區預覽），不放優先目標與「只打 ★ 的怪」
function renderMapMonsterChips(mapObj, preview) {
  const pri = state.priorityMonsters || {};
  const chips = [...mapObj.monsters].sort((a, b) => b.weight - a.weight).map(o => {
    const m = MONSTERS[o.id];
    const boss = m && m.isMvp ? '<b class="mon-chip-boss mvp">👑 MVP</b>'
      : (m && m.isBoss ? '<b class="mon-chip-boss mini" title="體質算首領：對首領增傷的卡片有效，部分異常狀態無效">首領級</b>' : '');
    const star = preview ? '' : `<button class="mon-chip-pri${pri[o.id] ? ' on' : ''}" onclick="togglePriorityMonster('${o.id}')"
      title="${pri[o.id] ? '取消優先' : '設為優先目標：場上有牠就先打牠'}">${pri[o.id] ? '★ 優先' : '☆'}</button>`;
    const rp = typeof rareSpawnPct === 'function' ? rareSpawnPct(mapObj, o.id) : 0;
    const rare = rp ? `<b class="mon-chip-rare" title="一開始不在場：其他怪重生時，有這個機率換成牠">稀有 ${rp.toFixed(1)}%</b>` : '';
    return mapMonsterChip(o.id, monAggroTag(o.id) + rare + boss + star);
  }).join('');
  let bosses = '';
  if (typeof bossListOf === 'function') {
    bosses = bossListOf(mapObj.id, 'mvp').map(id => mapMonsterChip(id, '<b class="mon-chip-boss mvp">👑 MVP</b>')).join('')
      + bossListOf(mapObj.id, 'mini').map(id => mapMonsterChip(id, '<b class="mon-chip-boss mini">迷你王</b>')).join('');
  }
  const bossRow = bosses
    ? `<div class="map-boss-preview"><span class="map-boss-preview-hint">這張圖的王（要${preview ? '到地圖分頁' : ''}勾選${preview ? '' : '下方'}模式才會出現）</span>${bosses}</div>`
    : '';
  const hint = `<div class="map-pri-hint">☆ 設為優先目標：場上有牠就先打，即使比較遠（主動怪靠過來時照樣會反擊）。</div>`
    + `<label class="map-hunt-only"><input type="checkbox" ${state.huntOnly ? 'checked' : ''} onchange="setHuntOnly(this.checked)"> 只打 ★ 的怪：沒勾的被動怪不理，附近沒有就走去找（主動怪、打過來的照樣反擊；自動、手操都適用，離線也只算 ★ 的怪）。只勾「稀有」怪時，牠還沒出現會先打其他怪</label>`;
  return chips + (preview ? '' : hint) + bossRow;
}
function mapPetCatchLine(mapObj) {
  if (typeof PETS === 'undefined' || !mapObj || !mapObj.monsters) return '';
  const norm = id => String(id || '').replace(/_+$/, '');
  const here = {};
  mapObj.monsters.forEach(m => { here[norm(m.id)] = 1; });
  const rows = PETS.filter(p => p.tame && ITEMS[p.tame] && here[norm(p.id)]);
  if (!rows.length) return '';
  const ps = (typeof ensurePets === 'function') ? ensurePets() : (state.pets || { list: [] });
  const owned = {};
  ((ps && ps.list) || []).forEach(p => { owned[p.id] = 1; });
  const body = rows.map(p => {
    if (owned[p.id]) return `<span class="pet-catch-chip owned">${shopEsc(p.name)}（已擁有）</span>`;
    const have = getItemQty(p.tame);
    const tameName = (ITEMS[p.tame] || {}).name || p.tame;
    return `<span class="pet-catch-chip${have > 0 ? ' ready' : ''}">${shopEsc(p.name)}　需要 ${shopEsc(tameName)}${have > 0 ? `（有 ${have}）` : '（沒帶）'}</span>`;
  }).join('');
  return `<div class="map-pet-catch"><b>🐾 這張地圖可捕捉</b>${body}</div>`;
}
function huntGotoMonsterMap(monId, at) {   // at：只挑地圖 id 這樣開頭的（支線指定地點）
  const norm = id => String(id || '').replace(/_+$/, '');
  const want = norm(monId);
  let cands = MAPS.filter(m => !m.arena && (!at || m.id.startsWith(at)) && (m.monsters || []).some(x => norm(x.id) === want));
  let bossOnly = false;
  if (!cands.length && typeof MVP_MAP_DATA !== 'undefined') {
    cands = MAPS.filter(m => (MVP_MAP_DATA[m.id] || []).some(id => norm(id) === want));
    bossOnly = cands.length > 0;
  }
  if (!cands.length) { showToast('查不到這隻魔物的出沒地圖'); return; }
  if (bossOnly) showToast('這是王怪：先打開迷你王或 MVP 模式，牠才會出現');
  const wOf = m => ((m.monsters || []).find(x => norm(x.id) === want) || {}).weight || 0;
  const target = cands.slice().sort((a, b) => wOf(b) - wOf(a))[0];
  openWorldMap(target.id);
}

let huntBand = null;
let _huntSig = '';
let _attendanceSig = '';
let _petsSig = '';
function setHuntBand(v) { huntBand = v; renderQuestsTab(); }
function huntTabSig() {
  const hb = state && state.huntBoard;
  if (!hb || !hb.q) return '';
  return hb.q.map(e => {
    const p = (typeof huntProgress === 'function' && huntProgress(e)) || [];
    return e.id + ':' + p.map(x => x.have).join(',');
  }).join('|') + '#' + (hb.noAuto || 0) + '#' + mainQuestSig() + '#' + questSub + (questSub === 'daily' && typeof periodQuestList === 'function' ? ':' + periodQuestList('d').concat(periodQuestList('w')).map(x => x.have + (x.claimed ? 'c' : '')).join(',') : '')
    + '#' + (typeof periodQuestClaimable === 'function' ? periodQuestClaimable() : 0)
    + '#' + (state ? acvDoneCount() : 0);
}
function mainQuestSig() {
  const st = typeof mainQuestStep === 'function' ? mainQuestStep() : null;
  return (mainQuestState().unread || []).length + ';' + ireneWaits() + mateActsReady().join() + ';' + Object.keys(mainQuestState().heard || {}).length + ';' + (st ? mainQuestState().i + ':' + st.check().join('/') + ':' + (mainQuestState().part || 0) + (st.note ? st.note() : '') : 'end') + ';' + sideQuestSteps().map(k => k + ':' + (sqRow(k) ? sqRow(k).s + '/' + sqProgress(k).map(p => p.have).join('/') + (sqFoeHere(k) ? 'f' + !!sqFoeMon() : '') : '')).join();
}
/* T19 主線：任務分頁最上面，一次只顯示目前這一步 */
function mainQuestHtml() {
  if (typeof mainQuestStep !== 'function') return '';
  const st = mainQuestStep();
  let html = '<div class="empty-hint">主線任務都完成了。之後有新的任務會放在這裡。</div>';
  if (st) {
    const inCh = MAIN_QUEST.filter(s => s.ch === st.ch && !s.side);
    html = `<h3 class="panel-title">📖 主線任務　<span class="dim">第 ${st.ch} 章 ${inCh.indexOf(st) + 1}／${inCh.length}</span></h3>
    <div class="acv-list">${questStepRow(mainQuestState().i)}</div>`;
  }
  html = mateCallHtml() + html;
  const side = sideQuestSteps();
  // 可以領的排前面
  if (side.length) html += `<h3 class="panel-title">🧭 支線任務</h3><div class="empty-hint">想做再做，不做也不影響主線。</div>
    <div class="acv-list">${side.map(k => [sqRow(k) ? 0 : 1, k]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => sideQuestRow(x[1])).join('')}</div>`;
  return html + storyListHtml() + charaListHtml() + talkListHtml();
}
// 劇情回顧：看過的、還沒看的主線劇情照章節列出來，點了就播
let storyListOpen = false;
function storyListHtml() {
  const ks = storySteps(), unread = mainQuestState().unread || [];
  const mates = Object.keys(MATE_ACTS).filter(mateMet);
  const sides = sqStorySteps();
  if (!ks.length && !mates.length && !sides.length) return '';
  const act = (id, n) => (n < mateActsSeen(id) ? `<button class="btn-small story-btn" onclick="mateActPlay('${id}', ${n})">${shopEsc(MATE_ACTS[id][n].title)}</button>`
    : `<span class="story-lock">🔒 ${mateActReady(id) === n ? '現在就能看' : shopEsc(mateActHint(id, n))}</span>`);
  const btn = (k, name) => `<button class="btn-small story-btn${unread.includes(k) ? ' unread' : ''}" onclick="storyPlay(${k})">${shopEsc(name)}</button>`;
  const chs = [...new Set(ks.map(k => MAIN_QUEST[k].ch))];
  // 磨練的小目標：領過的才列，排在「磨練」前面；小目標出現之前就走過磨練的角色全部列出來（只補劇情，不補獎勵）
  const pk = MAIN_QUEST.findIndex(s => s.parts), parts = MAIN_QUEST[pk].parts.slice(0, mainQuestState().i > pk ? undefined : mainQuestState().part || 0);
  const partBtns = parts.map((p, n) => `<button class="btn-small story-btn" onclick="storyTalk(MAIN_QUEST[${pk}].parts[${n}].say)">${shopEsc(MAIN_QUEST[pk].title)} ${p.lv} 級</button>`).join('');
  return `<details class="story-list" ${storyListOpen ? 'open' : ''} ontoggle="storyListOpen = this.open">
    <summary>📜 劇情回顧${unread.length ? `　<b>${unread.length} 段還沒看</b>` : ''}</summary>
    <div class="story-ch"><span>序章</span>${btn(-1, '沉船')}</div>
    ${chs.map(c => `<div class="story-ch"><span>第 ${c} 章</span>${ks.filter(k => MAIN_QUEST[k].ch === c).map(k => (k === pk ? partBtns : '') + btn(k, MAIN_QUEST[k].title)).join('')}${c === MAIN_QUEST[pk].ch && !ks.includes(pk) ? partBtns : ''}</div>`).join('')}
    ${sides.length ? `<div class="story-ch"><span>支線</span>${sides.map(k => `<button class="btn-small story-btn" onclick="sqStoryPlay(${k})">${shopEsc(MAIN_QUEST[k].title)}</button>`).join('')}</div>` : ''}
    ${mates.length ? '<div class="talk-who">同伴篇　<span class="dim">每位同伴自己的故事</span></div>' : ''}
    ${mates.map(id => `<div class="story-ch"><span>${MATES[id].name}</span>${MATE_ACTS[id].map((a, n) => act(id, n)).join('')}</div>`).join('')}
  </details>`;
}
// 同伴篇有新的一幕：排在最上面。要走過去才演，跟在身邊的直接演
function mateCallHtml() {
  const irene = ireneWaits() ? `<div class="acv-row done mate-call"><div class="acv-icon">💬</div>
      <div class="acv-body"><div class="acv-name">聽說……</div><div class="acv-desc">${shopEsc(IRENE_CLUE)}</div></div>
      <div class="acv-side"><button class="btn-small active" onclick="mateGo('irene')">去看看</button></div></div>` : '';
  return irene + mateActsReady().map(id => {
    const n = mateActReady(id), first = n === 0 && id !== 'irene', here = (companionOf() || {})._npc === id;
    return `<div class="acv-row done mate-call"><div class="acv-icon">💬</div>
      <div class="acv-body"><div class="acv-name">${first ? '聽說……' : `${MATES[id].name}有話想跟你說`}</div>
        <div class="acv-desc">${first ? shopEsc(MATES[id].clue) : `同伴篇「${shopEsc(MATE_ACTS[id][n].title)}」${here ? '' : `・在${MATES[id].home}`}`}</div></div>
      <div class="acv-side"><button class="btn-small active" onclick="mateGo('${id}')">${first ? '去看看' : here ? `聽${mateTa(id)}說` : `去找${mateTa(id)}`}</button></div></div>`;
  }).join('');
}
// 角色介紹：一排頭像，點了開彈窗；內容跟著劇情一段一段解鎖（CHARA_NOTES，js/companions.js）
let charaListOpen = false, charaMood = 0;
// 這個人有哪幾張表情（SHIP_WHO 的 irene、irene_shy…）；_full 是畫到腳的版本
function charaArts(id) {
  return Object.keys(SHIP_WHO).filter(k => k === id || k.startsWith(id + '_')).map(k => `images/npc/illust/${SHIP_WHO[k].art}_full.webp`);
}
function charaTurn(btn, d) {
  const box = btn.closest('.chara-art'), arts = charaArts(box.dataset.id);
  charaMood = (charaMood + d + arts.length) % arts.length;
  box.querySelector('img').src = arts[charaMood];
  box.querySelector('.chara-mood span').textContent = `${charaMood + 1}／${arts.length}`;
}
// 頭像一排：任務分頁和彈窗共用。對準頭部裁切
function charaPickHtml(sel) {
  return `<div class="chara-pick">${CHARA_NOTES.map(x => {
    const ok = charaKnown(x), [l, t, n] = x.face;
    return `<button type="button" class="${x.id === sel ? 'on' : ''}" onclick="charaShow('${x.id}')"><span class="chara-face">${ok
      ? `<img src="images/npc/illust/${SHIP_WHO[x.id].art}.webp" alt="" style="width:${100 / n}%;left:${-100 * l / n}%;top:${-100 * t / n}%">` : '？'}</span>${ok ? shopEsc(SHIP_WHO[x.id].name) : '？？？'}</button>`;
  }).join('')}</div>`;
}
function charaListHtml() {
  const known = CHARA_NOTES.filter(charaKnown);
  if (!known.length) return '';
  return `<details class="story-list" ${charaListOpen ? 'open' : ''} ontoggle="charaListOpen = this.open">
    <summary>👤 角色介紹　<span class="dim">${known.length}／${CHARA_NOTES.length}</span></summary>
    ${charaPickHtml('')}
    <div class="empty-hint">點頭像看介紹。</div>
  </details>`;
}
// 介紹彈窗：立繪放大，上排頭像可以直接換人（使用者 2026-12-25）
function charaShow(id) {
  const c = CHARA_NOTES.find(x => x.id === id), arts = charaArts(id), m = MATES[id], home = c.home || m.home;
  charaMood = 0;
  let el = document.getElementById('chara-modal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'chara-modal';
    el.className = 'modal-overlay';
    el.onclick = e => { if (e.target === el || e.target.closest('.chara-close')) charaClose(); };
    document.body.appendChild(el);
    document.addEventListener('keydown', charaKey, true);
  }
  el.innerHTML = `<div class="chara-win"><button type="button" class="btn-small chara-close" aria-label="關閉">✕</button>${charaPickHtml(id)}
    ${!charaKnown(c) ? `<div class="chara-card none"><b>？？？</b>${m.clue && mateActReady(id) === 0
      ? `<p>聽說……${shopEsc(m.clue)}</p>`
      : `<p>🔒 還沒遇見。${m.clue ? `${shopEsc(mateActHint(id, 0))}之後，會聽到這個人的消息` : `條件：${shopEsc(charaNoteHint(id, c.notes[0][0]))}`}</p>`}</div>`
    : `<div class="chara-card"><div class="chara-art" data-id="${id}"><div class="chara-fig"><img src="${arts[0]}" alt=""></div>
      <div class="chara-mood"><button type="button" class="btn-small" aria-label="上一個表情" onclick="charaTurn(this, -1)">◀</button><span>1／${arts.length}</span><button type="button" class="btn-small" aria-label="下一個表情" onclick="charaTurn(this, 1)">▶</button></div></div>
      <div class="chara-text"><b>${shopEsc(SHIP_WHO[id].name)}</b><span class="dim">${shopEsc(c.role)}${home ? `・${shopEsc(home)}` : ''}</span>
      <q>${shopEsc(c.quote)}</q>
      ${mateTrustText(id) ? `<p class="chara-trust">🤝 ${shopEsc(mateTrustText(id))}</p>` : ''}
      ${c.notes.map(n => (charaNoteOpen(id, n[0]) ? `<p>${shopEsc(n[1])}</p>` : `<p class="dim">🔒 ${shopEsc(charaNoteHint(id, n[0]))}</p>`)).join('')}</div></div>`}
  </div>`;
}
function charaClose() {
  const el = document.getElementById('chara-modal');
  if (el) el.remove();
  document.removeEventListener('keydown', charaKey, true);
}
function charaKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); charaClose(); } }
// 對話回顧：同伴平常說的話。聽過的亮起來，還沒聽過的寫條件
let talkListOpen = false;
function talkListHtml() {
  const list = MATE_TALK.filter(t => mateMet(t.id));
  if (!list.length) return '';
  const row = t => {
    const head = `<b>${shopEsc(t.title)}</b>`, open = mateTalkOpen(t);
    const miss = !open && t.missed && t.missed(), left = miss ? mateActsLeft(t.id) : '';
    return open
    ? `<button type="button" class="talk-row on" onclick="storyTalk([['${t.who}', MATE_TALK[${MATE_TALK.indexOf(t)}].text]], true)"><small>${head}　${shopEsc(t.hint)}</small>${shopEsc(t.text)}</button>`
    : `<div class="talk-row"><small>🔒 ${head}　${left ? `錯過了，${shopEsc(left)}就會補上` : shopEsc(t.hint)}</small></div>`;
  };
  return `<details class="story-list" ${talkListOpen ? 'open' : ''} ontoggle="talkListOpen = this.open">
    <summary>💬 對話回顧　<span class="dim">${list.filter(mateTalkOpen).length}／${list.length}</span></summary>
    <div class="empty-hint">同伴平常說的話，聽過就會亮。把一個人的同伴篇（在上面「劇情回顧」裡）都看完，之前錯過的也會補上。</div>
    ${Object.keys(MATES).filter(mateMet).map(id => {
      const mine = list.filter(t => t.id === id);
      return `<div class="talk-who">${MATES[id].name}　<span class="dim">${mine.filter(mateTalkOpen).length}／${mine.length}</span></div>${mine.map(row).join('')}`;
    }).join('')}
  </details>`;
}
// 主線、支線的一列（MAIN_QUEST 第 i 步）
function questRewardText(i, part) {
  if (part) return [`${part.reward.zeny.toLocaleString()} 鋅幣`].concat(part.reward.items.map(([id, n]) => `${ITEMS[id].name} ×${n}`)).join('、');
  const r = MAIN_QUEST[i].reward, bits = [];
  if (r.points && mqPointsLeft(i) > 0) bits.push(`💎 ${r.points} ${CASH_POINT_NAME}`);
  if (r.zeny) bits.push(`${r.zeny.toLocaleString()} 鋅幣`);
  (r.items || []).forEach(([id, n]) => { if (ITEMS[id]) bits.push(`${ITEMS[id].name} ×${n}`); });
  const left = mqPointsLeft(i);
  if (left > 0) (MAIN_QUEST[i].capped || []).forEach(([id, n]) => bits.push(`${ITEMS[id].name} ×${n}（全帳號還能領 ${left} 次）`));
  return bits.join('、') || '—';
}
// 做完這個支線，哪位見過面的同伴會更信任你
function sideTrustOf(k) { return Object.keys(MATE_ACTS).find(id => mateTrustText(id) && MATE_ACTS[id][1].sides.includes(MAIN_QUEST[k].title)); }
function sideQuestRow(k) {
  const st = MAIN_QUEST[k], sg = sqStage(k), with_ = sg && sg.talk && (companionOf() || {})._npc === sg.talk;
  return `<div class="acv-row ${sqTalkReady(k) ? 'done' : ''}">
      <div class="acv-icon">🧭</div>
      <div class="acv-body">
        <div class="acv-name">${shopEsc(st.title)}${sg ? ` <span class="dim">${sqRow(k).s + 1}／${st.sq.stages.length}</span>` : ''}</div>
        <div class="acv-desc">${shopEsc(sg ? sg.desc : sqStranger(k) ? st.sq.strangerTeaser : st.sq.teaser)}</div>
        ${sqProgress(k).map(p => `<div class="acv-desc">${p.item ? `<img class="sq-item" src="${itemImgSrc(SQ_ITEMS[p.item].icon)}" alt="">` : ''}${shopEsc(p.name)} ${p.have} / ${p.need}</div>${p.need > 1 ? `<div class="acv-bar"><div class="acv-bar-fill" style="width:${p.have / p.need * 100}%"></div></div>` : ''}`).join('')}
        <div class="acv-desc">獎勵：${questRewardText(k)}${sideTrustOf(k) ? `、${MATES[sideTrustOf(k)].name}的信任` : ''}</div>
      </div>
      <div class="acv-side">${sg ? `<button class="btn-small" onclick="mainQuestLead(${k})">${with_ ? (MATES[sg.talk].look.gender === 'female' ? '和她說話' : '和他說話') : sg.foe && sqFoeMon() ? '戰鬥中' : sg.foe && sqFoeHere(k) ? '追上去' : '帶我去'}</button>` : sqStranger(k) ? `<button class="btn-small active" onclick="sqMeetGo(${k})">帶我去</button>` : `<button class="btn-small active" onclick="sqBegin(${k})">接下任務</button>`}</div>
    </div>`;
}
function questStepRow(i) {
  const st = MAIN_QUEST[i], part = mainQuestPart(), n = part ? st.parts.indexOf(part) : (st.parts || []).length;
  const [have, need] = part ? [Math.min(part.lv, state.baseLevel), part.lv] : st.check();
  const done = have >= need;
  const r = st.reward;
  const go = !done && (st.go || st.lead) ? `<button class="btn-small" onclick="mainQuestLead(${i})">${st.lead ? '帶我去' : '前往'}</button>` : '';
  return `<div class="acv-row ${done ? 'done ready' : ''}">
      <div class="acv-icon">📖</div>
      <div class="acv-body">
        <div class="acv-name">${shopEsc(st.title)}${st.parts ? ` <span class="dim">${n + 1}／${st.parts.length + 1}</span>` : ''}${done ? ' <span class="acv-check">✔</span>' : ''}</div>
        <div class="acv-desc" style="white-space:pre-line">${shopEsc((part || st).desc)}</div>
        ${!part && st.note && st.note() ? `<div class="acv-desc">${shopEsc(st.note())}</div>` : ''}
        ${need > 1 ? `<div class="acv-desc">${have} / ${need}</div><div class="acv-bar"><div class="acv-bar-fill" style="width:${Math.min(100, have / need * 100)}%"></div></div>` : ''}
        <div class="acv-desc">獎勵：${questRewardText(i, part)}</div>
        ${!st.side && mainQuestAhead() ? `<div class="acv-desc dim">下一段劇情：${shopEsc(mainQuestAhead())}</div>` : ''}
        ${!part && r.points && mqPointsLeft(i) <= 0 ? `<div class="acv-desc dim">這一步的${CASH_POINT_NAME}全帳號最多領 ${MQ_POINT_CLAIMS} 次，已經領完。</div>` : ''}
      </div>
      <div class="acv-side">${done ? `<button class="btn-small active" onclick="claimQuestStep(${i})">領取獎勵</button>${!st.side && mainStoryReady() > 1 ? `<button class="btn-small" title="獎勵一次領完，劇情之後到「劇情回顧」看" onclick="claimQuestStep(${i}, true)">全部領取</button>` : ''}` : go}</div>
    </div>`;
}
function claimQuestStep(i, all) {
  const part = !all && !MAIN_QUEST[i].side && claimMainPart();
  if (part) { renderQuestsTab(); renderTopBar(); storyTalk(part.say); return; }
  const st = MAIN_QUEST[i], ok = st.side ? claimSideQuest(i) : claimMainQuest(all);
  renderQuestsTab();
  renderTopBar();
  if (!ok || st.side) return;
  const story = ok.filter(k => MAIN_QUEST[k].say);
  if (story.length === 1) storyPlay(story[0]);
  else if (story.length) showToast(`📜 一次領了 ${ok.length} 步的獎勵，新的劇情放在下面的「劇情回顧」`);
}
function attendanceSig() {
  const at = state && typeof sharedAttendance === 'function' ? sharedAttendance() : { day: 0, n: 0 };
  return at.day + ':' + at.n;
}
function petsSig() {
  const ps = (state && state.pets) || { list: [] };
  const foodId = ps.active && typeof PETS_BY_ID !== 'undefined' && PETS_BY_ID[ps.active] && PETS_BY_ID[ps.active].food;
  const food = foodId ? getItemQty(foodId) : 0;
  const accQ = id => { const a = typeof petAccOf === 'function' && petAccOf(id); return a ? getItemQty(a) : ''; };
  return (ps.active || '') + ':' + food + '|' + (ps.list || []).map(p => p.id + ':' + p.intim + ':' + (p.acc || accQ(p.id))).join(',') + '|' + (state && state.mapId);
}
function petBonusText(def, tier) {
  const b = (def && def[tier]) || {};
  const bits = Object.keys(b).map(k => formatCardBonus(k, b[k], b)).filter(Boolean);
  const fx = (def && def.fx && def.fx[tier]) || {};
  (fx.autoSpell || []).forEach(e => bits.push(`${e.on === 'hit' ? '被打' : '攻擊'}時 ${e.chance}% 施放${(SKILLS[e.skill] || {}).name || e.skill} Lv${e.lv}`));
  (fx.autoBonus || []).forEach(e => bits.push(`${e.on === 'magic' ? '魔法攻擊' : '攻擊'}時 ${e.chance}% ${e.durMs / 1000} 秒內${Object.keys(e.bonus).map(k => /^regenTick[HS]p$/.test(k) ? `約回復 ${e.bonus[k] * e.durMs / 10000} ${k.slice(-2).toUpperCase()}` : formatCardBonus(k, e.bonus[k], e.bonus)).filter(Boolean).join('、')}`));
  return bits.length ? bits.join('、') : '—';
}
/* M3（使用者 2026-12-06）：手機背包每列只露主要按鈕，賣出／分享收進「更多」；全部賣出要按兩次 */
/* 2026-12-07：「更多」開一次就整個清單都展開，重畫後保持；連賣多種東西不用每列再點一次 */
let invMoreAll = false;
function toggleInvMore(btn) {
  invMoreAll = !invMoreAll;
  document.querySelectorAll('#tab-inventory .inv-row').forEach(r => r.classList.toggle('more-open', invMoreAll));
}
/* 全部賣出：卡片或單價 ≥1000z 才要按兩次確認，其餘一按就賣 */
function sellAllClick(btn, id) {
  const d = ITEMS[id] || {};
  const run = () => { sellItemAll(id); renderInventoryTab(); renderTopBar(); };
  if (CARDS[id] || (d.sell || 0) >= 500) armClick(btn, run); else run();
}
/* 背包直接設定自動販賣（玩家建議 2026-12-31）：跟自動販賣視窗同一份清單 */
function inAutoSell(id) { return !!(state.autoSellConfig && (state.autoSellConfig.items || []).includes(id)); }
function autoSellTag(id) {
  if (!inAutoSell(id)) return '';
  const on = state.autoSellConfig.enabled;
  return ` <button type="button" class="inv-autosell-tag${on ? '' : ' off'}" title="開啟自動販賣設定" onclick="event.stopPropagation();showAutoSellWindow()">🏷️ 自動賣${on ? '' : '（未啟用）'}</button>`;
}
function bagAutoSellClick(btn, id) {
  if (inAutoSell(id)) { asRemove(id); return; }
  const add = async () => {
    await asAdd(id);
    if (!inAutoSell(id)) return;
    showToast(state.autoSellConfig.enabled ? '🏷️ 已加入，每 30 秒自動賣出' : '🏷️ 已加入，但自動販賣還沒啟用：點名稱旁的標記去開啟');
  };
  // 貴的跟「全部賣出」一樣要按兩次；賣價 0 的 asAdd 自己會問
  if (CARDS[id] || (ITEMS[id].sell || 0) >= 500) armClick(btn, add); else add();
}
function armClick(btn, run) {
  if (!btn) return;
  if (btn.dataset.armed === '1') { clearTimeout(Number(btn.dataset.armTimer) || 0); run(); return; }
  const label = btn.textContent;
  btn.dataset.armed = '1';
  btn.classList.add('danger');
  btn.textContent = '⚠ 再按一次確定';
  btn.dataset.armTimer = String(setTimeout(() => {
    btn.dataset.armed = ''; btn.classList.remove('danger'); btn.textContent = label;
  }, 3000));
}
function petReleaseClick(btn, id) {
  if (!btn) return;
  if (btn.dataset.armed === '1') {
    clearTimeout(Number(btn.dataset.armTimer) || 0);
    releasePet(id, true);
    setTimeout(renderPetsTab, 350);
    renderTopBar();
    return;
  }
  btn.dataset.armed = '1';
  btn.classList.add('danger');
  btn.textContent = '⚠ 再按一次確定';
  const t = setTimeout(() => {
    if (!btn.isConnected) return;
    btn.dataset.armed = '';
    btn.classList.remove('danger');
    btn.textContent = '放生';
    logMsg('ℹ️ 放生取消了（超過 12 秒沒有再按一次）。');
  }, 12000);
  btn.dataset.armTimer = String(t);
}
async function doEvolvePet(id) {
  const ps = state.pets || { list: [] };
  const rec = (ps.list || []).find(x => x.id === id);
  const def = rec && PETS_BY_ID[id];
  if (!rec || !def || !def.evo) return;
  const to = (PETS_BY_ID[def.evo.to] || { name: def.evo.to }).name;
  const mats = def.evo.items.map(([i, n]) => `${(ITEMS[i] || { name: i }).name}×${n}`).join('、');
  let msg = `要把${def.name}進化成「${to}」嗎？\n\n消耗：${mats}\n\n⚠ 進化後親密度會從 ${rec.intim} 回到 750。\n`;
  if (petTier(rec) === 'loyal') msg += '⚠ 你現在是「忠誠」，進化後會變回「親密」。\n';
  msg += '\n這個動作沒辦法還原。';
  if (!await uiConfirm(msg)) return;
  evolvePet(id);
  setTimeout(renderPetsTab, 350);
}
/* ---------------- 公會分頁（T55，js/guild.js） ---------------- */
let _guildLastDraw = null;
function guildMemberRows() {
  const rows = [];
  for (let i = 0; i < MAX_SLOTS; i++) {
    let st = null;
    if (i === currentSlot) st = state;
    else { try { st = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null'); } catch (e) { st = null; } }
    if (!st || !st.name) continue;
    rows.push({ name: st.name, job: (JOB_TREE[st.jobId] && JOB_TREE[st.jobId].name) || st.jobId, lv: st.baseLevel || 1, tax: guildTaxPct(st), me: i === currentSlot });
  }
  return rows;
}
function guildCreateUi() {
  const el = document.getElementById('guild-name-input');
  const why = guildCreate(el ? el.value : '');
  if (why) { uiAlert(why); return; }
  renderGuildTab();
}
async function guildRenameUi() {
  const g = guildData();
  const n = await uiPrompt('新的公會名（12 字內）', g ? g.name : '');
  if (n == null) return;
  const why = guildRename(n);
  if (why) uiAlert(why);
  renderGuildTab();
}
async function guildDisbandUi() {
  const g = guildData();
  if (!g || !await uiConfirm(`確定解散「${g.name}」？等級、技能、招募成員全部消失，華麗金屬不會退回。`)) return;
  if (await uiPrompt('輸入公會名確認解散', '') !== g.name) { uiAlert('公會名不符，沒有解散。'); return; }
  guildDisband();
  _guildLastDraw = null;
  renderGuildTab();
}
async function guildKickUi(job) {
  const r = guildData() && guildData().recruits[job];
  if (!r || !await uiConfirm(`把 ${r.name}（${JOB_TREE[job].name} ${r.star}★）踢出公會？星數不會保留，也沒有補償。`)) return;
  guildKick(job);
  renderGuildTab();
}
function guildLearnUi(id) {
  const why = guildLearn(id);
  if (why) uiAlert(why);
  renderGuildTab();
}
function guildRecruitUi(n) {
  const r = guildRecruit(n);
  if (r.err) { uiAlert(r.err); return; }
  _guildLastDraw = r.got;
  renderTopBar();
  renderGuildTab();
}
function guildStars(n) { return '★'.repeat(n) + '<span class="guild-star-off">' + '★'.repeat(Math.max(0, GUILD_RECRUIT_MAX_STAR - n)) + '</span>'; }
function renderGuildTab() {
  const el = document.getElementById('tab-guild');
  if (!el || !state) return;
  const g = guildData();
  if (!g) {
    const quest = guildQuestEmperium(), have = getItemQty('emperium') + (quest ? 1 : 0);
    el.innerHTML = `<h3 class="panel-title">🏰 公會</h3>
      <div class="guild-intro">用 <b>1 個華麗金屬</b>創建公會（${quest ? '支線拼回來的那一塊就能用，不會用掉背包裡的' : `巴風特、黃金蟲等魔物掉落；目前持有 ${have}`}）。<br>
        公會全帳號共用：你所有角色自動入會。成員打怪的經驗可以上繳給公會升級，升級拿公會技能點；
        也能用商城點數招募 NPC 冒險者，同職業抽到就升星，同系成員的星數給全公會加成。</div>
      <div class="guild-create"><input id="guild-name-input" maxlength="12" placeholder="公會名（12 字內）" value="${shopEsc(gvgLocal().guildName || '')}">
        <button class="btn-small${have ? ' active' : ''}" ${have ? '' : 'disabled'} onclick="guildCreateUi()">創建公會</button></div>`;
    return;
  }
  const need = guildExpNeed(g.lv);
  const maxed = g.lv >= GUILD_MAX_LV;
  const pts = guildSkillPointsLeft();
  const castles = typeof gvgMyCastles === 'function' ? gvgMyCastles().map(d => d.name) : [];
  const emblemPick = guildSkillLv('gd_gloryguild')
    ? `<div class="guild-emblems">${GUILD_EMBLEMS.map((e, i) => `<button class="${i === (g.emblem || 0) ? 'on' : ''}" onclick="guildSetEmblem(${i});renderGuildTab()">${e}</button>`).join('')}</div>` : '';
  const taxOpts = Array.from({ length: GUILD_TAX_MAX / 5 + 1 }, (_, i) => i * 5)
    .map(v => `<option value="${v}" ${guildTaxPct(state) === v ? 'selected' : ''}>${v}%</option>`).join('');
  const members = guildMemberRows().map(m => `<div class="guild-mem${m.me ? ' me' : ''}"><b>${shopEsc(m.name)}</b><span>${shopEsc(m.job)} Lv${m.lv}</span><span class="guild-tax">上繳 ${m.tax}%</span></div>`).join('');
  const recruits = guildRecruitList().sort((a, b) => b.star - a.star).map(r => {
    const line = GUILD_LINES[guildJobLine(r.job)];
    return `<div class="guild-rc"><button class="guild-kick" title="踢出公會" onclick="guildKickUi('${r.job}')">踢除</button><div class="guild-rc-star">${guildStars(r.star)}</div><b>${shopEsc(r.name)}</b><span>${shopEsc(JOB_TREE[r.job].name)}・${line ? line.name : ''}</span></div>`;
  }).join('') || '<div class="guild-none">還沒有招募成員。</div>';
  const syn = guildSynergy();
  const synRows = Object.entries(GUILD_LINES).map(([l, d]) => {
    const o = syn[l];
    return `<div class="guild-syn${o.pct ? ' on' : ''}"><span>${d.name}</span><span>${o.stars}★</span><span>${d.label} +${o.pct}%</span><span class="guild-syn-next">${o.next ? `${o.next}★ 升一階` : '最高階'}</span></div>`;
  }).join('');
  const draw = _guildLastDraw ? `<div class="guild-draw">${_guildLastDraw.map(x => {
    const jn = JOB_TREE[x.job].name;
    if (x.kind === 'new') return `<div class="guild-draw-row new">🆕 ${shopEsc(x.name)}（${shopEsc(jn)}）${guildStars(x.star)}</div>`;
    if (x.kind === 'up') return `<div class="guild-draw-row up">⬆️ ${shopEsc(x.name)}（${shopEsc(jn)}）升到 ${x.now}★${x.exp ? `，多的換 ${x.exp.toLocaleString()} 公會經驗` : ''}</div>`;
    return `<div class="guild-draw-row">${shopEsc(jn)} ${x.star}★ → ${x.exp.toLocaleString()} 公會經驗（${x.name ? '已滿星' : '成員已滿'}）</div>`;
  }).join('')}</div>` : '';
  const skills = GUILD_SKILLS.map(sk => {
    const lv = guildSkillLv(sk.id);
    const why = guildLearnReason(sk.id);
    const req = Object.entries(sk.req || {}).map(([r, n]) => `${GUILD_SKILLS.find(s => s.id === r).name} Lv${n}`).join('、');
    return `<div class="guild-sk${lv ? ' on' : ''}"><div class="guild-sk-main"><b>${sk.name}</b> <span class="guild-sk-lv">Lv ${lv}／${sk.max}</span>
      <div class="guild-sk-desc">${sk.desc(Math.max(1, lv))}${req ? `<span class="guild-sk-req">前置：${req}</span>` : ''}</div></div>
      <button class="btn-small" ${why ? `disabled title="${shopEsc(why)}"` : ''} onclick="guildLearnUi('${sk.id}')">＋</button></div>`;
  }).join('');
  el.innerHTML = `<h3 class="panel-title">🏰 公會</h3>
    <div class="guild-head"><div class="guild-emblem">${guildEmblem()}</div>
      <div class="guild-head-main"><div class="guild-name">${shopEsc(g.name)} <span>Lv ${g.lv}</span> <button class="btn-small ghost" onclick="guildRenameUi()">改名</button></div>
        <div class="guild-exp"><div class="guild-exp-fill" style="width:${maxed ? 100 : Math.min(100, g.exp / need * 100).toFixed(1)}%"></div>
          <span>${maxed ? '滿級' : `${g.exp.toLocaleString()}／${need.toLocaleString()}`}</span></div>
        <div class="guild-sub">招募成員每分鐘帶 ${guildPassivePerMin().toLocaleString()} 經驗${castles.length ? `・持有城堡：${castles.map(shopEsc).join('、')}` : ''}</div></div></div>
    ${emblemPick}
    <div class="ally-sec">成員<span class="codex-sec-hint">你所有角色都在公會裡</span></div>
    <div class="guild-tax-row">這個角色上繳經驗 <select class="ab-select ab-select-sm" onchange="setGuildTax(+this.value);renderGuildTab()">${taxOpts}</select>
      <span class="codex-sec-hint">打怪的基礎經驗照比例分給公會（官方最多 50%）</span></div>
    <div class="guild-mems">${members}</div>
    <div class="ally-sec">招募成員 ${guildRecruitList().length}／${guildRecruitCap()}<span class="codex-sec-hint">同職業再抽到就升星（最多 ★${GUILD_RECRUIT_MAX_STAR}）；滿星或滿額換公會經驗</span></div>
    <div class="guild-recruit-btns"><button class="btn-small active" onclick="guildRecruitUi(1)">招募 ×1（${GUILD_RECRUIT_COST} ${CASH_POINT_NAME}）</button>
      <button class="btn-small active" onclick="guildRecruitUi(10)">招募 ×10（${GUILD_RECRUIT_COST * 10}）</button>
      <span class="codex-sec-hint">持有 ${cashPoints().toLocaleString()}；★1／★2／★3＝${GUILD_RECRUIT_STAR_W.join('／')}%</span></div>
    ${draw}
    <div class="guild-rcs">${recruits}</div>
    <div class="ally-sec">同系加成<span class="codex-sec-hint">同系招募成員的星數加總，加成給你所有角色</span></div>
    <div class="guild-syns">${synRows}</div>
    <div class="ally-sec">公會技能<span class="codex-sec-hint">剩 ${pts} 點（每升一級 1 點）</span></div>
    <div class="guild-sks">${skills}</div>
    <div class="guild-danger"><button class="btn-small ghost" onclick="guildDisbandUi()">解散公會</button></div>`;
}
/* H5（使用者 2026-12-06）：可捕捉一覽 73 種全展開太長，加篩選；預設只看目前地圖抓得到的 */
let petListFilter = 'here';
function setPetListFilter(f) { petListFilter = f; renderPetsTab(); }
/* 寵物飾品（使用者 2026-12-13）：只換外觀 */
function petAccLine(rec) {
  const acc = typeof petAccOf === 'function' && petAccOf(rec.id);
  if (!acc || !ITEMS[acc]) return '';
  const nm = shopEsc(ITEMS[acc].name);
  const img = `<img class="pet-acc-img" src="${itemImgSrc(acc)}" alt="" onerror="this.style.display='none'">`;
  if (rec.acc) return `<div class="acv-desc pet-acc">🎀 飾品：${img}${nm}　<button class="btn-small" onclick="unequipPetAcc('${rec.id}');renderPetsTab();">卸下</button></div>`;
  const have = getItemQty(acc);
  return `<div class="acv-desc pet-acc">🎀 飾品：${img}${nm}（背包 ${have}）　<button class="btn-small${have ? ' active' : ''}" ${have ? '' : 'disabled title="背包沒有這件飾品"'} onclick="equipPetAcc('${rec.id}');renderPetsTab();">戴上</button>
    <span class="dim">只換外觀</span></div>`;
}
function renderPetsTab() {
  const el = document.getElementById('tab-pets');
  if (!el || !state) return;
  const ps = ensurePets();
  const tierLabel = t => t === 'loyal' ? '💖 忠誠' : t === 'cordial' ? '💕 親密' : '🤍 生疏';
  let html = `<h3 class="panel-title">🐾 寵物</h3>
    <div class="empty-hint">在寵物出沒的地圖使用捕捉道具。帶著的寵物每 5 分鐘自動吃 1 個飼料，親密度 750／910 解鎖兩段加成。寵物只給素質，不上場打。</div>`;
  const eggs = (state.inventory || []).filter(r => ITEMS[r.item] && isHatchableEgg(r.item) && !r.instanceId);
  if (eggs.length) {
    const hasInc = getItemQty('pet_incubator') > 0;
    html += `<div class="empty-hint">🥚 <b>孵化寵物蛋</b>${hasInc ? '' : '（需背包放一個攜帶用孵蛋器，孵化不消耗它）'}</div><div class="acv-list">`;
    eggs.forEach(r => {
      const pd = PETS_BY_ID[petIdForEgg(r.item)] || { name: r.item };
      html += `<div class="acv-row"><div class="acv-body"><div class="acv-name">${shopEsc(pd.name)} 蛋 ×${r.qty.toLocaleString()}</div></div>
        <div class="acv-side"><button class="btn-small${hasInc ? ' active' : ''}" ${hasInc ? '' : 'disabled'} onclick="useItem('${r.item}');setTimeout(renderPetsTab,350);">孵化</button></div></div>`;
    });
    html += '</div>';
  }
  if (!ps.list.length) {
    html += '<div class="empty-hint">還沒有寵物。下面是可捕捉一覽，捕捉道具在城鎮的寵物商人。</div>';
  } else {
    html += '<div class="acv-list">';
    ps.list.forEach(rec => {
      const def = PETS_BY_ID[rec.id];
      if (!def) return;
      const mdef = MONSTERS[rec.id] || {};
      const tier = petTier(rec);
      const isOn = ps.active === rec.id;
      const pc = Math.min(100, rec.intim / 1000 * 100);
      const evoName = def.evo ? (PETS_BY_ID[def.evo.to] || { name: def.evo.to }).name : '';
      const evoShort = String(evoName).replace(/（[^）]*）\s*$/, '');
      const evoTxt = def.evo
        ? `<button class="btn-small" onclick="doEvolvePet('${rec.id}')" title="進化成「${shopEsc(evoName)}」。親密度會回到 750">進化 → ${shopEsc(evoShort)}</button>` : '';
      html += `<div class="acv-row pet-row ${isOn ? 'done' : ''}">
        <div class="acv-icon">${mdef.icon || '🐾'}</div>
        <div class="acv-body">
          <div class="acv-name">${shopEsc(def.name)}${isOn ? ' <span class="acv-check">跟隨中</span>' : ''}　<span class="acv-desc">${tierLabel(tier)}</span></div>
          <div class="acv-desc">親密度 ${rec.intim} / 1000　飼料：${shopEsc((ITEMS[def.food] || { name: def.food }).name)}（背包 ${getItemQty(def.food)}）</div>
          <div class="acv-bar"><div class="acv-bar-fill" style="width:${pc}%"></div></div>
          <div class="acv-desc">${def.neutral ? `普通：${petBonusText(def, 'neutral')}　|　` : ''}親密：${petBonusText(def, 'cordial')}　|　忠誠：${petBonusText(def, 'loyal')}</div>
          ${petAccLine(rec)}
        </div>
        <div class="acv-side">
          ${isOn
            ? `<button class="btn-small" onclick="setActivePet('');setTimeout(renderPetsTab,350);">收回</button>`
            : `<button class="btn-small active" onclick="setActivePet('${rec.id}');setTimeout(renderPetsTab,350);">帶上</button>`}
          ${evoTxt}
          <button class="btn-small pet-release" onclick="petReleaseClick(this,'${rec.id}')">放生</button>
        </div>
      </div>`;
    });
    html += '</div>';
  }
  if (typeof PETS !== 'undefined') {
    const owned = new Set(ps.list.map(x => x.id));
    const mvp = (typeof MVP_MAP_DATA !== 'undefined' && MVP_MAP_DATA) || {};
    const hasSpot = id => MAPS.some(m => (m.monsters || []).some(x => x.id === id))
      || MAPS.some(m => (mvp[m.id] || []).indexOf(id) >= 0);
    let nTame = 0, nEvo = 0, nOwnedTame = 0, nOwnedEvo = 0, nReady = 0;
    PETS.forEach(def => {
      const isOwned = owned.has(def.id);
      if (def.tame) {
        nTame++; if (isOwned) nOwnedTame++;
        if (!isOwned && getItemQty(def.tame) > 0 && hasSpot(def.id)) nReady++;
      } else {
        nEvo++; if (isOwned) nOwnedEvo++;
      }
    });
    const nAll = PETS.length;
    const pcAll = nAll ? Math.round(owned.size / nAll * 100) : 0;
    html += `<h3 class="panel-title">📖 收集進度</h3>
      <div class="pet-progress">
        <div class="pet-progress-top"><b>${owned.size}</b> / ${nAll} 種　<span>${pcAll}%</span></div>
        <div class="acv-bar"><div class="acv-bar-fill" style="width:${pcAll}%"></div></div>
        <div class="pet-progress-sub">可直接捕捉 ${nOwnedTame}/${nTame}　·　只能靠進化 ${nOwnedEvo}/${nEvo}${nReady > 0 ? `　·　<b class="pet-ready">現在就抓得到 ${nReady} 隻</b>` : ''}</div>
      </div>
      <h3 class="panel-title">📖 可捕捉一覽（${nAll} 種）</h3>`;
    const normId = id => String(id || '').replace(/_+$/, '');
    const hereIds = new Set(((currentMap() || {}).monsters || []).map(x => normId(x.id)));
    const keep = {
      here: def => def.tame && hereIds.has(normId(def.id)),
      ready: def => def.tame && !owned.has(def.id) && getItemQty(def.tame) > 0,
      missing: def => !owned.has(def.id),
      all: () => true,
    };
    const fLabel = { here: '這張地圖', ready: '道具已備妥', missing: '還沒收服', all: '全部' };
    const shown = PETS.filter(keep[petListFilter] || keep.all);
    html += `<div class="pet-filter">${Object.keys(fLabel).map(k => `<button class="btn-small ${petListFilter === k ? 'active' : ''}"
      onclick="setPetListFilter('${k}')">${fLabel[k]} ${PETS.filter(keep[k]).length}</button>`).join('')}</div>`;
    if (!shown.length) html += `<div class="empty-hint">${petListFilter === 'here' ? '這張地圖沒有可捕捉的寵物，換個篩選看看。' : '沒有符合的寵物。'}</div>`;
    html += '<div class="acv-list">';
    shown.forEach(def => {
      const mdef = MONSTERS[def.id] || {};
      const normalMaps = MAPS.filter(m => !m.arena && (m.monsters || []).some(x => x.id === def.id));
      const bossMaps = MAPS.filter(m => (mvp[m.id] || []).indexOf(def.id) >= 0);
      const uniqNames = list => [...new Set(list.map(m => m.name))].slice(0, 2).join('、');   // 同名地圖（多張原野）只寫一次
      const spots = normalMaps.length
        ? uniqNames(normalMaps)
        : (bossMaps.length ? uniqNames(bossMaps) + '（要開迷你王／MVP 模式）' : '尚無已知出沒地');
      const tameQty = def.tame ? getItemQty(def.tame) : 0;
      const canGo = !owned.has(def.id) && def.tame && (normalMaps.length || bossMaps.length);
      const catchTxt = def.tame
        ? `捕捉道具：${shopEsc((ITEMS[def.tame] || { name: def.tame }).name)}（背包 ${tameQty}）　成功率 ${(def.cap / 100).toFixed(1)}%　出沒：${shopEsc(spots)}`
        : '無法直接捕捉，由前一階段進化取得';
      const goBtn = canGo
        ? `<button class="btn-small${tameQty > 0 ? ' active' : ''}" onclick="huntGotoMonsterMap('${def.id}')" title="${tameQty > 0 ? '跳到牠出沒的地圖' : '背包還沒有捕捉道具，可先找寵物商人'}">前往${tameQty > 0 ? '' : '（缺道具）'}</button>`
        : '';
      const evoLine = def.evo && PETS_BY_ID[def.evo.to]
        ? `<div class="acv-desc">可進化成 ${shopEsc(PETS_BY_ID[def.evo.to].name)}</div>` : '';
      html += `<div class="acv-row ${owned.has(def.id) ? 'done' : ''}">
        <div class="acv-icon">${mdef.icon || '🐾'}</div>
        <div class="acv-body">
          <div class="acv-name">${shopEsc(def.name)}${owned.has(def.id) ? ' <span class="acv-check">✔ 已收服</span>' : (tameQty > 0 ? ' <span class="acv-check">道具已備妥</span>' : '')}</div>
          <div class="acv-desc">${catchTxt}</div>
          <div class="acv-desc">親密：${petBonusText(def, 'cordial')}</div>
          <div class="acv-desc">忠誠：${petBonusText(def, 'loyal')}</div>
          ${evoLine}
        </div>
        <div class="acv-side">${goBtn}</div>
      </div>`;
    });
    html += '</div>';
  }
  el.innerHTML = html;
  _petsSig = petsSig();
}
function renderAttendanceCard() {
  if (typeof ATTENDANCE_REWARDS === 'undefined' || !ATTENDANCE_REWARDS.length || !state) return '';
  const day = Math.floor((gameNow() + 8 * 3600 * 1000) / 86400000);
  const at = sharedAttendance();
  const len = ATTENDANCE_REWARDS.length;
  const nextIdx = at.n % len;
  const claimedToday = at.day === day;
  const cells = ATTENDANCE_REWARDS.map((r, i) => {
    const main = (r.items || [])[0];
    const id = main ? main[0] : '';
    const got = i < nextIdx;
    const isNext = i === nextIdx;
    const itemsTxt = (r.items || []).filter(([k]) => ITEMS[k]).map(([k, n]) => `${shopEsc(ITEMS[k].name)} ×${n}`).join('<br>');
    const tag = got ? '✔ 已領' : (isNext ? (claimedToday ? '明日' : '今日') : '');
    return `<div class="att-cell ${got ? 'got' : ''} ${isNext ? 'next' : ''}"
        ${id ? `onmouseenter="showShopItemTooltip(event,'${id}')" onmouseleave="hideEquipTooltip()" onclick="showShopItemTooltip(event,'${id}')"` : ''}>
        <div class="att-day">第${i + 1}天</div>
        <img src="${id ? itemImgSrc(id) : placeholderImgSrc('item')}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
        <div class="att-name att-items">${itemsTxt}</div>
        <div class="att-pts">💎 ${r.points || 0}</div>
        <div class="att-day">${(r.zeny || 0).toLocaleString()}z</div>
        <div class="att-tag">${tag || '　'}</div>
      </div>`;
  }).join('');
  const status = claimedToday
    ? `今日已簽到。累計 <b>${at.n}</b> 天，明日上線自動領下一份。`
    : `今日還沒簽到。累計 <b>${at.n}</b> 天。掛機後自動發進背包。`;
  return `<div class="empty-hint">${status} ${len} 天一輪，不用按領取。每天都有商城點數、鋅幣和一樣道具，點格子可看道具說明。</div>
    <div class="att-grid">${cells}</div>`;
}
function openAttendanceModal() {
  const m = document.getElementById('attendance-modal');
  if (!m) return;
  renderAttendanceModal();
  m.classList.remove('hidden');
}
function closeAttendanceModal() {
  const m = document.getElementById('attendance-modal');
  if (m) m.classList.add('hidden');
}
function renderAttendanceModal() {
  const el = document.getElementById('attendance-modal-body');
  if (!el || !state) return;
  el.innerHTML = renderAttendanceCard();
  _attendanceSig = attendanceSig();
}
function renderAttendanceTab() {
  renderAttendanceModal();
}
/* 商城（cash_shop.js）：分類列出，點格子看說明，按鈕買 1 個／10 個 */
function openCashShopModal() {
  const m = document.getElementById('cash-shop-modal');
  if (!m) return;
  renderCashShopModal();
  m.classList.remove('hidden');
}
function closeCashShopModal() {
  const m = document.getElementById('cash-shop-modal');
  boxPeek = null;
  if (m) m.classList.add('hidden');
}
function cashShopBuy(id, n) {
  runWithNotice('💎 商城', () => buyCashItem(id, n));
  renderCashShopModal();
  renderTopBar();
}
function shardShopBuy(id, n) {
  runWithNotice('🧩 碎片兌換', () => buyShardItem(id, n));
  renderCashShopModal();
  renderTopBar();
}
function mvpShopBuy(id, n) {
  runWithNotice('🏅 MVP 點數商店', () => buyMvpItem(id, n));
  renderCashShopModal();
  renderTopBar();
}
// 商城與 MVP 點數商店共用的格子列表
function shopGridHtml(shop, pts, icon, buyFn) {
  return shop.map(c => {
    const cells = c.items.filter(([id]) => ITEMS[id]).map(([id, p]) => {
      const nm = ITEMS[id].name;
      const have = getItemQty(id);
      return `<div class="att-cell cash-cell ${pts < p ? 'poor' : ''}">
        <div onmouseenter="showShopItemTooltip(event,'${id}')" onmouseleave="hideEquipTooltip()" onclick="showShopItemTooltip(event,'${id}')">
          <img src="${itemImgSrc(id)}" alt="${shopEsc(nm)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
          <div class="att-name">${shopEsc(nm)}</div>
          <div class="att-day">持有 ${have}</div>
        </div>
        <div class="att-tag">${icon} ${p}</div>
        <div class="cash-btns">
          <button class="btn-small" ${pts < p ? 'disabled' : ''} onclick="${buyFn}('${id}',1)">買 1</button>
          <button class="btn-small ghost" ${pts < p * 10 ? 'disabled' : ''} onclick="${buyFn}('${id}',10)">×10</button>
        </div>
        ${boxPeekable(id) ? `<button class="btn-small ghost cash-peek" onclick="openBoxPeek('${id}')">🔍 內容</button>` : ''}
      </div>`;
    }).join('');
    return `<h4 class="cash-cat">${shopEsc(c.cat)}</h4><div class="att-grid">${cells}</div>`;
  }).join('');
}
/* 轉蛋內容查詢（使用者 2027-01-01）：商城裡看得到、搜得到每種轉蛋開出什麼與機率。
   開著時蓋掉商城內容；打字只重畫清單，輸入框不會失焦 */
let boxPeek = null;   // { id, q, sub }
const PEEK_MAX = 100;
const boxPeekable = id => !!(ITEMS[id] && ITEMS[id].boxOpen) && boxOdds(ITEMS[id].boxOpen).length > 1;
function openBoxPeek(id) { boxPeek = { id, q: '', sub: 'all' }; renderCashShopModal(); }
function closeBoxPeek() { boxPeek = null; renderCashShopModal(); }
function setBoxPeekSub(s) { boxPeek.sub = s; renderCashShopModal(); }
function setBoxPeekQ(v) { boxPeek.q = v; renderBoxPeekList(); }
function switchBoxPeek(id) { boxPeek = { id, q: boxPeek.q, sub: 'all' }; renderCashShopModal(); }
/* 部位名稱：頭飾再分頭上／頭中／頭下 */
function peekSlotLabel(id) {
  const d = ITEMS[id];
  if (d.armorType === 'headgear') return { t: '頭上', m: '頭中', b: '頭下' }[headgearPos(d)[0]] || '頭飾';
  return d.type === 'weapon' ? '武器' : invSubLabel(invCategoryOf(id), invSubOf(id));
}
const peekHit = (id, q) => (ITEMS[id].name || '').toLowerCase().includes(q);
const peekPct = p => `${(p * 100).toFixed(p < 0.001 ? 3 : 2)}%`;
function boxPeekHtml() {
  const odds = boxOdds(ITEMS[boxPeek.id].boxOpen), n = {};
  odds.forEach(o => { const k = peekSlotLabel(o.id); n[k] = (n[k] || 0) + 1; });
  const subs = Object.keys(n);
  const chip = (k, label, c) => `<button class="btn-chip ${boxPeek.sub === k ? 'active' : ''}" onclick="setBoxPeekSub('${shopEsc(k)}')">${shopEsc(label)} ${c}</button>`;
  return `<div class="peek-head"><button class="btn-small" onclick="closeBoxPeek()">← 返回</button><b>${shopEsc(ITEMS[boxPeek.id].name)}</b><span>共 ${odds.length} 種</span></div>
    <input id="peek-q" class="peek-q" type="search" placeholder="搜尋名稱" value="${shopEsc(boxPeek.q)}" oninput="setBoxPeekQ(this.value)">
    ${subs.length > 1 ? `<div class="inv-subs cash-subs">${chip('all', '全部', odds.length)}${subs.map(k => chip(k, k, n[k])).join('')}</div>` : ''}
    <div class="cash-pane" id="peek-list"></div>`;
}
function renderBoxPeekList() {
  const el = document.getElementById('peek-list');
  if (!el || !boxPeek) return;
  const q = boxPeek.q.trim().toLowerCase();
  const rows = boxOdds(ITEMS[boxPeek.id].boxOpen).filter(o => (boxPeek.sub === 'all' || peekSlotLabel(o.id) === boxPeek.sub) && (!q || peekHit(o.id, q)));
  // 搜尋時順便指出其他轉蛋也有符合的，不用一種一種點開找
  const others = !q ? [] : CASH_SHOP.flatMap(c => c.items.map(([id]) => id)).filter(id => id !== boxPeek.id && boxPeekable(id))
    .map(id => [id, boxOdds(ITEMS[id].boxOpen).filter(o => peekHit(o.id, q)).length]).filter(x => x[1]);
  el.innerHTML = (others.length ? `<div class="peek-other">其他也有：${others.map(([id, c]) => `<button class="btn-chip" onclick="switchBoxPeek('${id}')">${shopEsc(ITEMS[id].name)} ${c}</button>`).join('')}</div>` : '')
    + (rows.slice(0, PEEK_MAX).map(({ id, p }) => `<div class="wh-row" onclick="showItemInfo(event,'${id}')">
      <img src="${itemImgSrc(id)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <span class="wh-row-name">${shopEsc(ITEMS[id].name)}${ITEMS[id].reqLevel ? ` <small>Lv.${ITEMS[id].reqLevel}</small>` : ''}</span><span class="wh-row-qty">${peekPct(p)}</span></div>`).join('')
      || '<div class="empty-hint">這裡沒有符合的</div>')
    + (rows.length > PEEK_MAX ? `<div class="empty-hint">還有 ${rows.length - PEEK_MAX} 種，請用搜尋或部位縮小範圍</div>` : '');
}
/* 商城分頁（使用者 2026-11-18）：上排大項（商城／碎片兌換／MVP 點數），下排子分類，一次只列一類 */
let cashTab = 'cash';
let cashSub = {};   // 各大項目前選的子分類
function setCashTab(t) { cashTab = t; renderCashShopModal(); }
function setCashSub(c) { cashSub[cashTab] = c; renderCashShopModal(); }
function cashShopTabs() {
  const tabs = [];
  if (typeof CASH_SHOP !== 'undefined') tabs.push({ key: 'cash', icon: '💎', name: '商城', shop: CASH_SHOP, pts: cashPoints(), buy: 'cashShopBuy',
    hint: `持有 <b>💎 ${cashPoints().toLocaleString()}</b> ${CASH_POINT_NAME}。主線任務每一步、每日簽到、每日／每週任務、道館代幣都會給點數；掛機每打倒 ${KILL_POINT_EVERY.toLocaleString()} 隻給 ${KILL_POINT_EACH} 點，今天 ${killPointsToday()}／${KILL_POINT_DAILY_CAP}。點圖示看道具說明。` });
  if (typeof SHARD_SHOP !== 'undefined') {
    const n = getItemQty(GACHA_SHARD);
    tabs.push({ key: 'shard', icon: '🧩', name: '碎片兌換', shop: SHARD_SHOP, pts: n, buy: 'shardShopBuy',
      hint: `持有 <b>🧩 ${n.toLocaleString()}</b> 片${ITEMS[GACHA_SHARD].name}。打倒魔物偶爾掉落（掛機、離線都算），MVP 1%；商城的轉蛋全部都能換，一般 ${GACHA_SHARD_COST} 片、三轉裝備和影子 ${shardCost('gacha_third')} 片。` });
  }
  if (typeof MVP_SHOP !== 'undefined') tabs.push({ key: 'mvp', icon: '🏅', name: 'MVP 點數', shop: MVP_SHOP, pts: mvpPoints(), buy: 'mvpShopBuy',
    hint: `持有 <b>🏅 ${mvpPoints().toLocaleString()}</b> ${MVP_POINT_NAME}。打倒 MVP 得 1 點，全帳號每天合計最多 ${MVP_POINT_DAILY_CAP} 點（今天已得 ${mvpPointsToday()}）。` });
  return tabs;
}
function renderCashShopModal() {
  const el = document.getElementById('cash-shop-modal-body');
  if (!el || !state) return;
  if (boxPeek) { el.dataset.view = 'peek'; el.innerHTML = boxPeekHtml(); renderBoxPeekList(); return; }
  const tabs = cashShopTabs();
  if (!tabs.length) return;
  const tab = tabs.find(t => t.key === cashTab) || tabs[0];
  cashTab = tab.key;
  const cats = tab.shop.map(c => c.cat);
  const sub = cats.includes(cashSub[tab.key]) ? cashSub[tab.key] : cats[0];
  const pane = el.querySelector('.cash-pane');
  const keepTop = pane && el.dataset.view === tab.key + '|' + sub ? pane.scrollTop : 0;   // 買東西重畫時捲動位置不跳
  el.dataset.view = tab.key + '|' + sub;
  el.innerHTML = `<div class="cash-tabs">${tabs.map(t =>
      `<button class="cash-tab ${t.key === tab.key ? 'active' : ''}" onclick="setCashTab('${t.key}')">${t.icon} ${t.name}<small>${t.pts.toLocaleString()}</small></button>`).join('')}</div>
    ${cats.length > 1 ? `<div class="inv-subs cash-subs">${cats.map(c =>
      `<button class="btn-chip ${c === sub ? 'active' : ''}" onclick="setCashSub('${shopEsc(c)}')">${shopEsc(c)}</button>`).join('')}</div>` : ''}
    <div class="cash-pane"><div class="empty-hint">${tab.hint}</div>
      ${shopGridHtml(tab.shop.filter(c => c.cat === sub), tab.pts, tab.icon, tab.buy).replace(/<h4 class="cash-cat">[^<]*<\/h4>/, '')}</div>`;
  const np = el.querySelector('.cash-pane');
  if (np) np.scrollTop = keepTop;
}
/* 各子分頁有幾個獎勵還沒領（子分頁數字與「📜 任務」分頁紅點共用） */
function questReadyCounts() {
  const hb = state.huntBoard;
  const st = typeof mainQuestStep === 'function' ? mainQuestStep() : null;
  return {
    daily: typeof periodQuestClaimable === 'function' ? periodQuestClaimable() : 0,
    hunt: ((hb && hb.q) || []).filter(e => { const p = huntProgress(e) || []; return p.length && p.every(x => x.have >= x.need); }).length,
    tutorial: (ireneWaits() ? 1 : 0) + mateActsReady().length + (st && (mainQuestDone(st) || mainQuestPartDone()) ? 1 : 0) + sideQuestSteps().filter(sqTalkReady).length,
  };
}
function syncQuestTabDot() {
  const btn = document.querySelector('.tab-btn[data-tab="quests"]');
  if (!btn) return;
  const r = questReadyCounts();
  btn.classList.toggle('has-claim', r.daily + r.hunt + r.tutorial > 0);
}
let questSub = 'daily';
function setQuestSub(k) { questSub = k; renderQuestsTab(); }
function renderQuestsTab() {
  const el = document.getElementById('tab-quests');
  if (!el || !state) return;
  const hb = ensureHuntBoard();
  /* 任務分頁拆成子分頁（使用者 2026-11-20）：主線任務（2026-12-19 加第四章後改名）／每日・每週／討伐佈告欄／成就（原支線） */
  const ready = questReadyCounts();
  const subs = [['daily', '📅 每日・每週', ready.daily],
    ['hunt', '📜 討伐', ready.hunt],
    ['tutorial', '📖 主線・支線', ready.tutorial],
    ['achv', '🏆 成就', 0]];
  if (!subs.some(x => x[0] === questSub)) questSub = 'daily';
  const subBar = `<div class="inv-subs quest-subs">${subs.map(([k, label, n]) =>
    `<button class="btn-chip ${k === questSub ? 'active' : ''}" onclick="setQuestSub('${k}')">${label}${n ? ` <span class="quest-sub-n">${n}</span>` : ''}</button>`).join('')}</div>`;
  if (questSub !== 'hunt') {
    el.innerHTML = subBar + (questSub === 'daily' ? periodQuestHtml() : questSub === 'tutorial' ? mainQuestHtml() : sideQuestHtml());
    _huntSig = huntTabSig();
    return;
  }
  let html = subBar + `<h3 class="panel-title">📜 討伐佈告欄</h3>
    <div class="empty-hint">接下之後，擊殺目標會自動計數。完成後回來領。不想做可以放棄換一張。</div>`;
  if (!hb.q.length) html += '<div class="empty-hint">佈告欄是空的，稍等幾秒會貼上新的。</div>';
  html += '<div class="acv-list">';
  hb.q.forEach((entry, i) => {
    const q = huntQuestById(entry.id);
    if (!q) return;
    const prog = huntProgress(entry) || [];
    const doneAll = prog.length && prog.every(p => p.have >= p.need);
    const r = huntQuestReward(q);
    const rows = prog.map(p => {
      const d = MONSTERS[p.mon] || {};
      const pc = Math.min(100, p.have / p.need * 100);
      const go = p.have >= p.need ? '' : `<button class="btn-small" onclick="huntGotoMonsterMap('${p.mon}')">前往</button>`;
      return `<div class="acv-desc">${d.icon || '👾'} ${shopEsc(d.name || p.mon)}　${p.have} / ${p.need} ${go}</div>
        <div class="acv-bar"><div class="acv-bar-fill" style="width:${pc}%"></div></div>`;
    }).join('');
    html += `<div class="acv-row ${doneAll ? 'done ready' : ''}">
      <div class="acv-icon">📜</div>
      <div class="acv-body">
        <div class="acv-name">${shopEsc(q.n)}${doneAll ? ' <span class="acv-check">✔</span>' : ''}　<span class="acv-desc">建議 Lv.${q.lv}</span></div>
        ${rows}
        <div class="acv-desc">獎勵：EXP ${r.exp.toLocaleString()}　JOB ${r.jexp.toLocaleString()}　${r.zeny.toLocaleString()} 鋅幣</div>
      </div>
      <div class="acv-side">
        ${doneAll
          ? `<button class="btn-small active" onclick="huntClaim(${i});renderQuestsTab();renderTopBar();">領取獎勵</button><button class="btn-small" onclick="huntClaimRepeat(${i});renderQuestsTab();renderTopBar();">領取並再刷</button>`
          : `<button class="btn-small" onclick="huntAbandon(${i});renderQuestsTab();">放棄</button>`}
      </div>
    </div>`;
  });
  html += '</div>';
  const pool = huntEligiblePool(true).slice().sort((a, b) => a.lv - b.lv);
  const full = hb.q.length >= HUNT_BOARD_SLOTS;
  const BAND = 10;
  const bandOf = lv => Math.floor(lv / BAND) * BAND;
  const bandCount = {};
  pool.forEach(q2 => { const b = bandOf(q2.lv); bandCount[b] = (bandCount[b] || 0) + 1; });
  const bands = Object.keys(bandCount).map(Number).sort((a, b) => a - b);
  const myBand = bandOf(state.baseLevel || 1);
  let band = huntBand;
  if (band === null || (band !== 'all' && !bandCount[band])) {
    if (bandCount[myBand]) band = myBand;
    else if (bands.length) band = bands.reduce((best, b) => Math.abs(b - myBand) < Math.abs(best - myBand) ? b : best, bands[0]);
    else band = 'all';
  }
  const shown = band === 'all' ? pool : pool.filter(q2 => bandOf(q2.lv) === band);
  const bandLabel = b => `Lv.${b || 1}～${b + BAND - 1}`;
  html += `<div class="acv-row">
    <div class="acv-icon">📋</div>
    <div class="acv-body">
      <div class="acv-name">自選討伐令</div>
      <div class="acv-desc">放棄後 30 秒內不會自動補單。</div>
      <div class="hunt-pick-row">
        <select class="ab-select" onchange="setHuntBand(this.value === 'all' ? 'all' : +this.value)">
          <option value="all" ${band === 'all' ? 'selected' : ''}>全部等級（${pool.length}）</option>
          ${bands.map(b => `<option value="${b}" ${band === b ? 'selected' : ''}>${bandLabel(b)}（${bandCount[b]}）${b === myBand ? '　目前' : ''}</option>`).join('')}
        </select>
        <select id="hunt-pick-sel" class="ab-select">
          ${shown.map(q2 => `<option value="${q2.id}">Lv.${q2.lv}　${shopEsc(q2.n)}</option>`).join('')}
        </select>
        <button class="btn-small" ${full || !shown.length ? 'disabled' : ''} onclick="huntPick(+document.getElementById('hunt-pick-sel').value);renderQuestsTab();">接取</button>
      </div>
      ${full ? '<div class="empty-hint">佈告欄已滿，先放棄一張才能自選。</div>' : ''}
    </div>
  </div>`;
  el.innerHTML = html;
  _huntSig = huntTabSig();
}

/* ---------------- T27 城鎮分區：戰場上的 NPC 與招牌 ---------------- */
/* NPC 外觀：images/npc/<spr>.png（底邊＝腳底），照怪物同一個倍率放大 */
function townNpcImgLoad(img) {
  img.style.width = Math.round(img.naturalWidth * MOB_PX_SCALE) + 'px';
  img.style.height = Math.round(img.naturalHeight * MOB_PX_SCALE) + 'px';
}
function syncTownNpcs(scene, at) {
  let layer = document.getElementById('bf-npcs');
  const L = (typeof townLayout === 'function' && isInTown()) ? townLayout() : null;
  if (!L) {
    if (layer) layer.remove();
    const nav = document.getElementById('bf-town-nav');
    if (nav) nav.remove();
    return;
  }
  if (!layer || layer._map !== state.mapId || layer._rev !== L.rev) {
    if (layer) layer.remove();
    layer = document.createElement('div');
    layer.id = 'bf-npcs';
    layer._map = state.mapId;
    layer._rev = L.rev;   // 沉船客艙：人被救起來就換一批
    layer.innerHTML = L.npcs.map(n => `<div class="bf-npc${n.down ? ' down' : ''}" data-npc="${n.id}" onclick="walkToTownNpc('${n.id}')" title="${shopEsc(n.name)}">`
        + `${n.bubble ? `<span class="bf-npc-bubble">${shopEsc(n.bubble)}</span>` : ''}<img src="images/npc/${n.spr}.png" alt="" onload="townNpcImgLoad(this)"><em>${shopEsc(n.name)}</em></div>`).join('');
    scene.appendChild(layer);
  }
  const wx = state.worldX || 0, wy = state.worldY || 0;
  const place = (el, x, y) => {
    const dx = x - wx, dy = y - wy;
    const pt = at(Math.hypot(dx, dy), Math.atan2(dy, dx));
    el.style.display = pt.off ? 'none' : '';
    el.style.left = pt.x + '%';
    el.style.top = pt.y + '%';
  };
  const keeper = L.npcs.find(n => n.id === 'stallkeeper');
  if (keeper) keeper.y = HUB_STALL_Y - hubStallGap();   // 市集管理員跟上排攤位對齊
  layer.querySelectorAll('.bf-npc').forEach(el => {
    const n = L.npcs.find(x => x.id === el.dataset.npc);
    if (!n) return;
    place(el, n.x, n.y);
    el.classList.toggle('target', state.townTarget === n.id);
  });
  if (L.noNav) {   // 沉船客艙：前一個角色在主城留下的區域按鈕要清掉（使用者 2026-12-25）
    const nav = document.getElementById('bf-town-nav');
    if (nav) nav.remove();
    return;
  }
  syncFakeVendors(layer, place);
  syncStallSpots(layer, place);
  syncTownNav(scene, L);
}
/* 露天市集的空位：點了直接用這個號碼開攤（有人擺的號碼寫在招牌上） */
function syncStallSpots(layer, place) {
  const grid = isHubTown() && typeof hubStallGrid === 'function' ? hubStallGrid().filter(g => !g.stall) : [];
  const key = grid.map(g => g.no).join();
  let box = layer.querySelector('.bf-stall-spots');
  if (!box) { box = document.createElement('div'); box.className = 'bf-stall-spots'; layer.prepend(box); }
  if (box._key !== key) {
    box._key = key;
    box.innerHTML = grid.map(g => `<div class="bf-stall-spot" onclick="openMyStall(${g.no})"><b>${g.no} 號</b>空位</div>`).join('');
  }
  grid.forEach((g, i) => place(box.children[i], g.x, g.y));
}
/* 主城攤位：露天市集的玩家攤位、T63 交易區的假人攤位。紙娃娃＋頭上招牌（錢袋＝賣、收購圖示＝收）。每 2 小時換一批 */
function syncFakeVendors(layer, place) {
  const list = !isHubTown() ? [] : (typeof fakeHubNpcs === 'function' ? fakeHubNpcs() : []).concat(typeof hubStallNpcs === 'function' ? hubStallNpcs() : []);
  let box = layer.querySelector('.bf-fakes');
  let signs = layer.querySelector('.bf-vend-signs');
  const key = list.map(n => n.id + n.name + (n.fake.title || '')).join('|');
  if (!box || box._key !== key) {
    if (box) box.remove();
    if (signs) signs.remove();
    box = document.createElement('div');
    box.className = 'bf-fakes';
    box._key = key;
    box.innerHTML = list.map(n => `<div class="bf-npc bf-fake${n.role === 'stall' ? ' stall' : ''}" data-fake="${n.id}" onclick="openFakeVendor('${n.id}')" title="${shopEsc(n.name)}">
        <div class="bf-fake-body" style="height:${ALLY_CHAR_H}px"><canvas></canvas></div><em>${shopEsc(n.name)}</em></div>`).join('');
    layer.appendChild(box);
    // RO 的招牌不會被角色擋住：獨立一層疊在所有角色上面
    signs = document.createElement('div');
    signs.className = 'bf-vend-signs';
    signs.innerHTML = list.map(n => {
      const v = n.fake;
      const icon = v.kind === 'sell' ? 'shop' : 'buyingshop';
      return `<div class="bf-vend-sign ${v.kind}${n.role === 'stall' ? ' stall' : ''}" data-fake="${n.id}" style="--lift:${ALLY_CHAR_H + 4}px" onclick="openFakeVendor('${n.id}')"><img src="images/ui/vending/${icon}.png" alt="">${v.no ? `<b>${v.no}</b>` : ''}<span>${shopEsc(fakeShopLabel(v))}</span></div>`;
    }).join('');
    layer.appendChild(signs);
    box.querySelectorAll('.bf-fake').forEach(el => {
      const n = list.find(x => x.id === el.dataset.fake);
      el._look = n && n.fake.look;
    });
  }
  box.querySelectorAll('.bf-fake').forEach(el => {
    const n = list.find(x => x.id === el.dataset.fake);
    if (!n) return;
    place(el, n.x, n.y);
    el.classList.toggle('target', state.townTarget === n.id || fakeVendorSel === n.id);
    const cv = el.querySelector('canvas');
    if (cv && !cv._done) drawFakeDoll(cv, el._look, 'idle', 0, false);
    if (cv && el._look && el._look.cart) cartAttach(cv, el._look.cart, { dir: 'SE', right: false }, false, 0, 0);   // 攤位旁邊的手推車
  });
  signs.querySelectorAll('.bf-vend-sign').forEach(el => {
    const n = list.find(x => x.id === el.dataset.fake);
    if (n) { place(el, n.x, n.y); el.classList.toggle('target', state.townTarget === n.id || fakeVendorSel === n.id); }
  });
}
/* 假人的紙娃娃：畫一格；圖層還沒載完下次再畫。parts 拿不到（沒有這個職業的圖）就整個藏起來 */
function drawFakeDoll(cv, look, act, frame, flip) {
  if (!cv._parts) {
    cv._parts = typeof paperdollPartsFor === 'function' && look ? paperdollPartsFor(look) : null;
    if (!cv._parts) { cv.style.display = 'none'; cv._done = true; return; }
    layoutPaperdoll(cv, cv._parts, ALLY_CHAR_H, 0);
  }
  const parts = cv._parts;
  if (!paperdollFrameCount(parts[0], act)) act = 'idle';
  const n = paperdollFrameCount(parts[0], act) || 1;
  frame %= n;
  if (cv._plAct === act && cv._plFrame === frame && cv._flip === flip) return;
  refitPaperdoll(cv, parts);
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, cv.width, cv.height);
  const res = drawPaperdollFrame(ctx, parts, act, frame, cv._ox || 0, cv._oy || 0);
  if (res && res.ready) { cv._plAct = act; cv._plFrame = frame; cv._flip = flip; if (act === 'idle') cv._done = true; }
  applyPaperTransform(cv, flip);
}
/* 主城真人假人（使用者 2026-12-17）：最近進過世界頻道的玩家（js/fake_players.js hubPlayers），
   在主城中央一帶隨機走走停停、偶爾坐下（行動：js/fake_players.js hubWalkerStep）。純畫面，名字用另一個顏色跟系統假人分開 */
let _hubWalkers = null;   // { key, items }
const _hubMe = { x: 0, y: 0, sit: false };   // 玩家自己：坐下時別人也會來旁邊坐
// 坐下圖用到才下載：第一次問就開始載，載好之前先不坐
function hubCanSit(w) {
  const cv = w.el.querySelector('canvas');
  const act = cv._parts && faceActFor(cv._parts, 'sit', 'S');
  if (!act) return false;
  if (!w.sitCv) { w.sitCv = document.createElement('canvas'); w.sitCv.width = w.sitCv.height = 1; }
  const res = drawPaperdollFrame(w.sitCv.getContext('2d'), cv._parts, act, 0, 0, 0);   // 圖片也先載好，坐下那一刻才不會空白
  return !!(res && res.ready);
}
/* 前後遮擋（使用者 2026-12-27）：站在下面的擋住上面的。鏡像之間照 y 排；
   自己的角色和 NPC 在別的圖層，鏡像分成「在他們後面」（back）和「在他們前面」（front）兩層，靠近時照 y 決定待在哪層 */
function hubDepthLayer(scene, id) {
  let el = document.getElementById(id);
  if (!el || el.parentNode !== scene) {
    if (el) el.remove();
    el = document.createElement('div');
    el.id = id;
    scene.appendChild(el);
  }
  return el;
}
function hubDepthZ(y) { return String(1000 + Math.round(y * 20)); }
function hubDepthSort(scene, items) {
  const { w: W, h: H } = bfClient(scene), z = bfZoomLevel().z;
  const nearX = 60 * z / (W * BF_CELL_X / 100), nearY = ALLY_CHAR_H * z / (H * BF_CELL_Y / 100);   // 一個人在畫面上占幾格
  const hit = (a, b) => Math.abs(a.x - b.x) < nearX && Math.abs(a.y - b.y) < nearY;
  const front = hubDepthLayer(scene, 'bf-hub-front'), back = hubDepthLayer(scene, 'bf-hub-back');
  const npcs = townNpcList(), behind = [];
  items.slice().sort((a, b) => b.y - a.y).forEach(w => {   // 從最下面的人開始排：擋在他前面的人已經決定好了
    let by = hit(w, _hubMe) ? _hubMe : null;   // 先看自己的角色，再看最近的 NPC
    if (!by) npcs.forEach(n => { if (hit(w, n) && (!by || Math.abs(n.y - w.y) < Math.abs(by.y - w.y))) by = n; });
    const isBack = by ? by.y > w.y : behind.some(o => hit(w, o));
    if (isBack) behind.push(w);
    const layer = isBack ? back : front;
    [w.petEl, w.el].forEach(el => { if (el && el.parentNode !== layer) layer.appendChild(el); });
    w.el.style.zIndex = hubDepthZ(w.y);
    if (w.petEl) w.petEl.style.zIndex = hubDepthZ(w.pet.y);
  });
}
function syncHubPlayers(scene, at) {
  const on = typeof isHubTown === 'function' && isHubTown() && typeof hubPlayers === 'function';
  const list = on ? hubPlayers() : [];
  const key = list.map(p => p.name + (p.title || '')).join('|');
  if (!on || !_hubWalkers || _hubWalkers.key !== key || !_hubWalkers.items.every(w => w.el.isConnected)) {
    const old = _hubWalkers ? _hubWalkers.items : [];
    // 名單更新時還在的人照舊，只增減有變的。名字會重複（沒取名的都叫無名冒險者），所以每個只能配一次，沒配到的都要移除
    const left = old.filter(w => w.el.isConnected);
    const take = f => { const i = left.findIndex(f); return i < 0 ? null : left.splice(i, 1)[0]; };
    const sameLook = list.map(p => { const k = JSON.stringify(p.look); return take(w => w.name === p.name && JSON.stringify(w.look) === k); });   // 同名的先照外觀認
    const had = list.map((p, i) => sameLook[i] || take(w => w.name === p.name));
    old.forEach(w => { if (!had.includes(w)) { w.el.remove(); if (w.petEl) w.petEl.remove(); } });
    _hubWalkers = null;
    if (!on || !list.length) return;
    _hubWalkers = { key, items: list.map((p, i) => {
      const w = had[i];
      if (w && w.title !== p.title) {   // 換了稱號：只改名字後面
        w.title = p.title;
        w.el.querySelectorAll('.ttl').forEach(x => x.remove());
        w.el.querySelector('em').insertAdjacentHTML('beforeend', titleTag(p.title));
      }
      if (w) return w;
      const el = document.createElement('div');
      el.className = 'bf-passer bf-hubp';
      el.innerHTML = `<div class="bf-fake-body" style="height:${ALLY_CHAR_H}px"><canvas></canvas></div><em><span>${shopEsc(p.name)}</span>${titleTag(p.title)}</em>`;
      scene.appendChild(el);
      return Object.assign(hubWalkerNew(p), { el, t: performance.now() });
    }) };
    // 同名的加編號（使用者 2026-12-27）：編號跟著人走，名單更新也不換號
    const items = _hubWalkers.items;
    items.forEach(w => {
      const same = items.filter(x => x.name === w.name);
      if (w.no || same.length < 2) return;
      let no = 1;
      while (same.some(x => x.no === no)) no++;
      w.no = no;
      w.el.querySelector('em > span').textContent = `${w.name} ${no}`;
    });
  }
  const now = performance.now();
  _hubMe.x = state.worldX || 0; _hubMe.y = state.worldY || 0; _hubMe.sit = !!state.sitting;
  _hubWalkers.items.forEach(w => {
    const dt = Math.min(0.1, (now - w.t) / 1000);
    w.t = now;
    hubWalkerStep(w, dt, _hubWalkers.items, _hubMe, dir8Of, hubCanSit);
    const walking = w.mode === 'walk';
    const ddx = w.x - (state.worldX || 0), ddy = w.y - (state.worldY || 0);
    const pt = at(Math.hypot(ddx, ddy), Math.atan2(ddy, ddx));
    w.el.style.display = pt.off ? 'none' : '';
    w.el.style.left = pt.x + '%';
    w.el.style.top = pt.y + '%';
    const cv = w.el.querySelector('canvas');
    const act = (cv._parts && faceActFor(cv._parts, walking ? 'walk' : w.mode === 'sit' ? 'sit' : 'idle', w.face.dir)) || (walking ? 'walk_s' : 'idle');
    const n = cv._parts ? (paperdollFrameCount(cv._parts[0], act) || paperdollFrameCount(cv._parts[0], 'idle') || 1) : 1;
    drawFakeDoll(cv, w.look, act, walking ? Math.floor(now / 75) % n : 0, facingFlip(act, w.face.right));
    if (w.look && w.look.cart) cartAttach(cv, w.look.cart, w.face, walking, now, 0);
    syncHubPet(scene, at, w, dt, now);
  });
  hubDepthSort(scene, _hubWalkers.items);
}
/* 主城真人的寵物（使用者 2026-12-23）：跟在主人身後，主人走遠了才跟上。
   只認寵物表裡有的圖編號（資料是別人傳上來的）；動畫圖集還沒載入就先不畫 */
const HUB_PET_BACK = 1.1;   // 離主人幾格
const HUB_PET_STOP_MS = 300, HUB_PET_WALK_SLOW = 1.6;   // 主城走得慢，走路動畫也放慢
let _petImgIds = null;
function hubPetAnimKey(look) {
  if (!look || !look.pet || !MOB_ANIM) return '';
  if (!_petImgIds) _petImgIds = new Set(Object.keys(PETS_BY_ID).map(id => MONSTERS[id] && MONSTERS[id].imgId).filter(Boolean));
  if (!_petImgIds.has(look.pet)) return '';
  return look.petAcc && MOB_ANIM[look.pet + '_acc'] ? look.pet + '_acc' : MOB_ANIM[look.pet] ? String(look.pet) : '';
}
function syncHubPet(scene, at, w, dt, now) {
  const key = hubPetAnimKey(w.look);
  const d = key && MOB_ANIM[key];
  if (!d || !d.actions) return;
  if (!w.petEl) {
    mobAnimEnsureRows(d);
    const el = document.createElement('div');
    el.className = 'bf-pet bf-hub-pet';
    el.innerHTML = '<div class="bf-pet-img"></div>';
    w.el.parentNode.insertBefore(el, w.el);   // 排在主人後面
    w.petEl = el;
    w.pet = { x: w.x - w.dir * HUB_PET_BACK, y: w.y + 0.2, right: w.dir > 0, act: '', t0: now };
  }
  const p = w.pet, dx = w.x - p.x, dy = w.y + 0.2 - p.y, gap = Math.hypot(dx, dy);
  const back = HUB_PET_BACK + (w.look.cart ? 0.9 : 0);   // 有手推車就跟在車後面
  const moving = gap > back + 0.05;
  if (moving) {
    const s = Math.min(gap - back, PASSER_WALK_CPS * 1.15 * dt);
    p.x += dx / gap * s; p.y += dy / gap * s;
    if (Math.abs(dx) > 0.05) p.right = dx > 0;
  }
  // 追上主人的那幾格不算停：停滿 HUB_PET_STOP_MS 才換回站立，否則走、站來回切會抖
  if (moving) p.movedAt = now;
  const act = now - (p.movedAt || -1e9) < HUB_PET_STOP_MS && d.actions.walk ? 'walk' : mobLoopAct(d);
  if (act !== p.act) { p.act = act; p.t0 = now; }
  const ddx = p.x - (state.worldX || 0), ddy = p.y - (state.worldY || 0);
  const pt = at(Math.hypot(ddx, ddy), Math.atan2(ddy, ddx));
  const el = w.petEl;
  el.style.display = pt.off ? 'none' : '';
  if (pt.off) return;
  const { k, w: fw } = petDrawFrame(el, d, key, act, (now - p.t0) / (act === 'walk' ? HUB_PET_WALK_SLOW : 1));
  const ax = d.anchor[0] * k, ay = d.anchor[1] * k, left = p.right ? fw - ax : ax;
  el.firstChild.style.transform = p.right ? 'scaleX(-1)' : '';   // 圖集朝左，往右就翻面
  el.style.left = pt.x + '%';
  el.style.top = pt.y + '%';
  el.style.transformOrigin = `${left.toFixed(1)}px ${ay.toFixed(1)}px`;   // 腳底不動，照鏡頭縮放
  el.style.margin = `${(-ay).toFixed(1)}px 0 0 ${(-left).toFixed(1)}px`;
}
/* T63 野外路過的假人（純畫面效果，不碰 state）：
   野外每隔一陣子從畫面一側走進來、走到另一側離開；約 4 成會在半路停下來打一隻自己的怪（那張圖的怪），
   打幾下怪淡出再繼續走。座標用世界格（跟城鎮 NPC 同一套），玩家走動時跟著場景捲動。一次最多 1 位。 */
const PASSER_WALK_CPS = 1.6;     // 每秒走幾格
let _passer = null, _passerNext = 0;
function syncPassers(scene, at) {
  const now = performance.now();
  const map = currentMap();
  const field = map && (map.monsters || []).length && !map.arena && !state.dojo && !state.gmt && !state.bossChallenge;
  if (!field) { if (_passer) { _passer.el.remove(); if (_passer.mobEl) _passer.mobEl.remove(); _passer = null; } _passerNext = now + 20000; return; }
  if (!_passer) {
    if (!_passerNext) _passerNext = now + 15000 + Math.random() * 30000;
    if (now < _passerNext) return;
    const dir = Math.random() < 0.5 ? 1 : -1;
    const r = Math.random;
    const look = typeof fakeLook === 'function' ? fakeLook(r) : null;
    const el = document.createElement('div');
    el.className = 'bf-passer';
    const name = FAKE_NAMES[Math.floor(r() * FAKE_NAMES.length)];
    el.innerHTML = `<div class="bf-fake-body" style="height:${ALLY_CHAR_H}px"><canvas></canvas></div><em>${shopEsc(name)}</em>`;
    scene.appendChild(el);
    const mobs = map.monsters.map(m => m.id).filter(id => MONSTERS[id] && !MONSTERS[id].isBoss);
    _passer = { el, look, dir, x: (state.worldX || 0) - dir * 10, y: (state.worldY || 0) + (r() * 2 - 1) * 4,
      t: now, fightAt: r() < 0.4 ? 3 + r() * 6 : -1, walked: 0, fight: 0, mob: mobs.length ? mobs[Math.floor(r() * mobs.length)] : null };
  }
  const p = _passer;
  const dt = Math.min(0.1, (now - p.t) / 1000);
  p.t = now;
  let act = 'walk_s';
  if (p.fight > 0) {
    // 照手上的武器播攻擊動作（劍＝揮砍、槍＝刺），沒有武器圖層才用空手
    const cvp = p.el.querySelector('canvas');
    const wpart = cvp && cvp._parts && cvp._parts.find(x => x.indexOf('weapon/') === 0);
    act = (wpart && window.PAPERDOLL.atk && window.PAPERDOLL.atk[wpart]) || 'attack';
    p.fight -= dt;
    if (p.fight <= 0.7 && p.mobEl) p.mobEl.style.opacity = '0';
    if (p.fight <= 0) { if (p.mobEl) p.mobEl.remove(); p.mobEl = null; p.fightAt = -1; }
  } else if (p.fightAt >= 0 && p.walked >= p.fightAt && p.mob) {
    p.fight = 3.5;
    const img = document.createElement('img');
    img.className = 'bf-passer-mob';
    img.src = monsterImgSrc(p.mob);
    img.onload = () => townNpcImgLoad(img);
    if (p.dir < 0) img.style.transform = 'translate(-50%, -100%) scaleX(-1)';
    scene.appendChild(img);
    p.mobEl = img;
  } else {
    p.x += p.dir * PASSER_WALK_CPS * dt;
    p.walked += PASSER_WALK_CPS * dt;
  }
  const place = (el, x, y) => {
    const dx = x - (state.worldX || 0), dy = y - (state.worldY || 0);
    const pt = at(Math.hypot(dx, dy), Math.atan2(dy, dx));
    el.style.display = pt.off ? 'none' : '';
    el.style.left = pt.x + '%';
    el.style.top = pt.y + '%';
  };
  place(p.el, p.x, p.y);
  if (p.mobEl) place(p.mobEl, p.x + p.dir * 1.6, p.y);
  const cv = p.el.querySelector('canvas');
  const n = cv._parts ? (paperdollFrameCount(cv._parts[0], act) || paperdollFrameCount(cv._parts[0], 'idle') || 1) : 1;
  const delay = p.fight > 0 ? 110 : 75;
  drawFakeDoll(cv, p.look, act, Math.floor(now / delay) % n, facingFlip(act, p.dir > 0));
  // 走出畫面（離玩家 12 格以上）就收掉，下一位 40～90 秒後
  if (p.walked > 4 && Math.abs(p.x - (state.worldX || 0)) > 12) {
    p.el.remove();
    if (p.mobEl) p.mobEl.remove();
    _passer = null;
    _passerNext = now + 40000 + Math.random() * 50000;
  }
}
/* 野外練功假人（使用者 2026-12-05）：照練功指南（js/job_guide.js）挑「推薦地圖包含這張圖」的流派與等級段，
   穿指南裡的裝備、打自己的怪、輪流放攻擊格的技能（特效照官方、不出聲）、偶爾放輔助技；1～3 人一組，最多 3 組。
   純畫面：不碰 state、不搶玩家的怪。同一張圖同一個小時內出現的人一樣（亂數種子＝地圖＋第幾個小時）。
   玩家走遠了（13 格外），那組就換到玩家附近另一個位置繼續練。 */
let _hunters = null;
function huntersClear() {
  if (!_hunters) return;
  _hunters.groups.forEach(gp => { gp.members.forEach(m => m.el.remove()); if (gp.mobEl) gp.mobEl.remove(); });
  _hunters = null;
}
function huntersBuild(scene, map) {
  const cands = typeof guideHuntersFor === 'function' ? guideHuntersFor(map.id) : [];
  const hour = Math.floor(Date.now() / 3600000);
  let seed = hour * 31;
  for (const ch of map.id) seed = (seed * 33 + ch.charCodeAt(0)) >>> 0;
  const r = fakeRand(seed);
  const mobs = map.monsters.map(m => m.id).filter(id => MONSTERS[id] && !MONSTERS[id].isBoss);
  const groups = [];
  const names = FAKE_NAMES.slice();
  const nGroups = !cands.length || !mobs.length ? 0 : 1;   // 使用者 2026-12-06：同時只一組（同流派配裝相同，多組看起來不自然）
  for (let gi = 0; gi < nGroups; gi++) {
    const lead = cands[Math.floor(r() * cands.length)];
    const size = r() < 0.6 ? 1 : r() < 0.75 ? 2 : 3;
    const picks = [lead];
    const near = cands.filter(c => c !== lead && Math.abs(c.L - lead.L) <= 15 && c.route !== lead.route);
    while (picks.length < size && near.length) picks.push(near.splice(Math.floor(r() * near.length), 1)[0]);
    const members = picks.map((c, k) => {
      const kit = guideHunterKit(c.route, c.phase, c.L);
      if (!kit) return null;
      const gender = kit.gender || (r() < 0.5 ? 'male' : 'female');
      const who = { jobId: kit.job, gender, hairStyle: 1 + Math.floor(r() * 20), hairColor: Math.floor(r() * 9), equip: kit.equip };
      const name = names.splice(Math.floor(r() * names.length), 1)[0] || '冒險者';
      const el = document.createElement('div');
      el.className = 'bf-passer bf-hunter';
      el.innerHTML = `<div class="bf-fake-body" style="height:${ALLY_CHAR_H}px"><canvas></canvas></div>`
        + `<span class="bf-npc-bubble bf-hunter-say" style="bottom:${ALLY_CHAR_H + 28}px;display:none"></span>`
        + `<em>${shopEsc(name)} <small>Lv${c.L} ${shopEsc((JOB_TREE[kit.job] || {}).name || '')}</small></em>`;
      scene.appendChild(el);
      const cv = el.querySelector('canvas');
      cv._parts = typeof paperdollLookParts === 'function' ? paperdollLookParts(who) : null;
      if (cv._parts) layoutPaperdoll(cv, cv._parts, ALLY_CHAR_H, 0); else { cv.style.display = 'none'; }
      return { el, cv, kit, ox: (k - (picks.length - 1) / 2) * 1.3, oy: (k % 2) * 0.8, act: 'idle', actT: 0, nextAct: 0, nextBuff: 0, sayT: 0 };
    }).filter(Boolean);
    if (members.length) groups.push({ idx: groups.length, members, mobs, ax: null, ay: null, mobEl: null, mob: null, mobEnd: 0, mobNext: 0, r });
  }
  return { mapId: map.id, hour, groups };
}
function huntersPlace(gp, now) {
  // 擺在玩家左右兩側（上下太遠會貼到畫面邊緣）；各組輪流左右，避免疊在一起
  const side = gp.side = gp.side ? -gp.side : (gp.idx % 2 ? -1 : 1);
  gp.ax = (state.worldX || 0) + side * (5.5 + gp.r() * 1.5);   // 玩家自己的怪多在 5 格內，擺遠一點才不會混在一起
  gp.ay = (state.worldY || 0) + (gp.r() * 2 - 1) * 2.5 + (gp.idx - 1) * 1.2;
  if (gp.mobEl) { gp.mobEl.remove(); gp.mobEl = null; }
  gp.mobNext = now + 600 + gp.r() * 1500;
}
function huntersSay(m, text, now) {
  const b = m.el.querySelector('.bf-hunter-say');
  b.textContent = text; b.style.display = '';
  m.sayT = now + 1100;
}
function syncFieldHunters(scene, at) {
  const now = performance.now();
  const map = currentMap();
  const field = map && (map.monsters || []).length && !map.arena && !state.dojo && !state.gmt && !state.bossChallenge;
  if (!field) { huntersClear(); return; }
  const hour = Math.floor(Date.now() / 3600000);
  if (!_hunters || _hunters.mapId !== map.id || _hunters.hour !== hour) { huntersClear(); _hunters = huntersBuild(scene, map); }
  const place = (el, x, y) => {
    const dx = x - (state.worldX || 0), dy = y - (state.worldY || 0);
    const pt = at(Math.hypot(dx, dy), Math.atan2(dy, dx));
    const off = pt.off || pt.y > 97 || pt.y < 8 || pt.x < 2 || pt.x > 98;   // 腳在畫面邊緣外就算看不到
    el.style.display = off ? 'none' : '';
    el.style.left = pt.x + '%';
    el.style.top = pt.y + '%';
    return !off;
  };
  for (const gp of _hunters.groups) {
    // 第一次、或整組已經在畫面外超過 3 秒（玩家走開、換圖後座標重設）：換到玩家附近
    if (gp.ax == null || (gp.offSince && now - gp.offSince > 3000)) { huntersPlace(gp, now); gp.offSince = 0; }
    const dir = gp.ax > (state.worldX || 0) ? -1 : 1;   // 面向玩家那側打怪，看得到正面
    const mx = gp.ax + dir * 1.8, my = gp.ay;
    // 怪：打 5～10 秒倒下淡出，休息一下換下一隻
    if (!gp.mobEl && now >= gp.mobNext) {
      gp.mob = gp.mobs[Math.floor(gp.r() * gp.mobs.length)];
      const img = document.createElement('img');
      img.className = 'bf-passer-mob';
      img.src = monsterImgSrc(gp.mob);
      img.onload = () => townNpcImgLoad(img);
      if (dir > 0) img.style.transform = 'translate(-50%, -100%) scaleX(-1)';
      scene.appendChild(img);
      gp.mobEl = img;
      gp.mobEnd = now + 5000 + gp.r() * 5000;
    }
    const fighting = gp.mobEl && now < gp.mobEnd;
    if (gp.mobEl && now >= gp.mobEnd) {
      gp.mobEl.style.opacity = '0';
      if (now >= gp.mobEnd + 700) { gp.mobEl.remove(); gp.mobEl = null; gp.mobNext = now + 1500 + gp.r() * 2000; }
    }
    const mobShown = gp.mobEl ? place(gp.mobEl, mx, my) : false;
    let anyShown = mobShown;
    gp.members.forEach(m => {
      const shown = place(m.el, gp.ax + m.ox, gp.ay + m.oy);
      if (shown) anyShown = true;
      if (m.sayT && now > m.sayT) { m.sayT = 0; m.el.querySelector('.bf-hunter-say').style.display = 'none'; }
      if (fighting && now >= m.nextAct) {
        m.nextAct = now + 1000 + gp.r() * 1200;
        const sk = m.kit.slots.length && gp.r() < 0.45 ? m.kit.slots[Math.floor(gp.r() * m.kit.slots.length)] : null;
        if (sk) {
          m.act = 'cast'; m.actT = now + 600;
          huntersSay(m, (SKILLS[sk] ? SKILLS[sk].name.replace(/\s+[A-Za-z].*$/, '') : '') + '！', now);
          if (shown && mobShown) setTimeout(() => { if (gp.mobEl) playSkillPlanFx({ id: sk }, fxRectOf(gp.mobEl), true, m.cv); }, 450);
        } else { m.act = 'attack'; m.actT = now + 700; }
      }
      // 輔助技：每 25～45 秒放一次在自己身上
      if (m.kit.buffs.length && now >= m.nextBuff) {
        if (m.nextBuff && shown) {
          const b = m.kit.buffs[Math.floor(gp.r() * m.kit.buffs.length)];
          m.act = 'cast'; m.actT = now + 600;
          huntersSay(m, (SKILLS[b] ? SKILLS[b].name.replace(/\s+[A-Za-z].*$/, '') : '') + '！', now);
          setTimeout(() => playSkillPlanFx({ id: b }, fxRectOf(m.el), true), 450);
        }
        m.nextBuff = now + 25000 + gp.r() * 20000;
      }
      if (now > m.actT) m.act = fighting ? 'attack_idle' : 'idle';
      let act = m.act;
      if (act === 'attack') {
        const wpart = m.cv._parts && m.cv._parts.find(x => x.indexOf('weapon/') === 0);
        act = (wpart && window.PAPERDOLL.atk && window.PAPERDOLL.atk[wpart]) || 'attack';
      }
      if (act === 'attack_idle') act = 'idle';
      if (!m.cv._parts || !shown) return;
      const n = paperdollFrameCount(m.cv._parts[0], act) || paperdollFrameCount(m.cv._parts[0], 'idle') || 1;
      drawFakeDoll(m.cv, null, act, Math.floor(now / (act === 'idle' ? 200 : 110)) % n, facingFlip(act, dir > 0));
    });
    if (anyShown) gp.offSince = 0; else if (!gp.offSince) gp.offSince = now;
  }
}
/* 租借服務員（使用者 2026-12-24：大嘴鳥、獵鷹、手推車合成一個 NPC，照職業顯示能租的）。
   大嘴鳥（使用者 2026-11-21）：學過騎乘術的騎士系、十字軍系可以租大嘴鳥，騎上去整套騎乘動畫 */
function pecoNpcPanelHtml(n, back) {
  const falconJob = FALCON_JOBS.includes(state.jobId);
  let body;
  if (vendJob(state.jobId)) body = cartRentHtml();
  else if (falconJob) {
    const why = falconRentReason();
    body = state.falconRent
      ? `<div class="town-npc-say">獵鷹在你肩上很安分呢。要還的話跟我說。</div>
         <button class="btn-small" onclick="returnFalcon();renderAll();openTownNpc('peco')">🦅 歸還獵鷹</button>`
      : `<div class="town-npc-say">${why ? shopEsc(why) : `帶一隻獵鷹嗎？${FALCON_RENT_COST.toLocaleString()}z，帶到你自己還為止。`}</div>
         <button class="btn-small" ${why ? 'disabled' : ''} onclick="rentUi('falcon')">🦅 租借獵鷹（${FALCON_RENT_COST.toLocaleString()}z）</button>`;
  } else if (!PECO_JOBS.includes(state.jobId)) {
    body = '<div class="town-npc-say">你的職業目前沒有可以租的東西。</div>';
  } else {
    const why = pecoRentReason();
    body = state.riding
      ? `<div class="town-npc-say">大嘴鳥今天也很有精神呢！要下來的話跟我說一聲。</div>
         <button class="btn-small" onclick="dismountPeco();renderAll();openTownNpc('peco')">🐤 歸還大嘴鳥</button>`
      : `<div class="town-npc-say">${why ? shopEsc(why) : `租一隻大嘴鳥嗎？${PECO_RENT_COST.toLocaleString()}z，騎到你自己下來為止。`}</div>
         <button class="btn-small" ${why ? 'disabled' : ''} onclick="rentUi('peco')">🐤 租借大嘴鳥（${PECO_RENT_COST.toLocaleString()}z）</button>`;
  }
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🐤 ${shopEsc(n.name)}</h3></div>${body}
    <div class="town-npc-hint">🐤 大嘴鳥：學過騎乘術的騎士、十字軍（含進階）<br>🦅 獵鷹：學過馴鷹術的獵人、神射手<br>🛒 手推車：學過手推車使用的商人系、超級初學者<br>手推車只換外觀，沒租也能用手推車技能和擺攤。</div></div>`;
}
/* 遊戲 Q&A（使用者 2026-12-20 遊戲介紹員；2026-12-21 改名並加 Q&A 頁）。
   「遊戲介紹」頁：基礎玩法＋跟正式版不一樣的地方，數字從設定值讀，改規則時不用回來改。
   「Q&A」頁：存在雲端、管理員在遊戲裡編輯（js/faq.js）。 */
let _introView = 'intro';
function introNpcView(v) { _introView = v; openTownNpc('intro'); }
function introNpcPanelHtml(n, back) {
  const tabs = `<div class="mg-tabs">
    <button class="btn-small ${_introView === 'intro' ? 'active' : ''}" onclick="introNpcView('intro')">📖 遊戲介紹</button>
    <button class="btn-small ${_introView === 'faq' ? 'active' : ''}" onclick="introNpcView('faq')">❓ Q&amp;A</button></div>`;
  const body = _introView === 'faq' && typeof faqHtml === 'function' ? faqHtml() : introGuideHtml();
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">❓ ${shopEsc(n.name)}</h3></div>${tabs}${body}</div>`;
}
function introGuideHtml() {
  const h = OFFLINE_CAP_MS / 3600000;
  const sec = (title, list) => `<h4 class="town-npc-title">${title}</h4><ul class="gmt-rules">${list.map(x => `<li>${x}</li>`).join('')}</ul>`;
  return `<div class="town-npc-say">歡迎來到諸神放置錄！角色會自己找怪、打怪、撿東西，你只要決定去哪裡、怎麼變強。</div>
    ${sec('🎮 基礎玩法', [
    '<b>出發</b>：找旁邊的卡普拉職員傳送到各城，再從地圖分頁選練功地點，角色會自己走過去打',
    `<b>自動戰鬥</b>：攻擊技能最多放 ${AUTO_SKILL_SLOTS} 格，可以設定施放條件；輔助技能另外勾選，不佔格子`,
    '<b>變強</b>：升級拿素質點和技能點；裝備可以精煉、插卡、附魔',
    `<b>組隊</b>：用自己的其他角色當隊友，最多帶 ${ALLY_MAX} 位，等級相近就平分經驗`,
    `<b>離線收益</b>：關掉遊戲也會繼續練，每個角色最多累積 ${h} 小時`,
    '<b>不知道做什麼</b>：照「任務」分頁的主線走；推薦地圖和配點問冒險指南員',
  ])}
    ${sec('✨ 跟正式版不一樣的地方', [
    `<b>錢</b>：打怪不會直接掉錢，要把掉落物賣給商店；商店收購價是正式版的 ${SHOP_SELL_RATE * 100}%`,
    '<b>掉寶</b>：怪物掉的東西照正式版，素材和消耗品最多 1.5 倍機率、裝備照正式版機率；另外有本作自己加的變異系列卡片',
    `<b>週末加倍</b>：週六、週日經驗和掉寶 ×${WEEKEND_BOOST}`,
    `<b>升級</b>：Lv.1～99 升級所需經驗是正式版的 ${expReqScale(EXP_REQ_SCALE.base, 1)} 倍，職業等級和三轉後照正式版`,
    `<b>等級</b>：三轉前上限 99，三轉後 ${BASE_LEVEL_CAP_ADVANCED}，素質上限 ${STAT_CAP_ADVANCED}`,
    '<b>三轉信物</b>：三轉要交 3 種神器材料，每個職業不同；來源是攻城寶箱、首領和交易所，用不到的可以找攻城戰管理員 3 換 1；二轉後就可以先創公會打城慢慢存',
    `<b>Second Life</b>：三轉滿等後可以變回初心者、換職業再走一次，起始素質點變成 ${SECOND_LIFE_STAT_POINTS}`,
    '<b>首領</b>：練功時會隨機遇到，也可以到地圖上挑戰',
  ])}
    ${sec('🏰 練功以外', [
    '<b>副本區</b>：攻城戰、道館挑戰、吉芬魔法大賽',
    ...(TOWER_OPEN ? [`<b>無盡之塔</b>：${TOWER_MIN_LV} 級以上找副本區的詹森船長，共 ${TOWER_FLOORS.length} 層，清光一層才能往上；每個帳號每天一趟，登頂後開放噩夢塔`] : []),
    ...(SHOP_LEDGER ? ['<b>商城</b>：登入雲端帳號的角色，買東西、開轉蛋和隨機附魔都要連線'] : []),
    ...(GVG_SHARED_OPEN ? ['<b>共有城</b>：登入雲端帳號後，跟全服玩家搶同一座城，照佔領時間領獎'] : []),
    `<b>交易所</b>：搜尋並購買所有玩家攤位上的道具；要登入雲端帳號`,
    `<b>露天市集</b>：商人系或超級初學者學會「露天商店」就能擺攤賣東西，也能開收購攤跟別人收道具（想收的身上要先有 1 個，開攤先押錢）；最多擺 3 天，成交由賣東西的人付 ${MARKET_FEE * 100}% 手續費`,
    '<b>雲端存檔</b>：在標題畫面登入，手機和電腦共用同一份進度',
  ])}`;
}
/* 活動 NPC（js/events.js）：目前舉辦中的活動 */
function eventNpcPanelHtml(n, back) {
  const w = weekendEventInfo();
  const fmt = ms => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）${String(d.getHours()).padStart(2, '0')}:00`; };
  const say = w.on
    ? `週末加倍活動進行中！打怪的經驗、掉寶都是 ×${WEEKEND_BOOST}，到 ${fmt(w.until)} 結束。`
    : `${winterOn() ? '' : '目前沒有舉辦中的活動。'}下一場週末加倍從 ${fmt(w.from)} 開始。`;
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🎉 ${shopEsc(n.name)}</h3></div>
    ${winterOn() ? `<div class="mg-event on"><b>🎄 迎接 2027</b><span>感謝所有玩家的遊玩！主城換上冬季地板，到 ${fmt(WINTER_UNTIL)} 結束。</span></div>` : ''}
    <div class="town-npc-say">${say}</div>
    <div class="mg-event ${w.on ? 'on' : ''}"><b>🎉 週末加倍</b><span>每週六、週日　經驗 ×${WEEKEND_BOOST}、掉寶 ×${WEEKEND_BOOST}</span></div>
    <div class="town-npc-hint">自動開始，不用報名；隊友、離線掛機也算（離線只算落在週末的那段）。可以跟經驗書、掉寶糖疊加。</div></div>`;
}
/* 小遊戲管理員（js/minigames.js、js/hilo_game.js）：怪物比大小（開了就取代賽跑）、卡片翻牌 */
let _mgView = 'menu', _mgRaceSel = 0, _mgRaceBet = RACE_BETS[0], _mgRaceAnim = null;
function minigameNpcPanelHtml(n, back) {
  const q = minigameDay();
  const head = `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🎪 ${shopEsc(n.name)}</h3></div>`;
  const race = !HILO_OPEN || state.racePend;   // 有押了還沒開獎的賽跑，先留著讓玩家領完
  if (_mgView === 'race' && !race && !_mgRaceAnim) _mgView = 'hilo';
  const tabs = `<div class="mg-tabs">${HILO_OPEN ? `
    <button class="btn-small ${_mgView === 'hilo' ? 'active' : ''}" onclick="mgOpen('hilo')">🔢 怪物比大小（${q.hilo || 0}/${HILO_DAILY}）</button>` : ''}${race ? `
    <button class="btn-small ${_mgView === 'race' ? 'active' : ''}" onclick="mgOpen('race')">🏁 怪物賽跑（${q.race}/${RACE_DAILY}）</button>` : ''}
    <button class="btn-small ${_mgView === 'flip' ? 'active' : ''}" onclick="mgOpen('flip')">🃏 卡片翻牌（${q.flip}/${FLIP_DAILY}）</button></div>`;
  let body = '';
  if (_mgView === 'race') body = mgRaceHtml(q);
  else if (_mgView === 'hilo') body = hiloHtml();
  else if (_mgView === 'flip') body = mgFlipHtml(q);
  else body = `<div class="town-npc-say">來玩玩看吧！${HILO_OPEN ? '比大小猜對越多拿越多' : '賽跑押中有鋅幣'}，翻牌翻得快送轉蛋碎片。</div>`;
  return head + tabs + body + '</div>';
}
function mgOpen(v) {
  _mgView = v;
  _race.msg = _flipInfo.msg = '';   // 重新點進來就再試一次
  if (_hiloInfo.msg) _hiloInfo.slot = null;
  openTownNpc('minigame');
}
function mgMonName(id) { return (MONSTERS[id] && MONSTERS[id].name) || id; }
function mgRaceHtml(q) {
  const anim = _mgRaceAnim;
  const race = anim ? anim.res.race : raceCurrent();
  if (!anim && !_race.busy && (!race || state.racePend) && !_race.msg) setTimeout(mgRaceLoad, 0);   // 還沒有場次，或上一注還沒收到結果
  if (!race || (!anim && state.racePend)) {
    const wait = _race.busy || !_race.msg;
    return `<div class="town-npc-say">${shopEsc(wait ? (state.racePend ? '等待開獎…' : '正在準備場次…') : _race.msg)}</div>
      ${!wait && state.racePend ? '<div class="town-npc-hint">上一注已經送出，連上之後會照原本的結果開獎。</div>' : ''}
      ${wait ? '' : '<button class="btn-small" onclick="mgRaceLoad()">再試一次</button>'}`;
  }
  const at = anim ? anim.res.frames[Math.min(anim.i, anim.res.frames.length - 1)] : null;   // 重畫時停在目前位置
  const lanes = race.runners.map((r, i) => {
    const mark = anim && anim.done && anim.res.winner === i ? ' 🏆' : '';
    const pick = anim ? anim.res.pick === i : _mgRaceSel === i;
    return `<div class="mg-lane ${pick ? 'sel' : ''}" ${anim ? '' : `onclick="_mgRaceSel=${i};openTownNpc('minigame')"`}>
      <span class="mg-lane-name">${i + 1}. ${shopEsc(mgMonName(r.id))}${mark}</span><span class="mg-lane-odds">×${r.odds}</span>
      <div class="mg-track"><img class="mg-runner" id="mg-run-${i}" src="${monsterImgSrc(r.id)}" style="left:${at ? at[i] / RACE_LEN * 88 : 0}%"></div></div>`;
  }).join('');
  let foot;
  if (anim && !anim.done) foot = `<div class="town-npc-say">跑囉！</div>`;
  else if (anim && anim.done) {
    const r = anim.res;
    foot = `<div class="town-npc-say">${r.payout ? `恭喜押中！拿回 <b>${r.payout.toLocaleString()}z</b>` : `可惜，${shopEsc(mgMonName(r.race.runners[r.winner].id))} 跑第一。`}</div>
      <button class="btn-small" onclick="_mgRaceAnim=null;openTownNpc('minigame')">下一場</button>`;
  } else {
    const left = RACE_DAILY - q.race;
    foot = `<div class="mg-bets">${RACE_BETS.map(b => `<button class="btn-small ${_mgRaceBet === b ? 'active' : ''}" onclick="_mgRaceBet=${b};openTownNpc('minigame')">${b >= 10000 ? b / 10000 + ' 萬' : b}z</button>`).join('')}</div>
      <button class="btn-small" ${left > 0 && !_race.busy ? '' : 'disabled'} onclick="mgRaceGo()">🏁 押 ${shopEsc(mgMonName(race.runners[_mgRaceSel].id))} ${_mgRaceBet.toLocaleString()}z 開跑</button>`;
  }
  return `<div class="mg-race">${lanes}</div>${foot}
    <div class="town-npc-hint">點一隻怪再選押注；押中拿回押注 × 賠率。賠率照試跑的勝率算（冷門最多 ×${RACE_ODDS_MAX}），每天 ${RACE_DAILY} 場。</div>`;
}
/* 結果是等雲端回來才畫：玩家還停在那個畫面才重開面板（renderAll 會把面板蓋掉，要先看） */
function mgRaceRedraw(all) { mgRedraw('race', all); }
function mgRedraw(view, all) {
  const on = _mgView === view && !!document.querySelector('#tab-map .mg-tabs');
  if (all) renderAll();
  if (on) openTownNpc('minigame');
}
/* 拿場次；上一注沒收到結果的會在這裡補開獎，直接播那一場 */
async function mgRaceLoad() {
  if (_race.busy) return;
  _race.msg = '';
  const late = await raceFetch();
  if (late) mgRacePlay(late);
  else mgRaceRedraw();
}
async function mgRaceGo() {
  const wait = raceStart(_mgRaceSel, _mgRaceBet);
  if (_race.busy) openTownNpc('minigame');
  const res = await wait;
  if (res.ok) { mgRacePlay(res); return; }
  if (res.msg) showToast(res.msg);
  mgRaceRedraw(true);
}
function mgRacePlay(res) {
  _mgRaceAnim = { res, i: 0, done: false };
  mgRaceRedraw(true);
  const tick = () => {
    const a = _mgRaceAnim;
    if (!a || a.res !== res) return;
    a.i++;
    const f = res.frames[Math.min(a.i, res.frames.length - 1)];
    f.forEach((p, k) => { const el = document.getElementById('mg-run-' + k); if (el) el.style.left = (p / RACE_LEN * 88) + '%'; });
    if (a.i >= res.frames.length - 1) { a.done = true; mgRaceRedraw(true); return; }
    setTimeout(tick, RACE_STEP_MS);
  };
  setTimeout(tick, RACE_STEP_MS);
}
function mgFlipHtml(q) {
  const f = flipCurrent();
  FLIP_CARDS.forEach(mgArtLoad);   // 事先不知道這局有哪些，全部先抓，翻開時不用等圖
  if (!f) {
    const wait = _flipInfo.busy || !_flipInfo.msg;
    if (!_flipInfo.busy && !_flipInfo.msg) setTimeout(mgFlipOpen, 0);
    return `<div class="town-npc-say">${shopEsc(wait ? '正在發牌…' : _flipInfo.msg)}</div>${wait ? '' : '<button class="btn-small" onclick="mgFlipOpen()">重新整理</button>'}`;
  }
  const cells = f.deck.map((id, i) => {
    const up = f.matched[i] || f.open.indexOf(i) >= 0;
    if (!up && _mgFlipTurn && _mgFlipTurn.f === f && _mgFlipTurn.i === i) return '<div class="mg-card turn"></div>';   // 等雲端回答是哪張
    return `<div class="mg-card ${up ? 'up' : ''} ${f.matched[i] ? 'ok' : ''}" onclick="mgFlip(${i})">${up ? `<img src="${cardArtSrc(id)}" alt="${shopEsc(ITEMS[id].name)}">` : '<span>?</span>'}</div>`;
  }).join('');
  let foot = `<div class="town-npc-say">步數：<b>${f.moves}</b>　轉蛋碎片：${FLIP_REWARDS.map(([m, n]) => `${m} 步內 ×${n}`).join('、')}</div>`;
  if (f.done) {
    const r = f.reward || {};
    foot = `<div class="town-npc-say">${f.moves} 步配完！${r.shards ? `轉蛋碎片 ×${r.shards}` : `${(r.zeny || 0).toLocaleString()}z`}</div>
      <button class="btn-small" onclick="mgFlipOpen()">再一局</button>`;
  }
  return `<div class="mg-flip">${cells}</div>${foot}
    <div class="town-npc-hint">翻兩張一樣的就配對成功；翻開兩張算一步。每天 ${FLIP_DAILY} 局（開局就算），沒翻完可以接著翻；超過 ${FLIP_REWARDS[FLIP_REWARDS.length - 1][0]} 步給 ${FLIP_ZENY.toLocaleString()}z。</div>`;
}
const _mgArt = {};   // 卡片id → 載入完成（或失敗）的 Promise
function mgArtLoad(id) {
  return _mgArt[id] || (_mgArt[id] = new Promise(done => {
    const im = new Image();
    im.onload = done;
    im.onerror = () => { delete _mgArt[id]; done(); };   // 失敗的下次再抓
    im.fetchPriority = 'low';
    im.src = cardArtSrc(id);
  }));
}
const MG_FLIP_SHOW_MS = 1000, MG_FLIP_WAIT_MS = 8000;   // 兩張圖都出來後再亮多久；圖一直載不到最多等多久
const MG_FLIP_TURN_MS = 180;   // 翻牌動畫（同 css mg-turn）
let _mgFlipHide = null, _mgFlipWait = null;
let _mgFlipTurn = null, _mgFlipNext = null;   // 正在翻的那張 { f, i, first }；翻第一張時先點好的下一張
async function mgFlipOpen() {
  if (_flipInfo.busy) return;
  await flipOpen();
  mgRedraw('flip', true);
}
async function mgFlip(i) {
  const f = flipCurrent();
  if (!f || f.done || f.matched[i] || _mgFlipWait === f) return;   // 沒配到的兩張圖還沒出來，先不能翻下一張
  if (_mgFlipTurn && _mgFlipTurn.f === f) {
    if (_mgFlipTurn.first && _mgFlipTurn.i !== i) _mgFlipNext = i;
    return;
  }
  if (_flipInfo.busy || (f.open.length < 2 && f.open.indexOf(i) >= 0)) return;
  if (_mgFlipHide) { clearTimeout(_mgFlipHide); _mgFlipHide = null; }
  if (f.open.length >= 2) f.open = [];
  const turn = _mgFlipTurn = { f, i, first: !f.open.length };
  _mgFlipNext = null;
  const picking = flipPick(i);
  mgRedraw('flip');   // 先翻過去，圖等雲端回答
  const [r] = await Promise.all([picking, new Promise(ok => setTimeout(ok, MG_FLIP_TURN_MS))]);
  if (_mgFlipTurn === turn) _mgFlipTurn = null;
  if (flipCurrent() !== f && r.ok) return;
  if (!r.ok) {
    if (r.msg) showToast(r.msg);
    if (f.open.length >= 2) f.open = [];
    mgRedraw('flip');
    return;
  }
  if (r.state === 'miss') {
    _mgFlipWait = f;
    Promise.race([Promise.all([r.a, r.b].map(k => mgArtLoad(f.deck[k]))), new Promise(ok => setTimeout(ok, MG_FLIP_WAIT_MS))]).then(() => {
      if (_mgFlipWait === f) _mgFlipWait = null;
      if (flipCurrent() !== f) return;
      _mgFlipHide = setTimeout(() => { _mgFlipHide = null; if (f.open.length >= 2) f.open = []; mgRedraw('flip'); }, MG_FLIP_SHOW_MS);
    });
  }
  mgRedraw('flip', r.state === 'done');
  if (r.state === 'open' && _mgFlipNext != null) mgFlip(_mgFlipNext);
}
/* 測傷員（js/training.js）：換木樁的屬性／種族／體型、走進測傷區 */
function trainerNpcPanelHtml(n, back) {
  const c = trainCfg();
  const sel = (key, list, label) => `<select onchange="setTrainCfg('${key}',this.value);openTownNpc('trainer')">${list.map(v =>
    `<option value="${v}" ${c[key] === v ? 'selected' : ''}>${shopEsc(label(v))}</option>`).join('')}</select>`;
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🎯 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">想試試新技能、新裝備打得多痛嗎？旁邊的測傷區擺了訓練木樁，打不壞、也不會還手。</div>
    <div class="guide-pick">屬性 ${sel('element', TRAIN_ELEMENTS, v => (ELEMENT_NAMES[v] || v) + ' Lv1')}　種族 ${sel('race', TRAIN_RACES, v => RACE_LABELS[v] || v)}　體型 ${sel('size', TRAIN_SIZES, v => SIZE_LABELS[v] || v)}</div>
    <button class="btn-small" onclick="if(enterTrainingGround()){renderAll();}">🎯 進入測傷區</button>
    <div class="town-npc-hint">木樁照官方訓練木樁：HP 99,999,999、防禦 0、不動不打。沒有經驗和掉落。換了設定，場上的木樁馬上跟著變。離開走地圖分頁的「冒險者主城」或回城。</div></div>`;
}
/* 服飾回收員（js/costume.js 的 recycleCostumes）：選背包裡不要的服飾，同部位每 3 件換 1 顆服飾轉蛋 */
let costumeRecycleSel = {};
function setCostumeRecycle(id, v) {
  const r = costumeRecyclable().find(x => x.id === id);
  costumeRecycleSel[id] = Math.max(0, Math.min(r ? r.qty : 0, Math.floor(+v) || 0));
  openTownNpc('costume_recycle');
}
function costumeRecycleUi() {
  const why = recycleCostumes(costumeRecycleSel);
  showToast(why || '♻️ 換好了，轉蛋放進背包。');
  if (!why) costumeRecycleSel = {};
  renderAll();
  openTownNpc('costume_recycle');
}
function costumeRecycleNpcPanelHtml(n, back) {
  const list = costumeRecyclable();
  Object.keys(costumeRecycleSel).forEach(id => { const r = list.find(x => x.id === id); if (!r) delete costumeRecycleSel[id]; else if (costumeRecycleSel[id] > r.qty) costumeRecycleSel[id] = r.qty; });
  let ok = false, bad = false;
  const groups = COSTUME_GACHA.map(([gid, gname]) => {
    const rows = list.filter(r => r.gacha === gid);
    const sel = rows.reduce((s, r) => s + (costumeRecycleSel[r.id] || 0), 0);
    if (sel % COSTUME_RECYCLE_N) bad = true; else if (sel) ok = true;
    const status = sel ? (sel % COSTUME_RECYCLE_N ? `已選 ${sel} 件，再 ${COSTUME_RECYCLE_N - sel % COSTUME_RECYCLE_N} 件湊滿` : `已選 ${sel} 件 → ${shopEsc(gname)} ×${sel / COSTUME_RECYCLE_N}`) : '';
    const body = rows.map(r => {
      const v = costumeRecycleSel[r.id] || 0;
      const ctl = r.qty === 1
        ? `<input type="checkbox" ${v ? 'checked' : ''} onchange="setCostumeRecycle('${r.id}',this.checked?1:0)">`
        : `<input type="number" min="0" max="${r.qty}" value="${v}" style="width:4em" onchange="setCostumeRecycle('${r.id}',this.value)"> / ${r.qty}`;
      return `<label class="town-npc-card" style="cursor:pointer">
        <img class="shop-item-icon" src="${itemImgSrc(r.id)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
        <div class="town-npc-name">${shopEsc(ITEMS[r.id].name)}</div><div class="town-npc-hint">${ctl}</div></label>`;
    }).join('');
    return `<div class="town-district"><span class="town-district-label">${shopEsc(gname.replace('轉蛋', ''))}</span> <span class="town-npc-hint">${status}</span></div>
      <div class="town-npc-list">${body || '<div class="empty-hint">背包裡沒有。</div>'}</div>`;
  }).join('');
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">♻️ ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">抽到不喜歡的服飾嗎？同部位的服飾每 ${COSTUME_RECYCLE_N} 件，我換你 1 顆同部位的服飾轉蛋。</div>
    ${groups}
    <button class="btn-small" ${ok && !bad ? '' : 'disabled'} onclick="costumeRecycleUi()">♻️ 交換</button>
    <div class="town-npc-hint">頭部、披肩分開算，不能混著湊。只收背包裡的，穿在身上、鎖定的不收。</div></div>`;
}
function rentUi(kind) {
  const why = kind === 'falcon' ? rentFalcon() : rentPeco();
  showToast(why || (kind === 'falcon' ? '獵鷹停到你肩上了！' : '騎上大嘴鳥了！'));
  renderAll();
  openTownNpc('peco');
}
/* T66 上線隨機事件的畫面（js/live_events.js 的 liveEventView）：路過的騎士／十字軍／服事、被圍住求救的假人。
   頭上一顆對話泡泡（跟主城 NPC 同一種）；騎大嘴鳥的用 images/frames 的騎乘圖，其他用紙娃娃 */
let _liveEl = null;
function syncLiveEvents(scene, at) {
  const v = typeof liveEventView === 'function' ? liveEventView() : null;
  if (!v) { if (_liveEl) { _liveEl.remove(); _liveEl = null; } return; }
  if (!_liveEl || _liveEl._id !== v.id) {
    if (_liveEl) _liveEl.remove();
    const el = document.createElement('div');
    el.className = 'bf-passer bf-live';
    el._id = v.id;
    const body = v.mount
      ? `<img class="bf-live-mount" src="images/frames/${v.look.job}_${v.look.gender}_mount/frame_000.png" alt="">`
      : `<div class="bf-fake-body" style="height:${ALLY_CHAR_H}px"><canvas></canvas></div>`;
    // 泡泡固定在頭頂上方（紙娃娃的頭會超出身體框，跟著框排會被頭蓋住）
    const lift = v.mount ? 118 : ALLY_CHAR_H + 28;
    el.innerHTML = `${body}<span class="bf-npc-bubble bf-live-line" style="bottom:${lift}px"></span><em>${shopEsc(v.name)}</em>`;
    scene.appendChild(el);
    _liveEl = el;
  }
  const el = _liveEl;
  const line = el.querySelector('.bf-live-line');
  if (line.textContent !== (v.line || '')) line.textContent = v.line || '';
  line.style.display = v.line ? '' : 'none';
  const dx = v.x - (state.worldX || 0), dy = v.y - (state.worldY || 0);
  const pt = at(Math.hypot(dx, dy), Math.atan2(dy, dx));
  el.style.display = pt.off ? 'none' : '';
  el.style.left = pt.x + '%';
  el.style.top = pt.y + '%';
  el.style.opacity = v.fade ? String(1 - v.fade) : '';
  const now = performance.now();
  if (v.mount) {
    const img = el.querySelector('.bf-live-mount');
    // RO 騎乘圖預設朝左：往右跑就翻過來；跑步時上下顛
    img.style.transform = `translateY(${Math.abs(Math.sin(now / 90)) * -4}px)${v.dir > 0 ? ' scaleX(-1)' : ''}`;
    return;
  }
  const cv = el.querySelector('canvas');
  const act = v.cast ? 'cast' : v.walking ? 'walk_s' : 'idle';
  const parts = cv._parts;
  const use = parts && !paperdollFrameCount(parts[0], act) ? (v.walking ? 'walk_s' : 'idle') : act;
  const n = parts ? (paperdollFrameCount(parts[0], use) || paperdollFrameCount(parts[0], 'idle') || 1) : 1;
  drawFakeDoll(cv, v.look, use, Math.floor(now / 80) % n, facingFlip(use, v.dir > 0));
}
/* 交易喊話：平均約 2.5 分鐘一句（使用者 2026-11-21：原本 45 秒太吵）；GM 小幫手小知識約 6 分鐘一則。
   都只出現在世界頻道沒連線時的單機模擬視窗 */
setInterval(() => { if (typeof state !== 'undefined' && state && state.hp != null && Math.random() < 1 / 10 && typeof fakeShout === 'function') fakeShout(); }, 15000);
setInterval(() => { if (typeof state !== 'undefined' && state && state.hp != null && Math.random() < 1 / 24 && typeof fakeTip === 'function') fakeTip(); }, 15000);
// 假人精煉 +9 以上公告：約 30 分鐘一則（使用者 2026-11-21）
setInterval(() => { if (typeof state !== 'undefined' && state && state.hp != null && !state.broadcastOff && Math.random() < 1 / 120 && typeof fakeRefineBroadcast === 'function') fakeRefineBroadcast(); }, 15000);

/* 攤位面板（地圖分頁） */
/* 假人攤位：點了直接開（不走過去、不捲動畫面）。使用者 2026-11-20：手機上走過去會把畫面往下捲，
   人也跑到攤位那頭，看不到另一邊的攤子。買賣本來就不看距離。 */
let fakeVendorSel = null;
function openFakeVendor(id) {
  fakeVendorSel = id;
  openTownNpc(id);
}
function fakeVendorPanelHtml(n, back) {
  const v = n.fake;
  if (v.kind === 'sell') {
    const rows = v.items.map((x, i) => {
      const it = ITEMS[x.item];
      const out = x.qty <= 0;
      return `<div class="shop-row${out || state.gold < x.price ? ' shop-cannot-afford' : ''}">
        <div class="shop-item-info" onmouseenter="showShopItemTooltip(event,'${x.item}')" onmouseleave="hideEquipTooltip()">
          <img class="shop-item-icon" src="${itemImgSrc(x.item)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
          <div class="shop-item-details"><span class="shop-item-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showBagInfo(event,'${x.item}','')">ⓘ</button>${shopEsc(it.name)}</span></div></div>
        <div class="shop-item-actions">
          <span class="shop-item-price">${x.price.toLocaleString()} 💰</span>
          <span class="shop-item-owned">剩 ${x.qty}</span>
          <input type="number" class="shop-buy-qty" id="fv-qty-${i}" value="1" min="1" max="${Math.max(1, x.qty)}" style="width:52px;padding:2px 4px;">
          <button class="btn-small" ${out ? 'disabled' : ''} onclick="fakeVendorBuyUi('${v.id}',${i})">${out ? '賣完' : '購買'}</button></div></div>`;
    }).join('');
    return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🛒 ${shopEsc(v.name)}的露天商店</h3></div>
      <div class="town-npc-say">「${shopEsc(v.title)}」——數量有限，賣完就沒了。攤位每 2 小時換一批。</div>
      <div class="shop-items">${rows}</div></div>`;
  }
  const it = ITEMS[v.item];
  const have = getItemQty(v.item);
  const deal = v.barter ? `每 ${v.barter.per} 個換 1 瓶${shopEsc(ITEMS[v.barter.item].name)}` : `一個 ${v.price.toLocaleString()}z（賣給 NPC 是 ${(it.sell || 0).toLocaleString()}z）`;
  const can = v.want > 0 && have > 0 && (!v.barter || have >= v.barter.per);
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">💰 ${shopEsc(v.name)}的收購攤</h3></div>
    <div class="town-npc-say">「收 ${shopEsc(it.name)}！」${v.want === Infinity ? '有多少收多少' : `還要收 <b>${v.want}</b> 個`}，${deal}。</div>
    <div class="shop-row"><div class="shop-item-info"><img class="shop-item-icon" src="${itemImgSrc(v.item)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="shop-item-details"><span class="shop-item-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showItemInfo(event,'${v.item}')">ⓘ</button>${shopEsc(it.name)}</span></div></div>
      <div class="shop-item-actions"><span class="shop-item-owned">你有 ${have}</span>
        <input type="number" class="shop-buy-qty" id="fb-qty" value="${Math.min(have, v.want) || 1}" min="1" max="${Math.max(1, Math.min(have, v.want))}" style="width:52px;padding:2px 4px;">
        <button class="btn-small" ${can ? '' : 'disabled'} onclick="fakeBuyerSellUi('${v.id}')">賣給他</button></div></div></div>`;
}
function fakeVendorBuyUi(id, i) {
  const el = document.getElementById('fv-qty-' + i);
  const why = fakeVendorBuy(id, i, el ? parseInt(el.value) || 1 : 1);
  if (why) showToast(why);
  // 只更新鋅幣列與訊息；renderAll 會重畫地圖分頁，把攤位面板關掉（使用者 2026-11-23：買完還想繼續逛）
  renderTopBar(); renderLog();
  openTownNpc(id);
}
function fakeBuyerSellUi(id) {
  const el = document.getElementById('fb-qty');
  const why = fakeBuyerSell(id, el ? parseInt(el.value) || 1 : 1);
  if (why) showToast(why);
  // 只更新鋅幣列與訊息；renderAll 會重畫地圖分頁，把攤位面板關掉（使用者 2026-11-23：買完還想繼續逛）
  renderTopBar(); renderLog();
  openTownNpc(id);
}
/* 區域移動按鈕（使用者 2026-11-06）：在入口時畫面邊緣顯示往三區的按鈕，在其他區顯示回卡普拉服務處。
   方向照兩區中心的相對位置擺在上／下／左／右邊緣 */
function syncTownNav(scene, L) {
  let nav = document.getElementById('bf-town-nav');
  if (!nav) {
    nav = document.createElement('div');
    nav.id = 'bf-town-nav';
    scene.appendChild(nav);
  }
  const here = townDistrictHere();
  const gate = L.districts[0];
  const walking = state.townTarget && state.townTarget.indexOf('district:') === 0 ? state.townTarget.slice(9) : '';
  const pages = here && here.id === 'stalls' && typeof hubStallPages === 'function' ? hubStallPages() : 1;
  const key = state.mapId + '|' + (here && here.id) + '|' + walking + '|' + (pages > 1 ? hubStallState.page : '');
  if (nav._key === key) return;
  nav._key = key;
  const targets = here && here.id === gate.id ? L.districts.slice(1) : [gate];
  // 同一邊有好幾區就排在一起（左右邊上下疊、上下邊左右排，照實際方位排序），不會疊在一起
  const groups = {};
  targets.forEach(d => {
    const dx = d.x - (here ? here.x : 0), dy = d.y - (here ? here.y : 0);
    const side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    (groups[side] = groups[side] || []).push({ d, k: side === 'left' || side === 'right' ? dy : dx });
  });
  nav.innerHTML = Object.entries(groups).map(([side, list]) => {
    const arrow = { up: '▲', down: '▼', left: '◀', right: '▶' }[side];
    return `<div class="bf-nav-grp ${side}">${list.sort((a, b) => a.k - b.k).map(({ d }) =>
      `<button class="bf-nav-btn${walking === d.id ? ' active' : ''}" onclick="walkToTownDistrict('${d.id}')">${arrow} ${shopEsc(d.name)}</button>`).join('')}</div>`;
  }).join('') + (pages > 1 ? `<div class="bf-nav-grp down"><button class="bf-nav-btn" onclick="hubStallGo(-1)">◀</button><span class="bf-nav-btn">${hubStallState.page * HUB_STALL_SPOTS.length + 1}～${Math.min(hubStallState.spots, (hubStallState.page + 1) * HUB_STALL_SPOTS.length)} 號</span><button class="bf-nav-btn" onclick="hubStallGo(1)">▶</button></div>` : '');
}
/* 商店頁上方的切換列：同一區的其他 NPC，點了走過去（買完不用捲回上面找） */
function townShopSwitchHtml(shopId) {
  const L = typeof townLayout === 'function' && isInTown() ? townLayout() : null;
  if (!L) return '';
  const here = townDistrictHere();
  const list = L.npcs.filter(n => here && n.district === here.id);
  if (list.length < 2) return '';
  return `<div class="town-shop-switch">${list.map(n => `<button class="btn-chip${n.shop === shopId ? ' active' : ''}" onclick="walkToTownNpc('${n.id}')">${shopEsc(n.name)}</button>`).join('')}</div>`;
}
/* 手機版分頁內容在戰鬥畫面下方：開了 NPC 功能就把分頁捲到可視範圍頂端 */
function scrollTabIntoView(tabId) {
  const el = document.getElementById(tabId);
  if (!el) return;
  const box = el.closest('.tab-content');
  if (box) box.scrollTop = 0;
  if (window.innerWidth <= 860) {
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.top > window.innerHeight * 0.5) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
}
function walkToTownKafra() {
  const L = townLayout();
  const k = L && L.npcs.find(n => n.role === 'kafra');
  if (k) walkToTownNpc(k.id);
}
/* T29 公會 NPC：列出這裡能轉、而且在你路線上的職業；女武神另外辦轉生 */
function guildNpcPanelHtml(n, back) {
  const g = n.guild;
  const job = currentJob();
  const locked = rebirthPathNext();
  const nexts = locked ? [locked] : (job.next || []);
  const here = nexts.filter(j => JOB_TREE[j] && jobGuildFor(j) === g);
  const cards = here.map(j => {
    const jd = JOB_TREE[j];
    const why = jobChangeBlockReason(j);
    // T62：只差考試 → 點了應考
    const quiz = why === (typeof JOB_QUIZ_REASON !== 'undefined' && JOB_QUIZ_REASON);
    return `<div class="town-npc-card${why && !quiz ? ' locked' : ''}" ${quiz ? `onclick="openJobQuiz('${j}')"` : why ? `title="${jobTreeAttr(why)}"` : `onclick="confirmJobChange('${j}')"`}>
      ${jobTreeIconHtml(j, jd)}<div class="town-npc-name">${shopEsc(jd.name)}</div>
      <div class="town-npc-hint">${quiz ? `📝 轉職考試（${JOB_QUIZ_COUNT} 題答對 ${JOB_QUIZ_PASS} 題）` : why ? shopEsc(why) : '可轉職'}</div></div>`;
  }).join('');
  let say;
  if (here.length) say = '想成為我們的一員嗎？條件達到了就能轉職。';
  else {
    const where = [...new Set(nexts.map(j => jobGuildFor(j)).filter(Boolean))].map(x => `${townName(x.town)}的「${x.name}」`);
    say = where.length ? `你的下一步不在這裡。要轉職請找：${where.join('、')}。` : '你已經走到目前這條路的終點了。';
  }
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🎓 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">${say}</div>
    ${cards ? `<div class="town-npc-list">${cards}</div>` : ''}
    ${g.rebirth ? renderRebirthPanel() + secondLifePanelHtml() : ''}</div>`;
}
/* 冒險指南員（使用者 2026-12-05）：選流派、階段，看各等級段的推薦地圖、素質、技能、裝備（資料見 js/job_guide.js） */
const guideSel = { route: null, phase: 'base' };
function guidePick(k, v) { guideSel[k] = v; openTownNpc('guide'); }
function guideNpcPanelHtml(n, back) {
  if (!guideSel.route) guideSel.route = guideRouteForJob(state.jobId).id;
  const route = guideRoute(guideSel.route) || JOB_GUIDE_ROUTES[0];
  const rows = guideRows(route.id, guideSel.phase);
  const nm = id => (ITEMS[id] ? ITEMS[id].name : id);
  const skn = id => (SKILLS[id] ? SKILLS[id].name.replace(/\s+[A-Za-z].*$/, '') : id);
  const jobn = id => (JOB_TREE[id] ? JOB_TREE[id].name : id);
  const STAT = { str: 'STR', agi: 'AGI', vit: 'VIT', int: 'INT', dex: 'DEX', luk: 'LUK' };
  const SLOT = { weapon: '武器', head_top: '頭上', head_mid: '頭中', armor: '身體', shield: '左手', garment: '披風', footgear: '鞋子', accessory1: '飾品', accessory2: '飾品' };
  const opts = JOB_GUIDE_ROUTES.map(r => `<option value="${r.id}"${r.id === route.id ? ' selected' : ''}>${shopEsc(r.name)}</option>`).join('');
  const phases = Object.entries(GUIDE_PHASES).map(([k, p]) => `<button class="btn-chip${k === guideSel.phase ? ' active' : ''}" onclick="guidePick('phase','${k}')">${p.name}</button>`).join('');
  const body = rows.map(r => {
    const stats = Object.keys(STAT).filter(k => r.stats[k] > 1).map(k => `${STAT[k]} ${r.stats[k]}`).join('　');
    const maps = r.maps.length ? r.maps.map(m => `${shopEsc(m.name)}<small>（Lv${m.lv}）</small>`).join('、') : '沒有合適的地圖';
    const ns = r.newSkills.length ? r.newSkills.map(s => `${shopEsc(skn(s.id))} ${s.lv}`).join('、') : '—';
    const slots = r.slots.length ? r.slots.map(id => shopEsc(skn(id))).join('、') : '普攻';
    const gear = Object.entries(r.gear).filter(([slot]) => slot !== 'accessory2').map(([slot, g]) => {
      const cards = slot === 'accessory1' && r.gear.accessory2 ? g.cards.concat(r.gear.accessory2.cards) : g.cards;
      const cnt = {};
      cards.forEach(c => { cnt[c] = (cnt[c] || 0) + 1; });
      const cs = Object.keys(cnt).map(c => nm(c) + (cnt[c] > 1 ? `×${cnt[c]}` : '')).join('＋');
      const two = slot === 'accessory1' && r.gear.accessory2 ? '×2' : '';
      return `<div><span class="guide-slot">${SLOT[slot]}</span>${shopEsc(nm(g.item))}${two}${cs ? `<small>（${shopEsc(cs)}）</small>` : ''}</div>`;
    }).join('');
    return `<div class="guide-row">
      <div class="guide-row-head">Lv${r.L}　${shopEsc(jobn(r.job))}<small>（Job 約 ${r.jobLv}）</small></div>
      <div><b>練功地圖</b>　${maps}</div>
      <div><b>素質</b>　${stats}</div>
      <div><b>這段新學</b>　${ns}</div>
      <div><b>攻擊格</b>　${slots}</div>
      <details><summary><b>裝備</b>　商店最多洞的版本＋卡片</summary><div class="guide-gear">${gear}</div></details>
    </div>`;
  }).join('');
  const rebornNote = guideSel.phase === 'reborn' ? '<div class="town-npc-hint">轉生後 1～69 級照一次職那段重練，這裡從轉二轉進階開始。</div>' : '';
  const thirdNote = guideSel.phase === 'third' ? '<div class="town-npc-hint">Lv100 以上的裝備商店沒賣，主要靠三轉裝備轉蛋；這裡列的是商店裝當底。</div>' : '';
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">📖 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">想知道去哪裡練、點什麼、穿什麼嗎？選一條流派看看吧。野外常看到的冒險者，很多就是照這份指南在練的。</div>
    <div class="guide-pick"><select onchange="guidePick('route',this.value)">${opts}</select></div>
    <div class="shop-cat-chips">${phases}</div>
    <div class="town-npc-hint">${shopEsc(route.note || '')}</div>${rebornNote}${thirdNote}
    ${body}
    <div class="town-npc-hint">職業等級、地圖是照規則估的；素質照流派比例、技能點完前面的才往後點，點數用完就停。卡片照老 RO 小資通用配置，圓盾的卡照推薦地圖最多的種族換。</div></div>`;
}
/* 到達 NPC：開對應功能 */
function openTownNpc(id, noQuest) {
  const n = typeof townNpc === 'function' ? townNpc(id) : null;
  if (!n) return;
  if (n.role === 'ship') { shipTalk(); return; }
  if (n.role !== 'mate' && !noQuest && sqTalk(n.id)) return;   // 支線要找的人
  if (n.role === 'mate') { mateTalk(n.id); return; }
  if (n.role === 'shop') { switchTab('map'); openNpcShop(n.shop); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'market') { openMarketModal('browse'); return; }
  if (n.role === 'stallkeeper') { openMyStall(); return; }
  if (n.role === 'stall') { openStall(n.stallId); return; }
  if (n.role === 'soon') { showToast(`${n.name}：${n.soon || '還沒開放。'}`); return; }
  switchTab('map');
  const el = document.getElementById('tab-map');
  if (!el) return;
  const back = '<button class="btn-small" onclick="renderMapTab()">← 返回地圖</button>';
  if (n.role === 'job') { el.innerHTML = guildNpcPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'gmt') { el.innerHTML = gmtNpcPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'gvg') { el.innerHTML = gvgNpcPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'dojo') { el.innerHTML = dojoNpcPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'worldboss') { el.innerHTML = worldBossPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'tower') { el.innerHTML = towerNpcPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'enchant') { el.innerHTML = enchantNpcPanelHtml(n, back); return; }
  if (n.role === 'peco') { el.innerHTML = pecoNpcPanelHtml(n, back); return; }
  if (n.role === 'event') { el.innerHTML = eventNpcPanelHtml(n, back); return; }
  if (n.role === 'intro') { el.innerHTML = introNpcPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'minigame') { el.innerHTML = minigameNpcPanelHtml(n, back); return; }
  if (n.role === 'trainer') { el.innerHTML = trainerNpcPanelHtml(n, back); return; }
  if (n.role === 'costume_recycle') { el.innerHTML = costumeRecycleNpcPanelHtml(n, back); return; }
  if (n.role === 'guide') { el.innerHTML = guideNpcPanelHtml(n, back); scrollTabIntoView('tab-map'); return; }
  if (n.role === 'vendor' || n.role === 'buyer') { el.innerHTML = fakeVendorPanelHtml(n, back); return; }
  if (n.role === 'kafra') {
    // T61：一般城鎮的卡普拉多「前往主城」（免費）。倉庫已不經卡普拉（隨時可開）
    const hub = typeof isHubTown === 'function' && isHubTown();
    el.innerHTML = `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">💁 ${shopEsc(n.name)}</h3></div>
      <div class="town-npc-say">歡迎光臨卡普拉服務，今天需要什麼服務呢？</div>
      <div class="town-npc-list">
        <div class="town-npc-card" onclick="setSavePoint();renderAll();"><div class="town-npc-icon">💾</div><div class="town-npc-name">設置儲存點</div><div class="town-npc-hint">${state.savePoint === state.mapId ? '目前的儲存點' : '倒地、回城回這裡'}</div></div>
        <div class="town-npc-card" onclick="openTownWarp()"><div class="town-npc-icon">🌀</div><div class="town-npc-name">傳送服務</div></div>
        ${hub ? '' : `<div class="town-npc-card" onclick="doTownWarp(HUB_TOWN)"><div class="town-npc-icon">🏰</div><div class="town-npc-name">前往主城</div><div class="town-npc-hint">免費</div></div>`}
      </div></div>`;
    return;
  }
  if (n.role === 'refine') {
    const slots = (typeof EQUIP_SLOTS_ALL !== 'undefined' ? EQUIP_SLOTS_ALL : []).filter(k => getEquipBaseItemId(k));
    const rows = slots.map(k => {
      const iid = getEquipBaseItemId(k);
      const lv = getRefinementLevel(k);
      return `<div class="town-npc-card" onclick="showRefinePanel('${k}')">
        <img class="shop-item-icon" src="${itemImgSrc(iid)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
        <div class="town-npc-name">${lv ? '+' + lv + ' ' : ''}${shopEsc(ITEMS[iid].name)}</div></div>`;
    }).join('');
    el.innerHTML = `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🔨 ${shopEsc(n.name)}</h3></div>
      <div class="town-npc-say">要精煉哪一件裝備？下面是你身上穿的。${REFINE_WEAR_WHY}背包裡的可以用批次強化，一次敲到安全值。</div>
      <button class="btn-small active rfb-open" onclick="openRefineBatch()">🔨 批次強化背包裡的裝備</button>
      <div class="town-npc-list">${rows || '<div class="empty-hint">身上沒有裝備。</div>'}</div></div>`;
    if (pendingRefineSlot) {
      const k = pendingRefineSlot;
      pendingRefineSlot = null;
      if (getEquipBaseItemId(k)) { showRefinePanel(k); return; }
    }
  }
  scrollTabIntoView('tab-map');
}
/* 地圖分頁的城鎮區塊：分區城鎮列出各區 NPC（點了走過去），其他城鎮只顯示提示 */
function townNpcPanelHtml() {
  const L = typeof townLayout === 'function' ? townLayout() : null;
  // 沒有分區配置的城鎮（村莊、室內）：商店都搬到主城了（T61），這裡只留提示（使用者 2026-12-08）
  if (!L) return `<div class="town-npcs"><div class="empty-hint">🏪 商店、精煉、附魔都在冒險者主城，各大城的卡普拉可以免費「前往主城」。</div></div>`;
  const here = townDistrictHere();
  const icon = n => n.role === 'shop' ? ((NPC_SHOPS[n.shop] || {}).icon || '🏪')
    : n.role === 'kafra' ? '💁' : n.role === 'vendor' || n.role === 'stall' ? '🛒' : n.role === 'stallkeeper' ? '🏪' : n.role === 'buyer' ? '💰' : n.role === 'refine' ? '🔨' : n.role === 'job' ? '🎓' : n.role === 'soon' ? '🔒' : n.role === 'gmt' ? '🏟️' : n.role === 'gvg' ? '🏰' : n.role === 'dojo' ? '🥋' : n.role === 'tower' ? '🗼' : n.role === 'enchant' ? '💠' : n.role === 'peco' ? '🐤' : n.role === 'event' ? '🎉' : n.role === 'intro' ? '❓' : n.role === 'minigame' ? '🎪' : n.role === 'costume_recycle' ? '♻️' : '🧑';
  /* NPC 列表（使用者 2026-12-05）：拿掉各區的 📍 按鈕，改成跟遇怪列表一樣可收合；區名只當分組標題 */
  return `<details class="map-preview-box town-npcs" ${townNpcListOpen ? 'open' : ''} ontoggle="setTownNpcListOpen(this.open)">
    <summary class="map-preview-title">🧑 NPC 列表　<span class="town-here">目前在：${here ? shopEsc(here.name) : '—'}</span></summary>
    ${L.districts.map(d => {
      const list = townNpcList(L).filter(n => n.district === d.id && n.role !== 'stall');   // 玩家攤位看市集畫面或「逛攤位」
      if (!list.length) return '';
      return `<div class="town-district${here && here.id === d.id ? ' here' : ''}">
        <span class="town-district-label">${shopEsc(d.name)}</span>
        ${list.map(n => `<button class="btn-chip town-npc-chip${state.townTarget === n.id ? ' active' : ''}" onclick="${n.fake ? 'openFakeVendor' : 'walkToTownNpc'}('${n.id}')">${icon(n)} ${shopEsc(n.name)}</button>`).join('')}
      </div>`;
    }).join('')}
    <div class="town-npc-hint">點 NPC 會走過去，到了才開功能；戰鬥畫面上的 NPC 也可以直接點。</div>
  </details>`;
}
let townNpcListOpen = true;
try { townNpcListOpen = localStorage.getItem('roTownNpcOpen') !== '0'; } catch (_) {}
function setTownNpcListOpen(v) {
  townNpcListOpen = !!v;
  try { localStorage.setItem('roTownNpcOpen', v ? '1' : '0'); } catch (_) {}
}

function renderMapTab() {
  const el = document.getElementById('tab-map');
  const currentMapObj = currentMap() || MAPS.find(x => x.id === 'prontera');
  // 攻城地圖獨立（使用者 2026-11-21）：不顯示世界地圖、回城、城鎮 NPC，只能按離開
  if (state.gvg && currentMapObj.id === GVG_MAP) { el.innerHTML = gvgMapPanelHtml(); return; }
  if (shipOn()) { el.innerHTML = shipMapPanelHtml(); return; }
  if (towerInside()) { el.innerHTML = towerMapPanelHtml(); return; }
  if (currentMapObj.guildDungeon) { el.innerHTML = gldMapPanelHtml(currentMapObj); return; }
  const isCity = currentMapObj.monsters.length === 0 && !mapHasBoss(currentMapObj.id);
  const monsterPreview = isCity ? '' : renderMapMonsterChips(currentMapObj);

  el.innerHTML = `
    <h3 class="panel-title">📍 ${state.dojo && state.dojo.wb ? '世界首領' : shopEsc(currentMapObj.name)} <span class="map-here-lv">${state.dojo ? '（戰鬥中）' : isCity ? '（安全區）' : mapLvText(currentMapObj)}</span></h3>
    <div class="map-actions">
      <button class="btn-small" onclick="openWorldMap()">🗺️ 世界地圖</button>
      ${typeof savePointId === 'function' && savePointId()
        ? `<button class="btn-small" onclick="goNearestSafeZone()" title="先走回最近的城，再用傳送 NPC 傳回儲存點">🏠 回儲存點（${shopEsc(townName(savePointId()))}）</button>`
        : `<button class="btn-small" onclick="goNearestSafeZone()" title="沿傳送點最近的城鎮；到卡普拉職員設置儲存點後改回儲存點">🏠 回最近的城鎮</button>`}
      ${currentMapObj.town ? `<button class="btn-small" onclick="${typeof townLayout === 'function' && townLayout() ? 'walkToTownKafra()' : 'openTownWarp()'}">🌀 傳送 NPC</button>`
        : ferriesFrom(currentMapObj.id).length ? `<button class="btn-small" onclick="openTownWarp('ferry')">⛵ 坐船</button>` : ''}
      ${skillLv('al_warp') ? `<button class="btn-small" onclick="memoWarpPoint(); renderMapTab();" title="傳送之陣的記錄點（${(state.warpMemos || []).length}/${warpMemoMax()}）">📌 記錄此地</button>
        <button class="btn-small" onclick="openTownWarp('portal')">✨ 傳送之陣</button>` : ''}
    </div>
    ${isCity && leadOn() && !state.travel ? `<button class="btn-small wm-go lead-go" onclick="goLeadField()">⚔️ 帶我去練功（${shopEsc((MAPS.find(m => m.id === leadFieldId()) || {}).name || '')}）・免費</button>` : ''}
    ${mapTravelBox()}
    ${mapAdjacentHtml(currentMapObj.id)}
    ${isCity ? townNpcPanelHtml() : ''}
    ${isCity ? '' : `<details class="map-preview-box" ${encounterListOpen ? 'open' : ''} ontoggle="setEncounterListOpen(this.open)">
      <summary class="map-preview-title">⚔️ 遇怪列表：${currentMapObj.name} ${mapLvText(currentMapObj)}</summary>
      <div class="map-preview-body">${monsterPreview}</div>
      ${!isCity ? mapPetCatchLine(currentMapObj) : ''}
      <div class="map-preview-hint">怪物強度不設限，越級挑戰有風險，也可能有意外的收穫——探索本身就是樂趣！</div>
    </details>`}
    ${!isCity ? renderMapYieldBox(currentMapObj) : ''}
    ${!isCity ? mapHateBox(currentMapObj) : ''}
    ${!isCity ? bossModeBox(currentMapObj) : ''}
`;   // 轉生改到朱諾找女武神（T29，openTownNpc 的 job 面板）
}

/* 遇怪列表展開／收合（使用者 2026-11-09），記在瀏覽器裡 */
let encounterListOpen = true;
try { encounterListOpen = localStorage.getItem('roEncounterOpen') !== '0'; } catch (_) {}
function setEncounterListOpen(v) {
  encounterListOpen = !!v;
  try { localStorage.setItem('roEncounterOpen', v ? '1' : '0'); } catch (_) {}
}

/* ---------------- 自動戰鬥分頁 ---------------- */
/* 自動戰鬥分頁的技能區塊（攻擊 4 格、阿修羅、輔助）。state 可能是隊友（renderAutoBattleTab 用 withAlly 包起來），
   處理函式一律寫到 abOwner() */
function abSkillSectionsHtml() {
  const abWhoArg = abWho == null ? 'null' : `'${abWho}'`;
  state.autoSkillConfig = migrateAutoSkillConfig(state.autoSkillConfig);
  const config = state.autoSkillConfig;

  /* 收集現在能用的主動技能。走 usableSkillEntries()，所以卡片賦予的技能
     也設得成自動施放（來源標成「卡片」）。
     不排除 isQuest：任務技能只是「不能加點」，主動攻擊技能（衝鋒箭、手推車攻擊）
     一樣該能設成自動施放；被動的任務技能本來就會被 type 過濾掉。 */
  const allJobs = getAllLearnedJobs();
  const jobNameOf = id => {
    for (const jid of allJobs) {
      const jd = JOB_TREE[jid];
      if (jd && jd.skills.some(s => s.id === id)) return jd.name;
    }
    return SKILLS[id] && SKILLS[id].runeStone ? '盧恩石' : '卡片';
  };
  /* 分類走引擎的 isAttackSkill()／isAutoSupportSkill()（#101）。
     這裡本來自己抄了一份類型白名單，跟引擎那份各走各的——
     結果新職業的技能類型沒補進來就整組勾不到：鍊金術士 8 個、
     吟遊詩人與舞孃的歌謠、賢者的屬性附加與元素領域、教授、聖殿十字軍…
     現在只維護「攻擊」那份，其餘非被動一律進輔助區。 */
  const attackSkills = [], supportSkills = [];
  // 輔助區照自訂優先序排（orderedSupportEntries），上面的先檢查
  orderedSupportEntries().forEach(({ sk, lv }) => {
    const row = { ...sk, lv, jobName: jobNameOf(sk.id) };
    if (isAttackSkill(sk)) attackSkills.push(row);
    else if (isAutoSupportSkill(sk)) supportSkills.push(row);
  });

  // 攻擊技能下拉選項
  /* 4 招優先序（3d）：4 格橫向並列，點一格在下方設定；第 1 格往後檢查，第一個條件成立的就放 */
  if (abSelSlot >= config.slots.length) abSelSlot = 0;
  const slotCards = config.slots.map((sl, i) => {
    const sk = sl.skillId && SKILLS[sl.skillId];
    const lv = sk ? autoSlotLv(sl, sk) : 0;   // 這格選的施放等級
    const t = sk ? autoSkillTiming(sk, lv) : null;
    return `<button class="ab-slot-card${i === abSelSlot ? ' sel' : ''}${sk ? '' : ' empty'}" onclick="selectAutoSkillSlot(${i})">
        <span class="ab-slot-no">${i + 1}</span>
        ${sk ? `<span class="ab-slot-icon el-${sk.element || 'neutral'}">${skillIconHtml(sk) || skillDisplayName(sk).slice(0, 1)}</span>
          <span class="ab-slot-name">${skillDisplayName(sk)}</span>
          <span class="ab-slot-meta">Lv${lv}${t.cast ? ' · 詠 ' + (t.cast / 1000).toFixed(1) + 's' : ' · 瞬發'}</span>
          <span class="ab-slot-meta">延 ${(t.acd / 1000).toFixed(1)}s${t.cd ? ' · 冷 ' + (t.cd / 1000).toFixed(1) + 's' : ''}</span>
          ${autoSlotCondText(sl) ? `<span class="ab-slot-cond">${autoSlotCondText(sl)}</span>` : ''}
          <span class="ab-slot-cd" id="ab-slot-cd-${i}"></span>` : '<span class="ab-slot-empty">＋<br>空格</span>'}
      </button>`;
  }).join('');
  const cur = config.slots[abSelSlot];
  const curOpts = attackSkills.map(sk =>
    `<option value="${sk.id}" ${cur.skillId === sk.id ? 'selected' : ''}>[${sk.jobName}] ${sk.name} Lv${sk.lv}</option>`).join('');
  const i = abSelSlot;
  const slotHtml = `
        <div class="ab-slots-row">${slotCards}</div>
        <div class="ab-skill-slot">
          <div class="ab-skill-slot-label">第 ${i + 1} 格設定</div>
          <div class="ab-config-row">
            <label class="ab-config-label">選擇技能</label>
            <select class="ab-select" onchange="setAutoSkillSlot(${i}, 'skillId', this.value || null)">
              <option value="">不使用技能</option>
              ${curOpts}
            </select>
          </div>
          ${cur.skillId ? `
          <div class="ab-config-row">
            <label class="ab-config-label">施放等級</label>
            <select class="ab-select" onchange="setAutoSkillSlot(${i}, 'lv', parseInt(this.value) || null)">${autoSlotLvOptions(cur, skillLv(cur.skillId))}</select>
          </div>
          <div class="ab-config-row">
            <label class="ab-config-label">SP 保留 %</label>
            <input type="range" class="ab-slider" min="0" max="90" value="${cur.spThreshold || 0}"
              oninput="setAutoSkillSlot(${i}, 'spThreshold', parseInt(this.value), true);document.getElementById('sp-threshold-val-${i}').textContent=this.value+'%'">
            <span id="sp-threshold-val-${i}" class="ab-slider-val">${cur.spThreshold || 0}%</span>
          </div>
          <div class="ab-config-row">
            <label class="ab-config-label">怪物數量門檻</label>
            <input type="range" class="ab-slider" min="1" max="5" value="${cur.minMobs || 1}"
              oninput="setAutoSkillSlot(${i}, 'minMobs', parseInt(this.value), true);document.getElementById('min-mobs-val-${i}').textContent=this.value+'隻'">
            <span id="min-mobs-val-${i}" class="ab-slider-val">${cur.minMobs || 1}隻</span>
          </div>
          <div class="ab-config-row">
            <label class="ab-config-label">目標</label>
            <select class="ab-select" onchange="setAutoSkillSlot(${i}, 'target', this.value || null)">
              <option value="">不限</option>
              <option value="boss" ${cur.target === 'boss' ? 'selected' : ''}>只打首領（MVP／迷你王）</option>
              <option value="normal" ${cur.target === 'normal' ? 'selected' : ''}>只打一般怪</option>
            </select>
          </div>
          <div class="ab-config-row">
            <label class="ab-config-label">目標 HP</label>
            <select class="ab-select ab-select-sm" onchange="setAutoSkillSlot(${i}, 'tgtHpOp', this.value || null)">
              <option value="">不限</option>
              <option value="le" ${cur.tgtHpOp === 'le' ? 'selected' : ''}>低於（收尾）</option>
              <option value="ge" ${cur.tgtHpOp === 'ge' ? 'selected' : ''}>高於（開場）</option>
            </select>
            ${cur.tgtHpOp ? `<input type="number" class="ab-num" min="1" max="100" value="${cur.tgtHpPct || 50}"
              onchange="setAutoSkillSlot(${i}, 'tgtHpPct', Math.max(1, Math.min(100, parseInt(this.value) || 50)))"><span class="ab-config-hint">%</span>` : ''}
          </div>
          <div class="ab-config-row">
            <label class="ab-config-label">自己 HP</label>
            <input type="range" class="ab-slider" min="0" max="90" step="5" value="${cur.selfHpPct || 0}"
              oninput="setAutoSkillSlot(${i}, 'selfHpPct', parseInt(this.value), true);document.getElementById('self-hp-val-${i}').textContent=this.value>0?this.value+'% 以下':'不限'">
            <span id="self-hp-val-${i}" class="ab-slider-val">${cur.selfHpPct > 0 ? cur.selfHpPct + '% 以下' : '不限'}</span>
          </div>
          <div class="ab-config-row">
            <label class="ab-config-label">最短間隔</label>
            <select class="ab-select" onchange="setAutoSkillSlot(${i}, 'gapSec', parseInt(this.value) || null)">${autoSlotGapOptions(cur)}</select>
          </div>
          ${autoSlotHasElement(SKILLS[cur.skillId]) ? `<div class="ab-config-row">
            <label class="auto-toggle"><input type="checkbox" ${cur.eleAdv ? 'checked' : ''} onchange="setAutoSkillSlot(${i}, 'eleAdv', this.checked)">
              屬性有利才放（${ELEMENT_NAMES[SKILLS[cur.skillId].element] || SKILLS[cur.skillId].element}屬性對目標傷害 &gt; 100%）</label>
          </div>` : ''}
          ${autoSlotAilments(SKILLS[cur.skillId]).length ? `<div class="ab-config-row">
            <label class="auto-toggle"><input type="checkbox" ${cur.skipAil ? 'checked' : ''} onchange="setAutoSkillSlot(${i}, 'skipAil', this.checked)">
              目標已中異常就不重放（${autoSlotAilments(SKILLS[cur.skillId]).map(a => (MON_AILMENTS[a] || {}).name || a).join('、')}）</label>
          </div>` : ''}
          <div class="ab-info-text">條件全部成立才放；不成立就往下一格找。</div>` : ''}
          <div class="ab-slot-actions">
            <button class="btn-small" ${i === 0 ? 'disabled' : ''} onclick="moveAutoSkillSlot(${i}, -1)">◀ 往左移</button>
            <button class="btn-small" ${i === config.slots.length - 1 ? 'disabled' : ''} onclick="moveAutoSkillSlot(${i}, 1)">往右移 ▶</button>
            <button class="btn-small ghost" ${cur.skillId ? '' : 'disabled'} onclick="clearAutoSkillSlot(${i})">✕ 清空</button>
          </div>
        </div>`;

  // 輔助技能勾選
  const supportRows = supportSkills.map((sk, si) => {
    const enabled = state.autoSupportSkills && state.autoSupportSkills[sk.id];
    const spCost = Array.isArray(sk.spCost) ? sk.spCost[sk.lv - 1] : sk.spCost;
    // 跟實際施放同一支（含卡片修正，#55），不然畫面數字跟實際等待時間對不上
    const cd = skillCooldownMs(sk, sk.lv) / 1000;
    let healCfgHtml = '';
    if (sk.type === 'heal') {
      const healCfg = (state.autoHealConfig && state.autoHealConfig[sk.id]) || { hpThreshold: 70, spThreshold: 0 };
      healCfgHtml = `<span class="support-skill-heal-cfg">
        HP% ≤ <input type="number" min="1" max="99" value="${healCfg.hpThreshold}" style="width:3.5em" onchange="abSetHeal('${sk.id}', 'hpThreshold', this.value)">才施放
        ・ SP% ≥ <input type="number" min="0" max="100" value="${healCfg.spThreshold}" style="width:3.5em" onchange="abSetHeal('${sk.id}', 'spThreshold', this.value)">才施放
      </span>`;
    }
    return `<div class="support-skill-row ${enabled ? 'enabled' : ''}">
      <span class="support-order">
        <button class="btn-small" ${si === 0 ? 'disabled' : ''} onclick="moveSupportOrder(${abWhoArg}, '${sk.id}', -1)" title="提高優先">▲</button>
        <button class="btn-small" ${si === supportSkills.length - 1 ? 'disabled' : ''} onclick="moveSupportOrder(${abWhoArg}, '${sk.id}', 1)" title="降低優先">▼</button>
      </span>
      <label class="support-skill-toggle">
        <input type="checkbox" ${enabled ? 'checked' : ''} onchange="toggleAutoSupportSkill('${sk.id}', this.checked);">
        <span class="support-skill-info">
          <span class="support-skill-name">${skillIconHtml(sk)}${typeof skillDisplayName === 'function' ? skillDisplayName(sk) : sk.name} Lv${sk.lv}</span>
          <span class="support-skill-desc">${sk.desc}</span>
          <span class="support-skill-cost">SP ${spCost} ・ 冷卻 ${cd}s</span>
          ${healCfgHtml}
        </span>
      </label>
      <button class="btn-small support-cond-btn" onclick="toggleSupportCond('${sk.id}')" title="設定什麼時候才自動施放">⚙️ 條件</button>
      <button class="btn-small support-cast-now" onclick="castSupportNow('${sk.id}', ${abWhoArg})" title="不等效果結束，現在就放一次（身上的效果會刷新）">▶ 施放</button>
      ${supportCondHtml(sk)}
    </div>`;
  }).join('');

  return {
    attack: `
    <!-- 攻擊技能設定 -->
    <div class="ab-section">
      <h4 class="ab-section-title">🗡️ 攻擊方式</h4>
      <div class="ab-toggle-row">
        <label class="auto-toggle" title="技能放不出來時走過去普攻；關掉時停在技能射程只放技能（法師類適用）"><input type="checkbox" ${state.autoAttack !== false ? 'checked' : ''} onchange="abOwner().autoAttack=this.checked;saveGame();"> 自動普攻</label>
        <label class="auto-toggle"><input type="checkbox" ${state.autoSkill ? 'checked' : ''} onchange="abOwner().autoSkill=this.checked;saveGame();"> 自動施放技能</label>
      </div>
      <div class="ab-info-text">由第 1 招往後檢查，第一個條件成立的就施放；常駐增益在下方「輔助技能」設定，不占欄位。</div>
      <div class="ab-cast-status" id="ab-cast-status"></div>
      <div class="ab-attack-config">${slotHtml}
      </div>
    </div>


    ${state.extremityFist ? `
    <div class="ab-section">
      <h4 class="ab-section-title">💢 阿修羅霸凰拳</h4>
      <div class="ab-toggle-row">
        <label class="auto-toggle"><input type="radio" name="asura-mode" ${state.asuraMode === 'boss' ? '' : 'checked'} onchange="abSet('asuraMode', 'normal')"> 隨機發動</label>
        <label class="auto-toggle"><input type="radio" name="asura-mode" ${state.asuraMode === 'boss' ? 'checked' : ''} onchange="abSet('asuraMode', 'boss')"> 留給首領（爆發序列）</label>
      </div>
      <div class="ab-info-text">${state.asuraMode === 'boss'
        ? '一般怪不放、SP 留著。打首領時：狂蓄氣必定觸發（冷卻 5 秒）補滿球 → 爆氣自動開 → 再補滿球 → SP 夠就必定放阿修羅。記得開 SP 藥水。'
        : '爆氣中普攻、連段接上時機率發動，打到什麼怪就是什麼怪。'}</div>
      ${state.asuraMode === 'boss' ? `<div class="ab-config-row">
        <label class="ab-config-label">SP 至少</label>
        <input type="range" class="ab-slider" min="10" max="100" step="5" value="${state.asuraSpPct != null ? state.asuraSpPct : ASURA_SP_PCT_DEFAULT}"
          oninput="abSet('asuraSpPct', parseInt(this.value), true);document.getElementById('asura-sp-val').textContent=this.value+'%'">
        <span id="asura-sp-val" class="ab-slider-val">${state.asuraSpPct != null ? state.asuraSpPct : ASURA_SP_PCT_DEFAULT}%</span>
        <span class="ab-config-hint">才放（傷害隨燒掉的 SP 上升）</span>
      </div>` : ''}
    </div>` : ''}
`,
    support: `
    <!-- 輔助技能設定 -->
    ${supportSkills.length > 0 ? `
    <div class="ab-section">
      <h4 class="ab-section-title">💚 輔助技能</h4>
      <div class="ab-info-text">由上往下檢查，第一個需要補的先放；用 ▲▼ 調整優先順序。</div>
      <div class="support-skill-list">${supportRows}</div>
    </div>
    ` : ''}

`,
  };
}

// 自動吃糖的勾選列：背包有的，加上已勾選但吃完的
function autoCandyRowsHtml() {
  const on = (state.autoCandy || {}).items || [];
  const rows = Object.keys(EXP_DROP_CANDY).filter(id => ITEMS[id] && (getItemQty(id) > 0 || on.includes(id)));
  if (!rows.length) return '<div class="ab-config-hint">背包裡沒有掉寶糖或經驗書。</div>';
  const label = { dropboost: '掉寶', expboost: '經驗', jobexpboost: '職業經驗' };
  return rows.map(id => {
    const c = EXP_DROP_CANDY[id];
    const eff = [c].concat(c.also || []).map(x => `${label[x.kind]} ×${x.mult}`).join('、');
    return `<label class="auto-toggle aspd-potion-row"><input type="checkbox" ${on.includes(id) ? 'checked' : ''}
      onchange="toggleAutoCandy('${id}',this.checked);"> ${ITEMS[id].name}　<span class="ab-config-hint">${eff}・${c.durMin} 分鐘　持有 ${getItemQty(id)}</span></label>`;
  }).join('');
}
/* 小補品：會吃的照吃的順序列，不會吃的附原因 */
let _snackListOpen = false;   // 改設定會重畫，展開狀態要留著
function autoSnackHtml() {
  const cfg = state.autoSnack || {}, rows = state.inventory.filter(r => !r.instanceId && snackBlock(r.item) != null);
  const eff = d => [d.heal > 0 && `HP ${d.heal}`, d.restoreSp > 0 && `SP ${d.restoreSp}`].filter(Boolean).join('／');
  const size = r => ITEMS[r.item].heal || ITEMS[r.item].restoreSp;
  const eat = rows.filter(r => snackBlock(r.item) === '').sort((a, b) => size(a) - size(b));
  const not = rows.filter(r => snackBlock(r.item));
  const line = (r, tail) => `<span class="snack-item">${ITEMS[r.item].name} ×${r.qty}<small>${tail}</small></span>`;
  return `<div class="ab-section">
      <h4 class="ab-section-title">🍎 小補品</h4>
      <div class="potion-toggles">
        <label class="auto-toggle"><input type="checkbox" ${cfg.enabled ? 'checked' : ''} onchange="setAutoSnack('enabled', this.checked);renderAutoBattleTab();"> HP 或 SP 低於 ${SNACK_PCT}% 時，自動吃背包裡的補品（離線也算）</label>
        <label class="auto-toggle">每種保留 <input class="ally-num" type="number" min="0" max="9999" value="${cfg.keep == null ? 30 : cfg.keep}" onchange="setAutoSnack('keep', this.value);renderAutoBattleTab();"> 個</label>
      </div>
      <div class="ab-info-text"><b>除了下面這些，背包裡的補品全部都會吃</b>，從補最少的開始，一次一個：
        <ul class="snack-rule"><li>商店藥水：紅色、赤色、黃色、白色、藍色藥水</li><li>你在藥水設定裡指定要喝的</li><li>貴重的（賣價 ${SNACK_MAX_SELL} 以上），例如天地樹果實、瑪絲黛拉果實、蜂膠</li><li>有特別效果的：加能力的料理、按百分比回復的</li><li>攻城用的補品</li><li>你鎖定的道具</li></ul>
        藥草、肉、蜂蜜這類也是料理和製藥的材料，要留著的話調高保留數量，或把它鎖定。低於藥水門檻時還是先喝藥水。</div>
      <details class="snack-list" ${_snackListOpen ? 'open' : ''} ontoggle="_snackListOpen=this.open"><summary>背包裡會吃的 ${eat.length} 種、不會吃的 ${not.length} 種</summary><div class="snack-scroll">
        <div class="snack-head">會吃（照這個順序）</div><div class="snack-items">${eat.map(r => line(r, eff(ITEMS[r.item]))).join('') || '沒有'}</div>
        <div class="snack-head">不會吃</div><div class="snack-items">${not.map(r => line(r, snackBlock(r.item))).join('') || '沒有'}</div>
      </div></details>
    </div>`;
}
function renderAutoBattleTab() {
  const el = document.getElementById('tab-autobattle');
  if (!el) return;
  /* T64：隊伍分頁的「隊友的自動戰鬥」併到這裡（使用者 2026-11-19），上方切換角色。
     隊友的技能清單要用他自己的身分撈，整段包在 withAlly 裡；藥水、箭矢、復活是全隊共用玩家背包，仍在隊伍分頁 */
  const ally = abAlly();
  if (ally) {
    const secs = withAlly(ally, () => abSkillSectionsHtml());
    el.innerHTML = `<h3 class="panel-title">⚔️ 自動戰鬥設定</h3>${abWhoBarHtml()}${secs.attack}${secs.support}
      <div class="ab-info-text">隊友的藥水、藍水、箭矢、復活在「隊伍」分頁設定（用的是你背包裡的）。</div>`;
    updateAutoSkillLive();
    return;
  }

  const secs = abSkillSectionsHtml();

  // 藥水設定 - 兩個下拉選單
  const hpThreshold = state.autoPotion.hpThreshold || 50;
  const currentPrimary = state.autoPotion.primary || '';
  const currentFallback = state.autoPotion.fallback || 'red_potion';

  /* 下拉1：背包回復道具。只認結構化欄位——以前還會用 desc 有沒有「恢復」字樣補一票進來，
     但 useItem() 已經不再從 desc 猜回復量了，那種道具選進來只會每次都用失敗。 */
  const invHealItems = state.inventory.filter(row => {
    if (row.instanceId) return false;
    const d = ITEMS[row.item];
    return !!d && !!(d.heal || d.restoreSp || d.healPct || d.restoreSpPct);
  });
  const invOptions = invHealItems.map(row => {
    const def = ITEMS[row.item];
    const bits = [];
    if (def.heal) bits.push(`恢復${def.heal}HP`);
    if (def.healPct) bits.push(`恢復${def.healPct}%HP`);
    if (def.restoreSp) bits.push(`恢復${def.restoreSp}SP`);
    if (def.restoreSpPct) bits.push(`恢復${def.restoreSpPct}%SP`);
    return `<option value="${row.item}" ${currentPrimary === row.item ? 'selected' : ''}>${def.name} (${bits.join('、')}) x${row.qty}</option>`;
  }).join('');

  // 下拉2：4種固定藥水
  const potionOptions = POTION_TIERS.map(tier => {
    const def = ITEMS[tier];
    const effect = def.heal ? `恢復${def.heal}HP` : `恢復${def.restoreSp}SP`;
    const qty = getItemQty(tier);
    return `<option value="${tier}" ${currentFallback === tier ? 'selected' : ''}>${def.name} (${effect}) 持有${qty}</option>`;
  }).join('');

  // ---- SP 藥水設定（結構比照 HP：第一格背包任選、第二格藍水）----
  const spCfg = state.autoSpPotion || { enabled: false, primary: '', fallback: 'blue_potion', spThreshold: 30 };
  const spThreshold = spCfg.spThreshold || 30;
  const invSpItems = state.inventory.filter(row => {
    if (row.instanceId) return false;
    const d = ITEMS[row.item];
    return !!d && (d.restoreSp > 0 || d.restoreSpPct > 0);
  });
  const invSpOptions = invSpItems.map(row => {
    const def = ITEMS[row.item];
    const eff = def.restoreSp ? `恢復${def.restoreSp}SP` : `恢復${def.restoreSpPct}%SP`;
    return `<option value="${row.item}" ${spCfg.primary === row.item ? 'selected' : ''}>${def.name} (${eff}) x${row.qty}</option>`;
  }).join('');
  const aspdCfg = state.autoAspdPotion || { enabled: false, items: [] };
  const spFallbackDef = ITEMS['blue_potion'];
  const spFallbackOption = spFallbackDef
    ? `<option value="blue_potion" selected>${spFallbackDef.name} (恢復${spFallbackDef.restoreSp}SP) 持有${getItemQty('blue_potion')}</option>`
    : '';

  el.innerHTML = `
    <h3 class="panel-title">⚔️ 自動戰鬥設定</h3>
    ${abWhoBarHtml()}

    ${sageConverterHtml()}
    ${secs.attack}

    <!-- 能量外套 -->
    ${state.hasEnergyCoatUnlock ? `
    <div class="ab-section">
      <h4 class="ab-section-title">🛡️ 能量外套</h4>
      <label class="auto-toggle"><input type="checkbox" ${state.energyCoatEnabled ? 'checked' : ''} onchange="setEnergyCoatEnabled(this.checked);"> 啟動（減傷${state.energyCoatDmgReductionPct}%，每次受擊消耗${state.energyCoatSpCostPct}%最大SP）</label>
      <div class="ab-config-row">
        <label class="ab-config-label">SP 低於</label>
        <input type="range" class="ab-slider" min="0" max="90" value="${state.energyCoatSpFloorPct}"
          oninput="setEnergyCoatSpFloor(this.value);document.getElementById('energycoat-floor-val').textContent=this.value+'%'">
        <span id="energycoat-floor-val" class="ab-slider-val">${state.energyCoatSpFloorPct}%</span>
        <span class="ab-config-hint">時暫停生效</span>
      </div>
    </div>
    ` : ''}

    ${secs.support}
    <!-- M1（使用者 2026-12-06）：補給類集中成一個可收合區塊，HP→SP→攻速藥水→箭矢→耗材 -->
    <details class="ab-group" ${abSupplyOpen ? 'open' : ''} ontoggle="setAbSupplyOpen(this.open)">
      <summary class="ab-group-title">🎒 補給（藥水、箭矢、耗材）</summary>
    <!-- 藥水設定 -->
    <div class="ab-section">
      <h4 class="ab-section-title">🧪 藥水設定</h4>
      <div class="potion-toggles">
        <label class="auto-toggle"><input type="checkbox" ${state.autoPotion.enabled ? 'checked' : ''} onchange="setAutoPotionEnabled(this.checked);"> 自動使用回復道具</label>
        <label class="auto-toggle"><input type="checkbox" ${state.autoBuyPotion ? 'checked' : ''} onchange="setAutoBuyPotion(this.checked);"> 藥水不足時自動購買${AUTO_BUY_QTY}瓶</label>
      </div>
      <div class="ab-config-row">
        <label class="ab-config-label">HP 低於</label>
        <input type="range" class="ab-slider" min="10" max="90" value="${hpThreshold}"
          oninput="setAutoPotionThreshold(this.value);document.getElementById('hp-threshold-val').textContent=this.value+'%'">
        <span id="hp-threshold-val" class="ab-slider-val">${hpThreshold}%</span>
        <span class="ab-config-hint">時使用</span>
      </div>
      <div class="ab-config-row">
        <label class="ab-config-label">首先使用</label>
        <select class="ab-select" onchange="setAutoPotionTier(this.value);renderAutoBattleTab();">
          <option value="">不使用背包道具</option>
          ${invOptions}
        </select>
      </div>
      <div class="ab-config-row">
        <label class="ab-config-label">用完後使用</label>
        <select class="ab-select" onchange="setAutoPotionFallback(this.value);renderAutoBattleTab();">
          ${potionOptions}
        </select>
      </div>
    </div>

    <div class="ab-section">
      <h4 class="ab-section-title">💧 SP 藥水設定</h4>
      <div class="potion-toggles">
        <label class="auto-toggle"><input type="checkbox" ${spCfg.enabled ? 'checked' : ''} onchange="setAutoSpPotionEnabled(this.checked);"> 自動使用回復SP道具</label>
        <label class="auto-toggle"><input type="checkbox" ${state.autoBuySpPotion ? 'checked' : ''} onchange="setAutoBuySpPotion(this.checked);"> 藍水不足時自動購買${AUTO_BUY_SP_QTY}瓶</label>
      </div>
      <div class="ab-config-row">
        <label class="ab-config-label">SP 低於</label>
        <!-- id 不能叫 sp-threshold-val：攻擊技能第一招的「SP 保留 %」已經佔了那個 id，
             getElementById 只回傳第一個，拉這條滑桿會去改上面那格的數字（#102） -->
        <input type="range" class="ab-slider" min="10" max="90" value="${spThreshold}"
          oninput="setAutoSpPotionThreshold(this.value);document.getElementById('sp-potion-threshold-val').textContent=this.value+'%'">
        <span id="sp-potion-threshold-val" class="ab-slider-val">${spThreshold}%</span>
        <span class="ab-config-hint">時使用</span>
      </div>
      <div class="ab-config-row">
        <label class="ab-config-label">首先使用</label>
        <select class="ab-select" onchange="setAutoSpPotionPrimary(this.value);renderAutoBattleTab();">
          <option value="">不使用背包道具</option>
          ${invSpOptions}
        </select>
      </div>
      <div class="ab-config-row">
        <label class="ab-config-label">用完後使用</label>
        <select class="ab-select" onchange="setAutoSpPotionFallback(this.value);renderAutoBattleTab();">
          ${spFallbackOption}
        </select>
      </div>
      <div class="ab-config-hint" style="margin-top:4px">商店只賣藍色藥水（${(ITEMS['blue_potion']||{}).buyPrice || 1000}z），其他回SP道具要打怪取得。</div>
    </div>

    <div class="ab-section">
      <h4 class="ab-section-title">⚡ 攻速藥水</h4>
      <div class="potion-toggles">
        <label class="auto-toggle"><input type="checkbox" ${aspdCfg.enabled ? 'checked' : ''} onchange="setAutoAspdPotionEnabled(this.checked);renderAutoBattleTab();"> 效果結束後自動補喝</label>
        <label class="auto-toggle"><input type="checkbox" ${state.autoBuyAspdPotion ? 'checked' : ''} onchange="setAutoBuyAspdPotion(this.checked);"> 沒了自動購買${AUTO_BUY_ASPD_QTY}瓶</label>
      </div>
      ${Object.keys(ASPD_POTIONS).map(id => {
        const d = ITEMS[id];
        if (!d) return '';
        const block = aspdPotionBlockReason(id);
        const checked = (aspdCfg.items || []).includes(id);
        return `<label class="auto-toggle aspd-potion-row${block ? ' disabled' : ''}" title="${block || '可使用'}">
          <input type="checkbox" ${checked ? 'checked' : ''} ${block ? 'disabled' : ''}
            onchange="toggleAutoAspdPotion('${id}',this.checked);renderAutoBattleTab();">
          ${d.name}　<span class="ab-config-hint">攻速+${d.aspdPct}%　持有 ${getItemQty(id)}</span>
          ${block ? `<span class="aspd-potion-block">${block}</span>` : ''}
        </label>`;
      }).join('')}
      <div class="ab-config-hint" style="margin-top:4px">效果較高的優先使用。限制依道具敘述：覺醒需 40 級且服事／祭司不可，菠色克需 85 級且限法師系／劍士系／商人系。</div>
    </div>
    <div class="ab-section">
      <h4 class="ab-section-title">🍬 掉寶糖、經驗書</h4>
      <div class="potion-toggles">
        <label class="auto-toggle"><input type="checkbox" ${(state.autoCandy || {}).enabled ? 'checked' : ''} onchange="setAutoCandyEnabled(this.checked);"> 效果結束後自動吃下一顆（離線也算）</label>
      </div>
      ${autoCandyRowsHtml()}
      <div class="ab-config-hint" style="margin-top:4px">只在打怪時吃，只吃背包裡有的，不會自動購買。倍率高的先吃。</div>
    </div>
    <!-- 箭矢自動購買（使用者 2026-11-06：跟藥水放一起，不用再去裝備欄找） -->
    <div class="ab-section">
      <h4 class="ab-section-title">🏹 箭矢</h4>
      <div class="potion-toggles">
        <label class="auto-toggle"><input type="checkbox" ${state.autoBuyArrow ? 'checked' : ''} onchange="setAutoBuyArrow(this.checked)"> 目前裝備的箭剩 ${AUTO_BUY_ARROW_THRESHOLD} 支以下自動買 ${AUTO_BUY_ARROW_QTY} 支</label>
      </div>
      <div class="ab-info-text">目前裝備：${state.equip.ammo && ITEMS[state.equip.ammo] ? `${ITEMS[state.equip.ammo].name} ×${getItemQty(state.equip.ammo)}` : '沒有（到裝備欄選擇箭矢）'}</div>
    </div>

    <!-- 技能耗材自動購買（使用者 2026-11-12） -->
    <div class="ab-section">
      <h4 class="ab-section-title">💎 技能耗材</h4>
      <div class="potion-toggles">
        <label class="auto-toggle"><input type="checkbox" ${state.autoBuyMats ? 'checked' : ''} onchange="setAutoBuyMats(this.checked)"> 技能用的魔力礦石／陷阱道具（含隊友）剩 ${AUTO_BUY_MAT_THRESHOLD} 個以下自動買 ${AUTO_BUY_MAT_QTY} 個</label>
      </div>
      <div class="ab-info-text">${(() => { const ids = matsInUseParty(); return ids.length ? '目前會用到：' + ids.map(id => `${ITEMS[id].name} ×${getItemQty(id)}`).join('、') : '目前沒有會用到耗材的技能。'; })()}</div>
    </div>

    ${autoSnackHtml()}
    </details>

  `;
  updateAutoSkillLive();
}

let abSupplyOpen = true;
try { abSupplyOpen = localStorage.getItem('roAbSupplyOpen') !== '0'; } catch (_) {}
function setAbSupplyOpen(v) { abSupplyOpen = !!v; try { localStorage.setItem('roAbSupplyOpen', v ? '1' : '0'); } catch (_) {} }
// 自動戰鬥配置設定
let abSelSlot = 0;
let abWho = null;   // null＝自己；否則是隊友的 _slot
function abAlly() {
  if (abWho == null) return null;
  const a = allyBySlot(abWho);
  if (!a) abWho = null;
  return a || null;
}
function abOwner() { return abAlly() || state; }
/* 輔助技能立即施放（使用者 2026-12-06：測加速術不用等時效；隊友也要）。身上同技能的效果會被刷新。
   who＝隊友的 _slot（null＝自己）：換成隊友身分再放，詠唱、SP、冷卻都算在他身上 */
function castSupportNow(id, who) {
  if (who != null) {
    const a = allyBySlot(who);
    if (!a) { showToast('找不到這位隊友'); return; }
    if (!allyOnThisMap(a) || a._downed) { showToast(`${a.name}：要跟你在同一張圖、而且沒倒地才能放`); return; }
    withAlly(a, () => castSupportNowSelf(id, a.name));
    return;
  }
  castSupportNowSelf(id);
}
function castSupportNowSelf(id, whoName) {
  const sk = typeof findSkillForUse === 'function' ? findSkillForUse(id) : null;
  const lv = sk ? skillLv(id) : 0;
  let why = '';
  if (!lv) why = '還沒學會';
  else if (!skillReady(id)) why = '冷卻中';
  else if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) why = '裝備不符';
  else if (state.sp < skillSpCost(sk, lv)) why = 'SP 不足';
  else if (skillNeedsMonster(sk) && !(state.monsters && state.monsters.length)) why = '要有怪才能放';
  else if (state.casting || gameNow() < (state.acdUntil || 0)) why = '詠唱或後延遲中，稍等一下';
  if (!why) {
    if (sk.type === 'heal') state._healTarget = healTargetBelow(1.01) || state;
    if (!castSkill(id)) why = '無法施放';
  }
  if (why) showToast(`${whoName ? whoName + ' 的' : ''}${sk ? skillDisplayName(sk) : id}：${why}`);
}
function selectAbWho(slot) { abWho = slot; abSelSlot = 0; renderAutoBattleTab(); }
function openAllyAutoBattle(slot) { abWho = slot; abSelSlot = 0; switchTab('autobattle'); }
function abWhoBarHtml() {
  const list = (state.allies || []).filter(Boolean);
  if (!list.length) return '';
  const btn = (slot, label) => `<button class="ab-who-btn${String(abWho) === String(slot) ? ' sel' : ''}"
    onclick="selectAbWho(${slot == null ? 'null' : `'${slot}'`})">${label}</button>`;
  return `<div class="ab-who-row">${btn(null, '🙋 ' + shopEsc(state.name || '自己'))}${list.map(a =>
    btn(a._slot, `${shopEsc(a._allyName || a.name || '隊友')}<small>${(JOB_TREE[a.jobId] || {}).name || ''}</small>`)).join('')}</div>`;
}
function abSet(key, v, quiet) { abOwner()[key] = v; saveGame(); if (!quiet) renderAutoBattleTab(); }
function abSetHeal(id, key, v) {
  const o = abOwner();
  if (!o.autoHealConfig) o.autoHealConfig = {};
  const c = o.autoHealConfig[id] || (o.autoHealConfig[id] = { hpThreshold: 70, spThreshold: 0 });
  c[key] = key === 'hpThreshold' ? Math.max(1, Math.min(99, parseInt(v) || 70)) : Math.max(0, Math.min(100, parseInt(v) || 0));
  saveGame();
}
/* 輔助技能的施放條件（T64）：跟攻擊格同一套欄位，存 autoSupportCond[技能 id]，全空就刪掉 */
let abCondOpen = null;   // 展開中的那一招
function toggleSupportCond(id) { abCondOpen = abCondOpen === id ? null : id; renderAutoBattleTab(); }
function abSetSupportCond(id, key, v) {
  const o = abOwner();
  if (!o.autoSupportCond) o.autoSupportCond = {};
  const c = o.autoSupportCond[id] || (o.autoSupportCond[id] = {});
  if (v) c[key] = v; else delete c[key];
  if (key === 'tgtHpOp') { if (!v) delete c.tgtHpPct; else if (!c.tgtHpPct) c.tgtHpPct = v === 'le' ? 30 : 90; }
  if (!Object.keys(c).length) delete o.autoSupportCond[id];
  saveGame();
  renderAutoBattleTab();
}
function supportCondHtml(sk) {
  const c = (state.autoSupportCond && state.autoSupportCond[sk.id]) || {};
  const parts = autoCondParts(c, 1);
  if (c.spThreshold > 0) parts.push(`SP≥${c.spThreshold}%`);
  if (c.selfSpMax > 0) parts.push(`SP≤${c.selfSpMax}%`);
  const sum = parts.length ? `<div class="support-cond-sum">條件：${parts.join('・')}</div>` : '';
  if (abCondOpen !== sk.id) return sum;
  const opt = (v, t, cur) => `<option value="${v}" ${String(cur || '') === String(v) ? 'selected' : ''}>${t}</option>`;
  const pct = (key, sign) => `<select class="ab-select ab-select-sm" onchange="abSetSupportCond('${sk.id}', '${key}', parseInt(this.value) || 0)">
      ${opt('', '不限', c[key])}${[10, 20, 30, 40, 50, 60, 70, 80, 90].map(n => opt(n, `${sign} ${n}%`, c[key])).join('')}</select>`;
  const heal = sk.type === 'heal';   // 治癒類已有自己的 HP、SP 門檻
  return `${sum}<div class="support-cond-box">
      <label>怪物數量<select class="ab-select ab-select-sm" onchange="abSetSupportCond('${sk.id}', 'minMobs', parseInt(this.value) || 0)">
        ${opt('', '不限', c.minMobs)}${[1, 2, 3, 4, 5].map(n => opt(n, `${n} 隻以上`, c.minMobs)).join('')}</select></label>
      <label>目標<select class="ab-select ab-select-sm" onchange="abSetSupportCond('${sk.id}', 'target', this.value)">
        ${opt('', '不限', c.target)}${opt('boss', '只對首領', c.target)}${opt('normal', '只對一般怪', c.target)}</select></label>
      <label>目標 HP<select class="ab-select ab-select-sm" onchange="abSetSupportCond('${sk.id}', 'tgtHpOp', this.value)">
        ${opt('', '不限', c.tgtHpOp)}${opt('le', '以下', c.tgtHpOp)}${opt('ge', '以上', c.tgtHpOp)}</select>${c.tgtHpOp ? pct('tgtHpPct', c.tgtHpOp === 'le' ? '≤' : '≥') : ''}</label>
      ${heal ? '' : `<label>自己 HP${pct('selfHpPct', '≤')}</label><label>自己 SP 至少${pct('spThreshold', '≥')}</label><label>自己 SP 低於${pct('selfSpMax', '≤')}</label>
      <label>最短間隔<select class="ab-select ab-select-sm" onchange="abSetSupportCond('${sk.id}', 'gapSec', parseInt(this.value) || 0)">
        ${opt('', '不限', c.gapSec)}${[5, 10, 20, 30].map(n => opt(n, `${n} 秒`, c.gapSec)).join('')}</select></label>`}
      <div class="ab-info-text">條件全部成立才自動施放；「▶ 施放」不受限制。</div>
    </div>`;
}
function selectAutoSkillSlot(i) { abSelSlot = i; renderAutoBattleTab(); }
function moveAutoSkillSlot(i, dir) {
  const o = abOwner();
  const slots = (o.autoSkillConfig = migrateAutoSkillConfig(o.autoSkillConfig)).slots;
  const j = i + dir;
  if (j < 0 || j >= slots.length) return;
  [slots[i], slots[j]] = [slots[j], slots[i]];
  abSelSlot = j;
  saveGame();
  renderAutoBattleTab();
}
function clearAutoSkillSlot(i) {
  const o = abOwner();
  (o.autoSkillConfig = migrateAutoSkillConfig(o.autoSkillConfig)).slots[i] = emptyAutoSkillSlot();
  saveGame();
  renderAutoBattleTab();
}
/* 一招的詠唱／後延遲／冷卻（毫秒），照目前的 DEX、INT 與普攻間隔算 */
// 最短間隔選單；放完自己有加成的（怒爆、光獵）把加成秒數標出來
function autoSlotGapOptions(sl) {
  const buff = autoSelfBuffSec(SKILLS[sl.skillId], skillLv(sl.skillId));
  const secs = [...new Set([5, 10, 15, 20, 30, 60, buff, sl.gapSec || 0])].filter(n => n > 0).sort((a, b) => a - b);
  return `<option value="">不限</option>` + secs.map(n =>
    `<option value="${n}" ${sl.gapSec === n ? 'selected' : ''}>${n} 秒${n === buff ? '（加成結束再放）' : ''}</option>`).join('');
}
/* 施放等級下拉（每格可選放低等級：詠唱短、SP 少）；空值＝最高等級，學了更高等級會跟著升 */
function autoSlotLvOptions(sl, maxLv) {
  const sk = SKILLS[sl.skillId];
  const opt = lv => {
    const sp = sk ? skillSpCost(sk, lv) : 0;
    const ct = sk ? skillCastTimeMs(sk, lv) : 0;
    return `${lv} 級（SP ${sp}${ct ? '・詠 ' + (ct / 1000).toFixed(1) + 's' : '・瞬發'}）`;
  };
  let h = `<option value="" ${sl.lv > 0 ? '' : 'selected'}>最高（${opt(maxLv)}）</option>`;
  for (let lv = maxLv; lv >= 1; lv--) h += `<option value="${lv}" ${sl.lv === lv ? 'selected' : ''}>${opt(lv)}</option>`;
  return h;
}
function autoSkillTiming(sk, lv) {
  const row = skillCastRow(sk.id);
  return {
    cast: lv ? skillCastTimeMs(sk, lv) : 0,
    acd: Math.max(row ? castLv(row.afterCastDelay, lv) : 0, state.attackInterval || 0),
    cd: lv ? skillCooldownMs(sk, lv) : 0,
  };
}
/* 自動戰鬥分頁開著時每拍呼叫：只改狀態列與各格冷卻，不整頁重畫 */
function updateAutoSkillLive() {
  const box = document.getElementById('ab-cast-status');
  if (!box) return;
  const now = gameNow();
  const o = abOwner();
  const c = o.casting;
  let label = '待命', pct = 0, kind = 'idle';
  if (c) {
    const sk = SKILLS[c.skillId];
    label = `🔮 詠唱「${sk ? skillDisplayName(sk) : c.skillId}」剩 ${Math.max(0, (c.endAt - now) / 1000).toFixed(1)} 秒`;
    pct = (now - c.startAt) / Math.max(1, c.endAt - c.startAt) * 100;
    kind = 'cast';
  } else if (now < (o.acdUntil || 0)) {
    const total = Math.max(1, o.acdUntil - (o.acdFrom || now));
    label = `⏳ 後延遲 剩 ${((o.acdUntil - now) / 1000).toFixed(1)} 秒（所有技能共用）`;
    pct = (1 - (o.acdUntil - now) / total) * 100;
    kind = 'acd';
  }
  box.className = 'ab-cast-status ' + kind;
  box.innerHTML = `<span>${label}</span><div class="ab-cast-track"><i style="width:${Math.min(100, Math.max(0, pct)).toFixed(0)}%"></i></div>`;
  (o.autoSkillConfig && o.autoSkillConfig.slots || []).forEach((sl, i) => {
    const el = document.getElementById('ab-slot-cd-' + i);
    if (!el) return;
    const left = sl.skillId ? (o.cooldowns && o.cooldowns[sl.skillId]) || 0 : 0;
    el.textContent = left > 0 ? `冷卻 ${(left / 1000).toFixed(1)}s` : '';
  });
}
/* quiet：拖拉滑桿時只存值、不重繪（重繪會讓滑桿失去焦點） */
function setAutoSkillSlot(i, key, value, quiet) {
  const o = abOwner();
  o.autoSkillConfig = migrateAutoSkillConfig(o.autoSkillConfig);
  const sl = o.autoSkillConfig.slots[i];
  if (!sl) return;
  sl[key] = value;
  if (key === 'skillId') { sl.lv = null; sl.gapSec = null; }   // 換技能：施放等級回到最高、間隔回到不限
  if (key === 'tgtHpOp' && value && !sl.tgtHpPct) sl.tgtHpPct = value === 'le' ? 30 : 90;
  saveGame();
  if (!quiet) renderAutoBattleTab();
}

// 輔助技能開關
/* 輔助技能優先序（slot＝null 是玩家自己，否則是那位隊友）：把目前畫面上的順序整份存成 autoSupportOrder 再對調 */
function moveSupportOrder(slot, skillId, dir) {
  const who = slot == null ? state : allyBySlot(slot);
  if (!who) return;
  const ids = [];
  const collect = () => orderedSupportEntries().forEach(({ sk }) => { if (isAutoSupportSkill(sk)) ids.push(sk.id); });
  if (who === state) collect(); else withAlly(who, collect);
  const i = ids.indexOf(skillId), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  who.autoSupportOrder = ids;
  saveGame();
  renderAutoBattleTab();
}
function toggleAutoSupportSkill(skillId, enabled) {
  const o = abOwner();
  if (!o.autoSupportSkills) o.autoSupportSkills = {};
  o.autoSupportSkills[skillId] = enabled;
  // 隱匿（盜賊）與偽裝（刺客）效果重疊，自動施放只能二選一
  const fleeExclusivePair = ['tf_hiding', 'as_cloaking'];
  if (enabled && fleeExclusivePair.includes(skillId)) {
    const other = fleeExclusivePair.find(id => id !== skillId);
    o.autoSupportSkills[other] = false;
  }
  saveGame();
  renderAutoBattleTab();
}

// 遇怪模式切換
// BOSS 模式的勾選：擋下時要把畫面上的勾勾撥回去，否則畫面與 state 會不一致
function bossModeBox(map) {
  const mvp = bossListOf(map.id, 'mvp');
  const mini = bossListOf(map.id, 'mini');
  if (!mvp.length && !mini.length) return '';
  // T51 第 3 期：MVP／迷你王模式開關拿掉，改成每隻王打贏解鎖後各自勾「出現」
  return bossChallengeBox(map, mini, mvp);
}
/* 首領挑戰（T51 第 2 期）：這張圖的迷你王與 MVP，每隻一個「挑戰」按鈕；挑戰中顯示倒數與放棄 */
const fmtMs = ms => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function bossChallengeBox(map, mini, mvp) {
  const c = state.bossChallenge;
  let head = '';
  const h = state.bossHunt;
  if (h) {
    const hd = MONSTERS[h.defId];
    head += `<div class="boss-ch-live hunt">🗡️ 討伐中：<b>${shopEsc(hd.name)}</b>　剩 <span id="boss-hunt-left">${fmtMs(Math.max(0, h.endAt - gameNow()))}</span>
      <span class="boss-ch-sub">（用最佳擊殺紀錄結算，時間到拿經驗與掉落；換圖、趕路會中斷）</span></div>`;
  }
  const hp = state.bossHuntPaused;
  if (hp) head += `<div class="boss-ch-live hunt">⏸️ 討伐暫停：<b>${shopEsc(MONSTERS[hp.defId].name)}</b>　剩 ${fmtMs(hp.remainMs)}
      <span class="boss-ch-sub">（打贏同一隻就直接完成討伐；其他情況挑戰結束、還在這張圖就接著討伐）</span></div>`;
  if (c) {
    const def = MONSTERS[c.defId];
    const left = Math.max(0, c.limitMs - (gameNow() - c.startAt));
    const boss = (state.monsters || []).find(m => m.id === c.monId);
    const hpPct = boss ? Math.max(0, boss.hp / boss.maxHp * 100) : 0;
    head += `<div class="boss-ch-live">⚔️ ${c.real ? '實際開打' : '挑戰中'}：<b>${shopEsc(def.name)}</b>　剩 <span id="boss-ch-left">${fmtMs(left)}</span>　王 HP <span id="boss-ch-hp">${hpPct.toFixed(1)}%</span>
      <button class="btn-small" onclick="abandonBossChallenge(); renderMapTab();">放棄</button></div>`;
  }
  const row = id => {
    const def = MONSTERS[id];
    const why = bossChallengeBlockReason(id);
    const best = bossBestMs(id);
    const pct = bossUnlocked(id) && bossEnabled(id) ? bossSpawnChancePct(map.id, def.isMvp ? 'mvp' : 'mini', id) : 0;
    const st = bossUnlocked(id)
      ? `<span class="boss-ch-ok">✅${best ? ' 最佳 ' + fmtMs(best) : ' 已解鎖'}</span>${pct ? `<small class="boss-ch-pct" title="${map.monsters.length ? '每有一隻怪重生擲一次' : '每幾秒擲一次'}">出現 ${+pct.toFixed(2)}%</small>` : ''}
         <label class="boss-ch-on" title="勾了這隻王才會在這張圖出現（出現時用最佳紀錄結算）"><input type="checkbox" ${bossEnabled(id) ? 'checked' : ''} onchange="setBossEnabled('${id}', this.checked)"> 出現</label>`
      : '<span class="boss-ch-lock">🔒 未解鎖</span>';
    return `<div class="boss-ch-row">
      <span class="boss-ch-name">${def.icon || ''}${shopEsc(def.name)} <small>Lv${def.level}・${def.isMvp ? 'MVP' : '迷你王'}</small></span>
      ${st}
      <button class="btn-small" ${why ? `disabled title="${shopEsc(why)}"` : ''} onclick="startBossChallenge('${id}'); renderMapTab();">挑戰</button>
    </div>`;
  };
  return `<div class="boss-ch-box" id="boss-ch-box">
    <div class="boss-ch-title">👑 首領挑戰</div>
    ${head}
    ${mini.concat(mvp).map(row).join('')}
    <label class="boss-ch-on boss-ch-real"><input type="checkbox" ${state.bossFightReal ? 'checked' : ''} onchange="setBossFightReal(this.checked)"> 首領出現時實際開打（不用討伐結算）：跟挑戰一樣清掉小怪、只剩首領和護衛，限時內打贏就拿經驗與掉落；首領也吃這張圖的地圖仇恨，血、攻擊、掉落與卡片一起提高，時限也照血量加長。<b>離線不適用首領仇恨</b>：離線遇到首領一律用挑戰的最佳紀錄結算，掉落不加倍</label>
    <div class="boss-ch-hint">按「挑戰」當場清掉小怪、只剩王（MVP 帶小弟），王會放紅圈技能、隊伍自動閃避（每人 2 次，會慢慢回復，用完就會被打中；手操、半手操要自己躲）；限時內打贏就解鎖。首次打贏給經驗與掉落，之後再挑戰只刷新紀錄。<br>解鎖並勾「出現」的王，平常打怪時會出現：${map.monsters.length ? '地圖上每有一隻怪重生擲一次' : `這張圖沒有小怪，每 ${BOSS_ONLY_ROLL_MS / 1000} 秒擲一次`}，${[['mvp', 'MVP', mvp], ['mini', '迷你王', mini]].filter(x => x[2].length).map(([k, n]) => { const p = bossSpawnChancePct(map.id, k); return `${n} ${+p.toFixed(2)}%（約每 ${Math.round(100 / p)} ${map.monsters.length ? '隻' : '次中'}一次）`; }).join('、')}，同一級勾了幾隻就平分；場上已經有王時不擲。沒勾「實際開打」時不用真的打，而是停下來「討伐」，花掉最佳紀錄的時間後拿經驗與掉落。<b>${map.monsters.length ? `離線遇到首領的次數約是線上的 ${Math.round(OFFLINE_BOSS_MULT * 100)}%` : '這張圖離線時不會遇到首領'}</b>。紀錄越快，討伐越短。</div>
  </div>`;
}
/* 挑戰中每拍更新倒數與王的血量：只改這兩段文字（整塊重畫會把「放棄」按鈕換掉，點不到）；
   開始／結束挑戰、解鎖數變了才整塊重畫 */
let _bossChKey = '';
function refreshBossChallengeBox() {
  if (activeTab !== 'map') return;
  const el = document.getElementById('boss-ch-box');
  if (!el) return;
  const c = state.bossChallenge;
  const h = state.bossHunt;
  const key = (c ? c.defId : 'none') + '|' + (h ? h.defId + h.startAt : '') + '|' + Object.keys(state.bossUnlocked || {}).length;
  if (key !== _bossChKey || (c && !document.getElementById('boss-ch-left')) || (h && !document.getElementById('boss-hunt-left'))) {
    _bossChKey = key;
    const map = currentMap();
    if (map) el.outerHTML = bossChallengeBox(map, bossListOf(map.id, 'mini'), bossListOf(map.id, 'mvp'));
    return;
  }
  const hl = document.getElementById('boss-hunt-left');
  if (h && hl) hl.textContent = fmtMs(Math.max(0, h.endAt - gameNow()));
  if (!c) return;
  const boss = (state.monsters || []).find(m => m.id === c.monId);
  const left = document.getElementById('boss-ch-left'), hp = document.getElementById('boss-ch-hp');
  if (left) left.textContent = fmtMs(Math.max(0, c.limitMs - (gameNow() - c.startAt)));
  if (hp) hp.textContent = (boss ? Math.max(0, boss.hp / boss.maxHp * 100) : 0).toFixed(1) + '%';
}

/* ---------------- 技能分頁（可縮放、按職業分組） ---------------- */
let expandedJobs = {}; // { jobId: true/false }

function renderSkillsTab() {
  const el = document.getElementById('tab-skills');
  const allJobs = getAllLearnedJobs();

  // 預設展開目前職業
  allJobs.forEach(jid => {
    if (expandedJobs[jid] === undefined) {
      expandedJobs[jid] = (jid === state.jobId);
    }
  });

  if (!state.jobSkillPoints) state.jobSkillPoints = {};

  let html = `<div class="skills-header">
    <h3 class="panel-title">技能點：${state.skillPoints}</h3>
    <button class="btn-small btn-respec" onclick="uiConfirm('確定要重置所有技能嗎？').then(ok=>{if(ok){resetSkills();renderSkillsTab();}})">重置技能</button>
  </div>`;

  for (const jobId of allJobs) {
    const job = JOB_TREE[jobId];
    if (!job || !job.skills.length) continue;

    /* 借來的技能不在借用者底下再畫一次（#99）。武僧與祭司整份借了服事的技能，
       而玩家本來就走過服事那一站——同一批技能會在兩個區塊各出現一次，
       借用者那份還全部顯示 MAX，看起來像「一轉職就自動點滿」。

       **來源職業沒有列在畫面上時要留著**：超級新手借的那六個一轉他一個都沒當過，
       濾掉的話他的技能會整個消失。 */
    const shown = job.skills.filter(sk => {
      const src = job.borrowedFrom && job.borrowedFrom[sk.id];
      return !(src && allJobs.includes(src));
    });
    if (!shown.length) continue;

    const isCurrentJob = jobId === state.jobId;
    const isExpanded = expandedJobs[jobId];
    /* 顯示的是**實際花得動的點數**，不是這個職業自己那格（#101）。
       二轉與進階二轉共用一個池子，兩格各印各的話會出現
       「武僧 技能點 0 ／ 武術宗師 技能點 18」——看起來像武僧的招點不動了，
       但按下去其實扣的是共用池。 */
    const poolJobs = typeof skillPointPoolJobs === 'function' ? skillPointPoolJobs(jobId) : [jobId];
    const jobPoints = typeof skillPointsAvailable === 'function'
      ? skillPointsAvailable(jobId) : (state.jobSkillPoints[jobId] || 0);
    const sharedWith = poolJobs.filter(j => j !== jobId).map(j => (JOB_TREE[j] || {}).name).filter(Boolean);

    // 計算該職業已投入的技能點數
    let spentPoints = 0;
    shown.forEach(sk => {
      const lv = state.learnedSkills[sk.id] || 0;
      // autoGrant 跟 isQuest 一樣是轉職白送的，沒花到點數就不該算進「已投入」
      if (!sk.isQuest && !sk.autoGrant && lv > 0) spentPoints += lv;
    });

    html += `<div class="skill-job-section ${isCurrentJob ? 'current-job' : ''} ${isExpanded ? 'expanded' : 'collapsed'}">
      <div class="skill-job-header" onclick="toggleJobSection('${jobId}')">
        <span class="skill-job-toggle">${isExpanded ? '▼' : '▶'}</span>
        ${job.icon} ${job.name}
        <span class="skill-job-tier">Tier ${job.tier}</span>
        ${isCurrentJob ? '<span class="skill-job-current">目前</span>' : ''}
        <span class="skill-job-points">技能點 ${jobPoints}${sharedWith.length ? `<span class="skill-job-shared">與${sharedWith.join('、')}共用</span>` : ''}</span>
        <span class="skill-job-spent">已投入 ${spentPoints}</span>
      </div>`;

    if (isExpanded) {
      html += '<div class="skill-list">';
      shown.forEach(sk => {
        const lv = state.learnedSkills[sk.id] || 0;
        const isQuest = sk.isQuest;
        const isMaxed = lv >= sk.maxLv;
        /* 加點按鈕要看**實際會被扣的那個池子**（#121 真主優先，源池 0 時回退現職）。
            借來的技能只畫在來源職業底下（例如服事的治癒術），重置後一轉池 49 應能點動；
            若源池已空（轉職後未重置），回退到現職共用池，武僧/賢者照樣點得動。 */
         let payJob = (typeof findSkillJob === 'function' && findSkillJob(sk.id)) || jobId;
         let payPoints = typeof skillPointsAvailable === 'function'
           ? skillPointsAvailable(payJob) : (state.jobSkillPoints[payJob] || 0);
         if (payPoints <= 0 && payJob !== state.jobId) {
           const cur = JOB_TREE[state.jobId];
           if (cur && cur.borrowedFrom && cur.borrowedFrom[sk.id]) {
             const alt = typeof skillPointsAvailable === 'function' ? skillPointsAvailable(state.jobId) : (state.jobSkillPoints[state.jobId] || 0);
             if (alt > 0) { payJob = state.jobId; payPoints = alt; }
           }
         }
         // 官方前置（js/skill_requires.js）：沒達成就鎖住加點，列出還缺什麼
         const missReq = (!isQuest && !isMaxed && typeof skillMissingReq === 'function') ? skillMissingReq(sk) : [];
         const canLevelUp = !isQuest && !isMaxed && payPoints > 0 && !missReq.length;
         const reqHtml = missReq.length
           ? `<div class="skill-req">需要：${missReq.map(r => `${r.name} Lv${r.level}`).join('、')}</div>` : '';

        const spCost = Array.isArray(sk.spCost) ? sk.spCost[Math.max(0, lv - 1)] || sk.spCost[0] : sk.spCost;
        // 跟實際施放同一支：有官方資料（SKILL_CAST）就用官方冷卻，skills.js 的 cooldown 只是備案
        const cd = skillCooldownMs(sk, Math.max(1, lv)) / 1000;

        /* 等級一律印成「目前/上限」（#102）。以前「未習得」與「MAX」都只有字、
           沒有數字，玩家看不出這招總共幾級——要點的時候得先點下去才知道還有幾格。 */
        let statusTag = '';
        if (isQuest) {
          statusTag = `<span class="skill-tag quest">任務技能</span> <span class="skill-tag">Lv${lv}/${sk.maxLv}</span>`;
        } else if (isMaxed) {
          statusTag = `<span class="skill-tag maxed">MAX</span> <span class="skill-tag">Lv${lv}/${sk.maxLv}</span>`;
        } else if (lv > 0) {
          statusTag = `<span class="skill-tag">Lv${lv}/${sk.maxLv}</span>`;
        } else {
          statusTag = `<span class="skill-tag unlearned">未習得</span> <span class="skill-tag">Lv0/${sk.maxLv}</span>`;
        }

        let typeTag = '';
        if (sk.type === 'passive') typeTag = '<span class="skill-type passive">被動</span>';
        else if (['damage', 'magic'].includes(sk.type)) typeTag = '<span class="skill-type attack">攻擊</span>';
        else if (sk.type === 'heal' || sk.type === 'heal_over_time') typeTag = '<span class="skill-type heal">治療</span>';
        else if (sk.type === 'dot') typeTag = '<span class="skill-type dot">持續</span>';
        else if (sk.type.includes('buff')) typeTag = '<span class="skill-type buff">輔助</span>';
        else if (sk.type.includes('debuff')) typeTag = '<span class="skill-type debuff">減益</span>';

        /* 無屬性在資料裡有兩種寫法：SKILLS 用 'neutral'（60 個）、ITEMS 用 'none'。
           以前只擋了 'none'，所以那 60 個技能全都印出 `undefined` 當圖示。 */
        const elemTag = sk.element && sk.element !== 'none' && sk.element !== 'neutral'
          ? `<span class="skill-element elem-${sk.element}">${ELEMENT_ICONS[sk.element] || '⚪'}</span>` : '';

        html += `<div class="skill-row ${lv > 0 ? 'learned' : ''}">
          <div class="skill-info">
            <div class="skill-name">${skillIconHtml(sk)}${typeof skillDisplayName === 'function' ? skillDisplayName(sk) : sk.name} ${statusTag} ${typeTag} ${elemTag}</div>
            <div class="skill-desc">${sk.desc}</div>
            <div class="skill-cost">SP ${spCost} ・ 冷卻 ${cd}s</div>
            ${reqHtml}
            ${skillLevelTableHtml(sk)}
          </div>
          ${isQuest ? '' : `<div class="skill-actions">
            <button class="btn-small btn-levelup" ${canLevelUp ? '' : 'disabled'}
              onclick="levelUpSkill('${sk.id}');renderSkillsTab();renderAutoBattleTab();">+</button>
          </div>`}
        </div>`;
      });
      html += '</div>';
    }

    html += '</div>';
  }

  /* 卡片賦予的技能（#17）：獨立一區，不混進職業區塊——它們不吃技能點、
     不能加點、脫下裝備就沒有，跟職業技能是兩回事。
     只列職業技能表裡沒有的那些；重複的（例如牧師本來就有治癒術）已經
     在職業區塊顯示過，那邊的等級已經是取高的結果。 */
  const cardOnly = Object.keys(state.cardSkills || {})
    .filter(id => !getAllLearnedJobs().some(j => (JOB_TREE[j] || { skills: [] }).skills.some(s => s.id === id)))
    .map(id => ({ sk: findSkillAnywhere(id), lv: state.cardSkills[id] }))
    .filter(e => e.sk);
  if (cardOnly.length) {
    html += `<div class="skill-job-section expanded">
      <div class="skill-job-header">🃏 卡片賦予的技能<span class="skill-job-tier">脫下裝備即消失</span></div>
      <div class="skill-list">`;
    cardOnly.forEach(({ sk, lv }) => {
      const spCost = Array.isArray(sk.spCost) ? sk.spCost[Math.max(0, lv - 1)] || sk.spCost[0] : sk.spCost;
      const cd = skillCooldownMs(sk, Math.max(1, lv)) / 1000;
      const typeTag = sk.type === 'passive' ? '<span class="skill-type passive">被動</span>' : '';
      html += `<div class="skill-row learned">
        <div class="skill-info">
          <div class="skill-name">${typeof skillDisplayName === 'function' ? skillDisplayName(sk) : sk.name} <span class="skill-tag">Lv${lv}</span> ${typeTag}</div>
          <div class="skill-desc">${sk.desc}</div>
          <div class="skill-cost">SP ${spCost} ・ 冷卻 ${cd}s</div>
        </div>
      </div>`;
    });
    html += '</div></div>';
  }

  /* 抄襲（#69）：官方是「記住最後一個打到你的技能」，使用者 2026-08-10 改成自己挑。
     沒有這個選單的話技能點下去完全沒有出口——被動只記了等級上限，
     真正決定抄哪一個的是這裡。 */
  if (state.plagiarismLv > 0) {
    /* 選單照職業主系分組（#79，使用者 2026-08-15 指定）——
       候選有上百個，攤成一長串平的清單根本挑不到東西。
       分組表由 plagiarismGroups() 從 JOB_TREE 的 parent 鏈推出來，不另外維護。 */
    const groups = (typeof plagiarismGroups === 'function') ? plagiarismGroups() : [];
    const cur = state.plagiarismSkillId || '';
    const curSk = cur ? SKILLS[cur] : null;
    const total = groups.reduce((n, g) => n + g.skills.length, 0);
    const shadow = skillLv('sc_autoshadowspell') > 0;
    const opt = s => `<option value="${s.id}"${s.id === cur ? ' selected' : ''}>`
      + `${s.name}（上限 Lv${Math.min(state.plagiarismLv, s.maxLv || 1)}${shadow && AUTOSHADOW_SKILLS.includes(s.id) ? '・可自動念咒' : ''}）</option>`;
    html += `<div class="skill-job-section expanded">
      <div class="skill-job-header">📖 抄襲<span class="skill-job-tier">可用到 Lv${state.plagiarismLv}</span></div>
      <div class="skill-list">
        <div class="skill-row learned">
          <div class="skill-info">
            <div class="skill-name">記住一個攻擊技能</div>
            <div class="skill-desc">依職業主系分類，共 ${total} 個可選；能用的等級不會超過抄襲本身的等級。</div>
            <div class="skill-cost">
              <select onchange="doSetPlagiarism(this.value)">
                <option value=""${cur ? '' : ' selected'}>（沒有記住任何技能）</option>
                ${groups.map(g => `<optgroup label="${g.label}">${g.skills.map(opt).join('')}</optgroup>`).join('')}
              </select>
              ${curSk ? `　目前：<b>${curSk.name}</b> Lv${skillLv(cur)}` : ''}
            </div>
          </div>
        </div>
      </div></div>`;
  }

  /* 自動念咒（#71）：官方是「選擇特定已學到的魔法」，所以一樣需要一個選單。
     發動等級上限是本技能等級的一半（官方規則），選單裡直接把上限標出來。 */
  if (state.sageAutoSpell) {
    const picks = (typeof sageAutoSpellChoices === 'function' ? sageAutoSpellChoices() : [])
      .slice().sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
    const cur = state.sageAutoSpellId || '';
    const curSk = cur ? SKILLS[cur] : null;
    html += `<div class="skill-job-section expanded">
      <div class="skill-job-header">📘 自動念咒<span class="skill-job-tier">可用到 Lv${Math.max(1, Math.floor(state.sageAutoSpell.lv / 2))}</span></div>
      <div class="skill-list">
        <div class="skill-row learned">
          <div class="skill-info">
            <div class="skill-name">選一個要自動施放的魔法</div>
            <div class="skill-desc">從已學會的魔法裡挑一個，發動等級不會超過自動念咒等級的一半。</div>
            <div class="skill-cost">
              <select onchange="doSetSageAutoSpell(this.value)">
                <option value=""${cur ? '' : ' selected'}>（沒有選擇魔法）</option>
                ${picks.map(sk => `<option value="${sk.id}"${sk.id === cur ? ' selected' : ''}>${sk.name}（發動 Lv${sk.maxLv}）</option>`).join('')}
              </select>
              ${curSk ? `　目前：<b>${curSk.name}</b> Lv${sageAutoSpellLv(cur)}` : ''}
            </div>
          </div>
        </div>
      </div></div>`;
  }

  html += '</div>';
  el.innerHTML = html;
}

/* 賢者的肯貝特武器附魔面板（#71）：官方是消耗道具的主動技，
   使用者 2026-08-10 指定改成自動戰鬥分頁上的設定，選了就自動維持。
   元素更換已由 T9 還原成主動技（放技能欄），不在這裡。 */
const SAGE_ELEMENTS = [['fire', '火'], ['water', '水'], ['wind', '風'], ['earth', '地']];
function sageConverterHtml() {
  /* 肯貝特開放全職業（使用者 2026-12-22）：賢者系扣靈礦石／1000z、可以製作；其他職業扣肯貝特道具 */
  const sage = !!state.elementConverter;
  const cur = state.converterElement || '';
  // 非賢者：手上（含倉庫）沒有肯貝特、也沒設定時不佔版面
  if (!sage && !cur && !SAGE_ELEMENTS.some(([k]) => converterQty(k) > 0)) return '';
  const opt = (val, label) => `<option value="${val}"${cur === val ? ' selected' : ''}>${label}</option>`;
  const label = (k, n) => sage ? `${n}屬性（消耗${ITEMS[SAGE_CONVERTER_ORE[k]].name}，不足則付 1000z）`
    : `${n}屬性（消耗${n}肯貝特，持有 ${converterQty(k)}）`;
  let html = `<div class="ab-section"><h4 class="ab-section-title">🔮 肯貝特武器附魔</h4>
    <div class="ab-config-row">
      <label class="ab-config-label">自動維持</label>
      <select class="ab-select" onchange="setSageConverter(this.value)">
        ${opt('', '不使用')}${SAGE_ELEMENTS.map(([k, n]) => opt(k, label(k, n))).join('')}
      </select>
    </div>
    <div class="ab-info-text">選定後會自動維持 ${CONVERTER_SEC / 60} 分鐘的武器屬性（只影響普通攻擊）。自己放屬性附加時不會被搶走。${sage ? '' : `肯貝特先找背包再找倉庫；道具商人有賣（${(CONVERTER_PRICE / 10000)} 萬z），也可以請帳號裡的賢者做好放進倉庫。`}</div>`;
  if (sage) {
    html += `<div class="ab-config-row">
      <label class="ab-config-label">製作肯貝特</label>
      <select class="ab-select" id="conv-craft-el">${SAGE_ELEMENTS.map(([k, n]) => `<option value="${k}">${n}肯貝特（持有 ${converterQty(k)}）</option>`).join('')}</select>
      <input type="number" class="shop-buy-qty" id="conv-craft-qty" value="10" min="1" max="9999" style="width:60px">
      <button class="btn-small" onclick="craftConverter(document.getElementById('conv-craft-el').value,+document.getElementById('conv-craft-qty').value);renderAutoBattleTab();renderTopBar()">製作</button>
    </div>
    <div class="ab-info-text">每個用 1 顆對應的靈礦石（先找背包再找倉庫，沒有就付 ${CONVERTER_CRAFT_GOLD}z），一定成功。做好的放進倉庫，帳號裡其他角色就能用，也能拿去交易所賣。</div>`;
  }
  return html + '</div>';
}
function setSageConverter(el) {
  state.converterElement = el || null;
  state._converterWarned = false;
  saveGame();
  renderAutoBattleTab();
}
function doSetSageAutoSpell(skillId) {
  if (typeof setSageAutoSpell !== 'function') return;
  setSageAutoSpell(skillId || null);
  renderSkillsTab();
  if (typeof renderAll === 'function') renderAll();
}

function doSetPlagiarism(skillId) {
  if (typeof setPlagiarismSkill !== 'function') return;
  setPlagiarismSkill(skillId || null);
  renderSkillsTab();
  if (typeof renderAll === 'function') renderAll();
}

// 切換職業技能區塊的展開/收合
function toggleJobSection(jobId) {
  expandedJobs[jobId] = !expandedJobs[jobId];
  renderSkillsTab();
}

/* 畫面上的技能按鈕列已移除（#101，使用者 2026-08-15 指定
   「將畫面上的各種技能取消 只在自動戰鬥畫面設定就好」）。
   技能全部改由自動戰鬥分頁設定：攻擊技能兩個下拉、輔助技能各自的勾選框。
   castSkill() 本身沒有動，卡片自動念咒、技能連段那些內部呼叫照舊。 */

/* ---------------- 成就（2026-11-14 曾改名支線，2026-11-20 改回成就）＋每日／每週任務 ---------------- */
let sideQuestShowAll = false;
function setSideQuestShowAll(v) { sideQuestShowAll = v; renderQuestsTab(); }

// 由 checkAchievements() 達成時回呼
function onAchievementUnlocked(list) {
  const first = list[0];
  const extra = list.length > 1 ? `（+${list.length - 1}）` : '';
  showToast(`🏆 達成成就「${first.name}」${extra}`);
  if (activeTab === 'quests') renderQuestsTab();
  renderTopBar();
}

function periodQuestHtml() {
  if (typeof periodQuestList !== 'function') return '';
  const block = (type, title) => {
    const rows = periodQuestList(type).map(x => {
      const ready = !x.claimed && x.have >= x.goal;
      return `<div class="acv-row ${x.claimed ? 'claimed' : ready ? 'done ready' : ''}">
        <div class="acv-icon">${type === 'd' ? '📅' : '🗓️'}</div>
        <div class="acv-body">
          <div class="acv-name">${shopEsc(x.name)}${x.claimed ? ' <span class="acv-check">✔</span>' : ''}</div>
          <div class="acv-bar"><div class="acv-bar-fill" style="width:${Math.min(100, x.have / x.goal * 100)}%"></div></div>
        </div>
        <div class="acv-side"><div class="acv-count">${x.have.toLocaleString()} / ${x.goal.toLocaleString()}</div>
          ${ready ? `<button class="btn-small active" onclick="claimPeriodQuest('${type}','${x.id}');renderQuestsTab();renderTopBar();">領取 💎 ${x.pts}</button>` : `<div class="acv-reward">${x.claimed ? '已領取' : '💎 ' + x.pts}</div>`}
          ${!ready && !x.claimed && typeof PERIOD_QUEST_GO !== 'undefined' && PERIOD_QUEST_GO[x.kind] ? `<button class="btn-small" onclick="periodQuestGo('${x.kind}')">${PERIOD_QUEST_GO[x.kind].label}</button>` : ''}</div>
      </div>`;
    }).join('');
    return `<h3 class="panel-title">${title}</h3><div class="acv-list">${rows}</div>`;
  };
  return killPointHtml() + block('d', '📅 每日任務') + block('w', '🗓️ 每週任務（週一更新）');
}

/* 掛機點數：今天的擊殺進度（自動入帳，不用領） */
function killPointHtml() {
  const k = killsToday(), full = KILL_POINT_DAILY_CAP / KILL_POINT_EACH * KILL_POINT_EVERY;
  return `<h3 class="panel-title">💎 掛機點數</h3><div class="acv-list"><div class="acv-row ${k >= full ? 'claimed' : ''}">
      <div class="acv-icon">⚔️</div>
      <div class="acv-body">
        <div class="acv-name">每打倒 ${KILL_POINT_EVERY.toLocaleString()} 隻魔物得 ${KILL_POINT_EACH} ${CASH_POINT_NAME}${k >= full ? ' <span class="acv-check">✔</span>' : ''}</div>
        <div class="acv-desc">全帳號合計，離線也算，自動入帳</div>
        <div class="acv-bar"><div class="acv-bar-fill" style="width:${Math.min(100, k / full * 100)}%"></div></div>
      </div>
      <div class="acv-side"><div class="acv-count">${Math.min(k, full).toLocaleString()} / ${full.toLocaleString()}</div>
        <div class="acv-reward">💎 ${killPointsToday()} / ${KILL_POINT_DAILY_CAP}</div></div>
    </div></div>`;
}

function periodQuestGo(kind) {
  const g = PERIOD_QUEST_GO[kind];
  if (!g) return;
  if (g.open === 'cash') { openCashShopModal(); return; }
  if (g.open === 'hunt') { setQuestSub('hunt'); return; }
  if (goToHubNpc(g.npc)) {
    showToast(isHubTown(state.mapId) ? '走向' + (townNpc(g.npc) || {}).name : '前往主城…');
    tabRedraw();
  } else showToast('現在沒辦法前往（看戰鬥訊息）');
}

function sideQuestHtml() {
  if (typeof ACHIEVEMENTS === 'undefined') return '';
  const rows = ACHIEVEMENTS.map(a => {
    const cur = achievementProgress(a);
    return { a, cur, done: acvDone(a), ratio: Math.min(1, cur / a.goal) };
  }).filter(r => sideQuestShowAll || !r.done);
  // 未完成的排前面，差最少就達成的排最前
  rows.sort((x, y) => (x.done !== y.done) ? (x.done ? 1 : -1) : y.ratio - x.ratio);
  const shown = sideQuestShowAll ? rows : rows.slice(0, 8);
  const nDone = acvDoneCount();
  let html = `<h3 class="panel-title">🏆 成就 <span class="acv-cat-n">${nDone} / ${ACHIEVEMENTS.length}</span></h3>
    <div class="empty-hint">達成條件自動完成、發鋅幣。${sideQuestShowAll ? '' : '只列最接近完成的 8 項。'}
    <label class="auto-toggle"><input type="checkbox" ${sideQuestShowAll ? 'checked' : ''} onchange="setSideQuestShowAll(this.checked)"> 全部（含已完成）</label></div><div class="acv-list">`;
  shown.forEach(r => {
    const a = r.a;
    html += `<div class="acv-row ${r.done ? 'done' : ''} tier-${Math.min(a.tier || 1, 5)}">
      <div class="acv-icon">${a.icon}</div>
      <div class="acv-body">
        <div class="acv-name">${a.name}${r.done ? ' <span class="acv-check">✔</span>' : ''}</div>
        <div class="acv-desc">${a.desc}${acvShared(a) ? '<span class="acv-shared">全帳號一次</span>' : ''}</div>
        <div class="acv-bar"><div class="acv-bar-fill" style="width:${r.ratio * 100}%"></div></div>
      </div>
      <div class="acv-side">
        <div class="acv-count">${Math.min(r.cur, a.goal).toLocaleString()} / ${a.goal.toLocaleString()}</div>
        <div class="acv-reward">${a.reward.gold ? `💰 ${a.reward.gold.toLocaleString()}` : ''}</div>
      </div>
    </div>`;
  });
  return html + '</div>';
}

/* ---------------- 圖鑑分頁 ---------------- */
const CODEX_PAGE_SIZE = 60;
const RACE_LABELS = {
  plant: '植物', insect: '昆蟲', brute: '動物', formless: '無形', fish: '魚貝',
  undead: '不死', humanoid: '人型', demon: '惡魔', dragon: '龍族', angel: '天使'
};
const SIZE_LABELS = { small: '小型', medium: '中型', large: '大型' };
const ITEM_TYPE_LABELS = {
  weapon: '武器', armor: '防具', consumable: '消耗品', ammo: '箭矢',
  material: '素材', etc: '雜物', card: '卡片'
};
let codexView = 'mon';      // mon | card | item
let codexFilter = 'all';    // all | found | missing
let codexSearch = '';
let codexSearchRaw = '';
let codexPage = 0;
let codexOpenId = null;
let codexJobFilter = false;  // 只顯示本職業裝得上的裝備

/* 分類篩選（#138）。圖鑑一頁 60 格、道具有一千四百多筆，只有「已發現／未發現」
   根本翻不完——使用者要的是按類別收斂。三個分頁各有自己的一組分類，
   所以 `codexCat` 也是**每個分頁各記一份**，切回來還在原來的分類上。

   `test` 收的是那一列的 id，回傳真假。寫成函式而不是欄位比對，是因為三種分頁
   要看的欄位根本不同（怪看 isBoss、卡看 slot、道具看 type + armorType）。 */
/* 圖鑑套裝分頁：只列有實作效果的；成員全收藏算「已發現」 */
let _codexSetCache = null;
function codexSetDefs() {
  if (_codexSetCache) return _codexSetCache;
  const nameOf = i => (CARDS[i] && CARDS[i].name) || (ITEMS[i] && ITEMS[i].name) || i;
  const out = {};
  const add = (id, name, members, bonus) => {
    if (!bonus || !Object.keys(bonus).length) return;
    const cards = members.every(m => (Array.isArray(m) ? m : [m]).every(i => CARDS[i]));
    const mem = members.map(m => (Array.isArray(m) ? m : [m]));
    out[id] = { id, name, mem, bonus, cards, names: mem.map(a => [...new Set(a.map(nameOf))].join('／')) };
  };
  for (const [id, d] of Object.entries(typeof EQUIP_SETS !== 'undefined' ? EQUIP_SETS : {})) if (d.items) add(id, d.name, d.items, d.bonus);
  if (typeof comboSetDefs === 'function') comboSetDefs().forEach(c => {
    if (!comboFxText(c.entries)) return;
    const mem = c.members.map(m => (Array.isArray(m) ? m : [m]));
    out[c.id] = { id: c.id, name: c.name, mem, bonus: c.bonus, entries: c.entries, cards: c.cards, names: mem.map(a => [...new Set(a.filter(i => ITEMS[i] || CARDS[i]).map(nameOf))].join('／')) };
  });
  return (_codexSetCache = out);
}
/* 搭配套裝的效果字：去掉搭配條件後的效果，用跟卡片說明同一套產生 */
function comboFxText(entries) {
  return entries ? describeCardBonus(entries).join('、') : '';
}
function codexSetCell(r, book) {
  const d = codexSetDefs()[r.id];
  const fx = d.entries ? comboFxText(d.entries) : Object.entries(d.bonus).map(([k, v]) => formatCardBonus(k, v, d.bonus)).filter(Boolean).join('、');
  const mem = d.mem.map((a, i) => `<span class="${a.some(x => book.item[x]) ? '' : 'dim'}">${shopEsc(d.names[i])}</span>`).join('＋');
  return `<div class="set-item${r.found ? ' on' : ''}">
    <div class="set-head">${d.cards ? '🃏' : '🧩'} ${shopEsc(d.name)} <span class="set-count">(${d.mem.length} 件)</span></div>
    <div class="set-miss">${mem}</div><div class="set-fx">${shopEsc(fx)}</div></div>`;
}
const CODEX_CATS = {
  set: [
    { k: 'all', label: '全部' },
    { k: 'equip', label: '裝備套裝', test: id => !codexSetDefs()[id].cards },
    { k: 'card', label: '套卡', test: id => codexSetDefs()[id].cards },
  ],
  mon: [
    { k: 'all', label: '全部' },
    { k: 'normal', label: '普通怪', test: id => !MONSTERS[id].isBoss },
    /* MVP 與迷你王分開列（#147）：兩者在遊戲裡已經是兩個獨立的勾選模式，
       圖鑑再混成一格「BOSS」的話，玩家查「這張圖有什麼迷你王」還是得自己認。 */
    { k: 'mvp', label: 'MVP', test: id => !!MONSTERS[id].isMvp },
    { k: 'mini', label: '迷你王', test: id => !!MONSTERS[id].isBoss && !MONSTERS[id].isMvp },
  ],
  card: [
    { k: 'all', label: '全部' },
    { k: 'weapon', label: '武器', test: id => (CARDS[id] || {}).slot === 'weapon' },
    { k: 'armor', label: '鎧甲', test: id => (CARDS[id] || {}).slot === 'armor' },
    { k: 'shield', label: '盾牌', test: id => (CARDS[id] || {}).slot === 'shield' },
    { k: 'headgear', label: '頭飾', test: id => (CARDS[id] || {}).slot === 'headgear' },
    { k: 'garment', label: '肩披', test: id => (CARDS[id] || {}).slot === 'garment' },
    { k: 'footgear', label: '鞋子', test: id => (CARDS[id] || {}).slot === 'footgear' },
    { k: 'accessory', label: '飾品', test: id => (CARDS[id] || {}).slot === 'accessory' },
  ],
  item: [
    { k: 'all', label: '全部' },
    { k: 'weapon', label: '武器', test: id => ITEMS[id].type === 'weapon' },
    // 飾品在資料上是 armor 底下的一種 armorType，要先從防具裡挑出來
    { k: 'armor', label: '防具', test: id => ITEMS[id].type === 'armor' && ITEMS[id].armorType !== 'accessory' },
    { k: 'accessory', label: '飾品', test: id => ITEMS[id].type === 'armor' && ITEMS[id].armorType === 'accessory' },
    // 箭矢歸消耗品：它會被打完，玩家找它的心情跟找藥水一樣
    { k: 'consumable', label: '消耗品', test: id => ITEMS[id].type === 'consumable' || ITEMS[id].type === 'ammo' },
    // 其餘一律算素材（含少數 type 沒歸類乾淨的）
    { k: 'material', label: '素材', test: id => !['weapon', 'armor', 'consumable', 'ammo'].includes(ITEMS[id].type) },
  ],
};
let codexCat = { mon: 'all', card: 'all', item: 'all' };
function setCodexView(v) {
  codexView = v; codexPage = 0; codexOpenId = null;
  renderCodexTab();
}
function setCodexFilter(f) { codexFilter = f; codexPage = 0; renderCodexTab(); }
function setCodexJobFilter(v) { codexJobFilter = v; codexPage = 0; renderCodexTab(); }
function setCodexCat(k) { codexCat[codexView] = k; codexPage = 0; renderCodexTab(); }
// 目前分頁的分類列，順便標出每一類有幾筆（0 筆的直接讓玩家看得出來，不必點進去）
function codexCatBar(ids) {
  const cats = CODEX_CATS[codexView] || [];
  const cur = codexCat[codexView] || 'all';
  return '<div class="codex-cats">' + cats.map(c => {
    const n = c.test ? ids.filter(c.test).length : ids.length;
    return `<button class="btn-small ${c.k === cur ? 'active' : ''} ${n ? '' : 'empty'}"
      onclick="setCodexCat('${c.k}')">${c.label} <span class="codex-cat-n">${n}</span></button>`;
  }).join('') + '</div>';
}
function codexCatFilter(ids) {
  const cur = codexCat[codexView] || 'all';
  const c = (CODEX_CATS[codexView] || []).find(x => x.k === cur);
  return (!c || !c.test) ? ids : ids.filter(c.test);
}
// ── 武器/防具 細分勾選 ──
const WEAPON_SUBS = [
  {k:'sword', label:'單手劍'}, {k:'tsword', label:'雙手劍'}, {k:'dagger', label:'短劍'},
  {k:'katar', label:'拳刃'}, {k:'axe1', label:'單手斧'}, {k:'axe2', label:'雙手斧'},
  {k:'mace', label:'鈍器'}, {k:'spear', label:'長矛'}, {k:'bow', label:'弓'},
  {k:'book', label:'書'}, {k:'rod', label:'法杖'}, {k:'knuckle', label:'拳套'},
  {k:'whip', label:'鞭'}, {k:'instrument', label:'樂器'},
  {k:'pistol', label:'手槍'}, {k:'rifle', label:'步槍'}, {k:'shotgun', label:'霰彈槍'},
  {k:'gatling', label:'機關槍'}, {k:'grenade', label:'榴彈砲'},
];
const ARMOR_SUBS = [
  {k:'headgear', label:'頭飾'}, {k:'garment', label:'披肩'}, {k:'footgear', label:'鞋子'},
  {k:'shield', label:'盾牌'}, {k:'leather', label:'鎧甲'},
];
let codexWeaponSubs = new Set();
let codexArmorSubs = new Set();
function toggleCodexWeaponSub(k){ if(codexWeaponSubs.has(k)) codexWeaponSubs.delete(k); else codexWeaponSubs.add(k); codexPage=0; renderCodexTab(); }
function toggleCodexArmorSub(k){ if(codexArmorSubs.has(k)) codexArmorSubs.delete(k); else codexArmorSubs.add(k); codexPage=0; renderCodexTab(); }
function clearCodexSubFilter(){ codexWeaponSubs.clear(); codexArmorSubs.clear(); codexPage=0; renderCodexTab(); }
function codexSubBar(ids){
  const curCat = codexCat[codexView] || 'all';
  if(curCat==='weapon'){
    return '<div class="codex-cats codex-sub">'
      + WEAPON_SUBS.map(s=>{
        const n = ids.filter(id=> (ITEMS[id].weaponCat||ITEMS[id].weaponType)===s.k).length;
        const ck = codexWeaponSubs.has(s.k);
        return `<label class="codex-sub-check ${n?'':'empty'}" title="${n} 件"><input type="checkbox" ${ck?'checked':''} onchange="toggleCodexWeaponSub('${s.k}')"> ${s.label} <span class="codex-cat-n">${n}</span></label>`;
      }).join('') + (codexWeaponSubs.size? `<button class="btn-small ghost" onclick="clearCodexSubFilter()">清除</button>`:'') + '</div>';
  }
  if(curCat==='armor'){
    return '<div class="codex-cats codex-sub">'
      + ARMOR_SUBS.map(s=>{
        const n = ids.filter(id=> ITEMS[id].armorType===s.k).length;
        const ck = codexArmorSubs.has(s.k);
        return `<label class="codex-sub-check ${n?'':'empty'}" title="${n} 件"><input type="checkbox" ${ck?'checked':''} onchange="toggleCodexArmorSub('${s.k}')"> ${s.label} <span class="codex-cat-n">${n}</span></label>`;
      }).join('') + (codexArmorSubs.size? `<button class="btn-small ghost" onclick="clearCodexSubFilter()">清除</button>`:'') + '</div>';
  }
  return '';
}
function codexSubFilter(ids){
  const curCat = codexCat[codexView] || 'all';
  if(curCat==='weapon' && codexWeaponSubs.size){
    return ids.filter(id=> codexWeaponSubs.has(ITEMS[id].weaponCat||ITEMS[id].weaponType));
  }
  if(curCat==='armor' && codexArmorSubs.size){
    return ids.filter(id=> codexArmorSubs.has(ITEMS[id].armorType));
  }
  return ids;
}
function setCodexPage(p) { codexPage = p; renderCodexTab(); }
/* ---------------- 搜尋框與注音輸入 ----------------

   三個搜尋框（圖鑑／背包／倉庫）都是「打一個字 → 整個分頁 innerHTML 重畫」，
   而重畫會把 <input> 本身換成新的元素。**中文輸入法組字到一半被換掉就會斷**：
   打「ㄨㄛˇ」時每按一鍵都觸發 input 事件，輸入框被換掉，組字狀態跟著沒了，
   畫面上只留下已經送出的注音符號（使用者回報的「只能出現 ㄨㄧㄛㄟ」）。

   解法是組字期間不重畫：input 事件帶 `isComposing`，為 true 就直接跳過；
   等 compositionend（選完字送出）再重畫一次。英數輸入不受影響——那條路
   從頭到尾 isComposing 都是 false。 */
function imeComposing(ev) {
  return !!(ev && (ev.isComposing || (ev.nativeEvent && ev.nativeEvent.isComposing)));
}
// 重畫之後把游標接回輸入框，不然每打一個字都要重點一次
function refocusSearch(id) {
  const box = document.getElementById(id);
  if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
}

function onCodexSearch(v, ev) {
  if (imeComposing(ev)) return;
  /* 畫面留玩家打的大小寫；比對才轉小寫。以前直接把小寫寫回輸入框，英文大寫一打就消失。 */
  codexSearchRaw = String(v || '');
  codexSearch = codexSearchRaw.trim().toLowerCase();
  codexPage = 0;
  renderCodexTab();
  refocusSearch('codex-search');
}
function toggleCodexDetail(id) {
  const opening = codexOpenId !== id;
  codexOpenId = opening ? id : null;
  renderCodexTab();
  /* 詳情面板插在格子牆的**上方**，所以在清單下半部點一個道具，
     展開的內容會落在畫面外，要自己往上捲才看得到。點完直接帶過去。

     **不用 scrollIntoView()**：捲動容器是 .tab-content，實測那支在這個版面上
     不會動（詳情停在容器上方 1,075px），改成直接算位移設 scrollTop。 */
  if (opening) {
    const pane = document.querySelector('.tab-content');
    const el = document.querySelector('#tab-codex .codex-detail');
    // 直接指定 scrollTop，不用 scrollTo({behavior:'smooth'})——那支在這個版面上同樣不動
    if (pane && el) pane.scrollTop = Math.max(0, el.offsetTop - pane.offsetTop);
  }
}

function codexBar(label, found, total) {
  const p = total ? (found / total * 100) : 0;
  return `<div class="codex-prog">
    <div class="codex-prog-head"><span>${label}</span><span>${found} / ${total}　${p.toFixed(1)}%</span></div>
    <div class="bar-track"><div class="bar-fill codex-prog-fill" style="width:${p}%"></div></div>
  </div>`;
}

function renderCodexTab() {
  const el = document.getElementById('tab-codex');
  if (!el || !state) return;

  const pool = getCodexPool();
  const book = codexShared();
  const prog = getCodexProgress();

  if (codexView === 'hidden') codexView = 'item';   // 隱藏圖鑑 2026-11-16 拿掉，內容併進道具／卡片分頁

  // 依目前分頁組出清單，並套用搜尋/篩選
  let rows;
  // 分類列要顯示**各類的總數**，所以算數量用的是還沒篩過的全表
  const allIds = codexView === 'mon' ? pool.monsters
    : codexView === 'card' ? pool.cards.concat(pool.cardsExtra || [])   // 卡冊限定卡排後面，不算進收集總數
    : codexView === 'set' ? Object.keys(codexSetDefs())
    : pool.items.concat(pool.gacha || []);   // 只有箱子／轉蛋開得到的排在後面，不算進收集總數
  const catBar = codexCatBar(allIds);
  let ids = codexCatFilter(allIds);
  const subBar = codexSubBar(ids);
  ids = codexSubFilter(ids);
  if (codexView === 'mon') {
    rows = ids.map(id => ({ id, name: MONSTERS[id].name, found: !!book.seen[id] }));
  } else if (codexView === 'card') {
    rows = ids.map(id => ({ id, name: (CARDS[id] || ITEMS[id]).name, found: !!book.item[id] }));
  } else if (codexView === 'set') {
    const sd = codexSetDefs();
    /* 搜尋也比對成員名稱：查「這張卡有沒有套卡」 */
    rows = ids.map(id => ({ id, name: sd[id].name + ' ' + sd[id].names.join(' '), found: sd[id].mem.every(a => a.some(x => book.item[x])) }));
  } else {
    rows = ids.map(id => ({ id, name: ITEMS[id].name, found: !!book.item[id] }));
  }
  if (codexFilter === 'found') rows = rows.filter(r => r.found);
  else if (codexFilter === 'missing') rows = rows.filter(r => !r.found);
  /* 搜尋不再限制「已發現」（使用者 2026-08-15 指定全開放）。
     舊規則是為了不讓玩家用搜尋框偷看還沒遇到的內容，但圖鑑的定位已經
     從「收集紀錄」改成「查東西在哪打」——查不到還沒發現的東西就等於沒用。 */
  if (codexSearch) rows = rows.filter(r => (r.name || '').toLowerCase().includes(codexSearch));

  /* 職業篩選（使用者 2026-08-22 指定）：武器/防具分頁可只顯示本職業裝得上的裝備 */
  if (codexView === 'item' && codexJobFilter) {
    rows = rows.filter(r => {
      const d = ITEMS[r.id];
      if (!d) return false;
      if (d.type !== 'weapon' && d.type !== 'armor') return true;
      return !equipBlockReason(r.id);
    });
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / CODEX_PAGE_SIZE));
  if (codexPage >= totalPages) codexPage = totalPages - 1;
  const pageRows = rows.slice(codexPage * CODEX_PAGE_SIZE, (codexPage + 1) * CODEX_PAGE_SIZE);

  /* 箱子限定裝（例如英雄魔杖-LT）沒有怪掉、商店也不賣，不進收集進度的分母。
     有打搜尋字時才另外列出，最多 240 筆，避免把兩萬件雜物算進進度條。 */
  let outRows = [];
  if (codexSearch && (codexView === 'card' || codexView === 'item')) {
    const inPool = new Set(allIds);
    for (const id in ITEMS) {
      if (inPool.has(id) || id === 'old_card_album_') continue;   // 同名、拿不到也打不開的老舊收集冊
      const isCard = !!CARDS[id];
      if (codexView === 'card' ? !isCard : isCard) continue;
      if (!(ITEMS[id].name || '').toLowerCase().includes(codexSearch)) continue;
      const f = !!book.item[id];
      if (codexFilter === 'found' && !f) continue;
      if (codexFilter === 'missing' && f) continue;
      outRows.push({ id: id, name: ITEMS[id].name, found: f });
    }
    outRows.sort((a, b) => {
      const aLt = /-lt/i.test(a.name || '') ? 0 : 1;
      const bLt = /-lt/i.test(b.name || '') ? 0 : 1;
      if (aLt !== bLt) return aLt - bLt;
      return (a.name || '').localeCompare(b.name || '', 'zh-Hant');
    });
    if (outRows.length > 240) outRows.length = 240;
  }

  let html = `<h3 class="panel-title">📕 圖鑑 <span class="acv-cat-n">全帳號共用</span></h3>
    <div class="codex-progress">
      ${codexBar('👾 怪物', prog.monsters.found, prog.monsters.total)}
      ${codexBar('🃏 卡片', prog.cards.found, prog.cards.total)}
      ${codexBar('🎒 道具', prog.items.found, prog.items.total)}
    </div>
    <div class="codex-tabs">
      <button class="btn-small ${codexView === 'mon' ? 'active' : ''}" onclick="setCodexView('mon')">👾 怪物</button>
      <button class="btn-small ${codexView === 'card' ? 'active' : ''}" onclick="setCodexView('card')">🃏 卡片</button>
      <button class="btn-small ${codexView === 'item' ? 'active' : ''}" onclick="setCodexView('item')">🎒 道具</button>
      <button class="btn-small ${codexView === 'set' ? 'active' : ''}" onclick="setCodexView('set')">🧩 套裝</button>
    </div>

    <div class="codex-controls">
      <input id="codex-search" class="codex-search" type="text" placeholder="搜尋名稱，找到就能看到去哪裡打…"
        value="${codexSearchRaw.replace(/"/g, '&quot;')}" oninput="onCodexSearch(this.value, event)">
      ${codexView === 'item' ? `<label style="display:inline-flex;align-items:center;gap:4px;margin-left:8px;cursor:pointer;">
        <input type="checkbox" ${codexJobFilter ? 'checked' : ''} onchange="setCodexJobFilter(this.checked);" style="accent-color:var(--gold);">
        只顯示本職業
      </label>` : ''}
      <div class="codex-filters">
        <button class="btn-small ${codexFilter === 'all' ? 'active' : ''}" onclick="setCodexFilter('all')">全部</button>
        <button class="btn-small ${codexFilter === 'found' ? 'active' : ''}" onclick="setCodexFilter('found')">已發現</button>
        <button class="btn-small ${codexFilter === 'missing' ? 'active' : ''}" onclick="setCodexFilter('missing')">未發現</button>
      </div>
    </div>
    ${catBar}${subBar}`;

  if (codexOpenId) html += renderCodexDetail(codexOpenId);

  if (!pageRows.length && !outRows.length) {
    html += '<div class="empty-hint">沒有符合條件的項目。</div>';
  } else if (pageRows.length) {
    html += codexView === 'set' ? '<div class="codex-set-list">' : '<div class="codex-grid">';
    pageRows.forEach(r => {
      html += (codexView === 'mon') ? codexMonCell(r, book)
        : (codexView === 'set') ? codexSetCell(r, book)
        : codexItemCell(r, book);
    });
    html += '</div>';
  }

  if (outRows.length) {
    html += `<div class="codex-detail-sec">🔍 圖鑑收集範圍外 ${outRows.length >= 240 ? '240+' : outRows.length} 件`
      + `<span class="codex-sec-hint">沒有怪會掉、商店也沒賣，只能開箱子；不列入上面的收集進度</span></div>`;
    const shown = outRows.length <= 120 ? outRows : outRows.slice(0, 60);
    html += '<div class="codex-grid">';
    shown.forEach(r => { html += codexItemCell(r, book); });
    html += '</div>';
    if (shown.length < outRows.length) html += '<div class="empty-hint">只列出前 60 件，再打細一點可以縮小範圍。</div>';
  }

  if (totalPages > 1) {
    html += '<div class="codex-pager">';
    html += `<button class="btn-small" ${codexPage === 0 ? 'disabled' : ''} onclick="setCodexPage(${codexPage - 1})">‹ 上一頁</button>`;
    html += `<span class="codex-pager-info">${codexPage + 1} / ${totalPages}　（共 ${rows.length} 筆）</span>`;
    html += `<button class="btn-small" ${codexPage >= totalPages - 1 ? 'disabled' : ''} onclick="setCodexPage(${codexPage + 1})">下一頁 ›</button>`;
    html += '</div>';
  }

  el.innerHTML = html;
}

/* 圖鑑全開放（使用者 2026-08-15 指定）：樣子、出沒地、掉寶一律看得到，
   `found` 只剩下「已收藏」的標記與進度條的分子，不再遮蔽任何內容。
   舊版沒發現的格子是剪影 + ？？？，那讓圖鑑沒辦法拿來找東西。 */
function codexMonCell(r, book) {
  const d = MONSTERS[r.id];
  const kills = book.mon[r.id] || 0;
  const elemIcon = ELEMENT_ICONS[d.element] || '⚪';
  return `<div class="codex-cell ${codexOpenId === r.id ? 'open' : ''} ${r.found ? '' : 'unfound'}" onclick="toggleCodexDetail('${r.id}')">
    <img class="codex-icon" src="${monsterImgSrc(r.id)}" alt="${d.name}" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">
    <div class="codex-cell-name">${d.name}</div>
    <div class="codex-cell-sub">Lv.${d.level || '?'} ${elemIcon}</div>
    <div class="codex-cell-count ${kills ? '' : 'zero'}">${kills ? '☠ ' + kills : '未遇過'}</div>
  </div>`;
}

function codexItemCell(r, book) {
  const d = ITEMS[r.id];
  const got = book.item[r.id] || 0;
  const sub = CARDS[r.id] ? (CARDS[r.id].slot === 'weapon' ? '武器卡' : CARDS[r.id].slot === 'armor' ? '防具卡' : '卡片')
                          : (ITEM_TYPE_LABELS[d.type] || d.type || '');
  return `<div class="codex-cell ${codexOpenId === r.id ? 'open' : ''} ${got ? '' : 'unfound'}" onclick="toggleCodexDetail('${r.id}')">
    <img class="codex-icon" src="${itemImgSrc(r.id)}" alt="${d.name}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(d))}'">
    <div class="codex-cell-name">${getItemDisplayName(r.id)}</div>
    <div class="codex-cell-sub">${sub}</div>
    <div class="codex-cell-count ${got ? '' : 'zero'}">${got ? '×' + got : '未取得'}</div>
  </div>`;
}

/* 圖鑑上點「前往」直接換圖並切到地圖分頁——這是整個改造的重點，
   不然玩家查到「這東西在比芙羅斯特原野」還得自己回地圖分頁翻王國→區域→地圖三層下拉。 */
function codexGoToMap(mapId) {
  const m = MAPS.find(x => x.id === mapId);
  if (!m) return;
  // 在世界地圖上選好，玩家自己決定要不要出發
  openWorldMap(mapId);
}

// 一行「哪張圖、出現率多少、可以直接去」
/* 「12 分 34 秒」。頭目的擊殺耗時動輒幾十分鐘，秒數直接印出來看不出量級 */
function formatKillTime(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return s + ' 秒';
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} 分 ${r} 秒` : `${m} 分`;
}
/* 頭目擊殺耗時（#137）：離線結算靠這個數字決定打不打得動，所以要看得到 */
function bossTimeHtml(id, def) {
  if (!def || !def.isBoss) return '';
  const rec = (typeof bossKillRecord === 'function') ? bossKillRecord(id) : null;
  const body = (!rec || !(rec.bestMs > 0))
    ? `<span class="codex-bt-none" title="離線掛機只會遇到你實際擊敗過的頭目">尚未擊敗（離線不會遇到）</span>`
    : `最佳 <b>${formatKillTime(rec.bestMs)}</b>　最近 ${formatKillTime(rec.lastMs)}`;
  return `<div class="codex-boss-time" title="最佳＝歷史最快；離線結算用的是最佳紀錄">⏱️ ${body}</div>`;
}


function codexMapRow(m, extra) {
  /* MVP 那幾筆要標出來（#108）：牠們只在 BOSS 模式開著的時候才會出現，
     沒標的話玩家會以為前往之後站著就會遇到。 */
  const mvpTag = m.mvp ? '<span class="codex-spot-mvp" title="要在自動戰鬥頁面開啟 BOSS 模式才會出現">BOSS 模式</span>' : '';
  const pctTitle = m.mvp ? '開啟 BOSS 模式後，這張圖每次補怪抽到牠的機率' : '這張圖抽到牠的機率';
  return `<div class="codex-spot">
    <span class="codex-spot-name">${m.name}</span>
    <span class="codex-spot-pct" title="${pctTitle}">${m.pct < 1 ? m.pct.toFixed(1) : m.pct.toFixed(0)}%</span>
    ${mvpTag}
    ${extra || ''}
    <button class="codex-go" onclick="event.stopPropagation();codexGoToMap('${m.id}')">前往</button>
  </div>`;
}

// 掉落物的小 i：跟背包、商店同一個說明視窗（使用者 2026-12-19）
function dropInfoBtn(itemId) {
  return ITEMS[itemId] ? `<button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showItemInfo(event,'${itemId}')">ⓘ</button>` : '';
}
function codexFirstText(kind, id) {
  const f = codexFirst(kind, id);
  if (!f) return '<span class="dim">早期紀錄（當時沒記角色）</span>';
  return `<b>${shopEsc(f.name)}</b>　${new Date(f.at).toLocaleDateString('zh-TW')}`;
}
function renderCodexDetail(id) {
  const book = codexShared();
  if (codexView === 'mon') {
    const d = MONSTERS[id];
    if (!d) return '';
    const kills = book.mon[id] || 0;
    const maps = getMonsterMaps(id);
    const towerSpots = typeof TOWER_OPEN !== 'undefined' && TOWER_OPEN ? towerFloorTexts(id) : [];
    const drops = (d.drops || []).slice().sort((a, b) => b.chance - a.chance);
    const cd = (typeof MONSTER_CARD_DROPS !== 'undefined') ? MONSTER_CARD_DROPS[id] : null;
    const dropRows = drops.map(x => {
      const it = ITEMS[x.item];
      if (!it) return '';
      const got = book.item[x.item] || 0;
      return `<div class="codex-drop ${got ? 'got' : ''}">
        <img src="${itemImgSrc(x.item)}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(it))}'">
        ${dropInfoBtn(x.item)}<span class="codex-drop-name">${it.name}</span>
        <span class="codex-drop-rate">${(x.chance * 100).toFixed(2)}%</span>
        <span class="codex-drop-got" title="${got ? '拿過' : '還沒拿過'}">${got ? '✔' : '—'}</span>
      </div>`;
    }).join('');
    let cardRow = '';
    if (cd && (CARDS[cd.card] || ITEMS[cd.card])) {
      const cname = (CARDS[cd.card] || ITEMS[cd.card]).name;
      const got = book.item[cd.card] || 0;
      cardRow = `<div class="codex-drop card ${got ? 'got' : ''}">
        <img src="${itemImgSrc(cd.card)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
        ${dropInfoBtn(cd.card)}<span class="codex-drop-name">🃏 ${cname}</span>
        <span class="codex-drop-rate">${(cd.chance * 100).toFixed(2)}%</span>
        <span class="codex-drop-got" title="${got ? '拿過' : '還沒拿過'}">${got ? '✔' : '—'}</span>
      </div>`;
    }
    return `<div class="codex-detail">
      <button class="codex-detail-close" onclick="toggleCodexDetail('${id}')">✕</button>
      <div class="codex-detail-head">
        <img class="codex-detail-icon" src="${monsterImgSrc(id)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">
        <div>
          <div class="codex-detail-name">${d.name} <span class="codex-detail-lv">Lv.${d.level || '?'}</span></div>
          <div class="codex-detail-tags">
            <span>${ELEMENT_ICONS[d.element] || '⚪'} ${ELEMENT_NAMES[d.element] || d.element || '無'}</span>
            ${d.race ? `<span>${RACE_LABELS[d.race] || d.race}</span>` : ''}
            ${d.size ? `<span>${SIZE_LABELS[d.size] || d.size}</span>` : ''}
            ${d.isMvp ? '<span class="codex-mvp">MVP</span>'
              : (d.isBoss ? `<span class="codex-miniboss">${roamsAnywhere(id) ? '首領級' : '迷你王'}</span>` : '')}
          </div>
          <div class="codex-detail-kills">全帳號擊殺 <b>${kills.toLocaleString()}</b>${kills ? `（這個角色 ${(ensureCodex().mon[id] || 0).toLocaleString()}）` : ''}${bossTimeHtml(id, d)}</div>
          ${kills ? `<div class="codex-detail-kills">首個打倒：${codexFirstText('mon', id)}</div>` : ''}
        </div>
      </div>
      <div class="codex-detail-stats">
        <span>HP ${d.hp}</span><span title="官方 renewal：傷害 = ATK×(0.8~1.2) + STR + 等級">ATK ${Math.round(d.atk * 0.8 + (d.mobStr || 0) + (d.level || 0))}~${Math.round(d.atk * 1.2 + (d.mobStr || 0) + (d.level || 0))}</span><span title="硬防（比例減傷）＋軟防（固定扣血）">DEF ${d.def}${d.defSoft ? '+' + d.defSoft : ''}</span><span title="魔防：魔法傷害看的是這個，硬魔防比例減傷、軟魔防固定扣血">MDEF ${d.mdef || 0}${d.mdefSoft ? '+' + d.mdefSoft : ''}</span>
        <span>EXP ${d.exp}</span><span>JOB ${d.jobExp}</span>
      </div>
      <div class="codex-detail-sec">出沒地圖<span class="codex-sec-hint">照出現率排序，點「前往」直接過去</span></div>
      ${maps.some(m => m.mvp) ? '<div class="codex-sec-hint codex-mvp-note">標「BOSS 模式」的要先在自動戰鬥頁面開啟 BOSS 模式才會出現。</div>' : ''}
      <div class="codex-spots">${maps.map(m => codexMapRow(m)).join('') + towerSpots.map(x => `<div class="codex-spot"><span class="codex-spot-name">🗼 ${x}</span></div>`).join('')
        || '<div class="dim">目前無地圖配置</div>'}</div>
      <div class="codex-detail-sec">掉落物</div>
      <div class="codex-drops">${cardRow}${dropRows || (cardRow ? '' : '<div class="dim">沒有掉落物</div>')}</div>
    </div>`;
  }

  // 道具 / 卡片
  const d = ITEMS[id];
  if (!d) return '';
  const card = CARDS[id];
  const got = book.item[id] || 0;
  /* 來源改成「一行一個去處」：哪隻怪掉、掉落率多少、在哪張圖、出現率多少、直接去。
     以前只列到怪物就停了，玩家還得自己再查那隻怪在哪——而一隻怪平均出現在 3.4 張圖。 */
  const spots = getItemFarmSpots(id).slice(0, 15);
  const srcRows = spots.map(s => {
    const m = MONSTERS[s.mon];
    if (!m) return '';
    return `<div class="codex-spot ${s.mvp ? 'mvp' : ''}">
      <img class="codex-spot-icon" src="${monsterImgSrc(s.mon)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">
      <span class="codex-spot-mon">${s.mvp ? '👑' : ''}${m.name}<span class="codex-src-lv">Lv.${m.level || '?'}</span></span>
      <span class="codex-drop-rate" title="掉落率">${(s.dropChance * 100).toFixed(2)}%</span>
      <span class="codex-spot-name">${s.mapName}</span>
      <span class="codex-spot-pct" title="${s.mvp ? '需開啟 MVP 模式，開著時 20% 從該圖的 MVP 名單裡抽' : '這張圖抽到牠的機率'}">${s.spawnPct < 1 ? s.spawnPct.toFixed(1) : s.spawnPct.toFixed(0)}%</span>
      <button class="codex-go" onclick="event.stopPropagation();codexGoToMap('${s.mapId}')">前往</button>
    </div>`;
  }).join('') + getItemTowerSpots(id).slice(0, 10).map(s => `<div class="codex-spot">
      <img class="codex-spot-icon" src="${monsterImgSrc(s.mon)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">
      <span class="codex-spot-mon">${MONSTERS[s.mon].name}<span class="codex-src-lv">Lv.${MONSTERS[s.mon].level || '?'}</span></span>
      <span class="codex-drop-rate" title="掉落率">${(s.chance * 100).toFixed(2)}%</span>
      <span class="codex-spot-name">🗼 ${s.text}</span>
    </div>`).join('');
  const shopRows = Object.values(NPC_SHOPS)
    .filter(sh => (sh.items || []).includes(id))
    .map(sh => `<div class="codex-spot shop"><span class="codex-spot-mon">🏪 ${sh.name || '商店'}</span>
      <span class="codex-spot-name">${d.buyPrice ? d.buyPrice.toLocaleString() + ' 鋅幣' : '商店販售'}</span></div>`).join('');
  // 商城、每日簽到、卡冊（2026-11-08）：不在掉落表與商店裡的取得管道
  const otherRows = codexOtherSourcesHtml(id);
  const statBits = [];
  ['atk', 'matk', 'def', 'hp', 'sp', 'str', 'agi', 'vit', 'int', 'dex', 'luk', 'hit', 'flee', 'critRate'].forEach(k => {
    if (typeof d[k] === 'number' && d[k] !== 0) statBits.push(`${k.toUpperCase()} ${d[k] > 0 ? '+' : ''}${d[k]}`);
  });
  if (d.heal) statBits.push(`回復 ${d.heal} HP`);
  if (d.healPct) statBits.push(`回復 ${d.healPct}% HP`);
  if (d.restoreSp) statBits.push(`回復 ${d.restoreSp} SP`);
  if (d.restoreSpPct) statBits.push(`回復 ${d.restoreSpPct}% SP`);

  // 卡片插圖：只在詳情展開時才出現在 DOM，等同延遲載入，一次也只會抓一張
  const illustration = card
    ? `<div class="codex-card-art">
         <img src="${cardArtSrc(id)}" alt="${d.name}" loading="lazy"
              onerror="this.closest('.codex-card-art').style.display='none'">
       </div>`
    : '';
  // 解析不出來的原始效果文字：老實標成未實裝，不讓玩家誤以為有作用
  const unimpl = (card && card.unimplemented && card.unimplemented.length)
    ? `<div class="codex-detail-sec">尚未實裝的效果</div>
       <div class="codex-unimpl">${card.unimplemented.map(u => `<div>• ${u}</div>`).join('')}</div>`
    : '';

  // 卡片的機制效果直接從 bonus 欄位列出，才是引擎真正吃到的數值
  const bonusBits = card ? describeCardBonus(card) : [];

  return `<div class="codex-detail">
    <button class="codex-detail-close" onclick="toggleCodexDetail('${id}')">✕</button>
    <div class="codex-detail-head">
      <img class="codex-detail-icon" src="${itemImgSrc(id)}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(d))}'">
      <div>
        <div class="codex-detail-name">${getItemDisplayName(id)}</div>
        <div class="codex-detail-tags">
          <span>${card ? '卡片' : (ITEM_TYPE_LABELS[d.type] || d.type || '')}</span>
          ${card ? `<span>${CARD_SLOT_LABELS[card.slot] || card.slot}</span>` : ''}
          ${d.sell ? `<span>售價 ${d.sell}</span>` : ''}
        </div>
        <div class="codex-detail-kills">全帳號取得 <b>${got.toLocaleString()}</b> 次</div>
        ${got ? `<div class="codex-detail-kills">首個取得：${codexFirstText('item', id)}</div>` : ''}
      </div>
    </div>
    ${illustration}
    ${bonusBits.length ? `<div class="codex-detail-stats">${card ? `<div class="tt-desc">${cardFxHtml(card)}</div>` : bonusBits.map(s => `<span>${s}</span>`).join('')}</div>` : ''}
    ${!card && statBits.length ? `<div class="codex-detail-stats">${statBits.map(s => `<span>${s}</span>`).join('')}</div>` : ''}
    ${(card && card.desc) || d.desc ? `<div class="codex-detail-desc">${(card && card.desc) || d.desc}</div>` : ''}${marketLockHtml(d.id)}
    ${unimpl}
    <div class="codex-detail-sec">去哪裡打<span class="codex-sec-hint">照出現率排序，點「前往」直接過去</span></div>
    <div class="codex-spots">${shopRows}${otherRows}${srcRows || (shopRows || otherRows ? '' :
      /* 箱子開得到的已經在 otherRows 照實際內容列出；這裡不再用 boxEligible 猜（影子裝有資格卻不在箱子裡） */
      '<div class="dim">沒有怪物會掉，也不在商店販售</div>'
    )}</div>
  </div>`;
}

/* 圖鑑「去哪裡打」的其他管道：商城（點數、碎片、MVP 點數）、魔法大賽兌換、每日簽到第幾天、哪些卡冊開得到。
   卡冊只列卡片類的池子（老舊／部位收集冊、具有魔力的卡片冊子、封印王卡卡冊）；
   神秘箱子那種幾萬件的大池子不列，下面那句「神秘箱子有機會開到」已經涵蓋。 */
function codexOtherSourcesHtml(id) {
  const rows = [];
  if (typeof cashShopPrice === 'function') {
    const p = cashShopPrice(id);
    if (p) rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">💎 商城</span><span class="codex-spot-name">${p} ${CASH_POINT_NAME}</span></div>`);
  }
  // 商城另外兩個分頁與大賽兌換（使用者 2026-12-20：鐵匠的祝福在 MVP 點數那頁，圖鑑沒列）
  const spot = (tag, text) => rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">${tag}</span><span class="codex-spot-name">${text}</span></div>`);
  if (typeof shardShopIds === 'function' && shardShopIds().includes(id)) spot('🧩 商城', `碎片兌換：${shardCost(id)} 片${shopEsc(ITEMS[GACHA_SHARD].name)}`);
  if (typeof mvpShopPrice === 'function' && mvpShopPrice(id)) spot('🏅 商城', `MVP 點數分頁：${mvpShopPrice(id)} ${MVP_POINT_NAME}`);
  const gmt = typeof GMT_SHOP !== 'undefined' && GMT_SHOP.find(x => x.item === id);
  if (gmt) spot('🏟️ 魔法大賽', `${gmt.price} 枚${shopEsc(ITEMS[GMT_COIN].name)}`);
  Object.values(MATERIAL_CRAFT_RECIPES).filter(r => r.result === id).forEach(r => {
    const by = r.skill ? SKILLS[r.skill] : Object.values(SKILLS).find(s => s.passiveStat === 'materialCraft' && s.craftCategory === r.unlockCategory);
    rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">🔨 製作</span><span class="codex-spot-name">${by ? `「${shopEsc(skillDisplayName(by))}」：` : ''}${r.consume.map(c => `${shopEsc(ITEMS[c.item].name)} ×${c.qty}`).join('、')}</span></div>`);
  });
  if (typeof ATTENDANCE_REWARDS !== 'undefined') {
    const days = ATTENDANCE_REWARDS.map((r, i) => ((r.items || []).some(([k]) => k === id) ? i + 1 : 0)).filter(Boolean);
    if (days.length) rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">📅 每日簽到</span><span class="codex-spot-name">第 ${days.join('、')} 天</span></div>`);
  }
  if (CARDS[id] && typeof boxPool === 'function') {
    const kinds = ['card', 'cardFlat', 'sealed', ...Object.values(ALBUM_SLOT || {}).map(sl => 'card_' + sl)];
    const boxes = Object.values(ITEMS).filter(x => x.boxOpen && kinds.includes(x.boxOpen) && (boxPool(x.boxOpen).ids || []).includes(id));
    if (boxes.length) rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">📕 卡冊</span><span class="codex-spot-name">${boxes.map(x => shopEsc(getItemDisplayName(x.id))).join('、')}</span></div>`);
  }
  // 神秘箱子／神秘紫箱開得到的（隱藏圖鑑拿掉後，這是那些道具唯一看得到來源的地方）
  if (!CARDS[id] && typeof boxPool === 'function') {
    const boxes = Object.values(ITEMS).filter(x => (x.boxOpen === 'any' || x.boxOpen === 'violet') && (boxPool(x.boxOpen).ids || []).includes(id));
    if (boxes.length) rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">🎁 箱子</span><span class="codex-spot-name">${[...new Set(boxes.map(x => getItemDisplayName(x.id)))].map(shopEsc).join('、')}</span></div>`);
  }
  if (typeof isGodlyMat === 'function' && isGodlyMat(id)) {
    rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">🏰 攻城寶箱</span><span class="codex-spot-name">城主每天結算每座城給 ${GODLY_CHESTS_PER_CASTLE} 個攻城寶箱，每箱 1/3 開出一種神器材料（其餘是轉蛋碎片）</span></div>`);
    rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">👑 打王</span><span class="codex-spot-name">MVP ${GODLY_MVP_RATE * 100}%、迷你王 ${GODLY_MINI_RATE * 100}% 掉一種神器材料</span></div>`);
  }
  if (typeof GEAR_GACHA !== 'undefined' && ITEMS[id] && (ITEMS[id].type === 'armor' || ITEMS[id].type === 'weapon')) {
    const eggs = GEAR_GACHA.filter(([gid]) => (boxPool('gear_' + gid).ids || []).includes(id));
    if (eggs.length) rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">🎁 轉蛋</span><span class="codex-spot-name">${eggs.map(([gid]) => shopEsc(ITEMS[gid].name)).join('、')}</span></div>`);
  }
  // 影子裝備轉蛋（js/shadow_gacha.js，商城點數）
  if (typeof SHADOW_GACHA !== 'undefined' && ITEMS[id] && ITEMS[id].type === 'shadow') {
    const eggs = SHADOW_GACHA.filter(([gid]) => (boxPool('shadow_' + gid).ids || []).includes(id));
    if (eggs.length) rows.push(`<div class="codex-spot shop"><span class="codex-spot-mon">🎁 轉蛋</span><span class="codex-spot-name">${eggs.map(([gid, , , price]) => `${shopEsc(ITEMS[gid].name)}（商城 ${price} ${CASH_POINT_NAME}）`).join('、')}</span></div>`);
  }
  return rows.join('');
}

const CARD_SLOT_LABELS = {
  weapon: '武器插槽', armor: '鎧甲插槽', shield: '盾牌插槽', headgear: '頭飾插槽',
  garment: '披風插槽', footgear: '鞋子插槽', accessory: '飾品插槽', any: '任意插槽'
};
const CARD_BONUS_LABELS = {
  str: 'STR', agi: 'AGI', vit: 'VIT', int: 'INT', dex: 'DEX', luk: 'LUK',
  atk: 'ATK', matk: 'MATK', def: 'DEF', mdef: 'MDEF', hit: 'HIT', flee: 'FLEE',
  critRate: '暴擊率', perfectDodge: '完全迴避', hp: 'MaxHP', sp: 'MaxSP',
  hpPct: 'MaxHP', spPct: 'MaxSP', matkPct: 'MATK', hpRegenPct: 'HP恢復力', spRegenPct: 'SP恢復力',
  allStat: '全素質', aspdPct: '攻擊速度', aspdFlat: 'ASPD', critDmgPct: '暴擊傷害',
  bossDmgPct: '對首領類傷害', allTargetDmgPct: '物理傷害', rangedDmgPct: '遠距離傷害',
  rangedDmgTakenPct: '受遠距離傷害', bossDmgTakenPct: '受首領類傷害',
  normalDmgTakenPct: '受一般魔物傷害', spCostPct: '技能SP消耗', defPct: 'DEF', mdefPct: 'MDEF',
  rangedCritRate: '遠距離攻擊暴擊率',
  expAllPct: '經驗值', dropPct: '掉寶率'
};
function cardArtSrc(cardId) {
  const it = ITEMS[cardId];
  return `images/cards/${it ? it.imgId : cardId}.jpg`;
}
/* 百分比型的加成鍵，顯示時要帶 % */
const CARD_PCT_KEYS = [
  'hpPct', 'spPct', 'hpRegenPct', 'spRegenPct', 'aspdPct', 'critDmgPct',
  'bossDmgPct', 'allTargetDmgPct', 'rangedDmgPct', 'rangedDmgTakenPct',
  'bossDmgTakenPct', 'normalDmgTakenPct', 'spCostPct', 'defPct', 'mdefPct', 'matkPct',
  'expAllPct', 'dropPct'
];
/* 數值一律帶正負號，減益卡片才不會顯示成「MaxHP +-25%」 */
function signed(v, pct) { return (v > 0 ? '+' : '') + v + (pct ? '%' : ''); }

/* 條件式加成的前綴文字，例如「+9以上時：」「盜賊系列時：」「與大嘴鳥卡片同時裝備時：」 */
function describeCondition(when) {
  if (!when) return '';
  const bits = [];
  const oneRefine = when.refineMin != null && when.refineMin === when.refineMax;
  if (oneRefine) bits.push(`精煉 +${when.refineMin} `);
  else if (when.refineMin != null) bits.push(`+${when.refineMin} 以上`);
  if (when.refineMax != null && !oneRefine) bits.push(`+${when.refineMax} 以下`);
  if (when.levelMin != null) bits.push(`Base Lv ${when.levelMin} 以上`);
  if (when.levelMax != null) bits.push(`Base Lv ${when.levelMax} 以下`);
  if (when.jobLine) bits.push(`${[].concat(when.jobLine).map(j => (JOB_TREE[j] || {}).name || j).join('／')}系列`);
  if (when.jobLevelMin != null) bits.push(`Job Lv ${when.jobLevelMin} 以上`);
  if (when.skillMin) bits.push(Object.entries(when.skillMin).map(([k, v]) => `${((findSkillAnywhere(k) || {}).name || k).split(' ')[0]} Lv${v} 以上`).join('、'));
  if (when.weaponReq) bits.push(`裝備${(typeof weaponReqName === 'function' && weaponReqName(when.weaponReq)) || when.weaponReq}`);
  if (when.withCards) bits.push(when.withCards.map(c => (CARDS[c] || {}).name || c).join('、') + ' 同時裝備');
  if (when.withItems) bits.push(when.withItems.map(i => (ITEMS[i] || {}).name || i).join('、') + ' 同時裝備');
  if (when.statMin) bits.push(Object.entries(when.statMin).map(([k, v]) => `${k.toUpperCase()} ${v} 以上`).join('、'));
  if (when.statMax) bits.push(Object.entries(when.statMax).map(([k, v]) => `${k.toUpperCase()} ${v} 以下`).join('、'));
  if (when.jobIs) bits.push((Array.isArray(when.jobIs) ? when.jobIs : [when.jobIs])
    .map(j => (JOB_TREE[j] || {}).name || j).join('或'));
  const itemN = i => ((ITEMS[i] || {}).name || i);
  if (when.weaponLvMin != null) bits.push(`武器等級 ${when.weaponLvMin} 以上`);
  if (when.weaponCat) bits.push(`裝備${when.weaponCat.map(c => (typeof weaponReqName === 'function' && weaponReqName(c)) || c).join('或')}`);
  if (when.weaponRefineMin != null) bits.push(`武器精煉 +${when.weaponRefineMin} 以上`);
  if (when.tierMin != null) bits.push(when.tierMin >= 3 ? '三轉職業' : when.tierMin >= 2 ? '二轉以上職業' : '一轉以上職業');
  if (when.monthIn) bits.push(`${when.monthIn.join('、')} 月`);
  if (when.withAnyItem) bits.push('與 ' + when.withAnyItem.map(itemN).join('或') + ' 同時裝備');
  if (when.ammo) bits.push('裝備' + [].concat(when.ammo).map(itemN).join('或'));
  if (when.refineSumMin != null) bits.push(`${(when.refineSumOf || []).map(itemN).join('＋')} 精煉合計 +${when.refineSumMin} 以上`);
  if (when.statSumMin != null && when.statSumOf) bits.push(`${when.statSumOf.map(k => k.toUpperCase()).join('＋')} 合計 ${when.statSumMin} 以上`);
  return bits.join('且') + '時';
}

/* 一張卡片的完整效果字串陣列：無條件 → 依精煉 → 條件式 */
function describeCardBonus(card) {
  const out = [];
  /* 「受無屬性傷害 -5%、受水屬性傷害 -5%…」這種同一句只差屬性／種族的，四個以上合成一行 */
  const same = new Map();
  if (card.bonus) {
    for (const [k, v] of Object.entries(card.bonus)) {
      const s = formatCardBonus(k, v, card.bonus);
      if (!s) continue;
      const m = /^(.*_)(none|neutral|water|earth|fire|wind|poison|holy|dark|shadow|ghost|undead|formless|brute|plant|insect|fish|demon|demihuman|humanoid|angel|dragon|small|medium|large)$/.exec(k);
      const key = m ? m[1] + v : k;
      if (!same.has(key)) same.set(key, []);
      same.get(key).push(s);
    }
    same.forEach(xs => {
      if (xs.length < 4) { out.push(...xs); return; }
      const a = xs[0], b = xs[1];
      let p = 0; while (p < a.length && xs.every(x => x[p] === a[p])) p++;
      let q = 0; while (q < Math.min(a.length, b.length) - p && xs.every(x => x[x.length - 1 - q] === a[a.length - 1 - q])) q++;
      out.push(a.slice(0, p) + xs.map(x => x.slice(p, x.length - q)).join('／') + a.slice(a.length - q));
    });
  }
  if (card.perRefine) {
    for (const [k, v] of Object.entries(card.perRefine)) {
      out.push(`每精煉 1 階：${formatCardBonus(k, v, card.perRefine)}`);
    }
  }
  // 裝備的「精煉每 +N」（per2Refine…per5Refine）與「精煉²」
  for (const n of [2, 3, 4, 5]) {
    for (const [k, v] of Object.entries(card['per' + n + 'Refine'] || {})) out.push(`精煉每 +${n}：${formatCardBonus(k, v, {})}`);
  }
  for (const [k, v] of Object.entries(card.perRefineSquare || {})) out.push(`精煉²×：${formatCardBonus(k, v, {})}`);
  // melee：官方寫「近距離」的那幾張，只有手上不是弓的時候才會觸發
  const meleeTag = e => (e.melee ? '近戰' : '');
  const skName = id => { const sk = (typeof findSkillAnywhere === 'function') ? findSkillAnywhere(id) : null; return sk ? sk.name.split(' ')[0] : id; };
  const asWhen = a => (a.on === 'hit' ? '受擊時' : a.on === 'chain' ? `施放${skName(a.after)}後` : '攻擊時');
  /* rAthena 等級或機率隨精煉變的，資料是一段精煉一筆（T16）；同一招合成一行寫範圍 */
  const onlyRefine = a => a.when && Object.keys(a.when).every(k => k === 'refineMin' || k === 'refineMax');
  const groups = new Map();
  (card.autoSpell || []).forEach(a => {
    const key = onlyRefine(a) ? [a.on, a.skill, a.after, a.melee].join('|') : Symbol();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  });
  const span = (xs, unit) => { const lo = Math.min(...xs), hi = Math.max(...xs); return lo === hi ? lo + unit : `${lo}${unit}~${hi}${unit}`; };
  groups.forEach(list => {
    const a = list[0];
    if (list.length === 1) {
      const cond = a.when ? describeCondition(a.when) + '，' : '';
      out.push(`${cond}${meleeTag(a)}${asWhen(a)} ${a.chance}% 自動念咒：${skName(a.skill)} Lv${a.lv}${a.useLearnedLv ? '（已學會則用習得等級）' : ''}`);
      return;
    }
    const from = Math.min(...list.map(x => x.when.refineMin || 0));
    out.push(`${from ? `精煉 +${from} 以上，` : ''}${meleeTag(a)}${asWhen(a)} ${span(list.map(x => x.chance), '%')} 自動念咒：${skName(a.skill)} Lv${span(list.map(x => x.lv), '')}（依精煉）`);
  });
  /* 機率隨精煉變、一段精煉一筆的（金牛宮聖冠 20 筆，使用者 2026-12-19）：合成一行寫範圍。
     每段不重疊才合，門檻疊加的照舊分開列。回傳 [代表那筆, 機率文字, 條件文字, 結尾說明] */
  const mergeRefine = (list, sig) => {
    const gs = new Map();
    (list || []).forEach(a => { const k = onlyRefine(a) ? sig(a) : Symbol(); if (!gs.has(k)) gs.set(k, []); gs.get(k).push(a); });
    const out2 = [];
    gs.forEach(xs => {
      xs.sort((p, q) => ((p.when || {}).refineMin || 0) - ((q.when || {}).refineMin || 0));
      const apart = xs.every((x, i) => !i || (xs[i - 1].when.refineMax != null && xs[i - 1].when.refineMax < (x.when.refineMin || 0)));
      if (xs.length < 2 || !apart) { xs.forEach(a => out2.push([a, `${a.chance}%`, a.when ? describeCondition(a.when) + '，' : '', ''])); return; }
      const lo = xs[0].when.refineMin || 0, hi = xs[xs.length - 1].when.refineMin;
      const per = +(xs[1].chance - xs[0].chance).toFixed(4);
      const even = per > 0 && xs.every((x, i) => (x.when.refineMin || 0) === lo + i && Math.abs(x.chance - xs[0].chance - per * i) < 1e-6);
      out2.push([xs[0], span(xs.map(x => x.chance), '%'), '', `（精煉 +${lo}～+${hi}，${even ? `每 +1 加 ${per}%` : '精煉越高機率越高'}）`]);
    });
    return out2;
  };
  mergeRefine(card.ailment, a => [a.on, a.type, a.target, a.melee].join('|')).forEach(([a, pct, cond, tail]) => {
    const when = a.on === 'hit' ? '受擊時' : (a.on === 'magic' ? '魔法命中時' : '攻擊時');
    const names = String(a.type).split('+').map(t => (typeof MON_AILMENTS !== 'undefined' && MON_AILMENTS[t]) ? MON_AILMENTS[t].icon + MON_AILMENTS[t].name : t);
    const what = names.length > 1 ? `${names.join('／')} 隨機一種` : names[0];
    // target：官方「對敵人和自身」那批，代價要跟效果一起寫出來，玩家才看得到取捨
    const who = { self: '使自己', both: '使敵人與自己' }[a.target] || '使敵人';
    out.push(`${cond}${meleeTag(a)}${when} ${pct} ${who}${what}${tail}`);
  });
  mergeRefine(card.killDrop, d => JSON.stringify([d.race, d.pool, d.zeny, d.items])).forEach(([d, pct, cond, tail]) => {
    const RACE = { insect: '昆蟲', brute: '動物', humanoid: '人型', demon: '惡魔', undead: '不死', plant: '植物', fish: '魚貝', formless: '無形', angel: '天使', dragon: '龍族' };
    const who = d.race ? `擊殺${RACE[d.race] || d.race}系` : '擊殺任何魔物';
    const POOL = { food: '食品類道具', elementResist: '屬性抵抗藥水' };
    const what = d.zeny ? `${d.zeny}z`
      : (d.pool ? POOL[d.pool] || d.pool : (d.items || []).map(i => (ITEMS[i] || {}).name || i).join('／'));
    // 條件（套卡湊齊才掉那一批，#134）跟 autoSpell／ailment 一樣要寫出來，
    // 不然單張卡的說明會宣稱一個要湊齊五張才有的效果
    out.push(`${cond}${who}時 ${pct} 額外${d.zeny ? '獲得' : '掉落'}：${what}${tail}`);
  });
  /* 機率觸發的暫時加成（autobonus／onAttackBuff）：以前沒列，插卡後只看得到常駐素質 */
  const trigWhen = e => ({ attack: '物理攻擊時', hit: '受到物理攻擊時', magic: '魔法攻擊時' }[e.on]
    || (e.on === 'skill' ? `施放${skName(e.skill)}時` : '攻擊時'));
  mergeRefine(card.autoBonus, e => [e.on, e.skill, e.durMs, e.melee, JSON.stringify(e.bonus)].join('|')).forEach(([e, pct, cond, tail]) => {
    const inner = Object.entries(e.bonus || {}).map(([k, v]) => formatCardBonus(k, v, e.bonus)).filter(Boolean).join('、');
    if (inner) out.push(`${cond}${trigWhen(e)} ${pct} 觸發 ${e.durMs / 1000} 秒：${inner}${tail}`);
  });
  const BUFF_LABEL = { crit: v => `暴擊率 ${signed(v)}`, atkflat: v => `ATK ${signed(v)}`, flee: v => `FLEE ${signed(v)}`,
    castcut: v => `變動詠唱 ${signed(-v, 1)}`, aspd: v => `攻擊速度 ${signed(v, 1)}` };
  (card.onAttackBuff || []).forEach(e => {
    const cond = e.when ? describeCondition(e.when) + '，' : '';
    const what = (BUFF_LABEL[e.buffType] || (v => `${e.buffType} ${signed(v)}`))(e.buffFlat);
    out.push(`${cond}${trigWhen(e)} ${e.chance}% 觸發 ${e.durSec} 秒：${what}`);
  });
  (card.grantSkill || []).forEach(g => {
    const sk = (typeof findSkillAnywhere === 'function') ? findSkillAnywhere(g.id) : null;
    out.push(`🃏 可使用技能：${sk ? sk.name.split(' ')[0] : g.id} Lv${g.lv}`);
  });
  /* 只看精煉或只看等級的分段加成（一段一筆、會累加）合成一行，不再列出幾十行 */
  const fmtBonus = b => Object.entries(b).map(([k, v]) => formatCardBonus(k, v, b)).filter(Boolean).join('、');
  const stepKey = cb => {
    const ks = Object.keys(cb.when || {});
    if (ks.length === 1 && (ks[0] === 'refineMin' || ks[0] === 'levelMin')) return ks[0];
    return ks.length === 2 && ks.includes('levelMin') && ks.includes('levelMax') ? 'levelMin' : null;   // 狐尾草戒指那種有上限的
  };
  const steps = { refineMin: [], levelMin: [] };
  /* 條件式加成先整理過再列（只影響說明文字）：
     ① 只差職業系列的併成「A／B系列」 ② 每隔一段門檻就加一樣的合成一行 ③ 剩下條件完全相同的加總 */
  const byJob = new Map(), raw = [];
  (card.condBonus || []).forEach(cb => {
    const w = cb.when || {};
    if (!w.jobLine) { raw.push(cb); return; }
    const rest = Object.assign({}, w); delete rest.jobLine;
    const k = JSON.stringify([rest, cb.bonus]);
    const hit = (byJob.get(k) || []).find(c => !c.when.jobLine.includes(w.jobLine));
    if (hit) { hit.when.jobLine.push(w.jobLine); return; }
    const c = { when: Object.assign({}, rest, { jobLine: [w.jobLine] }), bonus: cb.bonus };
    byJob.set(k, (byJob.get(k) || []).concat(c)); raw.push(c);
  });
  const THRESH = ['refineMin', 'weaponRefineMin', 'refineSumMin', 'levelMin', 'jobLevelMin', 'statMin', 'skillMin'];
  // 條件拆成門檻（精煉、等級、某素質、某技能等級，值各自不同）與其餘條件
  const splitWhen = w => {
    const rest = Object.assign({}, w), ths = [];
    THRESH.forEach(k => {
      if (w[k] == null) return;
      delete rest[k];
      if (typeof w[k] === 'object') Object.entries(w[k]).forEach(([sub, n]) => ths.push({ key: k, sub, n }));
      else ths.push({ key: k, n: w[k] });
    });
    return { rest, ths };
  };
  const thName = (t, rest) => ({ refineMin: '精煉', weaponRefineMin: '武器精煉', levelMin: 'Base Lv', jobLevelMin: 'Job Lv',
    refineSumMin: (rest.refineSumOf || []).map(i => (ITEMS[i] || {}).name || i).join('＋') + ' 精煉合計',
    statMin: t.sub && t.sub.toUpperCase(), skillMin: t.sub && skName(t.sub) + ' Lv' }[t.key]);
  const spanOf = (t, xs, rest) => {
    const plus = /efine/.test(t.key) ? '+' : '', gap = xs[1] - xs[0];
    const even = xs.every((x, i) => x === xs[0] + gap * i);
    return `${thName(t, rest)} ${plus}${xs[0]}～${plus}${xs[xs.length - 1]}${even && gap > 1 ? ` 每 ${gap}` : ''}`;
  };
  const runs = new Map();
  raw.forEach(cb => {
    const w = cb.when || {};
    if (stepKey(cb) || w.refineMax != null || w.levelMax != null) return;
    const { rest, ths } = splitWhen(w);
    if (ths.length !== 1 && ths.length !== 2) return;
    const k = JSON.stringify([ths.map(t => [t.key, t.sub]), rest, cb.bonus]);
    if (!runs.has(k)) runs.set(k, { rest, at: new Map(), ths });
    const r = runs.get(k), pos = ths.map(t => t.n).join();
    if (!r.at.has(pos)) r.at.set(pos, { cb, ns: ths.map(t => t.n) });   // 同一段重複的留給下面加總
  });
  const merged = new Set();
  runs.forEach(({ rest, at, ths }) => {
    const all = [...at.values()];
    if (ths.length === 2) {   // 其中一種門檻只有一個值（STR 90 以上、精煉 +1～+20）：當成普通條件
      const one = ths.findIndex((t, i) => all.every(x => x.ns[i] === all[0].ns[i]));
      if (one >= 0) {
        const t = ths[one];
        rest = Object.assign({}, rest, { [t.key]: t.sub ? { [t.sub]: t.n } : t.n });
        ths = ths.filter((x, i) => i !== one);
        all.forEach(x => { x.ns = x.ns.filter((v, i) => i !== one); });
      }
    }
    const axes = ths.map((t, i) => [...new Set(all.map(x => x.ns[i]))].sort((p, q) => p - q));
    if (all.length < 3 || axes.some(x => x.length < 2) || axes.reduce((n, x) => n * x.length, 1) !== all.length) return;   // 兩種門檻要每一格都有才合
    all.forEach(x => merged.add(x.cb));
    const inner = fmtBonus(all[0].cb.bonus || {});
    const names = ths.map((t, i) => spanOf(t, axes[i], rest));
    const rest2 = Object.assign({}, rest); delete rest2.refineSumOf;
    const more = Object.keys(rest2).length ? describeCondition(rest2) + '，' : '';
    if (!inner) return;
    out.push(ths.length === 1 ? `${more}${names[0]} 共 ${all.length} 段，每段：${inner}`
      : `${more}${names.join(' × ')}，達到的段數相乘（最多 ${axes.map(x => x.length).join('×')}＝${all.length} 次），每次：${inner}`);
  });
  const condList = [], byWhen = new Map();
  raw.forEach(cb => {
    if (merged.has(cb)) return;
    const k = 'castFixedPct' in (cb.bonus || {}) ? Symbol() : JSON.stringify(cb.when || {});   // 固定詠唱取最大不相加
    const hit = byWhen.get(k);
    if (!hit) { const c = { when: cb.when, bonus: Object.assign({}, cb.bonus) }; byWhen.set(k, c); condList.push(c); return; }
    for (const [b, v] of Object.entries(cb.bonus || {})) hit.bonus[b] = typeof v === 'number' ? +((hit.bonus[b] || 0) + v).toFixed(4) : v;
  });
  condList.forEach(cb => {
    const sk = stepKey(cb);
    if (sk) { steps[sk].push(cb); return; }
    const inner = fmtBonus(cb.bonus || {});
    const cond = describeCondition(cb.when);
    if (inner) out.push(cond ? `${cond}：${inner}` : inner);
  });
  for (const [sk, list] of Object.entries(steps)) {
    if (!list.length) continue;
    if (list.length === 1) { const inner = fmtBonus(list[0].bonus || {}); if (inner) out.push(`${describeCondition(list[0].when)}：${inner}`); continue; }
    const at = cb => cb.when[sk];
    const lo = Math.min(...list.map(at)), hi = Math.max(...list.map(at));
    const lab = n => (sk === 'refineMin' ? `+${n}` : `${n}`);
    const head = sk === 'refineMin' ? '精煉' : 'Base Lv';
    const same = list.every(cb => JSON.stringify(cb.bonus) === JSON.stringify(list[0].bonus));
    const cap = list[0].when.levelMax != null ? `（Base Lv ${list[0].when.levelMax} 以下才有效）` : '';
    if (same) { out.push(`${head} ${lab(lo)}～${lab(hi)} 共 ${list.length} 段，每段：${fmtBonus(list[0].bonus || {})}${cap}`); continue; }
    const total = n => { const t = {}; list.filter(cb => at(cb) <= n).forEach(cb => { for (const [k, v] of Object.entries(cb.bonus || {})) if (typeof v === 'number') t[k] = (t[k] || 0) + v; }); return t; };
    const marks = (sk === 'refineMin' ? [10, 15, hi] : [99, hi]).filter((n, i, xs) => n >= lo && n <= hi && xs.indexOf(n) === i);
    out.push(`${head} ${lab(lo)} 起逐段累加：${marks.map(n => `${sk === 'levelMin' ? 'Lv ' : ''}${lab(n)} 合計 ${fmtBonus(total(n))}`).join('；')}${cap}`);
  }
  return out;
}

/* 卡片效果字：引擎吃到的加成，沒有就退回敘述。背包、裝備欄、插卡畫面共用（使用者 2026-12-08：插卡畫面原本印官方原文，跟背包對不上） */
function cardFxLines(c) {
  const bits = describeCardBonus(c);
  if (!bits.length) return c.desc ? [c.desc] : [];
  if (c.unimplemented && c.unimplemented.length) bits.push(`未實裝：${c.unimplemented.join(' ')}`);
  return bits;
}
/* 條列：一個效果一行（使用者 2026-12-08：頓號串在一起難讀） */
function cardFxHtml(c) {
  const lines = cardFxLines(c);
  if (lines.length < 2) return shopEsc(lines[0] || '');
  return `<span class="card-fx-list">${lines.map(l => `<span>• ${shopEsc(l)}</span>`).join('')}</span>`;
}
/* 已插上的卡片。名字下面接跟背包同一套效果字 */
function socketedCardsHtml(cardIds, icon) {
  icon = icon || '🃏';
  return (cardIds || []).map(id => {
    const c = CARDS[id];
    if (!c) return `<div class="socket-card"><div class="socket-card-name">${icon} ${id}</div></div>`;
    const fx = cardFxHtml(c);
    return `<div class="socket-card"><div class="socket-card-name">${icon} ${c.name}</div>${fx ? `<div class="socket-card-fx">${fx}</div>` : ''}</div>`;
  }).join('');
}
/* 裝備說明要帶的附魔（玩家回報 2026-12-22：附了什麼看不到）。inst 是個體裝備 */
function enchTipOpts(inst) {
  return inst ? { enchants: inst.enchants || [], enchSlots: inst.enchSlots || 0 } : {};
}
function formatCardBonus(k, v, all) {
  if (CARD_BONUS_LABELS[k]) return `${CARD_BONUS_LABELS[k]} ${signed(v, CARD_PCT_KEYS.includes(k))}`;
  // perLv_<N>_<目標>／perJobLv_<N>_<目標>：等級每 N 級 +v（engine 同名鍵）
  const perLv = /^per(Job)?Lv_(\d+)_(.+)$/.exec(k);
  if (perLv) {
    const inner = formatCardBonus(perLv[3], v, {});
    return inner ? `${perLv[1] ? 'Job' : 'Base'} Lv 每 ${perLv[2]} 級：${inner}` : '';
  }
  if (k === 'ignoreSizePenalty') return '無視體型修正（一律100%傷害）';
  if (k === 'noGemStone') return '技能不消耗魔力礦石';
  if (k === 'splashAttack') return '普通攻擊改為打擊場上全部敵人（不含技能）';
  if (k.startsWith('itemHeal_')) {
    const it = k.slice(9);
    return `使用${(ITEMS[it] || {}).name || it}時回復量 ${signed(v, 1)}`;
  }
  if (k.startsWith('perStat_')) {
    const p = k.split('_');   // perStat, from, per, to
    return `每 ${p[2]} 點基礎${(p[1] || '').toUpperCase()} → ${(p[3] || '').toUpperCase()} +${v}`;
  }
  if (k.startsWith('eleDmg_')) return `對${ELEMENT_NAMES[k.slice(7)] || k.slice(7)}屬性傷害 ${signed(v, 1)}`;
  if (k.startsWith('eleReduce_')) return `受${ELEMENT_NAMES[k.slice(10)] || k.slice(10)}屬性傷害 ${signed(-v, 1)}`;
  if (k.startsWith('raceDmgReduce_')) return `受${RACE_LABELS[k.slice(14)] || k.slice(14)}傷害 ${signed(-v, 1)}`;
  if (k.startsWith('raceDmg_')) return `對${RACE_LABELS[k.slice(8)] || k.slice(8)}傷害 ${signed(v, 1)}`;
  if (k.startsWith('raceCrit_')) return `對${RACE_LABELS[k.slice(9)] || k.slice(9)}暴擊率 ${signed(v)}`;
  if (k.startsWith('expRace_')) return `擊殺${RACE_LABELS[k.slice(8)] || k.slice(8)}經驗 ${signed(v, 1)}`;
  if (k.startsWith('spOnKillRace_')) return `近戰擊殺${RACE_LABELS[k.slice(13)] || k.slice(13)}回復 ${v} SP`;
  if (k.startsWith('skillDmg_')) {
    const sk = (typeof findSkillAnywhere === 'function') ? findSkillAnywhere(k.slice(9)) : null;
    return `${sk ? sk.name.split(' ')[0] : k.slice(9)} 傷害 ${signed(v, 1)}`;
  }
  // 吸血／吸SP 的機率與比例是一組，機率那個鍵不單獨成句
  if (k === 'lifeStealChance' || k === 'spStealChance') return '';
  if (k === 'lifeStealPct') return `${(all && all.lifeStealChance) || 0}% 機率吸取傷害的 ${v}% 成HP`;
  if (k === 'spStealPct') return `${(all && all.spStealChance) || 0}% 機率吸取傷害的 ${v}% 成SP`;
  if (k.startsWith('sizeDmgReduce_')) return `受${SIZE_LABELS[k.slice(14)] || k.slice(14)}傷害 ${signed(-v, 1)}`;
  if (k.startsWith('sizeDmg_')) return `對${SIZE_LABELS[k.slice(8)] || k.slice(8)}傷害 ${signed(v, 1)}`;
  // 魔物家族／指名單一隻怪的增傷（哥布靈首領、獸人女戰士、熔岩巨石那幾張）
  if (k === 'reflectPct') return `受到近距離物理攻擊時反射 ${v}% 傷害`;
  if (k === 'hpOnMeleeKill') return `近距離物理擊殺時回復 ${v} HP`;
  if (k === 'regenTickHp') return `每 10 秒回復 ${v} HP`;
  if (k === 'regenTickSp') return `每 10 秒回復 ${v} SP`;
  if (k.startsWith('magicEleDmg_')) return `${ELEMENT_NAMES[k.slice(12)] || k.slice(12)}屬性魔法傷害 ${signed(v, 1)}`;
  if (k.startsWith('magicRaceDmg_')) return `對${RACE_LABELS[k.slice(13)] || k.slice(13)}魔法傷害 ${signed(v, 1)}`;
  if (k.startsWith('magicSizeDmg_')) return `對${SIZE_LABELS[k.slice(13)] || k.slice(13)}魔法傷害 ${signed(v, 1)}`;
  // 這一條必須排在 familyDmg_ 前面比對，否則前綴會被前者先吃掉
  if (k.startsWith('raceDmgTaken_')) {
    const r = k.slice(14);
    return `受${RACE_LABELS[r] || r}系傷害 ${signed(v, 1)}`;
  }
  if (k.startsWith('familyDmgTaken_')) {
    const f = typeof MONSTER_FAMILIES !== 'undefined' ? MONSTER_FAMILIES[k.slice(15)] : null;
    return `受${f ? f.name + '族' : k.slice(15)}傷害 ${signed(v, 1)}`;
  }
  if (k.startsWith('familyDmg_')) {
    const f = typeof MONSTER_FAMILIES !== 'undefined' ? MONSTER_FAMILIES[k.slice(10)] : null;
    return `對${f ? f.name + '族' : k.slice(10)}傷害 ${signed(v, 1)}`;
  }
  // 異常狀態抗性（#30 做的，但一直沒有對應的文案，畫面上直接露出 ailResist_stone 這種原始鍵）
  if (k.startsWith('ailResist_')) {
    const t = k.slice(10);
    const a = (typeof MON_AILMENTS !== 'undefined' && MON_AILMENTS[t]) ? MON_AILMENTS[t].icon + MON_AILMENTS[t].name : t;
    return v >= 100 ? `免疫${a}` : `${a}抗性 +${v}%`;
  }
  // 工作 5a：詠唱／延遲／冷卻（js/item_effects.js）
  const skName = id => { const sk = typeof findSkillAnywhere === 'function' ? findSkillAnywhere(id) : null; return sk ? sk.name.split(' ')[0] : id; };
  const sec = ms => `${ms > 0 ? '+' : ''}${(ms / 1000).toFixed(ms % 1000 ? 1 : 0)} 秒`;
  if (k === 'castVarPct') return `變動詠唱 ${signed(v, 1)}`;
  if (k.startsWith('castVarPct_')) return `${skName(k.slice(11))} 變動詠唱 ${signed(v, 1)}`;
  if (k.startsWith('castVarMs_')) return `${skName(k.slice(10))} 變動詠唱 ${sec(v)}`;
  if (k === 'castFixedPct') return `固定詠唱 ${signed(v, 1)}（取最大單一）`;
  if (k === 'castFixedMs') return `固定詠唱 ${sec(v)}`;
  if (k.startsWith('castFixedMs_')) return `${skName(k.slice(12))} 固定詠唱 ${sec(v)}`;
  if (k === 'acdPct') return `技能後延遲 ${signed(v, 1)}`;
  if (k.startsWith('skillCdMs_')) return `${skName(k.slice(10))} 冷卻 ${sec(v)}`;
  if (k === 'noCastCancel') return '詠唱不會被中斷';
  // 5d：rAthena 轉換出來的其他鍵
  if (k === 'atkPct') return `ATK ${signed(v, 1)}`;
  if (k === 'meleeDmgPct') return `近距離物理傷害 ${signed(v, 1)}`;
  if (k === 'healPower') return `治癒量 ${signed(v, 1)}`;
  if (k === 'healRecvPct') return `受到的治癒量 ${signed(v, 1)}`;
  if (k === 'perfectHitPct') return `完美命中 ${v}%（普攻無視迴避）`;
  { const m = /^per(\d+)Refine_(.+)$/.exec(k); if (m) return `精煉每 +${m[1]}：${formatCardBonus(m[2], v, {})}`; }
  if (k === 'spawnSpeedPct') return `生怪速度 ${signed(v, 1)}`;
  // #17 第四批
  if (k.startsWith('armorEle_')) {
    const e = k.slice(9);
    return `鎧甲屬性轉為${ELEMENT_ICONS[e] || ''}${ELEMENT_NAMES[e] || e}屬性`;
  }
  if (k === 'magicReflectChance') return `${v}% 機率反射魔法攻擊`;
  // #17 第三批
  // 物防這格以前沒有標籤，畫面上會直接印出 `defIgnorePct +100` 這種 key 名（#136）
  if (k === 'defIgnorePct') return `無視物理防禦力 ${v}%`;
  if (k.startsWith('defIgnoreRace_')) {
    const r = k.slice(14);
    return `無視${(RACE_LABELS && RACE_LABELS[r]) || r}系的物理防禦力 ${v}%`;
  }
  if (k === 'mdefIgnorePct') return `無視魔法防禦力 ${v}%`;
  if (k === 'bossMdefIgnorePct') return `無視 BOSS 魔法防禦力 ${v}%`;
  if (k === 'spOnAttack') return v < 0 ? `每次攻擊消耗 ${-v} SP` : `每次攻擊回復 ${v} SP`;
  if (k === 'reviveFullRestore') return '原地復活時 HP、SP 全部恢復';
  if (k.startsWith('perJobLv10_')) {
    const t = { atk: 'ATK', hit: '命中', critRate: '暴擊率' }[k.slice(11)] || k.slice(11);
    return `每 10 點職業等級 ${t} +${v}`;
  }
  if (k.startsWith('monDmg_')) {
    const m = MONSTERS[k.slice(7)];
    return `對${m ? m.name : k.slice(7)}傷害 ${signed(v, 1)}`;
  }
  // 以下補上原本直接顯示程式名稱的效果（使用者 2026-11-21）
  const eleN = e => ELEMENT_NAMES[e] || e;
  const raceN = r => RACE_LABELS[r] || r;
  const skN = id => { const sk = typeof findSkillAnywhere === 'function' ? findSkillAnywhere(id) : null; return sk ? sk.name.split(' ')[0] : id; };
  if (k.startsWith('atkEle_')) return `普通攻擊變成${eleN(k.slice(7))}屬性`;
  if (k.startsWith('magicTargetEleDmg_')) return `對${eleN(k.slice(18))}屬性目標魔法傷害 ${signed(v, 1)}`;
  if (k === 'normalDefIgnorePct') return `無視一般魔物防禦力 ${v}%`;
  if (k === 'bossDefIgnorePct') return `無視 BOSS 防禦力 ${v}%`;
  if (k === 'normalMdefIgnorePct') return `無視一般魔物魔法防禦力 ${v}%`;
  if (k.startsWith('mdefIgnoreRace_')) return `無視${raceN(k.slice(15))}魔法防禦力 ${v}%`;
  if (k === 'meltdownAtkChance') return `攻擊時 ${v}% 機率讓對方攻擊力 -20%（10 秒）`;
  if (k === 'meltdownDefChance') return `攻擊時 ${v}% 機率讓對方防禦力 -20%（10 秒）`;
  if (k === 'defRatioAtk') return '對方防禦力越高，傷害越高（無視防禦）';
  if (k === 'comaNormalPct') return `普通攻擊 ${v}% 機率讓一般魔物 HP 剩 1`;
  if (k.startsWith('comaRace_')) return `普通攻擊 ${v}% 機率讓${raceN(k.slice(9))}一般魔物 HP 剩 1`;
  if (k === 'hpOnMagicKill') return `魔法擊殺時回復 ${v} HP`;
  if (k === 'spOnMagicKill') return `魔法擊殺時回復 ${v} SP`;
  if (k === 'spOnRangedKill') return `遠距離物理擊殺時回復 ${v} SP`;
  if (k.startsWith('spOnAttackRace_')) return `攻擊${raceN(k.slice(15))}時回復 ${v} SP`;
  if (k === 'itemHealPct') return `回復道具回復量 ${signed(v, 1)}`;
  if (k.startsWith('itemSpHeal_')) { const it = k.slice(11); return `使用${(ITEMS[it] || {}).name || it}時 SP 回復量 ${signed(v, 1)}`; }
  if (k === 'healPct') return `治癒系技能回復量 ${signed(v, 1)}`;
  if (k === 'magicImmunePct') return v >= 100 ? '魔法傷害無效' : `受魔法傷害 -${v}%`;
  if (k === 'monSkillImmune') return '魔物技能無效';
  if (k.startsWith('monEleDmgTaken_')) return `受${eleN(k.slice(15))}屬性魔物傷害 ${signed(v, 1)}`;
  if (k.startsWith('monDmgTaken_')) { const m = MONSTERS[k.slice(12)]; return `受${m ? m.name : k.slice(12)}傷害 ${signed(v, 1)}`; }
  if (k === 'regenTickHpPct') return `每 10 秒回復 ${v}% HP`;
  if (k === 'regenTickSpPct') return `每 10 秒回復 ${v}% SP`;
  if (k === 'dropRatePct') return `掉寶率 ${signed(v, 1)}`;
  if (k.startsWith('skill_')) { const id = k.slice(6); return `可使用 ${skN({ doubleattack: 'tf_double' }[id] || id)} Lv${v}`; }
  if (k.startsWith('spCost_')) return `${skN(k.slice(7))} SP 消耗 ${signed(v)}`;
  const perSk = /^perSkill_(.+?)_(\d+)_(.+)$/.exec(k);
  if (perSk) {
    const inner = formatCardBonus(perSk[3], v, {});
    return `${skN(perSk[1])} 每 ${perSk[2]} 級：${inner}`;
  }
  return `${k} ${signed(v)}`;
}

/* 商店圖檔載不到時，把 <img> 換成原本的符號，不要留一張破圖。 */
function shopEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function shopIconFallback(img) {
  const s = document.createElement('span');
  s.className = 'shop-item-icon';
  s.textContent = img.getAttribute('data-fb') || '📦';
  img.replaceWith(s);
}
/* 浮層敘述：一句一行，本服註記拆到下方。註記裡的 ** 是粗體，不印星號。 */
/* original：上面已經有從資料產生的效果（5d），原文只當參考——加標題、不附「本服實作」舊註記 */
function tooltipDescHtml(desc, original) {
  let t = String(desc || '').replace(/<\/?(?:ITEM|URL|TIPBOX|ele|a)>/gi, '').trim();
  if (!t) return '';
  let note = '';
  const ni = t.search(/（\s*(?:⚠\s*)?本服/);
  if (ni >= 0) { note = t.slice(ni).trim(); t = t.slice(0, ni).trim(); }
  let spec = '';
  const si = t.search(/系列[:：]/);
  if (si >= 0) { spec = t.slice(si).trim(); t = t.slice(0, si).trim(); }
  const lines = t.split(/(?<=。)/).map(s => s.trim()).filter(Boolean);
  let html = '';
  if (lines.length) html += `<div class="tt-desc${original ? ' tt-original' : ''}">${original ? '<div class="tt-label">原版說明</div>' : ''}${lines.map(shopEsc).join('<br>')}</div>`;
  if (spec) html += `<div class="tt-meta">${shopEsc(spec)}</div>`;
  if (note && !original) {
    const cls = /未實作/.test(note) ? 'tt-note unimpl' : 'tt-note';
    const body = shopEsc(note).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    html += `<div class="${cls}">${body}</div>`;
  }
  return html;
}
/* 裝備欄與商店共用這一塊。opts.cards／refine 只有身上那件帶得走；
   opts.compare 是商店在看「換上去差多少」。 */
/* 商城來源的東西在說明最後加一句（使用者 2026-12-24） */
function marketLockHtml(itemId) {
  return typeof marketLocked === 'function' && marketLocked(itemId) ? `<div class="tip-market-lock">🔒 ${MARKET_LOCK_TEXT}</div>` : '';
}
function itemTooltipHtml(itemId, opts) {
  opts = opts || {};
  const item = ITEMS[itemId];
  if (!item) return '';
  const refLevel = opts.refine || 0;
  let html = `<div class="tt-name">${refLevel > 0 ? `<span class="tt-refine">+${refLevel}</span> ` : ''}${shopEsc(getEquipNameWithCards(itemId, opts.cards))}</div>`;
  let type = item.type === 'costume' && typeof costumeSlotLabel === 'function' ? `服飾・${costumeSlotLabel(item.id)}（只換外觀）`
    : item.type === 'shadow' ? `影子裝備・${(SHADOW_SLOT_LABELS[item.shadowSlot] || '').replace('影子', '')}${item.reqLevel ? `・需求 Lv${item.reqLevel}` : ''}`
    : (ITEM_TYPE_LABELS[item.type] || '道具');
  if (item.element && item.element !== 'none' && ELEMENT_NAMES[item.element]) {
    type += ' · ' + (ELEMENT_ICONS[item.element] || '') + ELEMENT_NAMES[item.element];
  }
  html += `<div class="tt-type">${type}</div>`;
  /* 裝備的實際效果由資料產生（5d：效果以 rAthena 為準），原文說明放在下面當參考 */
  const fx = opts.descHtml == null && (item.type === 'weapon' || item.type === 'armor' || item.type === 'shadow') ? describeCardBonus(item) : [];
  if (fx.length) html += `<div class="tt-fx">${fx.map(l => `<div>${shopEsc(l)}</div>`).join('')}</div>`;
  html += opts.descHtml != null ? opts.descHtml : tooltipDescHtml(item.desc, fx.length > 0);
  html += marketLockHtml(itemId);
  const stats = [];
  const atk = statWithRefine(itemId, 'atk', refLevel);
  const def = statWithRefine(itemId, 'def', refLevel);
  if (atk) stats.push(`<span>ATK +${atk}</span>`);
  if (def) stats.push(`<span>DEF +${def}</span>`);
  const matk = statWithRefine(itemId, 'matk', refLevel);
  if (matk) stats.push(`<span>MATK +${matk}</span>`);
  if (item.mdef) stats.push(`<span>MDEF +${item.mdef}</span>`);
  if (item.hit) stats.push(`<span>HIT +${item.hit}</span>`);
  if (item.flee) stats.push(`<span>FLEE +${item.flee}</span>`);
  if (item.aspd) stats.push(`<span>ASPD +${item.aspd}</span>`);
  if (item.crit) stats.push(`<span>CRIT +${item.crit}</span>`);
  if (item.hp) stats.push(`<span>HP +${item.hp}</span>`);
  if (item.sp) stats.push(`<span>SP +${item.sp}</span>`);
  if (item.str) stats.push(`<span>STR +${item.str}</span>`);
  if (item.agi) stats.push(`<span>AGI +${item.agi}</span>`);
  if (item.vit) stats.push(`<span>VIT +${item.vit}</span>`);
  if (item.int) stats.push(`<span>INT +${item.int}</span>`);
  if (item.dex) stats.push(`<span>DEX +${item.dex}</span>`);
  if (item.luk) stats.push(`<span>LUK +${item.luk}</span>`);
  if (item.heal) stats.push(`<span>回復 ${item.heal} HP</span>`);
  if (item.healPct) stats.push(`<span>回復 ${item.healPct}% HP</span>`);
  if (item.restoreSp) stats.push(`<span>回復 ${item.restoreSp} SP</span>`);
  if (item.restoreSpPct) stats.push(`<span>回復 ${item.restoreSpPct}% SP</span>`);
  if (item.aspdPct) stats.push(`<span>攻擊速度 ${item.aspdPct > 0 ? '+' : ''}${item.aspdPct}%</span>`);
  if (stats.length) html += `<div class="tt-stats">${stats.join('')}</div>`;
  const maxSlots = opts.maxSlots || 0;
  const cards = opts.cards || [];
  if (maxSlots > 0) {
    html += `<div class="tt-slots">插槽 ${cards.length}/${maxSlots}</div>`;
    if (cards.length && typeof socketedCardsHtml === 'function') html += socketedCardsHtml(cards);
  }
  const ench = (opts.enchants || []).filter(id => id);
  const enchSlots = Math.max(opts.enchSlots || 0, ench.length);
  if (enchSlots > 0) {
    html += `<div class="tt-slots">附魔 ${ench.length}/${enchSlots}</div>`;
    if (ench.length) html += socketedCardsHtml(ench, '💠');
  }
  if (opts.compare) html += renderCompareBadge(itemId, refLevel, opts.instanceId, false, opts.cards);
  if (opts.hint) html += `<div class="tt-hint">${shopEsc(opts.hint)}</div>`;
  return html;
}
function placeEquipTooltip(tt, anchor) {
  tt.classList.add('show');
  const rect = anchor && anchor.getBoundingClientRect
    ? anchor.getBoundingClientRect()
    : { right: 0, left: 0, top: 0 };
  const tipW = tt.offsetWidth || 280;
  const tipH = tt.offsetHeight || 200;
  let left = rect.right + 8;
  let top = rect.top;
  if (left + tipW > window.innerWidth) left = rect.left - tipW - 8;
  if (left < 4) left = 4;
  if (top + tipH > window.innerHeight - 4) top = Math.max(4, window.innerHeight - tipH - 4);
  if (top < 4) top = 4;
  tt.style.left = left + 'px';
  tt.style.top = top + 'px';
}
function showShopItemTooltip(event, itemId) {
  const item = ITEMS[itemId];
  const tt = document.getElementById('ro-equip-tooltip');
  if (!item || !tt) return;
  const gear = item.type === 'weapon' || item.type === 'armor' || item.type === 'shadow';
  const click = event.type === 'click';
  if (!click && (bagTipPinned || equipSlotTipPinned)) return;
  tt.innerHTML = itemTooltipHtml(itemId, { maxSlots: item.slots || 0, compare: gear });
  if (click) pinBagTip();   // 點過就釘住，才能把滑鼠移上去捲
  placeEquipTooltip(tt, event.currentTarget || event.target);
}
/* 背包列只留一行縮寫，完整說明跟裝備欄共用同一顆浮層。
   ⓘ 點開的要釘住：手機沒有懸停，點一下還會補送 mouseleave，不釘住說明會瞬間關掉。 */
let bagTipPinned = false;
/* 釘住的要收得到滑鼠：平常的懸停提示不擋滑鼠，釘住還這樣的話，點捲軸會點到後面的畫面、當成點外面就關掉（使用者 2026-12-19） */
function pinBagTip() {
  bagTipPinned = true;
  const tt = document.getElementById('ro-equip-tooltip');
  if (tt) { tt.classList.add('interactive'); tt.scrollTop = 0; }
}
function showBagInfo(event, itemId, instanceId) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  pinBagTip();
  showBagTooltip(event, itemId, instanceId);
}
/* 不在自己背包的道具（交易所、兌換商、收購攤，使用者 2026-12-08）：精煉／卡片直接帶進來，cards 用逗號分隔 */
function showItemInfo(event, itemId, refine, cards) {
  showBagInfo(event, itemId, { refine: refine || 0, cards: cards ? String(cards).split(',').filter(Boolean) : [] });
}
function showBagTooltip(event, itemId, instanceId) {
  if (bagTipPinned && (!event || event.type !== 'click')) return;
  const item = ITEMS[itemId];
  const tt = document.getElementById('ro-equip-tooltip');
  if (!item || !tt) return;
  // 倉庫裡的個體裝備不在 state.instances，到倉庫找（倉庫的 ⓘ，使用者 2026-12-08）
  const inst = typeof instanceId === 'object' ? instanceId : !instanceId ? null : (state.instances && state.instances[instanceId])
    || (typeof loadWarehouse === 'function' ? (loadWarehouse().items || []).find(r => r.instanceId === instanceId) : null) || null;
  const card = typeof CARDS !== 'undefined' ? CARDS[itemId] : null;
  const opts = {
    refine: inst ? (inst.refine || 0) : 0,
    cards: inst && inst.cards ? inst.cards : [],
    maxSlots: item.slots || 0,
    compare: item.type === 'weapon' || item.type === 'armor' || item.type === 'shadow',
    instanceId: typeof instanceId === 'string' && state.instances && state.instances[instanceId] ? instanceId : null,
    ...enchTipOpts(inst),
  };
  if (card) {
    opts.descHtml = `<div class="tt-desc">${cardFxHtml(card)}</div>`
      + `<div class="tt-meta">插槽：${shopEsc(cardSlotLabel(card))}</div>`;
  }
  tt.innerHTML = itemTooltipHtml(itemId, opts);
  const row = (event.currentTarget && event.currentTarget.classList && event.currentTarget.classList.contains('inv-row'))
    ? event.currentTarget
    : (event.target && event.target.closest ? event.target.closest('.inv-row, .wh-row, .market-row, .town-npc-card, .shop-row, .codex-drop') : null);
  placeEquipTooltip(tt, row || event.currentTarget);
}
function dismissBagTip(ev) {
  const t = ev && ev.target;
  if (!t || !t.closest) return;
  if (t.closest('.wh-info-btn')) return;
  if (t.closest('#ro-equip-tooltip')) return;
  const slot = t.closest('.equipwin-slot');
  if (slot && !t.closest('button, a, input, select')) return;
  bagTipPinned = false;
  equipSlotTipPinned = false;
  const tt = document.getElementById('ro-equip-tooltip');
  if (tt) tt.classList.remove('show', 'interactive');
}
if (typeof document !== 'undefined' && !window.__bagTipDismiss) {
  window.__bagTipDismiss = true;
  document.addEventListener('touchstart', dismissBagTip, { passive: true });
  document.addEventListener('mousedown', dismissBagTip);
}

/* ---------------- 背包分頁 ----------------
   背包分成 武器／防具／卡片／道具 四類。卡片獨立成一類是因為它在資料上
   type 是 material，跟 900 多個素材混在一起會完全找不到。
   分類與子分類全部讀既有欄位（type / weaponType / armorType / CARDS.slot），不需要改資料。
------------------------------------------------- */
const INV_CATEGORIES = [
  { key: 'weapon', name: '武器', icon: '⚔️' },
  { key: 'armor',  name: '防具', icon: '🛡️' },
  { key: 'costume', name: '服飾', icon: '👒' },   // 頭部服飾（js/costume.js），只換外觀
  { key: 'shadow', name: '影子', icon: '🌑' },    // 影子裝備（js/shadow_gear.js，使用者 2026-11-24）
  { key: 'card',   name: '卡片', icon: '🃏' },
  { key: 'item',   name: '道具', icon: '🎒' }
];
const WEAPON_TYPE_LABELS = {
  // knuckle 原本被標成「拳刃」——拳刃是 katar，knuckle 是拳套，兩種不同武器
  dagger: '匕首', sword: '單手劍', tsword: '雙手劍', spear: '矛',
  mace: '鈍器', bow: '弓', knuckle: '拳套', katar: '拳刃', rod: '法杖',
  // 少了這兩個，94 本書與 142 把槍會全部掉進背包的「其他」分類裡
  book: '書', gun: '槍'
};
const ARMOR_TYPE_LABELS = {
  headgear: '頭飾', leather: '鎧甲', shield: '盾牌',
  garment: '披風', footgear: '鞋子', accessory: '飾品'
};
const ITEM_SUBTYPE_LABELS = { consumable: '消耗品', material: '素材', ammo: '箭矢', etc: '雜物' };
/* 道具依用途細分（使用者 2026-11-06：找東西太久）。由上往下第一個符合的就是它的分類 */
const ITEM_USE_LABELS = {
  ammo: '🏹 箭矢', heal: '🧪 回復', buff: '✨ 增益', pet: '🐾 寵物', refine: '🔨 精煉',
  box: '🎁 箱子／轉蛋', skill: '💎 技能耗材', enchant: '🔮 附魔', shadow: '👤 影子裝備',
  ticket: '🎫 兌換券', look: '💇 外觀', third: '🏛️ 三轉材料',
  consumable: '其他消耗品', material: '素材', etc: '雜物'
};
let _itemUseSets = null;
function itemUseSets() {
  if (_itemUseSets) return _itemUseSets;
  const pet = new Set(), skill = new Set(), refine = new Set();
  Object.values(typeof PETS !== 'undefined' ? PETS : {}).forEach(p => { if (p.tame) pet.add(p.tame); if (p.food) pet.add(p.food); });
  Object.keys(typeof TAME_TO_PET !== 'undefined' ? TAME_TO_PET : {}).forEach(id => pet.add(id));
  Object.values(typeof PET_ACCESSORY !== 'undefined' ? PET_ACCESSORY : {}).forEach(id => pet.add(id));   // 寵物飾品（名字不一定有「寵物」）
  Object.values(SKILLS).forEach(sk => { (sk.costItems || []).concat(sk.bottleItems || []).forEach(id => skill.add(id)); if (sk.catalyst) skill.add(sk.catalyst); });
  Object.values(typeof REFINEMENT_MATERIALS !== 'undefined' ? REFINEMENT_MATERIALS : {}).forEach(m => refine.add(m.id));
  Object.values(typeof ORE_SYNTHESIS !== 'undefined' ? ORE_SYNTHESIS : {}).forEach(o => refine.add(o.from));
  return (_itemUseSets = { pet, skill, refine });
}
function itemUseOf(itemId) {
  const d = ITEMS[itemId] || {};
  const n = d.name || '';
  const S = itemUseSets();
  if (d.type === 'ammo') return 'ammo';
  if (typeof isGodlyMat === 'function' && isGodlyMat(itemId)) return 'third';   // 三轉信物（使用者 2026-12-13：不要混在素材裡）
  if (/^影子/.test(n)) return 'shadow';
  if (S.pet.has(itemId) || /寵物/.test(n)) return 'pet';
  if (S.refine.has(itemId) || /精煉|神之金屬|鋁原石/.test(n)) return 'refine';
  if (d.boxOpen || /箱|轉蛋|禮盒|福袋|寶盒|禮包|袋子|卡片簿|卡冊/.test(n)) return 'box';
  if (d.heal || d.healPct || d.restoreSp || d.restoreSpPct || d.reviveAlly) return 'heal';
  if (d.aspdPct || (typeof EXP_DROP_CANDY !== 'undefined' && EXP_DROP_CANDY[itemId])
    || (d.type === 'consumable' && (d.bonus || d.str || d.agi || d.vit || d.int || d.dex || d.luk))) return 'buff';
  if (S.skill.has(itemId) || /礦石$|陷阱|聖水/.test(n)) return 'skill';
  if (/附魔|石\((頭|披|鎧|鞋|盾|武|飾|衣)/.test(n)) return 'enchant';
  if (/券|兌換/.test(n)) return 'ticket';
  if (d.hairPick || /染料|髮型|^\[衣裝\]/.test(n)) return 'look';
  if (d.type === 'consumable') return 'consumable';
  if (d.type === 'material') return 'material';
  return 'etc';
}

/* 背包專用的分類：帶附魔（掉落附帶的，js/drop_enchant.js），同一件也還在武器／防具裡 */
const INV_BAG_CATEGORIES = INV_CATEGORIES.concat(DROP_ENCHANT_ON ? [{ key: 'ench', name: '附魔', icon: '💠' }] : []);
const invInCat = (r, c) => c === 'ench' ? !!r.instanceId && hasDropEnch((state.instances || {})[r.instanceId]) : invCategoryOf(r.item) === c;
let invCategory = 'weapon';
let invSub = 'all';
let invSearch = '';        // 四個分類共用同一個搜尋字串
let invSort = 'name';      // name | qty | value | recent
let invRecent = null;      // 依最近取得：打開或切換時記下順序，看的時候不跳動
const invRowKey = r => r.instanceId || r.item;
function invRecentMark() { invRecent = new Map(state.inventory.map((r, i) => [invRowKey(r), i])); }

function invCategoryOf(itemId) {
  if (CARDS[itemId]) return 'card';
  const d = ITEMS[itemId];
  if (!d) return 'item';
  if (d.type === 'weapon') return 'weapon';
  if (d.type === 'armor') return 'armor';
  if (d.type === 'costume') return 'costume';
  if (d.type === 'shadow') return 'shadow';
  return 'item';
}
const SHADOW_SLOT_LABELS = { shadow_weapon: '影子武器', shadow_armor: '影子鎧甲', shadow_shield: '影子盾牌', shadow_shoes: '影子鞋子', shadow_earring: '影子耳環', shadow_pendant: '影子墜子' };
// 子分類的值與顯示名稱
function invSubOf(itemId) {
  const cat = invCategoryOf(itemId);
  const d = ITEMS[itemId];
  if (cat === 'weapon') return d.weaponType || 'other';
  if (cat === 'armor') return d.armorType || 'other';
  if (cat === 'card') return (CARDS[itemId].slot || 'any');
  if (cat === 'costume') return (d.costumeSlots || ['head_top'])[0];
  if (cat === 'shadow') return d.shadowSlot || 'other';
  return itemUseOf(itemId);
}
function invSubLabel(cat, sub) {
  if (cat === 'ench') return WEAPON_TYPE_LABELS[sub] || ARMOR_TYPE_LABELS[sub] || '其他';
  if (cat === 'weapon') return WEAPON_TYPE_LABELS[sub] || '其他';
  if (cat === 'armor') return ARMOR_TYPE_LABELS[sub] || '其他';
  if (cat === 'card') return CARD_SLOT_LABELS[sub] || sub;
  if (cat === 'costume') return COSTUME_SLOT_NAME[sub] || sub;
  if (cat === 'shadow') return SHADOW_SLOT_LABELS[sub] || sub;
  return ITEM_USE_LABELS[sub] || ITEM_SUBTYPE_LABELS[sub] || sub;
}

/* 裝備比較：算出「換上這件」相對於「目前穿的那件」的數值差。
   只比裝備本身的欄位（含精煉加成），不含卡片——卡片是插在裝備上的，
   換裝時不會跟著走，把它算進去會讓比較結果誤導。 */
const COMPARE_STATS = [
  ['atk', 'ATK'], ['matk', 'MATK'], ['def', 'DEF'], ['mdef', 'MDEF'],
  ['hit', 'HIT'], ['flee', 'FLEE'], ['critRate', '暴擊'], ['perfectDodge', '完全迴避'],
  ['hp', 'MaxHP'], ['sp', 'MaxSP'],
  ['str', 'STR'], ['agi', 'AGI'], ['vit', 'VIT'], ['int', 'INT'], ['dex', 'DEX'], ['luk', 'LUK']
];
// 這件裝備會佔用哪個欄位（用來決定跟誰比）
/* 直接沿用引擎決定「這件會裝到哪一格」的同一套邏輯。
   自己寫一份簡化版會出錯：頭飾一律當成「頭上」，害頭中／頭下的裝備
   （例：金屬口罩是頭下）跑去跟頭上那件比；飾品也一律比飾品1。 */
function targetSlotOf(itemId) {
  const d = ITEMS[itemId];
  if (!d) return null;
  if (d.type !== 'weapon' && d.type !== 'armor') return null;
  return resolveEquipSlotFor(itemId);
}
// 精煉度現在是跟著「那一件」走，不能從 itemId 反查，必須由呼叫端傳進來
function statWithRefine(itemId, key, ref) {
  const d = ITEMS[itemId];
  if (!d) return 0;
  let v = typeof d[key] === 'number' ? d[key] : 0;
  // 精煉只加成武器 ATK 與防具 DEF，跟 equippedAtk()/equippedDef() 的算法一致
  ref = ref || 0;
  if (ref > 0 && key === 'atk' && d.type === 'weapon') v += getRefinementAtkBonus(ref, getRefineWeaponLv(d));
  if (ref > 0 && key === 'def' && d.type === 'armor') v += getRefinementDefBonus(ref);
  return v + refineOnlyBonus(d, key, ref);
}
/* 裝備自己隨精煉變動的加成（緋紅色的精煉²、每精煉 +N、「精煉 +N 以上」分段），算法同 engine 的裝備加成。
   等級、職業等跟角色有關的條件不算，說明框只顯示這件裝備在這個精煉下的數字 */
function refineOnlyBonus(d, key, ref) {
  const r = d.perRefineCap != null ? Math.min(ref, d.perRefineCap) : ref;
  const of = (t, n) => (t && typeof t[key] === 'number' ? t[key] * n : 0);
  let v = of(d.perRefine, r) + of(d.perRefineSquare, r * r) + of(d.perRefineSquareMatk, r * r)
    + of(d.perRefineSquareMatkHalf, r * r / 2) + of(d.per2Refine, Math.floor(r / 2))
    + of(d.per2RefineExtra, Math.floor(r / 2)) + of(d.per3Refine, Math.floor(r / 3))
    + of(d.per4Refine, Math.floor(r / 4)) + of(d.per5Refine, Math.floor(r / 5));
  (d.condBonus || []).forEach(cb => {
    const w = cb.when || {};
    const ks = Object.keys(w);
    if (!ks.length || ks.some(k => k !== 'refineMin' && k !== 'refineMax')) return;
    if (w.refineMin != null && ref < w.refineMin) return;
    if (w.refineMax != null && ref > w.refineMax) return;
    v += of(cb.bonus, 1);
  });
  return Math.floor(v);
}
function compareEquip(itemId, newRefine) {
  const slot = targetSlotOf(itemId);
  if (!slot) return null;
  const curId = getEquipBaseItemId(slot);
  const curRef = getRefinementLevel(slot);
  const rows = [];
  COMPARE_STATS.forEach(([key, label]) => {
    const nv = statWithRefine(itemId, key, newRefine);
    const cv = curId ? statWithRefine(curId, key, curRef) : 0;
    if (nv === 0 && cv === 0) return;
    rows.push({ label, cur: cv, next: nv, diff: nv - cv });
  });
  return { slot, curId, curRef, rows };
}
/* 換裝比較：優先顯示**角色實際數值**會怎麼變（ATK/DEF/最大HP/命中…）。

   以前只比「裝備欄位上寫的數字」，那跟真正打出來的傷害是兩回事：
   武器 ATK 要經過精煉曲線、卡片與條件式加成（#19）、素質衍生的 ATK 也會跟著動。
   現在走 engine.js 的 previewEquipDelta()——暫時穿上去重算一次再還原，數字保證跟實戰一致。
   穿不上的（職業／等級擋住）沒辦法模擬，退回舊的「只比裝備本身數值」並標明原因。 */
function renderCompareBadge(itemId, newRefine, instanceId, compact, cards) {
  const slot = targetSlotOf(itemId);
  if (!slot) return '';
  const curId = getEquipBaseItemId(slot);
  const curRef = getRefinementLevel(slot);
  const curName = curId ? `${curRef > 0 ? '+' + curRef + ' ' : ''}${getItemDisplayName(curId)}` : '（空欄位）';

  const prev = typeof previewEquipDelta === 'function' ? previewEquipDelta(itemId, instanceId, { refine: newRefine || 0, cards }) : null;
  if (prev) {
    if (!prev.changes.length) return compact
      ? `<div class="inv-compare same" title="對比 ${shopEsc(curName)}：角色數值沒有變化">＝ 數值不變</div>`
      : `<div class="inv-compare same">對比 ${curName}：角色數值沒有變化</div>`;
    // 兩欄的小卡只放得下 3 項：先列戰鬥數值，素質排後面（完整的在滑鼠提示）
    const list = compact ? prev.changes.slice().sort((a, b) => (a.key[0] === '_') - (b.key[0] === '_')) : prev.changes;
    const parts = list.map(c =>
      `<span class="cmp-${c.delta > 0 ? 'up' : 'down'}">${c.label} ${c.delta > 0 ? '▲+' : '▼'}${c.delta}</span>`
    );
    /* 卡片版（使用者 2026-11-23：換裝清單改兩欄）只列前 3 項，完整的放滑鼠提示 */
    if (compact) {
      const full = prev.changes.map(c => `${c.label} ${c.delta > 0 ? '+' : ''}${c.delta}`).join('、');
      return `<div class="inv-compare" title="對比 ${shopEsc(curName)}：${shopEsc(full)}">${parts.slice(0, 3).join('')}${parts.length > 3 ? '…' : ''}</div>`;
    }
    return `<div class="inv-compare">對比 ${curName}：${parts.join('')}</div>`;
  }

  const cmp = compareEquip(itemId, newRefine);
  if (!cmp || !cmp.rows.length) return '';
  const parts = cmp.rows.filter(r => r.diff !== 0).map(r =>
    `<span class="cmp-${r.diff > 0 ? 'up' : 'down'}">${r.label} ${r.diff > 0 ? '▲+' : '▼'}${r.diff}</span>`
  );
  if (!parts.length) return `<div class="inv-compare same">與目前裝備數值相同</div>`;
  return `<div class="inv-compare">（穿不上，只比裝備數值）對比 ${curName}：${parts.join('')}</div>`;
}

// 不認識的分類就退回第一類：下面 renderInventoryTab() 有一處 INV_CATEGORIES.find(...).name，
// 傳進沒有的 key 會直接讓整個背包分頁掛掉
function setInvCategory(c) {
  invCategory = INV_BAG_CATEGORIES.some(x => x.key === c) ? c : INV_CATEGORIES[0].key;
  invSub = 'all';
  renderInventoryTab();
}
function setInvSub(s) { invSub = s; renderInventoryTab(); }
function setInvSort(s) { invSort = s; invRecentMark(); renderInventoryTab(); }
function onInvSearch(v, ev) {
  if (imeComposing(ev)) return;          // 注音組字中不重畫，見 imeComposing()
  invSearch = (v || '').trim().toLowerCase();
  renderInventoryTab();
  refocusSearch('inv-search');
}

/* 裝備視窗：RO 原版底圖（深色反轉），10 格座標見 EQUIPWIN_POS */
const EQUIPWIN_POS = {
  head_top:    { x: 6.1,  y: 13.1, name: '頭上' },
  head_bottom: { x: 6.1,  y: 32.3, name: '頭下' },
  weapon:      { x: 6.1,  y: 52.3, name: '武器' },
  garment:     { x: 6.1,  y: 72.3, name: '披風' },
  accessory1:  { x: 6.1,  y: 92.3, name: '飾品1' },
  head_mid:    { x: 93.6, y: 13.1, name: '頭中' },
  armor:       { x: 93.6, y: 32.3, name: '身體' },
  shield:      { x: 93.6, y: 52.3, name: '左手' },
  footgear:    { x: 93.6, y: 72.3, name: '鞋子' },
  accessory2:  { x: 93.6, y: 92.3, name: '飾品2' },
  ammo:        { x: 50.4, y: 88.5, name: '箭矢' },   // 中間那顆大橢圓（原本是角色影子）
};

function buildEquipPanelHtml() {
  return buildEquipWinHtml();
}
/* 裝備欄正中畫一幀待機紙娃娃。跟戰場同一套圖層，不另外做靜圖。 */
function paintEquipDoll() {
  const host = document.getElementById('equipwin-doll');
  if (!host || !window.PAPERDOLL || typeof paperdollParts !== 'function') return;
  const parts = paperdollParts(true);   // 裝備欄不畫大嘴鳥（使用者 2026-11-21）
  if (!parts) { host.replaceChildren(); return; }
  let canvas = host.querySelector('canvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    host.appendChild(canvas);
  }
  /* 裝備欄用正面站姿（idle），不用備戰側面圖。 */
  paintDollStill(canvas, parts, paintEquipDoll);
  /* 放大（使用者 2026-11-22：比照 RO）：頭頂（不含帽子）落在左欄第二格的中間。
     用身體＋頭髮待機那格算頭頂離腳底多高，倍率固定，戴高帽子也不會讓人縮小 */
  const plain = parts[0].replace('_mount/', '/');
  const bodyPart = window.PAPERDOLL.clip[plain] ? plain : parts[0];
  const body0 = paperdollFrame(bodyPart, 'idle', 0);
  const headPart = parts.find(p => p.indexOf('head/') === 0);
  const head0 = headPart && paperdollFrame(headPart, 'idle', 0);
  let headAbove = body0 ? -body0[1] + 24 : 85;   // 腳底到頭頂的像素（拿不到頭髮圖時用估計值）
  if (body0 && head0 && head0[2].length) {
    const al = paperdollAlign(headPart, body0, head0);
    const r = window.PAPERDOLL.img[headPart].f[head0[2][0]];
    headAbove = -(al[1] + head0[2][2] - r[3] / 2);
  }
  headAbove = Math.max(40, headAbove);
  const doll = host.closest('.rowin-doll');
  const row2 = doll && doll.parentElement.querySelectorAll('.rowin-col')[0].querySelectorAll('.rowin-row')[1];
  let k = 1.6;
  if (row2 && host.clientHeight) {
    const hb = host.getBoundingClientRect(), r2 = row2.getBoundingClientRect();
    k = Math.max(1, (hb.bottom - 6 - (r2.top + r2.height / 2)) / headAbove);
  }
  canvas.style.width = Math.round(canvas.width * k) + 'px';
  canvas.style.height = Math.round(canvas.height * k) + 'px';
}
function equipWinLabel(itemId, cards) {
  return String(getEquipNameWithCards(itemId, cards) || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// RO 底圖版：把 10 格（＋箭矢格）用百分比疊在底圖上
/* 裝備欄（使用者 2026-11-22：比照 RO 原生視窗）：標題列＋分頁＋左右兩欄「圖示＋名稱」，中間角色。
   左欄：頭上、頭下、武器、披風、飾品1；右欄：頭中、身體、左手、鞋子、飾品2（同 EQUIPWIN_POS 的左右與上下順序） */
const EQUIPWIN_COLS = (() => {
  const keys = Object.keys(EQUIPWIN_POS).filter(k => k !== 'ammo');
  const by = side => keys.filter(k => (EQUIPWIN_POS[k].x < 50) === (side === 'L')).sort((a, b) => EQUIPWIN_POS[a].y - EQUIPWIN_POS[b].y);
  return { L: by('L'), R: by('R') };
})();
function equipWinRow(side, o) {
  return `<div class="rowin-row ${side}${o.empty ? ' empty' : ''}${o.cls ? ' ' + o.cls : ''}" ${o.attrs || ''}>
    <div class="equipwin-slot${o.slotCls ? ' ' + o.slotCls : ''}">${o.icon || ''}</div>
    <div class="rowin-name"><span>${o.label}</span></div></div>`;
}
function equipWinFrame(tabsHtml, left, right, footHtml) {
  // 騎乘／獵鷹：角色旁邊一顆 off（比照 RO），按了下鳥或放走獵鷹
  const off = state.riding ? `<button class="rowin-off" title="下大嘴鳥" onclick="uiConfirm('下大嘴鳥？要再騎得回主城租借服務員那裡重新租。').then(ok=>{if(ok){dismountPeco();renderAll()}})">off</button>`
    : state.falconRent ? `<button class="rowin-off" title="放走獵鷹" onclick="uiConfirm('放走獵鷹？要再帶得回主城租借服務員那裡重新租。').then(ok=>{if(ok){returnFalcon();renderAll()}})">off</button>`
    : cartStyleOf(state) ? '<button class="rowin-off" title="手推車：換外觀、歸還" onclick="openCartModal()">🛒</button>' : '';
  const showCos = typeof COSTUME_SLOTS !== 'undefined'
    ? `<label class="rowin-check"><input type="checkbox" ${state.showCostume === false ? '' : 'checked'} onchange="state.showCostume=this.checked;saveGame();renderEquipTab()"> 顯示服飾外觀</label>` : '';
  // 主城真人假人：連上世界頻道時，這個角色會出現在別人的主城（js/fake_players.js）
  const hubShow = `<label class="rowin-check" title="連上世界頻道時，這個角色的外觀會出現在其他玩家的主城裡走動"><input type="checkbox" ${state.hubHide ? '' : 'checked'} onchange="setHubHide(!this.checked)"> 在別人的主城出現</label>`;
  return `<div class="rowin">
    <div class="rowin-title">裝備欄</div>${tabsHtml}
    <div class="rowin-body">
      <div class="rowin-col">${left.join('')}</div>
      <div class="rowin-doll"><div class="equipwin-doll" id="equipwin-doll"></div>${off}</div>
      <div class="rowin-col">${right.join('')}</div>
    </div>
    <div class="rowin-foot">${footHtml || ''}${showCos}${hubShow}</div></div>`;
}
/* 箭矢格（視窗底部）：拿弓或已經裝了箭才出現；點了選箭／卸下 */
function equipWinAmmoHtml() {
  const ammoId = getEquippedAmmoId();
  const bow = needsAmmo();
  if (!ammoId && !bow) return '';
  const d = ammoId ? ITEMS[ammoId] : null;
  const qty = getAmmoCount();
  return `<div class="rowin-ammo${bow && qty <= 0 ? ' warn' : ''}" onclick="showAmmoSelect()" title="點一下選擇箭矢">
    <div class="equipwin-slot">${d ? `<img src="${itemImgSrc(ammoId)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">` : ''}</div>
    <span>${d ? `${shopEsc(d.name)} ×${qty}` : '箭矢：未裝備'}</span>
    ${d ? `<button class="btn-small ghost" onclick="event.stopPropagation();unequipAmmo();renderEquipTab();renderTopBar();">卸下</button>` : ''}</div>`;
}
function buildEquipWinHtmlInner(tabsHtml) {
  const weaponId = getEquipBaseItemId('weapon');
  const twoHanded = isTwoHanded(weaponId);
  const row = (key, side) => {
    const p = EQUIPWIN_POS[key];
    const shadow = (key === 'shield' && twoHanded);   // 左手被雙手武器佔住時，顯示同一把武器
    const srcSlot = shadow ? 'weapon' : headOwnerSlot(key);   // 佔多格的頭飾：被佔的格子也顯示同一頂
    const itemId = getEquipBaseItemId(srcSlot);
    if (!itemId) return equipWinRow(side, { empty: true, label: p.name });
    const ref = getRefinementLevel(srcSlot);
    const cards = getEquippedCards(srcSlot);
    return equipWinRow(side, {
      slotCls: shadow || srcSlot !== key ? 'two-hand-shadow' : '',
      attrs: `title="${p.name}" onmouseenter="showEquipTooltip(event,'${srcSlot}')" onmouseleave="hideEquipTooltip()" onclick="openEquipSlotPanel(event,'${srcSlot}')"`,
      icon: `<img src="${itemImgSrc(itemId)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('armor')}'">${cards.length ? `<span class="equipwin-card">🃏</span>` : ''}`,
      label: `${ref > 0 ? `+${ref} ` : ''}${equipWinLabel(itemId, cards)}`,
    });
  };
  return equipWinFrame(tabsHtml || '', EQUIPWIN_COLS.L.map(k => row(k, 'L')), EQUIPWIN_COLS.R.map(k => row(k, 'R')), equipWinAmmoHtml());
}
// 底圖版也要有箭矢的操作入口（中間那顆橢圓只是顯示，按鈕仍放在下方一列）
function buildEquipWinHtml() {
  // 比照 RO：一般裝備／特殊裝備（服飾）兩個分頁（使用者 2026-11-21）
  const special = state.equipWinTab === 'special' && typeof COSTUMES !== 'undefined';
  const tabs = typeof COSTUMES !== 'undefined' ? `<div class="rowin-tabs">
    <button class="${special ? '' : 'on'}" onclick="state.equipWinTab='normal';renderEquipTab()">一般裝備</button>
    <button class="${special ? 'on' : ''}" onclick="state.equipWinTab='special';renderEquipTab()">特殊裝備</button></div>` : '';
  if (special) return buildCostumeWinHtml(tabs);
  return buildEquipWinHtmlInner(tabs) + (needsAmmo() && getAmmoCount() <= 0 ? `<div class="ammo-warn">沒箭矢，弓無法攻擊！</div>` : '');
}
/* 特殊裝備分頁：同一張裝備欄底圖，放服飾與影子裝備 */
function costumeIconHtml(itemId) {
  return `<img src="${itemImgSrc(itemId)}" onerror="this.onerror=null;this.replaceWith(Object.assign(document.createElement('span'),{className:'costume-icon',textContent:'👒'}))">`;
}
/* 特殊裝備分頁：服飾頭上（左一）、頭下（左二）、頭中（右一）、服飾披肩；
   影子裝備放在一般裝備對應的位置（武器→影子武器、鎧甲→影子鎧甲、盾→影子盾牌、鞋→影子鞋子、飾品→影子耳環／墜子），比照官方 */
const SHADOW_OF_NORMAL = { weapon: 'shadow_weapon', armor: 'shadow_armor', shield: 'shadow_shield', footgear: 'shadow_shoes', accessory1: 'shadow_earring', accessory2: 'shadow_pendant' };
function shadowWinRow(slot, side) {
  const id = getEquipBaseItemId(slot);
  const sel = equipPickCat === 'shadow' && equipPickSub === slot ? 'sel' : '';
  if (!id || !ITEMS[id]) return equipWinRow(side, { empty: true, cls: sel, label: SHADOW_SLOT_LABELS[slot], attrs: `onclick="equipPickCat='shadow';equipPickSub='${slot}';renderEquipTab()"` });
  const ref = getRefinementLevel(slot);
  return equipWinRow(side, { cls: 'shadow ' + sel, icon: `<img src="${itemImgSrc(id)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('armor')}'">`,
    label: (ref > 0 ? '+' + ref + ' ' : '') + shopEsc(ITEMS[id].name), attrs: `title="${SHADOW_SLOT_LABELS[slot]}" onclick="openShadowSlotPanel(event,'${slot}')"` });
}
function openShadowSlotPanel(event, slot) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  const tt = document.getElementById('ro-equip-tooltip');
  const id = getEquipBaseItemId(slot);
  if (!tt || !id || !ITEMS[id]) return;
  equipSlotTipPinned = true;
  bagTipPinned = false;
  const inst = getEquipInstance(slot);
  tt.innerHTML = itemTooltipHtml(id, { refine: inst ? inst.refine || 0 : 0, cards: getEquippedCards(slot), ...enchTipOpts(inst) }) + `<div class="tt-actions">
    <button type="button" class="btn-small" onclick="closeEquipSlotPanel();unequipItem('${slot}');renderEquipTab();renderTopBar()">卸下</button></div>`;
  const slotEl = event && event.target && event.target.closest ? event.target.closest('.rowin-row') : null;
  placeEquipTooltip(tt, slotEl || (event && event.currentTarget));
  tt.classList.add('interactive');
}
function buildCostumeWinHtml(tabsHtml) {
  const row = (slot, side) => {
    const id = slot && state.costume && state.costume[slot];
    const d = id && costumeDef(id);
    if (!slot) return equipWinRow(side, { empty: true, cls: 'off', label: '' });
    const sel = equipPickCat === 'costume' && equipPickSub === slot ? 'sel' : '';
    if (!d) return equipWinRow(side, { empty: true, cls: sel, label: '服飾' + COSTUME_SLOT_NAME[slot], attrs: `onclick="equipPickCat='costume';equipPickSub='${slot}';renderEquipTab()"` });
    // 點一下：說明＋卸下（手機不用連點兩下，使用者 2026-11-22）
    return equipWinRow(side, { cls: 'costume ' + sel, icon: costumeIconHtml(id), label: shopEsc(ITEMS[id].name),
      attrs: `title="服飾 ${COSTUME_SLOT_NAME[slot]}" onclick="openCostumeSlotPanel(event,'${id}')"` });
  };
  const cell = (k, side) => SHADOW_OF_NORMAL[k] ? shadowWinRow(SHADOW_OF_NORMAL[k], side) : row(COSTUME_SLOTS.includes(k) ? k : null, side);
  const L = EQUIPWIN_COLS.L.map(k => cell(k, 'L'));
  const R = EQUIPWIN_COLS.R.map(k => cell(k, 'R'));
  return equipWinFrame(tabsHtml, L, R);
}
function openCostumeSlotPanel(event, id) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  const tt = document.getElementById('ro-equip-tooltip');
  if (!tt || !ITEMS[id]) return;
  equipSlotTipPinned = true;
  bagTipPinned = false;
  tt.innerHTML = itemTooltipHtml(id, {}) + costumeEnchTipHtml(id) + `<div class="tt-actions">
    <button type="button" class="btn-small" onclick="closeEquipSlotPanel();takeOffCostume('${id}');renderEquipTab()">卸下</button></div>`;
  const slotEl = event && event.target && event.target.closest ? event.target.closest('.rowin-row') : null;
  placeEquipTooltip(tt, slotEl || (event && event.currentTarget));
  tt.classList.add('interactive');
}
function costumeWearUi(id) {
  const why = wearCostume(id);
  if (why) showToast(why);
  renderEquipTab();
}
// 服飾頭飾圖層載入完：裝備欄的紙娃娃重畫（戰場那邊每拍會自己換）
function onCostumeHatLoaded() {
  if (typeof state !== 'undefined' && state && activeTab === 'equip') renderEquipTab();
  // 選角畫面也要重畫（使用者 2026-11-22：穿著服飾的角色在選角畫面看不到）
  const list = document.getElementById('slot-list');
  if (list && list.offsetParent) renderSlotList();
}
/* 點裝備格：浮層顯示完整說明與卸下／插卡／精煉，不切換分頁。 */
let equipSlotTipPinned = false;

function equipSlotActionsHtml(slotKey) {
  const cards = getEquippedCards(slotKey);
  const maxSlots = getEquipCardSlots(slotKey);
  return `<div class="tt-actions">
    <button type="button" class="btn-small" onclick="equipSlotActionUnequip('${slotKey}')">卸下</button>
    ${maxSlots > cards.length ? `<button type="button" class="btn-small ghost" onclick="equipSlotActionCards('${slotKey}')">插卡</button>` : ''}
    ${cards.length ? `<button type="button" class="btn-small ghost danger" onclick="equipSlotActionRemoveCard('${slotKey}')">取出卡片</button>` : ''}
    <button type="button" class="btn-small ghost" onclick="equipSlotActionRefine('${slotKey}')">精煉</button>
    ${typeof cloudConf === 'function' && cloudConf() ? `<button type="button" class="btn-small ghost" onclick="closeEquipSlotPanel();shareEquipToChat('${slotKey}')">分享到世界頻道</button>` : ''}
  </div>`;
}

/* 世界頻道的裝備分享（T21，chat/game-world-chat.js 呼叫）。item = { item, refine, cards }，由雲端從存檔讀出 */
function sharedItemLabel(it) {
  if (!it || !ITEMS[it.item]) return '［未知道具］';
  const cards = (it.cards || []).length;
  return `［${it.refine > 0 ? '+' + it.refine + ' ' : ''}${getEquipNameWithCards(it.item, it.cards)}${cards ? ` ◆${cards}` : ''}］`;
}
function showSharedItem(it, anchor) {
  const tt = document.getElementById('ro-equip-tooltip');
  if (!tt || !it || !ITEMS[it.item]) return;
  equipSlotTipPinned = true;
  bagTipPinned = false;
  tt.innerHTML = itemTooltipHtml(it.item, { refine: it.refine || 0, cards: it.cards || [], maxSlots: ITEMS[it.item].slots || 0, ...enchTipOpts(it) })
    + `<div class="tt-note">玩家分享（雲端存檔裡的真實資料）</div>`
    + `<div class="tt-actions"><button type="button" class="btn-small" onclick="closeEquipSlotPanel()">關閉</button></div>`;
  placeEquipTooltip(tt, anchor);
  tt.classList.add('interactive');
}
window.sharedItemLabel = sharedItemLabel;
window.showSharedItem = showSharedItem;

function openEquipSlotPanel(event, slotKey) {
  if (event) { event.stopPropagation(); event.preventDefault(); }
  const itemId = getEquipBaseItemId(slotKey);
  if (!itemId) return;
  const item = ITEMS[itemId];
  const tt = document.getElementById('ro-equip-tooltip');
  if (!item || !tt) return;
  equipSlotTipPinned = true;
  bagTipPinned = false;
  const refLevel = getRefinementLevel(slotKey);
  const slotCards = getEquippedCards(slotKey);
  const maxSlots = getEquipCardSlots(slotKey);
  tt.innerHTML = itemTooltipHtml(itemId, {
    refine: refLevel,
    cards: slotCards,
    maxSlots: maxSlots,
    ...enchTipOpts(getEquipInstance(slotKey)),
  }) + equipSlotActionsHtml(slotKey);
  const slotEl = event && event.target && event.target.closest
    ? event.target.closest('.equipwin-slot')
    : null;
  placeEquipTooltip(tt, slotEl || (event && event.currentTarget));
  tt.classList.add('interactive');
}

function closeEquipSlotPanel() {
  equipSlotTipPinned = false;
  const tt = document.getElementById('ro-equip-tooltip');
  if (tt) {
    tt.classList.remove('show', 'interactive');
  }
}

function equipSlotActionUnequip(slotKey) {
  closeEquipSlotPanel();
  unequipItem(slotKey);
  refreshEquipViews();
  renderTopBar();
}
function equipSlotActionCards(slotKey) {
  closeEquipSlotPanel();
  showCardSelect(slotKey);
}
function equipSlotActionRemoveCard(slotKey) {
  closeEquipSlotPanel();
  doRemoveCard(slotKey);
}
function equipSlotActionRefine(slotKey) {
  closeEquipSlotPanel();
  showRefinePanel(slotKey);
}

/* 箭矢狀態列：裝了哪種箭、剩幾支；拿弓卻沒箭時給明顯警告 */

// 選箭矢：只列背包裡真的有的箭
function showAmmoSelect() {
  const el = document.getElementById('tab-equip');
  if (!el) return;
  const rows = state.inventory.filter(r => !r.instanceId && isAmmoItem(r.item) && r.qty > 0);
  let html = `<h3 class="panel-title">🏹 選擇箭矢</h3>`;
  html += `<button class="btn-small" onclick="renderEquipTab()">← 返回裝備欄</button>`;
  if (!rows.length) {
    html += `<div class="equip-pick-empty">背包裡沒有箭矢。弓箭手可以在城鎮的武器商人買到。</div>`;
  } else {
    html += rows.map(r => {
      const d = ITEMS[r.item];
      const on = getEquippedAmmoId() === r.item;
      return `<div class="equip-pick-row${on ? ' equipped' : ''}">
        <img src="${itemImgSrc(r.item)}" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
        <div class="equip-pick-info">
          <div class="equip-pick-name">${d.name}　<span class="ammo-qty">×${r.qty}</span></div>
          <div class="equip-pick-stats">ATK +${d.atk || 0}${d.element && d.element !== 'none' ? `　${ELEMENT_ICONS[d.element]}${ELEMENT_NAMES[d.element]}屬性` : '　無屬性'}</div>
        </div>
        ${on ? `<span class="equip-pick-stats">使用中</span>`
             : `<button class="btn-small" onclick="equipAmmo('${r.item}');renderEquipTab();renderTopBar();">裝備</button>`}
      </div>`;
    }).join('');
  }
  el.innerHTML = html;
}

/* ---------------- 裝備分頁 ----------------
   上半是裝備欄（sticky 釘住不動），下半列出背包裡「本職業穿得上」的武器／防具，
   直接點就換裝。個體裝備（精煉／插卡過的）跟普通那疊分開列，各自是一件。
------------------------------------------------- */
let equipPickCat = 'weapon';   // 'weapon' | 'armor'
let equipPickSub = 'all';       // 子分類：武器類型／防具部位（比照背包 tab，使用者 2026-11-12）
function setEquipPickCat(c) { equipPickCat = c; equipPickSub = 'all'; renderEquipTab(); }
function setEquipPickSub(s) { equipPickSub = s; renderEquipTab(); }
/* 武器／防具分頁鈕 */
function equipPickTabsHtml() {
  const btn = (key, label) => `<button class="btn-small ${equipPickCat === key ? 'active' : 'ghost'}"
    onclick="setEquipPickCat('${key}')">${label}</button>`;
  return btn('weapon', '⚔️ 武器') + btn('armor', '🛡️ 防具') + (typeof COSTUME_SLOTS !== 'undefined' ? btn('costume', '👒 服飾') : '')
    + (typeof SHADOW_SLOTS !== 'undefined' ? btn('shadow', '🌑 影子') : '');
}

/* 裝備欄現在住在「裝備」分頁，但背包分頁也會顯示個體裝備列，
   兩邊都可能因為換裝／精煉／插卡而需要重畫——重畫目前看得到的那個就好 */
function refreshEquipViews() {
  if (activeTab === 'inventory') renderInventoryTab();
  else renderEquipTab();
}

/* 這件裝備目前這個職業穿不穿得上。
   reqJob 寫的是「本職」名稱（例：日本刀是 swordsman/merchant/thief），
   而二轉職業穿得下一轉的裝備，所以要比對整條職業鏈（騎士＝novice→swordsman→knight）。
   沒寫 reqJob 的視為全職業通用。

   武器還要多過一關**武器分類**：官方有些武器沒寫職業限制，靠的是「這個職業能不能用書／槍」
   這條規則擋（預言錄就是這種，reqJob 空白但騎士拿不動書）。
   只看 reqJob 的話，清單會列出按下去才被 equipBlockReason() 打回票的東西。 */
function canJobEquip(def) {
  if (!def) return false;
  if (itemJobBlock(def)) return false;
  if (def.type === 'weapon' && typeof jobCanUseWeapon === 'function' && !jobCanUseWeapon(state.jobId, def.id)) return false;
  return true;
}

/* 裝備頁的數值面板（使用者 2026-11-09）：像 RO 的狀態視窗，浮在右側面板的左邊，
   換裝馬上看到素質與 ATK／DEF 變化。左邊放不下（窄螢幕）就放進裝備頁最上面。 */
function equipStatFloatHtml() {
  const jb = computeJobBonuses();
  const critBuff = buffMult('crit'), hitBuff = buffMult('hit');
  const crit = Math.min(100, Math.round(state.critRate * critBuff.mult + critBuff.flatBonus));
  const hit = Math.round(state.hit * hitBuff.mult + hitBuff.flatBonus);
  const stats = STAT_KEYS.map(k => {
    const bd = (state._statBreakdown && state._statBreakdown[k]) || null;
    const extra = (jb[k] || 0) + equippedStatBonus(k) + getCardBonus(k) + (bd ? bd.skill + bd.buff + bd.pct : 0);
    return `<div><span>${k.toUpperCase()}</span><b>${state.stats[k]}${extra ? `<i>${extra > 0 ? '+' : '−'}${Math.abs(extra)}</i>` : ''}</b></div>`;
  }).join('');
  const row = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  return `<div class="esf-title">${shopEsc(state.name)}　Lv.${state.baseLevel}</div>
    <div class="esf-grid">${stats}</div>
    <div class="esf-grid esf-derived">
      ${row('ATK', state.atk)}${row('MATK', `${state.matkMin}～${state.matkMax}`)}
      ${row('HIT', hit)}${row('暴擊', crit + '%')}
      ${row('DEF', `${state.defHard || 0}+${state.defSoft || 0}`)}${row('MDEF', `${state.mdefHard || 0}+${state.mdefSoft || 0}`)}
      ${row('FLEE', `${state.flee}+${state.perfectDodge}`)}${row('ASPD', state.aspd)}
      ${row('HP', `${state.hp}/${state.maxHp}`)}${row('SP', `${state.sp}/${state.maxSp}`)}
    </div>`;
}
let equipStatTimer = null;
function syncEquipStatFloat() {
  let box = document.getElementById('equip-stat-float');
  const panel = document.querySelector('.side-panel');
  const show = !!state && activeTab === 'equip' && panel && panel.offsetParent;
  if (!show) {
    if (box) box.remove();
    clearInterval(equipStatTimer); equipStatTimer = null;
    return;
  }
  const rect = panel.getBoundingClientRect();
  const W = 210;
  const inline = rect.left < W + 16;
  const host = inline ? document.getElementById('tab-equip') : document.body;
  if (!box || box.parentElement !== host) {
    if (box) box.remove();
    box = document.createElement('div');
    box.id = 'equip-stat-float';
    if (inline) host.prepend(box); else host.appendChild(box);
  }
  box.className = 'equip-stat-float' + (inline ? ' inline' : '');
  box.style.left = inline ? '' : (rect.left - W - 8) + 'px';
  box.style.top = inline ? '' : (rect.top + 8) + 'px';
  box.innerHTML = equipStatFloatHtml();
  if (!equipStatTimer) equipStatTimer = setInterval(syncEquipStatFloat, 1000);
}
window.addEventListener('resize', () => { if (typeof state !== 'undefined' && state) syncEquipStatFloat(); });

function renderEquipTab() {
  const el = document.getElementById('tab-equip');
  if (!el) return;
  hideEquipTooltip();
  setTimeout(syncEquipStatFloat, 0);   // innerHTML 換完再放（窄螢幕要插在裝備頁最上面）

  try {
    const wearable = state.inventory.filter(r => {
      const d = ITEMS[r.item];
      return d && d.type === equipPickCat && (d.type === 'costume' || canJobEquip(d));
    });
    // 子分類（頭飾／鎧甲／盾牌…、單手劍／弓…）：只列真的有的，排序照背包 tab
    const subCount = {};
    wearable.forEach(r => { const k = invSubOf(r.item); subCount[k] = (subCount[k] || 0) + 1; });
    const armorOrder = Object.keys(ARMOR_TYPE_LABELS);
    const subKeys = Object.keys(subCount).sort((a, b) => equipPickCat === 'armor'
      ? (armorOrder.indexOf(a) + 1 || 99) - (armorOrder.indexOf(b) + 1 || 99) : subCount[b] - subCount[a]);
    if (equipPickSub !== 'all' && !subCount[equipPickSub]) equipPickSub = 'all';
    const subChips = subKeys.length > 1
      ? `<div class="inv-subs">
           <button class="btn-chip ${equipPickSub === 'all' ? 'active' : ''}" onclick="setEquipPickSub('all')">全部 ${wearable.length}</button>
           ${subKeys.map(k => `<button class="btn-chip ${equipPickSub === k ? 'active' : ''}" onclick="setEquipPickSub('${k}')">${invSubLabel(equipPickCat, k)} ${subCount[k]}</button>`).join('')}
         </div>`
      : '';
    const rows = wearable.filter(r => equipPickSub === 'all' || invSubOf(r.item) === equipPickSub).sort((a, b) => {
      // 個體（精煉/插卡）排前面，其次照名稱
      const ai = a.instanceId ? 0 : 1, bi = b.instanceId ? 0 : 1;
      if (ai !== bi) return ai - bi;
      return (ITEMS[a.item].name || '').localeCompare(ITEMS[b.item].name || '', 'zh-Hant');
    });

    const listHtml = rows.length ? withEquipPreviews(rows, () => rows.map(r => {
      const d = ITEMS[r.item];
      const inst = r.instanceId ? (state.instances || {})[r.instanceId] : null;
      if (r.instanceId && !inst) return '';
      const refine = inst ? (inst.refine || 0) : 0;
      const cards = inst ? (inst.cards || []) : [];

      const bits = [];
      if (d.atk) bits.push(`ATK ${statWithRefine(r.item, 'atk', refine)}`);
      if (d.def) bits.push(`DEF ${statWithRefine(r.item, 'def', refine)}`);
      const mdef = d.mdef || (d.bonus && d.bonus.mdef);   // 載入時防具的 mdef 會搬進 bonus
      if (mdef) bits.push(`MDEF ${mdef}`);
      if (d.matk) bits.push(`MATK ${d.matk}`);
      if (d.element) bits.push(`${ELEMENT_ICONS[d.element]}${ELEMENT_NAMES[d.element]}`);
      if (d.type === 'costume') bits.push(`服飾・${costumeSlotLabel(r.item)}（只換外觀）`);
      if (!r.instanceId && r.qty > 1) bits.push(`×${r.qty}`);

      // 這份清單來源是背包，穿在身上的裝備不在裡面，所以一律是「裝備」；
      // 要卸下請點上方裝備欄那一格（連點兩下）
      const action = d.type === 'costume' ? `costumeWearUi('${r.item}')` : r.instanceId ? `equipInstance('${r.instanceId}')` : `equipItem('${r.item}')`;
      // 整張卡片點了就穿（ⓘ 與按鈕擋掉冒泡，免得點說明也穿上去）
      return `<div class="equip-pick-row" onclick="${action};renderEquipTab();renderTopBar();">
        <img src="${itemImgSrc(r.item)}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(d))}'">
        <div class="equip-pick-info">
          <div class="equip-pick-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="event.stopPropagation();showBagInfo(event,'${r.item}','${r.instanceId || ''}')">ⓘ</button>${refine > 0 ? `<span class="slot-refine">+${refine}</span> ` : ''}${shopEsc(getEquipNameWithCards(r.item, r.instanceId && state.instances && state.instances[r.instanceId] ? state.instances[r.instanceId].cards : null))}</div>
          <div class="equip-pick-stats">${bits.join('　')}</div>
          ${cards.length ? `<div class="equip-pick-cards">${socketedCardsHtml(cards)}</div>` : ''}
          ${renderCompareBadge(r.item, refine, r.instanceId, true)}
        </div>
        <button class="btn-small" onclick="event.stopPropagation();${action};renderEquipTab();renderTopBar();">裝備</button>
      </div>`;
    }).join('')) : `<div class="equip-pick-empty">${equipPickCat === 'costume' ? '背包裡沒有服飾。' : equipPickCat === 'shadow' ? `背包裡沒有${currentJob().name}穿得上的影子裝備（商城轉蛋可以抽）。` : `背包裡沒有${currentJob().name}穿得上的${equipPickCat === 'weapon' ? '武器' : '防具'}。`}</div>`;

    /* 裝備欄與「武器／防具」切換鈕包在同一個 sticky 容器裡。
       以前只有 .equip-fixed 是 sticky，切換鈕會跟著清單一起捲走——
       清單一長就得先捲回最上面才能換分類。 */
    // 插卡模式：裝備窗不動，下半部換成卡片清單（2026-11-16：以前整頁換掉會閃）
    const cardSel = equipCardSlot && cardSelectParts(equipCardSlot);
    if (!cardSel) equipCardSlot = null;
    /* 手機版的素質框（equip-stat-float.inline）住在這個分頁裡：先拿出來、換完再放回去。
       不然每次換裝備它會先被清掉、下一拍才補回來，整頁跳一下（使用者 2026-11-22） */
    // 捲動位置要在動 DOM 之前讀：先拿掉東西再讀會逼瀏覽器重排，頁面變短就被夾回去
    const winY = window.scrollY;
    const scroller = el.closest('.tab-content');
    const scrollTop = scroller ? scroller.scrollTop : 0;
    const keepStat = document.getElementById('equip-stat-float');
    const keep = keepStat && keepStat.parentElement === el ? keepStat : null;
    if (keep) keep.remove();
    el.innerHTML = `
      <div class="equip-sticky">
        <div class="equip-fixed">
          ${buildEquipPanelHtml()}
        </div>
        <div id="equip-pick-top">${cardSel ? cardSel.head : `
        <div class="equip-pick-head">
          ${equipPickTabsHtml()}
          <span class="equip-pick-stats">${currentJob().name}可裝備 ${wearable.length} 件</span>
        </div>
        ${subChips}`}</div>
      </div>
      <div id="equip-lower">${cardSel ? cardSel.body : rows.length ? `<div class="equip-pick-grid">${listHtml}</div>` : listHtml}</div>`;
    if (keep) { el.prepend(keep); keep.innerHTML = equipStatFloatHtml(); }
    if (scroller && scroller.scrollTop !== scrollTop) scroller.scrollTop = scrollTop;
    if (window.scrollY !== winY) window.scrollTo(window.scrollX, winY);
    paintEquipDoll();
  } catch (e) {
    el.innerHTML = `<div class="empty-hint">裝備分頁載入錯誤：${e.message}</div>`;
    console.error('renderEquipTab error:', e);
  }
}


/* 商店購買（含數量選擇）：讀下拉選單的數量，一次買 N 個。
   錢不夠買 N 個就買買得起的最多數量，買 0 個就提示。 */
function buyItemFromShop(itemId, shopId) {
  const sel = document.getElementById('shop-qty-' + itemId);
  const qty = sel ? Math.max(1, parseInt(sel.value) || 1) : 1;
  buyItem(itemId, qty);
  openNpcShop(shopId);
  renderTopBar();
}

/* 背包會不會出現「使用」鈕。消耗品要真的有效果才算——沒有效果的按下去只會得到一句警告 */
function bagUsable(itemId) {
  const def = ITEMS[itemId];
  return (def.type === 'consumable' &&
      !!(def.heal || def.restoreSp || def.healPct || def.restoreSpPct || def.boxOpen || def.aspdPct || def.hairPick || def.relicPick || def.reviveAlly || def.warpToSave))
    /* useItem() 認得、但不是 consumable 或沒有上面那些欄位的（玩家回報：12 精煉方塊按不到）：
       吉芬 12 精煉方塊、素質料理、屬性抵抗藥水 */
    || itemId === 'geffen_refine_cube' || !!def.foodStat || !!def.eleResist || !!def.converterEle || !!def.clearMapHate
    || !!(typeof TAME_TO_PET !== 'undefined' && TAME_TO_PET[itemId])
    || !!(typeof EXP_DROP_CANDY !== 'undefined' && EXP_DROP_CANDY[itemId]);
}
/* 背包「道具」最上面：身上的任務道具，只能看，交出去就會消失 */
function questItemsHtml() {
  const bag = (state.mainQuest && state.mainQuest.bag) || {}, ids = Object.keys(bag).filter(id => SQ_ITEMS[id] && bag[id] > 0);
  return ids.length ? `<div class="sq-bag"><b>📜 任務道具</b>${ids.map(id => `<div class="inv-row"><div class="inv-row-main">
      <div class="inv-icon"><img src="${itemImgSrc(SQ_ITEMS[id].icon)}" alt=""></div>
      <div class="inv-info"><div class="inv-name">${shopEsc(SQ_ITEMS[id].name)}${bag[id] > 1 ? ' x' + bag[id] : ''}</div><div class="inv-desc">${shopEsc(SQ_ITEMS[id].desc)}</div></div>
    </div></div>`).join('')}</div>` : '';
}
/* 畫面外的列不排版（css .inv-row 的 content-visibility）。重畫會換掉整份清單，
   先記下每列原本的高度給新的用，捲動位置才不會跳 */
function invRowSizer(el) {
  const old = new Map(), first = el.querySelector('.inv-row');
  if (first) {
    const cs = getComputedStyle(first);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    el.querySelectorAll('.inv-row').forEach(r => old.set(r.dataset.k, r.getBoundingClientRect().height - pad));
  }
  return row => {
    const k = row.instanceId || row.item, h = old.get(k);
    return ` data-k="${k}"${h > 0 ? ` style="contain-intrinsic-size:auto ${h}px"` : ''}`;
  };
}
function renderInventoryTab() {
  const el = document.getElementById('tab-inventory');
  if (!el) return;

  hideEquipTooltip();

  try {
    // ---- 背包：四分類 ----
    const known = state.inventory.filter(r => ITEMS[r.item]);
    const catCount = {};
    INV_CATEGORIES.forEach(c => { catCount[c.key] = 0; });
    known.forEach(r => { catCount[invCategoryOf(r.item)]++; });
    catCount.ench = known.filter(r => invInCat(r, 'ench')).length;

    // 目前分類底下的子分類清單（只列真的持有的）
    const inCat = known.filter(r => invInCat(r, invCategory));
    const subCount = {};
    inCat.forEach(r => { const s = invSubOf(r.item); subCount[s] = (subCount[s] || 0) + 1; });
    // 道具照固定順序排（找東西靠位置記憶），其他分類照數量
    const useOrder = Object.keys(ITEM_USE_LABELS);
    const subKeys = Object.keys(subCount).sort((a, b) => invCategory === 'item'
      ? useOrder.indexOf(a) - useOrder.indexOf(b) : subCount[b] - subCount[a]);

    let rows = inCat;
    if (invSub !== 'all') rows = rows.filter(r => invSubOf(r.item) === invSub);
    if (invSearch) rows = rows.filter(r => (ITEMS[r.item].name || '').toLowerCase().includes(invSearch));

    // 道具：能使用的一律排前面，再照選的方式排（使用者 2026-12-20）
    const usable = new Set(invCategory === 'item' ? rows.filter(r => bagUsable(r.item)).map(r => r.item) : []);
    const recentAt = new Map();
    if (invSort === 'recent') {
      if (!invRecent) invRecentMark();
      state.inventory.forEach((r, i) => { const k = invRowKey(r); recentAt.set(r, invRecent.has(k) ? invRecent.get(k) : 1e6 + i); });   // 打開後才拿到的新道具排最前
    }
    rows = rows.slice().sort((a, b) => {
      if (invSort === 'recent') return recentAt.get(b) - recentAt.get(a);
      const useCmp = usable.has(b.item) - usable.has(a.item);
      if (useCmp) return useCmp;
      if (invSort === 'qty') return b.qty - a.qty;
      if (invSort === 'value') return (ITEMS[b.item].sell || 0) * b.qty - (ITEMS[a.item].sell || 0) * a.qty;
      // 同名時把個體裝備（精煉/插卡過的）排在普通那疊前面，比較顯眼
      const nameCmp = (ITEMS[a.item].name || '').localeCompare(ITEMS[b.item].name || '', 'zh-Hant');
      if (nameCmp !== 0) return nameCmp;
      return (b.instanceId ? 1 : 0) - (a.instanceId ? 1 : 0);
    });

    const catTabs = INV_BAG_CATEGORIES.map(c =>
      `<button class="btn-small ${invCategory === c.key ? 'active' : ''}" onclick="setInvCategory('${c.key}')">${c.icon} ${c.name} <span class="inv-cat-n">${catCount[c.key]}</span></button>`
    ).join('');

    const subChips = subKeys.length > 1
      ? `<div class="inv-subs">
           <button class="btn-chip ${invSub === 'all' ? 'active' : ''}" onclick="setInvSub('all')">全部 ${inCat.length}</button>
           ${subKeys.map(s => `<button class="btn-chip ${invSub === s ? 'active' : ''}" onclick="setInvSub('${s}')">${invSubLabel(invCategory, s)} ${subCount[s]}</button>`).join('')}
         </div>`
      : '';

    const rowSize = invRowSizer(el);
    const items = withEquipPreviews(rows, () => rows.map(row => {
      const def = ITEMS[row.item];
      const rowInst = row.instanceId && state.instances ? state.instances[row.instanceId] : null;
      const displayName = rowInst ? getEquipNameWithCards(row.item, rowInst.cards) : getItemDisplayName(row.item);
      const isCard = !!CARDS[row.item];
      const canUse = bagUsable(row.item) || def.type === 'weapon' || def.type === 'armor';
      const elemTag = def.element ? ` ${ELEMENT_ICONS[def.element]}${ELEMENT_NAMES[def.element]}` : '';

      // ---- 個體裝備（精煉過或插過卡）：獨立一行，狀態跟著這一件走 ----
      if (row.instanceId) {
        const inst = state.instances ? state.instances[row.instanceId] : null;
        if (!inst) return '';
        const iLocked = isItemLocked(row.item);
        const refTag = inst.refine > 0 ? `<span class="slot-refine">+${inst.refine}</span> ` : '';
        const iCards = inst.cards || [];
        const maxSlots = def.slots || 0;
        const cardsHtml = iCards.length
          ? `<div class="inv-cardslot"><div class="socket-card-count">插槽 ${iCards.length}/${maxSlots}</div>${socketedCardsHtml(iCards)}</div>`
          : '';
        return `<div class="inv-row${iLocked ? ' locked' : ''}${invMoreAll ? ' more-open' : ''}"${rowSize(row)}>
          <div class="inv-row-main">
            <div class="inv-icon"><img src="${itemImgSrc(row.item)}" alt="${displayName}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(def))}'"></div>
            <div class="inv-info">
              <div class="inv-name${dropEnchNameClass(inst)}"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showBagInfo(event,'${row.item}','${row.instanceId}')">ⓘ</button>${iLocked ? '<span class="inv-lock-tag">🔒</span> ' : ''}${refTag}${displayName}${elemTag}</div>
              <div class="inv-desc">${shopEsc(def.desc || '')}</div>
              ${dropEnchLineHtml(inst)}${cardsHtml}
              ${renderCompareBadge(row.item, inst.refine, row.instanceId)}
            </div>
          </div>
          <div class="inv-actions">
            <button class="btn-small" onclick="equipInstance('${row.instanceId}');renderInventoryTab();renderTopBar();">裝備</button>
            <button class="btn-small ghost inv-more-btn" onclick="toggleInvMore(this)" title="鎖定、賣出、分享">⋯ 更多</button>
            <span class="inv-more">
            <button class="btn-small ${iLocked ? '' : 'ghost'}" title="${iLocked ? '解除鎖定' : '鎖定後不會被賣出／自動販賣'}"
              onclick="toggleItemLock('${row.item}');renderInventoryTab();">${iLocked ? '🔒' : '🔓'}</button>
            ${iLocked ? '' : `<button class="btn-small ghost" onclick="sellItemInstance('${row.instanceId}');renderInventoryTab();renderTopBar();">賣出(${def.sell})</button>`}
            <button class="btn-small ghost" onclick="shareItemToChat('${row.item}','${row.instanceId}')">分享</button>
            ${iCards.length ? `<button class="btn-small ghost danger" onclick="doDestroyInstance('${row.instanceId}')">取出卡片（${(CARD_REMOVE_COST / 10000).toLocaleString()} 萬z）</button>` : ''}
            </span>
          </div>
        </div>`;
      }

      // 卡片優先列出引擎真的吃到的加成；沒有可實裝加成時退回卡片自己的敘述，
      // 而不是 ITEMS 的敘述——後者尾巴帶著「系列: 卡片 装备: 武器 重量: 1」這類匯入殘留
      const cardBonus = isCard ? cardFxHtml(CARDS[row.item]) : '';
      const locked = isItemLocked(row.item);
      // 只有能穿的裝備才做比較，素材消耗品沒有比較的意義
      const compareHtml = (def.type === 'weapon' || def.type === 'armor') ? renderCompareBadge(row.item) : '';
      return `<div class="inv-row${locked ? ' locked' : ''}${invMoreAll ? ' more-open' : ''}"${rowSize(row)}>
        <div class="inv-row-main">
          <div class="inv-icon"><img src="${itemImgSrc(row.item)}" alt="${displayName}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(def))}'"></div>
          <div class="inv-info">
            <div class="inv-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showBagInfo(event,'${row.item}')">ⓘ</button>${locked ? '<span class="inv-lock-tag">🔒</span> ' : ''}${displayName} x${row.qty}${elemTag}${autoSellTag(row.item)}</div>
            <div class="inv-desc">${cardBonus || shopEsc(def.desc || '')}</div>
            ${isCard ? `<div class="inv-cardslot">插槽：${cardSlotLabel(CARDS[row.item])}</div>` : ''}
            ${compareHtml}
          </div>
        </div>
        <div class="inv-actions">
          ${def.ammo ? `<button class="btn-small" onclick="equipAmmo('${row.item}');renderInventoryTab();renderTopBar();">裝備箭矢</button>` : ''}
          ${(() => {
            // 原石：湊滿 5 個就能合成
            const k = Object.keys(ORE_SYNTHESIS).find(x => ORE_SYNTHESIS[x].from === row.item);
            if (!k) return '';
            const r = ORE_SYNTHESIS[k];
            const times = Math.floor(row.qty / r.need);
            return `<button class="btn-small" ${row.qty >= r.need ? '' : 'disabled'}
              onclick="synthesizeOre('${k}');renderInventoryTab();renderTopBar();"
              title="${r.need} 個合成 1 個${ITEMS[r.to].name}">合成(${row.qty}/${r.need})</button>`
              + (times > 1 ? `<button class="btn-small" onclick="synthesizeOreAll('${k}');renderInventoryTab();renderTopBar();"
                title="湊得滿的 ${times} 份一次合成完，除不盡的留在背包">全部合成(${times})</button>` : '');
          })()}
          ${canUse ? `<button class="btn-small" onclick="useItem('${row.item}');renderInventoryTab();">${(def.type === 'weapon' || def.type === 'armor') ? '裝備' : '使用'}</button>` : ''}
          ${def.boxOpen && row.qty > 1 ? `<button class="btn-small" onclick="openAllBoxesAsync('${row.item}', function(){renderInventoryTab();renderTopBar();});" title="手上這 ${row.qty} 個一次開完（每 100 個一批，不卡畫面）">全部開啟(${row.qty})</button>` : ''}
          <button class="btn-small ghost inv-more-btn" onclick="toggleInvMore(this)" title="鎖定、賣出、分享">⋯ 更多</button>
          <span class="inv-more">
          <button class="btn-small ${locked ? '' : 'ghost'}" title="${locked ? '解除鎖定' : '鎖定後不會被賣出／自動販賣'}"
            onclick="toggleItemLock('${row.item}');renderInventoryTab();">${locked ? '🔒' : '🔓'}</button>
          ${locked ? '' : `<button class="btn-small ghost" onclick="sellItem('${row.item}',1);renderInventoryTab();renderTopBar();">賣出(${def.sell})</button>`}
          ${locked ? '' : `<button class="btn-small ghost" onclick="sellAllClick(this, '${row.item}')">全部賣出</button>`}
          ${locked ? '' : `<button class="btn-small ${inAutoSell(row.item) ? '' : 'ghost'}" onclick="bagAutoSellClick(this, '${row.item}')" title="每 30 秒自動賣掉這種道具">🏷️ ${inAutoSell(row.item) ? '取消自動賣' : '自動賣'}</button>`}
          <button class="btn-small ghost" onclick="shareItemToChat('${row.item}','')">分享</button>
          </span>
        </div>
      </div>`;
    }).join(''));

    const emptyMsg = invSearch
      ? '沒有符合搜尋的道具。'
      : (inCat.length === 0 ? `背包裡還沒有${INV_BAG_CATEGORIES.find(c => c.key === invCategory).name}。` : '這個子分類沒有東西。');

    const invHtml = `
      <div class="inv-cats">${catTabs}</div>
      <div class="inv-toolbar">
        <input id="inv-search" class="codex-search" type="text" placeholder="🔍 搜尋名稱…（四類共用）"
          value="${invSearch.replace(/"/g, '&quot;')}" oninput="onInvSearch(this.value, event)">
        <select class="ab-select inv-sort" onchange="setInvSort(this.value)">
          <option value="name" ${invSort === 'name' ? 'selected' : ''}>依名稱</option>
          <option value="qty" ${invSort === 'qty' ? 'selected' : ''}>依數量</option>
          <option value="value" ${invSort === 'value' ? 'selected' : ''}>依總價值</option>
          <option value="recent" ${invSort === 'recent' ? 'selected' : ''}>依最近取得</option>
        </select>
      </div>
      ${subChips}
      ${invCategory === 'item' ? questItemsHtml() : ''}
      <div class="inv-list">${items || `<div class="empty-hint">${emptyMsg}</div>`}</div>`;

    // 露天商店（學會露天商店才顯示）
    const vendingHtml = canVend() ? `<div class="vending-panel">
        <h3 class="panel-title">🏪 露天商店</h3>
        <div class="empty-hint">擺攤賣東西給其他玩家，最多 ${vendSlots()} 種、擺 3 天。</div>
        <button class="btn-small" onclick="openMyStall()">我的攤位</button>
      </div>` : '';

    /* 鍛造的入口搬到分頁列上那顆「🔨 鍛造」（#103），這裡不再放一份。
       舊版還把入口鎖在 `state.jobId === 'blacksmith'`——轉成神匠之後 jobId 就變了，
       同一個角色會突然找不到鍛造；現在走 `isBlacksmithLine()`，整條鐵匠線都留得住。 */
    const craftingHtml = '';

    // 跨角色倉庫（任何職業都可使用）
    const warehouseHtml = `<div class="warehouse-panel">
      <h3 class="panel-title">📦 倉庫</h3>
      <button class="btn-small" onclick="showWarehousePanel()">開啟倉庫</button>
    </div>`;

    // 自動販賣（任何職業都可使用）
    const autoSellCfg = state.autoSellConfig || { enabled: false, items: [] };
    const autoSellHtml = `<div class="autosell-panel">
      <h3 class="panel-title">🏷️ 自動販賣</h3>
      <div class="empty-hint">${autoSellCfg.enabled ? `已啟用，已選 ${autoSellCfg.items.length} 種道具，每30秒自動賣出` : '尚未啟用'}</div>
      <button class="btn-small" onclick="showAutoSellWindow()">設定自動販賣</button>
    </div>`;

    el.innerHTML = `${vendingHtml}${craftingHtml}${warehouseHtml}${autoSellHtml}${dropEnchPanelHtml()}`
      + `<h3 class="panel-title">背包（${known.length}）</h3>${invHtml}`;
  } catch (e) {
    el.innerHTML = `<div class="empty-hint">背包載入錯誤：${e.message}</div>`;
    console.error('renderInventoryTab error:', e);
  }
}

/* ---- 裝備視窗：hover 提示 ---- */
const _equipClickTimers = {};

function showEquipTooltip(event, slotKey) {
  if (equipSlotTipPinned) return;
  const itemId = getEquipBaseItemId(slotKey);
  if (!itemId) return;
  const item = ITEMS[itemId];
  if (!item) return;
  const tt = document.getElementById('ro-equip-tooltip');
  if (!tt) return;

  const refLevel = getRefinementLevel(slotKey);
  const slotCards = getEquippedCards(slotKey);
  const maxSlots = getEquipCardSlots(slotKey);

  tt.innerHTML = itemTooltipHtml(itemId, {
    refine: refLevel,
    cards: slotCards,
    maxSlots: maxSlots,
    ...enchTipOpts(getEquipInstance(slotKey)),
    hint: '點一下看操作'
  });
  const slotEl = event.target.closest('.equipwin-slot');
  placeEquipTooltip(tt, slotEl || event.currentTarget);
}

function hideEquipTooltip() {
  if (equipSlotTipPinned || bagTipPinned) return;
  const tt = document.getElementById('ro-equip-tooltip');
  if (tt) tt.classList.remove('show', 'interactive');
}

/* ---------------- 角色分頁 ---------------- */
/* 素質加成的來源明細（給 title 用，滑過去就看得到是哪件裝備／哪張卡給的）。
   走訪所有裝備欄與已插的卡片，把有貢獻這項素質的列出來。 */
function statGearSources(stat) {
  const out = [];
  EQUIP_SLOTS_ALL.forEach(slot => {
    const id = getEquipBaseItemId(slot);
    const d = id ? ITEMS[id] : null;
    if (d && typeof d[stat] === 'number' && d[stat] !== 0) {
      out.push({ name: getItemDisplayName(id), v: d[stat] });
    }
  });
  allEquippedCards().forEach(cid => {
    const c = CARDS[cid];
    if (c && c.bonus && c.bonus[stat]) out.push({ name: c.name, v: c.bonus[stat] });
  });
  return out;
}

let charSheetOpen = true;
function toggleCharSheet() {
  charSheetOpen = !charSheetOpen;
  const body = document.getElementById('char-sheet-body');
  const btn = document.getElementById('char-sheet-toggle');
  if (body) body.classList.toggle('hidden', !charSheetOpen);
  if (btn) btn.textContent = charSheetOpen ? '▼ 收起' : '▶ 展開';
}
const STAT_HELP = {
  str: ['ATK：一般武器以 STR 為主，STR+(STR/10)²', '弓、樂器、鞭改看 DEX，STR 只進副屬性 STR/5', '武器傷害浮動看 STR'],
  agi: ['迴避 FLEE = 100 + 等級 + AGI', 'ASPD、攻擊間隔', `紅圈自動閃避的回復時間：${DODGE_RULE.base} 秒 − AGI/${DODGE_RULE.perAgi}（只算加點），最快 ${DODGE_RULE.min} 秒`],
  vit: ['最大 HP：基礎 HP × (1 + VIT%)', '軟防：DEF 後面那個數字，(等級+VIT)/2', 'HP 回復'],
  int: ['最大 SP：基礎 SP × (1 + INT%)', 'MATK：INT+(INT/7)² 到 INT+(INT/5)²，另加 DEX/5', '軟魔防：MDEF 後面那個數字，INT/2', 'SP 回復'],
  dex: ['命中 HIT = 175 + 等級 + DEX', 'ASPD、攻擊間隔', '弓、樂器、鞭的 ATK 主屬性', 'MATK 固定加 DEX/5'],
  luk: ['暴擊率 = 4 + LUK/3，基礎上限 50（拳刃再加倍）', '完全迴避 = LUK/10', 'ATK 加 LUK/5，MATK 上限加 LUK/3']
};
function openStatInfo(k) {
  const title = document.getElementById('stat-modal-title');
  const body = document.getElementById('stat-modal-body');
  const m = document.getElementById('stat-modal');
  if (!title || !body || !m) return;
  const bd = (state._statBreakdown && state._statBreakdown[k]) || { base: 0, job: 0, gear: 0, skill: 0, buff: 0, total: 0 };
  /* 每一類底下逐項列出來源（使用者 2026-11-05：以前只有合計，對不上是哪個加的） */
  const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v);
  const chain = getAllLearnedJobs().map(j => (JOB_TREE[j] && JOB_TREE[j].name) || j).join(' → ');
  const gearList = statGearSources(k);
  const sections = [
    ['基礎', bd.base, [{ name: '已分配的能力點', v: bd.base }]],
    ['職業加成', bd.job, bd.job ? [{ name: chain, v: bd.job }] : []],
    ['裝備／卡片', bd.gear, gearList],
    ['技能', bd.skill, bd.skillSrc || []],
    ['增益', bd.buff, bd.buffSrc || []],
    ['百分比加成', bd.pct || 0, (bd.pctSrc || []).map(x => ({ name: `${x.name}（+${Math.round(x.v * 100)}%）`, v: null }))],
  ].filter(([, v, list], i) => i === 0 || v || list.length);
  title.textContent = (STAT_NAMES[k] || k) + ' 說明';
  body.innerHTML = `<div class="stat-src-head">${STAT_NAMES[k] || k}　${bd.base} ${bd.total - bd.base >= 0 ? '+' : '−'} ${Math.abs(bd.total - bd.base)}　＝ ${bd.total}</div>
    <div class="stat-src-table">${sections.map(([label, v, list]) =>
      `<div class="stat-src-row"><span>${label}</span><b>${sign(v)}</b></div>`
      + list.map(x => `<div class="stat-src-item"><span>${shopEsc(String(x.name))}</span><b>${x.v == null ? '' : sign(x.v)}</b></div>`).join('')
    ).join('')}</div>
    <ul class="stat-help">${(STAT_HELP[k] || []).map(t => `<li>${t}</li>`).join('')}</ul>`;
  m.classList.remove('hidden');
}
function closeStatInfo() {
  const m = document.getElementById('stat-modal');
  if (m) m.classList.add('hidden');
}
let hairPickItem = null;
function openHairPick(itemId) {
  const def = ITEMS[itemId];
  const m = document.getElementById('hair-modal');
  const title = document.getElementById('hair-modal-title');
  const body = document.getElementById('hair-modal-body');
  if (!def || !def.hairPick || !m || !title || !body) return;
  hairPickItem = itemId;
  const gender = (state && state.gender) || 'male';
  const now = hairNow();
  const clip = (window.PAPERDOLL && window.PAPERDOLL.clip) || {};
  if (def.hairPick === 'color') {
    title.textContent = '選擇髮色';
    body.innerHTML = `<div class="hair-grid">${[0, 1, 2, 3, 4, 5, 6, 7, 8].map(c => {
      const has = clip['head/' + gender + '/' + now.style + '/' + c];
      return `<button type="button" class="hair-cell${c === now.color ? ' on' : ''}" ${has ? '' : 'disabled'} onclick="confirmHairPick(${c})">髮色 ${c}</button>`;
    }).join('')}</div><p class="empty-hint">目前髮型 ${now.style}。確認後消耗一瓶染髮劑，取消不消耗。</p>`;
  } else {
    const styles = [];
    for (let s = 1; s <= 42; s++) {
      if (clip['head/' + gender + '/' + s + '/' + now.color]) styles.push(s);
    }
    title.textContent = '選擇髮型';
    body.innerHTML = styles.length
      ? `<div class="hair-grid">${styles.map(s =>
          `<button type="button" class="hair-cell${s === now.style ? ' on' : ''}" onclick="confirmHairPick(${s})">髮型 ${s}</button>`
        ).join('')}</div><p class="empty-hint">目前髮色 ${now.color}。確認後消耗一張美容券，取消不消耗。</p>`
      : '<p class="empty-hint">這組髮型圖還沒準備好。</p>';
  }
  m.classList.remove('hidden');
}
function closeHairPick() {
  hairPickItem = null;
  const m = document.getElementById('hair-modal');
  if (m) m.classList.add('hidden');
}
function confirmHairPick(n) {
  const id = hairPickItem;
  const def = id && ITEMS[id];
  const row = def && state.inventory.find(r => r.item === id && !r.instanceId && r.qty > 0);
  if (!row) { closeHairPick(); return; }
  if (def.hairPick === 'color') state.hairColor = n;
  else state.hairStyle = n;
  removeItem(id, 1);
  saveGame();
  logMsg(`✂️ 使用了 ${def.name}：${def.hairPick === 'color' ? '髮色 ' + n : '髮型 ' + n}`);
  closeHairPick();
  const inv = document.getElementById('tab-inventory');
  if (inv && inv.classList.contains('active')) renderInventoryTab();
  const img = document.getElementById('player-img');
  if (img && typeof paperdollParts === 'function') syncPaperdoll(img, paperdollParts(), false);
  if (typeof paintEquipDoll === 'function') paintEquipDoll();
}
/* 信物箱：挑 1 種神器材料。缺材料的常常是別的角色，所以不看目前職業，每種直接寫哪些三轉要用（使用者 2026-12-27）。借用美容券那個視窗 */
function openRelicPick() {
  const m = document.getElementById('hair-modal');
  if (!m) return;
  document.getElementById('hair-modal-title').textContent = '信物箱：挑 1 種';
  document.getElementById('hair-modal-body').innerHTML = `<p class="empty-hint">每種材料下面寫的是哪些三轉職業要交，挑之前先看要給哪個角色用。拿到的材料可以存倉給其他角色。</p>
    <div class="relic-grid">${GODLY_MATS.map(([id]) => relicCell(id, false, `confirmRelicPick('${id}')`)).join('')}</div>`;
  m.classList.remove('hidden');
}
// act 空的＝現在不能選
function relicCell(id, on, act, tag) {
  return `<button type="button" class="relic-cell${on ? ' on' : ''}" ${act ? `onclick="${act}"` : 'disabled'}>
      <img src="${itemImgSrc(id)}" alt=""><span>${shopEsc(ITEMS[id].name)}<small><b>${shopEsc(godlyMatJobs(id).join('、'))}</b></small></span>${tag ? `<em>${tag}</em>` : ''}</button>`;
}
/* 神器材料 3 換 1（攻城戰管理員）：上面點要交出的，下面點要換的。借用美容券那個視窗 */
let _matGive = {};
const matGiveN = () => Object.values(_matGive).reduce((a, b) => a + b, 0);
function openMatExchange(keep) {
  if (!keep) _matGive = {};
  const m = document.getElementById('hair-modal');
  if (!m) return;
  const ids = GODLY_MATS.map(([id]) => id), n = matGiveN(), full = n >= GODLY_EXCHANGE;
  const own = ids.filter(id => getItemQty(id) > 0 && !isItemLocked(id));
  document.getElementById('hair-modal-title').textContent = '神器材料 3 換 1';
  document.getElementById('hair-modal-body').innerHTML = `<p class="empty-hint">任選 3 個交出（可以混不同種），換 1 個指定的。只算背包裡的，倉庫的要先拿出來。材料下面寫的是哪些三轉職業要交。</p>
    <h4 class="relic-h">交出 <b>${n}／${GODLY_EXCHANGE}</b>${n ? ' <button type="button" class="relic-clear" onclick="openMatExchange()">重選</button>' : ''}</h4>
    ${own.length ? `<div class="relic-grid give">${own.map(id => relicCell(id, !!_matGive[id], !full && (_matGive[id] || 0) < getItemQty(id) ? `matGiveAdd('${id}')` : '', `${_matGive[id] || 0}／${getItemQty(id)}`)).join('')}</div>` : '<p class="empty-hint">背包裡沒有神器材料。</p>'}
    <h4 class="relic-h">換成${full ? '' : '<small>（先選滿 3 個）</small>'}</h4>
    <div class="relic-grid want">${ids.map(id => relicCell(id, false, full && !_matGive[id] ? `confirmMatExchange('${id}')` : '')).join('')}</div>`;
  m.classList.remove('hidden');
}
function matGiveAdd(id) { _matGive[id] = (_matGive[id] || 0) + 1; openMatExchange(true); }
async function confirmMatExchange(want) {
  const give = _matGive, rows = Object.entries(give);
  closeHairPick();
  if (!await uiConfirm(`用 ${rows.map(([id, n]) => `${ITEMS[id].name} ×${n}`).join('、')} 換 1 個「${ITEMS[want].name}」嗎？\n要用它的三轉職業：${godlyMatJobs(want).join('、')}。換了不能退。`)) { openMatExchange(true); return; }
  if (godlyExchange(give, want)) showToast(`🔁 換到 ${ITEMS[want].name}`);
  _matGive = {};
  renderAll();
}
async function confirmRelicPick(id) {
  closeHairPick();
  if (!await uiConfirm(`要拿「${ITEMS[id].name}」嗎？\n要用它的三轉職業：${godlyMatJobs(id).join('、')}。拿了不能換。`)) { openRelicPick(); return; }
  if (relicPick(id)) showToast(`🎁 獲得 ${ITEMS[id].name}`);
  renderAll();
}
const delayPctText = v => (v ? `${v > 0 ? '+' : '−'}${Math.abs(+v.toFixed(1))}%` : '0%');
function renderCharacterTab() {
  _charStatSig = charStatSig();
  const job = currentJob();
  const el = document.getElementById('tab-character');

  // 計算 buff 加成後的實際數值
  const critBuff = buffMult('crit');
  const hitBuff = buffMult('hit');
  const effectiveCritRate = Math.min(100, Math.round(state.critRate * critBuff.mult + critBuff.flatBonus));
  const effectiveHit = Math.round(state.hit * hitBuff.mult + hitBuff.flatBonus);

  const setListHtml = equipSetPanelHtml();

  const jobBonus = computeJobBonuses();
  el.innerHTML = `
    <h3 class="panel-title" ondblclick="openRenameWindow()" title="雙擊修改名稱" style="cursor:pointer;">${job.icon} ${state.name}　<span class="job-name">${job.name}</span> <span style="font-size:11px;opacity:0.6;">✎</span></h3>
    <div class="stat-grid">
      ${STAT_KEYS.map(k => {
        const cost = statPointCost(state.stats[k]);
        // 點到上限時「-成本」要換成 MAX，不然玩家看到的是一個永遠按不下去的按鈕（#112）
        const atCap = state.stats[k] >= (typeof statCapOf === 'function' ? statCapOf() : 99);
        const canAfford = !atCap && state.statPoints >= cost;
        const bonus = jobBonus[k];
        // 裝備與卡片的素質加成本來就有算進戰鬥數值，只是這裡沒顯示，
        // 看起來就像「魔術師帽的 AGI+1 沒效果」——補上金色那段
        const gear = equippedStatBonus(k) + getCardBonus(k);
        // 技能／buff 那兩段同理：鶚梟之眼的 DEX+10、心神凝聚的 DEX/AGI% 本來也算進去了，
        // 只是畫面上完全沒有數字，看起來就像技能沒效果
        const bd = (state._statBreakdown && state._statBreakdown[k]) || null;
        const skillV = bd ? bd.skill : 0;
        const buffV = bd ? bd.buff : 0;
        const pctV = bd ? bd.pct : 0;
        return `
        <div class="stat-row">
          <div class="stat-label">${STAT_NAMES[k]} <button type="button" class="wh-info-btn" aria-label="看素質說明" onclick="openStatInfo('${k}')">ⓘ</button></div>
          <div class="stat-value">${(() => {
            // 比照 RO：基礎 + 增益（職業、裝備、技能、BUFF、百分比的合計）；來源明細點 ⓘ 看
            const extra = bonus + gear + skillV + buffV + pctV;
            return `<span class="stat-seg" title="基礎值（已分配的屬性點）">${state.stats[k]}</span>`
              + (extra ? `<span class="stat-seg stat-extra" onclick="openStatInfo('${k}')" title="點 ⓘ 看來源">${extra > 0 ? ' + ' : ' − '}${Math.abs(extra)}</span>` : '');
          })()}</div>
          <div class="stat-cost" title="${atCap ? '已達上限' : `再加 1 點要花 ${cost} 點素質點`}">${atCap ? 'MAX' : '-' + cost}</div>
          <button class="btn-tiny" ${canAfford ? '' : 'disabled'} onclick="allocateStat('${k}');renderCharacterTab();renderTopBar();">+</button>
        </div>`;
      }).join('')}
    </div>
    <div class="stat-points-left">可分配屬性點：${state.statPoints}
      ${(() => {
        const why = statResetBlockReason();
        return `<button class="btn-small ${why ? 'ghost' : ''}" ${why ? 'disabled' : ''}
          onclick="confirmStatReset()"
          title="${why || `退回所有已加的素質點，花費 ${STAT_RESET_COST_ZENY.toLocaleString()}z`}"
          >🔄 洗點 ${STAT_RESET_COST_ZENY.toLocaleString()}z</button>`;
      })()}
    </div>
    <div class="char-sheet">
      <div class="char-sheet-head">
        <span>人物數值</span>
        <button type="button" class="btn-small" id="char-sheet-toggle" onclick="toggleCharSheet()">${charSheetOpen ? '▼ 收起' : '▶ 展開'}</button>
      </div>
      <div id="char-sheet-body" class="${charSheetOpen ? '' : 'hidden'}">
    <div class="char-sec-title">攻擊</div>
    <div class="char-grid">
      <div><span>ATK${statInfoBtn('atk')}</span><b>${state.atk}</b></div>
      <div><span>MATK${statInfoBtn('matk')}</span><b>${state.matkMin}～${state.matkMax}</b></div>
      <div><span>ASPD${statInfoBtn('aspd')}</span><b>${state.aspd}${state.buffs.some(b => b.type === 'aspd') ? ' <span class="buff-active">BUFF</span>' : ''}</b></div>
      <div><span>攻擊間隔${statInfoBtn('interval')}</span><b>${(state.attackInterval / 1000).toFixed(2)} 秒</b></div>
      <div><span>攻擊後延遲${statInfoBtn('aspdDelay')}</span><b>${delayPctText(-attackDelayCutPct())}</b></div>
      <div><span>技能後延遲${statInfoBtn('skillDelay')}</span><b>${delayPctText(skillDelayPct())}</b></div>
      <div><span>HIT${statInfoBtn('hit')}</span><b>${effectiveHit}${effectiveHit > state.hit ? ` <span class="buff-active">(+${effectiveHit - state.hit})</span>` : ''}</b></div>
      <div><span>暴擊${statInfoBtn('crit')}</span><b>${effectiveCritRate}%${effectiveCritRate > state.critRate ? ` <span class="buff-active">(+${effectiveCritRate - state.critRate})</span>` : ''}</b></div>
      <div><span>武器屬性${statInfoBtn('atkEle')}</span><b>${(() => { const wId = getEquipBaseItemId('weapon'); const w = wId ? ITEMS[wId] : null; const el = w && w.element ? w.element : 'none'; return ELEMENT_ICONS[el] + ' ' + ELEMENT_NAMES[el]; })()}</b></div>
    </div>
    <div class="char-sec-title">防禦</div>
    <div class="char-grid">
      <div title="硬防（裝備）走比例減傷、軟防（等級+VIT）每一擊固定扣血"><span>DEF${statInfoBtn('def')}</span><b>${state.defHard || 0}+${state.defSoft || 0}</b><span class="dim">硬防減傷 ${Math.round((1 - (4000 + (state.defHard||0)) / (4000 + 10 * (state.defHard||0))) * 100)}%</span></div>
      <div title="怪物的魔法技能看魔防。硬魔防走比例減傷、軟魔防（INT/2）每一發固定扣血"><span>MDEF${statInfoBtn('mdef')}</span><b>${state.mdefHard || 0}+${state.mdefSoft || 0}</b><span class="dim">硬魔防減傷 ${Math.round((1 - (4000 + Math.max(0, state.mdefHard || 0)) / (4000 + 10 * Math.max(0, state.mdefHard || 0))) * 100)}%</span></div>
      ${state.playerElement && state.playerElement !== 'none'
        ? `<div title="被攻擊時吃屬性相剋"><span>鎧甲屬性${statInfoBtn('armorEle')}</span><b><span class="set-tag">${ELEMENT_ICONS[state.playerElement] || ''}${ELEMENT_NAMES[state.playerElement] || state.playerElement}</span></b></div>` : ''}
      ${state.cardMagicReflectChance ? `<div title="成功時完全不受傷，法術原樣彈回施法者"><span>魔法反射${statInfoBtn('reflect')}</span><b>${state.cardMagicReflectChance}%</b></div>` : ''}
      <div title="場上怪愈多，迴避上限愈低：1隻95%／2隻90%／3隻85%／4隻80%／5隻75%"><span>FLEE${statInfoBtn('flee')}</span><b>${state.flee}</b>${typeof fleeCapPct === 'function'
        ? `<span class="dim">上限 ${fleeCapPct()}%（場上 ${Math.max(1, (state.monsters || []).length)} 隻）</span>` : ''}</div>
      <div><span>完全迴避${statInfoBtn('pdodge')}</span><b>${state.perfectDodge}%</b></div>
      <div title="首領的紅圈：自動走開要用次數，用掉後每隔這麼久回一次"><span>紅圈自動閃避${statInfoBtn('autododge')}</span><b>${DODGE_RULE.max} 次</b><span class="dim">每 ${(dodgeRegenMs(state) / 1000).toFixed(1)} 秒回 1 次</span></div>
    </div>
    <div class="char-sec-title">生存</div>
    <div class="char-grid">
      <div><span>最大 HP${statInfoBtn('maxHp')}</span><b>${state.maxHp}</b></div>
      <div><span>最大 SP${statInfoBtn('maxSp')}</span><b>${state.maxSp}</b></div>
      ${(() => {
        /* 自然回復（#102）。禪心／快速恢復／運氣調息／聖母之頌歌只動這個數字，
           不動 HP/SP 上限——畫面上沒有這一行的話，點下去看起來就像沒有效果。
           數字直接跟 passiveRegen() 讀同一支 regenPerSecond()。 */
        if (typeof regenPerSecond !== 'function') return '';
        const r = regenPerSecond();
        const noRegen = typeof playerNoRegen === 'function' && playerNoRegen();
        const tag = noRegen ? ' <span class="dim">（出血中，暫停回復）</span>'
          : (state.buffs.some(b => b.type === 'sprate') ? ' <span class="buff-active">BUFF</span>' : '');
        /* 禪心那兩項拆開寫進 tooltip（#103）。使用者實測「830 SP 點到 5 級沒有增加 SP」——
           官方那張表的 `+15 +1.0%` 是**每次恢復的量**，不是 SP 上限，
           但畫面上只看得到一個總數的話，這件事沒辦法自己驗證。 */
        let zen = '';
        if (state.zenSpFlatBonus || state.zenSpPctBonus) {
          const pctAmt = Math.round(state.maxSp * (state.zenSpPctBonus || 0) / 100 * 10) / 10;
          zen = `\n禪心：每次恢復 +${state.zenSpFlatBonus} 與 +${state.zenSpPctBonus}% 最大SP（${pctAmt} 點）`;
        }
        return `<div title="每秒回復量。禪心、快速恢復、運氣調息等被動加的是這個，不是 HP/SP 上限。${zen}"><span>自然回復${statInfoBtn('regen')}</span><b>${r.hp}／${r.sp}</b><span class="dim">每秒 HP／SP${tag}</span></div>`;
      })()}
      ${/* 生怪速度（#146）。本作沒有「移動」，官方所有「移動速度上升」的效果
           一律換算成生怪加速——但畫面上以前沒有任何地方看得到，
           玩家點了騎乘術／裝了月夜貓卡也不知道到底有沒有生效。
           數字跟 spawnMonster() 走同一支 spawnDelayMs()，不會各算各的。 */''}
      ${(() => {
        if (typeof spawnDelayMs !== 'function') return '';
        const src = typeof spawnSpeedSources === 'function' ? spawnSpeedSources() : [];
        const gap = spawnDelayMs(false), first = spawnDelayMs(true);
        const tag = src.length
          ? `，<span class="buff-active">快 ${Math.round((SPAWN_BASE_MS.some / gap - 1) * 100)}%${spawnSpeedCapped() ? `（已達上限 ${SPAWN_SPEED_MAX} 倍）` : ''}</span>`
          : '';
        return `<div title="本作沒有移動，所以官方「移動速度上升」的效果一律換算成生怪加速。場上清空時補第一批比較快。">`
          + `<span>生怪間隔${statInfoBtn('spawn')}</span><b>${(gap / 1000).toFixed(2)} 秒</b><span class="dim">清場後 ${(first / 1000).toFixed(2)} 秒${tag}</span></div>`;
      })()}
      ${castInfoRowHtml()}
      <div class="set-row"><span>套裝</span>${setListHtml}</div>
    </div>
      </div>
    </div>
    <p class="stat-formula-hint">數值公式參考 RO 正式版邏輯調整：ATK=${state._atkUsesDex ? 'DEX+(DEX/10)²+STR/5+LUK/5（弓／樂器／鞭以 DEX 為主屬性）' : 'STR+(STR/10)²+DEX/5+LUK/5'}；HIT=175+等級+DEX；FLEE=100+等級+AGI；DEF 採比例減傷而非直接相減。屬性點數規則對齊官方對照表：每級獲得 floor((等級-1)/5)+3 點；加點消耗隨數值升高而增加（1~10 花2點、11~20花3點...以此類推）。</p>`;
}

/* 詠唱（使用者 2026-11-05）：素質縮短多少、離素質無詠還差多少、裝備加成；ⓘ 列每個技能的基礎 → 實際 */
function castInfoRowHtml() {
  const st = castStatFactor();
  const cut = Math.round((1 - st.factor) * 100);
  const need = Math.max(0, 530 - st.score);
  const vPct = getCardBonus('castVarPct'), fMs = getCardBonus('castFixedMs'), fPct = getCardBonus('castFixedPct');
  const gear = [vPct ? `變動 ${vPct > 0 ? '+' : ''}${vPct}%` : '', fMs ? `固定 ${fMs > 0 ? '+' : ''}${fMs}ms` : '', fPct ? `固定 ${fPct > 0 ? '+' : ''}${fPct}%` : ''].filter(Boolean).join('、');
  return `<div class="wide"><span>詠唱 <button type="button" class="wh-info-btn" onclick="openCastInfo()" aria-label="詠唱明細">ⓘ</button></span>
    <b>變動詠唱 −${cut}%</b><span class="dim">DEX×2＋INT ＝ ${st.score}${need ? `，再 ${need} 點變動詠唱歸零` : '（素質無詠）'}${gear ? `；裝備：${gear}` : ''}</span></div>`;
}
function openCastInfo() {
  const rows = usableSkillEntries().map(({ sk, lv }) => ({ sk, lv, b: skillCastBreakdown(sk, lv) }))
    .filter(r => r.b && (r.b.baseVct || r.b.baseFct));
  const st = castStatFactor();
  const sec = ms => (ms / 1000).toFixed(2) + 's';
  const lines = [
    `變動詠唱 × ${st.factor.toFixed(3)}（1 − √((DEX ${st.dex}×2 ＋ INT ${st.int}) ÷ 530)）`,
    `固定詠唱不受素質影響，只看裝備。`,
  ];
  rows.forEach(({ sk, lv, b }) => {
    const parts = [`變動 ${sec(b.baseVct)} → ${sec(b.vct)}`, `固定 ${sec(b.baseFct)} → ${sec(b.fct)}`];
    if (b.varPct || b.buffCut) parts.push(`變動加成 ${b.varPct - b.buffCut > 0 ? '+' : ''}${b.varPct - b.buffCut}%`);
    if (b.memo < 1) parts.push('速讀術 ×0.5');
    lines.push(`${skillDisplayName(sk)} Lv${lv}：合計 ${sec(b.total)}（${parts.join('、')}）`);
  });
  if (!rows.length) lines.push('目前沒有需要詠唱的技能。');
  showInfoModal('🔮 詠唱明細', lines);
}

/* 角色頁的套裝區：身上有任一件成員的裝備套裝與套卡。
   生效中的金色；還沒湊齊的灰紅色，列出 (有/共) 與缺哪幾件。切換鈕只看生效中／全部。 */
let setPanelShowAll = true;
try { setPanelShowAll = localStorage.getItem('roSetPanelAll') !== '0'; } catch (_) {}
function toggleSetPanel(all) {
  setPanelShowAll = all;
  try { localStorage.setItem('roSetPanelAll', all ? '1' : '0'); } catch (_) {}
  renderCharacterTab();
}
function equipSetPanelHtml() {
  if (typeof equipSetProgress !== 'function') return '—';
  const list = equipSetProgress();
  const on = list.filter(s => s.active).length;
  const shown = setPanelShowAll ? list : list.filter(s => s.active);
  const btn = (all, label) => `<button class="set-filter${setPanelShowAll === all ? ' on' : ''}" onclick="toggleSetPanel(${all})">${label}</button>`;
  const rows = shown.map(s => {
    const fx = (s.entries ? comboFxText(s.entries) : Object.entries(s.bonus || {}).map(([k, v]) => formatCardBonus(k, v, s.bonus)).filter(Boolean).join('、')) || '（效果未實裝）';
    const miss = s.active ? '' : `<div class="set-miss">缺：${s.missing.map(shopEsc).join('、')}</div>`;
    return `<div class="set-item${s.active ? ' on' : ''}">
      <div class="set-head">${s.cards ? '🃏' : '🧩'} ${shopEsc(s.name)} <span class="set-count">(${s.have}/${s.total})</span></div>
      <div class="set-fx">${shopEsc(fx)}</div>${miss}</div>`;
  }).join('');
  return `<div class="set-panel">
    <div class="set-bar"><span class="dim">生效 ${on} 組${list.length > on ? `・未湊齊 ${list.length - on} 組` : ''}</span>
      <span class="set-filters">${btn(false, '生效中')}${btn(true, '全部')}</span></div>
    ${rows || `<div class="dim">${list.length ? '沒有生效中的套裝' : '身上沒有任何套裝的成員'}</div>`}
  </div>`;
}

/* ---------------- 轉職樹（簽名視覺元素） ---------------- */
/* 轉職樹的職業圖示。性別先看 genderLock（詩人只有男版、舞孃只有女版）。 */
function jobTreeIconHtml(jobId, jd) {
  const key = (typeof SPRITE_ALIAS !== 'undefined' && SPRITE_ALIAS[jobId]) || jobId;
  const g = jd.genderLock || ((state && state.gender === 'female') ? 'female' : 'male');
  /* 有紙娃娃身體圖層的職業直接畫紙娃娃（使用者 2026-11-24：舊立繪 images/frames 跟實際外觀對不上，例：騎士領主男是紅袍）。
     髮型髮色用玩家自己的；沒有身體圖層就用職業符號 */
  if (window.PAPERDOLL && window.PAPERDOLL.clip['body/' + key + '/' + g]) {
    setTimeout(paintTreeDolls, 0);
    return `<span class="tree-icon"><canvas class="tree-icon-img tree-doll" data-job="${key}" data-g="${g}" aria-label="${jd.name}"></canvas>
        <span class="tree-icon-emoji" hidden>${jd.icon}</span></span>`;
  }
  return `<span class="tree-icon"><span class="tree-icon-emoji">${jd.icon}</span></span>`;
}
function paintTreeDolls() {
  document.querySelectorAll('canvas.tree-doll:not([data-done])').forEach(cv => {
    const parts = paperdollPartsFor({ job: cv.dataset.job, gender: cv.dataset.g, hairStyle: state && state.hairStyle, hairColor: state && state.hairColor });
    if (!parts) { cv.style.display = 'none'; const em = cv.parentNode.querySelector('.tree-icon-emoji'); if (em) em.hidden = false; return; }
    cv.dataset.done = '1';
    const paint = () => paintDollStill(cv, parts, paint);
    paint();
  });
}
function jobTreeAttr(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function renderJobTree() {
  const el = document.getElementById('tab-jobtree');
  /* 第四層是進階二轉（轉生後才走得到）。**沒轉生過的角色不畫這一層**——
     那是轉生的獎勵，提早攤開來只會讓還在練一轉的玩家看不懂。 */
  let tiers = [
    ['novice'],
    ['swordsman', 'mage', 'archer', 'merchant', 'thief', 'acolyte', 'supernovice'],
    ['knight', 'crusader', 'wizard', 'sage', 'hunter', 'bard', 'dancer', 'blacksmith', 'alchemist', 'assassin', 'rogue', 'priest', 'monk'],
  ];
  const rebirthed = (state.rebirthCount || 0) > 0;
  /* 轉生後只畫**自己那一條線**（使用者 2026-08-09 指定）。

     路線已經鎖死了，另外五條一輩子都走不到——攤在畫面上只會讓人以為還有得選。
     而且進階二轉是「取代」二轉不是接在後面，所以二轉那一層直接換成進階二轉，
     畫出來就是玩家真正會走的三格：新手 → 劍士 → 領主騎士。 */
  if (rebirthed) {
    const line = typeof rebirthLine === 'function' ? rebirthLine() : null;
    if (line && line.length) {
      /* 三轉要接在進階二轉後面（#120）。

         `rebirthLine()` 只算到進階二轉為止——它是把 `rebirthPath` 裡的二轉
         換成 `nextLocked[0]`，沒有再往上找一層。所以樹畫出來是
         新手 → 劍士 → 領主騎士 就停了，**盧恩騎士那一格從來沒被畫出來**，
         玩家看不到三轉的入口（引擎其實早就放行了，canJobChange 回 true）。

         而且轉成三轉之後 `line` 裡也沒有 runeknight，
         下面那段 `tiers.some(row => row.includes(state.jobId))` 會落空，
         連「自己現在是誰」都畫不出來。 */
      const ext = line.slice();
      const last = JOB_TREE[ext[ext.length - 1]];
      const t3 = last && (last.nextLocked || [])[0];
      if (t3 && JOB_TREE[t3]) ext.push(t3);
      tiers = ext.map(j => [j]);
    } else {
      tiers.push(['lordknight', 'paladin', 'highwizard', 'professor', 'sniper', 'clown', 'gypsy',
                  'whitesmith', 'creator', 'assassincross', 'stalker', 'highpriest', 'champion']);
    }
  }
  /* 選定一轉之後，另外五條線就永遠走不到了——`canJobChange()` 只放行 `job.next`，
     而 `pruneOtherJobLines()` 轉職當下就把別條線的技能清掉了。
     還把它們攤在畫面上只會讓人以為有得選（使用者 2026-08-15 指定拿掉）。

     以前只有**轉生後**才收（走 `rebirthLine()`），所以一轉完的角色照樣看到整棵樹；
     而且 `rebirthLine()` 要有 `rebirthPath` 才回得出東西，舊存檔沒有那個欄位的話
     轉生完也還是整棵樹。改成一律照現在這條線過濾，兩種情況一起收掉。
     還在新手時 `jobLineRoot()` 回 null，整棵樹照舊全開。 */
  /* 還在新手時只畫到一轉那一列（#97）。二轉還隔著一次轉職與 30 級，
     現在攤開來是 20 格，玩家要在裡面找那六個點得動的格子。 */
  if (state.jobId === 'novice') tiers = tiers.slice(0, 2);
  // 超級初心者自成一條線（使用者 2026-12-12：以前轉職樹完全沒畫）：新手 → 超級初心者 → 進階終極初學者
  const snLine = state.jobId === 'supernovice' || state.jobId === 'supernovice_e';
  if (snLine) tiers = [['novice'], ['supernovice'], ['supernovice_e']];

  const lineRoot = typeof jobLineRoot === 'function' ? jobLineRoot(state.jobId) : null;
  /* 只在**現在這個職業畫得出來**的時候才收。上面那三列是寫死的名單，
     漏掉的職業（目前是超級新手，它不在任何一列裡）收完會只剩「新手」一格，
     等於整頁空白。名單以後補了新職業忘記加進來時，這條保險絲會讓它退回全開。 */
  if (!snLine && lineRoot && tiers.some(row => row.includes(state.jobId))) {
    tiers = tiers
      .map(row => row.filter(j => j === 'novice' || jobLineHas(j, lineRoot)))
      .filter(row => row.length);
  }

  let rows = '';
  tiers.forEach((tier, tIdx) => {
    let cards = '';
    tier.forEach(jobId => {
      const jd = JOB_TREE[jobId];
      if (!jd) return;
      const isCurrent = state.jobId === jobId;
      const unlocked = isCurrent || isJobUnlocked(jobId);
      const canChange = tIdx > 0 && canJobChange(jobId);
      // T29：條件都到了只差人不在公會 → 按了前往公會
      const canGo = tIdx > 0 && !isCurrent && !canChange && canJobChange(jobId, true);
      const guild = canGo ? jobGuildFor(jobId) : null;
      /* 格子上只留兩種狀態。具體差在哪（等級、技能點）放 title。 */
      let foot = '';
      let full = jd.name;
      if (tIdx > 0 && !isCurrent) {
        if (canChange) {
          foot = '可轉職';
          full = '可轉職';
        } else if (guild) {
          foot = '前往公會';
          full = `到${townName(guild.town)}找「${guild.name}」轉職`;
        } else {
          foot = '未達轉職條件';
          full = (typeof jobChangeBlockReason === 'function' ? jobChangeBlockReason(jobId) : '') || foot;
        }
      }
      cards += `<button type="button" class="tree-card ${isCurrent ? 'tree-node-current' : ''} ${unlocked ? 'tree-node-unlocked' : 'tree-node-locked'}" ${canChange ? `onclick="confirmJobChange('${jobId}')"` : guild ? `onclick="jobTreeGoGuild('${jobId}')"` : 'disabled'} title="${jobTreeAttr(full || jd.name)}">
          ${jobTreeIconHtml(jobId, jd)}
          <span class="tree-label">${jd.name}</span>
          ${foot ? `<span class="${canChange || guild ? 'tree-cta' : 'tree-wip'}">${foot}</span>` : '<span class="tree-wip">&nbsp;</span>'}
        </button>`;
    });
    rows += `<div class="job-tree-tier ${tIdx ? 'job-tree-tier-linked' : ''}" style="--tier-count:${tier.length}">${cards}</div>`;
  });

  el.innerHTML = `<h3 class="panel-title">轉職之路</h3>
    <div class="job-tree-wrap">
      <div class="job-tree-board">${rows}</div>
    </div>
    <p class="tree-hint">金色代表你已走過或正在的道路。二轉需職業等級滿級並達到基礎等級門檻。
      <b>職業一旦選定就走到底</b>，轉職只保留本系路線，其他路線的技能會被清除。</p>
    ${/* 轉生面板搬到地圖分頁的安全區了，這裡只留指路 */
      (state.rebirthCount || 0) >= REBIRTH_MAX ? renderRebirthPanel()
        : `<div class="rebirth-pointer">🌟 轉生要到<b>朱諾</b>找<b>女武神</b>辦理。
            ${rebirthBlockReason(true) === null ? '<button class="btn-small" onclick="jobTreeGoRebirth()">前往朱諾</button>' : ''}</div>`}
    ${secondLifeBlockReason(true) === null ? `<div class="rebirth-pointer">🌱 可以進行 <b>${SECOND_LIFE_TITLE}</b> 了，到<b>朱諾</b>找<b>女武神</b>辦理。
            <button class="btn-small" onclick="jobTreeGoRebirth()">前往朱諾</button></div>` : ''}`;
}
function jobTreeGoGuild(jobId) {
  const g = jobGuildFor(jobId);
  if (g && goToJobGuild(jobId)) showToast(`🧭 前往${townName(g.town)}的「${g.name}」`);
  renderJobTree();
}
function jobTreeGoRebirth() {
  if (goToRebirth()) showToast('🧭 前往朱諾的「女武神」');
  renderJobTree();
}

/* 轉職前的確認：**這個動作會刪東西**，所以一定要先把刪什麼列出來。
   沒有東西要刪（正常的一路往下轉）就不打擾，直接轉。 */
async function confirmJobChange(jobId) {
  // T29：要站在公會 NPC 旁邊
  const jobWhy = jobChangeBlockReason(jobId);
  // 條件都夠、只差人不在公會旁邊：直接出發去公會（使用者 2026-12-07：以前只跳一下提示，角色不動）
  if (jobWhy && !jobChangeBlockReason(jobId, true) && typeof jobGuildBlockReason === 'function' && jobGuildBlockReason(jobId)) {
    jobTreeGoGuild(jobId);
    return;
  }
  if (jobWhy) { showToast('🎓 轉職：' + jobWhy); return; }
  const jd = JOB_TREE[jobId];
  const p = jobPrunePreview(jobId);
  const noSkills = jd.tier === 2.5 && (jd.skills || []).length === 0;
  if (p.skills.length || p.points || p.jobs.length || noSkills) {
    const names = p.skills.map(id => { const sk = SKILLS[id]; return sk ? sk.name.split(' ')[0] : id; });
    const shown = names.slice(0, 12).join('、') + (names.length > 12 ? ` …等 ${names.length} 個` : '');
    const bits = [`轉職成「${jd.name}」之後只會保留這條路線。`, ''];
    if (names.length) bits.push(`會被清除的技能（${names.length} 個）：${shown}`);
    if (p.points) bits.push(`會被清除的未使用技能點：${p.points} 點`);
    /* 框架先上、技能分批補，所以有可能轉過去時專屬技能還是空的。
       這不是死路：原本學過的技能全部留著、HP/SP 也立刻變強，技能點會存著等技能開放。
       但要先講清楚，不然玩家轉完打開技能分頁會以為壞了。 */
    if (noSkills) {
      bits.push('', `⚠️ ${jd.name} 的專屬技能還在製作中，目前是空的。`,
        `　・原本學過的技能全部保留，體質（HP/SP）立刻提升`,
        `　・職業等級上限 ${jd.jobLevelMax}，技能點會先存著，技能開放後就能點`);
    }
    bits.push('', '這個動作無法復原，確定要轉職嗎？');
    if (!await uiConfirm(bits.join('\n'))) return;
  }
  doJobChange(jobId);
  renderJobTree();
  renderAll();
}

/* 轉生面板：條件沒到就把還差什麼寫清楚，不要只給一顆灰掉的按鈕。
   轉生完之後改成顯示「你被鎖在哪條路上、下一站是誰」。 */
function renderRebirthPanel() {
  const done = (state.rebirthCount || 0) >= REBIRTH_MAX;
  if (done) {
    const line = ['novice', ...(state.rebirthPath || [])]
      .map(j => (JOB_TREE[j] || {}).name || j).join(' → ');
    const nxt = rebirthPathNext();
    const nxtName = nxt ? ((JOB_TREE[nxt] || {}).name || nxt) : null;
    return `<div class="rebirth-panel rebirth-done">
      <h4>🌟 已轉生</h4>
      <div class="rebirth-req">鎖定路線：${line}</div>
      <div class="rebirth-gain">轉生是為了把本職練得更強，所以路線鎖死，只能照原路重走一次。<br>
        ${nxt && JOB_TREE[nxt] ? `下一站：<b>${nxtName}</b>`
          : nxt ? `<span class="dim">終點的進階二轉（${nxt}）尚未實作。</span>`
                : `<span class="dim">已走到目前資料的終點。</span>`}</div>
    </div>`;
  }
  const reason = rebirthBlockReason();
  const ok = reason === null;
  const nextAdv = (currentJob().nextLocked || [])[0];
  const worn = EQUIP_SLOTS_ALL.filter(s => state.equip[s]).length;
  return `<div class="rebirth-panel${ok ? ' rebirth-ready' : ''}">
    <h4>🌟 轉生祭壇　<span class="dim">每隻角色只能一次</span></h4>
    <div class="rebirth-req">條件：基礎等級 ${REBIRTH_REQ.baseLevel}　職業等級 ${REBIRTH_REQ.jobLevel}　${REBIRTH_REQ.zeny.toLocaleString()}z</div>
    <div class="rebirth-gain">回到新手，素質歸零並獲得 <b>${rebirthStatPointsNow()}</b> 點素質點、<b>${rebirthSkillPoints()}</b> 點新手技能點（滿級時剛好點滿新手全部技能）。<br>
      <b>路線會被鎖死</b>——轉生後只能重走你現在這條路，走完再接進階二轉${nextAdv && JOB_TREE[nextAdv] ? `「${JOB_TREE[nextAdv].name}」` : ''}。<br>
      <span class="dim">裝備、道具、卡片、圖鑑都會保留；目前職業的技能會全部清除。
      ${worn ? `身上的 <b>${worn}</b> 件裝備會自動卸下放回背包（轉生後等級與職業都穿不上）。` : ''}</span></div>
    ${ok ? `<button class="btn btn-primary" onclick="confirmRebirth()">進行轉生</button>`
         : `<div class="rebirth-block">尚未符合條件：${reason}</div>`}
  </div>`;
}

/* Second Life（js/second_life.js）：女武神面板。三轉以後才顯示，做過的只留一行 */
function secondLifePanelHtml() {
  if (slDone()) return `<div class="rebirth-panel rebirth-done"><h4>🌱 ${SECOND_LIFE_TITLE}</h4>
    <div class="rebirth-gain">這是你的第二段人生，起始素質點多 ${SECOND_LIFE_STAT_POINTS} 點（轉生後共 ${REBIRTH_STAT_POINTS + SECOND_LIFE_STAT_POINTS} 點）。</div></div>`;
  if (!isTier3()) return '';
  const why = secondLifeBlockReason();
  return `<div class="rebirth-panel${why ? '' : ' rebirth-ready'}">
    <h4>🌱 ${SECOND_LIFE_TITLE}　<span class="dim">每隻角色只能一次</span></h4>
    <div class="rebirth-req">條件：基礎等級 ${SECOND_LIFE_REQ.baseLevel}　職業等級 ${currentJob().jobLevelMax}　${SECOND_LIFE_REQ.zeny.toLocaleString()}z　主線任務做到「${SECOND_LIFE_TITLE}」</div>
    <div class="rebirth-gain">變回 Lv1 初心者，帶著 <b>${SECOND_LIFE_STAT_POINTS}</b> 點素質點重新開始，之後轉生再拿 <b>${REBIRTH_STAT_POINTS}</b> 點（共 ${REBIRTH_STAT_POINTS + SECOND_LIFE_STAT_POINTS} 點）。<br>
      <b>可以重新選擇任何職業</b>，不必照原本的路線。<br>
      <span class="dim">等級、素質、技能、職業會歸零，並離開隊伍；裝備、道具、卡片、鋅幣、圖鑑、成就、寵物、公會都保留。再次三轉要交新職業的三轉信物。</span></div>
    ${why ? `<div class="rebirth-block">尚未符合條件：${why}</div>`
      : `<button class="btn btn-primary" onclick="confirmSecondLife()">開始 ${SECOND_LIFE_TITLE}</button>`}
  </div>`;
}
/* 說明 → 輸入角色名稱 → 下載備份 → 執行 */
async function confirmSecondLife() {
  if (secondLifeBlockReason()) { openTownNpc('g_valkyrie'); return; }
  const who = state, name = state.name;
  const worn = EQUIP_SLOTS_ALL.filter(s => state.equip[s]).length;
  const typed = await uiPrompt([
    `${SECOND_LIFE_TITLE} 會把你變回 Lv1 初心者：`,
    `　・基礎等級、職業等級歸 1，技能全部清除`,
    `　・素質全部歸 1，改發 ${SECOND_LIFE_STAT_POINTS} 點素質點`,
    ...(worn ? [`　・卸下身上 ${worn} 件裝備放回背包`] : []),
    `　・離開目前的隊伍`,
    `　・扣除 ${SECOND_LIFE_REQ.zeny.toLocaleString()}z`,
    ``,
    `裝備、道具、卡片、鋅幣、圖鑑、成就、寵物、公會、城池都保留。`,
    `按下確定後會先下載一份全體備份檔，請收好；要反悔只能匯入那份備份（所有角色與倉庫都會回到現在）。`,
    ``,
    `【每隻角色只能一次】確定的話，請輸入角色名稱「${name}」：`,
  ].join('\n'), '');
  if (typed === null) return;
  if (typed.trim() !== name) { uiAlert('角色名稱不符，沒有執行。'); return; }
  // 視窗開著的時候遊戲照跑：換了角色或條件變了就不做
  if (state !== who || secondLifeBlockReason()) { uiAlert('狀態已經改變，沒有執行，請重新確認。'); return; }
  saveGame();
  exportFullBackupFile();
  if (!doSecondLife()) return;
  renderAll();
  openTownNpc('g_valkyrie');
  uiAlert(`🌱 歡迎來到你的第二段人生。\n\n先到角色分頁分配 ${SECOND_LIFE_STAT_POINTS} 點素質點，再到任務分頁領獎。卸下的裝備都在背包裡。`);
}

/* 洗點要二次確認：花 10 萬且素質全歸 1，手滑的代價不小（#120）*/
async function confirmStatReset() {
  const why = statResetBlockReason();
  if (why) { logMsg('⚠️ ' + why); return; }
  const refund = statResetRefund();
  const msg = [
    `素質洗點：`,
    `　・六項素質全部歸 1`,
    `　・退回 ${refund} 點素質點（照當初實際花掉的算，不會少退）`,
    `　・扣除 ${STAT_RESET_COST_ZENY.toLocaleString()}z`,
    ``,
    `確定要洗點嗎？`,
  ].join('\n');
  if (!await uiConfirm(msg)) return;
  resetStats();
  renderCharacterTab();
  renderTopBar();
}

async function confirmRebirth() {
  if (!canRebirth()) { renderJobTree(); return; }
  const p = jobPrunePreview('novice');
  const path = getAllLearnedJobs().filter(j => j !== 'novice')
    .map(j => (JOB_TREE[j] || {}).name || j).join(' → ');
  const worn = EQUIP_SLOTS_ALL.filter(s => state.equip[s]).length;
  const msg = [
    `轉生會把你變回新手：`,
    `　・基礎等級與職業等級歸 1`,
    `　・素質全部歸 1，改發 ${rebirthStatPointsNow()} 點素質點`,
    `　・清除 ${p.skills.length} 個技能，改發 ${rebirthSkillPoints()} 點新手技能點`,
    ...(worn ? [`　・卸下身上 ${worn} 件裝備放回背包（轉生後等級與職業都穿不上）`] : []),
    `　・扣除 ${REBIRTH_REQ.zeny.toLocaleString()}z`,
    ``,
    `【每隻角色只能轉生一次】`,
    `【路線會被鎖死】轉生後只能重走「${path}」，不能改走其他職業。`,
    ``,
    `裝備、道具、卡片、圖鑑、成就都會保留。`,
    `這個動作無法復原，確定要轉生嗎？`,
  ].join('\n');
  if (!await uiConfirm(msg)) return;
  doRebirth();
  renderJobTree();
  renderMapTab();   // 面板本體在地圖分頁，轉生後要立刻換成「已轉生」的樣子
  renderAll();
}

/* ---------------- 地圖背景圖 ---------------- */
const MAP_GRF_TILE_PX = 160;   // 官方地板一張材質在畫面上的邊長
function renderMapBackground() {
  const img = document.getElementById('map-bg-img');
  if (!img) return;
  img.src = mapImgSrc(state.mapId);
  // 拼貼背景：載入失敗時這層沒有圖，露出下面那張 img（含預設圖）
  const scroll = document.getElementById('map-bg-scroll');
  if (scroll) {
    scroll.classList.toggle('winter-hub', isHubTown() && winterOn());
    scroll.style.backgroundImage = `url("${mapImgSrc(state.mapId)}")`; bfBg.x = 0; bfBg.y = 0; scroll.style.backgroundPosition = '0px 0px';
    const wb = wbFloorSrc(), wbSize = `calc(480px * var(--bf-zoom, 1))`;
    scroll.style.backgroundSize = wb ? `${wbSize} ${wbSize}` : mapGrfFloor(state.mapId) ? `calc(${MAP_GRF_TILE_PX}px * var(--bf-zoom, 1)) calc(${MAP_GRF_TILE_PX}px * var(--bf-zoom, 1))` : '';   // 官方材質是小塊平鋪，跟著視野縮放
  }
  /* 兩層都半透明：下面那張固定的 img 會透出來，看起來像一層跟著玩家的背景。
     拼貼層的圖載得到就藏掉 img，載不到才露出 img（預設圖） */
  img.style.visibility = '';
  if (scroll) {
    const src = mapImgSrc(state.mapId), probe = new Image();
    probe.onload = () => { if (img.src.endsWith(src) || img.getAttribute('src') === src) img.style.visibility = 'hidden'; };
    probe.src = src;
  }
}

/* ---------------- 背景音樂 ----------------
   規則：依序嘗試 music/maps/{地圖編號}.mp3 / .ogg / .wav，
   全部都找不到就安靜不播放（不會報錯、不會卡住遊戲）。
------------------------------------------------- */
let bgmAudio = null;
let bgmToken = 0;

function playMapMusic(preview) {   // preview：試聽的曲子（js/hub_music.js）
  bgmToken++;
  const myToken = bgmToken;
  const url = state.muted ? null : preview || mapMusicUrl(state.mapId);
  // 換到同一首曲目的地圖（城鎮與附近原野常共用）就接著播，不從頭開始
  if (url && bgmAudio && !bgmAudio.paused && bgmAudio.src.endsWith(url)) return;
  stopMusic();
  if (!url) return;
  const audio = new Audio();
  audio.loop = true;
  audio.volume = (state.bgmVolume != null ? state.bgmVolume : 0.5);
  audio.addEventListener('canplaythrough', () => {
    if (bgmToken !== myToken) return;
    bgmAudio = audio;
    audio.play().catch(() => {});
  }, { once: true });
  audio.src = url;
  audio.load();
}

function stopMusic() {
  if (bgmAudio) {
    bgmAudio.pause();
    bgmAudio.src = '';
    bgmAudio = null;
  }
}

function toggleMute() {
  if (!state) return;   // 標題畫面還沒有角色
  state.muted = !state.muted;
  const btn = document.getElementById('btn-mute');
  if (btn) btn.textContent = state.muted ? '🔇 取消靜音' : '🔊 靜音';
  if (state.muted) stopMusic(); else playMapMusic();
  saveGame();
}

/* ---------------- 音量控制 ---------------- */
function setBgmVolume(val) {
  state.bgmVolume = val / 100;
  document.getElementById('vol-bgm-text').textContent = val + '%';
  if (bgmAudio) bgmAudio.volume = state.bgmVolume;
  saveGame();
}

function setSfxVolume(val) {
  state.sfxVolume = val / 100;
  document.getElementById('vol-sfx-text').textContent = val + '%';
  saveGame();
}

function initVolumeSliders() {
  const bgmVal = state.bgmVolume != null ? Math.round(state.bgmVolume * 100) : 50;
  const sfxVal = state.sfxVolume != null ? Math.round(state.sfxVolume * 100) : 50;
  const bgmSlider = document.getElementById('vol-bgm');
  const sfxSlider = document.getElementById('vol-sfx');
  if (bgmSlider) { bgmSlider.value = bgmVal; document.getElementById('vol-bgm-text').textContent = bgmVal + '%'; }
  if (sfxSlider) { sfxSlider.value = sfxVal; document.getElementById('vol-sfx-text').textContent = sfxVal + '%'; }
}

/* ---------------- 選擇地圖（含背景圖/音樂切換） ---------------- */
function selectMap(mapId) {
  if (changeMap(mapId)) {
    renderMapBackground();
    playMapMusic();
    renderMapTab();
  }
}

/* ---------------- 世界地圖（工作 7、D1b）----------------
   全螢幕浮層：拖曳平移、滾輪／雙指縮放、＋－按鈕；點格子或地城圖示，底部資訊卡選「前往」。
   點選自己算座標（不靠格子元素的 click），拖曳地圖時才不會誤選。
   資料：WM.r（scripts/gen_worldmap.js），座標是底圖像素。 */
const WM = { el: null, view: null, inner: null, s: 1, min: 0.3, tx: 0, ty: 0, sel: null, dun: null, ptrs: new Map(), moved: 0, pinch: 0 };
const WM_MAX = 3;
const WM_TAP_PX = 6;
const wmMapOf = id => MAPS.find(m => m.id === id);
// 分區（使用者 2026-11-17）：WM.r＝目前顯示的那一區（WORLD.regions），座標只在同一區裡有意義
const wmPos = id => worldMapPos(id, WM.r && WM.r.key);
function wmInnerHtml(W) {
  const box = (x1, y1, x2, y2) => `left:${x1}px;top:${y1}px;width:${x2 - x1}px;height:${y2 - y1}px`;
  return `<img src="${W.img}" alt="" draggable="false">
        ${W.tiles.map(t => { const rl = mapRecLvById(t.id); return `<div class="wm-tile" data-id="${t.id}" style="${box(t.x1, t.y1, t.x2, t.y2)}">${rl ? `<span class="wm-lv">Lv${rl}</span>` : ''}</div>`; }).join('')}
        ${W.dungeons.map((d, i) => `<div class="wm-dun" data-i="${i}" style="${box(d.x1 - 3, d.y1 - 3, d.x2 + 3, d.y2 + 3)}"></div>`).join('')}
        <svg class="wm-route" viewBox="0 0 ${W.w} ${W.h}" width="${W.w}" height="${W.h}"></svg>
        <div class="wm-me"></div>`;
}
// 切到某一區：換底圖與格子，清掉選取
function wmSetRegion(key) {
  const R = WORLD.regions.find(r => r.key === key) || WORLD.regions[0];
  if (WM.r !== R) {
    WM.r = R;
    WM.inner.style.width = R.w + 'px';
    WM.inner.style.height = R.h + 'px';
    WM.inner.innerHTML = wmInnerHtml(R);
  }
  WM.el.querySelectorAll('.wm-region').forEach(b => b.classList.toggle('on', b.dataset.key === R.key));
}
function wmBuild() {
  const el = document.createElement('div');
  el.className = 'wm-overlay hidden';
  el.innerHTML = `
    <div class="wm-head"><b>🗺️ 世界地圖</b><span class="wm-here"></span><button class="wm-btn" data-act="close" title="關閉">✕</button></div>
    <div class="wm-regions">${WORLD.regions.map(r => `<button class="wm-region" data-act="region" data-key="${r.key}">${r.name}</button>`).join('')}</div>
    <div class="wm-view">
      <div class="wm-inner"></div>
    </div>
    <div class="wm-zoom">
      <button class="wm-btn" data-act="in" title="放大">＋</button>
      <button class="wm-btn" data-act="out" title="縮小">－</button>
      <button class="wm-btn" data-act="me" title="回到目前位置">📍</button>
    </div>
    <div class="wm-sheet hidden"></div>`;
  document.body.appendChild(el);
  WM.el = el;
  WM.view = el.querySelector('.wm-view');
  WM.inner = el.querySelector('.wm-inner');
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const r = WM.view.getBoundingClientRect();
    if (act === 'close') closeWorldMap();
    else if (act === 'in') wmZoomAt(r.width / 2, r.height / 2, WM.s * 1.4);
    else if (act === 'out') wmZoomAt(r.width / 2, r.height / 2, WM.s / 1.4);
    else if (act === 'me') { const k = worldMapRegion(state.mapId); if (k && k !== WM.r.key) wmShowRegion(k); wmCenter(wmPos(state.mapId)); }
    else if (act === 'go') worldGo(b.dataset.id);
    else if (act === 'route') wmShowRoute(b.dataset.id);
    else if (act === 'backsel') wmSelect(b.dataset.id);
    else if (act === 'ferry') { closeWorldMap(); doFerry(b.dataset.id); }
    else if (act === 'townwarp') { closeWorldMap(); openTownWarp(); }
    else if (act === 'warpgo') { closeWorldMap(); if (travelViaWarp(b.dataset.town, b.dataset.id)) renderMapTab(); }
    else if (act === 'hometown') { closeWorldMap(); goNearestTown(); renderMapTab(); }
    else if (act === 'floor') wmSelect(b.dataset.id);
    else if (act === 'back') wmSelectDungeon(WM.dun);
    else if (act === 'dun') wmSelectDungeon(WM.r.dungeons[+b.dataset.i]);
    else if (act === 'region') wmShowRegion(b.dataset.key);
  });
  const v = WM.view;
  v.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') e.preventDefault();   // 不然拖曳會變成反白格子上的文字
    v.setPointerCapture(e.pointerId);
    WM.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (WM.ptrs.size === 1) WM.moved = 0;
    WM.pinch = 0;
  });
  v.addEventListener('pointermove', e => {
    const p = WM.ptrs.get(e.pointerId);
    if (!p) return;
    const r = v.getBoundingClientRect();
    if (WM.ptrs.size === 1) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      WM.moved += Math.abs(dx) + Math.abs(dy);
      WM.tx += dx; WM.ty += dy;
      wmApply();
    }
    p.x = e.clientX; p.y = e.clientY;
    if (WM.ptrs.size === 2) {
      const [a, b] = [...WM.ptrs.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (WM.pinch) wmZoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, WM.s * dist / WM.pinch);
      WM.pinch = dist;
      WM.moved = WM_TAP_PX + 1;     // 雙指之後放開不算點擊
    }
  });
  const up = e => {
    if (!WM.ptrs.has(e.pointerId)) return;
    WM.ptrs.delete(e.pointerId);
    WM.pinch = 0;
    if (!WM.ptrs.size && WM.moved <= WM_TAP_PX && e.type === 'pointerup') {
      const r = v.getBoundingClientRect();
      wmTap((e.clientX - r.left - WM.tx) / WM.s, (e.clientY - r.top - WM.ty) / WM.s);
    }
  };
  v.addEventListener('pointerup', up);
  v.addEventListener('pointercancel', up);
  v.addEventListener('wheel', e => {
    e.preventDefault();
    const r = v.getBoundingClientRect();
    wmZoomAt(e.clientX - r.left, e.clientY - r.top, WM.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
  }, { passive: false });
  window.addEventListener('resize', () => { if (WM.el && !WM.el.classList.contains('hidden')) { wmFitMin(); wmApply(); } });
}
function wmFitMin() {
  const r = WM.view.getBoundingClientRect();
  WM.min = Math.min(r.width / WM.r.w, r.height / WM.r.h);
}
function wmApply() {
  const r = WM.view.getBoundingClientRect();
  const w = WM.r.w * WM.s, h = WM.r.h * WM.s;
  WM.tx = w <= r.width ? (r.width - w) / 2 : Math.min(0, Math.max(r.width - w, WM.tx));
  WM.ty = h <= r.height ? (r.height - h) / 2 : Math.min(0, Math.max(r.height - h, WM.ty));
  WM.inner.style.transform = `translate(${WM.tx}px, ${WM.ty}px) scale(${WM.s})`;
}
function wmZoomAt(cx, cy, s) {
  s = Math.max(WM.min, Math.min(WM_MAX, s));
  const mx = (cx - WM.tx) / WM.s, my = (cy - WM.ty) / WM.s;
  WM.s = s;
  WM.tx = cx - mx * s; WM.ty = cy - my * s;
  wmApply();
  // 只有玩家手動縮放（按鈕、滾輪、雙指）走這裡；記在瀏覽器，下次開照用（使用者 2026-11-14）
  try { localStorage.setItem('roWorldMapZoom', String(s)); } catch (_) {}
}
function wmCenter(p) {
  if (!p) return;
  const r = WM.view.getBoundingClientRect();
  WM.tx = r.width / 2 - p[0] * WM.s;
  WM.ty = r.height / 2 - p[1] * WM.s;
  wmApply();
}
// focusId：開啟時就選好的地圖（圖鑑、討伐的「前往」）
function openWorldMap(focusId) {
  if (!WM.el) wmBuild();
  WM.el.classList.remove('hidden');
  wmSetRegion(worldMapRegion(focusId) || worldMapRegion(state.mapId) || 'main');
  wmFitMin();
  // 開啟時用上次手動縮放的大小；沒記錄就縮放到格子約 44px（手指點得準），不小於整張塞得下的比例
  let saved = 0;
  try { saved = parseFloat(localStorage.getItem('roWorldMapZoom')) || 0; } catch (_) {}
  WM.s = Math.min(WM_MAX, Math.max(WM.min, saved || 44 / 58));
  WM.sel = null; WM.dun = null; WM.hint = []; WM.route = null;
  wmCenter(wmPos(focusId) || wmPos(state.mapId) || [WM.r.w / 2, WM.r.h / 2]);
  if (focusId) wmSelect(focusId); else wmSheet('');
  wmRefresh();
}
function closeWorldMap() { if (WM.el) WM.el.classList.add('hidden'); }
// 按上方的分區按鈕：換圖、整張置中
function wmShowRegion(key) {
  wmSetRegion(key);
  WM.sel = null; WM.dun = null; WM.hint = []; WM.route = null;
  wmFitMin();
  wmCenter(wmPos(state.mapId) || [WM.r.w / 2, WM.r.h / 2]);
  wmSheet('');
  wmRefresh();
}
function wmTap(x, y) {
  const W = WM.r;
  const pad = 4;
  const d = W.dungeons.find(o => x >= o.x1 - pad && x <= o.x2 + pad && y >= o.y1 - pad && y <= o.y2 + pad);
  if (d) { wmSelectDungeon(d); return; }
  const t = W.tiles.find(o => x >= o.x1 && x <= o.x2 && y >= o.y1 && y <= o.y2);
  if (t) { WM.dun = null; wmSelect(t.id); }
  else { WM.sel = null; WM.dun = null; WM.hint = []; WM.route = null; wmSheet(''); wmRefresh(); }
}
// 入口圖示落在這個格子裡的地城（點大格子時也要讓玩家知道這裡有地城）
function wmTileDungeons(id) {
  const t = WM.r.tiles.find(x => x.id === id);
  if (!t) return [];
  return WM.r.dungeons.filter(d => {
    const cx = (d.x1 + d.x2) / 2, cy = (d.y1 + d.y2) / 2;
    return cx >= t.x1 && cx <= t.x2 && cy >= t.y1 && cy <= t.y2;
  });
}
function wmSelectDungeon(d) {
  WM.dun = d; WM.sel = null; WM.hint = []; WM.route = null;
  const here = d.floors.some(f => f.id === state.mapId);
  const rls = d.floors.map(f => mapRecLvById(f.id)).filter(Boolean);
  const dLv = rls.length ? (Math.min(...rls) === Math.max(...rls) ? `推薦 Lv ${rls[0]}` : `推薦 Lv ${Math.min(...rls)}~${Math.max(...rls)}`) : '';
  wmSheet(`<div class="wm-sheet-title">${shopEsc(d.name)} <small>${dLv}</small>${here ? '<span class="wm-tag">你在這裡</span>' : ''}</div>
    <div class="wm-floors">${d.floors.map(f => {
      const m = wmMapOf(f.id);
      const nm = m ? m.name.replace(d.name, '').trim() || m.name : f.id;
      return `<button class="wm-floor${f.id === state.mapId ? ' here' : ''}" data-act="floor" data-id="${f.id}"><span>${shopEsc(nm)}</span><small>${mapRecLvById(f.id) ? '推薦 Lv ' + mapRecLvById(f.id) : ''}</small></button>`;
    }).join('')}</div>`);
  wmRefresh();
}
/* 怎麼到 id（D1b）：走路、先走到港口坐船、先用傳送 NPC。
   segs 給地圖畫線：走路藍色虛線、坐船另一種顏色（ferry: true）；confirm 是確認後要做的事。 */
function wmPlan(id) {
  const cur = state.mapId;
  const nm = x => (wmMapOf(x) || {}).name || x;
  if (id === cur) return { kind: 'here', summary: '你在這裡', segs: [] };
  const path = worldPath(cur, id);
  if (path) return { kind: 'walk', summary: `沿傳送點過圖 ${path.length - 1} 次`, segs: [path],
    confirm: { act: 'go', id, label: '🧭 出發' } };
  const fh = ferryHint(cur, id);
  if (fh) {
    const p1 = worldPath(cur, fh.port), p2 = worldPath(fh.land, id);
    const atPort = fh.port === cur;
    return {
      kind: 'ferry', summary: `${atPort ? '在這裡' : `先到「${nm(fh.port)}」，`}搭${fh.via}到「${nm(fh.land)}」${fh.land === id ? '' : '，再走過去'}`,
      segs: [p1, { ids: [fh.port, fh.land], ferry: true }, p2],
      confirm: { act: 'go', id, label: atPort ? `⛵ 坐船到 ${nm(fh.land)}${fh.land === id ? '' : '，再走過去'}` : `🧭 出發（到 ${nm(fh.port)} 會自己搭船）` },   // 一路走到底（engine startSail）
    };
  }
  const nt = npcTownHint(cur, id);
  if (nt) {
    const inTown = (wmMapOf(cur) || {}).town;
    const home = inTown ? cur : nearestTownId(cur);
    const sail = worldPath(nt, id) ? null : ferryHint(nt, id);   // 傳過去之後還要搭船
    const after = nt === id ? '' : !sail ? '，再走過去'
      : `，${sail.port === nt ? '' : `走到「${nm(sail.port)}」，`}搭${sail.via}到「${nm(sail.land)}」${sail.land === id ? '' : '，再走過去'}`;
    return {
      kind: 'npc', summary: `先用城鎮的傳送 NPC 到「${nm(nt)}」${after}`,
      segs: [inTown ? null : worldPath(cur, home)].concat(sail
        ? [worldPath(nt, sail.port), { ids: [sail.port, sail.land], ferry: true }, worldPath(sail.land, id)] : [worldPath(nt, id)]),
      confirm: warpGoConfirm(nt, id, inTown ? null : home),
    };
  }
  return { kind: 'none', summary: '走不到', segs: [] };
}
/* H3：要靠傳送 NPC 的路線也一鍵出發（engine travelViaWarp）；等級或錢不夠時按鈕停用並寫原因 */
function warpGoConfirm(townId, dest, home) {
  const t = WORLD.towns.find(x => x.id === townId) || {};
  const cost = typeof npcWarpCost === 'function' ? npcWarpCost(townId) : 0;
  const why = partyTopLevel() < warpReqLv(t.lv) ? `${t.name}要 Lv${warpReqLv(t.lv)} 才開放`
    : (state.gold || 0) < cost ? `鋅幣不足（傳送要 ${cost.toLocaleString()}z）` : '';
  const via = home ? `先回 ${(wmMapOf(home) || {}).name || home}，` : '';
  return { act: 'warpgo', id: dest, town: townId, why,
    label: why ? `⚠️ ${why}` : `🧭 出發（${via}傳送${cost ? ' ' + cost.toLocaleString() + 'z' : '免費'}）` };
}
function wmSelect(id) {
  const m = wmMapOf(id);
  if (!m) return;
  WM.sel = id;
  WM.route = null;
  const dun = WM.r.dungeons.find(x => x.floors.some(f => f.id === id));
  if (dun) WM.dun = dun;
  const inTile = dun ? [] : wmTileDungeons(id);
  WM.hint = inTile;
  const mons = m.monsters.slice(0, 6).map(o => MONSTERS[o.id]).filter(Boolean)
    .map(md => `${shopEsc(md.name)} <small>Lv${md.level}</small>`).join('、');
  const boss = (MVP_MAP_DATA[id] || []).map(b => MONSTERS[b]).filter(Boolean).map(b => shopEsc(b.name)).join('、');
  const plan = wmPlan(id);
  const can = plan.kind !== 'here' && plan.kind !== 'none';
  wmSheet(`${dun ? '<button class="wm-back" data-act="back">← 樓層</button>' : ''}
    <div class="wm-sheet-title">${shopEsc(m.name)} <small>${m.town ? '城鎮' : mapLvText(m)}${inTile.length ? '（含地城）' : ''}</small></div>
    ${inTile.length ? `<div class="wm-row"><span>地城</span><span>${inTile.map(d =>
      `<button class="wm-dun-link" data-act="dun" data-i="${WM.r.dungeons.indexOf(d)}">${shopEsc(d.name)} ›</button>`).join(' ')}</span></div>` : ''}
    ${m.town ? '' : `<div class="wm-row"><span>怪物</span><span>${mons || '沒有怪物'}</span></div>`}
    ${boss ? `<div class="wm-row"><span>首領</span><span>${boss}</span></div>` : ''}
    <div class="wm-row"><span>路線</span><span>${shopEsc(plan.summary)}</span></div>
    <button class="btn-small wm-go" data-act="route" data-id="${id}" ${can ? '' : 'disabled'}>🗺️ 查看路線</button>`);
  wmRefresh();
}
// 第二步：地圖縮放到整條路線（畫線，不列每一站），玩家確認才出發
function wmShowRoute(id) {
  const plan = wmPlan(id);
  if (!plan.confirm) return;
  WM.sel = id;
  WM.route = plan.segs;
  const c = plan.confirm;
  wmSheet(`<button class="wm-back" data-act="backsel" data-id="${id}">← 返回</button>
    <div class="wm-sheet-title">前往 ${shopEsc((wmMapOf(id) || {}).name || id)} <small>${shopEsc(plan.summary)}</small></div>
    ${plan.segs.some(sg => sg && sg.ferry) ? '<div class="wm-legend"><i class="walk"></i>走路　<i class="ferry"></i>坐船</div>' : ''}
    ${partyFollowHtml()}
    <button class="btn-small wm-go" data-act="${c.act}" data-id="${c.id || ''}" data-town="${c.town || ''}" ${c.why ? 'disabled' : ''}>${shopEsc(c.label)}</button>`);
  wmRefresh();
  wmFitPoints([state.mapId, ...plan.segs.flatMap(sg => (sg && sg.ids) || sg || [])].map(wmPos).filter(Boolean));
}
// 縮放到這些點都看得到（底部資訊卡蓋住的部分不算）
function wmFitPoints(pts) {
  if (!pts.length) return;
  const r = WM.view.getBoundingClientRect();
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const bw = Math.max(80, Math.max(...xs) - Math.min(...xs)), bh = Math.max(80, Math.max(...ys) - Math.min(...ys));
  const usableH = r.height * 0.45;
  WM.s = Math.max(WM.min, Math.min(WM_MAX, (r.width - 60) / bw, usableH / bh));
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  WM.tx = r.width / 2 - cx * WM.s;
  WM.ty = usableH / 2 + 10 - cy * WM.s;
  wmApply();
}
function wmSheet(html) {
  const sh = WM.el.querySelector('.wm-sheet');
  sh.innerHTML = html;
  sh.classList.toggle('hidden', !html);
}
function wmRefresh() {
  const hereKey = worldMapRegion(state.mapId);
  const hereR = WORLD.regions.find(r => r.key === hereKey);
  WM.el.querySelector('.wm-here').textContent = '📍 ' + ((wmMapOf(state.mapId) || {}).name || state.mapId)
    + (!hereR ? '（不在世界地圖上）' : hereR !== WM.r ? `（在${hereR.name}）` : '');
  // 查看路線時畫完整路線（坐船前後兩段）；只是選取時畫走路的那段
  const segs = WM.route || [WM.sel ? worldPath(state.mapId, WM.sel) : null];
  const segIds = sg => (sg && sg.ids) || sg || [];
  const onRoute = new Set(segs.flatMap(segIds));
  WM.el.querySelectorAll('.wm-tile').forEach(t => {
    const id = t.dataset.id;
    t.classList.toggle('here', id === state.mapId);
    t.classList.toggle('sel', id === WM.sel);
    t.classList.toggle('route', onRoute.has(id) && id !== WM.sel && id !== state.mapId);
  });
  WM.el.querySelectorAll('.wm-dun').forEach(d => {
    const o = WM.r.dungeons[+d.dataset.i];
    d.classList.toggle('sel', WM.dun === o || (WM.hint || []).includes(o));
  });
  WM.el.querySelector('.wm-route').innerHTML = segs.map(seg => {
    const pts = segIds(seg).map(wmPos).filter(Boolean);
    const color = seg && seg.ferry ? '#ffb347' : '#6fc8ff';     // 坐船橘色、走路藍色
    return pts.length > 1
      ? `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="4" stroke-dasharray="10 8" stroke-linecap="round"/>`
      : '';
  }).join('');
  const me = WM.el.querySelector('.wm-me');
  const p = wmPos(state.mapId);
  me.style.display = p ? '' : 'none';
  if (p) { me.style.left = p[0] + 'px'; me.style.top = p[1] + 'px'; }
}
function worldGo(id) {
  closeWorldMap();
  if (typeof startTravel === 'function') startTravel(id);
  else selectMap(id);
}

// 有隊友在同一張圖時才出現的「隊友一起移動」勾選（預設開）
function partyFollowHtml() {
  const here = (state.allies || []).filter(a => a && allyOnThisMap(a));
  if (!here.length) return '';
  return `<label class="wm-party-follow"><input type="checkbox" ${state.partyFollow !== false ? 'checked' : ''}
    onchange="state.partyFollow = this.checked; saveGame();"> 隊友一起移動（${here.map(a => shopEsc(a._allyName)).join('、')}）</label>`;
}
function doWarpPortal(id) {
  if (!warpPortalTo(id)) return;
  if (warpWaiting()) showToast('✨ 準備施放傳送之陣…');
  renderMapTab();   // 詠唱中；換圖在詠唱完成時（engine warp_portal）
}
function doFerry(id) {
  if (!takeFerry(id)) return;
  renderMapBackground();
  playMapMusic();
  renderAll();
}

/* 傳送 NPC（D1b）：城鎮才有；全部城鎮都列出，未開放的看得到不能選 */
/* 傳送 NPC 視窗：「傳送」（城鎮才有）與「坐船」（這裡有船才有）兩個分頁 */
function openTownWarp(tab) {
  const town = (currentMap() || {}).town;
  const ferries = ferriesFrom(state.mapId);
  const portal = !!skillLv('al_warp');
  const tabs = [town && ['warp', '🌀 傳送'], town && typeof SPECIAL_WARPS !== 'undefined' && ['special', '🗝️ 特殊地區'], ferries.length && ['ferry', '⛵ 坐船']].filter(Boolean);
  if (tab === 'portal' && portal) tabs.length = 0;   // 傳送之陣是自己的技能，獨立一個視窗，不跟傳送 NPC 混在一起
  else if (!tabs.some(t => t[0] === tab)) tab = tabs.length ? tabs[0][0] : 'warp';
  const lv = partyTopLevel();
  const head = tabs.length > 1
    ? `<div class="wm-tabs">${tabs.map(([k, label]) => `<button class="wm-tab${k === tab ? ' on' : ''}" onclick="openTownWarp('${k}')">${label}</button>`).join('')}</div>`
    : '';
  let body;
  if (tab === 'warp') {
    // 依開放等級排（同等級維持原順序，主城 Lv1 在最前面）
    const rows = WORLD.towns.filter(t => t.id !== state.mapId).sort((a, b) => a.lv - b.lv).map(t => {
      const lock = lv < warpReqLv(t.lv);
      return `<button class="wm-floor${lock ? ' locked' : ''}" ${lock ? 'disabled' : ''} onclick="doTownWarp('${t.id}')">
        <span>${t.id === HUB_TOWN ? '🏰 ' : ''}${shopEsc(t.name)}</span><small>${lock ? `Lv${warpReqLv(t.lv)} 開放` : npcWarpCost(t.id) ? npcWarpCost(t.id).toLocaleString() + 'z' : '免費'}</small></button>`;
    }).join('');
    body = `<div class="wm-sheet-title">🌀 傳送 NPC <small>隊伍最高 Lv${lv}・持有 ${(state.gold || 0).toLocaleString()}z</small></div>
      <div class="ab-info-text">${npcWarpIsNoviceFree() ? '還沒一轉的新手全部免費。' : '冒險者主城免費，其他城鎮照右邊價格，一次收費。'}</div>
      ${partyFollowHtml()}
      <div class="wm-floors">${rows}</div>`;
  } else if (tab === 'special') {
    // 高等練功地點：直接傳（使用者 2026-11-24、2026-12-26）
    const rows = SPECIAL_WARPS.filter(s => MAPS.some(m => m.id === s.id) && s.id !== state.mapId).map(s => {
      const lock = lv < warpReqLv(s.lv);
      const cost = npcWarpIsNoviceFree() ? 0 : SPECIAL_WARP_COST;
      const name = (MAPS.find(m => m.id === s.id) || {}).name || s.id;
      return `<button class="wm-floor${lock ? ' locked' : ''}" onclick="openSpecialPreview('${s.id}')">
        <span>${shopEsc(name)}</span><small>${lock ? `Lv${warpReqLv(s.lv)} 開放` : cost ? cost.toLocaleString() + 'z' : '免費'}</small></button>`;
    }).join('');
    body = `<div class="wm-sheet-title">🗝️ 特殊地區 <small>隊伍最高 Lv${lv}・持有 ${(state.gold || 0).toLocaleString()}z</small></div>
      <div class="ab-info-text">高等練功地點，從這裡直接傳過去；有些也能自己走進去。點地圖先看有哪些怪物，再決定要不要傳送。一次 ${SPECIAL_WARP_COST.toLocaleString()}z，在裡面倒下會回附近的城鎮。</div>
      ${partyFollowHtml()}
      <div class="wm-floors">${rows}</div>`;
  } else if (tab === 'portal') {
    const memos = state.warpMemos || [];
    const rows = memos.filter(id => id !== state.mapId).map(id => `<button class="wm-floor" onclick="closeTownWarp(); doWarpPortal('${id}')">
      <span>${shopEsc((MAPS.find(m => m.id === id) || {}).name || id)}</span><small>${id}</small></button>`).join('');
    body = `<div class="wm-sheet-title">✨ 傳送之陣 <small>記錄點 ${memos.length}/${warpMemoMax()}・藍色魔力礦石 ${getItemQty('blue_gemstone')} 個</small></div>
      <div class="ab-info-text">只能傳到記錄過的地圖（地圖分頁「📌 記錄此地」）。消耗藍色魔力礦石×1，詠唱 1 秒。</div>
      ${partyFollowHtml()}
      <div class="wm-floors">${rows || '<div class="ab-info-text">還沒有其他記錄點。</div>'}</div>`;
  } else {
    const rows = ferries.map(f => `<button class="wm-floor" onclick="closeTownWarp(); doFerry('${f.to}')">
      <span>${shopEsc((MAPS.find(m => m.id === f.to) || {}).name || f.to)}</span><small>${shopEsc(f.via)}</small></button>`).join('');
    body = `<div class="wm-sheet-title">⛵ 坐船</div><div class="wm-floors">${rows}</div>`;
  }
  showTownWarpModal(head + body);
}
/* 特殊地區預覽：不在世界地圖上，傳過去前先看怪物（使用者 2026-12-26）。等級不夠也能看，只是不能傳 */
function openSpecialPreview(id) {
  const s = SPECIAL_WARPS.find(x => x.id === id), m = MAPS.find(x => x.id === id);
  if (!s || !m) return;
  const cost = npcWarpIsNoviceFree() ? 0 : SPECIAL_WARP_COST;
  const why = partyTopLevel() < warpReqLv(s.lv) ? `隊伍最高等級要 Lv${warpReqLv(s.lv)} 才開放`
    : (state.gold || 0) < cost ? `鋅幣不足（傳送要 ${cost.toLocaleString()}z）` : '';
  showTownWarpModal(`<button class="wm-back" onclick="openTownWarp('special')">← 返回</button>
    <div class="wm-sheet-title">🗝️ ${shopEsc(m.name)} <small>${mapLvText(m)}</small></div>
    <div class="map-preview-body">${renderMapMonsterChips(m, true)}</div>
    ${partyFollowHtml()}
    <button class="btn-small wm-go" ${why ? 'disabled' : ''} onclick="doSpecialWarp('${id}')">${why ? `⚠️ ${why}` : `🌀 傳送過去（${cost ? cost.toLocaleString() + 'z' : '免費'}）`}</button>`);
}
function showTownWarpModal(html) {
  let el = document.getElementById('town-warp-modal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'town-warp-modal';
    el.className = 'wm-modal hidden';
    el.innerHTML = '<div class="wm-modal-box"><button class="wm-btn wm-modal-x" onclick="closeTownWarp()">✕</button><div class="wm-modal-body"></div></div>';
    el.addEventListener('click', e => { if (e.target === el) closeTownWarp(); });
    document.body.appendChild(el);
  }
  el.querySelector('.wm-modal-body').innerHTML = html;
  el.classList.remove('hidden');
}
function closeTownWarp() { const el = document.getElementById('town-warp-modal'); if (el) el.classList.add('hidden'); }
function doSpecialWarp(id) {
  const why = specialWarp(id);
  if (why) { showToast(why); return; }
  closeTownWarp();
  renderAll();
}
function doTownWarp(id) {
  const why = npcWarp(id);
  if (why) { showToast(why); return; }
  closeTownWarp();
  renderMapBackground();
  playMapMusic();
  renderAll();
}

/* ---------------- 離線掛機結算彈窗 ---------------- */
function formatDuration(ms) {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `${h} 小時 ${m} 分鐘`;
  return `${m} 分鐘`;
}

/* 離線掉落改成重點條列（使用者 2026-12-10：一大串道具根本不會看）。
   卡片全列；裝備列前幾件；其他只寫幾種、幾個，加上最值錢的三樣。完整清單收在「全部掉落」裡，要看再點開。 */
const OFFLINE_SPOIL_EQUIP_SHOW = 5;
function offlineSpoilsHtml(items, more) {
  const spoils = sortSpoilsByValue(items).filter(r => ITEMS[r.item]);
  if (!spoils.length) return '<div class="offline-item-empty">（沒有掉落物）</div>';
  const nm = r => `${shopEsc(ITEMS[r.item].name)}${r.qty > 1 ? ' ×' + r.qty : ''}`;
  const cards = spoils.filter(r => spoilsRank(r.item) === 0);
  const equips = spoils.filter(r => spoilsRank(r.item) === 1);
  const rest = spoils.filter(r => spoilsRank(r.item) >= 2);
  const lines = [];
  if (cards.length) lines.push(`<li class="spoil-card">🃏 卡片：${cards.map(nm).join('、')}</li>`);
  if (equips.length) {
    const left = equips.length - OFFLINE_SPOIL_EQUIP_SHOW;
    lines.push(`<li>⚔️ 裝備：${equips.slice(0, OFFLINE_SPOIL_EQUIP_SHOW).map(nm).join('、')}${left > 0 ? `　等 ${equips.length} 種` : ''}</li>`);
  }
  if (rest.length || more) {
    const qty = rest.reduce((t, r) => t + (r.qty || 0), 0);
    const top = rest.slice(0, 3).map(nm).join('、');
    lines.push(`<li>📦 其他道具 ${rest.length + (more || 0)} 種${qty ? `、共 ${qty.toLocaleString()} 個` : ''}${top ? `（最值錢：${top}）` : ''}</li>`);
  }
  const all = spoils.map(r => `<span class="offline-item">${ITEMS[r.item].icon} ${shopEsc(ITEMS[r.item].name)} x${r.qty}</span>`).join('')
    + (more ? `<span class="offline-item">…還有 ${more} 種</span>` : '');
  return `<ul class="offline-spoils">${lines.join('')}</ul>
    <details class="offline-spoils-all"><summary>全部掉落（${spoils.length + (more || 0)} 種）</summary><div class="offline-items">${all}</div></details>`;
}
// 離線期間被搶走的城（js/gvg.js 記在 off.castleLost）
function offlineCastleLostHtml(list, cls) {
  return (list || []).map(x => `<p class="${cls} yield-warn">🏰 ${shopEsc(x.castle)}被 ${shopEsc(x.by)}搶走了（${formatStamp(x.at)}）。到主城找攻城戰管理員可以再打回來。</p>`).join('');
}
/* 整段離開時間的經驗：隊友先幫忙領的＋這次結算的，跟場數、掉落同一段時間（使用者 2026-12-20：經驗對不上） */
function offlineExpTotal(off) {
  const p = off.expPrepaid || {};
  const base = off.expGained || 0, job = off.jobExpGained || 0, pb = p.base || 0, pj = p.job || 0;
  const n = x => Math.round(x).toLocaleString();
  const jobLine = off.jobMaxed && !(job + pj > 0) ? '已滿級' : `+${n(job + pj)}`;
  const note = pb > 0 || pj > 0
    ? `經驗包含隊友先幫你領的 ${n(pb)}（職業 ${n(pj)}），這次結算 ${n(base)}（職業 ${n(job)}）。` : '';
  return { base: `+${n(base + pb)}`, job: jobLine, note, lv: (off.baseLevelUps || 0) + (p.lv || 0), jlv: (off.jobLevelUps || 0) + (p.jlv || 0) };
}
function showOfflineModal(off) {
  if (off.safeTown) {
    document.getElementById('offline-modal-body').innerHTML = `
      <p class="offline-duration">離開了 <strong>${formatDuration(off.elapsedMs)}</strong>。${off.bossOnly ? '這張圖只有首領，離線不會自己打，沒有任何收穫——想掛機記得換到有一般魔物的地圖。' : '你的角色待在城鎮裡安穩地休息，沒有遭遇戰鬥，也沒有任何收穫——想練功記得前往原野喔！'}</p>
      ${offlineCastleLostHtml(off.castleLost, 'offline-duration')}`;
    document.getElementById('offline-modal').classList.remove('hidden');
    return;
  }
  // 貴重的排前面（#135）：掛一整晚有上百種掉落，卡片不該被藥草擠到最下面
  const itemsHtml = offlineSpoilsHtml(off.itemsGained);

  const exp = offlineExpTotal(off);
  const levelUpHtml = (exp.lv > 0 || exp.jlv > 0)
    ? `<div class="offline-levelup">🎉 基礎等級 +${exp.lv}　職業等級 +${exp.jlv}</div>`
    : '';
  const prepaidHtml = exp.note ? `<p class="offline-duration">${exp.note}</p>` : '';
  // 隊友有出力的話寫出來——#135 之前隊友的傷害根本沒算進離線收益
  const partyHtml = off.allyCount
    ? `<p class="offline-duration">🤝 ${off.allyCount} 位隊友一起參戰。</p>` : '';
  // 結算依據（使用者 2026-11-05）：照線上實測，或實測未滿 1 分鐘的 ×0.1
  const rateHtml = off.rateFromLive === false
    ? '<p class="offline-duration yield-warn">這張圖的線上實測未滿 1 分鐘，這次結算 ×0.1。先在線上打滿 1 分鐘再離開，就會照實際表現結算。</p>'
    : (off.rateFromLive ? '<p class="offline-duration">依這張圖最近的線上實際打怪表現結算。</p>' : '');
  // 頭目那份單獨寫一行（#137）：這是玩家最想知道的一件事
  // 藥水消耗與倒地（使用者 2026-11-05）
  const downHtml = off.downed
    ? `<p class="offline-duration yield-warn">💀 打了 ${formatDuration((off.survSec || 0) * 1000)}後紅水用完又買不起，倒地；收益只算到這裡，全隊已回 ${shopEsc((currentMap() || {}).name || '城鎮')}。</p>` : '';
  const potionHtml = (off.potionUse || []).length
    ? `<div class="offline-duration">🧪 用掉${off.potionSpent ? `，共花 ${off.potionSpent.toLocaleString()}z` : ''}：<div class="offline-use">${off.potionUse.slice().sort((a, b) => (b.cost || 0) - (a.cost || 0)).map(u =>
        `<span>${shopEsc(u.name)} ×${u.used.toLocaleString()}${u.bought ? `<small class="dim" style="white-space:nowrap">（買 ${u.bought.toLocaleString()}）</small>` : ''}</span><span>${u.cost ? `${u.cost.toLocaleString()}z` : '沒花錢'}</span>`).join('')}</div></div>` : '';
  const candyHtml = (off.candyUse || []).length
    ? `<p class="offline-duration">🍬 吃掉：${off.candyUse.map(u => `${shopEsc(u.name)} ×${u.used}`).join('、')}</p>` : '';
  const bossHtml = (off.bossList || []).length
    ? `<p class="offline-duration">👑 擊敗頭目：${off.bossList.map(b => `${b.name} ×${b.kills}`).join('、')}</p>` : '';

  document.getElementById('offline-modal-body').innerHTML = `
    <p class="offline-duration">離開了 <strong>${formatDuration(off.elapsedMs)}</strong>，你的角色在原地持續戰鬥了 ${off.kills} 場戰鬥：</p>
    ${offlineCastleLostHtml(off.castleLost, 'offline-duration')}
    ${rateHtml}
    ${downHtml}
    ${potionHtml}
    ${candyHtml}
    ${partyHtml}
    ${bossHtml}
    ${levelUpHtml}
    <div class="offline-stats-grid">
      <div>經驗值 ${exp.base}</div>
      <div>職業經驗 ${exp.job}</div>
      <div>鋅幣 +${(off.goldGained || 0).toLocaleString()}${off.autoSoldGold > 0 ? `（自動販賣 ${off.autoSoldGold.toLocaleString()}）` : ''}</div>
    </div>
    ${prepaidHtml}
    ${(off.enchDrops || []).length ? `<details class="offline-spoils-all"><summary>💠 帶附魔的裝備 ${off.enchDrops.length} 件</summary><div class="offline-items">${off.enchDrops.map(n => `<span class="offline-item">${shopEsc(n)}</span>`).join('')}</div></details>` : ''}
    <div class="offline-spoils-box">${itemsHtml}</div>`;
  document.getElementById('offline-modal').classList.remove('hidden');
}

function closeOfflineModal() {
  document.getElementById('offline-modal').classList.add('hidden');
}

/* ---------------- 掛機收益：切分頁即離線（#135）----------------

   使用者回報：掛單隻時切走再回來畫面會爆衝，組隊時反而完全沒有收益。
   成因是背景分頁的計時器被瀏覽器降頻，而 gameTick 的兩半對降頻反應不同
   （玩家的攻擊會補、慢心跳裡的隊友一次都不補，詳見 engine.js 的 stopLoop）。

   解法是承認「分頁切走就是離線」：隱藏時停掉主迴圈並蓋上時間戳，
   回來時交給 computeOfflineProgress() 結算再重啟。這樣：
     · 不會爆衝——回來時累積器是歸零的（結算尾端會重設）
     · 組隊算得到——離線結算現在會把隊友的傷害一起抽樣
     · 那段時間不會兩頭落空（以前降頻的 tick 還在存檔，把 lastActiveAt 一直往前推，
       等於既沒真的打也不算離線）
------------------------------------------------- */
function showOfflineReport() {
  // 預設顯示：舊存檔沒有這個欄位時維持原本的行為
  return !(state && state.showOfflineModal === false);
}
function setShowOfflineModal(on) {
  if (!state) return;
  state.showOfflineModal = !!on;
  saveGame();
}
/* 結算結果的統一出口：不管是開遊戲讀檔還是切分頁回來，都走這裡。
   紀錄一律留（見 engine.js 的 pushOfflineLog 說明），彈窗才看勾選。 */
const OFFLINE_MODAL_MIN_MS = 3 * 60 * 1000;
const IDLE_SETTLE_MIN_MS = 5000;   // 切分頁：超過 5 秒就結算，收益不蒸發
function deliverOfflineResult(off) {
  if (!off) return;
  if (typeof takeExpPrepaidNote === 'function') {
    const n = takeExpPrepaidNote();
    if (n) off.expPrepaid = n;
  }
  /* 收益已經在 computeOfflineProgress() 裡發出去了，這裡只決定「要不要留痕跡」。
     太短的（快速切一下分頁）不記也不彈：不然頻繁切換的人三筆紀錄全是
     「離開 0 分鐘」，那顆按鈕就變成裝飾品，剛好跟使用者要的相反。 */
  if (off.elapsedMs < OFFLINE_MIN_MS && !off.expPrepaid) { saveGame(); return; }
  // 攻城反攻先補算到現在，離線期間被搶走的城才寫得進這次收益（使用者 2026-12-10）
  if (typeof gvgTakeOfflineLosses === 'function') { const lost = gvgTakeOfflineLosses(); if (lost.length) off.castleLost = lost; }
  pushOfflineLog(off);
  /* 不到 3 分鐘只記紀錄、收益照給，不彈窗（使用者 2026-11-05：切出去一下就跳太冗）；倒地停止的照跳 */
  if (off.elapsedMs < OFFLINE_MODAL_MIN_MS && !off.downed) _idleReportUnseen = true;
  else if (showOfflineReport()) showOfflineModal(off);
  else {
    _idleReportUnseen = true;
    showToast(`📈 掛機收益已記錄：經驗 ${offlineExpTotal(off).base}`);
  }
  refreshIdleReportBtn();
  if (idleReportOpen) renderIdleReport();
  saveGame();
}

let _idleReportUnseen = false;
let idleReportOpen = false;

function toggleIdleReport() {
  idleReportOpen = !idleReportOpen;
  const el = document.getElementById('idle-report-panel');
  if (el) el.classList.toggle('hidden', !idleReportOpen);
  if (idleReportOpen) {
    // 兩個浮動面板釘在同一個位置，同時開會疊在一起
    if (typeof allyPanelOpen !== 'undefined' && allyPanelOpen) toggleAllyPanel();
    _idleReportUnseen = false;
    const cb = document.getElementById('opt-offline-modal');
    if (cb) cb.checked = showOfflineReport();
    renderIdleReport();
  }
  refreshIdleReportBtn();
}
function refreshIdleReportBtn() {
  const on = _idleReportUnseen && !idleReportOpen;
  const btn = document.getElementById('btn-idle-report');
  if (btn) btn.classList.toggle('has-new', on);
  const menu = document.getElementById('btn-menu');
  if (menu) menu.classList.toggle('has-new', on);
}
function formatStamp(ms) {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function renderIdleReport() {
  const el = document.getElementById('idle-report-body');
  if (!el) return;
  const list = (typeof offlineLogList === 'function' ? offlineLogList() : []) || [];
  if (!list.length) {
    el.innerHTML = bossReportHtml() + `<div class="idle-rec-empty">還沒有掛機紀錄。<br>切到別的分頁或關掉遊戲，回來就會結算一次。</div>`;
    return;
  }
  el.innerHTML = bossReportHtml() + list.map(r => {
    const lost = offlineCastleLostHtml(r.castleLost, 'idle-rec-lv');
    if (r.safeTown) {
      return `<div class="idle-rec">
        <div class="idle-rec-when">${formatStamp(r.at)}</div>
        <div class="idle-rec-head">離開 ${formatDuration(r.elapsedMs)}　${r.bossOnly ? '👑 待在只有首領的地圖' : '🏘️ 待在安全區'}</div>
        ${lost}
        <div class="idle-rec-grid"><div>沒有戰鬥收穫</div></div>
      </div>`;
    }
    const items = offlineSpoilsHtml(r.itemsGained, r.itemsMore);
    const exp = offlineExpTotal(r);
    const prepaid = exp.note ? `<div class="idle-rec-lv">${exp.note}</div>` : '';
    const lv = (exp.lv > 0 || exp.jlv > 0)
      ? `<div class="idle-rec-lv">🎉 等級 +${exp.lv}　職業 +${exp.jlv}</div>` : '';
    const party = r.allyCount ? `　🤝 ${r.allyCount} 位隊友` : '';
    const boss = (r.bossList || []).length
      ? `<div class="idle-rec-lv">👑 ${r.bossList.map(b => `${b.name} ×${b.kills}`).join('、')}</div>` : '';
    return `<div class="idle-rec">
      <div class="idle-rec-when">${formatStamp(r.at)}</div>
      <div class="idle-rec-head">離開 ${formatDuration(r.elapsedMs)}　${r.mapName || ''}${party}</div>
      <div class="idle-rec-grid">
        <div>擊殺 ${(r.kills || 0).toLocaleString()}</div>
        <div>鋅幣 +${(r.goldGained || 0).toLocaleString()}</div>
        <div>經驗 ${exp.base}</div>
        <div>職業 ${exp.job}</div>
      </div>
      ${lost}
      ${boss}
      ${prepaid}
      ${lv}
      <div class="idle-rec-items">${items}</div>
    </div>`;
  }).join('');
}

/* 分頁可見度。**只有真的在遊戲畫面裡才處理**：還在標題／創角畫面時
   state 是 null 或還沒進場，停迴圈與結算都沒有意義。 */
document.addEventListener('visibilitychange', () => {
  if (typeof tabSessionBlocked === 'function' && tabSessionBlocked()) return;
  if (!state || typeof stopLoop !== 'function') return;
  const inGame = document.getElementById('screen-game').classList.contains('active');
  if (!inGame) return;
  if (document.hidden) {
    if (!loopRunning()) return;   // 上一次切回來還沒接上（等雲端確認）或雲端暫停中：離線時間接著算
    saveGame();
    stopLoop();
    _hiddenAt = gameNow();
  } else if (!loopRunning()) {
    /* 雲端存檔（2026-11-09）：登入時先確認還是由這台同步，確認了才結算。
       不先問的話，另一台在玩的那段時間會被這台當成離線再領一次經驗（換裝置經驗暴增）。 */
    if (typeof cloudBeforeResume === 'function' && cloudBeforeResume(resumeFromHidden)) return;
    resumeFromHidden();
  }
});
let _hiddenAt = 0;   // 切走分頁的時間，只給寵物補餵用；不存檔，關掉遊戲就不算
function resumeFromHidden() {
  // 等雲端回應的期間可能又切走、或已經回到選角畫面：都不能把戰鬥接起來（使用者 2026-12-20）
  if (!state || loopRunning() || document.hidden || !gameScreenOn()) return;
  {
    let off = null;
    try { off = computeOfflineProgress(IDLE_SETTLE_MIN_MS); }
    catch (e) { console.error('切回分頁結算失敗', e); }
    /* 沒結算（離開不到 5 秒）時**也要把時間錨點推回現在**。
       結算那條路的尾端本來就會重設這些時間錨點，但 return null 那條不會——
       不重設的話 gameTick 會看到「距離上次攻擊 4.9 秒」，一口氣把那些刀補完，
       正是要修掉的爆衝畫面。 */
    if (!off) {
      state.lastAttackTime = gameNow();
      state.attackAccumulator = 0;
      (state.monsters || []).forEach(m => { m.lastAttackTime = gameNow(); });
      state._lastSlowTick = gameNow();
    }
    petFeedCatchUp(_hiddenAt);
    _hiddenAt = 0;
    startLoop();
    deliverOfflineResult(off);
    renderAll();
  }
}

window.addEventListener('focus', () => {
  if (!state || (typeof tabSessionBlocked === 'function' && tabSessionBlocked())) return;
  const screen = document.getElementById('screen-game');
  if (!screen || !screen.classList.contains('active')) return;
  if (typeof resyncPartyAllies === 'function') resyncPartyAllies();
  if (allyPanelOpen) renderAllyPanel();
});

let toastTimer = null;
/* 遊戲內彈窗，取代 alert／confirm／prompt（使用者 2026-12-08：原生對話框會卡住整個畫面和戰鬥迴圈）。
   回傳 Promise：uiConfirm → true/false；uiPrompt → 字串或 null；uiAlert → 關掉時完成。同時只開一個，其餘排隊。 */
let _uiDialogChain = Promise.resolve();
function uiDialog(o) {
  const run = () => new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'modal-overlay ui-dialog';
    const box = document.createElement('div');
    box.className = 'modal-box';
    if (o.title) { const h = document.createElement('h3'); h.className = 'modal-title'; h.textContent = o.title; box.appendChild(h); }
    const body = document.createElement('div');
    body.className = 'ui-dialog-msg';
    body.textContent = o.msg == null ? '' : String(o.msg);
    box.appendChild(body);
    let input = null;
    if (o.input != null) {
      input = document.createElement('input');
      input.type = 'text'; input.className = 'ui-dialog-input'; input.value = o.input;
      box.appendChild(input);
    }
    const alertOnly = o.cancel === null;
    const okVal = () => (input ? input.value : true);
    const noVal = alertOnly ? true : (input ? null : false);
    const btns = document.createElement('div');
    btns.className = 'modal-confirm ui-dialog-btns';
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(noVal); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(okVal()); }
    }
    function done(v) { document.removeEventListener('keydown', onKey, true); ov.remove(); resolve(v); }
    if (!alertOnly) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn-small ghost'; b.textContent = o.cancel || '取消';
      b.onclick = () => done(noVal);
      btns.appendChild(b);
    }
    const ok = document.createElement('button');
    ok.type = 'button'; ok.className = 'btn-small'; ok.textContent = o.ok || (alertOnly ? '我知道了' : '確定');
    ok.onclick = () => done(okVal());
    btns.appendChild(ok);
    box.appendChild(btns);
    ov.appendChild(box);
    ov.addEventListener('click', e => { if (e.target === ov) done(noVal); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(ov);
    (input || ok).focus();
    if (input) input.select();
  });
  const p = _uiDialogChain.then(run);
  _uiDialogChain = p.catch(() => {});
  return p;
}
function uiConfirm(msg, opts) { return uiDialog(Object.assign({ msg }, opts)).then(v => v === true); }
function uiAlert(msg) { return uiDialog({ msg, cancel: null }); }
function uiPrompt(msg, def) { return uiDialog({ msg, input: def == null ? '' : String(def) }); }
function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

function isJobUnlocked(jobId) {
  // 沿著 parent 鏈往回追，看是否是目前職業的祖先或本身
  let cur = state.jobId;
  while (cur) {
    if (cur === jobId) return true;
    cur = JOB_TREE[cur].parent;
  }
  return false;
}

/* ---------------- 裝備精煉 UI ----------------
   原本是 confirm() 彈窗，每敲一次 +1 就要被打斷一次，連續精煉很難用。
   改成畫在裝備分頁下方的常駐面板：材料自己選，按鈕可以一直按，結果直接寫在面板上。
------------------------------------------------- */
let _refineMatChoice = {};   // slotKey → 選定的材料 key（換裝備時會自動失效）
let _refineLog = [];         // 最近幾次的結果，畫在面板底下
let _refineLogFor = null;    // 這份紀錄是哪一件裝備的，換一件就清掉免得看混

function refineContext(slotKey) {
  const itemId = getEquipBaseItemId(slotKey);
  if (!itemId) return null;
  const item = ITEMS[itemId];
  const isArmor = item.type === 'armor' || item.type === 'shadow';   // 影子裝備照防具精煉
  const weaponLv = isArmor ? 0 : getRefineWeaponLv(item);
  const level = getRefinementLevel(slotKey);
  // 這件裝備「用得上」的材料（不管身上有沒有），讓玩家知道該去湊什麼
  const mats = Object.entries(REFINEMENT_MATERIALS)
    .filter(([, m]) => (isArmor ? m.usableArmor : m.usableWeaponLv.includes(weaponLv)) && !(m.minLevel && level < m.minLevel))
    .map(([key, m]) => {
      const invRow = state.inventory.find(r => r.item === m.id && !r.instanceId);
      return { key, mat: m, qty: invRow ? invRow.qty : 0 };
    });
  return {
    itemId, item, isArmor, weaponLv, level, mats,
    maxed: level >= REFINEMENT_MAX,
    cost: getRefinementCost(level),
    safe: getRefinementSafeLevel(weaponLv, isArmor),
    lvTag: isArmor ? '防具' : `Lv${weaponLv} 武器`
  };
}

// 選定的材料：玩家選過就用玩家選的（前提是還有庫存），否則挑第一個有庫存的
function currentRefineMat(slotKey, ctx) {
  const picked = _refineMatChoice[slotKey];
  const hit = ctx.mats.find(m => m.key === picked && m.qty > 0);
  if (hit) return hit;
  return ctx.mats.find(m => m.qty > 0) || null;
}

/* T28 RO 式精煉視窗（素材 images/ui/refine，由 scripts/gen_refine_ui.py 產生）。
   畫面固定 262×301，整塊依視窗寬縮放；座標都照原圖量。
   上排 4 格藍＝一般材料、粉＝鐵匠的祝福；中間放裝備；底下按鈕顯示費用。 */
const RF_W = 262, RF_H = 301, RF_FRAME_MS = 70;
const RF_STRIPS = ['wait', 'ready_a', 'ready_b', 'proc_a', 'proc_b', 'proc', 'success', 'fail'];
const RF_MAT_X = [10, 59, 108, 157];   // 上排藍格左上角 x（y 一律 38，照 ready 最後一格量）
const RF_BLESS_X = 206;
let _rf = { slot: null, phase: 'ready', bless: false, timer: null, reveal: false };
let _rfPreloaded = false;

function rfImg(name) { return 'images/ui/refine/' + name; }
function rfPreload() {
  if (_rfPreloaded) return;
  _rfPreloaded = true;
  RF_STRIPS.forEach(n => { const i = new Image(); i.src = rfImg(n + '.webp'); });
}
function rfScale() {
  const w = (window.innerWidth || 400) - 40;
  return Math.max(1, Math.min(1.5, w / RF_W));
}
function rfStop() { if (_rf.timer) { clearInterval(_rf.timer); _rf.timer = null; } }
function rfBlessInfo(ctx) {
  const need = ctx && !ctx.maxed ? getBlacksmithBlessNeed(ctx.level) : 0;
  const have = getItemQty('blacksmith_blessing');
  return { need, have, ok: need > 0 && have >= need, on: _rf.bless && need > 0 && have >= need };
}
// 播一段背景動畫；loop 時循環，否則停在最後一格後呼叫 done
function rfPlay(steps, loop, done) {
  rfStop();
  const bg = document.getElementById('rf-bg');
  if (!bg) return;
  const frames = [];
  steps.forEach(([strip, n]) => { for (let i = 0; i < n; i++) frames.push([strip, i]); });
  let k = 0;
  const show = () => {
    const [strip, i] = frames[k];
    bg.style.backgroundImage = `url(${rfImg(strip + '.webp')})`;
    bg.style.backgroundPosition = `${-i * RF_W}px 0`;
  };
  show();
  _rf.timer = setInterval(() => {
    k++;
    if (k >= frames.length) {
      if (loop) k = 0;
      else { rfStop(); if (done) done(); return; }
    }
    show();
  }, loop ? 160 : RF_FRAME_MS);
}

function showRefinePanel(slotKey) {
  // T27：精煉要找精煉師
  const refWhy = typeof townServiceBlockReason === 'function' ? townServiceBlockReason('refine') : null;
  if (refWhy) { offerGoRefine(slotKey, refWhy); return; }
  hideEquipTooltip();
  if (_rf.phase === 'proc') return;
  if (_rf.slot !== slotKey) { _rf.bless = false; _rf.phase = 'ready'; _rf.broken = null; _rf.riskOk = null; }
  _rf.slot = slotKey;
  if (_rf.phase !== 'success' && _rf.phase !== 'fail') _rf.phase = 'ready';
  rfPreload();
  renderRefineWin();
}
/* H2（使用者 2026-12-06）：不在精煉師旁邊時問要不要走過去；到了直接開精煉視窗（openTownNpc 的 refine 分支接手） */
let pendingRefineSlot = null;
function hubRefineNpc() { return typeof HUB_LAYOUT !== 'undefined' ? HUB_LAYOUT.npcs.find(n => n.role === 'refine') : null; }
function offerGoRefine(slotKey, why) {
  if (!hubRefineNpc() || typeof goToHubNpc !== 'function') { showToast('🔨 精煉：' + why); return; }
  const inHub = typeof isHubTown === 'function' && isHubTown(state.mapId);
  showInfoModal('🔨 精煉', [why, inHub ? '要走到精煉師旁邊嗎？到了直接打開精煉視窗。'
    : '要前往主城的精煉師嗎？會離開目前的地圖（在野外會先走回城，再免費傳到主城），到了直接打開精煉視窗。'],
    { label: '走過去', run: `goRefineNpc('${slotKey}')` });
}
function goRefineNpc(slotKey) {
  pendingRefineSlot = slotKey;
  if (!goToHubNpc(hubRefineNpc().id)) { pendingRefineSlot = null; showToast('🔨 現在沒辦法前往精煉師。'); }
}
function closeRefineWin() {
  if (_rf.phase === 'proc') return;
  rfStop();
  _rf.phase = 'ready'; _rf.shown = null; _rf.broken = null; _rf.riskOk = null;
  const el = document.getElementById('refine-win');
  if (el) el.remove();
  if (typeof renderEquipTab === 'function' && activeTab === 'equip') renderEquipTab();
}
function rfRisky(ctx, matKey, blessOn) {
  const rate = getRefinementSuccessRate(ctx.level, ctx.weaponLv, matKey) + (state.refineBonusPct || 0);
  return rate < 100 && rfBreakPct(ctx, matKey, blessOn) > 0;
}
function setRefineBless() {
  if (_rf.phase !== 'ready') return;
  const ctx = refineContext(_rf.slot);
  const b = rfBlessInfo(ctx);
  if (!b.need) { showToast(`🔨 鐵匠的祝福只能用在 +7～+13。`); return; }
  if (!_rf.bless && !b.ok) { showToast(`🔨 鐵匠的祝福不足：需要 ${b.need} 個（持有 ${b.have}）。`); return; }
  _rf.bless = !_rf.bless;
  renderRefineWin();
}
// 這次失敗會爆掉的機率（%）；有鐵匠的祝福就是 0
function rfBreakPct(ctx, matKey, blessOn) { return blessOn ? 0 : getRefinementBreakPct(ctx.level, ctx.safe, matKey); }
function rfPenaltyText(ctx, matKey, blessOn) {
  if (blessOn) return '失敗不爆裝、不降級';
  if (getRefinementFailPenalty(matKey) === 'minus1') return '失敗降 1 級，不爆裝';
  const p = rfBreakPct(ctx, matKey, false);
  return p >= 100 ? '失敗會爆裝' : p > 0 ? `失敗 ${p}% 爆裝，其餘降 3 級` : '失敗不降級';
}
/* 會爆裝時先問一次；同一件裝備在這次開視窗期間只問一次 */
function rfAskRisk(slotKey, run) {
  const ref = state.equip[slotKey];
  if (_rf.riskOk === ref) return false;
  const cards = getEquippedCards(slotKey).filter(id => CARDS[id]).map(id => CARDS[id].name);
  showInfoModal('💥 精煉可能爆裝', ['失敗時裝備會直接消失，拿不回來。',
    ...(cards.length ? [`插著的卡片也會一起消失：${cards.join('、')}`] : []),
    '+7～+13 可以放鐵匠的祝福，失敗不會爆裝也不降級。'],
    { label: '我知道，繼續精煉', run: `_rf.riskOk=state.equip['${slotKey}'];${run}` });
  return true;
}
function rfPickMat(key) {
  if (_rf.phase !== 'ready') return;
  _refineMatChoice[_rf.slot] = key;
  renderRefineWin();
}
function rfBackToReady() {
  if (_rf.phase === 'proc') return;
  if (_rf.broken) { closeRefineWin(); return; }
  _rf.phase = 'ready';
  renderRefineWin();
}

function renderRefineWin() {
  const slotKey = _rf.slot;
  const broken = _rf.broken;   // 剛爆掉的那件：裝備已經沒了，用爆掉前的資料畫結果
  const ctx = broken || refineContext(slotKey);
  let win = document.getElementById('refine-win');
  if (!ctx) { if (win) win.remove(); rfStop(); return; }
  const logKey = slotKey + ':' + ctx.itemId;
  if (_refineLogFor !== logKey) { _refineLog = []; _refineLogFor = logKey; }

  const sel = currentRefineMat(slotKey, ctx);
  const bless = rfBlessInfo(ctx);
  if (_rf.bless && !bless.ok) _rf.bless = false;
  const rate = ctx.maxed || !sel ? 0
    : Math.min(100, getRefinementSuccessRate(ctx.level, ctx.weaponLv, sel.key) + (state.refineBonusPct || 0));
  const canPay = state.gold >= ctx.cost;
  const canRefine = !broken && !ctx.maxed && !!sel && canPay;
  const ph = _rf.phase;
  const ready = ph === 'ready';
  const s = rfScale();
  const icon = (id, cls) => `<img class="${cls}" src="${itemImgSrc(id)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">`;

  // 上排材料格：只在待命畫面顯示
  let overlay = '';
  if (ready && !ctx.maxed) {
    overlay += ctx.mats.slice(0, 4).map((m, i) => {
      const on = sel && sel.key === m.key;
      return `<button class="rf-mat${m.qty > 0 ? '' : ' out'}" style="left:${RF_MAT_X[i]}px" title="${m.mat.name}（${m.mat.desc}）"
        ${m.qty > 0 ? `onclick="rfPickMat('${m.key}')"` : 'disabled'}>
        ${on ? `<img class="rf-sel" src="${rfImg('slot_select_blue0.png')}" alt="">` : ''}
        ${icon(m.mat.id, 'rf-mat-ic')}<span class="rf-qty">${m.qty}</span></button>`;
    }).join('');
    overlay += `<button class="rf-mat rf-bless${bless.need ? '' : ' out'}" style="left:${RF_BLESS_X}px"
      title="鐵匠的祝福（持有 ${bless.have}）：失敗不降級、不損壞" onclick="setRefineBless()">
      ${bless.on ? `<img class="rf-sel" src="${rfImg('slot_select_red.png')}" alt="">` : ''}
      ${icon('blacksmith_blessing', 'rf-mat-ic')}<span class="rf-qty">${bless.need ? '×' + bless.need : '—'}</span></button>`;
    if (sel) overlay += `<div class="rf-hex" style="left:69px">${icon(sel.mat.id, 'rf-hex-ic')}</div>`;
    if (bless.on) overlay += `<div class="rf-hex" style="left:149px" onclick="setRefineBless()">${icon('blacksmith_blessing', 'rf-hex-ic')}</div>`;
  }
  if (ph !== 'proc' && !broken) overlay += `<div class="rf-item">${icon(ctx.itemId, 'rf-item-ic')}</div>`;

  let btns = '';
  if (ready) {
    const st = canRefine ? 'normal' : 'disable';
    btns = `<button class="rf-btn rf-go" ${canRefine ? 'onclick="rfStart()"' : 'disabled'}
      style="background-image:url(${rfImg('bt_refining_' + st + '.png')})">
      <span class="rf-btn-t">${ctx.maxed ? '已達上限' : `精煉 ${rate}%`}</span>
      <span class="rf-cost${canPay ? '' : ' short'}">${ctx.cost.toLocaleString()}</span></button>`;
  } else if (ph === 'success' || ph === 'fail') {
    const k = ph;
    btns = `<button class="rf-btn rf-again" ${canRefine ? 'onclick="rfStart()"' : 'disabled'}
        style="background-image:url(${rfImg(`bt_refining_again_${k}_${canRefine ? 'normal' : 'disable'}.png`)})"><span class="rf-btn-t">再精煉一次</span></button>
      <button class="rf-btn rf-ret" onclick="rfBackToReady()"
        style="background-image:url(${rfImg(`bt_refining_return_${k}_normal.png`)})"><span class="rf-btn-t">返回</span></button>`;
  }

  // 可切換的裝備
  const chips = EQUIP_SLOTS_ALL.filter(k => getEquipBaseItemId(k)).map(k => {
    const iid = getEquipBaseItemId(k), lv = getRefinementLevel(k);
    return `<button class="btn-chip${k === slotKey ? ' active' : ''}" ${ph === 'proc' ? 'disabled' : ''} onclick="showRefinePanel('${k}')">${lv ? '+' + lv + ' ' : ''}${shopEsc(getEquipNameWithCards(iid, getEquippedCards(k)))}</button>`;
  }).join('');

  let hint = '';
  if (broken) hint = `💥 +${ctx.level} ${ctx.item.name} 爆掉了。`;
  else if (ctx.maxed) hint = `已達最大精煉 +${REFINEMENT_MAX}。`;
  else if (!sel) hint = `身上沒有可用的材料。${ctx.lvTag}要用：${ctx.mats.map(m => m.mat.name).join('、') || '（無）'}`;
  else if (!canPay) hint = `鋅幣不足，需要 ${ctx.cost.toLocaleString()} z。`;
  const penalty = sel ? rfPenaltyText(ctx, sel.key, bless.on) : '';

  const html = `<div class="rf-box">
      <div class="rf-head"><b>🔨 精煉</b><span><button class="btn-small" onclick="openRefineBatch()">批次強化</button> <button class="btn-small" onclick="closeRefineWin()">✕</button></span></div>
      <div class="rf-chips">${chips}</div>
      <div class="rf-stage-wrap" style="width:${RF_W * s}px;height:${RF_H * s}px">
        <div class="rf-stage" style="transform:scale(${s})">
          <div id="rf-bg" class="rf-bg"></div>
          <div class="rf-name">${ctx.level > 0 ? '+' + ctx.level + ' ' : ''}${shopEsc(getEquipNameWithCards(ctx.itemId, getEquippedCards(slotKey)))}</div>
          ${overlay}${btns}
        </div>
      </div>
      <div class="rf-info">
        <span>${broken || ctx.maxed ? `+${ctx.level}` : `+${ctx.level} → <b>+${ctx.level + 1}</b>`}</span>
        <span>${ctx.lvTag}・安全 +${ctx.safe}</span>
        ${sel && !broken ? `<span>${sel.mat.name}・成功率 ${rate}%</span><span${rate < 100 && rfBreakPct(ctx, sel.key, bless.on) ? ' class="rf-danger"' : ''}>${rate < 100 ? penalty : '必定成功'}</span>` : ''}
        <span>持有 ${state.gold.toLocaleString()} z</span>
        ${hint ? `<span class="refine-hint">${hint}</span>` : ''}
      </div>
      ${!broken && !ctx.maxed && ctx.mats.length ? `<div class="rf-bulk"><select id="refine-bulk-target" class="refine-bulk-select">
          ${Array.from({length: REFINEMENT_MAX - ctx.level}, (_, i) => ctx.level + i + 1).map(lv => `<option value="${lv}">強化到 +${lv}</option>`).join('')}
          <option value="break">強化到爆掉／材料用完</option>
        </select>
        <button class="btn-small" ${canRefine && ready ? '' : 'disabled'} onclick="doRefineBulk('${slotKey}')">一鍵強化</button></div>` : ''}
      ${_refineLog.length ? `<div class="refine-log">${_refineLog.map(l => `<div>${l}</div>`).join('')}</div>` : ''}
    </div>`;
  const bulkSel = document.getElementById('refine-bulk-target');
  const bulkVal = bulkSel ? bulkSel.value : null;
  if (!win) {
    win = document.createElement('div');
    win.id = 'refine-win';
    win.className = 'rf-overlay';
    win.onclick = e => { if (e.target === win) closeRefineWin(); };
    document.body.appendChild(win);
  }
  win.innerHTML = html;
  const nb = document.getElementById('refine-bulk-target');
  if (nb && bulkVal && [...nb.options].some(o => o.value === bulkVal)) nb.value = bulkVal;

  // ready 那 3 格是材料欄出現的過場：播一次停在最後一格（循環會抖）；同一種畫面重畫時直接停格
  if (ready) {
    if (!canRefine) { _rf.shown = 'wait'; rfPlay([['wait', 4]], true); }
    else {
      const strip = bless.on ? 'ready_a' : 'ready_b';
      if (_rf.shown === strip) rfHold(strip, 2);
      else { _rf.shown = strip; rfPlay([[strip, 3]], false, () => rfHold(strip, 2)); }
    }
  } else if (ph === 'success' || ph === 'fail') {
    _rf.shown = null;
    const n = ph === 'success' ? 17 : 20;
    if (_rf.reveal) { _rf.reveal = false; rfPlay([[ph, n]], false, () => rfHold(ph, n - 1)); }
    else rfHold(ph, n - 1);
  }
}
function rfHold(strip, i) {
  const bg = document.getElementById('rf-bg');
  if (!bg) return;
  bg.style.backgroundImage = `url(${rfImg(strip + '.webp')})`;
  bg.style.backgroundPosition = `${-i * RF_W}px 0`;
}

// 按下精煉：先結算（存檔照常），動畫播完才揭曉
function rfStart() {
  const slotKey = _rf.slot;
  const ctx = refineContext(slotKey);
  if (!ctx || ctx.maxed || _rf.phase === 'proc') return;
  const sel = currentRefineMat(slotKey, ctx);
  if (!sel || state.gold < ctx.cost) { renderRefineWin(); return; }
  const bless = rfBlessInfo(ctx);
  if (rfRisky(ctx, sel.key, bless.on) && rfAskRisk(slotKey, 'rfStart()')) return;
  const before = ctx.level, goldBefore = state.gold;
  const sfx = window.playEventSfx;
  window.playEventSfx = null;   // 成功音效等動畫揭曉再放
  let ok;
  try { ok = refineItem(slotKey, sel.key, bless.on); } finally { window.playEventSfx = sfx; }
  const after = getRefinementLevel(slotKey), broke = !getEquipBaseItemId(slotKey);
  if (state.gold === goldBefore) { renderRefineWin(); return; }   // 沒有真的精煉（材料／祝福不足等）
  _refineLog.unshift(`${ok ? '🔨 成功' : '💥 失敗'}　${ctx.item.name} +${before} → ${broke ? '爆掉了' : '+' + after}（${sel.mat.name}${bless.on ? '＋祝福' : ''}）`);
  _refineLog = _refineLog.slice(0, 8);
  if (typeof renderTopBar === 'function') renderTopBar();

  _rf.phase = 'proc';
  _rf.broken = broke ? ctx : null;
  const name = document.querySelector('#refine-win .rf-name');
  document.querySelectorAll('#refine-win .rf-mat, #refine-win .rf-hex, #refine-win .rf-item, #refine-win .rf-btn').forEach(e => e.remove());
  document.querySelectorAll('#refine-win .rf-chips button, #refine-win .rf-bulk button, #refine-win .rf-head button').forEach(b => { b.disabled = true; });
  if (name) name.textContent = `${before > 0 ? '+' + before + ' ' : ''}${getItemDisplayName(ctx.itemId)}`;
  const steps = bless.on ? [['proc_a', 9]] : [['proc_b', 9], ['proc', 5]];
  rfPlay(steps, false, () => {
    _rf.phase = ok ? 'success' : 'fail';
    _rf.reveal = true;
    if (ok && typeof playEventSfx === 'function') playEventSfx('refine');
    renderRefineWin();
  });
}

/* 一鍵強化（使用者 2026-08-22 指定）：下拉選目標 +N 或「到爆掉／材料用完」，
   每 1 秒精煉一次，成功時播音效。中途爆掉／沒材料／沒錢／達標就停。
   走非同步 setTimeout，畫面不會被連續精煉卡死。 */
let _refineBulkRunning = false;
function doRefineBulk(slotKey) {
  if (_refineBulkRunning) return;
  const selEl = document.getElementById('refine-bulk-target');
  const target = selEl ? selEl.value : 'break';
  // 途中會走到爆裝的等級就先問。勾了祝福的話，祝福用不了時會自己停，不會裸衝
  const first = refineContext(slotKey), wantBless = !!first && rfBlessInfo(first).on;
  if (first && !wantBless && (target === 'break' || parseInt(target, 10) > first.safe)
    && rfAskRisk(slotKey, `doRefineBulk('${slotKey}')`)) return;
  _refineBulkRunning = true;
  const step = () => {
    const ctx = refineContext(slotKey);
    if (!ctx) { _refineBulkRunning = false; return; }
    // 停止條件：已達指定目標／已爆（等級下降或歸零且低於原本）／已達上限
    const lv = getRefinementLevel(slotKey);
    if (target !== 'break' && lv >= parseInt(target, 10)) {
      logMsg(`🔨 一鍵強化完成：${ctx.item.name} +${lv}。`);
      _refineBulkRunning = false;
      showRefinePanel(slotKey); renderTopBar();
      return;
    }
    if (ctx.maxed) {
      logMsg(`🔨 ${ctx.item.name} 已達最大精煉 +${REFINEMENT_MAX}。`);
      _refineBulkRunning = false;
      showRefinePanel(slotKey); renderTopBar();
      return;
    }
    const sel = currentRefineMat(slotKey, ctx);
    if (!sel || state.gold < ctx.cost) {
      logMsg(`🔨 一鍵強化停止：${!sel ? '材料用完' : '鋅幣不足'}（目前 +${lv}）。`);
      _refineBulkRunning = false;
      showRefinePanel(slotKey); renderTopBar();
      return;
    }
    if (wantBless && !rfBlessInfo(ctx).on && rfRisky(ctx, sel.key, false)) {
      logMsg(`🔨 一鍵強化停止：+${lv} 沒有足夠的鐵匠的祝福可用。`);
      _refineBulkRunning = false;
      showRefinePanel(slotKey); renderTopBar();
      return;
    }
    const before = lv;
    const success = refineItem(slotKey, sel.key, rfBlessInfo(ctx).on);
    const broke = !getEquipBaseItemId(slotKey);
    const after = getRefinementLevel(slotKey);
    _refineLog.unshift(success
      ? `🔨 成功　${ctx.item.name} +${before} → +${after}（${sel.mat.name}）`
      : `💥 失敗　${ctx.item.name} +${before} → ${broke ? '爆掉了' : '+' + after}（${sel.mat.name}）`);
    _refineLog = _refineLog.slice(0, 8);
    if (success && typeof playEventSfx === 'function') playEventSfx('refine');
    if (broke) {
      _refineBulkRunning = false;
      if (document.getElementById('refine-win')) { _rf.broken = ctx; _rf.phase = 'fail'; _rf.reveal = true; renderRefineWin(); }
      renderTopBar();
      return;
    }
    showRefinePanel(slotKey);
    renderTopBar();
    setTimeout(step, 1000);   // 每 1 秒一次
  };
  step();
}

/* ---------------- 鐵匠鍛造 UI（#103）----------------

   使用者 2026-08-16：「鐵匠的鍛造頁面 新增在裝備分頁右邊 點開跳出不影響掛機的視窗」。

   以前鍛造是把 `#tab-inventory` 的內容整個換掉：入口埋在背包裡、開著就看不到背包，
   而且要按「← 返回」才回得去。改成跟倉庫同一套**非阻斷浮動視窗**——
   外層鋪滿畫面但 `pointer-events:none`，只有中間的 frame 收事件，
   所以打怪照跑、旁邊的分頁照樣點得到，標題列可拖走。CSS 直接共用 `.wh-*`。 */
function forgeAvailable() {
  // 盧恩騎士學了盧恩精熟：鍛造視窗裡做盧恩石（js/runes.js）
  if (typeof isRuneKnight === 'function' && isRuneKnight(state) && skillLv('rk_runemastery') > 0) return true;
  const hasMat = Object.values(MATERIAL_CRAFT_RECIPES).some(materialCraftUnlocked);
  const hasCraft = (state.unlockedCraftCategories || []).length > 0;
  if (!hasMat && !hasCraft) return false;
  // 原料鍛造共用（毒藥瓶給十字刺客），武器鍛造限鐵匠系
  if (hasMat) return true;
  return typeof isBlacksmithLine === 'function' && isBlacksmithLine(state.jobId);
}

// 分頁列上那顆「🔨 鍛造」一直占著格子。沒學會相關技能就停用，不能點開。
function syncForgeTabBtn() {
  const btn = document.getElementById('tab-btn-forge');
  if (!btn) return;
  const ok = forgeAvailable();
  if (btn.disabled !== !ok) btn.disabled = !ok;
  const tip = ok ? '開啟鍛造' : '需先學會鍛造相關技能';
  if (btn.title !== tip) btn.title = tip;
  if (!ok && forgeIsOpen()) closeForge();
}

function openForge() {
  if (!forgeAvailable()) return;
  let win = document.getElementById('forge-window');
  if (!win) {
    win = document.createElement('div');
    win.id = 'forge-window';
    win.className = 'wh-window';
    win.innerHTML = `<div id="forge-frame" class="wh-frame">
        <header id="forge-drag" class="wh-header">
          <div><h3>🔨 鍛造</h3><span class="wh-sub">開著也不影響掛機，標題列可拖曳</span></div>
          <button class="btn-small ghost" onclick="closeForge()">✕ 關閉</button>
        </header>
        <div id="forge-body" class="wh-body"></div>
      </div>`;
    document.body.appendChild(win);
    makeDraggable(document.getElementById('forge-drag'), document.getElementById('forge-frame'));
  }
  win.classList.remove('hidden');
  _forgeSig = '';
  showCraftingPanel();
}
function closeForge() {
  const win = document.getElementById('forge-window');
  if (win) win.classList.add('hidden');
}
function forgeIsOpen() {
  const win = document.getElementById('forge-window');
  return !!win && !win.classList.contains('hidden');
}

/* 開著時材料與鋅幣會變（掛機照跑）。每秒重畫會洗掉捲動位置，所以比簽章，變了才重畫。 */
let _forgeSig = '';
function refreshForgeIfChanged() {
  const parts = [state.gold, (state.unlockedMaterialCrafts || []).join('|'), (state.unlockedCraftCategories || []).join('|'), getCraftingSuccessChance(),
    Object.values(MATERIAL_CRAFT_RECIPES).map(r => materialCraftUnlocked(r) ? materialCraftChance(r) + 'x' + materialCraftQty(r, 150) : '').join('|')];
  Object.values(MATERIAL_CRAFT_RECIPES).forEach(r => r.consume.forEach(c => parts.push(getItemQty(c.item))));
  Object.values(WEAPON_CRAFT_RECIPES).forEach(r => r.mats.forEach(([id]) => parts.push(getItemQty(id))));
  if (typeof RUNE_STONES !== 'undefined') {
    parts.push(state.runeOre || '', skillLv('rk_runemastery'));
    RUNE_ORES.forEach(o => parts.push(getItemQty(o.id)));
    RUNE_STONES.forEach(r => { parts.push(getItemQty(r.stone)); r.mats.forEach(([id]) => parts.push(getItemQty(id))); });
  }
  const sig = parts.join(',');
  if (sig === _forgeSig) return;
  _forgeSig = sig;
  showCraftingPanel();
}
/* 原料鍛造（鐵／鋼／屬性原石／毒藥瓶）＋ 武器鍛造（官方配方，依學會的製作技能列出）。 */
function showCraftingPanel() {
  const el = document.getElementById('forge-body');
  if (!el) return;
  let html = `<div class="wh-hint">失敗材料照樣消耗。持有鋅幣 ${state.gold.toLocaleString()}</div>`;
  const kinds = Object.keys(MATERIAL_CRAFT_RECIPES).filter(k => materialCraftUnlocked(MATERIAL_CRAFT_RECIPES[k]));
  if (kinds.length) {
    html += '<h3 class="panel-title">原料與耗材製作</h3><div class="card-list">';
    kinds.forEach(kind => {
      const recipe = MATERIAL_CRAFT_RECIPES[kind];
      const resultDef = ITEMS[recipe.result];
      const rate = materialCraftChance(recipe);
      const cost = materialCraftCost(recipe);
      const q0 = materialCraftQty(recipe, 31), q1 = materialCraftQty(recipe, 150);
      const matText = recipe.consume.map(c => `${ITEMS[c.item] ? ITEMS[c.item].name : c.item}x${c.qty}（持有${getItemQty(c.item)}）`).join('、');
      const canCraft = recipe.consume.every(c => getItemQty(c.item) >= c.qty) && state.gold >= cost;
      html += `<div class="card-row${canCraft ? ' enabled' : ''}">
        <div class="card-info">
          <span class="card-icon">${resultDef ? resultDef.icon : '📦'}</span>
          <div class="card-details">
            <span class="card-name">${resultDef ? resultDef.name : recipe.result}　<span class="card-desc">成功率 ${rate}%${q1 > 1 ? `・一次 ${q0 === q1 ? q1 : `${q0}～${q1}`} 個` : ''}・持有 ${getItemQty(recipe.result)}</span></span>
            <span class="card-desc">需要：${matText}${cost ? `、鋅幣${cost}` : ''}</span>
          </div>
        </div>
        <button class="btn-small" ${canCraft ? '' : 'disabled'} onclick="doCraftMaterial('${kind}')">${recipe.skill ? '製作' : '鍛造'}</button>
        <button class="btn-small" ${canCraft ? '' : 'disabled'} onclick="doCraftMaterial('${kind}', 10)" title="連做 10 次，材料不夠就停">×10</button>
      </div>`;
    });
    html += '</div>';
  }
  if ((state.unlockedCraftCategories || []).length) {
    const cats = state.unlockedCraftCategories;
    html += `<h3 class="panel-title">武器鍛造　<span class="card-desc">成功率 ${getCraftingSuccessChance().toFixed(1)}%</span></h3>`;
    html += '<div class="empty-hint">成功率：15% + DEX/LUK 加成 + 神之金屬研究 + 武器研究。</div>';
    Object.keys(CRAFT_CATEGORY_NAMES).filter(c => cats.includes(c)).forEach(cat => {
      html += `<h4 class="panel-title">${CRAFT_CATEGORY_NAMES[cat]}</h4><div class="card-list">`;
      Object.keys(WEAPON_CRAFT_RECIPES).filter(id => WEAPON_CRAFT_RECIPES[id].cat === cat && ITEMS[id]).forEach(id => {
        const r = WEAPON_CRAFT_RECIPES[id];
        const def = ITEMS[id];
        const matText = r.mats.map(([m, n]) => `${ITEMS[m] ? ITEMS[m].name : m}x${n}（持有${getItemQty(m)}）`).join('、');
        const canCraft = !weaponCraftBlockReason(id);
        html += `<div class="card-row${canCraft ? ' enabled' : ''}">
          <div class="card-info">
            <span class="card-icon">${def.icon || '⚔️'}</span>
            <div class="card-details">
              <span class="card-name">${def.name}　<span class="card-desc">武器 Lv${r.wlv}</span></span>
              <span class="card-desc">需要：${matText}</span>
            </div>
          </div>
          <button class="btn-small" ${canCraft ? '' : 'disabled'} onclick="doCraftWeapon('${id}')">鍛造</button>
        </div>`;
      });
      html += '</div>';
    });
  }
  const runeHtml = runeCraftPanelHtml();
  html += runeHtml;
  if (!kinds.length && !(state.unlockedCraftCategories || []).length && !runeHtml) {
    html += '<div class="empty-hint">還沒學會任何鍛造技能。</div>';
  }
  el.innerHTML = html;
}
/* 盧恩石製作（盧恩騎士，js/runes.js）：選一種原石，每顆盧恩石可做 1 次或 10 次 */
function runeCraftPanelHtml() {
  if (typeof RUNE_STONES === 'undefined' || !isRuneKnight(state)) return '';
  const rm = skillLv('rk_runemastery');
  if (!rm) return '';
  const owned = RUNE_ORES.filter(o => getItemQty(o.id) > 0);
  if (!state.runeOre || !RUNE_ORES.some(o => o.id === state.runeOre)) state.runeOre = (owned[0] || RUNE_ORES[0]).id;
  const ore = state.runeOre;
  const nm = id => (ITEMS[id] ? ITEMS[id].name : id);
  let html = `<h3 class="panel-title">盧恩石製作　<span class="card-desc">盧恩精熟 Lv${rm}，一次做 ${rm >= 10 ? '2～6' : rm >= 5 ? '2～4' : '2'} 顆</span></h3>`;
  html += '<div class="empty-hint">每次消耗 1 顆盧恩原石＋材料，失敗照樣消耗。原石越好成功率越高；一般、高級原石道具商人有賣。</div>';
  html += '<div class="rune-ore-pick">原石：' + RUNE_ORES.map(o =>
    `<button class="btn-small${o.id === ore ? ' active' : ''}" onclick="pickRuneOre('${o.id}')">${nm(o.id)}（${getItemQty(o.id)}）+${o.bonus}%</button>`).join(' ') + '</div>';
  html += '<div class="card-list">';
  RUNE_STONES.forEach(r => {
    const def = ITEMS[r.stone] || {};
    const locked = rm < r.rm;
    const why = locked ? `需要盧恩精熟 Lv${r.rm}` : runeCraftBlockReason(r, ore);
    const matText = r.mats.map(([id, n]) => `${nm(id)}x${n}（持有${getItemQty(id)}）`).join('、');
    const sk = SKILLS[r.skill];
    html += `<div class="card-row${why ? '' : ' enabled'}">
      <div class="card-info">
        <span class="card-icon"><img src="${itemImgSrc(r.stone)}" alt="" style="width:24px;height:24px" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'"></span>
        <div class="card-details">
          <span class="card-name">${def.name || r.stone}（持有${getItemQty(r.stone)}）　<span class="card-desc">${locked ? '' : `成功率 ${runeCraftChance(r, ore)}%`}</span></span>
          <span class="card-desc">${sk ? sk.name.split(' ')[0] : ''}｜需要：${matText}${why ? `｜<span class="warn">${why}</span>` : ''}</span>
        </div>
      </div>
      <div class="rune-btns">
        <button class="btn-small" ${why ? 'disabled' : ''} onclick="doCraftRune('${r.stone}', 1)">製作</button>
        <button class="btn-small ghost" ${why ? 'disabled' : ''} onclick="doCraftRune('${r.stone}', 10)">×10</button>
      </div>
    </div>`;
  });
  return html + '</div>';
}
function pickRuneOre(id) { state.runeOre = id; showCraftingPanel(); }
function doCraftRune(stone, times) {
  craftRune(stone, state.runeOre, times);
  showCraftingPanel();
  renderTopBar();
}
function doCraftWeapon(itemId) {
  craftWeapon(itemId);
  showCraftingPanel();
  renderTopBar();
}
function doCraftMaterial(kind, times) {
  craftMaterial(kind, times);
  showCraftingPanel();
  renderTopBar();
}

/* ---------------- 雙欄清單的兩個體感修正（#139）----------------

   倉庫與自動販賣是同一個形狀：左右兩欄，點一下就把東西搬到對面。
   兩邊都是「每點一次就 `body.innerHTML = …` 整塊重畫」，於是：

     1. 重畫會把 `.wh-list` 整個換掉，捲動位置歸零 —— 剛捲到一半點一樣東西，
        清單就彈回最上面，要再捲一次才能點下一樣。
     2. 搬過去的東西照筆劃排在對面清單的**中間**，看不到它跑哪去了，
        想反悔還得先找。

   東西一多就變成「點一下、捲半天」（使用者回報）。兩個都修：
     · 重畫前後把每一欄的 scrollTop 記下來再放回去
     · 剛搬過去的東西排到**對面那一欄**的最上面

   `_listRecent` 只記在記憶體裡、關掉視窗就算了——這是操作動線的輔助，
   不是玩家的設定，沒有必要進存檔。
   **只標對面那一欄**：兩欄都標的話，來源欄剩下的那疊也會跳到頂端，
   游標底下的那一列會換人，反而容易點錯。 */
const _listRecent = { bag: {}, wh: {}, left: {}, right: {} };
let _listRecentSeq = 0;
function markListRecent(side, itemId) {
  if (_listRecent[side]) _listRecent[side][itemId] = ++_listRecentSeq;
}
// 剛搬過來的排最前面，其餘照筆劃
function sortRowsWithRecent(rows, side) {
  const recent = _listRecent[side] || {};
  return rows.sort((a, b) => {
    const ra = recent[a.item] || 0, rb = recent[b.item] || 0;
    if (ra !== rb) return rb - ra;
    return (ITEMS[a.item].name || '').localeCompare(ITEMS[b.item].name || '', 'zh-Hant');
  });
}
/* 重畫期間保住每一欄的捲動位置。依**出現順序**配對兩欄，
   欄數不變（永遠是左右各一），所以用索引對就夠了。 */
function keepListScroll(rootId, redraw) {
  const root = document.getElementById(rootId);
  const before = root ? Array.from(root.querySelectorAll('.wh-list')).map(el => el.scrollTop) : [];
  redraw();
  if (!root) return;
  Array.from(root.querySelectorAll('.wh-list')).forEach((el, i) => {
    if (before[i]) el.scrollTop = before[i];
  });
}

/* ---------------- 跨角色倉庫 UI ---------------- */
/* 倉庫做成「非阻斷浮動視窗」：外層鋪滿畫面但 pointer-events:none，
   只有中間的 frame 收事件。這樣戰鬥照跑、旁邊的分頁也照樣點得到，
   不像一般 modal 會把整個畫面鎖住。標題列可拖曳。 */
let whCategory = 'weapon';
let whSub = 'all';
let whSearch = '';
let whQty = '';          // 空字串＝一次 1 個（整疊用每列的「全部」）

function setWhCategory(c) { whCategory = INV_CATEGORIES.some(x => x.key === c) ? c : INV_CATEGORIES[0].key; whSub = 'all'; renderWarehouse(); }
function setWhSub(s) { whSub = s; renderWarehouse(); }
function setWhQty(v) { whQty = (v || '').trim(); }
function onWhSearch(v, ev) {
  if (imeComposing(ev)) return;          // 注音組字中不重畫，見 imeComposing()
  whSearch = (v || '').trim().toLowerCase();
  renderWarehouse();
  refocusSearch('wh-search');
}
// 點一下搬多少：數量欄留空＝1 個，否則取指定數量（夾在 1~持有數之間）。整疊用每列的「全部」（使用者 2026-12-05）
function whAmount(have) {
  const n = parseInt(whQty, 10);
  if (!whQty || isNaN(n) || n < 1) return Math.min(1, have);
  return Math.min(n, have);
}
function whDepositAll(itemId, have) { depositToWarehouse(itemId, have); markListRecent('wh', itemId); renderWarehouse(); renderTopBar(); }
function whWithdrawAll(itemId, have) { withdrawFromWarehouse(itemId, have); markListRecent('bag', itemId); renderWarehouse(); renderTopBar(); }
// 搬完把東西標在**對面那一欄**，重畫時它會排到最上面（#139）
function whDeposit(itemId, have) { depositToWarehouse(itemId, whAmount(have)); markListRecent('wh', itemId); renderWarehouse(); renderTopBar(); }
function whWithdraw(itemId, have) { withdrawFromWarehouse(itemId, whAmount(have)); markListRecent('bag', itemId); renderWarehouse(); renderTopBar(); }
// 個體裝備一次就是一件，沒有數量的問題
function whDepositInstance(instanceId) {
  const row = (state.inventory || []).find(r => r.instanceId === instanceId);
  depositInstanceToWarehouse(instanceId);
  if (row) markListRecent('wh', row.item);
  renderWarehouse(); renderTopBar();
}
function whWithdrawInstance(whInstanceId) {
  const row = (loadWarehouse().items || []).find(r => r.instanceId === whInstanceId);
  withdrawInstanceFromWarehouse(whInstanceId);
  if (row) markListRecent('bag', row.item);
  renderWarehouse(); renderTopBar();
}

function showWarehousePanel() { openWarehouse(); }

function openWarehouse() {
  // 倉庫隨時可開（使用者 2026-12-05：拿掉 T27「要找卡普拉職員」限制與卡普拉的倉庫選項）
  let win = document.getElementById('warehouse-window');
  if (!win) {
    win = document.createElement('div');
    win.id = 'warehouse-window';
    win.className = 'wh-window';
    win.innerHTML = `<div id="warehouse-frame" class="wh-frame">
        <header id="warehouse-drag" class="wh-header">
          <div><h3>📦 倉庫</h3><span class="wh-sub">跨角色共用，所有存檔通用</span></div>
          <div class="wh-header-btns">
            <button class="btn-small ghost" onclick="exportWarehouse()" title="把倉庫匯出成 JSON 檔">匯出</button>
            <button class="btn-small ghost" onclick="importWarehouseFile()" title="從 JSON 檔匯入倉庫（會覆蓋目前倉庫）">匯入</button>
            <button class="btn-small ghost" onclick="closeWarehouse()">✕ 關閉</button>
          </div>
        </header>
        <div id="warehouse-body" class="wh-body"></div>
      </div>`;
    document.body.appendChild(win);
    makeDraggable(document.getElementById('warehouse-drag'), document.getElementById('warehouse-frame'));
  }
  win.classList.remove('hidden');
  renderWarehouse();
}
function closeWarehouse() {
  const win = document.getElementById('warehouse-window');
  if (win) win.classList.add('hidden');
}

/* ---------------- 倉庫匯出 / 匯入 ---------------- */
function exportWarehouse() {
  const raw = localStorage.getItem(WAREHOUSE_KEY);
  if (!raw) { showToast('⚠️ 倉庫是空的，沒有東西可匯出'); return; }
  const d = new Date();
  const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const filename = `ro-idle-warehouse-${stamp}.json`;
  const blob = new Blob([raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('📤 已匯出倉庫：' + filename);
}

let _whImportFileInput = null;
async function importWarehouseFile() {
  if (cloudBlocksImport()) return;
  const wh = loadWarehouse();
  if ((wh.items && wh.items.length) || (wh.gold || 0) > 0) {
    if (!await uiConfirm('目前倉庫裡有物品或鋅幣，匯入會覆蓋掉。確定嗎？')) return;
  }
  if (!_whImportFileInput) {
    _whImportFileInput = document.createElement('input');
    _whImportFileInput.type = 'file';
    _whImportFileInput.accept = '.json,application/json';
    _whImportFileInput.style.display = 'none';
    _whImportFileInput.addEventListener('change', onWarehouseImportChosen);
    document.body.appendChild(_whImportFileInput);
  }
  _whImportFileInput.value = '';
  _whImportFileInput.click();
}
function onWarehouseImportChosen(ev) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let obj = null;
    try { obj = JSON.parse(reader.result); } catch (e) { showToast('⚠️ 檔案不是有效的 JSON'); return; }
    const res = importWarehouse(obj);
    showToast(res.ok ? '📥 倉庫匯入成功' : '⚠️ ' + res.msg);
    if (res.ok) renderWarehouse();
  };
  reader.readAsText(file);
}

/* ---------------- 全體備份（含倉庫）匯出 / 匯入 ---------------- */
function exportFullBackupFile() {
  const raw = JSON.stringify(buildFullBackup(), null, 2);
  const d = new Date();
  const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const filename = `ro-idle-backup-${stamp}.json`;
  const blob = new Blob([raw], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('📤 已匯出全體備份（含倉庫）：' + filename);
}

let _backupImportInput = null;
async function importFullBackupFile() {
  if (cloudBlocksImport()) return;
  if (!await uiConfirm('匯入會覆蓋所有存檔欄位與倉庫，確定嗎？')) return;
  if (!_backupImportInput) {
    _backupImportInput = document.createElement('input');
    _backupImportInput.type = 'file';
    _backupImportInput.accept = '.json,application/json';
    _backupImportInput.style.display = 'none';
    _backupImportInput.addEventListener('change', onBackupImportChosen);
    document.body.appendChild(_backupImportInput);
  }
  _backupImportInput.value = '';
  _backupImportInput.click();
}
function onBackupImportChosen(ev) {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let obj = null;
    try { obj = JSON.parse(reader.result); } catch (e) { showToast('⚠️ 檔案不是有效的 JSON'); return; }
    const res = importFullBackup(obj);
    showToast(res.ok
      ? `📥 全體備份匯入成功，寫入 ${res.wrote} 個欄位＋倉庫`
      : '⚠️ ' + res.msg);
    if (res.ok) renderSlotList();
  };
  reader.readAsText(file);
}

// 讓 handle 可以拖曳 frame；拖曳後改用 left/top 定位，所以要先解掉置中的 transform
function makeDraggable(handle, frame) {
  if (!handle || !frame) return;
  let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
  handle.addEventListener('mousedown', e => {
    if (e.target.closest('button')) return;
    dragging = true;
    const r = frame.getBoundingClientRect();
    frame.style.transform = 'none';
    frame.style.left = r.left + 'px';
    frame.style.top = r.top + 'px';
    sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top;
    e.preventDefault();
  });
  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    const nx = Math.max(0, Math.min(window.innerWidth - 80, ox + e.clientX - sx));
    const ny = Math.max(0, Math.min(window.innerHeight - 40, oy + e.clientY - sy));
    frame.style.left = nx + 'px';
    frame.style.top = ny + 'px';
  });
  document.addEventListener('mouseup', () => { dragging = false; });
}

function renderWarehouse() {
  // 重畫會把 .wh-list 整塊換掉，捲動位置得自己接回來（#139）
  keepListScroll('warehouse-body', renderWarehouseInner);
}
function renderWarehouseInner() {
  const body = document.getElementById('warehouse-body');
  if (!body || !state) return;
  const wh = loadWarehouse();

  // 背包與倉庫共用同一套四分類與篩選
  const bagAll = state.inventory.filter(r => ITEMS[r.item]);
  const whAll = (wh.items || []).filter(r => ITEMS[r.item]);
  const inCat = list => list.filter(r => invCategoryOf(r.item) === whCategory);
  const applyFilters = (list, side) => {
    let out = inCat(list);
    if (whSub !== 'all') out = out.filter(r => invSubOf(r.item) === whSub);
    if (whSearch) out = out.filter(r => (ITEMS[r.item].name || '').toLowerCase().includes(whSearch));
    return sortRowsWithRecent(out, side);
  };
  const bagRows = applyFilters(bagAll, 'bag');
  const whRows = applyFilters(whAll, 'wh');

  const catCount = {};
  INV_CATEGORIES.forEach(c => { catCount[c.key] = 0; });
  bagAll.concat(whAll).forEach(r => { catCount[invCategoryOf(r.item)]++; });

  const subCount = {};
  inCat(bagAll).concat(inCat(whAll)).forEach(r => { const s = invSubOf(r.item); subCount[s] = (subCount[s] || 0) + 1; });
  // 子分類排序跟背包一致：道具照固定用途順序，其他照數量
  const useOrder = Object.keys(ITEM_USE_LABELS);
  const subKeys = Object.keys(subCount).sort((a, b) => whCategory === 'item'
    ? useOrder.indexOf(a) - useOrder.indexOf(b) : subCount[b] - subCount[a]);
  const subAll = inCat(bagAll).length + inCat(whAll).length;

  const listHtml = (rows, side) => rows.length
    ? rows.map(r => {
        const d = ITEMS[r.item];
        const locked = side === 'bag' && isItemLocked(r.item);
        // 個體裝備：精煉度與卡片跟著這一件進出倉庫，不能走一般堆疊那條路
        if (r.instanceId) {
          const inst = side === 'bag' ? (state.instances || {})[r.instanceId] : r;
          if (!inst) return '';
          const refine = inst.refine || 0;
          const cards = inst.cards || [];
          const action = side === 'bag'
            ? `whDepositInstance('${r.instanceId}')`
            : `whWithdrawInstance('${r.instanceId}')`;
          return `<div class="wh-row" onclick="${action}">
            <img src="${itemImgSrc(r.item)}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(d))}'">
            <span class="wh-row-name${dropEnchNameClass(inst)}"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showBagInfo(event,'${r.item}','${r.instanceId}')">ⓘ</button>${locked ? '🔒 ' : ''}${refine > 0 ? `+${refine} ` : ''}${shopEsc(getEquipNameWithCards(r.item, cards))}${cards.length ? `　🃏${cards.length}` : ''}${hasDropEnch(inst) ? dropEnchLineHtml(inst) : ''}</span>
            <span class="wh-row-qty">×1</span>
            <button type="button" class="btn-small ghost wh-row-all" onclick="event.stopPropagation();${action}">全部</button>
          </div>`;
        }
        return `<div class="wh-row" onclick="${side === 'bag' ? `whDeposit('${r.item}',${r.qty})` : `whWithdraw('${r.item}',${r.qty})`}">
          <img src="${itemImgSrc(r.item)}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(d))}'">
          <span class="wh-row-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showBagInfo(event,'${r.item}','')">ⓘ</button>${locked ? '🔒 ' : ''}${getItemDisplayName(r.item)}</span>
          <span class="wh-row-qty">×${r.qty}</span>
          <button type="button" class="btn-small ghost wh-row-all" onclick="event.stopPropagation();${side === 'bag' ? `whDepositAll('${r.item}',${r.qty})` : `whWithdrawAll('${r.item}',${r.qty})`}">全部</button>
        </div>`;
      }).join('')
    : `<div class="empty-hint">這個分類${side === 'bag' ? '背包' : '倉庫'}沒有東西。</div>`;

  body.innerHTML = `
    <div class="wh-hint">點背包物品＝存入　▶　　◀　點倉庫物品＝取出。一次搬「數量」欄的數量（留空＝1 個），整疊按「全部」。</div>

    <div class="wh-gold">
      <span>鋅幣　背包 <b>${state.gold.toLocaleString()}</b>　倉庫 <b>${(wh.gold || 0).toLocaleString()}</b></span>
      <input type="number" id="wh-gold-amount" min="1" placeholder="金額" class="wh-gold-input">
      <button class="btn-small" onclick="depositGoldToWarehouse(document.getElementById('wh-gold-amount').value);renderWarehouse();renderTopBar();">存入 ▶</button>
      <button class="btn-small" onclick="withdrawGoldFromWarehouse(document.getElementById('wh-gold-amount').value);renderWarehouse();renderTopBar();">◀ 取出</button>
      <button class="btn-small ghost" onclick="depositGoldToWarehouse(state.gold);renderWarehouse();renderTopBar();">📥 全部</button>
      <button class="btn-small ghost" onclick="withdrawGoldFromWarehouse(loadWarehouse().gold||0);renderWarehouse();renderTopBar();">📤 全部</button>
    </div>

    <div class="inv-cats">${INV_CATEGORIES.map(c =>
      `<button class="btn-small ${whCategory === c.key ? 'active' : ''}" onclick="setWhCategory('${c.key}')">${c.icon} ${c.name} <span class="inv-cat-n">${catCount[c.key]}</span></button>`
    ).join('')}</div>

    <div class="wh-toolbar">
      <input id="wh-search" class="codex-search" type="text" placeholder="🔍 搜尋名稱…（存入取出共用）"
        value="${whSearch.replace(/"/g, '&quot;')}" oninput="onWhSearch(this.value, event)">
      <label class="wh-qty-label">數量 <input type="number" min="1" class="wh-qty" value="${whQty}" placeholder="1" oninput="setWhQty(this.value)"></label>
    </div>

    ${subKeys.length > 1 ? `<div class="inv-subs">
      <button class="btn-chip ${whSub === 'all' ? 'active' : ''}" onclick="setWhSub('all')">全部 ${subAll}</button>
      ${subKeys.map(s => `<button class="btn-chip ${whSub === s ? 'active' : ''}" onclick="setWhSub('${s}')">${invSubLabel(whCategory, s)} ${subCount[s]}</button>`).join('')}
    </div>` : ''}

    <div class="wh-cols">
      <div class="wh-col">
        <div class="wh-col-head">背包（點擊存入 ▶）</div>
        <div class="wh-list">${listHtml(bagRows, 'bag')}</div>
      </div>
      <div class="wh-col">
        <div class="wh-col-head">倉庫（點擊取出 ◀）　${whAll.length} 種</div>
        <div class="wh-list">${listHtml(whRows, 'wh')}</div>
      </div>
    </div>`;
}

/* ---------------- 自動販賣 UI ---------------- */
/* 跟倉庫同一套「非阻斷浮動視窗」：外層 pointer-events:none、中間 frame 收事件，
   掛機照跑、分頁照點。左邊＝不會被自動賣的道具，右邊＝要自動賣的道具。
   點左邊 → 移去右邊（開始自動賣）；點右邊 → 移回左邊（不再自動賣）。 */
let asCategory = 'all';
let asSearch = '';
function setAsCategory(c) { asCategory = c; renderAutoSellWindow(); }
function onAsSearch(v, ev) {
  if (imeComposing(ev)) return;
  asSearch = (v || '').trim().toLowerCase();
  renderAutoSellWindow();
  refocusSearch('as-search');
}
// 把道具移進「要自動賣」（點左邊那格）
async function asAdd(itemId) {
  if (isItemLocked(itemId)) { showToast('🔒 已鎖定，無法加入自動販賣。'); return; }
  // 賣價 0 的有不少是兌換用道具，賣了拿不到錢也拿不回來
  if (!(ITEMS[itemId].sell > 0) && !await uiConfirm(`「${getItemDisplayName(itemId)}」賣價是 0 鋅幣。\n\n加入後每次都會全部賣掉，拿不到錢也拿不回來。要加入嗎？`)) return;
  if (state.autoSellConfig && state.autoSellConfig.items.includes(itemId)) return;
  toggleAutoSellItem(itemId);
  markListRecent('right', itemId);      // 剛移過去的排到右欄最上面（#139）
  renderAutoSellWindow();
}
// 把道具移出「要自動賣」（點右邊那格）
function asRemove(itemId) { toggleAutoSellItem(itemId); markListRecent('left', itemId); renderAutoSellWindow(); }
// 取消全部自動賣：清空清單
function asClearAll() {
  if (!state.autoSellConfig) state.autoSellConfig = { enabled: false, items: [] };
  state.autoSellConfig.items = [];
  saveGame();
  renderAutoSellWindow();
}
// 一鍵全加入：把當前篩選的左邊全部移去右邊；賣價 0 的不帶，要自己點
function asAddAll() {
  if (!state.autoSellConfig) state.autoSellConfig = { enabled: false, items: [] };
  const cfg = state.autoSellConfig;
  const all = state.inventory.filter(r => !r.instanceId && ITEMS[r.item] && (ITEMS[r.item].sell || 0) > 0);
  let left = all.filter(r => !cfg.items.includes(r.item) && !isItemLocked(r.item));
  if (asCategory !== 'all') left = left.filter(r => invCategoryOf(r.item) === asCategory);
  if (asSearch) left = left.filter(r => (ITEMS[r.item].name || '').toLowerCase().includes(asSearch));
  if (!left.length) { showToast('沒有可加入的道具（賣價 0 的要自己點）'); return; }
  left.forEach(r => { if (!cfg.items.includes(r.item)) cfg.items.push(r.item); });
  saveGame();
  renderAutoSellWindow();
  showToast(`已加入 ${left.length} 樣到自動販賣`);
}

function showAutoSellWindow() {
  let win = document.getElementById('autosell-window');
  if (!win) {
    win = document.createElement('div');
    win.id = 'autosell-window';
    win.className = 'wh-window';
    win.innerHTML = `<div id="autosell-frame" class="wh-frame">
        <header id="autosell-drag" class="wh-header">
          <div><h3>🏷️ 自動販賣</h3><span class="wh-sub">左邊不會賣，點一下移右邊＝開始自動賣（每30秒）</span></div>
          <div class="wh-header-btns">
            <button class="btn-small ghost" onclick="showAutoSellSyncWindow()" title="從別的存檔抄一份清單過來">⇄ 同步清單</button>
            <button class="btn-small ghost" onclick="runAutoSellNow();renderAutoSellWindow();renderTopBar();" title="立即賣出右邊選定道具">立即賣出</button>
            <button class="btn-small ghost" onclick="closeAutoSellWindow()">✕ 關閉</button>
          </div>
        </header>
        <div id="autosell-body" class="wh-body"></div>
      </div>`;
    document.body.appendChild(win);
    makeDraggable(document.getElementById('autosell-drag'), document.getElementById('autosell-frame'));
  }
  win.classList.remove('hidden');
  renderAutoSellWindow();
}
function closeAutoSellWindow() {
  const win = document.getElementById('autosell-window');
  if (win) win.classList.add('hidden');
  closeAutoSellSyncWindow();          // 子視窗不能留在畫面上（#140）
}

/* ---- 同步別的存檔的清單（#140）----
   做成**獨立的小浮動視窗**，而不是塞進自動販賣的 body：
   body 每點一次道具就整塊重畫，塞進去的話點一下道具選單就消失了。 */
function showAutoSellSyncWindow() {
  let win = document.getElementById('assync-window');
  if (!win) {
    win = document.createElement('div');
    win.id = 'assync-window';
    win.className = 'wh-window assync-window';
    win.innerHTML = `<div id="assync-frame" class="wh-frame assync-frame">
        <header id="assync-drag" class="wh-header">
          <div><h3>⇄ 同步自動販賣清單</h3><span class="wh-sub">從別的存檔抄一份過來</span></div>
          <div class="wh-header-btns">
            <button class="btn-small ghost" onclick="closeAutoSellSyncWindow()">✕ 關閉</button>
          </div>
        </header>
        <div id="assync-body" class="wh-body"></div>
      </div>`;
    document.body.appendChild(win);
    makeDraggable(document.getElementById('assync-drag'), document.getElementById('assync-frame'));
  }
  win.classList.remove('hidden');
  renderAutoSellSyncWindow();
}
function closeAutoSellSyncWindow() {
  const win = document.getElementById('assync-window');
  if (win) win.classList.add('hidden');
}
function renderAutoSellSyncWindow() {
  const body = document.getElementById('assync-body');
  if (!body || !state) return;
  const list = autoSellSyncCandidates();
  const cur = (state.autoSellConfig && state.autoSellConfig.items) ? state.autoSellConfig.items.length : 0;
  const rows = list.map(c => `
      <div class="assync-row">
        <span class="assync-who">${c.jobIcon} ${c.name}
          <span class="assync-sub">${c.jobName}・Lv${c.baseLevel}</span></span>
        <span class="assync-n">${c.count} 種</span>
        <span class="assync-btns">
          <button class="btn-small" ${c.count ? '' : 'disabled'}
            onclick="doAutoSellSync('${c.slot}','merge')" title="保留目前選好的，只補上他有你沒有的">合併</button>
          <button class="btn-small ghost" ${c.count ? '' : 'disabled'}
            onclick="doAutoSellSync('${c.slot}','replace')" title="整份換成他的">覆蓋</button>
        </span>
      </div>`).join('');
  body.innerHTML = `
    <div class="wh-hint">自動販賣清單<b>每個角色各一份</b>（補師要留的紅水，打手只是負重）。
      這裡可以把別的存檔那份抄過來。<br>
      目前這個角色選了 <b>${cur}</b> 種；<b>已鎖定的道具不會被抄進來</b>。</div>
    ${list.length ? `<div class="assync-list">${rows}</div>`
      : '<div class="empty-hint">其他存檔格裡沒有角色。</div>'}`;
}
async function doAutoSellSync(slot, mode) {
  if (mode === 'replace') {
    const c = autoSellSyncCandidates().find(x => x.slot === String(slot));
    const cur = (state.autoSellConfig && state.autoSellConfig.items) ? state.autoSellConfig.items.length : 0;
    if (!await uiConfirm(`要用「${c ? c.name : '存檔' + slot}」的清單覆蓋嗎？

`
      + `⚠️ 目前選好的 ${cur} 種會被整份換掉（無法復原）。`)) return;
  }
  if (!syncAutoSellFrom(String(slot), mode)) return;
  closeAutoSellSyncWindow();
  renderAutoSellWindow();
  renderTopBar();
}

function renderAutoSellWindow() {
  keepListScroll('autosell-body', renderAutoSellWindowInner);   // 同倉庫（#139）
  if (activeTab === 'inventory') renderInventoryTab();   // 背包的標記跟著換
}
function renderAutoSellWindowInner() {
  const body = document.getElementById('autosell-body');
  if (!body || !state) return;
  if (!state.autoSellConfig) state.autoSellConfig = { enabled: false, items: [] };
  const cfg = state.autoSellConfig;
  const readyIn = Math.max(0, Math.ceil(((state.autoSellReadyAt || 0) - gameNow()) / 1000));

  // 左邊：背包裡**不在**自動賣清單的道具（還留著），賣價 0 的也列
  const all = state.inventory.filter(r => !r.instanceId && ITEMS[r.item]);
  const left = all.filter(r => !cfg.items.includes(r.item));
  /* 右邊＝自動賣清單的「紀錄」：就算已經賣光、背包暫時沒有，也照樣列著，
     之後再打到就會被自動賣掉。點一下才移回左邊（取消自動賣）。 */
  const right = cfg.items
    .map(id => ({ item: id, qty: (state.inventory.find(r => r.item === id && !r.instanceId) || {}).qty || 0 }))
    .filter(r => ITEMS[r.item]);
  const inCat = list => asCategory === 'all' ? list
    : list.filter(r => invCategoryOf(r.item) === asCategory);
  const apply = (list, side) => {
    let out = inCat(list);
    if (asSearch) out = out.filter(r => (ITEMS[r.item].name || '').toLowerCase().includes(asSearch));
    return sortRowsWithRecent(out, side);
  };

  const listHtml = (rows, side) => rows.length
    ? rows.map(r => {
        const d = ITEMS[r.item];
        const locked = side === 'left' && isItemLocked(r.item);
        const action = side === 'left' ? `asAdd('${r.item}')` : `asRemove('${r.item}')`;
        const hint = side === 'left' ? (locked ? '（已鎖定）' : '＋') : '✕';
        const qtyText = side === 'right' && r.qty <= 0 ? '已售完' : `×${r.qty}`;
        return `<div class="wh-row" onclick="${action}" title="${side === 'left' ? '點一下＝移去右邊開始自動賣' : '點一下＝移回左邊不再自動賣'}">
          <img src="${itemImgSrc(r.item)}" onerror="this.onerror=null;this.src='${placeholderImgSrc(itemPlaceholderKind(d))}'">
          <span class="wh-row-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showBagInfo(event,'${r.item}','')">ⓘ</button>${locked ? '🔒 ' : ''}${getItemDisplayName(r.item)}</span>
          <span class="wh-row-qty">${d.sell > 0 ? '' : '0z　'}${qtyText}　<span style="color:var(--ink-dim)">${hint}</span></span>
        </div>`;
      }).join('')
    : `<div class="empty-hint">${side === 'left' ? '左邊沒有可留的道具。' : '右邊沒有要自動賣的道具。'}</div>`;

  const catCount = {};
  INV_CATEGORIES.forEach(c => { catCount[c.key] = 0; });
  all.forEach(r => { catCount[invCategoryOf(r.item)]++; });

  body.innerHTML = `
    <div class="card-row" style="margin-bottom:8px">
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--ink)">
        <input type="checkbox" ${cfg.enabled ? 'checked' : ''} onchange="setAutoSellEnabled(this.checked);renderAutoSellWindow();">
        啟用自動販賣 ${cfg.enabled ? `（下次 ${readyIn}s）` : '（尚未啟用）'}
      </label>
    </div>

    <div class="inv-cats">
      <button class="btn-small ${asCategory === 'all' ? 'active' : ''}" onclick="setAsCategory('all')">全部 <span class="inv-cat-n">${all.length}</span></button>
      ${INV_CATEGORIES.filter(c => catCount[c.key] > 0).map(c =>
        `<button class="btn-small ${asCategory === c.key ? 'active' : ''}" onclick="setAsCategory('${c.key}')">${c.icon} ${c.name} <span class="inv-cat-n">${catCount[c.key]}</span></button>`
      ).join('')}
    </div>

    <div class="wh-toolbar">
      <input id="as-search" class="codex-search" type="text" placeholder="🔍 搜尋名稱…"
        value="${asSearch.replace(/"/g, '&quot;')}" oninput="onAsSearch(this.value, event)">
    </div>

    <div class="wh-cols">
      <div class="wh-col">
        <div class="wh-col-head">不會自動賣（點一下移右邊 ▶）　${left.length} ${apply(left,'left').length ? `<button class="btn-small ghost" style="float:right" onclick="asAddAll()">一鍵全加入</button>` : ''}</div>
        <div class="wh-list">${listHtml(apply(left, 'left'), 'left')}</div>
      </div>
      <div class="wh-col">
        <div class="wh-col-head">要自動賣（點一下移回左邊 ✕）
          ${right.length ? `<button class="btn-small ghost" style="float:right" onclick="asClearAll()">取消全部</button>` : ''}　${right.length} 種</div>
        <div class="wh-list">${listHtml(apply(right, 'right'), 'right')}</div>
      </div>
    </div>
  `;
}

/* ---------------- 卡片系統 UI ---------------- */
// 拆卡要花錢，確認訊息把費用講清楚
async function doRemoveCard(slotKey) {
  const cards = getEquippedCards(slotKey);
  if (!cards.length) return;
  const equipId = getEquipBaseItemId(slotKey);
  const equipName = equipId && ITEMS[equipId] ? getEquipNameWithCards(equipId, cards) : '裝備';
  const cardNames = cards.map(id => CARDS[id] ? CARDS[id].name : id).join('、');
  const msg = `要從「${equipName}」取出卡片嗎？\n\n`
    + `✅ 取回：${cardNames}\n`
    + `💰 費用：${CARD_REMOVE_COST.toLocaleString()}z（持有 ${(state.gold || 0).toLocaleString()}z）\n`
    + `🛡️ ${equipName} 保留（精煉、附魔都不變）`;
  if (await uiConfirm(msg)) {
    removeCard(slotKey);
    refreshEquipViews();
    renderTopBar();
  }
}

// 背包裡那件個體裝備的拆卡，費用跟身上那件一樣
async function doDestroyInstance(instanceId) {
  const inst = state.instances ? state.instances[instanceId] : null;
  if (!inst || !inst.cards || !inst.cards.length) return;
  const equipName = ITEMS[inst.item] ? getEquipNameWithCards(inst.item, inst.cards) : '裝備';
  const cardNames = inst.cards.map(id => CARDS[id] ? CARDS[id].name : id).join('、');
  const msg = `要從「${inst.refine > 0 ? '+' + inst.refine + ' ' : ''}${equipName}」取出卡片嗎？\n\n`
    + `✅ 取回：${cardNames}\n`
    + `💰 費用：${CARD_REMOVE_COST.toLocaleString()}z（持有 ${(state.gold || 0).toLocaleString()}z）\n`
    + `🛡️ ${equipName} 保留（精煉、附魔都不變）`;
  if (await uiConfirm(msg)) {
    destroyInstanceForCards(instanceId);
    refreshEquipViews();
    renderTopBar();
  }
}

// 插卡入口在裝備欄上，而裝備欄住在「裝備」分頁，所以這個選單也畫在那裡。
/* 2026-11-16（使用者：插卡會閃一下）：以前整個裝備分頁 innerHTML 換掉（裝備窗圖片跟著重載），
   改成只換下半部（#equip-pick-top／#equip-lower）；equipCardSlot 記住插卡模式，別處重畫裝備分頁也維持 */
let equipCardSlot = null;
function showCardSelect(slotKey) {
  hideEquipTooltip();
  equipCardSlot = slotKey;
  const top = document.getElementById('equip-pick-top'), low = document.getElementById('equip-lower');
  const parts = cardSelectParts(slotKey);
  if (!top || !low || !parts) { renderEquipTab(); return; }
  top.innerHTML = parts.head;
  low.innerHTML = parts.body;
}
function closeCardSelect() {
  equipCardSlot = null;
  renderEquipTab();
}
function cardSelectParts(slotKey) {
  const equipId = getEquipBaseItemId(slotKey);
  const maxSlots = getEquipCardSlots(slotKey);
  const used = getEquippedCards(slotKey);
  const equipName = equipId && ITEMS[equipId] ? getEquipNameWithCards(equipId, used) : '（無裝備）';

  // 只列出這個部位真的插得進去的卡片
  const availableCards = state.inventory
    .filter(row => !row.instanceId && CARDS[row.item] && row.qty > 0)
    .map(row => ({ cardId: row.item, qty: row.qty, card: CARDS[row.item] }))
    .filter(c => cardFitsSlot(c.card, slotKey));

  if (!equipId || !maxSlots) return null;
  const head = `<div class="equip-pick-head"><button class="btn-small" onclick="closeCardSelect()">← 返回裝備欄</button>
    <span class="equip-pick-stats">🃏 ${equipName}　插槽 ${used.length}/${maxSlots}</span></div>`;
  let html = '';

  if (used.length) {
    html += '<div class="codex-detail-sec">已插入</div><div class="card-list">';
    used.forEach(id => {
      const c = CARDS[id];
      html += `<div class="card-row inserted">
        <div class="card-info">
          <img class="card-icon-img" src="${itemImgSrc(id)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
          <div class="card-details">
            <span class="card-name">${c.name}</span>
            <span class="card-desc">${cardFxHtml(c)}</span>
          </div>
        </div>
      </div>`;
    });
    html += '</div>';
    html += `<div class="card-warn">💰 取出卡片要 ${CARD_REMOVE_COST.toLocaleString()}z，${equipName} 會保留。要取出請回上一頁點「取出卡片」。</div>`;
  }

  if (used.length >= maxSlots) {
    html += `<div class="empty-hint">插槽已滿（${maxSlots}/${maxSlots}）。</div>`;
  } else if (availableCards.length === 0) {
    html += `<div class="empty-hint">背包裡沒有能插在這個部位的卡片。</div>`;
  } else {
    html += '<div class="codex-detail-sec">可插入</div><div class="card-list">';
    availableCards.forEach(c => {
      html += `<div class="card-row">
        <div class="card-info">
          <img class="card-icon-img" src="${itemImgSrc(c.cardId)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
          <div class="card-details">
            <span class="card-name">${c.card.name} x${c.qty}</span>
            <span class="card-desc">${cardFxHtml(c.card)}</span>
          </div>
        </div>
        <button class="btn-small" onclick="insertCard('${slotKey}','${c.cardId}');showCardSelect('${slotKey}');">插卡</button>
      </div>`;
    });
    html += '</div>';
  }
  return { head, body: html };
}

/* 這些按鈕操作的結果改用彈窗（使用者 2026-11-05：寫進戰鬥訊息很快就被洗掉）。
   只挑結果重要、而且只有按鈕會呼叫的（掛機流程不會叫到，才不會一直跳窗）；
   賣一個道具、點一級技能這類頻繁操作維持寫戰鬥訊息。精煉有自己的結果畫面，不包。 */
const NOTICE_ACTIONS = {
  confirmJobChange: '🎊 轉職', confirmRebirth: '🔄 轉生', confirmSecondLife: '🌱 Second Life', confirmStatReset: '🔁 重置素質',
  huntClaim: '📜 討伐', huntClaimRepeat: '📜 討伐', doDestroyInstance: '🃏 取出卡片', insertCard: '🃏 插卡',
  memoWarpPoint: '📌 記錄點', doEvolvePet: '🐾 寵物進化',
  synthesizeOreAll: '⚒️ 合成', runAutoSellNow: '💰 自動販賣', doSetPlagiarism: '📖 抄襲',
};
Object.keys(NOTICE_ACTIONS).forEach(name => {
  const fn = window[name];
  if (typeof fn !== 'function') return;
  window[name] = function (...args) { return runWithNotice(NOTICE_ACTIONS[name], () => fn.apply(this, args)); };
});


/* ---------------- 手操的走位輸入（原本是打王手動操控，T51 第 4 期） ---------------- */
(function bossManualInput() {
  const KEYS = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
  const held = new Set();
  const push = () => {
    let x = 0, y = 0;
    held.forEach(k => { x += KEYS[k][0]; y += KEYS[k][1]; });
    const d = Math.hypot(x, y);
    bossManualSetDir(d ? { x: x / d, y: y / d } : null);
  };
  const typing = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); };
  window.addEventListener('keydown', e => {
    // 手操：空白鍵攻擊、1～4 放技能欄
    if (!typing(e) && typeof manualActive === 'function' && manualActive() && !e.repeat) {
      if (e.code === 'Space') { e.preventDefault(); manualAttack(); syncManualHud(); return; }
      const n = /^Digit([1-4])$/.exec(e.code);
      if (n) { e.preventDefault(); manualSkillPress(+n[1] - 1, manualMouseGround()); return; }
    }
    if (e.code === 'Insert' && !typing(e) && !e.repeat && state) { e.preventDefault(); uiToggleSit(); return; }   // RO 的坐下鍵
    if (!KEYS[e.code] || typing(e) || typeof manualMoveActive !== 'function' || !manualMoveActive()) return;
    e.preventDefault();   // 方向鍵不要捲動頁面
    held.add(e.code); push();
  });
  window.addEventListener('keyup', e => { if (KEYS[e.code] && held.delete(e.code)) push(); });
  window.addEventListener('blur', () => { held.clear(); push(); });
  // 點戰鬥畫面的地面：換算成世界座標（一格＝橫 BF_CELL_X%、直 BF_CELL_Y%，玩家在 bfPlayer）
  document.addEventListener('click', e => {
    const scene = e.target && e.target.closest && e.target.closest('#battle-scene');
    // 城裡點到 NPC、看板、攤位、導覽鈕照它們自己的功能，不當成點地面
    if (!scene || e.target.closest('#bf-hate-hud, #manual-pad, .bf-manual-bar, .bf-npc, .bf-vend-sign, .bf-stall-spot, #bf-town-nav') || typeof manualMoveActive !== 'function' || !manualMoveActive()) return;
    if (halfManual() && (_halfDragAt > Date.now() - 400 || e.target.closest('button, a, input, .battle-buffs, .bf-top-stack'))) return;
    // 手操點到怪：改打那隻
    const slot = manualActive() && manualSlotAt(e.clientX, e.clientY);
    if (slot) { manualAttack(+slot.id.replace('monster-slot-', '')); return; }
    const r = scene.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width * 100, py = (e.clientY - r.top) / r.height * 100;
    bossManualMoveTo({ x: (px - bfPlayer.x) / BF_CELL_X - bfWorldLag.x, y: (py - bfPlayer.y) / BF_CELL_Y - bfWorldLag.y });
  });
})();


/* 半手操的拖曳（手機）：戰鬥畫面任何地方按住拖，搖桿出現在手指下；沒拖就放開＝點地面走過去（上面的 click） */
let _halfDragAt = 0;
(function halfManualDrag() {
  let st = null;
  const DEAD = 8, MAX = 46;
  const end = e => {
    if (!st || (e && e.pointerId !== st.pid)) return;
    if (st.el) { st.el.remove(); _halfDragAt = Date.now(); bossManualSetDir(null); }
    st = null;
  };
  document.addEventListener('pointerdown', e => {
    const scene = e.target && e.target.closest && e.target.closest('#battle-scene');
    if (!scene || st || e.pointerType === 'mouse' || !halfManual() || e.target.closest('button, a, input, .battle-buffs, .ally-side-row')) return;
    st = { pid: e.pointerId, x: e.clientX, y: e.clientY, scene, el: null };
  });
  document.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.pid) return;
    if (!halfManual()) { end(); return; }
    const x = e.clientX - st.x, y = e.clientY - st.y, d = Math.hypot(x, y);
    if (!st.el) {
      if (d <= DEAD) return;
      const r = st.scene.getBoundingClientRect();
      st.el = document.createElement('div');
      st.el.className = 'manual-stick active half-stick';
      st.el.innerHTML = '<div class="manual-stick-knob"></div>';
      Object.assign(st.el.style, { left: (st.x - r.left - 62) + 'px', top: (st.y - r.top - 62) + 'px' });
      st.scene.appendChild(st.el);
    }
    const k = Math.min(1, MAX / Math.max(1, d));
    st.el.firstElementChild.style.transform = `translate(${x * k}px, ${y * k}px)`;
    bossManualSetDir(d > DEAD ? { x: x / d, y: y / d } : null);
  });
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
})();
/* 手操點怪（使用者 2026-11-22：指定不到想打的那隻）：怪常常貼在角色、隊友身上，最上層是他們的圖，
   只看 e.target 會被當成點地面。改成往下翻這個點底下有沒有怪；都沒有就找 36px 內最近的一隻（手指點不準） */
function manualSlotAt(x, y) {
  const hit = document.elementsFromPoint(x, y).map(el => el.closest && el.closest('.monster-slot:not(.dying):not(.hunt-show)')).find(Boolean);
  if (hit) return hit;
  let best = null, bd = 36;
  document.querySelectorAll('#battle-scene .monster-slot:not(.dying):not(.hunt-show)').forEach(s => {
    const img = s.querySelector('img') || s;
    const r = img.getBoundingClientRect();
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (d < bd) { bd = d; best = s; }
  });
  return best;
}
/* ---------------- 手操介面（使用者 2026-11-17）----------------
   戰鬥畫面左上：🎮 手操／⏸ 放置切換，手操時多四顆分頁鈕（點了從旁邊／下方拉出抽屜）。
   手操時分頁收起、戰鬥畫面放大；右下大圈攻擊＋四顆技能（自動戰鬥 4 格），觸控裝置左下有搖桿。
   電腦：WASD 移動、空白鍵攻擊、1～4 技能、點地面走過去、點怪改打牠。 */
function manualHudShouldShow() {
  return !!state && !shipOn() && !state.travel && !state.gvg && typeof isInTown === 'function' && !isInTown();
}
function pickManualMode(mode) {
  const was = state.manualPlay;
  setManualPlay(mode);
  if (mode === 'half' && was !== 'half') showToast('半手操：自動打怪，紅圈要自己躲；要離開請切回放置');
  if (state.manualPlay !== true) closeManualDrawer();
  syncManualHud();
}
/* 觀戰（使用者 2026-11-22）：放置模式也能像手操那樣把底部資料收起來，戰鬥畫面放大，只看角色自己打。
   版面跟手操同一套（body.manual-play），只是沒有搖桿與按鈕；戰鬥訊息預設收起來，選單從上方的分頁鈕叫出來 */
function toggleWatchMode() {
  state.watchMode = !state.watchMode;
  if (state.watchMode) state.manualLogOff = true;
  else closeManualDrawer();
  saveGame();
  syncManualHud();
}
function openManualDrawer(group) {
  openTabGroup(group);
  document.body.classList.add('manual-drawer');
}
function closeManualDrawer() { document.body.classList.remove('manual-drawer'); }
function manualSkillPress(i, ground) {
  const why = manualCastSlot(i, ground && manualSlotAim(i) ? ground : undefined);
  if (why) {
    const b = document.querySelector(`#manual-pad .manual-sk[data-i="${i}"]`);
    if (b) { b.dataset.why = why; b.classList.remove('deny'); void b.offsetWidth; b.classList.add('deny'); }
  }
  syncManualHud();
}
/* 範圍技瞄準：按住技能鈕拖曳＝落點（拖到底＝射程邊緣），放開施放；點一下照舊打目標。
   電腦按 1～4：滑鼠在戰鬥畫面上就放在滑鼠位置。座標＝格，玩家為原點（跟點地面移動同一套換算） */
let manualMouse = null;   // 滑鼠在戰鬥畫面上的位置（% 座標），離開就 null
document.addEventListener('mousemove', e => {
  const scene = document.getElementById('battle-scene');
  if (!scene || !e.target || !e.target.closest || !e.target.closest('#battle-scene')) { manualMouse = null; return; }
  const r = scene.getBoundingClientRect();
  manualMouse = { px: (e.clientX - r.left) / r.width * 100, py: (e.clientY - r.top) / r.height * 100 };
});
function manualMouseGround() {
  if (!manualMouse) return null;
  return { x: (manualMouse.px - bfPlayer.x) / BF_CELL_X - bfWorldLag.x, y: (manualMouse.py - bfPlayer.y) / BF_CELL_Y - bfWorldLag.y };
}
// 引擎座標（格）→ 畫面 %
function manualGroundPoint(x, y) {
  return { x: bfPlayer.x + (x + bfWorldLag.x) * BF_CELL_X, y: bfPlayer.y + (y + bfWorldLag.y) * BF_CELL_Y };
}
function manualAimDraw(aim, ground) {
  const scene = document.getElementById('battle-scene');
  let ring = document.getElementById('manual-aim-range'), dot = document.getElementById('manual-aim');
  if (!aim) { if (ring) ring.remove(); if (dot) dot.remove(); return; }
  if (!ring) { ring = document.createElement('div'); ring.id = 'manual-aim-range'; scene.appendChild(ring); }
  if (!dot) { dot = document.createElement('div'); dot.id = 'manual-aim'; scene.appendChild(dot); }
  const c = manualGroundPoint(0, 0), p = manualGroundPoint(ground.x, ground.y);
  Object.assign(ring.style, { left: c.x + '%', top: c.y + '%', width: aim.range * 2 * BF_CELL_X + '%', height: aim.range * 2 * BF_CELL_Y + '%' });
  Object.assign(dot.style, { left: p.x + '%', top: p.y + '%', width: (aim.radius * 2 + 1) * BF_CELL_X + '%', height: (aim.radius * 2 + 1) * BF_CELL_Y + '%' });
}
const MANUAL_AIM_DRAG_PX = 90;   // 拖這麼遠＝射程邊緣
function manualBindSkillBtn(b) {
  const i = +b.dataset.i;
  let drag = null;
  const groundOf = e => {
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    const k = Math.min(1, Math.hypot(dx, dy) / MANUAL_AIM_DRAG_PX) * drag.aim.range / Math.max(1, Math.hypot(dx, dy));
    return { x: dx * k, y: dy * k };
  };
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    const aim = manualSlotAim(i);
    if (!aim) { manualSkillPress(i); return; }
    drag = { aim, x0: e.clientX, y0: e.clientY, moved: false, pid: e.pointerId };
    try { b.setPointerCapture(e.pointerId); } catch (_) {}
  });
  b.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 10) drag.moved = true;
    if (drag.moved) manualAimDraw(drag.aim, groundOf(e));
  });
  b.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const g = drag.moved ? groundOf(e) : null;
    drag = null;
    manualAimDraw(null);
    manualSkillPress(i, g);
  });
  b.addEventListener('pointercancel', () => { drag = null; manualAimDraw(null); });
}
/* 戰鬥畫面左上的堆疊列（使用者 2026-11-18）：手操列、活動（道館／大賽／攻城）依序排，
   放不下就換行，不再各自絕對定位疊在一起。右邊留給狀態圖示 */
function bfTopStack(scene) {
  let el = document.getElementById('bf-top-stack');
  if (!el) { el = document.createElement('div'); el.id = 'bf-top-stack'; el.className = 'bf-top-stack'; scene.appendChild(el); }
  return el;
}
function toggleManualLog() {
  state.manualLogOff = !state.manualLogOff;
  saveGame();
  syncManualHud();
}
/* 浮動搖桿（使用者 2026-11-18）：左半邊任何地方按下，搖桿就出現在手指下；
   沒拖動就放開＝點一下，照舊轉給底下的怪（改打）或地面（走過去） */
function manualBindStick(zone) {
  const stick = zone.querySelector('#manual-stick'), knob = stick.firstElementChild;
  let st = null;
  const rest = () => { stick.style.left = ''; stick.style.top = ''; stick.style.bottom = ''; stick.classList.remove('active'); knob.style.transform = ''; };
  const move = e => {
    let x = e.clientX - st.cx, y = e.clientY - st.cy;
    const max = stick.offsetWidth / 2 - 14, d = Math.hypot(x, y);
    if (d > 10) st.moved = true;
    if (d > max) { x *= max / d; y *= max / d; }
    knob.style.transform = `translate(${x}px, ${y}px)`;
    bossManualSetDir(d > 8 ? { x: x / Math.max(1, Math.hypot(x, y)), y: y / Math.max(1, Math.hypot(x, y)) } : null);
  };
  zone.addEventListener('pointerdown', e => {
    if (st) return;
    e.preventDefault();
    const zr = zone.getBoundingClientRect(), half = stick.offsetWidth / 2;
    st = { pid: e.pointerId, cx: e.clientX, cy: e.clientY, moved: false };
    Object.assign(stick.style, { left: (e.clientX - zr.left - half) + 'px', top: (e.clientY - zr.top - half) + 'px', bottom: 'auto' });
    stick.classList.add('active');
    try { zone.setPointerCapture(e.pointerId); } catch (_) {}
  });
  zone.addEventListener('pointermove', e => { if (st && e.pointerId === st.pid) move(e); });
  const end = e => {
    if (!st || e.pointerId !== st.pid) return;
    const tap = !st.moved && e.type === 'pointerup';
    st = null;
    bossManualSetDir(null);
    rest();
    if (!tap) return;
    zone.style.pointerEvents = 'none';
    const under = document.elementFromPoint(e.clientX, e.clientY);
    zone.style.pointerEvents = '';
    if (under) under.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: e.clientX, clientY: e.clientY }));
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}
const BF_MODES = [['false', '放置', '自動找怪、自動放技能、自動閃避'], ['half', '半手操', '自動打怪，自己走位、自己躲紅圈：手機拖曳畫面，電腦點地面或 WASD'], ['true', '手操', '全部自己來：WASD／搖桿移動、空白鍵攻擊、1～4 放技能']];
function ensureManualHud(scene) {
  if (document.getElementById('manual-pad')) return;
  const bar = document.createElement('div');
  bar.className = 'bf-manual-bar';
  bar.innerHTML = `<span class="bf-mode" id="bf-mode" onclick="event.stopPropagation()">${BF_MODES.map(([v, n, tip]) => `<button class="bf-manual-btn" data-mode="${v}" title="${tip}" onclick="event.stopPropagation();pickManualMode(${v === 'half' ? "'half'" : v})">${n}</button>`).join('')}</span>
    <button class="bf-manual-btn" id="bf-watch-toggle" onclick="event.stopPropagation();toggleWatchMode()"></button>
    <button class="bf-manual-btn" id="bf-zoom-toggle" onclick="event.stopPropagation();cycleBfZoom()" title="戰鬥畫面視野：近／中／遠（拉遠看得到更大範圍，角色和怪跟著變小）"></button>
    <button class="bf-manual-btn" id="bf-sit-toggle" onclick="event.stopPropagation();uiToggleSit()"></button>
    <span class="bf-manual-tabs">${[['fight', '打怪'], ['grow', '升級'], ['gear', '物品'], ['social', '收集']]
      .map(([g, n]) => `<button class="bf-manual-btn" onclick="event.stopPropagation();openManualDrawer('${g}')">${n}</button>`).join('')}
      <button class="bf-manual-btn" id="bf-manual-log" onclick="event.stopPropagation();toggleManualLog()" title="顯示／收起戰鬥訊息">💬</button></span>`;
  bfTopStack(scene).appendChild(bar);
  const pad = document.createElement('div');
  pad.id = 'manual-pad';
  pad.className = 'manual-pad';
  const KEY = ['1', '2', '3', '4'];
  pad.innerHTML = `<div class="manual-stick-zone" id="manual-stick-zone"><div class="manual-stick" id="manual-stick"><div class="manual-stick-knob"></div></div></div>
    <div class="manual-actions">
      <button class="manual-atk" id="manual-atk" title="攻擊（空白鍵）">⚔️<small>Space</small></button>
      ${KEY.map((k, i) => `<button class="manual-sk" data-i="${i}" title="技能欄第 ${i + 1} 格（${k}）"><span class="manual-sk-ico"></span><span class="manual-sk-cd"></span><small>${k}</small></button>`).join('')}
    </div>`;
  scene.appendChild(pad);
  const stop = e => e.stopPropagation();
  pad.addEventListener('click', stop);
  pad.addEventListener('contextmenu', e => e.preventDefault());   // 長按不跳選單、不反白
  pad.querySelector('#manual-atk').addEventListener('pointerdown', e => { e.preventDefault(); manualAttack(); syncManualHud(); });
  pad.querySelectorAll('.manual-sk').forEach(manualBindSkillBtn);
  manualBindStick(pad.querySelector('#manual-stick-zone'));
}
function syncManualHud() {
  const scene = document.getElementById('battle-scene');
  if (!scene || !state) return;
  ensureManualHud(scene);
  const show = manualHudShouldShow();
  const on = show && typeof manualActive === 'function' && manualActive();
  const watch = show && !on && !!state.watchMode;   // 觀戰：放置版的全畫面
  document.body.classList.toggle('manual-play', on || watch);
  if ((on || watch) && _logStale.has('main')) { _logDirty = true; renderLogNow(); }   // 主紀錄可能還沒畫
  document.body.classList.toggle('watch-play', watch);
  document.body.classList.toggle('manual-log-off', (on || watch) && !!state.manualLogOff);
  fitBattleSceneHeight();   // 手操、觀戰的戰鬥畫面高度自己算，一般畫面對齊狀態圖示
  if (!on && !watch && document.body.classList.contains('manual-drawer')) document.body.classList.remove('manual-drawer');
  const wt = document.getElementById('bf-watch-toggle');
  if (wt) {
    wt.classList.toggle('hidden', on);
    const wl = watch ? '↩ 一般' : '📺 觀戰';
    if (wt.textContent !== wl) { wt.textContent = wl; wt.title = watch ? '回到一般畫面' : '放置中把下方資料收起來，只看戰鬥'; }
  }
  // 城鎮裡只留視角切換（使用者 2026-12-13），手操、觀戰、分頁照舊藏起來
  const zoomOnly = !show && !!state && !state.travel && !state.gvg && typeof isInTown === 'function' && isInTown();
  const bar = scene.querySelector('.bf-manual-bar');
  bar.classList.toggle('hidden', !show && !zoomOnly);
  bar.classList.toggle('zoom-only', zoomOnly);
  syncBfZoomBtn();
  syncSitBtn();
  const half = show && halfManual();
  scene.classList.toggle('half-manual', half);
  const mode = on ? 'true' : half ? 'half' : 'false';
  document.querySelectorAll('#bf-mode button').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  const pad = document.getElementById('manual-pad');
  pad.classList.toggle('hidden', !on);
  if (!on) return;
  const slots = autoSkillSlots(state.autoSkillConfig);
  pad.querySelectorAll('.manual-sk').forEach(b => {
    const i = +b.dataset.i, sl = slots[i];
    const sk = sl && sl.skillId && findSkillForUse(sl.skillId);
    const lv = sk && autoSlotLv(sl, sk);
    const id = lv ? sk.id : '';
    if (b.dataset.sk !== id) {
      b.dataset.sk = id;
      b.querySelector('.manual-sk-ico').innerHTML = id ? skillIconHtml(sk) : '';
      b.title = id ? `${sk.name} Lv${lv}（${i + 1}）` : `技能欄第 ${i + 1} 格是空的：到「自動戰鬥」設定`;
    }
    const cd = id ? (state.cooldowns || {})[id] || 0 : 0;
    const cdTxt = cd > 0 ? (cd >= 10000 ? Math.ceil(cd / 1000) : (cd / 1000).toFixed(1)) : '';
    const cdEl = b.querySelector('.manual-sk-cd');
    if (cdEl.textContent !== cdTxt) cdEl.textContent = cdTxt;
    // 轉圈遮罩：冷卻剛開始＝整圈暗，順時針褪掉（總長取這輪冷卻看到的最大值）
    b._cdMax = cd > 0 ? Math.max(b._cdMax || 0, cd) : 0;
    cdEl.style.setProperty('--cd', cd > 0 ? (cd / b._cdMax * 360).toFixed(1) + 'deg' : '0deg');
    b.classList.toggle('empty', !id);
    b.classList.toggle('dim', !!id && (cd > 0 || state.sp < skillSpCost(sk, lv)));
    b.classList.toggle('queued', state._manualQueued === i);
  });
  document.getElementById('manual-atk').classList.toggle('on', !!state._manualChase && !!manualTarget());
  document.getElementById('bf-manual-log').classList.toggle('on', !state.manualLogOff);
}

/* T52 獵鷹外觀（使用者 2026-11-13）：學了馴鷹術的人（玩家、隊友）身邊有一隻獵鷹在肩上拍翅；
   閃電衝擊（含普攻觸發）與獵鷹突擊時飛到目標身上、播攻擊動作再飛回。
   圖集 images/mob_anim/falcon.png（grf 的 몬스터/매.spr 方向 1＝朝左側面；待機 8 格＋俯衝 1 格），朝右時水平翻轉。 */
const FALCON_STRIKE_MS = 700, FALCON_SCALE = 0.7, FALCON_HEAD_PX = 82;   // 角色腳底到頭頂約 82px
function falconFrameStyle(act, t, key) {
  key = key || 'falcon';
  const d = MOB_ANIM && (MOB_ANIM[key] || MOB_ANIM.falcon);
  if (d && !MOB_ANIM[key]) key = 'falcon';
  if (!d) return null;
  mobAnimEnsureRows(d);
  const a = d.actions[act] || d.actions.idle;
  const f = a.start + Math.floor(t / (a.delay || 100)) % a.frames;
  const w = d.cell[0] * FALCON_SCALE, h = d.cell[1] * FALCON_SCALE;
  return { w, h, ax: d.anchor[0] * FALCON_SCALE, ay: d.anchor[1] * FALCON_SCALE,
    bg: `url(${MOB_ANIM_DIR}${key}.png?v=${d.v}) ${-(f % d.cols) * w}px ${-Math.floor(f / d.cols) * h}px / ${d.cols * w}px ${d._rows * h}px no-repeat` };
}
function syncFalcons(faceRight) {
  const scene = document.getElementById('battle-scene');
  if (!scene || !state) return;
  const now = gameNow();
  const { w: W, h: H } = bfClient(scene);   // 偏移用像素算，畫面高度不同（手機 280px）時位置才一致
  const members = [{ k: 'p', m: state, pos: bfPlayer }];
  (state.allies || []).forEach((a, i) => { if (a && !a._downed && allyOnThisMap(a) && bfAllyPos[i]) members.push({ k: 'a' + i, m: a, pos: bfAllyPos[i] }); });
  const keep = new Set();
  members.forEach(({ k, m, pos }) => {
    if (!((m.learnedSkills || {}).ht_falcon > 0) || !m.falconRent) return;   // 獵鷹用租的（租借服務員）
    const fkey = m.jobId === 'sniper' ? 'falcon2' : 'falcon';   // 狙擊之王的獵鷹外觀不同（매2）
    keep.add(k);
    let el = document.getElementById('bf-falcon-' + k);
    if (!el) { el = document.createElement('div'); el.id = 'bf-falcon-' + k; el.className = 'bf-falcon'; scene.appendChild(el); }
    const side = faceRight ? 1 : -1;
    /* 角色身後的上方（朝左時在右上角），整隻在頭頂以上不跟頭重疊：獵鷹圖的底緣＝頭頂（腳底往上 FALCON_HEAD_PX） */
    const fsI = falconFrameStyle('idle', now, fkey);
    if (!fsI) return;
    const home = { x: pos.x / 100 * W - side * (10 + fsI.w / 2), y: pos.y / 100 * H - FALCON_HEAD_PX - (fsI.h - fsI.ay) + Math.sin(now / 260) * 2 };
    let at = home, act = 'idle', faceR = faceRight;
    const st = m._falconStrike;
    const mon = st && now - st.at < FALCON_STRIKE_MS && (state.monsters || []).find(x => x.id === st.monId);
    if (mon && Number.isFinite(mon.bx)) {
      const k2 = (now - st.at) / FALCON_STRIKE_MS;          // 0→0.4 飛去、0.4→0.6 攻擊、0.6→1 飛回
      const tgt = { x: mon.bx / 100 * W, y: mon.by / 100 * H - 40 };
      const f = k2 < 0.4 ? k2 / 0.4 : k2 < 0.6 ? 1 : 1 - (k2 - 0.6) / 0.4;
      at = { x: home.x + (tgt.x - home.x) * f, y: home.y + (tgt.y - home.y) * f - Math.sin(f * Math.PI) * 24 };
      act = k2 >= 0.35 && k2 < 0.65 ? 'attack' : 'idle';
      faceR = k2 < 0.6 ? tgt.x >= home.x : tgt.x < home.x;   // 朝飛行方向
    }
    const fs = falconFrameStyle(act, now, fkey);
    if (!fs) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.width = fs.w + 'px'; el.style.height = fs.h + 'px';
    el.style.background = fs.bg;
    // 圖集是朝左的側面（매.spr 方向 1），朝右就水平翻轉，錨點跟著鏡像
    el.style.transform = faceR ? 'scaleX(-1)' : '';
    el.style.left = (at.x - (faceR ? fs.w - fs.ax : fs.ax)) + 'px';
    el.style.top = (at.y - fs.ay) + 'px';
  });
  scene.querySelectorAll('.bf-falcon').forEach(el => { if (!keep.has(el.id.replace('bf-falcon-', ''))) el.remove(); });
}

/* 箭矢飛行（使用者 2026-12-07：照原型 proto/pvptower 那一版）：拿弓普攻時，一條淡金色短線
   從角色胸口直線飛到目標身上，飛 0.2 秒，抵達時剛好結算傷害。目標在動就每幀追它的位置。 */
const ARROW_FLY_MS = 200;
function arrowAnchor(el, scene, upRatio) {
  const r = el.getBoundingClientRect(), s = scene.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2 - s.left, y: r.bottom - r.height * upRatio - s.top };
}
function playArrowShot(tgt, ms) {
  if (typeof needsAmmo !== 'function' || !needsAmmo() || !(getAmmoCount() > 0)) return;
  const scene = document.getElementById('battle-scene');
  if (!scene || !tgt) return;
  const fly = Math.min(ARROW_FLY_MS, ms);
  setTimeout(() => {
    // 從畫出來的角色身體中段射出（外框比角色高，用外框會變成從頭上飛）
    const ps = ['player-transform', 'player-paper', 'player-img'].map(id => document.getElementById(id))
      .find(e => e && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden') || document.getElementById('player-sprite');
    const slotEl = () => { const sl = document.getElementById('monster-slot-' + tgt.id); return sl && (sl.querySelector('img') || sl); };
    if (!ps || !slotEl()) return;
    const from = arrowAnchor(ps, scene, ps.id === 'player-sprite' ? 0.3 : 0.45);
    if (!from) return;
    const el = document.createElement('div');
    el.className = 'bf-arrow';
    scene.appendChild(el);
    const start = performance.now();
    let to = from;
    const step = now => {
      const k = Math.min(1, (now - start) / fly);
      const cur = slotEl();
      to = (cur && arrowAnchor(cur, scene, 0.5)) || to;
      const x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k;
      const ang = Math.atan2(to.y - from.y, to.x - from.x);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${ang.toFixed(3)}rad)`;
      if (k < 1) requestAnimationFrame(step); else el.remove();
    };
    requestAnimationFrame(step);
  }, Math.max(0, ms - fly));
}

/* 寵物跟隨（使用者 2026-11-23：比照正版 RO，出戰的寵物實際跟在身邊）。
   只是外觀：不參戰、怪不打牠。用怪物的動畫圖集（images/mob_anim），站在角色身後稍低處；
   角色在走（背景在捲）或換邊時播走路，其餘待機。圖集是朝左的側面，朝右就水平翻轉。
   放在 .player-area 裡（z-index 1），排在玩家後面。 */
const PET_BACK = 9, PET_DOWN = 3;   // 身後幾 %、往下幾 %（場景座標）
const PET_MAX_H = 60;               // 大隻的寵物（七彩大嘴鳥…）封頂高度（px）
const bfPet = { pos: null, last: 0, act: '', t0: 0, faceR: true };
/* 畫寵物的一格（自己的寵物、主城真人的寵物共用）；同一格不重畫。回傳縮放與寬 */
function petDrawFrame(el, d, animKey, act, t) {
  const a = d.actions[act];
  const delay = (a.delay || 100) * (act === 'walk' ? 2.4 : 1);   // 跟戰場上的怪同一個走路節奏
  const f = a.start + Math.floor(t / delay) % a.frames;
  const k = Math.min(MOB_PX_SCALE, PET_MAX_H / d.fit[1]);
  const w = d.cell[0] * k, h = d.cell[1] * k;
  const key = animKey + ':' + k.toFixed(3) + ':' + f;
  if (el._k !== key) {
    el._k = key;
    el.style.width = w.toFixed(1) + 'px'; el.style.height = h.toFixed(1) + 'px';
    el.firstChild.style.background = `url(${MOB_ANIM_DIR}${animKey}.png?v=${d.v}) ${(-(f % d.cols) * w).toFixed(1)}px ${(-Math.floor(f / d.cols) * h).toFixed(1)}px / ${(d.cols * w).toFixed(1)}px ${(d._rows * h).toFixed(1)}px no-repeat`;
  }
  return { k, w };
}
function syncPet(faceRight, playerWalking) {
  const area = document.querySelector('#battle-scene .player-area');
  if (!area || !state) return;
  let el = document.getElementById('bf-pet');
  const ps = state.pets;
  const def = ps && ps.active && MONSTERS[ps.active];
  const rec = def && ps.list.find(x => x.id === ps.active);
  // 戴了飾品：有戴裝圖就換圖（images/mob_anim/<圖編號>_acc.png），沒有就在名字前面放飾品圖示
  const accKey = rec && rec.acc && MOB_ANIM && MOB_ANIM[def.imgId + '_acc'] ? def.imgId + '_acc' : null;
  const animKey = def ? (accKey || String(def.imgId)) : '';
  const d = def && MOB_ANIM && MOB_ANIM[animKey];
  if (!d || !d.actions || state.hp <= 0) { if (el) el.remove(); bfPet.pos = null; return; }
  mobAnimEnsureRows(d);
  if (!el) {
    el = document.createElement('div'); el.id = 'bf-pet'; el.className = 'bf-pet';
    el.innerHTML = '<div class="bf-pet-img"></div><div class="bf-pet-name"></div>';   // 名字跟正版一樣標在腳下，免得跟同種的怪搞混
    area.appendChild(el);
  }
  const pname = (rec && rec.name) || ((typeof PETS_BY_ID !== 'undefined' && PETS_BY_ID[ps.active]) || def).name;
  const nameEl = el.lastChild;
  const badge = rec && rec.acc && !accKey ? rec.acc : '';
  if (nameEl.dataset.k !== pname + '|' + badge) {
    nameEl.dataset.k = pname + '|' + badge;
    nameEl.innerHTML = (badge ? `<img class="bf-pet-acc" src="${itemImgSrc(badge)}" alt="" onerror="this.remove()">` : '') + shopEsc(pname);
  }
  const now = gameNow();
  const dt = bfPet.last ? Math.min(0.12, (now - bfPet.last) / 1000) : 0;
  bfPet.last = now;
  const side = faceRight ? 1 : -1;
  const back = PET_BACK + (cartStyleOf(state) ? 34 * bfZoomLevel().z / (bfClient(document.getElementById('battle-scene')).w || 400) * 100 : 0);   // 有手推車就跟在車後面
  const goal = { x: bfClamp(bfPlayer.x - side * back, 3, 97), y: bfClamp(bfPlayer.y + PET_DOWN, 8, 97) };
  if (!bfPet.pos || Math.hypot(goal.x - bfPet.pos.x, goal.y - bfPet.pos.y) > 40) bfPet.pos = goal;
  const st = dt ? bfStep(bfPet.pos, goal, dt) : { x: bfPet.pos.x, y: bfPet.pos.y, moved: false };
  const dx = st.x - bfPet.pos.x;
  bfPet.pos = { x: st.x, y: st.y };
  const act = (playerWalking || st.moved) && d.actions.walk ? 'walk' : mobLoopAct(d);
  if (act !== bfPet.act) { bfPet.act = act; bfPet.t0 = now; }
  bfPet.faceR = st.moved && Math.abs(dx) > 0.01 ? dx > 0 : faceRight;
  const { k, w } = petDrawFrame(el, d, animKey, act, now - bfPet.t0);
  const img = el.firstChild;
  const local = sceneToLocal(area, bfPet.pos.x, bfPet.pos.y);
  if (!local) return;
  const ax = d.anchor[0] * k, ay = d.anchor[1] * k;
  img.style.transform = bfPet.faceR ? 'scaleX(-1)' : '';
  const left = local.x - (bfPet.faceR ? w - ax : ax);
  el.style.left = left.toFixed(1) + 'px';
  el.style.top = (local.y - ay).toFixed(1) + 'px';
  nameEl.style.left = (local.x - left).toFixed(1) + 'px';   // 名字置中在腳底（錨點），翻面也不跟著鏡像
  nameEl.style.top = (ay + 2).toFixed(1) + 'px';
}


/* 虛擬對手的紙娃娃動畫（T51 第 5 期；使用者 2026-11-13：要有攻擊動畫）。每幀由 layoutBattlefield 呼叫：
   在走＝走路（側面）；走到射程內或正在蓄力紅圈＝攻擊（一輪動作照對手的攻擊間隔）；其他＝備戰。一律面向玩家。 */
function vfoeDollDraw(canvas, mon, moved, arrived) {
  const d = MONSTERS[mon.defId];
  if (!d || !d.look || typeof paperdollPartsFor !== 'function') return;
  if (!canvas._parts) {
    canvas._parts = paperdollPartsFor(d.look);
    if (!canvas._parts) return;
    layoutPaperdoll(canvas, canvas._parts, ALLY_CHAR_H, 16);
  }
  const parts = canvas._parts;
  const pick = (...acts) => acts.find(a => paperdollFrameCount(parts[0], a)) || 'idle';
  const atkAct = allyAttackAct(parts);
  // 隊伍對戰的代理怪（攻城守城方）：只在敵方世界真的出手時播一輪，照他的攻速（actor_battle.js 帶 _swingAt／_swingMs）
  const now = gameNow();
  const swingMs = mon._swingMs || 600;
  const proxySwing = d.actorProxy && (mon._casting || now - (mon._swingAt || 0) < swingMs);
  const attacking = !moved && (d.actorProxy ? proxySwing : (arrived || !!mon._bossCast));
  const act = moved ? pick('walk_s', 'walk') : attacking ? atkAct : pick('ready_s', 'idle_s', 'idle');
  const n = paperdollFrameCount(parts[0], act) || 1;
  const delay = attacking ? Math.max(60, (d.actorProxy ? swingMs / 1000 : (d.atkInterval || 1.5)) * 1000 / n)
    : ((window.PAPERDOLL.delay && window.PAPERDOLL.delay[act]) || 100);
  const frame = attacking && d.actorProxy && !mon._casting ? Math.min(n - 1, Math.floor((now - (mon._swingAt || 0)) / delay))
    : Math.floor(now / delay) % n;
  const rel = mon.bx - bfPlayer.x;
  if (Math.abs(rel) > 2 || canvas._faceRight == null) canvas._faceRight = rel < 0;   // 玩家在左邊就朝左
  const faceRight = canvas._faceRight;
  if (canvas._plFrame === frame && canvas._plAct === act && canvas._face === faceRight) return;
  refitPaperdoll(canvas, parts);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const res = drawPaperdollFrame(ctx, parts, act, frame, canvas._ox || 0, canvas._oy || 0);
  if (res && res.ready) { canvas._plFrame = frame; canvas._plAct = act; canvas._face = faceRight; }
  applyPaperTransform(canvas, facingFlip(act, faceRight));
}


/* ---------------- 吉芬魔法大賽（T51 第 6 期） ---------------- */
function gmtNpcPanelHtml(n, back) {
  const coin = getItemQty(GMT_COIN);
  const last = state.gmtLast;
  const why = gmtBlockReason();
  /* 兌換併進報名處（使用者 2026-12-05：兌換是大賽的一部分，不另外一位 NPC） */
  const rows = GMT_SHOP.map(e => {
    const it = ITEMS[e.item];
    return `<div class="town-npc-card">
      <img class="shop-item-icon" src="${itemImgSrc(e.item)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="town-npc-name"><button type="button" class="wh-info-btn" aria-label="看完整說明" onclick="showItemInfo(event,'${e.item}')">ⓘ</button>${shopEsc(it.name)}</div>
      <div class="gmt-price">💰 ${e.price}</div>
      <button class="btn-small" ${coin < e.price ? 'disabled' : ''} onclick="gmtBuy('${e.item}');openTownNpc('${n.id}')">兌換</button></div>`;
  }).join('');
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🏟️ ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">歡迎參加吉芬魔法大賽！一輪一場，連續打贏 13 輪就是冠軍。</div>
    <ul class="gmt-rules">
      <li>入場：基本等級 ${GMT_ENTRY_LV} 以上，每個角色每天 1 次</li>
      <li>只能單人參加，隊友會留在主城等你</li>
      <li>對手是官方大賽怪物：雅樂西（Lv90）、狄歐艾瑞默司…準決賽（狄瓦伊或培坎納比恩）、決賽潘利爾（Lv160），全部 1 對 1，數值照官方</li>
      <li>掉落照官方：前 12 關有 0.01% 掉落對手的卡片；決賽潘利爾另有潘利爾卡片、弱化的潘利爾卡片、舊紫色箱</li>
      <li>每關限時 3 分鐘（準決賽、決賽 5 分鐘），總時限 30 分鐘；第 3、6、9、12 關後治療師補滿；倒下或離開競技場就結束</li>
      <li>硬幣照官方：第 1 關 1 枚…第 10 關 10 枚、之後 15／20／20 枚（全破 110 枚）；第一次全破送 ${GMT_FIRST_CLEAR_POINTS} 商城點數</li>
    </ul>
    <div class="gmt-stat">最佳紀錄：第 ${state.gmtBest || 0} 輪　硬幣：${coin} 枚${last ? `　上次：第 ${last.cleared} 輪、${last.coins} 枚` : ''}</div>
    <button class="btn-small" ${why ? `disabled title="${shopEsc(why)}"` : ''} onclick="gmtEnter();renderMapTab()">報名參加</button>
    ${why ? `<div class="ab-info-text">${shopEsc(why)}</div>` : ''}
    <h4 class="town-npc-title">💰 硬幣兌換</h4>
    <div class="town-npc-say">你有 <b>${coin}</b> 枚。12 精煉方塊：穿著吉芬魔法袍或披肩時使用，直接精煉到 +12。</div>
    <div class="town-npc-list">${rows}</div></div>`;
}
/* 攻城戰管理員（T55 單機版）：三座城的城主、戰力、攻城、守城隊伍、戰報 */
function gvgNpcPanelHtml(n, back) {
  const L = gvgLocal();
  const myPower = gvgSnapPower(snapshotParty());
  const fmtT = ms => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const rows = GVG_CASTLES.map(d => {
    const c = L.castles[d.id];
    const mine = c.owner.kind === 'player';
    const pw = gvgCastlePower(d.id);
    const why = gvgBlockReason(d.id);
    const team = mine && c.owner.snap ? c.owner.snap.members.map(m => `${shopEsc((JOB_TREE[m.jobId] || {}).name || m.jobId)} Lv${m.baseLevel}`).join('、') : '';
    const odds = !mine ? Math.round(gvgDefendChance(myPower, pw) * 100) : 0;
    return `<div class="gvg-castle${mine ? ' mine' : ''}">
      <div class="gvg-castle-head"><b>🏰 ${d.name}</b>　<span class="dim">守方 Lv${d.lv}${d.trans ? ' 進階二轉' : ' 二轉'}・精煉 +${d.refine}・結算 💎${d.points}＋${(d.gold / 10000).toLocaleString()} 萬 z</span></div>
      <div>城主：<b>${shopEsc(gvgGuildLabel(c.owner.guild))}</b>${mine ? ' <span class="gvg-mine">你的城</span>' : ''}　<span class="dim">${fmtT(c.since)} 起</span></div>
      <div>守城戰力 <b>${pw.toLocaleString()}</b>${mine ? `　守城隊伍：${team}` : `　你的戰力 ${myPower.toLocaleString()}（${myPower >= pw ? '佔優' : '吃力'}）`}</div>
      ${mine ? `<div class="dim">下一次有人來攻：約 ${fmtT(c.nextRaidAt)}（守住的機率照戰力算）</div>` : ''}
      <div class="gvg-castle-btns">${mine
        ? `<button class="btn-small" onclick="gvgUpdateDefenseUi('${d.id}')" title="把守城隊伍換成你現在的隊伍">更新守城隊伍</button>`
        : `<button class="btn-small" ${why ? `disabled title="${shopEsc(why)}"` : ''} onclick="gvgEnter('${d.id}');renderMapTab()">攻城</button>`}</div>
    </div>`;
  }).join('');
  gvgSharedRefresh();
  const log = L.log.slice(0, 8).map(e => `<div class="gvg-log-row"><span class="dim">${fmtT(e.at)}</span> ${shopEsc(e.text)}</div>`).join('') || '<div class="dim">還沒有戰報。</div>';
  return `<div class="npc-shop gvg-panel"><div class="npc-shop-header">${back}<h3 class="panel-title">🏰 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">三座城都在 NPC 公會手上。打倒守城隊伍、打破華麗金屬，城就是你的。之後每 4 小時會有公會來攻，你的隊伍會留下來守（離線也照算）。</div>
    <div class="gvg-settle">⏰ 每天 ${GVG_SETTLE_HOUR}:00 結算：那時城是誰的，誰拿獎勵。三座城全帳號共用，獎勵一天一份，由結算時在線上、或之後第一個上線的角色領。下次結算 <b>${fmtT(L.nextSettleAt || gvgNextSettleAfter(gameNow()))}</b></div>
    <div class="gvg-guild">你的公會名：<input id="gvg-guild-name" maxlength="12" value="${shopEsc(gvgGuildName())}">
      <button class="btn-small" onclick="gvgRenameUi()">改名</button></div>
    ${GVG_SHARED_OPEN ? `<h4 class="town-npc-title">🌐 共有城（全服玩家搶同一座）</h4>
    <div id="gvg-shared">${gvgSharedCardHtml()}</div>
    <h4 class="town-npc-title">🏰 單機城</h4>` : ''}
    ${rows}
    <h4 class="town-npc-title">🔁 神器材料 3 換 1</h4>
    <div class="town-npc-say">三轉要交的神器材料抽到用不到的，拿任 3 個來，換 1 個你指定的。</div>
    <button class="btn-small" onclick="openMatExchange()">換神器材料</button>
    <ul class="gmt-rules">
      <li>先打城主的三人組（裝備、技能照城主的設定），打贏後華麗金屬出現；華麗金屬 HP 100，每下只扣 1</li>
      <li>角色互打的傷害 ×${GVG_DMG_RATE}；倒下就出局、沒有復活，三人全倒或 ${GVG_DEFENSE_LIMIT_MS / 60000} 分鐘到才算失敗</li>
      <li>戰力＝每人「有效血量 × 每秒輸出」開根號加總，只拿來估勝率</li>
    </ul>
    ${gldNpcHtml()}
    <h4 class="town-npc-title">📜 戰報</h4><div class="gvg-log">${log}</div>
    <label class="auto-toggle"><input type="checkbox" ${state.broadcastOff ? '' : 'checked'} onchange="state.broadcastOff=!this.checked;saveGame()"> 畫面上方顯示公告跑馬燈</label>
  </div>`;
}
/* 共有城卡片（js/gvg_shared.js）：城主、倒數、自己累積的佔領時間、挑戰按鈕 */
function gvgSharedCardHtml() {
  const d = GVG_SHARED, i = _gvgShared.info, now = gameNow();
  const fmtT = ms => { const t = new Date(ms); return `${t.getMonth() + 1}/${t.getDate()} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; };
  const why = gvgSharedBlockReason();
  const o = i && i.owner && i.owner.until > now ? i.owner : null;
  const mine = !!(o && o.mine);
  const hours = i ? i.unpaidMs / 3600000 : 0;
  const hist = i && i.history.length ? i.history.slice(-5).reverse().map(h => `<div class="gvg-log-row"><span class="dim">${fmtT(h.at)}</span> ${shopEsc(h.name)} 佔領</div>`).join('') : '';
  return `<div class="gvg-castle${mine ? ' mine' : ''}">
    <div class="gvg-castle-head"><b>🏰 ${d.name}</b>　<span class="dim">佔領每小時 💎${GVG_SHARED_HOUR_POINTS}＋${(GVG_SHARED_HOUR_GOLD / 10000).toLocaleString()} 萬 z，每天 ${GVG_SETTLE_HOUR}:00 結算</span></div>
    ${i ? `<div>城主：<b>${o ? shopEsc(o.name) : GVG_SHARED_GUARD}</b>${mine ? ' <span class="gvg-mine">你的城</span>' : ''}${o ? `　<span class="dim">${fmtT(o.since)} 起，最多守到 ${fmtT(o.until)}</span>` : `　<span class="dim">Lv${d.lv} 進階二轉・精煉 +${d.refine}</span>`}</div>
    ${hours > 0 ? `<div>你累積未結算：<b>${hours.toFixed(1)}</b> 小時（約 💎${Math.floor(hours * GVG_SHARED_HOUR_POINTS)}＋${Math.floor(hours * GVG_SHARED_HOUR_GOLD).toLocaleString()} z）</div>` : ''}` : ''}
    <div class="dim">同時只能一隊挑戰，一次最多 8 分鐘；失敗或中途離開，${GVG_SHARED_RETRY_MIN} 分鐘後才能再挑戰。守滿 ${GVG_SHARED_HOLD_H} 小時由${GVG_SHARED_GUARD}收回。</div>
    <div class="gvg-castle-btns">${mine ? '' : `<button class="btn-small" ${why ? `disabled title="${shopEsc(why)}"` : ''} onclick="gvgSharedEnterUi()">挑戰</button> `}<button class="btn-small ghost" ${gvgSharedToken() ? '' : 'disabled'} onclick="gvgSharedRefresh(true)">重新整理</button></div>
    ${why && !mine ? `<div class="ab-info-text">${shopEsc(why)}</div>` : ''}
    ${hist ? `<div class="gvg-log">${hist}</div>` : ''}
  </div>`;
}
function syncGvgSharedCard() {
  const el = document.getElementById('gvg-shared');
  if (el) el.innerHTML = gvgSharedCardHtml();
}
function gvgSharedEnterUi() {
  gvgSharedEnter().then(ok => { if (ok) renderMapTab(); else syncGvgSharedCard(); });
  syncGvgSharedCard();
}
/* 攻城戰鬥統計表（使用者 2026-12-12）：打贏打輸都跳。誰被誰用什麼打倒、每人總傷害與回復。資料見 js/gvg.js gvgLastStats */
function showGvgStats(st) {
  closeGvgStats();
  if (!st || !st.rows) return;
  // 塔一層打掉上千萬，手機的欄位放不下：滿百萬寫成萬、滿億寫成億
  const n = v => (st.kind !== 'tower' && st.kind !== 'wb') || !(v >= 1e6) ? (v || 0).toLocaleString() : v >= 1e8 ? (v / 1e8).toFixed(1) + '億' : Math.round(v / 1e4).toLocaleString() + '萬';
  const fate = r => {
    // 無盡之塔的怪：同一種併一列，寫剩幾隻
    if (r.guard) return '<span class="dim">護衛</span>';
    if (r.total) return r.left ? `<span class="gvg-st-down">剩 ${r.left}／${r.total} 隻${r.hpPct ? `・${r.hpPct}% 血` : ''}</span>` : '<span class="gvg-st-alive">✔ 清光</span>';
    const last = r.downs[r.downs.length - 1];
    const by = d => `被 <b>${shopEsc(d.by)}</b> 的「${shopEsc(d.what)}」打倒`;
    if (r.downN) return r.alive ? `<span class="gvg-st-alive">存活</span><span class="dim">（倒下 ${r.downN} 次都被扶起，最後一次${by(last)}）</span>`
      : `<span class="gvg-st-down">💀 ${by(last)}</span>${r.downN > 1 ? `<span class="dim">（之前被扶起 ${r.downN - 1} 次）</span>` : ''}`;
    return r.alive ? `<span class="gvg-st-alive">存活</span>${last ? `<span class="dim">（曾${by(last)}）</span>` : ''}`
      : last ? `<span class="gvg-st-down">💀 ${by(last)}</span>` : '<span class="gvg-st-down">💀 倒下</span>';
  };
  // 每一招的明細（使用者 2026-12-13：自動戰鬥不只放一招）：傷害、次數、擊倒、回復，大的排前面
  const skills = r => !(r.skills && r.skills.length) ? '' : `<tr class="gvg-st-sk"><td colspan="5">${r.skills.map(k => {
    const parts = [];
    if (k.dmg || !k.heal) parts.push(`${n(k.dmg)}<small>（${k.hits} 下${k.kills ? `，擊倒 ${k.kills}` : ''}）</small>`);
    if (k.heal) parts.push(`<span class="gvg-st-heal">回復 ${n(k.heal)}</span>`);
    return `<span class="gvg-st-chip"><b>${shopEsc(k.name)}</b> ${parts.join(' ')}</span>`;
  }).join('')}</td></tr>`;
  const table = (side, title) => {
    const rows = st.rows.filter(r => r.side === side);
    if (!rows.length) return '';
    const tot = k => rows.reduce((a, r) => a + (r[k] || 0), 0);
    return `<h4 class="gvg-st-side">${title}</h4><table class="gvg-st-table">
      <thead><tr><th>角色</th><th>造成傷害</th><th>承受傷害</th><th>技能回復</th><th>藥水回復</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td class="gvg-st-who"><b>${shopEsc(r.name)}</b>${r.job ? ` <span class="dim">${shopEsc(r.job)}</span>` : ''}<div class="gvg-st-fate">${fate(r)}</div></td>
        <td>${n(r.dmg)}</td><td>${n(r.taken)}</td><td>${n(r.heal)}</td><td>${n(r.potion)}</td></tr>${skills(r)}`).join('')}
      <tr class="gvg-st-sum"><td>合計</td><td>${n(tot('dmg'))}</td><td>${n(tot('taken'))}</td><td>${n(tot('heal'))}</td><td>${n(tot('potion'))}</td></tr></tbody></table>`;
  };
  // 道館也用這張（使用者 2026-12-13，js/dojo.js dojoStatEnd）
  const dojo = st.kind === 'dojo', boss = st.kind === 'boss', tower = st.kind === 'tower', wb = st.kind === 'wb';
  const res = wb ? ({ 逃走: `${st.it}逃走了`, 打倒: `${st.it}倒下了` }[st.why] || st.why) : tower ? '沒打贏' : boss ? (st.win ? `✅ 打贏${st.note ? '：' + st.note : ''}` : '沒打贏') : dojo ? (st.win ? '✅ 過關' : '結束') : st.spar ? (st.won ? '✅ 練習賽勝利' : '練習賽沒打贏，可以再找管理員挑戰') : st.captured ? '🎉 攻城成功' : st.win ? '守城隊伍已擊敗，但沒打破華麗金屬' : '攻城失敗';
  const m = document.createElement('div');
  m.id = 'gvg-stats';
  m.className = 'modal-overlay';
  // 挑戰的結算要按關閉才重新生怪，點旁邊不算
  if (!boss || st.real) m.onclick = e => { if (e.target === m) closeGvgStats(); };
  m.innerHTML = `<div class="modal-box gvg-stats">
    <h3 class="modal-title">${wb ? '🌍' : tower ? '🗼' : boss ? '👑' : dojo ? '🥋' : '🏰'} ${shopEsc(wb || tower || dojo || boss ? st.title : (st.castle || '攻城戰'))} 戰鬥統計<small>${res}${!wb && st.why ? `：${shopEsc(st.why.replace(/^攻城失敗/, '').replace(/^（(.*)）。?$/, '$1'))}` : ''}</small></h3>
    ${boss ? `<div class="dojo-st-time">⏱ 用時 <b>${fmtMs(st.ms)}</b>${st.win || st.hpPct == null ? '' : `　首領剩 <b>${st.hpPct}%</b> 血`}${st.partial ? '<br><span class="dim">中途重新整理過，只算到之後的傷害</span>' : ''}</div>` : ''}
    ${tower ? `<div class="dojo-st-time">⏱ 這層用時 <b>${fmtMs(st.ms)}</b>　還剩 <b>${st.left}</b> 隻<br><span class="dim">塔裡合計 ${towerClock(st.usedMs)}・最高通過第 ${st.best} 層${st.partial ? '<br>這層中途離開或重新整理過，只算回來之後的' : ''}</span>
      <div>${st.back ? `找詹森船長用 1 個黑暗之灰（剩 ${st.ashes} 個），可以從第 ${st.floor} 層接著打` : st.over ? '已經換日，這趟結束了，新的一趟從第 1 層開始' : '這趟結束了，明天再來'}</div></div>` : ''}
    ${dojo && st.ms != null ? `<div class="dojo-st-time">⏱ 這關用時 <b>${fmtMs(st.ms)}</b></div>` : ''}
    ${dojo && st.floorTimes && st.floorTimes.length > 1 ? `<div class="dojo-st-times">${st.floorTimes.map(f => `<span>第 ${f.floor} 關 ${fmtMs(f.ms)}${f.clear ? '' : '（未過）'}</span>`).join('')}<span class="dojo-st-total">合計 ${fmtMs(st.floorTimes.reduce((a, f) => a + f.ms, 0))}</span></div>` : ''}
    <div class="gvg-st-body">${wb ? wbResultHtml(st) : ''}${table('mine', '⚔️ 我方')}${table('foe', wb ? '👹 世界首領' : tower ? '👹 這一層的魔物' : boss ? '👹 首領（不含護衛）' : dojo ? '👹 這關的王' : '🛡️ 守城方')}
      <div class="dim gvg-st-note">${wb || tower || dojo || boss ? `數字是實際扣掉／補回的血量${boss && !st.real && st.why !== '倒下了' ? '。關閉後才會重新出現魔物' : ''}` : `數字是實際扣掉／補回的血量（已乘攻城倍率 ×${GVG_DMG_RATE}）`}</div></div>
    <div class="modal-confirm"><button class="btn-small active" onclick="closeGvgStats()">關閉</button></div></div>`;
  document.body.appendChild(m);
}
function closeGvgStats() {
  const m = document.getElementById('gvg-stats');
  if (m) m.remove();
  if (typeof releaseBossResult === 'function') releaseBossResult();
}
/* 實際開打結束：掛機中不擋畫面，跳一下提示、☰ 選單亮紅點；點提示直接看 */
function notifyBossReport(rep) {
  _idleReportUnseen = true;
  refreshIdleReportBtn();
  if (idleReportOpen) renderIdleReport();
  showDojoToast(`👑 ${rep.title}：${rep.win ? '打贏了' : '沒打贏'}`, '點這裡看結算，或之後到右上角 ☰ 的「掛機收益」看', () => showGvgStats(rep));
}
function bossReportHtml() {
  const b = state && state.bossReport;
  if (!b) return '';
  return `<div class="idle-rec">
    <div class="idle-rec-when">${formatStamp(b.at)}</div>
    <div class="idle-rec-head">👑 首領實際開打（最近一筆）</div>
    <div>${shopEsc(b.title)}　${b.win ? '✅ 打贏' : `沒打贏（${shopEsc(b.why)}）`}</div>
    <div class="dim" style="margin:4px 0 8px">用時 ${fmtMs(b.ms)}${b.win || b.hpPct == null ? '' : `・首領剩 ${b.hpPct}% 血`}</div>
    <button class="btn-small" onclick="showGvgStats(state.bossReport)">看結算</button>
  </div>`;
}
/* 地圖分頁（人在城堡裡）：城主、目前進度、離開 */
function gvgMapPanelHtml() {
  const g = state.gvg;
  const d = gvgCastleDef(g.castleId) || {};
  const owner = g.spar ? '新兵們（練習賽，不佔城）' : g.shared ? g.ownerLabel : gvgGuildLabel(gvgLocal().castles[g.castleId].owner.guild);
  const phase = g.spar ? '打贏新兵' : g.phase === 'defenders' ? '打倒守城隊伍' : g.phase === 'emperium' ? '打破華麗金屬（HP 100，每下扣 1）' : g.phase === 'upload' ? '上傳守城隊伍中' : '';
  return `<h3 class="panel-title">🏰 ${shopEsc(d.name || '城堡')} <span class="map-here-lv">（攻城中）</span></h3>
    <div class="gvg-castle">
      <div>城主：<b>${shopEsc(owner)}</b></div>
      <div>目前：<b>${phase}</b></div>
      <div class="dim">城堡是獨立的地圖，不能用世界地圖或傳送離開；倒下不會復活，三人全倒或時間到就被送回主城。</div>
      <div class="gvg-castle-btns"><button class="btn-small" onclick="uiConfirm('確定離開城堡？這次攻城就算放棄。').then(ok=>{if(ok)gvgLeave()})">🚪 離開城堡</button></div>
    </div>`;
}
/* 公會地城入口（攻城戰管理員）：佔著哪座城，就開哪幾區 */
function gldMapButtons(onlyCastle) {
  return GLD_REALMS.filter(r => !onlyCastle || r.castle === onlyCastle).map(r => {
    const d = gvgCastleDef(r.castle) || {};
    const btns = r.maps.map(([id]) => {
      const m = MAPS.find(x => x.id === id);
      if (!m) return '';
      const why = gldBlockReason(id);
      return `<button class="btn-small" ${why ? `disabled title="${shopEsc(why)}"` : ''} onclick="gldEnterUi('${id}')">${shopEsc(m.name)} <span class="dim">Lv${m.lv}</span></button>`;
    }).join(' ');
    return `<div class="gvg-castle${gvgIsMine(r.castle) ? ' mine' : ''}"><div><b>${shopEsc(r.realm)}</b>　<span class="dim">${shopEsc(d.name || '')}的城主才能進</span></div><div class="gvg-castle-btns">${btns}</div></div>`;
  }).join('');
}
function gldNpcHtml() {
  return `<h4 class="town-npc-title">🕳️ 公會地城</h4>
    <div class="town-npc-say">佔著城的公會可以帶隊進城底下的公會地城（含二代攻城的地城與深淵迴廊）。城被搶走時，人在裡面會被送回主城。</div>
    ${gldMapButtons()}`;
}
function gldEnterUi(id) {
  const why = gldEnter(id);
  if (why) { showToast(why); return; }
  if (typeof closeTownNpc === 'function') closeTownNpc();
  renderMapTab();
}
/* 地圖分頁（人在公會地城）：怪物、換樓層、離開 */
function gldMapPanelHtml(m) {
  const r = GLD_REALMS.find(x => x.maps.some(y => y[0] === m.id));
  const floors = r ? r.maps.filter(([id]) => id !== m.id).map(([id]) => {
    const t = MAPS.find(x => x.id === id);
    return t ? `<button class="btn-small" onclick="gldEnterUi('${id}')">前往 ${shopEsc(t.name)} <span class="dim">Lv${t.lv}</span></button>` : '';
  }).join(' ') : '';
  return `<h3 class="panel-title">🕳️ ${shopEsc(m.name)} <span class="map-here-lv">（Lv${m.lv}・公會地城）</span></h3>
    ${renderMapMonsterChips(m)}
    <div class="gvg-castle">
      <div class="dim">公會地城不接世界地圖；回城、趕路會先送回主城。</div>
      ${floors ? `<div class="gvg-castle-btns">${floors}</div>` : ''}
      <div class="gvg-castle-btns"><button class="btn-small" onclick="gldLeave('離開了公會地城。')">🚪 離開地城</button></div>
    </div>`;
}
function gvgRenameUi() {
  const el = document.getElementById('gvg-guild-name');
  const why = setGvgGuildName(el ? el.value : '');
  showToast(why || '公會名已更新');
  openTownNpc('gvg');
}
function gvgUpdateDefenseUi(id) {
  const why = gvgUpdateDefense(id);
  showToast(why || '守城隊伍已更新');
  openTownNpc('gvg');
}
/* 道館館主（T53）：難度、報名、代幣兌換 */
/* 附魔師（D7，使用者 2026-11-14）：每件裝備最多 2 個附魔孔；有附魔石直接裝，沒有就隨機 */
function enchantNpcPanelHtml(n, back) {
  const stones = (state.inventory || []).filter(r => !r.instanceId && CARDS[r.item] && CARDS[r.item].slot === 'enchant' && r.qty > 0);
  const opts = stones.map(r => `<option value="${r.item}">${shopEsc(CARDS[r.item].name)} ×${r.qty}</option>`).join('');
  const rows = EQUIP_SLOTS_ALL.filter(k => getEquipBaseItemId(k)).map(k => {
    const iid = getEquipBaseItemId(k);
    const { opened, enchants } = enchantInfo(k);
    const holes = [];
    for (let i = 0; i < opened; i++) {
      const cur = enchants[i];
      const fx = cur && CARDS[cur] ? cardFxLines(CARDS[cur]).join('、') : '';
      holes.push(`<div class="gmt-price">第 ${i + 1} 孔：${cur ? '💠 ' + shopEsc(CARDS[cur] ? CARDS[cur].name : cur) : '（空）'}${fx && !sameFx(fx, (CARDS[cur] || {}).name) ? ` <small class="ench-fx">${shopEsc(fx)}</small>` : ''}
        <button class="btn-small" onclick="enchantRandom('${k}',${i});openTownNpc('enchanter')">隨機 💰${ENCHANT_RANDOM_TOKENS}</button>
        ${opts ? `<select id="ench-${k}-${i}">${opts}</select><button class="btn-small" onclick="enchantInstall('${k}',${i},document.getElementById('ench-${k}-${i}').value);openTownNpc('enchanter')">裝上 ${ENCHANT_INSTALL_COST / 10000} 萬z</button>` : ''}</div>`);
    }
    const open = opened < ENCHANT_MAX_SLOTS
      ? `<button class="btn-small" onclick="enchantOpenSlot('${k}');openTownNpc('enchanter')">開第 ${opened + 1} 孔 ${ENCHANT_OPEN_COST[opened] / 10000} 萬z</button>` : '';
    return `<div class="town-npc-card enchant-card">
      <img class="shop-item-icon" src="${itemImgSrc(iid)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">
      <div class="town-npc-name">${shopEsc(ITEMS[iid].name)}</div>${holes.join('')}${open}</div>`;
  }).join('');
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">💠 ${shopEsc(n.name)}</h3></div>${enchNpcTabsHtml()}
    ${costumeEnchOn && enchNpcTab === 'costume' ? costumeEnchPanelHtml() + '</div>' : `<div class="town-npc-say">每件裝備最多 ${ENCHANT_MAX_SLOTS} 個附魔孔，不佔卡片孔。有附魔石就直接裝；沒有就隨機附魔。孔上已經有的會被換掉。隨機附魔要道館代幣。　持有 ${(state.gold || 0).toLocaleString()}z・💰 ${getItemQty(DOJO_TOKEN)}</div>
    <div class="town-npc-list">${rows || '<div class="empty-hint">身上沒有裝備。</div>'}</div>
    ${enchantPoolHtml()}</div>`}`;
}
/* 隨機附魔的清單（玩家回報 2026-12-22：沒地方看附魔效果）。
   202 種太長（使用者 2026-12-22）：分四類分頁，同系列併成一列（點開看各級效果與機率） */
const ENCHANT_TIER_NAME = ['', '普通', '稀有', '罕見', '極稀有'];
const sameFx = (a, b) => String(a || '').replace(/\s/g, '') === String(b || '').replace(/\s/g, '');
const ENCHANT_POOL_CATS = [
  ['stat', '素質', ['str', 'agi', 'vit', 'int', 'dex', 'luk', 'ess_str', 'ess_agi', 'ess_vit', 'ess_int', 'ess_dex', 'ess_luk']],
  ['atk', '攻擊', ['phys', 'matkp', 'size_l', 'size_m', 'size_s', 'fighting', 'spell', 'sharp', 'archer', 'fatal', 'crit', 'cri', 'hit']],
  ['speed', '速度', ['aspd', 'acd', 'skd', 'chant', 'save']],
  ['def', '防禦與其他', null],   // 其餘全部
];
let enchPoolOpen = false, enchPoolCat = 'stat';
function setEnchPoolCat(k) { enchPoolOpen = true; enchPoolCat = k; openTownNpc('enchanter'); }
function enchantPoolHtml() {
  const ids = Object.keys(ENCHANTS);
  const total = ids.reduce((t, k) => t + ENCHANTS[k].weight, 0);
  const pctText = w => { const p = w / total * 100; return (p < 0.1 ? p.toFixed(2) : p.toFixed(1)) + '%'; };
  const listed = new Set(ENCHANT_POOL_CATS.flatMap(c => c[2] || []));
  const fams = {};
  ids.forEach(k => { const f = ENCHANTS[k].fam; (fams[f] = fams[f] || []).push(k); });
  const cat = ENCHANT_POOL_CATS.find(c => c[0] === enchPoolCat) || ENCHANT_POOL_CATS[0];
  const famIds = cat[2] ? cat[2].filter(f => fams[f]) : Object.keys(fams).filter(f => !listed.has(f));
  const rows = famIds.map(f => {
    const mem = fams[f].slice().sort((a, b) => ENCHANTS[a].tier - ENCHANTS[b].tier);
    const w = mem.reduce((t, k) => t + ENCHANTS[k].weight, 0);
    const lines = mem.map(k => {
      const e = ENCHANTS[k];
      const fx = CARDS[k] ? cardFxLines(CARDS[k]).join('、') : '';
      return `<div class="ench-row"><b>${shopEsc(e.name)}</b><span>${fx && !sameFx(fx, e.name) ? shopEsc(fx) : ''}</span><em>${ENCHANT_TIER_NAME[e.tier]}</em><small>${pctText(e.weight)}</small></div>`;
    }).join('');
    const range = mem.length > 1 ? `${shopEsc(ENCHANTS[mem[0]].name)} ～ ${shopEsc(ENCHANTS[mem[mem.length - 1]].name)}` : shopEsc(ENCHANTS[mem[0]].name);
    return `<details class="ench-fam"><summary><b>${shopEsc(ENCHANT_FAMILY_NAME[f] || f)}</b><span>${range}</span><small>${pctText(w)}</small></summary>${lines}</details>`;
  }).join('');
  const tabs = ENCHANT_POOL_CATS.map(c => `<button class="btn-small ${c[0] === cat[0] ? 'active' : ''}" onclick="setEnchPoolCat('${c[0]}')">${c[1]}</button>`).join('');
  return `<details class="ench-pool"${enchPoolOpen ? ' open' : ''} ontoggle="enchPoolOpen=this.open"><summary>📜 隨機附魔可能出現的效果（${ids.length} 種）</summary>
    <div class="town-npc-say">每次隨機附魔從全部效果抽一種，百分比是抽中的機率。點一列看各級效果。背包裡有附魔石的話，可以直接指定裝上。</div>
    <div class="pet-filter">${tabs}</div>${rows}</details>`;
}
/* 道館館主（使用者 2026-12-13：四種難度改分頁、資訊重排、加 MVP 清單，挑戰鈕放最下面）。
   硬幣符號在部分裝置的字型畫不出來，代幣一律用道具圖示 */
/* 世界首領（js/world_boss.js）：挑戰頁、戰鬥中的倒數與血條、結算 */
let wbSel = null;
const wbNum = n => n >= 1e8 ? (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + ' 億' : n >= 1e4 ? Math.floor(n / 1e4).toLocaleString() + ' 萬' : Math.floor(n).toLocaleString();
function setWbSel(id) { wbSel = id; openTownNpc('worldboss', true); }
function wbBarHtml(pct) { return `<div class="wb-bar"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i><span>${pct.toFixed(1)}%</span></div>`; }
// 還沒幫過諾雅：只看得到她和這條支線
function wbIntroHtml(n, back) {
  const k = wbQuestStep(), low = (state.baseLevel || 1) < WB_MIN_LV, sg = sqStage(k), seen = sideQuestSteps().includes(k);
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🌍 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">${low ? '「……二十九、三十。啊，你還太小了。等你再長大一點，我再告訴你。」' : sg ? '「……找到了嗎？不急。他們等得比我久。」' : '「……二十九、三十。又少了五個。」'}</div>
    ${low || !seen ? `<div class="empty-hint">基本等級 ${WB_MIN_LV} 以上、轉職後再來找她。</div>` : sideQuestRow(k).replace(/<div class="acv-side">[\s\S]*?<\/div>/, `<div class="acv-side"><button class="btn-small active" onclick="${sg ? `mainQuestLead(${k})` : `sqBegin(${k}).then(() => openTownNpc('worldboss', true))`}">${sg ? '帶我去' : '問她怎麼了'}</button></div>`)}
    ${WORLD_BOSS_OPEN || low ? '' : `<div class="town-npc-hint">本機試玩：<button class="btn-small ghost" onclick="wbSkipIntro();openTownNpc('worldboss',true)">略過支線，直接挑戰</button></div>`}</div>`;
}
function worldBossPanelHtml(n, back) {
  if (!wbQuestOk()) return wbIntroHtml(n, back);
  const live = WORLD_BOSS_OPEN;
  _wbPanel = { n, back };
  if (live && Date.now() - _wbAt > 15000) wbFetch();
  if (live && (!_wbRank.at || Date.now() - _wbRank.at > 60000) && cloudConf()) wbRankFetch(_wbRank.prev);
  const rd = wbRound(), b = WORLD_BOSS_OPEN ? rd.boss : wbDef(wbSel) || rd.boss, t = wbTrialOf(b.id), why = wbBlockReason(b.id);
  wbSel = b.id;
  const pc = (v, w) => `<b class="${v > 1 ? 'wb-good' : v < 1 ? 'wb-bad' : ''}">${w} ${Math.round(v * 100)}%</b>`;
  return `<div class="npc-shop" data-wb-panel><div class="npc-shop-header">${back}<h3 class="panel-title">🌍 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">「${shopEsc(wbInner(b.say))}」</div>
    <div class="wb-round">這一輪 <b>${rd.boss.name}</b>，${wbLeftText(rd.endAt - gameNow())}後${rd.next === rd.boss ? '血量補滿、重新開始' : `換成 <b>${rd.next.name}</b>`}</div>
    ${WORLD_BOSS_OPEN ? '' : `<div class="pet-filter dojo-tabs">${WB_ROTA.map(x => `<button class="btn-small ${x.id === b.id ? 'active' : ''}" onclick="setWbSel('${x.id}')">${x.name}${x.id === rd.boss.id ? '・本輪' : ''}</button>`).join('')}</div>`}
    <div class="dojo-tier">
      <div class="wb-head"><img src="${wbImgSrc(b)}"${b.art ? ' class="art"' : ''} alt=""><div><h4 class="dojo-h">${shopEsc(b.name)}　<small class="dim">${b.type}型</small></h4>
        <div class="dojo-info">
          <div><span>特徵</span><b>${ELEMENT_NAMES[b.element] || b.element}屬性・${RACE_LABELS[b.race] || b.race}・${b.size === 'large' ? '大型' : '中型'}</b></div>
          <div><span>受傷</span>${pc(b.phys, '物理')}${pc(b.magic, '魔法')}</div>
        </div></div></div>
      <div class="wb-story"><b>📍 ${shopEsc(b.place)}</b>${shopEsc(b.story)}</div>
      <div class="wb-tip">💡 ${shopEsc(b.tip)}</div>
      ${wbReadyHtml(b)}
      ${wbBarHtml(t.left / WB_TOTAL_HP * 100)}
      <div class="dojo-info"><div><span>血量</span><b>${wbNum(t.left)}／${wbNum(WB_TOTAL_HP)}</b>　<small class="dim">一次最多扣 ${WB_HIT_CAP * 100}%（${wbNum(WB_TOTAL_HP * WB_HIT_CAP)}）</small></div>
        <div><span>最佳</span><b>${live ? wbMyBest() : t.fast ? `${(t.fast / 1000).toFixed(1)} 秒逼退` : t.best ? wbNum(t.best) : '還沒打過'}</b></div>${live && _wb ? `<div><span>今天</span><b>${_wb.used}／${_wb.daily} 次</b></div>` : ''}</div>
      <div class="ttl-now"><div>🎖️ 這一輪打了 <b>${Math.min(titleHits(), TITLE_NEED)}／${TITLE_NEED}</b> 次，打滿拿 ${titleTag('join')}，前三名另有稱號</div><button class="btn-small" onclick="switchTab('titles')">我的稱號</button></div>
      <button class="btn btn-primary dojo-go-btn" ${why || _wbStarting ? 'disabled' : ''} onclick="${live ? `wbStart('${b.id}').then(ok=>{if(ok)renderAll()})` : `if(wbEnter('${b.id}'))renderAll()`}">${_wbStarting ? '準備進場……' : '⚔️ 挑戰 60 秒'}</button>
      ${why ? `<div class="dojo-why">${shopEsc(why)}</div>` : ''}
    </div>
    ${live ? wbRankHtml() : ''}
    <div class="town-npc-hint">💨 自動閃避每人有 ${DODGE_RULE.max} 次，用掉後約 ${DODGE_RULE.min}～${DODGE_RULE.base} 秒回一次（AGI 高的快一點）；用完就會被紅圈打中，要靠防禦和補血。<br>手操、半手操要自己躲，不動就是硬吃；最後一刻才離開，自己 ${DODGE_RULE.edgeSec} 秒內傷害 +${DODGE_RULE.edgePct}%。<br>60 秒內打得越多越好；打掉 ${WB_HIT_CAP * 100}% ${b.it || '牠'}就會逃走，全隊倒下則提早結束，傷害照算。<br>每 3 天早上 4 點${WB_ROTA.length > 1 ? '換下一隻，沒打完也會換' : '重新開始一輪，血量補滿'}。${live ? `<br>開打就算一次，每個帳號每天 ${_wb ? _wb.daily : 3} 次。排名比每秒傷害：打到牠逃走的照實際秒數算，其他都除以 60 秒。排行和結算公開，大家都看得到。</div></div>` : `<br>本機試玩版：血條和紀錄只存在這台裝置，次數不限；名次稱號先到稱號頁用按鈕試拿。<br><button class="btn-small ghost" onclick="wbLend('${b.id}');openTownNpc('worldboss',true)">全隊借用${ELEMENT_NAMES[b.element] || ''}屬性鎧甲 10 分鐘</button> <button class="btn-small ghost" onclick="wbTrialSet('${b.id}',0.1);openTownNpc('worldboss',true)">血量調到剩 0.1%（看打倒的結局）</button><button class="btn-small ghost" onclick="wbTrialReset();openTownNpc('worldboss',true)">重設血條與紀錄</button></div></div>`}`;
}
const wbDps = v => v < 1e5 ? v.toLocaleString() : wbNum(v);
function wbMyBest() {
  const m = _wb && _wb.best;
  return m ? `每秒 ${wbDps(m.dps)}・第 ${m.rank} 名</b>　<small class="dim">${wbNum(m.dmg)}，${(m.ms / 1000).toFixed(0)} 秒</small><b>` : '這一輪還沒打過';
}
const wbJob = id => (JOB_TREE[id] || {}).name || id;
/* 公開排行：前 5 名、各職業第一、最近的挑戰，點了看完整結算 */
function wbRankHtml() {
  const q = _wbRank, d = q.data, btn = r => `<button class="btn-small ghost" onclick="wbShow('${shopEsc(r.run)}')">結算</button>`;
  const row = (r, no) => `<div class="wb-rk"><b class="wb-rk-no">${no}</b><div><b>${shopEsc(r.name || '同伴')}</b> <small>Lv${r.lv} ${shopEsc(wbJob(r.job))}${r.team && r.team.length > 1 ? `・${r.team.length} 人隊` : ''}</small><small class="dim">${r.dmg != null ? `總傷害 ${wbNum(r.dmg)}・${(r.ms / 1000).toFixed(0)} 秒${r.why === '逃走' ? '逼退' : r.why === '打倒' ? '打倒' : ''}` : ''}</small></div><span>每秒 <b>${wbDps(r.dps)}</b></span>${btn(r)}</div>`;
  const none = '<div class="dim">還沒有紀錄</div>', medal = ['🥇', '🥈', '🥉'];
  return `<div class="dojo-tier"><div class="ttl-now"><h4 class="dojo-h">🏆 排行${d ? `　<small class="dim">${wbDef(d.boss).name}・${d.players} 人參加</small>` : ''}</h4>
      <div class="ttl-mode"><button class="btn-small ${q.prev ? '' : 'active'}" onclick="wbRankFetch(false)">這一輪</button><button class="btn-small ${q.prev ? 'active' : ''}" onclick="wbRankFetch(true)">上一輪</button></div></div>
    ${!d ? `<div class="dim">${shopEsc(q.msg)}</div>` : `<div class="dim">${q.prev ? '這是最後名次；前三名的稱號在換輪後 10 分鐘左右發。' : '名次到換輪才確定，早上 4:10 左右發前三名的稱號；首領先被打倒也一樣，還能繼續搶名次。'}</div><div class="wb-rk-h">傷害前 5 名（整隊）</div>${d.top.map((r, i) => row(r, medal[i] || i + 1)).join('') || none}
    <div class="wb-rk-h">各職業第一（只算那個角色自己打的）</div>${d.jobs.map(r => row(r, '★')).join('') || none}
    <div class="wb-rk-h">最近的挑戰</div>${d.recent.map(r => row(r, '·')).join('') || none}`}</div>`;
}
/* 伺服器的資料回來時重畫；玩家已經離開諾雅的畫面就不動 */
function renderWbPanel() {
  const el = document.getElementById('tab-map');
  if (activeTab === 'titles') renderTitleTab();
  if (activeTab === 'map' && el && el.querySelector('[data-wb-panel]')) el.innerHTML = worldBossPanelHtml(_wbPanel.n, _wbPanel.back);
}
let _wbPanel = {};
/* 首領台詞：戰鬥畫面下方的字幕；不會說話的用旁白體 */
let _wbLineT = 0;
function showWbLine(b, text) {
  const scene = document.getElementById('battle-scene'); if (!scene) return;
  let el = document.getElementById('wb-line');
  if (!el) { el = document.createElement('div'); el.id = 'wb-line'; scene.appendChild(el); }
  el.className = b.narr ? 'narr' : '';
  el.innerHTML = `${b.narr ? '' : `<b>${shopEsc(b.name)}</b>`}<span>${shopEsc(text)}</span>`;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  clearTimeout(_wbLineT); _wbLineT = setTimeout(() => el.remove(), 4200);
}
/* 瞬間移動：留一個影子往上拉長、淡掉 */
function playWbFlee(id) {
  const slot = document.getElementById('monster-slot-' + id), scene = document.getElementById('battle-scene');
  if (!slot || !scene) return;
  const a = slot.getBoundingClientRect(), s = scene.getBoundingClientRect(), g = slot.cloneNode(true);
  g.removeAttribute('id'); g.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
  g.style.translate = ''; const box = document.createElement('div'); box.className = 'wb-flee';
  box.style.cssText = `left:${a.left - s.left + a.width / 2}px;top:${a.top - s.top + a.height / 2}px`;
  box.appendChild(g); scene.appendChild(box); setTimeout(() => box.remove(), 1600);
}
function syncWorldBossHud(el, d) {
  const html = `<span>🌍 ${wbDef(d.wb).name}</span><b class="wb-clock"></b><span>傷害 <b class="wb-dmg"></b></span>
    <button class="bf-hud-btn" onclick="event.stopPropagation();uiConfirm('確定結束？已經打出的傷害照算。').then(ok=>{if(ok)dojoAbandon()})">結束</button>`;
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
  const left = Math.max(0, Math.ceil((d.endAt - gameNow()) / 1000)), clock = el.querySelector('.wb-clock');
  const put = (x, v) => { if (x.textContent !== v) x.textContent = v; };
  put(clock, left + ' 秒'); clock.classList.toggle('low', left <= 10);
  put(el.querySelector('.wb-dmg'), wbNum(wbDamage()));
}
function wbLeftText(ms) { const h = Math.max(1, Math.ceil(ms / 36e5)); return h > 24 ? `${Math.floor(h / 24)} 天${h % 24 ? ` ${h % 24} 小時` : ''}` : `${h} 小時`; }
const wbInner = s => s.replace(/「/g, '『').replace(/」/g, '』');   // 引號裡的引號
/* 備戰檢查：每個人吃屬性大招的倍率，和可以準備什麼 */
function wbReadyHtml(b) {
  const el = (ELEMENT_NAMES[b.element] || b.element) + '屬性', pct = m => Math.round(m * 100);
  const mark = m => m > 1.1 ? ['bad', '被剋'] : m > .75 ? ['bad', '沒準備'] : m > .4 ? ['mid', '勉強'] : ['good', '準備好了'];
  const names = ids => (ids || []).map(id => (CARDS[id] || ITEMS[id] || {}).name).filter(Boolean).join('、');
  return `<div class="wb-ready"><div><b>🛡️ 備戰檢查</b>　${b.it || '牠'}的攻擊全是${el}，「${shopEsc(b.nova)}」躲不掉，一次比一次痛。</div>
    <div class="wb-ready-row">${wbReadiness(b).map(x => { const [c, t] = mark(x.mult); return `<span class="${c}">${shopEsc(x.name)} <b>${pct(x.mult)}%</b> ${t}</span>`; }).join('')}</div>
    <div class="dim">鎧甲卡：${names(b.armor)}${b.shield ? '　盾牌卡：' + names(b.shield) : ''}${b.potion ? '　藥水：' + names([b.potion]) + `（配藥 Lv${ELE_RESIST_PHARMACY_LV[b.element]} 的角色才能喝）` : ''}</div></div>`;
}
/* ---- 稱號（js/title.js）：名字後面的 [稱號]，樣式照名次分金銀銅藍 ---- */
function titleTag(id) { const t = id && titleDef(id); return t ? `<span class="ttl ${t.id}" data-t="[${t.name}]"><u>[${t.name}]</u></span>` : ''; }
// 聊天室：伺服器附在訊息裡；本機試玩版只有自己的，看現在戴的
window.titleTagOf = m => {
  if (WORLD_BOSS_OPEN) return titleTag(m.title);
  const t = titleShown(); return titleTag(m.title || (state && t && m.playerName === state.name ? t.id : null)); };
/* 左上角名字後面、主城裡自己腳下的名字 */
function paintMyTitle() {
  const t = titleShown(), id = t ? t.id : '', hud = document.getElementById('hud-title');
  if (hud && hud.dataset.id !== id) { hud.dataset.id = id; hud.innerHTML = titleTag(id); }
  const host = document.getElementById('player-sprite'), key = id && isHubTown() ? id + state.name : '';
  let el = document.getElementById('my-name');
  if (host && (el ? el.dataset.k : '') !== key) {
    if (!key) { el.remove(); return; }
    if (!el) { el = document.createElement('em'); el.id = 'my-name'; host.appendChild(el); }
    el.dataset.k = key; el.innerHTML = `<span>${shopEsc(state.name)}</span>${titleTag(id)}`;
  }
}
function titlePlate(t, w) { return `<span class="ttl-plate ${t.id}" style="width:${w}px"><img src="images/titles/title_${t.id}.png" alt=""><b>${t.name}</b></span>`; }
function titleUiPick(id) { titlePick(id); renderTopBar(); }
function renderTitleTab() {
  const btn = document.getElementById('tab-btn-titles'), el = document.getElementById('tab-titles');
  if (btn) btn.hidden = !worldBossOpen();
  if (!el || activeTab !== 'titles') return;
  const on = titleWorn(), show = titleShown(), d = titleData(), auto = d.pick == null, hits = titleHits();
  const row = t => {
    const left = titleLeft(t.id), o = d.own[t.id], worn = on && on.id === t.id;
    return `<div class="ttl-row${left ? '' : ' none'}${worn ? ' on' : ''}">${titlePlate(t, innerWidth < 500 ? 110 : 150)}
      <div class="ttl-info"><b>全能力 +${t.all}</b><small>${left ? `${t.rank}・${shopEsc((wbDef(o.boss) || {}).name || '')}<br>剩 ${wbLeftText(left)}${titleMine(t.id) ? '' : '<br>能力有效，名字只掛在得名的角色'}` : t.how}</small></div>
      ${left ? `<button class="btn-small ${worn ? 'active' : ''}" ${worn && !auto ? 'disabled' : ''} onclick="titleUiPick('${t.id}')">${worn ? (auto ? '固定戴' : '配戴中') : '換上'}</button>` : '<span class="dim">未取得</span>'}</div>`;
  };
  el.innerHTML = `<h3 class="panel-title">🎖️ 稱號</h3>
    <div class="ttl-now"><div>現在顯示：<b>${shopEsc(state.name)}</b>${show ? titleTag(show.id) : '　<span class="dim">沒有稱號</span>'}</div>
      <div class="ttl-mode"><button class="btn-small ${auto ? 'active' : ''}" onclick="titleUiPick(null)">${auto ? '✔ ' : ''}自動戴最強的</button><button class="btn-small ${d.pick === 'none' ? 'active' : ''}" onclick="titleUiPick('none')">${d.pick === 'none' ? '✔ ' : ''}不戴</button></div></div>
    ${[...TITLES_WB].reverse().map(row).join('')}
    <div class="town-npc-hint">這一輪世界首領打了 <b>${Math.min(hits, TITLE_NEED)}／${TITLE_NEED}</b> 次。每個稱號能用 4 天，再拿到同一種會重新算 4 天；只有戴著的那個有能力，隊友沒有。前三名的稱號只會顯示在得名的那隻角色身上，其他角色照樣有能力。</div>
    ${WORLD_BOSS_OPEN ? '' : `<div class="town-npc-hint">本機試玩版：名次要接上伺服器才有，先用按鈕拿。<br>${TITLES_WB.map(t => `<button class="btn-small ghost" onclick="titleGrant('${t.id}',wbRound().boss.id);renderTopBar()">拿到${t.name}</button>`).join(' ')} <button class="btn-small ghost" onclick="titleTrialReset();renderTopBar()">清空稱號</button></div>`}`;
}
function wbTitleHtml(r) {
  if (!r) return '';
  if (r.got) return `<div class="ttl-got">${titlePlate(titleDef(r.got), 240)}<div>拿到稱號 ${titleTag(r.got)}，可以用 4 天</div></div>`;
  return r.hits < TITLE_NEED ? `<div class="dim">這一輪打了 ${r.hits}／${TITLE_NEED} 次，打滿就有稱號</div>` : '';
}
function wbResultHtml(st) {
  const fled = st.why === '逃走';
  return `<div class="wb-result">${st.line ? `<div class="wb-end ${st.narr ? 'narr' : ''}">${st.narr ? '' : '「'}${shopEsc(st.line)}${st.narr ? '' : '」'}</div>` : ''}${fled ? `<div class="dim">${st.it}的影子像被一條線往後扯，一眨眼就不見了。</div>` : ''}
    <div class="wb-big">${fled && !st.pub ? (st.ms / 1000).toFixed(1) + ' 秒' : wbNum(st.dmg)}</div><div class="dim">${fled ? `打掉單次上限，把${st.it}逼退` : (st.ms / 1000).toFixed(0) + ' 秒內造成的傷害'}${st.best ? '・<b class="wb-good">新紀錄！</b>' : ''}</div>
    ${wbBarHtml(st.after)}<div>首領血量 ${st.before.toFixed(1)}% → <b>${st.after.toFixed(1)}%</b>（${st.before <= 0 ? '首領已經被打倒，這場不扣血' : `扣 ${wbNum(st.cut)}${st.cut < st.dmg ? '，' + (st.after <= 0 ? '已經見底' : '超過單次上限的不扣') : ''}`}）</div>${st.note ? `<div class="wb-note"><b>諾雅</b>「${shopEsc(wbInner(st.note))}」</div>` : ''}${st.dps ? `<div>每秒 <b>${wbDps(st.dps)}</b></div>` : ''}${st.unsent ? `<div class="wb-bad">${shopEsc(st.unsent)}</div>` : ''}${wbTitleHtml(st.honor)}</div>`;
}
let dojoTierSel = null;
function setDojoTierSel(id) { dojoTierSel = id; openTownNpc('dojo', true); }
function dojoTokenIcon() { return `<img class="dojo-tok" src="${itemImgSrc(DOJO_TOKEN)}" alt="道館代幣">`; }
function dojoNpcPanelHtml(n, back) {
  const tok = getItemQty(DOJO_TOKEN);
  if (!dojoTier(dojoTierSel)) {   // 預設：能挑戰的最高難度
    const open = DOJO_TIERS.filter(t => !dojoBlockReason(t.id));
    dojoTierSel = (open[open.length - 1] || DOJO_TIERS[0]).id;
  }
  const t = dojoTier(dojoTierSel);
  const why = dojoBlockReason(t.id);
  const tabs = DOJO_TIERS.map(x => `<button class="btn-small ${x.id === t.id ? 'active' : ''}" onclick="setDojoTierSel('${x.id}')">${x.name}${(state.dojoBest || {})[x.id] ? ' ✔' : ''}</button>`).join('');
  const pl = dojoRewardPool(t.id), tw = pl.reduce((a, e) => a + e.w, 0);
  const prizes = pl.map(e => `<span class="dojo-chip"><img src="${itemImgSrc(e.item)}" alt="" onerror="this.style.display='none'">${shopEsc(ITEMS[e.item] ? ITEMS[e.item].name : e.item)}${e.qty > 1 ? ' ×' + e.qty : ''}<small>${Math.round(e.w / tw * 100)}%</small></span>`).join('');
  const pool = dojoPool(t);
  const mvps = pool.map(m => `<span class="dojo-mvp" title="${shopEsc(m.name)}　Lv${m.level}"><img src="${monsterImgSrc(m.id)}" alt="" onerror="this.style.visibility='hidden'"><span>${shopEsc(m.name)}</span><small>Lv${m.level}</small></span>`).join('');
  const full = e => tok < e.price || (e.points && dojoPointsLeft() < e.points);
  const shop = DOJO_SHOP.map((e, i) => `<div class="dojo-shop-row">
      <span>${dojoTokenIcon()} ${e.price} 枚 → ${e.points ? e.points + ' ' + CASH_POINT_NAME : shopEsc(ITEMS[e.item].name)}</span>
      <button class="btn-small" ${full(e) ? 'disabled' : ''} onclick="dojoBuy(${i});openTownNpc('dojo',true)">兌換</button>
      <button class="btn-small ghost" ${full(e) ? 'disabled' : ''} onclick="dojoBuy(${i},Infinity);openTownNpc('dojo',true)">全部兌換</button></div>`).join('');
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🥋 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">每個難度 ${DOJO_FLOORS} 關、每關一隻 MVP，可以帶隊友。全隊倒下或放棄就結束，打完的關獎勵照發。</div>
    <div class="pet-filter dojo-tabs">${tabs}</div>
    <div class="dojo-tier">
      <div class="dojo-info">
        <div><span>等級</span><b>Lv${t.minLv} 以上</b>　<small class="dim">建議三人隊伍 Lv${t.rec} 左右</small></div>
        <div><span>入場費</span><b>${t.fee / 10000} 萬z</b>　<small class="dim">持有 ${Math.floor((state.gold || 0) / 10000).toLocaleString()} 萬z</small></div>
        <div><span>關卡</span><b>從 ${pool.length} 隻 MVP 隨機抽 ${DOJO_FLOORS} 隻</b></div>
        <div><span>場次</span><b>今天 ${dojoRunRow().n}／${DOJO_DAILY_RUNS} 場</b>　<small class="dim">全帳號、四個難度合計，過了第 1 關才算</small></div>
        <div><span>代幣</span><b>每天第一次全破 ${dojoTokenIcon()} ${t.firstTokens} 枚${dojoRunRow().won[t.id] ? '（今天已領）' : ''}，之後每次 ${t.clearTokens} 枚</b></div>
        <div><span>獎勵</span><b>每關抽 1 次，全破加抽 ${t.bonusDraws} 次${(t.clearItems || []).map(([id, n]) => `＋${shopEsc(ITEMS[id].name)} ×${n}`).join('')}</b></div>
        ${(state.dojoBest || {})[t.id] ? '<div><span>紀錄</span><b class="gvg-st-alive">✔ 全破過</b></div>' : ''}
      </div>
      <h4 class="dojo-h">🎁 每次抽獎</h4><div class="dojo-chips">${prizes}</div>
      <h4 class="dojo-h">👑 MVP 清單（${pool.length} 隻）</h4><div class="dojo-mvps">${mvps}</div>
      <button class="btn btn-primary dojo-go-btn" ${why ? 'disabled' : ''} onclick="dojoEnter('${t.id}');renderMapTab()">⚔️ 挑戰${t.name}</button>
      ${why ? `<div class="dojo-why">${shopEsc(why)}</div>` : ''}
    </div>
    <h4 class="dojo-h">${dojoTokenIcon()} 代幣兌換　<small class="dim">持有 ${tok} 枚・也能拿去附魔師隨機附魔</small></h4>
    <div><small class="dim">今天已換 ${dojoPointsToday()}／${DOJO_POINT_DAILY_CAP} ${CASH_POINT_NAME}（全帳號合計，每天重算；沒換完的代幣會留著）</small></div>
    ${shop}</div>`;
}
/* 無盡之塔（js/endless_tower.js）：詹森船長的面板＋戰鬥畫面上的樓層列 */
let towerNmSel = false;
function setTowerNmSel(on) { towerNmSel = on; openTownNpc('tower', true); }
function towerNpcPanelHtml(n, back) {
  const nm = towerNmSel, d = towerRun(nm), why = towerBlockReason(nm), best = state[nm ? 'towerBestNm' : 'towerBest'];
  const tabs = [false, true].map(x => `<button class="btn-small ${x === nm ? 'active' : ''}" onclick="setTowerNmSel(${x})">${x && !towerNmOpen() ? '🔒 ' : ''}${towerName(x)}</button>`).join('');
  const mvps = (nm ? TOWER_NM_FLOORS : TOWER_FLOORS).map((row, i) => [i + 1, towerParse(row).map(([id]) => id).filter(id => MONSTERS[id].isMvp)]).filter(x => x[1].length);
  const list = mvps.map(([f, ids]) => ids.map(id => `<span class="dojo-mvp" title="第 ${f} 層　${shopEsc(MONSTERS[id].name)}"><img src="${monsterImgSrc(id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span>${shopEsc(MONSTERS[id].name)}</span><small>${f} 層</small></span>`).join('')).join('');
  return `<div class="npc-shop"><div class="npc-shop-header">${back}<h3 class="panel-title">🗼 ${shopEsc(n.name)}</h3></div>
    <div class="town-npc-say">霧裡那座島上有座塔，${nm ? '沒有人說得清它有多高。起霧的夜裡，同一座塔會變成另一副樣子……你確定要去？' : '沒有人說得清它有多高。捐一點船資，我就載你過去。'}</div>
    <div class="pet-filter dojo-tabs">${tabs}</div>
    <div class="dojo-tier">
      <div class="dojo-info">
        <div><span>${nm ? '條件' : '等級'}</span><b>${nm ? `這個帳號登頂過${TOWER_NAME}` : `Lv${TOWER_MIN_LV} 以上`}</b></div>
        ${nm ? `<div><span>強度</span><b>魔物全部換成更強的，首領也更多</b></div>` : ''}
        <div><span>船資</span><b>${TOWER_FEE.toLocaleString()}z</b>　<small class="dim">整趟只收一次</small></div>
        <div><span>次數</span><b>全帳號每天 1 趟（凌晨 0 點更新）</b>　<small class="dim">兩座塔分開算</small></div>
        <div><span>時間</span><b>在塔裡合計 4 小時</b>　<small class="dim">離開、關掉遊戲不算時間</small></div>
        <div><span>規則</span><b>共 ${TOWER_TOP} 層，清光一層才能往上，可以帶隊友</b></div>
        <div><span>再進塔</span><b>黑暗之灰 ×${TOWER_ASHES}</b>　<small class="dim">出發時送，離開或全隊倒下後，用 1 個回到同一層接著打</small></div>
        <div><span>跨日</span><b>過了凌晨 0 點，人在塔外就回不去這趟了</b>　<small class="dim">進度與黑暗之灰不留到隔天，隔天從第 1 層重新開始；人在塔裡可以繼續打，關掉遊戲再開也還在同一層</small></div>
        <div><span>獎勵</span><b>魔物本身的經驗與掉落</b></div>
        ${d ? `<div><span>今天</span><b>${d.done ? '✔ 已登頂' : `第 ${d.floor} 層・剩 ${towerClock(TOWER_LIMIT_MS - d.usedMs)}・黑暗之灰 ${d.ashes} 個`}</b></div>` : ''}
        ${best ? `<div><span>紀錄</span><b class="gvg-st-alive">通過第 ${best} 層</b></div>` : ''}
      </div>
      ${towerModeHtml()}
      <button class="btn btn-primary dojo-go-btn" ${why ? 'disabled' : ''} onclick="towerEnter(${nm});renderMapTab()">🗼 ${d ? `回到第 ${d.floor} 層` : '出發'}</button>
      ${why ? `<div class="dojo-why">${shopEsc(why)}</div>` : ''}
      <h4 class="dojo-h">👑 各層的 MVP</h4><div class="dojo-mvps">${list}</div>
    </div></div>`;
}
// 清光一層之後：自動上樓／手動上樓（船長面板、塔裡的地圖分頁共用；戰鬥畫面的樓層列也有一顆）
function towerModeHtml() {
  const b = (on, txt) => `<button class="btn-small${!!state.towerManual === on ? ' active' : ''}" aria-pressed="${!!state.towerManual === on}" data-manual="${on ? 1 : 0}" onclick="pickTowerManual(${on})">${txt}</button>`;
  return `<div class="tower-mode"><span>清光一層後</span>${b(false, '自動上樓')}${b(true, '手動上樓')}</div>`;
}
// 只改按鈕樣子、不重畫分頁：在主城重畫會把船長面板換回地圖
function pickTowerManual(on) {
  towerSetManual(on);
  document.querySelectorAll('.tower-mode [data-manual]').forEach(b => {
    const cur = (b.dataset.manual === '1') === !!on;
    b.classList.toggle('active', cur);
    b.setAttribute('aria-pressed', cur);
  });
  syncTowerHud();
}
/* 人在塔裡時的地圖分頁：這一層有哪些怪、還剩幾隻（剩餘數由 syncTowerHud 更新） */
function towerMapPanelHtml() {
  const d = state.tower;
  const mobs = d.left.map(([id, n]) => `<span class="dojo-mvp" title="${shopEsc(MONSTERS[id].name)}"><img src="${monsterImgSrc(id)}" alt="" onerror="this.style.visibility='hidden'"><span>${MONSTERS[id].isMvp ? '👑 ' : ''}${shopEsc(MONSTERS[id].name)}</span><small data-tw="${id}">剩 ${n} 隻</small></span>`).join('');
  return `<h3 class="panel-title">🗼 ${towerName(d.nm)}　第 ${d.floor} 層</h3>
    <div class="map-actions"><button class="btn-small" onclick="towerAskLeave()">🚪 離開（${towerRun(d.nm) ? `黑暗之灰 ${d.ashes} 個` : '已換日'}）</button></div>
    ${towerModeHtml()}
    <div class="dojo-mvps">${mobs}</div>`;
}
function syncTowerHud() {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let el = document.getElementById('bf-tower-hud');
  if (!towerInside()) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div'); el.id = 'bf-tower-hud'; el.className = 'bf-gmt-hud'; bfTopStack(scene).appendChild(el);
    el.innerHTML = `<span></span><button class="bf-hud-btn" title="清光一層後自動上樓，或等你按「上樓」" onclick="event.stopPropagation();pickTowerManual(!state.towerManual)"></button><button class="bf-hud-btn" onclick="event.stopPropagation();towerAskLeave()">離開</button><button class="bf-hud-btn dojo-go" hidden onclick="event.stopPropagation();towerNext()">⬆️ 上樓</button>`;
  }
  const d = state.tower;
  const wait = towerWaiting();
  if (el.children[3].hidden === wait) el.children[3].hidden = !wait;   // 排最後：冒出來時別的按鈕不移位
  const mode = state.towerManual ? '手動' : '自動';
  if (el.children[1].textContent !== mode) el.children[1].textContent = mode;
  const down = !(state.hp > 0) && d.downAt ? `　💀 倒下 ${Math.floor((gameNow() - d.downAt) / 1000)} 秒（等隊友復活術，或滿 ${DOJO_REVIVE_WAIT_MS / 1000} 秒用葉子）` : '';
  // 身邊沒怪：指出最近那隻的方向（手操的人才找得到）
  const t = state.monsters.some(m => m.hp > 0) ? null : towerNearest();
  const near = t ? `　${'→↘↓↙←↖↑↗'[Math.round(t.a / (Math.PI / 4) + 8) % 8]} ${Math.round(t.d)} 格` : '';
  const txt = `🗼 ${d.nm ? '噩夢 ' : ''}${d.floor}／${TOWER_TOP} 層　${wait ? '✔ 清光' : `剩 ${towerLeft()} 隻`}　⏳ ${towerClock(TOWER_LIMIT_MS - d.usedMs)}${near}${down}`;
  if (el.firstChild.textContent === txt) return;
  el.firstChild.textContent = txt;
  document.querySelectorAll('#tab-map [data-tw]').forEach(x => {
    const e = d.left.find(r => r[0] === x.dataset.tw), t = e && e[1] > 0 ? `剩 ${e[1]} 隻` : '✔ 清光';
    if (x.textContent !== t) x.textContent = t;
  });
}
async function towerAskLeave() {
  const d = state.tower, n = d ? d.ashes : 0;
  const over = d && !towerRun(d.nm);   // 在塔裡跨日：出塔就回不來
  if (await uiConfirm(over ? '已經換日，離開後這趟就結束，不能再回到這一層（黑暗之灰也不能用）；今天的新一趟要從第 1 層開始。確定離開？' : n > 0 ? `離開後，要用 1 個黑暗之灰才能回到這一層（還有 ${n} 個）。確定離開？` : '黑暗之灰用完了，離開後今天不能再進來。確定離開？')) { towerLeave('離開了塔。'); renderAll(); }
}
function syncDojoHud() {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let el = document.getElementById('bf-dojo-hud');
  const d = state && state.dojo;
  const spar = !d && !!state && sqInDojo();   // 支線的陪練：只有一顆放棄
  if (!d) closeDojoIntro();
  if (!d && !spar) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'bf-dojo-hud'; el.className = 'bf-gmt-hud'; bfTopStack(scene).appendChild(el); }
  if (spar) {
    const h = '<span>🥋 館主的陪練</span><button class="bf-hud-btn" onclick="event.stopPropagation();sqDojoLeave();renderAll()">放棄</button>';
    if (el._html !== h) { el.innerHTML = h; el._html = h; }
    return;
  }
  if (d.wb) { closeDojoIntro(); syncWorldBossHud(el, d); return; }
  const t = dojoTier(d.tier);
  const down = !(state.hp > 0) && d.downAt ? `　💀 倒下 ${Math.floor((gameNow() - d.downAt) / 1000)} 秒（等隊友復活術，或滿 ${DOJO_REVIVE_WAIT_MS / 1000} 秒用葉子）` : '';
  /* 館主 NPC 拿掉（使用者 2026-11-18）：關卡之間 HUD 上直接一顆「挑戰」，先看王的介紹再開打 */
  const go = d.phase === 'talk'
    ? `<button class="bf-hud-btn dojo-go" ${state.hp > 0 ? '' : 'disabled'} onclick="event.stopPropagation();openDojoIntro()">⚔️ 挑戰第 ${d.floor + 1} 關</button>` : '';
  // 按鈕只在關卡／階段變了才重畫（計時每秒變，整塊重畫會把正要點的鈕換掉）
  const html = `<span>🥋 ${t.name}　${Math.max(1, d.floor)}／${DOJO_FLOORS} 關　<span class="dojo-clock"></span></span>${go}
    <button class="bf-hud-btn" onclick="event.stopPropagation();uiConfirm('確定放棄？打完的關獎勵已經發了。').then(ok=>{if(ok)dojoAbandon()})">放棄</button>`;
  if (el._html !== html) { el.innerHTML = html; el._html = html; el._clock = el.querySelector('.dojo-clock'); }
  const clock = fmtMs(Math.max(0, gameNow() - d.startAt)) + down;
  if (el._clock.textContent !== clock) el._clock.textContent = clock;
  if (d.phase !== 'talk') closeDojoIntro();
}
/* 挑戰前的王介紹：圖、種族／屬性／體型、HP、攻防、會的招式 */
function closeDojoIntro() { const m = document.getElementById('dojo-intro'); if (m) m.remove(); }
/* ---- T62 轉職考試視窗：10 題一次列出，交卷後標出正解；過了直接接轉職確認 ---- */
let _jobQuiz = null;
function openJobQuiz(jobId) {
  _jobQuiz = { jobId, qs: buildJobQuiz(jobId), ans: [], done: null };
  renderJobQuiz();
}
function closeJobQuiz() { const m = document.getElementById('job-quiz'); if (m) m.remove(); }
function jobQuizPick(i, j) { if (_jobQuiz && !_jobQuiz.done) { _jobQuiz.ans[i] = j; renderJobQuiz(); } }
function jobQuizSubmit() {
  const z = _jobQuiz;
  if (!z || z.done) return;
  if (z.qs.some((q, i) => z.ans[i] == null)) { showToast('還有題目沒作答。'); return; }
  z.done = submitJobQuiz(z.jobId, z.qs, z.ans);
  renderJobQuiz();
}
function renderJobQuiz() {
  const z = _jobQuiz;
  if (!z) return;
  let m = document.getElementById('job-quiz');
  const keep = m ? (m.querySelector('.job-quiz-list') || {}).scrollTop || 0 : 0;
  if (!m) {
    m = document.createElement('div');
    m.id = 'job-quiz';
    m.className = 'modal-overlay';
    document.body.appendChild(m);
  }
  const jd = JOB_TREE[z.jobId];
  const done = z.done;
  const list = z.qs.map((q, i) => `<div class="job-quiz-q">
      <div class="job-quiz-title">${i + 1}. ${shopEsc(q.q)}</div>
      ${q.options.map((o, j) => {
        const cls = done ? (j === q.answer ? ' right' : z.ans[i] === j ? ' wrong' : '') : z.ans[i] === j ? ' picked' : '';
        return `<button class="job-quiz-opt${cls}" ${done ? 'disabled' : `onclick="jobQuizPick(${i},${j})"`}>${shopEsc(o)}</button>`;
      }).join('')}</div>`).join('');
  const answered = z.ans.filter(x => x != null).length;
  const foot = !done
    ? `<button class="btn-small" onclick="closeJobQuiz()">先不考</button><button class="btn-small active" onclick="jobQuizSubmit()">交卷（${answered}／${z.qs.length}）</button>`
    : done.pass
      ? `<span class="job-quiz-score pass">答對 ${done.score} 題，通過！</span><button class="btn-small active" onclick="closeJobQuiz();confirmJobChange('${z.jobId}')">🎓 轉職成${shopEsc(jd.name)}</button>`
      : `<span class="job-quiz-score">答對 ${done.score} 題，要 ${JOB_QUIZ_PASS} 題才過</span><button class="btn-small" onclick="closeJobQuiz()">關閉</button><button class="btn-small active" onclick="openJobQuiz('${z.jobId}')">重考（換一份）</button>`;
  m.innerHTML = `<div class="modal-box job-quiz">
    <h3 class="modal-title">📝 ${shopEsc(jd.name)}轉職考試 <small>${JOB_QUIZ_COUNT} 題答對 ${JOB_QUIZ_PASS} 題過關，沒過可以重考</small></h3>
    <div class="job-quiz-list">${list}</div>
    <div class="modal-confirm job-quiz-foot">${foot}</div></div>`;
  m.querySelector('.job-quiz-list').scrollTop = done ? 0 : keep;
}

function openDojoIntro() {
  const id = typeof dojoNextMobId === 'function' && dojoNextMobId();
  const def = id && MONSTERS[id];
  if (!def) return;
  closeDojoIntro();
  const d = state.dojo;
  const moves = bossMoveNames(id, BOSS_RULES.dojo);
  const res = def.elementResistance || {};
  const weak = Object.keys(res).filter(k => res[k] > 100).sort((a, b) => res[b] - res[a]).map(k => `${ELEMENT_NAMES[k] || k} ${res[k]}%`).join('、');
  const row = (k, v) => `<div class="dojo-intro-row"><span>${k}</span><b>${v}</b></div>`;
  const m = document.createElement('div');
  m.id = 'dojo-intro';
  m.className = 'modal-overlay';
  m.onclick = e => { if (e.target === m) closeDojoIntro(); };
  m.innerHTML = `<div class="modal-box dojo-intro">
    <h3 class="modal-title">🥋 第 ${d.floor + 1}／${DOJO_FLOORS} 關</h3>
    <div class="dojo-intro-body">
      <div class="dojo-intro-head"><img src="${monsterImgSrc(id)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('monster')}'">
        <div><div class="dojo-intro-name">${shopEsc(def.name)} <small>Lv.${def.level}</small></div><div class="monster-tags">${monsterTagsHtml(def)}</div></div></div>
      ${row('HP', (def.hp || 0).toLocaleString())}${row('攻擊', (def.atk || 0).toLocaleString())}
      ${row('防禦／魔防', `${def.def || 0}／${def.mdef || 0}`)}${row('命中／迴避', `${def.hit || 0}／${def.flee || 0}`)}
      ${weak ? row('弱點屬性', weak) : ''}
      ${moves.length ? `<div class="dojo-intro-moves">招式：${moves.map(shopEsc).join('、')}</div>` : ''}
    </div>
    <div class="modal-confirm dojo-intro-btns"><button class="btn-small" onclick="closeDojoIntro()">再等等</button>
      <button class="btn-small active" onclick="closeDojoIntro();dojoNextFloor();syncDojoHud()">⚔️ 挑戰</button></div></div>`;
  document.body.appendChild(m);
}
/* 獲得道具提示（使用者 2026-12-24，照 RO 的獲得視窗）：轉蛋、卡冊、箱子開出東西時在畫面上方跳出，
   幾秒後自己消失，點一下提早關。gains：[{ id, qty, rare }]；一次開很多種時大獎排前面、只列前幾種 */
const GAIN_ROWS_MAX = 8, GAIN_BOX_MAX = 4;
function showItemGain(gains, from, gift) {   // gift：登入補發，寫明原因、留久一點
  if (!gains || !gains.length) return;
  let box = document.getElementById('item-gains');
  if (!box) { box = document.createElement('div'); box.id = 'item-gains'; document.body.appendChild(box); }
  const list = gains.slice().sort((a, b) => (b.rare ? 1 : 0) - (a.rare ? 1 : 0) || (ITEMS[b.id].sell || 0) - (ITEMS[a.id].sell || 0));
  const rest = list.length - GAIN_ROWS_MAX;
  const el = document.createElement('div');
  el.className = 'item-gain';
  el.innerHTML = (gift ? `<div class="item-gain-from">🎁 ${shopEsc(from)}</div>` : list.length > 1 ? `<div class="item-gain-from">${shopEsc(from)} 開出 ${list.length} 種</div>` : '')
    + list.slice(0, GAIN_ROWS_MAX).map(g => `<div class="item-gain-row${g.rare ? ' rare' : ''}">
      <img src="${itemImgSrc(g.id)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'"><span>${shopEsc(getItemDisplayName(g.id))} 獲得 ${g.qty.toLocaleString()} 個</span></div>`).join('')
    + (rest > 0 ? `<div class="item-gain-from">…還有 ${rest} 種，請到背包查看</div>` : '');
  const bye = () => { el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  el.onclick = bye;
  box.appendChild(el);
  while (box.children.length > GAIN_BOX_MAX) box.firstChild.remove();
  setTimeout(bye, gift ? 15000 : list.length > 1 ? 7000 : 3500);
}
/* 道館彈窗：每關獎勵、全破結算；幾秒後自己消失，點一下提早關 */
function showDojoToast(title, body, onTap) {
  let box = document.getElementById('dojo-toasts');
  if (!box) { box = document.createElement('div'); box.id = 'dojo-toasts'; box.className = 'dojo-toasts'; document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = 'dojo-toast';
  el.innerHTML = `<b>${shopEsc(title)}</b>${body ? `<div>${shopEsc(body)}</div>` : ''}`;
  const bye = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.onclick = () => { bye(); if (onTap) onTap(); };
  box.appendChild(el);
  setTimeout(bye, onTap ? 6000 : 3500);
}
function syncGvgHud() {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let el = document.getElementById('bf-gvg-hud');
  const g = state && state.gvg;
  if (!g) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'bf-gvg-hud'; el.className = 'bf-gmt-hud'; bfTopStack(scene).appendChild(el); }
  const v = state.vDuel;
  const phase = g.phase === 'defenders' ? `${g.spar ? '打贏新兵' : '打倒城主隊伍'}${v ? '　剩 ' + fmtMs(Math.max(0, v.startAt + v.limitMs - gameNow())) : ''}`
    : g.phase === 'emperium' ? `打破華麗金屬${g.shared ? '　剩 ' + fmtMs(Math.max(0, g.until - gameNow())) : ''}` : g.phase === 'upload' ? '上傳守城隊伍中…' : '';
  const html = `🏰 ${(gvgCastleDef(g.castleId) || {}).name || '攻城戰'}　${phase}
    <button class="bf-hud-btn" onclick="event.stopPropagation();uiConfirm('確定離開城堡？').then(ok=>{if(ok)gvgLeave()})">離開</button>`;
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
}
// 戰鬥畫面上方：輪次、總剩餘時間、放棄
function syncGmtHud() {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  let el = document.getElementById('bf-gmt-hud');
  const g = state && state.gmt;
  if (!g) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'bf-gmt-hud'; el.className = 'bf-gmt-hud'; bfTopStack(scene).appendChild(el); }
  const left = Math.max(0, g.endAt - gameNow());
  const wait = g.nextAt && !state.vDuel ? `　下一輪 ${Math.max(0, Math.ceil((g.nextAt - gameNow()) / 1000))} 秒` : '';
  const html = `🏟️ 吉芬魔法大賽　第 ${Math.max(1, g.round)}／${GMT_ROUNDS} 輪　剩 ${fmtMs(left)}${wait}
    <button class="bf-hud-btn" onclick="event.stopPropagation();uiConfirm('確定放棄？會照已打贏的輪數給硬幣。').then(ok=>{if(ok)gmtAbandon()})">放棄</button>`;
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
}

/* ---------------- 公告跑馬燈（js/announce.js 的 broadcast() 呼叫） ----------------
   戰鬥畫面最上方一條黃字由右往左跑（RO 廣播），一次一則，排隊播。點一下跳過 */
const _bcQueue = [];
let _bcPlaying = false;
function showBroadcast(text, kind) {
  _bcQueue.push({ text, kind });
  if (_bcQueue.length > 5) _bcQueue.shift();
  if (!_bcPlaying) playNextBroadcast();
}
function playNextBroadcast() {
  const host = document.getElementById('battle-scene') || document.body;
  let bar = document.getElementById('broadcast-bar');
  const next = _bcQueue.shift();
  if (!next) { _bcPlaying = false; if (bar) bar.classList.remove('on'); return; }
  _bcPlaying = true;
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'broadcast-bar';
    bar.onclick = () => { clearTimeout(bar._t); playNextBroadcast(); };
    host.appendChild(bar);
  }
  bar.className = 'on ' + (next.kind || 'info');
  bar.innerHTML = `<span class="bc-text">📢 ${shopEsc(next.text)}</span>`;
  // 使用者 2026-11-23：速度放慢到原本一半（秒數 ×2）
  const sec = Math.max(14, Math.min(28, next.text.length * 0.56));
  bar.firstChild.style.animationDuration = sec + 's';
  clearTimeout(bar._t);
  bar._t = setTimeout(playNextBroadcast, sec * 1000);
}

/* 變身（培坎納比恩卡片 → 巨石怪）：身上有帶 transform 的觸發加成時，玩家立繪換成那隻怪，到期換回。
   使用者 2026-12-07：大小比照戰場上的怪（mobBoxSize 同一套倍率），用怪物動畫圖集，
   平常待機、玩家出手時播一次怪物攻擊動作；沒有圖集的怪才用靜態圖。圖集朝左，面向右時水平翻轉。 */
let _transformShown = '';
const bfTf = { atkT0: -1e9, act: '', t0: 0, key: '' };
function updateTransformSprite() {
  const box = document.getElementById('player-sprite');
  if (!box || !state) return;
  const b = (state.buffs || []).find(x => x && x.transform && x.msRemaining > 0 && MONSTERS[x.transform]);
  const want = b ? b.transform : '';
  if (want === _transformShown) return;
  _transformShown = want;
  let el = document.getElementById('player-transform');
  if (!want) { box.classList.remove('transformed'); if (el) el.remove(); return; }
  if (el) el.remove();
  const def = MONSTERS[want];
  const d = MOB_ANIM && MOB_ANIM[String(def.imgId)];
  if (d && d.actions) {
    el = document.createElement('div');
    el.innerHTML = '<div class="tf-img"></div>';
  } else {
    el = document.createElement('img');
    el.alt = '';
    el.onload = () => mobStaticSize(el);
    el.src = `images/monsters/${def.imgId}.png`;
  }
  el.id = 'player-transform';
  el.title = def.name;
  box.appendChild(el);
  bfTf.key = ''; bfTf.act = '';
  box.classList.add('transformed');
  syncTransformSprite(bfFaceRight);
}
function playTransformAttack() { bfTf.atkT0 = gameNow(); }
// 每幀由 layoutBattlefield 呼叫
function syncTransformSprite(faceRight) {
  const el = document.getElementById('player-transform');
  if (!el || el.tagName === 'IMG' || !_transformShown) return;
  const def = MONSTERS[_transformShown];
  const d = def && MOB_ANIM && MOB_ANIM[String(def.imgId)];
  if (!d || !d.actions) return;
  mobAnimEnsureRows(d);
  const now = gameNow();
  const atk = d.actions.attack;
  let act = mobLoopAct(d), t0 = bfTf.t0;
  if (atk && now - bfTf.atkT0 < atk.frames * (atk.delay || 100)) { act = 'attack'; t0 = bfTf.atkT0; }
  else if (act !== bfTf.act) t0 = bfTf.t0 = now;
  bfTf.act = act;
  const a = d.actions[act];
  if (!a) return;
  const f = a.start + Math.floor((now - t0) / (a.delay || 100)) % a.frames;
  const k = d.px || Math.min(MOB_PX_SCALE, MOB_MAX_H / d.fit[1]);
  const w = d.cell[0] * k, h = d.cell[1] * k, ax = d.anchor[0] * k, ay = d.anchor[1] * k;
  const key = def.imgId + ':' + f + ':' + (faceRight ? 1 : 0);
  if (bfTf.key === key) return;
  bfTf.key = key;
  const img = el.firstChild;
  el.style.width = w.toFixed(1) + 'px'; el.style.height = h.toFixed(1) + 'px';
  // 腳底錨點對準角色框的底部中央
  el.style.left = 'calc(50% - ' + (faceRight ? w - ax : ax).toFixed(1) + 'px)';
  el.style.bottom = (-(h - ay)).toFixed(1) + 'px';
  img.style.transform = faceRight ? 'scaleX(-1)' : '';
  img.style.background = `url(${MOB_ANIM_DIR}${def.imgId}.png?v=${d.v}) ${(-(f % d.cols) * w).toFixed(1)}px ${(-Math.floor(f / d.cols) * h).toFixed(1)}px / ${(d.cols * w).toFixed(1)}px ${(d._rows * h).toFixed(1)}px no-repeat`;
}
