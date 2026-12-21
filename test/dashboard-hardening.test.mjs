import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { crc32 } from 'node:zlib'
import { createAuthorKey } from '../src/core/authorkey.js'
import { createProject } from '../src/core/create.js'
import { MAX_URL_LENGTH, startDashboard, TOKEN_HEADER } from '../src/dashboard/server.js'
import { LIMITS } from '../src/dashboard/snapshot.js'
import { chrome, CLI, cleanEnv } from './helpers.mjs'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP438AAAAQBAYDFKhhdAAAAAElFTkSuQmCC', 'base64')
const MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function chunk(type, body) {
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length, 0)
  head.write(type, 4, 'latin1')
  const tail = Buffer.alloc(4)
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0)
  return Buffer.concat([head, body, tail])
}
/** A structurally valid PNG whose pixel data is filler: only the structure is checked, nothing is decoded. */
function makePng({ width = 1, height = 1, depth = 8, colour = 2, idat = 16, seed = 1, plte = false, iend = true } = {}) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = depth
  ihdr[9] = colour
  const filler = Buffer.alloc(idat, seed)
  return Buffer.concat([MAGIC, chunk('IHDR', ihdr), ...(plte ? [chunk('PLTE', Buffer.alloc(3))] : []), chunk('IDAT', filler), ...(iend ? [chunk('IEND', Buffer.alloc(0))] : [])])
}

const temps = []
const temp = (name) => { const d = mkdtempSync(join(tmpdir(), `mpstudio-hard-${name}-`)); temps.push(d); return d }
const servers = []
after(async () => { await Promise.all(servers.map(s => s.close())); for (const d of temps) rmSync(d, { recursive: true, force: true }) })

async function sample({ report } = {}) {
  const dir = join(temp('proj'), 'game')
  await createProject({ dir, kit: 'webgl-2d', id: 'hard-test', title: 'Hard Test' })
  const state = join(dir, '.mpstudio', 'check')
  mkdirSync(join(state, 'shots'), { recursive: true })
  writeFileSync(join(state, 'screenshot.png'), PNG)
  if (report !== null) writeFileSync(join(state, 'report.json'), report ?? JSON.stringify({ findings: [{ code: 'E_CONSOLE_ERROR', severity: 'error', message: 'm' }] }))
  return { dir, state }
}

async function start(dir, extra = {}) {
  const keys = temp('keys')
  const keyFolder = join(keys, 'k')
  const dash = await startDashboard({ projectDir: dir, keyFolder, doctorOptions: { env: { PATH: '' }, cwd: temp('cwd'), keyFolder }, reloadGapMs: 0, ...extra })
  servers.push(dash)
  return { dash, keys, keyFolder }
}

function request(dash, path, { method = 'GET', headers = {}, token = dash.token, host = `127.0.0.1:${dash.port}` } = {}) {
  return new Promise((resolve, reject) => {
    const h = { host, ...headers }
    if (token !== null && token !== undefined) h[TOKEN_HEADER] = token
    const req = http.request({ host: '127.0.0.1', port: dash.port, path, method, headers: h, agent: false }, (res) => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    })
    req.on('error', reject)
    req.end()
  })
}
const getJson = async (dash, path) => JSON.parse((await request(dash, path)).body)
const within = (promise, ms, what) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(`${what} did not finish in ${ms} ms`)), ms).unref())])
// Windows has no FIFOs in the file system: an MSYS mkfifo on the PATH exits 0, but Node never sees a FIFO.
const hasMkfifo = process.platform !== 'win32' && spawnSync('mkfifo', ['--help']).error === undefined

// ---- 1. screenshots are bytes read once, not paths read per request

