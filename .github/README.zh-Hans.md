<div align="center">

<picture>
<source media="(prefers-reduced-motion: reduce)" srcset="media/opening-zh-Hans.png">
<img src="media/opening-zh-Hans.gif" alt="MotionPad Studio：说出点子，做成用脚玩的游戏。工具墙上的八张纸条，随着扳手一下一下转动，变成一张地垫" width="100%">
</picture>

<h1>MotionPad Studio</h1>

<p><b>让你的 AI 智能体做出用脚玩的地垫网页游戏、试玩、检查，再交给你一个已签名的游戏包。</b></p>

<p>
<a href="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml/badge.svg"></a>
<a href="../LICENSE"><img alt="licence: Apache-2.0" src="https://img.shields.io/badge/licence-Apache--2.0-green"></a>
<img alt="Node 24 or newer" src="https://img.shields.io/badge/node-%E2%89%A5%2024-339933">
<img alt="works with Claude Code · Codex" src="https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex-d97757">
</p>

<p><a href="../README.md">English</a> · <a href="README.zh-Hant.md">繁體中文</a> · <b>简体中文</b> · <a href="README.ja.md">日本語</a></p>

<img src="media/hero.jpg" alt="五款示例游戏的封面：霓虹九宫格、滑水道、灯火小径、熔岩跳格、踏踏小车队，以及 Studio 为手机扫码打开的二维码页" width="100%">

</div>

**MotionPad Studio** 是一套让编程智能体（Claude Code、Codex）制作网页游戏的工具，游戏用脚踩 3x3 地垫来玩。你描述想要的游戏；智能体用模板（纯 WebGL、three.js 或 Godot 4）创建项目，在无头浏览器里试玩，按游戏应用采用的规则检查，最后导出已签名的 `.mpsg` 游戏包。游戏只通过 `window.MotionPad` 读取地垫；在电脑上由键盘代替地垫。需要你出面的步骤（用手机扫码、输入口令），Studio 会在你的浏览器里打开一个页面并等你。

Studio 没有账号，工具本身不收集任何数据，也不连接任何服务器（唯一的例外是你自己执行的 `npm install`：`create --kit webgl-3d` 会下载 three.js）。你到发布服务（例如 [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/)）上传游戏包时，那个服务会收到游戏包和你的账号。

## 直接给 AI agent 的提示词

把下面的提示词一次一段贴给你的编程 agent（Claude Code、Codex，或任何能执行命令的 agent）。尖括号里的部分换成你自己的点子。

**1. 安装并开始做游戏**

```text
帮我安装 MotionPad Studio，并开始做一款地垫游戏。
1. 确认 Node.js 是 24 以上的版本。不够的话告诉我怎么升级，不要自己装。
2. 先问我，我同意后执行 `npm install -g motionpad-studio`。失败的话停下来问我怎么办；不要改装到这个文件夹，也不要改用 npx。
3. 执行 `mpstudio doctor`（Windows 上用 `mpstudio.cmd doctor`），用大白话告诉我这台电脑缺什么。
4. 在这个文件夹执行 `mpstudio init . --mcp`，然后按它打印的下一步做。
5. 读 `mpstudio skill motionpad-game` 的输出并照着做。在这个文件夹里新建一个文件夹做游戏：<你的点子，例如“两个人比赛踩掉落下来的星星”>。最多问我三个问题，做出第一个能玩的版本，打开给我看。
不要替我输入任何口令，也不要上传任何东西。
```

**2. 在已经有游戏的文件夹接着做**（已安装 Studio）

```text
这个文件夹是 MotionPad 地垫游戏。执行 `mpstudio init .` 把规则接上，再读 `mpstudio skill motionpad-game` 接着做。
```

**3. 把现成的游戏带进来**（已安装 Studio）

```text
我在 <文件夹> 里已经有一款网页游戏。请在副本上改，别动原来的文件。运行 `mpstudio doctor`，再读 `mpstudio skill adapt-game` 并照着做：动手改之前，先告诉我还缺什么，并问我哪些操作必须保留。
```

