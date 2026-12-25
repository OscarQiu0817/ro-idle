/* 紙娃娃（身體／頭／頭飾／武器分層疊加）的共用繪製函式。
   只讀 window.PAPERDOLL（js/paperdoll_layers.js），不碰遊戲狀態與 DOM，
   所以 ui.js 與 proto/combat1d/demo.html 都能用。
   跟目前角色狀態有關的（paperdollParts、syncPaperdoll…）留在 ui.js。 */

const PAPERDOLL_HEAD_SLOTS = ['head_bottom', 'head_mid', 'head_top'];

/* 官方圖檔缺格補圖（使用者 2026-11-23）：女刺客拿短劍揮擊（slash）前 4 格起手，官方 act 標 -1 沒畫短劍，
   第 5 格短劍才突然出現。補上第 5 格那把短劍（圖集第 1 張），握在右拳、刀身橫在身前；
   位置由 8 方向裡有畫的那幾格（act 82）跟身體錨點的相對距離推出來，逐格看過。
   格式：{ 圖層 key: { 動作: { 第幾格: [圖集序號, x, y, 翻面] } } }，只補原本是空的格子 */
const PAPERDOLL_FILL = {
  'weapon/assassin/female/dagger': { slash: { 0: [1, 8, -35, 0], 1: [1, 13, -37, 0], 2: [1, 17, -38, 0], 3: [1, 7, -36, 0] } },
};
/* 整格改寫（使用者 2026-11-23）：女刺客拿斧頭、單手劍揮擊的起手 4 格，官方畫的是頭右邊一塊 9×8 的小碎片、離手很遠，
   看起來像飄在空中。改成跟短劍一樣把第 5 格那把武器（圖集第 2 張）握在右拳 */
const PAPERDOLL_SET = {
  'weapon/assassin/female/axe1': { slash: { 0: [2, 8, -35, 0], 1: [2, 13, -37, 0], 2: [2, 17, -38, 0], 3: [2, 7, -36, 0] } },
  'weapon/assassin/female/sword1': { slash: { 0: [2, 8, -35, 0], 1: [2, 13, -37, 0], 2: [2, 17, -38, 0], 3: [2, 7, -36, 0] } },
  /* 十字斬首者（女）起手是右手舉在頭右邊（姿勢跟女刺客不同）：短劍（官方空的）、斧頭（官方一小塊）握在舉起的拳頭；單手劍官方本來就對 */
  'weapon/guillotinecross/female/dagger': { slash: { 0: [1, 23, -60, 0], 1: [1, 29, -65, 0], 2: [1, 32, -65, 0], 3: [1, 18, -62, 0] } },
  'weapon/guillotinecross/female/axe1': { slash: { 0: [2, 29, -66, 0], 1: [2, 35, -71, 0], 2: [2, 38, -71, 0], 3: [2, 24, -68, 0] } },
};
(function applyPaperdollFill(P) {
  if (!P || !P.clip) return;
  /* 刀光改成獨立圖層「<武器 key>/glow」（js/paperdoll_glow.js，官方 _검광 整段）：
     舊轉檔把刀光第一張接在武器圖層後面（有的座標還錯），照 glowTrim（武器本身每格圖層數）切掉 */
  Object.entries(P.glowTrim || {}).forEach(([key, acts]) => {
    const c = P.clip[key];
    if (!c) return;
    Object.entries(acts).forEach(([act, counts]) => {
      (c[act] || []).forEach((f, i) => { if (f[2] && counts[i] != null && f[2].length > counts[i] * 4) f[2] = f[2].slice(0, counts[i] * 4); });
    });
  });
  const apply = (table, force) => Object.entries(table).forEach(([key, acts]) => {
    const c = P.clip[key];
    if (!c) return;
    Object.entries(acts).forEach(([act, frames]) => {
      const list = c[act];
      if (!list) return;
      Object.entries(frames).forEach(([i, layer]) => {
        const f = list[i];
        if (f && (force || !f[2] || !f[2].length)) f[2] = layer.slice();
      });
    });
  });
  apply(PAPERDOLL_FILL, false);
  apply(PAPERDOLL_SET, true);
})(typeof window !== 'undefined' ? window.PAPERDOLL : null);
/* 有刀光的武器，緊接在武器後面多畫一層刀光 */
function pdWithGlow(parts) {
  const clip = window.PAPERDOLL && window.PAPERDOLL.clip;
  if (!clip || !parts) return parts;
  let out = null;
  for (let i = 0; i < parts.length; i++) {
    if (out) out.push(parts[i]);
    const g = parts[i] && parts[i].indexOf('weapon/') === 0 && clip[parts[i] + '/glow'] ? parts[i] + '/glow' : null;
    if (g && parts[i + 1] !== g) { if (!out) out = parts.slice(0, i + 1); out.push(g); }
  }
  return out || parts;
}
const _pdImg = {};

