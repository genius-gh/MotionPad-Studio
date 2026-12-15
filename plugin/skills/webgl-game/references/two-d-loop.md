# 2D drawing, scaling, and the loop

## Logical size and fitting

Draw in the logical size from `game.json` (for example 1920 by 1080) and let CSS fit the canvas to the window with bars:

```js
// src/fit.js
// The canvas keeps the logical size; CSS scales it to the window and leaves bars.
export function setupCanvas(canvas, logicalWidth, logicalHeight, pixelScale = 1) {
  canvas.width = Math.round(logicalWidth * pixelScale)
  canvas.height = Math.round(logicalHeight * pixelScale)
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.objectFit = 'contain'
  return { scaleX: canvas.width / logicalWidth, scaleY: canvas.height / logicalHeight }
}
```

A pixel scale above 1 makes text and lines sharper on a large screen but costs fill rate; start at 1 and raise it only if the frame budget allows (`render-scale`).

```html
<!-- public/index.html -->
<body style="margin:0;background:#000;height:100vh;overflow:hidden">
  <canvas id="stage" style="display:block"></canvas>
  <script type="module" src="main.js"></script>
</body>
```

Use the returned scale in `ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)` and draw in logical coordinates. The starter shows the same page with a WebGL 2 renderer and a canvas 2D fallback.

## The loop

- Separate rules from drawing. Rules advance in fixed steps from a clock you own (`determinism-replay`); drawing runs every animation frame.
- Keep the clock in milliseconds; judge steps with `e.t`.
- On `pause`, stop advancing the clock; on `resume`, reset the "last frame" time so the first frame after resuming does not jump.
- Avoid allocating in the frame loop; pool particles (`avoid-hitches`).
- Draw large, high-contrast shapes first; add detail only if the frame budget allows (`frame-budget`).

## Pixel art

Set `image-rendering: pixelated` on the canvas style or draw to a small canvas and scale up; snap positions to whole pixels (`flicker-stability`).

## Text

Use a package font (`.woff2` in `public/`, `@font-face` with a relative URL) and wait for `document.fonts.ready` before the first draw, then call `MotionPad.ready()`.
