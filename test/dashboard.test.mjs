import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createProject } from '../src/core/create.js'
import { startDashboard, TOKEN_HEADER } from '../src/dashboard/server.js'
import { chrome, pageOf, run, spawnCli } from './helpers.mjs'

const HOSTILE_TITLE = '<script>window.pwned=1</script><img src=x onerror=alert(1)>'
const HOSTILE_MESSAGE = '</pre><script>window.pwned=2</script><svg onload=alert(2)>'
// A 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP438AAAAQBAYDFKhhdAAAAAElFTkSuQmCC', 'base64')

const temps = []
const temp = (name) => { const d = mkdtempSync(join(tmpdir(), `mpstudio-dash-${name}-`)); temps.push(d); return d }
const servers = []

async function sample({ hostile = true } = {}) {
  const dir = join(temp('proj'), 'game')
  await createProject({ dir, kit: 'webgl-2d', id: 'dash-test', title: 'Dash Test' })
  const config = JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8'))
  if (hostile) {
    config.title = HOSTILE_TITLE
    config.description = HOSTILE_TITLE
    config.tags = ['coop', '<b>nope</b>']
  }
  writeFileSync(join(dir, 'game.json'), JSON.stringify(config))
  const state = join(dir, '.mpstudio', 'check')
  mkdirSync(join(state, 'shots'), { recursive: true })
  writeFileSync(join(state, 'screenshot.png'), PNG)
  writeFileSync(join(state, 'shots', 'title.png'), PNG)
  writeFileSync(join(state, 'report.json'), JSON.stringify({
    ok: false,
    checker: { name: 'mpstudio', version: '0.1.0', rules: 'abc' },
    findings: [
      { code: 'E_CONSOLE_ERROR', severity: 'error', category: 'runtime', message: HOSTILE_MESSAGE, file: '<b>x.js</b>', line: 3, next: 'ignored: the catalogue text is used' },
      { code: 'W_MADE_UP', severity: 'warning', message: 'not in the catalogue' },
    ],
  }))
  return { dir, state }
}

async function start(dir, extra = {}) {
  const keys = temp('keys')
  const dash = await startDashboard({ projectDir: dir, keyFolder: join(keys, 'k'), doctorOptions: { env: { PATH: '' }, cwd: temp('cwd'), keyFolder: join(keys, 'k') }, reloadGapMs: 0, ...extra })
  servers.push(dash)
  return { dash, keys }
}

after(async () => { await Promise.all(servers.map(s => s.close())) })

function request(dash, path, { method = 'GET', headers = {}, token = dash.token, host = `127.0.0.1:${dash.port}`, port = dash.port } = {}) {
  return new Promise((resolve, reject) => {
    const h = { host, ...headers }
    if (token !== null && token !== undefined) h[TOKEN_HEADER] = token
    const req = http.request({ host: '127.0.0.1', port, path, method, headers: h, agent: false }, (res) => {
      const chunks = []
      res.on('data', c => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    })
    req.on('error', reject)
    req.end()
  })
}

const DATA_ROUTES = ['/api/project', '/api/mat', '/api/check', '/api/environment', '/api/reload', '/img/shot-0', '/img/shot-1']
const STATIC_ROUTES = ['/', '/assets/app.js', '/assets/style.css', '/assets/lang/en.json']
const ALL_ROUTES = [...STATIC_ROUTES, ...DATA_ROUTES, '/nope', '/img/shot-9', '/favicon.ico']

test('it listens on the loopback address only, on its own port, and the token is long and random', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const { dash: second } = await start(dir)
  assert.equal(dash.address, '127.0.0.1')
  assert.ok(dash.port > 0 && dash.port !== second.port)
  assert.ok(dash.token.length >= 43, '256 bits in base64url')
  assert.notEqual(dash.token, second.token)
  assert.equal(dash.url, `http://127.0.0.1:${dash.port}/#t=${dash.token}`)
  const other = Object.values(networkInterfaces()).flat().find(i => i && !i.internal && i.family === 'IPv4')
  if (other) {
    const refused = await new Promise((resolve) => {
      const s = net.connect({ host: other.address, port: dash.port })
      s.once('connect', () => { s.destroy(); resolve(false) })
      s.once('error', () => resolve(true))
    })
    assert.ok(refused, 'not reachable on a non-loopback address')
  }
})

