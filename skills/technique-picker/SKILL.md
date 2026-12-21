---
name: technique-picker
description: Decide which game-feel, teaching, readability, multiplayer, pacing, performance and testing techniques a floor-mat game needs, and record the choice. Load after the concept is written and before building, and again when a user names a technique by its game-development term.
---

# Technique picker

Where to go instead: no concept yet: `mpstudio skill mat-game-design`; a technique is picked and is to be built: `mpstudio skill webgl-game` or `mpstudio skill godot-game`; a playtest fails: `mpstudio skill playtest-and-check`. Lost, or starting a game: `mpstudio skill motionpad-game`.

The reference holds hundreds of techniques. A mat game needs a small handful. Your job: answer ten questions about the concept, open only the category files they point to, add the "add first" techniques, and write down what you picked and what you refused.

## Method

1. Have the concept (`mpstudio skill mat-game-design concept-template.md`). If it is missing, write it first.
2. Create `DESIGN-CHOICES.md` in the game project from `references/design-choices-template.md`.
3. Answer the questions below in order. For each, open the named category file in `references/` (one line per technique: when to add, cost, link). Open a technique file in `references/techniques/` only when you decide to add it or need its parameters.
4. Pick a subset. Aim for 5 to 10 techniques in the first build. Never add a category wholesale. Everything not picked goes in the "rejected" list with a one-line reason; "not needed yet" is a valid reason.
5. After a playtest, revisit: add one technique at a time and record the parameter you tuned.
6. If the user names a term ("coyote time", "hitstop", "juice"), look it up in `references/index.md`: it lists all 309 source terms with a verdict, so you can answer "is this useful for a mat game" in one line.

Numbers in all techniques are starting points for feet, estimated and never measured on a real mat. Tune by watching people.

## The ten questions

1. **Is the core action timed (rhythm, reaction) or free (explore, collect)?**
   Timed: `step-response-and-forgiveness` and `correctness-and-testing` first. Add first: `tiered-hit-windows`, `debounce`, `instant-feedback`, `input-buffer`, `input-to-photon`.
   Free: `pacing-and-fun` first. Add first: `toybox-first`, `determinism-replay` (seeded layouts so a second round differs), then agency checks.
2. **Is it mat-shaped (cells on screen) or a scene controlled by cells?**
   Mat-shaped: `teaching-in-seconds`. Add first: `signifiers`, `mapping-visible`.
   Scene: `motion-and-camera` plus `step-response-and-forgiveness`. Add first: `camera-smoothing`, `acceleration-friction`, `coyote-grace`, `input-buffer`.
3. **How many players share the mat: 1, 2 to 4, or 5 to 8?**
   One: skip `many-players-on-one-mat`. Two or more: it is mandatory, and so is `mpstudio skill mat-game-design menus.md` (who operates the menus). Add first: `presence-colour-groups`, `join-leave`, `voice-limit`. Five or more: add `group-split-eight` and `turn-taking`.
4. **Does anything attack or arrive on a timer (hazards, enemies, falling items)?**
   Yes: categories `readability-from-distance`, `impact-and-juice`, `pacing-and-fun`. Add first `telegraphing`, `anticipation-overshoot`, `flow-and-rests`. Add `hitstop` only if hits are short and rare.
5. **Can a first-time person learn it in under ten seconds with nobody explaining?**
   If not: `teaching-in-seconds` first. Add first: `teach-by-doing`, `contextual-prompt`, `signifiers`.
6. **Will it be watched from two to four metres on a TV or tablet?**
   Assume yes. `readability-from-distance`. Add first: `legibility-safe-area`, `silhouette-colours`, `accessibility-switches`. Palette polish comes last.
7. **Is the target a mid-range phone, possibly mirrored to a TV?**
   Yes: `performance-on-phones`. Add first: `frame-budget`, `avoid-hitches`, `batching-overdraw`; `render-scale` if the screen is large.
8. **Does a round last over about three minutes, or demand repeated big movements?**
   Yes: category `pacing-and-fun`. Add first `flow-and-rests`, `fatigue-pacing`, `idle-reentry`, `rest-on-home`.
