// The preview video of a game when it is exported: beside the package and never in it, and never a
// reason to stop. The package is the same byte for byte whether there is a video or not. For a game
// that can show itself the export records one, unless the person has their own.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { before, test } from 'node:test'
import { exportGame } from '../src/core/export.js'
import { AUTO_PATH, playDigest, recordAuto, videoNotices } from '../src/core/export-video.js'
import { makeFinding } from '../src/core/findings.js'
import { collectPackage, readProjectConfig } from '../src/core/package.js'
import { checkVideo } from '../src/core/video-check.js'
import { readPackage } from '../src/core/zip-read.js'
import { chrome, connectMcp, countedBrowser, run } from './helpers.mjs'
import { busyFile } from './video-boxes.mjs'
import { playGame, showGame, videoFile } from './video-games.mjs'

const skip = chrome ? false : 'no system Chrome'
const temp = (name) => mkdtempSync(join(tmpdir(), `mpstudio-beside-${name}-`))
const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const keys = { MPSTUDIO_KEY_DIR: temp('keys'), MPSTUDIO_STATE_DIR: temp('state') }

let good
let black
before(async () => { if (!skip) [good, black] = [await videoFile(), await videoFile({ black: true })] })

const exported = (dir, ...more) => {
  const r = run(['export', dir, '--json', ...more], keys)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  return JSON.parse(r.stdout)
}

test('without a video, with one, and with one that cannot be used: the same package, and the video only beside it', { skip, timeout: 600000 }, () => {
  const dir = playGame()
  const video = join(dir, 'preview-video.mp4')
  // The first export writes who signed into game.json; the ones that are compared come after it.
  exported(dir, '-o', join(temp('first'), 'play.mpsg'))
  const packages = {}
  const said = {}
  for (const [name, bytes] of [['none', null], ['good', good], ['black', black], ['broken', busyFile()]]) {
    rmSync(video, { force: true })
    if (bytes) writeFileSync(video, bytes)
    const out = temp(name)
    said[name] = exported(dir, '-o', join(out, 'play.mpsg'))
    packages[name] = join(out, 'play.mpsg')
    assert.deepEqual(readdirSync(out).sort(), name === 'good' ? ['play.mp4', 'play.mpsg'] : ['play.mpsg'], name)
    if (bytes) assert.deepEqual(readFileSync(video), bytes, 'the project keeps its own')
  }
  assert.equal(new Set(Object.values(packages).map(sha)).size, 1, 'one package')
  assert.equal(new Set(Object.values(said).map(r => r.sha256)).size, 1)
  assert.ok(readPackage(readFileSync(packages.good)).ok)
  assert.ok(!readFileSync(packages.good).includes('mp4'))
  assert.deepEqual(readFileSync(join(packages.good, '..', 'play.mp4')), good)

  assert.deepEqual([said.none.video, said.good.video], [{ state: 'none' }, { state: 'copied', file: 'play.mp4', bytes: good.length }])
  assert.match(said.good.next.video, /Upload play\.mp4 there too.*MotionPad Plaza.*apart from the package/)
  assert.match(said.none.next.video, /^If you like/)
  for (const name of ['none', 'good']) assert.ok(!said[name].notices.some(n => /video/i.test(n)), JSON.stringify(said[name].notices))
  assert.deepEqual([said.black.video, said.broken.video], [{ state: 'refused', codes: ['E_VIDEO_BLACK'] }, { state: 'refused', codes: ['E_VIDEO_FILE'] }])
  for (const name of ['black', 'broken']) {
    assert.equal(said[name].next.video, undefined)
    assert.equal(said[name].notices.filter(n => /^warning: preview-video\.mp4 was not put beside the package/.test(n)).length, 1, JSON.stringify(said[name].notices))
  }
})

test('a file that is there is never replaced, in the project folder as well, and the lines for reading say what to upload', { skip, timeout: 600000 }, () => {
  const dir = playGame()
  writeFileSync(join(dir, 'preview-video.mp4'), good)
  writeFileSync(join(dir, 'play.mp4'), 'my own film')
  const r = run(['export', dir], keys)
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.equal(readFileSync(join(dir, 'play.mp4'), 'utf8'), 'my own film')
  assert.deepEqual(readFileSync(join(dir, 'play-2.mp4')), good)
  assert.match(r.stdout, /^next: Upload play-2\.mp4 there too, the preview video of the game: on MotionPad Plaza it is a file of its own/m)
  // The next package has another name, and so has its video.
  const again = exported(dir)
  assert.deepEqual([again.file, again.video.file], ['play-2.mpsg', 'play-2.mp4'])
  assert.equal(run(['check', dir]).status, 0, 'what an export left is no part of the game')
})

