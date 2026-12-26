/* 局外成長：遠征等級、天賦、難度、最佳紀錄。只存在這台瀏覽器，跟主遊戲存檔和雲端都沒有關係。 */
(function (G) {
'use strict';
const KEY = 'ro_exped_meta', MAX_LV = 30;
const TREE = {
  power: { name: '力量', color: '#d8574a', list: { dmg: ['利刃', 5, .03, l => `全部傷害 +${3 * l}%`], crit: ['精準', 3, .02, l => `暴擊率 +${2 * l}%`], aspd: ['連擊', 3, .04, l => `普攻速度 +${4 * l}%`], boss: ['獵王', 3, .05, l => `對首領與精英傷害 +${5 * l}%`], area: ['震盪', 2, .05, l => `範圍 +${5 * l}%`] } },
  guard: { name: '生存', color: '#3f9a5a', list: { hp: ['體魄', 5, .04, l => `最大 HP +${4 * l}%`], dr: ['堅韌', 4, .015, l => `受到的傷害 −${(1.5 * l).toFixed(1)}%`], regen: ['再生', 3, .001, l => `每秒回復 +${(.1 * l).toFixed(1)}% HP`], flee: ['身法', 2, .015, l => `迴避 +${(1.5 * l).toFixed(1)}%`], revive: ['不屈', 1, 1, () => '每場復活一次（要先在生存投入 10 點）'] } },
  scout: { name: '探索', color: '#4a7ad0', list: { pick: ['磁石', 3, 12, l => `拾取範圍 +${12 * l}`], speed: ['輕足', 3, .03, l => `移動速度 +${3 * l}%`], gold: ['尋寶', 3, .08, l => `金幣 +${8 * l}%`], exp: ['求知', 4, .04, l => `場內經驗 +${4 * l}%`], startGold: ['盤纏', 2, 10, l => `開場帶 ${10 * l} 金幣`] } },
};
const DIFFS = [
  { id: 'easy', name: '簡單', hp: .62, atk: .55, exp: .8 }, { id: 'normal', name: '普通', hp: 1, atk: 1, exp: 1 },
  { id: 'hard', name: '困難', hp: 1.35, atk: 1.25, exp: 1.4, need: 'normal' }, { id: 'hell', name: '惡夢', hp: 1.8, atk: 1.5, exp: 1.9, need: 'hard' },
];
const blank = () => ({ lv: 1, exp: 0, talents: {}, runs: 0, clears: {}, best: {}, diff: 'easy', job: 'ranger' });
let M = blank(); try { M = Object.assign(M, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { M = blank(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(M)); } catch (e) { /* 存不了就只有這次 */ } };
const need = lv => 70 + lv * 45;
const spent = b => Object.keys(b ? TREE[b].list : {}).reduce((a, k) => a + (M.talents[k] || 0), 0);
const allSpent = () => Object.keys(TREE).reduce((a, b) => a + spent(b), 0);
const points = () => M.lv - 1 - allSpent();
const unlocked = d => !d.need || !!M.clears[d.need];
const canAdd = (b, k) => points() > 0 && (M.talents[k] || 0) < TREE[b].list[k][1] && (k !== 'revive' || spent(b) >= 10);
function bonus() { const o = {}; for (const b in TREE) for (const k in TREE[b].list) if (M.talents[k]) o[k] = TREE[b].list[k][2] * M.talents[k]; return o; }
/* 結算：倒下也拿得到，打得越遠越多 */
function settle(R, diff) {
  const got = Math.round((R.kills * .09 + R.t / 4500 + R.bossIdx * 45 + (R.win ? 220 : 0)) * diff.exp), from = { lv: M.lv, exp: M.exp };
  M.exp += got; M.runs++; while (M.lv < MAX_LV && M.exp >= need(M.lv)) { M.exp -= need(M.lv); M.lv++; } if (M.lv >= MAX_LV) M.exp = 0;
  const sec = Math.floor(R.t / 1000), k = R.pathId + ':' + diff.id, b = M.best[k], rec = { boss: R.bossIdx, sec, win: R.win, kills: R.kills };
  const better = !b || rec.boss > b.boss || (rec.boss === b.boss && (R.win ? sec < b.sec : sec > b.sec)); if (better) M.best[k] = rec;
  let open = null; if (R.win && !M.clears[diff.id]) { M.clears[diff.id] = 1; open = DIFFS.find(d => d.need === diff.id) || null; }
  save(); return { got, from, up: M.lv - from.lv, better, open };
}
G.ExpMeta = { get data() { return M; }, TREE, DIFFS, MAX_LV, need, points, spent, unlocked, canAdd, bonus, settle, save,
  add(b, k) { if (!canAdd(b, k)) return false; M.talents[k] = (M.talents[k] || 0) + 1; save(); return true; }, reset() { M.talents = {}; save(); } };
})(window);
