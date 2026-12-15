// Sound playback: pre-rendered WAV effects and AAC music loops, mixed through one limiter.
// The files are made by tools/make-audio.mjs; nothing here synthesises a tone, so the whole
// session stays inside the game-sound rule.
const SFX = ['jump', 'land', 'swing', 'hit', 'clink', 'kill', 'hurt', 'down', 'revive', 'star', 'heart', 'flame', 'potBreak', 'team', 'orbShot', 'orbPop', 'telegraph', 'plateOn', 'gateOpen', 'shieldBreak', 'slam', 'bossRoar', 'stageClear', 'results', 'start', 'thud', 'bubblePop', 'spawn', 'bossDown', 'phase']
const TRACKS = ['home', 'wood', 'cave', 'ridge', 'boss']
const MAX_VOICES = 10

const MAP = {
  jump: ['jump', 0.7], land: ['land', 0.5], swing: ['swing', 0.8], hit: ['hit', 0.9], clink: ['clink', 0.8], kill: ['kill', 0.9],
  hurt: ['hurt', 1], down: ['down', 1], revive: ['revive', 1], star: ['star', 0.55], heart: ['heart', 0.9], flame: ['flame', 0.9],
  potBreak: ['potBreak', 0.9], team: ['team', 1], orbShot: ['orbShot', 0.8], orbPop: ['orbPop', 0.7], telegraph: ['telegraph', 0.8],
  plateOn: ['plateOn', 0.9], gateOpen: ['gateOpen', 0.9], shieldBreak: ['shieldBreak', 1], slam: ['slam', 1], bossRoar: ['bossRoar', 1],
  bossPhase: ['phase', 1], stageClear: ['stageClear', 1], results: ['results', 1], runStart: ['start', 0.9], thud: ['thud', 0.6],
  bubblePop: ['bubblePop', 0.8], spawn: ['spawn', 0.5], bossDown: ['bossDown', 1], bossBoom: ['thud', 0.8],
}

export function createAudio(url) {
  let ctx = null
  let master = null
  let sfxBus = null
  let musicBus = null
  const buffers = {}
  const tracks = {}
  const cooldown = {}
  let voices = 0
  let current = null
  let wanted = null
  let loading = null

  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return
      ctx = new AC()
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -8; limiter.knee.value = 6; limiter.ratio.value = 8; limiter.attack.value = 0.004; limiter.release.value = 0.15
      master = ctx.createGain(); master.gain.value = 0.9
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.85
      musicBus = ctx.createGain(); musicBus.gain.value = 0.55
      sfxBus.connect(master); musicBus.connect(master); master.connect(limiter); limiter.connect(ctx.destination)
      loading = loadAll()
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  }

  async function decode(path) {
    const res = await fetch(url(path))
    if (!res.ok) throw new Error(`${path}: ${res.status}`)
    return ctx.decodeAudioData(await res.arrayBuffer())
  }

  async function loadAll() {
    for (const n of SFX) { try { buffers[n] = await decode(`assets/sfx/${n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.wav`) } catch (e) { /* a missing effect is silent, not fatal */ } }
    if (wanted) music(wanted)
    for (const n of TRACKS) { try { tracks[n] = await decode(`assets/music/${n}.m4a`); if (wanted === n) music(n) } catch (e) { /* same */ } }
  }

  function play(name, { rate = 1, gain = 1, pan = 0 } = {}) {
    if (!ctx || ctx.state !== 'running') return
    const buf = buffers[name]
    if (!buf) return
    const now = ctx.currentTime
    if (now - (cooldown[name] ?? -1) < 0.045) return
    if (voices >= MAX_VOICES) return
    cooldown[name] = now
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = rate
    const g = ctx.createGain()
    g.gain.value = gain
    let node = g
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); node = p }
    src.connect(g); node.connect(sfxBus)
    voices++
    src.onended = () => { voices--; src.disconnect() }
    src.start()
  }

  function music(name) {
    wanted = name
    if (!ctx || current?.name === name) return
    const buf = tracks[name]
    if (!buf) return
    const now = ctx.currentTime
    if (current) { current.gain.gain.cancelScheduledValues(now); current.gain.gain.setValueAtTime(current.gain.gain.value, now); current.gain.gain.linearRampToValueAtTime(0, now + 1.2); const old = current.src; setTimeout(() => { try { old.stop() } catch (e) { /* ended */ } }, 1400) }
    const src = ctx.createBufferSource()
    src.buffer = buf; src.loop = true
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(1, now + 1.2)
    src.connect(gain); gain.connect(musicBus)
    src.start()
    current = { name, src, gain }
  }

  /** Plays the effect for each rules event; small random pitch changes keep repeats lively. */
  function consume(events, view) {
    for (const e of events) {
      const m = MAP[e.type]
      if (!m) continue
      const pan = view ? Math.max(-0.8, Math.min(0.8, ((e.x ?? view.cam + 960) - view.cam - 960) / 1100)) : 0
      const varied = e.type === 'hit' || e.type === 'swing' || e.type === 'star' || e.type === 'jump'
      play(m[0], { gain: m[1], pan, rate: varied ? 0.94 + Math.random() * 0.12 : 1 })
    }
  }

  return { unlock, play, music, consume, suspend: () => ctx && ctx.suspend(), resume: () => ctx && ctx.resume(), ready: () => loading }
}
