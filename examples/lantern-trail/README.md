# Lantern Trail (燈火小徑)

A two-player side-scrolling adventure for a 3 x 3 floor mat. Each player steers a small hero with four cells under their feet, fights gentle monsters, picks up stars and hearts, and together they carry the light through three short stages and a boss. One player works too: a helper plays the second hero.

Tags in `game.json`: `adventure`, `coop`, `quest` (the list is `mpstudio tags`).

The screen shows a real game world, not a picture of the mat. The mat is only the controller. The game reads it only through `window.MotionPad`.

## Try it on Plaza

[Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/ccj42vlsfpu7ulomi2xds2kiyi): the game's page on MotionPad Plaza, where it runs in the browser and the keyboard stands in for the mat. To play it on the mat with your feet, use MotionPad Play, the app that plays Plaza's games on a phone ([Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play), [App Store](https://apps.apple.com/app/id6847628737)).

## How to play

Layout `cross2`: each player's four tiles are laid out as a plus around where they stand. The game reads the tile's position name (`key`), never the cell number, so the two players play the same way:

| Position | Action |
|---|---|
| left | walk left |
| right | walk right |
| front | jump |
| back | attack |

```
        front (jump)
 left (walk) [feet] right (walk)
        back (attack)
```

(Player 1's plus is the four corner cells of the mat, player 2's the four edge cells. After the tiles are laid out the cell numbers no longer say which tile is where, so nothing in the game uses them.)

Why this way: the feet rest in the middle. One foot goes to the left or right tile and stays there to walk; the other foot is free to tap the front tile (jump) or the back tile (attack) and come back. Jumping while walking is that move: hold left with one foot, step front with the other. Both feet on left and right at once cancel each other, so the walk simply stops. The mapping is drawn on screen all the time as the same plus, and a tile lights up while it is held.

Gentle rules for feet: holding a walk tile walks; a quick foot bounce does not stop the walk (a released tile keeps acting for 4 ticks); a jump step a little early or a little late still jumps; the attack turns to the nearest foe by itself and keeps swinging while the back tile is held.

Menus: one player is the captain (a crown and the seat number appear when two people play; with one person there is no crown and the helper hero is never a captain): the one the player app names (`MotionPad.captain`; a change there holds at once, also while the game is paused or in a stage), and when it names nobody, the first player to step, or whoever's seat badge is touched after that. Only the captain's steps move a menu: left is previous, right is next, front is OK, back is back, and holding back for 2 seconds leaves. The other player's steps make their hero wave. Every option can also be touched. The title is "Start"; the results screen offers "Play again" and "Back to title". The hint bar at the bottom draws the tile to step for each menu action.

Playing together: hit the same foe within a second for a team strike; stand on a plate so the partner can pass the crystal gate; stay close to a fallen partner to lift them; stay near each other for a bonus. There is no fail-out: a fall costs a few points, a stalled stage is completed by the lantern guide, and every run ends with a score and one of four lantern ranks.

Keyboard in the Studio preview: Q W E / A S D / Z X C are cells 1 to 9, so Q is player 1's front tile and W is player 2's.

Languages: Traditional Chinese, Simplified Chinese, English and Japanese. The game shows the app's display language (`MotionPad.language`) and follows it when it changes; when the app sends none, the browser's language list decides. For Chinese the script decides (`Hant` or `Hans`); without one, Taiwan, Hong Kong and Macau mean Traditional and any other region Simplified. Any other language is shown in English.

## Example prompts, rewritten for this README

A game like this can start from one sentence to your agent and grow one request at a time. These are examples of what you could say at each stage, rewritten for this README to match the finished game; they are not a record of what was said while it was made.

| Stage | You could say |
|---|---|
| Start | "Make a side-scrolling adventure for two players in plain WebGL 2D: each player's four tiles are a plus, where left and right walk, front jumps and back attacks. Together they fight gentle monsters through three short stages and a boss. One player can play too, with a helper hero in the second seat." |
| Add a feature | "Add things that need both players: a team strike when both hit the same foe within a second, a plate one player stands on to open a crystal gate for the other, and lifting a fallen partner by staying close." |
| Fix a problem | "The walk stops when a foot bounces on the tile, and a jump stepped a little early is lost. Keep a released walk tile acting for a few ticks, and still jump on a step just before landing or just after leaving a ledge." |
| Polish | "Feet cannot aim: turn each attack to the nearest foe by itself. Give hits weight with a short freeze on a kill, a little screen shake and particles, but no full-screen flashes." |

## Build and test

This folder is an example inside the MotionPad Studio repository and uses its tools. From the repository root:

```sh
npm ci
node src/cli/mpstudio.mjs build examples/lantern-trail
node src/cli/mpstudio.mjs check examples/lantern-trail --session-audio
node src/cli/mpstudio.mjs preview examples/lantern-trail
node --test examples/lantern-trail/test/*.test.mjs
```

`mpstudio export examples/lantern-trail` signs the package; a page opens for you only if your author key has a passphrase.

`?stage=1` or `?stage=2` on the preview address starts at a later stage (used by the screenshot tool).

With nobody on the mat the game can show itself (`"attract"` in `game.json`; add `?attract=1` to the preview's address): it goes straight into the last stage, the one with every kind of foe and the boss, and begins it again after the bonuses, without a title or results.

## Generators

The art, the glyph pages, the cover and the sound are generated by scripts, and their outputs are committed under `public/`.

- `node tools/make-art.mjs` draws all sprites and backgrounds (headless Chrome, canvas paths; nothing downloaded).
- `node tools/make-font.mjs <Noto Sans TC> <Noto Sans SC> <Noto Sans JP>` bakes the characters each language uses into one glyph page per language from OFL font files you supply (Noto Sans CJK in Traditional Chinese, Simplified Chinese and Japanese; the variable fonts work, the pages use the bold weight). It stops if a font lacks a character, and writes lossless WebP (needs `cwebp`).
- `node tools/cover.mjs <Noto Sans TC>` draws the cover with the same art code at twice the size and saves it as a 1920 x 1080 WebP (`public/cover.webp`).
- `node tools/make-audio.mjs` synthesises the effects and music, encodes the music, and measures the result (needs `afconvert` or `ffmpeg`).
- `node tools/shots.mjs <out-dir>` plays the game with a scripted pair of feet through the preview and takes screenshots; `--size 844x390` sets the window, `--lang ja-JP` the browser's language and `--host-lang zh-Hans` the app's display language.

## Layout of the code

- `src/core/` the rules: fixed timestep, no DOM, no clock, no Math.random. `game.js` players, stages, camera, score; `enemies.js` foes, boss, pickups; `ai.js` the helper; `levels.js` stage data; `params.js` every tunable number.
- `src/render/` WebGL 2 sprite batcher, scene and HUD, effects.
- `src/core/menu.js` is a copy of the kit's menu module and `src/menu-ui.js` its HTML layer (the captain, the hint bar with the tile pictures, the crown tag) in the heroes' colours; the menu state lives in the rules and is advanced by the same fixed step.
- `src/steps.js` the steps that would help now and the steps the screen asks for now, which `window.__probe()` reports for simulated players (`mpstudio playtest . --play`); `src/prompts.js` says which prompt boxes are up, for the scene and for it.
- `src/strings.js` the texts of the four languages and the choice of language.
- `src/audio.js` playback with a voice limit; `src/main.js` wiring.
- `test/` the page wiring on a stand-in page, the game showing itself, rules, boss, scripted full clears for one and two players, menu flow, seeded fuzz of random events, and the four languages (the same texts, every character on its glyph page, every line fits).
- `DESIGN-CHOICES.md` the techniques picked and rejected, with parameters; `CONCEPT.md` the concept.

## Licences

Code, pictures and sound: Apache License 2.0 with the repository. Text glyphs: Noto Sans CJK under the SIL Open Font License 1.1 (`licenses/`).
