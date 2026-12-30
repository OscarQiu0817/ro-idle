/* 攻城戰・單機版（T55，使用者 2026-11-21：先做單機，不上雲端）。規格見 docs/GUILD_WAR_PLAN.md「單機攻城」。
   三座城各有一個 NPC 公會城主；守城隊伍＝用真的角色資料產生的三人組快照（js/actor_battle.js），走玩家戰鬥引擎。
     攻城：主城「攻城戰管理員」選城 → 打守城三人組 → 華麗金屬出現 → 打破就佔領（存自己隊伍的快照）
     反攻：每座城每 4 小時一輪（離線照算），別的 NPC 公會來打，用戰力算勝率，輸了易主；NPC 之間也會互搶
     結算：每天 22:00（台灣時間），當下城是誰的，誰拿獎勵（守住不另外給，使用者 2026-11-21）
     公告：易主時 broadcast（js/announce.js）「XX城被 XX 公會佔領了！」
   傷害：雙方角色互打套 GVG_DMG_RATE（0.3）；倒下出局、沒有復活，我方三人全倒才算輸。
   城的資料全帳號共用，存在 GVG_KEY（使用者 2026-12-19；以前每個角色各一份 state.gvgLocal，第一次讀會合併）。雲端版在 commit 012d22df2 之前的這支檔案。
   這個檔案在 actor_battle.js 之後載入。 */
const GVG_KEY = 'ro_idle_gvg';
const GVG_MAP = 'gvg_castle_1';
const GVG_TOWN = 'hub';   // 冒險者主城（HUB_TOWN，towns.js 比這支晚載入）
const GVG_DMG_RATE = 0.3;   // 使用者 2026-11-13：0.6 時三人隊 5～6 秒分勝負，改 0.3
const GVG_DEFENSE_LIMIT_MS = 5 * 60 * 1000;
const GVG_STANDOFF_MS = 3000;   // 開場對峙（使用者 2026-12-12：先停 3 秒再開打）
const GVG_BGM = '66';           // 原作攻城城堡（prtg_cas、payg_cas、gefg_cas、aldeg_cas…）全部用 66 號（mp3nametable）
const GVG_RAID_MS = 4 * 3600 * 1000;      // 每座城多久被打一次
const GVG_RAID_CATCHUP = 12;              // 離線最多補幾輪
const GVG_GRACE_MS = 2 * 3600 * 1000;     // 剛佔領的保護時間（下一輪反攻至少隔這麼久）
const GVG_TICK_MS = 5000;
const GVG_SETTLE_HOUR = 22;               // 每天結算時刻（台灣時間）
const GVG_CATCHUP_MS = 2 * 24 * 3600 * 1000;   // 離線補算只算最近兩天
const GVG_EMPERIUM_SRC = 'empelium';                      // 華麗金屬（怪物編號 1288）
const GVG_CASTLES = [
  { id: 'castle_1', name: '克利姆希爾德城', lv: 60, refine: 4, trans: false, points: 10, gold: 20000 },
  { id: 'castle_2', name: '斯瓦希爾德城', lv: 85, refine: 7, trans: false, points: 15, gold: 50000 },
  { id: 'castle_3', name: '菲德格里德城', lv: 99, refine: 9, trans: true, points: 20, gold: 100000 },
];
/* 支線「沒有名字的旗子」的練習賽（使用者 2026-12-27）：同一套攻城流程，守軍是一轉新兵、只穿商店裝、不先上增益、不帶藥水、血量 3 倍（不然一下就倒）；打贏就結束，不出華麗金屬、不佔城 */
const GVG_SPAR = { id: 'spar', name: '練習場', lv: 30, refine: 0, trans: false, plain: true, hpMult: 3, team: ['swordsman', 'archer', 'acolyte'] };
const GVG_NPC_GUILDS = ['烈焰之翼', '星辰騎士團', '月影', '白銀之盾', '風暴旅團', '暗夜同盟'];
// 守城三人組：近戰／遠程／支援各一
const GVG_NPC_ROLES = {
  melee: { second: ['knight', 'crusader', 'assassin', 'monk', 'blacksmith', 'rogue'], trans: ['lordknight', 'paladin', 'assassincross', 'champion', 'whitesmith'] },
  ranged: { second: ['wizard', 'sage', 'hunter'], trans: ['highwizard', 'professor', 'sniper'] },
  support: { second: ['priest'], trans: ['highpriest'] },
};
// 素質分配比重（依職業）
const GVG_STAT_WEIGHTS = {
  melee: { str: 4, agi: 3, vit: 2, dex: 2 },
  assassin: { agi: 4, str: 3, dex: 2, vit: 1 },
  magic: { int: 5, dex: 3, vit: 2 },
  bow: { dex: 5, agi: 3, vit: 1, luk: 1 },
  priest: { int: 4, vit: 3, dex: 3 },
};
function gvgStatKind(job) {
  if (['wizard', 'sage', 'highwizard', 'professor'].includes(job)) return 'magic';
  if (['archer', 'hunter', 'sniper'].includes(job)) return 'bow';
  if (['acolyte', 'priest', 'highpriest'].includes(job)) return 'priest';
  if (['assassin', 'assassincross', 'rogue'].includes(job)) return 'assassin';
  return 'melee';
}

if (typeof MAPS !== 'undefined' && !MAPS.some(m => m.id === GVG_MAP)) {
  MAPS.push({ id: GVG_MAP, imgId: 0, name: GVG_CASTLES[0].name, monsters: [], bg: 'map-city', lv: '', arena: true });
}
// 攻城配樂（使用者 2026-12-12）：攻城地圖是本作自己加的，官方對照表沒有，補在這裡
if (typeof MAP_BGM !== 'undefined') MAP_BGM[GVG_MAP] = GVG_BGM;
function gvgCastleDef(id) { return id === GVG_SPAR.id ? GVG_SPAR : GVG_CASTLES.find(c => c.id === id) || (typeof GVG_SHARED !== 'undefined' && GVG_SHARED.id === id ? GVG_SHARED : null); }
function gvgHash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function gvgGuildLabel(name) { return /公會$/.test(name) ? name : name + ' 公會'; }

/* ---------------- NPC 守城隊伍 ----------------
   用 createCharacter 造一個真的角色（換身、靜音），設好職業鏈、等級、素質、技能、裝備，再取快照。
   同一個種子造出同一支隊伍；結果快取在記憶體（存檔只記城主是哪個公會＋第幾代）。 */
