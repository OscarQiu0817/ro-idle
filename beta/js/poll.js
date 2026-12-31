/* ---------------- 投票（意見回饋視窗的「投票」分頁，2026-12-29）----------------
   伺服器：world-chat src/poll.ts。要登入雲端帳號；資格（註冊時間、等級）由伺服器判斷。
   管理員多出：編輯草稿、開始、提前截止、看誰投什麼、不計票。按鈕藏不藏只是畫面，權限由伺服器每次檢查。
   在 feedback.js 之後載入。 */
const poll = { list: null, votes: null, edit: null, open: {}, busy: false, loading: false, msg: '' };   // votes：{ id, votes, waiting }；edit：編輯中的草稿；open：玩家點開或收起的 { id: 開著嗎 }
// 看過的最近一次結果公布時間（這台瀏覽器記）：有更新的結果就亮紅點，進投票分頁就算看過
const POLL_SEEN_KEY = 'ro_idle_poll_seen';
const pollResultNew = () => { try { return feedback.pollDoneAt > (Number(localStorage.getItem(POLL_SEEN_KEY)) || 0); } catch (e) { return false; } };
const pollBadgeN = () => feedback.pollTodo + (pollResultNew() ? 1 : 0);
const POLL_ERRORS = {
  TOO_NEW: '這個帳號在投票公告之後才註冊，不能投票。', LOW_LEVEL: '開始投票時角色等級不夠，不能投票。', BANNED: '帳號停權中，不能投票。',
  POLL_CLOSED: '投票已經截止。', NOT_FOUND: '找不到這個投票。', NOT_DRAFT: '已經開始的投票不能改內容。',
  CLOSE_TIME_PASSED: '截止時間已經過了，請先改時間。', INVALID_INPUT: '內容沒填完整，或超過字數。',
};
const pollErr = code => POLL_ERRORS[code] || feedbackErr(code);
const pollText = s => shopEsc(s).replace(/\n/g, '<br>');
// 時間欄位 ↔ 毫秒（玩家當地時間）
const pollToInput = t => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

/* 改票紀錄（後台）：只投過一次的不列 */
function pollLogHtml(log, name) {
  const l = (log || []).filter(x => x.username === name);
  if (l.length < 2) return '';
  return `<details><summary>改過票（${l.length} 筆紀錄）</summary>${l.map(x =>
    `<div><small>${new Date(x.at).toLocaleString()}　${x.before === null ? '第一次投' : `選項 ${x.before + 1} →`} 選項 ${x.after + 1}</small></div>`).join('')}</details>`;
}
/* 到截止時間自動換成結果：橫條收掉、開著的投票頁重新讀取（錯開幾秒，免得大家同時問伺服器） */
let _pollCloseTimer = null, _pollCloseAt = 0;
function pollArmClose(at) {
  const wait = at - Date.now();
  if (at === _pollCloseAt || wait <= 0 || wait > 864e5) return;
  _pollCloseAt = at;
  clearTimeout(_pollCloseTimer);
  _pollCloseTimer = setTimeout(async () => {
    pollBar();
    await new Promise(res => setTimeout(res, 500 + Math.random() * 3000));
    const m = document.getElementById('feedback-modal');
    if (m && !m.classList.contains('hidden') && feedback.tab === 'poll' && !poll.edit) await pollLoad();
    feedbackCheck();
  }, wait);
}
/* 常駐公告：有資格、還沒投、還沒截止時，掛在頂部狀態列下面，投完才收起來。跟紅點同一次詢問更新 */
function pollBar() {
  const head = document.querySelector('#screen-game .hud-bar'), next = feedback.pollNext;
  if (!head) return;
  let bar = document.getElementById('poll-bar');
  if (!next || Date.now() >= next.closesAt) { if (bar) bar.remove(); return; }
  if (!bar) {
    bar = document.createElement('button');
    bar.id = 'poll-bar'; bar.className = 'poll-bar';
    bar.onclick = openPollTab;
    head.after(bar);
  }
  pollArmClose(next.closesAt);
  const d = new Date(next.closesAt), p2 = n => String(n).padStart(2, '0');
  const html = `<span class="poll-bar-t">🗳️ 投票中：${shopEsc(next.title)}</span><span class="poll-bar-d">${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())} 截止</span><b>去投票</b>`;
  if (bar._html !== html) bar.innerHTML = bar._html = html;
}
async function openPollTab() {
  await openFeedbackModal();
  if (feedback.tab !== 'poll') await feedbackTab('poll');
}

