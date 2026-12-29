/* ---------------- 意見回饋（T22；2026-12-20 加回覆與管理）----------------
   伺服器：world-chat src/feedback.ts。分頁（「投票」在 js/poll.js）：
     寫回饋   ：分類＋內容（最多 1000 字），每次都要過 Turnstile。有登入就帶 token（記下帳號，才收得到回覆）；附上職業、等級、地圖
     我的回饋 ：自己送過的、作者的回覆。登入的可以接著回；沒登入的憑「查詢碼」（送出時伺服器給、存在這台瀏覽器）看，只能看
     大家的回饋：公開回覆板（2026-12-23），不用登入。管理員挑過、改過文字的才會出現
     管理     ：伺服器說這個帳號是管理員才出現（名單在雲端機密設定）。按鈕藏不藏只是畫面，權限由伺服器每次檢查
   紅點（☰ 與「意見回饋」那一列）：有沒看過的回覆，或管理員有待處理的回饋；連上雲端時問一次，之後每 5 分鐘問一次。 */
const FEEDBACK_MAX = 1000;
const FEEDBACK_POLL_MS = 5 * 60 * 1000;
const FEEDBACK_GUEST_POLL_MS = 30 * 60 * 1000;   // 沒登入的問慢一點，省伺服器用量
const FEEDBACK_GUEST_KEY = 'ro_idle_feedback_guest';
const feedbackGuest = () => { try { return localStorage.getItem(FEEDBACK_GUEST_KEY); } catch (e) { return null; } };
const FEEDBACK_CATS = { bug: '🐞 問題回報', idea: '💡 建議', other: '💬 其他' };
const FEEDBACK_CONTACT = '📩 作者來訊';   // category＝contact：管理員主動傳的，第一則是作者寫的
const FEEDBACK_STATUS = { open: '待處理', replied: '已回覆', closed: '已結案' };
const feedback = { tab: 'write', category: 'bug', text: '', token: null, widget: null, busy: false, msg: '', sent: false, linked: false,
  unread: 0, admin: false, open: 0, polls: 0, pollTodo: 0, pollDoneAt: 0,          // 最近一次問到的狀態
  threads: null, more: false, filter: 'open', loading: false, drafts: {}, seq: 0,
  pubEdit: null, guestAt: 0, compose: null };   // pubEdit：管理員正在編輯公開內容的那一則 { id, text }；guestAt：上次用查詢碼問的時間；compose：正在寫的主動訊息 { to, text, perf, people }
const FEEDBACK_ERRORS = {
  RATE_LIMITED: '操作太快了，請稍等一分鐘。', CHALLENGE_FAILED: '人機驗證失敗，請重新驗證。', TOO_LONG: `最多 ${FEEDBACK_MAX} 字。`,
  INVALID_INPUT: '內容有不能使用的字元，請檢查後再送。', NOT_FOUND: '找不到這則回饋，可能已經刪除。', FORBIDDEN: '這個帳號沒有管理權限。',
  OTHER_DEVICE: '帳號已在其他裝置登入，這台不能看回覆。', NO_ACCOUNT: '找不到這個帳號。', TOO_MANY_REPLIES: '這串對話太長了，請另外寫一則新的回饋。',
};
const feedbackErr = code => FEEDBACK_ERRORS[code] || cloudErr(code);

