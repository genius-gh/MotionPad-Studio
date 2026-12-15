# Render scale for big TVs

Category: performance-on-phones. Source term: Dynamic resolution.

**What.** Cap the number of canvas pixels and lower the render scale when frame times slip. A phone mirrored to a 4K TV can ask for far more pixels than it can fill.

**Add when** frames slip on a large target or the game uses heavy effects. **Not when** the game holds its budget at full size.

**Starting points.** Cap the canvas near the logical size from `game.json` (for example 1080 rows) times a device pixel ratio no higher than 2. Change the scale slowly, with hysteresis: step down only after the slow frames persist for a second, step up only after several seconds of headroom.

```js
// src/render-scale.js
export function createScaler({ min = 0.6, max = 1, step = 0.1, budgetMs = 16.7, downAfter = 60, upAfter = 300 } = {}) {
  let scale = max
  let slow = 0
  let fast = 0
  return {
    frame(ms) {
      if (ms > budgetMs) { slow++; fast = 0 } else { fast++; slow = 0 }
      if (slow >= downAfter) { scale = Math.max(min, scale - step); slow = 0 }
      else if (fast >= upAfter) { scale = Math.min(max, scale + step); fast = 0 }
      return scale
    },
  }
}
```

Godot: the engine sizes its canvas from the browser's device pixel ratio, so the cheapest control is a cap on that value in the custom page script (`mpstudio skill godot-game boot-shell.md` shows the cap). Set it once, before the engine starts. In 3D, keep the Compatibility renderer's cost down with fewer lights and no full-screen effects rather than relying on `scaling_3d_scale`.

**Pitfalls.** Oscillation: without hysteresis the scale flips every second and looks worse than a fixed lower scale. Text and UI stay sharp only if drawn in a separate layer at full scale.

**Test.** Feed 60 slow frames: the scale drops one step. Feed alternating slow and fast frames: it does not move.

```js
// test/render-scale.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createScaler } from '../src/render-scale.js'

test('hysteresis', () => {
  const s = createScaler()
  let scale = 1
  for (let i = 0; i < 60; i++) scale = s.frame(30)
  assert.ok(Math.abs(scale - 0.9) < 1e-9)
  const t = createScaler()
  for (let i = 0; i < 200; i++) scale = t.frame(i % 2 ? 30 : 10)
  assert.equal(scale, 1)
})
```
