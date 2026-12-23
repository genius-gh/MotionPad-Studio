# Collection and album

Category: whole-journey. Source terms: Collections, Meta loop, Photo mode, Player expression. Mat technique M23.

**What.** Things the player found, met or made are kept in a book they like to open: stamps, birds, recipes, photos, a room they arranged. It gives a reason to come back that is not a score.

**Add when** the world holds many small different things, or players return over days. **Not as** a list of chores bolted on to a game that is fun without it.

**Starting points (estimates).** Show each find large at the moment it happens, then put it in the book. Empty places show an outline, so people know something is there. Start with pages of six to nine pictures, readable from the mat. The same thing found again still gives something small (a count, a new pose). Let players make it theirs with picks from what the game offers (a colour, a hat, where the lamp stands), not typed names: feet cannot type, and names do not belong in a save. A photo is stored as what was in it and when, not as an image.

```js
// src/collection-album.js
// items: [{ id, page }]. saved: { id: count } from the record.
export function createAlbum(items, saved = {}) {
  const known = new Set(items.map(i => i.id))
  const count = new Map()
  for (const [id, n] of Object.entries(saved ?? {})) if (known.has(id) && Number.isInteger(n) && n > 0) count.set(id, n)
  return {
    // 'new' deserves the big moment, 'again' a small one.
    find(id) {
      if (!known.has(id)) return 'unknown'
      count.set(id, (count.get(id) ?? 0) + 1)
      return count.get(id) === 1 ? 'new' : 'again'
    },
    page(page) { return items.filter(i => i.page === page).map(i => ({ id: i.id, found: count.has(i.id), count: count.get(i.id) ?? 0 })) },
    progress: () => ({ found: count.size, of: items.length }),
    save: () => Object.fromEntries(count),
  }
}
```

```gdscript
# collection_album.gd
extends Node

var known: Array[String] = []
var count := {}

func find(id: String) -> String:
	if not known.has(id):
		return "unknown"
	count[id] = int(count.get(id, 0)) + 1
	return "new" if count[id] == 1 else "again"
```

**Pitfalls.** Random finds that take many tries turn walking into grinding: raise the chance after each miss, and never sell chances. Do not make the last item so rare that a child cannot finish. If items unlock play, the save matters more: write it at each find (`safe-saves`).

**Test.** The first find is new, the second is not, and a damaged or older save drops only what it does not know.

```js
// test/collection-album.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { createAlbum } from '../src/collection-album.js'

const birds = [{ id: 'heron', page: 1 }, { id: 'owl', page: 1 }, { id: 'kite', page: 2 }]

test('new, again, unknown', () => {
  const a = createAlbum(birds)
  assert.deepEqual([a.find('owl'), a.find('owl'), a.find('dragon')], ['new', 'again', 'unknown'])
  assert.deepEqual(a.page(1), [{ id: 'heron', found: false, count: 0 }, { id: 'owl', found: true, count: 2 }])
  assert.deepEqual(a.progress(), { found: 1, of: 3 })
})

test('reads a damaged save', () => {
  const a = createAlbum(birds, { owl: 2, dragon: 4, heron: 'x' })
  assert.deepEqual(a.save(), { owl: 2 })
  assert.deepEqual(createAlbum(birds, null).save(), {})
})
```