test('without a valid token every data and image route answers 401, and the shell page holds no project data', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const path of DATA_ROUTES) {
    for (const token of [null, '', 'x', dash.token.slice(1), dash.token + 'a', dash.token.toUpperCase(), 'A'.repeat(500)]) {
      const r = await request(dash, path, { token })
      assert.equal(r.status, 401, `${path} with ${JSON.stringify(token)?.slice(0, 20)}`)
      assert.ok(!r.body.includes('Dash'))
    }
    assert.equal((await request(dash, path, { method: 'HEAD', token: null })).status, 401)
    assert.equal((await request(dash, path)).status, 200, path)
  }
  for (const path of STATIC_ROUTES) {
    const r = await request(dash, path, { token: null })
    assert.equal(r.status, 200, path)
    const text = r.body.toString()
    for (const secret of ['dash-test', 'Dash Test', 'pwned', dash.token, 'mpstudio-dash', tmpdir()]) assert.ok(!text.includes(secret), `${path} holds ${secret}`)
  }
})

test('a restart makes the old token useless', async () => {
  const { dir } = await sample()
  const { dash: one } = await start(dir)
  const { dash: two } = await start(dir)
  assert.equal((await request(two, '/api/project', { token: one.token })).status, 401)
  assert.equal((await request(two, '/api/project')).status, 200)
})

test('the Host must match exactly, with the port, even with a valid token', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const host of [`localhost:${dash.port}`, `127.0.0.1:${dash.port + 1}`, '127.0.0.1', 'evil.example', `evil.example:${dash.port}`, `127.0.0.1.evil.example:${dash.port}`, `[::1]:${dash.port}`]) {
    for (const path of ALL_ROUTES) {
      const r = await request(dash, path, { host })
      assert.equal(r.status, 403, `${host} ${path}`)
    }
  }
})

test('an Origin other than the dashboard itself is refused: same host other port, null, other site', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const origin of [`http://127.0.0.1:${dash.port + 1}`, 'http://127.0.0.1', `http://localhost:${dash.port}`, 'null', 'https://evil.example', `https://127.0.0.1:${dash.port}`]) {
    for (const path of ALL_ROUTES) assert.equal((await request(dash, path, { headers: { origin } })).status, 403, `${origin} ${path}`)
  }
  assert.equal((await request(dash, '/api/project', { headers: { origin: dash.origin } })).status, 200)
})