**4. 完成并在手机上试玩**

```text
检查这个游戏，修好没通过的地方，然后导出签好名的游戏包。如果某一步需要我（口令或扫二维码），打开那个页面并告诉我要做什么。完成后告诉我文件在哪里，以及怎么放到我的手机上。
```

**5. 让游戏自动演示**（已安装 Studio）

```text
这个文件夹是 MotionPad 地垫游戏。请给它加上自动演示：没人踩的时候，游戏自己开始、玩得好好的，一局结束后自己再来，让别人看得出怎么玩。先运行 `mpstudio doctor`；如果 Studio 比 0.4.0 旧，就停下来告诉我怎么更新。然后读 `mpstudio skill motionpad-game attract.md` 并照着做。真的有人玩的时候，什么都不能变。最后给我看它自己玩的画面、给我一个可以自己看的网址，并告诉我你改了什么。不要上传任何东西。
```

过程中用你自己的话说想要什么就行。下面是一些例子，以及它们会带出什么：

| 你说 | 发生什么 |
|---|---|
| “两个人玩：一个跑、一个跳，用 three.js。” | `mat-game-design` 选好布局和每位玩家的位置名称；`webgl-game` 用 `webgl-3d` 模板来做。另一条路是 Godot 4（`godot-game`）。 |
| “玩家老是踩不到格子。” | `technique-picker` 从清单里提出容错与放宽时间窗的做法，把选择记在 `DESIGN-CHOICES.md`，然后再跑一次 `playtest`。 |
| “加一个标题画面和关卡选择，要能用脚踩着选。” | 菜单由队长操作（App 指定的那位，没有指定时是第一个踩的人），也可以用手触摸；模板已附菜单模块。 |
| “加音乐。” | `game-audio` 准备不会干扰地垫的声音；`check --session-audio` 会测量游戏播放的所有声音。 |
| “做好了吗？” | `check` 做静态扫描、每种地垫布局各跑一次无头试玩，并测量声音；智能体会引用 PASS，或逐项列出发现以及该怎么办。 |
| “让大家看看怎么玩。” | 在预览里玩，按“留下刚才 10 秒”；或让 `video` 录电脑玩家玩的一段；AI 也能把好几段剪成一支小预告。预览视频放在 `game.json` 旁边，`export` 会放一份到游戏包旁边，上架时和游戏包分开上传。 |
| “让它自己玩给别人看。” | 游戏多一种自动演示的模式：跳过菜单，一局结束后自己再来，由 Studio 的电脑玩家踩游戏指出的格子（`motionpad-game` 的 `attract.md`）；用模板做的新游戏一开始就有。你没有自己做预览视频时，`export` 会从自动演示录一支。 |
| “导出。” | `export` 构建、检查并签名出 `<id>.mpsg`。如果它说 `waiting-for-person`，智能体会告诉你页面要你做什么，然后等你。 |
| “我想在手机上试。” | `pair` 打开一个扫码页；装有 MotionPad Play 的 Android 手机扫码后，下载游戏包一次。 |
| “我不会编程，现在进度怎样？” | `dashboard` 打开一个只读页面，显示项目、地垫、结果和教程。 |

## 安装

需要 Node.js 24 或更新版本，以及 Google Chrome（或用 `MPSTUDIO_BROWSER` 指向 Chrome／Chromium 可执行文件），供 `check`、`playtest` 和 `export` 使用。只有 Godot 游戏才需要 Godot 4.7 及其网页导出模板。

软件包在 npm 公共注册表上，名称是 `motionpad-studio`，所以一行就能安装，不需要 npm 账号，也不需要 Git：

```sh
npm install -g motionpad-studio
mpstudio doctor      # 这台电脑有什么、缺什么
mpstudio init .      # 在游戏文件夹里：把你的智能体接上技能（加 --mcp 接上 MCP 服务器）
```

