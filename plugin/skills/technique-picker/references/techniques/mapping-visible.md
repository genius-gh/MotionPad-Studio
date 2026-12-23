# Mapping always visible

Category: teaching-in-seconds. Source terms: Recognition over recall, Mental model, Consistency / standards.

**What.** Draw a small 3x3 grid, or put the cell icon in the scene, so people always see which cell does what. Same arrangement as the mat, same icon per action on every screen.

**Add when** the cells stand for actions or places that a player would have to remember. **Not as** a large overlay that covers the action.

**Starting point.** A mini grid in a corner at about 8 to 10 percent of the screen height, inside the safe area (`legibility-safe-area`), with each live cell drawn in its action's colour and icon. Decide once how the board is oriented and keep it.

```js
// src/mapping-visible.js
// Draws the 3x3 legend. mapping: { 4: { color: '#4cc9f0', label: 'L' }, ... }
export function drawLegend(ctx, x, y, size, mapping) {
  const cell = size / 3
  for (let c = 1; c <= 9; c++) {
    const cx = x + ((c - 1) % 3) * cell
    const cy = y + Math.floor((c - 1) / 3) * cell
    const m = mapping[c]
    ctx.fillStyle = m ? m.color : '#2a2f3a'
    ctx.fillRect(cx + 2, cy + 2, cell - 4, cell - 4)
    if (m) {
      ctx.fillStyle = '#ffffff'
      ctx.font = `${Math.round(cell * 0.5)}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(m.label, cx + cell / 2, cy + cell / 2)
    }
  }
}
```

```gdscript
# mapping_visible.gd
extends Control

# mapping: { 4: { "color": Color, "label": "L" }, ... }
var mapping: Dictionary = {}

func _draw() -> void:
	var cell := minf(size.x, size.y) / 3.0
	for c in range(1, 10):
		var origin := Vector2(float((c - 1) % 3), float(floori((c - 1) / 3.0))) * cell
		var color := Color("2a2f3a")
		if mapping.has(c):
			color = mapping[c]["color"]
		draw_rect(Rect2(origin + Vector2(2, 2), Vector2(cell - 4, cell - 4)), color)
```

**Pitfalls.** A mirrored picture (the board flipped against the floor) confuses people; show on the title screen how the board maps to the floor and confirm in a playtest. Never colour-code with colour alone.

**Test.** A scripted run checks that every action the rules accept has an entry in `mapping`, and the legend lists no cell the rules ignore.

```js
// test/mapping-visible.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { drawLegend } from '../src/mapping-visible.js'

test('legend draws only mapped cells with a label', () => {
  const labels = []
  const ctx = { fillRect() {}, fillText(t) { labels.push(t) }, set fillStyle(v) {}, set font(v) {}, set textAlign(v) {}, set textBaseline(v) {} }
  drawLegend(ctx, 0, 0, 90, { 4: { color: '#fff', label: 'L' }, 6: { color: '#fff', label: 'R' } })
  assert.deepEqual(labels, ['L', 'R'])
})
```
