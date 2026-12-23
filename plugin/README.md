# plugin

The plugin root shared by Claude Code and Codex. One folder, one manifest per host:

```
plugin/
  .claude-plugin/plugin.json   Claude Code manifest
  .codex-plugin/plugin.json    Codex manifest
  .mcp.json                    the MCP server, the same entry for both hosts
  skills/                      a copy of ../skills (see below)
  sync-skills.mjs              writes the version into the manifests and rewrites the copy; --check compares
```

The repository root is also a marketplace for both hosts: `.claude-plugin/marketplace.json` (Claude Code) and `.agents/plugins/marketplace.json` (Codex) each list this folder as the plugin `motionpad-studio`, in a marketplace also named `motionpad-studio`.

`.mcp.json` starts `mpstudio-mcp`, the stdio server of this package (`src/mcp/`), so it must be on your `PATH`. It passes `--root .`: every `projectDir` the tools are given must be inside the folder the host starts the server in (the workspace you opened). Start the host in the folder that holds your game projects; to allow a different folder, register the server yourself with another `--root`. With several agents in that folder, each one's server can reach every game in it: the root README's "One folder, several agents" says how to keep each agent to its own game and how to check that they all run the same tools and author key. For an agent other than these two hosts, `docs/mcp.md` has the server entry.

## Install from the marketplace

The plugin carries the skills and the MCP server entry, not the tools: install the tools first, globally from npm (`npm install -g motionpad-studio`) or from a clone (`npm ci` and `npm link`, below), so `mpstudio-mcp` is on your `PATH`. A copy installed into a game folder, or a command run through npx, does not put it there.

**Claude Code:**

```sh
claude plugin marketplace add genius-gh/MotionPad-Studio
claude plugin install motionpad-studio@motionpad-studio
```

In a session the same is `/plugin marketplace add genius-gh/MotionPad-Studio` and `/plugin install motionpad-studio@motionpad-studio` (Claude Code 2.1.275 or later also takes `/plugin install motionpad-studio --marketplace genius-gh/MotionPad-Studio` in one step). Claude Code starts the server only in a folder you have trusted.

**Codex:**

```sh
codex plugin marketplace add genius-gh/MotionPad-Studio
codex plugin add motionpad-studio@motionpad-studio
```

Codex starts the server in the folder of the session, and without your own environment variables: a `MPSTUDIO_KEY_DIR` or `MPSTUDIO_BROWSER` you set does not reach the plugin's server, which then uses the default key folder and so may sign with another author key. If you use such a variable, leave the plugin's server off and register your own: `codex mcp add motionpad-studio --env MPSTUDIO_KEY_DIR=<folder> -- mpstudio-mcp --root .`

## Updates and the version

One version number: `version` in the root `package.json`. `node plugin/sync-skills.mjs` copies it into `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` and the entry skill `skills/motionpad-game/SKILL.md` (which hands it to `mpstudio doctor --skills-version`, so doctor can tell an installed plugin that is behind the tools), and `npm test` fails when they differ. The marketplace entries carry no version: Claude Code takes the version from `plugin.json` first and ignores one on the entry, and the docs say not to set both. A release raises that number; a push without a new number does not reach Claude Code users who installed from the marketplace.

- Claude Code: `claude plugin marketplace update motionpad-studio`, then `claude plugin update motionpad-studio@motionpad-studio` (restart to apply). Background auto-update is off for a third-party marketplace until the person turns it on under **Marketplaces** in `/plugin`.
- Codex: `codex plugin marketplace upgrade motionpad-studio` refreshes the marketplace copy and the installed plugin with it.
- Installed from a clone (below): after `git pull`, the two Claude Code lines above, and in Codex `codex plugin add motionpad-studio@motionpad-studio` again (`marketplace upgrade` is for Git marketplaces only).
- The tools are updated where they were installed: `npm install -g motionpad-studio@latest`, or `git pull` and `npm ci` in a clone. `mpstudio doctor` compares the tools, the skills and a project.

## Install from a clone (no marketplace)

To run the plugin from a clone, do this once:

