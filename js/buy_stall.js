/* 收購攤（使用者 2026-12-28）：擺攤列出想收的道具、單價、數量，別人身上有就能直接賣給他。規劃：docs/BUYING_STALL_PLAN.md
   市集視窗與攤位共用在 js/market.js；伺服器是聊天伺服器的 src/market.ts（buy_orders）。
   開攤先押全部的錢；收到的道具到「我的攤位」領；每帳號可以同時有一個賣攤、一個收購攤。
   收得到的只有背包裡疊在一起的（沒有個體編號）：裝備自然只收 +0、未插卡、未附魔。 */
const BUY_STALL_ITEMS = 5;
Object.assign(market, { side: 'sell', findBuy: false, buyDraft: null, orders: [], buyStall: null, found: [] });
Object.assign(MARKET_ERRORS, { NO_SAMPLE: '背包裡沒有樣品：想收的道具，身上要先有 1 個。' });

function marketSide(side) { market.side = side; market.msg = ''; renderMarket(); }
function marketFindSide(buy) { market.findBuy = buy; marketBrowse(); }

/* ---- 開收購攤 ---- */
function buyDraft() {
  if (!market.buyDraft || market.buyDraft.slot !== String(currentSlot)) market.buyDraft = { slot: String(currentSlot), title: '', spot: 0, items: [] };
  const d = market.buyDraft;
  d.items = d.items.filter(x => (state.inventory || []).some(r => r.item === x.item));   // 樣品不見了就拿掉
  return d;
}
/* 可以當樣品的：背包裡每種一格（精煉過的也算），不能交易的、已經選的不列 */
function buySampleRows() {
  const picked = new Set(buyDraft().items.map(x => x.item)), seen = new Set();
  return (state.inventory || []).filter(r => {
    if (!ITEMS[r.item] || seen.has(r.item) || picked.has(r.item) || marketLockedIds().has(r.item)) return false;   // 商城物品要付手續費，收購攤不收
    seen.add(r.item);
    return true;
  });
}
function buyPick(item) {
  const d = buyDraft();
  if (d.items.length >= BUY_STALL_ITEMS) { market.msg = `一次最多收 ${BUY_STALL_ITEMS} 種。`; renderMarket(); return; }
  market.msg = '';
  d.items.push({ item, qty: 1, price: 0 });
  renderMarket();
}
function buyUnpick(i) { buyDraft().items.splice(i, 1); renderMarket(); }
function buySpotPick(n) { buyDraft().spot = n; renderMarket(); }
function buySet(i, k, v) {
  const x = buyDraft().items[i];
  if (x) x[k] = Math.floor(Number(v) || 0);
  const el = document.getElementById('buy-total');
  if (el) el.innerHTML = buyTotalHtml();
}
function buyTotal() { return buyDraft().items.reduce((a, x) => a + Math.max(0, x.price) * Math.max(0, x.qty), 0); }
function buyTotalHtml() {
  const t = buyTotal(), gold = state.gold || 0;
  return `要先押 <span class="market-price">${t.toLocaleString()} z</span>（手上 ${Math.floor(gold).toLocaleString()} z${t > gold ? '，<b class="yield-warn">不夠</b>' : ''}）`;
}
async function buyOpenSubmit() {
  const d = buyDraft(), bad = t => { market.msg = t; renderMarket(); };
  const title = d.title.trim(), total = buyTotal();
  if (!title) return bad('請幫攤位取個名稱。');
  if ([...title].length > STALL_TITLE_MAX) return bad(`攤位名稱最多 ${STALL_TITLE_MAX} 個字。`);
  if (!d.spot) return bad('請選一個攤位號碼。');
  if (!d.items.length) return bad('還沒選要收的道具。');
  for (const x of d.items) {
    const name = marketItemLabel(x.item, null, 1);
    if (!(x.qty >= 1 && x.qty <= 1e7)) return bad(`「${name}」的數量要在 1～10,000,000。`);
    if (!(x.price >= 1)) return bad(`「${name}」還沒填單價。`);
    if (x.price * x.qty > MARKET_MAX_PRICE) return bad(`「${name}」的總價太高了。`);
  }
  if (total > (state.gold || 0)) return bad(`鋅幣不夠，要先押 ${total.toLocaleString()}。`);
  const lines = d.items.map(x => `${marketItemLabel(x.item, null, 1)}：${x.price.toLocaleString()} z × ${x.qty.toLocaleString()}`).join('\n');
  if (!await uiConfirm(`在 ${d.spot} 號開收購攤「${title}」？\n${lines}\n先押 ${total.toLocaleString()} 鋅幣，最多擺 3 天，沒用完的會退回。`)) return;
  const look = typeof paperdollLookOf === 'function' ? paperdollLookOf(state) : null;
  const r = await marketAct('/market/buystall/open', { spot: d.spot, title, look, items: d.items.map(x => ({ item: x.item, qty: x.qty, price: x.price })) }, '收購攤開好了！可以繼續打怪或離線，攤位會留著。');
  await hubStallFetch();
  if (r) { market.buyDraft = null; hubStallState.page = Math.floor((d.spot - 1) / HUB_STALL_SPOTS.length); marketMine(); } else renderMarket();
}
async function buyStallClose() {
  if (!await uiConfirm('收掉收購攤？沒用完的押金會退回，收到的道具放進這個角色的背包。')) return;
  const r = await marketAct('/market/buystall/close', {}, marketCollectText);
  if (r) { hubStallFetch(); marketMine(); }
}
/* 領取、收攤後的訊息（js/market.js 也用） */
function marketCollectText(d) {
  const got = [d.gold ? `領到 ${d.gold.toLocaleString()} 鋅幣` : '', d.cash ? `領到 💎 ${d.cash.toLocaleString()}` : '', d.cashWait ? `💎 ${d.cashWait.toLocaleString()} 超過這週上限，留到之後領` : '', d.received ? `拿到 ${d.received} 種收購的道具` : '', d.returned ? `退回 ${d.returned} 種沒賣完的道具` : ''].filter(Boolean);
  return got.length ? got.join('、') + '。' : '沒有可以領的。';
}

