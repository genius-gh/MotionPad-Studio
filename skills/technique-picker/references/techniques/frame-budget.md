# Frame budget and percentile frame times

Category: performance-on-phones. Source terms: Frame budget, Frame pacing, Percentile frame times, Profiling.

**What.** Choose 30 or 60 frames per second for the target phone and TV, and stay under the budget: 33.3 ms per frame at 30, 16.7 ms at 60. Judge by the slowest 1 percent of frames, not the average: one long frame can swallow a step visually.

**Add when** the game runs on a phone and draws more than a few things a frame, or is mirrored to a TV; measured on the real phone, not the laptop. **Not as** a guess: report only what you measure.

**Starting points.** Fail a scripted run of a minute with every player stepping if more than 1 percent of frames exceed the budget. Measure after the game has warmed up (`avoid-hitches`). A phone mirrored to a TV for ten minutes heats and slows: also run a long test.

```js
// src/frame-budget.js
export function createFrameStats(budgetMs = 16.7) {
  const times = []
  let last = null
  return {
    frame(nowMs) {
      if (last !== null) times.push(nowMs - last)
      last = nowMs
    },
    report() {
      const sorted = [...times].sort((a, b) => a - b)
      const pick = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
      const over = times.filter(t => t > budgetMs).length
      return { frames: times.length, p50: pick(0.5), p99: pick(0.99), overBudget: times.length ? over / times.length : 0 }
    },
  }
}
```

```gdscript
# frame_budget.gd
extends Node

var _times: PackedFloat32Array = PackedFloat32Array()

func _process(delta: float) -> void:
	_times.append(delta * 1000.0)

func p99() -> float:
	if _times.is_empty():
		return 0.0
	var sorted := _times.duplicate()
	sorted.sort()
	return sorted[mini(sorted.size() - 1, int(0.99 * sorted.size()))]
```

Expose the numbers through `window.__probe()` (a field such as `p99`) so `playtest` and a phone session can read them.

**Pitfalls.** A headless computer run says nothing about a phone. Use the numbers to compare before and after a change on the same device.

**Test.** Feed synthetic frame times (many 16 ms, a few 40 ms): the report finds the slow ones.

```js
// test/frame-budget.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createFrameStats } from '../src/frame-budget.js'

test('percentiles', () => {
  const s = createFrameStats(16.7)
  let t = 0
  for (let i = 0; i < 200; i++) { t += i % 50 === 49 ? 40 : 16; s.frame(t) }
  const r = s.report()
  assert.ok(r.p99 >= 40)
  assert.ok(r.overBudget > 0.01)
})
```
