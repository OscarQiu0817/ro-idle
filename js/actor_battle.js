/* 隊伍快照與敵對隊伍（T55 前置，方案 B，使用者 2026-11-13）
   攻城戰的守城方＝某位玩家的三人組快照。挑戰時把快照還原成完整角色，**用玩家的戰鬥引擎**打：
   裝備、精煉、卡片、技能、技能格、自動施放、站姿全部照快照，不是換算成怪物。

   做法是「雙世界」：
     我方世界＝平常的 state；敵方三人在這裡是三隻代理怪（actorProxy），只當目標、不出手
     敵方世界＝快照隊長的 state（隊友掛在 allies）；我方三人在那裡是代理怪，一樣只當目標
   每拍先跑我方（gameTick），再把 state 換成敵方世界跑一次戰鬥（playerCombatStep＋隊友）。
   傷害：代理怪被打的那一下，當場換回挨打那邊的世界，用玩家挨打的同一支（monsterMeleeHit）
   算完全迴避、格擋、卡片減傷、護盾、反射與受擊觸發，扣在本人身上，代理怪血量跟著本人
   （2026-12-12 盤查 G2：以前用差值直接扣血，減免整條跳過）。
   異常、減益、防禦迴避數值每拍在代理怪與本人之間同步（G1、G4）。
   補血、增益各自在自己的世界生效，同步時一起帶過去。
   敵方世界執行時不存檔、不寫日誌、不放畫面特效。

   快照只在本機（攻城原型存 localStorage）；上傳雲端前要先跟使用者確認（見 docs/GUILD_WAR_PLAN.md）。
   這個檔案在 gmt.js 之後載入。 */

const PARTY_SNAPSHOT_VERSION = 1;
// 快照不需要的欄位（背包、倉庫、圖鑑、日誌、錢、進度類）
const PARTY_SNAPSHOT_DROP = ALLY_SNAPSHOT_DROP.concat(['gold', 'cashPoints', 'offlineLog', 'mainQuest', 'gmt', 'gmtLast',
  'vDuel', 'bossChallenge', 'bossHunt', 'bossUnlocked', 'bossKills', 'castle', 'relics', 'instances']);

function snapshotOfActor(st) {
  // 底線開頭的是執行期暫存（治療目標、戰鬥中的參照），會繞成迴圈，一律不存
  const skip = new Set(['allies', 'monsters', 'monster', 'inventory', 'warehouse', 'codex', 'log', 'gvgLocal']);   // gvgLocal：見 stripNestedGvgLocal
  const o = JSON.parse(JSON.stringify(st, (k, v) => (k && (k[0] === '_' || skip.has(k)) ? undefined : v)));
  // 只留身上穿的裝備個體（精煉、卡片）
  const inst = {};
  Object.values(st.equip || {}).forEach(ref => { if (ref && st.instances && st.instances[ref]) inst[ref] = st.instances[ref]; });
  PARTY_SNAPSHOT_DROP.forEach(k => { delete o[k]; });
  Object.keys(o).forEach(k => { if (k[0] === '_') delete o[k]; });
  o.name = st.name || st._allyName || '冒險者';
  o.instances = JSON.parse(JSON.stringify(inst));
  return o;
}
/* 玩家＋同一張圖上的隊友。mats＝消耗品與箭矢（照當下數量；技能耗材、自動喝水用） */
function snapshotParty() {
  if (!state) return null;
  const members = [state].concat(allyList().filter(a => a && allyOnThisMap(a)));
  const mats = (state.inventory || [])
    .filter(r => r && !r.instanceId && r.qty > 0 && ITEMS[r.item] && (ITEMS[r.item].type === 'consumable' || ITEMS[r.item].type === 'ammo'))
    .map(r => ({ item: r.item, qty: r.qty }));
  // 站位（前到後，members 的索引）：隊友的 _fid 不進快照，所以換成索引存（使用者 2026-12-12：攻城也照站位挨打）
  const order = formationOrder().map(k => members.indexOf(formationMember(k))).filter(i => i >= 0);
  return { v: PARTY_SNAPSHOT_VERSION, takenAt: gameNow(), leader: state.name || '冒險者', members: members.map(snapshotOfActor), mats, order };
}
/* 還原成一個「世界」：隊長的 state，隊友掛在 allies。mapId 對齊目前地圖 */
function restoreSnapshotParty(snap, mapId) {
  if (!snap || !Array.isArray(snap.members) || !snap.members.length) return null;
  const actors = snap.members.map((raw, i) => buildAllySnapshot(raw, 'snap' + i)).filter(Boolean);
  if (!actors.length) return null;
  const W = actors[0];
  W.allies = actors.slice(1);
  W.mapId = mapId;
  actors.forEach(a => { a._homeMapId = mapId; a._allyName = a.name || a._allyName; });
  W.inventory = (snap.mats || []).map(r => ({ item: r.item, qty: r.qty }));
  W.monsters = []; W.monster = null; W.buffs = W.buffs || []; W.cooldowns = W.cooldowns || {};
  W._lastSlowTick = 0; W._lastMoveTick = 0;
  // 站位順序（前到後）：快照有記就照記的，沒有（NPC 守城隊）就照隊員順序
  const ord = Array.isArray(snap.order) ? snap.order.filter(i => actors[i]) : [];
  actors.forEach((a, i) => { if (!ord.includes(i)) ord.push(i); });
  W._front = ord.map(i => actors[i]);
  return W;
}

