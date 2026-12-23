# Chapters and stops

Category: whole-journey. Mat technique M16.

**What.** Cut a long game into chapters, and chapters into parts. Every part ends at a stop: the feet have nothing to do, something is finished, and leaving here costs nothing. The game may be as long as its maker wants; the stops are what make the length comfortable.

**Add when** the game goes on past one sitting: a story, a journey, a career, a garden. **Not when** a song or a match already is the whole unit.

**Starting points (estimates).** A part is one clear thing (a street, a letter, a day). Put a stop wherever the legs have worked for a while, not at a fixed clock time. A stop shows what was done, what comes next, and waits; the next part starts on a step, never on a timer that runs while nobody stands on the mat. Give a chapter its own place, colour or music, so a returning player knows where they are.

```js
// src/chapters-and-stops.js
// chapters: [{ id: 'harbour', parts: ['arrive', 'letters'] }, ...]. Ids, not numbers, go in the save:
// a chapter added later then does not move anyone.
export function createJourney(chapters) {
  let c = 0
  let p = 0
  let over = false
  const at = () => ({ chapter: chapters[c].id, part: chapters[c].parts[p], over })
  return {
    at,
    // Call when the current part is finished. Says which kind of stop this is.
    finishPart() {
      if (over) return 'end'
      if (p + 1 < chapters[c].parts.length) { p++; return 'part' }
      if (c + 1 < chapters.length) { c++; p = 0; return 'chapter' }
      over = true
      return 'end'
    },
    // Unknown ids (an old or damaged save) fall back to the nearest known place.
    goTo({ chapter, part, over: done } = {}) {
      const ci = chapters.findIndex(x => x.id === chapter)
      c = Math.max(0, ci)
      p = ci < 0 ? 0 : Math.max(0, chapters[c].parts.indexOf(part))
      over = ci >= 0 && done === true
      return at()
    },
  }
}
```

```gdscript
# chapters_and_stops.gd
extends Node

# [{ "id": "harbour", "parts": ["arrive", "letters"] }, ...]
var chapters: Array = []
var c := 0
var p := 0
var over := false

func at() -> Dictionary:
	return { "chapter": chapters[c]["id"], "part": chapters[c]["parts"][p], "over": over }

func finish_part() -> String:
	if over:
		return "end"
	if p + 1 < chapters[c]["parts"].size():
		p += 1
		return "part"
	if c + 1 < chapters.size():
		c += 1
		p = 0
		return "chapter"
	over = true
	return "end"
```

**Pitfalls.** A stop that turns the page by itself after a few seconds is not a rest. A chapter that can only be left at its end makes a tired player lose it: save at every part (`safe-saves`). Build one part to its stop first, then the rest of its chapter, and only then the second chapter; ten half chapters cannot be played.

**Test.** Finishing every part gives part, chapter and end stops in order, and a saved place survives a chapter being added in front of it.

```js
// test/chapters-and-stops.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createJourney } from '../src/chapters-and-stops.js'

const book = [{ id: 'harbour', parts: ['arrive', 'letters'] }, { id: 'hill', parts: ['climb'] }]

test('stops come in order', () => {
  const j = createJourney(book)
  assert.deepEqual([j.finishPart(), j.finishPart(), j.finishPart(), j.finishPart()], ['part', 'chapter', 'end', 'end'])
})

test('a saved place survives a new chapter, and an unknown one starts at the beginning', () => {
  const saved = { chapter: 'hill', part: 'climb' }
  const longer = createJourney([{ id: 'prologue', parts: ['wake'] }, ...book])
  assert.equal(longer.goTo(saved).chapter, 'hill')
  assert.equal(longer.goTo({ chapter: 'gone', part: 'x' }).chapter, 'prologue')
  assert.equal(longer.goTo().part, 'wake')
})
```
