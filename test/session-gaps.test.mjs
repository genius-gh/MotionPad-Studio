// What the whole-session sound run cannot measure is an error, never a pass, and a pass in which nothing
// was heard says so. The tones are made in code and must really play, so these need a browser whose audio
// clock runs.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { playtest, SESSION_MAX_SECONDS, summaryLines } from '../src/core/check.js'
import { checkTarget } from '../src/core/project-check.js'
import { folderSource, startGameServer } from '../src/core/server.js'
import { parseShotsText } from '../src/core/shots.js'
import { chrome, cleanProject, connectMcp, run } from './helpers.mjs'

const skip = chrome ? false : 'no system Chrome'

// A low tone made in code; `connect` is the nodes' own function unless a page borrows one from elsewhere.
const TONE = `
function tone(ctx = new AudioContext(), connect = null, { hz = 16000 / 36, level = 0.2 } = {}) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = hz
  gain.gain.value = level
  osc.connect(gain)
  if (connect) connect.call(gain, ctx.destination)
  else gain.connect(ctx.destination)
  osc.start()
}
const frame = () => document.body.appendChild(document.createElement('iframe')).contentWindow
let played = false
const once = (fn) => MotionPad.on('down', () => { if (!played) { played = true; fn() } })
`
const SHORT = [{ cell: 1 }, { wait: 1500 }]
const unmeasured = (r) => r.findings.filter(f => f.code === 'E_SESSION_AUDIO_MEASURE')
async function listen(js, { shots = SHORT, forwarded = false, ...options } = {}) {
  const dir = cleanProject({ extraJs: TONE + js })
  if (forwarded) {
    renameSync(join(dir, 'dist', 'index.html'), join(dir, 'dist', 'game.html'))
    writeFileSync(join(dir, 'dist', 'index.html'), '<!doctype html><title>f</title><script src="forward.js"></script>')
    writeFileSync(join(dir, 'dist', 'forward.js'), "location.replace('game.html')")
  }
  const manifest = () => Buffer.from('{"assets":{"groups":{"boot":[]}}}')
  const served = await startGameServer({ source: folderSource(join(dir, 'dist')), manifest, entry: 'index.html' })
  try {
    return await playtest(served, { outDir: mkdtempSync(join(tmpdir(), 'mpstudio-sl-')), sessionAudio: true, shots, ...options })
  } finally {
    await served.close()
  }
}

