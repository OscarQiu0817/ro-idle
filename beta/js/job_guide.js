/* 練功指南（使用者 2026-12-05）：每個流派各等級段的推薦地圖、素質、技能、裝備；
   主城「冒險指南員」打開看，野外的練功假人（ui.js syncFieldHunters）也照這份資料穿裝、放技能、挑地圖。
   流派與點法參考 docs/BUILD_SIM.md 的實跑結果；其餘照規則算（不存結果，打開時才算、算過就快取）：
     · 職業等級：一次職與三轉照三人隊模擬的進度（GUIDE_JOB_CURVE），轉生線性估，標「約」
     · 技能：照流派順序點，前置技能自動補，點數用完就停
     · 素質：照流派比例，用遊戲的升點成本（statPointCost）一點一點加
     · 裝備（使用者 2026-12-05）：商店有賣、這個職業穿得上的，換成同名最多洞的版本，照洞數插卡；
       卡片照老 RO 小資通用配置（物理：白蟻／木乃伊、幽靈劍士披肩、黑狐鞋、大嘴鳥衣、種族減傷圓盾；
       法系：土波利手杖、鬼女鞋、蟲蛹袍、劍魚髮夾＋傑洛米）
     · 地圖：怪物平均等級在 −12～+6 之內，越接近（等級 −2）越前面；法系看屬性相剋、驅魔看不死／惡魔比例
   這個檔案只放資料與計算，不碰畫面。 */

const GUIDE_PHASES = {
  base: { name: '一次職（1～99）', levels: [10, 20, 30, 40, 50, 60, 70, 80, 90, 99] },
  reborn: { name: '轉生後（二轉進階）', levels: [70, 80, 90, 99] },
  third: { name: '三轉（100～175）', levels: [100, 110, 120, 130, 140, 150, 160, 170, 175] },
};

/* 卡片配置：weapon 依洞數從前面取（2 洞＝前兩張）；其餘欄位一張 */
const GUIDE_KITS = {
  melee: {
    name: '物理通用', weapon: ['andre_card', 'mummy_card', 'andre_card', 'mummy_card'],
    garment: 'daydric_card', footgear: 'matyr_card', armor: 'pecopeco_card', head_top: 'wilow_card', acc: ['mantis_card', 'kukre_card'],
    prefer: { garment: ['manteau', 'muffler'], footgear: ['boots', 'shoes'], armor: ['mink_coat', 'tights', 'silk_robe'], shield: ['buckler'],
      head_top: ['apple_of_archer', 'item_5016'], head_mid: ['binoculars', 'robo_eye'], acc: ['clip'] },
  },
  crit: {
    name: '暴擊', weapon: ['soldier_skeleton_card', 'soldier_skeleton_card', 'soldier_skeleton_card', 'soldier_skeleton_card'],
    garment: 'daydric_card', footgear: 'matyr_card', armor: 'pecopeco_card', head_top: 'wilow_card', acc: ['kukre_card', 'yoyo_card'],
    prefer: { garment: ['manteau', 'muffler'], footgear: ['boots', 'shoes'], armor: ['tights', 'mink_coat'], head_top: ['apple_of_archer', 'item_5016'], head_mid: ['robo_eye'], acc: ['clip'] },
  },
  ranged: {
    name: '弓手', weapon: ['andre_card', 'mummy_card', 'andre_card', 'mummy_card'],
    garment: 'daydric_card', footgear: 'matyr_card', armor: 'pupa_card', head_top: 'wilow_card', acc: ['phen_card', 'zerom_card'],
    prefer: { garment: ['manteau', 'muffler'], footgear: ['boots', 'shoes'], armor: ['tights', 'mink_coat'], head_top: ['apple_of_archer', 'item_5016'], head_mid: ['binoculars', 'robo_eye'], acc: ['clip'] },
  },
  magic: {
    name: '法系', weapon: ['drops_card', 'drops_card', 'drops_card', 'drops_card'],
    garment: 'daydric_card', footgear: 'sohee_card', armor: 'pupa_card', head_top: 'elder_wilow_card', acc: ['phen_card', 'zerom_card'],
    prefer: { garment: ['manteau', 'muffler'], footgear: ['shoes', 'boots'], armor: ['silk_robe', 'adventure_suit'], shield: ['buckler'],
      head_top: ['apple_of_archer', 'item_5016'], head_mid: ['binoculars', 'robo_eye'], acc: ['clip'] },
  },
};
// 圓盾的種族減傷卡：照推薦地圖最多的種族換（人形突變蛙、動物獸人戰士、無形梅納海葵）
const GUIDE_SHIELD_CARD = { demihuman: 'thara_frog_card', brute: 'orc_warrior_card', formless: 'penomena_card' };

/* 流派：line＝一轉、二轉、二轉進階、三轉；skills 依職業階級（1、2、2.5、3）列順序，[技能, 等級]；
   slots＝攻擊格優先順序（學到的前 4 個）；buffs＝輔助清單會勾的（假人也會放） */
