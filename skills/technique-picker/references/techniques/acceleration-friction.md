# Acceleration and friction

Category: motion-and-camera. Source terms: Acceleration curves, Deceleration / friction, Momentum preservation.

**What.** Ramp speed up while a movement cell is held and glide to a stop after it is released. A short tap is a small nudge, a held foot is a run, and alternating feet blend into one continuous gait.

**Add when** a scene moves because of cells. **Not when** movement is stepped from cell to cell.

**Starting points (estimates).** 0.2 to 0.4 s to top speed, 0.15 to 0.3 s to stop. Thumb action games use 0.05 to 0.15 s. Do not zero speed on state changes.

```js
// src/acceleration-friction.js
export function createMover({ maxSpeed = 400, upMs = 300, downMs = 250 } = {}) {
  let speed = 0
  let pos = 0
  let dir = 0
  let facing = 1
  return {
    setDir(d) { dir = d; if (d !== 0) facing = d },
    tick(dtMs) {
      const rate = maxSpeed / (dir !== 0 ? upMs : downMs)
      speed = dir !== 0 ? Math.min(maxSpeed, speed + rate * dtMs) : Math.max(0, speed - rate * dtMs)
      pos += facing * speed * dtMs / 1000
    },
    state() { return { speed, pos } },
  }
}
```

```gdscript
# acceleration_friction.gd
extends Node

@export var max_speed := 400.0
@export var up_ms := 300.0
@export var down_ms := 250.0
var speed := 0.0
var dir := 0.0
var facing := 1.0

func step(dt_ms: float) -> float:
	if dir != 0.0:
		facing = dir
	var rate := max_speed / (up_ms if dir != 0.0 else down_ms)
	speed = minf(max_speed, speed + rate * dt_ms) if dir != 0.0 else maxf(0.0, speed - rate * dt_ms)
	return facing * speed * dt_ms / 1000.0
```

**Pitfalls.** Too slow a ramp and a short tap does nothing; too fast and the avatar is twitchy. Two feet alternating leave short gaps with no cell held, so the glide time must be longer than that gap.

**Test.** A 100 ms tap moves a small, visible distance; a 1 s hold reaches top speed; alternating two cells with 120 ms gaps never drops below a third of top speed.

```js
// test/acceleration-friction.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMover } from '../src/acceleration-friction.js'

const run = (m, ms, dir) => { m.setDir(dir); for (let t = 0; t < ms; t += 10) m.tick(10) }

test('tap, hold, alternate', () => {
  const tap = createMover()
  run(tap, 100, 1); run(tap, 600, 0)
  assert.ok(tap.state().pos > 5 && tap.state().pos < 60)
  const hold = createMover()
  run(hold, 1000, 1)
  assert.equal(hold.state().speed, 400)
  const gait = createMover()
  let min = Infinity
  run(gait, 1000, 1)
  for (let i = 0; i < 4; i++) { run(gait, 120, 0); min = Math.min(min, gait.state().speed); run(gait, 280, 1) }
  assert.ok(min > 400 / 3)
})
```
