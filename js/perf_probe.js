/* 效能記錄器：只有網址帶 ?perf=1 才由 index.html 載入，一般玩家不會執行。
   記錄每幀間隔、layoutBattlefield／mobAnimTick／gameTick 耗時、怪物數、特效數、地圖，
   支援時加上 Long Animation Frames 與 JS 記憶體。錄製中只寫進預先配置的陣列，
   不上傳、不寫入儲存空間；不記錄帳號、角色名稱或登入憑證。結束後匯出 JSON。

   一鍵測試（使用者 2026-12-22）：玩家自己帶隊到地圖、配好技能，按一下就自動錄 5 段各 60 秒
   （原版 → 關濾鏡 → 關特效 → 特效 DPR 1 → 原版回測），全部錄完才上傳到雲端（world-chat /perf/put，只收管理員與被邀請的玩家），
   成功後重新載入。測試期間全隊血量 100 萬，所以一開始就鎖住存檔：
   saveGame／cloudUpload 不做事、/save/put 擋下、localStorage 只寫進記憶體，重新載入就回到測試前的存檔；
   存檔時間也停在測試前，所以這段時間會照離線結算補算。
   網址再帶 invite=1＝玩家從作者來訊點進來：面板直接打開、不顯示手動錄製，結束後回到一般網址。 */
