# Genres and mechanics for mat games

From "I want a game like X" to a mat design. Each genre below says which layout, which mapping pattern, which mechanics and which `technique-picker` techniques to start from. Everything here is a starting point: none of these genres has been played on a real mat yet. Tune by watching people.

Two rules hold in every section:

- **Two tiles per player** are always a real adjacent pair of `pairs4`: seat 1 has cells 1 and 2, seat 2 has 3 and 6, seat 3 has 9 and 8, seat 4 has 7 and 4 (`layouts.md`). Never pair cells that do not touch. **Four tiles per player** are a `cross2` group (the corners or the edges), so four tiles each works for one or two players only. Cell 5 has no sensor and is never required.
- The screen shows each player's own tiles as they lie, with the verbs that apply right now, never a cell number (`SKILL.md`, "Telling a player which tile to step"). Menus may also be touched; gameplay never relies on touch (`menus.md`).

## Picking a genre

Start from three facts in the concept (`concept-template.md`): how many players, timed or free, mat-shaped or a scene.

| Players | Timed (a clock or a tempo pushes) | Free (no clock, or a loose one) |
|---|---|---|
| 1 | high-pressure time management (solo kitchen), shared-vehicle adventure (one pilot) | sandbox survival and building, complementary-ability puzzles (switch between two characters) |
| 2 | high-pressure time management, physically tethered co-op, shared-vehicle adventure | complementary-ability puzzles, tethered co-op, sandbox building |
| 3 to 4 | shared-vehicle adventure, high-pressure time management | sandbox building (one shared base), complementary-ability puzzles (three or four roles) |
| 5 to 8 | none of these as written; one tile each fits party and reaction games better (`group-split-eight`) | same |

- A game everyone shares, one for a single learner or collector, one without winning, a story: `SKILL.md`, "Four more ways to play".
- All five genres are **scenes controlled by cells**, not mat-shaped games. A mat-shaped game (targets land on the 3x3) does not need this page.
- With two tiles per player, use the scheme described in `mapping-patterns.md` as "two tiles per player: hold to move, both to interact". With four tiles per player, use the cross: left and right move, front and back carry the two actions that feel most like forward and back in this game.
- If the concept needs more than two verbs at a time per player, it needs either four tiles (so at most two players) or verbs that change with where the player stands (the context scheme). Do not add a third verb by tap versus hold unless `hold-vs-tap` feedback is drawn.

## The two-tile context scheme, in one paragraph

Hold left or right to move along a path (a deck, a counter, a corridor); step both together to interact with what you stand at. At a station, left and right take that station's verbs: the driver's seat steers, the ladder climbs, the boiler shovels, the repair bench hammers, the navigation console turns the map, the crane arm swings, the shop browses; both together again leaves the station or drops what you carry. The full pattern is in `mapping-patterns.md`. Two things make it work on a mat: a `chord-window` so "both together" forgives feet that land a little apart, and a prompt over the player's character that always shows the current two verbs and the both-together verb, in the player's colour and shape.

## Shared-vehicle adventure (共同載具冒險)

**Core loop.** Everyone lives on one vehicle (a ship, a train, a walking house) that travels through danger. Players run between stations to steer, fire, repair and refuel, and the vehicle survives only if the stations are covered.

- **Players and layout.** 2 to 4 on `pairs4`; it also runs with 1 (one pilot hops between stations, the vehicle is slower and kinder). Two tiles each is enough because the verbs come from the station, and four seats make "who covers what" the game.
- **Controls.** The two-tile context scheme. Stations: driver's seat (left and right steer), cannon (left and right aim, both fires; or auto-fire while seated, see `target-magnetism`), boiler (each step shovels, alternating is faster, `foot-alternation`), repair bench (step to hammer a leak), ladder (left and right climb up or down a deck).
- **Mechanics combined.** Free positioning, operating stations, co-driving, division of labour, carrying items (fuel, cannonballs), inertia (the vehicle).
- **Add first.** `contextual-prompt`, `chord-window`, `presence-colour-groups`, `shared-goal-feedback`, `telegraphing`, `flow-and-rests`.
- **Hard on a mat, and how to soften it.**
  - Shovelling and hammering invite stamping: cap the useful rate near two steps per second, so faster stepping adds nothing (`fatigue-pacing`).
  - Four players looking for their own character on a busy ship from 3 m: big characters, the player's shape above the head, the station a player stands at lit in their colour.
  - Damage arriving while everyone is busy: telegraph each threat for several seconds and let the vehicle coast safely when nobody steers.