const GVG_BUILD_MUTE = ['logMsg', 'saveGame', 'saveGameThrottled', 'spawnMonster', 'updatePlayerSprite', 'showToast', 'renderAll', 'playEventSfx'];
function gvgJobChain(job) {
  const out = [];
  for (let j = job; j; j = (JOB_TREE[j] || {}).parent) out.unshift(j);
  return out;
}
function gvgAllocStats(level, kind, startPts) {
  const st = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  let pts = startPts;
  for (let l = 2; l <= level; l++) pts += statPointsAtLevel(l);
  const w = GVG_STAT_WEIGHTS[kind];
  for (let guard = 0; guard < 2000; guard++) {
    // 比重下最落後的那項先加；加不起就停
    const k = Object.keys(w).filter(x => st[x] < 99).sort((a, b) => st[a] / w[a] - st[b] / w[b])[0];
    if (!k) break;
    const c = statPointCost(st[k]);
    if (c > pts) break;
    pts -= c; st[k]++;
  }
  return st;
}
function gvgPickGear(level, kind) {
  const info = typeof vfoeJobInfo === 'function' ? vfoeJobInfo(state.jobId) : null;
  // 只挑主城商店買得到的（不然會挑到 MVP 裝備）；強弱靠等級、精煉、職業拉開
  const shop = new Set([].concat((NPC_SHOPS.hub_weapon || {}).items || [], (NPC_SHOPS.hub_armor || {}).items || []));
  const ok = id => { const d = ITEMS[id]; return d && shop.has(id) && !(d.reqLevel > level) && !equipBlockReason(id); };
  const wScore = d => kind === 'magic' || kind === 'priest' ? (d.matk || 0) * 2 + (d.int || 0) * 3 + (d.atk || 0) * 0.2 : (d.atk || 0) + (d.weaponLv || 0) * 5;
  const weapons = Object.keys(ITEMS).filter(id => ITEMS[id].type === 'weapon' && ok(id));
  const cat = info && info.weapon;
  const pref = weapons.filter(id => typeof aspdCategoryOf === 'function' && aspdCategoryOf(id) === cat);
  const pickBest = (list, score) => list.slice().sort((a, b) => score(ITEMS[b]) - score(ITEMS[a]))[0] || null;
  const weapon = pickBest(pref.length ? pref : weapons, wScore);
  const aScore = d => (d.def || 0) * 2 + (d.mdef || 0) * 2;
  const gear = { weapon };
  ['armor', 'garment', 'footgear', 'headgear', 'accessory'].forEach(t => {
    const at = t === 'armor' ? 'leather' : t;   // 鎧甲在道具表的 armorType 是 leather（以前寫 armor，NPC 一直沒穿鎧甲）
    gear[t] = pickBest(Object.keys(ITEMS).filter(id => ITEMS[id].type === 'armor' && ITEMS[id].armorType === at && ok(id)), aScore);
  });
  if (!(weapon && isTwoHanded(weapon))) gear.shield = pickBest(Object.keys(ITEMS).filter(id => ITEMS[id].type === 'armor' && ITEMS[id].armorType === 'shield' && ok(id)), aScore);
  return gear;
}
/* 攻城 NPC 的對人配裝（使用者 2026-11-22 指定「不切裝」對人套裝，網路攻略）。
   每格 [道具, [卡片…]]；穿不上（等級、職業、遊戲沒這件）就留原本的商店裝。
   二轉 NPC 用對應進階二轉的那套（等級不夠的格子自然退回商店裝）。
   攻略裡遊戲沒有的：紅蓮劍、貝克斧、慈悲魔杖、裂空拳套、魔王的戒指 → 退回商店武器、虎爪拳套、戰鬥短劍、歐羅萊昂的手套。 */
const GVG_PVP_BASE = {
  head_top: ['feather_beret_', ['nightmare_card']], head_mid: ['scuba_mask_k', ['marduk_card']], head_bottom: ['pirate_dagger'],
  armor: ['valkyrie_armor', ['marc_card']], shield: ['item_2115', ['thara_frog_card']], garment: ['piece_of_angent_skin', ['daydric_card']],
  footgear: ['variant_shoes'], accessory1: ['orleans_glove', ['phen_card']], accessory2: ['orleans_glove', ['yoyo_card']],
};
const GVG_PVP_CASTER = { armor: ['orleans_gown', ['marc_card']], accessory1: ['orleans_glove', ['zerom_card']], accessory2: ['orleans_glove', ['zerom_card']] };
const GVG_PVP_JOB = {
  lordknight: { weapon: ['hunting_spear', ['hydra_card']], accessory2: ['orleans_glove', ['mantis_card']] },
  paladin: { weapon: ['combat_knife'], armor: ['valkyrie_armor', ['pecopeco_card']] },
  highwizard: Object.assign({ weapon: ['mighty_staff'] }, GVG_PVP_CASTER),
  professor: Object.assign({ weapon: ['combat_knife'] }, GVG_PVP_CASTER),
  sniper: { weapon: ['bow_of_rudra'], head_top: ['corsair_'], garment: ['piece_of_angent_skin', ['baphomet_card']], shield: null },
  clown: Object.assign({ weapon: ['electronic_guitar'], shield: null }, GVG_PVP_CASTER),
  gypsy: Object.assign({ weapon: ['queens_whip'], shield: null }, GVG_PVP_CASTER),
  // 紅蓮劍遊戲裡沒有：右手改笨拙短劍 [3]，左手笨拙短劍 [4]（雙持放 shield 格）
  assassincross: { weapon: ['main_gauche', ['hydra_card', 'hydra_card', 'hydra_card']], shield: ['main_gauche_', ['hydra_card', 'hydra_card', 'skel_worker_card', 'skel_worker_card']], accessory2: ['orleans_glove', ['mantis_card']] },
  stalker: { weapon: ['combat_knife'], accessory2: ['orleans_glove', ['zerom_card']] },
  highpriest: Object.assign({ weapon: ['combat_knife'] }, GVG_PVP_CASTER),
  champion: { weapon: ['waghnakh_', ['hydra_card', 'hydra_card', 'skel_worker_card']], accessory2: ['orleans_glove', ['mantis_card']] },
  whitesmith: { accessory2: ['orleans_glove', ['mantis_card']] },
  creator: { accessory2: ['orleans_glove', ['zerom_card']] },
};
const GVG_PVP_OF_SECOND = { knight: 'lordknight', crusader: 'paladin', wizard: 'highwizard', sage: 'professor', hunter: 'sniper', bard: 'clown', dancer: 'gypsy',
  assassin: 'assassincross', rogue: 'stalker', priest: 'highpriest', monk: 'champion', blacksmith: 'whitesmith', alchemist: 'creator' };