function paperdollImage(id) {
  let im = _pdImg[id];
  if (im) return im;
  // 盾牌圖層用到才載（paperdollShieldLoad）：還沒載到先回一張「沒載完」的空圖，載失敗當作載完（不畫）
  if (!window.PAPERDOLL.img[id]) return { complete: pdShieldFailed(id), naturalWidth: 0, _stub: 1 };
  im = new Image();
  // 圖層路徑相對於遊戲根目錄；不在根目錄的頁面（試玩頁）設 window.PAPERDOLL_BASE
  // 下載失敗就隔一下重抓，不然那一層永遠畫不出來（使用者 2026-12-25）
  const src = (window.PAPERDOLL_BASE || '') + window.PAPERDOLL.img[id].src;
  let tries = 0;
  im.onerror = () => { if (++tries <= 6) setTimeout(() => { im.src = src + '?r=' + tries; }, 500 * tries); };
  im.src = src;
  _pdImg[id] = im;
  return im;
}
/* 朝上（背面）動作 idle_n／walk_n：圖層在 n/<原 key>（scripts/gen_paperdoll_north.py），用到才載入 */
/* 坐下（五個方向 sit、sit_se、sit_s、sit_ne、sit_n）：圖層在 sit/<原 key>；
   斜向站立、走路（idle_se、idle_ne、walk_se、walk_ne）：圖層在 d/<原 key>。
   兩組都由 scripts/gen_paperdoll_dirs.py 產生，同樣用到才載入 */
/* 攻擊朝向（attack／slash／atk88／ready 加 _se、_s、_ne、_n，ready_s 是原本就有的側面待機）：圖層在 a/<原 key> */
const PD_ATK_RE = /^(attack|slash|atk88|ready)_(se|s|ne|n)$/;
function pdPrefix(act) {
  if (!act) return '';
  if (act !== 'ready_s' && PD_ATK_RE.test(act)) return 'a/';
  if (act === 'sit' || act.indexOf('sit_') === 0) return 'sit/';
  if (act.slice(-3) === '_se' || act.slice(-3) === '_ne') return 'd/';
  if (act.slice(-2) === '_n') return 'n/';
  return '';
}
function pdKey(part, act) {
  const pre = pdPrefix(act);
  return pre && part.indexOf(pre) !== 0 ? pre + part : part;
}
// 去掉 n/、sit/，拿回原本的圖層 key
function pdBaseKey(part) {
  for (const pre of ['n/', 'sit/', 'd/', 'a/']) if (part.indexOf(pre) === 0) return part.slice(pre.length);
  return part;
}
// 前綴 → 檔案資料夾、載完的旗標
const PD_DIR_SETS = { 'sit/': { dir: 'js/paperdoll_sit/', flag: 'PAPERDOLL_SIT' }, 'd/': { dir: 'js/paperdoll_d/', flag: 'PAPERDOLL_D' },
  'a/': { dir: 'js/paperdoll_a/', flag: 'PAPERDOLL_A' } };
const _pdDirPending = {};
function paperdollDirFile(part) {
  const p = part.split('/');
  return p[0] === 'hat' ? 'hat_' + p[1] : p[0] === 'robe' ? 'robe_' + p[1] : 'core';
}
function paperdollDirLoadFile(pre, name) {
  const set = PD_DIR_SETS[pre];
  if ((window[set.flag] && window[set.flag][name]) || _pdDirPending[pre + name] || typeof document === 'undefined') return;
  _pdDirPending[pre + name] = 1;
  const s = document.createElement('script');
  s.src = (window.PAPERDOLL_BASE || '') + set.dir + name + '.js';
  s.onerror = () => { (window[set.flag] = window[set.flag] || {})[name] = 'fail'; };
  document.head.appendChild(s);
}
/* 這組圖層能不能畫這個前綴（sit/、d/）的動作：身體要有圖；其他圖層的檔案還沒載完就先去載、回 false。
   檔案載完了還是沒有（例如那頂頭飾官方沒有這個方向的圖）就略過那一層 */
