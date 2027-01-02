/* 產生測試站 beta/：node scripts/make_beta.js
   先上測試站確認，再正式上線（流程見 tools/README.md）。
   - 只複製 index.html、css、index.html 直接載入的 js；圖、音樂、紙娃娃資料用正式站的（<base href="../">）
   - 存檔的鍵一律加 beta: 前綴，跟正式版分開；標題畫面可以把正式版角色複製過來（只讀，不帶雲端登入）
   - 更新檢查改看 beta/js/ 自己的版本，正式版玩家不會跳更新
   - 雲端連測試伺服器（world-chat tools/test-env.mjs），帳號跟正式站分開，只有名單上的測試帳號能登入 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'beta');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), s); };

fs.rmSync(OUT, { recursive: true, force: true });
let html = read('index.html');
const scripts = [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]);
const styles = [...html.matchAll(/<link rel="stylesheet" href="(css\/[^"]+)"/g)].map(m => m[1]);

const pad = n => String(n).padStart(2, '0'), d = new Date();
const build = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
// 還沒在正式站開放的內容，測試站打開
// 測試伺服器，人機驗證用官方的測試金鑰
const CLOUD = s => s.replaceAll('https://world-chat.oq-ro-idle', 'https://world-chat-test.oq-ro-idle').replaceAll('0x4AAAAAAFqwdmZg7-wjGQnZ', '1x00000000000000000000AA');
const OPEN = { 'js/world_boss.js': ['const WB_OPEN_AT = Date.UTC(2027, 0, 3, 16);', 'const WB_OPEN_AT = 0;'] };   // '檔名': ['關著的那行', '打開的那行']
const src = f => {
  const s = read(f), o = OPEN[f];
  if (o && s.split(o[0]).length !== 2) throw new Error(f + ' 找不到：' + o[0]);
  return CLOUD(o ? s.replace(o[0], o[1]) : s);
};
scripts.forEach(f => write(f, f === 'js/version.js' ? `const GAME_BUILD = '${build}';\n`
  : src(f).replace(/(['"`])js\/(version|min_build|patch_notes)\.js/g, '$1beta/js/$2.js')));
styles.forEach(f => write(f, read(f).replace(/url\((['"]?)\.\.\//g, 'url($1../../')));

// 聊天室程式也用測試站自己的一份
const chats = ['chat/game-world-chat.js', 'chat/client/world-chat.js'];
chats.forEach(f => write(f, CLOUD(read(f))));

// 在瀏覽器裡跑，要排在所有遊戲程式前面
function shim() {
  const P = 'beta:', S = Storage.prototype, raw = { get: S.getItem, set: S.setItem, del: S.removeItem };
  S.getItem = function (k) { return raw.get.call(this, P + k); };
  S.setItem = function (k, v) { raw.set.call(this, P + k, v); };
  S.removeItem = function (k) { raw.del.call(this, P + k); };
  S.clear = function () { Object.keys(this).filter(k => k.startsWith(P)).forEach(k => raw.del.call(this, k)); };
  // 別的分頁寫入：正式版的不理，測試站的把前綴拿掉再送
  window.addEventListener('storage', e => {
    if (e._beta || !e.key) return;
    e.stopImmediatePropagation();
    if (!e.key.startsWith(P)) return;
    const n = new StorageEvent('storage', { key: e.key.slice(P.length), oldValue: e.oldValue, newValue: e.newValue });
    n._beta = true;
    window.dispatchEvent(n);
  }, true);
  // 雲端登入、裝置編號不複製：測試站不能寫到正式帳號
  const SKIP = /^ro_idle_(cloud|device_id|save_owner|offline_save|tab_lock|feedback_guest|auto_update|resume_slot|save_log|patch_seen)/;
  window.betaCopy = () => {
    const keys = Object.keys(localStorage).filter(k => /^ro/.test(k) && !SKIP.test(k));
    if (!keys.some(k => k.startsWith('ro_idle_save_slot_'))) { alert('這台裝置上沒有正式版的角色。'); return; }
    if (localStorage.getItem('ro_idle_cloud')) { alert('請先在測試站登出雲端帳號再複製。'); return; }
    if (!confirm('把這台裝置上正式版的角色複製到測試站？\n測試站現有的角色會被蓋掉，正式版不受影響。')) return;
    const data = keys.map(k => [k, raw.get.call(localStorage, k)]);
    localStorage.clear();
    try { data.forEach(([k, v]) => localStorage.setItem(k, v)); } catch (e) { localStorage.clear(); alert('瀏覽器的儲存空間不夠，沒有複製。'); return; }
    location.reload();
  };
}
const badge = `<style>
#beta-bar { position: fixed; left: 50%; bottom: 0; z-index: 99999; transform: translateX(-50%); opacity: .85; display: flex; align-items: center; gap: 8px; padding: 2px 10px; border-radius: 8px 8px 0 0; background: #b3261e; color: #fff; font: 12px 'Noto Sans TC', sans-serif; pointer-events: none; white-space: nowrap; }
#beta-bar button { display: none; padding: 6px 10px; border: 0; border-radius: 5px; background: #fff; color: #b3261e; font: inherit; font-weight: 700; pointer-events: auto; cursor: pointer; }
body:has(#screen-title.active) #beta-bar button { display: block; }
</style>
<div id="beta-bar">測試站<button type="button" onclick="betaCopy()">複製正式版角色</button></div>`;
const once = (a, b) => { if (html.split(a).length !== 2) throw new Error('index.html 找不到：' + a); html = html.replace(a, () => b); };
once('<meta charset="UTF-8">', `<meta charset="UTF-8">\n<base href="../">\n<meta name="robots" content="noindex">\n<script>(${shim})();</script>`);
once('<title>', '<title>【測試站】');
once('</body>', badge + '\n</body>');
once("from './chat/game-world-chat.js'", "from './beta/chat/game-world-chat.js'");
html = html.replace(/(<script src=")js\//g, '$1beta/js/').replace(/(<link rel="stylesheet" href=")css\//g, '$1beta/css/');
write('index.html', html);
console.log(`beta/：${scripts.length} 個程式、${styles.length} 個樣式，版本 ${build}`);
