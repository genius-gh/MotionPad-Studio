---
name: mat-game-design
description: Rules of the floor-mat medium and a concept template. Load before designing or changing a game's mechanics, player count, cell mapping, or screen layout for a 3x3 mat stepped on with feet.
---

# Designing for the mat

Where to go instead: a game the person already has: `mpstudio skill adapt-game`; the concept is set and techniques are next: `mpstudio skill technique-picker`; building it: `mpstudio skill webgl-game` or `mpstudio skill godot-game`. Lost, or starting a game: `mpstudio skill motionpad-game`.

The input is nine squares on the floor. People stand on them, step, hop, and shift weight. Everything below follows from that.

## The mat

```
 1 | 2 | 3        1 top-left   2 top-centre   3 top-right
---+---+---       4 left       5 centre       6 right
 4 | 5 | 6        7 bottom-left 8 bottom-centre 9 bottom-right
---+---+---
 7 | 8 | 9
```

- Cells are numbered left to right, top to bottom. Draw any on-screen board in this order so the picture matches the floor.
- **Cell 5 is home.** It has no sensor on the real mat: standing on it sends nothing. The preview keyboard still has an S key for it, which the real mat never matches, so a game that needs 5 works on the computer and fails on the floor. Never require a step on 5. Use it as the place to rest (see `mpstudio skill technique-picker techniques/rest-on-home.md`). Eight cells can send events: 1 2 3 4 6 7 8 9.
- Events: `down` when a foot lands, `up` when it leaves, each with `cell`, `strength` (0 to 1), `t` (milliseconds on the `MotionPad.now()` clock), and for layouts also `player` and `key`. Nothing says which foot, how hard beyond `strength`, or where on the cell.
- On a computer the keys Q W E / A S D / Z X C are cells 1 to 9.

## Feet, not thumbs

- A step is slower and less precise than a button press. Start timing windows two to three times wider than a thumb game, and warnings (telegraphs) three to four times longer. These are starting points; tune by watching people.
- Moving between far cells takes time and balance. Distance between required cells is difficulty.
- Stepping rate per player: stay near two steps per second at most for long stretches.
- People get tired and sweaty. Plan rests (`technique-picker`, pacing category).
- Hops, stomps and fast stepping are welcome, but the game can also be finished without them: a quiet way for neighbours, small children and sore knees (`mpstudio skill technique-picker techniques/accessibility-switches.md`).
- Standing on one foot is short, and never the only way (`mpstudio skill technique-picker techniques/one-foot-safety.md`).

## Mat-shaped games vs scenes controlled by the mat

| | Mat-shaped | Scene controlled by cells |
|---|---|---|
| What the screen shows | The 3x3 board itself, cells light up, targets fall onto cells | A world: runner, raft, character, vehicle |
| What a step does | Hits a target on that cell | Triggers an action in the world |
| Strengths | Instantly understood, easy to teach | Rich look, room for story |
| Risks | Looks the same every time | The player forgets which cell does what |

Mapping patterns for scenes (more in `references/mapping-patterns.md`): four cells as left, right, jump, attack (4 and 6 for left and right, 2 and 8 for the other two, 5 as rest); hold a cell to run; the two tiles of one pair alternately for a walk; co-op where each player pushes one side of a shared object. A worked two-tile scheme (hold to move, both to interact, the verbs change with the situation) is at the end of that page.

## Four more ways to play

Good games that fit none of the above. If one is the person's idea, build it as it is; do not turn it into a contest against the clock.

- **Everyone shares the whole mat.** Declare `full`: every step counts for the group, whoever made it. It suits things done together, such as holding several tiles down at once or filling a picture. The app seats one player and the game cannot tell who stepped, so say in the listing text how many can join in, and show nothing on screen that claims to know.
- **One person learns or collects.** A thing at a time, large, with its name; a step turns the page, another asks for more. Wrong answers show the right one and come back later. The book fills up and is kept (`collection-album`, `safe-saves`).
- **No winning and no losing.** What keeps people there is that each step changes something and the result is theirs: a tune, a garden, a view. Vary it by place, time or season; let them stop on any screen (`toybox-first`).
- **A story, or long text.** Reading is a rest for the legs, so there may be a lot of it: two lines at a time, turned by the reader, saved at every stop (`read-with-feet`, `choose-with-feet`, `chapters-and-stops`). Voices: `mpstudio skill game-audio processing.md`.

