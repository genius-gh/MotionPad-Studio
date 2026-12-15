# Flicker and image stability

Category: readability-from-distance. Source terms: Temporal stability / flicker, Image stability.

**What.** No flashing faster than three times per second, no strobing full-screen changes, no shimmer or crawling pixels on motion. A TV makes all of it obvious, and flashing can harm some viewers.

**Add when** always check; mandatory for question 10 games. **Not as** an excuse for a lifeless screen: pulses slower than three per second are fine.

**Starting points.** At most three bright/dark alternations per second anywhere on screen; no full-screen white flash. For pixel art, snap sprite positions to whole pixels at the logical size.

```js
// src/flicker-stability.js
// samples: average luminance (0..1) per frame; fps: frames per second of the samples.
export function flashesPerSecond(samples, fps, jump = 0.1) {
  let flashes = 0
  let dir = 0
  for (let i = 1; i < samples.length; i++) {
    const d = samples[i] - samples[i - 1]
    if (Math.abs(d) < jump) continue
    const s = Math.sign(d)
    if (s !== dir) { flashes++; dir = s }
  }
  return (flashes / 2) / (samples.length / fps)
}
export const snap = v => Math.round(v)
```

```gdscript
# flicker_stability.gd
extends Node2D

func _process(_delta: float) -> void:
	# Pixel-art sprites move on a whole-pixel grid.
	for child in get_children():
		if child is Node2D:
			child.position = child.position.round()
```

**Pitfalls.** A bright "hit flash" repeated by a fast combo is a strobe. Particles over a bright background flicker at distance.

**Test.** Record luminance per frame in a scripted run (screenshots every few frames from `playtest`, or an offscreen average in the game) and assert `flashesPerSecond` stays at or below 3.

```js
// test/flicker-stability.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { flashesPerSecond } from '../src/flicker-stability.js'

test('count', () => {
  const calm = Array.from({ length: 60 }, (_, i) => 0.5 + 0.05 * Math.sin(i / 10))
  assert.ok(flashesPerSecond(calm, 60) <= 3)
  const strobe = Array.from({ length: 60 }, (_, i) => (i % 5 < 2 ? 0.1 : 0.9))
  assert.ok(flashesPerSecond(strobe, 60) > 3)
})
```
