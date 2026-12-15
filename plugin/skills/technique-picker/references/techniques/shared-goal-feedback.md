# Shared-goal feedback

Category: many-players-on-one-mat. Mat technique M12. Source term: Player agency.

**What.** In co-op games show the combined progress and each player's contribution, so the weaker player does not feel invisible and the group celebrates together.

**Add when** the game is co-op (a raft pushed to the finish, a shared meter). **Not when** the game is competitive; use a ranking instead.

**Starting point.** One big shared bar plus small coloured segments by player. Celebrate the group's milestones, not the top contributor. Every step must visibly change something.

```js
// src/shared-goal-feedback.js
export function createGoal(target) {
  const by = new Map()
  let total = 0
  return {
    add(player, amount) { by.set(player, (by.get(player) ?? 0) + amount); total += amount },
    shares() { return [...by].map(([player, v]) => ({ player, share: total ? v / total : 0 })) },
    done() { return total >= target },
    progress() { return Math.min(1, total / target) },
  }
}
```

```gdscript
# shared_goal_feedback.gd
extends Node

var target := 100.0
var total := 0.0
var by_player: Dictionary = {}

func add(player: int, amount: float) -> void:
	by_player[player] = float(by_player.get(player, 0.0)) + amount
	total += amount

func progress() -> float:
	return minf(1.0, total / target)
```

**Pitfalls.** Do not show a leaderboard in a co-op game. Make sure a player who steps rarely still sees their segment grow.

**Test.** After scripted steps by three players the shares sum to 1 and every player who stepped has a share above 0.

```js
// test/shared-goal-feedback.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGoal } from '../src/shared-goal-feedback.js'

test('shares', () => {
  const g = createGoal(10)
  g.add(0, 5); g.add(1, 1); g.add(2, 1)
  const sum = g.shares().reduce((s, x) => s + x.share, 0)
  assert.ok(Math.abs(sum - 1) < 1e-9)
  assert.ok(g.shares().every(x => x.share > 0))
  assert.equal(g.done(), false)
})
```
