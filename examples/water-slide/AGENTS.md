# Water Slide

A floor-mat game. The player steps on a 3x3 mat; the game only ever sees `window.MotionPad`.

- `src/main.js` is bundled into `dist/` by `mpstudio build`; files in `public/` are copied as they are.
- `mpstudio preview .` plays it in a browser (keys Q W E / A S D / Z X C are cells 1-9).
- `mpstudio check .` must say PASS before anything is exported.
- `mpstudio export .` signs a `.mpsg` next to the project. Tell the person to back up a new author key; publishing is theirs.
- Only relative paths; no network, no inline scripts, no `eval`; sound above 16 kHz is refused.
