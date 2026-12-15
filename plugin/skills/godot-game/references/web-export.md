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

- Use the same logical size as `game.json` `logicalSize`. With `canvas_items` stretch and `expand` aspect the game fills any screen shape; put important things inside the safe area (`mpstudio skill technique-picker techniques/legibility-safe-area.md`).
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
