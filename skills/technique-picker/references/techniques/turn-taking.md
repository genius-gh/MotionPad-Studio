# Turn-taking on shared cells

Category: many-players-on-one-mat. Mat technique M8.

**What.** When two players or teams share a cell (a cell in no group, or a custom layout with shared targets), the game needs a rule for who acts: alternate, first come, or both. Show the current owner.

**Add when** a custom layout shares cells, or the game has a shared prize. **Not when** every cell has one owner.

**Starting point.** For a shared pickup: first `down` wins, and the cell is locked for the others for 300 to 500 ms. For a shared control: alternate on each use.

```js
// src/turn-taking.js
export function createShared({ mode = 'first', lockMs = 400 } = {}) {
  let owner = null
  let lockedUntil = 0
  let lastPlayer = null
  return {
    // Returns true if this step is allowed to act.
    step(player, t) {
      if (mode === 'first') {
        if (t < lockedUntil) return false
        owner = player; lockedUntil = t + lockMs
        return true
      }
      if (lastPlayer === player) return false
      lastPlayer = player; owner = player
      return true
    },
    owner() { return owner },
  }
}
```

```gdscript
# turn_taking.gd
extends Node

const LOCK_MS := 400.0
var owner_player := -1
var _locked_until := 0.0

func step_first(player: int, t: float) -> bool:
	if t < _locked_until:
		return false
	owner_player = player
	_locked_until = t + LOCK_MS
	return true
```

**Pitfalls.** "First wins" depends on the event times (`e.t`), not the order of delivery. Two steps within a few milliseconds are a tie: break it the same way every time (lower seat wins) and test it.

**Test.** Player 0 at t=100, player 1 at t=300: only player 0 acts. Player 1 at t=600: acts.

```js
// test/turn-taking.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createShared } from '../src/turn-taking.js'

test('first wins, then the lock ends', () => {
  const s = createShared({ mode: 'first', lockMs: 400 })
  assert.equal(s.step(0, 100), true)
  assert.equal(s.step(1, 300), false)
  assert.equal(s.step(1, 600), true)
  assert.equal(s.owner(), 1)
})
```
