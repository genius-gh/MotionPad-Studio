# Simulated players

`mpstudio playtest . --play` (tool `playtest` with `play: true`) lets six simulated players play the built game, each on a page of its own and through the same keys as any playtest, and shows what happened to the game under each. Use it once a round can be played, to see how the game goes for different people before a real one stands on the mat.

| Player | What it does |
|---|---|
| `idle` | Never steps. |
| `random` | Steps on any of its own tiles, about 1.4 times a second. |
| `masher` | Steps on its own tiles as fast as it can, 5 times a second. |
| `typical` | Does what the game says would help (`next`), after about half a second, up to 0.2 s off; misses 1 in 10. |
| `sharp` | The same, quicker, exact, without a miss. |
| `follower` | The same as `typical`, but steps only while the screen asks for it (`shown`), and remembers nothing it was taught. |

They are not people: every one of these figures is a guess. `--who typical,masher` picks some, `--layout` and `--players` seat them (every seat plays), `--seconds` (40) is how long each plays, `--seed` repeats their choices. 40 seconds rarely reach the end of a round; the output says when they did not, and names a longer time.

## What the game reports

The first three need nothing. The others read two lists in `window.__probe()`, next to `state` and `score`. Report both from the first screen on, in every state; an empty list means "nothing now".

- **`next`: the steps that would help at this moment**, by the rules, whether or not anything on the screen says so: on the title the step that starts, in play the tile to be on, on a results page nothing, so that the round's numbers stay.
- **`shown`: the steps the screen asks for at this moment.** Fill it in the code that draws the prompt, from what was drawn. A copy of `next` proves nothing. Where the screen leaves the player to find out, it is empty, and that is a choice like any other.

```js
window.__probe = () => ({ state, score, next: rules.helpfulSteps(), shown: hud.prompts() })
// [{ player: 0, key: 'left' }]                          that tile, as soon as possible
// [{ cell: 4, inMs: 600 }]                              that tile, 0.6 s from now (a beat, a closing ring)
// [{ player: 0, key: 'back', holdMs: 1200 }]            stand on it that long
// [{ player: 0, key: 'left' }, { player: 0, key: 'right' }]   both feet together
// [{ player: 0 }, { player: 1 }]                        any tile of each
```

| Field | Meaning |
|---|---|
| `player`, `key` | The seat, from 0, and the tile's name in the layout: what the game gets as `e.player` and `e.key`. A game for one may leave `player` out. |
| `cell` | Instead of `key`: the cell, 1 to 9 without 5. Without either, any tile of that player will do. |
| `inMs` | How long until the step should land. Leave it out for "now". In `shown`, give it only when the screen shows the moment. |
| `holdMs` | How long the foot should stay, at most 10000; what is left of it will do. In `shown`, only when the screen says to hold. |

- Every entry is a step to be made, never one of several to choose from: on a menu, name the step that goes on. Entries of one player due at the same moment are made together. A player has two feet: of three such entries the first two are made.
- At most 16 entries. One that is not right (another player's tile, the centre, an unknown field) is left out, and the output says why.
- **Godot:** `MP.publish` carries only plain values, so publish the list as text, `MP.publish({ "next": JSON.stringify(steps) })`, and let `__probe` in `shell/boot.js` return `next: state.next, shown: state.shown`.
- The kits report `next` for the game they start with: replace it with your game's own. The kits do not report `shown`.
- `next` also moves a game that shows itself with nobody on the mat (`mpstudio skill motionpad-game attract.md`): `sharp` is the player in it.

## Reading it

- **The table:** steps made (by seat), the longest time neither `score` nor `state` changed, the states with the second each began, and the game's own numbers from start to end. The time without a change is told only for a game that reports a number named `score`: from the states alone, one long race would look like a standstill.
- **Another round.** `masher`, `random` and `follower` often step on past the results. A new round begins when a `state` comes again and `score` is back at what it was when that state came first (without a `score` all rounds are told as one). The numbers and the film strip are those of the first round; the score of what came after stands behind the numbers.
- **Not the same round for all.** Players who step anywhere also choose anything on a menu. Report the course or the difficulty in `__probe()` next to `score` (`courseIndex: 2`), and the output says who played which.
- **The film strip:** a row for each player. Look at it before you believe a number. A label says only what the game reported the whole time from before the picture until after it. Where there was no such thing twice in a row, it says `(unsure)` instead of the state, or leaves out what the screen asks for (`unsure` in `--json`).
- **Compare rows, not runs of different games.** `idle` moving on, or a `masher` near `typical`, each raise a question: is that how you want it? In a quiet game random steps should do nothing, and that is the design at work.
- **What the `follower` can tell:** whether the screen asks for the right step, and from when on it asks for none. It cannot tell whether a person would have learnt from the prompt, because it forgets each one as it goes away. A game that teaches a step once and then leaves it to the player is right to do so, and the follower stands still there; the output says from when to when. The question for you is whether the prompts up to that moment said everything a new player needs.
- **A state that never comes** in any row means nobody has seen that part yet.
- **Chance has a large part in one run.** On two example games with five seeds each, the best end score of `sharp` was up to 1.3 times its worst, that of `typical` 1.4 times, that of `masher` 4 and that of `random` 8 times; twice the very same choices ended 1.5 times apart, because one step landed a moment later; and whether a masher got past a menu for four at all was luck. Before you call a difference real, play again with other seeds and look whether it stays.

There is no score and no pass. `check` and `export` know nothing of it, and exit code 0 says only that the runs were made; a game that breaks on the way is told in its row. When the browser itself stops half way, or a message from it arrives incomplete (`E_PLAYTEST_STOPPED`), or a page says that it is ready and then answers nothing for 30 seconds (`E_PLAYTEST_TIMEOUT`), the exit code is 1, and what was played until then is still told. Both are first of all about this computer at this moment: run it again, with nothing else heavy beside it.

- **Never change a game to make these numbers look better.** Change it because of something you saw, and say what.
- **None of this replaces a real person** on a real mat: not whether it is fun, tiring, readable from three metres, or safe.
