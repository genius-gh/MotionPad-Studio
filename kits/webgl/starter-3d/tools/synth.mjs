// Writes the starter's two sounds into public/assets/: short sine blips with a fast attack and a
// smooth decay, mono 16-bit at a 48 kHz sample rate. Pure sines in the musical range hold no
// content near the game-sound ceiling; `mpstudio check` measures the files anyway.
// Usage: node tools/synth.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const RATE = 48000
const OUT = join(fileURLToPath(new URL('..', import.meta.url)), 'public', 'assets')

const noteFrequency = (midi) => 440 * 2 ** ((midi - 69) / 12)

function blip(midis, seconds, gain) {
  const n = Math.round(seconds * RATE)
  const out = new Float64Array(n)
  for (const midi of midis) {
    const f = noteFrequency(midi)
    for (let i = 0; i < n; i++) {
      const t = i / RATE
      const attack = Math.min(1, t / 0.004)
      const decay = Math.exp(-t / (seconds * 0.3))
      out[i] += Math.sin(2 * Math.PI * f * t) * attack * decay * gain / midis.length
    }
  }
  // End at silence so the file never clicks.
  const fade = Math.round(0.02 * RATE)
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade
  return out
}

function wav16(samples) {
  const data = Buffer.alloc(samples.length * 2)
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2))
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

mkdirSync(OUT, { recursive: true })
writeFileSync(join(OUT, 'hit.wav'), wav16(blip([76, 83], 0.22, 0.5)))
writeFileSync(join(OUT, 'miss.wav'), wav16(blip([55], 0.3, 0.45)))
console.log('wrote public/assets/hit.wav and public/assets/miss.wav')
