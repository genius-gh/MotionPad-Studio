// Offline, deterministic synthesis of every sound: short WAV effects and AAC music loops.
// Everything is band-limited with a steep low-pass far below the game-sound ceiling, music is
// set to -16 LUFS integrated and effects to -3 dBFS peak, then the encoded files are decoded
// again and measured with the Studio's own high-frequency check.
// Usage: node tools/make-audio.mjs [--sfx | --music]   (needs afconvert on macOS or ffmpeg)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mulberry32 } from '../src/core/rng.js'

// The Studio's own measurement, when this example sits in the Studio repo; the low-pass cutoffs
// below are fractions of its ceiling, with the published figure as the fallback.
let audioMeasure = null
try { audioMeasure = await import('../../../src/core/audio-measure.js') } catch { console.warn('audio-measure.js not found next to this example: the high-frequency check is skipped') }
const CEILING = audioMeasure ? audioMeasure.AUDIO_PARAMS.ceilingHz : 16000

const SR = 48000
const TAU = Math.PI * 2
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OUT = join(ROOT, 'public', 'assets')
const args = process.argv.slice(2)
const doSfx = !args.includes('--music')
const doMusic = !args.includes('--sfx')
mkdirSync(join(OUT, 'sfx'), { recursive: true })
mkdirSync(join(OUT, 'music'), { recursive: true })

const fileName = (n) => n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
const mtof = (m) => 440 * 2 ** ((m - 69) / 12)
const dbToGain = (db) => 10 ** (db / 20)
let noiseRng = mulberry32(99)
const noise = () => noiseRng() * 2 - 1

// ---------------------------------------------------------------- buffers and filters

class Bus {
  constructor(seconds, wrap = false) { this.n = Math.ceil(seconds * SR); this.l = new Float64Array(this.n); this.r = new Float64Array(this.n); this.wrap = wrap }
  add(i, v, pan = 0) {
    if (this.wrap) i = ((i % this.n) + this.n) % this.n
    else if (i < 0 || i >= this.n) return
    const a = (pan + 1) * Math.PI / 4
    this.l[i] += v * Math.cos(a)
    this.r[i] += v * Math.sin(a)
  }
}

function polyblep(t, dt) {
  if (t < dt) { t /= dt; return t + t - t * t - 1 }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1 }
  return 0
}
const sawOsc = (st, f) => { const dt = f / SR; const v = 2 * st.p - 1 - polyblep(st.p, dt); st.p += dt; if (st.p >= 1) st.p -= 1; return v }
const sine = (st, f) => { st.p += f / SR; return Math.sin(TAU * st.p) }
const tri = (st, f) => { st.p += f / SR; st.p -= Math.floor(st.p); return 4 * Math.abs(st.p - 0.5) - 1 }

class Svf {
  constructor() { this.a = 0; this.b = 0 }
  lp(x, fc, q = 0.7) {
    const g = Math.tan(Math.PI * Math.min(fc, SR * 0.4) / SR)
    const k = 1 / q
    const a1 = 1 / (1 + g * (g + k)); const a2 = g * a1; const a3 = g * a2
    const v3 = x - this.b
    const v1 = a1 * this.a + a2 * v3
    const v2 = this.b + a2 * this.a + a3 * v3
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b
    this.band = v1; this.low = v2; this.high = x - k * v1 - v2
    return v2
  }
}

const env = (t, dur, a, r) => (t < 0 ? 0 : t < a ? t / a : t < dur ? 1 : t < dur + r ? 1 - (t - dur) / r : 0)
const expEnv = (t, tau) => Math.exp(-t / tau)

