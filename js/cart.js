/* 手推車（使用者 2026-12-24）：跟主城租借服務員租，跟在角色後面；「手推車改裝」換外觀。
   只是外觀：手推車攻擊、露天商店等技能沒租也照常能用。
   存檔欄位：state.cart（租了沒）、state.cartStyle（選的款式）。圖集：scripts/gen_cart.py */
const CART_RENT_COST = 800;   // 官方卡普拉手推車租金
/* 款式與開放等級照 rAthena clif_parse_ChangeCart；10 是超級初學者的手推車 */
const CART_STYLES = [
  { id: 1, name: '基本手推車', lv: 1 }, { id: 2, name: '木製手推車', lv: 41 }, { id: 3, name: '花車', lv: 66 },
  { id: 4, name: '熊貓手推車', lv: 81 }, { id: 5, name: '圓頂篷車', lv: 91 }, { id: 6, name: '條紋帳篷車', lv: 101 },
  { id: 7, name: '旅行篷車', lv: 111 }, { id: 8, name: '布棚攤車', lv: 121 }, { id: 9, name: '金翼篷車', lv: 131 },
];
const CART_NOVICE_STYLE = { id: 10, name: '初學者手推車', lv: 1 };
function cartStyleList(who) { return jobLineHas(who.jobId, 'supernovice') ? [CART_NOVICE_STYLE, ...CART_STYLES] : CART_STYLES; }
function cartStyleOpen(who, s) {
  const base = cartStyleList(who)[0];
  return s.id === base.id || (((who.learnedSkills || {}).mc_changecart || 0) > 0 && (who.baseLevel || 1) >= s.lv);
}
/* 現在該畫哪一款；0＝沒有手推車（沒租、沒學手推車使用、轉到別的職業） */
function cartStyleOf(who) {
  if (!who || !who.cart || !vendJob(who.jobId) || !((who.learnedSkills || {}).mc_pushcart > 0)) return 0;
  const list = cartStyleList(who), s = list.find(x => x.id === who.cartStyle);
  return s && cartStyleOpen(who, s) ? s.id : list[0].id;
}
function cartRentReason() {
  if (!vendJob(state.jobId)) return '手推車只租給商人系、超級初學者。';
  if (!((state.learnedSkills || {}).mc_pushcart > 0)) return '要先學會手推車使用才能租手推車。';
  if (state.cart) return '你已經租了手推車。';
  if ((state.gold || 0) < CART_RENT_COST) return `租金 ${CART_RENT_COST.toLocaleString()}z，錢不夠。`;
  return null;
}
function rentCart() {
  const why = cartRentReason();
  if (why) return why;
  state.gold -= CART_RENT_COST;
  state.cart = true;
  logMsg(`🛒 租了一台手推車（${CART_RENT_COST.toLocaleString()}z）。`);
  saveGame();
  return null;
}
function returnCart() {
  if (!state.cart) return;
  state.cart = false;
  logMsg('🛒 把手推車還給職員了。');
  saveGame();
}
function setCartStyle(id) {
  const s = cartStyleList(state).find(x => x.id === id);
  if (!s) return '沒有這款手推車。';
  if (!cartStyleOf(state)) return '要先租一台手推車。';
  if (!cartStyleOpen(state, s)) return (state.learnedSkills || {}).mc_changecart > 0 ? `基本等級 ${s.lv} 才能換這款。` : '要先學會手推車改裝。';
  state.cartStyle = id;
  saveGame();
  return null;
}

