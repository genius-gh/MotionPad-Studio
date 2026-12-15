import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { staticChecks } from '../src/core/check.js'
import { generateKey } from '../src/core/keys.js'
import { buildPackage, collectPackage, readProjectConfig } from '../src/core/package.js'
import { LIMITS, resolveLimits } from '../src/core/spec.js'
import { readPackage } from '../src/core/zip-read.js'
import { rawZip } from './rawzip.mjs'
import { chrome, cleanProject, run } from './helpers.mjs'

const files = (entries) => new Map(Object.entries(entries).map(([path, text]) => [path, Buffer.from(text)]))
const scan = (entries, options) => staticChecks(files(entries), options)
const swErrors = (r) => r.errors.filter(e => /^service worker/.test(e))
const swWarnings = (r) => r.warnings.filter(w => /service worker/.test(w))

test('service worker scan: a registration in the entry page fails and says what to do', async () => {
  const r = await scan({ 'index.html': '<script>navigator.serviceWorker.register("sw.js")</script>', 'sw.js': 'self.addEventListener("fetch", () => {})' })
  assert.equal(swErrors(r).length, 1)
  assert.match(swErrors(r)[0], /^service worker registration in index\.html: .*remove the registration.*PWA/)
})

test('service worker scan: a registration in a bundled script fails, in call, optional-call and bracket spellings', async () => {
  for (const code of ['navigator.serviceWorker.register("/s.js")', 'navigator.serviceWorker?.register("s.js")', 'navigator["serviceWorker"].register("s.js")', 'navigator.serviceWorker\n  .register("s.js")']) {
    const r = await scan({ 'main.js': `var a = 1;${code};var b = 2` })
    assert.equal(swErrors(r).length, 1, code)
  }
})

const ENGINE_RUNTIME = `class Engine { config = { serviceWorker: '' };
installServiceWorker() {
  if (this.config.serviceWorker && 'serviceWorker' in navigator) {
    try { return navigator.serviceWorker.register(this.config.serviceWorker) } catch (e) { return Promise.reject(e) }
  }
} }`

test('service worker scan: the engine runtime with its worker setting empty is not reported; a non-empty setting fails', async () => {
  const quiet = await scan({ 'index.js': ENGINE_RUNTIME, 'boot.js': 'const CONFIG = {"executable":"index","serviceWorker":""}' })
  assert.deepEqual(quiet.errors, [])
  assert.deepEqual(quiet.warnings, [])
  const set = await scan({ 'index.js': ENGINE_RUNTIME, 'boot.js': 'const CONFIG = {"executable":"index","serviceWorker":"index.service.worker.js"}', 'index.service.worker.js': 'self.skipWaiting()' })
  assert.equal(swErrors(set).length, 1)
  assert.match(swErrors(set)[0], /^service worker configured in boot\.js \("serviceWorker": "index\.service\.worker\.js"\).*PWA/)
  // The engine's call is the only thing excused: a registration of anything else in the same file fails.
  const other = await scan({ 'index.js': `${ENGINE_RUNTIME}\nnavigator.serviceWorker.register('x.js')` })
  assert.equal(swErrors(other).length, 1)
})

test('service worker scan: aliased calls and a lone worker script are warnings; engine runtime, WeakRef, comments and names like swing.js are clean', async () => {
  const alias = await scan({ 'a.js': 'const w=navigator.serviceWorker;w.register("s.js")', 'swing.js': 'let a = 1' })
  assert.deepEqual(swErrors(alias), [])
  assert.equal(alias.warnings.length, 1)
  assert.match(alias.warnings[0], /^possible service worker registration in a\.js/)

  const lone = await scan({ 'sw.js': 'self.skipWaiting()' })
  assert.deepEqual(lone.errors, [])
  assert.match(lone.warnings[0], /^sw\.js: looks like a service worker script/)

  const engine = 'function f(){if("serviceWorker"in navigator){navigator.serviceWorker.getRegistration().then(function(r){r.waiting.postMessage("update")})}};TTY.register(1,2);const reg=new FinalizationRegistry(()=>{});reg.register(a,b,c)'
  const clean = await scan({ 'index.js': `${ENGINE_RUNTIME}\n${engine}`, 'x.js': '// navigator.serviceWorker.register("s.js")\nlet a = 1', 'index.html': '<p>hi</p>' })
  assert.deepEqual(clean.errors, [])
  assert.deepEqual(swWarnings(clean), [])
})

test('service worker scan: a file over the size cap is skipped with a warning', async () => {
  const big = Buffer.concat([Buffer.from('navigator.serviceWorker.register("s.js");'), Buffer.alloc(8 * 1024 * 1024 + 1, 32)])
  const r = await staticChecks(new Map([['big.js', big]]))
  assert.deepEqual(swErrors(r), [])
  assert.match(r.warnings.join('\n'), /big\.js: over 8388608 bytes, not scanned for service worker registration/)
})

