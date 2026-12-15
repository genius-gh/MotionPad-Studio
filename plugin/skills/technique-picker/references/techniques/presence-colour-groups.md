# Presence and colour groups

Category: many-players-on-one-mat. Source terms: Social presence, Gestalt principles.

**What.** Each player's group of cells has its own colour and shape. Stepping shows that colour at the cell and on the avatar, so everyone sees who did what.

**Add when** two or more players share the mat. **Not when** one person plays.

**Starting points.** A palette of eight colours that stay distinct for common colour-vision differences, each paired with a shape (see `silhouette-colours`). Read `MotionPad.players` for the seats and their cells; read `e.player` on each event.

```js
// src/presence-colour-groups.js
export const PALETTE = ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4', '#ec4899', '#94a3b8']

// players: MotionPad.players, an array of { player, cells }.
export function cellOwners(players) {
  const owner = {}
  for (const p of players) for (const c of p.cells) owner[c] = p.player
  return owner
}
export const colourOf = player => (player === null || player === undefined ? '#ffffff' : PALETTE[player % PALETTE.length])
```

```gdscript
# presence_colour_groups.gd
extends Node

const PALETTE: Array[Color] = [
	Color("3b82f6"), Color("ef4444"), Color("22c55e"), Color("f59e0b"),
	Color("a855f7"), Color("06b6d4"), Color("ec4899"), Color("94a3b8"),
]

func colour_of(player: int) -> Color:
	if player < 0:
		return Color.WHITE
	return PALETTE[player % PALETTE.size()]
```

In Godot, `e.player` is `null` for a shared cell, and `int(null)` fails; test `e.player == null` through the JavaScript object before converting (see `godot-game`).

**Pitfalls.** Shared cells (`player: null`) need a neutral look and an explicit rule. A colour alone fails for colour-blind players.

**Test.** For each layout the game declares, every cell the rules accept has exactly one owner or is shared by design.

```js
// test/presence-colour-groups.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { cellOwners, colourOf } from '../src/presence-colour-groups.js'

test('cross2 owners', () => {
  const players = [{ player: 0, cells: [1, 3, 7, 9] }, { player: 1, cells: [2, 4, 6, 8] }]
  const owner = cellOwners(players)
  assert.deepEqual(Object.keys(owner).map(Number).sort(), [1, 2, 3, 4, 6, 7, 8, 9])
  assert.notEqual(colourOf(0), colourOf(1))
})
```
