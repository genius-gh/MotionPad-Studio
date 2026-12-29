// Structured findings: codes, one entry per root cause, early checks, doctor, and a machine output
// that carries no local path.
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { canPlaySound, checkerInfo, playtest } from '../src/core/check.js'
import { runDoctor } from '../src/core/doctor.js'
import { CODES, consolidate, explainError, foldEchoes, lacksTouch, makeFinding, sanitizeText, tagLayout } from '../src/core/findings.js'
import { coverFinding, titleProblem, versionProblem } from '../src/core/package.js'
import { metadataFindings } from '../src/core/project-check.js'
import { folderSource, startGameServer } from '../src/core/server.js'
import { chrome, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const here = new URL('../skills/playtest-and-check/references/finding-codes.md', import.meta.url)

// The fourteen lines `check` printed for the broken project of the review, per layout run.
function rawRun(layout) {
  const echoes = new Map()
  const list = []
  const add = (code, message, extra, echo) => { const f = makeFinding(code, message, extra); list.push(f); if (echo) echoes.set(f, echo) }
  add('E_FILENAME_CASE', 'Bad Name.PNG: file names may only use lower-case ...', { file: 'Bad Name.PNG', key: 'Bad Name.PNG' })
  add('E_CONSOLE_ERROR', "console.error: Connecting to 'https://example.com/data.json' violates the following Content Security Policy directive: \"connect-src 'self'\".", {}, { code: 'E_CSP_CONNECT' })
  add('E_CONSOLE_ERROR', "console.error: Fetch API cannot load https://example.com/data.json. Refused to connect because it violates the document's Content Security Policy.", {}, { code: 'E_CSP_CONNECT' })
  add('E_UNCAUGHT', "uncaught: Evaluating a string as JavaScript violates the following Content Security Policy directive because 'unsafe-eval' is not an allowed source of script", {}, { code: 'E_CSP_EVAL' })
  add('E_CSP_CONNECT', 'CSP violation: connect-src https://example.com/data.json (main.js:636)', { file: 'main.js', line: 636, key: 'connect-src https://example.com/data.json' })
  add('E_CSP_EVAL', 'CSP violation: script-src eval (main.js:637)', { file: 'main.js', line: 637, key: 'E_CSP_EVAL:main.js' })
  add('E_UNCAUGHT', 'uncaught: Failed to fetch', {}, { fetch: true })
  return tagLayout(foldEchoes(list, echoes), layout)
}

test('the broken project of the review: fourteen lines become at most four findings, each with a code and a next step', () => {
  const stat = [
    makeFinding('E_FILENAME_CASE', 'Bad Name.PNG: file names may only use lower-case ...', { file: 'Bad Name.PNG', key: 'Bad Name.PNG' }),
    makeFinding('W_EXTERNAL_URL', 'main.js: https://example.com/data.json', { file: 'main.js', key: 'main.js: https://example.com/data.json' }),
  ]
  const found = [...stat, ...rawRun('full'), ...rawRun('cross2')]
  const all = consolidate(found, { layoutCount: 2 })
  assert.ok(all.length <= 4, JSON.stringify(all.map(f => f.code)))
  assert.deepEqual(all.map(f => f.code), ['E_FILENAME_CASE', 'E_CSP_CONNECT', 'E_CSP_EVAL', 'W_EXTERNAL_URL'])
  assert.deepEqual(all[1].layouts, ['full', 'cross2'])
  assert.equal(all[1].file, 'main.js')
  for (const f of all) {
    assert.ok(CODES[f.code], f.code)
    assert.match(f.next, /\w/)
  }
})

test('an echo with no matching violation is kept, never dropped', () => {
  const echoes = new Map()
  const lone = makeFinding('E_UNCAUGHT', 'uncaught: Failed to fetch')
  echoes.set(lone, { fetch: true })
  assert.deepEqual(foldEchoes([lone], echoes), [lone])
})

// What Chrome 159 says for each call without a touch; attract-frame.test.mjs has the browser say most of them.
test('what the browser refuses for want of a touch is told from what a game says and throws itself', () => {
  for (const [text, name] of [
    ["play() failed because the user didn't interact with the document first. https://goo.gl/xX8pDD", 'NotAllowedError'],
    ["Blocked call to navigator.vibrate because user hasn't tapped on the frame or any embedded frame yet: https://www.chromestatus.com/feature/5644273861001216."],
    ["Blocked attempt to show a 'beforeunload' confirmation panel for a frame that never had a user gesture since its load. https://www.chromestatus.com/feature/5082396709879808"],
    ["Failed to execute 'requestFullscreen' on 'Element': API can only be initiated by a user gesture."],
    ['Permissions check failed', 'TypeError'],
    ['A user gesture is required to request Pointer Lock.', 'NotAllowedError'],
    ["Failed to execute 'share' on 'Navigator': Must be handling a user gesture to perform a share request.", 'NotAllowedError'],
    ["Failed to execute 'requestWindow' on 'DocumentPictureInPicture': Document PiP requires user activation", 'NotAllowedError'],
    ["Failed to execute 'showPicker' on 'HTMLInputElement': HTMLInputElement::showPicker() requires user activation.", 'NotAllowedError'],
    ["no music: NotAllowedError: play() failed because the user didn't interact with the document first. https://goo.gl/xX8pDD"],
  ]) assert.ok(lacksTouch(text, name), text)
  for (const [text, name] of [
    ["Cannot read properties of undefined (reading 'play')", 'TypeError'], ['The play() request was interrupted by a call to pause().', 'AbortError'], ['mine', 'NotAllowedError'],
    ["Failed to execute 'writeText' on 'Clipboard': Write permission denied.", 'NotAllowedError'], ['round 2 requires user activation', 'Error'], ['the menu waits for a user gesture'],
    ["the sound is broken: play() failed because the user didn't interact with the document first.", 'Error'],
  ]) assert.ok(!lacksTouch(text, name), text)
})

test('a single-layout game carries no layouts list', () => {
  const [f] = consolidate(tagLayout([makeFinding('E_DIALOG', 'dialog: alert', { key: 'alert' })], 'full'), { layoutCount: 1 })
  assert.equal(f.layouts, undefined)
})

test('every code in the catalogue is in the reference file, and the file names no other code', async () => {
  const { readFile } = await import('node:fs/promises')
  const text = await readFile(here, 'utf8')
  for (const code of Object.keys(CODES)) assert.ok(text.includes(`\`${code}\``), `${code} is not documented`)
  for (const [, code] of text.matchAll(/`([EW]_[A-Z_]+)`/g)) assert.ok(CODES[code], `${code} is documented but does not exist`)
})

test('early checks: version, title, cover and licences', async () => {
  assert.equal(versionProblem('0.1.0'), null)
  assert.equal(versionProblem('1.2.3-beta.1'), null)
  assert.equal(versionProblem('2'), null)
  for (const bad of ['banana', '', '1.2.', 'v1.0', '1.0.0 ', '1..2', 7]) assert.ok(versionProblem(bad), String(bad))
  assert.equal(titleProblem('A game'), null)
  assert.ok(titleProblem(''))
  assert.ok(titleProblem('x'.repeat(201)))
  assert.equal(coverFinding(undefined, []), null)
  assert.equal(coverFinding('cover.webp', ['cover.webp']), null)
  assert.equal(coverFinding('nope.webp', ['index.html']).code, 'E_COVER_MISSING')
  assert.equal(coverFinding('cover.gif', ['cover.gif']).code, 'E_COVER_TYPE')

  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-meta-'))
  const config = { projectDir: dir, title: 'T', version: 'banana', cover: 'nope.webp' }
  const codes = (await metadataFindings(config, ['index.html', 'fonts/a.woff2'])).map(f => f.code)
  assert.deepEqual(codes, ['E_VERSION_FORMAT', 'E_COVER_MISSING', 'W_NO_LICENSES'])
  const fine = await metadataFindings({ projectDir: dir, title: 'T', version: '0.1.0' }, ['index.html', 'main.js'])
  assert.deepEqual(fine, [], 'a game with no third-party assets needs no licence file')
  assert.deepEqual(await metadataFindings({ projectDir: dir, title: 'T', version: '0.1.0' }, ['index.html', 'fonts/a.woff2', 'licenses/third_party.txt']), [])
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { three: '1' } }))
  assert.deepEqual((await metadataFindings({ projectDir: dir, title: 'T', version: '0.1.0' }, ['index.html'])).map(f => f.code), ['W_NO_LICENSES'])
})

