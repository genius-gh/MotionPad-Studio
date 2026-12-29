// Real recordings of small games: what is in the file is measured from the file, and a game that has
// a preview video is checked and exported without it.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { collectPackage, listFiles, readProjectConfig } from '../src/core/package.js'
import { checkVideo } from '../src/core/video-check.js'
import { defaultKeyFolder } from '../src/core/key-folder.js'
import { recordProject, videoLines, videoResult } from '../src/core/video-project.js'
import { readPackage } from '../src/core/zip-read.js'
import { leftToDo } from '../src/handoff/flows.js'
import { chrome, connectMcp, run } from './helpers.mjs'
import { busyFile } from './video-boxes.mjs'
import { muteGame, playGame, pulseGame, showGame, youngGame } from './video-games.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-video-${name}-`))
const codes = ({ findings }) => findings.map(f => f.code)
const SOUNDS = ['AAC-LC', 'Opus']
/** Where a list rises over `level`, as its indices. */
const rises = (list, level) => list.flatMap((x, i) => (i && list[i - 1] < level && x >= level ? [i] : []))
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1]

// The most the sound may be away from the picture, in the middle of all pulses: earlier than 45 ms a
// sound is noticed to come too early (ITU-R BT.1359); being late is noticed later than that.
const APART_MS = 45

for (const [how, encoding] of [['context'], ['context', { soundCodecs: ['opus'] }], ['rate44100'], ['element']]) {
  test(`light and sound that begin together do so in the video: ${how}${encoding ? ' in Opus' : ''}`, { skip }, async (t) => {
    const dir = pulseGame(how)
    const r = await recordProject(dir, { shots: [{ shot: 'video' }, { wait: 500 }, { cell: 4 }], seconds: 8, encoding })
    assert.deepEqual(codes(r), [], JSON.stringify([r.findings, r.notes]))
    assert.ok(encoding ? r.facts.sound === 'Opus' : SOUNDS.includes(r.facts.sound), r.facts.sound)
    const { measures: { look, sound } } = await checkVideo(readFileSync(r.file), { stills: 0 })
    const bright = look.luma.map(squares => squares.reduce((a, b) => a + b, 0) / squares.length)
    const lights = rises(bright, 130).map(i => look.times[i] * 1000)
    // A tone may have a gap where a busy computer gave none of it: only one that begins after silence counts.
    const tones = rises(sound.peaks, 0.05).filter(i => sound.peaks.slice(Math.max(0, i - 30), i).every(p => p < 0.05)).map(i => i * 10)
    assert.ok(lights.length >= 8 && tones.length >= 7, `${lights.length} lights, ${tones.length} tones`)
    const apart = tones.map(tone => tone - lights.reduce((a, b) => (Math.abs(b - tone) < Math.abs(a - tone) ? b : a)))
    t.diagnostic(`${process.platform}, ${r.facts.sound}: the sound is ${Math.round(middle(apart))} ms after the light (${apart.map(Math.round).join(' ')})`)
    assert.ok(Math.abs(middle(apart)) <= APART_MS, `${apart.map(Math.round).join(' ')} ms`)
    // As loud as in the game: 0.4 of full scale, and half of an element's file at half its volume.
    const loudest = Math.max(...sound.peaks)
    assert.ok(Math.abs(loudest - (how === 'element' ? 0.25 : 0.4)) < 0.06, `${loudest}`)
  })
}

