/* 地圖背景改用官方地板材質（使用者 2026-12-05）。
   讀官方用戶端的 GRF：每張地圖的地面檔（data\<地圖>.gnd）統計哪張材質當頂面的格數最多＝主要地板，
   排除牆角／過渡片（黑色或洋紅色比例高的），取第一張合格的。
   輸出 images/maps/grf_floor/<編號>.jpg（256×256，畫面上平鋪；同一張材質只存一份）
   與 js/map_floors_grf.js（MAP_FLOOR_GRF：地圖 → 編號）；對不到的地圖維持 data.js 的 mapFloorOf。
   2026-12-06 使用者回報吉芬是草皮、伊斯魯德是碼頭牆壁：改成只算地圖格子檔（.gat）裡「走得到」的格子，
   越靠近地圖中央權重越高（高斯，σ＝半邊長 0.35）；走不到的牆面、海、邊緣不算。
   人工指定放 MAP_FLOOR_PICK（地圖 → 候選名次 1～3 或材質檔名），看對照頁決定。
   加 --review：在 tools/floor_review/ 產生對照頁（每張地圖前 3 名候選＋舊的那張，本機看，不進版本紀錄）。
   node scripts/gen_map_floors.js <用戶端資料夾> [--review]（或設環境變數 RO_CLIENT_DIR；不寫預設值，免得本機路徑進版本紀錄） */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Jimp } = require('jimp');
const { loadGameData, ROOT } = require('./lib/game_data');
const { open, parseGnd, parseGat } = require('./lib/grf');

const ARGS = process.argv.slice(2);
const REVIEW = ARGS.includes('--review');
const CLIENT = ARGS.find(a => !a.startsWith('--')) || process.env.RO_CLIENT_DIR;
// 人工指定（看過對照頁後填）：地圖 → 候選名次（1～3）或材質檔名
const MAP_FLOOR_PICK = {};
if (!CLIENT) { console.error('用法：node scripts/gen_map_floors.js <官方用戶端資料夾>（或設 RO_CLIENT_DIR）'); process.exit(1); }
const GRFS = ['data.grf', 'Ro.grf', 'rdata.grf'].map(f => path.join(CLIENT, f)).filter(f => fs.existsSync(f)).map(open);
const OUT_DIR = path.join(ROOT, 'images', 'maps', 'grf_floor');
const B = String.fromCharCode(92);   // GRF 路徑的反斜線
const read = n => { for (const g of GRFS) { const b = g.read(n); if (b) return b; } return null; };
const BAD_RATIO = 0.04;   // 黑／洋紅像素超過 4% 就當成牆角或過渡片
/* 四張小圖拼成一張的材質（地面檔用 UV 各取一角；平鋪會變成格子花，使用者 2026-12-06 回報斐揚內部）：
   切成四塊比顏色分布（每色 4 階、64 格的分布表），最大兩兩差距 > QUAD_DIFF 就不用。
   門檻附近分不清的用人工名單（材質編號＝檔名）：ATLAS_BAN 當拼接、ATLAS_OK 當正常（冰洞漸層） */
const QUAD_DIFF = 1.05;
const ATLAS_BAN = new Set(['2a41d9894a', 'b51baaafcf', 'f8e33b45c4', 'b1a92c0bc0', '2438105448', '17a2137e55', '15027c65e1']);
const ATLAS_OK = new Set(['b9f0ead7f8']);
function quadDiff(img) {
  const s = img.clone().resize({ w: 64, h: 64 }).bitmap;
  const H = [0, 1, 2, 3].map(() => new Array(64).fill(0));
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const i = (y * 64 + x) * 4;
    H[(y >= 32 ? 2 : 0) + (x >= 32 ? 1 : 0)][(s.data[i] >> 6) * 16 + (s.data[i + 1] >> 6) * 4 + (s.data[i + 2] >> 6)] += 1 / 1024;
  }
  let d = 0;
  for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) d = Math.max(d, H[a].reduce((t, v, k) => t + Math.abs(v - H[b][k]), 0));
  return d;
}

