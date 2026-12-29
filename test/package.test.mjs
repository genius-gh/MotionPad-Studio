import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { b64url, fingerprint, generateKey, originKey, publicKeyFromRaw, rawPublicKey, sigHeader, signManifest, verifyManifestSig } from '../src/core/keys.js'
import { explainError } from '../src/core/findings.js'
import { buildPackage, collectPackage, readProjectConfig } from '../src/core/package.js'
import { RUNTIME_FILE } from '../src/core/server.js'
import { CODES, HOSTS_HAVE_RUNTIME, RUNTIME_VERSION } from '../src/core/spec.js'
import { readPackage } from '../src/core/zip-read.js'
import { fixtureFiles, makeFixtures } from './make-fixtures.mjs'
import { rawZip } from './rawzip.mjs'
import { verify } from 'node:crypto'

const fixtures = makeFixtures()

test('the unmodified fixture package is accepted', () => {
  const r = readPackage(fixtures.valid)
  assert.equal(r.ok, true, r.detail)
  assert.equal(r.manifest.id, 'fixture')
  assert.deepEqual([...r.files.keys()], ['index.html', 'game.js', 'cover.png'])
})

test('one fixture per rejection code, each rejected with exactly that code', () => {
  assert.deepEqual(fixtures.cases.map(c => c.code).sort(), [...CODES].sort())
  for (const c of fixtures.cases) {
    const r = readPackage(c.bytes)
    assert.equal(r.code, c.code, `${c.code} (${c.why}): got ${r.code} ${r.detail}`)
  }
})

test('the further samples: a valid formatVersion 2 package with pad-setup.json, and the minPlay and padSetup refusals', () => {
  assert.deepEqual(fixtures.more.map(m => m.result), ['ok', ...Array(9).fill('manifest_field')])
  for (const m of fixtures.more) {
    const r = readPackage(m.bytes)
    assert.equal(r.ok ? 'ok' : r.code, m.result, `${m.name} (${m.why}): ${r.detail}`)
  }
  const [valid] = fixtures.more
  const r = readPackage(valid.bytes)
  assert.equal(r.manifest.formatVersion, 2)
  assert.equal(r.manifest.minPlay, '1.1.0')
  assert.deepEqual(Object.keys(r.padSetup.layouts), ['diag2'])
  const names = fixtureFiles(fixtures).map(f => f.name)
  assert.equal(new Set(names).size, names.length)
  const expected = JSON.parse(fixtureFiles(fixtures).at(-1).bytes)
  assert.deepEqual(expected.find(e => e.file === 'valid-format2.mpsg'), { file: 'valid-format2.mpsg', result: 'ok', why: valid.why })
  assert.equal(expected.find(e => e.file === 'manifest_version.mpsg').why, 'formatVersion 3, newer than the reader')
})

test('a file and a folder with the same name are refused as zip_name, in either order', () => {
  const entry = (name) => ({ name, data: Buffer.from('x') })
  for (const names of [['a.txt', 'a.txt/b.txt'], ['a.txt/b.txt', 'a.txt'], ['a/b.txt', 'a/b.txt/c.txt']]) {
    const r = readPackage(rawZip([entry('manifest.json'), entry('manifest.sig'), ...names.map(entry)]))
    assert.equal(r.ok, false)
    assert.equal(r.code, 'zip_name', names.join(' + '))
  }
})

test('truncations and byte flips only ever yield listed codes', () => {
  const bytes = fixtures.valid
  for (let n = 0; n < bytes.length; n += 7) {
    const r = readPackage(bytes.subarray(0, n))
    assert.equal(r.ok, false)
    assert.ok(CODES.includes(r.code), `truncated at ${n}: ${r.code}`)
    assert.doesNotMatch(r.detail, /^unexpected:/, `truncated at ${n}`)
  }
  for (let k = 0; k < bytes.length; k += 3) {
    const copy = Buffer.from(bytes)
    copy[k] ^= 0x5a
    const r = readPackage(copy)
    if (r.ok) continue
    assert.ok(CODES.includes(r.code), `flip at ${k}: ${r.code} ${r.detail}`)
    assert.doesNotMatch(r.detail, /^unexpected:/, `flip at ${k}`)
  }
})

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-proj-'))
  mkdirSync(join(dir, 'dist', 'assets'), { recursive: true })
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><html><head><meta charset="utf-8"></head><body><script src="main.js"></script></body></html>')
  writeFileSync(join(dir, 'dist', 'main.js'), 'window.__probe = () => ({ state: "start", score: 0 })\n')
  writeFileSync(join(dir, 'dist', 'assets', 'a.png'), Buffer.from('89504e47', 'hex'))
  writeFileSync(join(dir, 'dist', 'assets', 'font.woff2'), Buffer.alloc(100, 7))
  writeFileSync(join(dir, 'dist', '.DS_Store'), 'x')
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'demo', title: '示範', version: '0.1.0', entry: 'index.html', tags: ['arcade'], cover: 'assets/a.png', assets: { groups: { boot: ['assets/a.png'] } } }))
  return dir
}