test('a simulated player plays by `next` from the title on, and the recording begins in the round', { skip }, async () => {
  const dir = playGame()
  const r = await recordProject(dir, { from: 'play', after: 1, seconds: 5, seed: 3 })
  assert.deepEqual([codes(r), r.notes], [[], []])
  assert.deepEqual([r.facts.seconds, r.facts.width, r.facts.height, r.facts.framesPerSecond, r.facts.picture.slice(0, 5)], [5, 1280, 720, 30, 'H.264'])
  assert.ok(SOUNDS.includes(r.facts.sound))
  assert.ok(r.facts.bytes <= 5 * 256 * 1024, `${r.facts.bytes} bytes, of the 2.5 MB for ten seconds that are aimed for`)
  assert.deepEqual(r.states.map(s => s.state), ['title', 'play'])
  assert.equal(r.file, join(dir, 'preview-video.mp4'))
  assert.ok(existsSync(r.film.file) && r.film.shown === 9)
  const { measures: { sound } } = await checkVideo(readFileSync(r.file), { stills: 0 })
  assert.ok(rises(sound.peaks, 0.1).length >= 5, 'a note on each step')
  // Once more: the video that was there is kept, and a bad attempt touches neither.
  const first = readFileSync(r.file)
  const again = await recordProject(dir, { from: 'play', seconds: 5, sound: false })
  assert.deepEqual([codes(again), again.facts.sound], [[], null])
  assert.deepEqual(readFileSync(again.before), first)
  const second = readFileSync(r.file)
  const never = await recordProject(dir, { from: 'boss', seconds: 5, leadMs: 4000 })
  assert.deepEqual([codes(never), never.file], [['E_VIDEO_PLAY'], null])
  assert.match(never.findings[0].message, /never in the state "boss"; this answer lists the states it was in/)
  assert.deepEqual(never.states.map(s => s.state), ['title', 'play'])
  assert.deepEqual([readFileSync(r.file), readFileSync(again.before)], [second, first])
})

test('a game that says it can show itself is recorded doing so, from its first point on and not from its countdown, with its sound', { skip }, async () => {
  // The countdown is white and its play is dark. `playing` comes with the countdown.
  const dir = showGame({ count: 4000, points: 200 })
  const r = await recordProject(dir, { seconds: 5 })
  assert.deepEqual(codes(r), [], JSON.stringify([r.findings, r.notes]))
  assert.deepEqual([r.plan.attract, r.plan.who, r.facts.seconds, SOUNDS.includes(r.facts.sound)], [true, null, 5, true])
  const played = r.states.find(s => s.state === 'play').at
  assert.ok(r.began >= played && r.began < played + 2500, `the play began at ${played} ms, the video at ${r.began}`)
  const { measures: { look, sound } } = await checkVideo(readFileSync(r.file), { stills: 0 })
  const bright = look.luma.map(squares => squares.reduce((a, b) => a + b, 0) / squares.length)
  assert.ok(Math.max(...bright) < 120, `no picture of the countdown: ${bright[0]}`)
  assert.ok(rises(sound.peaks, 0.1).length >= 8, 'a note on each step')
  assert.match(videoLines(r)[0], /^the game showed itself \("attract" in game\.json\), and the video begins at \d+\.\d s$/)
  assert.deepEqual(Object.keys(videoResult(r).video.recorded).slice(0, 3), ['who', 'attract', 'began'])

  // A game without a title: the first screen of the recording is the play, and no menu.
  const straight = await recordProject(showGame({ then: 'begins in its play', points: 8 }), { seconds: 5 })
  assert.equal(straight.states[0].state, 'play')
  assert.ok(straight.states.length > 1 && straight.began < straight.states[1].at)
  assert.deepEqual(codes(straight), [])

  // Who, or from which moment, is still the person's to say.
  const sharp = await recordProject(dir, { who: 'sharp', from: 'play', seconds: 5 })
  assert.deepEqual([codes(sharp), sharp.plan.who, sharp.plan.attract, videoResult(sharp).video.recorded.seed], [[], 'sharp', undefined, sharp.plan.seed])
  const early = await recordProject(dir, { from: 'countdown', seconds: 5 })
  assert.equal(early.plan.attract, true)
  assert.ok(early.began < early.states.find(s => s.state === 'play').at)
})

