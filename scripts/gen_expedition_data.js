/* 遠征原型的資料 → proto/expedition/data.js（docs/EXPEDITION_PLAN.md 第三版）
   選一個三轉職業，從初心者打起：等級到了換地圖、打階段首領、轉職、新技能進三選一。
   node scripts/gen_expedition_data.js */
const fs = require('fs');
const path = require('path');
const { loadGameData, ROOT } = require('./lib/game_data');

const d = loadGameData('js/skill_cast_data.js', ['MAP_FLOOR_GRF', 'SKILL_CAST', 'SKILL_VIS_HITS', 'mapFloorOf']);
const mobAnim = JSON.parse(fs.readFileSync(path.join(ROOT, 'images/mob_anim/index.json'), 'utf8'));
const playerAnim = JSON.parse(fs.readFileSync(path.join(ROOT, 'images/player_anim/index.json'), 'utf8'));
const J = d.JOB_TREE;

/* 遠征等級：每一階的起點（初心者 1、一轉 5、二轉 15、進階二轉 25、三轉 35），45 打最終首領 */
const TIER_LV = [1, 5, 15, 25, 35];
const FINAL_LV = 45;

/* 路線：到這個等級換這張圖。地圖的怪照 RO，強度由遠征等級重算 */
const ROUTE = [
  [1, 'prt_fild08'], [3, 'pay_fild04'],
  [5, 'prt_sewb1'], [8, 'mjo_dun01'], [11, 'treasure01'],
  [15, 'gef_fild10'], [18, 'pay_dun01'], [21, 'orcsdun01'],
  [25, 'in_sphinx3'], [28, 'c_tower1'], [31, 'gl_cas01'],
  [35, 'juperos_01'], [38, 'abyss_01'], [41, 'lhz_dun01'],
];
/* 階段首領：到這個等級出王，打倒才能轉職／領獎勵 */
const BOSSES = [[5, 'eclipse'], [15, 'osiris'], [25, 'moonlight'], [35, 'dark_lord'], [FINAL_LV, 'b_seyren']];

const RANGED_MOB = /archer|marduk|pasana|rideword|frame|kobold_archer|sniper|gunner|ranger|wizard|magician|bishop/;
const PASSIVE = /plant|mushroom|mimic|pupa|egg|shell_fish/;

/* 遠征會用到的技能類型（其他輔助、被動不進三選一） */
const FORM = {
  damage: 'single', damage_multihit: 'single', damage_multi: 'single',
  damage_aoe: 'aoe', field_phys_aoe: 'field', ailment_aoe: 'aoe',
  magic: 'bolt', magic_aoe: 'aoe', field_aoe_magic: 'field', third_special: 'aoe',
  ground_trap: 'trap', alchemy_summon: 'summon', bomb_random: 'bomb',
  heal: 'heal', buff_song: 'song',
};
/* 被動：有倍率的＝普攻時機率追打（放置版多半已改成這樣）；增益技＝學了就常駐；有素質加成的被動＝小幅增傷 */
const BUFF_TYPES = /^buff_(atk|aspd|elementweapon|auraflat|flatstat|doublecast|maxroll|ignoresize|meltdown|assumptio|flee|gate|endure|energycoat|reject|chemical|edp|spearquicken|matk|castcut|block)/;
/* 戰鬥用得到的被動；其他（鑑定、折扣、偷竊、製作、搬運…）不進三選一 */
const COMBAT_PASSIVE = new Set(['atkFlat', 'fleeFlat', 'dexFlat', 'hitFlat', 'triStatBonus', 'defFlat', 'critRate', 'physDmgPct', 'critPct', 'aspdFlat', 'cartDmgBonus', 'rightHandPct', 'hpRegenMult', 'songMastery', 'falconFlatBonus', 'animalDamageFlat', 'berserk', 'cavalierBonus', 'sonicblowBoost', 'meditatio', 'nvLimitBreak', 'overcharge', 'steelBody', 'soulBurn', 'cartDmgBonus', 'leftHandPct', 'kiTranslation', 'explosionSpirits']);
const PROC_STATS = new Set(['procCast', 'doubleAttack', 'counterAttack', 'venominfusionProc', 'frenzyProc', 'ganbanteinProc', 'onAttackAoeMagic', 'onAttackAoeAilment', 'raidProc', 'tripleAttack', 'chainCombo', 'comboFinish', 'fingerOffensive', 'extremityFist', 'balkyoung', 'palmStrike', 'tigerFist', 'chainCrush', 'thirdProc', 'bashStunProc', 'investigate']);
const UTILITY_PROC = new Set(['greedProc', 'findingoreProc', 'stealCoin', 'snatcher', 'falconLoot', 'trapLoot', 'steal', 'zenRecovery', 'autoCartItem', 'plagiarism', 'intimidate']);
/* 放置版當追打、RO 原本是主動攻擊的：盜賊一轉沒有攻擊技，撒沙改回主動（rAthena：130% 地屬性） */
const FORM_OVERRIDE = { tf_sprinklesand: 'single', mg_sight: 'orbit', al_ruwach: 'orbit' };
/* 遠征專用改寫（不照 RO 原效果，用原本的特效做花樣，使用者 2026-12-23）：火狩、光獵改成環繞球，等級越高顆數越多 */
const SKILL_PATCH = { mg_sight: { maxLv: 5, element: 'fire', magic: true }, al_ruwach: { maxLv: 5, element: 'holy', magic: true } };
/* 明確排除：非戰鬥（生活、偵查、移動、坐騎、隱身、防脫裝），被動屬性剛好在白名單裡也不收 */
const EXCLUDE = new Set(['mc_identify', 'mc_overcharge', 'mc_inccarry', 'bs_repairweapon', 'wz_estimation', 'al_teleport',
  'kn_cavaliermastery', 'ht_steelcrow', 'tf_hiding', 'as_cloaking', 'rg_tunneldrive', 'am_cp_helm', 'am_cp_shield', 'am_cp_armor', 'am_cp_weapon', 'cr_fullprotection']);
