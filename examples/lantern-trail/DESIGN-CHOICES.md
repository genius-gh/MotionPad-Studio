# Design choices: Lantern Trail

Concept: see CONCEPT.md. Every number below lives in `src/core/params.js` (rules) or is named in the file given in the last column. Numbers are starting points from the technique notes, tuned only by scripted play and screenshots: no real mat and no phone were used.

## Questions from the technique picker

| Question | Answer | Consequence |
|---|---|---|
| 1 Timed or free | Free movement, telegraphed enemy actions | step-response and forgiveness first, pacing second |
| 2 Mat board or scene | Scene controlled by cells | camera smoothing, acceleration and friction, coyote grace, input buffer |
| 3 Players | 1 to 2 (`cross2`) | presence colours and shapes, shared goal feedback; a helper plays seat 2 when alone |
| 4 Attacks or timers | Yes, five foes | telegraphing, anticipation, rests; hitstop only light |
| 5 Learnable in ten seconds | Yes, by doing | teach by doing, contextual prompts, signifiers |
| 6 Seen from 2 to 4 metres | Yes | big figures, top HUD band, shapes beside colours |
| 7 Phone as target | Possibly | frame budget, batching, render scale fallback |
| 8 Over three minutes | About four to six | flow and rests, no required stepping rate, idle re-entry |
| 9 Co-op | Yes | shared goal feedback, together bonus, team strike |
| 10 Shake, flash, layered audio | Mild shake, no flashing | shake cap, voice limit, small pitch changes |

## Picked

