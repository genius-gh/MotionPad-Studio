# Coyote grace

Category: step-response-and-forgiveness. Source terms: Coyote time, Ledge forgiveness.

**What.** Keep "the avatar is on the ground (or on its platform)" true for a short time after it leaves, so a step that lands a little late still counts.

**Add when** the game has ledges, jumps, hops over gaps, raft edges, or any action only legal in some state. **Not when** there is nothing to fall from, and never on scoring windows: it would inflate scores (use `tiered-hit-windows` for those).

**Starting points (tune on a real mat).** Thumb games use about 100 ms (80 to 150 ms in a published summary of a well-known platformer). For feet start at 200 to 300 ms.

```js
// src/coyote-grace.js
export function createGrace(graceMs = 250) {
  let lastGrounded = -Infinity
  let used = false
  return {
    // Call every tick while the avatar is grounded.
    grounded(t) { lastGrounded = t; used = false },
    canJump(t) { return !used && t - lastGrounded <= graceMs },
    consume() { used = true },
  }
}
```

```gdscript
# coyote_grace.gd
extends Node

const GRACE_MS := 250.0
var _last_grounded := -1.0e12
var _used := false

func grounded(t: float) -> void:
	_last_grounded = t
	_used = false

func can_jump(t: float) -> bool:
	return not _used and t - _last_grounded <= GRACE_MS

func consume() -> void:
	_used = true
```

**Pitfalls.** Reset the grace when the jump fires (`consume`) or players double-jump. Use the event's `t`, not the frame time, when judging a step.

**Test.** Leave the ledge at t=0, step at +0, +GRACE-10, +GRACE+10: expect true, true, false; after `consume` expect false.

```js
// test/coyote-grace.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGrace } from '../src/coyote-grace.js'

test('grace window', () => {
  const g = createGrace(250)
  g.grounded(0)
  assert.equal(g.canJump(0), true)
  assert.equal(g.canJump(240), true)
  assert.equal(g.canJump(260), false)
  g.grounded(1000)
  g.consume()
  assert.equal(g.canJump(1010), false)
})
```
