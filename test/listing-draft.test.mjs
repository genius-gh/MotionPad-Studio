// The draft `mpstudio listing` makes has a place for each language the catalogue shows. A place with
// no text is advice in the project and is left out of the package; no text is copied between languages.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { takeSnapshot } from '../src/dashboard/snapshot.js'
import { CATALOGUE_LANGUAGES, listingFindings, listingTemplate, packedListing } from '../src/core/listing-rules.js'
import { listingLines, listingReport } from '../src/core/listing.js'
import { collectPackage, readProjectConfig } from '../src/core/package.js'

const FOUR = ['zh-Hant', 'zh-Hans', 'en', 'ja']
const FORMAT = { format: 'motionpad-listing', formatVersion: 1 }
const bytes = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value), 'utf8')

function project(config = {}, listing) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-listing-draft-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'draft', title: 'Lantern Trail', version: '0.1.0', entry: 'index.html', tags: ['arcade'], languages: ['en'], ...config }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
  if (listing !== undefined) writeFileSync(join(dir, 'listing.json'), bytes(listing))
  return dir
}
const packed = async (dir) => {
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  return { manifest, listing: data.get('listing.json') }
}
const codes = (value, options) => listingFindings(bytes(value), options).map(f => f.code)

test('a new draft has a place for each of the four languages, and the title in the one the game is in', () => {
  assert.deepEqual([...CATALOGUE_LANGUAGES], FOUR)
  const { texts, note } = listingTemplate({ title: 'Lantern Trail', languages: ['en'] })
  assert.deepEqual(Object.keys(texts), FOUR)
  assert.equal(texts.en.title, 'Lantern Trail')
  for (const tag of ['zh-Hant', 'zh-Hans', 'ja']) assert.deepEqual(texts[tag], { title: '', summary: '', description: '' })
  assert.match(note, /zh-Hans \(Simplified Chinese\) is not a copy of zh-Hant \(Traditional Chinese\)/)
})

test('the title is written once, in the first declared language; every other place starts empty', () => {
  const titled = (languages) => Object.entries(listingTemplate({ title: 'T', languages }).texts).filter(([, t]) => t.title !== '').map(([tag]) => tag)
  assert.deepEqual(titled(undefined), ['en'])
  assert.deepEqual(titled(['zh-Hant', 'en']), ['zh-Hant'])
  assert.deepEqual(titled(['ja', 'en', 'zh-Hant', 'zh-Hans']), ['ja'])
  assert.deepEqual(titled(['en-US']), ['en'], 'the catalogue reads exactly these four keys')
  assert.deepEqual(titled(['zh-TW']), ['zh-Hant'])
  assert.deepEqual(titled(['zh-CN']), ['zh-Hans'])
  assert.deepEqual(titled(['ko', 'en']), ['ko'])
  assert.deepEqual(Object.keys(listingTemplate({ title: 'T', languages: ['ko', 'en-GB'] }).texts), [...FOUR, 'ko'])
  const many = Array.from({ length: 32 }, (_, i) => `x${String.fromCharCode(97 + Math.floor(i / 26))}${String.fromCharCode(97 + (i % 26))}`)
  const full = listingTemplate({ title: 'T', languages: many })
  assert.equal(Object.keys(full.texts).length, 32)
  assert.deepEqual(listingFindings(bytes(full), { project: true, languages: many }).filter(f => f.severity === 'error'), [])
})

test('a fresh draft is not an error, says once which languages have no text, and packs only the language that has one', async () => {
  const dir = project()
  const r = await listingReport(dir)
  assert.equal(r.created, true)
  assert.deepEqual(r.findings.map(f => f.code), ['W_LISTING_NO_ZH_HANT', 'W_LISTING_NOT_WRITTEN'])
  assert.match(r.findings[1].message, /"zh-Hans", "ja"/)
  assert.doesNotMatch(r.findings[1].message, /zh-Hant/, 'zh-Hant has its own line')
  const lines = listingLines(r).join('\n')
  assert.match(lines, /^ {2}ja: not written yet/m)
  assert.match(lines, /^ {2}en: title 13\/40, summary -, description -, updateNotes -$/m)
  assert.match(lines, /not a copy of zh-Hant/)
  const { manifest, listing } = await packed(dir)
  assert.equal(manifest.listing, 'listing.json')
  assert.deepEqual(JSON.parse(listing), { ...FORMAT, texts: { en: { title: 'Lantern Trail' } } })
  assert.deepEqual(codes(listing.toString(), {}), ['W_LISTING_NO_ZH_HANT'], 'what is packed passes the rules of a packed file')
})

