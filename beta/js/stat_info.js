/* 人物數值的 ⓘ 說明（使用者 2026-12-19）：每一項都列算法、每一段加了多少、最後結果。
   數字全部來自 engine.js 的 traceDerived()（拿真正的計算流程記帳），不在這裡另外抄一份公式，合計一定等於面板。
   statInfoOf(key) → { title, result, rows:[{label, v|text, items:[{name, v|text}]}], help:[…] } */
const _siR = (v, d) => +(+v).toFixed(d == null ? 2 : d);
const _siPct = v => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(_siR(v))}%`;
const _siBuffs = types => state.buffs.filter(b => types.includes(b.type));

// 面板數值 → 裝備加成鍵、百分比鍵、固定值增益的型別
const SI_FIELD = {
  atk: { key: 'atk', pct: 'atkPct', buffs: ['atkflat'] },
  matkMin: { key: 'matk', pct: 'matkPct', buffs: ['matkflat'], mult: 'matk' },
  matkMax: { key: 'matk', pct: 'matkPct', buffs: ['matkflat'], mult: 'matk' },
  defHard: { key: 'def', pct: 'defPct', buffs: ['defflat'], noPlain: true },
  defSoft: { pct: 'defPct' },
  mdefHard: { key: 'mdef', pct: 'mdefPct', buffs: ['mdefflat'] },
  mdefSoft: { pct: 'mdefPct' },
  hit: { key: 'hit' },
  flee: { key: 'flee' },
  critRate: { key: 'critRate' },
  perfectDodge: { key: 'perfectDodge', buffs: ['perfectdodge'] },
  maxHp: { key: 'hp', pct: 'hpPct', buffs: ['maxhppct', 'maxhpflat'], skill: 'skillMaxHpFlat' },
  maxSp: { key: 'sp', pct: 'spPct', buffs: ['maxsppct'], skill: 'skillMaxSpFlat' },
};

/* 一個面板數值在基礎公式之後的每一段：技能、裝備／卡片、增益、百分比 */
function _siSteps(t, field) {
  const f = SI_FIELD[field], rows = [], skill = [];
  let skillSum = 0;
  t.steps.filter(s => s.field === field).forEach(s => {
    if (s.kind === 'skill' || s.kind === 'song') { skill.push({ name: s.name, v: _siR(s.v) }); skillSum += s.v; return; }
    if (s.kind === 'flat') {
      const gear = f.key ? gearBonusSources(f.key, !f.noPlain) : [];
      const buffs = _siBuffs(f.buffs || []).filter(b => b.type !== 'maxhppct' && b.type !== 'maxsppct' && b.type !== 'maxhpflat' && b.flatBonus)
        .map(b => ({ name: buffSourceLabel(b), v: b.flatBonus }));
      if (f.skill && state[f.skill]) { skill.push({ name: '被動技能', v: state[f.skill] }); skillSum += state[f.skill]; }
      const bs = buffs.reduce((a, x) => a + x.v, 0), g = s.v - bs - ((f.skill && state[f.skill]) || 0);
      if (g || gear.length) rows.push({ label: '裝備／卡片', v: _siR(g), items: gear });
      if (buffs.length) rows.push({ label: '增益', v: bs, items: buffs });
      return;
    }
    if (s.kind === 'pct') {
      const items = gearBonusSources(f.pct).map(x => ({ name: x.name, text: _siPct(x.v) }));
      _siBuffs(f.mult ? [f.mult] : []).filter(b => b.mult && b.mult !== 1).forEach(b => items.push({ name: buffSourceLabel(b), text: `×${_siR(b.mult)}` }));
      rows.push({ label: '百分比加成', v: _siR(s.v), items });
      return;
    }
    if (s.kind === 'joblv') { rows.push({ label: '職業等級加成（裝備／卡片）', v: _siR(s.v) }); return; }
    const bt = s.kind === 'matkbuff' ? ['matk'] : (f.buffs || []);
    rows.push({ label: '增益', v: _siR(s.v), items: _siBuffs(bt).filter(b => b.flatBonus).map(b => ({ name: buffSourceLabel(b), text: /pct$/.test(b.type) ? _siPct(b.flatBonus) : '+' + b.flatBonus })) });
  });
  if (skill.length) rows.unshift({ label: '技能', v: _siR(skillSum), items: skill });
  return rows;
}

// 裝備的 DEF：每件本體＋精煉
function _siArmorDef() {
  return ['head_top', 'head_mid', 'head_bottom', 'armor', 'shield', 'garment', 'footgear', 'accessory1', 'accessory2'].map(slot => {
    const d = equipDefOf(slot), ref = getRefinementLevel(slot);
    if (!d || d.type === 'weapon') return null;
    const r = getRefinementDefBonus(ref), v = (d.def || 0) + r;
    return v ? { name: `${ref > 0 ? '+' + ref + ' ' : ''}${d.name}${r ? `（本體 ${d.def || 0}＋精煉 ${r}）` : ''}`, v } : null;
  }).filter(Boolean);
}
const _siCut = d => Math.round((1 - (4000 + Math.max(0, d)) / (4000 + 10 * Math.max(0, d))) * 100);
const _siWeapon = () => equipDefOf('weapon');

const STAT_INFO = {
  atk(t) {
    const w = _siWeapon(), ref = getRefinementLevel('weapon'), wr = w ? getRefinementAtkBonus(ref, getRefineWeaponLv(w)) : 0;
    const ammo = usesArrows(getEquipBaseItemId('weapon')) ? getEquippedAmmo() : null;
    const job = currentJob(), dexW = state._atkUsesDex;
    const main = dexW ? state._totalDex : state._totalStr, sub = dexW ? state._totalStr : state._totalDex, luk = state._totalLuk;
    const st = Math.round((main + Math.floor((main / 10) ** 2) + Math.floor(sub / 5) + Math.floor(luk / 5)) * job.atkMod);
    const own = equippedAtk(), items = [];
    if (w && w.atk) items.push({ name: w.name, v: w.atk });
    if (wr) items.push({ name: `武器精煉 +${ref}`, v: wr });
    if (ammo && ammo.atk) items.push({ name: ammo.name, v: ammo.atk });
    const shout = t.base.atk - st - own;
    return { title: 'ATK', result: state.atk, rows: [
      { label: '素質', v: st, items: [{ name: `${dexW ? 'DEX' : 'STR'} ${main} ＋（${main}÷10）² ＋ ${dexW ? 'STR' : 'DEX'} ${sub}÷5 ＋ LUK ${luk}÷5${job.atkMod !== 1 ? `，×職業係數 ${job.atkMod}` : ''}` }] },
      { label: '武器', v: own, items },
      ...(shout ? [{ label: '增益', v: shout, items: _siBuffs(['flatstat']).filter(b => b.flatBonus).map(b => ({ name: buffSourceLabel(b), v: b.flatBonus })) }] : []),
      ..._siSteps(t, 'atk')],
      help: [...(state._dualWield ? [`雙持：面板只算右手。左手（${state._offHandAtk}）不加進面板和技能，只在普攻另外打一段，屬性和體型看左手那把。`] : []), '武器和裝備給的 ATK 會受體型、屬性影響；素質和熟練度給的不會。', dexW ? '弓、樂器、鞭以 DEX 為主。' : '近戰武器以 STR 為主；弓、樂器、鞭改看 DEX。'] };
  },
  matk(t) {
    const job = currentJob(), i = state._totalInt, d = state._totalDex, l = state._totalLuk, own = equippedMatk();
    const lo = _siSteps(t, 'matkMin'), hi = _siSteps(t, 'matkMax');
    const pair = (a, b) => ({ text: a === b ? `${a >= 0 ? '+' : '−'}${Math.abs(a)}` : `${a >= 0 ? '+' : '−'}${Math.abs(a)}～${Math.abs(b)}` });
    const w = _siWeapon();
    return { title: 'MATK', result: `${state.matkMin}～${state.matkMax}`, rows: [
      { label: '素質', text: `${t.base.matkMin - own}～${t.base.matkMax - own}`, items: [
        { name: `下限：INT ${i} ＋（${i}÷7）² ＋ DEX ${d}÷5` }, { name: `上限：INT ${i} ＋（${i}÷5）² ＋ DEX ${d}÷5 ＋ LUK ${l}÷3${job.matkMod !== 1 ? `，×職業係數 ${job.matkMod}` : ''}` }] },
      ...(own ? [{ label: '武器', v: own, items: [{ name: `${w.name}${own > w.matk ? `（本體 ${w.matk}＋精煉 ${own - w.matk}）` : ''}`, v: own }] }] : []),
      ...hi.map((r, n) => Object.assign({}, r, { v: undefined }, pair((lo[n] || { v: 0 }).v, r.v)))],
      help: ['每一發魔法在下限到上限之間隨機取一個。'] };
  },
  aspd(t) {
    const a = t.aspd, shown = [], end = 195 - (195 - a.afterSkill) * (1 - a.equipPct);
    shown.push({ label: `${a.cat === 'bare' ? '空手' : '武器'}基礎值`, v: _siR(a.right) });
    if (a.hasOff) shown.push({ label: a.dualWield ? '左手武器' : '盾牌', v: _siR(a.left) });
    shown.push({ label: '素質', v: _siR(a.stat), items: [{ name: `AGI ${a.agi}、DEX ${a.dex}（AGI 影響最大；武器越快，素質加得越少）` }] });
    if (a.skillPct) shown.push({ label: '技能／藥水攻速', v: _siR(a.afterSkill - a.core), items: _siBuffs(['aspd']).filter(b => b.mult).map(b => ({ name: buffSourceLabel(b), text: _siPct((b.mult - 1) * 100) })) });
    if (a.equipPct) shown.push({ label: `攻擊後延遲 −${_siR(a.equipPct * 100)}%`, v: _siR(end - a.afterSkill) });
    if (a.flat) {
      const items = t.steps.filter(s => s.field === 'passiveAspdFlat').map(s => ({ name: s.name, v: s.v }))
        .concat(gearBonusSources('aspdFlat', true), _siBuffs(['aspd']).filter(b => b.flatBonus).map(b => ({ name: buffSourceLabel(b), v: b.flatBonus })));
      shown.push({ label: '固定加成', v: _siR(a.flat), items });
    }
    const rest = _siR(state.aspd - shown.reduce((s, r) => s + r.v, 0));
    if (rest) shown.push({ label: state.aspd >= a.cap ? `上限 ${a.cap}` : '小數捨去', v: rest });
    return { title: 'ASPD', result: state.aspd, rows: shown, help: [`你的職業上限 ${a.cap}（三轉 196，其他 193）。`, '技能和藥水的攻速補的是「離 200 的差距」，攻擊後延遲補的是「離 195 的差距」，所以越接近上限加得越少。'] };
  },
  interval() {
    return { title: '攻擊間隔', result: `${(state.attackInterval / 1000).toFixed(2)} 秒`, rows: [
      { label: '算法', text: `20 ×（200 − ASPD ${state.aspd}）＝ ${state.attackInterval} 毫秒` },
      { label: '每秒攻擊', text: `${_siR(1000 / state.attackInterval, 1)} 下` }], help: ['最短 0.08 秒。要縮短只能提高 ASPD。'] };
  },
  aspdDelay(t) {
    const buffs = _siBuffs(['aspddelay']).filter(b => b.flatBonus).map(b => ({ name: buffSourceLabel(b), text: _siPct(-b.flatBonus) }));
    const gear = gearBonusSources('aspdPct').map(x => ({ name: x.name, text: _siPct(-x.v) }));
    EQUIP_SLOTS_ALL.forEach(s => { const d = equipDefOf(s); if (d && d.aspdBonus && d.aspdBonus !== 1) gear.push({ name: d.name, text: _siPct(-(d.aspdBonus - 1) * 100) }); });
    const a = t.aspd, up = 195 - (195 - a.afterSkill) * (1 - a.equipPct) - a.afterSkill;
    return { title: '攻擊後延遲', result: a.equipPct ? _siPct(-a.equipPct * 100) : '0%', rows: [
      { label: '裝備／卡片', text: _siPct(buffMult('aspddelay').flatBonus - a.equipPct * 100), items: gear },
      ...(buffs.length ? [{ label: '技能', text: _siPct(-buffMult('aspddelay').flatBonus), items: buffs }] : []),
      { label: '換算成 ASPD', v: _siR(up), items: [{ name: `（195 − ${_siR(a.afterSkill)}）× ${_siR(a.equipPct * 100)}%` }] }],
      help: ['普通攻擊打完到下一下的等待。裝備寫「攻擊速度 +N%」或「攻擊後延遲 −N%」都是加在這裡，會反映在 ASPD。'] };
  },
  skillDelay() {
    const gear = gearBonusSources('acdPct').map(x => ({ name: x.name, text: _siPct(x.v) }));
    const buffs = _siBuffs(['acdcut']).filter(b => b.flatBonus).map(b => ({ name: buffSourceLabel(b), text: _siPct(-b.flatBonus) }));
    const g = getCardBonus('acdPct'), total = skillDelayPct();
    const sec = ms => `${_siR(ms / 1000)} 秒`;
    const skills = Object.keys(state.learnedSkills || {}).map(id => {
      const row = SKILLS[id] && skillCastRow(id), lv = skillLv(id), ms = row ? castLv(row.afterCastDelay, lv) : 0;
      return ms ? { name: `${skillDisplayName(SKILLS[id])} Lv${lv}`, text: `${sec(ms)} → ${sec(Math.max(ms * Math.max(0, 1 + skillDelayPct(row) / 100), state.attackInterval || 0))}` } : null;
    }).filter(Boolean);
    return { title: '技能後延遲', result: total ? _siPct(total) : '0%', rows: [
      { label: '裝備／卡片', text: _siPct(g), items: gear },
      ...(buffs.length ? [{ label: '增益', text: _siPct(-buffMult('acdcut').flatBonus), items: buffs }] : []),
      ...(skills.length ? [{ label: '目前技能', text: '原本 → 實際', items: skills }] : [])],
      help: ['放完技能要等多久才能放下一招。', `最短等於一次普攻的間隔（目前 ${sec(state.attackInterval)}），所以 ASPD 高，技能也會放得快。`, '裝備減延遲對所有技能都有效；少數技能（音速投擲、十字斬等）不吃增益的減延遲。'] };
  },
  hit(t) {
    const eff = Math.round(state.hit * buffMult('hit').mult + buffMult('hit').flatBonus);
    return { title: 'HIT（命中）', result: eff, rows: [
      { label: '基礎', v: t.base.hit, items: [{ name: `175 ＋ 等級 ${state.baseLevel} ＋ DEX ${state._totalDex}` }] }, ..._siSteps(t, 'hit'),
      ...(eff !== state.hit ? [{ label: '增益', v: eff - state.hit, items: _siBuffs(['hit']).map(b => ({ name: buffSourceLabel(b) })) }] : [])],
      help: ['命中率 ＝ 100 ＋ HIT − 敵人的 FLEE，最低 5%、最高 100%。'] };
  },
  crit(t) {
    const b = buffMult('crit'), eff = Math.min(100, Math.round(state.critRate * b.mult + b.flatBonus)), luk = state._totalLuk;
    const base = Math.min(50, 4 + Math.floor(luk / 3)), rows = [{ label: '基礎', v: base, items: [{ name: `4 ＋ LUK ${luk}÷3（這段最高 50）` }] }];
    if (t.base.critRate !== base) rows.push({ label: '拳刃加倍', v: t.base.critRate - base });
    rows.push(..._siSteps(t, 'critRate'));
    if (eff !== state.critRate) rows.push({ label: '增益', v: _siR(eff - state.critRate), items: _siBuffs(['crit']).map(x => ({ name: buffSourceLabel(x) })) });
    return { title: '暴擊', result: `${eff}%`, rows, help: ['暴擊一定命中。總和最高 100%。'] };
  },
  atkEle() {
    const w = _siWeapon(), el = (w && w.element) || 'none', buff = _siBuffs(['eleweapon'])[0];
    const rows = [{ label: w ? w.name : '空手', text: ELEMENT_NAMES[el] }];
    if (state.cardAtkElement) rows.push({ label: '裝備／卡片附加', text: ELEMENT_NAMES[state.cardAtkElement] });
    if (buff) rows.push({ label: buffSourceLabel(buff), text: ELEMENT_NAMES[buff.element] || '' });
    return { title: '武器屬性', result: ELEMENT_NAMES[el], rows, help: ['普攻照敵人屬性相剋增減傷害。', '武器本身沒屬性時才會用裝備或卡片附加的屬性；附魔和箭矢的屬性會蓋過武器。'] };
  },
  def(t) {
    return { title: 'DEF', result: `${state.defHard}+${state.defSoft}`, rows: [
      { label: `硬防（前面的數字）`, text: `＝ ${state.defHard}` },
      { label: '防具', v: t.base.defHard, items: _siArmorDef() }, ..._siSteps(t, 'defHard'),
      { label: `軟防（後面的數字）`, text: `＝ ${state.defSoft}` },
      { label: '基礎', v: t.base.defSoft, items: [{ name: `（等級 ${state.baseLevel} ＋ VIT ${state._totalVit}）÷ 2` }] }, ..._siSteps(t, 'defSoft')],
      help: [`硬防照比例減傷：1 −（4000＋${state.defHard}）÷（4000＋10×${state.defHard}）＝ ${_siCut(state.defHard)}%。`, `軟防每一擊固定少扣 ${state.defSoft}。`] };
  },
  mdef(t) {
    return { title: 'MDEF', result: `${state.mdefHard}+${state.mdefSoft}`, rows: [
      { label: `硬魔防（前面的數字）`, text: `＝ ${state.mdefHard}` }, ..._siSteps(t, 'mdefHard'),
      { label: `軟魔防（後面的數字）`, text: `＝ ${state.mdefSoft}` },
      { label: '基礎', v: t.base.mdefSoft, items: [{ name: `INT ${state._totalInt} ÷ 2` }] }, ..._siSteps(t, 'mdefSoft')],
      help: [`硬魔防照比例減傷：1 −（4000＋${state.mdefHard}）÷（4000＋10×${state.mdefHard}）＝ ${_siCut(state.mdefHard)}%。`, `軟魔防每一發固定少扣 ${state.mdefSoft}。`, '防具精煉不加 MDEF。'] };
  },
  armorEle() {
    const el = state.playerElement || 'none', buff = _siBuffs(['elearmor'])[0];
    return { title: '鎧甲屬性', result: ELEMENT_NAMES[el], rows: buff ? [{ label: buffSourceLabel(buff), text: ELEMENT_NAMES[buff.element] || '' }]
      : [{ label: '裝備／卡片', text: ELEMENT_NAMES[el], items: gearBonusSources('armorEle_' + el).map(x => ({ name: x.name })) }], help: ['被打的時候照這個屬性算相剋。技能給的屬性會蓋過裝備和卡片。'] };
  },
  reflect() {
    return { title: '魔法反射', result: `${state.cardMagicReflectChance}%`, rows: [{ label: '裝備／卡片', v: state.cardMagicReflectChance, items: gearBonusSources('magicReflectChance') }], help: ['成功時自己不受傷，魔法原樣彈回給施法者。最高 100%。'] };
  },
  flee(t) {
    const n = Math.max(1, (state.monsters || []).length);
    return { title: 'FLEE（迴避）', result: state.flee, rows: [
      { label: '基礎', v: t.base.flee, items: [{ name: `100 ＋ 等級 ${state.baseLevel} ＋ AGI ${state._totalAgi}` }] }, ..._siSteps(t, 'flee')],
      help: ['敵人命中率 ＝ 100 ＋ 敵人 HIT − 你的 FLEE。', `場上怪越多，閃避上限越低：目前 ${n} 隻，上限 ${fleeCapPct()}%。`] };
  },
  pdodge(t) {
    return { title: '完全迴避', result: `${state.perfectDodge}%`, rows: [
      { label: '基礎', v: t.base.perfectDodge, items: [{ name: `LUK ${state._totalLuk} ÷ 10` }] }, ..._siSteps(t, 'perfectDodge')], help: ['不管敵人命中多高都有這個機率閃掉。'] };
  },
  autododge() {
    const R = DODGE_RULE, agi = state.stats.agi || 0, full = (R.base - R.min) * R.perAgi, sec = dodgeRegenMs(state) / 1000;
    return { title: '紅圈自動閃避', result: `${R.max} 次，每 ${sec.toFixed(1)} 秒回 1 次`, rows: [
      { label: '基本回復時間', text: `${R.base} 秒` },
      { label: 'AGI 縮短', text: `−${(R.base - sec).toFixed(1)} 秒`, items: [{ name: `AGI ${agi} ÷ ${R.perAgi}（只算加點）` }] }],
      help: [`最多縮短 ${R.base - R.min} 秒，也就是最快 ${R.min} 秒回 1 次；AGI 加到 ${full} 就到頂。`, '次數用完時站在紅圈裡會直接被打中，要靠防禦和補血。', '手操、半手操要自己躲，不用次數。'] };
  },
  maxHp(t) { return _siPool(t, 'maxHp', '最大 HP', JOB_BASE_HP, 'VIT', 'vit'); },
  maxSp(t) { return _siPool(t, 'maxSp', '最大 SP', JOB_BASE_SP, 'INT', 'int'); },
  regen() {
    const r = regenPerSecond(), mr = state.monkRegen, R = _siR;
    const hpItems = [{ name: `最大 HP ${state.maxHp}÷200`, v: R(state.maxHp / 200) }, { name: `VIT ${state.stats.vit}÷5（只算加點）`, v: R(state.stats.vit / 5) }];
    const spItems = [{ name: `最大 SP ${state.maxSp}÷100`, v: R(state.maxSp / 100) }, { name: `INT ${state.stats.int}÷6（只算加點）`, v: R(state.stats.int / 6) }];
    if (mr) { hpItems.push({ name: '運氣調息', v: R(mr.hpFlat + state.maxHp * mr.hpPct / 100) }); spItems.push({ name: '運氣調息', v: R(mr.spFlat + state.maxSp * mr.spPct / 100) }); }
    const zen = (state.zenSpFlatBonus || 0) + state.maxSp * (state.zenSpPctBonus || 0) / 100;
    if (zen) spItems.push({ name: `禪心（+${state.zenSpFlatBonus}，+${state.zenSpPctBonus}% 最大 SP）`, v: R(zen) });
    const sum = l => R(l.reduce((a, x) => a + x.v, 0));
    const hm = (state.hpRegenMult || 1) * (1 + (state.cardHpRegenPct || 0) / 100) * (1 + buffMult('hpregenpct').flatBonus / 100);
    const sm = (state.spRegenMult || 1) * buffMult('sprate').mult * (1 + ((state.cardSpRegenPct || 0) + (state.skillSpRegenPct || 0)) / 100);
    return { title: '自然回復', result: `${r.hp} HP／${r.sp} SP 每秒`, rows: [
      { label: 'HP 每次', v: sum(hpItems), items: hpItems },
      { label: 'HP 每秒', text: `${r.hp}`, items: [{ name: `每次 ÷ ${REGEN_HP_TICK_SEC} 秒 × 放置倍率 ${REGEN_IDLE_SCALE} × 回復力 ${R(hm)}${state.sitting ? ` × 坐下 ${SIT_REGEN_MULT}` : ''}，小數進位` }] },
      { label: 'SP 每次', v: sum(spItems), items: spItems },
      { label: 'SP 每秒', text: `${r.sp}`, items: [{ name: `每次 ÷ ${REGEN_SP_TICK_SEC} 秒 × 放置倍率 ${REGEN_IDLE_SCALE} × 回復力 ${R(sm)}${state.sitting ? ` × 坐下 ${SIT_REGEN_MULT}` : ''}，小數進位` }] }],
      help: ['回復力包含快速恢復等技能、裝備的「恢復力 +N%」和增益。', `坐下時 ×${SIT_REGEN_MULT}。`] };
  },
  spawn() {
    const src = spawnSpeedSources(), gap = spawnDelayMs(false), first = spawnDelayMs(true);
    return { title: '生怪間隔', result: `${_siR(gap / 1000)} 秒`, rows: [
      { label: '基礎', text: `${SPAWN_BASE_MS.some / 1000} 秒（清場後 ${SPAWN_BASE_MS.empty / 1000} 秒）` },
      { label: '加速來源', text: src.length ? '' : '沒有', items: src.map(x => ({ name: x.name, text: `+${_siR(x.pct)}%` })) },
      { label: '結果', text: `${_siR(gap / 1000)} 秒（清場後 ${_siR(first / 1000)} 秒）${spawnSpeedCapped() ? `，已達上限 ${SPAWN_SPEED_MAX} 倍` : ''}` }], help: [`間隔 ＝ 基礎 ÷（1＋加速），裝備與卡片先相加，再跟其他來源相乘，最快 ${SPAWN_SPEED_MAX} 倍。官方的「移動速度上升」在這裡換算成生怪加速，走路不會變快。`] };
  },
};
function _siPool(t, field, title, table, name, stat) {
  const job = currentJob(), bd = state._statBreakdown[stat], own = bd.base + bd.job;
  const trans = (state.rebirthCount || 0) > 0 || job.tier >= 2.5;
  return { title, result: state[field], rows: [
    { label: '基礎', v: t.base[field], items: [{ name: `職業等級表 ×（1 ＋ ${name} ${own}%）${trans ? ` × 轉生 ${TRANSCENDENT_HPSP_MULT}` : ''}` }] }, ..._siSteps(t, field)],
    help: [`這裡的 ${name} 只算加點和職業加成，不含裝備。`] };
}
function statInfoOf(key) { return STAT_INFO[key](traceDerived()); }

/* ---- 畫面 ---- */
function statInfoBtn(key) { return ` <button type="button" class="wh-info-btn" aria-label="看算法" onclick="openStatFormula('${key}')">ⓘ</button>`; }
function openStatFormula(key) {
  const title = document.getElementById('stat-modal-title'), body = document.getElementById('stat-modal-body'), m = document.getElementById('stat-modal');
  if (!title || !body || !m || !STAT_INFO[key]) return;
  const s = statInfoOf(key);
  const val = x => x.text != null ? x.text : x.v == null ? '' : (x.v > 0 ? '+' : x.v < 0 ? '−' : '') + Math.abs(x.v);
  title.textContent = s.title + ' 說明';
  body.innerHTML = `<div class="stat-src-head">${shopEsc(s.title)}　＝ <b>${shopEsc(String(s.result))}</b></div>
    <div class="stat-src-table">${s.rows.map(r => `<div class="stat-src-row"><span>${shopEsc(r.label)}</span><b>${shopEsc(val(r))}</b></div>`
      + (r.items || []).map(x => `<div class="stat-src-item"><span>${shopEsc(String(x.name))}</span><b>${shopEsc(val(x))}</b></div>`).join('')).join('')}</div>
    <ul class="stat-help">${s.help.map(h => `<li>${shopEsc(h)}</li>`).join('')}</ul>`;
  m.classList.remove('hidden');
}
