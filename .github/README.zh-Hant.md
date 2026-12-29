<div align="center">

<picture>
<source media="(prefers-reduced-motion: reduce)" srcset="media/opening-zh-Hant.png">
<img src="media/opening-zh-Hant.gif" alt="MotionPad Studio：說出點子，做成用腳玩的遊戲。工具牆上的八張紙條，隨著扳手一下一下轉動，變成一張地墊" width="100%">
</picture>

<h1>MotionPad Studio</h1>

<p><b>讓你的 AI 代理人做出用腳玩的地墊網頁遊戲、試玩、檢查，再交給你一個已簽章的遊戲包。</b></p>

<p>
<a href="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml/badge.svg"></a>
<a href="../LICENSE"><img alt="licence: Apache-2.0" src="https://img.shields.io/badge/licence-Apache--2.0-green"></a>
<img alt="Node 24 or newer" src="https://img.shields.io/badge/node-%E2%89%A5%2024-339933">
<img alt="works with Claude Code · Codex" src="https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex-d97757">
</p>

<p><a href="../README.md">English</a> · <b>繁體中文</b> · <a href="README.zh-Hans.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>

<img src="media/hero.jpg" alt="五款範例遊戲的封面：霓虹九宮格、滑水道、燈火小徑、熔岩跳格、踏踏小車隊，以及 Studio 為手機掃碼開的 QR Code 頁" width="100%">

</div>

**MotionPad Studio** 是一套讓程式代理人（Claude Code、Codex）製作網頁遊戲的工具，遊戲用腳踩 3x3 地墊來玩。你說明想要的遊戲；代理人用範本（純 WebGL、three.js 或 Godot 4）建立專案，在無頭瀏覽器裡試玩，依遊戲 App 套用的規則檢查，最後匯出已簽章的 `.mpsg` 遊戲包。遊戲只透過 `window.MotionPad` 讀取地墊；在電腦上由鍵盤代替地墊。需要你出面的步驟（用手機掃描、輸入通行碼），Studio 會在你的瀏覽器開一個頁面並等你。

Studio 沒有帳號，工具本身不收集任何資料，也不連任何伺服器（唯一的例外是你自己執行的 `npm install`：`create --kit webgl-3d` 會下載 three.js）。你到發佈服務（例如 [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/)）上傳遊戲包時，那個服務會收到遊戲包與你的帳號。

## 直接給 AI agent 的提示詞

把下面的提示詞一次一段貼給你的程式設計 agent（Claude Code、Codex，或任何能執行指令的 agent）。角括號裡的部分換成你自己的點子。

**1. 安裝並開始做遊戲**

```text
幫我安裝 MotionPad Studio，並開始做一款地墊遊戲。
1. 確認 Node.js 是 24 以上的版本。不夠的話告訴我怎麼升級，不要自己裝。
2. 先問我，我同意後執行 `npm install -g motionpad-studio`。失敗的話停下來問我怎麼做；不要改裝進這個資料夾，也不要改用 npx。
3. 執行 `mpstudio doctor`（Windows 上用 `mpstudio.cmd doctor`），用白話告訴我這台電腦缺什麼。
4. 在這個資料夾執行 `mpstudio init . --mcp`，然後照它印出的下一步做。
5. 讀 `mpstudio skill motionpad-game` 的輸出並照著做。在這個資料夾裡開一個新資料夾做遊戲：<你的點子，例如「兩個人比賽踩掉落下來的星星」>。最多問我三個問題，做出第一個能玩的版本，打開給我看。
不要替我輸入任何通行碼，也不要上傳任何東西。
```

**2. 在已經有遊戲的資料夾接著做**（已安裝 Studio）

```text
這個資料夾是 MotionPad 地墊遊戲。執行 `mpstudio init .` 把規則接上，再讀 `mpstudio skill motionpad-game` 接著做。
```

**3. 把已經做好的遊戲帶進來**（已安裝 Studio）

```text
我在 <資料夾> 已經有一款網頁遊戲。請在副本上動手，不要改原本的檔案。執行 `mpstudio doctor`，再讀 `mpstudio skill adapt-game` 並照著做：改任何東西之前，先告訴我缺什麼，並問我哪些動作一定要留著。
```

**4. 完成並在手機上試玩**

