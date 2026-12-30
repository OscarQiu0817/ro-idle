/* 批次強化（玩家建議 2026-12-30）：背包裡同名的武器、防具一次強化到安全值。
   安全值以內成功率 100%，不擲骰子，一次扣完材料和鋅幣、只存檔一次；要衝更高照舊一件一件敲。
   只用一般材料（濃縮礦石留給玩家自己決定），鎖定的不列；插了卡、開過附魔孔的也不列，那種要自己挑著敲（使用者 2026-12-30）。
   強化過的裝備在背包各佔一格、存檔也變大，所以一次最多 REFINE_BATCH_MAX 件（使用者 2026-12-30）。 */
const REFINE_BATCH_MAX = 10;

function refineBatchInfo(itemId) {
  const d = ITEMS[itemId];
  if (!d || !['weapon', 'armor', 'shadow'].includes(d.type) || isItemLocked(itemId)) return null;
  const isArmor = d.type !== 'weapon', weaponLv = isArmor ? 0 : getRefineWeaponLv(d);
  const mat = Object.values(REFINEMENT_MATERIALS).find(m => !m.enriched && !m.minLevel && (isArmor ? m.usableArmor : m.usableWeaponLv.includes(weaponLv)));
  if (!mat) return null;
  const safe = getRefinementSafeLevel(weaponLv, isArmor);
  for (let lv = 0; lv < safe; lv++) if (getRefinementSuccessRate(lv, weaponLv, mat.id) < 100) return null;   // 有機會失敗的一律不走這裡
  // 每一件目前的精煉值；已經敲過的排前面，花費少的先做
  const rows = [];
  state.inventory.forEach(r => {
    if (r.item !== itemId) return;
    if (!r.instanceId) { for (let i = 0; i < Math.min(r.qty, REFINE_BATCH_MAX); i++) rows.push({ lv: 0 }); return; }
    const inst = state.instances[r.instanceId];
    if (inst && (inst.refine || 0) < safe && !(inst.cards || []).some(Boolean) && !inst.enchSlots) rows.push({ lv: inst.refine || 0, iid: r.instanceId });
  });
  if (!rows.length) return null;
  rows.sort((a, b) => b.lv - a.lv);
  const total = state.inventory.filter(r => r.item === itemId && !r.instanceId).reduce((a, r) => a + r.qty, 0) + rows.filter(r => r.iid).length;
  return { itemId, mat, safe, total, rows: rows.slice(0, REFINE_BATCH_MAX) };
}
// 做 n 件要敲幾下（一下＝1 個材料）、多少鋅幣
function refineBatchCost(info, n) {
  let hits = 0, zeny = 0;
  info.rows.slice(0, n).forEach(r => { for (let lv = r.lv; lv < info.safe; lv++) { hits++; zeny += getRefinementCost(lv); } });
  return { hits, zeny };
}
// 材料和鋅幣夠做幾件
function refineBatchAfford(info) {
  const have = getItemQty(info.mat.id);
  let n = 0;
  while (n < info.rows.length) {
    const c = refineBatchCost(info, n + 1);
    if (c.hits > have || c.zeny > state.gold) break;
    n++;
  }
  return n;
}
function refineBatchList() {
  return [...new Set(state.inventory.map(r => r.item))].map(refineBatchInfo).filter(Boolean);
}
// 回傳做了幾件，沒做成是 0
function refineBatch(itemId, count) {
  if (typeof townServiceBlockReason === 'function' && townServiceBlockReason('refine')) return 0;
  const info = refineBatchInfo(itemId), n = Math.floor(count);
  if (!info || !(n > 0) || n > refineBatchAfford(info)) return 0;
  const { hits, zeny } = refineBatchCost(info, n);
  removeItem(info.mat.id, hits);
  state.gold -= zeny;
  info.rows.slice(0, n).forEach(r => {
    if (r.iid) { state.instances[r.iid].refine = info.safe; return; }
    removeItem(itemId, 1);
    let id;
    do id = itemId + '#' + gameNow() + '_' + Math.floor(rng() * 1e6); while (state.instances[id]);   // 同一刻做好幾件，編號不能撞
    state.instances[id] = { item: itemId, refine: info.safe, cards: [] };
    state.inventory.push({ item: itemId, qty: 1, instanceId: id });
  });
  if (typeof questCount === 'function') questCount('refine', hits);
  logMsg(`🔨 批次強化完成：${ITEMS[itemId].name} ×${n} 強化到 +${info.safe}（${info.mat.name} ×${hits}、${zeny.toLocaleString()} 鋅幣）。`);
  saveGame();
  return n;
}

