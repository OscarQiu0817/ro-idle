/* 怪物掉落統一照 rAthena（使用者 2026-12-19；打得到的怪全部算，含首領與牠們的護衛）。
   node scripts/gen_mob_drops.js            只列出要改幾筆
   node scripts/gen_mob_drops.js --write    寫進 js/data.js（由 MOB_MOVE 供應掉落的怪改 js/mob_move.js）
   怪物、道具一律用官方編號對，不看名稱（以前用名稱對，管理員圓盾與租賃飾品因此混進掉落）。
   - 裝備（武器、防具、飾品）一律照官方機率，不加倍、沒有下限（使用者 2027-01-01：錢太好賺）
   - 素材、消耗品、箭矢最多官方 1.5 倍，本來就比較低的不動（使用者 2027-01-01）；卡片、服飾不動
   - 新增的＝官方機率 ×1.5（緋紅色武器用官方 0.5%；
     現有掉落本來就照官方一倍的首領，新增的也用一倍）
   - 同名但編號不同的換成正確那件，沿用原本機率；官方沒有的一律拿掉；官方有但不掉的只有 SHOP_ONLY
   - 卡片只拿掉官方沒有的，不新增；沒填官方編號的卡片（變異凱美拉等）對不了編號，不動。
     變異系列卡片是使用者指定保留的 */
const fs = require('fs');
const path = require('path');
const { loadGameData, ROOT } = require('./lib/game_data');
const { readYamlBody, loadItemDb } = require('./lib/rathena');

const RENTAL = new Set(['elven_ears_c', 'rosary_c', 'brooch_c', 'glove_c', 'necklace_c', 'ring_c']);
// 商城限定，怪物不掉（使用者 2026-12-19；rAthena 女王甲蟲會掉 50%）
const SHOP_ONLY = new Set(['magic_card_album']);
const SKIP_MOB = new Set(['training_dummy']);

const g = loadGameData('js/cash_shop.js', ['MOB_MOVE', 'MONSTER_CARD_DROPS', 'reachableLootMonsters']);   // 載到公會地下城、護衛與可達怪清單都有為止
const raw = loadGameData();   // 掉落用原始資料：引擎載入後會濾掉卡片
const num = it => Number(it.raId || it.imgId);
const base = s => s.replace(/ \[\d\]$/, '');
const round = x => Math.round(x * 1e6) / 1e6;

const aegisToId = new Map([...loadItemDb().values()].map(it => [String(it.AegisName).toLowerCase(), it.Id]));
const byNum = new Map();
for (const it of Object.values(g.ITEMS)) if (num(it) && it.type !== 'costume' && !byNum.has(num(it))) byNum.set(num(it), it);
const mobs = new Map(readYamlBody('mob_db_re.yml').map(m => [m.Id, m]));
const official = list => {
  const out = new Map();
  for (const d of list || []) { const n = aegisToId.get(String(d.Item).toLowerCase()); if (n) out.set(n, Math.max(d.Rate, out.get(n) || 0)); }
  return out;
};
const newChance = (it, rate, mult) => /^scarlet_/.test(it.id) ? rate / 10000 : Math.min(1, round(rate * mult / 10000));
// 這隻怪現有掉落是官方的幾倍（只看 0.5% 以上的，太低的有下限）
function multOf(drops, off) {
  const l = drops.map(d => { const it = g.ITEMS[d.item], r = it && off.get(num(it)); return r >= 50 && d.chance < 1 ? d.chance / (r / 10000) : 0; }).filter(Boolean).sort((a, b) => a - b);
  return l.length && l[l.length >> 1] < 1.25 ? 1 : LOOT_MAX;
}
const isGear = it => (it.type === 'weapon' || it.type === 'armor') && !g.CARDS[it.id];
const LOOT_MAX = 1.5;
const isCostume = it => it.type === 'costume' || /^\(服飾\)/.test(it.name);
const cardNum = it => { const n = num(it); return n >= 4001 && n !== 5000 ? n : 0; };

const onMap = g.reachableLootMonsters();
const stat = { 怪物: 0, 換成正確版: 0, 移除: 0, 新增: 0, 統一代號: 0, 裝備機率: 0, 素材機率: 0, 卡片: 0 };

