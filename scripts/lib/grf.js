/* 唯讀官方 GRF（0x200 版、zlib 壓縮；加密的條目回傳 null）。
   open(檔案) → { has(名稱), read(名稱) }；名稱不分大小寫，路徑用反斜線，例如 data\prontera.gnd */
const fs = require('fs');
const zlib = require('zlib');

function open(file) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(46);
  fs.readSync(fd, head, 0, 46, 0);
  if (head.toString('latin1', 0, 15) !== 'Master of Magic' || head.readUInt32LE(42) !== 0x200) throw new Error('不支援的 GRF：' + file);
  const tableOff = head.readUInt32LE(30) + 46;
  const count = head.readUInt32LE(38) - head.readUInt32LE(34) - 7;
  const th = Buffer.alloc(8);
  fs.readSync(fd, th, 0, 8, tableOff);
  const comp = Buffer.alloc(th.readUInt32LE(0));
  fs.readSync(fd, comp, 0, comp.length, tableOff + 8);
  const table = zlib.inflateSync(comp);
  const dec = new TextDecoder('euc-kr');
  const entries = new Map();
  let p = 0;
  for (let i = 0; i < count && p < table.length; i++) {
    let e = p;
    while (table[e]) e++;
    const name = dec.decode(table.subarray(p, e));
    p = e + 1;
    entries.set(name.toLowerCase(), { size: table.readUInt32LE(p + 4), flags: table[p + 12], off: table.readUInt32LE(p + 13) + 46 });
    p += 17;
  }
  return {
    entries,
    has: n => entries.has(n.toLowerCase()),
    read(n) {
      const x = entries.get(n.toLowerCase());
      if (!x || (x.flags & 6)) return null;   // 2、4＝DES 加密
      const buf = Buffer.alloc(x.size);
      fs.readSync(fd, buf, 0, x.size, x.off);
      return zlib.inflateSync(buf);
    },
  };
}

/* 讀地面檔（.gnd）：回傳 { textures: [名稱], topCount: [每張材質當頂面的格數] } */
function parseGnd(buf) {
  if (buf.toString('latin1', 0, 4) !== 'GRGN') return null;
  const w = buf.readUInt32LE(6), h = buf.readUInt32LE(10);
  const nTex = buf.readUInt32LE(18), nameLen = buf.readUInt32LE(22);
  const dec = new TextDecoder('euc-kr');
  const textures = [];
  let p = 26;
  for (let i = 0; i < nTex; i++) {
    const s = buf.subarray(p, p + nameLen);
    const z = s.indexOf(0);
    textures.push(dec.decode(z < 0 ? s : s.subarray(0, z)));
    p += nameLen;
  }
  const nLm = buf.readUInt32LE(p), lw = buf.readUInt32LE(p + 4), lh = buf.readUInt32LE(p + 8), lc = buf.readUInt32LE(p + 12);
  p += 16 + nLm * lw * lh * lc * 4;
  const nSurf = buf.readUInt32LE(p);
  p += 4;
  const surfTex = [];
  for (let i = 0; i < nSurf; i++) { surfTex.push(buf.readInt16LE(p + 32)); p += 40; }
  const topCount = new Array(nTex).fill(0);
  const grid = new Int16Array(w * h).fill(-1);   // 每格頂面的材質索引（-1＝沒有頂面）
  for (let i = 0; i < w * h && p + 28 <= buf.length; i++) {
    const top = buf.readInt32LE(p + 16);
    const t = top >= 0 ? surfTex[top] : -1;
    if (t >= 0 && t < nTex) { topCount[t]++; grid[i] = t; }
    p += 28;
  }
  return { textures, topCount, w, h, grid };
}

// 地圖格子檔（.gat）：每格能不能走（type 0＝可走）。解析度是地面檔的 2 倍
function parseGat(buf) {
  if (!buf || buf.toString('latin1', 0, 4) !== 'GRAT') return null;
  const w = buf.readUInt32LE(6), h = buf.readUInt32LE(10);
  const walk = new Uint8Array(w * h);
  for (let i = 0, p = 14; i < w * h && p + 20 <= buf.length; i++, p += 20) walk[i] = buf.readUInt32LE(p + 16) === 0 ? 1 : 0;
  return { w, h, walk };
}

module.exports = { open, parseGnd, parseGat };