const JOB_GUIDE_ROUTES = [
  { id: 'knight_spear', name: '騎士・槍騎流', line: ['swordsman', 'knight', 'lordknight', 'runeknight'], kit: 'melee',
    stats: { str: 5, agi: 3, vit: 2, dex: 2 }, weapon: { swordsman: ['spear1', 'sword1'], knight: ['spear2', 'spear1'] },
    weaponItem: 'pike', weaponCards: 'eleSize',   // 使用者 2026-12-05：槍騎一路用步兵長矛 [4]，配屬性＋體型加成卡
    note: '範圍技清怪快，Lv90 實跑每秒約 430 經驗。',
    skills: {
      1: [['sm_bash', 5], ['sm_magnum', 5], ['sm_bash', 10], ['sm_magnum', 10], ['sm_provoke', 5], ['sm_endure', 1], ['sm_recovery', 10]],
      2: [['kn_spearmastery', 1], ['kn_pierce', 5], ['kn_spearstab', 3], ['kn_brandishspear', 5], ['kn_spearmastery', 10], ['kn_brandishspear', 10], ['kn_pierce', 10], ['kn_cavaliermastery', 1], ['kn_spearstab', 10], ['kn_spearboomerang', 5]],
      2.5: [['lk_spiralpierce', 5], ['lk_concentration', 5]],
      3: [['rk_hundredspear', 10], ['rk_sonicwave', 10]],
    },
    slots: ['rk_hundredspear', 'rk_sonicwave', 'lk_spiralpierce', 'kn_brandishspear', 'kn_pierce', 'sm_magnum', 'sm_bash'], buffs: ['lk_concentration', 'sm_endure'] },
  { id: 'knight_2h', name: '騎士・雙手劍流', line: ['swordsman', 'knight', 'lordknight', 'runeknight'], kit: 'melee',
    stats: { str: 5, agi: 3, vit: 2, dex: 2 }, weapon: { swordsman: ['sword1'], knight: ['sword2'] },
    note: '雙手劍加速撐攻速，連擊爆擊打群怪，Lv90 實跑每秒約 450 經驗。',
    skills: {
      1: [['sm_bash', 5], ['sm_magnum', 5], ['sm_bash', 10], ['sm_twohand', 10], ['sm_magnum', 10], ['sm_endure', 3], ['sm_recovery', 10]],
      2: [['kn_twohandquicken', 10], ['kn_bowlingbash', 10], ['kn_autocounter', 5], ['kn_riding', 1], ['kn_cavaliermastery', 1]],
      2.5: [['lk_aurablade', 5], ['lk_concentration', 5], ['lk_parrying', 10]],
      3: [['rk_ignitionbreak', 5], ['rk_windcutter', 5]],
    },
    slots: ['rk_ignitionbreak', 'rk_windcutter', 'kn_bowlingbash', 'sm_magnum', 'sm_bash'], buffs: ['kn_twohandquicken', 'lk_aurablade', 'lk_concentration'] },
  { id: 'crusader_shield', name: '十字軍・盾流', line: ['swordsman', 'crusader', 'paladin', 'royalguard'], kit: 'melee',
    stats: { str: 5, vit: 4, dex: 2, agi: 1 }, weapon: { swordsman: ['sword1', 'spear1'], crusader: ['sword1', 'spear1'] },
    note: '血厚耐打、自動防禦擋攻擊；聖十字流實跑偏弱，先走盾流。',
    skills: {
      1: [['sm_bash', 10], ['sm_magnum', 5], ['sm_endure', 3], ['sm_recovery', 10], ['sm_provoke', 3]],
      2: [['cr_autoguard', 5], ['cr_shieldcharge', 5], ['cr_shieldboomerang', 5], ['cr_autoguard', 10], ['cr_trust', 5]],
      2.5: [['pa_shieldchain', 5]],
      3: [['lg_shieldpress', 10], ['lg_banishingpoint', 10]],
    },
    slots: ['lg_shieldpress', 'lg_banishingpoint', 'pa_shieldchain', 'cr_shieldboomerang', 'sm_magnum', 'sm_bash'], buffs: ['cr_autoguard'] },
  { id: 'wizard_fire', name: '巫師・火系', line: ['mage', 'wizard', 'highwizard', 'warlock'], kit: 'magic', magic: true, element: 'fire',
    stats: { int: 6, dex: 4, vit: 1 }, weapon: { mage: ['rod1'], wizard: ['rod1', 'rod2'] },
    note: '火牆、火柱自動放不耗 SP，是主要輸出；挑怕火的地圖（地屬性、不死）。',
    skills: {
      1: [['mg_firebolt', 4], ['mg_fireball', 5], ['mg_sight', 1], ['mg_firewall', 5], ['mg_firebolt', 10], ['mg_fireball', 10], ['mg_firewall', 10], ['mg_srecovery', 5]],
      2: [['wz_sightrasher', 5], ['wz_firepillar', 5], ['wz_meteor', 5], ['wz_sightrasher', 10], ['wz_meteor', 10], ['wz_firepillar', 10]],
      2.5: [['hw_magicpower', 10]],
      3: [['wl_crimsonrock', 5], ['wl_hellinferno', 5]],
    },
    slots: ['wl_crimsonrock', 'wl_hellinferno', 'wz_meteor', 'wz_sightrasher', 'mg_fireball', 'mg_firebolt'], buffs: ['hw_magicpower'] },
  { id: 'sage_fire', name: '賢者・火箭系', line: ['mage', 'sage', 'professor', 'sorcerer'], kit: 'magic', magic: true, element: 'fire',
    stats: { int: 6, dex: 4, vit: 1 }, weapon: { mage: ['rod1'], sage: ['book', 'rod1'] },
    note: '進階魔法書縮短詠唱、自由施法邊走邊唸；冰雷箭系實跑偏弱。',
    skills: {
      1: [['mg_firebolt', 4], ['mg_fireball', 5], ['mg_firewall', 5], ['mg_firebolt', 10], ['mg_fireball', 10], ['mg_srecovery', 5]],
      2: [['sa_advancedbook', 5], ['sa_freecast', 5], ['sa_advancedbook', 10], ['sa_freecast', 10], ['sa_dispell', 2]],
      2.5: [['pf_doublecasting', 5]],
      3: [['so_psychic_wave', 5], ['so_firewalk', 5]],
    },
    slots: ['so_psychic_wave', 'mg_fireball', 'mg_firebolt'], buffs: ['pf_doublecasting'] },
  { id: 'hunter_ds', name: '獵人・二連矢流', line: ['archer', 'hunter', 'sniper', 'ranger'], kit: 'ranged', advFirst: true,
    stats: { dex: 6, agi: 3, str: 1, luk: 1 }, weapon: { archer: ['bow'] },
    note: '二連矢單體、箭雨範圍；部分地圖實跑每秒近 800 經驗。',
    skills: {
      1: [['ac_owl', 5], ['ac_double', 5], ['ac_owl', 10], ['ac_double', 10], ['ac_vulture', 10], ['ac_shower', 5], ['ac_concentration', 10], ['ac_shower', 9]],
      2: [['ht_beastbane', 10], ['ht_falcon', 1], ['ht_steelcrow', 10], ['ht_blitzbeat', 5]],
      2.5: [['sn_sharpshooting', 5], ['sn_sight', 10]],
      3: [['ra_aimedbolt', 5], ['ra_arrowstorm', 10], ['ra_aimedbolt', 10]],
    },
    slots: ['ra_arrowstorm', 'ra_aimedbolt', 'sn_sharpshooting', 'ac_shower', 'ac_double'], buffs: ['ac_concentration', 'sn_sight'] },
  { id: 'bard_ds', name: '吟遊詩人・弓箭流', line: ['archer', 'bard', 'clown', 'minstrel'], kit: 'ranged', gender: 'male',
    stats: { dex: 6, agi: 3, str: 1, luk: 1 }, weapon: { archer: ['bow'], bard: ['bow', 'instrument'] },
    note: '練功跟獵人一樣靠二連矢、箭雨；轉進階後的箭矢風暴是主力。',
    skills: {
      1: [['ac_owl', 5], ['ac_double', 5], ['ac_owl', 10], ['ac_double', 10], ['ac_vulture', 10], ['ac_shower', 10], ['ac_concentration', 10]],
      2: [['ba_musicalstrike', 5], ['ba_musicallesson', 10]],
      2.5: [['cg_arrowvulcan', 10]],
      3: [['wm_severe_rainstorm', 5]],
    },
    slots: ['wm_severe_rainstorm', 'cg_arrowvulcan', 'ba_musicalstrike', 'ac_shower', 'ac_double'], buffs: ['ac_concentration'] },
  { id: 'dancer_ds', name: '舞孃・弓箭流', line: ['archer', 'dancer', 'gypsy', 'wanderer'], kit: 'ranged', gender: 'female',
    stats: { dex: 6, agi: 3, str: 1, luk: 1 }, weapon: { archer: ['bow'], dancer: ['bow', 'whip'] },
    note: '跟吟遊詩人同一套，舞孃只有女性能轉。',
    skills: {
      1: [['ac_owl', 5], ['ac_double', 5], ['ac_owl', 10], ['ac_double', 10], ['ac_vulture', 10], ['ac_shower', 10], ['ac_concentration', 10]],
      2: [['dc_throwarrow', 5], ['dc_dancinglesson', 10]],
      2.5: [['cg_arrowvulcan', 10]],
      3: [['wm_severe_rainstorm', 5]],
    },
    slots: ['wm_severe_rainstorm', 'cg_arrowvulcan', 'dc_throwarrow', 'ac_shower', 'ac_double'], buffs: ['ac_concentration'] },
  { id: 'priest_exorcist', name: '祭司・驅魔流', line: ['acolyte', 'priest', 'highpriest', 'archbishop'], kit: 'magic', magic: true, element: 'holy', race: ['undead', 'demon'],
    stats: { int: 6, dex: 3, vit: 2 }, weapon: { acolyte: ['rod1', 'mace'], priest: ['rod1', 'mace'] },
    note: '十字驅魔只打不死與惡魔，地圖挑對了很快、挑錯了打不動。',
    skills: {
      1: [['al_heal', 5], ['al_blessing', 5], ['al_incagi', 5], ['al_heal', 10], ['al_blessing', 10], ['al_incagi', 10], ['al_demonbane', 5]],
      2: [['pr_turnundead', 3], ['pr_lexaeterna', 1], ['mg_safetywall', 1], ['pr_magnus', 10], ['pr_turnundead', 10], ['pr_impositio', 5]],
      2.5: [['hp_meditatio', 10]],
      3: [['ab_judex', 5], ['ab_ancilla', 1], ['ab_adoramus', 10], ['ab_judex', 10]],
    },
    slots: ['ab_adoramus', 'ab_judex', 'pr_magnus', 'pr_turnundead'], buffs: ['al_blessing', 'al_incagi', 'pr_impositio'] },
  { id: 'monk_finger', name: '武僧・彈指真劍流', line: ['acolyte', 'monk', 'champion', 'sura'], kit: 'melee',
    stats: { str: 5, agi: 3, dex: 3, vit: 1 }, weapon: { acolyte: ['mace'], monk: ['knuckle', 'mace'] },
    note: '真劍百破道、浸透勁、彈指神通，Lv90 實跑三種武僧流派裡最快。',
    skills: {
      1: [['al_demonbane', 5], ['al_blessing', 5], ['al_incagi', 5], ['al_heal', 3]],
      2: [['mo_ironhand', 10], ['mo_callspirits', 5], ['mo_dodge', 5], ['mo_investigate', 5], ['mo_fingeroffensive', 5], ['mo_bladestop', 5], ['mo_tripleattack', 10]],
      2.5: [['ch_tigerfist', 5]],
      3: [['sr_knucklearrow', 5], ['sr_rampageblaster', 5], ['sr_knucklearrow', 10]],
    },
    slots: ['sr_rampageblaster', 'sr_knucklearrow', 'mo_fingeroffensive', 'mo_investigate'], buffs: ['al_blessing', 'al_incagi'] },
  { id: 'assassin_sonic', name: '刺客・音速投擲流', line: ['thief', 'assassin', 'assassincross', 'guillotinecross'], kit: 'crit',
    stats: { str: 5, agi: 4, dex: 2, luk: 1 }, weapon: { thief: ['dagger'], assassin: ['katar'] },
    note: '拳刃加音速投擲，Lv90 實跑每秒約 800 經驗；拳刃暴擊率加倍，插邪骸士兵卡。',
    skills: {
      1: [['tf_double', 10], ['tf_miss', 10]],
      2: [['as_katar', 5], ['as_sonicblow', 5], ['as_katar', 10], ['as_sonicblow', 10], ['as_right', 3]],
      2.5: [['asc_katar', 5], ['asc_meteorassault', 10]],
      3: [['gc_crossimpact', 5], ['gc_rollingcutter', 5]],
    },
    slots: ['gc_crossimpact', 'gc_rollingcutter', 'asc_meteorassault', 'as_sonicblow'], buffs: [] },
  { id: 'rogue_backstab', name: '流氓・背刺流', line: ['thief', 'rogue', 'stalker', 'shadowchaser'], kit: 'melee',
    stats: { str: 5, agi: 3, dex: 3, luk: 1 }, weapon: { thief: ['dagger'], rogue: ['dagger', 'sword1'] },
    note: '背刺單體傷害高；三轉的致命恐嚇補範圍。',
    skills: {
      1: [['tf_double', 10], ['tf_miss', 10]],
      2: [['rg_backstap', 5], ['rg_snatcher', 4], ['rg_backstap', 10], ['rg_intimidate', 5]],
      2.5: [['st_preserve', 1]],
      3: [['sc_fatalmenace', 10]],
    },
    slots: ['sc_fatalmenace', 'rg_backstap'], buffs: [] },
  { id: 'blacksmith_mammonite', name: '鐵匠・金錢攻擊流', line: ['merchant', 'blacksmith', 'whitesmith', 'mechanic'], kit: 'melee',
    stats: { str: 5, dex: 3, vit: 2, agi: 2 }, weapon: { merchant: ['axe1', 'mace'], blacksmith: ['axe2', 'axe1'] },
    note: '金錢攻擊燒錢換傷害，Lv90 實跑每秒 700～1200 經驗；記得帶夠鋅幣。',
    skills: {
      1: [['mc_mammonite', 5], ['mc_pushcart', 5], ['mc_mammonite', 10], ['mc_discount', 5]],
      2: [['bs_adrenaline', 5], ['bs_overthrust', 5], ['bs_weaponperfect', 5]],
      2.5: [['ws_cartboost', 5], ['ws_carttermination', 10]],
      3: [['nc_trainingaxe', 5], ['nc_axetornado', 5], ['nc_powerswing', 10]],
    },
    slots: ['nc_axetornado', 'nc_powerswing', 'ws_carttermination', 'mc_mammonite'], buffs: ['bs_adrenaline', 'bs_overthrust', 'ws_cartboost'] },
  { id: 'alchemist_bomb', name: '鍊金術師・火煙瓶流', line: ['merchant', 'alchemist', 'creator', 'geneticist'], kit: 'melee',
    stats: { str: 4, dex: 4, vit: 2, int: 2 }, weapon: { merchant: ['axe1', 'mace'], alchemist: ['axe1', 'sword1', 'mace'] },
    note: '火煙瓶投擲範圍持續傷害；進階後的強酸火煙瓶是主力。',
    skills: {
      1: [['mc_mammonite', 10], ['mc_pushcart', 5]],
      2: [['am_pharmacy', 5], ['am_demonstration', 5], ['am_acidterror', 5], ['am_learningpotion', 5]],
      2.5: [['cr_aciddemonstration', 10]],
      3: [['gn_remodeling_cart', 2], ['gn_cart_tornado', 10], ['gn_cartcannon', 5]],
    },
    slots: ['gn_cartcannon', 'gn_cart_tornado', 'cr_aciddemonstration', 'am_demonstration', 'mc_mammonite'], buffs: [] },
];

