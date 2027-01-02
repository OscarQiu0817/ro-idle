/* 打王戰鬥模式（T51 第 1 期，使用者 2026-11-12；原型 proto/bossview/）
   首領（迷你王、MVP）在場時：
     - 王照輪替放「紅圈技能」：地上先畫範圍，倒數結束才結算，站在圈裡的人吃傷害（最大 HP 的 %）
     - 隊員看到自己在紅圈裡，過「反應時間」後走到最近的安全點（有次數，見 DODGE_RULE）；
       閃避途中不普攻、詠唱中斷
     - 王蓄力（倒數）期間不走、不普攻；pre-RE 怪物技能不直接放，改照官方技能轉成紅圈招式（js/boss_patterns.js）

   座標：紅圈存成以玩家為原點的 x／y（格），玩家走路時跟場上其他東西一起平移（playerMoveBy）。
   玩家閃避＝真的走（playerMoveBy）；隊友閃避＝在站位位置上加一個偏移（ally._dodgeOff）。
   這個檔案在 engine.js 之後載入，共用它的全域。 */

/* ---- 紅圈技能表在 js/boss_patterns.js（第 4 期：每隻王各自的輪替、閃不掉的全場技、分攤圈、快速預警） ---- */
const BOSS_CAST_GAP_MS = [4500, 6000];   // 放完一招到下一招的間隔（隨機）
const BOSS_FIRST_CAST_MS = 2500;         // 王出現後第一招
const BOSS_SELF_GAP_MS = 1500;           // 自身行為（回血、增益）不畫紅圈，放完很快接下一招
const BOSS_OFFICIAL_GAP_MS = 1500;       // official 規則：放完一個範圍技，至少隔這麼久才放下一個（中間照樣普攻、放單體技）
const BOSS_SELF_HEAL_BELOW = 0.7;        // 血量低於 70% 才補
const DODGE_SAFE_MARGIN = 0.6;           // 安全點要離紅圈邊緣多遠
const DODGE_SEE_MARGIN = 0.4;            // 離紅圈邊緣多近就算「在裡面」，要躲
const DODGE_RETURN_MS = 400;             // 隊友閃避偏移每格回位所需時間

// 反應時間：大家一樣（2027-01-02 前看 AGI／DEX）
function dodgeReactMs(who) {
  return DODGE_RULE.react;
}

/* ---- 閃避次數（使用者 2027-01-02：自動閃避太完美，招式等於沒有；有紅圈的戰鬥都算）----
   自動閃避每人最多存 max 次，用掉後 base−AGI／perAgi 秒回一次（最快 min 秒）；用完就硬吃，靠防禦、補血撐。
   反應時間大家一樣，AGI 不重複拿好處。手操不扣次數；最後一刻（edgeMs 內）才離開紅圈，自己 edgeSec 秒內傷害 +edgePct%。
   每隻角色存在 _dg：n 剩幾次、at 下次回復的時間、uid 已經付過的紅圈、no 沒次數躲的紅圈 */
const DODGE_RULE = { max: 2, base: 20, perAgi: 30, min: 16, react: 450, edgeMs: 600, edgeSec: 5, edgePct: 10, halfMs: 300 };
function dodgeRegenMs(m) { return Math.max(DODGE_RULE.min, DODGE_RULE.base - ((m.stats || {}).agi || 0) / DODGE_RULE.perAgi) * 1000; }
function dodgeReset(m) { m._dg = { n: DODGE_RULE.max, at: 0 }; }
function dodgeLeft(m, now) {
  if (!m._dg) dodgeReset(m);
  const d = m._dg;
  d.at = Math.min(d.at, now + dodgeRegenMs(m));   // 電腦時間往回調也不會卡住
  while (d.n < DODGE_RULE.max && now >= d.at) { d.n++; d.at += dodgeRegenMs(m); }
  return d.n;
}
// 同一個紅圈只扣一次；沒次數回 false
function dodgeSpend(m, uid, now) {
  const n = dodgeLeft(m, now), d = m._dg;
  if (d.uid === uid) return true;
  if (!n) {
    if (d.no !== uid) { d.no = uid; if (typeof showPlayerFloat === 'function') withHolder(m, () => showPlayerFloat('閃避用完', 'miss')); }
    return false;
  }
  if (n === DODGE_RULE.max) d.at = now + dodgeRegenMs(m);
  d.n--; d.uid = uid;
  return true;
}
// 手操在最後一刻離開紅圈的增傷（noteMonsterDamage 會問）；只算玩家自己打的
function dodgeEdgeMult() { return !_allyActing && gameNow() < (state._edgeUntil || 0) ? 1 + DODGE_RULE.edgePct / 100 : 1; }
function dodgeEdgeCheck(c, now) {
  const byHand = manualActive() || (halfManual() && now - (state._manualAt || 0) <= DODGE_RULE.edgeMs);   // 半手操：要自己走開的才算
  if (!byHand || !(c.edgeAt > 0) || now - c.edgeAt > DODGE_RULE.edgeMs || !(state.hp > 0)) return;
  state._edgeUntil = now + DODGE_RULE.edgeSec * 1000;
  logMsg(`💨 驚險閃過「${c.name}」！${DODGE_RULE.edgeSec} 秒內傷害 +${DODGE_RULE.edgePct}%。`);
  if (typeof showPlayerFloat === 'function') showPlayerFloat('驚險閃過！', 'heal');
}
/* 紅圈還在地上時，玩家走動不拖著隊友跑：隊友留在原地，安全點跟著地面平移。
   玩家走動前先記位置，走完（playerMoveBy）再把差補進閃避偏移 */
function bossHoldAllies() {
  if (_allyActing || !(state.bossCasts || []).length || !bossFightActive()) return null;
  const was = bossMembers().filter(m => m !== state).map(a => [a, bossMemberXY(a)]);
  return was.length ? (dx, dy) => was.forEach(([a, p]) => {
    const q = bossMemberXY(a), o = a._dodgeOff || { x: 0, y: 0 };
    a._dodgeOff = { x: o.x + p.x - dx - q.x, y: o.y + p.y - dy - q.y };
    if (a._dodgeTo) a._dodgeTo = { x: a._dodgeTo.x - dx, y: a._dodgeTo.y - dy };
  }) : null;
}
// 隊友往前走會踩進紅圈（本來在外面）：先停著
function bossAllyStepIn(before, after) {
  return (state.bossCasts || []).some(c => !c.share && !c.nova && !castHas(c, before, DODGE_SEE_MARGIN) && castHas(c, after, DODGE_SEE_MARGIN));
}