```text
檢查這個遊戲，修好沒過的地方，然後匯出簽好章的遊戲包。如果某一步需要我（通行碼或掃 QR 碼），打開那個頁面並告訴我要做什麼。完成後告訴我檔案在哪裡，以及怎麼放到我的手機上。
```

**5. 讓遊戲自動演示**（已安裝 Studio）

```text
這個資料夾是 MotionPad 地墊遊戲。請替它加上自動演示：沒有人踩的時候，遊戲自己開始、玩得好好的，一局結束自己再來，讓別人看得出來怎麼玩。先執行 `mpstudio doctor`；Studio 比 0.4.0 舊的話，停下來告訴我怎麼更新。接著讀 `mpstudio skill motionpad-game attract.md` 並照著做。真的有人玩的時候，什麼都不能變。最後給我看它自己玩的畫面、給我一個可以自己看的網址，並告訴我你改了什麼。不要上傳任何東西。
```

過程中用你自己的話說想要什麼就可以。下面是一些例子，以及它們會帶出什麼：

| 你說 | 發生什麼事 |
|---|---|
| 「兩個人玩：一個跑、一個跳，用 three.js。」 | `mat-game-design` 選好版面與每位玩家的位置名稱；`webgl-game` 用 `webgl-3d` 範本來做。另一條路是 Godot 4（`godot-game`）。 |
| 「玩家老是踩不到格子。」 | `technique-picker` 從清單裡提出容錯與放寬時間窗的做法，把選擇記在 `DESIGN-CHOICES.md`，然後再跑一次 `playtest`。 |
| 「加一個標題畫面和關卡選單，要能用腳踩著選。」 | 選單由隊長操作（App 指定的那位，沒有指定時是第一個踩的人），也可以用手觸控；範本已附選單模組。 |
| 「加音樂。」 | `game-audio` 準備不會干擾地墊的聲音；`check --session-audio` 會量測遊戲播出的所有聲音。 |
| 「做好了嗎？」 | `check` 做靜態掃描、每種地墊版面各跑一次無頭試玩，並量測聲音；代理人會引用 PASS，或逐項列出發現與該怎麼辦。 |
| 「讓大家看看怎麼玩。」 | 在預覽裡玩，按「留下剛才 10 秒」；或讓 `video` 錄電腦玩家玩的一段；AI 也能把好幾段剪成一支小預告。預覽影片放在 `game.json` 旁邊，`export` 會放一份到遊戲包旁邊，上架時和遊戲包分開上傳。 |
| 「讓它自己玩給別人看。」 | 遊戲多一種自動演示的模式：跳過選單，一局結束自己再來，由 Studio 的電腦玩家踩遊戲指出的格子（`motionpad-game` 的 `attract.md`）；用範本做的新遊戲一開始就有。你沒有自己做預覽影片時，`export` 會從自動演示錄一支。 |
| 「匯出。」 | `export` 建置、檢查並簽章出 `<id>.mpsg`。如果它說 `waiting-for-person`，代理人會告訴你頁面要你做什麼，然後等你。 |
| 「我想在手機上試。」 | `pair` 開一個掃描頁；裝有 MotionPad Play 的 Android 手機掃描後，下載遊戲包一次。 |
| 「我不會寫程式，現在進度怎樣？」 | `dashboard` 開一個唯讀頁面，顯示專案、地墊、結果與教學。 |

## 安裝

需要 Node.js 24 以上，以及 Google Chrome（或用 `MPSTUDIO_BROWSER` 指向 Chrome／Chromium 執行檔），供 `check`、`playtest` 與 `export` 使用。只有 Godot 遊戲才需要 Godot 4.7 與它的網頁匯出範本。

套件在 npm 的公開登錄上，名稱是 `motionpad-studio`，所以一行就能安裝，不需要 npm 帳號，也不需要 Git：

```sh
npm install -g motionpad-studio
mpstudio doctor      # 這台電腦有什麼、缺什麼
mpstudio init .      # 在遊戲資料夾裡：把你的代理人接上技能（加 --mcp 接上 MCP 伺服器）
```

