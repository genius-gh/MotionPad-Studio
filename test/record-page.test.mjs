// The preview's recording page in a real Chrome: a person plays, presses, looks, and keeps or tries again.
// The browser allows the tab's picture by itself here, as no person is there to press the button, and gives
// its sound to nobody: with --mute-audio, the usual way, the tab's sound would arrive as silence.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { closeBrowser, holdings } from '../src/core/check.js'
import { checkVideo } from '../src/core/video-check.js'
import { startPreview } from '../src/core/workflow.js'
import { WORDS } from '../src/web/record-words.js'
import { chrome } from './helpers.mjs'
import { playGame, pulseGame } from './video-games.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-record-${name}-`))
const zh = WORDS['zh-Hant']

let browser
let held
before(async () => {
  if (skip) return
  const { chromium } = await import('playwright-core')
  const args = ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-audio-output', '--auto-accept-this-tab-capture']
  browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--mute-audio'], args, ...(process.env.MPSTUDIO_BROWSER ? { executablePath: process.env.MPSTUDIO_BROWSER } : { channel: 'chrome' }) })
  held = await holdings(browser)
})
after(async () => { if (browser) await closeBrowser(browser, held) })

/** The page with a project's game in it. */
async function open(dir, { locale = 'zh-TW', viewport = { width: 1280, height: 800 }, scale = 1, sensor, init } = {}) {
  const log = []
  const { served, addresses, page: watch } = await startPreview(dir, { sensor, stateFolder: temp('state'), log: (line) => log.push(line) })
  const context = await browser.newContext({ locale, viewport, deviceScaleFactor: scale })
  const page = await context.newPage()
  const errors = []
  const asked = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (r) => asked.push(new URL(r.url()).pathname))
  if (init) await page.addInitScript(init)
  await page.goto(addresses[0].record)
  const game = () => page.frames().find(f => f !== page.mainFrame() && f.url().includes('/index.html'))
  await page.waitForFunction(() => document.getElementById('game').contentWindow?.__probe)
  const probe = () => game().evaluate(() => window.__probe())
  /** Steps left and right for about `ms`. */
  const play = async (ms) => { for (const until = Date.now() + ms; Date.now() < until;) { await page.keyboard.press((await probe()).score % 2 ? 'KeyA' : 'KeyD'); await page.waitForTimeout(300) } }
  const remembered = (seconds) => page.waitForFunction((n) => Number(/\d+/.exec(document.getElementById('count').textContent)?.[0]) >= n, seconds, { timeout: 30000 })
  const text = (selector) => page.locator(selector).innerText()
  return { page, log, errors, asked, watch, game, probe, play, remembered, text, close: async () => { await context.close(); await served.close() } }
}

const look = async (file) => {
  const judged = await checkVideo(readFileSync(file), { stills: 0 })
  assert.deepEqual(judged.findings, [])
  return judged
}
const rises = (list, level) => list.flatMap((x, i) => (i && list[i - 1] < level && x >= level ? [i] : []))

