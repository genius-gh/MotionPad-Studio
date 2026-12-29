<div align="center">

<picture>
<source media="(prefers-reduced-motion: reduce)" srcset=".github/media/opening-en.png">
<img src=".github/media/opening-en.gif" alt="MotionPad Studio: say the idea, play it with your feet. Eight paper notes on a tool wall turn into a floor mat, one click of the wrench at a time" width="100%">
</picture>

<h1>MotionPad Studio</h1>

<p><b>Your AI agent builds a floor-mat web game, tests it, and hands you a signed game package.</b></p>

<p>
<a href="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/genius-gh/MotionPad-Studio/actions/workflows/ci.yml/badge.svg"></a>
<a href="LICENSE"><img alt="licence: Apache-2.0" src="https://img.shields.io/badge/licence-Apache--2.0-green"></a>
<img alt="Node 24 or newer" src="https://img.shields.io/badge/node-%E2%89%A5%2024-339933">
<img alt="works with Claude Code · Codex" src="https://img.shields.io/badge/works%20with-Claude%20Code%20%C2%B7%20Codex-d97757">
</p>

<p><b>English</b> · <a href=".github/README.zh-Hant.md">繁體中文</a> · <a href=".github/README.zh-Hans.md">简体中文</a> · <a href=".github/README.ja.md">日本語</a></p>

<img src=".github/media/hero.jpg" alt="The covers of the five example games, Neon Grid, Water Slide, Lantern Trail, Lava Hop and Pedal Pals, and the page with a QR code that Studio opens for a phone scan" width="100%">

</div>

**MotionPad Studio** is a toolkit for a coding agent (Claude Code, Codex) to make web games that are played with the feet on a 3x3 floor mat. You describe the game; the agent scaffolds it from a kit (plain WebGL, three.js or Godot 4), plays it in a headless browser, checks it against the rules a game app applies, and exports a signed `.mpsg` game package. A game reads the mat only through `window.MotionPad`; on your computer the keyboard stands in for the mat. When a step needs you (a scan with your phone, a passphrase) Studio opens a page in your browser and waits.

Studio has no account; the tool itself collects nothing and never contacts a server (the one exception is your own `npm install` when `create --kit webgl-3d` fetches three.js). When you upload a package on a publishing service such as [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/), that service receives the package and your account.

## Prompts for your agent

Paste these to your coding agent (Claude Code, Codex or any agent that can run commands), one at a time. Replace the part in angle brackets with your own idea.

**1. Install and start a game**

```text
Install MotionPad Studio for me and start a mat game.
1. Check that Node.js is version 24 or newer. If it is not, tell me how to upgrade it; do not install it yourself.
2. Ask me first, then run `npm install -g motionpad-studio`. If it fails, stop and ask me what to do; do not install it into this folder instead, and do not switch to npx.
3. Run `mpstudio doctor` (on Windows, `mpstudio.cmd doctor`) and tell me in plain words what this computer lacks.
4. In this folder run `mpstudio init . --mcp`, then do what it prints next.
5. Read the output of `mpstudio skill motionpad-game` and follow it. Make the game in a new folder inside this one: <your idea, for example "two players race to stomp the falling stars">. Ask me at most three questions, build a first playable version and open it for me.
Never type a passphrase for me and do not upload anything.
```

**2. Continue in a folder that already has a game** (Studio installed)

```text
This folder is a MotionPad mat game. Run `mpstudio init .` to connect the rules, then read `mpstudio skill motionpad-game` and carry on.
```

**3. Bring in a game you already have** (Studio installed)

```text
I already have a web game in <folder>. Work on a copy. Run `mpstudio doctor`, read `mpstudio skill adapt-game` and follow it: tell me what is missing before you change anything, and ask me which actions must stay.
```

**4. Finish and try it on a phone**

```text
Check the game, fix what fails, and export a signed package. If a step needs me (a passphrase or a QR code), open the page and tell me what to do there. When it is done, tell me where the file is and how to get it onto my phone.
```

**5. Let a game show itself** (Studio installed)

