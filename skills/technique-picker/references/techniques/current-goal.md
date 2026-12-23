# Current goal

Category: whole-journey. Source terms: Wayfinding, Golden path, Minimap / compass. Mat technique M19.

**What.** One short line, always on screen, says what to do now, and the game can point the way. A player who looked down at the mat, talked to someone or came back after a week still knows what they were doing.

**Add when** the player moves through a place or a story with more than one thing to do. **Not when** the goal is the screen itself (hit the lit tile), or wandering is the point: then offer ideas, not orders.

**Starting points.** One goal at a time, at most about eight words, naming a thing that can be seen: "Bring the letter to the lighthouse". Show direction by something in the world first (a lit window, a road, smoke), an arrow at the screen's edge second. A small map works only when it is a picture of a few places, not a scaled plan. Keep the line legible from the mat (`legibility-safe-area`).

```js
// src/current-goal.js
// goals: [{ id, needs?: [ids], at?: { x, y } }]. The first one that is open and not done is the current one.
export function createGoals(goals) {
  const done = new Set()
  return {
    complete(id) { if (goals.some(g => g.id === id)) done.add(id) },
    current() { return goals.find(g => !done.has(g.id) && (g.needs ?? []).every(n => done.has(n))) ?? null },
    done: () => [...done],
  }
}

// Which way the goal lies, in the position names of a four-tile seat. y grows toward the back.
export function wayTo(from, to, near = 1) {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.hypot(dx, dy) <= near) return 'here'
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? 'right' : 'left'
  return dy > 0 ? 'back' : 'front'
}
```

```gdscript
# current_goal.gd
extends Node

func way_to(from: Vector2, to: Vector2, near := 1.0) -> String:
	var d := to - from
	if d.length() <= near:
		return "here"
	if absf(d.x) > absf(d.y):
		return "right" if d.x > 0.0 else "left"
	return "back" if d.y > 0.0 else "front"
```

**Pitfalls.** The straight direction may lead into a wall: when the place has walls, point along the path. An arrow that is always on turns exploring into following: let it come when asked for or after a quiet spell (`stuck-help`). Goals done out of order must not break the line, so finish them by id, not by counting.

**Test.** Goals open in order of what they need, one finished early is skipped, and the direction matches the tiles.

```js
// test/current-goal.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGoals, wayTo } from '../src/current-goal.js'

test('the next open goal, also when one was done early', () => {
  const g = createGoals([{ id: 'letter' }, { id: 'key' }, { id: 'tower', needs: ['letter', 'key'] }])
  assert.equal(g.current().id, 'letter')
  g.complete('key')
  assert.equal(g.current().id, 'letter')
  g.complete('letter')
  assert.equal(g.current().id, 'tower')
  g.complete('tower')
  assert.equal(g.current(), null)
})

test('direction in tile names', () => {
  assert.equal(wayTo({ x: 0, y: 0 }, { x: 5, y: 1 }), 'right')
  assert.equal(wayTo({ x: 0, y: 0 }, { x: 1, y: -6 }), 'front')
  assert.equal(wayTo({ x: 0, y: 0 }, { x: 0, y: 1 }), 'here')
})
```
