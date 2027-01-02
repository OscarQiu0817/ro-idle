/* 世界首領的稱號（規劃 docs/WORLD_BOSS_PLAN.md 5.1）。WORLD_BOSS_OPEN＝true 時由伺服器發放、決定到期（titleFromServer），
   這台裝置只留一份副本；false 時是本機試玩版，紀錄只在這台裝置。
   這個檔案在 world_boss.js 之後載入。 */
const TITLE_MS = 4 * 864e5;      // 每個稱號 4 天，比首領輪替多一天
const TITLE_NEED = 3;            // 一輪打滿幾次才有參加的稱號
const TITLES_WB = [              // 由弱到強
  { id: 'join', name: '勇士', rank: '參加', all: 1, how: `一輪打滿 ${TITLE_NEED} 次` },
  { id: 'bronze', name: '戰將', rank: '第 3 名', all: 2, how: '這一輪傷害第 3 名' },
  { id: 'silver', name: '霸主', rank: '第 2 名', all: 3, how: '這一輪傷害第 2 名' },
  { id: 'gold', name: '傳說', rank: '第 1 名', all: 5, how: '這一輪傷害第 1 名' },
];
const TITLE_KEY = WORLD_BOSS_OPEN ? 'ro_title' : 'ro_title_trial';
function titleDef(id) { return TITLES_WB.find(t => t.id === id) || null; }

/* own { 稱號: { boss, until } }；pick null＝自動戴最強的、'none'＝不戴、其他＝手動選的；round、hits＝這一輪打了幾次 */
let _titleData = null;
function titleData() {
  if (!_titleData) {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(TITLE_KEY)); } catch (e) { /* 壞掉就重來 */ }
    _titleData = Object.assign({ own: {}, pick: null, round: 0, hits: 0 }, d && typeof d === 'object' ? d : {});
  }
  return _titleData;
}
function titleSave() { localStorage.setItem(TITLE_KEY, JSON.stringify(titleData())); titleRefresh(); }
function titleLeft(id) { const o = titleData().own[id]; return o ? Math.max(0, o.until - gameNow()) : 0; }
/* 現在戴的：手動選的還沒到期就用它，不然用最強的 */
function titleWorn() {
  if (!worldBossOpen()) return null;
  const d = titleData(), { pick } = d;
  if (WORLD_BOSS_OPEN && (!cloudConf() || cloudConf().username !== d.user)) return null;   // 稱號跟著雲端帳號
  if (pick === 'none') return null;
  if (pick && titleLeft(pick)) return titleDef(pick);
  return TITLES_WB.filter(t => titleLeft(t.id)).pop() || null;
}
/* 別人看得到的：前三名的稱號只掛在得名那場的主角身上（own.char＝角色建立時間），其他角色改掛次一級。
   能力照 titleWorn 算，整個帳號都有。規則跟伺服器 src/titles.ts wornSql 一樣 */
function titleMine(id) { const o = titleData().own[id]; return !!o && (o.char == null || (!!state && o.char === String(state.createdAt))); }
function titleShown() {
  const t = titleWorn();
  if (!t || titleMine(t.id)) return t;
  return TITLES_WB.filter(x => titleLeft(x.id) && titleMine(x.id)).pop() || null;
}
/* 全能力：只給正在玩的角色，隊友沒有 */
function titleAllStat() {
  if (!state || allyOwnerState() !== state) return 0;
  const t = titleWorn();
  return t ? t.all : 0;
}
/* 重複拿到同一種：效期重新算，能力不疊加 */
function titleGrant(id, boss) {
  if (!titleDef(id)) return;
  titleData().own[id] = { boss, until: gameNow() + TITLE_MS };
  titleSave();
}
function titlePick(id) {
  const d = titleData();
  if (id && id !== 'none' && !titleLeft(id)) return false;
  d.pick = id || null;
  titleSave();
  if (WORLD_BOSS_OPEN) wbPost('pick', { pick: d.pick }).then(r => { if (r.data) titleFromServer(r.data.titles); else if (typeof showToast === 'function') showToast(r.msg); });
  return true;
}
/* 伺服器給的清單；沒變就不重算能力 */
function titleFromServer(t) {
  const d = titleData(), user = cloudConf() ? cloudConf().username : '';
  if (!t || JSON.stringify([d.own, d.pick, d.user]) === JSON.stringify([t.own, t.pick, user])) return;
  Object.assign(d, { own: t.own, pick: t.pick, user });
  titleSave();
}
function titleHits() {
  if (WORLD_BOSS_OPEN) return _wb ? _wb.done : 0;
  const d = titleData(); return d.round === wbRound().n ? d.hits : 0; }
