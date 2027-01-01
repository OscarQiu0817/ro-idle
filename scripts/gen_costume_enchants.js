/* 服飾附魔石：頭上、頭中、頭下、披肩各一顆，效果照 rAthena 道具腳本與 item_combos。
   node scripts/gen_costume_enchants.js           → 只印報告
   node scripts/gen_costume_enchants.js --write   → 寫 js/costume_enchant_data.js
   只收本作有的職業與效果；搭配要成員全部收得到才算。 */
const fs = require('fs');
const path = require('path');
const { loadGameData, ROOT } = require('./lib/game_data');
const { readYamlBody, loadItemDb } = require('./lib/rathena');
const { parseScript, convert, autoSpellsOf, specialsOf, setContext } = require('./lib/item_script');

const OUT = path.join(ROOT, 'js', 'costume_enchant_data.js');
const SLOT = { 頭上: 'head_top', 頭中: 'head_mid', 頭下: 'head_bottom', 披肩: 'garment' };
const NAME = /[（(](頭上|頭中|頭下|披肩)[）)]$/;
// 實際打人的副技能 → 本作只有主技能
const ALIAS = { WM_SEVERE_RAINSTORM_MELEE: 'WM_SEVERE_RAINSTORM', GN_CRAZYWEED_ATK: 'GN_CRAZYWEED', WL_CHAINLIGHTNING_ATK: 'WL_CHAINLIGHTNING' };

const { ITEMS, MONSTERS, SKILLS, JOB_TREE } = loadGameData('js/item_prune.js');
const db = loadItemDb();
const mobKey = {}, itemKeys = {};
Object.values(MONSTERS).forEach(m => { if (m.imgId && !mobKey[m.imgId]) mobKey[m.imgId] = m.id; });
Object.values(ITEMS).forEach(x => { if (x.imgId) (itemKeys[x.imgId] = itemKeys[x.imgId] || []).push(x.id); });
const ctx = { skills: SKILLS, jobs: JOB_TREE, mobKey, itemKeys, groups: {}, refine: false, perStyle: 'card' };
setContext(ctx);

const lost = [];   // 轉不了的條目
function effectOf(src, name) {
  // 男女分開寫的（詩人／舞孃）：兩邊技能不同，各自學到的才有作用，兩條都收
  let s = String(src || '').replace(/if\s*\(Sex\s*==\s*SEX_FEMALE\)/g, '').replace(/\belse\b/g, '');
  Object.entries(ALIAS).forEach(([a, b]) => { s = s.split('"' + a + '"').join('"' + b + '"'); });
  const entries = parseScript(s), { rec, skipped } = convert(entries, ctx), p = {};
  ['bonus', 'condBonus'].forEach(k => { if (rec[k] && Object.keys(rec[k]).length) p[k] = rec[k]; });
  const as = autoSpellsOf(entries, SKILLS, false), sp = specialsOf(entries, ctx);
  if (as.list && as.list.length) lost.push(name + '：自動施放');
  skipped.forEach(x => lost.push(name + '：' + x));
  for (const k of sp.kinds || []) if (sp.lists[k] && sp.lists[k].length) lost.push(name + '：' + k);
  (s.match(/"([A-Z]+_\w+)"/g) || []).forEach(q => { if (!SKILLS[q.slice(1, -1).toLowerCase()]) lost.push(name + '：沒有技能 ' + q); });
  return p;
}
const ok = p => p.bonus || p.condBonus;

const stones = {}, byAegis = new Map(), none = [];
for (const it of Object.values(ITEMS)) {
  const ra = db.get(it.imgId), m = (it.name || '').match(NAME);
  if (!m || !ra || ra.SubType !== 'Enchant') continue;
  const p = effectOf(ra.Script, it.name);
  if (!ok(p)) { none.push(it.name); continue; }
  stones[it.id] = { slot: SLOT[m[1]], ...p };
  byAegis.set(String(ra.AegisName).toLowerCase(), it.id);
}
const sets = [];
for (const e of readYamlBody(path.join('grf_ex', 'item_combos.yml'))) for (const c of e.Combos || []) {
  const items = c.Combo.map(a => byAegis.get(String(a).toLowerCase()));
  if (!items.every(Boolean)) continue;
  const p = effectOf(e.Script, items.map(i => ITEMS[i].name).join('＋'));
  if (ok(p)) sets.push({ items, ...p });
}
/* 稀有度（轉蛋用，使用者 2027-01-01）：官方沒有分，照作用分——
   4 有搭配的披肩石（整套核心）、3 直接加技能傷害與三轉職業石、2 其餘職業石、1 通用小加成 */
const inSet = new Set(sets.flatMap(s => s.items));
for (const [id, s] of Object.entries(stones)) {
  const fx = JSON.stringify(s), job = /skillDmg_|skillCdMs_|perSkill_|castVarMs_|castFixedMs_/.test(fx);
  s.tier = s.slot === 'garment' ? (inSet.has(id) ? 4 : 3) : !job ? 1 : /skillDmg_/.test(fx) || /(top|middle|bottom)3$/.test(id) ? 3 : 2;
}
const cnt = {};
Object.values(stones).forEach(s => { cnt[s.slot] = (cnt[s.slot] || 0) + 1; });
console.log(`收錄 ${Object.keys(stones).length} 顆 ${JSON.stringify(cnt)}、搭配 ${sets.length} 組；沒有效果不收 ${none.length} 顆`);
if (process.argv.includes('--all')) { console.log('不收：' + none.join('、')); console.log('缺的條目：\n  ' + lost.join('\n  ')); }
if (process.argv.includes('--write')) {
  const line = ([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`;
  fs.writeFileSync(OUT, `/* 由 scripts/gen_costume_enchants.js --write 產生，勿手改。服飾附魔石與搭配，效果照 rAthena；tier 稀有度 1～4（轉蛋用）；用法見 js/costume_enchant.js */
const COSTUME_STONES = {
${Object.entries(stones).sort((a, b) => a[0] < b[0] ? -1 : 1).map(line).join('\n')}
};
const COSTUME_STONE_SETS = [
${sets.map(s => '  ' + JSON.stringify(s) + ',').join('\n')}
];
`);
  console.log('寫入 ' + path.relative(ROOT, OUT));
}
