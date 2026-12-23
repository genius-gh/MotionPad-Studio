import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { generateKey, signManifest } from '../src/core/keys.js'
import { displayWidth, graphemeCount, LISTING_FORMAT, LISTING_LIMITS, LISTING_MAX_BYTES, LISTING_RATINGS, listingFindings, listingTemplate } from '../src/core/listing-rules.js'
import { listingReport } from '../src/core/listing.js'
import { buildPackage, collectPackage, listFiles, readProjectConfig } from '../src/core/package.js'
import { readPackage } from '../src/core/zip-read.js'
import { run } from './helpers.mjs'
import { rawZip } from './rawzip.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-listing-${name}-`))
const VECTORS = JSON.parse(readFileSync(new URL('./vectors/listing-v1.json', import.meta.url), 'utf8'))
const GOOD = { format: LISTING_FORMAT, formatVersion: 1, texts: { 'zh-Hant': { title: '燈火小徑' }, en: { title: 'Lantern Trail', summary: 'Two heroes.' } }, rating: '7+' }

function project({ dist = 'dist', config = {}, listing } = {}) {
  const dir = temp('proj')
  const out = join(dir, dist)
  mkdirSync(out, { recursive: true })
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'li-game', title: 'Listing Game', version: '0.1.0', entry: 'index.html', dist, tags: ['arcade'], ...config }))
  writeFileSync(join(out, 'index.html'), '<!doctype html><title>t</title><script src="main.js"></script>')
  writeFileSync(join(out, 'main.js'), 'MotionPad.ready()')
  if (listing !== undefined) writeFileSync(join(dir, 'listing.json'), typeof listing === 'string' ? listing : JSON.stringify(listing))
  return dir
}

test('every case of test/vectors/listing-v1.json gives the expected finding', () => {
  assert.equal(VECTORS.listingFormatVersion, 1)
  assert.ok(VECTORS.cases.length >= 60)
  for (const c of VECTORS.cases) {
    const bytes = c.absent ? undefined : Buffer.from(c.text ?? JSON.stringify(c.listing), 'utf8')
    const found = listingFindings(bytes, { languages: c.languages })
    assert.equal(!found.some(f => f.severity === 'error'), c.ok, c.name)
    assert.deepEqual(found.map(f => f.code), c.code ? [c.code] : [], c.name)
  }
})

test('the limits, ratings and measures are the ones a publishing service applies', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(LISTING_LIMITS).map(([k, v]) => [k, [v.max, v.mode]])), { title: [40, 'width'], summary: [80, 'width'], description: [2000, 'chars'], updateNotes: [500, 'chars'] })
  assert.deepEqual(LISTING_RATINGS, ['all', '7+', '12+'])
  assert.equal(LISTING_MAX_BYTES, 65536)
  assert.deepEqual(['燈火', 'ab', 'é', '\u{1F600}', '\u{1FAE0}', '❤️', '\u{1F468}‍\u{1F469}'].map(displayWidth), [4, 2, 1, 2, 1, 1, 5])
  assert.deepEqual(['\u{1F468}‍\u{1F469}‍\u{1F467}', 'é', 'ab'].map(graphemeCount), [1, 1, 2])
  const big = Buffer.from(JSON.stringify({ ...GOOD, texts: { ...GOOD.texts, en: { title: 'T', description: 'x'.repeat(LISTING_MAX_BYTES) } } }))
  assert.deepEqual(listingFindings(big).map(f => f.code), ['E_LISTING_FILE'])
})

test('the reader takes manifest "listing" only as "listing.json" naming a packed file, and does not read the texts', () => {
  const sha = (b) => createHash('sha256').update(b).digest('hex')
  const key = generateKey()
  const page = Buffer.from('<!doctype html><title>t</title>')
  const pack = (listing, file) => {
    const files = [{ path: 'index.html', data: page }, ...(file ? [{ path: 'listing.json', data: file }] : [])]
    const manifest = Buffer.from(JSON.stringify({ format: 'motionpad-studio-game', formatVersion: 1, apiVersion: 1, id: 'lst', title: 'L', version: '1.0.0', entry: 'index.html', ...(listing !== undefined ? { listing } : {}), assets: { groups: {} }, files: files.map(f => ({ path: f.path, size: f.data.length, sha256: sha(f.data) })) }))
    return readPackage(rawZip([{ name: 'manifest.json', data: manifest }, { name: 'manifest.sig', data: Buffer.from(signManifest(manifest, key), 'ascii') }, ...files.map(f => ({ name: f.path, data: f.data, method: 8 }))]))
  }
  const good = Buffer.from(JSON.stringify(GOOD))
  assert.equal(pack(undefined, undefined).ok, true, 'the field is optional')
  assert.equal(pack(undefined, good).ok, true, 'a listing.json without the field is an ordinary file')
  assert.equal(pack('listing.json', good).ok, true)
  assert.equal(pack('listing.json', Buffer.from('not json at all')).ok, true, 'the content is for check and the publishing service')
  for (const [value, file] of [['listing.json', undefined], ['other.json', good], ['Listing.json', good], [true, good], [null, good], [['listing.json'], good]]) {
    const r = pack(value, file)
    assert.deepEqual([r.ok, r.code, r.detail], [false, 'manifest_field', 'listing'], JSON.stringify(value))
  }
})

test('export packs listing.json from the project folder, signed, and sets the manifest field', async () => {
  const dir = project({ listing: GOOD, config: { languages: ['zh-Hant', 'en'] } })
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  assert.equal(manifest.listing, 'listing.json')
  assert.deepEqual(manifest.files.map(f => f.path), ['index.html', 'listing.json', 'main.js'])
  const r = readPackage(buildPackage(manifest, data, generateKey()))
  assert.equal(r.ok, true, r.detail)
  assert.deepEqual(JSON.parse(r.files.get('listing.json').toString('utf8')), GOOD)
  const none = await collectPackage(await readProjectConfig(project()))
  assert.equal('listing' in none.manifest, false)
  assert.ok(!none.manifest.files.some(f => f.path === 'listing.json'))
})

