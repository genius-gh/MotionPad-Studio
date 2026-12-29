# kits/webgl

Starting points for games that run on WebGL (or plain canvas) in the browser.

- `starter-2d/` (`--kit webgl-2d`, the default): a 3x3 board drawn with WebGL 2, with a canvas fallback.
- `starter-3d/` (`--kit webgl-3d`): a three.js scene with the nine pads, rules in a module with no DOM and a test, a fixed-timestep loop that stops while the host has the game paused, asset groups, sound on the Web Audio clock, and an offline sound generator. `create` runs `npm install` for three.js.

Both report `next`, the steps that would help, and show themselves with nobody on the mat (`skills/motionpad-game/references/attract.md`).