同一行也能升級到最新版（或用 `npm install -g motionpad-studio@latest`）。GitHub 上的每次發版也附上一個固定檔名的套件檔，給連不到 npm 登錄的電腦，或想留住某個特定檔案時用：`npm install -g https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.tgz` 安裝最新版，`releases/download/v<版本>/motionpad-studio.tgz` 是指定版本。`npx -y -p motionpad-studio mpstudio <指令>` 只用來不安裝、臨時跑一次指令，例如決定要不要安裝之前先跑 `doctor`。不要這樣做遊戲：經過 npx 的每個指令都比較慢，而且 `mpstudio-mcp` 不在 PATH 上，`init --mcp` 寫的伺服器設定啟動不了。

從 clone 安裝（也是要修改 Studio 本身的方式；需要 Git）：

```sh
git clone https://github.com/genius-gh/MotionPad-Studio
cd MotionPad-Studio
npm ci
npm link             # 把 mpstudio 與 mpstudio-mcp 放進 PATH；不執行的話請用 node <clone>/src/cli/mpstudio.mjs
```

在 Windows 的 PowerShell 裡請打 `mpstudio.cmd`：PowerShell 會先選到 `mpstudio.ps1`，而 Windows 預設不允許執行指令碼。

技能隨工具一起安裝，版本相同：代理人用 `mpstudio skill <名稱>` 讀（`mpstudio skill` 會列出全部），所以沒有任何東西指向升級後會搬家的資料夾。`mpstudio init` 把這條規則寫進遊戲資料夾的 `AGENTS.md`，放在只由它管理的兩行 `motionpad` 標記之間，並寫一個匯入它的 `CLAUDE.md`；加上 `--mcp` 時，還會在資料夾的 `.mcp.json`（Claude Code）與 `.codex/config.toml`（Codex）加上 MCP 伺服器，和原有的伺服器並列。你自己在這些檔案裡寫的內容不會被動到；`mpstudio init --remove` 會把 Studio 的部分拿掉。在 clone 裡，[`AGENTS.md`](../AGENTS.md) 會把代理人指向同一套技能。對 Claude Code 或 Codex，`plugin/` 資料夾把技能與 MCP 伺服器打包在一起；[`plugin/README.md`](../plugin/README.md) 說明如何從 clone 載入，以及哪些驗證過、哪些沒有。

這個 repo 也是 Claude Code 與 Codex 的外掛市集（marketplace），代理人不必知道 clone 的路徑就能取得技能與 MCP 伺服器設定。外掛裡沒有工具本身：它的伺服器設定是從 PATH 啟動 `mpstudio-mcp`，所以工具也要照上面安裝。

```sh
claude plugin marketplace add genius-gh/MotionPad-Studio      # Claude Code
claude plugin install motionpad-studio@motionpad-studio
codex plugin marketplace add genius-gh/MotionPad-Studio       # Codex
codex plugin add motionpad-studio@motionpad-studio
```

每次發版只調高一個版本號，就是 `package.json` 的那個，外掛的設定檔照抄它。Claude Code 只在這個號碼變了時更新外掛：執行 `claude plugin marketplace update motionpad-studio` 與 `claude plugin update motionpad-studio@motionpad-studio`，或在 `/plugin` 裡替這個市集打開自動更新（預設是關的）。Codex 執行 `codex plugin marketplace upgrade motionpad-studio`。工具用 `npm install -g motionpad-studio@latest` 更新（從發版檔安裝的，再執行一次同一行 `npm install -g`）；clone 則用 `git pull` 與 `npm ci`。遊戲專案用 `mpstudio upgrade <dir>` 更新：它先列出計畫，加上 `--apply` 才寫入，而且不會覆蓋你改過的檔案。`mpstudio doctor` 會說工具、技能、專案哪一層落後；[CHANGELOG.md](../CHANGELOG.md) 寫每版改了什麼、舊專案要怎麼改。

## 在 Claude 或 ChatGPT 桌面版裡使用

接上一次之後，App 裡的 AI 就能自己建置、檢查、預覽和匯出：工具在你的電腦上執行，你不用輸入指令。兩種做法都適用 Windows 與 macOS；每一步、怎麼移除與更新，還有目前在真的 App 裡確認到哪裡，都寫在 [docs/mcp.md](../docs/mcp.md)。電腦上要有 Google Chrome。

