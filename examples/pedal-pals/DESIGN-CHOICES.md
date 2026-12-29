# Design choices: Pedal Pals (踏踏小車隊)

Concept: one to four players share the mat (`pairs4`: two cells each, one per foot) and race little pedal karts three laps around a looping track. Stepping left, right, left, right pedals; two quick steps on one foot change lane; items on the track help or slow; the kart behind is helped so slower riders finish near faster ones. The screen is the race itself, never a picture of the mat. A round lasts 60 to 90 seconds. Nobody is eliminated.

## The ten questions of `technique-picker`

1. Timed or free? Free, with a rhythm bonus (cadence and an even beat), not a hit window. The step response techniques that apply are `debounce`, `instant-feedback`, `foot-alternation`.
2. Mat-shaped or scene? A scene controlled by cells (`camera-smoothing`, `acceleration-friction`).
3. Players: two to four on `pairs4` (`presence-colour-groups`, `join-leave` (a seat wakes by stepping), `voice-limit`).
4. Anything on a timer? Items sit still on the track; no enemy attacks, so no `telegraphing`; the only timed cues are the countdown, the "final lap" banner and the foot cue for a rider who has stopped.
5. Learnable in ten seconds? Yes, by doing (`teach-by-doing`, `contextual-prompt`, `signifiers`, `mapping-visible`).
6. Watched from two to four metres? Yes (`legibility-safe-area`, `silhouette-colours`).
7. Mid-range phone? Yes (`frame-budget`, `batching-overdraw`, `avoid-hitches`).
8. Longer than three minutes? No: 60 to 90 s, no `fatigue-pacing` machinery beyond a low top cadence.
9. Compared between skills? Yes (`catch-up`, `visible-mastery`).
10. Flashes, shake, loud audio? None of the first two; audio is soft and capped (`voice-limit`, `sound-variation`).

## Picked

