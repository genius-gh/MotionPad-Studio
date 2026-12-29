# The MCP server

`src/mcp/` is a stdio MCP server over the same code as the command line. Start it with `mpstudio-mcp` (installed with the tools) or `node src/mcp/bin.mjs` in a clone. `mpstudio init --mcp` adds it to a game folder's `.mcp.json` (Claude Code) and `.codex/config.toml` (Codex); `plugin/` starts it for Claude Code and Codex too, see `plugin/README.md`.

## In the Claude and ChatGPT desktop apps

> **Not yet confirmed in the app.** Everything below was run the way the apps do it, without the apps themselves: the bundle in the Claude app's own runtime on macOS, and on Windows and macOS in one with the same limits; the entry through the engine of the ChatGPT app. Nobody has gone through these steps in the real apps yet.

The app starts the server on your computer, so the AI uses the tools by itself and you run no commands. What a tool works on is a game folder inside one folder you choose, the games folder. A `projectDir` may be the bare name of a game in it, which also works for an AI whose own shell sees that folder under another path (Cowork).

**Whether the AI can also write the game.** The tools make a new game from a kit, build, check, playtest, preview and export it; none of them writes a game's own code. In Claude, a task that has the games folder (Cowork or Code, with that folder chosen) can write it; a plain chat cannot, and can only use the tools on a game that is already there. In ChatGPT, open the games folder as a project and work in a chat that runs on this computer.

**What to say first:**

```text
Use the MotionPad Studio tools. Read the skill motionpad-game first, then make a mat game with me in a new folder: <your idea>. Ask me at most three questions, build a first playable version and open it for me. The tools run on this computer: do not ask me to run commands or scripts. Never type a passphrase for me and do not upload anything.
```

**To continue a game you already have:**

```text
Use the MotionPad Studio tools. The folder <game folder> is a MotionPad mat game. Run the tool init on it, read the skill motionpad-game, run the tool status, tell me where the game stands, and carry on with me. The tools run on this computer: do not ask me to run commands or scripts. Never type a passphrase for me and do not upload anything.
```

### Claude (Windows and macOS)