- **Claude**：下載 [motionpad-studio.mcpb](https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.mcpb)，按兩下打開，選一個放遊戲的資料夾。不用裝 Node.js（只有 3D 範本要）。接著在 Cowork 或 Code 開一個任務，選同一個資料夾：一般聊天只能建置、檢查、預覽和匯出已經在那裡的遊戲，不能寫遊戲。看有沒有接上：**+ > Connectors** 裡有 MotionPad Studio。移除：**Settings > Desktop app > Extensions** 的 **Uninstall**。更新：重新下載，照同樣方式安裝。
- **ChatGPT**：先裝 Node.js 24 以上，執行一次 `npm install -g motionpad-studio`。在 **Settings > MCP servers > Add server** 選 **STDIO**，指令填 `mpstudio-mcp`，參數填 `--root` 和放遊戲的資料夾的完整路徑，儲存後按 **Restart**。接著把那個資料夾當成專案打開。看有沒有接上：輸入 `/mcp` 會列出來。移除：在同一頁刪掉。更新：`npm install -g motionpad-studio@latest`。

然後說：

```text
請使用 MotionPad Studio 的工具。先讀技能 motionpad-game，再和我一起在新資料夾裡做一款地墊遊戲：<你的點子>。最多問我三個問題，做出第一個能玩的版本，打開給我看。工具就在這台電腦上執行：不要請我執行指令或腳本。不要替我輸入任何通行碼，也不要上傳任何東西。
```

**接著做已有的遊戲：**

```text
請使用 MotionPad Studio 的工具。資料夾 <遊戲資料夾> 是一款 MotionPad 地墊遊戲。先對它執行工具 init，讀技能 motionpad-game，再執行工具 status，告訴我遊戲做到哪裡，然後和我接著做。工具就在這台電腦上執行：不要請我執行指令或腳本。不要替我輸入任何通行碼，也不要上傳任何東西。
```

## 一個資料夾、多個 agent

多個 agent（Claude Code、Codex，或同一個 agent 開好幾個工作階段）可以在同一個資料夾裡各做一款遊戲。照下面這樣設定：

- **工具只裝一次，裝在全域**（`npm install -g motionpad-studio`），每個 agent 才會跑同一個版本、同一套檢查與技能。每款遊戲各裝一份的話，同一個問題可能在一款遊戲被擋下、在另一款被放過；裝在共用資料夾的話，那裡就多了 `package.json` 與 `node_modules`（見下面）。
- **每個 agent 有自己的遊戲資料夾**，例如一個 agent 用 `mpstudio create racer`、另一個用 `mpstudio create puzzle`，並告訴每個 agent 只動自己的資料夾。Studio 不會替你把它們隔開：`mpstudio init . --mcp` 加在共用資料夾的 MCP 伺服器，碰得到裡面每一款遊戲。
- **共用資料夾不放 `package.json` 與 `node_modules`**，也不要在那裡執行 `npm install`。Node 與 Studio 的建置會到遊戲的上層資料夾找套件，所以遊戲用到卻沒列出的套件，在這台電腦上會從共用資料夾找到，換一台電腦就建置失敗。而且共用資料夾有 `package.json` 時，在沒有自己 `package.json` 的遊戲資料夾執行 `npm install`，會裝進共用資料夾。
- **確認每個 agent 都一樣。** 請每個 agent 執行下面三個指令；每個 agent 的三項結果都要相同：

```sh
command -v mpstudio            # 同一個路徑（macOS 與 Linux 的 shell）
mpstudio doctor                # 同樣的第一行 studio-version: mpstudio <版本>
mpstudio status <它的遊戲>     # 同樣的 author key: present, fingerprint <...> 那一行
```

Node 的版本管理工具可能讓每個 Node 版本各有自己的全域套件，用另一個 Node 版本啟動的 agent 就可能跑到另一份 Studio：`doctor` 的 `node:` 那一行也要比對。作者金鑰放在你的家目錄，所以在這台電腦上以你的身分執行的 agent 都用同一把金鑰簽章，所有遊戲都出自同一位作者。在容器裡、用另一個家目錄，或 `MPSTUDIO_KEY_DIR` 指向別處的 agent，找不到這把金鑰，第一次 `export` 會自己建一把新的：它的遊戲就變成另一位作者的。金鑰建好之後，第三項在簽章前就看得出來。每個 agent 都還顯示 `author key: none` 時，先由一個 agent 建好金鑰（`mpstudio keygen`，或它的第一次 `export`），再請每個 agent 重跑第三項，之後其他 agent 才匯出。還沒有遊戲時，`mpstudio key show` 會印出同樣的指紋。