test('a screenshot is read once: replacing the file, a link or the folder afterwards changes nothing that is served', async () => {
  const { dir, state } = await sample()
  const other = makePng({ idat: 40, seed: 9 })
  writeFileSync(join(state, 'shots', 'title.png'), makePng({ idat: 20, seed: 3 }))
  const { dash } = await start(dir, { reloadGapMs: 1e9 })
  const c = await getJson(dash, '/api/check')
  const first = (await request(dash, `/img/${c.shots[0].id}`)).body
  const second = (await request(dash, `/img/${c.shots[1].id}`)).body
  assert.deepEqual(first, PNG)
  writeFileSync(join(state, 'screenshot.png'), other)
  assert.deepEqual((await request(dash, `/img/${c.shots[0].id}`)).body, PNG, 'a replaced file')
  rmSync(join(state, 'screenshot.png'))
  const outside = join(temp('out'), 'secret.png')
  writeFileSync(outside, other)
  symlinkSync(outside, join(state, 'screenshot.png'))
  assert.deepEqual((await request(dash, `/img/${c.shots[0].id}`)).body, PNG, 'a link put in its place')
  renameSync(join(state, 'shots'), join(state, 'shots-moved'))
  symlinkSync(temp('outdir'), join(state, 'shots'))
  assert.deepEqual((await request(dash, `/img/${c.shots[1].id}`)).body, second, 'the folder swapped for a link')
})

test('after a reload a link out of the project, or a folder swapped for a link, is not read', async () => {
  const { dir, state } = await sample()
  const outsideDir = temp('outdir')
  writeFileSync(join(outsideDir, 'leak.png'), makePng({ seed: 7 }))
  const { dash } = await start(dir)
  rmSync(join(state, 'shots'), { recursive: true })
  symlinkSync(outsideDir, join(state, 'shots'))
  rmSync(join(state, 'screenshot.png'))
  symlinkSync(join(outsideDir, 'leak.png'), join(state, 'screenshot.png'))
  assert.equal((await request(dash, '/api/reload')).status, 200)
  const c = await getJson(dash, '/api/check')
  assert.deepEqual(c.shots, [])
})

test('the whole project folder swapped for another one after start-up makes the reload fail and keeps the old data', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const before = await getJson(dash, '/api/project')
  const moved = `${dir}-moved`
  temps.push(moved)
  renameSync(dir, moved)
  await createProject({ dir, kit: 'webgl-2d', id: 'swapped', title: 'Swapped' })
  const r = await getJson(dash, '/api/reload')
  assert.equal(r.status, 'failed')
  assert.deepEqual(await getJson(dash, '/api/project'), before)
})

// ---- 2. malicious files cannot hang or exhaust start-up

test('a FIFO as a screenshot does not hold start-up or reload', { skip: !hasMkfifo && 'no FIFOs (Windows) or no mkfifo' }, async () => {
  const { dir, state } = await sample()
  assert.equal(spawnSync('mkfifo', [join(state, 'screenshot-pipe.png')]).status, 0)
  assert.equal(spawnSync('mkfifo', [join(state, 'shots', 'pipe.png')]).status, 0)
  const { dash } = await within(start(dir), 5000, 'start-up with FIFOs')
  const c = await getJson(dash, '/api/check')
  assert.deepEqual(c.shots.map(s => s.label), ['screenshot'])
  assert.equal((await within(request(dash, '/api/reload'), 5000, 'reload with FIFOs')).status, 200)
})

test('a FIFO as the report is refused at once, never opened for a wait', { skip: !hasMkfifo && 'no FIFOs (Windows) or no mkfifo' }, async () => {
  const { dir, state } = await sample({ report: null })
  assert.equal(spawnSync('mkfifo', [join(state, 'report.json')]).status, 0)
  const { dash } = await within(start(dir), 5000, 'start-up with a FIFO report')
  assert.equal((await getJson(dash, '/api/check')).report, 'unreadable')
})

test('thousands of candidate files cost a bounded amount of work and are said to be not all shown', async () => {
  const { dir, state } = await sample()
  for (let i = 0; i < 3 * LIMITS.dirEntries; i++) writeFileSync(join(state, `screenshot-${String(i).padStart(5, '0')}.png`), 'x')
  const { dash } = await within(start(dir), 20000, 'start-up with many files')
  const c = await getJson(dash, '/api/check')
  assert.ok(c.shots.length <= LIMITS.shots)
  assert.equal(c.shotsMore, true)
})

test('more good screenshots than the count or byte budget are not all kept, and the page is told', async () => {
  const { dir, state } = await sample()
  for (let i = 0; i < 24; i++) writeFileSync(join(state, `screenshot-${String(i).padStart(2, '0')}.png`), makePng({ idat: 100, seed: i + 1 }))
  const a = await start(dir)
  const c = await getJson(a.dash, '/api/check')
  assert.equal(c.shots.length, LIMITS.shots)
  assert.equal(c.shotsMore, true)
  const { dir: dir2, state: state2 } = await sample()
  rmSync(join(state2, 'screenshot.png'))
  const big = LIMITS.pngBytes - 1024
  for (let i = 0; i < 6; i++) writeFileSync(join(state2, `screenshot-${i}.png`), makePng({ idat: big, seed: i + 1 }))
  const b = await start(dir2)
  const d = await getJson(b.dash, '/api/check')
  assert.equal(d.shots.length, Math.floor(LIMITS.shotBytesTotal / (big + 100)))
  assert.equal(d.shotsMore, true)
})

