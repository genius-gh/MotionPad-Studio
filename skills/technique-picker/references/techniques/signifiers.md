# Signifiers on cells

Category: teaching-in-seconds. Source terms: Signifiers, Affordance.

**What.** Cells that respond right now glow or pulse; cells that do not are dim. One consistent colour means "step here".

**Add when** the cells are drawn on the screen and only some of them answer now, in play or in a menu. **Not as** colour alone (`silhouette-colours`).

**Starting point.** A slow pulse (about one per second) on live cells; a clearly dimmer, desaturated look on the rest. Do not flash faster than three times per second (`flicker-stability`).

```js
// src/signifiers.js
// The set drawn lit must equal the set the rules would accept. Derive both from one function.
export function acceptedCells(state) {
  if (state.mode === 'intro') return [2, 4, 6, 8]
  if (state.mode === 'play') return state.targets.map(t => t.cell)
  return []
}
```

```gdscript
# signifiers.gd
extends Node

func accepted_cells(state: Dictionary) -> Array[int]:
	var out: Array[int] = []
	if state["mode"] == "intro":
		out.assign([2, 4, 6, 8])
	elif state["mode"] == "play":
		for t in state["targets"]:
			out.append(int(t["cell"]))
	return out
```

**Pitfalls.** If the drawing and the rules disagree, players learn to distrust the screen. Never light a cell that does nothing; never light cell 5 as a target.

**Test.** At every state, the lit set equals the accepted set. Drive both from `acceptedCells` and assert the rules ignore a step on any other cell.

```js
// test/signifiers.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { acceptedCells } from '../src/signifiers.js'

test('lit equals accepted', () => {
  assert.deepEqual(acceptedCells({ mode: 'play', targets: [{ cell: 3 }, { cell: 7 }] }), [3, 7])
  assert.deepEqual(acceptedCells({ mode: 'over' }), [])
  assert.ok(!acceptedCells({ mode: 'intro' }).includes(5))
})
```
