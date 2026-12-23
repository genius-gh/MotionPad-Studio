// The grid that shows a whole session as one picture: its places and what it may cost to read.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { gridOf, OVERVIEW_PICTURES, OVERVIEW_SIZE, spread, writeOverview } from '../src/core/overview.js'
import { chrome } from './helpers.mjs'

const WIDE = { width: 1280, height: 720 }
const PHONE = { width: 915, height: 412 }
const TABLET = { width: 1024, height: 768 }
const tokens = ({ width, height }) => Math.ceil(width / 28) * Math.ceil(height / 28)

test('however many pictures and of whatever shape, the grid stays within the size a model reads whole', () => {
  assert.ok(tokens(OVERVIEW_SIZE) <= 1568 && OVERVIEW_SIZE.width <= 1568)
  for (const shape of [WIDE, PHONE, TABLET, { width: 412, height: 915 }]) {
    for (let n = 1; n <= OVERVIEW_PICTURES; n++) {
      const grid = gridOf(Array.from({ length: n }, () => shape))
      assert.ok(grid.width <= OVERVIEW_SIZE.width && grid.height <= OVERVIEW_SIZE.height, `${n} of ${shape.width}x${shape.height}: ${grid.width}x${grid.height}`)
      for (const p of grid.places) {
        assert.ok(p.x >= 0 && p.y >= 24 && p.x + p.width <= grid.width && p.y + p.height <= grid.height)
        assert.ok(Math.abs(p.width / p.height - shape.width / shape.height) < 0.05, 'the picture keeps its shape')
      }
      const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y - 24 || b.y + b.height <= a.y - 24
      grid.places.forEach((a, i) => grid.places.slice(i + 1).forEach(b => assert.ok(apart(a, b), 'no picture lies on another or on its label')))
    }
  }
})

test('the nine pictures of a playtest without a script stand in three rows, each over 400 pixels wide', () => {
  const { places } = gridOf([...Array(7).fill(WIDE), PHONE, TABLET])
  assert.equal(new Set(places.map(p => p.y)).size, 3)
  for (const p of places) assert.ok(p.width > 400, `${p.width}`)
})

test('a grid with a given number in a row keeps its rows, also when the last ones are left empty', () => {
  const empty = { width: 1, height: 0 }
  for (const rows of [2, 3, 4, 5, 6]) {
    const grid = gridOf(Array.from({ length: rows * 5 }, (_, i) => (i % 5 === 4 && i > 5 ? empty : WIDE)), OVERVIEW_SIZE, { columns: 5 })
    assert.ok(grid.width <= OVERVIEW_SIZE.width && grid.height <= OVERVIEW_SIZE.height)
    for (let r = 0; r < rows; r++) assert.equal(new Set(grid.places.slice(r * 5, r * 5 + 5).map(p => p.y)).size, 1)
    assert.ok(grid.places[0].width > 200, `${rows} rows: ${grid.places[0].width} pixels`)
  }
})

test('of more pictures than fit, an even spread is shown, the first and the last among them', () => {
  const list = Array.from({ length: 40 }, (_, i) => i)
  const some = spread(list, OVERVIEW_PICTURES)
  assert.equal(some.length, OVERVIEW_PICTURES)
  assert.deepEqual([some[0], some.at(-1)], [0, 39])
  assert.equal(new Set(some).size, some.length)
  assert.deepEqual(spread([1, 2], 16), [1, 2])
})

test('the browser draws it as one JPEG; nothing to show, or a picture that is none, writes no file and leaves no old one', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'mpstudio-overview-')), 'overview.jpg')
  const data = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const r = await writeOverview(Array.from({ length: 20 }, (_, i) => ({ label: `step ${i}`, data })), file)
  assert.deepEqual({ shown: r.shown, of: r.of }, { shown: OVERVIEW_PICTURES, of: 20 })
  assert.deepEqual([...readFileSync(file).subarray(0, 3)], [0xff, 0xd8, 0xff])
  assert.deepEqual(readFileSync(file), r.data)
  const rows = await writeOverview([...Array.from({ length: 18 }, (_, i) => ({ label: `step ${i}`, data })), null, null], file, { columns: 5 })
  assert.deepEqual({ shown: rows.shown, of: rows.of }, { shown: 18, of: 18 })
  assert.equal(await writeOverview([], file), null)
  assert.equal(existsSync(file), false)
  writeFileSync(file, 'old')
  assert.equal(await writeOverview([{ label: 'x', data: Buffer.from('not a picture') }], file), null)
  assert.equal(existsSync(file), false)
})
