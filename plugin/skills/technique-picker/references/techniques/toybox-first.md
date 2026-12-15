# Toybox first (core loop)

Category: pacing-and-fun. Source terms: Core loop, Sandbox / toybox, Player agency.

**What.** Before any rules, build only stepping, feedback, and a camera. Stepping around with no goal should already be fun for thirty seconds. Then define the core loop: the ten to thirty second thing that repeats, and make it fun alone.

**Add when** at the start of every game. **Not as** a polish step: if the toybox is dull, rules will not save it.

**Starting points.** Every cell has a visible and audible response; every step visibly changes something (agency); thirty seconds of free play in a playtest produces a smile or a second try.

```js
// src/toybox-first.js
// The whole toybox: every step answers, nothing is judged.
export function createToybox() {
  const reactions = []
  return {
    feed(e) { if (e.type === 'down') reactions.push({ cell: e.cell, player: e.player, t: e.t }) },
    tick() {},
    state() { return { reactions: reactions.slice() } },
  }
}
```

```gdscript
# toybox_first.gd
extends Node

signal reacted(cell: int, player: int)

func feed(e: Dictionary) -> void:
	if e["type"] == "down":
		reacted.emit(int(e["cell"]), int(e.get("player", 0)))
```

**Pitfalls.** Adding score and timers first hides a weak feel. If every cell does the same thing, give them different sounds or colours.

**Test.** A scripted burst of steps on each sensing cell produces exactly one reaction per `down`; then a real playtest: if there is no smile, fix feel before rules.

```js
// test/toybox-first.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createToybox } from '../src/toybox-first.js'
import { down, up } from './helpers.js'

test('one reaction per down', () => {
  const t = createToybox()
  for (const c of [1, 2, 3, 4, 6, 7, 8, 9]) { t.feed(down(c, c * 100)); t.feed(up(c, c * 100 + 50)) }
  assert.equal(t.state().reactions.length, 8)
})
```
