# Term index

All 309 terms, with a verdict for mat games. Look a word up here before adding anything the user names.

- USE: take it as it is. ADAPT: a good idea, but the mat changes the numbers or the form. Both are in the table, with where to read more.
- RARE: seldom needed on a mat; use it when the idea needs it. Listed by reason below the table.
- NO: the package cannot do it.

| # | Term | Verdict | Read | Note |
|---:|---|---|---|---|
| 1 | Coyote time | ADAPT | [coyote-grace](techniques/coyote-grace.md) | Keep "foot was on the cell" true for a short grace after release so a late step still counts; add to any ledge, jump or platform action. |
| 2 | Jump buffering | ADAPT | [input-buffer](techniques/input-buffer.md) | Remember a step that arrives slightly before the action is legal and fire it when legal; add when actions have a recovery or cooldown. |
| 3 | Input buffering | USE | [input-buffer](techniques/input-buffer.md) | One-slot queue for a cell event that lands during an uninterruptible animation; add to any game with attack or move recovery. |
| 4 | Hitstop | ADAPT | [hitstop](techniques/hitstop.md) | Brief freeze on a successful hit for weight; keep short, never freeze the audio or beat clock; add to fighting or smash actions. |
| 6 | Screen shake / trauma | ADAPT | [screen-shake](techniques/screen-shake.md) | Small decaying shake driven by a 0..1 trauma value; add to big impacts only, cap it low, ship an off switch (TV size magnifies it). |
| 7 | Camera lead / look-ahead | ADAPT | [look-ahead](techniques/look-ahead.md) | Camera shows more space in the move direction so players see what is coming; add to side-scrollers and runners. |
| 8 | Camera damping | USE | [camera-smoothing](techniques/camera-smoothing.md) | Frame-rate independent smoothing of camera follow; add to any moving camera so cell-driven jerks do not whip the view. |
| 9 | Acceleration curves | ADAPT | [acceleration-friction](techniques/acceleration-friction.md) | Ramp speed up while a movement cell is held so one short step is a small nudge and a held foot is a run; add to cell-driven movement. |
| 10 | Deceleration / friction | ADAPT | [acceleration-friction](techniques/acceleration-friction.md) | Glide to a stop after cell up so the gap between alternating feet does not stutter the motion; add with 9. |
| 12 | Variable jump height | ADAPT | [hold-vs-tap](techniques/hold-vs-tap.md) | Hold time of the jump cell picks 2 or 3 jump heights; add only if the jump needs more than one height. |
| 15 | Corner correction | ADAPT | [step-response-and-forgiveness](step-response-and-forgiveness.md) | Nudge the avatar past a small collision corner instead of blocking; add to cell-driven walkers in tight levels. |
| 16 | Ledge forgiveness | ADAPT | [coyote-grace](techniques/coyote-grace.md) | Make landing and platform edges generous; pair with 1; add to any platforming. |
| 19 | Animation cancelling | ADAPT | [input-buffer](techniques/input-buffer.md) | Let a new cell event interrupt recovery frames so fast footwork is not swallowed; add to action games with recovery. |
| 20 | Animation principles | USE | [anticipation-overshoot](techniques/anticipation-overshoot.md) | Wind-up before an action, overshoot after; cheap way to make steps and enemies readable; add to every character. |
| 21 | Squash and stretch | USE | [squash-stretch](techniques/squash-stretch.md) | Short scale pulse on stepped cell or landing as instant feedback; add everywhere, 10 to 30 percent amount. |
| 22 | Easing curves | USE | [easing](techniques/easing.md) | Ease-out on all UI and camera moves; add as the default tween. |
| 26 | Procedural animation | ADAPT | [impact-and-juice](impact-and-juice.md) | Spring-follow tails, weapons, UI bobs for life with no art cost; add when art budget is small. |
| 28 | Juice | USE | [juice-bundle](techniques/juice-bundle.md) | Many small reactions per event; add to every scoring or hit event, each layer individually switchable. |
| 29 | Feedback layering | ADAPT | [juice-bundle](techniques/juice-bundle.md) | Combine sound plus visual per event (no haptics available); add to every key event. |
| 32 | Aim assist / magnetism | ADAPT | [target-magnetism](techniques/target-magnetism.md) | Snap a throw, jump or pick to the nearest valid target when the step is imprecise; add to any "choose target" action. |
| 33 | Dead zones / response curves | ADAPT | [strength-floor](techniques/strength-floor.md) | Use the strength value as a floor so brushes and shuffles do not count; add when false triggers appear. |
| 35 | Telegraphing | USE | [telegraphing](techniques/telegraphing.md) | Show danger well before it lands; for feet make the warning several times longer than thumb games; add to every hazard. |
| 36 | Weight / heft | ADAPT | [hitstop](techniques/hitstop.md) | Heavy feel from wind-up plus hitstop plus sound; add to one or two signature actions only. |
| 37 | Momentum preservation | ADAPT | [acceleration-friction](techniques/acceleration-friction.md) | Do not zero speed on state changes so alternating steps feel like one gait; add to walking and running scenes. |
| 38 | Core loop | USE | [toybox-first](techniques/toybox-first.md) | The 10 to 30 second repeat must be fun alone; define it first. |
| 39 | Meta loop | ADAPT | [collection-album](techniques/collection-album.md) | A goal that outlasts one sitting (a book, a town, a story), kept on the device with no account; add when people return. |
| 40 | Flow | USE | [flow-and-rests](techniques/flow-and-rests.md) | Match challenge to the weakest and strongest player in the group; the lens for difficulty choices. |
| 41 | Emergence | ADAPT | [whole-journey](whole-journey.md) | In a sandbox, a few things that react to each other surprise more than scripted events. |
| 42 | Systemic design | ADAPT | [whole-journey](whole-journey.md) | Same as emergence: few parts, clear reactions; for sandbox games. |
| 43 | Affordance | ADAPT | [signifiers](techniques/signifiers.md) | A cell or on-screen object should look steppable; add to mat-shaped games. |
| 44 | Signifiers | USE | [signifiers](techniques/signifiers.md) | Glow or pulse on cells that respond right now. |
| 45 | Discoverability / secrets | ADAPT | [explore-and-reveal](techniques/explore-and-reveal.md) | Small surprises a step or two off the path; never anything needed to finish. |
| 46 | Variable reward | ADAPT | [visible-mastery](techniques/visible-mastery.md) | Random bonus cell or drop for surprise; use sparingly, no gambling feel. |
| 47 | Intrinsic vs extrinsic | ADAPT | [whole-journey](whole-journey.md) | If players would do it without the reward, keep the reward small. |
| 48 | Mastery curve | ADAPT | [visible-mastery](techniques/visible-mastery.md) | Make progress visible while playing (combo, best run); add where repeat play is expected. |
| 49 | Difficulty curve / pacing | USE | [flow-and-rests](techniques/flow-and-rests.md) | Alternate push and rest; for feet, rests are needed for tiredness; for any steady stepping over a minute. |
| 50 | Rubber-banding (difficulty) | ADAPT | [catch-up](techniques/catch-up.md) | Gentle catch-up so mixed skill groups finish close; keep invisible and mild; add to competitive group games. |
| 51 | Risk vs reward | ADAPT | [visible-mastery](techniques/visible-mastery.md) | Far or awkward cells pay more; add as an optional side choice. |
| 52 | Meaningful choice | ADAPT | [choose-with-feet](techniques/choose-with-feet.md) | Few options, and the game shows later that it noticed; for stories and paths. |
| 53 | Player agency | ADAPT | [toybox-first](techniques/toybox-first.md) | Every step must visibly change something; check in the toybox test. |
| 54 | Player expression | ADAPT | [collection-album](techniques/collection-album.md) | Picks from what the game offers (colour, hat, where the lamp stands); no typed names. |
| 55 | Sandbox / toybox | USE | [toybox-first](techniques/toybox-first.md) | Stepping around with no goal should already be fun; prototype this before rules. |
| 56 | Environmental storytelling | ADAPT | [explore-and-reveal](techniques/explore-and-reveal.md) | Things in the place tell part of the story; for games with time to look. |
| 57 | Ambient life | ADAPT | [idle-reentry](techniques/idle-reentry.md) | Idle background motion shows the game is alive and waiting; add to the idle/join screen. |
| 58 | Points of interest density | ADAPT | [explore-and-reveal](techniques/explore-and-reveal.md) | Something of interest every eight to ten steps; longer is only leg work. |
| 59 | Landmarks | ADAPT | [explore-and-reveal](techniques/explore-and-reveal.md) | One thing per area that is seen from most of it, to find the way back by. |
| 60 | Golden path | ADAPT | [current-goal](techniques/current-goal.md) | The way on is always clear, side paths are extra; for any place one walks through. |
| 61 | Breadcrumbing | ADAPT | [motion-and-camera](motion-and-camera.md) | Line of pickups guides players toward the next cell or goal; add to scrollers. |
| 62 | Onboarding / FTUE | USE | [teach-by-doing](techniques/teach-by-doing.md) | First seconds teach the game. |
| 63 | Teach by doing | USE | [teach-by-doing](techniques/teach-by-doing.md) | Safe first action instead of text. |
| 64 | Diegetic UI | ADAPT | [contextual-prompt](techniques/contextual-prompt.md) | Put cell prompts inside the scene (icon on the raft side); add to scene games. |
| 65 | Social presence | ADAPT | [presence-colour-groups](techniques/presence-colour-groups.md) | Each player's colour or avatar reacts visibly when they step; add to multi-player games. |
| 66 | Collections | ADAPT | [collection-album](techniques/collection-album.md) | A book of finds with outlines for what is missing; kept in the save. |
| 67 | Day-night routines | ADAPT | [whole-journey](whole-journey.md) | A day as a part with an evening as its stop; when the story uses it. |
| 68 | Photo mode | ADAPT | [collection-album](techniques/collection-album.md) | Taking pictures as play (birds, sights); keep what was in it, not the image. |
| 69 | Replayability | ADAPT | [determinism-replay](techniques/determinism-replay.md) | Seeded random layouts so a second round differs; add where rounds repeat. |
| 70 | Perceived latency | USE | [instant-feedback](techniques/instant-feedback.md) | Response must begin the instant the step lands; sets the rule for all feedback. |
| 71 | Optimistic UI | ADAPT | [instant-feedback](techniques/instant-feedback.md) | Play the reaction first, resolve scoring a frame later; add whenever logic is heavy. |
| 72 | Graceful degradation | ADAPT | [render-scale](techniques/render-scale.md) | Quality tiers so a weak phone drops effects not frames; add to effect-heavy games. |
| 73 | Progressive enhancement | ADAPT | [render-scale](techniques/render-scale.md) | Baseline works everywhere, extras layered on; pairs with 72. |
| 75 | Instant feedback | USE | [instant-feedback](techniques/instant-feedback.md) | Visual and audio acknowledgement on cell down, before the result is known. |
| 76 | Debounce / throttle | ADAPT | [debounce](techniques/debounce.md) | Merge chatter from a bouncing foot or a double down; do not delay real steps; a usual default at the input edge. |
| 77 | Prefetching | ADAPT | [performance-on-phones](performance-on-phones.md) | Load next round assets during play; add to multi-level games on weak phones. |
| 78 | Loading masking | ADAPT | [performance-on-phones](performance-on-phones.md) | Hide loads behind transitions or a fun intro; add to multi-scene games. |
| 79 | Progressive disclosure | ADAPT | [teach-by-doing](techniques/teach-by-doing.md) | Show one rule at a time; add to menus and teaching. |
| 81 | Visual hierarchy | USE | [legibility-safe-area](techniques/legibility-safe-area.md) | The biggest and brightest thing is the thing to step next; add to every screen. |
| 82 | Gestalt principles | ADAPT | [presence-colour-groups](techniques/presence-colour-groups.md) | Group a player's cells by colour and proximity; add to multi-player. |
| 83 | Fitts's law | ADAPT | [mat-edge-safety](techniques/mat-edge-safety.md) | Far cells cost time, so spacing and distance between required cells sets difficulty; check route length. |
| 84 | Hick's law | ADAPT | [readability-from-distance](readability-from-distance.md) | Three or four options at once are comfortable for a mixed group; put more on pages or in groups. |
| 85 | Recognition over recall | USE | [mapping-visible](techniques/mapping-visible.md) | Show the cell-to-action mapping on screen all the time. |
| 86 | Consistency / standards | ADAPT | [mapping-visible](techniques/mapping-visible.md) | Same cell, same role across screens and games; add to menus and shared UI. |
| 87 | Mental model | ADAPT | [mapping-visible](techniques/mapping-visible.md) | Screen layout mirrors the 3x3 mat. |
| 88 | Wayfinding | ADAPT | [current-goal](techniques/current-goal.md) | Show the way in the world first, an arrow second. |
| 89 | Minimap / compass | ADAPT | [current-goal](techniques/current-goal.md) | A picture of a few places, not a scaled plan; for places larger than the screen. |
| 90 | Waypoints / markers | ADAPT | [contextual-prompt](techniques/contextual-prompt.md) | Marker for "step here next" in long sequences. |
| 91 | Contextual prompts | USE | [contextual-prompt](techniques/contextual-prompt.md) | Show a cell prompt only while the action is available. |
| 92 | Focus states / controller nav | ADAPT | [readability-from-distance](readability-from-distance.md) | Menus driven by cells need a clear highlighted choice and a safe confirm; add to menu screens. |
| 93 | Legibility at distance | USE | [legibility-safe-area](techniques/legibility-safe-area.md) | Big, high-contrast text and icons for a screen read from metres. |
| 94 | Safe area / overscan | USE | [legibility-safe-area](techniques/legibility-safe-area.md) | Keep UI inside an inset margin for TV crop and phone notch. |
| 95 | Accessibility | ADAPT | [accessibility-switches](techniques/accessibility-switches.md) | Colour-blind-safe cues, no sound-only information, motion and shake off switch, easier mode, seated option. |
| 96 | Localization | ADAPT | [accessibility-switches](techniques/accessibility-switches.md) | Icons first, short strings, room for longer text; follow the project terms list. |
| 110 | Input-to-photon latency | USE | [input-to-photon](techniques/input-to-photon.md) | Measure cell event to visible change; one clock, one number; add to the perf checklist. |
| 118 | Race conditions | ADAPT | [event-ordering](techniques/event-ordering.md) | Two cells landing in one frame, or an event during a state change, must resolve in timestamp order; test with scripted events. |
| 122 | Idempotency | ADAPT | [event-ordering](techniques/event-ordering.md) | A repeated down or a missing up must not double-score or leave a cell stuck. |
| 123 | Atomicity | ADAPT | [safe-saves](techniques/safe-saves.md) | One record under one key, written whole, so a save is never half of each. |
| 124 | Determinism | USE | [determinism-replay](techniques/determinism-replay.md) | Seeded random plus event-time-driven logic so a recorded event script replays identically. |
| 125 | Fixed timestep | ADAPT | [determinism-replay](techniques/determinism-replay.md) | Run rules on a fixed step so scripted tests and slow phones agree; render separately. |
| 128 | Invariants | USE | [fuzz-invariants](techniques/fuzz-invariants.md) | Assertions such as score not negative, each cell owned by at most one player; check every frame in tests. |
| 129 | Vacuously true | ADAPT | [fuzz-invariants](techniques/fuzz-invariants.md) | A test that sees no events passes by accident; assert that the scripted events were really delivered. |
| 130 | Fuzzing | ADAPT | [fuzz-invariants](techniques/fuzz-invariants.md) | Random storms of cell events find stuck states and crashes; add to the test pass. |
| 131 | Property-based testing | ADAPT | [fuzz-invariants](techniques/fuzz-invariants.md) | State laws ("any event order keeps score monotone") and generate event scripts. |
| 132 | Golden / snapshot tests | ADAPT | [determinism-replay](techniques/determinism-replay.md) | Save game state after a fixed event script as a baseline. |
| 133 | Regression gates | ADAPT | [determinism-replay](techniques/determinism-replay.md) | A scripted run in the build check that must still pass. |
| 134 | Frame budget | USE | [frame-budget](techniques/frame-budget.md) | 33 ms at 30 fps, 16.7 ms at 60 fps; pick 30 or 60 for the target phone and TV and stay under. |
| 135 | Frame pacing | ADAPT | [frame-budget](techniques/frame-budget.md) | Even frame spacing matters more than the average; check on the cast TV path. |
| 136 | Percentile frame times | USE | [frame-budget](techniques/frame-budget.md) | Track the slowest 1 percent of frames, not the mean. |
| 137 | Hitches / stutter | USE | [avoid-hitches](techniques/avoid-hitches.md) | A hitch can swallow a step visually; remove garbage collection and shader compile spikes. |
| 138 | CPU vs GPU bound | ADAPT | [frame-budget](techniques/frame-budget.md) | Find the bottleneck before optimising. |
| 139 | Fill-rate bound | ADAPT | [batching-overdraw](techniques/batching-overdraw.md) | Phones are fill-limited: big translucent layers on a TV-resolution canvas hurt. |
| 140 | Draw calls | USE | [batching-overdraw](techniques/batching-overdraw.md) | Keep calls low; the biggest common web win. |
| 141 | State changes | ADAPT | [batching-overdraw](techniques/batching-overdraw.md) | Sort sprites by texture/material. |
| 142 | Instancing / batching | USE | [batching-overdraw](techniques/batching-overdraw.md) | Atlas plus batch sprites; instance repeated meshes in three.js. |
| 148 | Culling | ADAPT | [performance-on-phones](performance-on-phones.md) | Skip drawing off-screen things in scrollers. |
| 150 | Streaming | ADAPT | [whole-journey](whole-journey.md) | Load the next chapter during a stop, from the package; for games with many chapters. |
| 151 | Asset compression | ADAPT | [performance-on-phones](performance-on-phones.md) | Download size and texture memory matter for web and weak phones. |
| 152 | Shader precompilation | USE | [avoid-hitches](techniques/avoid-hitches.md) | Warm up every shader and material during load, not on first use. |
| 156 | Time slicing | ADAPT | [avoid-hitches](techniques/avoid-hitches.md) | Spread expensive work (pathing, spawning) over frames. |
| 159 | Memory pools | USE | [avoid-hitches](techniques/avoid-hitches.md) | Reuse particles, popups and projectiles to avoid garbage spikes. |
| 160 | Dynamic resolution | ADAPT | [render-scale](techniques/render-scale.md) | Lower the canvas render scale when frames slip; matters on 4K TVs. |
| 162 | Profiling / GPU timers | USE | [frame-budget](techniques/frame-budget.md) | Measure on the real phone, not the laptop. |
| 163 | Overdraw | USE | [batching-overdraw](techniques/batching-overdraw.md) | Avoid stacks of full-screen translucent effects. |
| 164 | Thermal throttling | ADAPT | [frame-budget](techniques/frame-budget.md) | A phone mirrored to a TV for ten minutes heats and slows; test long runs. |
| 166 | Linear colour space | ADAPT | [performance-on-phones](performance-on-phones.md) | In three.js keep colour management consistent so tints match on TV; set once. |
| 187 | Emissive surfaces | ADAPT | [impact-and-juice](impact-and-juice.md) | Glowing cells and pickups; fake with an additive sprite, no lighting needed. |
| 200 | Capsule shadows | ADAPT | [readability-from-distance](readability-from-distance.md) | Concept only: a dark blob under characters shows ground contact cheaply. |
| 218 | Decals | ADAPT | [impact-and-juice](impact-and-juice.md) | Footprint or splat marks where a cell was stepped as lasting feedback; cap count and pool them. |
| 222 | Texel density | ADAPT | [readability-from-distance](readability-from-distance.md) | Keep art at one consistent pixel scale so mixed sharpness does not distract on a big screen. |
| 247 | Colour grading / LUT | ADAPT | [readability-from-distance](readability-from-distance.md) | One palette pass keeps contrast strong on varied TVs; add as a late polish step. |
| 252 | Bloom / glare | ADAPT | [impact-and-juice](impact-and-juice.md) | Soft glow on lit cells and pickups; low strength, drop first on weak phones. |
| 259 | Image stability | ADAPT | [flicker-stability](techniques/flicker-stability.md) | Avoid shimmer and sub-pixel crawl, which a TV makes obvious; snap sprites to a grid when pixel art. |
| 262 | MSAA / FXAA / SMAA | ADAPT | [readability-from-distance](readability-from-distance.md) | Turn on cheap edge smoothing; check the cost on phone. |
| 268 | Mip mapping | ADAPT | [readability-from-distance](readability-from-distance.md) | Prevents shimmer on scaled textures; turn off or tune for crisp pixel art. |
| 270 | Temporal stability / flicker | ADAPT | [flicker-stability](techniques/flicker-stability.md) | No flicker or strobe: readability and photosensitivity; check effects at 3 per second or faster. |
| 275 | Alpha test vs blend | ADAPT | [batching-overdraw](techniques/batching-overdraw.md) | Prefer cutout over blended transparency for sprites to avoid sort bugs and overdraw. |
| 280 | Silhouette detail | USE | [silhouette-colours](techniques/silhouette-colours.md) | Players and cells must be recognisable by shape from far away. |
| 295 | Ambience beds | ADAPT | [audio](audio.md) | Quiet looping background under a low level; must obey the sound cap. |
| 296 | Randomised variation | USE | [sound-variation](techniques/sound-variation.md) | Small pitch and volume jitter on repeated step sounds; keep pitch shifts small so no content moves above the audio cap. |
| 298 | Adaptive music | ADAPT | [audio](audio.md) | Layer music with intensity; add where beat or tempo is part of the game, via beat clock. |
| 299 | Voice limiting | USE | [voice-limit](techniques/voice-limit.md) | Cap simultaneous sounds so eight players do not make mush or clip. |
| 301 | A/B captures | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Compare screenshots before and after a visual change on a TV-sized frame. |
| 304 | Look development | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Judge the look on a real TV at real distance, not on the laptop. |
| 306 | Playtesting | USE | [real-playtest](techniques/real-playtest.md) | Real families, real feet; the only test that finds fatigue and confusion. |
| 308 | Bisecting regressions | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Use git bisect with the scripted-event test as the check. |
| 309 | Visual regression testing | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Screenshot after a scripted event run; compare to a baseline. |

