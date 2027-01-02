/* 沉船開場的畫面：對話框、箭頭與亮起的區域、目標條。流程與規則在 js/ship_tutorial.js。
   shipShow() 照 state.tut.s 接著演；讀檔、換段都叫這支，每一段重來都不會重複給東西。 */
const SHIP_WHO = {
  irene: { name: COMPANION_NAME, art: 'irene' },
  irene_worry: { name: COMPANION_NAME, art: 'irene_worry' },   // 擔心的表情
  irene_shy: { name: COMPANION_NAME, art: 'irene_shy' },   // 害羞、嘴硬
  sailor: { name: '船長', art: 'captain' },
  granny: { name: SQ_PEOPLE.granny.name, spr: SQ_PEOPLE.granny.spr },
  kafra: { name: '卡普拉職員', spr: '4_f_kafra6' },
  refiner: { name: '精煉師', spr: '4_m_03' },
  dojo: { name: '道館館主', spr: '2_m_swordmaster' },
  enchanter: { name: '附魔師', spr: '4_m_sage_a' },
  noah: { name: '諾雅', spr: '1_f_03' },
  gvg: { name: '攻城戰管理員', spr: '1_m_knightmaster' },
  valkyrie: { name: '女武神', art: 'valkyrie' },
  // 沒有立繪的先用城裡的站立圖（spr）；有了就加 art
  geland: { name: MATES.geland.name, art: 'geland' },
  geland_smile: { name: MATES.geland.name, art: 'geland_smile' },   // 不太習慣的微笑
  theo: { name: MATES.theo.name, art: 'theo' },
  theo_sad: { name: MATES.theo.name, art: 'theo_sad' },   // 想姊姊、硬撐著
  hilda: { name: MATES.hilda.name, art: 'hilda' },
  hilda_worry: { name: MATES.hilda.name, art: 'hilda_worry' },   // 心虛、笑容僵住
  hilda_serious: { name: MATES.hilda.name, art: 'hilda_serious' },   // 不再閃躲，說實話
  lucia: { name: MATES.lucia.name, art: 'lucia' },
  lucia_shy: { name: MATES.lucia.name, art: 'lucia_shy' },   // 不好意思地笑
};
/* 一句：[誰, 話, 選項]。btn 按鈕的字；run 按下去要做的事（做完才換下一句）；
   act 這句出現時做的事；aim 這句說完亮起一塊區域（run2、aim2 接著再一次）：sel 位置、text 說明、
   done 有寫＝要真的按到才算完成，沒寫＝點一下就過 */
const SHIP_SCENES = {
  wake: [
    ['', '你做了一個夢。很深的海底，有一道紅光，一晃一晃的。'],
    ['', '——砰！船身猛地一歪，你從床上滾了下來。冰冷的海水正漫過腳邊。', {
      act: () => shipShake(),
      aim: { sel: '.hud-vitals', text: '你受傷了。紅色是 HP，歸零就會倒下；藍色是 SP，放技能會用掉。' } }],
  ],
  rescue: [
    ['', '她身上的服事袍全濕了，手裡還緊緊抓著一卷繃帶。……還有呼吸。', { btn: '使用急救術', run: () => shipCastAid() }],
    ['irene_worry', '咳、咳！別管我，先去看看其他人……'],
    ['irene_worry', '……等等，你自己也在流血啊！坐好，不准動。我叫艾琳，從現在起，你是我的病人。', { act: () => shipCastHeal() }],
  ],
  sail: [
    ['sailor', '喂！還站得起來的，過來幫忙！'],
    ['sailor', '貨艙的波利全跑出來了，軟趴趴地堵在逃生艇前面，推都推不動！', { btn: '和艾琳前往貨艙', run: () => { shipFight(); } }],
  ],
  report: [
    ['sailor', '哈！跑船三十年，頭一次看人這樣趕波利。這箱裝備反正要跟船一起沉了，算你的！', {
      run: () => { shipGear(); switchTab('equip'); },
      aim: { sel: '#tab-equip .equip-window, #tab-equip', text: '六件都幫你穿好了。以後撿到更好的，在背包點一下就能換上。' },
      run2: () => { shipLevelUp(); switchTab('character'); renderTopBar(); },
      aim2: { sel: '#tab-character .stat-row', allow: '#tab-character .stat-row .btn-tiny', text: '打贏還升級了！升級會拿到素質點，挑一項按「+」加上去。', done: () => mqFlag('stat') } }],
    ['sailor', '走了走了，上艇！船長最後一個，這是規矩。', { btn: '離開沉船', run: () => shipLeave('arrive') }],
  ],
  arrive: [
    ['irene', '是地面……會乖乖不動的地面……我這輩子再也不要搭船了。'],
    ['irene_shy', '你接下來要去哪？……我、我才不是擔心你。傷還沒好的病人不能亂跑，所以我跟你一起去。', {
      run: () => { questSub = 'tutorial'; switchTab('quests'); },
      aim: { sel: '#tab-quests .acv-side .btn-small', text: '接下來要做什麼，主線任務都有寫。按「帶我去」就出發！', done: () => !!state.travel || !isHubTown() } }],
  ],
};
let _shipRun = 0;        // 每次重新接演就換號，舊的那段自己停
let _shipAllow = null;   // 亮起區域時，只有這裡面的東西按得到

