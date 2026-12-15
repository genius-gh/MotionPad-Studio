# Hitstop

Category: impact-and-juice. Source term: Hitstop (and Weight / heft).

**What.** Freeze the two objects involved in a strong hit for a few frames so the hit feels heavy.

**Add when** the game has short, rare, strong hits and a "signature move". **Not when** many hits happen per second, in multi-player games where other players must keep being answered, or anywhere a beat clock runs.

**Starting points.** 2 to 4 frames light, 6 to 10 frames heavy at 60 fps (about 35 to 150 ms). For feet use the light end only, on one or two moments. Do not pause audio or the beat clock.

```js
// src/hitstop.js
export function freeze(entity, now, ms = 50) {
  entity.frozenUntil = Math.max(entity.frozenUntil ?? 0, now + ms)
}
export const isFrozen = (entity, now) => now < (entity.frozenUntil ?? 0)
```

```gdscript
# hitstop.gd
extends Node

# Freezes only the nodes involved; the rest of the game keeps running.
func freeze(nodes: Array[Node], seconds: float = 0.05) -> void:
	for n in nodes:
		n.process_mode = Node.PROCESS_MODE_DISABLED
	await get_tree().create_timer(seconds, true, false, true).timeout
	for n in nodes:
		if is_instance_valid(n):
			n.process_mode = Node.PROCESS_MODE_INHERIT
```

The fourth argument of `create_timer` makes the timer ignore `Engine.time_scale`. Avoid `Engine.time_scale` for hitstop: it slows every player's game.

**Pitfalls.** Steps that arrive during a freeze must still be processed or buffered, never lost. Freezing the whole scene in a multi-player game makes the other players' steps feel unanswered.

**Test.** An entity frozen at t=100 for 50 ms is frozen at 120, not at 150; an event fed during the freeze is still counted.

```js
// test/hitstop.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { freeze, isFrozen } from '../src/hitstop.js'

test('freeze window', () => {
  const e = {}
  freeze(e, 100, 50)
  assert.equal(isFrozen(e, 120), true)
  assert.equal(isFrozen(e, 150), false)
})
```
