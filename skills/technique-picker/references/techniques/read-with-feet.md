# Reading with feet

Category: whole-journey. Mat technique M20.

**What.** Dialogue and story text that people can follow while standing on a mat: one line at a time, large, at a speed they can set, turned by a step from the person whose conversation it is.

**Add when** the game tells anything in words. Reading is a rest for the legs, so a story game may have plenty of it. **Not as** a way to explain the rules before play: that is `teach-by-doing`.

**Starting points (estimates).** At most two lines on screen, about 16 Chinese or Japanese characters or 40 Latin letters each, with the speaker's face or colour; more text is more pages. Text writes itself at about 55 characters a second in English and about 25 in Chinese or Japanese, times a setting (slow 0.7, normal 1, fast 1.45). The first step while it writes shows the whole line; the next step goes on. Ignore steps for the first 400 ms of a line, so a foot still walking does not skip it. With several players, whoever opened the talk turns the pages; another player's step makes their own character react and skips nothing. Any of that player's tiles reads on.

```js
// src/read-with-feet.js
export function createReader(lines, { owner = null, cps = 55, speed = 1, guardMs = 400 } = {}) {
  let i = 0
  let since = null
  let whole = false
  const writeMs = () => ([...lines[i]].length / (cps * speed)) * 1000
  const written = t => whole || t - since >= writeMs()
  return {
    tick(t) { if (since === null) since = t },
    // Returns 'wait' (too early), 'other' (not this player's talk), 'whole', 'next' or 'end'.
    step(player, t) {
      if (i >= lines.length) return 'end'
      if (since === null) since = t
      if (owner !== null && player !== owner) return 'other'
      if (t - since < guardMs) return 'wait'
      if (!written(t)) { whole = true; return 'whole' }
      i++
      since = t
      whole = false
      return i < lines.length ? 'next' : 'end'
    },
    state(t) {
      if (i >= lines.length) return { done: true, text: '' }
      const chars = [...lines[i]]
      const n = written(t) ? chars.length : Math.floor(((t - since) / 1000) * cps * speed)
      return { done: false, line: i, text: chars.slice(0, n).join(''), ready: n === chars.length }
    },
  }
}
```

```gdscript
# read_with_feet.gd
extends Node

var lines: Array[String] = []
var talk_owner := -1  # -1: anyone may read on
var cps := 55.0
var speed := 1.0
var _i := 0
var _since := -1.0  # when the line came up
var _whole := false

# Every frame while a line shows, from the first: the clock is rarely at 0 when a talk starts.
func tick(t: float) -> void:
	if _since < 0.0:
		_since = t

func written(t: float) -> bool:
	return _whole or t - _since >= lines[_i].length() / (cps * speed) * 1000.0

func step(player: int, t: float) -> String:
	if _i >= lines.size():
		return "end"
	tick(t)
	if talk_owner >= 0 and player != talk_owner:
		return "other"
	if t - _since < 400.0:
		return "wait"
	if not written(t):
		_whole = true
		return "whole"
	_i += 1
	_since = t
	_whole = false
	return "next" if _i < lines.size() else "end"
```

**Pitfalls.** Words that matter come while the feet rest (at a stop, on a boat that drifts), because eyes on the path do not read; while walking, keep to a short call that may be missed. Text that goes on by itself leaves slow readers and children behind; if you add it, wait several times the writing time and let it be turned off. Do not put a choice under the same step that reads on (`choose-with-feet`). Important facts also go in the goal line (`current-goal`), since nobody can scroll back. Count characters, not bytes, or emoji and rare characters break in half.

**Test.** A step during writing completes the line, the next one turns it, an early step and another player's step do neither.

```js
// test/read-with-feet.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createReader } from '../src/read-with-feet.js'

test('whole line first, then on', () => {
  const r = createReader(['x'.repeat(110), 'bye'], { owner: 0 })
  r.tick(0)
  assert.equal(r.step(0, 100), 'wait')
  assert.equal(r.step(1, 600), 'other')
  assert.equal(r.state(1000).text.length, 55)
  assert.equal(r.step(0, 1000), 'whole')
  assert.equal(r.state(1001).ready, true)
  assert.equal(r.step(0, 1200), 'next')
  assert.equal(r.step(0, 1300), 'wait')
  assert.equal(r.step(0, 2000), 'end')
  assert.equal(r.state(2100).done, true)
})

test('a talk that starts a minute into the clock still ignores an early step', () => {
  const r = createReader(['x'.repeat(110), 'bye'])
  r.tick(60000)
  assert.equal(r.step(0, 60050), 'wait')
  assert.equal(r.step(0, 60600), 'whole')
})

test('a character is never cut in half', () => {
  const r = createReader(['😀😀'], { cps: 1 })
  r.tick(0)
  assert.equal(r.state(1500).text, '😀')
})
```
