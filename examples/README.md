# examples

Finished games, source only: build output (`dist/`, `.godot/`, `node_modules/`, `.mpsg` files) is never committed. Each folder has its own `README.md` (how to play, how to build, and example prompts for an agent, rewritten for that README) and a `DESIGN-CHOICES.md` (which techniques it uses). Build any of them with `mpstudio build <folder>` and verify with `mpstudio check <folder>`.

All five are public on [MotionPad Plaza](https://motionpad-plaza.genius-gh.com/): a game's page runs it in the browser, with the keyboard standing in for the mat. To play them on the mat with your feet, use MotionPad Play, the app that plays Plaza's games on a phone ([Google Play](https://play.google.com/store/apps/details?id=com.geniusholdings.motionpad.play), [App Store](https://apps.apple.com/app/id6847628737)).

| Folder | Stack | What it shows | Try it on Plaza |
|---|---|---|---|
| `neon-grid/` | three.js, esbuild | a one-player rhythm game: a chart, tiered judging by the step's own time, sound scheduled on the audio clock, pause and resume | [Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/u3seyx2bmlorwgrglyj7obngev) |
| `lava-hop/` | Godot 4.7 (GDScript) | a one-to-two-player hopping game on the `cross2` layout (each player's four cells are a D-pad on a 4x4, 6x6 or 8x8 board of slabs that crack and fall): a seeded rules layer with a proven always-reachable-safe-slab invariant, a fixed 1/60 s step, the `godot` build hook, a custom page and boot script, baked fonts | [Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/giejvqlskhm6tqgxl2up2bwxbt) |
| `water-slide/` | three.js | two to four players push one swim ring down a slide (`cross2`, `pairs4`): every player has a single action, a push whose direction comes from where they stand, so going straight takes agreement; captain-operated menus with the kit menu module | [Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/vt4st5dndmtvojqqriuocspdde) |
| `pedal-pals/` | Godot 4.7 (GDScript) | two to four players pedal a kart round a track on `pairs4` (each player has a left and a right tile, alternating feet builds speed; items, lanes and catch-up): a seat's kart sleeps until its first step, captain-operated menus with the kit menu module, a number, colour and shape per mat group | [Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/pco6avod7u3rh23cehju5rpi2b) |
| `lantern-trail/` | WebGL 2D | a one-to-two-player side-scroller on `cross2`: actions mapped by laid-out position (`left`, `right`, `front` = jump, `back` = attack), a helper for a lone player, captain-operated menus | [Try it on Plaza](https://motionpad-plaza.genius-gh.com/games/ccj42vlsfpu7ulomi2xds2kiyi) |

The `neon-grid` and `lava-hop` games were retro-fitted to Studio's project format; their `DESIGN-CHOICES.md` says what the code does, not what was planned.
