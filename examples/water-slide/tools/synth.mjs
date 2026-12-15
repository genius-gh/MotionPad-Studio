// Offline, deterministic synthesis of every sound in the game: the sound effects (WAV, peak
// -3 dBFS) and the 20-bar music loop (AAC in an .m4a, -16 LUFS). The final stage of every file is a
// steep low-pass, so nothing reaches the range the mat's listening needs kept clear, and the
// result is measured with the same rule `mpstudio check` applies.
// Usage: node tools/synth.mjs [--sfx]   (the AAC encode needs afconvert on macOS or ffmpeg)
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AUDIO_PARAMS, measureAudio } from '../../../src/core/audio-measure.js'
import { BAR_SEC, BEATS_PER_BAR, LOOP_BARS, MUSIC_FILE_SEC } from '../src/music-timing.js'

const SR = 48000
const TAU = Math.PI * 2
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ASSETS = join(ROOT, 'public', 'assets')
mkdirSync(ASSETS, { recursive: true })

const mtof = (m) => 440 * 2 ** ((m - 69) / 12)
const dbToGain = (db) => 10 ** (db / 20)
const beat = BAR_SEC / BEATS_PER_BAR

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

class Bus {
  constructor(seconds) {
    this.length = Math.ceil(seconds * SR)
    this.l = new Float64Array(this.length)
    this.r = new Float64Array(this.length)
  }
  add(i, v, pan = 0) {
    if (i < 0 || i >= this.length) return
    const a = (pan + 1) * Math.PI / 4
    this.l[i] += v * Math.cos(a)
    this.r[i] += v * Math.sin(a)
  }
}

/** Topology-preserving state-variable filter. */
class Svf {
  constructor() { this.ic1 = 0; this.ic2 = 0 }
  run(x, fc, q = 0.707) {
    const g = Math.tan(Math.PI * Math.min(fc, SR * 0.45) / SR)
    const k = 1 / q
    const a1 = 1 / (1 + g * (g + k))
    const a2 = g * a1
    const a3 = g * a2
    const v3 = x - this.ic2
    const v1 = a1 * this.ic1 + a2 * v3
    const v2 = this.ic2 + a2 * this.ic1 + a3 * v3
    this.ic1 = 2 * v1 - this.ic1
    this.ic2 = 2 * v2 - this.ic2
    this.band = v1
    this.low = v2
    this.high = x - k * v1 - v2
    return v2
  }
}

const noiseRng = mulberry32(0x5eed)
const noise = () => noiseRng() * 2 - 1
const tri = (p) => 4 * Math.abs(p - Math.floor(p + 0.5)) - 1
const expDecay = (t, tau) => Math.exp(-t / tau)
const attack = (t, a) => (t < a ? t / a : 1)

// ---- effects: each renders a mono clip as a function of time --------------------------------

function clip(seconds, fn) {
  const n = Math.ceil(seconds * SR)
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) out[i] = fn(i / SR, i)
  return [out]
}

const PUSH_NOTES = [72, 76, 79, 83]
function push(seat) {
  const f0 = mtof(PUSH_NOTES[seat])
  const lp = new Svf()
  let ph = 0
  return clip(0.3, (t) => {
    const f = f0 * (1 + 0.55 * expDecay(t, 0.03))
    ph += TAU * f / SR
    let tone
    if (seat === 0) tone = Math.sin(ph)
    else if (seat === 1) tone = Math.sin(ph) + 0.33 * Math.sin(3 * ph) + 0.2 * Math.sin(5 * ph)
    else if (seat === 2) tone = tri(ph / TAU)
    else tone = Math.sin(ph + 2.2 * expDecay(t, 0.08) * Math.sin(2.01 * ph))
    const splash = lp.run(noise(), 2600) * expDecay(t, 0.045) * 0.55
    return (tone * expDecay(t, seat === 3 ? 0.12 : 0.085) + splash) * attack(t, 0.004)
  })
}

