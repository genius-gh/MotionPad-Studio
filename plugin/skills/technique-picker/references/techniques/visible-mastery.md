# Visible mastery

Category: pacing-and-fun. Source terms: Mastery curve, Variable reward, Risk vs reward.

**What.** Make progress visible inside one short session: a combo counter, a best run, a personal best, an optional far cell that pays more. Praise effort.

**Add when** players are expected to repeat, or compete. **Not as** a punishing score screen: low-skill players must not feel bad.

**Starting points.** Show a combo counter that breaks gently (it drops a level, not to zero). Show "best this session" without ranking everyone. If you add a random bonus, make it rare and never a gamble: no cost to play for it. Risk-and-reward cells are an optional side choice.

```js
// src/visible-mastery.js
export function createCombo({ dropTo = 0.5 } = {}) {
  let combo = 0
  let best = 0
  return {
    hit() { combo++; best = Math.max(best, combo); return combo },
    miss() { combo = Math.floor(combo * dropTo); return combo },
    state() { return { combo, best } },
  }
}
```

```gdscript
# visible_mastery.gd
extends Node

var combo := 0
var best := 0

func hit() -> void:
	combo += 1
	best = maxi(best, combo)

func miss() -> void:
	combo = int(combo * 0.5)
```

**Pitfalls.** Showing everyone's score side by side in a mixed group shames the weakest player: prefer personal progress. A combo that resets to zero on every miss discourages new players.

**Test.** Ten hits then a miss leave combo 5, best 10.

```js
// test/visible-mastery.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCombo } from '../src/visible-mastery.js'

test('gentle combo', () => {
  const c = createCombo()
  for (let i = 0; i < 10; i++) c.hit()
  c.miss()
  assert.deepEqual(c.state(), { combo: 5, best: 10 })
})
```