/* ---------------- 代理怪 ----------------
   一位角色在對面世界的樣子：防禦、迴避、屬性照他算好的數值，外觀走紙娃娃 */
let _actorProxySeq = 0;
function withActorState(st, fn) {
  const saved = state, sa = _allyActing, so = _allyOwnerState;
  state = st; _allyActing = null; _allyOwnerState = null;
  try { return fn(); } finally { state = saved; _allyActing = sa; _allyOwnerState = so; }
}
/* 守城方要走到多近（使用者 2026-12-13：巫師、祭司一路走到弓箭手身上）：
   以前用普攻射程，法杖、鈍器都是 1 格。改成跟我方隊友一樣看「技能＋普攻」最遠的射程（當下 SP、冷卻），
   只會補血、沒有攻擊技能的留在治癒術射程，不走過來貼身揮錘 */
function actorEngageRange(actor) {
  return withActorState(actor, () => {
    try {
      const w = playerAttackRange();
      // 只看 SP 夠不夠（含 SP 保留 %），不看當下詠唱、後延遲（playerEngageRange 會看，巫師每放一招就往前走一段）
      let r = w;
      if (state.autoSkill && state.autoSkillConfig) {
        for (const sl of autoSkillSlots(state.autoSkillConfig)) {
          const sk = sl && sl.skillId && findSkillForUse(sl.skillId);
          const lv = sk && autoSlotLv(sl, sk);
          if (lv && skillDealsDamage(sk) && state.sp >= skillSpCost(sk, lv) && state.sp / state.maxSp * 100 >= (sl.spThreshold || 0)) r = Math.max(r, skillRangeCells(sk, lv));
        }
      }
      if (r <= w && ((state.learnedSkills || {}).al_heal || 0) > 0 && SKILLS.al_heal) r = Math.max(r, skillRangeCells(SKILLS.al_heal, state.learnedSkills.al_heal));
      return Math.max(1, r || 1);
    } catch (e) { return 1; }
  });
}
function actorProxyDef(actor, side, idx) {
  const id = 'actor_' + side + '_' + idx + '_' + (++_actorProxySeq);
  const info = (typeof vfoeJobInfo === 'function' && vfoeJobInfo(actor.jobId)) || null;
  const range = side === 'foe' ? actorEngageRange(actor) : withActorState(actor, () => { try { return playerAttackRange(); } catch (e) { return 1; } });
  const def = {
    id, name: actor.name || actor._allyName || '冒險者', icon: '🧑', imgId: 0,
    level: actor.baseLevel || 1, hp: actor.maxHp || 1, atk: 0,
    // 怪物資料的 def／mdef 是硬防（比例減傷），軟防另列；actor.def 是硬＋軟的總和，拿來用會讓軟防算兩次
    def: actor.defHard || 0, defSoft: actor.defSoft || 0, mdef: actor.mdefHard || 0, mdefSoft: actor.mdefSoft || 0,
    hit: actor.hit || 0, flee: actor.flee || 0, atkInterval: 999,
    // 不給 elementResistance：給了會蓋過 element，插屬性鎧甲照吃全額（盤查 G3）
    race: 'humanoid', size: 'medium', element: actor.playerElement || 'none',
    isBoss: false, isMvp: false, isVirtual: true, actorProxy: true, exp: 0, jobExp: 0, drops: [],
    look: {
      job: (typeof SPRITE_ALIAS !== 'undefined' && SPRITE_ALIAS[actor.jobId]) || actor.jobId,
      gender: actor.gender || 'male', hairStyle: actor.hairStyle || 1, hairColor: actor.hairColor || 0,
      hatViews: [0, 0, 0], weaponCat: info ? info.weapon : 'sword1',
      shieldView: typeof paperdollShieldView === 'function' && typeof equipRefItem === 'function' ? paperdollShieldView(equipRefItem(actor, 'shield')) : 0,
    },
  };
  Object.assign(def, actorProxyStats(actor));
  MONSTERS[id] = def;
  if (typeof MOB_MOVE !== 'undefined') {
    MOB_MOVE[id] = { range: Math.max(1, range || 1), walkMs: 150, aggressive: side === 'foe', immobile: side !== 'foe' };
  }
  return def;
}

/* 代理怪的防禦、迴避、屬性照本人「現在」的數值（含增益、挑釁之類的減益）。
   開打時抄一次、之後每拍再抄（盤查 G4：以前只抄一次，守城方開場增益與中途的增益都沒算到） */
function actorProxyStats(actor) {
  return withActorState(actor, () => {
    const [h, sft] = debuffedDef(state.defHard || 0, state.defSoft || 0);
    const mb = buffMult('def').mult;
    return {
      def: Math.round(h), defSoft: Math.round(sft),
      mdef: Math.round((state.mdefHard || 0) * mb), mdefSoft: Math.round((state.mdefSoft || 0) * mb),
      flee: effectiveFleeWithBuff(), hit: state.hit || 0, element: state.playerElement || 'none',
    };
  });
}

/* ---------------- 對戰 ----------------
   _actorBattle = { world, home, foes:[{monId, defId, actor, down}], mine:[{ref, def, mon}], pend, onEnd } */
