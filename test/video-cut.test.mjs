// Clips of real play, and the preview video that a script cuts from them: which picture stands where is
// read from the pixels, and what is heard is measured.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { closeBrowser, holdings, launchBrowser } from '../src/core/check.js'
import { collectPackage, listFiles, readProjectConfig } from '../src/core/package.js'
import { readSkill } from '../src/core/skills.js'
import { checkVideo, fetchBytes } from '../src/core/video-check.js'
import { openCutPage } from '../src/core/video-cut.js'
import { readMp4, writeMp4 } from '../src/core/video-mp4.js'
import { cutProject, recordProject, videoPlan } from '../src/core/video-project.js'
import { chrome, connectMcp, run } from './helpers.mjs'
import { playGame, pulseGame, youngGame } from './video-games.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-cut-${name}-`))
const codes = ({ findings }) => findings.map(f => f.code)
const folder = (dir) => { mkdirSync(join(dir, 'preview-video'), { recursive: true }); return (name) => join(dir, 'preview-video', name) }

// A clip that says in its pixels which picture it is: nine stripes, black or white, are the bits of the
// number, the right half has another colour, and a tone of 0.25 s begins at each full second.
const COUNTED = async ({ framesPerSecond, seconds, width, height }) => {
  const g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  const frames = []
  for (let k = 0; k < seconds * framesPerSecond; k++) {
    for (let bit = 0; bit < 9; bit++) { g.fillStyle = (k >> bit) & 1 ? '#fff' : '#000'; g.fillRect((bit * width) / 18, 0, width / 18, height) }
    g.fillStyle = '#c86428'
    g.fillRect(width / 2, 0, width / 2, height)
    frames.push({ at: k / framesPerSecond, picture: await g.canvas.convertToBlob({ type: 'image/png' }) })
  }
  const tone = Float32Array.from({ length: seconds * 48000 }, (_, i) => ((i / 48000) % 1 < 0.25 ? 0.8 * Math.sin((2 * Math.PI * 440 * i) / 48000) : 0))
  window.made = (await window.video.encodeVideo({ frames, sounds: [{ at: 0, rate: 48000, channels: [tone, tone] }], seconds, width, height, framesPerSecond, bitrate: 8e6, maxBytes: Infinity, aimBytes: Infinity })).mp4
}

// Three seconds of coloured squares that change all the time.
const NOISE = async () => {
  const g = new OffscreenCanvas(1920, 1080).getContext('2d', { willReadFrequently: true })
  const frames = []
  let seed = 1
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let k = 0; k < 90; k++) {
    for (let i = 0; i < 1500; i++) { g.fillStyle = `hsl(${next() * 360},80%,${20 + next() * 60}%)`; g.fillRect(next() * 1900, next() * 1060, 8 + next() * 90, 8 + next() * 60) }
    frames.push({ at: k / 30, picture: await g.canvas.convertToBlob({ type: 'image/jpeg' }) })
  }
  window.made = (await window.video.encodeVideo({ frames, seconds: 3, width: 1920, height: 1080, framesPerSecond: 30, bitrate: 20e6, maxBytes: Infinity, aimBytes: Infinity })).mp4
}

let browser
let held
before(async () => {
  if (skip) return
  const { chromium } = await import('playwright-core')
  browser = await launchBrowser(chromium, { args: ['--mute-audio'] })
  held = await holdings(browser)
})
after(async () => { if (browser) await closeBrowser(browser, held) })