/* ---- 賣給收購攤 ---- */
/* 這個道具為什麼不能賣（null＝可以賣）；同名不同編號的要講清楚，不然玩家以為壞掉 */
function buyFillBlock(o) {
  if (!state) return '進入角色後才能賣';
  if (isItemLocked(o.item)) return '你鎖定了這個道具';
  if (getItemQty(o.item) > 0) return null;
  const inv = state.inventory || [], name = ITEMS[o.item].name;
  if (inv.some(r => r.item === o.item)) return '你的這件精煉、插卡或附魔過，不能賣';
  if (inv.some(r => r.item !== o.item && ITEMS[r.item] && ITEMS[r.item].name === name)) return '你的是同名的另一種道具';
  return '身上沒有';
}
async function buyFill(id) {
  const o = market.found.concat(market.stall ? market.stall.orders || [] : []).find(x => x.id === id);
  if (!o) return;
  const el = document.getElementById('buy-qty-' + id), max = Math.min(o.left, getItemQty(o.item));
  const qty = Math.floor(Number(el && el.value) || 0);
  if (qty < 1 || qty > max) { market.msg = `數量要在 1～${max.toLocaleString()}。`; renderMarket(); return; }
  const get = Math.floor(o.price * qty * (1 - MARKET_FEE));
  if (!await uiConfirm(`把 ${marketItemLabel(o.item, null, 1)} ×${qty.toLocaleString()} 賣給「${o.buyerName}」？\n單價 ${o.price.toLocaleString()} z，扣 ${MARKET_FEE * 100}% 手續費，實拿 ${get.toLocaleString()} 鋅幣。`)) return;
  const r = await marketAct('/market/buystall/fill', { id, qty, price: o.price }, d => `賣出了，拿到 ${d.gold.toLocaleString()} 鋅幣。`);
  if (!r) return;
  o.left -= qty;
  [market.found, market.stall ? market.stall.orders || [] : []].forEach(a => { const i = a.findIndex(x => x.id === id); if (i >= 0 && a[i].left <= 0) a.splice(i, 1); });
  renderMarket();
}

