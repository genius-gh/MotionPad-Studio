# Design choices: Neon Grid

Written after the game was finished, from what its code does. It lists what the game uses and what it leaves out, with the numbers the code has. Nothing here was tuned on a real mat: the timing numbers are starting points, estimated for feet.

Concept: a one-player rhythm game on eight outer cells with the centre as home; about 60 seconds in three sections (the count-in adds two bars); score with a combo multiplier, a rank at the end.

## Picked
| Technique | Why this game needs it | Parameters | Where |
|---|---|---|---|
| `tiered-hit-windows` | timed core action; feet are not precise | Perfect within 60 ms, Good within 130 ms, else a miss | `src/logic.js` `judge`; test "judgement windows" |
| `event-ordering` | step events arrive after the step | a step is judged on its own time `e.t`, accepted up to 150 ms late; a note is given up only once no late step could still reach it | `src/logic.js` `Scorer`; tests "judgement uses the step time", "a note is given up before the next one is due" |
| `instant-feedback` | the player must see the step land at once | the pad presses down and a burst plays on the step, before the judging result is shown | `src/main.js` `MP.on('down')`, `src/scene.js` `press` |
| `telegraphing` | notes must be readable before they are due | a ring closes on the target over 1200 ms; no cell gets a second ring while one is still closing | `src/logic.js` `APPROACH_MS`; test "no cell gets a second ring" |
| `determinism-replay` | a fair, repeatable chart | the chart comes from a seeded generator, so every run plays the same notes | `src/logic.js` `generateChart`; test "the chart is the same every run" |
| `flow-and-rests` (partly) | keep the minute playable | three sections at 100, 120 and 140 beats per minute; early bars of each section are sparse; below 750 ms between notes the next note is at most one step away | `src/logic.js` `PATTERNS`, `TIGHT_GAP_MS`; test "every note can be reached from the previous one" |
| `rest-on-home` | the centre is where the feet rest | the centre is never a target and a double never uses it; on screen it is the rest square, the platform's name for the centre cell | `src/logic.js` `HOME_CELL`; test "the centre cell is never a target" |
| `mapping-visible` | the player must see which cell is which | the board is drawn as the mat, the centre is marked as the rest square, a demo foot shows the moves on the title and how-to screens | `src/scene.js`, `src/main.js` `demo` |
| a demonstration screen (closest: `teaching-in-seconds`) | learn with nobody explaining | one short how-to where a demo foot shows the moves on the real board; the start is accepted only after the demo has shown every move once | `src/main.js` `HOWTO_MIN_MS` |
| `visible-mastery` | the result should say what to do next | rank S to D, how many more Perfects reach the next rank, which side of the beat the Good steps fell on | `src/logic.js` `rank`, `nextRank`, `coachLines`, worded by `src/strings.js` `coachText`; tests "ranks", "next rank", "results coaching", and in `test/strings.test.mjs` the two on the results tips and the goal line |
| `screen-shake` (one moment only) | weight on the rank reveal | the camera shakes once, when the rank lands: about 0.065 of the stage's own units at first, on two fast sines (a new random offset every frame shimmers), gone within a fifth of a second. Hits never shake it: the picker advises against shake when the screen is the board, and the board is what the player reads | `src/scene.js` `celebrate`, `update` |
| `flicker-stability` | flashing rings and bursts on a dark screen | in play no full-screen flash: a hit lights its own square, which fades within about a third of a second. Measured on the 3D canvas during the song, at 960 by 540 with a bot that steps every note on time: the mean luminance of 60, 120 and 240 px squares and of 480 by 360 px regions at every position, a turn of at least 0.1, two turns a flash. Worst second over two runs each: a 60 px square 3 flashes (2 to 3 with reduced motion), 120 and 240 px squares 2.5 to 3 (2), a 480 by 360 region 2.5 (1), the whole canvas none; the technique asks for at most three. Not measured: the words over the canvas, and the rank reveal on the results, one flash of every outer square and a white flash behind the rank (the white flash is left out with reduced motion) | `src/scene.js` `hit`, `press`; measured by `tools/flicker.mjs` |
| `accessibility-switches` (partly) | motion and flashes some players want less of | the system's reduced-motion setting calms the game: no shake, tile flashes at about half strength, no light beam, about a third of the sparks, and the rank fades in without the white flash. No switch of the game's own: it has no settings screen | `src/scene.js` `setCalm`, `src/main.js`, `public/style.css` |
| languages | the app shows the game to players in four languages | Traditional Chinese, Simplified Chinese, English and Japanese; the host's language (`MotionPad.language`, followed when it changes), else the first browser language the game has, else English; numbers and the English game words keep one font in every language | `src/strings.js`; `test/strings.test.mjs` |
| menus by touch | a menu is never mat-only | a tap anywhere on the title and the how-to does what a step does (the how-to still waits for its demo); on the results the two buttons take a tap, after the same lockout as the cells. Play takes steps only | `src/main.js` `pointerdown` |
| `voice-limit` | stacked sounds add up to loud, clipped sound | at most 3 voices per sound, one sound of a family within 30 ms, a master gain and a limiter | `src/audio.js` |
| `input-to-photon` (sound side) | the beat must be heard where it is seen | song time is the input clock minus the song origin; sounds are scheduled with the audio output timestamp so output latency is included | `src/audio.js` header |
| `render-scale` | a mid-range phone | the pixel ratio is lowered by a quarter step when the average frame time stays above 21 ms | `src/main.js` `adaptQuality` |
| `avoid-hitches` | no stall at the first note | sounds are decoded behind the loading screen in two groups (`boot`, `stage`) | `game.json` `assets.groups`, `src/main.js` |
| a demonstration of itself | a web site and the preview video show the game with nobody on the mat | when `MotionPad.attract` is true the round begins 4 bars before the third section, with a combo of 0, and begins again 0.7 s after the last bar: about 30 seconds, with the change of pace 8 s in; the score moves on every note | `src/main.js` `startAttract`, `src/logic.js` `beginAt`; test "a run that begins in the middle of the song" |
| pause and exit | the host can pause at any time; leaving must be deliberate | on resume a three second count restarts the music at the right place; leaving needs a two second hold on the front-left cell, armed only by a fresh press after a lockout, or a tap on the leave button | `src/main.js`, `src/logic.js` `ExitHold`; tests "exit hold" |