```text
This folder is a MotionPad mat game. Let it show itself: with nobody on the mat it starts by itself, is played well and begins again, so that people can see how it plays. Run `mpstudio doctor` first; if Studio is older than 0.4.0, stop and tell me how to update it. Then read `mpstudio skill motionpad-game attract.md` and follow it. For a person who plays, nothing may change. At the end show me pictures of it playing, give me an address where I can watch it, and tell me what you changed. Do not upload anything.
```

Along the way, say what you want in your own words. Some examples and what they lead to:

| You say | What happens |
|---|---|
| "Two players: one runs, one jumps. Use three.js." | `mat-game-design` picks a layout and the position names for each player; `webgl-game` builds it on the `webgl-3d` kit. Godot 4 is the other route (`godot-game`). |
| "Players keep missing the tiles." | `technique-picker` offers forgiveness and wider windows from its list, records what was chosen in `DESIGN-CHOICES.md`, and `playtest` runs again. |
| "Add a title screen and a level select we can step through." | Menus run by the captain (the one the player app names, else the first to step), also touchable; the kits ship the menu module. |
| "Add music." | `game-audio` prepares sound that clears the mat; `check --session-audio` measures everything the game plays. |
| "Is it ready?" | `check` runs a static scan, a headless session per mat layout and the sound measurement, and the agent quotes PASS or each finding with what to do. |
| "Show people how it plays." | Play in the preview and press "Keep the last 10 seconds", or let `video` record a simulated player; your agent can also cut a small trailer out of several clips. The preview video lands next to `game.json`; `export` puts it beside the package, and you upload it apart from it. |
| "Let it play by itself, so that people can watch." | The game gets a mode in which it skips its menus and begins again by itself, while Studio's player steps on the tiles it names (`motionpad-game`, `attract.md`); a new game from a kit has it already. `export` records the preview video from it when you have made none. |
| "Export it." | `export` builds, checks and signs `<id>.mpsg`. If it says `waiting-for-person`, the agent tells you what the page asks and waits. |
| "Let me try it on my phone." | `pair` opens a scan page; an Android phone with MotionPad Play scans it and downloads the package once. |
| "I do not code. Where do things stand?" | `dashboard` opens a read-only page with the project, the mat, results and tutorials. |

## Install

You need Node.js 24 or newer and Google Chrome (or `MPSTUDIO_BROWSER` pointing at a Chrome or Chromium executable) for `check`, `playtest` and `export`. Godot 4.7 and its web export templates are needed only for Godot games.

The package is on the npm registry as `motionpad-studio`, so one line installs it, with no npm account and no Git:

```sh
npm install -g motionpad-studio
mpstudio doctor      # what this computer has and lacks
mpstudio init .      # in a game folder: connects your agent to the skills (add --mcp for the MCP server)
```

The same line upgrades to the latest version (or `npm install -g motionpad-studio@latest`). Each release on GitHub also carries the package as one file with a fixed name, for a computer that cannot reach the npm registry or to keep a particular file: `npm install -g https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.tgz` installs the latest release, and `releases/download/v<version>/motionpad-studio.tgz` a particular one. `npx -y -p motionpad-studio mpstudio <command>` is only for running one command once without installing, such as `doctor` before you decide to install. Do not make games that way: every command through npx is slower, and `mpstudio-mcp` is not on the PATH, so the server entry `init --mcp` writes will not start.

From a clone (also the way to change Studio itself; you need Git):

```sh
git clone https://github.com/genius-gh/MotionPad-Studio
cd MotionPad-Studio
npm ci
npm link             # puts mpstudio and mpstudio-mcp on your PATH; without it run node <clone>/src/cli/mpstudio.mjs
```

On Windows, type `mpstudio.cmd` in PowerShell: PowerShell picks the `mpstudio.ps1` shim first, and Windows blocks scripts unless they were allowed.