/* ---- 時間軸：等級 → 職業、職業等級（約） ----
   [基本等級, 職業等級]，中間線性內插。一轉要 Job50 才能二轉，約在 Lv57；三轉到 Lv175 約 Job62。 */
const GUIDE_SECOND_JOB_LV = 57;
const GUIDE_JOB_CURVE = {
  first: [[10, 13], [20, 22], [30, 31], [40, 38], [50, 45], [57, 50]],
  second: [[57, 1], [60, 13], [70, 28], [80, 41], [90, 50], [99, 50]],
  third: [[99, 1], [100, 14], [110, 25], [120, 30], [130, 35], [140, 41], [150, 46], [160, 53], [170, 59], [175, 62]],
};
function guideJobLvOn(curve, L) {
  const i = curve.findIndex(p => p[0] >= L);
  if (i < 0) return curve[curve.length - 1][1];
  if (i === 0) return curve[0][1];
  const [a, x] = curve[i - 1], [b, y] = curve[i];
  return Math.round(x + (y - x) * (L - a) / (b - a));
}
function guideJobAt(route, phase, L) {
  const [j1, j2, j25, j3] = route.line;
  const lin = (L0, L1, J1, cap) => Math.max(1, Math.min(cap, Math.round(1 + (L - L0) * (J1 - 1) / Math.max(1, L1 - L0))));
  if (phase === 'third') return { job: j3, jobLv: guideJobLvOn(GUIDE_JOB_CURVE.third, L), chain: [j1, j25, j3] };
  if (phase === 'reborn') return { job: j25, jobLv: lin(70, 99, 70, 70), chain: [j1, j25] };
  if (L < GUIDE_SECOND_JOB_LV) return { job: j1, jobLv: guideJobLvOn(GUIDE_JOB_CURVE.first, L), chain: [j1] };
  return { job: j2, jobLv: guideJobLvOn(GUIDE_JOB_CURVE.second, L), chain: [j1, j2] };
}
const GUIDE_TIER_KEY = { 1: 1, 2: 2, 2.5: 2.5, 3: 3 };
// 這個職業要點的技能順序：二轉進階＝二轉清單＋進階清單
function guideOrderFor(route, job) {
  const tier = (JOB_TREE[job] || {}).tier;
  // advFirst＝進階技能先點（獵人的銳利射擊、狙殺瞄準要心神凝聚 Lv10，所以箭雨只點到 9）
  if (tier === 2.5) return route.advFirst ? (route.skills[2.5] || []).concat(route.skills[2] || []) : (route.skills[2] || []).concat(route.skills[2.5] || []);
  return route.skills[GUIDE_TIER_KEY[tier]] || [];
}
function guideReqs(id) {
  const sk = SKILLS[id] || {};
  const r = sk.req || sk.requires;
  return !r ? [] : Array.isArray(r) ? r : [r];
}

