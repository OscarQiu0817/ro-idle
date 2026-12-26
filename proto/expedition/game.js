/* 遠征：畫面與操作（邏輯在 core.js、場景在 scene.js）。
   操作：點地面走過去、按住拖曳＝搖桿、WASD／方向鍵；1～3 選強化；Tab 明細；Esc 暫停。 */
'use strict';
const D = window.EXP_DATA, C = window.ExpCore, S = window.ExpScene, M = window.ExpMeta;
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d');
const FONT = '"Microsoft JhengHei","PingFang TC",sans-serif';
let W = 0, H = 0, Z = 1;
function resize() { W = cv.width = innerWidth; H = cv.height = innerHeight; Z = Math.max(0.8, Math.min(1.6, H / 700)); }
addEventListener('resize', resize); resize();
let R = null, auto = false, speed = 1, gearLv = 0, paused = false, diff = null, overShown = false;
try { auto = localStorage.getItem('ro_exped_auto') === '1'; } catch (e) { /* 用預設 */ }
const img = S.img, ready = S.ready, cnName = n => String(n).replace(/\s+[A-Za-z].*$/, '');
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const jobSprite = id => D.jobs[id].sprite || D.jobs.novice.sprite;
const mobSrc = m => `../../images/mob_anim/${m.imgId}.png`;
function drawSprite(g, src, anim, act, t, x, y, flip, s, alpha, dur, add) {
  const im = img(src); if (!ready(im)) return false;
  const a = anim.actions[act] || anim.actions.idle || anim.actions.walk || Object.values(anim.actions)[0]; if (!a) return false;
  // 攻擊、受擊依動作時間壓縮成一輪播完（原圖幀速常比出手間隔慢，會只播到一半就重來）
  let f = dur && act !== 'die' ? Math.floor(t / dur * a.frames) : Math.floor(t / (a.delay || 100));
  f = act === 'die' || act === 'hit' || act === 'attack' ? Math.min(f, a.frames - 1) : f % a.frames;
  const idx = a.start + f, [cw, ch] = anim.cell;
  g.save(); if (alpha != null) g.globalAlpha = alpha; g.translate(x, y); if (flip) g.scale(-1, 1);
  const put = () => g.drawImage(im, (idx % anim.cols) * cw, Math.floor(idx / anim.cols) * ch, cw, ch, -anim.anchor[0] * s, -anim.anchor[1] * s, cw * s, ch * s);
  put(); if (add > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, add); put(); }
  g.restore(); return true;
}
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${Math.max(0, a)})`; }

/* ---------- 選職業、天賦 ---------- */
const ARCH = { runeknight: '近戰', royalguard: '近戰・坦', guillotinecross: '近戰', sura: '近戰', shadowchaser: '近戰', warlock: '法系', sorcerer: '法系', ranger: '遠程・陷阱', minstrel: '遠程・歌曲', wanderer: '遠程・歌曲', mechanic: '近戰・範圍', geneticist: '召喚・範圍', archbishop: '輔助・治療', supernovice_e: '萬能' };
function metaBar() { const m = M.data, max = m.lv >= M.MAX_LV; return `<div class="mlv">遠征等級 <b>${m.lv}</b>　可用天賦點 <b>${M.points()}</b><div class="bar"><i style="width:${max ? 100 : 100 * m.exp / M.need(m.lv)}%"></i><span>${max ? '已滿級' : `${m.exp}／${M.need(m.lv)}`}</span></div></div>`; }
function toMenu() { R = null; ExpFx.clear(); $('game').hidden = true; for (const v of document.querySelectorAll('.veil')) v.classList.remove('show'); showSelect(); }
function showSelect() {
  const box = $('select'), m = M.data; if (!M.unlocked(M.DIFFS.find(d => d.id === m.diff) || M.DIFFS[0])) m.diff = 'easy';
  box.innerHTML = `<div class="top"><h2>遠征</h2>${metaBar()}<div class="row"><button id="mTal">天賦${M.points() ? `（${M.points()}）` : ''}</button><button id="mGo" class="main">出發</button></div></div>
    <div class="row">${M.DIFFS.map(d => `<button data-d="${d.id}" class="${d.id === m.diff ? 'on' : ''}" ${M.unlocked(d) ? '' : 'disabled title="先通關上一個難度"'}>${d.name}${m.clears[d.id] ? ' ✓' : ''}</button>`).join('')}</div><div class="grid"></div>
    <p class="dim">從初心者開始，約 20 秒一轉；每打倒一隻首領升一階，12 分鐘後迎戰最終首領。<br>點地面走路、按住拖曳當搖桿、也可用 WASD。撿經驗升級，撿金幣開寶箱。紀錄只存在這台裝置的瀏覽器。</p>
    <details class="dim"><summary>測試用選項</summary>裝備：${[[0, '空裝'], [.15, '中等'], [.3, '頂裝']].map(([v, n]) => `<label><input type="radio" name="gear" value="${v}"${v === gearLv ? ' checked' : ''}>${n}</label>`).join(' ')}</details>`;
  const grid = box.querySelector('.grid');
  for (const id of Object.keys(D.paths)) {
    const el = document.createElement('div'), b = m.best[id + ':' + m.diff], c = document.createElement('canvas'), sp = jobSprite(id); el.className = 'job' + (id === m.job ? ' on' : ''); c.width = 90; c.height = 104; el.appendChild(c);
    el.insertAdjacentHTML('beforeend', `<b>${D.jobs[id].name}</b><small>${ARCH[id] || ''}</small><small>${b ? (b.win ? `通關 ${mmss(b.sec)}` : `最佳：首領 ${b.boss}／5`) : '　'}</small>`);
    el.onclick = () => { m.job = id; M.save(); grid.querySelectorAll('.job').forEach(x => x.classList.toggle('on', x === el)); }; el.ondblclick = () => start(id); grid.appendChild(el);
    const im = img(sp.sheet), paint = () => drawSprite(c.getContext('2d'), sp.sheet, sp.anim, 'idle', 0, 45, 96, false, 1); if (ready(im)) paint(); else im.addEventListener('load', paint);
  }
  box.querySelectorAll('[data-d]').forEach(b => { b.onclick = () => { m.diff = b.dataset.d; M.save(); showSelect(); }; });
  box.querySelectorAll('input[name=gear]').forEach(r => { r.onchange = () => { gearLv = Number(r.value); }; });
  $('mGo').onclick = () => start(m.job); $('mTal').onclick = showTalents; box.classList.add('show');
}
function showTalents() {
  const box = $('select');
  box.innerHTML = `<div class="top"><h2>天賦</h2>${metaBar()}<div class="row"><button id="tReset">全部重置</button><button id="tBack" class="main">返回</button></div></div><div class="tree">${Object.entries(M.TREE).map(([b, t]) => `<section><h3 style="color:${t.color}">${t.name}　${M.spent(b)}</h3>${Object.entries(t.list).map(([k, [n, max, , f]]) => { const l = M.data.talents[k] || 0; return `<button class="tal${l ? ' on' : ''}" data-b="${b}" data-k="${k}" ${M.canAdd(b, k) ? '' : 'disabled'}><span>${n}<small>${f(Math.max(1, l))}</small></span><em>${l}／${max}</em></button>`; }).join('')}</section>`).join('')}</div><p class="dim">每場遠征不論輸贏都會得到遠征經驗，升一級給 1 點天賦。</p>`;
  box.querySelectorAll('.tal').forEach(b => { b.onclick = () => { M.add(b.dataset.b, b.dataset.k); showTalents(); }; });
  $('tReset').onclick = () => { M.reset(); showTalents(); }; $('tBack').onclick = showSelect;
}
function start(pathId) {
  ExpFx.clear(); clearTimeout(pickTimer); for (const v of document.querySelectorAll('.veil')) v.classList.remove('show');
  diff = M.DIFFS.find(d => d.id === M.data.diff) || M.DIFFS[1]; M.data.job = pathId; M.save();
  R = C.create(D, { path: pathId, auto, gear: gearLv ? C.sampleGear(gearLv) : undefined, meta: M.bonus(), diff });
  lastPick = null; paused = false; overShown = false; for (const k in maxCd) delete maxCd[k]; $('game').hidden = false; faceJob = null; hud();
}

/* ---------- 輸入 ---------- */
const keys = {};
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); keys[k] = true; if (!R) return;
  if (k === 'tab') { e.preventDefault(); $('bInfo').click(); }
  if (k === 'escape' && !R.pending && !R.over) setPause(!paused);
  if (R.pending && /^[123]$/.test(k)) pick(Number(k) - 1);
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden && R && !R.over && !R.pending && !auto) setPause(true); });
let touch = null, mark = null; const cam = { x: 0, y: 0, z: 1 };
cv.addEventListener('pointerdown', e => { touch = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, drag: false }; });
addEventListener('pointermove', e => { if (!touch) return; touch.x = e.clientX; touch.y = e.clientY; if (Math.hypot(touch.x - touch.x0, touch.y - touch.y0) > 16) touch.drag = true; });
addEventListener('pointercancel', () => { touch = null; });
addEventListener('pointerup', () => { if (touch && !touch.drag && R && !R.over && !paused) goTo(cam.x + touch.x / Z, cam.y + touch.y / Z); touch = null; });
/* 點到走不進去的地方就改去旁邊最近能站的點 */
function goTo(x, y) { for (let r = 0; r < 260; r += 12) for (let i = 0; i < (r ? 12 : 1); i++) { const X = x + Math.cos(i * .5236) * r, Y = y + Math.sin(i * .5236) * r; if (C.walkable(R, X, Y)) { R.p.goal = { x: X, y: Y }; R.p.stuck = 0; mark = { x: X, y: Y, t: 0 }; return; } } }
function setPause(v) { if (!R) return; paused = v; $('pause').classList.toggle('show', v); }

/* ---------- 三選一 ---------- */
let lastPick = null, pickTimer = null;
const TITLE = { first: () => `轉職成 ${D.jobs[R.job].name}！選一招`, job: () => `首領獎勵（${D.jobs[R.job].name}）`, chest: () => '寶箱！選一張卡片', level: () => `升到 Lv ${R.lv}！` };
function armAuto() { clearTimeout(pickTimer); const at = R; if (auto && R && R.pending) pickTimer = setTimeout(() => { if (R === at && R.pending && !paused) pick(C.autoChoice(R)); }, 1600 / speed); }
function showPick() {
  const pd = R.pending; if (lastPick === pd) return; lastPick = pd;
  $('pickTitle').textContent = (TITLE[pd.kind] || (() => '選一個'))(); $('pickHint').textContent = auto ? '自動模式：稍後自動選擇' : '點卡片，或按 1～3'; const row = $('pickRow'); row.innerHTML = '';
  pd.opts.forEach((o, i) => {
    const t = C.describe(R, o), el = document.createElement('div'), fresh = t.fresh != null ? t.fresh : o.kind === 'skill' ? !R.skills[o.id] : o.kind === 'aug' && !R.augs[o.id]; el.className = `card r${t.r || 0} k-${o.kind}`;
    el.innerHTML = `<div class="key">${i + 1}</div>${fresh ? '<div class="new">新！</div>' : ''}<div class="pic">${t.icon ? `<img src="${t.icon}" alt="">` : cnName(t.title).replace(/[★「]/g, '').slice(0, 1)}</div><h3>${cnName(t.title)}</h3><div class="lv">${t.sub || ''}</div><p>${t.desc || ''}</p>`;
    el.onclick = () => pick(i); row.appendChild(el);
  });
  $('pick').classList.add('show'); armAuto();
}
function pick(i) { clearTimeout(pickTimer); if (!R || !R.pending || !R.pending.opts[i]) return; C.choose(R, i); $('pick').classList.remove('show'); }

/* ---------- 掉落、箭頭等小圖 ---------- */
function gem(g, c1, c2, s) { g.beginPath(); g.moveTo(0, -s * 1.35); g.lineTo(s * .85, 0); g.lineTo(0, s * 1.35); g.lineTo(-s * .85, 0); g.closePath(); g.fillStyle = c1; g.fill(); g.beginPath(); g.moveTo(0, -s * 1.35); g.lineTo(-s * .85, 0); g.lineTo(0, 0); g.closePath(); g.fillStyle = c2; g.fill(); g.strokeStyle = 'rgba(0,0,20,.75)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -s * 1.35); g.lineTo(s * .85, 0); g.lineTo(0, s * 1.35); g.lineTo(-s * .85, 0); g.closePath(); g.stroke(); }
const STAT_COLOR = { str: '#ff6b6b', agi: '#7dff8a', vit: '#ffb347', int: '#7fb2ff', dex: '#ffe27a', luk: '#e7a0ff' };
function drawDrop(g) {
  // 噴出來：前 260 毫秒從怪身上拋到地上
  const k = Math.min(1, g.t / 260), x = g.x0 != null && k < 1 ? g.x0 + (g.x - g.x0) * k : g.x, y = (g.y0 != null && k < 1 ? g.y0 + (g.y - g.y0) * k - Math.sin(k * 3.14) * 26 : g.y), bob = Math.sin((g.t + g.x * 9) / 220) * 2;
  if (g.kind === 'box') { S.prop(ctx, 'steelbox', x, y + bob, .55); return; }
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x, y, 6, 2.4, 0, 0, 6.283); ctx.fill(); ctx.save(); ctx.translate(x, y - 9 + bob);
  if (g.kind === 'exp') { const b = g.v >= 8 ? 2 : g.v >= 3 ? 1 : 0; gem(ctx, ['#3f9bff', '#38d07a', '#ff5a6e'][b], ['#bfe2ff', '#c4ffd8', '#ffd0d4'][b], [5, 6.5, 8.5][b]); }
  else if (g.kind === 'gold') { const w = Math.abs(Math.cos(g.t / 260 + g.x)) * .75 + .25, s = g.v >= 4 ? 7.5 : 5.5; ctx.scale(w, 1); ctx.beginPath(); ctx.arc(0, 0, s, 0, 6.283); ctx.fillStyle = '#f0b428'; ctx.fill(); ctx.strokeStyle = '#6a4208'; ctx.lineWidth = 1.4; ctx.stroke(); ctx.beginPath(); ctx.arc(-1, -1, s * .55, 0, 6.283); ctx.fillStyle = '#ffe48a'; ctx.fill(); }
  else if (g.kind === 'potion') { const im = img('../../images/items/501.png'); if (ready(im)) ctx.drawImage(im, -12, -14, 24, 24); }
  else if (g.kind === 'magnet') { ctx.lineWidth = 6; ctx.strokeStyle = '#d83030'; ctx.beginPath(); ctx.arc(0, -2, 8, 0, 3.1416, true); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(-8, 5); ctx.moveTo(8, -2); ctx.lineTo(8, 5); ctx.stroke(); ctx.strokeStyle = '#f0f0f0'; ctx.beginPath(); ctx.moveTo(-8, 5); ctx.lineTo(-8, 9); ctx.moveTo(8, 5); ctx.lineTo(8, 9); ctx.stroke(); }
  else gem(ctx, STAT_COLOR[g.stat] || '#fff', '#fff', 8);
  ctx.restore();
}
/* 畫面外的東西在邊緣標箭頭 */
function pointer(x, y, color, label) {
  const px = (x - cam.x) * Z, py = (y - cam.y) * Z, m = 46; if (px > 0 && px < W && py > 30 && py < H) return;
  const X = Math.max(m, Math.min(W - m, px)), Y = Math.max(150, Math.min(H - 130, py)), a = Math.atan2(py - Y, px - X); ctx.save(); ctx.translate(X, Y); ctx.fillStyle = color; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-6, -11); ctx.lineTo(-6, 11); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore(); label3(label, 0, 28, 13, color); ctx.restore();
}
function label3(s, x, y, size, c, lw) { ctx.font = `bold ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = lw || 3; ctx.strokeStyle = '#000'; ctx.strokeText(s, x, y); ctx.fillStyle = c; ctx.fillText(s, x, y); }