/* official 規則的範圍技：每秒看一次，照官方順序逐招檢查冷卻、條件、機率。
   單體技、增益、減益不在這裡，走 monsterSkillFor（怪物出手時判定） */
function tickBossOfficial(mon, now) {
  if (!mon._bossNextAt) { mon._bossNextAt = now + 1000; return; }
  if (now < mon._bossNextAt) return;
  mon._bossNextAt = now + 1000;
  mon.skCd = mon.skCd || {};
  for (const e of bossSkillRows(mon.defId)) {
    if (!bossIsZoneSkill(e.s) || now < (mon.skCd[e.s] || 0) || !monsterSkillCondMet(e, mon) || rng() * 100 >= e.rate) continue;
    const sk = bossZoneSkill(e);
    bossCast(mon, sk, now);
    mon.skCd[e.s] = now + sk.wind + e.cd * 1000;   // 冷卻從放完算起
    mon._bossNextAt = now + sk.wind + BOSS_OFFICIAL_GAP_MS;
    return;
  }
}

function bossFightActive() {
  return !!(state && state.monsters && state.monsters.some(m => m.hp > 0 && isTrueBoss(m)));
}

/* ---- 幾何（x／y，以玩家為原點） ---- */
const polarXY = p => ({ x: (p.d || 0) * Math.cos(p.a || 0), y: (p.d || 0) * Math.sin(p.a || 0) });
const xyPolar = (x, y) => ({ d: Math.hypot(x, y), a: Math.atan2(y, x) });
function zoneHas(z, p, margin) {
  const m = margin || 0;
  const dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy);
  if (z.type === 'all') return true;
  if (z.type === 'circle') return d <= z.r + m;
  if (z.type === 'donut') return d >= z.r0 - m && d <= z.r1 + m;
  if (z.type === 'cone') {
    if (d > z.len + m) return false;
    let da = Math.atan2(dy, dx) - z.ang;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    return Math.abs(da) <= z.half + (d > 0.01 ? Math.atan(m / d) : Math.PI);
  }
  if (z.type === 'line') {
    const ux = Math.cos(z.ang), uy = Math.sin(z.ang);
    const along = dx * ux + dy * uy, side = -dx * uy + dy * ux;
    return along >= -m && along <= z.len + m && Math.abs(side) <= z.w / 2 + m;
  }
  return false;
}
// 一招可能有好幾個形狀（連環轟炸）：任一個裡面就算
const castHas = (c, p, m) => c.zones.some(z => zoneHas(z, p, m));

/* 隊員的位置（x／y）：玩家在原點；隊友＝站位位置＋閃避偏移（memberPos 已含偏移） */
function bossMemberXY(m) { return m === allyOwnerState() ? { x: 0, y: 0 } : polarXY(memberPos(m)); }
function bossMembers() {
  const owner = allyOwnerState();
  return [owner].concat((owner.allies || []).filter(a => a && !a._downed && allyOnThisMap(a)));
}

