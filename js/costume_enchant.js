/* 服飾附魔：頭上、頭中、頭下、披肩各一格，只能裝對應部位的服飾附魔石（資料 js/costume_enchant_data.js）。
   石頭記在部位上（state.costumeEnch），不記在那件服飾上：換外觀不會掉，服飾照樣可以疊。
   那個部位有穿服飾才有效果。石頭從商城「服飾附魔轉蛋」開。
   預設關閉；本機網址加 ?costench=1 可試，加 ?costench=free 石頭免費任選。 */
const COSTUME_ENCHANT_ON = false;
const _costenchArg = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname || '') ? (/[?&]costench=(1|free)(&|$)/.exec(location.search || '') || [])[1] : '';
const COSTUME_ENCHANT_TEST = _costenchArg === 'free';
let costumeEnchOn = COSTUME_ENCHANT_ON || !!_costenchArg;

/* 服飾附魔轉蛋（使用者 2027-01-01）：不分部位，照稀有度抽。
   權重比一般附魔平：別職業的石頭用不上，照 100／35／10／2 的話指定一顆披肩石要兩千多抽 */
const COSTUME_STONE_WEIGHT = [0, 100, 60, 35, 20];
const COSTUME_STONE_GACHA = ['gacha_costume_stone', 20];
function registerCostumeStoneGacha() {
  const [id, price] = COSTUME_STONE_GACHA;
  ITEMS[id] = { id, imgId: 14629, name: '服飾附魔轉蛋', type: 'consumable', icon: '💠', weight: 1, sell: 0, boxOpen: 'costume_stone',
    desc: '打開後隨機獲得一顆服飾附魔石（越稀有越難抽到）。到附魔師那裡裝在服飾的頭上、頭中、頭下或披肩。' };
  BOX_POOLS.costume_stone = { build: () => Object.keys(COSTUME_STONES).filter(k => ITEMS[k]), weight: k => COSTUME_STONE_WEIGHT[COSTUME_STONES[k].tier] };
  CASH_SHOP.find(c => c.cat === '轉蛋').items.push([id, price]);
}
if (costumeEnchOn) registerCostumeStoneGacha();

if (costumeEnchOn) Object.keys(COSTUME_STONES).forEach(id => {
  const it = ITEMS[id];
  if (it) it.desc = (it.desc || '').replace(/\s*（(⚠️ 本服現況：這是「時裝附魔石」|本服實作：)[^）]*）/g, '') + '（💠 服飾附魔石：到附魔師那裡裝在服飾' + COSTUME_SLOT_NAME[COSTUME_STONES[id].slot] + '。稀有度：' + ['', '普通', '稀有', '罕見', '極稀有'][COSTUME_STONES[id].tier] + '，可從商城「服飾附魔轉蛋」取得。）';
});

// 現在有作用的石頭（部位要有穿服飾）
function activeCostumeStones() {
  const e = costumeEnchOn && state.costumeEnch;
  return e ? COSTUME_SLOTS.filter(s => COSTUME_STONES[e[s]] && COSTUME_STONES[e[s]].slot === s && state.costume && state.costume[s]).map(s => e[s]) : [];
}
function activeCostumeStoneSets(ids) { return COSTUME_STONE_SETS.filter(s => s.items.every(i => ids.includes(i))); }
/* 併進裝備加成總表（engine.js effectiveGearBonusesKeyed）。沒有宿主裝備，條件只看職業、等級、技能 */
function applyCostumeEnchants(total, lo, sets, logSrc) {
  const ids = activeCostumeStones();
  if (!ids.length) return;
  const add = p => { mergeBonus(total, p.bonus); (p.condBonus || []).forEach(c => { if (condMet(c.when, null, lo)) mergeBonus(total, c.bonus); }); };
  ids.forEach(id => { add(COSTUME_STONES[id]); logSrc(ITEMS[id].name); });
  activeCostumeStoneSets(ids).forEach(s => {
    const name = s.items.map(i => ITEMS[i].name).join('＋');
    add(s);
    sets.push({ id: 'cos_' + s.items.join('__'), name, bonus: s.bonus || {} });
    logSrc('搭配 ' + name);
  });
}
function costumeEnchInstall(slot, stoneId) {
  const d = COSTUME_STONES[stoneId];
  if (!costumeEnchOn || !d) return false;
  if (d.slot !== slot) { logMsg(`⚠️ 這顆只能裝在服飾${COSTUME_SLOT_NAME[d.slot]}。`); return false; }
  if (!(state.costume && state.costume[slot])) { logMsg(`⚠️ 要先穿上${COSTUME_SLOT_NAME[slot]}的服飾。`); return false; }
  const free = COSTUME_ENCHANT_TEST;
  if (!free && getItemQty(stoneId) < 1) { logMsg(`⚠️ 你沒有${ITEMS[stoneId].name}。`); return false; }
  if (!free && !enchantPay(ENCHANT_INSTALL_COST, '裝附魔石')) return false;
  if (!free) removeItem(stoneId, 1);
  if (!state.costumeEnch) state.costumeEnch = {};
  const old = state.costumeEnch[slot];
  state.costumeEnch[slot] = stoneId;
  logMsg(`💠 服飾${COSTUME_SLOT_NAME[slot]}：${old && ITEMS[old] ? ITEMS[old].name + ' → ' : ''}${ITEMS[stoneId].name}`);
  recomputeDerived(false);
  saveGame();
  return true;
}