let _actorBattle = null;
/* 受到的傷害打折：代理怪的 hp 改成存取器，扣血時只扣 rate 倍（補血不打折）。
   在扣血當下就打折，擊倒判定才會跟著打折後的血量走。
   fixed：每次扣血固定扣這麼多（華麗金屬：每下 1 滴）。 */
function setMonDamageRule(mon, rule, onHurt) {
  let hp = mon.hp;
  const r = rule || {};
  Object.defineProperty(mon, '_hp', { value: hp, writable: true, enumerable: false, configurable: true });
  Object.defineProperty(mon, 'hp', {
    enumerable: true, configurable: true,
    get() { return this._hp; },
    set(v) {
      if (v < this._hp) {
        // 打折後取整數、至少扣 1（以前直接乘 0.3，血量與跳出的數字會帶一長串小數，使用者 2026-12-06）
        const d = r.fixed != null ? r.fixed : (r.rate != null ? Math.max(1, Math.round((this._hp - v) * r.rate)) : this._hp - v);
        // onHurt：攻城代理怪，這一下交給挨打的本人算減免，回傳本人扣完後的血量
        v = onHurt ? onHurt(d) : this._hp - d;
      }
      this._hp = v;
    },
  });
}
// 同步用：直接改血量，不經過打折
function setRawHp(mon, v) { if (Object.prototype.hasOwnProperty.call(mon, '_hp')) mon._hp = v; else mon.hp = v; }
const ACTOR_BATTLE_LIMIT_MS = 5 * 60 * 1000;
/* 開場兩邊隔多遠（格）：以前 5～6 格，一進場就貼臉，遠程第一下就打到（使用者 2026-12-12：先分開站一點）。
   不超過 MON_DESPAWN_DIST（20），不然滿血的代理怪會被當成走遠的怪收掉 */
const ACTOR_BATTLE_START_D = 12;
const ACTOR_BATTLE_ROW_GAP = 1.2;
/* 敵方世界執行時靜音的畫面／音效函式（引擎用 typeof 呼叫的那些） */
const ACTOR_FX_MUTE = ['logMsg', 'pushCombatLog', 'playAttackAnim', 'playAttackSound', 'playEventSfx', 'playHitSound', 'playMonsterDie', 'playSkillSound',
  'playStatusSound', 'showComboTotal', 'showDamageFloat', 'showDamageFloatAt', 'showElementFloat', 'showPlayerFloat',
  'showSkillCastEffect', 'showSkillHitNumbers', 'showSkillNameFloat', 'triggerMonsterDie', 'triggerMonsterHit',
  'playPlayerMultiSwing', 'playArrowShot', 'playBlockFx', 'showLuckyBubble', 'playSkillHitFx',
  'updatePlayerSprite', 'renderLog', 'renderAll', 'renderMapTab', 'renderMapBackground', 'playMapMusic', 'onTickUI'];
const _noop = () => {};

function startActorBattle(snap, opts) {
  const o = opts || {};
  const why = typeof virtualDuelBlockReason === 'function' ? virtualDuelBlockReason() : null;
  if (why) { logMsg('⚠️ ' + why); return false; }
  const standoff = Math.max(0, o.standoffMs || 0);
  const W = restoreSnapshotParty(snap, state.mapId);
  if (!W) { logMsg('⚠️ 讀不到對手的隊伍資料。'); return false; }
  if (o.noRevive) W.noRevive = true;
  const now = gameNow();
  state.monsters = [];
  state.bossCasts = [];
  /* 前排排在最前面、站得最近：雙方都是先打 monsters[0]（使用者 2026-12-12：攻城照站位挨打） */
  const foes = (W._front || [W].concat(W.allies)).map((a, i) => {
    const def = actorProxyDef(a, 'foe', i);
    state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
    const mon = { defId: def.id, hp: a.hp, maxHp: a.maxHp, id: state.monsterIdCounter, spawnedAt: now, d: ACTOR_BATTLE_START_D + i * ACTOR_BATTLE_ROW_GAP, a: -0.4 + i * 0.4, vfoe: true };
    const f = { monId: mon.id, defId: def.id, actor: a, down: false };
    setMonDamageRule(mon, o.dmgRate != null ? { rate: o.dmgRate } : null, d => actorHitFoe(_actorBattle, f, d));
    state.monsters.push(mon);
    return f;
  });
  const mine = formationOrder().map(formationMember).filter(m => m && (m === state || (allyOnThisMap(m) && !m._downed))).map((m, i) => {
    const def = actorProxyDef(m, 'mine', i);
    const mon = { defId: def.id, hp: m.hp, maxHp: m.maxHp, id: 900000 + i, spawnedAt: now, d: ACTOR_BATTLE_START_D + i * ACTOR_BATTLE_ROW_GAP, a: 0.3 - i * 0.3, vfoe: true };
    const p = { ref: m, def, mon };
    setMonDamageRule(mon, o.dmgRate != null ? { rate: o.dmgRate } : null, d => actorHitMine(_actorBattle, p, d));
    W.monsters.push(mon);
    return p;
  });
  W.monster = W.monsters[0];
  state.monster = state.monsters[0];
  state.vDuel = {
    foes: foes.map(f => f.monId), defs: foes.map(f => f.defId).concat(mine.map(p => p.def.id)),
    startAt: now + standoff, limitMs: o.limitMs || ACTOR_BATTLE_LIMIT_MS, mapId: state.mapId, label: o.label || '隊伍對戰', actor: true, team: !!o.team,
  };
  _actorBattle = { world: W, home: state, foes, mine, pend: null, onEnd: o.onEnd || null, readyAt: standoff ? now + standoff : 0,
    healRate: o.dmgRate != null ? o.dmgRate : 1,
    stats: mine.map(p => actorStatRow(p.ref, 'mine')).concat(foes.map(f => actorStatRow(f.actor, 'foe'))) };
  actorLastStats = null;
  logMsg(`⚔️ ${state.vDuel.label}${standoff ? `：${Math.round(standoff / 1000)} 秒後開打` : '開始'}：${foes.map(f => MONSTERS[f.defId].name).join('、')}！`);
  return true;
}
/* 補血也乘傷害倍率（使用者 2026-12-12：數字都比照一般戰鬥，只是最終結果不管攻擊還是補血都 ×0.3）。
   engine.js 的 healRecvMult 會乘這個：所有補血技（治癒術、光耀之堂這類範圍補血、全隊補血）都經過那裡。兩邊世界都適用 */