## Rejected, or not in the code
| Technique | Why not |
|---|---|
| `hitstop` | not used: the beat clock keeps running |
| `debounce` | not done in the game: it relies on the runtime's route setting (`MotionPad.setRoute`) to merge foot chatter in menus, and a step on a cell that is already held is dropped by the runtime |
| `input-buffer`, `coyote-grace` | the Good window and the late-delivery allowance already forgive early and late steps |
| `many-players-on-one-mat` and its techniques | one player |
| an in-game switch for the effects | not implemented: the game follows the system's reduced-motion setting and has no settings screen to put a switch on |
| `hold-vs-tap` | taps only, except the exit hold |
| `teach-by-doing` | not done: the game demonstrates first, and the first round is the first practice |
| `real-playtest` | not done: no person has played it on a mat. What exists is scripted: rule tests (37, `test/logic.test.mjs` and `test/strings.test.mjs`), a bot that plays with human-like timing error and saves screenshots (`tools/shots.mjs`), and one that counts flashes (`tools/flicker.mjs`) |

## Open questions for the next playtest
- Are 60 ms and 130 ms wide enough for first-time players and for a TV a few metres away?
- Is the fastest section reachable for two-foot doubles on a real mat?
- With reduced motion, is a hit still easy to see from a few metres away?

## Last playtest
None on a real mat. The headless playtest (`mpstudio check`) and the bot in `tools/shots.mjs` pass; neither says anything about how it feels.
