# Saving progress

A game may keep a little between runs: it makes the second visit better and costs the player nothing. There is no cloud save. A save lives on one device only, and the host may clear it (the player can, and so can the app). Treat it as a nicety, never as something the game needs to work: a long game keeps the player's place, and still lets them in by its chapter list when the save is gone (`mpstudio skill technique-picker techniques/welcome-back.md`).

## What to keep

- Keep: the best score, settings (sound on or off, chosen difficulty), unlocked levels, the place in a story (chapter, part, items, choices), the last name or colour a player picked. Small, plain data: a few hundred bytes is typical.
- Do not keep: anything the game cannot start without, large data (replays, screenshots, whole level maps), anything about the player beyond what the game shows, and anything to be sent somewhere (a game has no network).

## Where to keep it

1. `MotionPad.storage`, when `MotionPad.storage && MotionPad.storage.available`. The host keeps it for this game only, shows its size to the player and can clear it. The API arrives with runtime 1.3.0; an older host has no `MotionPad.storage`, so always test for it.
2. Otherwise browser storage: `localStorage` in a web game, `user://` in Godot (the web export keeps it in the browser). It is per game and per device, and the host may clear it.
3. If that throws too, memory for this run. The game still plays.

`MotionPad.storage` is asynchronous. Every call returns a Promise:

| Call | Result |
|---|---|
| `get(key)` | the stored value, or `undefined` when the key is not there (a stored `null` reads back as `null`) |
| `set(key, value)` | resolves when saved |
| `remove(key)` | resolves |
| `keys()` | an array of the keys |
| `clear()` | resolves; removes every key of this game |

Values are anything `JSON.stringify` can write. Keys match `^[A-Za-z0-9_.-]{1,64}$`. Limits: 64 KiB per value, 1 MiB and 256 keys per game. A rejection is an `Error` whose `name` says why: `Unavailable` (no host storage, use the fallback), `InvalidKey`, `InvalidValue`, `QuotaExceeded`, `Failed`. Keep all progress in one small record under one key ("progress"), so a save is the old one or the new one and never half of each. Settings may have a key of their own, so that starting over does not reset them.

## In the preview

`mpstudio preview` (and the MCP `preview` tool) gives a project `MotionPad.storage` the way a host does, limits included: `available` is `true`, a write past 1 MiB or 256 keys rejects `QuotaExceeded`, and the data is there again after a reload or a new preview. So the host path, not the browser fallback, is what you test in the preview.

- It is kept on this computer only, outside the project: `<game id>.saves.json` in Studio's state folder (`MPSTUDIO_STATE_DIR`, or the `state` folder beside the key folder). Nothing is sent anywhere.
- Start from an empty save with `mpstudio clean <projectDir> --saves`; it removes only that file and works while a preview runs (the next read sees no data).
- `check` and `playtest` give no `MotionPad.storage` (`available` is `false`), so they run the browser fallback; the preview never does. Test the fallback there and in rule tests. A bare folder previewed without `game.json` has no `MotionPad.storage` either.

## Habits that always apply

- Put a `version` number in the saved record. Reading is defensive: a missing record, text that does not parse, a field of the wrong type, an older version, all give the defaults (or a migration of the old fields). A newer version keeps what this version understands. Clamp numbers to a sensible range.
- Never block the game on a save. Start with the defaults, load in the background, and update the menu when the record arrives. Do not wait for a write to finish before the next screen. A failed save is not an error for the player: use the fallback or drop it quietly.
- Save at natural moments, such as the end of a round or a part of the story, or when a setting changes, and only when something changed. Not every frame, not on every step.
- Test the reading code with damaged input (rule tests, `mpstudio skill technique-picker scripted-events.md`).
- A game that shows itself with nobody on the mat (`attract.md`) neither reads nor writes a save. The code below needs nothing for it; IndexedDB, cookies and Godot's `user://` do.
- Do not put personal data in a save. Names and anything like them do not belong there.

## JavaScript (web games)

```js
const KEY = 'progress'
const VERSION = 1
const DEFAULTS = { version: VERSION, best: 0 }

function parse(raw) {
  let data = raw
  if (typeof raw === 'string') {
    try { data = JSON.parse(raw) } catch { return { ...DEFAULTS } }
  }
  if (!data || typeof data !== 'object' || !Number.isFinite(data.best)) return { ...DEFAULTS }
  return { version: VERSION, best: Math.min(Math.max(Math.trunc(data.best), 0), 1e9) }
}

const host = () => (window.MotionPad?.storage?.available ? window.MotionPad.storage : null)
let memory = null // last resort

async function load() {
  try {
    if (host()) return parse(await host().get(KEY))
    return parse(localStorage.getItem(KEY))
  } catch {
    return parse(memory)
  }
}

async function save(record) {
  memory = JSON.stringify(record)
  try {
    if (host()) await host().set(KEY, memory)
    else localStorage.setItem(KEY, memory)
  } catch {
    // QuotaExceeded, Unavailable, a full or blocked localStorage: the game goes on without a save.
  }
}

// Start with the defaults and swap the record in when it arrives; never await it before the first frame.
let progress = { ...DEFAULTS }
load().then((found) => { progress = found; showBest(progress.best) })

function roundFinished(score) {
  if (score > progress.best) {
    progress = { version: VERSION, best: score }
    save(progress) // not awaited
  }
}
```

The record is written as a JSON string, so the same text works in the host and in `localStorage`.

## Godot (GDScript)

The kit already has this: `project/scripts/save_record.gd` (the record, with no nodes, tested by `project/test/save_test.gd`) and the `Save` autoload `project/scripts/save.gd`, which `board.gd` calls at the end of a round and reads for the menu. Replace the fields in `SaveRecord`, keep the shape. The core of `save.gd`:

```gdscript
func _host_storage() -> Variant:
	if not OS.has_feature("web"):
		return null
	var mp: Variant = JavaScriptBridge.get_interface("MotionPad")
	if mp == null or mp.storage == null or not mp.storage.available:
		return null
	return mp.storage

# JavaScriptBridge frees a callback as soon as GDScript stops referencing it: keep both.
func _promise(promise: Variant, ok: Callable, failed: Callable) -> void:
	var on_ok := JavaScriptBridge.create_callback(ok)
	var on_fail := JavaScriptBridge.create_callback(failed)
	_callbacks.append(on_ok)
	_callbacks.append(on_fail)
	promise.then(on_ok, on_fail)
```

Loading calls `store.get("progress")` and parses what arrives with `SaveRecord.parse`; when the host has no storage, or the call fails, it reads `user://save.cfg` with `ConfigFile` instead (`SaveRecord.read_file`). Saving does the mirror image and falls back to `SaveRecord.write_file`. The game starts on the defaults and the menu redraws when `Save.changed` fires. Calling the host through `JavaScriptBridge.get_interface` is fine; `JavaScriptBridge.eval()` is not allowed in a game package.

## What to tell the person

Say what the game keeps and where, in one line ("keeps the best score; on a compatible app that supports it the host stores it, otherwise the browser does"). Say that saves are per device, can be cleared, and that you tested the damaged-save paths but not an app's clearing.
