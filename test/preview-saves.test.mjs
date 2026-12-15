// The preview's MotionPad.storage: the store under the state folder, the server's POST route and
// its guards, `clean --saves`, and a real page that saves, reloads and reads back.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { answerStorage, clearSaves, MAX_REQUEST_BYTES, SAVE_LIMITS, SAVES_ROUTE, savesFile } from '../src/core/preview-saves.js'
import { startGameServer } from '../src/core/server.js'
import { startPreview } from '../src/core/workflow.js'
import { chrome, run } from './helpers.mjs'

const stateDir = () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'mpstudio-saves-')), 'state')
  mkdirSync(dir, { mode: 0o700 })
  return dir
}
const project = () => mkdtempSync(join(tmpdir(), 'mpstudio-saves-project-'))
let nextId = 0
const ask = (game, folder, op, extra = {}) => answerStorage(game, { t: 'storage', id: ++nextId, op, ...extra }, { folder, projectDir: project() })
const strip = ({ t, id, ...rest }) => rest

test('saves: set, get, keys, remove and clear keep one file per game in the state folder, mode 0600', async () => {
  const folder = stateDir()
  assert.deepEqual(strip(await ask('one', folder, 'get', { key: 'best' })), { ok: true })
  assert.deepEqual(strip(await ask('one', folder, 'keys')), { ok: true, keys: [] })
  assert.deepEqual(strip(await ask('one', folder, 'set', { key: 'best', value: '{"score":3}' })), { ok: true })
  assert.deepEqual(strip(await ask('one', folder, 'set', { key: '__proto__', value: 'null' })), { ok: true })
  assert.deepEqual(strip(await ask('two', folder, 'set', { key: 'best', value: '"other game"' })), { ok: true })
  assert.deepEqual(strip(await ask('one', folder, 'get', { key: 'best' })), { ok: true, value: '{"score":3}' })
  assert.deepEqual(strip(await ask('one', folder, 'get', { key: '__proto__' })), { ok: true, value: 'null' })
  assert.deepEqual(strip(await ask('one', folder, 'keys')), { ok: true, keys: ['best', '__proto__'] })
  assert.deepEqual(strip(await ask('two', folder, 'get', { key: 'best' })), { ok: true, value: '"other game"' })
  if (process.platform !== 'win32') assert.equal(statSync(savesFile('one', folder)).mode & 0o777, 0o600)
  assert.deepEqual(strip(await ask('one', folder, 'remove', { key: 'best' })), { ok: true })
  assert.deepEqual(strip(await ask('one', folder, 'remove', { key: 'best' })), { ok: true })
  assert.deepEqual(strip(await ask('one', folder, 'keys')), { ok: true, keys: ['__proto__'] })
  assert.deepEqual(strip(await ask('one', folder, 'clear')), { ok: true })
  assert.equal(existsSync(savesFile('one', folder)), false)
  assert.deepEqual(strip(await ask('two', folder, 'keys')), { ok: true, keys: ['best'] })
})

test('saves: the key and value are checked again, and a request that is not a storage request is null', async () => {
  const folder = stateDir()
  for (const key of ['', 'a b', 'x'.repeat(65), 5, null]) assert.deepEqual(strip(await ask('g', folder, 'get', { key })), { ok: false, error: 'InvalidKey' }, String(key))
  for (const value of ['not json', '', 5, null, JSON.stringify('x'.repeat(SAVE_LIMITS.valueBytes - 1))]) {
    assert.deepEqual(strip(await ask('g', folder, 'set', { key: 'k', value })), { ok: false, error: 'InvalidValue' }, String(value).slice(0, 20))
  }
  assert.deepEqual(strip(await ask('g', folder, 'set', { key: 'k', value: JSON.stringify('x'.repeat(SAVE_LIMITS.valueBytes - 2)) })), { ok: true })
  for (const bad of [null, [], 'x', { t: 'storage', id: 1, op: 'drop' }, { t: 'config', id: 1, op: 'keys' }, { t: 'storage', id: 0, op: 'keys' },
    { t: 'storage', id: 1.5, op: 'keys' }, { t: 'storage', id: 1, op: 'get' }, { t: 'storage', id: 1, op: 'keys', key: 'k' }, { t: 'storage', id: 1, op: 'set', key: 'k' },
    { t: 'storage', id: 1, op: 'get', key: 'k', value: '1' }]) {
    assert.equal(await answerStorage('g', bad, { folder }), null, JSON.stringify(bad))
  }
})

