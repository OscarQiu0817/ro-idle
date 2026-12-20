/* ---------------- 意見回饋（T22；2026-12-20 加回覆與管理）----------------
   伺服器：world-chat src/feedback.ts。三個分頁：
     寫回饋   ：分類＋內容（最多 1000 字），每次都要過 Turnstile。有登入就帶 token（記下帳號，才收得到回覆）；附上職業、等級、地圖
     我的回饋 ：登入才有。自己送過的、作者的回覆，可以接著回
     管理     ：伺服器說這個帳號是管理員才出現（名單在雲端機密設定）。按鈕藏不藏只是畫面，權限由伺服器每次檢查
   紅點（☰ 與「意見回饋」那一列）：有沒看過的回覆，或管理員有待處理的回饋；連上雲端時問一次，之後每 5 分鐘問一次。 */
const FEEDBACK_MAX = 1000;
const FEEDBACK_POLL_MS = 5 * 60 * 1000;
const FEEDBACK_CATS = { bug: '🐞 問題回報', idea: '💡 建議', other: '💬 其他' };
const FEEDBACK_STATUS = { open: '待處理', replied: '已回覆', closed: '已結案' };
const feedback = { tab: 'write', category: 'bug', text: '', token: null, widget: null, busy: false, msg: '', sent: false, linked: false,
  unread: 0, admin: false, open: 0,          // 最近一次問到的狀態
  threads: null, more: false, filter: 'open', loading: false, drafts: {}, seq: 0 };
const FEEDBACK_ERRORS = {
  RATE_LIMITED: '操作太快了，請稍等一分鐘。', CHALLENGE_FAILED: '人機驗證失敗，請重新驗證。', TOO_LONG: `最多 ${FEEDBACK_MAX} 字。`,
  INVALID_INPUT: '內容有不能使用的字元，請檢查後再送。', NOT_FOUND: '找不到這則回饋，可能已經刪除。', FORBIDDEN: '這個帳號沒有管理權限。',
  OTHER_DEVICE: '帳號已在其他裝置登入，這台不能看回覆。', TOO_MANY_REPLIES: '這串對話太長了，請另外寫一則新的回饋。',
  NO_ACCOUNT: '送出的人沒有登入，收不到回覆。',
};
const feedbackErr = code => FEEDBACK_ERRORS[code] || cloudErr(code);

/* 紅點。跟帳號綁在一起：登出或換帳號就歸零 */
async function feedbackCheck() {
  const token = cloudFeedbackToken();
  if (!token) { Object.assign(feedback, { unread: 0, admin: false, open: 0 }); feedbackRefreshDot(); return; }
  if (cloud.status !== 'ok' && !cloud.banned) return;
  try {
    const r = await cloudPost('/feedback/status', { token });
    if (r.status === 200) Object.assign(feedback, { unread: r.data.unread, admin: !!r.data.admin, open: r.data.open });
  } catch (e) { /* 連不上就等下次 */ }
  feedbackRefreshDot();
}
function feedbackRefreshDot() {
  const on = feedback.unread > 0 || feedback.open > 0;
  const row = document.getElementById('btn-feedback'), menu = document.getElementById('btn-menu');
  if (row) row.classList.toggle('has-unseen', on);
  if (menu) menu.classList.toggle('has-unseen', on);
  const tabs = document.getElementById('feedback-tabs');
  if (tabs) tabs.innerHTML = feedbackTabsHtml();
}
(function feedbackStart() {
  if (!CLOUD_HAS_DOM || location.protocol === 'file:') return;
  setInterval(() => { if (!document.hidden) feedbackCheck(); }, FEEDBACK_POLL_MS);
})();

