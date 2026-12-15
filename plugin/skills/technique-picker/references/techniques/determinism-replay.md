# Determinism and replay

Category: correctness-and-testing. Source terms: Determinism, Fixed timestep, Replayability (seeded layouts).

**What.** One seeded random source, game rules on a fixed time step, and all input as timestamped events. Then a recorded list of events replays exactly, and a second round with a different seed differs on purpose.

**Add when** always for anything with randomness or timers, and for every game you want to test. **Not as** a reason to freeze the rendering: draw at the display rate, step the rules at a fixed rate.

**Starting points.** Rule step of 16 ms (or 1000/30). Seed taken from a constant in tests and from the clock at the start of a real session. Never call `Math.random()` or `randf()` inside rules.

```js
// src/determinism-replay.js
export function createRng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}
// Advances the rules in fixed steps up to time t, whatever the display frame rate was.
export function stepTo(rules, t, state = { at: 0 }, step = 16) {
  while (state.at + step <= t) { state.at += step; rules.tick(state.at) }
  return state
}
export const hash = obj => JSON.stringify(obj)
```

```gdscript
# determinism_replay.gd
extends Node

var rng := RandomNumberGenerator.new()

func start(seed_value: int) -> void:
	rng.seed = seed_value

func roll() -> float:
	return rng.randf()
```

**Pitfalls.** Any `Date.now()`, `performance.now()` or `randf()` hidden in the rules breaks replay. Float maths on one device is repeatable; do not promise equal results across different devices.

**Test.** Run the same event script twice with the same seed and compare the final state; a different seed gives a different layout.

```js
// test/determinism-replay.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRng, hash } from '../src/determinism-replay.js'

test('same seed same sequence', () => {
  const run = seed => { const r = createRng(seed); return hash([r(), r(), r()]) }
  assert.equal(run(7), run(7))
  assert.notEqual(run(7), run(8))
})
```