test('Fetch Metadata: cross-site, same-site and embedded requests are refused; the page itself may be opened by hand', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const site of ['cross-site', 'same-site']) {
    for (const path of ALL_ROUTES) assert.equal((await request(dash, path, { headers: { 'sec-fetch-site': site } })).status, 403, `${site} ${path}`)
  }
  assert.equal((await request(dash, '/img/shot-0', { headers: { 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' } })).status, 403, 'a cross-site image')
  for (const dest of ['iframe', 'frame', 'embed', 'object']) assert.equal((await request(dash, '/', { headers: { 'sec-fetch-dest': dest, 'sec-fetch-site': 'same-origin' } })).status, 403, dest)
  assert.equal((await request(dash, '/', { token: null, headers: { 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate' } })).status, 200)
  assert.equal((await request(dash, '/api/project', { headers: { 'sec-fetch-site': 'none' } })).status, 403)
  assert.equal((await request(dash, '/api/project', { headers: { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' } })).status, 200)
})

test('only GET and HEAD are answered, and no CORS header is ever sent', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'TRACE']) {
    for (const path of ALL_ROUTES) {
      const r = await request(dash, path, { method, headers: { origin: dash.origin } })
      assert.equal(r.status, 405, `${method} ${path}`)
      assert.equal(r.headers.allow, 'GET, HEAD')
    }
  }
  for (const path of ALL_ROUTES) {
    for (const method of ['GET', 'HEAD']) {
      const r = await request(dash, path, { method, headers: { origin: dash.origin } })
      assert.ok(!Object.keys(r.headers).some(k => k.startsWith('access-control-')), path)
    }
  }
  const head = await request(dash, '/api/project', { method: 'HEAD' })
  assert.equal(head.body.length, 0)
})

test('unknown routes are 404 and no route takes a path: traversal strings are never a file', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const attempts = ['/img/../../game.json', '/img/..%2f..%2fgame.json', '/img/%2e%2e/%2e%2e/game.json', '/img/shot-0/../../game.json', '/img/shot-0/', '/img/shot-0.png', '/img/%73hot-0', '/img/shot-', '/img/shot--1', '/img/shot-0000000', '/img/screenshot.png', '/img/shots/title.png', `/img/${encodeURIComponent(join(dir, 'game.json'))}`, '/img//etc/passwd', '/assets/../server.js', '/assets/lang/../../server.js', '/assets/%2e%2e/snapshot.js', '/assets/', '/assets', '/api/', '/api/project/', '/api/project/..', '/api', '/game.json', '/.mpstudio/check/report.json', '//etc/passwd', '/index.html', '/assets/app.js/..', '/assets/lang/en.json/x']
  for (const path of attempts) {
    const r = await request(dash, path)
    assert.ok([404, 400].includes(r.status), `${path} gave ${r.status}`)
    assert.ok(!r.body.includes('dash-test') && !r.body.includes('root:'), path)
  }
  const plain = await request(dash, '/img/shot-0')
  for (const suffix of ['?path=/etc/passwd', '?file=../../game.json', '#x']) {
    const r = await request(dash, `/img/shot-0${suffix}`)
    assert.deepEqual(r.body, plain.body, 'a query is ignored, not used')
  }
  for (const odd of ['http://127.0.0.1/', '*', 'x']) {
    const r = await new Promise((resolve) => {
      const s = net.connect({ host: '127.0.0.1', port: dash.port }, () => s.write(`GET ${odd} HTTP/1.1\r\nHost: 127.0.0.1:${dash.port}\r\nConnection: close\r\n\r\n`))
      let data = ''
      s.on('data', c => { data += c })
      s.on('close', () => resolve(data))
      s.on('error', () => resolve(data))
    })
    assert.ok(!/^HTTP\/1\.1 200/.test(r), odd)
  }
})

test('every route sends the security headers, success or failure', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const want = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'cross-origin-resource-policy': 'same-origin' }
  let count = 0
  const variants = [{}, { token: null }, { method: 'POST' }, { method: 'HEAD' }, { host: 'evil.example' }, { headers: { 'sec-fetch-site': 'cross-site' } }]
  for (const path of [...ALL_ROUTES, '/img/../x']) {
    for (const v of variants) {
      const r = await request(dash, path, v)
      count++
      for (const [k, val] of Object.entries(want)) assert.equal(r.headers[k], val, `${k} on ${path} ${JSON.stringify(v)}`)
      const csp = r.headers['content-security-policy']
      for (const d of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'", "object-src 'none'", "worker-src 'none'"]) assert.ok(csp.includes(d), `${d} on ${path}`)
      assert.ok(!/unsafe|\*|data:|blob:|https?:/.test(csp), csp)
    }
  }
  assert.ok(count > 80)
})

test('project text is served as strings and shown as text: title, tags and findings with markup', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  const project = await request(dash, '/api/project')
  assert.match(project.headers['content-type'], /^application\/json/)
  const p = JSON.parse(project.body)
  assert.equal(p.title, HOSTILE_TITLE)
  assert.deepEqual(p.tags.map(t => t.id), ['coop', '<b>nope</b>'])
  assert.equal(p.tags[1].name, null)
  const c = JSON.parse((await request(dash, '/api/check')).body)
  assert.equal(c.findings[0].message, HOSTILE_MESSAGE)
  assert.equal(c.findings[0].file, '<b>x.js</b>')
  assert.notEqual(c.findings[0].next, 'ignored: the catalogue text is used')
  assert.equal(c.findings[0].next.includes('Read the message'), true)
  assert.match(c.findings[1].next, /no entry for this code/)
  assert.equal(c.counts.errors, 1)
})

test('the page code never builds markup from data, loads nothing remote and has no inline script or style', () => {
  const root = new URL('../src/dashboard/web/', import.meta.url)
  const files = []
  const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); e.isDirectory() ? walk(p) : files.push(p) } }
  walk(fileURLToPath(root))
  assert.ok(files.length >= 4)
  // The set-up player the dashboard serves from src/web/ (under /assets/mat/) is held to the same rules.
  const shared = fileURLToPath(new URL('../src/web/', import.meta.url))
  for (const name of readdirSync(shared)) if (/\.(js|css)$/.test(name) && name !== 'setup-page.js') files.push(join(shared, name))
  assert.ok(files.some(f => f.endsWith('setup-player.js')))
  const banned = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function|\bFunction\s*\(|setTimeout\s*\(\s*['"`]|setInterval\s*\(\s*['"`]|srcdoc|createContextualFragment|DOMParser|localStorage|sessionStorage|document\.cookie|importScripts|XMLHttpRequest|WebSocket|EventSource|sendBeacon/
  for (const f of files) {
    const text = readFileSync(f, 'utf8')
    assert.ok(!banned.test(text), `${f}: ${banned.exec(text)?.[0]}`)
    // The SVG namespace is a name, not an address anything is loaded from.
    assert.ok(!/https?:\/\//.test(text.replace(/<!--[\s\S]*?-->/g, '').replaceAll("'http://www.w3.org/2000/svg'", '')), `${f} names a remote address`)
    if (f.endsWith('.html')) {
      for (const m of text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        assert.match(m[1], /\bsrc="\/assets\//)
        assert.equal(m[2].trim(), '')
      }
      assert.ok(!/\son[a-z]+\s*=|\sstyle\s*=|<style|javascript:/i.test(text))
    }
    if (f.endsWith('.css')) assert.ok(!/@import|url\(/.test(text))
  }
})

test('screenshots are served by fixed id only as a valid PNG within the size cap', async () => {
  const { dir, state } = await sample()
  writeFileSync(join(state, 'screenshot-fake.png'), '<html><script>alert(1)</script></html>')
  writeFileSync(join(state, 'screenshot-big.png'), Buffer.concat([PNG, Buffer.alloc(9 * 1024 * 1024)]))
  const outside = join(temp('outside'), 'secret.png')
  writeFileSync(outside, PNG)
  symlinkSync(outside, join(state, 'screenshot-link.png'))
  const { dash } = await start(dir)
  const c = JSON.parse((await request(dash, '/api/check')).body)
  assert.deepEqual(c.shots.map(s => s.label), ['screenshot', 'shots/title'], 'a fake, an oversize file and a link are not listed')
  const ok = await request(dash, `/img/${c.shots[0].id}`)
  assert.equal(ok.status, 200)
  assert.equal(ok.headers['content-type'], 'image/png')
  assert.deepEqual(ok.body, PNG)
  // The bytes were read at start-up; a file replaced later is not what is served (see dashboard-hardening).
  writeFileSync(join(state, 'screenshot.png'), '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')
  assert.deepEqual((await request(dash, `/img/${c.shots[0].id}`)).body, PNG)
  assert.equal((await request(dash, '/img/shot-2')).status, 404)
})

test('a .mpstudio folder that is a link out of the project shows no check data and no screenshots', async () => {
  const { dir } = await sample({ hostile: false })
  const elsewhere = temp('elsewhere')
  mkdirSync(join(elsewhere, 'check'), { recursive: true })
  writeFileSync(join(elsewhere, 'check', 'screenshot.png'), PNG)
  writeFileSync(join(elsewhere, 'check', 'report.json'), JSON.stringify({ findings: [{ code: 'E_PAD', message: 'outside' }] }))
  const { rmSync } = await import('node:fs')
  rmSync(join(dir, '.mpstudio'), { recursive: true })
  symlinkSync(elsewhere, join(dir, '.mpstudio'))
  const { dash } = await start(dir)
  const c = JSON.parse((await request(dash, '/api/check')).body)
  assert.equal(c.present, false)
  assert.deepEqual(c.shots, [])
})

function snapshotOf(...roots) {
  const out = []
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      const s = statSync(p)
      out.push(`${p}|${e.isDirectory() ? 'd' : s.size}|${s.mtimeMs}`)
      if (e.isDirectory()) walk(p)
    }
  }
  for (const r of roots) if (existsSync(r)) walk(r)
  return out.sort()
}

test('nothing a request does writes into the project, the key folder or the state folder', async () => {
  const { dir } = await sample()
  const keys = temp('keys')
  const stateFolder = temp('state')
  const previous = process.env.MPSTUDIO_STATE_DIR
  process.env.MPSTUDIO_STATE_DIR = stateFolder
  try {
    const before = snapshotOf(dir, keys, stateFolder)
    const { dash } = await start(dir, { keyFolder: join(keys, 'k') })
    const afterStart = snapshotOf(dir, keys, stateFolder)
    assert.deepEqual(afterStart, before, 'starting writes nothing')
    for (let i = 0; i < 3; i++) {
      for (const path of [...ALL_ROUTES, '/img/../../x']) {
        for (const method of ['GET', 'HEAD', 'POST']) await request(dash, path, { method })
        await request(dash, path, { token: null })
      }
    }
    assert.deepEqual(snapshotOf(dir, keys, stateFolder), before, 'hammering every route writes nothing')
  } finally {
    if (previous === undefined) delete process.env.MPSTUDIO_STATE_DIR
    else process.env.MPSTUDIO_STATE_DIR = previous
  }
})

test('reload re-reads through the read-only functions; HEAD and a bad token do not reload', async () => {
  const { dir, state } = await sample({ hostile: false })
  const { dash } = await start(dir)
  assert.equal(JSON.parse((await request(dash, '/api/check')).body).counts.errors, 1)
  writeFileSync(join(state, 'report.json'), JSON.stringify({ findings: [{ code: 'W_LANG_UNDECLARED', message: 'm' }] }))
  await request(dash, '/api/reload', { method: 'HEAD' })
  await request(dash, '/api/reload', { token: 'wrong' })
  assert.equal(JSON.parse((await request(dash, '/api/check')).body).counts.errors, 1)
  assert.equal((await request(dash, '/api/reload')).status, 200)
  assert.deepEqual(JSON.parse((await request(dash, '/api/check')).body).counts, { errors: 0, warnings: 1 })
})

test('the mat, home and environment data hold what the public files say and nothing about sensing', async () => {
  const { dir } = await sample({ hostile: false })
  const config = JSON.parse(readFileSync(join(dir, 'game.json'), 'utf8'))
  config.pad = { layouts: ['cross2', 'full'], players: { min: 1, max: 2 } }
  writeFileSync(join(dir, 'game.json'), JSON.stringify(config))
  const { dash } = await start(dir)
  const mat = JSON.parse((await request(dash, '/api/mat')).body)
  assert.deepEqual(mat.layouts.map(l => l.id), ['cross2', 'full'])
  assert.equal(mat.cells.length, 9)
  assert.deepEqual(mat.cells.map(c => c.key).join(''), 'QWEASDZXC')
  assert.equal(mat.cells[4].sensing, false)
  assert.deepEqual(mat.layouts[0].seats[0].cells, [{ name: 'front', cell: 1 }, { name: 'left', cell: 7 }, { name: 'right', cell: 3 }, { name: 'back', cell: 9 }])
  const env = JSON.parse((await request(dash, '/api/environment')).body)
  assert.ok(env.items.some(i => i.id === 'node'))
  assert.equal(env.key.present, false)
  const project = JSON.parse((await request(dash, '/api/project')).body)
  assert.ok(project.next.some(s => s.id === 'preview' && s.command === 'mpstudio preview .'))
  for (const path of ['/api/project', '/api/mat', '/api/check', '/api/environment', '/assets/lang/en.json']) {
    const text = (await request(dash, path)).body.toString()
    assert.ok(!/\bkHz\b|\bHz\b|frequency|sampling|fingerprint [0-9a-f]{8}/i.test(text), path)
    assert.ok(!text.includes(tmpdir()) && !text.includes(process.env.HOME ?? '\0'), `${path} holds a local path`)
  }
})

test('the token appears in no response body or header', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  for (const path of ALL_ROUTES) {
    const r = await request(dash, path)
    assert.ok(!r.body.includes(dash.token), path)
    assert.ok(!JSON.stringify(r.headers).includes(dash.token), path)
  }
})

test('without a terminal the command starts, prints its private address, opens nothing under MPSTUDIO_NO_OPEN, and has no JSON form', async () => {
  const { dir } = await sample()
  const cli = spawnCli(['dashboard', dir])
  try {
    const line = await cli.waitFor(/^ {2}http:\/\/127\.0\.0\.1:\d+\/#t=/)
    const page = await request(pageOf(line.trim()), '/')
    assert.equal(page.status, 200)
    assert.match(cli.out(), /dashboard: open this address in your browser/)
    assert.ok(!/opened in your browser/.test(cli.out()))
  } finally {
    cli.child.kill()
    await cli.exited
  }
  const j = run(['dashboard', dir, '--json'])
  assert.equal(j.status, 1)
  assert.ok(!/#t=/.test(j.stdout + j.stderr))
})

test('close stops the listener', async () => {
  const { dir } = await sample()
  const { dash } = await start(dir)
  await dash.close()
  await assert.rejects(request(dash, '/'))
})

test('in a real browser: the address bar loses the token, nothing is stored, project text is plain text', { skip: !chrome && 'no browser' }, async () => {
  const { chromium } = await import('playwright-core')
  const { dir } = await sample()
  const { dash } = await start(dir)
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    const failures = []
    page.on('console', m => { if (m.type() === 'error') failures.push(m.text()) })
    await page.goto(dash.url)
    await page.waitForSelector('main h2')
    assert.equal(await page.locator('main h2').first().textContent(), HOSTILE_TITLE)
    assert.ok(!page.url().includes('t='), page.url())
    assert.ok(!page.url().includes(dash.token))
    assert.equal(await page.locator('main script, main img').count(), 0)
    assert.equal(await page.evaluate(() => window.pwned), undefined)
    assert.equal(await page.evaluate(() => document.cookie), '')
    assert.equal(await page.evaluate(() => window.localStorage.length), 0)
    assert.deepEqual(await context.cookies(), [])
    await page.click('#nav a[data-view="check"]')
    await page.waitForSelector('.finding')
    assert.ok((await page.locator('.finding .msg').first().textContent()).includes('<script>'))
    await page.waitForFunction(() => document.querySelector('.shots canvas')?.width === 1)
    assert.equal(await page.evaluate(() => window.pwned), undefined)
    assert.deepEqual(failures.filter(f => /Content Security Policy/i.test(f)), [])
    // Opened again without the code, the page shows no project data.
    const bare = await context.newPage()
    await bare.goto(dash.origin + '/')
    await bare.waitForSelector('main .panel')
    assert.ok(!(await bare.locator('body').textContent()).includes('Dash Test'))
    assert.ok(!(await bare.locator('body').textContent()).includes(HOSTILE_TITLE))
  } finally {
    await browser.close()
  }
})