test('a package that is replaced because the person said so: the old video beside it stays, and the new one says its name', { skip, timeout: 600000 }, async () => {
  const dir = playGame()
  writeFileSync(join(dir, 'preview-video.mp4'), good)
  exported(dir)
  // Another video of the same game: the good one with a box behind it that players skip.
  const other = Buffer.concat([good, Buffer.from([0, 0, 0, 12, ...Buffer.from('freeabcd')])])
  writeFileSync(join(dir, 'preview-video.mp4'), other)
  const r = await exportGame({ projectDir: dir, keyFolder: keys.MPSTUDIO_KEY_DIR, stateFolder: keys.MPSTUDIO_STATE_DIR, overwrite: true, confirm: async () => true })
  assert.equal(r.ok, true, r.reason)
  assert.deepEqual([r.path, r.video.state, r.video.path], [join(dir, 'play.mpsg'), 'copied', join(dir, 'play-2.mp4')])
  assert.deepEqual([readFileSync(join(dir, 'play.mp4')), readFileSync(join(dir, 'play-2.mp4'))], [good, other])
})

test('over MCP: the video is in the answer and in the list, with no command in it; several games each have their own', { skip, timeout: 600000 }, async () => {
  const [one, two] = [playGame(), playGame()]
  writeFileSync(join(two, 'game.json'), readFileSync(join(two, 'game.json'), 'utf8').replaceAll('"play"', '"other"'))
  writeFileSync(join(one, 'preview-video.mp4'), good)
  writeFileSync(join(two, 'preview-video.mp4'), black)
  const { client, close } = await connectMcp({ env: keys })
  const call = async (name, args) => {
    let r = await client.callTool({ name, arguments: args }, undefined, { timeout: 300000 })
    while (r.structuredContent?.state === 'working') r = await client.callTool({ name, arguments: { ...args, run: r.structuredContent.run } }, undefined, { timeout: 300000 })
    return r
  }
  try {
    const made = await call('export_many', { projectDirs: [one, two] })
    assert.equal(made.isError, undefined, made.content[0].text)
    const { result } = made.structuredContent
    assert.deepEqual(result.games.map(g => g.video), [{ state: 'copied', file: 'play.mp4', bytes: good.length }, { state: 'refused', codes: ['E_VIDEO_BLACK'] }])
    assert.match(result.next.video, /^Upload play\.mp4 there too/)
    assert.match(made.content[0].text, /notice: warning: preview-video\.mp4 was not put beside the package/)
    assert.ok(existsSync(join(one, 'play.mp4')) && !existsSync(join(two, 'other.mp4')))
    rmSync(join(one, 'preview-video.mp4'))
    const none = await call('export', { projectDir: one })
    assert.deepEqual(none.structuredContent.result.video, { state: 'none' })
    const offer = none.structuredContent.result.next.video
    assert.match(offer, /the preview tool with open: true.*the video tool/)
    assert.doesNotMatch(offer, /mpstudio |--/)
    assert.ok(none.content[0].text.includes(`next: ${offer}`), none.content[0].text)
  } finally { await close() }
})

/** What an export would sign, after `change` was written into game.json. */
const candidateOf = async (dir, change = {}) => {
  const file = join(dir, 'game.json')
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), ...change }))
  return collectPackage(await readProjectConfig(dir))
}