The skills come with the tools, at the same version: an agent reads one with `mpstudio skill <name>` (`mpstudio skill` lists them), so nothing points at a folder that moves when you upgrade. `mpstudio init` writes that rule into the game folder's `AGENTS.md`, between two `motionpad` marker lines it alone manages, and a `CLAUDE.md` that imports it; with `--mcp` it also adds the MCP server to the folder's `.mcp.json` (Claude Code) and `.codex/config.toml` (Codex), next to whatever servers are there. Your own text in those files is never touched; `mpstudio init --remove` takes Studio's part out again. In a clone, [`AGENTS.md`](AGENTS.md) points an agent at the same skills. For Claude Code or Codex the `plugin/` folder packages the skills and the MCP server; [`plugin/README.md`](plugin/README.md) says how to load it from the clone and what was and was not verified.

This repository is also a plugin marketplace for Claude Code and Codex, so the agent can get the skills and the MCP server entry without a path to the clone. The plugin does not hold the tools: its server entry starts `mpstudio-mcp` from your PATH, so install the tools as above as well.

```sh
claude plugin marketplace add genius-gh/MotionPad-Studio      # Claude Code
claude plugin install motionpad-studio@motionpad-studio
codex plugin marketplace add genius-gh/MotionPad-Studio       # Codex
codex plugin add motionpad-studio@motionpad-studio
```

Each release raises one version number, the one in `package.json`, which the plugin manifests copy. Claude Code updates the plugin only when that number changes: run `claude plugin marketplace update motionpad-studio` and `claude plugin update motionpad-studio@motionpad-studio`, or turn on auto-update for the marketplace under `/plugin` (it is off by default). In Codex run `codex plugin marketplace upgrade motionpad-studio`. Update the tools with `npm install -g motionpad-studio@latest` (from a release file: the same `npm install -g` line again), or in a clone with `git pull` and `npm ci`. A game project is updated with `mpstudio upgrade <dir>`: it prints a plan, writes with `--apply`, and never overwrites a file you changed. `mpstudio doctor` says which of the tools, the skills and the project is behind, and [CHANGELOG.md](CHANGELOG.md) says what changed and what an older project should do.

## In the Claude or ChatGPT desktop app

Connect Studio once, and the AI in the app builds, checks, previews and exports by itself: the tools run on your computer and you type no commands. Both ways are for Windows and macOS; [docs/mcp.md](docs/mcp.md) has every step, removing and updating, and says what has been confirmed in the real apps so far. You need Google Chrome.

- **Claude**: download [motionpad-studio.mcpb](https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.mcpb), double-click it and choose the folder for your games. There is no Node.js to install (only the 3D kit needs it). Then start a task in Cowork or Code with that same folder: a plain chat can build, check, preview and export a game that is already there, but not write one. Connected: **+ > Connectors** lists MotionPad Studio. Remove: **Uninstall** under **Settings > Desktop app > Extensions**. Update: download the file again and install it the same way.
- **ChatGPT**: install Node.js 24 or newer and run `npm install -g motionpad-studio` once. In **Settings > MCP servers > Add server** choose **STDIO**, command `mpstudio-mcp`, arguments `--root` and the full path of the folder for your games; save and select **Restart**. Then open that folder as a project. Connected: `/mcp` lists it. Remove: delete it on the same page. Update: `npm install -g motionpad-studio@latest`.

Then say:

```text
Use the MotionPad Studio tools. Read the skill motionpad-game first, then make a mat game with me in a new folder: <your idea>. Ask me at most three questions, build a first playable version and open it for me. The tools run on this computer: do not ask me to run commands or scripts. Never type a passphrase for me and do not upload anything.
```

**Continue a game you already have:**

```text
Use the MotionPad Studio tools. The folder <game folder> is a MotionPad mat game. Run the tool init on it, read the skill motionpad-game, run the tool status, tell me where the game stands, and carry on with me. The tools run on this computer: do not ask me to run commands or scripts. Never type a passphrase for me and do not upload anything.
```

## One folder, several agents

Several agents (Claude Code, Codex, or several sessions of one) can each make a game in the same folder. Set it up this way:

