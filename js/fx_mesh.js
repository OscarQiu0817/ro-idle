/* 程式畫的技能特效（T24，使用者 2026-12-05）：roBrowser 的 CYLINDER（圓柱／圓錐／光環）與 PRIM（官方圖元：環、球、方塊）
   不是動畫檔，是照參數即時算頂點畫的。照 roBrowser 的 Cylinder.js 與 EffectPrimSim.js（grf_ex/robrowser_db/Effects/）
   算出 3D 頂點，再投影到本作的斜俯視畫面，交給 StrPlayer.playMesh 用 WebGL 畫。
     投影：1 格 = CELL px；地面南北方向 ×SQ（越北越上面）、高度 ×UP。原點＝目標腳下。
     圓柱：animation 1 長高、2 頂端張開、3 縮小再收、4 從中心張開、5 長高再縮；fade 前後各 1/4 淡入淡出；
           rotate 每毫秒轉 1/4 度；blendMode 2＝加亮；rotateWithCamera 且 angleX ±90（官方是正對鏡頭的光環）畫成正對畫面的圓。
     PRIM：官方時鐘 60 tick／秒、5 單位＝1 格；環平躺在地上往外擴、球繞垂直軸轉（地面下那一半不畫）。
   計畫由 scripts/gen_skill_fx_plan.js 產生（L.play 'cyl' 帶 L.cyl、'prim' 帶 L.prim），貼圖在 images/effects/tex/。 */
