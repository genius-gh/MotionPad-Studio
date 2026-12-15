import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { readProjectConfig, devManifest } from '../src/core/package.js'
import { connect } from 'node:net'
import { PAIR_MAX_WRONG, startPairing } from '../src/core/pair.js'
import { folderSource, startGameServer, RUNTIME_ROUTE } from '../src/core/server.js'
import { SECURITY_HEADERS } from '../src/core/spec.js'
import { makeFixtures } from './make-fixtures.mjs'
import { chrome, cleanProject, run } from './helpers.mjs'

test('preview server: security headers on every response, runtime first in <head>, manifest.json, no escape', async () => {
  const dir = cleanProject()
  const config = await readProjectConfig(dir)
  const served = await startGameServer({ source: folderSource(config.distDir), manifest: () => devManifest(config), entry: config.entry })
  try {
    const page = await fetch(`${served.origin}/`)
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) assert.equal(page.headers.get(k), v, k)
    assert.equal(page.headers.get('content-type'), 'text/html; charset=utf-8')
    const html = await page.text()
    assert.match(html, new RegExp(`<head><script src="${RUNTIME_ROUTE}"></script><meta charset`))
    const runtime = await fetch(`${served.origin}${RUNTIME_ROUTE}`)
    assert.match(await runtime.text(), /window\.MotionPad|W\.MotionPad/)
    const manifest = await (await fetch(`${served.origin}/manifest.json`)).json()
    assert.deepEqual(manifest.assets.groups, { boot: ['assets/tone.wav'] })
    assert.equal(manifest.files.find(f => f.path === 'assets/tone.wav').size > 0, true)
    const wav = await fetch(`${served.origin}/assets/tone.wav`)
    assert.equal(wav.headers.get('content-type'), 'audio/wav')
    assert.equal(wav.headers.get('content-security-policy'), SECURITY_HEADERS['Content-Security-Policy'])
    for (const bad of ['/%2e%2e/game.json', '/../game.json', '/game.json.bak', '/missing.js']) {
      const r = await fetch(`${served.origin}${bad}`)
      assert.equal(r.status, 404, bad)
      assert.equal(r.headers.get('content-security-policy'), SECURITY_HEADERS['Content-Security-Policy'])
    }
  } finally {
    await served.close()
  }
})

test('serve: one download per pairing code, then the code is spent', async () => {
  const bytes = Buffer.from('package bytes')
  const pairing = await startPairing({ bytes, host: '127.0.0.1' })
  const base = `http://127.0.0.1:${pairing.port}`
  assert.match(pairing.url, new RegExp(`/p/${pairing.code}#sha256=${createHash('sha256').update(bytes).digest('hex')}$`))
  assert.equal(Buffer.from(pairing.code, 'base64url').length, 16)
  assert.equal((await fetch(`${base}/p/AAAAAAAAAAAAAAAAAAAAAA`)).status, 404)
  const r = await fetch(`${base}/p/${pairing.code}`)
  assert.equal(r.status, 200)
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), bytes)
  assert.equal(await pairing.done, 'downloaded')
  await assert.rejects(fetch(`${base}/p/${pairing.code}`))
})

test('serve: a request line that is no URL gets 404 and the code still works', async () => {
  const bytes = Buffer.from('x')
  const pairing = await startPairing({ bytes, host: '127.0.0.1' })
  const status = await new Promise((ok, fail) => {
    const s = connect(pairing.port, '127.0.0.1', () => s.write('GET http://[ HTTP/1.1\r\nHost: x\r\n\r\n'))
    s.once('data', d => { ok(Number(String(d).split(' ')[1])); s.destroy() }).once('error', fail)
  })
  assert.equal(status, 404)
  assert.equal((await fetch(`http://127.0.0.1:${pairing.port}/p/${pairing.code}`)).status, 200)
  assert.equal(await pairing.done, 'downloaded')
})