function gvgPvpGearFor(job) {
  const own = GVG_PVP_JOB[job] || GVG_PVP_JOB[GVG_PVP_OF_SECOND[job]] || {};
  return Object.assign({}, GVG_PVP_BASE, own);
}
/* 照對人配裝換上（state 已是 NPC 本人）；refine 照城的精煉，回傳換上的格數 */
function gvgApplyPvpGear(st, job, refine) {
  const plan = gvgPvpGearFor(job);
  const REFINE_SLOTS = ['weapon', 'armor', 'shield', 'garment', 'footgear', 'head_top'];
  let n = 0;
  const put = (slot, id, cards) => {
    if (!ITEMS[id] || equipBlockReason(id)) return false;
    // 頭飾的位置寫在說明裡、部分被截斷，指定配裝直接照格子放；副手武器（雙持）放 shield 格
    const fam = /^head_/.test(slot) ? (ITEMS[id].armorType === 'headgear' ? slot : null) : resolveEquipSlotFor(id);
    if (!fam || (fam.replace(/\d$/, '') !== slot.replace(/\d$/, ''))) return false;
    const max = ITEMS[id].slots || 0;
    const cs = (cards || []).filter(c => CARDS[c] && cardFitsSlot(CARDS[c], slot, id)).slice(0, max);
    const iid = 'pvp_' + slot;
    st.instances[iid] = { item: id, refine: REFINE_SLOTS.includes(slot) ? refine : 0, cards: cs };
    st.equip[slot] = iid;
    n++;
    return true;
  };
  if (plan.weapon) put('weapon', plan.weapon[0], plan.weapon[1]);
  const w = st.equip.weapon && (st.instances[st.equip.weapon] || {}).item;
  const twoHand = w && typeof isTwoHanded === 'function' && isTwoHanded(w);
  Object.entries(plan).forEach(([slot, v]) => {
    if (slot === 'weapon') return;
    if (slot === 'shield' && (v === null || twoHand)) { if (v === null) st.equip.shield = null; return; }
    if (v) put(slot, v[0], v[1]);
  });
  return n;
}
function gvgBuildNpcActor(job, level, refine, r, plain, hpMult) {   // plain＝不套對人配裝
  const saved = state, sa = typeof _allyActing !== 'undefined' ? _allyActing : null;
  const muted = {};
  GVG_BUILD_MUTE.forEach(k => { if (typeof globalThis[k] === 'function') { muted[k] = globalThis[k]; globalThis[k] = () => {}; } });
  try {
    const gender = ['bard'].includes(job) ? 'male' : ['dancer'].includes(job) ? 'female' : (r() < 0.5 ? 'male' : 'female');
    const names = (typeof VFOE_NAMES !== 'undefined' && VFOE_NAMES[gender]) || ['冒險者'];
    createCharacter(names[Math.floor(r() * names.length)], {}, gender, { hairStyle: 1 + Math.floor(r() * 20), hairColor: Math.floor(r() * 9) });
    const st = state;
    const chain = gvgJobChain(job);
    st.jobLevelHistory = {};
    chain.slice(0, -1).forEach(j => { st.jobLevelHistory[j] = (JOB_TREE[j] || {}).jobLevelMax || 50; });
    st.jobId = job;
    if ((JOB_TREE[job] || {}).tier >= 2.5) st.rebirthCount = 1;   // 進階二轉＝轉生過（限轉生的裝備才穿得上）
    st.baseLevel = level;
    st.jobLevel = (JOB_TREE[job] || {}).jobLevelMax || 50;
    const kind = gvgStatKind(job);
    st.stats = gvgAllocStats(level, kind, 48);
    st.statPoints = 0;
    // 技能：整條職業鏈全點滿（未實裝的跳過）
    st.learnedSkills = {};
    chain.forEach(j => ((JOB_TREE[j] || {}).skills || []).forEach(s => {
      const sk = SKILLS[s.id];
      if (sk && sk.type !== 'unimplemented' && !sk.unimplemented) st.learnedSkills[s.id] = sk.maxLv || 1;
    }));
    if (typeof grantAutoSkills === 'function') grantAutoSkills(false);
    st.inventory = [];
    recomputeDerived(true);
    // 裝備＋精煉（做成個體才帶得了精煉）
    const gear = gvgPickGear(level, kind);
    Object.keys(st.equip).forEach(k => { st.equip[k] = null; });
    st.instances = {};
    Object.entries(gear).forEach(([t, id], i) => {
      if (!id) return;
      const slot = resolveEquipSlotFor(id);
      if (!slot || st.equip[slot]) return;
      const iid = 'npc' + i;
      st.instances[iid] = { item: id, refine: ITEMS[id].type === 'weapon' || ['armor', 'shield', 'garment', 'footgear', 'headgear'].includes(t) ? refine : 0, cards: [] };
      st.equip[slot] = iid;
    });
    if (!plain) gvgApplyPvpGear(st, job, refine);   // 對人配裝蓋在商店裝上（穿不上的格子留商店裝）
    /* 自動戰鬥：攻擊技照 GVG_NPC_SKILLS 挑（武器不合的拿掉）；沒列的職業挑後面職業的 4 招。
       輔助技全勾，但 GVG_NPC_SUPPORT_SKIP 那些不勾（躲起來、急救這類只會拖慢出手） */
    const atk = [], sup = {};
    const usable = id => SKILLS[id] && st.learnedSkills[id] && weaponReqMet(SKILLS[id].requiresWeapon) && equipReqMet(SKILLS[id].requiresEquip);
    const pick = GVG_NPC_SKILLS[job];
    if (pick) pick.filter(usable).slice(0, AUTO_SKILL_SLOTS).forEach(id => atk.push(id));
    chain.slice().reverse().forEach(j => ((JOB_TREE[j] || {}).skills || []).forEach(s => {
      const sk = SKILLS[s.id];
      if (!sk || !st.learnedSkills[s.id]) return;
      if (isAttackSkill(sk)) { if (!pick && atk.length < AUTO_SKILL_SLOTS && !atk.includes(s.id) && usable(s.id)) atk.push(s.id); }
      else if (isAutoSupportSkill(sk) && sk.type !== 'resurrection' && !GVG_NPC_SUPPORT_SKIP.includes(s.id)) sup[s.id] = true;
    }));
    st.autoSkill = true; st.autoAttack = true;
    st.autoSkillConfig = { slots: Array.from({ length: AUTO_SKILL_SLOTS }, (_, i) => Object.assign(emptyAutoSkillSlot(), { skillId: atk[i] || null, spThreshold: 0 })) };
    st.autoSupportSkills = sup;
    if (hpMult) st.npcHpMult = hpMult;
    recomputeDerived(true);
    st.hp = st.maxHp; st.sp = st.maxSp;
    return snapshotOfActor(st);
  } finally {
    Object.entries(muted).forEach(([k, f]) => { globalThis[k] = f; });
    state = saved;
    if (typeof _allyActing !== 'undefined') _allyActing = sa;
  }
}
/* 守城 NPC 的攻擊技（使用者 2026-12-10：守城方只會放聖光術、起死回生這類打人沒用的招，三打一不像三打一）。
   照對人常用的招挑，排前面的先放；空陣列＝靠普攻（武僧、冠軍的連段是被動自動打，拳刃刺客雙持普攻）。 */
