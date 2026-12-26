/* 遠征音效：沿用主遊戲的官方音效檔；同一種聲音有最短間隔，怪多的時候不會吵成一片。 */
(function (G) {
'use strict';
const KEY = 'ro_exped_sound', W = '../../WAV/', enc = encodeURIComponent;
let vol = 0.45; try { const v = localStorage.getItem(KEY); if (v != null) vol = Number(v); } catch (e) { /* 存不了就用預設 */ }
const pools = {}, last = {}; let ctx = null, unlocked = false;
addEventListener('pointerdown', () => { unlocked = true; }, { once: true }); addEventListener('keydown', () => { unlocked = true; }, { once: true });
function play(url, gap, k) {
  if (!vol || !unlocked) return; const now = performance.now(); if (now - (last[url] || -1e9) < (gap || 60)) return; last[url] = now;
  const p = pools[url] || (pools[url] = { a: [new Audio(url), new Audio(url), new Audio(url)], i: 0 }), a = p.a[p.i = (p.i + 1) % 3];
  a.volume = Math.min(1, vol * (k == null ? 1 : k)); try { a.currentTime = 0; } catch (e) { /* 還沒載完 */ } a.play().catch(() => {});
}
/* 撿經驗：連續撿音調越來越高（沒有現成的檔，直接合成） */
let step = 0, stepT = 0, blipT = 0;
function blip() {
  if (!vol || !unlocked) return; const now = performance.now(); if (now - blipT < 45) return; step = now - stepT < 700 ? Math.min(16, step + 1) : 0; stepT = blipT = now;
  try { ctx = ctx || new (G.AudioContext || G.webkitAudioContext)(); const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = 'triangle'; o.frequency.setValueAtTime(620 * Math.pow(2, step / 14), t); g.gain.setValueAtTime(.09 * vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + .11); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .12); } catch (e) { /* 不支援就沒聲音 */ }
}
const SWING = { melee: '_attack_sword', bow: '_attack_bow', magic: '_attack_rod' }, HIT = { melee: '_hit_sword', bow: '_hit_arrow', magic: '_hit_rod' };
let kind = 'melee';
function skill(id) { const plan = (typeof SKILL_FX_PLAN !== 'undefined' && SKILL_FX_PLAN[id]) || []; for (const L of plan) if (L.wav && L.wav.length) { const w = L.wav[Math.floor(Math.random() * L.wav.length)]; setTimeout(() => play(W + 'skill/' + w.split('/').map(enc).join('/') + '.ogg', 220, .8), (L.delay || 0) + (L.wavDelay || 0)); return; } }
const ON = {
  swing: x => { kind = x; play(W + enc('物理攻擊揮空') + '/' + SWING[x] + '.wav', 150, .5); },
  hit: () => play(W + enc('物理攻擊命中') + '/' + HIT[kind] + '.wav', 110, .5),
  crit: () => play(W + enc('爆擊') + '/Critical.ogg', 260, .6),
  skill, exp: blip, gold: () => play('art/sfx/coin.wav', 90, .45), stat: blip,
  hurt: () => play(W + 'skill/_enemy_hit_normal1.ogg', 260, .7), potion: () => play(W + 'skill/_heal_effect.ogg', 200, .8),
  level: () => play(W + 'event/levelup.ogg', 500, .8), job: () => play(W + 'event/refine_success.ogg', 500, 1), revive: () => play(W + 'event/refine_success.ogg', 500, 1),
  chest: () => play(W + 'event/refine_success.ogg', 400, .7), magnet: () => play('art/sfx/coin.wav', 0, 1), boss: () => play(W + 'skill/dragon_h.ogg', 500, 1),
  bossdie: () => play(W + 'event/mvp_victory.ogg', 500, .9), win: () => play(W + 'event/mvp_victory.ogg', 500, 1),
};
G.ExpSfx = { on(list) { for (const [k, x] of list) if (ON[k]) ON[k](x); list.length = 0; }, get vol() { return vol; }, cycle() { vol = vol > .6 ? 0 : vol > .3 ? .8 : vol > 0 ? .45 : .2; try { localStorage.setItem(KEY, vol); } catch (e) { /* 存不了就只有這次 */ } return vol; } };
})(window);