## RARE

The number after a term is its place in the source list.

- **Verbs a mat has few of.** There is no analog stick and no button to spare. In a platformer, try them after the jump itself feels good. Air control (11), Apex hang (13), Fast fall (14), Turn rate curves (34).
- **Walking on uneven ground.** Flat ground with clear steps is easier to read from a distance. Step-up offset (17), Slope handling (18).
- **3D characters.** Art and frame cost; your engine may give some of it for nothing. Root motion (23), Motion matching (24), IK / foot planting (25), Ragdoll (27), Hair and fur (277), Cloth simulation (278), Skinning / blend shapes (279).
- **A flash of one frame.** Can hurt people who are sensitive to light. A softer pulse does the same (`flicker-stability`). Impact frame (5).
- **Vibration.** The mat has no motor. Picture and sound together do this job (`juice-bundle`). Haptics / rumble (30), Adaptive triggers (31).
- **Pages of an app.** For lists and data. A long album or map may borrow them. Skeleton screens (74), Information scent (80).
- **Proofs about running programs.** One device and one thread rarely need the vocabulary; the useful part is in `event-ordering` and `fuzz-invariants`. Systems correctness (113), Liveness (114), Deadlock freedom (115), Livelock (116), Starvation (117), Linearizability (119), Serializability (120), Eventual consistency (121), Floating-point determinism (126).
- **Players who cheat.** It rarely matters among people in one room. Cheat resistance (112).
- **Very large or very full worlds.** Needed once a place is far larger than the screen. On the web, split it into chapters first (`whole-journey`). Large-world coordinates (127), LOD (145), HLOD (146), Impostors (147), Hierarchical Z-buffer (149), Virtual texturing (223), Procedural scattering (285), Biome rules (286), Tree growth models (287), Terrain blending (289), Erosion / hydrology (290).
- **Inside the renderer.** The engine decides these, or the web cannot do them. Look here only when a measurement points here (`frame-budget`). GPU-driven rendering (143), Indirect draws (144), Shader permutations (153), Register pressure (154), Async compute (155), Job system (157), Data-oriented design (158), Variable rate shading (161), TAA (260), Temporal upscaling (261), Ghosting (263), Disocclusion (264), Motion vectors (265), Denoising (266), Specular aliasing (267), Anisotropic filtering (269), Blue noise / dithering (271), Virtualized geometry (272), Mesh shaders (273), Alpha to coverage (274), Order-independent transparency (276).
- **Light and shadow in 3D.** Each costs frames on a phone. One light and a baked picture go a long way; if light is the game, choose one of these and measure it. PBR (165), HDR rendering (167), Global illumination (168), Multi-bounce GI (169), Path tracing (170), Ray tracing (171), BVH / BLAS / TLAS (172), Radiance cache (173), DDGI (174), Surfels (175), Voxel GI (176), Screen-space GI (177), ReSTIR (178), Importance sampling (179), Next-event estimation (180), Russian roulette (181), Light / reflection probes (182), Image-based lighting (183), Area lights (184), Photometric lights / IES (185), Light clustering (186), Caustics (188), Physical sun and sky (189), Shadow maps (190), Cascaded shadow maps (191), Virtual shadow maps (192), Ray-traced shadows (193), PCF / PCSS (194), Contact shadows (195), Shadow bias / acne (196), Ambient occlusion (197), Specular occlusion (198), Bent normals (199).
- **Realistic materials.** Hard to see from three metres, and heavy. A clear shape and colour carry further. BRDF (201), GGX microfacet (202), Multi-scatter (203), Clear coat (204), Sheen (205), Anisotropy (206), Subsurface scattering (207), Translucency (208), Thin-film interference (209), Fresnel (210), Roughness / metalness (211), Normal mapping (212), Parallax occlusion mapping (213), Displacement / tessellation (214), Detail maps (215), Triplanar mapping (216), Texture bombing (217), Weathering masks (219), Wetness / puddles (220), Snow / dust accumulation (221), Scanned materials (224), Material layering (225), Screen-space reflections (226), Ray-traced reflections (227), Planar reflections (228), Reflection probes (229), Glossy reflections (230), Hybrid reflections (231), Bevelled edges (281), Foliage translucency (282).
- **Weather, water and sky.** Fine as a mood, as long as the next tile stays clear of it. Physical sky (232), Aerial perspective (233), Volumetric fog (234), God rays (235), Volumetric clouds (236), Participating media (237), Height fog (238), Rain / splashes (239), FFT ocean (240), Foam / whitecaps (241), Shoreline wetness (242), Underwater scattering (243), Refraction (244), Wind animation (283), Grass blades (284), Leaf litter (288).
- **The look of a camera lens.** Blur, dark edges and grain hide things people have to read from far. A short scene without steps can take more of it. Tone mapping (245), Exposure / eye adaptation (246), White balance (248), Physical camera (249), Depth of field (250), Motion blur (251), Lens flare (253), Chromatic aberration (254), Vignetting (255), Film grain (256), Lens distortion (257), Halation (258).
- **Sound in a room.** Most sound comes from one phone or TV. Doppler also raises the pitch: check it against the sound rule (`game-audio`). Spatial audio / HRTF (291), Occlusion / obstruction (292), Reverb zones (293), Doppler effect (294), Audio LOD (297).
- **Judging the pictures.** Useful when several people make the art. Blind review (302), Reference matching (303).

