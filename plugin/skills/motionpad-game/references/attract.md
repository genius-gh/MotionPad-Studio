# A game that shows itself

With nobody on the mat, the game starts by itself, is played well, and begins again. A web site can show that instead of a picture, and Studio can record the preview video from it. It is optional: a game without it is listed like any other.

You do not write the player. When a host turns this on, it puts one into the page. It reads the steps the game reports as `next` and makes them, with the same events a person's steps give, quickly and without a miss. The game does four things, and nothing else about it changes.

The kits' games do all four already. Change the game, and keep them working.

## The four things

1. **It reports `next`**: the steps that would help at this moment, by the rules, in `window.__probe()`. `mpstudio skill playtest-and-check simulated-players.md` has the format. Report it from the moment the game has loaded and plays, not before: from the first list on, 8 seconds without a change count as a game that has stopped, and on a slow network a loading page takes longer than that.
2. **It goes straight to its play** while `MotionPad.attract` is `true`: no title, no menu, no how-to page, no check-in, no waiting for a first step. Set the difficulty, the course and the characters in the code, to those that look best.
3. **It begins again by itself** when a round ends, won or lost, without stopping on the results.
4. **It neither reads nor keeps what a player saved.** `MotionPad.storage` says that it is not available then, and `localStorage` and `sessionStorage` are empty ones for that page alone, so the code in `saving.md` needs nothing. IndexedDB, cookies, the Cache API and Godot's `user://` stay open: leave them alone yourself.

Then write `"attract": true` in `game.json`, last, once you have seen it work. It is `true` or not there at all.

```js
const attract = window.MotionPad?.attract === true   // an older app has no such member

if (attract) startRound(BEST_LOOKING)                 // instead of the title
else show('title')

function roundOver() {
  if (attract) return startRound(BEST_LOOKING)        // at once: no results, no best score
  saveBest(score)
  show('results')
}

window.__probe = () => ({ state, score, next: loaded ? helpfulSteps() : undefined })
```

In Godot the kit's autoload has `MP.attract()`; `board.gd` and `save.gd` show the same places.

## Rules that are easy to miss

- **Without `attract` nothing changes.** Everything hangs on that one constant. Play the same shots file before and after: the pictures have to be the same.
- **Do not step yourself.** A game with an autopilot of its own still has to report `next`: it counts as being played only after a step from the page's player has moved it.
- **Do not wait for sound, a touch or the focus.** On a web site the page has none of them, and its audio context may stay `suspended` for good. A game that follows its music needs a clock that runs all the same. What the browser refuses there for want of a touch (`play()` of an `<audio>` element, `navigator.vibrate`, the full screen) is a note in `check` and no error, as long as the game goes on without it.
- **Do not mute the game.** The video is recorded from the same play, with its sound. A web site keeps the page quiet by itself.
- **`score` or `state` has to move**, at least every 5 seconds, also between two rounds. After 8 seconds without a change the page's player gives up. A game without points reports how far it has come as `score`: metres, gates, notes. One `state` from the start of a race to its end is not enough.
- **Call `MotionPad.setRoute('game')`** as in any round, if the game calls `setRoute` at all: a game that says it is in a menu is not being played.
- **The fewest players the game takes** are seated. A game for two or more is shown with all of them stepping, so `next` has steps for each.

## What looks good

