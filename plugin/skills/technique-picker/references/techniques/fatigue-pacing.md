# Fatigue pacing

Category: pacing-and-fun. Mat technique M14.

**What.** Cap intense stepping per player, insert rests, make the first stretch easy, and let a player pause by stepping off or onto a rest spot.

**Add when** the feet work for more than about a minute without a break, or the game asks for repeated big movements. **Not when** a stretch is a few seconds. What is limited is stepping without a rest, not the length of the round or the game.

**Starting points (estimates).** At most about two steps per second per player for long stretches; after a minute or two of steady stepping, something that needs no feet (a line of story, a result, a view); sooner for children; an easy stretch after every hard one. A calm mode halves the target rate.

```js
// src/fatigue-pacing.js
export function createLoadTracker(windowMs = 10000) {
  const steps = []
  return {
    step(t) { steps.push(t); while (steps.length && t - steps[0] > windowMs) steps.shift() },
    perSecond(t) { while (steps.length && t - steps[0] > windowMs) steps.shift(); return steps.length / (windowMs / 1000) },
    // True when the player has been working too hard for too long: time to ease off.
    tooHard(t, cap = 2) { return this.perSecond(t) > cap },
  }
}
```

```gdscript
# fatigue_pacing.gd
extends Node

var _steps: Array[float] = []
const WINDOW_MS := 10000.0

func step(t: float) -> void:
	_steps.append(t)
	while not _steps.is_empty() and t - _steps[0] > WINDOW_MS:
		_steps.pop_front()

func per_second() -> float:
	return _steps.size() / (WINDOW_MS / 1000.0)
```

**Pitfalls.** Do not rely on a pause; most people just stop and lose the game. Offer rests inside the loop (`flow-and-rests`, `rest-on-home`, `activity-mix`). A heated room and a long session need breaks: show a gentle suggestion after ten minutes.

**Test.** A scripted player stepping three times per second for ten seconds makes `tooHard` true; one step per second does not.

```js
// test/fatigue-pacing.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createLoadTracker } from '../src/fatigue-pacing.js'

test('load', () => {
  const hard = createLoadTracker()
  for (let t = 0; t < 10000; t += 333) hard.step(t)
  assert.equal(hard.tooHard(10000), true)
  const easy = createLoadTracker()
  for (let t = 0; t < 10000; t += 1000) easy.step(t)
  assert.equal(easy.tooHard(10000), false)
})
```
