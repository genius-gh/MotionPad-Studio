// The files of a preview video in a project: a new video never costs somebody the one that was there,
// however often it is made again, and one that cannot be written leaves everything as it was.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { cleanProject } from '../src/core/clean.js'
import { placeVideo } from '../src/core/export-video.js'
import { explainError } from '../src/core/findings.js'
import { collectPackage, listFiles, readProjectConfig } from '../src/core/package.js'
import { startGameServer, VIDEO_ROUTE } from '../src/core/server.js'
import { keepClips, keepVideo, recordProject, videoPlan } from '../src/core/video-project.js'
import { run } from './helpers.mjs'
import { playGame, showGame } from './video-games.mjs'

const text = (...path) => readFileSync(join(...path), 'utf8')
const videos = (dir) => readdirSync(join(dir, 'preview-video')).filter(name => name.endsWith('.mp4')).sort()

test('however often a video is made again, every one that was there before is still there, under a name that says so', async () => {
  // Where the project folder is the output folder, whatever is left lying about would go into the game.
  const dir = playGame({ inProjectFolder: true })
  writeFileSync(join(dir, 'preview-video.mp4'), 'mine')
  const before = []
  for (const made of ['one', 'two', 'three']) before.push((await keepVideo(dir, Buffer.from(made))).before)
  assert.equal(text(dir, 'preview-video.mp4'), 'three')
  assert.deepEqual(before, [1, 2, 3].map(n => join(dir, 'preview-video', `earlier_video_${n}.mp4`)))
  assert.deepEqual(before.map(file => text(file)), ['mine', 'one', 'two'])
  // One that the person threw away, or took out, gives its number to nobody else while a later one is there.
  mkdirSync(join(dir, 'elsewhere'))
  writeFileSync(join(dir, 'preview-video', 'earlier_video_7.mp4'), 'put here by hand')
  assert.equal((await keepVideo(dir, Buffer.from('four'))).before, join(dir, 'preview-video', 'earlier_video_8.mp4'))

  assert.deepEqual((await listFiles(dir, { projectDir: dir })).problems, [])
  assert.ok(![...(await collectPackage(await readProjectConfig(dir))).data.keys()].some(file => file.includes('video')))
  mkdirSync(join(dir, '.mpstudio', 'check'), { recursive: true })
  await cleanProject(dir)
  assert.deepEqual([videos(dir), text(dir, 'preview-video.mp4')], [[1, 2, 3, 7, 8].map(n => `earlier_video_${n}.mp4`), 'four'])
  assert.match(text(dir, 'preview-video', '.gitignore'), /^\*\.mp4$/m)
  // A clip can never have such a name.
  assert.throws(() => videoPlan(undefined, { clip: 'earlier_video' }), /letters, digits/)
})

test('git leaves the earlier videos out also when the person has put a film of their own into the folder first', async () => {
  const dir = playGame()
  mkdirSync(join(dir, 'preview-video'))
  writeFileSync(join(dir, 'preview-video', 'mine.mp4'), 'my film')
  for (const made of ['one', 'two']) await keepVideo(dir, Buffer.from(made))
  assert.match(text(dir, 'preview-video', '.gitignore'), /^\*\.mp4$/m)
  // One that the person took away does not come back.
  rmSync(join(dir, 'preview-video', '.gitignore'))
  await keepVideo(dir, Buffer.from('three'))
  assert.ok(!existsSync(join(dir, 'preview-video', '.gitignore')))
})

test('the first video of a project leaves nothing else behind', async () => {
  const dir = playGame()
  assert.deepEqual(await keepVideo(dir, Buffer.from('one')), { file: join(dir, 'preview-video.mp4'), before: null })
  assert.deepEqual(readdirSync(dir).sort(), ['dist', 'game.json', 'preview-video.mp4'])
})

/** A write on a disk that is full after some bytes. */
const full = async (out, bytes) => { await out.writeFile(bytes.subarray(0, 2)); throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' }) }
/** Every file under `dir`, with what is in it. */
const contents = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => [join(e.parentPath, e.name).slice(dir.length + 1).replaceAll('\\', '/'), text(e.parentPath, e.name)]))

test('a full disk: the video that was there stays, however often it is tried, and nothing half written is left', async () => {
  const dir = playGame()
  writeFileSync(join(dir, 'preview-video.mp4'), 'mine')
  await keepVideo(dir, Buffer.from('one'))
  const before = contents(dir)
  for (let i = 0; i < 2; i++) {
    const error = await keepVideo(dir, Buffer.from('two'), { write: full }).then(() => null, e => e)
    assert.deepEqual(contents(dir), before)
    const { code, message, next } = explainError(error)
    assert.equal(code, 'E_VIDEO_WRITE')
    assert.match(message, /^the video could not be written: there is no room left on the disk \(ENOSPC\)\. The one that was there is unchanged$/)
    assert.match(next, /Make room/)
  }
  // The clips of one recording: the first is whole and stays, the second is not there at all.
  let written = 0
  const second = (out, bytes) => (++written === 2 ? full(out, bytes) : out.writeFile(bytes))
  await assert.rejects(keepClips(dir, 'run', ['a1', 'a2', 'a3'].map(name => ({ mp4: Buffer.from(name) })), { write: second }), /^Error: the clip run-2\.mp4 could not be written: there is no room left/)
  assert.deepEqual(contents(dir), { ...before, 'preview-video/run-1.mp4': 'a1' })
})

