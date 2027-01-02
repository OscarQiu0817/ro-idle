# tools/

**GitHub 上只留這份說明。** 底下腳本都在根目錄 `.gitignore` 的 `tools/*` 裡，本機開發用、不進版控。

| 檔案 | 用途 |
|---|---|
| `harness.js`、`test.js`、`test_*.js` | Node 機制回歸測試 |
| `check_syntax.js` | 改 `js/data.js` 後查語法 |
| `pack_release.js` | 打包單機 zip |
| `exp_simlib.js`、`measure_exp_*.js`、`tune_exp_100_200.js` | 經驗曲線量測／校準 |

```bash
node tools/test.js
node tools/check_syntax.js
node tools/pack_release.js v1.1
```

## 版本號（選角畫面的「有新版本」提示）

`js/version.js` 的 `GAME_BUILD` 由本機的提交前設定自動寫成提交時間，不要手改。換電腦開發時，在專案根目錄建立 `.git/hooks/pre-commit`（不進版本紀錄）：

```sh
#!/bin/sh
# 每次提交前把時間寫進 js/version.js，選角畫面用它比對網站上的最新版（見 tools/README.md）
# 只動測試站、原型、圖片、工具的提交不換版本，正式版玩家才不會跳更新
# index.html 只增減「原型試玩」連結（整行都是 <a href="proto/…">）也算原型
SKIP='^(beta/|proto/|images/|scripts/|tools/|docs/)'
if ! git diff --cached -U0 -- index.html | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) ' | grep -qvE '^[+-] *<a href="proto/[^"]*">[^<]*</a>.?$'; then SKIP="$SKIP|^index\.html\$"; fi
if ! git diff --cached --name-only | grep -qvE "$SKIP"; then exit 0; fi
NOW=$(date '+%Y-%m-%d %H:%M')
# 最低版本晚於這次的遊戲版本會把所有玩家擋在更新畫面：擋下提交（看要提交的內容，不是工作區）
MIN=$(git show :js/min_build.js | sed -n "s/^const GAME_MIN_BUILD = '\([0-9: -]*\)'.*/\1/p")
if [ -z "$MIN" ]; then
  echo "✗ 提交擋下：讀不到 js/min_build.js 的 GAME_MIN_BUILD" >&2
  exit 1
fi
if expr "x$MIN" \> "x$NOW" >/dev/null; then
  echo "✗ 提交擋下：最低版本 $MIN 晚於這次的遊戲版本 $NOW，所有玩家會被擋住。請把 js/min_build.js 改成 $NOW 或更早" >&2
  exit 1
fi
printf "/* 遊戲版本：提交前由本機 git hook 自動寫入（見 tools/README.md），不要手改 */\nconst GAME_BUILD = '%s';\n" "$NOW" > js/version.js
git add js/version.js
```

再執行 `chmod +x .git/hooks/pre-commit`。最低版本（`js/min_build.js`）晚於這次的遊戲版本時會擋下提交，避免所有玩家被擋在更新畫面。

## 測試站（大改動先上這裡）

網址是正式站後面加 `beta/`。存檔、更新檢查、版本號都跟正式版分開；雲端連測試伺服器 `world-chat-test`（獨立資料庫、一直停機，只有測試帳號能登入；網址加 `#login` 才看得到登入畫面）。

1. `node scripts/make_beta.js`：把目前的程式產生到 `beta/`。
2. 只提交 `beta/` 和新加的圖片，推上去後開測試站確認。圖片是共用的，**改掉現有圖片會直接影響正式版**。
3. 確認沒問題，再提交 `index.html`、`css/`、`js/`，正式版才會更新。

一次性資料匯入腳本已刪；遊戲資料在 `js/` 裡，不必再跑舊工具。
