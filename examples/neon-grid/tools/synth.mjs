// Offline, deterministic synthesis of every sound in the game: the 66 s track that follows the
// tempo map in src/logic.js, the title loop and the SFX. Writes public/assets/*.wav and public/assets/track.m4a.
// Usage: node tools/synth.mjs [--sfx]   (needs afconvert on macOS or ffmpeg for the AAC encode)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AUDIO_PARAMS, measureAudio } from '../../../src/core/audio-measure.js'
import { BEATS_PER_BAR, COUNT_IN, OUTRO_BARS, SECTIONS, beatSeconds, mulberry32 } from '../src/logic.js'

const SR = 48000
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ASSETS = join(ROOT, 'public', 'assets')
const TAU = Math.PI * 2
// Every file is filtered a little below the game-sound ceiling that the core measures against.
const LOWPASS = AUDIO_PARAMS.ceilingHz * 0.90625

const mtof = (m) => 440 * 2 ** ((m - 69) / 12)
const dbToGain = (db) => 10 ** (db / 20)

class Stereo {
  constructor(seconds) {
    this.length = Math.ceil(seconds * SR)
    this.l = new Float64Array(this.length)
    this.r = new Float64Array(this.length)
  }
  add(i, v, pan = 0) {
    if (i < 0 || i >= this.length) return
    // Constant-power pan, pan in -1..1.
    const a = (pan + 1) * Math.PI / 4
    this.l[i] += v * Math.cos(a)
    this.r[i] += v * Math.sin(a)
  }
}

// --- building blocks -------------------------------------------------------------------------

function polyblep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1 }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1 }
  return 0
}

/** Band-limited saw; phase state lives in the caller's object. */
function saw(state, freq) {
  const dt = freq / SR
  const v = 2 * state.p - 1 - polyblep(state.p, dt)
  state.p += dt
  if (state.p >= 1) state.p -= 1
  return v
}

function pulse(state, freq, width = 0.5) {
  const dt = freq / SR
  let v = state.p < width ? 1 : -1
  v += polyblep(state.p, dt)
  let q = state.p + 1 - width
  if (q >= 1) q -= 1
  v -= polyblep(q, dt)
  state.p += dt
  if (state.p >= 1) state.p -= 1
  return v
}

/** Topology-preserving state-variable filter (lowpass, bandpass, highpass outputs). */
class Svf {
  constructor() { this.ic1 = 0; this.ic2 = 0; this.low = 0; this.band = 0; this.high = 0 }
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
    this.low = v2
    this.band = v1
    this.high = x - k * v1 - v2
    return v2
  }
}

const noiseRng = mulberry32(0x5eed)
const noise = () => noiseRng() * 2 - 1

function adsr(t, dur, a, d, s, r) {
  if (t < 0) return 0
  if (t < a) return t / a
  if (t < a + d) return 1 - (1 - s) * ((t - a) / d)
  if (t < dur) return s
  const rt = t - dur
  return rt < r ? s * (1 - rt / r) : 0
}

// --- instruments: each writes one event into a Stereo bus -------------------------------------

function kick(bus, at, gain = 1) {
  const n = Math.floor(0.45 * SR)
  const s0 = Math.round(at * SR)
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const f = 46 + 110 * Math.exp(-t / 0.035)
    ph += TAU * f / SR
    const amp = Math.exp(-t / 0.22) * (t < 0.002 ? t / 0.002 : 1)
    let v = Math.sin(ph) * amp
    v = Math.tanh(v * 1.6) / Math.tanh(1.6)
    bus.add(s0 + i, v * gain, 0)
  }
}

function clap(bus, at, gain = 1) {
  const n = Math.floor(0.3 * SR)
  const s0 = Math.round(at * SR)
  const bp = new Svf()
  let ph = 0
  for (let i = 0; i < n; i++) {
    const t = i / SR
    // Three quick bursts then a tail, the usual hand-clap shape.
    const burst = t < 0.03 ? (Math.exp(-((t % 0.01) / 0.003))) : Math.exp(-(t - 0.03) / 0.09)
    bp.run(noise(), 1700, 1.2)
    ph += TAU * 185 / SR
    const body = Math.sin(ph) * Math.exp(-t / 0.05) * 0.5
    bus.add(s0 + i, (bp.band * 1.6 * burst + body) * gain, 0.05)
  }
}