async function openFeedbackModal() {
  const m = document.getElementById('feedback-modal');
  if (!m) return;
  Object.assign(feedback, { msg: '', sent: false, threads: null });
  // 先用上次問到的狀態決定開哪一頁：有新回覆 → 我的回饋；管理員有待處理 → 管理
  const tab = !cloudFeedbackToken() ? 'write' : feedback.unread ? 'mine' : feedback.admin && feedback.open ? 'admin' : 'write';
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
  if (cloudFeedbackToken()) tabs.push(['mine', '📨 我的回饋', feedback.unread]);
  if (cloudConf() && feedback.admin) tabs.push(['admin', '🛠️ 管理', feedback.open]);
  return tabs.map(([k, label, n]) =>
    `<button class="btn-chip ${k === feedback.tab ? 'active' : ''}" onclick="feedbackTab('${k}')">${label}${n ? ` <span class="quest-sub-n">${n}</span>` : ''}</button>`).join('');
}
function feedbackTab(tab) {
  feedback.tab = tab;
  feedback.msg = '';
  if (tab === 'write') { renderFeedback(); return null; }
  return feedbackLoad();
}
function feedbackFilter(f) { feedback.filter = f; feedbackLoad(); }
/* 讀對話。older＝管理分頁往前翻，接在後面 */
async function feedbackLoad(older) {
  const token = cloudFeedbackToken(), tab = feedback.tab, seq = ++feedback.seq;
  if (!token) { feedback.tab = 'write'; renderFeedback(); return; }
  const last = older && feedback.threads && feedback.threads[feedback.threads.length - 1];
  if (!last) feedback.threads = null;
  feedback.loading = true;
  renderFeedback();
  let msg = '';
  try {
    const r = await cloudPost(tab === 'admin' ? '/feedback/admin/list' : '/feedback/mine',
      Object.assign({ token }, tab === 'admin' ? { filter: feedback.filter } : {}, last ? { before: last.id } : {}));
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
function feedbackThreadHtml(t, admin) {
  const bubble = (mine, who, at, text) => `<div class="fb-msg ${mine ? 'mine' : ''}"><div class="fb-who">${who}　${feedbackTime(at)}</div><div class="fb-text">${shopEsc(text)}</div></div>`;
  const player = admin ? shopEsc(t.username || '沒登入的玩家') : '你';
  const author = admin ? '你（作者）' : '作者';
  const key = feedback.tab + t.id, draft = feedback.drafts[key] || '';
  const canReply = !admin || !!t.username;
  return `<div class="fb-thread ${t.status}">
    <div class="fb-head"><b>${FEEDBACK_CATS[t.category] || FEEDBACK_CATS.other}</b><span class="fb-status">${FEEDBACK_STATUS[t.status] || ''}</span>${t.unread && !admin ? '<span class="quest-sub-n">新回覆</span>' : ''}</div>
    ${bubble(!admin, player, t.at, t.text)}
    ${admin && t.meta ? `<div class="fb-meta">${shopEsc(feedbackMetaText(t.meta))}</div>` : ''}
    ${t.replies.map(r => bubble(r.admin === admin, r.admin ? author : player, r.at, r.text)).join('')}
    ${canReply ? `<textarea class="feedback-text ab-select fb-reply" maxlength="${FEEDBACK_MAX}" placeholder="${admin ? '回覆這位玩家' : '接著回覆'}（最多 ${FEEDBACK_MAX} 字）" oninput="feedback.drafts['${key}']=this.value">${shopEsc(draft)}</textarea>`
    : '<div class="empty-hint">送出的人沒有登入，收不到回覆。</div>'}
    <div class="cloud-btns">
      ${canReply ? `<button class="btn-small active" ${feedback.busy ? 'disabled' : ''} onclick="feedbackReply(${t.id})">回覆</button>` : ''}
      ${admin ? `<button class="btn-small" ${feedback.busy ? 'disabled' : ''} onclick="feedbackClose(${t.id},${t.status !== 'closed'})">${t.status === 'closed' ? '重新打開' : '結案'}</button>` : ''}
    </div></div>`;
}
function feedbackThreadsHtml() {
  const admin = feedback.tab === 'admin';
  const chips = admin ? `<div class="inv-subs">${[['open', '待處理'], ['replied', '已回覆'], ['closed', '已結案'], ['all', '全部']].map(([k, label]) =>
    `<button class="btn-chip ${k === feedback.filter ? 'active' : ''}" onclick="feedbackFilter('${k}')">${label}</button>`).join('')}</div>` : '';
  const list = feedback.threads;
  const body = list ? (list.length ? list.map(t => feedbackThreadHtml(t, admin)).join('') : `<div class="empty-hint">${admin ? '這裡沒有回饋。' : '還沒有送過回饋。登入後送出的回饋會列在這裡，作者回覆時會亮紅點。'}</div>`)
    : feedback.loading ? '<div class="empty-hint">讀取中…</div>' : '';
  const more = admin && list && feedback.more ? `<div class="cloud-btns"><button class="btn-small" ${feedback.loading ? 'disabled' : ''} onclick="feedbackLoad(true)">看更早的</button></div>` : '';
  return chips + feedbackMsgHtml() + body + more;
}
const feedbackMsgHtml = () => (feedback.msg ? `<div class="cloud-msg">${shopEsc(feedback.msg)}</div>` : '');

function renderFeedback() {
  const el = document.getElementById('feedback-modal-body');
  if (!el) return;
  const top = el.scrollTop;
  el.innerHTML = `<div id="feedback-tabs" class="inv-subs">${feedbackTabsHtml()}</div>` + (feedback.tab === 'write' ? feedbackWriteHtml() : feedbackThreadsHtml());
  el.scrollTop = top;
  if (feedback.tab === 'write' && !feedback.sent) feedbackRenderTurnstile();
}
function feedbackWriteHtml() {
  if (feedback.sent) {
    return `<div class="empty-hint">已收到，謝謝你的回饋！${feedback.linked ? '作者回覆時，☰ 會亮紅點，到「我的回饋」看。' : ''}</div>
      <div class="cloud-btns"><button class="btn-small" onclick="feedback.sent=false;feedback.text='';renderFeedback()">再寫一則</button></div>`;
  }
  const opt = v => `<option value="${v}" ${feedback.category === v ? 'selected' : ''}>${FEEDBACK_CATS[v]}</option>`;
  return `<div class="empty-hint">遇到問題、有想法都可以寫在這裡。作者會看，但不一定會個別回覆。</div>
    ${cloudFeedbackToken() ? '' : '<div class="empty-hint">⚠ 你沒有登入雲端帳號：回饋照樣收得到，但<b>看不到作者的回覆</b>。</div>'}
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
    const r = await cloudPost('/feedback', { category: feedback.category, text, turnstile: feedback.token, token: token || undefined, meta: feedbackMeta() });
    if (r.status === 200) { feedback.sent = true; feedback.linked = !!r.data.linked; feedback.text = ''; feedback.msg = ''; }
    else feedback.msg = feedbackErr(r.data.error);
  } catch (e) {
    feedback.msg = cloudErr();
  } finally {
    feedback.busy = false;
    renderFeedback();
  }
}
