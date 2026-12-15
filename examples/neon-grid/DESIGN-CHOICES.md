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
| `rest-on-home` | the centre is where the feet rest | the centre is never a target and a double never uses it | `src/logic.js` `HOME_CELL`; test "the centre cell is never a target" |
| `mapping-visible` | the player must see which cell is which | the board is drawn as the mat, the centre is marked as home, a demo foot shows the moves on the title and how-to screens | `src/scene.js`, `src/main.js` `demo` |
| a demonstration screen (closest: `teaching-in-seconds`) | learn with nobody explaining | one short how-to where a demo foot shows the moves on the real board; the start is accepted only after the demo has shown every move once | `src/main.js` `HOWTO_MIN_MS` |
| `visible-mastery` | the result should say what to do next | rank S to D, how many more Perfects reach the next rank, which side of the beat the Good steps fell on | `src/logic.js` `rank`, `nextRank`, `coachLines`; tests "ranks", "next rank", "results coaching" |
| `screen-shake` (against the advice) | a little weight on a hit | the camera shakes on hits and on a few signature moments, capped at 0.22 to 0.26 of the stage's own units and decaying in about a third of a second. The picker advises shake only for one or two moments; this game shakes on every hit, which is an open question below | `src/scene.js` `shake` |
| `voice-limit` | stacked sounds add up to loud, clipped sound | at most 3 voices per sound, one sound of a family within 30 ms, a master gain and a limiter | `src/audio.js` |
| `input-to-photon` (sound side) | the beat must be heard where it is seen | song time is the input clock minus the song origin; sounds are scheduled with the audio output timestamp so output latency is included | `src/audio.js` header |
| `render-scale` | a mid-range phone | the pixel ratio is lowered by a quarter step when the average frame time stays above 21 ms | `src/main.js` `adaptQuality` |
| `avoid-hitches` | no stall at the first note | sounds are decoded behind the loading screen in two groups (`boot`, `stage`) | `game.json` `assets.groups`, `src/main.js` |
| pause and exit | the host can pause at any time; leaving must be deliberate | on resume a three second count restarts the music at the right place; leaving needs a two second hold on one cell, armed only by a fresh press after a lockout | `src/main.js`, `src/logic.js` `ExitHold`; tests "exit hold" |

## Rejected, or not in the code
| Technique | Why not |
|---|---|
| `hitstop` | not used: the beat clock keeps running |
| `debounce` | not done in the game: it relies on the runtime's route setting (`MotionPad.setRoute`) to merge foot chatter in menus, and a step on a cell that is already held is dropped by the runtime |
| `input-buffer`, `coyote-grace` | the Good window and the late-delivery allowance already forgive early and late steps |
| `many-players-on-one-mat` and its techniques | one player |
| `accessibility-switches`, `flicker-stability` | not implemented. The game has flashing rings and bursts and no switch to reduce them: a gap for a next version |
| `hold-vs-tap` | taps only, except the exit hold |
| `teach-by-doing` | not done: the game demonstrates first, and the first round is the first practice |
| `real-playtest` | not done: no person has played it on a mat. What exists is scripted: rule tests (19, `test/logic.test.mjs`) and a bot that plays with human-like timing error and saves screenshots (`tools/shots.mjs`) |

## Open questions for the next playtest
- Are 60 ms and 130 ms wide enough for children and for a TV a few metres away?
- Is the fastest section reachable for two-foot doubles on a real mat?
- Do the flashing effects and the shake on every hit need a calmer mode?

## Last playtest
None on a real mat. The headless playtest (`mpstudio check`) and the bot in `tools/shots.mjs` pass; neither says anything about how it feels.
