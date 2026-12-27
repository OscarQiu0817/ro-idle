/* 米德加爾特保衛戰：畫面與操作。規則在 core.js。 */
(function () {
'use strict';
const D = Defense, DATA = DEF_DATA, $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const cv = $('cv'), ctx = cv.getContext('2d'), KEY = 'defense_proto_records';
const store = { get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }, set(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* 存不了就不記 */ } } };
const ROOTS = Object.keys(D.ROOT);
let g = null, speed = 1, paused = false, auto = false, sel = null, spot = null, rally = false, tip = null, diff = store.get().last || 'normal', mapId = D.MAPS[store.get().map] ? store.get().map : 'field', heroes = [], heroState = '讀取角色中…', bodies = [], floats = [], shots = [], autoT = 0, over = false;

/* ---- 圖 ---- */
const imgs = {}; function img(src) { if (!imgs[src]) { const i = new Image(); i.src = src; imgs[src] = i; } return imgs[src]; }
const ready = i => i && (i instanceof HTMLCanvasElement || (i.complete && i.naturalWidth > 0));
const jobSprite = j => { const x = DATA.jobs[j]; return { im: img('../../images/player_anim/' + x.img + '.png'), an: x.an }; };
const mobSprite = id => { const x = DATA.mobs[id]; return { im: img('../../images/mob_anim/' + x.img + '.png'), an: x.an }; };
const unitSprite = u => u.hero && u.hero.sprite ? { im: u.hero.sprite.canvas, an: u.hero.sprite } : jobSprite(DATA.jobs[u.job] ? u.job : u.root);
function frame(c, s, act, ms, x, y, k, once, turn) {
  let a = s.an.acts[act], flip = !!turn;
  if (!a && /_s$/.test(act)) { a = s.an.acts[act.slice(0, -2)] || s.an.acts.idle; flip = !flip; }   // 沒有側面圖的職業：正面圖朝左，翻過來
  if (!a) a = s.an.acts.idle; if (!a || !ready(s.im)) return;
  if (flip) { c.save(); c.translate(x * 2, 0); c.scale(-1, 1); }
  let i = Math.floor(ms / a[2]); i = once ? Math.min(a[1] - 1, i) : i % a[1]; i += a[0];
  const [w, h] = s.an.c; c.drawImage(s.im, (i % s.an.n) * w, Math.floor(i / s.an.n) * h, w, h, x - s.an.a[0] * k, y - s.an.a[1] * k, w * k, h * k);
  if (flip) c.restore();
}
function portrait(cnv, s) {   // 卡片上的小人像
  const c = cnv.getContext('2d'); cnv.width = 128; cnv.height = 120;
  const draw = () => { if (!cnv.isConnected && draw.n++ > 2) return; if (!ready(s.im)) { setTimeout(draw, 120); return; } c.clearRect(0, 0, 128, 120); c.imageSmoothingEnabled = false; const k = Math.min(1.22, 112 / Math.max(s.an.f[1], Math.min(s.an.a[1], s.an.f[1] * 1.7))); frame(c, s, 'idle_s', 0, 64, 114, k); }; draw.n = 0; draw();
}

/* ---- 音效（沿用主遊戲的檔） ---- */
let vol = .4; const pool = {}, last = {}; const enc = encodeURIComponent, W = '../../WAV/';
function snd(url, gap, k) { if (!vol) return; const n = performance.now(); if (n - (last[url] || -1e9) < gap) return; last[url] = n; const p = pool[url] || (pool[url] = { a: [new Audio(url), new Audio(url)], i: 0 }), a = p.a[p.i ^= 1]; a.volume = Math.min(1, vol * (k || 1)); try { a.currentTime = 0; } catch (e) { /* 還沒載完 */ } const q = a.play(); if (q) q.catch(() => {}); }
const HIT = { swordsman: '_hit_sword', archer: '_hit_arrow', mage: '_hit_rod', acolyte: '_hit_mace', thief: '_hit_dagger', merchant: '_hit_axe' };
function skillSnd(id) { for (const L of (typeof SKILL_FX_PLAN !== 'undefined' && SKILL_FX_PLAN[id]) || []) if (L.wav && L.wav.length) { snd(W + 'skill/' + L.wav[0].split('/').map(enc).join('/') + '.ogg', 500, .7); return; } }