/* ---- 王放技能 ---- */
function bossSkillSet(mon) { return bossPatternFor(mon.defId); }
function bossPickTarget() {
  const ms = bossMembers();
  // 定點類打最前排（跟普攻同一個人），偶爾打別人，免得後排永遠安全
  return rng() < 0.7 ? frontMember() : ms[Math.floor(rng() * ms.length)];
}
/* 念咒拆除（官方 SA_SPELLBREAKER 打斷詠唱、吸 SP）：首領開始詠唱時 4%~20% 機率打斷，回 20~100 SP，每人內部冷卻 15 秒 */
function bossSpellBreak(def, sk, now) {
  for (const m of bossMembers()) {
    const lv = (m.learnedSkills || {}).sa_spellbreaker || 0;
    if (!lv || now < (m._spellBreakAt || 0) || rng() * 100 >= 4 * lv) continue;
    m._spellBreakAt = now + 15000;
    m.sp = Math.min(m.maxSp || 0, (m.sp || 0) + 20 * lv);
    logMsg(`🚫 念咒拆除！${m === allyOwnerState() ? '你' : (m.name || '隊友')}打斷了 ${def.name} 的「${sk.name}」，回復 ${20 * lv} SP。`);
    return true;
  }
  return false;
}
/* 裝備自動念咒的念咒拆除（三頭龍卡片）：首領正在畫紅圈才打得斷，跟上面共用每人 15 秒冷卻 */
function bossBreakCast(mon, m, lv) {
  const now = gameNow();
  const c = mon && (state.bossCasts || []).find(x => x.monId === mon.id);
  if (!c || now < (m._spellBreakAt || 0)) return false;
  m._spellBreakAt = now + 15000;
  state.bossCasts = state.bossCasts.filter(x => x !== c);
  m.sp = Math.min(m.maxSp || 0, (m.sp || 0) + 20 * lv);
  logMsg(`🚫 念咒拆除！打斷了 ${MONSTERS[mon.defId].name} 的「${c.name}」，回復 ${20 * lv} SP。`);
  return true;
}
/* 地元素領域（官方 SA_LANDPROTECTOR 消除地面技能）：隊上最高等級者讓首領紅圈傷害 −10%~30% */
const LAND_PROTECT_ITEM_SEC = [165, 210, 255, 300, 345];   // 裝備自動念咒放的持續秒數（rAthena）
function landProtectorMult() {
  const now = gameNow();
  const byItem = m => (m._landProtect && now < m._landProtect.until ? m._landProtect.lv : 0);
  const lv = Math.max(0, ...bossMembers().map(m => Math.max((m.learnedSkills || {}).sa_landprotector || 0, byItem(m))));
  return lv ? 1 - (5 + 5 * lv) / 100 : 1;
}
/* 自身行為（官方的回血、增益技，不畫紅圈）：現在能不能放——血夠多不補、同一種增益還在不重放 */
function bossSelfReady(mon, sk) {
  if (sk.self === 'heal') return mon.hp < mon.maxHp * BOSS_SELF_HEAL_BELOW;
  return Object.keys(sk.buff || {}).some(k => !(monBuff(mon, k) > 0));
}
function bossSelfCast(mon, sk) {
  const def = MONSTERS[mon.defId];
  if (sk.self === 'heal') {
    const before = mon.hp;
    mon.hp = Math.min(mon.maxHp, mon.hp + Math.round(mon.maxHp * sk.heal));
    logMsg(`💚 ${def.name} 施放「${sk.name}」，回復 ${mon.hp - before} HP。`);
    if (typeof showDamageFloatAt === 'function') showDamageFloatAt(mon.id, '+' + (mon.hp - before), 'heal');
  } else {
    Object.keys(sk.buff).forEach(k => monBuffAdd(mon, k, sk.buff[k], sk.dur));
    const txt = Object.keys(sk.buff).map(k => (typeof MON_BUFF_LABELS !== 'undefined' && MON_BUFF_LABELS[k]) || k).join('、');
    logMsg(`✨ ${def.name} 施放「${sk.name}」：${txt}（${sk.dur} 秒）`);
  }
  if (typeof playMonsterAttack === 'function') playMonsterAttack(mon.id);
  if (typeof playBossSelfFx === 'function') playBossSelfFx(mon, sk);
}
function bossCast(mon, skill, now) {
  const def = MONSTERS[mon.defId];
  const sk = typeof skill === 'string' ? Object.assign({}, BOSS_SKILL_LIB[skill]) : skill;   // 測試可直接傳範本名
  if (sk.self) { bossSelfCast(mon, sk); return null; }
  const id = sk.shape;
  if (bossSpellBreak(def, sk, now)) return null;
  const tgt = bossPickTarget();
  const T = bossMemberXY(tgt), B = polarXY(mon);
  const ang = Math.atan2(T.y - B.y, T.x - B.x);
  const zones = [];
  if (id === 'nova') zones.push({ type: 'all', x: B.x, y: B.y });                     // 全場：閃不掉
  if (id === 'share') zones.push({ type: 'circle', x: T.x, y: T.y, r: 2.2 });         // 分攤：圈裡的人平分
  if (id === 'charge') zones.push({ type: 'line', x: B.x, y: B.y, ang, w: sk.w || 2.4, len: Math.min(12, Math.hypot(T.x - B.x, T.y - B.y) + 2) });
  if (id === 'jump') zones.push({ type: 'circle', x: T.x, y: T.y, r: sk.r || 2.5 });
  if (id === 'spot') zones.push({ type: 'circle', x: T.x, y: T.y, r: sk.r || 2.5 });
  if (id === 'burst') zones.push({ type: 'circle', x: B.x, y: B.y, r: sk.r || 3 });
  if (id === 'beam') zones.push({ type: 'line', x: B.x, y: B.y, ang, w: sk.w || 1.6, len: sk.len || 10 });
  if (id === 'ring') zones.push({ type: 'donut', x: B.x, y: B.y, r0: sk.r0 || 2.5, r1: sk.r1 || 6 });
  if (id === 'bombard') {
    const ms = bossMembers();
    const n = 3 + Math.floor(rng() * 4);
    for (let i = 0; i < n; i++) {
      // 第一顆一定落在某個隊員身上，其餘散在隊伍附近
      const c = bossMemberXY(ms[i % ms.length]);
      const off = i < ms.length ? 0 : 1 + rng() * 3, oa = rng() * Math.PI * 2;
      zones.push({ type: 'circle', x: c.x + Math.cos(oa) * off, y: c.y + Math.sin(oa) * off, r: 1.6 });
    }
  }
  if (id === 'sweep') zones.push({ type: 'cone', x: B.x, y: B.y, ang, half: sk.half || 50 * Math.PI / 180, len: sk.len || 7 });
  if (id === 'quake') zones.push(rng() < 0.5 ? { type: 'circle', x: B.x, y: B.y, r: 5 } : { type: 'donut', x: B.x, y: B.y, r0: 3, r1: 9 });
  // 只存編號不存物件：存檔時 state 會整包 JSON，互相參照會變成循環
  state.bossCastSeq = (state.bossCastSeq || 0) + 1;
  const c = { uid: state.bossCastSeq, id, name: sk.name, monId: mon.id, zones, t0: now, end: now + sk.wind, dmg: sk.dmg, ang,
    kind: sk.kind || 'phys', share: id === 'share', nova: id === 'nova', heal: sk.heal || 0,
    elem: sk.elem || null, ail: sk.ails ? sk.ails[Math.floor(rng() * sk.ails.length)] : (sk.ail || null), ailPct: sk.ail || sk.ails ? (sk.ailPct || 50) : 0,   // ails：幾種隨機挑一種（龍之恐懼）
    drain: !!sk.drain, fx: sk.fx || null, coma: sk.coma || 0, pure: !!sk.pure };
  (state.bossCasts = state.bossCasts || []).push(c);
  mon._bossCast = c.uid;
  const ailTxt = c.ail && PLAYER_AILMENTS[c.ail] ? `，${PLAYER_AILMENTS[c.ail].icon}${PLAYER_AILMENTS[c.ail].name}` : '';
  logMsg(`⚠️ ${def.name} 準備施放「${sk.name}」${id === 'nova' ? '（全場，閃不掉' + ailTxt + '）' : id === 'share' ? '（分攤，站進圈裡）' : ailTxt ? '（' + ailTxt.slice(1) + '）' : ''}！`);
  return c;
}
/* 倒數結束：圈裡的人吃傷害；衝撞、彈跳讓王移到落點 */
const castMon = c => (state.monsters || []).find(m => m.id === c.monId);
function bossResolve(c) {
  const mon = castMon(c);
  if (!mon) return;
  const def = MONSTERS[mon.defId];
  const lpMult = landProtectorMult();
  const ms = bossMembers();
  const inside = ms.filter(m => castHas(c, bossMemberXY(m), 0));
  ms.forEach(m => { if (!inside.includes(m) && m._sawCast === c.uid) bossNoteDodge(m, true); });
  // 分攤：圈裡每多一人，每人少吃一份
  if (!c.share && !c.nova && !inside.includes(state)) dodgeEdgeCheck(c, gameNow());
  const shareDiv = c.share ? Math.max(1, inside.length) : 1;
  if (!(c.dmg > 0)) inside.length = 0;   // 純回復的招（虛擬對手的治癒術）：只回施術者的血
  // 王的增益：力量提升（atkPct）連紅圈一起加重；武器完全瞄準（maxRoll）取浮動上限
  const atkMult = 1 + (monBuff(mon, 'atkPct') || 0) / 100, maxRoll = monBuff(mon, 'maxRoll') > 0;
  let drained = 0;
  if (typeof playMonsterAttack === 'function') playMonsterAttack(mon.id);   // 招式生效：王做一次攻擊動作
  if (typeof playBossCastFx === 'function') playBossCastFx(c);
  inside.forEach(m => {
    const base = m.maxHp * c.dmg * lpMult * atkMult * (maxRoll ? 1.1 : 0.9 + rng() * 0.2) / shareDiv;
    let dmg = bossMitigate(m, base, c, def);
    bossNoteDodge(m, false);
    if (dmg <= 0) return;
    if (m === allyOwnerState()) { drained += bossHurtPlayer(dmg, def, c, mon); }
    else {
      // 隊友也乘受傷倍率（睡眠、永恆之光），被打醒、受擊觸發照玩家同一套（盤查 B1）
      dmg = Math.max(1, Math.round(dmg * withHolder(m, playerDmgTakenMult)));
      drained += dmg;
      allyTakeDamage(m, dmg, def.name, mon, c.name);
      if (m.hp > 0 && !m._downed) withAlly(m, () => { playerAilBreakOnDamage(); monsterHitProcs(mon, def, dmg); });
    }
    // 官方技能附帶的異常（暴風雪冰凍、隕石暈眩…）：卡片抗性照樣擋（applyPlayerAilment 讀 ailResist）
    if (c.ail && m.hp > 0 && !m._downed && rng() * 100 < c.ailPct) withHolder(m, () => applyPlayerAilment(c.ail));
    // 黑暗祝福：站在圈裡就有機率昏迷，HP 掉到 1
    if (c.coma && m.hp > 1 && !m._downed && rng() * 100 < c.coma) { m.hp = 1; logMsg(`💀 ${def.name} 的「${c.name}」讓${m === allyOwnerState() ? '你' : (m._allyName || '隊友')}陷入昏迷，HP 掉到 1！`); }
  });
  // 吸血：打中多少補多少
  if (c.drain && drained > 0 && mon.hp > 0) {
    const before = mon.hp;
    mon.hp = Math.min(mon.maxHp, mon.hp + drained);
    if (mon.hp > before) logMsg(`🩸 ${def.name} 吸走了 ${mon.hp - before} 點HP！`);
  }
  if (c.share && inside.length > 1) logMsg(`🤝 ${inside.length} 人分攤了「${c.name}」。`);
  // 施術者回血（虛擬對手的祭司：十字驅魔、光耀之堂）
  if (c.heal > 0 && mon.hp > 0) mon.hp = Math.min(mon.maxHp, mon.hp + Math.round(mon.maxHp * c.heal));
  // 王移動到落點
  const z = c.zones[0];
  if (c.id === 'charge') Object.assign(mon, xyPolar(z.x + Math.cos(z.ang) * z.len * 0.85, z.y + Math.sin(z.ang) * z.len * 0.85));
  if (c.id === 'jump') Object.assign(mon, xyPolar(z.x, z.y));
  if (!inside.length && c.dmg > 0) logMsg(`✨ 全員閃過了「${c.name}」！`);
  if (mon._bossCast === c.uid) mon._bossCast = null;
}
/* 紅圈傷害減免（第 4 期）：以前是最大 HP 的固定比例，什麼都減不了。
   只看被打中那個人自己的面板。打王站姿（閃避／硬扛）2026-12-23 拿掉，一律自動閃避
     物理：硬防比例減傷（官方 (4000+硬防)/(4000+10×硬防)）×（1 − VIT×0.3%，最多 −30%）；可被自動防禦擋下
     魔法：硬魔防同一條 ×（1 − INT×0.3%，最多 −30%）
     之後再過護盾（霸邪之陣、暗之障壁…）與能量外套 */