// unzip and Python are extra opinions when the machine has them; the reader is the judge.
const have = (cmd) => !spawnSync(cmd, ['--help'], { stdio: 'ignore' }).error
// On Windows `python3` is often a Store stub that starts and exits 9009, so only a command that runs code counts.
const python = ['python3', 'python'].find(cmd => spawnSync(cmd, ['-c', 'import zipfile'], { stdio: 'ignore' }).status === 0)

test('export round trip: writer output passes the reader, and unzip -t and Python zipfile when present', async () => {
  const dir = project()
  const key = generateKey()
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  const bytes = buildPackage(manifest, data, key)
  const r = readPackage(bytes)
  assert.equal(r.ok, true, r.detail)
  assert.deepEqual(r.manifest.files.map(f => f.path), ['index.html', 'assets/a.png', 'assets/font.woff2', 'main.js'])
  assert.equal(r.files.get('main.js').toString(), data.get('main.js').toString())
  assert.deepEqual(r.publicKey, rawPublicKey(key))
  const file = join(dir, 'out.mpsg')
  writeFileSync(file, bytes)
  if (have('unzip')) execFileSync('unzip', ['-tq', file])
  if (python) {
    const py = spawnSync(python, ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(",".join(i.filename+":"+str(i.compress_type) for i in z.infolist()))', file], { encoding: 'utf8' })
    assert.equal(py.status, 0, py.stderr)
    assert.equal(py.stdout.trim(), 'manifest.json:0,manifest.sig:0,index.html:8,assets/a.png:0,assets/font.woff2:0,main.js:8')
  }
})

test('an ordinary zip made by the zip tool is rejected', { skip: !have('zip') && 'no zip tool' }, () => {
  const dir = project()
  const file = join(dir, 'plain.zip')
  execFileSync('zip', ['-qr', file, '.'], { cwd: join(dir, 'dist') })
  const r = readPackage(readFileSync(file))
  assert.equal(r.ok, false)
  assert.ok(CODES.includes(r.code))
})

test('signature: RFC 8032 test 1 verifies through node:crypto', () => {
  const pub = Buffer.from('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', 'hex')
  const sig = Buffer.from('e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b', 'hex')
  assert.equal(verify(null, Buffer.alloc(0), publicKeyFromRaw(pub), sig), true)
})

test('signature tamper cases are refused', () => {
  const key = generateKey()
  const other = generateKey()
  const manifest = Buffer.from('{"a":1}')
  const good = signManifest(manifest, key)
  assert.equal(verifyManifestSig(good, manifest).ok, true)
  const [h, , s] = good.split('.')
  const flip = Buffer.from(s, 'base64url')
  flip[10] ^= 1
  const otherHeader = b64url(Buffer.from(sigHeader(rawPublicKey(other))))
  const header = JSON.parse(Buffer.from(h, 'base64url'))
  const cases = {
    'flipped signature bit': `${h}..${b64url(flip)}`,
    'another key in the header': `${otherHeader}..${s}`,
    'alg EdDSA': `${b64url(Buffer.from(JSON.stringify({ ...header, alg: 'EdDSA' })))}..${s}`,
    'header with whitespace': `${b64url(Buffer.from(JSON.stringify(header, null, 1)))}..${s}`,
    'padded base64': `${h}..${s}==`,
    'attached payload': `${h}.${b64url(manifest)}.${s}`,
    'trailing newline': `${good}\n`,
    'other manifest bytes': null,
  }
  for (const [name, sig] of Object.entries(cases)) {
    const r = sig === null ? verifyManifestSig(good, Buffer.from('{"a":2}')) : verifyManifestSig(sig, manifest)
    assert.equal(r.ok, false, name)
  }
})

test('origin key and fingerprint known answers (computed with Python)', () => {
  const pub = Buffer.from(Array.from({ length: 32 }, (_, i) => i))
  assert.equal(originKey('neon-grid', pub), '6bn4e5qymjfukc67gsj7oocj6j')
  assert.equal(fingerprint(pub), '630d cd29 66c4 3366 9112 5448 bbb2 5b4f')
  const rfcPub = Buffer.from('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a', 'hex')
  assert.equal(originKey('熔岩', rfcPub), 'xqotdd5fgcol6uaufieu2denjb')
})

test('a path under the folder the host serves from is refused', async () => {
  const { pathProblem } = await import('../src/core/spec.js')
  for (const path of ['__motionpad', '__motionpad/runtime.js', '__motionpad/a/b.js']) assert.equal(pathProblem(path), 'reserved for the host', path)
  for (const path of ['__motionpad.js', 'a/__motionpad/runtime.js', '__motionpadx/a.js']) assert.equal(pathProblem(path), null, path)
})

test('an entry page in a subfolder is refused by the reader and by the project file', async () => {
  const { createHash } = await import('node:crypto')
  const { mkdtemp, writeFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { generateKey, signManifest } = await import('../src/core/keys.js')
  const { rawZip } = await import('./rawzip.mjs')
  const { readPackage } = await import('../src/core/zip-read.js')
  const { parseProjectConfig } = await import('../src/core/package.js')
  const sha = (b) => createHash('sha256').update(b).digest('hex')
  const files = [{ path: 'web/index.html', data: Buffer.from('<!doctype html><title>t</title>'), method: 8 }, { path: 'cover.png', data: Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), method: 0 }]
  const manifest = Buffer.from(JSON.stringify({ format: 'motionpad-studio-game', formatVersion: 1, apiVersion: 1, id: 'sub', title: 'S', version: '1.0.0', players: [1], orientation: 'landscape', logicalSize: { width: 1920, height: 1080 }, entry: 'web/index.html', cover: 'cover.png', assets: { groups: { boot: ['cover.png'] } }, files: files.map(f => ({ path: f.path, size: f.data.length, sha256: sha(f.data) })) }))
  const bytes = rawZip([{ name: 'manifest.json', data: manifest }, { name: 'manifest.sig', data: Buffer.from(signManifest(manifest, generateKey()), 'ascii') }, ...files.map(f => ({ name: f.path, data: f.data, method: f.method }))])
  const r = readPackage(bytes)
  assert.deepEqual([r.ok, r.code, r.detail], [false, 'manifest_field', 'entry'])
  const dir = await mkdtemp(join(tmpdir(), 'entry-'))
  await assert.rejects(parseProjectConfig(JSON.stringify({ id: 'sub', title: 'S', version: '1.0.0', entry: 'web/index.html' }), dir), /top of the output folder/)
})


test('languages: the reader takes 1 to 32 distinct language tags as written and refuses anything else as manifest_field', async () => {
  const { createHash } = await import('node:crypto')
  const sha = (b) => createHash('sha256').update(b).digest('hex')
  const key = generateKey()
  const page = Buffer.from('<!doctype html><title>t</title>')
  const pack = (languages) => {
    const manifest = Buffer.from(JSON.stringify({ format: 'motionpad-studio-game', formatVersion: 1, apiVersion: 1, id: 'lang', title: 'L', version: '1.0.0', entry: 'index.html', ...(languages !== undefined ? { languages } : {}), assets: { groups: {} }, files: [{ path: 'index.html', size: page.length, sha256: sha(page) }] }))
    return readPackage(rawZip([{ name: 'manifest.json', data: manifest }, { name: 'manifest.sig', data: Buffer.from(signManifest(manifest, key), 'ascii') }, { name: 'index.html', data: page, method: 8 }]))
  }
  assert.equal(pack(undefined).ok, true, 'the field is optional')
  for (const good of [['en'], ['zh-Hant', 'en'], ['EN-us'], ['sr-Latn-RS'], ['zh-Hant-TW-abcdefgh'], ['haw'], Array.from({ length: 32 }, (_, i) => `a${String.fromCharCode(97 + (i % 26))}${i >= 26 ? '-xx' : ''}`)]) {
    const r = pack(good)
    assert.equal(r.ok, true, `${JSON.stringify(good)}: ${r.detail}`)
    assert.deepEqual(r.manifest.languages, good, 'kept as written')
  }
  for (const bad of [[], 'en', { en: true }, null, [['en']], [1], [null], ['e'], ['english'], ['en_US'], ['en-'], ['zh-Hant-TW-a-b'], ['en-abcdefghi'], ['en-a'], ['en', 'EN'], ['zh-Hant', 'zh-hant'], Array.from({ length: 33 }, (_, i) => `a${String.fromCharCode(97 + (i % 26))}${i >= 26 ? '-xx' : ''}`)]) {
    const r = pack(bad)
    assert.deepEqual([r.ok, r.code], [false, 'manifest_field'], JSON.stringify(bad))
  }
})

test('languages: export copies game.json "languages" into the manifest and refuses a value the reader would refuse', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-lang-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
  const write = (extra) => writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'lang', title: 'L', version: '1.0.0', entry: 'index.html', tags: ['arcade'], ...extra }))
  write({ languages: ['zh-Hant', 'en'] })
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  assert.deepEqual(manifest.languages, ['zh-Hant', 'en'])
  const r = readPackage(buildPackage(manifest, data, generateKey()))
  assert.equal(r.ok, true, r.detail)
  assert.deepEqual(r.manifest.languages, ['zh-Hant', 'en'])
  write({})
  assert.equal((await collectPackage(await readProjectConfig(dir))).manifest.languages, undefined)
  for (const bad of ['en', ['en', 'En'], []]) {
    write({ languages: bad })
    await assert.rejects(collectPackage(await readProjectConfig(dir)), /cannot export: game\.json: languages/, JSON.stringify(bad))
  }
})