/* ---------- 畫面 ---------- */
function disc(x, y, r, fill, stroke, lw) { ctx.beginPath(); ctx.ellipse(x, y, r, r * .8, 0, 0, 6.283); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); } }
function draw() {
  const p = R.p, A = R.arena, VW = W / Z, VH = H / Z, sc = S.get(A), d = C.derived(R), sh = R.shake * .7;
  const cl = (v, max, view) => max < view ? (max - view) / 2 : Math.max(0, Math.min(max - view, v));
  cam.x = cl(p.x - VW / 2, A.w, VW) + (Math.random() - .5) * sh; cam.y = cl(p.y - 30 - VH / 2, A.h, VH) + (Math.random() - .5) * sh; cam.z = Z;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0c0e14'; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(Z, 0, 0, Z, -cam.x * Z, -cam.y * Z);
  if (sc) { const sx = Math.max(0, cam.x), sy = Math.max(0, cam.y), sw = Math.min(A.w - sx, VW + 2), hh = Math.min(A.h - sy, VH + 2); ctx.drawImage(sc.ground, sx, sy, sw, hh, sx, sy, sw, hh); }
  // 地面：持續傷害、陷阱、首領重擊預警
  for (const f of R.fields) disc(f.x, f.y, f.r, hexA(f.color, .13 + .06 * Math.sin(f.t / 120)), hexA(f.color, .5));
  for (const t of R.traps) { ctx.save(); ctx.translate(t.x, t.y); ctx.scale(1, .7); ctx.rotate(.785); ctx.fillStyle = hexA(t.color, .85); ctx.fillRect(-7, -7, 14, 14); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.strokeRect(-7, -7, 14, 14); ctx.restore(); }
  for (const s of R.slams) { disc(s.x, s.y, s.r, s.done ? 'rgba(255,80,40,.5)' : `rgba(255,0,0,${.12 + .22 * s.t / 1000})`, 'rgba(255,70,60,.8)'); if (!s.done) disc(s.x, s.y, s.r * Math.min(1, s.t / 1000), 'rgba(255,40,30,.22)'); }
  if (R.song) { ctx.setLineDash([6, 8]); disc(p.x, p.y, 140 * d.areaMul, null, 'rgba(255,210,250,.45)'); ctx.setLineDash([]); }
  if (mark) { mark.t += frameDt; const k = mark.t / 450; if (k >= 1) mark = null; else disc(mark.x, mark.y, 16 * (1 - k) + 3, null, `rgba(160,255,170,${1 - k})`, 2.5); }
  for (const g of R.drops) if (!g.pull) drawDrop(g);
  // 前後排序：場景物件、怪、主角、寶箱
  const list = []; if (sc) S.sorted(sc, cam.x, cam.y, cam.x + VW, cam.y + VH, list);
  for (const m of R.mobs) if (m.x > cam.x - 120 && m.x < cam.x + VW + 120 && m.y > cam.y - 40 && m.y < cam.y + VH + 160) list.push({ y: m.y, mob: m });
  for (const u of R.summons) list.push({ y: u.y, sum: u }); if (R.chest) list.push({ y: R.chest.y, chest: R.chest }); list.push({ y: p.y, me: true }); list.sort((a, b) => a.y - b.y);
  for (const o of list) { if (o.mob) drawMob(o.mob, p); else if (o.me) drawMe(p); else if (o.sum) drawSummon(o.sum); else if (o.chest) drawChest(o.chest); else S.drawOne(ctx, o, p); }
  for (const g of R.drops) if (g.pull) drawDrop(g);
  if (R.augs.orbit) { const n = R.augs.orbit + 1, rr = 85 * d.areaMul; for (let i = 0; i < n; i++) { const a = (R.orbitA || 0) + i * 6.283 / n; ctx.save(); ctx.translate(p.x + Math.cos(a) * rr, p.y - 20 + Math.sin(a) * rr); ctx.rotate(a + 1.57); ctx.fillStyle = '#e8f4ff'; ctx.fillRect(-2, -12, 4, 24); ctx.fillStyle = '#c9a24a'; ctx.fillRect(-5, 8, 10, 3); ctx.restore(); } }
  for (const o of R.orbs) ExpFx.drawOrb(ctx, o, R.t);
  for (const f of R.fx) { if (f.seen) continue; f.seen = true; if (f.kind === 'skill' || f.kind === 'skillhit') ExpFx.play(f.id, f, f.kind === 'skillhit'); else if (f.kind === 'levelup') ExpFx.str('angel', f.x, f.y, .6, p); else if (f.kind === 'jobup') ExpFx.str('joblvup', f.x, f.y, .7, p); }
  ExpFx.draw(ctx, frameDt, cam);
  drawFx(p); drawShots();
  for (const n of R.nums) {   // 傷害數字：跳起再落下
    const k = n.t / 700, size = Math.min(30, 12 + Math.log10(Math.max(10, n.v)) * 3.6) * (n.crit ? 1.35 : 1) * (k < .15 ? 1.5 - k * 3.3 : 1); ctx.globalAlpha = Math.max(0, Math.min(1, (1 - k) * 2)); ctx.font = `bold ${Math.round(size)}px Arial`; ctx.textAlign = 'center';
    const y = n.y - Math.sin(Math.min(1, k * 1.3) * 2.2) * 34, s = n.v || 'MISS'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(s, n.x, y); ctx.fillStyle = n.color; ctx.fillText(s, n.x, y);
  }
  ctx.globalAlpha = 1;
  if (R.shout) { const s = R.shout, k = Math.min(1, s.t / 110); ctx.globalAlpha = Math.min(1, (1100 - s.t) / 250); label3(s.s + (s.evo ? ' ★' : ' !!'), p.x, p.y - 104, Math.round((s.evo ? 23 : 20) * (1.35 - .35 * k)), s.evo ? '#ffd24a' : s.c, 5); ctx.globalAlpha = 1; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (sc) S.light(ctx, sc, W, H, R.t, cam, Z);
  if (!R.pending && (p.hurtT > 0 || p.hp < d.maxHp * .28)) { const a = Math.max(p.hurtT > 0 ? p.hurtT / 220 * .35 : 0, p.hp < d.maxHp * .28 ? .2 + .12 * Math.sin(performance.now() / 160) : 0), g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .4, W / 2, H / 2, Math.hypot(W, H) / 2); g.addColorStop(0, 'rgba(200,0,0,0)'); g.addColorStop(1, `rgba(200,0,0,${a * 1.6})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  if (R.chest) pointer(R.chest.x, R.chest.y - 20, '#ffd76a', '寶箱');
  const b = R.boss, small = W < 760, top = small ? 168 : 108;
  if (b && !b.dead) { pointer(b.x, b.y - 30, '#ff6b5a', '首領'); const bw = Math.min(460, W - 40); ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(W / 2 - bw / 2 - 2, top, bw + 4, 16); ctx.fillStyle = '#d02a20'; ctx.fillRect(W / 2 - bw / 2, top + 2, bw * Math.max(0, b.hp) / b.maxHp, 12); ctx.strokeStyle = '#8a7440'; ctx.lineWidth = 1; ctx.strokeRect(W / 2 - bw / 2 - 2, top, bw + 4, 16); label3(b.def.name, W / 2, top + 13, 13, '#fff'); }
  const bn = R.banners[R.banners.length - 1]; if (bn) { ctx.globalAlpha = Math.min(1, (1800 - bn.t) / 400, bn.t / 120 + .2); label3(bn.s, W / 2, H * .3, small ? 24 : 34, bn.c, 6); ctx.globalAlpha = 1; }
  if (touch && touch.drag) { const a = Math.atan2(touch.y - touch.y0, touch.x - touch.x0), q = Math.min(38, Math.hypot(touch.x - touch.x0, touch.y - touch.y0)); ctx.beginPath(); ctx.arc(touch.x0, touch.y0, 44, 0, 6.283); ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 3; ctx.stroke(); ctx.beginPath(); ctx.arc(touch.x0 + Math.cos(a) * q, touch.y0 + Math.sin(a) * q, 18, 0, 6.283); ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fill(); }
}
function shadow(x, y, r, a) { ctx.beginPath(); ctx.ellipse(x, y, r, r * .36, 0, 0, 6.283); ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fill(); }
function drawMe(p) {
  const sp = jobSprite(R.job); shadow(p.x, p.y, 18, .4);
  drawSprite(ctx, sp.sheet, sp.anim, p.act, p.actT, p.x, p.y, p.face > 0, 1, p.inv > 0 && Math.floor(p.inv / 100) % 2 ? .5 : 1, p.act === 'attack' ? (p.atkDur || 450) : 0, p.hurtT > 0 ? p.hurtT / 400 : 0);
  if (p.cast) { ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(p.x - 27, p.y - 96, 54, 7); ctx.fillStyle = '#6fe08a'; ctx.fillRect(p.x - 26, p.y - 95, 52 * Math.min(1, p.cast.t / p.cast.dur), 5); }
}
/* 召喚物用官方的怪物圖：獵鷹（進階二轉後換成狙擊之王那隻）、氣泡蟲、花園術照技能等級換五種植物；生命體還沒有圖，暫用植物 */
const PLANTS = ['1589', '1579', '1575', '1555', '1590'];
function drawSummon(u) {
  const fly = u.src === 'ht_blitzbeat', id = fly ? (R.tier >= 3 ? 'falcon2' : 'falcon') : u.src === 'am_spheremine' ? '1142' : u.src === 'am_cannibalize' ? PLANTS[Math.min(5, R.skills[u.src] || 1) - 1] : null, a = id && D.minions[id];
  shadow(u.x, u.y, fly ? 11 : 14, fly ? .25 : .35);
  if (!a) S.prop(ctx, 'plantr', u.x, u.y, 1.5, u.right);
  else if (fly) { const hit = u.act === 'attack' && u.cd > 420; drawSprite(ctx, `../../images/mob_anim/${id}.png`, a, hit ? 'attack' : 'idle', u.t, u.x, u.y - (hit ? 30 : u.act === 'attack' ? 52 : 74) + Math.sin(u.t / 260) * 3, u.right, .8, 1, 0); }
  else { const hit = u.act === 'attack' && u.cd > 200; drawSprite(ctx, `../../images/mob_anim/${id}.png`, a, hit ? 'attack' : u.act === 'walk' ? 'walk' : 'idle', hit ? 700 - u.cd : u.t, u.x, u.y, u.right, .9, 1, hit ? 500 : 0); }
}
function drawChest(c) {
  const price = C.chestPrice(R), ok = R.gold >= price, r = 34 + Math.sin(c.t / 200) * 4; disc(c.x, c.y, r, ok ? 'rgba(255,215,90,.25)' : 'rgba(180,180,200,.12)', ok ? 'rgba(255,225,120,.85)' : 'rgba(200,200,210,.4)');
  S.prop(ctx, 'chest', c.x, c.y + 6, .9, false, ok ? 1 : .8); label3(`${price} 金幣`, c.x, c.y + 24, 13, ok ? '#ffe27a' : '#c0b8b0');
}
function drawMob(m, p) {
  const alpha = m.dead ? Math.max(0, 1 - m.deadT / 900) : 1, s = m.boss ? 1.45 : m.elite ? 1.3 : 1; shadow(m.x, m.y, m.boss ? 38 : 14 * s, .34 * alpha);
  if (m.elite && !m.dead) disc(m.x, m.y, 24, 'rgba(255,190,40,.18)', '#ffcc33');
  if (!drawSprite(ctx, mobSrc(m.def), m.def.anim, m.frozen ? 'hit' : m.act, m.frozen ? 0 : m.actT, m.x, m.y, m.x < p.x, s, alpha, m.act === 'hit' ? 350 : m.act === 'attack' ? 500 : 0, m.dead ? 0 : m.flash / 160)) { ctx.fillStyle = `rgba(60,40,60,${.6 * alpha})`; ctx.beginPath(); ctx.arc(m.x, m.y - 14, 13, 0, 6.283); ctx.fill(); }
  if (m.dead) return;
  if (m.frozen) { ctx.fillStyle = 'rgba(150,210,255,.45)'; ctx.fillRect(m.x - 16, m.y - 44, 32, 44); }
  if (m.burn > 0) { ctx.fillStyle = 'rgba(255,120,40,.7)'; ctx.fillRect(m.x - 3, m.y - 50 - Math.random() * 6, 6, 6); }
  if (m.venom > 0) { ctx.fillStyle = 'rgba(120,230,90,.8)'; ctx.fillRect(m.x + 5, m.y - 46 - Math.random() * 6, 5, 5); }
  if (m.hp < m.maxHp && !m.boss) { ctx.fillStyle = '#200'; ctx.fillRect(m.x - 17, m.y + 4, 34, 5); ctx.fillStyle = m.elite ? '#ffb030' : '#e33'; ctx.fillRect(m.x - 16, m.y + 5, 32 * Math.max(0, m.hp) / m.maxHp, 3); }
}
function drawFx(p) {
  for (const f of R.fx) {
    const k = f.t / 320; if (k > 1 && f.kind !== 'text') continue;
    if (f.kind === 'arc') { ctx.save(); ctx.translate(f.x, f.y + 6); ctx.scale(1, .8); const h = f.arc >= 360 ? 3.1416 : f.arc / 2 * .01745, g = ctx.createRadialGradient(0, 0, f.r * .35, 0, 0, f.r); g.addColorStop(0, 'rgba(255,245,210,0)'); g.addColorStop(1, `rgba(255,245,210,${.55 * Math.max(0, 1 - k * 1.5)})`); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, f.r, f.a0 - h, f.a0 + h * Math.min(1, k * 3 - .1 > 0 ? k * 4 - 1 : -1 + k * 8)); ctx.closePath(); ctx.fill(); ctx.restore(); }
    else if (f.kind === 'boom' || f.kind === 'blast') disc(f.x, f.y, f.r * (.5 + .5 * k), hexA(f.c || '#ff8c28', .3 * (1 - k)), hexA(f.c || '#ff8c28', .75 * (1 - k)), 3);
    else if (f.kind === 'beam') { ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k); ctx.lineCap = 'round'; ctx.strokeStyle = hexA(f.c, .22); ctx.lineWidth = f.w; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke(); ctx.strokeStyle = hexA(f.c === '#ffffff' ? '#e8f0ff' : f.c, .9); ctx.lineWidth = 2; ctx.stroke(); ctx.restore(); }
    else if (f.kind === 'ring') disc(f.x, f.y, f.r * (.3 + k * .7), null, hexA(f.c, 1 - k), 3);
    else if (f.kind === 'slash') { ctx.strokeStyle = hexA(f.c, 1 - k); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(f.x - 18, f.y - 18); ctx.lineTo(f.x + 18, f.y + 18); ctx.moveTo(f.x + 18, f.y - 18); ctx.lineTo(f.x - 18, f.y + 18); ctx.stroke(); }
    else if (f.kind === 'bolt') { ctx.strokeStyle = `rgba(190,170,255,${Math.max(0, 1 - f.t / 250)})`; ctx.lineWidth = 4; ctx.beginPath(); let y = f.y - 400, x = f.x; ctx.moveTo(x, y); while (y < f.y - 20) { y += 40; x = f.x + (Math.random() - .5) * 30; ctx.lineTo(x, y); } ctx.stroke(); }
    else if (f.kind === 'chain') { ctx.strokeStyle = `rgba(190,227,255,${1 - k})`; ctx.lineWidth = 3; ctx.beginPath(); f.pts.forEach(([x, y], i) => { if (i) { const [px, py] = f.pts[i - 1]; ctx.lineTo((px + x) / 2 + (Math.random() - .5) * 20, (py + y) / 2 - 25 + (Math.random() - .5) * 20); } ctx.lineTo(x, y - 25); }); ctx.stroke(); }
    else if (f.kind === 'text') { ctx.globalAlpha = Math.max(0, 1 - f.t / 900); label3(cnName(f.s), f.x, f.y - f.t / 25, f.big ? 26 : 16, f.c, 4); ctx.globalAlpha = 1; }
  }
}
function drawShots() {
  for (const s of R.shots) {
    if (s.spin) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.t / 40); ctx.fillStyle = s.color || '#e8f4ff'; ctx.fillRect(-11, -3, 22, 6); ctx.fillRect(-3, -11, 6, 22); ctx.restore(); continue; }
    if (s.mine && (s.homing || (s.size || 4) > 5)) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const r = (s.size || 6) * 2.4, g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r), c = s.color || '#ffe08a'; g.addColorStop(0, '#ffffff'); g.addColorStop(.3, hexA(c, .9)); g.addColorStop(1, hexA(c, 0)); ctx.fillStyle = g; ctx.fillRect(s.x - r, s.y - r, r * 2, r * 2); ctx.restore(); continue; }
    const v = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / v, uy = s.vy / v; ctx.lineCap = 'round'; ctx.strokeStyle = s.mine ? hexA(s.color || '#ffe08a', .35) : 'rgba(255,90,60,.4)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(s.x - ux * 34, s.y - uy * 34); ctx.lineTo(s.x, s.y); ctx.stroke();   // 箭：拖尾＋箭身
    ctx.strokeStyle = s.mine ? '#f4e6c0' : '#ffb090'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(s.x - ux * 15, s.y - uy * 15); ctx.lineTo(s.x + ux * 5, s.y + uy * 5); ctx.stroke();
  }
}

/* ---------- 介面 ---------- */
const maxCd = {}; let faceJob = null;
const setHtml = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
function hud() {
  const p = R.p, d = C.derived(R), need = C.expNeed(R.lv), t = R.t / 1000, END = C.BOSS_AT[C.BOSS_AT.length - 1];
  $('xp').firstElementChild.style.width = 100 * R.exp / need + '%'; $('xp').lastElementChild.textContent = `Lv ${R.lv}`;
  setHtml($('hName'), D.jobs[R.job].name); const bar = $('hud').querySelector('.bar'); bar.firstElementChild.style.width = 100 * p.hp / d.maxHp + '%'; bar.lastElementChild.textContent = `${Math.ceil(p.hp)}／${d.maxHp}`; bar.classList.toggle('low', p.hp < d.maxHp * .3);
  setHtml($('hAug'), Object.entries(R.augs).map(([k, l]) => `<span>${C.AUGS[k].name} ${l}</span>`).join(''));
  if (faceJob !== R.job) { const sp = jobSprite(R.job); if (ready(img(sp.sheet))) { const g = $('face').getContext('2d'); g.clearRect(0, 0, 54, 54); drawSprite(g, sp.sheet, sp.anim, 'idle', 0, 27, 104, false, 1.25); faceJob = R.job; } }
  $('clock').textContent = mmss(t);
  const B = D.bosses[R.bossIdx], left = B ? C.BOSS_AT[R.bossIdx] - t : 0; setHtml($('track'), `<i style="width:${Math.min(100, 100 * Math.floor(t) / END)}%"></i>${C.BOSS_AT.map((s, i) => `<u class="${i < R.bossIdx ? 'ok' : ''}" style="left:${100 * s / END}%"></u>`).join('')}`);
  $('next').textContent = R.boss ? '首領戰！' : R.travelT > 0 ? '準備前往下一張地圖…' : B ? `${B.name}　${mmss(Math.max(0, Math.ceil(left)))}` : ''; $('next').classList.toggle('soon', !!R.boss || left < 15);
  setHtml($('res'), `<span>金幣 <b>${Math.floor(R.gold)}</b></span><span>擊殺 <b>${R.kills}</b></span>`);
  setHtml($('cards'), Array.from({ length: C.CARD_SLOTS }, (_, i) => { const k = Object.keys(R.cards)[i]; if (!k) return '<div class="slot none"></div>'; const c = C.CARDS[k], l = R.cards[k]; return `<div class="slot" title="${c.name}卡片：${c.t(l)}"><img src="../../images/cards/${c.id}.jpg" alt=""><em>${l}</em></div>`; }).join(''));
  const ids = Object.keys(R.skills).sort((a, b) => C.ACTIVE_FORMS.has(D.skills[b].form) - C.ACTIVE_FORMS.has(D.skills[a].form));
  setHtml($('skills'), ids.map(id => { const s = D.skills[id], evo = R.evo && R.evo[id], md = ((R.mods && R.mods[id]) || []).map(k => C.MODS[s.style][k][0]).join('・'); return `<div class="slot${evo ? ' evo' : ''}${C.ACTIVE_FORMS.has(s.form) ? '' : ' pas'}" data-id="${id}" title="${evo ? C.EVO[id][1] : cnName(s.name)}${md ? '（' + md + '）' : ''}">${s.icon ? `<img src="${s.icon}" alt="">` : ''}<i></i><em>${R.skills[id]}</em></div>`; }).join(''));
  for (const el of $('skills').children) { const id = el.dataset.id, c = R.cds[id] || 0; if (c <= 0) maxCd[id] = 0; else maxCd[id] = Math.max(maxCd[id] || 0, c); el.querySelector('i').style.setProperty('--c', (maxCd[id] ? 360 * c / maxCd[id] : 0) + 'deg'); }
  if (!$('info').hidden) setHtml($('info'), `<b>${C.stage(R).name}</b>（${diff.name}）<p>力${R.stats.str} 敏${R.stats.agi} 體${R.stats.vit} 智${R.stats.int} 靈${R.stats.dex} 幸${R.stats.luk}</p><p>物攻 ${Math.round(d.atk)}　魔攻 ${Math.round(d.matk)}</p><p>暴擊 ${Math.round(d.crit * 100)}%　每秒普攻 ${(1000 / d.interval).toFixed(1)}</p>${Object.entries(R.augs).map(([k, l]) => `<p><b>${C.AUGS[k].name} ${l}</b> ${C.AUGS[k].desc(l)}</p>`).join('')}${Object.keys(R.gear).length ? `<p>裝備 ${Object.keys(R.gearGot).length}／${Object.keys(R.gear).length}</p>` : ''}<p>每秒 ${fps} 幀・場上 ${R.mobs.filter(m => !m.dead).length} 隻</p>`);
  // 小地圖
  const mc = $('mini'), g = mc.getContext('2d'), sc = S.get(R.arena), kx = mc.width / R.arena.w, ky = mc.height / R.arena.h; g.clearRect(0, 0, 160, 120); if (sc) g.drawImage(sc.mini, 0, 0, 160, 120);
  const dot = (o, c, r) => { g.beginPath(); g.arc(o.x * kx, o.y * ky, r, 0, 6.283); g.fillStyle = c; g.fill(); }; g.strokeStyle = 'rgba(255,255,255,.5)'; g.strokeRect(cam.x * kx, cam.y * ky, W / Z * kx, H / Z * ky);
  for (const m of R.mobs) if (!m.dead && !m.boss) dot(m, m.elite ? '#ffc030' : '#ff5040', m.elite ? 2.4 : 1.4); if (R.chest) { g.fillStyle = '#ffe27a'; g.fillRect(R.chest.x * kx - 3, R.chest.y * ky - 3, 6, 6); } if (R.boss) dot(R.boss, '#ff20a0', 4); dot(p, '#fff', 3.4); dot(p, '#3fa0ff', 2.2);
}
const EXTRA = { basic: '普攻', thorns: '蟻后反擊', meteor: '黑暗之王隕石', orbit: '守護劍環', autospell: '自動念咒' };
function gameOver() {
  overShown = true; clearTimeout(pickTimer); $('pick').classList.remove('show');
  const g = M.settle(R, diff), m = M.data, tot = Object.values(R.log.dmg).reduce((a, b) => a + b, 0) || 1, top = Object.entries(R.log.dmg).sort((a, b) => b[1] - a[1]).slice(0, 6), max = top.length ? top[0][1] : 1;
  const name = k => EXTRA[k] || (D.skills[k] ? cnName(D.skills[k].name) : C.AUGS[k] ? C.AUGS[k].name : k), full = m.lv >= M.MAX_LV, pct = full ? 100 : 100 * m.exp / M.need(m.lv);
  $('over').innerHTML = `<h2 style="color:${R.win ? '#8fffa0' : '#ffb090'}">${R.win ? '遠征成功！' : '遠征結束'}</h2><div class="ropanel box"><div class="kv"><div><b>${mmss(R.t / 1000)}</b><span>時間${g.better ? '・新紀錄' : ''}</span></div><div><b>${R.bossIdx}／5</b><span>首領</span></div><div><b>${R.kills}</b><span>擊殺</span></div><div><b>Lv ${R.lv}</b><span>${D.jobs[R.job].name}</span></div></div>
    ${top.map(([k, v]) => `<div class="dmg"><span>${name(k)}</span><i style="width:${100 * v / max}%"></i><b>${Math.round(100 * v / tot)}%</b></div>`).join('')}
    <div class="gain">遠征經驗 <b class="good">+${g.got}</b>　遠征等級 ${m.lv}${g.up ? `　<b class="good">升了 ${g.up} 級，得到 ${g.up} 點天賦！</b>` : ''}${g.open ? `　<b class="good">解鎖難度：${g.open.name}</b>` : ''}<div class="bar"><i style="width:${g.up ? 0 : 100 * g.from.exp / M.need(g.from.lv)}%"></i><span>${full ? '已滿級' : `${m.exp}／${M.need(m.lv)}`}</span></div></div></div>
    <div class="row"><button class="main" id="oAgain">再來一場</button><button id="oTal">天賦${M.points() ? `（${M.points()}）` : ''}</button><button id="oMenu">換職業</button></div>`;
  const id = R.pathId; $('oAgain').onclick = () => start(id); $('oMenu').onclick = toMenu; $('oTal').onclick = () => { toMenu(); showTalents(); };
  setTimeout(() => { $('over').classList.add('show'); setTimeout(() => { const i = $('over').querySelector('.gain .bar i'); if (i) i.style.width = pct + '%'; }, 60); }, R.win ? 1200 : 700);
}

/* ---------- 主迴圈 ---------- */
let frameDt = 16, last = performance.now(), hudT = 0, fps = 60, fpsAcc = 0, fpsN = 0;
const MIN_FRAME_MS = 1000 / 60 - 1;   // 高更新率螢幕最多每秒 60 幀，省處理器
function frame(now) {
  requestAnimationFrame(frame); if (now - last < MIN_FRAME_MS) return;
  const dt0 = Math.min(50, now - last); last = now; fpsAcc += dt0; fpsN++; if (fpsAcc >= 500) { fps = Math.round(1000 * fpsN / fpsAcc); fpsAcc = fpsN = 0; }
  if (!R) return; const idle = paused || (R.pending && !R.over); frameDt = idle ? 0 : dt0 * speed;
  if (!paused) {
    let mx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), my = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0); if (touch && touch.drag) { mx = touch.x - touch.x0; my = touch.y - touch.y0; }
    R.input.x = mx; R.input.y = my; R.auto = auto; for (let i = 0; i < speed && !R.over; i++) C.step(R, dt0, { w: W / Z }); if (R.over) C.age(R, dt0);
    ExpSfx.on(R.ev); if (R.pending && !R.over) showPick();
  }
  draw(); hudT += dt0; if (hudT > 100) { hudT = 0; hud(); } if (R.over && !overShown) gameOver();
}
const paintAuto = () => $('bAuto').classList.toggle('on', auto), paintSound = () => { $('bSound').textContent = ExpSfx.vol ? `音量 ${ExpSfx.vol > .6 ? '大' : ExpSfx.vol > .3 ? '中' : '小'}` : '靜音'; };
$('bAuto').onclick = () => { auto = !auto; try { localStorage.setItem('ro_exped_auto', auto ? '1' : '0'); } catch (e) { /* 只有這次 */ } paintAuto(); armAuto(); };
$('bSpeed').onclick = e => { speed = speed >= 4 ? 1 : speed * 2; e.target.textContent = `×${speed}`; }; $('bSound').onclick = () => { ExpSfx.cycle(); paintSound(); };
$('bInfo').onclick = () => { $('info').hidden = !$('info').hidden; }; $('bPause').onclick = () => { if (R && !R.pending && !R.over) setPause(true); };
$('pause').onclick = e => { const a = e.target.dataset.a; if (a === 'resume') setPause(false); if (a === 'retry') start(R.pathId); if (a === 'quit') toMenu(); };
for (const b of document.querySelectorAll('#ctl button')) b.addEventListener('click', () => b.blur());
window.EXP_DEBUG = () => R;
paintAuto(); paintSound(); showSelect(); requestAnimationFrame(frame);