function bossMitigate(m, dmg, c, def) {
  const st = m.stats || {};
  if (c.pure) dmg *= withHolder(m, () => wbEleMult(def, c.elem));   // 世界首領的屬性大招：只看屬性準備
  else if (c.kind === 'magic') {
    const md = m.mdefHard || 0;
    dmg *= (1000 + md) / (1000 + 10 * md) * (1 - Math.min(0.3, (st.int || 0) * 0.003));
  } else {
    const hd = m.defHard || 0;
    dmg *= (4000 + hd) / (4000 + 10 * hd) * (1 - Math.min(0.3, (st.vit || 0) * 0.003));
  }
  // 屬性：官方技能帶屬性時吃鎧甲屬性；卡片的屬性／種族／體型／對首領減傷跟普攻同一支（盤查 B1）
  if (c.elem && !c.pure) dmg *= withHolder(m, () => getElementMultiplier(c.elem, state.playerElement || 'none'));
  if (def && !c.pure) dmg *= withHolder(m, () => incomingCardMult(def, c.elem || 'none'));
  if (c.kind !== 'magic') {
    const blk = withHolder(m, () => buffMult('block').flatBonus || 0);
    if (blk > 0 && rng() * 100 < blk) {
      logMsg(`🛡️ ${m === allyOwnerState() ? '你' : (m._allyName || '隊友')}擋下了「${c.name}」！`);
      return 0;
    }
  }
  dmg = Math.max(1, Math.round(dmg));
  dmg = absorbWithShields(m, dmg, m === allyOwnerState() ? '' : (m._allyName || '隊友'), m === allyOwnerState() ? 'main' : 'ally', false, c.kind === 'magic' ? 'magic' : 'phys');
  if (dmg > 0) dmg = energyCoatCut(m, dmg);
  return dmg;
}
// 在這位隊員身上算（buffMult 讀的是 state）
function withHolder(m, fn) { return m === allyOwnerState() ? fn() : withAlly(m, fn); }
/* 打王手動操控（第 4 期）已由手操取代（使用者 2026-11-25：有手操了，打王手動模式拿掉）。
   下面兩支輸入函式留著：手操（manual_play.js）共用同一組方向／點地面輸入。 */
