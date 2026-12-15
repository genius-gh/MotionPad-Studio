import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shareSampleBuffers } from '../src/core/build-godot.js'

test('a sample buffer is shared, not copied, each time it starts', () => {
  const js = 'class Sample{getAudioBuffer(){return this._duplicateAudioBuffer()}_duplicateAudioBuffer(){}}'
  assert.equal(shareSampleBuffers(js), 'class Sample{getAudioBuffer(){return this._audioBuffer}_duplicateAudioBuffer(){}}')
})

test('a runtime without that code, or with it twice, is left alone', () => {
  assert.equal(shareSampleBuffers('class Sample{getAudioBuffer(){return this.b}}'), null)
  const twice = 'getAudioBuffer(){return this._duplicateAudioBuffer()}'.repeat(2)
  assert.equal(shareSampleBuffers(twice), null)
})