/* 技能：照順序點、補前置；回傳 { learned, left }（left＝各職業剩下的點數） */
function guideSkillsAt(route, phase, L) {
  const { job, jobLv, chain } = guideJobAt(route, phase, L);
  const pts = {};
  chain.forEach(j => { pts[j] = j === job ? jobLv - 1 : (j === route.line[0] ? 49 : ((JOB_TREE[j] || {}).jobLevelMax || 50) - 1); });
  const owner = id => chain.find(j => ((JOB_TREE[j] || {}).skills || []).some(s => s.id === id));
  const learned = {};
  const learnTo = (id, lv, depth) => {
    const sk = SKILLS[id];
    if (!sk || depth > 6) return false;
    lv = Math.min(lv, sk.maxLv || 1);
    if ((learned[id] || 0) >= lv) return true;
    const j = owner(id);
    if (!j) return false;
    for (const r of guideReqs(id)) if (!learnTo(r.skillId, r.level, depth + 1)) return false;
    if (sk.isQuest) { learned[id] = 1; return true; }
    const need = lv - (learned[id] || 0);
    const can = Math.min(need, pts[j]);
    if (can <= 0) return false;
    learned[id] = (learned[id] || 0) + can;
    pts[j] -= can;
    return can === need;
  };
  chain.forEach(j => guideOrderFor(route, j).forEach(([id, lv]) => learnTo(id, lv, 0)));
  return { learned, left: pts };
}