同一行也能升级到最新版（或用 `npm install -g motionpad-studio@latest`）。GitHub 上的每次发版也附带一个固定文件名的软件包文件，供连不上 npm 注册表的电脑，或想保留某个特定文件时使用：`npm install -g https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.tgz` 安装最新版，`releases/download/v<版本>/motionpad-studio.tgz` 是指定版本。`npx -y -p motionpad-studio mpstudio <命令>` 只用来不安装、临时运行一次命令，例如决定要不要安装之前先运行 `doctor`。不要这样做游戏：经过 npx 的每个命令都比较慢，而且 `mpstudio-mcp` 不在 PATH 上，`init --mcp` 写的服务器配置启动不了。

从 clone 安装（也是修改 Studio 本身的方式；需要 Git）：

```sh
git clone https://github.com/genius-gh/MotionPad-Studio
cd MotionPad-Studio
npm ci
npm link             # 把 mpstudio 和 mpstudio-mcp 放进 PATH；不执行的话请用 node <clone>/src/cli/mpstudio.mjs
```

在 Windows 的 PowerShell 里请输入 `mpstudio.cmd`：PowerShell 会先选到 `mpstudio.ps1`，而 Windows 默认不允许运行脚本。

技能随工具一起安装，版本相同：智能体用 `mpstudio skill <名称>` 读取（`mpstudio skill` 会列出全部），所以没有任何东西指向升级后会搬家的文件夹。`mpstudio init` 把这条规则写进游戏文件夹的 `AGENTS.md`，放在只由它管理的两行 `motionpad` 标记之间，并写一个导入它的 `CLAUDE.md`；加上 `--mcp` 时，还会在文件夹的 `.mcp.json`（Claude Code）和 `.codex/config.toml`（Codex）里加上 MCP 服务器，与原有的服务器并列。你自己在这些文件里写的内容不会被改动；`mpstudio init --remove` 会把 Studio 的部分移除。在 clone 里，[`AGENTS.md`](../AGENTS.md) 会把智能体指向同一套技能。对 Claude Code 或 Codex，`plugin/` 文件夹把技能和 MCP 服务器打包在一起；[`plugin/README.md`](../plugin/README.md) 说明如何从 clone 加载，以及哪些验证过、哪些没有。

这个 repo 也是 Claude Code 和 Codex 的插件市场（marketplace），智能体不必知道 clone 的路径就能获得技能和 MCP 服务器配置。插件里没有工具本身：它的服务器配置是从 PATH 启动 `mpstudio-mcp`，所以工具也要按上面安装。

```sh
claude plugin marketplace add genius-gh/MotionPad-Studio      # Claude Code
claude plugin install motionpad-studio@motionpad-studio
codex plugin marketplace add genius-gh/MotionPad-Studio       # Codex
codex plugin add motionpad-studio@motionpad-studio
```

每次发版只提高一个版本号，就是 `package.json` 里的那个，插件的配置文件照抄它。Claude Code 只在这个号码变化时更新插件：运行 `claude plugin marketplace update motionpad-studio` 和 `claude plugin update motionpad-studio@motionpad-studio`，或在 `/plugin` 里为这个市场打开自动更新（默认关闭）。Codex 运行 `codex plugin marketplace upgrade motionpad-studio`。工具用 `npm install -g motionpad-studio@latest` 更新（从发版文件安装的，再运行一次同一行 `npm install -g`）；clone 则用 `git pull` 和 `npm ci`。游戏项目用 `mpstudio upgrade <dir>` 更新：它先列出计划，加上 `--apply` 才写入，而且不会覆盖你改过的文件。`mpstudio doctor` 会说工具、技能、项目哪一层落后；[CHANGELOG.md](../CHANGELOG.md) 写每版改了什么、旧项目要怎么改。

## 在 Claude 或 ChatGPT 桌面版里使用

接上一次之后，App 里的 AI 就能自己构建、检查、预览和导出：工具在你的电脑上运行，你不用输入命令。两种做法都适用于 Windows 和 macOS；每一步、怎么移除与更新，以及目前在真实 App 里确认到哪里，都写在 [docs/mcp.md](../docs/mcp.md)。电脑上要有 Google Chrome。

