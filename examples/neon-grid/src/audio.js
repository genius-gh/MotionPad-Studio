// Sound on the Web Audio clock, slaved to the game clock.
//
// The game clock is MotionPad.now() (performance.now()), the axis on which input events carry
// their `t`. Song time is MotionPad.now() minus the song origin, so judging never depends on the
// audio device. To make a sound audible at page time P (ms), it is scheduled at context time
//   ctxTime(P) = contextTime + (P − performanceTime) / 1000
// where {contextTime, performanceTime} comes from AudioContext.getOutputTimestamp(): the context
// sample that reached the speaker at performanceTime. That pair already includes the output
// latency. When the browser gives no usable timestamp, the pair is (currentTime, now + latency)
// with latency = outputLatency or baseLatency.
//
// If the context is not running (no gesture reached the page), the game plays on silently and the
// music joins at the right position as soon as the context starts.

const TRACK = 'assets/track.m4a'
// First transient of the rendered track (the count-in kick at song time 0), as written by
// tools/synth.mjs. The decoded file is compared against it to cancel any encoder priming the
// decoder did not trim.
const TRACK_ONSET_SEC = 18 / 48000
const MAX_PRIMING_FIX = 0.15

// Mixing: every source goes through its own gain into one master gain and a limiter. The gains
// keep the usual mix (music plus one hit) under the limiter's threshold; the limiter only catches
// rare stacks. Clipping would add high-frequency content, which the game-sound rule refuses
// because the mat's own sound must stay clear of the game's. For the same reason nothing is cut
// off mid-waveform: stops and starts at an offset are short fades.
const MASTER = 0.72
const GAINS = {
  'hit-perfect': 1, 'hit-good': 0.72, miss: 0.6, tap: 0.9, count: 0.9, go: 0.9, select: 0.85, results: 0.95,
}
// Sounds of one family starting closer together than this are heard as one, so only the first
// plays: two copies of one sample in phase would add up to twice its peak.
const SAME_SOUND_SEC = 0.03
const FAMILY = { 'hit-perfect': 'hit', 'hit-good': 'hit' }
const MAX_VOICES = 3
const FADE_SEC = 0.012
const PAUSE_FADE_MS = 45

export class Sound {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext
    this.ctx = AC ? new AC({ latencyHint: 'interactive' }) : null
    this.buffers = {}
    this.music = null
    this.musicGain = null
    this.title = null
    this.titleGain = null
    this.trackLead = 0
    this.pendingSong = null
    this.wantTitle = false
    this.frozen = false
    this.stopping = null
    this.voices = {}
    this.lastStart = {}
    if (this.ctx) {
      const ctx = this.ctx
      this.master = ctx.createGain()
      this.master.gain.value = MASTER
      this.limiter = ctx.createDynamicsCompressor()
      this.limiter.threshold.value = -1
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

  /** Ask the context to start; called on every step, which is the closest thing to a gesture. */
  unlock() {
    if (this.ctx && this.ctx.state === 'suspended' && !this.frozen && !this.stopping) this.ctx.resume().catch(() => {})
  }

  async decode(path, bytes) {
    if (!this.ctx) return
    try {
      const data = bytes ?? await (await fetch(window.MotionPad.assets.url(path))).arrayBuffer()
      const buffer = await new Promise((ok, fail) => this.ctx.decodeAudioData(data, ok, fail))
      this.buffers[path] = buffer
      if (path === TRACK) this.trackLead = primingFix(buffer)
    } catch (error) {
      console.warn(`neon-grid: cannot decode ${path}: ${error && error.message}`)
    }
  }

  ctxTime(pageMs) {
    const ctx = this.ctx
    const latency = ctx.outputLatency || ctx.baseLatency || 0
    const fallback = ctx.currentTime + (pageMs - performance.now()) / 1000 - latency
    const ts = typeof ctx.getOutputTimestamp === 'function' ? ctx.getOutputTimestamp() : null
    if (!ts || !(ts.contextTime > 0) || !(ts.performanceTime > 0)) return fallback
    const mapped = ts.contextTime + (pageMs - ts.performanceTime) / 1000
    // Right after a resume Chrome can hand back a stale pair; trust it only near the fallback.
    return Math.abs(mapped - fallback) < 0.1 ? mapped : fallback
  }

  /** One-shot sound at page time atMs (or now). */
  play(name, atMs, gain = 1) {
    if (!this.running || this.frozen) return
    const buffer = this.buffers[`assets/${name}.wav`]
    if (!buffer) return
    const ctx = this.ctx
    const when = Math.max(ctx.currentTime, atMs === undefined ? 0 : this.ctxTime(atMs))
    const family = FAMILY[name] ?? name
    if (this.recent(family, when) || (name === 'tap' && this.recent('hit', when))) return
    this.lastStart[family] = when
    const voices = this.voices[name] ?? (this.voices[name] = [])
    while (voices.length >= MAX_VOICES) fadeOut(ctx, voices.shift(), when)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const g = ctx.createGain()
    g.gain.value = (GAINS[name] ?? 1) * gain
    src.connect(g)
    g.connect(this.master)
    src.start(when)
    const voice = { src, gain: g, name }
    voices.push(voice)
    src.onended = () => {
      const i = voices.indexOf(voice)
      if (i >= 0) voices.splice(i, 1)
      g.disconnect()
    }
  }

  recent(family, when) {
    const last = this.lastStart[family]
    return last !== undefined && Math.abs(when - last) < SAME_SOUND_SEC
  }

  /** Starts the track so that song time `songSec` is heard at page time `pageMs`. */
  startSong(pageMs, songSec) {
    this.stopSong()
    this.pendingSong = { pageMs, songSec }
    if (!this.running) return
    const buffer = this.buffers[TRACK]
    if (!buffer) return
    const ctx = this.ctx
    let when = this.ctxTime(pageMs)
    let offset = songSec + this.trackLead
    if (when < ctx.currentTime + 0.02) {
      offset += ctx.currentTime + 0.02 - when
      when = ctx.currentTime + 0.02
    }
    if (offset >= buffer.duration) return
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const g = ctx.createGain()
    // Joining mid-song starts mid-waveform: fade in so it does not click.
    if (offset > 0.005) {
      g.gain.setValueAtTime(0, when)
      g.gain.linearRampToValueAtTime(1, when + FADE_SEC)
    }
    src.connect(g)
    g.connect(this.master)
    src.start(when, Math.max(0, offset))
    this.music = src
    this.musicGain = g
  }

  /** Stops the track, fading over fadeSec (a short fade at least, so it never clicks). */
  stopSong(fadeSec = FADE_SEC) {
    this.pendingSong = null
    if (!this.music) return
    fadeOut(this.ctx, { src: this.music, gain: this.musicGain }, this.ctx.currentTime, fadeSec)
    this.music = null
    this.musicGain = null
  }

  startTitle() {
    this.wantTitle = true
    if (!this.running || this.title || this.frozen) return
    const buffer = this.buffers['assets/title.wav']
    if (!buffer) return
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0, this.ctx.currentTime)
    g.gain.linearRampToValueAtTime(0.8, this.ctx.currentTime + 1.2)
    src.connect(g)
    g.connect(this.master)
    src.start()
    this.title = src
    this.titleGain = g
  }

