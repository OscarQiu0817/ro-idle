/* 吉芬魔法大賽怪物的卡片（使用者 2026-12-05：大賽對手改成官方怪物，掉落照官方 0.01%）。
   官方 15 張卡（GEFFEN_MAGE_1～12、FEI_KANABIAN 的掉落），遊戲裡原本沒有：
   名稱、說明照台服 itemInfo，效果照 rAthena 腳本用 scripts/lib/item_script.js 轉，輸出 js/gmt_cards.js。
   node scripts/gen_gmt_cards.js */
const fs = require('fs');
const path = require('path');
const { loadGameData, ROOT } = require('./lib/game_data');
const { loadItemDb, loadItemInfo, readYamlBody } = require('./lib/rathena');
const { parseScript, convert, autoSpellsOf, setContext } = require('./lib/item_script');

const { ITEMS, CARDS, SKILLS, JOB_TREE, MONSTERS } = loadGameData();
const db = loadItemDb();
const info = loadItemInfo();
const mobDb = readYamlBody('mob_db_re.yml');

const MOBS = ['GEFFEN_MAGE_1', 'GEFFEN_MAGE_2', 'GEFFEN_MAGE_3_1', 'GEFFEN_MAGE_3_2', 'GEFFEN_MAGE_3_3', 'GEFFEN_MAGE_4', 'GEFFEN_MAGE_5',
  'GEFFEN_MAGE_6', 'GEFFEN_MAGE_7', 'GEFFEN_MAGE_8', 'GEFFEN_MAGE_9', 'GEFFEN_MAGE_10', 'GEFFEN_MAGE_11', 'GEFFEN_MAGE_12', 'FEI_KANABIAN'];
const SLOT = { Shoes: 'footgear', Right_Hand: 'weapon', Both_Hand: 'weapon', Both_Accessory: 'accessory', Head_Top: 'headgear', Armor: 'armor', Left_Hand: 'shield', Garment: 'garment' };
/* 轉換程式轉不了的：培坎納比恩卡片 autobonus（物理攻擊時 2%、10 秒 DEF+300；變身外觀不做） */
const HAND = { fei_kanabian_card: { autoBonus: [{ on: 'attack', chance: 2, durMs: 10000, bonus: { def: 300 } }] } };
const clean = s => String(s || '').replace(/\^[0-9a-fA-F]{6}/g, '').trim();

const mobKey = {};
Object.values(MONSTERS).forEach(m => { if (m.imgId && !mobKey[m.imgId]) mobKey[m.imgId] = m.id; });
setContext({ skills: SKILLS, jobs: JOB_TREE, mobKey, itemKeys: {}, groups: {} });

const byAegis = new Map();
db.forEach(it => byAegis.set(String(it.AegisName).toLowerCase(), it));
const items = {}, cards = {}, drops = {}, gaps = [];
for (const aegis of MOBS) {
  const mob = mobDb.find(m => m.AegisName === aegis);
  const mobId = mob && mobKey[mob.Id];
  const drop = mob && (mob.Drops || []).find(d => /_Card$/i.test(d.Item));
  const ra = drop && byAegis.get(String(drop.Item).toLowerCase());
  if (!mobId || !ra) { console.warn('跳過', aegis); continue; }
  const id = String(ra.AegisName).toLowerCase();
  if (CARDS[id]) { drops[mobId] = { card: id, chance: drop.Rate / 10000 }; continue; }
  const tw = info.get(ra.Id) || {};
  const descLines = (tw.desc || []).map(clean).filter(l => l && !/^(系列|裝備|重量)\s*:/.test(l));
  const slot = Object.keys(ra.Locations || {}).map(k => SLOT[k]).find(Boolean) || 'footgear';
  const entries = parseScript(ra.Script || '');
  const conv = convert(entries, { skills: SKILLS, jobs: JOB_TREE, mobKey, perStyle: 'card' });
  const as = autoSpellsOf(entries, SKILLS, true);
  const card = { id, monsterId: mobId, name: tw.name || ra.Name, icon: '🃏', slot, bonus: conv.rec.bonus || {}, desc: descLines.join(' ') };
  for (const k of Object.keys(conv.rec)) if (k !== 'bonus' && conv.rec[k] && (typeof conv.rec[k] !== 'object' || Object.keys(conv.rec[k]).length)) card[k] = conv.rec[k];
  if (as.list && as.list.length) card.autoSpell = as.list;
  if (HAND[id]) Object.assign(card, HAND[id]);
  const skipped = HAND[id] ? [] : conv.skipped.filter(l => !/bAutoSpell/.test(l) || (as.skipped || []).includes(l));
  if (skipped.length) gaps.push(`${card.name}：${skipped.join('；')}`);
  cards[id] = card;
  items[id] = { id, imgId: ra.Id, name: card.name, type: 'material', icon: '📦', weight: 1, sell: 10, buyPrice: 20,
    desc: descLines.join(' ') + ` 系列: 卡片 裝備: ${{ footgear: '鞋子', weapon: '武器', accessory: '飾品' }[slot] || slot} 重量: 1` };
  drops[mobId] = { card: id, chance: drop.Rate / 10000 };
}

const out = `/* 自動產生：scripts/gen_gmt_cards.js（吉芬魔法大賽怪物的官方卡片，使用者 2026-12-05）。不要手改。
   名稱、說明照台服 itemInfo；效果照 rAthena 腳本轉換。GMT_CARD_DROPS：大賽怪物 → 掉落的卡（官方 0.01%）。 */
(function () {
  const items = ${JSON.stringify(items, null, 1)};
  const cards = ${JSON.stringify(cards, null, 1)};
  for (const id in items) if (!ITEMS[id]) ITEMS[id] = items[id];
  for (const id in cards) if (!CARDS[id]) CARDS[id] = cards[id];
})();
const GMT_CARD_DROPS = ${JSON.stringify(drops, null, 1)};
`;
fs.writeFileSync(path.join(ROOT, 'js', 'gmt_cards.js'), out);
console.log(`卡片 ${Object.keys(cards).length} 張、掉落 ${Object.keys(drops).length} 隻 → js/gmt_cards.js`);
if (gaps.length) console.log('轉不了的效果：\n  ' + gaps.join('\n  '));