/** A project with the clips large.mp4 (4 s, 1920x1080, 60 a second) and small.mp4 (5 s, 1280x720, 30 a second). */
let counted
async function countedProject() {
  if (!counted) {
    const { page } = await openCutPage(browser, temp('none'))
    counted = {}
    for (const [name, size] of [['large.mp4', { framesPerSecond: 60, seconds: 4, width: 1920, height: 1080 }], ['small.mp4', { framesPerSecond: 30, seconds: 5, width: 1280, height: 720 }]]) {
      await page.evaluate(COUNTED, size)
      counted[name] = await fetchBytes(page, 'made')
    }
    await page.context().close()
  }
  const dir = playGame()
  const at = folder(dir)
  for (const [name, bytes] of Object.entries(counted)) writeFileSync(at(name), bytes)
  return { dir, write: (script, name = 'cut.js') => { writeFileSync(at(name), script); return `preview-video/${name}` } }
}

/** Opens a script in a page: { page, read(list of picture numbers, what) }. */
async function open(dir, script) {
  const { page, addressOf } = await openCutPage(browser, dir)
  const wrong = await page.evaluate(address => window.cut.openCut(address).then((open) => { window.open_ = open; return null }, error => error.message), addressOf(script))
  return {
    page, wrong,
    /** For each picture its number as the stripes say it, the colour at 3/4 of its width, and a hash of all pixels. */
    pictures: (list) => page.evaluate(async (list) => {
      const out = []
      for (const k of list) {
        const canvas = await window.open_.picture(k)
        const g = canvas.getContext('2d')
        const pixel = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3)
        const { data } = g.getImageData(0, 0, canvas.width, canvas.height)
        const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(x => x.toString(16).padStart(2, '0')).join('')
        out.push({ number: Array.from({ length: 9 }, (_, bit) => (pixel(Math.floor(((bit + 0.5) * 1280) / 18), 360)[0] > 127 ? 2 ** bit : 0)).reduce((a, b) => a + b, 0), colour: pixel(960, 360), hash })
      }
      return out
    }, list),
    close: () => page.context().close(),
  }
}

test('what a recording of clips may ask for', () => {
  const pad = undefined
  const plan = videoPlan(pad, { clip: 'run', from: 'play', at: [20, 3, 20], seconds: 4, language: 'zh-Hant' })
  assert.deepEqual([plan.clip, plan.after, plan.seconds, plan.language, plan.who], ['run', [3, 20], 4, 'zh-Hant', 'sharp'])
  assert.deepEqual([videoPlan(pad, { clip: 'run' }).seconds, videoPlan(pad, { clip: 'run' }).after, videoPlan(pad, {}).seconds], [5, 0, 10])
  // What is asked for in the call goes before the file.
  const shots = [{ open: { language: 'ja' } }, { shot: 'video' }, { cell: 4 }, { shot: 'video' }]
  assert.deepEqual([videoPlan(pad, { shots }).language, videoPlan(pad, { shots, language: 'en' }).language], ['ja', 'en'])
  for (const [asked, why] of [
    [{ at: [3] }, /at is for clips/], [{ clip: 'run', at: [3], after: 3 }, /both say when/], [{ clip: 'run', at: [1.5] }, /whole numbers from 0 to 60/], [{ clip: 'run', at: [] }, /list of whole/],
    [{ clip: '../x' }, /letters, digits/], [{ clip: 'run', seconds: 16 }, /from 1 to 15/], [{ clip: 'run', at: [1, 2, 3], seconds: 15 }, /not 3 of 15 s: record twice/],
    [{ clip: 'run', shots, at: [3] }, /leave out from and at/], [{ language: 'x y' }, /language tag/], [{ seconds: 4 }, /from 5 to 15/],
  ]) assert.throws(() => videoPlan(pad, asked), why, JSON.stringify(asked))
})

