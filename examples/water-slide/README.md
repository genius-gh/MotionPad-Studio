# Water Slide (滑水道)

A cooperative example game for the mat. Two to four players stand around one swim ring on a water
slide. Every player has one action, push: a step on any of your tiles pushes the ring away from
where you stand. Nobody can steer on their own, so the fun is the tacit agreement. One player who
keeps pushing sends the ring into the bank; pushes from both sides go straight. The screen is a real
3D scene (slide, water, ring, riders), not a picture of the mat.

Tags in `game.json`: `arcade`, `coop`, `sync` (the list is `mpstudio tags`).

## Try it on Plaza

[Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/vt4st5dndmtvojqqriuocspdde): the game's page on
MotionPad Plaza, where it runs in the browser and the keyboard stands in for the mat. To play it on
the mat with your feet, use MotionPad Play, the app that plays Plaza's games on a phone
([Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play),
[App Store](https://apps.apple.com/app/id6847628737)).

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
- Pushes by different players within a fraction of a second add up. When both have real force they
  are a "sync push", which scores. A steady rhythm pushes harder than mashing, and mashing never
  makes a sync push.
- One side pushing alone spins the ring and leans it into the bank. Take turns, or push together.
- There is no fail state. A team that struggles gets some help: after a long time the water tows
  the ring along, and when a player stops pushing for 12 s the others get a little help steering
  around rocks. The help never lifts the ring off a bank.

### Menus

One player is the captain (crown and seat number on the screen) and runs the course choice and the
results page with their feet; the hint bar at the bottom draws the tiles to step, lit in the
captain's colour. Other players' steps only make them wave. Anyone can also touch an option. The
captain is the one the player app names (`MotionPad.captain`), and a change there holds at once, also
while the game is paused or in a run. When the app names nobody, the first player to step leads and a
touch on a seat's badge makes that seat captain.
The "ready" page before the first run is for everyone: each player steps once; after a wait the
captain can start with those who are ready.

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

### Languages

繁體中文, 简体中文, English and 日本語. The game uses the language its host asks for
(`MotionPad.language`, and `languagechange` while it runs), otherwise the browser's. Japanese gets
日本語; Chinese marked as Traditional or as Taiwan, Hong Kong or Macau gets 繁體中文, other Chinese
简体中文; any other language gets English. The title stays 滑水道 in both kinds of Chinese.

## Example prompts, rewritten for this README

A game like this can start from one sentence to your agent and grow one request at a time. These
are examples of what you could say at each stage, rewritten for this README to match the finished
game; they are not a record of what was said while it was made.

| Stage | You could say |
|---|---|
| Start | "Make a co-op game with three.js for two to four players: they stand around one swim ring on a water slide, and a step on any of a player's tiles pushes the ring away from where that player stands. Nobody can steer alone, so going straight takes agreement." |
| Add a feature | "Add three courses, a lazy river, rapids with slalom gates, and falls with narrow stretches and drops, with stars to collect and boost pads, and let the first player to step pick the course with their feet." |
| Fix a problem | "Mashing pushes as hard as a steady rhythm. Make a steady stroke push hardest, let fast mashing keep only part of the force, and make pushes from different players within a fraction of a second add up." |
| Polish | "Help a team that struggles without taking over: after a long time let the water tow the ring, and when someone stops pushing for a while, steer the ring a little around rocks, never off a bank." |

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

With nobody on the mat the game can show itself (`"attract"` in `game.json`; add `?attract=1` to the
preview's address): two players go down the falls course over and over, without menus or results.

## Layout of the project

- `src/rules.js`, `courses.js`, `planner.js`, `pad-map.js`: the game logic. Fixed 1/60 s step,
  deterministic, no rendering or DOM. `autopilot.js` is a policy over game state used by the
  tests and the screenshot script.
- `src/flow.js`, `menu.js`: what a step does on each screen. `menu.js` is a copy of the starter
  kit's menu module; `flow.js` joins it to the rules and has no DOM.
- `src/steps.js`: the steps that would help now and the steps the screen asks for now, which
  `window.__probe()` reports for simulated players (`mpstudio playtest . --play`).
- `src/world.js`, `view.js`, `track.js`, `textures.js`: three.js rendering.
- `src/hud.js`, `menu-ui.js`, `shapes.js`, `strings.js`, `audio.js`, `main.js`: interface, text
  (four languages), sound, wiring.
- `tools/synth.mjs`: synthesises every sound. `tools/shots.mjs`: drives the game through
  keyboard events in headless Chrome and takes screenshots (`--layout`, `--players`, `--course`,
  `--lang`, `--captain`, `--skill`, `--size`, `--only title,ready,play,bank,results,summary`; every shot
  checks the game is on the screen it names and stops otherwise).
- `tools/subset-font.py <tc|sc|jp> <variable-font.ttf>`: one font subset per script, each holding
  every character its languages show, including the hint-bar words of `menu.js`. The few characters
  the Simplified Chinese source font lacks are drawn by the Traditional Chinese subset, which every
  language lists second.
- `tools/cover.mjs`: draws `public/cover.webp` with the game's own view in headless Chrome, at
  3840 x 2160 scaled to 1920 x 1080. `tools/cover-scene.js` holds where the run stops and the camera.
- `licenses/`: three.js (MIT) and Noto Sans TC, SC and JP (SIL OFL 1.1).

The sounds are synthesised offline: nothing above 16 kHz, music at -16 LUFS, effects peaking
at -3 dBFS.
