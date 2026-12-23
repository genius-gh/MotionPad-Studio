# Work that needs each other

Category: many-players-on-one-mat. Mat technique M28.

**What.** What one player makes is what another player needs: one picks, one washes, one packs; or one pumps while the other steers. People start talking because they have to. The price is waiting, so measure how long each player has nothing to do.

**Add when** two or more people play together and the game wants them to talk. **Not when** each should be free to wander off, or people come and go (`empty-seat-helper` softens that).

**Starting points (estimates).** Two or three links. Let about three finished pieces wait between two links, and draw that pile large, so everybody sees who is waiting for whom. Aim for no player being without work for more than about a quarter of a round, or five seconds at a time. Where the meter shows more, first give that player a smaller job that needs nobody (sort, polish, fetch), then change the pace. If a partner never comes, a slower way opens by itself after some seconds.

```js
// src/interdependent-work.js
// Links in a row: each takes from the pile before it and adds to the pile after it.
export function createChain(links, { room = 3 } = {}) {
  const piles = Array(links).fill(0)
  const last = links - 1
  const canWork = i => (i === 0 || piles[i - 1] > 0) && (i === last || piles[i] < room)
  return {
    canWork,   // also decides whether this player's tiles light up
    work(i) {
      if (!canWork(i)) return false
      if (i > 0) piles[i - 1]--
      piles[i]++
      return true
    },
    state() { return { waiting: piles.slice(0, last), done: piles[last] } },
  }
}

// How long each player had nothing to do. Call tick on every rule step with one true or false per player.
export function createIdleMeter(players) {
  let total = 0
  const idle = Array(players).fill(0)
  const run = Array(players).fill(0)
  const longest = Array(players).fill(0)
  return {
    tick(dt, hasWork) {
      total += dt
      for (let p = 0; p < players; p++) {
        run[p] = hasWork[p] ? 0 : run[p] + dt
        if (!hasWork[p]) idle[p] += dt
        longest[p] = Math.max(longest[p], run[p])
      }
    },
    report() { return idle.map((ms, p) => ({ player: p, share: total ? ms / total : 0, longestMs: longest[p] })) },
  }
}
```

```gdscript
# interdependent_work.gd
extends Node

var room := 3
var piles: Array[int] = [0, 0, 0]
var _total := 0.0
var _idle: Array[float] = [0.0, 0.0, 0.0]
var _run: Array[float] = [0.0, 0.0, 0.0]
var _longest: Array[float] = [0.0, 0.0, 0.0]

func can_work(i: int) -> bool:
	return (i == 0 or piles[i - 1] > 0) and (i == piles.size() - 1 or piles[i] < room)

func work(i: int) -> bool:
	if not can_work(i):
		return false
	if i > 0:
		piles[i - 1] -= 1
	piles[i] += 1
	return true

func meter(dt: float, has_work: Array[bool]) -> void:
	_total += dt
	for p in has_work.size():
		_run[p] = 0.0 if has_work[p] else _run[p] + dt
		if not has_work[p]:
			_idle[p] += dt
		_longest[p] = maxf(_longest[p], _run[p])

func idle_share(p: int) -> float:
	return _idle[p] / _total if _total > 0.0 else 0.0

func longest_idle(p: int) -> float:
	return _longest[p]
```

**Pitfalls.** The slowest link sets the pace for all: test with a slow player in each place. Do not ask for two steps in the same instant; let a plate stay down or a door stay open for a while. Watching a partner is not always bad: leave a short wait where the thing being made is worth looking at. The meter counts what the rules know, not boredom; only a real playtest shows that.

**Test.** Play a round with scripted players at each player count, slow and quick, and read the report.

```js
// test/interdependent-work.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createChain, createIdleMeter } from '../src/interdependent-work.js'

// Each player works whenever they can, at best once every paceMs[i].
function round(paceMs, ms = 60000, dt = 100) {
  const chain = createChain(paceMs.length)
  const meter = createIdleMeter(paceMs.length)
  const ready = paceMs.slice()
  for (let t = 0; t < ms; t += dt) {
    paceMs.forEach((pace, i) => { if (t >= ready[i] && chain.work(i)) ready[i] = t + pace })
    // Busy with a piece, or able to start one.
    meter.tick(dt, paceMs.map((_, i) => t < ready[i] || chain.canWork(i)))
  }
  return { chain: chain.state(), idle: meter.report() }
}

test('an even team hardly waits, behind a slow first link the others do', () => {
  const even = round([1000, 1000, 1000])
  assert.ok(even.chain.done > 50)
  assert.ok(even.idle.every(p => p.share < 0.1))
  const slow = round([3000, 1000, 1000])
  assert.equal(slow.idle[0].share, 0)
  assert.ok(slow.idle[1].share > 0.5 && slow.idle[1].longestMs >= 1500)
})

test('a full pile holds the one before it', () => {
  const chain = createChain(2, { room: 2 })
  assert.deepEqual([chain.work(1), chain.work(0), chain.work(0), chain.work(0)], [false, true, true, false])
  assert.equal(chain.work(1), true)
  assert.deepEqual(chain.state(), { waiting: [1], done: 1 })
})
```
