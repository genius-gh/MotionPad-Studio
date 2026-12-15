# Sound variation

Category: audio. Source term: Randomised variation.

**What.** Repeated sounds (steps, hits) pick one of three to five recorded variants and jitter volume a little, so they do not sound mechanical.

**Add when** a sound plays often. **Not as** large pitch shifts. The game must not contain high-frequency sound (see `game-audio`), and speeding a sample up moves everything in it upward.

**Starting points.** Volume jitter of a few percent; pitch jitter within about plus or minus 3 percent. Never shift upward by more than that. Process the source files first (`game-audio`), then check the result with `check`.

```js
// src/sound-variation.js
export function createVariation(count = 4, rand = Math.random) {
  let last = -1
  return () => {
    let i = Math.floor(rand() * count)
    if (i === last) i = (i + 1) % count
    last = i
    return { variant: i, volume: 0.92 + rand() * 0.08, rate: 0.97 + rand() * 0.06 }
  }
}
```

```gdscript
# sound_variation.gd
extends AudioStreamPlayer

@export var variants: Array[AudioStream] = []
var _last := -1

func play_varied() -> void:
	if variants.is_empty():
		return
	var i := randi() % variants.size()
	if i == _last and variants.size() > 1:
		i = (i + 1) % variants.size()
	_last = i
	stream = variants[i]
	pitch_scale = randf_range(0.97, 1.03)
	volume_db = randf_range(-1.5, 0.0)
	play()
```

**Pitfalls.** Playing the same variant twice in a row defeats the point. In Godot `AudioStreamPlayer` on the web can only play prepared assets: do not synthesize sound at run time (`godot-game`).

**Test.** No variant repeats back to back; the rate stays within 0.97 to 1.03.

```js
// test/sound-variation.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createVariation } from '../src/sound-variation.js'

test('no repeats, small pitch', () => {
  const next = createVariation(4)
  let last = -1
  for (let i = 0; i < 200; i++) {
    const v = next()
    assert.notEqual(v.variant, last)
    assert.ok(v.rate >= 0.97 && v.rate <= 1.03)
    last = v.variant
  }
})
```