function paperdollDirReady(parts, pre) {
  const pd = window.PAPERDOLL;
  const set = PD_DIR_SETS[pre];
  if (!pd || !set || !parts || !parts.length) return false;
  let ok = true;
  for (const p of parts) {
    if (pd.clip[pre + p]) continue;
    const f = paperdollDirFile(p);
    if (!(window[set.flag] && window[set.flag][f])) { paperdollDirLoadFile(pre, f); ok = false; }
  }
  return ok && !!pd.clip[pre + parts[0]];
}
function paperdollSitReady(parts) { return paperdollDirReady(parts, 'sit/'); }
function paperdollDiagReady(parts) { return paperdollDirReady(parts, 'd/'); }
function paperdollAtkReady(parts) { return paperdollDirReady(parts, 'a/'); }
const _pdNorthPending = {};
function paperdollNorthLoadFile(name) {
  if ((window.PAPERDOLL_N && window.PAPERDOLL_N[name]) || _pdNorthPending[name] || typeof document === 'undefined') return;
  _pdNorthPending[name] = 1;
  const s = document.createElement('script');
  s.src = (window.PAPERDOLL_BASE || '') + 'js/paperdoll_n/' + name + '.js';
  s.onerror = () => { (window.PAPERDOLL_N = window.PAPERDOLL_N || {})[name] = 'fail'; };
  document.head.appendChild(s);
}
// 這組圖層每一層都有朝上的圖才回 true；缺的先去載（披肩跟著披肩檔一起來）
function paperdollNorthReady(parts) {
  const pd = window.PAPERDOLL;
  if (!pd || !parts) return false;
  let ok = true;
  for (const p of parts) {
    if (pd.clip['n/' + p]) continue;
    ok = false;
    if (p.indexOf('hat/') === 0) paperdollNorthLoadFile('hat_' + p.split('/')[1]);
    else if (p.indexOf('shield/') === 0) paperdollShieldLoad(p);   // 盾牌檔裡就有朝上的
    else if (p.indexOf('robe/') !== 0) paperdollNorthLoadFile('core');
  }
  return ok;
}
function paperdollFrame(part, act, fi) {
  part = pdKey(part, act);
  const seq = window.PAPERDOLL.clip[part] && window.PAPERDOLL.clip[part][act];
  if (!seq || !seq.length) return null;
  const fr = seq[Math.min(fi, seq.length - 1)];
  return part.indexOf('hat/') >= 0 ? pdDropHidden(fr) : fr;
}
/* 官方把背面看不到的頭飾（花葉、眼鏡、面具…共 52 種外觀）往下推 150～300px 當作藏起來，照畫會飄在腳下（使用者 2026-12-19）。
   離頭部錨點太遠的圖層直接拿掉；正常頭飾（含飄在旁邊的服飾）中心最遠 109px */
