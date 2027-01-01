/* 寵物加成改以 rAthena 為準（db/re/pet_db.yml，先放到 grf_ex/）
   node scripts/gen_pet_bonus.js           → 只印改前／改後
   node scripts/gen_pet_bonus.js --write   → 改寫 js/data.js 的 PETS：neutral／cordial／loyal＝平鋪加成，
                                             fx＝觸發型（自動念咒、觸發加成），格式跟卡片一樣
   親密度分級照官方：普通 250、親密 750、忠誠 910。 */
const fs = require('fs');
const path = require('path');
const { loadGameData, ROOT } = require('./lib/game_data');
const { readYamlBody } = require('./lib/rathena');
const { parseScript, convert, autoSpellsOf, specialsOf, setContext } = require('./lib/item_script');

const FILE = path.join(ROOT, 'js', 'data.js');
const LV = { PET_INTIMATE_LOYAL: 910, PET_INTIMATE_CORDIAL: 750, PET_INTIMATE_NEUTRAL: 250, PET_INTIMATE_SHY: 100, PET_INTIMATE_AWKWARD: 1 };
const TIERS = { neutral: 500, cordial: 800, loyal: 950 };
const norm = s => String(s).toLowerCase().replace(/^g_|_+$/g, '');

const { SKILLS, JOB_TREE, MONSTERS } = loadGameData();
const mobKey = {};
Object.values(MONSTERS).forEach(m => { if (m.imgId && !mobKey[m.imgId]) mobKey[m.imgId] = m.id; });
const ctx = { skills: SKILLS, jobs: JOB_TREE, mobKey, itemKeys: {}, groups: {} };
setContext(ctx);

function tierOf(script, intim) {
  const src = script.replace(/petautobonus/g, 'autobonus').replace(/getpetinfo\s*\(\s*PETINFO_INTIMATE\s*\)/g, intim).replace(/PET_INTIMATE_\w+/g, k => LV[k]);
  const entries = parseScript(src), base = convert(entries, ctx), spells = autoSpellsOf(entries, SKILLS), sp = specialsOf(entries, ctx);
  const bonus = Object.fromEntries(Object.entries(base.rec.bonus || {}).filter(([, v]) => v));
  const fx = {};
  if (spells.list.length) fx.autoSpell = spells.list;
  if (sp.lists.autoBonus.length) fx.autoBonus = sp.lists.autoBonus;
  const done = new Set([...sp.done]);
  const left = [...base.skipped, ...spells.skipped, ...sp.skipped].map(x => x.raw || x).filter(r => !done.has(r));
  if (sp.lists.grantSkill.length) left.push('skill');
  return { bonus, fx, left, odd: Object.keys(base.rec).filter(k => k !== 'bonus') };
}

const db = {};
readYamlBody('grf_ex/pet_db.yml').forEach(p => { db[norm(p.Mob)] = p; });
let text = fs.readFileSync(FILE, 'utf8'), changed = 0;
const a = text.indexOf('const PETS = ['), b = text.indexOf('\n];', a);
const body = text.slice(a, b).split('\n').map(line => {
  const m = line.match(/^(\s*\{id:"([^"]+)".*?,)(?:neutral:.*?,)?cordial:(\{.*?\}),loyal:(\{.*?\}),(?:fx:.*,)?evo:(.*)$/);
  if (!m) return line;
  const p = db[norm(m[2])];
  if (!p) { console.log('官方沒有', m[2]); return line; }
  const t = {}, fx = {}, left = new Set();
  for (const [k, v] of Object.entries(TIERS)) {
    const r = p.Script ? tierOf(p.Script, v) : { bonus: {}, fx: {}, left: [], odd: [] };
    t[k] = r.bonus; if (Object.keys(r.fx).length) fx[k] = r.fx;
    r.left.concat(r.odd).forEach(x => left.add(x));
  }
  const J = JSON.stringify, sorted = o => J(Object.entries(JSON.parse(o)).sort());
  if (left.size) console.log('轉不了', m[2], [...left].join(' ; '));
  if (sorted(J(t.cordial)) !== sorted(m[3]) || sorted(J(t.loyal)) !== sorted(m[4]) || Object.keys(fx).length) {
    changed++; console.log(m[2], '\n  親密', m[3], '→', J(t.cordial), '\n  忠誠', m[4], '→', J(t.loyal), Object.keys(fx).length ? '\n  觸發 ' + J(fx) : '');
  }
  return `${m[1]}${Object.keys(t.neutral).length ? 'neutral:' + J(t.neutral) + ',' : ''}cordial:${J(t.cordial)},loyal:${J(t.loyal)},${Object.keys(fx).length ? 'fx:' + J(fx) + ',' : ''}evo:${m[5]}`;
}).join('\n');
console.log('改了', changed, '隻');
if (process.argv.includes('--write')) fs.writeFileSync(FILE, text.slice(0, a) + body + text.slice(b));