function actorHealRate() {
  return typeof _actorBattle !== 'undefined' && _actorBattle && _actorBattle.healRate != null ? _actorBattle.healRate : 1;
}
/* 開場對峙（使用者 2026-12-12：攻城先停 3 秒再開打，有倒數視窗）。
   這段時間兩邊都不動、不打；增益與冷卻照常倒數。畫面讀 actorStandoffLeftMs() 畫倒數（js/ui.js） */
function actorStandoffLeftMs() {
  const B = _actorBattle;
  return B && B.readyAt ? Math.max(0, B.readyAt - gameNow()) : 0;
}
// gameTick 呼叫：對峙中回 true（這拍其餘戰鬥都不跑）
function tickActorStandoff(now) {
  const B = _actorBattle;
  if (!B || !B.readyAt || _allyActing) return false;
  // 計時器跟著現在走，開打那一拍才不會一口氣補上這 3 秒的移動與攻擊
  const hold = st => {
    st._lastMoveTick = now; st.lastAttackTime = now; st.attackAccumulator = 0;
    (st.allies || []).forEach(a => { if (a) { a._lastAttackAt = now; a._atkAccum = 0; } });
    (st.monsters || []).forEach(m => { m.lastAttackTime = now; });
  };
  hold(state); hold(B.world);
  if (now < B.readyAt) return true;
  B.readyAt = 0;
  logMsg('⚔️ 開打！');
  return false;
}
// endVirtualDuel 會清掉代理怪（v.defs），這裡收尾並通知呼叫端
if (typeof onVirtualDuelEnd === 'function') {
  onVirtualDuelEnd((win, info) => {
    const B = _actorBattle;
    if (!B) return;
    _actorBattle = null;
    actorLastStats = actorStatSummary(B, win);
    if (B.onEnd) B.onEnd(win, info);
  });
}

/* ---------------- 換世界 ----------------
   代理怪被打的那一下要在挨打那邊的世界算，打的人可能在另一邊的世界、甚至是換身中的隊友。
   side：'home' 我方世界（平常的 state）／'world' 敵方世界。敵方世界一律靜音、不存檔。 */
