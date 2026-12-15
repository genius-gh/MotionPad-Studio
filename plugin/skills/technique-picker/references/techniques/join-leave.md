# Join and leave

Category: many-players-on-one-mat. Mat technique M7.

**What.** Players can arrive or leave during a session. A group is claimed by the first step on one of its cells and released after a quiet period. A mid-round joiner enters without restarting.

**Add when** the layout is `solo8` or a larger custom one, or when `checkin` is `game`. With the default `checkin: "host"` the player app seats everyone first and `MotionPad.players` is final at start; you may still support drop-out.

**Starting points.** Release a seat after 20 seconds without a step in a game that expects steady play (never in a game with long rests). Show claimed groups plainly: a coloured ring and an avatar.

```js
// src/join-leave.js
export function createSeats(seatCount, { idleMs = 20000 } = {}) {
  const lastSeen = Array(seatCount).fill(null)
  return {
    feed(e) {
      if (e.type === 'down' && e.player !== null && e.player < seatCount) lastSeen[e.player] = e.t
    },
    // Returns the seats that have just gone idle.
    tick(t) {
      const gone = []
      lastSeen.forEach((seen, seat) => {
        if (seen !== null && t - seen > idleMs) { lastSeen[seat] = null; gone.push(seat) }
      })
      return gone
    },
    active() { return lastSeen.map((s, i) => (s === null ? -1 : i)).filter(i => i >= 0) },
  }
}
```

```gdscript
# join_leave.gd
extends Node

const IDLE_MS := 20000.0
var _last_seen: Dictionary = {}

func feed(e: Dictionary) -> void:
	if e["type"] == "down" and e.get("player") != null:
		_last_seen[int(e["player"])] = float(e["t"])

func tick(t: float) -> Array[int]:
	var gone: Array[int] = []
	for seat in _last_seen.keys():
		if t - float(_last_seen[seat]) > IDLE_MS:
			gone.append(seat)
	for seat in gone:
		_last_seen.erase(seat)
	return gone
```

**Pitfalls.** Release must not punish: a player who stepped off for water should rejoin on their next step. Cells of an empty seat still send events with `player: null`; do not treat them as a new player.

**Test.** Seat 2 steps at 0, again at 5 s, then nothing: gone at 25.1 s, not before; a step at 30 s brings it back.

```js
// test/join-leave.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSeats } from '../src/join-leave.js'
import { down } from './helpers.js'

test('idle release and rejoin', () => {
  const s = createSeats(4, { idleMs: 20000 })
  s.feed(down(1, 0, { player: 2 })); s.feed(down(1, 5000, { player: 2 }))
  assert.deepEqual(s.tick(25000), [])
  assert.deepEqual(s.tick(25100), [2])
  s.feed(down(1, 30000, { player: 2 }))
  assert.deepEqual(s.active(), [2])
})
```
