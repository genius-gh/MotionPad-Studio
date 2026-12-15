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
| `console.error: ...` / `uncaught: ...` | the game threw | read the message, fix the cause; a missing file shows as a failed load |
| `MotionPad.ready() was not called within 10 s of load` | readiness never signalled, or the page failed before it | call `ready()` after the first screen; check the console error above |
| `window.__probe() threw` | the probe function failed | make it return `{ state, score }` without touching undefined things |
| `__probe() never changed` (note) | the game may not react to steps | make sure the keyboard events reach your handlers and state changes |
| `pad: ...` | the `pad` in `game.json` is not valid | `mpstudio skill mat-game-design layouts.md` |
| `layouts: ...` on a finding | the problem happened in those layout runs | test that layout and player count in preview |
| `high-frequency content ...` | a sound file fails the rule | `game-audio` |
| `session sound N ...` | the live session produced sound that fails | `game-audio` |
| `cannot decode` | the audio file cannot be decoded | convert it |
| `playtest took longer than ...` / `playtest stopped` | the game hung or the browser died | look for infinite loops, huge loads, or a stuck loading screen; run `playtest` again alone |
| `REJECTED <code>` | a `.mpsg` was refused by the reader | run `verify`; usually rebuild and export again |

A bundled library (three.js for example) produces many URL warnings from links in its comments and strings. They are warnings, not errors.

## Habits

- Re-run after each fix; a second error may have been hidden behind the first.
- A warning about a URL in a comment or string is a prompt to look, not always an error; do not leave external URLs in shipped code anyway.
- If a failure appears only in `check` and not in `preview`, the difference is the policy: `preview` shows violations in the console too, so look there.
- If `check` fails on something in a third-party library, replace the library or its build; do not edit its files in `dist/`.