const GVG_NPC_SKILLS = {
  lordknight: ['lk_spiralpierce', 'kn_pierce', 'kn_bowlingbash', 'kn_brandishspear'],
  knight: ['kn_pierce', 'kn_bowlingbash', 'kn_brandishspear', 'sm_bash'],
  paladin: ['pa_shieldchain', 'cr_holycross', 'pa_pressure', 'sm_bash'],
  crusader: ['cr_holycross', 'sm_bash'],
  assassincross: ['as_sonicblow', 'asc_meteorassault'],   // 毒爪要躲著才能放，守城不躲，不列
  assassin: ['as_sonicblow'],
  champion: [], monk: [],
  rogue: ['rg_backstap'],
  whitesmith: ['mc_cartrevolution'], blacksmith: ['mc_cartrevolution'],
  highwizard: ['wz_earthspike', 'mg_coldbolt', 'wz_jupitel', 'mg_firebolt'],
  wizard: ['wz_earthspike', 'mg_coldbolt', 'wz_jupitel', 'mg_firebolt'],
  professor: ['mg_coldbolt', 'mg_firebolt', 'mg_lightningbolt', 'mg_soulstrike'],
  sage: ['mg_coldbolt', 'mg_firebolt', 'mg_lightningbolt', 'mg_soulstrike'],
  sniper: ['sn_sharpshooting', 'ht_blitzbeat', 'ac_double'],
  hunter: ['ht_blitzbeat', 'ac_double'],
  highpriest: [], priest: [],   // 補師專心補血、上狀態（輔助技會補隊友、對敵人放減益）
};
const GVG_NPC_SUPPORT_SKIP = ['nv_firstaid', 'tf_hiding', 'as_cloaking', 'al_teleport', 'al_warp', 'pf_hpconversion', 'pf_memorize', 'sa_dispell'];
/* 開打前先把自己身上的增益上好（守城方在自家城裡早就準備好了；以前開場前幾秒都在上狀態，還沒動手就被打倒） */
function gvgPrebuffWorld(W) {
  const SKIP = ['heal', 'resurrection', 'cure'];
  const buffSelf = () => {
    orderedSupportEntries().forEach(({ sk }) => {
      if (!state.autoSupportSkills || !state.autoSupportSkills[sk.id] || SKIP.includes(sk.type)) return;
      if (typeof skillNeedsMonster === 'function' && skillNeedsMonster(sk)) return;
      if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) return;
      try { castSkill(sk.id, { free: true }); } catch (e) { /* 放不出來就算了 */ }
    });
    state.hp = state.maxHp; state.sp = state.maxSp;
  };
  const muted = {};
  ACTOR_FX_MUTE.forEach(k => { if (typeof globalThis[k] === 'function') { muted[k] = globalThis[k]; globalThis[k] = () => {}; } });
  const ss = _suppressSave; _suppressSave = true;
  try {
    withActorState(W, () => {
      buffSelf();
      (W.allies || []).forEach(a => withAlly(a, buffSelf));
    });
    // 後面的人放的隊伍增益會改前面的人血量上限，全部放完再補滿一次
    [W].concat(W.allies || []).forEach(a => { a.hp = a.maxHp; a.sp = a.maxSp; });
  } finally {
    _suppressSave = ss;
    Object.keys(muted).forEach(k => { globalThis[k] = muted[k]; });
  }
}
const _gvgSnapCache = {};
function gvgNpcSnap(castleId, guild, era) {
  const key = castleId + '|' + guild + '|' + era;
  if (_gvgSnapCache[key]) return _gvgSnapCache[key];
  const c = gvgCastleDef(castleId);
  const r = fakeRandSafe(gvgHash(key));
  const pool = c.trans ? 'trans' : 'second';
  const members = ['melee', 'ranged', 'support'].map((role, i) => {
    const list = c.team ? [c.team[i]] : GVG_NPC_ROLES[role][pool];
    return gvgBuildNpcActor(list[Math.floor(r() * list.length)], c.lv, c.refine, r, c.plain, c.hpMult);
  });
  const mats = [['red_potion', 200], ['white_potion', 100], ['blue_potion', 100], ['blue_gemstone', 100], ['arrow', 2000], ['silver_arrow', 2000]]
    .filter(([id]) => ITEMS[id] && !(c.plain && /potion/.test(id))).map(([item, qty]) => ({ item, qty }));
  return (_gvgSnapCache[key] = { v: PARTY_SNAPSHOT_VERSION, takenAt: 0, leader: members[0].name, guild, members, mats });
}
function fakeRandSafe(seed) {
  if (typeof fakeRand === 'function') return fakeRand(seed);
  return typeof vfoeRand === 'function' ? vfoeRand(seed) : Math.random;
}

/* ---------------- 戰力 ----------------
   每人 √(有效血量 × 每秒輸出) 加總（還原成角色、照算好的數值）。只拿來比大小、算反攻勝率 */
const _gvgPowerCache = new WeakMap();
function gvgSnapPower(snap) {
  if (!snap || !Array.isArray(snap.members)) return 0;
  if (_gvgPowerCache.has(snap)) return _gvgPowerCache.get(snap);
  let total = 0;
  snap.members.forEach((m, i) => {
    const a = buildAllySnapshot(m, 'pw' + i);
    if (!a) return;
    const ehp = (a.maxHp || 1) * (1 + (a.def || 0) / 100 + (a.mdef || 0) / 200);
    const dps = Math.max(a.atk || 0, (a.matk || 0) * 1.2) / Math.max(0.2, (a.attackInterval || 1000) / 1000);
    total += Math.sqrt(Math.max(1, ehp) * Math.max(1, dps));
  });
  total = Math.round(total);
  _gvgPowerCache.set(snap, total);
  return total;
}
function gvgCastlePower(castleId) {
  const c = gvgLocal().castles[castleId];
  if (!c) return 0;
  return c.owner.kind === 'player' ? gvgSnapPower(c.owner.snap) : gvgSnapPower(gvgNpcSnap(castleId, c.owner.guild, c.era));
}
// 防守方守住的機率：戰力比 r，r²／(1＋r²)（對等 50%、強一倍 80%）
function gvgDefendChance(defPower, atkPower) {
  const r = defPower / Math.max(1, atkPower);
  return (r * r) / (1 + r * r);
}

