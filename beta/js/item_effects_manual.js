/* 手動轉換的道具效果（2026-11-07）：rAthena 腳本 scripts/gen_item_effects.js 轉不了、但本作機制做得到的。
   在 item_effects.js、sealed_cards.js 之後載入；整欄覆蓋（bonus／condBonus／autoSpell 寫了就取代該欄）。
   每筆註明官方腳本與近似之處；重新產生 item_effects.js 不會蓋掉這裡。 */
/* 火焰國王＋共鳴戒指（rAthena item_combos 2678+2679、2957+2958）：套裝效果掛在火焰國王這邊。
   千分比換成 %：阿修羅 0.3、天使之怒 2、音速投擲 5、浸透勁 2、黑暗瞬間 5 */
const flameLordSpells = pair => [
  { on: 'attack', skill: 'ch_soulcollect', lv: 1, chance: 3 },
  { on: 'attack', skill: 'mo_explosionspirits', lv: 1, chance: 1 },
  { on: 'attack', skill: 'pa_pressure', lv: 2, chance: 3 },
  { on: 'attack', skill: 'mg_fireball', lv: 1, chance: 15 },
  { on: 'attack', skill: 'kn_bowlingbash', lv: 5, chance: 2 },
  ...[['mo_extremityfist', 1, 0.3], ['pr_lexaeterna', 1, 2], ['as_sonicblow', 5, 5], ['mo_investigate', 5, 2], ['asc_meteorassault', 2, 5]]
    .map(([skill, lv, chance]) => ({ on: 'attack', skill, lv, chance, when: { withAnyItem: [pair] } })),
];
const ITEM_EFFECTS_MANUAL = {
  ring_of_flame_lord: { autoSpell: flameLordSpells('ring_of_resonance') },
  ring_of_flame_lord_i: { autoSpell: flameLordSpells('ring_of_resonance_i') },
  good_ring_of_flame_lord: { autoSpell: flameLordSpells('good_ring_of_resonance') },
  /* 下級精靈的戒指：物品鑑定在自動戰鬥沒有用處，拿掉（使用者 2026-12-27） */
  lesser_elemental_ring: { autoSpell: [
    { on: 'attack', skill: 'wz_estimation', lv: 1, chance: 8 },
    { on: 'attack', skill: 'bs_greed', lv: 1, chance: 1 },
    { on: 'hit', skill: 'nv_firstaid', lv: 1, chance: 10 },
    { on: 'hit', skill: 'tf_backsliding', lv: 1, chance: 5 }] },
  /* 深淵之耳／怨靈之耳：(AGI+INT)/30 → MATK%，(AGI+INT) 達 250 再 +15%。SPL／POW 是四轉素質，本作沒有。
     兩項素質相加後才取整，拆不成「每 N 點」，用 statSumMin 門檻（看加點素質）。 */
  ear_of_abyss: { condBonus: [
    ...[30, 60, 90, 120, 150, 180, 210, 240].map(n => ({ when: { statSumMin: n, statSumOf: ['agi', 'int'] }, bonus: { matkPct: 1 } })),
    { when: { statSumMin: 250, statSumOf: ['agi', 'int'] }, bonus: { matkPct: 15 } }] },
  ear_of_spirit: { condBonus: [
    ...[30, 60, 90, 120, 150, 180, 210, 240].map(n => ({ when: { statSumMin: n, statSumOf: ['str', 'vit'] }, bonus: { meleeDmgPct: 1 } })),
    { when: { statSumMin: 250, statSumOf: ['str', 'vit'] }, bonus: { meleeDmgPct: 15 } }] },
  /* 馴鷹師魔笛：普攻時自動施放獵鷹（學到的等級），機率千分比 = 獵鷹等級/3×10 + LUK×10（LUK 上限 120）+ …
     LUK 每 10 點 +10%（看加點 LUK），獵鷹等級那一小段（最多約 2%）略過。 */
  falconer_flute: { autoSpell: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map(n =>
    ({ on: 'attack', skill: 'ht_blitzbeat', lv: 1, useLearnedLv: true, chance: 10, ...(n > 10 ? { when: { statMin: { luk: n } } } : { when: { statMin: { luk: 10 } } }) })) },
  /* 金鋼猿頭飾：STR+2；現實 1、2 月時 STR+2、VIT+2；精煉 +11 以上 STR+3 */
  gorilla_model_hat: { bonus: { str: 2 }, condBonus: [
    { when: { monthIn: [1, 2] }, bonus: { str: 2, vit: 2 } },
    { when: { refineMin: 11 }, bonus: { str: 3 } }] },
  /* 瓦爾基里的長靴：法師／弓箭手／服事系 MaxHP + 基礎等級×5；劍士／商人／盜賊系 MaxSP + 職業等級×2 */
  valkyrie_shoes: { condBonus: [
    ...['mage', 'archer', 'acolyte'].map(j => ({ when: { jobLine: j }, bonus: { perLv_1_hp: 5 } })),
    ...['swordsman', 'merchant', 'thief'].map(j => ({ when: { jobLine: j }, bonus: { perJobLv_1_sp: 2 } }))] },
  /* 封印闇●劍士賽尼亞卡片：照台服說明「每 15 秒 HP+50、SP+10，精煉 +15 以上改每 10 秒」
     （rAthena 腳本寫成 <15 每 5 秒、≥15 每 10 秒，跟台服相反）。本作定時回復固定 10 秒一次，換算每 10 秒的量 */
  sealed_b_ygnizem_card: { bonus: { hpPct: 5, spPct: 5, regenTickHp: 33, regenTickSp: 7 },
    condBonus: [{ when: { refineMin: 15 }, bonus: { hpPct: 2, spPct: 2, regenTickHp: 17, regenTickSp: 3 } }] },
  /* 虎王卡片：官方是「無限霸體」（bNoWalkDelay，移動無延遲），本作沒有移動延遲。
     改成學會霸體 Lv10（使用者 2026-11-07），MHP −25% 照官方 */
  eddga_card: { bonus: { hpPct: -25 }, grantSkill: [{ id: 'sm_endure', lv: 10 }] },
  /* 黃金蟲卡片：官方是魔法傷害無效＋SP 消耗 +100%。原作者手寫的「怪物技能免疫」（monSkillImmune）連物理技能也擋，拿掉 */
  golden_bug_card: { bonus: { magicImmunePct: 100, spCostPct: 100 } },
  /* 狐尾草戒指：官方「BaseLv 51 以上所有屬性無效」，經驗 +5% 也一起失效（levelMax 50） */
  foxtail_ring: { bonus: {}, condBonus: [
    { when: { levelMax: 50 }, bonus: Object.fromEntries(['formless', 'undead', 'brute', 'plant', 'insect', 'fish', 'demon', 'humanoid', 'angel', 'dragon'].map(r => ['expRace_' + r, 5])) },
    ...[5, 10, 15, 20, 25, 30, 35, 40, 45, 50].map(n => ({ when: { levelMin: n, levelMax: 50 }, bonus: { atk: 2, matk: 2, hp: 10, sp: 5 } }))] },
  /* ---- 卡片兩兩搭配（使用者 2026-12-08 要求掃一遍）：說明寫「搭配○○卡片時」但從沒接上的。
     condBonus／autoSpell 是整欄覆蓋，原本就有的條目照抄進來。喵族本作沒有這個種族，略過。 */
  injustice_card: { condBonus: [{ when: { withCards: ['zherlthsh_card'] }, bonus: { atk: 20, luk: 3 } }], unimplemented: [] },
  ancient_mummy_card: { condBonus: [{ when: { withCards: ['mummy_card'] }, bonus: { perfectHitPct: 20 } }], unimplemented: [] },
  cowraiders1_card: { condBonus: [{ when: { withCards: ['cowraiders2_card'] }, bonus: { str: 3, atkPct: 3 } }] },
  cowraiders3_card: { condBonus: [
    { when: { refineMin: 10, weaponCat: ['dagger'] }, bonus: { atk: 20, matk: 20 } },
    { when: { refineMin: 14, weaponCat: ['dagger'] }, bonus: { atk: 20, matk: 20 } },
    { when: { withCards: ['cowraiders1_card'] }, bonus: { sizeDmg_small: 15, magicSizeDmg_small: 15 } }] },
  e_cowraiders3_card: { condBonus: [{ when: { withCards: ['cowraiders3_card'] }, bonus: { sizeDmg_small: 10, magicSizeDmg_small: 10 } }] },
  grave_minorous_card: { condBonus: [{ when: { withCards: ['grave_arclouse_card'] }, bonus: { raceDmgReduce_brute: 5, raceDmgReduce_undead: 5, defIgnoreRace_brute: 50, defIgnoreRace_undead: 50 } }] },
  grave_mimic_card: { condBonus: [{ when: { withCards: ['grave_arclouse_card'] }, bonus: { raceDmgReduce_brute: 5, raceDmgReduce_undead: 5, mdefIgnoreRace_brute: 50, mdefIgnoreRace_undead: 50 } }] },
  grave_a_mummy_card: { condBonus: [{ when: { withCards: ['grave_mummy_card'] }, bonus: { eleReduce_none: 5 } }] },
  ep17_2_piranha_card: { condBonus: [{ when: { withCards: ['piranha_card'] }, bonus: { matk: 10, magicTargetEleDmg_water: 15 } }] },
  big_ben_card: { condBonus: [{ when: { withCards: ['neo_punk_card'] }, bonus: { mdefIgnoreRace_formless: 50, mdefIgnoreRace_demon: 50 } }] },
  explorationrover_t_card: { condBonus: [{ when: { withCards: ['repairrobot_t_card'] }, bonus: { critDmgPct: 10 } }] },
  owl_marquees_card: { autoSpell: [
    { on: 'attack', skill: 'sa_violentgale', lv: 1, chance: 2, useLearnedLv: true },
    { on: 'attack', skill: 'wz_vermilion', lv: 1, chance: 2, when: { withCards: ['owl_viscount_card'] } }] },
  /* 三張一組：搭檔「艾里厄斯卡片」本作只有夢魘版（aries_h_card），照這張接。鞋子／武器精煉每 +N 的那段沒接 */
  ep17_2_cramp_card: { condBonus: [{ when: { withCards: ['mt_dolor_card', 'aries_h_card'] }, bonus: { skillDmg_gc_counterslash: 20, skillDmg_gc_rollingcutter: 20 } }],
    unimplemented: ['鞋子精煉每+3時，迴旋刀刃、反擊斬傷害再+5%'] },
  venenum3_card: { condBonus: [{ when: { withCards: ['cowraiders3_card', 'aries_h_card'] }, bonus: { skillDmg_sc_fatalmenace: 20, skillDmg_sc_triangleshot: 20 } }],
    unimplemented: ['鞋子／武器精煉每+2時，致命威脅、三角射擊傷害再+5%'] },
  /* 接不上的標出來：搭檔卡或加成的技能本作沒有 */
  ep17_2_sword_fish_card: { unimplemented: ['加成的技能（圓桌舞蹈、天神憤怒）本作沒有'] },
  waterfall_card: { unimplemented: ['加成的技能（炸彈飛刀、幽冥十字斬）本作沒有'] },
  dolor3_card: { unimplemented: ['加成的技能（艾斯核、邪靈爆炸）本作沒有'] },
  bookworm_card: { unimplemented: ['搭配效果要的研究助理機器人卡片本作沒有'] },
  roaming_splbook_card: { unimplemented: ['搭配效果要的研究助理機器人卡片本作沒有'] },
  beta_cleaner_card: { unimplemented: ['搭配效果要的韋爾波泰卡片本作沒有'] },
};
/* 緋紅色系列：自動轉換寫成「ATK／MATK −30＋Lv11～61 每 10 級 +5」，Lv70 起才跟官方一樣，
   敘述也顯示成 ATK −30。改成官方寫法：Lv80 起每 10 級 +5（跟長矛、騎士長矛同一種）。 */