const EFFECTS = {
  push0: () => push(0),
  push1: () => push(1),
  push2: () => push(2),
  push3: () => push(3),
  sync: () => {
    const notes = [76, 80, 83, 88]
    const lp = new Svf()
    return clip(0.7, (t) => {
      let v = 0
      notes.forEach((m, k) => {
        const tt = t - k * 0.045
        if (tt > 0) v += Math.sin(TAU * mtof(m) * tt) * expDecay(tt, 0.16) * attack(tt, 0.003) * 0.5
      })
      return v + lp.run(noise(), 4200) * expDecay(t, 0.08) * 0.18
    })
  },
  bump: () => {
    const lp = new Svf()
    let ph = 0
    return clip(0.45, (t) => {
      ph += TAU * (55 + 90 * expDecay(t, 0.05)) / SR
      return (Math.sin(ph) * expDecay(t, 0.13) + lp.run(noise(), 1700) * expDecay(t, 0.07) * 0.9) * attack(t, 0.002)
    })
  },
  scrape: () => {
    const bp = new Svf()
    return clip(0.4, (t) => {
      bp.run(noise(), 900 + 600 * Math.sin(t * 22), 1.4)
      return bp.band * 0.9 * Math.sin(Math.PI * Math.min(1, t / 0.4)) ** 0.6
    })
  },
  star: () => clip(0.55, (t) => {
    let v = Math.sin(TAU * mtof(88) * t) * expDecay(t, 0.12)
    const tt = t - 0.07
    if (tt > 0) v += Math.sin(TAU * mtof(95) * tt) * expDecay(tt, 0.2) * 0.9
    return v * attack(t, 0.003) * 0.7
  }),
  boost: () => {
    const bp = new Svf()
    let ph = 0
    return clip(0.9, (t) => {
      const u = t / 0.9
      bp.run(noise(), 300 + 3600 * u * u, 1.1)
      ph += TAU * (220 + 700 * u) / SR
      return (bp.band * 1.1 + Math.sin(ph) * 0.35) * Math.sin(Math.PI * Math.min(1, u)) ** 0.8
    })
  },
  count: () => clip(0.22, (t) => Math.sin(TAU * mtof(72) * t) * expDecay(t, 0.09) * attack(t, 0.004)),
  go: () => clip(0.7, (t) => {
    let v = (Math.sin(TAU * mtof(79) * t) + 0.4 * Math.sin(TAU * mtof(91) * t)) * expDecay(t, 0.18)
    const tt = t - 0.1
    if (tt > 0) v += (Math.sin(TAU * mtof(84) * tt) + 0.4 * Math.sin(TAU * mtof(96) * tt)) * expDecay(tt, 0.3)
    return v * attack(t, 0.004) * 0.6
  }),
  finish: () => {
    const lp = new Svf()
    const seq = [72, 76, 79, 84, 88, 91]
    return clip(1.9, (t) => {
      let v = 0
      seq.forEach((m, k) => {
        const tt = t - k * 0.11
        if (tt > 0) v += (Math.sin(TAU * mtof(m) * tt) + 0.3 * Math.sin(TAU * mtof(m + 12) * tt)) * expDecay(tt, 0.5) * attack(tt, 0.004) * 0.3
      })
      return v + lp.run(noise(), 3500) * expDecay(t, 0.5) * 0.12
    })
  },
  select: () => clip(0.22, (t) => {
    let v = Math.sin(TAU * mtof(79) * t) * expDecay(t, 0.05)
    const tt = t - 0.06
    if (tt > 0) v += Math.sin(TAU * mtof(86) * tt) * expDecay(tt, 0.07)
    return v * attack(t, 0.003) * 0.7
  }),
  splash: () => {
    const lp = new Svf()
    return clip(0.6, (t) => lp.run(noise(), 3000 - 1800 * t) * expDecay(t, 0.2) * attack(t, 0.004))
  },
  results: () => {
    const seq = [72, 76, 79, 84, 88]
    return clip(2.1, (t) => {
      let v = 0
      seq.forEach((m, k) => {
        const tt = t - k * 0.12
        if (tt > 0) v += Math.sin(TAU * mtof(m) * tt) * expDecay(tt, 0.35) * attack(tt, 0.005) * 0.3
      })
      const tc = t - 0.6
      if (tc > 0) for (const m of [60, 64, 67, 72]) v += tri(mtof(m) * tc) * expDecay(tc, 0.7) * attack(tc, 0.01) * 0.2
      return v
    })
  },
}

