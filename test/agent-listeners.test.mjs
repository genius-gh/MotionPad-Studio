import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { stopEsbuild } from '../src/core/build.js'
import { startPairing } from '../src/core/pair.js'
import { dashboardFlow, pairFlow, waitingLine } from '../src/handoff/flows.js'
import { answer, cleanProject, MP, pageOf, request, run, spawnCli } from './helpers.mjs'
import { makeFixtures } from './make-fixtures.mjs'

const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-al-${name}-`))
const envFor = () => ({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
const state = async (page) => JSON.parse((await request(page, { path: '/api/state', token: true })).text)
const refused = (port) => request({ port }, { path: '/' }).then(() => false, () => true)

test.after(() => stopEsbuild())

test('pair without a terminal opens the scan page, shows waiting, then downloaded after the phone fetched the package', async () => {
  const file = join(temp('pkg'), 'game.mpsg')
  writeFileSync(file, makeFixtures().valid)
  const cli = spawnCli(['pair', file, '--host', '127.0.0.1'])
  try {
    const line = await cli.waitFor(/^waiting-for-person: scan; open this page in a browser: http:\/\/127\.0\.0\.1:\d+\/#t=/)
    assert.equal(cli.child.exitCode, null, 'the line comes while the command still waits')
    const page = pageOf(line.slice(line.indexOf('http')))
    const shown = await state(page)
    assert.equal(shown.kind, 'scan')
    assert.equal(shown.status, 'waiting')
    assert.ok(shown.qr)
    const pairing = new URL(shown.url)
    const got = await fetch(`http://127.0.0.1:${pairing.port}${pairing.pathname}`)
    assert.equal(got.status, 200)
    await got.arrayBuffer()
    for (let i = 0; i < 50 && (await state(page)).status !== 'downloaded'; i++) await new Promise((r) => setTimeout(r, 100))
    assert.equal((await state(page)).status, 'downloaded')
    assert.equal(await cli.exited, 0)
    assert.match(cli.out(), /downloaded; the code is spent/)
  } finally { cli.child.kill() }
})

test('pair with two addresses lists them on the page and starts the listener on the one picked', async () => {
  const file = join(temp('pkg'), 'game.mpsg')
  writeFileSync(file, makeFixtures().valid)
  const waiting = []
  const flow = await pairFlow({
    file,
    addresses: ['192.0.2.10', '198.51.100.7'],
    openBrowser: false,
    onWaiting: (w) => waiting.push(w),
    // Bind loopback; the picked documentation address is only what gets advertised.
    start: (o) => startPairing({ ...o, host: '127.0.0.1' }),
  })
  const page = pageOf(flow.url)
  assert.deepEqual(waiting.map((w) => w.what), ['choose-address'])
  assert.equal(flow.state().status, 'choosing')
  assert.deepEqual((await state(page)).addresses, ['192.0.2.10', '198.51.100.7'])
  assert.equal((await answer(page, { choice: 1 })).status, 200)
  const pairing = await flow.ready
  assert.match(pairing.url, /^http:\/\/198\.51\.100\.7:\d+\/p\//)
  assert.equal(flow.state().status, 'waiting')
  const shown = await state(page)
  assert.deepEqual(shown.addresses, [])
  assert.equal(shown.url, pairing.url)
  assert.equal((await fetch(`http://127.0.0.1:${pairing.port}${new URL(pairing.url).pathname}`)).status, 200)
  assert.deepEqual(await flow.done, { ok: true, reason: 'downloaded' })
  await state(page)
})

test('pair: cancelling the address page ends the flow as cancelled and frees the page', async () => {
  const file = join(temp('pkg'), 'game.mpsg')
  writeFileSync(file, makeFixtures().valid)
  const flow = await pairFlow({ file, addresses: ['192.0.2.10', '198.51.100.7'], openBrowser: false })
  const page = pageOf(flow.url)
  await answer(page, { cancel: true })
  await assert.rejects(flow.ready, (e) => e.code === 'HANDOFF_CANCELLED')
  assert.deepEqual(await flow.done, { ok: false, reason: 'cancelled' })
  await new Promise((r) => setTimeout(r, 2600))
  assert.equal(await refused(page.port), true)
})

test('pair and preview --sensor print the waiting line first, and a wrong file is rejected', async () => {
  const bad = join(temp('pkg'), 'bad.mpsg')
  writeFileSync(bad, 'not a package')
  const r = run(['pair', bad, '--host', '127.0.0.1'], {}, '')
  assert.equal(r.status, 1)
  assert.match(r.stdout, /^REJECTED /)

  const dir = cleanProject()
  const cli = spawnCli(['preview', dir, '--sensor', '--host', '127.0.0.1'])
  try {
    const line = await cli.waitFor(/^waiting-for-person: scan; /)
    const shown = await state(pageOf(line.slice(line.indexOf('http'))))
    assert.equal(shown.kind, 'scan')
    assert.match(shown.url, /^http:\/\/127\.0\.0\.1:\d+\/s\//)
    await cli.waitFor(/^open http:\/\/127\.0\.0\.1:\d+/)
  } finally {
    cli.child.kill()
    await cli.exited
  }
})

test('keygen and key show work without a terminal: no passphrase, public facts only, no folder path', () => {
  const env = envFor()
  const made = run(['keygen'], env, '')
  assert.equal(made.status, 0, made.stderr)
  assert.match(made.stdout, /^fingerprint: [0-9a-f ]+$/m)
  assert.match(made.stdout, /no passphrase/)
  assert.match(made.stdout, new RegExp(`${MP} key backup`))
  assert.doesNotMatch(made.stdout, /key export/)
  assert.ok(!made.stdout.includes(env.MPSTUDIO_KEY_DIR))
  const again = run(['keygen'], env, '')
  assert.equal(again.status, 1, 'an existing key is not replaced without --force')
  const shown = run(['key', 'show'], env, '')
  assert.equal(shown.status, 0, shown.stderr)
  assert.match(shown.stdout, /author key: present, fingerprint /)
  assert.ok(!/key file:/.test(shown.stdout) && !shown.stdout.includes(env.MPSTUDIO_KEY_DIR))
})

test('dashboardFlow opens the browser once, and not under MPSTUDIO_NO_OPEN or openBrowser false', async () => {
  const dir = cleanProject()
  const calls = []
  const opener = (url, o) => { calls.push([url, o]); return { opened: true } }
  const fake = async () => ({ url: 'http://127.0.0.1:1/#t=x', address: '127.0.0.1:1', close: async () => {} })
  const a = await dashboardFlow({ projectDir: dir, env: {}, start: fake, opener })
  assert.equal(a.opened, true)
  assert.equal(calls.length, 1)
  const { openInBrowser } = await import('../src/handoff/open.js')
  assert.equal((await openInBrowser('http://127.0.0.1:1/#t=x', { env: { MPSTUDIO_NO_OPEN: '1' } })).opened, false)
  const b = await dashboardFlow({ projectDir: dir, env: {}, openBrowser: false, start: fake })
  assert.equal(b.opened, false)
})

test('the waiting line says whether the page was opened', () => {
  assert.equal(waitingLine({ what: 'passphrase', url: 'http://127.0.0.1:1/#t=a', opened: true }), 'waiting-for-person: passphrase; the page is open in the person\'s browser')
  assert.match(waitingLine({ what: 'scan', url: 'u', opened: false }), /open this page in a browser: u$/)
})
