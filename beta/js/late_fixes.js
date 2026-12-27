/* 載入順序造成的資料修正（手寫，2026-11-14）。這個檔案在 enchants.js／box_pools.js 之後載入。

   卡片「尚未實作」註記過時：data.js 的 CARDPROCNOTE 在載入當下判斷「卡片身上有沒有觸發欄位」，
   但 v2 的觸發效果（autoSpell／ailment／autobonus…）是之後 item_effects.js 才補上的，
   於是有效的卡被標成「尚未實作」（使用者 2026-11-14 要求一併檢查）。
   這裡在全部資料就緒後重判：卡片有觸發欄位、異常抵抗、或已實作的機率鍵，就把註記拿掉。 */
(function () {
  if (typeof CARDS === 'undefined') return;
  const NOTE = /\s*（⚠ 本服實作：這張卡目前只有上面列出的固定加成有效，敘述中「一定機率觸發」的那一段\*\*尚未實作\*\*。）/;
  const WHOLE = /\s*[（(]效果未實裝[）)]/;
  const LIVE = /^(ailResist_|lifeSteal|spSteal|magicReflect|meltdown|reflectPct|boxDropPct)/;
  const live = c => (c.autoSpell && c.autoSpell.length) || (c.ailment && c.ailment.length) || (c.killDrop && c.killDrop.length)
    || (c.autobonus && c.autobonus.length) || (c.grantSkill && c.grantSkill.length)
    || Object.keys(c.bonus || {}).some(k => LIVE.test(k));
  let n = 0;
  for (const id in CARDS) {
    const c = CARDS[id];
    if (!live(c)) continue;
    [c, typeof ITEMS !== 'undefined' ? ITEMS[id] : null].forEach(o => {
      if (!o || !o.desc) return;
      const d = o.desc.replace(NOTE, '').replace(WHOLE, '');
      if (d !== o.desc) { o.desc = d; if (o === c) n++; }
    });
  }
  console.log('[data] LATE-CARDNOTE 拿掉過時的「尚未實作」註記 ' + n + ' 張');
})();

/* 洞數統一寫在名稱裡（使用者 2026-12-05）：大部分有洞的裝備名稱本來就是「短劍 [3]」，
   少數沒寫的在這裡補上，介面就不用另外畫黃色的洞數。 */
(function () {
  if (typeof ITEMS === 'undefined') return;
  let n = 0;
  for (const id in ITEMS) {
    const d = ITEMS[id];
    if (d && d.slots > 0 && typeof d.name === 'string' && !/\[\d+\]\s*$/.test(d.name)) { d.name += ` [${d.slots}]`; n++; }
  }
  console.log('[data] SLOTNAME 名稱補上洞數 ' + n + ' 件');
})();

/* 說明寫「有機率／一定機率」卻沒寫幾 %（使用者 2026-12-07）：把程式實際用的機率接在說明後面。
   來源是引擎真正讀的欄位（autoSpell／ailment／autoBonus／onAttackBuff／killDrop 與機率類加成鍵），
   同一招依精煉分段的合成一個範圍。只補「機率」那一句裡完全沒有數字的。
   gmt_cards.js 比這支晚載入，ui.js 載入時會再呼叫一次（補過的會跳過）。 */
