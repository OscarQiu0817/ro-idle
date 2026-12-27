/* ---------------- 遊戲 Q&A（主城「遊戲 Q&A」NPC 的第二頁，2026-12-21）----------------
   伺服器：world-chat src/faq.ts。清單不用登入；管理員（意見回饋問到的 feedback.admin）多出新增／編輯／刪除／排序。
   按鈕藏不藏只是畫面，權限由伺服器每次檢查。連不上雲端時顯示下面的預設題目（跟資料庫初始內容同一份）。 */
const FAQ_CACHE_MS = 5 * 60 * 1000;
const FAQ_Q_MAX = 100;
const FAQ_A_MAX = 2000;
const FAQ_FALLBACK = [
  ['離線收益最多算多久？', '每個角色最多累積 12 小時。離開遊戲前角色要在練功地圖打怪，回來才會結算；待在城裡或沒在打怪就不會累積。'],
  ['為什麼打怪不會掉錢？', '本作打怪不直接掉鋅幣，要把掉落物賣給商店，收購價是正式版的一半。背包可以設定自動販售。'],
  ['隊友怎麼帶？', '用自己帳號的其他角色當隊友，最多帶 2 位。等級相近才會平分經驗。'],
  ['技能格子不夠放？', '攻擊技能最多放 4 格，可以設定施放條件；輔助技能另外勾選，不佔格子。'],
  ['三轉要準備什麼？', '除了等級和技能點，還要交三轉信物：3 種神器材料各 1 個，在朱諾女武神轉職時收走。每個職業要的 3 種不同，道具說明有寫哪個職業要用。\n神器材料的來源：\n・攻城寶箱：先創建公會、打下城池，每天 22:00 每座城給 2 箱，打開有 1/3 機率拿到，種類隨機\n・首領：MVP 1%、迷你王 0.2%\n・交易所：跟其他玩家買\n・支線「沒有名字的旗子」：送一個信物箱，自己挑 1 種（每個角色 1 個，全帳號最多 3 個）\n抽到用不到的：找主城的攻城戰管理員，任 3 個換 1 個指定的\n材料可以存倉給其他角色用。二轉後就可以先創公會、開始打城，不要等到要三轉才準備。'],
  ['手機和電腦怎麼共用進度？', '在標題畫面登入雲端帳號，兩邊就是同一份進度。同一時間只能在一台裝置上玩。'],
  ['不知道接下來要做什麼？', '照「任務」分頁的主線走；推薦地圖和配點可以問主城的冒險指南員。'],
  ['週末有活動嗎？', '每週六、週日經驗和掉寶都是 ×1.5，自動開始，隊友和離線掛機也算。'],
  ['遇到問題要去哪裡回報？', '用「意見回饋」送出。登入雲端帳號再送，作者回覆時你會收到通知。'],
].map(([q, a], i) => ({ id: -1 - i, q, a }));
const FAQ_ERRORS = {
  TOO_LONG: `問題最多 ${FAQ_Q_MAX} 字、答案最多 ${FAQ_A_MAX} 字。`, INVALID_INPUT: '內容是空的，或有不能使用的字元。',
  FORBIDDEN: '這個帳號沒有管理權限。', NOT_FOUND: '這題已經被刪掉了。', TOO_MANY: '題目太多了，先刪掉一些。',
  OTHER_DEVICE: '帳號已在其他裝置登入，這台不能編輯。', RATE_LIMITED: '操作太快了，請稍等一分鐘。',
};
const faq = { items: null, offline: false, loadedAt: 0, loading: false, open: {}, edit: null, busy: false, msg: '' };

async function faqLoad(force) {
  if (faq.loading || (!force && faq.items && Date.now() - faq.loadedAt < FAQ_CACHE_MS)) return;
  faq.loading = true;
  try {
    const r = await cloudPost('/faq/list', {});
    if (r.status !== 200 || !Array.isArray(r.data.items)) throw new Error(r.data.error || r.status);
    Object.assign(faq, { items: r.data.items, offline: false, loadedAt: Date.now() });
  } catch (e) {
    Object.assign(faq, { items: faq.items && !faq.offline ? faq.items : FAQ_FALLBACK, offline: !faq.items || faq.offline, loadedAt: Date.now() });
  }
  faq.loading = false;
  faqRefresh();
}
const faqIsAdmin = () => !faq.offline && !!feedback.admin && !!(cloudConf() || {}).token;
function faqRefresh() {
  const el = document.getElementById('faq-box');
  if (el) el.innerHTML = faqBodyHtml();
}
const faqText = s => shopEsc(s).replace(/\n/g, '<br>');