/* ---- 版面：z＝一格幾像素；直立螢幕把場地的 x、y 對調 ---- */
let V = { z: 60, x0: 0, y0: 0, k: 1, w: 0, h: 0, dpr: 1, tall: false }, ground = null;
function layout() {
  const st = $('stage'), w = st.clientWidth, h = st.clientHeight; if (!w || !h) return;
  const tall = h > w * 1.05, W1 = tall ? D.MH : D.MW, H1 = tall ? D.MW : D.MH, z = Math.min(w / W1, h / H1), dpr = Math.min(2, devicePixelRatio || 1);
  V = { z, tall, x0: (w - W1 * z) / 2, y0: (h - H1 * z) / 2, k: z * 1.2 / 92, w, h, dpr };
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; ground = null; if (g) menu();
}
const X = p => V.x0 + (V.tall ? p.y : p.x) * V.z, Y = p => V.y0 + (V.tall ? D.MW - p.x : p.y) * V.z;   // 直立時入口在上、城門在下
const flipX = m => { const f = V.tall ? 0 : m.face; return f; };
const THEME = [['614303ae', 'e9684a7e', ['tree0', 'tree1', 'tree2', 'tree0', 'rock2'], 0, ['plantg', 'flower', 'mush', 'planty']], ['c94c4f85', '16207c74', ['treed', 'tree1', 'pine0', 'rock1', 'dead0'], .06, ['planty', 'mush', 'plantg']], ['2fc1e1db', 'eec2c2ba', ['rock2', 'flag', 'woodpile', 'tree2', 'dead1'], .08, ['rubble', 'mush', 'planty']]];
function prop(c, id, x, y, hgt) { const b = EXP_PROPS[id], s = img('../expedition/art/props.webp'); if (!b || !ready(s)) return; const k = hgt / b[3]; c.drawImage(s, b[0], b[1], b[2], b[3], x - b[2] * k / 2, y - hgt, b[2] * k, hgt); }
function buildGround(M) {
  const T = THEME[M.theme], f = id => img('../../images/maps/grf_floor/' + (EXP_FLOORS[id] || EXP_FLOORS['614303ae']) + '.jpg'), a = f(T[0]), b = f(T[1]), wall = f('6d58131e'), all = ready(a) && ready(b) && ready(wall) && ready(img('../expedition/art/props.webp'));
  const mk = () => { const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const c = o.getContext('2d'); c.scale(V.dpr, V.dpr); return [o, c]; }, [o, c] = mk();
  const pat = (q, i, k) => { const p = q.createPattern(i, 'repeat'); p.setTransform(new DOMMatrix().scale(k)); return p; };
  c.fillStyle = ready(a) ? pat(c, a, .55) : '#38502c'; c.fillRect(0, 0, V.w, V.h);
  // 路：深色邊、材質、中間踩亮的一條
  const line = (q, w, st) => { q.lineCap = q.lineJoin = 'round'; q.lineWidth = w * V.z; q.strokeStyle = st; for (const p of M.paths) { q.beginPath(); q.moveTo(X({ x: 40, y: p[0][1] }), Y({ x: 40, y: p[0][1] })); for (const v of p) { const n = { x: v[0], y: v[1] }; q.lineTo(X(n), Y(n)); } q.stroke(); } };
  line(c, 1.46, 'rgba(20,16,8,.35)'); line(c, 1.32, '#5b4a2c'); line(c, 1.2, ready(b) ? pat(c, b, .55) : '#a08a58');
  { const [o2, c2] = mk(); line(c2, 1.2, 'rgba(238,212,150,.42)'); line(c2, .5, 'rgba(255,236,186,.3)'); c.drawImage(o2, 0, 0, V.w, V.h); }
  if (T[3]) { c.fillStyle = `rgba(8,10,34,${T[3]})`; c.fillRect(0, 0, V.w, V.h); }
  // 樹石：避開路和塔位
  let sd = 9; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, list = [];
  const mx = V.tall ? V.y0 / V.z : V.x0 / V.z, my = V.tall ? V.x0 / V.z : V.y0 / V.z;
  for (let i = 0; i < 520; i++) { const q = { x: rnd() * (D.MW + mx * 2) - mx, y: rnd() * (D.MH + my * 2) - my }, small = i > 330, away = Math.min(M.dist(q.x, q.y), q.x > 14 ? Math.min(...M.paths.map(p => Math.abs(p[0][1] - q.y))) : 99); if (away < (small ? .95 : 1.35) || M.spots.some(s => Math.hypot(s.x - q.x, s.y - q.y) < (small ? .75 : 1.25)) || list.some(l => Math.hypot(l.q.x - q.x, l.q.y - q.y) < (small ? .5 : .85)) || Math.hypot(q.x - M.gate.x, q.y - M.gate.y) < 1.7) continue; list.push({ q, id: (small ? T[4] : T[2])[Math.floor(rnd() * (small ? T[4] : T[2]).length)], h: small ? .3 + rnd() * .15 : 1 + rnd() * .5 }); }
  list.sort((p, q) => Y(p.q) - Y(q.q)); for (const l of list) { const h = l.h * V.z * (/rock|wood|flag/.test(l.id) ? .7 : 1); c.fillStyle = 'rgba(0,0,0,.22)'; c.beginPath(); c.ellipse(X(l.q), Y(l.q), h * .3, h * .1, 0, 0, 6.3); c.fill(); prop(c, l.id, X(l.q), Y(l.q) + 2, h); }
  // 塔位：石台
  for (const s of M.spots) { const x = X(s), y = Y(s), r = V.z * .5; c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(x, y + r * .3, r * 1.12, r * .62, 0, 0, 6.3); c.fill(); c.fillStyle = '#4d4940'; c.beginPath(); c.ellipse(x, y + r * .16, r, r * .56, 0, 0, 6.3); c.fill(); c.save(); c.beginPath(); c.ellipse(x, y, r, r * .54, 0, 0, 6.3); c.fillStyle = ready(wall) ? pat(c, wall, .4) : '#8b8574'; c.fill(); c.fillStyle = 'rgba(255,246,214,.28)'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#d6c9a0'; c.stroke(); c.restore(); }
  return { o, all, M };
}

new ResizeObserver(() => { const st = $('stage'); if (Math.abs(st.clientWidth - V.w) > 1 || Math.abs(st.clientHeight - V.h) > 1) layout(); }).observe($('stage'));   // 上下列換行變高時跟著重排
/* ---- 事件 → 飄字、特效、音效 ---- */
const wx = p => X(p) / V.k, wy = p => Y(p) / V.k;   // 特效用的座標
function float(x, y, t, col, big) { if (floats.length > 46) floats.shift(); floats.push({ x: x + (Math.random() - .5) * 14, y, t, col, big, a: 0 }); }
function events() {
  for (const e of g.ev) switch (e.k) {
    case 'swing': if (e.u.proj && shots.length < 60) shots.push({ x: X(e.u), y: Y(e.u) - 42 * V.k, m: e.m, a: 0, c: e.u.proj }); snd(W + enc('物理攻擊命中') + '/' + HIT[e.u.root] + '.wav', 140, .35); break;
    case 'cast': ExpFx.play(e.id, { x: wx(e), y: wy(e), cx: wx(e.u), cy: wy(e.u) }); ring(e); skillSnd(e.id); if (e.u.tier >= 3) float(X(e.u), Y(e.u) - 100 * V.k, skillName(e.u, e.id), '#ffe9a8'); break;
    case 'dmg': if (e.c && (e.m.boss || Math.random() < .5)) float(X(e.m), Y(e.m) - 50 * V.k, Math.round(e.d).toLocaleString(), '#fff', e.m.boss); break;
    case 'heal': float(X(e.u), Y(e.u) - 80 * V.k, '+' + Math.round(e.d).toLocaleString(), '#7dff8a'); break;
    case 'coin': float(X(e.u), Y(e.u) - 92 * V.k, '+' + Math.round(e.n), '#ffd75a'); break;
    case 'die': bodies.push({ s: mobSprite(e.m.mob), act: 'die', p: { x: e.m.x, y: e.m.y }, a: 0, k: mobK(e.m), t: flipX(e.m) > 0 }); if (bodies.length > 60) bodies.shift(); if (e.m.boss) { banner('擊倒 ' + DATA.mobs[e.m.mob].name, '+' + Math.round(e.m.gold).toLocaleString() + ' 鋅幣'); snd(W + 'event/mvp_victory.ogg', 500, .9); } break;
    case 'fall': bodies.push({ s: unitSprite(e.u), act: 'die_s', p: { x: e.u.x, y: e.u.y }, a: 0, k: V.k, t: e.u.face < 0 }); float(X(e.u), Y(e.u) - 70 * V.k, '倒下', '#ff8d7a', true); break;
    case 'leak': banner('城門被突破！', e.c > 1 ? '城門 -' + e.c : ''); snd(W + 'skill/_enemy_hit_normal1.ogg', 300, .8); break;
    case 'boss': banner(DATA.mobs[e.m.mob].name + ' 來襲！', '首領會踏地震傷附近的隊友'); snd(W + 'skill/dragon_h.ogg', 500, 1); break;
    case 'stomp': rings.push({ x: X(e.m), y: Y(e.m), r: V.z * 1.6, a: 0, c: '255,90,60' }); break;
    case 'wave': banner(`第 ${e.n} 波`, e.p.list.map(x => DATA.mobs[x.id].name).join('、') + (e.p.boss.length ? '＋首領' : '')); break;
    case 'evolve': ExpFx.str('angel', wx(e.u), wy(e.u), .8); rings.push({ x: X(e.u), y: Y(e.u), r: V.z, a: 0, c: '255,220,110' }); snd(W + 'event/' + (e.u.hero ? 'mvp_victory' : 'levelup') + '.ogg', 200, .9); if (e.u.hero) banner(e.u.hero.name + ' 登場！', 'Lv ' + e.u.hero.lv + ' ' + e.u.hero.jobName); if (sel === e.u) menu(); break;
    case 'over': finish(); break;
  }
  g.ev.length = 0;
}
const rings = []; function ring(e) { const s = e.s; if (!s || s.s === 'one') return; const col = s.s === 'heal' ? '120,255,140' : s.mag ? '130,170,255' : '255,200,110'; if (s.s === 'line') { const q = { x: e.u.x + e.dx * s.r, y: e.u.y + e.dy * s.r }; rings.push({ line: 1, x: X(e.u), y: Y(e.u) - 20 * V.k, x2: X(q), y2: Y(q) - 20 * V.k, a: 0, c: col }); } else rings.push({ x: X(e), y: Y(e), r: s.r * V.z, a: 0, c: col }); }
const skillName = (u, id) => { const s = u.skills.find(x => x.id === id); return (s && s.name) || (DATA.skills[id] || {}).name || ''; };
let bt = 0; function banner(a, b) { const e = $('banner'); e.innerHTML = esc(a) + (b ? `<small>${esc(b)}</small>` : ''); e.classList.add('show'); clearTimeout(bt); bt = setTimeout(() => e.classList.remove('show'), 1800); }
function mobK(m) { const f = DATA.mobs[m.mob].an.f, cap = (m.boss ? 2.1 : 1.25) * V.z / f[1]; return Math.min(V.k * (m.boss ? 1.25 : .92), cap); }

/* ---- 每幀 ---- */
function bar(x, y, w, h, v, col) { ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2); ctx.fillStyle = col; ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, v)), h); }
function shadow(x, y, r) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x, y, r, r * .35, 0, 0, 6.3); ctx.fill(); }
const TCOL = ['', '#b9c0cc', '#7fd08a', '#6fb0ff', '#d58bff', '#ffd75a'];
const lerp = (o, f) => { if (o.vx == null || Math.hypot(o.x - o.vx, o.y - o.vy) > 1.5) { o.vx = o.x; o.vy = o.y; } else { o.vx += (o.x - o.vx) * f; o.vy += (o.y - o.vy) * f; } return { x: o.vx, y: o.vy }; };
function draw(dt) {
  if (!V.w) return; const c = ctx, M = g ? g.map : D.mapOf(mapId);
  if (!ground || ground.M !== M || !ground.all) ground = buildGround(M);
  c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(ground.o, 0, 0); c.scale(V.dpr, V.dpr);
  const now = performance.now(), f = 1 - Math.exp(-dt * speed / 60), list = [];
  // 城門：華麗金屬
  { const s = mobSprite('emperium_mob'), k = V.z * 1.25 / s.an.f[1], q = { x: M.gate.x - .05, y: M.gate.y }; list.push({ y: Y(q) + 4, fn() { prop(c, 'colg', X(q) - V.z * .55, Y(q) + V.z * .1, V.z * 1.1); prop(c, 'colg', X(q) + V.z * .55, Y(q) + V.z * .1, V.z * 1.1); shadow(X(q), Y(q), V.z * .34); frame(c, s, 'idle', now, X(q), Y(q), k); if (g) bar(X(q), Y(q) + 8, V.z * .9, 6, g.gate / D.GATE, g.gate > 6 ? '#6fd0ff' : '#ff6a55'); } }); }
  if (!g) { list.forEach(o => o.fn()); return; }
  for (const s of M.spots) if (!g.at(s.i)) { const x = X(s), y = Y(s), on = spot === s; c.strokeStyle = on ? '#ffe08a' : 'rgba(255,240,190,.75)'; c.lineWidth = on ? 4 : 3; const r = V.z * (.13 + (on ? 0 : Math.sin(now / 400 + s.i) * .012)); c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r * .8); c.lineTo(x, y + r * .8); c.stroke(); c.lineWidth = 1; }
  const show = sel || spot; if (show) {   // 射程、站位範圍
    const o = sel ? sel.melee ? sel.spot : sel : spot, R = tip && D.ROOT[tip], rr = sel ? (sel.melee ? D.RALLY : sel.range) : R ? (R.melee ? D.RALLY : R.range) : 0;
    if (rr) { c.fillStyle = 'rgba(255,224,138,.13)'; c.strokeStyle = 'rgba(255,224,138,.8)'; c.beginPath(); c.arc(X(o), Y(o), rr * V.z, 0, 6.3); c.fill(); c.stroke(); }
    if (sel ? sel.melee : R && R.melee) { const q = sel ? { x: sel.rx, y: sel.ry } : { x: spot.rx, y: spot.ry }; c.strokeStyle = '#ffe08a'; c.lineWidth = 2; c.beginPath(); c.ellipse(X(q), Y(q), V.z * .4, V.z * .2, 0, 0, 6.3); c.stroke(); c.lineWidth = 1; }
  }
  for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.a += dt; const p = r.a / 450; if (p >= 1) { rings.splice(i, 1); continue; } if (r.line) { c.lineCap = 'round'; c.lineWidth = V.z * .5 * (1 - p); c.strokeStyle = `rgba(${r.c},${.45 * (1 - p)})`; const q = Math.min(1, p * 3); c.beginPath(); c.moveTo(r.x, r.y); c.lineTo(r.x + (r.x2 - r.x) * q, r.y + (r.y2 - r.y) * q); c.stroke(); } else { c.strokeStyle = `rgba(${r.c},${.75 * (1 - p)})`; c.fillStyle = `rgba(${r.c},${.2 * (1 - p)})`; c.lineWidth = 3; c.beginPath(); c.ellipse(r.x, r.y, r.r * (.5 + p * .5), r.r * .8 * (.5 + p * .5), 0, 0, 6.3); c.fill(); c.stroke(); } c.lineWidth = 1; }
  for (const b of bodies) { b.a += dt; list.push({ y: Y(b.p) - 1, fn() { c.globalAlpha = Math.max(0, Math.min(1, (900 - b.a) / 350)); frame(c, b.s, b.act, b.a, X(b.p), Y(b.p), b.k, true, b.t); c.globalAlpha = 1; } }); } bodies = bodies.filter(b => b.a < 900);
  for (const u of g.units) list.push({ y: Y(u.down ? u.spot : u) + (u.melee ? 0 : 2), fn: () => unit(u, now, f) });
  for (const m of g.mobs) list.push({ y: Y(m), fn: () => foe(m, now, f) });
  list.sort((a, b) => a.y - b.y); for (const o of list) o.fn();
  for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.a += dt * speed / 160; if (s.a >= 1) { shots.splice(i, 1); continue; } const tx = X(s.m), ty = Y(s.m) - 26 * V.k, x = s.x + (tx - s.x) * s.a, y = s.y + (ty - s.y) * s.a - Math.sin(s.a * 3.14) * V.z * .25; if (s.c === 'arrow') { const L = Math.hypot(tx - s.x, ty - s.y) || 1, q = 16 * V.k + 4; c.strokeStyle = '#fff0c4'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - (tx - s.x) / L * q, y - (ty - s.y) / L * q); c.lineTo(x, y); c.stroke(); c.lineWidth = 1; } else { c.fillStyle = s.c === 'holy' ? 'rgba(255,244,170,.95)' : 'rgba(150,200,255,.95)'; c.beginPath(); c.arc(x, y, 7 * V.k + 1, 0, 6.3); c.fill(); } }
  { const r = cv.getBoundingClientRect(); c.save(); c.scale(V.k, V.k); ExpFx.draw(c, dt, { x: -r.left / V.k, y: -r.top / V.k, z: V.k }); c.restore(); }
  c.textAlign = 'center'; for (let i = floats.length - 1; i >= 0; i--) { const q = floats[i]; q.a += dt; const p = q.a / 850; if (p >= 1) { floats.splice(i, 1); continue; } c.globalAlpha = p > .6 ? (1 - p) / .4 : 1; label(q.t, q.x, q.y - p * 26, q.col, q.big ? 18 : 12); c.globalAlpha = 1; }
}
function unit(u, now, f) {
  const c = ctx, sx = X(u.spot), sy = Y(u.spot), s = unitSprite(u);
  if (u.melee) { c.strokeStyle = TCOL[u.tier]; c.lineWidth = 3; c.beginPath(); c.ellipse(sx, sy, V.z * .34, V.z * .18, 0, 0, 6.3); c.stroke(); c.lineWidth = 1; prop(c, 'flag', sx, sy + 3, V.z * .72); }   // 近戰的塔位插旗
  if (u.down) { label(Math.ceil(u.down) + ' 秒', sx, sy + V.z * .32, '#ffb4a8', 12); u.vx = null; return; }
  const p = lerp(u, f), x = X(p), y = Y(p), age = (g.t - u.actT) * 1000, act = u.act === 'attack' ? 'attack_s' : 'cast_s', a = s.an.acts[act] || s.an.acts[act.slice(0, -2)], len = a ? Math.min(a[1] * a[2], u.act === 'cast' ? 450 : u.iv * 1000) : 0, turn = (V.tall ? (u.id % 2 ? 1 : -1) : u.face) < 0;
  shadow(x, y, V.z * .26); c.strokeStyle = TCOL[u.tier]; c.lineWidth = u.tier >= 4 ? 3 : 2; c.beginPath(); c.ellipse(x, y, V.z * .3, V.z * .13, 0, 0, 6.3); c.stroke(); c.lineWidth = 1;
  if (u.hero) { const yy = y - 34 * V.k, gl = c.createRadialGradient(x, yy, 3, x, yy, V.z * .8); gl.addColorStop(0, 'rgba(255,215,90,.45)'); gl.addColorStop(1, 'rgba(255,215,90,0)'); c.fillStyle = gl; c.fillRect(x - V.z, yy - V.z, V.z * 2, V.z * 2); }
  if (u.walk && s.an.acts.walk_s) frame(c, s, 'walk_s', now, x, y, V.k, false, turn);
  else if (u.act !== 'idle' && a && age < len) frame(c, s, act, age * (a[1] * a[2]) / len, x, y, V.k, true, turn); else frame(c, s, 'idle_s', now + u.id * 130, x, y, V.k, false, turn);
  if (u.melee) bar(x, y + 5, V.z * .56, 4, u.hp / u.maxHp, u.hp / u.maxHp > .35 ? '#5fd46a' : '#ff6a55');
  if (u.hero) label(u.hero.name, x, y - 104 * V.k, '#ffd75a', 12);
  if (sel !== u && g.options(u).some(q => q.cost <= g.gold)) { const ux = sx + V.z * .42, uy = sy + Math.sin(now / 250) * 2; c.fillStyle = '#ffe08a'; c.strokeStyle = '#000'; c.beginPath(); c.moveTo(ux, uy - 10); c.lineTo(ux + 7, uy); c.lineTo(ux - 7, uy); c.closePath(); c.fill(); c.stroke(); }
}
function foe(m, now, f) {
  const c = ctx, s = mobSprite(m.mob), k = mobK(m), p = lerp(m, f), x = X(p), y = Y(p), age = (g.t - m.actT) * 1000, a = s.an.acts.attack, turn = (V.tall ? (m.id % 2 ? -1 : 1) : m.face) > 0;
  c.globalAlpha = Math.min(1, m.s / .7);   // 剛進場淡入
  shadow(x, y, Math.min(V.z * .5, s.an.f[0] * k * .38));
  if (m.slow > 0 || m.stun > 0) { c.fillStyle = m.stun > 0 ? 'rgba(255,230,90,.4)' : 'rgba(120,200,255,.4)'; c.beginPath(); c.ellipse(x, y, V.z * .26, V.z * .11, 0, 0, 6.3); c.fill(); }
  if (m.act === 'attack' && a && age < Math.min(800, a[1] * a[2])) frame(c, s, 'attack', age * Math.max(1, a[1] * a[2] / 800), x, y, k, true, turn);
  else if (m.stun > 0) frame(c, s, 'hit', 0, x, y, k, true, turn); else frame(c, s, m.on ? 'idle' : 'walk', now * (m.on ? 1 : .55) + m.id * 90, x, y, k, false, turn);
  if (m.boss) { bar(x, y + 6, V.z * 1.2, 7, m.hp / m.maxHp, '#ff5a4a'); label(DATA.mobs[m.mob].name, x, y + 26, '#ffb4a8'); } else if (m.hp < m.maxHp) bar(x, y + 3, V.z * .36, 3, m.hp / m.maxHp, '#ff8a5a'); c.globalAlpha = 1;
}
function label(t, x, y, col, sz) { ctx.textAlign = 'center'; ctx.font = `bold ${sz || 13}px "Microsoft JhengHei",sans-serif`; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); ctx.lineWidth = 1; }