/* ---- 畫面 ---- */
const buyIcon = id => `<img src="${itemImgSrc(id)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${placeholderImgSrc('item')}'">`;
const buyGearNote = id => ITEMS[id] && ['weapon', 'armor', 'costume', 'shadow'].includes(ITEMS[id].type) ? '<span>只收 +0、未插卡、未附魔</span>' : '';
function buyOrderRowHtml(o, showBuyer) {
  if (!ITEMS[o.item]) return '';
  const why = buyFillBlock(o), max = why ? 0 : Math.min(o.left, getItemQty(o.item));
  return `<div class="stall-row">${buyIcon(o.item)}
      <div class="stall-main"><div>${marketInfoBtn(o.item)}${shopEsc(marketItemLabel(o.item, null, 1))}</div>
        <div class="stall-sub"><span class="market-price">收 ${o.price.toLocaleString()} z</span><span>還要 ${o.left.toLocaleString()}</span>${buyGearNote(o.item)}
          ${showBuyer ? `<button type="button" class="market-link" onclick="openStall(${o.stallId})">🛒 ${shopEsc(o.buyerName)}</button>` : ''}
          <span>${why ? shopEsc(why) : `你有 ${getItemQty(o.item).toLocaleString()}`}</span></div></div>
      ${why ? '' : `<input id="buy-qty-${o.id}" class="ab-select stall-num" type="number" min="1" max="${max}" value="${max}" aria-label="數量">
      <button class="btn-small" ${market.busy ? 'disabled' : ''} onclick="buyFill(${o.id})">賣出</button>`}</div>`;
}
/* 攤位號碼的格子（賣攤、收購攤共用） */
function stallSpotsHtml(cur, pick) {
  const taken = new Set(hubStallState.stalls.map(s => s.spot));
  return `<div class="stall-spots">${Array.from({ length: hubStallState.spots }, (_, i) => i + 1).map(n =>
    `<button type="button" class="${cur === n ? 'on' : ''}" ${taken.has(n) ? 'disabled' : ''} onclick="${pick}(${n})">${n}</button>`).join('')}</div>`;
}
function buySampleGridHtml() {
  const q = market.sellQ.trim().toLowerCase();
  const rows = buySampleRows().filter(r => (market.sellCat === 'all' || invCategoryOf(r.item) === market.sellCat) && (!q || marketItemLabel(r.item, null, 1).toLowerCase().includes(q)));
  return rows.map(r => `<button type="button" class="att-cell market-cell" onclick="buyPick('${r.item}')">${buyIcon(r.item)}
      <div class="att-name">${shopEsc(marketItemLabel(r.item, null, 1))}</div></button>`).join('') || '<div class="empty-hint">沒有符合的道具。</div>';
}
function buySampleGridUpdate() {
  const el = document.getElementById('buy-sample-grid');
  if (el) el.innerHTML = buySampleGridHtml();
}
function buyOpenFormHtml() {
  const d = buyDraft(), rows = buySampleRows();
  if (hubStallState.stalls.some(s => s.spot === d.spot)) d.spot = 0;
  const cats = [{ key: 'all', icon: '', name: '全部' }].concat(INV_CATEGORIES);
  return `<input class="ab-select market-sell-q" maxlength="${STALL_TITLE_MAX}" placeholder="攤位名稱（顯示在招牌上）" value="${shopEsc(d.title)}" oninput="buyDraft().title=this.value">
    <div class="stall-head">攤位號碼 ${d.spot ? `<span class="market-price">${d.spot} 號</span>` : ''}</div>
    ${stallSpotsHtml(d.spot, 'buySpotPick')}
    <div class="stall-head">想收的道具 ${d.items.length}/${BUY_STALL_ITEMS}</div>
    ${d.items.map((x, i) => `<div class="stall-row">${buyIcon(x.item)}
      <div class="stall-main"><div>${marketInfoBtn(x.item)}${shopEsc(marketItemLabel(x.item, null, 1))}</div>
        <div class="stall-sub"><label>單價 <input class="ab-select stall-num wide" type="number" min="1" value="${x.price || ''}" oninput="buySet(${i},'price',this.value)"></label>
          <label>收 <input class="ab-select stall-num" type="number" min="1" value="${x.qty || ''}" oninput="buySet(${i},'qty',this.value)"> 個</label>${buyGearNote(x.item)}</div></div>
      <button class="btn-small ghost" onclick="buyUnpick(${i})">拿掉</button></div>`).join('') || '<div class="empty-hint">從下面的背包點選樣品，想收的道具身上要先有 1 個（不會被拿走）。</div>'}
    <div id="buy-total" class="stall-head">${buyTotalHtml()}</div>
    <button class="btn btn-primary stall-open-btn" ${market.busy || !d.items.length ? 'disabled' : ''} onclick="buyOpenSubmit()">開收購攤</button>
    <div class="stall-head">背包（選樣品）</div>
    <div class="cloud-btns market-cats">${cats.map(c => {
      const n = c.key === 'all' ? rows.length : rows.filter(r => invCategoryOf(r.item) === c.key).length;
      return n || c.key === 'all' ? `<button class="btn-small ${market.sellCat === c.key ? '' : 'ghost'}" onclick="market.sellCat='${c.key}';renderMarket()">${c.icon} ${c.name} ${n}</button>` : '';
    }).join('')}</div>
    <input class="ab-select market-sell-q" placeholder="搜尋背包裡的道具" value="${shopEsc(market.sellQ)}" oninput="market.sellQ=this.value;buySampleGridUpdate()">
    <div id="buy-sample-grid" class="market-sell-grid">${buySampleGridHtml()}</div>
    <div class="empty-hint">不可交易的商城物品不會列出。別人賣給你時由對方付 ${MARKET_FEE * 100}% 手續費。</div>`;
}
/* 「我的攤位」的收購那一區 */
function buyMineHtml() {
  const now = gameNow(), dis = market.busy ? 'disabled' : '';
  const live = market.orders.filter(o => o.status === 'open' && o.expiresAt > now), rest = market.orders.filter(o => !live.includes(o) && o.got > o.claimed);
  const row = o => `<div class="stall-row">${ITEMS[o.item] ? buyIcon(o.item) : ''}
      <div class="stall-main"><div>${marketInfoBtn(o.item)}${shopEsc(marketItemLabel(o.item, null, 1))}</div>
        <div class="stall-sub"><span class="market-price">收 ${o.price.toLocaleString()} z</span><span>收到 ${o.got.toLocaleString()}／${o.want.toLocaleString()}</span>${o.got > o.claimed ? `<b class="market-price">待領 ${(o.got - o.claimed).toLocaleString()}</b>` : ''}</div></div></div>`;
  let html = rest.length ? `<div class="stall-head">已經收滿或到期，等你領取</div>${rest.map(row).join('')}` : '';
  if (live.length) {
    const all = market.buyStall, hold = live.reduce((a, o) => a + o.left * o.price, 0);
    const h = Math.max(1, Math.ceil((live[0].expiresAt - now) / 3600000));
    html += `<div class="stall-head">🛒 ${all ? `${all.spot} 號・${shopEsc(all.title)}` : '我的收購攤'}　<span class="market-seller">還會擺 ${h >= 24 ? `${Math.floor(h / 24)} 天 ${h % 24} 小時` : `${h} 小時`}・押金剩 ${hold.toLocaleString()} z</span></div>
      ${live.map(row).join('')}
      <button class="btn-small stall-open-btn" ${dis} onclick="buyStallClose()">收攤（退回剩下的押金）</button>`;
  } else if (market.orders.some(o => o.status === 'open')) html += '<div class="empty-hint">收購攤到期了，按上面的「領取」拿回押金和道具，就能再開。</div>';
  else if (!state) html += '<div class="empty-hint">進入角色後才能擺攤。</div>';
  else if (canVend()) html += buyOpenFormHtml();
  else html += '<div class="empty-hint">想跟其他玩家收購道具，需要一個商人系職業或超級初學者的角色，並學會「露天商店」（手推車使用 3 級後可學）。</div>';
  return html;
}
