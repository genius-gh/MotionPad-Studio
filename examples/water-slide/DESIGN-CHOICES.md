# Design choices

Following the Studio's `technique-picker`: what was picked, what was rejected, why, and the
parameters. Assumptions are marked *written* (in the Studio's docs and skills) or
*interpretation* (my reading). Every number is a starting point: nobody has stepped on a real mat
with this version.

## Concept

Cooperation around one object, and the conflict that comes with it. Every player has one action,
push: a step on any of their tiles pushes the ring away from where they stand (*written*: the
owner's ruling that Water Slide keeps "each player is only responsible for pushing forward"). No
one controls the direction alone, so the difficulty is agreeing without talking. One player who
keeps pushing sends the ring into the bank, and that is meant to happen: it is why the team has to
look at each other. Rejected: a lone player steering with several tiles (that was version 0.1: a
brake row, corner double actions, a direction per tile; it let one person drive and erased the
conflict), one lane per player (no reason to talk), and a picture of the mat on screen.

Where a player stands is where their group sits in the arrangement the player app lays out, left to
right (*written*: `controls.md`, `layouts.md`). The game cannot see that picture, so it ranks the
seated groups by seat number and shares the directions out by rank (*interpretation*): groups 1 and 3
seated alone stand as the left and right pair. With the same count the directions are the same
whichever groups sat down, so a team can always go straight and steer both ways.

| Seated | Left to right (degrees, + sends the ring right) |
|---|---|
| 2 (`cross2` or two `pairs4` groups) | +40, -40 |
| 3 | +55, 0, -55 |
| 4 | +60, +20, -20, -60 |

A push is a unit vector: sideways `sin(angle) * 2.4` and forward `cos(angle) * 1.5`, times the
stroke strength and the team scale. Equal rhythm from every seat cancels sideways and goes straight;
the middle seat of three pushes only forward. Layouts: `cross2` and `pairs4` only. A custom
three-player layout is not offered (*written*, owner 2026-12-10: custom layouts are for authors).

## Techniques

| Technique | Picked | Why | Parameters |
|---|---|---|---|
| One action per player | picked | the ring's direction is a team decision | angles above |
| Teach by doing | picked | each player's group is drawn as laid out (plus, or left and right tile) with "any tile = push" and their push arrow, which also shows on the water for about 1.4 s after each push; the ready page waits for everyone; the line over the slide that repeats it fades once the run has gone on a while, so it stops covering the water ahead, and it waits for the countdown's last word and steps aside while a tip is up | line fades after 10 s |
| Chord / sync | picked | rewards agreeing, never required; only two pushes with real force count as a sync push (points, sound, words), because mashing lands inside the window all the time | 150 ms window, x1.3 for any two pushes; counted from 70% of a stroke each, a 0.37 s gap |
| Rhythm | picked, soft | a steady stroke is strongest, mashing keeps 45% | full stroke at 0.49 s gap |
| Anti-mash | picked | the gap rule only; the old "same cell twice" rule is gone because the tile no longer matters | floor 45% |
| Debounce | picked | one foot bouncing is one step | 50 ms per cell, 90 ms per seat |
| Rubber band | reduced | a gentle nudge around rocks and posts after bumps, and while a seat is idle; it never acts on a bank | see below |
| Fewer players | picked | per-player power scales up | `[1, 1.5, 1.35, 1.15, 1]` |
| Pause | picked | the sim stops, resume gives 1.6 s without collisions | |
| A demonstration of itself | picked | a web site and the preview video show the game with nobody on the mat | when `MotionPad.attract` is true: the falls course, under way 22 m down it (4 m before its first star), no menus (the title is only the loading screen), ready page, countdown, tips, line about the push or results, and the next run 3 s after the finish line; about 58 s a run (`ATTRACT` in `flow.js`) |
| Timers | rejected | no fail state; slow teams are towed, not stopped | tow after 1.8 x par |
| Lives | rejected | collisions cost score and speed only | |

Help for a team that struggles (version 0.1 values, then now): per direction nobody covers 0.2 then
0.1, and only while a seat has been idle for 12 s (before: any missing grip direction); per bump
0.15 then 0.06; cap 0.85 then 0.35; steering gain 2.2 then 1.4. The "directions nobody covers" help
is gone while everyone is stepping, because that is what hid the conflict.

Proofs, run by `test/push-model.test.mjs`: one seat pushing alone (3 steps/s) reaches the bank within
3 s on the lazy course (cross2 either seat, about 1.9 s; outer seats of three or four, about 1.6 to
1.7 s; inner seats of four, about 4.6 s, within 7 s). Two seats alternating at 2 steps/s each finish
the lazy course in about 33 s (par 62) with at most 4 bank hits and under 10% of the frames at the
bank. Every set of seated groups the lobby can produce (11 subsets of `pairs4` plus `cross2`) can go
straight and steer both ways. Cooperating bots (about 1.5 and about 2.6 steps/s per player) finish
every course for every subset, in 0.5 to 0.72 of par, so no course, width or par was retuned.

## Menus (captain convention)

The captain the host names leads, else the first player to step (`menus.md`, *written*); the module is
`menu.js`, copied from the kit. While the host names one, a touch on a badge in the game does not
change it, so the game and the app never show two captains. Course choice: a `cross2` captain has four tiles and uses the d-pad (left and right to move,
front to confirm, back to go back, hold back 2 s to leave); a `pairs4` captain has two tiles and
moves with left and right and confirms by stepping both tiles together: a second tile's step within
100 ms of the first is a chord and picks the option that was focused before the first foot, so a
single step moves only once that window has passed. Standing still never confirms. Other players wave. A touch on an option always works.
Results: same course again, next course (the last course says "All done" and shows the totals), back
to the title. The "ready" page: every player steps once; after 10 s the captain's next step starts with
those who ticked, or a touch on the start button. The second and later runs in a session use the short
2.8 s intro instead, which starts on its own and so names the goal instead of asking everyone to step.
During the countdown only the number shows, above the ring. The hint bar draws the tiles to step
(`hintItems` and `tileGlyph` from `menu.js`, lit in the captain's colour) rather than naming them
(*written*: `mat-game-design`, telling a player which tile to step). Untested starting points: 100 ms
chord window, 2 s hold, 10 s wait, 1.5 s ignore after a captain change, 20 s idle hint, 0.6 s and 2.4 s
page locks, 10 s line over the slide.

## Technology

three.js bundled by the Studio build, low-poly, flat colours, one water shader, particles in
one pool, instanced stars. Adaptive render scale starting at 0.75. The CSP forbids eval,
inline scripts, network and `data:` images, so textures are drawn on canvases and the UI fonts
are subsets of Noto Sans TC, SC and JP (OFL) shipped as woff2, one per script, each with the
hint-bar words of `menu.js`. The page's `lang` picks the font list; the TC subset comes second in
every list and draws the few characters the SC source font lacks (the arrows, star, tick and
times sign, and 漩).

Text: 繁體中文, 简体中文, English and 日本語, every string in all four, so a screen never mixes
languages (*interpretation*). The language comes from `MotionPad.language` and `languagechange`
(*written*: the contract's display language), the browser's language otherwise, matched by
`pickLang` from `menu.js`. A host older than `languagechange` refuses the event name, so the game
keeps the language it started with there.

Sound: all synthesised by `tools/synth.mjs`, unchanged in 0.2.0. Effects are WAV, the music is one
20-bar AAC loop at 100 BPM rendered with a bar of lead-in and lead-out so the loop window is exact
(`src/music-timing.js`). A master gain and a limiter run at play time.

## Cover

`public/cover.webp` is drawn by the game's own view (`tools/cover.mjs`): a real run on the lazy
course, stopped in a straight, with the camera low in front of the four riders around the ring and
their four shapes in a row under the title. Only the title is added for the cover, in the game's own
font and logo style. Studio's cover guidance keeps the lower half free because Play's featured cards
darken it and print the name there (*written*). A close-up cannot keep the whole group above the
middle with the title in the upper middle, so the low camera keeps the group compact instead: the
title and the four shapes stay above the middle, the riders and the ring sit just below it, where the
darkening is still light, and the bottom third is only water (*interpretation*). At 112 px wide the
ring and the four colours still read. Rejected: the moment of action on the rapids (the push arrows
merge into one blot when small) and the falls course from above (the ring becomes a speck).

## Courses

1. Lazy: gentle curves, wide, few rocks, 62 s par.
2. Rapids: sharp curves, slalom gates, whirlpools, 72 s par.
3. Falls: narrow stretches, drops, rocks, 86 s par.

A test checks that every course always has a free lane, so no layout of obstacles can trap a ring.

## Interpretations

- Cell 5 has no sensor, so it is never used (*written*).
- Seated groups are ranked by seat number for the standing order, not placed by their absolute
  number (*interpretation*; the player app's real arrangement for fewer than four groups is not
  known to the game).
- Nobody is eliminated; a missing player's direction is lost to the team and a little help covers
  rocks, not a rule change (*interpretation*).
- The ring's rider stands opposite the push direction, so the arrow runs through the ring from the
  rider (*interpretation* of "sit around the ring where the push comes from").
