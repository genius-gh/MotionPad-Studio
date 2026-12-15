# Hold versus tap

Category: step-response-and-forgiveness. Mat technique M4.

**What.** Tell a short step from a held stand by how long the cell stays down. Use it for charge, block, and variable jump height.

**Add when** one cell needs two meanings, or an action grows while the foot stays. **Not when** a single meaning is enough: the more modes, the harder to teach.

**Starting points.** Tap: released within 300 ms. Hold: still down at 450 ms. Between the two, treat as a tap. Show progress while the foot is down (a ring or a fill) so the player sees the threshold. Variable jump height: use two or three levels, not a continuous curve.

```js
// src/hold-vs-tap.js
export function createHold({ tapMs = 300, holdMs = 450 } = {}) {
  const downAt = new Map()
  const started = new Set()
  return {
    down(cell, t) { downAt.set(cell, t); started.delete(cell) },
    // Call every tick; returns cells whose hold has just begun.
    tick(t) {
      const out = []
      for (const [cell, since] of downAt) {
        if (!started.has(cell) && t - since >= holdMs) { started.add(cell); out.push(cell) }
      }
      return out
    },
    up(cell, t) {
      const since = downAt.get(cell)
      downAt.delete(cell)
      const wasHold = started.delete(cell)
      if (since === undefined) return null
      const ms = t - since
      return { kind: wasHold || ms >= holdMs ? 'hold' : 'tap', ms }
    },
  }
}
```

```gdscript
# hold_vs_tap.gd
extends Node

const HOLD_MS := 450.0
var _down_at: Dictionary = {}

func on_down(cell: int, t: float) -> void:
	_down_at[cell] = t

func holding(cell: int, t: float) -> bool:
	return _down_at.has(cell) and t - float(_down_at[cell]) >= HOLD_MS

func on_up(cell: int, t: float) -> String:
	if not _down_at.has(cell):
		return ""
	var ms := t - float(_down_at[cell])
	_down_at.erase(cell)
	return "hold" if ms >= HOLD_MS else "tap"
```

**Pitfalls.** After a `pause` the runtime releases held cells first, so a hold ends with an `up`; do not count the pause as a long hold. Standing on a cell between actions is normal, so keep hold-only effects away from cells people rest on.

**Test.** Down at 0, up at 200: tap. Down at 0, up at 700: hold. The hold starts exactly at 450.

```js
// test/hold-vs-tap.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHold } from '../src/hold-vs-tap.js'

test('tap and hold', () => {
  const h = createHold()
  h.down(4, 0)
  assert.equal(h.up(4, 200).kind, 'tap')
  h.down(4, 1000)
  assert.deepEqual(h.tick(1440), [])
  assert.deepEqual(h.tick(1450), [4])
  assert.equal(h.up(4, 1700).kind, 'hold')
})
```
