/* 產生 js/card_affix.js：插卡後裝備名稱上的詞綴（台服用戶端 cardprefixnametable／cardpostfixnametable）。
   用法：node scripts/gen_card_affix.js <詞綴表資料夾>
   資料夾裡要有 cardprefixnametable.txt（ID#詞綴#，Big5）與 cardpostfixnametable.txt（ID#，列出的改放名稱後面）。
   卡片對應：ITEMS[卡片].imgId 就是官方物品 ID；沒填的用 rAthena AegisName、再用台服名稱對回 ID。 */
const fs = require('fs');
const path = require('path');
const { loadGameData, ROOT } = require('./lib/game_data');
const { loadItemDb, loadItemInfo } = require('./lib/rathena');

const dir = process.argv[2];
if (!dir) { console.error('用法：node scripts/gen_card_affix.js <詞綴表資料夾>'); process.exit(1); }

const big5 = new TextDecoder('big5');
const readTable = f => big5.decode(fs.readFileSync(path.join(dir, f))).split(/\r?\n/);

const prefix = {};
for (const line of readTable('cardprefixnametable.txt')) {
  const m = /^(\d+)#([^#]*)#/.exec(line.trim());
  if (m && m[2].trim()) prefix[m[1]] = m[2].trim();
}
const post = new Set();
for (const line of readTable('cardpostfixnametable.txt')) {
  const m = /^(\d+)#/.exec(line.trim());
  if (m) post.add(m[1]);
}

const { ITEMS, CARDS } = loadGameData('js/item_identity.js');
const byAegis = new Map();
for (const [num, it] of loadItemDb()) if (it.AegisName) byAegis.set(String(it.AegisName).toLowerCase(), String(num));
const byName = new Map();
for (const [num, info] of loadItemInfo()) {
  if (!info.name) continue;
  byName.set(info.name, byName.has(info.name) && byName.get(info.name) !== String(num) ? null : String(num));
}
const officialId = id => {
  const img = ITEMS[id] && ITEMS[id].imgId;
  if (img) return String(img);
  if (/^\d+$/.test(id)) return id;
  return byAegis.get(id) || (ITEMS[id] && byName.get(ITEMS[id].name)) || null;
};
const affix = {};
const postIds = [];
let miss = 0;
for (const id of Object.keys(CARDS).sort()) {
  const num = officialId(id);
  if (!num || !prefix[num]) { miss++; continue; }
  affix[id] = prefix[num];
  if (post.has(num)) postIds.push(id);
}

const out = `/* 此檔由 scripts/gen_card_affix.js 產生，不要手改。
   插卡後裝備名稱的詞綴（台服用戶端詞綴表）。CARD_AFFIX_POST 列出的放在名稱後面，其餘放前面。 */
const CARD_AFFIX = ${JSON.stringify(affix, null, 0).replace(/,"/g, ',\n  "').replace(/^\{/, '{\n  ').replace(/\}$/, '\n}')};
const CARD_AFFIX_POST = new Set(${JSON.stringify(postIds)});
`;
fs.writeFileSync(path.join(ROOT, 'js', 'card_affix.js'), out);
console.log(`卡片 ${Object.keys(CARDS).length} 張：有詞綴 ${Object.keys(affix).length}（後綴 ${postIds.length}），對不到 ${miss}`);
