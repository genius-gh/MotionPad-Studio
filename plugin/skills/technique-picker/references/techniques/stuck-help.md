# Help when stuck

Category: whole-journey. Mat technique M24.

**What.** A player who makes no progress gets help that grows step by step, can undo a wrong move, and can always go on. Nobody stands on a mat in front of others not knowing what to do.

**Add when** there are puzzles, searches or a story that waits for the player. **Not when** a failed round simply starts again.

**Starting points (estimates).** After 45 seconds without progress, show the goal again and glow what matters. After 90, say what to do. After 150, offer to do it. Count only the time the player could act: not reading, not paused. Let a player ask for the next help at any time. Take back at least the last ten moves with one step, and give a way to start the puzzle over. Do not count or shame the help used.

```js
// src/stuck-help.js
export function createHelp(levelsMs = [45000, 90000, 150000]) {
  let quiet = 0
  let asked = 0
  return {
    progress() { quiet = 0; asked = 0 },
    ask() { asked = Math.min(levelsMs.length, this.level() + 1) },
    // canAct: false while reading, watching or paused.
    tick(dtMs, canAct = true) { if (canAct) quiet += dtMs; return this.level() },
    level() { return Math.max(asked, levelsMs.filter(ms => quiet >= ms).length) },
  }
}

// States are plain data; each is copied, so the game may go on changing its own.
export function createUndo(limit = 50) {
  const past = []
  return {
    before(state) { past.push(structuredClone(state)); if (past.length > limit) past.shift() },
    undo(current) { return past.length ? past.pop() : current },
    size: () => past.length,
  }
}
```

```gdscript
# stuck_help.gd
extends Node

var levels_ms: Array[float] = [45000.0, 90000.0, 150000.0]
var _quiet := 0.0
var _past: Array[Dictionary] = []

func progress() -> void:
	_quiet = 0.0

func tick(dt_ms: float, can_act := true) -> int:
	if can_act:
		_quiet += dt_ms
	return levels_ms.filter(func(ms): return _quiet >= ms).size()

func before(state: Dictionary) -> void:
	_past.append(state.duplicate(true))
	if _past.size() > 50:
		_past.pop_front()

func undo(current: Dictionary) -> Dictionary:
	return current if _past.is_empty() else _past.pop_back()
```

**Pitfalls.** Walking around is not progress, but it is not being lost either: reset the clock on real progress, and keep the first help gentle. A puzzle that can reach a dead end must notice it and offer the restart itself. Help that solves the best moment of the game for the player is a loss: make the last level an offer, not automatic.

**Test.** Help comes in order, waits while reading, comes early when asked, and ends with progress; undo gives back the earlier state.

```js
// test/stuck-help.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHelp, createUndo } from '../src/stuck-help.js'

test('help grows, pauses while reading, and resets', () => {
  const h = createHelp()
  assert.equal(h.tick(44000), 0)
  assert.equal(h.tick(60000, false), 0)
  assert.equal(h.tick(1000), 1)
  h.ask()
  assert.equal(h.level(), 2)
  assert.equal(h.tick(200000), 3)
  h.progress()
  assert.equal(h.tick(1000), 0)
})

test('undo returns copies, and nothing happens at the start', () => {
  const u = createUndo(2)
  const s = { box: { x: 1 } }
  assert.equal(u.undo(s), s)
  u.before(s); s.box.x = 2
  u.before(s); s.box.x = 3
  assert.deepEqual(u.undo(s), { box: { x: 2 } })
  assert.deepEqual(u.undo(s), { box: { x: 1 } })
})
```
