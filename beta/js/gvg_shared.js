/* 共有城（使用者 2026-12-20）：全服玩家搶同一座城，城主資料在雲端（world-chat src/castle.ts）。
     沒有城主（或守滿 24 小時）→ 守衛隊三人組；有城主 → 還原城主的隊伍快照，走玩家戰鬥引擎（js/actor_battle.js）
     同時只能一隊挑戰：伺服器鎖 8 分鐘；失敗後等 10 分鐘
     每天 22:00（台灣時間）結算，照佔領時間給獎勵；領多少由伺服器記帳，一段時間只給一次
   戰鬥流程沿用 js/gvg.js（state.gvg.shared＝true 分流）。這個檔案在 gvg.js 之後載入。 */
/* 開放開關（使用者 2026-12-20：先做好不開放）。false＝不顯示、不連伺服器、不能進城。開放步驟見 docs/GUILD_WAR_PLAN.md */
let GVG_SHARED_OPEN = false;
const GVG_SHARED = { id: 'shared_1', name: '斯克葛爾城', lv: 99, refine: 9, trans: true, shared: true };
const GVG_SHARED_GUARD = '守衛隊';
const GVG_SHARED_HOUR_POINTS = 2;      // 佔領每小時
const GVG_SHARED_HOUR_GOLD = 10000;
const GVG_SHARED_HOLD_H = 24;          // 跟伺服器 CASTLE_HOLD_MS 一致
const GVG_SHARED_RETRY_MIN = 10;       // 跟伺服器 CASTLE_RETRY_MS 一致
const GVG_SHARED_FRESH_MS = 20 * 1000; // 面板資料多久重抓
const GVG_SHARED_CLAIM_RETRY_MS = 10 * 60 * 1000;

const GVG_SHARED_ERRORS = {
  CASTLE_BUSY: '另一隊正在挑戰，等他們打完。', CASTLE_RETRY: '失敗後要等一下才能再挑戰。', OWN_CASTLE: '這座城已經是你的了。',
  LOCK_LOST: '挑戰時間已過，這次不算。', CASTLE_TOO_FAST: '伺服器不接受這次的戰鬥結果。', INVALID_SNAPSHOT: '隊伍資料超出範圍，佔領失敗。',
  ACCOUNT_FLAGGED: '帳號沒有通過雲端存檔檢查，不能攻共有城。', OTHER_DEVICE: '帳號已在別台裝置登入。', INVALID_INPUT: '資料格式不對。',
};
const gvgSharedErr = code => GVG_SHARED_ERRORS[code] || cloudErr(code);

// info：最後一次 /castle/get；at：什麼時候抓的
const _gvgShared = { info: null, at: 0, busy: false, entering: false, err: '', claimTryAt: 0 };
function gvgSharedToken() { if (!GVG_SHARED_OPEN) return null; const c = typeof cloudConf === 'function' ? cloudConf() : null; return c && c.token ? c.token : null; }
function gvgSharedPost(path, body) {
  return cloudPost(path, Object.assign({ token: gvgSharedToken(), castleId: GVG_SHARED.id }, body || {}));
}

async function gvgSharedRefresh(force) {
  if (!gvgSharedToken() || _gvgShared.busy) return _gvgShared.info;
  if (!force && gameNow() - _gvgShared.at < GVG_SHARED_FRESH_MS) return _gvgShared.info;
  _gvgShared.busy = true;
  _gvgShared.at = gameNow();   // 失敗也算一次，面板重畫才不會連續打伺服器
  try {
    const r = await gvgSharedPost('/castle/get');
    if (r.status === 200) {
      const was = _gvgShared.info;
      _gvgShared.info = r.data.castle; _gvgShared.err = '';
      const o = r.data.castle.owner;
      if (was && was.owner && was.owner.mine && !(o && o.mine)) logMsg(`🏰 ${GVG_SHARED.name}${o ? `被 ${o.name} 搶走了！` : `守滿 ${GVG_SHARED_HOLD_H} 小時，由${GVG_SHARED_GUARD}收回。`}`);
    } else _gvgShared.err = gvgSharedErr(r.data.error);
  } catch (e) {
    _gvgShared.err = '連不上雲端，稍後再試。';
  } finally { _gvgShared.busy = false; }
  if (typeof syncGvgSharedCard === 'function') syncGvgSharedCard();
  return _gvgShared.info;
}

function gvgSharedBlockReason() {
  if (!GVG_SHARED_OPEN) return '共有城還沒開放。';
  if (!gvgSharedToken()) return '要先登入雲端帳號（標題畫面的雲端存檔）。';
  if (_gvgShared.entering) return '正在進城…';
  const why = gvgBlockReason(GVG_SHARED.id);
  if (why) return why;
  const i = _gvgShared.info, now = gameNow();
  if (!i) return _gvgShared.err || '讀取城主資料中…';
  if (i.owner && i.owner.mine && i.owner.until > now) return '這座城已經是你的了。';
  if (i.retryAt > now) return `失敗後要等 ${GVG_SHARED_RETRY_MIN} 分鐘，還剩 ${Math.ceil((i.retryAt - now) / 60000)} 分鐘。`;
  if (i.busyUntil > now) return '另一隊正在挑戰，等他們打完。';
  return null;
}

