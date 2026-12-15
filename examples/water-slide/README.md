# Water Slide (滑水道)

A cooperative example game for the mat. Two to four players stand around one swim ring on a water
slide. Every player has one action, push: a step on any of your tiles pushes the ring away from
where you stand. Nobody can steer on their own, so the fun is the tacit agreement. One player who
keeps pushing sends the ring into the bank; pushes from both sides go straight. The screen is a real
3D scene (slide, water, ring, riders), not a picture of the mat.

Tags in `game.json`: `coop`, `sync` (the list is `mpstudio tags`).

## How to play

- Step on any tile of your group: that is a push. Which tile does not matter. The ring is pushed
  away from you, forward and to the side, and the rider in your colour and shape stands where your
  push comes from and shows an arrow on the water for about a second each time you push.
- Where you stand decides the way: the groups are laid out left to right as the player app shows
  them. The one on the left pushes the ring to the right (and forward), the one on the right pushes it
  to the left, inner players push more forward, outer players more sideways.
- Collect stars, ride the boost pads, avoid rocks, gate posts and the banks, and cross the finish
  line. Three courses: a lazy river, a winding rapids, and a falls course with narrow stretches and
  drops.
- Pushes by different players within a fraction of a second add up (a "sync push"). A steady rhythm
  pushes harder than mashing.
- One side pushing alone spins the ring and leans it into the bank. Take turns, or push together.
- There is no fail state. A team that struggles gets some help: after a long time the water tows
  the ring along, and when a player stops pushing for 12 s the others get a little help steering
  around rocks. The help never lifts the ring off a bank.

### Menus

The first player to step is the captain (crown and seat number on the screen) and runs the course
choice and the results page with their feet; the hint bar at the bottom says which tiles. Other
players' steps only make them wave. Anyone can also touch an option. The "ready" page before the
first run is for everyone: each player steps once; after a wait the captain can start with those who
are ready.

| Captain's group | How the captain steps |
|---|---|
| `cross2` (a plus of four tiles) | left = previous, right = next, front = OK, back = back (hold 2 s = leave) |
| `pairs4` (a left and a right tile) | left = previous, right = next, both together = OK (standing still never chooses) |

### Who stands where

| Players | Layout | Groups, left to right | Push direction away from straight ahead |
|---|---|---|---|
| 2 | `cross2` (one plus each) | 0, 1 | 40 degrees to the right, 40 to the left |
| 2 | `pairs4` (two of the four pairs) | the two seated groups | 40 right, 40 left |
| 3 | `pairs4` | the three seated groups | 55 right, straight, 55 left |
| 4 | `pairs4` | 0, 1, 2, 3 | 60 right, 20 right, 20 left, 60 left |

Seats are whichever groups people stepped on: with fewer than four, the seated groups are ranked
left to right and share the directions above. Colours always come with shapes: red circle, yellow
square, green triangle, purple diamond. The group's tiles are drawn on screen as they are laid out
(a plus, or a left and a right tile), not as a 3 x 3 mat. There is no custom three-player layout:
custom layouts are for authors who make their own games.

Keyboard simulation in the Studio preview: Q W E / A S D / Z X C are cells 1 to 9.

## Build and run

```
npm install
npm test                 # logic tests (node:test)
npm run synth            # regenerate the sound files in public/assets
npm run build            # mpstudio build
npm run check            # headless playtest, including the session audio check
```

Preview with `mpstudio preview .` from the Studio CLI. `?scale=1` fixes the render scale (it
otherwise adapts); `?layout=cross2` or `?layout=pairs4` (with `&players=2..4`) picks a layout.

## Layout of the project

- `src/rules.js`, `courses.js`, `planner.js`, `pad-map.js`: the game logic. Fixed 1/60 s step,
  deterministic, no rendering or DOM. `autopilot.js` is a policy over game state used by the
  tests and the screenshot script.
- `src/flow.js`, `menu.js`: what a step does on each screen. `menu.js` is a copy of the starter
  kit's menu module; `flow.js` joins it to the rules and has no DOM.
- `src/world.js`, `view.js`, `track.js`, `textures.js`: three.js rendering.
- `src/hud.js`, `menu-ui.js`, `shapes.js`, `strings.js`, `audio.js`, `main.js`: interface, text
  (zh-TW and English), sound, wiring.
- `tools/synth.mjs`: synthesises every sound. `tools/shots.mjs`: drives the game through
  keyboard events in headless Chrome and takes screenshots (`--layout`, `--players`, `--course`,
  `--lang`, `--captain`, `--skill`, `--size`, `--only title,ready,play,bank,results,summary`; every shot
  checks the game is on the screen it names and stops otherwise). `tools/subset-font.py`: the font
  subset (it also covers the hint-bar words of `menu.js`).
- `licenses/`: three.js (MIT) and Noto Sans TC (SIL OFL 1.1).

The sounds are synthesised offline: nothing above 16 kHz, music at -16 LUFS, effects peaking
at -3 dBFS.
