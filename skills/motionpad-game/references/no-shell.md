# You cannot run commands on the person's computer

For an AI whose shell is another machine (a desktop app with its own shell, a cloud session) or that has none (a chat). Studio, the game folder and the browser are on the person's computer. Everything you hand them to click costs them time, so take the first of these three that works.

## 1. Look for Studio's tools

Are `build`, `check`, `playtest`, `preview`, `export` and `handoff_status` among your tools (a server called `motionpad-studio`)? It is Studio's MCP server and runs on the person's computer. Use it for everything and ask for no scripts:

- `skill` gives you the skills, `playtest` a picture of the game, `check` the result with what to fix.
- `preview` with `open: true` opens the game in their browser. `export`, `pair` and `key_backup` open a page for them; you relay `tellThePerson` and call `handoff_status` when they say they are done.

The tools build, check and export a game; apart from `create` they write none of its code. To change the game you also need its folder (a folder the person connected, or a file tool of yours).

Then go back to `mpstudio skill motionpad-game` (the `skill` tool with `name: "motionpad-game"`).

## 2. No such tools: help the person connect the server, once

This works in an app that starts servers on the person's computer. It cannot work on a web page, in a session that runs in the cloud, or in an app without MCP: go to 3.

The Claude and ChatGPT desktop apps: the section "In the Claude and ChatGPT desktop apps" of https://github.com/genius-gh/MotionPad-Studio/blob/main/docs/mcp.md is the shortest way; in the Claude app it is one file to open with a double click, and neither Node.js nor anything of Studio's has to be installed before.

Every other way, the one by hand below too, needs the tools installed first (`npm install -g motionpad-studio`, README). Claude Code and Codex: `mpstudio init . --mcp` in the game folder.

By hand, in the Claude desktop app: Settings, Developer, Edit Config opens `claude_desktop_config.json` (Windows `%APPDATA%\Claude\`, macOS `~/Library/Application Support/Claude/`). Ask for one thing, the full path of the folder that holds their games, and give them the whole entry with that path in it, ready to paste. An entry that is there already stays: add this one beside it, inside `mcpServers`.

Windows (each `\` of a path is written twice):

```json windows
{
  "mcpServers": {
    "motionpad-studio": {
      "command": "cmd",
      "args": ["/c", "mpstudio-mcp", "--root", "D:\\My Games"]
    }
  }
}
```

macOS: write both paths in full, because an app is not started with the terminal's PATH. `which node` prints the first; the second is what `npm root -g` prints, followed by `/motionpad-studio/src/mcp/bin.mjs`.

```json macos
{
  "mcpServers": {
    "motionpad-studio": {
      "command": "/usr/local/bin/node",
      "args": ["/usr/local/lib/node_modules/motionpad-studio/src/mcp/bin.mjs", "--root", "<full path of the games folder>"]
    }
  }
}
```

They save the file, quit the app completely (closing its window is not enough) and open it again. The tools are there in a new chat, or in a session that runs on this computer; according to Claude's help pages, claude.ai and cloud sessions cannot use a server from this file. We ran both entries with an MCP client, not inside the desktop app itself. More: `docs/mcp.md`.

## 3. No server possible: scripts, as few as you can

Three files, no more: one for all that needs no eyes, one to play, one to export. Give each file complete, ready to save. The person saves them in the game's folder, next to `game.json`, and double-clicks. You read the `.log` file each one writes; if you cannot open files on their computer, ask them to attach it.

Rules that keep them working on Windows:

- A `.cmd` file. In it, `call` before every `mpstudio.cmd`; without it the script ends after the first one.
- `mpstudio.cmd`, not `mpstudio`: in PowerShell `mpstudio` is a script that Windows blocks. Write long options, `node --version` and not `node -v`: a PowerShell function that passes a command on takes `-v` for its own `-Verbose`, and what is left, `node` alone, waits for typing.
- Only plain English letters in the file, and no path. `cd /d "%~dp0"` goes to the folder the file is in, whatever its name, spaces and Chinese characters included.
- `< nul` on a command, so that nothing waits for typing where nobody sees it.

`1-check.cmd`: the versions, what the computer lacks, and the whole check (it builds the game first).

```bat 1-check.cmd
@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Checking the game. This takes a few minutes. This window says when it is done.
echo == which mpstudio runs: the first line > 1-check.log
where.exe mpstudio.cmd >> 1-check.log 2>&1
call mpstudio.cmd --version >> 1-check.log 2>&1 < nul
echo == node >> 1-check.log
node --version >> 1-check.log 2>&1 < nul
echo == doctor >> 1-check.log
call mpstudio.cmd doctor . >> 1-check.log 2>&1 < nul
echo == check >> 1-check.log
call mpstudio.cmd check . >> 1-check.log 2>&1 < nul
echo == exit code %errorlevel% >> 1-check.log
echo Done. The result is in 1-check.log, next to this file.
pause
```

`2-preview.cmd`: opens the game in their browser. After 20 seconds the window shows what Studio saw of the page, and the log has it too.

```bat 2-preview.cmd
@echo off
chcp 65001 >nul
cd /d "%~dp0"
start "" /b cmd /c "mpstudio.cmd preview . --no-build --open > 2-preview.log 2>&1 < nul"
echo The game opens in your browser. Keys Q W E, A S D and Z X C are the nine tiles.
ping -n 21 127.0.0.1 >nul
type 2-preview.log
echo.
echo When you have finished playing, press a key here to stop the preview.
pause >nul
call mpstudio.cmd preview . --stop
```

`3-export.cmd`: checks once more, signs, and writes the package. Run it when the person has seen the game and wants the file.

```bat 3-export.cmd
@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Exporting. This takes a few minutes. If a page opens in your browser, do what it says.
echo A passphrase is only ever typed on that page: not in this window and not in a chat.
call mpstudio.cmd export . > 3-export.log 2>&1 < nul
type 3-export.log
pause
```

The log ends with `next:` lines, what is left to do. For the phone, give `3-export.cmd` again with `export .` changed to `pair <file>.mpsg` and the log called `4-phone.log`: a page opens with the code to scan.

On macOS one line in Terminal does the first step: `cd "<the game's folder>" && { mpstudio --version; mpstudio doctor .; mpstudio check .; } > 1-check.log 2>&1 < /dev/null`.

## The key: pages, never a script that logs

Backing up the author key and giving it a passphrase are done on a page, not in a terminal: `mpstudio.cmd key backup` and `mpstudio.cmd key protect` open one in their browser. The person types there and their browser downloads the backup. Never ask for a passphrase, never write one into a script, and do not send these two commands to a log. After an export the done page has buttons for the same.

## A page is blank

Something in that browser kept the page's script from starting. What it was cannot be seen from here, so do not name a cause to the person that nobody checked.

- A page Studio opened says so itself: they copy the whole address from the address bar, the part after the `#` included, and open it in a private window or in another browser. The address is private: they do not send it to you.
- The preview has no private address: it is the `open http://127.0.0.1:...` line of `2-preview.log`. A `page:` line there says that the page did not come up.
- The done page of an export can be opened again for 2 minutes. After that nothing is lost: the package is written, and `mpstudio.cmd key backup` opens a new page.

## An old copy on the computer

The first line `where.exe mpstudio.cmd` prints (in `1-check.log`) is the copy that runs, and the version line under it is its version. Read the skills from that copy (`mpstudio.cmd skill motionpad-game`, or the `skill` tool), not from a Studio folder you find on the disk: that folder may be older and say other things. `doctor` says when tools, skills and project do not match.