/** Windowed-sinc low-pass, a stopband far below the ceiling the game-sound rule sets. */
function firLowpass(x, cutoff, taps = 511) {
  const h = new Float64Array(taps)
  const m = (taps - 1) / 2
  let sum = 0
  for (let i = 0; i < taps; i++) {
    const n = i - m
    const sinc = n === 0 ? 2 * cutoff / SR : Math.sin(TAU * cutoff / SR * n) / (Math.PI * n)
    const w = 0.42 - 0.5 * Math.cos(TAU * i / (taps - 1)) + 0.08 * Math.cos(2 * TAU * i / (taps - 1))
    h[i] = sinc * w; sum += h[i]
  }
  for (let i = 0; i < taps; i++) h[i] /= sum
  const y = new Float64Array(x.length)
  for (let i = 0; i < x.length; i++) {
    let a = 0
    for (let k = 0; k < taps; k++) { const j = i - k + m; if (j >= 0 && j < x.length) a += h[k] * x[j] }
    y[i] = a
  }
  return y
}
// Circular version for loops: pad with the wrapped tail so the seam stays seamless.
function firLoop(x, cutoff) {
  const pad = 600
  const ext = new Float64Array(x.length + pad * 2)
  ext.set(x, pad)
  for (let i = 0; i < pad; i++) { ext[i] = x[x.length - pad + i]; ext[pad + x.length + i] = x[i] }
  return firLowpass(ext, cutoff).slice(pad, pad + x.length)
}

// ---------------------------------------------------------------- loudness