function hat(bus, at, gain = 1, open = false) {
  const decay = open ? 0.22 : 0.035
  const n = Math.floor((open ? 0.4 : 0.08) * SR)
  const s0 = Math.round(at * SR)
  const hp = new Svf()
  for (let i = 0; i < n; i++) {
    const t = i / SR
    hp.run(noise(), 7500, 0.9)
    const amp = Math.exp(-t / decay)
    bus.add(s0 + i, hp.high * amp * gain, 0.25)
  }
}

function crash(bus, at, gain = 1) {
  const n = Math.floor(2.2 * SR)
  const s0 = Math.round(at * SR)
  const f = new Svf()
  for (let i = 0; i < n; i++) {
    const t = i / SR
    f.run(noise(), 5200, 0.6)
    const amp = Math.exp(-t / 0.6)
    bus.add(s0 + i, (f.high * 0.7 + f.band * 0.5) * amp * gain, (i % 2 ? 0.4 : -0.4))
  }
}

/** Rising filtered noise over `len` seconds that ends at `at + len`. */
function riser(bus, at, len, gain = 1) {
  const n = Math.floor(len * SR)
  const s0 = Math.round(at * SR)
  const f = new Svf()
  for (let i = 0; i < n; i++) {
    const x = i / n
    f.run(noise(), 300 + 6000 * x * x, 2.5)
    bus.add(s0 + i, f.band * x * x * gain, Math.sin(x * 12) * 0.5)
  }
}

function bass(bus, at, dur, midi, gain = 1) {
  const n = Math.floor((dur + 0.08) * SR)
  const s0 = Math.round(at * SR)
  const f = new Svf()
  const a = { p: 0 }
  const b = { p: 0.5 }
  const freq = mtof(midi)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = adsr(t, dur, 0.004, 0.12, 0.6, 0.06)
    const cutoff = 180 + 1400 * Math.exp(-t / 0.09)
    const v = saw(a, freq) * 0.6 + pulse(b, freq * 0.5, 0.5) * 0.5
    f.run(v, cutoff, 1.4)
    bus.add(s0 + i, Math.tanh(f.low * 1.4) * env * gain, 0)
  }
}

function pluck(bus, at, dur, midi, gain = 1, pan = 0, bright = 1) {
  const n = Math.floor((dur + 0.25) * SR)
  const s0 = Math.round(at * SR)
  const f = new Svf()
  const a = { p: 0 }
  const b = { p: 0.3 }
  const freq = mtof(midi)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = Math.exp(-t / (0.16 + 0.1 * bright)) * (t < 0.002 ? t / 0.002 : 1)
    const v = pulse(a, freq, 0.3) * 0.6 + saw(b, freq * 1.004) * 0.4
    f.run(v, 600 + 4200 * bright * Math.exp(-t / 0.07), 2)
    bus.add(s0 + i, f.low * env * gain, pan)
  }
}

function lead(bus, at, dur, midi, gain = 1) {
  const n = Math.floor((dur + 0.3) * SR)
  const s0 = Math.round(at * SR)
  const voices = [-0.11, 0, 0.12].map((d, k) => ({ p: k * 0.31, detune: 2 ** (d / 12), pan: (k - 1) * 0.5 }))
  const fl = new Svf()
  const fr = new Svf()
  const freq = mtof(midi)
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = adsr(t, dur, 0.012, 0.2, 0.75, 0.22)
    const vib = 1 + 0.006 * Math.sin(TAU * 5.5 * t) * Math.min(1, t / 0.25)
    let l = 0
    let r = 0
    for (const v of voices) {
      const s = saw(v, freq * v.detune * vib)
      l += s * (1 - v.pan) * 0.5
      r += s * (1 + v.pan) * 0.5
    }
    const cutoff = 1800 + 2600 * Math.exp(-t / 0.25)
    fl.run(l, cutoff, 0.9)
    fr.run(r, cutoff, 0.9)
    const i0 = s0 + i
    if (i0 < bus.length) {
      bus.l[i0] += fl.low * env * gain * 0.5
      bus.r[i0] += fr.low * env * gain * 0.5
    }
  }
}

