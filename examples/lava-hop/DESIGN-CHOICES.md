# Design choices: Lava Hop 0.2

Picked with `skills/technique-picker`. Numbers are the ones in `project/scripts/config.gd`. Nothing was tuned on a real mat or with people: every threshold here was tuned against scripted bots only.

Concept: one or two players on the `cross2` layout. Each player's four cells (front, left, right, back) are a D-pad that hops a character one slab on a 4x4, 6x6 or 8x8 board over lava. Slabs crack with a warning, break, fall and come back. Easy 60 s, normal 75 s, hard 90 s. The whole family can play together; nobody is out for long.

## Picked
| Technique | Why this game needs it | Parameters | Where |
|---|---|---|---|
| `telegraphing` | every player must see which slab goes, and have time to hop | crack (zig-zag, emptying ring, "!"), then the last 24 ticks blink white-hot, then break. Warning at least 0.83 s (one step plus a reaction); floors 1.9 s easy, 1.6 s normal, 1.3 s hard, each 0.3 s or more above that minimum; not colour-only | `config.gd`, `rules.gd` `_start_crack`, `tile.gd` |
| `input-buffer` | hops should not be lost or doubled | one hop in the buffer for 18 ticks, newest wins; the hop lock is 12 ticks, so at most 5 hops a second at the limit and about 3 to 4 at a relaxed pace; no auto-repeat | `rules.gd` `press`, `_hop` |
| `debounce` | a foot bounce on a mat must not be two hops | a press within 4 ticks of the same cell is ignored | `rules.gd` `press` |
| `instant-feedback` | the hop commits at the press | the character jumps at once, lands with a squash and a dust puff | `hopper.gd` |
| `squash-stretch` | readable weight on a small character | landing squash, bump on a blocked hop, spawn pop | `hopper.gd` |
| blocked hop costs nothing | the edge and lava never punish a slip | a hop off the board or onto lava is refused, a 6-tick lock, a bump and a soft sound | `rules.gd` `_hop` |
| `presence-colour-groups` | two players must be told apart without colour | P1 red circle with a circle badge, P2 yellow square with a square badge, white rim, ground ring | `hopper.gd`, `game.gd` |
| `mapping-visible` | see which tile is which direction | a small legend per player drawn as the tiles lie once the mat is taken apart: a plus, front on top, back at the bottom, left and right beside (never the 3x3 grid); arrows, and in Chinese and Japanese the one-character names 前 後 左 右 (Simplified 后); in English the arrows alone, because a word that fits a tile cannot be read at phone size and the plus already says which tile is which; P1 circles in red, P2 rounded squares in yellow; a tile lights up while held | `pad_glyph.gd` |
| `identity` | the game must work the way the runtime numbers players, not the way a cell table does | a step belongs to `event.player` and its direction is `event.key` (front, back, left, right); a seat is the player index the host gave, so one person is always player 0 whichever cross they stand on, and the legend lights the tiles of that player's own cells. The only cell lookup left is `UNSEATED_CELLS`, for a step with no player when no lobby seated anyone (the unhosted preview), where it lets the empty seat join | `session.gd` `_who`, `config.gd`, `motionpad.gd` |
| `join-leave` | the lobby's check-in is the authority on who plays; without a lobby a second player may arrive at any time | with a host (`MotionPad.source` is not `keyboard`) the seated list is final: no join by stepping, steps with no player are ignored (not even a wave), and no panel, legend, prompt, character or result row is drawn for that seat. Without a host (the bare page, the keyboard preview) a step on an empty seat's tile seats that player at title, difficulty, count-in and results (the step only joins, and never takes the crown). Leaving is the captain holding back for 2 s, or the leave option | `session.gd`, `motionpad.gd`, `game.gd` |
| captain menus (`menus.md`) | one person must run the difficulty select and the results, or two sets of feet fight over the cursor | `MatMenu` copied from the Godot starter kit (`menu.gd`, plus `set_seat` for a player who joins later). Seats have four tiles, so the `dpad` scheme: left and right move, front confirms, back goes back (select: title, results: difficulty select), holding back leaves. The captain the host names leads, else the first seated player to step; a lone seated player leads with no crown. Crown and seat number in the captain's colour sit on the focused card or option, on the seat badge, and the other player's step only bounces their badge. A touch or click picks any card or option for anyone; touching a seat badge makes that seat captain, unless the host named one (it is changed there, so the two never disagree), and steps are ignored for 1.5 s after a change. The fixed hint bar is the module's entries (`hint_items`) in the language on screen, each with the captain's four tiles and the one to step lit in the captain's colour, as the kit's board draws it. Menus use route `menu`, the count-in and play `game`. Untested starting points from the module: 2 s leave hold, 1.5 s ignore after a change, 20 s idle hint, 4 s hint | `session.gd`, `menu.gd`, `game.gd` |
| `fatigue-pacing` | 60 to 90 s must not wear anyone out | the first crack at 4 s, difficulty ramps with progress, gems cap at 2 or 3 | `director.gd`, `config.gd` |
| `flow-and-rests` | rests between patterns | beat 3.0 s down to 2.0 s (easy), 2.6 to 1.5 (normal), 2.2 to 1.1 (hard); patterns avoid repeating a kind | `director.gd` |
| catch-up: ghost return | nobody is eliminated for long | at 0 hearts the player is a ghost for 8 s (cannot burn, half-value gems), then comes back with one heart | `rules.gd` |
| burn and respawn | a mistake is cheap and quick | one heart, a 1.1 s fall, a respawn on the nearest safe slab, 2 s of protection | `rules.gd` |
| absent player | a player who steps off the mat | after 15 s without a step the player is away (cannot burn, wakes on a step); all away for 20 s returns to the title | `rules.gd`, `session.gd` |
| `determinism-replay` | testable fairness | fixed 1/60 s step, seeded generator, logic apart from views | `rules.gd`, `dev/test_*.gd` |
| `fuzz-invariants` | the safe slab guarantee must hold everywhere | an independent checker over 100 seeds for each of 3 sizes and 1 or 2 players, plus a seeded fuzz of random input | `dev/test_fair.gd`, `dev/test_session.gd` |
| test entry that cannot pass by accident | a test script that does not parse makes `godot --script` exit 0 | `game.json` runs only `dev/run_tests.gd`, which loads each suite itself, fails if one does not load or does not return its `OK <name> <n> checks` result, and exits 1 | `dev/run_tests.gd`, `dev/testkit.gd` |
| `event-ordering` | steps arrive after the step | the join, press and pause events go into a queue, drained on the fixed step | `motionpad.gd`, `game.gd` |
| `teach-by-doing` | nothing to read before the first hop | the count-in already lets you hop, and a banner says which cell does what for a few seconds | `game.gd` |
| `screen-shake` (capped) | weight on a burn | 14 on a burn, 5 on a break, decaying quickly | `game.gd` |
| `legibility-safe-area` | 8x8 on a phone | one type scale; the board has the same footprint for every size, so 8x8 slabs are 140 by about 100 logical pixels (about 45 px tall on a 390 px phone); floating texts stay inside the screen | `game.gd` |
| languages | the host decides the language; a second line in another language made every text smaller | every word in Traditional Chinese, Simplified Chinese, English and Japanese (`text.gd`), one language on screen: the host's `MotionPad.language`, and again on its `languagechange` (Play may send it after the game has read the first value), else the browser's. A change writes every word on screen again and clears the words that show for about a second (those that float up from the board, which a pause holds, and the one in the middle) rather than leave them in the old language (`dev/test_language.gd` plays the scene headless to check it). Each language's characters drawn with its own Noto Sans subset (`tools/make_font.py`) | `text.gd`, `game.gd`, `motionpad.gd`, `shell/boot.js` |
| drawing cost on phones | a phone's main thread waited on WebGL for much of each frame; on a Galaxy A35 a frame took about 18.5 ms before this and 9.5 ms after (the flat memory there is mainly the build's change to the web runtime, not this) | what moves every frame batches and builds no buffers (`disc.gd`); slab warning marks in the slab shader; static menu frames with a fading white pulse frame; pictures, labels, tags and the hint bar drawn again only on a change | `disc.gd`, `tile.gd`, `tile.gdshader`, `hopper.gd`, `gem.gd`, `pad_glyph.gd`, `hint_bar.gd`, `game.gd` |
| `avoid-hitches`, `render-scale`, `voice-limit` | as before | sounds and glyphs warmed before the loading screen goes; one player per sound with a minimum gap; a short music fade-in | `game.gd`, `shell/boot.js` |
| a demonstration of itself | a web site and the preview video show the game with nobody on the mat | when `MotionPad.attract` is true: rounds of the 6x6 board one after another, without title, menus, count, banner or results, their pressure 0.35 further on from the first second (as the board behind the title); the hopper takes the shortest way to a gem, round the holes and over slabs that still hold, and its hops are part of the probe's `state`, for both gems can lie out of reach for longer than the 8 s a demonstration may stand still | `session.gd` `attract`, `rules.gd` `path_dir`, `config.gd` `ATTRACT_*`; test `test_attract` |
| pause and exit | host pause must be safe | the board stops, buffers clear, resume gives a 3 s count; the music and any playing effect ramp down over 0.25 s before they stop and the music ramps back up on resume, because a hard stop mid-wave is a click that the whole-session sound check measures (it read -42 dB in a 4096-sample frame at the pause) | `session.gd`, `game.gd` |

## Rejected, or not in the code
| Technique | Why not |
|---|---|
| `hitstop` | a hop game needs no freeze; it would delay the next hop |
| `tiered-hit-windows` | no timed target; the judgment is contact with lava |
| `coyote-grace` | the 0.83 s minimum warning already gives more room than a grace window |
| `accessibility-switches`, `flicker-stability` | not implemented: the white-hot blink and the shake have no switch |
| `real-playtest` | not done: nobody has played it on a mat or a phone |
| three or more players | the layout is for two |
| a title that is a menu | any step starts; only the first step claims the lead when nobody has it |
| leaving by a long hold of one fixed cell (0.2) | the actions follow position names now, and the captain's back is the one hold |

## Dropped from 0.1
`burn.gd`, `wave_gen.gd` and their tests, the ignite and game-over sounds, the one-player rules and the nine-cell design.

## Open questions for the next playtest
- Is 1.9 s of warning on easy right for a first-time player, and 1.3 s on hard for practised ones?
- Is a 12-tick hop lock too slow or too fast on a real mat?
- Can the 8x8 slabs be read on a phone from where the players stand?