| Technique | Why this game needs it | Parameters | Where |
|---|---|---|---|
| Fixed timestep, deterministic rules | Same events give the same run; every behaviour is testable without a browser | 60 ticks per second, at most 5 catch-up ticks per frame, seeded generator, no Math.random in `src/core/` | `src/core/game.js`, `test/clear.test.mjs` |
| Debounce (release grace) | A foot on a worn mat bounces, and the holding foot may lift while the other steps front; a held tile must keep walking | a released direction keeps acting for 4 ticks | `PLAYER.releaseTicks`, test "a bouncing foot" |
| Hold = walk, acceleration and friction | Feet hold a tile more easily than they tap fast | speed 390 px/s, accel 2700, friction 3400, air control 70 percent | `PLAYER` |
| Coyote grace | A step that lands a little late after leaving a ledge still jumps | 8 ticks (about 130 ms) | `PLAYER.coyoteTicks`, test "coyote grace" |
| Input buffer | A step a little before landing still jumps on landing | 15 ticks for jump, 14 for attack (about 250 ms) | `PLAYER.jumpBufferTicks`, tests "jump buffer" |
| Target magnetism (attack) | Feet cannot aim: the swing turns to the nearest foe or pot and lunges at it | auto range 560 px, lunge inside 300 px | `ATTACK`, test "auto-faces" |
| Hold to repeat | Standing on the back tile keeps swinging; with the other foot holding a walk tile the hero walks and swings | one swing every 30 ticks while held | `attackStep` |
| Forgiving gaps | No harsh pits | shallow gaps 160 to 190 px wide with a jump that covers 360 px; ground check uses both feet; a fall costs 50 points and a bubble back to the last safe ground, never health | `levels.js`, test "a gap costs score" |
| Telegraphing | Every attack is announced | wind-ups: crouch 40 ticks, bat 55, roller 78, spitter 60, boss swoop 80 and slam 70, each with a red mark above the foe and a sound; nothing hits before the mark ends | `enemies.js` |
| Anticipation and recovery | Foes pause visibly after attacking: the window to hit back | hop rest 70, roller dizzy 120, boss dizzy 130 to 170 | `enemies.js` |
| Presence colours plus shapes | Two players must be told apart from 3 m and by colour-blind people | red and a circle, yellow and a square, mark above each head, in the panels and on the tiles | `scene.js` |
| Mapping by position name | After the tiles are laid out as a plus, the cell number says nothing about where a tile is; the owner ruled that behaviour must match intent | left walks left, right walks right, front jumps, back attacks, for both players; nothing in the rules reads a cell number | `KEY_ACTIONS` in `game.js`, tests "actions follow the position name" |
| Mapping always visible, as the laid-out plus | People look down for a tile and lose the screen; a 3 x 3 picture would show the old mat, not what they laid out | a plus per player in the top band (front on top, back below, left and right beside), lit while held; large version on the title and small ones on the results screen | `plusPad()` |
| Menus by the captain | One person runs a menu so the others cannot change it under them; the menu module of the kits does the bookkeeping | first player to step is captain; a four-tile seat uses left = previous, right = next, front = OK, back = back (hold 2 s = leave); the other player's step makes their hero wave; touch works on every option; hint bar at the bottom; with one person there is no crown and the helper is never a seat | `src/core/menu.js`, `menu-ui.js`, `handleMenu()`, `test/menu.test.mjs` |
| Teach by doing, contextual prompts | Standing people do not read | walk, jump and attack prompts per player, each gone as soon as that player has done it once; jump prompt only near the first stream, attack prompt only when a foe is near | `prompts()` |
| Camera smoothing and look-ahead | Cell-driven motion is jerky | follow rate 3.6 per second, look-ahead 150 px smoothed at 1.6 per second | `CAMERA` |
| Soft tether | No player left behind | both players are held inside the screen (78 px margin); a player more than 1150 px behind for 3 s, or a downed bubble, is carried to the partner in a bubble | `clampPlayers`, `strandCheck`, tests "camera" and "left far behind" |
| Revive by staying close | Co-op heart of the game | within 190 px for 75 ticks; alone or both down: light revives after 180 ticks, with a partner after 420; costs 30 points | `REVIVE` |
| Team strike and combo | Reward acting together | both hit one foe within 48 ticks: +1 damage, 25 points times the chain, chain lasts 200 ticks | `ATTACK.teamWindow`, test "team strike" |
| Switch and gate (co-op puzzle) | One stands, one passes | crystal gate opens while the plate is held and stays open once anyone passes it | `updatePlate`, tests "gate" |
| Boss with phases | Climax and team play | 20 life (16 alone); phase 2 at 66 percent adds bat summons; phase 3 at 33 percent adds a shield with 2 charges that only a team strike breaks, fading after 14 s so nobody can stall | `enemies.js`, `boss.test.mjs` |
| Hitstop (light) | Weight on kills only | 2 ticks on the swinger per hit, 4 on a kill, local to the two bodies, the clock keeps running | `damageEnemy` |
| Screen shake with trauma | Impact on big moments | trauma squared times 22 px, decay 1.3 per second, caps 0.6 to 0.75, translation only, HUD never shakes | `fx.js` |
| Squash and stretch, easing | Instant visible answer | landing squash 16 percent for 8 ticks, jump and fall poses stretch, springs for camera and pickups | `scene.js` |
| Feedback layering | A step is answered by motion, light and sound together | every event spawns particles, a pop-up where useful and one sound | `fx.js`, `audio.js` |
| Difficulty curve and flow | Easy start, rests | stage 1 has one foe type; hearts after each arena; no required step rate beyond holding a cell; arenas time out after 30 s | `levels.js`, `STAGE.arenaTimeout` |
| No fail-out | Mixed ability | the lantern guide completes any stage after 3 minutes; score never goes below 0 | `STAGE.capTicks`, test "no input at all" |
| One player, helper | Parent alone or a child alone | the helper uses the same input functions, plays slightly slower, stands on the plate, lifts the human | `ai.js` |
| Object pools, no per-frame allocation in drawing | Mid-range phone | particle pool of 360, one dynamic vertex buffer, up to 6000 quads per call | `fx.js`, `gl.js` |
| Render scale fallback | Large screen on a weak phone | after 90 slow frames the backing store drops to two thirds | `main.js` |
| Voice limit and small pitch changes | No clutter | at most 10 voices, 45 ms cool-down per sound, pitch within plus or minus 6 percent on four sounds, a limiter on the master | `audio.js` |
| Legibility and safe area | Seen from afar | all text at least 30 px on 1080, HUD in the top 210 px, nothing important in the outer 70 px | `scene.js` |
| Scripted-event tests, fuzz, replay by seed | Rules must hold for any feet | 56 tests, scripted clears whose feet never hold more than two tiles or step faster than four times a second, fuzz of random position-name events for 1 and 2 players, menu fuzz, determinism test | `test/` |