/* 素質：照比例加，成本照遊戲 */
function guideStatsAt(route, phase, L) {
  const s = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  let pts = phase === 'base' ? 48 : 100;
  for (let l = 2; l <= L; l++) pts += statPointsAtLevel(l);
  const cap = phase === 'third' ? 130 : 99;
  const w = route.stats, keys = Object.keys(w), tot = keys.reduce((a, k) => a + w[k], 0);
  for (let guard = 0; guard < 2000; guard++) {
    const sum = keys.reduce((a, k) => a + s[k], 0);
    keys.sort((a, b) => (s[a] / sum - w[a] / tot) - (s[b] / sum - w[b] / tot));
    const k = keys.find(x => s[x] < cap && statPointCost(s[x]) <= pts);
    if (!k) break;
    pts -= statPointCost(s[k]);
    s[k]++;
  }
  return s;
}

/* ---- 裝備 ---- */
function guideShopSet() {
  if (guideShopSet._c) return guideShopSet._c;
  const set = new Set();
  Object.values(NPC_SHOPS).forEach(sh => (sh.items || []).forEach(k => set.add(k)));
  return (guideShopSet._c = set);
}
const guideBaseName = n => String(n || '').replace(/\s*\[\d+\]\s*$/, '');
// 同名、同數值才算同一件的不同洞數（圓盾 ahura_mazda 是同名的管理員道具，防禦 5000）
const guideFamilyKey = it => [it.type, it.armorType || '', guideBaseName(it.name), it.atk || 0, it.def || 0, it.matk || 0].join(':');
function guideFamilies() {
  if (guideFamilies._c) return guideFamilies._c;
  const m = {};
  Object.values(ITEMS).forEach(it => {
    if (it.type !== 'weapon' && it.type !== 'armor') return;
    (m[guideFamilyKey(it)] = m[guideFamilyKey(it)] || []).push(it.id);
  });
  return (guideFamilies._c = m);
}
function guideFamilyOf(id) {
  const it = ITEMS[id];
  return it ? (guideFamilies()[guideFamilyKey(it)] || [id]) : [];
}
// 這件（或同名其他洞數）商店有沒有賣
const guideShopSold = id => guideFamilyOf(id).some(k => guideShopSet().has(k));
function guideCanWear(id, job, phase, L) {
  const it = ITEMS[id];
  if (!it) return false;
  if (it.reqLevel && it.reqLevel > L) return false;
  if (it.reqJobs && !it.reqJobs.includes(itemJobKey(job))) return false;
  if (!it.reqJobs && it.reqJob && it.reqJob.length) {
    let j = job, ok = false;
    while (j) { if (it.reqJob.includes(j)) { ok = true; break; } j = (JOB_TREE[j] || {}).parent; }
    if (!ok) return false;
  }
  if (it.reqUpper && phase === 'base') return false;
  if (it.reqThird && phase !== 'third') return false;
  if (it.type === 'weapon' && !jobCanUseWeapon(job, id)) return false;
  return true;
}
// 同名裡穿得上、洞最多的
function guideMaxSlot(id, job, phase, L) {
  return guideFamilyOf(id).filter(k => guideCanWear(k, job, phase, L))
    .sort((a, b) => (ITEMS[b].slots || 0) - (ITEMS[a].slots || 0))[0] || id;
}
const guideHeadPos = it => { const m = /位置:\s*([^ ]+)/.exec(it.desc || ''); return m ? m[1] : '頭上'; };