function convert(id, drops, full) {
  const m = mobs.get(Number(g.MONSTERS[id].imgId));
  if (!m) return null;
  const off = official(m.Drops), mvp = official(m.MvpDrops);
  const have = new Set(drops.map(d => g.ITEMS[d.item]).filter(Boolean).map(num));
  const missing = [...off.keys()].filter(n => !have.has(n) && byNum.has(n) && !g.CARDS[byNum.get(n).id] && !SHOP_ONLY.has(byNum.get(n).id));
  const out = [], mult = multOf(drops, off);
  for (const d of drops) {
    const it = g.ITEMS[d.item];
    if (SHOP_ONLY.has(d.item)) { stat.移除++; continue; }
    // 同編號同名有兩個代號（小惡魔翅膀：寵物進化只認其中一個）：統一用 byNum 那個
    const same = it && full && !g.CARDS[it.id] && off.has(num(it)) && byNum.get(num(it));
    if (same && same.id !== it.id && same.name === it.name) { out.push({ item: same.id, chance: d.chance }); stat.統一代號++; console.log('統一代號', id, it.id, '→', same.id); continue; }
    if (it && g.CARDS[it.id]) {
      if (full && cardNum(it) && !off.has(cardNum(it))) stat.移除++; else out.push(d);
      continue;
    }
    if (!it || off.has(num(it)) || mvp.has(num(it)) || (!full && !RENTAL.has(it.id))) { out.push(d); continue; }
    const i = missing.findIndex(n => base(byNum.get(n).name) === base(it.name));
    if (i >= 0) { out.push({ item: byNum.get(missing[i]).id, chance: d.chance }); missing.splice(i, 1); stat.換成正確版++; } else stat.移除++;
  }
  if (full) for (const n of missing) { out.push({ item: byNum.get(n).id, chance: newChance(byNum.get(n), off.get(n), mult) }); stat.新增++; }
  // 官方同一隻怪列兩次的裝備，本作只有一筆時機率相加
  if (full) out.forEach((d, i) => {
    const it = g.ITEMS[d.item];
    if (!it || g.CARDS[it.id] || isCostume(it)) return;
    const rates = [m.Drops, m.MvpDrops].map(l => (l || []).filter(x => aegisToId.get(String(x.Item).toLowerCase()) === num(it)).map(x => x.Rate)).find(l => l.length);
    if (!rates) return;
    const rate = round(rates.reduce((a, b) => a + b, 0) / 10000 / out.filter(x => x.item === d.item).length);
    const chance = isGear(it) ? rate : Math.min(d.chance, round(rate * LOOT_MAX));
    if (chance !== d.chance) { out[i] = { item: d.item, chance }; stat[isGear(it) ? '裝備機率' : '素材機率']++; }
  });
  return JSON.stringify(out) === JSON.stringify(drops) ? null : out;
}

const dataFile = path.join(ROOT, 'js/data.js'), moveFile = path.join(ROOT, 'js/mob_move.js');
let data = fs.readFileSync(dataFile, 'utf8'), move = fs.readFileSync(moveFile, 'utf8');
const failed = [];
for (const id of Object.keys(g.MONSTERS)) {
  if (SKIP_MOB.has(id)) continue;
  const mv = g.MOB_MOVE[id] && g.MOB_MOVE[id].drops;
  const cur = mv ? mv.map(([item, chance]) => ({ item, chance })) : (raw.MONSTERS[id] || {}).drops || [];
  if (!onMap.has(id) && !cur.some(d => RENTAL.has(d.item) || SHOP_ONLY.has(d.item))) continue;
  const out = convert(id, cur, onMap.has(id));
  if (!out) continue;
  stat.怪物++;
  const re = mv ? new RegExp(`^(  "${id}": \\{.*?"drops":)\\[.*?\\]\\](?=[,}])`, 'm')
    : new RegExp(`^(  "?${id}"?: ?\\{(?:"id"|id):.*?\\b"?drops"?: ?)\\[[^\\]]*\\]`, 'm');
  const text = mv ? JSON.stringify(out.map(d => [d.item, d.chance])) : `[${out.map(d => `{item:'${d.item}',chance:${d.chance}}`).join(',')}]`;
  const src = mv ? move : data;
  if (!re.test(src)) { failed.push(id); continue; }
  const next = src.replace(re, (_, head) => head + text);
  if (mv) move = next; else data = next;
}
// 卡片掉落表
for (const [id, cd] of Object.entries(g.MONSTER_CARD_DROPS)) {
  const m = onMap.has(id) && g.MONSTERS[id] && mobs.get(Number(g.MONSTERS[id].imgId)), it = g.ITEMS[cd.card];
  if (!m || !it || !cardNum(it) || official(m.Drops).has(cardNum(it)) || official(m.MvpDrops).has(cardNum(it))) continue;
  const re = new RegExp(`^  "?${id}"?: ?\\{ ?"?card"?: ?['"]${cd.card}['"][^\\n]*\\n`, 'm');
  if (!re.test(data)) { failed.push('卡:' + id); continue; }
  data = data.replace(re, ''); stat.卡片++; console.log('拿掉卡片', g.MONSTERS[id].name, it.name);
}
console.log(stat, failed.length ? '找不到資料列：' + failed.join(' ') : '');
if (process.argv.includes('--write') && !failed.length) { fs.writeFileSync(dataFile, data); fs.writeFileSync(moveFile, move); console.log('已寫入'); }
