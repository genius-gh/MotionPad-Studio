# Mild catch-up, per-group handicap and co-op assistance

Category: many-players-on-one-mat. Source term: Rubber-banding (difficulty). Mat technique M10.

**What.** Give the trailing player or group a small, hidden help so a mixed-skill group finishes close: a slightly wider hit window, a bonus item, or a slower hazard. A per-group handicap does the same thing statically (a child plays with a wider window than an adult).

**Add when** the game is competitive and the group is mixed. **Not as a catch-up in a pure co-op game**: nobody trails anybody, so there is no one to catch up. **Co-op assistance** is the same scaling aimed at the weakest seat instead of the trailing score: when one player's recent misses are well above the team's, widen that player's hit window or slow what they must answer, by the same small amount and just as invisibly. The scaling function below serves both: feed it that player's gap to the team's best player (or to the team's average) instead of a score gap. Do not use it when everyone is the same level.

**Starting point.** At most 10 to 20 percent change. Keep it invisible, and keep the order of finishing possible: the leader must still be able to win.

```js
// src/catch-up.js
export function windowScale(myScore, bestScore, { maxBoost = 0.2, fullAtGap = 20 } = {}) {
  const gap = Math.max(0, bestScore - myScore)
  return 1 + maxBoost * Math.min(1, gap / fullAtGap)
}
```

```gdscript
# catch_up.gd
extends Node

const MAX_BOOST := 0.2
const FULL_AT_GAP := 20.0

func window_scale(my_score: float, best_score: float) -> float:
	var gap := maxf(0.0, best_score - my_score)
	return 1.0 + MAX_BOOST * minf(1.0, gap / FULL_AT_GAP)
```

**Pitfalls.** A visible handicap annoys strong players. Players may sandbag to get the help; apply it to windows and speeds, not to points. Never let the boost exceed its cap.

**Test.** A scripted two-skill simulation: the score gap shrinks over a round and the order can still change; the scale never exceeds 1.2.

```js
// test/catch-up.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { windowScale } from '../src/catch-up.js'

test('bounded and monotone', () => {
  assert.equal(windowScale(10, 10), 1)
  assert.ok(windowScale(0, 10) > windowScale(5, 10))
  assert.equal(windowScale(0, 1000), 1.2)
})
```