/* 紅點。跟帳號綁在一起：登出或換帳號就歸零 */
async function feedbackCheck(force) {
  const token = cloudFeedbackToken();
  if (!token) return feedbackCheckGuest(force);
  feedback.guestAt = 0;
  if (cloud.status !== 'ok' && !cloud.banned) return;
  try {
    const r = await cloudPost('/feedback/status', { token });
    if (r.status === 200) Object.assign(feedback, { unread: r.data.unread, admin: !!r.data.admin, open: r.data.open, polls: r.data.polls || 0, pollTodo: r.data.pollTodo || 0, pollDoneAt: r.data.pollDoneAt || 0, pollNext: r.data.pollNext || null });
  } catch (e) { /* 連不上就等下次 */ }
  feedbackRefreshDot();
}
async function feedbackCheckGuest(force) {
  Object.assign(feedback, { admin: false, open: 0, polls: 0, pollTodo: 0, pollDoneAt: 0, pollNext: null });
  const guest = feedbackGuest();
  if (!guest) feedback.unread = 0;
  else if (force || Date.now() - feedback.guestAt >= FEEDBACK_GUEST_POLL_MS) {
    feedback.guestAt = Date.now();
    try {
      const r = await cloudPost('/feedback/guest/status', { guest });
      if (r.status === 200 && !cloudFeedbackToken()) feedback.unread = r.data.unread;
    } catch (e) { /* 連不上就等下次 */ }
  }
  feedbackRefreshDot();
}
function feedbackRefreshDot() {
  pollBar();
  const on = feedback.unread > 0 || feedback.open > 0 || pollBadgeN() > 0;
  const row = document.getElementById('btn-feedback'), menu = document.getElementById('btn-menu');
  if (row) row.classList.toggle('has-unseen', on);
  if (menu) menu.classList.toggle('has-unseen', on);
  const tabs = document.getElementById('feedback-tabs');
  if (tabs) tabs.innerHTML = feedbackTabsHtml();
}
(function feedbackStart() {
  if (!CLOUD_HAS_DOM || location.protocol === 'file:') return;
  setInterval(() => { if (!document.hidden) feedbackCheck(); }, FEEDBACK_POLL_MS);
  setTimeout(() => { if (!cloudFeedbackToken()) feedbackCheck(); }, 3000);   // 有登入的由 cloud_save.js 連上時問
})();

