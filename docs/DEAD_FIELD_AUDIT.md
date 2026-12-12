# 寫了沒人讀／讀了沒人寫／沒人呼叫 盤查（第二輪）

2026-12-12。起因：`state._totalInt` 只讀不寫，治癒術與詠唱只算基礎 INT（c4f810748 已修）。

## 處理結果（同日）

- 確定有問題 3 筆：全部修好，聚焦測試 `tools/test_dead_field_fixes.js`。
  - 魔法懲罰：`monsterCastSkillInner` 在黃金蟲卡判定後呼叫 `tryMagicRod()`（照技能說明，任何攻擊技能都算）。
  - 攻速藥水：刪 `data.js` 那份同名函式；`ASPD_POTIONS` 的等級、`excludeJobs` 併進 `getAspdPotionBlockReason`；菠色克的職業清單改看道具 `reqJob`（已含三轉）。
  - 角色替身：`def`／`mdef` 改讀 `defHard`／`mdefHard`。
- 可能有問題：
  - 屬性石製造的定時掉落整段刪除（`bs_enchantedstone` 早已改成鍛造頁解鎖）。
  - 隊友 `_pendingExp`／`_pendingJobExp`、`_buffStatPct`、`_passiveDexBonus`、`hasAspdFlatPassive`、`lastMonsterAttackTime`：刪除。
  - `partySupportCasters`／`casterName`：刪除（隊友輔助走 `withAlly`，`test_party` 全過）。
- 遺留函式：清單內全部刪除。連帶沒人用的 `doToggleMiniMode`／`doToggleMvpMode`、`toggleMiniMode`／`toggleMvpMode`、`miniModeBlockReason`／`mvpModeBlockReason` 也刪；`state.mvpMode`／`miniMode` 已無人讀，預設值與存檔遷移一併拿掉。
- 保留：測試與模擬工具用的 8 支（見文末）。
- 驗證：冒煙 32 項、聚焦測試 14 支全過；瀏覽器開角色、裝備、背包、素質說明、精煉、地圖、自動戰鬥頁無錯誤。

以下為盤查當時的原始紀錄。

## 摘要

| 類別 | 腳本挑出 | 確定有問題 | 可能有問題 | 誤報／遺留可刪 |
|---|---|---|---|---|
| 只讀不寫（`state`／隊友／怪物） | 6 + 怪物 11 | 0 | 1 | 16 |
| 只寫不讀 | 27 | 0 | 4 | 23 |
| 只寫預設值（補充掃描） | 26 | 0 | 2（屬性石） | 24 |
| 沒人呼叫的頂層函式 | 46 | 1 | 2 | 43 |
| 同名函式重複宣告 | 1 | 1 | — | — |
| 順帶發現：讀錯欄位 | — | 1 | — | — |

**確定有問題 3 筆**：

1. 魔法懲罰被動完全沒作用（`tryMagicRod` 沒人呼叫）。
2. 覺醒藥水的等級 40、服事／祭司禁用限制失效（`aspdPotionBlockReason` 被後載的同名函式蓋掉）。
3. 攻城／對戰的角色替身軟防、軟魔防算兩次（`actorProxyDef` 把 `def` 當硬防讀）。

## 做法

- 一次性分析腳本（未進版本紀錄）：去掉註解與字串後，掃 `js/*.js` 全部 76 支。
  - 屬性：`state.x`、`ally.x`、怪物（`m`／`mon`／`target`／`tgt`／`monster`）的讀與寫。
  - 「有人寫」從寬認定：任何接收者的 `.x =`、任何物件字面鍵 `x:`、`['x']`、與 `x` 完全相同的字串。
  - 「有人讀」分兩級：同一組接收者讀過；或任何接收者、任何字串（含 `onclick="..."`）提過。
  - 函式：只算頂層 `function` 宣告（排除立即執行的具名函式），識別字在本體外、任一字串、`index.html` 出現就算有人呼叫；`tools/` 測試用到的另外標註。
  - 補充掃描：所有寫入都是 `false`／`0`／`null`／`[]`／`{}` 卻有人讀的欄位。
- 每筆都人工看過。

**誤報主因**：介面 `onchange` 字串裡直接寫 `state.x=`、`abSet('x', …)` 動態鍵、透過別名讀（`owner.`、`actor.`、`monObj.`、`inst.`、`this.`）、陣列靠 `push` 填、舊存檔清欄位用 `delete`。

