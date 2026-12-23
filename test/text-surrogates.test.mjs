// A text with half a character in it (an unpaired surrogate, which only a \u escape can write) is
// refused by check and export: a player app draws the whole title as one replacement character.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { findingLines } from '../src/core/findings.js'
import { listingFindings } from '../src/core/listing-rules.js'
import { collectPackage, readProjectConfig } from '../src/core/package.js'
import { metadataFindings } from '../src/core/project-check.js'

const { cases } = JSON.parse(readFileSync(new URL('./vectors/manifest-text-v1.json', import.meta.url), 'utf8'))

function project(titleJson, listing) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-surrogate-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
  writeFileSync(join(dir, 'game.json'), `{"id":"s","title":${titleJson},"version":"1.0.0","entry":"index.html","tags":["arcade"]}`)
  if (listing !== undefined) writeFileSync(join(dir, 'listing.json'), listing)
  return dir
}

test('every case of test/vectors/manifest-text-v1.json: check refuses exactly the titles that are not text, and export with it', async () => {
  assert.ok(cases.filter(c => !c.ok).length >= 6)
  for (const c of cases) {
    const config = await readProjectConfig(project(c.titleJson))
    assert.deepEqual((await metadataFindings(config, ['index.html'])).map(f => f.code), c.ok ? [] : ['E_TITLE_TEXT'], c.name)
    if (c.ok) assert.equal((await collectPackage(config)).manifest.title, JSON.parse(c.titleJson), c.name)
    else await assert.rejects(collectPackage(config), /cannot export: game\.json: title has half a character/, c.name)
  }
})

test('the message says which half, where, and what to write instead; it is itself well-formed', async () => {
  const [f] = await metadataFindings(await readProjectConfig(project('"Stars \\ud83d"')), ['index.html'])
  assert.match(f.message, /half a character.*\\ud83d.*character 7/)
  assert.match(f.next, /both halves/)
  assert.ok(findingLines(f).join('\n').isWellFormed())
})

test('a title that is also too long is refused for the half character first', async () => {
  const config = await readProjectConfig(project(`"${'x'.repeat(250)}\\ud83d"`))
  assert.deepEqual((await metadataFindings(config, ['index.html'])).map(f => f.code), ['E_TITLE_TEXT'])
})

test('a listing text with half a character is an error that names the language and the field, in the project and in a package', async () => {
  const listing = (field, text) => `{"format":"motionpad-listing","formatVersion":1,"texts":{"zh-Hant":{"title":"燈火"},"en":{"title":"Lantern","${field}":"${text}"}}}`
  for (const field of ['summary', 'description', 'updateNotes']) {
    for (const project of [true, false]) {
      const found = listingFindings(Buffer.from(listing(field, 'Two \\ude00 heroes')), { project })
      assert.deepEqual(found.map(f => f.code), ['E_LISTING_TEXT'], field)
      assert.match(found[0].message, new RegExp(`texts\\.en\\.${field} has half a character.*\\\\ude00`))
    }
    assert.deepEqual(listingFindings(Buffer.from(listing(field, 'Two \\ud83d\\ude00 heroes'))), [])
  }
  await assert.rejects(collectPackage(await readProjectConfig(project('"S"', listing('summary', '\\ud800')))), /cannot export: .*half a character/)
})
