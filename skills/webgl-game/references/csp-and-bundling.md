# Security policy and bundling

The host adds this policy to every response; what the game's own HTML says does not matter. Preview and `check` serve with the same policy, so violations show up on the computer.

```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline';
img-src 'self' blob:; media-src 'self'; font-src 'self'; connect-src 'self'; worker-src 'self';
frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
```

Consequences:

- `script-src 'self'`: only `<script src>` files and imports. No `eval`, `new Function`, `setTimeout("code")`, or inline handlers (`onclick=`).
- `'wasm-unsafe-eval'`: WebAssembly is allowed (engines, decoders).
- `connect-src 'self'`: `fetch` and XHR to the package only. WebSocket and `EventSource` to other hosts fail.
- `img-src 'self' blob:`: no `data:` images. A `canvas.toBlob` then `URL.createObjectURL` image is fine.
- `media-src 'self'`: audio from package files. Decode with `fetch(url)` then `decodeAudioData`.
- `worker-src 'self'`: package worker files only.
- `frame-src 'none'`: no iframes.

The host also denies camera, location, motion sensors, USB, Bluetooth, and payment, and refuses navigation and new windows.

## Bundling

- `build` uses esbuild (WebAssembly build) with ES module bundling. List entries in `game.json` `build.entries`; every entry becomes a file in `dist/`. Put static files in `build.static`.
- Do not use plugins or loaders that inline binary data as `data:` URLs. Copy files instead.
- Source maps are not needed in the package.
- Keep total size small: a mid-range phone downloads the package once, and large packages are slow to import.

## Libraries

| Library | Status |
|---|---|
| three.js | works |
| plain canvas 2D and WebGL 2 | works; the 2D starter |
| Pixi.js | reference only: use its build that avoids `eval`-style shader code (the `pixi.js/unsafe-eval` entry, despite its name) and turn off its worker features; no template |
| Phaser | reference only; test with `check` before building on it |
| Anything using `eval` or `new Function` (some template engines, schema validators) | replace it |
| Anything loading from a CDN | bundle it into the package instead |

If a library fails `check` with a script-src violation, search its source for `new Function` or `eval`; usually there is a documented no-eval build.

## Orientation

`game.json` `orientation` is `landscape` or `portrait`. The player app rotates for the game; the page must still scale to any aspect ratio with bars rather than crop.