- **Round and calmer mode.** One leg of the journey per round, with a calm stretch (open water, a station stop) in the middle. Calmer mode: fewer leaks, the vehicle self-steers on straight stretches, no sinking (the vehicle limps instead).
- **Closest example.** `water-slide` is the nearest: several players move one shared object and have to agree. It has no stations or moving around a vehicle; nothing in `examples/` shows the context scheme yet.

## Complementary-ability puzzles (能力互補解謎)

**Core loop.** Each character can do something the others cannot (one is heavy and presses plates, one is small and fits through gaps, one carries light). A room opens only when the players combine their abilities in the right order.

- **Players and layout.** 2 on `cross2` (four tiles each: walk left and right, front = ability, back = interact); 3 to 4 on `pairs4` with the context scheme. With 1 player, let them switch characters, or give a helper that follows simple orders (as `lantern-trail` does for a lone player).
- **Controls.** Cross for two players; with `pairs4`, hold to move and both together to use the ability. Abilities are passive where possible (the heavy one presses a plate by standing on it), so the feet only walk.
- **Mechanics combined.** Asymmetric abilities, contraptions, spatial puzzles, free positioning, synchronised movement (two plates held at once).
- **Add first.** `toybox-first`, `contextual-prompt`, `signifiers`, `shared-goal-feedback`, `idle-reentry`, `determinism-replay`.
- **Hard on a mat, and how to soften it.**
  - Thinking while standing: no clock by default; resting on home is always safe (`rest-on-home`).
  - Puzzles that need fine positioning: snap to stopping spots (a plate, a ledge) instead of free pixel positions (`target-magnetism`).
  - Telling abilities apart from 3 m: give each character one silhouette and one colour, and draw the ability's target (the plate, the gap) in that character's colour (`silhouette-colours`).
  - Two players needing to act at the same moment: make holds last (a plate stays down while stood on) rather than asking for a simultaneous step.
- **Round and calmer mode.** One room per round; a stuck group gets a hint after a quiet spell (`stuck-help`). Calmer mode: hints come sooner, and the last step of a puzzle can be done by the helper.
- **Closest example.** `lantern-trail` in part: its helper stands on a plate and lifts the player, and a team strike needs both players. It is an action side-scroller, not a puzzle game.

## High-pressure time management (高壓時間管理)

**Core loop.** Orders arrive on a clock (a kitchen, a post office, a repair shop). Players pick up, process and deliver along a short production line before each order's timer runs out.

- **Players and layout.** 2 to 4 on `pairs4`; 1 works as a solo shift with fewer stations. Two tiles each, because the verbs come from the station and four seats split the line.
- **Controls.** The two-tile context scheme: hold to walk along the counter, both together to pick up or put down, and at a station left and right are its verbs (chop, stir, wrap). Carrying uses the "carrying" state: while you hold an item, both together drops or hands it over.
- **Mechanics combined.** Production line, division of labour, carrying items, operating stations, free positioning, management (the order queue).
- **Add first.** `contextual-prompt`, `chord-window`, `telegraphing`, `flow-and-rests`, `fatigue-pacing`, `catch-up`.
- **Hard on a mat, and how to soften it.**
  - The genre's tempo pushes past two steps per second: make station work time-based (stand at the stove and it cooks) rather than step-based, so the pressure is in routing, not stamping.
  - Reading many small order cards from 3 m: show at most three orders, each as one big picture with a draining ring, never text.
  - Players blocking each other on a narrow counter: let characters pass through each other.
  - Failure spirals: a missed order costs points, not lives; the next order waits for an idle team (`catch-up` slows the clock for a struggling team).
- **Round and calmer mode.** One shift per round; a lull every 40 to 60 s where no new orders arrive. Calmer mode: no order timers, only a shift clock.
- **Closest example.** None. `pedal-pals` shows `pairs4` seats waking by stepping and captain menus, which this genre also needs.

## Physically tethered co-op (物理捆綁協作)

**Core loop.** The players' characters are tied together (a rope, a shared plank, a sofa carried between them). Moving anywhere takes agreement, and the fun is the negotiation and the near-falls.