function pad(bus, at, dur, midis, gain = 1, cutoffHz = SR * 7 / 240) {
  const n = Math.floor((dur + 0.8) * SR)
  const s0 = Math.round(at * SR)
  const osc = []
  for (const m of midis) for (const d of [-0.08, 0.08]) osc.push({ p: noiseRng(), f: mtof(m) * 2 ** (d / 12), pan: d > 0 ? 0.6 : -0.6 })
  const fl = new Svf()
  const fr = new Svf()
  for (let i = 0; i < n; i++) {
    const t = i / SR
    const env = adsr(t, dur, Math.min(0.35, dur * 0.4), 0.3, 0.8, 0.7)
    let l = 0
    let r = 0
    for (const o of osc) {
      const s = saw(o, o.f)
      l += s * (1 - o.pan)
      r += s * (1 + o.pan)
    }
    const c = cutoffHz * (0.7 + 0.3 * Math.sin(TAU * 0.15 * (at + t)))
    fl.run(l, c, 0.8)
    fr.run(r, c, 0.8)
    const i0 = s0 + i
    if (i0 < bus.length) {
      bus.l[i0] += fl.low * env * gain / osc.length
      bus.r[i0] += fr.low * env * gain / osc.length
    }
  }
}

// --- effects -------------------------------------------------------------------------------------

/** Ping-pong delay applied in place, with the delay time chosen per region. */
function pingPong(bus, regions, feedback = 0.38, wet = 0.35) {
  const max = Math.ceil(1.2 * SR)
  const dl = new Float64Array(max)
  const dr = new Float64Array(max)
  let w = 0
  const lp = new Svf()
  for (let i = 0; i < bus.length; i++) {
    const t = i / SR
    let delay = regions[0].delay
    for (const r of regions) if (t >= r.start) delay = r.delay
    const d = Math.min(max - 1, Math.round(delay * SR))
    const ri = (w - d + max) % max
    const yl = dl[ri]
    const yr = dr[ri]
    const inMono = (bus.l[i] + bus.r[i]) * 0.5
    lp.run(yr, 3500)
    dl[w] = inMono + lp.low * feedback
    dr[w] = yl * feedback
    bus.l[i] += yl * wet
    bus.r[i] += yr * wet
    w = (w + 1) % max
  }
}

/** A small Freeverb-style reverb; returns a new wet-only bus. */
function reverb(bus, size = 0.82, damp = 0.35) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116]
  const allp = [556, 441, 341, 225]
  const out = new Stereo(bus.length / SR)
  for (const [ch, spread] of [['l', 0], ['r', 23]]) {
    const inp = bus[ch]
    const o = out[ch]
    const cb = combs.map(n => ({ buf: new Float64Array(n + spread), i: 0, store: 0 }))
    const ab = allp.map(n => ({ buf: new Float64Array(n + spread), i: 0 }))
    for (let i = 0; i < bus.length; i++) {
      const x = inp[i] * 0.015
      let y = 0
      for (const c of cb) {
        const v = c.buf[c.i]
        y += v
        c.store = v * (1 - damp) + c.store * damp
        c.buf[c.i] = x + c.store * size
        c.i = (c.i + 1) % c.buf.length
      }
      for (const a of ab) {
        const v = a.buf[a.i]
        a.buf[a.i] = y + v * 0.5
        y = v - y
        a.i = (a.i + 1) % a.buf.length
      }
      o[i] = y
    }
  }
  return out
}

