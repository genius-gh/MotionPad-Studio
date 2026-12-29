import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'
import { createJudge, standingOf } from '../src/core/attract.js'
import { stopEsbuild } from '../src/core/build.js'
import { readSteps } from '../src/core/play-steps.js'
import { createReader } from '../src/core/players.js'
import { chrome } from './helpers.mjs'
import { buildAndCheck, copyExample, godotSkipReason, nodeTest, npmInstall, STUDIO_ROOT } from './kit-helpers.mjs'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { MUSIC_BAND, bandNoise, wav16 } from './signals.mjs'

const skipChrome = chrome ? false : 'no system Chrome'
test.after(() => stopEsbuild())

test('neon-grid: rule tests, build, check', { skip: skipChrome }, async (t) => {
  const dir = copyExample('neon-grid')
  if (!existsSync(join(dir, 'node_modules')) && !npmInstall(dir, ['ci'])) return t.skip('npm could not install three.js (offline?)')
  const rules = nodeTest(['test/logic.test.mjs', 'test/strings.test.mjs'], { cwd: dir })
  assert.equal(rules.status, 0, rules.stdout + rules.stderr)
  const { built, checked } = await buildAndCheck(dir, { sessionAudio: true })
  assert.ok(built.files.includes('main.js') && built.files.includes('assets/track.m4a') && built.files.includes('cover.webp'))
  assert.deepEqual(checked.errors, [])
})

for (const name of ['lantern-trail', 'water-slide']) {
  test(`${name}: its own tests`, (t) => {
    const dir = copyExample(name)
    if (existsSync(join(dir, 'package-lock.json')) && !existsSync(join(dir, 'node_modules')) && !npmInstall(dir, ['ci'])) return t.skip('npm could not install its packages (offline?)')
    const own = nodeTest(readdirSync(join(dir, 'test')).filter(f => f.endsWith('.test.mjs')).map(f => join('test', f)), { cwd: dir })
    assert.equal(own.status, 0, own.stdout + own.stderr)
  })
}

/**
 * A game's rules showing themselves for `minutes`, stepped by the page's own player as in
 * src/core/attract-page.js, but with no page: probe() is what __probe() reports, feed(event) one
 * step or its end, frame(ms) 1/60 s of the game. Returns what the judge saw.
 */
function showRules({ seats, probe, feed, frame }, minutes) {
  const reader = createReader('sharp', { seed: 1, seats })
  const judge = createJudge()
  let feet = []
  for (let i = 0; i < minutes * 3600; i++) {
    const ms = (i * 1000) / 60
    // The page is read every 40 ms; every third frame is 50.
    if (i % 3 === 0) {
      const value = probe()
      const list = readSteps(value.next, seats)
      assert.deepEqual(list?.problems ?? [], [])
      judge.look(ms, { reading: { standing: standingOf(value), listed: list !== null }, ready: true, menu: false })
      if (list) for (const { at, player, cell, holdMs } of reader.see(list.steps, ms)) feet.push({ at, type: 'down', player, cell }, { at: at + holdMs, type: 'up', player, cell })
    }
    feet.sort((a, b) => a.at - b.at)
    while (feet.length && feet[0].at <= ms) {
      const { at, type, player, cell } = feet.shift()
      const key = Object.keys(seats[player]).find(name => seats[player][name] === cell)
      if (type === 'down') judge.stepped()
      feed({ type, player, cell, key, t: at, strength: 1 })
    }
    frame(ms)
  }
  return judge.seen
}
const CROSS2 = [{ front: 1, left: 7, right: 3, back: 9 }, { front: 2, left: 4, right: 6, back: 8 }]

test('lantern-trail shows itself for ten minutes, run after run, and never stands still', async () => {
  const { createGame } = await import('../examples/lantern-trail/src/core/game.js')
  const { nextSteps } = await import('../examples/lantern-trail/src/steps.js')
  const g = createGame({ players: 1, seed: 20261210, startStage: 2, attract: true })
  g.startRun()
  let runs = 0
  const { playing, stuck } = showRules({
    seats: CROSS2.slice(0, 1),
    probe: () => { const s = g.snapshot(); return { state: `${s.mode}/${s.stage}/${s.phase}`, score: s.score, next: nextSteps(g) } },
    feed: (e) => g.feed(e),
    frame: () => { g.tick(); runs += g.drain().filter(e => e.type === 'runStart').length },
  }, 10)
  assert.deepEqual([playing < 3000, stuck, runs > 8], [true, null, true], `${playing} ${stuck} ${runs}`)
})

