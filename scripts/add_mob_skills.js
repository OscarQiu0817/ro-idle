/* 補怪物技能（使用者 2026-12-13：當初轉 js/monster_skills.js 時沒做好效果的技能整條跳過，要逐批補齊）。
   從 rAthena 格式的 mob_skill_db.txt 讀出指定技能，照怪物編號（= MONSTERS 的 imgId）寫進 js/monster_skills.js。
   已經有同名技能的怪不重複加；同一招在不同狀態（attack／chase／idle）只留一筆，機率取最高。

   用法：node scripts/add_mob_skills.js <mob_skill_db.txt> <技能名>...
     例：node scripts/add_mob_skills.js <資料夾>/mob_skill_db.txt WZ_VERMILION NPC_EARTHQUAKE

   新技能的傷害參數寫在下面 PARAMS（以怪物 ATK／MATK 為基準的倍率），沒列的技能不收。 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PARAMS = {
  // 怒雷強擊：風屬性範圍魔法（王戰另有紅圈版，見 js/boss_patterns.js）
  WZ_VERMILION: { elem: 'wind', magic: 1, mult: 2.0 },
  // 地震：無屬性物理，王自己周圍的大範圍
  NPC_EARTHQUAKE: { mult: 2.5 },
  // 地獄審判：暗屬性範圍魔法
  NPC_HELLJUDGEMENT: { elem: 'shadow', magic: 1, mult: 2.2 },
  // 破壞裝備：一般攻擊力的一擊，打中 1.5%×等級 機率破壞（本作換成暫時減益，見 engine.js applyEquipBreak）
  NPC_WEAPONBRAKER: { mult: 1.0, brk: 'weapon' },
  NPC_ARMORBRAKE: { mult: 1.0, brk: 'armor' },
  NPC_SHIELDBRAKE: { mult: 1.0, brk: 'shield' },
  NPC_HELMBRAKE: { mult: 1.0, brk: 'helm' },
  // 龍之恐懼：不打傷害，暈眩／沉默／混亂／出血隨機一種（魔法類＝不看迴避）
  NPC_DRAGONFEAR: { magic: 1, mult: 0, ails: ['stun', 'silence', 'confusion', 'bleed'] },
  // 光之障壁：被遠距離攻擊時替自己擋 10 秒遠距離普攻
  AL_PNEUMA: { buff: { pneuma: 1 }, dur: 10 },
  // 全體治癒：治癒術 10 級的量，補自己和場上同伴
  NPC_ALLHEAL: { heal: 1, healAll: 1, healLv: 10 },
  // 緩慢詠唱：玩家變動詠唱 +20%×等級，20 秒
  NPC_SLOWCAST: { debuffPerLv: { castPct: 20 }, dur: 20 },
  // 大地結界：清掉附近的地面技能，60 秒內腳邊放不住；咖般塔音：只清（地上有東西才放）
  SA_LANDPROTECTOR: { buff: { landprot: 1 }, dur: 60, clearGround: 1 },
  HW_GANBANTEIN: { clearGround: 1, cond: { ground: 1 } },
  // 石膚：物防 +20%×等級、魔防 −20%×等級；魔法反射：20%×等級 機率彈回魔法。各 30 秒
  NPC_STONESKIN: { buffPerLv: { stoneskin: 20 }, dur: 30 },
  NPC_MAGICMIRROR: { buffPerLv: { mmirror: 20 }, dur: 30 },
  // 廣域石化／冰凍：跟其他 NPC_WIDE* 同一格式（一般攻擊力一擊＋異常；王戰是全場紅圈，見 js/boss_patterns.js）
  NPC_WIDESTONE: { ail: 'stone', mult: 1 },
  NPC_WIDEFREEZE: { ail: 'freeze', elem: 'water', mult: 1 },
  // 黑暗系：黑暗祝福 昏迷（HP→1）55%；暗黑吐息 暗屬性 100% 物理；大黑暗十字 (100+40×等級)% 暗屬性魔法（另算，見下）；黑暗十字 兩段 100%、致盲 3%×等級
  NPC_DARKBLESSING: { magic: 1, mult: 0, coma: 55 },
  NPC_DARKNESSBREATH: { elem: 'shadow', mult: 1 },
  NPC_GRANDDARKNESS: { elem: 'shadow', magic: 1, mult: 1 },
  NPC_DARKCROSS: { elem: 'shadow', mult: 2, ail: 'blind' },
  // ---- 2026-12-13 最後一大批（變換屬性不做）----
  NPC_STOP: { magic: 1, mult: 0, ail: 'stop' },                       // 定身 5 秒（官方 15 秒，打王會一直閃不了紅圈）
  HP_ASSUMPTIO: { buff: { assumptio: 50 }, dur: 30 },                   // 受到的傷害減半
  MO_BODYRELOCATION: { magic: 1, mult: 0, blink: 1 },                   // 瞬間移動到面前
  AS_GRIMTOOTH: { mult: 1 },                                            // 倍率另算 100+20×等級
  ASC_BREAKER: { mult: 1, ignoreDef: 1 },                               // 倍率另算，無視防禦
  NPC_EXPULSION: { magic: 1, mult: 0, push: 5 },                        // 推開 5 格
  NPC_LICK: { mult: 0, ail: 'stun' },                                   // 不打傷害，暈眩
  ST_FULLSTRIP: { mult: 0, strip: ['weapon', 'armor', 'shield', 'helm'] },
  RG_STRIPWEAPON: { mult: 0, strip: ['weapon'] },
  RG_STRIPARMOR: { mult: 0, strip: ['armor'] },
  NPC_SPLASHATTACK: { mult: 1 },
  CR_GRANDCROSS: { elem: 'holy', magic: 1, mult: 1 },                   // 倍率另算 100+40×等級
  RG_INTIMIDATE: { mult: 1 },                                           // 倍率另算 100+30×等級；偷東西、一起瞬移不做
  TF_HIDING: { buff: { hide: 1 }, dur: 5 },
  PR_SANCTUARY: { heal: 1, healAll: 1 },                                // 補量看等級
  KN_SPEARBOOMERANG: { mult: 1 },                                       // 倍率另算 100+50×等級
  HT_CLAYMORETRAP: { elem: 'fire', magic: 1, mult: 1.5 },
  HT_SANDMAN: { magic: 1, mult: 0, ail: 'sleep' },
  HT_SHOCKWAVE: { magic: 1, mult: 0, drainSp: 1 },
  HW_NAPALMVULCAN: { elem: 'ghost', magic: 1, mult: 1, ail: 'curse' },  // 倍率 70%×等級、詛咒 5%×等級
  NPC_COMET: { magic: 1, mult: 5 },
  NPC_ACIDBREATH: { elem: 'poison', mult: 1, ail: 'poison' },
};

const [src, ...want] = process.argv.slice(2);
if (!src || !want.length) { console.error('用法：node scripts/add_mob_skills.js <mob_skill_db.txt> <技能名>...'); process.exit(1); }
const bad = want.filter(s => !PARAMS[s]);
if (bad.length) { console.error('PARAMS 沒有這些技能：' + bad.join(' ')); process.exit(1); }

const ROOT = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
// data.js 要先有這些（照 index.html 的順序），其他全域用不到
let srcAll = '';
['img_alias', 'aspd_data', 'skills', 'skills_third', 'skill_hits_data', 'jobs', 'exp_tables', 'world_data', 'data']
  .forEach(f => { srcAll += fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8') + '\n'; });
vm.runInContext(srcAll + 'this.MONSTERS = MONSTERS; this.MAPS = MAPS; this.MVP_MAP_DATA = typeof MVP_MAP_DATA !== "undefined" ? MVP_MAP_DATA : {}; this.BRANCH_BOSSES = typeof BRANCH_BOSSES !== "undefined" ? BRANCH_BOSSES : [];', ctx);
/* 只收遊戲裡遇得到的怪（地圖、地圖首領、古樹枝）；道館名單（js/dojo.js）是官方編號，照 imgId 另外算 */
const reach = new Set();
ctx.MAPS.forEach(m => (m.monsters || []).forEach(x => reach.add(x.id)));
Object.values(ctx.MVP_MAP_DATA).forEach(l => l.forEach(id => reach.add(id)));
ctx.BRANCH_BOSSES.forEach(([id]) => reach.add(id));
const dojoImg = new Set((fs.readFileSync(path.join(ROOT, 'js/dojo.js'), 'utf8').match(/mobs: \[([\d, ]+)\]/g) || [])
  .flatMap(x => x.match(/\d+/g).map(Number)));
