# Silhouettes and distinct colours

Category: readability-from-distance. Source term: Silhouette detail, Gestalt principles.

**What.** Players, cells, and hazards are recognisable by shape from far away. Each player has both a colour and a shape, never colour alone.

**Add when** several players share the screen, or it is watched from a few metres. **Not as** fine detail that disappears at distance.

**Starting point.** Give each of up to eight players a shape (circle, square, triangle, diamond, star, hexagon, cross, ring) and a colour; keep luminance different between neighbours so a greyscale render still separates them.

```js
// src/silhouette-colours.js
export const SHAPES = ['circle', 'square', 'triangle', 'diamond', 'star', 'hexagon', 'cross', 'ring']
export const luminance = hex => {
  const n = parseInt(hex.slice(1), 16)
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
}
export function shapesAreUnique(count) { return new Set(SHAPES.slice(0, count)).size === count }
```

```gdscript
# silhouette_colours.gd
extends Node

const SHAPES: PackedStringArray = ["circle", "square", "triangle", "diamond", "star", "hexagon", "cross", "ring"]

func shape_of(player: int) -> String:
	return SHAPES[player % SHAPES.size()]
```

**Pitfalls.** A shape drawn small is a blob. Make the shape part of the avatar and of the cell highlight, large enough to see at a quarter size.

**Test.** For the players in a game, shapes are unique and no two colours have almost the same luminance.

```js
// test/silhouette-colours.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { luminance, shapesAreUnique } from '../src/silhouette-colours.js'

test('distinct', () => {
  assert.ok(shapesAreUnique(8))
  assert.ok(Math.abs(luminance('#3b82f6') - luminance('#f59e0b')) > 0.05)
})
```
