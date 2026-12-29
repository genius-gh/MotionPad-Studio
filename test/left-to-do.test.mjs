// What an export leaves for the person to do: the list the terminal, --json, MCP and the done page
// share. The exports that print it run in agent-flows, mcp-flows-export and export-many-flows (full tier).
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { judgePreviewVideo, placeVideo, videoNotices } from '../src/core/export-video.js'
import { CODES } from '../src/core/findings.js'
import { VIDEO_RULES } from '../src/core/video-mp4.js'
import { defaultKeyFolder } from '../src/core/key-folder.js'
import { keyCreatedNotice, leftToDo, nextLines } from '../src/handoff/flows.js'
import { SERVICE, startHandoff } from '../src/handoff/server.js'
import { chrome } from './helpers.mjs'

const name = process.platform === 'win32' ? 'mpstudio.cmd' : 'mpstudio'
const NONE = { backup: null }
const RECORDED = { backup: { at: '2026-12-01T00:00:00.000Z' } }
const official = join(tmpdir(), 'official keys')
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-left-${name}-`))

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

test('the preview video is on the list last: to be uploaded on its own, or as a thing one may add; never while one has to be changed first', () => {
  const next = (videos, files = ['g.mpsg']) => leftToDo({ info: RECORDED, folder: defaultKeyFolder(), files, videos })
  const one = next(['g.mp4'])
  assert.match(one.video, /^Upload g\.mp4 there too.*MotionPad Plaza.*file of its own, apart from the package/)
  assert.equal(nextLines(one).at(-1), one.video)
  assert.match(next(['a.mp4', 'b.mp4'], ['a.mpsg', 'b.mpsg']).video, /^Upload a\.mp4, b\.mp4 there too, .*each with its own game/)
  const none = next([]).video
  assert.match(none, /^If you like, .*preview \. --open` .*last 10 seconds.*video \.` .*nothing has to be exported again/)
  assert.doesNotMatch(none, /warning/i)
  // An answer of the MCP server cuts a line there.
  assert.ok(none.length <= 500, `${none.length}`)
  assert.equal(next(undefined).video, undefined)
})

test('beside a package: x.mpsg gets x.mp4, no file is ever replaced, and the same video is not written twice', async () => {
  const dir = temp('beside')
  const place = (text, name = 'x.mpsg') => placeVideo(Buffer.from(text), join(dir, name))
  assert.equal(await place('one'), join(dir, 'x.mp4'))
  assert.equal(await place('one'), join(dir, 'x.mp4'))
  assert.equal(await place('two'), join(dir, 'x-2.mp4'))
  assert.equal(await place('three', 'x-2.mpsg'), join(dir, 'x-2-2.mp4'))
  mkdirSync(join(dir, 'y.mp4'))
  assert.equal(await place('four', 'y.mpsg'), join(dir, 'y-2.mp4'))
  assert.deepEqual(['x.mp4', 'x-2.mp4', 'x-2-2.mp4', 'y-2.mp4'].map(n => readFileSync(join(dir, n), 'utf8')), ['one', 'two', 'three', 'four'])
})

test('a video that cannot be read is refused with its reason and what to do, and one that is not there is no matter', async () => {
  const dir = temp('judge')
  const file = join(dir, 'preview-video.mp4')
  assert.deepEqual(await judgePreviewVideo(dir), { state: 'none' })
  assert.deepEqual(videoNotices({ state: 'none' }), [])
  writeFileSync(file, 'no video')
  const refused = await judgePreviewVideo(dir)
  assert.deepEqual([refused.state, refused.findings.map(f => f.code)], ['refused', ['E_VIDEO_FILE']])
  const [notice] = videoNotices(refused)
  assert.match(notice, /^warning: preview-video\.mp4 was not put beside the package; the game is exported without it\. E_VIDEO_FILE: /)
  assert.ok(notice.endsWith(CODES.E_VIDEO_FILE.next), notice)
  writeFileSync(file, Buffer.alloc(VIDEO_RULES.bytes + 1))
  assert.deepEqual((await judgePreviewVideo(dir)).findings.map(f => f.code), ['E_VIDEO_TOO_BIG'])
  const linked = temp('link')
  try { symlinkSync(file, join(linked, 'preview-video.mp4')) } catch { return }
  assert.deepEqual((await judgePreviewVideo(linked)).findings.map(f => f.code), ['E_SYMLINK'])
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
      return { steps, page: await page.locator('#main').innerText(), card: (await page.locator('#do-close').count()) ? await page.locator('.card', { has: page.locator('#do-close') }).textContent() : null }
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
    const withVideo = async (video, locale) => (await see({ ...recorded, video }, locale))
    const copied = await withVideo({ state: 'copied', file: 'g.mp4', bytes: 2411724 })
    assert.match(copied.page, /預覽影片\s*g\.mp4 \(2\.30 MiB\)/)
    assert.match(copied.steps.at(-1), /MotionPad Plaza .*分開上傳：g\.mp4$/)
    const refused = await withVideo({ state: 'refused', codes: ['E_VIDEO_TOO_BIG', 'E_VIDEO_PICTURE_CODEC'] })
    assert.match(refused.page, /preview-video\.mp4 現在不能用[\s\S]*超過 4 MB。[\s\S]*不是每支手機都能播/)
    assert.deepEqual([refused.steps.length, copied.steps.length], [2, 3])
    assert.match((await withVideo({ state: 'none' }, 'en-US')).page, /If you like, add a preview video of about 10 seconds\./)
    assert.match((await withVideo({ state: 'failed' }, 'en-US')).page, /could not be put beside it/)
    assert.doesNotMatch(guarded.page, /影片/)
    const many = await see({ ...leftToDo({ info: NONE, folder: official, files: ['a.mpsg', 'b.mpsg'] }), file: '', files: [{ file: 'a.mpsg', video: { state: 'copied', file: 'a.mp4', bytes: 5 } }, { file: 'b.mpsg', video: { state: 'refused', codes: ['E_VIDEO_STILL'] } }] }, 'en-US')
    assert.equal(many.steps.length, 4)
    assert.match(many.steps[3], /apart from the game file: a\.mp4$/)
    assert.match(many.page, /b\.mpsg: The game file is fine, but preview-video\.mp4 cannot be used/)
    assert.match(many.steps[0], /these games cannot be updated.*--key-dir <the same key folder>/)
    assert.match(many.steps[1], /one at a time/)
  } finally { await browser.close() }
})