- **Claude**：下载 [motionpad-studio.mcpb](https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.mcpb)，双击打开，选一个放游戏的文件夹。不用安装 Node.js（只有 3D 模板需要）。接着在 Cowork 或 Code 里开一个任务，选同一个文件夹：普通聊天只能构建、检查、预览和导出已经在那里的游戏，不能写游戏。看有没有接上：**+ > Connectors** 里有 MotionPad Studio。移除：**Settings > Desktop app > Extensions** 的 **Uninstall**。更新：重新下载，用同样的方式安装。
- **ChatGPT**：先安装 Node.js 24 或更新版本，运行一次 `npm install -g motionpad-studio`。在 **Settings > MCP servers > Add server** 选 **STDIO**，命令填 `mpstudio-mcp`，参数填 `--root` 和放游戏的文件夹的完整路径，保存后按 **Restart**。接着把那个文件夹当作项目打开。看有没有接上：输入 `/mcp` 会列出来。移除：在同一页删除。更新：`npm install -g motionpad-studio@latest`。

然后说：

```text
请使用 MotionPad Studio 的工具。先读技能 motionpad-game，再和我一起在新文件夹里做一款地垫游戏：<你的点子>。最多问我三个问题，做出第一个能玩的版本，打开给我看。工具就在这台电脑上运行：不要让我运行命令或脚本。不要替我输入任何口令，也不要上传任何东西。
```

**接着做已有的游戏：**

```text
请使用 MotionPad Studio 的工具。文件夹 <游戏文件夹> 是一款 MotionPad 地垫游戏。先对它运行工具 init，读技能 motionpad-game，再运行工具 status，告诉我游戏做到哪里，然后和我接着做。工具就在这台电脑上运行：不要让我运行命令或脚本。不要替我输入任何口令，也不要上传任何东西。
```

## 一个文件夹、多个 agent

多个 agent（Claude Code、Codex，或同一个 agent 开好几个会话）可以在同一个文件夹里各做一款游戏。按下面这样设置：

- **工具只装一次，装在全局**（`npm install -g motionpad-studio`），每个 agent 才会运行同一个版本、同一套检查和技能。每款游戏各装一份的话，同一个问题可能在一款游戏被拦下、在另一款被放过；装在共用文件夹的话，那里就多了 `package.json` 和 `node_modules`（见下面）。
- **每个 agent 有自己的游戏文件夹**，例如一个 agent 用 `mpstudio create racer`、另一个用 `mpstudio create puzzle`，并告诉每个 agent 只动自己的文件夹。Studio 不会替你把它们隔开：`mpstudio init . --mcp` 加在共用文件夹的 MCP 服务器，能碰到里面每一款游戏。
- **共用文件夹不放 `package.json` 和 `node_modules`**，也不要在那里运行 `npm install`。Node 和 Studio 的构建会到游戏的上层文件夹找软件包，所以游戏用到却没列出的软件包，在这台电脑上会从共用文件夹找到，换一台电脑就构建失败。而且共用文件夹有 `package.json` 时，在没有自己 `package.json` 的游戏文件夹运行 `npm install`，会装进共用文件夹。
- **确认每个 agent 都一样。** 请每个 agent 运行下面三个命令；每个 agent 的三项结果都要相同：

```sh
command -v mpstudio            # 同一个路径（macOS 和 Linux 的 shell）
mpstudio doctor                # 同样的第一行 studio-version: mpstudio <版本>
mpstudio status <它的游戏>     # 同样的 author key: present, fingerprint <...> 那一行
```

Node 的版本管理工具可能让每个 Node 版本各有自己的全局软件包，用另一个 Node 版本启动的 agent 就可能运行另一份 Studio：`doctor` 的 `node:` 那一行也要比对。作者密钥放在你的主目录，所以在这台电脑上以你的身份运行的 agent 都用同一把密钥签名，所有游戏都出自同一位作者。在容器里、用另一个主目录，或 `MPSTUDIO_KEY_DIR` 指向别处的 agent，找不到这把密钥，第一次 `export` 会自己建一把新的：它的游戏就变成另一位作者的。密钥建好之后，第三项在签名前就看得出来。每个 agent 都还显示 `author key: none` 时，先由一个 agent 建好密钥（`mpstudio keygen`，或它的第一次 `export`），再请每个 agent 重新运行第三项，之后其他 agent 才导出。还没有游戏时，`mpstudio key show` 会打印同样的指纹。