let lastT = 0, acc = 0, hudT = 0;
function loop(t) {
  requestAnimationFrame(loop); const dt = Math.min(100, t - lastT || 16); lastT = t;
  if (g && !paused && !g.over) { acc += dt / 1000 * speed; let n = 0; while (acc >= D.DT && n++ < 12) { acc -= D.DT; g.step(); if (auto && (autoT += D.DT) >= .5) { autoT = 0; D.auto(g); } } if (n >= 12) acc = 0; }
  if (g) events(); draw(paused ? 0 : dt); if (t - hudT > 150) { hudT = t; hud(); }
}

/* ---- 介面 ---- */
let hudH = ''; function put(id, h) { const e = $(id); if (e._h !== h) { e._h = h; e.innerHTML = h; } }
function hud() {
  if (!g) return; const next = g.wave < D.WAVES ? D.wavePlan(g.wave + 1, g.diff) : null, left = Math.max(0, Math.ceil(g.nextAt - g.t));
  put('wave', `<b>第 ${g.wave} ／ ${D.WAVES} 波</b><small>${next ? `${left} 秒後：` + next.list.map(x => `<img src="../../images/monsters/${DATA.mobs[x.id].img}.png" alt="" onerror="this.remove()">${DATA.mobs[x.id].name}`).join(' ') + (next.boss.length ? ` <b style="color:#ff8d7a;font-size:13px">首領 ${next.boss.map(b => DATA.mobs[b].name).join('、')}</b>` : '') : '最後一波，全部打倒就獲勝'}</small>`);
  put('gate', `城門 <b>${g.gate}</b> ／ ${D.GATE}`); $('gate').className = g.gate <= 6 ? 'low' : ''; put('gold', `鋅幣 <b>${Math.floor(g.gold).toLocaleString()}</b>`);
  $('bNext').disabled = !g.canCall();
  document.querySelectorAll('#menu [data-cost]').forEach(b => { b.disabled = g.gold < +b.dataset.cost || !!g.over; });
  const hp = $('uHp'); if (hp && sel) hp.textContent = `HP ${Math.max(0, Math.round(sel.hp)).toLocaleString()} ／ ${sel.maxHp.toLocaleString()}`;
}
/* 環狀選單：點空塔位選職業，點角色選進化 */
function menu() {
  const el = $('menu'); tip = null; if (!g || g.over || rally || !(sel || spot)) { el.hidden = true; el.innerHTML = ''; info(); return; }
  let items;
  if (spot) items = ROOTS.map(r => ({ key: r, name: DATA.jobs[r].name, cost: D.ROOT[r].cost, sp: jobSprite(r), note: D.ROOT[r].role, go() { const u = g.place(r, spot.i); if (u) { sel = u; spot = null; menu(); } } }));
  else {
    const u = sel; items = g.options(u).map(o => ({ name: o.name, cost: o.cost, note: o.note, sp: o.hero ? (o.hero.sprite ? { im: o.hero.sprite.canvas, an: o.hero.sprite } : jobSprite(u.job)) : jobSprite(o.job), go() { g.evolve(u, o); menu(); } }));
    if (u.melee) items.push({ name: '站位', txt: '⚑', note: '點路上的位置，換地方攔怪', go() { rally = true; menu(); } });
    items.push({ name: '撤走', txt: '＋' + g.sellValue(u).toLocaleString(), note: '拿回六成鋅幣，空出塔位', go() { g.sell(u); sel = null; menu(); } });
  }
  const c = sel ? sel.spot : spot, n = items.length, size = V.w < 560 ? 58 : 66, R = Math.max(size * 1.22, size * n / 5.6), pad = R + size / 2 + 12, cx = Math.max(pad, Math.min(V.w - pad, X(c))), cy = Math.max(pad - 6, Math.min(V.h - pad - 12, Y(c)));
  el.hidden = false; el.innerHTML = `<i style="left:${cx - R}px;top:${cy - R}px;width:${R * 2}px;height:${R * 2}px"></i>` + items.map((o, i) => { const a = -Math.PI / 2 + i * 6.2832 / n; return `<button data-i="${i}" ${o.cost ? `data-cost="${o.cost}"` : ''} style="left:${cx + Math.cos(a) * R}px;top:${cy + Math.sin(a) * R}px;width:${size}px;height:${size}px">${o.sp ? '<canvas></canvas>' : `<em>${o.txt}</em>`}<b>${esc(o.name)}</b>${o.cost ? `<span>${o.cost.toLocaleString()}</span>` : ''}</button>`; }).join('');
  el.querySelectorAll('button').forEach(b => { const o = items[+b.dataset.i]; if (o.sp) portrait(b.querySelector('canvas'), o.sp); b.onclick = o.go; b.onpointerenter = () => { tip = o.key || null; info(o); }; b.onpointerleave = () => { tip = null; info(); }; });
  info(); hud();
}
function info(o) {
  const el = $('deck'); let h;
  if (!g) h = ''; else if (rally) h = '<b>選站位</b>　點圈圈裡的路，角色會走過去攔怪。';
  else if (o) h = `<b>${esc(o.name)}</b>　${o.cost ? o.cost.toLocaleString() + ' 鋅幣　' : ''}${esc(o.note || '')}`;
  else if (sel) { const u = sel, no = !g.options(u).length; h = `<b>${esc(u.hero ? u.hero.name : DATA.jobs[u.job].name)}</b>　${D.TIER_NAME[u.tier]}　攻擊 ${Math.round(u.atk).toLocaleString()}　${u.melee ? `<span id="uHp"></span>　攔 ${u.block} 隻` : `射程 ${u.range.toFixed(1)} 格`}${no && u.tier === 4 ? '　<i>沒有同路線的角色可以叫</i>' : ''}<div class="sk">${u.skills.map(s => `<span><img src="../../images/skills/${s.id}.png" alt="" onerror="this.remove()"> ${esc(skillName(u, s.id))}</span>`).join('')}</div>`; }
  else if (spot) h = ROOTS.map(r => `<span class="r"><b>${DATA.jobs[r].name}</b> ${D.ROOT[r].role}</span>`).join('');
  else h = '點路邊的石台派人，點角色可以進化。劍士、盜賊、商人會走到路上攔怪，其他人留在石台上攻擊。';
  if (el._h !== h) { el._h = h; el.innerHTML = h; } hud();
}
function close() { sel = null; spot = null; rally = false; menu(); }
cv.addEventListener('pointerdown', e => {
  if (!g || g.over) return; const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
  if (rally && sel) { const a = (x - V.x0) / V.z, q = (y - V.y0) / V.z, ok = g.rally(sel, V.tall ? D.MW - q : a, V.tall ? a : q); if (!ok) { banner('太遠了', '要點圈圈裡的路'); return; } close(); return; }
  let best = null, bd = V.z * .62; const hit = (p, dy, o) => { const d = Math.hypot(X(p) - x, Y(p) - dy - y); if (d < bd) { bd = d; best = o; } };
  for (const s of g.map.spots) hit(s, 0, { s }); for (const u of g.units) if (!u.down) hit(u, 40 * V.k, { s: u.spot });
  if (!best) { close(); return; } const u = g.at(best.s.i); sel = u || null; spot = u ? null : best.s; menu();
});
addEventListener('keydown', e => { if (!g || !$('lobby').hidden) return; if (e.key === 'Escape') close(); else if (e.code === 'Space') { e.preventDefault(); setPause(!paused); } });
function setPause(v) { paused = v; $('bPause').textContent = v ? '繼續' : '暫停'; $('bPause').classList.toggle('on', v); }
$('bNext').onclick = () => { const b = g && g.callNext(); if (b) banner('提早開戰', '+' + b + ' 鋅幣'); };
$('bSpeed').onclick = () => { speed = speed % 3 + 1; $('bSpeed').textContent = '×' + speed; };
$('bAuto').onclick = () => { auto = !auto; $('bAuto').classList.toggle('on', auto); };
$('bSound').onclick = () => { vol = vol ? 0 : .4; $('bSound').textContent = vol ? '音效' : '靜音'; };
$('bPause').onclick = () => setPause(!paused);
document.querySelectorAll('#btns button').forEach(b => b.addEventListener('click', () => b.blur()));