test('a file that grows past its cap while it is read is refused', async () => {
  const { dir, state } = await sample({ report: null })
  writeFileSync(join(state, 'report.json'), Buffer.alloc(LIMITS.reportBytes + 1, 0x20))
  const { dash } = await start(dir)
  const c = await getJson(dash, '/api/check')
  assert.equal(c.present, false)
  assert.equal(c.report, 'too-large')
})

// ---- 3. PNG structure

test('a PNG is accepted only when its header sizes, every chunk and its end are sound', async () => {
  const { validatePng } = await import('../src/dashboard/png.js')
  assert.deepEqual(validatePng(PNG), { width: 1, height: 1 })
  assert.deepEqual(validatePng(makePng({ width: 1280, height: 720 })), { width: 1280, height: 720 })
  assert.deepEqual(validatePng(makePng({ width: 4000, height: 4000 })), { width: 4000, height: 4000 })
  const refused = {
    'only the first chunk': Buffer.concat([PNG.subarray(0, 33), Buffer.alloc(64)]),
    'no end chunk': makePng({ iend: false }),
    'bytes after the end': Buffer.concat([PNG, Buffer.from('x')]),
    'a wrong checksum': (() => { const b = Buffer.from(PNG); b[20] ^= 1; return b })(),
    'a wrong checksum on the data': (() => { const b = makePng(); b[60] ^= 1; return b })(),
    'a truncated file': PNG.subarray(0, PNG.length - 5),
    'a width over the limit': makePng({ width: 8193 }),
    'a height over the limit': makePng({ height: 8193 }),
    'too many pixels in total': makePng({ width: 4001, height: 4001 }),
    'a huge picture in a small file': makePng({ width: 65535, height: 65535 }),
    'zero width': makePng({ width: 0 }),
    'a colour type and depth that do not go together': makePng({ colour: 2, depth: 4 }),
    'a palette image without a palette': makePng({ colour: 3 }),
    'no image data': Buffer.concat([PNG.subarray(0, 33), chunk('IEND', Buffer.alloc(0))]),
    'text': Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'.repeat(3)),
  }
  for (const [why, bytes] of Object.entries(refused)) assert.equal(validatePng(bytes), null, why)
  assert.deepEqual(validatePng(makePng({ colour: 3, depth: 8, plte: true })), { width: 1, height: 1 })
})

test('a damaged or oversized picture is not listed and is not served', async () => {
  const { dir, state } = await sample()
  writeFileSync(join(state, 'screenshot-prefix.png'), Buffer.concat([PNG.subarray(0, 33), Buffer.alloc(200)]))
  writeFileSync(join(state, 'screenshot-huge.png'), makePng({ width: 30000, height: 30000 }))
  writeFileSync(join(state, 'screenshot-ok.png'), makePng({ width: 1920, height: 1080 }))
  const { dash } = await start(dir)
  const c = await getJson(dash, '/api/check')
  assert.deepEqual(c.shots.map(s => s.label), ['screenshot-ok', 'screenshot'])
  assert.deepEqual(c.shots.map(s => [s.width, s.height]), [[1920, 1080], [1, 1]])
  assert.equal((await request(dash, '/img/shot-2')).status, 404)
})

// ---- 4. PASS never hides an error

test('the one error is the 301st finding: the counts are for all of them and the list says it is cut', async () => {
  const findings = Array.from({ length: 400 }, (_, i) => (i === 300 ? { code: 'E_CONSOLE_ERROR', severity: 'error', message: 'late' } : { code: 'W_LANG_UNDECLARED', message: `w${i}` }))
  const { dir } = await sample({ report: JSON.stringify({ findings }) })
  const { dash } = await start(dir)
  const c = await getJson(dash, '/api/check')
  assert.deepEqual(c.counts, { errors: 1, warnings: 399 })
  assert.equal(c.total, 400)
  assert.equal(c.shown, LIMITS.findingsShown)
  assert.equal(c.findings.length, LIMITS.findingsShown)
  assert.equal(c.truncated, true)
  assert.ok(!c.findings.some(f => f.message === 'late'), 'the error itself is beyond the list')
})