test('play, press, look, keep: the last ten seconds are next to game.json, with the sound and without the bar', { skip, timeout: 120000 }, async () => {
  const dir = playGame()
  const video = join(dir, 'preview-video.mp4')
  writeFileSync(video, 'the one I had')
  const p = await open(dir)
  try {
    assert.equal(await p.watch.settled(8000), 'ready')
    // Until the person gets ready there is nothing here that costs anything.
    assert.deepEqual([p.page.workers().length, p.asked.filter(path => /worker|video/.test(path))], [0, []])
    assert.equal(await p.text('#main'), zh.on)
    // It says that nobody's voice or face is recorded, and this page could not even if it asked.
    assert.match(await p.text('#hint'), /不會錄到你的聲音和鏡頭/)
    assert.deepEqual(await p.page.evaluate(() => ['microphone', 'camera', 'display-capture'].map(what => document.featurePolicy.allowsFeature(what))), [false, false, true])
    // The keys are the game's from the start.
    await p.page.keyboard.press('KeyA')
    assert.equal((await p.probe()).state, 'play')
    await p.page.click('#main')
    await p.page.locator('#stop').waitFor()
    assert.ok(await p.page.locator('#main').isDisabled(), 'nothing to keep yet')
    await p.play(10500)
    await p.remembered(10)
    // The press of the button must leave no foot behind on a tile.
    await p.page.keyboard.down('KeyD')
    assert.equal(await p.game().evaluate(() => MotionPad.isHeld(6)), true)
    await p.page.click('#main')
    await p.page.keyboard.up('KeyD')
    await p.page.locator('#video').waitFor({ timeout: 60000 })
    // The game waits meanwhile: no step reaches it.
    const at = (await p.probe()).score
    await p.page.keyboard.press('KeyA')
    assert.equal((await p.probe()).score, at)
    assert.equal(await p.game().evaluate(() => MotionPad.isHeld(6)), false)
    assert.equal(readFileSync(video, 'utf8'), 'the one I had', 'nothing is saved before the person says so')
    assert.equal(await p.page.locator('#video').evaluate(v => Math.round(v.duration)), 10)
    await p.page.click('#use')
    await p.page.locator('#done').waitFor({ timeout: 60000 })
    const said = await p.text('#dialog')
    for (const part of [zh.saved, 'preview-video.mp4', '1280x720', zh.withSound, 'preview-video/earlier_video_1.mp4', 'MotionPad Plaza']) assert.ok(said.includes(part), `${part} in ${said}`)
    assert.ok(!said.includes(zh.notice), said)
    assert.equal(readFileSync(join(dir, 'preview-video', 'earlier_video_1.mp4'), 'utf8'), 'the one I had')
    const { facts, measures } = await look(video)
    assert.deepEqual([facts.seconds, facts.width, facts.height, facts.framesPerSecond], [10, 1280, 720, 30])
    assert.ok(rises(measures.sound.peaks, 0.1).length >= 10, 'a note on each step')
    // The game's own dark blue in the corners, and nothing of the light bar.
    const top = measures.look.luma.map(squares => Math.max(...squares.slice(0, 64)))
    assert.ok(top.every(x => x < 215), `the brightest square of the first row: ${Math.max(...top)}`)
    assert.ok(measures.look.luma.every(squares => squares[0] > 15 && squares[64 * 36 - 1] > 15), 'no black at the edges')
    // Back in the game: the keys are its own again, and it remembers from the start.
    await p.page.click('#done')
    await p.page.keyboard.press('KeyA')
    assert.equal((await p.probe()).score, at + 1)
    await p.play(5600)
    await p.remembered(5)
    assert.match(p.log.join('\n'), /video: preview-video\.mp4 kept from the preview \(10 s, \d\.\d\d MB\)/)
    assert.deepEqual(p.errors, [])
    await p.page.click('#stop')
    assert.deepEqual([await p.text('#main'), p.page.workers().length], [zh.on, 0])
  } finally { await p.close() }
})

