# Explore and reveal

Category: whole-journey. Source terms: Discoverability / secrets, Landmarks, Points of interest density, Environmental storytelling. Mat technique M22.

**What.** The world opens where the player walks, and stays open. Walking itself is the reward, and the screen shows where one has already been.

**Add when** the player moves through a place that is worth looking at. **Not when** the route is fixed and scrolls by itself.

**Starting points (estimates).** Open what lies within four or five steps of the walker. Something to look at, talk to or pick up about every eight to ten steps; an empty stretch longer than that is only leg work. One landmark per area that can be seen from most of it (a tower, a big tree), so people can find the way back by looking. Secrets sit one or two steps off the path and give a small surprise; nothing needed to finish is ever hidden there. Tell the story with things as well as words: two cups on a table, a boat with no oars.

```js
// src/explore-and-reveal.js
export function createReveal(radius = 4.5, saved = []) {
  const seen = new Set(saved)
  return {
    // Call on every step of the walker. Returns the tiles that open now, nearest first.
    visit(x, y) {
      const fresh = []
      const r = Math.ceil(radius)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const d = Math.hypot(dx, dy)
        const key = `${x + dx},${y + dy}`
        if (d <= radius && !seen.has(key)) { seen.add(key); fresh.push({ x: x + dx, y: y + dy, d }) }
      }
      return fresh.sort((a, b) => a.d - b.d)
    },
    has: (x, y) => seen.has(`${x},${y}`),
    seen: () => [...seen],
  }
}

// A design check: the longest walk along a route with nothing of interest within reach.
export function longestEmptyWalk(route, points, reach = 2) {
  let worst = 0
  let run = 0
  for (const s of route) {
    run = points.some(p => Math.hypot(p.x - s.x, p.y - s.y) <= reach) ? 0 : run + 1
    worst = Math.max(worst, run)
  }
  return worst
}
```

```gdscript
# explore_and_reveal.gd
extends Node

signal opened(tile: Vector2i)
var seen := {}

func visit(at: Vector2i, radius := 4.5) -> void:
	var r := ceili(radius)
	for dy in range(-r, r + 1):
		for dx in range(-r, r + 1):
			var tile := at + Vector2i(dx, dy)
			if Vector2(dx, dy).length() <= radius and not seen.has(tile):
				seen[tile] = true
				opened.emit(tile)
```

**Pitfalls.** Walking back over empty ground is tiring: open a short way home once a place is done. Big maps fill the save; store what was found, or whole areas, rather than every tile. Show locked places early, so there is a reason to come back.

**Test.** A tile opens once, a saved map stays open, and a route with a gap is found.

```js
// test/explore-and-reveal.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createReveal, longestEmptyWalk } from '../src/explore-and-reveal.js'

test('opens once, nearest first, and stays open', () => {
  const r = createReveal(1.5)
  const first = r.visit(0, 0)
  assert.equal(first.length, 9)
  assert.equal(first[0].d, 0)
  assert.equal(r.visit(0, 0).length, 0)
  assert.equal(r.visit(1, 0).length, 3)
  assert.equal(createReveal(1.5, r.seen()).visit(1, 0).length, 0)
})

test('finds the empty stretch', () => {
  const route = Array.from({ length: 20 }, (_, x) => ({ x, y: 0 }))
  assert.equal(longestEmptyWalk(route, [{ x: 0, y: 0 }, { x: 19, y: 0 }]), 14)
})
```