/* ---- 會變身的裝備（使用者 2026-12-07）----
   照 rAthena item_db／item_combos 的 autobonus（active_transform）補上：機率千分比 ÷10＝%，持續照官方。
   transform＝變成的怪（ui.js updateTransformSprite 換外觀）；chancePerRefine／bonusPerRefine 見 engine autoBonusAtRefine。
   沒做的部分：扣 SP／HP、移動速度（本作沒有）、觸發時附帶的自動施法（驚駭森靈皇后的地震、狸貓樹葉的箭矢系魔法）。
   服飾（聖誕玩偶髮箍、南瓜先生）在本作沒有效果，不補；烙印那迦鱗片鎧甲要求 Lv210，裝不上，不補。 */
{
  const A = (on, chance, durMs, bonus, transform, extra) => Object.assign({ on, chance, durMs, bonus: bonus || {}, transform }, extra || {});
  const EQUIP_TRANSFORM_FX = {
    // 白素貞：魔法攻擊／被魔法打時 1.5%、MATK+30×精煉、固定詠唱 −0.08 秒×精煉（精煉 0 算 1）
    zaha_doll_hat: [A('magic', 1.5, 3000, {}, 'bacsojin', { bonusPerRefine: { matk: 30, castFixedMs: -80 }, minRefine1: true }),
      A('hit', 1.5, 3000, {}, 'bacsojin', { bonusPerRefine: { matk: 30, castFixedMs: -80 }, minRefine1: true })],
    // 虎王：物理攻擊 0.3%×精煉、被打 0.1%×精煉，ATK+25×精煉，3 秒（精煉 0 不會觸發，照官方）
    king_tiger_doll_hat: [A('attack', 0, 3000, {}, 'eddga', { chancePerRefine: 0.3, bonusPerRefine: { atk: 25 } }),
      A('hit', 0, 3000, {}, 'eddga', { chancePerRefine: 0.1, bonusPerRefine: { atk: 25 } })],
    w_king_tiger_doll_hat: [A('attack', 0, 3000, {}, 'eddga', { chancePerRefine: 0.3, bonusPerRefine: { atk: 25 }, minRefine1: true }),
      A('hit', 0, 3000, {}, 'eddga', { chancePerRefine: 0.1, bonusPerRefine: { atk: 25 }, minRefine1: true })],
    k_king_tiger_doll_hat: [A('attack', 0, 3000, {}, 'eddga', { chancePerRefine: 0.3, bonusPerRefine: { atk: 25 } }),
      A('hit', 0, 3000, {}, 'eddga', { chancePerRefine: 0.3, bonusPerRefine: { atk: 25 } })],
    face_worm_leg: [A('attack', 3, 5000, {}, 'faceworm')],
    face_worm_queen_leg: [A('attack', 0.8, 5000, {}, 'faceworm_queen')],
    // 天使波利：0.3%＋0.1%×精煉，物理 ASPD+2／魔法變動詠唱 −50%
    angeling_woolly_hat: [A('attack', 0.3, 5000, { aspdFlat: 2 }, 'angeling', { chancePerRefine: 0.1 }),
      A('magic', 0.3, 5000, { castVarPct: -50 }, 'angeling', { chancePerRefine: 0.1 })],
    // 鷹之雷射：rAthena 還是 TODO，照台服說明 0.3%、5 秒變身為闇●神射手
    laser_of_eagle: [A('attack', 0.3, 5000, {}, 'b_shecil')],
    poringtownonion: [A('attack', 5, 5000, {}, 'smokie')],
    poringtowncarrot: [A('attack', 5, 5000, {}, 'lunatic')],
    smoky_transformhat: [A('attack', 0.1, 5000, {}, 'smokie')],
    // 組合（掛在頭上那件，機率看頭上精煉）
    black_shiba_inu_hat: [A('attack', 0.3, 5000, { atk: 30 }, 'atroce', { chancePerRefine: 0.3, when: { withItems: ['fidelity_necklace'] } }),
      A('hit', 0.3, 5000, { atk: 30 }, 'atroce', { chancePerRefine: 0.3, when: { withItems: ['fidelity_necklace'] } })],
    piamette_hood: [A('attack', 0.1, 3000, {}, 'piamette', { chancePerRefine: 0.1, when: { withAnyItem: ['mad_bunny_k', 'mad_bunny_k_'] } }),
      A('magic', 0.1, 3000, {}, 'piamette', { chancePerRefine: 0.1, when: { withAnyItem: ['mad_bunny_k', 'mad_bunny_k_'] } })],
    ribbon_piamat_k: [A('hit', 0.1, 3000, {}, 'piamette', { when: { withAnyItem: ['mad_bunny_k', 'mad_bunny_k_'] } })],
  };
  let n = 0;
  for (const [id, list] of Object.entries(EQUIP_TRANSFORM_FX)) {
    const it = ITEMS[id];
    if (!it) continue;
    it.autoBonus = (it.autoBonus || []).concat(list);
    n++;
  }
  // 已有觸發加成、只差變身的
  ((ITEMS.spirit_of_chung_e_ || {}).autoBonus || []).forEach(e => { e.transform = 'chung_e'; });
  // 卡片組合：闇●十字斬首者 艾勒梅斯卡片＋真●十字斬首者卡片 → 3% 6 秒 ATK+100，變身闇●十字斬首者
  if (typeof CARDS !== 'undefined' && CARDS.real_eremes_card) {
    CARDS.real_eremes_card.autoBonus = (CARDS.real_eremes_card.autoBonus || [])
      .concat([A('attack', 3, 6000, { atk: 100 }, 'v_b_eremes', { when: { withCards: ['guillotine_cross_card'] } })]);
    n++;
  }
  // 天使波利毛帽：台服道具表沒有這件，早期轉資料當成素材；照 rAthena 改回頭飾（DEF 8、重 35、1 洞、全素質+1、ATK/MATK 2+精煉×2）
  const aw = ITEMS.angeling_woolly_hat;
  if (aw && aw.type === 'material') {
    Object.assign(aw, { type: 'armor', armorType: 'headgear', icon: '👑', def: 8, weight: 35, slots: 1, reqLevel: 1,
      bonus: { allStat: 1, atk: 2, matk: 2 }, perRefine: { atk: 2, matk: 2 } });
  }
  console.log('[data] TRANSFORM-GEAR 變身裝備補上 ' + n + ' 件');
}

