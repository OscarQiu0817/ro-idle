/* 停機維護畫面（使用者 2026-12-31）
   伺服器回 MAINTENANCE 就蓋住畫面，顯示說明、開放時間和最近一次投票的結果（伺服器附上），每分鐘問一次，開放後重新整理。
   停機中可以離線遊玩：雲端角色連同還沒上傳的進度整份收起來（MAINT_PARK_KEY），換成離線角色；開放後再換回來。
   還沒登入的裝置在標題畫面問 /maintenance；網址加 #login 就不蓋住，管理員才能在新裝置登入。 */
const MAINT_PARK_KEY = 'ro_idle_maint_park';     // { conf, owner, backup }
const MAINT_SKIP_KEY = 'ro_idle_maint_offline';  // 這次開著分頁已選離線遊玩（sessionStorage）
const MAINT_SEEN_KEY = 'ro_idle_maint_seen';     // 離線前看到的說明（sessionStorage），有變才提示
const MAINT_POLL_MS = 60 * 1000;
const MAINT_HINT_MS = 10 * 60 * 1000;            // 離線遊玩中多久問一次
let _maintTimer = null, _maintAsking = false;

function maintParked() { return localStorage.getItem(MAINT_PARK_KEY) !== null; }
function maintSkipped() { return sessionStorage.getItem(MAINT_SKIP_KEY) === '1'; }

function maintPollHtml(p) {
  if (!p || !Array.isArray(p.counts)) return '';
  const total = p.voted, top = Math.max(...p.counts), won = i => ('winner' in p ? i === p.winner : p.counts[i] && p.counts[i] === top);   // winner：伺服器照規則判斷的結果，不一定是票最多的
  return `<div class="maint-poll"><div class="maint-poll-t">🗳️ 投票結果：${shopEsc(p.title)}</div>
    ${p.options.map((o, i) => {
    const n = p.counts[i], pct = total ? Math.round(n * 100 / total) : 0;
    return `<div class="poll-opt ${won(i) ? 'mine' : ''}"><i style="width:${pct}%"></i><span>${i + 1}. ${shopEsc(o).replace(/\n/g, '<br>')}</span><b>${'winner' in p && won(i) ? '✔ 投票結果<br>' : ''}${n} 票（${pct}%）</b></div>`;
  }).join('')}
    <div class="fb-meta">有資格 ${p.eligible} 人，有效票 ${total} 票</div>${'winner' in p ? maintRuleHtml(p) : ''}</div>`;
}
/* 判斷順序：照投票公布的規則一步一步列，到決定結果的那步為止（規則本身在伺服器 src/poll-outcome.ts） */
function maintRuleHtml(p) {
  const [a, b, c] = p.counts, half = p.voted * 2 > p.eligible, keep = a >= b + c;
  const vs = (x, y) => `${x} 票對 ${y} 票${x === y ? '，平手' : ''}`;
  const steps = [`投票有沒有過半：${p.eligible} 人中有 ${p.voted} 票，${half ? '已過半' : '<b>沒過半 → 維持現狀</b>'}`];
  if (half) steps.push(`選項 1 對 選項 2＋3：${vs(a, b + c)}${keep ? ' → <b>維持現狀</b>' : '，進行洗白'}`);
  if (half && !keep) steps.push(`選項 2 對 選項 3：${vs(b, c)} → <b>選項 ${p.winner + 1}</b>`);
  return `<div class="maint-rule">判斷順序<ol>${steps.map(s => `<li>${s}</li>`).join('')}</ol></div>`;
}
function maintHtml(data) {
  const d = data.until ? new Date(data.until) : null, p = n => String(n).padStart(2, '0');
  const cloudHere = !!(cloudConf() || cloudOwner() || maintParked());
  return `<div class="forced-update-box"><h3>🔧 伺服器維護中</h3>
    ${d ? `<p>預計 <b>${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}</b> 開放</p>` : ''}
    ${data.message ? `<p class="maint-msg">${shopEsc(data.message)}</p>` : ''}
    ${maintPollHtml(data.poll)}
    <div class="cloud-btns"><button class="btn btn-primary" onclick="maintGoOffline()">離線遊玩</button></div>
    <p class="maint-note">離線角色只存在這台，跟雲端角色分開，進度不會帶到雲端。${cloudHere ? '雲端角色和還沒上傳的進度會先收好，開放後再換回來。' : ''}</p>
    <p class="maint-note">開放後會自動重新整理。</p></div>`;
}
/* cloudPost 收到 MAINTENANCE 時呼叫 */
function cloudSetMaintenance(data) {
  if (!cloudConf() && (cloudInGame() || maintSkipped() || location.hash === '#login')) return;   // 離線遊玩中不打擾
  let el = document.getElementById('cloud-maint');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cloud-maint';
    el.className = 'forced-update maint';
    document.body.appendChild(el);
  }
  const html = maintHtml(data);
  if (el._html !== html) el.innerHTML = el._html = html;
  if (cloud.maint) { cloud.maint = data; return; }
  cloud.maint = data;
  const down = document.getElementById('cloud-down');   // 「連不上雲端」換成維護畫面，不用走恢復流程
  if (down) down.remove();
  cloud.paused = false;
  if (cloudInGame()) { if (loopRunning()) saveGame(); stopLoop(); }
  if (window._worldChat) window._worldChat.stop();
  onlineCountStop();   // js/online_count.js
  _maintTimer = setInterval(async () => {
    try {
      const r = await cloudPost('/maintenance', {});
      if (r.data.error === 'MAINTENANCE' || r.status >= 500) return;
      clearInterval(_maintTimer);
      location.reload();
    } catch (e) { /* 連不上就等下次 */ }
  }, MAINT_POLL_MS);
}