Object.values(ctx.MONSTERS).forEach(m => { if (m && m.isMvp && !m.isVirtual && dojoImg.has(m.imgId)) reach.add(m.id); });
const byImg = {};
Object.values(ctx.MONSTERS).forEach(m => { if (m && m.imgId && !m.isVirtual && reach.has(m.id)) (byImg[m.imgId] = byImg[m.imgId] || []).push(m.id); });

// mob_id,name@SKILL,state,skill_id,lv,rate(/10000),casttime,delay(ms),cancelable,target,condition,value,...
const found = {};   // monId -> { skill -> entry }
fs.readFileSync(src, 'latin1').split(/\r?\n/).forEach(ln => {
  if (!/^\d+,/.test(ln)) return;
  const c = ln.split(',');
  const s = (c[1] || '').split('@')[1];
  if (!want.includes(s) || !byImg[c[0]]) return;
  const cond = c[10], val = +c[11];
  if (cond === 'skillused' || cond === 'slavele' || cond === 'onspawn') return;   // 本作沒有的觸發條件
  const e = { s, lv: +c[4], rate: Math.min(100, +c[5] / 100), cd: Math.max(1, Math.round(+c[7] / 1000)) };
  Object.assign(e, PARAMS[s]);
  if (e.brk) e.brkPct = Math.min(100, 1.5 * e.lv);
  if (s === 'NPC_GRANDDARKNESS' || s === 'CR_GRANDCROSS') e.mult = +(1 + 0.4 * e.lv).toFixed(2);
  if (s === 'AS_GRIMTOOTH') e.mult = +(1 + 0.2 * e.lv).toFixed(2);
  if (s === 'RG_INTIMIDATE') e.mult = +(1 + 0.3 * e.lv).toFixed(2);
  if (s === 'KN_SPEARBOOMERANG' || s === 'ASC_BREAKER') e.mult = +(1 + 0.5 * e.lv).toFixed(2);
  if (s === 'HW_NAPALMVULCAN') { e.mult = +(0.7 * e.lv).toFixed(2); e.ailPct = Math.min(100, 5 * e.lv); }
  if (s === 'HT_SANDMAN') e.ailPct = Math.min(100, 10 + 10 * e.lv);
  if (e.strip) e.stripPct = Math.min(100, 5 + 5 * e.lv);
  if (s === 'PR_SANCTUARY') e.healLv = e.lv;
  // 隱匿、聖母之祈福冷卻至少 20 秒（官方冷卻很短，會變成一直打不到）
  if (s === 'TF_HIDING' || s === 'HP_ASSUMPTIO') e.cd = Math.max(e.cd, 20);
  if (s === 'NPC_DARKCROSS') e.ailPct = Math.min(100, 3 * e.lv);
  // 黑暗祝福官方冷卻只有 2~5 秒，打中就 HP 剩 1，本作冷卻至少 20 秒，不然等於秒殺
  if (s === 'NPC_DARKBLESSING') e.cd = Math.max(e.cd, 20);
  if (e.buffPerLv) { e.buff = {}; for (const k in e.buffPerLv) e.buff[k] = Math.min(100, e.buffPerLv[k] * e.lv); delete e.buffPerLv; }
  if (e.cond) e.cond = Object.assign({}, e.cond);
  if (cond === 'groundattacked') e.cond = Object.assign({}, e.cond, { ground: 1 });
  if (e.debuffPerLv) { e.debuff = {}; for (const k in e.debuffPerLv) e.debuff[k] = e.debuffPerLv[k] * e.lv; delete e.debuffPerLv; }
  if (cond === 'longrangeattacked') e.cond = { ranged: 1 };
  // 光之障壁官方幾乎可以一直掛著（被遠攻就重放），本作冷卻至少 20 秒：10 秒擋、10 秒空檔，弓手才有得打
  if (s === 'AL_PNEUMA') e.cd = Math.max(e.cd, 20);
  // damagedgt（單次受傷超過 N）本作沒有，當成平常就會放
  if (cond === 'myhpltmaxrate') e.cond = Object.assign({}, e.cond, { hpLt: val });
  byImg[c[0]].forEach(id => {
    const m = found[id] = found[id] || {};
    const k = s + (e.cond ? ':' + JSON.stringify(e.cond) : '');
    if (!m[k] || m[k].rate < e.rate) m[k] = Object.assign({}, e);
  });
});

