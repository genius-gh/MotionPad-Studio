# Tiered hit windows

Category: step-response-and-forgiveness. Mat technique M1.

**What.** Judge a timed step against a target time with three tiers, perfect, good, and ok, and let the outer tier still count. Never use only one tight window.

**Add when** the game is rhythm or reaction based. **Not when** timing does not matter.

**Starting point (estimates; no measurements on a real mat yet).** Thumb rhythm games use roughly plus or minus 40, 80, and 120 ms. For feet start at about 120, 220, and 350 ms, and widen the outer tier for children. Judge with the event's `t`, never with the time the frame ran.

```js
// src/tiered-hit-windows.js
export const WINDOWS = [
  { name: 'perfect', ms: 120, points: 3 },
  { name: 'good', ms: 220, points: 2 },
  { name: 'ok', ms: 350, points: 1 },
]

export function judge(stepT, targetT, windows = WINDOWS) {
  const off = Math.abs(stepT - targetT)
  for (const w of windows) if (off <= w.ms) return { name: w.name, points: w.points, off }
  return { name: 'miss', points: 0, off }
}
```

```gdscript
# tiered_hit_windows.gd
extends Node

const WINDOWS: Array[Dictionary] = [
	{ "name": "perfect", "ms": 120.0, "points": 3 },
	{ "name": "good", "ms": 220.0, "points": 2 },
	{ "name": "ok", "ms": 350.0, "points": 1 },
]

func judge(step_t: float, target_t: float) -> Dictionary:
	var off := absf(step_t - target_t)
	for w in WINDOWS:
		if off <= float(w["ms"]):
			return { "name": w["name"], "points": w["points"], "off": off }
	return { "name": "miss", "points": 0, "off": off }
```

**Pitfalls.** A miss window equal to the next target's window makes neighbours steal each other's steps: assign each step to the nearest unmatched target. Do not apply coyote grace here.

**Test.** One step just inside and just outside each tier boundary.

```js
// test/tiered-hit-windows.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { judge } from '../src/tiered-hit-windows.js'

test('boundaries', () => {
  assert.equal(judge(1000, 1000).name, 'perfect')
  assert.equal(judge(1120, 1000).name, 'perfect')
  assert.equal(judge(1121, 1000).name, 'good')
  assert.equal(judge(1350, 1000).name, 'ok')
  assert.equal(judge(1351, 1000).name, 'miss')
})
```