## 快速开始

```sh
mpstudio create my-game --kit webgl-2d --title "My Game"   # 模板：webgl-2d、webgl-3d、godot
mpstudio tags --group kind             # 选一个类型，把它的 id 写进 my-game/game.json 的 "tags"，例如 ["arcade"]
mpstudio preview my-game --open        # 试玩；键盘 Q W E / A S D / Z X C 是第 1 到 9 格
mpstudio playtest my-game              # 一次无头试玩，并保存截图
mpstudio check my-game                 # 必须以 PASS 结束
mpstudio export my-game                # 签名出 my-game/my-game.mpsg
mpstudio pair my-game/my-game.mpsg     # 打开一个给手机扫的二维码页面
```

如果你还没有作者密钥，第一次 `export` 会替你创建一把，没有口令，并请你备份。已存在的 `.mpsg` 不会被覆盖（下一个文件名是 `my-game-2.mpsg`）。

## 运作方式

一个想法在几分钟内变成可玩的原型，然后反复循环，直到检查通过。

| 步骤 | 运行什么 | 得到什么 |
|---|---|---|
| 想法 | `mat-game-design`、`technique-picker` | 一种布局，加上简短的设计笔记：小游戏一份（`DESIGN-CHOICES.md`），大一些的两份（再加 `CONCEPT.md`） |
| 原型 | `create`、`build`、`preview` | 一个用键盘就能玩的游戏 |
| 试玩 | `playtest` | 在指定游戏状态下的截图 |
| 检查 | `check` | 静态扫描、每种布局各一次无头试玩、声音测量 |
| 导出 | `export` | 已签名的 `.mpsg`，写出前先用导入端的规则读回一次 |

地垫是 3x3 方阵的九格，用脚踩，一次可供一到八人同玩；布局把格子分配给各玩家，游戏通过 `window.MotionPad` 看到踩踏以及是谁踩的。游戏包、布局，以及 `game.json` 里的 `players` 设置见 [docs/game-package.md](../docs/game-package.md)。

电脑上通过不等于手机上通过：桌面浏览器不是手机的网页视图，而且全程没有用到真正的地垫。技能会要求智能体每次都这样说明。

## 需要你的地方

- **用手机扫码**，用于 `pair`（以及 `preview --sensor`，那时手机充当地垫）。Studio 会打开一个带二维码的页面并等待。
- **口令**，只有在你的作者密钥设了口令时才需要。你在浏览器打开的页面里输入；它不会经过智能体。
- **备份密钥。** `mpstudio key backup` 会打开一个页面，你在上面设一个备份口令，浏览器会下载加密的备份（也可以在终端运行 `mpstudio key export <file>`）。这一步由你自己做：代理看不到口令也拿不到文件。导出完成后，完成页也有“备份密钥”按钮；密钥还没有口令时，另有“设置口令”。密钥丢失的话，已经分享出去的游戏就无法以同一位作者的身份更新。
- **发布。** Studio 不会上传。请自己把 `.mpsg` 上传到发布服务（例如 MotionPad Plaza），或用 `pair` 在装有 MotionPad Play 的 Android 手机上试玩。

<p align="center"><img src="media/person-steps.jpg" alt="Studio 为人打开的三个页面：带二维码的扫码页、口令页，以及列出两条后续路径的完成页（示例数值）" width="100%"></p>

代理也能发起密钥的步骤（`key protect`、`key unprotect`、`key backup`、`key import`、`keygen --force`）：Studio 会打开一个页面，让你输入口令、选择备份文件或确认，代理只拿到结果。在你自己的终端运行时，同样的命令改在终端里问你。设置了 `CI` 环境变量时，这些步骤和其他需要人在页面上操作的步骤都会立即拒绝。要用一次口令签好几款游戏，运行 `mpstudio export <dir> <dir>...`（或 MCP 工具 `export_many`）：一个页面列出每一款，只问一次。

