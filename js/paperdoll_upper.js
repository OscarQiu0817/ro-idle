/* 轉生一轉的身體（使用者 2026-12-06：官方轉生後的一轉是 1 號身體顏色）。
   圖由 scripts/gen_upper_paperdoll.py 產生，矩形與動作沿用原本的一轉圖層，只換圖檔：
   body/<職業>_h/<性別> 與朝上的 n/body/<職業>_h/<性別>（朝上的原圖層用到才載入，所以用取值函式現查）。 */
(function (P) {
  if (!P) return;
  const JOBS = ['novice', 'swordsman', 'mage', 'archer', 'acolyte', 'merchant', 'thief'];
  const cache = {};
  JOBS.forEach(job => ['male', 'female'].forEach(g => ['', 'n/'].forEach(pre => {
    const key = pre + 'body/' + job + '_h/' + g, base = pre + 'body/' + job + '/' + g;
    const src = 'images/paperdoll/' + (pre ? 'north/' : '') + 'body_' + job + '_h_' + g + '.png';
    Object.defineProperty(P.clip, key, { enumerable: false, get: () => P.clip[base] });
    Object.defineProperty(P.img, key, { enumerable: false, get: () => {
      const b = P.img[base];
      if (!b) return undefined;
      if (!cache[key] || cache[key].f !== b.f) cache[key] = { src: src, f: b.f };
      return cache[key];
    } });
  })));
})(window.PAPERDOLL);
/* 轉生過、現在是一轉（含轉生初心者）就換成轉生顏色的身體；沒有這套圖的職業照舊 */
function paperdollUpperBody(parts, who) {
  if (!parts || !parts.length || !who || !(who.rebirthCount > 0)) return parts;
  const m = /^body\/([a-z]+)\/(male|female)$/.exec(parts[0]);
  if (!m) return parts;
  const jd = typeof JOB_TREE !== 'undefined' && JOB_TREE[who.jobId];
  if (!jd || jd.tier > 1) return parts;
  const key = 'body/' + m[1] + '_h/' + m[2];
  if (window.PAPERDOLL.clip[key]) parts[0] = key;
  return parts;
}
