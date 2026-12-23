# Mapping cells to actions

For games where the mat controls a scene. Pick one pattern, write it in the concept, and show it on screen always. The cell numbers below are for you; the screen shows the tile itself (a lit tile in a small mat picture, an arrow, the tile lit in the game's board), never the number (`SKILL.md`, "Telling a player which tile to step").

| Pattern | Cells | Notes |
|---|---|---|
| Four actions | 4 left, 6 right, 2 jump, 8 attack; 5 is rest | Cross shape; the layout most people understand on sight |
| Lane switch | 4, 5-side, 6 as three lanes (left, middle, right) | Cell 5 cannot be used for the middle lane (no sensor): use 2 for the middle or make the middle the absence of a held cell |
| Run by holding | hold `right` to run right, `left` to run left: the two tiles of one adjacent `pairs4` pair | Pair with acceleration and glide (`technique-picker`, motion category) |
| Walk by alternating | alternate the two tiles of one adjacent `pairs4` pair (`left`, `right`) | Reads as a gait; rewards rhythm; cannot tell which foot was used |
| Aim and fire | one row aims (1 2 3), one cell fires (8) | Keeps the firing cell away from the aiming cells |
| Co-op push | each player owns one side (`cross2`, `pairs4`); the object moves by the sum | Show each player's contribution |
| Call and answer | the screen shows a direction, players step the matching position name | Works on `cross2`, `pairs4`, `solo8` |
| Mat board | the game draws the 3x3 grid; targets arrive on cells | Cell 5 shows the score or the goal, never a target |

Rules of thumb:

- Three or four choices at once are comfortable for a mixed group; more need groups, pages or a touch.
- Put actions that happen often on cells that are easy to reach and to return from.
- Keep dangerous or tiring actions off the corners the player has to lunge to, unless lunging is the game.
- Two different actions on one cell, separated by tap versus hold, need clear feedback (`mpstudio skill technique-picker techniques/hold-vs-tap.md`).
- Do not require the same foot to step twice within a few tenths of a second; the foot has to lift first and the mat will report one `down` then one `up`.

## Worked example: two tiles per player, hold to move, both to interact

An example of one scheme, not a rule. Each player has one adjacent `pairs4` pair (`left`, `right`); the game declares `pairs4` with 1 to 4 players. No extra controller, phone or button is needed.

Base controls:

| Input | Action |
|---|---|
| left tile held | keep moving left |
| right tile held | keep moving right |
| both released | stop, idle |
| both stepped together | interact with the nearest object |
| both held | keep operating, or a special interaction |
| left and right alternating | run certain devices continuously |

The verbs change with the situation:

| State | Left | Right | Both |
|---|---|---|---|
| Moving freely | walk left | walk right | interact |
| Driver's seat | slow down | speed up | leave the seat |
| Ladder | climb up | climb down | leave the ladder |
| Boiler | add fuel | release pressure | leave |
| Repair bench | pick a part | fit the part | leave |
| Navigation console | choose the left route | choose the right route | confirm and leave |
| Carrying an item | carry it left | carry it right | put it down or deliver it |
| Crane arm | retract | extend | grab or release |
| Seat | switch option | switch option | stand up |
| Shop | previous | next | confirm the purchase |

What makes it work on a mat:

- The current state and what left, right and both do are on screen all the time: a small two-tile glyph with the three verbs, drawn as `SKILL.md` "Telling a player which tile to step" says (no cell numbers, no keys).
- Entering and leaving a station is the both-tiles chord (`SKILL.md`, "Stepping two tiles together"), so a single foot never throws the player out.
- Alternating steps need their own detection, a rhythm window between downs on the two tiles (`mpstudio skill technique-picker techniques/foot-alternation.md`), kept apart from the hold that moves the player.
- Each player's pair is one of 1 and 2, 3 and 6, 9 and 8, 7 and 4; never two cells that are not next to each other.

Which genres use these patterns, and which mechanics they combine: `genres.md`.