test('every error is counted, not only the ones in the list', async () => {
  const findings = Array.from({ length: 700 }, (_, i) => ({ code: 'E_CONSOLE_ERROR', severity: 'error', message: `e${i}` }))
  const { dir } = await sample({ report: JSON.stringify({ findings }) })
  const { dash } = await start(dir)
  const c = await getJson(dash, '/api/check')
  assert.deepEqual(c.counts, { errors: 700, warnings: 0 })
})

// ---- 5. report and reload states

test('the check data says whether there is no report, or one that is too large, damaged or unreadable', async () => {
  const cases = [
    [null, 'none'],
    ['not json at all', 'damaged'],
    [JSON.stringify({ nothing: 1 }), 'damaged'],
    [JSON.stringify({ findings: [] }), 'ok'],
  ]
  for (const [report, want] of cases) {
    const { dir } = await sample({ report })
    const { dash } = await start(dir)
    const c = await getJson(dash, '/api/check')
    assert.equal(c.report, want, String(report).slice(0, 20))
    assert.equal(c.present, want === 'ok')
  }
  const { dir, state } = await sample({ report: null })
  mkdirSync(join(state, 'report.json'))
  const { dash } = await start(dir)
  assert.equal((await getJson(dash, '/api/check')).report, 'unreadable')
})

test('reload says whether it updated, kept what it had, or failed, and always the time of the data shown', async () => {
  const { dir, state } = await sample()
  const { dash } = await start(dir, { reloadGapMs: 300 })
  const start0 = await getJson(dash, '/api/project')
  assert.ok(start0)
  const kept = await getJson(dash, '/api/reload')
  assert.equal(kept.status, 'kept', 'within the rate limit')
  await new Promise(r => setTimeout(r, 350))
  writeFileSync(join(state, 'report.json'), JSON.stringify({ findings: [] }))
  const updated = await getJson(dash, '/api/reload')
  assert.equal(updated.status, 'updated')
  assert.ok(updated.at > kept.at || updated.at !== kept.at)
  assert.equal((await getJson(dash, '/api/check')).counts.errors, 0)
  await new Promise(r => setTimeout(r, 350))
  const gameJson = readFileSync(join(dir, 'game.json'))
  writeFileSync(join(dir, 'game.json'), '{ broken')
  const failed = await getJson(dash, '/api/reload')
  assert.equal(failed.status, 'failed')
  assert.equal(failed.at, updated.at, 'the time is the time of the data still shown')
  assert.equal((await getJson(dash, '/api/project')).title, 'Hard Test')
  writeFileSync(join(dir, 'game.json'), gameJson)
  const heads = await request(dash, '/api/reload', { method: 'HEAD' })
  assert.equal(heads.status, 200)
})

test('reload calls that arrive together share one run, and the page has a fixed sentence for each outcome', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const answers = await Promise.all(Array.from({ length: 8 }, () => getJson(dash, '/api/reload')))
  assert.ok(answers.every(a => ['updated', 'kept'].includes(a.status)))
  const lang = JSON.parse(readFileSync(new URL('../src/dashboard/web/assets/lang/en.json', import.meta.url), 'utf8')).ui
  for (const key of ['reload.updated', 'reload.kept', 'reload.failed']) assert.match(lang[key], /\{at\}/, key)
  for (const key of ['check.report.none', 'check.report.too-large', 'check.report.damaged', 'check.report.unreadable']) assert.ok(lang[key], key)
  assert.match(lang['check.truncated'], /\{shown\}.*\{total\}/)
})

// ---- 6. words, and the author key as fields

