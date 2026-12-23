# Reading a failed check

Every finding has a stable code (`references/finding-codes.md` lists them with what to do) and one root cause appears once; the table below matches the message text a person sees. Fix errors in this order: file and name problems, policy violations, `ready`, exceptions, sound.

| Message contains | Meaning | Usual fix |
|---|---|---|
| `<file>: file names may only use lower-case ...` | a name with capitals, spaces, or other characters | the message names the file and gives a kebab-case spelling (`Player Sprite.PNG` becomes `player-sprite.png`); rename it and update every reference to it |
| `game.json: "players" is ...` | the top-level `players` list holds something other than 1 and/or 2 | keep it to `[1]`, `[2]` or `[1, 2]` and declare 3 or more players in `pad.players` (`mpstudio skill mat-game-design layouts.md`) |
| `extension not on the whitelist` | the file type cannot be in a package | convert it (images to webp or png, sound to m4a or wav, fonts to woff2); for models see `mpstudio skill webgl-game three-notes.md` |
| `over the ... per-file limit` / `total ... over the ... limit` | too big | compress, subset fonts, split music, remove unused files |
| `request outside the game's origin` | an absolute URL or a CDN | bundle the file, use a relative path or `MotionPad.assets.url` |
| `csp ...` with a directive | the security policy blocked something | `script-src`: eval or inline script; `img-src`: a `data:` image; `connect-src`: a request to another host; `worker-src`: a `blob:` worker; see `mpstudio skill webgl-game csp-and-bundling.md` |
| `permission or popup request` | the game asked for a device permission such as camera or location, or opened a window | remove it; the game does not need those |
| `dialog`, `download attempt`, `file chooser opened` | `alert`, a saved file, an upload | remove; show messages in the game's own screens |
| `popup`, navigation away | `window.open`, `target="_blank"`, a link to a site | remove the link |
| `Service Worker` | registration attempted | remove it; some tools add one by default (turn off PWA settings) |
| `WebSocket` | a socket to somewhere | remove it; there is no network |
| `console.error: ...` / `uncaught: ...` | the game threw | read the message, fix the cause |
| `Failed to load resource: ... 404 (Not Found): <file>` | the game asked for a file the output folder does not have | add that file (for a build, to the static folder) or correct the path; capitals count |
| `MotionPad.ready() was not called within 10 s of load` | readiness never signalled, or the page failed before it | call `ready()` after the first screen; check the console error above |
| `window.__probe() threw` | the probe function failed | make it return `{ state, score }` without touching undefined things |
| `every picture taken while the game ran is one flat colour` (warning) | the game started and drew nothing | look at the code that draws the first screen; if one colour is the design, ignore it |
| `no step changed what window.__probe() reports` / `no step changed the picture` (warning) | the game may not react to steps, or never leave its first screen | play it in `preview`; make sure steps from `MotionPad.on('down')` change the state and that `__probe` reports it; if a game that does not answer steps is the design, ignore it |
| `one step on the centre tile took it on` (warning) | the first screen waits for cell 5, which has no sensor on the real mat | let any of the eight outer cells do it |
| `__probe() never changed` (note, only with a shots file) | the steps of the file changed nothing the game reports | the lines about the steps say what each one met; compare them with what the game waits for |
| `no sound: nothing in the game's files can play one` (note) | the game is silent | `game-audio` for a sound on each step; if silence is the design, ignore it |
| `pad: ...` | the `pad` in `game.json` is not valid | `mpstudio skill mat-game-design layouts.md` |
| `layouts: ...` on a finding | the problem happened in those layout runs | test that layout and player count in preview |
| `high-frequency content ...` | a sound file fails the rule | `game-audio` |
| `session sound N ...` | the live session produced sound that fails | `game-audio` |
| `session sound N (sampleRate 44100): ...` | the same, from an audio context at another rate than 48000, where the check can also refuse clean sound, above all on a busy computer | make every context with `sampleRate: 48000`, an `OfflineAudioContext` too, and check again before you change a sound |
| `whole-session sound: NOTHING WAS HEARD ...` | the check passes, but the session never reached a moment with sound, so it says nothing about the sound the game plays | a `--shots` file that plays to a moment with sound; do not report the sound as checked before that |
| `whole-session sound: ... iframe` / `... loaded its page again ...` / `... longer than the 90 s ...` | some of the game's sound was not measured, so the check cannot pass it | play sound from the game's own page; change screens without loading a page; give a `--shots` file whose steps end within 90 s |
| `session sound N: cannot measure: ...` | the recording of that sound has a hole or cannot be judged; the message says why | a page that stalled for more than 8 s with sound going on: load in smaller steps, or start the sound when loading is done; sound rendered offline at 48000 beside a context at another sampleRate: make every context with 48000; samples that are not numbers: a division by 0 or a filter that runs away in the code that makes the sound; otherwise run the check again |
| `a sound session listens to one page ...` | the shots file loads or opens the page again, and the sound recorded so far would be lost | give the sound session a file without `reload`, and with `open` only as its first step |
| `shots file: ...` | the shots file has a mistake at the step named | the `next` line holds a correct file to copy |
| `cannot decode` | the audio file cannot be decoded | convert it |
| `playtest took longer than ...` | the game hung, or loads for very long | look for infinite loops, huge loads, or a stuck loading screen; run `playtest` again alone |
| `E_PLAYTEST_STOPPED` (`... stopped`, `a message from the browser arrived incomplete`) | the browser ended, or a message from it was cut on the way; with the second nothing points at the game | run the same command again, alone on the computer; only when it stops every time, look for a crash in the game's start-up |
| `REJECTED <code>` | a `.mpsg` was refused by the reader | run `verify`; usually rebuild and export again |

A bundled library (three.js for example) produces many URL warnings from links in its comments and strings. They are warnings, not errors.

## Habits

- Re-run after each fix; a second error may have been hidden behind the first.
- A warning about a URL in a comment or string is a prompt to look, not always an error; do not leave external URLs in shipped code anyway.
- If a failure appears only in `check` and not in `preview`, the difference is the policy: `preview` shows violations in the console too, so look there.
- If `check` fails on something in a third-party library, replace the library or its build; do not edit its files in `dist/`.
