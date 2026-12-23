# Standing on one foot

Category: pacing-and-fun. Mat technique M31.

**What.** Lifting a foot is a clear, funny control: the tile it left is the signal. It is also the easiest way to fall. Keep it short, with both feet down after it, left and right in turn, and check the whole game against those limits.

**Add when** balance is part of the idea. **Never as** the only way: every place that asks for it also takes something a person can do with both feet safe, such as a tap on the same tile, with the same result.

**Starting points (estimates; nobody has measured them on a mat).** At most 3 seconds on one foot, the first time only half of that; then at least 3 seconds on both feet; the other foot next time; in all less than a third of the playing time, about the same for each foot. Longer never earns more. When a player stays up past the limit, end the effect gently and wait until both feet are down before the next one starts. No hopping, turning or reaching to another tile while one foot is up, and players far enough apart not to fall on each other. Suggest a chair back or a wall beside the mat for the first tries.

```js
// src/one-foot-safety.js
// asks: every time the game wants one foot up, in order: { foot: 'left' | 'right', from, to } in ms.
export function checkOneFoot(asks, totalMs, { maxMs = 3000, restMs = 3000, maxShare = 1 / 3 } = {}) {
  const problems = []
  let up = 0
  asks.forEach((a, i) => {
    up += a.to - a.from
    if (a.to - a.from > maxMs) problems.push(`${i}: too long`)
    const before = asks[i - 1]
    if (!before) return
    if (a.from - before.to < restMs) problems.push(`${i}: too soon`)
    if (a.foot === before.foot) problems.push(`${i}: same foot again`)
  })
  if (up > totalMs * maxShare) problems.push('too much in all')
  return problems
}
```

```gdscript
# one_foot_safety.gd
extends Node

const MAX_MS := 3000.0
const REST_MS := 3000.0
const MAX_SHARE := 1.0 / 3.0

## asks: { "foot": "left" or "right", "from": ms, "to": ms }, in order.
func check(asks: Array[Dictionary], total_ms: float) -> Array[String]:
	var problems: Array[String] = []
	var up := 0.0
	for i in asks.size():
		var a := asks[i]
		var length: float = a["to"] - a["from"]
		up += length
		if length > MAX_MS:
			problems.append("%d: too long" % i)
		if i == 0:
			continue
		var before := asks[i - 1]
		if a["from"] - before["to"] < REST_MS:
			problems.append("%d: too soon" % i)
		if a["foot"] == before["foot"]:
			problems.append("%d: same foot again" % i)
	if up > total_ms * MAX_SHARE:
		problems.append("too much in all")
	return problems
```

**Pitfalls.** The mat sees tiles, not balance: a lifted foot and a player who stepped off with one foot look the same. A score for the longest stand makes people hold on until they fall. Sleepy children, older people and anyone in socks on a smooth floor need the other way to play, so offer it before the game starts, not in a menu nobody opens.

**Test.** Run the checker over every level and every player's part; expect an empty list.

```js
// test/one-foot-safety.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkOneFoot } from '../src/one-foot-safety.js'

test('short, rested, left and right in turn', () => {
  const good = [{ foot: 'left', from: 10000, to: 11500 }, { foot: 'right', from: 15000, to: 18000 }]
  assert.deepEqual(checkOneFoot(good, 60000), [])
  const bad = [{ foot: 'left', from: 0, to: 4000 }, { foot: 'left', from: 6000, to: 8000 }]
  assert.deepEqual(checkOneFoot(bad, 10000), ['0: too long', '1: too soon', '1: same foot again', 'too much in all'])
})
```