test('sound played from an iframe is not measured and says so; an iframe that plays nothing is fine', { skip }, async () => {
  for (const js of [
    'once(() => tone(new (frame().AudioContext)()))', // a context of the iframe's own
    'once(() => tone(new AudioContext(), frame().AudioNode.prototype.connect))', // the page's context, connected with the iframe's function
    'once(() => { const c = new AudioContext(), d = c.createMediaStreamDestination(), a = new (frame().Audio)(); a.srcObject = d.stream; a.play(); tone(c, function () { this.connect(d) }) })', // the page's sound in a MediaStream, which an element of the iframe plays
  ]) {
    const [f, ...more] = unmeasured(await listen(js))
    assert.ok(f, js)
    assert.deepEqual(more, [])
    assert.match(f.message, /iframe/)
    assert.match(f.next, /game's own page/)
  }
  const pictures = await listen('once(() => { const v = frame().document.createElement("video"); v.srcObject = document.createElement("canvas").captureStream(); tone() })')
  assert.deepEqual(unmeasured(pictures), [], 'a stream without sound in an element of the iframe')
  const fine = await listen('frame(); once(() => tone())')
  assert.deepEqual(fine.errors, [])
  assert.equal(fine.session.length, 1)
})

test('a page that loads again takes its sound with it and says so; a silent page, an entry page that forwards, a hash and pushState do not', { skip }, async () => {
  const first = "if (!location.search.includes('again'))"
  for (const js of [
    `${first} once(() => { tone(); setTimeout(() => { location.search = '?again' }, 400) })`, // sound, then away
    "if (location.search.includes('again')) tone(); else once(() => { location.search = '?again' })", // away, then sound
  ]) {
    const [f, ...more] = unmeasured(await listen(js))
    assert.ok(f, js)
    assert.deepEqual(more, [])
    assert.match(f.message, /loaded its page again or went to another/)
    assert.match(f.next, /one page/)
  }
  assert.deepEqual((await listen(`${first} once(() => { location.search = '?again' })`)).errors, [])
  for (const kept of [
    await listen("once(() => { tone(); location.hash = 'play'; history.pushState({}, '', '?level=2') })"),
    await listen('once(() => tone())', { forwarded: true }),
  ]) {
    assert.deepEqual(kept.errors, [])
    assert.equal(kept.session.length, 1)
  }
})

test('sound past what the measurement keeps says so; the limit is in seconds, whatever the rate', { skip }, async () => {
  assert.equal(SESSION_MAX_SECONDS, 90)
  const long = [{ cell: 1 }, { wait: 3000 }]
  const [f, ...more] = unmeasured(await listen('once(() => tone())', { shots: long, sessionMaxSeconds: 1 }))
  assert.match(f.message, /longer than the 1 s/)
  assert.match(f.next, /--shots/)
  assert.deepEqual(more, [])
  // Four times the frames of a 48 kHz context in the same time.
  const fast = await listen('once(() => tone(new AudioContext({ sampleRate: 4 * 48000 })))', { shots: long, sessionMaxSeconds: 6 })
  assert.deepEqual(fast.errors, [])
  assert.ok(fast.session[0].seconds > 2, JSON.stringify(fast.session))
})

test('only the game\'s own page counts as loading again: a window it opens does not', { skip }, async () => {
  const r = await listen("once(() => { tone(); window.open('index.html') })")
  assert.deepEqual(unmeasured(r), [])
})

test('what the sound session could not measure fails the check, and is not called silence', { skip }, async () => {
  const dir = cleanProject({ extraJs: `${TONE}once(() => tone(new (frame().AudioContext)()))` })
  const r = await checkTarget(dir, { sessionAudio: true, sessionShots: SHORT, outDir: mkdtempSync(join(tmpdir(), 'mpstudio-sl-')) })
  assert.equal(r.report.ok, false)
  assert.deepEqual(r.findings.filter(f => f.severity === 'error').map(f => f.code), ['E_SESSION_AUDIO_MEASURE'])
  assert.equal(r.report.sessionHeard, null)
})

const temp = () => mkdtempSync(join(tmpdir(), 'mpstudio-sl-'))
const first = (text) => text.split('\n').find(line => line.includes('session sound'))

test('a session in which nothing was heard passes, and the first line about its sound says that nothing was measured', { skip }, async () => {
  const silent = cleanProject() // it has a sound file, and never plays it
  const { status, stdout, stderr } = run(['check', silent, '--session-audio', '--json'])
  assert.equal(status, 0, stderr + stdout)
  const { ok, sessionSound: sound, notes } = JSON.parse(stdout)
  assert.deepEqual([ok, sound.heard, sound.scripted, notes], [true, false, false, []])
  assert.match(sound.say, /^whole-session sound: NOTHING WAS HEARD in [\d.]+ s of the fixed session, so nothing of the sound this game plays was measured\. .*--shots <file\.json>/)
  assert.ok(sound.say.endsWith('.'), 'it is not cut short')
  assert.ok(parseShotsText(sound.example, { onePage: true }).length > 3)

  const { client, close } = await connectMcp({ args: ['--root', tmpdir()], env: { MPSTUDIO_KEY_DIR: join(temp(), 'keys'), MPSTUDIO_STATE_DIR: join(temp(), 'state') } })
  try {
    const r = await client.callTool({ name: 'check', arguments: { projectDir: silent, sessionAudio: true } }, undefined, { timeout: 120000 })
    assert.deepEqual([Boolean(r.isError), r.structuredContent.pass, r.structuredContent.sessionSound.heard], [false, true, false], JSON.stringify(r).slice(0, 2000))
    assert.match(first(r.content[0].text), /NOTHING WAS HEARD/)
  } finally {
    await close()
  }
})

test('a sound counts as heard from a level a player could notice, at either kind of sampleRate', { skip }, async () => {
  const at = async (level, sampleRate) => (await listen(`once(() => tone(new AudioContext({ sampleRate: ${sampleRate} }), null, { level: ${level} }))`)).session.map(s => s.silent)
  assert.deepEqual(await Promise.all([at(0.001, 48000), at(0.01, 48000), at(0.001, 44100), at(0.01, 44100)]), [[true], [false], [true], [false]])
})

test('a game that plays was heard; one with no way to play a sound has its own note and not both', { skip }, async () => {
  const check = (dir) => checkTarget(dir, { sessionAudio: true, sessionShots: SHORT, outDir: temp() })
  const mute = cleanProject()
  rmSync(join(mute, 'dist', 'assets'), { recursive: true })
  writeFileSync(join(mute, 'dist', 'main.js'), 'window.__probe = () => ({ state: "play" }); MotionPad.ready()')
  writeFileSync(join(mute, 'game.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(mute, 'game.json'))), assets: undefined }))
  const [played, never] = await Promise.all([cleanProject({ extraJs: `${TONE}once(() => tone())` }), mute].map(check))
  assert.deepEqual([played.report.sessionHeard, never.report.sessionHeard], [true, null])
  assert.match(never.report.notes.join(), /no sound: nothing in the game's files can play one/)
  assert.doesNotMatch(summaryLines({ ...never.report, reportPath: 'r' }).join(), /NOTHING WAS HEARD/)
})

test('a refused sound names a sampleRate other than 48000, and its next step is to ask for that', { skip }, async () => {
  // A silent render at the other rate: whatever it made could be what the context at 48000 plays.
  const RENDERED = 'const off = new OfflineAudioContext(1, 44100, 44100); off.createGain().connect(off.destination); off.startRendering()'
  const refusal = async (sampleRate, before = '') => {
    const js = `${TONE}once(() => { ${before}; tone(new AudioContext({ sampleRate: ${sampleRate} }), null, { hz: 16000 * 1.3 }) })`
    const r = await checkTarget(cleanProject({ extraJs: js }), { sessionAudio: true, sessionShots: SHORT, outDir: temp() })
    return r.findings.find(f => f.code === 'E_SESSION_AUDIO')
  }
  const [other, usual, rendered] = await Promise.all([refusal(44100), refusal(48000), refusal(48000, RENDERED)])
  assert.match(other.message, /^session sound 1 \(sampleRate 44100\): /)
  assert.match(other.next, /^Give every audio context of the game sampleRate 48000, an OfflineAudioContext too/)
  assert.match(rendered.next, /^Give every audio context/)
  assert.match(usual.message, /^session sound 1: /)
  assert.doesNotMatch(usual.next, /48000/)
})
