# Contextual prompt

Category: teaching-in-seconds. Source term: Contextual prompts.

**What.** Show a cell prompt only while its action is possible, near the object it affects.

**Add when** a scene game has actions that are legal only sometimes (a gate, an enemy in range). **Not as** a permanent label: that is the job of `mapping-visible`.

**Starting point.** Appear when the action becomes legal, fade 200 ms after it stops being legal, place above the object so it never covers the action area.

```js
// src/contextual-prompt.js
export function promptsFor(state) {
  const out = []
  if (state.canJump) out.push({ cell: 2, text: 'jump', anchor: 'avatar' })
  if (state.enemyInRange) out.push({ cell: 8, text: 'hit', anchor: 'enemy' })
  return out
}
```

```gdscript
# contextual_prompt.gd
extends Node

func prompts_for(state: Dictionary) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if state.get("can_jump", false):
		out.append({ "cell": 2, "text": "jump", "anchor": "avatar" })
	if state.get("enemy_in_range", false):
		out.append({ "cell": 8, "text": "hit", "anchor": "enemy" })
	return out
```

**Pitfalls.** Prompts that appear and vanish every few frames flicker; add a short hold. Keep text to one word or an icon.

**Test.** For a table of states, the prompt set equals the set of actions the rules would accept in that state.

```js
// test/contextual-prompt.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { promptsFor } from '../src/contextual-prompt.js'

test('only legal actions', () => {
  assert.deepEqual(promptsFor({ canJump: false, enemyInRange: false }), [])
  assert.deepEqual(promptsFor({ canJump: true, enemyInRange: false }).map(p => p.cell), [2])
})
```