(function fixScarletLevelBonus() {
  Object.keys(ITEMS).filter(k => /^scarlet_/.test(k) && ITEMS[k].condBonus).forEach(k => {
    const d = ITEMS[k];
    /* 自動轉換多出「精煉 +16：MATK +113」，+16 起魔攻變 225；官方 (精煉*精煉)/2 套用至 +15，刪掉 */
    d.condBonus = d.condBonus.filter(c => !(c.when && Object.keys(c.when).length === 1 && c.when.refineMin > 15));
    const early = (d.condBonus || []).filter(c => c.when && Object.keys(c.when).length === 1 && c.when.levelMin != null && c.when.levelMin < 70);
    if (!early.length) return;
    const sum = {};
    early.forEach(c => { for (const [b, v] of Object.entries(c.bonus)) sum[b] = (sum[b] || 0) + v; });
    d.condBonus = d.condBonus.filter(c => !early.includes(c));
    if (d.bonus) {
      for (const [b, v] of Object.entries(sum)) { d.bonus[b] = (d.bonus[b] || 0) + v; if (!d.bonus[b]) delete d.bonus[b]; }
      if (!Object.keys(d.bonus).length) delete d.bonus;
    }
  });
})();
(function applyItemEffectsManual() {
  for (const [id, p] of Object.entries(ITEM_EFFECTS_MANUAL)) {
    const d = (typeof CARDS !== 'undefined' && CARDS[id]) || ITEMS[id];
    if (!d) continue;
    Object.assign(d, p);
  }
})();
/* 舊警語「一個數值欄位都沒有接上」：後來轉換補上效果的道具（51 件）還掛著，有效果就拿掉 */
(function dropStaleNoEffectNote() {
  const re = /\s*（⚠本服未實作：這件裝備的敘述寫了數值，但本服的資料裡\*\*一個數值欄位都沒有接上\*\*[^）]*）/;
  const has = d => d.bonus || d.condBonus || d.autoSpell || d.perRefine || d.ailment;
  [ITEMS, typeof CARDS !== 'undefined' ? CARDS : {}].forEach(T => Object.values(T).forEach(d => {
    if (d && d.desc && has(d) && re.test(d.desc)) d.desc = d.desc.replace(re, '');
  }));
})();
