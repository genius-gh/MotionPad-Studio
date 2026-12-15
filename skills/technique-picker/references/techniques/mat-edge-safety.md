# Mat edge, reach, and travel cost

Category: many-players-on-one-mat. Mat technique M11. Source term: Fitts's law.

**What.** Far cells cost time and balance. Two things follow: do not put key cells where players must step off the mat or onto each other, and treat the distance between required cells as difficulty.

**Add when** you design sequences of required cells, or shared and crowded layouts. **Not when** only one cell is ever used at a time.

**Starting points (estimates).** Travel time between two cells: about 350 ms for a neighbour, plus about 200 ms per extra cell of distance (a corner to the opposite corner is two cells). Leave at least that much between consecutive targets for one player, and more for children. The centre is everyone's reach in shared layouts; avoid making it the busiest cell.

```js
// src/mat-edge-safety.js
export const cellXY = c => ({ x: (c - 1) % 3, y: Math.floor((c - 1) / 3) })
export function travelMs(a, b) {
  const p = cellXY(a)
  const q = cellXY(b)
  const d = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y))
  return d === 0 ? 0 : 350 + 200 * (d - 1)
}
// Finds consecutive targets (one player's sequence) that leave too little time.
export function tooFast(sequence) {
  const bad = []
  for (let i = 1; i < sequence.length; i++) {
    const gap = sequence[i].t - sequence[i - 1].t
    if (gap < travelMs(sequence[i - 1].cell, sequence[i].cell)) bad.push(i)
  }
  return bad
}
```

```gdscript
# mat_edge_safety.gd
extends Node

func travel_ms(a: int, b: int) -> float:
	var dx := absi((a - 1) % 3 - (b - 1) % 3)
	var dy := absi(int((a - 1) / 3) - int((b - 1) / 3))
	var d := maxi(dx, dy)
	return 0.0 if d == 0 else 350.0 + 200.0 * float(d - 1)
```

**Pitfalls.** The rule is a starting point, not a measurement. A generated level should be run through `tooFast` in a test, not trusted. Corner-to-corner back and forth at speed is also tiring (`fatigue-pacing`).

**Test.** Run every generated or authored sequence through `tooFast`; expect an empty list.

```js
// test/mat-edge-safety.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { travelMs, tooFast } from '../src/mat-edge-safety.js'

test('travel', () => {
  assert.equal(travelMs(1, 2), 350)
  assert.equal(travelMs(1, 9), 550)
  assert.deepEqual(tooFast([{ cell: 1, t: 0 }, { cell: 9, t: 400 }, { cell: 8, t: 1200 }]), [1])
})
```