- **It is there soon.** On a web site people swipe on after a few seconds, and a game of 3 MB can take over 15 seconds to begin there. While `attract` is `true`, load what the first round needs and nothing else: whole songs, later levels and other characters come afterwards, or not at all.
- **A package of up to 10 MB** can be shown live by MotionPad Plaza, on a computer. A larger one is shown by its preview video, and the mode is still worth having: `export` records that video from it. A game exported from Godot is nearly always larger, because the engine alone takes about 10 MB.
- **Something happens in the first seconds.** Begin where the game is at its best, not where it is easiest: a second course, a full board, the third wave. The video is recorded from the first point on, so let `score` rise soon.
- **A step and what it does are both in the picture.** Whoever watches should see that feet make this happen.
- **It goes well, and not without effort.** A round that is almost lost and then saved is worth more than one with no danger in it.
- **It differs from minute to minute.** Take the next course or another character with each new round.
- **Short rounds, no long goodbye.** One second of cheering, then the next round. A game with a choice of lengths shows the shortest, as the kits do; `check` watches until a round has begun again, for two minutes at most, so a short one is also checked sooner. One of less than 5 seconds cannot be told from the play, and `check` then watches the whole two minutes.
- **Little to read.** No tutorial line, no "step to start".
- **What matters stands in the middle**: `mpstudio skill export-game preview-video.md` says what a phone cuts off, and which seconds are worth showing.

## A game that is already made

1. Write `next` first, from the rules and not from the screen: which tile helps now, and when. A pure function of the game's state is easiest to test.
2. Run `mpstudio playtest . --play --who sharp --seconds 60` (tool `playtest` with `play: true`). The same kind of player plays it from the title on. Does it get through a round, and does it look like somebody playing? If not, mend `next`, not the game.
3. Add the constant and the three places where it matters: the start, the end of a round, the saves.
4. Look at it (below), for longer than one round.
5. Write `"attract": true` in `game.json`.

## Look at it

`mpstudio preview .`, then open the address it prints with `attract=1` added (`?attract=1`, or `&attract=1` after another `?`). Take your hands off the keyboard and watch two rounds. Show it to the person: whether it looks good is theirs to say. Once `game.json` has the line, `check` watches the game show itself too, without sound and without the focus, and names what stopped it. It cannot say whether it is worth watching. It watches until a round has begun again, for two minutes at most: **the `score`, after at least 5 seconds above where the play began, falls back there all at once; without a `score`, the `state` in which the play began comes back after at least 5 seconds of others.** A game that is back there sooner, by a penalty or because two states take turns, is watched for the whole two minutes. When `check` saw no round begin again it says so in a note, which is no error. For pictures, `mpstudio video .` records about 10 seconds of it (`--after 20` begins later); that file, `preview-video.mp4`, is then the video of the game until you remove it.

| What you see | Why | What to do |
|---|---|---|
| Nobody steps; it stops after 20 seconds (`E_ATTRACT_NO_NEXT`) | `next` never came: not in `__probe()`, still "loading", or a list where a Godot game has to publish text | report it once the game has loaded, within 20 seconds of the page |
| It stops in the middle (`E_ATTRACT_STUCK`) | `score` and `state` stood still for 8 seconds: a long pause, a wrong tile in `next`, a game without `score` | shorten the pause, mend `next`, report a `score` that moves |
| It stops on the results or on "game over" (`E_ATTRACT_STUCK`) | the end of a round still waits for a step; `next` is rightly empty there | begin the next round yourself |
| The title comes first, or a page that waits for everybody (`E_ATTRACT_NOT_PLAYING` when it never gets further) | one of the pages before the play is not skipped | go to the play from every one of them |
| It stands still on a web site and runs in the preview | it waits for sound, a touch or the focus | start the clock without them |
| `check` says `[attract] uncaught: localStorage.getObject is not a function`, with this name or another, or `Illegal invocation`, and the game runs without `attract` | the game, or a library in it, adds a method to `Storage.prototype` or calls one of its methods on `localStorage`. The empty stores of this mode have `getItem`, `setItem`, `removeItem`, `clear`, `key` and `length`, and nothing of `Storage.prototype` | write functions of your own that take the store: `saveObject(localStorage, 'best', best)`, which calls `store.setItem(key, JSON.stringify(value))`, in place of `localStorage.setObject('best', best)` |
| A person's best score has changed (`W_ATTRACT_SAVES`) | the game saved in IndexedDB, a cookie or `user://` | ask `attract` before each read and write |

## The preview video

`mpstudio skill export-game preview-video.md` says how the export makes one from it, and that a video of the person's own always comes first.
