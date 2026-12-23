# Shared camera

Category: whole-journey. Mat technique M26.

**What.** Two or more players who walk freely share one screen. The camera keeps everyone in the picture, zooms out to a limit, and beyond that the game deals with the distance instead of the camera.

**Add when** each player moves their own character in a place larger than the screen. **Not when** everyone shares one vehicle or the place fits on the screen.

**Starting points.** Aim at the middle of the box around all players, with a margin of 15 percent. Zoom out until characters are about 8 percent of the screen's height, no further: smaller cannot be followed from the mat. When they are further apart, choose what fits the game: nobody can leave the picture (the edge holds softly), the one left behind is carried along (a balloon, a bubble), or a marker in the player's colour at the screen's edge shows where they are. The example `lantern-trail` holds both players inside the picture and carries one who is left far behind. Smooth the middle and the zoom (`camera-smoothing`), the zoom more slowly.

```js
// src/shared-camera.js
// people: [{ x, y }]; view: the world size seen at zoom 1. A smaller zoom shows more.
export function frameAll(people, view, { margin = 0.15, minZoom = 0.6, maxZoom = 1 } = {}) {
  const xs = people.map(p => p.x)
  const ys = people.map(p => p.y)
  const w = Math.max(...xs) - Math.min(...xs)
  const h = Math.max(...ys) - Math.min(...ys)
  const room = 1 - 2 * margin
  const need = Math.min(w ? (view.w * room) / w : Infinity, h ? (view.h * room) / h : Infinity)
  return {
    x: (Math.max(...xs) + Math.min(...xs)) / 2,
    y: (Math.max(...ys) + Math.min(...ys)) / 2,
    zoom: Math.min(maxZoom, Math.max(minZoom, need)),
    apart: need < minZoom, // the camera alone cannot do it: hold, carry or mark
  }
}

// The soft edge: may this player take this step? Always yes when it brings the group closer.
export function mayStep(people, i, to, view, opts) {
  const after = people.map((p, k) => (k === i ? to : p))
  if (!frameAll(after, view, opts).apart) return true
  const spread = list => list.reduce((s, p) => s + Math.hypot(p.x - list[i].x, p.y - list[i].y), 0)
  return spread(after) < spread(people)
}
```

```gdscript
# shared_camera.gd
extends Camera2D

@export var people: Array[Node2D] = []
@export var min_zoom := 0.6
@export var margin := 0.15

func _process(delta: float) -> void:
	if people.is_empty():
		return
	var box := Rect2(people[0].global_position, Vector2.ZERO)
	for p in people:
		box = box.expand(p.global_position)
	var view := get_viewport_rect().size * (1.0 - 2.0 * margin)
	var need := minf(view.x / maxf(box.size.x, 1.0), view.y / maxf(box.size.y, 1.0))
	var want := clampf(need, min_zoom, 1.0)
	global_position = global_position.lerp(box.get_center(), 1.0 - exp(-4.0 * delta))
	zoom = zoom.lerp(Vector2(want, want), 1.0 - exp(-2.0 * delta))
```

**Pitfalls.** A split screen halves everything that has to be read from the mat; use it only when players truly need to be apart. A player who stepped off the mat must not hold the others: after a quiet spell their character follows (`idle-reentry`, `join-leave`). A step that is refused at the edge still has to be answered on screen (`instant-feedback`).

**Test.** The middle is right, the zoom stops at its limit and says so, and a player at the edge may come back but not go further.

```js
// test/shared-camera.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { frameAll, mayStep } from '../src/shared-camera.js'

const view = { w: 100, h: 60 }

test('frames everyone, down to a limit', () => {
  const near = frameAll([{ x: 0, y: 0 }, { x: 20, y: 0 }], view)
  assert.deepEqual([near.x, near.zoom, near.apart], [10, 1, false])
  const far = frameAll([{ x: 0, y: 0 }, { x: 300, y: 0 }], view)
  assert.deepEqual([far.zoom, far.apart], [0.6, true])
  assert.equal(frameAll([{ x: 5, y: 5 }], view).zoom, 1)
})

test('the edge holds one way only', () => {
  const people = [{ x: 0, y: 0 }, { x: 130, y: 0 }]
  assert.equal(mayStep(people, 1, { x: 131, y: 0 }, view), false)
  assert.equal(mayStep(people, 1, { x: 129, y: 0 }, view), true)
})
```
