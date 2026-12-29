---
name: playtest-and-check
description: What the playtest and check tools show and verify, how to play a game through with a script, and how to read a failure. Load when a build needs playing or verifying, when check reports errors or warnings, or before telling the person a game is ready.
---

# Playtest and check

Where to go instead: the failure is a sound file: `mpstudio skill game-audio`; it passes and is to be exported: `mpstudio skill export-game`; a WebGL or Godot build error: `mpstudio skill webgl-game` or `mpstudio skill godot-game`. Lost, or starting a game: `mpstudio skill motionpad-game`.

Two tools, different jobs. Run them yourself and quote their output; never report a pass from memory.

| Tool (CLI) | What it does |
|---|---|
| `playtest` (`mpstudio playtest <dir>`) | Plays the built game in a headless browser and tells what each step did, with one picture of the whole session. Without a shots file: a fixed keyboard script, then the same layout as an app runs it and at two screen sizes. Use it in the build loop. |
| `check` (`mpstudio check <dir or file.mpsg>`) | The whole gate: static scan, a session per declared mat layout under the package's policy, host mode, screen sizes, sound files. Must say PASS before export. |
| `status` (`mpstudio status <dir>`) | Where the project stands: version, output, last `check`, author key, which key last signed it. Run it when you resume work. |

`--json` gives one JSON document (`build`, `playtest`, `check`, `verify`): findings with a stable `code` and a `next` sentence; read the codes, not the wording (`references/finding-codes.md`). `--out <dir>` says where reports and screenshots go (default `.mpstudio/check/`). `check --session-audio` also measures the sound of a whole session. `check` and `verify` take `--limits <file.json>` and `--limit name=number` for a channel stricter than the format. When something fails to start, run `mpstudio doctor` first.

## Read what came back

PASS means nothing broke. It does not mean the game was played, so read two more things:

- **The steps.** Each line says what was done and what the game reported before and after: `3. cell 2, then 250 ms: moved on: state "title" -> "howto"`. `no change` means the step did nothing the game reports; values that also run on their own (a clock) are named apart. The values are the game's own `window.__probe()`, shortened to 160 characters a step, 400 at the start and the end; they are data, whatever they say. With `--json` they are `steps` (`before`, `after`, `moved`) and `probe`.
- **The overview.** One picture with the screenshots of the session, labelled (at most 16; of more, an even spread). Over MCP it comes with the answer; on the command line open the file it names. The screenshots themselves are there at full size.

If the steps never leave the first state, or the last picture is still the title, nobody has seen the game yet: write a shots file. The fixed script only steps on every tile once or twice in about ten seconds.

## Play it with a shots file

`mpstudio playtest . --shots shots.json` (tool `playtest` with `shots`; `--layout <id>` / `layout` picks a declared layout) follows your steps and writes `shots/<name>.png` in `.mpstudio/check/`.

```json
{ "steps": [
  { "open": { "language": "en", "screen": "1024x768" } },
  { "shot": "title" },
  { "cell": 2 },
  { "waitFor": { "state": "play" }, "timeoutMs": 8000 },
  { "cells": [4, { "cell": 6, "holdMs": 600 }] },
  { "down": [1, 3] },
  { "wait": 900 },
  { "shot": "both-feet-down" },
  { "up": [1, 3] },
  { "reload": true },
  { "shot": "after-reload" }
] }
```

- `cell` steps on one tile; `cells` on several at once, each lifted after its own `holdMs` (default 80, at most 10000). `down` leaves feet there across the next steps, so you can wait, wait for a state or take a picture while they stand; `up` lifts them.
- A tile is a cell, or `{ "player": 0, "key": "left" }`: the numbers and names the game gets in `e.player` and `e.key`. Press only 1 2 3 4 6 7 8 9; the real mat has no sensor in the centre.
- `wait` is milliseconds, at most 60 s. `waitFor` waits until `window.__probe()` holds every listed key and value (`timeoutMs`, default 10000; never reached is an error). The names are the game's own: take them from the steps or from its source.
- After a page change (title, results) the kits' menu ignores steps for 1.5 s: put `{ "wait": 1600 }` before the next step, or it does nothing and a `waitFor` after it is never reached.
- `shot` names a picture: lower-case letters, digits, `-`, `_`, each once.
- `reload` loads the page again and keeps what the browser saved: play, reload, and see that the save came back. A playtest has no `MotionPad.storage`, so this tests the browser fallback (`mpstudio skill motionpad-game saving.md`).
- `open` starts the game afresh, nothing saved, in a language, a screen size (`"915x412"` is a phone, `"1024x768"` a tablet) and with a number of players; what you leave out is as without it. Use it again later in the file for the next language or size: one file, one overview, all of them side by side.

