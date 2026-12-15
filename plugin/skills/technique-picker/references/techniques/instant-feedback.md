# Instant feedback

Category: step-response-and-forgiveness. Source terms: Perceived latency, Optimistic UI, Instant feedback.

**What.** On `down`, start a visible and audible reaction in the same frame, before the rules decide whether the step was right. The step feels answered at once. Wrong steps get a different small reaction, not silence.

**Add when** always. It is the first rule for every effect. **Not** by delaying the reaction until the next rule tick.

**Starting point.** Reaction begins in the event handler. A budget of two frames from event to visible change is a reasonable goal (see `input-to-photon`).

```js
// src/instant-feedback.js
// The rules return effects; the loop draws them. An effect carries the event's own time.
export function createRules() {
  const effects = []
  let score = 0
  return {
    feed(e) {
      if (e.type !== 'down') return
      effects.push({ kind: 'pulse', cell: e.cell, t: e.t })   // immediate, before judging
      if (e.cell !== 5) score += 1
    },
    tick() {},
    state() { return { score, effects: effects.slice() } },
  }
}
```

```gdscript
# instant_feedback.gd
extends Node

signal pulse(cell: int, t: float)

func feed(e: Dictionary) -> void:
	if e["type"] != "down":
		return
	pulse.emit(int(e["cell"]), float(e["t"]))   # react now; judge afterwards
```

In the live game, connect the handler straight to `MotionPad.on("down", ...)`, not to a fixed-rate physics step. In Godot, JavaScript callbacks arrive outside the frame; queue them and drain at the top of `_process` (see `godot-game`), not in `_physics_process`.

**Pitfalls.** Sound that waits for the next tick adds up to one tick of delay. A pulse that waits for the animation system adds more.

**Test.** The effect carries the event's `t`, and it exists before any `tick` ran.

```js
// test/instant-feedback.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRules } from '../src/instant-feedback.js'
import { down } from './helpers.js'

test('pulse at the event time', () => {
  const rules = createRules()
  rules.feed(down(4, 123))
  assert.deepEqual(rules.state().effects[0], { kind: 'pulse', cell: 4, t: 123 })
})
```
