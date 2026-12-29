---
name: motionpad-game
description: Start or continue a MotionPad floor-mat game, from a first playable prototype to a signed .mpsg package. The entry point that names the next skill and the tool for each step. Load it when a person wants to make or continue a mat game; a person can also start it with /motionpad-game (/motionpad-studio:motionpad-game with the plugin).
---

# MotionPad game: the whole flow

Where to go: read a skill with `mpstudio skill <name>` (with the plugin it is also in your skill list). If the project folder's `AGENTS.md` has no `motionpad:begin` line, run `mpstudio init .` there first: it writes the rules that bring the next session back here. `check` or `playtest` fails: `mpstudio skill playtest-and-check`. A sound is refused: `mpstudio skill game-audio`. Exporting, signing or a phone: `mpstudio skill export-game`.

You are helping a person make a web game for a 3x3 mat that people step on with their feet. The game runs in a browser engine, reads the mat only through `window.MotionPad`, and leaves as a signed `.mpsg` package. Work in short loops and show the person something playable early.

Rules that hold for every step:

- The person decides what the game is and what stays. You propose, build, and report. An unusual idea is built as it is, not turned into a more usual one.
- Tools do the checking. Run the tool, quote its result, do not claim "passes" from memory.
- You can run everything up to a signed package, `export` and `pair` included. When a step needs the person (a phone scan, a key passphrase) Studio opens a page for them and says `waiting-for-person`: relay it and wait (`export-game`). A passphrase never passes through you. Publishing is theirs: Studio never uploads.
- **You cannot run commands on the person's computer** (your shell is another machine, or you have none)? Look for Studio's own tools first (`build`, `check`, `export`, from its MCP server) and use them. None there: `mpstudio skill motionpad-game no-shell.md`, also at https://github.com/genius-gh/MotionPad-Studio/blob/main/skills/motionpad-game/references/no-shell.md, says how the person connects them once, and what to do when that is not possible.
- The game has no network, no accounts, no analytics. Write nothing in the project that sends data anywhere.

## First: are the tools, the skills and the project the same version?

These skills are version 0.4.0. Before anything else, run `mpstudio doctor --skills-version 0.4.0` (in a game project folder, or with the folder as `mpstudio doctor <dir> --skills-version 0.4.0`; over MCP, the `doctor` tool with `skillsVersion: "0.4.0"`). If it says that the tools, the skills or the project are behind, or refuses the option, follow `mpstudio skill motionpad-game updating.md`. An older project is never changed silently: `mpstudio upgrade <dir>` runs without `--apply` first, and the person sees the plan.

## Two ways through

The tool is `mpstudio <name>` (in Windows PowerShell `mpstudio.cmd <name>`). If it is not on the PATH, Studio is not installed: tell the person the install line in the README and wait; do not run it from a folder path. `create` also runs `mpstudio init` on the new folder.

**They already have a game** (a web page, a prototype, a folder not made with Studio)? Do not run `create`. Read `mpstudio skill adapt-game` and follow it; it comes back here at step 7.

- **Short path (default for a first game):** ask at most three questions (step note 1), write a three-line concept in chat, then `create` and build a first playable prototype. Show its screenshot. Write the design note (`mpstudio skill technique-picker design-choices-template.md`) from what you built and what the person said, and carry on from step 5.
- **Full path:** the table below in order, the notes before any code. For a person who asks for a design first, or a large game (several players, several levels).

A small game (one loop, no chapters, a menu at most) has one design note of at most ten lines, `DESIGN-CHOICES.md`; a larger one has `CONCEPT.md` and `DESIGN-CHOICES.md`. Either way it is written before step 8.

## The flow