const PD_HIDDEN_OFFSET = 130;
function pdDropHidden(fr) {
  if (fr.checked) return fr;
  fr.checked = true;
  const flat = fr[2];
  for (let i = flat.length - 4; i >= 0; i -= 4) {
    if (Math.abs(flat[i + 2] - fr[1]) > PD_HIDDEN_OFFSET) flat.splice(i, 4);
  }
  return fr;
}
function paperdollFrameCount(part, act) {
  part = pdKey(part, act);
  const seq = window.PAPERDOLL.clip[part] && window.PAPERDOLL.clip[part][act];
  return seq ? seq.length : 0;
}
// 這個職業自己沒有這種武器的紙娃娃時，外觀改播短劍。頭盔照常疊。
function visualWeaponCat(job, gender, cat) {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.clip || !cat || cat === 'bare') return cat || 'bare';
  // 女劍士的雙手劍圖層是空的，外觀改用同一職業的單手劍。
  if (job === 'swordsman' && gender === 'female' && cat === 'sword2') cat = 'sword1';
  if (pd.clip['weapon/' + job + '/' + gender + '/' + cat]) return cat;
  if (pd.clip['weapon/' + job + '/' + gender + '/dagger']) return 'dagger';
  return cat;
}
/* 武器圖層：本職沒有就沿 JOB_TREE 往上找母職的。cat 是 aspdCategoryOf 的武器類別。 */
function paperdollWeaponPartFor(job, gender, cat) {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.clip) return null;
  cat = visualWeaponCat(job, gender, cat);
  if (!cat || cat === 'bare') return null;
  const seen = {};
  let j = job;
  while (j && !seen[j]) {
    seen[j] = 1;
    const id = 'weapon/' + j + '/' + gender + '/' + cat;
    if (pd.clip[id]) return id;
    const node = (typeof JOB_TREE !== 'undefined') && JOB_TREE[j];
    j = node && node.parent;
  }
  return null;
}
/* 盾牌圖層（scripts/gen_shield_paperdoll.py）。itemId 是遊戲道具 id；外觀照官方道具編號（imgId）查 P.shieldView。
   本職沒有圖就沿 JOB_TREE 往上找母職的；同職業沒有這個外觀就往下找（鏡盾→盾→圓盾→護盾）。
   圖層檔用到才載，回傳的 key 還沒載完時照樣放進清單（畫的時候當作沒載完，載完自然畫出來）。 */
const _pdShieldState = {};
function pdShieldFile(part) { return part.replace(/^n\//, '').split('/').slice(1).join('_'); }
function pdShieldFailed(id) { return id.indexOf('shield/') >= 0 && _pdShieldState[pdShieldFile(id)] === 'fail'; }
function paperdollShieldLoad(part) {
  const name = pdShieldFile(part);
  if (_pdShieldState[name] || window.PAPERDOLL.clip[part] || typeof document === 'undefined' || !document.head) return;
  _pdShieldState[name] = 'loading';
  const s = document.createElement('script');
  s.src = (window.PAPERDOLL_BASE || '') + 'js/paperdoll_shield/' + name + '.js';
  s.onload = () => { _pdShieldState[name] = 'ok'; };
  s.onerror = () => { _pdShieldState[name] = 'fail'; };
  document.head.appendChild(s);
}
// 盾牌道具 → 外觀 1～4；不是盾牌（雙持的副手武器）或沒有外觀回 0
function paperdollShieldView(itemId) {
  const pd = window.PAPERDOLL;
  const it = itemId && typeof ITEMS !== 'undefined' && ITEMS[itemId];
  if (!pd || !pd.shieldView || !it || it.type !== 'armor') return 0;
  return pd.shieldView[String(it.imgId)] || 0;
}
function paperdollShieldPartFor(job, gender, view, noLoad) {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.shieldHas || !view || !job || /_mount$/.test(job)) return null;   // 騎乘的盾牌圖沒有
  const seen = {};
  let j = job.replace(/_h$/, '');
  while (j && !seen[j]) {
    seen[j] = 1;
    const has = pd.shieldHas[j + '/' + gender];
    if (has) {
      let v = view;
      while (v > 1 && has.indexOf(String(v)) < 0) v--;
      if (has.indexOf(String(v)) >= 0) {
        const part = 'shield/' + j + '/' + gender + '/' + v;
        if (pdShieldFailed(part)) return null;
        if (!noLoad) paperdollShieldLoad(part);
        return part;
      }
    }
    const node = (typeof JOB_TREE !== 'undefined') && JOB_TREE[j];
    j = node && node.parent;
  }
  return null;
}
/* 假人、虛擬對手隨機拿盾：單手武器、這個職業（或母職）有盾牌圖才拿，約一半機率，外觀在官方有圖的裡面挑。
   亂數由外觀本身（髮型、髮色…）推出，不多抽呼叫端的亂數，免得名字、髮型跟著變 */
const PAPERDOLL_ONE_HAND = { sword1: 1, dagger: 1, axe1: 1, mace: 1, spear1: 1, rod1: 1, book: 1, bare: 1 };
function paperdollRandomShieldView(look) {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.shieldHas || !look || !PAPERDOLL_ONE_HAND[look.weaponCat || 'bare']) return 0;
  const g = look.gender === 'female' ? 'female' : 'male';
  const part = paperdollShieldPartFor(look.job, g, 4, true);
  if (!part) return 0;
  let h = 7;
  for (const c of look.job + g + look.hairStyle + '/' + look.hairColor + '/' + look.weaponCat) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  if (h % 2) return 0;
  const has = pd.shieldHas[part.split('/').slice(1, 3).join('/')] || '1';
  return +has[(h >>> 1) % has.length];
}
function equipRefItem(who, slot) {
  const ref = who && who.equip && who.equip[slot];
  if (ref && who.instances && who.instances[ref]) return who.instances[ref].item;
  return ref || null;
}
/* 由外觀參數組圖層清單（身體一定在第一層）。
   look = { job, gender, hairStyle, hairColor, hatViews: [view…], weaponCat, shieldView（盾牌外觀 1～4，可省） }
   job 是圖層用的職業名（已套 SPRITE_ALIAS）；身體圖層不存在時回 null。 */