function applyProbNotes() {
  if (typeof CARDS === 'undefined' || typeof ITEMS === 'undefined') return;
  const clean = d => d.replace(/（⚠[^）]*）/g, '').replace(/\*\*[^*]*\*\*/g, '');
  // 「機率」前後 8 個字內沒有百分比數字才算沒寫（避免把「傷害 +50%」當成機率）
  const vague = d => { const t = clean(d); const re = /機率|比率|機會/g; let m, k = 0;
    while ((m = re.exec(t))) { const near = t.slice(Math.max(0, m.index - 8), m.index + 10); if (!/\d\s*[%％]|\d+\s*\/\s*\d+/.test(near)) k++; }
    return k; };
  const AIL = { poison: '中毒', stun: '昏迷', freeze: '冰凍', stone: '石化', sleep: '睡眠', silence: '沉默', blind: '黑暗',
    curse: '詛咒', confusion: '混亂', bleeding: '出血', burning: '著火', coma: '瀕死', fear: '恐懼', deepsleep: '深度睡眠', crystal: '結晶化' };
  const ON = { attack: '物理攻擊時', hit: '受擊時', magic: '魔法攻擊時', skill: '施放技能時', chain: '連招後' };
  const skN = id => (SKILLS[id] && SKILLS[id].name ? SKILLS[id].name.split(' ')[0] : id);
  const span = xs => { const lo = Math.min(...xs), hi = Math.max(...xs); return lo === hi ? lo + '%' : `${lo}%~${hi}%`; };
  const KEYS = {
    magicReflectChance: '反射魔法', meltdownAtkChance: '攻擊時降低對方攻擊力', meltdownDefChance: '攻擊時降低對方防禦力',
    lifeStealChance: '吸血', spStealChance: '吸 SP', comaNormalPct: '普攻使一般魔物瀕死',
  };
  function notes(o) {
    const groups = new Map();
    const put = (key, text, chance) => { if (!groups.has(key)) groups.set(key, { text, xs: [] }); groups.get(key).xs.push(chance); };
    (o.autoSpell || []).forEach(e => {
      const w = e.when && e.when.withAnyItem;   // 套裝才有的那幾條要寫出搭檔
      const pair = w ? `搭配${[...new Set(w.map(i => (ITEMS[i] || {}).name || i))].join('／')}，` : '';
      put('as|' + e.on + e.skill + pair, `${pair}${ON[e.on] || '攻擊時'}自動念咒 ${skN(e.skill)}`, e.chance);
    });
    (o.ailment || []).forEach(e => put('ai|' + e.on + e.type, `${ON[e.on] || '攻擊時'}${String(e.type).split('+').map(t => AIL[t] || t).join('／')}`, e.chance));
    (o.autoBonus || []).forEach(e => put('ab|' + e.on + (e.skill || ''), `${e.on === 'skill' ? `施放${skN(e.skill)}時` : (ON[e.on] || '攻擊時')}觸發 ${e.durMs / 1000} 秒加成`, e.chance));
    (o.onAttackBuff || []).forEach(e => put('ob|' + e.on, `${ON[e.on] || '攻擊時'}觸發 ${e.durSec} 秒加成`, e.chance));
    (o.killDrop || []).forEach(e => put('kd', '擊殺時額外掉落', e.chance));
    const bon = [o.bonus || {}].concat((o.condBonus || []).map(c => c.bonus || {}));
    bon.forEach(b => { for (const [k, v] of Object.entries(b)) {
      if (KEYS[k]) put('k|' + k, KEYS[k], v);
      else if (k.startsWith('comaRace_')) put('k|' + k, '普攻使該種族一般魔物瀕死', v);
    } });
    return [...groups.values()].map(g => `${g.text} ${span(g.xs)}`);
  }
  let n = 0;
  const seen = new Set();
  [CARDS, ITEMS].forEach(T => { for (const id in T) {
    const src = CARDS[id] || ITEMS[id];
    const o = T[id];
    if (!o || typeof o.desc !== 'string' || !vague(o.desc) || /【實際機率】/.test(o.desc)) continue;
    if (T === ITEMS && !CARDS[id] && o.type !== 'weapon' && o.type !== 'armor') continue;
    const list = notes(src);
    if (!list.length) continue;
    o.desc += ` 【實際機率】${list.join('；')}`;
    if (!seen.has(id)) { seen.add(id); n++; }
  } });
  if (n) console.log('[data] PROBNOTE 說明補上實際機率 ' + n + ' 件');
}
applyProbNotes();

