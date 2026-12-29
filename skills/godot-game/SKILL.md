---
name: godot-game
description: Build a floor-mat game with Godot 4 exported to the web, inside Studio's package rules (GDScript only, single-threaded export, custom page, no generated audio). Load when making or changing a Godot game, wiring window.MotionPad from GDScript, or fixing a web export failure.
---

# Building with Godot 4 (web export)

Where to go instead: no concept or layout yet: `mpstudio skill mat-game-design`; `check` or `playtest` fails: `mpstudio skill playtest-and-check`; a sound is refused: `mpstudio skill game-audio`; plain canvas or three.js instead: `mpstudio skill webgl-game`. Lost, or starting a game: `mpstudio skill motionpad-game`.

Use `mat-game-design` and `technique-picker` first. This skill covers what is different about Godot inside a package: the export settings, the page that starts the engine, and the bridge to `window.MotionPad`.

## Before you build: memory on phones

When the person wants to make a game with Godot, do this first. Godot's web export has a known problem on phones: its WebGL layer never reuses GL object numbers (emscripten issue #21921), so a game that redraws polygons every frame keeps growing in memory while it plays.

1. Look up the upstream state yourself: is the issue fixed, and does a Godot release the person can use have the fix? Go by what you find; if you cannot check, treat it as not fixed.
2. Fixed: go on with Godot. Not fixed: recommend the web route (`mpstudio skill webgl-game`).
3. If the person still wants Godot, tell them plainly: on a phone the game's memory may keep rising the longer it is played, and it may stutter or be closed by the system. Then use the workarounds: build with Studio (it changes the engine's GL numbering, and warns when it cannot), redraw fewer polygons each frame, and play it for 10 minutes or more on a phone while watching its memory.

How to check, the build's warnings and the Godot practices: `references/web-export.md`, "Memory on phones". For a game that is already made with Godot, tell the person this once, then use the workarounds.

## What the person must have

- Godot 4.7.x (the tested line) and its web export templates, installed by the person. If `godot --version` fails or the templates are missing, say so and offer the WebGL route (`webgl-game`). Do not download or install them yourself.
- GDScript only. C# projects cannot export to the web in Godot 4.

## Fixed choices

- Renderer: Compatibility (`gl_compatibility`); the web export has only WebGL 2.
- Single-threaded web export (`variant/thread_support=false`): no cross-origin isolation headers are needed, and none are available.
- Custom page: the default exported page has an inline script, which the package's policy blocks. Use a page with external scripts (`references/boot-shell.md`).
- Input: only through the autoload that wraps `window.MotionPad` (`references/motionpad-autoload.md`). The game never reads the keyboard on the web; the runtime already turns the keys into cell events in preview.
- No `JavaScriptBridge.eval()`: it is a real `eval` and fails the policy.
- Sound: prepared files only, 48 kHz, imported as PCM; see `references/audio-in-godot.md`, `references/gotchas.md` and `game-audio`.

Text: declare the languages the game's text is in as `languages` in `game.json` (BCP 47 tags, for example `["en"]` or `["zh-Hant", "en"]`). One language is fine; English is recommended so more players can read it, and `check` only warns. The web build has no system fonts: every character the game shows must be in a font it bundles (the default font has Latin only). Following the app's language: `references/motionpad-autoload.md`, "Language".

## Layout

```
game.json              package settings (id, title, version, entry, pad, assets, dist, logicalSize, tags, languages) and build.type "godot"
project/               the Godot project: project.godot, main.tscn, scripts/, test/, export_presets.cfg
shell/index.html       the page that loads the engine
shell/boot.js          starts the engine, loading bar, __probe
public/                copied into dist/ as it is (licence texts, cover)
dist/                  output (never edit)
```

Start from the kit: `mpstudio create <dir> --kit godot`. It makes this layout with the `MP` autoload, a board scene, rules with a headless test, the export preset, the page and the boot script, and `mpstudio check` passes on it as soon as `game.json` has a Genre tag (`mpstudio tags --group kind`). Change the game, keep the wiring. The `build` entry in `game.json` is what exports: `prepare` and `tests` list `res://` scripts run before the export (a failure stops the build), `static` is copied into `dist/`, `engineLicenses` writes the engine's licence text, and `fewerSoundMessages` (off unless you set it to `true`) is a remedy for memory on an iPhone that a rhythm game cannot afford (`references/web-export.md`, "Fewer sound messages"). `mpstudio build` needs Godot 4.7.x and its web export templates; it says so when they are missing. The `references/` files explain what the kit contains and why; read them when you change the wiring, not to copy files by hand. Only if no kit can be used, make the layout by hand, set `game.json` `dist` to `dist` with no `build` field, and `build` reports that `dist` is used as it is.