/* ---- 畫面 ---- */
const CART_IMG_DIR = 'images/cart/';
const CART_BACK = { x: 38, y: 36 };   // 離主人多遠（官方圖的原尺寸 px）
const CART_FRAME_MS = 100;
const CART_FACE = { S: [0, 1], SE: [.75, .7], E: [1, 0], NE: [.75, -.7], N: [0, -1] };
/* 圖集第幾列：官方順序 南、西南、西、西北、北、東北、東、東南 */
function cartRow(face) {
  return { S: 0, N: 4, SE: face.right ? 7 : 1, E: face.right ? 6 : 2, NE: face.right ? 5 : 3 }[face.dir] || 0;
}
/* 把手推車掛在紙娃娃旁邊（同一個父層，縮放跟著主人）。canvas：主人的紙娃娃；lift：主人腳底離父層底邊幾 px */
function cartAttach(canvas, style, face, walking, now, lift) {
  if (!canvas || !canvas.parentElement) return;
  let el = canvas._cart;
  const d = style && canvas.height && canvas.style.display !== 'none' ? CART_ANIM[style] : null;
  if (!d) { if (el) { el.remove(); canvas._cart = null; } return; }
  const row = cartRow(face), col = walking ? Math.floor(now / CART_FRAME_MS) % d.n : 0;
  const k = (parseFloat(canvas.style.height) || canvas.height) / canvas.height;
  const key = [style, row, col, k.toFixed(3)].join();
  if (el && el.isConnected && el._k === key) return;
  if (!el || !el.isConnected) {
    el = canvas._cart = document.createElement('div');
    el.className = 'bf-cart';
    canvas.parentElement.insertBefore(el, canvas);
  }
  el._k = key;
  const [fx, fy] = CART_FACE[face.dir] || CART_FACE.S, w = d.w * k, h = d.h * k;
  const dx = -fx * (face.right ? 1 : -1) * CART_BACK.x * k, dy = -fy * CART_BACK.y * k;   // 主人面向的反方向
  el.style.width = w.toFixed(1) + 'px';
  el.style.height = h.toFixed(1) + 'px';
  el.style.left = `calc(50% + ${(dx - d.ax * k).toFixed(1)}px)`;
  el.style.bottom = ((lift || 0) - dy - (d.h - d.ay) * k).toFixed(1) + 'px';
  el.style.zIndex = fy < 0 ? 1 : -1;   // 主人朝上走，車在前面
  el.style.background = `url(${CART_IMG_DIR}${style}.png?v=${d.v}) ${(-col * w).toFixed(1)}px ${(-row * h).toFixed(1)}px / ${(d.n * w).toFixed(1)}px ${(8 * h).toFixed(1)}px no-repeat`;
}
/* 選款式的格子：租借服務員、裝備欄的手推車視窗共用 */
function cartPickHtml() {
  const cur = cartStyleOf(state);
  return `<div class="cart-picks">${cartStyleList(state).map(s => {
    const d = CART_ANIM[s.id], open = cartStyleOpen(state, s);
    return `<button type="button" class="cart-pick${s.id === cur ? ' on' : ''}" ${open ? '' : 'disabled'} onclick="cartPickUi(${s.id})">
      <i style="width:${d.w}px;height:${d.h}px;background:url(${CART_IMG_DIR}${s.id}.png?v=${d.v}) 0 ${-7 * d.h}px"></i>
      <b>${s.name}</b><span>${s.id === cur ? '使用中' : open ? '可以換' : `基本等級 ${s.lv}`}</span></button>`;
  }).join('')}</div>`;
}
function cartRefresh() {
  renderAll();
  const m = document.getElementById('cart-modal');
  if (m) { if (cartStyleOf(state)) m.querySelector('.cart-body').innerHTML = cartPickHtml(); else closeCartModal(); }
  else openTownNpc('peco');
}
function cartPickUi(id) { showToast(setCartStyle(id) || '手推車換好外觀了！'); cartRefresh(); }
function cartRentUi() { showToast(rentCart() || '租到手推車了！'); cartRefresh(); }
async function cartReturnUi() {
  if (!await uiConfirm('歸還手推車？要再用得回主城租借服務員那裡重新租。')) return;
  returnCart();
  cartRefresh();
}
/* 租借服務員的手推車部分（js/ui.js pecoNpcPanelHtml） */
function cartRentHtml() {
  const why = cartRentReason();
  return cartStyleOf(state)
    ? `<div class="town-npc-say">手推車還好推嗎？想換個樣子的話挑一款吧。</div>${cartPickHtml()}
       <button class="btn-small ghost" onclick="cartReturnUi()">🛒 歸還手推車</button>`
    : `<div class="town-npc-say">${why ? shopEsc(why) : `租一台手推車嗎？${CART_RENT_COST.toLocaleString()}z，用到你自己還為止。`}</div>
       <button class="btn-small" ${why ? 'disabled' : ''} onclick="cartRentUi()">🛒 租借手推車（${CART_RENT_COST.toLocaleString()}z）</button>`;
}
function openCartModal() {
  closeCartModal();
  const m = document.createElement('div');
  m.id = 'cart-modal';
  m.className = 'modal-overlay';
  m.onclick = e => { if (e.target === m) closeCartModal(); };
  m.innerHTML = `<div class="modal-box"><h3 class="modal-title">🛒 手推車外觀</h3><div class="cart-body">${cartPickHtml()}</div>
    <div class="modal-confirm"><button class="btn-small ghost" onclick="cartReturnUi()">歸還手推車</button><button class="btn-small active" onclick="closeCartModal()">關閉</button></div></div>`;
  document.body.appendChild(m);
}
function closeCartModal() { const m = document.getElementById('cart-modal'); if (m) m.remove(); }
