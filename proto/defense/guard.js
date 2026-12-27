/* 保衛戰原型的保護層：在主遊戲任何程式之前執行。
   1. localStorage 換成記憶體複本：讀得到這個瀏覽器原本的存檔，寫入全部留在記憶體，關掉分頁就消失。
   2. 雲端登入資訊不帶進來，並擋掉所有連到別的網站的請求：不會上傳、不會進聊天室、不算線上人數。
   3. DefenseGuard 只是「已經隔離」的記號，框架裡沒有任何東西會真的寫進瀏覽器。 */
(function () {
  if (window.DefenseGuard) return;
  const real = window.localStorage, KEY = 'defense_proto_records';
  window.DefenseGuard = 1;
  const data = new Map();
  for (let i = 0; i < real.length; i++) { const k = real.key(i); if (k !== KEY && !/cloud|tab_lock|token|device_id/i.test(k)) data.set(k, real.getItem(k)); }
  const api = {
    getItem: k => data.has(String(k)) ? data.get(String(k)) : null,
    setItem: (k, v) => { data.set(String(k), String(v)); },
    removeItem: k => { data.delete(String(k)); },
    clear: () => data.clear(),
    key: i => [...data.keys()][i] ?? null,
  };
  const mem = new Proxy(api, {
    get: (t, k) => k === 'length' ? data.size : k in t ? t[k] : data.get(k),
    set: (t, k, v) => { data.set(String(k), String(v)); return true; },
    deleteProperty: (t, k) => { data.delete(String(k)); return true; },
    ownKeys: () => [...data.keys()],
    has: (t, k) => k in t || data.has(k),
    getOwnPropertyDescriptor: (t, k) => data.has(k) ? { value: data.get(k), writable: true, enumerable: true, configurable: true } : undefined,
  });
  Object.defineProperty(window, 'localStorage', { value: mem, configurable: true });
  if (window.localStorage !== mem) throw new Error('存檔隔離失敗，停止載入');
  // 別的分頁正在玩本尊時，它的存檔事件不要傳進來
  window.addEventListener('storage', e => e.stopImmediatePropagation(), true);
  const same = u => { try { return new URL(u, document.baseURI).origin === location.origin; } catch (e) { return false; } };
  const oldFetch = window.fetch.bind(window);
  window.fetch = (u, o) => same(u && u.url || u) && !(o && o.method && o.method !== 'GET') ? oldFetch(u, o) : Promise.reject(new Error('原型不連外'));
  window.WebSocket = function () { throw new Error('原型不連外'); };
  if (navigator.sendBeacon) navigator.sendBeacon = () => true;
})();
