/* 遠征原型：畫面與操作（邏輯在 core.js）。
   操作：WASD／方向鍵移動（按了就暫停自動移動 1.5 秒）；Q 喝藥水；1～3 選強化；「自動」＝自動走位＋自動選強化。 */
'use strict';
const D = window.EXP_DATA, C = window.ExpCore;
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let W = 0, H = 0;
function resize() { W = cv.width = innerWidth; H = cv.height = innerHeight; }
addEventListener('resize', resize); resize();
let R = null, auto = true, speed = 1, gearLv = 0;   // gearLv：測試用全套裝備強幾成

/* ---------- 圖 ---------- */
const imgCache = {};
function img(src) { if (!imgCache[src]) { const i = new Image(); i.src = src; imgCache[src] = i; } return imgCache[src]; }
const mobSrc = m => `../../images/mob_anim/${m.imgId}.png`;
function drawSprite(src, anim, act, t, x, y, flip, scale, alpha, dur) {
  const im = img(src);
  if (!im.complete || !im.naturalWidth) return false;
  const a = anim.actions[act] || anim.actions.idle || anim.actions.walk || Object.values(anim.actions)[0];
  if (!a) return false;
  const once = act === 'die' || act === 'hit' || act === 'attack';
  // 攻擊、受擊依動作時間壓縮成一輪播完（原圖幀速常比出手間隔慢，會只播到一半就重來）
  let f = dur && act !== 'die' ? Math.floor(t / dur * a.frames) : Math.floor(t / (a.delay || 100));
  f = once ? Math.min(f, a.frames - 1) : f % a.frames;
  const idx = a.start + f;
  const [cw, ch] = anim.cell;
  const s = scale || 1;
  ctx.save();
  if (alpha != null) ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(im, (idx % anim.cols) * cw, Math.floor(idx / anim.cols) * ch, cw, ch, -anim.anchor[0] * s, -anim.anchor[1] * s, cw * s, ch * s);
  ctx.restore();
  return true;
}
function jobSprite(jobId) { return D.jobs[jobId].sprite || D.jobs.novice.sprite; }

/* ---------- 選職業 ---------- */
const ARCH = {
  runeknight: '近戰', royalguard: '近戰坦', guillotinecross: '近戰', sura: '近戰', shadowchaser: '近戰',
  warlock: '法系', sorcerer: '法系', ranger: '遠程・陷阱', minstrel: '遠程・歌曲', wanderer: '遠程・歌曲',
  mechanic: '近戰・範圍', geneticist: '召喚・範圍', archbishop: '輔助・治療', supernovice_e: '萬能',
};
function showSelect() {
  const box = document.getElementById('select');
  box.innerHTML = `<h2>選一個三轉職業，從初心者開始</h2><div class="grid"></div><div class="gearpick">測試用裝備（之後改讀主線角色）：${[[0, '空裝'], [0.15, '中等裝'], [0.3, '頂裝']].map(([v, n]) => `<label><input type="radio" name="gear" value="${v}"${v === gearLv ? ' checked' : ''}>${n}</label>`).join('')}</div><p class="hint">初心者 → 一轉（Lv5 首領）→ 二轉（Lv15）→ 進階二轉（Lv25）→ 三轉（Lv35）→ 最終首領（Lv45）</p>`;
  const grid = box.querySelector('.grid');
  box.querySelectorAll('input[name=gear]').forEach(r => { r.onchange = () => { gearLv = Number(r.value); }; });
  for (const [id, p] of Object.entries(D.paths)) {
    const el = document.createElement('div');
    el.className = 'job';
    const sp = jobSprite(id);
    const c = document.createElement('canvas'); c.width = 90; c.height = 110;
    el.appendChild(c);
    el.insertAdjacentHTML('beforeend', `<b>${D.jobs[id].name}</b><small>${ARCH[id] || ''}</small><small class="chain">${p.steps.filter((s, i, a) => a.indexOf(s) === i).map(s => D.jobs[s].name).join('→')}</small>`);
    el.onclick = () => start(id);
    grid.appendChild(el);
    const im = img(sp.sheet);
    const paint = () => { const g = c.getContext('2d'); const a = sp.anim.actions.idle || Object.values(sp.anim.actions)[0]; const [cw, ch] = sp.anim.cell; g.drawImage(im, (a.start % sp.anim.cols) * cw, Math.floor(a.start / sp.anim.cols) * ch, cw, ch, 45 - sp.anim.anchor[0], 100 - sp.anim.anchor[1], cw, ch); };
    if (im.complete) paint(); else im.onload = paint;
  }
  box.classList.add('show');
}
function start(pathId) {
  ExpFx.clear();
  document.getElementById('select').classList.remove('show');
  document.getElementById('over').classList.remove('show');
  R = C.create(D, { path: pathId, auto, gear: gearLv ? C.sampleGear(gearLv) : undefined });
  lastPick = null;
}