/** Windowed-sinc (Blackman) linear-phase low-pass; output is shifted back by its group delay. */
function firLowpass(signal, cutoffHz, taps = 1023) {
  const h = new Float64Array(taps)
  const m = taps - 1
  const fc = cutoffHz / SR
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

// --- mastering -----------------------------------------------------------------------------------

/** Integrated loudness (ITU-R BS.1770-4, 48 kHz K-weighting, absolute and relative gates). */
function lufs(channels) {
  const stages = [
    { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [1, -1.69065929318241, 0.73248077421585] },
    { b: [1, -2, 1], a: [1, -1.99004745483398, 0.99007225036621] },
  ]
  const weighted = channels.map(x => {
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

function peak(channels) {
  let p = 0
  for (const ch of channels) for (let i = 0; i < ch.length; i++) p = Math.max(p, Math.abs(ch[i]))
  return p
}

/** Soft limiter on the mix (before the anti-high-frequency filter, which must be the last stage). */
function softLimit(channels, drive) {
  for (const ch of channels) for (let i = 0; i < ch.length; i++) ch[i] = Math.tanh(ch[i] * drive) / drive
}

/**
 * Final stage for every file: optional soft limit, the steep FIR low-pass, then linear gain only.
 * target: { lufs } for music or { peakDb } for SFX. The peak cap applies to both.
 */
function master(channels, { lufsTarget, peakDb, limitDrive = 0 }) {
  if (limitDrive) softLimit(channels, limitDrive)
  let out = channels.map(ch => firLowpass(ch, LOWPASS))
  let gain = 1
  if (lufsTarget !== undefined) gain = dbToGain(lufsTarget - lufs(out))
  const capped = dbToGain(peakDb) / peak(out)
  gain = Math.min(gain, capped)
  out = out.map(ch => ch.map(v => v * gain))
  return out
}

function check(name, channels) {
  const r = measureAudio(channels, AUDIO_PARAMS)
  const lu = lufs(channels)
  const pk = 20 * Math.log10(peak(channels))
  console.log(`${name.padEnd(18)} ${(channels[0].length / SR).toFixed(2).padStart(6)} s  HF ${r.ratioDb === null ? 'silent' : r.ratioDb.toFixed(1).padStart(6) + ' dB'}  ${lu.toFixed(1)} LUFS  peak ${pk.toFixed(1)} dBFS`)
  if (!r.ok) throw new Error(`${name}: fails the high-frequency rule (${r.ratioDb} dB near ${r.worstHz} Hz)`)
}

/** First sample above a tenth of the peak of the first half second: same rule as src/audio.js. */
function onset(data) {
  const limit = Math.min(data.length, SR / 2)
  let pk = 0
  for (let i = 0; i < limit; i++) pk = Math.max(pk, Math.abs(data[i]))
  for (let i = 0; i < limit; i++) if (Math.abs(data[i]) > pk * 0.1) return i
  return -1
}

function wav(channels) {
  const n = channels[0].length
  const c = channels.length
  const buf = Buffer.alloc(44 + n * c * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * c * 2, 4); buf.write('WAVE', 8)
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(c, 22)
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * c * 2, 28); buf.writeUInt16LE(c * 2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(n * c * 2, 40)
  // Triangular dither from a fixed seed keeps the output byte-identical between runs.
  const d = mulberry32(0xd17e)
  let o = 44
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < c; k++) {
      const v = channels[k][i] * 32767 + (d() - d())
      buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v))), o)
      o += 2
    }
  }
  return buf
}

// --- the track -----------------------------------------------------------------------------------

// i–VI–III–VII in A minor, one chord per bar.
const CHORDS = [
  { root: 33, tones: [57, 60, 64] }, // Am
  { root: 29, tones: [53, 57, 60] }, // F
  { root: 36, tones: [55, 60, 64] }, // C
  { root: 31, tones: [55, 59, 62] }, // G
]
// Four-bar hook: [beat, midi, beats].
const HOOK = [
  [[0, 76, 1], [1, 81, 0.5], [1.5, 79, 0.5], [2, 76, 1], [3, 74, 0.5], [3.5, 76, 0.5]],
  [[0, 72, 1.5], [1.5, 74, 0.5], [2, 76, 1], [3, 77, 1]],
  [[0, 79, 1], [1, 76, 0.5], [1.5, 79, 0.5], [2, 84, 1], [3, 83, 0.5], [3.5, 79, 0.5]],
  [[0, 79, 1.5], [1.5, 81, 0.5], [2, 83, 1], [3, 76, 1]],
]

