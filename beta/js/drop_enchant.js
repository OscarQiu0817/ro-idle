/* 掉落裝備自帶附魔（docs/DROP_ENCHANT_PLAN.md）。預設關閉；本機網址加 ?dropench=1 可試。
   個體多一個欄位 dropLv：第 i 孔的附魔若是掉落附帶，記那隻怪的等級；蓋掉就清成 0。
   不合篩選的變回普通裝備（跟沒中一樣），不會被賣掉。 */
let DROP_ENCHANT_ON = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname || '') && /[?&]dropench=1(&|$)/.test(location.search || '');
const DROP_ENCH_RATE = { mob: [0.045, 0.005], boss: [0.10, 0.02], mvp: [0.20, 0.05] };   // [1 條, 2 條]
const DROP_ENCH_CAP = 100;                     // 背包裡最多留幾件
const DROP_ENCH_SCORE = [0, 1, 3, 8, 20];      // 依稀有度排好壞（同級再比數值），滿了先放掉最低分的

function dropEnchMaxTier(mobLv) { return mobLv >= 100 ? 4 : mobLv >= 60 ? 3 : 2; }
const _dropEnchPool = {};
function drawDropEnchant(mobLv) {
  const t = dropEnchMaxTier(mobLv);
  const ids = _dropEnchPool[t] || (_dropEnchPool[t] = Object.keys(ENCHANTS).filter(k => ENCHANTS[k].tier <= t));
  let r = rng() * ids.reduce((a, k) => a + ENCHANTS[k].weight, 0);
  for (const k of ids) { r -= ENCHANTS[k].weight; if (r < 0) return k; }
  return ids[ids.length - 1];
}
function isDropEnchGear(itemId) { const d = ITEMS[itemId]; return !!d && (d.type === 'weapon' || d.type === 'armor'); }

/* ---- 篩選：每個角色一份，沒改過就照職業給預設 ---- */
function dropEnchDefaultFams() {
  const is = c => jobLineHas(state.jobId, c);
  if (is('mage') || (is('acolyte') && !is('monk'))) return ['matkp', 'spell', 'chant', 'int', 'ess_int'];
  if (is('archer')) return ['archer', 'phys', 'fighting', 'dex', 'ess_dex'];
  return ['phys', 'fighting', 'str', 'ess_str'];
}
function dropEnchCfg() {
  const c = state.dropEnchCfg || {};
  return { fams: c.fams || dropEnchDefaultFams(), tier: c.tier || 1, two: c.two !== false, wear: c.wear !== false };
}
function setDropEnchCfg(patch) { state.dropEnchCfg = Object.assign({}, state.dropEnchCfg, patch); saveGame(); }
function toggleDropEnchFam(f) {
  const a = dropEnchCfg().fams;
  setDropEnchCfg({ fams: a.includes(f) ? a.filter(x => x !== f) : a.concat(f) });
}
// 這個職業穿得了嗎（等級不夠的以後會用到，照留）
function dropEnchWearable(itemId) {
  const d = ITEMS[itemId];
  return !itemJobBlock(d) && (d.type !== 'weapon' || jobCanUseWeapon(state.jobId, itemId));
}
function dropEnchKeep(itemId, stones, cfg) {
  if (isItemLocked(itemId)) return true;
  if (cfg.wear && !dropEnchWearable(itemId)) return false;
  return (cfg.two && stones.length > 1) || stones.some(s => cfg.fams.includes(ENCHANTS[s].fam) && ENCHANTS[s].tier >= cfg.tier);
}
function dropEnchScore(inst, cfg) {
  return (inst.enchants || []).reduce((t, s) => t + (ENCHANTS[s] ? (DROP_ENCH_SCORE[ENCHANTS[s].tier] + Math.abs(Object.values(ENCHANTS[s].bonus)[0] || 0) / 1000) * (cfg.fams.includes(ENCHANTS[s].fam) ? 10 : 1) : 0), 0);
}
const hasDropEnch = inst => !!(inst && Array.isArray(inst.dropLv) && inst.dropLv.some(Boolean));
function dropEnchBagRows() { return (state.inventory || []).filter(r => r.instanceId && hasDropEnch((state.instances || {})[r.instanceId])); }
/* 超過上限：最差的變回普通裝備。鎖定、精煉過、插過卡、自己再附魔過的不動 */
function dropEnchTrim() {
  const rows = dropEnchBagRows();
  let over = rows.length - DROP_ENCH_CAP;
  if (over <= 0) return 0;
  const cfg = dropEnchCfg(), I = state.instances;
  const free = rows.filter(r => { const x = I[r.instanceId]; return !isItemLocked(r.item) && !x.refine && !(x.cards || []).length && (x.enchants || []).every((s, i) => !s || x.dropLv[i]) && (x.enchants || []).length === x.enchSlots; })
    .map(r => ({ r, s: dropEnchScore(I[r.instanceId], cfg) })).sort((a, b) => a.s - b.s).slice(0, over);
  const gone = new Set(free.map(x => x.r));
  state.inventory = state.inventory.filter(r => !gone.has(r));
  gone.forEach(r => { delete I[r.instanceId]; codexKeepCount(r.item, () => addItem(r.item, 1, 'move')); });
  return gone.size;
}

