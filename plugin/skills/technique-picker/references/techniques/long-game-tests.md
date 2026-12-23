# Testing a long game

Category: whole-journey. Mat technique M27.

**What.** A scripted player goes from the first screen to the end, and on the way the game is saved, thrown away and loaded again. It finds what nobody notices in the first chapter: a goal that cannot be reached, a save that loses an item, a stretch where nothing happens.

**Add when** the game has more than one chapter or keeps progress. **Not instead of** people: it says that the story can be finished, not that anyone enjoys it (`real-playtest`).

**Starting points.** Run it after every change to the rules or the story; without drawing, a whole game takes seconds. Reload at every stop and also at odd moments. Play once in each language when the text drives the pace. With people, do not ask for the whole game: watch the start, one middle chapter opened from the chapter list, and one return after a day.

```js
// src/long-game-tests.js
// create(saved) returns the rules (feed, tick, state, plus save()); state() has `progress` (a number that
// only grows) and `done`. player(state, t) returns the next event or null: the simplest player that knows the goal.
export function playThrough(create, player, { stepMs = 100, reloadEveryMs = 30000, limitMs = 3600000 } = {}) {
  let game = create(null)
  let t = 0
  let best = -Infinity
  let since = 0
  let longestQuietMs = 0
  let reloads = 0
  while (t < limitMs) {
    t += stepMs
    const e = player(game.state(), t)
    if (e) game.feed({ ...e, t })
    game.tick(t)
    const { progress, done } = game.state()
    if (progress > best) { best = progress; since = t }
    longestQuietMs = Math.max(longestQuietMs, t - since)
    if (done) return { done: true, t, longestQuietMs, reloads, lost: null }
    if (t % reloadEveryMs === 0) {
      // Through text, as a real save goes.
      game = create(JSON.parse(JSON.stringify(game.save())))
      reloads++
      const back = game.state().progress
      if (back < progress) return { done: false, t, longestQuietMs, reloads, lost: { from: progress, to: back } }
    }
  }
  return { done: false, t, longestQuietMs, reloads, lost: null }
}
```

```gdscript
# long_game_tests.gd
extends Node

# create: Callable(saved) -> rules with feed(), tick(), state(), save_data(); player: Callable(state, t) -> event or {}
func play_through(create: Callable, player: Callable, limit_ms := 3600000.0) -> Dictionary:
	var game = create.call({})
	var t := 0.0
	while t < limit_ms:
		t += 100.0
		var e: Dictionary = player.call(game.state(), t)
		if not e.is_empty():
			e["t"] = t
			game.feed(e)
		game.tick(t)
		if game.state()["done"]:
			return { "done": true, "t": t }
		if fmod(t, 30000.0) == 0.0:
			game = create.call(JSON.parse_string(JSON.stringify(game.save_data())))
	return { "done": false, "t": t }
```

**Pitfalls.** A scripted player that reads the answers proves little about hints: run a second one that walks at random and must be rescued by `stuck-help`. If only a part is rebuilt after loading, `progress` counts finished parts, not steps. JSON turns whole numbers into floats in Godot: convert them when reading.

**Test.** A small game is finished across reloads; one whose save forgets something is caught.

```js
// test/long-game-tests.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { playThrough } from '../src/long-game-tests.js'

const story = ({ forgets }) => (saved) => {
  let steps = saved?.steps ?? 0
  return {
    feed(e) { if (e.type === 'down') steps++ },
    tick() {},
    state: () => ({ progress: steps, done: steps >= 500 }),
    save: () => ({ steps: forgets ? 0 : steps }),
  }
}
const walker = (state, t) => (t % 500 === 0 ? { type: 'down', cell: 2, player: 0, key: 'front' } : null)

test('reaches the end across reloads', () => {
  const r = playThrough(story({ forgets: false }), walker)
  assert.equal(r.done, true)
  assert.ok(r.reloads >= 5)
  assert.ok(r.longestQuietMs <= 500)
})

test('finds a save that loses progress, and a story that cannot end', () => {
  assert.equal(playThrough(story({ forgets: true }), walker).lost.to, 0)
  assert.equal(playThrough(story({ forgets: false }), () => null, { limitMs: 60000 }).done, false)
})
```