// The six example packages are not part of a public clone; the folder comes from the environment.
const samples = process.env.MPSTUDIO_SAMPLE_PACKAGES
test('service worker scan: the sample packages pass unchanged', { skip: samples && existsSync(samples) ? false : 'MPSTUDIO_SAMPLE_PACKAGES is not set' }, async () => {
  const names = readdirSync(samples).filter(n => n.endsWith('.mpsg'))
  assert.ok(names.length > 0)
  for (const name of names) {
    const read = readPackage(readFileSync(join(samples, name)))
    assert.equal(read.ok, true, `${name}: ${read.detail}`)
    const r = await staticChecks(read.files)
    assert.deepEqual(r.errors, [], name)
    assert.deepEqual(swWarnings(r), [], name)
  }
})

// ---- limits supplied by the caller ----

test('limits: values may only tighten; a looser value, an unknown key and a bad value are rejected', () => {
  assert.equal(resolveLimits().limits, LIMITS)
  assert.deepEqual(resolveLimits({}).tightened, [])
  assert.deepEqual(resolveLimits({ entries: LIMITS.entries }).tightened, [])
  const r = resolveLimits({ packageBytes: 1000, entries: 10 })
  assert.equal(r.limits.packageBytes, 1000)
  assert.equal(r.limits.unpackedBytes, LIMITS.unpackedBytes)
  assert.equal(r.limits.fileBytes, LIMITS.fileBytes)
  assert.deepEqual(r.tightened.map(t => t.key), ['packageBytes', 'entries'])
  assert.throws(() => resolveLimits({ packageBytes: LIMITS.packageBytes + 1 }), /packageBytes .* above the built-in .*only be tightened/)
  assert.throws(() => resolveLimits({ unpackedBytes: LIMITS.unpackedBytes + 1 }), /unpackedBytes .* above the built-in .*only be tightened/)
  assert.throws(() => resolveLimits({ fileSize: 5 }), /unknown limit "fileSize"; known: packageBytes, unpackedBytes,/)
  assert.throws(() => resolveLimits({ totalBytes: 1000 }), /unknown limit "totalBytes"/)
  for (const bad of [0, -1, 1.5, '10', null]) assert.throws(() => resolveLimits({ entries: bad }), /entries must be a positive whole number/)
  assert.throws(() => resolveLimits([1]), /must be an object/)
})

async function packageBytes() {
  const dir = cleanProject()
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  return buildPackage(manifest, data, generateKey())
}