function bossManualActive() { return false; }
// 介面送來的移動：dir＝{x,y} 單位向量（按住方向鍵）；to＝{x,y} 世界座標（點地面）
function bossManualSetDir(dir) { if (state) state._manualDir = dir && (dir.x || dir.y) ? dir : null; }
function bossManualMoveTo(to) { if (state) state._manualTo = to || null; }
function tickBossManual(dt) {
  if (!bossManualActive()) return false;   // 走位目標由手操、半手操自己清（以前這裡清掉，打王時點地面走不動）
  if (playerCantMove()) return false;
  const step = dt / PLAYER_WALK_MS;
  const dir = state._manualDir;
  if (dir) { state._manualTo = null; playerMoveBy(step, Math.atan2(dir.y, dir.x)); return true; }
  const to = state._manualTo;
  if (to) {
    const d = Math.hypot(to.x, to.y);
    if (d < 0.05) { state._manualTo = null; return false; }
    const s2 = Math.min(d, step), ang = Math.atan2(to.y, to.x);
    playerMoveBy(s2, ang);
    state._manualTo = { x: to.x - Math.cos(ang) * s2, y: to.y - Math.sin(ang) * s2 };   // 世界平移了，目標跟著換算
    return true;
  }
  return false;
}
function bossHurtPlayer(dmg, def, c, mon) {
  dmg = Math.max(1, Math.round(dmg * playerDmgTakenMult()));
  state.hp -= dmg;
  if (typeof noteTakenDamage === 'function') noteTakenDamage(state, dmg, mon, c.name);
  playerAilBreakOnDamage();   // 睡著被紅圈打會醒（盤查 B1）
  castBreakOnDamage(dmg);
  logMsg(`💥 「${c.name}」對你造成 ${dmg} 點傷害！`);
  if (typeof showPlayerFloat === 'function') showPlayerFloat('-' + dmg, 'element-bad');
  if (state.hp <= 0) {
    state.hp = 0;
    if (tryAutoRevive()) return dmg;
    onPlayerDown();
    return dmg;
  }
  if (mon) monsterHitProcs(mon, def, dmg);   // 受擊觸發（自動念咒、受擊異常卡…）
  return dmg;
}
// 閃過／被打中統計（之後的畫面與紀錄用）
function bossNoteDodge(m, dodged) {
  const owner = allyOwnerState();
  const s = owner.bossStats = owner.bossStats || { dodged: 0, hit: 0 };
  if (dodged) s.dodged++; else s.hit++;
  m._sawCast = null;
}

/* ---- 自動閃避 ---- */
function bossSafeSpot(p) {
  for (let r = 0.5; r <= 10; r += 0.5) {
    let best = null, bd = Infinity;
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const q = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
      if ((state.bossCasts || []).some(c => !c.share && !c.nova && castHas(c, q, DODGE_SAFE_MARGIN))) continue;
      // 同樣遠的點裡，挑離王比較近的（躲完好回來打）
      const boss = state.monsters.find(isTrueBoss);
      const bd2 = boss ? Math.hypot(q.x - polarXY(boss).x, q.y - polarXY(boss).y) : 0;
      if (bd2 < bd) { bd = bd2; best = q; }
    }
    if (best) return best;
  }
  return null;
}
function bossDodgeTick(m, dt, now) {
  const isOwner = m === allyOwnerState();
  const half = isOwner && halfManual();
  if (half || (isOwner && manualActive())) {
    (state.bossCasts || []).forEach(c => { if (!c.share && !c.nova && castHas(c, { x: 0, y: 0 }, 0)) c.edgeAt = now; });
    if (!half || state._manualMoving) { m._dodgeTo = null; return; }
  }
  const p = bossMemberXY(m);
  // 分攤圈：自動閃避的人往圈裡站（全場技閃不掉，不用動）
  const shareC = (state.bossCasts || []).find(c => c.share && !castHas(c, p, -0.3));
  if (shareC && !(state.bossCasts || []).some(c => !c.share && !c.nova && castHas(c, p, DODGE_SEE_MARGIN))) {
    const z = shareC.zones[0];
    if (m._sawCast !== shareC.uid) { m._sawCast = shareC.uid; m._reactAt = now + dodgeReactMs(m); }
    if (now >= (m._reactAt || 0)) m._dodgeTo = { x: z.x, y: z.y };
  }
  const threat = (state.bossCasts || []).find(c => !c.share && !c.nova && castHas(c, p, DODGE_SEE_MARGIN))
    || (m._dodgeTo && (state.bossCasts || []).find(c => c.share));
  if (threat && m._sawCast !== threat.uid) { m._sawCast = threat.uid; m._reactAt = now + dodgeReactMs(m); }
  if (threat && !m._dodgeTo && now >= (m._reactAt || 0)) {
    m._dodgeTo = bossSafeSpot(p);
    // 半手操：先等玩家自己躲，再不走就來不及了才自動閃（扣次數）
    if (half && m._dodgeTo && threat.end - now > Math.hypot(m._dodgeTo.x - p.x, m._dodgeTo.y - p.y) * PLAYER_WALK_MS + DODGE_RULE.halfMs) m._dodgeTo = null;
    if (m._dodgeTo && !dodgeSpend(m, threat.uid, now)) m._dodgeTo = null;   // 沒次數：硬吃，照常攻擊
    if (m._dodgeTo) {
      // 自由施法：閃避不中斷詠唱
      const freeCast = ((m.learnedSkills || {}).sa_freecast || 0) > 0;
      if (freeCast) { /* 邊閃邊唸 */ }
      else if (isOwner) { if (state.casting) interruptCast('閃避'); }
      else if (m.casting) withAlly(m, () => interruptCast('閃避'));
    }
  }
  if (m._dodgeTo) {
    const dx = m._dodgeTo.x - p.x, dy = m._dodgeTo.y - p.y, d = Math.hypot(dx, dy);
    if (d < 0.05 || !threat) { m._dodgeTo = null; return; }
    const step = Math.min(d, dt / PLAYER_WALK_MS);
    if (isOwner) {
      if (!playerCantMove()) {
        playerMoveBy(step, Math.atan2(dy, dx));
        m._dodgeTo = { x: m._dodgeTo.x - dx / d * step, y: m._dodgeTo.y - dy / d * step };   // 世界平移了，目標跟著換算
      }
    } else {
      const o = m._dodgeOff || { x: 0, y: 0 };
      m._dodgeOff = { x: o.x + dx / d * step, y: o.y + dy / d * step };
    }
    return;
  }
  // 沒有威脅：隊友慢慢回到站位位置（回位那一步會踩進紅圈就先停著，免得來回抖）
  if (!isOwner && m._dodgeOff && !threat) {
    const o = m._dodgeOff, d = Math.hypot(o.x, o.y), back = dt / (d > 2 ? PLAYER_WALK_MS : DODGE_RETURN_MS);   // 離太遠用走路的速度跟上
    const next = d <= back ? null : { x: o.x - o.x / d * back, y: o.y - o.y / d * back };
    const q = { x: p.x - o.x + (next ? next.x : 0), y: p.y - o.y + (next ? next.y : 0) };
    if (!(state.bossCasts || []).some(c => !c.share && !c.nova && castHas(c, q, DODGE_SEE_MARGIN))) m._dodgeOff = next;
  }
}
/* 走這一步會踩進紅圈（含預警邊距）就先別走（使用者 2026-11-25：閃王招一直抖）。
   閃到安全點後，自動走回目標會先踩進 0.4 格的預警邊距，又觸發閃避，來回抖。 */