test('water-slide shows itself for ten minutes, run after run, and never stands still', async () => {
  const { createFlow } = await import('../examples/water-slide/src/flow.js')
  const { createRules } = await import('../examples/water-slide/src/rules.js')
  const { nextSteps } = await import('../examples/water-slide/src/steps.js')
  const players = CROSS2.map((tiles, player) => ({ player, group: player, cells: Object.values(tiles) }))
  const rules = createRules({ seats: players })
  const flow = createFlow({ rules, layout: 'cross2', players, attract: true })
  const st = rules.state()
  flow.tick(0)
  flow.show()
  let runs = 0
  const { playing, stuck } = showRules({
    seats: CROSS2,
    probe: () => ({ state: st.mode, score: Math.round(st.s) + st.stars * 100, next: nextSteps(st, flow) }),
    feed: (e) => flow.feed(e),
    frame: (ms) => { flow.tick(ms); runs += rules.drain().filter(e => e.type === 'course').length },
  }, 10)
  assert.deepEqual([playing < 3000, stuck, runs > 8], [true, null, true], `${playing} ${stuck} ${runs}`)
})

test('lava-hop: its sounds pass the core\'s game-sound rule', () => {
  const r = spawnSync(process.execPath, [join(STUDIO_ROOT, 'examples', 'lava-hop', 'tools', 'measure_audio.mjs')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

test('pedal-pals: its sounds pass the core\'s game-sound rule', () => {
  const r = spawnSync(process.execPath, [join(STUDIO_ROOT, 'examples', 'pedal-pals', 'tools', 'measure_audio.mjs')], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
})

for (const game of ['lava-hop', 'pedal-pals']) {
  test(`${game}: the per-file sound script refuses a rate other than 48 kHz and a lossy import`, () => {
    const root = mkdtempSync(join(tmpdir(), 'mpstudio-measure-'))
    mkdirSync(join(root, 'src', 'core'), { recursive: true })
    cpSync(join(STUDIO_ROOT, 'src', 'core', 'audio-measure.js'), join(root, 'src', 'core', 'audio-measure.js'))
    const tools = join(root, 'examples', game, 'tools')
    mkdirSync(tools, { recursive: true })
    cpSync(join(STUDIO_ROOT, 'examples', game, 'tools', 'measure_audio.mjs'), join(tools, 'measure_audio.mjs'))
    const audio = join(root, 'examples', game, 'project', 'audio')
    mkdirSync(audio, { recursive: true })
    const music = bandNoise({ seconds: 1, ...MUSIC_BAND, rms: 0.1 })
    const run = () => spawnSync(process.execPath, [join(tools, 'measure_audio.mjs')], { encoding: 'utf8' })
    writeFileSync(join(audio, 'a.wav'), wav16(music))
    writeFileSync(join(audio, 'a.wav.import'), 'compress/mode=0\n')
    assert.equal(run().status, 0)
    writeFileSync(join(audio, 'a.wav'), wav16(music, 24000))
    const slow = run()
    assert.equal(slow.status, 1)
    assert.match(slow.stdout, /sample rate/)
    writeFileSync(join(audio, 'a.wav'), wav16(music))
    writeFileSync(join(audio, 'a.wav.import'), 'compress/mode=2\n')
    const lossy = run()
    assert.equal(lossy.status, 1)
    assert.match(lossy.stdout, /compress\/mode=2/)
  })
}

const noGodot = await godotSkipReason()
test('lava-hop: build (fonts, rule tests, web export) and check', { skip: skipChrome || noGodot || false, timeout: 900000 }, async () => {
  const dir = copyExample('lava-hop')
  // The session measurement is the real sound test: the sounds are inside the .pck.
  const { built, checked } = await buildAndCheck(dir, { sessionAudio: true })
  assert.ok(built.files.includes('index.wasm') && built.files.includes('cover.webp'))
  assert.deepEqual(checked.errors, [])
  // The only place the real engine runtime meets the two changes the build makes to it.
  assert.deepEqual(built.warnings.filter(w => w.includes('Godot web runtime')), [])
  const runtime = readFileSync(join(dir, 'dist', 'index.js'), 'utf8')
  assert.ok(runtime.includes('getAudioBuffer(){return this._audioBuffer}'))
  assert.ok(runtime.includes('GL.vaos.freeIds') && !runtime.includes('GL.counter'))
})