/* 怪物掉一批同樣的道具。裝備才會抽附魔，其餘照舊。
   回傳留下來的個體編號；線上由呼叫端印訊息 */
function addMobDrop(itemId, qty, def) {
  if (!DROP_ENCHANT_ON || !def || _offlineSampling || !isDropEnchGear(itemId)) { addItem(itemId, qty, 'mob'); return []; }
  return withOwner(() => {
    const rate = DROP_ENCH_RATE[def.isMvp ? 'mvp' : def.isBoss ? 'boss' : 'mob'], lv = def.level || 1, cfg = dropEnchCfg(), kept = [];
    let plain = 0;
    for (let i = 0; i < qty; i++) {
      const r = rng(), n = r < rate[1] ? 2 : r < rate[0] + rate[1] ? 1 : 0;
      const stones = Array.from({ length: n }, () => drawDropEnchant(lv));
      if (!n || !dropEnchKeep(itemId, stones, cfg)) { plain++; continue; }
      if (!state.instances) state.instances = {};
      let id;
      do id = itemId + '#' + gameNow() + '_' + Math.floor(rng() * 1e6); while (state.instances[id]);
      state.instances[id] = { item: itemId, refine: 0, cards: [], enchSlots: n, enchants: stones, dropLv: stones.map(() => lv) };
      state.inventory.push({ item: itemId, qty: 1, instanceId: id });
      codexRecordItem(itemId, 1); itemIn('mob', itemId, 1);
      kept.push(id);
    }
    if (plain) addItem(itemId, plain, 'mob');
    if (!kept.length) return kept;
    dropEnchTrim();
    return kept.filter(id => state.instances[id]);
  });
}
// 線上：掉一件並印出附魔
function addMobDropLog(itemId, def) {
  const ids = addMobDrop(itemId, 1, def);
  if (ids.length) withOwner(() => logMsg(`💠 帶附魔的裝備！${describeInstance(state.instances[ids[0]])}`, 'loot'));
}
/* 離線：同一種東西可能由好幾種怪掉，照各自的期望值挑是哪一隻掉的。src＝[[怪, 期望值], …] */
function addOfflineMobDrop(itemId, qty, src) {
  if (!DROP_ENCHANT_ON || !src || !isDropEnchGear(itemId)) { addItem(itemId, qty, 'mob'); return []; }
  const total = src.reduce((a, x) => a + x[1], 0), by = new Map();
  for (let i = 0; i < qty; i++) {
    let r = rng() * total, hit = src[src.length - 1][0];
    for (const [d, w] of src) { r -= w; if (r < 0) { hit = d; break; } }
    by.set(hit, (by.get(hit) || 0) + 1);
  }
  return [...by].flatMap(([d, n]) => addMobDrop(itemId, n, d));
}