- **Players and layout.** 2 on `cross2` (four tiles each give walk plus one action: jump or brace); 2 to 4 on `pairs4` (left and right only: each player pulls their end). Two players is the sweet spot; three or four on one rope gets chaotic, which can be the point.
- **Controls.** Cross: hold left or right to walk, front to jump, back to brace (stop and anchor the rope). `pairs4`: hold to move, both together to brace. The tether is physics: each end pulls the other.
- **Mechanics combined.** Synchronised movement, balance, inertia, free positioning, carrying items (the shared object is the item).
- **Add first.** `acceleration-friction`, `coyote-grace`, `chord-window`, `shared-goal-feedback`, `camera-smoothing`, `catch-up`.
- **Hard on a mat, and how to soften it.**
  - Jumping together means stepping together: give a wide window and let the jump wait for the partner (`chord-window`, `input-buffer`).
  - Holding a direction for long stretches tires the legs: keep paths short between safe ledges where nothing needs holding.
  - Falls feel unfair when the partner caused them: the rope catches the fallen player and the partner pulls them up.
  - From 3 m the rope's tension must read at a glance: colour and thickness change with strain.
- **Round and calmer mode.** One climb or crossing per round, with ledges as rests. Calmer mode: the rope cannot snap, and a braced player cannot be pulled off.
- **Closest example.** `water-slide`: one ring, every player pushes from their side, going straight takes agreement. It has no tether physics or jumping.

## Sandbox survival and building (沙盒生存建設)

**Core loop.** Gather resources around a small map, build and upgrade a base, and survive a threat that comes on a schedule (night, a storm, a tide). Each day the base grows.

- **Players and layout.** 1 on `full` or one `cross2` seat; 2 on `cross2`; 3 to 4 on `pairs4` with one shared base. Four tiles suit building (more verbs); two tiles work if building happens at a workbench station.
- **Controls.** Cross: left and right walk, front gathers or uses what is in front, back opens the build ring at a spot (left and right pick, front places, back cancels). `pairs4`: the context scheme, with building only at a workbench (left and right choose a blueprint, both together places it) and the shop as a station. Gathering is automatic while you stand at a resource (each step speeds it a little).
- **Mechanics combined.** Gathering, building, raising and growth, management, free positioning, carrying items.
- **Add first.** `toybox-first`, `contextual-prompt`, `target-magnetism`, `idle-reentry`, `flow-and-rests`, `determinism-replay`.
- **Hard on a mat, and how to soften it.**
  - Sandbox play is long, and legs need stops: cut it into days with a summary and a save between days, so a group can stop after any day.
  - Choosing from many blueprints with feet: show three or four at once, as big pictures, and the rest on further pages (`mapping-patterns.md`).
  - Free placement needs precision feet do not have: build on a grid of fixed spots that snap (`target-magnetism`).
  - The threat must be visible long before it arrives: a sky that darkens, a bar that fills (`telegraphing`).
- **Round and calmer mode.** One day per round; the threat at the end of the day is short. Calmer mode: no threat, only building (a creative mode).
- **Closest example.** None.

## Mechanics

Each row: what the mechanic is on a mat, how it is controlled, what the screen must show, and the mat-specific trap. "Context scheme" means the two-tile scheme above; "cross" means a `cross2` seat.

