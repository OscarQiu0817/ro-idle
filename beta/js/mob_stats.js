/* 把 MOB_STATS（rAthena mob_db 的 AGI／VIT／INT／LUK）掛到 MONSTERS 上（使用者 2026-12-12：怪物要有 VIT，
   VIT 100 就能免疫昏迷、中毒）。
     mobAgi／mobVit／mobLuk  照 mob_db；mobInt 原本就有的不覆寫
     defSoft                 原本沒有的照 rAthena Renewal 補：(等級 + VIT) / 2
   找不到 mob_db 對應（自製怪）：VIT 用原本的軟防倒推，其餘當 1（mob_db 的預設值）。 */
(function applyMobStats() {
  if (typeof MONSTERS === 'undefined' || typeof MOB_STATS === 'undefined') return;
  let filled = 0;
  for (const id in MONSTERS) {
    const m = MONSTERS[id];
    const s = MOB_STATS[m.imgId];
    const lv = m.level || 1;
    if (s) {
      m.mobAgi = s[0]; m.mobVit = s[1]; m.mobLuk = s[3];
      if (m.mobInt == null) m.mobInt = s[2];
    } else {
      m.mobAgi = m.mobAgi != null ? m.mobAgi : 1;
      m.mobVit = m.defSoft != null ? Math.max(1, 2 * m.defSoft - lv) : 1;
      m.mobLuk = m.mobLuk != null ? m.mobLuk : 1;
      if (m.mobInt == null) m.mobInt = 1;
    }
    if (m.defSoft == null) { m.defSoft = Math.floor((lv + m.mobVit) / 2); filled++; }
  }
  if (typeof console !== 'undefined' && filled) console.log(`[data] MOBSTATS 怪物素質掛上；補軟防 ${filled} 隻`);
})();