test('the recording of a game that shows itself is kept until the game plays another way, and only the whole of it is used', async () => {
  const dir = showGame()
  const folder = join(dir, '.mpstudio', 'auto-video')
  let made = 0
  const flashing = makeFinding('W_VIDEO_FLASHING', 'it flashes')
  const record = async () => ({ mp4: Buffer.from(`film ${++made}`), findings: [flashing] })
  const export_ = async (change) => { const r = await recordAuto(dir, await candidateOf(dir, change), { record }); return [r.bytes.toString(), r.again, r.findings.map(f => f.message)] }
  assert.deepEqual(await export_(), ['film 1', false, ['it flashes']])
  assert.deepEqual(await export_(), ['film 1', true, ['it flashes']], 'what there is to look at in it is said again')
  assert.deepEqual(readdirSync(folder).sort(), ['.gitignore', 'recorded-by-export.json', 'recorded-by-export.mp4'])
  assert.equal(join(dir, AUTO_PATH), join(folder, 'recorded-by-export.mp4'))
  assert.equal(readFileSync(join(folder, '.gitignore'), 'utf8'), '*\n')
  assert.ok(!existsSync(join(dir, 'preview-video.mp4')), 'it is not the project\'s own')
  assert.ok(![...(await candidateOf(dir)).data.keys()].some(path => /mp4|recorded/.test(path)))

  writeFileSync(join(dir, 'listing.json'), JSON.stringify({ format: 'motionpad-listing', formatVersion: 1, texts: { en: { title: 'S', summary: 'A game.', description: 'Step on the tiles.' } } }))
  assert.deepEqual((await export_({ version: '0.2.0', title: 'Another name', tags: ['rhythm'] })).slice(0, 2), ['film 1', true], 'the same play under another name and version')
  writeFileSync(join(dir, 'dist', 'main.js'), `${readFileSync(join(dir, 'dist', 'main.js'), 'utf8')}\n// changed`)
  assert.deepEqual((await export_()).slice(0, 2), ['film 2', false])
  assert.deepEqual((await export_({ pad: { layouts: ['cross2'], players: { min: 1, max: 2 } } })).slice(0, 2), ['film 3', false], 'another mat')
  assert.deepEqual((await export_()).slice(0, 2), ['film 3', true])
  // Half a file, a film that somebody put in its place and a record that says nothing are no recording.
  for (const [name, bytes] of [['recorded-by-export.mp4', 'fil'], ['recorded-by-export.mp4', 'my own film'], ['recorded-by-export.json', '{'], ['recorded-by-export.json', '{}']]) {
    writeFileSync(join(folder, name), bytes)
    const [film, again] = await export_()
    assert.deepEqual([film, again], [`film ${made}`, false], `${name}: ${bytes}`)
  }

  // The summary before the signing shows 400 characters of each.
  const said = videoNotices(await recordAuto(dir, await candidateOf(dir), { record }))
  assert.ok(said.every(line => line.length <= 400), said.map(line => line.length).join(' '))
  assert.match(said[0], /since the project has none; it is the same one as last time.*Yours comes first: put it next to game\.json as preview-video\.mp4/)
  assert.deepEqual(said.slice(1).map(line => line.split(':')[0]), ['warning', 'preview video'])
  assert.match(said[2], /delete \.mpstudio\/auto-video and export once more/)

  const missed = await recordAuto(showGame(), await candidateOf(dir), { record: async () => ({ mp4: null, findings: [makeFinding('E_VIDEO_TOO_BIG', 'the video is too big'), flashing] }) })
  assert.deepEqual([missed.state, missed.missed.map(f => f.code)], ['none', ['E_VIDEO_TOO_BIG']])
  const [notice, ...rest] = videoNotices(missed)
  assert.match(notice, /^warning: no preview video could be recorded of the game showing itself; the game is exported without one\. E_VIDEO_TOO_BIG: the video is too big\./)
  assert.deepEqual(rest, [])
})

test('what decides how a game looks when it shows itself: its files and its mat, and nothing that only names it', async () => {
  const dir = showGame()
  const first = await playDigest(await candidateOf(dir))
  assert.equal(await playDigest(await candidateOf(dir, { version: '3.0.0', title: 'x', tags: ['rhythm'], languages: ['ja'] })), first)
  assert.notEqual(await playDigest(await candidateOf(dir, { assets: { groups: { boot: ['main.js'] } } })), first)
})