test('limits: a tighter limit rejects a package that passes by default, naming the limit and both numbers', async () => {
  const bytes = await packageBytes()
  assert.equal(readPackage(bytes).ok, true)
  assert.equal(readPackage(bytes, { limits: {} }).ok, true)
  const total = readPackage(bytes, { limits: { packageBytes: 1000 } })
  assert.equal(total.code, 'zip_limits')
  assert.match(total.detail, new RegExp(`package: ${bytes.length} bytes is over the packageBytes limit of 1000 \\(built-in ${LIMITS.packageBytes}\\)`))
  // The game script deflates, so the unpacked sum is larger than the file: a limit between the two
  // passes the file size and stops at the unpacked sum.
  const unpacked = readPackage(bytes, { limits: { unpackedBytes: bytes.length } })
  assert.equal(unpacked.code, 'zip_limits')
  assert.match(unpacked.detail, new RegExp(`unpacked size: \\d+ bytes is over the unpackedBytes limit of ${bytes.length} \\(built-in ${LIMITS.unpackedBytes}\\)`))
  const entries = readPackage(bytes, { limits: { entries: 3 } })
  assert.match(entries.detail, /entries: 5 is over the entries limit of 3 \(built-in 4096\)/)
  const file = readPackage(bytes, { limits: { fileBytes: 100 } })
  assert.match(file.detail, /is over the fileBytes limit of 100 \(built-in/)
  assert.throws(() => readPackage(bytes, { limits: { packageBytes: LIMITS.packageBytes * 2 } }), /only be tightened/)
  assert.equal(readPackage(bytes, { limits: { packageBytes: 10 * 1024 * 1024, unpackedBytes: 10 * 1024 * 1024 } }).ok, true)
})

// Sizes are declared in the central directory, which the reader checks before reading any entry
// data, so a few hundred bytes stand in for hundreds of MiB.
function declaredSizes(count, each) {
  return rawZip(Array.from({ length: count }, (_, i) => ({
    name: `part${i}.wasm`, data: Buffer.from('x'), method: 8,
    central: { uncompressedSize: each, compressedSize: Math.ceil(each / 100) },
  })))
}

test('limits: the unpacked sum is held to unpackedBytes (512 MiB), not the package size limit', () => {
  const MiB = 1024 * 1024
  assert.equal(LIMITS.packageBytes, 256 * MiB)
  assert.equal(LIMITS.unpackedBytes, 512 * MiB)
  const under = readPackage(declaredSizes(3, 100 * MiB))
  assert.equal(under.ok, false)
  assert.doesNotMatch(`${under.code} ${under.detail}`, /zip_limits|unpacked/)
  const over = readPackage(declaredSizes(6, 100 * MiB))
  assert.equal(over.code, 'zip_limits')
  assert.match(over.detail, /^unpacked size: \d+ bytes is over the unpackedBytes limit of 536870912$/)
})

test('limits: a folder check applies the same limits to its files, and says so in the report', async () => {
  const r = await scan({ 'a.png': 'x'.repeat(50), 'b.png': 'y'.repeat(50) }, { limits: { fileBytes: 40, unpackedBytes: 90, entries: 3 } })
  assert.match(r.errors.join('\n'), /a\.png: 50 bytes, over the 40 per-file limit \(fileBytes, built-in/)
  assert.match(r.errors.join('\n'), /total 100 bytes, over the 90 limit \(unpackedBytes, built-in/)
  assert.match(r.errors.join('\n'), /4 entries \(2 files plus manifest\.json and manifest\.sig\), over the 3 limit \(entries, built-in 4096\)/)
  const free = await scan({ 'a.png': 'x'.repeat(50) })
  assert.deepEqual(free.errors, [])
})

test('limits: CLI verify and check take --limits and --limit; the report says which limits applied', async () => {
  const dir = cleanProject()
  const bytes = await packageBytes()
  const file = join(dir, 'g.mpsg')
  writeFileSync(file, bytes)
  const ok = run(['verify', file])
  assert.equal(ok.status, 0, ok.stdout + ok.stderr)
  assert.doesNotMatch(ok.stdout, /limits:/)

  writeFileSync(join(dir, 'limits.json'), JSON.stringify({ packageBytes: 1000 }))
  const tight = run(['verify', file, '--limits', join(dir, 'limits.json')])
  assert.equal(tight.status, 1)
  assert.match(tight.stdout, /limits: packageBytes=1000 \(built-in \d+\)/)
  assert.match(tight.stdout, /REJECTED zip_limits: package: \d+ bytes is over the packageBytes limit of 1000/)

  // --limit wins over the file; entries=10 passes.
  const flag = run(['verify', file, '--limits', join(dir, 'limits.json'), '--limit', 'packageBytes=999999', '--limit', 'entries=10'])
  assert.equal(flag.status, 0, flag.stdout + flag.stderr)
  assert.match(flag.stdout, /limits: packageBytes=999999 \(built-in \d+\), entries=10 \(built-in 4096\)/)

  const checked = run(['check', file, '--limit', 'entries=3'])
  assert.equal(checked.status, 1)
  assert.match(checked.stdout, /REJECTED zip_limits: entries: 5 is over the entries limit of 3/)

  const loose = run(['verify', file, '--limit', `packageBytes=${LIMITS.packageBytes + 1}`])
  assert.equal(loose.status, 1)
  assert.match(loose.stderr, /above the built-in .*only be tightened/)
  const unknown = run(['check', file, '--limit', 'bogus=1'])
  assert.equal(unknown.status, 1)
  assert.match(unknown.stderr, /unknown limit "bogus"/)
  const old = run(['verify', file, '--limit', 'totalBytes=1000'])
  assert.equal(old.status, 1)
  assert.match(old.stderr, /unknown limit "totalBytes"/)
  const malformed = run(['verify', file, '--limit', 'entries'])
  assert.match(malformed.stderr, /--limit expects <name>=<whole number>/)
  writeFileSync(join(dir, 'bad.json'), '[]')
  assert.match(run(['verify', file, '--limits', join(dir, 'bad.json')]).stderr, /must be an object/)
})

test('limits: CLI check of a project folder reports the applied limits and fails on a tighter file limit', { skip: chrome ? false : 'no system Chrome' }, () => {
  const dir = cleanProject()
  const r = run(['check', dir, '--limit', 'fileBytes=100'])
  assert.equal(r.status, 1)
  assert.match(r.stdout, /^limits: fileBytes=100 \(built-in \d+\)/m)
  assert.match(r.stdout, /over the 100 per-file limit \(fileBytes, built-in/)
  const plain = run(['check', dir])
  assert.equal(plain.status, 0, plain.stdout + plain.stderr)
  assert.doesNotMatch(plain.stdout, /^limits:/m)
})