function actorMuteFx(B) {
  const live = {};
  ACTOR_FX_MUTE.forEach(k => { if (typeof globalThis[k] === 'function') { live[k] = globalThis[k]; globalThis[k] = _noop; } });
  const W = B.world;
  // 隊長揮擊、放技能時記時間（隊友的 _swingAt 引擎本來就會記）
  if (!live.playAttackAnim) live.playAttackAnim = globalThis.playAttackAnim;
  globalThis.playAttackAnim = () => { W._swingAt = gameNow(); };
  if (live.showSkillCastEffect) globalThis.showSkillCastEffect = () => { W._swingAt = gameNow(); };
  /* 敵方補血的特效（使用者 2026-12-12：守城方神官補血，光柱播到我方畫面的角落、像留在地上）：
     改播在被補那位的代理怪身上；補到的不是守城方的人就不播 */
  if (typeof globalThis.playHealFx === 'function') {
    live.playHealFx = globalThis.playHealFx;
    globalThis.playHealFx = (sk, tgt) => {
      const f = B.foes.find(x => x.actor === tgt);
      if (!f || typeof monSlotAnchor !== 'function' || typeof fxRectOf !== 'function' || typeof playSkillPlanFx !== 'function') return;
      const r = fxRectOf(monSlotAnchor(f.monId));
      if (r) playSkillPlanFx(sk, r);
    };
  }
  /* 守城方放招的特效（使用者 2026-12-20：畫在主角身上）：以前這支沒換掉，施放者一律當成畫面上的主角。
     攻擊技播在被打的那位身上、增益播在施放的代理怪身上 */
  if (live.playSkillHitFx) {
    globalThis.playSkillHitFx = (sk, lv) => {
      const pos = actorFoeFxPos(B, sk);
      if (pos) live.playSkillHitFx(sk, lv, pos);
    };
  }
  B._fxLive = live;
  return () => Object.keys(live).forEach(k => { globalThis[k] = live[k]; });
}
// 守城方這一招要畫在哪（在敵方世界裡呼叫）：{ from 施放者, at 目標的框 }；畫面上找不到人就不畫
function actorFoeFxPos(B, sk) {
  if (!sk || typeof document === 'undefined' || typeof fxRectOf !== 'function') return null;
  const f = B.foes.find(x => x.actor === (_allyActing || state));
  const from = f && document.getElementById('monster-slot-' + f.monId);
  if (!from) return null;
  if (!skillNeedsMonster(sk)) return { from, at: fxRectOf(from) };
  const mon = state.monsters && state.monsters[0];
  const p = mon && B.mine.find(x => x.mon.id === mon.id);
  if (!p) return null;
  const i = p.ref === B.home ? -1 : (B.home.allies || []).indexOf(p.ref);
  const el = document.getElementById(i >= 0 ? 'ally-sprite-' + i : 'player-sprite');
  const at = el && fxRectOf(el);
  return at ? { from, at } : null;
}
function actorRunIn(B, side, fn) {
  const toW = side === 'world';
  const wasW = !!B._inW;
  const g = { st: state, a: _allyActing, o: _allyOwnerState, p: _pendingSwing, s: _suppressSave, src: _hitSrc, what: _hitWhat, sk: _hitSkillId };
  // 換到另一邊是「挨打那邊」在反應（反射、反擊）：不沿用打的人的招式與持續傷害來源，統計才不會記成自己打自己
  _hitSrc = null; _hitWhat = null; _hitSkillId = null;
  let undo = null;
  if (toW && !wasW) {
    B.homePend = _pendingSwing; B.homeSup = _suppressSave;
    undo = actorMuteFx(B);
    _pendingSwing = B.pend; _suppressSave = true;
  } else if (!toW && wasW) {
    // 從敵方世界回我方：解除靜音；這段期間擊倒的代理怪延後到敵方世界跑完再處理
    B.pend = _pendingSwing;
    const live = B._fxLive || {}, cur = {};
    Object.keys(live).forEach(k => { cur[k] = globalThis[k]; globalThis[k] = live[k]; });
    const km = globalThis.killMonster;
    globalThis.killMonster = (d, m) => { (B.killQ = B.killQ || []).push([d, m]); };
    undo = () => { globalThis.killMonster = km; Object.keys(cur).forEach(k => { globalThis[k] = cur[k]; }); };
    _pendingSwing = B.homePend; _suppressSave = B.homeSup;
  }
  state = toW ? B.world : B.home;
  _allyActing = null; _allyOwnerState = null;
  B._inW = toW;
  try { return fn(); } finally {
    if (toW && !wasW) B.pend = _pendingSwing;
    else if (!toW && wasW) B.homePend = _pendingSwing;
    if (undo) undo();
    state = g.st; _allyActing = g.a; _allyOwnerState = g.o; B._inW = wasW;
    _hitSrc = g.src; _hitWhat = g.what; _hitSkillId = g.sk;
    _pendingSwing = toW === wasW ? g.p : (wasW ? B.pend : B.homePend);
    _suppressSave = g.s;
  }
}
// 挨打的人還站著嗎（敵方世界的隊長看 hp，其餘看 _downed）
function actorAlive(a, lead) { return a === lead ? a.hp > 0 : !a._downed && a.hp > 0; }
const actorStubMon = (defId) => ({ id: -1, defId, hp: 1, maxHp: 1, d: 1, a: 0 });

/* 這一下是不是遠距離（反射盾不彈、光之障壁擋）：看攻擊距離，不看兩人站多遠——弓箭手貼臉射也是遠距離。
   普攻看武器射程；技能看技能射程（沒有射程資料的照武器射程）。射程 ≥ RANGED_ATTACK_CELLS 算遠距離 */
function actorHitRanged(atk, kind, skillId) {
  if (kind !== 'melee' && kind !== 'skill') return false;   // 魔法、持續傷害：不是物理，反射本來就不彈
  if (!atk || typeof withActorState !== 'function') return false;
  return withActorState(atk, () => {
    const sk = kind === 'skill' && skillId ? findSkillAnywhere(skillId) : null;
    const r = sk && skillCastRow(skillId) ? skillRangeCells(sk, Math.max(1, skillLv(skillId))) : playerAttackRange();
    return r >= RANGED_ATTACK_CELLS;
  });
}
/* 我方打到守城方的代理怪（我方世界）：換到敵方世界，由守城方本人挨這一下 */
function actorHitFoe(B, f, d) {
  if (_actorBattle !== B || f.down) return 0;
  // 持續傷害跳血：記給當初掛上去的人（_hitSrc，js/engine.js noteDotSrc）
  const src = _hitSrc;
  const atk = src ? src.who : (_allyActing || state);
  const p = B.mine.find(x => x.ref === atk) || B.mine[0];
  const kind = src ? null : _hitKind, what = src ? src.what : _hitWhat;
  const ranged = actorHitRanged(atk, kind, _hitSkillId);
  return actorRunIn(B, 'world', () => {
    const W = B.world, v = f.actor;
    if (!actorAlive(v, W)) return 0;
    const hp0 = v.hp;
    if (p) MONSTERS[p.def.id] = p.def;
    const mon = p && W.monsters.includes(p.mon) ? p.mon : actorStubMon(p ? p.def.id : f.defId);
    const monDef = p ? p.def : MONSTERS[f.defId];
    const run = () => monsterMeleeHit(mon, monDef, { dmg: d, kind, ranged, quiet: true, deferDown: true });
    if (v === W) run(); else withAlly(v, run);
    actorStatHit(B, atk, v, hp0, kind, what, actorAlive(v, W));
    return actorAlive(v, W) ? Math.max(1, Math.round(v.hp)) : 0;
  });
}
/* 守城方打到我方的代理怪（敵方世界）：換回我方世界，由我方本人挨這一下 */
function actorHitMine(B, p, d) {
  if (_actorBattle !== B) return 0;
  const src = _hitSrc;
  const atk = src ? src.who : (_allyActing || state);
  const f = B.foes.find(x => x.actor === atk) || B.foes[0];
  const kind = src ? null : _hitKind, what = src ? src.what : _hitWhat;
  const ranged = actorHitRanged(atk, kind, _hitSkillId);
  return actorRunIn(B, 'home', () => {
    const v = p.ref;
    if (!actorAlive(v, state)) return 0;
    const hp0 = v.hp;
    const mon = (state.monsters || []).find(m => m.id === f.monId) || actorStubMon(f.defId);
    const monDef = MONSTERS[f.defId];
    const who = v === state ? '你' : (v._allyName || '隊友');
    const run = () => monsterMeleeHit(mon, monDef, { dmg: d, kind, ranged, quiet: true, deferDown: true,
      onHurt: x => actorHurtNote(who, x), onDown: () => { B.downPending = true; } });
    if (v === state) run(); else withAlly(v, run);
    actorStatHit(B, atk, v, hp0, kind, what, actorAlive(v, state));
    return actorAlive(v, state) ? Math.max(1, Math.round(v.hp)) : 0;
  });
}

