# Juice bundle

Category: impact-and-juice. Source terms: Juice, Feedback layering.

**What.** A named list of small reactions per event (pulse, sound, particles, score popup), each with its own switch and intensity. Not one big effect.

**Add when** the toybox test passes (`toybox-first`) and a scoring or hit event feels flat. **Not on** every event: juice on everything hides the events that matter. There is no haptic channel, so use sound plus a visual.

**Starting point.** Per event: one pulse, one sound, optionally one pooled particle burst or popup. Budget the effects per second; drop the extras first when the budget is spent.

```js
// src/juice-bundle.js
export function createJuice(layers = { pulse: 1, sound: 1, particles: 1, popup: 1 }, budgetPerSecond = 24) {
  let windowStart = 0
  let used = 0
  return {
    set(layer, intensity) { layers[layer] = intensity },
    // Returns the layers to play now, strongest-priority first.
    react(eventName, t) {
      if (t - windowStart >= 1000) { windowStart = t; used = 0 }
      const out = []
      for (const [layer, intensity] of Object.entries(layers)) {
        if (intensity <= 0) continue
        if (layer !== 'pulse' && layer !== 'sound' && used >= budgetPerSecond) continue
        used++
        out.push({ layer, intensity, eventName })
      }
      return out
    },
  }
}
```

```gdscript
# juice_bundle.gd
extends Node

var layers := { "pulse": 1.0, "sound": 1.0, "particles": 1.0, "popup": 1.0 }

func enabled(layer: String) -> bool:
	return float(layers.get(layer, 0.0)) > 0.0
```

**Pitfalls.** Each layer must be switchable so you can find the one that hurts readability, and so `accessibility-switches` can turn it off.

**Test.** With every layer off the rules and the rule tests still pass; with the budget spent only pulse and sound remain.

```js
// test/juice-bundle.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createJuice } from '../src/juice-bundle.js'

test('budget keeps pulse and sound', () => {
  const j = createJuice(undefined, 2)
  const first = j.react('hit', 0).map(x => x.layer)
  assert.deepEqual(first, ['pulse', 'sound'])
  j.set('particles', 0)
  assert.ok(!j.react('hit', 10).some(x => x.layer === 'particles'))
})
```