test('check refuses a "minRuntime" newer than the runtime every app already out has, and its next step is to look for the member', async () => {
  const project = { projectDir: mkdtempSync(join(tmpdir(), 'mpstudio-minruntime-')), title: 'T', version: '0.1.0' }
  const found = async (minRuntime) => metadataFindings({ ...project, minRuntime }, ['index.html'])
  assert.deepEqual(await found('1.3'), [])
  const [f, ...more] = await found('1.4')
  assert.deepEqual([more.length, f.code, f.severity, f.file], [0, 'E_PROJECT_CONFIG', 'error', 'game.json'])
  assert.match(f.message, /refuse the whole game.*look for the newer member/)
  assert.match(f.next, /^Remove "minRuntime" .*'captain' in MotionPad/)
})

test('the checker identity: name, version and a hash of the rules that changes with the limits', () => {
  const a = checkerInfo()
  assert.equal(a.name, 'mpstudio')
  assert.match(a.version, /^\d+\.\d+\.\d+/)
  assert.match(a.rules, /^[0-9a-f]{16}$/)
  assert.deepEqual(checkerInfo(), a)
  assert.notEqual(checkerInfo({ fileBytes: 1000 }).rules, a.rules)
})

test('sanitising strips control characters and local folders', () => {
  const dir = '/some/where/game'
  const out = sanitizeText(`bad\u001b[31m\nname ${dir}/a.js at ${homedir()}/x http://127.0.0.1:5000/y`, [dir])
  assert.ok(!out.includes('\u001b') && !out.includes('\n'))
  assert.ok(!out.includes(dir) && !out.includes(homedir()) && !out.includes('127.0.0.1'))
  assert.match(out, /<project>\/a\.js/)
})