function faqHtml() {
  faqLoad(false);
  return `<div id="faq-box">${faqBodyHtml()}</div>`;
}
function faqBodyHtml() {
  if (!faq.items) return '<div class="town-npc-say">讀取中…</div>';
  const admin = faqIsAdmin();
  const n = faq.items.length;
  const rows = faq.items.map((it, i) => {
    if (faq.edit && faq.edit.id === it.id) return faqEditHtml();
    const tools = admin ? `<span class="faq-tools">
      <button class="btn-small" ${i === 0 || faq.busy ? 'disabled' : ''} onclick="faqMove(${it.id},-1)" title="上移">▲</button>
      <button class="btn-small" ${i === n - 1 || faq.busy ? 'disabled' : ''} onclick="faqMove(${it.id},1)" title="下移">▼</button>
      <button class="btn-small" ${faq.busy ? 'disabled' : ''} onclick="faqStartEdit(${it.id})">編輯</button>
      <button class="btn-small" ${faq.busy ? 'disabled' : ''} onclick="faqDelete(${it.id})">刪除</button></span>` : '';
    return `<div class="faq-item ${faq.open[it.id] ? 'open' : ''}">
      <div class="faq-q" onclick="faqToggle(${it.id})"><span>Q：${shopEsc(it.q)}</span><b>${faq.open[it.id] ? '▾' : '▸'}</b></div>
      ${faq.open[it.id] ? `<div class="faq-a">${faqText(it.a)}</div>` : ''}${tools}</div>`;
  }).join('');
  const add = admin ? (faq.edit && faq.edit.id === null ? faqEditHtml()
    : `<button class="btn-small" ${faq.busy ? 'disabled' : ''} onclick="faqStartEdit(null)">＋ 新增一題</button>`) : '';
  return `<div class="town-npc-say">大家常問的問題都整理在這裡，點問題看答案。找不到的再用「意見回饋」問。</div>
    ${faq.offline ? '<div class="town-npc-hint">暫時連不上伺服器，先顯示內建的題目。</div>' : ''}
    ${faq.msg ? `<div class="town-npc-hint">${shopEsc(faq.msg)}</div>` : ''}
    <div class="faq-list">${rows || '<div class="town-npc-hint">目前還沒有題目。</div>'}</div>${add}`;
}
function faqEditHtml() {
  const e = faq.edit;
  return `<div class="faq-edit">
    <input id="faq-edit-q" maxlength="${FAQ_Q_MAX}" placeholder="問題" value="${shopEsc(e.q)}" oninput="faq.edit.q=this.value">
    <textarea id="faq-edit-a" maxlength="${FAQ_A_MAX}" rows="5" placeholder="答案（可以換行）" oninput="faq.edit.a=this.value">${shopEsc(e.a)}</textarea>
    <div><button class="btn-small" ${faq.busy ? 'disabled' : ''} onclick="faqSave()">💾 儲存</button>
    <button class="btn-small" onclick="faq.edit=null;faq.msg='';faqRefresh()">取消</button></div></div>`;
}
function faqToggle(id) { faq.open[id] = !faq.open[id]; faqRefresh(); }
function faqStartEdit(id) {
  const it = id === null ? null : faq.items.find(x => x.id === id);
  faq.edit = { id, q: it ? it.q : '', a: it ? it.a : '' };
  faq.msg = '';
  faqRefresh();
  const el = document.getElementById('faq-edit-q');
  if (el) el.focus();
}
async function faqAct(path, body) {
  const c = cloudConf();
  if (!c || !c.token) { faq.msg = '要先登入雲端帳號。'; faqRefresh(); return false; }
  faq.busy = true; faq.msg = ''; faqRefresh();
  let ok = false;
  try {
    const r = await cloudPost(path, Object.assign({ token: c.token }, body));
    ok = r.status === 200;
    if (!ok) faq.msg = FAQ_ERRORS[r.data.error] || cloudErr(r.data.error);
  } catch (e) { faq.msg = '連不上伺服器，請稍後再試。'; }
  faq.busy = false;
  if (ok) await faqLoad(true); else faqRefresh();
  return ok;
}
async function faqSave() {
  const e = faq.edit;
  if (!e || !e.q.trim() || !e.a.trim()) { faq.msg = '問題和答案都要填。'; faqRefresh(); return; }
  const body = { q: e.q, a: e.a };
  if (e.id !== null) body.id = e.id;
  if (await faqAct('/faq/admin/save', body)) { faq.edit = null; faqRefresh(); showToast('已儲存'); }
}
async function faqDelete(id) {
  const it = faq.items.find(x => x.id === id);
  if (!it || !confirm(`刪除這一題？\n\n${it.q}`)) return;
  if (await faqAct('/faq/admin/delete', { id })) showToast('已刪除');
}
function faqMove(id, dir) { faqAct('/faq/admin/move', { id, dir }); }