## 命令

| 命令 | 作用 |
|---|---|
| `create` · `build` · `clean` | 由模板创建新项目；打包（或 Godot 导出）到 `dist/`；删除构建产物。 |
| `preview` · `playtest` | 在浏览器里试玩；一次无头试玩并截图（`--shots` 可指定状态）。 |
| `check` · `verify` · `review` | 完整检查；用导入端的规则读游戏包；读审查报告文件。 |
| `status` · `doctor` · `tags` · `listing` · `history` | 项目进度；这台电脑的状况；标签列表；上架文字草稿；已记录的导出。 |
| `video` | 上架用的预览视频：录电脑玩家玩的一段、在预览里按按钮留下你自己玩的 10 秒，或把好几段剪在一起、加上标题。 |
| `export` · `pair` | 签名游戏包；一次性提供给手机。需要人的时候会打开一个页面。 |
| `keygen` · `key` | 作者密钥。`key backup`、`protect`、`unprotect`、`export`、`import` 在终端里直接询问，代理运行时则打开页面。 |
| `dashboard` · `mcp` | 只读页面；stdio MCP 服务器。 |
| `init` · `skill` | 把文件夹接上技能（加 `--mcp` 也接上 MCP 服务器）；打印一份技能。 |

所有选项、退出码和限制：[docs/commands.md](../docs/commands.md)。

## 搭配 AI 智能体使用

- **技能**（`skills/`）：智能体用 `mpstudio skill <名称>` 读取的纯文本文件，入口是 `motionpad-game`。内容涵盖设计、把现成的游戏带进来、画面风格、各技术路线、声音、试玩与检查、导出，并说明每一步用哪个工具。有没有插件都能用。
- **MCP**（`src/mcp/`）：同一组工具走 stdio，包含 `export`、`pair`、`dashboard`、`keygen`、`key_show`、`init` 和 `skill`。`mpstudio init --mcp` 把它加进游戏文件夹。需要人的工具会回答 `waiting-for-person`，等你说完成了，智能体再调用 `handoff_status`。见 [docs/mcp.md](../docs/mcp.md)。
- **不能在你的电脑上执行命令的 AI**（聊天窗口，或 shell 在别处的桌面应用）可以通过 MCP 服务器工作，服务器就运行在你的电脑上：[给它看的说明](../skills/motionpad-game/references/no-shell.md)写了怎样为 Claude 桌面版接入一次，接不了时也有三个双击就能运行的脚本。把那一页给你的 AI 即可。
- **插件**（`plugin/`）：两者一起打包给 Claude Code 和 Codex，用“安装”一节里各自的两行命令安装，或从 clone 加载。

项目是受信任的输入：构建时会执行它的脚本。不要让智能体去碰你没写过、没读过的项目。

## 示例

