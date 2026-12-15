# Input buffer

Category: step-response-and-forgiveness. Source terms: Jump buffering, Input buffering.

**What.** Remember the latest step for a short time and act on it when the action becomes legal. One slot, newest wins.

**Add when** actions have recovery, cooldown, or a wind-up the player cannot interrupt, so a step that lands a moment early is not swallowed. **Not when** every step is always legal.

**Starting points.** Thumb games: 3 to 10 frames (about 80 to 150 ms). Feet: 250 to 400 ms.

```js
// src/input-buffer.js
export function createBuffer(windowMs = 300) {
  let slot = null
  return {
    push(e) { slot = { cell: e.cell, player: e.player ?? null, t: e.t } },
    // Returns the buffered step if it is still fresh, and empties the slot either way.
    take(t) {
      const s = slot
      slot = null
      return s && t - s.t <= windowMs ? s : null
    },
    clear() { slot = null },
  }
}
```

```gdscript
# input_buffer.gd
extends Node

const WINDOW_MS := 300.0
var _slot: Dictionary = {}

func push(e: Dictionary) -> void:
	_slot = { "cell": e["cell"], "t": e["t"] }

func take(t: float) -> Dictionary:
	var s := _slot
	_slot = {}
	if s.is_empty() or t - float(s["t"]) > WINDOW_MS:
		return {}
	return s

func clear() -> void:
	_slot = {}
```

**Pitfalls.** Clear it on pause, menu, and state reset. Do not buffer so long that a step from long ago surprises the player. One slot per player.

**Test.** Step 100 ms before recovery ends: acts. Step 600 ms before: does not.

```js
// test/input-buffer.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createBuffer } from '../src/input-buffer.js'
import { down } from './helpers.js'

test('buffer window', () => {
  const b = createBuffer(300)
  b.push(down(4, 900))
  assert.equal(b.take(1000)?.cell, 4)
  b.push(down(4, 400))
  assert.equal(b.take(1000), null)
})
```