/* ---------- 輸入 ---------- */
const keys = {};
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); keys[k] = true;
  if (!R) return;
  if (R.pending && /^[123]$/.test(k)) pick(Number(k) - 1);
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
// 觸控搖桿：按住畫面拖曳
let touch = null;
cv.addEventListener('pointerdown', e => { touch = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => { if (touch) { touch.x = e.clientX; touch.y = e.clientY; } });
addEventListener('pointerup', () => { touch = null; });

/* ---------- 三選一 ---------- */
let lastPick = null, pickTimer = null;
function showPick() {
  const pd = R.pending;
  if (lastPick === pd) return;
  lastPick = pd;
  const box = document.getElementById('pick');
  box.querySelectorAll('.card').forEach(c => c.remove());
  const title = pd.kind === 'job' ? `首領獎勵（${D.jobs[R.job].name}）` : `升級！Lv ${R.lv}`;
  document.getElementById('pickTitle').textContent = title + (auto ? '（自動：2 秒後選）' : '');
  pd.opts.forEach((o, i) => {
    const t = C.describe(R, o);
    const el = document.createElement('div');
    el.className = 'card r' + (t.r || 0) + ' k-' + o.kind;
    el.innerHTML = `${t.icon ? `<img src="${t.icon}">` : ''}<h3>${i + 1}. ${t.title}</h3><div class="lv">${t.sub}</div><p>${t.desc || ''}</p>`;
    el.onclick = () => pick(i);
    box.appendChild(el);
  });
  box.classList.add('show');
  clearTimeout(pickTimer);
  if (auto) pickTimer = setTimeout(() => pick(C.autoChoice(R)), 2000 / speed);
}
function pick(i) {
  clearTimeout(pickTimer);
  C.choose(R, i);
  document.getElementById('pick').classList.remove('show');
}

/* ---------- 畫面 ---------- */
function draw() {
  const p = R.p;
  const sx = (Math.random() - 0.5) * R.shake, sy = (Math.random() - 0.5) * R.shake;
  const camX = p.x - W / 2 + sx, camY = p.y - H / 2 + sy;
  const fl = img(C.stage(R).floor);
  if (fl.complete && fl.naturalWidth) {
    const tw = fl.naturalWidth, th = fl.naturalHeight;
    const ox = -((camX % tw) + tw) % tw, oy = -((camY % th) + th) % th;
    for (let x = ox; x < W; x += tw) for (let y = oy; y < H; y += th) ctx.drawImage(fl, x, y);
  } else { ctx.fillStyle = '#2b3a22'; ctx.fillRect(0, 0, W, H); }
  ctx.save();
  ctx.translate(-camX, -camY);
  // 地面持續、陷阱、紅圈
  for (const f of R.fields) {
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fillStyle = hexA(f.color, 0.18 + 0.08 * Math.sin(f.t / 120)); ctx.fill();
    ctx.strokeStyle = hexA(f.color, 0.6); ctx.lineWidth = 2; ctx.stroke();
  }
  for (const tr of R.traps) {
    ctx.save(); ctx.translate(tr.x, tr.y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = hexA(tr.color, 0.85); ctx.fillRect(-7, -7, 14, 14);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.strokeRect(-7, -7, 14, 14); ctx.restore();
  }
  for (const sl of R.slams) {
    ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.r, 0, Math.PI * 2);
    ctx.fillStyle = sl.done ? 'rgba(255,80,40,.5)' : `rgba(255,0,0,${0.12 + 0.25 * sl.t / 1000})`; ctx.fill();
    if (!sl.done) { ctx.beginPath(); ctx.arc(sl.x, sl.y, sl.r * sl.t / 1000, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,60,60,.8)'; ctx.lineWidth = 2; ctx.stroke(); }
  }
  if (R.song) { ctx.beginPath(); ctx.arc(p.x, p.y, 140 * C.derived(R).areaMul, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,210,250,.45)'; ctx.setLineDash([6, 8]); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
  // 掉落
  for (const g of R.drops) {
    const bob = Math.sin(g.t / 200) * 3;
    if (g.kind === 'box') {   // 裝備箱：金色箱子＋光圈
      ctx.beginPath(); ctx.arc(g.x, g.y - 8, 16 + Math.sin(g.t / 150) * 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,215,100,.25)'; ctx.fill();
      ctx.fillStyle = '#a0682a'; ctx.fillRect(g.x - 11, g.y - 18 + bob, 22, 16); ctx.fillStyle = '#ffd76a'; ctx.fillRect(g.x - 11, g.y - 13 + bob, 22, 3); ctx.fillRect(g.x - 2, g.y - 16 + bob, 4, 8);
      ctx.strokeStyle = '#3a2410'; ctx.lineWidth = 1.5; ctx.strokeRect(g.x - 11, g.y - 18 + bob, 22, 16);
    }
    else if (g.kind === 'potion') { const im = img('../../images/items/501.png'); if (im.complete && im.naturalWidth) ctx.drawImage(im, g.x - 12, g.y - 24 + bob, 24, 24); else { ctx.fillStyle = '#f44'; ctx.fillRect(g.x - 5, g.y - 14, 10, 12); } }
    else { ctx.beginPath(); ctx.arc(g.x, g.y - 10 + bob, 7, 0, Math.PI * 2); ctx.fillStyle = STAT_COLOR[g.stat]; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.font = 'bold 9px Arial'; ctx.fillStyle = '#000'; ctx.textAlign = 'center'; ctx.fillText(g.stat[0].toUpperCase(), g.x, g.y - 7 + bob); }
  }
  // 依 y 排序畫
  const list = R.mobs.slice();
  list.push({ isP: true, y: p.y });
  for (const u of R.summons) list.push({ isU: u, y: u.y });
  list.sort((a, b) => a.y - b.y);
  for (const o of list) {
    if (o.isP) {
      const sp = jobSprite(R.job);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 18, 6, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
      drawSprite(sp.sheet, sp.anim, p.act, p.actT, p.x, p.y, p.face > 0, 1, p.inv > 0 && Math.floor(p.inv / 100) % 2 ? 0.5 : 1, p.act === 'attack' ? (p.atkDur || 450) : 0);
      if (p.cast) {
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(p.x - 26, p.y + 8, 52, 6);
        ctx.fillStyle = '#7fd0ff'; ctx.fillRect(p.x - 25, p.y + 9, 50 * p.cast.t / p.cast.dur, 4);
      }
      continue;
    }
    if (o.isU) {
      const u = o.isU;
      ctx.beginPath(); ctx.arc(u.x, u.y - 14, 11, 0, Math.PI * 2); ctx.fillStyle = hexA(u.color, 0.9); ctx.fill();
      ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '10px "Microsoft JhengHei"'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(u.name.slice(0, 4), u.x, u.y + 6);
      continue;
    }
    const m = o;
    if (m.x < camX - 150 || m.x > camX + W + 150 || m.y < camY - 150 || m.y > camY + H + 200) continue;
    const alpha = m.dead ? Math.max(0, 1 - m.deadT / 900) : 1;
    const sc = m.boss ? 1.4 : m.elite ? 1.3 : 1;
    ctx.beginPath(); ctx.ellipse(m.x, m.y, m.boss ? 40 : 14, m.boss ? 12 : 5, 0, 0, Math.PI * 2); ctx.fillStyle = `rgba(0,0,0,${0.3 * alpha})`; ctx.fill();
    if (m.elite && !m.dead) { ctx.beginPath(); ctx.ellipse(m.x, m.y, 22, 8, 0, 0, Math.PI * 2); ctx.strokeStyle = '#ffcc33'; ctx.lineWidth = 2; ctx.stroke(); }
    const ok = drawSprite(mobSrc(m.def), m.def.anim, m.frozen ? 'hit' : m.act, m.frozen ? 0 : m.actT, m.x, m.y, m.x < p.x, sc, alpha, m.act === 'hit' ? 350 : m.act === 'attack' ? 500 : 0);
    if (!ok) { ctx.fillStyle = '#a44'; ctx.fillRect(m.x - 12, m.y - 30, 24, 30); }
    if (m.frozen) { ctx.fillStyle = 'rgba(150,210,255,.45)'; ctx.fillRect(m.x - 16, m.y - 44, 32, 44); }
    if (m.flash > 0 && !m.dead) { ctx.beginPath(); ctx.arc(m.x, m.y - 25, m.boss ? 50 : 18, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${m.flash / 300})`; ctx.fill(); }
    if (m.burn > 0 && !m.dead) { ctx.fillStyle = 'rgba(255,120,40,.7)'; ctx.fillRect(m.x - 3, m.y - 50 - Math.random() * 6, 6, 6); }
    if (m.venom > 0 && !m.dead) { ctx.fillStyle = 'rgba(120,230,90,.8)'; ctx.fillRect(m.x + 5, m.y - 46 - Math.random() * 6, 5, 5); }
    if (!m.dead && m.hp < m.maxHp && !m.boss) {
      ctx.fillStyle = '#300'; ctx.fillRect(m.x - 16, m.y + 4, 32, 4);
      ctx.fillStyle = '#e33'; ctx.fillRect(m.x - 16, m.y + 4, 32 * m.hp / m.maxHp, 4);
    }
  }
  // 守護劍環
  if (R.augs.orbit) {
    const n = R.augs.orbit + 1, rr = 85 * C.derived(R).areaMul;
    for (let i = 0; i < n; i++) { const a = (R.orbitA || 0) + i * Math.PI * 2 / n; const ox = p.x + Math.cos(a) * rr, oy = p.y - 20 + Math.sin(a) * rr;
      ctx.save(); ctx.translate(ox, oy); ctx.rotate(a + Math.PI / 2); ctx.fillStyle = '#e8f4ff'; ctx.fillRect(-2, -12, 4, 24); ctx.fillStyle = '#c9a24a'; ctx.fillRect(-5, 8, 10, 3); ctx.restore(); }
  }
  // 環繞球（火狩、光獵）
  for (const o of R.orbs) ExpFx.drawOrb(ctx, o, R.t);
  // 官方技能特效：新的施放事件交給 fx.js
  for (const f of R.fx) {
    if ((f.kind === 'skill' || f.kind === 'skillhit') && !f.seen) { f.seen = true; ExpFx.play(f.id, f, f.kind === 'skillhit'); }
  }
  ExpFx.draw(ctx, frameDt, { x: camX, y: camY });
  // 特效
  for (const f of R.fx) {
    if (f.kind === 'skill' || f.kind === 'skillhit') continue;
    const k = f.t / 320;
    if (f.kind === 'arc') {
      ctx.beginPath();
      if (f.arc >= 360) ctx.arc(f.x, f.y + 30, f.r, 0, Math.PI * 2);
      else { const h = f.arc / 2 * Math.PI / 180; ctx.moveTo(f.x, f.y + 30); ctx.arc(f.x, f.y + 30, f.r, f.a0 - h, f.a0 + h); ctx.closePath(); }
      ctx.fillStyle = `rgba(255,240,200,${0.22 * (1 - k * 1.4)})`; ctx.fill();
    } else if (f.kind === 'boom' || f.kind === 'blast') {
      ctx.beginPath(); ctx.arc(f.x, f.y - 10, f.r * (0.5 + 0.5 * k), 0, Math.PI * 2);
      ctx.fillStyle = hexA(f.c || '#ff8c28', 0.45 * (1 - k)); ctx.fill();
      ctx.strokeStyle = hexA(f.c || '#ff8c28', 0.8 * (1 - k)); ctx.lineWidth = 3; ctx.stroke();
    } else if (f.kind === 'beam') {   // 穿刺、衝鋒的光束
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - k); ctx.lineCap = 'round';
      ctx.strokeStyle = hexA(f.c, 0.22); ctx.lineWidth = f.w; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); ctx.stroke();
      ctx.strokeStyle = hexA(f.c === '#ffffff' ? '#e8f0ff' : f.c, 0.9); ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    } else if (f.kind === 'ring') {
      ctx.beginPath(); ctx.arc(f.x, f.y - 10, f.r * (0.3 + k), 0, Math.PI * 2); ctx.strokeStyle = hexA(f.c, 1 - k); ctx.lineWidth = 3; ctx.stroke();
    } else if (f.kind === 'slash') {
      ctx.strokeStyle = hexA(f.c, 1 - k); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(f.x - 18, f.y - 18); ctx.lineTo(f.x + 18, f.y + 18); ctx.moveTo(f.x + 18, f.y - 18); ctx.lineTo(f.x - 18, f.y + 18); ctx.stroke();
    } else if (f.kind === 'bolt') {
      ctx.strokeStyle = `rgba(190,170,255,${1 - f.t / 250})`; ctx.lineWidth = 4;
      ctx.beginPath(); let y = f.y - 400, x = f.x; ctx.moveTo(x, y);
      while (y < f.y - 20) { y += 40; x = f.x + (Math.random() - 0.5) * 30; ctx.lineTo(x, y); }
      ctx.stroke();
    } else if (f.kind === 'chain') {
      ctx.strokeStyle = `rgba(190,227,255,${1 - k})`; ctx.lineWidth = 3; ctx.beginPath();
      f.pts.forEach(([x, y], i) => { if (i) { const [px, py] = f.pts[i - 1]; ctx.lineTo((px + x) / 2 + (Math.random() - 0.5) * 20, (py + y) / 2 - 25 + (Math.random() - 0.5) * 20); } ctx.lineTo(x, y - 25); });
      ctx.stroke();
    } else if (f.kind === 'text') {
      ctx.font = `bold ${f.big ? 26 : 16}px "Microsoft JhengHei"`; ctx.textAlign = 'center';
      ctx.fillStyle = f.c; ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
      const y = f.y - f.t / 25;
      ctx.globalAlpha = Math.max(0, 1 - f.t / 900);
      const tx = cnName(f.s); ctx.strokeText(tx, f.x, y); ctx.fillText(tx, f.x, y); ctx.globalAlpha = 1;
    }
  }
  for (const s of R.shots) {
    if (s.spin) {   // 迴旋：轉動的刀／盾
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.t / 40);
      ctx.fillStyle = s.color || '#e8f4ff'; ctx.fillRect(-11, -3, 22, 6); ctx.fillRect(-3, -11, 6, 22);
      ctx.restore(); continue;
    }
    ctx.beginPath(); ctx.arc(s.x, s.y, s.size || 4, 0, Math.PI * 2);
    ctx.fillStyle = s.mine ? (s.color || '#ffe08a') : '#ff9a6a'; ctx.fill();
  }
  ctx.textAlign = 'center';
  for (const n of R.nums) {
    const size = Math.min(34, 12 + Math.log10(Math.max(10, n.v)) * 4) * (n.crit ? 1.35 : 1);
    ctx.font = `bold ${Math.round(size)}px Arial`;
    ctx.globalAlpha = Math.max(0, 1 - n.t / 700);
    const y = n.y - n.t / 12;
    const s = n.v ? n.v : 'MISS';
    ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(s, n.x, y);
    ctx.fillStyle = n.color; ctx.fillText(s, n.x, y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // 王血條
  if (R.boss && !R.boss.dead) {
    const b = R.boss, bw = Math.min(500, W - 40);
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(W / 2 - bw / 2 - 2, 46, bw + 4, 16);
    ctx.fillStyle = '#c22'; ctx.fillRect(W / 2 - bw / 2, 48, bw * b.hp / b.maxHp, 12);
    ctx.font = 'bold 13px "Microsoft JhengHei"'; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(b.def.name, W / 2, 42);
  }
  const bn = R.banners[R.banners.length - 1];
  if (bn) {
    ctx.textAlign = 'center'; ctx.font = 'bold 30px "Microsoft JhengHei"';
    ctx.globalAlpha = Math.min(1, (1800 - bn.t) / 400);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 5; ctx.strokeText(bn.s, W / 2, H * 0.28);
    ctx.fillStyle = bn.c; ctx.fillText(bn.s, W / 2, H * 0.28); ctx.globalAlpha = 1;
  }
  if (touch) { ctx.beginPath(); ctx.arc(touch.x0, touch.y0, 40, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = 3; ctx.stroke(); }
}
const STAT_COLOR = { str: '#ff6b6b', agi: '#7dff8a', vit: '#ffb347', int: '#7fb2ff', dex: '#ffe27a', luk: '#e7a0ff' };
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${Math.max(0, a)})`; }

function hud() {
  const p = R.p, d = C.derived(R);
  const need = C.expNeed(R.lv);
  const B = D.bosses[R.bossIdx];
  const t = Math.floor(R.t / 1000);
  document.getElementById('hud').innerHTML =
    `<b>${D.jobs[R.job].name}</b> Lv <b>${R.lv}</b>・${C.stage(R).name}　${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}<br>
     <div class="bar hp"><i style="width:${100 * p.hp / d.maxHp}%"></i><span>HP ${Math.ceil(p.hp)}／${d.maxHp}</span></div>
     <div class="bar exp"><i style="width:${R.boss || (B && R.lv >= B.lv) ? 100 : 100 * R.exp / need}%"></i><span>${R.boss ? '首領戰！' : B && R.lv >= B.lv ? '首領出現中' : `經驗 ${R.exp}／${need}`}</span></div>
     ${B ? `下一隻首領：${B.name}（Lv${B.lv}）` : ''}<br>
     <span class="st">力${R.stats.str} 敏${R.stats.agi} 體${R.stats.vit} 智${R.stats.int} 靈${R.stats.dex} 幸${R.stats.luk}</span>　物攻 ${Math.round(d.atk)} 魔攻 ${Math.round(d.matk)}
     ${Object.keys(R.gear).length ? `<br><span class="gear">裝備 ${Object.keys(R.gearGot).length}／${Object.keys(R.gear).length}：${Object.keys(R.gear).map(k => `<i class="${R.gearGot[k] ? 'got' : ''}">${C.SLOT_NAME[k]}</i>`).join('')}</span>` : ''}`;
  const sk = Object.entries(R.skills).map(([id, lv]) => {
    const s = D.skills[id], cd = R.cds[id] > 0;
    const nm = R.evo && R.evo[id] ? '★' + C.EVO[id][1] : cnName(s.name);
    // 流派改造顯示在名稱下方（小字）
    const md = ((R.mods && R.mods[id]) || []).map(k => C.MODS[s.style][k][0]).join('・');
    return `<div class="sk${C.ACTIVE_FORMS.has(s.form) ? ' act' : ''}${cd ? ' cd' : ''}" title="${nm}${md ? '（' + md + '）' : ''}">${s.icon ? `<img src="${s.icon}">` : '<i></i>'}<span>${nm}${md ? `<small>${md}</small>` : ''}</span><em>${lv}</em></div>`;
  }).join('');
  const ag = Object.entries(R.augs).map(([k, l]) => `<div class="ag">${C.AUGS[k].name}<em>${l}</em></div>`).join('');
  const html = `<div class="ttl">技能</div>${sk}${ag ? `<div class="ttl">強化</div><div class="ags">${ag}</div>` : ''}`;
  const el = document.getElementById('augs');
  if (el._h !== html) { el._h = html; el.innerHTML = html; }
}

// 技能名稱只留中文（資料裡是「急救術 First Aid」）
function cnName(n) { return String(n).replace(/\s+[A-Za-z].*$/, ''); }
function gameOver() {
  const el = document.getElementById('over');
  if (el.classList.contains('show')) return;
  const t = Math.floor(R.t / 1000);
  const tot = Object.values(R.log.dmg).reduce((a, b) => a + b, 0) || 1;
  const top = Object.entries(R.log.dmg).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([k, v]) => `${k === 'basic' ? '普攻' : D.skills[k] ? D.skills[k].name : (C.AUGS[k] ? C.AUGS[k].name : k)} ${Math.round(v / tot * 100)}%`).join('、');
  el.innerHTML = `<div style="font-size:26px;color:${R.win ? '#7dff8a' : '#ffd479'}">${R.win ? '遠征成功！' : '遠征結束：' + R.why}</div>
    <div>${D.jobs[R.job].name} Lv <b>${R.lv}</b>　打倒首領 <b>${R.bossIdx}</b>／${D.bosses.length}　時間 ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</div>
    <div>傷害來源：${top}</div>
    <div><button onclick="start('${R.pathId}')">同職業再來</button> <button onclick="showSelect()">換職業</button></div>`;
  el.classList.add('show');
}

/* ---------- 主迴圈 ---------- */
let frameDt = 16, last = performance.now(), hudT = 0, fps = 60, fpsAcc = 0, fpsN = 0;
// 最多每秒 60 幀：高更新率螢幕（144Hz）不用多畫，省 CPU
const MIN_FRAME_MS = 1000 / 60 - 1;
function frame(now) {
  if (now - last < MIN_FRAME_MS) { requestAnimationFrame(frame); return; }
  const dt0 = Math.min(50, now - last);
  frameDt = dt0 * speed;
  last = now;
  fpsAcc += dt0; fpsN++;
  if (fpsAcc >= 500) { fps = Math.round(1000 * fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  if (R) {
    let mx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
    let my = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    if (touch && Math.hypot(touch.x - touch.x0, touch.y - touch.y0) > 12) { mx = touch.x - touch.x0; my = touch.y - touch.y0; }
    R.input.x = mx; R.input.y = my; R.auto = auto;
    for (let i = 0; i < speed; i++) C.step(R, dt0, { w: W });
    if (R.pending && !R.over) showPick(); else C.age(R, 0);
    draw();
    hudT += dt0;
    if (hudT > 150) { hudT = 0; hud(); document.getElementById('fps').textContent = `FPS ${fps}　場上 ${R.mobs.filter(m => !m.dead).length} 隻`; }
    if (R.over) gameOver();
  }
  requestAnimationFrame(frame);
}
document.getElementById('bAuto').onclick = e => {
  auto = !auto; e.target.classList.toggle('on', auto);
  clearTimeout(pickTimer);
  if (auto && R && R.pending) pickTimer = setTimeout(() => pick(C.autoChoice(R)), 2000 / speed);
};
document.getElementById('bSpeed').onclick = e => { speed = speed >= 4 ? 1 : speed * 2; e.target.textContent = `速度 ×${speed}`; };
document.getElementById('bRestart').onclick = () => { if (R) start(R.pathId); };
document.getElementById('bSelect').onclick = () => showSelect();
window.EXP_DEBUG = () => R;
showSelect();
requestAnimationFrame(frame);