## 快速開始

```sh
mpstudio create my-game --kit webgl-2d --title "My Game"   # 範本：webgl-2d、webgl-3d、godot
mpstudio tags --group kind             # 選一個類型，把它的 id 寫進 my-game/game.json 的 "tags"，例如 ["arcade"]
mpstudio preview my-game --open        # 試玩；鍵盤 Q W E / A S D / Z X C 是 1 到 9 格
mpstudio playtest my-game              # 一次無頭試玩，並存下截圖
mpstudio check my-game                 # 必須以 PASS 結束
mpstudio export my-game                # 簽章出 my-game/my-game.mpsg
mpstudio pair my-game/my-game.mpsg     # 開一個給手機掃的 QR code 頁面
```

如果你還沒有作者金鑰，第一次 `export` 會替你建一把，沒有通行碼，並請你備份。已存在的 `.mpsg` 不會被覆蓋（下一個檔名是 `my-game-2.mpsg`）。

## 運作方式

一個點子在幾分鐘內變成可玩的雛形，然後反覆迴圈，直到檢查通過。

| 步驟 | 執行什麼 | 得到什麼 |
|---|---|---|
| 點子 | `mat-game-design`、`technique-picker` | 一種版面，和簡短的設計筆記：小遊戲一份（`DESIGN-CHOICES.md`），大一點的兩份（再加 `CONCEPT.md`） |
| 雛形 | `create`、`build`、`preview` | 一個用鍵盤就能玩的遊戲 |
| 試玩 | `playtest` | 在指定遊戲狀態下的截圖 |
| 檢查 | `check` | 靜態掃描、每種版面各一次無頭試玩、聲音量測 |
| 匯出 | `export` | 已簽章的 `.mpsg`，寫出前先用匯入端的規則讀回一次 |

地墊是 3x3 方陣的九格，用腳踩，一次可供一到八人同玩；版面把格子分配給各玩家，遊戲透過 `window.MotionPad` 看到踩踏以及是誰踩的。遊戲包、版面，以及 `game.json` 裡的 `players` 設定見 [docs/game-package.md](../docs/game-package.md)。

電腦上通過不等於手機上通過：桌面瀏覽器不是手機的網頁檢視，而且全程沒有用到真正的地墊。技能會要求代理人每次都這樣說明。

## 需要你的地方

- **用手機掃描**，用於 `pair`（以及 `preview --sensor`，那時手機充當地墊）。Studio 會開一個有 QR code 的頁面並等待。
- **通行碼**，只有在你的作者金鑰設了通行碼時才需要。你在瀏覽器開出的頁面輸入；它不會經過代理人。
- **備份金鑰。** `mpstudio key backup` 會開一個頁面，你在上面設一組備份通行碼，瀏覽器會下載加密的備份（也可以在終端機執行 `mpstudio key export <file>`）。這一步由你自己做：代理人看不到通行碼也拿不到檔案。匯出完成後，完成頁也有「備份金鑰」按鈕；金鑰還沒有通行碼時，另有「設定通行碼」。金鑰遺失的話，已分享出去的遊戲就無法以同一位作者的身分更新。
- **發佈。** Studio 不會上傳。請自己把 `.mpsg` 上傳到發佈服務（例如 MotionPad Plaza），或用 `pair` 在裝有 MotionPad Play 的 Android 手機上試玩。

<p align="center"><img src="media/person-steps.jpg" alt="Studio 為人開啟的三個頁面：有 QR code 的掃描頁、通行碼頁，以及列出兩條後續路徑的完成頁（範例數值）" width="100%"></p>

代理人也能發動金鑰的步驟（`key protect`、`key unprotect`、`key backup`、`key import`、`keygen --force`）：Studio 會開一個頁面，讓你輸入通行碼、選備份檔或確認，代理人只拿到結果。在你自己的終端機執行時，同樣的指令改在終端機問你。設了 `CI` 環境變數時，這些步驟和其他要人在頁面上操作的步驟都會立刻拒絕。要用一次通行碼簽好幾款遊戲，執行 `mpstudio export <dir> <dir>...`（或 MCP 工具 `export_many`）：一個頁面列出每一款，只問一次。

