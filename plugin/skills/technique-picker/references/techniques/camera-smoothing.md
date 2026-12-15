# Camera smoothing

Category: motion-and-camera. Source term: Camera damping. Method from a published game-developer conference talk on camera maths (2016).

**What.** Move the camera toward its target with a frame-rate independent smoothing step, so cell-driven jerks do not whip the view.

**Add when** the camera follows anything. **Not when** the camera is fixed (a mat-board game).

**Starting points.** `pos += (target - pos) * (1 - exp(-k * dt))` with `k` between 3 and 6 per second (about 5 to 10 percent per frame at 60 fps); the slow side suits jerky, cell-driven movement. Never use a fixed per-frame factor: it ties the feel to the frame rate.

```js
// src/camera-smoothing.js
export const damp = (pos, target, k, dtSeconds) => pos + (target - pos) * (1 - Math.exp(-k * dtSeconds))
```

```gdscript
# camera_smoothing.gd
extends Camera2D

@export var target: Node2D
@export var k := 4.0

func _process(delta: float) -> void:
	if target:
		global_position = global_position.lerp(target.global_position, 1.0 - exp(-k * delta))
```

Godot's built-in `position_smoothing_enabled` and `position_smoothing_speed` on `Camera2D` also work; use the formula when you need the same result in tests.

**Pitfalls.** If the camera also looks ahead (`look-ahead`), smooth the offset, not the sum, or the lead lags twice.

**Test.** Step the virtual clock at 30 and 60 frames per second for one second: the positions match.

```js
// test/camera-smoothing.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { damp } from '../src/camera-smoothing.js'

test('frame-rate independent', () => {
  const run = fps => { let p = 0; for (let i = 0; i < fps; i++) p = damp(p, 100, 4, 1 / fps); return p }
  assert.ok(Math.abs(run(30) - run(60)) < 1e-6)
})
```
