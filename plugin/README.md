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

In a session the same is `/plugin marketplace add genius-gh/MotionPad-Studio` and `/plugin install motionpad-studio@motionpad-studio` (Claude Code 2.1.275 or later also takes `/plugin install motionpad-studio --marketplace genius-gh/MotionPad-Studio` in one step).

**Codex:**

```sh
codex plugin marketplace add genius-gh/MotionPad-Studio
codex plugin add motionpad-studio@motionpad-studio
```

## Updates and the version

One version number: `version` in the root `package.json`. `node plugin/sync-skills.mjs` copies it into `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json` and the entry skill `skills/motionpad-game/SKILL.md` (which hands it to `mpstudio doctor --skills-version`, so doctor can tell an installed plugin that is behind the tools), and `npm test` fails when they differ. The marketplace entries carry no version: Claude Code takes the version from `plugin.json` first and ignores one on the entry, and the docs say not to set both. A release raises that number; a push without a new number does not reach Claude Code users who installed from the marketplace.

- Claude Code: `claude plugin marketplace update motionpad-studio`, then `claude plugin update motionpad-studio@motionpad-studio` (restart to apply). Background auto-update is off for a third-party marketplace until the person turns it on under **Marketplaces** in `/plugin`.
- Codex: `codex plugin marketplace upgrade motionpad-studio` refreshes the marketplace copy.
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

The skills appear as `motionpad-studio:<skill>`; the agent loads the entry skill when the person asks for a floor-mat game, and the person can start it with `/motionpad-studio:motionpad-game` (the plain form `/motionpad-game` applies only when the skills are used without the plugin, for example copied into a project). `claude plugin validate /path/to/MotionPad-Studio/plugin` checks the manifest.

**Codex:** a plugin is installed from a marketplace folder. Create one next to the clone (any folder), with a `.agents/plugins/marketplace.json` that points at this folder, then add the folder as a marketplace and install the plugin from it:

```json
{
  "name": "motionpad-local",
  "plugins": [
    { "name": "motionpad-studio", "source": { "source": "local", "path": "./plugin" }, "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" }, "category": "Developer Tools" }
  ]
}
```

(`path` is relative to the marketplace folder, so put the marketplace folder at the clone's root or copy `plugin/` into it.) If you only want the tools, `codex mcp add motionpad-studio -- mpstudio-mcp` registers the server without the plugin.

## Skills are copied, not linked

Neither host lets a plugin refer to a folder outside the plugin (Claude Code rejects `..` in a component path; a symbolic link only works when it points inside the installed folder), and both install from a copy of the plugin folder. So `plugin/skills/` is a copy of `skills/`. After you change a skill run `node plugin/sync-skills.mjs`; `npm test` fails when the copy is out of date.

## Consent

- The server can build, check, sign (`export`) and pair. A step that needs the person (a phone scan, a passphrase) opens a local page and the tool answers `waiting-for-person`; a passphrase never passes through the agent. Adding or removing a passphrase and backing up or restoring the author key also go through a local page; the agent gets only the result. Studio never uploads; publishing is the person's. `docs/mcp.md` and `docs/security.md` say what that does and does not guarantee.

## What was checked and what was not

Checked against documentation or the installed tool:

- Claude Code: `plugin.json` fields (`name`, `displayName`, `version`, `description`, `license`, `keywords`), the default `skills/` folder and `.mcp.json` at the plugin root, the rule that component paths stay inside the plugin and that a link must point inside the installed folder, `--plugin-dir`, and `claude plugin validate` (from the plugin reference, code.claude.com, and Claude Code 2.1.340 run locally).
- Codex: the manifest location `.codex-plugin/plugin.json`, `skills` and `mcpServers` as `./`-relative paths, the `interface` block, `agents/openai.yaml` with `policy.allow_implicit_invocation`, the local marketplace shape (`.agents/plugins/marketplace.json`, `source.path` inside the marketplace folder). Sources: the Codex plugin documentation and plugins already installed on a Codex machine; `codex mcp add` exists in Codex 0.172.

- Marketplaces (read 2026-12-14): Claude Code, `.claude-plugin/marketplace.json` with `name`, `owner` and `plugins`, an entry's relative `source` resolved from the marketplace root, `claude plugin marketplace add <owner>/<repo>`, version precedence and auto-update off by default (code.claude.com/docs/en/plugin-marketplaces, /plugins/host-marketplace.md, /plugins/marketplace-reference.md); `claude plugin validate .` passes on the repository root with Claude Code 2.1.346. Codex, `$REPO_ROOT/.agents/plugins/marketplace.json`, `source.path` "relative to the marketplace root, start it with `./`", `policy` and `category` on each entry, `codex plugin marketplace add owner/repo` and `codex plugin marketplace upgrade` (developers.openai.com/codex/plugins/build); `codex plugin add <plugin>@<marketplace>` from `codex plugin add --help` (Codex 0.172).

Unverified (no host was installed into, nothing was run in Codex):

- Adding this repository as a marketplace and installing from it, in either host (the repository is not public yet).
- What makes Codex install a newer copy: its docs name the cache folder `~/.codex/plugins/cache/<marketplace>/<plugin>/<version>/` and say that for a local plugin the version part is `local`, but do not say whether `marketplace upgrade` replaces an installed plugin or whether the manifest version matters.

- That Codex starts this plugin's `.mcp.json` entry as written (`"type": "stdio"` and a bare `command`), and how it resolves a `command` that is not on the `PATH`.
- The Codex tool-call timeout: its default is 60 seconds, and `check` and `playtest` take longer. Raise `tool_timeout_sec` for the server in `config.toml` (the section name for a plugin-provided server is unverified).
- The Codex `interface` fields beyond `displayName`, `shortDescription`, `category`, `capabilities` and `defaultPrompt`.
- Windows.
