/* 遠征場地：每張圖排一塊開闊的場地（地板、小徑、樹木石柱、牆、可走格）。同一個種子排出來一樣。
   只有資料，不碰畫面；core.js（走路、尋路）與 scene.js（畫面）共用。 */
(function (root) {
'use strict';
const CELL = 16, W = 2560, H = 1920, MW = W / CELL, MH = H / CELL;
/* base／path：地板材質（images/maps/grf_floor 編號開頭）；wall：牆的材質；big：擋路物件；deco：不擋路的小東西；dark：暗度；tint：色調 */
const THEMES = {
  prt_fild08: { type: 'field', base: '614303ae', path: 'e9684a7e', big: ['tree0', 'tree1', 'tree2', 'tree0', 'rock2'], deco: ['plantg', 'planty', 'flower', 'mush', 'plantr'] },
  pay_fild04: { type: 'field', base: 'c94c4f85', path: '16207c74', big: ['treed', 'tree1', 'tree2', 'rock2', 'woodpile'], deco: ['planty', 'plantg', 'mush', 'flower'] },
  gef_fild10: { type: 'field', base: '3aa7b3b2', path: '2fc1e1db', big: ['treed', 'pine0', 'dead0', 'rock1', 'woodpile', 'flag'], deco: ['plantg', 'bonfire', 'mushb'], dark: .08 },
  abyss_01: { type: 'field', base: '19f10664', path: '2031f67d', big: ['tree1', 'rock0', 'treed', 'crystal', 'rock1'], deco: ['planto', 'flower', 'plantr'], dark: .16, tint: '80,60,160' },
  prt_sewb1: { type: 'dungeon', base: '4fa279e5', path: '14c593f8', wall: '659d2020', big: ['colg', 'cobg', 'woodbox', 'steelbox'], deco: ['mushb', 'rubble'], dark: .3, tint: '20,50,80' },
  mjo_dun01: { type: 'dungeon', base: '1acde2b3', path: '0eb3d443', wall: '7a11945a', big: ['rock1', 'rock2', 'woodpile', 'crystal', 'steelbox'], deco: ['rubble', 'mush'], dark: .28, tint: '50,30,10' },
  treasure01: { type: 'dungeon', base: '6299cb3e', path: '7a2dfd89', wall: '0bfb80c7', big: ['woodbox', 'woodbox', 'steelbox', 'flag', 'woodpile'], deco: ['rubble'], dark: .28, tint: '20,40,60' },
  pay_dun01: { type: 'dungeon', base: 'c3ed4320', path: '3990ce48', wall: 'a67a0be2', big: ['dead0', 'dead1', 'tomb', 'rock1'], deco: ['mushb', 'mush', 'rubble', 'bonfire'], dark: .32, tint: '30,20,50' },
  orcsdun01: { type: 'dungeon', base: '2fc1e1db', path: 'eec2c2ba', wall: '7651b6e7', big: ['rock2', 'flag', 'woodpile', 'rock1', 'woodbox'], deco: ['bonfire', 'rubble', 'mush'], dark: .26, tint: '60,30,0' },
  in_sphinx3: { type: 'dungeon', base: '6694f56f', path: 'dff291c0', wall: '3f60e40a', big: ['cols', 'cobs', 'cols', 'gargoyle', 'statue'], deco: ['rubble', 'bonfire'], dark: .2, tint: '70,45,0' },
  c_tower1: { type: 'dungeon', base: '6d58131e', path: '9e6c6a3e', wall: 'a10302ba', big: ['colg', 'seal', 'cobg', 'steelbox'], deco: ['rubble', 'flower'], dark: .2, tint: '20,60,50' },
  gl_cas01: { type: 'dungeon', base: 'a702b01f', path: 'c0a578b9', wall: '90f75ab6', big: ['cold', 'cobd', 'cold', 'statue', 'gargoyle', 'fence'], deco: ['rubble', 'bonfire', 'tomb'], dark: .34, tint: '10,50,70' },
  juperos_01: { type: 'dungeon', base: 'f90bd4d0', path: '20aa1562', wall: 'fc8013da', big: ['seal', 'rune', 'steelbox', 'cobg'], deco: ['rubble', 'crystal'], dark: .26, tint: '20,40,90' },
  lhz_dun01: { type: 'dungeon', base: '098f8e38', path: 'e29d9947', wall: '8eb10a93', big: ['colg', 'steelbox', 'cobg', 'statue'], deco: ['rubble'], dark: .24, tint: '30,40,70' },
};
// 擋路半徑（腳底）；沒列的 16
const BLOCK_R = { tree0: 15, tree1: 15, tree2: 15, treed: 15, pine0: 14, pine1: 14, dead0: 13, dead1: 13, redtree: 24, rock0: 34, rock1: 34, rock2: 34, seal: 34, rune: 26, colg: 28, cols: 28, cold: 28, cobg: 28, cobs: 28, cobd: 28, woodbox: 24, steelbox: 26, woodpile: 30, fence: 44, tomb: 26, crystal: 18, statue: 16, gargoyle: 18, flag: 14 };
const WALL_H = 74;   // 牆高（像素）

function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function make(mapId, seed) {
  const T = THEMES[mapId] || THEMES.prt_fild08, r = rng(seed);
  const walk = new Uint8Array(MW * MH).fill(1), props = [], walls = [], cx = W / 2, cy = H / 2;
  const put = (k, x, y, solid) => { props.push({ k, x: Math.round(x), y: Math.round(y), s: 0.88 + r() * 0.26, f: r() < 0.5 }); if (solid) disc(x, y, BLOCK_R[k] || 16); };
  // 擋路的橢圓：縱向壓扁（斜俯視）
  function disc(x, y, rad) { const ry = rad * 0.6; for (let j = Math.floor((y - ry) / CELL); j <= (y + ry) / CELL; j++) for (let i = Math.floor((x - rad) / CELL); i <= (x + rad) / CELL; i++) { if (i < 0 || j < 0 || i >= MW || j >= MH) continue; const dx = ((i + .5) * CELL - x) / rad, dy = ((j + .5) * CELL - y) / ry; if (dx * dx + dy * dy <= 1.1) walk[j * MW + i] = 0; } }
  function rect(x, y, w, h) { for (let j = Math.floor(y / CELL); j < (y + h) / CELL; j++) for (let i = Math.floor(x / CELL); i < (x + w) / CELL; i++) if (i >= 0 && j >= 0 && i < MW && j < MH) walk[j * MW + i] = 0; }
  const wall = (x, y, w, h) => { walls.push({ x, y, w, h }); rect(x, y, w, h); };
  const far = (x, y, d) => Math.hypot(x - cx, y - cy) > d && props.every(p => !BLOCK_R[p.k] || Math.hypot(p.x - x, (p.y - y) * 1.3) > 105) && walls.every(q => x < q.x - 70 || x > q.x + q.w + 70 || y < q.y - 90 || y > q.y + q.h + 90);
  const pickOf = a => a[Math.floor(r() * a.length)];
  // 小徑：穿過中央的幾條彎路
  const paths = [];
  for (let k = 0, a0 = r() * 6.28; k < 3; k++) {
    const a = a0 + k * 2.1 + (r() - .5) * .5, pts = [[cx, cy]]; let x = cx, y = cy, b = a;
    for (let i = 0; i < 9; i++) { b += (r() - .5) * .9; b = a + (b - a) * .7; x += Math.cos(b) * 190; y += Math.sin(b) * 160; pts.push([x, y]); }
    paths.push({ pts, w: 46 + r() * 34 });
  }
  if (T.type === 'field') {
    const E = 100;   // 邊界：一整圈樹
    rect(0, 0, W, E + 30); rect(0, H - 170, W, 170);   // 下緣留寬一點，樹冠才不會蓋住走得到的地方
    rect(0, 0, E, H); rect(W - E, 0, E, H);
    const trees = T.big.filter(k => /tree|pine|dead/.test(k));
    for (let x = 0; x <= W; x += 74) for (const y of [E * .55, E * 1.25, H + 46, H - 8]) props.push({ k: pickOf(trees), x: Math.round(x + (r() - .5) * 50), y: Math.round(y + (r() - .5) * 24), s: .95 + r() * .25, f: r() < .5 });
    for (let y = E * 1.6; y <= H - 70; y += 62) for (const x of [30, 84, W - 84, W - 30]) props.push({ k: pickOf(trees), x: Math.round(x + (r() - .5) * 34), y: Math.round(y + (r() - .5) * 30), s: .9 + r() * .25, f: r() < .5 });
    for (let c = 0, tries = 0; c < 15 && tries < 200; tries++) {
      const x = 260 + r() * (W - 520), y = 290 + r() * (H - 520); if (!far(x, y, 260)) continue; c++;
      const n = 1 + Math.floor(r() * 4), kind = pickOf(T.big);
      for (let i = 0; i < n; i++) put(/tree|pine|dead/.test(kind) ? pickOf(trees) : i ? pickOf(T.big) : kind, x + (i ? (r() - .5) * 190 : 0), y + (i ? (r() - .5) * 130 : 0), true);
    }
  } else {
    const E = 80;
    wall(0, 0, W, E + 60); wall(0, H - E, W, E); wall(0, E + 60, E, H - E * 2 - 60); wall(W - E, E + 60, E, H - E * 2 - 60);
    for (let c = 0, tries = 0; c < 9 && tries < 260; tries++) {
      const lie = r() < .6, w = CELL * Math.round(lie ? 9 + r() * 9 : 4 + r() * 2), h = CELL * Math.round(lie ? 3 + r() : 7 + r() * 7);
      const x = CELL * Math.round((220 + r() * (W - 440 - w)) / CELL), y = CELL * Math.round((330 + r() * (H - 640 - h)) / CELL);
      if (Math.hypot(Math.max(x - cx, 0, cx - x - w), Math.max(y - cy, 0, cy - y - h)) < 250) continue;
      if (walls.slice(4).some(q => x < q.x + q.w + 170 && x + w > q.x - 170 && y < q.y + q.h + 190 && y + h > q.y - 190)) continue;
      wall(x, y, w, h); c++;
    }
    for (let c = 0, tries = 0; c < 20 && tries < 260; tries++) { const x = 150 + r() * (W - 300), y = 230 + r() * (H - 370); if (!far(x, y, 230)) continue; c++; put(pickOf(T.big), x, y, true); }
  }
  for (let c = 0; c < (T.type === 'field' ? 60 : 30); c++) { const x = 130 + r() * (W - 260), y = 190 + r() * (H - 300); if (walk[Math.floor(y / CELL) * MW + Math.floor(x / CELL)]) put(pickOf(T.deco), x, y, false); }
  // 從中央走不到的地方一律當成不能走
  const seen = new Uint8Array(MW * MH), st = [Math.floor(cy / CELL) * MW + Math.floor(cx / CELL)]; seen[st[0]] = 1;
  while (st.length) { const q = st.pop(), x = q % MW; for (const j of [x ? q - 1 : -1, x < MW - 1 ? q + 1 : -1, q - MW, q + MW]) if (j >= 0 && j < seen.length && walk[j] && !seen[j]) { seen[j] = 1; st.push(j); } }
  props.sort((a, b) => a.y - b.y);
  return { mapId, seed, theme: T, w: W, h: H, cell: CELL, mw: MW, mh: MH, walk: seen, props, walls, paths, cx, cy, wallH: WALL_H };
}
root.ExpArena = { make, THEMES, CELL };
if (typeof module !== 'undefined' && module.exports) module.exports = root.ExpArena;
})(typeof window !== 'undefined' ? window : globalThis);
