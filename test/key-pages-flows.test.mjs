// The key pages end to end with passphrase-protected keys and real backups (the slow key
// derivation): through the command line, through MCP, and once in a real browser. What the person
// types and the key and backup bytes must not reach any output, result or record.
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { authorKeyState, createAuthorKey, importAuthorKey, KEY_FILE, loadAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { fingerprint, rawPublicKey } from '../src/core/keys.js'
import { keyPageFlow } from '../src/handoff/key-flows.js'
import { answer, chrome, cleanProject, connectMcp, pageOf, request, spawnCli } from './helpers.mjs'

const KEY_PASS = 'first sentinel passphrase'
const NEW_PASS = 'second sentinel passphrase'
const BACKUP_PASS = 'third sentinel backup passphrase'
const SECRETS = [KEY_PASS, NEW_PASS, BACKUP_PASS]
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-kpf-${name}-`))
const envFor = () => ({ MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') })
const urlIn = (line) => line.slice(line.indexOf('http'))
const post = async (page, body) => JSON.parse((await answer(page, body)).text)
const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]))

test.after(() => stopEsbuild())

/** Fails when any text carries a passphrase, key or backup bytes, or a download id. */
function assertClean(texts, { ids = [] } = {}) {
  for (const text of texts) {
    for (const secret of [...SECRETS, ...ids]) assert.ok(!text.includes(secret), `a secret reached: ${text.slice(0, 200)}`)
    assert.doesNotMatch(text, /-----BEGIN|"ct"|"tag"|"salt"/, 'key or backup bytes reached')
  }
}

async function download(page, path) {
  const r = await request(page, { path, headers: { 'sec-fetch-site': 'same-origin' } })
  assert.equal(r.status, 200)
  return r.text
}

/** What the person does once the file is in their downloads: the backup is recorded only on this. */
async function saved(page) {
  for (let i = 0; i < 100; i++) {
    const s = JSON.parse((await request(page, { path: '/api/state', token: true })).text)
    if (s.step === 'confirm') break
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.equal((await post(page, { saved: true })).ok, true)
}

test('command line without a terminal: protect, back up (download), and the backup restores with key import; nothing secret is printed', async () => {
  const env = envFor()
  await createAuthorKey(env.MPSTUDIO_KEY_DIR)
  const print = (await authorKeyState(env.MPSTUDIO_KEY_DIR)).fingerprint
  const outputs = []
  const ids = []

  const protect = spawnCli(['key', 'protect'], env)
  try {
    const page = pageOf(urlIn(await protect.waitFor(/^waiting-for-person: key-protect; open this page/)))
    assert.equal((await post(page, { next: KEY_PASS, again: `${KEY_PASS}x` })).error, 'mismatch')
    assert.equal((await post(page, { next: 'short', again: 'short' })).error, 'short')
    assert.equal((await post(page, { next: KEY_PASS, again: KEY_PASS })).ok, true)
    assert.equal(await protect.exited, 0, protect.out() + protect.err())
  } finally { protect.child.kill() }
  outputs.push(protect.out(), protect.err())
  assert.match(protect.out(), /^the key is now protected/m)
  assert.equal((await authorKeyState(env.MPSTUDIO_KEY_DIR)).protected, true)

  const backup = spawnCli(['key', 'backup'], env)
  let file
  try {
    const page = pageOf(urlIn(await backup.waitFor(/^waiting-for-person: key-backup; open this page/)))
    assert.equal((await post(page, { current: 'not the passphrase', backup: BACKUP_PASS, again: BACKUP_PASS })).error, 'wrong')
    const r = await post(page, { current: KEY_PASS, backup: BACKUP_PASS, again: BACKUP_PASS })
    assert.equal(r.name, `motionpad-key-${print.replace(/ /g, '').slice(0, 4)}.mpkey`)
    ids.push(r.download.slice('/download/'.length))
    file = join(temp('dl'), r.name)
    writeFileSync(file, await download(page, r.download), { mode: 0o600 })
    assert.equal((await authorKeyState(env.MPSTUDIO_KEY_DIR)).backedUp, false, 'a sent download alone is not recorded')
    await saved(page)
    assert.equal(await backup.exited, 0, backup.out() + backup.err())
  } finally { backup.child.kill() }
  outputs.push(backup.out(), backup.err())
  assert.match(backup.out(), /^backed up: the person confirmed on the page that they saved the encrypted backup/m)
  const after = await authorKeyState(env.MPSTUDIO_KEY_DIR)
  assert.equal(after.backedUp, true, 'recorded once the person said the file was saved')

  const elsewhere = join(temp('restore'), 'k')
  const restored = await importAuthorKey(elsewhere, file, { backupPassphrase: BACKUP_PASS })
  assert.equal(fingerprint(rawPublicKey(restored.key)), print, 'the downloaded backup restores, with the existing reader, to the same key')
  assert.equal(restored.plaintext, false)

  assertClean([...outputs, readFileSync(join(env.MPSTUDIO_KEY_DIR, 'author-ed25519.meta.json'), 'utf8')], { ids })
})

test('unprotect needs the current passphrase and the tick; a restore of an encrypted backup over a backed-up key needs the typed confirmation', async () => {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys, { passphrase: KEY_PASS })
  const flow = await keyPageFlow({ task: 'unprotect', keyFolder: keys, openBrowser: false })
  const page = pageOf(flow.url)
  assert.equal((await post(page, { current: KEY_PASS })).error, 'acknowledge')
  assert.equal((await post(page, { current: 'wrong passphrase', acknowledge: true })).error, 'wrong')
  assert.equal((await authorKeyState(keys)).protected, true)
  assert.equal((await post(page, { current: KEY_PASS, acknowledge: true })).ok, true)
  const r = await flow.done
  assert.deepEqual({ ok: r.ok, task: r.task, protected: r.protected }, { ok: true, task: 'unprotect', protected: false })
  assert.equal((await authorKeyState(keys)).protected, false)
  assertClean([JSON.stringify(r)])

  // A second key with a backup on record, and an encrypted backup of the first.
  const backup = await keyPageFlow({ task: 'backup', keyFolder: keys, openBrowser: false })
  const b = await post(pageOf(backup.url), { backup: BACKUP_PASS, again: BACKUP_PASS })
  const text = await download(pageOf(backup.url), b.download)
  await saved(pageOf(backup.url))
  await backup.done
  const other = join(temp('keys2'), 'k')
  await createAuthorKey(other)
  const otherBackup = await keyPageFlow({ task: 'backup', keyFolder: other, openBrowser: false })
  const ob = await post(pageOf(otherBackup.url), { backup: NEW_PASS, again: NEW_PASS })
  await download(pageOf(otherBackup.url), ob.download)
  await saved(pageOf(otherBackup.url))
  await otherBackup.done
  const otherPrint = (await authorKeyState(other)).fingerprint
  const before = readFileSync(join(other, KEY_FILE))

  const restore = await keyPageFlow({ task: 'restore', keyFolder: other, openBrowser: false })
  const rp = pageOf(restore.url)
  assert.equal((await post(rp, { file: text, backup: 'not the backup passphrase' })).error, 'unreadable')
  assert.equal((await post(rp, { file: text, backup: BACKUP_PASS })).ok, true)
  assert.equal((await post(rp, { next: KEY_PASS, again: KEY_PASS })).error, 'confirm')
  assert.deepEqual(readFileSync(join(other, KEY_FILE)), before, 'nothing replaced without the typed characters')
  assert.equal((await post(rp, { confirm: otherPrint.slice(0, 4), next: NEW_PASS, again: NEW_PASS })).ok, true)
  const rr = await restore.done
  assert.equal(rr.replaced, otherPrint)
  assert.equal(rr.protected, true)
  const now = await authorKeyState(other)
  assert.equal(now.fingerprint, rr.fingerprint)
  assert.equal(now.backedUp, true, 'an encrypted backup that was restored counts as a backup of that key')
  await loadAuthorKey(other, { passphrase: NEW_PASS })
  assertClean([JSON.stringify(rr)])
})

test('through MCP: key_protect and key_backup end through handoff_status with public facts only, and an export after them records no secret', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const env = envFor()
  await createAuthorKey(env.MPSTUDIO_KEY_DIR)
  const { client, close, stderr } = await connectMcp({ env })
  const seen = []
  const ids = []
  const call = async (name, args) => {
    const r = await client.callTool({ name, arguments: args })
    seen.push(JSON.stringify(r))
    return r
  }
  try {
    const p = await call('key_protect', {})
    assert.equal(p.structuredContent.state, 'waiting-for-person')
    assert.equal((await post(pageOf(p.structuredContent.url), { next: KEY_PASS, again: KEY_PASS })).ok, true)
    const ps = await call('handoff_status', { handoff: p.structuredContent.handoff, waitSeconds: 10 })
    assert.equal(ps.structuredContent.state, 'done')
    assert.equal(ps.structuredContent.result.protected, true)

    const b = await call('key_backup', {})
    const page = pageOf(b.structuredContent.url)
    const r = await post(page, { current: KEY_PASS, backup: BACKUP_PASS, again: BACKUP_PASS })
    ids.push(r.download.slice('/download/'.length))
    await download(page, r.download)
    await saved(page)
    const bs = await call('handoff_status', { handoff: b.structuredContent.handoff, waitSeconds: 10 })
    assert.equal(bs.structuredContent.state, 'done')
    assert.equal(bs.structuredContent.result.backedUp, true)
    assert.match(bs.structuredContent.result.at, /^\d{4}-/)
    assert.deepEqual(Object.keys(bs.structuredContent.result).sort(), ['at', 'backedUp', 'fingerprint', 'notices', 'task'])

    const dir = cleanProject()
    const e = await call('export', { projectDir: dir })
    assert.equal(e.structuredContent.state, 'waiting-for-person')
    assert.equal((await post(pageOf(e.structuredContent.url), { passphrase: KEY_PASS })).ok, true)
    let es
    for (let i = 0; i < 60; i++) {
      es = await call('handoff_status', { handoff: e.structuredContent.handoff, waitSeconds: 5 })
      if (es.structuredContent.state !== 'waiting-for-person') break
    }
    assert.equal(es.structuredContent.state, 'done', JSON.stringify(es.structuredContent))
  } finally { await close() }
  assertClean([...seen, stderr(), ...filesUnder(env.MPSTUDIO_STATE_DIR).map((f) => readFileSync(f, 'utf8'))], { ids })
})

test('in a real browser: set a passphrase, download a backup, restore it into an empty key folder; a dangerous button is not focused and Enter does not press it', { skip: chrome ? false : 'no system Chrome' }, async () => {
  const { chromium } = await import('playwright-core')
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys)
  const print = (await authorKeyState(keys)).fingerprint
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
  try {
    const context = await browser.newContext({ locale: 'en-US', acceptDownloads: true })
    const tab = await context.newPage()
    const failures = []
    tab.on('console', (m) => { if (m.type() === 'error') failures.push(m.text()) })

    const protect = await keyPageFlow({ task: 'protect', keyFolder: keys, openBrowser: false })
    await tab.goto(protect.url)
    await tab.waitForSelector('#next')
    assert.ok(!tab.url().includes('t='))
    await tab.fill('#next', KEY_PASS)
    await tab.fill('#again', KEY_PASS)
    await tab.press('#again', 'Enter')
    await tab.waitForSelector('text=Your author key now has a passphrase')
    assert.equal((await protect.done).protected, true)

    const backup = await keyPageFlow({ task: 'backup', keyFolder: keys, openBrowser: false })
    await tab.goto(backup.url)
    await tab.waitForSelector('#backup')
    assert.match(await tab.textContent('main'), /Do not save the backup in a game project or a git repository/)
    await tab.fill('#current', KEY_PASS)
    await tab.fill('#backup', BACKUP_PASS)
    await tab.fill('#again', BACKUP_PASS)
    const [file] = await Promise.all([tab.waitForEvent('download'), tab.click('#go')])
    assert.match(file.suggestedFilename(), /^motionpad-key-[0-9a-f]{4}\.mpkey$/)
    const saved = join(temp('dl'), file.suggestedFilename())
    await file.saveAs(saved)
    await tab.waitForSelector('text=Did the backup file save?')
    assert.notEqual(await tab.evaluate(() => document.activeElement?.id), 'go', 'the saved button is not focused')
    assert.equal(await tab.getAttribute('#go', 'type'), 'button', 'Enter does not press it')
    assert.equal((await authorKeyState(keys)).backedUp, false)
    await tab.click('#go')
    await tab.waitForSelector('text=Your key is backed up')
    const b = await backup.done
    assert.equal(b.backedUp, true)
    assert.ok(!(await tab.content()).includes(BACKUP_PASS))

    const replace = await keyPageFlow({ task: 'replace', keyFolder: keys, openBrowser: false })
    await tab.goto(replace.url)
    await tab.waitForSelector('#confirm')
    assert.equal(await tab.evaluate(() => document.activeElement?.id), 'confirm', 'the typed field has the focus, not the button')
    assert.equal(await tab.getAttribute('#go', 'type'), 'button')
    await tab.fill('#confirm', print.slice(0, 4))
    await tab.press('#confirm', 'Enter')
    await tab.waitForTimeout(500)
    assert.equal((await authorKeyState(keys)).fingerprint, print, 'Enter did not replace the key')
    await tab.click('#cancel')
    assert.equal((await replace.done).reason, 'cancelled')

    const empty = join(temp('restore'), 'k')
    const restore = await keyPageFlow({ task: 'restore', keyFolder: empty, openBrowser: false })
    await tab.goto(restore.url)
    await tab.waitForSelector('#file')
    assert.doesNotMatch(await tab.textContent('main'), /null|undefined/)
    await tab.setInputFiles('#file', saved)
    await tab.fill('#backup', BACKUP_PASS)
    await tab.click('#go')
    await tab.waitForSelector('text=Check the key in the backup')
    assert.match(await tab.textContent('.facts'), new RegExp(print))
    await tab.click('#go')
    await tab.waitForSelector('text=Your author key is restored')
    assert.doesNotMatch(await tab.textContent('main'), /null|undefined/)
    const r = await restore.done
    assert.equal(r.fingerprint, print)
    assert.equal((await authorKeyState(empty)).fingerprint, print)
    assert.deepEqual(failures.filter((f) => /Content Security Policy/i.test(f)), [])
  } finally {
    await browser.close()
  }
})