function formOf(s, id) {
  if (EXCLUDE.has(id)) return null;
  if (FORM_OVERRIDE[id]) return FORM_OVERRIDE[id];
  if (s.passiveStat && UTILITY_PROC.has(s.passiveStat)) return null;
  if (FORM[s.type]) return FORM[s.type];
  // 倍率全是 0 的（三轉的地形、變身、坐騎類）只是名字掛在追打表，不算
  if (s.type === 'passive' && s.mult && PROC_STATS.has(s.passiveStat)) return [].concat(s.mult).some(v => v > 0) ? 'proc' : null;
  if (s.type === 'poison_proc') return 'proc';
  if (BUFF_TYPES.test(s.type)) return 'buff';
  if (s.type === 'passive' && COMBAT_PASSIVE.has(s.passiveStat)) return 'mastery';
  return null;
}
const ACTIVE = new Set(['single', 'aoe', 'bolt', 'field', 'trap', 'summon', 'bomb', 'orbit']);   // 攻擊技（技能池定案後產生器才改 form）
const MAGIC_TYPES = new Set(['magic', 'magic_aoe', 'field_aoe_magic', 'third_special']);

/* 一轉決定普攻與血量：弓＝遠程、法杖＝魔法彈、其他近戰 */
const BASE_OF = {
  novice: { basic: 'melee', hp: 1.0, wpn: 'sword1' },
  swordsman: { basic: 'melee', hp: 1.3, wpn: 'sword1' },
  merchant: { basic: 'melee', hp: 1.2, wpn: 'axe1' },
  thief: { basic: 'melee', hp: 1.05, wpn: 'dagger' },
  acolyte: { basic: 'melee', hp: 1.05, wpn: 'mace' },
  archer: { basic: 'bow', hp: 0.9, wpn: 'bow' },
  mage: { basic: 'magic', hp: 0.95, wpn: 'rod1' },
  supernovice: { basic: 'melee', hp: 1.1, wpn: 'sword1' },
};
/* 職業平衡（照模擬反推，docs/EXPEDITION_PLAN.md 平衡紀錄）：輸贏主要看撐不撐得過最終首領戰，所以用血量調；
   傷害係數只給傷害真的不夠的大主教。hp 覆寫一轉的預設值。 */
const BAL = {   // 2026-12-23 技能池上線後依第 39 輪重調
  runeknight: { hp: 1.1 }, royalguard: { hp: 1.0 }, shadowchaser: { hp: 1.15 }, sura: { hp: 1.0 }, mechanic: { hp: 1.2 }, guillotinecross: { hp: 1.0 },
  supernovice_e: { hp: 2.0 }, sorcerer: { hp: 1.8, pow: 1.2 }, warlock: { hp: 1.45 }, geneticist: { hp: 1.75, pow: 1.15 },
  ranger: { hp: 1.15 }, minstrel: { hp: 1.15 }, wanderer: { hp: 0.85 }, archbishop: { pow: 1.2 },
};
/* 遠征技能池（docs/EXPEDITION_SKILL_POOL.md，使用者 2026-12-23 照草案定案）：每條路線只出這些技能，
   攻擊技用倖存者式的花樣重新詮釋（不照 RO 原效果），每招 5 級。急救術全職業共用。 */
