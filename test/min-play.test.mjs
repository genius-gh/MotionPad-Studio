// minPlay, formatVersion 2 and pad-setup.json in the package reader, export, check and verify.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { generateKey, signManifest } from '../src/core/keys.js'
import { buildPackage, collectPackage, devManifest, listFiles, readProjectConfig, STUDIO_VERSION } from '../src/core/package.js'
import { packageVersions, PLAY_FEATURES } from '../src/core/pad-setup.js'
import { minPlayFindings, missingStepsFindings, padSetupFindings } from '../src/core/project-check.js'
import { readPackage } from '../src/core/zip-read.js'
import { chrome, run } from './helpers.mjs'
import { COMPAT_GAME, COMPAT_VARIANTS, makeCompatProject, makeVariantProject } from './make-compat-fixture.mjs'
import { makeFixtures } from './make-fixtures.mjs'
import { rawZip } from './rawzip.mjs'

const COMPAT = new URL('./fixtures/compat-0.1.2/', import.meta.url)
const sha = (b) => createHash('sha256').update(b).digest('hex')
const key = generateKey()

const DIAG2 = COMPAT_GAME.pad.layouts[1]
const setup = ({ turn = 45, id = 'diag2' } = {}) => ({ version: 1, layouts: { [id]: { steps: [
  { text: { en: { title: 'Make two crosses', body: 'Put the mats together as two crosses.' } }, pieces: [
    { at: [1, 1], tiles: { 1: [-1, 0], 3: [0, -1], 5: [0, 0], 7: [0, 1], 9: [1, 0] } },
    { at: [5, 1], tiles: { 2: [0, -1], 4: [-1, 0], 6: [1, 0], 8: [0, 1], b1: [0, 0] } },
  ] },
  { text: { en: { title: 'Step on', body: 'Turn both crosses and stand in the middle.' } }, pieces: [
    { at: [1, 1], turn, tiles: { 1: [-1, 0], 3: [0, -1], 5: [0, 0], 7: [0, 1], 9: [1, 0] } },
    { at: [5, 1], turn: 45, tiles: { 2: [0, -1], 4: [-1, 0], 6: [1, 0], 8: [0, 1], b1: [0, 0] } },
  ], feet: [[1, 1, 0], [5, 1, 1]] },
] } } })

// A signed package with these files and manifest fields; `stored` replaces a file's bytes after the manifest is made.
function pack(files, fields, { stored = {} } = {}) {
  const manifest = Buffer.from(JSON.stringify({
    format: 'motionpad-studio-game', formatVersion: 1, apiVersion: 1, id: 'minplay', title: 'Min Play', version: '1.0.0', entry: 'index.html',
    files: files.map(f => ({ path: f.path, size: f.data.length, sha256: sha(f.data) })), ...fields,
  }))
  return rawZip([
    { name: 'manifest.json', data: manifest },
    { name: 'manifest.sig', data: Buffer.from(signManifest(manifest, key), 'ascii') },
    ...files.map(f => ({ name: f.path, data: stored[f.path] ?? f.data, method: 0 })),
  ])
}
const page = { path: 'index.html', data: Buffer.from('<!doctype html><title>t</title>') }
const setupFile = (value) => ({ path: 'pad-setup.json', data: Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)) })
const pad = { layouts: [DIAG2] }
const code = (bytes) => { const r = readPackage(bytes); return r.ok ? 'ok' : r.code }

test('reader: formatVersion 1 and 2 are read, 3 is a version this reader does not know', () => {
  assert.equal(code(pack([page], {})), 'ok')
  assert.equal(code(pack([page], { formatVersion: 2, minPlay: '1.1.0' })), 'ok')
  assert.equal(code(pack([page], { formatVersion: 3, minPlay: '1.1.0' })), 'manifest_version')
})

test('reader: minPlay against formatVersion is judged before the file list, where Play judges it', () => {
  // formatVersion 2 without minPlay, and a file list naming manifest.json (zip_files_mismatch once the list is read).
  const listsManifest = (fields) => {
    const manifest = Buffer.from(JSON.stringify({ format: 'motionpad-studio-game', formatVersion: 1, apiVersion: 1, id: 'minplay', title: 'M', version: '1', entry: 'index.html', files: [{ path: 'manifest.json', size: 1, sha256: '0'.repeat(64) }], ...fields }))
    return rawZip([{ name: 'manifest.json', data: manifest }, { name: 'manifest.sig', data: Buffer.from(signManifest(manifest, key), 'ascii') }])
  }
  assert.equal(code(listsManifest({})), 'zip_files_mismatch')
  assert.equal(code(listsManifest({ formatVersion: 2 })), 'manifest_field')
  assert.equal(code(listsManifest({ minPlay: '1.1' })), 'manifest_field')
})

