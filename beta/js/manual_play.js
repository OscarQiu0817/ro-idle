/* ======================================================================
   手操模式（使用者 2026-11-17）：放置＋手操兩種都支援
   - 開啟後玩家自己走位（WASD／搖桿／點地面）、按攻擊、按技能（自動戰鬥 4 格）
   - 不自動追怪、不漫遊、不自動放攻擊技；輔助技、自動喝水照舊；隊友照舊 AI
   - 只在戰鬥地圖、沒趕路、不在攻城戰時生效；城鎮與趕路照放置跑
   - 離線結算走公式，跟手操無關
   - 自動普攻開關拿掉了（使用者 2026-11-22：開了就等於放置）
   ====================================================================== */
const manualField = () => !_allyActing && !state.travel && !state.gvg && !isInTown();
function manualActive() { return !!(state && state.manualPlay === true && manualField()); }
/* 半手操（使用者 2027-01-02）：打怪、放技能照放置自動跑，玩家只管走位（手機拖曳、電腦點地面或 WASD）。
   走動中照樣普攻和放瞬發技；有詠唱的要站定（自由施法除外），動了就中斷。放開後自動接手。紅圈要自己躲，不動就是硬吃 */
function halfManual() { return !!(state && state.manualPlay === 'half' && manualField()); }
// on：true＝手操、'half'＝半手操、false＝放置
function setManualPlay(on) {
  state.manualPlay = on === 'half' ? 'half' : !!on;
  state._manualTargetId = null;
  state._manualChase = false;
  state._manualQueued = null;
  state._manualDir = null;
  state._manualTo = null;
  saveGame();
}
// 走位輸入（boss_fight.js 的打王手動操控也吃同一組欄位）
function manualMoveActive() {
  return manualActive() || halfManual() || (typeof bossManualActive === 'function' && bossManualActive())
    || (typeof townFreeWalkActive === 'function' && townFreeWalkActive());   // 主城自由走路
}
function manualTarget() {
  const id = state._manualTargetId;
  return id != null ? (state.monsters || []).find(m => m.id === id && m.hp > 0) || null : null;
}
// 目標拉到 monsters[0]：普攻、技能都打第一隻
function manualFocus(m) {
  const ms = state.monsters;
  const i = ms.indexOf(m);
  if (i > 0) { ms.splice(i, 1); ms.unshift(m); }
  state.monster = m;
  state._targetId = m.id;
}
// 沒鎖定就鎖最近的
function manualPickTarget() {
  const cur = manualTarget();
  if (cur) return cur;
  // 只打勾選的怪：鎖最近、想打的（主動怪、打過來的也算）
  const m = huntFilterOn() ? (state.monsters || []).filter(x => x.hp > 0 && Number.isFinite(x.d) && isHuntWanted(x)).sort((a, b) => a.d - b.d)[0] || null : pickGroundTarget();
  state._manualTargetId = m ? m.id : null;
  return m;
}
/* 攻擊鈕：鎖定（或沿用）目標，走過去一直打到牠倒下；搖桿一動就停手 */
function manualAttack(monId) {
  if (!manualActive()) return false;
  if (monId != null && (state.monsters || []).some(x => x.id === monId && x.hp > 0)) state._manualTargetId = monId;   // 點怪：改打這隻
  const m = manualPickTarget();
  if (!m) return false;
  state._manualChase = true;
  state._manualTo = null;
  manualFocus(m);
  return true;
}
/* 範圍技指定落點：場地魔法（暴風雪、隕石…）與場地技（火牆、陷阱、泥沼、冰牆） */
const MANUAL_AIM_TYPES = ['ground_wall', 'ground_trap', 'ground_zone', 'ground_icewall'];
function skillAimable(sk) { return !!sk && (sk.fieldRadius > 0 || MANUAL_AIM_TYPES.includes(sk.type)); }
// 預覽圈半徑（格）
function skillAimRadius(sk, lv) {
  if (sk.fieldRadius) return sk.fieldRadius;
  if (sk.zoneRadius) return sk.zoneRadius;
  const row = skillCastRow(sk.id);
  return (row && castLv(row.splash, lv)) || (sk.wallCells ? sk.wallCells / 2 : 1);
}
// 落點最遠幾格：技能射程，沒有射程資料就 9 格
function skillAimRange(sk, lv) { return skillRangeCells(sk, lv) || 9; }
// 第 i 格能不能瞄準；能的話回 { sk, lv, radius, range }
function manualSlotAim(i) {
  const sl = autoSkillSlots(state.autoSkillConfig)[i];
  const sk = sl && sl.skillId && findSkillForUse(sl.skillId);
  const lv = sk && autoSlotLv(sl, sk);
  if (!lv || !skillAimable(sk)) return null;
  return { sk, lv, radius: skillAimRadius(sk, lv), range: skillAimRange(sk, lv) };
}
/* 技能鈕：第 i 格。打怪的技能沒目標就鎖最近的；射程不夠先走過去，到了再放。回傳失敗原因（空字串＝成功或已排入） */
function manualCastSlot(i, ground) {
  if (!manualActive()) return '不在手操模式';
  if (ground) return manualCastAt(i, ground);
  const sl = autoSkillSlots(state.autoSkillConfig)[i];
  const sk = sl && sl.skillId && findSkillForUse(sl.skillId);
  const lv = sk && autoSlotLv(sl, sk);
  if (!lv) return '這格沒有技能';
  if (!skillReady(sk.id)) return '冷卻中';
  if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) return '裝備不符';
  if (state.sp < skillSpCost(sk, lv)) return 'SP 不足';
  if (skillNeedsMonster(sk)) {
    const m = manualPickTarget();
    if (!m) return '沒有目標';
    manualFocus(m);
    if (!autoSkillInRange(sk, lv)) { state._manualQueued = i; state._manualChase = true; return ''; }
  }
  if (state.casting || gameNow() < (state.acdUntil || 0)) { state._manualQueued = i; return ''; }
  state._manualQueued = null;
  return castSkill(sk.id, lv < skillLv(sk.id) ? { forceLv: lv } : undefined) ? '' : '無法施放';
}
// 排著的技能：到射程、詠唱／後延遲結束就放
function manualTryQueued() {
  const i = state._manualQueued;
  if (i == null || state.casting || gameNow() < (state.acdUntil || 0)) return;
  const sl = autoSkillSlots(state.autoSkillConfig)[i];
  const sk = sl && sl.skillId && findSkillForUse(sl.skillId);
  const lv = sk && autoSlotLv(sl, sk);
  if (!lv || !skillReady(sk.id) || state.sp < skillSpCost(sk, lv)) { state._manualQueued = null; return; }
  if (skillNeedsMonster(sk) && (!manualTarget() || !autoSkillInRange(sk, lv))) return;
  state._manualQueued = null;
  castSkill(sk.id, lv < skillLv(sk.id) ? { forceLv: lv } : undefined);
}
/* 走位：方向（按住）優先，其次點地面的目標點。回傳這拍有沒有在走 */
function tickManualMove(dt) {
  if (playerImmobile() || (state.casting && !(skillLv('sa_freecast') > 0))) return false;
  const step = dt / PLAYER_WALK_MS;
  const dir = state._manualDir;
  if (dir) { state._manualTo = null; playerMoveBy(step, Math.atan2(dir.y, dir.x)); return true; }
  const to = state._manualTo;
  if (!to) return false;
  const d = Math.hypot(to.x, to.y);
  if (d < 0.05) { state._manualTo = null; return false; }
  const s2 = Math.min(d, step), ang = Math.atan2(to.y, to.x);
  playerMoveBy(s2, ang);
  state._manualTo = { x: to.x - Math.cos(ang) * s2, y: to.y - Math.sin(ang) * s2 };
  return true;
}
/* gameTick 每拍（在 playerCombatStep 之前）：走位；一走就停止追打、取消排著的技能 */
function tickManualPlay(dt) {
  if (typeof bossManualActive === 'function' && bossManualActive()) return;   // 打王手動閃避：旗標由 boss_fight.js 管
  /* 不在手操（趕路、攻城、城裡）：旗標要清掉。手動移動途中開始趕路的話，旗標會一直停在「在走」，
     自動戰鬥就不走向目標——遇到不會動的怪（噬人花）整個卡住（使用者 2026-12-17） */
  if (halfManual()) {
    if ((state._manualDir || state._manualTo) && state.casting && !(skillLv('sa_freecast') > 0)) interruptCast('移動');
    state._manualMoving = tickManualMove(dt);
    if (state._manualMoving) state._manualAt = gameNow();
    return;
  }
  if (!manualActive()) { state._manualMoving = false; return; }
  const moving = tickManualMove(dt);
  if (moving) { state._manualChase = false; state._manualQueued = null; }
  state._manualMoving = moving;
  tickMapExits(moving);
}
/* ---------------- 手操的傳點（使用者 2026-12-31）----------------
   手操時把這張圖的每個出口都畫出來，自己走進去就換圖；放置照舊用趕路。
   位置：有原作小地圖資料的放在紅點上，沒有的照世界地圖的方位放在地圖邊上。存世界座標 */
