---
name: motionpad-game
description: Start or continue a MotionPad floor-mat game, from a first playable prototype to a signed .mpsg package. The entry point that names the next skill and the tool for each step. Load it when a person wants to make or continue a floor-mat game; a person can also start it with /motionpad-game (/motionpad-studio:motionpad-game with the plugin).
---

# MotionPad game: the whole flow

Where to go: read a skill with `mpstudio skill <name>` (with the plugin it is also in your skill list). If the project folder's `AGENTS.md` has no `motionpad:begin` line, run `mpstudio init .` there first: it writes the rules that bring the next session back here. `check` or `playtest` fails: `mpstudio skill playtest-and-check`. A sound is refused: `mpstudio skill game-audio`. Exporting, signing or a phone: `mpstudio skill export-game`.

You are helping a person make a web game for a 3x3 floor mat that people step on with their feet. The game runs in a browser engine, reads the mat only through `window.MotionPad`, and leaves as a signed `.mpsg` package. Work in short loops and show the person something playable early.

Rules that hold for every step:

- The person decides the concept and what to keep. You propose, build, and report.
- Tools do the checking. Run the tool, quote its result, do not claim "passes" from memory.
- You can run everything up to a signed package, `export` and `pair` included. When a step needs the person (a phone scan, a key passphrase) Studio opens a page for them and says `waiting-for-person`: relay it and wait for them (see `export-game`). A passphrase never passes through you; the key steps (passphrase, backup, restore, replacing the key) you may start, and the person finishes them on a page (see `export-game`). Publishing is theirs too: Studio never uploads.
- Write nothing in the project that sends data anywhere. The game has no network, no accounts, no analytics.

## First: are the tools, the skills and the project the same version?

These skills are version 0.2.0. Before anything else, run `mpstudio doctor --skills-version 0.2.0` (in a game project folder, or with the folder as `mpstudio doctor <dir> --skills-version 0.2.0`; over MCP, the `doctor` tool with `skillsVersion: "0.2.0"`). It compares, on this computer only, the tools, these skills and the project's kit, and says which one is behind:

- `skills-version` or `project-kit` says the tools are older, or doctor refuses `--skills-version` (an unknown option) or the `skillsVersion` argument: the tools are older than these skills. Tell the person to update the tools (doctor's `next:` line: `npm install -g motionpad-studio@latest`, or the same `npm install -g` line they installed with from a release file) before you go on.
- `skills-version` says the skills are older: tell the person how to update the plugin or the copied skills (its `next:` line), and that they should start a new session afterwards.
- `project-kit` says the project is older or has no kit record, or `project-rules` says its rules block is missing or older: offer `mpstudio upgrade <dir>` (it also refreshes the rules block, and rewrites tags from tag list version 2). Run it without `--apply` first, show the person the plan (what would be updated, what would be added, and every conflict with its diff), and run it with `--apply` only when they agree. A conflict is a file the person or you changed: it is never overwritten; merge the kit's change by hand only if the person wants it. A `held` file is a kit file that goes with a conflict or a removed (deleted or moved) file of its group, a kit module and its tests, and is not written either; a conflict merged by hand stays one, so its group stays held on every upgrade. To take a held group, follow the steps the plan prints under the file that holds it: copy that file to a folder outside the project, put the kit's in its place, run `--apply` again, then make the changes again in the kit's new file. Never copy the old file back: beside the rest of the kit's new group it can stop the build. Then read the release notes (`CHANGELOG.md` in the Studio repository) for what else an older project should change.

Do not stop the work over a version warning the person chose to leave; say it once.

## Two ways through

The tool is `mpstudio <name>` (in Windows PowerShell `mpstudio.cmd <name>`). If it is not on the PATH, Studio is not installed: tell the person the install line in the README and wait; do not run it from a folder path. `create` also runs `mpstudio init` on the new folder.

- **Short path (default for a first game):** ask at most three questions (step 1 notes), write a three-line concept in chat, then `create` and build a first playable prototype. Show its screenshot. Right after, write `CONCEPT.md` and `DESIGN-CHOICES.md` from what you built and what the person said (steps 1 and 2), and carry on from step 5.
- **Full path:** the table below in order, concept and technique notes before any code. Use it when the person asks for a design first, or the game is large (several players, several levels).

Either way both notes exist before step 8 and before the person exports.

## The flow

| # | Step | Tool (CLI `mpstudio <name>`) | Load next |
|---|---|---|---|
| 1 | Concept: who plays, how many, what the feet do, one-sentence loop. Fill the concept template. | none | `mat-game-design` |
| 2 | Choose the techniques that fit the concept. Record picks and rejects in `DESIGN-CHOICES.md`. | none | `technique-picker` |
| 3 | Pick a stack: WebGL (plain canvas or three.js) or Godot 4 web export; neither is the default. | none | `webgl-game` or `godot-game` |
| 4 | Scaffold the project. | `create` | the stack skill |
| 5 | Build loop: change code, `build`, `preview`, look at it, repeat. | `build`, `preview` | the stack skill |
| 6 | Sound: choose, process, measure. | `check` (audio part) | `game-audio` |
| 7 | Playtest with scripted and keyboard input, read the screenshots. | `playtest` | `playtest-and-check` |
| 8 | Run the full check until it says PASS. | `check`, `status` | `playtest-and-check` |
| 9 | Pick the tags, up to 8 (edit `tags` in `game.json`; the list and each group's limit are in `mpstudio tags`): first the Genre, at least one, and the Play mode, then Mechanics, Theme & look and Occasion & mood, starting from the concept's genre and mechanics (`mat-game-design`, `export-game` step 4a), set `languages` in `game.json` to the languages the game's text is in (English recommended, one language is fine; see `docs/game-package.md`) and write the listing texts in `listing.json`, which `mpstudio listing` makes in the project folder (run it in the shell, it is an ordinary project edit; the MCP tool `listing` only reports and never creates the file): title, summary and description in every declared language, see `export-game` step 4b. `export` packs it into the game. Then run `export` (see `export-game`) and tell the person where the file is and the two ways on. When the work is finished, `clean` removes build output. | `tags`, `listing`, `clean` | `export-game` |

In a one-shot or headless run (such as `claude -p` or `codex exec`), do not leave a preview running: stop it before you finish with `mpstudio preview <dir> --stop` (MCP: the `preview` tool with `action: "stop"`). A preview left running keeps the run from ending. `playtest` and `check` need no preview.

`status` shows where the project stands at any time. Run it when you resume work. If the person is new or cannot see the project, offer `mpstudio dashboard` (CLI or the `dashboard` tool; it opens in their browser): a read-only page with the results, the mat and tutorials.

## Choosing a stack

Studio ships two starters. Neither is the default: the person, or you, picks one for the game at hand.

- **WebGL** (`webgl-game`): plain canvas or three.js, written in JavaScript. Nothing to install; small output.
- **Godot 4 web export** (`godot-game`): the Godot editor and GDScript. The person installs Godot and its web export templates; the output is larger and runs on one thread. Its web export has a known memory problem on phones: before choosing it, read "Before you build: memory on phones" in `mpstudio skill godot-game` and look up whether it is fixed upstream.
- Any other stack is allowed if the package rules hold (relative paths, no network, mat input only through `window.MotionPad`). Studio checks and exports it but gives no template.

## Step notes

1. Concept. On the short path this is three lines in chat and the notes follow the prototype. Ask at most three questions: how many people at once, whether the mat is the board or a controller for a scene, how long one round lasts. Then write the concept in the template from `mpstudio skill mat-game-design concept-template.md` (before building on the full path, right after the prototype on the short path) and read it back in two sentences.
2. Techniques. The list is long on purpose; you must choose a small subset. Copy `mpstudio skill technique-picker design-choices-template.md` into the project root as `DESIGN-CHOICES.md` and fill it as you go.
3. Scaffold. `create` takes a folder name, an id, a title, and a kit. Check the result with `status`. Then put the Genre that fits the concept in `tags` in `game.json` (one or two ids from `mpstudio tags --group kind`): `check` and `export` refuse a game without one. The other tags come at step 9.
4. Build loop. Title, level-select and results screens follow `mpstudio skill mat-game-design menus.md` (the kits already ship a menu module and use it). Keep game rules in a plain module with no DOM or engine calls, so rules can be tested with scripted events (`mpstudio skill technique-picker scripted-events.md`).
5. Before saying "done", show the person the screenshot `playtest` saved (one image at the end of the scripted session; a shots file gives more, see `playtest-and-check`) and describe it, and say what you could not verify (a real mat was not used; a computer pass is not a phone pass).

## When the person says

- "make it harder / easier": change a parameter listed in `DESIGN-CHOICES.md`, not the structure; rerun `playtest`.
- "it feels laggy": see `mpstudio skill technique-picker techniques/instant-feedback.md` and `mpstudio skill technique-picker techniques/input-to-photon.md`.
- "players keep missing": widen windows and add forgiveness (`step-response-and-forgiveness` category).
- "add multiplayer": reopen `mat-game-design` (layouts) before touching code, and `mpstudio skill mat-game-design menus.md` for who operates the menus.
- "save the best score / progress": `references/saving.md` (what to keep, `MotionPad.storage` with a browser fallback, versioned and never blocking).
- "export it": follow `export-game`; run the protocol in `export-game`: export, relay any waiting step, then tell the person where the file is and the two ways on.

## Honest limits to state

- Keyboard and a phone used as a sensor are the only inputs available on a computer. Timing numbers in the skills are starting points, never measured on a real mat; tune them by watching people play.
- A pass on the computer does not prove the game runs in the player app on a phone. Say so every time you report.

## Not in this skill

- the mat, layouts, players and menus: `mpstudio skill mat-game-design`
- which techniques to add: `mpstudio skill technique-picker`
- how to build with a stack: `mpstudio skill webgl-game` or `mpstudio skill godot-game`
- reading a failure: `mpstudio skill playtest-and-check`
- sound: `mpstudio skill game-audio`
- export, keys and phones: `mpstudio skill export-game`