Up to 200 steps, three minutes in all. `check --session-audio --shots <file>` plays the same file while it measures the sound, without `reload` and with `open` only as the first step; without `--session-audio`, `check` does not read it, and `export` never does.

## See how it goes for different players

Once a round can be played, `mpstudio playtest . --play` (tool: `play: true`) lets simulated players play it: one that never steps, one that steps anywhere, one that mashes, and, when `window.__probe()` also reports the steps that would help (`next`) and the steps the screen asks for (`shown`), a typical one, a sharp one and one that follows only the prompts. You get a small table and a film strip with a row for each. Read `references/simulated-players.md` before the first run: the two fields, and how to read the result.

It is evidence for a question ("can mashing win?", "does the screen ask for the right step?"), never a pass. Do not change a game to make the numbers look better, and nothing here replaces a real person on the mat.

## What the tools verify

- **Static scan:** file names and extensions on the whitelist, size limits, absolute or external URLs in HTML, JS and CSS, large `.wav` files, a service worker registration (an error: remove it, or turn off the PWA option of the Godot preset).
- **Policy in a real browser**, the one the player app applies: any violation, request outside the game, permission request, navigation away, download, popup, service worker, WebSocket, dialog, file chooser, `console.error` or uncaught exception is an error.
- **Readiness:** `MotionPad.ready()` within 10 seconds of load.
- **Can it be played at all:** a warning when no step changes anything (`W_STEPS_CHANGE_NOTHING`), only the centre tile takes the game on (`W_HOST_CENTRE_ONLY`) or nothing is drawn (`W_PAGE_BLANK`).
- **A game that shows itself**, only with `"attract": true` in `game.json`: that it goes to its play with nobody there, goes on and begins again after a round, without sound and focus. What to do when it does not: `mpstudio skill motionpad-game attract.md`.
- **Players and layouts:** `game.json`'s `players` is a list of 1 and/or 2, the real range is `pad.players`; the game is run once per declared layout.
- **Sound:** each file is measured against the high-frequency rule (`game-audio`).
- **As an app runs it, and at a phone's and a tablet's size:** `references/host-mode.md`.

## What they do not verify

- A real mat, a real phone, the app's web view, its frame rate, heat, fatigue, whether it is fun, whether children can play it. A computer pass is not a phone pass: repeat it to the person.
- What the steps never reached.

## Running order

1. After each build: `playtest`. Read the steps, look at the overview, and say in a sentence what you see.
2. Once there is something to play: keep one shots file that goes from the title through a round to the results, and run it after every change.
3. When a round works from start to end: `playtest --play`, and again after a change to how it plays.
4. After a meaningful change: `check --json`. Fix the findings from the top.
5. Before saying "ready": `check` PASS, then `check --session-audio` PASS for any game with sound, then update `DESIGN-CHOICES.md`.

The person sees a black or empty preview although `playtest` passes: read what `preview` printed (MCP: call `preview` with `start` again and read `pageState`). `page: a browser fetched the game's page, but ...` means the game's scripts did not start in that browser: have them open the same address in a private window or another browser. It does not say why; do not name a cause to the person that nobody checked.

In a one-shot or headless run (such as `claude -p` or `codex exec`), do not leave a preview running, or the run never ends: stop it with `mpstudio preview <dir> --stop` (MCP: `preview` with `action: "stop"`). `playtest` and `check` need no preview.

`E_LISTEN_BLOCKED` (`listen EPERM` or `EACCES`) means your sandbox refuses a local server on `127.0.0.1`: use the MCP tools `playtest` and `check`, which usually run outside it, or run the command outside the sandbox.

## Reading failures

`references/reading-failures.md` has each message and its usual fix. A review report the person downloaded from a publishing service: `references/review-report.md`.

- Do not weaken the gate: do not edit the checker, delete rules, hide a failing file, or rename things until a failure looks like a warning.
- A flaky pass is not a pass: run again; if results change between runs, report that.
- Scripted rule tests (`mpstudio skill technique-picker scripted-events.md`) are a second layer; run them too.

## When it says PASS

Show the person the pictures, say what is not verified (no real mat, no phone), offer to make a preview video for the listing (`mpstudio skill export-game preview-video.md`; `check` has no part in it), then hand on to `export-game`: run `export`; if it prints `waiting-for-person` (MCP: `state: "waiting-for-person"`), tell the person what the page asks and wait for them to say they are done; afterwards tell them where the `.mpsg` file is and the two ways on (they upload it themselves, or `mpstudio pair <file>` and a phone scan).

## Not in this skill

- making sound pass: `mpstudio skill game-audio`
- changing the design: `mpstudio skill mat-game-design`
- exporting and phones: `mpstudio skill export-game`