## Captain menu numbers (untested starting points)

Nobody has stepped on a real mat with these. They come from the menu module and are meant to be tuned by watching players.

| Number | Value | Where |
|---|---|---|
| Hold back to leave | 2 s, with a bar in the hint bar | `holdLeaveMs` in `menu.js` |
| Steps ignored after a hand changes the captain | 1.5 s | `changeIgnoreMs` |
| Captain quiet, then someone else steps: idle hint | 20 s quiet, hint for 4 s | `idleMs`, `idleHintMs` |
| Steps ignored when the results screen opens | 45 ticks (0.75 s), so a late foot cannot restart the run | `RESULTS_LOCK_TICKS` |
| Hero hop when a non-captain steps | 24 ticks | `WAVE_TICKS` |

The two-cell scheme (step both cells together to confirm) and the "everyone ready" page are not used: every seat has four tiles and the title is one option.

## Rejected

| Technique | Why not |
|---|---|
| Tight tiered hit windows | Nothing is scored on timing; forgiveness is spatial and temporal instead |
| Heavy hitstop and long shake | Two players share the screen; one player's freeze would answer the other's step late |
| Full-screen flashes, bloom, vignette | They hide the playfield; the glow sprites are local and small |
| Variable jump height | Feet cannot hold a cell to a measured length; one jump height |
| Double jump, wall jump, dash | More cells would be needed than the four a player owns |
| Aiming or direction choice for attacks | Auto-facing replaces it |
| Join and leave during play | The player app seats people before the game starts (`checkin: host`) |
| "Start at stage N" on the title | Stages are not saved between sessions, so nothing is unlocked to start from; one option is enough |
| A 3 x 3 mini pad as the mapping picture | The tiles are laid out as a plus; the picture must show that |
| Using the `full` layout for one player | One player uses their seat's four cells; the helper covers the rest |
| Catch-up for the weaker player | Co-op, not competition; the helper and the shared hearts cover it |
| Timers that punish idling | Resting is allowed; only the lantern guide ends a stalled stage |
| Canvas 2D | Several full-screen parallax layers, hundreds of tinted sprites and additive glows: a WebGL 2 batcher does this in a handful of draw calls and tint is free; canvas 2D has no cheap tint |
| WebGL 1 or canvas fallback renderer | The player app's web view supports WebGL 2; a plain message is shown otherwise |
| A game framework | The kit says 2D starts without a library; the batcher is 170 lines |
| Network, accounts, saving | Not allowed in a game package |

## Art and sound

- All pictures are drawn by `tools/make-art.mjs` with canvas paths in a headless browser: no third-party art. Output: two sprite pages, six parallax strips, a glyph atlas.
- The glyph atlas is baked by `tools/make-font.mjs` from Noto Sans CJK Traditional Chinese Bold (SIL Open Font License 1.1); the font file is passed in and is not kept here. Licence text: `licenses/` and `public/licenses/third_party.txt`.
- All sounds are synthesised by `tools/make-audio.mjs`: effects are mono WAV, peak at -3 dBFS; music is AAC `.m4a` at -16 LUFS integrated; every file passes through a steep low-pass far below the game-sound ceiling and is measured again after encoding with the Studio's own check.
- Nobody has listened to the music or effects on speakers while writing this: measured, not heard.

## Open questions for the next playtest

- Is 8 ticks of coyote and 15 of jump buffer enough for a small child on a real mat, or too forgiving for adults?
- Does walking by holding a tile tire the legs over four minutes? (No required stepping rate exists; walking needs one foot held.)
- With the feet resting in the middle, is it comfortable to hold left or right with one foot and tap front or back with the other? Does the holding foot lift by accident, and is 4 ticks of release grace enough?
- Do the captain numbers above feel right: the 2 s leave hold, the 0.75 s lock on the results screen?
- Are the gap widths and the jump distance fair when the foot lands late?
- Is the team strike window (48 ticks) easy enough to hit by accident, and does the pair notice it?
- Does the helper feel like a partner or a nuisance?
- Is the boss too long alone (16 life)?

## Last playtest

None with people. Scripted bots with two feet each (one walk tile held, the other foot tapping front or back) cleared the game for one and two players and the fuzz runs finished; screenshots were read from the Studio's preview.