test('every picture is the one of its second: at full speed, at half speed, backwards and of two clips at once', { skip }, async () => {
  const { dir, write } = await countedProject()
  const script = write(`export const seconds = 5
export const clips = { large: 'large.mp4', small: 'small.mp4' }
export async function draw(c, t, { shot }) {
  if (t < 1) await shot('large', t)
  else if (t < 2) await shot('large', 1 + (t - 1) * 0.5)
  else if (t < 3) await shot('large', 3 - (t - 2))
  else {
    await shot('small', t)
    c.beginPath(); c.rect(0, 0, 1280, 200); c.clip()
    await shot('large', t - 3)
  }
}
`)
  const cut = await open(dir, script)
  assert.equal(cut.wrong, null)
  const all = Array.from({ length: 150 }, (_, k) => k)
  const seen = await cut.pictures(all)
  const expected = all.map((k) => (k < 30 ? k * 2 : k < 60 ? 60 + (k - 30) : k < 90 ? 180 - (k - 60) * 2 : k))
  assert.deepEqual(seen.map(s => s.number), expected)
  // The colours of the game are the colours of the video.
  for (const { colour } of seen) assert.ok([200, 100, 40].every((x, i) => Math.abs(x - colour[i]) <= 4), `${colour}`)
  // Again, and in another order: the same pixels.
  const again = [149, 0, 75, 44, 10, 100]
  assert.deepEqual((await cut.pictures(again)).map(s => s.hash), again.map(k => seen[k].hash))
  await cut.close()
  const other = await open(dir, script)
  assert.deepEqual((await other.pictures(all)).map(s => s.hash), seen.map(s => s.hash))
  await other.close()
})

test('a picture has nothing of the one drawn before it, also where a clip is enlarged by an odd measure', { skip }, async () => {
  const { dir, write } = await countedProject()
  const script = write(`export const seconds = 5
export const clips = { noise: 'noise.mp4' }
export const draw = (c, t, { shot }) => shot('noise', t / 2, { zoom: 1.9 + t / 100, x: 0.41, y: 0.55 })
`)
  const maker = await openCutPage(browser, dir)
  await maker.page.evaluate(NOISE)
  writeFileSync(join(dir, 'preview-video', 'noise.mp4'), await fetchBytes(maker.page, 'made'))
  await maker.page.context().close()
  const cut = await open(dir, script)
  assert.equal(cut.wrong, null)
  const list = Array.from({ length: 30 }, (_, i) => i * 5)
  const forwards = (await cut.pictures(list)).map(s => s.hash)
  assert.deepEqual((await cut.pictures([...list].reverse())).map(s => s.hash).reverse(), forwards)
  await cut.close()
})

test('zoom shows the part around the point, and never past the edge of the clip', { skip }, async () => {
  const { dir, write } = await countedProject()
  const cut = await open(dir, write(`export const seconds = 5
export const clips = { large: 'large.mp4' }
const views = [{}, { zoom: 2, x: 0.75 }, { zoom: 2, x: 5, y: -3 }, { zoom: 2, x: 0.25 }]
export const draw = (c, t, { shot }) => shot('large', 0.5, views[Math.floor(t)] ?? {})
`))
  const [whole, right, edge, left] = await cut.pictures([0, 30, 60, 90])
  // Picture 30 is 11110 in stripes; twice as large around a quarter, the first of them fill the left half.
  assert.equal(whole.number, 30)
  const brown = ({ colour }) => colour[0] > 180 && colour[2] < 60
  assert.deepEqual([whole, right, edge].map(brown), [true, true, true])
  assert.equal(right.hash, edge.hash)
  assert.ok(!brown(left))
  await cut.close()
})