## 指令

| 指令 | 作用 |
|---|---|
| `create` · `build` · `clean` | 由範本建立新專案；打包（或 Godot 匯出）到 `dist/`；移除建置產物。 |
| `preview` · `playtest` | 在瀏覽器試玩；一次無頭試玩並截圖（`--shots` 可指定狀態）。 |
| `check` · `verify` · `review` | 完整檢查；用匯入端的規則讀遊戲包；讀審查報告檔。 |
| `status` · `doctor` · `tags` · `listing` · `history` | 專案進度；這台電腦的狀況；標籤清單；上架文字草稿；已記錄的匯出。 |
| `video` | 上架用的預覽影片：錄電腦玩家玩的一段、在預覽裡按按鈕留下你自己玩的 10 秒，或把好幾段剪在一起、加上標題。 |
| `export` · `pair` | 簽章遊戲包；一次性提供給手機。需要人的時候會開一個頁面。 |
| `keygen` · `key` | 作者金鑰。`key backup`、`protect`、`unprotect`、`export`、`import` 在終端機會直接問，代理人執行時則開頁面。 |
| `dashboard` · `mcp` | 唯讀頁面；stdio MCP 伺服器。 |
| `init` · `skill` | 把資料夾接上技能（加 `--mcp` 也接上 MCP 伺服器）；印出一份技能。 |

所有選項、結束碼與限制：[docs/commands.md](../docs/commands.md)。

## 搭配 AI 代理人使用

- **技能**（`skills/`）：代理人用 `mpstudio skill <名稱>` 讀的純文字檔，入口是 `motionpad-game`。內容涵蓋設計、把已經做好的遊戲帶進來、畫面風格、各技術路線、聲音、試玩與檢查、匯出，並說明每一步用哪個工具。有沒有外掛都能用。
- **MCP**（`src/mcp/`）：同一組工具走 stdio，包含 `export`、`pair`、`dashboard`、`keygen`、`key_show`、`init` 與 `skill`。`mpstudio init --mcp` 把它加進遊戲資料夾。需要人的工具會回答 `waiting-for-person`，等你說完成了，代理人再呼叫 `handoff_status`。見 [docs/mcp.md](../docs/mcp.md)。
- **不能在你的電腦上執行指令的 AI**（聊天視窗，或 shell 在別處的桌面 App）可以透過 MCP 伺服器工作，伺服器就跑在你的電腦上：[給它看的說明](../skills/motionpad-game/references/no-shell.md)寫了怎麼替 Claude 桌面版接一次，接不了時也有三個雙擊就能執行的腳本。把那一頁給你的 AI 就行。
- **外掛**（`plugin/`）：兩者一起打包給 Claude Code 與 Codex，用「安裝」一節各自的兩行指令安裝，或從 clone 載入。

專案是受信任的輸入：建置時會執行它的腳本。不要讓代理人去碰你沒寫過、沒讀過的專案。

## 範例