test('the key reaches the page as fixed fields: no sentence, no path, no fingerprint', async () => {
  const { dir } = await sample()
  const keys = temp('keys')
  const keyFolder = join(keys, 'k')
  await createAuthorKey(keyFolder)
  const dash = await startDashboard({ projectDir: dir, keyFolder, doctorOptions: { env: { PATH: '' }, cwd: temp('cwd'), keyFolder }, reloadGapMs: 0 })
  servers.push(dash)
  const env = await getJson(dash, '/api/environment')
  assert.deepEqual(Object.keys(env.key).sort(), ['backedUp', 'backedUpAt', 'permissions', 'present', 'protected', 'readable'])
  assert.equal(env.key.present, true)
  assert.equal(env.key.backedUp, false)
  assert.ok(['ok', 'open', 'unknown'].includes(env.key.permissions))
  assert.equal(env.lines, undefined)
  for (const path of ['/api/project', '/api/environment', '/api/mat', '/api/check']) {
    const text = (await request(dash, path)).body.toString()
    assert.ok(!text.includes(keyFolder) && !text.includes(keys), `${path} holds the key place`)
    assert.ok(!/author key:|fingerprint|run chmod/i.test(text), path)
  }
  assert.deepEqual(Object.keys((await getJson(dash, '/api/project')).key).sort(), Object.keys(env.key).sort())
})

test('doctor items reach the page as id, status and message only; the hint is a fixed sentence the page picks by id', async () => {
  const { dir } = await sample()
  const doctor = { ok: false, items: [
    { id: 'author-key', status: 'warn', message: `key at ${tmpdir()}/secret/key.pem found`, next: 'Ask the person to run `mpstudio keygen` in a terminal of their own; an agent cannot.' },
    { id: 'browser', status: 'fail', message: 'none', next: 'Ask the agent to install something' },
  ] }
  const { dash } = await start(dir, { doctor })
  const text = (await request(dash, '/api/environment')).body.toString()
  const env = JSON.parse(text)
  for (const i of env.items) assert.deepEqual(Object.keys(i).sort(), ['id', 'message', 'status'])
  assert.ok(!/Ask the person|an agent cannot|Ask the agent/.test(text))
  assert.ok(!text.includes(`${tmpdir()}/secret`))
  const lang = JSON.parse(readFileSync(new URL('../src/dashboard/web/assets/lang/en.json', import.meta.url), 'utf8'))
  for (const id of ['node', 'browser', 'godot', 'godot-templates', 'ffmpeg', 'on-path', 'author-key', 'author-key-backup', 'writable']) {
    assert.ok(lang.doctor[id], `a sentence for ${id}`)
    assert.ok(!/\bagent\b/i.test(lang.doctor[id]), id)
  }
})

test('the page and docs claim only what the code shows about the terminal check and who can see the token', () => {
  const lang = readFileSync(new URL('../src/dashboard/web/assets/lang/en.json', import.meta.url), 'utf8')
  assert.ok(!/An agent cannot run them/.test(lang))
  assert.ok(!/only in the address printed/.test(lang))
  assert.ok(!/cannot[^.]*open a network listener/.test(lang))
  assert.ok(!/It starts only from a terminal you are sitting at/.test(lang))
  assert.match(lang, /accident/i)
  assert.match(lang, /Any program that runs as your user, or that controls your browser, can see it/)
  const doc = readFileSync(new URL('../docs/security.md', import.meta.url), 'utf8')
  const paragraph = doc.split('\n').find(l => l.startsWith('- **The local dashboard**'))
  assert.ok(paragraph)
  assert.match(paragraph, /same user|runs as your user|runs as you/i)
  assert.match(paragraph, /accident/i)
  assert.match(paragraph, /memory/i)
  assert.ok(!/only a person/i.test(paragraph))
})

// ---- 7. HTTP boundary

test('an address longer than the limit is refused with 414 before anything else is looked at', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const pad = (n) => `/api/project?${'a'.repeat(n - '/api/project?'.length)}`
  assert.equal(pad(MAX_URL_LENGTH).length, MAX_URL_LENGTH)
  assert.equal((await request(dash, pad(MAX_URL_LENGTH))).status, 200)
  for (const path of [pad(MAX_URL_LENGTH + 1), `/${'a'.repeat(5000)}`, `/img/shot-0?${'b'.repeat(4000)}`]) {
    assert.equal((await request(dash, path)).status, 414, path.slice(0, 30))
    assert.equal((await request(dash, path, { token: null })).status, 414)
    assert.equal((await request(dash, path, { method: 'HEAD' })).status, 414)
  }
  const huge = await request(dash, `/${'a'.repeat(20000)}`)
  assert.ok([414, 431].includes(huge.status), String(huge.status))
})

