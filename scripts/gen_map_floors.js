/* 地圖背景改用官方地板材質（使用者 2026-12-05）。
   讀官方用戶端的 GRF：每張地圖的地面檔（data\<地圖>.gnd）統計哪張材質當頂面的格數最多＝主要地板，
   排除牆角／過渡片（黑色或洋紅色比例高的），取第一張合格的。
   輸出 images/maps/grf_floor/<編號>.jpg（256×256，畫面上平鋪；同一張材質只存一份）
   與 js/map_floors_grf.js（MAP_FLOOR_GRF：地圖 → 編號）；對不到的地圖維持 data.js 的 mapFloorOf。
   node scripts/gen_map_floors.js <用戶端資料夾>（或設環境變數 RO_CLIENT_DIR；不寫預設值，免得本機路徑進版本紀錄） */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Jimp } = require('jimp');
const { loadGameData, ROOT } = require('./lib/game_data');
const { open, parseGnd } = require('./lib/grf');

const CLIENT = process.argv[2] || process.env.RO_CLIENT_DIR;
if (!CLIENT) { console.error('用法：node scripts/gen_map_floors.js <官方用戶端資料夾>（或設 RO_CLIENT_DIR）'); process.exit(1); }
const GRFS = ['data.grf', 'Ro.grf', 'rdata.grf'].map(f => path.join(CLIENT, f)).filter(f => fs.existsSync(f)).map(open);
const OUT_DIR = path.join(ROOT, 'images', 'maps', 'grf_floor');
const B = String.fromCharCode(92);   // GRF 路徑的反斜線
const read = n => { for (const g of GRFS) { const b = g.read(n); if (b) return b; } return null; };
const BAD_RATIO = 0.04;   // 黑／洋紅像素超過 4% 就當成牆角或過渡片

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
        if (bad / (d.length / 4) <= BAD_RATIO) {
          id = crypto.createHash('sha1').update(name.toLowerCase()).digest('hex').slice(0, 10);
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
  for (const m of MAPS) {
    const gnd = read('data' + B + m.id.toLowerCase() + '.gnd');
    const info = gnd && parseGnd(gnd);
    if (!info) { missing.push(m.id); continue; }
    const order = info.textures.map((t, i) => [t, info.topCount[i]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    let id = null;
    for (const [t] of order.slice(0, 6)) { id = await texId(t); if (id) break; }
    if (id) out[m.id] = id; else missing.push(m.id);
  }
  const body = `/* 自動產生：scripts/gen_map_floors.js（使用者 2026-12-05）。不要手改。
   地圖 → 官方地板材質（images/maps/grf_floor/<編號>.jpg）；沒列到的地圖用 data.js 的 mapFloorOf。 */
const MAP_FLOOR_GRF = ${JSON.stringify(out)};
`;
  fs.writeFileSync(path.join(ROOT, 'js', 'map_floors_grf.js'), body);
  const used = new Set(Object.values(out));
  console.log(`地圖 ${MAPS.length} 張：用官方地板 ${Object.keys(out).length}、沒有 ${missing.length}；材質 ${used.size} 張`);
  console.log('沒有的：' + missing.join(', '));
}
main().catch(e => { console.error(e); process.exit(1); });