/* ---- 開場與結算 ---- */
let sample = null;   // 沒勾過：自己沒有 99 級以上的角色才加入試用角色
const useSample = () => sample != null ? sample : !heroes.some(h => !h.sample && h.lv >= 99);
const usable = () => heroes.filter(h => !h.sample || useSample());
function lobby() {
  g = null; close(); $('over').hidden = true; const el = $('lobby'), rec = store.get(); el.hidden = false; const mine = heroes.filter(h => !h.sample), list = usable();
  el.innerHTML = `<div class="box"><h1>米德加爾特保衛戰</h1><p>怪物沿著路湧向城門，守住 20 波就獲勝。在路邊的石台派出基礎職業，再一路進化，三轉之後可以換成你自己的角色登場。</p>
    <h2>場地</h2><div class="diffs maps">${Object.entries(D.MAPS).map(([k, m]) => `<button data-m="${k}" class="${k === mapId ? 'on' : ''}"><canvas></canvas><b>${m.name}</b><small>${m.note}</small></button>`).join('')}</div>
    <h2>難度</h2><div class="diffs">${Object.entries(D.DIFF).map(([k, d]) => `<button data-d="${k}" class="${k === diff ? 'on' : ''}"><b>${d.name}${rec[mapId + ':' + k] ? ' ' + '★'.repeat(rec[mapId + ':' + k]) : ''}</b><small>${d.note}</small></button>`).join('')}</div>
    <h2>可以登場的角色</h2>${heroes.some(h => h.sample) ? `<p><label><input type="checkbox" id="smp" ${useSample() ? 'checked' : ''}> 加入 175 級試用角色${mine.length ? '' : '（這裡沒有你的存檔）'}</label></p>` : ''}${list.length ? `<div class="heroes">${list.map((h, i) => `<div class="hero"><canvas data-i="${i}"></canvas><b>${esc(h.name)}</b>${h.sample ? '<small>試用角色</small>' : ''}<small>Lv ${h.lv} ${esc(h.jobName)}</small><small>${h.root === 'any' ? '任何三轉都能換' : '由' + DATA.jobs[h.root].name + '系三轉換上'}</small><span class="c">${h.cost.toLocaleString()} 鋅幣</span></div>`).join('')}</div>` : `<p>${heroState}</p>`}
    <div class="go"><button class="main" id="go">開始守城</button></div></div>`;
  el.querySelectorAll('[data-d]').forEach(b => { b.onclick = () => { diff = b.dataset.d; lobby(); }; });
  el.querySelectorAll('[data-m]').forEach(b => { b.onclick = () => { mapId = b.dataset.m; lobby(); }; const c = b.querySelector('canvas'), q = c.getContext('2d'), M = D.mapOf(b.dataset.m); c.width = 280; c.height = 180; q.fillStyle = '#3f5a33'; q.fillRect(0, 0, 280, 180); q.lineCap = q.lineJoin = 'round'; q.strokeStyle = '#d2b980'; q.lineWidth = 20; for (const p of M.paths) { q.beginPath(); p.forEach((v, i) => i ? q.lineTo(v[0] * 20, v[1] * 20) : q.moveTo(v[0] * 20, v[1] * 20)); q.stroke(); } q.fillStyle = '#8f9bb0'; for (const s of M.spots) { q.beginPath(); q.arc(s.x * 20, s.y * 20, 7, 0, 6.3); q.fill(); } q.fillStyle = '#6fd0ff'; q.beginPath(); q.arc(M.gate.x * 20, M.gate.y * 20, 11, 0, 6.3); q.fill(); });
  el.querySelectorAll('.hero canvas').forEach(c => { const h = list[+c.dataset.i]; portrait(c, h.sprite ? { im: h.sprite.canvas, an: h.sprite } : jobSprite(h.root === 'any' ? 'swordsman' : h.root)); });
  if ($('smp')) $('smp').onchange = e => { sample = e.target.checked; lobby(); };
  $('go').onclick = start;
}
function start() {
  const rec = store.get(); rec.last = diff; rec.map = mapId; store.set(rec); $('lobby').hidden = true; $('over').hidden = true; bodies = []; floats = []; shots = []; rings.length = 0; ExpFx.clear(); over = false; acc = 0; setPause(false);
  g = D.create({ diff, map: mapId, seed: Math.floor(Math.random() * 1e9), jobs: DATA.jobs, heroes: usable() }); layout(); close(); banner('準備佈陣', '15 秒後第一波開始');
}
function finish() {
  if (over) return; over = true; const n = g.stars(), rec = store.get(); const rk = g.map.id + ':' + g.diff; if (n > (rec[rk] || 0)) { rec[rk] = n; store.set(rec); } if (n) snd(W + 'event/mvp_victory.ogg', 100, 1);
  setTimeout(() => {
    const el = $('over'), tot = Object.values(g.dmg).reduce((a, b) => a + b, 0) || 1; el.hidden = false; close();
    el.innerHTML = `<div class="box"><h1>${n ? '守住了！' : '城門被攻破'}</h1><div class="star">${n ? '★'.repeat(n) + '☆'.repeat(3 - n) : ''}</div><p>${g.map.name}・${D.DIFF[g.diff].name}・第 ${g.wave} 波・${Math.floor(g.t / 60)} 分 ${Math.floor(g.t % 60)} 秒<br>打倒 ${g.kills.toLocaleString()} 隻，城門剩 ${g.gate}</p><p>傷害佔比：${Object.entries(g.dmg).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${DATA.jobs[k].name}系 ${Math.round(v / tot * 100)}%`).join('、')}</p><button class="main" id="again">再守一次</button><button id="back">換場地或難度</button></div>`;
    $('again').onclick = start; $('back').onclick = lobby;
  }, 1400);
}
/* 讀角色：看不見的框架載入主遊戲，讀完就移除 */
function loadHeroes() {
  const f = document.createElement('iframe'); f.src = 'heroes.html'; f.title = '讀取角色'; f.style.cssText = 'position:fixed;left:-3000px;top:0;width:900px;height:700px;border:0'; f.setAttribute('aria-hidden', 'true');
  const done = err => { clearTimeout(tm); removeEventListener('message', on); if (!err) { heroes = Array.from(f.contentWindow.HEROES || []).map(h => { const s = h.sprite; let sprite = null; if (s) { const c = document.createElement('canvas'); c.width = s.canvas.width; c.height = s.canvas.height; c.getContext('2d').drawImage(s.canvas, 0, 0); sprite = { ...s, canvas: c }; } return { ...h, sprite }; }); } heroState = heroes.length ? '' : '讀不到角色，三轉就是最後一階。'; f.remove(); if (!g) lobby(); };
  const on = e => { if (e.source === f.contentWindow && e.origin === location.origin && e.data && e.data.defenseHeroes) setTimeout(() => done(e.data.error), 0); }, tm = setTimeout(() => done('逾時'), 60000);
  addEventListener('message', on); document.body.appendChild(f);
}
addEventListener('resize', layout); layout(); lobby(); loadHeroes(); requestAnimationFrame(loop);
window.DefGame = { get g() { return g; }, get heroes() { return heroes; }, start, lobby, set speed(v) { speed = v; }, set auto(v) { auto = v; } };   // 測試用
})();