function bossWalkBlocked(step, ang) {
  if (!bossFightActive() || !(state.bossCasts || []).length) return false;
  const q = { x: Math.cos(ang) * step, y: Math.sin(ang) * step };
  // 已經站在圈裡（沒次數躲）：照常走去打
  return state.bossCasts.some(c => !c.share && !c.nova && castHas(c, q, DODGE_SEE_MARGIN) && !castHas(c, { x: 0, y: 0 }, DODGE_SEE_MARGIN));
}
/* 閃避中：不普攻、不放技能（engine 的攻擊迴圈與 alliesTick 會問） */
function bossDodging(m) { return !!(m && m._dodgeTo); }

/* ---- 每拍 ---- */
function tickBossFight(dt, now) {
  if (!state || _allyActing) return;
  tickBossChallenge(now);
  tickBossHunt(now);
  if (typeof tickVirtualDuel === 'function') tickVirtualDuel(now);
  if (typeof tickGmt === 'function') tickGmt(now);
  if (typeof tickGvg === 'function') tickGvg(now);
  if (typeof tickDojo === 'function') tickDojo(now);
  if (typeof tickTower === 'function') tickTower(now);
  const active = bossFightActive() && !state.travel;
  if (!active) {
    if (state.bossCasts && state.bossCasts.length) state.bossCasts = [];
    bossMembers().forEach(m => { m._dodgeTo = null; m._sawCast = null; });
    allyList().forEach(a => { if (a) a._dodgeOff = null; });
    return;
  }
  // 結算到期的紅圈；王死了或離場的紅圈直接消失
  const casts = state.bossCasts = (state.bossCasts || []).filter(c => { const m = castMon(c); return m && m.hp > 0; });
  casts.filter(c => now >= c.end).forEach(bossResolve);
  state.bossCasts = state.bossCasts.filter(c => now < c.end);
  // 王放下一招
  state.monsters.forEach(mon => {
    const def = MONSTERS[mon.defId];
    if (!def || !isTrueBoss(mon) || mon.guard || mon.hp <= 0 || mon._bossCast || towerIdle(mon)) return;
    if (mon.stunnedUntil && now < mon.stunnedUntil) return;
    if (bossRule(mon) === 'official' && bossSkillRows(mon.defId).length) { tickBossOfficial(mon, now); return; }   // 沒有官方技能表的王照舊輪替
    if (!mon._bossNextAt) { mon._bossNextAt = now + BOSS_FIRST_CAST_MS; mon._bossIdx = 0; return; }
    if (now < mon._bossNextAt) return;
    const set = bossSkillSet(mon);
    // 自身行為現在放不了（血夠多、增益還在）就跳過，最多繞一圈
    let sk = null;
    for (let i = 0; i < set.length; i++) {
      const s = set[(mon._bossIdx++) % set.length];
      if (!s.self || bossSelfReady(mon, s)) { sk = s; break; }
    }
    if (!sk) { mon._bossNextAt = now + BOSS_SELF_GAP_MS; return; }
    bossCast(mon, sk, now);
    mon._bossNextAt = sk.self ? now + BOSS_SELF_GAP_MS
      : now + sk.wind + (sk.gap != null ? sk.gap : BOSS_CAST_GAP_MS[0] + rng() * (BOSS_CAST_GAP_MS[1] - BOSS_CAST_GAP_MS[0]));
  });
  bossMembers().forEach(m => bossDodgeTick(m, dt, now));
  state._manualMoving = tickBossManual(dt);
}

/* ======================================================================
   第 2 期：在地圖上挑戰（使用者 2026-11-12）
   地圖分頁列出這張圖的迷你王與 MVP，每隻一個「挑戰」按鈕。按下去當場清掉小怪、只剩王與官方護衛，
   時限內打贏＝解鎖（之後這隻王才會出現在這張圖，第 3 期接上）並記錄擊殺時間（沿用 #137 的 bossKills）。
   首次打贏照常給經驗與掉落；之後再挑戰只刷新紀錄，不給獎勵（免得變成無限刷王）。
   ====================================================================== */
const BOSS_CHALLENGE_LIMIT_MS = { mini: 3 * 60 * 1000, mvp: 10 * 60 * 1000 };

function bossUnlocked(defId) { return !!((allyOwnerState().bossUnlocked || {})[defId]); }
/* 這隻王最好的擊殺紀錄（ms），沒打過回 0 */
function bossBestMs(defId) {
  const per = (allyOwnerState().bossKills || {})[defId] || {};
  const xs = Object.values(per).map(r => r && r.bestMs).filter(v => v > 0);
  return xs.length ? Math.min(...xs) : 0;
}
function bossChallengeBlockReason(defId) {
  const map = currentMap();
  const def = MONSTERS[defId];
  if (!def || !def.isBoss) return '沒有這隻首領。';
  if (!map || !(bossListOf(map.id, 'mvp').includes(defId) || bossListOf(map.id, 'mini').includes(defId))) return '這隻首領不在這張地圖。';
  if (isInTown()) return '城裡不能挑戰首領。';
  if (state.travel) return '趕路中不能挑戰，先停下來。';
  if (state.bossChallenge) return '正在挑戰其他首領。';
  if (!(state.hp > 0)) return '倒下時不能挑戰。';
  return null;
}
function startBossChallenge(defId) {
  const why = bossChallengeBlockReason(defId);
  if (why) { logMsg('⚠️ ' + why); return false; }
  const def = MONSTERS[defId];
  const now = gameNow();
  /* 討伐中也能挑戰（使用者 2026-11-13：隨時刷新紀錄）：討伐先暫停、記住剩餘時間，挑戰結束回到原圖再接著跑 */
  if (state.bossHunt) {
    const h = state.bossHunt;
    state.bossHuntPaused = Object.assign({}, h, { remainMs: Math.max(0, h.endAt - now) });
    state.bossHunt = null;
    logMsg(`⏸️ 討伐 ${MONSTERS[h.defId].name} 暫停，挑戰結束後繼續。`);
  }
  beginBossBattle(defId, false);
  return true;
}
/* 首領出現時實際開打（state.bossFightReal，使用者 2026-12-26）：跟挑戰同一套基準——清場、不重生、只剩王與護衛、有時限；
   差別是首領吃地圖仇恨（時限照血量倍率放寬）、每次打贏都給獎勵、不碰挑戰紀錄 */