// ---- the music loop -------------------------------------------------------------------------

const CHORDS = [
  { root: 36, tones: [60, 64, 67] }, // C
  { root: 33, tones: [57, 60, 64] }, // Am
  { root: 29, tones: [57, 60, 65] }, // F
  { root: 31, tones: [55, 59, 62] }, // G
]
const HOOK = [
  [[0, 76, 1], [1, 79, 0.5], [1.5, 81, 0.5], [2, 79, 1], [3, 76, 1]],
  [[0, 72, 1], [1, 76, 0.5], [1.5, 79, 0.5], [2, 81, 1.5], [3.5, 79, 0.5]],
  [[0, 77, 1], [1, 81, 0.5], [1.5, 84, 0.5], [2, 81, 1], [3, 79, 0.5], [3.5, 77, 0.5]],
  [[0, 79, 1.5], [1.5, 76, 0.5], [2, 74, 1], [3, 79, 1]],
]

function marimba(bus, at, dur, midi, gain, pan = 0) {
  const f = mtof(midi)
  const s0 = Math.round(at * SR)
  const n = Math.floor(Math.min(1.2, dur + 0.9) * SR)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const v = (Math.sin(TAU * f * t) * expDecay(t, 0.28) + 0.35 * Math.sin(TAU * f * 4 * t) * expDecay(t, 0.05) + 0.12 * Math.sin(TAU * f * 10 * t) * expDecay(t, 0.02)) * attack(t, 0.003)
    bus.add(s0 + i, v * gain, pan)
  }
}

function bass(bus, at, dur, midi, gain) {
  const f = mtof(midi)
  const s0 = Math.round(at * SR)
  const n = Math.floor((dur + 0.15) * SR)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = attack(t, 0.006) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / 0.15)) * expDecay(t, 0.6)
    bus.add(s0 + i, (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * f * 2 * t)) * env * gain, 0)
  }
}

function kick(bus, at, gain) {
  const s0 = Math.round(at * SR)
  const n = Math.floor(0.35 * SR)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    ph += TAU * (44 + 100 * expDecay(t, 0.03)) / SR
    bus.add(s0 + i, Math.tanh(Math.sin(ph) * expDecay(t, 0.14) * 1.4) * attack(t, 0.002) * gain, 0)
  }
}

function shaker(bus, at, gain, pan) {
  const s0 = Math.round(at * SR)
  const n = Math.floor(0.08 * SR)
  const hp = new Svf()
  for (let i = 0; i < n; i++) {
    const t = i / SR
    hp.run(noise(), 5200, 0.8)
    bus.add(s0 + i, hp.high * expDecay(t, 0.025) * attack(t, 0.002) * gain, pan)
  }
}

function clap(bus, at, gain) {
  const s0 = Math.round(at * SR)
  const n = Math.floor(0.22 * SR)
  const bp = new Svf()
  for (let i = 0; i < n; i++) {
    const t = i / SR
    bp.run(noise(), 1500, 1.1)
    bus.add(s0 + i, bp.band * expDecay(t, 0.06) * attack(t, 0.002) * gain, 0.05)
  }
}

function stab(bus, at, tones, gain, pan) {
  const s0 = Math.round(at * SR)
  const n = Math.floor(0.45 * SR)
  const lp = new Svf()
  for (let i = 0; i < n; i++) {
    const t = i / SR
    let v = 0
    for (const m of tones) v += tri(mtof(m) * t)
    bus.add(s0 + i, lp.run(v, 1700) * expDecay(t, 0.12) * attack(t, 0.004) * gain, pan)
  }
}

function pad(bus, at, dur, tones, gain) {
  const s0 = Math.round(at * SR)
  const n = Math.floor((dur + 0.6) * SR)
  const lp = new Svf()
  for (let i = 0; i < n; i++) {
    const t = i / SR
    let v = 0
    for (const m of tones) v += Math.sin(TAU * mtof(m) * t) + 0.4 * Math.sin(TAU * mtof(m) * 1.003 * t + 1)
    const env = Math.min(attack(t, 0.5), t < dur ? 1 : Math.max(0, 1 - (t - dur) / 0.6))
    bus.add(s0 + i, lp.run(v, 1400) * env * gain, 0)
  }
}

