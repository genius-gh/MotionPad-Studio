# Rest on home

Category: step-response-and-forgiveness (and pacing). Mat technique M5, rewritten for a mat whose centre has no sensor.

**What.** Cell 5 sends no events. Standing on it, or standing off the mat, looks the same to the game: no cell is held. Use that. Treat "no sensing cell held for a moment" as a rest, and design rests around it.

**Add when** rounds are long, or the game wants players to reset their position between actions, or a rest beat should be rewarded. **Not as** a penalty: a person who walks away for a drink also looks like a rest.

**Starting point.** A rest is no sensing cell held for 800 ms. Reward it gently (a small bonus, a breath animation, a bar refilling), and draw "home" on screen as a calm spot in the middle of the board.

```js
// src/rest-on-home.js
export function createRest({ restMs = 800 } = {}) {
  const held = new Set()
  let freeSince = null                 // from the first tick on
  let resting = false
  return {
    feed(e) {
      if (e.cell === 5) return           // the real mat never sends this
      if (e.type === 'down') { held.add(e.cell); resting = false }
      else { held.delete(e.cell); if (held.size === 0) freeSince = e.t }
    },
    // Returns true once, when a rest has just begun.
    tick(t) {
      freeSince ??= t
      if (held.size === 0 && !resting && t - freeSince >= restMs) { resting = true; return true }
      return false
    },
  }
}
```

```gdscript
# rest_on_home.gd
extends Node

const REST_MS := 800.0
var _held: Dictionary = {}
var _free_since := -1.0 # from the first tick on
var _resting := false

func feed(e: Dictionary) -> void:
	var cell: int = e["cell"]
	if cell == 5:
		return
	if e["type"] == "down":
		_held[cell] = true
		_resting = false
	else:
		_held.erase(cell)
		if _held.is_empty():
			_free_since = float(e["t"])

func tick(t: float) -> bool:
	if _free_since < 0.0:
		_free_since = t
	if _held.is_empty() and not _resting and t - _free_since >= REST_MS:
		_resting = true
		return true
	return false
```

**Pitfalls.** The keyboard can send cell 5 in preview, the mat never does: the code above ignores it so both behave the same. Never put a target on cell 5. After a `pause`, wait a moment before judging rests.

**Test.** Up at 100 with nothing else held: rest begins at 900, not before.

```js
// test/rest-on-home.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRest } from '../src/rest-on-home.js'
import { down, up } from './helpers.js'

test('rest begins after the pause', () => {
  const r = createRest({ restMs: 800 })
  r.feed(down(4, 0)); r.feed(up(4, 100))
  assert.equal(r.tick(899), false)
  assert.equal(r.tick(900), true)
  assert.equal(r.tick(1200), false)
  r.feed(down(6, 1300))
  assert.equal(r.tick(1400), false)
})
```