/* ---------------- 城的資料 ---------------- */
let _gvg;
function gvgSave() {
  if (!_gvg || tabSessionBlocked()) return false;
  try { localStorage.setItem(GVG_KEY, JSON.stringify(_gvg)); return true; } catch (e) { noteSaveFailure(e); return false; }
}
function gvgReload() { _gvg = undefined; }
/* 舊存檔：每個角色各有一份 → 合併成一份。任一角色佔著就算公會的；多人佔同一座，留戰力最高的守城隊伍 */
function gvgMergeOldSlots() {
  const all = state && state.gvgLocal ? [state.gvgLocal] : [];
  for (let i = 0; i < LEGACY_SLOTS; i++) {
    if (String(i) === String(currentSlot)) continue;
    try {
      const raw = JSON.parse(localStorage.getItem(getSlotKey(i)) || 'null');
      if (raw && raw.gvgLocal) all.push(slimSaveSnapshots(raw).gvgLocal);
    } catch (e) { /* 壞掉的格子略過 */ }
  }
  const olds = all.filter(L => L && L.castles);
  const out = { castles: {}, guildName: (olds.find(L => L.guildName) || {}).guildName || '', log: [] };
  const holders = new Set();
  // 讀檔途中算的戰力不留快取
  const power = sn => { const v = gvgSnapPower(sn); if (sn) _gvgPowerCache.delete(sn); return v; };
  GVG_CASTLES.forEach(d => {
    const has = olds.filter(L => L.castles[d.id] && L.castles[d.id].owner);
    if (!has.length) return;
    const mine = has.filter(L => L.castles[d.id].owner.kind === 'player');
    mine.forEach(L => holders.add(L));
    const best = mine.length ? mine.map(L => [power(L.castles[d.id].owner.snap), L]).sort((a, b) => b[0] - a[0])[0][1] : has[0];
    const c = out.castles[d.id] = best.castles[d.id];
    // 反攻接最晚排的那一輪：不然很久沒上的角色佔的城，一合併就連補好幾輪
    if (mine.length) c.nextRaidAt = Math.max(...mine.map(L => L.castles[d.id].nextRaidAt || 0));
  });
  // 結算接最晚的：已經領過的那幾天不再領一次
  const settle = Math.max(0, ...(holders.size ? [...holders] : olds).map(L => L.nextSettleAt || 0));
  if (settle) out.nextSettleAt = settle;
  const seen = new Set();
  out.log = [].concat(...olds.map(L => Array.isArray(L.log) ? L.log : [])).sort((a, b) => b.at - a.at)
    .filter(e => { const k = e.at + e.text; return !seen.has(k) && seen.add(k); }).slice(0, 30);
  return out;
}
function gvgLocal() {
  let fresh = false;
  if (!_gvg) {
    try { _gvg = JSON.parse(localStorage.getItem(GVG_KEY) || 'null'); } catch (e) { _gvg = null; }
    if (!_gvg || !_gvg.castles) { _gvg = gvgMergeOldSlots(); fresh = true; }
    renameCastleSnaps(_gvg);
  }
  const L = _gvg;
  const now = gameNow();
  GVG_CASTLES.forEach((d, i) => {
    if (L.castles[d.id]) return;
    L.castles[d.id] = { owner: { kind: 'npc', guild: GVG_NPC_GUILDS[(i * 2 + Math.floor(rng() * 2)) % GVG_NPC_GUILDS.length] }, era: 0, since: now, nextRaidAt: now + GVG_RAID_MS * (0.5 + rng() * 0.5) };
  });
  if (!Array.isArray(L.log)) L.log = [];
  if (fresh) {
    Object.values(L.castles).forEach(c => { if (c.owner.kind === 'player') c.owner.guild = gvgGuildName(); });
    gvgSave();
  }
  return L;
}
function gvgGuildName() {
  const g = typeof guildData === 'function' && guildData();   // 有公會就用公會名
  return (g && g.name) || (_gvg && _gvg.guildName) || state.name || '冒險者';
}
function setGvgGuildName(name) {
  const n = String(name || '').trim().slice(0, 12);
  if (!n) return '公會名不能空白。';
  gvgLocal().guildName = n;
  // 自己的城：城主名一起換
  Object.values(gvgLocal().castles).forEach(c => { if (c.owner.kind === 'player') c.owner.guild = n; });
  gvgSave();
  saveGame();
  return null;
}
function gvgIsMine(castleId) { const c = gvgLocal().castles[castleId]; return !!c && c.owner.kind === 'player'; }
function gvgMyCastles() { return GVG_CASTLES.filter(d => gvgIsMine(d.id)); }
function gvgLogPush(text) {
  const L = gvgLocal();
  L.log.unshift({ at: gameNow(), text });
  if (L.log.length > 30) L.log.length = 30;
}
// 易主：存檔、戰報、公告（live＝現在發生的才跑馬燈；離線補算的只寫戰報）
function gvgChangeOwner(castleId, owner, live) {
  const c = gvgLocal().castles[castleId];
  const d = gvgCastleDef(castleId);
  // 自己的城在離線補算時被搶：記下來，上線的離線收益多一條（使用者 2026-12-10）
  if (c.owner.kind === 'player' && owner.kind !== 'player' && !live) {
    const L = gvgLocal();
    (L.lostPending = L.lostPending || []).push({ at: c.nextRaidAt || gameNow(), castle: d.name, by: gvgGuildLabel(owner.guild) });
  }
  c.owner = owner;
  c.era = (c.era || 0) + 1;
  c.since = gameNow();
  const text = `${d.name}被 ${gvgGuildLabel(owner.guild)}佔領了！`;
  gvgLogPush(text);
  if (live && typeof broadcast === 'function') broadcast(text, 'gvg');
  else logMsg(`🏰 ${text}`);
  if (typeof gldCheckAccess === 'function') gldCheckAccess();
}

/* ---------------- 反攻（每 4 小時一輪，離線照算） ---------------- */
function gvgResolveRaid(castleId, live) {
  const L = gvgLocal();
  const c = L.castles[castleId];
  const d = gvgCastleDef(castleId);
  const others = GVG_NPC_GUILDS.filter(g => g !== c.owner.guild);
  const attacker = others[Math.floor(rng() * others.length)];
  const base = gvgSnapPower(gvgNpcSnap(castleId, attacker, 0));
  const atkPower = base * (0.8 + rng() * 0.4);
  const mine = c.owner.kind === 'player';
  if (!mine && rng() < 0.5) return;   // NPC 之間只有一半的輪次真的開打
  // 自己的城：公會的正式公會認證／守護者研究／強化守護者提高守城戰力（js/guild.js）
  const defPower = mine ? gvgSnapPower(c.owner.snap) * (typeof guildGuardMult === 'function' ? guildGuardMult() : 1) : base * (0.8 + rng() * 0.4);
  if (rng() < gvgDefendChance(defPower, atkPower)) {
    if (mine) {
      gvgLogPush(`🛡️ ${d.name}擋下了 ${gvgGuildLabel(attacker)}的進攻`);
      if (live) logMsg(`🛡️ ${d.name}擋下了 ${gvgGuildLabel(attacker)}的進攻！`);
    }
    return;
  }
  gvgChangeOwner(castleId, { kind: 'npc', guild: attacker }, live);
}
/* 反攻與結算照時間先後一起補算：離線期間城換過手，結算時是誰的就算誰的 */
function gvgRaidTick(now) {
  const L = gvgLocal();
  const from = now - GVG_CATCHUP_MS;   // 太久以前的不補
  let changed = !L.nextSettleAt;
  if (!L.nextSettleAt) L.nextSettleAt = gvgNextSettleAfter(now);
  if (L.nextSettleAt < from) L.nextSettleAt = gvgNextSettleAfter(from);
  const busy = state.gvg && state.gvg.castleId;   // 正在攻這座城：先不算它的反攻
  const count = {};
  GVG_CASTLES.forEach(d => {
    const c = L.castles[d.id];
    if (c.nextRaidAt < from) c.nextRaidAt = from + rng() * GVG_RAID_MS;
    count[d.id] = 0;
  });
  for (let guard = 0; guard < 200; guard++) {
    let next = null;
    GVG_CASTLES.forEach(d => {
      const c = L.castles[d.id];
      if (d.id === busy || count[d.id] >= GVG_RAID_CATCHUP || c.nextRaidAt > now) return;
      if (!next || c.nextRaidAt < L.castles[next].nextRaidAt) next = d.id;
    });
    const raidAt = next ? L.castles[next].nextRaidAt : Infinity;
    if (L.nextSettleAt <= now && L.nextSettleAt <= raidAt) {
      gvgSettle(now - L.nextSettleAt < 60000);
      L.nextSettleAt = gvgNextSettleAfter(L.nextSettleAt + 1000);
      changed = true;
      continue;
    }
    if (!next) break;
    const c = L.castles[next];
    gvgResolveRaid(next, now - c.nextRaidAt < 60000);
    c.nextRaidAt += GVG_RAID_MS * (0.75 + rng() * 0.5);
    count[next]++; changed = true;
  }
  GVG_CASTLES.forEach(d => {
    const c = L.castles[d.id];
    if (d.id !== busy && c.nextRaidAt <= now) { c.nextRaidAt = now + GVG_RAID_MS * (0.5 + rng() * 0.5); changed = true; }
  });
  if (changed) { gvgSave(); saveGame(); }
}