test('the K key keeps, the first try is thrown away, and the second is kept without its sound', { skip, timeout: 120000 }, async () => {
  const dir = playGame()
  // So small a window that the bar takes more lines once it is on, and the game moves down; and a screen with two dots for each pixel.
  const p = await open(dir, { locale: 'en-US', viewport: { width: 760, height: 620 }, scale: 2 })
  const { en } = WORDS
  try {
    await p.page.keyboard.press('KeyA')
    // K gets ready as well, so nobody has to leave the keys.
    await p.page.keyboard.press('KeyK')
    await p.page.locator('#stop').waitFor()
    await p.play(1000)
    await p.page.keyboard.press('KeyK')
    assert.equal(await p.page.locator('#dialog').count(), 0, 'one second is no video')
    await p.play(5500)
    await p.remembered(5)
    // Twice, as an eager finger does: it is one video.
    await p.page.evaluate(() => { for (let i = 0; i < 2; i++) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK' })) })
    await p.page.locator('#again').waitFor({ timeout: 60000 })
    const seconds = await p.page.locator('#video').evaluate(v => Math.round(v.duration))
    assert.ok(seconds >= 5 && seconds <= 8, `${seconds} s, all that there was`)
    // The game to its very edges: the page around it is nearly black, or as light as paper.
    await p.page.waitForFunction(() => { const video = document.getElementById('video'); return video.readyState >= 2 && video.currentTime > 0 })
    const edges = await p.page.locator('#video').evaluate((video) => {
      const g = new OffscreenCanvas(1280, 720).getContext('2d', { willReadFrequently: true })
      g.drawImage(video, 0, 0)
      const along = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
      const colour = (x, y) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data.slice(0, 3)]
      return [along.map(p => colour(p * 1280, 4)), along.map(p => colour(p * 1280, 715)), along.map(p => colour(4, p * 720)), along.map(p => colour(1275, p * 720))]
    })
    // Its squares pass there too, so most of an edge has to be blue and not all of it.
    for (const edge of edges) assert.ok(edge.filter(([r, , b]) => b > 40 && r < 60 && b - r > 15).length >= 5, `the game's blue at the edges: ${JSON.stringify(edges)}`)
    await p.page.click('#again')
    assert.ok(!existsSync(join(dir, 'preview-video.mp4')))
    await p.play(6500)
    await p.remembered(5)
    await p.page.keyboard.press('KeyK')
    await p.page.locator('#sound').waitFor({ timeout: 60000 })
    await p.page.uncheck('#sound')
    assert.equal(await p.page.locator('#video').evaluate(v => v.muted), true)
    await p.page.click('#use')
    await p.page.locator('#done').waitFor({ timeout: 60000 })
    assert.ok((await p.text('#dialog')).includes(en.withoutSound))
    const { facts } = await look(join(dir, 'preview-video.mp4'))
    assert.deepEqual([facts.sound, facts.width, facts.framesPerSecond], [null, 1280, 30])
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('a video that could not be written: the page says why and what to do, and saves the same one once that is done', { skip, timeout: 120000 }, async () => {
  const dir = playGame()
  const video = join(dir, 'preview-video.mp4')
  const p = await open(dir)
  try {
    await p.page.keyboard.press('KeyA')
    await p.page.click('#main')
    await p.page.locator('#stop').waitFor()
    await p.play(5600)
    await p.remembered(5)
    await p.page.click('#main')
    await p.page.locator('#use').waitFor({ timeout: 60000 })
    mkdirSync(video)
    await p.page.click('#use')
    await p.page.locator('#retry').waitFor({ timeout: 60000 })
    const said = await p.text('#dialog')
    for (const part of [zh.unsaved, zh.trouble.taken.replace('{name}', 'preview-video.mp4'), zh.waits, zh.retry]) assert.ok(said.includes(part), `${part} in ${said}`)
    assert.ok(![zh.lost, zh.refused].some(part => said.includes(part)), said)
    rmSync(video, { recursive: true })
    await p.page.click('#retry')
    await p.page.locator('#done').waitFor({ timeout: 60000 })
    await look(video)
    assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('nobody stepped: it is kept, and the page says in plain words that it looks like a menu; what cannot be kept says why', { skip, timeout: 120000 }, async () => {
  const dir = pulseGame('context')
  const p = await open(dir)
  try {
    await p.page.click('#main')
    await p.remembered(5)
    await p.page.click('#main')
    await p.page.click('#use', { timeout: 60000 })
    await p.page.locator('#done').waitFor({ timeout: 60000 })
    const said = await p.text('#dialog')
    assert.ok(said.includes(zh.notice) && said.includes(zh.why.W_VIDEO_MENU), said)
    assert.doesNotMatch(said, /W_VIDEO|window\.__probe|--from/)
    await p.page.click('#done')
    // The preview was stopped meanwhile.
    await p.remembered(5)
    await p.page.route('**/__motionpad/video?*', (route) => route.abort())
    await p.page.click('#main')
    await p.page.click('#use', { timeout: 60000 })
    await p.page.getByText(zh.lost).waitFor({ timeout: 60000 })
    await p.page.click('#again')
    await p.page.unroute('**/__motionpad/video?*')
    await p.remembered(5)
    await p.page.route('**/__motionpad/video?*', (route) => route.fulfill({ json: { kept: false, file: null, before: null, facts: null, findings: [{ code: 'E_VIDEO_BLACK', severity: 'error', message: 'x' }, { code: 'E_VIDEO_NEW', severity: 'error', message: 'a reason this page has no words for' }] } }))
    await p.page.click('#main')
    await p.page.click('#use', { timeout: 60000 })
    await p.page.getByText(zh.refused).waitFor({ timeout: 60000 })
    const refused = await p.text('#dialog')
    for (const part of [zh.why.E_VIDEO_BLACK, 'a reason this page has no words for', zh.kept]) assert.ok(refused.includes(part), refused)
  } finally { await p.close() }
})

test('with a phone as the mat its steps reach the game in this page, also while a button has the focus, and count as play', { skip, timeout: 120000 }, async () => {
  const dir = playGame()
  let tell
  const p = await open(dir, { sensor: { subscribe: (fn) => { tell = fn; return () => {} } } })
  const step = (cell) => { for (const kind of ['down', 'up']) tell({ t: 'edge', kind, cell, strength: 1, tUs: Date.now() * 1000 }) }
  try {
    for (let i = 0; i < 40 && !tell; i++) await p.page.waitForTimeout(100)
    step(4)
    await p.page.waitForFunction(() => document.getElementById('game').contentWindow.__probe().state === 'play')
    await p.page.click('#main')
    await p.page.locator('#stop').waitFor()
    await p.page.focus('#stop')
    for (let i = 0; i < 14; i++) { step(i % 2 ? 4 : 6); await p.page.waitForTimeout(400) }
    assert.equal((await p.probe()).score, 14)
    await p.remembered(5)
    await p.page.click('#main')
    await p.page.click('#use', { timeout: 60000 })
    await p.page.locator('#done').waitFor({ timeout: 60000 })
    assert.ok(!(await p.text('#dialog')).includes(zh.why.W_VIDEO_MENU))
  } finally { await p.close() }
})

// Earlier than 45 ms a sound is noticed to come too early, and being late is noticed later than that (ITU-R BT.1359).
const APART_MS = 45

for (const how of ['context', 'rate44100']) {
  test(`light and sound that begin together do so in what the person keeps: ${how}`, { skip, timeout: 120000 }, async (t) => {
    const dir = pulseGame(how)
    const p = await open(dir)
    try {
      await p.page.click('#main')
      await p.play(9000)
      await p.remembered(9)
      await p.page.click('#main')
      await p.page.click('#use', { timeout: 60000 })
      await p.page.locator('#done').waitFor({ timeout: 60000 })
      const { measures: { look: seen, sound } } = await checkVideo(readFileSync(join(dir, 'preview-video.mp4')), { stills: 0 })
      const bright = seen.luma.map(squares => squares.reduce((a, b) => a + b, 0) / squares.length)
      const lights = rises(bright, 130).map(i => seen.times[i] * 1000)
      const tones = rises(sound.peaks, 0.05).filter(i => sound.peaks.slice(Math.max(0, i - 30), i).every(x => x < 0.05)).map(i => i * 10)
      assert.ok(lights.length >= 8 && tones.length >= 7, `${lights.length} lights, ${tones.length} tones`)
      const apart = tones.map(tone => tone - lights.reduce((a, b) => (Math.abs(b - tone) < Math.abs(a - tone) ? b : a)))
      const middle = [...apart].sort((a, b) => a - b)[apart.length >> 1]
      t.diagnostic(`${process.platform}: the sound is ${Math.round(middle)} ms after the light (${apart.map(Math.round).join(' ')})`)
      assert.ok(Math.abs(middle) <= APART_MS, `${apart.map(Math.round).join(' ')} ms`)
      const loudest = Math.max(...sound.peaks)
      assert.ok(Math.abs(loudest - 0.4) < 0.06, `${loudest}`)
    } finally { await p.close() }
  })
}

test('a browser that cannot record says what to do instead, and the game plays there as everywhere; a permission that is not given is no error', { skip, timeout: 60000 }, async () => {
  const other = await open(playGame(), { locale: 'ja-JP', init: () => { delete window.MediaStreamTrackProcessor } })
  try {
    assert.ok((await other.text('#hint')).includes(WORDS.ja.unsupported))
    assert.equal(await other.page.locator('#main').isVisible(), false)
    await other.page.keyboard.press('KeyK')
    await other.page.keyboard.press('KeyA')
    assert.equal((await other.probe()).state, 'play')
    assert.deepEqual([other.errors, other.page.workers().length], [[], 0])
  } finally { await other.close() }
  const denied = await open(playGame(), { locale: 'zh-CN', init: () => { navigator.mediaDevices.getDisplayMedia = async () => { throw new DOMException('no', 'NotAllowedError') } } })
  try {
    await denied.page.click('#main')
    await denied.page.getByText(WORDS['zh-Hans'].denied).waitFor()
    await denied.page.keyboard.press('KeyA')
    assert.equal((await denied.probe()).state, 'play')
    assert.ok(await denied.page.locator('#main').isEnabled())
  } finally { await denied.close() }
})
