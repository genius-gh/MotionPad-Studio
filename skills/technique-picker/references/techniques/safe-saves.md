# Safe saves

Category: whole-journey. Source term: Atomicity. Mat technique M17.

**What.** The player can leave at any moment and lose at most the part they were in. All progress is one record under one key, written whole, so a save is either the old one or the new one and never half of each.

**Add when** there is anything a player would be sorry to lose. **Not when** the game keeps only a best score: the habits in `mpstudio skill motionpad-game saving.md` are enough.

**Starting points.** Save at every stop (`chapters-and-stops`), when something is collected, and when the host pauses. Save what the player did (chapter, part, items, choices), not the picture of the moment (positions, timers); rebuild the scene from the start of the part. Settings go under their own key, so starting the story again does not reset the sound. Read the record as `saving.md` says: versioned, checked field by field, never blocking the first frame.

```js
// src/safe-saves.js
// write(record) does the storing (host storage or the browser, see saving.md) and may be async or fail.
// One write runs at a time; while it runs only the newest record waits. A failed write keeps the record
// for the next call and is never the player's problem.
export function createSaver(write) {
  let waiting = null
  let running = null
  async function run() {
    while (waiting !== null) {
      const text = waiting
      waiting = null
      try { await write(text) } catch { if (waiting === null) waiting = text; return }
    }
  }
  const kick = () => {
    if (!running) running = run().finally(() => { running = null })
    return running
  }
  return {
    // The text is made now, so later changes to the object cannot leak into this save.
    save(record) { waiting = JSON.stringify(record); kick() },
    // Before leaving: resolves true when everything is stored. Wait for it a second or so, not for ever.
    async settle() { if (waiting !== null || running) await kick(); return waiting === null },
  }
}
```

```gdscript
# safe_saves.gd
extends Node

# Written beside the old file first, then swapped in, so a cut-off write leaves the old save whole.
func write_whole(path: String, text: String) -> bool:
	var f := FileAccess.open(path + ".new", FileAccess.WRITE)
	if f == null:
		return false
	f.store_string(text)
	f.close()
	return DirAccess.rename_absolute(path + ".new", path) == OK

func read_whole(path: String) -> String:
	return FileAccess.get_file_as_string(path) if FileAccess.file_exists(path) else ""
```

The Godot kit's `Save` autoload already uses the host's storage first; the file is the fallback.

**Pitfalls.** Progress spread over several keys can end up half written: the item is gone from the world but not yet in the bag. The host may clear a save at any time, so a long game also needs a way back in without one (`welcome-back`). Never show an error for a failed save in the middle of play.

**Test.** Three quick saves while the first is still being written store the first and the last. A write that fails is stored by the next one.

```js
// test/safe-saves.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSaver } from '../src/safe-saves.js'

const later = () => new Promise(r => setTimeout(r, 5))

test('writes one at a time and keeps only the newest', async () => {
  const stored = []
  const s = createSaver(async (text) => { await later(); stored.push(JSON.parse(text).part) })
  const record = { part: 1 }
  s.save(record)
  record.part = 2; s.save(record)
  record.part = 3; s.save(record)
  assert.equal(await s.settle(), true)
  assert.deepEqual(stored, [1, 3])
})

test('a failed write is tried again', async () => {
  let broken = true
  const stored = []
  const s = createSaver(async (text) => { if (broken) throw new Error('full'); stored.push(text) })
  s.save({ part: 1 })
  await later()
  broken = false
  assert.equal(await s.settle(), true)
  assert.equal(stored.length, 1)
})
```
