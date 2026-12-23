# Godot gotchas

Each item says whether it was proved here or only reported. Verify a "reported" one before you build on it.

## Sound that passes per file and fails the session

`check --session-audio` measures what the running game plays. The per-file measurement reads the source file, not what the engine and the browser do with it, so a file can pass it and still fail the session.

- **A rate other than 48 kHz (proved).** lava-hop's sounds written at half the working rate, all imported as PCM, failed the session measurement; the same sounds at 48 kHz passed, nothing else changed. A buffer of another rate is resampled while it plays, which puts content above the ceiling. Who resamples (the engine or the browser) was not isolated. Write every file at 48 kHz; other rates were not tried one by one, treat them all the same.
- **Lossy WAV import (partly proved).** Godot imports a new WAV with `compress/mode=2`, the lossy QOA codec (checked: after import `AudioStreamWAV.format` was `FORMAT_QOA` (3) and its data differed from the source PCM). In an isolated capture of the running game, one sound imported this way raised the content above the ceiling by roughly an order of magnitude in power compared with the same sound as PCM, and the codec noise followed the signal across the whole spectrum. On the session measurement itself it was not enough to fail lava-hop (five runs passed, with less margin than the PCM version), but a sibling game failed with lossy imports (not reproduced here) and passed with PCM. Set `compress/mode=0` in every `.wav.import`; the kit does this for new files in `project.godot` (`[importer_defaults]`, checked: a new WAV imported as PCM). To see what was imported, print `AudioStreamWAV.format` (`FORMAT_16_BITS` is 1).

Not tried: Ogg and MP3 imports. Measure the session before you rely on them.

The kit's `tools/measure_audio.mjs` refuses both per file; `mpstudio check . --session-audio` is still the real test, because `check` cannot read sound inside the `.pck`. Do not fix a failing session by turning levels down: find which sound causes it (silence one sound at a time in a copy and measure again).

## Drawing

Learned while making the example games run well on phones.

- **Draw less often.** A frame on a phone mostly waits for drawing commands. Call `queue_redraw()` when what a node shows has changed, not in every `_process`. Put what stands still in its own node, and paint small pictures into one texture at the start, then draw rectangles from it with one shared material. In `pedal-pals` that took a frame of the race from about 33,500 WebGL calls to about 310 (headless desktop Chrome).
- **A language change while paused.** The app can change its language while the game is paused, and a paused game draws nothing new on its own: write the labels and call `queue_redraw()` in the handler itself. Clear short words that float up or fade, since the pause holds them there in the old language.
- **Keep every font loaded for the session.** What is on screen keeps the characters of the old font until it is drawn again; a freed font shows boxes.

## Running a Godot script headless

- Write the output to a file and run Godot under a watchdog. Reported, not reproduced here: a script with a parse error can hang a headless run with no output, and a pipe or a tool that waits for the output then waits forever. Checked: a parse error did not change the exit code (it was 0, with the error printed), so read the output for `SCRIPT ERROR`.

```sh
out="$(mktemp)"
godot --headless --path project --script res://dev/probe.gd >"$out" 2>&1 &
pid=$!
( sleep 90; kill "$pid" 2>/dev/null ) &
dog=$!
wait "$pid"
kill "$dog" 2>/dev/null
cat "$out"
```

- The script must call `quit()` itself.
- macOS has no `timeout` command and its `sed -i` needs an argument (`sed -i '' ...`; GNU `sed -i ...` is different). Use the watchdog above instead of `timeout`, and edit files with a script (`node`, `python3`) instead of `sed -i`.

## GDScript

- **Do not name a method or variable `_set`** (or `_get`, `_get_property_list`, ...). They are `Object` virtuals that the engine calls on property access; a method of your own with that name collides with them. Reported from the sample games, not re-tested here.
- **There is no Catmull-Rom helper on `Vector2`.** Use `p1.cubic_interpolate(p2, p0, p3, t)`: it interpolates from `p1` to `p2` with `p0` and `p3` as the neighbours (checked: it exists in 4.7; repeat the end point at both ends of a path).
- **Drop consecutive duplicate points before you build a polygon** for `Polygon2D`, `draw_colored_polygon` or `Geometry2D.triangulate_polygon`. Checked: a square with one corner repeated is triangulated with a degenerate triangle; engines are not required to accept it, and a degenerate polygon is a common cause of "triangulation failed" errors.