**沒涵蓋**：別名太泛的變數（`a`、`p`、`s`）、`state[k]` 動態鍵、巢狀第二層欄位（`state.x.y`）。

## 確定有問題

### 1. 魔法懲罰被動無效

| 項目 | 內容 |
|---|---|
| 欄位 | `state.magicRod`、函式 `tryMagicRod` |
| 寫 | `js/engine.js:1898`（學了 `sa_magicrod` 就設好機率／回 SP／冷卻） |
| 讀 | 只有 `tryMagicRod`（`js/engine.js:5124`），而它全庫沒人呼叫 |
| 歷史 | `git log -S` 只有加入那筆（ec1633521），呼叫從沒接上 |
| 影響 | 賢者點魔法懲罰：被怪物技能打時永遠不會免傷、不回 SP。技能點白花 |
| 建議 | `monsterCastSkillInner` 的黃金蟲卡免疫判定後（約 `js/engine.js:8294`）加 `if (sk.magic && tryMagicRod()) return;`。官方只擋單體魔法，要不要限單體看設計 |

### 2. 覺醒藥水限制失效

| 項目 | 內容 |
|---|---|
| 函式 | `aspdPotionBlockReason` 宣告兩次 |
| 第一份 | `js/data.js:25526`：讀 `ASPD_POTIONS` 表（等級門檻、`excludeJobs`、`onlyJobs`、`onlyJobLines`） |
| 第二份 | `js/engine.js:15061`：轉呼叫 `getAspdPotionBlockReason`，只看道具本身的 `reqLevel`／`reqJob` |
| 生效 | `engine.js` 較晚載入，第二份蓋掉第一份；`ASPD_POTIONS` 表只剩介面拿來列鍵 |
| 實測 | 透過測試工具：服事 Lv50、祭司 Lv99 都能用覺醒藥水（應擋）；任何等級都能用（應要 40） |
| 菠色克藥水 | 道具資料自己有 `reqLevel 85` 與 `reqJob`，結果正確 |
| 影響 | 服事系拿得到攻速藥水；低等角色提早拿到攻速加成 |
| 建議 | 刪 `js/engine.js:15061` 那行，讓 `data.js` 版生效；或把 `ASPD_POTIONS` 規則併進 `getAspdPotionBlockReason`。改完補一支聚焦測試 |

### 3. 角色替身軟防算兩次（順帶發現，不在原三類）

| 項目 | 內容 |
|---|---|
| 欄位 | `state.def`（＝硬防＋軟防）、`state.mdef`（＝硬魔防＋軟魔防） |
| 讀 | `js/actor_battle.js:80`：`def: actor.def, defSoft: actor.defSoft, mdef: actor.mdef, mdefSoft: actor.mdefSoft` |
| 錯在 | 怪物資料的 `def` 是**硬防**（`defOf` 用比例減傷），軟防另讀 `defSoft`。替身的硬防欄放了總和，軟防又加一次 |
| 實測 | 騎士 Lv90、VIT 80：玩家硬防 0／軟防 92 → 替身硬防 92／軟防 92；魔防同樣 0／20 → 20／20 |
| 影響 | 攻城、對戰時打角色替身的傷害偏低（多一層比例減傷，硬防 92 約再減 17%） |
| 建議 | 改成 `def: actor.defHard \|\| 0`、`mdef: actor.mdefHard \|\| 0`。`state.def` 註解說「只留給介面顯示」，其實介面讀的是 `defHard`／`defSoft`，這條讀錯正是它造成的 |

## 可能有問題