test('serve: a small number of wrong codes ends the pairing; the person runs pair again', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('x'), host: '127.0.0.1' })
  const base = `http://127.0.0.1:${pairing.port}`
  for (let i = 0; i < PAIR_MAX_WRONG; i++) {
    assert.equal((await fetch(`${base}/p/wrong${i}`)).status, 404)
  }
  assert.equal(await pairing.done, 'locked')
  await assert.rejects(fetch(`${base}/p/${pairing.code}`))
})

test('serve: wrong codes below the limit do not stop a correct download', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('x'), host: '127.0.0.1' })
  const base = `http://127.0.0.1:${pairing.port}`
  for (let i = 0; i < PAIR_MAX_WRONG - 1; i++) await fetch(`${base}/p/wrong${i}`)
  assert.equal((await fetch(`${base}/p/${pairing.code}`)).status, 200)
  assert.equal(await pairing.done, 'downloaded')
})

test('serve: connections are capped and an idle connection is closed', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('x'), host: '127.0.0.1', maxConnections: 3, idleMs: 300 })
  const open = () => new Promise((ok, fail) => { const s = connect(pairing.port, '127.0.0.1', () => ok(s)); s.once('error', fail) })
  const closed = (s) => new Promise(ok => s.once('close', ok))
  const held = [await open(), await open(), await open()]
  const extra = await open().catch(() => null)
  if (extra) await Promise.race([closed(extra), new Promise((_, fail) => setTimeout(() => fail(new Error('the fourth connection stayed open')), 200))])
  const started = Date.now()
  await Promise.race([Promise.all(held.map(closed)), new Promise((_, fail) => setTimeout(() => fail(new Error('idle connections stayed open')), 3000))])
  assert.ok(Date.now() - started < 3000)
  assert.equal((await fetch(`http://127.0.0.1:${pairing.port}/p/${pairing.code}`)).status, 200)
  assert.equal(await pairing.done, 'downloaded')
})

test('serve: the code expires', async () => {
  const pairing = await startPairing({ bytes: Buffer.from('x'), host: '127.0.0.1', ttlMs: 50 })
  assert.equal(await pairing.done, 'expired')
  await assert.rejects(fetch(`http://127.0.0.1:${pairing.port}/p/${pairing.code}`))
})

test('without a terminal the key commands go to a page and never ask on the terminal, and verify still works', () => {
  const keyDir = mkdtempSync(join(tmpdir(), 'mpstudio-key-'))
  const env = { MPSTUDIO_KEY_DIR: keyDir }
  const dir = cleanProject()
  for (const args of [['key', 'protect'], ['key', 'unprotect'], ['key', 'export', join(keyDir, 'copy.pem')]]) {
    const r = run(args, env, '')
    assert.equal(r.status, 1, args.join(' '))
    assert.match(r.stdout, /no author key yet/, args.join(' '))
  }
  const restore = run(['key', 'import', join(keyDir, 'copy.pem'), '--wait', '1'], env, '')
  assert.equal(restore.status, 4)
  assert.match(restore.stdout, /^waiting-for-person: key-restore; /m)
  assert.equal(run(['key'], env, '').status, 2)
  assert.equal(existsSync(join(keyDir, 'author-ed25519.pem')), false)

  const bad = join(dir, 'order.mpsg')
  writeFileSync(bad, makeFixtures().cases.find(c => c.code === 'zip_order').bytes)
  const rejected = run(['verify', bad])
  assert.equal(rejected.status, 1)
  assert.match(rejected.stdout, /^REJECTED zip_order/)
  const good = join(dir, 'valid.mpsg')
  writeFileSync(good, makeFixtures().valid)
  assert.match(run(['verify', good]).stdout, /^OK fixture /)
})