test('a file with no empty place is packed byte for byte as it is written', async () => {
  const text = `{ "format":"motionpad-listing",\n\t"formatVersion": 1, "rating":"all",\n "texts": {"zh-Hant":{"title":" 燈火小徑 "},"en":{"title":"Lantern \\u0054rail","summary":"Two."}} }\n\n`
  const dir = project({ languages: ['zh-Hant', 'en'] }, text)
  const { manifest, listing } = await packed(dir)
  assert.equal(listing.toString('utf8'), text)
  assert.equal(manifest.files.find(f => f.path === 'listing.json').sha256, createHash('sha256').update(text).digest('hex'))
  assert.deepEqual(codes(text, { project: true, languages: ['zh-Hant', 'en'] }), [])
})

test('a partly written language: optional places are dropped, a missing title is an error that names it', async () => {
  const value = { ...FORMAT, note: 'mine', rating: '7+', texts: { 'zh-Hant': { title: '燈火', summary: ' ', description: '' }, en: { title: 'Lantern', summary: 'Two.' }, ja: {} } }
  const { listing } = await packed(project({}, value))
  assert.deepEqual(JSON.parse(listing), { ...FORMAT, rating: '7+', texts: { 'zh-Hant': { title: '燈火' }, en: { title: 'Lantern', summary: 'Two.' } } })

  const untitled = { ...FORMAT, texts: { 'zh-Hant': { title: '燈火' }, en: { title: 'Lantern' }, ja: { title: '', summary: 'ふたり。' } } }
  const found = listingFindings(bytes(untitled), { project: true })
  assert.deepEqual(found.map(f => [f.code, f.severity]), [['E_LISTING_TEXT', 'error']])
  assert.match(found[0].message, /texts\.ja has no "title"/)
  await assert.rejects(collectPackage(await readProjectConfig(project({}, untitled))), /cannot export: .*texts\.ja has no "title"/)
})

test('a draft with no text at all is an error, not a package with an empty listing', async () => {
  const value = { ...FORMAT, texts: Object.fromEntries(FOUR.map(tag => [tag, { title: '', summary: '' }])) }
  const found = listingFindings(bytes(value), { project: true })
  assert.deepEqual(found.map(f => f.code), ['E_LISTING_TEXT'])
  assert.match(found[0].message, /no language has a title/)
  await assert.rejects(collectPackage(await readProjectConfig(project({}, value))), /cannot export: .*no language has a title/)
})

test('empty places and the note are for the project file only: in a package they are refused as before', () => {
  const en = { title: 'Lantern' }
  const zh = { title: '燈火' }
  assert.deepEqual(codes({ ...FORMAT, texts: { 'zh-Hant': zh, en, ja: { title: '' } } }), ['E_LISTING_TEXT'])
  assert.deepEqual(codes({ ...FORMAT, note: 'x', texts: { 'zh-Hant': zh, en } }), ['E_LISTING_UNKNOWN_KEY'])
  assert.deepEqual(codes({ ...FORMAT, note: 7, texts: { 'zh-Hant': zh, en } }, { project: true }), ['E_LISTING_UNKNOWN_KEY'])
  assert.deepEqual(codes({ ...FORMAT, texts: { 'zh-Hant': zh, en: { ...en, summary: null } } }, { project: true }), ['E_LISTING_TEXT'], 'null is a mistake, not an empty place')
  for (const broken of ['{', '[]', '{"texts":[]}', '{"texts":{"en":"x"}}']) assert.equal(packedListing(bytes(broken)).toString(), broken)
})

test('texts in the four catalogue languages never count as undeclared, and never change the languages the game declares', async () => {
  const value = { ...FORMAT, texts: { 'zh-Hant': { title: '燈火小徑' }, 'zh-Hans': { title: '灯火小径' }, en: { title: 'Lantern Trail' }, ja: { title: 'ランタンの小道' } } }
  assert.deepEqual(codes(value, { languages: ['en'] }), [])
  assert.deepEqual(codes({ ...value, texts: { ...value.texts, ko: { title: '등불' } } }, { languages: ['en'] }), ['W_LISTING_LANG_NOT_DECLARED'])
  const { manifest } = await packed(project({}, value))
  assert.deepEqual(manifest.languages, ['en'])
})

test('the dashboard shows a draft as check does: no error, and only the languages that have a text', async () => {
  const dir = project()
  await listingReport(dir)
  const { project: shown } = await takeSnapshot({ projectDir: dir, keyFolder: mkdtempSync(join(tmpdir(), 'mpstudio-listing-key-')), doctor: { ok: true, items: [] } })
  assert.equal(shown.listing.errors, 0)
  assert.deepEqual(shown.listing.languages, ['en'])
  assert.ok(!shown.next.some(s => s.id === 'listing'))
})
