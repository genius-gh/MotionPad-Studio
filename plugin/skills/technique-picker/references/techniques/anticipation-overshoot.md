# Anticipation and overshoot

Category: impact-and-juice. Source term: Animation principles.

**What.** A short wind-up before a movement and a small overshoot after it. Cheap, and it makes steps, enemies, and hazards readable.

**Add when** characters, enemies, or hazards move. For enemies and hazards it is also the cleanest telegraph. **Not on** the player's own immediate result: the effect starts on the event's frame while the game state changes at once (`instant-feedback`).

**Starting points.** Player acts: 60 to 120 ms wind-up that never delays the result. Enemy or hazard: long enough to read from across the room (see `telegraphing`).

```js
// src/anticipation-overshoot.js
// 0..1 progress -> 0..1 position that dips back first, then overshoots and settles.
export function backOut(p, overshoot = 1.70158) {
  const q = p - 1
  return 1 + (overshoot + 1) * q * q * q + overshoot * q * q
}
export function windUp(p, depth = 0.15) {
  return -depth * Math.sin(Math.min(1, Math.max(0, p)) * Math.PI)
}
```

```gdscript
# anticipation_overshoot.gd
extends Node2D

func hop(target: Node2D, rise: float) -> void:
	var tw := create_tween()
	tw.tween_property(target, "position:y", target.position.y + 6.0, 0.08)
	tw.tween_property(target, "position:y", target.position.y - rise, 0.18).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
```

**Pitfalls.** A wind-up on the player's own action adds visible latency. Overshoot of a UI element must not cover its neighbours.

**Test.** The rules state changes on the event frame, whatever the animation does (assert in `instant-feedback`'s test); `backOut(1)` equals 1 and exceeds 1 somewhere before the end.

```js
// test/anticipation-overshoot.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { backOut, windUp } from '../src/anticipation-overshoot.js'

test('curve', () => {
  assert.equal(backOut(1), 1)
  assert.ok(Math.max(...[0.5, 0.6, 0.7, 0.8].map(p => backOut(p))) > 1)
  assert.ok(windUp(0.5) < 0)
})
```