function startFieldBoss(defId) {
  if (!MONSTERS[defId] || state.bossChallenge) return false;
  beginBossBattle(defId, true);
  return true;
}
function beginBossBattle(defId, real) {
  const def = MONSTERS[defId], now = gameNow();
  state.monsters = [];
  state.bossCasts = [];
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const hp = def.hp;
  const spot = rollMonsterSpot();
  const mon = { defId, hp, maxHp: hp, id: state.monsterIdCounter, spawnedAt: now, d: Math.min(spot.d, 7), a: spot.a, challenge: true };
  if (real) { mon.fieldBoss = true; applyMapHate(mon); }
  state.monsters.push(mon);
  state.monster = mon;
  codexRecordSeen(defId);
  if (bossRule(mon) === 'official') mon.eventPri = true;   // 自動選目標先打王，不然輸出都被一直補的小兵吃掉
  summonBossSlaves(def, mon);
  const kind = def.isMvp ? 'mvp' : 'mini';
  const limitMs = Math.round(BOSS_CHALLENGE_LIMIT_MS[kind] * mon.maxHp / def.hp);   // 沒吃仇恨時倍率是 1
  bossStatStart(mon);
  state.bossChallenge = { defId, monId: mon.id, startAt: now, limitMs, first: !bossUnlocked(defId), mapId: state.mapId, real };
  logMsg(`⚔️ ${real ? '' : '挑戰 '}${def.icon || ''}${def.name}（${def.isMvp ? 'MVP' : '迷你王'}）${real ? '出現了，實際開打' : ''}！限時 ${Math.round(state.bossChallenge.limitMs / 60000)} 分鐘。`);
  saveGame();
}
/* ---- 首領戰結算（使用者 2026-12-26）----
   統計列跟道館共用（js/dojo.js dojoStatStart），只放記憶體；打到一半重新整理就從那時重新算（partial）。
   挑戰：跳結算表，手動關閉才重新生怪。實際開打：掛機中不擋畫面，只留最近一筆在 state.bossReport（跟掛機收益一起存） */
let _bossResultHold = null;   // 結算表還開著的那個角色
function bossResultHeld() { return !!_bossResultHold && _bossResultHold === allyOwnerState(); }
function releaseBossResult() {
  if (!_bossResultHold) return;
  _bossResultHold = null;
  if (state) state.lastSpawnTime = gameNow();
}
function bossStatStart(mon, partial) {
  if (typeof dojoStatStart !== 'function') return;
  dojoStatStart();
  dojoStatFoe(mon, 0);
  const B = dojoStatB();
  if (B) { B.boss = mon.id; B.partial = !!partial; }
}
const BOSS_REPORT_SKILLS_MAX = 6;
function bossStatEnd(c, win, why) {
  const B = typeof dojoStatB === 'function' ? dojoStatB() : null;
  const def = MONSTERS[c.defId], mine = B && B.boss === c.monId;
  const foe = mine && B.stats.find(r => r.side === 'foe');
  const rows = mine ? dojoStatRows() : [];
  if (mine) dojoStatClear();
  rows.forEach(r => { r.downN = r.downs.length; r.downs = r.downs.slice(-1); r.skills = r.skills.slice(0, BOSS_REPORT_SKILLS_MAX); });
  return { kind: 'boss', real: !!c.real, title: def.name, win: !!win, why: why || '', at: gameNow(), ms: Math.max(0, gameNow() - c.startAt),
    hpPct: win ? 0 : foe ? Math.max(0, Math.round(foe.ref.hp / foe.ref.maxHp * 1000) / 10) : null,
    note: win ? c.note || '' : '', partial: !!(mine && B.partial), rows };
}
function deliverBossResult(rep) {
  if (rep.real) {
    state.bossReport = rep;
    if (typeof notifyBossReport === 'function') notifyBossReport(rep);
  } else if (typeof showGvgStats === 'function') {
    showGvgStats(rep);
    _bossResultHold = state;
  }
}
/* 結束挑戰：清掉剩下的小弟、回到平常打怪 */
function endBossChallenge(win, why) {
  const c = state.bossChallenge;
  if (!c) return;
  const rep = bossStatEnd(c, win, why);
  state.bossChallenge = null;
  state.bossCasts = [];
  if (state.mapId === c.mapId) { state.monsters = []; state.monster = null; state.lastSpawnTime = gameNow(); }
  const def = MONSTERS[c.defId];
  if (!win) logMsg(c.real ? `💢 沒打贏 ${def.name}（${why}），沒有獎勵。` : `💢 挑戰 ${def.name} 失敗（${why}）。`);
  // 暫停的討伐：還在同一張圖、人還站著就接著跑，否則作廢（跟討伐中換圖、倒下的規則一樣）
  const ph = state.bossHuntPaused;
  if (ph) {
    state.bossHuntPaused = null;
    const now = gameNow();
    if (state.mapId === ph.mapId && state.hp > 0 && win && ph.defId === c.defId) {
      // 挑戰打倒的正是在討伐的那隻：討伐直接完成，給那份本來就在等的獎勵（使用者 2026-11-13）
      logMsg(`⚡ 挑戰打倒了正在討伐的 ${MONSTERS[ph.defId].name}，討伐直接完成！`);
      state.bossHunt = Object.assign({}, ph, { startAt: now, endAt: now });
      delete state.bossHunt.remainMs;
      finishBossHunt();
    } else if (state.mapId === ph.mapId && state.hp > 0) {
      state.bossHunt = Object.assign({}, ph, { startAt: now, endAt: now + ph.remainMs });
      delete state.bossHunt.remainMs;
      state.monsters = []; state.monster = null;
      logMsg(`▶️ 繼續討伐 ${MONSTERS[ph.defId].name}，剩 ${Math.ceil(ph.remainMs / 1000)} 秒。`);
    } else logMsg(`💢 討伐 ${MONSTERS[ph.defId].name} 中斷（${state.mapId !== ph.mapId ? '離開了地圖' : '倒下了'}），沒有獎勵。`);
  }
  deliverBossResult(rep);
  saveGame();
}
/* killMonster 開頭呼叫：是挑戰中的王就結算挑戰。回傳 true＝這次不給獎勵（重複挑戰），killMonster 直接結束 */
function bossChallengeKill(def, monObj) {
  const c = state.bossChallenge || (_allyActing && allyOwnerState().bossChallenge);
  if (!c || !monObj || monObj.id !== c.monId) return false;
  const owner = allyOwnerState();
  const ms = gameNow() - c.startAt;
  if (c.real) {   // 實際開打：照常給獎勵，不動解鎖與紀錄
    logMsg(`🏆 打倒 ${def.name}！用時 ${(ms / 1000).toFixed(1)} 秒。`);
    withOwner(() => endBossChallenge(true));
    return false;
  }
  const before = bossBestMs(c.defId);
  if (!owner.bossUnlocked) owner.bossUnlocked = {};
  owner.bossUnlocked[c.defId] = owner.bossUnlocked[c.defId] || gameNow();
  const sec = (ms / 1000).toFixed(1);
  const best = before > 0 && ms < before ? '（新紀錄！）' : '';
  if (c.first) logMsg(`🏆 打倒 ${def.name}！用時 ${sec} 秒。已解鎖：之後在這張圖打怪時牠會出現。`);
  else logMsg(`🏆 打倒 ${def.name}！用時 ${sec} 秒${best}。重複挑戰只刷新紀錄，不給經驗與掉落。`);
  const wasFirst = c.first;
  c.note = wasFirst ? '首次打贏，已解鎖' : best ? '新紀錄' : '';
  // 重複挑戰：紀錄照記（killMonster 被提前結束，自己記），獎勵不給
  if (!wasFirst) withOwner(() => recordBossKillTime(owner, monObj.defId, def, monObj));
  withOwner(() => endBossChallenge(true));
  // 首勝照常走 killMonster（倒下動畫在那邊播）；重複挑戰提前結束，動畫在這裡播
  if (!wasFirst && typeof playMonsterDie === 'function') playMonsterDie(monObj.id);
  return !wasFirst;
}
/* 每拍：時限、換圖、倒下 → 失敗 */
function tickBossChallenge(now) {
  const c = state.bossChallenge;
  if (!c) return;
  if (state.mapId !== c.mapId) return endBossChallenge(false, '離開了地圖');
  if (!(state.monsters || []).some(m => m.id === c.monId)) return endBossChallenge(false, '首領不見了');
  if (now - c.startAt > c.limitMs) return endBossChallenge(false, '時間到');
  const boss = state.monsters.find(m => m.id === c.monId);
  if (boss && typeof dojoStatB === 'function' && (dojoStatB() || {}).boss !== boss.id) bossStatStart(boss, true);
  if (boss) tickBossSlaveRecall(boss, now);
}
function abandonBossChallenge() { endBossChallenge(false, '放棄'); }