/* ---------------- 戰鬥統計 ----------------
   攻城結束跳的統計表（使用者 2026-12-12：誰被誰、用什麼打倒，總傷害／總回復）。
   敵方世界靜音跑，不能靠戰鬥訊息：傷害在 actorHitFoe／actorHitMine 記，補血在 healStatScope（js/engine.js）記。
   數字都是實際扣掉／補回的量（已乘 GVG_DMG_RATE） */
let actorLastStats = null;   // 上一場結束時的統計（actorStatSummary）
function actorStatRow(ref, side) {
  const job = typeof JOB_TREE !== 'undefined' && JOB_TREE[ref.jobId];
  // skills：每一招的明細 { 招式: { dmg, hits, kills, heal } }（使用者 2026-12-13：自動戰鬥不只放一招）
  return { ref, side, name: ref.name || ref._allyName || '冒險者', job: job ? job.name : '', dmg: 0, taken: 0, heal: 0, potion: 0, downs: [], skills: {} };
}
/* B.rowOf：找不到同一個物件時的備援（道館：切回視窗會把隊友從存檔重讀成新物件，見 dojo.js dojoRowOf） */
const actorStatOf = (B, ref) => (B.stats || []).find(r => r.ref === ref) || (B.rowOf ? B.rowOf(ref) : null) || null;
function actorStatHitLabel(kind, what) {
  if (kind === 'melee') return '普攻';
  return what || '持續效果';
}
function actorStatSkill(r, label) { return r.skills[label] || (r.skills[label] = { dmg: 0, hits: 0, kills: 0, heal: 0 }); }
function actorStatHit(B, atk, v, hp0, kind, what, alive) {
  const d = Math.max(0, hp0 - Math.max(0, v.hp));
  const a = actorStatOf(B, atk), t = actorStatOf(B, v);
  const label = actorStatHitLabel(kind, what);
  if (a) {
    a.dmg += d;
    const k = actorStatSkill(a, label);
    k.dmg += d; k.hits++;
    if (!alive) k.kills++;
  }
  if (!t) return;
  t.taken += d;
  if (!alive) t.downs.push({ by: a ? a.name : '敵人', what: label });
}
/* 人身上的中毒、出血跳血（js/engine.js tickPlayerAilments）：不經過代理怪，打不死人（扣到剩 1） */
function actorStatDot(victim, src, d) {
  const B = typeof _actorBattle !== 'undefined' ? _actorBattle : null;
  if (!B || !B.stats || !(d > 0)) return;
  const a = src ? actorStatOf(B, src.who) : null, t = actorStatOf(B, victim);
  if (t) t.taken += d;
  if (!a) return;
  a.dmg += d;
  const k = actorStatSkill(a, src.what);
  k.dmg += d; k.hits++;
}
/* 補血：fn 前後每個人血量多了多少。'skill' 記給施放者，'potion' 記給喝的人。
   巢狀（技能連發另一個技能）只在最外層記，不重複算；倒地被救起來的不算補血 */