test('export refuses a "minRuntime" newer than the runtime every app already out has, says why and what to do instead, and still takes the others', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-minruntime-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
  const write = (extra) => writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'runtime', title: 'R', version: '1.0.0', entry: 'index.html', tags: ['arcade'], ...extra }))
  const collected = async () => (await collectPackage(await readProjectConfig(dir))).manifest.minRuntime
  assert.equal(HOSTS_HAVE_RUNTIME, '1.3')
  for (const fine of [undefined, '1.0', '1.3']) {
    write({ minRuntime: fine })
    assert.equal(await collected(), fine)
  }
  for (const newer of ['1.4', '1.10', '2.0', '1.4.0', 1.4]) {
    write({ minRuntime: newer })
    await assert.rejects(collected(), (error) => {
      assert.match(error.message, /^cannot export: game\.json: "minRuntime" .* newer than 1\.3.*refuse the whole game.*Leave it out and look for the newer member in the game instead$/)
      return true
    }, JSON.stringify(newer))
  }
  for (const unreadable of ['1', '1.3.0', 'new', 1, null, []]) {
    write({ minRuntime: unreadable })
    await assert.rejects(collected(), /^Error: cannot export: game\.json: "minRuntime" must be .*"1\.3"/, JSON.stringify(unreadable))
  }
})