test('the sound: no step where pieces begin and end, never over full scale, and in time with the picture', { skip }, async () => {
  const { dir, write } = await countedProject()
  const cut = await open(dir, write(`export const seconds = 6
export const clips = { large: 'large.mp4' }
export const sound = [
  { clip: 'large', at: 0, from: 0.1, seconds: 1.05 },
  { clip: 'large', at: 2, from: 1, seconds: 1 },
  { file: 'small.mp4', at: 2, from: 1, seconds: 1, volume: 2 },
  { clip: 'large', at: 5, from: 3, volume: 0.5, fade: 0 },
]
export const draw = (c, t, { shot }) => shot('large', Math.min(t, 3.9))
`))
  assert.equal(cut.wrong, null)
  const { length, peak, step, starts } = await cut.page.evaluate(() => {
    const [left] = window.open_.sound
    let [peak, step] = [0, 0]
    for (let i = 1; i < left.length; i++) { peak = Math.max(peak, Math.abs(left[i])); step = Math.max(step, Math.abs(left[i] - left[i - 1])) }
    const loud = (from, to) => left.subarray(from * 48000, to * 48000).reduce((m, x) => Math.max(m, Math.abs(x)), 0)
    return { length: left.length, peak, step, starts: [loud(0, 0.14), loud(0.2, 0.85), loud(2.02, 2.24), loud(2.3, 2.9), loud(5.02, 5.2)] }
  })
  assert.equal(length, 6 * 48000)
  // The three pieces that sound together would reach 2.4; all of it is turned down by the same factor.
  assert.ok(peak <= 0.891 && peak > 0.87, `${peak}`)
  // The steepest that the tone itself is at this height.
  assert.ok(step < (0.89 * 2 * Math.PI * 440) / 48000 * 1.1, `a step of ${step}`)
  assert.ok(starts[0] > 0.2 && starts[1] < 0.01 && starts[2] > 0.8 && starts[3] < 0.01, starts.join())
  assert.ok(Math.abs(starts[4] / starts[0] - 0.5) < 0.05, starts.join())
  await cut.close()
})

test('a clip without a sound is quiet where the script plays it, and the rest is heard; when no clip has any, the video has none', { skip }, async () => {
  const { dir, write } = await countedProject()
  const { width, height, config, samples } = readMp4(counted['large.mp4']).tracks.find(t => t.kind === 'vide')
  const quiet = writeMp4({ picture: { width, height, framesPerSecond: 60, config, samples: samples.map(({ at, size, key }) => ({ data: counted['large.mp4'].subarray(at, at + size), key })) }, seconds: 4 })
  for (const name of ['quiet.mp4', 'calm.mp4']) writeFileSync(join(dir, 'preview-video', name), quiet)
  const head = 'export const seconds = 6\nexport const clips = { large: \'large.mp4\', quiet: \'quiet.mp4\', calm: \'calm.mp4\' }\nexport const draw = (c, t, { shot }) => shot(t < 3 ? \'large\' : \'quiet\', t % 3)\n'
  const cut = await open(dir, write(`${head}export const sound = [{ clip: 'large', at: 0, seconds: 2 }, { clip: 'quiet', at: 2, seconds: 2 }, { file: 'calm.mp4', at: 3 }, { clip: 'large', at: 4, seconds: 2 }]\n`))
  assert.equal(cut.wrong, null)
  const loud = await cut.page.evaluate(() => [0, 1, 2, 3, 4, 5].map(s => window.open_.sound[0].subarray((s + 0.03) * 48000, (s + 0.2) * 48000).reduce((m, x) => Math.max(m, Math.abs(x)), 0)))
  assert.deepEqual(loud.map(x => x > 0.2), [true, true, false, false, true, true], loud.join())
  await cut.close()

  const made = await cutProject(dir, write(`${head}export const sound = [{ clip: 'quiet', at: 0 }, { clip: 'calm', at: 3, from: 1 }]\n`))
  // The stripes that count its pictures flash.
  assert.deepEqual([codes(made).filter(code => code !== 'W_VIDEO_FLASHING'), made.facts.sound], [[], null])
  assert.match(made.notes.join(), /there is no sound in quiet, calm/)
  // What is no sound at all is still a mistake.
  const wrong = await open(dir, write(`${head}export const sound = [{ file: 'cut.js' }]\n`))
  assert.match(wrong.wrong, /^sound\[0\]: cut\.js has no sound that this browser can play/)
  await wrong.close()
})