/* ---------------- 畫面 ---------------- */
// 名稱顏色：1 條藍、2 條黃
function dropEnchNameClass(inst) { return hasDropEnch(inst) ? (inst.enchants || []).filter(Boolean).length > 1 ? ' ench-name2' : ' ench-name1' : ''; }
function dropEnchLineHtml(inst) {
  const e = ((inst && inst.enchants) || []).filter(id => CARDS[id]);
  return e.length ? `<div class="inv-ench">💠 ${e.map(id => shopEsc(CARDS[id].name)).join('、')}</div>` : '';
}
function dropEnchPanelHtml() {
  if (!DROP_ENCHANT_ON) return '';
  return `<div class="autosell-panel"><h3 class="panel-title">💠 掉落附魔</h3>
    <div class="empty-hint">背包裡有 ${dropEnchBagRows().length}／${DROP_ENCH_CAP} 件。不合條件的會變成普通裝備。</div>
    <button class="btn-small" onclick="showDropEnchWindow()">設定要留的附魔</button></div>`;
}
function showDropEnchWindow() {
  let win = document.getElementById('dropench-window');
  if (!win) {
    win = document.createElement('div');
    win.id = 'dropench-window'; win.className = 'wh-window';
    win.innerHTML = `<div id="dropench-frame" class="wh-frame">
      <header id="dropench-drag" class="wh-header"><div><h3>💠 掉落附魔</h3><span class="wh-sub">選哪些附魔要留下來，每個角色各自設定</span></div>
        <div class="wh-header-btns"><button class="btn-small ghost" onclick="closeDropEnchWindow()">✕ 關閉</button></div></header>
      <div id="dropench-body" class="wh-body"></div></div>`;
    document.body.appendChild(win);
    makeDraggable(document.getElementById('dropench-drag'), document.getElementById('dropench-frame'));
  }
  win.classList.remove('hidden');
  renderDropEnchWindow();
}
function closeDropEnchWindow() { const w = document.getElementById('dropench-window'); if (w) w.classList.add('hidden'); renderInventoryTab(); }
function renderDropEnchWindow() {
  const body = document.getElementById('dropench-body');
  if (!body || !state) return;
  const c = dropEnchCfg(), listed = new Set(ENCHANT_POOL_CATS.flatMap(x => x[2] || []));
  const rest = Object.keys(ENCHANT_FAMILY_NAME).filter(f => !listed.has(f));
  const act = s => `onclick="${s};renderDropEnchWindow()"`;
  body.innerHTML = `<div class="dropench-set">
    <label><input type="checkbox" ${c.two ? 'checked' : ''} onchange="setDropEnchCfg({two:this.checked});renderDropEnchWindow()"> 有 2 條附魔就留下</label>
    <label><input type="checkbox" ${c.wear ? 'checked' : ''} onchange="setDropEnchCfg({wear:this.checked});renderDropEnchWindow()"> 只留這個職業能穿的</label>
    <div class="dropench-head">或有任一條下面勾選的附魔，稀有度至少：</div>
    <div class="inv-subs">${[1, 2, 3, 4].map(t => `<button class="btn-chip ${c.tier === t ? 'active' : ''}" ${act(`setDropEnchCfg({tier:${t}})`)}>${ENCHANT_TIER_NAME[t]}</button>`).join('')}</div>
    ${ENCHANT_POOL_CATS.map(([, name, fams]) => `<div class="dropench-head">${name}</div><div class="inv-subs">${(fams || rest).map(f =>
      `<button class="btn-chip ${c.fams.includes(f) ? 'active' : ''}" ${act(`toggleDropEnchFam('${f}')`)}>${c.fams.includes(f) ? '✓ ' : ''}${shopEsc(ENCHANT_FAMILY_NAME[f])}</button>`).join('')}</div>`).join('')}
    <button class="btn-small ghost" ${act('setDropEnchCfg({fams:null,tier:1,two:true,wear:true})')}>恢復這個職業的預設</button>
    <div class="empty-hint">鎖定的裝備一律留下。背包最多放 ${DROP_ENCH_CAP} 件，滿了會把最差的變回普通裝備；鎖定、精煉過、插過卡、自己附魔過的不會動。</div>
  </div>`;
}
