# Accessibility switches

Category: readability-from-distance. Source term: Accessibility, Localization.

**What.** A short list of options that make the game playable for more people: shake off, flash off, reduced motion, colour-blind-safe palette, no information carried by sound alone, a slower mode, a quiet way to play, and a seated or reduced-reach option.

**Add when** the game uses shake, flashes, strong pulses, or sound cues (question 10). The first four are cheap and fit nearly any game. Add the quiet way when the game has jumps or fast steps.

**Starting points.** Effects default on only if they pass `flicker-stability`. Every switch has a visible, step-able toggle on the title or pause screen. The settings last for the session; the game has no account, so keep them in memory (do not write to storage unless you tell the person). Detect the system's reduced-motion preference where it exists.

**The quiet way.** For the neighbours below, a sleeping child or a sore knee: every jump becomes one soft step, every run a held tile or a slow left and right. The whole game can be finished with it, for the same reward, and the title screen offers it before the first step.

```js
// src/accessibility-switches.js
export function createSettings(systemReducedMotion = false) {
  const s = { shake: !systemReducedMotion, flash: !systemReducedMotion, reducedMotion: systemReducedMotion, slowMode: false, quiet: false, shapesAlways: true }
  const listeners = new Set()
  return {
    get(name) { return s[name] },
    set(name, value) { s[name] = value; listeners.forEach(fn => fn(name, value)) },
    onChange(fn) { listeners.add(fn) },
  }
}
// In the browser: createSettings(matchMedia('(prefers-reduced-motion: reduce)').matches)
```

```gdscript
# accessibility_switches.gd
extends Node

signal changed(name: String, value: bool)
var shake := true
var flash := true
var reduced_motion := false
var slow_mode := false
var quiet := false

func set_switch(name: String, value: bool) -> void:
	set(name, value)
	changed.emit(name, value)
```

**Pitfalls.** An off switch tied to the game state is lost on restart: keep it above the game state. A switch that only exists in a menu nobody reaches does not exist. Remember the cell-driven way to reach it (a held corner cell).

**Test.** With every switch off the game still runs the scripted round and the rules tests pass; effects honour the setting (the shake offset is 0 when `shake` is false).

```js
// test/accessibility-switches.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSettings } from '../src/accessibility-switches.js'

test('settings notify', () => {
  const s = createSettings(true)
  assert.equal(s.get('shake'), false)
  const seen = []
  s.onChange((n, v) => seen.push([n, v]))
  s.set('shake', true)
  assert.deepEqual(seen, [['shake', true]])
})
```
