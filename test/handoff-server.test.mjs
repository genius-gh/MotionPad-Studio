import assert from 'node:assert/strict'
import net from 'node:net'
import { after, test } from 'node:test'
import { SERVICE, startHandoff } from '../src/handoff/server.js'
import { openInBrowser } from '../src/handoff/open.js'
import { answer, chrome, request } from './helpers.mjs'

const SECRET = 'correct horse BATTERY staple 9'
const opened = []
const servers = []
const opener = (url, o) => { opened.push([url, o]); return { opened: false } }

async function start(options) {
  const handoff = await startHandoff({ opener, openBrowser: false, ...options })
  servers.push(handoff)
  return handoff
}
const passphrase = (verify, extra = {}) => start({ model: { kind: 'passphrase', summary: { title: 'Game', id: 'id', version: '1.0.0', files: 3, sizeBytes: 3000, tags: [], notes: [] } }, verify, ...extra })
const scan = ({ model, ...rest } = {}) => start({ model: { kind: 'scan', url: 'http://127.0.0.1:9/p/code', code: 'ABCD', status: 'waiting', ...model }, ...rest })
const state = async (h) => JSON.parse((await request(h, { path: '/api/state', token: true })).text)
const listening = (port) => new Promise((ok) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); ok(true) }); s.on('error', () => ok(false)) })

after(async () => { for (const h of servers) await h.close() })

test('the address carries the token in the fragment and the server binds loopback only', async () => {
  const h = await scan()
  assert.equal(h.url, `http://127.0.0.1:${h.port}/#t=${h.token}`)
  assert.equal(h.origin, `http://127.0.0.1:${h.port}`)
  assert.equal(opened.length, 1)
  assert.equal(opened[0][0], h.url)
  const page = await request(h, { path: '/' })
  assert.equal(page.status, 200)
  assert.match(page.headers['content-security-policy'], /script-src 'self'/)
  assert.doesNotMatch(page.text, /<script>|style=/)
  assert.equal(page.headers['x-frame-options'], 'DENY')
})

test('state and answer need the token', async () => {
  const h = await passphrase(async () => true)
  assert.equal((await request(h, { path: '/api/state' })).status, 401)
  assert.equal((await request(h, { path: '/api/state', headers: { 'x-handoff-token': 'wrong' } })).status, 401)
  assert.equal((await request(h, { method: 'POST', path: '/api/answer', headers: { 'content-type': 'application/json', origin: h.origin }, body: '{"cancel":true}' })).status, 401)
  assert.equal((await request(h, { method: 'POST', path: '/api/answer', headers: { 'content-type': 'application/json', origin: h.origin, 'x-handoff-token': 'wrong' }, body: '{"cancel":true}' })).status, 401)
  assert.equal((await state(h)).outcome, null)
})

