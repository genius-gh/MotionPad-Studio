# Term index

All 309 terms, with a verdict for floor-mat games and where to read more. Verdicts: USE = take as is, ADAPT = good idea, but the mat changes the parameters or the form, SKIP = not worth an agent's attention. A SKIP line says why. Look a word up here before adding anything the user names.

| # | Term | Verdict | Read | Note |
|---:|---|---|---|---|
| 1 | Coyote time | ADAPT | [coyote-grace](techniques/coyote-grace.md) | Keep "foot was on the cell" true for a short grace after release so a late step still counts; add to any ledge, jump or platform action. |
| 2 | Jump buffering | ADAPT | [input-buffer](techniques/input-buffer.md) | Remember a step that arrives slightly before the action is legal and fire it when legal; add when actions have a recovery or cooldown. |
| 3 | Input buffering | USE | [input-buffer](techniques/input-buffer.md) | One-slot queue for a cell event that lands during an uninterruptible animation; add to any game with attack or move recovery. |
| 4 | Hitstop | ADAPT | [hitstop](techniques/hitstop.md) | Brief freeze on a successful hit for weight; keep short, never freeze the audio or beat clock; add to fighting or smash actions. |
| 5 | Impact frame | SKIP | - | single-frame flash, photosensitivity risk |
| 6 | Screen shake / trauma | ADAPT | [screen-shake](techniques/screen-shake.md) | Small decaying shake driven by a 0..1 trauma value; add to big impacts only, cap it low, ship an off switch (TV size magnifies it). |
| 7 | Camera lead / look-ahead | ADAPT | [look-ahead](techniques/look-ahead.md) | Camera shows more space in the move direction so players see what is coming; add to side-scrollers and runners. |
| 8 | Camera damping | USE | [camera-smoothing](techniques/camera-smoothing.md) | Frame-rate independent smoothing of camera follow; add to any moving camera so cell-driven jerks do not whip the view. |
| 9 | Acceleration curves | ADAPT | [acceleration-friction](techniques/acceleration-friction.md) | Ramp speed up while a movement cell is held so one short step is a small nudge and a held foot is a run; add to cell-driven movement. |
| 10 | Deceleration / friction | ADAPT | [acceleration-friction](techniques/acceleration-friction.md) | Glide to a stop after cell up so the gap between alternating feet does not stutter the motion; add with 9. |
| 11 | Air control | SKIP | - | no analog input, platformer detail |
| 12 | Variable jump height | ADAPT | [hold-vs-tap](techniques/hold-vs-tap.md) | Hold time of the jump cell picks 2 or 3 jump heights; add only if the jump needs more than one height. |
| 13 | Apex hang | SKIP | - | tiny gain for feet |
| 14 | Fast fall | SKIP | - | no down input to spare |
| 15 | Corner correction | ADAPT | [step-response-and-forgiveness](step-response-and-forgiveness.md) | Nudge the avatar past a small collision corner instead of blocking; add to cell-driven walkers in tight levels. |
| 16 | Ledge forgiveness | ADAPT | [coyote-grace](techniques/coyote-grace.md) | Make landing and platform edges generous; pair with 1; add to any platforming. |
| 17 | Step-up offset | SKIP | - | design flat levels instead |
| 18 | Slope handling | SKIP | - | engine physics detail |
| 19 | Animation cancelling | ADAPT | [input-buffer](techniques/input-buffer.md) | Let a new cell event interrupt recovery frames so fast footwork is not swallowed; add to action games with recovery. |
| 20 | Animation principles | USE | [anticipation-overshoot](techniques/anticipation-overshoot.md) | Wind-up before an action, overshoot after; cheap way to make steps and enemies readable; add to every character. |
| 21 | Squash and stretch | USE | [squash-stretch](techniques/squash-stretch.md) | Short scale pulse on stepped cell or landing as instant feedback; add everywhere, 10 to 30 percent amount. |
| 22 | Easing curves | USE | [easing](techniques/easing.md) | Ease-out on all UI and camera moves; add as the default tween. |
| 23 | Root motion | SKIP | - | engine animation feature |
| 24 | Motion matching | SKIP | - | mocap system, overkill |
| 25 | IK / foot planting | SKIP | - | 3D rig detail |
| 26 | Procedural animation | ADAPT | [impact-and-juice](impact-and-juice.md) | Spring-follow tails, weapons, UI bobs for life with no art cost; add when art budget is small. |
| 27 | Ragdoll | SKIP | - | physics cost, low value |
| 28 | Juice | USE | [juice-bundle](techniques/juice-bundle.md) | Many small reactions per event; add to every scoring or hit event, each layer individually switchable. |
| 29 | Feedback layering | ADAPT | [juice-bundle](techniques/juice-bundle.md) | Combine sound plus visual per event (no haptics available); add to every key event. |
| 30 | Haptics / rumble | SKIP | - | no haptics |
| 31 | Adaptive triggers | SKIP | - | no controller |
| 32 | Aim assist / magnetism | ADAPT | [target-magnetism](techniques/target-magnetism.md) | Snap a throw, jump or pick to the nearest valid target when the step is imprecise; add to any "choose target" action. |
| 33 | Dead zones / response curves | ADAPT | [strength-floor](techniques/strength-floor.md) | Use the strength value as a floor so brushes and shuffles do not count; add when false triggers appear. |
| 34 | Turn rate curves | SKIP | - | no analog steering |
| 35 | Telegraphing | USE | [telegraphing](techniques/telegraphing.md) | Show danger well before it lands; for feet make the warning several times longer than thumb games; add to every hazard. |
| 36 | Weight / heft | ADAPT | [hitstop](techniques/hitstop.md) | Heavy feel from wind-up plus hitstop plus sound; add to one or two signature actions only. |
| 37 | Momentum preservation | ADAPT | [acceleration-friction](techniques/acceleration-friction.md) | Do not zero speed on state changes so alternating steps feel like one gait; add to walking and running scenes. |
| 38 | Core loop | USE | [toybox-first](techniques/toybox-first.md) | The 10 to 30 second repeat must be fun alone; define it first. |
| 39 | Meta loop | SKIP | - | short sessions, no accounts |
| 40 | Flow | USE | [flow-and-rests](techniques/flow-and-rests.md) | Match challenge to the weakest and strongest player in the group; the lens for difficulty choices. |
| 41 | Emergence | SKIP | - | heavy design cost |
| 42 | Systemic design | SKIP | - | heavy design cost |
| 43 | Affordance | ADAPT | [signifiers](techniques/signifiers.md) | A cell or on-screen object should look steppable; add to mat-shaped games. |
| 44 | Signifiers | USE | [signifiers](techniques/signifiers.md) | Glow or pulse on cells that respond right now; add to every game. |
| 45 | Discoverability / secrets | SKIP | - | families will not hunt |
| 46 | Variable reward | ADAPT | [visible-mastery](techniques/visible-mastery.md) | Random bonus cell or drop for surprise; use sparingly, no gambling feel. |
| 47 | Intrinsic vs extrinsic | SKIP | - | theory only |
| 48 | Mastery curve | ADAPT | [visible-mastery](techniques/visible-mastery.md) | Make progress visible inside one short session (combo, best run); add where repeat play is expected. |
| 49 | Difficulty curve / pacing | USE | [flow-and-rests](techniques/flow-and-rests.md) | Alternate push and rest; for feet, rests are needed for tiredness; add to every game over one minute. |
| 50 | Rubber-banding (difficulty) | ADAPT | [catch-up](techniques/catch-up.md) | Gentle catch-up so mixed skill groups finish close; keep invisible and mild; add to competitive group games. |
| 51 | Risk vs reward | ADAPT | [visible-mastery](techniques/visible-mastery.md) | Far or awkward cells pay more; add as an optional side choice. |
| 52 | Meaningful choice | SKIP | - | theory only |
| 53 | Player agency | ADAPT | [toybox-first](techniques/toybox-first.md) | Every step must visibly change something; check in the toybox test. |
| 54 | Player expression | SKIP | - | not core for mat play |
| 55 | Sandbox / toybox | USE | [toybox-first](techniques/toybox-first.md) | Stepping around with no goal should already be fun; prototype this before rules. |
| 56 | Environmental storytelling | SKIP | - | no time in short sessions |
| 57 | Ambient life | ADAPT | [idle-reentry](techniques/idle-reentry.md) | Idle background motion shows the game is alive and waiting; add to the idle/join screen. |
| 58 | Points of interest density | SKIP | - | open-world concern |
| 59 | Landmarks | SKIP | - | open-world concern |
| 60 | Golden path | SKIP | - | open-world concern |
| 61 | Breadcrumbing | ADAPT | [motion-and-camera](motion-and-camera.md) | Line of pickups guides players toward the next cell or goal; add to scrollers. |
| 62 | Onboarding / FTUE | USE | [teach-by-doing](techniques/teach-by-doing.md) | First seconds teach the game; add to every game. |
| 63 | Teach by doing | USE | [teach-by-doing](techniques/teach-by-doing.md) | Safe first action instead of text; add to every game. |
| 64 | Diegetic UI | ADAPT | [contextual-prompt](techniques/contextual-prompt.md) | Put cell prompts inside the scene (icon on the raft side); add to scene games. |
| 65 | Social presence | ADAPT | [presence-colour-groups](techniques/presence-colour-groups.md) | Each player's colour or avatar reacts visibly when they step; add to multi-player games. |
| 66 | Collections | SKIP | - | needs saved state |
| 67 | Day-night routines | SKIP | - | decoration |
| 68 | Photo mode | SKIP | - | not needed |
| 69 | Replayability | ADAPT | [determinism-replay](techniques/determinism-replay.md) | Seeded random layouts so a second round differs; add to short-session games. |
| 70 | Perceived latency | USE | [instant-feedback](techniques/instant-feedback.md) | Response must begin the instant the step lands; sets the rule for all feedback. |
| 71 | Optimistic UI | ADAPT | [instant-feedback](techniques/instant-feedback.md) | Play the reaction first, resolve scoring a frame later; add whenever logic is heavy. |
| 72 | Graceful degradation | ADAPT | [render-scale](techniques/render-scale.md) | Quality tiers so a weak phone drops effects not frames; add to effect-heavy games. |
| 73 | Progressive enhancement | ADAPT | [render-scale](techniques/render-scale.md) | Baseline works everywhere, extras layered on; pairs with 72. |
| 74 | Skeleton screens | SKIP | - | not a data app |
| 75 | Instant feedback | USE | [instant-feedback](techniques/instant-feedback.md) | Visual and audio acknowledgement on cell down, before the result is known. |
| 76 | Debounce / throttle | ADAPT | [debounce](techniques/debounce.md) | Merge chatter from a bouncing foot or a double down; do not delay real steps; add at the input edge of every game. |
| 77 | Prefetching | ADAPT | [performance-on-phones](performance-on-phones.md) | Load next round assets during play; add to multi-level games on weak phones. |
| 78 | Loading masking | ADAPT | [performance-on-phones](performance-on-phones.md) | Hide loads behind transitions or a fun intro; add to multi-scene games. |
| 79 | Progressive disclosure | ADAPT | [teach-by-doing](techniques/teach-by-doing.md) | Show one rule at a time; add to menus and teaching. |
| 80 | Information scent | SKIP | - | web navigation concern |
| 81 | Visual hierarchy | USE | [legibility-safe-area](techniques/legibility-safe-area.md) | The biggest and brightest thing is the thing to step next; add to every screen. |
| 82 | Gestalt principles | ADAPT | [presence-colour-groups](techniques/presence-colour-groups.md) | Group a player's cells by colour and proximity; add to multi-player. |
| 83 | Fitts's law | ADAPT | [mat-edge-safety](techniques/mat-edge-safety.md) | Far cells cost time, so spacing and distance between required cells sets difficulty; check route length. |
| 84 | Hick's law | ADAPT | [readability-from-distance](readability-from-distance.md) | Offer no more than 3 or 4 options at once to casual groups; add to menus and choices. |
| 85 | Recognition over recall | USE | [mapping-visible](techniques/mapping-visible.md) | Show the cell-to-action mapping on screen all the time. |
| 86 | Consistency / standards | ADAPT | [mapping-visible](techniques/mapping-visible.md) | Same cell, same role across screens and games; add to menus and shared UI. |
| 87 | Mental model | ADAPT | [mapping-visible](techniques/mapping-visible.md) | Screen layout should mirror the 3x3 mat; add to every game. |
| 88 | Wayfinding | SKIP | - | not navigation games |
| 89 | Minimap / compass | SKIP | - | not needed |
| 90 | Waypoints / markers | ADAPT | [contextual-prompt](techniques/contextual-prompt.md) | Marker for "step here next" in long sequences. |
| 91 | Contextual prompts | USE | [contextual-prompt](techniques/contextual-prompt.md) | Show a cell prompt only while the action is available. |
| 92 | Focus states / controller nav | ADAPT | [readability-from-distance](readability-from-distance.md) | Menus driven by cells need a clear highlighted choice and a safe confirm; add to menu screens. |
| 93 | Legibility at distance | USE | [legibility-safe-area](techniques/legibility-safe-area.md) | Big, high-contrast text and icons for a screen read from metres; add to every game. |
| 94 | Safe area / overscan | USE | [legibility-safe-area](techniques/legibility-safe-area.md) | Keep UI inside an inset margin for TV crop and phone notch. |
| 95 | Accessibility | ADAPT | [accessibility-switches](techniques/accessibility-switches.md) | Colour-blind-safe cues, no sound-only information, motion and shake off switch, easier mode, seated option. |
| 96 | Localization | ADAPT | [accessibility-switches](techniques/accessibility-switches.md) | Icons first, short strings, room for longer text; follow the project terms list. |
| 97 | Client-side prediction | SKIP | - | no network play |
| 98 | Server reconciliation | SKIP | - | no network play |
| 99 | Rubber-banding (network) | SKIP | - | no network play |
| 100 | Entity interpolation | SKIP | - | no network play |
| 101 | Extrapolation / dead reckoning | SKIP | - | no network play |
| 102 | Lag compensation | SKIP | - | no network play |
| 103 | Rollback netcode | SKIP | - | no network play |
| 104 | Authoritative server | SKIP | - | no server |
| 105 | Tick rate | SKIP | - | no server |
| 106 | Snapshot compression | SKIP | - | no network play |
| 107 | Interest management | SKIP | - | no network play |
| 108 | Jitter buffer | SKIP | - | no network play |
| 109 | Clock synchronization | SKIP | - | single device clock |
| 110 | Input-to-photon latency | USE | [input-to-photon](techniques/input-to-photon.md) | Measure cell event to visible change; one clock, one number; add to the perf checklist. |
| 111 | Bandwidth budget | SKIP | - | no network play |
| 112 | Cheat resistance | SKIP | - | casual local play |
| 113 | Systems correctness | SKIP | - | umbrella term |
| 114 | Liveness | SKIP | - | formal methods overkill |
| 115 | Deadlock freedom | SKIP | - | no concurrency here |
| 116 | Livelock | SKIP | - | no concurrency here |
| 117 | Starvation | SKIP | - | no resource contention |
| 118 | Race conditions | ADAPT | [event-ordering](techniques/event-ordering.md) | Two cells landing in one frame, or an event during a state change, must resolve in timestamp order; test with scripted events. |
| 119 | Linearizability | SKIP | - | distributed systems term |
| 120 | Serializability | SKIP | - | database term |
| 121 | Eventual consistency | SKIP | - | no replicas |
| 122 | Idempotency | ADAPT | [event-ordering](techniques/event-ordering.md) | A repeated down or a missing up must not double-score or leave a cell stuck. |
| 123 | Atomicity | SKIP | - | no saved state |
| 124 | Determinism | USE | [determinism-replay](techniques/determinism-replay.md) | Seeded random plus event-time-driven logic so a recorded event script replays identically. |
| 125 | Fixed timestep | ADAPT | [determinism-replay](techniques/determinism-replay.md) | Run rules on a fixed step so scripted tests and slow phones agree; render separately. |
| 126 | Floating-point determinism | SKIP | - | single device |
| 127 | Large-world coordinates | SKIP | - | small scenes |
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
| 143 | GPU-driven rendering | SKIP | - | not in web targets |
| 144 | Indirect draws | SKIP | - | not in web targets |
| 145 | LOD | SKIP | - | small scenes |
| 146 | HLOD | SKIP | - | small scenes |
| 147 | Impostors | SKIP | - | small scenes |
| 148 | Culling | ADAPT | [performance-on-phones](performance-on-phones.md) | Skip drawing off-screen things in scrollers. |
| 149 | Hierarchical Z-buffer | SKIP | - | engine internals |
| 150 | Streaming | SKIP | - | small scenes |
| 151 | Asset compression | ADAPT | [performance-on-phones](performance-on-phones.md) | Download size and texture memory matter for web and weak phones. |
| 152 | Shader precompilation | USE | [avoid-hitches](techniques/avoid-hitches.md) | Warm up every shader and material during load, not on first use. |
| 153 | Shader permutations | SKIP | - | engine build concern |
| 154 | Register pressure | SKIP | - | GPU internals |
| 155 | Async compute | SKIP | - | not in web targets |
| 156 | Time slicing | ADAPT | [avoid-hitches](techniques/avoid-hitches.md) | Spread expensive work (pathing, spawning) over frames. |
| 157 | Job system | SKIP | - | small games |
| 158 | Data-oriented design | SKIP | - | small games |
| 159 | Memory pools | USE | [avoid-hitches](techniques/avoid-hitches.md) | Reuse particles, popups and projectiles to avoid garbage spikes. |
| 160 | Dynamic resolution | ADAPT | [render-scale](techniques/render-scale.md) | Lower the canvas render scale when frames slip; matters on 4K TVs. |
| 161 | Variable rate shading | SKIP | - | not in web targets |
| 162 | Profiling / GPU timers | USE | [frame-budget](techniques/frame-budget.md) | Measure on the real phone, not the laptop. |
| 163 | Overdraw | USE | [batching-overdraw](techniques/batching-overdraw.md) | Avoid stacks of full-screen translucent effects. |
| 164 | Thermal throttling | ADAPT | [frame-budget](techniques/frame-budget.md) | A phone mirrored to a TV for ten minutes heats and slows; test long runs. |
| 165 | PBR | SKIP | - | style mismatch, cost |
| 166 | Linear colour space | ADAPT | [performance-on-phones](performance-on-phones.md) | In three.js keep colour management consistent so tints match on TV; set once. |
| 167 | HDR rendering | SKIP | - | cost, web support |
| 168 | Global illumination | SKIP | - | 3D engine feature |
| 169 | Multi-bounce GI | SKIP | - | 3D engine feature |
| 170 | Path tracing | SKIP | - | offline rendering |
| 171 | Ray tracing | SKIP | - | no web hardware |
| 172 | BVH / BLAS / TLAS | SKIP | - | ray tracing structure |
| 173 | Radiance cache | SKIP | - | GI internals |
| 174 | DDGI | SKIP | - | GI internals |
| 175 | Surfels | SKIP | - | GI internals |
| 176 | Voxel GI | SKIP | - | GI internals |
| 177 | Screen-space GI | SKIP | - | GI internals |
| 178 | ReSTIR | SKIP | - | research renderer |
| 179 | Importance sampling | SKIP | - | offline maths |
| 180 | Next-event estimation | SKIP | - | offline maths |
| 181 | Russian roulette | SKIP | - | offline maths |
| 182 | Light / reflection probes | SKIP | - | baked-lighting feature |
| 183 | Image-based lighting | SKIP | - | PBR feature |
| 184 | Area lights | SKIP | - | 3D lighting detail |
| 185 | Photometric lights / IES | SKIP | - | architectural lighting |
| 186 | Light clustering | SKIP | - | many-light engines |
| 187 | Emissive surfaces | ADAPT | [impact-and-juice](impact-and-juice.md) | Glowing cells and pickups; fake with an additive sprite, no lighting needed. |
| 188 | Caustics | SKIP | - | decoration |
| 189 | Physical sun and sky | SKIP | - | realism only |
| 190 | Shadow maps | SKIP | - | cost, rarely needed |
| 191 | Cascaded shadow maps | SKIP | - | large scenes only |
| 192 | Virtual shadow maps | SKIP | - | engine feature |
| 193 | Ray-traced shadows | SKIP | - | no web hardware |
| 194 | PCF / PCSS | SKIP | - | shadow-map detail |
| 195 | Contact shadows | SKIP | - | realism detail |
| 196 | Shadow bias / acne | SKIP | - | only if shadow maps used |
| 197 | Ambient occlusion | SKIP | - | cost, subtle |
| 198 | Specular occlusion | SKIP | - | PBR detail |
| 199 | Bent normals | SKIP | - | PBR detail |
| 200 | Capsule shadows | ADAPT | [readability-from-distance](readability-from-distance.md) | Concept only: a dark blob under characters shows ground contact cheaply. |
| 201 | BRDF | SKIP | - | rendering theory |
| 202 | GGX microfacet | SKIP | - | rendering theory |
| 203 | Multi-scatter | SKIP | - | rendering theory |
| 204 | Clear coat | SKIP | - | realism |
| 205 | Sheen | SKIP | - | realism |
| 206 | Anisotropy | SKIP | - | realism |
| 207 | Subsurface scattering | SKIP | - | realism |
| 208 | Translucency | SKIP | - | realism |
| 209 | Thin-film interference | SKIP | - | realism |
| 210 | Fresnel | SKIP | - | realism |
| 211 | Roughness / metalness | SKIP | - | PBR workflow |
| 212 | Normal mapping | SKIP | - | art cost, little gain |
| 213 | Parallax occlusion mapping | SKIP | - | shader cost |
| 214 | Displacement / tessellation | SKIP | - | no web path |
| 215 | Detail maps | SKIP | - | close-up detail |
| 216 | Triplanar mapping | SKIP | - | terrain tech |
| 217 | Texture bombing | SKIP | - | terrain tech |
| 218 | Decals | ADAPT | [impact-and-juice](impact-and-juice.md) | Footprint or splat marks where a cell was stepped as lasting feedback; cap count and pool them. |
| 219 | Weathering masks | SKIP | - | realism |
| 220 | Wetness / puddles | SKIP | - | realism |
| 221 | Snow / dust accumulation | SKIP | - | realism |
| 222 | Texel density | ADAPT | [readability-from-distance](readability-from-distance.md) | Keep art at one consistent pixel scale so mixed sharpness does not distract on a big screen. |
| 223 | Virtual texturing | SKIP | - | large-world tech |
| 224 | Scanned materials | SKIP | - | realism |
| 225 | Material layering | SKIP | - | realism |
| 226 | Screen-space reflections | SKIP | - | realism |
| 227 | Ray-traced reflections | SKIP | - | no web hardware |
| 228 | Planar reflections | SKIP | - | doubles render cost |
| 229 | Reflection probes | SKIP | - | realism |
| 230 | Glossy reflections | SKIP | - | realism |
| 231 | Hybrid reflections | SKIP | - | realism |
| 232 | Physical sky | SKIP | - | realism |
| 233 | Aerial perspective | SKIP | - | realism |
| 234 | Volumetric fog | SKIP | - | cost, hides playfield |
| 235 | God rays | SKIP | - | hides playfield |
| 236 | Volumetric clouds | SKIP | - | cost |
| 237 | Participating media | SKIP | - | realism |
| 238 | Height fog | SKIP | - | hides playfield |
| 239 | Rain / splashes | SKIP | - | decor, clutters play |
| 240 | FFT ocean | SKIP | - | cost |
| 241 | Foam / whitecaps | SKIP | - | realism |
| 242 | Shoreline wetness | SKIP | - | realism |
| 243 | Underwater scattering | SKIP | - | realism |
| 244 | Refraction | SKIP | - | cost |
| 245 | Tone mapping | SKIP | - | engine default is fine |
| 246 | Exposure / eye adaptation | SKIP | - | realism |
| 247 | Colour grading / LUT | ADAPT | [readability-from-distance](readability-from-distance.md) | One palette pass keeps contrast strong on varied TVs; add as a late polish step. |
| 248 | White balance | SKIP | - | realism |
| 249 | Physical camera | SKIP | - | realism |
| 250 | Depth of field | SKIP | - | blurs playfield |
| 251 | Motion blur | SKIP | - | hurts readability |
| 252 | Bloom / glare | ADAPT | [impact-and-juice](impact-and-juice.md) | Soft glow on lit cells and pickups; low strength, drop first on weak phones. |
| 253 | Lens flare | SKIP | - | hides playfield |
| 254 | Chromatic aberration | SKIP | - | discomfort risk |
| 255 | Vignetting | SKIP | - | hides screen edges |
| 256 | Film grain | SKIP | - | cost, noise |
| 257 | Lens distortion | SKIP | - | hurts readability |
| 258 | Halation | SKIP | - | film look only |
| 259 | Image stability | ADAPT | [flicker-stability](techniques/flicker-stability.md) | Avoid shimmer and sub-pixel crawl, which a TV makes obvious; snap sprites to a grid when pixel art. |
| 260 | TAA | SKIP | - | blur, ghosting |
| 261 | Temporal upscaling | SKIP | - | not in web path |
| 262 | MSAA / FXAA / SMAA | ADAPT | [readability-from-distance](readability-from-distance.md) | Turn on cheap edge smoothing; check the cost on phone. |
| 263 | Ghosting | SKIP | - | only with TAA |
| 264 | Disocclusion | SKIP | - | only with TAA |
| 265 | Motion vectors | SKIP | - | only with TAA |
| 266 | Denoising | SKIP | - | only with ray tracing |
| 267 | Specular aliasing | SKIP | - | PBR detail |
| 268 | Mip mapping | ADAPT | [readability-from-distance](readability-from-distance.md) | Prevents shimmer on scaled textures; turn off or tune for crisp pixel art. |
| 269 | Anisotropic filtering | SKIP | - | oblique-surface detail |
| 270 | Temporal stability / flicker | ADAPT | [flicker-stability](techniques/flicker-stability.md) | No flicker or strobe: readability and photosensitivity; check effects at 3 per second or faster. |
| 271 | Blue noise / dithering | SKIP | - | style detail |
| 272 | Virtualized geometry | SKIP | - | AAA tech |
| 273 | Mesh shaders | SKIP | - | AAA tech |
| 274 | Alpha to coverage | SKIP | - | MSAA detail |
| 275 | Alpha test vs blend | ADAPT | [batching-overdraw](techniques/batching-overdraw.md) | Prefer cutout over blended transparency for sprites to avoid sort bugs and overdraw. |
| 276 | Order-independent transparency | SKIP | - | cost |
| 277 | Hair and fur | SKIP | - | realism |
| 278 | Cloth simulation | SKIP | - | cost |
| 279 | Skinning / blend shapes | SKIP | - | art pipeline |
| 280 | Silhouette detail | USE | [silhouette-colours](techniques/silhouette-colours.md) | Players and cells must be recognisable by shape from far away. |
| 281 | Bevelled edges | SKIP | - | realism |
| 282 | Foliage translucency | SKIP | - | realism |
| 283 | Wind animation | SKIP | - | decor |
| 284 | Grass blades | SKIP | - | decor |
| 285 | Procedural scattering | SKIP | - | decor |
| 286 | Biome rules | SKIP | - | open world |
| 287 | Tree growth models | SKIP | - | open world |
| 288 | Leaf litter | SKIP | - | decor |
| 289 | Terrain blending | SKIP | - | open world |
| 290 | Erosion / hydrology | SKIP | - | open world |
| 291 | Spatial audio / HRTF | SKIP | - | single speaker, TV |
| 292 | Occlusion / obstruction | SKIP | - | no 3D audio |
| 293 | Reverb zones | SKIP | - | little value |
| 294 | Doppler effect | SKIP | - | pitch shifting risks band cap |
| 295 | Ambience beds | ADAPT | [audio](audio.md) | Quiet looping background under a low level; must obey the sound cap. |
| 296 | Randomised variation | USE | [sound-variation](techniques/sound-variation.md) | Small pitch and volume jitter on repeated step sounds; keep pitch shifts small so no content moves above the audio cap. |
| 297 | Audio LOD | SKIP | - | few sounds |
| 298 | Adaptive music | ADAPT | [audio](audio.md) | Layer music with intensity; add where beat or tempo is part of the game, via beat clock. |
| 299 | Voice limiting | USE | [voice-limit](techniques/voice-limit.md) | Cap simultaneous sounds so eight players do not make mush or clip. |
| 300 | Kill switches | SKIP | - | no backend |
| 301 | A/B captures | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Compare screenshots before and after a visual change on a TV-sized frame. |
| 302 | Blind review | SKIP | - | process overhead |
| 303 | Reference matching | SKIP | - | realism |
| 304 | Look development | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Judge the look on a real TV at real distance, not on the laptop. |
| 305 | Telemetry / heatmaps | SKIP | - | no data collection |
| 306 | Playtesting | USE | [real-playtest](techniques/real-playtest.md) | Real families, real feet; the only test that finds fatigue and confusion. |
| 307 | Crash reporting | SKIP | - | no data collection |
| 308 | Bisecting regressions | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Use git bisect with the scripted-event test as the check. |
| 309 | Visual regression testing | ADAPT | [correctness-and-testing](correctness-and-testing.md) | Screenshot after a scripted event run; compare to a baseline. |

## Mat-specific techniques the list lacks

Added for floor-mat games.

| Name | Read |
|---|---|
| M1 Tiered hit windows | [tiered-hit-windows](techniques/tiered-hit-windows.md) |
| M2 Step chatter / double-down merge | [debounce](techniques/debounce.md) |
| M3 Simultaneous multi-cell steps | [chord-window](techniques/chord-window.md) |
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
