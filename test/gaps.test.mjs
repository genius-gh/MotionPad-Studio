import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { killBrowser, staticChecks, summaryLines } from '../src/core/check.js'
import { categoryCounts, makeFinding } from '../src/core/findings.js'
import { startGameServer } from '../src/core/server.js'
import { chrome, cleanProject, run } from './helpers.mjs'

const scan = async (name, text) => (await staticChecks(new Map([[name, Buffer.from(text)]]))).warnings

test('static scan: URLs only in comments of JS and CSS give no warning', async () => {
  assert.deepEqual(await scan('lib.js', '/**\n * @license MIT https://example.com/license\n * see http://docs.example.org/api\n */\n// https://example.net/x\nvar a = 1 /* http://inline.example.com */\n'), [])
  assert.deepEqual(await scan('a.css', '/* https://example.com/font */\nbody { color: red }\n'), [])
})

test('static scan: URLs in code and strings still warn, even next to comment markers', async () => {
  assert.match((await scan('a.js', 'var u = "https://example.com/a" // https://other.example.org'))[0], /example\.com\/a/)
  assert.equal((await scan('a.js', 'var u = "https://example.com/a"')).length, 1)
  assert.equal((await scan('a.js', 'var s = `https://tpl.example.com/${1}`')).length, 1)
  assert.equal((await scan('a.js', 'var u = "//cdn.example.com/x.js" /* ok */')).length, 1)
  const hidden = await scan('a.js', 'var u = "http://evil.example.com/*"; var v = 2; /* x */')
  assert.equal(hidden.length, 1)
  assert.match(hidden[0], /evil\.example\.com/)
  assert.equal((await scan('a.css', 'a { background: url(https://cdn.example.com/i.png) } /* x */')).length, 1)
  assert.equal((await scan('a.html', '<!-- x --><a href="https://example.com/">x</a>')).length, 1)
})

test('static scan: a file that does not parse is scanned raw and says so', async () => {
  const w = await scan('broken.js', 'var = = // https://example.com/in-comment\n')
  assert.equal(w.some(x => /could not be parsed/.test(x)), true)
  assert.equal(w.some(x => /example\.com\/in-comment/.test(x)), true)
})

test('server: /favicon.ico is 204 with the security headers', async () => {
  const served = await startGameServer({ source: async () => null, manifest: async () => Buffer.from('{}') })
  try {
    const r = await fetch(`${served.origin}/favicon.ico`)
    assert.equal(r.status, 204)
    assert.ok(r.headers.get('content-security-policy'))
  } finally {
    await served.close()
  }
})

test('server: a manifest that cannot be built is 500 and the server stays up', async () => {
  const served = await startGameServer({ source: async () => null, manifest: async () => { throw Object.assign(new Error('gone'), { code: 'ENOENT' }) } })
  try {
    assert.equal((await fetch(`${served.origin}/manifest.json`)).status, 500)
    assert.equal((await fetch(`${served.origin}/favicon.ico`)).status, 204)
  } finally {
    await served.close()
  }
})

test('server: a foreign Host header and a cross-site navigation are refused', async () => {
  const served = await startGameServer({ source: async () => Buffer.from('<html></html>'), manifest: async () => Buffer.from('{}') })
  const port = new URL(served.origin).port
  const get = (headers) => new Promise((ok, fail) => {
    request({ host: '127.0.0.1', port, path: '/index.html', headers }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)) }).on('error', fail).end()
  })
  try {
    assert.equal(await get({ host: `127.0.0.1:${port}` }), 200)
    assert.equal(await get({ host: 'evil.example' }), 403)
    assert.equal(await get({ host: `127.0.0.1:${port}`, 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'document' }), 403)
    assert.equal(await get({ host: `127.0.0.1:${port}`, 'sec-fetch-site': 'cross-site', 'sec-fetch-dest': 'image' }), 403)
  } finally {
    await served.close()
  }
})

test('summary: counts by category (from the code) and names the screenshot and report', () => {
  const findings = [
    makeFinding('E_CSP_CONNECT', 'CSP violation: a'),
    makeFinding('E_CSP_EVAL', 'CSP violation: b'),
    makeFinding('E_NAVIGATION', 'navigation away from the game: tel:1'),
    makeFinding('E_DOWNLOAD', 'download attempt: x'),
    makeFinding('E_INTERNAL', '[cross2] CSP violation: starts with a bracket and is still counted by its code'),
    makeFinding('W_WAV_LARGE', 'w'),
  ]
  assert.deepEqual(categoryCounts(findings), [['security', 2], ['browser', 2], ['project', 1]])
  const text = summaryLines({ findings, screenshot: '/s.png', reportPath: '/r.json' }).join('\n')
  assert.match(text, /FAIL/)
  assert.match(text, /5 error\(s\), 1 warning\(s\)/)
  assert.match(text, /Security policy: 2/)
  assert.match(text, /screenshot: \/s\.png/)
  assert.match(text, /report: \/r\.json/)
  assert.doesNotMatch(text, /[\u3400-\u9fff]/, 'all tool output is English')
  assert.match(summaryLines({ findings: [], screenshot: '/s.png', reportPath: '/r.json' })[0], /PASS/)
})

