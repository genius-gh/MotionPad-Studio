# Avoid hitches

Category: performance-on-phones. Source terms: Hitches, Shader precompilation, Memory pools, Time slicing.

**What.** A single long frame is worse than a low average. Remove the causes: shader and material compilation on first use, object creation in the frame loop, garbage collection, and big one-frame jobs.

**Add when** something appears, loads or is built for the first time in the middle of play. **Not as** a premature micro-optimisation: measure first (`frame-budget`).

**Starting points.** Warm up every shader and material during the loading screen before calling `MotionPad.ready()` (draw each effect once off-screen). Pool particles, popups, and projectiles. Spread expensive work (path finding, spawning) over several frames.

```js
// src/avoid-hitches.js
export function createPool(make, reset, size = 32) {
  const free = Array.from({ length: size }, make)
  return {
    take() { return free.pop() ?? make() },
    give(item) { reset(item); free.push(item) },
    size() { return free.length },
  }
}
// Runs at most `budgetMs` of queued work each frame.
export function createSlicer(budgetMs = 4, now = () => performance.now()) {
  const jobs = []
  return {
    add(fn) { jobs.push(fn) },
    run() { const end = now() + budgetMs; while (jobs.length && now() < end) jobs.shift()() },
    pending() { return jobs.length },
  }
}
```

```gdscript
# avoid_hitches.gd
extends Node

var _free: Array[Node] = []

func take(scene: PackedScene) -> Node:
	var n: Node = _free.pop_back() if not _free.is_empty() else scene.instantiate()
	n.set_process(true)
	return n

func give(n: Node) -> void:
	n.set_process(false)
	_free.append(n)
```

In Godot also keep the first use of every shader out of play: show each material once on a hidden node during loading.

**Pitfalls.** A pool that never shrinks leaks memory over long sessions; cap it. Pooled objects must be fully reset.

**Test.** Scripted first use of each effect, recording the worst frame (`frame-budget`'s p99 and the maximum); the first use must not be the worst frame.

```js
// test/avoid-hitches.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createPool, createSlicer } from '../src/avoid-hitches.js'

test('pool reuses', () => {
  let made = 0
  const pool = createPool(() => ({ id: ++made }), () => {}, 2)
  const a = pool.take(); pool.take(); pool.give(a)
  assert.equal(pool.take().id, a.id)
  assert.equal(made, 2)
})

test('slicer stops at budget', () => {
  let t = 0
  const s = createSlicer(3, () => t)
  let ran = 0
  for (let i = 0; i < 10; i++) s.add(() => { ran++; t += 1 })
  s.run()
  assert.equal(ran, 3)
  assert.equal(s.pending(), 7)
})
```
