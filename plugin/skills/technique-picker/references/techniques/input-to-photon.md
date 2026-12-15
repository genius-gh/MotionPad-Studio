# Input-to-photon check

Category: correctness-and-testing. Source term: Input-to-photon latency.

**What.** Measure the time from a cell event to the first frame that shows its effect, on one clock and as one number.

**Add when** the game feels laggy, or before any claim about responsiveness. **Not as** a guess: report only what you measure.

**Starting point.** A budget of two frames is a reasonable goal for the game's part (an estimate). The mat and the phone add their own delay, which you cannot see from the game.

```js
// src/input-to-photon.js
export function createLatencyProbe() {
  const pending = new Map()   // seq -> event time
  const samples = []
  return {
    onEvent(e) { pending.set(e.seq, e.t) },
    // Call from the frame loop right after drawing a frame that reflects event seq.
    onShown(seq, nowMs) {
      const t = pending.get(seq)
      if (t === undefined) return
      pending.delete(seq)
      samples.push(nowMs - t)
    },
    report() {
      const s = [...samples].sort((a, b) => a - b)
      return { count: s.length, median: s[Math.floor(s.length / 2)] ?? 0, max: s[s.length - 1] ?? 0 }
    },
  }
}
```

In the browser both `e.t` and `MotionPad.now()` are on the same clock (`MotionPad.now()` is the one to compare against). In Godot, use `MotionPad.now()` through the bridge (`godot-game`) on both sides.

```gdscript
# input_to_photon.gd
extends Node

var _pending: Dictionary = {}
var samples: Array[float] = []

func on_event(seq: int, t: float) -> void:
	_pending[seq] = t

func on_shown(seq: int, now_ms: float) -> void:
	if _pending.has(seq):
		samples.append(now_ms - float(_pending[seq]))
		_pending.erase(seq)
```

**Pitfalls.** On a computer with the keyboard the number is the game's own delay only. For the full path, use a phone session or screen recording on the device.

**Test.** A scripted event with a known display time yields exactly that difference.

```js
// test/input-to-photon.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createLatencyProbe } from '../src/input-to-photon.js'

test('one sample', () => {
  const p = createLatencyProbe()
  p.onEvent({ seq: 1, t: 100 })
  p.onShown(1, 133)
  assert.deepEqual(p.report(), { count: 1, median: 33, max: 33 })
})
```