async function openFeedbackModal() {
  const m = document.getElementById('feedback-modal');
  if (!m) return;
  Object.assign(feedback, { msg: '', sent: false, threads: null });
  // 先用上次問到的狀態決定開哪一頁：有新回覆 → 我的回饋；管理員有待處理 → 管理
  const tab = feedback.unread ? 'mine' : pollBadgeN() ? 'poll' : feedback.admin && feedback.open ? 'admin' : 'write';
  m.classList.remove('hidden');
  await feedbackTab(tab);
  feedbackCheck();   // 等讀完再問：同時問會拿到清掉未讀之前的數字
}
function closeFeedbackModal() {
  const m = document.getElementById('feedback-modal');
  if (m) m.classList.add('hidden');
}
function feedbackTabsHtml() {
  const tabs = [['write', '✏️ 寫回饋', 0]];
  if (cloudFeedbackToken() || feedbackGuest()) tabs.push(['mine', '📨 我的回饋', feedback.unread]);
  tabs.push(['public', '📢 大家的回饋', 0]);
  if (cloudFeedbackToken() && (feedback.polls || feedback.admin)) tabs.push(['poll', '🗳️ 投票', pollBadgeN()]);
  if (cloudConf() && feedback.admin) tabs.push(['admin', '🛠️ 管理', feedback.open]);
  return tabs.map(([k, label, n]) =>
    `<button class="btn-chip ${k === feedback.tab ? 'active' : ''}" onclick="feedbackTab('${k}')">${label}${n ? ` <span class="quest-sub-n">${n}</span>` : ''}</button>`).join('');
}
function feedbackTab(tab) {
  feedback.tab = tab;
  feedback.msg = '';
  if (tab === 'write') { renderFeedback(); return null; }
  if (tab === 'poll') { feedback.seq++; Object.assign(poll, { votes: null, edit: null }); return pollLoad(); }
  return feedbackLoad();
}
function feedbackFilter(f) { feedback.filter = f; feedbackLoad(); }
/* 讀對話。older＝管理分頁往前翻，接在後面 */
async function feedbackLoad(older) {
  const token = cloudFeedbackToken(), tab = feedback.tab, seq = ++feedback.seq;
  const guest = !token && tab === 'mine' ? feedbackGuest() : null;
  if (!token && !guest && tab !== 'public') { feedback.tab = 'write'; renderFeedback(); return; }
  const last = older && feedback.threads && feedback.threads[feedback.threads.length - 1];
  if (!last) feedback.threads = null;
  feedback.loading = true;
  renderFeedback();
  let msg = '';
  try {
    const r = await (tab === 'public' ? cloudPost('/feedback/public', last ? { before: last.publicAt } : {})
      : guest ? cloudPost('/feedback/guest/mine', { guest })
        : cloudPost(tab === 'admin' ? '/feedback/admin/list' : '/feedback/mine',
          Object.assign({ token }, tab === 'admin' ? { filter: feedback.filter } : {}, last ? { before: last.id } : {})));
    if (seq !== feedback.seq || tab !== feedback.tab) return;   // 已經切到別頁
    if (r.status === 200) {
      feedback.threads = last ? feedback.threads.concat(r.data.threads) : r.data.threads;
      feedback.more = !!r.data.more;
      if (tab === 'mine') { feedback.unread = 0; feedbackRefreshDot(); }
    } else msg = feedbackErr(r.data.error);
  } catch (e) {
    if (seq !== feedback.seq) return;
    msg = cloudErr();
  }
  feedback.loading = false;
  if (msg) feedback.msg = msg;
  renderFeedback();
}
/* 回覆、結案。成功後重讀這一頁 */
async function feedbackAct(path, body) {
  const token = cloudFeedbackToken();
  if (!token || feedback.busy) return false;
  feedback.busy = true; feedback.msg = '';
  renderFeedback();
  let done = false;
  try {
    const r = await cloudPost(path, Object.assign({ token }, body));
    if (r.status === 200) done = true;
    else feedback.msg = feedbackErr(r.data.error);
  } catch (e) { feedback.msg = cloudErr(); }
  feedback.busy = false;
  if (done) { await feedbackLoad(); feedbackCheck(); } else renderFeedback();
  return done;
}
async function feedbackReply(id) {
  const key = feedback.tab + id, text = (feedback.drafts[key] || '').trim();
  if (!text) { feedback.msg = '請先寫一點內容。'; renderFeedback(); return; }
  const admin = feedback.tab === 'admin';
  if (await feedbackAct(admin ? '/feedback/admin/reply' : '/feedback/reply', { id, text })) {
    delete feedback.drafts[key];
    renderFeedback();
    showToast(admin ? '已回覆' : '已送出');
  }
}
async function feedbackClose(id, closed) {
  if (await feedbackAct('/feedback/admin/close', { id, closed })) showToast(closed ? '已結案，90 天後刪除' : '已重新打開');
}

/* 公開到回覆板：先編輯要顯示的文字（拿掉個人資料）再公開 */
function feedbackPubOpen(id) {
  const t = (feedback.threads || []).find(x => x.id === id);
  feedback.pubEdit = t ? { id, text: t.publicText != null ? t.publicText : t.text } : null;
  renderFeedback();
}
function feedbackPubCancel() { feedback.pubEdit = null; renderFeedback(); }
async function feedbackPubSave(id, on) {
  const text = on ? feedback.pubEdit.text.trim() : null;
  if (on && !text) { feedback.msg = '請先寫一點內容。'; renderFeedback(); return; }
  if (await feedbackAct('/feedback/admin/public', { id, text })) {
    feedback.pubEdit = null;
    renderFeedback();
    showToast(on ? '已公開' : '已取消公開');
  }
}