function paperdollPartsFor(look) {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.clip || !look) return null;
  const gender = look.gender === 'female' ? 'female' : 'male';
  const body = 'body/' + look.job + '/' + gender;
  if (!pd.clip[body]) return null;
  const parts = [body];
  const style = look.hairStyle || 9;
  const color = look.hairColor != null ? look.hairColor : 5;
  const keyed = 'head/' + gender + '/' + (style | 0) + '/' + (color | 0);
  const plain = 'head/' + gender;
  if (pd.clip[keyed]) parts.push(keyed);
  else if (pd.clip[plain]) parts.push(plain);
  for (const view of look.hatViews || []) {
    const hat = view && 'hat/' + view + '/' + gender;
    if (hat && pd.clip[hat]) parts.push(hat);
  }
  const weapon = paperdollWeaponPartFor(look.job, gender, look.weaponCat);
  if (weapon) parts.push(weapon);
  const shield = paperdollShieldPartFor(look.job, gender, look.shieldView);
  if (shield) parts.push(shield);   // 朝上畫在身體後面，其他在前面（見 drawPaperdollFrame）
  if (look.robe && pd.clip[look.robe]) parts.push(look.robe);   // 披肩服飾（畫在身體後面，見 drawPaperdollFrame）
  return parts;
}
/* 隊友等「別人」的外觀：who 帶 jobId／gender／hairStyle／hairColor／equip（可含 instances）。 */
function paperdollLookParts(who) {
  const look = paperdollLookOf(who);
  if (!look) return null;
  const parts = paperdollPartsFor(look);
  return typeof paperdollUpperBody === 'function' ? paperdollUpperBody(parts, who) : parts;   // 轉生一轉換色（js/paperdoll_upper.js）
}
/* 角色 → 精簡外觀（paperdollPartsFor 吃的格式）。主城真人假人把這份送給聊天室伺服器（js/fake_players.js hubSendLook） */
function paperdollLookOf(who) {
  const pd = window.PAPERDOLL;
  if (!pd || !pd.clip || !who) return null;
  const job = (typeof SPRITE_ALIAS !== 'undefined' && SPRITE_ALIAS[who.jobId]) || who.jobId || 'novice';
  const hatViews = [];
  if (pd.view && typeof ITEMS !== 'undefined') {
    for (let s = 0; s < PAPERDOLL_HEAD_SLOTS.length; s++) {
      const itemId = equipRefItem(who, PAPERDOLL_HEAD_SLOTS[s]);
      const it = itemId && ITEMS[itemId];
      hatViews.push((it && pd.view[String(it.imgId)]) || 0);
    }
  }
  if (typeof costumeApplyViews === 'function') {   // 隊友的頭部服飾
    // 要傳副本：沒穿服飾時會原樣回傳同一個陣列，下一行清空就把頭飾一起清掉（選角畫面、隊友沒頭飾，使用者 2026-11-26）
    const v = costumeApplyViews(hatViews.slice(), who);
    hatViews.length = 0; v.forEach(x => hatViews.push(x));
  }
  let weaponCat = 'bare';
  try {
    const wid = equipRefItem(who, 'weapon');
    weaponCat = (typeof aspdCategoryOf === 'function' && aspdCategoryOf(wid)) || 'bare';
  } catch (e) { weaponCat = 'bare'; }
  const g = who.gender === 'female' ? 'female' : 'male';
  const look = who.riding && pd.clip['body/' + job + '_mount/' + g] ? job + '_mount' : job;   // 隊友租了大嘴鳥
  const robe = typeof costumeRobePart === 'function' ? costumeRobePart(who, look, g) : null;
  const shieldView = paperdollShieldView(equipRefItem(who, 'shield'));
  return { job: look, gender: g, hairStyle: who.hairStyle, hairColor: who.hairColor, hatViews, weaponCat, shieldView, robe, cart: typeof cartStyleOf === 'function' ? cartStyleOf(who) : 0 };
}
function paperdollAlign(part, body, fr) {
  // 通用武器檔沒有錨點，圖層座標已經跟身體同一個原點。
  const k = pdBaseKey(part);
  if ((k.indexOf('weapon/') === 0 || k.indexOf('robe/') === 0 || k.indexOf('shield/') === 0) && !fr[0] && !fr[1]) return [0, 0];
  return [body[0] - fr[0], body[1] - fr[1]];
}
function paperdollExpand(part, fr, ox, oy, box) {
  const rects = window.PAPERDOLL.img[part].f;
  const flat = fr[2];
  for (let i = 0; i < flat.length; i += 4) {
    const r = rects[flat[i]];
    const w = r[2], h = r[3];
    const cx = ox + flat[i + 1], cy = oy + flat[i + 2];
    box.minX = Math.min(box.minX, cx - w / 2);
    box.minY = Math.min(box.minY, cy - h / 2);
    box.maxX = Math.max(box.maxX, cx + w / 2);
    box.maxY = Math.max(box.maxY, cy + h / 2);
  }
}
/* 已載入的方向動作（a/、d/、n/、sit/）：動作名清單；paperdollDirCount 是載了幾個圖層（變多就要重算畫布） */
const PD_PRES = ['a/', 'd/', 'n/', 'sit/'];
function paperdollDirCount(parts) {
  const clip = window.PAPERDOLL.clip;
  let n = 0;
  for (const pre of PD_PRES) for (const p of parts) if (clip[pre + p]) n++;
  return n;
}
/* 掃過所有動作的所有格，算出畫布大小與腳底位置（原點＝身體錨點）。
   方向動作（八方向攻擊、坐下…）也要算進去：以前只看原本的動作，往旁邊、往上揮的武器超出畫布被切掉，
   看起來像武器不見（長槍最多切 44px，使用者 2026-12-18）。
   回傳 { minX, minY, width, height, idleH（身體待機高）, feet（腳底到畫布頂）, base（只看原本動作的框，在畫布上的位置） } */