/* 離線收益要用：先把反攻補算到現在，再取出期間被搶走的城（取完清掉） */
function gvgTakeOfflineLosses() {
  if (!state || (typeof _allyActing !== 'undefined' && _allyActing)) return [];
  gvgRaidTick(gameNow());
  state._gvgTickAt = gameNow();
  const L = gvgLocal();
  const out = L.lostPending || [];
  if (out.length) { delete L.lostPending; gvgSave(); }
  return out;
}

/* ---------------- 每日結算 ---------------- */
// t 之後（含）的下一個結算時刻
function gvgNextSettleAfter(t) {
  const tw = new Date(t + 8 * 3600000);
  let at = Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate(), GVG_SETTLE_HOUR) - 8 * 3600000;
  if (at < t) at += 24 * 3600000;
  return at;
}
// 全帳號一天一份：由結算時在線上、或結算後第一個上線的角色領
function gvgSettle(live) {
  const L = gvgLocal();
  const parts = [];
  GVG_CASTLES.forEach(d => {
    const c = L.castles[d.id];
    parts.push(`${d.name}－${gvgGuildLabel(c.owner.guild)}`);
    if (c.owner.kind !== 'player') return;
    addCashPoints(d.points, 'castle');
    state.gold = (state.gold || 0) + d.gold; zenyIn('castle', d.gold);
    gvgLogPush(`💰 結算：${d.name}是你的，${state.name}獲得 ${d.points} 商城點數＋${d.gold.toLocaleString()} 鋅幣`);
    logMsg(`🏰 攻城結算：${d.name}城主獎勵 ${d.points} 商城點數＋${d.gold.toLocaleString()} 鋅幣。`);
    if (typeof openCastleChests === 'function') openCastleChests(d);   // 神器材料寶箱（js/godly_mats.js）
  });
  if (gvgMyCastles().length && typeof questCount === 'function') questCount('siege', 1);   // 每週任務：結算時有城也算
  if (live && typeof broadcast === 'function') broadcast(`本日攻城結算：${parts.join('、')}`, 'gvg');
}

/* ---------------- 攻城 ---------------- */
function gvgBlockReason(castleId) {
  const d = gvgCastleDef(castleId);
  if (!d) return '沒有這座城。';
  if (gvgIsMine(castleId)) return '這座城已經是你的了。';
  if (state.gvg) return '已經在攻城中。';
  if (state.gmt) return '正在參加吉芬魔法大賽。';
  if (state.dojo) return '正在道館挑戰。';
  if (state.vDuel) return '已經在對戰中。';
  if (state.bossChallenge || state.bossHunt) return '正在挑戰或討伐首領。';
  if (!(state.hp > 0)) return '倒下時不能進城。';
  return null;
}
function gvgSpawn(srcId, d, a, extra) {
  const src = MONSTERS[srcId];
  if (!src) return null;
  const id = 'gvg_' + srcId;
  if (!MONSTERS[id]) MONSTERS[id] = Object.assign({}, src, { id, exp: 0, jobExp: 0, drops: [], isBoss: false, isMvp: false });
  if (typeof MOB_MOVE !== 'undefined' && MOB_MOVE[srcId]) MOB_MOVE[id] = MOB_MOVE[srcId];
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const def = MONSTERS[id];
  const mon = Object.assign({ defId: id, hp: def.hp, maxHp: def.hp, id: state.monsterIdCounter, spawnedAt: gameNow(), d, a }, extra || {});
  state.monsters.push(mon);
  state.monster = state.monsters[0];
  return mon;
}
function gvgSpawnEmperium() {
  const g = state.gvg;
  if (!g) return;
  const mon = gvgSpawn(GVG_EMPERIUM_SRC, 4, 0, { hp: 100, maxHp: 100 });
  if (!mon) { gvgCapture(); return; }
  if (typeof setMonDamageRule === 'function') setMonDamageRule(mon, { fixed: 1 });
  g.empId = mon.id;
  g.phase = 'emperium';
  logMsg('💎 守城隊伍倒下了，華麗金屬出現！把它打破！');
}
function gvgEnter(castleId) {
  const why = gvgBlockReason(castleId);
  if (why) { logMsg('⚠️ ' + why); return false; }
  const d = gvgCastleDef(castleId);
  const c = gvgLocal().castles[castleId];
  return gvgBegin(d, gvgNpcSnap(castleId, c.owner.guild, c.era), { era: c.era }, `🏰 ${d.name}：${gvgGuildLabel(c.owner.guild)}的隊伍守著城！`);
}
function gvgSparEnter() {
  const why = gvgBlockReason(GVG_SPAR.id);
  if (why) { logMsg('⚠️ ' + why); return false; }
  // 我方幾個人就派幾個（同伴不能進場，不算）：一個人來的不用一打三
  const n = 1 + allyAliveList().filter(a => !isCompanion(a)).length, snap = gvgNpcSnap(GVG_SPAR.id, '新兵', 0);
  return gvgBegin(GVG_SPAR, Object.assign({}, snap, { members: snap.members.slice(0, n) }), { spar: true }, '🏰 練習賽開始！新兵們握緊了武器。');
}
/* 進城開打（單機城與共有城 js/gvg_shared.js 共用）。extra 併進 state.gvg */
function gvgBegin(d, snap, extra, text) {
  const m = MAPS.find(x => x.id === GVG_MAP);
  if (m) m.name = d.name;
  if (!changeMap(GVG_MAP, { party: true })) return false;
  state.monsters = []; state.monster = null; state.bossCasts = [];
  state.gvg = Object.assign({ castleId: d.id, phase: 'defenders', enteredAt: gameNow(), empId: null }, extra);
  logMsg(text);
  if (!startActorBattle(snap, { label: '攻城戰', dmgRate: GVG_DMG_RATE, limitMs: GVG_DEFENSE_LIMIT_MS, team: true, noRevive: true, standoffMs: GVG_STANDOFF_MS, onEnd: gvgDefendersEnd })) {
    gvgExit('進城失敗。');
    return false;
  }
  if (typeof _actorBattle !== 'undefined' && _actorBattle && !d.plain) gvgPrebuffWorld(_actorBattle.world);
  if (typeof playMapMusic === 'function') playMapMusic();   // changeMap 不換配樂
  saveGame();
  return true;
}
function gvgDefendersEnd(win, info) {
  if (!state.gvg) return;
  if (win && state.gvg.spar) { state.gvg.won = true; gvgExit('練習賽贏了！'); return; }
  if (win) { gvgSpawnEmperium(); return; }
  gvgExit(`攻城失敗（${info && info.why ? info.why : '敗北'}）`, true);
}
let gvgLastStats = null;   // 上一場攻城的戰鬥統計（測試、統計表讀）
function gvgExit(why, lost) {
  const g = state.gvg;
  if (!g) return;
  /* 打輸＝死亡後才被送出城，負面狀態不能帶出來（使用者 2026-12-23）；打贏時，中途倒下的人也一樣 */
  if (lost || !(state.hp > 0)) clearPlayerBadStatus();
  allyList().forEach(a => { if (a && (lost || a._downed)) withAlly(a, clearPlayerBadStatus); });
  state.gvg = null;
  if (typeof questMark === 'function') {   // 支線：正式攻城輸贏都算，中途自己離開不算
    if (g.spar ? g.won : lost || g.captured) questMark(g.spar ? 'gvgSpar' : 'siege');
  }
  if (!g.spar && (lost || g.captured) && typeof questCount === 'function') questCount('siege', 1);   // 每週任務
  if (g.shared && !g.captured) gvgSharedFail(g.lockId);
  if (state.vDuel) endVirtualDuel(false, '離開城堡');
  // 戰鬥統計表（使用者 2026-12-12）：打贏打輸都跳。守城隊伍那場對戰結束時已算好（js/actor_battle.js actorLastStats）
  if (typeof actorLastStats !== 'undefined' && actorLastStats) {
    const d = gvgCastleDef(g.castleId);
    gvgLastStats = Object.assign({ castle: d ? d.name : '', captured: !!g.captured, won: !!g.won, spar: !!g.spar, why: why || '' }, actorLastStats);
    actorLastStats = null;
    if (typeof showGvgStats === 'function') showGvgStats(gvgLastStats);
  }
  state.monsters = (state.monsters || []).filter(m => !String(m.defId).startsWith('gvg_'));
  state.monster = state.monsters[0] || null;
  if (!(state.hp > 0)) { state.hp = state.maxHp; state.sp = state.maxSp; }   // 倒下的人被送出城、在城裡療傷
  if (why) logMsg('🏰 ' + why);
  if (state.mapId === GVG_MAP) { changeMap(GVG_TOWN, { party: true }); if (typeof playMapMusic === 'function') playMapMusic(); }
  saveGame();
  if (typeof renderMapTab === 'function') renderMapTab();
}
function gvgLeave() { gvgExit('離開了城堡。'); }
/* 打破華麗金屬：存下自己隊伍的快照，成為城主 */
function gvgCapture() {
  const g = state.gvg;
  if (!g || g.captured) return;
  if (g.shared) { gvgSharedCapture(g); return; }
  g.captured = true;
  const c = gvgLocal().castles[g.castleId];
  const d = gvgCastleDef(g.castleId);
  gvgChangeOwner(g.castleId, { kind: 'player', guild: gvgGuildName(), name: state.name, snap: snapshotParty() }, true);
  c.nextRaidAt = Math.max(c.nextRaidAt, gameNow() + GVG_GRACE_MS);
  gvgSave();
  logMsg(`🎉 你成為 ${d.name} 的城主！你的隊伍會留下來守城；每天 ${GVG_SETTLE_HOUR}:00 結算時城還是你的，就拿 ${d.points} 商城點數＋${d.gold.toLocaleString()} 鋅幣。`);
  gvgExit(null);
}
/* 守城隊伍換成目前的隊伍（要在主城） */
function gvgUpdateDefense(castleId) {
  if (!gvgIsMine(castleId)) return '這座城不是你的。';
  if (state.mapId !== GVG_TOWN) return '要在主城才能更新守城隊伍。';
  const c = gvgLocal().castles[castleId];
  c.owner.snap = snapshotParty();
  c.owner.name = state.name;
  gvgSave();
  logMsg(`🛡️ ${gvgCastleDef(castleId).name}的守城隊伍換成了目前的隊伍。`);
  saveGame();
  return null;
}

