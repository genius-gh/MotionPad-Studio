# Easing

Category: impact-and-juice. Source term: Easing curves.

**What.** Use one ease-out curve as the default for every move of UI, camera, and highlights. Linear moves look cheap.

**Add when** things glide from place to place (panels, the camera, a character between cells), as a single helper. **Not as** long eases on cell selection, which feel laggy.

**Starting point.** 0.2 to 0.3 s for UI; shorter for responses to a step.

```js
// src/easing.js
export const easeOutCubic = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)
export const lerp = (a, b, t) => a + (b - a) * t
export const tween = (a, b, elapsedMs, durationMs) => lerp(a, b, easeOutCubic(elapsedMs / durationMs))
```

```gdscript
# easing.gd
extends Node

func slide(target: Control, to: Vector2) -> void:
	var tw := create_tween()
	tw.set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	tw.tween_property(target, "position", to, 0.25)
```

**Pitfalls.** A tween per frame without killing the previous one leaks and fights. Keep one helper, not a curve per file.

**Test.** `easeOutCubic(0)` is 0, `easeOutCubic(1)` is 1, and the curve is above the diagonal at 0.5.

```js
// test/easing.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { easeOutCubic, tween } from '../src/easing.js'

test('ease out', () => {
  assert.equal(easeOutCubic(0), 0)
  assert.equal(easeOutCubic(1), 1)
  assert.ok(easeOutCubic(0.5) > 0.5)
  assert.equal(tween(10, 20, 250, 250), 20)
})
```
