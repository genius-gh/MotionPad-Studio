# Flow and rests

Category: pacing-and-fun. Source terms: Flow, Difficulty curve / pacing.

**What.** Match challenge to the group, and alternate tense stretches with calm ones. Feet get tired, so rests are required.

**Add when** a round lasts more than a minute, or anything arrives on a timer. **Not when** every round is a few seconds.

**Starting points (estimates).** The first two minutes are easy. Each 20 to 30 seconds of intense stepping is followed by a 5 to 10 second easy beat. Aim the challenge at the weakest player in a mixed group and give the strongest a bonus goal.

```js
// src/flow-and-rests.js
// Difficulty 0..1 at time t: ramps up over 25 s, then rests for 8 s, repeating.
export function intensityAt(tMs, { warmupMs = 120000, burstMs = 25000, restMs = 8000 } = {}) {
  if (tMs < warmupMs) return 0.2
  const phase = (tMs - warmupMs) % (burstMs + restMs)
  return phase < burstMs ? 0.4 + 0.6 * (phase / burstMs) : 0.15
}
// Longest stretch (ms) with more than maxPerSecond steps from one player.
export function longestBurst(stepTimes, maxPerSecond = 2) {
  let best = 0
  let start = 0
  for (let i = 0; i < stepTimes.length; i++) {
    while (stepTimes[i] - stepTimes[start] > 1000) start++
    const rate = i - start + 1
    if (rate > maxPerSecond) best = Math.max(best, stepTimes[i] - stepTimes[start])
  }
  return best
}
```

```gdscript
# flow_and_rests.gd
extends Node

func intensity_at(t_ms: float) -> float:
	if t_ms < 120000.0:
		return 0.2
	var phase := fmod(t_ms - 120000.0, 33000.0)
	return 0.4 + 0.6 * (phase / 25000.0) if phase < 25000.0 else 0.15
```

**Pitfalls.** Rests that look like a stall make players wonder if the game froze: keep something moving (music, a calm animation). Do not put the rest at the very moment of a score announcement.

**Test.** Log steps per second per player in a scripted full round; assert it never exceeds the cap for longer than the burst length.

```js
// test/flow-and-rests.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { intensityAt, longestBurst } from '../src/flow-and-rests.js'

test('curve and cap', () => {
  assert.equal(intensityAt(60000), 0.2)
  assert.equal(intensityAt(120000 + 26000), 0.15)
  assert.ok(intensityAt(120000 + 20000) > 0.8)
  const steps = Array.from({ length: 10 }, (_, i) => i * 300)
  assert.ok(longestBurst(steps, 2) > 0)
  assert.equal(longestBurst([0, 600, 1200, 1800], 2), 0)
})
```