/* ---------------- 畫面 ---------------- */
// 超過安全值照舊要穿在身上才能敲（使用者 2026-12-30）：說明給玩家看，批次視窗和精煉師頁面共用
const REFINE_WEAR_WHY = '超過安全值，失敗可能會爆裝，裝備和插著的卡片都會消失。為了避免敲錯件，要先穿在身上，再一件一件精煉。';
let _rfb = { id: null, n: 1, done: '' };
function openRefineBatch() {
  const why = townServiceBlockReason('refine');
  if (why) { showToast('🔨 精煉：' + why); return; }
  if (_rf.phase === 'proc' || _refineBulkRunning) return;
  closeRefineWin();
  _rfb = { id: null, n: 1, done: '' };
  renderRefineBatch();
}
function closeRefineBatch() { const el = document.getElementById('refine-batch'); if (el) el.remove(); }
function rfbPick(id) {
  _rfb.id = id;
  _rfb.done = '';
  _rfb.n = Math.max(1, refineBatchAfford(refineBatchInfo(id)));
  renderRefineBatch();
}
function rfbSet(n) {
  _rfb.n = Math.max(1, Math.min(refineBatchInfo(_rfb.id).rows.length, Math.floor(n) || 1));
  renderRefineBatch();
}
function rfbGo() {
  const info = refineBatchInfo(_rfb.id), n = info ? refineBatch(_rfb.id, _rfb.n) : 0;
  if (!n) { renderRefineBatch(); return; }
  _rfb = { id: null, n: 1, done: `✅ ${ITEMS[info.itemId].name} ×${n} 強化到 +${info.safe} 了，已放回背包。` };
  if (typeof playEventSfx === 'function') playEventSfx('refine');
  renderTopBar();
  if (activeTab === 'inventory') renderInventoryTab();
  renderRefineBatch();
}
function renderRefineBatch() {
  const list = refineBatchList(), info = list.find(x => x.itemId === _rfb.id);
  const icon = id => `<img class="shop-item-icon" src="${itemImgSrc(id)}" alt="" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">`;
  let foot = '';
  if (info) {
    const max = info.rows.length, n = _rfb.n = Math.min(_rfb.n, max), c = refineBatchCost(info, n), have = getItemQty(info.mat.id), afford = refineBatchAfford(info);
    const ok = n <= afford;
    foot = `<div class="rfb-foot">
      <div class="rfb-qty"><b>${shopEsc(ITEMS[info.itemId].name)}</b>
        <span><button class="btn-small" ${n > 1 ? '' : 'disabled'} onclick="rfbSet(${n - 1})">−</button>
        <b class="rfb-n">${n} 件</b>
        <button class="btn-small" ${n < max ? '' : 'disabled'} onclick="rfbSet(${n + 1})">＋</button>
        <button class="btn-small" onclick="rfbSet(${Math.max(1, afford)})">最多</button></span></div>
      <div class="rfb-cost"><span class="${c.hits > have ? 'short' : ''}">${info.mat.name} ${c.hits}（持有 ${have.toLocaleString()}）</span>
        <span class="${c.zeny > state.gold ? 'short' : ''}">${c.zeny.toLocaleString()} 鋅幣（持有 ${state.gold.toLocaleString()}）</span></div>
      ${ok ? '' : `<div class="rfb-cost short">${afford ? `材料或鋅幣不夠，目前最多做 ${afford} 件。` : '材料或鋅幣不夠，1 件都做不了。'}</div>`}
      <button class="btn-small active" ${ok ? '' : 'disabled'} onclick="rfbGo()">${n} 件全部強化到 +${info.safe}</button>
    </div>`;
  }
  let win = document.getElementById('refine-batch');
  const top = win ? win.querySelector('.rfb-list').scrollTop : 0;
  if (!win) {
    win = document.createElement('div');
    win.id = 'refine-batch';
    win.className = 'rf-overlay';
    win.onclick = e => { if (e.target === win) closeRefineBatch(); };
    document.body.appendChild(win);
  }
  win.innerHTML = `<div class="rf-box rfb-box">
      <div class="rf-head"><b>🔨 批次強化</b><button class="btn-small" onclick="closeRefineBatch()">✕</button></div>
      <div class="rfb-note">背包裡的裝備一次強化到安全值，必定成功。一次最多 ${REFINE_BATCH_MAX} 件；強化過的每件會各佔一格。身上穿的、鎖定的、插了卡或附魔的不會列出來。</div>
      <div class="rfb-note rfb-why"><b>想衝更高？</b>${REFINE_WEAR_WHY}</div>
      ${_rfb.done ? `<div class="rfb-done">${shopEsc(_rfb.done)}</div>` : ''}
      <div class="rfb-list">${list.map(x => `<button class="rfb-row${x === info ? ' active' : ''}" onclick="rfbPick('${x.itemId}')">
          ${icon(x.itemId)}<span class="rfb-name">${shopEsc(ITEMS[x.itemId].name)}</span><span class="dim">${x.total} 件　→ +${x.safe}</span></button>`).join('')
        || '<div class="empty-hint">背包裡沒有還沒到安全值的裝備。</div>'}</div>
      ${foot}
    </div>`;
  win.querySelector('.rfb-list').scrollTop = top;
}
