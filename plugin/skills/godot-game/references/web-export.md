# Web export settings

## Project settings (`project.godot`)

```ini
; project/project.godot (excerpt)
[application]
config/name="Mat Game"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.7", "GL Compatibility")
boot_splash/show_image=false

[autoload]
MP="*res://scripts/motionpad.gd"

[display]
window/size/viewport_width=1920
window/size/viewport_height=1080
window/stretch/mode="canvas_items"
window/stretch/aspect="expand"

[rendering]
renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
environment/defaults/default_clear_color=Color(0.06, 0.07, 0.09, 1)
```

- Use the same logical size as `game.json` `logicalSize`. With `canvas_items` stretch and `expand` aspect the game fills any screen shape, and a screen that is wider or taller than the logical size shows more of the scene to the right of it or below it: put the picture in the middle yourself, from `get_viewport_rect().size`, never from 1920 and 1080 (the kit's `board.gd` moves its node, `_centre()`). Put important things inside the safe area (`mpstudio skill technique-picker techniques/legibility-safe-area.md`).
- Set the clear colour, or the screen shows the engine's grey.
- Leave the audio playback settings at their defaults.

## Export preset (`project/export_presets.cfg`)

Create the Web preset in the editor once, or write it by hand. The settings that matter:

```ini
[preset.0]
name="Web"
platform="Web"
runnable=true
export_filter="all_resources"
export_path="../dist/index.html"
script_export_mode=2

[preset.0.options]
variant/extensions_support=false
variant/thread_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=true
html/export_icon=false
html/canvas_resize_policy=2
html/focus_canvas_on_start=true
progressive_web_app/enabled=false
```

- `thread_support=false`: single-threaded.
- `extensions_support=false`: no GDExtension.
- `for_mobile=true`: needs `rendering/textures/vram_compression/import_etc2_astc=true` in `project.godot`, or Godot refuses the export with a configuration error. Textures imported as *VRAM Compressed* then also ship in the phone formats (ETC2/ASTC), so a phone does not decode them to full RGBA in memory. The package gets bigger. Set the import mode of large images to *VRAM Compressed* (Import dock); keep *Lossless* for UI and small icons.
- Many small sprites: pack them into a few atlases (`AtlasTexture`, 2 px padding) so they draw in fewer batches. A community report measured a mid-range Android web build going from 31 to 60 fps after compressed textures and atlases (forum.godotengine.org, "Godot 4 web export stutters on mobile"; one project, not a benchmark).
- What costs frame time on a phone is often the number of draw calls and per-frame work in scripts, not pixels: one material shared by many sprites, no per-frame shader parameter changes, no shapes rebuilt every frame (`draw_circle` and polygons in `_draw` called each frame). Measure on a mid-range phone, not in the editor.
- `progressive_web_app/enabled=false`: no service worker (the package rules refuse one).
- `exclude_filter`: use it for editor-only folders (tests, source art) so they stay out of the `.pck`.

## What the export produces

`index.html` (replaced by your page), `index.js` (the engine loader), `index.wasm`, `index.pck` (your game's data), and two audio worklet scripts, `index.audio.worklet.js` and `index.audio.position.worklet.js`. All of them stay in `dist/`. The export script in `boot-shell.md` deletes everything else and keeps these.

## Package consequences

- `.wasm` and `.pck` are on the extension whitelist; the policy allows `'wasm-unsafe-eval'`, which the engine needs.
- Worklet scripts load from the same origin as the page.
- Saves under `user://` go to browser storage for this game only, and the host may clear it. Keep nothing essential there; prefer `MotionPad.storage` when the host has it (`mpstudio skill motionpad-game saving.md`, which the kit's `Save` autoload follows).
- `OS.shell_open`, HTTP requests (`HTTPRequest`, `HTTPClient`), WebSockets, and multiplayer peers fail the policy: the game has no network.
- Fonts: import `.ttf` or `.otf` into the project; they are baked into the `.pck`. For East Asian text, subset a font or the `.pck` grows by megabytes.

## Memory on phones

Read this when the person wants to make a game with Godot, before you build, and tell them what it says.

**What happens.** The WebGL layer in Godot's web export comes from emscripten. It numbers every GL object from one counter that never goes back and pads its tables up to the newest number (emscripten issue #21921, https://github.com/emscripten-core/emscripten/issues/21921). Godot's 2D renderer makes and drops GL buffers and vertex arrays for the polygons it redraws, so a game that redraws many polygons every frame keeps growing on a phone while it plays. Studio found this with Godot 4.7.2: with the `lava-hop` example the page grew about 10 MB a minute on an Android phone and about 30 MB a minute on an iPhone. The longer such a game is played, the more it may stutter, and the phone's system may close it.

**Check upstream first.** This file does not know the current state. Look it up, and go by what you find:

1. Open the issue: is it closed, by which change, and which emscripten release has the fix?
2. Does the Godot release the person would use have it? Read its release notes and look for the emscripten version it builds the web export with (one place to look is `EM_VERSION` in the Godot repository's web build workflow on that release's branch), or for a fix Godot carries itself. Once Godot is installed, `mpstudio build` tells you one more thing: a build with no GL id warning (below) means the exported runtime still has the old numbering code, so that release is not fixed. A warning does not prove the reverse: another Godot version or GDExtension support also causes it.
3. Tell the person what you found, with the links. If you cannot check, say so and treat it as not fixed.

**What to recommend.**

- Fixed in a Godot release the person can use: Godot may be recommended. Studio is tested with 4.7.x (see "Version"), and with a fixed runtime Studio's build may warn that the GL id code is not there; the phone test below still applies.
- Not fixed, or in no Godot release: recommend the web route instead (`mpstudio skill webgl-game`, plain canvas or three.js), which does not use emscripten's WebGL layer.

**If the person still wants Godot.** That is their choice. Tell them plainly that on a phone the game's memory may keep rising the longer it is played, and that it may then stutter or be closed by the system. The three steps below are workarounds, not a fix; nothing here promises they make it level for their game.

1. **Build with Studio.** For a project with `build.type "godot"` (the kit's `game.json`), the build changes two places in the engine's runtime, `dist/index.js`: a sound's buffer is shared instead of copied each time it starts, and GL objects are numbered per kind with a deleted object's number used again (`glGetProgramiv` then checks a program against its own table). A project with no `build` field gets neither. Each change is made only when the code it looks for is there exactly once; otherwise that part is left as it is and the build warns, with a warning that ends in "(check memory on a phone)". That happens with another Godot version, or with `variant/extensions_support=true` (GDExtension support puts some of that code in twice). `mpstudio build` and `preview` print the warning as `warning: ...`, and the MCP `build` tool returns it as `W_BUILD`; `check`, `playtest` and `export` build too but do not show it, so run `build` after changing the Godot version or the preset. When you see the warning, that change is not in the game: measure on a phone before sharing it. With the change, `lava-hop` stayed level on both phones in Studio's measurement (on the iPhone with a test build of the same change). That is one game, not a promise for another.
2. **Redraw fewer polygons each frame.** The growth comes from the objects the renderer makes for each redraw, so redrawing less should slow it; it does not stop it. From the Godot 4.7 documentation:
   - What `_draw()` draws is kept, and `_draw()` runs again only after `queue_redraw()`; canvas items need not be redrawn every frame. Do not call `queue_redraw()` from `_process` on a node that draws many polygons. Call it when what the node shows has changed.
   - Put what does not change (the board, the background) in its own node, so redrawing the moving parts does not redraw it.
   - A polygon with many points that is redrawn often: the `draw_polygon()` reference suggests triangulating it once with `Geometry2D.triangulate_polygon()` and drawing a mesh with `draw_mesh()`, or many copies of one with `draw_multimesh()`, instead.
   - For frame time: the fewer different materials, the faster the rendering. Share one material across many items, and put small images in an atlas.
3. **Play it long on a phone.** Put the game on a phone the way players get it (`mpstudio pair`, or the exported package in a compatible app) and play it for 10 minutes or more. Watch the memory of the process the page runs in. A rise in the first minute or two that then stays level is fine; a climb that goes on minute after minute is this problem. That process is not the app's own: on an iPhone it is the web content process, which Xcode's Instruments (Activity Monitor template, all processes) shows with the phone connected to a Mac; on Android it is the web view's renderer process, which `adb shell dumpsys meminfo` and `adb shell ps` list. `mpstudio perf-report` reads a compatible app's report, but no app can read that process (docs/perf-report.md), so a report without `W_PERF_MEMORY_RISING` does not rule this out. Test the slowest phone you target, and an iPhone if players may use one: the growth was larger there.

## Fewer sound messages

A second thing that can grow on an iPhone, and only while sound plays: the engine's two sound worklets send the page a message for every audio block, about 375 a second from the mixer and as many from each sound that is playing, the music included. WebKit keeps a small record of every message until a full collection, which may be many minutes away. In the iPhone simulator these records grew by about 2.3 MB a minute with the `pedal-pals` example, and stayed level once it sent fewer. That is one game in a simulator: measure yours (step 3 above) with and without.

```json
"build": { "type": "godot", "fewerSoundMessages": true }
```

`mpstudio build` then changes the two worklets in `dist/`: each sound tells its position ten times a second, and the mixer reports every fourth block. It is off by default, because it has a price:

- **`get_playback_position()` moves only ten times a second**, in steps of a tenth of a second, so it can be a tenth of a second behind. A game that follows its music, a rhythm game above all, would judge steps and draw notes that much too late, by another amount each time. Leave it off there. Search the project for `get_playback_position` before you turn it on.
- A game that only starts and stops its sounds loses nothing: what is heard is the same.

When the engine's worklets are not the ones Studio knows (another Godot version), they stay as they are and `mpstudio build` says so with a warning. Files of the same names in your `static` folder still replace them, as `pedal-pals` does with its own. Play the exported game once and listen after you turn it on.

## Version

Studio is tested with Godot 4.7.x. A different minor version may work but its exported `index.js` and the `GODOT_CONFIG` shape can change. If `godot --version` differs, tell the person, run the export, and trust `check` rather than assuming.

## Headless commands

```
godot --headless --path project --import
godot --headless --path project --export-release Web ../dist/index.html
godot --headless --path project --script res://test/run.gd
godot --headless --path project --check-only --script res://scripts/rules.gd
```

`--check-only` with `--script` parses a script and prints errors without running the game.