function actorStatHeal(mode, fn) {
  const B = (typeof _actorBattle !== 'undefined' && _actorBattle) || (typeof dojoStatB === 'function' ? dojoStatB() : null);
  if (!B || !B.stats || B._healDepth) return fn();
  const caster = actorStatOf(B, _allyActing || state);
  const label = _hitWhat || '其他';
  const hp0 = B.stats.map(r => r.ref.hp);
  B._healDepth = 1;
  try { return fn(); } finally {
    B._healDepth = 0;
    B.stats.forEach((r, i) => {
      const up = Math.round(r.ref.hp - hp0[i]);
      if (!(up > 0) || !(hp0[i] > 0)) return;
      if (mode === 'potion') r.potion += up;
      else if (caster) { caster.heal += up; actorStatSkill(caster, label).heal += up; }
    });
  }
}
function actorStatSummary(B, win) {
  const W = B.world;
  const rows = (B.stats || []).map(r => {
    // 守城方看對戰自己記的倒下（f.down）：隊長倒下後血量可能被回血、喝水拉回來，只看血量會誤標成存活
    const f = r.side === 'foe' && B.foes.find(x => x.actor === r.ref);
    const alive = r.side === 'mine' ? actorAlive(r.ref, B.home) : !(f && f.down) && actorAlive(r.ref, W);
    return { side: r.side, name: r.name, job: r.job, dmg: Math.round(r.dmg), taken: Math.round(r.taken),
      heal: Math.round(r.heal), potion: Math.round(r.potion), alive, downs: r.downs.slice(),
      skills: Object.keys(r.skills).map(name => ({ name, dmg: Math.round(r.skills[name].dmg), hits: r.skills[name].hits,
        kills: r.skills[name].kills, heal: Math.round(r.skills[name].heal) })).sort((x, y) => (y.dmg + y.heal) - (x.dmg + x.heal)) };
  });
  return { win: !!win, rows };
}

/* 敵方打我方的傷害寫進戰鬥訊息（使用者 2026-12-12：城戰只看得到我打敵人）。
   敵方世界是靜音跑的，每拍（0.1 秒）又可能好幾下，所以每人每秒合併成一行 */
const ACTOR_HURT_LOG_MS = 1000;
function actorHurtNote(who, dmg) {
  const B = _actorBattle;
  if (!B) return;
  B.hurt = B.hurt || {};
  B.hurt[who] = (B.hurt[who] || 0) + dmg;
}
function flushActorHurt(force) {
  const B = _actorBattle;
  if (!B || !B.hurt) return;
  const now = gameNow();
  if (!force && now - (B.hurtAt || 0) < ACTOR_HURT_LOG_MS) return;
  B.hurtAt = now;
  Object.keys(B.hurt).forEach(who => logMsg(`🩸 敵方隊伍對${who}造成 ${B.hurt[who]} 點傷害`));
  B.hurt = {};
}

/* 異常與減益（盤查 G1）：打的人掛在代理怪身上的，轉到本人身上（照本人的抗性擲），再從代理怪拿掉。
   怪物與玩家的十種異常同名；降攻（詛咒以外的 debuffAtk）、降攻速（勿忘我）換成本人的減益。
   本人被冰凍時代理怪也掛冰凍，對面打他必中。run：在本人身上跑（換好世界與身分）的函式 */
function actorSyncAil(mon, run) {
  if (!mon) return;
  const now = gameNow();
  const ail = Object.assign({}, mon.ail || {});
  if (mon.stunnedUntil > now && !Object.keys(ail).some(t => ail[t] > now && MON_AILMENTS[t] && MON_AILMENTS[t].immobile)) ail.stun = mon.stunnedUntil;
  const seen = mon._ailSeen || {};
  // 代理怪的冰被打碎了（breakFreezeOnDamage 刪掉 ail.freeze）：本人的冰也要碎，不然下一拍又鏡像回來
  const broke = seen.freeze > now && !(ail.freeze > now);
  const add = Object.keys(ail).filter(t => ail[t] > now && PLAYER_AILMENTS[t] && ail[t] > (seen[t] || 0) + 50);
  const srcs = add.map(t => dotSrcOf(mon, t));   // 中毒、出血的施放者，跟著轉到本人身上
  const deb = [];
  if (mon.debuffAtk && mon.debuffAtkEnd > now) deb.push(['atkPct', -Math.round((1 - mon.debuffAtk) * 100), mon.debuffAtkEnd]);
  if (mon.debuffAspd && mon.debuffAspdEnd > now) deb.push(['aspdPct', -Math.round((1 - mon.debuffAspd) * 100), mon.debuffAspdEnd]);
  delete mon.debuffAtk; delete mon.debuffAtkEnd; delete mon.debuffAspd; delete mon.debuffAspdEnd;
  const mirror = run(() => {
    if (broke && playerAilActive('freeze')) playerAilBreakOnDamage();
    add.forEach((t, i) => withHitSrc(srcs[i], () => applyPlayerAilment(t, { sec: (ail[t] - now) / 1000 })));
    deb.forEach(([k, v, end]) => { if (v) pDebuffAdd(k, v, (end - now) / 1000); });
    return playerAilActive('freeze') ? state.playerAil.freeze : 0;
  });
  mon.ail = {}; mon.stunnedUntil = 0;
  if (mirror > now) { mon.ail.freeze = mirror; mon._ailSeen = { freeze: mirror }; }
  else mon._ailSeen = {};
}