function kWeight(x) {
  // ITU-R BS.1770 pre-filter (shelf) and RLB high-pass at 48 kHz.
  const stage = (b, a, v) => { const y = new Float64Array(v.length); let z1 = 0; let z2 = 0; for (let i = 0; i < v.length; i++) { const o = b[0] * v[i] + z1; z1 = b[1] * v[i] - a[1] * o + z2; z2 = b[2] * v[i] - a[2] * o; y[i] = o } return y }
  const s1 = stage([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x)
  return stage([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], s1)
}
function lufs(chs) {
  const w = chs.map(kWeight)
  const block = Math.round(0.4 * SR)
  const hop = Math.round(0.1 * SR)
  const ms = []
  for (let s = 0; s + block <= w[0].length; s += hop) { let p = 0; for (const c of w) { let a = 0; for (let i = s; i < s + block; i++) a += c[i] * c[i]; p += a / block } ms.push(p) }
  const L = (p) => -0.691 + 10 * Math.log10(p)
  const abs = ms.filter((p) => L(p) > -70)
  const rel = L(abs.reduce((a, b) => a + b, 0) / abs.length) - 10
  const kept = abs.filter((p) => L(p) > rel)
  return L(kept.reduce((a, b) => a + b, 0) / kept.length)
}
const peakOf = (chs) => chs.reduce((m, c) => { for (const v of c) m = Math.max(m, Math.abs(v)); return m }, 0)

// ---------------------------------------------------------------- instruments

function pluck(bus, t0, midi, dur, gain = 1, pan = 0, bright = 1) {
  const n = Math.floor((dur + 0.3) * SR); const s0 = Math.round(t0 * SR); const f = new Svf(); const a = { p: 0 }; const b = { p: 0.3 }; const fr = mtof(midi)
  for (let i = 0; i < n; i++) { const t = i / SR; const e = expEnv(t, 0.14 + 0.08 * bright) * Math.min(1, t / 0.003); const v = sawOsc(a, fr) * 0.55 + sawOsc(b, fr * 1.004) * 0.45; f.lp(v, 500 + 3600 * bright * expEnv(t, 0.08), 1.6); bus.add(s0 + i, f.low * e * gain, pan) }
}
function bell(bus, t0, midi, dur, gain = 1, pan = 0) {
  const n = Math.floor((dur + 0.9) * SR); const s0 = Math.round(t0 * SR); const fr = mtof(midi); const c = { p: 0 }; const m = { p: 0 }
  for (let i = 0; i < n; i++) { const t = i / SR; const idx = 2.2 * expEnv(t, 0.25); c.p += (fr + Math.sin(TAU * m.p) * fr * 0.5 * idx) / SR; m.p += fr * 3.5 / SR; bus.add(s0 + i, Math.sin(TAU * c.p) * expEnv(t, 0.5 + dur * 0.4) * Math.min(1, t / 0.002) * gain, pan) }
}
function pad(bus, t0, midis, dur, gain = 1) {
  const n = Math.floor((dur + 1.2) * SR); const s0 = Math.round(t0 * SR)
  const oscs = midis.flatMap((m) => [{ p: Math.random() * 0, f: mtof(m) * 0.997 }, { p: 0.5, f: mtof(m) * 1.003 }])
  const f = new Svf()
  for (let i = 0; i < n; i++) { const t = i / SR; const e = Math.min(1, t / 0.6) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / 1.2)); let v = 0; for (const o of oscs) { v += sawOsc(o, o.f) } f.lp(v / oscs.length, 900 + 500 * Math.sin(t * 0.7), 0.8); bus.add(s0 + i, f.low * e * gain, 0) }
}
function bass(bus, t0, midi, dur, gain = 1) {
  const n = Math.floor((dur + 0.1) * SR); const s0 = Math.round(t0 * SR); const a = { p: 0 }; const b = { p: 0 }; const fr = mtof(midi)
  for (let i = 0; i < n; i++) { const t = i / SR; const e = env(t, dur, 0.006, 0.08); bus.add(s0 + i, (tri(a, fr) * 0.7 + sine(b, fr * 2) * 0.2) * e * gain, 0) }
}
function kick(bus, t0, gain = 1) {
  const n = Math.floor(0.4 * SR); const s0 = Math.round(t0 * SR); let ph = 0
  for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * (46 + 120 * expEnv(t, 0.03)) / SR; bus.add(s0 + i, Math.tanh(Math.sin(ph) * expEnv(t, 0.2) * 1.5) * gain, 0) }
}
function snare(bus, t0, gain = 1) {
  const n = Math.floor(0.25 * SR); const s0 = Math.round(t0 * SR); const f = new Svf(); let ph = 0
  for (let i = 0; i < n; i++) { const t = i / SR; f.lp(noise(), 3800, 0.8); ph += TAU * 190 / SR; bus.add(s0 + i, (f.low * 0.9 * expEnv(t, 0.07) + Math.sin(ph) * 0.4 * expEnv(t, 0.05)) * gain, 0.05) }
}
function hat(bus, t0, gain = 1, pan = 0.2) {
  const n = Math.floor(0.06 * SR); const s0 = Math.round(t0 * SR); const f = new Svf()
  for (let i = 0; i < n; i++) { const t = i / SR; f.lp(noise(), 6500, 0.9); bus.add(s0 + i, f.high * expEnv(t, 0.02) * gain, pan) }
}
function lead(bus, t0, midi, dur, gain = 1, pan = 0) {
  const n = Math.floor((dur + 0.15) * SR); const s0 = Math.round(t0 * SR); const a = { p: 0 }; const b = { p: 0.4 }; const f = new Svf(); const fr = mtof(midi)
  for (let i = 0; i < n; i++) { const t = i / SR; const vib = 1 + 0.006 * Math.sin(TAU * 5.2 * t) * Math.min(1, t * 3); const v = sawOsc(a, fr * vib) * 0.5 + sawOsc(b, fr * vib * 1.006) * 0.5; f.lp(v, 1500 + 1500 * expEnv(t, 0.2), 1.1); bus.add(s0 + i, f.low * env(t, dur, 0.012, 0.12) * gain, pan) }
}

/** A short feedback delay with a dark tail: the only space in the mix. */
function echo(bus, delaySec, fb, mix) {
  const d = Math.round(delaySec * SR)
  for (const ch of [bus.l, bus.r]) {
    const out = new Float64Array(ch.length); let lp = 0
    for (let i = 0; i < ch.length; i++) { const j = bus.wrap ? (i - d + ch.length) % ch.length : i - d; const wet = j >= 0 ? out[j] : 0; lp += 0.35 * (wet - lp); out[i] = ch[i] + lp * fb }
    if (bus.wrap) { for (let pass = 0; pass < 3; pass++) for (let i = 0; i < ch.length; i++) { const j = (i - d + ch.length) % ch.length; let lp2 = out[j]; out[i] = ch[i] + lp2 * fb * 0.7 } }
    for (let i = 0; i < ch.length; i++) ch[i] += (out[i] - ch[i]) * mix
  }
}