/** One bar of the song at global bar index g (0 = the pre-roll bar, which is bar 19 again). */
function renderBar(bus, g) {
  const bar = ((g - 1) % LOOP_BARS + LOOP_BARS) % LOOP_BARS
  const t0 = g * BAR_SEC
  const chord = CHORDS[bar % 4]
  const section = bar < 8 ? 'A' : bar < 16 ? 'B' : 'C'
  const rng = mulberry32(0x1000 + bar)
  pad(bus, t0, BAR_SEC, chord.tones.map(m => m - 12), section === 'C' ? 0.05 : 0.028)
  for (let b = 0; b < 4; b++) {
    const at = t0 + b * beat
    if (section !== 'C' && (b === 0 || b === 2)) kick(bus, at, section === 'B' ? 0.7 : 0.55)
    if (b === 0 || b === 2) bass(bus, at, beat * 1.6, chord.root + (b === 2 && bar % 2 ? 7 : 0), 0.34)
    shaker(bus, at, 0.1, -0.3)
    shaker(bus, at + beat / 2, 0.06, 0.3)
    if (b % 2 === 1) stab(bus, at + beat / 2, chord.tones, 0.045, 0.25)
    if (section === 'B' && (b === 1 || b === 3)) clap(bus, at, 0.16)
  }
  if (section !== 'C') {
    for (const [bt, midi, len] of HOOK[bar % 4]) marimba(bus, t0 + bt * beat, len * beat, section === 'B' ? midi + 12 * (bar % 8 > 3 ? 0 : 0) : midi, 0.16, -0.15)
    if (section === 'B') for (const [bt, midi] of HOOK[(bar + 2) % 4]) if (rng() < 0.65) marimba(bus, t0 + (bt + 0.5) * beat, beat, midi - 12, 0.08, 0.3)
  } else {
    const [bt, midi] = HOOK[bar % 4][0]
    marimba(bus, t0 + bt * beat, beat * 2, midi - 12, 0.12, -0.1)
  }
}

function renderTrack() {
  const bus = new Bus(MUSIC_FILE_SEC)
  for (let g = 0; g < LOOP_BARS + 2; g++) renderBar(bus, g)
  return [bus.l, bus.r]
}

// ---- mastering ------------------------------------------------------------------------------

/** Windowed-sinc (Blackman) linear-phase low-pass; output is shifted back by its group delay. */
function firLowpass(signal, cutoff, taps = 1023) {
  const h = new Float64Array(taps)
  const m = taps - 1
  const fc = cutoff / SR
  let sum = 0
  for (let i = 0; i < taps; i++) {
    const x = i - m / 2
    const sinc = x === 0 ? 2 * fc : Math.sin(TAU * fc * x) / (Math.PI * x)
    const w = 0.42 - 0.5 * Math.cos(TAU * i / m) + 0.08 * Math.cos(2 * TAU * i / m)
    h[i] = sinc * w
    sum += h[i]
  }
  for (let i = 0; i < taps; i++) h[i] /= sum
  const half = m / 2
  const out = new Float64Array(signal.length)
  for (let n = 0; n < signal.length; n++) {
    let acc = 0
    const center = n + half
    const k0 = Math.max(0, center - (signal.length - 1))
    const k1 = Math.min(m, center)
    for (let k = k0; k <= k1; k++) acc += h[k] * signal[center - k]
    out[n] = acc
  }
  return out
}