- **Install the tools once, globally** (`npm install -g motionpad-studio`), so that every agent runs the same version, with the same checks and the same skills. With a copy in each game, the same problem can be refused in one game and let through in another; a copy installed in the shared folder puts a `package.json` and `node_modules` there (see below).
- **Give each agent its own game folder**, for example `mpstudio create racer` for one agent and `mpstudio create puzzle` for another, and tell each agent to work only in its own. Studio does not keep them apart: the MCP server that `mpstudio init . --mcp` adds to the shared folder can reach every game in it.
- **Keep `package.json` and `node_modules` out of the shared folder**, and do not run `npm install` there. Node and Studio's build look for a package in the folders above a game, so a package a game uses but does not list is found in the shared folder on this computer, and the game fails to build on another. And while the shared folder has a `package.json`, `npm install` in a game folder that has none of its own installs into the shared folder.
- **Check that the agents match.** Ask each agent to run these three commands; every agent must get the same three results:

```sh
command -v mpstudio            # the same path (macOS and Linux shells)
mpstudio doctor                # the same first line, studio-version: mpstudio <version>
mpstudio status <its game>     # the same line author key: present, fingerprint <...>
```

A Node version manager may give each Node version its own global packages, so an agent started with another Node version can run another copy of Studio: compare the `node:` line of `doctor` as well. The author key is kept in your home folder, so every agent that runs as you on this computer signs with the same key, and all the games come from the same author. An agent in a container, under another home folder, or with `MPSTUDIO_KEY_DIR` pointing elsewhere does not find that key, and its first `export` makes a new one: its games would then come from another author. The third check shows that before anything is signed, once the key exists. While every agent still says `author key: none`, make the key from one agent (`mpstudio keygen`, or its first `export`), then run the third check again in every agent before another one exports. Before a game exists, `mpstudio key show` prints the same fingerprint.

## Quickstart

```sh
mpstudio create my-game --kit webgl-2d --title "My Game"   # kits: webgl-2d, webgl-3d, godot
mpstudio tags --group kind             # pick a Genre and put its id in "tags" in my-game/game.json, e.g. ["arcade"]
mpstudio preview my-game --open        # play it; keys Q W E / A S D / Z X C are cells 1 to 9
mpstudio playtest my-game              # one headless session, screenshot saved
mpstudio check my-game                 # must end with PASS
mpstudio export my-game                # signed my-game/my-game.mpsg
mpstudio pair my-game/my-game.mpsg     # a page with a QR code for your phone
```

The first `export` makes your author key if you have none, without a passphrase, and tells you to back it up. An existing `.mpsg` is never replaced (the next is `my-game-2.mpsg`).

## How it works

An idea becomes a prototype you can play within minutes, then the loop repeats until the checks pass.

| Step | What runs | What you get |
|---|---|---|
| Idea | `mat-game-design`, `technique-picker` | a layout and a short design note: one for a small game (`DESIGN-CHOICES.md`), two for a larger one (`CONCEPT.md` as well) |
| Prototype | `create`, `build`, `preview` | a game you play with the keyboard |
| Playtest | `playtest` | screenshots at chosen game states |
| Check | `check` | static scan, a headless session per layout, sound measurement |
| Export | `export` | a signed `.mpsg`, read back with the importer's rules before it is written |

The mat is nine cells in a 3x3 square, stepped on with the feet, for one to eight players at once; a layout shares the cells out between the players, and the game sees steps and who made them through `window.MotionPad`. [docs/game-package.md](docs/game-package.md) has the package, the layouts and the `players` setting in `game.json`.

A pass on the computer is not a pass on a phone: the desktop browser is not the phone's web view, and no real mat is involved. The skills have the agent say so every time.

## What needs you

- **Scanning with the phone**, for `pair` (and `preview --sensor`, where the phone acts as the mat). Studio opens a page with a QR code and waits.
- **A passphrase**, only if your author key has one. You type it on a page that opens in your browser; it never passes through the agent.
- **Backing up the key.** `mpstudio key backup` opens a page where you type a backup passphrase and your browser downloads the encrypted backup (or run `mpstudio key export <file>` in a terminal). It is yours to do: the agent never sees the passphrase or the file. After an export, the done page also has a "back up the key" button and, while the key has no passphrase, a "set a passphrase" button. If the key is lost, games you already shared cannot be updated as the same author.
- **Publishing.** Studio never uploads. Upload the `.mpsg` yourself on a publishing service such as MotionPad Plaza, or try it with `pair` on an Android phone with MotionPad Play.

