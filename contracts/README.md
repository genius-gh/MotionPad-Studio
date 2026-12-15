# contracts

The game-side interface `window.MotionPad` and its test vectors, as pinned copies. Do not edit them here.

- `motionpad-web/motionpad.js`: the reference runtime. The preview and the headless playtest inject it before the game's first script.
- `motionpad-web/vectors/`: event vectors (run against the runtime with a fake clock) and mat-layout vectors (`pad.json`, judged by every implementation of the layout rules).
- `UPSTREAM.json`: records that this is a proposal, not yet a published upstream version, and the sha256 of each file. A test compares the hashes.

The security settings (CSP, Permissions-Policy), the package format limits and the sound measurement live in `src/core/spec.js` and `src/core/audio-measure.js`.