const POOL = {
  runeknight: ['sm_bash', 'sm_magnum', 'kn_pierce', 'rk_sonicwave', 'rk_dragonbreath', 'rk_windcutter', 'kn_twohandquicken', 'lk_aurablade'],
  royalguard: ['sm_magnum', 'cr_shieldboomerang', 'cr_grandcross', 'pa_shieldchain', 'lg_cannonspear', 'lg_earthdrive', 'cr_autoguard', 'al_heal'],
  warlock: ['mg_sight', 'mg_firebolt', 'mg_thunderstorm', 'wz_meteor', 'wz_stormgust', 'wl_chainlightning', 'wl_comet', 'mg_energycoat'],
  sorcerer: ['mg_sight', 'mg_firebolt', 'mg_thunderstorm', 'so_firewalk', 'so_earthgrave', 'so_diamonddust', 'so_varetyr_spear', 'sa_autospell', 'pf_doublecasting'],
  ranger: ['ac_double', 'ac_shower', 'ht_blitzbeat', 'ht_claymoretrap', 'sn_sharpshooting', 'ra_arrowstorm', 'ra_wugstrike', 'ac_vulture'],
  minstrel: ['ac_double', 'ac_shower', 'bd_rokisweil', 'bd_lullaby', 'cg_arrowvulcan', 'wm_reverberation', 'wm_great_echo', 'ba_assassincross', 'ba_appleidun'],
  wanderer: ['ac_double', 'ac_shower', 'bd_rokisweil', 'bd_lullaby', 'cg_arrowvulcan', 'wm_reverberation', 'wm_great_echo', 'dc_humming', 'dc_serviceforyou'],
  mechanic: ['mc_cartrevolution', 'mc_mammonite', 'bs_hammerfall', 'nc_vulcanarm', 'nc_armscannon', 'nc_axetornado', 'nc_axeboomerang', 'bs_adrenaline', 'bs_overthrust'],
  geneticist: ['mc_cartrevolution', 'am_demonstration', 'am_spheremine', 'am_callhomun', 'cr_aciddemonstration', 'gn_cart_tornado', 'gn_cartcannon', 'mc_loud'],
  guillotinecross: ['tf_sprinklesand', 'as_sonicblow', 'as_grimtooth', 'asc_meteorassault', 'gc_crossimpact', 'gc_rollingcutter', 'gc_counterslash', 'tf_poison', 'asc_edp'],
  shadowchaser: ['tf_sprinklesand', 'rg_backstap', 'ac_double', 'sc_fatalmenace', 'sc_triangleshot', 'sc_chaospanic', 'sc_feintbomb', 'st_rejectsword', 'rg_raid'],
  archbishop: ['al_ruwach', 'al_holylight', 'pr_magnus', 'pr_turnundead', 'ab_judex', 'ab_adoramus', 'al_heal', 'ab_cheal'],
  sura: ['al_ruwach', 'mo_fingeroffensive', 'sr_skynetblow', 'sr_knucklearrow', 'sr_windmill', 'sr_rideinlightning', 'sr_gateofhell', 'mo_tripleattack', 'mo_chaincombo'],
  supernovice_e: ['sm_magnum', 'mc_mammonite', 'al_ruwach', 'ac_shower', 'mg_sight', 'mg_thunderstorm', 'wz_meteor', 'wz_stormgust', 'al_heal', 'nv_breakthrough'],
};
/* 花樣：fan 扇形、pierce 穿刺、nova 新星、boomerang 迴旋、barrage 連打、rain 轟炸、aura 光環、trail 軌跡、
   dash 衝鋒、chain 連鎖、homing 追蹤彈、ground 地面、orbit 環繞、summon 召喚、trap 陷阱 */