<p align="center"><img src=".github/media/person-steps.jpg" alt="The three pages Studio opens for a person: the scan page with a QR code, the passphrase page, and the done page with the two ways on (sample values)" width="100%"></p>

An agent can also start the key steps (`key protect`, `key unprotect`, `key backup`, `key import`, `keygen --force`): Studio then opens a page where you type the passphrases, choose the backup file or confirm, and the agent gets only the result. Run in a terminal of your own, they ask there instead, except `key backup`, which always opens the page (`key export <file>` is the terminal form). A backup made on the page is recorded only after you confirm there that the file was saved. With the `CI` environment variable set they refuse at once, as does anything else that would wait for a person on a page. To sign several games with one passphrase, run `mpstudio export <dir> <dir>...` (or the MCP tool `export_many`): one page lists every game and asks once (at most 50 games at a time).

## Commands

| Command | What it does |
|---|---|
| `create` · `build` · `clean` | New project from a kit; bundle (or Godot export) into `dist/`; remove build output. |
| `preview` · `playtest` | Play in a browser; one headless session with screenshots (`--shots` for chosen states). |
| `check` · `verify` · `review` | The whole gate; read a package with the importer's rules; read a review report file. |
| `status` · `doctor` · `tags` · `listing` · `history` | Where the project stands; this computer; the tag list; the listing texts packed with the game (`listing.json`); recorded exports. |
| `video` | A preview video for the listing: a simulated player's game, your own 10 seconds with the button in the preview, or a cut of several clips with titles. |
| `export` · `pair` | Signed package; offer it once to a phone. A page opens when a person is needed. |
| `keygen` · `key` | The author key. `key backup`, `protect`, `unprotect`, `export`, `import` ask in a terminal, or open a page when an agent runs them. |
| `dashboard` · `mcp` | The read-only page; the stdio MCP server. |
| `init` · `skill` | Connect a folder to the skills (and the MCP server with `--mcp`); print a skill. |

Every option, exit code and limit: [docs/commands.md](docs/commands.md).

## Use with AI agents

- **Skills** (`skills/`): plain files an agent reads with `mpstudio skill <name>`, entry point `motionpad-game`. They cover design, bringing in a game you already have, the look, the stacks, sound, playtest and check, and export, and say which tool runs at each step. They work with or without the plugin.
- **MCP** (`src/mcp/`): the same tools over stdio, including `export`, `pair`, `dashboard`, `keygen`, `key_show`, `init` and `skill`. `mpstudio init --mcp` adds it to a game folder. A tool that needs a person answers `waiting-for-person`, and the agent calls `handoff_status` after you say you are done. See [docs/mcp.md](docs/mcp.md).
- **An AI that cannot run commands on your computer** (a chat, or a desktop app whose shell is somewhere else) works through the MCP server, which runs on your computer: [the page for it](skills/motionpad-game/references/no-shell.md) says how to connect the Claude desktop app once, and has three scripts to double-click for when no server is possible. Give your AI that page.
- **Plugin** (`plugin/`): both together for Claude Code and Codex, installed with the two lines for each under Install, or loaded from a clone.

A project is trusted input: building it runs its scripts. Do not point an agent at a project you did not write or read.

## Examples