```sh
cd MotionPad-Studio
npm ci
npm link                      # puts mpstudio and mpstudio-mcp on your PATH
```

**Claude Code:** start it with the plugin folder for one session:

```sh
claude --plugin-dir /path/to/MotionPad-Studio/plugin
```

The skills appear as `motionpad-studio:<skill>`; the agent loads the entry skill when the person asks for a mat game, and the person can start it with `/motionpad-studio:motionpad-game` (the plain form `/motionpad-game` applies only when the skills are used without the plugin, for example copied into a project). `claude plugin validate /path/to/MotionPad-Studio/plugin` checks the manifest.

**Codex:** a plugin is installed from a marketplace, and the root of the clone is one:

```sh
codex plugin marketplace add /path/to/MotionPad-Studio
codex plugin add motionpad-studio@motionpad-studio
```

(Claude Code takes the clone the same way: `claude plugin marketplace add /path/to/MotionPad-Studio`, then the install line above.) If you only want the tools, `codex mcp add motionpad-studio -- mpstudio-mcp --root .` registers the server without the plugin; `--root .` keeps it to the folder the session works in.

## Skills are copied, not linked

Neither host lets a plugin refer to a folder outside the plugin (Claude Code rejects `..` in a component path; a symbolic link only works when it points inside the installed folder), and both install from a copy of the plugin folder. So `plugin/skills/` is a copy of `skills/`. After you change a skill run `node plugin/sync-skills.mjs`; `npm test` fails when the copy is out of date.

## Consent

- The server can build, check, sign (`export`) and pair. A step that needs the person (a phone scan, a passphrase) opens a local page and the tool answers `waiting-for-person`; a passphrase never passes through the agent. Adding or removing a passphrase and backing up or restoring the author key also go through a local page; the agent gets only the result. Studio never uploads; publishing is the person's. `docs/mcp.md` and `docs/security.md` say what that does and does not guarantee.

## What was checked and what was not

Run on 2026-12-22 on macOS with Claude Code 2.1.355 and Codex 0.178.0, in empty configuration folders, without signing in to either host:

- Every `claude plugin`, `codex plugin` and `codex mcp add` line on this page and in the root README, against this repository on GitHub (version 0.2.0); the install lines, and the update lines for a clone, against a clone as well. The one-step form was run as `claude plugin install motionpad-studio --marketplace genius-gh/MotionPad-Studio`.
- Updating: from a marketplace that held version 0.1.2 and then 0.2.0, the update lines brought the installed plugin to 0.2.0 in both hosts.
- The server: `claude mcp list` connects to it in a trusted folder. A Codex session (started through `codex app-server`) starts it in the session's folder, a tool call answers, and the skills are listed as `motionpad-studio:<skill>`. Without `mpstudio-mcp` on the `PATH` neither host starts it.
- `claude plugin validate` on the plugin folder and on the repository root.

Run on 2026-12-23 on macOS with the engine inside the ChatGPT desktop app (codex 0.179.0-alpha.5.1), in an empty configuration folder, without the app itself: the plugin installs from a local copy of the marketplace, its server starts in the folder of the chat and its tools answer. That engine gives up on a tool after 60 seconds; the server answers before that by itself (`docs/mcp.md`, **A long step**), so no limit has to be raised. For a plugin's server the engine also lists a `tool_timeout_sec` it finds in `.mcp.json`, which its documentation does not mention; whether it keeps to that one was not tried. `docs/mcp.md` has the shorter way into that app, and the one-click bundle for the Claude desktop app.

Read in the documentation, not run: background auto-update being off for a third-party marketplace, and that a version on a marketplace entry is ignored (code.claude.com/docs/en/plugin-marketplaces).

Not checked:

- Anything that needs a signed-in host: a conversation that loads a skill or calls a tool by itself, the `/plugin` forms inside a session, and `claude --plugin-dir` beyond listing what it loads.
- The Codex `interface` fields beyond `displayName`, `shortDescription`, `category`, `capabilities` and `defaultPrompt`.
- Windows.