// 武器卡：打這張圖主要屬性的加成卡 2 張＋主要體型的加成卡 2 張（無屬性、不死沒有對應卡就 4 張體型）
function guideEleSizeCards(top) {
  const best = key => {
    let b = null, bv = 0;
    Object.values(CARDS).forEach(c => { const v = c.slot === 'weapon' && (c.bonus || {})[key]; if (v > bv) { bv = v; b = c.id; } });
    return b;
  };
  const sz = best('sizeDmg_' + ((top && top.size) || 'medium'));
  const el = top && top.element ? best('eleDmg_' + top.element) : null;
  return el ? [el, el, sz, sz] : [sz, sz, sz, sz];
}
function guideGearAt(route, phase, L, top) {
  const race = top && top.race;
  const { job } = guideJobAt(route, phase, L);
  const kit = GUIDE_KITS[route.kit] || GUIDE_KITS.melee;
  const shop = [...guideShopSet()];
  const out = {};
  const put = (slot, id, cards) => {
    if (!id) return;
    const it = ITEMS[id];
    const n = it.slots || 0;
    out[slot] = { item: id, cards: (cards || []).filter(c => ITEMS[c]).slice(0, n) };
  };
  // 武器：流派武器類別（照順序優先）裡最強的商店武器
  let cats = null;
  for (let i = route.line.indexOf(job); i >= 0 && !cats; i--) cats = route.weapon[route.line[i]];
  if (!cats) cats = route.weapon[route.line[0]] || [];
  let wpn = route.weaponItem && guideCanWear(route.weaponItem, job, phase, L) ? route.weaponItem : null, wv = wpn ? Infinity : -Infinity;
  shop.forEach(k => {
    const it = ITEMS[k];
    if (!it || it.type !== 'weapon' || !guideCanWear(k, job, phase, L)) return;
    const ci = cats.indexOf(aspdCategoryOf(k));
    if (ci < 0) return;
    const v = -ci * 1e6 + (route.magic ? (it.matk || 0) * 3 + (it.atk || 0) * 0.2 : (it.atk || 0));
    if (v > wv) { wv = v; wpn = k; }
  });
  if (wpn) wpn = guideMaxSlot(wpn, job, phase, L);
  const wcards = route.weaponCards === 'eleSize' ? guideEleSizeCards(top)
    : route.magic && L < 30 ? ['andre_card', 'andre_card', 'andre_card', 'andre_card'] : kit.weapon;   // 法系 1～30 拿白蟻杖敲怪
  put('weapon', wpn, wcards);
  const twoHand = wpn && typeof isTwoHanded === 'function' && isTwoHanded(wpn);
  // 防具：先找配置裡指定的（商店有賣、穿得上），沒有就挑商店最高防禦
  const pickArmor = (type, prefer, filter) => {
    for (const p of prefer || []) {
      if (!ITEMS[p] || !guideShopSold(p)) continue;
      const v = guideMaxSlot(p, job, phase, L);
      if (guideCanWear(v, job, phase, L) && (!filter || filter(ITEMS[v]))) return v;
    }
    let b = null;
    shop.forEach(k => {
      const it = ITEMS[k];
      if (!it || it.type !== 'armor' || it.armorType !== type || !guideCanWear(k, job, phase, L)) return;
      if (filter && !filter(it)) return;
      const v = guideMaxSlot(k, job, phase, L), bv = b && ITEMS[b];
      const score = x => (x.slots || 0) * 100 + (x.def || 0);
      if (!b || score(ITEMS[v]) > score(bv)) b = v;
    });
    return b;
  };
  put('armor', pickArmor('leather', kit.prefer.armor), [kit.armor]);
  put('garment', pickArmor('garment', kit.prefer.garment), [kit.garment]);
  put('footgear', pickArmor('footgear', kit.prefer.footgear), [kit.footgear]);
  if (!twoHand) put('shield', pickArmor('shield', kit.prefer.shield || ['buckler']), [GUIDE_SHIELD_CARD[race] || 'thara_frog_card']);
  put('head_top', pickArmor('headgear', kit.prefer.head_top, it => guideHeadPos(it) === '頭上'), [kit.head_top]);
  put('head_mid', pickArmor('headgear', kit.prefer.head_mid, it => guideHeadPos(it) === '頭中'), []);
  const acc = pickArmor('accessory', kit.prefer.acc);
  put('accessory1', acc, [kit.acc[0]]);
  put('accessory2', acc, [kit.acc[1]]);
  return out;
}