const FxMesh = (() => {
  const CELL = 22, SQ = 0.5, UP = 0.87;
  const PRIM_TICK = 1000 / 60, UNITS = 5;
  const num = (v, d) => (typeof v === 'number' && !isNaN(v) ? v : d);
  let buf = new Float32Array(4096);
  const ensure = n => { if (buf.length < n * 4) buf = new Float32Array(n * 8); return buf; };

  // 3×3 旋轉矩陣（作用在直行向量上；gl-matrix 的 rotateX(m, m, a) ＝ m × Rx）
  const mul = (a, b) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
  const rx = d => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return [1, 0, 0, 0, c, -s, 0, s, c]; };
  const ry = d => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
  const rz = d => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return [c, -s, 0, s, c, 0, 0, 0, 1]; };

  /* ---------------- 圓柱 ---------------- */
  function cylinderSizes(p, t, dur) {
    let h = num(p.height, 1), top = num(p.topSize, 1), bot = num(p.bottomSize, 1);
    const k = Math.min(1, t / Math.min(dur, 1000));   // 超過 1 秒的只在第 1 秒長出來
    switch (p.animation) {
      case 1: h *= k; break;
      case 2: top *= k; break;
      case 3: bot *= 1 - t / dur; top *= 1 - t / dur; h *= t < dur / 2 ? t / (dur / 2) : (dur - t) / (dur / 2); break;
      case 4: bot *= t / dur; top *= t / dur; break;
      case 5: h *= t < dur / 2 ? t * 2 / dur : (dur - t) / (dur / 2); break;
      default: break;
    }
    return { h, top: Math.max(0, top), bot: Math.max(0, bot) };
  }
  function playCylinder(tex, L, gx, gy) {
    const p = L.cyl || {}, dur = Math.max(50, L.duration || 1000);
    const total = num(p.totalCircleSides, 20), sides = num(p.circleSides, total);
    const amax = p.alphaMax > 0 ? p.alphaMax : 1;
    const r = num(p.red, 1), g = num(p.green, 1), b = num(p.blue, 1), add = p.blendMode === 2 ? 1 : 0;
    const facing = p.rotateWithCamera && Math.abs(num(p.angleX, 0)) === 90;
    const ox = num(p.posX, 0), oy = num(p.posY, 0), oz = num(p.posZ, 0);
    StrPlayer.playMesh(tex, { dur, draw(t, emit) {
      const { h, top, bot } = cylinderSizes(p, t, dur);
      let a = amax;
      if (p.fade) { if (t < dur / 4) a = t * amax / (dur / 4); else if (t > dur * 3 / 4) a = (dur - t) * amax / (dur / 4); }
      let M = null;
      if (!facing) {
        M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        if (p.rotate) M = mul(M, ry(t / 4));
        if (p.angleX) M = mul(M, rx(p.angleX));
        if (p.angleY) M = mul(M, ry(p.angleY));
        if (p.angleZ) M = mul(M, rz(p.angleZ));
      }
      const spin = facing && p.rotate ? t / 4 * Math.PI / 180 : 0;
      // 第 i 個點：底（top=0）或頂（top=1）→ 畫面座標
      const pt = (i, isTop) => {
        const ang = i / total * Math.PI * 2 + spin, s = isTop ? top : bot;
        const lx = Math.sin(ang) * s, ly = Math.cos(ang) * s;
        if (facing) return [gx + (lx + ox) * CELL, gy - (oz * UP + oy * SQ) * CELL + ly * CELL];
        // GL 空間 (x, 下, 北) 的向量 v＝(lx, -高, ly)；著色器是 v × M ＝ Mᵀv
        const v0 = lx, v1 = isTop ? -h : 0, v2 = ly;
        const X = v0 * M[0] + v1 * M[3] + v2 * M[6] + ox;
        const Z = -(v0 * M[1] + v1 * M[4] + v2 * M[7]) + oz;
        const Y = v0 * M[2] + v1 * M[5] + v2 * M[8] + oy;
        return [gx + X * CELL, gy - Y * CELL * SQ - Z * CELL * UP];
      };
      const out = ensure(sides * 6);
      let n = 0;
      const put = (q, u, v) => { out[n * 4] = q[0]; out[n * 4 + 1] = q[1]; out[n * 4 + 2] = u; out[n * 4 + 3] = v; n++; };
      for (let i = 0; i < sides; i++) {
        const b0 = pt(i, false), t0 = pt(i, true), b1 = pt(i + 1, false), t1 = pt(i + 1, true);
        const u0 = i / sides, u1 = (i + 1) / sides;
        put(b0, u0, 1); put(t0, u0, 0); put(b1, u1, 1);
        put(t0, u0, 0); put(b1, u1, 1); put(t1, u1, 0);
      }
      emit(out, n, r, g, b, a, add);
    } });
  }

  /* ---------------- PRIM（EffectPrimSim.js） ---------------- */
  function primState(e) {
    return { frame: 0, frames: num(e.frames, 100), radius: num(e.radius, 0), radiusSpeed: num(e.radiusSpeed, 0), radiusAccel: num(e.radiusAccel, 0),
      yaw: num(e.yaw, 0), spin: num(e.spin, 0), alpha: num(e.alpha, 254), alphaSpeed: num(e.alphaSpeed, 0), alphaMax: num(e.alphaMax, 254),
      fadeOutFrame: num(e.fadeOutFrame, -1), size: num(e.size, 0), sizeSpeed: num(e.sizeSpeed, 0), sizeAccel: num(e.sizeAccel, 0),
      sizeChangeFrame: num(e.sizeChangeFrame, -1), sizeChangeSpeed: num(e.sizeChangeSpeed, 0), sizeChangeAccel: num(e.sizeChangeAccel, 0) };
  }
  function primStep(s) {
    if (s.frame === s.fadeOutFrame && s.frames > s.frame) s.alphaSpeed = -s.alpha / (s.frames - s.frame);
    s.alpha = Math.min(s.alphaMax, Math.max(0, s.alpha + s.alphaSpeed));
    s.radiusSpeed += s.radiusAccel; s.radius += s.radiusSpeed;
    s.yaw += s.spin;
    if (s.frame === s.sizeChangeFrame) { s.sizeSpeed = s.sizeChangeSpeed; s.sizeAccel = s.sizeChangeAccel; }
    s.sizeSpeed += s.sizeAccel; s.size += s.sizeSpeed;
    s.frame++;
  }
  function playPrim(tex, L, gx, gy) {
    const e = L.prim || {}, s = primState(e);
    const c = e.color || [255, 255, 255];
    const seg = num(e.segments, 10), bands = num(e.bands, 5);
    // 官方單位（地圖 x, 地圖 y, 高）→ 畫面
    const P = (x, y, up) => [gx + x / UNITS * CELL, gy - y / UNITS * CELL * SQ - up / UNITS * CELL * UP];
    StrPlayer.playMesh(tex, { dur: s.frames * PRIM_TICK, draw(t, emit) {
      const target = Math.min(s.frames, Math.floor(t / PRIM_TICK));
      while (s.frame < target) primStep(s);
      const a = s.alpha / 255;
      if (a <= 0) return;
      const yaw = s.yaw * Math.PI / 180;
      let n = 0, out;
      const put = (q, u, v) => { out[n * 4] = q[0]; out[n * 4 + 1] = q[1]; out[n * 4 + 2] = u; out[n * 4 + 3] = v; n++; };
      if (e.prim === 'sphere') {
        out = ensure(seg * bands * 6);
        const pt = (lon, lat) => {
          const ang = yaw + lon / seg * Math.PI * 2, bb = (lat / bands - 0.5) * Math.PI, flat = Math.cos(bb) * s.radius;
          const up = Math.sin(bb) * s.radius;
          return { q: P(Math.cos(ang) * flat, Math.sin(ang) * flat, up), up, u: lon / seg, v: lat / bands };
        };
        for (let j = 0; j < bands; j++) for (let i = 0; i < seg; i++) {
          const p00 = pt(i, j), p10 = pt(i + 1, j), p01 = pt(i, j + 1), p11 = pt(i + 1, j + 1);
          if (Math.max(p00.up, p10.up, p01.up, p11.up) <= 0) continue;   // 地面下那一半看不到
          [p00, p10, p01, p10, p11, p01].forEach(o => put(o.q, o.u, o.v));
        }
      } else if (e.prim === 'quad') {
        out = ensure(6);
        const z = s.size, up = num(e.height, 0);
        put(P(z, z, up), 0, 0); put(P(z, -z, up), 1, 0); put(P(-z, z, up), 0, 1);
        put(P(z, -z, up), 1, 0); put(P(-z, -z, up), 1, 1); put(P(-z, z, up), 0, 1);
      } else {
        out = ensure(seg * 6);
        const step = Math.PI * 2 / seg, uStep = num(e.uStep, 0.25);
        const outer = s.radius, inner = outer - Math.min(num(e.width, 0), outer);
        let u = 0;
        for (let i = 0; i < seg; i++) {
          const a0 = yaw + i * step, a1 = a0 + step, u1 = u + uStep;
          const o0 = P(Math.cos(a0) * outer, Math.sin(a0) * outer, 0), o1 = P(Math.cos(a1) * outer, Math.sin(a1) * outer, 0);
          const i0 = P(Math.cos(a0) * inner, Math.sin(a0) * inner, 0), i1 = P(Math.cos(a1) * inner, Math.sin(a1) * inner, 0);
          put(o0, u, 0); put(o1, u1, 0); put(i0, u, 1);
          put(o1, u1, 0); put(i1, u1, 1); put(i0, u, 1);
          u = u1 >= 1 ? 0 : u1;
        }
      }
      emit(out, n, c[0] / 255, c[1] / 255, c[2] / 255, a, 0);
    } });
  }

  // L：SKILL_FX_PLAN 的一層（play 'cyl'／'prim'）；gx, gy＝目標腳下的畫面座標
  function play(L, gx, gy) {
    if (typeof StrPlayer === 'undefined' || !StrPlayer.supported) return;
    const m = typeof SKILL_FX_ANIM !== 'undefined' && SKILL_FX_ANIM[L.fx[0]];
    if (!m || !m.gl) return;
    if (L.play === 'cyl') playCylinder(m.gl, L, gx, gy);
    else if (L.play === 'prim') playPrim(m.gl, L, gx, gy);
  }
  return { play, CELL };
})();
