/* Second Life（使用者 2026-12-19）：三轉滿等的角色變回 Lv1 初心者，重新選職業再走一次。
   · 主線第四章的一步（js/main_quest.js）：前面的步驟都領完、停在這一步才能做；每隻角色一次
   · 起始素質點 200（取代建角的 48），之後轉生再拿 100＝300（engine.js rebirthStatPointsNow）
   · rebirthCount 歸 0、rebirthPath 清空，所以能走任何職業；做過的紀錄在 state.secondLife
   · 保留裝備、道具、鋅幣、卡片、圖鑑、成就、寵物、公會、城池、首領解鎖；三轉信物照新職業重交
   · 世界聊天室的雲端檢查也認 secondLife（world-chat src/save-check.ts），點數改了要重跑 scripts/gen_cloud_rules.js */
const SECOND_LIFE_TITLE = 'Second Life';
const SECOND_LIFE_MAX = 1;
const SECOND_LIFE_STAT_POINTS = 200;
const SECOND_LIFE_REQ = { baseLevel: 175, zeny: 10000000 };

const slDone = () => ((state && state.secondLife) || 0) > 0 ? 1 : 0;
function secondLifeStatPoints(c) { return c && c.secondLife > 0 ? SECOND_LIFE_STAT_POINTS : 0; }
// 打倒過的 MVP 總數（圖鑑；成就用的 acvMvpKills 連迷你王都算，這裡只算 MVP）
function slMvpKills() {
  const mon = (state.codex && state.codex.mon) || {};
  return Object.keys(mon).reduce((n, k) => n + (MONSTERS[k] && MONSTERS[k].isMvp ? mon[k] : 0), 0);
}
function secondLifeStepIndex() { return MAIN_QUEST.findIndex(s => s.title === SECOND_LIFE_TITLE); }

function secondLifeBlockReason(ignorePlace) {
  if ((state.secondLife || 0) >= SECOND_LIFE_MAX) return `每隻角色只能進行一次 ${SECOND_LIFE_TITLE}。`;
  const job = currentJob();
  if (!job || job.tier < 3) return '要先三轉。';
  if (state.baseLevel < SECOND_LIFE_REQ.baseLevel) return `基礎等級要達到 ${SECOND_LIFE_REQ.baseLevel}（目前 ${state.baseLevel}）。`;
  if (state.jobLevel < job.jobLevelMax) return `職業等級要滿 ${job.jobLevelMax}（目前 ${state.jobLevel}）。`;
  if (mainQuestState().i !== secondLifeStepIndex()) return `要先把主線任務做到第四章「${SECOND_LIFE_TITLE}」（任務分頁，記得領獎）。`;
  if (!(state.gold >= SECOND_LIFE_REQ.zeny)) return `需要 ${SECOND_LIFE_REQ.zeny.toLocaleString()}z（目前 ${Math.floor(state.gold || 0).toLocaleString()}z）。`;
  if (state.gvg || state.dojo || state.gmt || state.vDuel || state.bossChallenge || state.bossHunt || state.casting || !(state.hp > 0)) return '先結束正在進行的挑戰或施法。';
  return ignorePlace ? null : rebirthPlaceReason();
}

/* 離開隊伍，並清掉其他角色身上的舊快照：快照會把等級、素質點寫回存檔，留著就會新舊混在一起 */
function secondLifeLeaveParty() {
  const me = String(currentSlot);
  writePartyGroup(partyGroupOf(currentSlot).filter(m => m !== me));
  for (let i = 0; i < MAX_SLOTS; i++) {
    if (String(i) === me) continue;
    const raw = readSaveSlot(i);
    if (!raw) continue;
    const slots = partySlotList(raw), allies = Array.isArray(raw.allies) ? raw.allies : [];
    if (!slots.includes(me) && !allies.some(a => a && String(a._slot) === me)) continue;
    raw.partySlots = slots.filter(s => s !== me);
    raw.allies = allies.filter(a => a && String(a._slot) !== me);
    writeSaveSlot(i, raw);
  }
  state.partySlots = [];
  state.allies = [];
}

/* 跟著舊職業走的設定與暫存。能從技能、裝備算出來的 recomputeDerived 會重算，不列 */
const SECOND_LIFE_CLEAR = ['riding', 'falconRent', 'cart', 'cartStyle', 'jobQuizPassed', 'plagiarismSkillId', 'sageAutoSpellId', 'converterElement',
  'lastSongSkillId', 'runeOre', 'energyCoatEnabled', 'autoSupportOrder', 'casting', 'acdUntil', 'acdFrom', 'spiritRefillAt',
  'wlOrbs', 'rage', 'bladeStop', 'bladeStopEnd', 'suraComboUntil', 'rollingUntil', 'expPrepaid', 'partyLiveRate', 'liveRate', '_statBreakdown'];
const SECOND_LIFE_KEEP_TIMERS = ['autoSellReadyAt'];

function doSecondLife() {
  const why = secondLifeBlockReason();
  if (why) { logMsg('⚠️ ' + why); return false; }

  secondLifeLeaveParty();
  if (typeof cancelTravel === 'function') cancelTravel(true);
  state.gold -= SECOND_LIFE_REQ.zeny;
  state.secondLife = (state.secondLife || 0) + 1;
  state.rebirthCount = 0;
  state.rebirthPath = null;

  SECOND_LIFE_CLEAR.forEach(k => { delete state[k]; });
  Object.keys(state).forEach(k => { if (/ReadyAt$/.test(k) && !SECOND_LIFE_KEEP_TIMERS.includes(k)) delete state[k]; });
  state.spirits = 0;
  state.cooldowns = {};
  state.autoSkillConfig = defaultAutoSkillConfig();
  state.autoSupportSkills = {};
  state.autoSupportCond = {};
  state.autoHealConfig = {};
  state.groundUnits = [];
  state.activeFieldEffects = [];
  state.equip.ammo = null;   // 箭矢本來就在背包裡，只是取消選取
  // 卸下的裝備會回背包：自動販賣還開著的話，清單裡有同款就會被賣掉
  if (state.autoSellConfig && state.autoSellConfig.enabled) {
    state.autoSellConfig.enabled = false;
    logMsg('🔒 已先關閉自動販賣，免得卸下的裝備被賣掉。');
  }

  resetCharToNovice(SECOND_LIFE_STAT_POINTS, SECOND_LIFE_TITLE);
  claimMercLedger();
  logMsg(`🌱 ${SECOND_LIFE_TITLE} 開始！你變回了 Lv1 初心者，帶著 ${SECOND_LIFE_STAT_POINTS} 點素質點重新出發。`);
  if (typeof updatePlayerSprite === 'function') updatePlayerSprite();
  if (typeof syncWorldChatPlayer === 'function') syncWorldChatPlayer();
  saveGame();
  return true;
}
