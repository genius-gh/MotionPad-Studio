# Foot alternation (gait)

Category: step-response-and-forgiveness. Mat technique M6.

**What.** Reward or require alternating steps for a walking or running feel. Detect it only from the order of cells, never claim to know which foot was used: the mat reports cells, not feet.

**Add when** the scene walks or runs and the rhythm of stepping should drive the speed. **Not when** one held cell is simpler, or when the group includes people who cannot alternate.

**Starting point.** Two successive `down` events on different cells, 150 to 900 ms apart, count as one stride. A stride faster than 150 ms is chatter or a jump; slower than 900 ms resets the gait.

```js
// src/foot-alternation.js
export function createGait({ minMs = 150, maxMs = 900 } = {}) {
  let last = null
  let strides = 0
  return {
    feed(e) {
      if (e.type !== 'down') return
      if (last && e.cell !== last.cell) {
        const gap = e.t - last.t
        if (gap >= minMs && gap <= maxMs) strides++
        else if (gap > maxMs) strides = 0
      }
      last = { cell: e.cell, t: e.t }
    },
    strides() { return strides },
  }
}
```

```gdscript
# foot_alternation.gd
extends Node

const MIN_MS := 150.0
const MAX_MS := 900.0
var strides := 0
var _last_cell := -1
var _last_t := 0.0

func feed(e: Dictionary) -> void:
	if e["type"] != "down":
		return
	if _last_cell >= 0 and int(e["cell"]) != _last_cell:
		var gap := float(e["t"]) - _last_t
		if gap >= MIN_MS and gap <= MAX_MS:
			strides += 1
		elif gap > MAX_MS:
			strides = 0
	_last_cell = int(e["cell"])
	_last_t = float(e["t"])
```

**Pitfalls.** Repeating the same cell is not a stride; decide whether that stalls or just does not count. Tie speed to strides with a smooth ramp (`acceleration-friction`), or each step lurches.

**Test.** Cells 1, 2, 1 (the two tiles of one `pairs4` pair) at 400 ms spacing: two strides. A 2 s gap resets.

```js
// test/foot-alternation.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGait } from '../src/foot-alternation.js'
import { down } from './helpers.js'

test('strides', () => {
  const g = createGait()
  for (const e of [down(1, 0), down(2, 400), down(1, 800)]) g.feed(e)
  assert.equal(g.strides(), 2)
  g.feed(down(2, 3000))
  assert.equal(g.strides(), 0)
})
```
