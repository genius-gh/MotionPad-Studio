# Strength floor

Category: step-response-and-forgiveness. Source term: Dead zones / response curves.

**What.** Ignore `down` events whose `strength` is below a floor, so brushes, shuffles, and stray touches do not count.

**Add when** false triggers show up in playtests. **Not when** nothing is misfiring: children and light people produce low strengths, and a floor excludes them.

**Starting point.** Do not hard-code a number without data. Log the strengths of deliberate steps in a playtest (`MotionPad.on("down", e => console.log(e.strength))` in preview, or the phone-as-sensor preview) and set the floor below the lowest deliberate one. Start with a very low floor and a per-game override.

```js
// src/strength-floor.js
export const accept = (e, floor = 0.15) => e.strength >= floor
```

```gdscript
# strength_floor.gd
extends Node

@export var floor_value: float = 0.15

func accept(e: Dictionary) -> bool:
	return float(e["strength"]) >= floor_value
```

**Pitfalls.** The keyboard always sends strength 1, so the floor is invisible on a computer. Apply it to `down` only; always let an `up` through, or cells stick.

**Test.** Feed strengths 0.05, 0.1, 0.2, 1.0 with floor 0.15: the last two pass.

```js
// test/strength-floor.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { accept } from '../src/strength-floor.js'

test('floor', () => {
  const passed = [0.05, 0.1, 0.2, 1].filter(s => accept({ strength: s }, 0.15))
  assert.deepEqual(passed, [0.2, 1])
})
```