const file = path.join(ROOT, 'js/monster_skills.js');
const text = fs.readFileSync(file, 'utf8');
const nl = text.includes('\r\n') ? '\r\n' : '\n';
const lines = text.split(/\r?\n/);
const lineOf = {};
lines.forEach((ln, i) => { const m = ln.match(/^  ([A-Za-z0-9_]+): (\[.*\]),$/); if (m) lineOf[m[1]] = i; });
const endAt = lines.findIndex(ln => ln === '};');
let added = 0, newMobs = 0;
const report = {};
Object.keys(found).sort().forEach(id => {
  const adds = Object.values(found[id]);
  let list = [];
  if (lineOf[id] != null) list = JSON.parse(lines[lineOf[id]].match(/^  [A-Za-z0-9_]+: (\[.*\]),$/)[1]);
  const fresh = adds.filter(e => !list.some(x => x.s === e.s));
  if (!fresh.length) return;
  list = list.concat(fresh);
  added += fresh.length;
  fresh.forEach(e => { (report[e.s] = report[e.s] || []).push(id); });
  const out = `  ${id}: ${JSON.stringify(list)},`;
  if (lineOf[id] != null) lines[lineOf[id]] = out;
  else { lines.splice(endAt + newMobs, 0, out); newMobs++; }
});
fs.writeFileSync(file, lines.join(nl));
console.log(`加了 ${added} 筆（新增 ${newMobs} 隻怪）`);
Object.entries(report).forEach(([s, ids]) => console.log(s, ids.length, ids.join(' ')));