Five finished games in [`examples/`](examples/README.md), each with its own README (with example prompts for an agent, rewritten for that README) and `DESIGN-CHOICES.md`. Build one with `mpstudio build examples/<name>`. All five are public on [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/), where a game's page runs it in the browser with the keyboard standing in for the mat; to play them on the mat with your feet, use MotionPad Play, the app that plays Plaza's games on a phone ([Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play), [App Store](https://apps.apple.com/app/id6847628737)).

<table>
<tr>
<td width="33%"><a href="examples/neon-grid/"><img src=".github/media/example-neon-grid.jpg" alt="Neon Grid: a ring closes on a lit cell of a nine-cell grid" width="100%"></a><br><b>Neon Grid</b>: one-player rhythm on the nine cells (three.js).<br><a href="https://motionpad-plaza.genius-gh.com/games/u3seyx2bmlorwgrglyj7obngev">Try it on Plaza</a></td>
<td width="33%"><a href="examples/water-slide/"><img src=".github/media/example-water-slide.jpg" alt="Water Slide: two players beside a swim ring on a slide" width="100%"></a><br><b>Water Slide</b>: two to four players push one swim ring (three.js).<br><a href="https://motionpad-plaza.genius-gh.com/games/vt4st5dndmtvojqqriuocspdde">Try it on Plaza</a></td>
<td width="33%"><a href="examples/lantern-trail/"><img src=".github/media/example-lantern-trail.jpg" alt="Lantern Trail: two heroes in a night forest" width="100%"></a><br><b>Lantern Trail</b>: a co-op side-scroller (WebGL 2D).<br><a href="https://motionpad-plaza.genius-gh.com/games/ccj42vlsfpu7ulomi2xds2kiyi">Try it on Plaza</a></td>
</tr>
<tr>
<td width="33%"><a href="examples/lava-hop/"><img src=".github/media/example-lava-hop.jpg" alt="Lava Hop: choosing a difficulty and board size" width="100%"></a><br><b>Lava Hop</b>: hop across cracking slabs (Godot 4).<br><a href="https://motionpad-plaza.genius-gh.com/games/giejvqlskhm6tqgxl2up2bwxbt">Try it on Plaza</a></td>
<td width="33%"><a href="examples/pedal-pals/"><img src=".github/media/example-pedal-pals.jpg" alt="Pedal Pals: choosing a track for the kart race" width="100%"></a><br><b>Pedal Pals</b>: alternate feet to pedal a kart (Godot 4).<br><a href="https://motionpad-plaza.genius-gh.com/games/pco6avod7u3rh23cehju5rpi2b">Try it on Plaza</a></td>
<td width="33%"></td>
</tr>
</table>

## Documentation

| Page | What is in it |
|---|---|
| [docs/commands.md](docs/commands.md) | Every command, option, limit and exit code |
| [docs/game-package.md](docs/game-package.md) | The package, the mat, layouts and players in `game.json` |
| [docs/mcp.md](docs/mcp.md) | The MCP server and the waiting-for-person protocol |
| [docs/security.md](docs/security.md) | What Studio protects and what it does not |
| [docs/keys.md](docs/keys.md) | The author key, passphrase, backup, lock |
| [docs/tags-and-listing.md](docs/tags-and-listing.md) | Tags, the listing texts (`listing.json`), export history |
| [docs/review-report.md](docs/review-report.md) | The review report file format (proposal) |
| [skills/README.md](skills/README.md) · [plugin/README.md](plugin/README.md) · [examples/README.md](examples/README.md) | Skills, plugin, examples |

<p align="center"><img src=".github/media/dashboard.jpg" alt="The dashboard: the project at a glance and what to do next" width="80%"></p>

## Security

- Export builds and checks first and signs exactly the bytes it checked; the author key stays in your home folder, never in a project.
- A key without a passphrase can be used by anything that runs as you, an agent included; add a passphrase with `mpstudio key protect` if a signature must need you.
- Studio never uploads; pairing is plain HTTP for a network you trust. Details and limits: [docs/security.md](docs/security.md); report a problem through [SECURITY.md](SECURITY.md).

## Contributing

Bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md) (test tiers, the public-content check) and the [code of conduct](CODE_OF_CONDUCT.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Licence

MotionPad Studio is open source under the Apache License 2.0 and may be used commercially. It does not include, and grants no rights in, the mat's sensing and transmission technology, which is protected by patents of Genius Holdings Co., Ltd. Taiwan Branch. The mat, its firmware and the MotionPad app are covered by their own terms, which do not permit reverse engineering. The licence does not grant the name "MotionPad", though your work may say it is compatible with MotionPad. See [LICENSE](LICENSE), [NOTICE](NOTICE) and [THIRD_PARTY.md](THIRD_PARTY.md).
