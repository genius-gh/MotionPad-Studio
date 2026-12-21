import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { test } from 'node:test'
import { stopEsbuild } from '../src/core/build.js'
import { chrome } from './helpers.mjs'
import { buildAndCheck, copyExample, godotSkipReason, npmInstall, STUDIO_ROOT } from './kit-helpers.mjs'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { MUSIC_BAND, bandNoise, wav16 } from './signals.mjs'

const skipChrome = chrome ? false : 'no system Chrome'
test.after(() => stopEsbuild())

test('neon-grid: rule tests, build, check', { skip: skipChrome }, async (t) => {
  const dir = copyExample('neon-grid')
  if (!existsSync(join(dir, 'node_modules')) && !npmInstall(dir, ['ci'])) return t.skip('npm could not install three.js (offline?)')
  const rules = spawnSync(process.execPath, ['--test', 'test/logic.test.mjs', 'test/strings.test.mjs'], { cwd: dir, encoding: 'utf8' })
  assert.equal(rules.status, 0, rules.stdout + rules.stderr)
  const { built, checked } = await buildAndCheck(dir, { sessionAudio: true })
  assert.ok(built.files.includes('main.js') && built.files.includes('assets/track.m4a') && built.files.includes('cover.webp'))
  assert.deepEqual(checked.errors, [])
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
