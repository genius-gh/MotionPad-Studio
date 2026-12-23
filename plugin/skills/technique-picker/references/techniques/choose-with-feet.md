# Choosing with feet

Category: whole-journey. Source term: Meaningful choice. Mat technique M21.

**What.** A choice inside the game (an answer, a path, a gift) made with a step. Light choices take one step; a choice that cannot be taken back takes a hold with a filling ring.

**Add when** the player decides something that the game remembers. **Not for** menus: `mpstudio skill mat-game-design menus.md` covers those.

**Starting points (estimates).** Two or three options, each on a tile of the chooser's own seat, drawn where that tile lies. Nothing is taken for the first 600 ms, so the step that ended the dialogue does not also answer it. Holding takes 1.2 seconds; letting go cancels. With several players the one whose talk it is answers; after about ten seconds anyone may. A choice is worth having when the game shows later that it noticed: a line of dialogue, a flag on a house. With one tile per seat nobody can point at an option: let the group vote by who stands where, or let the screen be touched.

```js
// src/choose-with-feet.js
// options: { left: 'keep', right: 'give' }, by position name (the event's `key`).
export function createChoice(options, { owner = null, important = false, holdMs = 1200, guardMs = 600, ownerWaitMs = 10000 } = {}) {
  let since = null
  let held = null // { key, player, t }
  let picked = null
  const may = (player, t) => owner === null || player === owner || t - since >= ownerWaitMs
  return {
    feed(e) {
      if (since === null) since = e.t
      if (picked !== null || !(e.key in options)) return
      if (e.type === 'up') { if (held && held.key === e.key && held.player === e.player) held = null; return }
      if (e.t - since < guardMs || !may(e.player, e.t)) return
      if (important) held = { key: e.key, player: e.player, t: e.t }
      else picked = options[e.key]
    },
    tick(t) {
      if (since === null) since = t
      if (picked === null && held && t - held.t >= holdMs) picked = options[held.key]
    },
    state(t) { return { picked, holding: held?.key ?? null, ring: held ? Math.min(1, (t - held.t) / holdMs) : 0 } },
  }
}
```

```gdscript
# choose_with_feet.gd
extends Node

var options := {}  # position name -> answer
var important := false
var picked = null
var _since := -1.0
var _held := ""
var _held_at := 0.0

func feed(e: Dictionary) -> void:
	if _since < 0.0:
		_since = e["t"]
	if picked != null or not options.has(e["key"]):
		return
	if e["type"] == "up":
		if _held == e["key"]:
			_held = ""
		return
	if e["t"] - _since < 600.0:
		return
	if important:
		_held = e["key"]
		_held_at = e["t"]
	else:
		picked = options[e["key"]]

func tick(t: float) -> void:
	if _since < 0.0:
		_since = t
	if picked == null and _held != "" and t - _held_at >= 1200.0:
		picked = options[_held]
```

**Pitfalls.** The host releases held cells before a pause, so a hold ends there; do not treat that release as an answer. Never put the option that loses something on the tile people were just walking with. A choice with one right answer is a quiz, not a choice: say so by its look.

**Test.** An early step answers nothing, a light choice takes one step, an important one only a full hold, and another player has to wait.

```js
// test/choose-with-feet.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createChoice } from '../src/choose-with-feet.js'

const ev = (type, key, t, player = 0) => ({ type, key, t, player, cell: 0 })
const options = { left: 'keep', right: 'give' }

test('light: one step, but not the step that is still walking', () => {
  const c = createChoice(options)
  c.tick(0)
  c.feed(ev('down', 'left', 200))
  assert.equal(c.state(200).picked, null)
  c.feed(ev('down', 'right', 900))
  assert.equal(c.state(900).picked, 'give')
})

test('important: a full hold', () => {
  const c = createChoice(options, { important: true })
  c.tick(0)
  c.feed(ev('down', 'right', 1000))
  c.feed(ev('up', 'right', 1500))
  c.tick(3000)
  assert.equal(c.state(3000).picked, null)
  c.feed(ev('down', 'left', 4000))
  c.tick(5200)
  assert.equal(c.state(5200).picked, 'keep')
})

test('the owner answers first', () => {
  const c = createChoice(options, { owner: 0 })
  c.tick(0)
  c.feed(ev('down', 'left', 2000, 1))
  assert.equal(c.state(2000).picked, null)
  c.feed(ev('down', 'left', 11000, 1))
  assert.equal(c.state(11000).picked, 'keep')
})
```