function paperdollBounds(parts) {
  parts = pdWithGlow(parts);
  const empty = () => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  const all = empty();
  const idle = empty();
  const bodyIdle = empty();
  const acts = Object.keys(window.PAPERDOLL.delay || {});
  const scan = (act, all) => {
    const n = paperdollFrameCount(parts[0], act);
    for (let fi = 0; fi < n; fi++) {
      const body = paperdollFrame(parts[0], act, fi);
      if (!body) continue;
      const boxes = act === 'idle' && fi === 0 ? [all, idle] : [all];
      boxes.forEach(box => paperdollExpand(pdKey(parts[0], act), body, 0, 0, box));
      if (act === 'idle' && fi === 0) paperdollExpand(parts[0], body, 0, 0, bodyIdle);
      for (let p = 1; p < parts.length; p++) {
        const fr = paperdollFrame(parts[p], act, fi);
        if (!fr) continue;
        const aligned = paperdollAlign(parts[p], body, fr);
        boxes.forEach(box => paperdollExpand(pdKey(parts[p], act), fr, aligned[0], aligned[1], box));
      }
    }
  };
  acts.forEach(act => scan(act, all));
  const base = Object.assign({}, all);
  for (const pre of PD_PRES) {
    for (const act of Object.keys(window.PAPERDOLL.clip[pre + parts[0]] || {})) if (pdPrefix(act) === pre) scan(act, all);
  }
  // 盾牌圖層可能還沒載到（用到才載）：多留一點邊，載到後最多凸出身體約 7px
  const pad = parts.some(p => p.indexOf('shield/') === 0 && !window.PAPERDOLL.clip[p]) ? 8 : 2;
  const minX = Math.floor(all.minX) - pad;
  const minY = Math.floor(all.minY) - pad;
  const bodyH = isFinite(bodyIdle.maxY) ? (bodyIdle.maxY - bodyIdle.minY) : (idle.maxY - idle.minY);
  return {
    minX, minY,
    width: Math.max(1, Math.ceil(all.maxX) + pad - minX),
    height: Math.max(1, Math.ceil(all.maxY) + pad - minY),
    idleH: Math.max(1, bodyH),
    feet: idle.maxY - minY,
    base: { x: base.minX - pad - minX, y: base.minY - pad - minY, w: base.maxX - base.minX + pad * 2, h: base.maxY - base.minY + pad * 2 },
  };
}
function drawPaperdollLayers(ctx, part, fr, ox, oy) {
  const meta = window.PAPERDOLL.img[part];
  const im = paperdollImage(part);
  if (!im.complete || !im.naturalWidth || !meta) return false;
  const rects = meta.f;
  const flat = fr[2];
  for (let i = 0; i < flat.length; i += 4) {
    const r = rects[flat[i]];
    const w = r[2], h = r[3];
    ctx.save();
    ctx.translate(ox + flat[i + 1], oy + flat[i + 2]);
    if (flat[i + 3]) ctx.scale(-1, 1);
    ctx.drawImage(im, r[0], r[1], w, h, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  return true;
}
/* 畫一整格（身體＋各圖層）。(ox, oy) 是身體錨點在畫布上的位置。
   回傳 null＝這個動作沒有這格；否則 { ready }，ready=false 代表有圖層還沒載完。 */
function drawPaperdollFrame(ctx, parts, act, n, ox, oy) {
  const pre = pdPrefix(act);
  // 背面（朝北、東北，含坐下）：披肩畫在身體前面、盾牌在後面
  const north = !!act && (act.slice(-2) === '_n' || act.slice(-3) === '_ne');
  if (pre) {
    parts = parts.map(p => pdKey(p, act));
    // 坐下、斜向：沒有這個方向圖的圖層（檔案載完還是沒有）略過，不擋整個角色
    if (pre !== 'n/') parts = parts.filter((p, i) => i === 0 || window.PAPERDOLL.clip[p]);
  } else parts = pdWithGlow(parts);   // 朝上、坐下、斜向沒有刀光圖層
  const body = paperdollFrame(parts[0], act, n);
  if (!body) return null;
  let ready = true;
  for (let p = 0; p < parts.length; p++) {
    const im = paperdollImage(parts[p]);
    if (im._stub ? !im.complete : (!im.complete || !im.naturalWidth)) ready = false;
  }
  const layer = p => {
    const fr = paperdollFrame(parts[p], act, n);
    if (!fr) return;
    const aligned = paperdollAlign(parts[p], body, fr);
    drawPaperdollLayers(ctx, parts[p], fr, ox + aligned[0], oy + aligned[1]);
  };
  // 披肩：正面、側面在身體後面；朝上（背面）在身體前面
  // 盾牌反過來：官方用戶端（roBrowser 照抄）朝西、西北、北、東北畫在身體後面，其餘在前面；這裡只有朝南、朝東（側面）、朝北
  const behind = p => {
    const k = pdBaseKey(parts[p]);
    return k.indexOf('shield/') === 0 ? north : (!north && k.indexOf('robe/') === 0);
  };
  const im0 = paperdollImage(parts[0]);
  if (!im0.complete || !im0.naturalWidth) return { ready: false };
  for (let p = 1; p < parts.length; p++) if (behind(p)) layer(p);
  drawPaperdollLayers(ctx, parts[0], body, ox, oy);
  for (let p = 1; p < parts.length; p++) if (!behind(p)) layer(p);
  return { ready };
}
/* 攻速比整段動作快時，把揮擊壓進這一次的攻擊間隔。
   一格最快約 16ms，再短就丟掉前面的出手，只留收招那幾格。 */
function paperdollSwingTiming(act, n, intervalMs) {
  const native = (window.PAPERDOLL.delay && window.PAPERDOLL.delay[act]) || 90;
  const interval = Math.max(1, intervalMs || n * native);
  const full = n * native;
  if (interval >= full) return { from: 0, delay: native, once: full };
  const minMs = 16;
  let count = n;
  let delay = interval / count;
  if (delay < minMs) {
    count = Math.max(1, Math.floor(interval / minMs));
    delay = interval / count;
  }
  return { from: n - count, delay: delay, once: count * delay };
}
