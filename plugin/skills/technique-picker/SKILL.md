---
name: technique-picker
description: Decide which techniques a floor-mat game needs, from the shape of the whole game (rounds, a long story, a world to explore) down to the feel of one step, and record the choice. Load after the concept is written and before building, and again when a user names a technique by its game-development term.
---

# Technique picker

Where to go instead: no concept yet: `mpstudio skill mat-game-design`; a technique is picked and is to be built: `mpstudio skill webgl-game` or `mpstudio skill godot-game`; a playtest fails: `mpstudio skill playtest-and-check`. Lost, or starting a game: `mpstudio skill motionpad-game`.

The techniques are building blocks. Look at the whole game first, then at one step, and combine the few blocks this game needs. No genre has a fixed recipe, and a game may be as short or as long as its maker wants. Open only the files the questions point to, and write down what you picked and what you refused.

## Method

1. Have the concept: who plays, what the feet do, the loop. Three lines are enough for a small game; a larger one has `CONCEPT.md` (`mpstudio skill mat-game-design concept-template.md`).
2. Create `DESIGN-CHOICES.md` in the game project from `references/design-choices-template.md`: at most ten lines for a small game.
3. Answer "The shape of the game" first, then the ten questions about a step, and the question of the game's Genre tags in `references/kinds.md`. For each, open the named category file (one line per technique: when to add, cost, link); open a technique file only when you decide to add it or need its parameters.
4. Pick a subset: 5 to 10 in the first build, not counting the three every game gets ("Always", below). A long game grows in this order: one part, from its start to its stop; then the rest of that chapter; then the next chapter. A technique that only matters later (`stuck-help` before there is a puzzle) waits until then. Never add a category wholesale. What you considered and left out goes in the note with a short reason; "not needed yet" is a valid one.
5. After a playtest, revisit: add one technique at a time and record the parameter you tuned.
6. If the user names a term ("coyote time", "hitstop", "juice"), look it up in `references/index.md`: 309 terms, each with a verdict for a mat.

Numbers in all techniques are starting points for feet, estimated and never measured on a real mat. Tune by watching people.

## The shape of the game

Answer these from the concept, or ask the person: how long the game is and why people come back are theirs to decide.

A. **How does the whole game go: in rounds, chapter by chapter, or without an end?**
   Rounds: go on to C. Chapters, or one long journey: `whole-journey`. Add first: `chapters-and-stops`, `safe-saves`, `welcome-back`, `current-goal`. Without an end: `whole-journey`. Add first: `safe-saves`, `welcome-back`, and something that grows or fills (`collection-album`).
B. **Why does a player want to go on?** (more than one may be true)
   A better result: `visible-mastery`. A story: `read-with-feet`, `choose-with-feet`. Seeing what is there: `explore-and-reveal`. Gathering or making things: `collection-album`. Working something out: `stuck-help`. Being together, or simply relaxing: `toybox-first`, and leave the score out.
C. **What do the feet do in one stretch, for how long, and what follows it?**
   Steady stepping needs a rest after it, whatever the length of the game: `fatigue-pacing`, `flow-and-rests`. A game with several activities: `activity-mix`. Reading, watching and thinking count as rests.
D. **Do two or more players walk separately in a place larger than the screen?**
   Yes: `shared-camera`.
E. **Can a player fail, and how does the game show that it went well?**
   There is no default: ask. If one can fail, the danger is seen coming (`telegraphing`) and play goes on again within seconds. If not, something else changes with how it is played. "It went well" can be the thing that was made, a place that changed, a time, a score, what somebody in the story says, or nothing at all.

A game of a few minutes answers A with "rounds", B, C and E in a line each, and goes on.

## The ten questions about a step

1. **Is the core action timed (rhythm, reaction) or free (explore, collect)?**
   Timed: `step-response-and-forgiveness` and `correctness-and-testing` first. Add first: `tiered-hit-windows`, `debounce`, `instant-feedback`, `input-buffer`, `input-to-photon`.
   Free: `pacing-and-fun` first. Add first: `toybox-first`, `determinism-replay` (seeded layouts so a second round differs), then agency checks.
2. **Is it mat-shaped (cells on screen) or a scene controlled by cells?**
   Mat-shaped: `teaching-in-seconds`. Add first: `signifiers`, `mapping-visible`.
   Scene: `motion-and-camera` plus `step-response-and-forgiveness`. Add first: `camera-smoothing`, `acceleration-friction`, `coyote-grace`, `input-buffer`.
3. **How many players share the mat: 1, 2 to 4, or 5 to 8?**
   One: skip `many-players-on-one-mat`. Two or more: read it, and `mpstudio skill mat-game-design menus.md` if the game has menus. Add first: `presence-colour-groups`, `join-leave`, `voice-limit`. For a range such as 1 to 4: `scale-to-players` or `empty-seat-helper`. Five or more: add `group-split-eight` and `turn-taking`.
4. **Does anything attack or arrive on a timer (hazards, enemies, falling items)?**
   Yes: categories `readability-from-distance`, `impact-and-juice`, `pacing-and-fun`. Add first `telegraphing`, `anticipation-overshoot`, `flow-and-rests`. Add `hitstop` only if hits are short and rare.