/* 管理員主動傳訊息：選聊天室的玩家（有登入雲端的才對得到帳號）或直接打帳號 */
async function feedbackComposeOpen() {
  feedback.compose = { to: '', text: '', perf: false, people: null };
  renderFeedback();
  let people = [];
  try {
    const r = await cloudPost('/feedback/admin/people', { token: cloudFeedbackToken() });
    if (r.status === 200) people = r.data.people;
  } catch (e) { /* 名單拿不到，還是可以直接打帳號 */ }
  if (feedback.compose) feedback.compose.people = people;
  renderFeedback();
}
const FEEDBACK_PERF_TEXT = '你在聊天室提到手機會卡，想請你幫忙測一次，讓我找出原因。\n\n1. 按下面的「開始效能測試」，遊戲會重新載入。\n2. 進入遊戲，帶隊到平常會卡的地圖。\n3. 按右下角的「一鍵測試」，約 6 分鐘，中途請不要切到別的程式或關螢幕。\n\n錄完會自動上傳，內容是畫面速度、地圖、隊伍職業、手機型號和瀏覽器。';
function feedbackComposePerf(on) {
  const c = feedback.compose;
  c.perf = on;
  if (on && !c.text.trim()) c.text = FEEDBACK_PERF_TEXT;
  renderFeedback();
}
async function feedbackComposeSend() {
  const c = feedback.compose;
  if (!c.to.trim() || !c.text.trim()) { feedback.msg = '帳號和內容都要填。'; renderFeedback(); return; }
  if (await feedbackAct('/feedback/admin/new', { username: c.to, text: c.text, perf: c.perf })) { feedback.compose = null; renderFeedback(); showToast('已傳送，玩家的選單會亮紅點'); }
}
function feedbackComposeHtml() {
  const c = feedback.compose;
  if (!c) return '<div class="cloud-btns"><button class="btn-small" onclick="feedbackComposeOpen()">📩 主動傳訊息</button></div>';
  const people = c.people || [], opts = people.map(p => `<option value="${shopEsc(p.username)}" ${p.username === c.to ? 'selected' : ''}>${shopEsc(p.name)}（${shopEsc(p.username)}）${feedbackTime(p.at).slice(5)}</option>`).join('');
  return `<div class="fb-thread"><div class="fb-head"><b>📩 主動傳訊息</b></div>
    <select class="ab-select fb-to" onchange="feedback.compose.to=this.value;renderFeedback()"><option value="">${c.people ? '選最近進過聊天室的玩家' : '讀取中…'}</option>${opts}</select>
    <input class="ab-select fb-to" placeholder="或直接輸入帳號" value="${shopEsc(c.to)}" oninput="feedback.compose.to=this.value">
    <textarea class="feedback-text ab-select" maxlength="${FEEDBACK_MAX}" placeholder="內容（最多 ${FEEDBACK_MAX} 字）" oninput="feedback.compose.text=this.value">${shopEsc(c.text)}</textarea>
    <label class="fb-perf"><input type="checkbox" ${c.perf ? 'checked' : ''} onchange="feedbackComposePerf(this.checked)"> 邀請他測一次效能（只有這個帳號能用，7 天內有效）</label>
    <div class="cloud-btns"><button class="btn-small active" ${feedback.busy ? 'disabled' : ''} onclick="feedbackComposeSend()">傳送</button><button class="btn-small ghost" onclick="feedback.compose=null;renderFeedback()">取消</button></div></div>`;
}
/* 效能測試邀請：玩家看到開始鈕，管理員看到狀態 */
function feedbackPerfHtml(t, admin) {
  if (!t.perf) return '';
  if (admin) return `<div class="fb-meta">效能測試邀請：${{ ok: '還沒測', used: '✔ 已上傳', expired: '已過期' }[t.perf]}</div>`;
  if (t.perf !== 'ok') return `<div class="empty-hint">${t.perf === 'used' ? '✔ 已收到你的測試結果，謝謝幫忙！' : '這次的測試邀請已經過期。'}</div>`;
  return '<div class="cloud-btns"><button class="btn-small active" onclick="feedbackPerfGo()">▶ 開始效能測試</button></div>';
}
function feedbackPerfGo() { location.href = location.pathname + '?perf=1&invite=1'; }