test('attract: `true` in game.json goes into the manifest, a project without it exports the manifest it always did, and anything else is a wrong game.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-attract-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>t</title>')
  const write = (extra) => writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'shows', title: 'S', version: '1.0.0', entry: 'index.html', tags: ['arcade'], ...extra }))
  write({})
  const without = (await collectPackage(await readProjectConfig(dir))).manifest
  assert.ok(!Object.hasOwn(without, 'attract'))
  write({ attract: true })
  const { manifest, data } = await collectPackage(await readProjectConfig(dir))
  assert.equal(manifest.attract, true)
  assert.deepEqual({ ...manifest, attract: undefined }, { ...without, attract: undefined }, 'nothing else changes, minPlay and formatVersion neither')
  assert.equal(readPackage(buildPackage(manifest, data, generateKey())).attract, true)
  // A package is not refused for it, as for no field the reader does not know: it just does not say that it can.
  for (const other of [undefined, false, 'true', 1]) {
    const r = readPackage(buildPackage({ ...without, ...(other === undefined ? {} : { attract: other }) }, data, generateKey()))
    assert.deepEqual([r.ok, r.attract], [true, false], JSON.stringify(other))
  }
  for (const wrong of [false, null, 'true', 1, {}, []]) {
    write({ attract: wrong })
    await assert.rejects(readProjectConfig(dir), (error) => {
      const { code, message } = explainError(error)
      assert.deepEqual([code, message.includes(JSON.stringify(wrong))], ['E_PROJECT_CONFIG', true], message)
      assert.match(message, /^game\.json: "attract" must be true, or left out/)
      return true
    }, JSON.stringify(wrong))
  }
})

test('the reader judges minRuntime against the runtime it ships', () => {
  const runtime = readFileSync(RUNTIME_FILE, 'utf8')
  const shipped = /runtimeVersion: '(\d+\.\d+\.\d+)'/.exec(runtime)
  assert.ok(shipped, `runtimeVersion not found in ${RUNTIME_FILE}`)
  assert.equal(RUNTIME_VERSION, shipped[1])
})