// ---------------------------------------------------------------- music

const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10] }
const TRACKS = {
  home: { bpm: 92, root: 60, scale: 'major', prog: [0, 5, 3, 4], lead: 'bell', drums: 0, seed: 11 },
  wood: { bpm: 112, root: 62, scale: 'major', prog: [0, 5, 3, 4], lead: 'pluck', drums: 1, seed: 22 },
  cave: { bpm: 100, root: 57, scale: 'dorian', prog: [0, 3, 5, 4], lead: 'bell', drums: 1, seed: 33 },
  ridge: { bpm: 124, root: 64, scale: 'mixo', prog: [0, 6, 3, 4], lead: 'lead', drums: 2, seed: 44 },
  boss: { bpm: 138, root: 62, scale: 'minor', prog: [0, 5, 6, 4], lead: 'lead', drums: 3, seed: 55 },
}

function degree(spec, d) { const sc = SCALE[spec.scale]; const oct = Math.floor(d / 7); return spec.root + sc[((d % 7) + 7) % 7] + oct * 12 }

function renderMusic(name) {
  const spec = TRACKS[name]
  const rng = mulberry32(spec.seed)
  noiseRng = mulberry32(spec.seed + 1)
  const beat = 60 / spec.bpm
  const bars = 16
  const bus = new Bus(bars * 4 * beat, true)
  // two four-bar motifs: A (bars 1-4, 9-12) and B (5-8, 13-16, a little higher)
  const motif = (shift) => { const notes = []; let d = 7 + shift; for (let s = 0; s < 8 * 2; s++) { if (rng() < 0.3) { notes.push(null); continue } d += [-2, -1, -1, 0, 1, 1, 2, 3][Math.floor(rng() * 8)]; d = Math.max(4, Math.min(13, d)); notes.push(d) } return notes }
  const A = motif(0)
  const B = motif(1)
  for (let bar = 0; bar < bars; bar++) {
    const chordRoot = spec.prog[bar % 4]
    const tb = bar * 4 * beat
    const tones = [degree(spec, chordRoot), degree(spec, chordRoot + 2), degree(spec, chordRoot + 4)]
    pad(bus, tb, tones.map((m) => m - 12), 4 * beat * 0.98, name === 'boss' ? 0.1 : 0.14)
    // bass
    const bassPattern = spec.drums >= 2 ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] : spec.drums === 1 ? [0, 1.5, 2, 3] : [0, 2]
    bassPattern.forEach((o, i) => bass(bus, tb + o * beat, tones[0] - 24 + (i % 4 === 3 ? 7 : 0), beat * (spec.drums >= 2 ? 0.45 : 0.9), name === 'home' ? 0.34 : 0.4))
    // arpeggio
    const step = spec.drums >= 2 ? 0.5 : 1
    for (let o = 0; o < 4; o += step) { const m = tones[Math.floor(o / step) % 3] + (Math.floor(o / step) % 6 > 2 ? 12 : 0); if (spec.lead === 'bell') bell(bus, tb + o * beat, m, beat * 0.8, 0.05, -0.3 + 0.2 * (o % 2)); else pluck(bus, tb + o * beat, m, beat * 0.4, 0.07, -0.25 + 0.2 * (o % 2), 0.7) }
    // melody
    const notes = (bar % 8 < 4 ? A : B)
    const slice = notes.slice((bar % 4) * 4, (bar % 4) * 4 + 4)
    slice.forEach((d, i) => {
      if (d === null || d === undefined) return
      const m = degree(spec, d) + 12 * (bar >= 8 ? 0 : 0)
      const t = tb + i * beat
      if (spec.lead === 'bell') bell(bus, t, m, beat * 0.9, 0.14, 0.25)
      else if (spec.lead === 'pluck') pluck(bus, t, m, beat * 0.8, 0.18, 0.25, 1)
      else lead(bus, t, m, beat * 0.85, name === 'boss' ? 0.1 : 0.09, 0.2)
    })
    // drums
    if (spec.drums >= 1) {
      for (let b = 0; b < 4; b++) {
        if (spec.drums === 1) { if (b % 2 === 0) kick(bus, tb + b * beat, 0.5) } else kick(bus, tb + b * beat, 0.62)
        if (spec.drums >= 1 && b % 2 === 1) snare(bus, tb + b * beat, spec.drums >= 2 ? 0.28 : 0.2)
        hat(bus, tb + (b + 0.5) * beat, spec.drums >= 2 ? 0.12 : 0.08)
        if (spec.drums === 3) hat(bus, tb + b * beat, 0.09)
      }
    }
  }
  echo(bus, beat * 0.75, 0.35, 0.22)
  const l = firLoop(bus.l, 0.6875 * CEILING)
  const r = firLoop(bus.r, 0.6875 * CEILING)
  return [l, r]
}