## Players and layouts

One mat can be shared by one to eight players. A layout splits the eight sensing cells into groups, one group per player. A cell belongs to at most one group; cells in no group are shared cells and their events come with `player: null`.

| Layout | Players | Cells per player | Position names |
|---|---|---|---|
| `full` | 1 | all eight | `"1"` to `"9"` (same as cell numbers) |
| `cross2` | 2 | four each | `front`, `left`, `right`, `back` |
| `pairs4` | 4 | two each | `left`, `right` |
| `solo8` | 8 | one each | `step` |
| custom | 1 to 8 | you decide | names you choose |

**Two tiles per player means `pairs4`.** A game whose controls are two tiles per player declares `pairs4` (1 to 4 players: one player uses one pair, and `pad.players.min` may be 1), not `full` or `cross2`. The two tiles are always one of the adjacent pairs `pairs4` defines: 1 and 2, 3 and 6, 9 and 8, 7 and 4 (preview keys Q W, E D, C X, Z A). Never build a two-tile scheme from cells that are not next to each other, such as 4 and 6 or 7 and 3.

Declare the layouts the game supports in `game.json` under `pad` (with `players.min`, `players.max`, and `checkin`). Details, which physical cells each player gets, the custom-group rules and how players are taught to lay a custom layout out (`pad-setup.json`) are in `references/layouts.md`; cutting that set-up into steps is in `references/setup-steps.md`. Design the mechanics around position names (`key`), not physical cells, so one game can run on several layouts. Choose the layout before the mechanics.

Check-in (who sits where) is done by the player app before the game starts unless the game sets `checkin` to `game`. `preview` prints one address per declared layout (`?layout=<id>&players=<n>`); test every one.

## Menus and who operates them

A game need not have menus. If it does, two things hold: every menu can also be touched, and nobody leaves the game by a stray step. The rest is a default for several players, which the kits' menu module does for you: the captain is the one the host names, else the first to step, and only the captain's steps move a menu. The rules, the hint bar, "everyone ready" pages and seats with few cells are in `references/menus.md`; read it before you build a menu.

## Seen from a few metres

- Players stand on the floor and look at a TV, projector, or tablet two to four metres away. Large type, high contrast, shapes plus colour, nothing important near the edges (`mpstudio skill technique-picker techniques/legibility-safe-area.md`).
- Keep the mapping on screen all the time. People look down to find their cell and lose the screen.

## Telling a player which tile to step

The screen must show which tile to step so that a player sees it at a glance, without decoding text or a cell number. Never put a bare cell number in text a player reads ("step on 4", "cell 7 = OK"): players do not know the numbers, and after a layout splits the mat the numbers no longer match where the tiles lie. Cell numbers stay in code and docs (`cell` in events, layout tables). How to show the tile is your call; some ways that work:

- A small picture of the player's own tiles as they lie (a four-tile plus for `cross2`, a left and right pair for `pairs4`, the 3x3 with the faded home spot for `full`) with the one to step lit in the player's colour, then the action word. The kits' menu hint bar does this (`tileGlyph` in `menu.js`, `tile_glyph` in `menu.gd`): for the presets on its own, and for a custom layout once the game reads its `pad-setup.json` and hands the module the seats it lays out, turned tiles included (`references/custom-tiles.md`).
- An arrow by direction: 1 ↖, 2 ↑, 3 ↗, 4 ←, 6 →, 7 ↙, 8 ↓, 9 ↘ (cell 5 is home and is never asked for); after a split, `front` ↑, `left` ←, `right` →, `back` ↓. Check that the font you ship has the arrows.
- Lighting the tile in the game's own board, when the game already draws the mat.
- A position word (left, front), shown with one of the above or on its own in a text-only fallback such as a screen-reader label.

