// What an export leaves for the person to do: the list the terminal, --json, MCP and the done page
// share. The exports that print it run in agent-flows, mcp-flows-export and export-many-flows (full tier).
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { defaultKeyFolder } from '../src/core/key-folder.js'
import { keyCreatedNotice, leftToDo, nextLines } from '../src/handoff/flows.js'
import { SERVICE, startHandoff } from '../src/handoff/server.js'
import { chrome } from './helpers.mjs'

const name = process.platform === 'win32' ? 'mpstudio.cmd' : 'mpstudio'
const NONE = { backup: null }
const RECORDED = { backup: { at: '2026-12-01T00:00:00.000Z' } }
const official = join(tmpdir(), 'official keys')

test('the backup is on the list, first, until one is recorded; the phone and the publishing service always are', () => {
  const next = leftToDo({ info: NONE, folder: defaultKeyFolder(), files: ['g.mpsg'] })
  assert.equal(next.backupCommand, `${name} key backup`)
  assert.equal(next.pairCommand, `${name} pair g.mpsg`)
  assert.deepEqual(nextLines(next).map((l) => l.split(' ')[0]), ['Back', 'Try', 'Upload'])
  assert.ok(next.upload.includes(`such as MotionPad Plaza (${SERVICE.url})`), next.upload)
  assert.match(next.upload, /Studio never uploads anything/)
  const recorded = leftToDo({ info: RECORDED, folder: defaultKeyFolder(), files: ['g.mpsg'] })
  assert.deepEqual([recorded.backup, recorded.backupCommand], [undefined, undefined])
  assert.deepEqual(nextLines(recorded).map((l) => l.split(' ')[0]), ['Try', 'Upload'])
})

test('a key from another folder: the command says so, with the folder only for a person at a terminal', () => {
  const agent = leftToDo({ info: NONE, folder: official, files: ['g.mpsg'] })
  assert.equal(agent.backupCommand, `${name} key backup --key-dir <the same key folder>`)
  assert.ok(!JSON.stringify(agent).includes(official.slice(-13)))
  const person = leftToDo({ info: NONE, folder: official, files: [join(official, 'g.mpsg')], interactive: true })
  assert.ok(person.backupCommand.startsWith(`${name} key backup --key-dir "`) && person.backupCommand.includes('official keys'), person.backupCommand)
  assert.doesNotMatch(person.backup, /key_backup/)
  assert.match(keyCreatedNotice('aa', { folder: official }), /key backup --key-dir <the same key folder>.*key protect --key-dir <the same key folder>/)
})

test('several games: one backup, one publishing line, and the phone one at a time', () => {
  const next = leftToDo({ info: NONE, folder: defaultKeyFolder(), files: ['a.mpsg', 'b.mpsg'] })
  assert.match(next.backup, /signed these games: .* they cannot be updated/)
  assert.match(next.pair, /one at a time/)
  assert.equal(next.pairCommand, `${name} pair <file>`)
  assert.match(next.upload, /^Upload the files yourself/)
})

test('in a real browser: the done page shows the same list, names the service as a link, and contacts nobody', { skip: chrome ? false : 'no system Chrome', timeout: 300000 }, async () => {
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' })
  const see = async (model, locale = 'zh-TW') => {
    const handoff = await startHandoff({ model: { kind: 'done', file: 'g.mpsg', sizeBytes: 5, ...model }, openBrowser: false })
    let context
    try {
      context = await browser.newContext({ locale })
      const asked = []
      context.on('request', (r) => asked.push(new URL(r.url()).origin))
      const page = await context.newPage()
      await page.goto(handoff.url)
      await page.waitForSelector('ol.steps li a')
      const steps = await page.locator('ol.steps li').allTextContents()
      assert.equal(await page.locator('ol.steps a').getAttribute('href'), SERVICE.url)
      assert.deepEqual([...new Set(asked)], [handoff.origin])
      return { steps, card: (await page.locator('#do-close').count()) ? await page.locator('.card', { has: page.locator('#do-close') }).textContent() : null }
    } finally {
      await context?.close()
      await handoff.close()
    }
  }
  try {
    const none = leftToDo({ info: NONE, folder: defaultKeyFolder(), files: ['g.mpsg'] })
    const recorded = leftToDo({ info: RECORDED, folder: defaultKeyFolder(), files: ['g.mpsg'] })
    const plain = await see(none)
    assert.equal(plain.steps.length, 3)
    assert.ok(plain.steps[0].includes('還沒有備份紀錄') && plain.steps[0].includes(`${name} key backup`), plain.steps[0])
    assert.ok(plain.steps[1].includes(`${name} pair g.mpsg`), plain.steps[1])
    assert.ok(plain.steps[2].includes('MotionPad Plaza'), plain.steps[2])
    // With the key buttons the reminder is in their card, not said twice; a protected key is not told to get a passphrase.
    const keys = await see({ ...none, keyActions: ['protect', 'backup'] })
    assert.equal(keys.steps.length, 2)
    assert.match(keys.card, /沒有通行碼.*還沒有備份紀錄/)
    const guarded = await see({ ...recorded, keyActions: ['backup'] })
    assert.match(guarded.card, /已有備份紀錄/)
    assert.doesNotMatch(guarded.card, /沒有通行碼|還沒有備份紀錄/)
    const many = await see({ ...leftToDo({ info: NONE, folder: official, files: ['a.mpsg', 'b.mpsg'] }), file: '', files: [{ file: 'a.mpsg' }, { file: 'b.mpsg' }] }, 'en-US')
    assert.equal(many.steps.length, 3)
    assert.match(many.steps[0], /these games cannot be updated.*--key-dir <the same key folder>/)
    assert.match(many.steps[1], /one at a time/)
  } finally { await browser.close() }
})
