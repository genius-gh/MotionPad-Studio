# Telegraphing

Category: readability-from-distance. Source term: Telegraphing.

**What.** Warn before every hazard with an unmistakable mark and a countdown look, long enough for a person to shift weight and move a foot.

**Add when** anything attacks, falls, or changes on a timer. **Not as** a warning that also covers the target cell.

**Starting points (estimates).** Visual reaction takes about 200 to 250 ms, so the warning must be much longer for feet: about 600 ms for a cell the player already stands next to, 1 s for a neighbouring cell, up to about 1.4 s for the far corner. Compute it from the distance (`mat-edge-safety`) instead of using one value for all.

```js
// src/telegraphing.js
export function warningMs(fromCell, toCell, { base = 600, perCell = 400 } = {}) {
  const dx = Math.abs(((fromCell - 1) % 3) - ((toCell - 1) % 3))
  const dy = Math.abs(Math.floor((fromCell - 1) / 3) - Math.floor((toCell - 1) / 3))
  return base + perCell * Math.max(dx, dy)
}
// A hazard on `cell` lands at hitT; the player is safe if they are not on it at hitT.
export const hits = (playerCellsHeldAt, hitT, cell) => playerCellsHeldAt(hitT).includes(cell)
```

```gdscript
# telegraphing.gd
extends Node

func warning_ms(from_cell: int, to_cell: int) -> float:
	var dx := absi((from_cell - 1) % 3 - (to_cell - 1) % 3)
	var dy := absi(int((from_cell - 1) / 3) - int((to_cell - 1) / 3))
	return 600.0 + 400.0 * float(maxi(dx, dy))
```

**Pitfalls.** Warnings that start and end on the same visual as the safe state are invisible. Mark the danger cell and the safe cells differently, and make the countdown visible (a fill, a ring). Never tie a warning to sound alone.

**Test.** A scripted foot arrives exactly at the warning end (the step lands at `warning`): the player is safe without needing perfect timing.

```js
// test/telegraphing.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { warningMs } from '../src/telegraphing.js'

test('warning grows with distance', () => {
  assert.equal(warningMs(5, 5), 600)
  assert.equal(warningMs(1, 2), 1000)
  assert.equal(warningMs(1, 9), 1400)
  assert.ok(warningMs(1, 9) > 4 * 250)
})
```