With one tile (`solo8`) there is nothing to point at: name it as the player's own tile, in their colour.

## Stepping two tiles together (chords)

A chord is both tiles of one player's pair stepped at once, the "both" verb of a two-tile scheme in gameplay, and the confirm of a two-cell captain in a menu (`references/menus.md`).

- **Detect** it by the times of the two `down` events, 100 ms apart to start with, or by both tiles staying held for a moment, which suits a second foot that comes late. The code, the numbers and when to turn the second way off: `mpstudio skill technique-picker techniques/chord-window.md`.
- **While the first foot waits**, light that tile at once. If the single tile has its own meaning, act on it straight away and upgrade when the second lands. A chord that does not arrive is not punished.
- **Only on one player's pair.** Two players stepping at once are two steps, and a seat with one tile is never asked for a chord.

## Control hints by input source

Read `MotionPad.source` and show the hint that matches how the game is being played:

| `source` | Where | Hint to show |
|---|---|---|
| `mat`, `demo` | a compatible app runs the game | the tiles: a glyph or arrow per "Telling a player which tile to step", never a key |
| `keyboard` | the preview or a plain browser, no host | the keys may be added: cells 1 to 9 are Q W E / A S D / Z X C (a `pairs4` pair: Q W, E D, C X, Z A) |

- Never tell a player in an app to use arrow keys, WASD, Enter or Space; there is no keyboard. Arrow keys and WASD are not the preview's keys either: the preview uses Q W E / A S D / Z X C.
- Fullscreen (`requestFullscreen`, an "F for fullscreen" key), pointer lock, `window.open` and `alert` / `confirm` / `prompt` do nothing in an app or are refused: the app already shows the game full screen. Leave them out, or keep them to `source === 'keyboard'`.
- Touch hints belong to menus only ("Tap the screen to choose" is fine there); during gameplay an app passes no touches to the game.
- `check` warns about cell numbers and keyboard words in player-facing text and about these browser calls (`W_TEXT_CELL_NUMBER`, `W_TEXT_KEYBOARD_ONLY`, `W_APP_UNSUPPORTED_API`); it cannot read text inside a Godot `.pck`, so check a Godot game's labels yourself.

## Sessions, safety, fatigue

- The maker decides how long the game is: one song, a twelve-chapter story or months of visits. What the body limits is stepping without a break, so plan where the feet rest (reading, watching and thinking count) and where people can stop and come back. The first stretch is easy. For a long game see `mpstudio skill technique-picker whole-journey.md`.
- Put rests inside play. Do not make anyone step off the mat or onto another player.
- Offer a calmer mode and never rely on sound alone or on flashing effects.
- Pause: the host may pause at any time. Held cells are released first, then `pause` arrives; handle `resume` without punishing the gap (`references/pause-and-exit.md`).

## Concept template

A small game (one loop, no chapters, a menu at most) needs only the ten-line note in `mpstudio skill technique-picker design-choices-template.md`. For a larger one, fill `references/concept-template.md` and save it in the project root as `CONCEPT.md`: before building on the full path, right after the first playable prototype on the short path. If a field is empty, ask the person or write your assumption and mark it as an assumption. For the tags, suggest ids from `references/genres.md` ("Tags from the genre and the mechanics") within the limits `mpstudio tags` prints, and put them in `tags` in `game.json`.

## Related

- `references/genres.md`: genres and mechanics for mat games, from "a game like X" to a layout, controls and techniques.

## Not in this skill

- choosing techniques: `mpstudio skill technique-picker`
- code for a stack: `mpstudio skill webgl-game` or `mpstudio skill godot-game`
- checking and exporting: `mpstudio skill playtest-and-check` then `mpstudio skill export-game`