test('export stops on a listing error, and on a listing.json in an output folder that is not the project folder', async () => {
  for (const bad of [{ ...GOOD, rating: '18+' }, { ...GOOD, tags: ['coop'] }, '{"format":', { ...GOOD, texts: { 'zh-Hant': { title: '燈'.repeat(21) } } }]) {
    await assert.rejects(collectPackage(await readProjectConfig(project({ listing: bad }))), /cannot export: listing\.json/, JSON.stringify(bad))
  }
  const dir = project()
  writeFileSync(join(dir, 'dist', 'listing.json'), JSON.stringify(GOOD))
  await assert.rejects(collectPackage(await readProjectConfig(dir)), /listing\.json is at the top of the output folder/)
  assert.deepEqual((await listFiles(join(dir, 'dist'), { projectDir: dir })).findings.map(f => f.code), ['E_LISTING_IN_OUTPUT'])
  assert.deepEqual((await listFiles(join(dir, 'dist'))).files, ['index.html', 'main.js'])
  mkdirSync(join(dir, 'dist', 'data'))
  writeFileSync(join(dir, 'dist', 'data', 'listing.json'), '{}')
  assert.ok((await listFiles(join(dir, 'dist'))).files.includes('data/listing.json'), 'only the top of the output is reserved')
})

test('with the project folder as the output folder, listing.json is packed once', async () => {
  const dir = project({ dist: '.', listing: GOOD })
  const { manifest } = await collectPackage(await readProjectConfig(dir))
  assert.deepEqual(manifest.files.map(f => f.path).filter(p => p === 'listing.json'), ['listing.json'])
  assert.equal(manifest.listing, 'listing.json')
})

test('a listing.json that is a link is refused', { skip: process.platform === 'win32' ? 'symbolic links need rights on Windows' : false }, async () => {
  const dir = project()
  const elsewhere = join(temp('other'), 'listing.json')
  writeFileSync(elsewhere, JSON.stringify(GOOD))
  symlinkSync(elsewhere, join(dir, 'listing.json'))
  await assert.rejects(collectPackage(await readProjectConfig(dir)), /not a regular file/)
  await assert.rejects(listingReport(dir), /not a regular file/)
})

test('mpstudio listing makes a valid listing.json once from game.json, never overwrites it, and reports problems', async () => {
  const dir = project({ config: { title: '燈火小徑', languages: ['zh-Hant', 'en'] } })
  writeFileSync(join(dir, 'LISTING.md'), '# my old draft\n')
  const env = { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state'), MPSTUDIO_NO_OPEN: '1' }
  const first = run(['listing', dir, '--json'], env)
  assert.equal(first.status, 0, first.stderr)
  const r = JSON.parse(first.stdout)
  assert.deepEqual([r.command, r.created, r.exists, r.legacyDraft, r.findings.map(f => f.code)], ['listing', true, true, true, ['W_LISTING_NO_EN', 'W_LISTING_NOT_WRITTEN']])
  const written = JSON.parse(readFileSync(join(dir, 'listing.json'), 'utf8'))
  assert.deepEqual(written, listingTemplate({ title: '燈火小徑', languages: ['zh-Hant', 'en'] }))
  assert.deepEqual(Object.entries(written.texts).map(([tag, t]) => [tag, t.title]), [['zh-Hant', '燈火小徑'], ['zh-Hans', ''], ['en', ''], ['ja', '']])
  assert.equal(readFileSync(join(dir, 'LISTING.md'), 'utf8'), '# my old draft\n', 'the old draft is left alone')
  const mine = JSON.stringify({ ...written, rating: '16+' })
  writeFileSync(join(dir, 'listing.json'), mine)
  const second = run(['listing', dir], env)
  assert.equal(second.status, 1)
  assert.match(second.stdout, /already exists; it was not changed/)
  assert.match(second.stdout, /E_LISTING_RATING/)
  assert.match(second.stdout, /LISTING\.md is the older draft/)
  assert.equal(readFileSync(join(dir, 'listing.json'), 'utf8'), mine)
})

test('the listing template uses English when game.json declares no valid languages', async () => {
  const dir = project()
  const r = await listingReport(dir)
  assert.equal(r.created, true)
  assert.equal(JSON.parse(readFileSync(join(dir, 'listing.json'), 'utf8')).texts.en.title, 'Listing Game')
  assert.deepEqual(r.findings.map(f => f.code), ['W_LISTING_NO_ZH_HANT', 'W_LISTING_NOT_WRITTEN'])
  const readOnly = await listingReport(project(), { create: false })
  assert.deepEqual([readOnly.exists, readOnly.created, readOnly.findings.map(f => f.code)], [false, false, ['W_LISTING_MISSING']])
  assert.equal(existsSync(join(dir, 'LISTING.md')), false, 'the old draft is no longer made')
})

test('the listing.json of an example has no finding, and lantern-trail has one', () => {
  const root = new URL('../examples/', import.meta.url)
  let seen = 0
  for (const name of readdirSync(root)) {
    const file = new URL(`${name}/listing.json`, root)
    if (!existsSync(file)) continue
    seen++
    const { languages } = JSON.parse(readFileSync(new URL(`${name}/game.json`, root), 'utf8'))
    assert.deepEqual(listingFindings(readFileSync(file), { languages }), [], name)
  }
  assert.ok(existsSync(new URL('lantern-trail/listing.json', root)))
  assert.ok(seen >= 1)
})
