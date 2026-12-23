# skills

Methods for a coding agent (Claude Code, Codex) that builds floor-mat web games with MotionPad Studio. Each folder is one skill: a short `SKILL.md` that says when to load it and what to do, and `references/` files that are opened only when needed. The same files serve both hosts.

## Map

| Skill | Load when | Next |
|---|---|---|
| `motionpad-game` | the entry that walks the whole flow: read it first; see "Starting the entry skill" below | `mat-game-design` |
| `adapt-game` | the person already has a web game to bring to the mat | `playtest-and-check` |
| `mat-game-design` | designing mechanics, players, layouts, the screen; filling the concept template | `technique-picker` |
| `technique-picker` | choosing techniques; or when the user names a game-development term | the stack skill |
| `webgl-game` | building with canvas, WebGL, or three.js | `game-audio`, `playtest-and-check` |
| `godot-game` | building with Godot 4 web export | `game-audio`, `playtest-and-check` |
| `game-look` | a prototype plays and has no look yet; the person says it is ugly or wants a certain feeling | `playtest-and-check` |
| `game-audio` | adding or changing any sound | `playtest-and-check` |
| `playtest-and-check` | verifying a build, reading a failed check | `export-game` |
| `export-game` | the person wants to export, share, or pair | none |

## Naming convention

A bare name in backticks inside a technique file or a skill (`debounce`, `telegraphing`) is a technique, found at `technique-picker/references/techniques/<name>.md`. A name with a slash is a path relative to this folder or to the skill's own folder.

## Starting the entry skill

These skills are installed with the tools, at the same version. An agent reads one with `mpstudio skill <name>` (`mpstudio skill` lists them, `mpstudio skill <name> <file>` prints one of its `references/` files; over MCP, the `skill` tool), never by a path, which moves when the tools are upgraded or run through npx. `mpstudio init` writes this into a game folder's `AGENTS.md`, so an agent that opens the folder starts with `mpstudio skill motionpad-game`. With the plugin installed, a person can also type `/motionpad-studio:motionpad-game` (Claude Code names plugin skills `<plugin>:<skill>`). Every other file in this folder says just `motionpad-game`.

## Load order for a new game

1. `motionpad-game` (the flow)
2. `mat-game-design` (concept, layouts)
3. `technique-picker` (choose, and note what was picked and what was not)
4. `webgl-game` or `godot-game` (build)
5. `game-look` (the look, once it plays)
6. `game-audio` (sound)
7. `playtest-and-check` (verify, repeat 4 to 7)
8. `export-game` (export, then hand the file to the person)

## Load order for a game that already exists

`adapt-game`, then `playtest-and-check` and `export-game`. The design skills are read only for what the person asks to add.

Load only what the current step needs; the references say which file to open.

## Tools the skills name

The skills write the method and say which tool to use; they never replace the tool. Tools exist as MCP tools and as `mpstudio` subcommands of the same names: `create`, `build`, `preview`, `playtest`, `check`, `status`, plus `export` (several games with one passphrase: `export <dir> <dir>...`, MCP `export_many`), `pair`, `dashboard`, `keygen` and `key show` (MCP: `key_show`); a tool that needs a person answers `waiting-for-person` and `handoff_status` follows up. `init` connects a folder to these skills (and to the MCP server with `--mcp`), and `skill` prints one. On the command line only: `clean` (removes build output when the work is finished) and `verify`. The key steps are tools too (`key_protect`, `key_unprotect`, `key_backup`, `key_restore`, `key_replace`; on the command line `key protect`, `key unprotect`, `key backup`, `key import`, `keygen --force`): each opens a page where the person finishes it. With `CI` set, a step that would wait for a person on a page is refused at once.

## Layout of technique-picker

```
technique-picker/SKILL.md                 five questions on the whole game, ten on a step, what never goes and what usually harms
technique-picker/references/<category>.md eleven category files, one line per technique
technique-picker/references/kinds.md      one question per Genre tag
technique-picker/references/techniques/   one file per technique, with plain JS and Godot 4 code and a test
technique-picker/references/index.md      all 309 source terms with a verdict
```

## Notes for maintainers

- Code samples in `technique-picker/references/techniques/` come in pairs: an implementation block and a test block marked `// src/<name>.js` and `// test/<name>.test.js`, written to run with `node --test`. GDScript samples are complete scripts.
- Numbers in the techniques are starting points for feet, not measurements; the files say so.
- The ten questions about a step keep their numbers: the example games cite them.
- Third-party material: `THIRD_PARTY.md`.