// ---------------------------------------------------------------- effects

function fx(seconds, fn) { const x = new Float64Array(Math.ceil(seconds * SR)); noiseRng = mulberry32(7); for (let i = 0; i < x.length; i++) x[i] = fn(i / SR, i); return x }
const sweep = (t, f0, f1, dur) => f0 * (f1 / f0) ** Math.min(1, t / dur)
function chirp(seconds, f0, f1, wave = 'sine', tau = 0.12, vol = 1) { let ph = 0; return fx(seconds, (t) => { ph += TAU * sweep(t, f0, f1, seconds) / SR; const s = wave === 'tri' ? (2 / Math.PI) * Math.asin(Math.sin(ph)) : wave === 'square' ? Math.tanh(Math.sin(ph) * 3) : Math.sin(ph); return s * expEnv(t, tau) * Math.min(1, t / 0.003) * vol }) }
function noiseBurst(seconds, f0, f1, tau, q = 1.2) { const f = new Svf(); return fx(seconds, (t) => { f.lp(noise(), sweep(t, f0, f1, seconds), q); return f.band * expEnv(t, tau) * Math.min(1, t / 0.004) * 2 }) }
const mixIn = (a, b, at = 0, g = 1) => { const out = new Float64Array(Math.max(a.length, Math.round(at * SR) + b.length)); out.set(a); const o = Math.round(at * SR); for (let i = 0; i < b.length; i++) out[o + i] += b[i] * g; return out }
function notes(list, wave = 'bell', gap = 0.08, dur = 0.3) { let out = new Float64Array(1); list.forEach((m, i) => { const b = new Bus(dur + 1.2); (wave === 'bell' ? bell : pluck)(b, 0, m, dur, 1, 0); out = mixIn(out, b.l, i * gap) }); return out }