function feedbackTime(t) {
  const d = new Date(t), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
/* 送出時附的資訊（給管理員看）。內容是別人的瀏覽器送的，一律當純文字 */
function feedbackMetaText(meta) {
  let m = null;
  try { m = JSON.parse(meta || 'null'); } catch (e) { return ''; }   // 超過 500 字會被截斷
  if (!m || typeof m !== 'object') return '';
  const s = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '');
  const job = typeof JOB_TREE !== 'undefined' && JOB_TREE[m.job] ? JOB_TREE[m.job].name : s(m.job);
  const map = typeof MAPS !== 'undefined' && MAPS.find(x => x.id === m.map);
  return [m.lv ? `${job} Lv.${s(m.lv)}` : '', map ? map.name : s(m.map), m.build ? `版本 ${s(m.build)}` : '', s(m.ua)].filter(Boolean).join('｜');
}
function feedbackPubHtml(t) {
  const e = feedback.pubEdit, off = feedback.busy ? 'disabled' : '';
  if (!e || e.id !== t.id) return '';
  return `<div class="fb-pub"><div class="empty-hint">公開後所有人都看得到下面這段文字，以及你在這則的<b>全部回覆</b>。帳號、職業、瀏覽器和玩家後來的補充不會公開。</div>
    <textarea class="feedback-text ab-select fb-reply" maxlength="${FEEDBACK_MAX}" oninput="feedback.pubEdit.text=this.value">${shopEsc(e.text)}</textarea>
    <div class="cloud-btns"><button class="btn-small active" ${off} onclick="feedbackPubSave(${t.id},true)">${t.publicText != null ? '儲存' : '公開'}</button>
      ${t.publicText != null ? `<button class="btn-small" ${off} onclick="feedbackPubSave(${t.id},false)">取消公開</button>` : ''}
      <button class="btn-small ghost" onclick="feedbackPubCancel()">關閉</button></div></div>`;
}
function feedbackThreadHtml(t, admin) {
  const bubble = (mine, who, at, text) => `<div class="fb-msg ${mine ? 'mine' : ''}"><div class="fb-who">${who}　${feedbackTime(at)}</div><div class="fb-text">${shopEsc(text)}</div></div>`;
  const pub = feedback.tab === 'public';
  const byAuthor = t.category === 'contact';
  const player = admin ? shopEsc(t.username || '沒登入的玩家') : pub ? '玩家' : '你';
  const author = admin ? '你（作者）' : '作者';
  const key = feedback.tab + t.id, draft = feedback.drafts[key] || '';
  const canReply = admin || (!pub && !!cloudFeedbackToken());
  const hint = admin && !t.username ? (t.guest ? '沒登入：他用同一個瀏覽器開遊戲就看得到回覆。' : '沒登入、也沒有查詢碼：要公開，他才看得到回覆。')
    : !admin && !pub && !canReply ? '要補充的話，請另外寫一則。' : '';
  return `<div class="fb-thread ${t.status}">
    <div class="fb-head"><b>${byAuthor ? FEEDBACK_CONTACT : FEEDBACK_CATS[t.category] || FEEDBACK_CATS.other}</b>${admin && byAuthor ? `<small>給 ${shopEsc(t.username)}</small>` : ''}<span class="fb-status">${FEEDBACK_STATUS[t.status] || ''}</span>${t.unread && !admin ? '<span class="quest-sub-n">新回覆</span>' : ''}${admin && t.publicText != null ? '<span class="fb-status">📢 公開中</span>' : ''}</div>
    ${byAuthor ? bubble(admin, author, t.at, t.text) : bubble(!admin && !pub, player, t.at, t.text)}
    ${feedbackPerfHtml(t, admin)}
    ${admin && t.meta && !byAuthor ? `<div class="fb-meta">${shopEsc(feedbackMetaText(t.meta))}</div>` : ''}
    ${t.replies.map(r => bubble(r.admin === admin, r.admin ? author : player, r.at, r.text)).join('')}
    ${canReply ? `<textarea class="feedback-text ab-select fb-reply" maxlength="${FEEDBACK_MAX}" placeholder="${admin ? '回覆這位玩家' : '接著回覆'}（最多 ${FEEDBACK_MAX} 字）" oninput="feedback.drafts['${key}']=this.value">${shopEsc(draft)}</textarea>`
    : ''}
    ${hint ? `<div class="empty-hint">${hint}</div>` : ''}
    ${admin ? feedbackPubHtml(t) : ''}
    <div class="cloud-btns">
      ${canReply ? `<button class="btn-small active" ${feedback.busy ? 'disabled' : ''} onclick="feedbackReply(${t.id})">回覆</button>` : ''}
      ${admin ? `<button class="btn-small" ${feedback.busy ? 'disabled' : ''} onclick="feedbackClose(${t.id},${t.status !== 'closed'})">${t.status === 'closed' ? '重新打開' : '結案'}</button>
        ${byAuthor ? '' : `<button class="btn-small" onclick="feedbackPubOpen(${t.id})">📢 ${t.publicText != null ? '公開內容' : '公開'}</button>`}` : ''}
    </div></div>`;
}
function feedbackThreadsHtml() {
  const admin = feedback.tab === 'admin';
  const chips = admin ? `<div class="inv-subs">${[['open', '待處理'], ['replied', '已回覆'], ['closed', '已結案'], ['all', '全部']].map(([k, label]) =>
    `<button class="btn-chip ${k === feedback.filter ? 'active' : ''}" onclick="feedbackFilter('${k}')">${label}</button>`).join('')}</div>` : '';
  const list = feedback.threads;
  const body = list ? (list.length ? list.map(t => feedbackThreadHtml(t, admin)).join('') : `<div class="empty-hint">${admin ? '這裡沒有回饋。' : feedback.tab === 'public' ? '還沒有公開的回饋。' : '還沒有送過回饋。送出的回饋會列在這裡，作者回覆時會亮紅點。'}</div>`)
    : feedback.loading ? '<div class="empty-hint">讀取中…</div>' : '';
  const more = (admin || feedback.tab === 'public') && list && feedback.more ? `<div class="cloud-btns"><button class="btn-small" ${feedback.loading ? 'disabled' : ''} onclick="feedbackLoad(true)">看更早的</button></div>` : '';
  const intro = feedback.tab === 'public' ? '<div class="empty-hint">作者挑出來公開回覆的回饋，不用登入就能看。</div>'
    : !admin && !cloudFeedbackToken() ? '<div class="empty-hint">⚠ 沒登入時，紀錄跟著這台瀏覽器：清掉瀏覽器資料或換裝置就看不到了。</div>' : '';
  return (admin ? feedbackComposeHtml() : '') + chips + intro + feedbackMsgHtml() + body + more;
}
const feedbackMsgHtml = () => (feedback.msg ? `<div class="cloud-msg">${shopEsc(feedback.msg)}</div>` : '');