5. **Can a first-time person learn it in under ten seconds with nobody explaining?**
   If not: `teaching-in-seconds` first. Add first: `teach-by-doing`, `contextual-prompt`, `signifiers`.
6. **Will it be watched from two to four metres on a TV or tablet?**
   Assume yes. `readability-from-distance`. Add first: `legibility-safe-area`, `silhouette-colours`, `accessibility-switches`. Palette polish comes last.
7. **Is the target a mid-range phone, possibly mirrored to a TV?**
   Yes: `performance-on-phones`. Add first: `frame-budget`, `avoid-hitches`, `batching-overdraw`; `render-scale` if the screen is large.
8. **Do the feet work for more than about a minute without a break, or make repeated big movements?**
   Yes: category `pacing-and-fun`. Add first `flow-and-rests`, `fatigue-pacing`, `idle-reentry`, `rest-on-home`. Standing on one foot: `one-foot-safety`, whatever the length.
9. **Are scores compared between people of different skill, or is it co-op?**
   Categories `many-players-on-one-mat`, `pacing-and-fun`. Compared: `catch-up`, `visible-mastery`. Co-op: `interdependent-work`, `presence-colour-groups`, `shared-goal-feedback`; and `catch-up` as assistance for the weakest seat (it scales that player's window or pace, not a score).
10. **Does the game use shake, flash, strong pulses, loud or layered audio?**
    Yes: categories `readability-from-distance`, `audio`, `impact-and-juice`. Add first `accessibility-switches`, `flicker-stability`, `screen-shake` with a cap, `voice-limit`, `sound-variation` (small pitch changes only), and read `game-audio`.

Always, whatever the answers: `instant-feedback`, `event-ordering`, `real-playtest`. Build them in without asking, and note one only where this game does something special with it.

Usual defaults, left out when the idea asks for it: `debounce`, `toybox-first`, `teach-by-doing`, `legibility-safe-area`.

A bare name in backticks (`debounce`, `telegraphing`) is a technique: its file is `references/techniques/<name>.md`.

## If the game may be made with Godot

Its web export has a known memory problem on phones. When the person wants Godot, or before you recommend it, follow "Before you build: memory on phones" in `mpstudio skill godot-game`.

## Categories

| Category: `references/<name>.md` | About |
|---|---|
| `step-response-and-forgiveness` | making a step feel answered at once and forgiving |
| `impact-and-juice` | reward, weight, and polish on events |
| `teaching-in-seconds` | learn with no helper |
| `many-players-on-one-mat` | groups, work that needs each other, amounts by player count, empty seats, fairness |
| `readability-from-distance` | big screen, mixed ability, accessibility |
| `motion-and-camera` | movement feel, camera |
| `audio` | step sounds, music behaviour, voice limits |
| `performance-on-phones` | frame budget on phone and TV |
| `correctness-and-testing` | scripted-event tests, replay, playtests |
| `pacing-and-fun` | loop, difficulty, fatigue, one foot, replay |
| `whole-journey` | chapters, saves, goals, dialogue, choices, exploring, collecting, help, testing a long game |

## Never

- Network play, servers, telemetry, accounts. The game runs offline and sends nothing.
- Anything that requires a step on cell 5: it has no sensor.
- Sound over the limit (`game-audio`), or a two-tile control on cells that are not an adjacent pair (`mat-game-design`).

## Usually harmful

The reason is what matters. If one of these is the point of the game, keep it and do it well; do not turn the idea into something more usual.

| Usually harmful | Why | If it is the point |
|---|---|---|
| Tight timing with no grace | feet land late and unevenly | show how close each step was, and give an easier window to start with |
| Pages of text before play | people waiting to start do not read | let them step first; a game made of text is `read-with-feet`: a page at a time, large, left at any time |
| More than three or four choices at once | hard to compare from the mat, and the way to the last is long | groups or pages with big pictures; in a menu, a touch as well |
| Fog, glow, blur, vignette, big particle clouds | they hide what to step next | keep the next tile, the players and any danger clear of it |
| Shake or hitstop on every event | tiring to watch, and the big moment is lost | keep the beat clock running, and add the off switch |
| Fast stamping or long hopping | tiring, slippery, loud for the neighbours | short bursts with rests, a rate above which faster earns nothing, a quiet way (`accessibility-switches`) |
| Many sounds or particles at once | noise, and slow frames on a phone | a cap (`voice-limit`, `frame-budget`) |

Two more to know about: the mat cannot tell where on a tile a foot is, and how hard a step lands (`strength`) has not been measured on real players, so a control built on either is a guess. More than three flashes a second can harm people who are sensitive to light (`flicker-stability`).

## Record the choices

The note says what was picked, what was not and why, the numbers special to this game, what to ask at the next playtest and when the last one was. Leave out what every game has. A number that is not written down is lost on the next change.

## References

- `references/scripted-events.md`: how to test any technique with timed fake steps.
- `references/index.md`: every term by name.

## Not in this skill

- the concept and the mat layout: `mpstudio skill mat-game-design`
- stack code: `mpstudio skill webgl-game` or `mpstudio skill godot-game`
- running the checks: `mpstudio skill playtest-and-check`