9. **Are scores compared between people of different skill, or is it co-op?**
   Categories `many-players-on-one-mat`, `pacing-and-fun`. Compared: `catch-up`, `visible-mastery`. Co-op: `presence-colour-groups`, `shared-goal-feedback`; and `catch-up` as assistance for the weakest seat (it scales that player's window or pace, not a score).
10. **Does the game use shake, flash, strong pulses, loud or layered audio?**
    Yes: categories `readability-from-distance`, `audio`, `impact-and-juice`. Add first `accessibility-switches`, `flicker-stability`, `screen-shake` with a cap, `voice-limit`, `sound-variation` (small pitch changes only), and read `game-audio`.

Always, whatever the answers: `instant-feedback`, `debounce`, `toybox-first`, `teach-by-doing`, `legibility-safe-area`, `event-ordering`, `real-playtest`.

A bare name in backticks (`debounce`, `telegraphing`) is a technique: its file is `references/techniques/<name>.md`.

## If the game may be made with Godot

When the person wants Godot, or you are weighing Godot for this game: Godot's web export has a known memory problem on phones (emscripten issue #21921: GL object numbers are never reused, so a game that redraws polygons every frame keeps growing while it plays). Before you recommend Godot, look up whether the issue is fixed and whether a Godot release the person can use has the fix; go by what you find, and if you cannot check, treat it as not fixed. Fixed: Godot may be recommended. Not fixed: recommend the web route (`mpstudio skill webgl-game`). If the person still wants Godot, tell them plainly that on a phone the game's memory may keep rising the longer it is played, and that it may stutter or be closed by the system; then use the three workarounds in `mpstudio skill godot-game web-export.md` ("Memory on phones": Studio's build, fewer polygons redrawn each frame, a long test on a phone).

## Categories

| Category file in `references/` | About |
|---|---|
| `references/step-response-and-forgiveness.md` | making a step feel answered at once and forgiving |
| `references/impact-and-juice.md` | reward, weight, and polish on events |
| `references/teaching-in-seconds.md` | learn with no helper |
| `references/many-players-on-one-mat.md` | groups, join and leave, fairness |
| `references/readability-from-distance.md` | big screen, mixed ability, accessibility |
| `references/motion-and-camera.md` | movement feel, camera |
| `references/audio.md` | step sounds, music behaviour, voice limits |
| `references/performance-on-phones.md` | frame budget on phone and TV |
| `references/correctness-and-testing.md` | scripted-event tests, replay, playtests |
| `references/pacing-and-fun.md` | loop, difficulty, fatigue, replay |

Almost every game reads `pacing-and-fun` and `step-response-and-forgiveness`. Every game that ships reads `teaching-in-seconds` and `readability-from-distance`.

## Do not add (these hurt mat games)

- Tight timing windows with no grace. Use wide, tiered windows.
- Tiny targets or cells that need a precise toe. The cell is the target; do not subdivide it.
- Long tutorials or text screens. Standing people do not read.
- Effects that hide the playfield: fog, god rays, heavy bloom, vignette, depth of field, motion blur, big particle clouds, full-screen flashes.
- Shake or hitstop on every event. Keep them for one or two signature moments; keep the beat clock running.
- Many simultaneous choices; three or four is the limit for a mixed group.
- Rules needing analog values, rapid stamping, or sustained hopping.
- Heavy upward pitch shifts or many layered voices.
- Unlimited particles or decals.
- Network play, servers, telemetry, accounts. The game runs offline and sends nothing.
- Anything that requires a step on cell 5.

## Record the choices

`DESIGN-CHOICES.md` has four parts: picked (technique, why, parameters you set), rejected (technique, why), open questions for playtests, and the date of the last playtest. A parameter that is not written down will be lost on the next change. Keep it current; `playtest-and-check` and the person both read it.

## References

- `references/scripted-events.md`: how to test any technique with timed fake steps.
- `references/index.md`: all 309 source terms with a verdict.

## Not in this skill

- the concept and the mat layout: `mpstudio skill mat-game-design`
- stack code: `mpstudio skill webgl-game` or `mpstudio skill godot-game`
- running the checks: `mpstudio skill playtest-and-check`