test('a game that can show itself: recorded once beside its package, again when it changed, never in place of the person\'s own film, and not at all when asked', { skip: skip || (process.platform === 'win32' && 'the browser is a shell script here'), timeout: 900000 }, async () => {
  const { env, starts, failAt } = countedBrowser()
  const export_ = (dir, ...more) => { const r = run(['export', dir, '--json', ...more], { ...keys, ...env }); assert.equal(r.status, 0, r.stdout + r.stderr); return { ...JSON.parse(r.stdout), said: r.stderr, starts: starts() } }
  const about = (r) => r.notices.filter(n => /video/.test(n))

  const plain = export_(showGame({ attract: undefined }))
  assert.deepEqual([plain.video, about(plain), /itself/.test(plain.said)], [{ state: 'none' }, [], false])

  const dir = showGame({ points: 40 })
  const first = export_(dir)
  // One to watch it, one to record it.
  assert.equal(first.starts, plain.starts + 2)
  assert.deepEqual([first.video.state, first.video.file, first.video.auto], ['copied', 'shows.mp4', true])
  assert.match(about(first)[0], /^preview video: Studio recorded it of the game showing itself, since the project has none\. Look at it before you upload it\..*`--no-auto-video` records none\.$/)
  assert.match(first.next.video, /^Upload shows\.mp4 there too/)
  assert.match(first.said, /recording 10 s of the game showing itself/)
  const film = readFileSync(join(dir, 'shows.mp4'))
  const { findings, facts } = await checkVideo(film, { stills: 0 })
  assert.deepEqual([findings, facts.seconds, facts.sound !== null], [[], 10, true])
  assert.ok(!existsSync(join(dir, 'preview-video.mp4')))
  assert.equal(readPackage(readFileSync(join(dir, 'shows.mpsg'))).attract, true)
  assert.ok(!readFileSync(join(dir, 'shows.mpsg')).includes('mp4'))

  const second = export_(dir)
  assert.deepEqual([second.starts, second.file, second.video.file, /recording/.test(second.said)], [plain.starts + 1, 'shows-2.mpsg', 'shows-2.mp4', false])
  assert.deepEqual(readFileSync(join(dir, 'shows-2.mp4')), film)
  assert.match(about(second)[0], /the same one as last time/)

  writeFileSync(join(dir, 'dist', 'main.js'), `${readFileSync(join(dir, 'dist', 'main.js'), 'utf8')}\n// changed`)
  const changed = export_(dir)
  assert.deepEqual([changed.starts, changed.video.auto, /recording 10 s/.test(changed.said)], [plain.starts + 2, true, true])
  assert.notDeepEqual(readFileSync(join(dir, changed.video.file)), film)

  const none = export_(dir, '--no-auto-video')
  assert.deepEqual([none.starts, none.video, about(none)], [plain.starts + 1, { state: 'none' }, []])

  // The browser of the recording does not start: the game is exported all the same.
  writeFileSync(join(dir, 'dist', 'main.js'), `${readFileSync(join(dir, 'dist', 'main.js'), 'utf8')}\n// again`)
  failAt(plain.starts + 2)
  const missed = export_(dir)
  failAt(0)
  assert.deepEqual([missed.starts, missed.video, existsSync(join(dir, missed.file))], [plain.starts + 2, { state: 'none' }, true])
  assert.match(about(missed)[0], /^warning: no preview video could be recorded of the game showing itself; the game is exported without one\. E_BROWSER_MISSING: /)
  assert.match(missed.next.video, /^If you like, add a preview video/)

  writeFileSync(join(dir, 'preview-video.mp4'), good)
  const own = export_(dir)
  assert.deepEqual([own.video, about(own)], [{ state: 'copied', file: own.video.file, bytes: good.length }, []])
  assert.deepEqual([readFileSync(join(dir, own.video.file)), readFileSync(join(dir, 'preview-video.mp4'))], [good, good])
  // One of the person's own that cannot be used is still the only one that is spoken of.
  writeFileSync(join(dir, 'preview-video.mp4'), black)
  assert.deepEqual(export_(dir).video, { state: 'refused', codes: ['E_VIDEO_BLACK'] })
})

test('over MCP: a recorded video says so, in words for tools, and autoVideo: false leaves it out', { skip, timeout: 600000 }, async () => {
  const dir = showGame()
  const { client, close } = await connectMcp({ env: keys })
  const call = (name, args) => client.callTool({ name, arguments: args }, undefined, { timeout: 300000 })
  try {
    const none = await call('export', { projectDir: dir, autoVideo: false })
    assert.deepEqual(none.structuredContent.result.video, { state: 'none' })
    rmSync(join(dir, 'shows.mpsg'))
    const many = await call('export_many', { projectDirs: [dir], autoVideo: false })
    assert.deepEqual(many.structuredContent.result.games.map(g => g.video), [{ state: 'none' }])
    assert.deepEqual(exported(dir, '--out-dir', temp('many'), '--no-auto-video').games.map(g => g.video), [{ state: 'none' }], 'the command line, for several')
    assert.ok(!existsSync(join(dir, '.mpstudio', 'auto-video')))
    rmSync(join(dir, 'shows.mpsg'))
    const { result } = (await call('export_many', { projectDirs: [dir] })).structuredContent
    assert.deepEqual([result.games[0].video.state, result.games[0].video.file, result.games[0].video.auto], ['copied', 'shows.mp4', true])
    const notice = result.games[0].notices.find(n => /^preview video/.test(n))
    assert.match(notice, /the video tool records one.*the preview tool with open: true.*`autoVideo: false` records none/)
    assert.doesNotMatch(notice, /mpstudio |--/)
  } finally { await close() }
})