async function main() {
  const { MAPS } = loadGameData();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const texCache = new Map();   // 材質路徑 → 編號或 null（不合格）
  const out = {};
  const missing = [];
  async function texId(name) {
    if (texCache.has(name)) return texCache.get(name);
    let id = null;
    const bmp = read('data' + B + 'texture' + B + name);
    if (bmp) {
      try {
        const img = await Jimp.read(bmp);
        const d = img.bitmap.data;
        let bad = 0;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          if ((r < 12 && g < 12 && b < 12) || (r > 240 && g < 16 && b > 240)) bad++;
        }
        const hid = crypto.createHash('sha1').update(name.toLowerCase()).digest('hex').slice(0, 10);
        const atlas = !ATLAS_OK.has(hid) && (ATLAS_BAN.has(hid) || quadDiff(img) > QUAD_DIFF);
        if (bad / (d.length / 4) <= BAD_RATIO && !atlas) {
          id = hid;
          const file = path.join(OUT_DIR, id + '.jpg');
          if (!fs.existsSync(file)) {
            await img.resize({ w: 256, h: 256 }).write(file, { quality: 80 });
          }
        }
      } catch (e) { /* 讀不了的圖當不合格 */ }
    }
    texCache.set(name, id);
    return id;
  }
  const old = (() => { try { const t = fs.readFileSync(path.join(ROOT, 'js', 'map_floors_grf.js'), 'utf8'); return JSON.parse(/MAP_FLOOR_GRF = (\{.*\});/.exec(t)[1]); } catch (e) { return {}; } })();
  const review = [];
  for (const m of MAPS) {
    const gnd = read('data' + B + m.id.toLowerCase() + '.gnd');
    const info = gnd && parseGnd(gnd);
    if (!info) { missing.push(m.id); continue; }
    const score = floorScores(info, parseGat(read('data' + B + m.id.toLowerCase() + '.gat')));
    const order = info.textures.map((t, i) => [t, score[i]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const cands = [];
    for (const [t, v] of order.slice(0, 10)) { const id = await texId(t); if (id) cands.push({ t, id, v }); if (cands.length >= 3) break; }
    const pick = MAP_FLOOR_PICK[m.id];
    const c = typeof pick === 'number' ? cands[pick - 1] : pick ? cands.find(x => x.t === pick) || { t: pick, id: await texId(pick) } : cands[0];
    if (c && c.id) out[m.id] = c.id; else missing.push(m.id);
    review.push({ m, cands, pick: c && c.id, old: old[m.id] });
  }
  if (REVIEW) await writeReview(review);
  const body = `/* 自動產生：scripts/gen_map_floors.js（使用者 2026-12-05）。不要手改。
   地圖 → 官方地板材質（images/maps/grf_floor/<編號>.jpg）；沒列到的地圖用 data.js 的 mapFloorOf。 */
const MAP_FLOOR_GRF = ${JSON.stringify(out)};
`;
  fs.writeFileSync(path.join(ROOT, 'js', 'map_floors_grf.js'), body);
  const used = new Set(Object.values(out));
  // 沒被選上的候選圖刪掉（--review 時留著給對照頁看；正式產生前再跑一次不加 --review）
  if (!REVIEW) fs.readdirSync(OUT_DIR).forEach(f => { if (f.endsWith('.jpg') && !used.has(f.slice(0, -4))) fs.unlinkSync(path.join(OUT_DIR, f)); });
  console.log(`地圖 ${MAPS.length} 張：用官方地板 ${Object.keys(out).length}、沒有 ${missing.length}；材質 ${used.size} 張`);
  console.log('沒有的：' + missing.join(', '));
}
// 每種材質的分數：走得到的格子，越靠近中央越重；沒有格子檔就退回全圖頂面格數
function floorScores(info, gat) {
  const sc = new Array(info.textures.length).fill(0);
  if (!gat || gat.w < info.w * 2 - 2) { info.topCount.forEach((v, i) => { sc[i] = v; }); return sc; }
  const cx = gat.w / 2, cy = gat.h / 2, s2 = 2 * Math.pow(0.35 * Math.min(gat.w, gat.h) / 2, 2);
  for (let y = 0; y < gat.h; y++) for (let x = 0; x < gat.w; x++) {
    if (!gat.walk[y * gat.w + x]) continue;
    const t = info.grid[Math.floor(y / 2) * info.w + Math.floor(x / 2)];
    if (t >= 0) sc[t] += Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / s2);
  }
  if (!sc.some(v => v > 0)) info.topCount.forEach((v, i) => { sc[i] = v; });
  return sc;
}
// 對照頁：圖片直接連到 images/maps/grf_floor（候選也先存在那裡，沒被選上的產生完會刪掉）
async function writeReview(rows) {
  rows = rows.slice().sort((a, b) => (b.pick !== b.old) - (a.pick !== a.old));   // 這次換掉的排前面
  const nChg = rows.filter(r => r.pick !== r.old).length;
  const dir = path.join(ROOT, 'tools', 'floor_review');
  fs.mkdirSync(dir, { recursive: true });
  // 縮圖直接嵌進頁面（不用開伺服器也看得到）：每張材質一個 CSS class
  const ids = new Set();
  rows.forEach(r => { r.cands.forEach(c => ids.add(c.id)); if (r.old) ids.add(r.old); });
  let css = '';
  for (const id of ids) {
    const f = path.join(OUT_DIR, id + '.jpg');
    if (!fs.existsSync(f)) continue;
    const b = await (await Jimp.read(f)).resize({ w: 96, h: 96 }).getBuffer('image/jpeg', { quality: 70 });
    css += `.t${id}{background-image:url(data:image/jpeg;base64,${b.toString('base64')})}`;
  }
  const img = id => id ? `<i class="t t${id}"></i>` : '<div class="none">無</div>';
  const esc = x => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const html = `<!DOCTYPE html><meta charset="utf-8"><title>地板對照</title>
<style>body{font:14px sans-serif;background:#222;color:#ddd}.r{display:flex;gap:8px;align-items:center;border-bottom:1px solid #444;padding:6px}
.r b{width:220px}.c{text-align:center;font-size:11px}.t,.none{width:96px;height:96px;display:block}.sel .t{outline:3px solid #fc3}${css}.chg{background:#332}</style>
<p>共 ${rows.length} 張，這次換掉 ${nChg} 張（底色較亮、排在前面）。黃框＝現在選的；「舊」＝上一版。要換就跟 Claude 說「地圖 id 用第 N 名」。</p>
${rows.map(r => `<div class="r${r.pick !== r.old ? ' chg' : ''}"><b>${esc(r.m.name)}<br><small>${r.m.id}</small></b>
${r.cands.map((c, i) => `<div class="c${c.id === r.pick ? ' sel' : ''}">${img(c.id)}${i + 1}</div>`).join('')}
<div class="c">${img(r.old)}舊</div></div>`).join(String.fromCharCode(10))}`;
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  console.log('對照頁：tools/floor_review/index.html');
}
main().catch(e => { console.error(e); process.exit(1); });
