# GDScript style for mat games

## Typed by default

Annotate variables, parameters, and returns. Typed code turns many runtime errors into load errors that a headless run catches.

- `var n: int = d["n"]`: a value taken from a `Dictionary` or `Variant` goes into a typed local before use. `var x := d["a"]` is a parse error.
- Typed arrays and dictionaries: `Array[Dictionary]`, `Array[int]`.
- `$Node` and `%Unique` lookups at member level need `@onready`.
- Use `@export` for tunable numbers so they can be changed in the editor and noted in `DESIGN-CHOICES.md`.
- Check a script without running the game: `godot --headless --path project --check-only --script res://scripts/rules.gd`. Warnings can be raised to errors in Project Settings under Debug, GDScript.

## Separate rules from nodes

- `rules.gd` extends `Node` (or `RefCounted`), keeps state in plain data, and exposes `feed(e: Dictionary)`, `tick(t: float)`, `get_state() -> Dictionary`. It never touches the scene tree, `JavaScriptBridge`, or `Time`.
- Scene scripts translate: `MP.stepped` into `feed`, `_process` into `tick(MP.now_ms())`, `get_state()` into drawing.
- A headless test script drives `rules.gd` with scripted events (`mpstudio skill technique-picker scripted-events.md`) and exits non-zero on failure.

```gdscript
# scripts/board_driver.gd
extends Node2D

var _rules: Node
var _shown: Dictionary = {}

func _ready() -> void:
	_rules = Node.new()
	_rules.set_script(load("res://scripts/rules.gd"))
	add_child(_rules)
	MP.stepped.connect(func(player: int, key: String, cell: int, t: float, strength: float) -> void:
		_rules.feed({ "type": "down", "player": player, "key": key, "cell": cell, "t": t, "strength": strength }))
	MP.released.connect(func(player: int, key: String, cell: int, t: float) -> void:
		_rules.feed({ "type": "up", "player": player, "key": key, "cell": cell, "t": t }))

func _process(_delta: float) -> void:
	_rules.tick(MP.now_ms())
	var state: Dictionary = _rules.get_state()
	if state != _shown:  # drawing costs far more than comparing (gotchas.md, "Drawing")
		_shown = state.duplicate(true)
		queue_redraw()
```

## Signals and awaits

- Connect once; disconnect or free nodes when a scene is replaced. A signal connected in `_process` fires many times.
- `await get_tree().create_timer(seconds).timeout` stops counting while the tree is paused unless you pass `process_always = true` as the second argument.
- Lambdas capture variables by value: a counter incremented inside a lambda does not change the outer variable. Use a member variable or an `Array` holder.

## Scenes and flow

- One main scene with child scenes for title, play, and result, switched by showing and hiding or by `change_scene_to_file`. Keep autoloads small: the MotionPad autoload, a settings node (`accessibility-switches`), and nothing else.
- Preload shaders and materials during the loading phase (`avoid-hitches`).
- For pausing: `get_tree().paused = true`; nodes that must run during a pause set `process_mode = Node.PROCESS_MODE_ALWAYS`.

## Time

- Use `MP.now_ms()` for event comparisons, and the delta of `_process` for animation.
- Do not use `OS.delay_msec`, threads, or `Thread`: the export is single-threaded.
- `Engine.time_scale` slows everything including every player's answer; use local freezes instead (`mpstudio skill technique-picker techniques/hitstop.md`).

## Forbidden in a package

`JavaScriptBridge.eval`, HTTP and WebSocket nodes, `OS.shell_open`, `DisplayServer.clipboard_*`, `FileDialog`, loading from `res://` paths outside the project, and runtime-generated audio (`audio-in-godot.md`).