/* 停機中選了離線遊玩的人：說明或開放時間有變、或已經開放，就在頂部掛一條，不中斷遊戲 */
function maintSig(d) { return JSON.stringify([d.until || 0, d.message || '']); }
async function maintHint() {
  if (cloudConf() || !cloudInGame() || (!maintSkipped() && !maintParked())) return;
  let r;
  try { r = await cloudPost('/maintenance', {}); } catch (e) { return; }
  if (r.status === 200) { maintBar('☁ 雲端已經開放，回到角色選單就能換回雲端角色'); return; }
  if (r.data.error !== 'MAINTENANCE' || sessionStorage.getItem(MAINT_SEEN_KEY) === maintSig(r.data)) return;
  sessionStorage.setItem(MAINT_SEEN_KEY, maintSig(r.data));
  maintBar(`🔧 停機公告有更新：${r.data.message || ''}`);
}
function maintBar(text) {
  const head = document.querySelector('#screen-game .hud-bar');
  if (!head) return;
  let bar = document.getElementById('maint-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'maint-bar';
    bar.className = 'poll-bar maint-bar';
    bar.onclick = () => bar.remove();
    head.insertAdjacentElement('afterend', bar);
  }
  bar.innerHTML = `<span>${shopEsc(text)}</span><b>知道了</b>`;
}

/* 換存檔的前後都不能讓舊角色再寫回去 */
function maintReload() {
  window.removeEventListener('beforeunload', cloudOnUnload);
  location.reload();
}
function maintFreeze() {
  stopLoop();
  _suppressSave = true;
  window.__cloudReloading = true;
}
function maintThaw() { _suppressSave = false; window.__cloudReloading = false; }

function maintGoOffline() {
  sessionStorage.setItem(MAINT_SKIP_KEY, '1');
  if (cloud.maint) sessionStorage.setItem(MAINT_SEEN_KEY, maintSig(cloud.maint));
  if (cloudConf() || cloudOwner()) {
    if (maintPark()) maintReload();
    else { sessionStorage.removeItem(MAINT_SKIP_KEY); uiAlert('這台的空間不夠同時保留雲端角色和離線角色，暫時不能離線遊玩。雲端角色沒有變動。'); }
    return;
  }
  clearInterval(_maintTimer);
  cloud.maint = null;
  const el = document.getElementById('cloud-maint');
  if (el) el.remove();
  showSlotSelect();
}
/* 雲端角色收起來，換成離線角色。任何一步寫不進去就全部還原 */
function maintPark() {
  if (maintParked()) return false;
  if (cloudInGame() && loopRunning()) saveGame();
  maintFreeze();
  const conf = localStorage.getItem(CLOUD_KEY), owner = localStorage.getItem(CLOUD_OWNER_KEY), backup = buildFullBackup();
  try {
    localStorage.setItem(MAINT_PARK_KEY, JSON.stringify({ conf, owner, backup }));
    cloudRestoreOffline();
    localStorage.removeItem(CLOUD_KEY);
    return true;
  } catch (e) {
    localStorage.removeItem(MAINT_PARK_KEY);
    cloudWriteBackup(backup);
    if (owner) localStorage.setItem(CLOUD_OWNER_KEY, owner);
    maintThaw();
    return false;
  }
}
/* 開放後換回雲端角色，離線角色收回原本的地方 */
function maintUnpark() {
  if (!maintParked()) return false;
  const pack = JSON.parse(localStorage.getItem(MAINT_PARK_KEY)), had = cloudLocalHasData(), offline = buildFullBackup();
  maintFreeze();
  try {
    if (had) localStorage.setItem(CLOUD_STASH_KEY, JSON.stringify(offline));
    cloudWriteBackup(pack.backup);
    if (pack.owner) localStorage.setItem(CLOUD_OWNER_KEY, pack.owner);
    if (pack.conf) localStorage.setItem(CLOUD_KEY, pack.conf);
  } catch (e) {
    cloudWriteBackup(offline);
    localStorage.removeItem(CLOUD_STASH_KEY);
    localStorage.removeItem(CLOUD_OWNER_KEY);
    maintThaw();
    return false;
  }
  localStorage.removeItem(MAINT_PARK_KEY);
  sessionStorage.removeItem(MAINT_SKIP_KEY);
  return true;
}
/* 標題畫面、沒登入時：停機中就蓋上維護畫面；已開放而且有收起來的雲端角色就問要不要換回來 */
async function maintAsk() {
  if (_maintAsking || cloudConf() || location.protocol === 'file:') return;
  _maintAsking = true;
  try {
    const r = await cloudPost('/maintenance', {});
    if (r.status !== 200 || !maintParked() || cloudInGame()) return;
    if (!await uiConfirm('雲端已經開放。\n要換回雲端角色嗎？離線角色會保留在這台。', { title: '☁ 雲端已開放', ok: '換回雲端角色', cancel: '繼續離線遊玩' })) return;
    if (maintUnpark()) maintReload();
    else uiAlert('這台的空間不夠，沒辦法換回雲端角色。請先匯出並刪除一些離線角色再試。');
  } catch (e) { /* 連不上就照常離線 */ } finally { _maintAsking = false; }
}
if (typeof location !== 'undefined' && typeof window !== 'undefined' && location.protocol !== 'file:') setInterval(maintHint, MAINT_HINT_MS);