/* 每拍（tickBossFight 呼叫） */
function tickGvg(now) {
  if (!state || typeof _allyActing !== 'undefined' && _allyActing) return;
  if (!state._gvgTickAt || now - state._gvgTickAt >= GVG_TICK_MS) {
    state._gvgTickAt = now;
    gvgRaidTick(now);
    gvgSharedTick(now);
  }
  const g = state.gvg;
  if (!g) return;
  if (state.mapId !== GVG_MAP) { state.gvg = null; return; }
  if (g.phase === 'emperium' && !(state.monsters || []).some(m => m.id === g.empId && m.hp > 0)) gvgCapture();
}
/* 玩家倒下：留在城裡，隊友還站著就繼續；全倒才算輸。回傳 true＝已處理 */
function gvgOnPlayerDown() {
  state.hp = 0;
  if (allyAliveList().length) { logMsg('💀 你倒下了！隊友繼續作戰（攻城中沒有復活）。'); return true; }
  gvgExit('攻城失敗（全隊倒下）。', true);
  return true;
}
/* 玩家倒下後的每拍：隊友、怪物、敵方隊伍照跑 */
function gvgDownedTick() {
  const now = gameNow();
  if (!allyAliveList().length) return gvgExit('攻城失敗（全隊倒下）。', true);
  // 毒、出血、地面技能、隊友異常照跳；怪物攻速吃增減益（盤查 G6）
  if (now - (state._lastSlowTick || 0) >= 1000) { state._lastSlowTick = now; tickAllyRegen(); combatDotTick(); alliesTick(); }
  tickSongDrainAll();
  const dt = Math.min(1000, now - (state._lastMoveTick || now));
  state._lastMoveTick = now;
  tickGroundUnits(now);
  tickMonsterMovement(dt, now);
  tickAllyFormation(dt);
  tickBossFight(dt, now);
  if (!state.gvg) return;
  alliesCastTick(now);
  downedMonstersAttack(now);
  tickActorBattle(now);
  if (typeof onTickUI === 'function') onTickUI();
}
// 讀檔：攻城中斷就放回主城；舊的雲端欄位不用了
function gvgOnLoad() {
  if (state.gvg) state.gvg = null;
  if (state.mapId === GVG_MAP) state.mapId = GVG_TOWN;
  gvgLocal();   // 第一次：把各角色的舊城池資料合併
  if (gldCastleOf(state.mapId) && !gldCanEnter(state.mapId)) state.mapId = GVG_TOWN;   // 城丟了：放回主城
  delete state.gvgRewardDay;
  if (localStorage.getItem(GVG_KEY)) delete state.gvgLocal;   // 合併有存成功才拿掉舊的
}

/* ---------------- 公會地城（使用者 2026-12-07：把官方公會地城加回來，融入攻城）----------------
   官方刷怪檔 gld_re.txt 四個領地（各 2 層＋深淵迴廊）與 gld_dunSE.txt 兩個二代攻城地城，三座城分管；佔著那座城，隊伍就能從攻城戰管理員進去。
   城被反攻搶走時人在裡面就被送回主城。地城不接世界地圖的路，只能從管理員進、按「離開地城」出。
   怪用 rAthena 編號對到 MONSTERS.imgId；boss_monster 放進 WORLD_BOSSES（首領挑戰那套），其他照數量當權重。 */