async function gvgSharedEnter() {
  const why = gvgSharedBlockReason();
  if (why) { logMsg('⚠️ ' + why); return false; }
  _gvgShared.entering = true;
  const who = state;
  let r;
  try {
    r = await gvgSharedPost('/castle/start', { build: typeof GAME_BUILD === 'string' ? GAME_BUILD : '' });
  } catch (e) { r = null; }
  _gvgShared.entering = false;
  if (!r || r.status !== 200) {
    logMsg('⚠️ ' + (r ? gvgSharedErr(r.data.error) : '連不上雲端，稍後再試。'));
    if (r && r.data.error === 'UPDATE_REQUIRED' && typeof showForcedUpdate === 'function') showForcedUpdate('');
    gvgSharedRefresh(true);
    return false;
  }
  const { lockId, until, version, owner } = r.data;
  const giveUp = () => { gvgSharedFail(lockId); return false; };
  if (state !== who || gvgBlockReason(GVG_SHARED.id)) return giveUp();   // 等回應時換了角色或去做別的事
  let snap = null;
  if (r.data.snapshot) {
    try { snap = JSON.parse(r.data.snapshot); snap.members.forEach(renameSavedItems); } catch (e) { snap = null; }
    if (!snap) { logMsg('⚠️ 城主的隊伍資料讀不出來。'); return giveUp(); }
  } else snap = gvgNpcSnap(GVG_SHARED.id, GVG_SHARED_GUARD, version);
  const started = gvgBegin(GVG_SHARED, snap, { shared: true, lockId, until, ownerLabel: owner || GVG_SHARED_GUARD },
    `🏰 ${GVG_SHARED.name}：${owner ? `城主 ${owner} 的隊伍` : GVG_SHARED_GUARD}守著城！`);
  if (!started && !(state.gvg && state.gvg.lockId === lockId)) gvgSharedFail(lockId);
  return started;
}

/* 放棄、打輸、時間到：告訴伺服器放開鎖定。送不到也沒關係，鎖定會自己過期 */
function gvgSharedFail(lockId) {
  return gvgSharedPost('/castle/fail', { lockId }).catch(() => null).then(() => gvgSharedRefresh(true));
}

/* 打破華麗金屬：上傳自己的隊伍，成為城主 */
async function gvgSharedCapture(g) {
  g.captured = true;       // 之後離開城堡不再回報失敗
  g.phase = 'upload';
  logMsg('💎 打破了華麗金屬！上傳守城隊伍中…');
  const body = { lockId: g.lockId, name: String(state.name || '冒險者').slice(0, 24), slot: String(currentSlot),
    snapshot: JSON.stringify(snapshotParty()).replace(/[<>]|\\u003[ce]/gi, '') };
  let r = null;
  for (let i = 0; i < 3 && !r; i++) {
    if (i) await new Promise(ok => setTimeout(ok, 3000));
    try { r = await gvgSharedPost('/castle/capture', body); } catch (e) { r = null; }
  }
  await gvgSharedRefresh(true);
  // 第一次其實寫成功、只是回應斷掉：重送會說鎖定沒了，以城主資料為準
  const i = _gvgShared.info;
  const won = (r && r.status === 200) || !!(i && i.owner && i.owner.mine);
  if (!won) g.captured = false;
  const text = won ? `🎉 你成為 ${GVG_SHARED.name} 的城主！每天 ${GVG_SETTLE_HOUR}:00 照佔領時間結算，每小時 ${GVG_SHARED_HOUR_POINTS} 商城點數＋${GVG_SHARED_HOUR_GOLD.toLocaleString()} 鋅幣，最多守 ${GVG_SHARED_HOLD_H} 小時。`
    : `佔領失敗：${r ? gvgSharedErr(r.data.error) : '連不上雲端。'}`;
  if (won) {
    broadcast(`${GVG_SHARED.name}被 ${state.name} 佔領了！`, 'gvg');
    logMsg(text);
  }
  if (state && state.gvg === g) gvgExit(won ? null : text);
  else if (!won) logMsg('🏰 ' + text);
}

/* 每日結算：換日後第一次在線時跟伺服器領（一個帳號一份，給當時在玩的角色） */
async function gvgSharedClaim(now) {
  const token = gvgSharedToken();
  if (!token || _gvgShared.claiming || now < _gvgShared.claimTryAt) return;
  if (typeof cloud !== 'undefined' && cloud.status === 'other_device') return;
  const L = gvgLocal();
  const user = String(cloudConf().username || '');
  const settled = gvgNextSettleAfter(now) - 24 * 3600000;
  if (L.sharedClaim && L.sharedClaim.user === user && L.sharedClaim.at >= settled) return;
  _gvgShared.claiming = true;
  _gvgShared.claimTryAt = now + GVG_SHARED_CLAIM_RETRY_MS;
  const who = state;
  try {
    const r = await gvgSharedPost('/castle/claim');
    if (r.status === 200) {
      const to = state || who;
      const hours = r.data.ms / 3600000;
      const pts = Math.floor(hours * GVG_SHARED_HOUR_POINTS), gold = Math.floor(hours * GVG_SHARED_HOUR_GOLD);
      const cur = gvgLocal();
      cur.sharedClaim = { user, at: r.data.settledAt };
      if (to && (pts || gold)) {
        addCashPoints(pts, 'castle');
        to.gold = (to.gold || 0) + gold; if (to === state) zenyIn('castle', gold);
        const text = `💰 ${GVG_SHARED.name}結算：佔領 ${hours.toFixed(1)} 小時，獲得 ${pts} 商城點數＋${gold.toLocaleString()} 鋅幣`;
        gvgLogPush(text); logMsg(text);
      }
      gvgSave();
      saveGame();
    }
  } catch (e) { /* 10 分鐘後再試 */ } finally { _gvgShared.claiming = false; }
}

/* 每拍（js/gvg.js tickGvg 呼叫） */
function gvgSharedTick(now) {
  gvgSharedClaim(now);
  const g = state.gvg;
  if (g && g.shared && !g.captured && now >= g.until) gvgExit('挑戰時間到了，攻城失敗。', true);
}
