/* 遠征場景：把 arena.js 排好的場地畫出來。地面先畫成一整張（地板＋小徑＋影子），樹、石柱、牆每幀跟角色一起依前後排序。 */
(function (G) {
'use strict';
const P = G.EXP_PROPS;
const cache = {};
function img(src) { if (!cache[src]) { const i = new Image(); i.src = src; cache[src] = i; } return cache[src]; }
const ready = i => i.complete && i.naturalWidth > 0;
const sheet = img('art/props.webp');
// arena.js 只寫材質編號的前 8 碼，完整檔名由這裡補
const FLOOR = G.EXP_FLOORS;
const floor = id => img('../../images/maps/grf_floor/' + FLOOR[id] + '.jpg');
function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/* 平滑雜訊：小徑邊緣、明暗斑塊用 */
function noise(seed) {
  const r = rng(seed), g = new Float32Array(65 * 65).map(() => r());
  const at = (x, y) => g[(y & 63) * 65 + (x & 63)], s = t => t * t * (3 - 2 * t);
  return (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = s(x - i), v = s(y - j); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
}
let built = null;
function build(A) {
  const T = A.theme, tex = [floor(T.base), floor(T.path)].concat(T.wall ? [floor(T.wall)] : []);
  if (!tex.every(ready) || !ready(sheet)) return null;
  const g = mk(A.w, A.h), c = g.getContext('2d');
  c.fillStyle = c.createPattern(tex[0], 'repeat'); c.fillRect(0, 0, A.w, A.h);
  // 小徑：低解析度遮罩＋雜訊邊緣，再套第二張材質
  const Q = 8, mw = A.w / Q, mh = A.h / Q, m = mk(mw, mh), mc = m.getContext('2d'), n = noise(A.seed ^ 77), id = mc.createImageData(mw, mh);
  const segs = [];
  for (const p of A.paths) for (let i = 1; i < p.pts.length; i++) segs.push([p.pts[i - 1], p.pts[i], p.w]);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
    const X = x * Q, Y = y * Q; let b = 1e9;
    for (const [a, e, w] of segs) { const dx = e[0] - a[0], dy = e[1] - a[1], t = Math.max(0, Math.min(1, ((X - a[0]) * dx + (Y - a[1]) * dy) / (dx * dx + dy * dy || 1))); const d = Math.hypot(X - a[0] - dx * t, (Y - a[1] - dy * t) * 1.2) - w; if (d < b) b = d; }
    b += (n(X / 46, Y / 46) - .5) * 88 + (n(X / 15 + 9, Y / 15) - .5) * 26;
    id.data[(y * mw + x) * 4 + 3] = b < -6 ? 235 : b > 8 ? 0 : 235 * (8 - b) / 14;
  }
  mc.putImageData(id, 0, 0);
  const layer = mk(A.w, A.h), lc = layer.getContext('2d');
  lc.drawImage(m, 0, 0, A.w, A.h); lc.globalCompositeOperation = 'source-in'; lc.fillStyle = lc.createPattern(tex[1], 'repeat'); lc.fillRect(0, 0, A.w, A.h);
  c.drawImage(layer, 0, 0);
  // 明暗斑塊：打散重複的地板
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const v = n(x / 26 + 20, y / 26 + 7) * .65 + n(x / 9, y / 9 + 30) * .35, o = (y * mw + x) * 4; const k = v - .5; id.data[o] = id.data[o + 1] = id.data[o + 2] = k > 0 ? 255 : 0; if (k > 0) id.data[o + 2] = 190; id.data[o + 3] = Math.min(90, Math.abs(k) * (k > 0 ? 130 : 330)); }
  mc.putImageData(id, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(m, 0, 0, A.w, A.h);
  // 影子往右後方倒
  for (const p of A.props) {
    const b = P[p.k]; if (!b) continue;
    const w = b[2] * p.s, h = b[3] * p.s, small = h < 45;
    c.save(); c.translate(p.x, p.y); c.fillStyle = small ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,.3)';
    c.beginPath(); c.ellipse(0, -2, h > 170 ? 24 : w * .4, h > 170 ? 9 : Math.max(4, w * .12), 0, 0, 6.283); c.fill();
    if (h > 90) { c.transform(1, 0, -.75, .42, 0, 0); c.globalAlpha = .34; c.filter = 'brightness(0) blur(2px)'; c.drawImage(sheet, b[0], b[1], b[2], b[3], -w / 2, -h, w, h); }
    c.restore();
  }
  // 牆：每一塊先畫好（正面＋頂面）
  const walls = A.walls.map((q, i) => {
    const hh = i === 1 && T.type === 'dungeon' ? 26 : A.wallH, o = mk(q.w, q.h + hh), k = o.getContext('2d'), pat = k.createPattern(tex[2], 'repeat');
    k.save(); k.translate(-q.x % 256, -q.y % 256); k.fillStyle = pat; k.fillRect(q.x % 256, q.y % 256, q.w, q.h + hh); k.restore();
    k.fillStyle = 'rgba(6,7,12,.86)'; k.fillRect(0, 0, q.w, q.h);                          // 頂面壓暗
    const gr = k.createLinearGradient(0, q.h, 0, q.h + hh); gr.addColorStop(0, 'rgba(255,255,255,.3)'); gr.addColorStop(.3, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(0,0,0,.6)');
    k.fillStyle = gr; k.fillRect(0, q.h, q.w, hh);
    k.strokeStyle = 'rgba(255,240,210,.5)'; k.lineWidth = 3; k.beginPath(); k.moveTo(0, q.h); k.lineTo(q.w, q.h); k.stroke();
    k.strokeStyle = 'rgba(0,0,0,.6)'; k.strokeRect(0, 0, q.w, q.h + hh);
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(q.x + 6, q.y + q.h, q.w + 14, 16); c.fillRect(q.x + q.w, q.y + 10, 20, q.h - 4);
    return { x: q.x, y: q.y - hh, w: q.w, h: q.h + hh, base: q.y + q.h, img: o };
  });
  // 小地圖底圖
  const mini = mk(A.mw, A.mh), k = mini.getContext('2d'); k.drawImage(g, 0, 0, A.mw, A.mh);
  const mi = k.getImageData(0, 0, A.mw, A.mh); for (let i = 0; i < A.walk.length; i++) if (!A.walk[i]) { mi.data[i * 4] *= .3; mi.data[i * 4 + 1] *= .34; mi.data[i * 4 + 2] *= .4; } k.putImageData(mi, 0, 0);
  return { A, ground: g, walls, mini };
}
function get(A) { if (!built || built.A !== A) built = build(A); return built; }
/* 要跟角色一起排序的東西（只挑畫面裡的） */
function sorted(S, x0, y0, x1, y1, out) {
  for (const w of S.walls) if (w.x < x1 && w.x + w.w > x0 && w.y < y1 && w.base > y0) out.push({ y: w.base, wall: w });
  for (const p of S.A.props) { if (p.y < y0 - 10) continue; if (p.y > y1 + 260) break; if (p.x > x0 - 130 && p.x < x1 + 130) out.push({ y: p.y, prop: p }); }
}
function prop(c, k, x, y, s, flip, alpha) { const b = P[k]; if (!b || !ready(sheet)) return; const w = b[2] * s, h = b[3] * s; c.save(); if (alpha != null) c.globalAlpha = alpha; c.translate(Math.round(x), Math.round(y)); if (flip) c.scale(-1, 1); c.drawImage(sheet, b[0], b[1], b[2], b[3], -w / 2, -h + 3, w, h); c.restore(); }
function drawOne(c, o, p) {
  if (o.wall) { const w = o.wall, hide = p.y < w.base && p.y > w.base - w.h && p.x > w.x - 10 && p.x < w.x + w.w + 10 && w.w < 700; c.globalAlpha = hide ? .72 : 1; c.drawImage(w.img, w.x, w.y); c.globalAlpha = 1; return; }
  const q = o.prop, b = P[q.k]; if (!b) return; const h = b[3] * q.s, w = b[2] * q.s;
  prop(c, q.k, q.x, q.y, q.s, q.f, p.y < q.y && p.y > q.y - h && Math.abs(p.x - q.x) < w * .5 ? .38 : 1);   // 擋到主角就變半透明
}
/* 迷宮變暗、火堆發光、四角壓暗 */
let glow = null;
function light(c, S, W, H, t, cam, z) {
  const T = S.A.theme;
  for (const p of S.A.props) if (p.k === 'bonfire' && p.x > cam.x - 200 && p.x < cam.x + W / z + 200 && p.y > cam.y - 200 && p.y < cam.y + H / z + 200) {
    if (!glow) { glow = mk(256, 256); const g = glow.getContext('2d'), r = g.createRadialGradient(128, 128, 4, 128, 128, 128); r.addColorStop(0, 'rgba(255,170,70,.55)'); r.addColorStop(1, 'rgba(255,110,20,0)'); g.fillStyle = r; g.fillRect(0, 0, 256, 256); }
    const s = (250 + Math.sin(t / 90 + p.x) * 14) * z; c.save(); c.globalCompositeOperation = 'lighter'; c.drawImage(glow, (p.x - cam.x) * z - s / 2, (p.y - cam.y - 16) * z - s / 2, s, s); c.restore();
  }
  const R = Math.hypot(W, H) / 2, g = c.createRadialGradient(W / 2, H / 2, R * .3, W / 2, H / 2, R), d = T.dark || 0;
  g.addColorStop(0, `rgba(${T.tint || '0,0,0'},${d * .3})`); g.addColorStop(1, `rgba(0,0,10,${.24 + d})`); c.fillStyle = g; c.fillRect(0, 0, W, H);
}
G.ExpScene = { get, sorted, drawOne, prop, light, img, ready };
})(window);