const SFX = {
  jump: () => chirp(0.2, 330, 760, 'tri', 0.1),
  land: () => mixIn(chirp(0.16, 150, 55, 'sine', 0.06), noiseBurst(0.06, 900, 300, 0.02), 0, 0.5),
  swing: () => noiseBurst(0.22, 500, 3200, 0.09, 1.4),
  hit: () => mixIn(noiseBurst(0.12, 2400, 600, 0.03), chirp(0.14, 260, 110, 'sine', 0.05), 0, 0.9),
  clink: () => mixIn(chirp(0.3, 1800, 1790, 'sine', 0.09), chirp(0.3, 2930, 2920, 'sine', 0.06), 0, 0.7),
  kill: () => mixIn(chirp(0.35, 520, 140, 'tri', 0.12), notes([88, 95], 'bell', 0.07, 0.15), 0.04, 0.5),
  hurt: () => mixIn(chirp(0.3, 220, 110, 'square', 0.12, 0.7), noiseBurst(0.1, 1500, 400, 0.04), 0, 0.6),
  down: () => notes([72, 67, 62], 'pluck', 0.16, 0.2),
  revive: () => notes([67, 72, 76, 79], 'bell', 0.07, 0.25),
  star: () => notes([83, 90], 'bell', 0.06, 0.1),
  heart: () => notes([72, 79, 84], 'bell', 0.08, 0.2),
  flame: () => mixIn(noiseBurst(0.45, 300, 2600, 0.2), notes([67, 74, 79], 'pluck', 0.07, 0.2), 0.05, 0.8),
  potBreak: () => mixIn(noiseBurst(0.25, 2500, 700, 0.07), notes([84, 91], 'bell', 0.04, 0.05), 0.02, 0.4),
  team: () => mixIn(notes([72, 76, 79, 84], 'bell', 0.045, 0.2), noiseBurst(0.3, 800, 5000, 0.12), 0, 0.3),
  orbShot: () => chirp(0.25, 700, 220, 'sine', 0.1),
  orbPop: () => mixIn(chirp(0.12, 900, 400, 'sine', 0.03), noiseBurst(0.06, 3000, 1000, 0.02), 0, 0.5),
  telegraph: () => mixIn(chirp(0.14, 520, 520, 'square', 0.1, 0.55), chirp(0.14, 700, 700, 'square', 0.1, 0.55), 0.17),
  plateOn: () => mixIn(chirp(0.2, 150, 100, 'tri', 0.1), notes([79], 'bell', 0, 0.1), 0.02, 0.5),
  gateOpen: () => mixIn(noiseBurst(0.6, 120, 500, 0.4, 0.8), notes([72, 76, 79, 84], 'bell', 0.1, 0.3), 0.1, 0.7),
  shieldBreak: () => mixIn(notes([91, 95, 98, 103], 'bell', 0.03, 0.1), noiseBurst(0.35, 4000, 1500, 0.12), 0, 0.5),
  slam: () => mixIn(chirp(0.7, 90, 32, 'sine', 0.3), noiseBurst(0.4, 700, 90, 0.15, 0.8), 0, 0.8),
  bossRoar: () => { let ph = 0; const f = new Svf(); return fx(1.1, (t) => { ph += TAU * (70 + 22 * Math.sin(t * 28)) / SR; f.lp(Math.tanh(Math.sin(ph) * 3) * 0.7 + noise() * 0.25, 600 + 500 * Math.sin(t * 3), 1.2); return f.low * Math.min(1, t / 0.08) * expEnv(Math.max(0, t - 0.6), 0.2) }) },
  stageClear: () => notes([72, 76, 79, 84, 79, 84, 88], 'bell', 0.14, 0.4),
  results: () => notes([67, 72, 76, 79, 84, 88, 91], 'bell', 0.16, 0.5),
  start: () => notes([72, 79, 84], 'pluck', 0.09, 0.2),
  thud: () => mixIn(chirp(0.18, 110, 45, 'sine', 0.07), noiseBurst(0.05, 600, 200, 0.02), 0, 0.5),
  bubblePop: () => mixIn(chirp(0.16, 500, 1300, 'sine', 0.05), noiseBurst(0.04, 3500, 1500, 0.015), 0.1, 0.4),
  spawn: () => noiseBurst(0.3, 300, 1400, 0.12, 0.9),
  bossDown: () => mixIn(chirp(1.2, 220, 38, 'sine', 0.5), noiseBurst(1.0, 1400, 100, 0.4, 0.8), 0, 0.9),
  phase: () => mixIn(chirp(0.6, 160, 60, 'tri', 0.25), notes([62, 65, 69], 'pluck', 0.08, 0.3), 0.02, 0.6),
}

// ---------------------------------------------------------------- output

