# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Each version says what a project made with an earlier version should do. The version is the one in `package.json`; the plugin manifests and the entry skill carry the same number, and `mpstudio doctor` compares them with a project's.

## [0.1.2] - 2026-12-16

### What an older project should do

No kit file changed. `mpstudio doctor <dir>` reports a project made with an earlier version as behind: run `mpstudio upgrade <dir>`, read the plan, and run it with `--apply`; it writes no kit file, refreshes the rules block and records 0.1.2 in `game.json`.

### Changed

- Releases are built by `.github/workflows/release.yml` when a GitHub release is published: it runs the checks and the fast tests, attaches `motionpad-studio.tgz` to the release and stages the same file on npm through trusted publishing, with provenance. A maintainer approves the staged version with 2FA before it can be installed (CONTRIBUTING.md, Releasing).

## [0.1.1] - 2026-12-16

### What an older project should do

No kit file changed. `mpstudio doctor <dir>` reports a project made with 0.1.0 as behind (`project-kit`, and `project-rules` because the rules block names the version): run `mpstudio upgrade <dir>`, read the plan, and run it with `--apply`; it writes no kit file, refreshes the rules block and records 0.1.1 in `game.json`.

### Changed

- The package is published on the npm registry as `motionpad-studio`: `npm install -g motionpad-studio` installs it and `npm install -g motionpad-studio@latest` upgrades it. The release file on GitHub (`motionpad-studio.tgz`) stays as the other way, for a computer without the npm registry or a particular file. The package and command names are no longer provisional.
- `package.json` names the repository, the home page, the issue tracker and keywords, and publishes with public access; it is no longer marked private.
- The install docs, the agent prompt in the READMEs and `docs/commands.md`, the entry skill, the plugin README, the hint `create` prints when `mpstudio` is not on the PATH, and `doctor`'s update hint name the npm install first; `npx -y -p motionpad-studio mpstudio <command>` runs one command without a global install.
- The READMEs no longer say that nothing is published.

## [0.1.0] - 2026-12-16

### What an older project should do

A project made with an earlier build has no kit record in `game.json`, so `upgrade` cannot tell your changes from the kit's: every kit file that differs from the current kit is listed as a conflict with a diff and left alone, kit files the project lacks are offered, and files that match are recorded. Run `mpstudio doctor <dir>`, then `mpstudio upgrade <dir>`, read the plan, and run it with `--apply`; then take the kit's changes you want from the diffs by hand. From then on `upgrade` updates the files you did not change by itself.

