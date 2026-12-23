# Teach by doing

Category: teaching-in-seconds. Source terms: Onboarding, Teach by doing, Progressive disclosure.

**What.** The first screen holds one safe action that a single step triggers, with clear feedback. The game starts when it is done. No paragraph of text; icons and motion. Introduce one rule at a time.

**Add by default. Not as** a text screen or a video: people waiting to start will not read rules. Story text is another matter (`read-with-feet`).

**Starting points.** The first meaningful step within 10 seconds of the screen appearing. Start with whoever steps first; do not wait for everyone. Hold new rules back until the first is used once.

```js
// src/teach-by-doing.js
export function createIntro(promptCells = [2, 4, 6, 8]) {
  let state = 'intro'
  let player = null
  return {
    feed(e) {
      if (e.type !== 'down' || state !== 'intro') return
      if (promptCells.includes(e.cell)) { state = 'play'; player = e.player ?? 0 }
    },
    tick() {},
    state() { return { state, player, prompted: state === 'intro' ? promptCells.slice() : [] } },
  }
}
```

```gdscript
# teach_by_doing.gd
extends Node

signal started(player: int)
var prompt_cells: Array[int] = [2, 4, 6, 8]
var state := "intro"

func feed(e: Dictionary) -> void:
	if state != "intro" or e["type"] != "down":
		return
	if prompt_cells.has(int(e["cell"])):
		state = "play"
		started.emit(int(e.get("player", 0)))
```

**Pitfalls.** Waiting for every player blocks the room. A prompt on cell 5 can never be answered (no sensor). Do not end the intro on the first step anywhere if stray steps are common: require a prompted cell.

**Test.** One step on a prompted cell moves the state to play; a step on cell 5 or an unprompted cell does not.

```js
// test/teach-by-doing.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createIntro } from '../src/teach-by-doing.js'
import { down } from './helpers.js'

test('intro ends on a prompted step', () => {
  const r = createIntro([2, 4, 6, 8])
  r.feed(down(1, 100))
  assert.equal(r.state().state, 'intro')
  r.feed(down(4, 200))
  assert.equal(r.state().state, 'play')
})
```
