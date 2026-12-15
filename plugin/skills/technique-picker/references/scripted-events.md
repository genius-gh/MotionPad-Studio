# Testing with scripted events

Every technique file ends with "Test". They all use the same idea: the game rules are a plain module with three functions, and a test feeds it timed fake steps with a virtual clock. No browser, no engine window, no waiting.

## The rules contract

- `feed(event)`: one mat event, shaped like the real ones: `{ type: "down" | "up", cell, t, strength, player, key, seq }`. `t` is milliseconds on one clock.
- `tick(t)`: advance the game to time `t` in fixed steps. Rules never read a wall clock; they use the `t` they are given.
- `state()`: plain data to assert on.

Keep rendering, sound, and the DOM or scene tree outside this module. The live game wires `MotionPad.on("down", e => rules.feed(e))` and calls `tick` from its frame loop.

## JavaScript helper

```js
// test/helpers.js
export const down = (cell, t, extra = {}) => ({ type: 'down', cell, t, strength: 1, player: 0, key: String(cell), ...extra })
export const up = (cell, t, extra = {}) => ({ type: 'up', cell, t, player: 0, key: String(cell), ...extra })

export function play(rules, events, { step = 16, until } = {}) {
  const sorted = [...events].sort((a, b) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0))
  let now = 0
  let delivered = 0
  for (const e of sorted) {
    while (now + step <= e.t) { now += step; rules.tick(now) }
    rules.feed(e)
    delivered++
  }
  const end = until ?? (sorted.length ? sorted[sorted.length - 1].t : 0) + 1000
  while (now + step <= end) { now += step; rules.tick(now) }
  return { state: rules.state(), delivered }
}
```

```js
// example: test/rules.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRules } from '../src/rules.js'
import { down, up, play } from './helpers.js'

test('a step scores once', () => {
  const rules = createRules({ seed: 1 })
  const { state, delivered } = play(rules, [down(4, 100), up(4, 220)])
  assert.equal(delivered, 2)           // guard: the script really arrived
  assert.equal(state.score, 1)
})
```

Run with `node --test test/`. Add the command to the project's `package.json` as `test` so the person can run it too. Always assert `delivered`: a test that sends nothing passes by accident.

## GDScript helper (Godot)

Godot rules live in a script with the same three functions, driven from a headless test script:

```gdscript
# test/run.gd, run with: godot --headless --path project --script res://test/run.gd
extends SceneTree

func ev(kind: String, cell: int, t: float) -> Dictionary:
	return { "type": kind, "cell": cell, "t": t, "strength": 1.0, "player": 0, "key": str(cell) }

func _init() -> void:
	var rules := Node.new()
	rules.set_script(load("res://scripts/rules.gd"))
	var now := 0.0
	var script_events: Array[Dictionary] = [ev("down", 4, 100.0), ev("up", 4, 220.0)]
	for e in script_events:
		while now + 16.0 <= e["t"]:
			now += 16.0
			rules.tick(now)
		rules.feed(e)
	while now + 16.0 <= 1220.0:
		now += 16.0
		rules.tick(now)
	var state: Dictionary = rules.get_state()
	rules.free()
	if state["score"] != 1:
		push_error("score was %s" % state["score"])
		quit(1)
		return
	print("ok")
	quit(0)
```

`rules.gd` is a plain `extends Node` script (`feed(e: Dictionary)`, `tick(t: float)`, `get_state() -> Dictionary`). A failing run must exit non-zero.

## What to script

- The exact case in the technique's Test line, then the boundaries on each side of every parameter (just inside and just outside a window).
- Two events with the same `t`; a `down` with no `up`; two `down` in a row on one cell.
- A full round with a fixed seed, run twice, with the final state compared (`determinism-replay`).

## End to end

The `playtest` tool plays the built game in a headless browser with a fixed keyboard script and saves screenshots; it proves the game boots, reacts, and stays inside the package rules. Rule tests prove the numbers. You need both.