test('reader: the padSetup pointer is judged with the manifest fields, right after listing and before the files', () => {
  const needs = { formatVersion: 2, minPlay: '1.1.0', pad }
  const changed = { stored: { 'index.html': Buffer.from('<!doctype html><title>x</title>') } }
  assert.equal(code(pack([page], needs, changed)), 'zip_content')
  // A wrong pointer and a file changed after signing: the pointer is found first.
  const missing = readPackage(pack([page], { ...needs, padSetup: 'pad-setup.json' }, changed))
  assert.deepEqual([missing.code, missing.detail], ['manifest_field', 'padSetup: pad-setup.json is not in files'])
  const other = readPackage(pack([page, setupFile(setup())], { ...needs, padSetup: 'other.json' }, changed))
  assert.deepEqual([other.code, other.detail], ['manifest_field', 'padSetup must be "pad-setup.json"'])
  // A wrong listing pointer is found before it.
  assert.equal(readPackage(pack([page], { ...needs, listing: 'other.json', padSetup: 'other.json' })).detail, 'listing')
})

test('reader: a newer minPlay than any Play yet is read; asking the player to update is the app\'s part', () => {
  const r = readPackage(pack([page], { formatVersion: 2, minPlay: '1.9.0' }))
  assert.equal(r.ok, true, r.detail)
  assert.equal(r.manifest.minPlay, '1.9.0')
  assert.equal(r.padSetup, null)
})

test('reader: pad-setup.json is read when the manifest names it, judged after the file hashes, ignored otherwise', () => {
  const good = setupFile(setup())
  const fields = { formatVersion: 2, minPlay: '1.1.0', pad, padSetup: 'pad-setup.json' }
  const r = readPackage(pack([page, good], fields))
  assert.equal(r.ok, true, r.detail)
  assert.deepEqual(r.padSetup, setup())

  const bad = setupFile(setup({ turn: 91 }))
  const refused = readPackage(pack([page, bad], fields))
  assert.equal(refused.code, 'manifest_field')
  assert.match(refused.detail, /layout diag2 step 2 piece 1: turn must be a whole number from -90 to 90/)
  // A file that changed after signing is found before the bad pad-setup.json is.
  assert.equal(code(pack([page, bad], fields, { stored: { 'index.html': Buffer.from('<!doctype html><title>x</title>') } })), 'zip_content')
  // Without padSetup the file is only a file of the package.
  const unread = readPackage(pack([page, setupFile('not json')], { formatVersion: 2, minPlay: '1.1.0', pad }))
  assert.equal(unread.ok, true, unread.detail)
  assert.equal(unread.padSetup, null)
  // A layout of pad-setup.json must be one the manifest's pad declares.
  assert.match(readPackage(pack([page, good], { ...fields, pad: undefined })).detail, /layout diag2 is not a custom layout declared in game\.json/)
  assert.match(readPackage(pack([page, good], { ...fields, minPlay: undefined })).detail, /formatVersion 2 needs a minPlay/)
})

// The manifest Studio 0.1.2 wrote for COMPAT_GAME (test/make-compat-fixture.mjs run on its source).
const THEN = readFileSync(new URL('manifest.json', COMPAT), 'utf8')

test('compat: a package as Studio 0.1.2 exported it is accepted', async () => {
  // The zip writer and the signing code are those of 0.1.2, so its manifest and files signed here are its package.
  const dir = await makeCompatProject(mkdtempSync(join(tmpdir(), 'mpstudio-compat-')))
  const { data } = await collectPackage(await readProjectConfig(dir))
  const manifest = JSON.parse(THEN)
  assert.equal(`${JSON.stringify(manifest, null, 2)}\n`, THEN)
  const r = readPackage(buildPackage(manifest, data, key))
  assert.equal(r.ok, true, r.detail)
  assert.equal(r.manifest.formatVersion, 1)
  assert.equal(r.manifest.minPlay, undefined)
  assert.equal(r.manifest.studioVersion, 'mpstudio 0.1.2')
  assert.equal(r.padSetup, null)
})

