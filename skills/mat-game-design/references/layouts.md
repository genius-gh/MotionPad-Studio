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

Position names describe the tiles after the players have taken the mat apart and laid out their own group, as the player app's set-up animation shows: a `cross2` group becomes a plus with one tile in front, one behind, one left and one right of the player; a `pairs4` group becomes a left tile and a right tile. They do not describe where the cell sat in the 3 x 3 mat (the first player's `front` is cell 1, a corner). So map actions to position names (`key`), never to cell numbers: `left` moves left, `right` moves right, `front` and `back` take the actions that feel most like forward and backward in this game. Draw the on-screen control hint in the laid-out shape (a plus, a left and right pair), not as a 3 x 3 grid, and never label a tile with its cell number. For a custom layout the author chooses names, arrangement and actions, and keeps the three consistent; the arrangement is taught to players with `pad-setup.json` ("Set-up steps for a custom layout" below).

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
- `MotionPad.players`: one entry per seated player: `{ player, group, cells }`. `cells` are that player's physical cells, as a list without their position names: a game that needs a name's cell keeps the layout's table from `game.json`. `player` is the index a game uses for events and arrays: the rank among the seated players, 0-based. `group` is the 0-based index of the layout group the player stands on (A is 0, B is 1, ...), which never changes during a session.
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

## Set-up steps for a custom layout: pad-setup.json

A layout says which cells belong to whom; it does not say how players lay the mats out. For a custom layout the game says that in `pad-setup.json`: one to three steps that a compatible app plays in its lobby before players check in, from the assembled mat to the piece each group stands on, turned when the layout needs it. The presets need no file: the app has its own set-up for `full`, `cross2`, `pairs4` and `solo8`, and the file cannot replace it. How to cut a set-up into steps and join each group into one piece: `mpstudio skill mat-game-design setup-steps.md`.

**When to write one.** A custom layout whose groups lie differently from the assembled 3 x 3 (taken apart, moved round a spare blank mat, turned) needs it. Without the file the app lays the mats out on its own: it pulls the groups a little apart and says the author gave no set-up, and it never rearranges or turns them. `check` warns with `W_PAD_SETUP_MISSING` for each custom layout the file gives no steps for; the game still exports and plays. A custom layout played on the uncut mat can have one step: the whole grid as one piece, with the feet.

**What it costs.** A game with the file needs MotionPad Play 1.1.0 or newer. `export` then writes `"formatVersion": 2` and `"minPlay": "1.1.0"` into the manifest, and `check`, `verify` and `export` remind of it with `W_MIN_PLAY`. Play 1.0.0 does not open such a package, from the catalogue or from a file, because it does not read that format version; an app from 1.1.0 on that is older than a package's `minPlay` asks the player to update first. A game without `pad-setup.json` stays `formatVersion` 1 with no `minPlay` and plays on every version, so leave the file out when the game must reach players who have not updated.

**Naming it.** The file sits in the project folder next to `game.json`, not in the output folder, and `game.json` names it:

```json
"padSetup": "pad-setup.json"
```

No other value is accepted. `export` packs the file at the top of the package, next to the entry page, signed with the game, with the same field in the manifest. Without the field a file of that name is an ordinary file of the game: not read, not checked, and packed only when it is in the output folder.

**An example: `diag2`.** Two players. The corners and the edges each become a plus round a blank mat, and both pluses are turned by 45°, so every position lies on a diagonal. In `game.json`:

```json
{ "id": "diag2", "groups": [
  { "cells": { "up-left": 1, "up-right": 3, "down-left": 7, "down-right": 9 } },
  { "cells": { "up-left": 4, "up-right": 2, "down-left": 8, "down-right": 6 } }
] }
```

and `pad-setup.json`:

```json
{
  "version": 1,
  "layouts": {
    "diag2": {
      "steps": [
        {
          "text": { "en": { "title": "Make two crosses", "body": "Edge mats go right around a spare blank mat: player 2. Each corner slides one place anticlockwise: player 1." } },
          "pieces": [
            { "at": [1, 1], "tiles": { "3": [0, -1], "1": [-1, 0], "5": [0, 0], "9": [1, 0], "7": [0, 1] } },
            { "at": [5, 1], "tiles": { "2": [0, -1], "4": [-1, 0], "b1": [0, 0], "6": [1, 0], "8": [0, 1] } }
          ]
        },
        {
          "text": { "en": { "title": "Turn both by 45°", "body": "Turn each cross clockwise by 45° in one piece. Every sound hole now faces front right." } },
          "pieces": [
            { "at": [1, 1], "turn": 45, "tiles": { "3": [0, -1], "1": [-1, 0], "5": [0, 0], "9": [1, 0], "7": [0, 1] } },
            { "at": [5, 1], "turn": 45, "tiles": { "2": [0, -1], "4": [-1, 0], "b1": [0, 0], "6": [1, 0], "8": [0, 1] } }
          ]
        },
        {
          "text": { "en": { "title": "Step on", "body": "Each player stands on the blank mat in the middle of their own piece. The phone goes 1 to 2 metres in front." } },
          "pieces": [
            { "at": [1, 1], "turn": 45, "tiles": { "3": [0, -1], "1": [-1, 0], "5": [0, 0], "9": [1, 0], "7": [0, 1] } },
            { "at": [5, 1], "turn": 45, "tiles": { "2": [0, -1], "4": [-1, 0], "b1": [0, 0], "6": [1, 0], "8": [0, 1] } }
          ],
          "feet": [[1, 1, 0], [5, 1, 1]]
        }
      ]
    }
  }
}
```