/* 打完一場世界首領。回傳 { hits, got }，got＝這一場拿到的稱號 */
function titleWbHit(boss) {
  const d = titleData(), n = wbRound().n;
  if (d.round !== n) { d.round = n; d.hits = 0; }
  d.hits++;
  const got = d.hits === TITLE_NEED ? 'join' : null;
  if (got) titleGrant(got, boss); else titleSave();
  return { hits: d.hits, got };
}
/* 得到前三名：換輪結算後第一次上線跳提示，每台裝置一次。剩不到 1 天＝已經是更早一輪的，不再說 */
const TITLE_SEEN_KEY = 'ro_title_top_seen';
function titleTopNew() {
  const d = titleData();
  if (!WORLD_BOSS_OPEN || !cloudConf() || cloudConf().username !== d.user) return null;
  const t = TITLES_WB.find(x => x.id !== 'join' && titleLeft(x.id) > 864e5);
  return t && localStorage.getItem(TITLE_SEEN_KEY) !== `${d.user}:${t.id}:${d.own[t.id].until}` ? t : null;
}
function titleTopNotice() {
  const t = titleTopNew();
  if (!t || state.dojo || state.tut || typeof uiDialog !== 'function' || !gameScreenOn() || ['ship-dlg', 'patch-notes', 'rename-window'].some(id => document.getElementById(id))) return;
  const d = titleData(), o = d.own[t.id];
  localStorage.setItem(TITLE_SEEN_KEY, `${d.user}:${t.id}:${o.until}`);
  uiDialog({ title: '🏆 世界首領結算', msg: `上一輪「${(wbDef(o.boss) || {}).name || '世界首領'}」你拿到${t.rank}！\n得到稱號 [${t.name}]：全能力 +${t.all}，還能用 ${wbLeftText(titleLeft(t.id))}。\n名字只掛在得名的那隻角色，其他角色也有能力。`, cancel: '我知道了', ok: '看稱號' })
    .then(go => { if (go && gameScreenOn()) switchTab('titles'); });
}
/* 換稱號或到期：能力重算、畫面更新。titleTick 每秒跑一次 */
let _titleOn = null;
function titleRefresh() {
  const t = titleWorn();
  _titleOn = t ? t.id : '';
  if (typeof state !== 'undefined' && state && state.stats) recomputeDerived(false);
  if (typeof renderTitleTab === 'function') renderTitleTab();
}
function titleTick() {
  wbTick();
  const t = titleWorn(), on = t ? t.id : '';
  const d = titleData(), gone = Object.keys(d.own).filter(id => !titleLeft(id));
  if (gone.length) {
    gone.forEach(id => { delete d.own[id]; if (d.pick === id) d.pick = null; });   // 選的到期了，恢復自動
    logMsg(`🎖️ 稱號 ${gone.map(id => `[${(titleDef(id) || {}).name}]`).join('')} 到期了。`);
    titleSave();
  } else if (on !== _titleOn) titleRefresh();
  titleTopNotice();
}
function titleTrialReset() { _titleData = null; localStorage.removeItem(TITLE_KEY); titleRefresh(); }