[`examples/`](../examples/README.md) 里有五个完成的游戏，各有自己的 README（附有可以对智能体说的话，是为 README 改写过的示例）和 `DESIGN-CHOICES.md`。用 `mpstudio build examples/<name>` 构建。五款都已在 [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/) 公开，游戏页在浏览器里运行，由键盘代替地垫；要用脚在地垫上玩，请用在手机上玩 Plaza 游戏的应用：MotionPad Play（[Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play)、[App Store](https://apps.apple.com/app/id6847628737)）。

<table>
<tr>
<td width="33%"><a href="../examples/neon-grid/"><img src="media/example-neon-grid.jpg" alt="霓虹九宫格：光圈在九宫格亮起的格子上收拢" width="100%"></a><br><b>Neon Grid</b>：单人节奏游戏，用九个格子（three.js）。<br><a href="https://motionpad-plaza.genius-gh.com/games/u3seyx2bmlorwgrglyj7obngev">在 Plaza 试玩</a></td>
<td width="33%"><a href="../examples/water-slide/"><img src="media/example-water-slide.jpg" alt="滑水道：两位玩家站在水道上的泳圈旁" width="100%"></a><br><b>Water Slide</b>：二到四人一起推一个泳圈（three.js）。<br><a href="https://motionpad-plaza.genius-gh.com/games/vt4st5dndmtvojqqriuocspdde">在 Plaza 试玩</a></td>
<td width="33%"><a href="../examples/lantern-trail/"><img src="media/example-lantern-trail.jpg" alt="灯火小径：两位英雄在夜晚的森林" width="100%"></a><br><b>Lantern Trail</b>：合作横版卷轴（WebGL 2D）。<br><a href="https://motionpad-plaza.genius-gh.com/games/ccj42vlsfpu7ulomi2xds2kiyi">在 Plaza 试玩</a></td>
</tr>
<tr>
<td width="33%"><a href="../examples/lava-hop/"><img src="media/example-lava-hop.jpg" alt="熔岩跳格：选择难度和棋盘大小" width="100%"></a><br><b>Lava Hop</b>：在会碎裂的石板上跳格（Godot 4）。<br><a href="https://motionpad-plaza.genius-gh.com/games/giejvqlskhm6tqgxl2up2bwxbt">在 Plaza 试玩</a></td>
<td width="33%"><a href="../examples/pedal-pals/"><img src="media/example-pedal-pals.jpg" alt="踏踏小车队：为小车竞速选赛道" width="100%"></a><br><b>Pedal Pals</b>：左右脚交替踩，骑动小车（Godot 4）。<br><a href="https://motionpad-plaza.genius-gh.com/games/pco6avod7u3rh23cehju5rpi2b">在 Plaza 试玩</a></td>
<td width="33%"></td>
</tr>
</table>

## 文档

| 页面 | 内容 |
|---|---|
| [docs/commands.md](../docs/commands.md) | 每个命令、选项、限制和退出码 |
| [docs/game-package.md](../docs/game-package.md) | 游戏包、地垫、布局，以及 `game.json` 的玩家数 |
| [docs/mcp.md](../docs/mcp.md) | MCP 服务器与 waiting-for-person 流程 |
| [docs/security.md](../docs/security.md) | Studio 保护什么、不保护什么 |
| [docs/keys.md](../docs/keys.md) | 作者密钥、口令、备份、锁 |
| [docs/tags-and-listing.md](../docs/tags-and-listing.md) | 标签、上架文字草稿、导出记录 |
| [docs/review-report.md](../docs/review-report.md) | 审查报告文件的格式（提案） |
| [skills/README.md](../skills/README.md) · [plugin/README.md](../plugin/README.md) · [examples/README.md](../examples/README.md) | 技能、插件、示例 |

<p align="center"><img src="media/dashboard.jpg" alt="仪表板：项目概况与下一步" width="80%"></p>

## 安全

- 导出会先构建并检查，再对检查过的那份字节签名；作者密钥放在你的主目录，绝不放进项目。
- 没有口令的密钥，任何以你的身份运行的程序都能使用，智能体也不例外；如果签名一定要经过你，请用 `mpstudio key protect` 加上口令。
- Studio 不会上传；配对用的是纯 HTTP，请在你信任的网络上使用。细节与限制：[docs/security.md](../docs/security.md)；报告问题请走 [SECURITY.md](../SECURITY.md)。

## 参与贡献

欢迎报告问题和提交 pull request：见 [CONTRIBUTING.md](../CONTRIBUTING.md)（测试分层、公开内容检查）和[行为准则](../CODE_OF_CONDUCT.md)。变更记录在 [CHANGELOG.md](../CHANGELOG.md)。

## 许可

MotionPad Studio 以 Apache License 2.0 开源，可以商用。它不包含、也不授权地垫的感测与传输技术；该技术受 Genius Holdings Co., Ltd. Taiwan Branch 的专利保护。地垫、固件与 MotionPad App 适用它们自己的条款，不允许逆向工程。许可不包含“MotionPad”这个名称，但你的作品可以标明与 MotionPad 兼容。见 [LICENSE](../LICENSE)、[NOTICE](../NOTICE) 和 [THIRD_PARTY.md](../THIRD_PARTY.md)。