async function pollPost(path, body) {
  const token = cloudFeedbackToken();
  if (!token) { poll.msg = '要先登入雲端帳號。'; return null; }
  try {
    const r = await cloudPost(path, Object.assign({ token }, body));
    if (r.status === 200) return r.data;
    poll.msg = pollErr(r.data.error);
  } catch (e) { poll.msg = cloudErr(); }
  return null;
}
async function pollLoad() {
  poll.loading = true; poll.msg = '';
  renderFeedback();
  const d = await pollPost('/poll/list', {});
  if (d) {
    poll.list = d.polls;
    poll.list.filter(p => p.status === 'open').forEach(p => pollArmClose(p.closesAt));
    if (pollResultNew()) { try { localStorage.setItem(POLL_SEEN_KEY, String(feedback.pollDoneAt)); } catch (e) { /* 存不了就下次再亮 */ } feedbackRefreshDot(); }
  }
  poll.loading = false;
  renderFeedback();
}
async function pollAct(path, body, done) {
  if (poll.busy) return false;
  poll.busy = true; poll.msg = '';
  renderFeedback();
  const ok = await pollPost(path, body), msg = poll.msg;
  poll.busy = false;
  if (ok) showToast(done);
  await pollLoad();
  if (!ok) poll.msg = msg;
  if (poll.votes) await pollVotes(poll.votes.id); else renderFeedback();
  feedbackCheck();
  return !!ok;
}
function pollVote(id, choice) { return pollAct('/poll/vote', { id, choice }, '已投票，截止前可以改'); }
function pollStatus(id, status) {
  if (!confirm(status === 'open' ? '開始投票？\n\n開始後玩家看得到，題目和選項不能再改；能投票的名單也在這時鎖定。' : '現在截止？\n\n截止後公布票數，不能重新打開。')) return;
  pollAct('/poll/admin/status', { id, status }, status === 'open' ? '投票開始了' : '投票已截止');
}
function pollDelete(id) { if (confirm('刪除這份草稿？')) pollAct('/poll/admin/delete', { id }, '已刪除'); }
function pollExclude(id, i, excluded) { pollAct('/poll/admin/exclude', { id, username: poll.votes.votes[i].username, excluded }, excluded ? '這票不計' : '這票恢復計算'); }
async function pollVotes(id) {
  const d = await pollPost('/poll/admin/votes', { id });
  if (d) poll.votes = Object.assign({ id }, d);
  renderFeedback();
}
function pollEdit(id) {
  const p = (poll.list || []).find(x => x.id === id);
  poll.edit = p ? { id, title: p.title, body: p.body, options: p.options.join('\n'), cutoff: pollToInput(p.cutoffAt), minLevel: p.minLevel, closes: pollToInput(p.closesAt) }
    : { id: null, title: '', body: '', options: '', cutoff: pollToInput(Date.now()), minLevel: 60, closes: pollToInput(Date.now() + 7 * 864e5) };
  poll.msg = '';
  renderFeedback();
}
async function pollSave() {
  const e = poll.edit, body = { title: e.title, body: e.body, options: e.options.split('\n').map(s => s.trim()).filter(Boolean),
    cutoffAt: new Date(e.cutoff).getTime(), minLevel: Math.floor(Number(e.minLevel)), closesAt: new Date(e.closes).getTime() };
  if (e.id !== null) body.id = e.id;
  if (await pollAct('/poll/admin/save', body, '草稿已儲存')) { poll.edit = null; renderFeedback(); }
}