/* ---------------- 畫面 ---------------- */
let enchNpcTab = 'gear';
function setEnchNpcTab(t) { enchNpcTab = t; openTownNpc('enchanter'); }
function enchNpcTabsHtml() {
  if (!costumeEnchOn) return '';
  return `<div class="inv-subs">${[['gear', '⚔️ 裝備附魔'], ['costume', '👒 服飾附魔']].map(([k, n]) =>
    `<button class="btn-chip ${enchNpcTab === k ? 'active' : ''}" onclick="setEnchNpcTab('${k}')">${n}</button>`).join('')}</div>`;
}
const costumeStoneFx = p => describeCardBonus(p).join('、');
async function costumeEnchUi(slot) {
  const el = document.getElementById('cosench-' + slot), old = (state.costumeEnch || {})[slot];
  if (!el || !el.value) return;
  if (old && ITEMS[old] && !await uiConfirm(`「${ITEMS[old].name}」會消失，換成「${ITEMS[el.value].name}」？`)) return;
  costumeEnchInstall(slot, el.value);
  openTownNpc('enchanter');
}
function costumeStonePreview(slot) {
  const el = document.getElementById('cosench-' + slot), out = document.getElementById('cosench-fx-' + slot);
  if (el && out) out.textContent = el.value ? costumeStoneFx(COSTUME_STONES[el.value]) : '';
}
function costumeEnchPanelHtml() {
  const on = activeCostumeStones(), e = state.costumeEnch || {};
  const rows = COSTUME_SLOTS.map(slot => {
    const worn = state.costume && state.costume[slot], cur = COSTUME_STONES[e[slot]] && e[slot];
    const have = Object.keys(COSTUME_STONES).filter(id => COSTUME_STONES[id].slot === slot && ITEMS[id] && (COSTUME_ENCHANT_TEST || getItemQty(id) > 0))
      .sort((a, b) => ITEMS[a].name.localeCompare(ITEMS[b].name, 'zh-Hant'));
    return `<div class="town-npc-card enchant-card">
      <div class="town-npc-name">${COSTUME_SLOT_NAME[slot]}　<small>${worn ? shopEsc(ITEMS[worn].name) : '沒有穿服飾'}</small></div>
      <div class="gmt-price">${cur ? '💠 ' + shopEsc(ITEMS[cur].name) + (on.includes(cur) ? '' : '（穿上服飾才有效果）') : '（空）'}${cur ? ` <small class="ench-fx">${shopEsc(costumeStoneFx(COSTUME_STONES[cur]))}</small>` : ''}</div>
      ${!have.length ? '<div class="empty-hint">沒有這個部位的服飾附魔石（商城「服飾附魔轉蛋」可取得）</div>' : !worn ? '' : `<div class="gmt-price"><select id="cosench-${slot}" onchange="costumeStonePreview('${slot}')"><option value="">選石頭</option>${have.map(id =>
        `<option value="${id}">${shopEsc(ITEMS[id].name)}${COSTUME_ENCHANT_TEST ? '' : ' ×' + getItemQty(id)}</option>`).join('')}</select>
        <button class="btn-small" onclick="costumeEnchUi('${slot}')">裝上 ${COSTUME_ENCHANT_TEST ? '（測試免費）' : ENCHANT_INSTALL_COST / 10000 + ' 萬z'}</button>
        <small class="ench-fx" id="cosench-fx-${slot}"></small></div>`}</div>`;
  }).join('');
  const sets = activeCostumeStoneSets(on);
  return `<div class="town-npc-say">服飾的頭上、頭中、頭下、披肩各能裝 1 顆服飾附魔石，只能裝對應的部位。附魔跟著部位走，換別件服飾不會消失；那個部位沒穿服飾就沒有效果。換石頭時舊的會消失。</div>
    <div class="town-npc-list">${rows}</div>
    ${sets.length ? `<h3 class="panel-title">🧩 搭配效果</h3>${sets.map(s => `<div class="gmt-price">${s.items.map(i => shopEsc(ITEMS[i].name)).join('＋')} <small class="ench-fx">${shopEsc(costumeStoneFx(s))}</small></div>`).join('')}` : ''}`;
}
// 裝備欄服飾頁：點開那件時列出部位上的附魔
function costumeEnchTipHtml(itemId) {
  const on = activeCostumeStones().filter(id => state.costume[COSTUME_STONES[id].slot] === itemId);
  return on.map(id => `<div class="inv-ench">💠 ${shopEsc(ITEMS[id].name)}：${shopEsc(costumeStoneFx(COSTUME_STONES[id]))}</div>`).join('');
}