const STYLE = {
  sm_bash: 'fan', sm_magnum: 'nova', kn_pierce: 'pierce', rk_sonicwave: 'pierce', rk_dragonbreath: 'fan', rk_windcutter: 'boomerang',
  cr_shieldboomerang: 'boomerang', cr_grandcross: 'nova', pa_shieldchain: 'barrage', lg_cannonspear: 'pierce', lg_earthdrive: 'nova',
  mg_sight: 'orbit', mg_firebolt: 'homing', mg_thunderstorm: 'rain', wz_meteor: 'rain', wz_stormgust: 'aura', wl_chainlightning: 'chain', wl_comet: 'rain',
  so_firewalk: 'trail', so_earthgrave: 'nova', so_diamonddust: 'rain', so_varetyr_spear: 'rain',
  ac_double: 'barrage', ac_shower: 'fan', ht_blitzbeat: 'summon', ht_claymoretrap: 'trap', sn_sharpshooting: 'pierce', ra_arrowstorm: 'rain', ra_wugstrike: 'dash',
  bd_rokisweil: 'nova', bd_lullaby: 'aura', cg_arrowvulcan: 'barrage', wm_reverberation: 'rain', wm_great_echo: 'nova',
  mc_cartrevolution: 'nova', mc_mammonite: 'barrage', bs_hammerfall: 'nova', nc_vulcanarm: 'fan', nc_armscannon: 'rain', nc_axetornado: 'aura', nc_axeboomerang: 'boomerang',
  am_demonstration: 'ground', am_spheremine: 'summon', am_callhomun: 'summon', cr_aciddemonstration: 'barrage', gn_cart_tornado: 'orbit', gn_cartcannon: 'pierce',
  tf_sprinklesand: 'fan', as_sonicblow: 'barrage', as_grimtooth: 'pierce', asc_meteorassault: 'nova', gc_crossimpact: 'barrage', gc_rollingcutter: 'orbit', gc_counterslash: 'nova',
  rg_backstap: 'dash', sc_fatalmenace: 'nova', sc_triangleshot: 'fan', sc_chaospanic: 'ground', sc_feintbomb: 'rain',
  al_ruwach: 'orbit', al_holylight: 'homing', pr_magnus: 'ground', pr_turnundead: 'pierce', ab_judex: 'rain', ab_adoramus: 'barrage',
  mo_fingeroffensive: 'fan', sr_skynetblow: 'nova', sr_knucklearrow: 'dash', sr_windmill: 'nova', sr_rideinlightning: 'pierce', sr_gateofhell: 'barrage',
};
const STYLE_FORM = { fan: 'single', pierce: 'single', barrage: 'single', dash: 'single', boomerang: 'single', nova: 'aoe', rain: 'aoe',
  aura: 'field', trail: 'field', ground: 'field', chain: 'bolt', homing: 'bolt', orbit: 'orbit', summon: 'summon', trap: 'trap' };
const POOL_LV = 5;
/* 原本 10 級的挑 2、4、6、8、10 級；不到 5 級的用最後一級補，倍率每多一級 +20% */
function to5(arr, grow) {
  if (!Array.isArray(arr)) return arr;
  const n = arr.length, out = [];
  for (let i = 0; i < POOL_LV; i++) {
    if (n >= POOL_LV) out.push(arr[Math.round((i + 1) * n / POOL_LV) - 1]);
    else out.push(i < n ? arr[i] : (grow && typeof arr[n - 1] === 'number' ? arr[n - 1] * (1 + 0.2 * (i - n + 1)) : arr[n - 1]));
  }
  return out;
}
const SPRITE_ALIAS = { royalguard: 'paladin', supernovice_e: 'supernovice' };
const FEMALE_ONLY = /dancer|gypsy|wanderer/;

function chainOf(id) { const c = []; let j = J[id]; while (j) { c.unshift(j.id); j = J[j.parent]; } return c; }
function firstJob(chain) { return chain[1] || 'novice'; }
function skillIds(id) { return (J[id].skills || []).map(s => typeof s === 'string' ? s : s && s.id).filter(Boolean); }

function sprite(job, base) {
  const key = SPRITE_ALIAS[job] || job;
  const sex = FEMALE_ONLY.test(key) ? 'female' : 'male';
  const cands = [`${key}_${sex}_${base.wpn}`, `${key}_${sex}_bow`, `${key}_${sex}_dagger`, `${key}_${sex}`];
  const k = cands.find(c => playerAnim[c]);
  if (!k) return null;
  const a = playerAnim[k];
  return { sheet: `art/player/${k}.webp`, anim: { cell: a.cell, anchor: a.anchor, cols: a.cols, actions: a.actions } };
}

