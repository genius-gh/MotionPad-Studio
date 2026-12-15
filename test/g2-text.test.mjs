import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { sanitizeText } from '../src/core/findings.js'
import { listingReport } from '../src/core/listing.js'
import { plain, wrapped } from '../src/core/terminal.js'
import { cleanProject } from './helpers.mjs'

const FAMILY = '👨‍👩‍👧'

test('zero-width joiners and non-joiners that are part of text are kept; direction overrides, controls and escapes are not', () => {
  assert.equal(plain(`a ${FAMILY} b`), `a ${FAMILY} b`)
  assert.equal(plain('می‌خواهم'), 'می‌خواهم')
  assert.equal(plain(`x‮y⁦z\u001b[31m\n`), 'x y z [31m')
})

test('wrapped never splits a surrogate pair, and the pieces give the text back', () => {
  const text = `${'a'.repeat(95)}😀${'b'.repeat(95)}😀😀`
  const lines = wrapped(text, 96)
  for (const line of lines) assert.ok(line.isWellFormed(), JSON.stringify(line))
  assert.equal(lines.map(l => l.trim()).join(''), text)
  assert.ok(plain('😀'.repeat(10), 5).isWellFormed())
})

test('the edges of a file name are shown, so two different destinations never print the same', () => {
  assert.notEqual(wrapped(' a.mpsg').join(''), wrapped('a.mpsg').join(''))
  assert.notEqual(wrapped('/x/a.mpsg ').join(''), wrapped('/x/a.mpsg').join(''))
  assert.match(plain(' a.mpsg ', Infinity, { keepEdges: true }), /^␠a\.mpsg␠$/)
  assert.equal(plain('  text  '), 'text', 'ordinary text is still trimmed')
})

test('the listing.json template carries the title as written, control characters included, as JSON', async () => {
  const dir = cleanProject()
  const file = join(dir, 'game.json')
  const title = `Family ${FAMILY} soft\u00adhyphen\u200e\u0007`
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), title }))
  await listingReport(dir)
  const text = readFileSync(join(dir, 'listing.json'), 'utf8')
  assert.ok(!text.includes('\u0007'), 'a control character is escaped in the file')
  assert.equal(JSON.parse(text).texts.en.title, title, 'and the title reads back as written')
})

test('a known folder is masked only where a path segment ends', () => {
  const text = '/work/proj-a/src/x.js, /work/proj-abc/src/y.js and /work/proj-a'
  assert.equal(sanitizeText(text, ['/work/proj-a']), '<project>/src/x.js, /work/proj-abc/src/y.js and <project>')
})