- **Saving progress.** New guide `skills/motionpad-game/references/saving.md` (what to keep, `MotionPad.storage` when the host has it, else `localStorage` or `user://`, versioned and never blocking). The Godot kit keeps the best score (`scripts/save_record.gd`, the `Save` autoload, `test/save_test.gd`, shown in the menus). Older Godot project: take `save_record.gd`, `save.gd`, `save_test.gd`, the `Save` autoload line in `project.godot`, the `build.tests` entry and the `board.gd` changes from the `upgrade` diffs if you want it.
- **Saves in the preview.** `mpstudio preview` gives a project `MotionPad.storage` with the host's limits, kept in Studio's state folder; `mpstudio clean <dir> --saves` empties it. Nothing to do; a game that saves through `MotionPad.storage` now takes that path in the preview instead of the browser fallback.
- **Kit record and `upgrade`.** `create` now records the Studio version, the kit and file fingerprints in `game.json` (`studio`). Older project: run `mpstudio upgrade <dir>` once (plan, then `--apply`); it records what matches the kit and counts the rest as yours.
- **Languages.** `game.json` takes `languages` (the languages the game's text is in), and the kit menus come in four languages. Older project: add `"languages": ["en"]` (or the real list) to `game.json`; for the menus, merge the kit's `src/menu.js` and `src/menu-ui.js` (Godot: `project/scripts/menu.gd`) from the diffs `upgrade` shows.
- **Listing texts in the package.** `listing.json` in the project folder holds the title, summary, description and update notes per language and the age rating; `export` packs it into the game, signed, with `"listing": "listing.json"` in the manifest, so a publishing service can fill in its form from it. `mpstudio listing` now makes `listing.json` (it no longer makes `LISTING.md`), `check` and `export` check it (`E_LISTING_*`, `W_LISTING_*`) and `check` warns when there is none. Older project: run `mpstudio listing <dir>`, write the texts in every language the game declares, and copy anything you want to keep from an old `LISTING.md` (which stays in your project and is never packed). A `listing.json` at the top of the output folder must move next to `game.json`.
- **Tag list version 2.** Tags are genre and mechanic ids from a fixed list, up to six. Older project: run `mpstudio tags <dir>`; replace any tag it reports as unknown with ids from the list.
- **Two-cell menus confirm with both cells at once, and hints show the tile to step.** Older project: merge the kit's menu files from the diffs `upgrade` shows; text that names cell numbers or keyboard keys now draws `W_TEXT_CELL_NUMBER` or `W_TEXT_KEYBOARD_ONLY` warnings from `check`: reword it.
- **Host mode and screen sizes in `check` and `playtest`.** A game must start without a tap, keep moving and honour pause the way a compatible app runs it. The host-mode session and the two screen sizes run one game page at a time, each closed when it is done. Older project: run `mpstudio check <dir>` and fix the new `W_HOST_*` and `W_VIEWPORT_*` warnings and `E_HOST_READY_TIMEOUT`.
- **Stricter package rules.** The entry page must sit at the top of the output folder, no file may be under the folder the host serves from (`__motionpad`), and the size limit is split into `packageBytes` and `unpackedBytes`. Older project: run `check`; move what it refuses.
- **Game sound.** `check` and `export` enforce the game-sound rule. Older project: run `check` and follow `game-audio` for anything it reports.
- **Rules for the agent in the project.** `mpstudio init` writes a rules block into `AGENTS.md` (and an import of it into `CLAUDE.md`) that names the skills by `mpstudio skill <name>` instead of a path in a Studio folder; `create` runs it on every new project (`create --mcp` adds the MCP entries too), the kits' `AGENTS.md` no longer hold a Studio path, `upgrade` compares `AGENTS.md` without the block and `--apply` refreshes the block, and `doctor <dir>` says whether the block is this version's (`project-rules`). The skills name each other and their references as `mpstudio skill <name> [file]` and say at the top and bottom which skill to read instead. Older project: run `mpstudio upgrade <dir>` (plan, then `--apply`): the kit's new `AGENTS.md` replaces the old one if you did not change it, and the block is added. If you changed it, take the kit's text from the diff and run `mpstudio init <dir>` (add `--mcp` for the MCP server).
- **`npm-shrinkwrap.json` is in the package.** An install from the release file does not follow it yet: with npm 11.12, installing the packed file from a local path resolved four dependencies to newer versions than it lists. Nothing to do.
- **Author key notice.** `keygen` no longer says a key made with a passphrase has none. Nothing to do.
- **Headless agent runs.** `mpstudio preview <dir> --stop` stops a preview of that project started elsewhere (an agent's background shell); the skills tell a one-shot run to stop its preview before it ends. A local server the sandbox refuses (`listen EPERM` or `EACCES`) is now `E_LISTEN_BLOCKED`, which points to the MCP tools instead of `doctor`. `zh-Hant` and English listing texts no longer draw `W_LISTING_LANG_NOT_DECLARED`, so a game in one language can reach no listing warning. The waiting-for-person text says the page lives only while the session runs and for how long; without a terminal the backup hint names `mpstudio key backup` only. Nothing to do.

### Added

- `mpstudio` command line and an MCP server over the same code: `create`, `build`, `preview`, `playtest`, `check`, `status`, `review`, `doctor`, `tags`, `listing`, `history`, `dashboard`, `export`, `pair`, `keygen`, `key show`, `verify`, `clean`.
- Three starter kits: `webgl-2d`, `webgl-3d` (three.js) and `godot` (Godot 4 web export); five finished example games.
- `check`: static scan, a headless session per declared mat layout under the host's security rules, sound-file measurement and a whole-session sound measurement; structured findings with stable codes and `--json`; stricter limits a channel can publish.
- `export`: builds and checks first, signs the same bytes it checked, reads the result back, writes a signed `.mpsg` package; export history kept outside the project.
- Author key with an optional passphrase, encrypted backups and a backup record.
- A local page that opens in the browser for a step that needs a person: a scan page for the phone, a passphrase page, a done page. Commands print `waiting-for-person: ...` and wait; exit codes 0 done, 1 failed, 2 usage, 3 cancelled, 4 timeout. Over MCP a tool answers `waiting-for-person` and `handoff_status` follows up.
- `pair` offers a package once over the local network; `preview --sensor` lets a phone act as the mat.
- Read-only dashboard with tutorials; tags, the listing texts packed with the game (`listing.json`, with `test/vectors/listing-v1.json` for other implementations) and a reader for a review report file.
- `check` warns about cell numbers (`W_TEXT_CELL_NUMBER`) and keyboard keys (`W_TEXT_KEYBOARD_ONLY`) in text a player reads, and about fullscreen, pointer lock, `window.open` and dialogs in the source (`W_APP_UNSUPPORTED_API`), with file and line.
- Skills for the agent (also packaged as a plugin for Claude Code and Codex), and a public-content check for this repository.
- Marketplace files for Claude Code (`.claude-plugin/marketplace.json`) and Codex (`.agents/plugins/marketplace.json`); the plugin manifests and the entry skill carry the `package.json` version.
- `mpstudio upgrade <dir>` (and the MCP tool `upgrade`): compares a project's kit files with the current kit, prints a plan, and writes with `--apply` only the files the author did not change.
- `mpstudio doctor` reports the tool version and compares it with the skills' (`--skills-version`) and the project's kit record; the entry skill runs it first.
- `mpstudio init [dir] [--mcp] [--dry-run] [--remove]` (and the MCP tool `init`): a rules block between `motionpad` markers in `AGENTS.md`, a `CLAUDE.md` block that imports it, and with `--mcp` the project MCP entries in `.mcp.json` and `.codex/config.toml`, added next to what is there; running it again only updates the block.
- `mpstudio skill [name] [reference]` (and the MCP tool `skill`): the skills that ship with the tools, read by name.
- `tools/release-pack.mjs` (`npm run pack:release`): the release file `motionpad-studio.tgz` from `npm pack`, with its sha256 and the public-content check over its files; README and `docs/commands.md` give the one-line install from the latest release and the prompts for an agent.
- README in four languages, contributing, security and conduct files, issue and pull request templates, CI.

### Changed

- An agent can run everything up to a signed package. The first `export` creates an author key without a passphrase when there is none; an existing output file is not replaced (`name-2.mpsg`). The key steps (`key protect`, `key unprotect`, `key backup`, `key export`, `key import`, `keygen --force`) ask in a terminal of your own; when an agent starts them, a page opens in your browser where you type the passphrases, choose the file or confirm, and the agent gets only the result (MCP: `key_protect`, `key_unprotect`, `key_backup`, `key_restore`, `key_replace`). A backup is an encrypted file your browser downloads, counted as a backup once you confirm on the page that it was saved; replacing a key, or restoring over another one, is refused until the current key has a recorded backup and then needs the first 4 characters of its fingerprint. After an export the done page offers "set a passphrase" and "back up the key". `export <dir> <dir>...` (MCP `export_many`) signs up to 50 games with the passphrase typed once. With the `CI` environment variable set, a step that would wait for a person on a page is refused at once (`E_NEEDS_TERMINAL`). Nothing to do for a project. Anything that ran `export --overwrite` without a terminal now waits for the person to confirm on a page.
- Games must keep their sound clear of the mat; the game-sound rule is enforced by `check` and `export`.
- Windows: commands printed for a person or agent use `mpstudio.cmd`, and `doctor` says to type it in PowerShell, where the `mpstudio.ps1` shim is blocked unless scripts are allowed. The next steps `create` prints are separate commands, since Windows PowerShell 5.1 refuses `&&`. `check` and `playtest` end Chrome's process tree when a session is over instead of waiting for Chrome's own shutdown.
- When an environment (often an agent sandbox) refuses to start Chrome or Godot, the error says so instead of reading like a missing program.
- The entry skill `motionpad-game` may be loaded by the agent when the person asks for a floor-mat game; it no longer waits for the person to type its command.
- The README opens with three prompts to paste to an agent: install and set up, start a game, finish and try it on a phone.
- `playtest` and `check` also run the game in host mode, the way a compatible app runs it (layout and seats, clock replies, steps as messages, release and pause, resume, no key or touch input), once per declared layout, and load it at a 20:9 phone and a 4:3 tablet size. New codes: `E_HOST_READY_TIMEOUT`, and the warnings `W_HOST_WAITS_FOR_TAP`, `W_HOST_NO_PROGRESS`, `W_HOST_PAUSE_IGNORED`, `W_VIEWPORT_FIT`, `W_VIEWPORT_ERROR`.
- On-screen instructions show which tile to step without a cell number: the kits' menu hint bar draws the player's own tiles with the one to step lit, followed by the action word (`hintItems`, `tileGlyph`); its text reads cells as directions, and the skills state the rule with examples.
- The public-content check also flags a number assigned to a frequency-named key; the example sound scripts state their low-pass cutoffs as fractions of the game-sound ceiling.

### Security

- Local servers answer only their own address, refuse foreign origins, cap connections and stop after wrong codes; project paths are confined, symbolic links included; see `docs/security.md`.
