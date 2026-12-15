# Debounce (step chatter)

Category: step-response-and-forgiveness. Source terms: Debounce / throttle. Also covers the mat technique "step chatter".

**What.** One foot can produce a quick `down`, `up`, `down` as it settles. Merge the repeats into one step. Act on the first `down` at once; ignore the repeats.

**Add when** always, at the input edge, once. The runtime already ignores a `down` for a cell that is held; this handles lift-and-replant bounces. **Not** as a delay: never wait to see whether more events follow.

**Starting point.** 40 to 80 ms measured from the last accepted `down` on that cell. Tune on a real mat. In a menu, `MotionPad.setRoute("menu")` makes the runtime merge repeats within a longer interval for you.

```js
// src/debounce.js
export function createDebounce(windowMs = 50) {
  const lastAccepted = new Map()
  return function accept(e) {
    const key = `${e.player ?? 'x'}:${e.cell}`
    const last = lastAccepted.get(key)
    if (last !== undefined && e.t - last < windowMs) return false
    lastAccepted.set(key, e.t)
    return true
  }
}
```

```gdscript
# debounce.gd
extends Node

const WINDOW_MS := 50.0
var _last: Dictionary = {}

func accept(e: Dictionary) -> bool:
	var key := "%s:%s" % [e.get("player"), e["cell"]]
	if _last.has(key) and float(e["t"]) - float(_last[key]) < WINDOW_MS:
		return false
	_last[key] = float(e["t"])
	return true
```

**Pitfalls.** A long window adds visible lag on fast alternating steps. Only `down` is debounced; `up` is not, or a quick lift is lost. Do not extend the window on rejected events, or a chattering foot never gets through.

**Test.** Downs at 0, 20, 60, 200 on one cell with a 50 ms window: accepted at 0, 60, 200.

```js
// test/debounce.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDebounce } from '../src/debounce.js'
import { down } from './helpers.js'

test('chatter merged', () => {
  const accept = createDebounce(50)
  const got = [0, 20, 60, 200].filter(t => accept(down(4, t)))
  assert.deepEqual(got, [0, 60, 200])
})
```