| # | Step | Tool (CLI `mpstudio <name>`) | Load next |
|---|---|---|---|
| 1 | Concept: who plays, how many, what the feet do, one-sentence loop. | | `mat-game-design` |
| 2 | Choose the techniques that fit it, and note what was picked and what was not. | | `technique-picker` |
| 3 | Pick a stack (below). | | `webgl-game` or `godot-game` |
| 4 | Scaffold the project, and put its Genre in `tags`. | `create`, `tags` | the stack skill |
| 5 | Build loop: change code, `build`, `preview`, look at it, repeat. | `build`, `preview` | the stack skill |
| 6 | Sound: choose, process, measure. | `check` (audio part) | `game-audio` |
| 7 | Playtest with scripted and keyboard input, read the screenshots. | `playtest` | `playtest-and-check` |
| 8 | Run the full check until it says PASS. | `check`, `status` | `playtest-and-check` |
| 9 | Tags, languages and listing texts, then `export`: tell the person where the file is and the two ways on. When the work is finished, `clean` removes build output. | `listing`, `export`, `clean` | `export-game` |

In a one-shot or headless run (such as `claude -p` or `codex exec`), do not leave a preview running: stop it before you finish with `mpstudio preview <dir> --stop` (MCP: the `preview` tool with `action: "stop"`). A preview left running keeps the run from ending. `playtest` and `check` need no preview.

`status` shows where the project stands; run it when you resume work. If the person is new or cannot see the project, offer `mpstudio dashboard` (CLI or the `dashboard` tool): a read-only page in their browser with the results, the mat and tutorials.

## Choosing a stack

The person, or you, picks one for the game at hand; neither starter is the default.

- **WebGL** (`webgl-game`): plain canvas or three.js, in JavaScript. Nothing to install; small output.
- **Godot 4 web export** (`godot-game`): the Godot editor and GDScript, which the person installs with its web export templates; larger output, one thread. It has a known memory problem on phones: before choosing it, follow "Before you build: memory on phones" in `mpstudio skill godot-game`.
- Any other stack works if the package rules hold (relative paths, no network, mat input only through `window.MotionPad`). Studio checks and exports it but gives no template.

## Step notes

1. Concept. Ask at most three questions: how many people at once, whether the mat is the board or a controller for a scene, whether it is played in rounds or goes on as a longer journey (the length is theirs; never cut a story down to a short round). **No idea yet?** Ask for a picture or a moment they have in mind. Then offer three directions that differ in what the feet do, how the mat is shared and the mood, not only in theme, with at least one that is not in `mpstudio skill mat-game-design genres.md`. They pick, mix or refuse. Skip this when the person knows what they want.
2. Techniques. The list is long on purpose; choose a small subset.
3. Genre. `check` and `export` refuse a game without one: one or two ids from `mpstudio tags --group kind`. The other tags come at step 9.
4. Build loop. If the game has menus, `mpstudio skill mat-game-design menus.md` says who operates them (the kits ship a menu module). Keep game rules in a plain module with no DOM or engine calls, so they can be tested with scripted events (`mpstudio skill technique-picker scripted-events.md`). Once it plays, give it a look of its own: `mpstudio skill game-look`. Grey boxes are fine until then. The kits' game can also show itself with nobody on the mat: keep that working as you change it (`mpstudio skill motionpad-game attract.md`).
5. Before saying "done", show the person the screenshot `playtest` saved, describe it, and say what you could not verify.

## When the person says

- "make it harder / easier": change a number in the design note, not the structure; rerun `playtest`.
- "it feels laggy": `mpstudio skill technique-picker techniques/instant-feedback.md` and `mpstudio skill technique-picker techniques/input-to-photon.md`.
- "players keep missing": widen windows and add forgiveness (`step-response-and-forgiveness` in `technique-picker`).
- "add multiplayer": reopen `mat-game-design` (layouts) before touching code.
- "save the best score / progress": `mpstudio skill motionpad-game saving.md`.
- "it is ugly", "make it feel like ...": `mpstudio skill game-look`.
- "I already have a game": `mpstudio skill adapt-game`.
- "show people how it plays", "record it": `mpstudio skill export-game preview-video.md`. The preview has a button that keeps the last 10 seconds of the person's own play. "make a trailer", "cut it", "with a title": `mpstudio skill export-game preview-cut.md`.
- "let it play by itself", "show it without a player": `mpstudio skill motionpad-game attract.md`, for a new game and for one that is already made.
- "export it": follow `export-game`.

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
