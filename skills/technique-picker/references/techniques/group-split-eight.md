# Group split for up to eight players

Category: many-players-on-one-mat. Mat technique M9.

**What.** A fixed way to split the eight sensing cells by player count, with a clear visual per group; when players outnumber what a layout offers, use teams.

**Add when** the game supports three or more players. **Not when** only one or two play.

**Starting points.**

| Players | Layout | Cells each |
|---|---|---|
| 1 | `full` | 8 |
| 2 | `cross2` | 4 |
| 3 or 4 | `pairs4` | 2 (a third seat can be left empty) |
| 5 to 8 | `solo8` | 1 |

With eight players on one cell each the game must be one-cell simple (reaction, call and answer, tag). Draw each player's cell with their colour (`presence-colour-groups`). If you want more players than seats, make teams of two who share a cell and use `turn-taking`.

```js
// src/group-split-eight.js
export function layoutFor(playerCount) {
  if (playerCount <= 1) return 'full'
  if (playerCount === 2) return 'cross2'
  if (playerCount <= 4) return 'pairs4'
  return 'solo8'
}
// Teams alternate by seat so neighbours are opponents: seat 0 and 2 are team 0.
export const teamOf = (seat, teams = 2) => seat % teams
```

```gdscript
# group_split_eight.gd
extends Node

func layout_for(player_count: int) -> String:
	if player_count <= 1:
		return "full"
	if player_count == 2:
		return "cross2"
	if player_count <= 4:
		return "pairs4"
	return "solo8"
```

**Pitfalls.** The host decides the layout at check-in from your `pad.layouts`; declare every layout you handle, and test each. Eight people in a living room need space: say so on the title screen.

**Test.** `layoutFor` for 1 to 8 players; and a playtest per declared layout with the player count you claim.

```js
// test/group-split-eight.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutFor, teamOf } from '../src/group-split-eight.js'

test('layout by count', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8].map(layoutFor), ['full', 'cross2', 'pairs4', 'pairs4', 'solo8', 'solo8'])
  assert.deepEqual([0, 1, 2, 3].map(s => teamOf(s)), [0, 1, 0, 1])
})
```
