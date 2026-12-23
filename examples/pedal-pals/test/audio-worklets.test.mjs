// The two sound worklets this game puts in place of the engine's (public/index.audio*.worklet.js say
// why): the same work with far fewer messages. WORKLETS=<folder> tests the files of another folder,
// such as an export's own. Run: node --test examples/pedal-pals/test/audio-worklets.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import vm from 'node:vm'

const FOLDER = process.env.WORKLETS ? pathToFileURL(`${resolve(process.env.WORKLETS)}/`) : new URL('../public/', import.meta.url)
const RATE = 48000
const BLOCK = 128

/** The processor in a file, with the parts of an AudioWorkletGlobalScope it uses. */
function start(file) {
  const messages = []
  const scope = {
    currentTime: 0,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => messages.push(m) } } },
    registerProcessor: (name, type) => { scope.name = name; scope.type = type },
  }
  vm.runInNewContext(readFileSync(new URL(file, FOLDER), 'utf8'), scope)
  return { scope, messages, node: new scope.type() }
}

function position() {
  const { scope, messages, node } = start('index.audio.position.worklet.js')
  let blocks = 0
  return {
    scope,
    messages,
    /** Plays `seconds` of a sound, or of nothing connected. */
    run(seconds, { silent = false, reset = 0 } = {}) {
      for (let i = 0; i < Math.round((seconds * RATE) / BLOCK); i++) {
        scope.currentTime = (blocks++ * BLOCK) / RATE
        assert.equal(node.process([silent ? [] : [new Float32Array(BLOCK), new Float32Array(BLOCK)]], [], { reset: [reset] }), true)
      }
    },
  }
}

test('a playing sound reports its position about ten times a second, not once per audio block', () => {
  const w = position()
  w.run(10)
  assert.ok(w.messages.length >= 90 && w.messages.length <= 101, `${w.messages.length} messages in 10 s`)
  assert.ok(w.messages.every((m) => m.type === 'position'))
  const late = 10 - w.messages.at(-1).data / RATE
  assert.ok(late >= 0 && late <= 0.11, `the last report is ${late} s behind`)
})

test('it answers to the name and the parameter the engine uses, and starts again on a reset', () => {
  const w = position()
  assert.equal(w.scope.name, 'godot-position-reporting-processor')
  assert.deepEqual([...w.scope.type.parameterDescriptors].map((p) => p.name), ['reset'])
  w.run(1)
  w.run(0.01, { reset: 1 })
  w.run(0.5)
  assert.ok(w.messages.at(-1).data / RATE < 0.52)
})

test('nothing connected reports nothing', () => {
  const w = position()
  w.run(1, { silent: true })
  assert.equal(w.messages.length, 0)
})

/** Plays `blocks` of a mixer that hands over 1, 2, 3, ... the way the engine's page side does; returns the samples heard. */
function mixer(blocks, size = 4096) {
  const { scope, messages, node } = start('index.audio.worklet.js')
  let next = 1
  const mix = (n) => Float32Array.from({ length: n }, () => next++)
  const heard = []
  const block = () => {
    const out = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    assert.equal(node.process([[]], [out], {}), true)
    for (let i = 0; i < BLOCK; i++) heard.push(out[0][i], out[1][i])
  }
  block()
  assert.ok(heard.every((v) => v === 0), 'silent before the engine starts it')
  heard.length = 0
  node.port.onmessage({ data: { cmd: 'start_nothreads', data: [mix(size), 0] } })
  let answered = 0
  for (let i = 0; i < blocks; i++) {
    block()
    // The page answers a block late, as a busy main thread would.
    if (i % 2 === 1) for (; answered < messages.length; answered++) node.port.onmessage({ data: { cmd: 'chunk', data: mix(messages[answered].data) } })
  }
  return { scope, messages, heard, node }
}

test('the mixer plays every sample once and in order, round the end of its buffer too', () => {
  const { scope, messages, heard } = mixer(1000)
  assert.equal(scope.name, 'godot-processor')
  assert.equal(heard.length, 1000 * BLOCK * 2)
  assert.ok(heard.every((v, i) => v === i + 1))
  assert.ok(messages.every((m) => m.cmd === 'read'))
})

test('the mixer asks for more every fourth block, not every block', () => {
  const { messages } = mixer(1000)
  assert.equal(messages.length, 250)
})

test('the mixer waits in silence when it has too little, and stops when told', () => {
  const { node } = mixer(2)
  for (let i = 0; i < 40; i++) node.process([[]], [[new Float32Array(BLOCK), new Float32Array(BLOCK)]], {})
  const out = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
  assert.equal(node.process([[]], [out], {}), true)
  assert.ok(out.every((c) => c.every((v) => v === 0)))
  node.port.onmessage({ data: { cmd: 'stop', data: null } })
  assert.equal(node.process([[]], [out], {}), false)
})
