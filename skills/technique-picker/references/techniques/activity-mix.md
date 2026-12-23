# Activity mix

Category: whole-journey. Mat technique M25.

**What.** A long game stays fresh and comfortable by changing what the player does: walk, read, think, play something quick, look at what was made. Calm activities are the rests, so the legs recover without the game stopping.

**Add when** the game is longer than one activity can carry. **Not when** one thing repeated is the point (a song, a run): use `flow-and-rests` inside it.

**Starting points (estimates, never measured on a mat).** After about 90 seconds of steady stepping, let something follow that needs no stepping for 10 seconds or more. No more than two of the same activity in a row. After a hard part, an easy one. Write the plan of a chapter down as a list and check it before building. What needs a limit is stepping without a break; the length of the chapter or the game does not.

```js
// src/activity-mix.js
// plan: [{ kind: 'walk' | 'action' | 'read' | 'think' | 'watch', seconds }]
const RESTS = new Set(['read', 'think', 'watch'])

export function longestOnFeet(plan, minRestSeconds = 10) {
  let worst = 0
  let run = 0
  for (const s of plan) {
    if (RESTS.has(s.kind)) { if (s.seconds >= minRestSeconds) run = 0 } else run += s.seconds
    worst = Math.max(worst, run)
  }
  return worst
}

export function checkPlan(plan, { maxOnFeet = 90, maxSame = 2 } = {}) {
  const notes = []
  const onFeet = longestOnFeet(plan)
  if (onFeet > maxOnFeet) notes.push(`${onFeet} s of stepping with no rest`)
  let same = 0
  plan.forEach((s, i) => {
    same = i && plan[i - 1].kind === s.kind ? same + 1 : 1
    if (same === maxSame + 1) notes.push(`${same} times ${s.kind} in a row, from part ${i - maxSame + 1}`)
  })
  return notes
}
```

```gdscript
# activity_mix.gd
extends Node

const RESTS := ["read", "think", "watch"]

func longest_on_feet(plan: Array, min_rest := 10.0) -> float:
	var worst := 0.0
	var run := 0.0
	for s in plan:
		if not RESTS.has(s["kind"]):
			run += s["seconds"]
		elif s["seconds"] >= min_rest:
			run = 0.0
		worst = maxf(worst, run)
	return worst
```

**Pitfalls.** A new activity needs its own first easy try (`teach-by-doing`); a different control scheme every five minutes is tiring in another way, so keep the same tiles meaning the same things. The notes of `checkPlan` are advice: a maker who wants a long climb may have it, and should watch people do it.

**Test.** Reading resets the stepping time, a two-second line does not, and three of a kind are noted.

```js
// test/activity-mix.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { longestOnFeet, checkPlan } from '../src/activity-mix.js'

const part = (kind, seconds) => ({ kind, seconds })

test('only a real rest counts', () => {
  assert.equal(longestOnFeet([part('walk', 60), part('read', 20), part('walk', 50)]), 60)
  assert.equal(longestOnFeet([part('walk', 60), part('read', 2), part('walk', 50)]), 110)
})

test('notes', () => {
  assert.deepEqual(checkPlan([part('walk', 40), part('think', 30), part('action', 30)]), [])
  assert.equal(checkPlan([part('walk', 40), part('walk', 30), part('walk', 40)]).length, 2)
})
```
