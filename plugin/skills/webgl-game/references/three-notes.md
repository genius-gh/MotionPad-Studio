# three.js notes

- A `three` bundle passes `check` (tested with a scene of nine tiles); it prints a few dozen URL warnings from links inside the library, which are not errors.
- Install: `npm install three` in the game project. Import from `'three'`; the bundler includes only what you use.
- One renderer, one canvas. `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`; set the size from the logical size and fit with CSS as in `two-d-loop.md`.
- Colour: set the renderer's output colour space once and use the same colours on every material so tints match on a TV.
- Lights and shadows: start with an ambient plus one directional light and no shadow maps. A blob under characters (a dark circle on the floor) shows ground contact cheaply.
- Materials and shaders: first use of a material compiles it and can freeze a frame. Render each material once during loading (`renderer.compile(scene, camera)` or draw once off-screen), then call `MotionPad.ready()`.
- Draw calls: use `InstancedMesh` for repeated shapes (cell tiles, coins) and read `renderer.info.render.calls` while testing (`batching-overdraw`).
- Textures: a single atlas where possible; `.webp` or `.png` from the package; mipmaps on for photographic textures, off for crisp pixel art.
- Models: `.glb` and `.gltf` are not on the package's extension whitelist, so `check` rejects them; a glTF with embedded `data:` buffers also fails the policy. Build geometry in code (primitives, extrusions), or export meshes as arrays in a `.json` file and make a `BufferGeometry` from them. If the whitelist changes, `check` will say so.
- Dispose: when changing scenes, call `dispose()` on geometries, materials, and textures.
- Post-processing: avoid bloom and blur on a phone; if used, one pass at low strength, droppable first (`render-scale`).
- Headless playtest: a software WebGL context is slow; keep the scripted run short and do not judge frame times from it.
