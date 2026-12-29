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
| Forgiving gaps | No harsh pits | shallow gaps 160 to 190 px wide with a jump that covers 360 px; ground check uses both feet; a fall costs 50 points and a bubble back to the last ground at least 60 px from the edge, never health; who fell into a gap does not walk into it again, however the walk tile is stepped on: they stop at its edge (`edgeRoom`) under the jump prompt until they jump. Without that a held walk tile took them in 79 times a minute, 50 points each | `levels.js`, `waitAtEdge()`, tests "a gap costs score", "a hero who walks into a gap", "a walk tile that is" |
| Telegraphing | Every attack is announced | wind-ups: crouch 40 ticks, bat 55, roller 78, spitter 60, boss swoop 80 and slam 70, each with a red mark above the foe and a sound; nothing hits before the mark ends | `enemies.js` |
| Anticipation and recovery | Foes pause visibly after attacking: the window to hit back | hop rest 70, roller dizzy 120, boss dizzy 130 to 170 | `enemies.js` |
| Presence colours plus shapes | Two players must be told apart from 3 m and by colour-blind people | red and a circle, yellow and a square, mark above each head, in the panels and on the tiles | `scene.js` |
| Mapping by position name | After the tiles are laid out as a plus, the cell number says nothing about where a tile is; the owner ruled that behaviour must match intent | left walks left, right walks right, front jumps, back attacks, for both players; nothing in the rules reads a cell number | `KEY_ACTIONS` in `game.js`, tests "actions follow the position name" |
| Mapping always visible, as the laid-out plus | People look down for a tile and lose the screen; a 3 x 3 picture would show the old mat, not what they laid out | a plus per player in the top band (front on top, back below, left and right beside), lit while held; large version on the title and small ones on the results screen | `plusPad()` |
| Menus by the captain | One person runs a menu so the others cannot change it under them; the menu module of the kits does the bookkeeping | the captain the host names leads, else the first player to step; while the host names one, a touch on a badge in the game does not change it, so the two never disagree; a four-tile seat uses left = previous, right = next, front = OK, back = back (hold 2 s = leave); the other player's step makes their hero wave; touch works on every option; the hint bar at the bottom draws the tile to step (the kit's tile pictures) and keeps to one line on a phone (below about 810 px of width its text goes under 22 px, to 18 px at least); the options, the seat badges and the captain banner stand on the hint bar, the badges in a column at the left, beside the options, which move right rather than run into them on a narrow phone; every option keeps room for the crown tag, so the tag never covers a label; with one person there is no crown and the helper is never a seat | `src/core/menu.js`, `menu-ui.js`, `handleMenu()`, `test/menu.test.mjs` |
| Teach by doing, contextual prompts | Standing people do not read | walk, jump and attack prompts per player, each gone as soon as that player has done it once; jump prompt only near the first stream, and in every stage over a hero who waits at the edge of a gap they fell into; attack prompt only when a foe is near; the boxes in the middle (team strike, fallen partner, plate, shield) show one at a time, a fallen partner first | `prompts()` |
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
| One player, helper | One person can play alone | the helper uses the same input functions, plays slightly slower, stands on the plate, lifts the human | `ai.js` |
| Object pools, no per-frame allocation in drawing | Mid-range phone | particle pool of 360, one dynamic vertex buffer, up to 6000 quads per call | `fx.js`, `gl.js` |
| Render scale fallback | Large screen on a weak phone | after 90 slow frames the backing store drops to two thirds | `main.js` |
| A lost picture comes back | A phone may take the WebGL context away (little memory, a long stay in the background) | the run waits, all pictures are loaded again, the run goes on from where it was | `main.js` `pictures`, `gl.js` `restore`; `test/page.test.mjs` |
| Voice limit and small pitch changes | No clutter | at most 10 voices, 45 ms cool-down per sound, pitch within plus or minus 6 percent on four sounds, a limiter on the master | `audio.js` |
| Legibility and safe area | Seen from afar | all text at least 30 px on 1080, HUD in the top 210 px, nothing important in the outer 70 px; prompt bubbles grow with their text and stay inside that margin; on the title the heroes stand 64 px and the plus pictures 90 px higher, clear of the menu and the seat badges | `scene.js` |
| A demonstration of itself | A web site and the preview video show the game with nobody on the mat | when `MotionPad.attract` is true a run is the last stage alone (every kind of foe, then the boss), opened without its name across the picture; the bonuses show for 240 ticks in place of 330 and the next run begins; about 52 seconds a run, never 6 seconds without a change of the score | `createGame({ attract })` in `game.js`, `STAGE.attractClearTicks`, `main.js`; test "a demonstration opens in play" |
| Text in four languages | The app can be set to Traditional Chinese, Simplified Chinese, English or Japanese | the app's display language wins, then the browser's list, else English; one glyph page per language, only the page shown is on the GPU; the game listens for `languagechange` only when the runtime has `language`, because an older app throws on an event it does not know; a glyph page that does not load leaves the language already shown (at the start, the first other page that loads), and a change drops the floating words of the old language; every line is measured against the room its place has, the results columns up to the plus picture beside them, in a test | `strings.js`, `main.js`, `render/assets.js`, `test/strings.test.mjs` |
| Title music at once | Nobody touches the screen on a mat | the game asks for sound as soon as it has loaded, and the player app's web view lets it start; where a browser still waits for a gesture, the first step or touch starts it | `main.js` |
| Scripted-event tests, fuzz, replay by seed | Rules must hold for any feet | 101 tests, scripted clears whose feet never hold more than two tiles or step faster than four times a second, fuzz of random position-name events for 1 and 2 players, menu fuzz, determinism test | `test/` |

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

- All pictures are drawn by `tools/make-art.mjs` with canvas paths in a headless browser: no third-party art. Output: two sprite pages and six parallax strips. The cover is drawn by `tools/cover.mjs` from the same code at a larger scale.
- The glyph pages are baked by `tools/make-font.mjs` from Noto Sans CJK Bold (SIL Open Font License 1.1): Traditional Chinese for the Traditional Chinese and English pages, Simplified Chinese and Japanese for theirs, with Traditional Chinese filling any character one of them lacks. The font files are passed in and are not kept here. Licence text: `licenses/` and `public/licenses/third_party.txt`.
- All sounds are synthesised by `tools/make-audio.mjs`: effects are mono WAV, peak at -3 dBFS; music is AAC `.m4a` at -16 LUFS integrated; every file passes through a steep low-pass far below the game-sound ceiling and is measured again after encoding with the Studio's own check.
- Nobody has listened to the music or effects on speakers while writing this: measured, not heard.

## Open questions for the next playtest

- Is 8 ticks of coyote and 15 of jump buffer enough for someone new to the mat, or too forgiving for someone used to it?
- Does walking by holding a tile tire the legs over four minutes? (No required stepping rate exists; walking needs one foot held.)
- With the feet resting in the middle, is it comfortable to hold left or right with one foot and tap front or back with the other? Does the holding foot lift by accident, and is 4 ticks of release grace enough?
- Do the captain numbers above feel right: the 2 s leave hold, the 0.75 s lock on the results screen?
- Are the gap widths and the jump distance fair when the foot lands late?
- Is the team strike window (48 ticks) easy enough to hit by accident, and does the pair notice it?
- Does the helper feel like a partner or a nuisance?
- Is the boss too long alone (16 life)?

## Last playtest

None with people. Scripted bots with two feet each (one walk tile held, the other foot tapping front or back) cleared the game for one and two players and the fuzz runs finished; screenshots were read from the Studio's preview.