test('saves: 1 MiB of keys and JSON text and 256 keys per game; over that QuotaExceeded and nothing is written', async () => {
  const folder = stateDir()
  // 16 values of 65536 bytes with 2-byte keys come to 1 MiB + 32: the 16th does not fit.
  const big = JSON.stringify('x'.repeat(SAVE_LIMITS.valueBytes - 2))
  for (let i = 0; i < 15; i++) assert.equal((await ask('q', folder, 'set', { key: `k${i.toString(16)}`, value: big })).ok, true)
  const before = readFileSync(savesFile('q', folder))
  assert.deepEqual(strip(await ask('q', folder, 'set', { key: 'kf', value: big })), { ok: false, error: 'QuotaExceeded' })
  assert.deepEqual(readFileSync(savesFile('q', folder)), before)
  // Replacing a value counts the new one instead of the old: the total stays as it was.
  assert.equal((await ask('q', folder, 'set', { key: 'k0', value: big })).ok, true)
  const room = SAVE_LIMITS.totalBytes - 15 * (2 + SAVE_LIMITS.valueBytes)
  assert.equal((await ask('q', folder, 'set', { key: 'kf', value: '1'.repeat(room - 2) })).ok, true)
  assert.deepEqual(strip(await ask('q', folder, 'set', { key: 'kg', value: '1' })), { ok: false, error: 'QuotaExceeded' })

  const many = stateDir()
  for (let i = 0; i < SAVE_LIMITS.keys; i++) assert.equal((await ask('n', many, 'set', { key: `k${i}`, value: '1' })).ok, true)
  assert.deepEqual(strip(await ask('n', many, 'set', { key: 'one-more', value: '1' })), { ok: false, error: 'QuotaExceeded' })
  assert.equal((await ask('n', many, 'set', { key: 'k0', value: '2' })).ok, true)
})

test('saves: a damaged file is Failed and left as it is; clearSaves removes it', async () => {
  const folder = stateDir()
  writeFileSync(savesFile('d', folder), '{"format":"something else"}')
  assert.deepEqual(strip(await ask('d', folder, 'get', { key: 'k' })), { ok: false, error: 'Failed' })
  assert.deepEqual(strip(await ask('d', folder, 'set', { key: 'k', value: '1' })), { ok: false, error: 'Failed' })
  assert.equal(readFileSync(savesFile('d', folder), 'utf8'), '{"format":"something else"}')
  assert.deepEqual(await clearSaves('d', { folder }), { removed: true, file: savesFile('d', folder) })
  assert.deepEqual(await clearSaves('d', { folder }), { removed: false, file: savesFile('d', folder) })
  assert.deepEqual(strip(await ask('d', folder, 'keys')), { ok: true, keys: [] })
})

test('saves: a state folder inside the project is refused', async () => {
  const dir = project()
  writeFileSync(join(dir, 'game.json'), '{}')
  mkdirSync(join(dir, 'state'), { mode: 0o700 })
  const r = await answerStorage('g', { t: 'storage', id: 1, op: 'set', key: 'k', value: '1' }, { folder: join(dir, 'state'), projectDir: dir })
  assert.deepEqual(strip(r), { ok: false, error: 'Failed' })
  assert.equal(existsSync(savesFile('g', join(dir, 'state'))), false)
})