## NO

- **Network, servers and data collection.** The game runs offline and sends nothing; everybody plays on one device. Client-side prediction (97), Server reconciliation (98), Rubber-banding (network) (99), Entity interpolation (100), Extrapolation / dead reckoning (101), Lag compensation (102), Rollback netcode (103), Authoritative server (104), Tick rate (105), Snapshot compression (106), Interest management (107), Jitter buffer (108), Clock synchronization (109), Bandwidth budget (111), Kill switches (300), Telemetry / heatmaps (305), Crash reporting (307).

## Mat-specific techniques the list lacks

Added for mat games.

| Name | Read |
|---|---|
| M1 Tiered hit windows | [tiered-hit-windows](techniques/tiered-hit-windows.md) |
| M2 Step chatter / double-down merge | [debounce](techniques/debounce.md) |
| M3 Two tiles together | [chord-window](techniques/chord-window.md) |
| M4 Hold versus tap | [hold-vs-tap](techniques/hold-vs-tap.md) |
| M5 Rest on home (cell 5 has no sensor) | [rest-on-home](techniques/rest-on-home.md) |
| M6 Left/right foot alternation | [foot-alternation](techniques/foot-alternation.md) |
| M7 Player join and leave | [join-leave](techniques/join-leave.md) |
| M8 Turn-taking on shared cells | [turn-taking](techniques/turn-taking.md) |
| M9 Group split for eight players | [group-split-eight](techniques/group-split-eight.md) |
| M10 Handicap per group | [catch-up](techniques/catch-up.md) |
| M11 Mat-edge safety | [mat-edge-safety](techniques/mat-edge-safety.md) |
| M12 Shared-goal feedback | [shared-goal-feedback](techniques/shared-goal-feedback.md) |
| M13 Event-log record and replay | [event-log-replay](techniques/event-log-replay.md) |
| M14 Fatigue pacing | [fatigue-pacing](techniques/fatigue-pacing.md) |
| M15 Idle and re-entry | [idle-reentry](techniques/idle-reentry.md) |
| M16 Chapters and stops | [chapters-and-stops](techniques/chapters-and-stops.md) |
| M17 Safe saves | [safe-saves](techniques/safe-saves.md) |
| M18 Welcome back | [welcome-back](techniques/welcome-back.md) |
| M19 Current goal | [current-goal](techniques/current-goal.md) |
| M20 Reading with feet | [read-with-feet](techniques/read-with-feet.md) |
| M21 Choosing with feet | [choose-with-feet](techniques/choose-with-feet.md) |
| M22 Explore and reveal | [explore-and-reveal](techniques/explore-and-reveal.md) |
| M23 Collection and album | [collection-album](techniques/collection-album.md) |
| M24 Help when stuck | [stuck-help](techniques/stuck-help.md) |
| M25 Activity mix | [activity-mix](techniques/activity-mix.md) |
| M26 Shared camera | [shared-camera](techniques/shared-camera.md) |
| M27 Testing a long game | [long-game-tests](techniques/long-game-tests.md) |
| M28 Work that needs each other | [interdependent-work](techniques/interdependent-work.md) |
| M29 Amounts by number of players | [scale-to-players](techniques/scale-to-players.md) |
| M30 A helper in an empty seat | [empty-seat-helper](techniques/empty-seat-helper.md) |
| M31 Standing on one foot | [one-foot-safety](techniques/one-foot-safety.md) |