/** Every bar of the song: { start, beat, segment, bar, global }. */
function bars() {
  const out = []
  let t = 0
  const segs = [
    { seg: 'count', bpm: COUNT_IN.bpm, bars: COUNT_IN.bars },
    ...SECTIONS.map((s, i) => ({ seg: `s${i + 1}`, bpm: s.bpm, bars: s.bars })),
    { seg: 'outro', bpm: SECTIONS.at(-1).bpm, bars: OUTRO_BARS },
  ]
  let playBar = 0
  for (const s of segs) {
    const beat = beatSeconds(s.bpm)
    for (let b = 0; b < s.bars; b++) {
      out.push({ start: t, beat, seg: s.seg, bar: b, bars: s.bars, play: s.seg === 'count' ? -1 : playBar++ })
      t += beat * BEATS_PER_BAR
    }
  }
  return { list: out, end: t }
}

function renderTrack() {
  const { list, end } = bars()
  const seconds = end + 2.5
  const drums = new Stereo(seconds)
  const low = new Stereo(seconds)
  const arp = new Stereo(seconds)
  const leadBus = new Stereo(seconds)
  const padBus = new Stereo(seconds)
  const kicks = []
  const delayRegions = []

  for (const b of list) {
    const { start, beat, seg, bar, bars: nBars } = b
    const chord = b.play < 0 ? (bar === 0 ? CHORDS[0] : CHORDS[3]) : CHORDS[b.play % 4]
    const at = (beats) => start + beats * beat
    const last = bar === nBars - 1
    if (bar === 0) delayRegions.push({ start, delay: beat * 0.75 })

    if (seg === 'count') {
      for (const q of [0, 2]) { kick(drums, at(q), 0.8); kicks.push(at(q)) }
      for (let q = 0; q < 4; q++) hat(drums, at(q + 0.5), 0.18)
      pad(padBus, start, beat * 4, chord.tones, 0.9, 900 + bar * 500)
      if (bar === 1) riser(drums, start, beat * 4, 0.25)
      continue
    }
    if (seg === 'outro') {
      kick(drums, at(0), 1); kicks.push(at(0))
      crash(drums, at(0), 0.32)
      bass(low, at(0), beat * 3, CHORDS[0].root, 0.45)
      pad(padBus, start, beat * 4, [57, 60, 64, 69], 1.1, 1800)
      lead(leadBus, at(0), beat * 3, 81, 0.5)
      continue
    }
    const sec = Number(seg.slice(1))
    // Kick on every beat: the steps fall on beats, so the pulse is the timing cue.
    for (let q = 0; q < 4; q++) { kick(drums, at(q), 0.95); kicks.push(at(q)) }
    const clapOn = sec > 1 || bar >= 4
    if (clapOn) for (const q of [1, 3]) clap(drums, at(q), 0.42)
    if (sec === 1 && bar >= 2) for (let q = 0; q < 4; q++) hat(drums, at(q + 0.5), 0.22)
    if (sec >= 2) for (let q = 0; q < 16; q++) hat(drums, at(q / 4), q % 2 ? 0.1 : 0.17)
    if (sec === 3) for (let q = 0; q < 4; q++) hat(drums, at(q + 0.5), 0.14, true)
    if ((sec === 3 && (bar === 0 || bar === 8)) || (sec === 2 && bar === 0)) crash(drums, at(0), 0.3)
    if (last && sec < 3) {
      riser(drums, start, beat * 4, 0.3)
      for (let q = 0; q < 8; q++) clap(drums, at(2 + q / 4), 0.12 + q * 0.03)
    }

    // Bass: offbeat eighths first, then rolling eighths with an octave jump.
    if (sec === 1) for (let q = 0; q < 4; q++) bass(low, at(q + 0.5), beat * 0.45, chord.root + 12, 0.5)
    else for (let q = 0; q < 8; q++) bass(low, at(q / 2), beat * 0.42, chord.root + (q % 4 === 3 ? 24 : 12), q % 2 ? 0.4 : 0.5)

    pad(padBus, start, beat * 4, chord.tones, sec === 1 ? 0.8 : 0.6, sec === 3 ? 2200 : 1500)

    const arpNotes = [...chord.tones, chord.tones[0] + 12].map(m => m + 12)
    const seq = [0, 1, 2, 3, 2, 1, 0, 2]
    if (sec === 1 && bar >= 4) for (let q = 0; q < 8; q++) pluck(arp, at(q / 2), beat * 0.4, arpNotes[seq[q]], 0.16, q % 2 ? 0.35 : -0.35, 0.6)
    if (sec >= 2) for (let q = 0; q < 16; q++) pluck(arp, at(q / 4), beat * 0.22, arpNotes[seq[q % 8]] + (sec === 3 && q % 8 === 3 ? 12 : 0), 0.13, q % 2 ? 0.4 : -0.4, sec === 3 ? 1 : 0.8)

    const hookBar = b.play % 4
    if ((sec === 2 && bar >= 2) || sec === 3) {
      for (const [q, m, len] of HOOK[hookBar]) {
        lead(leadBus, at(q), len * beat * 0.92, m + (sec === 3 && bar >= 4 ? 12 : 0), sec === 3 ? 0.3 : 0.34)
        if (sec === 3 && bar >= 8) lead(leadBus, at(q), len * beat * 0.92, m - 5 + 12, 0.14)
      }
    }
    if (sec === 1 && bar >= 6) for (const [q, m, len] of HOOK[hookBar]) pluck(leadBus, at(q), len * beat, m, 0.18, 0, 1)
  }

  pingPong(arp, delayRegions)
  pingPong(leadBus, delayRegions, 0.3, 0.22)

  // Sidechain duck on bass and pad, keyed by the kicks.
  const duck = new Float64Array(drums.length).fill(1)
  for (const k of kicks) {
    const s0 = Math.round(k * SR)
    for (let i = 0; i < 0.25 * SR && s0 + i < duck.length; i++) {
      const v = 1 - 0.65 * Math.exp(-(i / SR) / 0.08)
      duck[s0 + i] = Math.min(duck[s0 + i], v)
    }
  }
  const send = new Stereo(seconds)
  for (let i = 0; i < drums.length; i++) {
    send.l[i] = leadBus.l[i] * 0.6 + padBus.l[i] * 0.4 + arp.l[i] * 0.3 + drums.l[i] * 0.08
    send.r[i] = leadBus.r[i] * 0.6 + padBus.r[i] * 0.4 + arp.r[i] * 0.3 + drums.r[i] * 0.08
  }
  const wet = reverb(send)
  const L = new Float64Array(drums.length)
  const R = new Float64Array(drums.length)
  for (let i = 0; i < drums.length; i++) {
    const d = duck[i]
    L[i] = drums.l[i] + low.l[i] * d + padBus.l[i] * d + arp.l[i] + leadBus.l[i] + wet.l[i] * 0.8
    R[i] = drums.r[i] + low.r[i] * d + padBus.r[i] * d + arp.r[i] + leadBus.r[i] + wet.r[i] * 0.8
  }
  return [L, R]
}

