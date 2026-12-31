/* 賣給商店的價格全部打折（使用者 2026-12-20：錢賺太快，一律 ×0.5、不出現小數）。
   道具資料裡的 sell 仍是官方價；要放在所有會新增道具、或拿 sell 算買價的檔案之後，買價才不受影響。
   原本賣得掉的最少 1z。 */
const SHOP_SELL_RATE = 0.5;
(function applyShopSellRate() {
  new Set(Object.values(ITEMS)).forEach(it => {   // 同一個物件可能掛在兩個代號上，只打一次折
    if (it && !(it.sell > 0)) it.sell = 0;   // 有幾種資料裡沒寫賣價
    else if (it) it.sell = Math.max(1, Math.floor(it.sell * SHOP_SELL_RATE));
  });
})();