const skills = {};
function addSkill(id) {
  if (skills[id]) return true;
  const s = d.SKILLS[id];
  const form = s && formOf(s, id);
  if (!form) return false;
  const c = d.SKILL_CAST[id] || {};
  const at = (arr, fb) => Array.isArray(arr) ? arr : Array(s.maxLv).fill(arr == null ? fb : arr);
  const hits = d.SKILL_VIS_HITS[id];
  skills[id] = {
    name: s.name, type: s.type, form, magic: MAGIC_TYPES.has(s.type), maxLv: s.maxLv,
    element: s.element || 'neutral',
    mult: at(s.mult, s.type === 'heal' ? 1 : 1),
    hits: hits == null ? null : at(hits, 1),
    castMs: at(c.castTime, 0), delayMs: at(c.afterCastDelay, 0), cdMs: at(c.cooldown, 0),
    splash: at(c.splash, 0), range: at(c.range, 1), radius: s.fieldRadius || s.zoneRadius || null,
    duration: s.duration ? at(s.duration, 0) : null, maxUnits: s.maxUnits ? at(s.maxUnits, 1) : null,
    procChance: s.procChance ? at(s.procChance, 10) : null, passiveStat: s.passiveStat || null,
    icon: fs.existsSync(path.join(ROOT, 'images/skills', id + '.png')) ? `../../images/skills/${id}.png` : null,
    desc: (s.desc || '').slice(0, 80),
  };
  if (SKILL_PATCH[id]) Object.assign(skills[id], SKILL_PATCH[id]);
  return true;
}

const jobs = {}, paths = {};
const thirds = Object.values(J).filter(j => j.tier === 3).map(j => j.id);
for (const t of thirds) {
  const chain = chainOf(t);
  const base = BASE_OF[firstJob(chain)] || BASE_OF.novice;
  const missing = [];
  chain.forEach((id, i) => {
    if (jobs[id]) return;
    const parentSkills = new Set(i ? chain.slice(0, i).flatMap(skillIds) : []);
    const own = skillIds(id).filter(s => !parentSkills.has(s) && addSkill(s));
    const sp = sprite(id, base);
    if (!sp) missing.push(id);
    jobs[id] = { name: J[id].name, tier: J[id].tier, atkMod: J[id].atkMod || 1, matkMod: J[id].matkMod || 1, skills: own, sprite: sp };
  });
  // 超級初心者系只有三階：一轉＝超級初心者，三轉＝進階終極初學者，中間兩階只領獎勵不轉職
  // 一開始就給 42 招，升級選項會散掉：照技能來源的一轉職業拆成三段，每階多一段
  let steps = chain;
  if (chain.length === 3) {
    const sn = chain[1], all = jobs[sn].skills;
    const part = [/^(sm|tf|mc|nv)_/, /^(ac|al)_/, /^mg_/];
    const ids = [sn, sn + '_2', sn + '_3'];
    part.forEach((re, k) => {
      if (k) jobs[ids[k]] = Object.assign({}, jobs[sn], { skills: [] });
      jobs[ids[k]].skills = all.filter(id => re.test(id) || (k === 0 && !part.some(r => r.test(id))));
    });
    steps = [chain[0], ids[0], ids[1], ids[2], chain[2]];
  }
  // 二轉以後每階至少 2 招攻擊技：不足就從後面攻擊技最多（5 招以上）的那一階提前，免得整階只能升素質
  if (chain.length === 5) for (let i = 2; i < 5; i++) {   // 一轉是多條路線共用，不借
    const atk = id => ACTIVE.has(skills[id].form);
    const need = 2 - jobs[chain[i]].skills.filter(atk).length;
    if (need <= 0) continue;
    const donor = chain.slice(i + 1).sort((a, b) => jobs[b].skills.filter(atk).length - jobs[a].skills.filter(atk).length)[0];
    const give = donor ? jobs[donor].skills.filter(atk) : [];
    // 整階沒有攻擊技時，後面那階只要留得下 1 招就借；只差 1 招時，後面要留 4 招以上
    const moved = give.slice(0, Math.max(0, Math.min(need, give.length - (need >= 2 ? 1 : 4))));
    if (!moved.length) continue;
    jobs[donor].skills = jobs[donor].skills.filter(id => !moved.includes(id));
    jobs[chain[i]].skills.push(...moved);
    console.log('提前：', J[chain[i]].name, '←', moved.join('、'));
  }
  paths[t] = { steps, pool: POOL[t] ? ['nv_firstaid'].concat(POOL[t]) : null, basic: base.basic, hp: (BAL[t] && BAL[t].hp) || base.hp, pow: (BAL[t] && BAL[t].pow) || 1 };
  if (missing.length) console.log('缺角色圖：', missing.join('、'));
}

