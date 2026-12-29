// Several games signed with one passphrase, and the done page's key buttons, end to end: real
// exports (build, browser checks, signing), a passphrase-protected key with the slow key derivation,
// the command line and MCP, and the pages driven in a real browser. What the person types must not
// reach any output or result.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { authorKeyState, createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { readHistory } from '../src/core/history.js'
import { readPackage } from '../src/core/zip-read.js'
import { exportFlow, exportManyFlow } from '../src/handoff/flows.js'
import { startHandoff } from '../src/handoff/server.js'
import { answer, chrome, cleanProject, connectMcp, request, spawnCli } from './helpers.mjs'

const KEY_PASS = 'row three flows sentinel passphrase'
const BACKUP_PASS = 'row three flows sentinel backup'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-manyf-${name}-`))
const envFor = () => ({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
const urlIn = (line) => line.slice(line.indexOf('http'))
const skip = chrome ? false : 'no system Chrome'

test.after(() => stopEsbuild())

function project(id) {
  const dir = cleanProject()
  writeFileSync(join(dir, 'game.json'), JSON.stringify({ id, title: `Game ${id}`, version: '0.1.0', entry: 'index.html', tags: ['arcade'], assets: { groups: { boot: ['assets/tone.wav'] } } }))
  return dir
}

async function launch() {
  const { chromium } = await import('playwright-core')
  return chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
}

test('in a real browser: two games listed on one page, the passphrase typed once, both signed, read back and recorded', { skip }, async () => {
  const env = envFor()
  await createAuthorKey(env.MPSTUDIO_KEY_DIR, { passphrase: KEY_PASS })
  const print = (await authorKeyState(env.MPSTUDIO_KEY_DIR)).fingerprint
  const out = temp('out')
  const cli = spawnCli(['export', project('alpha'), project('beta'), '--out-dir', out, '--key-dir', env.MPSTUDIO_KEY_DIR], env)
  const browser = await launch()
  try {
    const line = await cli.waitFor(/^waiting-for-person: passphrase; open this page/, 240000)
    const context = await browser.newContext({ locale: 'en-US' })
    const page = await context.newPage()
    await page.goto(urlIn(line))
    await page.waitForSelector('#pass')
    assert.equal(await page.locator('h1').textContent(), 'Type your passphrase to sign 2 games')
    const listed = await page.locator('#summary').textContent()
    for (const want of ['alpha.mpsg', 'beta.mpsg', 'Game alpha', 'Game beta', 'Game 1 of 2', 'Game 2 of 2']) assert.ok(listed.includes(want), want)
    await page.fill('#pass', 'not the passphrase')
    await page.click('#sign')
    await page.waitForSelector('#err:has-text("Tries left: 2")')
    await page.fill('#pass', KEY_PASS)
    await page.click('#sign')
    await page.waitForSelector('h1:has-text("Your game files are ready")', { timeout: 60000 })
    const done = await page.locator('main').textContent()
    assert.ok(done.includes('alpha.mpsg') && done.includes('beta.mpsg'))
    assert.equal(await cli.exited, 0, cli.out() + cli.err())
  } finally {
    cli.child.kill()
    await browser.close()
  }
  for (const text of [cli.out(), cli.err()]) assert.ok(!text.includes(KEY_PASS), 'the passphrase reached the output')
  for (const id of ['alpha', 'beta']) {
    const r = readPackage(readFileSync(join(out, `${id}.mpsg`)))
    assert.equal(r.ok, true, `${id}: ${r.code} ${r.detail}`)
    assert.equal(r.fingerprint.replace(/[^0-9a-f]/g, ''), print.replace(/[^0-9a-f]/g, ''))
    const history = await readHistory(id, { folder: env.MPSTUDIO_STATE_DIR, keyFolder: env.MPSTUDIO_KEY_DIR })
    assert.equal(history.length, 1, `${id} recorded once`)
    assert.match(cli.out(), new RegExp(`^exported: .*${id}\\.mpsg$`, 'm'))
  }
})

test('in a real browser: after a single export the done page offers "Back up the key" (no passphrase button for a protected key) and the backup finishes on the same page', { skip }, async () => {
  const env = envFor()
  await createAuthorKey(env.MPSTUDIO_KEY_DIR, { passphrase: KEY_PASS })
  const cli = spawnCli(['export', project('gamma')], env)
  const browser = await launch()
  try {
    const line = await cli.waitFor(/^waiting-for-person: passphrase; open this page/, 240000)
    const context = await browser.newContext({ locale: 'en-US', acceptDownloads: true })
    const page = await context.newPage()
    await page.goto(urlIn(line))
    await page.fill('#pass', KEY_PASS)
    await page.click('#sign')
    await page.waitForSelector('#do-backup', { timeout: 60000 })
    assert.equal(await page.locator('#do-protect').count(), 0, 'a protected key is not offered a passphrase')
    await cli.waitFor(/^the done page offers the person the key pages/)
    assert.match(cli.out(), /^exported: gamma\.mpsg$/m, 'the export is reported before the page is followed')
    await page.click('#do-backup')
    await page.waitForSelector('#backup')
    await page.fill('#current', KEY_PASS)
    await page.fill('#backup', BACKUP_PASS)
    await page.fill('#again', BACKUP_PASS)
    const downloading = page.waitForEvent('download')
    await page.click('#go')
    const download = await downloading
    assert.match(download.suggestedFilename(), /^motionpad-key-[0-9a-f]{4}\.mpkey$/)
    await page.waitForSelector('text=Did the backup file save?')
    await page.click('#go')
    assert.equal(await cli.exited, 0, cli.out() + cli.err())
  } finally {
    cli.child.kill()
    await browser.close()
  }
  assert.match(cli.out(), /^backed up: the person confirmed on the page that they saved the encrypted backup/m)
  assert.equal((await authorKeyState(env.MPSTUDIO_KEY_DIR)).backedUp, true)
  for (const text of [cli.out(), cli.err()]) for (const secret of [KEY_PASS, BACKUP_PASS]) assert.ok(!text.includes(secret), 'a passphrase reached the output')
})

test('the export that creates the key opens a done page offering a passphrase and a backup; close ends it', async () => {
  const env = envFor()
  const pages = []
  const r = await exportFlow({
    projectDir: project('delta'),
    keyFolder: env.MPSTUDIO_KEY_DIR,
    stateFolder: env.MPSTUDIO_STATE_DIR,
    startPage: async (options) => { const page = await startHandoff({ ...options, opener: async () => ({ opened: true }) }); pages.push(page); return page },
  })
  assert.equal(r.ok, true, r.message)
  assert.equal(r.keyCreated, true)
  assert.equal(pages.length, 1)
  const s = JSON.parse((await request(pages[0], { path: '/api/state', token: true })).text)
  assert.deepEqual([s.kind, s.file, s.keyActions], ['done', 'delta.mpsg', ['protect', 'backup']])
  assert.ok(r.notices.some((n) => /done page offers the person to set a passphrase/.test(n)))
  assert.equal(JSON.parse((await answer(pages[0], { action: 'close' })).text).ok, true)
  assert.equal(await r.after.done, null)
})

test('through MCP: export_many signs two games with a key without a passphrase, without a page, and lists them', async () => {
  const env = envFor()
  await createAuthorKey(env.MPSTUDIO_KEY_DIR)
  const dirs = ['eps', 'zeta'].map(project)
  const mcp = await connectMcp({ env })
  try {
    const r = await mcp.client.callTool({ name: 'export_many', arguments: { projectDirs: dirs } }, undefined, { timeout: 600000 })
    const text = r.content.map((c) => c.text).join('\n')
    assert.equal(r.isError ?? false, false, text)
    assert.equal(r.structuredContent.state, 'done')
    assert.deepEqual(r.structuredContent.result.games.map((g) => [g.ok, g.file]), [[true, 'eps.mpsg'], [true, 'zeta.mpsg']])
    assert.match(text, /^exported: eps\.mpsg$/m)
    // Said once for both games, and the same in the fields.
    assert.deepEqual(text.split('\n').filter((l) => l.startsWith('next: ')).map((l) => l.split(' ')[1]), ['Back', 'Try', 'Upload', 'If'], 'the last one offers a preview video, which neither game has')
    assert.match(r.structuredContent.result.next.upload, /^Upload the files yourself .*MotionPad Plaza/)
    const again = await mcp.client.callTool({ name: 'export_many', arguments: { projectDirs: dirs } }, undefined, { timeout: 600000 })
    assert.equal(again.isError, true)
    assert.match(again.content.map((c) => c.text).join('\n'), /eps\.mpsg already exists; nothing was built or signed/)
    assert.ok(!again.content.map((c) => c.text).join('\n').includes(dirs[0]), 'no project folder in the reply')
  } finally { await mcp.close() }
})

test('at a terminal: one confirmation listing both games, the passphrase asked once, both signed and recorded', async () => {
  const env = envFor()
  await createAuthorKey(env.MPSTUDIO_KEY_DIR, { passphrase: KEY_PASS })
  const out = temp('out')
  const asked = { confirm: [], passphrase: 0, backup: 0 }
  const r = await exportManyFlow({
    projectDirs: [project('eta'), project('theta')],
    outDir: out,
    keyFolder: env.MPSTUDIO_KEY_DIR,
    stateFolder: env.MPSTUDIO_STATE_DIR,
    interactive: true,
    terminalPrompts: {
      confirm: async (lines, options) => { asked.confirm.push(options?.items?.length ?? 0); return true },
      askPassphrase: async () => { asked.passphrase++; return KEY_PASS },
      confirmNoBackup: async () => { asked.backup++; return true },
    },
  })
  assert.equal(r.ok, true, r.message)
  assert.deepEqual(asked, { confirm: [2], passphrase: 1, backup: 1 })
  for (const id of ['eta', 'theta']) {
    assert.equal(readPackage(readFileSync(join(out, `${id}.mpsg`))).ok, true)
    assert.equal((await readHistory(id, { folder: env.MPSTUDIO_STATE_DIR, keyFolder: env.MPSTUDIO_KEY_DIR })).length, 1)
  }
  assert.deepEqual(r.games.map((g) => g.file), [join(out, 'eta.mpsg'), join(out, 'theta.mpsg')])
  // A person at a terminal gets the command for the key that signed, with its folder.
  assert.ok(r.next.backupCommand.includes('--key-dir ') && r.next.backupCommand.includes(env.MPSTUDIO_KEY_DIR), r.next.backupCommand)
})
