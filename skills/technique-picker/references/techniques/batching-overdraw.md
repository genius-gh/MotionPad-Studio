# Batching and overdraw

Category: performance-on-phones. Source terms: Draw calls, Instancing / batching, Overdraw, Fill-rate bound, Alpha test vs blend.

**What.** Keep draw calls low (one atlas, batched sprites, instanced meshes) and avoid stacks of full-screen translucent layers. Phones are fill-limited: a TV-sized canvas with big blended layers costs more than many small draw calls.

**Add when** the game has many sprites, particles, or glow layers. **Not as** the first fix: measure with `frame-budget` first and find out whether the CPU or the GPU is the limit.

**Starting points.** One texture atlas for sprites. Prefer cutout transparency over blended where you can. Limit full-screen effects to one. In three.js use `InstancedMesh` for repeated shapes and read `renderer.info.render.calls` to see the count.

```js
// src/batching-overdraw.js
// three.js: one instanced mesh for all the cell tiles instead of nine meshes.
export function makeTiles(THREE, count, geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  return mesh
}
export const drawCalls = renderer => renderer.info.render.calls
```

```gdscript
# batching_overdraw.gd
extends Node

func draw_calls() -> int:
	return int(Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME))
```

For Godot 2D, share one `CanvasItemMaterial` and an atlas; the Compatibility renderer batches sprites that share a texture.

**Pitfalls.** Transparent sprites sorted by depth break batching. Particles that are each a full-screen quad are overdraw.

**Test.** Print the draw-call count in `window.__probe()` during the scripted run and assert it stays under a ceiling chosen in `DESIGN-CHOICES.md`.

```js
// test/batching-overdraw.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { drawCalls } from '../src/batching-overdraw.js'

test('reads the counter', () => {
  assert.equal(drawCalls({ info: { render: { calls: 37 } } }), 37)
})
```