function mob(id, weight) {
  const m = d.MONSTERS[id];
  if (!m) return null;
  const a = mobAnim[String(m.imgId)];
  if (!a) return null;
  return {
    id, name: m.name, imgId: m.imgId, hp: m.hp, atk: m.atk || 0, element: m.element, race: m.race, size: m.size,
    ranged: RANGED_MOB.test(id), weight: weight || 1,
    anim: { cell: a.cell, anchor: a.anchor, cols: a.cols, actions: a.actions },
  };
}
const stages = ROUTE.map(([lv, mapId]) => {
  const map = d.MAPS.find(m => m.id === mapId);
  if (!map) throw new Error('沒有地圖 ' + mapId);
  const mobs = map.monsters.filter(x => !PASSIVE.test(x.id)).map(x => mob(x.id, x.weight)).filter(Boolean);
  if (!mobs.length) throw new Error(mapId + ' 沒有可用的怪');
  const grf = d.MAP_FLOOR_GRF[mapId];
  return { lv, map: mapId, name: map.name.replace(/\s+\d+$/, ''), floor: grf ? `../../images/maps/grf_floor/${grf}.jpg` : `../../images/maps/floor/${d.mapFloorOf(mapId) || 'grass'}.jpg`, mobs };
});
const bosses = BOSSES.map(([lv, id]) => { const b = mob(id); if (!b) throw new Error('沒有首領 ' + id); return Object.assign(b, { lv }); });

// 技能池：花樣、5 級；檢查每條路線的技能都在它的職業表裡
const inPool = new Set(Object.values(POOL).flat());
for (const id of inPool) {
  const k = skills[id];
  if (!k) { console.log('技能池缺技能（產生器沒收）：', id); continue; }
  if (STYLE[id]) { k.style = STYLE[id]; k.form = STYLE_FORM[STYLE[id]]; }
  if (k.maxLv !== POOL_LV) {
    for (const f of ['hits', 'castMs', 'delayMs', 'cdMs', 'splash', 'range', 'duration', 'maxUnits', 'procChance']) k[f] = to5(k[f]);
    k.mult = to5(k.mult, true);
    k.lvScale = k.maxLv / POOL_LV;   // 增益、被動每級效果換算（原本 10 級的每級算 2 級）
    k.maxLv = POOL_LV;
  }
}
for (const t of thirds) {
  if (!POOL[t]) { console.log('沒有技能池：', t); continue; }
  const have = new Set(paths[t].steps.flatMap(s => jobs[s].skills));
  const miss = POOL[t].filter(id => !have.has(id));
  if (miss.length) console.log('技能池不在路線裡：', J[t].name, miss.join('、'));
  console.log('  池', J[t].name, paths[t].steps.map(s => jobs[s].skills.filter(id => POOL[t].includes(id) && ACTIVE.has(skills[id].form)).length).join('/'));
}
// 召喚物的動作圖：獵鷹兩種、氣泡蟲、花園術五種植物
const minions = Object.fromEntries(['falcon', 'falcon2', '1142', '1589', '1579', '1575', '1555', '1590'].map(k => { const a = mobAnim[k]; return [k, { cell: a.cell, anchor: a.anchor, cols: a.cols, actions: a.actions }]; }));
const out = { TIER_LV, FINAL_LV, jobs, paths, skills, stages, bosses, minions };
const file = path.join(ROOT, 'proto/expedition/data.js');
fs.writeFileSync(file, '/* 由 scripts/gen_expedition_data.js 產生，不要手改 */\nwindow.EXP_DATA = ' + JSON.stringify(out) + ';\n');
console.log(`三轉 ${thirds.length} 個、職業 ${Object.keys(jobs).length} 個、技能 ${Object.keys(skills).length} 招、地圖 ${stages.length} 張、首領 ${bosses.length} 隻`);
for (const t of thirds) console.log(' ', J[t].name, paths[t].steps.map(s => `${jobs[s].name}(${jobs[s].skills.length})`).join('→'));
