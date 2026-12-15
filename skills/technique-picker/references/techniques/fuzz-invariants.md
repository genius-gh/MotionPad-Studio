# Fuzzing and invariants

Category: correctness-and-testing. Source terms: Invariants, Fuzzing, Property-based testing, Vacuously true.

**What.** Generate random event scripts (many cells at once, an `up` with no `down`, long holds, eight-player storms) and check laws that must always hold after every step: the score never goes negative, a cell has at most one owner, no cell stays held forever, the state is always one of the known states.

**Add when** the rules are more than a few lines, or the game has several players. **Not when** the rules are trivial.

**Starting points.** 1000 random scripts of 200 events each, with a fixed seed so a failure repeats. Always assert that events were delivered, or a script that sent nothing "passes".

```js
// src/fuzz-invariants.js
import { createRng } from './determinism-replay.js'

export function randomScript(seed, length = 200, players = 8) {
  const r = createRng(seed)
  const cells = [1, 2, 3, 4, 6, 7, 8, 9]
  const events = []
  let t = 0
  for (let i = 0; i < length; i++) {
    t += Math.floor(r() * 120)
    events.push({
      type: r() < 0.5 ? 'down' : 'up',
      cell: cells[Math.floor(r() * cells.length)],
      t, strength: r(), player: Math.floor(r() * players), key: 'step', seq: i,
    })
  }
  return events
}
export function checkInvariants(state) {
  const problems = []
  if (state.score < 0) problems.push('negative score')
  if (!['intro', 'play', 'over'].includes(state.mode)) problems.push(`unknown mode ${state.mode}`)
  return problems
}
```

Write the same generator in GDScript with a `RandomNumberGenerator` seeded explicitly and call it from the headless test script (`mpstudio skill technique-picker scripted-events.md`).

```gdscript
# fuzz_invariants.gd
extends Node

func random_script(seed_value: int, length: int = 200) -> Array[Dictionary]:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value
	var cells := [1, 2, 3, 4, 6, 7, 8, 9]
	var events: Array[Dictionary] = []
	var t := 0.0
	for i in length:
		t += float(rng.randi_range(0, 120))
		events.append({ "type": "down" if rng.randf() < 0.5 else "up", "cell": cells[rng.randi() % cells.size()], "t": t, "strength": rng.randf(), "player": rng.randi() % 8, "key": "step", "seq": i })
	return events
```

**Pitfalls.** Fuzzing finds crashes and stuck states, not bad feel. Keep the seed in the failure message.

**Test.** Run many scripts through your rules with `play()` and assert `delivered === script.length` and no invariant problem.

```js
// test/fuzz-invariants.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomScript, checkInvariants } from '../src/fuzz-invariants.js'

test('random scripts are well formed and a sane state passes', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const script = randomScript(seed)
    assert.equal(script.length, 200)
    assert.ok(script.every((e, i) => i === 0 || e.t >= script[i - 1].t))
  }
  assert.deepEqual(checkInvariants({ score: 3, mode: 'play' }), [])
  assert.deepEqual(checkInvariants({ score: -1, mode: 'play' }), ['negative score'])
})
```
