# Legibility at distance and safe area

Category: readability-from-distance. Source terms: Legibility at distance, Safe area / overscan, Visual hierarchy.

**What.** The screen is read from two to four metres. Text and icons are large and high contrast, the most important thing is the biggest and brightest, and everything important stays inside an inset margin so a TV that crops the edges or a phone notch does not hide it.

**Add when** always. **Not as** tiny captions or HUD in the corners.

**Starting points (tune on a real TV at real distance).** Smallest important text at least 5 percent of the screen height; an inset margin of 5 percent on every side; one focal element per screen. The target to step next is the strongest contrast on screen.

```js
// src/legibility-safe-area.js
export const MIN_TEXT = 0.05
export const INSET = 0.05
export function safeRect(width, height, inset = INSET) {
  return { x: width * inset, y: height * inset, w: width * (1 - 2 * inset), h: height * (1 - 2 * inset) }
}
export const minFontPx = height => Math.ceil(height * MIN_TEXT)
export function inside(rect, safe) {
  return rect.x >= safe.x && rect.y >= safe.y && rect.x + rect.w <= safe.x + safe.w && rect.y + rect.h <= safe.y + safe.h
}
```

```gdscript
# legibility_safe_area.gd
extends MarginContainer

func _ready() -> void:
	var viewport_size := get_viewport_rect().size
	var m := int(viewport_size.y * 0.05)
	add_theme_constant_override("margin_left", m)
	add_theme_constant_override("margin_right", m)
	add_theme_constant_override("margin_top", m)
	add_theme_constant_override("margin_bottom", m)
```

Put all HUD inside this container. In WebGL, draw the HUD within `safeRect(logicalWidth, logicalHeight)`.

**Pitfalls.** A laptop is not a TV: check the screenshot downscaled to a quarter of its size, which approximates distance. Text over a busy background needs a solid plate.

**Test.** Every HUD rectangle is `inside` the safe rectangle, and every font size is at least `minFontPx`.

```js
// test/legibility-safe-area.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { safeRect, inside, minFontPx } from '../src/legibility-safe-area.js'

test('hud inside the safe area', () => {
  const safe = safeRect(1920, 1080)
  assert.ok(inside({ x: 100, y: 60, w: 400, h: 100 }, safe))
  assert.ok(!inside({ x: 10, y: 10, w: 400, h: 100 }, safe))
  assert.equal(minFontPx(1080), 54)
})
```