## Loop

1. Edit scripts and scenes in `project/`.
2. Run the rule tests headless: `godot --headless --path project --script res://test/run.gd` (`mpstudio skill technique-picker scripted-events.md`); `build` runs them too.
3. `mpstudio build .` runs the tests in `build.tests`, exports and assembles `dist/`. The first export takes a while because of the engine's size.
4. `preview`, look at it, `playtest`, `check` (they build first).

In a one-shot or headless run (such as `claude -p` or `codex exec`), do not leave a preview running: stop it before you finish with `mpstudio preview <dir> --stop` (MCP: the `preview` tool with `action: "stop"`). A preview left running keeps the run from ending. `playtest` and `check` need no preview.

## Wiring summary

- Autoload `MP` (name it as you like, keep one): signals `stepped(player, key, cell, t, strength)`, `released(...)`, `host_paused`, `host_resumed`, `captain_changed(player)`; helpers `now_ms()`, `is_held(cell)`, `player_count()`, `ready_to_play()`, `exit_game()`, `publish(values)`; off the web `-- --layout=pairs4|cross2` and `-- --players=N` set the keyboard grouping and the seat count.
- Call `MP.ready_to_play()` once the first screen has been drawn, and `MP.publish({ "state": ..., "score": ... })` every time they change; `window.__probe()` reads them for `check`.
- The kit's game shows itself with nobody on the mat while `MP.attract()` is true, and publishes `next`, the steps that would help, as JSON text: keep both when you replace the game (`mpstudio skill motionpad-game attract.md`). For a Godot game its use is the preview video that `export` records: the package is nearly always too large to be shown live on a web site.
- Use `t` from events for judging steps. It is on the `MotionPad.now()` clock: use `MP.now_ms()` for "now", not `Time.get_ticks_msec()`.
- Choose control hints by `str(_mp.source)` on the `MotionPad` interface (`keyboard` in the preview, `mat` or `demo` inside an app): tiles always, keys (Q W E / A S D / Z X C) only for `keyboard`, never arrow keys; leave out fullscreen toggles (`DisplayServer.window_set_mode`) on the web (`mat-game-design`, "Control hints by input source"). `check` cannot read labels inside the `.pck`: read them yourself for cell numbers and keyboard words.
- A cell nobody owns has `player` -1 and `key` "". `int(null)` is an error in GDScript, so the autoload tests for null before converting.
- Keep references to callbacks created by `JavaScriptBridge.create_callback`, or they are freed and stop firing. A callback receives one `Array` argument.
- Pause: while the host is paused no events arrive. Set `get_tree().paused = true` on `host_paused`, and on `host_resumed` unpause after a short grace. Nodes that must keep running use `process_mode = PROCESS_MODE_ALWAYS` (the autoload does).

## Size and speed

- The engine alone is tens of megabytes before compression. The loading screen and a download progress bar are not optional.
- Redraw only what changed (`references/gotchas.md`, "Drawing"). Cap the device pixel ratio in `boot.js` and keep effects light (`technique-picker`, performance category). Test on a phone: single-threaded web builds are slower than native.
- Keep the first scene light; load larger scenes and audio while a title screen is up.

## Style

Typed GDScript, warnings treated seriously, rules separated from nodes: `references/gdscript-style.md`.

## Files

- `references/web-export.md`: preset, project settings, what the export produces, memory on phones.
- `references/boot-shell.md`: the page, boot script, and export script.
- `references/motionpad-autoload.md`: the autoload, a small board scene, the language.
- `references/gdscript-style.md`: typing, tests, scene flow, pause.
- `mpstudio skill motionpad-game saving.md`: what to save, `MotionPad.storage` and the `user://` fallback; the kit's `Save` autoload follows it.
- `references/audio-in-godot.md`: what is allowed for sound.
- `references/gotchas.md`: sound that passes per file and fails the session, drawing on phones, headless scripts, GDScript traps, macOS shell differences.

## Not in this skill

- game design and layouts: `mpstudio skill mat-game-design`
- which techniques to add: `mpstudio skill technique-picker`
- reading `check` findings: `mpstudio skill playtest-and-check`
- making sound files: `mpstudio skill game-audio`
- exporting: `mpstudio skill export-game`