| Mechanic | On a mat | Controls (pattern, tiles) | Show on screen | Pitfall on a mat |
|---|---|---|---|---|
| Free positioning (自由跑位) | Walk anywhere along a path or a small map | Run by holding: hold left or right (context scheme or cross) | The player's shape over their character; where they can stop | Fine stopping spots; snap to stations instead of pixels |
| Operating stations (操作設備) | Stand at a machine and its verbs take over your two tiles | Context scheme: both together to sit down or leave | Over the station: its two verbs and the leave verb, in the player's colour | Players forget they are seated; show the seated state on the character |
| Co-driving (共同駕駛) | Two or more players share one control (one steers, one throttles; or the sum of pushes) | Co-push (`mapping-patterns.md`) or one station per role | Each player's share of the control (an arrow per player) | One player can drown the others out; cap each share |
| Asymmetric abilities (非對稱能力) | Each player's character can do one thing others cannot | Cross front or context-scheme both-together | Silhouette per ability; targets drawn in the owner's colour | Too many abilities to remember; one per character |
| Contraptions (機關) | Plates, levers, doors, lifts the players trigger by standing or stepping | Standing on a spot (passive) or both together at a lever | The link between a switch and what it moves (a line, a shared colour) | Simultaneous timing; use plates that stay down while stood on |
| Spatial puzzles (空間解謎) | Push blocks, route paths, line up mirrors | Cross (push by walking into) or context scheme | A ghost of where a move will land | Undo by stepping is costly; give a reset station |
| Division of labour (分工) | The work only gets done if roles split | Any; roles come from stations, not seats | Which stations are covered and which are idle | One player does everything on two tiles; make stations far apart |
| Carrying items (物品搬運) | Pick up, walk, put down or hand over | Context scheme "carrying" state: both together picks up and drops | The item above the carrier's head; where it is wanted | Dropping by accident when both feet land; use `chord-window` and a short grace |
| Production line (流水線) | Raw item, steps of processing, delivery | Stations along a line; carrying between them | Each item's stage as a picture; a queue of at most three orders | Step-based processing drives stamping; make processing time-based |
| Balance (平衡) | Keep a shared object or a body upright | Co-push (each side pushes its way), or hold to lean | A tilt meter and which side is heavy, big and central | Sustained holding tires; let balance recover when nobody pushes |
| Inertia (慣性) | Things keep moving and take time to stop | Run by holding with acceleration | Speed and the stopping distance ahead | Feels unresponsive; react at once visually even if the body is heavy (`acceleration-friction`, `instant-feedback`) |
| Synchronised movement (同步移動) | Players must move or act at the same moment | Each player's own tiles, judged together | A shared count-in and each player's ready mark | Feet land apart; wide `chord-window`, and let the first player wait for the others |
| Gathering (採集) | Stand at a resource and collect | Standing is enough; each step speeds it a little | A fill ring on the resource; the haul above the character | Rapid stamping to gather faster; cap the rate (`fatigue-pacing`) |
| Building (建造) | Place structures on fixed spots | Cross build ring, or a workbench station with the context scheme | The structure's ghost on the spot; cost in pictures | Free placement and long menus; snap to spots, three or four choices |
| Management (經營) | Spend resources, choose upgrades, keep a queue moving | Between rounds, in a menu (touch allowed) or at a shop station | Few big numbers; what a choice changes | Spreadsheet screens nobody reads from 3 m; keep it to one choice at a time |
| Raising and growth (養成) | Something grows across rounds (a pet, a garden, a crew) | Fed by play results, not by extra steps | Growth as a visible change in the thing itself | Grind that asks for endless steps; let it grow by what was done, and keep it between visits |

## Tags from the genre and the mechanics

The tag list (`mpstudio tags`, version 3) has six groups. Its Genre group (`kind`) is the kind of game a store files it under (arcade, puzzle, racing and so on), not the five designs on this page; the tables give the ids that match this page's genres and mechanics, and the group each id is in. Choose in this order: first the Genre, at least one, and the Play mode (`mode`); then Mechanics (`mechanic`), Theme & look (`theme`) and Occasion & mood (`mood`); add Movement (`move`) when what the feet do is part of the appeal. At most 8 in all: 3 from Mechanics and 2 from each other group. Suggest them for `tags` in `game.json` (and in `CONCEPT.md`). Pick the mechanics that carry the game, not every one it touches.

| Genre | Tag ids |
|---|---|
| Shared-vehicle adventure | `adventure` (Genre) |
| Complementary-ability puzzles | `puzzle` (Genre) |
| High-pressure time management | `rush` (Genre) |
| Physically tethered co-op | `coop` (Play mode); choose the Genre from what the players do |
| Sandbox survival and building | `survival` (Genre), `build` (Mechanics) |

| Mechanic | Tag ids |
|---|---|
| Free positioning | `roam` (Movement) |
| Operating stations | none |
| Co-driving | `driving` (Genre), `coop` (Play mode) |
| Asymmetric abilities | none |
| Contraptions | `contraption` (Mechanics) |
| Spatial puzzles | `puzzle` (Genre) |
| Division of labour | `roles` (Play mode) |
| Carrying items | `carry` (Mechanics) |
| Production line | `rush` (Genre) |
| Balance | `balance` (Movement) |
| Inertia | `physics` (Mechanics) |
| Synchronised movement | `sync` (Movement) |
| Gathering | `gather` (Mechanics) |
| Building | `build` (Mechanics) |
| Management | `manage` (Mechanics) |
| Raising and growth | `nurture` (Mechanics) |

A game outside these five genres, or one whose design gives no Genre tag, still needs one: pick it with `mpstudio tags --group kind` by what the players do (for example `arcade` for short rounds played for a score, `rhythm`, `dance` or `sports`).

## Related

- `mapping-patterns.md`: the patterns named here, including the two-tile context scheme.
- `layouts.md`: which cells each seat gets.
- `menus.md`: the captain, and why menus may be touched.
- `technique-picker`: the techniques named here, and the questions that pick more; its `kinds.md` has a line for each Genre tag, including those not on this page.