test('a thrown error gets a code and a next step; a missing folder says what create does', () => {
  const e = explainError(Object.assign(new Error('ENOENT'), { code: 'ENOENT', path: 'nonexist' }))
  assert.equal(e.code, 'E_PROJECT_MISSING')
  assert.match(e.next, /mpstudio create/)
  assert.equal(explainError(new Error('something odd')).code, 'E_INTERNAL')
  assert.equal(explainError(new Error('Godot was not found. Install ...')).code, 'E_GODOT_MISSING')
})

test('--json on a missing folder is one JSON document with a code and a next step, and no path of the caller', () => {
  const r = run(['check', 'nonexist-folder', '--json'])
  assert.equal(r.status, 1)
  const j = JSON.parse(r.stdout)
  assert.equal(j.ok, false)
  assert.equal(j.schemaVersion, 1)
  assert.equal(j.error.code, 'E_PROJECT_MISSING')
  assert.match(j.error.next, /mpstudio create/)
  assert.ok(!r.stdout.includes(process.cwd()))
  const human = run(['check', 'nonexist-folder'])
  assert.equal(human.status, 1)
  assert.match(human.stderr, /does not exist/)
  assert.match(human.stderr, /next: .*mpstudio create/)
})

test('no browser: check says how to install one or set MPSTUDIO_BROWSER, in the finding and in the JSON', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-nobrowser-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'nb', title: 'NB', version: '0.1.0', entry: 'index.html' }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>x</title>')
  const r = run(['check', dir, '--json'], { MPSTUDIO_BROWSER: join(dir, 'no-such-browser') })
  assert.equal(r.status, 1)
  assert.equal(r.stderr, '')
  const j = JSON.parse(r.stdout)
  const f = j.findings.find(x => x.code === 'E_BROWSER_MISSING')
  assert.ok(f, r.stdout)
  assert.match(f.next, /MPSTUDIO_BROWSER/)
  assert.ok(!r.stdout.includes(dir) && !r.stdout.includes(realpathSync(dir)), 'no local path in the JSON')
})

