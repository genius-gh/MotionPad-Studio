// export through a real MCP client: finished in the call, or waiting for the person's passphrase on a page.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createAuthorKey } from '../src/core/authorkey.js'
import { stopEsbuild } from '../src/core/build.js'
import { answer, chrome, cleanProject, connectMcp, MP, pageOf, request } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'
const PASS = 'a throwaway passphrase for the page'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-mfe-${name}-`))
const call = (client, name, args) => client.callTool({ name, arguments: args })
const text = (r) => r.content.map((c) => c.text).join('\n')
const refused = (port) => request({ port }, { path: '/' }).then(() => false, () => true)

test.after(() => stopEsbuild())

async function protectedEnv() {
  const keys = join(temp('keys'), 'k')
  await createAuthorKey(keys, { passphrase: PASS })
  return { MPSTUDIO_KEY_DIR: keys, MPSTUDIO_STATE_DIR: temp('state') }
}

test('export with no key creates one and finishes in the call: file, next steps, no page', { skip }, async () => {
  const env = { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') }
  const dir = cleanProject()
  const { client, close, stderr } = await connectMcp({ env })
  try {
    const r = await call(client, 'export', { projectDir: dir })
    assert.ok(!r.isError, text(r))
    const s = r.structuredContent
    assert.equal(s.state, 'done')
    assert.equal(s.result.keyCreated, true)
    assert.equal(s.result.file, 'clean.mpsg')
    assert.ok(existsSync(join(dir, 'clean.mpsg')))
    assert.match(s.result.sha256, /^[0-9a-f]{64}$/)
    assert.match(s.result.next.upload, /Studio never uploads/)
    assert.deepEqual(Object.keys(s.result.next), ['backup', 'pair', 'upload', 'video', 'backupTool', 'pairTool'])
    assert.deepEqual([s.result.next.backupTool, s.result.next.pairTool], ['key_backup', 'pair'], 'the tools, where the command line gives its commands')
    assert.doesNotMatch(JSON.stringify(r), new RegExp(`${MP} [a-z]`))
    assert.match(s.result.next.upload, /MotionPad Plaza \(https:\/\/motionpad-plaza\.genius-gh\.com\/\)/)
    assert.match(s.result.next.backup, /no backup of it is recorded/)
    assert.match(text(r), /\nnext: Back up the author key .*\nnext: Try it on a phone .*\nnext: Upload /)
    assert.ok(s.result.notices.some((n) => /author identity of every game signed with it/.test(n) && /separate game/.test(n)))
    assert.equal(s.handoff, undefined)
    assert.deepEqual(Object.keys(s.result).sort(), ['bytes', 'file', 'fingerprint', 'keyCreated', 'next', 'notices', 'sha256', 'video'])
    const everything = JSON.stringify(r) + stderr()
    for (const secret of [env.MPSTUDIO_KEY_DIR, dir, 'PRIVATE KEY']) assert.ok(!everything.includes(secret), secret)

    // The next export does not replace the file.
    const second = await call(client, 'export', { projectDir: dir })
    assert.equal(second.structuredContent.result.keyCreated, false)
    assert.equal(second.structuredContent.result.file, 'clean-2.mpsg')
    assert.ok(readdirSync(dir).includes('clean.mpsg'))
  } finally { await close() }
})

test('a protected key: export answers waiting, the person types the passphrase on the page, handoff_status gives the result', { skip }, async () => {
  const env = await protectedEnv()
  const dir = cleanProject()
  const { client, close, stderr } = await connectMcp({ env })
  try {
    const started = Date.now()
    const r = await call(client, 'export', { projectDir: dir })
    const took = Date.now() - started
    assert.ok(!r.isError, text(r))
    const s = r.structuredContent
    assert.equal(s.state, 'waiting-for-person', text(r))
    assert.equal(s.what, 'passphrase')
    assert.ok(took < 60000, `the call came back after ${took} ms; it only runs the check, it does not wait for the person`)
    assert.match(s.tellThePerson, /passphrase/)
    assert.equal(s.opened, false)
    assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/#t=/)

    const again = await call(client, 'export', { projectDir: dir })
    assert.equal(again.structuredContent.handoff, s.handoff, 'a second export of the project returns the waiting one')

    const page = pageOf(s.url)
    assert.equal((await call(client, 'handoff_status', { handoff: s.handoff, waitSeconds: 0 })).structuredContent.state, 'waiting-for-person')
    assert.equal(JSON.parse((await answer(page, { passphrase: 'not it' })).text).error, 'wrong')
    assert.equal((await answer(page, { passphrase: PASS })).status, 200)

    const done = await call(client, 'handoff_status', { handoff: s.handoff, waitSeconds: 30 })
    assert.equal(done.structuredContent.state, 'done', text(done))
    const result = done.structuredContent.result
    assert.equal(result.file, 'clean.mpsg')
    assert.equal(result.keyCreated, false)
    assert.deepEqual(Object.keys(result).sort(), ['bytes', 'file', 'fingerprint', 'keyCreated', 'next', 'notices', 'sha256', 'video'])
    assert.match(result.next.pair, /the pair tool with file: "clean\.mpsg"/)
    assert.ok(existsSync(join(dir, 'clean.mpsg')))

    const gone = await call(client, 'handoff_status', { handoff: s.handoff })
    assert.equal(gone.isError, true)
    const everything = JSON.stringify([r, again, done, gone]) + text(done) + stderr()
    for (const secret of [PASS, 'not it', env.MPSTUDIO_KEY_DIR, dir]) assert.ok(!everything.includes(secret), `a secret reached the agent or the log: ${secret}`)
    // The page's private code is given only in the waiting answers (no browser was started), never later or in the log.
    assert.ok(!(JSON.stringify([done, gone]) + stderr()).includes(page.token))
  } finally { await close() }
})

test('the person cancelling the passphrase page ends the export as cancelled; nothing is signed', { skip }, async () => {
  const env = await protectedEnv()
  const dir = cleanProject()
  const { client, close } = await connectMcp({ env })
  try {
    const r = await call(client, 'export', { projectDir: dir })
    assert.equal(r.structuredContent.state, 'waiting-for-person', text(r))
    await answer(pageOf(r.structuredContent.url), { cancel: true })
    const done = await call(client, 'handoff_status', { handoff: r.structuredContent.handoff, waitSeconds: 20 })
    assert.equal(done.structuredContent.state, 'cancelled', text(done))
    assert.ok(!existsSync(join(dir, 'clean.mpsg')))
  } finally { await close() }
})

test('a game that fails its check: export says which error, with its code and what to do, as export_many does', { skip, timeout: 600000 }, async () => {
  const env = { MPSTUDIO_KEY_DIR: join(temp('keys'), 'k'), MPSTUDIO_STATE_DIR: temp('state') }
  await createAuthorKey(env.MPSTUDIO_KEY_DIR)
  const dir = cleanProject({ extraJs: "console.error('the door is stuck')" })
  const { client, close } = await connectMcp({ env })
  try {
    const run = (name, args) => client.callTool({ name, arguments: args }, undefined, { timeout: 280000 })
    const one = await run('export', { projectDir: dir })
    const many = await run('export_many', { projectDirs: [dir] })
    assert.deepEqual([one.isError, one.structuredContent.state], [true, 'stopped'])
    const { message, errors } = one.structuredContent.result
    assert.match(message, /the check failed; nothing was written/)
    assert.ok(errors.some((e) => /^E_CONSOLE_ERROR: .*the door is stuck.* \(next: .+\)$/.test(e)), JSON.stringify(errors))
    assert.deepEqual(many.structuredContent.result.failed[0].errors, errors, 'both tools say the same')
    for (const r of [one, many]) for (const e of errors) assert.ok(text(r).includes(`- ${e}`), text(r))
    assert.ok(!JSON.stringify([one, many]).includes(dir), 'no folder in the answers')
  } finally { await close() }
})

test('nobody answering the passphrase page in time ends the export as timeout', { skip }, async () => {
  const env = await protectedEnv()
  const dir = cleanProject()
  const { client, close } = await connectMcp({ env })
  try {
    const r = await call(client, 'export', { projectDir: dir, waitSeconds: 1 })
    assert.equal(r.structuredContent.state, 'waiting-for-person', text(r))
    const done = await call(client, 'handoff_status', { handoff: r.structuredContent.handoff, waitSeconds: 20 })
    assert.equal(done.structuredContent.state, 'timeout', text(done))
    assert.ok(!existsSync(join(dir, 'clean.mpsg')))
  } finally { await close() }
})

test('closing the server while the passphrase page waits closes the page', { skip }, async () => {
  const env = await protectedEnv()
  const dir = cleanProject()
  const { client, close } = await connectMcp({ env })
  try {
    const r = await call(client, 'export', { projectDir: dir })
    const page = pageOf(r.structuredContent.url)
    assert.equal(await refused(page.port), false)
    await close()
    for (let i = 0; i < 50 && !(await refused(page.port)); i++) await new Promise((ok) => setTimeout(ok, 100))
    assert.equal(await refused(page.port), true)
    // A server left running when the call failed would keep this process from ending.
  } finally { await close() }
})