const skip = chrome ? false : 'no system Chrome'

test('check fails on external navigation, tel:, download, popup and service worker', { skip }, () => {
  const out = mkdtempSync(join(tmpdir(), 'mpstudio-out-'))
  const dir = cleanProject({
    extraHtml: '<a id="dl" download href="main.js">d</a><a id="bl" target="_blank" href="main.js">b</a>',
    extraJs: `setTimeout(() => { navigator.serviceWorker.register('sw.js').catch(() => {}) }, 100)
setTimeout(() => document.getElementById('dl').click(), 200)
setTimeout(() => document.getElementById('bl').click(), 300)
setTimeout(() => window.open('https://mpstudio-popup.invalid/'), 400)
setTimeout(() => { location.href = 'tel:+10000000' }, 600)
setTimeout(() => { location.href = 'https://mpstudio-nav.invalid/x' }, 800)
`,
  })
  const r = run(['check', dir, '--out', out])
  assert.equal(r.status, 1, r.stdout)
  assert.match(r.stdout, /error: service worker registration/)
  assert.match(r.stdout, /error: download attempt: main\.js/)
  assert.match(r.stdout, /error: popup: main\.js/)
  assert.match(r.stdout, /error: permission or popup request: window\.open/)
  assert.match(r.stdout, /error: navigation away from the game: tel:/)
  assert.match(r.stdout, /error: navigation away from the game: https:\/\/mpstudio-nav\.invalid/)
  assert.match(r.stdout, /==== check: FAIL ====/)
  assert.match(r.stdout, /Browser capabilities: \d+/)
  assert.doesNotMatch(r.stdout, /playtest stopped/)
  assert.match(r.stdout, /report: .*report\.json/)
})

test('check on a clean game: PASS summary and no favicon noise', { skip }, () => {
  const r = run(['check', cleanProject(), '--out', mkdtempSync(join(tmpdir(), 'mpstudio-out-'))])
  assert.equal(r.status, 0, r.stdout)
  assert.match(r.stdout, /==== check: PASS ====/)
  assert.match(r.stdout, /0 error\(s\)/)
})

test('sizes: a table by extension as pack will store it, and a warning only for a large .wav', async () => {
  const { sizeReport } = await import('../src/core/check.js')
  const { deflateRawSync } = await import('node:zlib')
  const js = Buffer.from('const a = 1\n'.repeat(500))
  const webp = Buffer.alloc(4000, 7)
  const files = new Map([['a.js', js], ['b.js', js], ['c.webp', webp]])
  const sizes = sizeReport(files)
  assert.deepEqual(sizes.rows.map(r => [r.ext, r.files, r.bytes]), [['.webp', 1, 4000], ['.js', 2, js.length * 2]])
  assert.equal(sizes.rows[1].packed, deflateRawSync(js, { level: 9 }).length * 2)
  assert.equal(sizes.rows[0].packed, 4000, 'media is stored as it is')
  assert.equal(sizes.packed, sizes.rows[0].packed + sizes.rows[1].packed)
  const text = summaryLines({ findings: [], screenshot: null, reportPath: '/r.json', sizes }).join('\n')
  assert.match(text, /size: about 4\.\d KB packed/)
  assert.match(text, /\.webp: 3\.9 KB \(1 file\(s\)/)

  const small = (await staticChecks(new Map([['s.wav', Buffer.alloc(300 * 1024)]]))).warnings
  const large = await staticChecks(new Map([['m.wav', Buffer.alloc(300 * 1024 + 1)], ['m.m4a', Buffer.alloc(900 * 1024)]]))
  assert.deepEqual(small, [])
  assert.equal(large.warnings.length, 1)
  assert.match(large.warnings[0], /^m\.wav: 300 KB of \.wav/)
  assert.deepEqual(large.errors, [])
})

test('on Windows the browser tree is ended with taskkill, with no shell, since a process group cannot be killed there', () => {
  let seen
  const spawnFn = (command, args, options) => {
    seen = [command, args, options]
    return { on() {} }
  }
  killBrowser(4321, { platform: 'win32', env: { SystemRoot: 'C:\\Windows' }, spawnFn })
  assert.equal(seen[0], 'C:\\Windows\\System32\\taskkill.exe')
  assert.deepEqual(seen[1], ['/pid', '4321', '/T', '/F'])
  assert.ok(!seen[2].shell)
  assert.doesNotThrow(() => killBrowser(4321, { platform: 'win32', env: {}, spawnFn: () => { throw new Error('spawn EPERM') } }))
})
