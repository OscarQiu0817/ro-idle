/* ---------------- 角色名字 ----------------
   名字全伺服器不能重複（登記在雲端：world-chat 的 /name/claim、/name/sync）。
   離線玩家本機可以隨便取，登入雲端時才登記；撞名或沒取名的要重新取。
   角色用建立時間（createdAt）當編號，同一個帳號裡不會重複 */
const NAME_MIN = 2, NAME_MAX = 12, NAME_WAIT_MS = 5000;
const NAME_RULE_TEXT = '2～12 個字，不能跟別人重複。第一次改名不用等，之後每 3 天可以改 1 次。';
const NAME_ERRORS = {
  NAME_UNSET: '請幫角色取一個名字。',
  NAME_INVALID: '名字要 2～12 個字，不能用 < > & 引號這些符號。',
  NAME_RESERVED: '這個名字不能用，請換一個。',
  NAME_TAKEN: '這個名字已經有人用了，請換一個。',
  TOO_MANY_NAMES: '最近改名太多次，請過幾天再試。',
};
const nameErr = (code, data) => (code === 'NAME_COOLDOWN' ? `改名要等到 ${nameTimeText(data && data.nextAt)} 之後。` : NAME_ERRORS[code] || cloudErr(code));
function nameTimeText(at) {
  const d = new Date(at || 0), p = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
/* 先在本機檢查，不對就不用問伺服器；規則跟伺服器的 name-rule.ts 一樣 */
function nameLocalError(name) {
  const key = String(name || '').normalize('NFKC').toLowerCase().replace(/[\s\p{M}\p{C}\u3164\u2800\u115F\u1160]/gu, '');
  if (!key || key === '無名冒險者') return 'NAME_UNSET';
  if ([...key].length < NAME_MIN || [...name].length > NAME_MAX || /[<>&"'`\\]/.test(name)) return 'NAME_INVALID';
  if (/(^|[^a-z])gm([^a-z]|$)/.test(key)) return 'NAME_RESERVED';
  return null;
}
const charIdOf = s => (s && Number.isInteger(s.createdAt) && s.createdAt > 0 ? String(s.createdAt) : null);

let _nameInfo = {};   // 編號 → { name, nextAt, error }，伺服器給的；name 是 null＝要重新取名
const nameNeeded = () => { const i = typeof state !== 'undefined' && state && cloudConf() && _nameInfo[charIdOf(state)]; return !!i && !i.name; };

/** 向伺服器登記名字。沒登入雲端：只檢查規則。回傳 null＝可以用，不然是要給玩家看的字 */
async function nameClaim(char, name) {
  const bad = nameLocalError(name);
  if (bad) return nameErr(bad);
  const c = cloudConf();
  if (!c) return null;
  try {
    const r = await cloudPost('/name/claim', { token: c.token, char, name });
    if (r.status === 200) { _nameInfo[char] = { name: r.data.name, nextAt: r.data.nextAt || 0 }; return null; }
    if (r.data.nextAt && _nameInfo[char]) _nameInfo[char].nextAt = r.data.nextAt;
    if (['OTHER_DEVICE', 'INVALID_TOKEN', 'ACCOUNT_BANNED'].includes(r.data.error)) cloudHandleError(r.data.error, r.data);
    return nameErr(r.data.error, r.data);
  } catch (e) { return cloudErr(); }
}

/* 帳號裡所有角色對一次（進遊戲前，存檔都還在本機格子裡）。名字以登記的為準；
   問不到就照舊進遊戲，下次再問 */
let _nameSynced = '';
async function nameSyncAll() {
  const c = cloudConf();
  if (!c || cloudInGame()) return;
  const bySlot = [];
  for (let i = 0; i < MAX_SLOTS; i++) {
    const s = readSaveSlot(i), char = charIdOf(s);
    if (char) bySlot.push({ slot: i, char, name: String(s.name || ''), level: s.baseLevel || 1 });
  }
  const chars = bySlot.filter((x, i) => bySlot.findIndex(y => y.char === x.char) === i);   // 同一隻匯入到兩格
  const sig = c.username + JSON.stringify(chars.map(x => [x.char, x.name]));
  if (sig === _nameSynced) return;
  let r;
  try {
    r = await Promise.race([
      cloudPost('/name/sync', { token: c.token, chars: chars.map(({ char, name, level }) => ({ char, name, level })) }),
      new Promise(res => setTimeout(res, NAME_WAIT_MS, null)),
    ]);
  } catch (e) { return; }
  if (!r || r.status !== 200 || !Array.isArray(r.data.chars) || cloudInGame()) return;
  _nameInfo = {};
  for (const x of r.data.chars) _nameInfo[x.char] = x;
  for (const x of bySlot) {
    const reg = _nameInfo[x.char];
    if (!reg || !reg.name || reg.name === x.name) continue;
    const s = readSaveSlot(x.slot);
    if (charIdOf(s) !== x.char) continue;
    s.name = x.name = reg.name;
    writeSaveSlot(x.slot, s);
  }
  _nameSynced = c.username + JSON.stringify(chars.map(x => [x.char, x.name]));
}

/* ---------------- 改名／重新取名視窗 ---------------- */
function openRenameWindow() {
  closeRenameWindow();
  const info = _nameInfo[charIdOf(state)] || {}, need = nameNeeded(), cloudOn = !!cloudConf();
  const wait = !need && cloudOn && info.nextAt > Date.now();
  const why = !need ? (wait ? nameErr('NAME_COOLDOWN', info) : '')
    : info.error === 'NAME_UNSET' ? '這個角色還沒有名字，請取一個。' : info.error === 'NAME_TAKEN' ? `「${state.name}」已經有其他角色使用，請換一個名字。` : nameErr(info.error);
  const win = document.createElement('div');
  win.id = 'rename-window';
  win.className = 'name-window';
  win.innerHTML = `<div id="rename-frame" class="wh-frame">
      <header id="rename-drag" class="wh-header">
        <div><h3>✎ ${need ? '幫角色取名' : '修改名稱'}</h3></div>
        <button class="btn-small ghost" onclick="closeRenameWindow()">✕ 關閉</button>
      </header>
      <div class="wh-body">
        <p class="name-why" id="rename-why"></p>
        <input id="rename-window-input" class="name-input" type="text" maxlength="${NAME_MAX}" placeholder="新名稱" ${wait ? 'disabled' : ''}>
        <p class="name-hint">${cloudOn ? NAME_RULE_TEXT : '2～12 個字。登入雲端帳號後，名字不能跟別人重複。'}${need ? '<br>取好之前可以繼續玩，但不能聊天、交易。這次不算改名次數。' : ''}</p>
        <div class="name-btns">
          <button class="btn-small ghost" onclick="closeRenameWindow()">${need ? '稍後再取' : '取消'}</button>
          <button class="btn-small" id="rename-ok" onclick="confirmRename()" ${wait ? 'disabled' : ''}>確認</button>
        </div>
      </div>
    </div>`;
  if (!need) win.addEventListener('click', e => { if (e.target === win) closeRenameWindow(); });
  document.body.appendChild(win);
  document.getElementById('rename-why').textContent = why;
  makeDraggable(document.getElementById('rename-drag'), document.getElementById('rename-frame'));
  const inp = document.getElementById('rename-window-input');
  inp.value = need && info.error === 'NAME_UNSET' ? '' : state.name;
  inp.onkeydown = e => { if (e.key === 'Enter') confirmRename(); if (e.key === 'Escape') closeRenameWindow(); };
  if (!wait) setTimeout(() => { inp.focus(); inp.select(); }, 30);
}
function closeRenameWindow() {
  const win = document.getElementById('rename-window');
  if (win) win.remove();
}
async function confirmRename() {
  const inp = document.getElementById('rename-window-input'), btn = document.getElementById('rename-ok');
  if (!inp || !btn || btn.disabled) return;
  const name = inp.value.trim(), char = charIdOf(state);
  if (name === state.name && !nameNeeded()) { closeRenameWindow(); return; }
  btn.disabled = true;
  const err = await nameClaim(char, name);
  btn.disabled = false;
  if (err) { const why = document.getElementById('rename-why'); if (why) why.textContent = err; return; }
  if (charIdOf(state) !== char || !renameCharacter(name)) return;   // 等回應時換了角色：下次進遊戲會換上登記的名字
  renderTopBar();
  renderCharacterTab();
  closeRenameWindow();
  cloudUpload({ reason: 'rename' });
}
/** 進遊戲後：名字要重新取的，等別的視窗都關了再問 */
function nameAskIfNeeded() {
  if (nameNeeded() && !document.getElementById('rename-window')) openRenameWindow();
}
