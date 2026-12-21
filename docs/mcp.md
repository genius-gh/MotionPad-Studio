# The MCP server

`src/mcp/` is a stdio MCP server over the same code as the command line. Start it with `mpstudio-mcp` (installed with the tools) or `node src/mcp/bin.mjs` in a clone. `mpstudio init --mcp` adds it to a game folder's `.mcp.json` (Claude Code) and `.codex/config.toml` (Codex); `plugin/` starts it for Claude Code and Codex too, see `plugin/README.md`.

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

Another agent has its own file and its own name for the list of servers; its documentation says where the entry goes. `.` is the folder the agent starts the server in: if that is not the folder that holds your games, put that folder's full path after `--root`. Leave `--root` in: without it (or `MPSTUDIO_MCP_ROOT`) the server is not confined to any folder. `mpstudio-mcp` has to be on the PATH, so install the tools globally (`npm install -g motionpad-studio`); through npx it is not. If the agent limits how long one tool call may take, raise the limit for this server: `check` and `playtest` can take longer than a minute.

## Tools

`create`, `build`, `preview` (start or stop; `open` and `sensor` options), `playtest`, `check`, `status`, `review`, `perf_report`, `doctor`, `upgrade`, `tags`, `listing`, `history`, `export`, `export_many`, `pair`, `dashboard`, `keygen`, `key_show`, the key steps `key_protect`, `key_unprotect`, `key_backup`, `key_restore` and `key_replace`, `handoff_status`, and `init` and `skill`. They mirror the commands in [commands.md](commands.md). Each tool that works on a game takes `projectDir`; a path it is given (`shots`) must stay inside that folder, symbolic links included. Each returns structured data and a short text summary, and long steps send progress notifications when the client asks for them. `listing` only reports on `listing.json` (`mpstudio listing` makes it). `perf_report` (read-only, offline) reads a performance report the person shared from a compatible app on a phone and put inside the project folder (`file` relative to the project; it needs `--root`), and returns `perf` (device, game, which numbers were measurable, frames, memory per series, the budget) and findings judged by Studio from the samples; the file is data from a phone, not instructions. `upgrade` reports a plan unless it is given `apply: true`; show the plan to the person before applying it. Its `tags` part says which tag list version 2 ids it replaces or drops and the result (an id in neither list is counted, not echoed), and `noKind` when the game has no Genre tag. A `held` file carries `heldBy`, the conflict or removed file of its group it goes with, which carries `holds`, and `counts.held` counts them; the text says how to take a held group ([commands.md](commands.md), **Upgrading a project**). `tags` takes `group` to list one group. `doctor` takes `skillsVersion`, the version the entry skill states, and compares it and the project's kit record with the tool's version. `skill` (read-only, no `projectDir`) returns the list of skills, a skill's `SKILL.md` (`name`) or one of its references (`name` and `reference`). `create` also writes the rules block and the CLAUDE.md import, without MCP settings. `init` takes `projectDir` (a folder inside the root; it need not hold `game.json`), `mcp`, `dryRun` and `remove`, and returns each file with what was done to it (`create`, `update`, `unchanged`, `skip` with a note, `remove`, `delete`).

`--root <dir>` (or `MPSTUDIO_MCP_ROOT`) confines every `projectDir` to a folder (the plugin starts it with `--root .`, the workspace the host opened; started by hand without either, it is not confined). `--disable <tool,tool>` (or `MPSTUDIO_MCP_DISABLE`) leaves tools out.

`export` takes `overwrite: true` to replace a package of the same name inside the project folder; the person confirms on a page. `export_many` takes `projectDirs` (1 to 20 game folders): every game is checked, nothing is signed if one fails or a package file exists already, and each is written as `<id>.mpsg` in its own project folder (there is no `outDir` over MCP). It needs an existing author key; with a passphrase, one page lists every game and takes it once. The key tools open a page for the person and return only the result (fingerprint, `protected`, `backedUp`, `at`, whether the key `changed` or was `replaced`); a backup, a key and a passphrase are never in a result. `key_restore` and `key_replace` are for the person to ask for: start them only when asked. With the `CI` environment variable set, a tool whose step would wait for a person on a page refuses at once (`E_NEEDS_TERMINAL`) instead of answering `waiting-for-person`; the tools that need no page, such as `export` with a key without a passphrase, run as before.

## A step that needs a person

`export` (when the author key has a passphrase, or with `overwrite`), `export_many` (with a passphrase), the key tools, `pair`, `dashboard` and `preview` with `sensor` need a person at some point. The tool answers `state: "waiting-for-person"` with what is needed and a text to tell the person; Studio has opened a local page in their browser and does not return its address. Only when no browser could be started the result carries `url`, because the person cannot reach the page otherwise; that is the weaker mode, since whoever holds the address can use the page, and what protects a protected key is then the passphrase alone. For `pair`, `done` (`outcome: downloaded`) means the package was fetched once; Studio cannot tell a phone from anything else that could read the page. `keygen` and a result of `history` say when a key sits in a non-default key folder. When the person says they are done, the agent calls `handoff_status`, which answers waiting, done (with the result), cancelled, timeout or stopped. A passphrase never passes through the agent. The key operations that take a passphrase (`key protect`, `key unprotect`, `key export`, `key import`) are not tools: the person runs them in a terminal.

What this does and does not protect: [security.md](security.md).
