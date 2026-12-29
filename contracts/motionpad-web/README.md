# Runtime 1.5.0: a game that shows itself

A game can show itself with nobody on the mat: a host turns `attract` on, the game goes straight to its play, and a script in the page steps on the tiles the game names. The same two files do it on a web site and in this tool.

| File | What it is |
|---|---|
| `motionpad.js` | The runtime; 1.5.0 added `attract` |
| `vectors/runtime-events.json` | The event vectors; the names of the ones for this begin with `attract:` |
| `motionpad-attract.js` | The page's own player. Made by `npm run make:attract` from `src/core/attract-page.js`, `attract.js`, `players.js` and `play-steps.js`; a test compares the two |

The version number stands in `motionpad.js` (`runtimeVersion`) and in `src/core/spec.js` (`RUNTIME_VERSION`); a test compares them.

## The runtime

- `window.__mpBoot.attract`: only the boolean `true` turns it on.
- `MotionPad.attract`: read only, always a boolean. An older runtime has no such member, so a game asks `MotionPad.attract === true` and needs no `minRuntime`.
- While it is on, `MotionPad.storage` answers `Unavailable` whatever the boot or a config says, and `localStorage` and `sessionStorage` are empty ones in memory, one pair for each page load. A browser that does not let them be replaced keeps its own, and the game starts all the same. IndexedDB, cookies and the Cache API are not touched.
- It does not mute the game.
- `window.__mpAttractGame` (`ready`, `route`), there only while it is on: whether the game called `MotionPad.ready()`, and its last `setRoute`. It is for the player below, not for games.

## The player

One classic script without dependencies. It comes after the runtime and before the game's first script, as a script of its own or in one file with the runtime. Where `__mpBoot.attract` is not `true` it does nothing.

- It reads `window.__probe()` every 40 ms and steps by `next` as the simulated player `sharp` does, for every seat of `__mpBoot`, with the key events of the keyboard mode and always the same choices.
- `__mpBoot.attractOrigin`: the origin of the page around the frame. That page gets `{ "motionpad": "attract", "v": 1, "state": "playing" | "stuck" }` by `postMessage`, each at most once for a page load, and no other origin does. Without a usable origin nothing is sent, and the player steps all the same.
- `playing`: after a step `score` or `state` changed, the game has called `MotionPad.ready()` and its route is not the menu.
- `stuck`: `score` and `state` stayed the same for 8 s, counted from the first `next` list (an empty one counts) and from every change after it; or there was no `next` list 20 s after the page's load event. It may come after `playing`, and the player stops with it.
- While the page is hidden (`document.hidden`) or the host has paused the game, nobody steps and no time counts.
- `window.__mpAttract` says the same inside the page: `{ playing, stuck, why, steps }`, the moments in ms since the page began or `null`, `why` being `no-next` or `no-change`.

What a site has to know: Chrome stops drawing a frame of another site that is `display: none`, `visibility: hidden` or out of view, without telling the page that it is hidden. The game stands still then, and the player says `stuck`. A frame that waits behind something else or with `opacity: 0` runs. The frame needs neither the focus nor leave to start sound. Nothing is sent before the page's load event unless the game has reported `next`, so a site needs a time limit of its own for a page that never loads.