| 欄位／函式 | 位置 | 狀況 | 建議 |
|---|---|---|---|
| `state.hasElementalStoneProc`、`elementalStoneChance`、`elementalStoneCooldownSec` | 寫 `js/engine.js:1236-1237`（只歸零）；讀 `js/engine.js:6039-6043` | 沒有任何技能設成 `true`，「定時隨機獲得屬性石」整段是死碼；冷卻欄位從沒寫，永遠用 60 秒 | 確認原本要掛哪個技能；沒有就刪整段 |
| 隊友 `_pendingExp`／`_pendingJobExp` | 寫 `js/engine.js:9689-9690`、`17462-17463`；讀只有 `17377-17378`（抽樣前存起來） | 註解說「抽樣期間的傭兵經驗等一下才發」，但全庫沒有累加也沒有發放 | 確認離線結算時隊友經驗有沒有少發；沒問題就刪 |
| `state._buffStatPct` | 寫 `js/engine.js:1096` | 沒人讀；且寫入時還沒加上全素質 %，日後有人讀會拿到偏小的值 | 刪，或移到加完之後 |
| `state.lastMonsterAttackTime` | 寫 `js/engine.js:17783`、`js/ui.js:10484` | 怪物出手改看各自的 `mon.lastAttackTime`，這欄已無作用 | 刪 |
| `partySupportCasters`、`casterName` | `js/engine.js:10427-10433` | #105「隊友祭司的治療／復活也算數」的施術者名單，沒人用；現在隊友輔助走 `withAlly(… tryAutoCastSupportSkills)` | 實測隊友祭司確實會補血、復活後刪 |

## 誤報／遺留（簡列）

**只讀不寫，誤報**

- `state.broadcastOff`、`showCostume`、`equipWinTab`：寫在介面 `onchange`／`onclick` 字串裡。
- `state.asuraMode`、`asuraSpPct`：透過 `abSet('asuraMode', …)` 動態寫。
- 怪物組的 `classList`、`querySelector`、`getFullYear`、`includes`、`join`、`find`、`filter`、`remove`、`index`：`m`／`target` 在那幾處是網頁元素、日期、陣列，不是怪物。

**只寫不讀，誤報**

- `state.def`、`mdef`：`actor.def` 讀（但讀錯，見確定第 3 筆）。
- `state.guildTax`：`guildTaxPct()` 用 `(st || state).guildTax` 讀。
- `state.trapLootPct`：`owner.trapLootPct` 讀；怪物 `_trapKill`：`monObj._trapKill` 讀。
- `state._falconStrike`：介面 `m._falconStrike` 讀。
- `state.farmMode`、`equipSkin`、`gvgRewardDay`：載入舊存檔時 `delete`。
- 隊友 `inventory`、`allies`：快照必須是空陣列，註解有寫。
- 怪物 `debuffDef`／`debuffMdef`／`debuffFleeEnd`：`inst.` 讀；`noLoot`：`monObj.` 讀；`passive`：寫在怪物資料、`monDef.passive` 讀；`_hp`：`this._hp` 讀；`_bossIdx`：`mon._bossIdx++` 讀；`className`／`innerHTML`／`onclick`：網頁元素。

**只寫不讀，遺留可刪**：`state._passiveDexBonus`、`state.hasAspdFlatPassive`。

**只寫預設值，誤報**：其餘 24 筆都是之後靠 `push`、`[k] =` 填值的陣列或物件（`stripProcs`、`unlockedCraftCategories`、`_skillRaceBonus` 等），或之後才設時間的冷卻欄位。

**沒人呼叫的函式**

- 測試工具在用，保留：`recentBroadcasts`、`wornCostumes`、`playerAilActive`、`activeEquipSets`、`liveEventCurrent`。
- 模擬工具／除錯手動用，保留：`gmtTune`、`setRngSeed`、`dumpSaveLog`。
- 已被別的寫法取代，可刪：
  - 引擎：`getDevotionTargetPct`（改在 `js/engine.js:10486` 直接找）、`setAutoHealHpThreshold`／`setAutoHealSpThreshold`（介面有自己的設定函式）、`getEquippedCard`（註解說還有人用，其實沒有）、`learnSkill`、`equippedWeaponType`、`canSynthesizeOre`、`depositToWarehouseAll`、`withdrawFromWarehouseAll`、`deleteSave`、`hasAnySave`、`gmtPartySize`、`gvgOwnerLabel`（兩個分支回傳相同）、`anyZoneHas`、`actorBattleActive`、`dojoToday`、`getAchievementSummary`、`paperdollWeaponId`。
  - 介面：`closeNoticeModal`、`setBar`、`playPlayerSheet`、`bossModeRow`、`setEncounterMode`、`itemDescParts`、`hideBagTooltip`、`getEquipPanelCollapsed`／`toggleEquipPanel`（連同存檔欄位 `equipPanelCollapsed`）、`onEquipSlotClick`、`statGearSourceTitle`、`statJobSourceTitle`、`statListTitle`、`statPctTitle`、`manualSave`、`setRefineMat`、`doRefineSlot`。
