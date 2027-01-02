/* 野外的地圖裝飾與小地圖（使用者 2026-12-12：手機上戰鬥畫面太空，要更像一張完整的地圖）。
   只在地圖怪物族群模式（engine.js 的 state.mobField）畫：
   - 裝飾：照世界座標用固定亂數撒草叢、花、樹、石頭、水窪等，同一張圖每次進來長得一樣，走路時跟背景一起捲。
   - 邊緣：族群範圍外面變暗，外圈撒一排樹（草地）或岩石（其他），看得出地圖到哪裡結束。
   - 小地圖：族群範圍、還活著的怪（主動怪紅、★ 金、其他灰）、自己、畫面範圍。點一下收起來。
   圖都是程式畫的 SVG，不用另外的素材檔。 */

const DECO_CHUNK = 3;          // 每 3×3 格一個抽籤格
const DECO_EDGE_RING = 2;      // 族群範圍外幾個抽籤格畫成邊界
const DECO_MAX = 160;          // 畫面上最多幾個裝飾（遠視野＋手機直立時夠用）

const decoSvg = body => 'url("data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'>${body}</svg>`) + '")';
const DECO_ART = {
  tuft: { w: 1.2, up: 1, img: decoSvg(`<g fill='none' stroke-linecap='round' stroke-width='2.6'>
    <path d='M20 38 Q17 24 10 12' stroke='#4e7a2f'/><path d='M20 38 Q23 22 30 8' stroke='#6f9e42'/>
    <path d='M20 38 Q15 28 5 24' stroke='#3f6a26'/><path d='M20 38 Q25 28 35 22' stroke='#5f8f3a'/>
    <path d='M20 38 V14' stroke='#86b552'/></g>`) },
  flowers: { w: 1.2, up: 1, img: decoSvg(`<g fill='none' stroke='#4e7a2f' stroke-width='2' stroke-linecap='round'>
    <path d='M12 38 Q12 28 10 22'/><path d='M22 38 Q22 26 24 18'/><path d='M30 38 Q30 30 32 26'/></g>
    <circle cx='10' cy='20' r='4' fill='#f3e27a'/><circle cx='24' cy='16' r='4.5' fill='#f2a0c4'/><circle cx='32' cy='24' r='3.5' fill='#fff'/>
    <circle cx='10' cy='20' r='1.5' fill='#c98a2a'/><circle cx='24' cy='16' r='1.6' fill='#c25a86'/><circle cx='32' cy='24' r='1.3' fill='#e0c040'/>`) },
  bush: { w: 1.6, up: 1, img: decoSvg(`<ellipse cx='20' cy='36' rx='16' ry='4' fill='rgba(0,0,0,.35)'/>
    <circle cx='12' cy='26' r='9' fill='#3c6a2a'/><circle cx='28' cy='26' r='9' fill='#3c6a2a'/><circle cx='20' cy='19' r='11' fill='#4a7d33'/>
    <circle cx='16' cy='16' r='4' fill='#6a9c48' opacity='.7'/><circle cx='26' cy='23' r='3' fill='#6a9c48' opacity='.6'/>`) },
  tree: { w: 2.7, up: 1, img: decoSvg(`<ellipse cx='20' cy='37' rx='13' ry='3' fill='rgba(0,0,0,.35)'/>
    <rect x='17.5' y='22' width='5' height='15' rx='1.5' fill='#6b4a2b'/>
    <circle cx='13' cy='18' r='9' fill='#2f5a24'/><circle cx='27' cy='18' r='9' fill='#2f5a24'/><circle cx='20' cy='11' r='10' fill='#3d6e2d'/>
    <circle cx='16' cy='8' r='4' fill='#5d8f43' opacity='.7'/><circle cx='26' cy='15' r='3' fill='#5d8f43' opacity='.5'/>`) },
  pine: { w: 2.4, up: 1, img: decoSvg(`<ellipse cx='20' cy='37' rx='10' ry='2.5' fill='rgba(0,0,0,.35)'/>
    <rect x='18' y='29' width='4' height='8' fill='#5a3d24'/>
    <path d='M20 2 L31 16 H9 Z' fill='#2c5a3a'/><path d='M20 9 L34 24 H6 Z' fill='#2a5436'/><path d='M20 16 L36 31 H4 Z' fill='#274e33'/>
    <path d='M20 2 L25 8 H15 Z M14 20 H26 L20 15 Z' fill='#f2f6fa' opacity='.85'/>`) },
  rock: { w: 1.6, up: 1, img: decoSvg(`<ellipse cx='20' cy='35' rx='15' ry='4' fill='rgba(0,0,0,.35)'/>
    <path d='M6 34 L9 20 L18 12 L30 15 L35 27 L32 34 Z' fill='#7d7a72'/>
    <path d='M9 20 L18 12 L30 15 L22 21 Z' fill='#a29e94'/><path d='M22 21 L30 15 L35 27 L32 34 Z' fill='#5f5c56'/>`) },
  rockDark: { w: 1.8, up: 1, img: decoSvg(`<ellipse cx='20' cy='35' rx='15' ry='4' fill='rgba(0,0,0,.4)'/>
    <path d='M5 34 L8 18 L17 10 L29 13 L36 26 L33 34 Z' fill='#54504a'/>
    <path d='M8 18 L17 10 L29 13 L21 20 Z' fill='#6e6961'/><path d='M21 20 L29 13 L36 26 L33 34 Z' fill='#3e3b37'/>`) },
  pebbles: { w: 1.2, up: 0, img: decoSvg(`<ellipse cx='12' cy='22' rx='5' ry='3.5' fill='#8a867c'/><ellipse cx='25' cy='18' rx='4' ry='3' fill='#9a968b'/>
    <ellipse cx='22' cy='28' rx='6' ry='4' fill='#77736a'/><ellipse cx='12' cy='21' rx='2.5' ry='1.4' fill='#b4afa4'/>`) },
  dryTuft: { w: 1.2, up: 1, img: decoSvg(`<g fill='none' stroke-linecap='round' stroke-width='2.2'>
    <path d='M20 38 Q16 26 8 16' stroke='#a08a52'/><path d='M20 38 Q24 24 32 12' stroke='#b89d5e'/>
    <path d='M20 38 Q14 30 4 28' stroke='#8c7646'/><path d='M20 38 V18' stroke='#c4ab6c'/></g>`) },
  puddle: { w: 2.2, up: 0, img: decoSvg(`<ellipse cx='20' cy='20' rx='18' ry='9' fill='rgba(30,45,70,.55)'/>
    <ellipse cx='14' cy='17' rx='6' ry='2' fill='rgba(170,200,235,.35)'/>`) },
  crack: { w: 2, up: 0, img: decoSvg(`<path d='M4 22 L12 19 L17 24 L25 17 L31 21 L37 15 M17 24 L19 31 M25 17 L27 10' fill='none'
    stroke='rgba(0,0,0,.45)' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/>`) },
  moss: { w: 2, up: 0, img: decoSvg(`<circle cx='14' cy='20' r='8' fill='rgba(80,120,50,.45)'/><circle cx='24' cy='22' r='9' fill='rgba(70,110,45,.4)'/>
    <circle cx='20' cy='15' r='6' fill='rgba(100,140,60,.35)'/>`) },
  bones: { w: 1.4, up: 0, img: decoSvg(`<g stroke='#e8e0c8' stroke-width='3' stroke-linecap='round'><path d='M8 26 L30 16'/><path d='M12 14 L28 28'/></g>
    <g fill='#e8e0c8'><circle cx='7' cy='25' r='2.6'/><circle cx='31' cy='15' r='2.6'/><circle cx='11' cy='13' r='2.4'/><circle cx='29' cy='29' r='2.4'/></g>`) },
  snowLump: { w: 1.8, up: 0, img: decoSvg(`<ellipse cx='20' cy='22' rx='16' ry='7' fill='rgba(255,255,255,.55)'/>
    <ellipse cx='16' cy='19' rx='8' ry='3' fill='rgba(255,255,255,.6)'/>`) },
  patchDark: { w: 7, up: 0, css: 'radial-gradient(closest-side, rgba(0,0,0,.22), rgba(0,0,0,0))' },
  patchLight: { w: 6, up: 0, css: 'radial-gradient(closest-side, rgba(255,240,200,.12), rgba(255,240,200,0))' },
};
// 每種地形撒什麼、多常見（權重），edge＝邊界那一圈用的
const DECO_THEMES = {
  green: { p: 0.55, pick: { tuft: 6, flowers: 3, bush: 2, tree: 0.7, rock: 1, pebbles: 1, patchDark: 2, patchLight: 1.5 }, edge: ['tree', 'tree', 'bush'] },
  sand:  { p: 0.4, pick: { dryTuft: 4, rock: 3, pebbles: 3, bones: 0.5, patchDark: 2, patchLight: 2 }, edge: ['rock', 'rock', 'rockDark'] },
  snow:  { p: 0.4, pick: { snowLump: 3, rock: 2, pine: 1.2, pebbles: 1, patchLight: 2, patchDark: 1 }, edge: ['pine', 'pine', 'rock'] },
  rock:  { p: 0.45, pick: { rockDark: 3, rock: 1, pebbles: 3, puddle: 1, crack: 2, patchDark: 2.5 }, edge: ['rockDark', 'rockDark', 'rock'] },
  stone: { p: 0.4, pick: { crack: 3, moss: 2, pebbles: 2, puddle: 1.2, patchDark: 2.5, patchLight: 1 }, edge: ['rockDark', 'rockDark', 'rock'] },
};
function decoTheme(mapId) {
  const f = typeof mapFloorOf === 'function' ? mapFloorOf(mapId) : null;
  if (f === 'grass' || f === 'meadow') return 'green';
  if (f === 'desert') return 'sand';
  if (f === 'snow') return 'snow';
  if (f === 'cave' || f === 'cave_rock' || f === 'ashen_rock' || f === 'rocky') return 'rock';
  if (f) return 'stone';
  const sc = typeof mapSceneryOf === 'function' ? mapSceneryOf(mapId) : 'field';
  return sc === 'cave' ? 'rock' : sc === 'desert' ? 'sand' : 'green';
}
// 固定亂數：同一張圖、同一個抽籤格每次都抽到一樣的東西
function decoHash(seed, i, j, k) {
  let h = (seed ^ Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k || 0, 2246822519)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function decoSeed(mapId) {
  let h = 2166136261;
  for (let i = 0; i < mapId.length; i++) h = Math.imul(h ^ mapId.charCodeAt(i), 16777619);
  return h >>> 0;
}
function decoPickWeighted(table, r) {
  let sum = 0;
  for (const k in table) sum += table[k];
  let x = r * sum;
  for (const k in table) { x -= table[k]; if (x <= 0) return k; }
  return Object.keys(table)[0];
}
const decoPool = new Map();   // key → 元素
let decoLayer = null, decoEdge = null, decoMapKey = '';
function decoEnsureLayers(scene) {
  if (decoLayer && decoLayer.parentNode === scene) return;
  decoLayer = document.createElement('div');
  decoLayer.id = 'bf-deco';
  scene.insertBefore(decoLayer, scene.firstChild);
  decoEdge = document.createElement('div');
  decoEdge.id = 'bf-deco-edge';
  decoLayer.appendChild(decoEdge);
  decoPool.clear();
}
let decoViewKey = '';
function decoClear() {
  decoViewKey = '';
  decoPool.forEach(el => el.remove());
  decoPool.clear();
  if (decoEdge) decoEdge.style.display = 'none';
}
/* 每幀呼叫（layoutBattlefieldInner）。view＝補間後的玩家世界座標，origin＝玩家在畫面上的位置（%） */
function syncFieldDeco(view, origin) {
  const scene = document.getElementById('battle-scene');
  if (!scene || !state) return;
  decoEnsureLayers(scene);
  const F = state.mobField;
  const on = !!(F && F.mapId === state.mapId && typeof mobFieldOn === 'function' && mobFieldOn(currentMap()) && view);
  decoLayer.style.display = on ? '' : 'none';
  syncMiniMap(on ? F : null, view || bfWorldView);
  if (!on) { if (decoPool.size) decoClear(); return; }
  if (decoMapKey !== F.mapId + ':' + F.cx + ':' + F.cy) { decoClear(); decoMapKey = F.mapId + ':' + F.cx + ':' + F.cy; decoViewKey = ''; }
  const { w: W, h: H } = bfClient(scene);   // 同一幀共用 layoutBattlefield 量好的戰場寬高（js/ui.js）
  const cellPx = W * BF_CELL_X / 100;
  if (!(cellPx > 0)) return;
  // 畫面沒捲動、大小沒變：裝飾位置都一樣，整段跳過（站著打怪時大多如此；手機實測每秒 48ms）
  const viewKey = [view.x.toFixed(3), view.y.toFixed(3), origin.x.toFixed(3), origin.y.toFixed(3), W, H, decoMapKey].join('|');
  if (viewKey === decoViewKey && decoPool.size) return;
  decoViewKey = viewKey;
  const toX = wx => W * (origin.x + (wx - view.x) * BF_CELL_X) / 100;
  const toY = wy => H * (origin.y + (wy - view.y) * BF_CELL_Y) / 100;
  // 畫面四邊的世界座標（多抓 4 格，大的樹不會在邊上突然出現）
  const x0 = view.x - (origin.x / BF_CELL_X) - 4, x1 = view.x + ((100 - origin.x) / BF_CELL_X) + 4;
  const y0 = view.y - (origin.y / BF_CELL_Y) - 2, y1 = view.y + ((100 - origin.y) / BF_CELL_Y) + 6;
  const T = DECO_THEMES[decoTheme(F.mapId)];
  const seed = decoSeed(F.mapId);
  const fx0 = F.cx - F.half, fx1 = F.cx + F.half, fy0 = F.cy - F.half, fy1 = F.cy + F.half;
  const ring = DECO_EDGE_RING * DECO_CHUNK;
  /* 抽籤格用「族群範圍左上角」當原點：世界座標換圖不歸零，直接用的話同一張圖每次進來都長得不一樣。
     族群範圍是照進場的傳點擺的，從同一個入口進來就是同一張圖 */
  const seen = new Set();
  let n = 0;
  for (let i = Math.floor((x0 - fx0) / DECO_CHUNK); i <= Math.floor((x1 - fx0) / DECO_CHUNK) && n < DECO_MAX; i++) {
    for (let j = Math.floor((y0 - fy0) / DECO_CHUNK); j <= Math.floor((y1 - fy0) / DECO_CHUNK) && n < DECO_MAX; j++) {
      const wx = fx0 + (i + decoHash(seed, i, j, 1)) * DECO_CHUNK, wy = fy0 + (j + decoHash(seed, i, j, 2)) * DECO_CHUNK;
      const outside = wx < fx0 || wx > fx1 || wy < fy0 || wy > fy1;
      if (outside && (wx < fx0 - ring || wx > fx1 + ring || wy < fy0 - ring || wy > fy1 + ring)) continue;   // 邊界外更遠的就全黑，不畫
      let kind;
      if (outside) kind = T.edge[Math.floor(decoHash(seed, i, j, 3) * T.edge.length)];
      else {
        if (decoHash(seed, i, j, 4) > T.p) continue;
        kind = decoPickWeighted(T.pick, decoHash(seed, i, j, 5));
      }
      const art = DECO_ART[kind];
      const key = i + ',' + j;
      seen.add(key);
      n++;
      let el = decoPool.get(key);
      if (!el || el._kind !== kind) {
        if (el) el.remove();
        el = document.createElement('div');
        el.className = 'bf-deco' + (art.up ? ' up' : '');
        el._kind = kind;
        el.style.backgroundImage = art.css || art.img;
        el._sz = art.w * (0.75 + decoHash(seed, i, j, 6) * 0.5);
        el._flip = decoHash(seed, i, j, 7) < 0.5;
        decoLayer.appendChild(el);
        decoPool.set(key, el);
      }
      const w = el._sz * cellPx;
      const h = art.css ? w * 0.5 : w;   // 地面的斑塊壓扁成斜看的橢圓
      el.style.width = w.toFixed(1) + 'px';
      el.style.height = h.toFixed(1) + 'px';
      el.style.transform = `translate(${(toX(wx) - w / 2).toFixed(1)}px, ${(toY(wy) - (art.up ? h : h / 2)).toFixed(1)}px)${el._flip ? ' scaleX(-1)' : ''}`;
      el.style.zIndex = art.up ? String(Math.round(toY(wy))) : '0';
    }
  }
  decoPool.forEach((el, key) => { if (!seen.has(key)) { el.remove(); decoPool.delete(key); } });
  // 邊界：族群範圍外面變暗（box-shadow 撐出去，裡面透明）
  const L = toX(fx0), R = toX(fx1), Tp = toY(fy0), B = toY(fy1);
  decoEdge.style.display = '';
  decoEdge.style.transform = `translate(${L.toFixed(1)}px, ${Tp.toFixed(1)}px)`;
  decoEdge.style.width = Math.max(0, R - L).toFixed(1) + 'px';
  decoEdge.style.height = Math.max(0, B - Tp).toFixed(1) + 'px';
  decoEdge.style.setProperty('--edge-fade', (cellPx * 2.5).toFixed(1) + 'px');
}

/* ---------- 小地圖 ---------- */
const MINIMAP_PX = 100;
const MINIMAP_OFF_KEY = 'ro_minimap_off';
let miniMapEl = null, miniMapAt = 0;
function miniMapOff() {
  try { return localStorage.getItem(MINIMAP_OFF_KEY) === '1'; } catch (e) { return false; }
}
function toggleMiniMap() {
  try { localStorage.setItem(MINIMAP_OFF_KEY, miniMapOff() ? '0' : '1'); } catch (e) { /* 存不了就不切 */ }
  miniMapAt = 0;
}
/* 原作小地圖當底圖（images/minimap/<id>.webp，scripts/gen_minimaps.py 產生）。
   MINIMAP_BOX[id]＝圖裡有地圖內容的那塊（0～1）：野外把族群範圍、城鎮把可走範圍照比例對上去。
   位置只是比例換算，不判斷能不能走（使用者 2026-12-12：障礙物不用做，有「在哪裡」的感覺就好） */
const miniMapImgs = {};
function miniMapImg(mapId) {
  if (typeof MINIMAP_BOX === 'undefined' || !MINIMAP_BOX[mapId]) return null;
  let im = miniMapImgs[mapId];
  if (!im) {
    im = miniMapImgs[mapId] = new Image();
    im.onload = () => { miniMapAt = 0; };
    im.src = 'images/minimap/' + mapId + '.webp';
  }
  return im.complete && im.naturalWidth ? im : null;
}
// 範圍換算跟傳點共用 engine.js 的 mapAreaBounds
function miniMapArea(F) { return typeof mapAreaBounds === 'function' ? mapAreaBounds() : null; }
function syncMiniMap(F, view) {
  const scene = document.getElementById('battle-scene');
  if (!scene) return;
  if (!miniMapEl || miniMapEl.parentNode !== scene) {
    miniMapEl = document.createElement('div');
    miniMapEl.id = 'bf-minimap';
    miniMapEl.title = '小地圖：點一下收起／展開';
    miniMapEl.innerHTML = `<canvas width="${MINIMAP_PX * 2}" height="${MINIMAP_PX * 2}"></canvas><span class="mm-btn">🗺</span>`;
    miniMapEl.addEventListener('click', e => { e.stopPropagation(); toggleMiniMap(); });
    scene.appendChild(miniMapEl);
  }
  const area = view ? miniMapArea(F) : null;
  const show = !!area && document.body.classList.contains('manual-drawer') === false;
  miniMapEl.style.display = show ? '' : 'none';
  miniMapEl.classList.toggle('mm-on', show);
  if (!show) return;
  const off = miniMapOff();
  miniMapEl.classList.toggle('off', off);
  if (off) return;
  const now = performance.now();
  if (now - miniMapAt < 200) return;   // 一秒畫 5 次就夠
  miniMapAt = now;
  const cv = miniMapEl.querySelector('canvas');
  const g = cv.getContext('2d');
  const S = cv.width;
  const img = miniMapImg(state.mapId);
  const box = img ? MINIMAP_BOX[state.mapId] : [0.06, 0.06, 0.94, 0.94];
  const bx0 = box[0] * S, by0 = box[1] * S, bw = (box[2] - box[0]) * S, bh = (box[3] - box[1]) * S;
  const mx = wx => bx0 + (wx - area.x0) / (area.x1 - area.x0) * bw;
  const my = wy => by0 + (wy - area.y0) / (area.y1 - area.y0) * bh;
  g.clearRect(0, 0, S, S);
  g.fillStyle = 'rgba(10, 12, 18, .6)';
  g.fillRect(0, 0, S, S);
  if (img) {
    g.drawImage(img, 0, 0, S, S);
    g.fillStyle = 'rgba(0, 0, 0, .18)';   // 壓暗一點，點才看得清楚
    g.fillRect(0, 0, S, S);
  } else {
    g.strokeStyle = 'rgba(212, 175, 55, .55)';
    g.lineWidth = 2;
    g.strokeRect(bx0, by0, bw, bh);
  }
  // 畫面範圍
  if (typeof VIEW_CELLS !== 'undefined' && VIEW_CELLS) {
    g.strokeStyle = 'rgba(255, 255, 255, .5)';
    g.lineWidth = 1.5;
    g.strokeRect(mx(view.x - VIEW_CELLS.x), my(view.y - VIEW_CELLS.up),
      mx(view.x + VIEW_CELLS.x) - mx(view.x - VIEW_CELLS.x), my(view.y + VIEW_CELLS.down) - my(view.y - VIEW_CELLS.up));
  }
  const dot = (x, y, r, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(0, 0, 0, .7)';
    g.stroke();
  };
  if (area.town) {
    // 城鎮：NPC 小黃點，正要走去的那個亮一點
    (typeof townNpcList === 'function' ? townNpcList(area.L) : area.L.npcs).forEach(n => {
      const tgt = state.townTarget === n.id;
      dot(mx(n.x), my(n.y), tgt ? 4.5 : 2.6, tgt ? '#fff27a' : '#e8c44a');
    });
  } else {
    const pri = state.priorityMonsters || {};
    const filt = typeof huntFilterOn === 'function' && huntFilterOn();
    const live = {};
    (state.monsters || []).forEach(m => { if (m.fk && m.hp > 0 && Number.isFinite(m.d)) live[m.fk] = m; });
    F.mobs.forEach(e => {
      if (!e.alive) return;
      const def = MONSTERS[e.defId];
      if (!def) return;
      const m = live[e.k];
      const x = m ? (state.worldX || 0) + m.d * Math.cos(m.a || 0) : e.x;
      const y = m ? (state.worldY || 0) + m.d * Math.sin(m.a || 0) : e.y;
      const star = !!pri[e.defId];
      const aggro = typeof monMove === 'function' && monMove({ defId: e.defId }).aggressive;
      g.globalAlpha = filt && !star && !aggro ? 0.35 : 1;
      const boss = def.isBoss && !mapRoamsBoss(state.mapId, e.defId);
      dot(mx(x), my(y), boss ? 5 : star ? 4 : 3, boss ? '#e05cff' : star ? '#ffd54a' : aggro ? '#ff5a4a' : '#eef0f4');
    });
    g.globalAlpha = 1;
  }
  // 手操：每個出口
  if (typeof mapExits === 'function') mapExits().forEach(e => dot(mx(e.x), my(e.y), 5, '#ffe14a'));
  // 趕路中：要去的那個傳點畫一圈
  const tp = state.travel && state.travel.portal;
  if (tp) {
    g.strokeStyle = '#ffe14a';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(mx(tp.x), my(tp.y), 7, 0, Math.PI * 2);
    g.stroke();
  }
  // 自己
  g.fillStyle = '#5fd0ff';
  g.strokeStyle = '#082030';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(mx(view.x), my(view.y), 5, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}