/** Integrated loudness (ITU-R BS.1770-4, K-weighting, absolute and relative gates). */
function lufs(channels) {
  const stages = [
    { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [1, -1.69065929318241, 0.73248077421585] },
    { b: [1, -2, 1], a: [1, -1.99004745483398, 0.99007225036621] },
  ]
  const weighted = channels.map((x) => {
    let y = x
    for (const { b, a } of stages) {
      const out = new Float64Array(y.length)
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0
      for (let i = 0; i < y.length; i++) {
        const v = b[0] * y[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2
        x2 = x1; x1 = y[i]; y2 = y1; y1 = v
        out[i] = v
      }
      y = out
    }
    return y
  })
  const block = Math.round(0.4 * SR)
  const step = Math.round(0.1 * SR)
  const powers = []
  for (let s = 0; s + block <= weighted[0].length; s += step) {
    let p = 0
    for (const ch of weighted) {
      let e = 0
      for (let i = s; i < s + block; i++) e += ch[i] * ch[i]
      p += e / block
    }
    powers.push(p)
  }
  const loud = (p) => -0.691 + 10 * Math.log10(p)
  const abs = powers.filter(p => loud(p) > -70)
  if (!abs.length) return -Infinity
  const rel = loud(abs.reduce((a, b) => a + b, 0) / abs.length) - 10
  const gated = abs.filter(p => loud(p) > rel)
  return loud(gated.reduce((a, b) => a + b, 0) / gated.length)
}

const peak = (channels) => channels.reduce((p, ch) => ch.reduce((q, v) => Math.max(q, Math.abs(v)), p), 0)

function master(channels, { lufsTarget, peakDb, limitDrive = 0, fade = true }) {
  if (limitDrive) for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * limitDrive) / limitDrive
  let out = channels.map(ch => firLowpass(ch, 0.78125 * AUDIO_PARAMS.ceilingHz))
  if (fade) {
    // A short fade at both ends: an abrupt start or stop is broadband and clicks.
    for (const ch of out) {
      const a = Math.round(0.002 * SR)
      const b = Math.round(0.012 * SR)
      for (let i = 0; i < a; i++) ch[i] *= i / a
      for (let i = 0; i < b; i++) ch[ch.length - 1 - i] *= i / b
    }
  }
  const cap = dbToGain(peakDb) / peak(out)
  const gain = lufsTarget !== undefined ? Math.min(dbToGain(lufsTarget - lufs(out)), cap) : cap
  return out.map(ch => ch.map(v => v * gain))
}

function report(name, channels) {
  const r = measureAudio(channels, AUDIO_PARAMS)
  const pk = 20 * Math.log10(peak(channels))
  console.log(`${name.padEnd(14)} ${(channels[0].length / SR).toFixed(2).padStart(6)} s  ratio ${r.ratioDb === null ? 'silent' : r.ratioDb.toFixed(1).padStart(7) + ' dB'}  ${lufs(channels).toFixed(1)} LUFS  peak ${pk.toFixed(1)} dBFS`)
  if (!r.ok) throw new Error(`${name}: fails the high-frequency rule`)
}

function wav(channels) {
  const n = channels[0].length
  const c = channels.length
  const buf = Buffer.alloc(44 + n * c * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * c * 2, 4); buf.write('WAVE', 8)
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(c, 22)
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * c * 2, 28); buf.writeUInt16LE(c * 2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(n * c * 2, 40)
  const d = mulberry32(0xd17e)
  let o = 44
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) {
    const v = channels[k][i] * 32767 + (d() - d())
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v))), o)
    o += 2
  }
  return buf
}

const work = mkdtempSync(join(tmpdir(), 'water-slide-synth-'))
try {
  for (const [name, make] of Object.entries(EFFECTS)) {
    const out = master(make(), { peakDb: -3 })
    report(`${name}.wav`, out)
    writeFileSync(join(ASSETS, `${name}.wav`), wav(out))
  }
  if (process.argv.includes('--sfx')) process.exit(0)
  const track = master(renderTrack(), { lufsTarget: -16, peakDb: -1.5, limitDrive: 1.3, fade: false })
  report('track (pcm)', track)
  const wavPath = join(work, 'track.wav')
  writeFileSync(wavPath, wav(track))
  const m4a = join(ASSETS, 'track.m4a')
  try {
    execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac@48000', '-b', '128000', '-q', '127', wavPath, m4a], { stdio: 'inherit' })
  } catch {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', m4a], { stdio: 'inherit' })
  }
  console.log('wrote public/assets/track.m4a')
} finally {
  rmSync(work, { recursive: true, force: true })
}