test('compat: without pad-setup.json the manifest export writes is the one 0.1.2 wrote, but for studioVersion', async () => {
  const dir = await makeCompatProject(mkdtempSync(join(tmpdir(), 'mpstudio-compat-')))
  const { manifest } = await collectPackage(await readProjectConfig(dir))
  assert.match(THEN, /"studioVersion": "mpstudio 0\.1\.2"/)
  assert.equal(`${JSON.stringify(manifest, null, 2)}\n`, THEN.replace('"studioVersion": "mpstudio 0.1.2"', `"studioVersion": ${JSON.stringify(STUDIO_VERSION)}`))
})

// The manifests Studio 0.1.2 wrote for COMPAT_VARIANTS, by name.
const VARIANTS = JSON.parse(readFileSync(new URL('variants.json', COMPAT), 'utf8'))

test('compat: a game.json without padSetup exports what 0.1.2 exported, a file named pad-setup.json included or ignored as it was', async () => {
  assert.deepEqual(Object.keys(VARIANTS), COMPAT_VARIANTS.map(([name]) => name))
  for (const [name, options] of COMPAT_VARIANTS) {
    const dir = await makeVariantProject(mkdtempSync(join(tmpdir(), 'mpstudio-compat-')), options)
    const { manifest } = await collectPackage(await readProjectConfig(dir))
    assert.equal(JSON.stringify({ ...manifest, studioVersion: 'mpstudio 0.1.2' }), JSON.stringify(VARIANTS[name]), name)
  }
  assert.deepEqual(VARIANTS['dist/pad-setup.json'].files.map(f => f.path), ['index.html', 'game.js', 'pad-setup.json'])
})

test('export: the feature table decides minPlay and formatVersion', () => {
  assert.deepEqual(PLAY_FEATURES, { padSetup: '1.1.0' })
  assert.deepEqual(packageVersions([]), { formatVersion: 1 })
  assert.deepEqual(packageVersions(['padSetup']), { formatVersion: 2, minPlay: '1.1.0' })
  const table = { old: '1.0.0', a: '1.9.0', b: '1.10.0' }
  assert.deepEqual(packageVersions(['old'], table), { formatVersion: 1 })
  assert.deepEqual(packageVersions(['old', 'a', 'b'], table), { formatVersion: 2, minPlay: '1.10.0' })
  assert.throws(() => packageVersions(['toString']), /no Play version is known/)
})

// A project with the custom layout diag2; with setupValue, pad-setup.json next to game.json and, unless named is false, "padSetup" in game.json.
function project(setupValue, { game = {}, named = setupValue !== undefined } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-minplay-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><meta charset="utf-8"><script src="game.js"></script>')
  writeFileSync(join(dir, 'dist', 'game.js'), 'MotionPad.ready()\n')
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'minplay', title: 'Min Play', version: '1.0.0', entry: 'index.html', players: [1, 2], tags: ['rhythm'], pad: { layouts: [DIAG2], players: { min: 1, max: 2 } }, ...(named ? { padSetup: 'pad-setup.json' } : {}), ...game }))
  if (setupValue !== undefined) writeFileSync(join(dir, 'pad-setup.json'), typeof setupValue === 'string' ? setupValue : JSON.stringify(setupValue))
  return dir
}

test('export: a project that names no pad-setup.json stays formatVersion 1; with one it is formatVersion 2 with minPlay and the file', async () => {
  for (const dir of [project(), project(setup(), { named: false })]) {
    const without = await collectPackage(await readProjectConfig(dir))
    assert.equal(without.manifest.formatVersion, 1)
    for (const k of ['minPlay', 'padSetup']) assert.equal(Object.hasOwn(without.manifest, k), false, k)
    assert.deepEqual(without.manifest.files.map(f => f.path), ['index.html', 'game.js'])
    assert.equal(readPackage(buildPackage(without.manifest, without.data, key)).ok, true)
  }

  const dir = project(setup())
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  assert.equal(manifest.formatVersion, 2)
  assert.equal(manifest.minPlay, '1.1.0')
  assert.equal(manifest.padSetup, 'pad-setup.json')
  assert.deepEqual(manifest.files.map(f => f.path), ['index.html', 'game.js', 'pad-setup.json'])
  assert.deepEqual(data.get('pad-setup.json'), readFileSync(join(dir, 'pad-setup.json')))
  const back = readPackage(buildPackage(manifest, data, key))
  assert.equal(back.ok, true, back.detail)
  assert.deepEqual(back.padSetup, setup())
})

