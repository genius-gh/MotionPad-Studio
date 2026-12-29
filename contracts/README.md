# contracts

The game-side interface `window.MotionPad` and its test vectors, pinned copies in `motionpad-web/`. Do not edit them here.

- `motionpad-web/motionpad.js`: the reference runtime, 1.5.0. The preview, the checks and the recording inject it before the game's first script.
- `motionpad-web/vectors/`: event vectors (run against the runtime with a fake clock) and mat-layout vectors (`pad.json`, judged by every implementation of the layout rules).
- `UPSTREAM.json`: records that this is a proposal, not yet a published upstream version, and the sha256 of each pinned file. A test compares the hashes.
- `motionpad-web/motionpad-attract.js`: the page's own player of a game that shows itself (`motionpad-web/README.md`). `npm run make:attract` makes it here; a change to it goes upstream first, and the test of the hashes fails until the pin has moved.

The security settings (CSP, Permissions-Policy), the package format limits and the sound measurement live in `src/core/spec.js` and `src/core/audio-measure.js`.