test('the Host is checked before the method, and name tricks do not pass', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const host of [`localhost:${dash.port}`, `127.0.0.1.nip.io:${dash.port}`, `127.1:${dash.port}`, `0x7f.1:${dash.port}`, `2130706433:${dash.port}`, `[::ffff:127.0.0.1]:${dash.port}`, `127.0.0.1:${dash.port}.evil.example`, `evil.example@127.0.0.1:${dash.port}`]) {
    for (const method of ['GET', 'HEAD', 'POST', 'OPTIONS']) assert.equal((await request(dash, '/api/project', { method, host })).status, 403, `${method} ${host}`)
  }
})

test('Origin: null and a same-site other-port origin are refused even on OPTIONS and with a good token; no source header at all is fine for a person with the token', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const origin of ['null', `http://127.0.0.1:${dash.port + 1}`, `http://localhost:${dash.port}`]) {
    for (const method of ['GET', 'HEAD', 'OPTIONS', 'POST']) assert.equal((await request(dash, '/api/project', { method, headers: { origin } })).status, 403, `${method} ${origin}`)
  }
  assert.equal((await request(dash, '/api/project')).status, 200, 'no Origin, no Fetch Metadata')
  assert.equal((await request(dash, '/api/project', { token: null })).status, 401)
  assert.equal((await request(dash, '/api/project', { headers: { 'sec-fetch-site': 'same-site' } })).status, 403)
  assert.equal((await request(dash, '/api/project', { headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'iframe' } })).status, 403)
  assert.equal((await request(dash, '/img/shot-0', { headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' } })).status, 403)
})

test('the token authorises only from its header: not from the address, a cookie, or another header', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const extra of [{ path: `/api/project?token=${dash.token}` }, { path: `/api/project?${TOKEN_HEADER}=${dash.token}`, } , { path: '/api/project', headers: { cookie: `${TOKEN_HEADER}=${dash.token}`, authorization: `Bearer ${dash.token}`, 'x-token': dash.token } }]) {
    assert.equal((await request(dash, extra.path, { token: null, headers: extra.headers })).status, 401, extra.path)
  }
  assert.equal((await request(dash, `/api/project?x=1#frag`)).status, 200)
})

test('encodings, repeated slashes and dot segments never reach a private route', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const tries = ['/api%2Fproject', '/api/%70roject', '/%61pi/project', '//api/project', '/api//project', '///', '/api/project/', '/API/project', '/api/project;a=1', '/api/project%00', '/api/project%2e', '/api/./project', '/api/x/../project', '/img/shot-%30', '/img//shot-0', '/img/shot-0/', '/img/SHOT-0', '/img/shot-00000', '/api/reload/', '/api/%72eload', '/assets/%61pp.js', '/assets//app.js', '/./assets/app.js', '/assets/../index.html', '/%2e%2e/']
  for (const path of tries) {
    const r = await request(dash, path)
    assert.ok([400, 404].includes(r.status), `${path} gave ${r.status}`)
  }
  assert.equal((await request(dash, '/api/project?a=%2e%2e')).status, 200, 'a query is only ignored')
})

test('an old token is useless after the dashboard is stopped and started again', async () => {
  const { dir } = await sample()
  const first = await start(dir)
  const old = first.dash.token
  await first.dash.close()
  const { dash } = await start(dir)
  assert.notEqual(dash.token, old)
  assert.equal((await request(dash, '/api/project', { token: old })).status, 401)
  assert.equal((await request(dash, '/api/reload', { token: old })).status, 401)
  assert.equal((await request(dash, '/img/shot-0', { token: old })).status, 401)
})

test('every response, including a refusal, sends the same hardening headers', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const want = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin', 'x-frame-options': 'DENY' }
  for (const [path, opts] of [['/', {}], ['/api/project', {}], ['/api/project', { token: null }], ['/nope', {}], [`/${'a'.repeat(3000)}`, {}], ['/api/project', { method: 'POST' }], ['/api/project', { host: 'evil.example' }], ['/img/shot-0', {}]]) {
    const r = await request(dash, path, opts)
    for (const [k, v] of Object.entries(want)) assert.equal(r.headers[k], v, `${k} on ${path} ${r.status}`)
    assert.match(r.headers['permissions-policy'], /camera=\(\)/)
  }
})

// ---- the token goes nowhere but the address printed for the person

