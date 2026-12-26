/* 遠征的技能特效：沿用主遊戲的官方特效表（js/skill_fx_data.js 的 SKILL_FX_PLAN／SKILL_FX_ANIM）
   與即時特效播放器（js/str_player.js）。主遊戲是畫面座標的 DOM，這裡改成世界座標畫在遠征畫布上：
   - 動畫圖、光點：自己畫在 ctx（跟著鏡頭）
   - 官方 .str：交給 StrPlayer（它自己一張畫布），每幀把世界座標換成畫面座標更新位置
   core 發出 fx 事件：kind 'skill'（施放，整組特效）、'skillhit'（連打／轟炸的每一下，只播打中的火花）。 */
(function (G) {
  'use strict';
  const A = typeof SKILL_FX_ANIM !== 'undefined' ? SKILL_FX_ANIM : {};
  const P = typeof SKILL_FX_PLAN !== 'undefined' ? SKILL_FX_PLAN : {};
  const HAS_STR = typeof StrPlayer !== 'undefined';
  if (HAS_STR) StrPlayer.base = '../../';
  const CELL = 22;                // 官方 1 格約幾像素（照主遊戲）
  const MAX_SPR = 70, MAX_STR = 24, STR_MAX_MS = 1600;
  const spr = [], strs = [];
  const sheets = {};
  function sheet(name) {
    if (!sheets[name]) { const i = new Image(); i.src = `../../images/effects/skill/${name}.webp`; sheets[name] = i; }
    return sheets[name];
  }
  const pick = a => a[Math.floor(Math.random() * a.length)];

  function playStr(m, x, y, delay) {
    if (!HAS_STR || strs.length >= MAX_STR) return;
    const it = { x, y, h: null, wait: delay || 0, m };
    strs.push(it);
  }
  function addSprite(name, x, y, delay, L, anim) {
    const m = A[name];
    if (!m || spr.length >= MAX_SPR) return;
    if (m.str) { playStr(m, x, y, delay); return; }
    sheet(name);
    const dur = anim ? m.n * m.ms : Math.max(100, (L && L.duration) || 500);
    spr.push({ name, m, x: x + (L ? (Math.random() * 2 - 1) * (L.rx || 0) * CELL : 0), y: y + (L ? (Math.random() * 2 - 1) * (L.ry || 0) * CELL * 0.5 : 0), t: -(delay || 0), dur, L, anim });
  }

  /* 播一招：ev＝{ x, y 目標腳下, cx, cy 施法者腳下 }；hitOnly＝只播打中的火花（連打的每一下） */
  function play(id, ev, hitOnly) {
    const plan = P[id];
    if (!plan) return false;
    for (const L of plan) {
      if (L.play === 'sound' || L.play === 'cyl' || L.play === 'prim') continue;
      const hit = L.key === 'hitEffectId';
      if (hitOnly && !hit) continue;
      const onCaster = L.at === 'caster';
      const bx = onCaster ? ev.cx : ev.x, by = onCaster ? ev.cy : ev.y;
      const y = L.at === 'ground' ? by : by - 30;
      if (L.play === 'anim') {
        const name = pick(L.fx);
        const m = A[name];
        if (!m) continue;
        if (m.str) playStr(m, bx, y, L.delay);
        else addSprite(name, bx, y, L.delay, null, true);
      } else {
        const n = Math.max(1, Math.min(hitOnly ? 2 : 4, L.dup || 1));
        for (let k = 0; k < n; k++) addSprite(L.fx[0], bx, y, (L.delay || 0) + k * (L.gap || 0), L, false);
      }
    }
    return true;
  }

  /* 每幀：dt 毫秒、ctx 已平移到世界座標；cam＝{x, y} 世界座標的畫面左上角（換算 StrPlayer 的畫面座標） */
  /* 指定名稱的官方特效（升級天使、轉職）；f＝跟著走的對象 */
  function str(name, x, y, sc, f) { if (HAS_STR) strs.push({ x, y, h: null, wait: 0, m: { str: name, sc }, f }); }
  function draw(ctx, dt, cam) {
    const z = cam.z || 1;
    for (let i = spr.length - 1; i >= 0; i--) {
      const s = spr[i];
      s.t += dt;
      if (s.t >= s.dur) { spr.splice(i, 1); continue; }
      if (s.t < 0) continue;
      const im = sheet(s.name);
      if (!im.complete || !im.naturalWidth) continue;
      const m = s.m, L = s.L, k = s.t / s.dur;
      const f = s.anim ? Math.min(m.n - 1, Math.floor(s.t / m.ms)) : (m.n > 1 ? Math.floor(s.t / m.ms) % m.n : 0);
      let a = 1, sc = 1, rise = 0;
      if (L) {
        a = Math.min(1, (L.alphaMax != null ? L.alphaMax : 1)) * 0.85;
        if (L.fadeIn && k < 0.25) a *= k / 0.25;
        if (L.fadeOut && k > 0.6) a *= (1 - k) / 0.4;
        sc = s.name.startsWith('tex_') ? Math.max(6, Math.min(140, L.size || 100)) * 0.3 / Math.max(m.w, m.h) : (L.size || 100) / 100;
        rise = (L.rise || 0) * CELL * 0.5 * k;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, a);
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(s.x, s.y - rise);
      ctx.scale(sc, sc);
      ctx.drawImage(im, (f % m.cols) * m.w, Math.floor(f / m.cols) * m.h, m.w, m.h, -m.ax, -m.ay, m.w, m.h);
      ctx.restore();
    }
    for (let i = strs.length - 1; i >= 0; i--) {
      const s = strs[i];
      if (!s.h) {
        s.wait -= dt;
        if (s.wait > 0) continue;
        s.done = false;
        s.h = StrPlayer.play(s.m.str, (s.x - cam.x) * z, (s.y - cam.y) * z, { scale: s.m.sc * z, maxMs: STR_MAX_MS, onDone: () => { s.done = true; } });
      }
      if (s.done) { strs.splice(i, 1); continue; }
      if (s.h.e) { if (s.f) { s.x = s.f.x; s.y = s.f.y; } s.h.e.x = (s.x - cam.x) * z; s.h.e.y = (s.y - cam.y) * z; }
    }
  }

  /* 環繞球：用火狩的官方動畫圖（光獵沒有自己的球，借火狩的圖加白光） */
  function drawOrb(ctx, o, t) {
    if (o.id !== 'mg_sight' && o.id !== 'al_ruwach') {   // 刀刃、推車類：畫旋轉的刃
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(t / 60);
      ctx.fillStyle = '#e8f4ff'; ctx.fillRect(-13, -3, 26, 6); ctx.fillStyle = '#c9a24a'; ctx.fillRect(-3, -3, 6, 6);
      ctx.restore(); return;
    }
    const name = 'spr_sight', m = A[name];
    const im = m && sheet(name);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (im && im.complete && im.naturalWidth) {
      const f = Math.floor(t / m.ms) % m.n;
      if (o.id === 'al_ruwach') { ctx.filter = 'hue-rotate(180deg) saturate(0.3) brightness(1.6)'; }
      ctx.drawImage(im, (f % m.cols) * m.w, Math.floor(f / m.cols) * m.h, m.w, m.h, o.x - m.ax * 1.6, o.y - m.ay * 1.6, m.w * 1.6, m.h * 1.6);
    } else {
      ctx.fillStyle = o.id === 'al_ruwach' ? '#fff6c0' : '#ff8a3a';
      ctx.beginPath(); ctx.arc(o.x, o.y, 8, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function clear() { spr.length = 0; strs.length = 0; if (HAS_STR) StrPlayer.stopAll(); }
  G.ExpFx = { str, play, draw, drawOrb, clear, has: id => !!P[id] };
})(typeof window !== 'undefined' ? window : globalThis);