function post(served, { path = SAVES_ROUTE, headers = {}, body = '' } = {}) {
  const { port } = served.server.address()
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method: 'POST', headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.end(body)
  })
}

test('server: the storage route answers only the page\'s own origin with a JSON body, and the boot names it', async () => {
  const folder = stateDir()
  const storage = (m) => answerStorage('srv', m, { folder })
  const served = await startGameServer({ source: async () => Buffer.from('<html><head></head></html>'), manifest: async () => Buffer.from('{}'), storage })
  const plain = await startGameServer({ source: async () => Buffer.from('<html><head></head></html>'), manifest: async () => Buffer.from('{}') })
  try {
    const own = served.origin
    const json = { origin: own, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'same-origin', 'sec-fetch-dest': 'empty' }
    const body = JSON.stringify({ t: 'storage', id: 1, op: 'set', key: 'k', value: '[1]' })
    const ok = await post(served, { headers: json, body })
    assert.equal(ok.status, 200)
    assert.deepEqual(JSON.parse(ok.text), { t: 'storageResult', id: 1, ok: true })
    assert.match(ok.headers['content-security-policy'], /default-src 'self'/)
    assert.equal(ok.headers['cache-control'], 'no-store')
    const refused = [
      [{ ...json, origin: undefined }, 403],
      [{ ...json, origin: 'http://localhost:1' }, 403],
      [{ ...json, origin: own.replace('127.0.0.1', 'localhost') }, 403],
      [{ ...json, 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }, 403],
      [{ ...json, 'sec-fetch-site': 'cross-site' }, 403],
      [{ ...json, 'sec-fetch-site': 'none' }, 403],
      [{ ...json, 'content-type': 'text/plain' }, 415],
      [{ ...json, 'content-type': 'application/x-www-form-urlencoded' }, 415],
    ]
    for (const [headers, status] of refused) {
      for (const k of Object.keys(headers)) if (headers[k] === undefined) delete headers[k]
      assert.equal((await post(served, { headers, body: JSON.stringify({ t: 'storage', id: 2, op: 'clear' }) })).status, status, JSON.stringify(headers))
    }
    assert.equal((await post(served, { headers: { ...json, host: 'evil.example' }, body })).status, 403)
    assert.equal((await post(served, { headers: json, body: 'not json' })).status, 400)
    assert.equal((await post(served, { headers: json, body: '{"t":"storage","id":3,"op":"drop"}' })).status, 400)
    assert.equal((await post(served, { headers: json, body: 'x'.repeat(MAX_REQUEST_BYTES + 1) })).status, 413)
    assert.equal((await post(served, { path: '/index.html', headers: json, body })).status, 405)
    assert.equal((await post(plain, { headers: { ...json, origin: plain.origin }, body })).status, 405)
    // Nothing a refused request carried was written: the one key is the first request's.
    assert.deepEqual(strip(await answerStorage('srv', { t: 'storage', id: 9, op: 'keys' }, { folder })), { ok: true, keys: ['k'] })

    // Clearing from outside (clean --saves) takes effect on the running server: nothing is kept in memory.
    await clearSaves('srv', { folder })
    const after = await post(served, { headers: json, body: JSON.stringify({ t: 'storage', id: 10, op: 'get', key: 'k' }) })
    assert.deepEqual(JSON.parse(after.text), { t: 'storageResult', id: 10, ok: true })

    const boot = async (s) => (await fetch(`${s.origin}/__motionpad/runtime.js`)).text()
    assert.match(await boot(served), /^window\.__mpBoot=\{[^\n]*"storage":\{"url":"\/__motionpad\/storage"\}\};\n/)
    assert.doesNotMatch((await boot(plain)).split('\n')[0], /storage/)
  } finally {
    await served.close()
    await plain.close()
  }
})

