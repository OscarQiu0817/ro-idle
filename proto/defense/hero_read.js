/* 在看不見的框架裡執行：借主遊戲的程式讀每個角色的數值、外觀、技能，交給外層的保衛戰。
   存檔已由 guard.js 換成記憶體複本，這裡不會寫到任何東西。 */
(function () {
  const out = [], TYPES = /^(damage|magic|field_aoe|field_phys)/;
  const rootOf = id => { let j = JOB_TREE[id], k = 0; while (j && j.parent && j.parent !== 'novice' && k++ < 9) j = JOB_TREE[j.parent]; return j ? j.id : 'novice'; };
  // 動作圖：把紙娃娃的各圖層烤成一張，格式跟 data.js 的動作圖一樣，一律朝右
  async function bake(st) {
    const parts = paperdollLookParts(st); if (!parts) return null;
    const side = a => paperdollFrameCount(parts[0], a) ? a : null, b = paperdollBounds(parts);
    const pick = { idle_s: side('ready_s') || side('idle_s') || 'idle', walk_s: side('walk_s') || side('walk') || 'idle', attack_s: allyAttackAct(parts), cast_s: side('cast') || 'idle', die_s: side('die') || 'idle' };
    const acts = {}, frames = []; for (const k in pick) { const n = paperdollFrameCount(parts[0], pick[k]) || 1; acts[k] = [frames.length, n, (PAPERDOLL.delay && PAPERDOLL.delay[pick[k]]) || 100]; for (let i = 0; i < n; i++) frames.push([pick[k], i]); }
    const w = b.width, h = b.height, half = Math.max(-b.minX, w + b.minX), cw = half * 2, cols = 8, cv = document.createElement('canvas'); cv.width = cw * cols; cv.height = h * Math.ceil(frames.length / cols);
    const one = document.createElement('canvas'); one.width = cw; one.height = h; const c = one.getContext('2d'), o = cv.getContext('2d');
    for (let i = 0; i < frames.length; i++) {
      const [a, n] = frames[i]; let ok = false;
      for (let k = 0; k < 80 && !ok; k++) { c.clearRect(0, 0, cw, h); const r = drawPaperdollFrame(c, parts, a, n, half, -b.minY); ok = !r || r.ready; if (!ok) await new Promise(f => setTimeout(f, 60)); }
      const flip = facingFlip(a, true); o.save(); o.translate((i % cols) * cw + (flip ? cw : 0), Math.floor(i / cols) * h); if (flip) o.scale(-1, 1); o.drawImage(one, 0, 0); o.restore();
    }
    return { canvas: cv, c: [cw, h], a: [half, Math.round(b.feet)], f: [cw, b.idleH], n: cols, acts };
  }
  async function read(raw, key, sample) {
    const o = JSON.parse(raw); if (!o || !JOB_TREE[o.jobId]) return;
    o.lastActiveAt = o.lastExpAt = Date.now(); if (o.dojo) o.dojo = null;
    localStorage.setItem(getSlotKey(99), JSON.stringify(o)); currentSlot = 99;
    if (!loadGame()) return;
    const st = state, r = rootOf(st.jobId), ids = [], roots = Defense.ROOT;
    for (const x of ((st.autoSkillConfig || {}).slots || [])) if (x && x.skillId && SKILLS[x.skillId] && TYPES.test(SKILLS[x.skillId].type || '') && !ids.includes(x.skillId)) ids.push(x.skillId);
    if (!ids.length && Defense.JOB[st.jobId]) ids.push(Defense.JOB[st.jobId]);
    const magic = (st.matk || 0) > (st.atk || 0);
    const skills = ids.slice(0, 3).map(id => { const S = SKILLS[id], t = S.type || ''; const mag = /magic/.test(t) ? 1 : 0; const base = Defense.SK[id] && Defense.SK[id].s !== 'heal' ? Defense.SK[id] : /aoe|multi$/.test(t) ? { s: 'aoe', m: 3.6, cd: 6, r: 1.4 } : { s: 'one', m: 7, cd: 5 }; return { ...base, id, mag, name: (S.name || id).replace(/\s+[A-Za-z][\w' .:-]*$/, '') }; });
    out.push({ key, sample, name: st.name || '無名', lv: st.baseLevel || 1, job: st.jobId, jobName: JOB_TREE[st.jobId].name, root: roots[r] ? r : 'any', magic, skills, atk: Math.round(Math.max(st.atk || 0, st.matk || 0)), hpReal: st.maxHp, ...Defense.heroPower({ atk: st.atk, matk: st.matk, interval: st.attackInterval, maxHp: st.maxHp, lv: st.baseLevel }), sprite: await bake(st) });
  }
  window.addEventListener('load', () => setTimeout(async () => {
    try {
      const mine = []; for (let i = 0; i < MAX_SLOTS; i++) { const raw = localStorage.getItem(getSlotKey(i)), s = raw && readSlotSummary(i); if (s && !s.broken && !s.deleteAt) mine.push([raw, 's' + i]); }
      for (const [raw, k] of mine) { try { await read(raw, k, false); } catch (e) { console.warn('讀不到角色', k, e); } }
      for (const s of HERO_SAMPLES) { try { await read(s.save, s.id, true); } catch (e) { console.warn('讀不到試用角色', s.id, e); } }
    } finally { window.parent.postMessage({ defenseHeroes: 1 }, location.origin); window.HEROES = out; }
  }, 0));
})();