test('light and sound that begin together in the game do so in the cut, and the clips stay beside it', { skip }, async (t) => {
  const dir = pulseGame('context')
  writeFileSync(join(dir, 'preview-video.mp4'), 'the one before')
  const steps = [{ shot: 'video' }, { wait: 500 }, { cell: 4 }, { wait: 2000 }, { shot: 'video' }, { wait: 500 }, { cell: 4 }]
  const r = await recordProject(dir, { clip: 'beat', shots: steps, seconds: 4 })
  assert.deepEqual(codes(r), [], JSON.stringify([r.findings, r.notes]))
  assert.deepEqual([r.file, r.clips.map(c => c.file)], [null, [1, 2].map(n => join(dir, 'preview-video', `beat-${n}.mp4`))])
  assert.equal(readFileSync(join(dir, 'preview-video.mp4'), 'utf8'), 'the one before')
  for (const { file, bytes } of r.clips) {
    const { tracks: [picture, sound], seconds } = readMp4(readFileSync(file))
    assert.deepEqual([picture.width, picture.height, picture.samples.length, seconds, Boolean(sound)], [1920, 1080, 240, 4, true])
    assert.equal(bytes, readFileSync(file).length)
  }
  writeFileSync(join(dir, 'preview-video', 'cut.js'), `export const seconds = 7
export const clips = { a: 'beat-1.mp4', b: 'beat-2.mp4' }
export const sound = [{ clip: 'a', at: 0, seconds: 3.5 }, { clip: 'b', at: 3.5, from: 0.4, seconds: 3.5 }]
export const draw = (c, t, { shot }) => (t < 3.5 ? shot('a', t) : shot('b', t - 3.1))
`)
  const made = await cutProject(dir, 'preview-video/cut.js')
  assert.deepEqual(codes(made).filter(code => code !== 'W_VIDEO_FLASHING'), [], JSON.stringify([made.findings, made.notes]))
  assert.deepEqual([made.cut, made.facts.seconds, made.facts.width, made.facts.framesPerSecond], ['preview-video/cut.js', 7, 1280, 30])
  assert.equal(readFileSync(made.before, 'utf8'), 'the one before')
  const { measures: { look, sound } } = await checkVideo(readFileSync(made.file), { stills: 0 })
  const rises = (list, level) => list.flatMap((x, i) => (i && list[i - 1] < level && x >= level ? [i] : []))
  const lights = rises(look.luma.map(squares => squares.reduce((a, b) => a + b, 0) / squares.length), 130).map(i => look.times[i] * 1000)
  const tones = rises(sound.peaks, 0.05).filter(i => sound.peaks.slice(Math.max(0, i - 30), i).every(p => p < 0.05)).map(i => i * 10)
  assert.ok(lights.length >= 6 && tones.length >= 6, `${lights.length} lights, ${tones.length} tones`)
  const apart = tones.map(tone => tone - lights.reduce((a, b) => (Math.abs(b - tone) < Math.abs(a - tone) ? b : a))).sort((a, b) => a - b)
  t.diagnostic(`${process.platform}: the sound is ${apart.map(Math.round).join(' ')} ms after the light`)
  assert.ok(Math.abs(apart[apart.length >> 1]) <= 45, `${apart.map(Math.round).join(' ')} ms`)
})