function shipEl(id, cls, parent) {
  let el = document.getElementById(id);
  if (!el) { el = document.createElement('div'); el.id = id; (parent || document.body).appendChild(el); }
  el.className = cls || '';
  return el;
}
function shipClear() {
  _shipRun++;
  _shipAllow = null;
  ['ship-dlg', 'ship-aim'].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); });
}
function shipScene() {
  document.querySelectorAll('#monster-area .dying').forEach(x => x.remove());   // 打倒的怪不要跟著換場景
  document.getElementById('damage-container').innerHTML = '';
  if (activeTab !== 'map') switchTab('map');
  renderAll();
  renderMapBackground();
  playMapMusic();
  syncShipBar();
  shipTop();
}
// 手機：換場景就捲回戰鬥畫面
function shipTop() { document.querySelector('.hud-bar').scrollIntoView({ block: 'end' }); window.scrollTo(0, 0); }
function shipShow() {
  if (typeof switchTab !== 'function') return;   // 測試環境沒有畫面
  shipClear();
  syncShipBar();
  if (!state || !state.tut || !gameScreenOn()) return;
  shipScene();
  const s = state.tut.s;
  if (s !== 'rescue' && SHIP_SCENES[s]) shipPlay(s);   // rescue 要自己走過去
}
// 走到昏倒的女孩旁邊
function shipTalk() {
  if (state.tut && state.tut.s === 'rescue' && !document.getElementById('ship-dlg')) shipPlay('rescue');
}
async function shipPlay(name) {
  shipClear();
  const run = _shipRun, live = () => run === _shipRun && state && state.tut && gameScreenOn();
  for (const [who, text, o = {}] of SHIP_SCENES[name]) {
    if (o.act) o.act();
    await shipSay(who, text, o.btn, name === 'wake');
    if (!live()) return;
    if (o.run) await o.run();
    if (run !== _shipRun) return;
    if (o.aim) await shipAim(o.aim, live);
    if (!live()) return;
    if (o.run2) o.run2();
    if (o.aim2) await shipAim(o.aim2, live);
    if (!live()) return;
  }
  if (name === 'wake') { shipSet('rescue'); shipShow(); }
  else if (name === 'sail') shipScene();
  else if (name === 'rescue' || name === 'report') shipShow();
  else if (name === 'arrive') { delete state.tut; saveGame(); syncShipBar(); shipTop(); }
}
/* 主線領獎後的劇情（MAIN_QUEST 的 say）。沒搭過那艘船的角色，艾琳第一次出場先自我介紹 */
async function storyTalk(lines, noIntro) {
  shipClear();
  const run = _shipRun, q = mainQuestState();
  if (!noIntro && !q.met && lines.some(l => l[0].startsWith('irene'))) {
    q.met = 1;
    if (!companionOf()) lines = [['irene', '找到你了！船沉的那天，是你救了我吧？我叫艾琳。你一聲不吭就走了，害我找了好久。']].concat(lines);
  }
  for (const [who, text, btn] of lines) {
    await shipSay(who, text, btn, false, shipClear);
    if (run !== _shipRun) return false;
  }
  return true;
}
let _sqMeet = -1;
function sqMeetGo(k) { _sqMeet = k; mateGo(MAIN_QUEST[k].sq.meet); }
/* 找同伴說話：有新的一幕先演；不然聊一句，能一起走的順便問 */
async function mateTalk(id) {
  if (document.getElementById('ship-dlg')) return;
  if (sqTalk(id)) return;
  const want = _sqMeet;   // 為了哪條支線來認識他的：見面後直接接著講
  if (want >= 0 && MAIN_QUEST[want].sq.meet === id && sideQuestSteps().includes(want) && !sqRow(want)) {
    _sqMeet = -1;
    if (sqStranger(want)) await mateActPlay(id, 0);
    if (!sqStranger(want)) await sqBegin(want);
    return;
  }
  if (mateActReady(id) >= 0) { await mateActPlay(id, mateActReady(id)); return; }
  if (mateAskAt(id) >= 0) { await sqBegin(mateAskAt(id)); return; }
  const m = MATES[id];
  if (id === 'irene' && !leadOn()) {
    const q = mainQuestState(), last = list => list.filter(x => mqPast(x[0])).pop();
    const stay = last(IRENE_STAY), n = IRENE_STAY.indexOf(stay) + 1, first = q.stay !== n;
    const c = first ? stay : last(IRENE_CHAT);
    q.stay = n;
    mateHear(first ? `irene:stay${n - 1}` : `irene:chat${IRENE_CHAT.indexOf(c)}`);
    await storyTalk([[c[1], c[2]]]);
    return;
  }
  // 還不能同行、已經同行（隊伍面板的「聊天」）：只聊一句
  if (!mateInvitable(id) || (companionOf() || {})._npc === id) { const t = m.chat && mateChatNext(id); if (t) await storyTalk([t]); return; }
  if (allyList().filter(a => !isCompanion(a)).length >= ALLY_MAX) {
    mateHear(id + ':full');
    const t = m.chat && mateChatNext(id);   // 坐滿時也聽得到閒聊
    await storyTalk(t ? [[id, m.full], t] : [[id, m.full]]);
    return;
  }
  if (m.ask) mateHear(id + ':ask');
  if (await storyTalk([m.ask ? ['irene_shy', m.ask, '一起走吧'] : [...mateChatNext(id), '一起走吧']])) await mateJoinTalk(id);
}
async function mateJoinTalk(id) {
  if (!companionJoin(id)) return;
  mateHear(id + ':join');
  renderAll();
  await storyTalk([[id, MATES[id].join]]);
}
/* 艾琳 41 等離隊的道別（companionTick 每秒叫）：離線結算等視窗關掉後才演；沒看完就關遊戲，下次進來再演 */
async function mateByeTalk() {
  if (document.hidden || !gameScreenOn() || document.querySelector('#ship-dlg, #patch-notes')) return;
  if ([...document.querySelectorAll('.modal-overlay')].some(x => x.getClientRects().length)) return;
  const s = state;
  await storyTalk([['irene_shy', MATES.irene.bye]], true);
  delete s.mateBye;
  if (s !== state) return;
  mateHear('irene:bye');
  saveGame();
}
/* 去找同伴說話：就在身邊的直接說，不然走到他的城裡，到了才演 */
function mateGo(id) {
  if ((companionOf() || {})._npc === id) { mateTalk(id); return; }
  const m = MATES[id];
  if (goToJobGuildNpc({ town: m.town, id, name: mateMet(id) ? m.name : '那個人' })) { showToast('出發，到了會自己走過去'); tabRedraw(); }
}
async function sqBegin(k) {
  if (document.getElementById('ship-dlg')) return;
  const d = MAIN_QUEST[k].sq;
  await storyTalk(d.begin.map(l => [l[0], l[1]]), true);
  if (sqStart(k)) {
    showToast('🧭 接下了支線「' + MAIN_QUEST[k].title + '」');
    if (d.with && !companionOf() && companionJoin(d.with)) renderAll();   // 已經有別的同伴就不換人
  }
  if (activeTab === 'quests') renderQuestsTab();
}
/* 走到這個人面前：輪到支線就演那一段。回傳有沒有接手 */
function sqTalk(who) {
  const door = sqDoorAt(who);
  if (door >= 0 && !document.getElementById('ship-dlg')) { sqDoorPlay(door, who); return true; }
  const k = sqTalkAt(who);
  if (k < 0 || document.getElementById('ship-dlg')) return false;
  sqTalkPlay(k);
  return true;
}
/* 任務首領：到場先說話，說完牠才出現；按「下次再說」就先不打 */
async function sqFoeMeet(k) {
  if (document.getElementById('ship-dlg')) return;
  window.scrollTo(0, 0);   // 手機：捲回戰場
  if (!await storyTalk(sqStage(k).say, true)) return;
  if (sqFoeSpawn(k)) showToast('⚔️ ' + SQ_FOES[sqStage(k).foe].name);
  else showToast('先回到那張地圖再挑戰');
}
// 找館主進場打陪練、找攻城戰管理員打練習賽；按「下次再說」就照平常打開他的視窗
async function sqDoorPlay(k, who) {
  if (!await storyTalk(sqStage(k).say, true)) return openTownNpc(who, true);
  if (sqStage(k).spar) {
    if (gvgSparEnter()) window.scrollTo(0, 0);
    else showToast('先結束正在進行的事，再來找他');
  } else if (sqDojoEnter(k)) showToast('⚔️ ' + SQ_FOES[sqStage(k).foe].name);
  else showToast('先結束正在進行的事，再來找館主');
  renderAll();
}
async function sqTalkPlay(k) {
  const sg = sqStage(k), at = sqRow(k).s;
  const ok = await storyTalk(sg.say, true);
  const ask = sg.say.some(l => l[2]);
  if (!ok && ask) return;   // 要動手的那幾段，按「下次再說」就還沒完成；其他略過照樣算
  if (sg.attach) {
    const slot = await sqPickSlot();
    if (!slot || !sqAttach(slot)) return;
    await storyTalk(sg.end, true);
  }
  if (!sqRow(k) || sqRow(k).s !== at) return;
  const next = sqNext(k);
  showToast(next ? `🎉 支線「${MAIN_QUEST[k].title}」完成，獎勵已經放進背包` : '🧭 ' + sqStage(k).desc);
  renderAll();
}
// 選一件身上的裝備；按「下次再說」回 null
function sqPickSlot() {
  const el = shipEl('ship-dlg', '');
  el.innerHTML = `<div class="ship-box"><div class="ship-text"><b>要附在哪一件？</b><p class="sq-pick-note">免費打開第 1 個附魔孔（平常要 ${ENCHANT_OPEN_COST[0].toLocaleString()} 鋅幣）。孔打開後，再找附魔師附魔才有能力。</p><div class="sq-pick">
    ${sqAttachSlots().map(s => `<button type="button" class="btn-small" data-slot="${s}">${shopEsc(ITEMS[getEquipBaseItemId(s)].name)}<small>${enchantInfo(s).opened ? '已有附魔孔，沒有效果' : '可開第 1 孔'}</small></button>`).join('') || '<p>身上沒有裝備，先穿一件再來。</p>'}
    </div><button type="button" class="btn-small ship-no">下次再說</button></div></div>`;
  return new Promise(ok => {
    el.onclick = e => {
      const b = e.target.closest('[data-slot]');
      if (!b && !e.target.closest('.ship-no')) return;
      el.remove();
      ok(b ? b.dataset.slot : null);
    };
  });
}
async function sqStoryPlay(k) { await storyTalk(sqStoryLines(k), true); }
/* 演同伴篇的一幕（重看也走這支）。略過也算看過，之後在「劇情回顧」重看 */
async function mateActPlay(id, n) {
  if (document.getElementById('ship-dlg')) return;
  const again = n < mateActsSeen(id), full = allyList().filter(a => !isCompanion(a)).length >= ALLY_MAX;
  const lines = MATE_ACTS[id][n].say.map(l => (l[2] && (again || full || (companionOf() || {})._npc === id) ? [l[0], l[1]] : l));
  const ask = lines.some(l => l[2]);
  const ok = await storyTalk(lines, id !== 'irene');
  if (!again) { mateActSee(id, n); saveGame(); }
  if (!again && n === 0 && MATES[id].clue) showToast(`認識了${MATES[id].name}，${mateTa(id)}的支線放進任務分頁了`);
  if (ok && ask) await mateJoinTalk(id);
  if (activeTab === 'quests') renderQuestsTab();
}
/* 播一段主線劇情，看完才算看過；k 是第幾步，-1＝沉船開場（只重看對話） */
async function storyPlay(k) {
  const lines = k < 0 ? Object.values(SHIP_SCENES).flat().map(l => [l[0], l[1]]) : MAIN_QUEST[k].say.filter(l => !l[3] || mateArcDone(l[3])).map(l => [l[0], l[1]]);
  if (await storyTalk(lines) && k >= 0) { storyRead(k); renderQuestsTab(); }
}
/* 對話框：整個畫面點哪裡都換下一句。onSkip 有給＝略過只關掉對話 */
function shipSay(who, text, btn, black, onSkip) {
  const ask = onSkip && btn;   // 邀艾琳：兩個選項都放在框裡
  const w = SHIP_WHO[who], el = shipEl('ship-dlg', black ? 'black' : '');
  el.innerHTML = `${ask ? '' : '<button type="button" class="ship-skip">略過劇情</button>'}<div class="ship-box">
    ${!w ? '' : w.art ? `<img class="ship-art ${w.art}" src="images/npc/illust/${w.art}.webp" alt="">` : `<img class="ship-art spr" src="images/npc/${w.spr}.png" alt="">`}
    <div class="ship-text">${w ? `<b>${shopEsc(w.name)}</b>` : ''}<p>${shopEsc(text)}</p>
    ${ask ? '<button type="button" class="btn-small ship-no ship-skip">下次再說</button>' : ''}<button type="button" class="${btn ? 'btn-small wm-go' : 'ship-next'}">${btn ? shopEsc(btn) : '▼'}</button></div></div>`;
  return new Promise(ok => {
    el.onclick = e => {
      if (e.target.closest('.ship-skip')) { (onSkip || shipAskSkip)(); if (onSkip) ok(); return; }   // 要讓 storyTalk 收到略過，後面才會記成看過
      if (btn && !e.target.closest('.wm-go')) return;
      el.remove();
      ok();
    };
  });
}
/* 亮起一塊區域＋箭頭。位置一直跟著，分頁重畫、捲動都對得到 */
function shipAim(aim, live) {
  const first = document.querySelector(aim.sel);
  if (first && aim.sel !== '.hud-vitals') first.scrollIntoView({ block: 'center' });
  const el = shipEl('ship-aim', aim.done ? 'act' : '');
  el.innerHTML = `<div class="ship-hole"></div><div class="ship-arrow"></div><div class="ship-tip">${shopEsc(aim.text)}${aim.done ? '' : '<small>點一下繼續</small>'}</div>`;
  const [hole, arrow, tip] = el.children;
  _shipAllow = aim.done ? (aim.allow || aim.sel) : '#ship-aim';
  return new Promise(ok => {
    const end = () => { clearInterval(tm); el.remove(); _shipAllow = null; ok(); };
    const place = () => {
      if (!live()) return end();
      if (aim.done && aim.done()) return end();
      const rs = [...document.querySelectorAll(aim.sel)].slice(0, 12).map(x => x.getBoundingClientRect()).filter(r => r.width);
      if (!rs.length) return;
      const l = Math.max(4, Math.min(...rs.map(r => r.left)) - 4), r = Math.min(innerWidth - 4, Math.max(...rs.map(x => x.right)) + 4);
      const t = Math.max(4, Math.min(...rs.map(x => x.top)) - 4), b = Math.min(innerHeight - 4, Math.max(...rs.map(x => x.bottom)) + 4);
      Object.assign(hole.style, { left: l + 'px', top: t + 'px', width: r - l + 'px', height: b - t + 'px' });
      const h = tip.offsetHeight + 34, mid = (l + r) / 2;
      // 說明放下面；放不下放上面；都放不下就疊在區域裡靠下
      const below = b + h < innerHeight, above = !below && t > h;
      tip.style.top = (below ? b + 30 : above ? t - h : innerHeight - h) + 'px';
      tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, mid - tip.offsetWidth / 2)) + 'px';
      arrow.className = 'ship-arrow' + (below ? ' up' : '');
      arrow.style.left = mid - 11 + 'px';
      arrow.style.top = (below ? b + 4 : above ? t - 26 : innerHeight - h - 24) + 'px';
      arrow.style.display = below || above ? '' : 'none';
    };
    const tm = setInterval(place, 100);
    place();
    if (!aim.done) el.onclick = end;
  });
}
// 亮起區域時擋掉其他地方的點擊（捲動照常）
['click', 'pointerdown', 'mousedown', 'touchstart', 'dblclick'].forEach(ev => document.addEventListener(ev, e => {
  if (!_shipAllow || !document.getElementById('ship-aim')) return;
  if (e.target.closest && e.target.closest(`${_shipAllow}, .ship-skip, #info-modal`)) return;
  e.stopPropagation();
  if (e.cancelable && ev === 'click') e.preventDefault();
}, { capture: true, passive: false }));

