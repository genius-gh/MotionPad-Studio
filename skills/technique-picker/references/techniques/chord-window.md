# Chord window

Category: step-response-and-forgiveness. Mat technique M3.

**What.** A two-foot step, or two players, can land within a few tens of milliseconds of each other. Decide on purpose whether that is one combined action (a chord) or two independent steps.

**Add when** a game rewards stepping two cells together (a charged jump, a confirm) or when two players must act together. **Not when** every cell is independent.

**Starting point.** A chord window of 80 to 120 ms between the first and second `down`, whether or not the first foot has lifted by then. Wait for the second cell only if the first has no meaning alone; otherwise act on the first at once and upgrade when the second arrives. For two tiles per player use one adjacent `pairs4` pair (1 and 2, 3 and 6, 9 and 8, 7 and 4), keyed by `e.player` and the position names, never two cells that are not next to each other (`mat-game-design`).

```js
// src/chord-window.js
export function createChord({ windowMs = 100, wanted = [1, 2] } = {}) {
  const downs = new Map()   // cell -> t of its last down; kept after up, so a quick lift still counts
  return {
    feed(e) {
      if (e.type === 'down') {
        downs.set(e.cell, e.t)
        const all = wanted.every(c => downs.has(c))
        const t = all ? Math.max(...wanted.map(c => downs.get(c))) : 0
        const first = all ? Math.min(...wanted.map(c => downs.get(c))) : 0
        if (!(all && t - first <= windowMs)) return null
        downs.clear()
        return { chord: wanted.slice(), t }
      }
      return null
    },
  }
}
```

```gdscript
# chord_window.gd
extends Node

const WINDOW_MS := 100.0
@export var wanted: Array[int] = [1, 2]
var _downs: Dictionary = {}

func feed(e: Dictionary) -> bool:
	var cell: int = e["cell"]
	if e["type"] == "up":
		return false
	_downs[cell] = float(e["t"])
	for c in wanted:
		if not _downs.has(c):
			return false
	var lo := INF
	var hi := -INF
	for c in wanted:
		lo = minf(lo, float(_downs[c]))
		hi = maxf(hi, float(_downs[c]))
	if hi - lo > WINDOW_MS:
		return false
	_downs.clear()
	return true
```

**Pitfalls.** Two players pressing at once may not be a chord; key the chord to one player's cells (`e.player`). The last `down` of each cell is kept after its `up`, so only the time between the two downs decides; a chord clears them, so the next chord needs two new downs.

**Test.** Down 1 at 0, up 1 at 20, down 2 at 60: chord. Down 1 at 1000, down 2 at 1300: no chord.

```js
// test/chord-window.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createChord } from '../src/chord-window.js'
import { down, up } from './helpers.js'

test('chord', () => {
  const c = createChord({ windowMs: 100, wanted: [1, 2] })
  assert.equal(c.feed(down(1, 0)), null)
  c.feed(up(1, 20))
  assert.ok(c.feed(down(2, 60)))
  c.feed(up(2, 80))
  c.feed(down(1, 1000))
  assert.equal(c.feed(down(2, 1300)), null)
})
```