/* ---- 地圖 ---- */
function guideMapAvgLv(m) {
  const tw = (m.monsters || []).reduce((a, x) => a + (x.weight || 1), 0) || 1;
  return m.monsters.reduce((a, x) => a + ((MONSTERS[x.id] || {}).level || 0) * (x.weight || 1) / tw, 0);
}
function guideFieldMaps() {
  if (guideFieldMaps._c) return guideFieldMaps._c;
  return (guideFieldMaps._c = MAPS.filter(m => !m.town && !m.arena && m.id !== 'test_field' && (m.monsters || []).length
    && m.monsters.some(x => (MONSTERS[x.id] || {}).exp > 0)).map(m => ({ m, lv: guideMapAvgLv(m) })));
}
// 這張圖權重最高的種族、屬性
function guideMapTraits(m) {
  const race = {}, ele = {}, size = {};
  let atk = 0, hp = 0, w = 0;
  m.monsters.forEach(x => {
    const d = MONSTERS[x.id]; if (!d) return;
    const k = x.weight || 1;
    race[d.race] = (race[d.race] || 0) + k; ele[d.element || 'none'] = (ele[d.element || 'none'] || 0) + k; size[d.size || 'medium'] = (size[d.size || 'medium'] || 0) + k;
    atk += (d.atk || 0) * k; hp += (d.hp || 0) * k; w += k;
  });
  const top = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0];
  const tot = Object.values(race).reduce((a, b) => a + b, 0) || 1;
  return { race: top(race), element: top(ele), size: top(size), raceShare: r => (race[r] || 0) / tot, atk: atk / (w || 1), hp: hp / (w || 1) };
}
// 跟怪物平均等級 ±8 內的地圖比：攻擊超過中位數 1.6 倍或血量超過 2.5 倍
function guideMapTooHard(mapId) {
  if (!guideMapTooHard._c) {
    const all = guideFieldMaps().map(({ m, lv }) => Object.assign({ id: m.id, lv }, guideMapTraits(m)));
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 0; };
    guideMapTooHard._c = new Set(all.filter(x => {
      const near = all.filter(y => Math.abs(y.lv - x.lv) <= 8);
      return x.atk > med(near.map(y => y.atk)) * 1.6 || x.hp > med(near.map(y => y.hp)) * 2.5;
    }).map(x => x.id));
  }
  return guideMapTooHard._c.has(mapId);
}
function guideMapsAt(route, L, n) {
  const rows = [];
  guideFieldMaps().forEach(({ m, lv }) => {
    if (m.guildDungeon) return;   // 佔著城才進得去
    if (lv < L - 12 || lv > L + 6) return;
    let score = -Math.abs(lv - (L - 2));
    const t = guideMapTraits(m);
    // 怪物攻擊或血量遠高於同等級地圖（毀葛奧丁神殿北區：攻擊約 2 倍、血量約 3 倍），實跑會一直死，往後排
    if (guideMapTooHard(m.id)) score -= 10;
    if (route.race) score += route.race.reduce((a, r) => a + t.raceShare(r), 0) * 12 - 6;
    else if (route.element && typeof getElementMultiplier === 'function') {
      const k = getElementMultiplier(route.element, t.element);
      score += k > 1 ? 4 : k < 1 ? -6 : 0;
    }
    rows.push({ id: m.id, name: m.name, lv: Math.round(lv), race: t.race, element: t.element, size: t.size, score });
  });
  rows.sort((a, b) => b.score - a.score);
  // 同名不同層的圖（斐揚森林有好幾張）只留分數最高那張
  const seen = new Set();
  return rows.filter(r => !seen.has(r.name) && seen.add(r.name)).slice(0, n || 3);
}

