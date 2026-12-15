# Event ordering and idempotency

Category: step-response-and-forgiveness. Source terms: Race conditions, Idempotency.

**What.** Treat the stream of mat events defensively: handle same-time events in a stable order, ignore a repeated `down` on a held cell, ignore an `up` for a cell that is not held, and release a cell that never got its `up`.

**Add when** always, as a thin guard in front of the rules. The runtime already filters repeated downs on a held cell and releases held cells before a `pause`; the guard protects your own state and your tests.

**Starting point.** Stuck-cell release after 1.5 to 3 seconds without an `up` in games that expect short steps; leave it off for games where standing is the point (`hold-vs-tap`).

```js
// src/event-ordering.js
export function createGuard({ stuckMs = 2000 } = {}) {
  const held = new Map()   // cell -> t of down
  return {
    // Returns the events the rules should see, in order.
    feed(events) {
      const sorted = [...events].sort((a, b) => a.t - b.t || (a.seq ?? 0) - (b.seq ?? 0))
      const out = []
      for (const e of sorted) {
        if (e.type === 'down') {
          if (held.has(e.cell)) continue
          held.set(e.cell, e.t)
          out.push(e)
        } else if (held.has(e.cell)) {
          held.delete(e.cell)
          out.push(e)
        }
      }
      return out
    },
    // Synthetic ups for cells held too long.
    tick(t) {
      const out = []
      for (const [cell, since] of held) {
        if (t - since > stuckMs) { held.delete(cell); out.push({ type: 'up', cell, t, synthetic: true }) }
      }
      return out
    },
    isHeld(cell) { return held.has(cell) },
  }
}
```

```gdscript
# event_ordering.gd
extends Node

const STUCK_MS := 2000.0
var _held: Dictionary = {}

func accept(e: Dictionary) -> bool:
	var cell: int = e["cell"]
	if e["type"] == "down":
		if _held.has(cell):
			return false
		_held[cell] = float(e["t"])
		return true
	if not _held.has(cell):
		return false
	_held.erase(cell)
	return true

func stuck_cells(t: float) -> Array[int]:
	var out: Array[int] = []
	for cell in _held.keys():
		if t - float(_held[cell]) > STUCK_MS:
			out.append(cell)
	for cell in out:
		_held.erase(cell)
	return out
```

**Pitfalls.** Sorting only helps events delivered together; the runtime already delivers in order. Never apply a stuck-cell timeout to a cell the rules treat as "standing here on purpose".

**Test.** Duplicate downs, an up without a down, and two cells at the same `t`.

```js
// test/event-ordering.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGuard } from '../src/event-ordering.js'
import { down, up } from './helpers.js'

test('guard', () => {
  const g = createGuard({ stuckMs: 2000 })
  const out = g.feed([down(4, 0), down(4, 10), up(6, 20), down(6, 30), down(1, 30)])
  assert.deepEqual(out.map(e => `${e.type}${e.cell}`), ['down4', 'down6', 'down1'])
  assert.equal(g.tick(1000).length, 0)
  assert.deepEqual(g.tick(2500).map(e => e.cell).sort(), [1, 4, 6])
})
```