test('what is wrong with a script is told with its second and its line, and the video before stays', { skip }, async () => {
  const { dir, write } = await countedProject()
  writeFileSync(join(dir, 'preview-video.mp4'), 'the one before')
  writeFileSync(join(dir, '..', 'outside.mp4'), counted['small.mp4'])
  const head = 'export const seconds = 5\nexport const clips = { large: \'large.mp4\' }\n'
  for (const [script, why] of [
    [`${head}export const draw = (c, t) => {\n  c.fillRect(0 0)\n}\n`, /cannot be loaded: .*\(line 4\)/],
    [`${head}export const draw = (c, t) => {\n  if (t > 1) c.nothing()\n}\n`, /^at 1\.03 s: c\.nothing is not a function \(preview-video\/cut\.js, line 4\)/],
    [`${head}export const draw = (c, t, { shot }) => shot('larg', t)\n`, /^at 0\.00 s: there is no clip "larg"; clips has large/],
    [`${head}export const draw = (c, t, { shot }) => shot('large', t)\n`, /^at 4\.07 s: the clip "large" is 4\.00 s long and was asked for its second 4\.07/],
    [`${head}export const draw = (c, t, { shot }) => { shot('large', t / 2) }\n`, /await shot/],
    [`${head}export const draw = (c, t, { shot }) => shot('large', t / 2, { zoom: 0.5 })\n`, /zoom has to be a number of at least 1, not 0\.5/],
    ['export const seconds = 5\n', /has no draw/],
    ['export const draw = () => {}\nexport const seconds = 20\n', /seconds has to be a number from 5 to 15, not 20/],
    ['export const seconds = 5\nexport const clips = { a: \'gone.mp4\' }\nexport const draw = () => {}\n', /the clip "a" cannot be read: preview-video\/gone\.mp4 is no file in this project/],
    ['export const seconds = 5\nexport const clips = { a: \'../../outside.mp4\' }\nexport const draw = () => {}\n', /cannot be read/],
    ['export const seconds = 5\nexport const images = { a: \'https://example.com/a.png\' }\nexport const draw = () => {}\n', /cannot be read/],
    ['export const seconds = 5\nexport const clips = { a: \'../preview-video.mp4\' }\nexport const draw = () => {}\n', /is preview-video\.mp4 itself/],
    ['export const seconds = 5\nexport const clips = { a: \'cut.js\' }\nexport const draw = () => {}\n', /the clip "a" cannot be used: /],
    [`${head}export const sound = [{ clip: 'large', at: 6 }]\nexport const draw = () => {}\n`, /sound\[0\]\.at has to be a number from 0 to 5/],
    [`${head}export const sound = [{ clip: 'larg' }]\nexport const draw = () => {}\n`, /sound\[0\]: there is no clip "larg"/],
  ]) {
    const cut = await open(dir, write(script))
    const said = cut.wrong ?? await cut.pictures(Array.from({ length: 150 }, (_, k) => k)).then(() => null, error => error.message.replace(/^page\.evaluate: Error: /, ''))
    assert.match(String(said), why)
    await cut.close()
  }
  const r = await cutProject(dir, 'preview-video/cut.js')
  assert.deepEqual([codes(r), r.file, readFileSync(join(dir, 'preview-video.mp4'), 'utf8')], [['E_VIDEO_CUT'], null, 'the one before'])
  await assert.rejects(cutProject(dir, 'preview-video/other.js'), /there is no script other\.js/)
  writeFileSync(join(dir, '..', 'outside.js'), '')
  await assert.rejects(cutProject(dir, '../outside.js'), /has to be in the project folder/)
})

