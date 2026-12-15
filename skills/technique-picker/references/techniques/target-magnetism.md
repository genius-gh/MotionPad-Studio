# Target magnetism

Category: step-response-and-forgiveness. Source term: Aim assist / magnetism.

**What.** When a step chooses a target (a platform to jump to, an item to grab, an enemy to hit), accept the nearest valid target within a generous radius instead of demanding the exact one.

**Add when** a step picks among on-screen things and the foot is imprecise. **Not when** the choice itself is the puzzle, or when it would override a clear, deliberate choice.

**Starting point.** Radius up to about one cell wide on screen. Prefer the target the player's cell points at; use distance only to break ties or to rescue a near miss.

```js
// src/target-magnetism.js
export function pickTarget(targets, point, radius) {
  let best = null
  let bestDistance = radius
  for (const target of targets) {
    if (!target.valid) continue
    const d = Math.hypot(target.x - point.x, target.y - point.y)
    if (d <= bestDistance) { best = target; bestDistance = d }
  }
  return best
}
```

```gdscript
# target_magnetism.gd
extends Node

func pick_target(targets: Array[Dictionary], point: Vector2, radius: float) -> Dictionary:
	var best: Dictionary = {}
	var best_distance := radius
	for target in targets:
		if not target["valid"]:
			continue
		var d := (target["pos"] as Vector2).distance_to(point)
		if d <= best_distance:
			best = target
			best_distance = d
	return best
```

**Pitfalls.** A magnet that snaps to something the player plainly did not mean feels broken. Show which target will be taken before the step lands when you can.

**Test.** Near-miss choices snap; far ones return nothing.

```js
// test/target-magnetism.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { pickTarget } from '../src/target-magnetism.js'

test('snap near, ignore far', () => {
  const targets = [{ id: 'a', x: 100, y: 100, valid: true }, { id: 'b', x: 400, y: 100, valid: true }]
  assert.equal(pickTarget(targets, { x: 130, y: 90 }, 80).id, 'a')
  assert.equal(pickTarget(targets, { x: 250, y: 100 }, 80), null)
})
```
