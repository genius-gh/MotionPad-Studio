<div align="center">

<h1>MotionPad Studio</h1>

<p><b>让你的 AI 智能体做出用脚玩的地垫网页游戏、试玩、检查，再交给你一个已签名的游戏包。</b></p>

<p>
<a href="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml/badge.svg"></a>
<a href="../LICENSE"><img alt="licence: Apache-2.0" src="https://img.shields.io/badge/licence-Apache--2.0-green"></a>
<img alt="Node 24 or newer" src="https://img.shields.io/badge/node-%E2%89%A5%2024-339933">
<img alt="works with Claude Code · Codex" src="https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex-d97757">
</p>

<p><a href="../README.md">English</a> · <a href="README.zh-Hant.md">繁體中文</a> · <b>简体中文</b> · <a href="README.ja.md">日本語</a></p>

<img src="media/hero.jpg" alt="六个画面：示例游戏的画面，以及 Studio 为手机扫码打开的页面。有九宫格节奏游戏、滑水道、横版卷轴、跳格游戏、小车竞速，还有一个二维码" width="100%">

</div>

**MotionPad Studio** 是一套让编程智能体（Claude Code、Codex）制作网页游戏的工具，游戏用脚踩 3x3 地垫来玩。你描述想要的游戏；智能体用模板（纯 WebGL、three.js 或 Godot 4）创建项目，在无头浏览器里试玩，按游戏应用采用的规则检查，最后导出已签名的 `.mpsg` 游戏包。游戏只通过 `window.MotionPad` 读取地垫；在电脑上由键盘代替地垫。需要你出面的步骤（用手机扫码、输入口令），Studio 会在你的浏览器里打开一个页面并等你。

命令与包名称（`mpstudio`、`motionpad-studio`）是**暂定**的，目前没有发布任何东西。Studio 没有账号，工具本身不收集任何数据，也不连接任何服务器（唯一的例外是你自己执行的 `npm install`：`create --kit webgl-3d` 会下载 three.js）。你到兼容的发布服务上传游戏包时，那个服务会收到游戏包和你的账号。

## 直接给 AI agent 的提示词

把下面的提示词一次一段贴给你的编程 agent（Claude Code、Codex，或任何能执行命令的 agent）。尖括号里的部分换成你自己的点子。

**1. 安装并开始做游戏**

```text
帮我安装 MotionPad Studio，并开始做一款地垫游戏。
1. 确认 Node.js 是 24 以上的版本。不够的话告诉我怎么升级，不要自己装。
2. 先问我，我同意后执行：npm install -g https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.tgz
3. 执行 `mpstudio doctor`（Windows 上用 `mpstudio.cmd doctor`），用大白话告诉我这台电脑缺什么。
4. 在这个文件夹执行 `mpstudio init . --mcp`，然后按它打印的下一步做。
5. 读 `mpstudio skill motionpad-game` 的输出并照着做。在这个文件夹里新建一个文件夹做游戏：<你的点子，例如“两个人比赛踩掉落下来的星星”>。最多问我三个问题，做出第一个能玩的版本，打开给我看。
不要替我输入任何口令，也不要上传任何东西。
```

**2. 在已经有游戏的文件夹接着做**（已安装 Studio）

```text
这个文件夹是 MotionPad 地垫游戏。执行 `mpstudio init .` 把规则接上，再读 `mpstudio skill motionpad-game` 接着做。
```