const PTY = `
import os, pty, select, signal, sys, time
pid, fd = pty.fork()
if pid == 0:
    os.execv(sys.argv[1], [sys.argv[1], sys.argv[2], 'dashboard', sys.argv[3], '--key-dir', sys.argv[4]])
def drain(until, limit):
    out = b''
    end = time.time() + limit
    while time.time() < end:
        r, _, _ = select.select([fd], [], [], 0.2)
        if r:
            try:
                data = os.read(fd, 4096)
            except OSError:
                break
            if not data:
                break
            out += data
            if until and until in out:
                break
    return out
first = drain(b'Ctrl+C', 20)
sys.stdout.write(first.decode('utf8', 'replace') + '\\n@@READY@@\\n')
sys.stdout.flush()
sys.stdin.readline()
os.kill(pid, signal.SIGINT)
rest = drain(None, 3)
sys.stdout.write(rest.decode('utf8', 'replace') + '\\n@@DONE@@\\n')
`

test('in a real terminal the token is printed once, in one line for the person, and in no other line', { skip: spawnSync('python3', ['-c', 'import pty']).status !== 0 && 'no python3 pty' }, async () => {
  const { dir } = await sample()
  const keys = temp('keys')
  const child = spawn('python3', ['-I', '-c', PTY, process.execPath, CLI, dir, join(keys, 'k')], { env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', c => { out += c })
  await within(new Promise((ok) => { const t = setInterval(() => { if (out.includes('@@READY@@')) { clearInterval(t); ok() } }, 50) }), 25000, 'the dashboard command printing its address')
  const lines = out.split(/\r?\n/)
  const url = lines.find(l => /127\.0\.0\.1:\d+\/#t=/.test(l))
  assert.ok(url, out)
  const token = /#t=([A-Za-z0-9_-]+)/.exec(url)[1]
  const port = /127\.0\.0\.1:(\d+)/.exec(url)[1]
  assert.equal(lines.filter(l => l.includes(token)).length, 1, 'the token is in exactly one printed line')
  const dash = { port: Number(port), token }
  const r = await request(dash, '/api/project')
  assert.equal(r.status, 200)
  child.stdin.write('stop\n')
  await within(new Promise((ok) => { child.on('close', ok) }), 10000, 'the command stopping')
  const all = out.split('@@READY@@').join('')
  assert.equal(all.split(token).length - 1, 1, 'the token is printed once in the whole session, also after Ctrl+C')
  await assert.rejects(request(dash, '/api/project'))
})

test('in a real browser: no request carries a Referer or the token, and a 401 text tells a person what to do', { skip: !chrome && 'no browser' }, async () => {
  const { chromium } = await import('playwright-core')
  const findings = Array.from({ length: 400 }, (_, i) => (i === 300 ? { code: 'E_CONSOLE_ERROR', severity: 'error', message: 'late' } : { code: 'W_LANG_UNDECLARED', message: `w${i}` }))
  const { dir, state } = await sample({ report: JSON.stringify({ findings }) })
  for (let i = 0; i < 6; i++) writeFileSync(join(state, `screenshot-${i}.png`), makePng({ width: 640, height: 360, idat: 1000, seed: i + 1 }))
  const { dash } = await start(dir)
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
  try {
    const page = await (await browser.newContext()).newPage()
    const seen = []
    page.on('request', r => seen.push({ url: r.url(), referer: r.headers().referer, token: r.headers()[TOKEN_HEADER] }))
    await page.goto(dash.url)
    await page.waitForSelector('main h2')
    await page.click('#nav a[data-view="check"]')
    await page.waitForSelector('.finding')
    const summary = await page.locator('main .badge').first().textContent()
    assert.match(summary, /^FAIL: 1 errors, 399 warnings/)
    assert.match(await page.locator('main').textContent(), /Showing the first 300 of 400 findings/)
    await page.waitForFunction(() => document.querySelectorAll('.shots canvas').length >= 1)
    await page.click('#reload')
    await page.waitForFunction(() => /Updated|Kept|failed/.test(document.getElementById('status').textContent))
    assert.ok(seen.length > 5)
    for (const r of seen) {
      assert.ok(!r.referer, r.url)
      assert.ok(!r.url.includes(dash.token), r.url)
      assert.ok(r.url.startsWith(dash.origin), r.url)
    }
    assert.ok(seen.some(r => r.token === dash.token), 'the header is used')
  } finally {
    await browser.close()
  }
})
