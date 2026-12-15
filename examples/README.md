# examples

Finished games, source only: build output (`dist/`, `.godot/`, `node_modules/`, `.mpsg` files) is never committed. Each folder has its own `README.md` (how to play, how to build) and a `DESIGN-CHOICES.md` (which techniques it uses). Build any of them with `mpstudio build <folder>` and verify with `mpstudio check <folder>`.

| Folder | Stack | What it shows |
|---|---|---|
| `neon-grid/` | three.js, esbuild | a one-player rhythm game: a chart, tiered judging by the step's own time, sound scheduled on the audio clock, pause and resume |
| `lava-hop/` | Godot 4.7 (GDScript) | a one-to-two-player hopping game on the `cross2` layout (each player's four cells are a D-pad on a 4x4, 6x6 or 8x8 board of slabs that crack and fall): a seeded rules layer with a proven always-reachable-safe-slab invariant, a fixed 1/60 s step, the `godot` build hook, a custom page and boot script, baked fonts |
| `water-slide/` | three.js | two to four players push one swim ring down a slide (`cross2`, `pairs4`): every player has a single action, a push whose direction comes from where they stand, so going straight takes agreement; captain-operated menus with the kit menu module |
| `pedal-pals/` | Godot 4.7 (GDScript) | two to four players pedal a kart round a track on `pairs4` (each player has a left and a right tile, alternating feet builds speed; items, lanes and catch-up): a seat's kart sleeps until its first step, captain-operated menus with the kit menu module, a number, colour and shape per mat group |
| `lantern-trail/` | WebGL 2D | a one-to-two-player side-scroller on `cross2`: actions mapped by laid-out position (`left`, `right`, `front` = jump, `back` = attack), a helper for a lone player, captain-operated menus |

The `neon-grid` and `lava-hop` games were retro-fitted to Studio's project format; their `DESIGN-CHOICES.md` says what the code does, not what was planned.
