# Amounts that follow the number of players

Category: many-players-on-one-mat. Mat technique M29.

**What.** How much there is to do grows with the number of players, so that one person can finish and four do not run out of work.

**Add when** a game for a range of players has one shared task: a bridge to build, a pot to fill, a wall to hold. **Not when** each player has a board or a score of their own, or when helpers fill the seats (`empty-seat-helper`): then the amounts are always for a full team.

**Starting points (estimates).** Each further player adds about 0.7 of what one player does, because people wait for each other and get in each other's way: 1, 1.7, 2.4 and 3.1 times for one to four. Scale how much, never how fast: feet do not get quicker because there are more of them. Whole pieces, rounded up. Someone leaves during a part: lower what is left. Someone joins: count them from the next part on.

```js
// src/scale-to-players.js
export const scaleFor = (players, extra = 0.7) => 1 + extra * (Math.max(1, players) - 1)
// The small subtraction keeps 10 * 3.1 from rounding up to 32.
export const amountFor = (forOne, players, extra) => Math.ceil(forOne * scaleFor(players, extra) - 1e-9)

export function createTask(forOne, players, { extra = 0.7 } = {}) {
  let need = amountFor(forOne, players, extra)
  let done = 0
  let count = players
  return {
    add(n = 1) { done = Math.min(need, done + n) },
    // Only lowers what is left: work already done stays done, and nobody's arrival makes it longer.
    setPlayers(n) {
      if (n < 1 || n >= count) return
      need = done + Math.ceil((need - done) * scaleFor(n, extra) / scaleFor(count, extra) - 1e-9)
      count = n
    },
    state() { return { need, done, finished: done >= need } },
  }
}
```

```gdscript
# scale_to_players.gd
extends Node

const EXTRA := 0.7
var need := 0
var done := 0
var _count := 1

func scale_for(players: int) -> float:
	return 1.0 + EXTRA * float(maxi(1, players) - 1)

func start(for_one: int, players: int) -> void:
	need = ceili(for_one * scale_for(players) - 1e-9)
	done = 0
	_count = players

func add(n: int = 1) -> void:
	done = mini(need, done + n)

func set_players(n: int) -> void:
	if n < 1 or n >= _count:
		return
	need = done + ceili(float(need - done) * scale_for(n) / scale_for(_count) - 1e-9)
	_count = n
```

**Pitfalls.** Four times the work for four people is too much, and the same work for four is over before the last one has understood it. A number that suits two may still be wrong for one: play it alone. What helps (food, time, light) scales the other way. The screen has to hold the largest amount.

**Test.** The amounts for each count; then scripted players finish the same part with one, two, three and four people in about the same time.

```js
// test/scale-to-players.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { amountFor, createTask } from '../src/scale-to-players.js'

test('more people, more to do, but less than one share each', () => {
  assert.deepEqual([1, 2, 3, 4].map(n => amountFor(10, n)), [10, 17, 24, 31])
})

test('leaving lowers what is left, joining changes nothing', () => {
  const task = createTask(10, 4)
  task.add(11)
  task.setPlayers(2)
  assert.deepEqual(task.state(), { need: 22, done: 11, finished: false })
  task.setPlayers(4)
  assert.equal(task.state().need, 22)
  task.add(50)
  assert.deepEqual(task.state(), { need: 22, done: 22, finished: true })
})
```