test('a game that stops while it shows itself gives no video, and the answer says why at once', { skip }, async () => {
  const dir = showGame({ then: 'ends', points: 8 })
  const started = performance.now()
  const r = await recordProject(dir, { seconds: 10 })
  assert.deepEqual([codes(r), r.file, existsSync(join(dir, 'preview-video.mp4'))], [['E_ATTRACT_STUCK'], null, false])
  assert.ok(performance.now() - started < 60000, 'not after the two minutes that a moment is waited for')
  const none = await recordProject(showGame({ then: 'mute' }), { seconds: 5 })
  assert.deepEqual([codes(none), none.file], [['E_ATTRACT_NO_NEXT'], null])
})

test('the title is no play, a silent game has no sound track, and who steps by `next` cannot play a game without it', { skip }, async () => {
  const title = await recordProject(playGame(), { seconds: 5 })
  assert.deepEqual([codes(title), title.file !== null], [['W_VIDEO_MENU'], true])
  assert.match(title.findings[0].message, /first screen of the game$/)
  const mute = await recordProject(muteGame(), { from: 'play', seconds: 5 })
  assert.deepEqual([codes(mute), mute.facts.sound, mute.file !== null], [['W_VIDEO_SILENT'], null, true])
  const none = await recordProject(pulseGame('context'), { who: 'sharp', seconds: 5 })
  assert.deepEqual([codes(none), none.file], [['E_VIDEO_PLAY'], null])
  assert.match(none.findings[0].next, /shots file/)
  const missed = await recordProject(playGame(), { shots: [{ waitFor: { state: 'boss' }, timeoutMs: 300 }, { shot: 'video' }, { cell: 4 }] })
  assert.deepEqual([codes(missed), missed.file], [['E_SHOTS_STEP'], null])
})

test('the command line and the MCP server: record, look, judge a file', { skip }, async () => {
  const dir = playGame()
  writeFileSync(join(dir, 'steps.json'), JSON.stringify({ steps: [{ cell: 4 }, { waitFor: { state: 'play' } }, { shot: 'video' }, ...Array.from({ length: 8 }, (_, i) => [{ cell: i % 2 ? 4 : 6 }, { wait: 400 }]).flat()] }))
  const cli = run(['video', dir, '--shots', join(dir, 'steps.json'), '--seconds', '5', '--json'])
  assert.equal(cli.status, 0, cli.stdout + cli.stderr)
  const said = JSON.parse(cli.stdout)
  assert.deepEqual([said.ok, said.command, said.video.file, said.video.pictures, said.video.recorded.who], [true, 'video', 'preview-video.mp4', '.mpstudio/check/video.jpg', null])
  assert.ok(!cli.stdout.includes(dir))
  const judged = run(['video', join(dir, 'preview-video.mp4')])
  assert.equal(judged.status, 0, judged.stdout)
  assert.match(judged.stdout, /^video: 5 s, 1280x720.*\n(?:.*\n)*pictures: .*video\.jpg.*\nPASS\n$/m)
  const bad = join(temp('bad'), 'bad.mp4')
  writeFileSync(bad, 'no video')
  const refused = run(['video', bad])
  assert.deepEqual([refused.status, /E_VIDEO_FILE/.test(refused.stdout), /FAIL/.test(refused.stdout)], [1, true, true])
  assert.match(run(['video', dir, '--shots', join(dir, 'steps.json'), '--from', 'play']).stderr, /leave out from and after/)

  const { client, close } = await connectMcp({ env: { MPSTUDIO_KEY_DIR: temp('keys'), MPSTUDIO_STATE_DIR: temp('state') } })
  try {
    const call = (args) => client.callTool({ name: 'video', arguments: { projectDir: dir, ...args } })
    const made = await call({ from: 'play', seconds: 5 })
    assert.equal(made.isError, undefined, made.content[0].text)
    assert.deepEqual(made.content.map(c => c.type), ['text', 'image'])
    assert.match(made.content[0].text, /written: preview-video\.mp4, next to game\.json[\s\S]*cuts off about 9%[\s\S]*PASS/)
    assert.doesNotMatch(made.content[0].text, /mpstudio |--/)
    // One made to exhaust its reader: the calls after it are answered all the same.
    writeFileSync(join(dir, 'phone.mp4'), busyFile())
    const other = await call({ file: 'phone.mp4' })
    assert.deepEqual([other.isError, other.structuredContent.findings.map(f => f.code)], [true, ['E_VIDEO_FILE']])
    assert.equal((await call({ file: '../else.mp4' })).isError, true)
    assert.match((await call({ file: 'phone.mp4', seconds: 5 })).content[0].text, /seconds is for recording/)
  } finally { await close() }
})