test('export: a pad-setup.json the reader would refuse stops the export with the step and piece', async () => {
  await assert.rejects(collectPackage(await readProjectConfig(project(setup({ turn: 91 })))), /cannot export: pad-setup\.json: layout diag2 step 2 piece 1: turn/)
  await assert.rejects(collectPackage(await readProjectConfig(project(setup({ id: 'other' })))), /layout other is not a custom layout declared in game\.json/)
})

test('game.json: "padSetup" takes only "pad-setup.json", and the file must then be in the project folder', async () => {
  for (const value of ['other.json', 'dist/pad-setup.json', true, null]) {
    await assert.rejects(readProjectConfig(project(setup(), { game: { padSetup: value } })), (error) => {
      assert.equal(error.message, `game.json: "padSetup" must be "pad-setup.json" (got ${JSON.stringify(value)})`)
      return true
    })
  }
  const missing = project(undefined, { named: true })
  await assert.rejects(collectPackage(await readProjectConfig(missing)), /cannot export: game\.json names pad-setup\.json \("padSetup"\), but the project folder has no pad-setup\.json next to game\.json/)
  // Only in the output folder is not in the project folder either.
  writeFileSync(join(missing, 'dist', 'pad-setup.json'), JSON.stringify(setup()))
  await assert.rejects(collectPackage(await readProjectConfig(missing)), /pad-setup\.json is at the top of the output folder/)
})

test('with "padSetup", a pad-setup.json at the top of the output folder is reported and never packed in place of the project\'s', async () => {
  const dir = project(setup())
  writeFileSync(join(dir, 'dist', 'pad-setup.json'), '{}')
  const listed = await listFiles(join(dir, 'dist'), { projectDir: dir, padSetup: true })
  assert.deepEqual(listed.files, ['game.js', 'index.html'])
  assert.deepEqual(listed.findings.map(f => f.code), ['E_PAD_SETUP_IN_OUTPUT'])
  await assert.rejects(collectPackage(await readProjectConfig(dir)), /pad-setup\.json is at the top of the output folder/)
  // Without it the file is one of the game's: listed, served by a preview, not reported.
  const plain = await listFiles(join(dir, 'dist'), { projectDir: dir })
  assert.deepEqual([plain.files, plain.findings], [['game.js', 'index.html', 'pad-setup.json'], []])
  const served = (config) => devManifest(config).then(b => JSON.parse(b).files.map(f => f.path))
  const config = await readProjectConfig(dir)
  assert.deepEqual(await served(config), ['game.js', 'index.html'])
  assert.deepEqual(await served({ ...config, padSetup: undefined }), ['game.js', 'index.html', 'pad-setup.json'])
  // With the project folder as the output folder, the file at the top is the project's own.
  const flat = project(setup(), { game: { dist: '.' } })
  writeFileSync(join(flat, 'index.html'), '<!doctype html><meta charset="utf-8"><script src="game.js"></script>')
  writeFileSync(join(flat, 'game.js'), 'MotionPad.ready()\n')
  const { manifest } = await collectPackage(await readProjectConfig(flat))
  assert.equal(manifest.files.filter(f => f.path === 'pad-setup.json').length, 1)
})