| Technique | Why this game needs it | Parameters (all in `scripts/core/race_sim.gd` unless noted) | Test |
|---|---|---|---|
| `foot-alternation` | the pedal: a stroke is a step on the other foot than the last one | stroke gain 0.4, power decay 0.6 per second, power cap 1.5, speed = top speed x min(1, power)^1.25, top speed 160 px/s | `suite_pedal` |
| `debounce` | a second foot within 0.14 s is a bounce or a jump, not a stroke | 0.14 s | `suite_pedal` "chatter" |
| rhythm "groove" (part of `foot-alternation`) | an even beat is worth more than speed alone, so rhythm matters | each stroke within 35 percent of the previous gap adds one level, 0 to 4, each level +8 percent stroke gain; a gap over 1.4 s resets | `suite_pedal` |
| `hold-vs-tap` (inverse) | one foot repeated must not be a good strategy | a repeat on the same foot adds 0.012 power (a stroke adds 0.4) | `suite_pedal` "mashing" |
| `chord-window` (reused for the double step) | steering without a third control | two steps on one foot 0.07 to 0.38 s apart move one lane that way; cooldown 0.7 s; three lanes | `suite_steer` |
| `acceleration-friction` | the kart should feel heavy, not twitch | response 3.2 per second (ice 1.7), coast 1.3 (sand 1.7, ice 0.55) | `suite_pedal`, `suite_flow` |
| `catch-up` | riders of very different pace on one screen | kart behind the leader: up to +65 percent speed, full effect at 650 px behind (starts at 150 px); a leader more than 300 px ahead of the second gives back up to 18 percent over 900 px. Deliberately stronger than the 10 to 20 percent the technique file suggests: at half the cadence (see below) 20 percent is not enough to finish near each other | `suite_catchup` |
| `visible-mastery` | the speed bar and the groove show effort | speed bar on every card, pedals light up when a foot is down | picture |
| `presence-colour-groups` | tell four karts apart from three metres | colour AND shape: 1 red circle, 2 yellow square, 3 green triangle, 4 purple diamond; the shape is also on the helmet and on the card; a place badge on the marker once the race starts (on the grid and in the title it would rank karts that are not racing) | picture |
| `join-leave` | seats may be empty or wake late | a seat wakes at its first step; a sleeping kart is dimmed, left out of the camera, the catch-up and the finish; a sleeping seat starts from the grid by stepping; nobody joins inside the game, the lobby check-in is final | `suite_finish` |
| `teach-by-doing` | no one reads | the title and the grid are playable; the grid lets the karts roll up to a gate (warm-up of 4 to 10 s) and the card of a player who has not done 6 strokes lights the foot to step next | `suite_flow` |
| `contextual-prompt` | the cue appears only when needed | foot cue on the card until 6 strokes, and in the race for a rider who has made no stroke for 3 s, until the next one (`Flow.REMIND_AFTER`); the lane tip and item legend only on the grid | `suite_steps`, picture |
| position names, not cell numbers | the owner ruled that actions follow the laid-out tiles; after `pairs4` is laid out a seat is a left tile and a right tile | the rules read only `left` and `right` (`RaceSim.feed`); no cell number is used for any decision | `suite_pedal`, `suite_menu` |
| `signifiers`, `mapping-visible` | which tile is mine | every card shows the laid-out pair, a left pad and a right pad, and lights it when the foot is down; no cell number is shown | picture |
| captain menus (`MatMenu`) | one person runs a menu so the others cannot change it under them | the captain the host names leads, else the first player to step; each seat has two tiles, so the captain's scheme is `pair`: left previous, right next, both tiles within 0.1 s confirm the option focused before the first foot (a single step moves only once that window has passed, and standing still never confirms); the hint bar draws the captain's own tiles with the ones to step lit, both for OK; other players' steps make their pill hop and never move the cursor; touch works on every option; a hand can pick the captain on a seat's pill, unless the host named one (it is changed there, so the two never disagree); the hint bar sits between the corner cards in every menu | `suite_menu` |
| ready pages | "shall we start" is everyone's call | the title and the grid are everyone-ready pages: a seat ticks with a step (on the grid after 6 strokes, as before), the karts still roll; the captain's next step starts after 10 s with those who ticked; the grid also keeps its own 10 s cap | `suite_menu` |
| route | the player app merges foot chatter in menus | `setRoute("menu")` on the track choice and the podium, `"game"` everywhere else (the title and the grid are played with the feet) | by hand |
| `instant-feedback` | a step must answer at once | pedal tone, a ring at the kart, the pad lights, the feet of the rider turn | picture |
| a demonstration of itself | a web site and the preview video show the game with nobody on the mat | when `MotionPad.attract` is true: races on the frost track one after another, off at once, about 60 s each, with the items where one fixed seed puts them; `next` has the riders change lanes for boosts and bubbles and off the puddles, which it leaves out otherwise; `window.__probe()` then has a `score`, the distance of all karts, for a demonstration is judged by the score and the state | `suite_attract` |
| `camera-smoothing` | frame everyone | one shared camera, zoom 1.0 to 1.4 to fit the awake karts with a margin, eased (2.2 per second), never leaves the world | picture |
| `legibility-safe-area` | TV overscan, and phones wider than 16:9 | cards 22 px from the edge of the logical screen, markers flip under the kart near the top; the scenery goes on 240 px past each side of the 1920 x 1080 world (that is up to 20:9), and the camera keeps what a wider screen shows inside the world; past that the ground goes on, the meadow's bands with it, and nothing in the side strips crosses its edge, so a screen wider than 20:9 shows plain ground there without a seam | picture |
| `silhouette-colours` | karts on a road | dark outline on every kart, road colours chosen to contrast with the four player colours on each track | picture |
| `voice-limit`, `sound-variation` | no wall of sound | 8 voices, pedal tones rate-limited to 55 ms per sound, pitch varied by 1.2 percent per groove level only | by ear (not done) |
| `batching-overdraw`, `frame-budget`, `avoid-hitches` | phone: each polygon drawn costs a draw call and fresh GL buffers, and the web build's GL ids grow with them | 2D only; the track and scenery are drawn into a texture when a race is set up (`track_bake.gd`, again only when the window's size needs a finer one; that one frame is long on a phone); every small picture (karts, markers, items, particles, HUD plates) is painted once into one texture (`art.gd`) and drawn as rectangles from it with one shared material; a marker redraws only when what it shows changes, the particles only while some live; the font is a pre-baked distance field so no glyph is rasterised while playing; one pool of 160 particles; no post-processing; two sound worklets of the engine replaced by ones that send the page far fewer messages (README "Memory on an iPhone") | WebGL calls per frame counted in headless Chrome, and a phone run (README "Frame cost on phones") |
| `determinism-replay`, `event-log-replay` | a seeded race must repeat | fixed step 1/60 s, all randomness from one seed per race (item layout); same seed and same events give the same results | `suite_races` "replay" |
| `event-ordering` | events arrive between frames | the autoload queues JavaScript events and delivers them at the start of the next frame; intervals use the event's own time | `suite_flow` pause test |
| `fuzz-invariants` | no crash, no stall | 24 seeds of random events (bad players, bad keys, up without down, time going backwards) over 200 s each; finite numbers, power in range, each screen leaves within its limit | `suite_fuzz` |
| `toybox-first` | it is fun to just pedal | the title is already a toy | picture |
| four languages | the player app runs in Traditional Chinese, Simplified Chinese, English and Japanese | one language on screen at a time, larger than a two-line pair could be; the host's `MotionPad.language`, else the browser's, picked as the menu module picks it (`MatMenu.pick_lang`); a `languagechange` switches every screen and the loading cover; Simplified Chinese and Japanese draw with font subsets of their own in front of the Traditional Chinese one | `suite_text`, `suite_menu`, pictures in each language |
| `real-playtest` | numbers are guesses | listed under open questions | not done |

## Captain numbers (untested starting points)

Nobody has stepped on a real mat with these; they come from the menu module and from the old screens.