test('a version that is not a version and a missing cover fail check before export', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-early-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'early', title: 'E', version: 'banana', entry: 'index.html', cover: 'nope.webp' }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>x</title>')
  const r = run(['check', dir, '--json'], { MPSTUDIO_BROWSER: join(dir, 'no-such-browser') })
  const codes = JSON.parse(r.stdout).findings.map(f => f.code)
  assert.ok(codes.includes('E_VERSION_FORMAT') && codes.includes('E_COVER_MISSING'), codes.join())
})

test('end to end: the broken project reports at most four findings, once each, with the layouts, and the JSON holds no local path', { skip }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-broken-'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'broken', title: 'Broken', version: '0.1.0', entry: 'index.html', cover: 'cover.png', tags: ['arcade', 'coop'], languages: ['zh-Hant', 'en'], players: [1, 2], pad: { layouts: ['full', 'cross2'], players: { min: 1, max: 2 }, checkin: 'host' } }))
  writeFileSync(join(dir, 'listing.json'), JSON.stringify({ format: 'motionpad-listing', formatVersion: 1, texts: { 'zh-Hant': { title: '壞掉' }, en: { title: 'Broken' } } }))
  writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>b</title><script src="main.js"></script>')
  writeFileSync(join(dir, 'dist', 'main.js'), `window.__probe = () => ({ state: 'x' })
MotionPad.ready()
fetch('https://example.com/data.json').then(r => r.json())
eval('1 + 1')
`)
  writeFileSync(join(dir, 'dist', 'cover.png'), Buffer.from('89504e470d0a1a0a0000000d494844520000078000000438', 'hex'))
  writeFileSync(join(dir, 'dist', 'Bad Name.PNG'), 'x')
  const r = run(['check', dir, '--json'], { MPSTUDIO_KEY_DIR: join(dir, 'no-key') })
  assert.equal(r.status, 1, r.stderr)
  assert.equal(r.stderr, '')
  const j = JSON.parse(r.stdout)
  assert.ok(j.findings.length <= 4, JSON.stringify(j.findings.map(f => f.code)))
  assert.ok(j.counts.errors <= 4)
  const codes = j.findings.map(f => f.code)
  assert.ok(codes.includes('E_FILENAME_CASE') && codes.includes('E_CSP_CONNECT') && codes.includes('E_CSP_EVAL'), codes.join())
  assert.deepEqual(j.findings.find(f => f.code === 'E_CSP_CONNECT').layouts, ['full', 'cross2'])
  assert.deepEqual(j.checker, checkerInfo())
  for (const bad of [dir, realpathSync(dir), tmpdir(), realpathSync(tmpdir()), homedir()]) assert.ok(!r.stdout.includes(bad), `the JSON names ${bad}`)
  assert.ok(!/Hz/.test(j.findings.map(f => f.next).join()))
})

test('a file the game asks for and does not have is named, once for each file', { skip }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-missing-'))
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>m</title><h1>Missing</h1><img src="assets/star.png?v=2"><script src="main.js"></script>')
  writeFileSync(join(dir, 'main.js'), "fetch('data/levels.json')\nMotionPad.ready()")
  const served = await startGameServer({ source: folderSource(dir), manifest: () => Buffer.from('{}') })
  try {
    const r = await playtest(served, { outDir: join(dir, 'out'), shots: [{ wait: 300 }] })
    assert.deepEqual(r.findings.map(f => [f.code, f.file]).sort(), [['E_CONSOLE_ERROR', 'assets/star.png'], ['E_CONSOLE_ERROR', 'data/levels.json']])
    for (const f of r.findings) {
      assert.match(f.message, new RegExp(`404 \\(Not Found\\): ${f.file}$`))
      assert.ok(f.next.includes(f.file) && /output folder/.test(f.next), f.next)
    }
  } finally {
    await served.close()
  }
})

test('only a package with no trace of a way to play sound counts as silent', () => {
  const files = (js, extra = {}) => new Map(Object.entries({ 'index.html': '<canvas></canvas>', 'main.js': js, ...extra }).map(([k, v]) => [k, Buffer.from(v)]))
  assert.equal(canPlaySound(files('MotionPad.ready()')), false)
  assert.equal(canPlaySound(files('', { 'cover.webp': 'Audio' })), false)
  for (const js of ['new AudioContext()', 'new (window.webkitAudioContext)()', "new Audio('a')", "document.createElement('audio')"]) assert.equal(canPlaySound(files(js)), true, js)
  // An engine may have its sounds where the check cannot see them.
  for (const extra of [{ 'a.m4a': '' }, { 'index.wasm': '' }, { 'more.html': '<audio src="a"></audio>' }]) assert.equal(canPlaySound(files('', extra)), true, JSON.stringify(extra))
})

