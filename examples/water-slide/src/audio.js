// Sound: short effects and one music loop, all decoded from package files. Every source goes
// through a master gain and a limiter so a pile of splashes cannot clip; nothing is cut off
// mid-waveform, because the app listens to the mat through the microphone while the game plays
// (a click is broadband noise).

import { MUSIC_LOOP } from './music-timing.js'

export const EFFECTS = [
  'push0', 'push1', 'push2', 'push3', 'sync', 'bump', 'scrape', 'star', 'boost', 'count', 'go', 'finish',
  'select', 'splash', 'results',
]
export const SOUND_FILES = EFFECTS.map(n => `assets/${n}.wav`)
export const MUSIC_FILE = 'assets/track.m4a'

const MASTER = 0.7
const GAINS = { sync: 0.8, scrape: 0.5, boost: 0.8, star: 0.75, bump: 0.9, count: 0.8, go: 0.9, finish: 0.9 }
const SAME_SOUND_SEC = 0.03
const MAX_VOICES = 3
const FADE_SEC = 0.012
const PAUSE_FADE_MS = 45
const MUSIC_GAIN = 0.55

export class Sound {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext
    this.ctx = AC ? new AC({ latencyHint: 'interactive' }) : null
    this.buffers = {}
    this.voices = {}
    this.lastStart = {}
    this.music = null
    this.musicGain = null
    this.wantMusic = false
    this.frozen = false
    this.stopping = null
    this.lastStar = -1e9
    this.starRun = 0
    if (this.ctx) {
      const ctx = this.ctx
      this.master = ctx.createGain()
      this.master.gain.value = MASTER
      this.limiter = ctx.createDynamicsCompressor()
      this.limiter.threshold.value = -2
      this.limiter.knee.value = 0
      this.limiter.ratio.value = 20
      this.limiter.attack.value = 0
      this.limiter.release.value = 0.12
      this.master.connect(this.limiter)
      this.limiter.connect(ctx.destination)
      ctx.addEventListener('statechange', () => this.onState())
    }
  }

  get running() { return !!this.ctx && this.ctx.state === 'running' }

  unlock() {
    if (this.ctx && this.ctx.state === 'suspended' && !this.frozen && !this.stopping) this.ctx.resume().catch(() => {})
  }

  async decode(path) {
    if (!this.ctx) return
    try {
      const data = await (await fetch(window.MotionPad.assets.url(path))).arrayBuffer()
      this.buffers[path] = await new Promise((ok, fail) => this.ctx.decodeAudioData(data, ok, fail))
    } catch (error) {
      console.warn(`water-slide: cannot decode ${path}: ${error && error.message}`)
    }
  }

  recent(family, when) {
    const last = this.lastStart[family]
    return last !== undefined && Math.abs(when - last) < SAME_SOUND_SEC
  }

  /** One-shot effect. rate stays within a few percent: pitch is part of what a player recognises. */
  play(name, { gain = 1, rate = 1 } = {}) {
    if (!this.running || this.frozen) return
    const buffer = this.buffers[`assets/${name}.wav`]
    if (!buffer) return
    const ctx = this.ctx
    const when = ctx.currentTime
    if (this.recent(name, when)) return
    this.lastStart[name] = when
    const voices = this.voices[name] ?? (this.voices[name] = [])
    while (voices.length >= MAX_VOICES) fadeOut(ctx, voices.shift(), when)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    const g = ctx.createGain()
    g.gain.value = (GAINS[name] ?? 1) * gain
    src.connect(g)
    g.connect(this.master)
    src.start(when)
    const voice = { src, gain: g }
    voices.push(voice)
    src.onended = () => {
      const i = voices.indexOf(voice)
      if (i >= 0) voices.splice(i, 1)
      g.disconnect()
    }
  }

  /** The star sound climbs a little with each star in a row, then resets. */
  star(now) {
    this.starRun = now - this.lastStar < 1400 ? Math.min(this.starRun + 1, 6) : 0
    this.lastStar = now
    this.play('star', { rate: 1 + this.starRun * 0.02 })
  }

  startMusic() {
    this.wantMusic = true
    if (!this.running || this.music || this.frozen) return
    const buffer = this.buffers[MUSIC_FILE]
    if (!buffer) return
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    // The file holds one more period before and after the loop, so the encoder's start offset
    // moves the window but never the seam.
    src.loopStart = MUSIC_LOOP.start
    src.loopEnd = MUSIC_LOOP.end
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, ctx.currentTime)
    g.gain.linearRampToValueAtTime(MUSIC_GAIN, ctx.currentTime + 1.2)
    src.connect(g)
    g.connect(this.master)
    src.start(0, MUSIC_LOOP.start)
    this.music = src
    this.musicGain = g
  }

  /** Lower the music while a result jingle plays. */
  duck(level, seconds = 0.3) {
    if (!this.musicGain || !this.running) return
    const t = this.ctx.currentTime
    const g = this.musicGain.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(MUSIC_GAIN * level, t + seconds)
  }

  freeze() {
    if (this.frozen) return
    this.frozen = true
    if (!this.ctx) return
    const ctx = this.ctx
    this.master.gain.cancelScheduledValues(ctx.currentTime)
    this.master.gain.setTargetAtTime(0, ctx.currentTime, PAUSE_FADE_MS / 6000)
    const doomed = []
    if (this.music) doomed.push(this.music)
    for (const name in this.voices) for (const v of this.voices[name]) doomed.push(v.src)
    this.music = null
    this.musicGain = null
    this.voices = {}
    this.lastStart = {}
    this.stopping = new Promise((done) => setTimeout(() => {
      for (const src of doomed) {
        try { src.stop() } catch { /* never started */ }
      }
      this.stopping = null
      const suspend = this.frozen && ctx.state === 'running' ? ctx.suspend().catch(() => {}) : null
      Promise.resolve(suspend).then(done)
    }, PAUSE_FADE_MS))
  }

  thaw() {
    this.frozen = false
    if (!this.ctx) return Promise.resolve()
    const ctx = this.ctx
    return Promise.resolve(this.stopping)
      .then(() => (ctx.state === 'running' || this.frozen ? null : ctx.resume().catch(() => {})))
      .then(() => {
        if (this.frozen) return
        const t = ctx.currentTime
        this.master.gain.cancelScheduledValues(t)
        this.master.gain.setValueAtTime(0, t)
        this.master.gain.linearRampToValueAtTime(MASTER, t + 0.03)
        if (this.wantMusic) this.startMusic()
      })
  }

  onState() {
    if (!this.running || this.frozen) return
    if (this.wantMusic) this.startMusic()
  }
}

function fadeOut(ctx, voice, at, sec = FADE_SEC) {
  const g = voice.gain.gain
  const t = Math.max(ctx.currentTime, at)
  g.cancelScheduledValues(t)
  g.setValueAtTime(g.value, t)
  g.linearRampToValueAtTime(0, t + sec)
  try { voice.src.stop(t + sec + 0.005) } catch { /* never started */ }
}