/* 敵方世界跑一拍戰鬥 */
function runActorWorldTick(B, now) {
  const W = B.world;
  if (B.foes.some(f => f.down && f.actor === W)) { W.hp = 0; W.casting = null; }   // 隊長倒下就出局，不管哪條路補到血都不再出手
  actorRunIn(B, 'world', () => {
    try {
      tickCooldowns(); tickBuffs(); tickAllyBuffs(); tickAllyCooldowns();
      if (now - (W._lastSlowTick || 0) >= 1000) {
        W._lastSlowTick = now;
        if (W.hp > 0) { passiveRegen(); autoUsePotion(); autoUseSpPotion(); autoUseAspdPotion(); tryAutoCastSupportSkills(); }
        combatDotTick();   // 代理怪身上的毒與出血也會跳（扣到我方本人）；隊友的異常
        tickAllyRegen();
        alliesTick();
        if (W.hp > 0) combatSlowTick(); else tickFieldEffects();   // 演奏、三轉每秒效果、肯貝特、冰刃之牆…（盤查 G5）
      }
      tickSongDrainAll();
      const dt = Math.min(1000, now - (W._lastMoveTick || now));
      W._lastMoveTick = now;
      tickGroundUnits(now);
      tickAllyFormation(dt);
      if (W.hp > 0) tickCasting(now);
      alliesCastTick(now);
      if (W.hp > 0) playerCombatStep(dt);
    } catch (e) {
      console.error('敵方隊伍出錯', e);
    }
  });
}
/* 每拍（gameTick 最後）：同步血量與異常、跑敵方世界。傷害本身在被打的當下就換世界算好了（actorHitFoe／actorHitMine） */
function tickActorBattle(now) {
  const B = _actorBattle;
  if (!B || !state || _allyActing) return;
  if (!state.vDuel || !state.vDuel.actor) { _actorBattle = null; return; }
  const W = B.world;
  B.home = state;
  // 1. 守城方倒下的 → 代理怪收掉
  B.foes.forEach(f => {
    if (f.down) return;
    const mon = (state.monsters || []).find(m => m.id === f.monId);
    if (!mon || !actorAlive(f.actor, W)) {
      f.down = true;
      if (f.actor === W) W.hp = 0;
      else { f.actor._downed = true; f.actor.hp = 0; }
      if (mon && mon.hp > 0) { setRawHp(mon, 0); killMonster(MONSTERS[mon.defId], mon); }
    }
  });
  if (!_actorBattle) return;   // 全倒 → endVirtualDuel 已收尾
  // 2. 敵方世界的目標＝我方目前血量與數值；倒下的拿掉、被扶起來的放回去；我方掛的異常轉到守城方本人
  B.mine.forEach(p => {
    const m = p.ref;
    if (!actorAlive(m, state)) return;
    Object.assign(p.def, actorProxyStats(m));
    MONSTERS[p.def.id] = p.def;
    setRawHp(p.mon, m.hp); p.mon.maxHp = m.maxHp;
  });
  // 射程每秒照當下 SP、冷卻重算（SP 用完的巫師要走近揮杖）
  const rangeDue = now - (B._rangeAt || 0) >= 1000;
  if (rangeDue) B._rangeAt = now;
  B.foes.forEach(f => {
    if (f.down) return;
    const mon = state.monsters.find(m => m.id === f.monId);
    if (rangeDue && mon && typeof MOB_MOVE !== 'undefined' && MOB_MOVE[mon.defId]) MOB_MOVE[mon.defId].range = actorEngageRange(f.actor);
    actorSyncAil(mon, fn => actorRunIn(B, 'world', () => (f.actor === W ? fn() : withAlly(f.actor, fn))));
  });
  // 照站位排（被扶起來的放回原本那排，不是排到最後）
  W.monsters = B.mine.filter(p => actorAlive(p.ref, state)).map(p => p.mon);
  W.monster = W.monsters[0] || null;
  B.killQ = [];
  runActorWorldTick(B, now);
  // 3. 敵方世界裡被反擊、反射打倒的守城方代理怪（延後處理，見 actorRunIn）
  (B.killQ || []).splice(0).forEach(([d, m]) => {
    if (_actorBattle === B && state.monsters.includes(m) && m.hp <= 0) killMonster(d, m);
  });
  flushActorHurt(!_actorBattle || !state.vDuel);
  // 我方倒下：敵方世界跑完才處理（倒地可能結束整場對戰）
  if (_actorBattle === B && B.downPending) {
    B.downPending = false;
    if (state.hp <= 0) { state.hp = 0; if (!tryAutoRevive()) onPlayerDown(); }
  }
  if (!_actorBattle || !state.vDuel) return;
  // 4. 守城方的補血、增益、數值 → 代理怪；守城方掛給我方的異常轉到我方本人
  B.mine.forEach(p => {
    if (!actorAlive(p.ref, state) || !W.monsters.includes(p.mon)) return;
    actorSyncAil(p.mon, fn => (p.ref === state ? fn() : withAlly(p.ref, fn)));
  });
  B.foes.forEach(f => {
    if (f.down) return;
    const mon = state.monsters.find(m => m.id === f.monId);
    if (!mon) return;
    Object.assign(MONSTERS[f.defId], actorProxyStats(f.actor));
    mon.maxHp = f.actor.maxHp;
    setRawHp(mon, Math.min(mon.maxHp, Math.max(1, Math.round(f.actor.hp))));   // 守城方血量取整數（回血會帶小數）
    // 出手動作：敵方世界真的揮擊／放技能時，代理怪照他自己的攻速播一輪（ui.js vfoeDollDraw；使用者 2026-12-06：守城方都不動）
    mon._swingAt = f.actor._swingAt || 0;
    mon._swingMs = Math.max(150, Math.min(1500, f.actor.attackInterval || 1000));
    mon._casting = !!f.actor.casting;
  });
}