test('a foreign, cross-site or missing origin is refused on POST; a wrong host on everything', async () => {
  const h = await passphrase(async () => true)
  const post = (headers) => request(h, { method: 'POST', path: '/api/answer', token: true, headers: { 'content-type': 'application/json', ...headers }, body: '{"cancel":true}' })
  assert.equal((await post({ origin: 'http://evil.example' })).status, 403)
  assert.equal((await post({ origin: 'null' })).status, 403)
  assert.equal((await post({})).status, 403)
  assert.equal((await post({ 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await post({ origin: h.origin, 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await post({ 'sec-fetch-site': 'same-site' })).status, 403)
  assert.equal((await request(h, { path: '/api/state', token: true, headers: { origin: 'http://evil.example' } })).status, 403)
  assert.equal((await request(h, { path: '/api/state', token: true, headers: { 'sec-fetch-site': 'cross-site' } })).status, 403)
  assert.equal((await request(h, { path: '/api/state', token: true, host: 'evil.example' })).status, 403)
  assert.equal((await request(h, { path: '/', host: `localhost:${h.port}` })).status, 403)
  assert.equal((await state(h)).outcome, null)
  // the page's own kind of request still works, with Fetch Metadata alone
  assert.equal((await post({ 'sec-fetch-site': 'same-origin' })).status, 200)
})

test('POST rules: only /api/answer, only JSON, 4 KiB cap, no other method', async () => {
  const h = await passphrase(async () => true)
  const post = (extra) => request(h, { method: 'POST', path: '/api/answer', token: true, headers: { origin: h.origin, ...extra.headers }, body: extra.body })
  assert.equal((await request(h, { method: 'POST', path: '/', token: true, headers: { origin: h.origin, 'content-type': 'application/json' }, body: '{}' })).status, 405)
  assert.equal((await post({ headers: { 'content-type': 'text/plain' }, body: '{"cancel":true}' })).status, 415)
  assert.equal((await post({ headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'cancel=true' })).status, 415)
  assert.equal((await post({ headers: { 'content-type': 'application/json' }, body: '{nope' })).status, 400)
  assert.equal((await post({ headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passphrase: 'x'.repeat(5000) }) })).status, 413)
  assert.equal((await post({ headers: { 'content-type': 'application/json' }, body: '[]' })).status, 400)
  assert.equal((await post({ headers: { 'content-type': 'application/json' }, body: '{"passphrase":"a","extra":1}' })).status, 400)
  assert.equal((await request(h, { method: 'PUT', path: '/api/answer', token: true, headers: { origin: h.origin } })).status, 405)
  assert.equal((await request(h, { method: 'DELETE', path: '/' })).status, 405)
  assert.equal((await request(h, { path: '/' + 'a'.repeat(3000) })).status, 414)
  assert.equal((await state(h)).outcome, null)
})

test('no project or system file is ever served', async () => {
  const h = await scan()
  for (const path of ['/package.json', '/src/handoff/server.js', '/../package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/etc/passwd', '/assets/../server.js', '/game.json', '/assets/', '/server.js', '/web/index.html']) {
    const r = await request(h, { path })
    assert.equal(r.status, 404, path)
    assert.doesNotMatch(r.text, /"name"|import /, path)
  }
})

test('passphrase: happy path; the secret is in no response, no state and not in done', async () => {
  const seen = []
  const h = await passphrase(async (p) => { seen.push(p); return p === SECRET })
  const wrong = await answer(h, { passphrase: 'nope' })
  assert.deepEqual(JSON.parse(wrong.text), { ok: false, error: 'wrong', attemptsLeft: 2 })
  const mid = await state(h)
  assert.equal(mid.error, 'wrong')
  assert.equal(mid.attemptsLeft, 2)
  const good = await answer(h, { passphrase: SECRET })
  assert.equal(good.status, 200)
  assert.deepEqual(JSON.parse(good.text), { ok: true })
  const result = await h.done
  assert.deepEqual(result, { outcome: 'answered' })
  assert.deepEqual(seen, ['nope', SECRET])
  for (const text of [wrong.text, good.text, JSON.stringify(result), JSON.stringify(await state(h).catch(() => ({})))]) assert.ok(!text.includes(SECRET) && !text.includes('nope'))
  assert.equal((await answer(h, { cancel: true }).catch(() => ({ status: 0 }))).status === 200, false)
})

test('passphrase: three wrong tries cancel with too-many-attempts', async () => {
  let calls = 0
  const h = await passphrase(async () => { calls++; return false })
  assert.equal(JSON.parse((await answer(h, { passphrase: 'a' })).text).attemptsLeft, 2)
  assert.equal(JSON.parse((await answer(h, { passphrase: 'b' })).text).attemptsLeft, 1)
  assert.equal(JSON.parse((await answer(h, { passphrase: 'c' })).text).error, 'too-many-attempts')
  assert.deepEqual(await h.done, { outcome: 'cancelled', reason: 'too-many-attempts' })
  assert.equal(calls, 3)
})

test('passphrase: cancel, too-long, and a verify that throws', async () => {
  const h = await passphrase(async () => { throw new Error(`disk ${SECRET}`) })
  const long = await answer(h, { passphrase: 'é'.repeat(513) })
  assert.equal(long.status, 400)
  assert.equal(JSON.parse(long.text).error, 'too-long')
  const broken = await answer(h, { passphrase: 'abc' })
  assert.equal(broken.status, 500)
  assert.ok(!broken.text.includes(SECRET) && !broken.text.includes('disk'))
  assert.equal((await state(h)).attemptsLeft, 3)
  await answer(h, { cancel: true })
  assert.deepEqual(await h.done, { outcome: 'cancelled', reason: 'cancelled-by-person' })
  assert.equal((await answer(h, { passphrase: 'x' }).catch(() => ({ status: 409 }))).status === 200, false)
})

test('a passphrase page needs verify, and a model of an unknown kind is refused', async () => {
  await assert.rejects(startHandoff({ model: { kind: 'passphrase', summary: {} }, opener }), /verify/)
  await assert.rejects(startHandoff({ model: { kind: 'other' }, opener }), /kind/)
  await assert.rejects(startHandoff({ model: { kind: 'scan', status: 'weird', url: 'x' }, opener }), /status/)
})

test('idle timeout resolves timeout and closes the listener', async () => {
  const h = await passphrase(async () => true, { timeoutMs: 80 })
  assert.deepEqual(await h.done, { outcome: 'timeout' })
  await new Promise((r) => setTimeout(r, 50))
  assert.equal(await listening(h.port), false)
})

test('close resolves closed and frees the port', async () => {
  const h = await scan()
  await h.close()
  assert.deepEqual(await h.done, { outcome: 'closed' })
  assert.equal(await listening(h.port), false)
})

test('the secret never reaches stdout or stderr', async () => {
  const written = []
  const out = process.stdout.write
  const err = process.stderr.write
  process.stdout.write = (c, ...rest) => { written.push(String(c)); return out.call(process.stdout, c, ...rest) }
  process.stderr.write = (c, ...rest) => { written.push(String(c)); return err.call(process.stderr, c, ...rest) }
  try {
    const h = await passphrase(async (p) => p === SECRET)
    await answer(h, { passphrase: 'wrong-one' })
    await answer(h, { passphrase: SECRET })
    await h.done
    await h.close()
  } finally {
    process.stdout.write = out
    process.stderr.write = err
  }
  assert.ok(!written.join('').includes(SECRET))
  assert.ok(!written.join('').includes('wrong-one'))
})

test('scan: an update shows in /api/state, the QR matches the url, and an expired code has none', async () => {
  const h = await scan()
  const first = await state(h)
  assert.equal(first.kind, 'scan')
  assert.equal(first.status, 'waiting')
  assert.equal(first.code, 'ABCD')
  assert.ok(first.qr.size >= 21 && first.qr.d.startsWith('M'))
  assert.equal(h.update({ kind: 'scan', url: 'http://127.0.0.1:9/p/code', code: 'ABCD', status: 'connected' }), true)
  assert.equal((await state(h)).status, 'connected')
  h.update({ kind: 'scan', url: 'http://127.0.0.1:9/p/code', code: 'ABCD', status: 'expired' })
  const last = await state(h)
  assert.equal(last.status, 'expired')
  assert.equal(last.qr, null)
  assert.throws(() => h.update({ kind: 'done', file: 'x' }), /kind/)
})

test('scan: the address choice is validated against the list the server holds', async () => {
  const choices = []
  const h = await scan({ model: { addresses: ['192.0.2.10', '198.51.100.7'] }, onChoice: (c) => choices.push(c) })
  assert.deepEqual((await state(h)).addresses, ['192.0.2.10', '198.51.100.7'])
  for (const bad of [{ choice: 2 }, { choice: -1 }, { choice: 1.5 }, { choice: '1' }, { choice: null }, { address: '203.0.113.9' }, { choice: 0, address: '203.0.113.9' }, {}]) {
    assert.equal((await answer(h, bad)).status, 400, JSON.stringify(bad))
  }
  assert.deepEqual(choices, [])
  assert.equal((await answer(h, { choice: 1 })).status, 200)
  assert.deepEqual(choices, [{ index: 1, address: '198.51.100.7' }])
  assert.equal((await state(h)).outcome, null)
})

test('scan: without onChoice the choice resolves done', async () => {
  const h = await scan({ model: { addresses: ['192.0.2.10', '198.51.100.7'] } })
  await answer(h, { choice: 0 })
  assert.deepEqual(await h.done, { outcome: 'answered', choice: 0, address: '192.0.2.10' })
})

test('done page: the pair button answers pair, and only when the model offers it', async () => {
  const without = await start({ model: { kind: 'done', file: 'game.mpsg', sizeBytes: 10 } })
  assert.equal((await answer(without, { action: 'pair' })).status, 400)
  const withButton = await start({ model: { kind: 'done', file: 'game.mpsg', sizeBytes: 10, canPair: true } })
  assert.deepEqual(await state(withButton), { kind: 'done', file: 'game.mpsg', sizeBytes: 10, canPair: true, pairCommand: null, backupCommand: null, service: SERVICE, outcome: null, reason: null, final: false })
  await answer(withButton, { action: 'pair' })
  assert.deepEqual(await withButton.done, { outcome: 'answered', action: 'pair' })
})

test('model text is cut and control characters removed', async () => {
  const h = await start({ model: { kind: 'done', file: `a\u0000b${'z'.repeat(2000)}` } })
  const s = await state(h)
  assert.ok(s.file.length <= 1000 && !s.file.includes('\u0000'))
})

test('openInBrowser does nothing under MPSTUDIO_NO_OPEN or openBrowser:false, and never throws', async () => {
  const calls = []
  const spawnFn = (...a) => { calls.push(a); return { on() {}, once(event, fn) { if (event === 'spawn') fn() }, unref() {} } }
  const url = 'http://127.0.0.1:5555/#t=abc'
  assert.equal((await openInBrowser(url, { env: { MPSTUDIO_NO_OPEN: '1' }, spawnFn })).opened, false)
  assert.equal((await openInBrowser(url, { env: { MPSTUDIO_NO_OPEN: 'yes' }, spawnFn })).opened, false)
  assert.equal((await openInBrowser(url, { env: {}, openBrowser: false, spawnFn })).opened, false)
  assert.equal(calls.length, 0)
  assert.equal((await openInBrowser(url, { env: { MPSTUDIO_NO_OPEN: '' }, platform: 'darwin', spawnFn })).opened, true)
  assert.deepEqual(calls[0].slice(0, 2), ['open', [url]])
  assert.equal((await openInBrowser(url, { env: {}, platform: 'linux', spawnFn })).opened, true)
  assert.deepEqual(calls[1].slice(0, 2), ['xdg-open', [url]])
  await openInBrowser(url, { env: { SystemRoot: 'C:\\Windows' }, platform: 'win32', spawnFn })
  assert.deepEqual(calls[2][1], ['url.dll,FileProtocolHandler', url])
  assert.equal(calls[2][2].detached, true)
  assert.equal((await openInBrowser('http://127.0.0.1:1/ & calc', { env: {}, spawnFn })).opened, false)
  assert.equal((await openInBrowser(url, { env: {}, spawnFn: () => { throw Object.assign(new Error('x'), { code: 'ENOENT' }) } })).opened, false)
})

test('startHandoff passes the environment to the opener and the default environment is the real one', async () => {
  const h = await start({ model: { kind: 'scan', url: 'http://127.0.0.1:9/', status: 'waiting' }, env: { MPSTUDIO_NO_OPEN: '1' }, openBrowser: true })
  const [, o] = opened.at(-1)
  assert.equal(o.openBrowser, true)
  assert.equal(o.env.MPSTUDIO_NO_OPEN, '1')
  assert.equal(h.update({ kind: 'scan', url: 'http://127.0.0.1:9/', status: 'waiting' }), true)
})

test('in a real browser: type the passphrase, click Sign, the server resolves', { skip: !chrome && 'no browser' }, async () => {
  const { chromium } = await import('playwright-core')
  const verified = []
  const h = await passphrase(async (p) => { verified.push(p); return p === SECRET })
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
  try {
    const context = await browser.newContext({ locale: 'en-US' })
    const page = await context.newPage()
    const failures = []
    page.on('console', (m) => { if (m.type() === 'error') failures.push(m.text()) })
    await page.goto(h.url)
    await page.waitForSelector('input[type=password]')
    assert.ok(!page.url().includes('t='))
    assert.equal(await page.getAttribute('input[type=password]', 'autocomplete'), 'off')
    assert.match(await page.textContent('.facts'), /Game \(id\) 1\.0\.0/)
    await page.fill('input[type=password]', 'not it')
    await page.click('#sign')
    await page.waitForSelector('.error:not(:empty)')
    assert.match(await page.textContent('.error'), /Tries left: 2/)
    assert.equal(await page.inputValue('input[type=password]'), '')
    await page.fill('input[type=password]', SECRET)
    await page.click('#sign')
    await page.waitForSelector('.finished.answered')
    assert.deepEqual(await h.done, { outcome: 'answered' })
    assert.deepEqual(verified, ['not it', SECRET])
    assert.ok(!(await page.content()).includes(SECRET))
    assert.match(await page.textContent('#footer'), /close this tab/)
    assert.deepEqual(failures.filter((f) => /Content Security Policy/i.test(f)), [])
  } finally {
    await browser.close()
  }
})

test('a continued page: an accepted passphrase shows working, next() moves it, settle() ends it with the last word and the listener closes', async () => {
  const h = await passphrase(async (p) => p === SECRET, { continues: true })
  assert.equal((await answer(h, { passphrase: SECRET })).status, 200)
  assert.deepEqual(await h.done, { outcome: 'answered' })
  assert.equal((await state(h)).kind, 'working')
  assert.equal((await answer(h, { cancel: true })).status, 409, 'nothing can be answered while Studio works')
  assert.equal(h.next({ kind: 'done', file: 'g.mpsg', sizeBytes: 5 }), true)
  assert.equal((await state(h)).kind, 'done')
  assert.equal(h.settle({ kind: 'done', file: 'g.mpsg', sizeBytes: 5 }), true)
  assert.deepEqual(await h.done, { outcome: 'answered', final: true })
  const last = await state(h)
  assert.equal(last.final, true)
  await h.closed
  await assert.rejects(request(h, { path: '/' }))
})

test('a continued page shows working and then the next steps in the page language, with 通行碼 for the passphrase', { skip: !chrome && 'no browser' }, async () => {
  const { chromium } = await import('playwright-core')
  const h = await passphrase(async (p) => p === SECRET, { continues: true })
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
  try {
    const page = await (await browser.newContext({ locale: 'zh-TW' })).newPage()
    await page.goto(h.url)
    await page.waitForSelector('input[type=password]')
    assert.match(await page.textContent('label'), /通行碼/)
    assert.doesNotMatch(await page.textContent('main'), /密語/)
    assert.match(await page.textContent('details summary'), /忘記了/)
    await page.fill('input[type=password]', SECRET)
    await page.click('#sign')
    await page.waitForSelector('text=正在簽章')
    h.settle({ kind: 'done', file: 'g.mpsg', sizeBytes: 2048 })
    await page.waitForSelector('.steps')
    const steps = await page.textContent('.steps')
    assert.match(steps, /g\.mpsg/)
    assert.match(steps, /Studio 不會上傳/)
  } finally {
    await browser.close()
  }
})
