# A helper in an empty seat

Category: many-players-on-one-mat. Mat technique M30.

**What.** When a part of the game has nobody to play it, the computer does, with the same tiles and no quicker than a person. When the player of that seat steps again, it is theirs at once.

**Add when** every part must be played (`interdependent-work`), and the group is too small or somebody steps off for a drink. **Not when** the game can shrink (`scale-to-players`), or as a secret opponent in a contest.

**Starting points (estimates).** A seat goes to the helper after 15 seconds without a step, counted only while there was something for it to do; somebody waiting for a partner, reading or paused is not away. The helper steps about once every 0.9 seconds. Draw it in the seat's shape but in grey, with a word such as "helper". One function says what a steady player would step next, and three things use it: the helper, the prompt for a person who has stopped (`contextual-prompt`), and the scripted players in your tests.

With check-in in the app, `MotionPad.players` is final: a part nobody sits at keeps its helper for the whole game, and its cells arrive with `player: null` and claim nothing.

```js
// src/empty-seat-helper.js
// advise(seat) is the game's own: the tile to step next, or null when there is nothing to do.
export function createHelpers({ seats, seated, advise, awayMs = 15000, stepMs = 900 }) {
  const list = Array.from({ length: seats }, (_, seat) => ({ helped: !seated.includes(seat), quietSince: null, nextAt: null }))
  return {
    // Every step of a seated person, before the rules see it. The step still counts as a step.
    person(seat, t) {
      if (!seated.includes(seat)) return
      list[seat].helped = false
      list[seat].quietSince = t
    },
    // The steps the helpers make now: feed them to the rules as a down and an up.
    tick(t) {
      const steps = []
      list.forEach((s, seat) => {
        s.quietSince ??= t // counted from the first tick: the clock is rarely at 0 when a round starts
        s.nextAt ??= t + stepMs
        const tile = advise(seat)
        if (!s.helped) {
          if (tile === null) s.quietSince = t
          else if (t - s.quietSince >= awayMs) { s.helped = true; s.nextAt = t + stepMs }
        } else if (t >= s.nextAt) {
          s.nextAt = t + stepMs
          if (tile !== null) steps.push({ seat, tile })
        }
      })
      return steps
    },
    helped(seat) { return list[seat].helped },
  }
}
```

```gdscript
# empty_seat_helper.gd
extends Node

const AWAY_MS := 15000.0
const STEP_MS := 900.0
var advise: Callable  # func(seat: int) -> String: the tile to step next, "" for nothing to do
var _seated: Array[int] = []
var _helped: Array[bool] = []
var _quiet_since: Array[float] = []
var _next_at: Array[float] = []

func start(seats: int, seated: Array[int]) -> void:
	_seated = seated
	for seat in seats:
		_helped.append(not seated.has(seat))
		_quiet_since.append(-1.0)
		_next_at.append(-1.0)

func person(seat: int, t: float) -> void:
	if _seated.has(seat):
		_helped[seat] = false
		_quiet_since[seat] = t

func tick(t: float) -> Array[Dictionary]:
	var steps: Array[Dictionary] = []
	for seat in _helped.size():
		if _quiet_since[seat] < 0.0:  # counted from the first tick: the clock is rarely at 0 when a round starts
			_quiet_since[seat] = t
		if _next_at[seat] < 0.0:
			_next_at[seat] = t + STEP_MS
		var tile: String = advise.call(seat)
		if not _helped[seat]:
			if tile == "":
				_quiet_since[seat] = t
			elif t - _quiet_since[seat] >= AWAY_MS:
				_helped[seat] = true
				_next_at[seat] = t + STEP_MS
		elif t >= _next_at[seat]:
			_next_at[seat] = t + STEP_MS
			if tile != "":
				steps.append({ "seat": seat, "tile": tile })
	return steps

func helped(seat: int) -> bool:
	return _helped[seat]
```

**Pitfalls.** A helper that plays better than the people makes them watchers: keep it a little slow and let it miss sometimes. If it holds a tile, let go when the person returns. Say in the result what the helper did instead of giving it to somebody. When every seat is quiet, stop the game (`idle-reentry`); helpers playing on alone are no use to anyone.

**Test.** An unseated part is played from the start and is never claimed; a quiet player is replaced only while there was something to do, and is back with one step.

```js
// test/empty-seat-helper.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHelpers } from '../src/empty-seat-helper.js'

test('taken over when quiet, given back on a step', () => {
  let work = null
  const h = createHelpers({ seats: 2, seated: [0], advise: seat => (seat === 1 ? 'left' : work) })
  assert.equal(h.helped(1), true)
  assert.deepEqual(h.tick(0), [])
  assert.deepEqual(h.tick(800), [])
  assert.deepEqual(h.tick(900), [{ seat: 1, tile: 'left' }])
  h.person(1, 1000)                  // nobody is seated there
  assert.equal(h.helped(1), true)

  h.tick(60000)                      // seat 0 had nothing to do for a minute: not away
  assert.equal(h.helped(0), false)
  work = 'right'
  h.tick(74000)
  assert.equal(h.helped(0), false)
  h.tick(75000)
  assert.equal(h.helped(0), true)
  assert.ok(h.tick(75900).some(s => s.seat === 0 && s.tile === 'right'))
  h.person(0, 76000)
  assert.equal(h.helped(0), false)
  assert.ok(h.tick(77000).every(s => s.seat !== 0))
})

test('a round that starts a minute into the clock takes nobody for away', () => {
  const h = createHelpers({ seats: 2, seated: [0], advise: () => 'left' })
  assert.deepEqual(h.tick(60000), [])
  assert.equal(h.helped(0), false)
  assert.deepEqual(h.tick(60900), [{ seat: 1, tile: 'left' }])
  h.tick(75000)
  assert.equal(h.helped(0), true)
})
```
