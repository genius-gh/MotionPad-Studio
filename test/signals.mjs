// Synthetic test signals and a 16-bit PCM WAV writer.
import { AUDIO_PARAMS } from '../src/core/audio-measure.js'

// Test bands are written as factors of the ceiling and of Nyquist, so no frequency is spelled out.
const CEILING = AUDIO_PARAMS.ceilingHz
const NYQUIST = AUDIO_PARAMS.sampleRate / 2
export const MUSIC_BAND = { loHz: CEILING / 100, hiHz: CEILING * 0.11 }
export const MUSIC_BAND_NARROW = { loHz: CEILING / 80, hiHz: CEILING * 0.094 }
export const ABOVE_CEILING_BAND = { loHz: CEILING * 1.25, hiHz: NYQUIST * 0.96 }
export const ABOVE_CEILING_NARROW = { loHz: CEILING * 1.25, hiHz: CEILING * 1.3 }
export const ABOVE_CEILING_RANGE = { fromHz: CEILING * 1.2, toHz: NYQUIST }

/** A deterministic pseudo-random generator, so a failing signal is the same every run. */
export function rng(seed = 1) {
  let s = seed >>> 0
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32 }
}

/** Noise-like sum of many sines with random frequencies in [loHz, hiHz], scaled to rms. */
export function bandNoise({ seconds, sampleRate = 48000, loHz, hiHz, rms, seed = 1, count = 200 }) {
  const rand = rng(seed)
  const n = Math.round(seconds * sampleRate)
  const out = new Float64Array(n)
  for (let c = 0; c < count; c++) {
    const f = loHz + (hiHz - loHz) * rand()
    const p = 2 * Math.PI * rand()
    const w = (2 * Math.PI * f) / sampleRate
    for (let i = 0; i < n; i++) out[i] += Math.sin(w * i + p)
  }
  let sum = 0
  for (let i = 0; i < n; i++) sum += out[i] * out[i]
  const scale = rms / Math.sqrt(sum / n)
  for (let i = 0; i < n; i++) out[i] *= scale
  return out
}

export function mix(...signals) {
  const out = new Float64Array(Math.max(...signals.map(s => s.length)))
  for (const s of signals) for (let i = 0; i < s.length; i++) out[i] += s[i]
  return out
}

export function wav16(samples, sampleRate = 48000) {
  const data = Buffer.alloc(samples.length * 2)
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2)
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8)
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22)
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34)
  h.write('data', 36); h.writeUInt32LE(data.length, 40)
  return Buffer.concat([h, data])
}
