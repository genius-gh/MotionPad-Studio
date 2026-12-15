# Squash and stretch

Category: impact-and-juice. Source term: Squash and stretch.

**What.** A short scale pulse on the stepped cell, the avatar, or the thing that was hit. It is instant feedback you can see from a distance.

**Add when** always on the cell or avatar that responded. **Not as** a big deformation on text or on the whole screen.

**Starting points.** 10 to 30 percent deformation; recover in about 0.1 to 0.15 s. Cap the total when pulses stack.

```js
// src/squash-stretch.js
export function pulseScale(ageMs, amount = 0.2, decayPerSecond = 18) {
  if (ageMs < 0) return 1
  return 1 + amount * Math.exp(-decayPerSecond * ageMs / 1000)
}
export const stacked = (...scales) => Math.min(1.3, scales.reduce((s, x) => s + (x - 1), 1))
```

```gdscript
# squash_stretch.gd
extends Node2D

func pulse(target: Node2D, amount: float = 0.2) -> void:
	var tw := create_tween()
	tw.tween_property(target, "scale", Vector2(1.0 + amount, 1.0 - amount), 0.05)
	tw.tween_property(target, "scale", Vector2.ONE, 0.12).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
```

**Pitfalls.** Overlapping tweens on one node fight each other: kill the old tween (`tw.kill()`) before starting a new one, or the node ends up at the wrong scale. Stacked pulses must be capped.

**Test.** `pulseScale(0)` is 1.2; after 300 ms it is within 1 percent of 1; stacking never exceeds the cap.

```js
// test/squash-stretch.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { pulseScale, stacked } from '../src/squash-stretch.js'

test('pulse', () => {
  assert.ok(Math.abs(pulseScale(0) - 1.2) < 1e-9)
  assert.ok(Math.abs(pulseScale(300) - 1) < 0.01)
  assert.equal(stacked(1.2, 1.2, 1.2), 1.3)
})
```