const GLD_REALMS = [
  { castle: 'castle_1', realm: '巴爾德', maps: [
    ['gld_dun01', '公會地下密穴（巴爾德）', [[1311, 30], [1306, 55], [1307, 3]], [1150]],
    ['gld_dun01_2', '公會地下密穴 2樓（巴爾德）', [[1290, 50], [1301, 15], [1309, 20]], [1115]],
    ['gld2_pay', '深淵迴廊：太古之風', [[1290, 60], [1301, 25], [1309, 30], [2254, 1], [2288, 5]], [2253]],
  ] },
  { castle: 'castle_1', realm: '施瓦茲巴德', maps: [   // 二代攻城（gld_dunSE.txt）
    ['schg_dun01', '公會地下密穴（施瓦茲巴德）', [[1978, 20], [1979, 20], [1977, 15], [1976, 15]], []],
  ] },
  { castle: 'castle_2', realm: '艾魯納斐斯', maps: [
    ['arug_dun01', '公會地下密穴（艾魯納斐斯）', [[1974, 22], [1975, 22], [1796, 22], [1870, 18], [1797, 5]], []],
  ] },
  { castle: 'castle_2', realm: '盧恩', maps: [
    ['gld_dun02', '公會地下密穴（盧恩）', [[1303, 30], [1305, 25], [1304, 15]], [1059]],
    ['gld_dun02_2', '公會地下密穴 2樓（盧恩）', [[1294, 30], [2133, 40], [1289, 3]], [1147]],
    ['gld2_ald', '深淵迴廊：英雄之淚', [[1294, 60], [2133, 70], [1289, 3], [2252, 1], [2288, 5]], [2251]],
  ] },
  { castle: 'castle_3', realm: '女武神', maps: [
    ['gld_dun03', '公會地下密穴（女武神）', [[1300, 35], [1293, 35]], [1039]],
    ['gld_dun03_2', '公會地下密穴 2樓（女武神）', [[2284, 13], [2285, 23], [2286, 23], [2287, 23], [1296, 1]], [1785]],
    ['gld2_prt', '深淵迴廊：戰士之路', [[2284, 25], [2285, 35], [2286, 35], [2287, 35], [2250, 1], [2288, 5]], [2249]],
  ] },
  { castle: 'castle_3', realm: '布里頓尼亞', maps: [
    ['gld_dun04', '公會地下密穴（布里頓尼亞）', [[1292, 10], [1298, 55], [1291, 25], [1120, 1]], [1046]],
    ['gld_dun04_2', '公會地下密穴 2樓（布里頓尼亞）', [[2282, 15], [2283, 15], [2281, 45], [1302, 1]], [1272]],
    ['gld2_gef', '深淵迴廊：亡者之丘', [[2282, 20], [2283, 20], [2281, 80], [1302, 1], [2256, 1], [2288, 5]], [2255]],
  ] },
];
const GLD_MAP_CASTLE = {};
(function buildGuildDungeons() {
  if (typeof MAPS === 'undefined' || typeof MONSTERS === 'undefined') return;
  const byImg = {};
  for (const m of Object.values(MONSTERS)) {
    if (!m || !m.imgId) continue;
    const cur = byImg[m.imgId];
    if (!cur || m.id.length < cur.id.length) byImg[m.imgId] = m;   // 同編號取本尊（變體 id 比較長：c1_、md_…）
  }
  const floorSrc = typeof MAP_FLOOR_GRF !== 'undefined' ? MAP_FLOOR_GRF : null;
  // 深淵魔影／鏡妖／暗黑祭司沒有自己的圖：借原版（魔影借迅捷版那張）；鏡妖名稱原本跟魔影重複
  if (typeof MON_IMG_FALLBACK !== 'undefined') Object.assign(MON_IMG_FALLBACK, { 2281: 2819, 2282: 1260, 2283: 1198 });
  if (MONSTERS.gld_dark_frame) MONSTERS.gld_dark_frame.name = '深淵鏡妖';
  GLD_REALMS.forEach(r => r.maps.forEach(([id, name, mobs, bosses]) => {
    GLD_MAP_CASTLE[id] = r.castle;
    if (MAPS.some(m => m.id === id)) return;
    // 本作標成首領的（狂暴月夜貓、迷幻之王、行妖術者…）走首領清單，跟其他地圖一樣要開首領模式才出
    const all = mobs.map(([rid, n]) => byImg[rid] && { id: byImg[rid].id, weight: n }).filter(Boolean);
    const isBoss = x => MONSTERS[x.id].isBoss || MONSTERS[x.id].isMvp;
    const monsters = all.filter(x => !isBoss(x));
    bosses = bosses.map(rid => byImg[rid] && byImg[rid].id).filter(Boolean).concat(all.filter(isBoss).map(x => x.id));
    const lvs = monsters.map(x => MONSTERS[x.id].level);
    MAPS.push({ id, imgId: 0, name, monsters, bg: 'map-dungeon', guildDungeon: r.castle,
      lv: lvs.length ? String(Math.round(lvs.reduce((a, b) => a + b, 0) / lvs.length)) : '' });
    if (typeof WORLD_BOSSES !== 'undefined' && bosses.length) WORLD_BOSSES[id] = bosses;
    // 地板與音樂借古城地下（官方公會地城也是城堡地下）；深淵迴廊借深淵湖
    const like = id.startsWith('gld2_') ? 'abyss_01' : 'gl_dun01';
    if (floorSrc && !floorSrc[id] && floorSrc[like]) floorSrc[id] = floorSrc[like];
    if (typeof MAP_BGM !== 'undefined' && !MAP_BGM[id] && MAP_BGM[like]) MAP_BGM[id] = MAP_BGM[like];
  }));
})();
function gldCastleOf(mapId) { return GLD_MAP_CASTLE[mapId] || null; }
function gldCanEnter(mapId) { const c = gldCastleOf(mapId); return !!c && gvgIsMine(c); }
function gldBlockReason(mapId) {
  const c = gldCastleOf(mapId);
  if (!c) return '沒有這個地城。';
  if (!gvgIsMine(c)) return `要先佔領${(gvgCastleDef(c) || {}).name || '那座城'}。`;
  if (state.mapId === mapId) return '你已經在這裡了。';
  if (state.gvg || state.gmt || state.dojo || state.vDuel) return '正在進行其他活動。';
  if (state.bossChallenge || state.bossHunt) return '正在挑戰或討伐首領。';
  if (!(state.hp > 0)) return '倒下時不能進去。';
  return null;
}
/* 進地城：在主城（管理員那裡）或已經在同區地城換樓層，整隊一起過去 */
function gldEnter(mapId) {
  const why = gldBlockReason(mapId);
  if (why) { logMsg('⚠️ ' + why); return why; }
  if (typeof cancelTravel === 'function') cancelTravel(true);
  if (!changeMap(mapId, { party: true })) return '進不去。';
  logMsg(`🏰 進入「${(MAPS.find(m => m.id === mapId) || {}).name}」。`);
  if (typeof renderMapBackground === 'function') renderMapBackground();
  if (typeof playMapMusic === 'function') playMapMusic();
  return null;
}
function gldLeave(why) {
  if (!gldCastleOf(state.mapId)) return false;
  if (why) logMsg('🏰 ' + why);
  changeMap(GVG_TOWN, { party: true });
  if (typeof renderMapBackground === 'function') renderMapBackground();
  if (typeof playMapMusic === 'function') playMapMusic();
  if (typeof renderMapTab === 'function') renderMapTab();
  return true;
}
/* 城被搶走：人在那座城的地城裡就送回主城（反攻結算 gvgChangeOwner 之後呼叫） */
function gldCheckAccess() {
  if (gldCastleOf(state.mapId) && !gldCanEnter(state.mapId)) gldLeave('城被搶走了，公會地城的門關上，你被送回主城。');
}
