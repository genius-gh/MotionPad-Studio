# Camera look-ahead

Category: motion-and-camera. Source term: Camera lead / look-ahead.

**What.** Offset the camera in the direction of travel so players see what is coming.

**Add when** side-scrollers and runners. **Not when** the camera is fixed, or when screen movement could cause motion sickness on a big TV (offer a switch, `accessibility-switches`).

**Starting points.** Lead about one tenth of the half-view width, at the small end of a published range; return to centre when no movement cell is held; smooth the offset with `camera-smoothing`.

```js
// src/look-ahead.js
export const leadTarget = (dir, halfWidth, fraction = 0.1) => dir * halfWidth * fraction
```

```gdscript
# look_ahead.gd
extends Node

func lead_target(dir: float, half_width: float, fraction: float = 0.1) -> float:
	return dir * half_width * fraction
```

**Pitfalls.** The direction flips whenever a different cell is held; low-pass the direction or the camera swings.

**Test.** With no cell held the lead target is 0; with direction -1 it is minus a tenth of the half width.

```js
// test/look-ahead.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { leadTarget } from '../src/look-ahead.js'

test('lead', () => {
  assert.equal(leadTarget(0, 960), 0)
  assert.equal(leadTarget(-1, 960), -96)
})
```