function wav16(chs) {
  const n = chs[0].length; const nc = chs.length
  const buf = Buffer.alloc(44 + n * nc * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * nc * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(nc, 22)
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * nc * 2, 28); buf.writeUInt16LE(nc * 2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * nc * 2, 40)
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, chs[c][i])) * 32767), 44 + (i * nc + c) * 2)
  return buf
}
function readWav(buf) {
  const nc = buf.readUInt16LE(22)
  let at = 12
  while (buf.toString('ascii', at, at + 4) !== 'data') at += 8 + buf.readUInt32LE(at + 4)
  const start = at + 8
  const n = Math.floor((buf.readUInt32LE(at + 4) > buf.length ? buf.length - start : Math.min(buf.readUInt32LE(at + 4), buf.length - start)) / (nc * 2))
  return Array.from({ length: nc }, (_, c) => { const x = new Float64Array(n); for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(start + (i * nc + c) * 2) / 32768; return x })
}

const report = []
const tmp = mkdtempSync(join(tmpdir(), 'lt-audio-'))
const measure = audioMeasure ? (chs) => audioMeasure.measureAudio(chs, audioMeasure.AUDIO_PARAMS) : null

function encodeAac(chs, outPath) {
  const wavPath = join(tmp, 'in.wav')
  writeFileSync(wavPath, wav16(chs))
  if (existsSync('/usr/bin/afconvert')) execFileSync('/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '112000', '-q', '127', wavPath, outPath])
  else execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-c:a', 'aac', '-b:a', '112k', outPath])
}
function decodeToPcm(path) {
  const wavPath = join(tmp, 'dec.wav')
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path, '-ar', String(SR), '-c:a', 'pcm_s16le', wavPath])
  return readWav(readFileSync(wavPath))
}
function line(name, chs, extra = '') {
  const r = measure ? measure(chs) : null
  const hf = r ? (r.ok ? 'HF ok' : 'HF FAIL') + (r.ratioDb === null ? '' : ` ${r.ratioDb.toFixed(1)} dB`) : 'HF unchecked'
  report.push({ name, ok: r ? r.ok : true })
  console.log(`${name.padEnd(12)} ${(chs[0].length / SR).toFixed(2).padStart(6)} s  ${(chs[0].length < 0.4 * SR ? 'short' : lufs(chs).toFixed(1)).padStart(6)} LUFS  peak ${(20 * Math.log10(peakOf(chs))).toFixed(1).padStart(6)} dBFS  ${hf} ${extra}`)
}

try {
  if (doSfx) {
    for (const [name, make] of Object.entries(SFX)) {
      let x = firLowpass(make(), 0.625 * CEILING)
      let end = x.length
      const floor = peakOf([x]) * 0.003
      while (end > 1 && Math.abs(x[end - 1]) < floor) end--
      end = Math.min(x.length, end + 480)
      x = x.slice(0, end)
      for (let i = 0; i < 480 && i < end; i++) x[end - 1 - i] *= i / 480
      const pk = peakOf([x])
      x = x.map((v) => v * dbToGain(-3) / pk)
      writeFileSync(join(OUT, 'sfx', `${fileName(name)}.wav`), wav16([x]))
      line(name, readWav(readFileSync(join(OUT, 'sfx', `${fileName(name)}.wav`))))
    }
  }
  if (doMusic) {
    for (const name of Object.keys(TRACKS)) {
      let [l, r] = renderMusic(name)
      const gain = dbToGain(-16 - lufs([l, r]))
      l = l.map((v) => v * gain); r = r.map((v) => v * gain)
      for (let pass = 0; pass < 3; pass++) {
        const pk = peakOf([l, r])
        if (pk <= dbToGain(-1.5)) break
        // A soft ceiling, then re-aim at the loudness target.
        l = l.map((v) => Math.tanh(v / 0.85) * 0.85); r = r.map((v) => Math.tanh(v / 0.85) * 0.85)
        const g2 = dbToGain(-16 - lufs([l, r])); l = l.map((v) => v * g2); r = r.map((v) => v * g2)
      }
      const path = join(OUT, 'music', `${name}.m4a`)
      encodeAac([l, r], path)
      line(name, decodeToPcm(path), '(decoded m4a)')
    }
  }
} finally { rmSync(tmp, { recursive: true, force: true }) }
if (report.some((r) => !r.ok)) { console.error('some sound failed the high-frequency check'); process.exit(1) }
