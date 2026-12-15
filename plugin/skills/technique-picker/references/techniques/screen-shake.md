# Screen shake (trauma)

Category: impact-and-juice. Source term: Screen shake / trauma. Method from a published game-developer conference talk on camera maths (2016).

**What.** Keep a trauma value from 0 to 1, add to it on impacts, let it decay, and offset the camera by trauma squared times noise.

**Add when** one or two big moments deserve it. **Not when** the screen is the mat board (cells must stay readable) or children sit close. On a TV, small shakes look large.

**Starting points.** Add 0.2 to 0.5 per big hit; decay about 1 per second; offset equals trauma squared times the maximum. Use half the pixel amount you would use for a phone-sized screen. Always ship an off switch (`accessibility-switches`). Never shake the HUD.

```js
// src/screen-shake.js
export function createShake({ maxPx = 12, decayPerSecond = 1 } = {}) {
  let trauma = 0
  return {
    add(amount) { trauma = Math.min(1, trauma + amount) },
    tick(dtMs) { trauma = Math.max(0, trauma - decayPerSecond * dtMs / 1000) },
    // Cheap smooth noise from two sines; swap for a real noise function if wanted.
    offset(tMs) {
      const a = trauma * trauma * maxPx
      return { x: a * Math.sin(tMs * 0.043), y: a * Math.sin(tMs * 0.057 + 1.3) }
    },
    trauma() { return trauma },
  }
}
```

```gdscript
# screen_shake.gd
extends Camera2D

@export var max_px := 12.0
@export var decay_per_second := 1.0
var trauma := 0.0
var _noise := FastNoiseLite.new()

func add_trauma(amount: float) -> void:
	trauma = minf(1.0, trauma + amount)

func _process(delta: float) -> void:
	trauma = maxf(0.0, trauma - decay_per_second * delta)
	var a := trauma * trauma * max_px
	var t := Time.get_ticks_msec() * 0.1
	offset = Vector2(a * _noise.get_noise_1d(t), a * _noise.get_noise_1d(t + 1000.0))
```

**Pitfalls.** If the offset is not reset to zero at rest, the picture drifts. Shake moves cell highlights; keep highlights in a layer that does not shake.

**Test.** After 1.2 s with no hits the trauma is 0 and the offset is 0.

```js
// test/screen-shake.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createShake } from '../src/screen-shake.js'

test('settles', () => {
  const s = createShake()
  s.add(0.5)
  for (let i = 0; i < 75; i++) s.tick(16)
  assert.equal(s.trauma(), 0)
  const o = s.offset(5000)
  assert.equal(Math.abs(o.x) + Math.abs(o.y), 0)
})
```