function gameProject(js) {
  const dir = project()
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id: 'saver', title: 'Saver', version: '0.1.0', entry: 'index.html' }))
  writeFileSync(join(dir, 'dist', 'index.html'), `<!doctype html>\n<html><head><meta charset="utf-8"><title>s</title></head><body><script src="main.js"></script></body></html>`)
  writeFileSync(join(dir, 'dist', 'main.js'), js)
  return dir
}

test('mpstudio clean --saves removes only the preview saved data of the game', async () => {
  const dir = gameProject('')
  const keys = mkdtempSync(join(tmpdir(), 'mpstudio-saves-key-'))
  const folder = stateDir()
  await answerStorage('saver', { t: 'storage', id: 1, op: 'set', key: 'k', value: '1' }, { folder })
  const r = run(['clean', dir, '--saves'], { MPSTUDIO_KEY_DIR: keys, MPSTUDIO_STATE_DIR: folder })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /removed the preview's saved data of saver/)
  assert.equal(existsSync(savesFile('saver', folder)), false)
  assert.equal(existsSync(join(dir, 'dist', 'index.html')), true)
  const again = run(['clean', dir, '--saves'], { MPSTUDIO_KEY_DIR: keys, MPSTUDIO_STATE_DIR: folder })
  assert.match(again.stdout, /no preview saved data for saver/)
})

test('in a real browser: a preview page saves, reloads and reads back, hits QuotaExceeded, and another origin cannot post', { skip: !chrome && 'no browser', timeout: 120000 }, async () => {
  const folder = stateDir()
  const dir = gameProject(`window.__saves = (async () => {
  const s = MotionPad.storage
  const out = { available: s.available, before: await s.get('best') }
  await s.set('best', { score: (out.before?.score ?? 0) + 1 })
  out.after = await s.get('best')
  out.keys = await s.keys()
  return out
})()
window.__fill = async () => {
  const big = 'x'.repeat(65534)
  const names = []
  for (let i = 0; i < 20; i++) {
    try { await MotionPad.storage.set('big' + i, big) } catch (e) { names.push(e.name); break }
  }
  return names
}`)
  const { served } = await startPreview(dir, { stateFolder: folder })
  const other = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>other</title>') })
  await new Promise((ok) => other.listen(0, '127.0.0.1', ok))
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
  try {
    const page = await (await browser.newContext()).newPage()
    await page.goto(served.url)
    const first = JSON.parse(await page.evaluate(() => window.__saves.then((o) => JSON.stringify(o))))
    assert.deepEqual(first, { available: true, after: { score: 1 }, keys: ['best'] })
    await page.reload()
    const second = JSON.parse(await page.evaluate(() => window.__saves.then((o) => JSON.stringify(o))))
    assert.deepEqual(second, { available: true, before: { score: 1 }, after: { score: 2 }, keys: ['best'] })
    assert.equal(JSON.parse(readFileSync(savesFile('saver', folder), 'utf8')).data.best, '{"score":2}')
    assert.deepEqual(await page.evaluate(() => window.__fill()), ['QuotaExceeded'])

    const before = readFileSync(savesFile('saver', folder))
    await page.goto(`http://127.0.0.1:${other.address().port}/`)
    const attempts = await page.evaluate(async (target) => {
      const body = JSON.stringify({ t: 'storage', id: 1, op: 'clear' })
      const tries = [
        () => fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }),
        () => fetch(target, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body }),
        () => fetch(target, { method: 'POST', mode: 'no-cors', body: new Blob([body], { type: 'application/json' }) }),
      ]
      const out = []
      for (const t of tries) out.push(await t().then((r) => `answered ${r.type} ${r.status}`, (e) => e.name))
      return out
    }, `${served.origin}${SAVES_ROUTE}`)
    assert.equal(attempts[0], 'TypeError')
    assert.deepEqual(readFileSync(savesFile('saver', folder)), before, `another origin changed the saves: ${attempts.join(', ')}`)
  } finally {
    await browser.close()
    await served.close()
    await new Promise((ok) => other.close(ok))
  }
})