/** The command in backticks in a text, as run() takes it. */
const pasted = (text, pattern) => { const [, words] = pattern.exec(text) ?? assert.fail(`no command in: ${text}`); return words.split(' ') }

test('a game that does not say which steps would help: the command that the export prints works as it stands, and a player who cannot play it names the one who can', { skip }, () => {
  const dir = youngGame()
  const { video } = leftToDo({ info: {}, folder: defaultKeyFolder(), files: ['g.mpsg'], videos: [] })
  const command = pasted(video, /`mpstudio(?:\.cmd)? (video [^`]*)`/)
  const made = run(command, {}, undefined, { cwd: dir })
  assert.equal(made.status, 0, made.stdout + made.stderr)
  assert.match(made.stdout, /^played by the simulated player random/m)
  assert.match(made.stdout, /^note: the first screen of the game does not report `next`.*random/m)
  assert.ok(existsSync(join(dir, 'preview-video.mp4')))

  // Who is asked for by name is not replaced by another: the answer has the command that works.
  const refused = run(['video', dir, '--who', 'sharp', '--seconds', '5'])
  assert.deepEqual([refused.status, /E_VIDEO_PLAY/.test(refused.stdout)], [1, true])
  const other = run([...pasted(refused.stdout, /next: .*`mpstudio (video [^`]*)`/), '--seconds', '5'], {}, undefined, { cwd: dir })
  assert.equal(other.status, 0, other.stdout + other.stderr)
})

test('the preview video is in no package, wherever the output folder is: build, check and export', { skip }, async () => {
  for (const inProjectFolder of [false, true]) {
    const dir = playGame({ inProjectFolder })
    const made = await recordProject(dir, { from: 'play', seconds: 5 })
    assert.ok(made.file && existsSync(made.file))
    const config = await readProjectConfig(dir)
    assert.ok(!(await listFiles(config.distDir, { projectDir: dir })).files.some(f => f.endsWith('.mp4')))
    assert.ok(![...(await collectPackage(config)).data.keys()].some(f => f.endsWith('.mp4')))
    assert.equal(run(['build', dir]).status, 0)
    const checked = run(['check', dir])
    assert.equal(checked.status, 0, checked.stdout)
    const out = join(temp('out'), 'play.mpsg')
    const exported = run(['export', dir, '-o', out], { MPSTUDIO_KEY_DIR: temp('keys'), MPSTUDIO_STATE_DIR: temp('state') })
    assert.equal(exported.status, 0, exported.stdout + exported.stderr)
    const read = readPackage(readFileSync(out))
    assert.ok(read.ok, JSON.stringify(read))
    assert.deepEqual([...read.files.keys()].filter(f => /mp4|video/.test(f)), [])
    assert.ok(!readFileSync(out).includes('preview-video'))
    // It is the author's file: cleaning the project leaves it.
    assert.equal(run(['clean', dir]).status, 0)
    assert.ok(existsSync(made.file) && !existsSync(join(dir, '.mpstudio')))
  }
  // Under another name in the output folder it is what it always was: a file no package takes.
  const dir = playGame()
  writeFileSync(join(dir, 'dist', 'intro.mp4'), 'x')
  assert.match(run(['check', dir]).stdout, /E_EXTENSION/)
})