[`examples/`](../examples/README.md) 有五個完成的遊戲，各有自己的 README（附上可以對代理人說的話，是為 README 改寫過的範例）與 `DESIGN-CHOICES.md`。用 `mpstudio build examples/<name>` 建置。五款都已在 [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/) 公開，遊戲頁在瀏覽器裡執行，由鍵盤代替地墊；要用腳在地墊上玩，請用在手機上玩 Plaza 遊戲的 App：MotionPad Play（[Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play)、[App Store](https://apps.apple.com/app/id6847628737)）。

<table>
<tr>
<td width="33%"><a href="../examples/neon-grid/"><img src="media/example-neon-grid.jpg" alt="霓虹九宮格：光圈在九宮格亮起的格子上收攏" width="100%"></a><br><b>Neon Grid</b>：單人節奏遊戲，用九個格子（three.js）。<br><a href="https://motionpad-plaza.genius-gh.com/games/u3seyx2bmlorwgrglyj7obngev">在 Plaza 試玩</a></td>
<td width="33%"><a href="../examples/water-slide/"><img src="media/example-water-slide.jpg" alt="滑水道：兩位玩家站在水道上的泳圈旁" width="100%"></a><br><b>Water Slide</b>：二到四人一起推一個泳圈（three.js）。<br><a href="https://motionpad-plaza.genius-gh.com/games/vt4st5dndmtvojqqriuocspdde">在 Plaza 試玩</a></td>
<td width="33%"><a href="../examples/lantern-trail/"><img src="media/example-lantern-trail.jpg" alt="燈火小徑：兩位英雄在夜晚的森林" width="100%"></a><br><b>Lantern Trail</b>：合作橫向捲軸（WebGL 2D）。<br><a href="https://motionpad-plaza.genius-gh.com/games/ccj42vlsfpu7ulomi2xds2kiyi">在 Plaza 試玩</a></td>
</tr>
<tr>
<td width="33%"><a href="../examples/lava-hop/"><img src="media/example-lava-hop.jpg" alt="熔岩跳格：選擇難度與棋盤大小" width="100%"></a><br><b>Lava Hop</b>：在會碎裂的石板上跳格（Godot 4）。<br><a href="https://motionpad-plaza.genius-gh.com/games/giejvqlskhm6tqgxl2up2bwxbt">在 Plaza 試玩</a></td>
<td width="33%"><a href="../examples/pedal-pals/"><img src="media/example-pedal-pals.jpg" alt="踏踏小車隊：為小車競速選賽道" width="100%"></a><br><b>Pedal Pals</b>：左右腳交替踩，騎動小車（Godot 4）。<br><a href="https://motionpad-plaza.genius-gh.com/games/pco6avod7u3rh23cehju5rpi2b">在 Plaza 試玩</a></td>
<td width="33%"></td>
</tr>
</table>

## 文件

| 頁面 | 內容 |
|---|---|
| [docs/commands.md](../docs/commands.md) | 每個指令、選項、限制與結束碼 |
| [docs/game-package.md](../docs/game-package.md) | 遊戲包、地墊、版面，以及 `game.json` 的玩家數 |
| [docs/mcp.md](../docs/mcp.md) | MCP 伺服器與 waiting-for-person 流程 |
| [docs/security.md](../docs/security.md) | Studio 保護什麼、不保護什麼 |
| [docs/keys.md](../docs/keys.md) | 作者金鑰、通行碼、備份、鎖 |
| [docs/tags-and-listing.md](../docs/tags-and-listing.md) | 標籤、上架文字草稿、匯出紀錄 |
| [docs/review-report.md](../docs/review-report.md) | 審查報告檔的格式（提案） |
| [skills/README.md](../skills/README.md) · [plugin/README.md](../plugin/README.md) · [examples/README.md](../examples/README.md) | 技能、外掛、範例 |

<p align="center"><img src="media/dashboard.jpg" alt="儀表板：專案概況與下一步" width="80%"></p>

## 安全

- 匯出會先建置並檢查，再對檢查過的那份位元組簽章；作者金鑰放在你的家目錄，絕不放進專案。
- 沒有通行碼的金鑰，任何以你的身分執行的程式都能使用，代理人也不例外；如果簽章一定要經過你，請用 `mpstudio key protect` 加上通行碼。
- Studio 不會上傳；配對用的是純 HTTP，請在你信任的網路上使用。細節與限制：[docs/security.md](../docs/security.md)；回報問題請走 [SECURITY.md](../SECURITY.md)。

## 參與貢獻

歡迎回報問題與送出 pull request：見 [CONTRIBUTING.md](../CONTRIBUTING.md)（測試分層、公開內容檢查）與[行為準則](../CODE_OF_CONDUCT.md)。變更紀錄在 [CHANGELOG.md](../CHANGELOG.md)。

## 授權

MotionPad Studio 以 Apache License 2.0 開源，可以商用。它不包含、也不授權地墊的感測與傳輸技術；那項技術受 Genius Holdings Co., Ltd. Taiwan Branch 的專利保護。地墊、韌體與 MotionPad App 適用它們自己的條款，不允許逆向工程。授權不包含「MotionPad」這個名稱，但你的作品可以標明與 MotionPad 相容。見 [LICENSE](../LICENSE)、[NOTICE](../NOTICE) 與 [THIRD_PARTY.md](../THIRD_PARTY.md)。