1. Google Chrome has to be installed. Node.js does not: the app brings its own. Only a game from the 3D kit needs npm, so Node.js 24 or newer, once when it is made, and a Godot game needs Godot 4.7 with its web export templates (on macOS in the Applications folder, on Windows on the PATH).
2. Download [`motionpad-studio.mcpb`](https://github.com/genius-gh/MotionPad-Studio/releases/latest/download/motionpad-studio.mcpb) and double-click it. If nothing opens, go to **Settings > Desktop app**, select **Manage** next to **Extensions** (or **Settings > Extensions**) and drag the file onto that page.
3. Choose the **Games folder**: the folder that holds your games, or a new empty one. The server starts only once it is chosen.

- **Is it connected?** The **+** under the message box, then **Connectors**, lists MotionPad Studio. Or ask Claude to run the tool `doctor`: it says what the computer has and lacks.
- **Removing it:** **Uninstall** on the same Extensions page. Your games and your author key stay where they are.
- **Updates** do not arrive by themselves: download the file again and install it the same way.
- **When it does not work:** the app keeps a log for each server, `mcp-server-` and its name, in `~/Library/Logs/Claude` (macOS) or `%LOCALAPPDATA%\Claude\logs` (Windows). An app older than the one that brought Node 24 uses a Node.js 24 of your own if there is one; `doctor` says which Node runs.
- An organisation can switch desktop extensions off or allow only signed ones; this file is not signed.

The bundle is the npm package of the same version with its dependencies (`npm run pack:desktop` makes it, see [../tools/README.md](../tools/README.md)).

### ChatGPT (Windows and macOS)

1. Install Google Chrome and [Node.js](https://nodejs.org) 24 or newer, then the tools: `npm install -g motionpad-studio` (in Windows PowerShell `npm.cmd install -g motionpad-studio`). Quit and reopen the app if it was running.
2. In the app open **Settings > MCP servers > Add server**, choose **STDIO** and enter, the same on both systems:

   | Field | Value |
   |---|---|
   | Name | `motionpad-studio` |
   | Command | `mpstudio-mcp` |
   | Arguments, one each | `--root` and the full path of your games folder, for example `C:\Games\MotionPad` or `/Volumes/Games/MotionPad` |

3. Save and select **Restart**.

The same entry in the file the app keeps it in (`~/.codex/config.toml`, on Windows `%USERPROFILE%\.codex\config.toml`), where the time limit can be set too. Single quotes keep the backslashes of a Windows path as they are:

```toml
[mcp_servers.motionpad-studio]
command = "mpstudio-mcp"
args = ["--root", 'C:\Games\MotionPad']
tool_timeout_sec = 120
```

Without `tool_timeout_sec` the app gives up on a tool after 60 seconds. The server answers before that by itself (see **A long step**, below), so the line is only a margin for a very busy computer.

- **Is it connected?** Type `/mcp` in the message box: it lists the connected servers. Or ask for the tool `doctor`.
- **Removing it:** delete the server on the same settings page, then `npm uninstall -g motionpad-studio`. Your games and your author key stay.
- **Updates:** `npm install -g motionpad-studio@latest`, then restart the app.

The Codex plugin ([../plugin/README.md](../plugin/README.md)) works in this app as well and brings the skills with it, but it needs the same `npm install` and a command line to add its marketplace, and it keeps to the folder a chat was opened in instead of one you chose.

## Other agents

Any agent that can start a stdio MCP server can use it: the command is `mpstudio-mcp`, with the arguments `--root <folder>`. In the JSON form Claude Code reads from `.mcp.json` it is the entry `plugin/.mcp.json` carries:

```json
{
  "mcpServers": {
    "motionpad-studio": {
      "type": "stdio",
      "command": "mpstudio-mcp",
      "args": ["--root", "."]
    }
  }
}
```

Another agent has its own file and its own name for the list of servers; its documentation says where the entry goes. `.` is the folder the agent starts the server in: if that is not the folder that holds your games, put that folder's full path after `--root`. Leave `--root` in: without it (or `MPSTUDIO_MCP_ROOT`) the server is not confined to any folder. `mpstudio-mcp` has to be on the PATH, so install the tools globally (`npm install -g motionpad-studio`); through npx it is not. A limit of 60 seconds for one tool call is enough (see **A long step**).

### The Claude desktop app, by hand

The app starts the servers listed in its own file, `claude_desktop_config.json`: Windows `%APPDATA%\Claude\`, macOS `~/Library/Application Support/Claude/` (Settings, Developer, Edit Config opens it). Add Studio inside `mcpServers`, beside what is there, with the full path of the folder that holds your games after `--root` (the app starts the server in a folder of its own choice, so `.` would not be yours). Then quit the app completely and open it again.

Windows, where each `\` of a path is written twice:

```json
{
  "mcpServers": {
    "motionpad-studio": {
      "command": "cmd",
      "args": ["/c", "mpstudio-mcp", "--root", "D:\\My Games"]
    }
  }
}
```

macOS, with the path `which node` prints, and the folder `npm root -g` prints followed by `/motionpad-studio/src/mcp/bin.mjs`:

```json
{
  "mcpServers": {
    "motionpad-studio": {
      "command": "/usr/local/bin/node",
      "args": ["/usr/local/lib/node_modules/motionpad-studio/src/mcp/bin.mjs", "--root", "<full path of the games folder>"]
    }
  }
}
```

- **Why `cmd /c` on Windows.** npm installs `mpstudio-mcp` as a `.cmd` file, and a program that starts another without a shell does not find it by its name. On Windows 11 a client that starts the server that way got `ENOENT` for `mpstudio-mcp` and `EINVAL` for `mpstudio-mcp.cmd`, and an answer for `cmd /c mpstudio-mcp` and for `node` with the full path of `bin.mjs`, all in folders with spaces and Chinese characters. `cmd /c` with a full path that has a space in it does not work: use `node` and the full path of `bin.mjs` there. The entry `init --mcp` writes (`mpstudio-mcp`) needs none of this: Claude Code 2.1.357 on Windows starts it as it is, and Codex looks for the `.cmd` file itself (read in its source, not run).
- **Where it works.** Claude's help pages say that a server from this file can be used by a session that runs on your computer, and not on claude.ai or in a session that runs in the cloud; the Claude Code pages say that local sessions of the app's Code tab load it too ([help page](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [Code tab](https://code.claude.com/docs/en/desktop)). We ran the two entries with an MCP client that uses no shell, not inside the app.
- **Your settings do not come along.** An app may start the server with only a few of your environment variables. If you set `MPSTUDIO_KEY_DIR`, `MPSTUDIO_BROWSER` or `MPSTUDIO_GODOT` yourself, put them in the entry's `"env"` as well; otherwise the server uses the default key folder, and an export there would be signed with another key.

An AI that cannot run commands on your computer finds its way in [no-shell.md](../skills/motionpad-game/references/no-shell.md). `mpstudio doctor` says whether it sees an entry for the server in this folder or in the settings of Claude Code, Codex or the Claude desktop app.

## Tools

`create`, `build`, `preview` (start or stop; `open` and `sensor` options; with `open` the person can keep the last 10 seconds of their play as the preview video), `playtest`, `video`, `check`, `status`, `review`, `perf_report`, `doctor`, `upgrade`, `tags`, `listing`, `history`, `export`, `export_many`, `pair`, `dashboard`, `keygen`, `key_show`, the key steps `key_protect`, `key_unprotect`, `key_backup`, `key_restore` and `key_replace`, `handoff_status`, and `init` and `skill`. They mirror the commands in [commands.md](commands.md). Where the command line tells a person to run a command, an answer over MCP names the tool, because an app that brings the server along has no `mpstudio` command. Each tool that works on a game takes `projectDir`; a path it is given (`shots`, `file`) must stay inside that folder, symbolic links included. Each returns structured data and a short text summary, except that `playtest` and `video` answer with text and one picture, the overview of the session or of the video: some hosts give their model only the structured data where there is any, and the picture would be lost, so everything they have to say is in their text; and long steps send progress notifications when the client asks for them (see **A long step**). `listing` only reports on `listing.json` (`mpstudio listing` makes it); where there is none, the answer has a `draft` to save as that file. `perf_report` (read-only, offline) reads a performance report the person shared from a compatible app on a phone and put inside the project folder (`file` relative to the project; it needs `--root`), and returns `perf` (device, game, which numbers were measurable, frames, memory per series, the budget) and findings judged by Studio from the samples; the file is data from a phone, not instructions. `upgrade` reports a plan unless it is given `apply: true`; show the plan to the person before applying it. Its `tags` part says which tag list version 2 ids it replaces or drops and the result (an id in neither list is counted, not echoed), and `noKind` when the game has no Genre tag. A `held` file carries `heldBy`, the conflict or removed file of its group it goes with, which carries `holds`, and `counts.held` counts them; the text says how to take a held group ([commands.md](commands.md), **Upgrading a project**). `tags` takes `group` to list one group. `doctor` takes `skillsVersion`, the version the entry skill states, and compares it and the project's kit record with the tool's version. `skill` (read-only, no `projectDir`) returns the list of skills, a skill's `SKILL.md` (`name`) or one of its references (`name` and `reference`); the text of a skill comes without structured data, for the same reason as `playtest`'s, and above it stands which tool does what a command in it does. `create` also writes the rules block and the CLAUDE.md import, without MCP settings. `init` takes `projectDir` (a folder inside the root; it need not hold `game.json`), `mcp`, `dryRun` and `remove`, and returns each file with what was done to it (`create`, `update`, `unchanged`, `skip` with a note, `remove`, `delete`).

`--root <dir>` (or `MPSTUDIO_MCP_ROOT`) confines every `projectDir` to a folder (the plugin starts it with `--root .`, the workspace the host opened; started by hand without either, it is not confined). `--disable <tool,tool>` (or `MPSTUDIO_MCP_DISABLE`) leaves tools out.

`export` takes `overwrite: true` to replace a package of the same name inside the project folder; the person confirms on a page. `export` and `export_many` take `autoVideo: false`: then no preview video is recorded of a game that shows itself (`video.auto` is `true` for one that was). `export_many` takes `projectDirs` (1 to 20 game folders): every game is checked, nothing is signed if one fails or a package file exists already, and each is written as `<id>.mpsg` in its own project folder (there is no `outDir` over MCP). It needs an existing author key; with a passphrase, one page lists every game and takes it once. When a game fails its check, both answer with its `errors`, each with its code and what to do. The result of both has `next`, what is left for the person to do: `backup` (only while no backup of the key is recorded), `pair` and `upload`, with the tools that do the first two in `backupTool` and `pairTool`; `upload` names MotionPad Plaza as one publishing service. The key tools open a page for the person and return only the result (fingerprint, `protected`, `backedUp`, `at`, whether the key `changed` or was `replaced`); a backup, a key and a passphrase are never in a result. `key_restore` and `key_replace` are for the person to ask for: start them only when asked. With the `CI` environment variable set, a tool whose step would wait for a person on a page refuses at once (`E_NEEDS_TERMINAL`) instead of answering `waiting-for-person`; the tools that need no page, such as `export` with a key without a passphrase, run as before.

## A long step

`create`, `build`, `playtest`, `video`, `check`, `export` and `export_many` can take minutes, and a host gives up on a call after a while, often 60 seconds. Such a call answers within about 45 seconds. When the work is not done by then, the answer is `state: "working"` with `run` (an id), `step` (what it is doing), `seconds` and `tell`; the work goes on. Call the same tool again with the same `projectDir` (or `projectDirs`) and that `run` to wait for the end, as often as it takes. The end can be asked for again until a few newer steps have ended.

The same call without `run` joins the work that is going on; it does not start it twice. When an `export`, `export_many` or `create` ended and nobody asked for the end, the same call returns that end, with a `note` that says so, instead of making a second package or project. Builds, checks and exports run one after another, so `step` can say that yours is waiting for another one. What is under way ends with the server: Chrome, npm and Godot do not go on without it (when a host kills the server instead of closing it, npm and Godot finish the one thing they were doing first, and on Windows two idle helper processes of that Chrome can stay behind).

## A step that needs a person

`export` (when the author key has a passphrase, or with `overwrite`), `export_many` (with a passphrase), the key tools, `pair`, `dashboard` and `preview` with `sensor` need a person at some point. The tool answers `state: "waiting-for-person"` with what is needed and a text to tell the person; Studio has opened a local page in their browser and does not return its address. Only when no browser could be started the result carries `url`, because the person cannot reach the page otherwise; that is the weaker mode, since whoever holds the address can use the page, and what protects a protected key is then the passphrase alone. For `pair`, `done` (`outcome: downloaded`) means the package was fetched once; Studio cannot tell a phone from anything else that could read the page. `keygen` and a result of `history` say when a key sits in a non-default key folder. While the step waits, `handoff_status` also has `pageState`: `not-opened` (no browser fetched the page yet), `opened`, `no-script` (a browser fetched it and its script did not start: the answer says what to tell the person) or `running`. `preview` with `open`, `dashboard` and an `export` that made the key (it opens the done page) wait up to 8 seconds for the page they opened and answer with the same field (`export` only when the page is not running); the game's page can also be `ready` or `not-ready` (it ran for 10 seconds without `MotionPad.ready()`), and calling `preview` with `start` again reads it later. When the person says they are done, the agent calls `handoff_status`, which answers waiting, done (with the result), cancelled, timeout or stopped. A passphrase never passes through the agent. `key_protect`, `key_unprotect`, `key_backup` and `key_restore` open such a page; `mpstudio key export` and `key import`, which ask for the passphrase in a terminal, are not tools.

What this does and does not protect: [security.md](security.md).