目前还没有发布任何版本：在有之前，请从 clone 安装（见[安装](#安装)），并告诉智能体跳过第 2 步。

**3. 完成并在手机上试玩**

```text
检查这个游戏，修好没通过的地方，然后导出签好名的游戏包。如果某一步需要我（口令或扫二维码），打开那个页面并告诉我要做什么。完成后告诉我文件在哪里，以及怎么放到我的手机上。
```

过程中用你自己的话说想要什么就行。下面是一些例子，以及它们会带出什么：

| 你说 | 发生什么 |
|---|---|
| “两个人玩：一个跑、一个跳，用 three.js。” | `mat-game-design` 选好布局和每位玩家的位置名称；`webgl-game` 用 `webgl-3d` 模板来做。另一条路是 Godot 4（`godot-game`）。 |
| “玩家老是踩不到格子。” | `technique-picker` 从清单里提出容错与放宽时间窗的做法，把选择记在 `DESIGN-CHOICES.md`，然后再跑一次 `playtest`。 |
| “加一个标题画面和关卡选择，要能用脚踩着选。” | 菜单由第一个踩的人（队长）操作，也可以用手触摸；模板已附菜单模块。 |
| “加音乐。” | `game-audio` 准备不会干扰地垫的声音；`check --session-audio` 会测量游戏播放的所有声音。 |
| “做好了吗？” | `check` 做静态扫描、每种地垫布局各跑一次无头试玩，并测量声音；智能体会引用 PASS，或逐项列出发现以及该怎么办。 |
| “导出。” | `export` 构建、检查并签名出 `<id>.mpsg`。如果它说 `waiting-for-person`，智能体会告诉你页面要你做什么，然后等你。 |
| “我想在手机上试。” | `pair` 打开一个扫码页；装有兼容应用的手机扫码后，下载游戏包一次。 |
| “我不会编程，现在进度怎样？” | `dashboard` 打开一个只读页面，显示项目、地垫、结果和教程。 |

## 安装

需要 Node.js 24 或更新版本，以及 Google Chrome（或用 `MPSTUDIO_BROWSER` 指向 Chrome／Chromium 可执行文件），供 `check`、`playtest` 和 `export` 使用。只有 Godot 游戏才需要 Godot 4.7 及其网页导出模板。

每次发版都附带一个固定文件名的软件包文件，所以一行就能安装或升级到最新版，不需要 npm 账号，也不需要 Git：

```sh
npm install -g https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.tgz
mpstudio doctor      # 这台电脑有什么、缺什么
mpstudio init .      # 在游戏文件夹里：把你的智能体接上技能（加 --mcp 接上 MCP 服务器）
```

目前还没有发布任何版本，所以这一行现在还不能用；在那之前请从 clone 安装。指定版本的地址是 `releases/download/v<版本>/motionpad-studio.tgz`。软件包不在 npm 公共注册表上：只用上面的完整地址安装，绝不要只写包名，那个名字可能属于别人。不想全局安装的话，每个命令都写成 `npx -y -p <同一个地址> mpstudio <命令>`；因为每个命令都经过 npx，会比较慢（这时 `mpstudio-mcp` 不在 PATH 上，`init --mcp` 写的服务器配置启动不了，所以不要加 `--mcp`）。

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

每次发版只提高一个版本号，就是 `package.json` 里的那个，插件的配置文件照抄它。Claude Code 只在这个号码变化时更新插件：运行 `claude plugin marketplace update motionpad-studio` 和 `claude plugin update motionpad-studio@motionpad-studio`，或在 `/plugin` 里为这个市场打开自动更新（默认关闭）。Codex 运行 `codex plugin marketplace upgrade motionpad-studio`。工具的更新是再运行一次同一行 `npm install -g`；clone 则用 `git pull` 和 `npm ci`。游戏项目用 `mpstudio upgrade <dir>` 更新：它先列出计划，加上 `--apply` 才写入，而且不会覆盖你改过的文件。`mpstudio doctor` 会说工具、技能、项目哪一层落后；[CHANGELOG.md](../CHANGELOG.md) 写每版改了什么、旧项目要怎么改。

## 快速开始

```sh
mpstudio create my-game --kit webgl-2d --title "My Game"   # 模板：webgl-2d、webgl-3d、godot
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
| 想法 | `mat-game-design`、`technique-picker` | `CONCEPT.md`、`DESIGN-CHOICES.md`、一种布局 |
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
- **发布。** Studio 不会上传。请自己把 `.mpsg` 上传到兼容的发布服务，或用 `pair` 在手机上试玩。

<p align="center"><img src="media/person-steps.jpg" alt="Studio 为人打开的三个页面：带二维码的扫码页、口令页，以及列出两条后续路径的完成页（示例数值）" width="100%"></p>

代理也能发起密钥的步骤（`key protect`、`key unprotect`、`key backup`、`key import`、`keygen --force`）：Studio 会打开一个页面，让你输入口令、选择备份文件或确认，代理只拿到结果。在你自己的终端运行时，同样的命令改在终端里问你。设置了 `CI` 环境变量时，这些步骤和其他需要人在页面上操作的步骤都会立即拒绝。要用一次口令签好几款游戏，运行 `mpstudio export <dir> <dir>...`（或 MCP 工具 `export_many`）：一个页面列出每一款，只问一次。

## 命令

| 命令 | 作用 |
|---|---|
| `create` · `build` · `clean` | 由模板创建新项目；打包（或 Godot 导出）到 `dist/`；删除构建产物。 |
| `preview` · `playtest` | 在浏览器里试玩；一次无头试玩并截图（`--shots` 可指定状态）。 |
| `check` · `verify` · `review` | 完整检查；用导入端的规则读游戏包；读审查报告文件。 |
| `status` · `doctor` · `tags` · `listing` · `history` | 项目进度；这台电脑的状况；标签列表；上架文字草稿；已记录的导出。 |
| `export` · `pair` | 签名游戏包；一次性提供给手机。需要人的时候会打开一个页面。 |
| `keygen` · `key` | 作者密钥。`key backup`、`protect`、`unprotect`、`export`、`import` 在终端里直接询问，代理运行时则打开页面。 |
| `dashboard` · `mcp` | 只读页面；stdio MCP 服务器。 |

所有选项、退出码和限制：[docs/commands.md](../docs/commands.md)。

## 搭配 AI 智能体使用

- **技能**（`skills/`）：智能体用 `mpstudio skill <名称>` 读取的纯文本文件，入口是 `motionpad-game`。内容涵盖设计、各技术路线、声音、试玩与检查、导出，并说明每一步用哪个工具。有没有插件都能用。
- **MCP**（`src/mcp/`）：同一组工具走 stdio，包含 `export`、`pair`、`dashboard`、`keygen`、`key_show`、`init` 和 `skill`。`mpstudio init --mcp` 把它加进游戏文件夹。需要人的工具会回答 `waiting-for-person`，等你说完成了，智能体再调用 `handoff_status`。见 [docs/mcp.md](../docs/mcp.md)。
- **插件**（`plugin/`）：两者一起打包给 Claude Code 和 Codex，从 clone 加载。

项目是受信任的输入：构建时会执行它的脚本。不要让智能体去碰你没写过、没读过的项目。

## 示例

[`examples/`](../examples/README.md) 里有五个完成的游戏，各有自己的 README 和 `DESIGN-CHOICES.md`。用 `mpstudio build examples/<name>` 构建。

<table>
<tr>
<td width="33%"><a href="../examples/neon-grid/"><img src="media/example-neon-grid.jpg" alt="霓虹九宫格：光圈在九宫格亮起的格子上收拢" width="100%"></a><br><b>Neon Grid</b>：单人节奏游戏，用九个格子（three.js）。</td>
<td width="33%"><a href="../examples/water-slide/"><img src="media/example-water-slide.jpg" alt="滑水道：两位玩家站在水道上的泳圈旁" width="100%"></a><br><b>Water Slide</b>：二到四人一起推一个泳圈（three.js）。</td>
<td width="33%"><a href="../examples/lantern-trail/"><img src="media/example-lantern-trail.jpg" alt="灯火小径：两位英雄在夜晚的森林" width="100%"></a><br><b>Lantern Trail</b>：合作横版卷轴（WebGL 2D）。</td>
</tr>
<tr>
<td width="33%"><a href="../examples/lava-hop/"><img src="media/example-lava-hop.jpg" alt="熔岩跳格：选择难度和棋盘大小" width="100%"></a><br><b>Lava Hop</b>：在会碎裂的石板上跳格（Godot 4）。</td>
<td width="33%"><a href="../examples/pedal-pals/"><img src="media/example-pedal-pals.jpg" alt="踏踏小车队：为小车竞速选赛道" width="100%"></a><br><b>Pedal Pals</b>：左右脚交替踩，骑动小车（Godot 4）。</td>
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