const shipWait = ms => new Promise(r => setTimeout(r, ms));
function shipShake() {
  const s = document.querySelector('.battle-panel');
  if (!s) return;
  s.classList.add('ship-shake');
  setTimeout(() => s.classList.remove('ship-shake'), 900);
}
async function shipCastAid() {
  shipFirstAid();
  showSkillCastEffect(SKILLS.nv_firstaid);
  renderTopBar();
  const npc = document.querySelector('.bf-npc[data-npc="irene"]');
  if (npc) npc.classList.add('healed');
  await shipWait(900);
}
function shipCastHeal() {
  const gain = state.maxHp - state.hp;
  shipSet('sail');   // 她醒了：地上的人不見，改成隊友
  shipHealed();
  renderAll();
  if (gain > 0) showPlayerFloat('+' + Math.round(gain), 'heal');
}
/* 帳號裡有別的角色：按了就走；第一次玩要再確認 */
function shipAskSkip() {
  let other = false;
  for (let i = 0; i < MAX_SLOTS; i++) if (String(i) !== String(currentSlot) && localStorage.getItem(getSlotKey(i))) other = true;
  if (other) shipDoSkip();
  else showInfoModal('略過劇情？', ['會直接到冒險者主城，新手裝和隊友艾琳照樣給你。'], { label: '略過', run: 'shipDoSkip()', cancel: '繼續看' });
}
function shipDoSkip() {
  shipClear();
  shipSkip();
  shipScene();
  switchTab('map');
}
/* 戰鬥畫面上方的目標 */
function shipGoalText() {
  if (!shipOn()) return '';
  if (state.tut.s === 'rescue') return '有人倒在地上，點她走過去看看';
  if (state.tut.s === 'fight') return `打倒擋路的寶貝波利　${state.tut.n || 0}／${SHIP_KILLS}`;
  return '';
}
function syncShipBar() {
  const on = !!state && shipOn(), text = on ? shipGoalText() : '';
  document.body.classList.toggle('on-ship', on);
  let el = document.getElementById('ship-bar');
  if (!text) { if (el) el.remove(); return; }
  if (!el) {
    el = shipEl('ship-bar', '', document.querySelector('.battle-panel'));
    el.innerHTML = '<span></span><button type="button" class="ship-skip" onclick="shipAskSkip()">略過劇情</button>';
  }
  const sp = el.firstChild;
  if (sp.textContent !== text) sp.textContent = text;
}
function shipMapPanelHtml() {
  return `<h3 class="panel-title">📍 ${shopEsc(currentMap().name)}</h3>
    <div class="empty-hint">${shopEsc(shipGoalText() || '船快沉了，先想辦法離開這裡。')}</div>
    <div class="empty-hint dim">角色會自己找怪打，血少了也會自己喝藥水。</div>`;
}