const MAP_EXIT_ENTER = 0.8, MAP_EXIT_LEAVE = 2;   // 走進幾格內換圖；剛過圖站在傳點上，要先離開幾格才算數
let _mapExits = null;
function mapExits() {
  if (!manualActive() || state.bossChallenge || state.bossHunt || state.dojo || state.tut || (typeof towerInside === 'function' && towerInside())) return [];
  const m = currentMap(), F = state.mobField;
  if (!mobFieldOn(m) || !F || F.mapId !== m.id) return [];
  const key = [m.id, F.cx, F.cy, F.half].join();
  if (_mapExits && _mapExits.key === key) return _mapExits.list;
  const A = mapAreaBounds(), W = A.x1 - A.x0, H = A.y1 - A.y0, list = [];
  const add = (to, fx, fy) => {
    let x = A.x0 + fx * W;
    const y = A.y0 + fy * H, inward = fx > 0.5 ? -3 : 3;
    while (list.some(p => p.to !== to && Math.hypot(p.x - x, p.y - y) < 2)) x += inward;   // 兩個出口在同一格：往裡面挪
    list.push({ to, name: (MAPS.find(m2 => m2.id === to) || {}).name || to, x, y });
  };
  [...new Set(WORLD_ADJ[m.id] || [])].filter(to => MAPS.some(x => x.id === to)).forEach(to => {
    const spots = warpSpotFracs(m.id, to);
    if (spots.length) { spots.forEach(s => add(to, s.fx, s.fy)); return; }
    const rk = worldMapRegion(m.id), a = worldMapPos(m.id, rk), b = worldMapPos(to, rk);
    let ang = a && b && (a[0] !== b[0] || a[1] !== b[1]) ? Math.atan2(b[1] - a[1], b[0] - a[0]) : Math.PI / 2;
    // 同一個方向已經有出口就往旁邊挪，免得疊在一起
    const at = () => { const c = Math.cos(ang), s = Math.sin(ang), k = 0.44 / Math.max(Math.abs(c), Math.abs(s)); return [0.5 + c * k, 0.5 + s * k]; };
    for (let i = 0; i < 12 && list.some(p => Math.hypot(p.x - A.x0 - at()[0] * W, p.y - A.y0 - at()[1] * H) < 5); i++) ang += Math.PI / 6;
    add(to, ...at());
  });
  _mapExits = { key, list, ready: false };
  return list;
}
// 每拍：自己走進傳點就換圖（追著怪跑過去不算）
function tickMapExits(moving) {
  const list = mapExits();
  if (!list.length) return;
  let near = null, d = Infinity;
  list.forEach(p => { const x = Math.hypot(p.x - (state.worldX || 0), p.y - (state.worldY || 0)); if (x < d) { d = x; near = p; } });
  if (d > MAP_EXIT_LEAVE) _mapExits.ready = true;
  if (!moving || !_mapExits.ready || d > MAP_EXIT_ENTER) return;
  state._manualTo = null;
  state._manualMoving = false;
  _mapExits = null;
  if (changeMap(near.to, { party: true })) travelRedraw();
}
/* 取代 playerCombatStep：只打鎖定的目標，按了攻擊才追、才普攻 */
function manualCombatStep(moveDt) {
  const tgt = manualTarget();
  const now = gameNow();
  if (!tgt) {
    state._manualTargetId = null;
    state._manualChase = false;
    state.attackAccumulator = 0;
    state.lastAttackTime = now;
    tickPendingSwing(now);
    return false;
  }
  manualFocus(tgt);
  manualTryQueued();
  if (!state._prevHadMonsters) { state.attackAccumulator = 0; state.lastAttackTime = now; }
  state._prevHadMonsters = true;
  state.attackAccumulator += now - state.lastAttackTime;
  state.lastAttackTime = now;
  const atkInterval = state.attackInterval / Math.max(0.2, 1 + pDebuff('aspdPct') / 100);
  if (!state.casting && !playerImmobile()) tickPassiveProcs(now);
  // 排著技能：走到技能射程；否則走到普攻距離
  let reach = playerAttackRange();
  if (state._manualQueued != null) {
    const sl = autoSkillSlots(state.autoSkillConfig)[state._manualQueued];
    const sk = sl && findSkillForUse(sl.skillId);
    const r = sk ? skillReachCells(sk, autoSlotLv(sl, sk)) : 0;
    if (r > 0) reach = r;
  }
  const far = Number.isFinite(tgt.d) && tgt.d > reach + DIST_EPS;
  // 自由施法（SA_FREECAST）：詠唱中照樣追向目標，跟放置模式同一條（盤查 M1）
  const freeMove = !!state.casting && skillLv('sa_freecast') > 0;
  if (!state._manualChase || state._manualMoving || (state.casting && !freeMove)) state.attackAccumulator = 0;
  else if (state.casting) {
    if (far && !playerImmobile()) playerMoveBy(Math.min(tgt.d - reach, moveDt / PLAYER_WALK_MS), tgt.a || 0);
    state.attackAccumulator = 0;   // 詠唱中不普攻
  } else if (far) {
    if (!playerImmobile()) playerMoveBy(Math.min(tgt.d - reach, moveDt / PLAYER_WALK_MS), tgt.a || 0);
    state.attackAccumulator = 0;
  } else if (Number.isFinite(tgt.d) && tgt.d > playerAttackRange() + DIST_EPS) state.attackAccumulator = 0;
  tickPendingSwing(now);
  while (state.attackAccumulator >= atkInterval) {
    state.attackAccumulator -= atkInterval;
    if (playerImmobile()) continue;
    startPlayerSwing(now, atkInterval);
    if (state.monsters.length === 0) break;
  }
  return false;
}
/* 指定落點施放：ground＝{x,y}（格，玩家為原點），超出射程就拉回射程邊緣。不追怪、不排隊 */
function manualCastAt(i, ground) {
  const aim = manualSlotAim(i);
  if (!aim) return manualCastSlot(i);
  const { sk, lv } = aim;
  if (!skillReady(sk.id)) return '冷卻中';
  if (!weaponReqMet(sk.requiresWeapon) || !equipReqMet(sk.requiresEquip)) return '裝備不符';
  if (state.sp < skillSpCost(sk, lv)) return 'SP 不足';
  if (state.casting || gameNow() < (state.acdUntil || 0)) return '詠唱中';
  const d = Math.min(aim.range, Math.hypot(ground.x, ground.y));
  const a = Math.atan2(ground.y, ground.x);
  state._manualQueued = null;
  const opts = { ground: { d, a } };
  if (lv < skillLv(sk.id)) opts.forceLv = lv;
  return castSkill(sk.id, opts) ? '' : '無法施放';
}