function pollTabHtml() {
  const admin = feedback.admin, msg = poll.msg ? `<div class="cloud-msg">${shopEsc(poll.msg)}</div>` : '';
  const add = admin && !poll.edit ? '<div class="cloud-btns"><button class="btn-small" onclick="pollEdit(null)">＋ 新增投票草稿</button></div>' : '';
  if (!poll.list) return msg + (poll.loading ? '<div class="empty-hint">讀取中…</div>' : '');
  return msg + (poll.edit && poll.edit.id === null ? pollEditHtml() : '') + (poll.list.length ? poll.list.map(p => (poll.edit && poll.edit.id === p.id ? pollEditHtml() : pollHtml(p, admin))).join('')
    : '<div class="empty-hint">目前沒有投票。</div>') + add;
}
// 進行中、草稿、最新一場展開；更早的已截止投票收成一行，點標題開關
const pollIsOpen = p => (p.id in poll.open ? poll.open[p.id] : p.status !== 'closed' || p === poll.list.find(x => x.status !== 'draft'));
function pollToggle(id) { poll.open[id] = !pollIsOpen(poll.list.find(p => p.id === id)); renderFeedback(); }
function pollHtml(p, admin) {
  const off = poll.busy ? 'disabled' : '', open = p.status === 'open';
  const total = p.results ? p.results.counts.reduce((a, n) => a + n, 0) : 0;
  const opts = p.options.map((o, i) => {
    const n = p.results ? p.results.counts[i] : 0, pct = total ? Math.round(n * 100 / total) : 0;
    return `<div class="poll-opt ${p.mine === i ? 'mine' : ''}">${p.results ? `<i style="width:${pct}%"></i>` : ''}<span>${i + 1}. ${pollText(o)}</span>
      ${p.results ? `<b>${p.mine === i ? '✔ 你投的<br>' : ''}${n} 票（${pct}%）</b>` : p.mine === i ? '<b>✔ 你投這個</b>'
    : open && !p.barred ? `<button class="btn-small" ${off} onclick="pollVote(${p.id},${i})">${p.mine === null ? '投這個' : '改投這個'}</button>` : ''}</div>`;
  }).join('');
  const when = done0 => `${done0 ? '已在 ' : '截止：'}${feedbackTime(p.closesAt)}${done0 ? ' 截止。' : '，截止後公布票數。'}`;
  const bar = open && p.barred ? `<div class="cloud-msg">${POLL_ERRORS[p.barred]}</div>` : '';
  const tools = !admin ? '' : `<div class="cloud-btns">${p.status === 'draft' ? `<button class="btn-small" ${off} onclick="pollEdit(${p.id})">編輯</button>
      <button class="btn-small active" ${off} onclick="pollStatus(${p.id},'open')">開始投票</button><button class="btn-small ghost" ${off} onclick="pollDelete(${p.id})">刪除</button>`
    : `<button class="btn-small" ${off} onclick="${poll.votes && poll.votes.id === p.id ? 'poll.votes=null;renderFeedback()' : `pollVotes(${p.id})`}">🛠️ 誰投什麼</button>${open ? `<button class="btn-small ghost" ${off} onclick="pollStatus(${p.id},'closed')">提前截止</button>` : ''}`}</div>`;
  const show = pollIsOpen(p), done = p.status === 'closed';
  const head = `<div class="fb-head ${done ? 'poll-head' : ''}" ${done ? `onclick="pollToggle(${p.id})"` : ''}><b>🗳️ ${shopEsc(p.title)}</b><span class="fb-status">${{ draft: '草稿（只有你看得到）', open: '投票中', closed: '已截止' }[p.status]}${done ? (show ? '　▾' : '　▸') : ''}</span></div>`;
  if (!show) return `<div class="fb-thread">${head}</div>`;
  return `<div class="fb-thread">
    ${head}
    <div class="fb-text">${shopEsc(p.body)}</div>
    <div class="fb-meta poll-rule">資格：${feedbackTime(p.cutoffAt)} 以前註冊，而且開始投票時有 ${p.minLevel} 級以上的角色（轉生過的算 99 級）。一個帳號一票${done ? '' : '，截止前可以改'}。<br>
      ${when(done)}作者看得到每個帳號投了什麼，其他玩家看不到；截止後只列出投過票的帳號（只露第一碼），不列投了什麼。</div>
    ${bar}${opts}${p.results ? `<div class="fb-meta">有效票 ${total} 票${p.results.excluded ? `，另有 ${p.results.excluded} 票不計` : ''}</div>` : ''}${pollTurnoutHtml(p)}${tools}
    ${admin && poll.votes && poll.votes.id === p.id ? pollVotesHtml(p) : ''}</div>`;
}
// 截止後的投票率與投過票的帳號（伺服器已遮好，照字母排，跟選項無關）
function pollTurnoutHtml(p) {
  const t = p.turnout;
  if (!t || !t.eligible) return '';
  const n = t.names.length;
  return `<div class="fb-meta">有資格 ${t.eligible} 人，${n} 人的票有效（${Math.round(n * 100 / t.eligible)}%，${n * 2 > t.eligible ? '已過半' : '未過半'}）</div>
    ${n ? `<details class="fb-meta"><summary>投過票的帳號</summary>${t.names.map(shopEsc).join('、')}</details>` : ''}`;
}
function pollVotesHtml(p) {
  const v = poll.votes, off = poll.busy ? 'disabled' : '', day = t => (t ? feedbackTime(t).slice(5) : '—');
  const who = x => `<div class="fb-meta">Lv.${x.level}・${day(x.createdAt)} 註冊・最近存檔 ${day(x.seenAt)}・7 天內有 ${x.days} 天的備份${x.trust !== 'ok' ? '・⚠ 存檔被標記' : ''}</div>
    ${x.linked.length ? `<div class="poll-warn">⚠ 同一個瀏覽器也登入過：${x.linked.map(shopEsc).join('、')}</div>` : ''}`;
  const sum = p.options.map((o, i) => `選項 ${i + 1}：${v.votes.filter(x => x.choice === i && !x.excluded).length} 票`).join('　');
  return `<div class="fb-pub"><b>${sum}</b><div class="fb-meta">共 ${v.votes.length} 人投票，還有 ${v.waiting.length} 個有資格的帳號沒投。</div>
    ${v.votes.map((x, i) => `<div class="poll-voter ${x.excluded ? 'off' : ''}"><div><b>${shopEsc(x.username)}</b>　選項 ${x.choice + 1}　<small>${day(x.at)}</small>${who(x)}${pollLogHtml(v.log, x.username)}</div>
      <button class="btn-small ghost" ${off} onclick="pollExclude(${p.id},${i},${!x.excluded})">${x.excluded ? '恢復計票' : '不計票'}</button></div>`).join('')}
    ${v.waiting.length ? `<details><summary>還沒投的 ${v.waiting.length} 個帳號</summary>${v.waiting.map(x => `<div class="poll-voter"><div><b>${shopEsc(x.username)}</b>${who(x)}</div></div>`).join('')}</details>` : ''}</div>`;
}
function pollEditHtml() {
  const e = poll.edit, f = (label, html) => `<label class="poll-field"><span>${label}</span>${html}</label>`;
  const input = (k, type, extra) => `<input class="ab-select" type="${type}" ${extra || ''} value="${shopEsc(String(e[k]))}" oninput="poll.edit.${k}=this.value">`;
  const area = (k, max) => `<textarea class="feedback-text ab-select" maxlength="${max}" oninput="poll.edit.${k}=this.value">${shopEsc(e[k])}</textarea>`;
  return `<div class="fb-thread">${f('標題', input('title', 'text', 'maxlength="60"'))}${f('說明', area('body', 2000))}${f('選項（一行一個，2～6 個）', area('options', 1200))}
    ${f('這個時間以後註冊的不能投', input('cutoff', 'datetime-local'))}${f('最高等級至少（轉生過的算 99 級）', input('minLevel', 'number', 'min="1" max="175"'))}${f('截止時間', input('closes', 'datetime-local'))}
    <div class="cloud-btns"><button class="btn-small active" ${poll.busy ? 'disabled' : ''} onclick="pollSave()">儲存草稿</button><button class="btn-small ghost" onclick="poll.edit=null;renderFeedback()">取消</button></div></div>`;
}