test('the last step fails: the video that was there gets its name back', async () => {
  const dir = playGame()
  writeFileSync(join(dir, 'preview-video.mp4'), 'mine')
  // The new file disappears before it can get its name.
  const lost = async (out, bytes) => { await out.writeFile(bytes); for (const name of readdirSync(dir)) if (name.endsWith('.tmp')) rmSync(join(dir, name)) }
  await assert.rejects(keepVideo(dir, Buffer.from('one'), { write: lost }), /The one that was there is unchanged/)
  assert.equal(text(dir, 'preview-video.mp4'), 'mine')
  assert.deepEqual(videos(dir), [])
})

test('something else has the name: it is not touched, and the message says which name it is', async () => {
  const dir = playGame()
  mkdirSync(join(dir, 'preview-video.mp4'))
  await assert.rejects(keepVideo(dir, Buffer.from('one')), /^Error: preview-video\.mp4 is no file/)
  rmSync(join(dir, 'preview-video.mp4'), { recursive: true })
  writeFileSync(join(dir, 'preview-video.mp4'), 'mine')
  writeFileSync(join(dir, 'preview-video'), 'a file')
  const before = contents(dir)
  await assert.rejects(keepVideo(dir, Buffer.from('one')), /^Error: preview-video is no folder/)
  assert.deepEqual(contents(dir), before)
})

test('a full disk beside a package: no part of the video is left there', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-place-'))
  writeFileSync(join(dir, 'x.mp4'), 'another film')
  await assert.rejects(placeVideo(Buffer.from('the video'), join(dir, 'x.mpsg'), { write: full }), { code: 'ENOSPC' })
  assert.deepEqual(contents(dir), { 'x.mp4': 'another film' })
  assert.equal(await placeVideo(Buffer.from('the video'), join(dir, 'x.mpsg')), join(dir, 'x-2.mp4'))
  assert.deepEqual(contents(dir), { 'x.mp4': 'another film', 'x-2.mp4': 'the video' })
})

test('the preview\'s page is told why its video was not written', async () => {
  const dir = playGame()
  writeFileSync(join(dir, 'preview-video.mp4'), 'mine')
  const log = []
  const record = async (mp4, { steps }) => {
    if (steps === 1) return keepVideo(dir, mp4, { write: full })
    if (steps === 2) { rmSync(join(dir, 'preview-video.mp4')); mkdirSync(join(dir, 'preview-video.mp4')); return keepVideo(dir, mp4) }
    throw new Error(`something with ${dir} in it`)
  }
  const served = await startGameServer({ source: async () => null, manifest: async () => Buffer.from('{}'), record, log: (line) => log.push(line) })
  try {
    const said = []
    for (const steps of [1, 2, 3]) {
      const r = await fetch(`${served.origin}${VIDEO_ROUTE}?steps=${steps}&changed=1`, { method: 'POST', headers: { Origin: served.origin, 'Content-Type': 'video/mp4' }, body: 'x' })
      said.push([r.status, await r.json()])
    }
    assert.deepEqual(said, [[500, { why: 'full', code: 'E_VIDEO_WRITE' }], [500, { why: 'taken', code: 'E_SYMLINK', name: 'preview-video.mp4' }], [500, { why: 'other' }]])
    assert.match(log[0], /^500 video \(the video could not be written: there is no room left on the disk/)
  } finally { await served.close() }
})

test('a file or a folder that is not there is said to be missing, by the name that was given', () => {
  for (const name of ['gone.mp4', 'gone']) {
    const r = run(['video', name])
    assert.equal(r.status, 1)
    assert.match(r.stderr, new RegExp(`^mpstudio: there is no file or folder ${name.replace('.', '\\.')}\\nnext: Give a game project folder to record it, or an \\.mp4 file to judge it\\.\\n$`))
  }
})

test('what cannot be recorded as it is asked for is refused before anything is made in the project', async () => {
  for (const dir of [playGame(), showGame()]) {
    for (const asked of [{ seconds: 99 }, { who: 'nobody' }, { layoutId: 'nope' }]) await assert.rejects(recordProject(dir, asked), (error) => error.studioCode === 'E_ARGS', JSON.stringify(asked))
    assert.ok(!existsSync(join(dir, '.mpstudio')))
  }
})
