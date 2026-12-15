import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AUDIO_PARAMS, measureAudio } from '../src/core/audio-measure.js'
import { ABOVE_CEILING_BAND, ABOVE_CEILING_NARROW, ABOVE_CEILING_RANGE, MUSIC_BAND, bandNoise, mix } from './signals.mjs'

const low = bandNoise({ seconds: 2, ...MUSIC_BAND, rms: 0.2, seed: 3 })
const db = (x) => 10 ** (x / 20)

test('band-limited music under the ceiling passes', () => {
  const r = measureAudio([low], AUDIO_PARAMS)
  assert.equal(r.ok, true)
  assert.ok(r.ratioDb < -100, `ratio ${r.ratioDb}`)
})

test('noise above the ceiling 40 dB under the music fails; 90 dB under passes', () => {
  const loud = measureAudio([mix(low, bandNoise({ seconds: 2, ...ABOVE_CEILING_BAND, rms: 0.2 * db(-40), seed: 5 }))], AUDIO_PARAMS)
  assert.equal(loud.ok, false)
  assert.ok(loud.worstHz > ABOVE_CEILING_RANGE.fromHz && loud.worstHz < ABOVE_CEILING_RANGE.toHz, `worst at ${loud.worstHz}`)
  const quiet = measureAudio([mix(low, bandNoise({ seconds: 2, ...ABOVE_CEILING_BAND, rms: 0.2 * db(-90), seed: 5 }))], AUDIO_PARAMS)
  assert.equal(quiet.ok, true, `ratio ${quiet.ratioDb}`)
})

test('high-frequency content on the second channel only still fails (channels add in power)', () => {
  const high = bandNoise({ seconds: 2, ...ABOVE_CEILING_BAND, rms: 0.05, seed: 9 })
  assert.equal(measureAudio([low, high], AUDIO_PARAMS).ok, false)
})

test('silence passes; silence in the baseline band with high content fails on the absolute threshold', () => {
  assert.equal(measureAudio([new Float64Array(48000)], AUDIO_PARAMS).ok, true)
  const onlyHigh = bandNoise({ seconds: 1, ...ABOVE_CEILING_NARROW, rms: 0.01, seed: 2 })
  const r = measureAudio([onlyHigh], AUDIO_PARAMS)
  assert.equal(r.ok, false)
})

test('a clip shorter than one FFT frame is zero-padded and measured', () => {
  const r = measureAudio([low.subarray(0, 1000)], AUDIO_PARAMS)
  assert.equal(r.frames, 1)
  assert.equal(r.ok, true)
})

test('the tail after the last whole hop is measured', () => {
  const n = 12000
  const clip = mix(low.subarray(0, n), Float64Array.from({ length: n }, (_, i) => 0))
  const tail = bandNoise({ seconds: 3000 / 48000, ...ABOVE_CEILING_BAND, rms: 0.02, seed: 7 })
  for (let i = 0; i < tail.length; i++) clip[n - tail.length + i] += tail[i]
  const r = measureAudio([clip], AUDIO_PARAMS)
  assert.equal(r.frames, 2)
  assert.equal(r.ok, false)
})