test('check: an invalid pad-setup.json is an error, a custom layout without steps and the newer Play are warnings', () => {
  const codes = (found) => found.map(f => f.code)
  const two = { layouts: [DIAG2, { ...DIAG2, id: 'diag3' }, 'cross2'] }
  // null: game.json names no pad-setup.json.
  const none = padSetupFindings(null, two)
  assert.deepEqual(codes(none), ['W_PAD_SETUP_MISSING', 'W_PAD_SETUP_MISSING'])
  assert.match(none[0].message, /custom layout diag2 has no steps in pad-setup\.json \(game\.json has no "padSetup"\)/)
  assert.equal(none[0].severity, 'warning')
  assert.deepEqual(padSetupFindings(null, { layouts: ['cross2', 'pairs4'] }), [])
  assert.deepEqual(padSetupFindings(null, undefined), [])
  const named = padSetupFindings({ present: false }, two)
  assert.deepEqual(codes(named), ['E_PAD_SETUP_FILE'])
  assert.equal(named[0].message, 'game.json names pad-setup.json ("padSetup"), but the project folder has no pad-setup.json next to game.json')

  const valid = padSetupFindings({ present: true, bytes: Buffer.from(JSON.stringify(setup())) }, two)
  assert.deepEqual(codes(valid), ['W_PAD_SETUP_MISSING', 'W_MIN_PLAY'])
  assert.match(valid[0].message, /custom layout diag3 has no steps in pad-setup\.json:/)
  assert.equal(valid[1].message, 'the package needs MotionPad Play 1.1.0 or newer because it carries pad-setup.json: older versions of the app do not show this game')
  assert.equal(valid[1].severity, 'warning')

  const invalid = padSetupFindings({ present: true, bytes: Buffer.from(JSON.stringify(setup({ turn: 91 }))) }, two)
  assert.deepEqual(codes(invalid), ['E_PAD_SETUP'])
  assert.match(invalid[0].message, /layout diag2 step 2 piece 1: turn/)
  assert.equal(invalid[0].file, 'pad-setup.json')
  assert.deepEqual(codes(padSetupFindings({ present: true, bytes: null }, two)), ['E_PAD_SETUP_FILE'])

  // A package: what it needs, and the layouts its pad-setup.json leaves out.
  assert.deepEqual(minPlayFindings(undefined), [])
  assert.deepEqual(minPlayFindings('1.0.0'), [])
  assert.equal(minPlayFindings('1.2.0')[0].message, 'the package needs MotionPad Play 1.2.0 or newer: older versions of the app do not show this game')
  assert.match(missingStepsFindings(two, setup())[0].message, /diag3/)
  assert.match(missingStepsFindings(two, null)[0].message, /\(the package has none\)/)
})

test('verify: a formatVersion 2 package says which Play it needs; a newer format says to update Studio', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-verify-'))
  const fixtures = makeFixtures()
  const v2 = join(dir, 'v2.mpsg')
  writeFileSync(v2, fixtures.more.find(m => m.name === 'valid-format2').bytes)
  const text = run(['verify', v2])
  assert.equal(text.status, 0)
  assert.match(text.stdout, /^OK fixture 1\.0\.0 fingerprint .*\nwarning: the package needs MotionPad Play 1\.1\.0 or newer because it carries pad-setup\.json: older versions of the app do not show this game\n$/)
  const json = JSON.parse(run(['verify', v2, '--json']).stdout)
  assert.equal(json.ok, true)
  assert.equal(json.package.minPlay, '1.1.0')
  assert.deepEqual(json.findings.map(f => f.code), ['W_MIN_PLAY'])

  const v3 = join(dir, 'v3.mpsg')
  writeFileSync(v3, fixtures.cases.find(c => c.code === 'manifest_version').bytes)
  const refused = run(['verify', v3])
  assert.equal(refused.status, 1)
  assert.match(refused.stdout, /^REJECTED manifest_version: formatVersion 3 not supported\nnext: The package needs a newer package reader than this Studio has .*Update MotionPad Studio/)
  const r3 = JSON.parse(run(['verify', v3, '--json']).stdout)
  assert.equal(r3.findings[0].code, 'E_PACKAGE_REJECTED')
  assert.match(r3.findings[0].next, /Update MotionPad Studio/)
  // Other refusals: export again, and no second verify for the reason it has just given.
  const order = join(dir, 'order.mpsg')
  writeFileSync(order, fixtures.cases.find(c => c.code === 'zip_order').bytes)
  const again = run(['verify', order])
  assert.equal(again.status, 1)
  assert.match(again.stdout, /^REJECTED zip_order: .*\nnext: Export the package again from its project \(`mpstudio export`\)\.\n$/)
  assert.equal(JSON.parse(run(['verify', order, '--json']).stdout).findings[0].next, 'Export the package again from its project (`mpstudio export`).')
})

test('check --json on a project with pad-setup.json passes with the reminder that it needs Play 1.1.0', { skip: chrome ? false : 'no system Chrome' }, () => {
  const dir = project(setup())
  const r = run(['check', dir, '--json'])
  const out = JSON.parse(r.stdout)
  assert.equal(r.status, 0, r.stdout)
  assert.equal(out.ok, true)
  const reminder = out.findings.find(f => f.code === 'W_MIN_PLAY')
  assert.equal(reminder.category, 'package')
  assert.match(reminder.message, /MotionPad Play 1\.1\.0 or newer/)
  assert.equal(out.findings.some(f => f.code === 'W_PAD_SETUP_MISSING'), false)
})
