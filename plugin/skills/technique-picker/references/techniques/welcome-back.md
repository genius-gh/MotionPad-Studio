# Welcome back

Category: whole-journey. Mat technique M18.

**What.** A returning player is told in one sentence and one picture where they were and what they were doing, and one step takes them there. A player whose save is gone gets back in too.

**Add when** the game is played over several sittings. **Not when** each visit starts fresh anyway.

**Starting points.** The first choice on the title screen is "continue", already highlighted, with the chapter's picture and the current goal (`current-goal`). The first moments after coming back are easy: no hazard for about ten seconds, and the control prompts show again until they are used once (`contextual-prompt`). Always offer the chapter list; with no save it lists every chapter, so a cleared phone does not mean replaying the whole story.

```js
// src/welcome-back.js
// record: { chapter, goal, reached: [chapter ids] } or null. chapters: [{ id }], in order.
export function startOptions(record, chapters) {
  const known = record && chapters.some(c => c.id === record.chapter)
  if (!known) return { options: ['new', 'chapters'], chapters: chapters.map(c => c.id) }
  const reached = new Set([...(record.reached ?? []), record.chapter])
  return {
    options: ['continue', 'chapters', 'new'],
    recap: { chapter: record.chapter, goal: record.goal ?? null },
    chapters: chapters.filter(c => reached.has(c.id)).map(c => c.id),
  }
}

// Eases a player back in: hazards wait and prompts show until each verb was used once.
export function createWarmup(verbs, calmMs = 10000) {
  const left = new Set(verbs)
  let since = null
  return {
    tick(t) { if (since === null) since = t; return { calm: t - since < calmMs, prompts: [...left] } },
    used(verb) { left.delete(verb) },
  }
}
```

```gdscript
# welcome_back.gd
extends Node

func start_options(record: Dictionary, chapter_ids: Array) -> Dictionary:
	if not chapter_ids.has(record.get("chapter", "")):
		return { "options": ["new", "chapters"], "chapters": chapter_ids }
	var reached: Array = record.get("reached", [])
	return {
		"options": ["continue", "chapters", "new"],
		"goal": record.get("goal", ""),
		"chapters": chapter_ids.filter(func(id): return reached.has(id) or id == record["chapter"]),
	}
```

**Pitfalls.** "New game" next to "continue" with one step between them ends in tears: starting over asks once more, with a hold (`choose-with-feet`). Do not count the days a player was away or scold them for it.

**Test.** A record offers "continue" first with its goal; no record, or one naming an unknown chapter, offers every chapter.

```js
// test/welcome-back.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { startOptions, createWarmup } from '../src/welcome-back.js'

const chapters = [{ id: 'harbour' }, { id: 'hill' }, { id: 'tower' }]

test('continue comes first, with the goal', () => {
  const r = startOptions({ chapter: 'hill', goal: 'find the bell', reached: ['harbour'] }, chapters)
  assert.equal(r.options[0], 'continue')
  assert.equal(r.recap.goal, 'find the bell')
  assert.deepEqual(r.chapters, ['harbour', 'hill'])
})

test('a lost save still lets a player pick a chapter', () => {
  assert.deepEqual(startOptions(null, chapters).chapters, ['harbour', 'hill', 'tower'])
  assert.equal(startOptions({ chapter: 'gone' }, chapters).options[0], 'new')
})

test('prompts stay until used, hazards wait', () => {
  const w = createWarmup(['walk', 'pick'])
  assert.deepEqual(w.tick(1000), { calm: true, prompts: ['walk', 'pick'] })
  w.used('walk')
  assert.deepEqual(w.tick(12000), { calm: false, prompts: ['pick'] })
})
```
