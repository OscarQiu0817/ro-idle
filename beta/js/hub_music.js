/* 主城音樂切換器（使用者 2026-12-27）：主城配樂可換成各大城市的主題曲。
   只記在這台瀏覽器，不進存檔也不上雲端，所有角色共用。曲號照 MAP_BGM（官方對照表） */
const HUB_BGM_KEY = 'ro_idle_hub_bgm', HUB_BGM_DEFAULT = 'prontera';
const HUB_BGM_CITIES = [
  ['prontera', '普隆德拉'], ['izlude', '依斯魯得島'], ['geffen', '吉芬'], ['payon', '斐揚'], ['morocc', '夢羅克'], ['alberta', '艾爾貝塔'],
  ['aldebaran', '艾爾帕蘭'], ['yuno', '朱諾'], ['comodo', '克魔島'], ['umbala', '汶巴拉'], ['niflheim', '尼芙菲姆'], ['xmas', '薑餅城'],
  ['jawaii', '蜜月島爪哇'], ['einbroch', '艾音布羅克'], ['lighthalzen', '里希塔樂鎮'], ['hugel', '毀葛'], ['rachel', '拉赫'], ['veins', '菲音斯'],
  ['amatsu', '天津町'], ['gonryun', '崑崙'], ['louyang', '龍之城'], ['ayothaya', '哎喲泰雅'], ['moscovia', '莫斯科'], ['brasilis', '巴西'],
  ['dewata', '德瓦他'], ['malaya', '馬來港'], ['mid_camp', '聯盟營區'], ['manuk', '魔怒克'], ['splendide', '史波浪壯麗'], ['dicastes01', '艾爾迪卡斯特'],
  ['mora', '穆拉村'], ['malangdo', '綿綿島'], ['eclage', '埃克拉珠'], ['verus04', '貝魯茲考古地'], ['harboro1', '洛克理奇岩嶺'], ['lasagna', '羅札納'],
].filter(c => typeof MAP_BGM !== 'undefined' && MAP_BGM[c[0]]);

function hubBgmCity() {
  let id = null;
  try { id = localStorage.getItem(HUB_BGM_KEY); } catch (e) { /* 讀不到就用預設 */ }
  return HUB_BGM_CITIES.find(c => c[0] === id) || HUB_BGM_CITIES.find(c => c[0] === HUB_BGM_DEFAULT);
}
function applyHubBgm() {
  const city = hubBgmCity(); if (!city) return;   // 沒載入曲目表
  const [id, name] = city;
  MAP_BGM[HUB_TOWN] = MAP_BGM[id];
  const btn = typeof document !== 'undefined' && document.getElementById('btn-hub-bgm');
  if (btn) btn.textContent = `🎶 主城音樂：${name}`;
}
function setHubBgm(id) {
  try { if (id === HUB_BGM_DEFAULT) localStorage.removeItem(HUB_BGM_KEY); else localStorage.setItem(HUB_BGM_KEY, id); }
  catch (e) { showToast('這個瀏覽器不能儲存設定，音樂沒有換。'); return; }
  applyHubBgm();
  renderHubBgm();
  playMapMusic(mapMusicUrl(HUB_TOWN));   // 不在主城也先放來聽，關掉視窗就換回目前地圖的音樂
}
function renderHubBgm() {
  const now = hubBgmCity()[0], note = state && state.muted ? '目前是靜音，取消靜音後才聽得到。' : '點一下就換，會馬上播放。';
  document.getElementById('hub-bgm-body').innerHTML = `<p class="hub-bgm-note">${note}設定只存在這台裝置，所有角色共用。</p>
    <div class="hub-bgm-list">${HUB_BGM_CITIES.map(([id, name]) => `<button class="${id === now ? 'on' : ''}" aria-pressed="${id === now}" onclick="setHubBgm('${id}')">${name}${id === HUB_BGM_DEFAULT ? '<small>預設</small>' : ''}</button>`).join('')}</div>`;
}
function openHubBgm() { renderHubBgm(); document.getElementById('hub-bgm-modal').classList.remove('hidden'); }
function closeHubBgm() {
  document.getElementById('hub-bgm-modal').classList.add('hidden');
  if (state) playMapMusic();
}
applyHubBgm();
