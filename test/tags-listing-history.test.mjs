import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { exportGame } from '../src/core/export.js'
import { HISTORY_CAP, readHistory, recordExport } from '../src/core/history.js'
import { buildPackage, collectPackage, readProjectConfig } from '../src/core/package.js'
import { exportState } from '../src/core/history.js'
import { projectStatus } from '../src/core/project-check.js'
import { generateKey } from '../src/core/keys.js'
import { readPackage } from '../src/core/zip-read.js'
import { chrome, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-${name}-`))
const HEX = (c) => c.repeat(64)

function project({ dist = 'dist', config = {} } = {}) {
  const dir = temp('proj')
  const out = join(dir, dist)
  mkdirSync(out, { recursive: true })
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'tl-game', title: 'Tags Game', version: '0.1.0', entry: 'index.html', dist, tags: ['arcade'], ...config }))
  writeFileSync(join(out, 'index.html'), '<!doctype html><title>t</title><script src="main.js"></script>')
  writeFileSync(join(out, 'main.js'), 'MotionPad.ready()')
  return dir
}

test('tags reach the manifest; export refuses no tags, no Genre tag, a version 2 id and an unknown one; the reader needs none', async () => {
  const withTags = await collectPackage(await readProjectConfig(project({ config: { tags: ['arcade', 'coop', 'jump'] } })))
  assert.deepEqual(withTags.manifest.tags, ['arcade', 'coop', 'jump'])
  const privateKey = generateKey()
  assert.equal(readPackage(buildPackage(withTags.manifest, withTags.data, privateKey)).ok, true)
  const { tags, ...untagged } = withTags.manifest
  assert.equal(readPackage(buildPackage(untagged, withTags.data, privateKey)).ok, true, 'a package without tags is still read')
  const refused = async (config, pattern) => assert.rejects(collectPackage(await readProjectConfig(project({ config }))), pattern)
  await refused({ tags: undefined }, /cannot export: game\.json has no "tags"; a game needs at least one tag from "Genre"/)
  await refused({ tags: ['coop', 'jump'] }, /cannot export: no tag from "Genre"/)
  await refused({ tags: ['vehicle', 'coop'] }, /cannot export: tag "vehicle" is from tag list version 2 .*mpstudio upgrade --apply/)
  await refused({ tags: ['arcade', 'nope'] }, /not in the tag list/)
})

test('the three commands print JSON and a project without tags still lists them', () => {
  const dir = project({ config: { tags: ['arcade', 'coop'] } })
  const env = { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') }
  const tags = JSON.parse(run(['tags', dir, '--json'], env).stdout)
  assert.deepEqual([tags.command, tags.listVersion, tags.groups.length, tags.project.tags], ['tags', 3, 6, ['arcade', 'coop']])
  assert.equal(tags.groups[1].tags.find(t => t.id === 'coop').selected, true)
  const listing = JSON.parse(run(['listing', dir, '--json'], env).stdout)
  assert.equal(listing.created, true)
  assert.ok(existsSync(join(dir, 'listing.json')))
  const history = JSON.parse(run(['history', dir, '--json'], env).stdout)
  assert.deepEqual([history.exports, history.changedSinceExport], [[], 'unknown'])
  assert.match(run(['status', dir], env).stdout, /tags: arcade, coop[\s\S]*last export: none recorded/)
})

test('LISTING.md, reports and history are not in the final package, whatever the output folder is', async () => {
  const dir = project({ dist: '.' })
  writeFileSync(join(dir, 'LISTING.md'), '# private draft\n')
  mkdirSync(join(dir, '.mpstudio', 'check'), { recursive: true })
  writeFileSync(join(dir, '.mpstudio', 'check', 'report.json'), '{}')
  writeFileSync(join(dir, '.mpstudio', 'x.history.json'), '{}')
  const config = await readProjectConfig(dir)
  const { manifest, data } = await collectPackage(config)
  const privateKey = generateKey()
  const read = readPackage(buildPackage(manifest, data, privateKey))
  assert.equal(read.ok, true)
  const names = [...read.files.keys()]
  assert.ok(names.includes('index.html'))
  for (const n of names) assert.ok(!/LISTING|report\.json|history|\.mpstudio/i.test(n), n)
})

test('the history keeps the last 50 per game, mode 0600, with no paths in it', async () => {
  const folder = join(temp('state'), 's')
  for (let i = 0; i < HISTORY_CAP + 5; i++) await recordExport('tl-game', { version: `1.${i}`, sha256: HEX('a'), contentDigest: HEX('b'), fingerprint: 'fp' }, { folder })
  const list = await readHistory('tl-game', { folder })
  assert.equal(list.length, HISTORY_CAP)
  assert.equal(list.at(-1).version, `1.${HISTORY_CAP + 4}`)
  assert.match(list[0].date, /^\d{4}-\d{2}-\d{2}$/)
  const file = join(folder, 'tl-game.history.json')
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.deepEqual(readdirSync(folder), ['tl-game.history.json'])
  assert.doesNotMatch(readFileSync(file, 'utf8'), /\/(Users|home|tmp|var)\/|@/)
  assert.deepEqual(await readHistory('other', { folder }), [])
  assert.deepEqual(await readHistory('../x', { folder }), [])
})

test('export records the history; status and the version warning follow it', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  const stateFolder = join(temp('state'), 's')
  await createAuthorKey(keys)
  const dir = project({ dist: 'dist', config: { tags: ['arcade', 'coop'] } })
  const out = join(temp('out'), 'g.mpsg')
  const go = (lines) => exportGame({ projectDir: dir, keyFolder: keys, stateFolder, out, overwrite: existsSync(out), confirmNoBackup: async () => true, confirm: async (l) => { lines?.push(...l); return true } })
  const first = await go()
  assert.equal(first.ok, true, JSON.stringify(first))
  const [entry, ...rest] = await readHistory('tl-game', { folder: stateFolder })
  assert.equal(rest.length, 0)
  assert.deepEqual([entry.version, entry.sha256, entry.contentDigest, entry.fingerprint], ['0.1.0', first.sha256, first.contentDigest, first.fingerprint])
  const config = await readProjectConfig(dir)
  assert.deepEqual((await exportState(config, { folder: stateFolder })).changedSinceExport, 'no')
  const s = await projectStatus(dir, { keyFolder: keys })
  assert.equal(s.lastExport, null, 'the default state folder is beside the key folder, not the test folder')

  writeFileSync(join(dir, 'dist', 'main.js'), 'MotionPad.ready(); /* changed */')
  const state = await exportState(await readProjectConfig(dir), { folder: stateFolder })
  assert.deepEqual([state.changedSinceExport, state.versionBumped], ['yes', false])
  const shown = []
  const second = await go(shown)
  assert.equal(second.ok, true)
  assert.match(shown.join('\n'), /warning: version 0\.1\.0 was already exported on \d{4}-\d{2}-\d{2} with different content/)
  assert.equal((await readHistory('tl-game', { folder: stateFolder })).length, 2)
})

test('an export packs listing.json, check reads it from the package, and an edit of it changes the content digest', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  const stateFolder = join(temp('state'), 's')
  await createAuthorKey(keys)
  const dir = project({ config: { tags: ['arcade', 'coop'], languages: ['zh-Hant', 'en'] } })
  const out = join(temp('out'), 'g.mpsg')
  const go = (lines) => exportGame({ projectDir: dir, keyFolder: keys, stateFolder, out, overwrite: existsSync(out), confirmNoBackup: async () => true, confirm: async (l) => { lines?.push(...l); return true } })
  assert.equal((await go()).ok, true)
  assert.equal(readPackage(readFileSync(out)).manifest.listing, undefined)
  const listing = { format: 'motionpad-listing', formatVersion: 1, texts: { 'zh-Hant': { title: '標籤遊戲' }, en: { title: 'Tags Game' } }, rating: 'all' }
  writeFileSync(join(dir, 'listing.json'), JSON.stringify(listing))
  assert.equal((await exportState(await readProjectConfig(dir), { folder: stateFolder })).changedSinceExport, 'yes')
  const shown = []
  assert.equal((await go(shown)).ok, true)
  assert.match(shown.join('\n'), /listing: listing\.json \(signed with the game\)/)
  const read = readPackage(readFileSync(out))
  assert.equal(read.manifest.listing, 'listing.json')
  assert.deepEqual(JSON.parse(read.files.get('listing.json').toString('utf8')), listing)
  const checked = JSON.parse(run(['check', out, '--json']).stdout)
  assert.deepEqual(checked.findings.filter(f => /LISTING/.test(f.code)), [])
  writeFileSync(join(dir, 'listing.json'), JSON.stringify({ ...listing, rating: '18+' }))
  const refused = await go()
  assert.equal(refused.ok, false)
  assert.ok(refused.errors.some(e => /"rating" must be one of/.test(e)), JSON.stringify(refused))
})

test('the final package of an export with a custom output folder has no draft or state', { skip }, async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const dir = project({ dist: '.' })
  writeFileSync(join(dir, 'LISTING.md'), '# private draft\n')
  const out = join(dir, 'release', 'g.mpsg')
  mkdirSync(join(dir, 'release'))
  const r = await exportGame({ projectDir: dir, keyFolder: keys, out, confirmNoBackup: async () => true, confirm: async () => true })
  assert.equal(r.ok, true, JSON.stringify(r))
  const read = readPackage(readFileSync(out))
  assert.equal(read.ok, true)
  for (const n of read.files.keys()) assert.ok(!/LISTING|report|history|\.mpstudio/i.test(n), n)
})

test('check reports tag problems, and a project without a Genre tag fails', { skip }, () => {
  const codes = (config) => {
    const r = run(['check', project({ config }), '--json'])
    const out = JSON.parse(r.stdout)
    return [r.status, out.findings.map(f => f.code).filter(c => /TAG/.test(c))]
  }
  assert.deepEqual(codes({ tags: ['arcade', 'nope'] }), [1, ['E_TAG_UNKNOWN']])
  assert.deepEqual(codes({ tags: ['complement', 'coop'] }), [1, ['E_TAG_RETIRED']])
  assert.deepEqual(codes({ tags: undefined }), [1, ['E_TAG_NO_KIND']])
  assert.deepEqual(codes({ tags: ['coop'] }), [1, ['E_TAG_NO_KIND']])
  assert.deepEqual(codes({ tags: ['arcade', 'coop'] }), [0, []])
})

test.after(() => stopEsbuild())