test('the steps of the skill, pasted as they stand into a project that has just been made', { skip }, () => {
  const dir = youngGame()
  const { text } = readSkill('export-game', 'preview-cut.md')
  const [, record] = /```sh\n\s*mpstudio (.*)\n\s*```/.exec(text)
  const [, cut] = /`mpstudio (video \. --cut [^`]*)`/.exec(text)
  const kept = run(record.split(' '), {}, undefined, { cwd: dir })
  assert.equal(kept.status, 0, kept.stdout + kept.stderr)
  writeFileSync(join(dir, 'preview-video', 'cut.js'), /```js\n([\s\S]*?)```/.exec(text)[1])
  const made = run(cut.split(' '), {}, undefined, { cwd: dir })
  assert.equal(made.status, 0, made.stdout + made.stderr)
  assert.match(made.stdout, /^video: 10 s, 1280x720.*without sound$/m)
})

test('the command line and the MCP server: clips of one game, then the script of the skill', { skip }, async () => {
  const dir = playGame()
  const kept = run(['video', dir, '--clip', 'run', '--from', 'play', '--at', '1,3,6', '--seconds', '4', '--json'])
  assert.equal(kept.status, 0, kept.stdout + kept.stderr)
  const said = JSON.parse(kept.stdout)
  assert.deepEqual([said.ok, said.clips.map(c => c.file), said.video.file, said.video.pictures, said.video.recorded.after], [true, [1, 2, 3].map(n => `preview-video/run-${n}.mp4`), null, '.mpstudio/check/video.jpg', [1, 3, 6]])
  assert.ok(!kept.stdout.includes(dir) && !existsSync(join(dir, 'preview-video.mp4')))
  const text = readSkill('export-game', 'preview-cut.md').text
  writeFileSync(join(dir, 'preview-video', 'cut.js'), /```js\n([\s\S]*?)```/.exec(text)[1])
  const made = run(['video', dir, '--cut', 'preview-video/cut.js'])
  assert.equal(made.status, 0, made.stdout + made.stderr)
  assert.match(made.stdout, /^video: 10 s, 1280x720, 30 pictures[\s\S]*written: .*preview-video\.mp4[\s\S]*PASS\n$/m)
  assert.match(run(['video', dir, '--cut', 'preview-video/cut.js', '--seed', '1']).stderr, /--seed is for recording/)

  const { client, close } = await connectMcp({ env: { MPSTUDIO_KEY_DIR: temp('keys'), MPSTUDIO_STATE_DIR: temp('state') } })
  try {
    const call = (args) => client.callTool({ name: 'video', arguments: { projectDir: dir, ...args } })
    const more = await call({ clip: 'run', from: 'play', at: [1], seconds: 2, language: 'en' })
    assert.equal(more.isError, undefined, more.content[0].text)
    assert.deepEqual(more.content.map(c => c.type), ['text', 'image'])
    assert.match(more.content[0].text, /clip: preview-video\/run-4\.mp4 [\s\S]*the skill tool with name: "export-game", reference: "preview-cut\.md"/)
    const cut = await call({ cut: 'preview-video/cut.js' })
    assert.equal(cut.isError, undefined, cut.content[0].text)
    assert.match(cut.content[0].text, /^video: 10 s, 1280x720[\s\S]*written: preview-video\.mp4[\s\S]*PASS$/m)
    assert.doesNotMatch(cut.content[0].text, /mpstudio |--/)
    assert.match((await call({ cut: 'preview-video/cut.js', from: 'play' })).content[0].text, /from is for recording/)
    assert.equal((await call({ cut: '../cut.js' })).isError, true)
  } finally { await close() }

  // The game is asked for the language of the call: this one says as its state which it got.
  const spoken = playGame()
  writeFileSync(join(spoken, 'dist', 'main.js'), readFileSync(join(spoken, 'dist', 'main.js'), 'utf8').replace("let state = 'title'", 'let state = MotionPad.language'))
  const other = await recordProject(spoken, { clip: 'ja', language: 'ja', seconds: 1, sound: false })
  assert.deepEqual([codes(other), other.states[0].state, other.clips.length], [[], 'ja', 1])

  // None of it goes into a package, not even where the project folder is the output folder.
  assert.deepEqual(readdirSync(join(dir, 'preview-video')).sort(), ['.gitignore', 'cut.js', 'earlier_video_1.mp4', 'run-1.mp4', 'run-2.mp4', 'run-3.mp4', 'run-4.mp4'])
  const flat = playGame({ inProjectFolder: true })
  writeFileSync(folder(flat)('run-1.mp4'), 'x')
  writeFileSync(folder(flat)('cut.js'), 'x')
  assert.deepEqual((await listFiles(flat, { projectDir: flat })).problems, [])
  assert.ok(![...(await collectPackage(await readProjectConfig(flat))).data.keys()].some(f => f.includes('preview-video')))
})