/* ======================================================================
   第 3 期：解鎖＋討伐時間結算（使用者 2026-11-12：打王耗時，就直接拿來當結算）
   野外只出「已解鎖、而且勾了出現」的王（取代 MVP／迷你王模式開關）。
   線上抽中王時不實際打：隊伍進入「討伐中」，清場、完全停下，
   經過這隻王的最佳擊殺時間後照常結算經驗與掉落（跟離線結算同一條規則：#137 的 bestMs）。
   換圖、趕路、回城、倒下＝討伐取消，不給獎勵。
   ====================================================================== */
/* 這隻王在野外會不會出現：解鎖過、而且玩家沒有關掉 */
function bossEnabled(defId) {
  const o = allyOwnerState();
  return bossUnlocked(defId) && (o.bossEnabled || {})[defId] !== false;
}
function setBossEnabled(defId, on) {
  const o = allyOwnerState();
  if (!o.bossEnabled) o.bossEnabled = {};
  o.bossEnabled[defId] = !!on;
  saveGame();
}
// 出現時實際開打（全部首領共用一個勾選）；已經在讀秒的那次照舊跑完
function setBossFightReal(on) {
  allyOwnerState().bossFightReal = !!on;
  saveGame();
}
/* 討伐要花多久：這隻王的最佳紀錄；沒有就用 bossBestMs */
function bossHuntMs(defId) {
  const rec = bossKillRecord(defId);
  const ms = rec && (rec.bestMs || rec.lastMs);
  if (ms >= BOSS_KILL_MIN_MS) return ms;
  const any = bossBestMs(defId);
  return any > 0 ? Math.max(BOSS_KILL_MIN_MS, Math.round(any)) : 0;
}
/* spawnMonster 抽中王時呼叫（取代生出一隻真的王）。回傳 true＝已進入討伐 */
function startBossHunt(defId) {
  const ms = bossHuntMs(defId);
  if (!ms) return false;
  const def = MONSTERS[defId];
  const now = gameNow();
  state.monsters = [];
  state.monster = null;
  state.bossCasts = [];
  // monId 先排好：讀秒時畫面上站著的那隻王用這個編號，結算時倒下動畫播在同一格（使用者 2026-12-12）
  state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  state.bossHunt = { defId, startAt: now, endAt: now + ms, mapId: state.mapId, monId: state.monsterIdCounter };
  codexRecordSeen(defId);
  logMsg(`⚔️ ${def.icon || ''}${def.name}（${def.isMvp ? 'MVP' : '迷你王'}）出現了！開始討伐，約 ${Math.ceil(ms / 1000)} 秒。`);
  return true;
}
function cancelBossHunt(why) {
  const h = state.bossHunt;
  if (!h) return;
  state.bossHunt = null;
  state.lastSpawnTime = gameNow();
  logMsg(`💢 討伐 ${MONSTERS[h.defId].name} 中斷（${why}），沒有獎勵。`);
}
/* 時間到：照常走 killMonster 結算（經驗、鋅幣、掉落、卡片、圖鑑）。不帶 spawnedAt，所以不會把這次結算記成擊殺紀錄 */
function finishBossHunt() {
  const h = state.bossHunt;
  state.bossHunt = null;
  const def = MONSTERS[h.defId];
  if (!h.monId) state.monsterIdCounter = (state.monsterIdCounter || 0) + 1;
  const hp = def.hp;
  const mon = { defId: h.defId, hp: 0, maxHp: hp, id: h.monId || state.monsterIdCounter, huntSettled: true };
  logMsg(`🏆 討伐完成：${def.name}！`);
  killMonster(def, mon);
  state.lastSpawnTime = gameNow();
}
function tickBossHunt(now) {
  const h = state.bossHunt;
  if (!h) return;
  if (state.mapId !== h.mapId) return cancelBossHunt('離開了地圖');
  if (state.travel) return cancelBossHunt('開始趕路');
  if (isInTown()) return cancelBossHunt('回到城裡');
  if (!(state.hp > 0)) return cancelBossHunt('倒下了');
  if (now >= h.endAt) finishBossHunt();
}