// --- title loop and SFX --------------------------------------------------------------------------

function renderTitleLoop() {
  const beat = beatSeconds(90)
  const loop = beat * 16
  const bus = new Stereo(loop + 3)
  const prog = [CHORDS[0], CHORDS[1], CHORDS[2], CHORDS[3]]
  prog.forEach((c, bar) => {
    const start = bar * beat * 4
    pad(bus, start, beat * 4, [...c.tones, c.tones[0] + 12], 1, 1100)
    const notes = [...c.tones, c.tones[0] + 12].map(m => m + 12)
    for (let q = 0; q < 8; q++) pluck(bus, start + q * beat / 2, beat * 0.4, notes[[0, 2, 1, 3, 2, 1, 3, 2][q]], 0.12, q % 2 ? 0.4 : -0.4, 0.4)
    bass(bus, start, beat * 3.5, c.root + 12, 0.18)
  })
  pingPong(bus, [{ start: 0, delay: beat * 0.75 }], 0.4, 0.3)
  // Fold the tail that rings past the loop point back onto the start, so the loop is seamless.
  const n = Math.round(loop * SR)
  const L = bus.l.slice(0, n)
  const R = bus.r.slice(0, n)
  for (let i = n; i < bus.length; i++) { L[i - n] += bus.l[i]; R[i - n] += bus.r[i] }
  const mono = L.map((v, i) => (v + R[i]) * 0.5)
  return [mono]
}

