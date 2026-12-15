# Voice limit

Category: audio. Source term: Voice limiting.

**What.** A maximum number of simultaneous sounds. When it is reached, drop the oldest or quietest. With eight players stepping at once, unlimited voices become mush or clip.

**Add when** two or more players, or any game with a busy soundtrack. **Not when** a single player triggers few sounds.

**Starting points.** 8 to 12 voices for effects; music is separate. Give each player's step sound a slightly different tone so a crowd still reads as many.

```js
// src/voice-limit.js
export function createVoices(max = 10) {
  const active = []   // { id, startedAt }
  return {
    // Returns the id to stop, if the limit was hit, else null.
    start(id, t) {
      active.push({ id, startedAt: t })
      if (active.length <= max) return null
      active.sort((a, b) => a.startedAt - b.startedAt)
      return active.shift().id
    },
    end(id) { const i = active.findIndex(v => v.id === id); if (i >= 0) active.splice(i, 1) },
    count() { return active.length },
  }
}
```

```gdscript
# voice_limit.gd
extends Node

# Godot caps simultaneous playbacks per player node with max_polyphony; use one node per sound kind.
func configure(player: AudioStreamPlayer, voices: int = 8) -> void:
	player.max_polyphony = voices
```

**Pitfalls.** Dropping the newest sound feels like a missed step; drop the oldest. Sum of all voices can still clip: leave headroom on every effect (`game-audio`).

**Test.** Nine starts in one frame with a limit of 8: the oldest is stopped and the count stays at 8.

```js
// test/voice-limit.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createVoices } from '../src/voice-limit.js'

test('limit', () => {
  const v = createVoices(8)
  let dropped = null
  for (let i = 0; i < 9; i++) dropped = v.start(i, i) ?? dropped
  assert.equal(dropped, 0)
  assert.equal(v.count(), 8)
})
```
