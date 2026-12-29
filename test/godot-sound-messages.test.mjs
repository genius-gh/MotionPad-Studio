// build.fewerSoundMessages: what the build changes in the engine's two sound worklets. The engine's own
// files are met in kits.test.mjs; here are the lines it changes, in worklets that do nothing else.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import vm from 'node:vm'
import { buildGodotProject, fewerSoundMessages } from '../src/core/build-godot.js'
import { STUDIO_ROOT } from './kit-helpers.mjs'

const POSITION = 'index.audio.position.worklet.js'
const MIXER = 'index.audio.worklet.js'
const LINES = {
  [POSITION]: 'process() {\n\t\tthis.position = (this.position ?? 0) + 128;\n\t\tthis.port.postMessage({ type: \'position\', data: this.position });\n\t\treturn true;\n\t}',
  [MIXER]: 'process() {\n\t\tconst chunk = 256;\n\t\tthis.port.postMessage({ \'cmd\': \'read\', \'data\': chunk });\n\t\treturn true;\n\t}',
}
const worklet = (name) => `class P extends AudioWorkletProcessor {\n\t${LINES[name]}\n}\nregisterProcessor('p', P);\n`

/** The messages of `blocks` audio blocks; samples: how many the mixer's buffer holds. */
function messages(js, blocks, samples = 4096) {
  const sent = []
  const scope = { currentTime: 0, AudioWorkletProcessor: class { port = { postMessage: (m) => sent.push(m) }; output = { buffer: new Float32Array(samples) } }, registerProcessor: (_, type) => { scope.type = type } }
  vm.runInNewContext(js, scope)
  const node = new scope.type()
  for (let i = 0; i < blocks; i++) { scope.currentTime = (i * 128) / 48000; assert.equal(node.process(), true) }
  return sent
}

test('a sound reports its position ten times a second instead of once a block', () => {
  assert.equal(messages(worklet(POSITION), 3750).length, 3750)
  const sent = messages(fewerSoundMessages(POSITION, worklet(POSITION)), 3750)
  assert.ok(sent.length >= 90 && sent.length <= 101, `${sent.length} in 10 s`)
  assert.ok(sent.every((m, i) => i === 0 || (m.data - sent[i - 1].data) / 48000 < 0.11))
})

test('the mixer says every fourth block how much it has played, all of it, and sooner when its buffer is short', () => {
  for (const [samples, every] of [[4096, 4], [16384, 4], [2048, 2], [512, 1]]) {
    const sent = messages(fewerSoundMessages(MIXER, worklet(MIXER)), 1000, samples)
    assert.equal(sent.length, 1000 / every, `${samples}`)
    assert.ok(sent.every(m => m.cmd === 'read' && m.data === every * 256))
  }
})

test('a worklet without that code, or with it twice, is left alone', () => {
  for (const name of [POSITION, MIXER]) {
    assert.equal(fewerSoundMessages(name, 'class P {}'), null)
    assert.equal(fewerSoundMessages(name, worklet(name) + worklet(name)), null)
  }
})

test('anything but true or false is refused before a build', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mpstudio-sound-messages-'))
  await assert.rejects(buildGodotProject({ projectDir: dir, distDir: join(dir, 'dist'), dist: 'dist', build: { type: 'godot', fewerSoundMessages: 'yes' } }), /^Error: game\.json: build\.fewerSoundMessages must be true or false$/)
})

test('pedal-pals: its own two worklets pass its tests of them', () => {
  // With it a test run inside a test runs nothing and exits 0.
  const { NODE_TEST_CONTEXT, ...env } = process.env
  const r = spawnSync(process.execPath, ['--test', join(STUDIO_ROOT, 'examples', 'pedal-pals', 'test', 'audio-worklets.test.mjs')], { encoding: 'utf8', env })
  assert.equal(r.status, 0, r.stdout + r.stderr)
})