function renderFeedback() {
  const el = document.getElementById('feedback-modal-body');
  if (!el) return;
  const top = el.scrollTop;
  el.innerHTML = `<div id="feedback-tabs" class="inv-subs">${feedbackTabsHtml()}</div>` + (feedback.tab === 'write' ? feedbackWriteHtml() : feedback.tab === 'poll' ? pollTabHtml() : feedbackThreadsHtml());
  el.scrollTop = top;
  if (feedback.tab === 'write' && !feedback.sent) feedbackRenderTurnstile();
}
function feedbackWriteHtml() {
  if (feedback.sent) {
    return `<div class="empty-hint">已收到，謝謝你的回饋！${feedback.linked || feedbackGuest() ? '作者回覆時，☰ 會亮紅點，到「我的回饋」看。' : ''}</div>
      <div class="cloud-btns"><button class="btn-small" onclick="feedback.sent=false;feedback.text='';renderFeedback()">再寫一則</button></div>`;
  }
  const opt = v => `<option value="${v}" ${feedback.category === v ? 'selected' : ''}>${FEEDBACK_CATS[v]}</option>`;
  return `<div class="empty-hint">遇到問題、有想法都可以寫在這裡。作者會看，但不一定會個別回覆。</div>
    ${cloudFeedbackToken() ? '' : '<div class="empty-hint">你沒有登入雲端帳號：作者的回覆只有<b>這台瀏覽器</b>看得到，清掉瀏覽器資料或換裝置就看不到了。</div>'}
    <div class="cloud-form">
      <select id="feedback-cat" class="ab-select" onchange="feedback.category=this.value">${Object.keys(FEEDBACK_CATS).map(opt).join('')}</select>
      <textarea id="feedback-text" class="feedback-text ab-select" maxlength="${FEEDBACK_MAX}" placeholder="發生了什麼事？怎麼重現？（最多 ${FEEDBACK_MAX} 字）"
        oninput="feedback.text=this.value;document.getElementById('feedback-count').textContent=[...this.value].length+' / ${FEEDBACK_MAX}'">${shopEsc(feedback.text)}</textarea>
      <div id="feedback-count" class="feedback-count">${[...feedback.text].length} / ${FEEDBACK_MAX}</div>
      <div id="feedback-turnstile"></div>
    </div>${feedbackMsgHtml()}
    <div class="cloud-btns"><button class="btn btn-primary" ${feedback.busy ? 'disabled' : ''} onclick="sendFeedback()">送出</button></div>`;
}
function feedbackRenderTurnstile() {
  feedback.token = null;
  const render = () => {
    if (!window.turnstile || !document.getElementById('feedback-turnstile')) return;
    feedback.widget = window.turnstile.render('#feedback-turnstile', {
      sitekey: CLOUD_TURNSTILE_KEY,
      callback: t => { feedback.token = t; },
      'expired-callback': () => { feedback.token = null; },
    });
  };
  if (window.turnstile) { render(); return; }
  let s = document.getElementById('cloud-turnstile-script');
  if (!s) {
    s = document.createElement('script');
    s.id = 'cloud-turnstile-script';
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    document.head.appendChild(s);
  }
  s.addEventListener('load', render);
}
function feedbackMeta() {
  const m = { build: typeof GAME_BUILD === 'string' ? GAME_BUILD : '', page: location.pathname, ua: navigator.userAgent.slice(0, 120) };
  if (typeof state !== 'undefined' && state && cloudInGame()) {
    Object.assign(m, { job: state.jobId, lv: state.baseLevel, map: state.mapId });
  }
  return m;
}
async function sendFeedback() {
  const text = feedback.text.trim();
  if (!text) { feedback.msg = '請先寫一點內容。'; renderFeedback(); return; }
  if ([...text].length > FEEDBACK_MAX) { feedback.msg = `最多 ${FEEDBACK_MAX} 字。`; renderFeedback(); return; }
  if (!feedback.token) { feedback.msg = '請先完成人機驗證。'; renderFeedback(); return; }
  const token = cloudFeedbackToken();
  feedback.busy = true;
  try {
    const r = await cloudPost('/feedback', { category: feedback.category, text, turnstile: feedback.token, token: token || undefined, guest: feedbackGuest() || undefined, meta: feedbackMeta() });
    if (r.status === 200) {
      if (r.data.guest) try { localStorage.setItem(FEEDBACK_GUEST_KEY, r.data.guest); } catch (e) { /* 存不了就看不到回覆 */ }
      feedback.sent = true; feedback.linked = !!r.data.linked; feedback.text = ''; feedback.msg = ''; }
    else feedback.msg = feedbackErr(r.data.error);
  } catch (e) {
    feedback.msg = cloudErr();
  } finally {
    feedback.busy = false;
    renderFeedback();
  }
}
