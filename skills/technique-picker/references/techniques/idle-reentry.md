# Idle and re-entry

Category: pacing-and-fun. Mat technique M15. Source term: Ambient life.

**What.** After inactivity show a calm prompt and an alive idle screen, and resume gently rather than punishing missed steps. A pause from the host, a person fetching water, and a missing sensor all look the same: no steps.

**Add when** people come and go or stop to rest: on the title and join screens, and in a timed game. **Not as** a game-over after a short quiet.

**Starting points.** Idle after 15 seconds without a step on the title screen: slow ambient motion and a short prompt. During play, after 8 seconds of no steps from anyone, freeze hazards and show "step to continue". On `resume` from the host, give a 1.5 second grace with hazards held back.

```js
// src/idle-reentry.js
export function createIdle({ idleMs = 15000, playIdleMs = 8000 } = {}) {
  let last = null // set by the first look: the clock is rarely at 0 when a screen comes up
  let graceUntil = 0
  return {
    step(t) { last = t },
    resumed(t, graceMs = 1500) { last = t; graceUntil = t + graceMs },
    state(t, playing) {
      last ??= t
      const quiet = t - last
      return {
        idle: !playing && quiet > idleMs,
        frozen: playing && quiet > playIdleMs,
        graceActive: t < graceUntil,
      }
    },
  }
}
```

```gdscript
# idle_reentry.gd
extends Node

var _last := -1.0  # set by the first look: the clock is rarely at 0 when a screen comes up
var _grace_until := 0.0

func step(t: float) -> void:
	_last = t

func resumed(t: float, grace_ms: float = 1500.0) -> void:
	_last = t
	_grace_until = t + grace_ms

func quiet_ms(t: float) -> float:
	if _last < 0.0:
		_last = t
	return t - _last

func grace_active(t: float) -> bool:
	return t < _grace_until
```

**Pitfalls.** The first step after an idle period must be answered at once and must not be eaten by the "step to continue" screen. Do not count paused time as idle.

**Test.** No steps for 9 seconds during play: frozen. Step: unfrozen. After `resumed`, `graceActive` is true for 1.5 s.

```js
// test/idle-reentry.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createIdle } from '../src/idle-reentry.js'

test('freeze, unfreeze, grace', () => {
  const i = createIdle()
  i.step(0)
  assert.equal(i.state(9000, true).frozen, true)
  i.step(9100)
  assert.equal(i.state(9200, true).frozen, false)
  i.resumed(20000)
  assert.equal(i.state(21000, true).graceActive, true)
  assert.equal(i.state(21600, true).graceActive, false)
})

test('a screen that comes up a minute into the clock is not idle yet', () => {
  const i = createIdle()
  assert.equal(i.state(60000, false).idle, false)
  assert.equal(i.state(75100, false).idle, true)
})
```