  stopTitle() {
    this.wantTitle = false
    if (!this.title) return
    fadeOut(this.ctx, { src: this.title, gain: this.titleGain }, this.ctx.currentTime, 0.4)
    this.title = null
  }

  /**
   * Pause: the master fades out, then everything playing or scheduled stops and the context is
   * suspended. Sources started after this call (the resume) are not touched.
   */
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
    this.pendingSong = null
    this.stopping = new Promise((done) => setTimeout(() => {
      for (const src of doomed) {
        try { src.stop() } catch { /* never started */ }
      }
      this.stopping = null
      const suspend = this.frozen && ctx.state === 'running' ? ctx.suspend().catch(() => {}) : null
      Promise.resolve(suspend).then(done)
    }, PAUSE_FADE_MS))
  }

  /** Resolves once the context runs again (or at once without sound), so calls can be scheduled. */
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
        if (this.wantTitle) this.startTitle()
      })
  }

  onState() {
    if (!this.running || this.frozen) return
    // The context came up late: join the song where the game clock already is.
    if (this.pendingSong && !this.music) {
      const { pageMs, songSec } = this.pendingSong
      const now = performance.now() + 60
      if (now <= pageMs) this.startSong(pageMs, songSec)
      else this.startSong(now, songSec + (now - pageMs) / 1000)
    }
    if (this.wantTitle) this.startTitle()
  }
}

/** Fades a { src, gain } voice to silence from ctx time `at` and stops it once silent. */
function fadeOut(ctx, voice, at, sec = FADE_SEC) {
  const g = voice.gain.gain
  const t = Math.max(ctx.currentTime, at)
  g.cancelScheduledValues(t)
  g.setValueAtTime(g.value, t)
  g.linearRampToValueAtTime(0, t + sec)
  try { voice.src.stop(t + sec + 0.005) } catch { /* never started */ }
}

/** Seconds to add to every track offset so the decoded first transient lands on song time 0. */
function primingFix(buffer) {
  const data = buffer.getChannelData(0)
  const limit = Math.min(data.length, Math.round(buffer.sampleRate * 0.5))
  let peak = 0
  for (let i = 0; i < limit; i++) peak = Math.max(peak, Math.abs(data[i]))
  if (peak === 0) return 0
  for (let i = 0; i < limit; i++) {
    if (Math.abs(data[i]) > peak * 0.1) {
      const fix = i / buffer.sampleRate - TRACK_ONSET_SEC
      return Math.max(-MAX_PRIMING_FIX, Math.min(MAX_PRIMING_FIX, fix))
    }
  }
  return 0
}