| Number | Value | Where |
|---|---|---|
| Both tiles together confirm (and a single step waits this long before it moves) | 0.1 s | `chord_ms` in `menu.gd` |
| Everyone-ready page: captain may start without the rest | after 10 s | `ready_wait_ms` |
| After a hand changes the captain, steps are ignored | 1.5 s | `change_ignore_ms` |
| Captain quiet, someone else steps: hint where to change it (the app, or by hand) | 20 s quiet, hint 4 s | `idle_ms`, `idle_hint_ms` |
| Steps ignored when the track choice opens (the feet are still pedalling) | 1.0 s | `Flow.SELECT_GRACE` |
| Steps ignored when the podium opens | 2.5 s | `Flow.PODIUM_PROMPT` |
| Track choice starts the race by itself if the captain never steps | 15 s | `Flow.SELECT_MAX` |
| Pill hop after another player's step | 0.6 s | `Hud.WAVE_S` |

Standing still confirms nothing: only the captain's chord, a touch, or the 15 s cap on the track choice leaves a menu.

## Rejected

| Technique | Why not |
|---|---|
| `tiered-hit-windows`, `input-buffer`, `coyote-grace`, `strength-floor`, `target-magnetism` | nothing is timed against a target |
| `hitstop`, `screen-shake`, `squash-stretch`, `juice-bundle` | no impact moments; the one big moment (a zip pad) gets sparks and a flame only |
| `telegraphing`, `anticipation-overshoot` | no hazard attacks a player |
| `look-ahead` | the whole track fits on one screen |
| `group-split-eight`, `turn-taking`, `shared-goal-feedback` | four at most, all at once, competitive |
| `mat-edge-safety`, `rest-on-home` | cell 5 is never needed and nobody has to move between cells |
| `fatigue-pacing`, `flow-and-rests`, `idle-reentry` | the round is about a minute; the top cadence (about 1.7 strokes a second) is under the two per second the mat guidance allows; a quitter coasts, nothing is lost |
| `accessibility-switches`, `flicker-stability` | no flashing; reduced-motion switch not built yet (listed below) |
| `render-scale`, `input-to-photon` | the page caps the canvas at 1080 lines and a device pixel ratio of 2 (`shell/boot.js`) and nothing more; input-to-photon is not measured |
| watch-the-replay | the race is deterministic so it could be done; not built because the podium and "step to race again" cover the loop |
| a hold or double-step on a corner cell to exit | the player app has its own exit; the game never ends the session |
| the leave hold of the captain menu | a two-tile seat has no back tile (`pair` scheme), and the player app has its own exit |

## Numbers that are guesses

Every number above is a starting point chosen by playing scripted bots, never measured on a real mat or with people. Race times with the scripted bots, 4 players at 1.8, 1.4, 1.0 and 0.75 strokes a second: 51 to 77 seconds (`suite_catchup`, `suite_races`). The cadence people really manage on a real mat is not known.

## Test bounds

Values the rule tests hold the game to, with what the current game does (scripted bots, deterministic):

- Race spread, `suite_races`: slowest finisher under 1.5 times the fastest. The game gives 1.0002 (2 players), 1.08 (3) and 1.39 (4, efforts 1.8 to 0.75 strokes a second). 1.5 is the line past which the catch-up is not doing its job for the widest field; it sits 8 percent over what the game gives, so a weaker catch-up fails it.
- Curve radius, `suite_track`: tightest radius over the lane half width plus 10. The tightest curve is 140 (dunes), 150 (frost), 170 (meadow) against a half width of 123, a margin of 17 at the least; 10 leaves the inside lane a clear gap from the centre line, and a margin of 20 would reject the dunes track as drawn.
- Track height, `suite_track`: every sampled point under 960 of 1080 and over 130, the same margin at top and bottom for the lap counter and the markers. The lowest point is 922 (frost) and the highest 174, so the bound has 38 to spare.
- Catch-up, `suite_catchup`: four riders from 1.8 to 0.9 strokes a second finish within 15 percent of each other. They finish 66.4 to 69.6 seconds, 5 percent apart; the bound was 40 percent, which no regression of the catch-up could reach, so it is now 15.

## Open questions for the next playtest

- Is 0.14 s the right chatter gap on a real mat? Does the left/right foot order survive a person who shuffles?
- Does a double step (0.07 to 0.38 s) trigger by accident while pedalling fast? On a real mat a bounce may produce one.
- Is the catch-up too strong for the fastest riders (they may feel the leader is slowed)? It is the single most visible fairness lever: `ASSIST_MAX`, `LEAD_MAX`.
- Is 0.1 s the right chord window on a real mat: wide enough for two feet landing together, short enough that the cursor still feels immediate? And is 1 s enough to keep the last pedal steps of the title from moving the cursor (a fast left-right stroke would be a chord)?
- Do two players on a mat find it natural that only one of them chooses? Does the crown say it clearly enough from three metres?
- Is the zoom (up to 1.4) comfortable for the person who gets motion sick? Lower `ZOOM_MAX` in `scripts/game.gd` to 1.0 for a fixed view.
- Are the markers readable from three metres on a real TV?
- Frame rate on an iPhone, and on a phone with the game filling the screen as it does when the player app listens to a real mat (a mid-range Android phone held about 60 frames a second with the app's on-screen pad, README "Frame cost on phones").

## Last playtest

No people yet. Scripted bots only (see `tools/shots.mjs`, `test/`).