Add a key to `text` for each language the game declares (`"zh-Hant": { "title": ..., "body": ... }`).

**Where things are.** One tile is one unit. In the assembled grid the middle of cell 1 is `[0, 0]`, cell 3 is `[2, 0]` and cell 9 is `[2, 2]`: x grows to the right and y away from the phone, which stands in front of the top row (the app draws it in the last step, 1 to 2 m away; the file does not place it). A piece is mats joined into one: `at` is the middle of its tile at `[0, 0]`, `tiles` gives each tile's place in whole tiles from there, before turning, and `turn` turns the whole piece about `at`, in degrees, clockwise seen from above with the phone in front. At 0 the sound holes face the phone. Joined mats interlock only at the same angle, which is why a piece turns as one.

**The rules.** The package reader's; `check` and `export` apply the same, and the app is tested on the same vectors.

- The file is strict JSON of at most 64 KiB, with no key the format does not have. `version` is 1.
- `layouts`: at least one; each key is a custom layout `game.json` declares, never a preset. A declared custom layout the file leaves out is allowed (the warning above).
- `steps`: 1 to 3, each with `text` and `pieces`. The last step has `feet`, and only the last.
- `text`: language tag -> `{ "title", "body" }`, 1 to 32 tags written as in `languages`. A title has 1 to 24 characters and a body 1 to 120, counted as Unicode code points (most letters, digits and Chinese or Japanese characters are one each; some emoji are several), and neither may be only white space. The app shows the text in its own language, else English, else the first one written.
- `pieces`: 1 to 12 in a step. `at` is `[x, y]` with at most two decimals, x from -6 to 12 and y from -6 to 8. `turn` is a whole number from -90 to 90 and may be left out for 0. `tiles` maps a mat to `[dx, dy]`, whole numbers from -3 to 3, 1 to 9 tiles, one of them at `[0, 0]`.
- Mats: `"1"` to `"9"` as in the grid (`"5"` is the blank centre mat) and the spare blank mats `"b1"` to `"b3"`. A mat appears at most once in a step; a mat a step leaves out fades away. No two tiles of a step overlap, turned as they are.
- In the last step: every cell of every group of the layout is there; all the cells of a group are in one piece; the tiles of each piece are joined edge to edge; every piece holds a cell of some group; pieces do not overlap, turned as they are.
- `feet`: `[x, y, group]`, the group counted from 0 in the order `game.json` lists them; exactly one per group, on a tile of that group's own piece (inside it: on the piece's outer edge does not count, on the line between two of its tiles does), with the precision and range of `at`.

**What the checks say.**

| Code | What it means |
|---|---|
| `E_PAD_SETUP` | The file breaks a rule above. The message names the layout, the step and the piece (counted from 1) and the group (from 0), for example `pad-setup.json: layout diag2 step 3: pieces 1 and 2 overlap`. `export` refuses it. |
| `E_PAD_SETUP_FILE` | `game.json` names the file, but there is none next to it, or it is not a plain file, or it is over 64 KiB. |
| `E_PAD_SETUP_IN_OUTPUT` | A `pad-setup.json` at the top of an output folder that is not the project folder. The packed one is always the one next to `game.json`: move it there. |
| `W_PAD_SETUP_MISSING` | A custom layout the file gives no steps for, or a game with a custom layout and no file. The app sets it up on its own. |
| `W_MIN_PLAY` | The package needs MotionPad Play 1.1.0 or newer, and why. Nothing to fix. |

A package whose file breaks a rule is refused by the package reader (`mpstudio verify`, the app) with `manifest_field`.

**Seeing it.** `mpstudio preview` prints a `set-up:` address for each layout the file gives steps for. The page plays the steps as the app's lobby does: only the groups the game seats (its most players, `pad.players.max`) are outlined, other groups and cells no group has are faded, and the text can be read in each language the file has; then it leads to the game in that layout. The mat page of `mpstudio dashboard` plays the steps of the layout you choose, or says why it cannot. Watch every step: a piece that jumps instead of sliding, or text that names a cell number, will confuse players.

**The tile pictures in the kits' menus.** The kits draw a seat's own tiles in the menu hint bar (`tileGlyph`, `tile_glyph`) for the presets on their own. For a custom layout they draw the seat as the file's last step lays it out, turned, once the game hands them the seats (`setupSeats`, `setup_seats`, with the layout's table from `game.json`). The kits never read `pad-setup.json` themselves, because a game that does not name it would get a 404, which `check` reports as an error; the game reads it and hands it over (`references/menus.md`, "Tile pictures of a custom layout").

## Picking one

| Game idea | Layout |
|---|---|
| One person, whole mat | `full` |
| Two players, each a plus-shaped group, or a two-sided push | `cross2` |
| Four players, each two feet-wide cells (left/right foot or left/right action) | `pairs4` |
| Many players, one cell each, reaction or party games | `solo8` |
| Teams, asymmetric roles (driver and gunner), shared cells | custom |

Always check what the game does with fewer players than the maximum, and with a player count the layout does not fill. Open each declared layout from the addresses `preview` prints; `players=<n>` gives fewer players.
