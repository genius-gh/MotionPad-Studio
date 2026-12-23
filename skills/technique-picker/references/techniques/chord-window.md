# Chord window

Category: step-response-and-forgiveness. Mat technique M3.

**What.** A two-foot step, or two players, can land within a few tens of milliseconds of each other. Decide on purpose whether that is one combined action (a chord) or two independent steps.

**Add when** a game rewards stepping two cells together (a charged jump, a confirm) or when two players must act together. **Not when** every cell is independent.

**Starting points (estimates).** Two ways to say "both", and either one counts. The feet land within 80 to 120 ms of each other, whether or not the first has lifted by then. Or the second foot comes late, and then both tiles stay held for a moment, about 150 ms: that is somebody who puts one foot down and then the other. Turn the second way off (`heldMs: null`) when players walk by alternating the two tiles, because slow walkers have both feet down between steps; when standing on both is the resting position; or when holding both means something else. Wait for the second cell only if the first has no meaning alone; otherwise act on the first at once and upgrade when the second arrives. For two tiles per player use one adjacent `pairs4` pair (1 and 2, 3 and 6, 9 and 8, 7 and 4), keyed by `e.player` and the position names, never two cells that are not next to each other (`mat-game-design`).

```js
// src/chord-window.js
export function createChord({ windowMs = 100, heldMs = 150, wanted = [1, 2] } = {}) {
  const downs = new Map()   // cell -> t of its last down; kept after up, so a quick lift still counts
  const held = new Set()
  const chord = t => { downs.clear(); return { chord: wanted.slice(), t } }
  return {
    feed(e) {
      if (!wanted.includes(e.cell)) return null
      if (e.type !== 'down') { held.delete(e.cell); return null }
      held.add(e.cell)
      downs.set(e.cell, e.t)
      if (downs.size < wanted.length) return null
      const times = [...downs.values()]
      return Math.max(...times) - Math.min(...times) <= windowMs ? chord(e.t) : null
    },
    // Call on every rule step: the late second foot counts once both tiles have stayed held.
    tick(t) {
      if (heldMs === null || held.size < wanted.length || downs.size < wanted.length) return null
      return t - Math.max(...downs.values()) >= heldMs ? chord(t) : null
    },
  }
}
```

```gdscript
# chord_window.gd
extends Node

const WINDOW_MS := 100.0
@export var held_ms := 150.0  # -1 turns the held-together way off
@export var wanted: Array[int] = [1, 2]
var _downs: Dictionary = {}
var _held: Dictionary = {}

func feed(e: Dictionary) -> bool:
	var cell: int = e["cell"]
	if not wanted.has(cell):
		return false
	if e["type"] == "up":
		_held.erase(cell)
		return false
	_held[cell] = true
	_downs[cell] = float(e["t"])
	if _downs.size() < wanted.size() or _downs.values().max() - _downs.values().min() > WINDOW_MS:
		return false
	_downs.clear()
	return true

func tick(t: float) -> bool:
	if held_ms < 0.0 or _held.size() < wanted.size() or _downs.size() < wanted.size():
		return false
	if t - _downs.values().max() < held_ms:
		return false
	_downs.clear()
	return true
```

**Pitfalls.** Two players pressing at once may not be a chord; key the chord to one player's cells (`e.player`). The last `down` of each cell is kept after its `up`, so only the time between the two downs decides; a chord clears them, so the next chord needs two new downs and standing on both does not repeat it.

In a `playtest --shots` script, `{ "cells": [1, 2] }` puts both feet down together. For the second way, let the second foot come late: `{ "down": [1] }, { "wait": 300 }, { "down": [2] }, { "wait": 300 }, { "up": [1, 2] }`. A tile can be named by its player instead, `{ "player": 0, "key": "left" }`, so the script fits the layout (`mpstudio skill playtest-and-check`).

**Test.** Down 1 at 0, up 1 at 20, down 2 at 60: chord. Down 1 at 1000, down 2 at 1300: a chord only when both stay down until 1450; not when a foot lifts before, and not when the held way is off.

```js
// test/chord-window.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createChord } from '../src/chord-window.js'
import { down, up } from './helpers.js'

test('two landings close together', () => {
  const c = createChord()
  assert.equal(c.feed(down(1, 0)), null)
  c.feed(up(1, 20))
  assert.deepEqual(c.feed(down(2, 60)), { chord: [1, 2], t: 60 })
  c.feed(down(1, 90))
  assert.equal(c.tick(1000), null)   // one new down is not a new chord
})

test('a late second foot counts once both have stayed down', () => {
  const late = options => {
    const c = createChord(options)
    c.feed(down(1, 1000))
    assert.equal(c.feed(down(2, 1300)), null)
    return c
  }
  const c = late()
  assert.equal(c.tick(1449), null)
  assert.ok(c.tick(1450))
  assert.equal(c.tick(2000), null)   // standing there does not repeat it
  const walking = late()
  walking.feed(up(1, 1400))          // a change of feet, not a chord
  assert.equal(walking.tick(1600), null)
  assert.equal(late({ heldMs: null }).tick(9000), null)
})
```