test('doctor: every item says ok, warn or fail; a missing browser fails with a next step; the key folder is never named', async () => {
  const keys = mkdtempSync(join(tmpdir(), 'mpstudio-keys-'))
  writeFileSync(join(keys, 'author-ed25519.pem'), 'not a real key')
  chmodSync(join(keys, 'author-ed25519.pem'), 0o644)
  const missing = join(keys, 'no-such-browser')
  const r = await runDoctor({ env: { ...process.env, MPSTUDIO_BROWSER: missing }, cwd: keys, keyFolder: keys })
  assert.equal(r.ok, false)
  for (const i of r.items) {
    assert.ok(['ok', 'warn', 'fail'].includes(i.status), i.id)
    if (i.status !== 'ok') assert.match(i.next, /\w/, i.id)
  }
  assert.equal(r.items.find(i => i.id === 'browser').status, 'fail')
  assert.match(r.items.find(i => i.id === 'browser').next, /MPSTUDIO_BROWSER/)
  if (process.platform !== 'win32') assert.equal(r.items.find(i => i.id === 'author-key').status, 'warn')
  assert.equal(r.items.find(i => i.id === 'writable').status, 'ok')
  const text = JSON.stringify(r)
  assert.ok(!text.includes(keys) && !text.includes('not a real key') && !text.includes(missing))
})

test('doctor: no key is a warning, and an unwritable folder is a failure', async () => {
  const keys = mkdtempSync(join(tmpdir(), 'mpstudio-nokey-'))
  const r = await runDoctor({ env: { ...process.env }, cwd: keys, keyFolder: keys })
  assert.equal(r.items.find(i => i.id === 'author-key').status, 'warn')
  assert.equal(r.items.find(i => i.id === 'author-key-backup').status, 'ok')
  if (process.platform !== 'win32' && process.getuid?.() !== 0) {
    chmodSync(keys, 0o500)
    try {
      assert.equal((await runDoctor({ cwd: keys, keyFolder: keys })).items.find(i => i.id === 'writable').status, 'fail')
    } finally { chmodSync(keys, 0o700) }
  }
})

test('doctor --json: one document, exit code follows fail only, nothing is written', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-doc-'))
  const r = run(['doctor', '--json', '--key-dir', join(dir, 'k')], { MPSTUDIO_BROWSER: join(dir, 'none') })
  assert.equal(r.status, 1)
  assert.equal(r.stderr, '')
  const j = JSON.parse(r.stdout)
  assert.equal(j.command, 'doctor')
  assert.equal(j.ok, false)
  assert.ok(!r.stdout.includes(dir))
  const human = run(['doctor', '--key-dir', join(dir, 'k')], { MPSTUDIO_BROWSER: join(dir, 'none') })
  assert.match(human.stdout, /\[fail\] browser:/)
  assert.match(human.stdout, /next: /)
})

test('languages: no list and a list without English are warnings, a malformed list is an error', async () => {
  const { languageFindings } = await import('../src/core/project-check.js')
  const codes = (v) => languageFindings(v, { file: 'game.json' }).map(f => [f.code, f.severity])
  assert.deepEqual(codes(undefined), [['W_LANG_UNDECLARED', 'warning']])
  assert.deepEqual(codes(['zh-Hant']), [['W_LANG_NO_EN', 'warning']])
  assert.deepEqual(codes(['eng']), [['W_LANG_NO_EN', 'warning']], 'the primary subtag must be en itself')
  assert.deepEqual(codes(['zh-Hant', 'en']), [])
  assert.deepEqual(codes(['EN-GB']), [])
  for (const bad of ['en', [], ['en', 'en'], ['e n']]) assert.deepEqual(codes(bad), [['E_LANGUAGES_FORMAT', 'error']], JSON.stringify(bad))
  assert.match(languageFindings(['zh-Hant']).at(0).message, /^the manifest: "languages"/)
})