/* ---- 整份：某流派某階段各等級段（快取） ---- */
function guideRoute(id) { return JOB_GUIDE_ROUTES.find(r => r.id === id) || null; }
function guideRows(routeId, phase) {
  const key = routeId + ':' + phase;
  guideRows._c = guideRows._c || {};
  if (guideRows._c[key]) return guideRows._c[key];
  const route = guideRoute(routeId);
  if (!route || !GUIDE_PHASES[phase]) return [];
  let prev = {};
  const rows = GUIDE_PHASES[phase].levels.map(L => {
    const ja = guideJobAt(route, phase, L);
    const sk = guideSkillsAt(route, phase, L);
    const maps = guideMapsAt(route, L, 3);
    const gear = guideGearAt(route, phase, L, maps[0]);
    const newSkills = Object.keys(sk.learned).filter(id => (sk.learned[id] || 0) > (prev[id] || 0)).map(id => ({ id, lv: sk.learned[id] }));
    prev = sk.learned;
    const slots = route.slots.filter(id => sk.learned[id] && SKILLS[id] && SKILLS[id].type !== 'passive').slice(0, 4);   // 被動觸發的不放攻擊格
    return { L, job: ja.job, jobLv: ja.jobLv, stats: guideStatsAt(route, phase, L), learned: sk.learned, newSkills, slots, maps, gear };
  });
  guideRows._c[key] = rows;
  return rows;
}
// 角色目前職業對應的流派（指南面板預設選它）
function guideRouteForJob(jobId) {
  return JOB_GUIDE_ROUTES.find(r => r.line.includes(jobId)) || JOB_GUIDE_ROUTES[0];
}

/* ---- 練功假人：這張圖有哪些流派、等級段的人會來練 ---- */
function guideHuntersFor(mapId) {
  guideHuntersFor._c = guideHuntersFor._c || {};
  if (guideHuntersFor._c[mapId]) return guideHuntersFor._c[mapId];
  const out = [];
  JOB_GUIDE_ROUTES.forEach(r => Object.keys(GUIDE_PHASES).forEach(ph => {
    guideRows(r.id, ph).forEach(row => {
      if (row.maps.some(m => m.id === mapId)) out.push({ route: r.id, phase: ph, L: row.L });
    });
  }));
  return (guideHuntersFor._c[mapId] = out);
}
// 某個指南列的外觀與技能（給 ui.js 畫假人）
function guideHunterKit(routeId, phase, L) {
  const route = guideRoute(routeId);
  const row = route && guideRows(routeId, phase).find(x => x.L === L);
  if (!row) return null;
  const equip = {};
  Object.entries(row.gear).forEach(([slot, g]) => { equip[slot] = g.item; });
  const buffs = (route.buffs || []).filter(id => row.learned[id] && SKILLS[id]);
  return { name: route.name, job: row.job, level: L, gender: route.gender, equip, slots: row.slots, buffs };
}
