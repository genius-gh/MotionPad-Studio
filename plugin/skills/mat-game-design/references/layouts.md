# Layouts in detail

The eight sensing cells are 1 2 3 4 6 7 8 9. Cell 5 is never in a group.

## Presets

| Layout | Seat (player) | Cells by position name |
|---|---|---|
| `full` | 0 | `"1"`: 1, `"2"`: 2, `"3"`: 3, `"4"`: 4, `"6"`: 6, `"7"`: 7, `"8"`: 8, `"9"`: 9 |
| `cross2` | 0 | front 1, left 7, right 3, back 9 (the four corners) |
| `cross2` | 1 | front 2, left 4, right 6, back 8 (the four edges) |
| `pairs4` | 0 | left 1, right 2 |
| `pairs4` | 1 | left 3, right 6 |
| `pairs4` | 2 | left 9, right 8 |
| `pairs4` | 3 | left 7, right 4 |
| `solo8` | 0 to 7 | `step`: one cell each, in cell order 1 2 3 4 6 7 8 9 |

Position names describe the tiles after the players have taken the mat apart and laid out their own group, as the player app's set-up animation shows: a `cross2` group becomes a plus with one tile in front, one behind, one left and one right of the player; a `pairs4` group becomes a left tile and a right tile. They do not describe where the cell sat in the 3 x 3 mat (the first player's `front` is cell 1, a corner). So map actions to position names (`key`), never to cell numbers: `left` moves left, `right` moves right, `front` and `back` take the actions that feel most like forward and backward in this game. Draw the on-screen control hint in the laid-out shape (a plus, a left and right pair), not as a 3 x 3 grid, and never label a tile with its cell number. For a custom layout the author chooses names, arrangement and actions, and keeps the three consistent.

## Pictures

Each picture is the mat before it is taken apart, cells 1 2 3 / 4 5 6 / 7 8 9. Letters show who owns a cell; `.` is cell 5 (no sensor).

```
full (1 player)    cross2 (2)      pairs4 (4)      solo8 (8)
 A A A              A B A           A A B           A B C
 A . A              B . B           D . B           D . E
 A A A              A B A           D C C           F G H
```

`cross2`: group 0 (A) owns the corners 1 3 7 9, group 1 (B) the edges 2 4 6 8. `pairs4`: A has 1 and 2, B has 3 and 6, C has 9 and 8, D has 7 and 4. `solo8`: one cell each in the order 1 2 3 4 6 7 8 9, so the letters run A to H in that order.

## What the game receives

- `MotionPad.layout`: the id in use this session.
- `MotionPad.players`: one entry per seated player: `{ player, group, cells }`. `cells` are that player's physical cells. `player` is the index a game uses for events and arrays: the rank among the seated players, 0-based. `group` is the 0-based index of the layout group the player stands on (A is 0, B is 1, ...), which never changes during a session.
- **Number, colour and shape follow `group`, not `player`.** Seat 2 is the same colour and shape whoever checked in first. A lone player on the second `cross2` group is `player: 0, group: 1`: index your arrays with `player`, and draw them as seat 2 (number `group + 1`, the second colour and shape). Read it as `entry.group ?? entry.player`, because an older host does not send `group`.
- Each event: `player` (the index above, or `null` for a cell nobody owns), `key` (position name, or `null`), `cell` (physical).
- `MotionPad.isHeld("left", 1)`: is player 1's `left` held. `MotionPad.isHeld(4)`: is physical cell 4 held.
- Seats can be fewer than the layout's groups. The cells of an empty seat still send events with `player: null`; ignore them or treat them as shared on purpose.

## Declaring support

In `game.json`:

```json
"pad": {
  "layouts": ["cross2", "pairs4"],
  "players": { "min": 2, "max": 4 },
  "checkin": "host"
}
```

- No `pad`: the game supports only `full`, one player.

### How many players: two fields, two jobs

- `pad.players` `{ "min", "max" }` is how many people the game seats, 1 to 8. This is the declaration that matters: the player app seats between `min` and `max` people from the groups of the chosen layout.
- The top-level `"players"` in `game.json` is an older, coarser list. It holds only the counts `1` and/or `2` (for example `[1]`, `[2]`, `[1, 2]`); the package reader refuses anything else, and `check` reports it as an error. It cannot say 3 or 4.
- For a game that takes 2 to 4 players: `"players": [2]` at the top level, and `"pad": { "layouts": ["pairs4"], "players": { "min": 2, "max": 4 } }`. Rule of thumb for the top-level list (this is Studio's reading; the package format is unchanged): list each of 1 and 2 that lies inside `pad.players`, and when `min` is 3 or more write `[2]`.
- Do not write `[2, 3, 4]`, `4` or `{ "min": 2, "max": 4 }` at the top level: that is the mistake `check` explains.
- `players.min` may not exceed the fewest groups of a declared layout, and `players.max` may not exceed the most. Example: with only `cross2` (two groups), `max` is at most 2.
- `checkin`: `host` (default) lets the player app seat people before the game starts, so `players` is final when the game's first line runs. `game` hands all seats to the game, which then runs its own join screen (see `mpstudio skill technique-picker techniques/join-leave.md`).

## Custom layouts

```json
{ "id": "duel", "groups": [
  { "cells": { "a": 1, "b": 2 } },
  { "cells": { "a": 7, "b": 8 } }
] }
```

- 1 to 8 groups; each group at least one cell.
- A cell is in at most one group, and only sensing cells are allowed.
- Layout id: lowercase letters, digits, `_`, `-`, up to 32 characters, and not a preset name.
- Position names: start with a letter or digit, then letters, digits, `_`, `-`, up to 16 characters, unique inside the group.
- Cells in no group are shared cells (`player: null`). Use them for a shared goal such as a pot everyone can hit.
- Up to eight layouts per game.

## Picking one

| Game idea | Layout |
|---|---|
| One person, whole mat | `full` |
| Two players, each a plus-shaped group, or a two-sided push | `cross2` |
| Four players, each two feet-wide cells (left/right foot or left/right action) | `pairs4` |
| Many players, one cell each, reaction or party games | `solo8` |
| Teams, asymmetric roles (driver and gunner), shared cells | custom |

Always check what the game does with fewer players than the maximum, and with a player count the layout does not fill. Open each declared layout from the addresses `preview` prints; `players=<n>` gives fewer players.
