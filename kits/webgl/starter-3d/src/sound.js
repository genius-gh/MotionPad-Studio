// Prepared sounds on the Web Audio clock. The files come from the package (tools/synth.mjs writes
// them); nothing is generated here at run time. The loudest thing a game may do is play one
// sound over another, so everything goes through one master gain and a limiter: clipping would
// add high-frequency content, and the game-sound rule refuses that.
const MASTER = 0.7

export function createSound() {
  const AC = window.AudioContext || window.webkitAudioContext
  const ctx = AC ? new AC({ latencyHint: 'interactive' }) : null
  const buffers = {}
  let master = null
  if (ctx) {
    master = ctx.createGain()
    master.gain.value = MASTER
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -1
    limiter.knee.value = 0
    limiter.ratio.value = 20
    master.connect(limiter)
    limiter.connect(ctx.destination)
  }
  return {
    /** Decode `assets/<name>.wav` for each name (call after MotionPad.assets.load('boot')). */
    async load(names) {
      if (!ctx) return
      await Promise.all(names.map(async (name) => {
        const bytes = await (await fetch(window.MotionPad.assets.url(`assets/${name}.wav`))).arrayBuffer()
        buffers[name] = await ctx.decodeAudioData(bytes)
      }))
    },
    /** A step is the closest thing to a user gesture the page gets: ask the context to start. */
    unlock() {
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
    },
    play(name) {
      if (!ctx || ctx.state !== 'running' || !buffers[name]) return
      const source = ctx.createBufferSource()
      source.buffer = buffers[name]
      source.connect(master)
      source.start()
    },
  }
}