function mono(seconds, fn) {
  const bus = new Stereo(seconds)
  fn(bus)
  return [bus.l.map((v, i) => (v + bus.r[i]) * 0.5)]
}

const SFX = {
  // Bright chord pluck with a low thump: the thump keeps the low-mid band, which the core's measurement compares against, strong.
  'hit-perfect': () => mono(0.7, b => {
    kick(b, 0, 0.5)
    for (const m of [69, 76, 81, 88]) pluck(b, 0, 0.25, m, 0.32, 0, 1)
  }),
  'hit-good': () => mono(0.5, b => {
    kick(b, 0, 0.4)
    for (const m of [69, 76]) pluck(b, 0, 0.18, m, 0.35, 0, 0.6)
  }),
  miss: () => mono(0.45, b => {
    const f = new Svf()
    const s = { p: 0 }
    for (let i = 0; i < 0.4 * SR; i++) {
      const t = i / SR
      f.run(saw(s, 140 * Math.exp(-t * 2.2)), 900, 1)
      b.add(i, f.low * Math.exp(-t / 0.14) * 0.9)
    }
  }),
  count: () => mono(0.5, b => {
    kick(b, 0, 0.35)
    pluck(b, 0, 0.2, 81, 0.6, 0, 0.7)
  }),
  go: () => mono(1.2, b => {
    kick(b, 0, 0.6)
    for (const m of [69, 73, 76, 81]) pluck(b, 0, 0.5, m, 0.3, 0, 1)
    lead(b, 0, 0.5, 81, 0.5)
  }),
  // A step that hits no note: a soft, short knock, so every step is heard.
  tap: () => mono(0.25, b => {
    kick(b, 0, 0.3)
    pluck(b, 0, 0.05, 64, 0.2, 0, 0.25)
  }),
  select: () => mono(0.5, b => {
    pluck(b, 0, 0.1, 76, 0.5, 0, 0.8)
    pluck(b, 0.07, 0.18, 83, 0.5, 0, 0.8)
    kick(b, 0, 0.25)
  }),
  results: () => mono(2.4, b => {
    const seq = [69, 72, 76, 81, 84, 88]
    seq.forEach((m, k) => pluck(b, k * 0.09, 0.3, m, 0.3, 0, 1))
    pad(b, 0.4, 1.0, [57, 64, 69, 72, 76], 1.2, 2000)
    kick(b, 0.45, 0.6)
  }),
}

// --- main ----------------------------------------------------------------------------------------

const work = mkdtempSync(join(tmpdir(), 'neon-grid-synth-'))
try {
  for (const [name, make] of Object.entries(SFX)) {
    const out = master(make(), { peakDb: -3 })
    check(`${name}.wav`, out)
    writeFileSync(join(ASSETS, `${name}.wav`), wav(out))
  }
  // --sfx: the sound effects only; the AAC encoder's output is not byte-identical between runs,
  // so the track is only re-encoded when it changes.
  if (process.argv.includes('--sfx')) process.exit(0)
  const title = master(renderTitleLoop(), { lufsTarget: -20, peakDb: -3, limitDrive: 1 })
  check('title.wav', title)
  writeFileSync(join(ASSETS, 'title.wav'), wav(title))

  const track = master(renderTrack(), { lufsTarget: -16, peakDb: -1.5, limitDrive: 1.2 })
  check('track (pcm)', track)
  // src/audio.js compares the decoded file against this to undo encoder priming.
  console.log(`track onset: sample ${onset(track[0])} (TRACK_ONSET_SEC in src/audio.js)`)
  const wavPath = join(work, 'track.wav')
  writeFileSync(wavPath, wav(track))
  const m4a = join(ASSETS, 'track.m4a')
  try {
    execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac@48000', '-b', '160000', '-q', '127', wavPath, m4a], { stdio: 'inherit' })
  } catch {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', m4a], { stdio: 'inherit' })
  }
  console.log('wrote public/assets/track.m4a')
} finally {
  rmSync(work, { recursive: true, force: true })
}