(() => {
  const MAX_FRAMES = 40000;    // 約 5 分鐘 120Hz
  const MAX_CALLS = 40000;
  const MAX_SECONDS = 1200;
  const MAX_LOAF = 4000;

  const rec = { on: false, t0: 0, t1: 0, name: '', durSec: 60, timer: 0, hiddenSec: 0, onEnd: null };
  const frames = new Float32Array(MAX_FRAMES); let nFrames = 0; let lastFrameAt = 0;
  const mkCalls = () => ({ ms: new Float32Array(MAX_CALLS), n: 0, total: 0 });
  const calls = { layoutBattlefield: mkCalls(), mobAnimTick: mkCalls(), gameTick: mkCalls() };
  // 每秒一筆：時間、怪物數、戰場元素數、WebGL 特效數、DOM 特效數、JS 記憶體（MB）、地圖序號
  const secT = new Float32Array(MAX_SECONDS), secMobs = new Uint16Array(MAX_SECONDS), secFx = new Uint16Array(MAX_SECONDS);
  const secNodes = new Uint16Array(MAX_SECONDS), secDomFx = new Uint16Array(MAX_SECONDS), secHeap = new Float32Array(MAX_SECONDS), secMap = new Int16Array(MAX_SECONDS); let nSec = 0;
  const mapIds = [];
  const loaf = { dur: new Float32Array(MAX_LOAF), block: new Float32Array(MAX_LOAF), forced: new Float32Array(MAX_LOAF), styleLayout: new Float32Array(MAX_LOAF), n: 0 };
  const sw = { noFilter: false, noFx: false, dpr: 0 };   // dpr 0＝原始
  const realDpr = window.devicePixelRatio || 1;

  /* ---- 測試鎖：血量 100 萬，什麼都不存 ---- */
  const TEST_HP = 1000000;
  const lock = { on: false };
  function pumpHp() {
    const s = typeof state !== 'undefined' ? state : null;
    if (!s) return;
    s.maxHp = Math.max(s.maxHp || 0, TEST_HP); s.hp = s.maxHp;
    for (const a of s.allies || []) {
      if (!a || a._downed) continue;
      a.maxHp = Math.max(a.maxHp || 0, TEST_HP); a.hp = a.maxHp;
    }
  }
  function lockSaves() {
    if (lock.on) return;
    lock.on = true;
    ['saveGame', 'saveGameThrottled', 'cloudUpload'].forEach(name => {
      if (typeof window[name] === 'function') window[name] = name === 'cloudUpload' ? async () => false : () => true;
    });
    // 寫入只留在記憶體：同一頁讀得到（分頁互斥、雲端設定照常運作），重新載入就消失
    const shadow = new Map(), DEL = {};
    const P = Storage.prototype, g0 = P.getItem, s0 = P.setItem, r0 = P.removeItem;
    P.getItem = function (k) {
      if (this !== window.localStorage) return g0.call(this, k);
      k = String(k);
      if (shadow.has(k)) { const v = shadow.get(k); return v === DEL ? null : v; }
      return g0.call(this, k);
    };
    P.setItem = function (k, v) { if (this !== window.localStorage) return s0.call(this, k, v); shadow.set(String(k), String(v)); };
    P.removeItem = function (k) { if (this !== window.localStorage) return r0.call(this, k); shadow.set(String(k), DEL); };
    const f0 = window.fetch;
    window.fetch = function (input) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (/\/save\/(put|claim)\b/.test(url)) return Promise.reject(new Error('perf test: save blocked'));
      return f0.apply(this, arguments);
    };
    if (typeof recomputeDerived === 'function') {
      const rd = recomputeDerived;
      window.recomputeDerived = function () { const r = rd.apply(this, arguments); pumpHp(); return r; };
    }
    pumpHp();
  }

  /* ---- 包住要量的函式（腳本載入在 initApp 之前，計時器建立時就會拿到包過的版本） ---- */
  function wrap(name) {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    const c = calls[name];
    const after = name === 'gameTick' ? () => { if (lock.on) pumpHp(); } : null;
    window[name] = function () {
      if (!rec.on) { try { return orig.apply(this, arguments); } finally { if (after) after(); } }
      const t = performance.now();
      try { return orig.apply(this, arguments); } finally {
        const d = performance.now() - t;
        if (c.n < MAX_CALLS) c.ms[c.n++] = d;
        c.total += d;
        if (after) after();
      }
    };
  }
  ['layoutBattlefield', 'mobAnimTick', 'gameTick'].forEach(wrap);

  /* ---- 細拆計時（使用者 2026-12-22）：排版、動畫、主迴圈、畫面更新底下的子函式，各記次數、總耗時、最大值。
     都是「含內層」的時間（例如 withAlly 包含隊友整段出手），只累加不存逐筆，錄製中成本很低 ---- */
  const SUB_GROUPS = {
    layout: ['bfPrefetch', 'bfRefitCells', 'syncCastBar', 'bfScrollBackground', 'syncFieldDeco', 'syncMiniMap', 'syncGroundUnits',
      'syncMapHateHud', 'syncGmtHud', 'syncGvgHud', 'syncDojoHud', 'layoutAllySprites', 'syncFalcons', 'syncPet', 'syncTransformSprite',
      'syncPlayerBattleAnim', 'pinComboTotal', 'faceBattlePlayer', 'layoutHuntBoss', 'vfoeDollDraw', 'mobAnimPlay'],
    anim: ['mobAnimTickSprites', 'drawPaperdoll', 'drawPlayerSheet', 'drawAllyDolls'],
    tick: ['onTickUI', 'playerCombatStep', 'playerAttack', 'castSkill', 'alliesTick', 'alliesCastTick', 'withAlly', 'tickMonsterMovement',
      'monsterAttackSingle', 'spawnMonster', 'tickBuffs', 'tickAllyBuffs', 'tickGroundUnits', 'tickCasting', 'tickCooldowns', 'tickAllyCooldowns',
      'tryAutoCastSupportSkills', 'combatDotTick', 'combatSlowTick', 'checkAchievements', 'liveRateTick', 'tickActorBattle', 'tickActorStandoff',
      'tickAllyFormation', 'tickAllyRegen', 'passiveRegen', 'autoUsePotion', 'autoUseSpPotion', 'tryAutoSell', 'tickRoam',
      'saveGameThrottled', 'recomputeDerived'],
    ui: ['renderTopBar', 'updateMonsterHp', 'renderMonster', 'updateAllyPanelLive', 'updateAutoSkillLive', 'updateBuffCountdown', 'renderLogNow',
      'refreshMapYieldBox', 'refreshMapTravelBox', 'renderCharacterTab', 'updatePlayerSprite', 'renderAllySprites', 'updateSkillAura',
      'updateTransformSprite', 'renderQuestsTab', 'renderPetsTab', 'renderStandoffCountdown', 'syncManualHud'],
    shared: ['logMsg', 'pushCombatLog', 'showDamageFloat', 'showDamageFloatAt', 'showPlayerFloat', 'triggerMonsterHit', 'playFxAnim', 'playFxParticle']
  };
  const subs = {};   // 名稱 → { g: 群組, n, t, max }
  for (const g in SUB_GROUPS) {
    for (const name of SUB_GROUPS[g]) {
      const orig = window[name];
      if (typeof orig !== 'function' || subs[name]) continue;
      const a = subs[name] = { g, n: 0, t: 0, max: 0 };
      window[name] = function () {
        if (!rec.on) return orig.apply(this, arguments);
        const t0 = performance.now();
        try { return orig.apply(this, arguments); } finally {
          const d = performance.now() - t0;
          a.n++; a.t += d; if (d > a.max) a.max = d;
        }
      };
    }
  }

  /* ---- 開關 ---- */
  let filterStyle = null;
  function applyFilter() {
    if (sw.noFilter && !filterStyle) {
      filterStyle = document.createElement('style');
      filterStyle.textContent = '#screen-game * { filter: none !important; }';
      document.head.appendChild(filterStyle);
    } else if (!sw.noFilter && filterStyle) { filterStyle.remove(); filterStyle = null; }
  }
  if (typeof StrPlayer !== 'undefined') {
    const p0 = StrPlayer.play, m0 = StrPlayer.playMesh;
    const dummy = () => ({ stopped: true, stop() {} });
    StrPlayer.play = function (name, x, y, opt) {
      if (sw.noFx) { if (opt && opt.onDone) opt.onDone(); return dummy(); }
      return p0.apply(this, arguments);
    };
    StrPlayer.playMesh = function (tex, opt) {
      if (sw.noFx) { if (opt && opt.onDone) opt.onDone(); return dummy(); }
      return m0.apply(this, arguments);
    };
  }
  // DOM 版特效（js/ui.js 的 playFxAnim／playFxParticle）也一起關
  [['playFxAnim', 4], ['playFxParticle', -1]].forEach(([name, optIdx]) => {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function () {
      if (sw.noFx) { const o = optIdx >= 0 && arguments[optIdx]; if (o && o.done) setTimeout(o.done, 0); return; }
      return orig.apply(this, arguments);
    };
  });
  // 特效畫布的解析度取自 devicePixelRatio（js/str_player.js，上限 2）；只有它讀這個值，覆寫不影響其他畫面
  try {
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => sw.dpr || realDpr });
  } catch (e) { /* 不支援就略過 */ }

  /* ---- 量測 ---- */
  function frameLoop(t) {
    requestAnimationFrame(frameLoop);
    if (!rec.on) { lastFrameAt = 0; return; }
    if (lastFrameAt && nFrames < MAX_FRAMES) frames[nFrames++] = t - lastFrameAt;
    lastFrameAt = t;
  }
  requestAnimationFrame(frameLoop);

  const heapMB = () => (performance.memory ? performance.memory.usedJSHeapSize / 1048576 : -1);
  function sampleSecond() {
    if (!rec.on || nSec >= MAX_SECONDS) return;
    const s = (typeof state !== 'undefined' && state) || null;
    const mapId = s ? String(s.mapId || '') : '';
    let mi = mapIds.indexOf(mapId); if (mi < 0) { mi = mapIds.length; mapIds.push(mapId); }
    if (document.hidden) rec.hiddenSec++;   // 背景分頁的畫面更新會被節流，這段數據不能用
    secT[nSec] = (performance.now() - rec.t0) / 1000;
    secMobs[nSec] = s && s.monsters ? s.monsters.length : 0;
    secFx[nSec] = typeof StrPlayer !== 'undefined' && StrPlayer.activeCount ? StrPlayer.activeCount() : 0;
    const bs = document.getElementById('battle-scene');
    secNodes[nSec] = bs ? Math.min(65535, bs.getElementsByTagName('*').length) : 0;
    secDomFx[nSec] = typeof _liveSkillFx === 'number' ? _liveSkillFx : 0;
    secHeap[nSec] = heapMB();
    secMap[nSec] = mi;
    nSec++;
  }

  const hasLoaf = typeof PerformanceObserver !== 'undefined'
    && (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame');
  if (hasLoaf) {
    new PerformanceObserver(list => {
      if (!rec.on) return;
      for (const e of list.getEntries()) {
        if (loaf.n >= MAX_LOAF) break;
        let forced = 0;
        for (const s of e.scripts || []) forced += s.forcedStyleAndLayoutDuration || 0;
        const i = loaf.n++;
        loaf.dur[i] = e.duration; loaf.block[i] = e.blockingDuration || 0; loaf.forced[i] = forced;
        loaf.styleLayout[i] = e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0;
      }
    }).observe({ type: 'long-animation-frame', buffered: false });
  }

  function reset() {
    rec.hiddenSec = 0; nFrames = 0; lastFrameAt = 0; nSec = 0; mapIds.length = 0; loaf.n = 0;
    for (const k in calls) { calls[k].n = 0; calls[k].total = 0; }
    for (const k in subs) { subs[k].n = 0; subs[k].t = 0; subs[k].max = 0; }
  }
  function start(name, durSec, onEnd) {
    if (rec.on) return;
    reset();
    rec.name = (name != null ? name : ui.name.value).trim().slice(0, 60);
    rec.durSec = Math.max(5, Math.min(1200, durSec || +ui.dur.value || 60));
    rec.onEnd = onEnd || null;
    rec.on = true; rec.t0 = performance.now(); rec.t1 = 0;
    sampleSecond();
    rec.timer = setInterval(() => {
      sampleSecond();
      const el = (performance.now() - rec.t0) / 1000;
      ui.status.textContent = `錄製中 ${el.toFixed(0)}／${rec.durSec} 秒`;
      ui.badge.textContent = auto.on ? `● ${auto.idx + 1}/${AUTO_SEGMENTS.length} ${el.toFixed(0)}s` : `● ${el.toFixed(0)}s`;
      if (el >= rec.durSec) stop();
    }, 1000);
    refreshUi();
  }
  function stop() {
    if (!rec.on) return;
    rec.on = false; rec.t1 = performance.now();
    clearInterval(rec.timer);
    lastResult = buildResult();
    ui.badge.textContent = '效能記錄 ✓';
    const f = lastResult.frames;
    ui.status.textContent = `完成：${f.count} 幀，p50 ${f.p50} ms，p95 ${f.p95} ms，>50ms ${f.over50} 幀`
      + (lastResult.hiddenSec ? `（有 ${lastResult.hiddenSec} 秒在背景，請重錄）` : '');
    refreshUi();
    const cb = rec.onEnd; rec.onEnd = null;
    if (cb) cb(lastResult);
  }

  /* ---- 統計 ---- */
  const r1 = v => Math.round(v * 10) / 10;
  function pct(sorted, p) {
    if (!sorted.length) return 0;
    return sorted[Math.min(sorted.length - 1, Math.floor(p / 100 * sorted.length))];
  }
  function summarize(arr, n) {
    const a = Array.from(arr.subarray(0, n)).sort((x, y) => x - y);
    let sum = 0; for (const v of a) sum += v;
    return { count: n, mean: r1(n ? sum / n : 0), p50: r1(pct(a, 50)), p95: r1(pct(a, 95)), p99: r1(pct(a, 99)), max: r1(a[n - 1] || 0), total: r1(sum) };
  }
  function navTiming() {
    const n = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    if (!n) return null;
    let jsCount = 0, jsBytes = 0, jsMs = 0;
    for (const r of performance.getEntriesByType('resource')) {
      if (!/\.js(\?|$)/.test(r.name)) continue;
      jsCount++; jsBytes += r.encodedBodySize || 0; jsMs = Math.max(jsMs, r.responseEnd);
    }
    return { domInteractive: r1(n.domInteractive), domContentLoaded: r1(n.domContentLoadedEventEnd), load: r1(n.loadEventEnd), jsFiles: jsCount, jsTransferKB: Math.round(jsBytes / 1024), lastJsResponseEnd: r1(jsMs) };
  }
  let lastResult = null;
  function buildResult() {
    const durMs = (rec.t1 || performance.now()) - rec.t0;
    const fs = summarize(frames, nFrames);
    let over50 = 0, over33 = 0;
    for (let i = 0; i < nFrames; i++) { if (frames[i] > 50) over50++; if (frames[i] > 33.4) over33++; }
    const fn = {};
    for (const k in calls) {
      const c = calls[k], s = summarize(c.ms, c.n);
      s.total = r1(c.total); s.perSecond = r1(c.total / (durMs / 1000));
      fn[k] = s;
    }
    // 細拆：每組照每秒耗時排序，沒呼叫過的不列
    const sub = {};
    const secs = durMs / 1000;
    for (const name in subs) {
      const a = subs[name];
      if (!a.n) continue;
      (sub[a.g] || (sub[a.g] = [])).push({ fn: name, calls: a.n, msPerSec: r1(a.t / secs), mean: Math.round(a.t / a.n * 100) / 100, max: r1(a.max) });
    }
    for (const g in sub) sub[g].sort((x, y) => y.msPerSec - x.msPerSec);
    let lo = null;
    if (hasLoaf) {
      let sd = 0, sb = 0, sf = 0, ss = 0;
      for (let i = 0; i < loaf.n; i++) { sd += loaf.dur[i]; sb += loaf.block[i]; sf += loaf.forced[i]; ss += loaf.styleLayout[i]; }
      lo = { count: loaf.n, totalMs: r1(sd), blockingMs: r1(sb), forcedStyleLayoutMs: r1(sf), styleLayoutMs: r1(ss), durations: summarize(loaf.dur, loaf.n) };
    }
    const timeline = [];
    for (let i = 0; i < nSec; i++) {
      timeline.push({ t: r1(secT[i]), mobs: secMobs[i], nodes: secNodes[i], fx: secFx[i], domFx: secDomFx[i], heapMB: secHeap[i] < 0 ? null : r1(secHeap[i]), map: mapIds[secMap[i]] });
    }
    const heaps = timeline.map(x => x.heapMB).filter(v => v != null);
    const mobs = timeline.map(x => x.mobs), fx = timeline.map(x => x.fx), domFx = timeline.map(x => x.domFx);
    const avg = a => (a.length ? r1(a.reduce((x, y) => x + y, 0) / a.length) : 0);
    const st = typeof state !== 'undefined' && state ? state : {};
    return {
      tool: 'ro-idle perf_probe 3',
      testName: rec.name,
      runId: auto.on ? auto.runId : null,
      testHp: lock.on,
      party: 1 + (st.allies || []).filter(Boolean).length,
      leadJob: st.jobId || null,   // 只記職業，不記名字
      partyJobs: [st.jobId].concat((st.allies || []).filter(Boolean).map(a => a.jobId)).filter(Boolean),
      gameVersion: typeof GAME_BUILD !== 'undefined' ? GAME_BUILD : null,
      recordedAt: new Date().toISOString(),
      durationSec: r1(durMs / 1000),
      hiddenSec: rec.hiddenSec,
      userAgent: navigator.userAgent,
      screen: { innerW: window.innerWidth, innerH: window.innerHeight, screenW: screen.width, screenH: screen.height, dpr: Math.round(realDpr * 100) / 100, cores: navigator.hardwareConcurrency || null, deviceMemoryGB: navigator.deviceMemory || null },
      switches: { noFilter: sw.noFilter, noFx: sw.noFx, fxCanvasDpr: sw.dpr || 'native', fxCanvasDprEffective: Math.min(sw.dpr || realDpr, 2) },
      support: { longAnimationFrame: hasLoaf, jsMemory: !!performance.memory },
      frames: { count: nFrames, p50: fs.p50, p95: fs.p95, p99: fs.p99, max: fs.max, mean: fs.mean, over33, over50, over50PerMin: r1(over50 / (durMs / 60000)) },
      functions: fn,
      subFunctions: sub,
      longAnimationFrames: lo,
      scene: { mobsAvg: avg(mobs), mobsMax: mobs.length ? Math.max(...mobs) : 0, fxAvg: avg(fx), fxMax: fx.length ? Math.max(...fx) : 0, domFxAvg: avg(domFx), domFxMax: domFx.length ? Math.max(...domFx) : 0, maps: mapIds.slice(), heapStartMB: heaps[0] ?? null, heapEndMB: heaps[heaps.length - 1] ?? null, heapMaxMB: heaps.length ? Math.max(...heaps) : null },
      startup: navTiming(),
      timeline,
      frameIntervals: Array.from(frames.subarray(0, nFrames), r1)
    };
  }

  /* ---- 一鍵測試 ---- */
  const AUTO_SEGMENTS = [
    { name: '1 原版', sw: {} },
    { name: '2 關濾鏡', sw: { noFilter: true } },
    { name: '3 關特效', sw: { noFx: true } },
    { name: '4 特效DPR1', sw: { dpr: 1 } },
    { name: '5 原版回測', sw: {} }
  ];
  const segQ = /[?&]perfsec=(\d+)/.exec(location.search);   // 開發時縮短每段秒數用
  const AUTO_SEG_SEC = segQ ? Math.max(5, +segQ[1]) : 60, AUTO_SETTLE_MS = 3000;   // 每段切完開關先等 3 秒再錄，避開切換瞬間
  const invited = /[?&]invite=1(&|$)/.test(location.search);
  const leave = () => { if (invited) location.href = location.pathname; else location.reload(); };
  const auto = { on: false, idx: 0, runId: '', results: [], wake: null };
  function setSwitches(o) {
    sw.noFilter = !!o.noFilter; applyFilter();
    sw.noFx = !!o.noFx; if (sw.noFx && typeof StrPlayer !== 'undefined') StrPlayer.stopAll();
    sw.dpr = o.dpr || 0;
    refreshUi();
  }
  async function autoStart() {
    if (auto.on || rec.on || auto.asking) return;
    if (typeof gameScreenOn === 'function' && !gameScreenOn()) { alert('請先進入遊戲，帶隊到要測的地圖再按。'); return; }
    const c = typeof cloudConf === 'function' ? cloudConf() : null;
    // 沒有權限的先擋：免得錄完才上傳失敗
    if (c && c.token && typeof CLOUD_BASE !== 'undefined') {
      auto.asking = true;
      try {
        const r = await fetch(CLOUD_BASE + '/perf/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: c.token }) });
        const d = await r.json();
        if (r.ok && !d.allowed) { ui.status.textContent = '這個帳號沒有測試邀請，或已經用過了。'; return; }
        if (!r.ok) throw new Error(d.error);
      } catch (e) { ui.status.textContent = `連不上雲端（${e && e.message || e}），請稍後再試。`; return; }
      finally { auto.asking = false; }
    }
    const total = Math.round(AUTO_SEGMENTS.length * (AUTO_SEG_SEC + AUTO_SETTLE_MS / 1000));
    const msg = `一鍵測試：自動錄 ${AUTO_SEGMENTS.length} 段，各 ${AUTO_SEG_SEC} 秒，共約 ${Math.ceil(total / 60)} 分鐘。\n\n`
      + '・全隊血量設成 100 萬\n・測試期間不存檔：實際打到的經驗和道具不會留下，重新登入後照離線收益補算這段時間\n'
      + '・錄完自動上傳並重新載入，回到測試前的存檔\n・錄製中請不要切到別的 App 或關螢幕'
      + (c && c.token ? '' : '\n\n⚠ 沒登入雲端帳號：錄完無法上傳，只能匯出檔案');
    if (!confirm(msg)) return;
    lockSaves();
    auto.on = true; auto.idx = 0; auto.results = [];
    auto.runId = new Date().toISOString().replace(/\D/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { auto.wake = w; }).catch(() => {});
    refreshUi();
    autoNext();
  }
  function autoNext() {
    if (auto.idx >= AUTO_SEGMENTS.length) { autoFinish(); return; }
    const seg = AUTO_SEGMENTS[auto.idx];
    setSwitches(seg.sw);
    ui.status.textContent = `第 ${auto.idx + 1} 段「${seg.name}」準備中…`;
    setTimeout(() => {
      if (!auto.on) return;
      start(seg.name, AUTO_SEG_SEC, r => { auto.results.push(r); auto.idx++; autoNext(); });
    }, AUTO_SETTLE_MS);
  }
  async function autoFinish() {
    setSwitches({});
    if (auto.wake) { auto.wake.release().catch(() => {}); auto.wake = null; }
    ui.status.textContent = '錄製完成，上傳中…';
    try {
      await uploadRun();
      let n = 5;
      ui.status.textContent = `已上傳 ${auto.results.length} 段（${auto.runId}），${n} 秒後重新載入`;
      const t = setInterval(() => {
        n--;
        ui.status.textContent = `已上傳 ${auto.results.length} 段（${auto.runId}），${n} 秒後重新載入`;
        if (n <= 0) { clearInterval(t); leave(); }
      }, 1000);
    } catch (e) {
      ui.status.textContent = `上傳失敗（${e && e.message || e}）。可按「重新上傳」或「匯出 JSON」，完成後按「結束測試」重新載入。`;
      ui.retry.style.display = ''; ui.reload.style.display = '';
      lastResult = { runId: auto.runId, segments: auto.results };
      refreshUi();
    }
  }
  async function uploadRun() {
    const c = typeof cloudConf === 'function' ? cloudConf() : null;
    if (!c || !c.token) throw new Error('沒登入雲端帳號');
    if (typeof CLOUD_BASE === 'undefined') throw new Error('找不到雲端網址');
    const res = await fetch(CLOUD_BASE + '/perf/put', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: c.token, runId: auto.runId, segments: auto.results })
    });
    let data = {}; try { data = await res.json(); } catch (e) { /* 沒有內容 */ }
    if (!res.ok || !data.ok) throw new Error(data.error || ('HTTP ' + res.status));
  }
  function autoAbort() {
    if (!confirm('中止測試並重新載入？（不會存檔，回到測試前的進度）')) return;
    auto.on = false; rec.on = false;
    leave();
  }

  /* ---- 匯出 ---- */
  function fileName() {
    const safe = (lastResult.testName || lastResult.runId || 'perf').replace(/[^\w\u4e00-\u9fff-]+/g, '_').slice(0, 40);
    const at = (lastResult.recordedAt || new Date().toISOString()).replace(/[:.]/g, '-').slice(0, 19);
    return `ro-idle-perf-${safe}-${at}.json`;
  }
  function exportJson() {
    if (!lastResult) return;
    const text = JSON.stringify(lastResult, null, 1);
    const blob = new Blob([text], { type: 'application/json' });
    const name = fileName();
    const file = typeof File !== 'undefined' ? new File([blob], name, { type: 'application/json' }) : null;
    // 手機優先用分享（可直接傳到雲端硬碟或通訊軟體），不支援再下載
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: name }).catch(() => download(blob, name));
    } else download(blob, name);
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  /* ---- 面板 ---- */
  const ui = {};
  function el(tag, css, text) { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function btn(text, fn) {
    const b = el('button', 'margin:2px;padding:3px 7px;font-size:12px;background:#2a3350;color:#eee;border:1px solid #667;border-radius:4px;', text);
    b.addEventListener('click', e => { e.stopPropagation(); fn(); });
    return b;
  }
  function refreshUi() {
    ui.start.disabled = rec.on || auto.on; ui.stop.disabled = !rec.on || auto.on; ui.exp.disabled = rec.on || !lastResult;
    ui.auto.style.display = auto.on || lock.on ? 'none' : ''; ui.abort.style.display = auto.on ? '' : 'none';
    ui.filter.textContent = 'filter：' + (sw.noFilter ? '關' : '開');
    ui.fx.textContent = '特效：' + (sw.noFx ? '關' : '開');
    ui.dpr.textContent = '特效 DPR：' + (sw.dpr || `原始(${Math.min(realDpr, 2)})`);
    [ui.filter, ui.fx, ui.dpr].forEach(b => { b.disabled = rec.on || auto.on; });
  }
  function buildPanel() {
    const box = el('div', 'position:fixed;right:4px;bottom:4px;z-index:2147483000;background:rgba(10,14,28,.92);color:#ddd;font:12px/1.4 sans-serif;border:1px solid #c9a646;border-radius:6px;padding:4px 6px;max-width:250px;');
    const head = el('div', 'display:flex;justify-content:space-between;align-items:center;cursor:pointer;');
    ui.badge = el('b', 'color:#e6c35c;', '效能記錄'); head.appendChild(ui.badge);
    const tog = el('span', '', '▸'); head.appendChild(tog);
    const body = el('div', 'margin-top:3px;display:none;');   // 預設收合，手機上才不會擋住畫面
    head.addEventListener('click', () => { const h = body.style.display === 'none'; body.style.display = h ? '' : 'none'; tog.textContent = h ? '▾' : '▸'; });
    const inp = 'width:100%;box-sizing:border-box;margin:2px 0;font-size:12px;background:#111;color:#eee;border:1px solid #556;';
    ui.name = el('input', inp); ui.name.placeholder = '測試名稱（例：一般掛機-原版）';
    const row = el('div', 'display:flex;align-items:center;gap:4px;');
    ui.dur = el('input', inp + 'width:60px;'); ui.dur.type = 'number'; ui.dur.value = '60'; ui.dur.min = '5';
    row.appendChild(el('span', '', '秒數')); row.appendChild(ui.dur);
    ui.auto = btn(`▶ 一鍵測試（約 ${Math.ceil(AUTO_SEGMENTS.length * (AUTO_SEG_SEC + AUTO_SETTLE_MS / 1000) / 60)} 分鐘）`, autoStart);
    ui.auto.style.cssText += 'display:block;width:100%;background:#7a5d12;border-color:#e6c35c;font-weight:bold;';
    ui.abort = btn('中止測試', autoAbort);
    ui.retry = btn('重新上傳', () => { ui.status.textContent = '上傳中…'; uploadRun().then(() => { ui.status.textContent = '已上傳，按「結束測試」重新載入'; ui.retry.style.display = 'none'; }, e => { ui.status.textContent = '上傳失敗：' + (e && e.message || e); }); });
    ui.reload = btn('結束測試', leave);
    ui.retry.style.display = 'none'; ui.reload.style.display = 'none';
    ui.start = btn('開始', () => start()); ui.stop = btn('結束', stop); ui.exp = btn('匯出 JSON', exportJson);
    ui.filter = btn('', () => { sw.noFilter = !sw.noFilter; applyFilter(); refreshUi(); });
    ui.fx = btn('', () => { sw.noFx = !sw.noFx; if (sw.noFx && typeof StrPlayer !== 'undefined') StrPlayer.stopAll(); refreshUi(); });
    const dprs = [0, 2, 1.5, 1];
    ui.dpr = btn('', () => { sw.dpr = dprs[(dprs.indexOf(sw.dpr) + 1) % dprs.length]; refreshUi(); });
    ui.status = el('div', 'margin-top:3px;color:#aec;word-break:break-all;', hasLoaf ? '待機' : '待機（此瀏覽器無 Long Animation Frames）');
    if (invited) {
      body.style.display = ''; tog.textContent = '▾'; ui.badge.textContent = '效能測試';
      ui.status.textContent = '進入遊戲，帶隊到平常會卡的地圖，再按上面的按鈕。';
      body.append(ui.auto, ui.abort, ui.retry, ui.reload, ui.status);
    } else body.append(ui.auto, ui.abort, ui.retry, ui.reload, el('div', 'margin-top:4px;color:#889;', '手動錄製'), ui.name, row, ui.start, ui.stop, ui.exp, el('br'), ui.filter, ui.fx, ui.dpr, ui.status);
    box.append(head, body);
    // 面板上的點擊不要穿透到遊戲
    ['pointerdown', 'touchstart', 'mousedown'].forEach(ev => box.addEventListener(ev, e => e.stopPropagation()));
    document.body.appendChild(box);
    refreshUi();
  }
  if (document.body) buildPanel(); else document.addEventListener('DOMContentLoaded', buildPanel);

  // 給自動測試用
  window.PerfProbe = { start, stop, result: () => lastResult, switches: sw, build: buildResult, auto, AUTO_SEGMENTS, autoStart, lock };
})();