test('author keys: created owner-only, refused inside a repository, encrypted backup exported and imported', async () => {
  const { createAuthorKey, exportAuthorKey, importAuthorKey, authorKeyFingerprint, authorKeyInfo } = await import('../src/core/authorkey.js')
  const { mkdirSync, statSync } = await import('node:fs')
  const dir = join(mkdtempSync(join(tmpdir(), 'mpstudio-key-')), 'keys')
  const { file } = await createAuthorKey(dir)
  // Windows reports 0666 for every file: mode bits there do not say who can read it, and the product says so (permissions: 'not verified on this platform').
  if (process.platform === 'win32') assert.equal((await authorKeyInfo(dir)).permissions, 'not verified on this platform')
  else assert.equal(statSync(file).mode & 0o777, 0o600)
  await assert.rejects(createAuthorKey(dir), /already exists/)
  const print = await authorKeyFingerprint(dir)
  assert.match(print, /^([0-9a-f]{4} ){7}[0-9a-f]{4}$/)

  const backup = join(mkdtempSync(join(tmpdir(), 'mpstudio-key-')), 'backup.json')
  const backupPassphrase = 'backup passphrase one'
  await exportAuthorKey(dir, backup, { backupPassphrase })
  if (process.platform !== 'win32') assert.equal(statSync(backup).mode & 0o777, 0o600)
  await assert.rejects(exportAuthorKey(dir, backup, { backupPassphrase }), /already exists/)
  const other = join(mkdtempSync(join(tmpdir(), 'mpstudio-key-')), 'other')
  await importAuthorKey(other, backup, { backupPassphrase })
  assert.equal(await authorKeyFingerprint(other), print)

  const repo = mkdtempSync(join(tmpdir(), 'mpstudio-repo-'))
  mkdirSync(join(repo, '.git'))
  await assert.rejects(createAuthorKey(join(repo, 'keys')), /inside the git repository/)
  await assert.rejects(exportAuthorKey(dir, join(repo, 'copy.pem'), { backupPassphrase }), /inside the git repository/)
})

test('the refusal rule: a terminal is not enough when an agent or CI marker is set', async () => {
  const { refusalReason } = await import('../src/core/interactive.js')
  const tty = { isTTY: true }
  assert.equal(refusalReason({}, tty, tty), null)
  assert.match(refusalReason({}, { isTTY: false }, tty), /not running in an interactive terminal/)
  assert.match(refusalReason({}, tty, { isTTY: undefined }), /not running in an interactive terminal/)
  for (const name of ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CODEX_SANDBOX', 'CI']) assert.match(refusalReason({ [name]: '1' }, tty, tty), new RegExp(name))
})

test('check passes a clean project and fails a broken one', { skip: chrome ? false : 'no system Chrome' }, () => {
  const good = run(['check', cleanProject(), '--out', mkdtempSync(join(tmpdir(), 'mpstudio-out-'))])
  assert.equal(good.status, 0, good.stdout + good.stderr)
  assert.match(good.stdout, /probe step \d+ \(the game's own value, shortened\): \{"state":"play","score":\d+\}/)
  assert.match(good.stdout, /audio ok: assets\/tone\.wav/)

  const out = mkdtempSync(join(tmpdir(), 'mpstudio-out-'))
  const bad = run(['check', cleanProject({ extraHtml: '<script>window.x = 1</script>', extraJs: 'fetch("https://example.com/").catch(() => {})\nsetTimeout(() => { throw new Error("kaboom") }, 50)\n', highAudio: true }), '--out', out])
  assert.equal(bad.status, 1)
  assert.match(bad.stdout, /error: CSP violation: script-src-elem inline/)
  assert.match(bad.stdout, /error: CSP violation: connect-src https:\/\/example\.com/)
  assert.match(bad.stdout, /error: uncaught: kaboom/)
  assert.match(bad.stdout, /error: assets\/tone\.wav: high-frequency content/)
  assert.match(bad.stdout, /warning: main\.js: https:\/\/example\.com/)
  assert.equal(existsSync(join(out, 'screenshot.png')), true)
})

test('contracts/UPSTREAM.json pins every contract file by sha256', () => {
  const root = fileURLToPath(new URL('../contracts/', import.meta.url))
  const upstream = JSON.parse(readFileSync(join(root, 'UPSTREAM.json'), 'utf8'))
  assert.equal(upstream.status, 'proposal')
  for (const f of upstream.files) assert.equal(createHash('sha256').update(readFileSync(join(root, f.path))).digest('hex'), f.sha256, f.path)
})
